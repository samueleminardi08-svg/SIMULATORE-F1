/**
 * Traiettoria Dinamica Visiva 3D stile F1 24/26 per il solo giocatore.
 *
 * Caratteristiche:
 * - Chevron discreti orientati lungo la traiettoria ideale su asfalto pulito (nessuna
 *   striscia continua di fondo), anti-aliasing screen-space (`fwidth`) e leggero bordo di contrasto.
 * - Profilo velocità giocatore calibrato sulla fisica reale di `CarPhysics.js` (aderenza laterale,
 *   downforce v², attenuazione sterzo, meteo e degrado gomme) con curvatura smussata per evitare
 *   falsi picchi rossi sulle curve percorribili in pieno.
 * - Sfumatura progressiva a 4 stop Verde -> Giallo -> Arancione -> Rosso con filtro spaziale morbido
 *   e soglia differenziata tra leggero lift (giallo) e staccata reale (rosso).
 * - Selettore esclusivo nelle Impostazioni ('off' | 'corners' | 'full'): quando è 'off',
 *   nasconde la mesh e salta completamente l'aggiornamento della DataTexture, lasciando intatta
 *   l'IA multi-agente dei bot.
 *
 * Compatibile con Node.js headless (nessun accesso non protetto a DOM/localStorage).
 */

import * as THREE from 'three';
import { queryTrackSurface } from '../tracks/TrackSurface.js';
import { sampleRacingLineAtArcDistance } from '../ai/RacingLineSolver.js';
import {
  ADVANCED_PHYSICS_CONFIG,
  CAR_PHYSICS_CONFIG,
  WEATHER_CONFIG,
} from '../config/constants.js';
import { getDifficultyConfig } from '../config/difficulty.js';
import { getScopedStorageKey } from '../career/AccountStorage.js';

export const DYNAMIC_RACING_LINE_STORAGE_KEY = 'f1_game_dynamic_racing_line_v1';
export const DEFAULT_DYNAMIC_RACING_LINE_MODE = 'full';

export const DYNAMIC_RACING_LINE_MODES = {
  off: {
    id: 'off',
    label: 'Off',
    description:
      'Traiettoria dinamica disattivata: nasconde la guida a terra e azzera il costo di aggiornamento texture (l\'IA dei bot resta invariata).',
  },
  corners: {
    id: 'corners',
    label: 'Solo Curve',
    description:
      'Mostra i chevron dinamici Verde/Giallo/Rosso solo in avvicinamento alle zone di staccata e attraverso le curve.',
  },
  full: {
    id: 'full',
    label: 'Completa',
    description:
      'Mostra i chevron dinamici su tutto il tracciato davanti al giocatore con colore adattivo in tempo reale.',
  },
};

/**
 * Parametri fisici e visivi della Traiettoria Dinamica.
 * Per calibrare la soglia di frenata modificare `baseBrakeDecelDry`, `rainBrakeFactor`,
 * `minSpeedDeltaMs`, `liftSpeedDeltaMs`, `fullBrakeDeltaMs`, `yellowLeadMeters` e `redTriggerMeters`.
 */
export const DYNAMIC_RACING_LINE_CONFIG = {
  lookaheadMeters: 245.0,
  fadeOutStartMeters: 185.0,
  fadeInStartMeters: 1.5,
  fadeInEndMeters: 7.5,
  ribbonWidthMeters: 1.12,
  asphaltSurfaceOffsetY: 0.02, // Quota base dell'asfalto in TrackBuilder.js
  yAboveAsphaltMeters: 0.025, // Altezza della striscia sopra l'asfalto (totale +0.045m)
  ribbonSegments: 3200,
  textureWidth: 4096,
  chevronSpacingMeters: 3.85,

  // Soglia di frenata reale a_frenata (m/s^2) e margini transizione Verde -> Giallo -> Arancione -> Rosso
  baseBrakeDecelDry: 37.5,
  rainBrakeFactor: 0.72,
  minSpeedDeltaMs: 2.2,    // Sotto ~8 km/h di scarto resta 100% Verde (zero sfarfallio sul veloce)
  liftSpeedDeltaMs: 8.5,   // Fino a ~31 km/h di lift raggiunge al massimo il Giallo (mai Rosso)
  fullBrakeDeltaMs: 16.0,  // Da ~58 km/h di staccata in su raggiunge il Rosso pieno
  yellowLeadMeters: 68.0,
  redTriggerMeters: 3.0,

  // Palette sRGB a 4 stop (Verde -> Giallo -> Arancione -> Rosso)
  colorGreen: [20, 238, 60],
  colorYellow: [255, 222, 0],
  colorOrange: [255, 118, 0],
  colorRed: [255, 22, 22],
};

const HIDDEN_PIT_STATES = new Set([
  'IN_GARAGE',
  'PARKED_STAGE_END',
  'IN_PIT_BOX',
  'AUTO_BOX_STOP',
  'AUTO_PARKING',
]);

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function resolveStorage(explicitStorage = null) {
  if (explicitStorage) return explicitStorage;
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  return null;
}

export function normalizeDynamicRacingLineMode(modeId) {
  return Object.prototype.hasOwnProperty.call(DYNAMIC_RACING_LINE_MODES, modeId)
    ? modeId
    : DEFAULT_DYNAMIC_RACING_LINE_MODE;
}

export function getDynamicRacingLineModeConfig(modeId) {
  const id = normalizeDynamicRacingLineMode(modeId);
  return DYNAMIC_RACING_LINE_MODES[id];
}

export function loadDynamicRacingLineMode(explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || typeof storage.getItem !== 'function') {
    return DEFAULT_DYNAMIC_RACING_LINE_MODE;
  }
  try {
    const key = getScopedStorageKey(DYNAMIC_RACING_LINE_STORAGE_KEY, explicitStorage);
    return normalizeDynamicRacingLineMode(storage.getItem(key));
  } catch {
    return DEFAULT_DYNAMIC_RACING_LINE_MODE;
  }
}

export function saveDynamicRacingLineMode(modeId, explicitStorage = null) {
  const normalized = normalizeDynamicRacingLineMode(modeId);
  const storage = resolveStorage(explicitStorage);
  if (storage && typeof storage.setItem === 'function') {
    try {
      const key = getScopedStorageKey(DYNAMIC_RACING_LINE_STORAGE_KEY, explicitStorage);
      storage.setItem(key, normalized);
    } catch {
      // ignore storage quota errors
    }
  }
  return normalized;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uLineTex;
  uniform float uCarU;
  uniform float uTotalLength;
  uniform float uLookaheadMeters;
  uniform float uFadeOutStartM;
  uniform float uFadeInStartM;
  uniform float uFadeInEndM;
  uniform float uPatternCount;
  uniform float uGlobalAlpha;

  varying vec2 vUv;

  void main() {
    float forwardU = fract(vUv.x - uCarU);
    float forwardM = forwardU * uTotalLength;

    if (forwardM > uLookaheadMeters) {
      discard;
    }

    vec4 texSample = texture2D(uLineTex, vec2(vUv.x, 0.5));
    if (texSample.a <= 0.004) {
      discard;
    }

    // Fade-in davanti al muso e fade-out morbido verso l'orizzonte
    float noseFade = smoothstep(uFadeInStartM, uFadeInEndM, forwardM);
    float farFade = 1.0 - smoothstep(uFadeOutStartM, uLookaheadMeters, forwardM);
    float distAlpha = noseFade * farFade;
    if (distAlpha <= 0.004) {
      discard;
    }

    // Chevron discreti stile F1 24: asfalto pulito negli spazi, punta arrotondata, ali nette
    float lat = abs(vUv.y - 0.5) * 2.0;
    float latShape = (sqrt(lat * lat + 0.018) - 0.134164) / 0.874764;

    float rawPhase = vUv.x * uPatternCount + latShape * 0.54;
    float aaLon = clamp(fwidth(rawPhase) * 0.85, 0.008, 0.09);
    float aaLat = clamp(fwidth(lat) * 0.85, 0.012, 0.085);
    float phase = fract(rawPhase);

    // Corpo interno luminoso del chevron (centrato su 0.475, lontano dal wrap 0/1)
    float innerLon = smoothstep(0.30 - aaLon, 0.30 + aaLon, phase) *
                     (1.0 - smoothstep(0.65 - aaLon, 0.65 + aaLon, phase));
    float innerLat = 1.0 - smoothstep(0.86 - aaLat, 0.86 + aaLat, lat);
    float chevronInner = innerLon * innerLat;

    // Sottile bordo scuro anti-abbagliamento per contrasto netto su asfalto chiaro/bagnato
    float outerLon = smoothstep(0.275 - aaLon, 0.275 + aaLon, phase) *
                     (1.0 - smoothstep(0.675 - aaLon, 0.675 + aaLon, phase));
    float outerLat = 1.0 - smoothstep(0.905 - aaLat, 0.905 + aaLat, lat);
    float chevronOuter = outerLon * outerLat;
    if (chevronOuter <= 0.004) {
      discard;
    }

    float borderMask = clamp(chevronOuter - chevronInner, 0.0, 1.0);
    float patternAlpha = chevronInner * 0.92 + borderMask * 0.46;

    float finalAlpha = texSample.a * distAlpha * patternAlpha * uGlobalAlpha;
    if (finalAlpha <= 0.004) {
      discard;
    }

    vec3 bodyRgb = texSample.rgb * 1.06;
    vec3 finalRgb = mix(vec3(0.015, 0.02, 0.015), bodyRgb, clamp(chevronInner / max(0.001, chevronOuter), 0.0, 1.0));
    gl_FragColor = vec4(finalRgb, clamp(finalAlpha, 0.0, 0.95));

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Filtra i micro-picchi puntuali di curvatura dovuti al campionamento discreto,
 * preservando integralmente tornanti, chicane e curve medie/veloci.
 */
function buildSmoothedCurvature(curvature) {
  const N = curvature?.length || 0;
  if (!N) return new Float32Array(0);
  const out = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const iM2 = (i - 2 + N) % N;
    const iM1 = (i - 1 + N) % N;
    const iP1 = (i + 1) % N;
    const iP2 = (i + 2) % N;
    out[i] =
      0.10 * curvature[iM2] +
      0.22 * curvature[iM1] +
      0.36 * curvature[i] +
      0.22 * curvature[iP1] +
      0.10 * curvature[iP2];
  }
  return out;
}

/**
 * Calcola i limiti istantanei di percorrenza curva per la monoposto del giocatore
 * allineati a `CarPhysics.js` (grip laterale, downforce v², attenuazione sterzo).
 */
function computePlayerCurveCaps(smoothedCurvature, gripScale = 1.0, aeroEnabled = true, maxTopSpeed = 93.5) {
  const N = smoothedCurvature.length;
  const caps = new Float32Array(N);
  const latBase = CAR_PHYSICS_CONFIG.maxLateralAccel * 0.94 * 0.97 * gripScale;
  const maxSteer = CAR_PHYSICS_CONFIG.maxSteerAngle;
  const wheelbase = CAR_PHYSICS_CONFIG.wheelbase;
  const steerScale = CAR_PHYSICS_CONFIG.highSpeedSteerScale;
  const steerExp = CAR_PHYSICS_CONFIG.highSpeedSteerExponent;
  const downforceGain = aeroEnabled ? ADVANCED_PHYSICS_CONFIG.downforceGripGain : 0.0;
  const refTop = CAR_PHYSICS_CONFIG.gearTopSpeeds[8] || 95.833;

  for (let i = 0; i < N; i++) {
    const k = smoothedCurvature[i];
    if (k < 0.0007) {
      caps[i] = maxTopSpeed;
      continue;
    }
    let lo = 9.5;
    let hi = maxTopSpeed;
    for (let iter = 0; iter < 14; iter++) {
      const mid = 0.5 * (lo + hi);
      const vRatio = Math.min(1.0, mid / refTop);
      const aeroBonus = 1.0 + downforceGain * vRatio * vRatio;
      const kGrip = (latBase * aeroBonus) / (mid * mid);
      const att = 1.0 / (1.0 + Math.pow(mid / steerScale, steerExp));
      const kSteer = Math.tan(maxSteer * att) / wheelbase;
      if (k <= Math.min(kGrip, kSteer)) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    caps[i] = lo;
  }
  return caps;
}

/**
 * Calcola una maschera fluida [0..1] per la modalità 'corners' ('Solo Curve'),
 * anticipando di ~58 m l'ingresso in staccata e sfumando ~34 m dopo l'uscita.
 */
function buildCornerWeights(trackSurface, smoothedCurvature, baseCurveCaps) {
  const rl = trackSurface?.racingLine;
  const N = rl?.sampleCount || trackSurface?.sampleCount || 0;
  if (!N) return new Float32Array(0);

  const stepLen = trackSurface.totalLength / Math.max(1, N);
  const raw = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const curv = smoothedCurvature[i] ?? rl.curvature[i] ?? 0;
    const vCap = baseCurveCaps[i] ?? 93.5;
    const curvCue = smoothstep(0.0022, 0.0048, curv);
    const speedCue = smoothstep(91.0, 74.0, vCap);
    raw[i] = Math.max(curvCue, speedCue);
  }

  const out = new Float32Array(N);
  const leadAheadSamples = Math.max(1, Math.round(58.0 / stepLen));
  const trailBehindSamples = Math.max(1, Math.round(34.0 / stepLen));

  for (let i = 0; i < N; i++) {
    let best = raw[i];
    // Se una curva / staccata è entro 58 m avanti, attiva progressivamente i chevron
    for (let k = 1; k <= leadAheadSamples; k++) {
      const idx = (i + k) % N;
      const w = 0.5 * (1 + Math.cos((Math.PI * k) / (leadAheadSamples + 1)));
      const candidate = raw[idx] * w;
      if (candidate > best) best = candidate;
    }
    // In uscita curva mantiene la guida ancora per ~34 m
    for (let k = 1; k <= trailBehindSamples; k++) {
      const idx = (i - k + N) % N;
      const w = 0.5 * (1 + Math.cos((Math.PI * k) / (trailBehindSamples + 1)));
      const candidate = raw[idx] * w;
      if (candidate > best) best = candidate;
    }
    out[i] = clamp(best, 0, 1);
  }

  return out;
}

/**
 * Interpolazione lineare circolare di un Float32Array sul percorso chiuso [0..totalLength].
 */
function samplePeriodicArray(arr, totalLength, arcDist) {
  const len = arr.length;
  if (!len) return 0;
  const wrapped = ((arcDist % totalLength) + totalLength) % totalLength;
  const fIdx = (wrapped / totalLength) * len;
  const i0 = Math.floor(fIdx) % len;
  const i1 = (i0 + 1) % len;
  const alpha = fIdx - Math.floor(fIdx);
  return arr[i0] + (arr[i1] - arr[i0]) * alpha;
}

function interpolateTrackElevation(samples, sampleCount, totalLength, arcDist) {
  const wrapped = ((arcDist % totalLength) + totalLength) % totalLength;
  const fIdx = (wrapped / totalLength) * sampleCount;
  const i0 = Math.floor(fIdx) % sampleCount;
  const i1 = (i0 + 1) % sampleCount;
  const alpha = fIdx - Math.floor(fIdx);
  const y0 = samples[i0]?.y ?? 0;
  const y1 = samples[i1]?.y ?? 0;
  return y0 + (y1 - y0) * alpha;
}

export class DynamicRacingLine {
  constructor(initialMode = null) {
    this.mode = normalizeDynamicRacingLineMode(initialMode ?? loadDynamicRacingLineMode());

    this.group = new THREE.Group();
    this.group.name = 'DynamicRacingLine';
    this.group.visible = false;

    this.trackSurface = null;
    this._builtTrackKey = null;
    this._builtRacingLineRef = null;
    this._mesh = null;
    this._geometry = null;
    this._cornerWeights = new Float32Array(0);
    this._smoothedCurvature = new Float32Array(0);
    this._playerSpeedProfile = new Float32Array(0);
    this._profileCacheKey = null;

    this._texWidth = DYNAMIC_RACING_LINE_CONFIG.textureWidth;
    this._texData = new Uint8Array(this._texWidth * 4);
    this._sevScratch = new Float32Array(this._texWidth);
    this._sevSmoothScratch = new Float32Array(this._texWidth);
    this._alphaScratch = new Float32Array(this._texWidth);
    this._validScratch = new Uint8Array(this._texWidth);
    this._dataTexture = new THREE.DataTexture(
      this._texData,
      this._texWidth,
      1,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this._dataTexture.colorSpace = THREE.SRGBColorSpace;
    this._dataTexture.wrapS = THREE.RepeatWrapping;
    this._dataTexture.wrapT = THREE.ClampToEdgeWrapping;
    this._dataTexture.minFilter = THREE.LinearFilter;
    this._dataTexture.magFilter = THREE.LinearFilter;
    this._dataTexture.generateMipmaps = false;

    this._prevStartTexel = 0;
    this._prevTexelCount = 0;

    this._uniforms = {
      uLineTex: { value: this._dataTexture },
      uCarU: { value: 0 },
      uTotalLength: { value: 5000 },
      uLookaheadMeters: { value: DYNAMIC_RACING_LINE_CONFIG.lookaheadMeters },
      uFadeOutStartM: { value: DYNAMIC_RACING_LINE_CONFIG.fadeOutStartMeters },
      uFadeInStartM: { value: DYNAMIC_RACING_LINE_CONFIG.fadeInStartMeters },
      uFadeInEndM: { value: DYNAMIC_RACING_LINE_CONFIG.fadeInEndMeters },
      uPatternCount: { value: 1200 },
      uGlobalAlpha: { value: 0.92 },
    };

    this._material = new THREE.ShaderMaterial({
      uniforms: this._uniforms,
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
  }

  setMode(modeId) {
    this.mode = normalizeDynamicRacingLineMode(modeId);
    if (this.mode === 'off') {
      this.group.visible = false;
    }
    return this.mode;
  }

  getMode() {
    return this.mode;
  }

  setVisible(visible) {
    this.group.visible = Boolean(visible) && this.mode !== 'off' && Boolean(this._mesh);
  }

  setTrackSurface(trackSurface) {
    if (!trackSurface || !trackSurface.racingLine || !trackSurface.samples?.length) {
      this.trackSurface = null;
      this._builtTrackKey = null;
      this._builtRacingLineRef = null;
      this._cornerWeights = new Float32Array(0);
      this._smoothedCurvature = new Float32Array(0);
      this._playerSpeedProfile = new Float32Array(0);
      this._profileCacheKey = null;
      this._clearMesh();
      this.group.visible = false;
      return;
    }

    const trackKey = `${trackSurface.id}:${Math.round(trackSurface.totalLength)}:${trackSurface.sampleCount}:${trackSurface.racingLine.source || 'solver'}`;
    if (
      this.trackSurface === trackSurface &&
      this._builtTrackKey === trackKey &&
      this._builtRacingLineRef === trackSurface.racingLine &&
      this._mesh
    ) {
      return;
    }

    this.trackSurface = trackSurface;
    this._builtTrackKey = trackKey;
    this._builtRacingLineRef = trackSurface.racingLine;
    this._clearMesh();
    this._clearAllTexels();
    this._smoothedCurvature = buildSmoothedCurvature(trackSurface.racingLine.curvature);
    const baseCaps = computePlayerCurveCaps(
      this._smoothedCurvature,
      1.0,
      true,
      CAR_PHYSICS_CONFIG.gearTopSpeeds[8] || 95.833
    );
    this._cornerWeights = buildCornerWeights(trackSurface, this._smoothedCurvature, baseCaps);
    this._playerSpeedProfile = new Float32Array(0);
    this._profileCacheKey = null;
    this._ensurePlayerSpeedProfile(1.0, true, CAR_PHYSICS_CONFIG.gearTopSpeeds[8] || 95.833, DYNAMIC_RACING_LINE_CONFIG.baseBrakeDecelDry);
    this._buildRibbonMesh(trackSurface);
  }

  _clearAllTexels() {
    this._texData.fill(0);
    this._prevStartTexel = 0;
    this._prevTexelCount = 0;
    this._dataTexture.needsUpdate = true;
  }

  _clearMesh() {
    if (this._mesh) {
      this.group.remove(this._mesh);
      this._mesh = null;
    }
    if (this._geometry) {
      this._geometry.dispose();
      this._geometry = null;
    }
  }

  _buildRibbonMesh(trackSurface) {
    const cfg = DYNAMIC_RACING_LINE_CONFIG;
    const { samples, sampleCount, totalLength } = trackSurface;
    const segCount = cfg.ribbonSegments;
    const halfWidth = cfg.ribbonWidthMeters * 0.5;
    const yOffset = cfg.asphaltSurfaceOffsetY + cfg.yAboveAsphaltMeters;

    const ptX = new Float32Array(segCount);
    const ptY = new Float32Array(segCount);
    const ptZ = new Float32Array(segCount);
    const tmpSample = {};

    for (let i = 0; i < segCount; i++) {
      const arcDist = (i / segCount) * totalLength;
      sampleRacingLineAtArcDistance(trackSurface, arcDist, tmpSample);
      ptX[i] = tmpSample.x;
      ptZ[i] = tmpSample.z;
      ptY[i] = interpolateTrackElevation(samples, sampleCount, totalLength, arcDist) + yOffset;
    }

    const vertCount = (segCount + 1) * 2;
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = new Uint32Array(segCount * 6);

    for (let i = 0; i <= segCount; i++) {
      const idx = i % segCount;
      const prev = (idx - 1 + segCount) % segCount;
      const next = (idx + 1) % segCount;

      const dx = ptX[next] - ptX[prev];
      const dz = ptZ[next] - ptZ[prev];
      const len = Math.max(1e-6, Math.hypot(dx, dz));
      const tx = dx / len;
      const tz = dz / len;
      // Normale sinistra coerente con TrackSurface.js / TrackBuilder.js
      const nx = tz;
      const nz = -tx;

      const cx = ptX[idx];
      const cy = ptY[idx];
      const cz = ptZ[idx];

      const vLeft = i * 2;
      const vRight = vLeft + 1;

      positions[vLeft * 3] = cx + nx * halfWidth;
      positions[vLeft * 3 + 1] = cy;
      positions[vLeft * 3 + 2] = cz + nz * halfWidth;

      positions[vRight * 3] = cx - nx * halfWidth;
      positions[vRight * 3 + 1] = cy;
      positions[vRight * 3 + 2] = cz - nz * halfWidth;

      normals[vLeft * 3 + 1] = 1;
      normals[vRight * 3 + 1] = 1;

      const u = i / segCount;
      uvs[vLeft * 2] = u;
      uvs[vLeft * 2 + 1] = 1;
      uvs[vRight * 2] = u;
      uvs[vRight * 2 + 1] = 0;

      if (i < segCount) {
        const idxBase = i * 6;
        indices[idxBase] = vLeft;
        indices[idxBase + 1] = vRight;
        indices[idxBase + 2] = vLeft + 2;
        indices[idxBase + 3] = vRight;
        indices[idxBase + 4] = vRight + 2;
        indices[idxBase + 5] = vLeft + 2;
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();

    this._geometry = geometry;
    this._mesh = new THREE.Mesh(geometry, this._material);
    this._mesh.name = 'DynamicRacingLineRibbon';
    this._mesh.frustumCulled = false;
    this._mesh.renderOrder = 3;
    this.group.add(this._mesh);

    this._uniforms.uTotalLength.value = totalLength;
    this._uniforms.uPatternCount.value = Math.max(
      1,
      Math.round(totalLength / cfg.chevronSpacingMeters)
    );
  }

  /**
   * Calcola i parametri fisici effettivi del giocatore (grip meteo/gomme, aero, velocità max, frenata)
   * allineati a `CarPhysics.js`.
   */
  _resolvePlayerDynamics(worldState, activeCar) {
    const cfg = DYNAMIC_RACING_LINE_CONFIG;
    const difficultyProps = getDifficultyConfig(
      worldState?.physicsSettings || worldState?.difficulty
    );
    const isRain = worldState?.weather === 'rain';
    const weatherProps = isRain ? WEATHER_CONFIG.rain : WEATHER_CONFIG.dry;
    const rainPhysEnabled = difficultyProps?.rainPhysicsEnabled !== false;
    const aeroEnabled = difficultyProps?.aerodynamicsEnabled !== false;

    const weatherGrip = rainPhysEnabled
      ? 1.0 - (1.0 - weatherProps.gripMultiplier) * (difficultyProps?.rainGripPenaltyMultiplier ?? 1.0)
      : 1.0;
    const rawTireGrip = activeCar?.aeroTire?.tireGripFactor;
    const tireGrip = Number.isFinite(rawTireGrip) ? clamp(rawTireGrip, 0.58, 1.08) : 1.0;

    const gripScale = clamp(weatherGrip * tireGrip, 0.50, 1.08);
    const refTop = CAR_PHYSICS_CONFIG.gearTopSpeeds[8] || 95.833;
    const maxTopSpeed = refTop * Math.max(1.0, activeCar?.maxSpeedMultiplier ?? 1.0);

    let decel = cfg.baseBrakeDecelDry * tireGrip;
    if (isRain && rainPhysEnabled) {
      const rainScale =
        1.0 - (1.0 - cfg.rainBrakeFactor) * (difficultyProps?.rainGripPenaltyMultiplier ?? 1.0);
      decel *= rainScale;
    }

    return {
      gripScale,
      aeroEnabled,
      maxTopSpeed,
      brakeDecel: Math.max(12.0, decel),
    };
  }

  /**
   * Ricostruisce (solo quando necessario) il profilo velocità target per il giocatore:
   * limiti reali di curva + passata retrograda di frenata (nessun cap in accelerazione in uscita).
   */
  _ensurePlayerSpeedProfile(gripScale, aeroEnabled, maxTopSpeed, brakeDecel) {
    const rl = this.trackSurface?.racingLine;
    const N = this._smoothedCurvature.length;
    if (!rl || !N) return;

    const qGrip = Math.round(gripScale * 100);
    const qTop = Math.round(maxTopSpeed * 10);
    const qBrake = Math.round(brakeDecel * 2);
    const key = `${this._builtTrackKey}:${qGrip}:${aeroEnabled ? 1 : 0}:${qTop}:${qBrake}`;
    if (this._profileCacheKey === key && this._playerSpeedProfile.length === N) {
      return;
    }

    const profile = computePlayerCurveCaps(
      this._smoothedCurvature,
      qGrip / 100,
      aeroEnabled,
      qTop / 10
    );
    const ds = rl.ds;
    const effBrake = qBrake / 2;
    for (let lap = 0; lap < 2; lap++) {
      for (let i = N - 1; i >= 0; i--) {
        const next = (i + 1) % N;
        const vNext = profile[next];
        const vMaxBefore = Math.sqrt(vNext * vNext + 2.0 * effBrake * ds[i]);
        if (vMaxBefore < profile[i]) {
          profile[i] = vMaxBefore;
        }
      }
    }

    this._playerSpeedProfile = profile;
    this._profileCacheKey = key;
  }

  /**
   * Calcola la severità cromatica [0..1] (0 = Verde, 0.42 = Giallo, 0.72 = Arancione, 1 = Rosso)
   * e scrive RGBA in `this._texData` per il texel `texIdx`.
   */
  _writeTexel(texIdx, severity, alphaNorm) {
    const cfg = DYNAMIC_RACING_LINE_CONFIG;
    const sev = clamp(severity, 0, 1);

    let c0;
    let c1;
    let u;
    if (sev <= 0.42) {
      c0 = cfg.colorGreen;
      c1 = cfg.colorYellow;
      u = sev / 0.42;
    } else if (sev <= 0.72) {
      c0 = cfg.colorYellow;
      c1 = cfg.colorOrange;
      u = (sev - 0.42) / 0.30;
    } else {
      c0 = cfg.colorOrange;
      c1 = cfg.colorRed;
      u = (sev - 0.72) / 0.28;
    }

    const r = c0[0] + (c1[0] - c0[0]) * u;
    const g = c0[1] + (c1[1] - c0[1]) * u;
    const b = c0[2] + (c1[2] - c0[2]) * u;
    const visAlpha = clamp(alphaNorm, 0, 1) * (0.86 + 0.14 * sev);

    const base = texIdx * 4;
    this._texData[base] = Math.round(r);
    this._texData[base + 1] = Math.round(g);
    this._texData[base + 2] = Math.round(b);
    this._texData[base + 3] = Math.round(clamp(visAlpha, 0, 1) * 255);
  }

  /**
   * Aggiorna esclusivamente i texel visibili nei prossimi 245 m davanti al giocatore.
   * Quando `mode === 'off'` o la guida è nascosta, salta interamente il calcolo e
   * l'upload `DataTexture.needsUpdate`.
   */
  update({ worldState, activeCar, isGarageMode = false } = {}) {
    if (
      this.mode === 'off' ||
      isGarageMode ||
      !activeCar ||
      activeCar.isBot ||
      !this._mesh ||
      !this.trackSurface?.racingLine ||
      (activeCar.pitState && HIDDEN_PIT_STATES.has(activeCar.pitState))
    ) {
      this.group.visible = false;
      return;
    }

    const raceStatus = worldState?.raceState?.status;
    if (raceStatus === 'finished') {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;

    const cfg = DYNAMIC_RACING_LINE_CONFIG;
    const trackSurface = this.trackSurface;
    const totalLength = Math.max(1, trackSurface.totalLength);
    const texW = this._texWidth;

    const carQuery = queryTrackSurface(
      trackSurface,
      activeCar.x,
      activeCar.z,
      activeCar.trackSampleIndex
    );
    const carArcDist = ((carQuery.arcDistance % totalLength) + totalLength) % totalLength;
    const carU = carArcDist / totalLength;
    const vCar = Math.max(0, activeCar.forwardSpeed ?? activeCar.speed ?? 0);

    const dyn = this._resolvePlayerDynamics(worldState, activeCar);
    this._ensurePlayerSpeedProfile(
      dyn.gripScale,
      dyn.aeroEnabled,
      dyn.maxTopSpeed,
      dyn.brakeDecel
    );
    const aFrenata = dyn.brakeDecel;
    const invTwoA = 1.0 / (2.0 * aFrenata);

    // 1. Azzera esclusivamente il range di texel del frame precedente
    if (this._prevTexelCount > 0) {
      const prevStart = this._prevStartTexel;
      const prevCount = this._prevTexelCount;
      for (let k = 0; k < prevCount; k++) {
        const idx = (prevStart + k) % texW;
        this._texData[idx * 4 + 3] = 0;
      }
    }

    // 2. Aggiorna SOLO i texel della finestra visibile [0..245 m] davanti al muso
    const startTexel = ((Math.floor(carU * texW) - 2) % texW + texW) % texW;
    const texelSpan = Math.min(
      texW - 1,
      Math.ceil(((cfg.lookaheadMeters + 8.0) / totalLength) * texW) + 5
    );

    const isCornersOnly = this.mode === 'corners';
    const targetSpeedArr = this._playerSpeedProfile.length
      ? this._playerSpeedProfile
      : trackSurface.racingLine.baseSpeed;
    const cornerArr = this._cornerWeights;
    const yellowLead = cfg.yellowLeadMeters;
    const redTrigger = cfg.redTriggerMeters;
    const dvMin = cfg.minSpeedDeltaMs;
    const dvLift = cfg.liftSpeedDeltaMs;
    const dvFull = cfg.fullBrakeDeltaMs;

    const sevBuf = this._sevScratch;
    const sevSmooth = this._sevSmoothScratch;
    const alphaBuf = this._alphaScratch;
    const validBuf = this._validScratch;

    for (let k = 0; k < texelSpan; k++) {
      const texIdx = (startTexel + k) % texW;
      const texCenterU = (texIdx + 0.5) / texW;
      let du = texCenterU - carU;
      if (du < -0.5) du += 1.0;
      if (du > 0.5) du -= 1.0;
      const dReal = du * totalLength;

      if (dReal < -4.0 || dReal > cfg.lookaheadMeters + 6.0) {
        validBuf[k] = 0;
        sevBuf[k] = 0;
        alphaBuf[k] = 0;
        this._texData[texIdx * 4 + 3] = 0;
        continue;
      }

      const dQuery = Math.max(0, dReal);
      const sampleArc = carArcDist + dQuery;
      const vTarget = samplePeriodicArray(targetSpeedArr, totalLength, sampleArc);

      let severity = 0;
      const dv = vCar - vTarget;
      if (dv > dvMin) {
        const dBrake = (vCar * vCar - vTarget * vTarget) * invTwoA;
        const margin = dQuery - dBrake;
        const rawSeverity = 1.0 - smoothstep(redTrigger, yellowLead, margin);
        const dvWeight =
          dv <= dvLift
            ? 0.48 * smoothstep(dvMin, dvLift, dv)
            : 0.48 + 0.52 * smoothstep(dvLift, dvFull, dv);
        severity = rawSeverity * dvWeight;
      }

      let alphaNorm = 1.0;
      if (isCornersOnly) {
        const cornerW = samplePeriodicArray(cornerArr, totalLength, sampleArc);
        const brakingCue = smoothstep(0.14, 0.45, severity);
        alphaNorm = Math.max(cornerW, brakingCue);
      }

      validBuf[k] = 1;
      sevBuf[k] = severity;
      alphaBuf[k] = alphaNorm;
    }

    // 3. Filtro spaziale morbido a 4 passate per sfumatura continua Verde <-> Giallo <-> Arancione <-> Rosso
    for (let pass = 0; pass < 4; pass++) {
      const src = (pass & 1) === 0 ? sevBuf : sevSmooth;
      const dst = (pass & 1) === 0 ? sevSmooth : sevBuf;
      dst[0] = src[0];
      if (texelSpan > 1) dst[texelSpan - 1] = src[texelSpan - 1];
      for (let k = 1; k < texelSpan - 1; k++) {
        if (validBuf[k] && validBuf[k - 1] && validBuf[k + 1]) {
          dst[k] = 0.25 * src[k - 1] + 0.5 * src[k] + 0.25 * src[k + 1];
        } else {
          dst[k] = src[k];
        }
      }
    }

    for (let k = 0; k < texelSpan; k++) {
      if (!validBuf[k]) continue;
      const texIdx = (startTexel + k) % texW;
      this._writeTexel(texIdx, sevBuf[k], alphaBuf[k]);
    }

    this._prevStartTexel = startTexel;
    this._prevTexelCount = texelSpan;

    this._uniforms.uCarU.value = carU;
    this._uniforms.uTotalLength.value = totalLength;
    this._dataTexture.needsUpdate = true;
  }

  dispose() {
    this._clearMesh();
    this._dataTexture?.dispose();
    this._material?.dispose();
  }
}

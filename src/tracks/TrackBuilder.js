/**
 * Costruttore 3D della pista basato direttamente sui campioni di TrackSurface (Step 3).
 * Garantisce corrispondenza 1:1 tra grafica 3D (asfalto, cordoli, barriere, erba)
 * e geometria fisica delle collisioni.
 */

import * as THREE from 'three';
import { computeStartingGridTransforms } from '../race/RaceManager.js';
import { assetManager3D } from '../rendering/AssetManager3D.js';
import {
  applyStructureDetail,
  applyTracksideWetness,
} from '../rendering/StructureDetailShader.js';
import {
  applySurfaceDetail,
  chainMaterialOnBeforeCompile,
} from '../rendering/SurfaceDetailShader.js';
import {
  applyAsphaltSheenAndWet,
  createTrackAsphaltMask,
  refreshTrackAsphaltMask,
} from '../rendering/AsphaltSheenAndWet.js';
import { buildPitArchitecture3D } from './PitArchitecture3D.js';
import { getPitSampleWorldXZ, isInsidePitFootprint } from './PitLaneGeometry.js';
import { getTrackBiomeConfig } from './TrackBiomes.js';
import { getCachedRealEnvironmentData, loadRealEnvironmentData } from './RealEnvironmentLoader.js';
import { buildTrackProps3D, upgradeStartGantryPBR } from './TrackProps3D.js';
import { createTrackPreviewSurface, createTrackSurface, queryTrackSurface, sampleTerrainHeight } from './TrackSurface.js';
import { getTrackVisualStyle } from './TrackVisualStyles.js';
import {
  buildTrackWater3D,
  filterValidWaterPolygons,
  pointInWaterPolygon,
  resolveWaterPolygonY,
} from './TrackWater3D.js';
import { buildTrackLandmarks3D } from './TrackLandmarks3D.js';

function configureTrackTexture(texture, maxAnisotropy = 16, { repeatX, repeatY, wrapS, wrapT } = {}) {
  if (!texture) return null;
  texture.colorSpace = THREE.SRGBColorSpace;
  if (wrapS !== undefined) texture.wrapS = wrapS;
  if (wrapT !== undefined) texture.wrapT = wrapT;
  if (repeatX !== undefined && repeatY !== undefined) {
    texture.repeat.set(repeatX, repeatY);
  }
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.max(1, Math.min(16, Math.floor(Number(maxAnisotropy) || 16)));
  texture.needsUpdate = true;
  return texture;
}

function createAsphaltTexture(maxAnisotropy = 16) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Grigio antracite opaco e compatto (evita grana rumorosa ad alto contrasto)
  ctx.fillStyle = '#23272f';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 31 + Math.floor(Math.random() * 11);
    ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  return configureTrackTexture(texture, maxAnisotropy, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    repeatX: 1,
    repeatY: 1,
  });
}

// Palette cordoli FIA naturali e leggermente desaturate (zero aspetto neon/plastico)
const KERB_PALETTES = {
  italian: ['#1a7440', '#dde1e6', '#b52831'],
  australian: ['#186f3e', '#d6b329', '#dde1e6'],
  chinese: ['#bc2b1d', '#d9be2b', '#dde1e6'],
  japanese: ['#bd1e1c', '#dfe3e8'],
  bahrain: ['#b21d2b', '#dfe3e8'],
  saudi: ['#19613a', '#dfe3e8'],
  miami: ['#1f84ad', '#c84b86', '#dfe3e8'],
  le_mans_aco: ['#1b4f9c', '#e5b818'],
  laguna_michelin: ['#1d5fa7', '#e5b818'],
  sebring_endurance: ['#b92b27', '#d8dce2', '#1d4ed8', '#d8dce2'],
  bathurst_concrete: ['#c41e2a', '#e4e7ec'],
  nordschleife_historic: ['#b62b26', '#d6dae0'],
  standard: ['#ba1c2c', '#dde1e6'],
};

function createKerbTexture(style, repeatY, maxAnisotropy = 16, overrideColors = null) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const colors = Array.isArray(overrideColors) && overrideColors.length >= 2
    ? overrideColors
    : (KERB_PALETTES[style] || KERB_PALETTES.standard);
  for (let i = 0; i < colors.length; i++) {
    const y0 = Math.round((i * canvas.height) / colors.length);
    const y1 = Math.round(((i + 1) * canvas.height) / colors.length);
    ctx.fillStyle = colors[i];
    ctx.fillRect(0, y0, canvas.width, y1 - y0);
    // Scanalatura/giunto tra blocchi di cemento + leggero smusso superiore per lettura ravvicinata
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(0, y0 + 2, canvas.width, 4);
    ctx.fillStyle = 'rgba(12, 16, 22, 0.24)';
    ctx.fillRect(0, y0, canvas.width, 3);
  }
  ctx.fillStyle = 'rgba(12, 16, 22, 0.22)';
  ctx.fillRect(0, canvas.height - 2, canvas.width, 2);

  // Leggera usura gomma longitudinale realistica sui cordoli
  ctx.fillStyle = 'rgba(18, 22, 28, 0.08)';
  ctx.fillRect(0, 0, 28, canvas.height);
  ctx.fillStyle = 'rgba(18, 22, 28, 0.06)';
  ctx.fillRect(canvas.width - 22, 0, 22, canvas.height);

  // Sottile scanalatura centrale lungo il blocco per effetto rumble-strip 3D
  ctx.fillStyle = 'rgba(10, 14, 20, 0.10)';
  ctx.fillRect(Math.round(canvas.width * 0.48), 0, 6, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  return configureTrackTexture(texture, maxAnisotropy, {
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.RepeatWrapping,
    repeatX: 1,
    repeatY,
  });
}

function createGrassTexture(repeatX, repeatY, baseColor = '#2d5a27', altColor = '#33652c', maxAnisotropy = 16) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = altColor;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillRect(128, 128, 128, 128);

  const texture = new THREE.CanvasTexture(canvas);
  return configureTrackTexture(texture, maxAnisotropy, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    repeatX,
    repeatY,
  });
}

function createBarrierTexture(repeatX, maxAnisotropy = 16, visualStyle = null) {
  if (typeof document === 'undefined') return null;
  const sponsors =
    Array.isArray(visualStyle?.barrierSponsors) && visualStyle.barrierSponsors.length > 0
      ? visualStyle.barrierSponsors
      : null;
  const panelCount = sponsors ? 4 : 1;
  const panelW = 512;
  const canvas = document.createElement('canvas');
  canvas.width = panelCount * panelW;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  if (!sponsors) {
    ctx.fillStyle = visualStyle?.barrierAccent || '#1e293b';
    ctx.fillRect(0, 0, canvas.width, 192);
    ctx.fillStyle = '#7b8491';
    ctx.fillRect(0, 132, canvas.width, 60);
    ctx.fillStyle = '#5f6773';
    ctx.fillRect(0, 126, canvas.width, 8);
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(0, 0, canvas.width * 0.5, 34);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(canvas.width * 0.5, 0, canvas.width * 0.5, 34);
    const brand = String(visualStyle?.barrierBrand || 'FORMULA 1  •  2026').toUpperCase();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
    ctx.font = '900 34px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(brand, canvas.width * 0.5, 82, canvas.width - 40);
  } else {
    for (let p = 0; p < panelCount; p++) {
      const sp = sponsors[p % sponsors.length];
      const x0 = p * panelW;
      ctx.fillStyle = sp.bg || visualStyle?.barrierAccent || '#1e293b';
      ctx.fillRect(x0, 34, panelW, 92);

      // Banda accento verticale sponsor
      ctx.fillStyle = sp.accent || '#dc2626';
      ctx.fillRect(x0, 34, 16, 92);
      ctx.fillRect(x0 + panelW - 10, 34, 6, 92);

      // Separatore netto tra pannelli
      ctx.fillStyle = '#090d16';
      ctx.fillRect(x0 + panelW - 4, 34, 4, 92);

      // Fascia superiore bianco-rossa FIA
      ctx.fillStyle = p % 2 === 0 ? '#b91c1c' : '#e2e8f0';
      ctx.fillRect(x0, 0, panelW * 0.5, 32);
      ctx.fillStyle = p % 2 === 0 ? '#e2e8f0' : '#b91c1c';
      ctx.fillRect(x0 + panelW * 0.5, 0, panelW * 0.5, 32);

      // Fascia inferiore in cemento sagomato
      ctx.fillStyle = '#7b8491';
      ctx.fillRect(x0, 132, panelW, 60);
      ctx.fillStyle = '#5f6773';
      ctx.fillRect(x0, 126, panelW, 8);

      // Testo sponsor ad alto contrasto
      ctx.fillStyle = sp.fg || '#f8fafc';
      ctx.font = '900 40px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(sp.label || 'FORMULA 1').toUpperCase(), x0 + panelW * 0.5, 81, panelW - 54);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  return configureTrackTexture(texture, maxAnisotropy, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    repeatX,
    repeatY: 1,
  });
}

function createRunoffTexture(visualStyle, maxAnisotropy = 16) {
  if (typeof document === 'undefined' || !visualStyle) return null;
  const mode = visualStyle.runoffMode;
  if (mode !== 'striped_asphalt' && mode !== 'italian_apron_gravel') {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = visualStyle.runoffBase || '#2c313a';
  ctx.fillRect(0, 0, 512, 512);

  const stripes = visualStyle.runoffStripes || ['#b91c1c', '#eab308'];
  if (mode === 'striped_asphalt') {
    // Bande diagonali continue 100% seamless (dx=512 su dy=512 => zero tagli/salti di tile)
    const slotCount = stripes.length + 1;
    const slotW = 512 / slotCount;
    const stripeDrawW = slotW * 0.42;
    ctx.save();
    ctx.globalAlpha = 0.72;
    for (let rep = -2; rep <= 2; rep++) {
      for (let idx = 0; idx < stripes.length; idx++) {
        const x = rep * 512 + idx * slotW;
        ctx.fillStyle = stripes[idx];
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + stripeDrawW, 0);
        ctx.lineTo(x + stripeDrawW + 512, 512);
        ctx.lineTo(x + 512, 512);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    // Leggera grana/velatura asfalto sopra per evitare effetto neon
    ctx.fillStyle = 'rgba(18, 22, 29, 0.28)';
    ctx.fillRect(0, 0, 512, 512);
  } else if (mode === 'italian_apron_gravel') {
    // Grembiule verde/bianco/rosso bordo pista + ghiaia naturale esterna (stile Monza)
    ctx.fillStyle = '#6f6c66';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = stripes[0] || '#15803d';
    ctx.fillRect(0, 0, 120, 512);
    ctx.fillStyle = stripes[1] || '#e5e7eb';
    ctx.fillRect(120, 0, 48, 512);
    ctx.fillStyle = stripes[2] || '#b91c1c';
    ctx.fillRect(168, 0, 48, 512);
  }

  const texture = new THREE.CanvasTexture(canvas);
  return configureTrackTexture(texture, maxAnisotropy, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    repeatX: 1,
    repeatY: 1,
  });
}

function createCheckerTexture(maxAnisotropy = 16) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const cols = 16;
  const rows = 4;
  const cellW = canvas.width / cols;
  const cellH = canvas.height / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#e4e8ee' : '#161920';
      ctx.fillRect(c * cellW, r * cellH, cellW, cellH);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  return configureTrackTexture(texture, maxAnisotropy, {
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
}

/**
 * Costruisce una geometria a nastro orizzontale dai campioni di TrackSurface.
 * Supporta halfWidth e lateralOffset dinamici per campione (larghezza variabile FIA)
 * e tiling UV metrico proporzionale alla larghezza effettiva.
 */
function buildRibbonFromSamples(
  samples,
  halfWidth,
  lateralOffset = 0,
  yOffset = 0.02,
  filterFn = null,
  uvOptions = null
) {
  const count = samples.length;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const hwIsFn = typeof halfWidth === 'function';
  const latIsFn = typeof lateralOffset === 'function';

  for (let i = 0; i <= count; i++) {
    const sampleIdx = i % count;
    const s = samples[sampleIdx];
    const t = i / count;
    const y = (s.y ?? 0) + yOffset;
    const hw = hwIsFn ? halfWidth(s, sampleIdx) : halfWidth;
    const lat = latIsFn ? lateralOffset(s, sampleIdx) : lateralOffset;

    const cx = s.x + s.nx * lat;
    const cz = s.z + s.nz * lat;

    const lx = cx + s.nx * hw;
    const lz = cz + s.nz * hw;
    const rx = cx - s.nx * hw;
    const rz = cz - s.nz * hw;

    positions.push(lx, y, lz);
    positions.push(rx, y, rz);
    normals.push(0, 1, 0, 0, 1, 0);

    if (uvOptions) {
      const vCoord =
        (i === count ? uvOptions.totalLength : (s.distance ?? 0)) /
        uvOptions.vTileMeters;
      const uHalf = hw / uvOptions.uTileMeters;
      uvs.push(-uHalf, vCoord);
      uvs.push(uHalf, vCoord);
    } else {
      uvs.push(0, t);
      uvs.push(1, t);
    }

    if (i < count && (!filterFn || filterFn(s, i))) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Rileva i tratti stradali sopraelevati rispetto a un altro tratto sottostante vicino (es. Suzuka ponte a 8,
 * Monaco Mirabeau/Beau Rivage sopra Portier/Tabac, Interlagos tornanti in discesa).
 */
export function computeOverpassMask(samples) {
  const count = samples.length;
  const minSep = Math.max(20, Math.floor(count * 0.035));
  const isOverpass = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const a = samples[i];
    const ay = a.y ?? 0;
    for (let j = 0; j < count; j += 2) {
      const idxDiff = Math.abs(i - j);
      const circDiff = Math.min(idxDiff, count - idxDiff);
      if (circDiff < minSep) continue;
      const b = samples[j];
      const by = b.y ?? 0;
      if (ay - by < 2.2) continue;
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      if (dx * dx + dz * dz <= 46 * 46) {
        isOverpass[i] = 1;
        break;
      }
    }
  }
  return isOverpass;
}

/**
 * Popola per-vertice `aTrackMeta` (x = rubberGroove, y = brakingZone, z = edgeDust) e vertex colors
 * lungo la traiettoria ideale (`trackSurface.racingLine`). Chiamato sia in build che su refresh asincrono.
 */
function populateRubberedAsphaltMeta(samples, defaultHalfWidth, trackSurface, latSegs, colors, trackMeta) {
  const count = samples.length;
  const cols = latSegs + 1;
  const rl = trackSurface?.racingLine;
  const rlLat = rl?.lateralOffset;
  const rlSpeed = rl?.baseSpeed;

  for (let i = 0; i <= count; i++) {
    const sIdx = i % count;
    const s = samples[sIdx];
    const hw = s.halfWidth ?? defaultHalfWidth;
    const idealLat = rlLat ? (rlLat[sIdx] ?? 0) : 0;
    const vCur = rlSpeed ? (rlSpeed[sIdx] ?? 75) : 75;
    const vNear = rlSpeed ? (rlSpeed[(sIdx + 8) % count] ?? vCur) : vCur;
    const vFar = rlSpeed ? (rlSpeed[(sIdx + 14) % count] ?? vNear) : vNear;
    const drop = Math.max(vCur - vNear, (vCur - vFar) * 0.85);
    const brakingRaw = Math.max(0, Math.min(1, (drop - 3.5) / 16.0));

    for (let c = 0; c < cols; c++) {
      const f = c / latSegs; // 0 (left +hw) .. 1 (right -hw)
      const lat = hw * (1 - 2 * f);
      const distToLine = Math.abs(lat - idealLat);

      const grooveWide = Math.exp(-(distToLine * distToLine) / (2.25 * 2.25));
      const grooveCore = Math.exp(-(distToLine * distToLine) / (1.15 * 1.15));
      const rubberGroove = Math.max(0, Math.min(1, grooveWide * 0.55 + grooveCore * 0.50));
      const brakingLateral = Math.exp(-(distToLine * distToLine) / (2.5 * 2.5));
      const brakingZone = Math.max(0, Math.min(1, brakingRaw * brakingLateral));
      const edgeNorm = Math.max(0, Math.abs(lat) / Math.max(1, hw) - 0.68) / 0.32;
      const edgeDust = Math.max(0, Math.min(1, Math.pow(edgeNorm, 1.45)));

      const vIdx = i * cols + c;
      if (trackMeta) {
        trackMeta[vIdx * 3 + 0] = rubberGroove;
        trackMeta[vIdx * 3 + 1] = brakingZone;
        trackMeta[vIdx * 3 + 2] = edgeDust;
      }
      if (colors) {
        const shade = Math.max(
          0.94,
          Math.min(1.02, 0.985 - rubberGroove * 0.025 + edgeDust * 0.025)
        );
        colors[vIdx * 3 + 0] = shade;
        colors[vIdx * 3 + 1] = shade;
        colors[vIdx * 3 + 2] = Math.min(1.03, shade * 1.01);
      }
    }
  }
}

/**
 * Costruisce il nastro asfalto suddiviso lateralmente in 12 fasce (~1.1m) con attributo per-vertice
 * `aTrackMeta` (rubberGroove, brakingZone, edgeDust) per resa millimetrica lungo `trackSurface.racingLine`.
 */
function buildRubberedAsphaltGeometry(samples, defaultHalfWidth, trackSurface, uvOptions) {
  const count = samples.length;
  const latSegs = 12;
  const cols = latSegs + 1;
  const positions = new Float32Array((count + 1) * cols * 3);
  const normals = new Float32Array((count + 1) * cols * 3);
  const uvs = new Float32Array((count + 1) * cols * 2);
  const colors = new Float32Array((count + 1) * cols * 3);
  const trackMeta = new Float32Array((count + 1) * cols * 3);
  const indices = [];

  for (let i = 0; i <= count; i++) {
    const sIdx = i % count;
    const s = samples[sIdx];
    const y = (s.y ?? 0) + 0.02;
    const hw = s.halfWidth ?? defaultHalfWidth;
    const vCoord = (i === count ? uvOptions.totalLength : (s.distance ?? 0)) / uvOptions.vTileMeters;
    const uHalf = hw / uvOptions.uTileMeters;

    for (let c = 0; c < cols; c++) {
      const f = c / latSegs; // 0 (left +hw) .. 1 (right -hw)
      const lat = hw * (1 - 2 * f);
      const px = s.x + s.nx * lat;
      const pz = s.z + s.nz * lat;

      const vIdx = i * cols + c;
      positions[vIdx * 3 + 0] = px;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = pz;

      normals[vIdx * 3 + 0] = 0;
      normals[vIdx * 3 + 1] = 1;
      normals[vIdx * 3 + 2] = 0;

      uvs[vIdx * 2 + 0] = -uHalf + f * (2 * uHalf);
      uvs[vIdx * 2 + 1] = vCoord;
    }

    if (i < count) {
      const rowA = i * cols;
      const rowB = (i + 1) * cols;
      for (let c = 0; c < latSegs; c++) {
        indices.push(rowA + c, rowA + c + 1, rowB + c);
        indices.push(rowA + c + 1, rowB + c + 1, rowB + c);
      }
    }
  }

  populateRubberedAsphaltMeta(samples, defaultHalfWidth, trackSurface, latSegs, colors, trackMeta);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aTrackMeta', new THREE.BufferAttribute(trackMeta, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const KERB_HEIGHT_PROFILES = Object.freeze({
  fia_standard: [0.018, 0.072, 0.068, 0.014],
  imola_fia: [0.016, 0.056, 0.098, 0.020],
  nordschleife_low: [0.014, 0.048, 0.044, 0.012],
  le_mans_wide: [0.016, 0.068, 0.062, 0.014],
  bathurst_steep: [0.022, 0.118, 0.106, 0.020],
  flat_ripple: [0.014, 0.054, 0.050, 0.012],
  flat_concrete: [0.013, 0.044, 0.042, 0.012],
  fia_wide_smooth: [0.015, 0.062, 0.056, 0.012],
});

/**
 * Costruisce cordoli FIA 3D smussati (profilo trapezoidale rialzato con rampa interna ed esterna).
 */
function build3DKerbGeometry(
  samples,
  sideSign,
  kerbWidth,
  defaultHalfWidth,
  filterFn = null,
  kerbProfile = 'fia_standard'
) {
  const count = samples.length;
  const positions = [];
  const uvs = [];
  const indices = [];
  const heights = KERB_HEIGHT_PROFILES[kerbProfile] || KERB_HEIGHT_PROFILES.fia_standard;

  for (let i = 0; i <= count; i++) {
    const sIdx = i % count;
    const s = samples[sIdx];
    const hw = s.halfWidth ?? defaultHalfWidth;
    const baseY = s.y ?? 0;
    const vCoord = i / count;

    const d0 = sideSign * (hw - 0.04);
    const d1 = sideSign * (hw + kerbWidth * 0.22);
    const d2 = sideSign * (hw + kerbWidth * 0.84);
    const d3 = sideSign * (hw + kerbWidth * 1.02);

    const offsets = [
      [d0, Math.max(0.022, heights[0]), 0.0],
      [d1, heights[1], 0.25],
      [d2, heights[2], 0.82],
      [d3, heights[3], 1.0],
    ];
    for (const [d, dy, u] of offsets) {
      positions.push(s.x + s.nx * d, baseY + dy, s.z + s.nz * d);
      uvs.push(u, vCoord);
    }

    if (i < count && (!filterFn || filterFn(s, i))) {
      const b = i * 4;
      const n = b + 4;
      for (let k = 0; k < 3; k++) {
        if (sideSign > 0) {
          // Lato sinistro (+nx): (b->n) x (b->b+1) = fwd x left = UP (0, +1, 0)
          indices.push(b + k, n + k, b + k + 1);
          indices.push(b + k + 1, n + k, n + k + 1);
        } else {
          // Lato destro (-nx): (b->b+1) x (b->n) = right x fwd = UP (0, +1, 0)
          indices.push(b + k, b + k + 1, n + k);
          indices.push(b + k + 1, n + k + 1, n + k);
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Costruisce la soletta strutturale in cemento sotto tutti i tratti sopraelevati/sovrapposti
 * (Suzuka ponte a 8, Monaco tornanti Mirabeau/Beau Rivage, Interlagos, ecc.).
 */
function buildBridgeDeckGeometry(samples, defaultHalfWidth, thickness = 0.85, kerbWidth = 1.4, overpassMask = null) {
  const count = samples.length;
  const isOverpass = overpassMask || computeOverpassMask(samples);

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= count; i++) {
    const s = samples[i % count];
    const topY = (s.y ?? 0) + 0.01;
    const botY = topY - thickness;
    const spanHalf = Math.max(
      (s.halfWidth ?? defaultHalfWidth) + kerbWidth + 0.8,
      Math.max(s.leftBarrierOffset ?? 0, s.rightBarrierOffset ?? 0) + 0.5
    );
    const u = (s.distance ?? i * 3) / 6.0;

    const lx = s.x + s.nx * spanHalf;
    const lz = s.z + s.nz * spanHalf;
    const rx = s.x - s.nx * spanHalf;
    const rz = s.z - s.nz * spanHalf;

    positions.push(lx, topY, lz); // 0: left top
    positions.push(lx, botY, lz); // 1: left bottom
    positions.push(rx, botY, rz); // 2: right bottom
    positions.push(rx, topY, rz); // 3: right top

    uvs.push(u, 0);
    uvs.push(u, 0.35);
    uvs.push(u, 0.7);
    uvs.push(u, 1);

    if (i < count) {
      const idxA = i % count;
      const idxB = (i + 1) % count;
      if (isOverpass[idxA] || isOverpass[idxB]) {
        const b = i * 4;
        const n = b + 4;
        indices.push(b + 0, b + 1, n + 0);
        indices.push(b + 1, n + 1, n + 0);
        indices.push(b + 1, b + 2, n + 1);
        indices.push(b + 2, n + 2, n + 1);
        indices.push(b + 2, b + 3, n + 2);
        indices.push(b + 3, n + 3, n + 2);
      }
    }
  }

  if (indices.length === 0) return null;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Costruisce muri di contenimento / scarpate solide 3D lungo tutti i tratti rialzati rispetto al terreno
 * (su tutte le 24 piste), garantendo che né la strada né le barriere fluttuino mai nel vuoto.
 */
function buildRoadSubstructureGeometry(samples, trackSurface, defaultBarrierHalfWidth, pitLane = null, overpassMask = null) {
  const count = samples.length;
  const isOverpass = overpassMask || computeOverpassMask(samples);
  const positions = [];
  const uvs = [];
  const indices = [];

  const pitSide = pitLane?.sideSign ?? 0;
  const totalLen = trackSurface?.totalLength || 4500;
  const minNonAdjGap = Math.max(18, Math.round((count * 90) / Math.max(400, totalLen)));

  const appendSideWall = (sideSign, skipFn) => {
    const needMask = new Uint8Array(count);
    const underpassVoidMask = new Uint8Array(count);
    const botYArr = new Float32Array(count + 1);
    const topYArr = new Float32Array(count + 1);

    for (let i = 0; i < count; i++) {
      const s = samples[i];
      const barOff = sideSign > 0
        ? (s.leftBarrierOffset ?? defaultBarrierHalfWidth)
        : (s.rightBarrierOffset ?? defaultBarrierHalfWidth);
      const outerOff = sideSign * (barOff + 0.52);
      const wx = s.x + s.nx * outerOff;
      const wz = s.z + s.nz * outerOff;
      const roadY = s.y ?? 0;
      const groundY = sampleTerrainHeight(trackSurface, wx, wz);
      const gap = roadY - groundY;

      topYArr[i] = roadY + 0.03;
      botYArr[i] = Math.min(groundY - 4.2, roadY - 2.6);
      if (gap > 0.08 || isOverpass[i]) {
        needMask[i] = 1;
      }

      // Evita che il muro di contenimento di un cavalcavia (es. Suzuka ponte a 8) cada dentro la carreggiata sottostante
      if (needMask[i] && isOverpass[i]) {
        for (let j = 0; j < count; j += 2) {
          const idxDiff = Math.abs(i - j);
          const circDiff = Math.min(idxDiff, count - idxDiff);
          if (circDiff < minNonAdjGap) continue;
          const low = samples[j];
          if (roadY - (low.y ?? 0) < 2.2) continue;
          const lowClearHalf = (low.halfWidth ?? 7.0) + (trackSurface?.kerbWidth ?? 1.4) + 3.8;
          const dx = wx - low.x;
          const dz = wz - low.z;
          if (dx * dx + dz * dz < lowClearHalf * lowClearHalf) {
            underpassVoidMask[i] = 1;
            break;
          }
        }
      }
      // Evita anche di chiudere la corsia box o il tunnel sotterraneo uscita pit con muri laterali
      if (
        needMask[i] &&
        pitLane &&
        sideSign === pitSide &&
        (pitLane.mainBarrierSkipMask?.[i] ||
          (pitLane.exitTunnel &&
            pitLane.tunnelSamples?.some(
              (ts) => Math.hypot(wx - ts.x, wz - ts.z) < (pitLane.exitTunnel.widthM ?? 7.2) * 0.65
            )))
      ) {
        underpassVoidMask[i] = 1;
      }
    }
    topYArr[count] = topYArr[0];
    botYArr[count] = botYArr[0];

    // Espandi leggermente la maschera per evitare micro-fessure ai margini di ingresso/uscita
    const expanded = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      if (underpassVoidMask[i]) continue;
      if (needMask[i] || needMask[(i - 1 + count) % count] || needMask[(i + 1) % count]) {
        expanded[i] = 1;
      }
    }

    const baseVertOffset = positions.length / 3;
    for (let i = 0; i <= count; i++) {
      const sIdx = i % count;
      const s = samples[sIdx];
      const barOff = sideSign > 0
        ? (s.leftBarrierOffset ?? defaultBarrierHalfWidth)
        : (s.rightBarrierOffset ?? defaultBarrierHalfWidth);
      const topOff = sideSign * (barOff + 0.46);
      const topY = topYArr[i];
      const botY = botYArr[i];
      const wallDrop = Math.max(0, topY - botY);
      const toeOff = sideSign * (barOff + 0.46 + Math.min(2.6, Math.max(0.85, wallDrop * 0.22)));
      const tx = s.x + s.nx * topOff;
      const tz = s.z + s.nz * topOff;
      const bx = s.x + s.nx * toeOff;
      const bz = s.z + s.nz * toeOff;
      const u = (s.distance ?? i * 3) / 10.0;
      const hSpan = Math.max(1.0, (topY - botY) / 4.0);

      positions.push(tx, topY, tz); // 0: top edge
      positions.push(bx, botY, bz); // 1: bottom toe buried in ground
      uvs.push(u, 0);
      uvs.push(u, hSpan);

      if (i < count && (expanded[i] || expanded[(i + 1) % count]) && (!skipFn || !skipFn(i))) {
        const b = baseVertOffset + i * 2;
        const n = b + 2;
        if (sideSign > 0) {
          indices.push(b + 0, n + 0, b + 1);
          indices.push(b + 1, n + 0, n + 1);
        } else {
          indices.push(b + 0, b + 1, n + 0);
          indices.push(b + 1, n + 1, n + 0);
        }
      }
    }
  };

  const skipLeft = pitLane && pitLane.sideSign > 0 ? (i) => Boolean(pitLane.mainBarrierSkipMask?.[i]) : null;
  const skipRight = pitLane && pitLane.sideSign < 0 ? (i) => Boolean(pitLane.mainBarrierSkipMask?.[i]) : null;

  appendSideWall(1, skipLeft);
  appendSideWall(-1, skipRight);

  // Sottostruttura lato esterno Pit Lane
  if (pitLane?.samples?.length >= 4) {
    const pSamples = pitLane.samples;
    const pSide = pitLane.sideSign;
    let baseVertOffset = positions.length / 3;
    let inRun = false;
    for (let i = 0; i < pSamples.length; i++) {
      const ps = pSamples[i];
      if (ps.inTunnel) {
        inRun = false;
        baseVertOffset = positions.length / 3;
        continue;
      }
      const outOff = (ps.outerBarrierOffset ?? ps.outerEdge ?? 20) + 0.42;
      const [wx, wz] = getPitSampleWorldXZ(ps, pSide, outOff);
      const [bx, bz] = getPitSampleWorldXZ(ps, pSide, outOff + 0.85);
      const roadY = ps.y ?? 0;
      const groundY = sampleTerrainHeight(trackSurface, wx, wz);
      const botY = Math.min(groundY - 4.0, roadY - 2.4);
      const u = (ps.pitArcDist ?? i * 3) / 10.0;
      positions.push(wx, roadY + 0.03, wz);
      positions.push(bx, botY, bz);
      uvs.push(u, 0);
      uvs.push(u, Math.max(1.0, (roadY - botY) / 4.0));

      if (inRun) {
        const curV = positions.length / 3 - 2;
        const prevV = curV - 2;
        if (pSide > 0) {
          indices.push(prevV + 0, curV + 0, prevV + 1);
          indices.push(prevV + 1, curV + 0, curV + 1);
        } else {
          indices.push(prevV + 0, prevV + 1, curV + 0);
          indices.push(prevV + 1, curV + 1, curV + 0);
        }
      }
      inRun = true;
    }
  }

  if (indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Costruisce piloni strutturali verticali sotto i viadotti/tratti sopraelevati.
 */
function buildOverpassPiersMesh(samples, trackSurface, overpassMask, mat) {
  const count = samples.length;
  const pierTransforms = [];
  const step = Math.max(6, Math.round(count / 75));
  for (let i = 0; i < count; i += step) {
    if (!overpassMask[i]) continue;
    const s = samples[i];
    const roadY = s.y ?? 0;
    const groundY = sampleTerrainHeight(trackSurface, s.x, s.z);
    // Piazza il pilone solo se non collide con una strada sottostante centrata esattamente sotto (spostato al bordo)
    const offset = (s.halfWidth ?? trackSurface.halfTrackWidth) + 1.8;
    for (const side of [1, -1]) {
      const px = s.x + s.nx * side * offset;
      const pz = s.z + s.nz * side * offset;
      const chk = queryTrackSurface(trackSurface, px, pz);
      if (chk.surface === 'asphalt' || chk.inPitLane) continue;
      const gy = sampleTerrainHeight(trackSurface, px, pz);
      const h = roadY - gy + 2.5;
      if (h > 3.0 && h < 45.0) {
        pierTransforms.push({ x: px, y: gy - 1.5 + h * 0.5, z: pz, h, yaw: Math.atan2(s.tx, s.tz) });
      }
    }
  }
  if (pierTransforms.length === 0) return null;
  const geo = new THREE.BoxGeometry(1.4, 1.0, 1.8);
  const inst = new THREE.InstancedMesh(geo, mat, pierTransforms.length);
  inst.name = 'OverpassBridgePiers';
  inst.castShadow = true;
  inst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < pierTransforms.length; i++) {
    const p = pierTransforms[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.set(1, p.h, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  return inst;
}

function createCatchFenceTexture(maxAnisotropy = 16) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 256, 256);
  // Rete metallica a rombi FIA ad alta visibilità ma trasparente alla visuale
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.72)';
  ctx.lineWidth = 2.0;
  const step = 16;
  for (let i = -256; i < 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, 256);
    ctx.lineTo(i + 256, 0);
    ctx.stroke();
  }
  // Cavi di rinforzo orizzontali e montante verticale ogni modulo
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 10, 256);
  ctx.fillRect(0, 0, 256, 6);
  ctx.fillRect(0, 128, 256, 5);
  ctx.fillRect(0, 248, 256, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, Math.min(16, Math.floor(Number(maxAnisotropy) || 16)));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Costruisce una Catch-Fence FIA continua (rete metallica + pali + sbraccio inclinato)
 * lungo rettilinei principali, circuiti cittadini e curve con barriere vicine.
 */
function buildContinuousCatchFenceMesh(samples, trackSurface, isStreet, maxAnisotropy = 16) {
  const count = samples.length;
  const totalLength = trackSurface.totalLength || 4000;
  const pitLane = trackSurface.pitLane;
  const pitSide = pitLane?.sideSign ?? 1;

  const positions = [];
  const uvs = [];
  const indices = [];

  const appendSideFence = (sideSign) => {
    const baseVert = positions.length / 3;
    const validSeg = new Uint8Array(count);

    for (let i = 0; i < count; i++) {
      const s = samples[i];
      const dist = s.distance ?? (i / count) * totalLength;
      const progress = dist / totalLength;
      const isMainStraight = progress < 0.09 || progress > 0.91;
      const inPitZone = pitLane && sideSign === pitSide && pitLane.mainBarrierSkipMask?.[i];
      const wantFence = isStreet ? !inPitZone : ((isMainStraight || s.hasKerb) && !inPitZone);
      if (!wantFence) continue;

      const localBar = sideSign > 0
        ? (s.leftBarrierOffset ?? trackSurface.barrierHalfWidth)
        : (s.rightBarrierOffset ?? trackSurface.barrierHalfWidth);
      const fx = s.x + s.nx * sideSign * (localBar + 0.24);
      const fz = s.z + s.nz * sideSign * (localBar + 0.24);
      const chk = queryTrackSurface(trackSurface, fx, fz);
      if (chk.surface === 'asphalt' || chk.inPitLane) continue;
      validSeg[i] = 1;
    }

    for (let i = 0; i <= count; i++) {
      const s = samples[i % count];
      const localBar = sideSign > 0
        ? (s.leftBarrierOffset ?? trackSurface.barrierHalfWidth)
        : (s.rightBarrierOffset ?? trackSurface.barrierHalfWidth);
      const baseOff = sideSign * (localBar + 0.24);
      const topOff = sideSign * (localBar - 0.35); // Sbraccio superiore inclinato verso la pista
      const bx = s.x + s.nx * baseOff;
      const bz = s.z + s.nz * baseOff;
      const mx = s.x + s.nx * baseOff;
      const mz = s.z + s.nz * baseOff;
      const tx = s.x + s.nx * topOff;
      const tz = s.z + s.nz * topOff;
      const baseY = (s.y ?? 0) + 1.08;
      const u = (s.distance ?? i * 3) / 4.2;

      positions.push(bx, baseY, bz);        // 0: base su muretto
      positions.push(mx, baseY + 2.2, mz);  // 1: gomito verticale
      positions.push(tx, baseY + 2.95, tz); // 2: bordo superiore inclinato
      uvs.push(u, 0);
      uvs.push(u, 0.72);
      uvs.push(u, 1);

      if (i < count && validSeg[i] && validSeg[(i + 1) % count]) {
        const b = baseVert + i * 3;
        const n = b + 3;
        indices.push(b + 0, b + 1, n + 0, b + 1, n + 1, n + 0);
        indices.push(b + 1, b + 2, n + 1, b + 2, n + 2, n + 1);
      }
    }
  };

  appendSideFence(1);
  appendSideFence(-1);

  if (indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const tex = createCatchFenceTexture(maxAnisotropy);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: 0xe2e8f0,
    roughness: 0.55,
    metalness: 0.45,
    alphaTest: 0.35,
    transparent: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'FIA_ContinuousCatchFence';
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * Costruisce un muretto/barriera 3D sagomato FIA (zoccolo New Jersey svasato + parete sponsor + coronamento).
 */
function buildBarrierGeometry(
  samples,
  sideSign,
  defaultBarrierHalfWidth,
  thickness = 0.48,
  height = 1.18,
  skipSegmentFn = null
) {
  const count = samples.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  const totalSamples = count;
  // 7 vertici per sezione: innerSkirt(0), innerFoot(1), innerShoulder(2), innerTop(3), outerTop(4), outerBase(5), outerSkirt(6)
  // Le gonne verticali scendono fino a baseY - 0.90 per evitare fessure visive dove il terreno è scavato sotto la strada
  for (let i = 0; i <= count; i++) {
    const s = samples[i % count];
    const u = sideSign > 0 ? i / totalSamples : 1 - (i / totalSamples);
    const baseOffset =
      sideSign > 0
        ? (s.leftBarrierOffset ?? defaultBarrierHalfWidth)
        : (s.rightBarrierOffset ?? defaultBarrierHalfWidth);
    const footOffset = sideSign * Math.max(0.2, baseOffset - 0.14);
    const innerOffset = sideSign * baseOffset;
    const outerOffset = sideSign * (baseOffset + thickness);
    const baseY = s.y ?? 0;
    const skirtY = baseY - 0.90;

    const fx = s.x + s.nx * footOffset;
    const fz = s.z + s.nz * footOffset;
    const ix = s.x + s.nx * innerOffset;
    const iz = s.z + s.nz * innerOffset;
    const ox = s.x + s.nx * outerOffset;
    const oz = s.z + s.nz * outerOffset;

    positions.push(fx, skirtY, fz);                 // 0: inner foundation skirt
    positions.push(fx, baseY, fz);                  // 1: inner foot (New Jersey flare)
    positions.push(ix, baseY + 0.34, iz);           // 2: inner shoulder
    positions.push(ix, baseY + height, iz);         // 3: inner top
    positions.push(ox, baseY + height, oz);         // 4: outer top
    positions.push(ox, baseY, oz);                  // 5: outer bottom
    positions.push(ox, skirtY, oz);                 // 6: outer foundation skirt

    uvs.push(u, 0.0);
    uvs.push(u, 0.0);
    uvs.push(u, 0.29);
    uvs.push(u, 1.0);
    uvs.push(u, 1.0);
    uvs.push(u, 0.0);
    uvs.push(u, 0.0);

    if (i < count && (!skipSegmentFn || !skipSegmentFn(i))) {
      const b = i * 7;
      const n = b + 7;
      for (let k = 0; k < 6; k++) {
        indices.push(b + k, b + k + 1, n + k);
        indices.push(b + k + 1, n + k + 1, n + k);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Crea una corona di montagne / colline / dune all'orizzonte ancorata alla quota reale del perimetro circuito.
 * Sui circuiti costieri (es. Monaco lato Mediterraneo) lascia aperto il lato mare.
 */
function addDistantHorizonHills(group, biome, centerX, centerZ, bounds, groundMat, trackSurface = null, trackId = '') {
  const spanX = (bounds.maxX - bounds.minX) || 800;
  const spanZ = (bounds.maxZ - bounds.minZ) || 800;
  const trackRadius = Math.hypot(spanX, spanZ) * 0.5;
  const innerR = Math.max(trackRadius + 240, 780);
  const outerR = innerR + 780;

  const segAz = 96;
  const segRad = 4;
  const isMonaco = trackId === 'monaco_2026';
  const isDesert = biome?.biomeId === 'desert_night';
  const isUrban = biome?.biomeId === 'urban_street' && !isMonaco;
  if (isUrban) return;

  const maxHeight = isMonaco ? 145 : isDesert ? 28 : 68;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  const isWoodlandHills = !isMonaco && !isDesert && biome?.vegetationProfile !== 'coastal_dunes';
  const hillBaseR = isWoodlandHills ? 0.56 : biome?.vegetationProfile === 'coastal_dunes' ? 0.88 : 0.92;
  const hillBaseG = isWoodlandHills ? 0.62 : biome?.vegetationProfile === 'coastal_dunes' ? 0.85 : 0.90;
  const hillBaseB = isWoodlandHills ? 0.50 : biome?.vegetationProfile === 'coastal_dunes' ? 0.78 : 0.86;

  for (let r = 0; r <= segRad; r++) {
    const tRad = r / segRad;
    const rad = innerR + (outerR - innerR) * tRad;
    const profile = Math.sin(tRad * Math.PI);
    const radEnvelope = Math.pow(profile, 0.85);

    for (let a = 0; a <= segAz; a++) {
      const theta = (a / segAz) * Math.PI * 2;
      const x = centerX + Math.cos(theta) * rad;
      const z = centerZ + Math.sin(theta) * rad;

      let seaMask = 1.0;
      if (isMonaco) {
        // Monaco: Alpi Marittime / Tête de Chien a nord-ovest (cos<0.2, sin<0.25), aperto verso il Mediterraneo a sud-est
        const dirSea = Math.cos(theta) * 0.65 + Math.sin(theta) * 0.76;
        seaMask = Math.max(0.0, Math.min(1.0, (0.15 - dirSea) * 2.2));
      }

      const ridgeWave =
        0.52 +
        0.24 * Math.sin(theta * 3.0 + 0.7) +
        0.15 * Math.cos(theta * 7.0 - 1.2) +
        0.09 * Math.sin(theta * 13.0 + 2.1);

      const edgeBaseY = trackSurface ? sampleTerrainHeight(trackSurface, x, z) : 0;
      const y = edgeBaseY + maxHeight * radEnvelope * ridgeWave * seaMask - 1.5;

      positions.push(x, y, z);
      uvs.push((a / segAz) * 18, tRad * 3);
      const ridgeShade = isWoodlandHills ? 1.0 - 0.14 * radEnvelope : 1.0 - 0.06 * radEnvelope;
      colors.push(hillBaseR * ridgeShade, hillBaseG * ridgeShade, hillBaseB * ridgeShade);
    }
  }

  const stride = segAz + 1;
  for (let r = 0; r < segRad; r++) {
    for (let a = 0; a < segAz; a++) {
      const i0 = r * stride + a;
      const i1 = i0 + 1;
      const i2 = i0 + stride;
      const i3 = i2 + 1;
      indices.push(i0, i2, i1);
      indices.push(i1, i2, i3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const hillsMesh = new THREE.Mesh(geo, groundMat);
  hillsMesh.name = 'DistantHorizonHills';
  hillsMesh.receiveShadow = true;
  group.add(hillsMesh);
}

/**
 * Costruisce una geometria a nastro orizzontale sui campioni aperti della pit lane.
 */
function buildOpenPitRibbon(pitSamples, sideSign, innerFn, outerFn, yOffset = 0.022, uvOpts = null) {
  const count = pitSamples.length;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < count; i++) {
    const s = pitSamples[i];
    const inOff = innerFn(s, i);
    const outOff = outerFn(s, i);
    const y = (s.y ?? 0) + yOffset;

    const [ix, iz] = getPitSampleWorldXZ(s, sideSign, inOff);
    const [ox, oz] = getPitSampleWorldXZ(s, sideSign, outOff);

    // Orientamento triangoli coerente con normale +Y indipendentemente da sideSign (+1 o -1)
    if (sideSign > 0) {
      positions.push(ox, y, oz);
      positions.push(ix, y, iz);
    } else {
      positions.push(ix, y, iz);
      positions.push(ox, y, oz);
    }
    normals.push(0, 1, 0, 0, 1, 0);

    if (uvOpts) {
      const vCoord = s.pitArcDist / uvOpts.vTileMeters;
      const uSpan = Math.max(0.1, Math.abs(outOff - inOff)) / uvOpts.uTileMeters;
      uvs.push(0, vCoord);
      uvs.push(uSpan, vCoord);
    } else {
      const t = i / Math.max(1, count - 1);
      uvs.push(0, t);
      uvs.push(1, t);
    }

    if (i < count - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Costruisce un muretto 3D aperto (pit wall o barriera rampa ingresso/uscita) lungo una sequenza di campioni.
 */
function buildOpenPitWallGeometry(
  pitSamples,
  sideSign,
  innerFn,
  outerFn,
  height = 1.12,
  filterSegFn = null,
  uDivisor = 8.0
) {
  const count = pitSamples.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < count; i++) {
    const s = pitSamples[i];
    const inOff = innerFn(s, i);
    const outOff = outerFn(s, i);
    const baseY = s.y ?? 0;
    const skirtY = baseY - 0.85;
    const u = (sideSign > 0 ? 1 : -1) * (s.pitArcDist / Math.max(1e-3, uDivisor));

    const [ix, iz] = getPitSampleWorldXZ(s, sideSign, inOff);
    const [ox, oz] = getPitSampleWorldXZ(s, sideSign, outOff);

    positions.push(ix, skirtY, iz);         // 0: inner foundation skirt
    positions.push(ix, baseY, iz);          // 1: inner bottom
    positions.push(ix, baseY + height, iz); // 2: inner top
    positions.push(ox, baseY + height, oz); // 3: outer top
    positions.push(ox, baseY, oz);          // 4: outer bottom
    positions.push(ox, skirtY, oz);         // 5: outer foundation skirt

    uvs.push(u, 0);
    uvs.push(u, 0);
    uvs.push(u, 1);
    uvs.push(u, 1);
    uvs.push(u, 0);
    uvs.push(u, 0);

    if (i < count - 1 && (!filterSegFn || filterSegFn(s, pitSamples[i + 1], i))) {
      const b = i * 6;
      const n = b + 6;
      for (let k = 0; k < 5; k++) {
        indices.push(b + k, b + k + 1, n + k);
        indices.push(b + k + 1, n + k + 1, n + k);
      }
    }
  }

  if (indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Costruisce il gruppo 3D completo della Pit Lane (asfalto, pit wall, barriere rampa,
 * segnaletica 60/80 km/h e gli 11 Box Scuderie con piazzole pit-stop).
 * Viene aggiunto al TrackGroup DOPO group.children[3] per preservare l'indice asfalto pista.
 */
function buildPitLaneMeshGroup(trackSurface, biome, sharedBarrierMat, maxAnisotropy = 16) {
  const pitLane = trackSurface?.pitLane;
  if (!pitLane || !pitLane.samples || pitLane.samples.length < 4) {
    return null;
  }

  const pitGroup = new THREE.Group();
  pitGroup.name = 'PitLaneGroup';

  const { samples, sideSign, garages } = pitLane;

  // 1. Nastro asfalto Pit Lane (fast lane + working lane + raccordi ingresso/uscita)
  const pitAsphaltMat = new THREE.MeshPhysicalMaterial({
    map: createAsphaltTexture(maxAnisotropy),
    color: 0x8a919c,
    roughness: 0.94,
    metalness: 0.0,
    specularIntensity: 0.18,
    diffuseRoughness: 0.5,
    envMapIntensity: 0.14,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  pitAsphaltMat.userData.baseTintHex = 0x8a919c;
  pitAsphaltMat.userData.colorScale = 1.0;

  const pitAsphaltGeo = buildOpenPitRibbon(
    samples,
    sideSign,
    (s) =>
      s.zone === 'speed_zone'
        ? s.pitWallOuter - 0.1
        : s.isCustomExitSpline
          ? s.innerEdge - (s.inTunnel ? 0.12 : 0.25)
          : Math.max(s.trackHalfWidth - 0.35, s.innerEdge - 0.25),
    (s) => (s.zone === 'speed_zone' ? s.garageFront + 0.45 : s.outerEdge + 0.45),
    0.022,
    { uTileMeters: 6.0, vTileMeters: 8.0 }
  );
  const pitAsphaltMesh = new THREE.Mesh(pitAsphaltGeo, pitAsphaltMat);
  pitAsphaltMesh.name = 'PitLaneAsphalt';
  pitAsphaltMesh.receiveShadow = true;
  pitGroup.add(pitAsphaltMesh);

  // 2. Muretto separatore Pit Wall + fascia superiore + attenuatore d'urto all'ingresso
  const pitWallMat = new THREE.MeshPhysicalMaterial({
    color: 0xa6aeb8,
    roughness: 0.84,
    metalness: 0.04,
    diffuseRoughness: 0.5,
    envMapIntensity: 0.24,
    side: THREE.DoubleSide,
  });
  const pitWallGeo = buildOpenPitWallGeometry(
    samples,
    sideSign,
    (s) => s.pitWallInner,
    (s) => s.pitWallOuter,
    1.12,
    (a, b) => a.hasPitWall && b.hasPitWall
  );
  if (pitWallGeo) {
    const pitWallMesh = new THREE.Mesh(pitWallGeo, pitWallMat);
    pitWallMesh.name = 'PitWallConcrete';
    pitWallMesh.castShadow = true;
    pitWallMesh.receiveShadow = true;
    pitGroup.add(pitWallMesh);
  }

  // Corrimano metallico + fascia rossa/bianca sopra il pit wall
  const pitRailMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.52,
    metalness: 0.45,
    envMapIntensity: 0.35,
    side: THREE.DoubleSide,
  });
  const pitWallCapGeo = buildOpenPitWallGeometry(
    samples,
    sideSign,
    (s) => s.pitWallInner + 0.08,
    (s) => s.pitWallOuter - 0.08,
    0.12,
    (a, b) => a.hasPitWall && b.hasPitWall
  );
  if (pitWallCapGeo) {
    pitWallCapGeo.translate(0, 1.12, 0);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xe10600,
      roughness: 0.65,
      metalness: 0.08,
      envMapIntensity: 0.32,
      side: THREE.DoubleSide,
    });
    const pitWallCapMesh = new THREE.Mesh(pitWallCapGeo, capMat);
    pitWallCapMesh.name = 'PitWallTopTrim';
    pitGroup.add(pitWallCapMesh);
  }

  // Attenuatore giallo/nero sul muso d'ingresso del pit wall
  const firstWallSample = samples.find((s) => s.hasPitWall);
  if (firstWallSample) {
    const noseOffset = (firstWallSample.pitWallInner + firstWallSample.pitWallOuter) * 0.5;
    const noseMesh = new THREE.Mesh(
      new THREE.BoxGeometry(pitLane.config.pitWallThickness + 0.16, 1.05, 1.4),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        roughness: 0.58,
        metalness: 0.06,
        envMapIntensity: 0.32,
      })
    );
    noseMesh.position.set(
      firstWallSample.trackX + firstWallSample.trackNx * sideSign * noseOffset - firstWallSample.trackTx * 0.7,
      (firstWallSample.y ?? 0) + 0.525,
      firstWallSample.trackZ + firstWallSample.trackNz * sideSign * noseOffset - firstWallSample.trackTz * 0.7
    );
    noseMesh.rotation.y = Math.atan2(firstWallSample.trackTx, firstWallSample.trackTz);
    noseMesh.castShadow = true;
    noseMesh.receiveShadow = true;
    pitGroup.add(noseMesh);
  }

  // 4. Barriere esterne delle rampe di ingresso e uscita (chiudono il varco verso il guardrail principale)
  // Usa uDivisor = trackSurface.totalLength per allineare 1:1 il tiling rosso-bianco di sharedBarrierMat
  const outerEntryBarrierGeo = buildOpenPitWallGeometry(
    samples,
    sideSign,
    (s) => s.outerBarrierOffset,
    (s) => s.outerBarrierOffset + 0.45,
    1.15,
    (a, b) => a.sMeters < pitLane.garageRowStartM && b.sMeters <= pitLane.garageRowStartM + 3.0,
    trackSurface.totalLength
  );
  if (outerEntryBarrierGeo) {
    const m = new THREE.Mesh(outerEntryBarrierGeo, sharedBarrierMat);
    m.name = 'PitEntryOuterBarrier';
    m.castShadow = true;
    m.receiveShadow = true;
    pitGroup.add(m);
  }

  const outerExitBarrierGeo = buildOpenPitWallGeometry(
    samples,
    sideSign,
    (s) => s.outerBarrierOffset,
    (s) => s.outerBarrierOffset + 0.45,
    1.15,
    (a, b) =>
      a.sMeters >= pitLane.garageRowEndM - 3.0 &&
      b.sMeters > pitLane.garageRowEndM &&
      !(a.inTunnel && b.inTunnel),
    trackSurface.totalLength
  );
  if (outerExitBarrierGeo) {
    const m = new THREE.Mesh(outerExitBarrierGeo, sharedBarrierMat);
    m.name = 'PitExitOuterBarrier';
    m.castShadow = true;
    m.receiveShadow = true;
    pitGroup.add(m);
  }

  // 5. Segnaletica orizzontale: linea bianca divisoria Fast Lane / Working Lane + linee Speed Limit
  const whiteLineMat = new THREE.MeshStandardMaterial({
    color: 0xe8edf5,
    roughness: 0.84,
    metalness: 0.0,
    envMapIntensity: 0.35,
  });
  const redStripeMat = new THREE.MeshStandardMaterial({
    color: 0xe10600,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.35,
  });

  const speedSamples = samples.filter((s) => s.zone === 'speed_zone');
  if (speedSamples.length >= 2) {
    const dividerGeo = buildOpenPitRibbon(
      speedSamples,
      sideSign,
      (s) => s.fastLaneOuter - 0.08,
      (s) => s.fastLaneOuter + 0.08,
      0.032
    );
    const dividerMesh = new THREE.Mesh(dividerGeo, whiteLineMat);
    dividerMesh.name = 'PitFastLaneDivider';
    dividerMesh.receiveShadow = true;
    pitGroup.add(dividerMesh);
  }

  // Linee trasversali inizio/fine zona pit lane sull'asfalto (senza cartelli verticali km/h)
  const addSpeedLimitGate = (frame, isEndSign) => {
    if (!frame) return;
    const laneSpan = Math.max(4.0, frame.garageFront - frame.pitWallOuter);
    const midOffset = (frame.pitWallOuter + frame.garageFront) * 0.5;
    const gateHeading = Math.atan2(frame.trackTx, frame.trackTz);

    const gateGroup = new THREE.Group();
    gateGroup.position.set(
      frame.trackX + frame.trackNx * sideSign * midOffset,
      frame.y ?? 0,
      frame.trackZ + frame.trackNz * sideSign * midOffset
    );
    gateGroup.rotation.y = gateHeading;

    // Linea bianca + fascia rossa FIA sull'asfalto
    const whiteStrip = new THREE.Mesh(new THREE.PlaneGeometry(laneSpan, 0.42), whiteLineMat);
    whiteStrip.rotation.x = -Math.PI / 2;
    whiteStrip.position.set(0, 0.035, 0);
    gateGroup.add(whiteStrip);

    const redStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(laneSpan, 0.24),
      isEndSign ? pitRailMat : redStripeMat
    );
    redStrip.rotation.x = -Math.PI / 2;
    redStrip.position.set(0, 0.036, isEndSign ? 0.34 : -0.34);
    gateGroup.add(redStrip);

    pitGroup.add(gateGroup);
  };

  addSpeedLimitGate(pitLane.speedLimitStartFrame, false);
  addSpeedLimitGate(pitLane.speedLimitEndFrame, true);

  // 6. Architettura Completa Pit Lane (Box F1 arredati, Gantry Aerei, Muretto Ingegneri,
  //    Portali FIA 60/80 + Semaforo Uscita Live e Tunnel d'Uscita Yas Marina)
  const arch = buildPitArchitecture3D({
    trackSurface,
    pitLane,
    biome,
    maxAnisotropy,
    whiteLineMat,
    redStripeMat,
    pitRailMat,
  });
  pitGroup.add(arch.group);

  return {
    group: pitGroup,
    pitAsphaltMat,
    pitWallMat,
    garageFloorMat: arch.garageFloorMat,
    garageWallMat: arch.garageWallMat,
    setQuality: arch.setQuality,
    update: arch.update,
    dispose: arch.dispose,
    meta: arch.meta,
  };
}

function hydrateTrackPbrMaterials({
  biome,
  asphaltMat,
  groundMat,
  runoffMat,
  kerbMat,
  barrierMat,
  bridgeDeckMat,
  gantryMat,
  pitAsphaltMat,
  pitWallMat,
  garageFloorMat,
  garageWallMat,
  groundRepeatX,
  groundRepeatY,
  kerbRepeatY,
  barrierRepeatX,
  maxAnisotropy = 16,
}) {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const aniso = Math.max(1, Math.min(16, Math.floor(Number(maxAnisotropy) || 16)));
  let disposed = false;
  const ownedTextures = [];

  const registerTex = (tex) => {
    if (tex) {
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = aniso;
      tex.needsUpdate = true;
      ownedTextures.push(tex);
    }
    return tex;
  };

  const applyFullPbrSet = (
    mat,
    set,
    { tintHex = null, normalScale = 0.65, useRoughnessMap = true } = {}
  ) => {
    if (!mat || !set) return;
    if (disposed) {
      set.map?.dispose?.();
      set.normalMap?.dispose?.();
      set.roughnessMap?.dispose?.();
      return;
    }
    const prevMap = mat.map;
    if (set.map) {
      mat.map = registerTex(set.map);
      if (prevMap && prevMap !== set.map) prevMap.dispose?.();
    }
    if (set.normalMap) {
      mat.normalMap = registerTex(set.normalMap);
      mat.normalScale?.set?.(normalScale, normalScale);
    }
    if (set.roughnessMap) {
      if (useRoughnessMap) {
        mat.roughnessMap = registerTex(set.roughnessMap);
      } else {
        set.roughnessMap.dispose?.();
      }
    }
    if (tintHex !== null && tintHex !== undefined) {
      mat.color.setHex(tintHex);
    }
    mat.needsUpdate = true;
  };

  const applySurfaceDetailOnly = (mat, set, { normalScale = 0.4 } = {}) => {
    if (!mat || !set) return;
    // Mantiene la mappa colore procedurale (es. cordoli/guardrail F1) e rilascia il clone albedo inutilizzato
    set.map?.dispose?.();
    if (disposed) {
      set.normalMap?.dispose?.();
      set.roughnessMap?.dispose?.();
      return;
    }
    if (set.normalMap) {
      mat.normalMap = registerTex(set.normalMap);
      mat.normalScale?.set?.(normalScale, normalScale);
    }
    if (set.roughnessMap) {
      mat.roughnessMap = registerTex(set.roughnessMap);
    }
    mat.needsUpdate = true;
  };

  // Asfalto pista: base UV leggera (normalScale 0.30) così prevale lo shader stocastico ruotato 1.8m senza tiling
  assetManager3D
    .loadPBRTextureSet(biome.asphaltTextureId, { repeatX: 1, repeatY: 1, anisotropy: aniso })
    .then((set) => {
      applyFullPbrSet(asphaltMat, set, {
        tintHex: biome.asphaltTint,
        normalScale: 0.30,
      });
      if (asphaltMat && !disposed) {
        const baseTint = asphaltMat.userData?.baseTintHex ?? biome.asphaltTint ?? 0x9298a2;
        const colorScale = asphaltMat.userData?.colorScale ?? 0.90;
        asphaltMat.color.setHex(baseTint).multiplyScalar(colorScale);
      }
    });

  const isOrganicMatteGround =
    biome.groundTextureId === 'grass_004' ||
    biome.groundTextureId === 'coast_sand_01' ||
    biome.groundTextureId === 'gravelly_sand';

  assetManager3D
    .loadPBRTextureSet(biome.groundTextureId, {
      repeatX: groundRepeatX,
      repeatY: groundRepeatY,
      anisotropy: aniso,
    })
    .then((set) => {
      applyFullPbrSet(groundMat, set, {
        tintHex: biome.groundTint,
        normalScale: isOrganicMatteGround ? 0.28 : 0.52,
        // Erba e sabbia opache: evita il washout speculare Fresnel ad angoli radenti con HDRI
        useRoughnessMap: !isOrganicMatteGround,
      });
    });

  assetManager3D
    .loadPBRTextureSet(biome.runoffTextureId, { repeatX: 1, repeatY: 1, anisotropy: aniso })
    .then((set) => {
      if (runoffMat?.userData?.hasCustomRunoffMap) {
        applySurfaceDetailOnly(runoffMat, set, { normalScale: 0.42 });
      } else {
        applyFullPbrSet(runoffMat, set, {
          tintHex: biome.runoffTint,
          normalScale: 0.48,
          useRoughnessMap: biome.runoffTextureId !== 'gravelly_sand',
        });
      }
    });

  assetManager3D
    .loadPBRTextureSet(biome.wallTextureId, {
      repeatX: 1,
      repeatY: Math.max(40, Math.round(kerbRepeatY * 0.5)),
      anisotropy: aniso,
    })
    .then((set) => {
      applySurfaceDetailOnly(kerbMat, set, { normalScale: 0.30 });
    });

  assetManager3D
    .loadPBRTextureSet(biome.metalTextureId, {
      repeatX: Math.max(40, Math.round(barrierRepeatX * 0.5)),
      repeatY: 1,
      anisotropy: aniso,
    })
    .then((set) => {
      applySurfaceDetailOnly(barrierMat, set, { normalScale: 0.34 });
    });

  if (bridgeDeckMat) {
    assetManager3D
      .loadPBRTextureSet(biome.wallTextureId, { repeatX: 1, repeatY: 1, anisotropy: aniso })
      .then((set) => {
        applyFullPbrSet(bridgeDeckMat, set, { tintHex: 0x9aa4b2, normalScale: 0.55 });
      });
  }

  assetManager3D
    .loadPBRTextureSet(biome.metalTextureId, { repeatX: 2, repeatY: 2, anisotropy: aniso })
    .then((set) => {
      applySurfaceDetailOnly(gantryMat, set, { normalScale: 0.42 });
    });

  if (pitAsphaltMat) {
    assetManager3D
      .loadPBRTextureSet('asphalt_pit_lane', { repeatX: 1, repeatY: 1, anisotropy: aniso })
      .then((set) => {
        applyFullPbrSet(pitAsphaltMat, set, {
          tintHex: pitAsphaltMat.userData?.baseTintHex ?? 0x8a919c,
          normalScale: 0.46,
        });
        if (pitAsphaltMat && !disposed) {
          const baseTint = pitAsphaltMat.userData?.baseTintHex ?? 0x8a919c;
          const colorScale = pitAsphaltMat.userData?.colorScale ?? 0.88;
          pitAsphaltMat.color.setHex(baseTint).multiplyScalar(colorScale);
        }
      });
  }

  if (pitWallMat) {
    assetManager3D
      .loadPBRTextureSet('concrete_wall_007', { repeatX: 1, repeatY: 1, anisotropy: aniso })
      .then((set) => {
        applyFullPbrSet(pitWallMat, set, { tintHex: 0xa2aab4, normalScale: 0.5 });
      });
  }

  if (garageFloorMat) {
    assetManager3D
      .loadPBRTextureSet('concrete_floor_painted', { repeatX: 1, repeatY: 1, anisotropy: aniso })
      .then((set) => {
        applyFullPbrSet(garageFloorMat, set, { tintHex: 0x6b7280, normalScale: 0.45 });
      });
  }

  if (garageWallMat) {
    assetManager3D
      .loadPBRTextureSet('concrete_wall_007', { repeatX: 2, repeatY: 2, anisotropy: aniso })
      .then((set) => {
        applyFullPbrSet(garageWallMat, set, { tintHex: 0x2a3140, normalScale: 0.45 });
      });
  }

  return () => {
    disposed = true;
    for (const tex of ownedTextures) {
      tex?.dispose?.();
    }
    ownedTextures.length = 0;
  };
}

function buildInitialTerrainGrid(trackSurface, centerX, centerZ, planeWidth, planeHeight, gridSize = 97) {
  const samples = trackSurface.samples || [];
  const sampleCount = samples.length;
  const minX = centerX - planeWidth * 0.5;
  const maxX = centerX + planeWidth * 0.5;
  const minZ = centerZ - planeHeight * 0.5;
  const maxZ = centerZ + planeHeight * 0.5;
  const values = new Float32Array(gridSize * gridSize);

  // Calcola quota baseline mediana della pista (evita crateri/muri artificiali su piste con Y negativa come Monaco/Spa/Interlagos)
  let baselineY = 0;
  if (sampleCount > 0) {
    const ys = [];
    const yStep = Math.max(1, Math.floor(sampleCount / 200));
    for (let i = 0; i < sampleCount; i += yStep) ys.push(samples[i].y ?? 0);
    ys.sort((a, b) => a - b);
    baselineY = ys[Math.floor(ys.length * 0.5)] ?? 0;
  }

  const isOverpass = computeOverpassMask(samples);
  const step = Math.max(1, Math.floor(sampleCount / 600));
  for (let r = 0; r < gridSize; r++) {
    const gz = minZ + (r / (gridSize - 1)) * (maxZ - minZ);
    for (let c = 0; c < gridSize; c++) {
      const gx = minX + (c / (gridSize - 1)) * (maxX - minX);
      let bestDistSq = Infinity;
      let bestY = baselineY;
      let bestLowDistSq = Infinity;
      let bestLowY = baselineY;
      for (let i = 0; i < sampleCount; i += step) {
        const s = samples[i];
        const dx = gx - s.x;
        const dz = gz - s.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestY = s.y ?? baselineY;
        }
        if (!isOverpass[i] && d2 < bestLowDistSq) {
          bestLowDistSq = d2;
          bestLowY = s.y ?? baselineY;
        }
      }
      const useLow = bestLowDistSq <= 48 * 48;
      const refY = useLow ? bestLowY : bestY;
      const refDistSq = useLow ? bestLowDistSq : bestDistSq;
      const falloff = Math.exp(-refDistSq / (340 * 340));
      values[r * gridSize + c] = baselineY + (refY - baselineY) * falloff;
    }
  }
  return { size: gridSize, minX, maxX, minZ, maxZ, values };
}

function blendDemGridIntoTerrainGrid(trackSurface, demGrid) {
  const grid = trackSurface?.terrainHeightGrid;
  if (!grid || !demGrid?.valuesDm || !demGrid.size) return;
  const dn = demGrid.size;
  const n = grid.size;
  const samples = trackSurface.samples || [];
  const sampleCount = samples.length;
  const isOverpass = computeOverpassMask(samples);
  const step = Math.max(1, Math.floor(sampleCount / 600));

  const sampleDem = (x, z) => {
    const u = Math.max(0, Math.min(1, (x - demGrid.minX) / Math.max(1e-3, demGrid.maxX - demGrid.minX))) * (dn - 1);
    const v = Math.max(0, Math.min(1, (z - demGrid.minZ) / Math.max(1e-3, demGrid.maxZ - demGrid.minZ))) * (dn - 1);
    const c0 = Math.min(dn - 2, Math.floor(u));
    const r0 = Math.min(dn - 2, Math.floor(v));
    const fx = u - c0;
    const fz = v - r0;
    const vals = demGrid.valuesDm;
    const h00 = vals[r0 * dn + c0] * 0.1;
    const h10 = vals[r0 * dn + c0 + 1] * 0.1;
    const h01 = vals[(r0 + 1) * dn + c0] * 0.1;
    const h11 = vals[(r0 + 1) * dn + c0 + 1] * 0.1;
    return (h00 + (h10 - h00) * fx) * (1 - fz) + (h01 + (h11 - h01) * fx) * fz;
  };

  for (let r = 0; r < n; r++) {
    const gz = grid.minZ + (r / (n - 1)) * (grid.maxZ - grid.minZ);
    for (let c = 0; c < n; c++) {
      const gx = grid.minX + (c / (n - 1)) * (grid.maxX - grid.minX);
      let bestDistSq = Infinity;
      let bestY = 0;
      let bestLowDistSq = Infinity;
      let bestLowY = 0;
      for (let i = 0; i < sampleCount; i += step) {
        const s = samples[i];
        const dx = gx - s.x;
        const dz = gz - s.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestY = s.y ?? 0;
        }
        if (!isOverpass[i] && d2 < bestLowDistSq) {
          bestLowDistSq = d2;
          bestLowY = s.y ?? 0;
        }
      }
      const useLow = bestLowDistSq <= 48 * 48;
      const dist = Math.sqrt(useLow ? bestLowDistSq : bestDistSq);
      const refY = useLow ? bestLowY : bestY;
      const demY = sampleDem(gx, gz);
      if (dist <= 42) {
        grid.values[r * n + c] = refY;
      } else {
        const t = Math.min(1, (dist - 42) / 68);
        const w = t * t * (3 - 2 * t);
        grid.values[r * n + c] = refY * (1 - w) + demY * w;
      }
    }
  }
}

function sampleRawTerrainGrid(trackSurface, x, z) {
  const grid = trackSurface?.terrainHeightGrid;
  if (!grid || !grid.values || grid.size < 2) return 0;
  const n = grid.size;
  const u = Math.max(0, Math.min(1, (x - grid.minX) / Math.max(1e-3, grid.maxX - grid.minX))) * (n - 1);
  const v = Math.max(0, Math.min(1, (z - grid.minZ) / Math.max(1e-3, grid.maxZ - grid.minZ))) * (n - 1);
  const c0 = Math.min(n - 2, Math.floor(u));
  const r0 = Math.min(n - 2, Math.floor(v));
  const fx = u - c0;
  const fz = v - r0;
  const vals = grid.values;
  const h00 = vals[r0 * n + c0];
  const h10 = vals[r0 * n + (c0 + 1)];
  const h01 = vals[(r0 + 1) * n + c0];
  const h11 = vals[(r0 + 1) * n + (c0 + 1)];
  return (h00 + (h10 - h00) * fx) * (1 - fz) + (h01 + (h11 - h01) * fx) * fz;
}

function sculptGrassGeometry(
  grassGeo,
  trackSurface,
  centerX,
  centerZ,
  planeWidth,
  planeHeight,
  segs = 280,
  waterEnv = null,
  biome = null
) {
  const posAttr = grassGeo.getAttribute('position');
  if (!posAttr) return;
  const samples = trackSurface.samples || [];
  const sampleCount = samples.length;
  const kerbW = trackSurface.kerbWidth ?? 1.4;
  const isOverpass = computeOverpassMask(samples);
  const step = Math.max(1, Math.floor(sampleCount / 1200));
  const cols = segs + 1;
  const vertColors = new Float32Array(posAttr.count * 3);
  const vegProfile = biome?.vegetationProfile || 'park';
  const isWoodlandGround =
    biome?.biomeId === 'european_park' || vegProfile === 'park' || vegProfile === 'texas_scrub';
  const isCoastalDunes = vegProfile === 'coastal_dunes';
  const isDesertGround = biome?.biomeId === 'desert_night';

  const validWaterPolys = filterValidWaterPolygons(waterEnv, trackSurface).map((poly) => {
    const pts = poly.points;
    let wMinX = Infinity;
    let wMaxX = -Infinity;
    let wMinZ = Infinity;
    let wMaxZ = -Infinity;
    for (let k = 0; k < pts.length; k++) {
      const px = pts[k][0];
      const pz = pts[k][1];
      if (px < wMinX) wMinX = px;
      if (px > wMaxX) wMaxX = px;
      if (pz < wMinZ) wMinZ = pz;
      if (pz > wMaxZ) wMaxZ = pz;
    }
    return {
      points: pts,
      minX: wMinX,
      maxX: wMaxX,
      minZ: wMinZ,
      maxZ: wMaxZ,
      y: resolveWaterPolygonY(poly, waterEnv, trackSurface),
    };
  });

  for (let i = 0; i < posAttr.count; i++) {
    const wx = centerX + posAttr.getX(i);
    const wz = centerZ + posAttr.getZ(i);

    let bestDistSq = Infinity;
    let bestS = null;
    let bestLowDistSq = Infinity;
    let bestLowS = null;
    for (let j = 0; j < sampleCount; j += step) {
      const s = samples[j];
      const dx = wx - s.x;
      const dz = wz - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestS = s;
      }
      if (!isOverpass[j] && d2 < bestLowDistSq) {
        bestLowDistSq = d2;
        bestLowS = s;
      }
    }

    // Nei tratti con tornanti/cavalcavia sovrapposti (Monaco/Suzuka/Interlagos), ancora il terreno al tratto inferiore
    const useLow = bestLowS !== null && bestLowDistSq <= 48 * 48;
    const refS = useLow ? bestLowS : bestS;
    const dist = Math.sqrt(useLow ? bestLowDistSq : bestDistSq);
    const roadY = refS?.y ?? 0;
    const hw = refS?.halfWidth ?? trackSurface.halfTrackWidth ?? 7.0;
    const maxBar = Math.max(
      refS?.leftBarrierOffset ?? trackSurface.barrierHalfWidth ?? hw + kerbW + 3.0,
      refS?.rightBarrierOffset ?? trackSurface.barrierHalfWidth ?? hw + kerbW + 3.0
    );
    const roadCorridor = Math.max(hw + kerbW + 3.5, maxBar + 0.8);
    const inPit = isInsidePitFootprint(trackSurface.pitLane, wx, wz, 6.0);

    let y;
    if (inPit || dist <= roadCorridor) {
      y = roadY - 0.72;
    } else if (dist <= 56) {
      y = roadY - 0.08;
    } else {
      const demY = sampleRawTerrainGrid(trackSurface, wx, wz);
      const t = Math.min(1, (dist - 56) / 68);
      const w = t * t * (3 - 2 * t);
      y = (roadY - 0.08) * (1 - w) + demY * w;
    }

    // Scava i bacini d'acqua reali (laghi, porti, baie) solo fuori dal corridoio strada/pit
    if (validWaterPolys.length > 0 && !inPit && dist > roadCorridor + 2.5) {
      for (let wi = 0; wi < validWaterPolys.length; wi++) {
        const wp = validWaterPolys[wi];
        if (wx < wp.minX || wx > wp.maxX || wz < wp.minZ || wz > wp.maxZ) continue;
        if (pointInWaterPolygon(wx, wz, wp.points)) {
          y = Math.min(y, wp.y - 2.2);
          break;
        }
      }
    }

    posAttr.setY(i, y);

    // Shading naturale sottobosco / colline / dune tramite vertex color (senza modificare alcuna quota Y)
    let cr = 1.0;
    let cg = 1.0;
    let cb = 1.0;
    if (isWoodlandGround) {
      const forestMix = Math.max(0, Math.min(1, (dist - 24) / 48));
      const slopeBoost = Math.max(0, Math.min(0.14, Math.max(0, y - roadY) * 0.012));
      const shade = Math.min(1, forestMix + slopeBoost);
      cr = 1.0 - shade * 0.36;
      cg = 1.0 - shade * 0.28;
      cb = 1.0 - shade * 0.42;
    } else if (isCoastalDunes) {
      const duneMix = Math.max(0, Math.min(1, (dist - 20) / 55));
      cr = 1.0 - duneMix * 0.08;
      cg = 1.0 - duneMix * 0.11;
      cb = 1.0 - duneMix * 0.18;
    } else if (isDesertGround) {
      const sandMix = Math.max(0, Math.min(1, (dist - 28) / 80));
      cr = 1.0 - sandMix * 0.12;
      cg = 1.0 - sandMix * 0.14;
      cb = 1.0 - sandMix * 0.18;
    }
    vertColors[i * 3] = cr;
    vertColors[i * 3 + 1] = cg;
    vertColors[i * 3 + 2] = cb;
  }

  // Passaggio matematico anti-sovrapposizione: ogni cella della griglia attraversata da asfalto/cordoli/runoff/pit
  // ha i suoi vertici <= quota pavimentazione - 0.55m (impossibile che un triangolo buchi la strada o z-fighti da lontano).
  const minX = centerX - planeWidth * 0.5;
  const maxX = centerX + planeWidth * 0.5;
  const minZ = centerZ - planeHeight * 0.5;
  const maxZ = centerZ + planeHeight * 0.5;
  const cellW = planeWidth / segs;
  const cellH = planeHeight / segs;

  const clampCellAt = (px, pz, maxAllowedY, radiusCells = 1) => {
    const fx = (px - minX) / cellW;
    const fz = (pz - minZ) / cellH;
    const c0 = Math.max(0, Math.min(segs - 1, Math.floor(fx)));
    const r0 = Math.max(0, Math.min(segs - 1, Math.floor(fz)));
    const rMin = Math.max(0, r0 - radiusCells);
    const rMax = Math.min(segs, r0 + 1 + radiusCells);
    const cMin = Math.max(0, c0 - radiusCells);
    const cMax = Math.min(segs, c0 + 1 + radiusCells);
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        const idx = r * cols + c;
        if (idx >= 0 && idx < posAttr.count) {
          const curY = posAttr.getY(idx);
          if (curY > maxAllowedY) {
            posAttr.setY(idx, maxAllowedY);
          }
        }
      }
    }
  };

  for (let i = 0; i < sampleCount; i++) {
    const s = samples[i];
    const hw = (s.halfWidth ?? trackSurface.halfTrackWidth ?? 7.0) + kerbW + 2.4;
    const sy = (s.y ?? 0) - 0.55;
    const barL = s.leftBarrierOffset ?? trackSurface.barrierHalfWidth;
    const barR = s.rightBarrierOffset ?? trackSurface.barrierHalfWidth;
    clampCellAt(s.x, s.z, sy, 1);
    clampCellAt(s.x + s.nx * hw, s.z + s.nz * hw, sy, 1);
    clampCellAt(s.x - s.nx * hw, s.z - s.nz * hw, sy, 1);
    if (barL > hw) {
      const midL = (hw + barL) * 0.5;
      clampCellAt(s.x + s.nx * midL, s.z + s.nz * midL, sy, 1);
      clampCellAt(s.x + s.nx * barL, s.z + s.nz * barL, sy, 1);
    }
    if (barR > hw) {
      const midR = (hw + barR) * 0.5;
      clampCellAt(s.x - s.nx * midR, s.z - s.nz * midR, sy, 1);
      clampCellAt(s.x - s.nx * barR, s.z - s.nz * barR, sy, 1);
    }
  }

  const pitSamples = trackSurface.pitLane?.samples || [];
  const pSide = trackSurface.pitLane?.sideSign ?? 1;
  for (let i = 0; i < pitSamples.length; i++) {
    const ps = pitSamples[i];
    // Sul tratto coperto sotto Curva 1, scava solo 2 campioni dentro le bocche dei portali
    // (coperti dal TopDeck) così il terreno/asfalto sopra Curva 1 rimane 100% integro e i portali sono liberi.
    const nearPortalMouth =
      ps.isCoveredTunnel &&
      ((i >= 2 && !pitSamples[i - 1]?.isCoveredTunnel) ||
        (i >= 3 && !pitSamples[i - 2]?.isCoveredTunnel) ||
        (i + 1 < pitSamples.length && !pitSamples[i + 1]?.isCoveredTunnel) ||
        (i + 2 < pitSamples.length && !pitSamples[i + 2]?.isCoveredTunnel));
    if (ps.isCoveredTunnel && !nearPortalMouth) continue;

    const py = (ps.y ?? 0) - 0.55;
    const rCells = nearPortalMouth ? 0 : 1;
    if (ps.inTunnel) {
      const midOff = (ps.innerEdge + ps.outerBarrierOffset) * 0.5;
      const span = Math.max(2.6, (ps.outerBarrierOffset - ps.innerEdge) * 0.5 + 1.0);
      const [cx, cz] = getPitSampleWorldXZ(ps, pSide, midOff);
      const [lx, lz] = getPitSampleWorldXZ(ps, pSide, midOff + span);
      const [rx, rz] = getPitSampleWorldXZ(ps, pSide, midOff - span);
      clampCellAt(cx, cz, py, rCells);
      clampCellAt(lx, lz, py, rCells);
      clampCellAt(rx, rz, py, rCells);
    } else {
      const midOff = ps.fastLaneCenter ?? 14;
      const [cx, cz] = getPitSampleWorldXZ(ps, pSide, midOff);
      const nx = ps.isCustomExitSpline ? ps.nx : ps.trackNx;
      const nz = ps.isCustomExitSpline ? ps.nz : ps.trackNz;
      clampCellAt(cx, cz, py, 1);
      clampCellAt(cx + (nx ?? 0) * 10, cz + (nz ?? 0) * 10, py, 1);
      clampCellAt(cx - (nx ?? 0) * 10, cz - (nz ?? 0) * 10, py, 1);
    }
  }

  // Salva la griglia esatta scolpita su trackSurface come Single Source of Truth per TrackProps3D & Landmarks
  const sculptedValues = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) {
    sculptedValues[i] = posAttr.getY(i);
  }
  trackSurface.sculptedGroundGrid = {
    segs,
    minX,
    maxX,
    minZ,
    maxZ,
    values: sculptedValues,
  };

  posAttr.needsUpdate = true;
  grassGeo.setAttribute('color', new THREE.BufferAttribute(vertColors, 3));
  grassGeo.computeVertexNormals();
}

/**
 * Interpola l'altezza esatta della mesh terreno `PlaneGeometry(segs x segs)` alle coordinate mondo (wx, wz).
 * Usato per verificare matematicamente che nessun triangolo dell'erba emerga sopra l'asfalto/pit lane.
 */
export function evaluateGrassMeshHeightAt(grassMesh, wx, wz, segs = null) {
  const posAttr = grassMesh?.geometry?.getAttribute?.('position');
  if (!posAttr) return -Infinity;
  const resolvedSegs = segs ?? grassMesh?.userData?.terrainSegs ?? 240;
  const cx = grassMesh.position.x;
  const cz = grassMesh.position.z;
  const lx = wx - cx;
  const lz = wz - cz;
  const minLx = posAttr.getX(0);
  const maxLx = posAttr.getX(resolvedSegs);
  const minLz = posAttr.getZ(0);
  const maxLz = posAttr.getZ(resolvedSegs * (resolvedSegs + 1));
  const u = Math.max(0, Math.min(1, (lx - minLx) / Math.max(1e-6, maxLx - minLx))) * resolvedSegs;
  const v = Math.max(0, Math.min(1, (lz - minLz) / Math.max(1e-6, maxLz - minLz))) * resolvedSegs;
  const c0 = Math.min(resolvedSegs - 1, Math.floor(u));
  const r0 = Math.min(resolvedSegs - 1, Math.floor(v));
  const fx = u - c0;
  const fz = v - r0;
  const cols = resolvedSegs + 1;
  const y00 = posAttr.getY(r0 * cols + c0);
  const y10 = posAttr.getY(r0 * cols + c0 + 1);
  const y01 = posAttr.getY((r0 + 1) * cols + c0);
  const y11 = posAttr.getY((r0 + 1) * cols + c0 + 1);
  // Triangoli PlaneGeometry standard: (00, 01, 10) se fx + fz <= 1, altrimenti (10, 01, 11)
  if (fx + fz <= 1) {
    return y00 + fx * (y10 - y00) + fz * (y01 - y00);
  }
  return y11 + (1 - fx) * (y01 - y11) + (1 - fz) * (y10 - y11);
}

function applySlopeRockTerrainShader(mat, biome) {
  if (!mat || typeof window === 'undefined') return;
  const slopeHex = biome?.slopeRockTint ?? (biome?.biomeId === 'desert_night' ? 0x8b7355 : 0x6f6c64);
  const slopeColor = new THREE.Color(slopeHex);

  chainMaterialOnBeforeCompile(mat, `terrain_slope_${slopeHex.toString(16)}`, (shader) => {
    shader.uniforms.uSlopeRockColor = { value: slopeColor };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSlopeRockColor;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Variazione organica multi-scala per eliminare il tiling piatto sul terreno
        float macroWave = sin(vTerrainWorldPos.x * 0.028) * cos(vTerrainWorldPos.z * 0.031) * 0.5 + 0.5;
        float microWave = sin(vTerrainWorldPos.x * 0.14 + vTerrainWorldPos.z * 0.11) * 0.5 + 0.5;
        diffuseColor.rgb *= mix(0.88, 1.12, macroWave * 0.7 + microWave * 0.3);
        // Sfumatura automatica verso roccia/pietra calcarea sui pendii ripidi
        float slopeAmt = smoothstep(0.84, 0.56, abs(vTerrainWorldNormal.y));
        vec3 rockShade = uSlopeRockColor * mix(0.80, 1.15, microWave);
        diffuseColor.rgb = mix(diffuseColor.rgb, rockShade, slopeAmt * 0.88);`
      );
  });
}

export function buildTrackMeshGroup(trackData, options = {}) {
  const maxAnisotropy = Math.max(
    1,
    Math.min(16, Math.floor(Number(options?.maxAnisotropy ?? assetManager3D.getMaxAnisotropy?.() ?? 16) || 16))
  );
  const group = new THREE.Group();
  group.name = `Track_${trackData.id}`;

  const biome = getTrackBiomeConfig(trackData);
  const visualStyle = getTrackVisualStyle(trackData, biome);
  const trackSurface = options?.trackSurface && options.trackSurface.id === trackData.id
    ? options.trackSurface
    : createTrackSurface(trackData);
  const {
    samples,
    totalLength,
    halfTrackWidth,
    kerbWidth,
    barrierHalfWidth,
    isStreet,
    bounds,
  } = trackSurface;

  // 1. Terreno 3D scolpito ad alta risoluzione (child index 0 — preservato per test UV)
  const padding = 1600;
  const planeWidth = (bounds.maxX - bounds.minX) + padding;
  const planeHeight = (bounds.maxZ - bounds.minZ) + padding;
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;
  const groundRepeatX = Math.max(8, Math.round(planeWidth / biome.groundTileMeters));
  const groundRepeatY = Math.max(8, Math.round(planeHeight / biome.groundTileMeters));

  const TERRAIN_SEGS = 280;
  trackSurface.terrainHeightGrid = buildInitialTerrainGrid(
    trackSurface,
    centerX,
    centerZ,
    planeWidth,
    planeHeight,
    97
  );
  const cachedEnv = getCachedRealEnvironmentData(trackData?.id);
  if (cachedEnv?.heightGrid) {
    blendDemGridIntoTerrainGrid(trackSurface, cachedEnv.heightGrid);
  }

  const grassGeo = new THREE.PlaneGeometry(planeWidth, planeHeight, TERRAIN_SEGS, TERRAIN_SEGS);
  grassGeo.rotateX(-Math.PI / 2);
  sculptGrassGeometry(
    grassGeo,
    trackSurface,
    centerX,
    centerZ,
    planeWidth,
    planeHeight,
    TERRAIN_SEGS,
    cachedEnv?.water || null,
    biome
  );

  const grassMat = new THREE.MeshStandardMaterial({
    map: createGrassTexture(
      groundRepeatX,
      groundRepeatY,
      biome.groundFallbackBase,
      biome.groundFallbackAlt,
      maxAnisotropy
    ),
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  applySlopeRockTerrainShader(grassMat, biome);
  const grassMesh = new THREE.Mesh(grassGeo, grassMat);
  grassMesh.position.set(centerX, 0, centerZ);
  grassMesh.userData.terrainSegs = TERRAIN_SEGS;
  grassMesh.receiveShadow = true;
  group.add(grassMesh);

  // 2a. Banchine / vie di fuga laterali (child index 1 e 2 — preservato per test UV)
  const pitLane = trackSurface.pitLane;
  const pitSideSign = pitLane?.sideSign ?? 0;
  const pitWallGapLimit = Math.max(0.08, (pitLane?.config?.pitWallGap ?? 0.35) - 0.02);

  const isPitCorridorAt = (sideSign, i) => {
    if (!pitLane || sideSign !== pitSideSign) return false;
    return Boolean(pitLane.pitOpeningSkipMask?.[i] || pitLane.mainBarrierSkipMask?.[i]);
  };

  const computeRunoffSpan = (s, i, sideSign, barOffset) => {
    if (isPitCorridorAt(sideSign, i)) {
      return 0.04;
    }
    const hw = s.halfWidth ?? halfTrackWidth;
    // Copre sempre fino oltre il piede della barriera (zero fessure o fossati tra banchina e muretto su tutte le 24 piste)
    return Math.max(0.24, barOffset - hw + 0.50);
  };
  const customRunoffTex = createRunoffTexture(visualStyle, maxAnisotropy);
  const runoffMat = new THREE.MeshStandardMaterial({
    map: customRunoffTex || null,
    color: customRunoffTex ? 0xd8dde6 : (isStreet ? 0x3b424e : 0x565a5e),
    roughness: isStreet ? 0.90 : 0.95,
    metalness: 0.0,
    envMapIntensity: isStreet ? 0.26 : 0.22,
    side: THREE.DoubleSide,
  });
  runoffMat.userData.hasCustomRunoffMap = Boolean(customRunoffTex);
  const runoffUvOptions = { uTileMeters: 5.0, vTileMeters: 8.0, totalLength };
  const isLeftPitOpenMask = (i) => Boolean(pitLane && pitSideSign > 0 && pitLane.pitOpeningSkipMask?.[i]);
  const isRightPitOpenMask = (i) => Boolean(pitLane && pitSideSign < 0 && pitLane.pitOpeningSkipMask?.[i]);

  const leftRunoffGeo = buildRibbonFromSamples(
    samples,
    (s, i) => computeRunoffSpan(s, i, 1, s.leftBarrierOffset ?? barrierHalfWidth) * 0.5,
    (s, i) => (s.halfWidth ?? halfTrackWidth) + computeRunoffSpan(s, i, 1, s.leftBarrierOffset ?? barrierHalfWidth) * 0.5,
    0.012,
    (_s, i) => !isLeftPitOpenMask(i) && !isPitCorridorAt(1, i),
    runoffUvOptions
  );
  const rightRunoffGeo = buildRibbonFromSamples(
    samples,
    (s, i) => computeRunoffSpan(s, i, -1, s.rightBarrierOffset ?? barrierHalfWidth) * 0.5,
    (s, i) => -((s.halfWidth ?? halfTrackWidth) + computeRunoffSpan(s, i, -1, s.rightBarrierOffset ?? barrierHalfWidth) * 0.5),
    0.012,
    (_s, i) => !isRightPitOpenMask(i) && !isPitCorridorAt(-1, i),
    runoffUvOptions
  );
  const leftRunoffMesh = new THREE.Mesh(leftRunoffGeo, runoffMat);
  const rightRunoffMesh = new THREE.Mesh(rightRunoffGeo, runoffMat);
  leftRunoffMesh.receiveShadow = true;
  rightRunoffMesh.receiveShadow = true;
  group.add(leftRunoffMesh, rightRunoffMesh);

  // 2. Nastro d'asfalto con gommatura racingLine + estrusione dinamica ±(width/2) (child index 3)
  const asphaltGeo = buildRubberedAsphaltGeometry(
    samples,
    halfTrackWidth,
    trackSurface,
    { uTileMeters: 7.0, vTileMeters: 10.0, totalLength }
  );
  const asphaltMat = new THREE.MeshPhysicalMaterial({
    map: createAsphaltTexture(maxAnisotropy),
    color: biome.asphaltTint ?? 0x9298a2,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.0,
    specularIntensity: 0.16,
    diffuseRoughness: 0.52,
    envMapIntensity: 0.16,
    side: THREE.DoubleSide,
  });
  asphaltMat.userData.baseTintHex = biome.asphaltTint ?? 0x9298a2;
  asphaltMat.userData.colorScale = 0.90;
  const asphaltMesh = new THREE.Mesh(asphaltGeo, asphaltMat);
  asphaltMesh.receiveShadow = true;
  group.add(asphaltMesh);

  // Linee bianche continue FIA in PBR (aperte sui varchi ingresso/uscita pit lane)
  const isLeftPitOpen = (i) => Boolean(pitLane && pitLane.sideSign > 0 && pitLane.pitOpeningSkipMask?.[i]);
  const isRightPitOpen = (i) => Boolean(pitLane && pitLane.sideSign < 0 && pitLane.pitOpeningSkipMask?.[i]);

  const edgeLineMat = new THREE.MeshStandardMaterial({
    color: 0xeaf0f6,
    roughness: 0.84,
    metalness: 0.0,
    envMapIntensity: 0.24,
    side: THREE.DoubleSide,
  });
  const leftEdgeLineGeo = buildRibbonFromSamples(
    samples,
    0.13,
    (s) => (s.halfWidth ?? halfTrackWidth) - 0.18,
    0.026,
    (_s, i) => !isLeftPitOpen(i)
  );
  const rightEdgeLineGeo = buildRibbonFromSamples(
    samples,
    0.13,
    (s) => -((s.halfWidth ?? halfTrackWidth) - 0.18),
    0.026,
    (_s, i) => !isRightPitOpen(i)
  );
  const leftEdgeLineMesh = new THREE.Mesh(leftEdgeLineGeo, edgeLineMat);
  const rightEdgeLineMesh = new THREE.Mesh(rightEdgeLineGeo, edgeLineMat);
  leftEdgeLineMesh.receiveShadow = true;
  rightEdgeLineMesh.receiveShadow = true;
  group.add(leftEdgeLineMesh, rightEdgeLineMesh);

  // 2b. Soletta ponte universale + piloni su TUTTI i circuiti con tratti sopraelevati/sovrapposti
  const overpassMask = computeOverpassMask(samples);
  const bridgeDeckGeo = buildBridgeDeckGeometry(samples, halfTrackWidth, 0.85, kerbWidth, overpassMask);
  let bridgeDeckMat = null;
  if (bridgeDeckGeo) {
    bridgeDeckMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.28,
      side: THREE.DoubleSide,
    });
    const bridgeDeckMesh = new THREE.Mesh(bridgeDeckGeo, bridgeDeckMat);
    bridgeDeckMesh.name = 'OverpassBridgeDeck';
    bridgeDeckMesh.castShadow = true;
    bridgeDeckMesh.receiveShadow = true;
    group.add(bridgeDeckMesh);

    const piersInst = buildOverpassPiersMesh(samples, trackSurface, overpassMask, bridgeDeckMat);
    if (piersInst) group.add(piersInst);
  }

  // 2c. Muri di contenimento / scarpate solide 3D sotto OGNI tratto sopraelevato rispetto al terreno (24/24 piste)
  const wallTint =
    biome?.retainingWallStyle === 'monaco_stone'
      ? 0xbcb3a4
      : biome?.retainingWallStyle === 'sandstone_wall'
        ? 0xc2b299
        : 0x949ea9;
  const substructureMat = new THREE.MeshPhysicalMaterial({
    color: wallTint,
    roughness: 0.88,
    metalness: 0.04,
    diffuseRoughness: 0.5,
    envMapIntensity: 0.28,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  let currentTrackQualityId = 'high';
  let roadSubstructureMesh = null;
  const rebuildRoadSubstructure = () => {
    const subGeo = buildRoadSubstructureGeometry(samples, trackSurface, barrierHalfWidth, pitLane, overpassMask);
    if (roadSubstructureMesh) {
      roadSubstructureMesh.geometry?.dispose?.();
      if (subGeo) {
        roadSubstructureMesh.geometry = subGeo;
        roadSubstructureMesh.visible = true;
        roadSubstructureMesh.castShadow = currentTrackQualityId === 'high' || currentTrackQualityId === 'ultra';
      } else {
        roadSubstructureMesh.visible = false;
      }
      return;
    }
    if (subGeo) {
      roadSubstructureMesh = new THREE.Mesh(subGeo, substructureMat);
      roadSubstructureMesh.name = 'RoadSubstructure';
      roadSubstructureMesh.castShadow = currentTrackQualityId === 'high' || currentTrackQualityId === 'ultra';
      roadSubstructureMesh.receiveShadow = true;
      roadSubstructureMesh.matrixAutoUpdate = false;
      roadSubstructureMesh.updateMatrix();
      group.add(roadSubstructureMesh);
    }
  };
  rebuildRoadSubstructure();

  // 3. Cordoli 3D FIA smussati sugli apex delle curve (con palette dedicata per circuito)
  const kerbRepeatY = Math.max(100, Math.round(totalLength / 4));
  const kerbMat = new THREE.MeshPhysicalMaterial({
    map: createKerbTexture(trackData.kerbStyle, kerbRepeatY, maxAnisotropy, visualStyle?.kerbOverride || null),
    roughness: 0.90,
    metalness: 0.0,
    diffuseRoughness: 0.4,
    envMapIntensity: 0.20,
  });

  const kerbProfile = trackData.kerbProfile || 'fia_standard';
  const leftKerbGeo = build3DKerbGeometry(
    samples,
    1,
    kerbWidth,
    halfTrackWidth,
    (s, i) => (s.leftHasKerb ?? s.hasKerb) && !isLeftPitOpen(i),
    kerbProfile
  );
  const rightKerbGeo = build3DKerbGeometry(
    samples,
    -1,
    kerbWidth,
    halfTrackWidth,
    (s, i) => (s.rightHasKerb ?? s.hasKerb) && !isRightPitOpen(i),
    kerbProfile
  );
  const leftKerbMesh = new THREE.Mesh(leftKerbGeo, kerbMat);
  const rightKerbMesh = new THREE.Mesh(rightKerbGeo, kerbMat);
  leftKerbMesh.receiveShadow = true;
  rightKerbMesh.receiveShadow = true;
  group.add(leftKerbMesh, rightKerbMesh);

  // 4. Barriere di sicurezza sagomate FIA / muretti 3D continui ai due lati con sponsor GP
  const barrierRepeatX = visualStyle?.barrierSponsors?.length
    ? Math.max(36, Math.round(totalLength / 44))
    : Math.max(120, Math.round(totalLength / 10));
  const barrierMat = new THREE.MeshPhysicalMaterial({
    map: createBarrierTexture(barrierRepeatX, maxAnisotropy, visualStyle),
    roughness: 0.82,
    metalness: 0.08,
    diffuseRoughness: 0.45,
    envMapIntensity: 0.20,
    side: THREE.DoubleSide,
  });

  const skipLeftBarrier =
    pitLane && pitLane.sideSign > 0 ? (i) => Boolean(pitLane.mainBarrierSkipMask[i]) : null;
  const skipRightBarrier =
    pitLane && pitLane.sideSign < 0 ? (i) => Boolean(pitLane.mainBarrierSkipMask[i]) : null;

  const leftBarrierGeo = buildBarrierGeometry(samples, 1, barrierHalfWidth, 0.48, 1.18, skipLeftBarrier);
  const rightBarrierGeo = buildBarrierGeometry(samples, -1, barrierHalfWidth, 0.48, 1.18, skipRightBarrier);
  const leftBarrierMesh = new THREE.Mesh(leftBarrierGeo, barrierMat);
  const rightBarrierMesh = new THREE.Mesh(rightBarrierGeo, barrierMat);
  leftBarrierMesh.castShadow = true;
  leftBarrierMesh.receiveShadow = true;
  rightBarrierMesh.castShadow = true;
  rightBarrierMesh.receiveShadow = true;
  group.add(leftBarrierMesh, rightBarrierMesh);

  // 4b. Catch-fence FIA continua senza buchi lungo rettilinei principali, cittadini e curve esterne
  const continuousCatchFence = buildContinuousCatchFenceMesh(samples, trackSurface, isStreet, maxAnisotropy);
  if (continuousCatchFence) {
    group.add(continuousCatchFence);
  }

  // 5. Linea di partenza/traguardo a scacchi + Portale F1 adattati alla larghezza locale e barriere
  const s0 = samples[0];
  const startHalfW = s0.halfWidth ?? halfTrackWidth;
  const startBarrierL = s0.leftBarrierOffset ?? barrierHalfWidth;
  const startBarrierR = s0.rightBarrierOffset ?? barrierHalfWidth;

  const startLineGeo = new THREE.PlaneGeometry(startHalfW * 2 - 0.5, 2.8);
  startLineGeo.rotateX(-Math.PI / 2);
  const startLineMat = new THREE.MeshStandardMaterial({
    map: createCheckerTexture(maxAnisotropy),
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  const startLineMesh = new THREE.Mesh(startLineGeo, startLineMat);
  startLineMesh.position.set(0, 0.038, 0);
  startLineMesh.receiveShadow = true;

  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(s0.x, s0.y ?? 0, s0.z);
  gantryGroup.rotation.y = Math.atan2(s0.tx, s0.tz);

  const startOnPitWall = Boolean(pitLane && pitLane.pitWallStartM <= 0 && pitLane.pitWallEndM >= 0);
  const pitWallCenterAtStart = pitLane
    ? startHalfW + pitLane.config.pitWallGap + pitLane.config.pitWallThickness * 0.5
    : 0;
  const leftPillarX =
    startOnPitWall && pitLane.sideSign > 0
      ? pitWallCenterAtStart
      : Math.max(startHalfW + kerbWidth + 1.2, startBarrierL + 0.65);
  const rightPillarX =
    startOnPitWall && pitLane.sideSign < 0
      ? -pitWallCenterAtStart
      : -Math.max(startHalfW + kerbWidth + 1.2, startBarrierR + 0.65);
  const gantrySpan = leftPillarX - rightPillarX;

  const pillarGeo = new THREE.BoxGeometry(0.6, 6.5, 0.6);
  const gantryMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.48,
    metalness: 0.45,
    envMapIntensity: 0.52,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0xe10600,
    roughness: 0.62,
    metalness: 0.05,
    envMapIntensity: 0.45,
  });

  const leftPillar = new THREE.Mesh(pillarGeo, gantryMat);
  leftPillar.position.set(leftPillarX, 3.25, 0);
  leftPillar.castShadow = true;

  const rightPillar = new THREE.Mesh(pillarGeo, gantryMat);
  rightPillar.position.set(rightPillarX, 3.25, 0);
  rightPillar.castShadow = true;

  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(gantrySpan + 1.2, 1.1, 0.9), bannerMat);
  topBeam.position.set((leftPillarX + rightPillarX) * 0.5, 6.2, 0);
  topBeam.castShadow = true;

  gantryGroup.add(startLineMesh, leftPillar, rightPillar, topBeam);
  upgradeStartGantryPBR(gantryGroup, {
    gantrySpan,
    leftPillarX,
    rightPillarX,
    trackData,
    biome,
    gantryMat,
    maxAnisotropy,
  });
  group.add(gantryGroup);

  // Caselle bianche della griglia di partenza istanziate (2 draw call invece di 66)
  const gridSlots = computeStartingGridTransforms(trackSurface, 22, trackData.startTransform);
  const gridMat = new THREE.MeshStandardMaterial({
    color: 0xe8edf5,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.45,
  });
  const frontBarGeo = new THREE.BoxGeometry(2.1, 0.02, 0.22);
  const sideBarGeo = new THREE.BoxGeometry(0.18, 0.02, 3.2);
  if (gridSlots.length > 0) {
    const frontInst = new THREE.InstancedMesh(frontBarGeo, gridMat, gridSlots.length);
    frontInst.name = 'GridSlotsFrontBars';
    frontInst.receiveShadow = true;
    const sideInst = new THREE.InstancedMesh(sideBarGeo, gridMat, gridSlots.length * 2);
    sideInst.name = 'GridSlotsSideBars';
    sideInst.receiveShadow = true;

    const slotMat = new THREE.Matrix4();
    const barMat = new THREE.Matrix4();
    const slotPos = new THREE.Vector3();
    const slotQuat = new THREE.Quaternion();
    const slotEuler = new THREE.Euler();
    const unitScale = new THREE.Vector3(1, 1, 1);

    for (let i = 0; i < gridSlots.length; i++) {
      const slot = gridSlots[i];
      slotPos.set(slot.x, (slot.y ?? 0) + 0.036, slot.z);
      slotEuler.set(0, slot.heading, 0);
      slotQuat.setFromEuler(slotEuler);
      slotMat.compose(slotPos, slotQuat, unitScale);

      barMat.makeTranslation(0, 0, 2.35).premultiply(slotMat);
      frontInst.setMatrixAt(i, barMat);

      barMat.makeTranslation(0.96, 0, 0.85).premultiply(slotMat);
      sideInst.setMatrixAt(i * 2, barMat);

      barMat.makeTranslation(-0.96, 0, 0.85).premultiply(slotMat);
      sideInst.setMatrixAt(i * 2 + 1, barMat);
    }
    frontInst.instanceMatrix.needsUpdate = true;
    sideInst.instanceMatrix.needsUpdate = true;
    group.add(frontInst, sideInst);
  }

  // 5b. Pit Lane, Pit Wall, Segnaletica 60/80 e 11 Box Scuderie (aggiunti DOPO group.children[3])
  const builtPitLane = buildPitLaneMeshGroup(trackSurface, biome, barrierMat, maxAnisotropy);
  if (builtPitLane?.group) {
    group.add(builtPitLane.group);
  }
  group.userData.updatePitArchitecture = builtPitLane?.update || null;
  group.userData.pitArchitectureMeta = builtPitLane?.meta || null;

  // 6. Acqua, Landmark Iconici, Props 3D & Orizzonte
  const waterCtrl = buildTrackWater3D(trackSurface, biome, trackData, cachedEnv);
  group.add(waterCtrl.group);
  group.userData.updateWater = waterCtrl.update;

  let landmarksGroup = buildTrackLandmarks3D(trackSurface, biome, trackData);
  group.add(landmarksGroup);

  const builtProps = buildTrackProps3D(group, trackSurface, biome, trackData, { maxAnisotropy });
  group.userData.updatePropsVisibility = builtProps?.updateVisibility || null;

  const pitWallConcreteMesh = group.getObjectByName('PitWallConcrete');
  group.userData.setTrackPropsQuality = (qualityId, vegetationDensity, cullDistanceScale) => {
    currentTrackQualityId = String(qualityId || 'high').toLowerCase();
    const allowSecondaryShadows = currentTrackQualityId === 'high' || currentTrackQualityId === 'ultra';
    leftBarrierMesh.castShadow = allowSecondaryShadows;
    rightBarrierMesh.castShadow = allowSecondaryShadows;
    if (roadSubstructureMesh) roadSubstructureMesh.castShadow = allowSecondaryShadows;
    if (pitWallConcreteMesh) pitWallConcreteMesh.castShadow = allowSecondaryShadows;
    builtProps?.setQuality?.(qualityId, vegetationDensity, cullDistanceScale);
    builtPitLane?.setQuality?.(qualityId);
    waterCtrl?.setQuality?.(qualityId);
  };

  const rebuildHorizonHills = () => {
    const old = group.getObjectByName('DistantHorizonHills');
    if (old) {
      old.geometry?.dispose?.();
      group.remove(old);
    }
    addDistantHorizonHills(group, biome, centerX, centerZ, bounds, grassMat, trackSurface, trackData?.id);
  };
  rebuildHorizonHills();

  const applyDemHeightGrid = (demHeightGrid, waterEnv = null) => {
    if (!demHeightGrid && !waterEnv) return;
    if (demHeightGrid) {
      blendDemGridIntoTerrainGrid(trackSurface, demHeightGrid);
    }
    sculptGrassGeometry(
      grassGeo,
      trackSurface,
      centerX,
      centerZ,
      planeWidth,
      planeHeight,
      TERRAIN_SEGS,
      waterEnv,
      biome
    );
    rebuildRoadSubstructure();
    rebuildHorizonHills();
    if (landmarksGroup) {
      group.remove(landmarksGroup);
      landmarksGroup.traverse((o) => {
        o.geometry?.dispose?.();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) m?.dispose?.();
        }
      });
      landmarksGroup = buildTrackLandmarks3D(trackSurface, biome, trackData);
      group.add(landmarksGroup);
    }
    builtProps?.onTerrainUpdated?.();
  };

  let disposedTerrainSync = false;
  if (typeof window !== 'undefined' && trackData?.id && (!cachedEnv?.heightGrid || !cachedEnv?.water)) {
    loadRealEnvironmentData(trackData.id).then((envData) => {
      if (disposedTerrainSync || !envData) return;
      if (envData.heightGrid || envData.water) {
        applyDemHeightGrid(envData.heightGrid || null, envData.water || null);
      }
      if (envData.water) {
        waterCtrl.applyEnvData(envData);
      }
    });
  }

  // 7. Idratazione asincrona delle texture PBR 2K dal manifest (no-op in Node headless)
  const disposePbr = hydrateTrackPbrMaterials({
    biome,
    asphaltMat,
    groundMat: grassMat,
    runoffMat,
    kerbMat,
    barrierMat,
    bridgeDeckMat: bridgeDeckMat || substructureMat,
    gantryMat,
    pitAsphaltMat: builtPitLane?.pitAsphaltMat || null,
    pitWallMat: builtPitLane?.pitWallMat || null,
    garageFloorMat: builtPitLane?.garageFloorMat || null,
    garageWallMat: builtPitLane?.garageWallMat || null,
    groundRepeatX,
    groundRepeatY,
    kerbRepeatY,
    barrierRepeatX,
    maxAnisotropy,
  });
  if (bridgeDeckMat && substructureMat !== bridgeDeckMat) {
    assetManager3D
      .loadPBRTextureSet('concrete_wall_007', { repeatX: 1, repeatY: 1, anisotropy: maxAnisotropy })
      .then((set) => {
        if (!set || disposedTerrainSync) {
          set?.map?.dispose?.(); set?.normalMap?.dispose?.(); set?.roughnessMap?.dispose?.();
          return;
        }
        set.map.colorSpace = THREE.SRGBColorSpace;
        substructureMat.map = set.map;
        if (set.normalMap) {
          substructureMat.normalMap = set.normalMap;
          substructureMat.normalScale.set(0.55, 0.55);
        }
        if (set.roughnessMap) substructureMat.roughnessMap = set.roughnessMap;
        substructureMat.needsUpdate = true;
      });
  }

  // 7b. Stochastic Surface Detail (world-space) + Maschera 2D Gommatura/Pozzanghere
  const asphaltMask = createTrackAsphaltMask(trackSurface, { size: 1024 });
  applyAsphaltSheenAndWet(asphaltMat, asphaltMask, { isPitLane: false });
  if (builtPitLane?.pitAsphaltMat) {
    applyAsphaltSheenAndWet(builtPitLane.pitAsphaltMat, asphaltMask, { isPitLane: true });
  }
  applySurfaceDetail(grassMat, 'grass');
  applySurfaceDetail(
    runoffMat,
    isStreet || biome.runoffTextureId === 'asphalt_track' ? 'asphalt' : 'gravel'
  );
  applySurfaceDetail(kerbMat, 'kerb');
  if (builtPitLane?.pitWallMat) {
    applySurfaceDetail(builtPitLane.pitWallMat, 'concrete');
    applyStructureDetail(builtPitLane.pitWallMat, {
      kind: 'concrete',
      useLocalBaseY: false,
      baseY: 0,
      grimeHeight: 1.4,
      wetKind: 'hard',
    });
  }
  applySurfaceDetail(substructureMat, 'concrete');
  applyStructureDetail(substructureMat, {
    kind: 'concrete',
    useLocalBaseY: false,
    baseY: -4.0,
    grimeHeight: 1.6,
    wetKind: 'hard',
  });
  applyStructureDetail(barrierMat, {
    kind: 'barrier',
    useLocalBaseY: false,
    baseY: 0,
    grimeHeight: 1.2,
    grimeStrength: 0.16,
    wetKind: 'hard',
  });
  applyTracksideWetness(kerbMat, 'paint');
  applyTracksideWetness(
    runoffMat,
    biome.runoffTextureId === 'gravelly_sand' ? 'soft' : 'asphalt'
  );
  applyTracksideWetness(grassMat, 'soft');
  applyTracksideWetness(edgeLineMat, 'paint');

  // Congela le matrici statiche della pista per evitare ricalcoli per-frame
  group.traverse((obj) => {
    if (obj !== group) {
      obj.matrixAutoUpdate = false;
      obj.updateMatrix();
    }
  });

  const disposeTrackAssets = () => {
    disposedTerrainSync = true;
    disposePbr();
    builtPitLane?.dispose?.();
    asphaltMask?.dispose?.();
    waterCtrl.dispose();
    builtProps?.dispose?.();
  };

  return {
    group,
    trackSurface,
    asphaltMaterial: asphaltMat,
    pitAsphaltMaterial: builtPitLane?.pitAsphaltMat || null,
    kerbMaterial: kerbMat,
    edgeLineMaterial: edgeLineMat,
    asphaltMask,
    refreshAsphaltMask: () => {
      const metaAttr = asphaltGeo?.getAttribute?.('aTrackMeta');
      const colorAttr = asphaltGeo?.getAttribute?.('color');
      if (metaAttr || colorAttr) {
        populateRubberedAsphaltMeta(
          samples,
          halfTrackWidth,
          trackSurface,
          12,
          colorAttr?.array || null,
          metaAttr?.array || null
        );
        if (metaAttr) metaAttr.needsUpdate = true;
        if (colorAttr) colorAttr.needsUpdate = true;
      }
      refreshTrackAsphaltMask(trackSurface);
    },
    biome,
    applyDemHeightGrid,
    disposePbr: disposeTrackAssets,
  };
}

let _previewSharedCheckerTex = null;

/**
 * Costruttore ultra-leggero (<25 ms) per l'anteprima aerea 3D nella sezione Track Select:
 * genera solo terreno a bassa risoluzione, asfalto, linee bianche, cordoli 3D, banchine e traguardo,
 * saltando alberi, tribune, edifici, architettura box, acqua e baking PBR completi.
 */
export function buildTrackPreviewMeshGroup(trackData, options = {}) {
  const group = new THREE.Group();
  group.name = `TrackPreview_${trackData.id}`;

  const biome = getTrackBiomeConfig(trackData);
  const visualStyle = getTrackVisualStyle(trackData, biome);
  const trackSurface =
    options?.trackSurface && options.trackSurface.id === trackData.id
      ? options.trackSurface
      : createTrackPreviewSurface(trackData, 480);

  const {
    samples,
    halfTrackWidth,
    kerbWidth,
    isStreet,
    bounds,
  } = trackSurface;

  const padding = 1400;
  const planeWidth = (bounds.maxX - bounds.minX) + padding;
  const planeHeight = (bounds.maxZ - bounds.minZ) + padding;
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;
  const minY = (bounds.minY ?? 0) - 0.35;

  // 1. Terreno base ultra-veloce (32x32 vertici) colorato secondo il bioma del circuito
  const groundGeo = new THREE.PlaneGeometry(planeWidth, planeHeight, 32, 32);
  groundGeo.rotateX(-Math.PI / 2);
  const posAttr = groundGeo.attributes.position;
  const sampleStep = Math.max(1, Math.floor(samples.length / 96));
  const avgY = ((bounds.minY ?? 0) + (bounds.maxY ?? 0)) * 0.5 - 0.55;
  for (let vi = 0; vi < posAttr.count; vi++) {
    const wx = posAttr.getX(vi) + centerX;
    const wz = posAttr.getZ(vi) + centerZ;
    let bestD = Infinity;
    let bestY = avgY;
    for (let si = 0; si < samples.length; si += sampleStep) {
      const s = samples[si];
      const dx = wx - s.x;
      const dz = wz - s.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        bestY = (s.y ?? 0) - 0.25;
      }
    }
    const blend = Math.exp(-bestD / 14000);
    posAttr.setY(vi, Math.min(bestY, avgY + (bestY - avgY) * blend, minY + (bestY - minY) * blend + 20));
  }
  groundGeo.computeVertexNormals();

  const groundMat = new THREE.MeshStandardMaterial({
    color: biome.groundFallbackBase ?? 0x3b5a34,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.set(centerX, 0, centerZ);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // 2. Vie di fuga leggere
  const runoffMat = new THREE.MeshStandardMaterial({
    color: isStreet ? 0x3b424e : 0x5d6268,
    roughness: 0.94,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const runoffSpan = isStreet ? 2.4 : 6.2;
  const leftRunoffGeo = buildRibbonFromSamples(
    samples,
    runoffSpan * 0.5,
    (s) => (s.halfWidth ?? halfTrackWidth) + runoffSpan * 0.5,
    0.01
  );
  const rightRunoffGeo = buildRibbonFromSamples(
    samples,
    runoffSpan * 0.5,
    (s) => -((s.halfWidth ?? halfTrackWidth) + runoffSpan * 0.5),
    0.01
  );
  group.add(new THREE.Mesh(leftRunoffGeo, runoffMat), new THREE.Mesh(rightRunoffGeo, runoffMat));

  // 3. Nastro d'asfalto pulito
  const asphaltGeo = buildRibbonFromSamples(
    samples,
    (s) => s.halfWidth ?? halfTrackWidth,
    0,
    0.03
  );
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: biome.asphaltTint ?? 0x3f444d,
    roughness: 0.84,
    metalness: 0.04,
    envMapIntensity: 0.35,
    side: THREE.DoubleSide,
  });
  const asphaltMesh = new THREE.Mesh(asphaltGeo, asphaltMat);
  asphaltMesh.receiveShadow = true;
  group.add(asphaltMesh);

  // 4. Linee bianche FIA
  const edgeLineMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.85,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const leftEdge = buildRibbonFromSamples(samples, 0.16, (s) => (s.halfWidth ?? halfTrackWidth) - 0.18, 0.05);
  const rightEdge = buildRibbonFromSamples(samples, 0.16, (s) => -((s.halfWidth ?? halfTrackWidth) - 0.18), 0.05);
  group.add(new THREE.Mesh(leftEdge, edgeLineMat), new THREE.Mesh(rightEdge, edgeLineMat));

  // 5. Cordoli colorati veloci
  const kerbMat = new THREE.MeshStandardMaterial({
    color: visualStyle?.kerbOverride?.primary ?? 0xdc2626,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const leftKerbGeo = buildRibbonFromSamples(
    samples,
    kerbWidth * 0.5,
    (s) => (s.halfWidth ?? halfTrackWidth) + kerbWidth * 0.5,
    0.06,
    (s) => Boolean(s.leftHasKerb ?? s.hasKerb)
  );
  const rightKerbGeo = buildRibbonFromSamples(
    samples,
    kerbWidth * 0.5,
    (s) => -((s.halfWidth ?? halfTrackWidth) + kerbWidth * 0.5),
    0.06,
    (s) => Boolean(s.rightHasKerb ?? s.hasKerb)
  );
  group.add(new THREE.Mesh(leftKerbGeo, kerbMat), new THREE.Mesh(rightKerbGeo, kerbMat));

  // 6. Striscia traguardo
  const s0 = samples[0];
  if (s0) {
    if (!_previewSharedCheckerTex) {
      _previewSharedCheckerTex = createCheckerTexture(4);
      if (_previewSharedCheckerTex) {
        _previewSharedCheckerTex.userData = { ...(_previewSharedCheckerTex.userData || {}), sharedCache: true };
      }
    }
    const startLineGeo = new THREE.PlaneGeometry((s0.halfWidth ?? halfTrackWidth) * 2, 4.0);
    startLineGeo.rotateX(-Math.PI / 2);
    const startLineMat = new THREE.MeshStandardMaterial({
      map: _previewSharedCheckerTex || null,
      color: 0xffffff,
      roughness: 0.85,
    });
    const startLineMesh = new THREE.Mesh(startLineGeo, startLineMat);
    startLineMesh.position.set(s0.x, (s0.y ?? 0) + 0.08, s0.z);
    startLineMesh.rotation.y = Math.atan2(s0.tx, s0.tz);
    group.add(startLineMesh);
  }

  group.traverse((obj) => {
    if (obj !== group) {
      obj.matrixAutoUpdate = false;
      obj.updateMatrix();
    }
  });

  return {
    group,
    trackSurface,
    asphaltMaterial: asphaltMat,
    pitAsphaltMaterial: null,
    kerbMaterial: kerbMat,
    edgeLineMaterial: edgeLineMat,
    biome,
    isPreview: true,
    disposePbr: () => {},
  };
}

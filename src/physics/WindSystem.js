/**
 * Sistema Vento 3D/2D deterministico per GIOCO F1:
 * - Variabile indipendente combinabile con qualsiasi meteo/cielo (asciutto, pioggia, notte, tramonto)
 * - 5 preset d'intensità (0..70 km/h) + direzione 0°–360° (convenzione meteorologica: provenienza)
 * - Raffiche dinamiche ed evoluzione graduale realistica durante la sessione (deterministica per tick)
 * - Mappa di esposizione locale per ciascuno dei 24 circuiti (tunnel, edifici, tribune, foreste,
 *   rettilinei aperti, creste sopraelevate, canyon cittadini e shock di uscita dal riparo)
 * - Zero allocazioni GC nel loop di simulazione 60 Hz, 100% Node.js headless safe.
 */

import { clamp } from '../utils/math.js';

export const WIND_STORAGE_KEY = 'f1_2026_wind_config_v1';

export const WIND_INTENSITY_PRESETS = Object.freeze({
  off: {
    id: 'off',
    label: 'Assente',
    shortLabel: 'OFF',
    speedKmh: 0,
    gustAmp: 0,
    driftDeg: 0,
    driftSpeedFrac: 0,
  },
  light: {
    id: 'light',
    label: 'Leggero',
    shortLabel: '15 km/h',
    speedKmh: 15,
    gustAmp: 0.22,
    driftDeg: 10,
    driftSpeedFrac: 0.14,
  },
  moderate: {
    id: 'moderate',
    label: 'Moderato',
    shortLabel: '30 km/h',
    speedKmh: 30,
    gustAmp: 0.28,
    driftDeg: 14,
    driftSpeedFrac: 0.16,
  },
  strong: {
    id: 'strong',
    label: 'Forte',
    shortLabel: '48 km/h',
    speedKmh: 48,
    gustAmp: 0.34,
    driftDeg: 18,
    driftSpeedFrac: 0.18,
  },
  storm: {
    id: 'storm',
    label: 'Tempesta',
    shortLabel: '70 km/h',
    speedKmh: 70,
    gustAmp: 0.40,
    driftDeg: 22,
    driftSpeedFrac: 0.20,
  },
});

export const WIND_PRESET_ORDER = ['off', 'light', 'moderate', 'strong', 'storm'];

export const DEFAULT_WIND_CONFIG = Object.freeze({
  presetId: 'off',
  speedKmh: 0,
  directionDeg: 270, // Da Ovest verso Est
  dynamicEvolution: true,
});

const CARDINAL_LABELS_IT = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];

const COASTAL_OPEN_TRACKS = new Set([
  'zandvoort_2026',
  'silverstone_2026',
  'bahrain_2026',
  'qatar_2026',
  'yas_marina_2026',
  'jeddah_2026',
  'australia_2026',
  'miami_2026',
  'cota_2026',
  'shanghai_2026',
  'barcelona_2026',
]);

const FOREST_SHELTER_TRACKS = new Set([
  'monza_2026',
  'spa_2026',
  'suzuka_2026',
  'imola_2026',
  'austria_2026',
  'hungaroring_2026',
  'interlagos_2026',
  'montreal_2026',
]);

function hashTrackSeed(trackId = '') {
  let h = 2166136261;
  const s = String(trackId || 'default');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 10000;
}

export function normalizeWindAngleDeg(deg) {
  const n = Number(deg);
  if (!Number.isFinite(n)) return DEFAULT_WIND_CONFIG.directionDeg;
  return (((Math.round(n) % 360) + 360) % 360);
}

export function formatWindCardinal(deg) {
  const norm = normalizeWindAngleDeg(deg);
  const idx = Math.round(norm / 45) % 8;
  return CARDINAL_LABELS_IT[idx];
}

export function getWindPresetById(presetId) {
  return WIND_INTENSITY_PRESETS[presetId] || WIND_INTENSITY_PRESETS.off;
}

/**
 * Normalizza un oggetto di configurazione vento garantendo coerenza tra presetId e speedKmh.
 */
export function normalizeWindConfig(raw = null) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_WIND_CONFIG };
  }
  let presetId = WIND_INTENSITY_PRESETS[raw.presetId] ? raw.presetId : null;
  let speedKmh = Number.isFinite(Number(raw.speedKmh))
    ? clamp(Math.round(Number(raw.speedKmh)), 0, 90)
    : null;

  if (presetId && speedKmh === null) {
    speedKmh = WIND_INTENSITY_PRESETS[presetId].speedKmh;
  } else if (!presetId && speedKmh !== null) {
    if (speedKmh <= 1) presetId = 'off';
    else if (speedKmh <= 22) presetId = 'light';
    else if (speedKmh <= 39) presetId = 'moderate';
    else if (speedKmh <= 58) presetId = 'strong';
    else presetId = 'storm';
  } else if (!presetId && speedKmh === null) {
    presetId = DEFAULT_WIND_CONFIG.presetId;
    speedKmh = DEFAULT_WIND_CONFIG.speedKmh;
  } else if (presetId === 'off') {
    speedKmh = 0;
  } else if (WIND_INTENSITY_PRESETS[presetId] && raw._fromPreset) {
    speedKmh = WIND_INTENSITY_PRESETS[presetId].speedKmh;
  }

  return {
    presetId,
    speedKmh,
    directionDeg: normalizeWindAngleDeg(raw.directionDeg),
    dynamicEvolution: raw.dynamicEvolution !== false,
  };
}

/**
 * Converte la provenienza meteorologica in vettore direzione del flusso (dove soffia il vento):
 * 0° (Nord, -Z) -> soffia verso Sud (+Z): (0, +1)
 * 90° (Est, +X) -> soffia verso Ovest (-X): (-1, 0)
 * 180° (Sud, +Z) -> soffia verso Nord (-Z): (0, -1)
 * 270° (Ovest, -X) -> soffia verso Est (+X): (+1, 0)
 */
export function windDirectionDegToFlowVector(directionDeg, out = { x: 0, z: 1 }) {
  const rad = (normalizeWindAngleDeg(directionDeg) * Math.PI) / 180;
  out.x = -Math.sin(rad);
  out.z = Math.cos(rad);
  return out;
}

/**
 * Valuta lo stato deterministico del vento a un istante `elapsedSec` della sessione:
 * combina intensità base, lenta evoluzione naturale (deriva direzione + velocità) e raffiche.
 */
export function evaluateWindAtTime(windConfig, elapsedSec = 0, trackId = '', out = null) {
  const cfg = normalizeWindConfig(windConfig);
  const res = out || {};
  const t = Math.max(0, Number.isFinite(elapsedSec) ? elapsedSec : 0);

  if (cfg.presetId === 'off' || cfg.speedKmh <= 0.1) {
    res.active = false;
    res.presetId = 'off';
    res.baseSpeedKmh = 0;
    res.baseDirectionDeg = cfg.directionDeg;
    res.dynamicEvolution = cfg.dynamicEvolution;
    res.directionDeg = cfg.directionDeg;
    res.speedKmh = 0;
    res.speedMs = 0;
    res.gustKmh = 0;
    res.gustFactor = 1.0;
    res.flowDirX = 0;
    res.flowDirZ = 0;
    res.windVx = 0;
    res.windVz = 0;
    res.cardinal = formatWindCardinal(cfg.directionDeg);
    return res;
  }

  const preset = getWindPresetById(cfg.presetId);
  const seed = hashTrackSeed(trackId);
  const phaseA = (seed % 360) * 0.0174533;
  const phaseB = ((seed * 7) % 360) * 0.0174533;
  const phaseC = ((seed * 13) % 360) * 0.0174533;

  // Evoluzione lenta della direzione e della velocità media durante il GP / qualifiche
  let dirDrift = 0;
  let speedDrift = 0;
  if (cfg.dynamicEvolution) {
    const slowWave1 = Math.sin(t * 0.0085 + phaseA);
    const slowWave2 = Math.cos(t * 0.0041 + phaseB);
    dirDrift = (slowWave1 * 0.65 + slowWave2 * 0.35) * (preset.driftDeg || 14);
    speedDrift = (Math.sin(t * 0.011 + phaseB) * 0.6 + Math.cos(t * 0.0053 + phaseC) * 0.4) * (preset.driftSpeedFrac || 0.15);
  }

  // Raffiche multi-frequenza realistiche (picchi positivi brevi e rientro morbido)
  const g1 = Math.sin(t * 0.37 + phaseA);
  const g2 = Math.sin(t * 0.89 + phaseB * 1.7);
  const g3 = Math.cos(t * 1.43 + phaseC);
  const rawGust = 0.52 * g1 + 0.31 * g2 + 0.17 * g3;
  const gustPulse = rawGust > 0.25 ? Math.pow((rawGust - 0.25) / 0.75, 1.45) : rawGust * 0.22;
  const gustAmp = preset.gustAmp || 0.28;
  const gustFactor = clamp(1.0 + speedDrift + gustPulse * gustAmp, 0.58, 1.55);

  const liveDirDeg = (((cfg.directionDeg + dirDrift) % 360) + 360) % 360;
  const liveSpeedKmh = Math.max(0, cfg.speedKmh * gustFactor);
  const liveSpeedMs = liveSpeedKmh / 3.6;
  const peakGustKmh = Math.round(cfg.speedKmh * (1.0 + gustAmp * 0.95));

  const rad = (liveDirDeg * Math.PI) / 180;
  const flowDirX = -Math.sin(rad);
  const flowDirZ = Math.cos(rad);

  res.active = true;
  res.presetId = cfg.presetId;
  res.baseSpeedKmh = cfg.speedKmh;
  res.baseDirectionDeg = cfg.directionDeg;
  res.dynamicEvolution = cfg.dynamicEvolution;
  res.directionDeg = liveDirDeg;
  res.speedKmh = liveSpeedKmh;
  res.speedMs = liveSpeedMs;
  res.gustKmh = Math.max(Math.round(liveSpeedKmh), peakGustKmh);
  res.gustFactor = gustFactor;
  res.flowDirX = flowDirX;
  res.flowDirZ = flowDirZ;
  res.windVx = flowDirX * liveSpeedMs;
  res.windVz = flowDirZ * liveSpeedMs;
  res.cardinal = formatWindCardinal(liveDirDeg);
  return res;
}

/**
 * Calcola una mappa statica di riparo/esposizione base lungo i campioni della pista (indipendente dall'angolo),
 * usando geometria reale: tunnel/sottopassi, pit lane/tribune, altimetria/creste, tracciati cittadini vs aperti.
 */
function ensureBaseTrackShelterProfile(trackSurface) {
  if (!trackSurface || !Array.isArray(trackSurface.samples) || trackSurface.samples.length === 0) {
    return null;
  }
  if (trackSurface._baseWindShelter && trackSurface._baseWindShelter.count === trackSurface.samples.length) {
    return trackSurface._baseWindShelter;
  }

  const samples = trackSurface.samples;
  const N = samples.length;
  const trackId = String(trackSurface.id || '');
  const isStreet = Boolean(trackSurface.isStreet);
  const isCoastalOpen = COASTAL_OPEN_TRACKS.has(trackId);
  const isForest = FOREST_SHELTER_TRACKS.has(trackId);
  const totalLength = Math.max(1, trackSurface.totalLength || 5000);
  const pitLane = trackSurface.pitLane || null;
  const pitSideSign = pitLane?.sideSign ?? 0;

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < N; i++) {
    const y = samples[i].y ?? 0;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const elevSpan = Math.max(1, maxY - minY);

  const baseExposure = new Float32Array(N);
  const shelterSideBias = new Float32Array(N); // >0 riparo sul lato +n, <0 sul lato -n
  const isTunnel = new Uint8Array(N);

  // Rileva tratti coperti (sottopassi reali dove un'altra porzione di pista passa >= 3.5m sopra)
  const strideCheck = Math.max(1, Math.floor(N / 260));
  for (let i = 0; i < N; i++) {
    const s = samples[i];
    const progress = (s.distance || 0) / totalLength;
    // Tunnel famoso di Monaco (circa 48%..58% del giro)
    if (trackId === 'monaco_2026' && progress >= 0.47 && progress <= 0.59) {
      isTunnel[i] = 1;
      continue;
    }
    const sy = s.y ?? 0;
    for (let j = 0; j < N; j += strideCheck) {
      const idxDiff = Math.min(Math.abs(i - j), N - Math.abs(i - j));
      if (idxDiff < Math.max(12, N * 0.05)) continue;
      const o = samples[j];
      const dy = (o.y ?? 0) - sy;
      if (dy < 3.4 || dy > 18.0) continue;
      const dx = o.x - s.x;
      const dz = o.z - s.z;
      if (dx * dx + dz * dz < 196) {
        isTunnel[i] = 1;
        break;
      }
    }
  }

  const seed = hashTrackSeed(trackId);
  const rlCurv = trackSurface.racingLine?.curvature || null;
  const rlN = rlCurv ? rlCurv.length : 0;

  for (let i = 0; i < N; i++) {
    if (isTunnel[i]) {
      baseExposure[i] = 0.05;
      shelterSideBias[i] = 0;
      continue;
    }

    const s = samples[i];
    const dist = s.distance || (i / N) * totalLength;
    const progress = dist / totalLength;
    const elevNorm = ((s.y ?? 0) - minY) / elevSpan;

    // Curvatura locale
    let k = 0;
    if (rlN > 0) {
      k = rlCurv[Math.floor(progress * rlN) % rlN] || 0;
    }

    // Esposizione di base per bioma / tipo circuito
    let exp = isStreet ? 0.58 : isCoastalOpen ? 1.06 : isForest ? 0.78 : 0.92;

    // Rettilinei lunghi e zone veloci sono più esposti (meno barriere/boschi ravvicinati)
    if (k < 0.0022) {
      exp += isStreet ? 0.22 : 0.14;
    } else if (k > 0.012) {
      // Curve lente / tornanti hanno spesso tribune o edifici vicini
      exp -= 0.10;
    }

    // Creste sopraelevate e ponti hanno vento più intenso (+18%)
    if (elevSpan > 4.0) {
      exp += (elevNorm - 0.35) * 0.24;
    }

    // Zona rettilineo principale / edificio box / tribune centrali: parzialmente riparata su un lato
    let distFromStart = dist;
    if (distFromStart > totalLength * 0.5) distFromStart -= totalLength;
    let sideBias = 0;
    if (distFromStart >= -210 && distFromStart <= 280) {
      exp *= 0.72;
      sideBias = pitSideSign !== 0 ? pitSideSign * 0.85 : 0.65;
    } else {
      // Variazione architettonica/alberi deterministica e liscia lungo il giro (tribune, boschi, spiazzi)
      const w1 = Math.sin(progress * Math.PI * 6 + seed * 0.013);
      const w2 = Math.cos(progress * Math.PI * 10 + seed * 0.029);
      const envMod = w1 * 0.14 + w2 * 0.09;
      exp += envMod;
      // Lato prevalente di alberi/tribune quando la zona è semi-riparata
      if (envMod < -0.04) {
        sideBias = Math.sin(progress * Math.PI * 4 + seed * 0.019) >= 0 ? 0.65 : -0.65;
      }
    }

    baseExposure[i] = clamp(exp, 0.22, 1.26);
    shelterSideBias[i] = sideBias;
  }

  // Smoothing circolare a 5 punti (mantenendo però i bordi netti dei tunnel)
  const smoothed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (isTunnel[i]) {
      smoothed[i] = 0.05;
      continue;
    }
    let acc = 0;
    let wSum = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = (i + d + N) % N;
      if (isTunnel[idx]) continue;
      const w = d === 0 ? 3 : Math.abs(d) === 1 ? 2 : 1;
      acc += baseExposure[idx] * w;
      wSum += w;
    }
    smoothed[i] = wSum > 0 ? acc / wSum : baseExposure[i];
  }

  const profile = {
    count: N,
    baseExposure: smoothed,
    shelterSideBias,
    isTunnel,
  };
  trackSurface._baseWindShelter = profile;
  return profile;
}

/**
 * Calcola (e mette in cache) il profilo completo di esposizione e rischio vento lungo la pista
 * per un dato angolo e velocità del vento. Usato sia dalla fisica che dalla WindMapHud.
 */
export function buildTrackWindExposureProfile(trackSurface, windStateOrConfig) {
  const base = ensureBaseTrackShelterProfile(trackSurface);
  if (!base) return null;

  const windState =
    windStateOrConfig && typeof windStateOrConfig.speedMs === 'number'
      ? windStateOrConfig
      : evaluateWindAtTime(windStateOrConfig, 0, trackSurface.id);

  const qDeg = Math.round((normalizeWindAngleDeg(windState.directionDeg) / 2)) * 2;
  const qSpd = Math.round((windState.speedKmh || 0) * 0.5) * 2;
  const cacheKey = `${qDeg}:${qSpd}`;
  if (trackSurface._windExposureCache?.key === cacheKey) {
    return trackSurface._windExposureCache.profile;
  }

  const samples = trackSurface.samples;
  const N = base.count;
  const speedMs = windState.speedMs || 0;
  const flowX = windState.flowDirX || 0;
  const flowZ = windState.flowDirZ || 0;

  const exposure = new Float32Array(N);
  const headwindFactor = new Float32Array(N);  // >0 vento frontale (contro il muso), <0 vento in coda
  const crosswindFactor = new Float32Array(N); // >0 soffia verso +n (sinistra), <0 verso -n (destra)
  const gustShock = new Float32Array(N);       // 0..1 picco di uscita da riparo/tunnel/tribuna
  const riskScore = new Float32Array(N);       // 0..1 intensità impatto aerodinamico
  const riskLevel = new Uint8Array(N);         // 0 = riparato, 1 = aero (front/coda), 2 = critico (laterale/raffica)

  const rlCurv = trackSurface.racingLine?.curvature || null;
  const rlN = rlCurv ? rlCurv.length : 0;

  for (let i = 0; i < N; i++) {
    const s = samples[i];
    if (base.isTunnel[i] || speedMs <= 0.05) {
      exposure[i] = base.isTunnel[i] ? 0.05 : base.baseExposure[i];
      headwindFactor[i] = 0;
      crosswindFactor[i] = 0;
      continue;
    }

    // Componente del flusso vento proiettata su tangente (tx, tz) e normale sinistra (nx, nz)
    // Se il flusso va nel verso opposto a (tx, tz), è vento frontale (headwind > 0)
    const along = flowX * s.tx + flowZ * s.tz;
    const across = flowX * s.nx + flowZ * s.nz;

    // Effetto schermatura direzionale: se c'è un edificio/tribuna sul lato DA CUI arriva il vento, scherma di più
    let localExp = base.baseExposure[i];
    const sideBias = base.shelterSideBias[i];
    if (Math.abs(sideBias) > 0.05) {
      // Il vento viene dal lato -across rispetto a +n: se sideBias e -across hanno stesso segno, l'ostacolo è sopravento
      const upwindShield = clamp(-across * sideBias, -0.5, 1.0);
      if (upwindShield > 0) {
        localExp *= 1.0 - upwindShield * 0.44;
      } else {
        // Sottovento rispetto a tribuna/bosco: lieve turbolenza di scia
        localExp *= 1.0 + Math.abs(upwindShield) * 0.08;
      }
    }

    localExp = clamp(localExp, 0.14, 1.32);
    exposure[i] = localExp;
    headwindFactor[i] = -along * localExp;
    crosswindFactor[i] = across * localExp;
  }

  // Rilevamento zone critiche & shock di transizione (uscita improvvisa da tunnel/tribuna/riparo)
  let maxRiskScore = 0;
  let criticalCount = 0;
  let aeroCount = 0;
  let shelteredCount = 0;

  for (let i = 0; i < N; i++) {
    const prevIdx = (i - 4 + N) % N;
    const prevExp = exposure[prevIdx];
    const expJump = Math.max(0, exposure[i] - prevExp);
    const absCross = Math.abs(crosswindFactor[i]);
    const shock = clamp(expJump * 2.4 * (0.45 + absCross * 0.9), 0, 1);
    gustShock[i] = shock;

    if (speedMs <= 0.05 || base.isTunnel[i]) {
      riskScore[i] = 0;
      riskLevel[i] = 0;
      shelteredCount++;
      continue;
    }

    const crossMs = absCross * speedMs;
    const headMs = headwindFactor[i] * speedMs;
    const absHeadMs = Math.abs(headMs);
    const k = rlN > 0 ? (rlCurv[Math.floor((i / N) * rlN) % rlN] || 0) : 0;
    const fastCornerFactor = k > 0.0025 && k < 0.011 ? 1.25 : 1.0;

    // Vento in coda in curva medio-veloce riduce il carico aero -> rischio instabilità elevato
    const tailwindCornerRisk = headMs < -2.5 ? Math.abs(headMs) * 0.055 * fastCornerFactor : 0;
    const crossRisk = (crossMs / 13.5) * fastCornerFactor + shock * 0.38;
    const headAeroRisk = absHeadMs / 18.0;

    const score = clamp(Math.max(crossRisk, headAeroRisk * 0.78 + tailwindCornerRisk), 0, 1);
    riskScore[i] = score;
    if (score > maxRiskScore) maxRiskScore = score;

    if (crossMs >= 6.2 || (crossMs >= 4.4 && shock >= 0.28) || (tailwindCornerRisk >= 0.42 && crossMs >= 3.2)) {
      riskLevel[i] = 2; // Critico (Rosso/Arancio)
      criticalCount++;
    } else if (absHeadMs >= 3.8 || crossMs >= 2.8 || exposure[i] >= 0.78) {
      riskLevel[i] = 1; // Impatto aerodinamico moderato (Giallo/Ciano)
      aeroCount++;
    } else {
      riskLevel[i] = 0; // Riparato (Verde)
      shelteredCount++;
    }
  }

  const profile = {
    count: N,
    speedKmh: windState.speedKmh || 0,
    speedMs,
    directionDeg: windState.directionDeg || 0,
    exposure,
    headwindFactor,
    crosswindFactor,
    gustShock,
    riskScore,
    riskLevel,
    isTunnel: base.isTunnel,
    stats: {
      maxRiskScore,
      criticalPct: Math.round((criticalCount / N) * 100),
      aeroPct: Math.round((aeroCount / N) * 100),
      shelteredPct: Math.round((shelteredCount / N) * 100),
    },
  };

  trackSurface._windExposureCache = { key: cacheKey, profile };
  return profile;
}

/**
 * Campiona il vento locale istantaneo su una vettura (zero allocazioni GC: scrive in `out`).
 */
export function sampleWindForCar(trackSurface, car, windState, out = null) {
  const res = out || (car.windTelemetry || (car.windTelemetry = {}));

  if (!windState || !windState.active || (windState.speedMs || 0) <= 0.05) {
    res.active = false;
    res.localSpeedMs = 0;
    res.localSpeedKmh = 0;
    res.headwindMs = 0;
    res.crosswindMs = 0;
    res.exposure = 1;
    res.gustShock = 0;
    res.instability = 0;
    res.zoneRisk = 0;
    res.approachingCritical = false;
    return res;
  }

  let exposure = 1.0;
  let shock = 0.0;
  let zoneRisk = 1;
  let approachingCritical = false;

  if (trackSurface && Array.isArray(trackSurface.samples) && trackSurface.samples.length > 0) {
    const profile = buildTrackWindExposureProfile(trackSurface, windState);
    if (profile) {
      const N = profile.count;
      const idx =
        Number.isInteger(car.trackSampleIndex) && car.trackSampleIndex >= 0
          ? car.trackSampleIndex % N
          : 0;
      exposure = profile.exposure[idx];
      shock = profile.gustShock[idx];
      zoneRisk = profile.riskLevel[idx];

      // Preavviso zona critica nei prossimi ~90-180m lungo il tracciato
      const lookStep = Math.max(4, Math.round((120 / Math.max(1000, trackSurface.totalLength || 5000)) * N));
      for (let k = 1; k <= 3; k++) {
        const aheadIdx = (idx + Math.round((lookStep * k) / 3)) % N;
        if (profile.riskLevel[aheadIdx] === 2) {
          approachingCritical = true;
          break;
        }
      }
    }
  }

  const localSpeedMs = windState.speedMs * exposure;
  const localVx = windState.flowDirX * localSpeedMs;
  const localVz = windState.flowDirZ * localSpeedMs;

  // Proiezione sul sistema di riferimento della monoposto (fwd = muso, left = sinistra)
  const heading = car.heading || 0;
  const fwdX = Math.sin(heading);
  const fwdZ = Math.cos(heading);
  const leftX = Math.cos(heading);
  const leftZ = -Math.sin(heading);

  // Vento frontale (headwindMs > 0 quando soffia contro il muso; < 0 vento in coda)
  const headwindMs = -(localVx * fwdX + localVz * fwdZ);
  // Vento laterale (crosswindMs > 0 spinge la vettura verso sinistra +left)
  const crosswindMs = localVx * leftX + localVz * leftZ;

  const absSpeed = Math.abs(car.forwardSpeed || 0);
  const speedWeight = clamp(absSpeed / 70.0, 0, 1.25);
  const instability = clamp(
    (Math.abs(crosswindMs) / 14.0) * (0.45 + 0.75 * speedWeight) +
      shock * 0.42 * speedWeight +
      (headwindMs < -3.0 ? Math.abs(headwindMs) / 28.0 * speedWeight : 0),
    0,
    1.5
  );

  res.active = true;
  res.localSpeedMs = localSpeedMs;
  res.localSpeedKmh = localSpeedMs * 3.6;
  res.headwindMs = headwindMs;
  res.crosswindMs = crosswindMs;
  res.exposure = exposure;
  res.gustShock = shock;
  res.instability = instability;
  res.zoneRisk = zoneRisk;
  res.approachingCritical = approachingCritical;
  return res;
}

export function loadSavedWindConfig() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_WIND_CONFIG };
  }
  try {
    const raw = window.localStorage.getItem(WIND_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WIND_CONFIG };
    return normalizeWindConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_WIND_CONFIG };
  }
}

export function saveWindConfig(config) {
  const normalized = normalizeWindConfig(config);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(WIND_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage quota errors
    }
  }
  return normalized;
}

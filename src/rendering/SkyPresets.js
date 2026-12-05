/**
 * Catalogo centralizzato dei 9 cieli fotorealistici HDRI 2K Pure Skies (Poly Haven CC0)
 * + selettore 'random' (Casuale).
 *
 * Modifica 100% estetica: ogni preset mappa esclusivamente su `physicsWeather: 'dry' | 'rain'`
 * senza alterare alcuna costante o formula fisica.
 */

const NIGHT_CIRCUIT_IDS = new Set([
  'bahrain_2026',
  'jeddah_2026',
  'qatar_2026',
  'yas_marina_2026',
  'singapore_2026',
  'las_vegas_2026',
]);

export const SKY_PRESET_STORAGE_KEY = 'f1_2026_sky_preset_v1';
export const DEFAULT_SKY_PRESET_OPTION = 'auto';

// Direzione orizzontale del picco solare negli HDRI Pure Skies 2K (u = 0.60 -> +54° da +Z verso +X)
export const PURE_SKY_HDR_SUN_U = 0.60;
export const PURE_SKY_HDR_SUN_HEADING_RAD = (0.25 - (PURE_SKY_HDR_SUN_U - 0.5)) * Math.PI * 2;

export const SKY_PRESETS = {
  clear_day: {
    id: 'clear_day',
    label: 'Giorno Sereno',
    shortLabel: 'Sereno',
    hdriKey: 'clear_day',
    physicsWeather: 'dry',
    rainIntensity: 0,
    isNight: false,
    badgeTheme: 'dry',
    hdrSunU: 0.601,
    alignSunForward: false,
    sunAzimuthDeg: 38,
    sunElevationDeg: 44,
    sunColor: 0xfffaf2,
    sunIntensity: 1.65,
    hemiSkyColor: 0xd8e6f5,
    hemiGroundColor: 0x2c3624,
    hemiIntensity: 0.48,
    skyFallbackColor: 0x82b2e0,
    fogColor: 0xb4cde2,
    fogDensity: 0.00046,
    envMapIntensity: 0.52,
    backgroundIntensity: 0.92,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 0.89,
    skyExposure: 0.78,
    skySaturation: 1.06,
    skyContrast: 1.05,
    asphaltRoughness: 0.97,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.12,
    asphaltSpecularIntensity: 0.16,
    asphaltColorScale: 0.86,
  },

  partly_cloudy: {
    id: 'partly_cloudy',
    label: 'Parzialmente Nuvoloso',
    shortLabel: 'Poco Nuvoloso',
    hdriKey: 'partly_cloudy',
    physicsWeather: 'dry',
    rainIntensity: 0,
    isNight: false,
    badgeTheme: 'dry',
    hdrSunU: 0.595,
    alignSunForward: true,
    sunForwardOffsetRad: -0.22,
    sunAzimuthDeg: 52,
    sunElevationDeg: 42,
    sunColor: 0xfffaf4,
    sunIntensity: 1.54,
    hemiSkyColor: 0xd8e5f2,
    hemiGroundColor: 0x303b2a,
    hemiIntensity: 0.50,
    skyFallbackColor: 0x8bb4da,
    fogColor: 0xb6cadc,
    fogDensity: 0.00048,
    envMapIntensity: 0.52,
    backgroundIntensity: 0.90,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 0.89,
    skyExposure: 0.78,
    skySaturation: 1.06,
    skyContrast: 1.06,
    asphaltRoughness: 0.97,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.12,
    asphaltSpecularIntensity: 0.16,
    asphaltColorScale: 0.86,
  },

  sunrise: {
    id: 'sunrise',
    label: 'Alba',
    shortLabel: 'Alba',
    hdriKey: 'sunrise',
    physicsWeather: 'dry',
    rainIntensity: 0,
    isNight: false,
    badgeTheme: 'warm',
    hdrSunU: 0.60,
    alignSunForward: true,
    sunForwardOffsetRad: -0.15,
    sunAzimuthDeg: 82,
    sunElevationDeg: 14,
    sunColor: 0xffe6cc,
    sunIntensity: 1.52,
    hemiSkyColor: 0xdce4f0,
    hemiGroundColor: 0x2c2927,
    hemiIntensity: 0.45,
    skyFallbackColor: 0xc8a996,
    fogColor: 0xd0b6a2,
    fogDensity: 0.00044,
    envMapIntensity: 0.50,
    backgroundIntensity: 0.82,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 0.87,
    skyExposure: 0.50,
    skySaturation: 1.12,
    skyContrast: 1.08,
    skyWarmTint: 0xffcfa0,
    skyWarmStrength: 0.22,
    skyZenithTint: 0xaac8f2,
    skyZenithStrength: 0.20,
    skySunGlowColor: 0xffcb8c,
    skySunGlowStrength: 0.26,
    asphaltRoughness: 0.96,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.13,
    asphaltSpecularIntensity: 0.17,
    asphaltColorScale: 0.84,
  },

  sunset: {
    id: 'sunset',
    label: 'Tramonto',
    shortLabel: 'Tramonto',
    hdriKey: 'sunset',
    physicsWeather: 'dry',
    rainIntensity: 0,
    isNight: false,
    badgeTheme: 'warm',
    hdrSunU: 0.606,
    alignSunForward: true,
    sunForwardOffsetRad: -0.14,
    sunAzimuthDeg: -68,
    sunElevationDeg: 14,
    sunColor: 0xffe2c6,
    sunIntensity: 1.56,
    hemiSkyColor: 0xd6e0ee,
    hemiGroundColor: 0x282422,
    hemiIntensity: 0.45,
    skyFallbackColor: 0xb08b78,
    fogColor: 0xc2a490,
    fogDensity: 0.00044,
    envMapIntensity: 0.48,
    backgroundIntensity: 0.80,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 0.88,
    skyExposure: 0.60,
    skySaturation: 1.14,
    skyContrast: 1.08,
    skyWarmTint: 0xffc38c,
    skyWarmStrength: 0.26,
    skyZenithTint: 0x94b8ea,
    skyZenithStrength: 0.24,
    skySunGlowColor: 0xffc57a,
    skySunGlowStrength: 0.30,
    asphaltRoughness: 0.96,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.13,
    asphaltSpecularIntensity: 0.17,
    asphaltColorScale: 0.84,
  },

  cloudy_sunset: {
    id: 'cloudy_sunset',
    label: 'Tramonto Nuvoloso',
    shortLabel: 'Tramonto Nuv.',
    hdriKey: 'cloudy_sunset',
    physicsWeather: 'dry',
    rainIntensity: 0,
    isNight: false,
    badgeTheme: 'warm',
    hdrSunU: 0.579,
    alignSunForward: true,
    sunForwardOffsetRad: -0.12,
    sunAzimuthDeg: -54,
    sunElevationDeg: 12,
    sunColor: 0xffd8b8,
    sunIntensity: 1.44,
    hemiSkyColor: 0xc8d2df,
    hemiGroundColor: 0x25252b,
    hemiIntensity: 0.46,
    skyFallbackColor: 0x7c6c72,
    fogColor: 0xa29088,
    fogDensity: 0.00050,
    envMapIntensity: 0.48,
    backgroundIntensity: 0.80,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 0.87,
    skyExposure: 0.56,
    skySaturation: 1.15,
    skyContrast: 1.09,
    skyWarmTint: 0xffbc84,
    skyWarmStrength: 0.28,
    skyZenithTint: 0x90b2e2,
    skyZenithStrength: 0.20,
    skySunGlowColor: 0xffbc70,
    skySunGlowStrength: 0.28,
    asphaltRoughness: 0.97,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.12,
    asphaltSpecularIntensity: 0.16,
    asphaltColorScale: 0.82,
  },

  overcast: {
    id: 'overcast',
    label: 'Nuvoloso',
    shortLabel: 'Nuvoloso',
    hdriKey: 'overcast',
    physicsWeather: 'dry',
    rainIntensity: 0,
    isNight: false,
    badgeTheme: 'overcast',
    sunAzimuthDeg: 30,
    sunElevationDeg: 40,
    sunColor: 0xdce4ee,
    sunIntensity: 0.96,
    hemiSkyColor: 0xb8c4d2,
    hemiGroundColor: 0x2e3530,
    hemiIntensity: 0.58,
    skyFallbackColor: 0x7c8a99,
    fogColor: 0x9aa7b4,
    fogDensity: 0.00058,
    envMapIntensity: 0.50,
    backgroundIntensity: 0.90,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 0.88,
    skyExposure: 0.78,
    skySaturation: 1.02,
    skyContrast: 1.05,
    asphaltRoughness: 0.97,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.11,
    asphaltSpecularIntensity: 0.15,
    asphaltColorScale: 0.85,
  },

  rain: {
    id: 'rain',
    label: 'Pioggia',
    shortLabel: 'Pioggia',
    hdriKey: 'rain',
    physicsWeather: 'rain',
    rainIntensity: 1.0,
    isNight: false,
    badgeTheme: 'rain',
    sunAzimuthDeg: 25,
    sunElevationDeg: 34,
    sunColor: 0xcbd5e1,
    sunIntensity: 0.74,
    hemiSkyColor: 0x94a3b8,
    hemiGroundColor: 0x263038,
    hemiIntensity: 0.54,
    skyFallbackColor: 0x526073,
    fogColor: 0x6c7c8e,
    fogDensity: 0.00090,
    envMapIntensity: 0.54,
    backgroundIntensity: 0.82,
    backgroundBlurriness: 0.02,
    toneMappingExposure: 0.86,
    skyExposure: 0.72,
    asphaltRoughness: 0.56,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.22,
    asphaltSpecularIntensity: 0.34,
    asphaltColorScale: 0.42,
  },

  heavy_rain: {
    id: 'heavy_rain',
    label: 'Pioggia Forte',
    shortLabel: 'Pioggia Forte',
    hdriKey: 'heavy_rain',
    physicsWeather: 'rain',
    rainIntensity: 1.65,
    isNight: false,
    badgeTheme: 'storm',
    sunAzimuthDeg: 18,
    sunElevationDeg: 28,
    sunColor: 0x9eb2cc,
    sunIntensity: 0.60,
    hemiSkyColor: 0x64748b,
    hemiGroundColor: 0x1c242d,
    hemiIntensity: 0.52,
    skyFallbackColor: 0x2f3b4c,
    fogColor: 0x455365,
    fogDensity: 0.00142,
    envMapIntensity: 0.56,
    backgroundIntensity: 0.76,
    backgroundBlurriness: 0.03,
    toneMappingExposure: 0.85,
    skyExposure: 0.68,
    asphaltRoughness: 0.46,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.26,
    asphaltSpecularIntensity: 0.40,
    asphaltColorScale: 0.34,
  },

  night_clear: {
    id: 'night_clear',
    label: 'Notte Serena',
    shortLabel: 'Notte',
    hdriKey: 'night_clear',
    physicsWeather: 'dry',
    rainIntensity: 0,
    isNight: true,
    badgeTheme: 'night',
    sunAzimuthDeg: 45,
    sunElevationDeg: 58,
    sunColor: 0xe6f0ff,
    sunIntensity: 1.35,
    hemiSkyColor: 0x5670a6,
    hemiGroundColor: 0x1e2432,
    hemiIntensity: 0.56,
    skyFallbackColor: 0x091122,
    fogColor: 0x0d1629,
    fogDensity: 0.00060,
    envMapIntensity: 0.48,
    backgroundIntensity: 0.90,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 0.91,
    asphaltRoughness: 0.92,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.16,
    asphaltSpecularIntensity: 0.22,
    asphaltColorScale: 0.36,
  },
};

export const SKY_PRESET_LIST = Object.values(SKY_PRESETS);

export const SKY_SELECTOR_OPTIONS = [
  { id: 'random', label: 'Casuale' },
  ...SKY_PRESET_LIST.map((p) => ({ id: p.id, label: p.label })),
];

// Pool Opzione A per sorteggio casuale in Carriera e modalità 'random'
export const DAY_TRACK_RANDOM_POOL = [
  'clear_day',
  'partly_cloudy',
  'sunrise',
  'sunset',
  'cloudy_sunset',
  'overcast',
  'rain',
  'heavy_rain',
];

export const NIGHT_TRACK_RANDOM_POOL = [
  'night_clear',
  'sunset',
  'cloudy_sunset',
  'rain',
  'heavy_rain',
];

function isNightCircuit(trackOrBiome) {
  if (!trackOrBiome) return false;
  if (typeof trackOrBiome === 'string') {
    return NIGHT_CIRCUIT_IDS.has(trackOrBiome);
  }
  if (typeof trackOrBiome.isNight === 'boolean') {
    return trackOrBiome.isNight;
  }
  const trackId = trackOrBiome.trackId || trackOrBiome.id;
  return Boolean(trackId && NIGHT_CIRCUIT_IDS.has(trackId));
}

export function getSkyPresetById(id) {
  if (id === 'dry') return SKY_PRESETS.clear_day;
  if (id === 'night') return SKY_PRESETS.night_clear;
  return SKY_PRESETS[id] || SKY_PRESETS.clear_day;
}

/**
 * Risolve un preset richiesto ('random', un ID preset o legacy 'dry'/'rain').
 * Con 'random' applica l'Opzione A confermata (pool realistico per GP notturni vs diurni).
 * @param {string} requestedId
 * @param {string | { id?: string, trackId?: string, isNight?: boolean } | null} [trackOrBiome=null]
 * @param {() => number} [rng=Math.random]
 */
export function resolveSkyPreset(requestedId, trackOrBiome = null, rng = Math.random) {
  if (requestedId === 'random' || !requestedId) {
    const pool = isNightCircuit(trackOrBiome)
      ? NIGHT_TRACK_RANDOM_POOL
      : DAY_TRACK_RANDOM_POOL;
    const r = typeof rng === 'function' ? rng() : Math.random();
    const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(r * pool.length)));
    return SKY_PRESETS[pool[idx]];
  }
  if (requestedId === 'dry') {
    return isNightCircuit(trackOrBiome) ? SKY_PRESETS.night_clear : SKY_PRESETS.clear_day;
  }
  return getSkyPresetById(requestedId);
}

/**
 * Ciclo rapido meteo in pista (tasto R): asciutto -> pioggia -> pioggia forte -> asciutto.
 */
export function getNextWeatherCyclePreset(currentId, trackOrBiome = null) {
  const cur = getSkyPresetById(currentId);
  if (cur.id === 'rain') return SKY_PRESETS.heavy_rain;
  if (cur.id === 'heavy_rain') {
    return isNightCircuit(trackOrBiome) ? SKY_PRESETS.night_clear : SKY_PRESETS.clear_day;
  }
  return SKY_PRESETS.rain;
}

export function loadSavedSkyPresetOption() {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_SKY_PRESET_OPTION;
    const saved = localStorage.getItem(SKY_PRESET_STORAGE_KEY);
    if (!saved) return DEFAULT_SKY_PRESET_OPTION;
    if (saved === 'auto' || saved === 'random' || SKY_PRESETS[saved]) {
      return saved;
    }
    return DEFAULT_SKY_PRESET_OPTION;
  } catch {
    return DEFAULT_SKY_PRESET_OPTION;
  }
}

export function saveSkyPresetOption(optionId) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SKY_PRESET_STORAGE_KEY, optionId || DEFAULT_SKY_PRESET_OPTION);
  } catch {
    // Ignore storage quota / private mode
  }
}

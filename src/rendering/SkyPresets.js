/**
 * Catalogo centralizzato dei 9 cieli fotorealistici HDRI 2K Pure Skies (Poly Haven CC0)
 * + selettore 'random' (Casuale).
 *
 * Modifica 100% estetica: ogni preset mappa esclusivamente su `physicsWeather: 'dry' | 'rain'`
 * senza alterare alcuna costante o formula fisica.
 */

import { getScopedStorageKey } from '../career/AccountStorage.js';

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
    sunElevationDeg: 46,
    sunColor: 0xfffaf2,
    sunIntensity: 3.25,
    hemiSkyColor: 0xdbeafe,
    hemiGroundColor: 0x333f2b,
    hemiIntensity: 0.82,
    skyFallbackColor: 0x82b2e0,
    fogColor: 0xaad0ed,
    fogDensity: 0.00028,
    envMapIntensity: 0.95,
    backgroundIntensity: 1.04,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 1.14,
    skyExposure: 1.05,
    skySaturation: 1.14,
    skyContrast: 1.08,
    skySunGlowColor: 0xfff0d4,
    skySunGlowStrength: 0.32,
    asphaltRoughness: 0.88,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.16,
    asphaltSpecularIntensity: 0.16,
    asphaltColorScale: 0.90,
    physicalAtmosphere: {
      cloudCoverage: 0.14,
      cloudType: 'fair_cumulus',
      turbidity: 1.8,
      rainDeck: 0.0,
      windVxMs: 3.5,
      windVzMs: 1.8,
      radianceScale: 6.2,
      sunElevationOverrideDeg: null,
    },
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
    sunIntensity: 2.85,
    hemiSkyColor: 0xdbe7f5,
    hemiGroundColor: 0x354230,
    hemiIntensity: 0.80,
    skyFallbackColor: 0x8bb4da,
    fogColor: 0xb2cbe0,
    fogDensity: 0.00032,
    envMapIntensity: 0.90,
    backgroundIntensity: 1.02,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 1.12,
    skyExposure: 1.02,
    skySaturation: 1.12,
    skyContrast: 1.08,
    skySunGlowColor: 0xfff2dc,
    skySunGlowStrength: 0.24,
    asphaltRoughness: 0.88,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.16,
    asphaltSpecularIntensity: 0.16,
    asphaltColorScale: 0.90,
    physicalAtmosphere: {
      cloudCoverage: 0.44,
      cloudType: 'broken_cumulus',
      turbidity: 2.4,
      rainDeck: 0.0,
      windVxMs: 5.5,
      windVzMs: 2.5,
      radianceScale: 6.2,
      sunElevationOverrideDeg: null,
    },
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
    sunIntensity: 2.55,
    hemiSkyColor: 0xdce4f0,
    hemiGroundColor: 0x2c2927,
    hemiIntensity: 0.66,
    skyFallbackColor: 0xc8a996,
    fogColor: 0xd0b6a2,
    fogDensity: 0.00038,
    envMapIntensity: 0.78,
    backgroundIntensity: 0.94,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 1.08,
    skyExposure: 0.78,
    skySaturation: 1.14,
    skyContrast: 1.08,
    skyWarmTint: 0xffcfa0,
    skyWarmStrength: 0.22,
    skyZenithTint: 0xaac8f2,
    skyZenithStrength: 0.20,
    skySunGlowColor: 0xffcb8c,
    skySunGlowStrength: 0.36,
    asphaltRoughness: 0.89,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.14,
    asphaltSpecularIntensity: 0.15,
    asphaltColorScale: 0.86,
    physicalAtmosphere: {
      cloudCoverage: 0.34,
      cloudType: 'golden_scattered',
      turbidity: 3.2,
      rainDeck: 0.0,
      windVxMs: 4.0,
      windVzMs: 2.0,
      radianceScale: 6.8,
      sunElevationOverrideDeg: 9.5,
    },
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
    sunIntensity: 2.65,
    hemiSkyColor: 0xd6e0ee,
    hemiGroundColor: 0x282422,
    hemiIntensity: 0.66,
    skyFallbackColor: 0xb08b78,
    fogColor: 0xc2a490,
    fogDensity: 0.00038,
    envMapIntensity: 0.76,
    backgroundIntensity: 0.92,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 1.08,
    skyExposure: 0.86,
    skySaturation: 1.16,
    skyContrast: 1.08,
    skyWarmTint: 0xffc38c,
    skyWarmStrength: 0.26,
    skyZenithTint: 0x94b8ea,
    skyZenithStrength: 0.24,
    skySunGlowColor: 0xffc57a,
    skySunGlowStrength: 0.40,
    asphaltRoughness: 0.89,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.14,
    asphaltSpecularIntensity: 0.15,
    asphaltColorScale: 0.86,
    physicalAtmosphere: {
      cloudCoverage: 0.38,
      cloudType: 'golden_scattered',
      turbidity: 3.4,
      rainDeck: 0.0,
      windVxMs: 4.5,
      windVzMs: -2.2,
      radianceScale: 6.8,
      sunElevationOverrideDeg: 8.5,
    },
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
    sunIntensity: 2.25,
    hemiSkyColor: 0xc8d2df,
    hemiGroundColor: 0x25252b,
    hemiIntensity: 0.64,
    skyFallbackColor: 0x7c6c72,
    fogColor: 0xa29088,
    fogDensity: 0.00044,
    envMapIntensity: 0.72,
    backgroundIntensity: 0.90,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 1.06,
    skyExposure: 0.82,
    skySaturation: 1.15,
    skyContrast: 1.09,
    skyWarmTint: 0xffbc84,
    skyWarmStrength: 0.28,
    skyZenithTint: 0x90b2e2,
    skyZenithStrength: 0.20,
    skySunGlowColor: 0xffbc70,
    skySunGlowStrength: 0.34,
    asphaltRoughness: 0.89,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.15,
    asphaltSpecularIntensity: 0.15,
    asphaltColorScale: 0.84,
    physicalAtmosphere: {
      cloudCoverage: 0.68,
      cloudType: 'dramatic_stratocumulus',
      turbidity: 4.0,
      rainDeck: 0.08,
      windVxMs: 6.5,
      windVzMs: -3.0,
      radianceScale: 6.6,
      sunElevationOverrideDeg: 7.5,
    },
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
    sunIntensity: 1.65,
    hemiSkyColor: 0xb8c4d2,
    hemiGroundColor: 0x2e3530,
    hemiIntensity: 0.86,
    skyFallbackColor: 0x7c8a99,
    fogColor: 0x9aa7b4,
    fogDensity: 0.00052,
    envMapIntensity: 0.78,
    backgroundIntensity: 0.96,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 1.06,
    skyExposure: 0.96,
    skySaturation: 1.02,
    skyContrast: 1.05,
    asphaltRoughness: 0.90,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.16,
    asphaltSpecularIntensity: 0.16,
    asphaltColorScale: 0.86,
    physicalAtmosphere: {
      cloudCoverage: 0.86,
      cloudType: 'stratus_overcast',
      turbidity: 4.8,
      rainDeck: 0.35,
      windVxMs: 7.0,
      windVzMs: 3.0,
      radianceScale: 5.8,
      sunElevationOverrideDeg: null,
    },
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
    sunIntensity: 1.25,
    hemiSkyColor: 0x94a3b8,
    hemiGroundColor: 0x263038,
    hemiIntensity: 0.78,
    skyFallbackColor: 0x526073,
    fogColor: 0x6c7c8e,
    fogDensity: 0.00084,
    envMapIntensity: 0.76,
    backgroundIntensity: 0.90,
    backgroundBlurriness: 0.02,
    toneMappingExposure: 1.02,
    skyExposure: 0.88,
    asphaltRoughness: 0.56,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.82,
    asphaltSpecularIntensity: 0.72,
    asphaltColorScale: 0.56,
    physicalAtmosphere: {
      cloudCoverage: 0.94,
      cloudType: 'nimbostratus',
      turbidity: 6.0,
      rainDeck: 0.78,
      windVxMs: 10.5,
      windVzMs: 4.5,
      radianceScale: 5.2,
      sunElevationOverrideDeg: null,
    },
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
    sunIntensity: 0.98,
    hemiSkyColor: 0x64748b,
    hemiGroundColor: 0x1c242d,
    hemiIntensity: 0.72,
    skyFallbackColor: 0x2f3b4c,
    fogColor: 0x455365,
    fogDensity: 0.00132,
    envMapIntensity: 0.74,
    backgroundIntensity: 0.84,
    backgroundBlurriness: 0.03,
    toneMappingExposure: 0.98,
    skyExposure: 0.82,
    asphaltRoughness: 0.46,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.88,
    asphaltSpecularIntensity: 0.78,
    asphaltColorScale: 0.50,
    physicalAtmosphere: {
      cloudCoverage: 1.0,
      cloudType: 'storm_nimbostratus',
      turbidity: 7.5,
      rainDeck: 1.0,
      windVxMs: 15.0,
      windVzMs: 7.0,
      radianceScale: 4.6,
      sunElevationOverrideDeg: null,
    },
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
    sunIntensity: 1.60,
    hemiSkyColor: 0x5670a6,
    hemiGroundColor: 0x1e2432,
    hemiIntensity: 0.64,
    skyFallbackColor: 0x091122,
    fogColor: 0x0d1629,
    fogDensity: 0.00054,
    envMapIntensity: 0.68,
    backgroundIntensity: 0.96,
    backgroundBlurriness: 0.0,
    toneMappingExposure: 1.04,
    asphaltRoughness: 0.88,
    asphaltMetalness: 0.0,
    asphaltEnvIntensity: 0.20,
    asphaltSpecularIntensity: 0.20,
    asphaltColorScale: 0.44,
    physicalAtmosphere: {
      cloudCoverage: 0.0,
      cloudType: 'clear_night',
      turbidity: 1.5,
      rainDeck: 0.0,
      windVxMs: 2.5,
      windVzMs: 1.0,
      radianceScale: 5.5,
      sunElevationOverrideDeg: -18,
    },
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
    const saved = localStorage.getItem(getScopedStorageKey(SKY_PRESET_STORAGE_KEY));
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
    localStorage.setItem(
      getScopedStorageKey(SKY_PRESET_STORAGE_KEY),
      optionId || DEFAULT_SKY_PRESET_OPTION
    );
  } catch {
    // Ignore storage quota / private mode
  }
}

/**
 * Normalizza i parametri fisici atmosferici e nuvole volumetriche per qualsiasi preset di cielo.
 * @param {string | object} presetOrId
 * @param {object} [overrides]
 */
export function getPhysicalAtmosphereParams(presetOrId, overrides = {}) {
  const preset =
    typeof presetOrId === 'string'
      ? getSkyPresetById(presetOrId)
      : presetOrId && typeof presetOrId === 'object'
        ? presetOrId
        : SKY_PRESETS.clear_day;
  const meta = preset.physicalAtmosphere || {};
  const isNight = Boolean(overrides.isNight ?? preset.isNight);
  const rawRain = overrides.rainIntensity ?? preset.rainIntensity ?? 0;
  const rainIntensity = Math.max(0, Math.min(1, rawRain > 1 ? rawRain / 1.65 : rawRain));
  const cloudCoverage = Math.max(
    0,
    Math.min(1, overrides.cloudCoverage ?? meta.cloudCoverage ?? (rainIntensity > 0 ? 0.94 : 0.14))
  );
  const elevationDeg =
    overrides.elevationDeg ??
    (meta.sunElevationOverrideDeg !== null && meta.sunElevationOverrideDeg !== undefined
      ? meta.sunElevationOverrideDeg
      : preset.sunElevationDeg ?? (isNight ? -18 : 42));
  const azimuthDeg = overrides.azimuthDeg ?? preset.sunAzimuthDeg ?? 38;

  return {
    cloudCoverage,
    cloudType: overrides.cloudType ?? meta.cloudType ?? (isNight ? 'clear_night' : 'fair_cumulus'),
    turbidity: overrides.turbidity ?? meta.turbidity ?? 2.0,
    rainDeck: Math.max(0, Math.min(1, overrides.rainDeck ?? meta.rainDeck ?? 0)),
    rainIntensity,
    isNight,
    windVxMs: overrides.windVxMs ?? meta.windVxMs ?? 3.5,
    windVzMs: overrides.windVzMs ?? meta.windVzMs ?? 1.8,
    radianceScale: overrides.radianceScale ?? meta.radianceScale ?? 6.2,
    elevationDeg,
    azimuthDeg,
  };
}

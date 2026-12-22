/**
 * Unified WebGL2 graphics quality presets (`low` | `medium` | `high` | `ultra`) for GIOCO F1.
 *
 * Step 2: Lean LibreCorsa-style WebGL2 pipeline — each preset makes an immediate, visible
 * difference in resolution scaling, post-processing passes, shadows, surface details, wet probe,
 * garage reflector, and prop culling distance without silent auto-downgrades.
 */

import {
  NIGHT_QUALITY_LEVELS,
  NIGHT_QUALITY_STORAGE_KEY,
  saveNightQuality,
} from './NightLightingConfig.js';
import { getScopedStorageKey } from '../career/AccountStorage.js';

export const GRAPHICS_QUALITY_STORAGE_KEY = 'f1_2026_graphics_quality_v1';
export const GRAPHICS_QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'];

export function isTouchDevice() {
  if (typeof window === 'undefined') return false;
  try {
    return (
      Boolean(window.matchMedia?.('(pointer: coarse)')?.matches) ||
      (typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0 && window.innerWidth < 1024)
    );
  } catch {
    return false;
  }
}

export const DEFAULT_GRAPHICS_QUALITY = 'medium';

export function getDefaultGraphicsQuality() {
  return isTouchDevice() ? 'medium' : DEFAULT_GRAPHICS_QUALITY;
}

export const GRAPHICS_QUALITY_PRESETS = {
  low: {
    id: 'low',
    label: 'Bassa',
    nightQuality: 'low',
    rendererBackend: 'webgl2',
    pixelRatioScale: 0.65,
    maxPixelRatio: 0.95,
    postProcessing: false,
    gt7ToneMapping: true,
    shadows: {
      enabled: false,
      cascades: 1,
      mapSize: 512,
      maxDistanceM: 60,
      splitLambda: 0.65,
      softShadows: false,
      radius: 1.5,
      buildingShadows: false,
      treeShadows: false,
      pitShadows: false,
      yachtShadows: false,
    },
    ao: {
      enabled: false,
      samples: 0,
    },
    bloom: {
      enabled: false,
    },
    smaa: {
      enabled: false,
      preset: 'LOW',
    },
    surfaceDetail: false,
    structureDetail: false,
    motionBlurDetail: false,
    wetPuddles: false,
    reflectionProbe: false,
    reflectionProbeSize: 0,
    reflectionProbeInterval: 0,
    vegetationDensity: 0.35,
    cullDistanceScale: 0.45,
    aiCarCullDistM: 180,
    aiLod0DistM: 0,
    aiLod1DistM: 8,
    aiShadowDistM: 10,
    garageReflector: false,
    garageReflectorSize: 256,
    garageShadowMapSize: 512,
    visual: {
      envScale: 0.68,
      sunScale: 0.85,
      bloomScale: 0.0,
      bloomThresholdOffset: 0.0,
      aoIntensity: 0.0,
      aoRadius: 0.8,
      aoNearFloor: 0.25,
      aoFadeStart: 35,
      aoFadeEnd: 80,
      skyContrastBoost: 0.92,
      skySaturationBoost: 0.90,
      skyGlowScale: 0.55,
      exposureScale: 0.96,
      vignetteDarkness: 0.0,
    },
    description:
      'Massima fluidità (WebGL2 diretto 0.65×, nessuna ombra né post-FX, dettaglio minimo).',
  },
  medium: {
    id: 'medium',
    label: 'Media',
    nightQuality: 'medium',
    rendererBackend: 'webgl2',
    pixelRatioScale: 0.82,
    maxPixelRatio: 1.0,
    postProcessing: true,
    gt7ToneMapping: true,
    shadows: {
      enabled: true,
      cascades: 2,
      mapSize: 768,
      maxDistanceM: 95,
      splitLambda: 0.70,
      softShadows: false,
      radius: 1.5,
      buildingShadows: false,
      treeShadows: false,
      pitShadows: false,
      yachtShadows: false,
    },
    ao: {
      enabled: false,
      samples: 0,
    },
    bloom: {
      enabled: false,
    },
    smaa: {
      enabled: true,
      preset: 'LOW',
    },
    surfaceDetail: true,
    structureDetail: false,
    motionBlurDetail: false,
    wetPuddles: true,
    reflectionProbe: false,
    reflectionProbeSize: 0,
    reflectionProbeInterval: 0,
    vegetationDensity: 0.65,
    cullDistanceScale: 0.72,
    aiCarCullDistM: 280,
    aiLod0DistM: 8,
    aiLod1DistM: 22,
    aiShadowDistM: 18,
    garageReflector: false,
    garageReflectorSize: 256,
    garageShadowMapSize: 512,
    visual: {
      envScale: 0.82,
      sunScale: 0.94,
      bloomScale: 0.0,
      bloomThresholdOffset: 0.0,
      aoIntensity: 0.0,
      aoRadius: 0.9,
      aoNearFloor: 0.25,
      aoFadeStart: 40,
      aoFadeEnd: 90,
      skyContrastBoost: 0.96,
      skySaturationBoost: 0.96,
      skyGlowScale: 0.80,
      exposureScale: 0.98,
      vignetteDarkness: 0.07,
    },
    description:
      'Bilanciata (0.82×, ombre 768px solo su auto e portale, zero Bloom/AO, SMAA Low, asfalto micro+macro).',
  },
  high: {
    id: 'high',
    label: 'Alta',
    nightQuality: 'high',
    rendererBackend: 'webgl2',
    pixelRatioScale: 0.92,
    maxPixelRatio: 1.15,
    postProcessing: true,
    gt7ToneMapping: true,
    shadows: {
      enabled: true,
      cascades: 2,
      mapSize: 2048,
      maxDistanceM: 185,
      splitLambda: 0.72,
      softShadows: false,
      radius: 2.5,
      buildingShadows: true,
      treeShadows: false,
      pitShadows: true,
      yachtShadows: true,
    },
    ao: {
      enabled: true,
      samples: 8,
    },
    bloom: {
      enabled: true,
    },
    smaa: {
      enabled: true,
      preset: 'MEDIUM',
    },
    surfaceDetail: true,
    structureDetail: true,
    motionBlurDetail: true,
    wetPuddles: true,
    reflectionProbe: true,
    reflectionProbeSize: 64,
    reflectionProbeInterval: 6,
    vegetationDensity: 0.95,
    cullDistanceScale: 1.05,
    aiCarCullDistM: 380,
    aiLod0DistM: 24,
    aiLod1DistM: 52,
    aiShadowDistM: 28,
    garageReflector: true,
    garageReflectorSize: 384,
    garageShadowMapSize: 1024,
    visual: {
      envScale: 1.02,
      sunScale: 1.02,
      bloomScale: 1.15,
      bloomThresholdOffset: -0.06,
      aoIntensity: 2.40,
      aoRadius: 1.12,
      aoNearFloor: 0.44,
      aoFadeStart: 45,
      aoFadeEnd: 120,
      skyContrastBoost: 1.02,
      skySaturationBoost: 1.03,
      skyGlowScale: 1.05,
      exposureScale: 1.01,
      vignetteDarkness: 0.11,
    },
    description:
      'Qualità Simulator: risoluzione 1.0×, ombre 2048px su alberi/tribune/edifici (210m), SAO 8-tap, Bloom, SMAA Medium e specchio garage.',
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    nightQuality: 'high',
    rendererBackend: 'webgl2',
    pixelRatioScale: 1.0,
    maxPixelRatio: 1.2,
    postProcessing: true,
    gt7ToneMapping: true,
    shadows: {
      enabled: true,
      cascades: 2,
      mapSize: 2048,
      maxDistanceM: 220,
      splitLambda: 0.75,
      softShadows: true,
      radius: 3.5,
      buildingShadows: true,
      treeShadows: false,
      pitShadows: true,
      yachtShadows: true,
    },
    ao: {
      enabled: true,
      samples: 12,
    },
    bloom: {
      enabled: true,
    },
    smaa: {
      enabled: true,
      preset: 'HIGH',
    },
    surfaceDetail: true,
    structureDetail: true,
    motionBlurDetail: true,
    wetPuddles: true,
    reflectionProbe: true,
    reflectionProbeSize: 64,
    reflectionProbeInterval: 12,
    vegetationDensity: 1.0,
    cullDistanceScale: 1.25,
    aiCarCullDistM: 480,
    aiLod0DistM: 35,
    aiLod1DistM: 68,
    aiShadowDistM: 38,
    garageReflector: true,
    garageReflectorSize: 512,
    garageShadowMapSize: 2048,
    visual: {
      envScale: 1.24,
      sunScale: 1.12,
      bloomScale: 1.45,
      bloomThresholdOffset: -0.10,
      aoIntensity: 3.10,
      aoRadius: 1.45,
      aoNearFloor: 0.62,
      aoFadeStart: 50,
      aoFadeEnd: 135,
      skyContrastBoost: 1.08,
      skySaturationBoost: 1.08,
      skyGlowScale: 1.25,
      exposureScale: 1.02,
      vignetteDarkness: 0.12,
    },
    description:
      'Dettaglio & Realismo fluidi: risoluzione nativa nitida (1.0×, cap 1.2×), ombre morbide ravvicinate 220m (senza ombre alberi pesanti), auto/pilota full LOD0, cielo e vegetazione semplificati, riflessi ottimizzati e SMAA High.',
  },
};

export function getGraphicsQualityConfig(qualityId) {
  if (qualityId && GRAPHICS_QUALITY_PRESETS[qualityId]) {
    return GRAPHICS_QUALITY_PRESETS[qualityId];
  }
  return GRAPHICS_QUALITY_PRESETS[getDefaultGraphicsQuality()];
}

/**
 * Resolves effective runtime preset parameters on WebGL2 (all 4 presets map directly).
 */
export function resolveEffectiveQualityConfig(qualityId) {
  const base = getGraphicsQualityConfig(qualityId);
  return {
    ...base,
    rendererBackend: 'webgl2',
    usingWebGpuFallback: false,
    shadows: { ...base.shadows },
    ao: { ...base.ao },
    bloom: { ...base.bloom },
    smaa: { ...base.smaa },
    visual: { ...(base.visual || {}) },
  };
}

export function loadSavedGraphicsQuality() {
  try {
    if (typeof localStorage === 'undefined') {
      return getDefaultGraphicsQuality();
    }
    const saved = localStorage.getItem(getScopedStorageKey(GRAPHICS_QUALITY_STORAGE_KEY));
    if (saved && GRAPHICS_QUALITY_PRESETS[saved]) {
      return saved;
    }
    // Migrate legacy per-account night quality if present
    const legacy = localStorage.getItem(getScopedStorageKey(NIGHT_QUALITY_STORAGE_KEY));
    if (legacy && NIGHT_QUALITY_LEVELS[legacy] && GRAPHICS_QUALITY_PRESETS[legacy]) {
      return legacy;
    }
    return getDefaultGraphicsQuality();
  } catch {
    return getDefaultGraphicsQuality();
  }
}

export function saveGraphicsQuality(qualityId) {
  const cfg = getGraphicsQualityConfig(qualityId);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getScopedStorageKey(GRAPHICS_QUALITY_STORAGE_KEY), cfg.id);
    }
  } catch {
    // Ignore storage blocked (privacy mode)
  }
  saveNightQuality(cfg.nightQuality);
  return cfg.id;
}

const NEUTRAL_ADAPTIVE_OVERRIDES = Object.freeze({
  rung: 0,
  disableSoftShadows: false,
  disableAo: false,
  shadowMapScale: 1.0,
  shadowDistanceScale: 1.0,
  pixelRatioScale: 1.0,
  nightQualityStepDown: 0,
});

/**
 * Non-destructive FPS telemetry tracker (never silently downgrades user-selected preset).
 */
export class AdaptiveQualityController {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maxRung = 0;
    this.reset();
  }

  reset() {
    this.rung = 0;
    this.emaFps = 60;
    this.fps = 60;
  }

  getOverrides() {
    return NEUTRAL_ADAPTIVE_OVERRIDES;
  }

  update(dtSeconds) {
    if (!this.enabled || !Number.isFinite(dtSeconds) || dtSeconds <= 0) {
      return {
        changed: false,
        rung: 0,
        fps: this.fps,
        emaFps: this.emaFps,
        overrides: NEUTRAL_ADAPTIVE_OVERRIDES,
      };
    }

    const dt = Math.min(0.1, Math.max(0.001, dtSeconds));
    const instFps = 1 / Math.max(0.004, dt);
    this.emaFps = this.emaFps * 0.92 + instFps * 0.08;
    this.fps = this.emaFps;

    return {
      changed: false,
      rung: 0,
      fps: this.fps,
      emaFps: this.emaFps,
      overrides: NEUTRAL_ADAPTIVE_OVERRIDES,
    };
  }
}

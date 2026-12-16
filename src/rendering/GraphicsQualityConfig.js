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

export const DEFAULT_GRAPHICS_QUALITY = 'high';

export function getDefaultGraphicsQuality() {
  return isTouchDevice() ? 'medium' : DEFAULT_GRAPHICS_QUALITY;
}

export const GRAPHICS_QUALITY_PRESETS = {
  low: {
    id: 'low',
    label: 'Bassa',
    nightQuality: 'low',
    rendererBackend: 'webgl2',
    pixelRatioScale: 0.78,
    maxPixelRatio: 1.0,
    postProcessing: false,
    gt7ToneMapping: true,
    shadows: {
      enabled: true,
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
    vegetationDensity: 0.45,
    cullDistanceScale: 0.55,
    aiCarCullDistM: 280,
    aiLod0DistM: 0,
    aiShadowDistM: 18,
    garageReflector: false,
    garageShadowMapSize: 512,
    description:
      'Massima fluidità (render diretto WebGL2, scaling 0.78×, ombre leggere 512px su auto e portali, zero post-FX pesanti).',
  },
  medium: {
    id: 'medium',
    label: 'Media',
    nightQuality: 'medium',
    rendererBackend: 'webgl2',
    pixelRatioScale: 1.0,
    maxPixelRatio: 1.15,
    postProcessing: true,
    gt7ToneMapping: true,
    shadows: {
      enabled: true,
      cascades: 2,
      mapSize: 1024,
      maxDistanceM: 140,
      splitLambda: 0.70,
      softShadows: false,
      radius: 2.0,
      buildingShadows: 'near',
      treeShadows: false,
      pitShadows: true,
      yachtShadows: false,
    },
    ao: {
      enabled: false,
      samples: 0,
    },
    bloom: {
      enabled: true,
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
    vegetationDensity: 0.75,
    cullDistanceScale: 0.80,
    aiCarCullDistM: 450,
    aiLod0DistM: 14,
    aiShadowDistM: 28,
    garageReflector: true,
    garageShadowMapSize: 1024,
    description:
      'Bilanciata (60 FPS): ombre 1024px (140m) su box e tribune vicine, asfalto micro+macro, pozzanghere, Bloom, SMAA Low e GT7 Tone Mapping.',
  },
  high: {
    id: 'high',
    label: 'Alta',
    nightQuality: 'high',
    rendererBackend: 'webgl2',
    pixelRatioScale: 1.0,
    maxPixelRatio: 1.35,
    postProcessing: true,
    gt7ToneMapping: true,
    shadows: {
      enabled: true,
      cascades: 2,
      mapSize: 2048,
      maxDistanceM: 220,
      splitLambda: 0.72,
      softShadows: false,
      radius: 2.5,
      buildingShadows: true,
      treeShadows: true,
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
    reflectionProbeInterval: 4,
    vegetationDensity: 1.0,
    cullDistanceScale: 1.0,
    aiCarCullDistM: 700,
    aiLod0DistM: 22,
    aiShadowDistM: 40,
    garageReflector: true,
    garageShadowMapSize: 1024,
    description:
      'Qualità Simulator: ombre 2048px (220m), SAO 8-tap, Bloom, SMAA Medium, dettagli strutture e reflection probe 64px.',
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    nightQuality: 'high',
    rendererBackend: 'webgl2',
    pixelRatioScale: 1.25,
    maxPixelRatio: 1.65,
    postProcessing: true,
    gt7ToneMapping: true,
    shadows: {
      enabled: true,
      cascades: 2,
      mapSize: 2048,
      maxDistanceM: 320,
      splitLambda: 0.75,
      softShadows: true,
      radius: 9.0,
      buildingShadows: true,
      treeShadows: true,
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
    reflectionProbeSize: 128,
    reflectionProbeInterval: 2,
    vegetationDensity: 1.0,
    cullDistanceScale: 1.25,
    aiCarCullDistM: 1100,
    aiLod0DistM: 32,
    aiShadowDistM: 55,
    garageReflector: true,
    garageShadowMapSize: 2048,
    description:
      'Massima fedeltà WebGL2: supersampling 1.25× (cap 1.65×), ombre morbide PCSS 320m, SAO 12-tap, SMAA High e probe riflessi 128px.',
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
  };
}

export function loadSavedGraphicsQuality() {
  try {
    if (typeof localStorage === 'undefined') {
      return getDefaultGraphicsQuality();
    }
    const saved = localStorage.getItem(GRAPHICS_QUALITY_STORAGE_KEY);
    if (saved && GRAPHICS_QUALITY_PRESETS[saved]) {
      return saved;
    }
    // Migrate legacy `f1_2026_night_quality_v1` if present
    const legacy = localStorage.getItem(NIGHT_QUALITY_STORAGE_KEY);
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
      localStorage.setItem(GRAPHICS_QUALITY_STORAGE_KEY, cfg.id);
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

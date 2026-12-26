/**
 * Profili Fisici Veicolo (Single Source of Truth — Step 1 Multi-Classe).
 *
 * Definisce i 5 profili dedicati (senza sistema ibrido):
 * - `f1_modern`    : monoposto F1 moderne / 2026 (valori 100% identici a CAR_PHYSICS_CONFIG & ADVANCED_PHYSICS_CONFIG)
 * - `f1_classic`   : monoposto F1 storiche (Lotus 72D 1972, Ferrari 312T 1976, McLaren MP4/4 1988)
 * - `wec_hypercar` : prototipi WEC Hypercar / LMDh moderni (Ferrari 499P, Cadillac V-Series.R, Peugeot 9X8 EVO)
 * - `wec_classic`  : prototipi endurance storici Le Mans (Alfa Romeo T33/2 1968, Mazda 787B 1991, Bugatti EB110 LM 1994)
 * - `gt3`          : vetture GT3 & Touring 24H (Ferrari 296, McLaren 720S, Audi R8, Huracán, AMG GT3, BMW M4/M3, Porsche 992)
 *
 * Modulo puro JavaScript (Node.js headless safe, zero dipendenze Three.js, zero allocazioni a runtime).
 */

import { ADVANCED_PHYSICS_CONFIG, CAR_PHYSICS_CONFIG } from './constants.js';
import {
  TEMPLATE_META_BY_KEY,
  getTemplateKeyForTeamAndVariant,
} from './classic_cars_data.js';

export const DEFAULT_PHYSICS_CLASS_ID = 'f1_modern';

export const VEHICLE_PHYSICS_CLASS_IDS = Object.freeze([
  'f1_modern',
  'f1_classic',
  'wec_hypercar',
  'wec_classic',
  'gt3',
]);

/**
 * Helper che costruisce un blocco `car` completo a partire da CAR_PHYSICS_CONFIG
 * assicurando zero campi mancanti e coerenza di `gearCount`.
 */
function buildCarConfig(overrides = {}) {
  const merged = {
    ...CAR_PHYSICS_CONFIG,
    ...overrides,
  };
  const gearCount = overrides.gearCount ?? (merged.gearTopSpeeds.length - 1);
  return Object.freeze({
    ...merged,
    gearCount,
    gearTopSpeeds: Object.freeze([...merged.gearTopSpeeds]),
    gearAccelMultipliers: Object.freeze([...merged.gearAccelMultipliers]),
  });
}

/**
 * Helper che costruisce un blocco `advanced` completo a partire da ADVANCED_PHYSICS_CONFIG
 * con moltiplicatori sospensioni (rollScale, pitchScale, stiffnessScale) e usura classe.
 */
function buildAdvancedConfig(overrides = {}) {
  const suspOverrides = overrides.suspension || {};
  const rollScale = suspOverrides.rollScale ?? 1.0;
  const pitchScale = suspOverrides.pitchScale ?? 1.0;
  const stiffnessScale = suspOverrides.stiffnessScale ?? 1.0;

  const baseSusp = ADVANCED_PHYSICS_CONFIG.suspension;
  const suspension = Object.freeze({
    ...baseSusp,
    maxPitchRad: suspOverrides.maxPitchRad ?? Number((baseSusp.maxPitchRad * pitchScale).toFixed(4)),
    maxRollRad: suspOverrides.maxRollRad ?? Number((baseSusp.maxRollRad * rollScale).toFixed(4)),
    maxAeroDropM: suspOverrides.maxAeroDropM ?? baseSusp.maxAeroDropM,
    springStiffness:
      suspOverrides.springStiffness ?? Number((baseSusp.springStiffness * stiffnessScale).toFixed(2)),
    kerbVibrationAmp: suspOverrides.kerbVibrationAmp ?? baseSusp.kerbVibrationAmp,
    rollScale,
    pitchScale,
    stiffnessScale,
  });

  return Object.freeze({
    ...ADVANCED_PHYSICS_CONFIG,
    tireWearClassMult: 1.0,
    downforceRefSpeedMs: 95.833,
    ...overrides,
    suspension,
  });
}

export const VEHICLE_PHYSICS_PROFILES = Object.freeze({
  /**
   * Formula 1 moderna (2000s–2026):
   * Specifiche esatte prompt-velocità.md: 345 km/h, 0-100 2.6s, 0-200 4.8s, 8 marce,
   * frenata 200-0 1.9s / 60m, 36.0 -> 51.0 m/s² (5.2 G), 768 kg, 1000 CV, no ABS.
   * 100% identica a CAR_PHYSICS_CONFIG e ADVANCED_PHYSICS_CONFIG per zero regressioni.
   */
  f1_modern: Object.freeze({
    id: 'f1_modern',
    category: 'f1',
    isClassic: false,
    label: 'Formula 1',
    shortLabel: 'F1',
    specs: Object.freeze({
      topSpeedKmh: 345,
      accel0to100S: 2.6,
      accel0to200S: 4.8,
      gearCount: 8,
      brake200to0S: 1.9,
      brake200to0M: 60,
      peakBrakeG: 5.2,
      peakBrakeDecelMs2: 51.0,
      baseBrakeDecelMs2: 36.0,
      weightKg: 768,
      powerCv: 1000,
      abs: false,
    }),
    car: buildCarConfig({
      gearCount: 8,
    }),
    advanced: buildAdvancedConfig({
      tireWearClassMult: 1.0,
      downforceRefSpeedMs: 95.833,
      suspension: {
        maxPitchRad: ADVANCED_PHYSICS_CONFIG.suspension.maxPitchRad,
        maxRollRad: ADVANCED_PHYSICS_CONFIG.suspension.maxRollRad,
        maxAeroDropM: ADVANCED_PHYSICS_CONFIG.suspension.maxAeroDropM,
        springStiffness: ADVANCED_PHYSICS_CONFIG.suspension.springStiffness,
        kerbVibrationAmp: ADVANCED_PHYSICS_CONFIG.suspension.kerbVibrationAmp,
        rollScale: 1.0,
        pitchScale: 1.0,
        stiffnessScale: 1.0,
      },
    }),
    electronics: Object.freeze({
      defaultAbs: false,
      defaultTc: false,
      racingAbsTargetSlip: 0.15,
      racingTcSlipAllowance: 0.0,
      racingTcStrength: 0.0,
    }),
    audio: Object.freeze({
      engineType: 'F1 V6',
      fundamentalMinHz: 62,
      fundamentalMaxHz: 305,
      harmonicRatio: 2.0,
      subRatio: 0.5,
      filterBaseHz: 420,
      filterRpmSpanHz: 1950,
      filterThrottleSpanHz: 900,
      baseMixGain: 0.50,
      harmMixGain: 0.34,
      subMixGain: 0.28,
      shiftCutDurationS: 0.045,
    }),
    hud: Object.freeze({
      badge: 'F1',
      accentColor: '#e10600',
      mode: 'f1',
      primarySystemLabel: 'ERS OK',
      secondarySystemLabel: 'ACTIVE AERO',
    }),
  }),

  /**
   * Formula 1 Storica (Lotus 72D 1972, Ferrari 312T 1976, McLaren MP4/4 1988):
   * Leggera (600 kg), meno downforce (580 kg), cambio a 6 marce più meccanico, zero aiuti.
   */
  f1_classic: Object.freeze({
    id: 'f1_classic',
    category: 'f1',
    isClassic: true,
    label: 'Formula 1 Classic',
    shortLabel: 'F1 CLASSIC',
    specs: Object.freeze({
      topSpeedKmh: 319,
      accel0to100S: 2.9,
      accel0to200S: 6.2,
      gearCount: 6,
      brake200to0S: 2.5,
      brake200to0M: 76,
      peakBrakeG: 3.4,
      peakBrakeDecelMs2: 33.0,
      baseBrakeDecelMs2: 26.0,
      weightKg: 600,
      powerCv: 720,
      abs: false,
    }),
    car: buildCarConfig({
      gearCount: 6,
      idleRpm: 2800,
      maxRpm: 11500,
      upshiftRpm: 10400,
      downshiftRpm: 6800,
      shiftCooldown: 0.28,
      // 6ª marcia = 319 km/h
      gearTopSpeeds: [0, 32.0, 47.0, 60.5, 72.0, 81.0, 88.611],
      gearAccelMultipliers: [0, 0.96, 1.02, 0.98, 0.88, 0.78, 0.70],
      maxReverseSpeed: 13.0,
      reverseAccel: 12.0,
      powerCv: 720,
      baseEngineAccel: 11.4,
      baseBrakeDecel: 26.0,
      peakBrakeDecel: 33.0,
      maxBrakeDecel: 33.0,
      rollingResistance: 1.35,
      aeroDragCoeff: 0.00056,
      carWidth: 1.98,
      carLength: 4.45,
      wheelbase: 2.65,
      maxSteerAngle: 0.49,
      steerSpeed: 8.6,
      steerReturnSpeed: 10.8,
      highSpeedSteerScale: 23.0,
      highSpeedSteerExponent: 1.68,
      lateralGripCoeff: 31.0,
      maxLateralAccel: 29.0,
      wheelRadius: 0.33,
    }),
    advanced: buildAdvancedConfig({
      carMassKg: 600,
      maxDownforceKg: 580,
      downforceGripGain: 0.28,
      downforceRefSpeedMs: 88.5,
      cgHeightM: 0.34,
      staticFrontWeightDist: 0.43,
      aeroFrontBalance: 0.41,
      frontRollStiffnessDist: 0.56,
      frontTrackWidthM: 1.54,
      rearTrackWidthM: 1.58,
      referenceWheelLoadN: 2400,
      brakeBiasFront: 0.56,
      brakeMigrationFront: 0.04,
      rearBrakeCapacityMult: 2.35,
      tireWearClassMult: 0.85,
      suspension: {
        maxAeroDropM: 0.032,
        kerbVibrationAmp: 0.021,
        rollScale: 1.25,
        pitchScale: 1.25,
        stiffnessScale: 0.82,
      },
    }),
    electronics: Object.freeze({
      defaultAbs: false,
      defaultTc: false,
      racingAbsTargetSlip: 0.15,
      racingTcSlipAllowance: 0.0,
      racingTcStrength: 0.0,
    }),
    audio: Object.freeze({
      engineType: 'F1 Classic V8/Flat-12',
      fundamentalMinHz: 52,
      fundamentalMaxHz: 235,
      harmonicRatio: 2.0,
      subRatio: 0.5,
      filterBaseHz: 380,
      filterRpmSpanHz: 1850,
      filterThrottleSpanHz: 980,
      baseMixGain: 0.52,
      harmMixGain: 0.38,
      subMixGain: 0.26,
      shiftCutDurationS: 0.085,
    }),
    hud: Object.freeze({
      badge: 'CLASSIC',
      accentColor: '#f59e0b',
      mode: 'classic',
      primarySystemLabel: 'MECH',
      secondarySystemLabel: 'PURE',
    }),
  }),

  /**
   * WEC Hypercar / LMDh (Ferrari 499P, Cadillac V-Series.R, Peugeot 9X8 EVO):
   * Specifiche esatte prompt-velocità.md: 330 km/h, 0-100 3.0s, 0-200 7.0s, 7 marce,
   * frenata 200-0 2.8s / 82m, 23.0 -> 31.4 m/s² (3.2 G), 1030 kg, 680 CV, no ABS.
   */
  wec_hypercar: Object.freeze({
    id: 'wec_hypercar',
    category: 'wec',
    isClassic: false,
    label: 'WEC Hypercar',
    shortLabel: 'WEC',
    specs: Object.freeze({
      topSpeedKmh: 330,
      accel0to100S: 3.0,
      accel0to200S: 7.0,
      gearCount: 7,
      brake200to0S: 2.8,
      brake200to0M: 82,
      peakBrakeG: 3.2,
      peakBrakeDecelMs2: 31.4,
      baseBrakeDecelMs2: 23.0,
      weightKg: 1030,
      powerCv: 680,
      abs: false,
    }),
    car: buildCarConfig({
      gearCount: 7,
      idleRpm: 2600,
      maxRpm: 9500,
      upshiftRpm: 8700,
      downshiftRpm: 5600,
      shiftCooldown: 0.20,
      // 7ª marcia = 330 km/h (91.667 m/s, basso drag Le Mans)
      gearTopSpeeds: [0, 30.5, 44.5, 57.5, 68.5, 77.8, 85.4, 91.667],
      gearAccelMultipliers: [0, 1.03, 0.93, 0.83, 0.76, 0.70, 0.66, 0.64],
      maxReverseSpeed: 14.0,
      reverseAccel: 12.5,
      powerCv: 680,
      baseEngineAccel: 10.6,
      baseBrakeDecel: 23.0,
      peakBrakeDecel: 31.4,
      maxBrakeDecel: 31.4,
      rollingResistance: 1.25,
      aeroDragCoeff: 0.00044,
      carWidth: 2.00,
      carLength: 5.00,
      wheelbase: 3.14,
      maxSteerAngle: 0.48,
      steerSpeed: 8.8,
      steerReturnSpeed: 11.2,
      highSpeedSteerScale: 24.5,
      highSpeedSteerExponent: 1.70,
      lateralGripCoeff: 34.0,
      maxLateralAccel: 31.5,
      wheelRadius: 0.355,
    }),
    advanced: buildAdvancedConfig({
      carMassKg: 1030,
      maxDownforceKg: 860,
      downforceGripGain: 0.36,
      downforceRefSpeedMs: 91.667,
      cgHeightM: 0.37,
      staticFrontWeightDist: 0.45,
      aeroFrontBalance: 0.44,
      frontRollStiffnessDist: 0.56,
      frontTrackWidthM: 1.64,
      rearTrackWidthM: 1.62,
      referenceWheelLoadN: 3900,
      brakeBiasFront: 0.56,
      brakeMigrationFront: 0.05,
      rearBrakeCapacityMult: 2.45,
      tireWearClassMult: 0.58,
      suspension: {
        maxAeroDropM: 0.036,
        kerbVibrationAmp: 0.019,
        rollScale: 1.15,
        pitchScale: 1.15,
        stiffnessScale: 0.90,
      },
    }),
    electronics: Object.freeze({
      defaultAbs: false,
      defaultTc: true,
      racingAbsTargetSlip: 0.15,
      racingTcSlipAllowance: 0.13,
      racingTcStrength: 0.82,
    }),
    audio: Object.freeze({
      engineType: 'WEC Hypercar',
      fundamentalMinHz: 46,
      fundamentalMaxHz: 195,
      harmonicRatio: 1.5,
      subRatio: 0.5,
      filterBaseHz: 320,
      filterRpmSpanHz: 1650,
      filterThrottleSpanHz: 860,
      baseMixGain: 0.50,
      harmMixGain: 0.30,
      subMixGain: 0.36,
      shiftCutDurationS: 0.055,
    }),
    hud: Object.freeze({
      badge: 'WEC',
      accentColor: '#f59e0b',
      mode: 'wec',
      primarySystemLabel: 'TC',
      secondarySystemLabel: 'DOWNFORCE',
    }),
  }),

  /**
   * WEC / Le Mans Storiche (Alfa Romeo T33/2 1968, Mazda 787B 1991, Bugatti EB110 LM 1994):
   * 860 kg, 460 kg downforce, cambio a 5 marce meccanico, alta velocità su rettilineo,
   * sospensioni più morbide, zero aiuti elettronici di serie.
   */
  wec_classic: Object.freeze({
    id: 'wec_classic',
    category: 'wec',
    isClassic: true,
    label: 'WEC Classic',
    shortLabel: 'WEC CLASSIC',
    specs: Object.freeze({
      topSpeedKmh: 322,
      accel0to100S: 3.3,
      accel0to200S: 7.9,
      gearCount: 5,
      brake200to0S: 3.0,
      brake200to0M: 90,
      peakBrakeG: 2.7,
      peakBrakeDecelMs2: 26.5,
      baseBrakeDecelMs2: 20.5,
      weightKg: 860,
      powerCv: 650,
      abs: false,
    }),
    car: buildCarConfig({
      gearCount: 5,
      idleRpm: 2400,
      maxRpm: 9200,
      upshiftRpm: 8400,
      downshiftRpm: 5200,
      shiftCooldown: 0.30,
      // 5ª marcia = 322 km/h (coda lunga Le Mans)
      gearTopSpeeds: [0, 34.0, 50.5, 66.0, 79.0, 89.444],
      gearAccelMultipliers: [0, 1.04, 0.90, 0.78, 0.70, 0.65],
      maxReverseSpeed: 13.0,
      reverseAccel: 11.5,
      powerCv: 650,
      baseEngineAccel: 9.8,
      baseBrakeDecel: 20.5,
      peakBrakeDecel: 26.5,
      maxBrakeDecel: 26.5,
      rollingResistance: 1.30,
      aeroDragCoeff: 0.00048,
      carWidth: 1.98,
      carLength: 4.78,
      wheelbase: 2.68,
      maxSteerAngle: 0.50,
      steerSpeed: 8.0,
      steerReturnSpeed: 10.0,
      highSpeedSteerScale: 22.5,
      highSpeedSteerExponent: 1.64,
      lateralGripCoeff: 27.5,
      maxLateralAccel: 25.5,
      wheelRadius: 0.34,
    }),
    advanced: buildAdvancedConfig({
      carMassKg: 860,
      maxDownforceKg: 460,
      downforceGripGain: 0.22,
      downforceRefSpeedMs: 91.0,
      cgHeightM: 0.41,
      staticFrontWeightDist: 0.44,
      aeroFrontBalance: 0.42,
      frontRollStiffnessDist: 0.55,
      frontTrackWidthM: 1.56,
      rearTrackWidthM: 1.56,
      referenceWheelLoadN: 3000,
      brakeBiasFront: 0.55,
      brakeMigrationFront: 0.04,
      rearBrakeCapacityMult: 2.30,
      tireWearClassMult: 0.65,
      suspension: {
        maxAeroDropM: 0.028,
        kerbVibrationAmp: 0.022,
        rollScale: 1.45,
        pitchScale: 1.45,
        stiffnessScale: 0.72,
      },
    }),
    electronics: Object.freeze({
      defaultAbs: false,
      defaultTc: false,
      racingAbsTargetSlip: 0.15,
      racingTcSlipAllowance: 0.0,
      racingTcStrength: 0.0,
    }),
    audio: Object.freeze({
      engineType: 'Le Mans Historic',
      fundamentalMinHz: 56,
      fundamentalMaxHz: 260,
      harmonicRatio: 2.0,
      subRatio: 0.5,
      filterBaseHz: 400,
      filterRpmSpanHz: 2050,
      filterThrottleSpanHz: 950,
      baseMixGain: 0.52,
      harmMixGain: 0.40,
      subMixGain: 0.24,
      shiftCutDurationS: 0.090,
    }),
    hud: Object.freeze({
      badge: 'CLASSIC',
      accentColor: '#ea580c',
      mode: 'classic',
      primarySystemLabel: 'MECH',
      secondarySystemLabel: 'LE MANS',
    }),
  }),

  /**
   * GT3 & Touring 24H (Ferrari 296 GT3, McLaren 720S GT3, Audi R8 LMS GT3,
   * Lamborghini Huracán GT3, Mercedes-AMG GT3 Evo, BMW M4 GT3, BMW M3 Touring 24H, Porsche 992 GT3 R):
   * Specifiche esatte prompt-velocità.md: 285 km/h, 0-100 3.2s, 0-200 9.8s, 6 marce,
   * frenata 200-0 3.4s / 105m, 18.5 -> 19.6 m/s² (2.0 G), 1300 kg, 580 CV, ABS Sì.
   */
  gt3: Object.freeze({
    id: 'gt3',
    category: 'gt3',
    isClassic: false,
    label: 'GT3',
    shortLabel: 'GT3',
    specs: Object.freeze({
      topSpeedKmh: 285,
      accel0to100S: 3.2,
      accel0to200S: 9.8,
      gearCount: 6,
      brake200to0S: 3.4,
      brake200to0M: 105,
      peakBrakeG: 2.0,
      peakBrakeDecelMs2: 19.6,
      baseBrakeDecelMs2: 18.5,
      weightKg: 1300,
      powerCv: 580,
      abs: true,
    }),
    car: buildCarConfig({
      gearCount: 6,
      idleRpm: 1800,
      maxRpm: 8500,
      upshiftRpm: 7800,
      downshiftRpm: 4800,
      shiftCooldown: 0.22,
      // 6ª marcia = 285 km/h (79.167 m/s)
      gearTopSpeeds: [0, 27.0, 40.0, 52.0, 62.5, 71.5, 79.167],
      gearAccelMultipliers: [0, 1.18, 0.78, 0.71, 0.67, 0.64, 0.64],
      maxReverseSpeed: 12.5,
      reverseAccel: 11.0,
      powerCv: 580,
      baseEngineAccel: 9.2,
      baseBrakeDecel: 18.5,
      peakBrakeDecel: 19.6,
      maxBrakeDecel: 19.6,
      rollingResistance: 1.25,
      aeroDragCoeff: 0.00044,
      carWidth: 2.02,
      carLength: 4.62,
      wheelbase: 2.72,
      maxSteerAngle: 0.52,
      steerSpeed: 7.8,
      steerReturnSpeed: 9.8,
      highSpeedSteerScale: 22.0,
      highSpeedSteerExponent: 1.62,
      lateralGripCoeff: 25.5,
      maxLateralAccel: 23.0,
      wheelRadius: 0.355,
    }),
    advanced: buildAdvancedConfig({
      carMassKg: 1300,
      maxDownforceKg: 420,
      downforceGripGain: 0.19,
      downforceRefSpeedMs: 79.167,
      cgHeightM: 0.46,
      staticFrontWeightDist: 0.48,
      aeroFrontBalance: 0.45,
      frontRollStiffnessDist: 0.54,
      frontTrackWidthM: 1.68,
      rearTrackWidthM: 1.66,
      referenceWheelLoadN: 4200,
      brakeBiasFront: 0.58,
      brakeMigrationFront: 0.04,
      rearBrakeCapacityMult: 2.35,
      tireWearClassMult: 0.62,
      suspension: {
        maxAeroDropM: 0.022,
        kerbVibrationAmp: 0.024,
        rollScale: 1.75,
        pitchScale: 1.75,
        stiffnessScale: 0.64,
      },
    }),
    electronics: Object.freeze({
      defaultAbs: true,
      defaultTc: true,
      racingAbsTargetSlip: 0.16,
      racingTcSlipAllowance: 0.14,
      racingTcStrength: 0.86,
    }),
    audio: Object.freeze({
      engineType: 'GT3 V8/Flat-6',
      fundamentalMinHz: 38,
      fundamentalMaxHz: 160,
      harmonicRatio: 1.5,
      subRatio: 0.5,
      filterBaseHz: 260,
      filterRpmSpanHz: 1400,
      filterThrottleSpanHz: 820,
      baseMixGain: 0.48,
      harmMixGain: 0.28,
      subMixGain: 0.44,
      shiftCutDurationS: 0.065,
    }),
    hud: Object.freeze({
      badge: 'GT3',
      accentColor: '#38bdf8',
      mode: 'gt3',
      primarySystemLabel: 'ABS',
      secondarySystemLabel: 'TC',
    }),
  }),
});

/**
 * Mappatura esplicita O(1) da `templateKey` del catalogo a `physicsClassId`.
 * Copre tutti i modelli moderni, storici, WEC e GT3 presenti in `CAR_MODELS_BY_TEAM`.
 */
export const TEMPLATE_TO_PHYSICS_CLASS_ID = Object.freeze({
  // F1 Moderne (2000s–2026)
  ferrari: 'f1_modern',
  ferrari_sf71h: 'f1_modern',
  ferrari_f60: 'f1_modern',
  ferrari_f2001: 'f1_modern',
  ferrari_f2004: 'f1_modern',
  mclaren: 'f1_modern',
  mclaren_mp423_2008: 'f1_modern',
  red_bull: 'f1_modern',
  red_bull_rb16b: 'f1_modern',
  renault: 'f1_modern',
  renault_r25: 'f1_modern',
  mercedes: 'f1_modern',
  aston_martin: 'f1_modern',
  williams: 'f1_modern',
  alpine: 'f1_modern',
  racing_bulls: 'f1_modern',
  haas: 'f1_modern',
  audi: 'f1_modern',
  cadillac: 'f1_modern',

  // F1 Storiche (era meccanica/turbo anni '70-'80)
  lotus: 'f1_classic',
  lotus_72d_1972: 'f1_classic',
  ferrari_312t_1976: 'f1_classic',
  mclaren_mp44_1988: 'f1_classic',

  // WEC Hypercar / LMDh moderne (senza ibrido)
  ferrari_499p: 'wec_hypercar',
  cadillac_v_series_r_2023: 'wec_hypercar',
  peugeot: 'wec_hypercar',
  peugeot_9x8_evo_2024: 'wec_hypercar',

  // WEC / Le Mans Storiche
  alfa_romeo: 'wec_classic',
  alfa_romeo_t33_2: 'wec_classic',
  mazda: 'wec_classic',
  mazda_787b_1991: 'wec_classic',
  bugatti: 'wec_classic',
  bugatti_eb110_lm: 'wec_classic',

  // GT3 & Touring 24H
  ferrari_296_gt3: 'gt3',
  mclaren_720s_gt3_2020: 'gt3',
  audi_r8_lms_gt3_2019: 'gt3',
  lamborghini: 'gt3',
  lamborghini_huracan_gt3: 'gt3',
  mercedes_amg: 'gt3',
  mercedes_amg_gt3: 'gt3',
  bmw: 'gt3',
  bmw_m3_touring_24h: 'gt3',
  bmw_m4_gt3_2022: 'gt3',
  bmw_m4_gt3_carbon_2022: 'gt3',
  corvette: 'gt3',
  corvette_c8r_gt3_tf_sport: 'gt3',
  porsche: 'gt3',
  porsche_992_gt3_r_2024: 'gt3',
});

/**
 * Risolve l'ID del profilo fisico (`f1_modern`, `f1_classic`, `wec_hypercar`, `wec_classic`, `gt3`)
 * a partire da `teamId` + `modelVariant` (o `templateKey` / `physicsClassId` diretto).
 *
 * @param {string | null | undefined} teamId
 * @param {string | null | undefined} [modelVariant=null]
 * @param {string | null | undefined} [templateKeyOverride=null]
 * @returns {'f1_modern' | 'f1_classic' | 'wec_hypercar' | 'wec_classic' | 'gt3'}
 */
export function resolveVehicleClassId(teamId, modelVariant = null, templateKeyOverride = null) {
  if (typeof teamId === 'string') {
    const direct = teamId.trim().toLowerCase();
    if (VEHICLE_PHYSICS_PROFILES[direct]) {
      return direct;
    }
  }

  const templateKey = String(
    templateKeyOverride || getTemplateKeyForTeamAndVariant(teamId, modelVariant) || ''
  )
    .trim()
    .toLowerCase();

  if (templateKey && TEMPLATE_TO_PHYSICS_CLASS_ID[templateKey]) {
    return TEMPLATE_TO_PHYSICS_CLASS_ID[templateKey];
  }

  const meta = templateKey ? TEMPLATE_META_BY_KEY[templateKey] : null;
  if (meta) {
    const cat = String(meta.category || 'f1').toLowerCase();
    const year = Number(meta.year);
    if (cat === 'gt3') return 'gt3';
    if (cat === 'wec') {
      return Number.isFinite(year) && year < 2020 ? 'wec_classic' : 'wec_hypercar';
    }
    if (cat === 'f1') {
      return Number.isFinite(year) && year <= 1994 ? 'f1_classic' : 'f1_modern';
    }
  }

  return DEFAULT_PHYSICS_CLASS_ID;
}

/**
 * Restituisce il profilo fisico congelato per una vettura (`car`), un oggetto meta o un `physicsClassId`.
 * Ottimizzato O(1) sul percorso caldo 60 Hz quando `car.physicsClassId` è già valorizzato.
 *
 * @param {object | string | null | undefined} carOrId
 */
export function getVehiclePhysicsProfile(carOrId) {
  if (!carOrId) {
    return VEHICLE_PHYSICS_PROFILES[DEFAULT_PHYSICS_CLASS_ID];
  }
  if (typeof carOrId === 'string') {
    const key = carOrId.trim().toLowerCase();
    return (
      VEHICLE_PHYSICS_PROFILES[key] ||
      VEHICLE_PHYSICS_PROFILES[resolveVehicleClassId(key)] ||
      VEHICLE_PHYSICS_PROFILES[DEFAULT_PHYSICS_CLASS_ID]
    );
  }
  if (typeof carOrId === 'object') {
    const directId = carOrId.physicsClassId;
    if (typeof directId === 'string' && VEHICLE_PHYSICS_PROFILES[directId]) {
      return VEHICLE_PHYSICS_PROFILES[directId];
    }
    const resolvedId = resolveVehicleClassId(
      carOrId.teamId,
      carOrId.modelVariant,
      carOrId.templateKey
    );
    return VEHICLE_PHYSICS_PROFILES[resolvedId] || VEHICLE_PHYSICS_PROFILES[DEFAULT_PHYSICS_CLASS_ID];
  }
  return VEHICLE_PHYSICS_PROFILES[DEFAULT_PHYSICS_CLASS_ID];
}

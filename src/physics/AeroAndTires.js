/**
 * Modulo Aerodinamica, Mescole Reali (S/M/H/W), Temperatura, Graining & Blistering,
 * Carico Verticale Per-Ruota, Contaminazione Off-Track e Bloccaggio con Isteresi.
 * Puro JavaScript deterministico e serializzabile in WorldState.
 */

import { ADVANCED_PHYSICS_CONFIG, TIRE_COMPOUNDS } from '../config/constants.js';
import { getDifficultyConfig } from '../config/difficulty.js';
import { getVehiclePhysicsProfile } from '../config/vehiclePhysicsProfiles.js';

const WHEEL_KEYS = ['fl', 'fr', 'rl', 'rr'];
const GRAVITY = 9.81;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getStaticWheelLoads(advCfg = ADVANCED_PHYSICS_CONFIG) {
  const cfg = advCfg || ADVANCED_PHYSICS_CONFIG;
  const totalWeightN = (cfg.carMassKg ?? 768) * GRAVITY;
  const frontDist = cfg.staticFrontWeightDist ?? 0.46;
  const frontWheelN = totalWeightN * frontDist * 0.5;
  const rearWheelN = totalWeightN * (1.0 - frontDist) * 0.5;
  return {
    fl: frontWheelN,
    fr: frontWheelN,
    rl: rearWheelN,
    rr: rearWheelN,
  };
}

export function getTireCompoundSpec(compoundId = 'M') {
  return TIRE_COMPOUNDS[compoundId] || TIRE_COMPOUNDS.M;
}

export function createInitialAeroTireState(compound = 'M', isRain = false, advCfg = ADVANCED_PHYSICS_CONFIG) {
  const validCompound = TIRE_COMPOUNDS[compound] ? compound : isRain ? 'W' : 'M';
  const spec = getTireCompoundSpec(validCompound);
  const initTemp = isRain ? 58.0 : 76.0;
  const staticLoads = getStaticWheelLoads(advCfg);
  return {
    compound: validCompound,
    downforceKg: 0,
    aeroGripBonus: 1.0,
    tireHealth: 1.0,       // 1.0 = 100% nuova, 0.0 = 0% finita (media 4 ruote)
    wheelHealth: { fl: 1.0, fr: 1.0, rl: 1.0, rr: 1.0 },
    wheelTempC: { fl: initTemp, fr: initTemp, rl: initTemp, rr: initTemp },
    // Contratto dati per-ruota (consumato da CarPhysics, visuals-cam, lockup-fx, PhysicsDiagnostics)
    wheelLocked: { fl: false, fr: false, rl: false, rr: false },
    wheelSlipRatio: { fl: 0, fr: 0, rl: 0, rr: 0 },
    wheelLoadN: { ...staticLoads },
    wheelContamination: { fl: 0, fr: 0, rl: 0, rr: 0 },
    wheelFlatSpot: { fl: 0, fr: 0, rl: 0, rr: 0 },
    stintStartLap: 0,
    tireGripFactor: spec.gripMult,
    tireTempC: initTemp,   // Temperatura media battistrada (°C, da termocoperte)
    grainingLevel: 0.0,    // 0..1 (usura a freddo in curva, si pulisce in finestra termica)
    blisteringLevel: 0.0,  // 0..1 (surriscaldamento/bolle permanenti fino al pit stop)
    contaminationLevel: 0.0,        // 0..1 (media contaminazione erba/sporcizia 4 ruote)
    contaminationGripFactor: 1.0,   // moltiplicatore grip laterale/frenata da contaminazione
    contaminationTractionFactor: 1.0, // moltiplicatore trazione posteriore da contaminazione
    flatSpotLevel: 0.0,             // 0..1 (max flat-spot sulle 4 ruote)
    brakeHoldTime: 0,
    absActive: false,
    wheelLockup: false,
    lockupIntensity: 0,
    frontLockCount: 0,
    rearLockCount: 0,
    lockedBrakeFrictionRatio: 1.0,
    frontSteerAuthorityFactor: 1.0,
    asymmetricBrakeYawBias: 0,
    highSpeedBraking: false,
    lastBrakeDemand: 0,
    lastLockupResistance: 1.0,
  };
}

/**
 * Azzera in modo coerente tutti i flag e slip di bloccaggio (usato in pit limiter, auto-box, pit stop).
 */
export function resetWheelLockupState(aero) {
  if (!aero) return;
  aero.absActive = false;
  aero.wheelLockup = false;
  aero.lockupIntensity = 0;
  aero.highSpeedBraking = false;
  aero.frontLockCount = 0;
  aero.rearLockCount = 0;
  aero.lockedBrakeFrictionRatio = 1.0;
  aero.frontSteerAuthorityFactor = 1.0;
  aero.asymmetricBrakeYawBias = 0;
  if (aero.wheelLocked) {
    aero.wheelLocked.fl = false;
    aero.wheelLocked.fr = false;
    aero.wheelLocked.rl = false;
    aero.wheelLocked.rr = false;
  } else {
    aero.wheelLocked = { fl: false, fr: false, rl: false, rr: false };
  }
  if (aero.wheelSlipRatio) {
    aero.wheelSlipRatio.fl = 0;
    aero.wheelSlipRatio.fr = 0;
    aero.wheelSlipRatio.rl = 0;
    aero.wheelSlipRatio.rr = 0;
  } else {
    aero.wheelSlipRatio = { fl: 0, fr: 0, rl: 0, rr: 0 };
  }
}

/**
 * Monta un nuovo treno di gomme al pit stop (ripristina salute 100%, graining=0, blistering=0,
 * contaminazione=0, flat-spot=0 e stato bloccaggio pulito su tutte e 4 le ruote).
 */
export function fitFreshTires(car, compoundId = 'M', isRain = false) {
  const validCompound = TIRE_COMPOUNDS[compoundId] ? compoundId : isRain ? 'W' : 'M';
  const spec = getTireCompoundSpec(validCompound);
  const freshTemp = validCompound === 'W' || isRain ? 60.0 : 78.0;
  const currentCompletedLaps = car?.timing?.completedLaps ?? 0;
  const advCfg = getVehiclePhysicsProfile(car).advanced;
  const staticLoads = getStaticWheelLoads(advCfg);

  if (!car.aeroTire) {
    car.aeroTire = createInitialAeroTireState(validCompound, isRain, advCfg);
    car.aeroTire.stintStartLap = currentCompletedLaps;
    return;
  }
  const aero = car.aeroTire;
  aero.compound = validCompound;
  aero.tireHealth = 1.0;
  aero.wheelHealth = { fl: 1.0, fr: 1.0, rl: 1.0, rr: 1.0 };
  aero.wheelTempC = { fl: freshTemp, fr: freshTemp, rl: freshTemp, rr: freshTemp };
  aero.wheelLocked = { fl: false, fr: false, rl: false, rr: false };
  aero.wheelSlipRatio = { fl: 0, fr: 0, rl: 0, rr: 0 };
  aero.wheelLoadN = { ...staticLoads };
  aero.wheelContamination = { fl: 0, fr: 0, rl: 0, rr: 0 };
  aero.wheelFlatSpot = { fl: 0, fr: 0, rl: 0, rr: 0 };
  aero.stintStartLap = currentCompletedLaps;
  aero.tireGripFactor = spec.gripMult;
  aero.tireTempC = freshTemp;
  aero.grainingLevel = 0.0;
  aero.blisteringLevel = 0.0;
  aero.contaminationLevel = 0.0;
  aero.contaminationGripFactor = 1.0;
  aero.contaminationTractionFactor = 1.0;
  aero.flatSpotLevel = 0.0;
  aero.brakeHoldTime = 0;
  aero.lastBrakeDemand = 0;
  aero.lastLockupResistance = 1.0;
  resetWheelLockupState(aero);
}

function ensureAeroTireFields(aero, isRain, advCfg = ADVANCED_PHYSICS_CONFIG) {
  const initTemp = isRain ? 58.0 : 76.0;
  if (!aero.compound || !TIRE_COMPOUNDS[aero.compound]) {
    aero.compound = isRain ? 'W' : 'M';
  }
  if (!Number.isFinite(aero.tireTempC)) aero.tireTempC = initTemp;
  if (!Number.isFinite(aero.grainingLevel)) aero.grainingLevel = 0;
  if (!Number.isFinite(aero.blisteringLevel)) aero.blisteringLevel = 0;
  if (!Number.isFinite(aero.brakeHoldTime)) aero.brakeHoldTime = 0;
  if (!Number.isFinite(aero.stintStartLap)) aero.stintStartLap = 0;

  if (!aero.wheelHealth) {
    const h = clamp(aero.tireHealth ?? 1.0, 0, 1);
    aero.wheelHealth = { fl: h, fr: h, rl: h, rr: h };
  }
  if (!aero.wheelTempC) {
    const t = aero.tireTempC;
    aero.wheelTempC = { fl: t, fr: t, rl: t, rr: t };
  }
  if (!aero.wheelLocked) {
    aero.wheelLocked = { fl: false, fr: false, rl: false, rr: false };
  }
  if (!aero.wheelSlipRatio) {
    aero.wheelSlipRatio = { fl: 0, fr: 0, rl: 0, rr: 0 };
  }
  if (!aero.wheelLoadN) {
    aero.wheelLoadN = getStaticWheelLoads(advCfg);
  }
  if (!aero.wheelContamination) {
    aero.wheelContamination = { fl: 0, fr: 0, rl: 0, rr: 0 };
  }
  if (!aero.wheelFlatSpot) {
    aero.wheelFlatSpot = { fl: 0, fr: 0, rl: 0, rr: 0 };
  }
}

/**
 * Calcola il moltiplicatore termico locale del singolo pneumatico (penalizza gomme raffreddate
 * sull'erba o surriscaldate da lockup, senza penalizzare gomme uscite dalle termocoperte a 76°C).
 */
function computeWheelThermalGrip(tempC, spec) {
  const coldThreshold = spec.optTempMin - 12.0;
  const hotThreshold = spec.optTempMax + 10.0;
  if (tempC < coldThreshold) {
    const coldGap = clamp((coldThreshold - tempC) / 45.0, 0, 1);
    return 1.0 - 0.11 * coldGap;
  }
  if (tempC > hotThreshold) {
    const hotGap = clamp((tempC - hotThreshold) / 35.0, 0, 1);
    return 1.0 - 0.10 * hotGap;
  }
  return 1.0;
}

/**
 * Curva Pacejka semplificata mu(kappa): picco a peakSlipRatio (~0.15), poi calo progressivo
 * fino al coefficiente radente mu_slide (~0.74x) a ruota completamente bloccata (slip = 1.0).
 */
function computePacejkaBrakeEfficiency(slipRatio, peakSlip, slideMuRatio) {
  if (slipRatio <= peakSlip) return 1.0;
  const excess = clamp((slipRatio - peakSlip) / Math.max(0.05, 1.0 - peakSlip), 0, 1);
  return 1.0 - (1.0 - slideMuRatio) * Math.pow(excess, 0.72);
}

/**
 * Aggiorna carico aerodinamico, carichi verticali per-ruota, contaminazione off-track,
 * slip & bloccaggio per-ruota con isteresi, temperatura, graining/blistering, flat-spot e usura.
 */
export function updateAeroAndTires(
  car,
  input,
  dt,
  surfaceProps,
  weatherProps,
  difficultyProps = getDifficultyConfig('realistic'),
  windTelemetry = null
) {
  const isRain = weatherProps?.id === 'rain';
  const profile = getVehiclePhysicsProfile(car);
  const cfg = profile.advanced;
  const carCfg = profile.car;
  const elec = profile.electronics;

  if (!car.aeroTire) {
    car.aeroTire = createInitialAeroTireState(isRain ? 'W' : 'M', isRain, cfg);
  }

  const aero = car.aeroTire;
  ensureAeroTireFields(aero, isRain, cfg);

  const spec = getTireCompoundSpec(aero.compound);
  const absSpeed = Math.abs(car.forwardSpeed ?? 0);
  const totalGroundSpeed = Math.hypot(car.vx ?? car.forwardSpeed ?? 0, car.vz ?? 0);
  const refSpeedMs = cfg.downforceRefSpeedMs || 93.5;
  const vRatio = clamp(absSpeed / refSpeedMs, 0, 1);

  const aeroEnabled = difficultyProps?.aerodynamicsEnabled !== false;
  const degEnabled =
    difficultyProps?.tireDegradationEnabled !== false &&
    (difficultyProps?.tireWearMultiplier ?? 1.0) > 0;
  const rainPhysEnabled = difficultyProps?.rainPhysicsEnabled !== false;
  const offTrackEnabled = difficultyProps?.offTrackPenaltiesEnabled !== false;

  // 1. Aerodinamica: carico proporzionale a v_aria² (include vento frontale/coda e perdita fondo da vento laterale)
  const hasWind = Boolean(windTelemetry?.active);
  const headwindMs = hasWind && (car.forwardSpeed ?? 0) >= 0 ? (windTelemetry.headwindMs ?? 0) : 0;
  const crosswindAbs = hasWind ? Math.abs(windTelemetry.crosswindMs ?? 0) : 0;
  const gustShock = hasWind ? (windTelemetry.gustShock ?? 0) : 0;
  const effAirSpeed = hasWind ? Math.max(0, absSpeed + headwindMs) : absSpeed;
  const airRatio = clamp(effAirSpeed / refSpeedMs, 0, 1.18);
  const vSq = airRatio * airRatio;
  const crossAeroLoss = hasWind ? clamp(crosswindAbs * 0.011 + gustShock * 0.08, 0, 0.24) : 0;
  if (aeroEnabled) {
    aero.downforceKg = Math.round(cfg.maxDownforceKg * vSq * (1.0 - crossAeroLoss));
    aero.aeroGripBonus = 1.0 + cfg.downforceGripGain * vSq * (1.0 - crossAeroLoss);
  } else {
    aero.downforceKg = 0;
    aero.aeroGripBonus = 1.0;
  }

  // Input normalizzati
  const brakePressure = clamp(
    typeof car.brakeInput === 'number' ? car.brakeInput : input?.backward ? 1 : 0,
    0,
    1
  );
  const throttleAmt = clamp(
    typeof car.throttleInput === 'number' ? car.throttleInput : input?.forward ? 1 : 0,
    0,
    1
  );
  const isBrakingForward = Boolean(brakePressure > 0.05 && !input?.forward && (car.forwardSpeed ?? 0) > 6.0);
  if (isBrakingForward && brakePressure >= 0.45) {
    aero.brakeHoldTime += dt * brakePressure;
  } else {
    aero.brakeHoldTime = Math.max(0, aero.brakeHoldTime - dt * 9.5);
  }

  // 2. Frenata brusca ad alta velocità (> ~173 km/h con pressione freno elevata)
  aero.highSpeedBraking = Boolean(
    isBrakingForward && brakePressure > 0.72 && (car.forwardSpeed ?? 0) > cfg.highSpeedBrakeThresholdMs
  );

  // 3. Calcolo carico verticale per-ruota wheelLoadN (massa statica + downforce v² + trasferimenti long & lat)
  const massKg = cfg.carMassKg ?? 768;
  const cgH = cfg.cgHeightM ?? 0.30;
  const totalStaticN = massKg * GRAVITY;
  const staticFrontN = totalStaticN * (cfg.staticFrontWeightDist ?? 0.46) * 0.5;
  const staticRearN = totalStaticN * (1.0 - (cfg.staticFrontWeightDist ?? 0.46)) * 0.5;

  const downforceN = aero.downforceKg * GRAVITY;
  const aeroFrontBal = cfg.aeroFrontBalance ?? 0.43;
  const aeroFrontN = downforceN * aeroFrontBal * 0.5;
  const aeroRearN = downforceN * (1.0 - aeroFrontBal) * 0.5;

  // Accelerazione longitudinale effettiva (stima reattiva combinata con ultimo tick per zero ritardo)
  const rawLastAx = Number.isFinite(car.lastLongAccel) ? car.lastLongAccel : 0;
  const demandBrakeDecel = (() => {
    const b = carCfg.baseBrakeDecel ?? carCfg.maxBrakeDecel;
    const p = carCfg.peakBrakeDecel ?? carCfg.maxBrakeDecel;
    const r = aeroEnabled ? clamp((aero.downforceKg ?? 0) / Math.max(1, cfg.maxDownforceKg ?? 1), 0, 1) : 0;
    return b + (p - b) * r;
  })();
  const demandAx = isBrakingForward
    ? -brakePressure * demandBrakeDecel * (surfaceProps?.brakeMultiplier ?? 1.0) * (isRain && rainPhysEnabled ? 0.68 : 1.0)
    : throttleAmt * (carCfg.baseEngineAccel ?? 13.0);
  const effAx = clamp(rawLastAx * 0.65 + demandAx * 0.35, -52.0, 26.0);
  // In frenata (effAx < 0), il peso si trasferisce in avanti (+front, -rear)
  const longTransferPerWheelN = ((massKg * (-effAx) * cgH) / carCfg.wheelbase) * 0.5;

  // Accelerazione laterale effettiva (+ = curva a sinistra -> scarica FL/RL, carica FR/RR)
  const steerNorm = clamp((car.steerAngle ?? 0) / carCfg.maxSteerAngle, -1, 1);
  const steadyAy = (car.yawRate ?? 0) * (car.forwardSpeed ?? 0);
  const turnInTransientAy = steerNorm * clamp(absSpeed / 26.0, 0, 1.55) * 24.0;
  const effAy = clamp(
    Math.abs(steadyAy) >= Math.abs(turnInTransientAy) * 0.7
      ? steadyAy * 0.72 + turnInTransientAy * 0.28
      : steadyAy * 0.45 + turnInTransientAy * 0.55,
    -56.0,
    56.0
  );
  const frontRollDist = cfg.frontRollStiffnessDist ?? 0.58;
  const latTransferFrontN = ((massKg * effAy * cgH) / (cfg.frontTrackWidthM ?? 1.56)) * frontRollDist;
  const latTransferRearN = ((massKg * effAy * cgH) / (cfg.rearTrackWidthM ?? 1.50)) * (1.0 - frontRollDist);

  // Curva a sinistra (effAy > 0): FL & RL sono interne (scaricate), FR & RR esterne (caricate)
  aero.wheelLoadN.fl = Math.max(250, staticFrontN + aeroFrontN + longTransferPerWheelN - latTransferFrontN);
  aero.wheelLoadN.fr = Math.max(250, staticFrontN + aeroFrontN + longTransferPerWheelN + latTransferFrontN);
  aero.wheelLoadN.rl = Math.max(250, staticRearN + aeroRearN - longTransferPerWheelN - latTransferRearN);
  aero.wheelLoadN.rr = Math.max(250, staticRearN + aeroRearN - longTransferPerWheelN + latTransferRearN);

  // 4. Contaminazione off-track per-ruota (accumulo su erba, pulizia progressiva a distanza su asfalto)
  const minGrassGrip = difficultyProps?.minGrassGrip ?? 0.32;
  const offTrackSeverity = offTrackEnabled
    ? clamp((0.80 - minGrassGrip) / 0.48, 0.25, 1.0)
    : 0.15;

  const rolledDistM = totalGroundSpeed * dt;
  const latSpeedAbs = Math.abs(car.lateralSpeed ?? 0);
  const yawRateAbs = Math.abs(car.yawRate ?? 0);
  const slipAngleRad = Math.atan2(latSpeedAbs, Math.max(2.0, absSpeed));
  const slideIntensity = clamp(slipAngleRad / 0.42 + yawRateAbs * 0.35, 0, 2.2);

  if (car.surface === 'grass') {
    const spinBoost =
      1.0 +
      slideIntensity * 0.75 +
      (throttleAmt > 0.4 ? throttleAmt * 0.55 : 0) +
      (brakePressure > 0.4 ? brakePressure * 0.35 : 0);
    const mudMult = isRain && rainPhysEnabled ? 1.25 : 1.0;
    const baseDistAccum = rolledDistM * (cfg.contaminationAccumPerMeter ?? 0.022) * spinBoost * mudMult;
    const baseSpinAccum =
      (slideIntensity > 0.25 || throttleAmt > 0.45 ? 1 : 0.2) *
      (cfg.contaminationSpinBonus ?? 0.22) *
      (0.4 + slideIntensity * 0.6) *
      dt;
    const totalAccum = (baseDistAccum + baseSpinAccum) * (0.35 + 0.65 * offTrackSeverity);

    const loadMean =
      (aero.wheelLoadN.fl + aero.wheelLoadN.fr + aero.wheelLoadN.rl + aero.wheelLoadN.rr) * 0.25;
    for (let i = 0; i < WHEEL_KEYS.length; i++) {
      const w = WHEEL_KEYS[i];
      const isRear = w === 'rl' || w === 'rr';
      const loadWeight = clamp(aero.wheelLoadN[w] / Math.max(800, loadMean), 0.78, 1.25);
      const rearSpinMult = isRear && throttleAmt > 0.45 ? 1.22 : 1.0;
      const lockPackMult = aero.wheelLocked[w] ? 1.18 : 1.0;
      aero.wheelContamination[w] = clamp(
        aero.wheelContamination[w] + totalAccum * loadWeight * rearSpinMult * lockPackMult,
        0,
        1
      );
    }
  } else if (car.surface === 'kerb') {
    const kerbCap = offTrackEnabled ? 0.14 : 0.04;
    const cleanDistM = (cfg.contaminationCleanDistanceM ?? 125.0) * 1.35;
    for (let i = 0; i < WHEEL_KEYS.length; i++) {
      const w = WHEEL_KEYS[i];
      const c = aero.wheelContamination[w];
      if (c > kerbCap) {
        const lockCleanMult = aero.wheelLocked[w] ? 0.25 : 1.0;
        const cleanStep = (rolledDistM / cleanDistM) * (0.5 + 0.75 * c) * lockCleanMult;
        aero.wheelContamination[w] = clamp(c - cleanStep, kerbCap, 1);
      } else if (offTrackEnabled && rolledDistM > 0) {
        aero.wheelContamination[w] = clamp(c + rolledDistM * 0.0018, 0, kerbCap);
      }
    }
  } else {
    // Asfalto o Pit Lane: pulizia progressiva basata sui metri percorsi / rotolamento (~1.5-3.5s pulizia completa)
    const baseCleanDistM = cfg.contaminationCleanDistanceM ?? 105.0;
    const rainCleanMult = isRain && rainPhysEnabled ? 1.12 : 1.0;
    const cleanDistM = baseCleanDistM * rainCleanMult;
    const effectiveCleanDistM = Math.max(rolledDistM, 8.0 * dt);
    // Scivolare/spinnare sull'asfalto spalma lo sporco e rallenta leggermente la pulizia
    const slipCleanEfficiency = clamp(1.0 - clamp(slideIntensity * 0.28, 0, 0.55), 0.42, 1.0);

    for (let i = 0; i < WHEEL_KEYS.length; i++) {
      const w = WHEEL_KEYS[i];
      const c = aero.wheelContamination[w];
      if (c > 0 && effectiveCleanDistM > 0) {
        const lockCleanMult = aero.wheelLocked[w] ? 0.25 : 1.0;
        const cleanDelta =
          (effectiveCleanDistM / cleanDistM) * (0.55 + 0.75 * c) * slipCleanEfficiency * lockCleanMult;
        const nextC = c - cleanDelta;
        aero.wheelContamination[w] = nextC < 0.004 ? 0 : clamp(nextC, 0, 1);
      }
    }
  }

  aero.contaminationLevel =
    (aero.wheelContamination.fl +
      aero.wheelContamination.fr +
      aero.wheelContamination.rl +
      aero.wheelContamination.rr) *
    0.25;
  const frontContamAvg = (aero.wheelContamination.fl + aero.wheelContamination.fr) * 0.5;
  const rearContamAvg = (aero.wheelContamination.rl + aero.wheelContamination.rr) * 0.5;
  aero.contaminationGripFactor = clamp(
    1.0 - aero.contaminationLevel * (cfg.contaminationMaxGripLoss ?? 0.50) * offTrackSeverity,
    0.46,
    1.0
  );
  aero.contaminationTractionFactor = clamp(
    1.0 - rearContamAvg * (cfg.contaminationMaxTractionLoss ?? 0.52) * offTrackSeverity,
    0.44,
    1.0
  );

  // 5. Valutazione bloccaggio per-ruota (Pacejka slip ratio, load sensitivity, friction circle, isteresi)
  const compoundBaseGrip = isRain && rainPhysEnabled ? spec.wetGripMult : spec.gripMult;
  const grainingPenalty = 1.0 - 0.16 * aero.grainingLevel;
  const blisteringPenalty = 1.0 - 0.22 * aero.blisteringLevel;

  const racingAbsActive =
    Boolean(elec?.defaultAbs) && !difficultyProps?.absAssist && !difficultyProps?.forceDisableClassAbs;

  if (difficultyProps?.absAssist) {
    resetWheelLockupState(aero);
    // Con ABS assist globale attivo, lo slip frenante resta modulato vicino allo slip ottimale Pacejka (~12-15%)
    const absSlip = isBrakingForward ? clamp(brakePressure * (cfg.peakSlipRatio ?? 0.15), 0, 0.16) : 0;
    aero.absActive = Boolean(isBrakingForward && brakePressure > 0.55 && absSpeed > 12.0);
    aero.wheelSlipRatio.fl = absSlip;
    aero.wheelSlipRatio.fr = absSlip;
    aero.wheelSlipRatio.rl = absSlip * 0.82;
    aero.wheelSlipRatio.rr = absSlip * 0.82;
    aero.lastBrakeDemand = 0;
    aero.lastLockupResistance = Infinity;
  } else {
    const effWeatherLockup = rainPhysEnabled ? weatherProps.lockupThreshold : 0.92;
    const effKerbWeather = rainPhysEnabled ? weatherProps.kerbGripMultiplier : 1.0;
    const baseSurfGrip =
      car.surface === 'grass'
        ? Math.max(surfaceProps.gripMultiplier, minGrassGrip)
        : !offTrackEnabled && car.surface === 'kerb'
          ? 1.0
          : surfaceProps.gripMultiplier;
    const surfaceLockFactor =
      car.surface === 'kerb'
        ? baseSurfGrip * effKerbWeather
        : baseSurfGrip * effWeatherLockup;

    const brakeBiasFront = Number.isFinite(car.brakeBiasFront)
      ? clamp(car.brakeBiasFront, 0.42, 0.70)
      : (cfg.brakeBiasFront ?? 0.57);
    const effFrontBias = clamp(
      brakeBiasFront + (cfg.brakeMigrationFront ?? 0.06) * brakePressure,
      0.42,
      0.68
    );
    const frontShare = effFrontBias * 2.0;        // 1.0 = 25% per ruota, 1.24 = 31% per ruota
    const rearShare = (1.0 - effFrontBias) * 2.0; // 0.76 = 19% per ruota

    // Cerchio d'aderenza combinato: la forza laterale in curva consuma parte della capacità frenante
    const maxLatAtSpeed =
      carCfg.maxLateralAccel *
      Math.max(0.32, baseSurfGrip) *
      (rainPhysEnabled ? weatherProps.gripMultiplier : 1.0) *
      aero.aeroGripBonus;
    const latUtil = clamp(Math.abs(effAy) / Math.max(10, maxLatAtSpeed), 0, 0.84);
    const steerRatio = Math.abs(steerNorm);
    const frontLatUtil = clamp(Math.max(latUtil, steerRatio * 0.62 * clamp(absSpeed / 25, 0.25, 1.0)), 0, 0.86);
    const rearLatUtil = clamp(latUtil * 0.82 + clamp(slipAngleRad / 0.45, 0, 0.45), 0, 0.84);
    const frontFrictionCircleLong = Math.sqrt(Math.max(0.24, 1.0 - frontLatUtil * frontLatUtil * 0.72));
    const rearFrictionCircleLong = Math.sqrt(Math.max(0.26, 1.0 - rearLatUtil * rearLatUtil * 0.65));

    const hydraulicBase = isBrakingForward
      ? Math.pow(brakePressure, 1.15) * (0.94 + Math.min(0.10, aero.brakeHoldTime * 0.12)) * (cfg.brakeTorqueScale ?? 0.62)
      : 0;

    const cadenceGrace = difficultyProps?.cadenceAssistGraceTime ?? 0;
    const cadenceActive =
      cadenceGrace > 0 &&
      isBrakingForward &&
      aero.brakeHoldTime <= cadenceGrace &&
      steerRatio < 0.62 &&
      car.surface !== 'grass';

    const refLoadN = cfg.referenceWheelLoadN ?? 3600;
    const loadExp = cfg.loadSensitivityExp ?? 0.88;
    const peakSlip = cfg.peakSlipRatio ?? 0.15;
    const lockSlipThresh = cfg.lockupSlipThreshold ?? 0.42;
    const unlockRatio = cfg.lockupUnlockRatio ?? 0.66;
    const slideMuRatio = cfg.lockupSlideMuRatio ?? 0.74;
    // Margine oltre il picco mu_peak prima che lo slip diverga (pedale a fondo in rettilineo con gomme in temperatura NON blocca)
    const overloadMargin = cfg.lockupOverloadMargin ?? 1.08;
    const diffLockMult = difficultyProps?.lockupResistanceMultiplier ?? 1.0;

    let minFrontCap = Infinity;
    let maxFrontDemand = 0;
    let weightedMuSum = 0;
    let weightShareSum = 0;
    let absModulatedCount = 0;

    for (let i = 0; i < WHEEL_KEYS.length; i++) {
      const w = WHEEL_KEYS[i];
      const isFront = w === 'fl' || w === 'fr';
      const wHealth = degEnabled ? clamp(aero.wheelHealth[w] ?? 1.0, 0, 1) : 1.0;
      const wHealthCurve = cfg.minTireGripFactor + (1.0 - cfg.minTireGripFactor) * Math.pow(wHealth, 0.85);
      const wTempGrip = degEnabled ? computeWheelThermalGrip(aero.wheelTempC[w] ?? aero.tireTempC, spec) : 1.0;
      const wContamPenalty =
        1.0 - clamp(aero.wheelContamination[w] ?? 0, 0, 1) * (cfg.contaminationMaxGripLoss ?? 0.50) * offTrackSeverity;
      const wFlatPenalty =
        1.0 - clamp(aero.wheelFlatSpot[w] ?? 0, 0, 1) * (cfg.flatSpotGripPenalty ?? 0.14);

      const wheelTireGrip = clamp(
        compoundBaseGrip * wHealthCurve * grainingPenalty * blisteringPenalty * wTempGrip * wContamPenalty * wFlatPenalty,
        0.30,
        1.25
      );

      const loadFactor = Math.pow(aero.wheelLoadN[w] / refLoadN, loadExp);
      const axleCapMult = isFront ? 1.0 : cfg.rearBrakeCapacityMult ?? 1.52;
      const circleLong = isFront ? frontFrictionCircleLong : rearFrictionCircleLong;
      // Un flat-spot esistente rende la stessa ruota leggermente più incline a ribloccarsi
      const flatLockSens = 1.0 - 0.12 * clamp(aero.wheelFlatSpot[w] ?? 0, 0, 1);

      const wheelCap = Math.max(
        0.12,
        surfaceLockFactor * wheelTireGrip * loadFactor * circleLong * axleCapMult * flatLockSens * diffLockMult
      );

      let wheelDemand = hydraulicBase * (isFront ? frontShare : rearShare);
      if (cadenceActive && !aero.wheelLocked[w]) {
        wheelDemand = Math.min(wheelDemand, wheelCap * 0.96);
      }

      if (isFront) {
        if (wheelCap < minFrontCap) minFrontCap = wheelCap;
        if (wheelDemand > maxFrontDemand) maxFrontDemand = wheelDemand;
      }

      const wasLocked = Boolean(aero.wheelLocked[w]);
      let slip = clamp(aero.wheelSlipRatio[w] ?? 0, 0, 1.25);

      if (!isBrakingForward || (car.forwardSpeed ?? 0) <= 5.0) {
        // Rilascio freno o bassa velocità: spin-up rapido della ruota
        slip = Math.max(0, slip - 9.5 * dt);
        aero.wheelLocked[w] = false;
      } else if (racingAbsActive) {
        // Racing ABS (GT3): modula la pressione attorno al picco Pacejka senza mai bloccare la ruota
        const demandRatio = wheelDemand / wheelCap;
        const absTargetSlip = elec.racingAbsTargetSlip ?? 0.16;
        if (demandRatio > 0.94 && (car.forwardSpeed ?? 0) > 6.8) {
          absModulatedCount++;
          const targetSlip = clamp(absTargetSlip + Math.min(0.03, (demandRatio - 0.94) * 0.06), peakSlip, 0.20);
          slip += (targetSlip - slip) * Math.min(1, 20.0 * dt);
        } else {
          const targetSlip = peakSlip * Math.pow(clamp(demandRatio / 0.94, 0, 1), 1.3);
          slip += (targetSlip - slip) * Math.min(1, 16.0 * dt);
        }
        aero.wheelLocked[w] = false;
      } else if (!wasLocked) {
        const demandRatio = wheelDemand / wheelCap;
        if (demandRatio <= overloadMargin || (car.forwardSpeed ?? 0) <= 6.8) {
          // Sotto il picco: slip modulato lungo la curva (cresce fino a ~peakSlip, mai bloccaggio)
          const targetSlip = peakSlip * Math.pow(clamp(demandRatio / overloadMargin, 0, 1), 1.35);
          slip += (targetSlip - slip) * Math.min(1, 16.0 * dt);
          aero.wheelLocked[w] = false;
        } else {
          // Coppia frenante oltre il picco mu_peak: lo slip esplode verso il bloccaggio
          const overload = demandRatio - overloadMargin;
          const lockAccel = (1.6 + overload * 9.0) * dt;
          slip = clamp(slip + lockAccel, 0, 1.0 + Math.min(0.2, overload * 0.25));
          if (slip >= lockSlipThresh) {
            aero.wheelLocked[w] = true;
            // Transizione brusca nella zona radente una volta persa la rotazione
            slip = Math.max(slip, 0.78);
          }
        }
      } else {
        // Ruota GIÀ BLOCCATA: isteresi di sblocco reale!
        // Resta bloccata finché la richiesta frenante non scende sotto unlockRatio (~0.66) * wheelCap
        const unlockThreshold = wheelCap * unlockRatio;
        if (wheelDemand > unlockThreshold) {
          aero.wheelLocked[w] = true;
          const lockedTarget = clamp(0.84 + (wheelDemand - unlockThreshold) * 0.35, 0.82, 1.12);
          slip += (lockedTarget - slip) * Math.min(1, 14.0 * dt);
        } else {
          // Pressione modulata sotto la soglia di sblocco: la coppia strada riavvia la rotazione
          const releaseMargin = clamp((unlockThreshold - wheelDemand) / Math.max(0.1, unlockThreshold), 0.12, 1.0);
          slip = Math.max(0, slip - (4.8 + releaseMargin * 7.5) * dt);
          if (slip <= 0.30 || wheelDemand < unlockThreshold * 0.65) {
            aero.wheelLocked[w] = false;
          }
        }
      }

      aero.wheelSlipRatio[w] = clamp(slip, 0, 1.2);
      const effMu = computePacejkaBrakeEfficiency(aero.wheelSlipRatio[w], peakSlip, slideMuRatio);
      const wShare = isFront ? effFrontBias * 0.5 : (1.0 - effFrontBias) * 0.5;
      weightedMuSum += effMu * wShare;
      weightShareSum += wShare;
    }

    aero.absActive = racingAbsActive && absModulatedCount > 0;
    aero.lastBrakeDemand = maxFrontDemand;
    aero.lastLockupResistance = Number.isFinite(minFrontCap) ? minFrontCap : 1.0;

    const flLocked = aero.wheelLocked.fl;
    const frLocked = aero.wheelLocked.fr;
    const rlLocked = aero.wheelLocked.rl;
    const rrLocked = aero.wheelLocked.rr;
    aero.frontLockCount = (flLocked ? 1 : 0) + (frLocked ? 1 : 0);
    aero.rearLockCount = (rlLocked ? 1 : 0) + (rrLocked ? 1 : 0);

    const anyLocked = aero.frontLockCount > 0 || aero.rearLockCount > 0;
    aero.wheelLockup = anyLocked;

    if (anyLocked) {
      let maxLockedSlip = 0;
      for (let i = 0; i < WHEEL_KEYS.length; i++) {
        const w = WHEEL_KEYS[i];
        if (aero.wheelLocked[w]) {
          maxLockedSlip = Math.max(maxLockedSlip, aero.wheelSlipRatio[w]);
        }
      }
      aero.lockupIntensity = clamp((maxLockedSlip - 0.30) / 0.68, 0.25, 1.0);
    } else {
      aero.lockupIntensity = 0;
    }

    // Efficienza frenante globale da curva mu_peak -> mu_slide per-ruota
    let brakeEff = weightShareSum > 0 ? weightedMuSum / weightShareSum : 1.0;
    if (aero.frontLockCount === 2) {
      // Bloccaggio di entrambe le anteriori: calo pieno al regime radente (allunga chiaramente la staccata)
      brakeEff = Math.min(brakeEff, cfg.lockupBrakePenalty ?? 0.76);
    } else if (aero.frontLockCount === 1) {
      brakeEff = Math.min(brakeEff, 0.89);
    }
    aero.lockedBrakeFrictionRatio = clamp(brakeEff, 0.68, 1.0);

    // Perdita di autorità sterzante proporzionale al numero di ruote anteriori bloccate
    if (aero.frontLockCount === 2) {
      const avgFrontSlip = clamp((aero.wheelSlipRatio.fl + aero.wheelSlipRatio.fr) * 0.5, 0.4, 1.0);
      aero.frontSteerAuthorityFactor = clamp(
        1.0 - (cfg.lockupBothFrontSteerLoss ?? 0.62) * avgFrontSlip,
        0.34,
        0.60
      );
      aero.asymmetricBrakeYawBias = 0;
    } else if (aero.frontLockCount === 1) {
      const lockedFrontSlip = flLocked ? aero.wheelSlipRatio.fl : aero.wheelSlipRatio.fr;
      aero.frontSteerAuthorityFactor = clamp(
        1.0 - (cfg.lockupSingleFrontSteerLoss ?? 0.42) * clamp(lockedFrontSlip, 0.45, 1.0),
        0.52,
        0.74
      );
      // Coppia asimmetrica di frenata: se FL blocca (mu_slide < mu_peak), FR frena di più e tira il muso verso destra (-yaw, sottosterzo in curva a sinistra!)
      aero.asymmetricBrakeYawBias = (flLocked ? -1 : 1) * 0.14 * clamp(lockedFrontSlip, 0.4, 1.0);
    } else {
      aero.frontSteerAuthorityFactor = 1.0;
      aero.asymmetricBrakeYawBias = 0;
    }
  }

  // 6. Temperatura battistrada (con raffreddamento su erba & picco locale da lockup), Graining, Blistering, Flat-spot e Usura
  const cornerLoad = (latSpeedAbs + yawRateAbs * 2.0) / 10.0;
  const ambientTemp = isRain ? 20.0 : 30.0;
  const grassCoolTemp = isRain ? 16.0 : 24.0;

  if (!degEnabled) {
    aero.tireHealth = 1.0;
    aero.wheelHealth.fl = 1.0;
    aero.wheelHealth.fr = 1.0;
    aero.wheelHealth.rl = 1.0;
    aero.wheelHealth.rr = 1.0;
    aero.wheelFlatSpot.fl = 0;
    aero.wheelFlatSpot.fr = 0;
    aero.wheelFlatSpot.rl = 0;
    aero.wheelFlatSpot.rr = 0;
    aero.flatSpotLevel = 0;
    aero.grainingLevel = 0.0;
    aero.blisteringLevel = 0.0;
    aero.tireTempC += ((spec.optTempMin + spec.optTempMax) * 0.5 - aero.tireTempC) * Math.min(1, 0.6 * dt);
    aero.wheelTempC.fl = aero.tireTempC;
    aero.wheelTempC.fr = aero.tireTempC;
    aero.wheelTempC.rl = aero.tireTempC;
    aero.wheelTempC.rr = aero.tireTempC;
    aero.tireGripFactor = clamp(compoundBaseGrip, 0.55, 1.18);
    return;
  }

  if (absSpeed > 1.0) {
    const dryOnWetHeatBoost = aero.compound === 'W' && !isRain ? 1.85 : 1.0;
    const rainCoolFactor = isRain ? 1.55 : 1.0;
    const grassCoolMult = car.surface === 'grass' ? (cfg.grassTreadCoolingMult ?? 2.35) : 1.0;
    const targetAmbient = car.surface === 'grass' ? grassCoolTemp : ambientTemp;
    const surfaceHeatMult = car.surface === 'grass' ? 0.38 : 1.0;

    const totalLockedWheels = (aero.frontLockCount ?? 0) + (aero.rearLockCount ?? 0);
    const lockedShareGlobal = totalLockedWheels / 4;
    const heatGain =
      (1.35 * vRatio +
        7.8 * cornerLoad * surfaceHeatMult +
        4.5 * brakePressure * vRatio * surfaceHeatMult +
        (aero.wheelLockup ? 6.5 * lockedShareGlobal * aero.lockupIntensity : 0)) *
      spec.heatRate *
      dryOnWetHeatBoost;
    const cooling = (aero.tireTempC - targetAmbient) * (0.042 + 0.025 * vRatio) * rainCoolFactor * grassCoolMult;
    aero.tireTempC = clamp(aero.tireTempC + (heatGain - cooling) * dt, targetAmbient, 148.0);

    // Graining: forzare in curva sotto la finestra termica ottimale
    if (aero.tireTempC < spec.optTempMin && cornerLoad > 0.22) {
      const coldGap = clamp((spec.optTempMin - aero.tireTempC) / 28.0, 0.15, 1.0);
      const grainDelta = 0.018 * cornerLoad * coldGap * spec.grainingSens * dt;
      aero.grainingLevel = clamp(aero.grainingLevel + grainDelta, 0, 1);
    } else if (
      aero.tireTempC >= spec.optTempMin &&
      aero.tireTempC <= spec.optTempMax &&
      aero.grainingLevel > 0 &&
      cornerLoad < 0.75
    ) {
      aero.grainingLevel = clamp(aero.grainingLevel - 0.011 * dt, 0, 1);
    }

    // Blistering: surriscaldamento sostenuto oltre optTempMax, lockup ripetuti o Wet su asciutto
    const overheatGap = Math.max(0, aero.tireTempC - spec.optTempMax);
    let blisterDelta = 0;
    if (overheatGap > 0) {
      const overNorm = clamp(overheatGap / 22.0, 0.1, 1.5);
      const wearAmp = 1.0 + (1.0 - aero.tireHealth) * 0.9;
      blisterDelta += 0.016 * overNorm * (0.45 + cornerLoad) * wearAmp * spec.blisteringSens * dt;
    }
    if (aero.wheelLockup) {
      blisterDelta += 0.032 * aero.lockupIntensity * spec.blisteringSens * dt;
    }
    if (aero.compound === 'W' && !isRain && vRatio > 0.45) {
      blisterDelta += 0.014 * vRatio * dt;
    }
    if (blisterDelta > 0) {
      aero.blisteringLevel = clamp(aero.blisteringLevel + blisterDelta, 0, 1);
    }

    // Flat-spot e picco termico locale sui singoli pneumatici bloccati
    const refLoadN = cfg.referenceWheelLoadN ?? 3600;
    for (let i = 0; i < WHEEL_KEYS.length; i++) {
      const w = WHEEL_KEYS[i];
      if (aero.wheelLocked[w] && absSpeed > 6.0) {
        const slip = clamp(aero.wheelSlipRatio[w], 0.4, 1.1);
        const loadRatio = clamp(aero.wheelLoadN[w] / refLoadN, 0.35, 1.8);
        // Picco termico localizzato sulla singola ruota bloccata (flash superficiale fino a +35..48°C/s ad alta velocità)
        const localFlashHeat = 44.0 * slip * Math.max(0.32, vRatio) * spec.heatRate * dt;
        aero.wheelTempC[w] = clamp(aero.wheelTempC[w] + localFlashHeat, targetAmbient, 165.0);
        // Spiattellamento permanente fino al pit stop
        const flatDelta =
          (cfg.flatSpotRate ?? 0.0048) *
          slip *
          (absSpeed / 42.0) *
          (0.55 + 0.45 * loadRatio) *
          spec.wearMult *
          (difficultyProps?.tireWearMultiplier ?? 1.0) *
          dt;
        aero.wheelFlatSpot[w] = clamp(aero.wheelFlatSpot[w] + flatDelta, 0, 1);
      }
    }

    // Usura gomme scalata per mescola, superficie, difficoltà, profilo pilota e bloccaggio per-ruota
    if (aero.tireHealth > 0) {
      const surfaceRoughness =
        car.surface === 'kerb'
          ? offTrackEnabled
            ? 1.5
            : 1.05
          : car.surface === 'grass'
            ? offTrackEnabled
              ? 1.8
              : 1.15
            : 1.0;
      const wetOnDryWear = aero.compound === 'W' && !isRain ? spec.dryWearMultOnWetTire : 1.0;
      const thermalWearBoost = overheatGap > 0 ? 1.0 + clamp(overheatGap / 30.0, 0, 0.7) : 1.0;

      let wearRate =
        (cfg.tireWearRateBase * vRatio + cfg.tireWearCornerMult * cornerLoad) *
        surfaceRoughness *
        spec.wearMult *
        wetOnDryWear *
        thermalWearBoost;

      if (aero.wheelLockup) {
        wearRate += cfg.tireWearLockupMult * aero.lockupIntensity;
      }

      wearRate *= (difficultyProps?.tireWearMultiplier ?? 1.0) * (cfg.tireWearClassMult ?? 1.0);

      if (car.isBot && typeof car.driverProfile?.tyreManagement === 'number') {
        const tmScale = clamp(1.18 - car.driverProfile.tyreManagement * 0.28, 0.85, 1.08);
        wearRate *= tmScale;
      }

      const latSign = Math.abs(steerNorm) > 0.04 ? steerNorm : clamp((car.yawRate ?? 0) * 0.8, -1, 1);
      const tcRearExtra = difficultyProps?.tractionControlOff && !car.isBot ? 0.22 : 0.0;

      let wFL = 1.0 - latSign * 0.24 + brakePressure * 0.32 - throttleAmt * 0.08;
      let wFR = 1.0 + latSign * 0.24 + brakePressure * 0.32 - throttleAmt * 0.08;
      let wRL = 1.0 - latSign * 0.20 - brakePressure * 0.14 + throttleAmt * (0.28 + tcRearExtra);
      let wRR = 1.0 + latSign * 0.20 - brakePressure * 0.14 + throttleAmt * (0.28 + tcRearExtra);

      // Usura mirata direttamente sulle ruote effettivamente bloccate
      if (aero.wheelLocked.fl) wFL += 1.35 * clamp(aero.wheelSlipRatio.fl, 0.5, 1.1);
      if (aero.wheelLocked.fr) wFR += 1.35 * clamp(aero.wheelSlipRatio.fr, 0.5, 1.1);
      if (aero.wheelLocked.rl) wRL += 1.15 * clamp(aero.wheelSlipRatio.rl, 0.5, 1.1);
      if (aero.wheelLocked.rr) wRR += 1.15 * clamp(aero.wheelSlipRatio.rr, 0.5, 1.1);

      wFL = Math.max(0.35, wFL);
      wFR = Math.max(0.35, wFR);
      wRL = Math.max(0.35, wRL);
      wRR = Math.max(0.35, wRR);
      const wMean = (wFL + wFR + wRL + wRR) * 0.25;
      const baseStep = wearRate * dt;

      aero.wheelHealth.fl = clamp(aero.wheelHealth.fl - baseStep * (wFL / wMean), 0, 1);
      aero.wheelHealth.fr = clamp(aero.wheelHealth.fr - baseStep * (wFR / wMean), 0, 1);
      aero.wheelHealth.rl = clamp(aero.wheelHealth.rl - baseStep * (wRL / wMean), 0, 1);
      aero.wheelHealth.rr = clamp(aero.wheelHealth.rr - baseStep * (wRR / wMean), 0, 1);
      aero.tireHealth =
        (aero.wheelHealth.fl + aero.wheelHealth.fr + aero.wheelHealth.rl + aero.wheelHealth.rr) * 0.25;

      // Temperature differenziate per singolo pneumatico attorno alla temperatura media
      // (le ruote non bloccate convergono verso il target di carico, mentre quelle bloccate mantengono il picco flash)
      const tBiasScale = 7.5;
      const weights = { fl: wFL, fr: wFR, rl: wRL, rr: wRR };
      const tAlpha = Math.min(1, 2.2 * dt);
      for (let i = 0; i < WHEEL_KEYS.length; i++) {
        const w = WHEEL_KEYS[i];
        if (!aero.wheelLocked[w]) {
          const tgt = clamp(aero.tireTempC + (weights[w] / wMean - 1.0) * tBiasScale, targetAmbient, 148.0);
          const wheelCoolRate = car.surface === 'grass' ? Math.min(1, tAlpha * 1.45) : tAlpha;
          aero.wheelTempC[w] += (tgt - aero.wheelTempC[w]) * wheelCoolRate;
        }
      }
    }
  } else {
    // Raffreddamento lento da fermi
    aero.tireTempC = clamp(
      aero.tireTempC - (aero.tireTempC - ambientTemp) * 0.025 * dt,
      ambientTemp,
      148.0
    );
    const coolAlpha = Math.min(1, 0.5 * dt);
    aero.wheelTempC.fl += (aero.tireTempC - aero.wheelTempC.fl) * coolAlpha;
    aero.wheelTempC.fr += (aero.tireTempC - aero.wheelTempC.fr) * coolAlpha;
    aero.wheelTempC.rl += (aero.tireTempC - aero.wheelTempC.rl) * coolAlpha;
    aero.wheelTempC.rr += (aero.tireTempC - aero.wheelTempC.rr) * coolAlpha;
  }

  aero.flatSpotLevel = Math.max(
    aero.wheelFlatSpot.fl,
    aero.wheelFlatSpot.fr,
    aero.wheelFlatSpot.rl,
    aero.wheelFlatSpot.rr
  );
  const avgFlatSpot =
    (aero.wheelFlatSpot.fl + aero.wheelFlatSpot.fr + aero.wheelFlatSpot.rl + aero.wheelFlatSpot.rr) * 0.25;
  const avgThermalGrip =
    (computeWheelThermalGrip(aero.wheelTempC.fl, spec) +
      computeWheelThermalGrip(aero.wheelTempC.fr, spec) +
      computeWheelThermalGrip(aero.wheelTempC.rl, spec) +
      computeWheelThermalGrip(aero.wheelTempC.rr, spec)) *
    0.25;

  // Grip risultante: mescola × salute × termica × graining/blistering × flat-spot (contaminazione applicata in CarPhysics + frenata)
  const healthCurve =
    cfg.minTireGripFactor + (1.0 - cfg.minTireGripFactor) * Math.pow(aero.tireHealth, 0.85);
  const flatSpotPenalty = 1.0 - avgFlatSpot * (cfg.flatSpotGripPenalty ?? 0.14);

  aero.tireGripFactor = clamp(
    compoundBaseGrip * healthCurve * avgThermalGrip * grainingPenalty * blisteringPenalty * flatSpotPenalty,
    0.42,
    1.22
  );
}

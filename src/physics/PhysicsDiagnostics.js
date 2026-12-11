/**
 * Step 6a — Modulo di Diagnosi & Telemetria Fisica (SOLA LETTURA, zero modifiche alla fisica).
 * - Fornisce uno snapshot telemetrico live per il pannello debug HUD (tasto F3).
 * - Fornisce la suite deterministica a 60 Hz sui 5 scenari standard per misurare
 *   bloccaggi ruote, raggi di sterzata, frenate brevi, pioggia ed erba.
 */

import {
  ADVANCED_PHYSICS_CONFIG,
  CAR_PHYSICS_CONFIG,
  FIXED_DT,
  SURFACE_PHYSICS,
  WEATHER_CONFIG,
} from '../config/constants.js';
import { getDifficultyConfig } from '../config/difficulty.js';
import { createTrackSurface } from '../tracks/TrackSurface.js';
import { getTrackById } from '../tracks/calendar2026/index.js';
import { createInitialCarState, stepCarPhysics } from './CarPhysics.js';

const RAD_TO_DEG = 180 / Math.PI;

/**
 * Calcola uno snapshot diagnostico completo dallo stato corrente della vettura
 * replicando in sola lettura le formule di CarPhysics / AeroAndTires.
 */
export function computeCarTelemetrySnapshot(
  car,
  weatherId = 'dry',
  difficultyOrSettings = 'intermediate'
) {
  if (!car) return null;
  const cfg = CAR_PHYSICS_CONFIG;
  const adv = ADVANCED_PHYSICS_CONFIG;
  const rawWeatherProps = WEATHER_CONFIG[weatherId] || WEATHER_CONFIG.dry;
  const difficultyProps = getDifficultyConfig(difficultyOrSettings);
  const rainPhysicsEnabled = difficultyProps.rainPhysicsEnabled !== false;
  const weatherProps = rainPhysicsEnabled ? rawWeatherProps : WEATHER_CONFIG.dry;
  const surfaceProps = SURFACE_PHYSICS[car.surface] || SURFACE_PHYSICS.asphalt;
  const aero = car.aeroTire || {};

  const forwardSpeed = car.forwardSpeed ?? 0;
  const absSpeed = Math.abs(forwardSpeed);
  const speedKmh = absSpeed * 3.6;
  const vRatio = Math.max(0, Math.min(1, absSpeed / 93.5));

  const highSpeedAttenuation =
    1 / (1 + Math.pow(absSpeed / cfg.highSpeedSteerScale, cfg.highSpeedSteerExponent));
  const lockSteerFactor =
    typeof aero.frontSteerAuthorityFactor === 'number'
      ? aero.frontSteerAuthorityFactor
      : aero.wheelLockup
        ? adv.lockupUndersteerFactor
        : 1.0;
  const effectiveSteerRad = (car.steerAngle ?? 0) * highSpeedAttenuation * lockSteerFactor;

  const absYaw = Math.abs(car.yawRate ?? 0);
  const turnRadiusM = absSpeed > 1.0 && absYaw > 0.015 ? absSpeed / absYaw : null;
  const lateralG = (absYaw * absSpeed) / 9.81;

  const surfaceLockFactor =
    car.surface === 'kerb'
      ? surfaceProps.gripMultiplier * weatherProps.kerbGripMultiplier
      : surfaceProps.gripMultiplier * weatherProps.lockupThreshold;

  const fallbackResistance = difficultyProps.absAssist
    ? Infinity
    : surfaceLockFactor *
      (aero.tireGripFactor ?? 1.0) *
      (1.0 + 0.35 * vRatio) *
      (difficultyProps.lockupResistanceMultiplier ?? 1.0);

  const lockupResistance =
    typeof aero.lastLockupResistance === 'number'
      ? aero.lastLockupResistance
      : fallbackResistance;

  const brakeHoldTime = aero.brakeHoldTime ?? 0;
  const brakePressure = Math.max(0, Math.min(1, car.brakeInput ?? 0));
  const steerLoad = 1.0 + Math.abs((car.steerAngle ?? 0) / 0.48) * adv.lockupSteerSensitivity;
  const fallbackDemand =
    brakePressure > 0.05 && forwardSpeed > 6.0
      ? (brakePressure * 0.82 + Math.min(0.30, brakeHoldTime * 0.35) * brakePressure) * steerLoad
      : 0;
  const brakeDemand =
    typeof aero.lastBrakeDemand === 'number' ? aero.lastBrakeDemand : fallbackDemand;

  return {
    speedKmh,
    forwardSpeed,
    lateralSpeed: car.lateralSpeed ?? 0,
    throttleInput: car.throttleInput ?? 0,
    brakeInput: car.brakeInput ?? 0,
    steerInput: car.steerInput ?? 0,
    steerAngleDeg: (car.steerAngle ?? 0) * RAD_TO_DEG,
    effectiveSteerDeg: effectiveSteerRad * RAD_TO_DEG,
    highSpeedAttenuation,
    yawRateRadS: car.yawRate ?? 0,
    turnRadiusM,
    lateralG,
    brakeHoldTime,
    brakeDemand,
    lockupResistance,
    lockupMargin: Number.isFinite(lockupResistance) ? lockupResistance - brakeDemand : Infinity,
    wheelLockup: Boolean(aero.wheelLockup),
    lockupIntensity: aero.lockupIntensity ?? 0,
    frontLockCount: aero.frontLockCount ?? 0,
    rearLockCount: aero.rearLockCount ?? 0,
    lockedBrakeFrictionRatio: aero.lockedBrakeFrictionRatio ?? 1.0,
    frontSteerAuthorityFactor: aero.frontSteerAuthorityFactor ?? lockSteerFactor,
    wheelLocked: aero.wheelLocked
      ? {
          fl: Boolean(aero.wheelLocked.fl),
          fr: Boolean(aero.wheelLocked.fr),
          rl: Boolean(aero.wheelLocked.rl),
          rr: Boolean(aero.wheelLocked.rr),
        }
      : { fl: false, fr: false, rl: false, rr: false },
    wheelSlipRatio: aero.wheelSlipRatio
      ? {
          fl: Number((aero.wheelSlipRatio.fl ?? 0).toFixed(3)),
          fr: Number((aero.wheelSlipRatio.fr ?? 0).toFixed(3)),
          rl: Number((aero.wheelSlipRatio.rl ?? 0).toFixed(3)),
          rr: Number((aero.wheelSlipRatio.rr ?? 0).toFixed(3)),
        }
      : { fl: 0, fr: 0, rl: 0, rr: 0 },
    wheelLoadN: aero.wheelLoadN
      ? {
          fl: Math.round(aero.wheelLoadN.fl ?? 0),
          fr: Math.round(aero.wheelLoadN.fr ?? 0),
          rl: Math.round(aero.wheelLoadN.rl ?? 0),
          rr: Math.round(aero.wheelLoadN.rr ?? 0),
        }
      : { fl: 0, fr: 0, rl: 0, rr: 0 },
    wheelContamination: aero.wheelContamination
      ? {
          fl: Number((aero.wheelContamination.fl ?? 0).toFixed(3)),
          fr: Number((aero.wheelContamination.fr ?? 0).toFixed(3)),
          rl: Number((aero.wheelContamination.rl ?? 0).toFixed(3)),
          rr: Number((aero.wheelContamination.rr ?? 0).toFixed(3)),
        }
      : { fl: 0, fr: 0, rl: 0, rr: 0 },
    wheelFlatSpot: aero.wheelFlatSpot
      ? {
          fl: Number((aero.wheelFlatSpot.fl ?? 0).toFixed(4)),
          fr: Number((aero.wheelFlatSpot.fr ?? 0).toFixed(4)),
          rl: Number((aero.wheelFlatSpot.rl ?? 0).toFixed(4)),
          rr: Number((aero.wheelFlatSpot.rr ?? 0).toFixed(4)),
        }
      : { fl: 0, fr: 0, rl: 0, rr: 0 },
    wheelTempC: aero.wheelTempC
      ? {
          fl: Number((aero.wheelTempC.fl ?? aero.tireTempC ?? 76).toFixed(1)),
          fr: Number((aero.wheelTempC.fr ?? aero.tireTempC ?? 76).toFixed(1)),
          rl: Number((aero.wheelTempC.rl ?? aero.tireTempC ?? 76).toFixed(1)),
          rr: Number((aero.wheelTempC.rr ?? aero.tireTempC ?? 76).toFixed(1)),
        }
      : { fl: 76, fr: 76, rl: 76, rr: 76 },
    contaminationLevel: Number((aero.contaminationLevel ?? 0).toFixed(3)),
    contaminationGripFactor: Number((aero.contaminationGripFactor ?? 1).toFixed(3)),
    effectiveGripFactor: Number((car.effectiveGripFactor ?? 1).toFixed(3)),
    wheelSpinSlip: Number((car.wheelSpinSlip ?? 0).toFixed(3)),
    flatSpotLevel: Number((aero.flatSpotLevel ?? 0).toFixed(4)),
    highSpeedBraking: Boolean(aero.highSpeedBraking),
    tireHealthPct: Math.round((aero.tireHealth ?? 1) * 1000) / 10,
    compound: aero.compound || 'M',
    tireTempC: Math.round(aero.tireTempC ?? 95),
    grainingPct: Math.round((aero.grainingLevel ?? 0) * 100),
    blisteringPct: Math.round((aero.blisteringLevel ?? 0) * 100),
    downforceKg: aero.downforceKg ?? 0,
    surface: car.surface || 'asphalt',
    weatherId,
    difficultyId: typeof difficultyOrSettings === 'string' ? difficultyOrSettings : difficultyProps.id,
  };
}

function makeTestCar(initialSpeedMs = 0, surface = 'asphalt') {
  const car = createInitialCarState('diag_car', { x: 0, y: 0, z: 0, heading: 0 }, {
    teamId: 'ferrari',
  });
  car.vx = 0;
  car.vz = initialSpeedMs;
  car.forwardSpeed = initialSpeedMs;
  car.speed = initialSpeedMs;
  car.surface = surface;
  if (initialSpeedMs > 1) {
    car.gear = 6;
    car.gearLabel = '6';
    car.rpm = 11500;
  }
  return car;
}

/**
 * Crea una TrackSurface reale (Monza) per testare la superficie 'grass' con queryTrackSurface reale.
 */
function makeRealTrackSurfaceForGrass() {
  return createTrackSurface(getTrackById('monza'));
}

function runScenario1StandingStart() {
  const car = makeTestCar(0);
  let t100 = null;
  let t200 = null;
  let t250 = null;
  let gearAt250 = null;
  const maxSteps = Math.round(12 / FIXED_DT);

  for (let s = 1; s <= maxSteps; s++) {
    stepCarPhysics(car, { forward: true, backward: false, left: false, right: false }, FIXED_DT, null, 'dry', 'realistic');
    const kmh = car.forwardSpeed * 3.6;
    const t = s * FIXED_DT;
    if (t100 === null && kmh >= 100) t100 = t;
    if (t200 === null && kmh >= 200) t200 = t;
    if (t250 === null && kmh >= 250) {
      t250 = t;
      gearAt250 = car.gear;
    }
  }

  return {
    t0_100s: t100 !== null ? Number(t100.toFixed(2)) : null,
    t0_200s: t200 !== null ? Number(t200.toFixed(2)) : null,
    t0_250s: t250 !== null ? Number(t250.toFixed(2)) : null,
    gearAt250,
    speedAt12sKmh: Number((car.forwardSpeed * 3.6).toFixed(1)),
  };
}

function runScenario2FullBraking(startKmh = 300, weatherId = 'dry') {
  const results = {};
  for (const diff of ['beginner', 'intermediate', 'realistic']) {
    const startMs = startKmh / 3.6;
    const car = makeTestCar(startMs);
    let elapsed = 0;
    let lockupOnsetMs = null;
    let lockupTicks = 0;
    let totalTicks = 0;
    let peakDecelG = 0;
    let maxDemand = 0;
    let minResistance = Infinity;

    for (let s = 1; s <= 600; s++) {
      const prevV = car.forwardSpeed;
      stepCarPhysics(car, { forward: false, backward: true, left: false, right: false }, FIXED_DT, null, weatherId, diff);
      elapsed = s * FIXED_DT;
      totalTicks++;

      const decelG = (prevV - car.forwardSpeed) / FIXED_DT / 9.81;
      if (decelG > peakDecelG) peakDecelG = decelG;

      const snap = computeCarTelemetrySnapshot(car, weatherId, diff);
      if (snap.brakeDemand > maxDemand) maxDemand = snap.brakeDemand;
      if (snap.lockupResistance < minResistance) minResistance = snap.lockupResistance;

      if (car.aeroTire.wheelLockup) {
        lockupTicks++;
        if (lockupOnsetMs === null) lockupOnsetMs = Math.round(elapsed * 1000);
      }
      if (car.forwardSpeed <= 0.3) break;
    }

    const avgDecelG = startMs / Math.max(0.01, elapsed) / 9.81;
    results[diff] = {
      startKmh,
      weatherId,
      stopDistM: Number(car.z.toFixed(1)),
      stopTimeS: Number(elapsed.toFixed(2)),
      lockupOnsetMs,
      lockupPct: Number(((lockupTicks / Math.max(1, totalTicks)) * 100).toFixed(1)),
      avgDecelG: Number(avgDecelG.toFixed(2)),
      peakDecelG: Number(peakDecelG.toFixed(2)),
      tireWearLostPct: Number(((1 - car.aeroTire.tireHealth) * 100).toFixed(2)),
      maxBrakeDemand: Number(maxDemand.toFixed(2)),
      minLockupRes: Number.isFinite(minResistance) ? Number(minResistance.toFixed(2)) : null,
    };
  }
  return results;
}

function runScenario3ShortBraking() {
  const cases = [];
  const startKmh = 240;
  for (const diff of ['intermediate', 'realistic']) {
    for (const durationMs of [200, 400]) {
      for (const withSteer of [false, true]) {
        const car = makeTestCar(startKmh / 3.6);
        const steps = Math.round((durationMs / 1000) / FIXED_DT);
        let lockupOnsetMs = null;
        let lockupTicks = 0;
        let peakDemand = 0;
        let minRes = Infinity;

        for (let s = 1; s <= steps; s++) {
          stepCarPhysics(
            car,
            { forward: false, backward: true, left: withSteer, right: false },
            FIXED_DT,
            null,
            'dry',
            diff
          );
          const snap = computeCarTelemetrySnapshot(car, 'dry', diff);
          if (snap.brakeDemand > peakDemand) peakDemand = snap.brakeDemand;
          if (snap.lockupResistance < minRes) minRes = snap.lockupResistance;
          if (car.aeroTire.wheelLockup) {
            lockupTicks++;
            if (lockupOnsetMs === null) lockupOnsetMs = Math.round(s * FIXED_DT * 1000);
          }
        }

        cases.push({
          difficulty: diff,
          durationMs,
          steering: withSteer ? 'Sterzata (A+S)' : 'Dritta (solo S)',
          endKmh: Number((car.forwardSpeed * 3.6).toFixed(1)),
          deltaKmh: Number((startKmh - car.forwardSpeed * 3.6).toFixed(1)),
          lockedUp: lockupOnsetMs !== null,
          lockupOnsetMs,
          lockupPct: Number(((lockupTicks / steps) * 100).toFixed(1)),
          peakDemand: Number(peakDemand.toFixed(2)),
          minRes: Number(minRes.toFixed(2)),
        });
      }
    }
  }
  return cases;
}

function runScenario4CorneringRadii(weatherId = 'dry') {
  const speedsKmh = [60, 100, 150, 200, 230, 260];
  const rows = [];

  for (const kmh of speedsKmh) {
    const vMs = kmh / 3.6;
    const car = makeTestCar(vMs);
    // Stabilizza lo sterzo tenendo velocità costante per 0.8s (48 tick)
    for (let s = 0; s < 48; s++) {
      // Mantiene la velocità tangenziale di prova per misurare il raggio stazionario a quella velocità
      const fwdX = Math.sin(car.heading);
      const fwdZ = Math.cos(car.heading);
      car.vx = fwdX * vMs;
      car.vz = fwdZ * vMs;
      car.forwardSpeed = vMs;
      stepCarPhysics(
        car,
        { forward: false, backward: false, left: true, right: false },
        FIXED_DT,
        null,
        weatherId,
        'realistic'
      );
    }
    const snap = computeCarTelemetrySnapshot(car, weatherId, 'realistic');
    rows.push({
      speedKmh: kmh,
      rawSteerDeg: Number(snap.steerAngleDeg.toFixed(1)),
      attenuation: Number(snap.highSpeedAttenuation.toFixed(3)),
      effectiveSteerDeg: Number(snap.effectiveSteerDeg.toFixed(2)),
      yawRateRadS: Number(snap.yawRateRadS.toFixed(3)),
      lateralG: Number(snap.lateralG.toFixed(2)),
      turnRadiusM: snap.turnRadiusM !== null ? Number(snap.turnRadiusM.toFixed(1)) : null,
      lateralSlipMs: Number(Math.abs(snap.lateralSpeed).toFixed(2)),
    });
  }
  return rows;
}

function runScenario5RainAndGrass() {
  const rainBraking250 = runScenario2FullBraking(250, 'rain');
  const dryBraking250 = runScenario2FullBraking(250, 'dry');
  const rainCorner150 = runScenario4CorneringRadii('rain').find((r) => r.speedKmh === 150);
  const dryCorner150 = runScenario4CorneringRadii('dry').find((r) => r.speedKmh === 150);

  const grassSurface = makeRealTrackSurfaceForGrass();
  const grassByDiff = {};
  for (const diff of ['beginner', 'intermediate', 'realistic']) {
    const car = makeTestCar(180 / 3.6, 'grass');
    car.x = 50000;
    car.z = 50000;
    let lockTicks = 0;
    const steps = 90; // 1.5s
    for (let s = 1; s <= steps; s++) {
      stepCarPhysics(
        car,
        { forward: false, backward: true, left: true, right: false },
        FIXED_DT,
        grassSurface,
        'dry',
        diff
      );
      if (car.aeroTire.wheelLockup) lockTicks++;
    }
    grassByDiff[diff] = {
      startKmh: 180,
      endKmhAfter1_5s: Number((car.forwardSpeed * 3.6).toFixed(1)),
      headingChangeDeg: Number((car.heading * RAD_TO_DEG).toFixed(1)),
      lockupPct: Number(((lockTicks / steps) * 100).toFixed(1)),
      finalSurface: car.surface,
    };
  }

  return {
    dryBraking250,
    rainBraking250,
    corner150DryVsRain: { dry: dryCorner150, rain: rainCorner150 },
    grass180BrakeSteer: grassByDiff,
  };
}

/**
 * Scenario 6 — Grass-to-Asphalt Contamination & Gradual Grip Recovery:
 * Simula una scivolata/spin sull'erba seguita dal rientro su asfalto a gas aperto.
 * Verifica che:
 *  - la contaminazione e il raffreddamento battistrada accumulino sull'erba;
 *  - subito dopo il rientro su asfalto il grip resti ridotto (nessuno snap istantaneo al 100%);
 *  - lo slittamento laterale non venga azzerato istantaneamente;
 *  - il grip recuperi progressivamente poco dopo il rientro (~0.6-1.5s / ~25-65m).
 */
function runScenario6GrassToAsphaltRecovery() {
  const grassSurface = makeRealTrackSurfaceForGrass();
  const car = makeTestCar(145 / 3.6, 'grass');
  car.x = 50000;
  car.z = 50000;
  car.aeroTire.tireTempC = 92.0;
  car.aeroTire.wheelTempC = { fl: 92, fr: 92, rl: 92, rr: 92 };
  const initialTempC = car.aeroTire.tireTempC;

  // Fase 1: 1.4s di scivolata/spin sull'erba con gas e sterzo
  const grassSteps = Math.round(1.4 / FIXED_DT);
  for (let s = 1; s <= grassSteps; s++) {
    stepCarPhysics(
      car,
      { forward: true, backward: false, left: true, right: false },
      FIXED_DT,
      grassSurface,
      'dry',
      'realistic'
    );
  }

  const tempAfterGrassC = car.aeroTire.tireTempC;
  const contamAtReentry = car.aeroTire.contaminationLevel;
  // Impostiamo la vettura al rientro sull'asfalto mantenendo la sua contaminazione e uno slide residuo
  const reentrySpeedMs = Math.max(38.0, Math.hypot(car.vx, car.vz)); // ~137+ km/h
  car.heading = 0;
  car.vx = 6.5; // scivolamento laterale residuo al rientro (~9.7° slip)
  car.vz = reentrySpeedMs;
  car.forwardSpeed = reentrySpeedMs;
  car.lateralSpeed = 6.5;
  car.yawRate = 0.28;
  car.surface = 'asphalt';
  const reentryX = car.x;
  const reentryZ = car.z;

  let gripAt0_1s = null;
  let gripAt0_5s = null;
  let gripAt1_5s = null;
  let gripAt2_5s = null;
  let gripAt3_5s = null;
  let latSlipAt0_15s = null;
  let contamAt0_5s = null;
  let contamAt2_5s = null;
  let contamAt3_5s = null;
  let recoveryTimeTo90PctS = null;
  let recoveryDistTo90PctM = null;
  let fullCleanTimeS = null;
  let fullCleanDistM = null;
  let rolledDistM = 0;

  const asphaltSteps = Math.round(4.5 / FIXED_DT);
  for (let s = 1; s <= asphaltSteps; s++) {
    const prevX = car.x;
    const prevZ = car.z;
    // Rientro su asfalto (trackSurface = null => asfalto pulito) con gas progressivo e controsterzo leggero
    const t = s * FIXED_DT;
    stepCarPhysics(
      car,
      { forward: true, backward: false, left: false, right: false, analogThrottle: 0.72, analogSteer: 0 },
      FIXED_DT,
      null,
      'dry',
      'realistic'
    );
    rolledDistM += Math.hypot(car.x - prevX, car.z - prevZ);
    const snap = computeCarTelemetrySnapshot(car, 'dry', 'realistic');
    const effGrip = snap.contaminationGripFactor * car.smoothedSurfaceGrip;

    if (gripAt0_1s === null && t >= 0.10) gripAt0_1s = effGrip;
    if (latSlipAt0_15s === null && t >= 0.15) latSlipAt0_15s = Math.abs(car.lateralSpeed);
    if (gripAt0_5s === null && t >= 0.50) {
      gripAt0_5s = effGrip;
      contamAt0_5s = snap.contaminationLevel;
    }
    if (gripAt1_5s === null && t >= 1.50) gripAt1_5s = effGrip;
    if (gripAt2_5s === null && t >= 2.50) {
      gripAt2_5s = effGrip;
      contamAt2_5s = snap.contaminationLevel;
    }
    if (gripAt3_5s === null && t >= 3.50) {
      gripAt3_5s = effGrip;
      contamAt3_5s = snap.contaminationLevel;
    }
    if (recoveryTimeTo90PctS === null && effGrip >= 0.90) {
      recoveryTimeTo90PctS = t;
      recoveryDistTo90PctM = rolledDistM;
    }
    if (fullCleanTimeS === null && snap.contaminationLevel <= 0.05) {
      fullCleanTimeS = t;
      fullCleanDistM = rolledDistM;
    }
  }

  const assertions = {
    accumulatedContaminationOnGrass: contamAtReentry >= 0.45,
    treadCooledOnGrass: tempAfterGrassC < initialTempC - 1.5,
    gripReducedImmediatelyOnReentry: gripAt0_1s !== null && gripAt0_1s < 0.75,
    noInstantSnapGlue: latSlipAt0_15s !== null && latSlipAt0_15s > 0.65,
    gradualRecoveryMonotonic:
      gripAt0_1s !== null &&
      gripAt0_5s !== null &&
      gripAt1_5s !== null &&
      gripAt2_5s !== null &&
      gripAt0_5s > gripAt0_1s + 0.08 &&
      gripAt1_5s > gripAt0_5s + 0.08 &&
      gripAt2_5s > gripAt1_5s + 0.05,
    recoveryWindowRealistic:
      recoveryTimeTo90PctS !== null &&
      recoveryTimeTo90PctS >= 1.2 &&
      recoveryTimeTo90PctS <= 2.9 &&
      fullCleanTimeS !== null &&
      fullCleanTimeS >= 1.5 &&
      fullCleanTimeS <= 3.5 &&
      recoveryDistTo90PctM >= 55 &&
      recoveryDistTo90PctM <= 135,
  };
  const passed = Object.values(assertions).every(Boolean);

  return {
    passed,
    assertions,
    contamAtReentry: Number(contamAtReentry.toFixed(3)),
    tempDropOnGrassC: Number((initialTempC - tempAfterGrassC).toFixed(1)),
    gripAt0_1s: Number((gripAt0_1s ?? 0).toFixed(3)),
    gripAt0_5s: Number((gripAt0_5s ?? 0).toFixed(3)),
    gripAt1_5s: Number((gripAt1_5s ?? 0).toFixed(3)),
    gripAt2_5s: Number((gripAt2_5s ?? 0).toFixed(3)),
    gripAt3_5s: Number((gripAt3_5s ?? 0).toFixed(3)),
    contamAt0_5s: Number((contamAt0_5s ?? 0).toFixed(3)),
    contamAt2_5s: Number((contamAt2_5s ?? 0).toFixed(3)),
    contamAt3_5s: Number((contamAt3_5s ?? 0).toFixed(3)),
    latSlipAt0_15sMs: Number((latSlipAt0_15s ?? 0).toFixed(2)),
    recoveryTimeTo90PctS: recoveryTimeTo90PctS !== null ? Number(recoveryTimeTo90PctS.toFixed(2)) : null,
    recoveryDistTo90PctM: recoveryDistTo90PctM !== null ? Number(recoveryDistTo90PctM.toFixed(1)) : null,
    fullCleanTimeS: fullCleanTimeS !== null ? Number(fullCleanTimeS.toFixed(2)) : null,
    fullCleanDistM: fullCleanDistM !== null ? Number(fullCleanDistM.toFixed(1)) : null,
    reentryDeltaM: Number(Math.hypot(car.x - reentryX, car.z - reentryZ).toFixed(1)),
  };
}

/**
 * Scenario 7 — Asymmetric Turn-In Lockup, Understeer, Stopping Distance & Unlock Hysteresis:
 * Parte A: frenata in inserimento a sinistra da 220 km/h (realistic vs ABS):
 *  - verifica che l'anteriore interna (FL) sia scaricata e blocchi PRIMA dell'esterna (FR);
 *  - verifica sottosterzo reale (minore cambio heading & minore frontSteerAuthorityFactor vs ABS);
 *  - verifica aumento locale temperatura FL e accumulo flat-spot su FL.
 * Parte B: isteresi di sblocco in frenata dritta da 240 km/h:
 *  - porta al bloccaggio le anteriori a freno 100%;
 *  - riduce lievemente il freno (~78%) -> il bloccaggio PERSISTE;
 *  - modula realmente il freno (~28%) -> le ruote si SBLOCCANO e tornano a girare.
 * Parte C: confronta distanza d'arresto 300->0 bloccato vs ABS (mu_slide < mu_peak).
 */
function runScenario7LockupAsymmetricAndHysteresis() {
  // Parte A: inserimento a sinistra da 220 km/h
  const startMs = 220 / 3.6;
  const carReal = makeTestCar(startMs);
  const carAbs = makeTestCar(startMs);

  let flLockMs = null;
  let frLockMs = null;
  let flLoadAtLockN = null;
  let frLoadAtLockN = null;
  let minSteerAuthReal = 1.0;

  const turnInSteps = Math.round(0.95 / FIXED_DT);
  for (let s = 1; s <= turnInSteps; s++) {
    const inp = {
      forward: false,
      backward: true,
      left: true,
      right: false,
      analogBrake: 0.92,
      analogSteer: 0.65,
    };
    stepCarPhysics(carReal, inp, FIXED_DT, null, 'dry', 'realistic');
    stepCarPhysics(carAbs, inp, FIXED_DT, null, 'dry', 'beginner');

    const tMs = Math.round(s * FIXED_DT * 1000);
    if (flLockMs === null && carReal.aeroTire.wheelLocked.fl) {
      flLockMs = tMs;
      flLoadAtLockN = Math.round(carReal.aeroTire.wheelLoadN.fl);
      frLoadAtLockN = Math.round(carReal.aeroTire.wheelLoadN.fr);
    }
    if (frLockMs === null && carReal.aeroTire.wheelLocked.fr) {
      frLockMs = tMs;
    }
    if (carReal.aeroTire.frontSteerAuthorityFactor < minSteerAuthReal) {
      minSteerAuthReal = carReal.aeroTire.frontSteerAuthorityFactor;
    }
  }

  const headingRealDeg = carReal.heading * RAD_TO_DEG;
  const headingAbsDeg = carAbs.heading * RAD_TO_DEG;
  const flTempC = carReal.aeroTire.wheelTempC.fl;
  const frTempC = carReal.aeroTire.wheelTempC.fr;
  const flFlatSpot = carReal.aeroTire.wheelFlatSpot.fl;

  // Parte B: isteresi di sblocco in frenata dritta da 240 km/h
  const carHyst = makeTestCar(240 / 3.6);
  let lockedPhaseReached = false;
  let ticksToLock = 0;
  for (let s = 1; s <= 120; s++) {
    stepCarPhysics(
      carHyst,
      { forward: false, backward: true, left: false, right: false, analogBrake: 1.0, analogSteer: 0 },
      FIXED_DT,
      null,
      'dry',
      'realistic'
    );
    if (carHyst.aeroTire.wheelLocked.fl && carHyst.aeroTire.wheelLocked.fr) {
      lockedPhaseReached = true;
      ticksToLock = s;
      // Mantieni 10 tick in pieno bloccaggio
      for (let k = 0; k < 10; k++) {
        stepCarPhysics(
          carHyst,
          { forward: false, backward: true, left: false, right: false, analogBrake: 1.0, analogSteer: 0 },
          FIXED_DT,
          null,
          'dry',
          'realistic'
        );
      }
      break;
    }
  }

  // Fase B1: allenta solo leggermente il freno (0.76) per 0.30s -> il bloccaggio DEVE persistere
  let persistedAtSlightEase = lockedPhaseReached;
  const slightEaseSteps = Math.round(0.30 / FIXED_DT);
  for (let s = 1; s <= slightEaseSteps; s++) {
    stepCarPhysics(
      carHyst,
      { forward: false, backward: true, left: false, right: false, analogBrake: 0.76, analogSteer: 0 },
      FIXED_DT,
      null,
      'dry',
      'realistic'
    );
    if (!(carHyst.aeroTire.wheelLocked.fl || carHyst.aeroTire.wheelLocked.fr)) {
      persistedAtSlightEase = false;
    }
  }
  const slipAfterSlightEase = Math.max(carHyst.aeroTire.wheelSlipRatio.fl, carHyst.aeroTire.wheelSlipRatio.fr);

  // Fase B2: modula realmente il freno (0.28) per 0.40s -> le ruote DEVONO sbloccarsi
  let unlockedAfterModulation = false;
  let unlockDelayMs = null;
  const modSteps = Math.round(0.40 / FIXED_DT);
  for (let s = 1; s <= modSteps; s++) {
    stepCarPhysics(
      carHyst,
      { forward: false, backward: true, left: false, right: false, analogBrake: 0.28, analogSteer: 0 },
      FIXED_DT,
      null,
      'dry',
      'realistic'
    );
    if (!carHyst.aeroTire.wheelLocked.fl && !carHyst.aeroTire.wheelLocked.fr) {
      unlockedAfterModulation = true;
      if (unlockDelayMs === null) unlockDelayMs = Math.round(s * FIXED_DT * 1000);
    }
  }
  const slipAfterModulation = Math.max(carHyst.aeroTire.wheelSlipRatio.fl, carHyst.aeroTire.wheelSlipRatio.fr);

  // Parte C: confronto distanza d'arresto 300->0 bloccato vs ABS
  const brake300 = runScenario2FullBraking(300, 'dry');
  const stopDistLockedM = brake300.realistic.stopDistM;
  const stopDistAbsM = brake300.beginner.stopDistM;

  // Parte D: bloccaggio posteriore (bias arretrato 43% F / 57% R in staccata con leggero sterzo) -> sovrasterzo / instabilità
  const carRearLock = makeTestCar(200 / 3.6);
  const carRearAbs = makeTestCar(200 / 3.6);
  carRearLock.brakeBiasFront = 0.43;
  carRearAbs.brakeBiasFront = 0.43;
  let rearLockOccurred = false;
  let maxRearYawReal = 0;
  let maxRearYawAbs = 0;
  const rearSteps = Math.round(0.85 / FIXED_DT);
  for (let s = 1; s <= rearSteps; s++) {
    const rInp = {
      forward: false,
      backward: true,
      left: true,
      right: false,
      analogBrake: 0.96,
      analogSteer: 0.25,
    };
    stepCarPhysics(carRearLock, rInp, FIXED_DT, null, 'dry', 'realistic');
    stepCarPhysics(carRearAbs, rInp, FIXED_DT, null, 'dry', 'beginner');
    if (carRearLock.aeroTire.wheelLocked.rl || carRearLock.aeroTire.wheelLocked.rr) {
      rearLockOccurred = true;
    }
    if (carRearLock.yawRate > maxRearYawReal) maxRearYawReal = carRearLock.yawRate;
    if (carRearAbs.yawRate > maxRearYawAbs) maxRearYawAbs = carRearAbs.yawRate;
  }

  const assertions = {
    insideFrontUnloadedOnTurnIn:
      flLoadAtLockN !== null && frLoadAtLockN !== null && flLoadAtLockN < frLoadAtLockN * 0.65,
    insideFrontLockedFirst:
      flLockMs !== null && (frLockMs === null || flLockMs < frLockMs),
    understeerUnderFrontLockup:
      headingRealDeg < headingAbsDeg - 3.0 && minSteerAuthReal < 0.72,
    localTempSpikeAndFlatSpotOnLockedWheel:
      flTempC > frTempC + 3.0 && flFlatSpot > 0.001,
    longerStoppingDistanceWhenLocked:
      stopDistLockedM > stopDistAbsM + 6.0,
    lockupPersistsOnSlightEase:
      lockedPhaseReached && persistedAtSlightEase && slipAfterSlightEase >= 0.70,
    unlocksOnRealModulation:
      unlockedAfterModulation && slipAfterModulation < 0.30,
    rearLockupInducesOversteer:
      rearLockOccurred && maxRearYawReal > maxRearYawAbs + 0.15,
  };
  const passed = Object.values(assertions).every(Boolean);

  return {
    passed,
    assertions,
    turnInLeft220: {
      flLockMs,
      frLockMs,
      flLoadAtLockN,
      frLoadAtLockN,
      headingRealDeg: Number(headingRealDeg.toFixed(1)),
      headingAbsDeg: Number(headingAbsDeg.toFixed(1)),
      minSteerAuthorityReal: Number(minSteerAuthReal.toFixed(3)),
      flTempC: Number(flTempC.toFixed(1)),
      frTempC: Number(frTempC.toFixed(1)),
      flFlatSpot: Number(flFlatSpot.toFixed(4)),
    },
    hysteresis240: {
      lockedPhaseReached,
      lockOnsetMs: Math.round(ticksToLock * FIXED_DT * 1000),
      persistedAtSlightEase,
      slipAfterSlightEase: Number(slipAfterSlightEase.toFixed(3)),
      unlockedAfterModulation,
      unlockDelayMs,
      slipAfterModulation: Number(slipAfterModulation.toFixed(3)),
    },
    stoppingDist300: {
      absM: stopDistAbsM,
      lockedRealisticM: stopDistLockedM,
      extraDistPct: Number((((stopDistLockedM - stopDistAbsM) / Math.max(1, stopDistAbsM)) * 100).toFixed(1)),
    },
    rearLockOversteer200: {
      rearLockOccurred,
      maxRearYawReal: Number(maxRearYawReal.toFixed(3)),
      maxRearYawAbs: Number(maxRearYawAbs.toFixed(3)),
    },
  };
}

/**
 * Esegue tutti e 7 gli scenari diagnostici e restituisce il report strutturato.
 */
export function runPhysicsDiagnosticSuite() {
  return {
    tickRateHz: Math.round(1 / FIXED_DT),
    scenario1_standingStart: runScenario1StandingStart(),
    scenario2_fullBraking300: runScenario2FullBraking(300, 'dry'),
    scenario3_shortBraking240: runScenario3ShortBraking(),
    scenario4_corneringDry: runScenario4CorneringRadii('dry'),
    scenario5_rainAndGrass: runScenario5RainAndGrass(),
    scenario6_grassToAsphaltRecovery: runScenario6GrassToAsphaltRecovery(),
    scenario7_lockupAsymmetricAndHysteresis: runScenario7LockupAsymmetricAndHysteresis(),
  };
}

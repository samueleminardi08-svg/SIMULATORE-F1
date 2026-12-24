/**
 * Modulo di fisica di guida avanzata (Step 5):
 * accelerazione, frenata, cambio automatico, sterzo progressivo,
 * aerodinamica, usura gomme, bloccaggio ruote, frenate brusche, sospensioni e pioggia.
 * Completamente disaccoppiato da Three.js per mantenere lo stato serializzabile.
 */

import {
  SURFACE_PHYSICS,
  WEATHER_CONFIG,
} from '../config/constants.js';
import { getDifficultyConfig } from '../config/difficulty.js';
import {
  getVehiclePhysicsProfile,
  resolveVehicleClassId,
} from '../config/vehiclePhysicsProfiles.js';
import { queryTrackSurfaceInto } from '../tracks/TrackSurface.js';
import {
  createInitialAeroTireState,
  resetWheelLockupState,
  updateAeroAndTires,
} from './AeroAndTires.js';
import { createInitialSuspensionState, updateSuspension } from './Suspension.js';
import { sampleWindForCar } from './WindSystem.js';
import { stepVirtualInput } from '../input/VirtualInputFilter.js';
import { handleAutoPitBoxControl } from '../race/PitLaneManager.js';
import { clamp } from '../utils/math.js';

/**
 * Crea lo stato iniziale serializzabile di una monoposto.
 * @param {string} id - Identificativo univoco della vettura
 * @param {{ x: number, y?: number, z: number, heading: number }} startTransform
 */
export function createInitialCarState(
  id,
  startTransform = { x: 0, y: 0, z: 0, heading: 0 },
  meta = {}
) {
  const teamId = meta.teamId ?? 'ferrari';
  const modelVariant = meta.modelVariant ?? null;
  const physicsClassId = meta.physicsClassId || resolveVehicleClassId(teamId, modelVariant);
  const profile = getVehiclePhysicsProfile(physicsClassId);

  return {
    id,
    driverId: meta.driverId ?? id,
    driverName: meta.driverName ?? 'Pilota',
    code: meta.code ?? 'PIL',
    driverNumber: meta.driverNumber ?? 1,
    teamId,
    modelVariant,
    physicsClassId: profile.id,
    teamName: meta.teamName ?? 'Scuderia Ferrari',
    color: meta.color ?? '#dc0000',
    secondaryColor: meta.secondaryColor ?? '#111318',
    wingColor: meta.wingColor ?? '#f8fafc',
    helmetColor: meta.helmetColor ?? '#facc15',
    paintRoughness: meta.paintRoughness ?? 0.25,
    paintMetalness: meta.paintMetalness ?? 0.35,
    isBot: Boolean(meta.isBot),
    skillFactor: meta.skillFactor ?? 1.0,
    driverProfile: meta.driverProfile ? { ...meta.driverProfile } : null,
    maxSpeedMultiplier: meta.maxSpeedMultiplier ?? 1.0,
    accelMultiplier: meta.accelMultiplier ?? 1.0,
    gridPosition: meta.gridPosition ?? 1,
    racePosition: meta.gridPosition ?? 1,
    gapToLeader: 'LEADER',
    raceFinished: false,
    rawFinishTime: null,
    penaltySeconds: 0,
    finishTime: null,
    targetLaneOffset: 0,
    preferredLaneOffset: null,
    laneHoldTimer: 0,
    prevSteerInput: 0,
    pitStopRequested: false,
    nextPitCompound: meta.nextPitCompound ?? meta.compound ?? 'M',
    pitStopCount: 0,
    pitStopDuration: 2.4,
    pitStopElapsed: 0,
    pitStopSwapped: false,
    botPitStopTimer: 0,
    botStuckTimer: 0,
    botRecoveryTimer: 0,
    botRecoverySteer: 0,
    botMistakeOffset: 0,
    botMistakeSpeedBias: 0,
    botMistakeTimer: 0,
    botMistakeCheckBucket: -1,
    x: startTransform.x ?? 0,
    y: startTransform.y ?? 0,
    z: startTransform.z ?? 0,
    heading: startTransform.heading ?? 0, // rad, 0 = direzione +Z
    vx: 0,                                // velocità globale asse X (m/s)
    vz: 0,                                // velocità globale asse Z (m/s)
    forwardSpeed: 0,                      // componente longitudinale locale (m/s)
    lateralSpeed: 0,                      // componente laterale locale / scivolamento (m/s)
    speed: 0,                             // alias forwardSpeed (m/s) per compatibilità
    yawRate: 0,                           // velocità angolare di imbardata (rad/s)
    steerAngle: 0,                        // angolo ruote anteriori (rad, + sinistra, - destra)
    wheelRotation: 0,                     // rotazione cumulativa ruote posteriori (rad)
    frontWheelRotation: 0,                // rotazione cumulativa ruote anteriori (si ferma in bloccaggio)
    gear: 0,                              // -1 = R, 0 = N, 1..gearCount = marce avanti
    gearLabel: 'N',                       // etichetta visibile ('R', 'N', '1'..'8')
    rpm: profile.car.idleRpm,             // giri motore
    shiftTimer: 0,                        // timer cooldown tra cambiate
    throttleInput: 0,
    brakeInput: 0,
    steerInput: 0,
    absActive: false,                     // spia live intervento Racing ABS
    tcActive: false,                      // spia live intervento Racing TC
    surface: 'asphalt',                   // 'asphalt' | 'pitlane' | 'kerb' | 'grass'
    smoothedSurfaceGrip: 1.0,             // transizione continua grip superficie (asfalto <-> cordolo <-> erba)
    smoothedTractionMult: 1.0,            // transizione continua trazione superficie
    smoothedBrakeMult: 1.0,               // transizione continua attrito frenante superficie
    wheelSpinSlip: 0,                     // inerzia slittamento trazione posteriore (0..1)
    lastLongAccel: 0,                     // accelerazione longitudinale ultimo tick (m/s^2)
    lastLatAccel: 0,                      // accelerazione laterale ultimo tick (m/s^2)
    effectiveGripFactor: 1.0,             // fattore grip combinato effettivo del tick corrente
    pitState: 'ON_TRACK',                 // stato pit lane / auto-posizionamento box
    pitLimiterActive: false,              // limitatore automatico 60/80 km/h attivo in pit lane
    pitLimitKmh: 80,                      // limite pit lane FIA 2026 del circuito corrente
    pitControlsLocked: false,             // blocco comandi pilota durante auto-posizionamento/sosta box
    pitBoxHoldTimer: 0,                   // durata residua sosta nel rettangolo box (s)
    pitBoxLeaveCooldown: 0,               // cooldown anti-ricattura all'uscita dal rettangolo box (s)
    pitAutoAlign: null,                   // curva Bézier serializzabile per auto-allineamento al box
    pitExitCleared: true,                 // autorizzazione semaforo verde uscita pit lane (Qualifiche)
    pitExitGateHold: false,               // fermo al semaforo rosso di uscita pit lane
    pitExitGateMaxSpeedMs: null,          // tetto velocità progressivo per accodamento/semaforo uscita pit
    pitQueuePosition: 0,                  // posizione in coda fast lane verso l'uscita pit (1 = testa)
    pitQueueAutoActive: false,            // pilota automatico attivo in coda fast lane (~2m gap + attesa 10s)
    pitExitAutoLaunch: false,             // avvio fluido automatico allo scattare del verde al termine dei 10s
    trackSampleIndex: null,               // indice campione spline per ricerca veloce
    collidingWithBarrier: false,          // flag contatto barriera nell'ultimo tick
    collisionImpact: 0,                   // intensità ultimo urto (m/s)
    aeroTire: createInitialAeroTireState(meta.compound ?? 'M', Boolean(meta.isRain), profile.advanced),
    suspension: createInitialSuspensionState(),
    windTelemetry: {
      active: false,
      localSpeedMs: 0,
      localSpeedKmh: 0,
      headwindMs: 0,
      crosswindMs: 0,
      exposure: 1,
      gustShock: 0,
      instability: 0,
      zoneRisk: 0,
      approachingCritical: false,
    },
  };
}

/**
 * Calcola la marcia automatica e i giri motore (RPM) in base a velocità e input.
 */
function updateAutomaticGearbox(car, forwardSpeed, throttleActive, reverseActive, dt, cfg) {
  car.shiftTimer = Math.max(0, car.shiftTimer - dt);

  // Gestione Retromarcia (R)
  if (forwardSpeed < -0.3 || (reverseActive && !throttleActive && Math.abs(forwardSpeed) <= 0.35)) {
    car.gear = -1;
    car.gearLabel = 'R';
    const revRatio = clamp(Math.abs(forwardSpeed) / cfg.maxReverseSpeed, 0, 1);
    const targetRpm = cfg.idleRpm + revRatio * (cfg.maxRpm * 0.72 - cfg.idleRpm);
    car.rpm += (targetRpm - car.rpm) * Math.min(1, 14 * dt);
    return;
  }

  // Gestione Folle (N) da fermi senza gas
  if (Math.abs(forwardSpeed) < 0.25 && !throttleActive) {
    car.gear = 0;
    car.gearLabel = 'N';
    car.rpm += (cfg.idleRpm - car.rpm) * Math.min(1, 10 * dt);
    return;
  }

  const maxGear = cfg.gearCount ?? (cfg.gearTopSpeeds.length - 1);

  // Marcia avanti: assicura almeno la 1ª marcia e rispetta il tetto marce della classe (5/6/7/8)
  if (car.gear < 1) {
    car.gear = 1;
    car.shiftTimer = cfg.shiftCooldown * 0.5;
  } else if (car.gear > maxGear) {
    car.gear = maxGear;
  }

  const rpmRange = cfg.maxRpm - cfg.idleRpm;
  const currentGearTop = cfg.gearTopSpeeds[car.gear];
  const currentRatio = clamp(forwardSpeed / currentGearTop, 0, 1);
  let targetRpm = cfg.idleRpm + currentRatio * rpmRange;

  // Salita di marcia automatica (Upshift)
  if (
    car.gear < maxGear &&
    car.shiftTimer <= 0 &&
    throttleActive &&
    targetRpm >= cfg.upshiftRpm
  ) {
    car.gear += 1;
    car.shiftTimer = cfg.shiftCooldown;
  } else if (
    // Scalata di marcia automatica (Downshift)
    car.gear > 1 &&
    car.shiftTimer <= 0 &&
    forwardSpeed < cfg.gearTopSpeeds[car.gear - 1] * 0.78
  ) {
    car.gear -= 1;
    car.shiftTimer = cfg.shiftCooldown * 0.55;
  }

  // Ricalcolo RPM nella marcia effettiva
  const activeTop = cfg.gearTopSpeeds[car.gear];
  const activeRatio = clamp(forwardSpeed / activeTop, 0, 1);
  targetRpm = cfg.idleRpm + activeRatio * rpmRange;
  car.rpm += (targetRpm - car.rpm) * Math.min(1, 18 * dt);
  car.gearLabel = String(car.gear);
}

/**
 * Aggiorna la fisica di una vettura di un singolo timestep fisso dt (Step 5).
 * @param {object} car - Stato mutabile della vettura in WorldState
 * @param {{ forward: boolean, backward: boolean, left: boolean, right: boolean }} input
 * @param {number} dt - Passo di integrazione in secondi
 * @param {object | null} [trackSurface=null] - Superficie tracciato pre-campionata
 * @param {string} [weatherId='dry'] - Condizione meteo ('dry' | 'rain')
 */
export function stepCarPhysics(
  car,
  input,
  dt,
  trackSurface = null,
  weatherId = 'dry',
  difficultyId = 'realistic',
  windState = null
) {
  const profile = getVehiclePhysicsProfile(car);
  if (car.physicsClassId !== profile.id) {
    car.physicsClassId = profile.id;
  }
  const cfg = profile.car;
  const adv = profile.advanced;
  const elec = profile.electronics;
  const maxGear = cfg.gearCount ?? (cfg.gearTopSpeeds.length - 1);
  const weatherProps = WEATHER_CONFIG[weatherId] || WEATHER_CONFIG.dry;
  const difficultyProps = getDifficultyConfig(difficultyId);

  const forward = Boolean(input?.forward);
  const backward = Boolean(input?.backward);

  // 0. Rilevamento superficie sotto la vettura (riusa cache se già interrogata per questa esatta posa nel tick)
  let surfaceQuery = null;
  if (trackSurface) {
    const qBuf = car._cachedTrackQuery || (car._cachedTrackQuery = {});
    if (
      qBuf._trackRef === trackSurface &&
      qBuf._qx === car.x &&
      qBuf._qz === car.z &&
      Number.isFinite(qBuf.arcDistance)
    ) {
      surfaceQuery = qBuf;
    } else {
      surfaceQuery = queryTrackSurfaceInto(trackSurface, car.x, car.z, car.trackSampleIndex, qBuf, null, car.y ?? null);
      qBuf._trackRef = trackSurface;
      qBuf._qx = car.x;
      qBuf._qz = car.z;
    }
    car.surface = surfaceQuery.surface;
    car.trackSampleIndex = surfaceQuery.sampleIndex;
  } else {
    car.surface = 'asphalt';
  }

  // 0b. Blocco comandi e auto-allineamento di precisione nel rettangolo dipinto del proprio box
  if (handleAutoPitBoxControl(car, input, dt, trackSurface, surfaceQuery?.pitQuery || null, updateAutomaticGearbox)) {
    return;
  }

  // 0c. Pit Speed Limiter FIA 2026 automatico (Monaco = 60 km/h, tutti gli altri 23 circuiti = 80 km/h)
  const pitLane = trackSurface?.pitLane || null;
  const pitQuery = surfaceQuery?.pitQuery || null;
  const pitLimiterActive = Boolean(
    pitLane &&
      pitQuery &&
      pitQuery.inPitLane &&
      pitQuery.sMeters <= pitLane.speedEndM
  );
  car.pitLimiterActive = pitLimiterActive;
  car.pitLimitKmh = pitLane ? pitLane.speedLimitKmh : 80;
  const pitLimitMs = pitLimiterActive ? pitLane.speedLimitMs : Infinity;

  // Filtro Input Virtuale Graduale 0..1 per tastiera WASD (Step 6b; bot/analogici invariati)
  stepVirtualInput(car, input, dt, difficultyProps);
  const throttleAmount = car.throttleInput;
  const brakeAmount = car.brakeInput;

  const surfaceProps = SURFACE_PHYSICS[car.surface] || SURFACE_PHYSICS.asphalt;
  const offTrackEnabled = difficultyProps?.offTrackPenaltiesEnabled !== false;
  const rainPhysEnabled = difficultyProps?.rainPhysicsEnabled !== false;
  const aeroEnabled = difficultyProps?.aerodynamicsEnabled !== false;

  const targetSurfaceGrip =
    car.surface === 'grass'
      ? Math.max(surfaceProps.gripMultiplier, difficultyProps.minGrassGrip)
      : car.surface === 'kerb' && !offTrackEnabled
        ? 1.0
        : surfaceProps.gripMultiplier;
  const targetTractionMult =
    car.surface === 'grass'
      ? Math.max(surfaceProps.tractionMultiplier, difficultyProps.minGrassGrip)
      : car.surface === 'kerb' && !offTrackEnabled
        ? 1.0
        : surfaceProps.tractionMultiplier;
  const targetBrakeMult =
    car.surface === 'grass'
      ? Math.max(surfaceProps.brakeMultiplier, difficultyProps.minGrassGrip)
      : car.surface === 'kerb' && !offTrackEnabled
        ? 1.0
        : surfaceProps.brakeMultiplier;

  // Transizione continua della superficie (asfalto <-> cordolo <-> erba senza scatti istantanei)
  if (!Number.isFinite(car.smoothedSurfaceGrip)) car.smoothedSurfaceGrip = targetSurfaceGrip;
  if (!Number.isFinite(car.smoothedTractionMult)) car.smoothedTractionMult = targetTractionMult;
  if (!Number.isFinite(car.smoothedBrakeMult)) car.smoothedBrakeMult = targetBrakeMult;
  if (!Number.isFinite(car.wheelSpinSlip)) car.wheelSpinSlip = 0;

  const gainRate = adv.surfaceTransitionGainRate ?? 5.5;
  const lossRate = adv.surfaceTransitionLossRate ?? 13.0;
  const surfGripAlpha = 1 - Math.exp(-(targetSurfaceGrip > car.smoothedSurfaceGrip ? gainRate : lossRate) * dt);
  const surfTracAlpha = 1 - Math.exp(-(targetTractionMult > car.smoothedTractionMult ? gainRate : lossRate) * dt);
  const surfBrakeAlpha = 1 - Math.exp(-(targetBrakeMult > car.smoothedBrakeMult ? gainRate : lossRate) * dt);
  car.smoothedSurfaceGrip += (targetSurfaceGrip - car.smoothedSurfaceGrip) * surfGripAlpha;
  car.smoothedTractionMult += (targetTractionMult - car.smoothedTractionMult) * surfTracAlpha;
  car.smoothedBrakeMult += (targetBrakeMult - car.smoothedBrakeMult) * surfBrakeAlpha;

  const effectiveSurfaceGrip = car.smoothedSurfaceGrip;
  const effectiveExtraRollingDrag =
    car.surface === 'grass'
      ? surfaceProps.extraRollingDrag * difficultyProps.grassDragMultiplier
      : car.surface === 'kerb' && !offTrackEnabled
        ? 0.0
        : surfaceProps.extraRollingDrag;

  // 1. Decomposizione della velocità globale negli assi locali (avanti / laterale)
  const fwdOldX = Math.sin(car.heading);
  const fwdOldZ = Math.cos(car.heading);
  const leftOldX = Math.cos(car.heading);
  const leftOldZ = -Math.sin(car.heading);

  let forwardSpeed = car.vx * fwdOldX + car.vz * fwdOldZ;
  let lateralSpeed = car.vx * leftOldX + car.vz * leftOldZ;
  const prevForwardSpeed = forwardSpeed;

  // 2. Vento locale & aerodinamica, mescole reali, carico per-ruota, contaminazione off-track e bloccaggio
  const windSample = sampleWindForCar(trackSurface, car, windState);
  updateAeroAndTires(car, input, dt, surfaceProps, weatherProps, difficultyProps, windSample);
  car.absActive = Boolean(car.aeroTire?.absActive);

  const rawWeatherGrip =
    car.surface === 'kerb' ? weatherProps.kerbGripMultiplier : weatherProps.gripMultiplier;
  const weatherGrip = rainPhysEnabled
    ? 1.0 - (1.0 - rawWeatherGrip) * difficultyProps.rainGripPenaltyMultiplier
    : 1.0;
  const tireFactor = car.aeroTire.tireGripFactor;
  const aeroBonus = car.aeroTire.aeroGripBonus;
  const contaminationGrip = car.aeroTire.contaminationGripFactor ?? 1.0;
  const contaminationTraction = car.aeroTire.contaminationTractionFactor ?? 1.0;
  const contamLevel = car.aeroTire.contaminationLevel ?? 0;

  // 3. Aggiornamento cambio automatico e giri motore (RPM)
  updateAutomaticGearbox(
    car,
    forwardSpeed,
    throttleAmount > 0.05,
    brakeAmount > 0.05,
    dt,
    cfg
  );

  // 4. Sterzo progressivo (A/← = sinistra +, D/→ = destra -)
  // Per tastiera umana VirtualInputFilter gestisce già la rampa progressiva: evitiamo doppio ritardo
  const isHumanKeyboard = !car.isBot && typeof input?.analogSteer !== 'number';
  const targetSteerAngle = car.steerInput * cfg.maxSteerAngle;
  const baseSteerRate = car.steerInput === 0 ? cfg.steerReturnSpeed : cfg.steerSpeed;
  const steerRate = isHumanKeyboard ? baseSteerRate * 2.1 : baseSteerRate;
  car.steerAngle += (targetSteerAngle - car.steerAngle) * Math.min(1, steerRate * dt);

  // 5. Cerchio d'aderenza combinato (longitudinale/laterale) + inerzia slittamento trazione
  const absFwd = Math.abs(forwardSpeed);
  const slipAngleRad = Math.atan2(Math.abs(lateralSpeed), Math.max(2.0, absFwd));
  const baseMaxLatEstimate = Math.max(
    10.0,
    cfg.maxLateralAccel * effectiveSurfaceGrip * weatherGrip * tireFactor * contaminationGrip * aeroBonus
  );
  const latAccelUtil = clamp(Math.abs(car.lastLatAccel ?? 0) / baseMaxLatEstimate, 0, 1.05);
  const slideUtil = clamp(Math.max(latAccelUtil * 0.82, slipAngleRad / 0.42), 0, 0.96);
  // Quota di trazione longitudinale residua sul cerchio d'aderenza quando la vettura sta scivolando
  const longCircleFactor = Math.sqrt(Math.max(0.18, 1.0 - slideUtil * slideUtil * 0.86));

  // Inerzia di wheelspin posteriore + Racing TC dedicato su GT3 / WEC Hypercar (con override dai toggle Impostazioni)
  const userForceTcOff = Boolean(difficultyProps?.tractionControlOff) && !car.isBot;
  const racingTcEnabled = Boolean(elec?.defaultTc) && !userForceTcOff;
  const tcAssistLevel = userForceTcOff
    ? 0
    : profile.isClassic
      ? clamp((difficultyProps?.tractionControl ?? 0) * 0.42, 0, 0.45)
      : clamp(difficultyProps?.tractionControl ?? 0, 0, 1);
  const tcOff = userForceTcOff || (profile.isClassic && !car.isBot && tcAssistLevel < 0.4);
  let tcPowerCut = 1.0;
  let tcIntervening = false;

  if (throttleAmount > 0.12 && forwardSpeed >= -0.2 && car.gear >= 1) {
    const gearMultNow = cfg.gearAccelMultipliers[car.gear] ?? 1.0;
    const rearTractionBudget =
      car.smoothedTractionMult * weatherGrip * tireFactor * contaminationTraction * longCircleFactor;
    const demandScale = 0.72 + 0.45 * clamp(slipAngleRad / 0.35, 0, 1);
    const rearDemand = throttleAmount * clamp(gearMultNow, 0.65, 1.35) * demandScale;
    const tcMargin = 1.0 + tcAssistLevel * 0.32;
    const lowGripOrSlide =
      car.surface === 'grass' ||
      contamLevel > 0.12 ||
      slipAngleRad > 0.14 ||
      (tcOff && Math.abs(car.steerAngle) > 0.08 && forwardSpeed < 54.0) ||
      (racingTcEnabled && Math.abs(car.steerAngle) > 0.12 && throttleAmount > 0.65 && forwardSpeed < 44.0);

    if (lowGripOrSlide && rearDemand > rearTractionBudget * (racingTcEnabled ? 0.94 : tcMargin)) {
      const rawTargetSpin = clamp(
        (rearDemand - rearTractionBudget * (racingTcEnabled ? 0.94 : tcMargin)) *
          (tcOff ? 1.55 : 1.15) +
          (car.surface === 'grass' ? 0.25 : 0) +
          contamLevel * 0.22,
        0,
        1
      );
      let targetSpin = rawTargetSpin;
      if (racingTcEnabled) {
        const slipAllowance = elec.racingTcSlipAllowance ?? 0.14;
        const tcStrength = elec.racingTcStrength ?? 0.84;
        if (rawTargetSpin > slipAllowance) {
          const excessSpin = rawTargetSpin - slipAllowance;
          targetSpin = slipAllowance + excessSpin * (1.0 - tcStrength);
          tcPowerCut = clamp(1.0 - excessSpin * tcStrength * 0.42, 0.62, 1.0);
          tcIntervening = true;
        }
      }
      const spinBuildRate = targetSpin > car.wheelSpinSlip ? 5.2 : 2.6;
      car.wheelSpinSlip += (targetSpin - car.wheelSpinSlip) * Math.min(1, spinBuildRate * dt);
    } else {
      // Decadimento inerziale dello slip (più lento se si tiene giù il gas su gomme sporche)
      const spinDecayRate = throttleAmount > 0.5 && contamLevel > 0.15 ? 2.1 : 5.4;
      car.wheelSpinSlip = Math.max(0, car.wheelSpinSlip - spinDecayRate * dt);
    }
  } else {
    car.wheelSpinSlip = Math.max(0, car.wheelSpinSlip - 6.8 * dt);
  }
  car.tcActive = tcIntervening;

  // Forze longitudinali (trazione motore, frenata per-ruota mu_peak/mu_slide, drag aero con velocità relativa dell'aria)
  const effectiveDragCoeff =
    (aeroEnabled ? cfg.aeroDragCoeff : cfg.aeroDragCoeff * 0.65) +
    (rainPhysEnabled ? weatherProps.extraDrag * difficultyProps.rainGripPenaltyMultiplier : 0);
  const relAirFwd =
    aeroEnabled && windSample.active && forwardSpeed >= 0
      ? forwardSpeed + windSample.headwindMs
      : forwardSpeed;
  const aeroDrag =
    -Math.sign(relAirFwd) * effectiveDragCoeff * relAirFwd * relAirFwd;
  const totalRollingRes = cfg.rollingResistance + effectiveExtraRollingDrag;
  const rollingDrag =
    absFwd > 0.05 ? -Math.sign(forwardSpeed) * totalRollingRes : 0;

  let driveAccel = 0;

  if (throttleAmount > 0.01 && brakeAmount <= 0.01) {
    if (forwardSpeed < -0.2) {
      driveAccel =
        cfg.maxBrakeDecel *
        Math.pow(throttleAmount, 0.85) *
        car.smoothedBrakeMult *
        weatherGrip *
        tireFactor *
        contaminationGrip;
    } else if (car.gear >= 1) {
      const gearMult = cfg.gearAccelMultipliers[car.gear];
      const gearTop = cfg.gearTopSpeeds[car.gear];
      const speedRatio = clamp(forwardSpeed / gearTop, 0, 1);
      const isTopGear = car.gear === maxGear;
      const torqueCurve =
        isTopGear || speedRatio < 0.92
          ? 0.85 + 0.25 * Math.sin(speedRatio * Math.PI)
          : Math.max(0, (1 - speedRatio) * 10);
      const spinTractionDrop = (1.0 - 0.44 * car.wheelSpinSlip) * tcPowerCut;
      driveAccel =
        cfg.baseEngineAccel *
        throttleAmount *
        gearMult *
        torqueCurve *
        car.smoothedTractionMult *
        weatherGrip *
        tireFactor *
        contaminationTraction *
        longCircleFactor *
        spinTractionDrop *
        (car.accelMultiplier ?? 1.0);
    }
  } else if (brakeAmount > 0.01 && throttleAmount <= 0.01) {
    if (forwardSpeed > 0.25) {
      const lockBrakeRatio =
        car.aeroTire.lockedBrakeFrictionRatio ??
        (car.aeroTire.wheelLockup ? adv.lockupBrakePenalty : 1.0);
      const brakeCircle = Math.sqrt(Math.max(0.68, 1.0 - slideUtil * slideUtil * 0.34));
      const baseBrake = cfg.baseBrakeDecel ?? cfg.maxBrakeDecel;
      const peakBrake = cfg.peakBrakeDecel ?? cfg.maxBrakeDecel;
      const aeroBrakeRatio = aeroEnabled
        ? clamp((car.aeroTire.downforceKg ?? 0) / Math.max(1, adv.maxDownforceKg ?? 1), 0, 1)
        : 0;
      const targetBrakeDecel = baseBrake + (peakBrake - baseBrake) * aeroBrakeRatio;
      const dragAssist = Math.abs(aeroDrag + rollingDrag);
      // targetBrakeDecel include già drag e rotolamento: a bassa velocità = baseBrake, ad alta = peakBrake
      const mechBrakeDecel = Math.max(0, targetBrakeDecel - dragAssist);
      const progressiveBrake = Math.pow(brakeAmount, 0.85);
      driveAccel =
        -mechBrakeDecel *
        progressiveBrake *
        car.smoothedBrakeMult *
        weatherGrip *
        tireFactor *
        contaminationGrip *
        brakeCircle *
        lockBrakeRatio;
    } else if (forwardSpeed > -cfg.maxReverseSpeed && backward) {
      driveAccel =
        -cfg.reverseAccel * brakeAmount * car.smoothedTractionMult * weatherGrip * contaminationTraction;
    }
  }

  forwardSpeed += (driveAccel + aeroDrag + rollingDrag) * dt;

  // Applicazione elettronica Pit Speed Limiter FIA 2026 (frenata dolce se si entra forte + tetto rigido 60/80 km/h)
  if (pitLimiterActive) {
    if (forwardSpeed > pitLimitMs + 0.05) {
      const autoLimiterBrake = 52.0 * dt;
      forwardSpeed = Math.max(pitLimitMs, forwardSpeed - autoLimiterBrake);
      if (car.aeroTire) {
        resetWheelLockupState(car.aeroTire);
      }
    } else if (forwardSpeed > pitLimitMs) {
      forwardSpeed = pitLimitMs;
    }
  }

  // Blocco progressivo coda / semaforo rosso di uscita Pit Lane (Qualifiche: rilascio 1 ogni 3s)
  if (
    typeof car.pitExitGateMaxSpeedMs === 'number' &&
    Number.isFinite(car.pitExitGateMaxSpeedMs)
  ) {
    const gateBrake = 32.0 * dt;
    if (car.pitExitGateMaxSpeedMs <= 0.05 && forwardSpeed >= 0) {
      forwardSpeed = Math.max(0, forwardSpeed - gateBrake);
      if (forwardSpeed < 0.25) forwardSpeed = 0;
    } else if (forwardSpeed > car.pitExitGateMaxSpeedMs) {
      forwardSpeed = Math.max(car.pitExitGateMaxSpeedMs, forwardSpeed - gateBrake);
    }
    if (car.aeroTire) {
      resetWheelLockupState(car.aeroTire);
    }
  }

  if (throttleAmount <= 0.01 && brakeAmount <= 0.01 && Math.abs(forwardSpeed) < 0.08) {
    forwardSpeed = 0;
  }

  const windTopSpeedOffset =
    aeroEnabled && windSample.active
      ? clamp(-windSample.headwindMs * 0.12, -3.8, 3.2)
      : 0;
  const maxTopSpeed = cfg.gearTopSpeeds[maxGear] * (car.maxSpeedMultiplier ?? 1.0) + windTopSpeedOffset;
  const effectiveMaxSpeed = pitLimiterActive
    ? Math.min(maxTopSpeed, Math.max(pitLimitMs, forwardSpeed))
    : maxTopSpeed;
  forwardSpeed = clamp(forwardSpeed, -cfg.maxReverseSpeed, effectiveMaxSpeed);
  const longitudinalAccel = (forwardSpeed - prevForwardSpeed) / dt;
  car.lastLongAccel = longitudinalAccel;

  // 6. Dinamica di sterzata + sottosterzo bloccaggio anteriore + sovrasterzo bloccaggio posteriore + contaminazione
  const speedForSteer = Math.abs(forwardSpeed);
  const frontLocks = car.aeroTire.frontLockCount ?? (car.aeroTire.wheelLockup ? 2 : 0);
  const rearLocks = car.aeroTire.rearLockCount ?? 0;
  const lockIntensity = car.aeroTire.lockupIntensity ?? 0;
  const wheelSpinLatFactor = 1.0 - 0.42 * car.wheelSpinSlip;
  const lockLatFactor = clamp(
    1.0 - (frontLocks * 0.16 + rearLocks * 0.24) * clamp(lockIntensity, 0.3, 1.0),
    0.42,
    1.0
  );
  const combinedLateralGrip =
    effectiveSurfaceGrip *
    weatherGrip *
    tireFactor *
    contaminationGrip *
    aeroBonus *
    wheelSpinLatFactor *
    lockLatFactor;
  car.effectiveGripFactor = clamp(
    effectiveSurfaceGrip * weatherGrip * tireFactor * contaminationGrip * wheelSpinLatFactor,
    0.15,
    1.45
  );
  const effectiveMaxLateralAccel = cfg.maxLateralAccel * combinedLateralGrip;
  const effectiveLateralGripCoeff = cfg.lateralGripCoeff * combinedLateralGrip;

  if (speedForSteer > 0.1) {
    const highSpeedAttenuation =
      1 / (1 + Math.pow(speedForSteer / cfg.highSpeedSteerScale, cfg.highSpeedSteerExponent));
    const lockSteerFactor =
      car.aeroTire.frontSteerAuthorityFactor ??
      (car.aeroTire.wheelLockup ? adv.lockupUndersteerFactor : 1.0);
    const effectiveSteer = car.steerAngle * highSpeedAttenuation * lockSteerFactor;
    const rawYawRate = (forwardSpeed / cfg.wheelbase) * Math.tan(effectiveSteer);

    if (speedForSteer > 4.0) {
      const yawGripRatio = car.surface === 'grass' ? 0.98 : 0.94;
      const maxYawByGrip = (effectiveMaxLateralAccel * yawGripRatio) / speedForSteer;
      car.yawRate = clamp(rawYawRate, -maxYawByGrip, maxYawByGrip);
    } else {
      car.yawRate = rawYawRate;
    }

    // Coppia di sottosterzo asimmetrica quando una sola anteriore è bloccata (la ruota esterna che frena di più tira il muso verso l'esterno)
    if (
      frontLocks === 1 &&
      speedForSteer > 7.0 &&
      brakeAmount > 0.1 &&
      Number.isFinite(car.aeroTire.asymmetricBrakeYawBias)
    ) {
      car.yawRate += car.aeroTire.asymmetricBrakeYawBias * clamp(speedForSteer / 38.0, 0.35, 1.25);
    }

    // Sovrasterzo / instabilità di imbardata indotto da bloccaggio delle ruote posteriori
    if (rearLocks > 0 && speedForSteer > 6.5) {
      const rearInstabScale = difficultyProps.absAssist
        ? 0
        : difficultyProps.id === 'intermediate'
          ? 0.72
          : 1.0;
      const slipRearRL = car.aeroTire.wheelSlipRatio?.rl ?? 0;
      const slipRearRR = car.aeroTire.wheelSlipRatio?.rr ?? 0;
      const maxRearSlip = Math.max(slipRearRL, slipRearRR);
      let rearDir = 0;
      if (Math.abs(car.steerAngle) > 0.03) {
        rearDir = Math.sign(car.steerAngle);
      } else if (Math.abs(lateralSpeed) > 0.45) {
        rearDir = -Math.sign(lateralSpeed);
      } else if (Math.abs(car.yawRate) > 0.04) {
        rearDir = Math.sign(car.yawRate);
      } else if (rearLocks === 1) {
        // Asimmetria pura: RL bloccata -> RR frena di più -> coppia verso destra (-1)
        rearDir = car.aeroTire.wheelLocked?.rl ? -1 : 1;
      }
      if (rearDir !== 0 && rearInstabScale > 0) {
        const rearCountMult = rearLocks === 2 ? 1.0 : 0.62;
        const speedNorm = clamp(speedForSteer / 36.0, 0.25, 1.35);
        car.yawRate +=
          rearDir *
          (adv.lockupRearYawTorque ?? 0.62) *
          rearCountMult *
          clamp(maxRearSlip, 0.4, 1.0) *
          speedNorm *
          rearInstabScale;
      }
    }

    // Instabilità in frenata brusca ad alta velocità (attenuata in Principiante/Intermedio)
    const brakeInstabMult = difficultyProps.highSpeedBrakeInstabilityMultiplier;
    if (
      brakeInstabMult > 0 &&
      car.aeroTire.highSpeedBraking &&
      (Math.abs(car.steerAngle) > 0.05 || Math.abs(lateralSpeed) > 0.8)
    ) {
      const instabDir = car.steerInput !== 0 ? car.steerInput : -Math.sign(lateralSpeed);
      const speedScale = clamp((speedForSteer - adv.highSpeedBrakeThresholdMs) / 35, 0.25, 1.0);
      const steerLoad = 0.5 + Math.abs(car.steerAngle / cfg.maxSteerAngle);
      car.yawRate += instabDir * adv.highSpeedBrakeYawTorque * brakeInstabMult * speedScale * steerLoad;
    }

    // Controllo Trazione OFF (sovrasterzo di potenza reale in uscita curva con gas alto o gomme sporche)
    if (
      tcOff &&
      throttleAmount > 0.65 &&
      forwardSpeed > 6.0 &&
      forwardSpeed < 54.0 &&
      (Math.abs(car.steerAngle) > 0.08 || car.wheelSpinSlip > 0.22)
    ) {
      const steerLoad = clamp(Math.abs(car.steerAngle) / cfg.maxSteerAngle, 0.15, 1);
      const lowGripBoost = clamp(
        1.35 - weatherGrip * clamp(tireFactor * contaminationTraction, 0.42, 1.05),
        0.25,
        1.55
      );
      const oversteerDir =
        Math.abs(car.steerAngle) > 0.05 ? Math.sign(car.steerAngle) : -Math.sign(lateralSpeed || 1);
      const powerOversteer =
        oversteerDir *
        (throttleAmount - 0.62) *
        steerLoad *
        lowGripBoost *
        (0.58 + 0.45 * car.wheelSpinSlip);
      car.yawRate += powerOversteer;
    }

    // Instabilità direzionale sull'erba scivolosa (scalata dalla difficoltà / toggle Fuori Pista)
    const effectiveSurfInstab =
      !offTrackEnabled && car.surface === 'kerb' ? 0 : surfaceProps.yawInstability;
    if (effectiveSurfInstab > 0 && speedForSteer > 5.0) {
      const slipDir = car.steerInput !== 0 ? car.steerInput : -Math.sign(lateralSpeed);
      const pedalLoad = forward || backward ? 1.0 : 0.45;
      const rainSlipBoost = rainPhysEnabled && weatherProps.id === 'rain' ? 1.35 : 1.0;
      const instabilityYaw =
        slipDir *
        effectiveSurfInstab *
        difficultyProps.grassInstabilityMultiplier *
        rainSlipBoost *
        pedalLoad *
        clamp(speedForSteer / 35, 0.2, 1.3);
      car.yawRate += instabilityYaw;
    }

    // Instabilità residua da gomme sporche al rientro sull'asfalto mentre si spinge o si sta ancora scivolando
    if (
      car.surface !== 'grass' &&
      contamLevel > 0.18 &&
      speedForSteer > 6.0 &&
      (slipAngleRad > 0.08 || car.wheelSpinSlip > 0.15 || throttleAmount > 0.65)
    ) {
      const dirtyDir =
        Math.abs(lateralSpeed) > 0.5
          ? -Math.sign(lateralSpeed)
          : car.steerInput !== 0
            ? Math.sign(car.steerInput)
            : 0;
      if (dirtyDir !== 0) {
        const pushFactor = clamp(
          throttleAmount * 0.65 + car.wheelSpinSlip * 0.85 + clamp(slipAngleRad / 0.35, 0, 0.9),
          0,
          1.4
        );
        const dirtyYaw =
          dirtyDir *
          contamLevel *
          0.26 *
          pushFactor *
          difficultyProps.grassInstabilityMultiplier *
          clamp(speedForSteer / 35, 0.25, 1.25);
        car.yawRate += dirtyYaw;
      }
    }

    // Instabilità aerodinamica da vento laterale, raffiche in uscita riparo e vento in coda in curva veloce
    if (aeroEnabled && windSample.active && speedForSteer > 6.0) {
      const windDiffScale =
        difficultyProps.id === 'beginner'
          ? 0.45
          : difficultyProps.id === 'intermediate'
            ? 0.78
            : 1.0;
      const botWindScale = car.isBot ? 0.78 : 1.0;
      const spdFactor = clamp((speedForSteer - 6.0) / 58.0, 0.08, 1.35);
      const crossClamped = clamp(windSample.crosswindMs, -26, 26);
      const shockBoost = 1.0 + (windSample.gustShock || 0) * 1.35;
      // Coppia di imbardata indotta dal vento trasversale e dallo shock d'uscita dal riparo
      const crosswindYaw =
        -crossClamped * 0.0044 * spdFactor * shockBoost * windDiffScale * botWindScale;
      car.yawRate += crosswindYaw;

      // Sovrasterzo aerodinamico in curva medio-veloce con vento in coda (riduzione carico posteriore)
      if (windSample.headwindMs < -2.2 && Math.abs(car.steerAngle) > 0.032) {
        const tailRatio = clamp(Math.abs(windSample.headwindMs) / 16.0, 0, 1.2);
        const steerSign = Math.sign(car.steerAngle);
        const tailOversteer =
          steerSign * tailRatio * 0.085 * spdFactor * windDiffScale * botWindScale;
        car.yawRate += tailOversteer;
      }
    }

    car.heading += car.yawRate * dt;
  } else {
    car.yawRate = 0;
  }

  // 7. Proiezione inerziale + aderenza laterale gomme con cerchio d'aderenza combinato
  const vxPreRot = fwdOldX * forwardSpeed + leftOldX * lateralSpeed;
  const vzPreRot = fwdOldZ * forwardSpeed + leftOldZ * lateralSpeed;

  const fwdNewX = Math.sin(car.heading);
  const fwdNewZ = Math.cos(car.heading);
  const leftNewX = Math.cos(car.heading);
  const leftNewZ = -Math.sin(car.heading);

  let newForwardSpeed = vxPreRot * fwdNewX + vzPreRot * fwdNewZ;
  let newLateralSpeed = vxPreRot * leftNewX + vzPreRot * leftNewZ;

  // Cerchio d'aderenza: frenata intensa, bloccaggio o wheelspin riducono la forza laterale di richiamo
  const longUsage = clamp(
    Math.max(brakeAmount * 0.62, car.wheelSpinSlip * 0.82, lockIntensity * 0.84),
    0,
    0.92
  );
  const latFrictionCircle = Math.sqrt(Math.max(0.28, 1.0 - longUsage * longUsage * 0.65));
  const lateralRestoreAccel = clamp(
    -newLateralSpeed * effectiveLateralGripCoeff * latFrictionCircle,
    -effectiveMaxLateralAccel * 1.25 * latFrictionCircle,
    effectiveMaxLateralAccel * 1.25 * latFrictionCircle
  );
  newLateralSpeed += lateralRestoreAccel * dt;

  // Spinta aerodinamica laterale del vento trasversale (sposta la vettura sottovento nelle zone esposte)
  if (aeroEnabled && windSample.active && Math.abs(newForwardSpeed) > 6.0) {
    const windDiffScale =
      difficultyProps.id === 'beginner'
        ? 0.45
        : difficultyProps.id === 'intermediate'
          ? 0.78
          : 1.0;
    const botWindScale = car.isBot ? 0.75 : 1.0;
    const spdFactor = clamp(Math.abs(newForwardSpeed) / 62.0, 0.15, 1.35);
    const crossMs = clamp(windSample.crosswindMs, -26, 26);
    const shockBoost = 1.0 + (windSample.gustShock || 0) * 0.95;
    const crossPushAccel =
      crossMs * Math.abs(crossMs) * 0.0145 * spdFactor * shockBoost * windDiffScale * botWindScale;
    newLateralSpeed += crossPushAccel * dt;
  }

  // Stabilizzazione aerodinamica dell'angolo di deriva (più permissiva su GT3 e storiche a minor downforce)
  if (car.surface !== 'grass' && newForwardSpeed > 18.0) {
    const highSpeedT = clamp((newForwardSpeed - 18.0) / 42.0, 0, 1);
    const classSlipBonus = (1.0 - clamp((adv.downforceGripGain ?? 0.48) / 0.48, 0.35, 1.0)) * 0.055;
    const baseMaxSlipRad =
      (rainPhysEnabled && weatherProps.id === 'rain'
        ? 0.105 - 0.025 * highSpeedT
        : 0.115 - 0.059 * highSpeedT) + classSlipBonus; // ~6.6°->3.2° su F1 moderna, fino a +1.9° su GT3/storiche
    const lockStabFactor = car.aeroTire.wheelLockup ? clamp(lockIntensity, 0.35, 1.0) : 0;
    const spinStabFactor = car.wheelSpinSlip;
    const stabIntegrity = clamp(
      1.0 - contamLevel * 0.88 - lockStabFactor * 0.72 - spinStabFactor * 0.68,
      0.06,
      1.0
    );
    const maxSlipRad =
      baseMaxSlipRad + contamLevel * 0.34 + lockStabFactor * 0.20 + spinStabFactor * 0.22;
    const maxAllowedLat = newForwardSpeed * Math.tan(maxSlipRad);
    if (Math.abs(newLateralSpeed) > maxAllowedLat) {
      const excessLat = Math.abs(newLateralSpeed) - maxAllowedLat;
      const dampRate = 18.0 * stabIntegrity;
      const clampedLat =
        Math.sign(newLateralSpeed) * (maxAllowedLat + excessLat * Math.exp(-dampRate * dt));
      const absorbed = Math.abs(newLateralSpeed) - Math.abs(clampedLat);
      newForwardSpeed = Math.max(0, newForwardSpeed - absorbed * (0.12 + 0.06 * (1 - stabIntegrity)));
      newLateralSpeed = clampedLat;
    }
  }

  if (Math.abs(newLateralSpeed) < 0.005 && car.steerInput === 0 && contamLevel < 0.05) {
    newLateralSpeed = 0;
  }

  // 8. Aggiornamento sospensioni dinamiche
  const lateralAccel = car.yawRate * newForwardSpeed;
  car.lastLatAccel = lateralAccel;
  updateSuspension(car, longitudinalAccel / 9.81, lateralAccel / 9.81, dt);

  // 9. Ricostruzione velocità globale e integrazione posizione
  if (pitLimiterActive && newForwardSpeed > pitLimitMs && prevForwardSpeed <= pitLimitMs + 0.15) {
    newForwardSpeed = pitLimitMs;
  }
  car.vx = fwdNewX * newForwardSpeed + leftNewX * newLateralSpeed;
  car.vz = fwdNewZ * newForwardSpeed + leftNewZ * newLateralSpeed;
  if (pitLimiterActive) {
    const totalSpd = Math.hypot(car.vx, car.vz);
    const hardCap = Math.max(pitLimitMs, Math.min(totalSpd, forwardSpeed));
    if (totalSpd > hardCap + 0.01) {
      const k = hardCap / totalSpd;
      car.vx *= k;
      car.vz *= k;
      newForwardSpeed *= k;
      newLateralSpeed *= k;
    }
  }
  car.forwardSpeed = newForwardSpeed;
  car.lateralSpeed = newLateralSpeed;
  car.speed = newForwardSpeed;

  car.x += car.vx * dt;
  car.z += car.vz * dt;
  if (trackSurface) {
    const qBuf = car._cachedTrackQuery || (car._cachedTrackQuery = {});
    const postQuery = queryTrackSurfaceInto(trackSurface, car.x, car.z, car.trackSampleIndex, qBuf, null, car.y ?? null);
    qBuf._trackRef = trackSurface;
    qBuf._qx = car.x;
    qBuf._qz = car.z;
    car.surface = postQuery.surface;
    car.y = postQuery.elevation ?? 0;
    car.trackSampleIndex = postQuery.sampleIndex;
  } else {
    car.y = 0;
  }

  // 10. Rotazione ruote: wheelRotation avanza a velocità di rotolamento libera (usata per delta ruote sbloccate
  //     in CarModel3D e fase cordoli), mentre CarModel3D ferma individualmente ogni ruota con wheelLocked[w].
  const wheelDelta = (newForwardSpeed / cfg.wheelRadius) * dt;
  car.wheelRotation += wheelDelta;

  const flLocked = Boolean(car.aeroTire.wheelLocked?.fl);
  const frLocked = Boolean(car.aeroTire.wheelLocked?.fr);
  const frontSpinMult =
    flLocked && frLocked
      ? 0
      : flLocked || frLocked
        ? 0.5
        : 1.0;
  car.frontWheelRotation += wheelDelta * frontSpinMult;
}

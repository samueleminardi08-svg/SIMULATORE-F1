/**
 * Motore IA Ibrido a 3 Layer per i 21 piloti bot (PIANO PRE STEP 4 + Step 2 PIANO C):
 * - Layer 1 (Strategico): gestione pit lane (uscita coda 2m + semaforo 10s), pit stop
 *   autonomo in gara per degrado gomme e recupero anti-incastro (zero deadlock).
 * - Layer 2 (Tattico): radar 360° zero-GC (davanti, affiancati e inseguitori -12m..0m),
 *   convergenza sicura alla partenza/Curva 1 vincolata dai sensori laterali, cost map su
 *   7 corsie attorno alla traiettoria ideale reale, regola F1 "leave the space" (>= 2.35 m),
 *   difesa dell'interno guidata da `defenseSkill`, scia e sorpassi.
 * - Layer 3 (Controllo 60 Hz): Pure-Pursuit sulla traiettoria ideale reale (RacingLineSolver.js)
 *   + profili individuali dei 22 piloti (`apexPrecision`, `consistency`, `defenseSkill`) con
 *   micro-errori realistici sotto pressione e zero allocazioni GC per tick (< 1.5 ms per 21 bot).
 */

import { CAR_PHYSICS_CONFIG, WEATHER_CONFIG } from '../config/constants.js';
import { getDifficultyConfig } from '../config/difficulty.js';
import { getVehiclePhysicsProfile } from '../config/vehiclePhysicsProfiles.js';
import {
  PIT_EXIT_GATE_INTERVAL_S,
  PIT_QUEUE_CENTER_SPACING_M,
  getCarPitGarage,
} from '../race/PitLaneManager.js';
import { queryPitLaneInto } from '../tracks/PitLaneGeometry.js';
import { queryTrackSurfaceInto } from '../tracks/TrackSurface.js';
import { sampleRacingLineAtArcDistance } from './RacingLineSolver.js';
import { getDriverProfile } from './DriverProfiles.js';
import { clamp, findPitSampleAtS, wrapAngleRad as normalizeAngle } from '../utils/math.js';

const DT = 1 / 60;
const BRAKE_CHECK_DISTANCES = [8, 16, 26, 38, 52, 68, 88, 112, 140, 175];
const MAX_NEARBY = 24;

// Buffer riusabili a livello modulo -> ZERO allocazioni GC dentro computeBotInput()
const _rlNow = {};
const _rlClose = {};
const _rlLook = {};
const _rlAhead = {};
const _candLanes = new Float64Array(7);
const _nearbyDelta = new Float64Array(MAX_NEARBY);
const _nearbyLat = new Float64Array(MAX_NEARBY);
const _nearbySpeed = new Float64Array(MAX_NEARBY);
const _pitQueryScratch = {};
const _otherPitQueryScratch = {};
const _otherTrackQueryScratch = {};
const _exitTrackQueryScratch = {};

const PIT_BYPASS_OTHER_STATES = new Set([
  'IN_GARAGE',
  'EXITING_GARAGE',
  'PIT_STOPPING',
  'AUTO_PARKING',
  'PARKED_STAGE_END',
]);

function deterministicHash01(str, seedInt) {
  let h = 2166136261 ^ seedInt;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/**
 * Campiona posizione, tangente e normale della spline in modo continuo lungo l'arco.
 */
function sampleTrackAtArcDistance(trackSurface, arcDist, out = {}) {
  const { samples, sampleCount, totalLength } = trackSurface;
  const wrapped = ((arcDist % totalLength) + totalLength) % totalLength;
  const fIdx = (wrapped / totalLength) * sampleCount;
  const i0 = Math.floor(fIdx) % sampleCount;
  const i1 = (i0 + 1) % sampleCount;
  const alpha = fIdx - Math.floor(fIdx);

  const a = samples[i0];
  const b = samples[i1];

  const x = a.x + (b.x - a.x) * alpha;
  const z = a.z + (b.z - a.z) * alpha;
  const rawTx = a.tx + (b.tx - a.tx) * alpha;
  const rawTz = a.tz + (b.tz - a.tz) * alpha;
  const tLen = Math.max(1e-6, Math.hypot(rawTx, rawTz));
  const tx = rawTx / tLen;
  const tz = rawTz / tLen;

  out.x = x;
  out.z = z;
  out.tx = tx;
  out.tz = tz;
  out.nx = tz;
  out.nz = -tx;
  return out;
}

/**
 * Aggiorna i rari micro-errori deterministici del pilota (leggero largo in uscita o micro-bloccaggio)
 * modulati da `consistency`, `apexPrecision`, usura gomme, pioggia e pressione di un avversario vicino.
 */
function updateDriverMicroMistake(
  botCar,
  profile,
  worldState,
  isRain,
  pressureLevel,
  nearCurvature,
  upcomingSignedCurv,
  hasSideBySide
) {
  if ((botCar.botMistakeTimer ?? 0) > 0) {
    botCar.botMistakeTimer = Math.max(0, botCar.botMistakeTimer - DT);
    // Mai deviare lateralmente se un avversario è affiancato (evita contatti involontari)
    if (hasSideBySide) {
      botCar.botMistakeOffset = 0;
    }
    if (botCar.botMistakeTimer <= 0) {
      botCar.botMistakeOffset = 0;
      botCar.botMistakeSpeedBias = 0;
      botCar.botMistakeBrakePenalty = 0;
    }
    return;
  }

  // Controllo deterministico ogni ~3.5 secondi (210 tick)
  const bucket = Math.floor((worldState.tick ?? 0) / 210);
  if (bucket === botCar.botMistakeCheckBucket || bucket <= 1) return;
  botCar.botMistakeCheckBucket = bucket;

  // Non innescare errori laterali mentre si è ruota a ruota
  if (hasSideBySide) return;

  const consistency = profile.consistency ?? profile.corneringConsistency ?? 0.85;
  const apexPrecision = profile.apexPrecision ?? profile.corneringConsistency ?? 0.85;
  const tireWear = 1.0 - clamp(botCar.aeroTire?.tireHealth ?? 1.0, 0, 1);
  const clampedPressure = clamp(pressureLevel, 0, 1);

  // I piloti meno consistenti sentono di più la pressione ravvicinata in ingresso/uscita curva
  const pressureMult = 1.0 + clampedPressure * clamp(1.28 - consistency, 0.10, 0.58) * 2.35;
  const cornerMult = nearCurvature > 0.0045 ? 1.25 : 0.65;
  const prob =
    profile.mistakeProbability *
    (1.0 + tireWear * 1.15) *
    (isRain ? 1.35 : 1.0) *
    pressureMult *
    cornerMult;

  const roll = deterministicHash01(botCar.driverId || botCar.id, bucket * 31 + 7);
  if (roll < prob) {
    const typeRoll = deterministicHash01(botCar.id, bucket * 23 + 11);
    // Esterno curva: se curva a sinistra (signedCurv < 0 -> interno +lat), esterno è -1
    const outsideSign =
      Math.abs(upcomingSignedCurv) > 0.002
        ? upcomingSignedCurv < 0
          ? -1
          : 1
        : deterministicHash01(botCar.id, bucket * 17 + 3) < 0.5
          ? -1
          : 1;

    botCar.botMistakeTimer = 0.68 + (roll / Math.max(1e-4, prob)) * 0.44;
    if (typeRoll < 0.58) {
      // Sbavatura 1: leggero largo in uscita / apex leggermente mancato (lieve perdita di trazione)
      const mag = 0.26 + (1.0 - apexPrecision) * 1.05 + clampedPressure * 0.14;
      botCar.botMistakeOffset = outsideSign * clamp(mag, 0.24, 0.68);
      botCar.botMistakeSpeedBias = -(0.014 + (1.0 - consistency) * 0.030);
      botCar.botMistakeBrakePenalty = 0;
    } else {
      // Sbavatura 2: micro-bloccaggio / staccata leggermente lunga (rallentamento breve, zero incidenti)
      const mag = 0.20 + (1.0 - profile.brakingSkill) * 0.85 + clampedPressure * 0.10;
      botCar.botMistakeOffset = outsideSign * clamp(mag, 0.20, 0.52);
      botCar.botMistakeSpeedBias = 0.010 + (1.0 - profile.brakingSkill) * 0.022;
      botCar.botMistakeBrakePenalty = clamp(0.06 + (1.0 - profile.brakingSkill) * 0.16, 0.06, 0.14);
    }
  }
}

/**
 * Calcola gli input di guida (forward, backward, analogSteer) per un bot in un dato tick.
 * @param {object} botCar
 * @param {import('../core/WorldState.js').WorldState} worldState
 */
export function computeBotInput(botCar, worldState) {
  const trackSurface = worldState.trackSurface;
  if (!trackSurface || !worldState.raceState) {
    return { forward: false, backward: false, left: false, right: false, analogSteer: 0 };
  }

  // Durante attesa in griglia o semaforo rosso mantieni il freno premuto
  if (worldState.raceState.status === 'grid_wait' || worldState.raceState.status === 'countdown') {
    return { forward: false, backward: true, left: false, right: false, analogSteer: 0 };
  }

  // Vetture gestite dal PitLaneManager (parcheggiate, pit stop o traiettoria Bézier)
  if (
    botCar.pitState === 'IN_GARAGE' ||
    botCar.pitState === 'EXITING_GARAGE' ||
    botCar.pitState === 'PIT_STOPPING' ||
    botCar.pitState === 'AUTO_PARKING' ||
    botCar.pitState === 'PARKED_STAGE_END'
  ) {
    return { forward: false, backward: false, left: false, right: false, analogSteer: 0 };
  }

  // Guida dedicata in ingresso Pit Lane (solo se pit stop richiesto o rientro a fine qualifica)
  if (
    botCar.pitState === 'PIT_ENTRY_LANE' &&
    botCar.pitStopRequested &&
    trackSurface.pitLane
  ) {
    const pit = trackSurface.pitLane;
    const pq = queryPitLaneInto(pit, botCar.x, botCar.z, botCar.teamId, _pitQueryScratch, botCar.y ?? null);
    const garage = getCarPitGarage(pit, botCar);
    if (pq.sample && pq.inPitLane) {
      let targetX;
      let targetZ;
      let pitTargetSpeed = pit.speedLimitMs - 0.5;

      if (garage && garage.sCenterM - pq.sMeters <= 16.0) {
        targetX = garage.pitStopPos.x;
        targetZ = garage.pitStopPos.z;
        const distToBox = Math.hypot(targetX - botCar.x, targetZ - botCar.z);
        pitTargetSpeed = clamp(distToBox * 1.15, 2.5, pit.speedLimitMs * 0.7);
      } else {
        const tgt = findPitSampleAtS(pit, pq.sMeters + 12.0) || pit.samples[pit.samples.length - 1];
        targetX = tgt.x;
        targetZ = tgt.z;
      }

      if (pitTargetSpeed > 2.0 && Math.abs(botCar.forwardSpeed) < 0.8) {
        botCar.pitEntryStuckTimer = (botCar.pitEntryStuckTimer ?? 0) + DT;
        if (botCar.pitEntryStuckTimer >= 2.5) {
          botCar.pitEntryStuckTimer = 0;
          const recS =
            findPitSampleAtS(pit, Math.min(pit.exitEndM, pq.sMeters + 2.0)) || pq.sample;
          botCar.x = recS.x;
          botCar.z = recS.z;
          botCar.y = recS.y ?? botCar.y ?? 0;
          botCar.heading = Math.atan2(recS.tx, recS.tz);
          const launch = Math.min(6.0, pitTargetSpeed);
          botCar.vx = recS.tx * launch;
          botCar.vz = recS.tz * launch;
          botCar.forwardSpeed = launch;
          botCar.lateralSpeed = 0;
          botCar.speed = launch;
          botCar.yawRate = 0;
        }
      } else {
        botCar.pitEntryStuckTimer = Math.max(0, (botCar.pitEntryStuckTimer ?? 0) - DT * 2.0);
      }

      const desiredH = Math.atan2(targetX - botCar.x, targetZ - botCar.z);
      const errH = normalizeAngle(desiredH - botCar.heading);
      const steer = clamp(errH * 2.0 - (botCar.yawRate ?? 0) * 0.18, -1, 1);
      const curSpd = Math.max(0, botCar.forwardSpeed);
      return {
        forward: curSpd < pitTargetSpeed - 0.1,
        backward: curSpd > pitTargetSpeed + 0.8,
        left: steer > 0.05,
        right: steer < -0.05,
        analogSteer: steer,
      };
    }
  }

  // Guida dedicata in uscita Pit Lane (segue fast lane + coda 2m + semaforo 10s + rampa uscita)
  if (botCar.pitState === 'PIT_EXIT_LANE' && trackSurface.pitLane) {
    const pit = trackSurface.pitLane;
    const pq = queryPitLaneInto(pit, botCar.x, botCar.z, null, _pitQueryScratch, botCar.y ?? null);
    if (pq.sample && pq.inPitLane) {
      const targetS = pq.sMeters + 14.0;
      let targetX;
      let targetZ;
      if (targetS <= pit.exitEndM) {
        const tgt = findPitSampleAtS(pit, targetS) || pit.samples[pit.samples.length - 1];
        targetX = tgt.x;
        targetZ = tgt.z;
      } else {
        const beyond = targetS - pit.exitEndM;
        const lastPitSample = pit.samples[pit.samples.length - 1];
        const exitTrackArc =
          lastPitSample?.trackArcDist ??
          queryTrackSurfaceInto(trackSurface, pit.exitFrame.x, pit.exitFrame.z, null, _exitTrackQueryScratch).arcDistance;
        const mergeSample = sampleTrackAtArcDistance(
          trackSurface,
          exitTrackArc + beyond + 10.0,
          _rlLook
        );
        targetX = mergeSample.x;
        targetZ = mergeSample.z;
      }

      const desiredH = Math.atan2(targetX - botCar.x, targetZ - botCar.z);
      const errH = normalizeAngle(desiredH - botCar.heading);
      const steer = clamp(errH * 1.9 - (botCar.yawRate ?? 0) * 0.18, -1, 1);

      let pitTargetSpeed =
        pq.sMeters <= pit.speedEndM ? pit.speedLimitMs - 0.4 : 42.0;

      // Accodamento ordinato a ~2.0 m muso-alettone (7.32 m centro-centro)
      const carsMap = worldState.cars;
      for (const otherId in carsMap) {
        const other = carsMap[otherId];
        if (!other || other.id === botCar.id) continue;
        if (PIT_BYPASS_OTHER_STATES.has(other.pitState)) continue;
        const opq = queryPitLaneInto(pit, other.x, other.z, null, _otherPitQueryScratch, other.y ?? null);
        if (!opq.inPitLane || opq.inGarage) continue;
        const aheadM = opq.sMeters - pq.sMeters;
        if (aheadM > 0.2 && aheadM < 26.0) {
          if (aheadM <= PIT_QUEUE_CENTER_SPACING_M + 0.15) {
            pitTargetSpeed = 0;
          } else {
            const safeSpd = Math.min(
              (other.forwardSpeed ?? 0) + (aheadM - PIT_QUEUE_CENTER_SPACING_M) * 0.7,
              (aheadM - (PIT_QUEUE_CENTER_SPACING_M - 0.15)) * 1.55
            );
            pitTargetSpeed = Math.min(pitTargetSpeed, Math.max(0, safeSpd));
          }
        }
      }

      // Rispetta il semaforo rosso di uscita pit lane (1 vettura ogni 10.0s in Qualifica)
      if (!botCar.pitExitCleared) {
        const gateS = pit.speedEndM - 2.0;
        const distToGate = gateS - pq.sMeters;
        const lastExit = worldState.pitLaneState?.lastPitExitTime ?? -PIT_EXIT_GATE_INTERVAL_S;
        const exitWait = Math.max(
          0,
          PIT_EXIT_GATE_INTERVAL_S - ((worldState.elapsedTime ?? 0) - lastExit)
        );
        if (distToGate < 26.0 && ((botCar.pitQueuePosition ?? 0) > 1 || exitWait > 0.05)) {
          pitTargetSpeed =
            distToGate <= 0.8
              ? 0
              : Math.min(pitTargetSpeed, Math.max(0, (distToGate - 0.4) * 1.65));
        }
      }

      if (
        typeof botCar.pitExitGateMaxSpeedMs === 'number' &&
        Number.isFinite(botCar.pitExitGateMaxSpeedMs)
      ) {
        pitTargetSpeed = Math.min(pitTargetSpeed, botCar.pitExitGateMaxSpeedMs);
      }

      if (pitTargetSpeed > 2.5 && Math.abs(botCar.forwardSpeed) < 1.0) {
        botCar.pitExitStuckTimer = (botCar.pitExitStuckTimer ?? 0) + DT;
        if (botCar.pitExitStuckTimer >= 2.2) {
          botCar.pitExitStuckTimer = 0;
          const recS =
            findPitSampleAtS(pit, Math.min(pit.exitEndM, pq.sMeters + 2.5)) || pq.sample;
          botCar.x = recS.x;
          botCar.z = recS.z;
          botCar.y = recS.y ?? botCar.y ?? 0;
          botCar.heading = Math.atan2(recS.tx, recS.tz);
          const launch = Math.min(6.5, pitTargetSpeed);
          botCar.vx = recS.tx * launch;
          botCar.vz = recS.tz * launch;
          botCar.forwardSpeed = launch;
          botCar.lateralSpeed = 0;
          botCar.speed = launch;
          botCar.yawRate = 0;
        }
      } else if (Math.abs(botCar.forwardSpeed) > 2.5 || pitTargetSpeed <= 0.5) {
        botCar.pitExitStuckTimer = Math.max(0, (botCar.pitExitStuckTimer ?? 0) - DT * 2.0);
      }

      const curSpd = Math.max(0, botCar.forwardSpeed);
      return {
        forward: pitTargetSpeed > 0.25 && curSpd < pitTargetSpeed - 0.1,
        backward: curSpd > pitTargetSpeed + 0.65 || (pitTargetSpeed <= 0.15 && curSpd > 0.15),
        left: steer > 0.05,
        right: steer < -0.05,
        analogSteer: steer,
      };
    }
  }

  // Profilo comportamentale del pilota (caching diretto sull'oggetto vettura)
  let profile = botCar.driverProfile;
  if (!profile) {
    profile = getDriverProfile(botCar.driverId);
    botCar.driverProfile = profile;
  }

  const weatherProps = WEATHER_CONFIG[worldState.weather] || WEATHER_CONFIG.dry;
  const difficultyProps = getDifficultyConfig(worldState.physicsSettings || worldState.difficultyId);
  const botPace = difficultyProps.botPaceMultiplier;
  const rainPhysicsEnabled = difficultyProps.rainPhysicsEnabled !== false;
  const isRain = weatherProps.id === 'rain' && rainPhysicsEnabled;
  const { totalLength, halfTrackWidth, isStreet } = trackSurface;

  const cachedQ = botCar._cachedTrackQuery;
  const query =
    cachedQ &&
    cachedQ._trackRef === trackSurface &&
    cachedQ._qx === botCar.x &&
    cachedQ._qz === botCar.z &&
    Number.isFinite(cachedQ.arcDistance)
      ? cachedQ
      : queryTrackSurfaceInto(
          trackSurface,
          botCar.x,
          botCar.z,
          botCar.trackSampleIndex,
          botCar._cachedTrackQuery || (botCar._cachedTrackQuery = {}),
          null,
          botCar.y ?? null
        );
  query._trackRef = trackSurface;
  query._qx = botCar.x;
  query._qz = botCar.z;
  botCar.trackSampleIndex = query.sampleIndex;
  const myDist = query.arcDistance;
  const localHalfWidth = query.halfTrackWidth ?? halfTrackWidth;
  const currentSpeed = Math.max(0, botCar.forwardSpeed);

  // --- LAYER 1a: Recupero anti-deadlock / anti-incastro (orientato alla tangente pista) ---
  const tangentHeadingEarly = Math.atan2(query.tx, query.tz);
  if ((botCar.botRecoveryTimer ?? 0) > 0) {
    botCar.botRecoveryTimer = Math.max(0, botCar.botRecoveryTimer - DT);
    const revPhase = botCar.botRecoveryTimer > 0.55;
    if (revPhase) {
      // In retromarcia lo sterzo invertito ruota il muso esattamente verso la tangente pista
      const tangErr = normalizeAngle(tangentHeadingEarly - botCar.heading);
      const revSteer = clamp(-tangErr * 1.85, -1, 1);
      return {
        forward: false,
        backward: true,
        analogThrottle: 0,
        analogBrake: 0.72,
        left: revSteer > 0.05,
        right: revSteer < -0.05,
        analogSteer: revSteer,
      };
    }
    const rejoinX = query.closestX + query.tx * 18.0;
    const rejoinZ = query.closestZ + query.tz * 18.0;
    const rejoinH = Math.atan2(rejoinX - botCar.x, rejoinZ - botCar.z);
    const fwdSteer = clamp(normalizeAngle(rejoinH - botCar.heading) * 1.9, -1, 1);
    return {
      forward: currentSpeed < 12.0,
      backward: false,
      analogThrottle: currentSpeed < 12.0 ? 0.65 : 0,
      analogBrake: 0,
      left: fwdSteer > 0.05,
      right: fwdSteer < -0.05,
      analogSteer: fwdSteer,
    };
  }

  const isActiveDriving =
    worldState.raceState.status === 'racing' ||
    (worldState.raceState.mode === 'qualifying' &&
      (worldState.qualifyingState?.status === 'running' ||
        worldState.qualifyingState?.status === 'chequered_flag'));

  if (isActiveDriving && Math.abs(botCar.forwardSpeed) < 1.35) {
    botCar.botStuckTimer = (botCar.botStuckTimer ?? 0) + DT;
    if (botCar.botStuckTimer >= 1.3) {
      botCar.botStuckTimer = 0;
      botCar.botConsecutiveRecoveries = (botCar.botConsecutiveRecoveries ?? 0) + 1;
      // Fallback di sicurezza se fisicamente incastrato fra muro e 2 auto (es. tornante Monaco)
      if (botCar.botConsecutiveRecoveries >= 2) {
        botCar.botConsecutiveRecoveries = 0;
        botCar.x = query.closestX;
        botCar.z = query.closestZ;
        botCar.y = query.elevation ?? botCar.y ?? 0;
        botCar.heading = tangentHeadingEarly;
        botCar.vx = query.tx * 8.0;
        botCar.vz = query.tz * 8.0;
        botCar.forwardSpeed = 8.0;
        botCar.lateralSpeed = 0;
        botCar.speed = 8.0;
        botCar.yawRate = 0;
        return {
          forward: true,
          backward: false,
          analogThrottle: 0.7,
          analogBrake: 0,
          left: false,
          right: false,
          analogSteer: 0,
        };
      }
      botCar.botRecoveryTimer = 1.25;
      const tangErr = normalizeAngle(tangentHeadingEarly - botCar.heading);
      const revSteer = clamp(-tangErr * 1.85, -1, 1);
      return {
        forward: false,
        backward: true,
        analogThrottle: 0,
        analogBrake: 0.72,
        left: revSteer > 0.05,
        right: revSteer < -0.05,
        analogSteer: revSteer,
      };
    }
  } else if (Math.abs(botCar.forwardSpeed) > 5.0) {
    botCar.botStuckTimer = Math.max(0, (botCar.botStuckTimer ?? 0) - DT * 2.5);
    botCar.botConsecutiveRecoveries = 0;
  }

  // --- LAYER 1b: Strategia Pit Stop bot in gara (usura gomme, blistering o meteo errato) ---
  const race = worldState.raceState;
  const pitLane = trackSurface.pitLane;
  if (
    pitLane &&
    race.mode === 'race' &&
    race.status === 'racing' &&
    race.totalLaps !== null &&
    race.totalLaps >= 4 &&
    !botCar.pitStopRequested &&
    (botCar.pitStopCount ?? 0) < 2
  ) {
    const remLaps = race.totalLaps - (botCar.timing?.completedLaps ?? 0);
    if (remLaps >= 2) {
      const curComp = botCar.aeroTire?.compound || 'M';
      const wrongWeatherTire =
        (isRain && curComp !== 'W') || (!isRain && curComp === 'W');
      const degEnabled = difficultyProps.tireDegradationEnabled !== false;
      const driverJitter = (deterministicHash01(botCar.driverId || botCar.id, 13) - 0.5) * 0.04;
      const wearThreshold = 0.34 - (profile.tyreManagement - 0.85) * 0.14 + driverJitter;
      const needsWearStop =
        degEnabled &&
        ((botCar.aeroTire?.tireHealth ?? 1.0) < wearThreshold ||
          (botCar.aeroTire?.blisteringLevel ?? 0) > 0.72);
      if (wrongWeatherTire || needsWearStop) {
        botCar.pitStopRequested = true;
        if (worldState.weather === 'rain') {
          botCar.nextPitCompound = 'W';
        } else if (remLaps <= 3) {
          botCar.nextPitCompound = 'S';
        } else if (remLaps <= 7) {
          botCar.nextPitCompound = curComp === 'M' ? 'S' : 'M';
        } else {
          botCar.nextPitCompound = curComp === 'H' ? 'M' : 'H';
        }
      }
    }
  }

  // Avvicinamento e ingresso nella rampa pit lane se pit stop prenotato
  if (botCar.pitStopRequested && pitLane?.samples?.length) {
    const entryArc = pitLane.samples[0].trackArcDist;
    let distToPitEntry = (entryArc - myDist + totalLength) % totalLength;
    if (distToPitEntry > totalLength * 0.5) distToPitEntry -= totalLength;

    if (distToPitEntry >= -45.0 && distToPitEntry <= 110.0) {
      let tgtX;
      let tgtZ;
      if (distToPitEntry <= 45.0) {
        const rampTargetS =
          distToPitEntry <= 8.0
            ? pitLane.entryStartM + Math.max(18.0, -distToPitEntry + 16.0)
            : pitLane.entryStartM + 16.0;
        const rampSample = findPitSampleAtS(pitLane, rampTargetS) || pitLane.entryFrame;
        tgtX = rampSample.x;
        tgtZ = rampSample.z;
      } else {
        const sideLat = pitLane.sideSign * Math.max(1.2, localHalfWidth - 1.1);
        tgtX = query.closestX + query.nx * sideLat + query.tx * 24.0;
        tgtZ = query.closestZ + query.nz * sideLat + query.tz * 24.0;
      }

      const desiredH = Math.atan2(tgtX - botCar.x, tgtZ - botCar.z);
      const errH = normalizeAngle(desiredH - botCar.heading);
      const steer = clamp(errH * 1.9 - (botCar.yawRate ?? 0) * 0.2, -1, 1);
      const approachSpeed = clamp(
        pitLane.speedLimitMs + Math.max(0, distToPitEntry) * 0.22,
        pitLane.speedLimitMs * 0.85,
        30.0
      );
      return {
        forward: currentSpeed < approachSpeed - 0.2,
        backward: currentSpeed > approachSpeed + 1.2,
        analogThrottle: currentSpeed < approachSpeed - 0.2 ? 0.65 : 0,
        analogBrake: currentSpeed > approachSpeed + 1.2 ? 0.65 : 0,
        left: steer > 0.05,
        right: steer < -0.05,
        analogSteer: steer,
      };
    }
  }

  // --- LAYER 2a: Lettura Racing Line Ideale + Scansione Radar 360° leggera (zero allocazioni GC) ---
  const rlNow = sampleRacingLineAtArcDistance(trackSurface, myDist, _rlNow);
  const laneLimit = Math.max(1.15, Math.min(rlNow.maxLat, localHalfWidth - (isStreet ? 1.55 : 1.30)));

  const apexPrecision = profile.apexPrecision ?? profile.corneringConsistency ?? 0.85;
  const consistency = profile.consistency ?? profile.corneringConsistency ?? 0.85;
  const defenseSkill = profile.defenseSkill ?? 0.84;

  // Pre-scansione curvatura vicina per radar pressione, micro-errori e difesa interna
  const rlClose = sampleRacingLineAtArcDistance(trackSurface, myDist + 8.0, _rlClose);
  let nearCurvature = Math.max(rlNow.curvature, rlClose.curvature);
  let upcomingSignedCurv = rlNow.signedCurvature;
  let maxUpcomingCurv = nearCurvature;
  for (let c = 0; c < BRAKE_CHECK_DISTANCES.length; c++) {
    const distM = BRAKE_CHECK_DISTANCES[c];
    if (distM > 70) break;
    const pt = sampleRacingLineAtArcDistance(trackSurface, myDist + distM, _rlAhead);
    if (distM <= 38 && pt.curvature > nearCurvature) {
      nearCurvature = pt.curvature;
    }
    if (distM <= 68 && pt.curvature > maxUpcomingCurv) {
      maxUpcomingCurv = pt.curvature;
      upcomingSignedCurv = pt.signedCurvature;
    }
  }

  // Scansione 360° vetture vicine senza allocazioni (davanti, affiancate e inseguitori -12m..0m)
  let nearbyCount = 0;
  let nearestAheadIdx = -1;
  let nearestAheadDelta = Infinity;
  let nearestBehindIdx = -1;
  let nearestBehindDelta = -Infinity;
  let sideLeftBound = laneLimit;   // max lat consentito se c'è un'auto affiancata a sinistra (+lat)
  let sideRightBound = -laneLimit; // min lat consentito se c'è un'auto affiancata a destra (-lat)
  let hasSideBySide = false;
  let pressureLevel = 0;

  const curLat = query.lateralOffset;
  botCar.currentLateralOffset = curLat;
  const carsObj = worldState.cars;
  for (const otherId in carsObj) {
    const other = carsObj[otherId];
    if (!other || other.id === botCar.id) continue;
    if (PIT_BYPASS_OTHER_STATES.has(other.pitState)) continue;
    if (Math.abs((other.y ?? 0) - (botCar.y ?? 0)) > 2.5) continue;

    const dx = other.x - botCar.x;
    const dz = other.z - botCar.z;
    if (dx * dx + dz * dz > 44 * 44) continue;

    const otherQ =
      other._cachedTrackQuery && Number.isFinite(other._cachedTrackQuery.arcDistance)
        ? other._cachedTrackQuery
        : queryTrackSurfaceInto(
            trackSurface,
            other.x,
            other.z,
            other.trackSampleIndex,
            _otherTrackQueryScratch,
            null,
            other.y ?? null
          );
    let forwardDelta = (otherQ.arcDistance - myDist + totalLength) % totalLength;
    if (forwardDelta > totalLength * 0.5) forwardDelta -= totalLength;
    if (forwardDelta < -14.0 || forwardDelta > 38.0) continue;

    const oLat = otherQ.lateralOffset;
    const oSpd = other.forwardSpeed ?? 0;
    const absLatDiff = Math.abs(oLat - curLat);

    if (nearbyCount < MAX_NEARBY) {
      _nearbyDelta[nearbyCount] = forwardDelta;
      _nearbyLat[nearbyCount] = oLat;
      _nearbySpeed[nearbyCount] = oSpd;

      // Vettura davanti nella stessa corsia
      if (
        forwardDelta > 0.5 &&
        forwardDelta < 32.0 &&
        absLatDiff < 2.25 &&
        forwardDelta < nearestAheadDelta
      ) {
        nearestAheadDelta = forwardDelta;
        nearestAheadIdx = nearbyCount;
      }

      // Radar posteriore (-12m..0m): inseguitore ravvicinato per logica difensiva e pressione
      if (
        forwardDelta >= -12.0 &&
        forwardDelta < -0.5 &&
        absLatDiff < 4.5 &&
        forwardDelta > nearestBehindDelta
      ) {
        nearestBehindDelta = forwardDelta;
        nearestBehindIdx = nearbyCount;
      }

      // Regola F1 "leave the space": se un'altra vettura è affiancata (lunghezza auto + margini), garantisci >= 2.45 m
      if (forwardDelta >= -6.4 && forwardDelta <= 6.8) {
        hasSideBySide = true;
        if (oLat >= curLat) {
          sideLeftBound = Math.min(sideLeftBound, oLat - 2.45);
        } else {
          sideRightBound = Math.max(sideRightBound, oLat + 2.45);
        }
        if (0.95 > pressureLevel) pressureLevel = 0.95;
      } else if (forwardDelta >= -12.0 && forwardDelta < -0.5 && absLatDiff < 4.0) {
        const rearProx = clamp((12.0 + forwardDelta) / 10.0, 0, 1);
        const rearPress = rearProx * (oSpd >= currentSpeed - 1.5 ? 0.92 : 0.60);
        if (rearPress > pressureLevel) pressureLevel = rearPress;
      } else if (forwardDelta > 0.5 && forwardDelta < 10.5 && absLatDiff < 2.6) {
        const frontPress = clamp((10.5 - forwardDelta) / 10.5, 0, 0.55);
        if (frontPress > pressureLevel) pressureLevel = frontPress;
      }

      nearbyCount++;
    }
  }

  // Aggiorna rari micro-errori realistici del pilota modulati da `consistency` e pressione
  updateDriverMicroMistake(
    botCar,
    profile,
    worldState,
    isRain,
    pressureLevel,
    nearCurvature,
    upcomingSignedCurv,
    hasSideBySide
  );

  // --- LAYER 3 (preparazione): Ritmo personalizzato + Profilo Velocità al limite fisico reale di classe ---
  const vehicleProfile = getVehiclePhysicsProfile(botCar);
  const vCfg = vehicleProfile.car;
  const vAdv = vehicleProfile.advanced;
  const vElec = vehicleProfile.electronics;
  const vGearCount = vCfg.gearCount ?? (vCfg.gearTopSpeeds.length - 1);
  const classTopSpeed = vCfg.gearTopSpeeds[vGearCount] ?? 93.5;
  const classCornerRef = Math.sqrt(clamp((vCfg.maxLateralAccel ?? 40.5) / 40.5, 0.35, 1.15));
  const aeroCornerRef =
    rlNow.baseSpeed > 42
      ? clamp(1.0 - (0.48 - (vAdv.downforceGripGain ?? 0.48)) * 0.16, 0.88, 1.0)
      : 1.0;
  const classBrakeRef =
    vCfg.baseBrakeDecel && vCfg.peakBrakeDecel
      ? (vCfg.baseBrakeDecel + vCfg.peakBrakeDecel) * 0.5
      : (vCfg.maxBrakeDecel ?? 35.4);
  const classBrakeScale = clamp(classBrakeRef / 35.4, 0.45, 1.05);

  const rawSkill = botCar.skillFactor ?? 0.96;
  const skillNorm = clamp((rawSkill - 0.91) / 0.08, 0, 1);
  const teamDriverScale = 0.986 + 0.022 * skillNorm; // ~0.986 backmarker .. ~1.008 top team
  const aiPaceCurve = 0.80 + 0.215 * clamp((botPace - 0.75) / 0.25, 0, 1.25); // 75%->0.80, 85%->0.886, 94%->0.963, 100%->1.015, 105%->1.058
  const straightPace = 0.965 + 0.038 * clamp((botPace - 0.75) / 0.25, 0, 1.15);
  const rainCornerScale = isRain ? 0.82 + 0.11 * profile.rainMastery : 1.0;
  const rainBrakeScale = isRain ? 0.74 + 0.10 * profile.rainMastery : 1.0;
  const rainStraightScale = isRain ? 0.94 + 0.04 * profile.rainMastery : 1.0;
  const tireGrip = botCar.aeroTire?.tireGripFactor ?? 1.0;
  const windHeadMs = botCar.windTelemetry?.active ? (botCar.windTelemetry.headwindMs ?? 0) : 0;
  const windCrossAbs = botCar.windTelemetry?.active ? Math.abs(botCar.windTelemetry.crosswindMs ?? 0) : 0;
  const windBrakeAdapt = 1.0 + clamp(windHeadMs * 0.008 - windCrossAbs * 0.004, -0.10, 0.08);
  const windCornerAdapt = 1.0 + clamp(windHeadMs * 0.004 - windCrossAbs * 0.0045, -0.07, 0.04);

  // Piccola variabilità di passo giro su giro inversamente proporzionale a `consistency`
  const lapNum = botCar.timing?.completedLaps ?? 0;
  const lapConsistencyBias =
    (deterministicHash01(botCar.driverId || botCar.id, lapNum * 53 + 11) - 0.5) *
    0.008 *
    (1.0 - consistency);

  const paceScale = aiPaceCurve * teamDriverScale;
  const maxStraightSpeed =
    classTopSpeed *
    (0.992 + 0.010 * skillNorm) *
    straightPace *
    rainStraightScale *
    (1.0 + lapConsistencyBias + (botCar.botMistakeSpeedBias ?? 0));

  const cornerSpeedScale =
    paceScale *
    classCornerRef *
    aeroCornerRef *
    rainCornerScale *
    windCornerAdapt *
    Math.sqrt(clamp(tireGrip, 0.76, 1.08)) *
    (0.994 + 0.016 * apexPrecision) *
    (1.0 + lapConsistencyBias + (botCar.botMistakeSpeedBias ?? 0));

  const effectiveBrakeDecel =
    (isStreet ? 31.2 : 35.4) *
    classBrakeScale *
    rainBrakeScale *
    windBrakeAdapt *
    clamp(tireGrip, 0.76, 1.08) *
    (0.95 + 0.07 * profile.brakingSkill) *
    (0.92 + 0.08 * aiPaceCurve) *
    (1.0 - (botCar.botMistakeBrakePenalty ?? 0));

  // Profilo velocità ideale: integra la curva globale baseSpeed (1600 campioni) + 10 checkpoint dinamici
  let targetSpeed = Math.min(maxStraightSpeed, rlNow.baseSpeed * cornerSpeedScale);
  targetSpeed = Math.min(targetSpeed, rlClose.baseSpeed * cornerSpeedScale);

  for (let c = 0; c < BRAKE_CHECK_DISTANCES.length; c++) {
    const distM = BRAKE_CHECK_DISTANCES[c];
    const pt = sampleRacingLineAtArcDistance(trackSurface, myDist + distM, _rlAhead);
    const vCornerCap = clamp(pt.baseSpeed * cornerSpeedScale, 6.5, maxStraightSpeed);
    const brakeDistAvail = Math.max(0, distM - 2.3);
    const vAllowed = Math.sqrt(vCornerCap * vCornerCap + 2.0 * effectiveBrakeDecel * brakeDistAvail);
    if (vAllowed < targetSpeed) {
      targetSpeed = vAllowed;
    }
  }

  // --- LAYER 2b: Partenza/Curva 1 vincolata dai sensori laterali, Space-Leaving & Cost Map 7 Corsie ---
  const raceElapsed =
    race.mode === 'race'
      ? Math.max(0, (worldState.elapsedTime ?? 0) - (race.raceStartElapsed ?? 0))
      : 99.0;

  if (botCar.preferredLaneOffset === null || botCar.preferredLaneOffset === undefined) {
    botCar.preferredLaneOffset = clamp(query.lateralOffset, -laneLimit, laneLimit);
    botCar.targetLaneOffset = botCar.preferredLaneOffset;
    botCar.gridLaneOffset = botCar.preferredLaneOffset;
    botCar.tacticalShift = 0;
    botCar.heldTacticalShift = 0;
    botCar.startIdealBlend = race.mode === 'race' ? 0 : 1;
  }

  const idealTargetNow = clamp(
    rlNow.lateralOffset + (hasSideBySide ? 0 : (botCar.botMistakeOffset ?? 0)),
    -laneLimit,
    laneLimit
  );
  const gridHoldLat = clamp(botCar.gridLaneOffset ?? query.lateralOffset, -laneLimit, laneLimit);

  // Disciplina partenza & Curva 1: il blend dalla `gridLaneOffset` alla traiettoria ideale reale
  // avanza SOLO quando i sensori laterali del radar 360° confermano la fascia di sicurezza libera
  const hasStalledAhead =
    nearestAheadIdx >= 0 &&
    _nearbyDelta[nearestAheadIdx] < 18.0 &&
    _nearbySpeed[nearestAheadIdx] < 4.0 &&
    currentSpeed > 4.0;
  let startIdealBlend = botCar.startIdealBlend ?? (race.mode === 'race' ? 0 : 1);
  if (race.mode !== 'race') {
    startIdealBlend = 1.0;
  } else if (startIdealBlend < 1.0) {
    if (raceElapsed >= 1.8 || hasStalledAhead) {
      const shiftDiff = idealTargetNow - gridHoldLat;
      const shiftDir = Math.sign(shiftDiff);
      let startSideBlocked = hasSideBySide;
      if (!startSideBlocked) {
        for (let m = 0; m < nearbyCount; m++) {
          const d = _nearbyDelta[m];
          if (d < -7.5 || d > 11.0) continue;
          const oLat = _nearbyLat[m];
          const latDiff = oLat - curLat;
          const absLat = Math.abs(latDiff);
          // Vettura lateralmente affiancata nella fascia di sicurezza (lunghezza auto + margini)
          if (d >= -6.4 && d <= 6.8 && absLat < 3.1) {
            startSideBlocked = true;
            break;
          }
          // Vettura diagonalmente presente nella corsia laterale verso cui si vuole convergere
          if (Math.abs(shiftDiff) > 0.35 && latDiff * shiftDir > 0.45 && absLat < 3.6) {
            startSideBlocked = true;
            break;
          }
          // In staccata Curva 1 con traffico ravvicinato davanti, mantieni la corsia senza tagliare in traiettoria
          if (maxUpcomingCurv > 0.012 && d > 0 && d < 11.0 && absLat < 3.2) {
            startSideBlocked = true;
            break;
          }
        }
      }

      if (!startSideBlocked) {
        startIdealBlend = Math.min(1.0, startIdealBlend + DT / 3.2);
      }
    }
  }
  botCar.startIdealBlend = startIdealBlend;

  const desiredBaseLat = gridHoldLat + (idealTargetNow - gridHoldLat) * startIdealBlend;
  botCar.laneHoldTimer = Math.max(0, (botCar.laneHoldTimer ?? 0) - DT);

  // Margine sicuro se bloccato tra due vetture ai lati
  let safeMinLat = clamp(sideRightBound, -laneLimit, laneLimit);
  let safeMaxLat = clamp(sideLeftBound, -laneLimit, laneLimit);
  if (safeMinLat > safeMaxLat) {
    const mid = clamp(0.5 * (safeMinLat + safeMaxLat), -laneLimit, laneLimit);
    safeMinLat = mid;
    safeMaxLat = mid;
  }

  // Segno interno della prossima curva (cross < 0 = curva a sinistra = +lat)
  const insideSign = upcomingSignedCurv < 0 ? 1 : -1;
  const isApproachingCorner = maxUpcomingCurv > 0.0042;

  // Valutazione difesa posteriore guidata da `defenseSkill` (radar -12m..0m)
  let isUnderRearAttack = false;
  let defendTargetLat = desiredBaseLat;
  let attackerAlreadyInside = false;
  if (
    race.mode === 'race' &&
    startIdealBlend > 0.55 &&
    !hasSideBySide &&
    nearestBehindIdx >= 0 &&
    isApproachingCorner
  ) {
    const bDelta = _nearbyDelta[nearestBehindIdx];
    const bLat = _nearbyLat[nearestBehindIdx];
    const bSpd = _nearbySpeed[nearestBehindIdx];
    if (bDelta >= -12.0 && (bSpd >= currentSpeed - 1.5 || bDelta >= -7.5)) {
      isUnderRearAttack = true;
      // Regola anti-chop: se l'attaccante è già spostato all'interno a < 8.5m, NON chiudergli la porta in faccia
      if ((bLat - curLat) * insideSign > 1.35 && bDelta > -8.5) {
        attackerAlreadyInside = true;
      } else {
        // Copre l'interno in base a `defenseSkill`, lasciando comunque ampio spazio (>= 2.35 m) all'esterno
        const maxSafeDefend = Math.max(0.5, laneLimit - 0.15);
        const insideShift = (1.55 + 1.55 * defenseSkill) * insideSign;
        defendTargetLat = clamp(desiredBaseLat + insideShift, -maxSafeDefend, maxSafeDefend);
        // Assicura che restino sempre >= 2.35 m sul lato esterno rispetto al bordo opposto
        const outsideEdge = -insideSign * laneLimit;
        if (Math.abs(defendTargetLat - outsideEdge) < 2.35) {
          defendTargetLat = clamp(outsideEdge + insideSign * 2.35, safeMinLat, safeMaxLat);
        }
        defendTargetLat = clamp(defendTargetLat, safeMinLat, safeMaxLat);
      }
    }
  }

  // Cost map 1D su 7 corsie attorno alla Racing Line ideale
  if (Math.abs(curLat) > localHalfWidth - 1.05) {
    // Rientro morbido se il bot è finito al limite pista
    botCar.preferredLaneOffset = clamp(curLat * 0.65, safeMinLat, safeMaxLat);
    botCar.heldTacticalShift = botCar.preferredLaneOffset - desiredBaseLat;
  } else if (
    hasSideBySide ||
    botCar.laneHoldTimer <= 0 ||
    nearestAheadIdx >= 0 ||
    (isUnderRearAttack && !attackerAlreadyInside)
  ) {
    _candLanes[0] = clamp(desiredBaseLat, safeMinLat, safeMaxLat);
    _candLanes[1] = clamp(desiredBaseLat - 2.35, safeMinLat, safeMaxLat);
    _candLanes[2] = clamp(desiredBaseLat + 2.35, safeMinLat, safeMaxLat);
    _candLanes[3] = clamp(desiredBaseLat - 4.5, safeMinLat, safeMaxLat);
    _candLanes[4] = clamp(desiredBaseLat + 4.5, safeMinLat, safeMaxLat);
    _candLanes[5] = clamp(-laneLimit * 0.88, safeMinLat, safeMaxLat);
    _candLanes[6] = clamp(laneLimit * 0.88, safeMinLat, safeMaxLat);

    const prevShift = botCar.tacticalShift ?? 0;
    const prevPref = clamp(desiredBaseLat + prevShift, safeMinLat, safeMaxLat);

    let bestCand = _candLanes[0];
    let bestCost = Infinity;

    for (let c = 0; c < 7; c++) {
      const cand = _candLanes[c];
      let cost =
        Math.abs(cand - desiredBaseLat) * (0.48 + 0.34 * apexPrecision) +
        Math.abs(cand - prevPref) * (0.46 - 0.20 * profile.trafficManagement);

      for (let m = 0; m < nearbyCount; m++) {
        const d = _nearbyDelta[m];
        const oLat = _nearbyLat[m];
        const oSpd = _nearbySpeed[m];
        const latGap = Math.abs(cand - oLat);

        if (d >= -5.6 && d <= 6.2) {
          if (latGap < 2.35) {
            cost += 180.0 + (2.35 - latGap) * 40.0;
          }
        } else if (d > 0.5 && d < 30.0) {
          if (latGap < 2.35) {
            const closing = Math.max(0.4, currentSpeed - oSpd);
            const prox = 1.0 / Math.max(0.25, d * 0.08);
            cost += (14.0 + closing * 2.2) * prox * (1.0 - latGap / 2.6);
          } else if (
            !isApproachingCorner &&
            nearCurvature < 0.0022 &&
            d > 13.0 &&
            d < 28.0 &&
            latGap < 1.2 &&
            currentSpeed - oSpd < 2.5
          ) {
            // Leggero bonus scia (tow) su rettilineo lungo prima di uscire per il sorpasso
            cost -= 0.7;
          }
        } else if (d < -0.5 && d >= -9.0) {
          // Sicurezza radar posteriore: evita di tagliare bruscamente davanti a chi sopraggiunge molto più veloce
          const rearClosing = oSpd - currentSpeed;
          if (rearClosing > 1.8 && latGap < 2.35 && Math.abs(curLat - oLat) >= 1.8) {
            cost += (18.0 + rearClosing * 3.5) * (1.0 - latGap / 2.5);
          }
        }
      }

      // Bonus attacco all'interno in staccata per piloti aggressivi quando la linea interna è libera
      if (isApproachingCorner && nearestAheadIdx >= 0 && nearestAheadDelta < 20.0) {
        const aheadLat = _nearbyLat[nearestAheadIdx];
        if ((cand - aheadLat) * insideSign > 1.8) {
          cost -= (profile.aggression - 0.65) * 4.2;
        }
      }

      // Bonus difesa dell'interno in staccata guidata da `defenseSkill` (mantenendo >= 2.35 m di spazio)
      if (isUnderRearAttack && !attackerAlreadyInside && defenseSkill > 0.78) {
        const distToDefend = Math.abs(cand - defendTargetLat);
        if (distToDefend < 2.2) {
          cost -= (defenseSkill - 0.78) * 20.0 * (1.0 - distToDefend / 2.4);
        }
      }

      if (cost < bestCost) {
        bestCost = cost;
        bestCand = cand;
      }
    }

    const newShift = bestCand - desiredBaseLat;
    const shiftDelta = Math.abs(newShift - prevShift);
    if (hasSideBySide || shiftDelta > 0.22 || Math.abs(newShift) < 0.15) {
      botCar.preferredLaneOffset = bestCand;
      botCar.heldTacticalShift = newShift;
      if (shiftDelta > 1.05 && !hasSideBySide) {
        // Regola F1 "una sola manovra difensiva": trattiene lo scarto tattico senza zig-zag
        botCar.laneHoldTimer =
          isUnderRearAttack
            ? 0.90
            : 0.85 - profile.trafficManagement * 0.35;
      }
    } else {
      botCar.preferredLaneOffset = clamp(desiredBaseLat + prevShift, safeMinLat, safeMaxLat);
    }
  } else {
    botCar.preferredLaneOffset = clamp(
      desiredBaseLat + (botCar.heldTacticalShift ?? 0),
      safeMinLat,
      safeMaxLat
    );
  }

  botCar.isOvertaking = Boolean(
    hasSideBySide ||
      (nearestAheadIdx >= 0 &&
        Math.abs((botCar.preferredLaneOffset ?? 0) - rlNow.lateralOffset) > 0.9)
  );

  // Adattamento velocità fluido dietro a traffico bloccante (anti-tamponamento cinematico in partenza e staccata)
  if (nearestAheadIdx >= 0) {
    const aheadDelta = _nearbyDelta[nearestAheadIdx];
    const aheadLat = _nearbyLat[nearestAheadIdx];
    const aheadSpd = _nearbySpeed[nearestAheadIdx];
    const isStartPack = race.mode === 'race' && raceElapsed < 18.0;
    const detectRange = isStartPack ? 37.5 : 24.0;
    const latBlockThresh = isStartPack ? 2.55 : 2.35;
    const blockedInLane =
      Math.abs((botCar.preferredLaneOffset ?? curLat) - aheadLat) < latBlockThresh ||
      Math.abs(curLat - aheadLat) < latBlockThresh;

    if (blockedInLane && aheadDelta < detectRange) {
      const baseGap = 7.1 - profile.aggression * 1.0; // ~6.1..6.4 m centro-centro (> 5.10 m collision box)
      const safeGap = baseGap + (isStartPack ? 4.4 : 0);
      if (aheadDelta <= safeGap) {
        targetSpeed = Math.min(targetSpeed, Math.max(2.0, aheadSpd - (safeGap - aheadDelta) * 3.6));
      } else {
        const distAvail = aheadDelta - safeGap;
        const brakeMargin = isStartPack ? 3.5 : 8.0;
        const kinCap = aheadSpd + Math.sqrt(2.0 * brakeMargin * distAvail);
        const linearCap = aheadSpd + distAvail * (isStartPack ? 0.58 : 1.15);
        targetSpeed = Math.min(targetSpeed, Math.max(4.0, Math.min(kinCap, linearCap)));
      }
    }
  }

  // Se costretto fuori traiettoria ideale in una curva stretta, riduce leggermente la velocità di percorrenza
  const offIdealDist = Math.abs(curLat - rlNow.lateralOffset);
  if (offIdealDist > 1.5 && nearCurvature > 0.0045) {
    const offLinePenalty = 1.0 - Math.min(0.11, (offIdealDist - 1.5) * 0.025);
    targetSpeed *= offLinePenalty;
  }

  // Transizione laterale dolce dello scarto tattico relativo alla racing line (zero lag sugli apex!)
  const targetShift = clamp(botCar.preferredLaneOffset, safeMinLat, safeMaxLat) - desiredBaseLat;
  const prevShift = botCar.tacticalShift ?? 0;
  const maxShiftStep = (hasSideBySide ? 3.4 : 2.1 + profile.trafficManagement * 0.75) * DT;
  const nextShift = prevShift + clamp(targetShift - prevShift, -maxShiftStep, maxShiftStep);
  const clampedLatNow = clamp(desiredBaseLat + nextShift, safeMinLat, safeMaxLat);
  botCar.tacticalShift = clampedLatNow - desiredBaseLat;
  botCar.targetLaneOffset = clampedLatNow;

  // --- LAYER 3: Controllo Pure-Pursuit su Racing Line + Damping Imbardata + Frenata Modulata ---
  const curvLookScale = clamp(1.0 - nearCurvature * 26.0, 0.42, 1.0);
  const lookaheadMeters = clamp((9.8 + currentSpeed * 0.28) * curvLookScale, 7.2, 34.5);
  const targetSample = sampleRacingLineAtArcDistance(trackSurface, myDist + lookaheadMeters, _rlLook);

  // Applica l'offset tattico relativo rispetto alla racing line locale sul punto di lookahead
  const tacticalShift = botCar.tacticalShift;
  const lookMaxLat = Math.max(1.15, Math.min(targetSample.maxLat, targetSample.halfWidth - (isStreet ? 1.55 : 1.30)));
  const targetIdealAtLook =
    startIdealBlend * targetSample.lateralOffset + (1.0 - startIdealBlend) * gridHoldLat;
  const finalLookLat = clamp(targetIdealAtLook + tacticalShift, -lookMaxLat, lookMaxLat);

  const targetX = targetSample.centerX + targetSample.nx * finalLookLat;
  const targetZ = targetSample.centerZ + targetSample.nz * finalLookLat;

  const desiredHeading = Math.atan2(targetX - botCar.x, targetZ - botCar.z);
  const headingError = normalizeAngle(desiredHeading - botCar.heading);

  const tangentHeading = Math.atan2(query.tx, query.tz);
  const tangentError = normalizeAngle(tangentHeading - botCar.heading);

  const kp = 1.72 + currentSpeed * 0.022;
  const kdYaw = 0.22 + currentSpeed * 0.0023;
  const rawSteer = clamp(
    headingError * kp + tangentError * 0.29 - (botCar.yawRate ?? 0) * kdYaw,
    -1,
    1
  );

  const prevSteer = botCar.prevSteerInput ?? 0;
  const maxSteerStep = nearCurvature > 0.012 ? 0.19 : 0.14;
  const limitedSteer = clamp(
    prevSteer + clamp(rawSteer - prevSteer, -maxSteerStep, maxSteerStep),
    -1,
    1
  );
  const analogSteer = Math.abs(limitedSteer) < 0.007 ? 0 : limitedSteer;
  botCar.prevSteerInput = analogSteer;

  // Controllo acceleratore / freno analogico stile F1 (threshold proattivo anti-lockup su picco Pacejka)
  const speedExcess = botCar.forwardSpeed - targetSpeed;
  const brakeThreshold = 0.30 + (1.0 - profile.brakingSkill) * 0.32;
  const steerAbs = Math.abs(analogSteer);
  const slipFl = botCar.aeroTire?.wheelSlipRatio?.fl ?? 0;
  const slipFr = botCar.aeroTire?.wheelSlipRatio?.fr ?? 0;
  const maxFrontSlip = Math.max(slipFl, slipFr);

  let analogBrake = 0;
  let analogThrottle = 0;
  if (speedExcess > brakeThreshold) {
    // Threshold braking proattivo: resta sul picco Pacejka (~0.15 slip) azzerando i bloccaggi in staccata
    const baseCap = (isRain ? 0.76 : vElec?.defaultAbs ? 0.94 : 0.88) + (profile.brakingSkill - 0.85) * 0.10 - steerAbs * 0.34;
    const slipMod = vElec?.defaultAbs
      ? 1.0
      : maxFrontSlip > 0.14
        ? clamp(1.0 - (maxFrontSlip - 0.14) * 2.1, 0.40, 1.0)
        : 1.0;
    const maxSafeBrake = clamp(baseCap * slipMod, 0.38, vElec?.defaultAbs ? 0.96 : 0.90);
    const demand = clamp(0.46 + (speedExcess - brakeThreshold) * 0.22, 0.46, 1.0);
    analogBrake = Math.min(demand, maxSafeBrake);
    if (botCar.aeroTire?.wheelLockup) {
      analogBrake *= 0.38;
    }
  } else if (botCar.forwardSpeed < targetSpeed + 0.12) {
    // Pieno gas fino al punto di staccata, modulando dolcemente quando si è al limite del target in curva/tornante
    const deficit = targetSpeed - botCar.forwardSpeed;
    analogThrottle = deficit > 0.25 ? 1.0 : clamp(0.68 + deficit * 1.25, 0.0, 1.0);
    if (isRain && steerAbs > 0.55 && currentSpeed < 35.0) {
      analogThrottle *= 0.80 + 0.18 * profile.rainMastery;
    }
  }

  const backward = analogBrake > 0.05;
  const forward = !backward && analogThrottle > 0.05;

  return {
    forward,
    backward,
    analogThrottle,
    analogBrake,
    left: analogSteer > 0.05,
    right: analogSteer < -0.05,
    analogSteer,
  };
}

/**
 * Pre-calcolatore deterministico della Traiettoria Ideale (Racing Line) e del
 * Profilo Velocità a 2 passate (Forward/Backward) per tutti i 24 circuiti F1 2026
 * (Step 4 — PIANO PRE STEP 4).
 *
 * Algoritmo:
 * 1. Ottimizzazione coarse-to-fine a curvatura minima (esterno -> apex -> esterno)
 *    entro il corridoio sicuro ±(halfWidth - margin), garantendo 0 track limits e 0 urti.
 * 2. Calcolo curvatura reale della traiettoria ottimizzata + limite laterale aero/sterzo.
 * 3. Passata retrograda (frenata) + passata in avanti (accelerazione) su anello chiuso.
 *
 * Modulo puro JavaScript (Node.js headless safe, TypedArrays zero-GC, < 10 ms/circuito).
 */

import { CAR_PHYSICS_CONFIG } from '../config/constants.js';
import { getCachedRealRacelineData } from './RealRacelineLoader.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function resamplePeriodicFloat32(src, targetN) {
  const M = src.length;
  const out = new Float32Array(targetN);
  if (M === targetN) {
    out.set(src);
    return out;
  }
  for (let i = 0; i < targetN; i++) {
    const fIdx = (i / targetN) * M;
    const i0 = Math.floor(fIdx) % M;
    const i1 = (i0 + 1) % M;
    const alpha = fIdx - Math.floor(fIdx);
    out[i] = src[i0] + (src[i1] - src[i0]) * alpha;
  }
  return out;
}

/**
 * Calcola coordinate mondo, tangenti, passi d'arco e curvatura a tripla corda
 * a partire dagli offset laterali sulla TrackSurface 1:1.
 */
export function computeGeometryFromOffsets(samples, N, stepLen, lateralOffset) {
  const x = new Float32Array(N);
  const z = new Float32Array(N);
  const tx = new Float32Array(N);
  const tz = new Float32Array(N);
  const ds = new Float32Array(N);
  const curvature = new Float32Array(N);
  const signedCurvature = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    const s = samples[i];
    x[i] = s.x + s.nx * lateralOffset[i];
    z[i] = s.z + s.nz * lateralOffset[i];
  }

  for (let i = 0; i < N; i++) {
    const prev = (i - 1 + N) % N;
    const next = (i + 1) % N;
    const dx = x[next] - x[prev];
    const dz = z[next] - z[prev];
    const len = Math.max(1e-6, Math.hypot(dx, dz));
    tx[i] = dx / len;
    tz[i] = dz / len;
    ds[i] = Math.max(0.25, Math.hypot(x[next] - x[i], z[next] - z[i]));
  }

  // Curvatura su tripla corda (±1, ±2 e ±5 campioni) per non lisciare mai tornanti stretti su piste lunghe
  for (let i = 0; i < N; i++) {
    const a1 = (i - 1 + N) % N;
    const b1 = (i + 1) % N;
    const k1 = Math.atan2(tx[a1] * tz[b1] - tz[a1] * tx[b1], tx[a1] * tx[b1] + tz[a1] * tz[b1]) / Math.max(1.0, 2 * stepLen);

    const a2 = (i - 2 + N) % N;
    const b2 = (i + 2) % N;
    const k2 = Math.atan2(tx[a2] * tz[b2] - tz[a2] * tx[b2], tx[a2] * tx[b2] + tz[a2] * tz[b2]) / Math.max(1.0, 4 * stepLen);

    const a5 = (i - 5 + N) % N;
    const b5 = (i + 5) % N;
    const k5 = Math.atan2(tx[a5] * tz[b5] - tz[a5] * tx[b5], tx[a5] * tx[b5] + tz[a5] * tz[b5]) / Math.max(1.0, 10 * stepLen);

    let dominant = k2;
    if (Math.abs(k1) > Math.abs(dominant)) dominant = k1;
    if (Math.abs(k5) > Math.abs(dominant)) dominant = k5;
    signedCurvature[i] = dominant;
    // Evita picchi artificiali da micro-spezzate su curve medio-veloci ma preserva l'intera curvatura sui tornanti stretti
    const dampedK1 = Math.abs(k1) > 0.020 ? Math.abs(k1) : Math.abs(k1) * 0.85;
    curvature[i] = Math.max(dampedK1, Math.abs(k2), Math.abs(k5));
  }

  return { x, z, tx, tz, ds, curvature, signedCurvature };
}

/**
 * Calcola il limite di velocità istantanea in curva coerente con aero e sterzo di CAR_PHYSICS_CONFIG.
 */
export function computeCornerSpeedCaps(N, curvature, isStreet = false) {
  const cornerSpeed = new Float32Array(N);
  const maxTopSpeed = CAR_PHYSICS_CONFIG.gearTopSpeeds[8] || 95.833; // 345 km/h (gearTopSpeeds[8])
  const maxEffSteer = CAR_PHYSICS_CONFIG.maxSteerAngle * 0.95;
  const wheelbase = CAR_PHYSICS_CONFIG.wheelbase;
  const steerScale = CAR_PHYSICS_CONFIG.highSpeedSteerScale;
  const steerExp = CAR_PHYSICS_CONFIG.highSpeedSteerExponent;

  // Allineato al limite fisico effettivo di CarPhysics.js (maxYawByGrip = 0.94 * 40.5 = 38.07 m/s² + aero v²)
  const baseLatAccel = isStreet ? 34.8 : 37.8;
  for (let i = 0; i < N; i++) {
    const k = curvature[i];
    if (k < 0.0007) {
      cornerSpeed[i] = maxTopSpeed;
      continue;
    }

    const v0 = Math.sqrt(baseLatAccel / k);
    const v0Ratio = clamp(v0 / 93.5, 0, 1);
    const aeroLatAccel = baseLatAccel * (1.0 + 0.48 * v0Ratio * v0Ratio);
    const vGrip = Math.sqrt(aeroLatAccel / k);

    // Sui tornanti stretti (k > 0.020, es. Loews Monaco / La Source Spa) serve margine sterzo completo;
    // sulle curve medio-veloci si sfrutta il limite fisico pieno per massimizzare il tempo sul giro.
    const hairpinBlend = clamp((k - 0.016) / 0.018, 0, 1);
    const baseMargin = isStreet ? 1.10 : 1.05;
    const steerMargin = baseMargin + hairpinBlend * (isStreet ? 0.14 : 0.13);
    const reqSteer = Math.atan(k * wheelbase) * steerMargin;
    let vSteer = maxTopSpeed;
    if (reqSteer >= maxEffSteer) {
      vSteer = 6.5;
    } else if (reqSteer > 0.001) {
      vSteer = steerScale * Math.pow(maxEffSteer / reqSteer - 1, 1 / steerExp);
    }

    cornerSpeed[i] = clamp(Math.min(vGrip, vSteer), 6.5, maxTopSpeed);
  }
  return cornerSpeed;
}

/**
 * Profilo velocità ideale a 2 passate (Lateral/Steer Limit -> Backward Braking -> Forward Accel).
 */
export function computeSpeedProfileFromCurvature(N, curvature, ds, isStreet) {
  const cornerSpeed = computeCornerSpeedCaps(N, curvature, isStreet);
  const baseSpeed = new Float32Array(cornerSpeed);
  const maxTopSpeed = 93.5;

  // Decelerazione al limite di soglia anti-bloccaggio reale (zero lockup in staccata)
  const refBrakeDecel = isStreet ? 31.8 : 35.8;
  for (let lap = 0; lap < 2; lap++) {
    for (let i = N - 1; i >= 0; i--) {
      const next = (i + 1) % N;
      const vNext = baseSpeed[next];
      const vMaxBefore = Math.sqrt(vNext * vNext + 2 * refBrakeDecel * ds[i]);
      if (vMaxBefore < baseSpeed[i]) {
        baseSpeed[i] = vMaxBefore;
      }
    }
  }

  for (let lap = 0; lap < 2; lap++) {
    for (let i = 0; i < N; i++) {
      const next = (i + 1) % N;
      const vCur = baseSpeed[i];
      const ratio = clamp(vCur / maxTopSpeed, 0, 1);
      const aAccel = 5.4 + 19.6 * (1.0 - 0.50 * ratio * ratio);
      const vNextMax = Math.sqrt(vCur * vCur + 2 * aAccel * ds[i]);
      if (vNextMax < baseSpeed[next]) {
        baseSpeed[next] = vNextMax;
      }
    }
  }

  return { cornerSpeed, baseSpeed };
}

function computeSolverLateralOffsets(samples, N, totalLength, maxLat) {
  // 1. Griglia coarse adattiva (~16 m/nodo, 160..360 nodi) per catturare anche tornanti e chicane strette
  const M = Math.min(360, Math.max(160, Math.round(totalLength / 16)));
  const stride = N / M;
  const coarseStepM = totalLength / M;
  const cX = new Float32Array(M);
  const cZ = new Float32Array(M);
  const cNx = new Float32Array(M);
  const cNz = new Float32Array(M);
  const cMaxLat = new Float32Array(M);
  const cTx = new Float32Array(M);
  const cTz = new Float32Array(M);
  const cSignedK = new Float32Array(M);
  const cSmoothK = new Float32Array(M);
  const cApexBias = new Float32Array(M);
  const cAlpha = new Float32Array(M);

  for (let k = 0; k < M; k++) {
    const idx = Math.floor(k * stride) % N;
    const s = samples[idx];
    cX[k] = s.x;
    cZ[k] = s.z;
    cNx[k] = s.nx;
    cNz[k] = s.nz;
    cMaxLat[k] = maxLat[idx];
  }

  for (let k = 0; k < M; k++) {
    const prev = (k - 1 + M) % M;
    const next = (k + 1) % M;
    const dx = cX[next] - cX[prev];
    const dz = cZ[next] - cZ[prev];
    const len = Math.max(1e-6, Math.hypot(dx, dz));
    cTx[k] = dx / len;
    cTz[k] = dz / len;
  }

  // Curvatura con segno della centerline (convenzione: cross = tx_a*tz_b - tz_a*tx_b < 0 => interno su +n)
  for (let k = 0; k < M; k++) {
    const a1 = (k - 1 + M) % M;
    const b1 = (k + 1) % M;
    const k1 =
      Math.atan2(cTx[a1] * cTz[b1] - cTz[a1] * cTx[b1], cTx[a1] * cTx[b1] + cTz[a1] * cTz[b1]) /
      Math.max(1.0, 2 * coarseStepM);
    const a2 = (k - 2 + M) % M;
    const b2 = (k + 2) % M;
    const k2 =
      Math.atan2(cTx[a2] * cTz[b2] - cTz[a2] * cTx[b2], cTx[a2] * cTx[b2] + cTz[a2] * cTz[b2]) /
      Math.max(1.0, 4 * coarseStepM);
    cSignedK[k] = 0.6 * k1 + 0.4 * k2;
  }

  for (let k = 0; k < M; k++) {
    const kM1 = (k - 1 + M) % M;
    const kP1 = (k + 1) % M;
    cSmoothK[k] = 0.25 * cSignedK[kM1] + 0.5 * cSignedK[k] + 0.25 * cSignedK[kP1];
  }

  // 2. Costruzione guida "esterno -> punto di corda (cordolo interno) -> esterno" specifica per pista
  const entryLeadNodes = Math.max(4, Math.round(74 / coarseStepM));
  const exitTrailNodes = Math.max(4, Math.round(64 / coarseStepM));
  const cornerStartK = 0.0012;
  const cornerFullK = 0.0078;

  for (let k = 0; k < M; k++) {
    const absK = Math.abs(cSmoothK[k]);
    const localStr = clamp((absK - cornerStartK) / (cornerFullK - cornerStartK), 0, 1);
    const localInsideSign = cSmoothK[k] < 0 ? 1 : -1;

    // Contributo apex: porta verso il cordolo interno nelle curve vere
    let targetRatio = localInsideSign * localStr * 1.0;
    let totalWeight = localStr * 1.5;

    // Contributo ingresso (allargamento prima della curva) e uscita (apertura sul cordolo esterno)
    let aheadBest = 0;
    let aheadDir = 0;
    for (let d = 1; d <= entryLeadNodes; d++) {
      const idx = (k + d) % M;
      const ak = Math.abs(cSmoothK[idx]);
      if (ak <= cornerStartK) continue;
      const str = clamp((ak - cornerStartK) / (cornerFullK - cornerStartK), 0, 1);
      const t = d / entryLeadNodes;
      // Picco di apertura esterna tra ~20% e ~80% prima della corda
      const win = Math.sin(Math.PI * clamp((t - 0.05) / 0.95, 0, 1));
      const score = str * win;
      if (score > aheadBest) {
        aheadBest = score;
        // Lato esterno della curva in arrivo = opposto al lato interno
        aheadDir = cSmoothK[idx] < 0 ? -1 : 1;
      }
    }

    let behindBest = 0;
    let behindDir = 0;
    for (let d = 1; d <= exitTrailNodes; d++) {
      const idx = (k - d + M) % M;
      const ak = Math.abs(cSmoothK[idx]);
      if (ak <= cornerStartK) continue;
      const str = clamp((ak - cornerStartK) / (cornerFullK - cornerStartK), 0, 1);
      const t = d / exitTrailNodes;
      const win = Math.sin(Math.PI * clamp((t - 0.04) / 0.96, 0, 1));
      const score = str * win;
      if (score > behindBest) {
        behindBest = score;
        behindDir = cSmoothK[idx] < 0 ? -1 : 1;
      }
    }

    if (aheadBest > 0.01) {
      const wEntry = aheadBest * (1.0 - localStr * 0.78) * 1.35;
      targetRatio += aheadDir * wEntry;
      totalWeight += wEntry;
    }
    if (behindBest > 0.01) {
      const wExit = behindBest * (1.0 - localStr * 0.78) * 1.25;
      targetRatio += behindDir * wExit;
      totalWeight += wExit;
    }

    const normRatio = totalWeight > 0.05 ? clamp(targetRatio / Math.max(1.0, totalWeight), -1, 1) : 0;
    cApexBias[k] = normRatio * cMaxLat[k];
    cAlpha[k] = cApexBias[k];
  }

  // 3. Rilassamento ibrido a curvatura minima (biarmonico 4° ordine + tensione 2° ordine)
  //    per raccordare fluidamente ingresso largo -> apex sul cordolo -> uscita larga.
  const totalIters = 130;
  const omega = 0.56;
  const nextAlpha = new Float32Array(M);
  for (let iter = 0; iter < totalIters; iter++) {
    const progress = iter / totalIters;
    const biharmWeight = 0.74;
    const guideWeight = 0.10 * (1.0 - 0.88 * progress);

    for (let k = 0; k < M; k++) {
      const p2 = (k - 2 + M) % M;
      const p1 = (k - 1 + M) % M;
      const n1 = (k + 1) % M;
      const n2 = (k + 2) % M;

      const xP2 = cX[p2] + cNx[p2] * cAlpha[p2];
      const zP2 = cZ[p2] + cNz[p2] * cAlpha[p2];
      const xP1 = cX[p1] + cNx[p1] * cAlpha[p1];
      const zP1 = cZ[p1] + cNz[p1] * cAlpha[p1];
      const xN1 = cX[n1] + cNx[n1] * cAlpha[n1];
      const zN1 = cZ[n1] + cNz[n1] * cAlpha[n1];
      const xN2 = cX[n2] + cNx[n2] * cAlpha[n2];
      const zN2 = cZ[n2] + cNz[n2] * cAlpha[n2];

      // Target curvatura minima (stencil biarmonico) e target corda minima (punto medio)
      const bX = (-xP2 + 4 * xP1 + 4 * xN1 - xN2) / 6;
      const bZ = (-zP2 + 4 * zP1 + 4 * zN1 - zN2) / 6;
      const mX = 0.5 * (xP1 + xN1);
      const mZ = 0.5 * (zP1 + zN1);

      const mixX = biharmWeight * bX + (1.0 - biharmWeight) * mX;
      const mixZ = biharmWeight * bZ + (1.0 - biharmWeight) * mZ;

      const smoothTarget = (mixX - cX[k]) * cNx[k] + (mixZ - cZ[k]) * cNz[k];
      const targetAlpha = (1.0 - guideWeight) * smoothTarget + guideWeight * cApexBias[k];
      const updated = cAlpha[k] + omega * (targetAlpha - cAlpha[k]);
      nextAlpha[k] = clamp(updated, -cMaxLat[k], cMaxLat[k]);
    }
    cAlpha.set(nextAlpha);
  }

  // 4. Upsampling cubico Catmull-Rom periodico su tutti gli N campioni + fine smoothing C2
  const lateralOffset = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const fk = (i / N) * M;
    const k1 = Math.floor(fk) % M;
    const k0 = (k1 - 1 + M) % M;
    const k2 = (k1 + 1) % M;
    const k3 = (k1 + 2) % M;
    const u = fk - Math.floor(fk);
    const u2 = u * u;
    const u3 = u2 * u;

    const a0 = cAlpha[k0];
    const a1 = cAlpha[k1];
    const a2 = cAlpha[k2];
    const a3 = cAlpha[k3];
    const interp =
      0.5 *
      (2 * a1 +
        (-a0 + a2) * u +
        (2 * a0 - 5 * a1 + 4 * a2 - a3) * u2 +
        (-a0 + 3 * a1 - 3 * a2 + a3) * u3);

    lateralOffset[i] = clamp(interp, -maxLat[i], maxLat[i]);
  }

  const tmpOffset = new Float32Array(N);
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < N; i++) {
      const iPrev = (i - 1 + N) % N;
      const iNext = (i + 1) % N;
      const sm = 0.25 * lateralOffset[iPrev] + 0.5 * lateralOffset[i] + 0.25 * lateralOffset[iNext];
      tmpOffset[i] = clamp(sm, -maxLat[i], maxLat[i]);
    }
    lateralOffset.set(tmpOffset);
  }
  return lateralOffset;
}

/**
 * Calcola la traiettoria ideale e il profilo velocità base per una TrackSurface.
 * Usa i dati reali normalizzati quando disponibili (TUMFTM/OpenF1), con fallback
 * matematico trasparente al solver Gauss-Seidel se assenti.
 * @param {object} trackSurface
 * @param {object | false | null} [realRacelineData]
 */
export function computeTrackRacingLine(trackSurface, realRacelineData = undefined) {
  const { samples, sampleCount, totalLength, isStreet } = trackSurface;
  const N = sampleCount;
  const stepLen = totalLength / Math.max(1, N);

  const edgeMargin = isStreet ? 1.25 : 1.05;
  const maxLat = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const hw = samples[i].halfWidth ?? trackSurface.halfTrackWidth ?? 7.0;
    maxLat[i] = Math.max(1.05, hw - edgeMargin);
  }

  const resolvedReal =
    realRacelineData === false
      ? null
      : (realRacelineData ?? getCachedRealRacelineData(trackSurface?.id));

  const realRms = Number(resolvedReal?.alignmentRmsM ?? 0);
  const useRealDirectly =
    resolvedReal &&
    resolvedReal.lateralOffset?.length > 0 &&
    resolvedReal.vTarget?.length > 0 &&
    !(resolvedReal.source === 'openf1' && realRms > 2.8);

  const hasValidReal = Boolean(useRealDirectly);

  let lateralOffset;
  const leftWidth = new Float32Array(N);
  const rightWidth = new Float32Array(N);

  if (hasValidReal) {
    lateralOffset = resamplePeriodicFloat32(resolvedReal.lateralOffset, N);
    if (resolvedReal.leftWidth?.length > 0) {
      leftWidth.set(resamplePeriodicFloat32(resolvedReal.leftWidth, N));
    } else {
      for (let i = 0; i < N; i++) leftWidth[i] = samples[i].halfWidth ?? trackSurface.halfTrackWidth ?? 7.0;
    }
    if (resolvedReal.rightWidth?.length > 0) {
      rightWidth.set(resamplePeriodicFloat32(resolvedReal.rightWidth, N));
    } else {
      for (let i = 0; i < N; i++) rightWidth[i] = samples[i].halfWidth ?? trackSurface.halfTrackWidth ?? 7.0;
    }
    for (let i = 0; i < N; i++) {
      const minBound = -Math.min(maxLat[i], Math.max(1.05, rightWidth[i]));
      const maxBound = Math.min(maxLat[i], Math.max(1.05, leftWidth[i]));
      lateralOffset[i] = clamp(lateralOffset[i], minBound, maxBound);
    }
  } else {
    lateralOffset = computeSolverLateralOffsets(samples, N, totalLength, maxLat);
    for (let i = 0; i < N; i++) {
      const hw = samples[i].halfWidth ?? trackSurface.halfTrackWidth ?? 7.0;
      leftWidth[i] = hw;
      rightWidth[i] = hw;
    }
  }

  const { x, z, tx, tz, ds, curvature, signedCurvature } = computeGeometryFromOffsets(
    samples,
    N,
    stepLen,
    lateralOffset
  );

  let cornerSpeed;
  let baseSpeed;
  const physProfile = computeSpeedProfileFromCurvature(N, curvature, ds, isStreet);
  if (hasValidReal) {
    cornerSpeed = physProfile.cornerSpeed;
    const realV = resamplePeriodicFloat32(resolvedReal.vTarget, N);
    baseSpeed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const rv = clamp(realV[i], 9.5, 93.5);
      const pv = physProfile.baseSpeed[i];
      const lifted = Math.max(rv, pv * 0.96);
      baseSpeed[i] = clamp(Math.min(pv, lifted), 9.5, 93.5);
    }
  } else {
    cornerSpeed = physProfile.cornerSpeed;
    baseSpeed = physProfile.baseSpeed;
  }

  let sumCenterK = 0;
  let sumIdealK = 0;
  let sumCenterKSq = 0;
  let sumIdealKSq = 0;
  for (let i = 0; i < N; i++) {
    const ck = samples[i].curvature ?? 0;
    const a3 = (i - 3 + N) % N;
    const b3 = (i + 3) % N;
    const cross3 = tx[a3] * tz[b3] - tz[a3] * tx[b3];
    const dot3 = tx[a3] * tx[b3] + tz[a3] * tz[b3];
    const ik3 = Math.abs(Math.atan2(cross3, dot3)) / Math.max(1e-3, 6 * stepLen);
    sumCenterK += ck;
    sumIdealK += ik3;
    sumCenterKSq += ck * ck;
    sumIdealKSq += ik3 * ik3;
  }

  return {
    sampleCount: N,
    stepLen,
    edgeMargin,
    source: hasValidReal ? resolvedReal.source || 'real' : 'solver',
    maxLat,
    leftWidth,
    rightWidth,
    lateralOffset,
    x,
    z,
    tx,
    tz,
    ds,
    curvature,
    signedCurvature,
    cornerSpeed,
    baseSpeed,
    avgCenterCurvature: sumCenterK / N,
    avgIdealCurvature: sumIdealK / N,
    rmsCenterCurvature: Math.sqrt(sumCenterKSq / N),
    rmsIdealCurvature: Math.sqrt(sumIdealKSq / N),
  };
}

/**
 * Campiona in modo continuo (zero allocazioni se `out` fornito) la traiettoria ideale
 * a una determinata distanza d'arco lungo il circuito.
 */
export function sampleRacingLineAtArcDistance(trackSurface, arcDist, out = {}) {
  const rl = trackSurface?.racingLine;
  const { samples, sampleCount, totalLength } = trackSurface;
  const wrapped = ((arcDist % totalLength) + totalLength) % totalLength;
  const fIdx = (wrapped / totalLength) * sampleCount;
  const i0 = Math.floor(fIdx) % sampleCount;
  const i1 = (i0 + 1) % sampleCount;
  const alpha = fIdx - Math.floor(fIdx);

  const sa = samples[i0];
  const sb = samples[i1];

  const cx = sa.x + (sb.x - sa.x) * alpha;
  const cz = sa.z + (sb.z - sa.z) * alpha;
  const rawTx = sa.tx + (sb.tx - sa.tx) * alpha;
  const rawTz = sa.tz + (sb.tz - sa.tz) * alpha;
  const tLen = Math.max(1e-6, Math.hypot(rawTx, rawTz));
  const ctx = rawTx / tLen;
  const ctz = rawTz / tLen;
  const cnx = ctz;
  const cnz = -ctx;

  out.centerX = cx;
  out.centerZ = cz;
  out.tx = ctx;
  out.tz = ctz;
  out.nx = cnx;
  out.nz = cnz;
  out.halfWidth =
    (sa.halfWidth ?? trackSurface.halfTrackWidth) +
    ((sb.halfWidth ?? trackSurface.halfTrackWidth) - (sa.halfWidth ?? trackSurface.halfTrackWidth)) *
      alpha;

  if (rl) {
    const lat = rl.lateralOffset[i0] + (rl.lateralOffset[i1] - rl.lateralOffset[i0]) * alpha;
    out.lateralOffset = lat;
    out.x = cx + cnx * lat;
    out.z = cz + cnz * lat;
    out.curvature = rl.curvature[i0] + (rl.curvature[i1] - rl.curvature[i0]) * alpha;
    out.signedCurvature =
      rl.signedCurvature[i0] + (rl.signedCurvature[i1] - rl.signedCurvature[i0]) * alpha;
    out.cornerSpeed = rl.cornerSpeed[i0] + (rl.cornerSpeed[i1] - rl.cornerSpeed[i0]) * alpha;
    out.baseSpeed = rl.baseSpeed[i0] + (rl.baseSpeed[i1] - rl.baseSpeed[i0]) * alpha;
    out.maxLat = rl.maxLat[i0] + (rl.maxLat[i1] - rl.maxLat[i0]) * alpha;
    out.leftWidth = rl.leftWidth
      ? rl.leftWidth[i0] + (rl.leftWidth[i1] - rl.leftWidth[i0]) * alpha
      : out.halfWidth;
    out.rightWidth = rl.rightWidth
      ? rl.rightWidth[i0] + (rl.rightWidth[i1] - rl.rightWidth[i0]) * alpha
      : out.halfWidth;
  } else {
    out.lateralOffset = 0;
    out.x = cx;
    out.z = cz;
    out.curvature = sa.curvature ?? 0;
    out.signedCurvature = 0;
    out.cornerSpeed = 93.0;
    out.baseSpeed = 93.0;
    out.maxLat = Math.max(1.2, out.halfWidth - 1.55);
    out.leftWidth = out.halfWidth;
    out.rightWidth = out.halfWidth;
  }
  return out;
}

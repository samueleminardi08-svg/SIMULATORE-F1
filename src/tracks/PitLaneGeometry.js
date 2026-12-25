/**
 * Geometria matematica pura (Node.js headless safe) della Pit Lane, dei 11 Box Scuderie
 * e dei 22 Stalli Pilota derivata esternamente dai campioni di TrackSurface.
 *
 * Non altera mai `controlPoints` dei tracciati esistenti e fornisce query O(1) ammortizzate
 * per superficie ('pitlane'), collisioni con pit wall/box, apertura barriere e guida 3D.
 */

import { F1_2026_DRIVERS, F1_2026_TEAMS } from '../config/f1_2026_data.js';
import { getPitLaneConfig } from './PitLaneConfig.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function smoothstep01(t) {
  const u = clamp(t, 0, 1);
  return 0.5 * (1 - Math.cos(Math.PI * u));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function findStartSampleIndex(samples, trackData = null) {
  const st = trackData?.startTransform;
  const tx = st && Number.isFinite(st.x) ? st.x : 0;
  const tz = st && Number.isFinite(st.z) ? st.z : 0;
  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const dx = samples[i].x - tx;
    const dz = samples[i].z - tz;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }
  return bestDistSq < 400 ? bestIdx : 0;
}

function evalCatmullRom2D(p0, p1, p2, p3, t) {
  const d01 = Math.pow(Math.max(1e-4, Math.hypot(p1[0] - p0[0], p1[1] - p0[1])), 0.5);
  const d12 = Math.pow(Math.max(1e-4, Math.hypot(p2[0] - p1[0], p2[1] - p1[1])), 0.5);
  const d23 = Math.pow(Math.max(1e-4, Math.hypot(p3[0] - p2[0], p3[1] - p2[1])), 0.5);
  const t0 = 0;
  const t1 = t0 + d01;
  const t2 = t1 + d12;
  const t3 = t2 + d23;
  const u = t1 + clamp(t, 0, 1) * (t2 - t1);
  const A1x = lerp(p0[0], p1[0], (u - t0) / (t1 - t0));
  const A1z = lerp(p0[1], p1[1], (u - t0) / (t1 - t0));
  const A2x = lerp(p1[0], p2[0], (u - t1) / (t2 - t1));
  const A2z = lerp(p1[1], p2[1], (u - t1) / (t2 - t1));
  const A3x = lerp(p2[0], p3[0], (u - t2) / (t3 - t2));
  const A3z = lerp(p2[1], p3[1], (u - t2) / (t3 - t2));
  const B1x = lerp(A1x, A2x, (u - t0) / (t2 - t0));
  const B1z = lerp(A1z, A2z, (u - t0) / (t2 - t0));
  const B2x = lerp(A2x, A3x, (u - t1) / (t3 - t1));
  const B2z = lerp(A2z, A3z, (u - t1) / (t3 - t1));
  return [
    lerp(B1x, B2x, (u - t1) / (t2 - t1)),
    lerp(B1z, B2z, (u - t1) / (t2 - t1)),
  ];
}

function buildUnderpassSplinePoints(anchors, startTan, endTan) {
  const first = anchors[0];
  const last = anchors[anchors.length - 1];
  const ctrl = [
    [first[0] - startTan.tx * 20, first[1] - startTan.tz * 20],
    ...anchors,
    [last[0] + endTan.tx * 20, last[1] + endTan.tz * 20],
  ];
  const pts = [];
  const segCount = ctrl.length - 3;
  const steps = 24;
  for (let s = 0; s < segCount; s++) {
    for (let k = s === 0 ? 0 : 1; k <= steps; k++) {
      const [x, z] = evalCatmullRom2D(ctrl[s], ctrl[s + 1], ctrl[s + 2], ctrl[s + 3], k / steps);
      const prev = pts.length > 0 ? pts[pts.length - 1] : null;
      const arc = prev ? prev.arc + Math.hypot(x - prev.x, z - prev.z) : 0;
      pts.push({ x, z, arc });
    }
  }
  return pts;
}

function samplePolylineAtArc(pts, targetArc) {
  if (!pts.length) return [0, 0];
  if (targetArc <= 0) return [pts[0].x, pts[0].z];
  const total = pts[pts.length - 1].arc;
  if (targetArc >= total) return [pts[pts.length - 1].x, pts[pts.length - 1].z];
  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].arc <= targetArc) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const span = Math.max(1e-6, b.arc - a.arc);
  const f = clamp((targetArc - a.arc) / span, 0, 1);
  return [lerp(a.x, b.x, f), lerp(a.z, b.z, f)];
}

/**
 * Converte un campione pit lane + offset laterale nelle coordinate mondo (x, z),
 * supportando sia tratti paralleli alla pista sia spline 3D indipendenti (tunnel Yas Marina).
 */
export function getPitSampleWorldXZ(sample, sideSign, latOffset, out = null) {
  let x;
  let z;
  if (sample.isCustomExitSpline) {
    const rel = latOffset - sample.fastLaneCenter;
    x = sample.x + sample.nx * sideSign * rel;
    z = sample.z + sample.nz * sideSign * rel;
  } else {
    x = sample.trackX + sample.trackNx * sideSign * latOffset;
    z = sample.trackZ + sample.trackNz * sideSign * latOffset;
  }
  if (out) {
    out[0] = x;
    out[1] = z;
    return out;
  }
  return [x, z];
}

function findClosestTrackFrameInWindow(trackSurface, startDist, x, z, minS, maxS) {
  const { samples, sampleCount, totalLength, halfTrackWidth, barrierHalfWidth } = trackSurface;
  let bestDistSq = Infinity;
  let bestIdx = 0;
  let bestT = 0;

  for (let i = 0; i < sampleCount; i++) {
    const sDelta = signedArcDelta(samples[i].distance, startDist, totalLength);
    if (sDelta < minS || sDelta > maxS) continue;
    const iNext = (i + 1) % sampleCount;
    const a = samples[i];
    const b = samples[iNext];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = Math.max(1e-6, abx * abx + abz * abz);
    const t = clamp(((x - a.x) * abx + (z - a.z) * abz) / lenSq, 0, 1);
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dx = x - px;
    const dz = z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
      bestT = t;
    }
  }

  const a = samples[bestIdx];
  const b = samples[(bestIdx + 1) % sampleCount];
  const rawTx = a.tx + (b.tx - a.tx) * bestT;
  const rawTz = a.tz + (b.tz - a.tz) * bestT;
  const tLen = Math.max(1e-6, Math.hypot(rawTx, rawTz));
  const tx = rawTx / tLen;
  const tz = rawTz / tLen;
  const segLen = totalLength / sampleCount;

  return {
    sampleIndex: bestIdx,
    arcDist: wrapArcDistance(a.distance + bestT * segLen, totalLength),
    x: lerp(a.x, b.x, bestT),
    y: lerp(a.y ?? 0, b.y ?? 0, bestT),
    z: lerp(a.z, b.z, bestT),
    tx,
    tz,
    nx: tz,
    nz: -tx,
    halfWidth: lerp(a.halfWidth ?? halfTrackWidth, b.halfWidth ?? halfTrackWidth, bestT),
    leftBarrierOffset: lerp(
      a.leftBarrierOffset ?? barrierHalfWidth,
      b.leftBarrierOffset ?? barrierHalfWidth,
      bestT
    ),
    rightBarrierOffset: lerp(
      a.rightBarrierOffset ?? barrierHalfWidth,
      b.rightBarrierOffset ?? barrierHalfWidth,
      bestT
    ),
  };
}

/**
 * Valuta il profilo altimetrico e laterale smooth C1 di un tunnel d'uscita box
 * (es. Yas Marina sotto la via di fuga e apice di Curva 1).
 * @param {number} sMeters
 * @param {object | null} exitTunnel
 */
export function evaluateExitTunnelProfile(sMeters, exitTunnel) {
  if (!exitTunnel || sMeters < exitTunnel.startS || sMeters > exitTunnel.endS) {
    return {
      inTunnel: false,
      isCoveredTunnel: false,
      isTunnelRamp: false,
      depthM: 0,
      lateralShiftM: 0,
      slopeY: 0,
      portalFactor: 0,
      u: 0,
    };
  }
  const span = Math.max(1e-3, exitTunnel.endS - exitTunnel.startS);
  const u = clamp((sMeters - exitTunnel.startS) / span, 0, 1);
  const maxDepth = exitTunnel.maxDepthM ?? 5.6;

  if (
    exitTunnel.mode === 'underpass_turn1' ||
    (Number.isFinite(exitTunnel.coveredStartS) && Number.isFinite(exitTunnel.coveredEndS))
  ) {
    const covStart = clamp(exitTunnel.coveredStartS ?? exitTunnel.startS + span * 0.25, exitTunnel.startS + 1, exitTunnel.endS - 2);
    const covEnd = clamp(exitTunnel.coveredEndS ?? exitTunnel.endS - span * 0.22, covStart + 1, exitTunnel.endS - 1);
    let depthM = maxDepth;
    let slopeY = 0;
    let isCoveredTunnel = false;
    let isTunnelRamp = false;
    let portalFactor = 0;

    if (sMeters < covStart) {
      const dSpan = Math.max(1e-3, covStart - exitTunnel.startS);
      const uR = clamp((sMeters - exitTunnel.startS) / dSpan, 0, 1);
      depthM = maxDepth * 0.5 * (1 - Math.cos(Math.PI * uR));
      slopeY = -maxDepth * 0.5 * (Math.PI / dSpan) * Math.sin(Math.PI * uR);
      isTunnelRamp = true;
    } else if (sMeters > covEnd) {
      const aSpan = Math.max(1e-3, exitTunnel.endS - covEnd);
      const uR = clamp((sMeters - covEnd) / aSpan, 0, 1);
      depthM = maxDepth * 0.5 * (1 + Math.cos(Math.PI * uR));
      slopeY = maxDepth * 0.5 * (Math.PI / aSpan) * Math.sin(Math.PI * uR);
      isTunnelRamp = true;
    } else {
      isCoveredTunnel = true;
      const covU = clamp((sMeters - covStart) / Math.max(1e-3, covEnd - covStart), 0, 1);
      portalFactor = smoothstep01(Math.min(covU, 1 - covU) / 0.12);
    }

    return {
      inTunnel: true,
      isCoveredTunnel,
      isTunnelRamp,
      depthM,
      lateralShiftM: 0,
      slopeY,
      portalFactor,
      u,
    };
  }

  const profile = 0.5 * (1 - Math.cos(2 * Math.PI * u));
  const depthM = (exitTunnel.maxDepthM ?? 5.4) * profile;
  const slopeY = -(exitTunnel.maxDepthM ?? 5.4) * (Math.PI / span) * Math.sin(2 * Math.PI * u);
  const lateralShiftM = (exitTunnel.curveBias ?? 0.35) * 5.2 * profile;
  const portalFactor = smoothstep01(Math.min(u, 1 - u) / 0.14);
  return {
    inTunnel: true,
    isCoveredTunnel: portalFactor > 0.14,
    isTunnelRamp: portalFactor <= 0.14,
    depthM,
    lateralShiftM,
    slopeY,
    portalFactor,
    u,
  };
}

function wrapArcDistance(dist, totalLength) {
  return ((dist % totalLength) + totalLength) % totalLength;
}

/**
 * Converte una distanza arco assoluta in distanza con segno rispetto a startDist in [-L/2, +L/2].
 */
export function signedArcDelta(arcDist, startDist, totalLength) {
  let d = arcDist - startDist;
  const half = totalLength * 0.5;
  if (d > half) d -= totalLength;
  if (d < -half) d += totalLength;
  return d;
}

/**
 * Campiona la pista a una distanza arco con segno rispetto al traguardo (startDist).
 */
function sampleTrackAtSignedOffset(trackSurface, startDist, signedMeters) {
  const { samples, sampleCount, totalLength, halfTrackWidth, barrierHalfWidth } = trackSurface;
  const arcDist = wrapArcDistance(startDist + signedMeters, totalLength);
  const floatIdx = (arcDist / totalLength) * sampleCount;
  const i0 = Math.floor(floatIdx) % sampleCount;
  const i1 = (i0 + 1) % sampleCount;
  const alpha = floatIdx - Math.floor(floatIdx);

  const a = samples[i0];
  const b = samples[i1];

  const x = a.x + (b.x - a.x) * alpha;
  const y = (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * alpha;
  const z = a.z + (b.z - a.z) * alpha;

  const rawTx = a.tx + (b.tx - a.tx) * alpha;
  const rawTz = a.tz + (b.tz - a.tz) * alpha;
  const tLen = Math.max(1e-6, Math.hypot(rawTx, rawTz));
  const tx = rawTx / tLen;
  const tz = rawTz / tLen;
  const nx = tz;
  const nz = -tx;

  const hwA = a.halfWidth ?? halfTrackWidth;
  const hwB = b.halfWidth ?? halfTrackWidth;
  const halfWidth = hwA + (hwB - hwA) * alpha;

  const barLA = a.leftBarrierOffset ?? barrierHalfWidth;
  const barLB = b.leftBarrierOffset ?? barrierHalfWidth;
  const barRA = a.rightBarrierOffset ?? barrierHalfWidth;
  const barRB = b.rightBarrierOffset ?? barrierHalfWidth;

  return {
    sampleIndex: i0,
    arcDist,
    x,
    y,
    z,
    tx,
    tz,
    nx,
    nz,
    halfWidth,
    leftBarrierOffset: barLA + (barLB - barLA) * alpha,
    rightBarrierOffset: barRA + (barRB - barRA) * alpha,
  };
}

/**
 * Costruisce tutti i dati geometrici della pit lane, dei 11 box scuderie e dei 22 stalli.
 * @param {object} trackSurface
 * @param {object} [trackData]
 */
export function buildPitLaneData(trackSurface, trackData = null) {
  if (!trackSurface || !Array.isArray(trackSurface.samples) || trackSurface.samples.length < 16) {
    return null;
  }

  const trackId = trackData?.id || trackSurface.id;
  const config = getPitLaneConfig(trackId);
  const sideSign = config.side === 'left' ? 1 : -1;
  const { samples, sampleCount, totalLength } = trackSurface;

  const startIdx = findStartSampleIndex(samples, trackData);
  const startDist = samples[startIdx].distance;

  // Verifica che la pit lane stia comodamente nel giro anche su piste molto corte (es. test_track)
  let entryStartM = config.entryStartM;
  let speedStartM = config.speedStartM;
  let speedEndM = config.speedEndM;
  let exitEndM = config.exitEndM;
  let exitTunnel = config.exitTunnel
    ? {
        ...config.exitTunnel,
        waypoints: config.exitTunnel.waypoints
          ? config.exitTunnel.waypoints.map((p) => [...p])
          : undefined,
      }
    : null;
  const maxSpan = totalLength * 0.42;
  const rawSpan = exitEndM - entryStartM;
  if (rawSpan > maxSpan && rawSpan > 1) {
    const scale = maxSpan / rawSpan;
    const mid = (entryStartM + exitEndM) * 0.5;
    entryStartM = mid + (entryStartM - mid) * scale;
    speedStartM = mid + (speedStartM - mid) * scale;
    speedEndM = mid + (speedEndM - mid) * scale;
    exitEndM = mid + (exitEndM - mid) * scale;
    if (exitTunnel) {
      exitTunnel.startS = mid + (exitTunnel.startS - mid) * scale;
      exitTunnel.endS = mid + (exitTunnel.endS - mid) * scale;
      if (Number.isFinite(exitTunnel.coveredStartS)) {
        exitTunnel.coveredStartS = mid + (exitTunnel.coveredStartS - mid) * scale;
      }
      if (Number.isFinite(exitTunnel.coveredEndS)) {
        exitTunnel.coveredEndS = mid + (exitTunnel.coveredEndS - mid) * scale;
      }
      if (exitTunnel.mode === 'underpass_turn1' && rawSpan > maxSpan) {
        exitTunnel.mode = 'scaled';
      }
    }
  }

  const entrySpan = Math.max(18, speedStartM - entryStartM);
  const exitSpan = Math.max(18, exitEndM - speedEndM);
  const speedSpan = Math.max(80, speedEndM - speedStartM);
  const totalPitSpan = exitEndM - entryStartM;

  // Il muretto pit wall inizia leggermente prima della linea 60/80 e termina all'imbocco rampa (o poco dopo 80)
  const pitWallStartM = speedStartM - Math.min(8, entrySpan * 0.16);
  const pitWallEndM =
    exitTunnel?.mode === 'underpass_turn1'
      ? exitTunnel.startS
      : speedEndM + Math.min(8, exitSpan * 0.16);

  // Spline 3D indipendente sotto Curva 1 (es. Yas Marina tunnel di uscita pit reale 1:1)
  let customExitSpline = null;
  if (exitTunnel?.mode === 'underpass_turn1' && Array.isArray(exitTunnel.waypoints) && exitTunnel.waypoints.length >= 2) {
    const trStart = sampleTrackAtSignedOffset(trackSurface, startDist, speedEndM);
    const trRampIn = sampleTrackAtSignedOffset(trackSurface, startDist, exitTunnel.startS);
    const trMidAsc = sampleTrackAtSignedOffset(
      trackSurface,
      startDist,
      exitTunnel.endS - Math.max(12, (exitTunnel.endS - exitTunnel.coveredEndS) * 0.35)
    );
    const trRampOut = sampleTrackAtSignedOffset(trackSurface, startDist, exitTunnel.endS);
    const trMerge = sampleTrackAtSignedOffset(trackSurface, startDist, exitEndM);

    const flSpeedEnd =
      trStart.halfWidth + config.pitWallGap + config.pitWallThickness + config.fastLaneWidth * 0.5;
    const anchors = [
      [trStart.x + trStart.nx * sideSign * flSpeedEnd, trStart.z + trStart.nz * sideSign * flSpeedEnd],
      [
        trRampIn.x + trRampIn.nx * sideSign * (flSpeedEnd + 0.8),
        trRampIn.z + trRampIn.nz * sideSign * (flSpeedEnd + 0.8),
      ],
      ...exitTunnel.waypoints,
      [trMidAsc.x + trMidAsc.nx * sideSign * 16.0, trMidAsc.z + trMidAsc.nz * sideSign * 16.0],
      [trRampOut.x + trRampOut.nx * sideSign * 12.2, trRampOut.z + trRampOut.nz * sideSign * 12.2],
      [
        trMerge.x + trMerge.nx * sideSign * (trMerge.halfWidth + 0.65),
        trMerge.z + trMerge.nz * sideSign * (trMerge.halfWidth + 0.65),
      ],
    ];
    customExitSpline = buildUnderpassSplinePoints(anchors, trStart, trMerge);
  }

  const sampleStepM = 2.5;
  const pitSampleCount = Math.max(48, Math.round(totalPitSpan / sampleStepM));
  const pitSamples = [];

  for (let i = 0; i <= pitSampleCount; i++) {
    const frac = i / pitSampleCount;
    const sMeters = entryStartM + frac * totalPitSpan;

    if (customExitSpline && sMeters > speedEndM) {
      const uExit = clamp((sMeters - speedEndM) / Math.max(1e-3, exitEndM - speedEndM), 0, 1);
      const totalCustomArc = customExitSpline[customExitSpline.length - 1].arc;
      const [fx, fz] = samplePolylineAtArc(customExitSpline, uExit * totalCustomArc);
      const tr = findClosestTrackFrameInWindow(
        trackSurface,
        startDist,
        fx,
        fz,
        speedEndM - 12,
        exitEndM + 20
      );
      const hw = tr.halfWidth;
      const mainBar = sideSign > 0 ? tr.leftBarrierOffset : tr.rightBarrierOffset;
      const tProf = evaluateExitTunnelProfile(sMeters, exitTunnel);

      const pitWallInner = hw + config.pitWallGap;
      const pitWallOuter = pitWallInner + config.pitWallThickness;
      const fastLaneHalf = config.fastLaneWidth * 0.5;
      const fastLaneCenterFull = pitWallOuter + fastLaneHalf;
      const fastLaneOuterFull = pitWallOuter + config.fastLaneWidth;
      const workingLaneOuterFull = fastLaneOuterFull + config.workingLaneWidth;
      const workingLaneCenterFull = fastLaneOuterFull + config.workingLaneWidth * 0.5;
      const garageBackFull = workingLaneOuterFull + config.garageDepth;

      const fastLaneCenter = ((fx - tr.x) * tr.nx + (fz - tr.z) * tr.nz) * sideSign;
      const tunnelHalfW = (exitTunnel?.widthM ?? 7.4) * 0.5;
      let innerHalfW = tunnelHalfW;
      let outerHalfW = tunnelHalfW;

      if (sMeters <= exitTunnel.startS) {
        const uPre = smoothstep01(
          clamp((sMeters - speedEndM) / Math.max(1e-3, exitTunnel.startS - speedEndM), 0, 1)
        );
        innerHalfW = lerp(fastLaneHalf, Math.min(3.2, tunnelHalfW), uPre);
        outerHalfW = lerp(workingLaneOuterFull - fastLaneCenterFull, tunnelHalfW, uPre);
      } else if (sMeters <= exitTunnel.startS + 30) {
        const uWide = smoothstep01(clamp((sMeters - exitTunnel.startS) / 30, 0, 1));
        innerHalfW = lerp(Math.min(3.2, tunnelHalfW), tunnelHalfW, uWide);
        outerHalfW = tunnelHalfW;
      } else if (sMeters > exitTunnel.endS) {
        const uMerge = smoothstep01(
          clamp((sMeters - exitTunnel.endS) / Math.max(12, exitEndM - exitTunnel.endS), 0, 1)
        );
        innerHalfW = lerp(tunnelHalfW, fastLaneHalf, uMerge);
        outerHalfW = lerp(tunnelHalfW, fastLaneHalf, uMerge);
      }

      const innerEdge = fastLaneCenter - innerHalfW;
      const fastOuterLocal = fastLaneCenter + fastLaneHalf;
      const workingOuterLocal = fastLaneCenter + outerHalfW;
      const endCapBlend = smoothstep01(
        clamp((exitEndM - sMeters) / Math.min(22, Math.max(12, exitEndM - exitTunnel.endS)), 0, 1)
      );
      const outerBarrierOffset = tProf.inTunnel
        ? workingOuterLocal
        : Math.max(workingOuterLocal + 0.25, mainBar + (workingOuterLocal - mainBar) * endCapBlend);

      const hasPitWall = sMeters >= pitWallStartM && sMeters <= pitWallEndM;
      const sampleY = tr.y - tProf.depthM;
      const ceilH = exitTunnel?.ceilingHeightM ?? 4.15;
      const isCoveredTunnel = Boolean(tProf.isCoveredTunnel && sampleY + ceilH < tr.y - 0.5);
      const isTunnelRamp = Boolean(tProf.inTunnel && !isCoveredTunnel);

      pitSamples.push({
        index: i,
        sMeters,
        pitArcDist: 0,
        trackArcDist: tr.arcDist,
        trackSampleIndex: tr.sampleIndex,
        zone: 'exit',
        blend: 1,
        workingBlend: 0,
        hasPitWall,
        inTunnel: tProf.inTunnel,
        isCoveredTunnel,
        isTunnelRamp,
        isCustomExitSpline: true,
        tunnelDepth: tProf.depthM,
        tunnelPortalFactor: tProf.portalFactor,
        tunnelHalfWidth: (innerHalfW + outerHalfW) * 0.5,
        x: fx,
        y: sampleY,
        trackY: tr.y,
        z: fz,
        tx: tr.tx,
        tz: tr.tz,
        nx: tr.nx,
        nz: tr.nz,
        trackX: tr.x,
        trackZ: tr.z,
        trackTx: tr.tx,
        trackTz: tr.tz,
        trackNx: tr.nx,
        trackNz: tr.nz,
        trackHalfWidth: hw,
        mainBarrierOffset: mainBar,
        pitWallInner,
        pitWallOuter,
        innerEdge,
        outerEdge: workingOuterLocal,
        outerBarrierOffset,
        fastLaneCenter,
        fastLaneOuter: fastOuterLocal,
        workingLaneCenter: workingLaneCenterFull,
        garageFront: workingLaneOuterFull,
        garageBack: garageBackFull,
      });
      continue;
    }

    const tr = sampleTrackAtSignedOffset(trackSurface, startDist, sMeters);
    const hw = tr.halfWidth;
    const mainBar = sideSign > 0 ? tr.leftBarrierOffset : tr.rightBarrierOffset;

    let blend = 1;
    let workingBlend = 1;
    let zone = 'speed_zone';
    if (sMeters < speedStartM) {
      const u = clamp((sMeters - entryStartM) / entrySpan, 0, 1);
      blend = smoothstep01(u);
      workingBlend = smoothstep01((u - 0.58) / 0.42);
      zone = 'entry';
    } else if (sMeters > speedEndM) {
      if (exitTunnel) {
        blend =
          sMeters <= exitTunnel.endS
            ? 1
            : smoothstep01(
                clamp((exitEndM - sMeters) / Math.max(12, exitEndM - exitTunnel.endS), 0, 1)
              );
        const preTunnelSpan = Math.max(3.5, exitTunnel.startS - speedEndM);
        workingBlend =
          sMeters < exitTunnel.startS
            ? smoothstep01(clamp((exitTunnel.startS - sMeters) / preTunnelSpan, 0, 1))
            : 0;
      } else {
        const u = clamp((exitEndM - sMeters) / exitSpan, 0, 1);
        blend = smoothstep01(u);
        workingBlend = smoothstep01((u - 0.58) / 0.42);
      }
      zone = 'exit';
    }

    const tProf =
      zone === 'exit' && exitTunnel
        ? evaluateExitTunnelProfile(sMeters, exitTunnel)
        : {
            inTunnel: false,
            isCoveredTunnel: false,
            isTunnelRamp: false,
            depthM: 0,
            lateralShiftM: 0,
            slopeY: 0,
            portalFactor: 0,
            u: 0,
          };

    const pitWallInner = hw + config.pitWallGap;
    const pitWallOuter = pitWallInner + config.pitWallThickness;
    const fastLaneHalf = config.fastLaneWidth * 0.5;
    const fastLaneCenterFull = pitWallOuter + fastLaneHalf;
    const fastLaneOuterFull = pitWallOuter + config.fastLaneWidth;
    const workingLaneOuterFull = fastLaneOuterFull + config.workingLaneWidth;
    const workingLaneCenterFull = fastLaneOuterFull + config.workingLaneWidth * 0.5;
    const garageBackFull = workingLaneOuterFull + config.garageDepth;

    // La centerline della fast lane si raccorda dolcemente dal margine pista verso fastLaneCenterFull
    const rampStartCenter = hw + 0.65;
    const fastLaneCenter =
      rampStartCenter + (fastLaneCenterFull - rampStartCenter) * blend + tProf.lateralShiftM;

    const tunnelHalfW = (exitTunnel?.widthM ?? 7.2) * 0.5;
    const innerEdge = tProf.inTunnel
      ? Math.max(hw + 1.8, fastLaneCenter - tunnelHalfW)
      : zone === 'speed_zone'
        ? pitWallOuter
        : Math.max(hw - 0.45, fastLaneCenter - fastLaneHalf);

    const fastOuterLocal = fastLaneCenter + fastLaneHalf;
    const workingOuterLocal = tProf.inTunnel
      ? fastLaneCenter + tunnelHalfW
      : fastOuterLocal + (workingLaneOuterFull - fastOuterLocal) * workingBlend;

    // Barriera esterna dell'ingresso/uscita che si raccorda senza buchi alla barriera principale
    const endCapBlend =
      sMeters < speedStartM
        ? smoothstep01(clamp((sMeters - entryStartM) / Math.min(22, entrySpan * 0.55), 0, 1))
        : sMeters > speedEndM
          ? smoothstep01(clamp((exitEndM - sMeters) / Math.min(22, exitSpan * 0.55), 0, 1))
          : 1;
    const outerBarrierOffset = tProf.inTunnel
      ? workingOuterLocal
      : zone === 'speed_zone'
        ? workingLaneOuterFull
        : Math.max(workingOuterLocal + 0.25, mainBar + (workingOuterLocal - mainBar) * endCapBlend);

    const hasPitWall = sMeters >= pitWallStartM && sMeters <= pitWallEndM;
    const sampleY = tr.y - tProf.depthM;
    const ceilH = exitTunnel?.ceilingHeightM ?? 4.2;
    const isCoveredTunnel = Boolean(
      tProf.inTunnel && (tProf.isCoveredTunnel ?? tProf.portalFactor > 0.14) && sampleY + ceilH < tr.y - 0.5
    );
    const isTunnelRamp = Boolean(tProf.inTunnel && !isCoveredTunnel);

    const fx = tr.x + tr.nx * sideSign * fastLaneCenter;
    const fz = tr.z + tr.nz * sideSign * fastLaneCenter;

    pitSamples.push({
      index: i,
      sMeters,
      pitArcDist: 0,
      trackArcDist: tr.arcDist,
      trackSampleIndex: tr.sampleIndex,
      zone,
      blend,
      workingBlend,
      hasPitWall,
      inTunnel: tProf.inTunnel,
      isCoveredTunnel,
      isTunnelRamp,
      isCustomExitSpline: false,
      tunnelDepth: tProf.depthM,
      tunnelPortalFactor: tProf.portalFactor,
      tunnelHalfWidth: tProf.inTunnel ? (outerBarrierOffset - innerEdge) * 0.5 : 0,
      x: fx,
      y: sampleY,
      trackY: tr.y,
      z: fz,
      tx: tr.tx,
      tz: tr.tz,
      nx: tr.nx,
      nz: tr.nz,
      trackX: tr.x,
      trackZ: tr.z,
      trackTx: tr.tx,
      trackTz: tr.tz,
      trackNx: tr.nx,
      trackNz: tr.nz,
      trackHalfWidth: hw,
      mainBarrierOffset: mainBar,
      pitWallInner,
      pitWallOuter,
      innerEdge,
      outerEdge: workingOuterLocal,
      outerBarrierOffset,
      fastLaneCenter,
      fastLaneOuter: fastOuterLocal,
      workingLaneCenter: workingLaneCenterFull,
      garageFront: workingLaneOuterFull,
      garageBack: garageBackFull,
    });
  }

  // Calcolo tangenti reali della curva fast lane e distanza arco pit lane + AABB completo
  let pitArc = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < pitSamples.length; i++) {
    const cur = pitSamples[i];
    if (i > 0) {
      const prev = pitSamples[i - 1];
      pitArc += Math.hypot(cur.x - prev.x, (cur.y ?? 0) - (prev.y ?? 0), cur.z - prev.z);
    }
    cur.pitArcDist = pitArc;

    const a = pitSamples[Math.max(0, i - 1)];
    const b = pitSamples[Math.min(pitSamples.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.max(1e-6, Math.hypot(dx, dz));
    cur.tx = dx / len;
    cur.tz = dz / len;
    cur.nx = cur.tz;
    cur.nz = -cur.tx;

    // Estende la AABB includendo sia il bordo pista che il retro dei box (o i margini spline tunnel)
    if (cur.isCustomExitSpline) {
      const [inX, inZ] = getPitSampleWorldXZ(cur, sideSign, cur.innerEdge - 2.0);
      const [outX, outZ] = getPitSampleWorldXZ(cur, sideSign, cur.outerBarrierOffset + 2.0);
      for (const px of [inX, outX, cur.trackX]) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
      }
      for (const pz of [inZ, outZ, cur.trackZ]) {
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
    } else {
      const pInnerX = cur.trackX + cur.trackNx * sideSign * cur.trackHalfWidth;
      const pInnerZ = cur.trackZ + cur.trackNz * sideSign * cur.trackHalfWidth;
      const outerSpan = Math.max(cur.outerBarrierOffset, cur.garageBack) + 2.0;
      const pOuterX = cur.trackX + cur.trackNx * sideSign * outerSpan;
      const pOuterZ = cur.trackZ + cur.trackNz * sideSign * outerSpan;

      for (const px of [pInnerX, pOuterX]) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
      }
      for (const pz of [pInnerZ, pOuterZ]) {
        if (pz < minZ) minZ = pz;
        if (pz > maxZ) maxZ = pz;
      }
    }
  }

  // Helper per interpolare un punto qualunque lungo pitSamples per sMeters
  const samplePitAtSMeters = (sTarget) => {
    const clampedS = clamp(sTarget, entryStartM, exitEndM);
    const f = ((clampedS - entryStartM) / totalPitSpan) * (pitSamples.length - 1);
    const i0 = Math.min(pitSamples.length - 2, Math.max(0, Math.floor(f)));
    const a = pitSamples[i0];
    const b = pitSamples[i0 + 1];
    const t = clamp(f - i0, 0, 1);

    const lerp = (va, vb) => va + (vb - va) * t;
    const rawTx = lerp(a.trackTx, b.trackTx);
    const rawTz = lerp(a.trackTz, b.trackTz);
    const tLen = Math.max(1e-6, Math.hypot(rawTx, rawTz));
    const trackTx = rawTx / tLen;
    const trackTz = rawTz / tLen;
    const trackNx = trackTz;
    const trackNz = -trackTx;

    const rawFTx = lerp(a.tx, b.tx);
    const rawFTz = lerp(a.tz, b.tz);
    const fLen = Math.max(1e-6, Math.hypot(rawFTx, rawFTz));

    return {
      sMeters: clampedS,
      pitArcDist: lerp(a.pitArcDist, b.pitArcDist),
      y: lerp(a.y, b.y),
      trackY: lerp(a.trackY ?? a.y, b.trackY ?? b.y),
      tunnelDepth: lerp(a.tunnelDepth ?? 0, b.tunnelDepth ?? 0),
      x: lerp(a.x, b.x),
      z: lerp(a.z, b.z),
      tx: rawFTx / fLen,
      tz: rawFTz / fLen,
      trackX: lerp(a.trackX, b.trackX),
      trackZ: lerp(a.trackZ, b.trackZ),
      trackTx,
      trackTz,
      trackNx,
      trackNz,
      trackHalfWidth: lerp(a.trackHalfWidth, b.trackHalfWidth),
      pitWallInner: lerp(a.pitWallInner, b.pitWallInner),
      pitWallOuter: lerp(a.pitWallOuter, b.pitWallOuter),
      fastLaneCenter: lerp(a.fastLaneCenter, b.fastLaneCenter),
      fastLaneOuter: lerp(a.fastLaneOuter, b.fastLaneOuter),
      workingLaneCenter: lerp(a.workingLaneCenter, b.workingLaneCenter),
      garageFront: lerp(a.garageFront, b.garageFront),
      garageBack: lerp(a.garageBack, b.garageBack),
    };
  };

  // Costruzione 11 Box Scuderie (ordine ufficiale F1_2026_TEAMS)
  const teams = Object.values(F1_2026_TEAMS);
  const garageCount = teams.length; // 11
  const padStart = Math.min(8, speedSpan * 0.05);
  const padEnd = Math.min(8, speedSpan * 0.05);
  const garageRowStartM = speedStartM + padStart;
  const garageRowEndM = speedEndM - padEnd;
  const usableSpan = Math.max(88, garageRowEndM - garageRowStartM);
  const bayWidth = usableSpan / garageCount;

  const garages = [];
  const garageByTeamId = {};

  for (let idx = 0; idx < garageCount; idx++) {
    const team = teams[idx];
    const sCenterM = garageRowStartM + (idx + 0.5) * bayWidth;
    const frame = samplePitAtSMeters(sCenterM);
    const heading = Math.atan2(frame.trackTx, frame.trackTz);

    // Vettore unitario che punta dalla fascia box verso la fast lane (uscita garage)
    const outX = -frame.trackNx * sideSign;
    const outZ = -frame.trackNz * sideSign;
    const garageCenterLat = (frame.garageFront + frame.garageBack) * 0.5;

    const toWorld = (latM, fwdM = 0) => ({
      x: frame.trackX + frame.trackNx * sideSign * latM + frame.trackTx * fwdM,
      y: frame.y,
      z: frame.trackZ + frame.trackNz * sideSign * latM + frame.trackTz * fwdM,
    });

    const garageObj = {
      teamIndex: idx,
      teamId: team.id,
      teamName: team.name,
      primaryColor: team.primaryColor,
      secondaryColor: team.secondaryColor,
      wingColor: team.wingColor,
      sCenterM,
      sStartM: garageRowStartM + idx * bayWidth,
      sEndM: garageRowStartM + (idx + 1) * bayWidth,
      pitArcDist: frame.pitArcDist,
      bayWidth,
      depth: config.garageDepth,
      height: config.garageHeight,
      heading,
      tx: frame.trackTx,
      tz: frame.trackTz,
      nx: frame.trackNx,
      nz: frame.trackNz,
      outX,
      outZ,
      centerPos: toWorld(garageCenterLat),
      frontPos: toWorld(frame.garageFront),
      backPos: toWorld(frame.garageBack),
      pitStopPos: { ...toWorld(frame.workingLaneCenter), heading },
      fastLanePos: { ...toWorld(frame.fastLaneCenter), heading },
      garageFrontOffset: frame.garageFront,
      garageBackOffset: frame.garageBack,
      workingLaneOffset: frame.workingLaneCenter,
      fastLaneOffset: frame.fastLaneCenter,
    };
    garages.push(garageObj);
    garageByTeamId[team.id] = garageObj;
  }

  // Costruzione 22 Stalli Pilota (2 per ogni scuderia)
  const teamSlotCounter = {};
  const stalls = [];
  const stallByDriverId = {};

  for (let i = 0; i < F1_2026_DRIVERS.length; i++) {
    const driver = F1_2026_DRIVERS[i];
    const garage = garageByTeamId[driver.teamId] || garages[i % garages.length];
    const slotInTeam = teamSlotCounter[garage.teamId] ?? 0;
    teamSlotCounter[garage.teamId] = slotInTeam + 1;

    const localLongOffset = (slotInTeam === 0 ? -0.23 : 0.23) * garage.bayWidth;
    const stallSMeters = garage.sCenterM + localLongOffset;
    const frame = samplePitAtSMeters(stallSMeters);

    // Orientamento vettura nel box: muso rivolto verso la fast lane con leggera inclinazione (+28°) verso l'uscita
    const outX = -frame.trackNx * sideSign;
    const outZ = -frame.trackNz * sideSign;
    const exitMixX = outX * 0.88 + frame.trackTx * 0.47;
    const exitMixZ = outZ * 0.88 + frame.trackTz * 0.47;
    const garageHeading = Math.atan2(exitMixX, exitMixZ);
    const laneHeading = Math.atan2(frame.trackTx, frame.trackTz);

    const interiorLat = frame.garageFront + Math.min(config.garageDepth * 0.48, 3.1);
    const mergeFrame = samplePitAtSMeters(Math.min(speedEndM - 3, stallSMeters + 11));

    const stall = {
      stallIndex: i,
      slotInTeam,
      driverId: driver.id,
      driverName: driver.name,
      driverCode: driver.code,
      driverNumber: driver.number,
      teamId: garage.teamId,
      teamIndex: garage.teamIndex,
      sMeters: stallSMeters,
      pitArcDist: frame.pitArcDist,
      garageInteriorPos: {
        x: frame.trackX + frame.trackNx * sideSign * interiorLat,
        y: frame.y,
        z: frame.trackZ + frame.trackNz * sideSign * interiorLat,
        heading: garageHeading,
      },
      pitStopPos: {
        x: garage.pitStopPos.x,
        y: garage.pitStopPos.y,
        z: garage.pitStopPos.z,
        heading: garage.heading,
      },
      mergePointPos: {
        x: mergeFrame.x,
        y: mergeFrame.y,
        z: mergeFrame.z,
        heading: Math.atan2(mergeFrame.tx, mergeFrame.tz),
      },
      laneHeading,
    };

    stalls.push(stall);
    stallByDriverId[driver.id] = stall;
  }

  // Maschera campioni della pista principale dove la barriera lato pit va omessa
  // (sostituita dall'apertura ingresso/uscita + muretto pit wall dedicato)
  // e maschera varchi ingresso/uscita dove aprire anche cordolo e linea bianca sul bordo pista.
  const mainBarrierSkipMask = new Array(sampleCount).fill(false);
  const tunnelRampSkipMask = new Array(sampleCount).fill(false);
  const pitOpeningSkipMask = new Array(sampleCount).fill(false);
  const tunnelSamplesList = exitTunnel ? pitSamples.filter((s) => s.inTunnel) : [];
  const coveredList = exitTunnel ? pitSamples.filter((s) => s.isCoveredTunnel) : [];
  const firstCoveredTrackS =
    coveredList.length > 0
      ? signedArcDelta(coveredList[0].trackArcDist, startDist, totalLength)
      : null;
  const lastCoveredTrackS =
    coveredList.length > 0
      ? signedArcDelta(coveredList[coveredList.length - 1].trackArcDist, startDist, totalLength)
      : null;
  const firstMergeSample = exitTunnel ? pitSamples.find((s) => s.sMeters > exitTunnel.endS) : null;
  const exitMergeTrackS = firstMergeSample
    ? signedArcDelta(firstMergeSample.trackArcDist, startDist, totalLength)
    : exitTunnel?.endS ?? speedEndM;

  for (let i = 0; i < sampleCount; i++) {
    const sDelta = signedArcDelta(samples[i].distance, startDist, totalLength);
    if (exitTunnel?.mode === 'underpass_turn1' && firstCoveredTrackS !== null && lastCoveredTrackS !== null) {
      // Con tunnel sotto Curva 1, la barriera sinistra del rettilineo/Curva 1 sopra la volta coperta resta 100% continua.
      // Si apre solo lungo box/rampe a cielo aperto e lungo l'immissione finale dopo Curva 1.
      const inEntryOrDescRamp = sDelta >= entryStartM - 1.5 && sDelta <= firstCoveredTrackS;
      const inAscRampOrMerge = sDelta >= lastCoveredTrackS && sDelta <= exitEndM + 1.5;
      const inDescRampZone = sDelta >= pitWallEndM && sDelta <= firstCoveredTrackS;
      const inAscRampZone = sDelta >= lastCoveredTrackS && sDelta <= exitMergeTrackS;
      if (inDescRampZone || inAscRampZone) {
        tunnelRampSkipMask[i] = true;
      }
      if (inEntryOrDescRamp || inAscRampOrMerge) {
        mainBarrierSkipMask[i] = true;
      }
      if (
        (sDelta >= entryStartM && sDelta <= pitWallStartM) ||
        (sDelta >= exitMergeTrackS && sDelta <= exitEndM)
      ) {
        pitOpeningSkipMask[i] = true;
      }
    } else if (exitTunnel) {
      const tunnelCoverDepth = (exitTunnel?.ceilingHeightM ?? 4.2) + 0.55;
      const tProf = evaluateExitTunnelProfile(sDelta, exitTunnel);
      const inUncoveredTunnelRamp = tProf.inTunnel && tProf.depthM < tunnelCoverDepth;
      const inEntryOrGarage = sDelta >= entryStartM - 1.5 && sDelta <= pitWallEndM + 1.5;
      const inSurfaceRejoin = sDelta >= exitTunnel.endS - 1.5 && sDelta <= exitEndM + 1.5;
      if (inUncoveredTunnelRamp) {
        tunnelRampSkipMask[i] = true;
      }
      if (inEntryOrGarage || inSurfaceRejoin || inUncoveredTunnelRamp) {
        mainBarrierSkipMask[i] = true;
      }
      if (
        (sDelta >= entryStartM && sDelta <= pitWallStartM) ||
        (sDelta >= exitTunnel.endS && sDelta <= exitEndM)
      ) {
        pitOpeningSkipMask[i] = true;
      }
    } else {
      if (sDelta >= entryStartM - 1.5 && sDelta <= exitEndM + 1.5) {
        mainBarrierSkipMask[i] = true;
      }
      if (
        (sDelta >= entryStartM && sDelta <= pitWallStartM) ||
        (sDelta >= pitWallEndM && sDelta <= exitEndM)
      ) {
        pitOpeningSkipMask[i] = true;
      }
    }
  }

  // Riferimenti linee inizio/fine limite velocità (per segnaletica 3D e Pit Limiter Step 3)
  const speedLimitStartFrame = samplePitAtSMeters(speedStartM);
  const speedLimitEndFrame = samplePitAtSMeters(speedEndM);
  const entryFrame = samplePitAtSMeters(entryStartM);
  const exitFrame = samplePitAtSMeters(exitEndM);

  const midFrame = samplePitAtSMeters((speedStartM + speedEndM) * 0.5);
  const tunnelSamples = tunnelSamplesList;

  return {
    trackId,
    config,
    pitStyle: config.pitStyle || 'permanent_modern',
    exitTunnel,
    tunnelSamples,
    side: config.side,
    sideSign,
    speedLimitKmh: config.speedLimitKmh,
    speedLimitMs: config.speedLimitKmh / 3.6,
    lengthMeters: config.lengthMeters,
    startIdx,
    startDist,
    entryStartM,
    speedStartM,
    speedEndM,
    exitEndM,
    pitWallStartM,
    pitWallEndM,
    garageRowStartM,
    garageRowEndM,
    bayWidth,
    totalPitArcLength: pitArc,
    pitWallInnerNominal: midFrame.pitWallInner,
    pitWallOuterNominal: midFrame.pitWallOuter,
    fastLaneOffsetNominal: midFrame.fastLaneCenter,
    workingLaneOffsetNominal: midFrame.workingLaneCenter,
    garageFrontNominal: midFrame.garageFront,
    garageBackNominal: midFrame.garageBack,
    samples: pitSamples,
    garages,
    garageByTeamId,
    stalls,
    stallByDriverId,
    mainBarrierSkipMask,
    pitOpeningSkipMask,
    speedLimitStartFrame,
    speedLimitEndFrame,
    entryFrame,
    exitFrame,
    bounds: { minX, maxX, minZ, maxZ },
  };
}

function resetPitQueryOut(out) {
  out.inPitCorridor = false;
  out.inPitLane = false;
  out.inGarage = false;
  out.zone = null;
  out.hasPitWall = false;
  out.inTunnel = false;
  out.isCoveredTunnel = false;
  out.isTunnelRamp = false;
  out.isCustomExitSpline = false;
  out.tunnelDepth = 0;
  out.tunnelPortalFactor = 0;
  out.tunnelCeilingHeight = 0;
  out.tunnelHalfWidth = 0;
  out.trackY = 0;
  out.pitArcDist = 0;
  out.sMeters = 0;
  out.sampleX = 0;
  out.sampleZ = 0;
  out.nx = 0;
  out.nz = 0;
  out.lateralFromTrackCenter = 0;
  out.lateralFromFastLane = 0;
  out.distanceToOwnBox = Infinity;
  out.sample = null;
  return out;
}

/**
 * Variante zero-GC di queryPitLane che popola `out`, con filtro verticale opzionale `carY` per tunnel multi-livello.
 */
export function queryPitLaneInto(pitLane, x, z, teamId = null, out = {}, carY = null) {
  if (!pitLane || !pitLane.samples || pitLane.samples.length < 2) {
    return resetPitQueryOut(out);
  }

  const b = pitLane.bounds;
  const pad = 6.0;
  if (x < b.minX - pad || x > b.maxX + pad || z < b.minZ - pad || z > b.maxZ + pad) {
    return resetPitQueryOut(out);
  }

  const { samples, sideSign } = pitLane;
  const n = samples.length;
  let bestDistSq = Infinity;
  let bestIdx = 0;
  let bestT = 0;

  for (let i = 0; i < n - 1; i++) {
    const a = samples[i];
    const c = samples[i + 1];
    let t;
    let cx;
    let cz;

    if (a.isCustomExitSpline || c.isCustomExitSpline) {
      const abx = c.x - a.x;
      const abz = c.z - a.z;
      const lenSq = Math.max(1e-6, abx * abx + abz * abz);
      t = clamp(((x - a.x) * abx + (z - a.z) * abz) / lenSq, 0, 1);
      cx = a.x + abx * t;
      cz = a.z + abz * t;
    } else {
      const abx = c.trackX - a.trackX;
      const abz = c.trackZ - a.trackZ;
      const lenSq = Math.max(1e-6, abx * abx + abz * abz);
      t = clamp(((x - a.trackX) * abx + (z - a.trackZ) * abz) / lenSq, 0, 1);

      const px = a.trackX + abx * t;
      const pz = a.trackZ + abz * t;
      const nx = a.trackNx + (c.trackNx - a.trackNx) * t;
      const nz = a.trackNz + (c.trackNz - a.trackNz) * t;
      const fl = a.fastLaneCenter + (c.fastLaneCenter - a.fastLaneCenter) * t;
      cx = px + nx * sideSign * fl;
      cz = pz + nz * sideSign * fl;
    }

    const dx = x - cx;
    const dz = z - cz;
    const distSq = dx * dx + dz * dz;

    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestIdx = i;
      bestT = t;
    }
  }

  const a = samples[bestIdx];
  const c = samples[bestIdx + 1];
  const t = bestT;
  const isCustom = Boolean(a.isCustomExitSpline || c.isCustomExitSpline);

  const trackX = a.trackX + (c.trackX - a.trackX) * t;
  const trackZ = a.trackZ + (c.trackZ - a.trackZ) * t;
  const rawTx = a.trackTx + (c.trackTx - a.trackTx) * t;
  const rawTz = a.trackTz + (c.trackTz - a.trackTz) * t;
  const tLen = Math.max(1e-6, Math.hypot(rawTx, rawTz));
  const trackTx = rawTx / tLen;
  const trackTz = rawTz / tLen;
  const trackNx = trackTz;
  const trackNz = -trackTx;

  const rawFTx = a.tx + (c.tx - a.tx) * t;
  const rawFTz = a.tz + (c.tz - a.tz) * t;
  const fLen = Math.max(1e-6, Math.hypot(rawFTx, rawFTz));
  const ftx = rawFTx / fLen;
  const ftz = rawFTz / fLen;
  const fnx = ftz;
  const fnz = -ftx;

  const fastLaneCenter = a.fastLaneCenter + (c.fastLaneCenter - a.fastLaneCenter) * t;
  const sampleX = isCustom
    ? a.x + (c.x - a.x) * t
    : trackX + trackNx * sideSign * fastLaneCenter;
  const sampleZ = isCustom
    ? a.z + (c.z - a.z) * t
    : trackZ + trackNz * sideSign * fastLaneCenter;

  if (isCustom) {
    const longErrCustom = (x - sampleX) * ftx + (z - sampleZ) * ftz;
    if (bestIdx === n - 2 && t >= 0.999 && longErrCustom > 2.0) {
      return resetPitQueryOut(out);
    }
  } else {
    const longErr = (x - trackX) * trackTx + (z - trackZ) * trackTz;
    if ((bestIdx === 0 && t <= 0.001 && longErr < -2.0) || (bestIdx === n - 2 && t >= 0.999 && longErr > 2.0)) {
      return resetPitQueryOut(out);
    }
  }

  const sMeters = a.sMeters + (c.sMeters - a.sMeters) * t;
  const pitArcDist = a.pitArcDist + (c.pitArcDist - a.pitArcDist) * t;
  const elevation = a.y + (c.y - a.y) * t;
  const trackY = (a.trackY ?? a.y) + ((c.trackY ?? c.y) - (a.trackY ?? a.y)) * t;
  const tunnelDepth = (a.tunnelDepth ?? 0) + ((c.tunnelDepth ?? 0) - (a.tunnelDepth ?? 0)) * t;
  const tunnelPortalFactor =
    (a.tunnelPortalFactor ?? 0) + ((c.tunnelPortalFactor ?? 0) - (a.tunnelPortalFactor ?? 0)) * t;
  const sampleInTunnel = Boolean(
    pitLane.exitTunnel && sMeters >= pitLane.exitTunnel.startS && sMeters <= pitLane.exitTunnel.endS
  );
  const sampleIsCovered = Boolean(
    sampleInTunnel &&
      ((a.isCoveredTunnel && c.isCoveredTunnel) ||
        elevation + (pitLane.exitTunnel?.ceilingHeightM ?? 4.15) < trackY - 0.5)
  );
  const trackHalfWidth = a.trackHalfWidth + (c.trackHalfWidth - a.trackHalfWidth) * t;
  const pitWallInner = a.pitWallInner + (c.pitWallInner - a.pitWallInner) * t;
  const pitWallOuter = a.pitWallOuter + (c.pitWallOuter - a.pitWallOuter) * t;
  const innerEdge = a.innerEdge + (c.innerEdge - a.innerEdge) * t;
  const outerEdge = a.outerEdge + (c.outerEdge - a.outerEdge) * t;
  const outerBarrierOffset = a.outerBarrierOffset + (c.outerBarrierOffset - a.outerBarrierOffset) * t;
  const garageFront = a.garageFront + (c.garageFront - a.garageFront) * t;
  const garageBack = a.garageBack + (c.garageBack - a.garageBack) * t;
  const hasPitWall = sMeters >= pitLane.pitWallStartM && sMeters <= pitLane.pitWallEndM;

  let lateralFromFastLane;
  let d;
  if (isCustom) {
    lateralFromFastLane = ((x - sampleX) * fnx + (z - sampleZ) * fnz) * sideSign;
    d = fastLaneCenter + lateralFromFastLane;
  } else {
    d = ((x - trackX) * trackNx + (z - trackZ) * trackNz) * sideSign;
    lateralFromFastLane = d - fastLaneCenter;
  }

  const verticalMatchesPit =
    carY === null || !Number.isFinite(carY) || Math.abs(carY - elevation) < 2.6;

  const isSpeedSpan = sMeters >= pitLane.speedStartM && sMeters <= pitLane.speedEndM;
  const isEntrySpan = sMeters < pitLane.speedStartM;
  const inPitCorridor = !sampleIsCovered && d >= trackHalfWidth - 0.5 && d <= garageBack + 1.5;

  let inPitLane = false;
  let inGarage = false;
  let zone = null;

  if (verticalMatchesPit) {
    if (isSpeedSpan) {
      if (d >= pitWallOuter - 0.35 && d <= garageFront + 0.4) {
        inPitLane = true;
        zone = 'speed_zone';
      } else if (d > garageFront + 0.4 && d <= garageBack + 0.8) {
        inPitLane = true;
        inGarage = true;
        zone = 'garage';
      }
    } else if (sampleInTunnel) {
      const innerTol = sampleIsCovered ? 1.2 : 0.35;
      const outerTol = sampleIsCovered ? 1.2 : 0.55;
      if (d >= innerEdge - innerTol && d <= outerBarrierOffset + outerTol) {
        inPitLane = true;
        zone = 'exit';
      }
    } else if (isCustom) {
      if (d >= Math.max(trackHalfWidth + 0.15, innerEdge - 0.35) && d <= Math.max(outerEdge, outerBarrierOffset) + 0.45) {
        inPitLane = true;
        zone = 'exit';
      }
    } else {
      const rampInnerThreshold = Math.max(trackHalfWidth - 0.15, innerEdge - 0.3);
      if (d >= rampInnerThreshold && d <= Math.max(outerEdge, outerBarrierOffset) + 0.35) {
        if (d > trackHalfWidth + 0.15) {
          inPitLane = true;
          zone = isEntrySpan ? 'entry' : 'exit';
        }
      }
    }
  }

  const inTunnel = Boolean(inPitLane && sampleInTunnel && verticalMatchesPit);
  const isCoveredTunnel = Boolean(inTunnel && sampleIsCovered);
  const isTunnelRamp = Boolean(inTunnel && !isCoveredTunnel);

  let distanceToOwnBox = Infinity;
  const teamKey = teamId ? String(teamId).toLowerCase() : null;
  const ownGarage =
    (teamKey && pitLane.sessionGarageByTeamId?.[teamKey]) ||
    (teamKey && pitLane.garageByTeamId?.[teamKey]) ||
    pitLane.garages?.[0] ||
    null;
  if (ownGarage?.pitStopPos) {
    const own = ownGarage.pitStopPos;
    distanceToOwnBox = Math.hypot(x - own.x, z - own.z);
  }

  out.inPitCorridor = inPitCorridor;
  out.inPitLane = inPitLane;
  out.inGarage = inGarage;
  out.zone = zone;
  out.hasPitWall = hasPitWall;
  out.inTunnel = inTunnel;
  out.isCoveredTunnel = isCoveredTunnel;
  out.isTunnelRamp = isTunnelRamp;
  out.isCustomExitSpline = isCustom;
  out.tunnelDepth = tunnelDepth;
  out.tunnelPortalFactor = tunnelPortalFactor;
  out.tunnelCeilingHeight = inTunnel ? pitLane.exitTunnel?.ceilingHeightM ?? 4.15 : 0;
  out.tunnelHalfWidth = (outerBarrierOffset - innerEdge) * 0.5;
  out.trackY = trackY;
  out.pitArcDist = pitArcDist;
  out.sMeters = sMeters;
  out.elevation = elevation;
  out.sampleX = sampleX;
  out.sampleZ = sampleZ;
  out.nx = fnx;
  out.nz = fnz;
  out.lateralFromTrackCenter = d;
  out.lateralFromFastLane = lateralFromFastLane;
  out.trackHalfWidth = trackHalfWidth;
  out.pitWallInner = pitWallInner;
  out.pitWallOuter = pitWallOuter;
  out.innerEdge = innerEdge;
  out.outerEdge = outerEdge;
  out.outerBarrierOffset = outerBarrierOffset;
  out.fastLaneCenter = fastLaneCenter;
  out.garageFront = garageFront;
  out.garageBack = garageBack;
  out.trackX = trackX;
  out.trackZ = trackZ;
  out.trackTx = trackTx;
  out.trackTz = trackTz;
  out.trackNx = trackNx;
  out.trackNz = trackNz;
  out.tx = ftx;
  out.tz = ftz;
  out.sideSign = sideSign;
  out.distanceToOwnBox = distanceToOwnBox;
  out.sample = a;
  return out;
}

/**
 * Interroga in modo rapido e deterministico la posizione (x, z) rispetto alla pit lane.
 * @param {ReturnType<typeof buildPitLaneData> | null} pitLane
 * @param {number} x
 * @param {number} z
 * @param {string | null} [teamId=null]
 * @param {number | null} [carY=null]
 */
export function queryPitLane(pitLane, x, z, teamId = null, carY = null) {
  return queryPitLaneInto(pitLane, x, z, teamId, {}, carY);
}

/**
 * Verifica se un punto (x, z) ricade nell'ingombro della pit lane / edificio box (con margine).
 * Usata da TrackBuilder.addParkTrees e sculptGrassGeometry.
 */
export function isInsidePitFootprint(pitLane, x, z, margin = 10.0) {
  if (!pitLane || !pitLane.samples || pitLane.samples.length < 2) return false;
  const b = pitLane.bounds;
  if (
    x < b.minX - margin ||
    x > b.maxX + margin ||
    z < b.minZ - margin ||
    z > b.maxZ + margin
  ) {
    return false;
  }

  const { samples, sideSign } = pitLane;
  for (let i = 0; i < samples.length; i += 2) {
    const s = samples[i];
    if (s.isCoveredTunnel) continue;
    if (s.isCustomExitSpline) {
      const halfSpan = Math.max(s.tunnelHalfWidth ?? 3.7, 3.7) + margin;
      if (Math.hypot(x - s.x, z - s.z) <= halfSpan) {
        return true;
      }
      continue;
    }
    const dx = x - s.trackX;
    const dz = z - s.trackZ;
    const along = dx * s.trackTx + dz * s.trackTz;
    if (Math.abs(along) > margin + 5.0) continue;
    const lat = (dx * s.trackNx + dz * s.trackNz) * sideSign;
    if (lat >= s.trackHalfWidth - 2.0 && lat <= s.garageBack + margin) {
      return true;
    }
  }
  return false;
}

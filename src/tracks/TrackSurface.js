/**
 * Sistema Piste matematico/fisico in JavaScript puro (Step 3).
 * Valuta la spline chiusa (Catmull-Rom centripeta), pre-campiona il tracciato
 * a passo uniforme e permette di interrogare in O(1) ammortizzato:
 * - la superficie sotto una vettura ('asphalt', 'pitlane', 'kerb', 'grass');
 * - la distanza laterale dal centro pista e dalle barriere;
 * - tangente e normale per la fisica delle collisioni.
 */

import { buildPitLaneData, queryPitLaneInto } from './PitLaneGeometry.js';
import { computeTrackRacingLine } from '../ai/RacingLineSolver.js';
import { getCachedRealRacelineData } from '../ai/RealRacelineLoader.js';
import { getTrackBiomeConfig } from './TrackBiomes.js';
import { getTrackVisualStyle } from './TrackVisualStyles.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function normalizeSectorSplits(raw) {
  if (
    Array.isArray(raw) &&
    raw.length >= 2 &&
    Number.isFinite(raw[0]) &&
    Number.isFinite(raw[1]) &&
    raw[0] > 0.05 &&
    raw[1] > raw[0] + 0.05 &&
    raw[1] < 0.95
  ) {
    return [raw[0], raw[1], 1.0];
  }
  return [0.33, 0.66, 1.0];
}

function findTrackStartSampleIndex(samples, startTransform = null) {
  const tx = startTransform && Number.isFinite(startTransform.x) ? startTransform.x : 0;
  const tz = startTransform && Number.isFinite(startTransform.z) ? startTransform.z : 0;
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

function evalCentripetalSegment(p0, p1, p2, p3, u) {
  const d01 = Math.max(1e-4, Math.hypot(p1[0] - p0[0], p1[2] - p0[2]));
  const d12 = Math.max(1e-4, Math.hypot(p2[0] - p1[0], p2[2] - p1[2]));
  const d23 = Math.max(1e-4, Math.hypot(p3[0] - p2[0], p3[2] - p2[2]));

  const t0 = 0;
  const t1 = t0 + Math.sqrt(d01);
  const t2 = t1 + Math.sqrt(d12);
  const t3 = t2 + Math.sqrt(d23);

  const t = t1 + u * (t2 - t1);

  const lerpPt = (a, b, ta, tb) => {
    const denom = Math.max(1e-6, tb - ta);
    const w0 = (tb - t) / denom;
    const w1 = (t - ta) / denom;
    return [
      a[0] * w0 + b[0] * w1,
      a[1] * w0 + b[1] * w1,
      a[2] * w0 + b[2] * w1,
    ];
  };

  const A1 = lerpPt(p0, p1, t0, t1);
  const A2 = lerpPt(p1, p2, t1, t2);
  const A3 = lerpPt(p2, p3, t2, t3);

  const B1 = lerpPt(A1, A2, t0, t2);
  const B2 = lerpPt(A2, A3, t1, t3);

  return lerpPt(B1, B2, t1, t2);
}

function smoothControlPoints(rawPts) {
  const n = rawPts?.length || 0;
  if (n < 6) return rawPts;
  const work = [];
  for (let i = 0; i < n; i++) {
    const prev = rawPts[(i - 1 + n) % n];
    const cur = rawPts[i];
    const next = rawPts[(i + 1) % n];
    const v1x = cur[0] - prev[0];
    const v1z = cur[2] - prev[2];
    const v2x = next[0] - cur[0];
    const v2z = next[2] - cur[2];
    const l1 = Math.hypot(v1x, v1z);
    const l2 = Math.hypot(v2x, v2z);
    if (l1 > 3.2 && l2 > 3.2) {
      const cosA = clamp((v1x * v2x + v1z * v2z) / (l1 * l2), -1, 1);
      const ang = Math.acos(cosA);
      if (ang > 0.20) {
        const flankFrac = clamp(0.18 + (ang - 0.20) * 0.14, 0.18, 0.28);
        const relaxWeight = clamp((ang - 0.20) / 1.05, 0.10, 0.45);
        const preX = cur[0] - v1x * flankFrac;
        const preY = cur[1] - (cur[1] - prev[1]) * flankFrac;
        const preZ = cur[2] - v1z * flankFrac;
        const postX = cur[0] + v2x * flankFrac;
        const postY = cur[1] + (next[1] - cur[1]) * flankFrac;
        const postZ = cur[2] + v2z * flankFrac;

        const targetX = (preX + postX) * 0.5;
        const targetZ = (preZ + postZ) * 0.5;
        let dx = (targetX - cur[0]) * relaxWeight;
        let dz = (targetZ - cur[2]) * relaxWeight;
        const dLen = Math.hypot(dx, dz);
        if (dLen > 0.75) {
          const scale = 0.75 / dLen;
          dx *= scale;
          dz *= scale;
        }
        work.push([preX, preY, preZ]);
        work.push([cur[0] + dx, cur[1], cur[2] + dz]);
        work.push([postX, postY, postZ]);
        continue;
      }
    }
    work.push([cur[0], cur[1], cur[2]]);
  }
  return work;
}

const _fullTrackSurfaceCache = new WeakMap();
const _previewTrackSurfaceCache = new WeakMap();

/**
 * Crea una TrackSurface ultra-leggera (<2 ms) per l'anteprima 3D istantanea in Track Select
 * e per la Mappa del Vento in lobby (salta O(N²) barriere, pit lane e solver traiettoria).
 */
export function createTrackPreviewSurface(trackData, sampleCount = 480) {
  if (!trackData || !Array.isArray(trackData.controlPoints)) return null;
  let byCount = _previewTrackSurfaceCache.get(trackData);
  if (byCount?.has(sampleCount)) {
    return byCount.get(sampleCount);
  }

  const pts = smoothControlPoints(trackData.controlPoints);
  const nPts = pts.length;
  const rawStepsPerSeg = 16;
  const rawPoints = [];
  const rawLengths = [0];
  let totalLength = 0;

  for (let i = 0; i < nPts; i++) {
    const p0 = pts[(i - 1 + nPts) % nPts];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % nPts];
    const p3 = pts[(i + 2) % nPts];

    for (let s = 0; s < rawStepsPerSeg; s++) {
      const u = s / rawStepsPerSeg;
      const pt = evalCentripetalSegment(p0, p1, p2, p3, u);
      if (rawPoints.length > 0) {
        const prev = rawPoints[rawPoints.length - 1];
        totalLength += Math.hypot(pt[0] - prev[0], pt[2] - prev[2]);
        rawLengths.push(totalLength);
      }
      rawPoints.push(pt);
    }
  }

  const firstPt = rawPoints[0];
  const lastPt = rawPoints[rawPoints.length - 1];
  totalLength += Math.hypot(firstPt[0] - lastPt[0], firstPt[2] - lastPt[2]);
  rawPoints.push(firstPt);
  rawLengths.push(totalLength);

  const trackWidth = trackData.width ?? 12.0;
  const baseHalf = trackWidth * 0.5;
  const isStreet = Boolean(trackData.isStreet);
  const kerbWidth = isStreet ? 0.95 : 1.35;
  const runoffWidth = trackData.runoffWidth ?? (isStreet ? 2.4 : 8.5);
  const visualStyle = getTrackVisualStyle(trackData, getTrackBiomeConfig(trackData));
  const runoffMode = visualStyle?.runoffMode || (isStreet ? 'street' : 'gravel');
  const barrierOffset = baseHalf + runoffWidth;
  const sectorSplits = normalizeSectorSplits(trackData.sectorSplits);

  const samples = new Array(sampleCount);
  let rawIdx = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < sampleCount; i++) {
    const targetDist = (i / sampleCount) * totalLength;
    while (rawIdx < rawLengths.length - 2 && rawLengths[rawIdx + 1] < targetDist) {
      rawIdx++;
    }
    const segStartDist = rawLengths[rawIdx];
    const segEndDist = rawLengths[rawIdx + 1];
    const segLen = Math.max(1e-6, segEndDist - segStartDist);
    const alpha = clamp((targetDist - segStartDist) / segLen, 0, 1);

    const a = rawPoints[rawIdx];
    const b = rawPoints[rawIdx + 1];
    const x = a[0] + (b[0] - a[0]) * alpha;
    const y = a[1] + (b[1] - a[1]) * alpha;
    const z = a[2] + (b[2] - a[2]) * alpha;

    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;

    samples[i] = {
      index: i,
      distance: targetDist,
      x,
      y,
      z,
      tx: 0,
      tz: 1,
      nx: 1,
      nz: 0,
      halfWidth: baseHalf,
      hasKerb: false,
      leftHasKerb: false,
      rightHasKerb: false,
      leftBarrierOffset: barrierOffset,
      rightBarrierOffset: barrierOffset,
    };
  }

  for (let i = 0; i < sampleCount; i++) {
    const prev = samples[(i - 1 + sampleCount) % sampleCount];
    const next = samples[(i + 1) % sampleCount];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.max(1e-6, Math.hypot(dx, dz));
    const tx = dx / len;
    const tz = dz / len;
    samples[i].tx = tx;
    samples[i].tz = tz;
    samples[i].nx = tz;
    samples[i].nz = -tx;
  }

  // Rilevamento rapido cordoli sulle curve
  const avgStepM = Math.max(1, totalLength / sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const a = samples[(i - 2 + sampleCount) % sampleCount];
    const b = samples[(i + 2) % sampleCount];
    const cross = a.tx * b.tz - a.tz * b.tx;
    const dot = a.tx * b.tx + a.tz * b.tz;
    const curv = Math.abs(Math.atan2(cross, dot)) / Math.max(1, 4 * avgStepM);
    const hasK = curv > 0.0042;
    samples[i].hasKerb = hasK;
    samples[i].leftHasKerb = hasK;
    samples[i].rightHasKerb = hasK;
  }

  const surfaceObj = {
    id: trackData.id,
    name: trackData.name,
    width: trackWidth,
    trackWidth,
    mainStraightWidth: trackData.mainStraightWidth ?? trackWidth,
    isStreet,
    runoffWidth,
    runoffMode,
    totalLength,
    sampleCount,
    samples,
    halfTrackWidth: baseHalf,
    kerbWidth,
    barrierHalfWidth: barrierOffset,
    sectorSplits,
    startIdx: 0,
    startDist: 0,
    bounds: { minX, maxX, minY, maxY, minZ, maxZ },
    terrainHeightGrid: null,
    sculptedGroundGrid: null,
    pitLane: null,
    racingLine: null,
    isPreviewSurface: true,
  };

  if (!byCount) {
    byCount = new Map();
    _previewTrackSurfaceCache.set(trackData, byCount);
  }
  byCount.set(sampleCount, surfaceObj);
  return surfaceObj;
}

/**
 * Crea la rappresentazione campionata uniforme di un tracciato chiuso (con cache WeakMap).
 * @param {object} trackData
 * @param {number} [sampleCount=3200]
 */
export function createTrackSurface(trackData, sampleCount = 3200) {
  if (sampleCount === 3200 && Number(trackData?.officialLength) > 8500) {
    sampleCount = Math.min(7200, Math.max(3200, Math.round(trackData.officialLength / 2.8)));
  }
  if (trackData && typeof trackData === 'object') {
    const cachedMap = _fullTrackSurfaceCache.get(trackData);
    if (cachedMap?.has(sampleCount)) {
      return cachedMap.get(sampleCount);
    }
  }
  const pts = smoothControlPoints(trackData.controlPoints);
  const nPts = pts.length;
  const rawStepsPerSeg = 48;
  const rawPoints = [];
  const rawLengths = [0];
  let totalLength = 0;

  for (let i = 0; i < nPts; i++) {
    const p0 = pts[(i - 1 + nPts) % nPts];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % nPts];
    const p3 = pts[(i + 2) % nPts];

    for (let s = 0; s < rawStepsPerSeg; s++) {
      const u = s / rawStepsPerSeg;
      const pt = evalCentripetalSegment(p0, p1, p2, p3, u);
      if (rawPoints.length > 0) {
        const prev = rawPoints[rawPoints.length - 1];
        totalLength += Math.hypot(pt[0] - prev[0], pt[2] - prev[2]);
        rawLengths.push(totalLength);
      }
      rawPoints.push(pt);
    }
  }

  // Chiusura verso il primo punto
  const firstPt = rawPoints[0];
  const lastPt = rawPoints[rawPoints.length - 1];
  totalLength += Math.hypot(firstPt[0] - lastPt[0], firstPt[2] - lastPt[2]);
  rawPoints.push(firstPt);
  rawLengths.push(totalLength);

  // Ricampionamento a distanza costante lungo l'arco
  const samples = [];
  let rawIdx = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < sampleCount; i++) {
    const targetDist = (i / sampleCount) * totalLength;
    while (rawIdx < rawLengths.length - 2 && rawLengths[rawIdx + 1] < targetDist) {
      rawIdx++;
    }
    const segStartDist = rawLengths[rawIdx];
    const segEndDist = rawLengths[rawIdx + 1];
    const segLen = Math.max(1e-6, segEndDist - segStartDist);
    const alpha = clamp((targetDist - segStartDist) / segLen, 0, 1);

    const a = rawPoints[rawIdx];
    const b = rawPoints[rawIdx + 1];
    const x = a[0] + (b[0] - a[0]) * alpha;
    const y = a[1] + (b[1] - a[1]) * alpha;
    const z = a[2] + (b[2] - a[2]) * alpha;

    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;

    samples.push({
      x,
      y,
      z,
      distance: targetDist,
      tx: 0,
      tz: 1,
      nx: 1,
      nz: 0,
      curvature: 0,
      radius: 100000,
      halfWidth: 7.0,
      hasKerb: false,
      leftHasKerb: false,
      rightHasKerb: false,
      leftBarrierOffset: 0,
      rightBarrierOffset: 0,
    });
  }

  // Fairing morbido post-ricampionamento (elimina micro-spigoli tra nodi spline pur restando <= 0.45m dal tracciato reale)
  const fairX = new Float64Array(sampleCount);
  const fairZ = new Float64Array(sampleCount);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < sampleCount; i++) {
      const p = samples[(i - 1 + sampleCount) % sampleCount];
      const c = samples[i];
      const n = samples[(i + 1) % sampleCount];
      fairX[i] = p.x * 0.22 + c.x * 0.56 + n.x * 0.22;
      fairZ[i] = p.z * 0.22 + c.z * 0.56 + n.z * 0.22;
    }
    for (let i = 0; i < sampleCount; i++) {
      samples[i].x = fairX[i];
      samples[i].z = fairZ[i];
    }
  }

  // Calcolo tangenti e normali sinistre unitarie
  for (let i = 0; i < sampleCount; i++) {
    const prev = samples[(i - 1 + sampleCount) % sampleCount];
    const next = samples[(i + 1) % sampleCount];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.max(1e-6, Math.hypot(dx, dz));
    const tx = dx / len;
    const tz = dz / len;
    // Normale sinistra coerente con left = (cos h, -sin h) quando fwd = (sin h, cos h)
    samples[i].tx = tx;
    samples[i].tz = tz;
    samples[i].nx = tz;
    samples[i].nz = -tx;
  }

  // Curvatura locale e maschera cordoli sugli apex (R < 260m, finestre scalate in metri)
  const avgStepM = Math.max(0.25, totalLength / Math.max(1, sampleCount));
  const chordSpan = Math.max(2, Math.round(5.2 / avgStepM));
  const curvWindowRadius = Math.max(3, Math.round(10.8 / avgStepM));
  const rawKerbMask = new Array(sampleCount).fill(false);

  for (let i = 0; i < sampleCount; i++) {
    const a = samples[(i - chordSpan + sampleCount) % sampleCount];
    const b = samples[(i + chordSpan) % sampleCount];
    const cross = a.tx * b.tz - a.tz * b.tx;
    const dot = a.tx * b.tx + a.tz * b.tz;
    const dTheta = Math.abs(Math.atan2(cross, dot));
    const arcSpan = Math.max(1e-3, 2 * chordSpan * avgStepM);
    const kappa = dTheta / arcSpan;
    const radius = 1 / Math.max(1e-5, kappa);
    samples[i].curvature = kappa;
    samples[i].radius = radius;
    if (radius < 260) {
      rawKerbMask[i] = true;
    }
  }

  const kerbCfg = trackData.kerbConfig;
  if (kerbCfg && kerbCfg.directional) {
    const maxRadiusM = kerbCfg.maxRadiusM ?? 200;
    const apexLead = Math.max(1, Math.round((kerbCfg.apexLeadM ?? 14) / avgStepM));
    const apexTrail = Math.max(1, Math.round((kerbCfg.apexTrailM ?? 14) / avgStepM));
    const exitLead = Math.max(0, Math.round((kerbCfg.exitLeadM ?? 4) / avgStepM));
    const exitTrail = Math.max(1, Math.round((kerbCfg.exitTrailM ?? 38) / avgStepM));
    const entryMaxRadiusM = kerbCfg.entryMaxRadiusM ?? 85;
    const entryLead = Math.max(1, Math.round((kerbCfg.entryLeadM ?? 26) / avgStepM));
    const entryTrail = Math.max(0, Math.round((kerbCfg.entryTrailM ?? 6) / avgStepM));
    const excludeRanges = Array.isArray(kerbCfg.excludeRanges) ? kerbCfg.excludeRanges : [];

    const isExcludedFrac = (frac) => {
      const f = ((frac % 1) + 1) % 1;
      for (const [start, end] of excludeRanges) {
        const s = ((start % 1) + 1) % 1;
        const e = ((end % 1) + 1) % 1;
        if (s <= e ? f >= s && f <= e : f >= s || f <= e) return true;
      }
      return false;
    };

    const leftMask = new Array(sampleCount).fill(false);
    const rightMask = new Array(sampleCount).fill(false);
    const dirChord = Math.max(2, Math.round(6.5 / avgStepM));

    for (let i = 0; i < sampleCount; i++) {
      const s = samples[i];
      if (s.radius >= maxRadiusM || isExcludedFrac(i / sampleCount)) continue;
      const prev = samples[(i - dirChord + sampleCount) % sampleCount];
      const next = samples[(i + dirChord) % sampleCount];
      const mx = (prev.x + next.x) * 0.5 - s.x;
      const mz = (prev.z + next.z) * 0.5 - s.z;
      const bendProj = mx * s.nx + mz * s.nz;
      if (Math.abs(bendProj) < 1e-4) continue;

      const insideMask = bendProj > 0 ? leftMask : rightMask;
      const outsideMask = bendProj > 0 ? rightMask : leftMask;

      for (let k = -apexLead; k <= apexTrail; k++) {
        insideMask[(i + k + sampleCount) % sampleCount] = true;
      }
      for (let k = -exitLead; k <= exitTrail; k++) {
        outsideMask[(i + k + sampleCount) % sampleCount] = true;
      }
      if (s.radius < entryMaxRadiusM) {
        for (let k = -entryLead; k <= -entryTrail; k++) {
          outsideMask[(i + k + sampleCount) % sampleCount] = true;
        }
      }
    }

    for (let i = 0; i < sampleCount; i++) {
      if (isExcludedFrac(i / sampleCount)) {
        samples[i].leftHasKerb = false;
        samples[i].rightHasKerb = false;
        samples[i].hasKerb = false;
      } else {
        samples[i].leftHasKerb = leftMask[i];
        samples[i].rightHasKerb = rightMask[i];
        samples[i].hasKerb = leftMask[i] || rightMask[i];
      }
    }
  } else {
    for (let i = 0; i < sampleCount; i++) {
      let hasKerb = false;
      for (let k = -curvWindowRadius; k <= curvWindowRadius; k++) {
        if (rawKerbMask[(i + k + sampleCount) % sampleCount]) {
          hasKerb = true;
          break;
        }
      }
      samples[i].hasKerb = hasKerb;
      samples[i].leftHasKerb = hasKerb;
      samples[i].rightHasKerb = hasKerb;
    }
  }

  const trackWidth = trackData.width ?? trackData.trackWidth ?? 14.0;
  const mainStraightWidth = Math.max(trackWidth, trackData.mainStraightWidth ?? trackWidth);
  const isStreet = Boolean(trackData.isStreet);
  const baseHalf = trackWidth * 0.5;
  const straightHalf = mainStraightWidth * 0.5;
  const kerbWidth = trackData.kerbWidth ?? (isStreet ? 1.1 : 1.4);
  const runoffWidth = trackData.runoffWidth ?? (isStreet ? 1.8 : 7.5);
  const sectorSplits = normalizeSectorSplits(trackData.sectorSplits);

  // Larghezza locale per campione lungo la centerline invariata (allargamento progressivo sul rettilineo principale)
  const startIdx = findTrackStartSampleIndex(samples, trackData.startTransform);
  const startDist = samples[startIdx].distance;

  for (let i = 0; i < sampleCount; i++) {
    let signedDist = samples[i].distance - startDist;
    if (signedDist > totalLength * 0.5) signedDist -= totalLength;
    if (signedDist < -totalLength * 0.5) signedDist += totalLength;

    let straightWeight = 0;
    if (signedDist >= -185 && signedDist <= 85) {
      straightWeight = 1;
    } else if (signedDist >= -250 && signedDist < -185) {
      const t = (signedDist - (-250)) / 65;
      straightWeight = 0.5 * (1 - Math.cos(Math.PI * t));
    } else if (signedDist > 85 && signedDist <= 150) {
      const t = (150 - signedDist) / 65;
      straightWeight = 0.5 * (1 - Math.cos(Math.PI * t));
    }
    samples[i].halfWidth = baseHalf + (straightHalf - baseHalf) * straightWeight;
  }

  // Calcolo offset barriere adattivo per evitare intrusioni tra tratti adiacenti e garantire 0 compenetrazioni sull'asfalto
  const rawLeftOffsets = new Array(sampleCount);
  const rawRightOffsets = new Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const s = samples[i];
    const nominalBarrier = s.halfWidth + kerbWidth + runoffWidth;
    let leftOff = nominalBarrier;
    let rightOff = nominalBarrier;
    if ((s.radius ?? 9999) < 62) {
      const prev = samples[(i - chordSpan + sampleCount) % sampleCount];
      const next = samples[(i + chordSpan) % sampleCount];
      const mx = (prev.x + next.x) * 0.5 - s.x;
      const mz = (prev.z + next.z) * 0.5 - s.z;
      const bendProj = mx * s.nx + mz * s.nz;
      if (Math.abs(bendProj) > 0.05) {
        const minCurvFloor = s.radius * 0.55 < s.halfWidth + kerbWidth + 0.30
          ? s.halfWidth + 0.24
          : s.halfWidth + kerbWidth + 0.30;
        const safeInsideOffset = Math.max(minCurvFloor, s.radius * 0.48);
        if (bendProj > 0) {
          leftOff = Math.min(leftOff, safeInsideOffset);
          if (safeInsideOffset < s.halfWidth + kerbWidth + 0.28) s.leftHasKerb = false;
        } else {
          rightOff = Math.min(rightOff, safeInsideOffset);
          if (safeInsideOffset < s.halfWidth + kerbWidth + 0.28) s.rightHasKerb = false;
        }
      }
    }
    rawLeftOffsets[i] = leftOff;
    rawRightOffsets[i] = rightOff;
  }

  const maxNominalBarrier = straightHalf + kerbWidth + runoffWidth;
  const minNonAdjIndexGap = Math.max(8, Math.round(24.0 / avgStepM));
  const hairpinLegMinGap = Math.max(18, Math.round(96.0 / avgStepM));
  const checkMaxDistSq = (maxNominalBarrier * 2.35) ** 2;

  for (let i = 0; i < sampleCount; i++) {
    const s = samples[i];
    for (let j = 0; j < sampleCount; j++) {
      const idxDiff = Math.abs(i - j);
      const circDiff = Math.min(idxDiff, sampleCount - idxDiff);
      if (circDiff <= minNonAdjIndexGap) {
        continue;
      }
      const o = samples[j];
      if (circDiff < hairpinLegMinGap && s.tx * o.tx + s.tz * o.tz >= -0.08) {
        continue;
      }
      if (Math.abs(s.y - o.y) >= 3.5) continue;
      const dx = o.x - s.x;
      const dz = o.z - s.z;
      const distSq = dx * dx + dz * dz;
      if (distSq >= checkMaxDistSq) continue;

      const dist = Math.sqrt(distSq);
      const latProj = dx * s.nx + dz * s.nz;
      const onLeft = latProj >= 0;
      const selfKerbNeed = kerbWidth + 0.30;
      const otherKerbNeed = o.hasKerb ? kerbWidth + 0.30 : 0.32;
      const minWithKerb = s.halfWidth + selfKerbNeed;
      const minNoKerb = s.halfWidth + 0.24;

      // Verifica se il divisorio centrale ha spazio sufficiente sia per i cordoli sia per l'altra carreggiata
      const availableHalfSpace = dist - o.halfWidth - otherKerbNeed - 0.28;
      const tightMedianMax = dist * (s.halfWidth / Math.max(1e-3, s.halfWidth + o.halfWidth)) - 0.16;

      let clamped;
      if (availableHalfSpace < minWithKerb) {
        if (onLeft) s.leftHasKerb = false;
        else s.rightHasKerb = false;
        clamped = Math.max(minNoKerb, Math.min(availableHalfSpace, tightMedianMax));
        // Evita compenetrazione sull'asfalto della corsia opposta in divisori stretti (es. Baku)
        const maxWithoutCrossingOther = Math.max(s.halfWidth + 0.12, dist - o.halfWidth - 0.18);
        clamped = Math.min(clamped, maxWithoutCrossingOther);
      } else {
        const halfDivider = Math.min(availableHalfSpace, 0.48 * dist - 0.22);
        clamped = Math.max(minWithKerb, halfDivider);
      }

      if (onLeft && clamped < rawLeftOffsets[i]) {
        rawLeftOffsets[i] = clamped;
      } else if (!onLeft && clamped < rawRightOffsets[i]) {
        rawRightOffsets[i] = clamped;
      }
    }
  }

  // Smoothing metrico a 2 passate + limitatore pendenza parete per evitare gradini bruschi (Miami/Montreal/Baku)
  const smoothWin = Math.max(3, Math.round(12.0 / avgStepM));
  const smoothPass = (arr, floorArr) => {
    const tmp = new Array(sampleCount);
    const out = new Array(sampleCount);
    const denom = smoothWin * 2 + 1;
    for (let i = 0; i < sampleCount; i++) {
      let acc = 0;
      for (let k = -smoothWin; k <= smoothWin; k++) {
        acc += arr[(i + k + sampleCount) % sampleCount];
      }
      tmp[i] = Math.max(floorArr[i], Math.min(arr[i] + 0.12, acc / denom));
    }
    const maxStepJump = Math.max(0.06, avgStepM * 0.085);
    for (let p = 0; p < 2; p++) {
      for (let i = 0; i < sampleCount; i++) {
        const prevVal = tmp[(i - 1 + sampleCount) % sampleCount];
        const nextVal = tmp[(i + 1) % sampleCount];
        const target = (prevVal + tmp[i] * 2 + nextVal) * 0.25;
        out[i] = clamp(target, floorArr[i], Math.min(prevVal + maxStepJump, nextVal + maxStepJump));
      }
      for (let i = 0; i < sampleCount; i++) tmp[i] = Math.max(floorArr[i], out[i]);
    }
    return tmp;
  };

  const leftFloor = new Array(sampleCount);
  const rightFloor = new Array(sampleCount);
  // Smussa la transizione cordolo/muretto su ~8m per evitare gradini bruschi (Baku/Miami/Montreal)
  const kerbMaskToFloor = (isLeft) => {
    const raw = new Float64Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      const s = samples[i];
      const hasK = isLeft ? s.leftHasKerb : s.rightHasKerb;
      raw[i] = s.halfWidth + (hasK ? kerbWidth + 0.30 : 0.24);
    }
    const maxStep = Math.max(0.05, avgStepM * 0.08);
    // Passata avanti + indietro di rilassamento pendenza verso il basso senza mai scendere sotto l'asfalto +0.24
    for (let p = 0; p < 2; p++) {
      for (let i = 0; i < sampleCount; i++) {
        const prev = raw[(i - 1 + sampleCount) % sampleCount];
        const next = raw[(i + 1) % sampleCount];
        const s = samples[i];
        const hardMin = s.halfWidth + 0.24;
        raw[i] = Math.max(raw[i], Math.max(hardMin, Math.max(prev, next) - maxStep));
      }
    }
    return raw;
  };
  const smLeftFloor = kerbMaskToFloor(true);
  const smRightFloor = kerbMaskToFloor(false);
  for (let i = 0; i < sampleCount; i++) {
    leftFloor[i] = smLeftFloor[i];
    rightFloor[i] = smRightFloor[i];
  }
  const smoothLeftOffsets = smoothPass(rawLeftOffsets, leftFloor);
  const smoothRightOffsets = smoothPass(rawRightOffsets, rightFloor);

  let maxBarrierHalfWidth = maxNominalBarrier;
  for (let i = 0; i < sampleCount; i++) {
    samples[i].leftBarrierOffset = smoothLeftOffsets[i];
    samples[i].rightBarrierOffset = smoothRightOffsets[i];
    if (samples[i].leftBarrierOffset > maxBarrierHalfWidth) {
      maxBarrierHalfWidth = samples[i].leftBarrierOffset;
    }
    if (samples[i].rightBarrierOffset > maxBarrierHalfWidth) {
      maxBarrierHalfWidth = samples[i].rightBarrierOffset;
    }
  }

  const visualStyle = getTrackVisualStyle(trackData, getTrackBiomeConfig(trackData));
  const runoffMode = visualStyle?.runoffMode || (isStreet ? 'street' : 'gravel');

  const surfaceObj = {
    id: trackData.id,
    name: trackData.name,
    width: trackWidth,
    trackWidth,
    mainStraightWidth,
    isStreet,
    runoffWidth,
    runoffMode,
    totalLength,
    sampleCount,
    samples,
    halfTrackWidth: baseHalf,
    kerbWidth,
    barrierHalfWidth: maxBarrierHalfWidth,
    sectorSplits,
    startIdx,
    startDist,
    bounds: { minX, maxX, minY, maxY, minZ, maxZ },
    terrainHeightGrid: null,
    sculptedGroundGrid: null,
    pitLane: null,
  };

  surfaceObj.pitLane = buildPitLaneData(surfaceObj, trackData);
  surfaceObj.racingLine = computeTrackRacingLine(surfaceObj, getCachedRealRacelineData(trackData?.id));
  if (trackData && typeof trackData === 'object') {
    let cachedMap = _fullTrackSurfaceCache.get(trackData);
    if (!cachedMap) {
      cachedMap = new Map();
      _fullTrackSurfaceCache.set(trackData, cachedMap);
    }
    cachedMap.set(sampleCount, surfaceObj);
  }
  return surfaceObj;
}

/**
 * Aggiorna in-place la racingLine di una TrackSurface esistente quando la telemetria JSON è stata caricata.
 * @param {object} trackSurface
 * @param {object | null} [realRacelineData]
 */
export function refreshTrackRacingLine(trackSurface, realRacelineData = null) {
  if (!trackSurface) return null;
  const resolved = realRacelineData || getCachedRealRacelineData(trackSurface.id);
  if (!resolved) return trackSurface.racingLine;
  trackSurface.racingLine = computeTrackRacingLine(trackSurface, resolved);
  return trackSurface.racingLine;
}

const _matchOut = {
  bestDistSq: Infinity,
  bestIdx: 0,
  bestProjX: 0,
  bestProjZ: 0,
  bestTSeg: 0,
};

function searchClosestInRangeInto(samples, x, z, startIdx, count, totalCount, out = _matchOut) {
  let bestDistSq = Infinity;
  let bestIdx = 0;
  let bestProjX = 0;
  let bestProjZ = 0;
  let bestTSeg = 0;

  for (let k = 0; k < count; k++) {
    const i = ((startIdx + k) % totalCount + totalCount) % totalCount;
    const iNext = (i + 1) % totalCount;
    const a = samples[i];
    const b = samples[iNext];

    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const abLenSq = Math.max(1e-6, abx * abx + abz * abz);
    const tSeg = clamp(((x - a.x) * abx + (z - a.z) * abz) / abLenSq, 0, 1);

    const projX = a.x + tSeg * abx;
    const projZ = a.z + tSeg * abz;
    const dx = x - projX;
    const dz = z - projZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestIdx = i;
      bestProjX = projX;
      bestProjZ = projZ;
      bestTSeg = tSeg;
    }
  }

  out.bestDistSq = bestDistSq;
  out.bestIdx = bestIdx;
  out.bestProjX = bestProjX;
  out.bestProjZ = bestProjZ;
  out.bestTSeg = bestTSeg;
  return out;
}

/**
 * Variante zero-GC di queryTrackSurface che popola `outQuery` (e `outPitQuery`).
 */
export function queryTrackSurfaceInto(
  trackSurface,
  x,
  z,
  hintIndex = null,
  outQuery = {},
  outPitQuery = null,
  carY = null
) {
  const { samples, sampleCount, halfTrackWidth, kerbWidth, barrierHalfWidth } = trackSurface;

  let match;
  if (hintIndex !== null && hintIndex >= 0 && hintIndex < sampleCount) {
    const windowRadius = Math.max(38, Math.round(sampleCount * 0.032));
    match = searchClosestInRangeInto(
      samples,
      x,
      z,
      hintIndex - windowRadius,
      windowRadius * 2 + 1,
      sampleCount,
      _matchOut
    );
    // Fallback globale se la vettura è molto lontana dalla finestra locale
    const fallbackThresholdSq = (barrierHalfWidth * 2.2) ** 2;
    if (match.bestDistSq > fallbackThresholdSq) {
      match = searchClosestInRangeInto(samples, x, z, 0, sampleCount, sampleCount, _matchOut);
    }
  } else {
    match = searchClosestInRangeInto(samples, x, z, 0, sampleCount, sampleCount, _matchOut);
  }

  const a = samples[match.bestIdx];
  const b = samples[(match.bestIdx + 1) % sampleCount];
  const tSeg = match.bestTSeg;

  // Interpolazione morbida della tangente e normale
  const rawTx = a.tx + (b.tx - a.tx) * tSeg;
  const rawTz = a.tz + (b.tz - a.tz) * tSeg;
  const tLen = Math.max(1e-6, Math.hypot(rawTx, rawTz));
  const tx = rawTx / tLen;
  const tz = rawTz / tLen;
  const nx = tz;
  const nz = -tx;

  const elevation = a.y + (b.y - a.y) * tSeg;
  const lateralOffset = (x - match.bestProjX) * nx + (z - match.bestProjZ) * nz;
  const absOffset = Math.abs(lateralOffset);
  const localHalfWidth =
    (a.halfWidth ?? halfTrackWidth) +
    ((b.halfWidth ?? halfTrackWidth) - (a.halfWidth ?? halfTrackWidth)) * tSeg;
  const barA =
    lateralOffset >= 0
      ? (a.leftBarrierOffset ?? barrierHalfWidth)
      : (a.rightBarrierOffset ?? barrierHalfWidth);
  const barB =
    lateralOffset >= 0
      ? (b.leftBarrierOffset ?? barrierHalfWidth)
      : (b.rightBarrierOffset ?? barrierHalfWidth);
  const localBarrierHalfWidth = barA + (barB - barA) * tSeg;

  let surface = 'grass';
  const sideHasKerb = lateralOffset >= 0 ? (a.leftHasKerb ?? a.hasKerb) : (a.rightHasKerb ?? a.hasKerb);
  if (absOffset <= localHalfWidth) {
    surface = 'asphalt';
  } else if (absOffset <= localHalfWidth + kerbWidth && sideHasKerb) {
    surface = 'kerb';
  } else if (absOffset <= localBarrierHalfWidth) {
    const rm = trackSurface.runoffMode;
    if (rm === 'striped_asphalt' || rm === 'street') {
      surface = 'runoff';
    } else if (rm === 'italian_apron_gravel') {
      const startOff = localHalfWidth + (sideHasKerb ? kerbWidth : 0);
      const span = Math.max(0.01, localBarrierHalfWidth - startOff);
      // Grembiule dipinto bordo pista (~42% interno, identico a TrackBuilder.js) = cemento/asfalto; oltre = ghiaia
      if (absOffset - startOff <= span * 0.42) {
        surface = 'runoff';
      }
    }
  }

  let arcDistance = a.distance + tSeg * (trackSurface.totalLength / sampleCount);
  let outElevation = elevation;
  let outLateralOffset = lateralOffset;
  let outAbsOffset = absOffset;
  let outSampleIndex = match.bestIdx;
  let outClosestX = match.bestProjX;
  let outClosestZ = match.bestProjZ;
  let outTx = tx;
  let outTz = tz;
  let outNx = nx;
  let outNz = nz;
  let outHalfWidth = localHalfWidth;

  let pitQuery = null;
  if (trackSurface.pitLane) {
    const pitBuf = outPitQuery || outQuery._pitScratch || (outQuery._pitScratch = {});
    pitQuery = queryPitLaneInto(trackSurface.pitLane, x, z, null, pitBuf, carY);
  }
  let inPitLane = false;
  let pitZone = null;

  if (pitQuery && pitQuery.inPitLane) {
    inPitLane = true;
    pitZone = pitQuery.zone;
    surface = 'pitlane';
    outElevation = pitQuery.elevation;
    // Garantisce coerenza di arco/direzione sul rettilineo principale e lungo il tunnel d'uscita
    outSampleIndex = pitQuery.sample?.trackSampleIndex ?? outSampleIndex;
    arcDistance = pitQuery.sample?.trackArcDist ?? arcDistance;
    outClosestX = pitQuery.trackX;
    outClosestZ = pitQuery.trackZ;
    outTx = pitQuery.isCustomExitSpline ? pitQuery.tx : pitQuery.trackTx;
    outTz = pitQuery.isCustomExitSpline ? pitQuery.tz : pitQuery.trackTz;
    outNx = pitQuery.isCustomExitSpline ? pitQuery.nx : pitQuery.trackNx;
    outNz = pitQuery.isCustomExitSpline ? pitQuery.nz : pitQuery.trackNz;
    outLateralOffset = pitQuery.lateralFromTrackCenter * pitQuery.sideSign;
    outAbsOffset = Math.abs(outLateralOffset);
    outHalfWidth = pitQuery.trackHalfWidth;
  }

  outQuery.surface = surface;
  outQuery.inPitLane = inPitLane;
  outQuery.pitZone = pitZone;
  outQuery.pitQuery = pitQuery;
  outQuery.elevation = outElevation;
  outQuery.lateralOffset = outLateralOffset;
  outQuery.absOffset = outAbsOffset;
  outQuery.sampleIndex = outSampleIndex;
  outQuery.arcDistance = arcDistance;
  outQuery.closestX = outClosestX;
  outQuery.closestZ = outClosestZ;
  outQuery.tx = outTx;
  outQuery.tz = outTz;
  outQuery.nx = outNx;
  outQuery.nz = outNz;
  outQuery.halfTrackWidth = outHalfWidth;
  outQuery.barrierHalfWidth = localBarrierHalfWidth;
  return outQuery;
}

/**
 * Interroga la superficie del tracciato sotto le coordinate globali (x, z).
 * @param {ReturnType<typeof createTrackSurface>} trackSurface
 * @param {number} x
 * @param {number} z
 * @param {number | null} [hintIndex=null]
 */
export function queryTrackSurface(trackSurface, x, z, hintIndex = null, carY = null) {
  return queryTrackSurfaceInto(trackSurface, x, z, hintIndex, {}, {}, carY);
}

/**
 * Restituisce la quota esatta del terreno 3D scolpito (identica alla triangolazione di `grassMesh`)
 * alle coordinate (x, z), o in fallback dalla griglia DEM pre-scultura.
 */
export function sampleTerrainHeight(trackSurface, x, z) {
  const sg = trackSurface?.sculptedGroundGrid;
  if (sg && sg.values && sg.segs >= 2) {
    const segs = sg.segs;
    const cols = segs + 1;
    const u = clamp((x - sg.minX) / Math.max(1e-6, sg.maxX - sg.minX), 0, 1) * segs;
    const v = clamp((z - sg.minZ) / Math.max(1e-6, sg.maxZ - sg.minZ), 0, 1) * segs;
    const c0 = Math.min(segs - 1, Math.floor(u));
    const r0 = Math.min(segs - 1, Math.floor(v));
    const fx = u - c0;
    const fz = v - r0;
    const vals = sg.values;
    const y00 = vals[r0 * cols + c0];
    const y10 = vals[r0 * cols + (c0 + 1)];
    const y01 = vals[(r0 + 1) * cols + c0];
    const y11 = vals[(r0 + 1) * cols + (c0 + 1)];
    if (fx + fz <= 1) {
      return y00 + fx * (y10 - y00) + fz * (y01 - y00);
    }
    return y11 + (1 - fx) * (y01 - y11) + (1 - fz) * (y10 - y11);
  }

  const grid = trackSurface?.terrainHeightGrid;
  if (!grid || !grid.values || grid.size < 2) {
    return 0;
  }
  const n = grid.size;
  const u = clamp((x - grid.minX) / Math.max(1e-3, grid.maxX - grid.minX), 0, 1) * (n - 1);
  const v = clamp((z - grid.minZ) / Math.max(1e-3, grid.maxZ - grid.minZ), 0, 1) * (n - 1);
  const c0 = Math.min(n - 2, Math.floor(u));
  const r0 = Math.min(n - 2, Math.floor(v));
  const fx = u - c0;
  const fz = v - r0;
  const vals = grid.values;
  const h00 = vals[r0 * n + c0];
  const h10 = vals[r0 * n + (c0 + 1)];
  const h01 = vals[(r0 + 1) * n + c0];
  const h11 = vals[(r0 + 1) * n + (c0 + 1)];
  const h0 = h00 + (h10 - h00) * fx;
  const h1 = h01 + (h11 - h01) * fx;
  return h0 + (h1 - h0) * fz;
}

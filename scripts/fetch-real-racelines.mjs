/**
 * Script Node.js per estrazione, allineamento 1:1 (Procrustes + ICP) e normalizzazione
 * delle traiettorie ideali reali per tutti i 24 circuiti F1 2026.
 *
 * Fonti:
 * 1. TUMFTM/racetrack-database (CSV tracks/ + racelines/) per i circuiti con layout invariato.
 * 2. OpenF1 API (/v1/sessions?session_type=Qualifying + /v1/location) per i circuiti 2026
 *    mancanti in TUMFTM o con layout aggiornato (Melbourne, Barcellona, Yas Marina, Madrid, ecc.).
 * 3. Fallback automatico al solver Gauss-Seidel (RacingLineSolver.js) se una fonte non è disponibile.
 *
 * Uso: npm run fetch-racelines
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CALENDAR_2026_TRACKS } from '../src/tracks/calendar2026/index.js';
import { createTrackSurface } from '../src/tracks/TrackSurface.js';
import {
  computeGeometryFromOffsets,
  computeSpeedProfileFromCurvature,
  computeTrackRacingLine,
} from '../src/ai/RacingLineSolver.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_OUT_DIR = path.join(ROOT_DIR, 'public', 'assets', 'racelines');
const BUNDLE_OUT_FILE = path.join(ROOT_DIR, 'src', 'ai', 'data', 'realRacelines.js');

const TUMFTM_RAW_BASE = 'https://raw.githubusercontent.com/TUMFTM/racetrack-database/master';
const OPENF1_API_BASE = 'https://api.openf1.org/v1';

const TUMFTM_TRACK_MAP = {
  albert_park_2026: 'Melbourne',
  shanghai_2026: 'Shanghai',
  suzuka_2026: 'Suzuka',
  bahrain_2026: 'Sakhir',
  montreal_2026: 'Montreal',
  barcelona_2026: 'Catalunya',
  red_bull_ring_2026: 'Spielberg',
  silverstone_2026: 'Silverstone',
  spa_2026: 'Spa',
  hungaroring_2026: 'Budapest',
  zandvoort_2026: 'Zandvoort',
  monza_2026: 'Monza',
  austin_2026: 'Austin',
  mexico_2026: 'MexicoCity',
  interlagos_2026: 'SaoPaulo',
  yas_marina_2026: 'YasMarina',
};

const OPENF1_CIRCUIT_ALIASES = {
  albert_park_2026: ['Melbourne'],
  shanghai_2026: ['Shanghai'],
  suzuka_2026: ['Suzuka'],
  bahrain_2026: ['Sakhir'],
  jeddah_2026: ['Jeddah'],
  miami_2026: ['Miami'],
  montreal_2026: ['Montreal', 'Montréal'],
  monaco_2026: ['Monte Carlo', 'Monaco'],
  barcelona_2026: ['Catalunya', 'Barcelona'],
  red_bull_ring_2026: ['Spielberg'],
  silverstone_2026: ['Silverstone'],
  spa_2026: ['Spa-Francorchamps'],
  hungaroring_2026: ['Hungaroring', 'Budapest'],
  zandvoort_2026: ['Zandvoort'],
  monza_2026: ['Monza'],
  madrid_2026: ['Madring', 'Madrid'],
  baku_2026: ['Baku'],
  singapore_2026: ['Singapore', 'Marina Bay'],
  austin_2026: ['Austin'],
  mexico_2026: ['Mexico City'],
  interlagos_2026: ['Interlagos', 'São Paulo'],
  las_vegas_2026: ['Las Vegas'],
  qatar_2026: ['Lusail'],
  yas_marina_2026: ['Yas Marina Circuit', 'Yas Island'],
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function roundTo(v, decimals) {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

async function fetchWithRetry(url, asJson = false, retries = 4) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(url);
    if (res.status === 429 && attempt < retries) {
      await sleep(900 * (attempt + 1));
      continue;
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return asJson ? res.json() : res.text();
  }
  throw new Error(`Failed after retries: ${url}`);
}

/**
 * Ricampiona uniformemente lungo l'arco una polilinea chiusa 2D (con eventuali canali extra).
 */
function resampleClosedPolyline(pts, targetCount, extraChannels = []) {
  const n = pts.length;
  const cum = new Float64Array(n + 1);
  let totalLen = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    totalLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cum[i + 1] = totalLen;
  }

  const outPts = new Array(targetCount);
  const outExtras = extraChannels.map(() => new Float64Array(targetCount));
  let j = 0;

  for (let i = 0; i < targetCount; i++) {
    const d = (i / targetCount) * totalLen;
    while (j < n - 1 && cum[j + 1] < d) j++;
    const segLen = Math.max(1e-9, cum[j + 1] - cum[j]);
    const t = clamp((d - cum[j]) / segLen, 0, 1);
    const jNext = (j + 1) % n;
    const a = pts[j];
    const b = pts[jNext];
    outPts[i] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let c = 0; c < extraChannels.length; c++) {
      const ch = extraChannels[c];
      outExtras[c][i] = ch[j] + (ch[jNext] - ch[j]) * t;
    }
  }

  return { pts: outPts, extras: outExtras, totalLen };
}

/**
 * Stima ottima di similarità 2D (det in {+1, -1}, dir in {+1, -1}, shift, scala, rotazione, traslazione)
 * tra una curva chiusa sorgente e la centerline target 1:1 tramite Procrustes + ICP.
 */
function alignClosedLoopToTarget(targetPts, sourceRawPts) {
  const N = targetPts.length;
  const { pts: srcUniform } = resampleClosedPolyline(sourceRawPts, N);

  let cxT = 0;
  let czT = 0;
  let cxS = 0;
  let cyS = 0;
  for (let i = 0; i < N; i++) {
    cxT += targetPts[i][0];
    czT += targetPts[i][1];
    cxS += srcUniform[i][0];
    cyS += srcUniform[i][1];
  }
  cxT /= N;
  czT /= N;
  cxS /= N;
  cyS /= N;

  let rmsT = 0;
  let rmsS = 0;
  for (let i = 0; i < N; i++) {
    rmsT += (targetPts[i][0] - cxT) ** 2 + (targetPts[i][1] - czT) ** 2;
    rmsS += (srcUniform[i][0] - cxS) ** 2 + (srcUniform[i][1] - cyS) ** 2;
  }
  const scale0 = Math.sqrt(rmsT / Math.max(1e-9, rmsS));

  const M = 160;
  const step = N / M;
  let bestScore = -Infinity;
  let bestCfg = null;

  for (const det of [1, -1]) {
    for (const dir of [1, -1]) {
      for (let shift = 0; shift < M; shift++) {
        let A = 0;
        let B = 0;
        for (let m = 0; m < M; m++) {
          const it = Math.floor(m * step);
          const is = Math.floor(((shift + dir * m + M * 4) % M) * step);
          const px = targetPts[it][0] - cxT;
          const pz = targetPts[it][1] - czT;
          const qx = srcUniform[is][0] - cxS;
          const qy = (srcUniform[is][1] - cyS) * det;
          A += px * qx + pz * qy;
          B += pz * qx - px * qy;
        }
        const score = Math.hypot(A, B);
        if (score > bestScore) {
          bestScore = score;
          bestCfg = { det, dir, theta: Math.atan2(B, A), scale: scale0 };
        }
      }
    }
  }

  let { det, dir, theta, scale } = bestCfg;
  let tx = cxT;
  let tz = czT;

  const transformPt = (pt, sc, th, dt, trX, trZ) => {
    const qx = pt[0] - cxS;
    const qy = (pt[1] - cyS) * dt;
    const c = Math.cos(th);
    const s = Math.sin(th);
    return [trX + sc * (c * qx - s * qy), trZ + sc * (s * qx + c * qy)];
  };

  for (let iter = 0; iter < 6; iter++) {
    const pairsT = [];
    const pairsS = [];
    for (let m = 0; m < 400; m++) {
      const sp = srcUniform[Math.floor((m / 400) * N)];
      const wp = transformPt(sp, scale, theta, det, tx, tz);
      let bestD = Infinity;
      let bestP = targetPts[0];
      for (let k = 0; k < N; k += 2) {
        const d = (wp[0] - targetPts[k][0]) ** 2 + (wp[1] - targetPts[k][1]) ** 2;
        if (d < bestD) {
          bestD = d;
          bestP = targetPts[k];
        }
      }
      pairsT.push(bestP);
      pairsS.push(sp);
    }

    let mTx = 0;
    let mTz = 0;
    let mSx = 0;
    let mSy = 0;
    for (let i = 0; i < pairsT.length; i++) {
      mTx += pairsT[i][0];
      mTz += pairsT[i][1];
      mSx += pairsS[i][0];
      mSy += pairsS[i][1] * det;
    }
    mTx /= pairsT.length;
    mTz /= pairsT.length;
    mSx /= pairsS.length;
    mSy /= pairsS.length;

    let A = 0;
    let B = 0;
    let den = 0;
    for (let i = 0; i < pairsT.length; i++) {
      const px = pairsT[i][0] - mTx;
      const pz = pairsT[i][1] - mTz;
      const qx = pairsS[i][0] - mSx;
      const qy = pairsS[i][1] * det - mSy;
      A += px * qx + pz * qy;
      B += pz * qx - px * qy;
      den += qx * qx + qy * qy;
    }
    theta = Math.atan2(B, A);
    scale = Math.hypot(A, B) / Math.max(1e-9, den);
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    tx = mTx - scale * (c * (mSx - cxS) - s * (mSy - cyS * det));
    tz = mTz - scale * (s * (mSx - cxS) + c * (mSy - cyS * det));
  }

  let sumErrSq = 0;
  let maxErr = 0;
  for (let m = 0; m < 400; m++) {
    const wp = transformPt(srcUniform[Math.floor((m / 400) * N)], scale, theta, det, tx, tz);
    let bestD = Infinity;
    for (let k = 0; k < N; k++) {
      const d = (wp[0] - targetPts[k][0]) ** 2 + (wp[1] - targetPts[k][1]) ** 2;
      if (d < bestD) bestD = d;
    }
    const err = Math.sqrt(bestD);
    sumErrSq += bestD;
    if (err > maxErr) maxErr = err;
  }

  return {
    det,
    dir,
    theta,
    scale,
    rmsErr: Math.sqrt(sumErrSq / 400),
    maxErr,
    transform: (pt) => transformPt(pt, scale, theta, det, tx, tz),
  };
}

/**
 * Riordina una polilinea chiusa secondo `dir` e ruota l'indice 0 sul punto più vicino a `refPt`.
 */
function orientAndAlignPolylineStart(pts, dir, refPt, extras = []) {
  const n = pts.length;
  const ordered = dir === 1 ? pts.slice() : pts.slice().reverse();
  const orderedExtras = extras.map((ch) => (dir === 1 ? Array.from(ch) : Array.from(ch).reverse()));

  let bestIdx = 0;
  let bestD = Infinity;
  for (let i = 0; i < n; i++) {
    const d = (ordered[i][0] - refPt[0]) ** 2 + (ordered[i][1] - refPt[1]) ** 2;
    if (d < bestD) {
      bestD = d;
      bestIdx = i;
    }
  }

  const shiftedPts = new Array(n);
  const shiftedExtras = orderedExtras.map(() => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    const idx = (bestIdx + i) % n;
    shiftedPts[i] = ordered[idx];
    for (let c = 0; c < orderedExtras.length; c++) {
      shiftedExtras[c][i] = orderedExtras[c][idx];
    }
  }
  return { pts: shiftedPts, extras: shiftedExtras };
}

/**
 * Proietta un punto di query (qx, qz) sulla finestra locale di una polilinea chiusa.
 */
function projectPointLocalOnClosedPolyline(polyPts, approxIdx, windowRadius, qx, qz) {
  const n = polyPts.length;
  let bestDistSq = Infinity;
  let bestX = polyPts[0][0];
  let bestZ = polyPts[0][1];
  let bestIdx = approxIdx;

  for (let d = -windowRadius; d <= windowRadius; d++) {
    const i = ((approxIdx + d) % n + n) % n;
    const iNext = (i + 1) % n;
    const a = polyPts[i];
    const b = polyPts[iNext];
    const abx = b[0] - a[0];
    const abz = b[1] - a[1];
    const lenSq = Math.max(1e-9, abx * abx + abz * abz);
    const t = clamp(((qx - a[0]) * abx + (qz - a[1]) * abz) / lenSq, 0, 1);
    const px = a[0] + abx * t;
    const pz = a[1] + abz * t;
    const distSq = (qx - px) ** 2 + (qz - pz) ** 2;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestX = px;
      bestZ = pz;
      bestIdx = i;
    }
  }
  return { x: bestX, z: bestZ, idx: bestIdx, distSq: bestDistSq };
}

function smoothPeriodicOffsets(offsets, maxLat, passes) {
  const N = offsets.length;
  const out = new Float32Array(offsets);
  const tmp = new Float32Array(N);
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < N; i++) {
      const prev = (i - 1 + N) % N;
      const next = (i + 1) % N;
      tmp[i] = clamp(0.25 * out[prev] + 0.5 * out[i] + 0.25 * out[next], -maxLat[i], maxLat[i]);
    }
    out.set(tmp);
  }
  return out;
}

async function extractFromTumftm(track, trackSurface, maxLat) {
  const tumName = TUMFTM_TRACK_MAP[track.id];
  if (!tumName) return null;

  const [trackCsv, raceCsv] = await Promise.all([
    fetchWithRetry(`${TUMFTM_RAW_BASE}/tracks/${tumName}.csv`),
    fetchWithRetry(`${TUMFTM_RAW_BASE}/racelines/${tumName}.csv`),
  ]);

  const parseRows = (csv) =>
    csv
      .trim()
      .split(/\r?\n/)
      .filter((line) => line && !line.startsWith('#'))
      .map((line) => line.split(',').map(Number));

  const tRows = parseRows(trackCsv);
  const rRows = parseRows(raceCsv);
  if (tRows.length < 50 || rRows.length < 50) return null;

  const N = trackSurface.sampleCount;
  const targetPts = trackSurface.samples.map((s) => [s.x, s.z]);
  const tumCenterPts = tRows.map((r) => [r[0], r[1]]);
  const tumRightWidths = tRows.map((r) => r[2]);
  const tumLeftWidths = tRows.map((r) => r[3]);
  const tumRacePts = rRows.map((r) => [r[0], r[1]]);

  const alignment = alignClosedLoopToTarget(targetPts, tumCenterPts);
  if (alignment.maxErr > 20.0) {
    console.log(
      `  [TUMFTM skip ${track.id}] layout mismatch (maxErr=${alignment.maxErr.toFixed(1)}m > 20m), falling back to OpenF1`
    );
    return null;
  }

  // Ricampiona centerline TUMFTM + larghezze e raceline su N punti
  const { pts: resCenter, extras } = resampleClosedPolyline(tumCenterPts, N, [
    tumRightWidths,
    tumLeftWidths,
  ]);
  const { pts: resRace } = resampleClosedPolyline(tumRacePts, N);

  const worldCenterRaw = resCenter.map((p) => alignment.transform(p));
  const worldRaceRaw = resRace.map((p) => alignment.transform(p));

  const refPt = [trackSurface.samples[0].x, trackSurface.samples[0].z];
  const orientedCenter = orientAndAlignPolylineStart(worldCenterRaw, alignment.dir, refPt, extras);
  const orientedRace = orientAndAlignPolylineStart(worldRaceRaw, alignment.dir, refPt);

  // Determina il segno delle normali (sinistra rispetto a TrackSurface) usando il verso geometrico nel mondo
  const c0 = orientedCenter.pts[0];
  const c1 = orientedCenter.pts[1];
  const cPrev = orientedCenter.pts[N - 1];
  const tdx = c1[0] - cPrev[0];
  const tdz = c1[1] - cPrev[1];
  const tlen = Math.max(1e-6, Math.hypot(tdx, tdz));
  const worldLeftNx = tdz / tlen;
  const worldLeftNz = -tdx / tlen;

  // Verifica orientamento di w_tr_left_m / w_tr_right_m rispetto alla normale sinistra di TrackSurface
  const rawIdx0 = alignment.dir === 1 ? 0 : tumCenterPts.length - 1;
  const rawIdxNext = (rawIdx0 + alignment.dir + tumCenterPts.length) % tumCenterPts.length;
  const rawTx = tumCenterPts[rawIdxNext][0] - tumCenterPts[rawIdx0][0];
  const rawTy = tumCenterPts[rawIdxNext][1] - tumCenterPts[rawIdx0][1];
  const rawLen = Math.max(1e-6, Math.hypot(rawTx, rawTy));
  // In coordinate 2D standard (x, y) di TUMFTM la normale sinistra è (-ty, tx)
  const pBase = alignment.transform(tumCenterPts[rawIdx0]);
  const pLeft = alignment.transform([
    tumCenterPts[rawIdx0][0] - rawTy / rawLen,
    tumCenterPts[rawIdx0][1] + rawTx / rawLen,
  ]);
  const dotLeft =
    (pLeft[0] - pBase[0]) * trackSurface.samples[0].nx +
    (pLeft[1] - pBase[1]) * trackSurface.samples[0].nz;
  const tumLeftMatchesWorldLeft = dotLeft >= 0;

  const wRightOriented = tumLeftMatchesWorldLeft
    ? orientedCenter.extras[0]
    : orientedCenter.extras[1];
  const wLeftOriented = tumLeftMatchesWorldLeft
    ? orientedCenter.extras[1]
    : orientedCenter.extras[0];

  const lateralOffset = new Float32Array(N);
  const leftWidth = new Float32Array(N);
  const rightWidth = new Float32Array(N);

  for (let i = 0; i < N; i++) {
    const s = trackSurface.samples[i];
    const cProj = projectPointLocalOnClosedPolyline(orientedCenter.pts, i, 70, s.x, s.z);
    const ci = cProj.idx;
    const cPrevPt = orientedCenter.pts[(ci - 1 + N) % N];
    const cNextPt = orientedCenter.pts[(ci + 1) % N];
    const cdx = cNextPt[0] - cPrevPt[0];
    const cdz = cNextPt[1] - cPrevPt[1];
    const clen = Math.max(1e-6, Math.hypot(cdx, cdz));
    const cnx = cdz / clen;
    const cnz = -cdx / clen;

    const rProj = projectPointLocalOnClosedPolyline(orientedRace.pts, ci, 70, cProj.x, cProj.z);
    const latTumWorld = (rProj.x - cProj.x) * cnx + (rProj.z - cProj.z) * cnz;

    const wl = clamp(wLeftOriented[ci], 3.5, 16.0);
    const wr = clamp(wRightOriented[ci], 3.5, 16.0);
    leftWidth[i] = wl;
    rightWidth[i] = wr;

    // Rapporto normalizzato rispetto al corridoio TUMFTM proiettato in modo sicuro entro ±maxLat[i]
    const denom = latTumWorld >= 0 ? wl : wr;
    const ratio = clamp(latTumWorld / Math.max(2.0, denom), -0.98, 0.98);
    lateralOffset[i] = clamp(ratio * maxLat[i], -maxLat[i], maxLat[i]);
  }

  return {
    source: 'tumftm',
    sourceRef: tumName,
    alignmentRmsM: roundTo(alignment.rmsErr, 2),
    lateralOffset: smoothPeriodicOffsets(lateralOffset, maxLat, 2),
    leftWidth,
    rightWidth,
  };
}

async function fetchOpenF1SessionsPool() {
  const years = [2026, 2025, 2024];
  const pool = [];
  for (const year of years) {
    try {
      const data = await fetchWithRetry(`${OPENF1_API_BASE}/sessions?session_type=Qualifying&year=${year}`, true);
      if (Array.isArray(data)) {
        for (const s of data) {
          if (!s.is_cancelled) pool.push(s);
        }
      }
      await sleep(250);
    } catch (err) {
      console.warn(`OpenF1 sessions ${year} warning:`, err.message);
    }
  }
  return pool;
}

async function extractFromOpenF1(track, trackSurface, maxLat, sessionsPool) {
  const aliases = OPENF1_CIRCUIT_ALIASES[track.id] || [track.city];
  const candidates = sessionsPool.filter(
    (s) => aliases.includes(s.circuit_short_name) || aliases.includes(s.location)
  );
  candidates.sort((a, b) => (b.year - a.year) || (b.session_key - a.session_key));

  const N = trackSurface.sampleCount;
  const targetPts = trackSurface.samples.map((s) => [s.x, s.z]);

  for (const sess of candidates) {
    try {
      await sleep(350);
      const laps = await fetchWithRetry(`${OPENF1_API_BASE}/laps?session_key=${sess.session_key}`, true);
      if (!Array.isArray(laps) || laps.length === 0) continue;

      const validLaps = laps
        .filter((l) => !l.is_pit_out_lap && l.lap_duration > 40 && l.date_start)
        .sort((a, b) => a.lap_duration - b.lap_duration);

      for (const lap of validLaps.slice(0, 5)) {
        await sleep(350);
        const start = lap.date_start;
        const end = new Date(new Date(start).getTime() + lap.lap_duration * 1000).toISOString();
        const url =
          `${OPENF1_API_BASE}/location?session_key=${sess.session_key}` +
          `&driver_number=${lap.driver_number}` +
          `&date>=${encodeURIComponent(start)}&date<=${encodeURIComponent(end)}`;
        const loc = await fetchWithRetry(url, true);
        if (!Array.isArray(loc) || loc.length < 100) continue;

        const rawPts = loc.map((p) => [p.x, p.y]);
        const alignment = alignClosedLoopToTarget(targetPts, rawPts);
        if (alignment.rmsErr > 12.0) continue;

        const worldFirst = alignment.transform(rawPts[0]);
        const worldLast = alignment.transform(rawPts[rawPts.length - 1]);
        const closureGap = Math.hypot(worldFirst[0] - worldLast[0], worldFirst[1] - worldLast[1]);
        if (closureGap > 150.0) continue;

        const { pts: resRace } = resampleClosedPolyline(rawPts, N);
        const worldRaceRaw = resRace.map((p) => alignment.transform(p));
        const refPt = [trackSurface.samples[0].x, trackSurface.samples[0].z];
        const orientedRace = orientAndAlignPolylineStart(worldRaceRaw, alignment.dir, refPt);

        const lateralOffset = new Float32Array(N);
        const leftWidth = new Float32Array(N);
        const rightWidth = new Float32Array(N);

        for (let i = 0; i < N; i++) {
          const s = trackSurface.samples[i];
          const proj = projectPointLocalOnClosedPolyline(orientedRace.pts, i, 90, s.x, s.z);
          const rawLat = (proj.x - s.x) * s.nx + (proj.z - s.z) * s.nz;
          lateralOffset[i] = clamp(rawLat, -maxLat[i], maxLat[i]);
          const hw = s.halfWidth ?? trackSurface.halfTrackWidth ?? 7.0;
          leftWidth[i] = hw;
          rightWidth[i] = hw;
        }

        return {
          source: 'openf1',
          sourceRef: `${sess.year} ${sess.circuit_short_name} #${lap.driver_number}`,
          alignmentRmsM: roundTo(alignment.rmsErr, 2),
          lateralOffset: smoothPeriodicOffsets(lateralOffset, maxLat, 6),
          leftWidth,
          rightWidth,
        };
      }
    } catch (err) {
      console.warn(`  [OpenF1 ${track.id} ${sess.year}] retry/skip:`, err.message);
    }
  }
  return null;
}

function encodeFloatToInt16B64(arr, scale = 100) {
  const int16 = new Int16Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    int16[i] = clamp(Math.round(arr[i] * scale), -32767, 32767);
  }
  return Buffer.from(int16.buffer, int16.byteOffset, int16.byteLength).toString('base64');
}

async function main() {
  await fs.mkdir(PUBLIC_OUT_DIR, { recursive: true });
  await fs.mkdir(path.dirname(BUNDLE_OUT_FILE), { recursive: true });

  console.log('Fetching OpenF1 Qualifying sessions index (2024-2026)...');
  const sessionsPool = await fetchOpenF1SessionsPool();
  console.log(`Loaded ${sessionsPool.length} OpenF1 Qualifying sessions.`);

  const encodedRegistry = {};
  const summary = [];

  for (const track of CALENDAR_2026_TRACKS) {
    const trackSurface = createTrackSurface(track, 1600);
    const N = trackSurface.sampleCount;
    const stepLen = trackSurface.totalLength / N;
    const edgeMargin = trackSurface.isStreet ? 1.55 : 1.48;
    const maxLat = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const hw = trackSurface.samples[i].halfWidth ?? trackSurface.halfTrackWidth ?? 7.0;
      maxLat[i] = Math.max(1.05, hw - edgeMargin);
    }

    let extracted = null;
    try {
      extracted = await extractFromTumftm(track, trackSurface, maxLat);
    } catch (err) {
      console.warn(`  [TUMFTM err ${track.id}]:`, err.message);
    }

    if (!extracted) {
      extracted = await extractFromOpenF1(track, trackSurface, maxLat, sessionsPool);
    }

    let finalLat;
    let finalLeftW;
    let finalRightW;
    let vTarget;
    let source;
    let sourceRef;
    let alignmentRmsM = 0;

    if (extracted) {
      finalLat = extracted.lateralOffset;
      finalLeftW = extracted.leftWidth;
      finalRightW = extracted.rightWidth;
      source = extracted.source;
      sourceRef = extracted.sourceRef;
      alignmentRmsM = extracted.alignmentRmsM;

      const geom = computeGeometryFromOffsets(trackSurface.samples, N, stepLen, finalLat);
      const speedProfile = computeSpeedProfileFromCurvature(N, geom.curvature, geom.ds, trackSurface.isStreet);
      vTarget = speedProfile.baseSpeed;
    } else {
      const fallback = computeTrackRacingLine(trackSurface, false);
      finalLat = fallback.lateralOffset;
      finalLeftW = fallback.leftWidth;
      finalRightW = fallback.rightWidth;
      vTarget = fallback.baseSpeed;
      source = 'solver';
      sourceRef = 'gauss-seidel-fallback';
    }

    // Validazione stretta su tutti gli N campioni
    let maxAbsOffset = 0;
    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < N; i++) {
      if (!Number.isFinite(finalLat[i]) || Math.abs(finalLat[i]) > maxLat[i] + 1e-4) {
        throw new Error(`Invalid lateralOffset at ${track.id}[${i}]: ${finalLat[i]} > ${maxLat[i]}`);
      }
      if (!Number.isFinite(vTarget[i]) || vTarget[i] <= 0) {
        throw new Error(`Invalid vTarget at ${track.id}[${i}]: ${vTarget[i]}`);
      }
      maxAbsOffset = Math.max(maxAbsOffset, Math.abs(finalLat[i]));
      minV = Math.min(minV, vTarget[i]);
      maxV = Math.max(maxV, vTarget[i]);
    }

    const publicPayload = {
      trackId: track.id,
      round: track.round,
      source,
      sourceRef,
      sampleCount: N,
      alignmentRmsM,
      lateralOffset: Array.from(finalLat, (v) => roundTo(v, 3)),
      leftWidth: Array.from(finalLeftW, (v) => roundTo(v, 2)),
      rightWidth: Array.from(finalRightW, (v) => roundTo(v, 2)),
      vTarget: Array.from(vTarget, (v) => roundTo(v, 2)),
    };

    const publicFile = path.join(PUBLIC_OUT_DIR, `${track.id}.json`);
    await fs.writeFile(publicFile, JSON.stringify(publicPayload), 'utf8');

    encodedRegistry[track.id] = {
      source,
      sourceRef,
      sampleCount: N,
      alignmentRmsM,
      latB64: encodeFloatToInt16B64(finalLat, 100),
      leftB64: encodeFloatToInt16B64(finalLeftW, 100),
      rightB64: encodeFloatToInt16B64(finalRightW, 100),
      vB64: encodeFloatToInt16B64(vTarget, 100),
    };

    const row = `R${String(track.round).padStart(2, '0')} ${track.id.padEnd(20)} | ${source.padEnd(7)} (${sourceRef}) | rms=${alignmentRmsM.toFixed(2)}m | maxLat=${maxAbsOffset.toFixed(2)}m | v=[${minV.toFixed(1)}..${maxV.toFixed(1)}] m/s`;
    console.log(row);
    summary.push({ trackId: track.id, source, sourceRef, alignmentRmsM });
  }

  const bundleContent = `/**
 * Base dati compatta delle traiettorie ideali reali normalizzate sulle 24 piste F1 2026.
 * Generato automaticamente da \`scripts/fetch-real-racelines.mjs\` (\`npm run fetch-racelines\`).
 * Ogni array è codificato in Int16 little-endian * 100 (risoluzione 0.01 m e 0.01 m/s).
 */

const _decodedCache = new Map();

function decodeInt16Scaled(b64, scale = 0.01) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const len = bytes.length >> 1;
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = view.getInt16(i * 2, true) * scale;
  }
  return out;
}

export const REAL_RACELINES_ENCODED = ${JSON.stringify(encodedRegistry, null, 2)};

/**
 * Restituisce i dati normalizzati della traiettoria reale per un trackId, oppure null se assenti.
 * @param {string | null | undefined} trackId
 */
export function getRealRacelineData(trackId) {
  if (!trackId) return null;
  if (_decodedCache.has(trackId)) {
    return _decodedCache.get(trackId);
  }
  const entry = REAL_RACELINES_ENCODED[trackId];
  if (!entry || !entry.latB64 || !entry.vB64) {
    return null;
  }
  const decoded = {
    trackId,
    source: entry.source || 'real',
    sourceRef: entry.sourceRef || '',
    sampleCount: entry.sampleCount,
    alignmentRmsM: entry.alignmentRmsM ?? 0,
    lateralOffset: decodeInt16Scaled(entry.latB64, 0.01),
    leftWidth: entry.leftB64 ? decodeInt16Scaled(entry.leftB64, 0.01) : null,
    rightWidth: entry.rightB64 ? decodeInt16Scaled(entry.rightB64, 0.01) : null,
    vTarget: decodeInt16Scaled(entry.vB64, 0.01),
  };
  _decodedCache.set(trackId, decoded);
  return decoded;
}
`;

  await fs.writeFile(BUNDLE_OUT_FILE, bundleContent, 'utf8');

  const counts = summary.reduce((acc, s) => {
    acc[s.source] = (acc[s.source] || 0) + 1;
    return acc;
  }, {});
  console.log('\nCompleted 24/24 tracks:', counts);
  console.log(`JSONs saved to: ${PUBLIC_OUT_DIR}`);
  console.log(`Bundle saved to: ${BUNDLE_OUT_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

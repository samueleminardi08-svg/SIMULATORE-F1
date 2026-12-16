#!/usr/bin/env node
/**
 * Estrae e applica i profili altimetrici 3D reali dai dati di telemetria OpenF1
 * (`/v1/sessions`, `/v1/laps`, `/v1/location` -> `z / 10` in metri)
 * ai 23 circuiti F1 2026 presenti in OpenF1 (mantenendo intatti i tracciati 2D X/Z).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CALENDAR_2026_TRACKS } from '../src/tracks/calendar2026/index.js';
import { createTrackSurface } from '../src/tracks/TrackSurface.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const TRACKS_DIR = path.join(ROOT_DIR, 'src', 'tracks', 'calendar2026');
const CACHE_DIR = path.join(ROOT_DIR, 'scripts', '.cache', 'openf1');
const SCRATCH_CACHE_DIR = 'C:/Users/utente/.gemini/antigravity/brain/2c4510a4-270b-4525-8b6d-b3a81a9ff8b4/scratch/openf1_cache';
fs.mkdirSync(CACHE_DIR, { recursive: true });

const TRACK_TO_CIRCUIT_KEY = {
  albert_park_2026: 10,
  shanghai_2026: 49,
  suzuka_2026: 46,
  bahrain_2026: 63,
  jeddah_2026: 149,
  miami_2026: 151,
  montreal_2026: 23,
  monaco_2026: 22,
  barcelona_2026: 15,
  red_bull_ring_2026: 19,
  silverstone_2026: 2,
  spa_2026: 7,
  hungaroring_2026: 4,
  zandvoort_2026: 55,
  monza_2026: 39,
  madrid_2026: null,
  baku_2026: 144,
  singapore_2026: 61,
  austin_2026: 9,
  mexico_2026: 65,
  interlagos_2026: 14,
  las_vegas_2026: 152,
  qatar_2026: 150,
  yas_marina_2026: 70,
};

const TRACK_ID_TO_FILE = {
  albert_park_2026: 'melbourne.js',
  shanghai_2026: 'shanghai.js',
  suzuka_2026: 'suzuka.js',
  bahrain_2026: 'bahrain.js',
  jeddah_2026: 'jeddah.js',
  miami_2026: 'miami.js',
  montreal_2026: 'montreal.js',
  monaco_2026: 'monaco.js',
  barcelona_2026: 'barcelona.js',
  red_bull_ring_2026: 'austria.js',
  silverstone_2026: 'silverstone.js',
  spa_2026: 'spa.js',
  hungaroring_2026: 'hungaroring.js',
  zandvoort_2026: 'zandvoort.js',
  monza_2026: 'monza.js',
  madrid_2026: 'madrid.js',
  baku_2026: 'baku.js',
  singapore_2026: 'singapore.js',
  austin_2026: 'austin.js',
  mexico_2026: 'mexico.js',
  interlagos_2026: 'interlagos.js',
  las_vegas_2026: 'las_vegas.js',
  qatar_2026: 'qatar.js',
  yas_marina_2026: 'abu_dhabi.js',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchCached(url, cacheName) {
  const file = path.join(CACHE_DIR, cacheName);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const scratchFile = path.join(SCRATCH_CACHE_DIR, cacheName);
  if (fs.existsSync(scratchFile)) {
    const raw = fs.readFileSync(scratchFile, 'utf8');
    fs.writeFileSync(file, raw, 'utf8');
    return JSON.parse(raw);
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    await sleep(380 + attempt * 500);
    const res = await fetch(url);
    if (res.status === 429) {
      await sleep(1800 * (attempt + 1));
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const data = await res.json();
    fs.writeFileSync(file, JSON.stringify(data), 'utf8');
    return data;
  }
  throw new Error(`Rate limited for ${url}`);
}

function align2DLocalToOpenF1(localPts, of1Pts) {
  const cL = [
    localPts.reduce((a, p) => a + p[0], 0) / localPts.length,
    localPts.reduce((a, p) => a + p[2], 0) / localPts.length,
  ];
  const cO = [
    of1Pts.reduce((a, p) => a + p[0], 0) / of1Pts.length,
    of1Pts.reduce((a, p) => a + p[2], 0) / of1Pts.length,
  ];
  const l0 = localPts.map((p) => [p[0] - cL[0], p[2] - cL[1]]);
  const o0 = of1Pts.map((p) => [p[0] - cO[0], p[2] - cO[1]]);

  const distToSegSq = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax;
    const dz = bz - az;
    const ls = dx * dx + dz * dz;
    if (ls < 1e-8) return (px - ax) ** 2 + (pz - az) ** 2;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / ls));
    return (px - (ax + dx * t)) ** 2 + (pz - (az + dz * t)) ** 2;
  };

  let bestTheta = 0;
  let bestMean = Infinity;
  for (let deg = 0; deg < 360; deg += 2) {
    const r = (deg * Math.PI) / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    let sum = 0;
    for (let i = 0; i < l0.length; i += Math.max(1, Math.floor(l0.length / 80))) {
      const rx = l0[i][0] * c - l0[i][1] * s;
      const rz = l0[i][0] * s + l0[i][1] * c;
      let md2 = Infinity;
      for (let j = 0; j < o0.length; j++) {
        const jn = (j + 1) % o0.length;
        const d2 = distToSegSq(rx, rz, o0[j][0], o0[j][1], o0[jn][0], o0[jn][1]);
        if (d2 < md2) md2 = d2;
      }
      sum += Math.sqrt(md2);
    }
    if (sum < bestMean) {
      bestMean = sum;
      bestTheta = r;
    }
  }

  let theta = bestTheta;
  let tx = 0;
  let tz = 0;
  for (let step = 0; step < 10; step++) {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const pairs = [];
    for (let i = 0; i < l0.length; i += Math.max(1, Math.floor(l0.length / 180))) {
      const rx = l0[i][0] * c - l0[i][1] * s + tx;
      const rz = l0[i][0] * s + l0[i][1] * c + tz;
      let md2 = Infinity;
      let bx = 0;
      let bz = 0;
      for (let j = 0; j < o0.length; j++) {
        const jn = (j + 1) % o0.length;
        const ax = o0[j][0];
        const az = o0[j][1];
        const ex = o0[jn][0];
        const ez = o0[jn][1];
        const dx = ex - ax;
        const dz = ez - az;
        const ls = dx * dx + dz * dz;
        const t = ls > 1e-8 ? Math.max(0, Math.min(1, ((rx - ax) * dx + (rz - az) * dz) / ls)) : 0;
        const px = ax + dx * t;
        const pz = az + dz * t;
        const d2 = (rx - px) ** 2 + (rz - pz) ** 2;
        if (d2 < md2) {
          md2 = d2;
          bx = px;
          bz = pz;
        }
      }
      pairs.push([l0[i][0], l0[i][1], bx, bz]);
    }
    const mS = [
      pairs.reduce((a, p) => a + p[0], 0) / pairs.length,
      pairs.reduce((a, p) => a + p[1], 0) / pairs.length,
    ];
    const mR = [
      pairs.reduce((a, p) => a + p[2], 0) / pairs.length,
      pairs.reduce((a, p) => a + p[3], 0) / pairs.length,
    ];
    let num = 0;
    let den = 0;
    for (const [sx, sz, rx, rz] of pairs) {
      const ax = sx - mS[0];
      const az = sz - mS[1];
      const bx = rx - mR[0];
      const bz = rz - mR[1];
      num += ax * bz - az * bx;
      den += ax * bx + az * bz;
    }
    theta = Math.atan2(num, den);
    const nc = Math.cos(theta);
    const ns = Math.sin(theta);
    tx = mR[0] - (mS[0] * nc - mS[1] * ns);
    tz = mR[1] - (mS[0] * ns + mS[1] * nc);
  }

  return (ptX, ptZ) => {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const lx = ptX - cL[0];
    const lz = ptZ - cL[1];
    return [lx * c - lz * s + tx + cO[0], lx * s + lz * c + tz + cO[1]];
  };
}

function circularSmooth(arr, passes = 4) {
  const n = arr.length;
  let cur = [...arr];
  for (let p = 0; p < passes; p++) {
    const next = new Array(n);
    for (let i = 0; i < n; i++) {
      const prev = cur[(i - 1 + n) % n];
      const mid = cur[i];
      const nxt = cur[(i + 1) % n];
      next[i] = 0.25 * prev + 0.5 * mid + 0.25 * nxt;
    }
    cur = next;
  }
  return cur;
}

function extractElevationForControlPoints(controlPoints, of1Pts) {
  const toOf1 = align2DLocalToOpenF1(controlPoints, of1Pts);
  const N = controlPoints.length;
  const M = of1Pts.length;

  // Trova l'indice OpenF1 corrispondente al punto di partenza controlPoints[0]
  const [s0x, s0z] = toOf1(controlPoints[0][0], controlPoints[0][2]);
  let startOf1Idx = 0;
  let bestStartD2 = Infinity;
  for (let j = 0; j < M; j++) {
    const d2 = (s0x - of1Pts[j][0]) ** 2 + (s0z - of1Pts[j][2]) ** 2;
    if (d2 < bestStartD2) {
      bestStartD2 = d2;
      startOf1Idx = j;
    }
  }

  // Calcola frazione progressiva normalizzata su controlPoints e OpenF1
  const localCum = [0];
  let localTotal = 0;
  for (let i = 0; i < N; i++) {
    const a = controlPoints[i];
    const b = controlPoints[(i + 1) % N];
    localTotal += Math.hypot(b[0] - a[0], b[2] - a[2]);
    localCum.push(localTotal);
  }
  const of1Cum = [0];
  let of1Total = 0;
  for (let j = 0; j < M; j++) {
    const a = of1Pts[(startOf1Idx + j) % M];
    const b = of1Pts[(startOf1Idx + j + 1) % M];
    of1Total += Math.hypot(b[0] - a[0], b[2] - a[2]);
    of1Cum.push(of1Total);
  }

  // Per ogni control point, proietta su segmenti OpenF1 pesando sia distanza 2D che coerenza di progresso lungo il giro
  const rawY = new Array(N);
  for (let i = 0; i < N; i++) {
    const [px, pz] = toOf1(controlPoints[i][0], controlPoints[i][2]);
    const targetFrac = localCum[i] / Math.max(1e-6, localTotal);
    let bestCost = Infinity;
    let bestY = of1Pts[startOf1Idx][1];

    for (let jOff = 0; jOff < M; jOff++) {
      const of1Frac = of1Cum[jOff] / Math.max(1e-6, of1Total);
      let fracDiff = Math.abs(of1Frac - targetFrac);
      fracDiff = Math.min(fracDiff, 1 - fracDiff);
      if (fracDiff > 0.05) continue;

      const j = (startOf1Idx + jOff) % M;
      const jn = (j + 1) % M;
      const ax = of1Pts[j][0];
      const ay = of1Pts[j][1];
      const az = of1Pts[j][2];
      const bx = of1Pts[jn][0];
      const by = of1Pts[jn][1];
      const bz = of1Pts[jn][2];
      const dx = bx - ax;
      const dz = bz - az;
      const ls = dx * dx + dz * dz;
      const t = ls > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / ls)) : 0;
      const qx = ax + dx * t;
      const qz = az + dz * t;
      const d2 = (px - qx) ** 2 + (pz - qz) ** 2;
      const arcPen = fracDiff * of1Total * 0.45;
      const cost = d2 + arcPen * arcPen;
      if (cost < bestCost) {
        bestCost = cost;
        bestY = ay + (by - ay) * t;
      }
    }
    rawY[i] = bestY;
  }

  // Smoothing circolare per eliminare il rumore di quantizzazione 3.7 Hz (~40 m Hann filter)
  const smoothY = circularSmooth(rawY, 6);
  const y0 = smoothY[0];
  return smoothY.map((v, idx) => (idx === 0 ? 0 : Number((v - y0).toFixed(2))));
}

function ensureSuzukaBridgeClearance(controlPoints, relYs) {
  const N = controlPoints.length;
  const out = [...relYs];
  // Verifica che sul cavalcavia ad 8 (frac ~0.8075) ci sia sempre almeno 6.5m di luce verticale rispetto al sottopasso (~0.41)
  const minSep = Math.floor(N * 0.12);
  let overIdx = -1;
  let underIdx = -1;
  let bestD = Infinity;
  for (let i = Math.floor(N * 0.74); i <= Math.floor(N * 0.88); i++) {
    for (let j = Math.floor(N * 0.34); j <= Math.floor(N * 0.49); j++) {
      if (Math.abs(i - j) < minSep) continue;
      const d = Math.hypot(controlPoints[i][0] - controlPoints[j][0], controlPoints[i][2] - controlPoints[j][2]);
      if (d < bestD) {
        bestD = d;
        overIdx = i;
        underIdx = j;
      }
    }
  }
  if (overIdx >= 0 && underIdx >= 0) {
    const curGap = out[overIdx] - out[underIdx];
    const targetGap = 6.6;
    if (curGap < targetGap) {
      const boost = targetGap - curGap;
      const halfSpan = Math.max(6, Math.round(N * 0.045));
      for (let k = -halfSpan; k <= halfSpan; k++) {
        const idx = (overIdx + k + N) % N;
        const w = 0.5 * (1 + Math.cos((Math.PI * Math.abs(k)) / halfSpan));
        out[idx] = Number((out[idx] + boost * w).toFixed(2));
      }
    }
  }
  return out;
}

function updateTrackFileControlPoints(filePath, newYs) {
  const src = fs.readFileSync(filePath, 'utf8');
  const cpMatch = /controlPoints\s*:\s*\[/.exec(src);
  if (!cpMatch) {
    throw new Error(`Missing controlPoints block in ${filePath}`);
  }
  const blockStart = cpMatch.index + cpMatch[0].length - 1;
  let depth = 0;
  let blockEnd = -1;
  for (let i = blockStart; i < src.length; i++) {
    const ch = src[i];
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) {
        blockEnd = i;
        break;
      }
    }
  }
  if (blockEnd < 0) {
    throw new Error(`Unterminated controlPoints block in ${filePath}`);
  }

  const block = src.slice(blockStart, blockEnd + 1);
  let ptIndex = 0;
  const updatedBlock = block.replace(
    /(\[\s*-?\d+(?:\.\d+)?\s*,\s*)(-?\d+(?:\.\d+)?)(\s*,\s*-?\d+(?:\.\d+)?\s*\])/g,
    (full, pre, _oldY, post) => {
      if (ptIndex >= newYs.length) return full;
      const yVal = newYs[ptIndex++];
      return `${pre}${yVal}${post}`;
    }
  );
  if (ptIndex !== newYs.length) {
    throw new Error(`Mismatch controlPoints count in ${filePath}: parsed ${ptIndex}, expected ${newYs.length}`);
  }
  const updated = src.slice(0, blockStart) + updatedBlock + src.slice(blockEnd + 1);
  fs.writeFileSync(filePath, updated, 'utf8');
}

async function main() {
  const sessions25 = await fetchCached(
    'https://api.openf1.org/v1/sessions?year=2025&session_type=Qualifying',
    'sessions_2025_quali.json'
  );
  const sessions24 = await fetchCached(
    'https://api.openf1.org/v1/sessions?year=2024&session_type=Qualifying',
    'sessions_2024_quali.json'
  );
  const byCircuit = new Map();
  for (const s of [...sessions24, ...sessions25]) {
    if (!byCircuit.has(s.circuit_key) || (s.year === 2025 && s.session_name === 'Qualifying')) {
      byCircuit.set(s.circuit_key, s);
    }
  }

  const summary = [];
  for (const track of CALENDAR_2026_TRACKS) {
    const cKey = TRACK_TO_CIRCUIT_KEY[track.id];
    const trackFile = path.join(TRACKS_DIR, TRACK_ID_TO_FILE[track.id]);
    if (!cKey) {
      summary.push({ trackId: track.id, source: 'unchanged (no 2026 OpenF1 yet)', deltaY: 0, maxSlopePct: 0 });
      continue;
    }

    const sessCandidates = [
      byCircuit.get(cKey),
      ...sessions24.filter((s) => s.circuit_key === cKey && s.session_name === 'Qualifying'),
    ].filter(Boolean);

    let locPts = null;
    let usedSess = null;
    for (const sess of sessCandidates) {
      let laps = [];
      try {
        laps = await fetchCached(
          `https://api.openf1.org/v1/laps?session_key=${sess.session_key}`,
          `laps_${sess.session_key}.json`
        );
      } catch {
        continue;
      }
      if (!Array.isArray(laps) || laps.length === 0) continue;
      const validLaps = laps
        .filter((l) => l.date_start && Number.isFinite(l.lap_duration) && l.lap_duration > 50 && !l.is_pit_out_lap)
        .sort((a, b) => a.lap_duration - b.lap_duration);

      for (const candLap of validLaps.slice(0, 6)) {
        const startMs = Date.parse(candLap.date_start);
        const endIso = new Date(startMs + (candLap.lap_duration + 1.0) * 1000).toISOString();
        const loc = await fetchCached(
          `https://api.openf1.org/v1/location?session_key=${sess.session_key}&driver_number=${candLap.driver_number}&date>=${encodeURIComponent(candLap.date_start)}&date<=${encodeURIComponent(endIso)}`,
          `loc_${sess.session_key}_d${candLap.driver_number}_l${candLap.lap_number}.json`
        );
        if (Array.isArray(loc) && loc.length > 150) {
          const first = loc[0];
          const last = loc[loc.length - 1];
          const closeDist = Math.hypot((last.x - first.x) / 10, (last.y - first.y) / 10);
          if (closeDist < 180) {
            locPts = loc.map((p) => [p.x / 10, (p.z ?? 0) / 10, -p.y / 10]);
            usedSess = sess;
            break;
          }
        }
      }
      if (locPts) break;
    }

    if (!locPts) {
      summary.push({ trackId: track.id, source: 'unchanged (no lap)', deltaY: 0, maxSlopePct: 0 });
      continue;
    }

    let relYs = extractElevationForControlPoints(track.controlPoints, locPts);
    if (track.id === 'suzuka_2026') {
      relYs = ensureSuzukaBridgeClearance(track.controlPoints, relYs);
    }
    updateTrackFileControlPoints(trackFile, relYs);

    // Verifica superficie risultante (pendenza massima % e deltaY totale)
    const updatedPts = track.controlPoints.map((p, idx) => [p[0], relYs[idx], p[2]]);
    const surf = createTrackSurface({ ...track, controlPoints: updatedPts }, 1600);
    let minY = Infinity;
    let maxY = -Infinity;
    let maxSlope = 0;
    for (let i = 0; i < surf.samples.length; i++) {
      const a = surf.samples[i];
      const b = surf.samples[(i + 1) % surf.samples.length];
      if (a.y < minY) minY = a.y;
      if (a.y > maxY) maxY = a.y;
      const ds = Math.max(0.5, Math.hypot(b.x - a.x, b.z - a.z));
      const slope = (Math.abs(b.y - a.y) / ds) * 100;
      if (slope > maxSlope) maxSlope = slope;
    }

    summary.push({
      trackId: track.id,
      source: `OpenF1 ${usedSess.year}`,
      minY: Number(minY.toFixed(1)),
      maxY: Number(maxY.toFixed(1)),
      deltaY: Number((maxY - minY).toFixed(1)),
      maxSlopePct: Number(maxSlope.toFixed(1)),
    });
  }

  console.log('\n=== PROFILI ALTIMETRICI OPENF1 APPLICATI (24 PISTE) ===');
  console.table(summary);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

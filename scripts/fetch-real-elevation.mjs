#!/usr/bin/env node
/**
 * Scarica offline le quote altimetriche reali (DEM SRTM 30m via Open-Meteo Elevation API)
 * per tutti i 24 circuiti F1 2026:
 * - Profilo altimetrico lungo la spline della pista (normalizzato con start/pit in piano)
 * - Griglia DEM 35x35 attorno al circuito (per terreno 3D scolpito e appoggio alberi/spalti)
 * Salva in `scripts/.cache/elevation/<trackId>.json`.
 *
 * Uso: node scripts/fetch-real-elevation.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CALENDAR_2026_TRACKS } from '../src/tracks/calendar2026/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CACHE_GEO_DIR = path.join(ROOT, 'scripts', '.cache', 'geojson');
const CACHE_ELEV_DIR = path.join(ROOT, 'scripts', '.cache', 'elevation');
const BACINGER_BASE = 'https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits';
const WGS84_RADIUS = 6378137;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchGeoJson(track) {
  const cachePath = path.join(CACHE_GEO_DIR, `${track.geoId}.geojson`);
  try {
    return JSON.parse(await fs.readFile(cachePath, 'utf8'));
  } catch {
    const res = await fetch(`${BACINGER_BASE}/${track.geoId}.geojson`);
    if (!res.ok) throw new Error(`GeoJSON HTTP ${res.status} for ${track.geoId}`);
    const data = await res.json();
    await fs.mkdir(CACHE_GEO_DIR, { recursive: true });
    await fs.writeFile(cachePath, JSON.stringify(data), 'utf8');
    return data;
  }
}

async function fetchElevationsBatch(lats, lons) {
  const out = [];
  const batchSize = 900;
  for (let i = 0; i < lats.length; i += batchSize) {
    const subLats = lats.slice(i, i + batchSize);
    const subLons = lons.slice(i, i + batchSize);
    const locations = subLats.map((lat, idx) => ({
      latitude: Number(lat.toFixed(6)),
      longitude: Number(subLons[idx].toFixed(6)),
    }));

    let done = false;
    // 1. Primario: Open-Elevation POST (fino a 900 punti in 1 chiamata)
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      try {
        const res = await fetch('https://api.open-elevation.com/api/v1/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': 'GiocoF1-2026-DEM/1.0' },
          body: JSON.stringify({ locations }),
        });
        if (!res.ok) {
          await sleep(1000 * (attempt + 1));
          continue;
        }
        const json = await res.json();
        if (Array.isArray(json?.results) && json.results.length === locations.length) {
          out.push(...json.results.map((r) => Number(r.elevation ?? 0)));
          done = true;
        }
      } catch {
        await sleep(1000 * (attempt + 1));
      }
    }

    // 2. Fallback: OpenTopoData SRTM30m (100 punti / req)
    if (!done) {
      for (let j = 0; j < locations.length; j += 100) {
        const chunk = locations.slice(j, j + 100);
        const param = chunk.map((p) => `${p.latitude},${p.longitude}`).join('|');
        const res = await fetch(`https://api.opentopodata.org/v1/srtm30m?locations=${param}`);
        if (!res.ok) throw new Error(`OpenTopoData HTTP ${res.status}`);
        const json = await res.json();
        out.push(...(json.results || []).map((r) => Number(r.elevation ?? 0)));
        await sleep(1050);
      }
      done = true;
    }

    if (!done) throw new Error('Failed elevation batch');
    await sleep(200);
  }
  return out;
}

function smoothCircular(values, passes = 3) {
  let cur = [...values];
  const n = cur.length;
  for (let p = 0; p < passes; p++) {
    const nxt = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = cur[(i - 1 + n) % n];
      const b = cur[i];
      const c = cur[(i + 1) % n];
      nxt[i] = 0.25 * a + 0.5 * b + 0.25 * c;
    }
    cur = nxt;
  }
  return cur;
}

async function processTrack(track) {
  const outPath = path.join(CACHE_ELEV_DIR, `${track.id}.json`);
  try {
    const existing = JSON.parse(await fs.readFile(outPath, 'utf8'));
    if (Array.isArray(existing?.ringElev) && existing?.grid?.size === 29) {
      return existing;
    }
  } catch {
    // fetch needed
  }

  const geo = await fetchGeoJson(track);
  const coords = geo.features?.[0]?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 10) {
    throw new Error(`Invalid GeoJSON for ${track.id}`);
  }
  const ring = coords.slice(0, -1);
  const [lon0, lat0] = ring[0];
  const cosLat = Math.cos((lat0 * Math.PI) / 180);

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  const ringLats = [];
  const ringLons = [];
  const rawPts = ring.map(([lon, lat]) => {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    ringLats.push(lat);
    ringLons.push(lon);
    return [
      (lon - lon0) * (Math.PI / 180) * WGS84_RADIUS * cosLat,
      -(lat - lat0) * (Math.PI / 180) * WGS84_RADIUS,
    ];
  });

  // Lunghezza cumulativa lungo il tracciato per normalizzare la zona pit/start
  const cumD = [0];
  let polyLen = 0;
  for (let i = 0; i < rawPts.length; i++) {
    const a = rawPts[i];
    const b = rawPts[(i + 1) % rawPts.length];
    polyLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cumD.push(polyLen);
  }
  const scale = track.officialLength / Math.max(1, polyLen);

  // Griglia 35x35 attorno al circuito (+-420m)
  const padLat = 420 / 111320;
  const padLon = 420 / (111320 * Math.max(0.2, cosLat));
  const gMinLat = minLat - padLat;
  const gMaxLat = maxLat + padLat;
  const gMinLon = minLon - padLon;
  const gMaxLon = maxLon + padLon;
  const gridN = 29;

  const gridLats = [];
  const gridLons = [];
  for (let r = 0; r < gridN; r++) {
    const v = r / (gridN - 1);
    const lat = gMinLat + (gMaxLat - gMinLat) * v;
    for (let c = 0; c < gridN; c++) {
      const u = c / (gridN - 1);
      const lon = gMinLon + (gMaxLon - gMinLon) * u;
      gridLats.push(lat);
      gridLons.push(lon);
    }
  }

  const allElevs = await fetchElevationsBatch([...ringLats, ...gridLats], [...ringLons, ...gridLons]);
  const rawRingElev = allElevs.slice(0, ringLats.length);
  const rawGridElev = allElevs.slice(ringLats.length);

  const baseElev = rawRingElev[0] ?? 0;
  const smoothedRing = smoothCircular(
    rawRingElev.map((e) => (Number.isFinite(e) ? e - baseElev : 0)),
    4
  );

  // Appiattisci dolcemente la zona pit/start (+-200m attorno a s0) affinche' box e griglia restino piani
  const pitFlatRadius = 175;
  const ringElev = smoothedRing.map((y, idx) => {
    const d = cumD[idx] * scale;
    const distFromStart = Math.min(d, track.officialLength - d);
    if (distFromStart < pitFlatRadius) {
      const t = distFromStart / pitFlatRadius;
      const w = 0.5 * (1 - Math.cos(Math.PI * t));
      return Number((y * w).toFixed(2));
    }
    return Number(y.toFixed(2));
  });

  // Coordinate metriche della griglia (coerenti con project() in generate_f1_2026_tracks.mjs)
  const xMin = (gMinLon - lon0) * (Math.PI / 180) * WGS84_RADIUS * cosLat * scale;
  const xMax = (gMaxLon - lon0) * (Math.PI / 180) * WGS84_RADIUS * cosLat * scale;
  // Attenzione: lat maggiore -> z piu negativo!
  const zMin = -(gMaxLat - lat0) * (Math.PI / 180) * WGS84_RADIUS * scale;
  const zMax = -(gMinLat - lat0) * (Math.PI / 180) * WGS84_RADIUS * scale;

  // Riorganizza la griglia per righe crescenti in z (da gMaxLat a gMinLat) e colonne crescenti in x
  const valuesDm = new Array(gridN * gridN);
  for (let zr = 0; zr < gridN; zr++) {
    const srcR = gridN - 1 - zr;
    for (let xc = 0; xc < gridN; xc++) {
      const e = rawGridElev[srcR * gridN + xc];
      const rel = Number.isFinite(e) ? e - baseElev : 0;
      valuesDm[zr * gridN + xc] = Math.round(rel * 10); // decimetri compatti
    }
  }

  const payload = {
    trackId: track.id,
    baseElevM: Number(baseElev.toFixed(1)),
    minRelY: Number(Math.min(...ringElev).toFixed(2)),
    maxRelY: Number(Math.max(...ringElev).toFixed(2)),
    ringElev,
    grid: {
      size: gridN,
      minX: Number(xMin.toFixed(2)),
      maxX: Number(xMax.toFixed(2)),
      minZ: Number(zMin.toFixed(2)),
      maxZ: Number(zMax.toFixed(2)),
      valuesDm,
    },
  };

  await fs.mkdir(CACHE_ELEV_DIR, { recursive: true });
  await fs.writeFile(outPath, JSON.stringify(payload), 'utf8');
  return payload;
}

async function main() {
  const rows = [];
  for (const track of CALENDAR_2026_TRACKS) {
    const res = await processTrack(track);
    const span = (res.maxRelY - res.minRelY).toFixed(1);
    rows.push({
      trackId: track.id,
      baseM: res.baseElevM,
      minY: res.minRelY,
      maxY: res.maxRelY,
      spanM: Number(span),
    });
    console.log(
      `[DEM] ${track.id.padEnd(20)} | base=${String(res.baseElevM).padStart(5)}m | range=[${res.minRelY}, +${res.maxRelY}]m (span=${span}m)`
    );
  }
  console.log('\n=== RIEPILOGO ALTIMETRIA DEM 24 CIRCUITi ===');
  console.table(rows);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

#!/usr/bin/env node
/**
 * Scarica e converte le coordinate metriche 3D reali [x, y, z] (scala 1:1,
 * identica alla convenzione di `src/tracks/calendar2026/*.js`) per:
 * - Imola (F1 / WEC / GT3)
 * - Nürburgring GP-Strecke (GT3 / F1 / DTM)
 * - Nürburgring Nordschleife (24h / GT3)
 * - Red Bull Ring (riferimento da `src/tracks/calendar2026/austria.js`)
 * - 7 altre piste iconiche WEC & GT3 non presenti nel calendario F1 2026:
 *   1. Circuit de la Sarthe — Le Mans (WEC)
 *   2. Mount Panorama — Bathurst (GT3, 3D laser con banking)
 *   3. WeatherTech Raceway Laguna Seca (GT3 / IMSA)
 *   4. Daytona International Speedway Road Course (IMSA / GT3)
 *   5. Sebring International Raceway WEC (WEC / IMSA)
 *   6. Fuji Speedway (WEC)
 *   7. Autodromo Internazionale del Mugello (GT3 / Endurance)
 *
 * Output: `data/track_coordinates/<id>.json` + `data/track_coordinates/index.json`
 *
 * Convenzione assi (identica a Three.js & TrackSurface.js):
 * - Origine [0, 0, 0] = linea Start/Finish
 * - +X = Est, -Z = Nord, +Y = Alto (quote reali DEM SRTM 30m / 3D relative a S/F)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTrackSurface } from '../src/tracks/TrackSurface.js';
import { AUSTRIA_TRACK_DATA } from '../src/tracks/calendar2026/austria.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'data', 'track_coordinates');
const WGS84_RADIUS = 6378137;

const TRACK_SPECS = [
  {
    id: 'imola',
    name: 'Autodromo Enzo e Dino Ferrari',
    shortName: 'Imola',
    country: 'Italia',
    city: 'Imola',
    categories: ['F1', 'WEC', 'GT3'],
    officialLength: 4909,
    direction: 'CCW',
    width: 12.5,
    elevationDataset: 'eudem25m',
    source: {
      type: 'geojson',
      url: 'https://raw.githubusercontent.com/tobi/track-atlas/main/tracks/imola/raw/layers/gp.geojson',
      label: 'tobi/track-atlas (OSM relation 9291096)',
    },
  },
  {
    id: 'nurburgring_gp',
    name: 'Nürburgring GP-Strecke',
    shortName: 'Nürburgring GP',
    country: 'Germania',
    city: 'Nürburg',
    categories: ['GT3', 'F1', 'WEC'],
    officialLength: 5148,
    direction: 'CW',
    width: 14.0,
    elevationDataset: 'eudem25m',
    source: {
      type: 'geojson',
      url: 'https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/de-1927.geojson',
      label: 'bacinger/f1-circuits (de-1927)',
    },
  },
  {
    id: 'nurburgring_nordschleife',
    name: 'Nürburgring Nordschleife',
    shortName: 'Nordschleife',
    country: 'Germania',
    city: 'Nürburg',
    categories: ['GT3', '24H'],
    officialLength: 20832,
    direction: 'CW',
    width: 10.5,
    spacingMeters: 22,
    elevationDataset: 'srtm30m',
    source: {
      type: 'osm_relation',
      relationId: 38566,
      label: 'OpenStreetMap relation 38566',
    },
  },
  {
    id: 'red_bull_ring',
    name: 'Red Bull Ring',
    shortName: 'Red Bull Ring',
    country: 'Austria',
    city: 'Spielberg',
    categories: ['F1', 'GT3', 'ELMS'],
    officialLength: 4318,
    direction: 'CW',
    width: 13.5,
    source: {
      type: 'existing_game_module',
      file: 'src/tracks/calendar2026/austria.js',
      label: 'Già nel gioco (bacinger at-1969 + OpenF1/DEM)',
    },
  },
  {
    id: 'le_mans_sarthe',
    name: 'Circuit de la Sarthe (24h Le Mans)',
    shortName: 'Le Mans',
    country: 'Francia',
    city: 'Le Mans',
    categories: ['WEC', 'GT3', '24H'],
    officialLength: 13626,
    direction: 'CW',
    width: 12.0,
    spacingMeters: 20,
    elevationDataset: 'eudem25m',
    source: {
      type: 'geojson',
      url: 'https://raw.githubusercontent.com/tobi/track-atlas/main/tracks/circuit-de-la-sarthe/raw/seed-24h.geojson',
      label: 'tobi/track-atlas (OSM centerline seed-24h)',
    },
  },
  {
    id: 'bathurst_mount_panorama',
    name: 'Mount Panorama Circuit (Bathurst)',
    shortName: 'Bathurst',
    country: 'Australia',
    city: 'Bathurst',
    categories: ['GT3', '12H'],
    officialLength: 6213,
    direction: 'CCW',
    width: 11.5,
    spacingMeters: 14,
    source: {
      type: 'csv_bounds_3d',
      url: 'https://raw.githubusercontent.com/TUMRT/online_3D_racing_line_planning/main/data/raw_track_data/mount_panorama_bounds_3d.csv',
      label: 'TUMRT/online_3D_racing_line_planning (mount_panorama_bounds_3d.csv)',
    },
  },
  {
    id: 'laguna_seca',
    name: 'WeatherTech Raceway Laguna Seca',
    shortName: 'Laguna Seca',
    country: 'USA',
    city: 'Monterey',
    categories: ['GT3', 'IMSA'],
    officialLength: 3602,
    direction: 'CCW',
    width: 12.0,
    spacingMeters: 14,
    elevationDataset: 'ned10m',
    source: {
      type: 'geojson',
      url: 'https://raw.githubusercontent.com/tobi/track-atlas/main/tracks/laguna-seca/raw/seed-gp.geojson',
      label: 'tobi/track-atlas (OSM centerline seed-gp)',
    },
  },
  {
    id: 'daytona_road_course',
    name: 'Daytona International Speedway (Road Course)',
    shortName: 'Daytona',
    country: 'USA',
    city: 'Daytona Beach',
    categories: ['IMSA', 'GT3', '24H'],
    officialLength: 5729,
    direction: 'CCW',
    width: 14.0,
    elevationDataset: 'ned10m',
    source: {
      type: 'geojson',
      url: 'https://raw.githubusercontent.com/tobi/track-atlas/main/tracks/daytona/raw/seed-gp.geojson',
      label: 'tobi/track-atlas (OSM centerline seed-gp)',
    },
  },
  {
    id: 'sebring_wec',
    name: 'Sebring International Raceway (WEC)',
    shortName: 'Sebring',
    country: 'USA',
    city: 'Sebring',
    categories: ['WEC', 'IMSA', 'GT3'],
    officialLength: 6019,
    direction: 'CW',
    width: 15.0,
    elevationDataset: 'ned10m',
    source: {
      type: 'geojson',
      url: 'https://raw.githubusercontent.com/tobi/track-atlas/main/tracks/sebring/raw/seed-wec.geojson',
      label: 'tobi/track-atlas (OSM centerline seed-wec)',
    },
  },
  {
    id: 'fuji_speedway',
    name: 'Fuji Speedway',
    shortName: 'Fuji Speedway',
    country: 'Giappone',
    city: 'Oyama',
    categories: ['WEC', 'GT3', 'F1'],
    officialLength: 4563,
    direction: 'CW',
    width: 15.0,
    elevationDataset: 'mapzen',
    source: {
      type: 'geojson',
      url: 'https://raw.githubusercontent.com/tobi/track-atlas/main/tracks/fuji/raw/layers/gp.geojson',
      label: 'tobi/track-atlas (OSM Fuji Speedway)',
    },
  },
  {
    id: 'mugello',
    name: 'Autodromo Internazionale del Mugello',
    shortName: 'Mugello',
    country: 'Italia',
    city: 'Scarperia e San Piero',
    categories: ['GT3', 'F1', 'Endurance'],
    officialLength: 5245,
    direction: 'CW',
    width: 14.0,
    elevationDataset: 'eudem25m',
    source: {
      type: 'geojson',
      url: 'https://raw.githubusercontent.com/tobi/track-atlas/main/tracks/mugello/raw/layers/gp.geojson',
      label: 'tobi/track-atlas (OSM Mugello)',
    },
  },
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function signedAreaXZ(pts) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a[0] * b[2] - b[0] * a[2];
  }
  return area * 0.5;
}

function smoothCircularArray(values, passes = 4) {
  let cur = [...values];
  const n = cur.length;
  for (let p = 0; p < passes; p++) {
    const nxt = new Array(n);
    for (let i = 0; i < n; i++) {
      nxt[i] = 0.25 * cur[(i - 1 + n) % n] + 0.5 * cur[i] + 0.25 * cur[(i + 1) % n];
    }
    cur = nxt;
  }
  return cur;
}

function resampleClosedXYZ(rawPts, targetCount) {
  const nRaw = rawPts.length;
  const cumLen = [0];
  let totalLen = 0;
  for (let i = 0; i < nRaw; i++) {
    const a = rawPts[i];
    const b = rawPts[(i + 1) % nRaw];
    totalLen += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    cumLen.push(totalLen);
  }
  const out = [];
  let seg = 0;
  for (let k = 0; k < targetCount; k++) {
    const d = (k / targetCount) * totalLen;
    while (seg < nRaw - 1 && cumLen[seg + 1] < d) seg++;
    const d0 = cumLen[seg];
    const d1 = cumLen[seg + 1];
    const t = Math.max(0, Math.min(1, (d - d0) / Math.max(1e-9, d1 - d0)));
    const a = rawPts[seg];
    const b = rawPts[(seg + 1) % nRaw];
    out.push([
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ]);
  }
  return { points: out, rawPolyLen: totalLen };
}

function resampleClosedLonLat(rawLonLat, targetCount) {
  const [lon0, lat0] = rawLonLat[0];
  const cosLat = Math.cos((lat0 * Math.PI) / 180);
  const local = rawLonLat.map(([lon, lat]) => [
    (lon - lon0) * (Math.PI / 180) * WGS84_RADIUS * cosLat,
    0,
    -(lat - lat0) * (Math.PI / 180) * WGS84_RADIUS,
  ]);
  const nRaw = rawLonLat.length;
  const cumLen = [0];
  let totalLen = 0;
  for (let i = 0; i < nRaw; i++) {
    const a = local[i];
    const b = local[(i + 1) % nRaw];
    totalLen += Math.hypot(b[0] - a[0], b[2] - a[2]);
    cumLen.push(totalLen);
  }
  const outLonLat = [];
  const outXZ = [];
  let seg = 0;
  for (let k = 0; k < targetCount; k++) {
    const d = (k / targetCount) * totalLen;
    while (seg < nRaw - 1 && cumLen[seg + 1] < d) seg++;
    const d0 = cumLen[seg];
    const d1 = cumLen[seg + 1];
    const t = Math.max(0, Math.min(1, (d - d0) / Math.max(1e-9, d1 - d0)));
    const la = rawLonLat[seg];
    const lb = rawLonLat[(seg + 1) % nRaw];
    outLonLat.push([la[0] + (lb[0] - la[0]) * t, la[1] + (lb[1] - la[1]) * t]);
    const pa = local[seg];
    const pb = local[(seg + 1) % nRaw];
    outXZ.push([pa[0] + (pb[0] - pa[0]) * t, 0, pa[2] + (pb[2] - pa[2]) * t]);
  }
  return { lonLat: outLonLat, localPts: outXZ, rawPolyLen: totalLen };
}

function measurePolyLen(pts) {
  let len = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    len += Math.hypot(b[0] - a[0], b[2] - a[2]);
  }
  return len;
}

function measureGapClosed(pts) {
  const a = pts[0];
  const b = pts[pts.length - 1];
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function fairTrackXZ(rawPts, passes = 8) {
  const n = rawPts.length;
  let pts = rawPts.map((p) => [...p]);
  for (let pass = 0; pass < passes; pass++) {
    const next = pts.map((pt) => [...pt]);
    for (let i = 0; i < n; i++) {
      const prev2 = pts[(i - 2 + n) % n];
      const a = pts[(i - 1 + n) % n];
      const b = pts[i];
      const c = pts[(i + 1) % n];
      const next2 = pts[(i + 2) % n];

      const angPrev = Math.atan2(
        (a[0] - prev2[0]) * (b[2] - a[2]) - (a[2] - prev2[2]) * (b[0] - a[0]),
        (a[0] - prev2[0]) * (b[0] - a[0]) + (a[2] - prev2[2]) * (b[2] - a[2])
      );
      const angCurr = Math.atan2(
        (b[0] - a[0]) * (c[2] - b[2]) - (b[2] - a[2]) * (c[0] - b[0]),
        (b[0] - a[0]) * (c[0] - b[0]) + (b[2] - a[2]) * (c[2] - b[2])
      );
      const angNext = Math.atan2(
        (c[0] - b[0]) * (next2[2] - c[2]) - (c[2] - b[2]) * (next2[0] - c[0]),
        (c[0] - b[0]) * (next2[0] - c[0]) + (c[2] - b[2]) * (next2[2] - c[2])
      );
      const isZigZag = angCurr * angPrev < 0 || angCurr * angNext < 0;
      const isGentle = Math.abs(angCurr) < 0.16;
      const w = isZigZag ? 0.50 : isGentle ? 0.30 : 0.12;
      next[i][0] = b[0] * (1 - w) + 0.5 * (a[0] + c[0]) * w;
      next[i][2] = b[2] * (1 - w) + 0.5 * (a[2] + c[2]) * w;
    }
    pts = next;
  }
  const [x0, , z0] = pts[0];
  return pts.map(([x, y, z]) => [x - x0, y, z - z0]);
}

async function fetchElevations(lonLatList, preferredDataset = null) {
  const out = [];
  const datasetLabels = {
    ned10m: 'opentopodata-ned10m (USGS bare-earth 10m)',
    eudem25m: 'opentopodata-eudem25m (EU-DEM 25m)',
    srtm30m: 'opentopodata-srtm30m',
    mapzen: 'opentopodata-mapzen',
  };

  if (preferredDataset && datasetLabels[preferredDataset]) {
    for (let j = 0; j < lonLatList.length; j += 100) {
      const sub = lonLatList.slice(j, j + 100);
      const param = sub.map(([lon, lat]) => `${lat.toFixed(6)},${lon.toFixed(6)}`).join('|');
      let ok = false;
      for (let attempt = 0; attempt < 3 && !ok; attempt++) {
        try {
          const res = await fetch(
            `https://api.opentopodata.org/v1/${preferredDataset}?locations=${param}`,
            { headers: { 'User-Agent': 'GiocoF1-TrackBuilder/1.0' } }
          );
          if (!res.ok) {
            await sleep(1200 * (attempt + 1));
            continue;
          }
          const json = await res.json();
          if (Array.isArray(json?.results) && json.results.length === sub.length) {
            out.push(...json.results.map((r) => Number(r.elevation ?? 0)));
            ok = true;
          }
        } catch {
          await sleep(1200 * (attempt + 1));
        }
      }
      if (!ok) {
        throw new Error(`OpenTopoData ${preferredDataset} failed at offset ${j}`);
      }
      await sleep(1100);
    }
    return { elevations: out, sourceUsed: datasetLabels[preferredDataset] };
  }

  const batchSize = 500;
  let sourceUsed = 'open-elevation';

  for (let i = 0; i < lonLatList.length; i += batchSize) {
    const chunk = lonLatList.slice(i, i + batchSize);
    const locations = chunk.map(([lon, lat]) => ({
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lon.toFixed(6)),
    }));
    let ok = false;

    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      try {
        const res = await fetch('https://api.open-elevation.com/api/v1/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': 'GiocoF1-TrackBuilder/1.0' },
          body: JSON.stringify({ locations }),
        });
        if (!res.ok) {
          await sleep(800 * (attempt + 1));
          continue;
        }
        const json = await res.json();
        if (Array.isArray(json?.results) && json.results.length === locations.length) {
          out.push(...json.results.map((r) => Number(r.elevation ?? 0)));
          ok = true;
        }
      } catch {
        await sleep(800 * (attempt + 1));
      }
    }

    if (!ok) {
      sourceUsed = 'opentopodata-srtm30m';
      for (let j = 0; j < locations.length; j += 100) {
        const sub = locations.slice(j, j + 100);
        const param = sub.map((p) => `${p.latitude},${p.longitude}`).join('|');
        const res = await fetch(`https://api.opentopodata.org/v1/srtm30m?locations=${param}`);
        if (!res.ok) throw new Error(`OpenTopoData HTTP ${res.status}`);
        const json = await res.json();
        out.push(...(json.results || []).map((r) => Number(r.elevation ?? 0)));
        await sleep(1100);
      }
      ok = true;
    }

    if (!ok) throw new Error('Elevation fetch failed');
    await sleep(250);
  }
  return { elevations: out, sourceUsed };
}

async function loadGeoJsonCoords(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'GiocoF1-TrackBuilder/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  const geo = await res.json();
  let chosen = null;
  if (geo?.type === 'Feature' && geo?.geometry?.type === 'LineString') {
    chosen = geo;
  } else if (geo?.type === 'LineString' && Array.isArray(geo?.coordinates)) {
    chosen = { geometry: geo };
  } else {
    // Prefer role === 'outline' or longest LineString
    const features = (geo.features || []).filter((f) => f?.geometry?.type === 'LineString');
    chosen =
      features.find((f) => f?.properties?.role === 'outline') ||
      features.sort((a, b) => b.geometry.coordinates.length - a.geometry.coordinates.length)[0];
  }
  if (!chosen) throw new Error(`No LineString found in ${url}`);
  let coords = chosen.geometry.coordinates.map((c) => [Number(c[0]), Number(c[1])]);
  // Strip duplicate closing vertex if present
  if (coords.length > 2) {
    const first = coords[0];
    const last = coords[coords.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-6) {
      coords = coords.slice(0, -1);
    }
  }
  return coords;
}

async function loadOsmRelationCoords(relationId) {
  const q = `[out:json][timeout:60];relation(${relationId});out body;>;out skel qt;`;
  const endpoints = [
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass-api.de/api/interpreter',
  ];
  let json = null;
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'GiocoF1-TrackBuilder/1.0',
        },
        body: 'data=' + encodeURIComponent(q),
      });
      if (res.ok) {
        json = await res.json();
        break;
      }
    } catch {
      // try next mirror
    }
  }
  if (!json) throw new Error(`Failed Overpass query for relation ${relationId}`);

  const ways = json.elements.filter((e) => e.type === 'way');
  const nodes = new Map(json.elements.filter((e) => e.type === 'node').map((n) => [n.id, [n.lon, n.lat]]));
  const rel = json.elements.find((e) => e.type === 'relation');
  const wayMap = new Map(ways.map((w) => [w.id, w.nodes]));

  let chain = [];
  for (const m of rel.members) {
    if (m.type !== 'way') continue;
    const wnodes = wayMap.get(m.ref);
    if (!wnodes || wnodes.length < 2) continue;
    if (chain.length === 0) {
      chain = [...wnodes];
    } else {
      const last = chain[chain.length - 1];
      const first = chain[0];
      if (wnodes[0] === last) chain.push(...wnodes.slice(1));
      else if (wnodes[wnodes.length - 1] === last) chain.push(...[...wnodes].reverse().slice(1));
      else if (wnodes[wnodes.length - 1] === first) chain = [...wnodes.slice(0, -1), ...chain];
      else if (wnodes[0] === first) chain = [...[...wnodes].reverse().slice(0, -1), ...chain];
      else throw new Error(`Disconnected way ${m.ref} in OSM relation ${relationId}`);
    }
  }
  if (chain[0] === chain[chain.length - 1]) chain.pop();
  return chain.map((id) => nodes.get(id)).filter(Boolean);
}

async function loadBathurst3DBounds(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'GiocoF1-TrackBuilder/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  const text = await res.text();
  const lines = text.trim().split(/\r?\n/).slice(1);
  // Source columns: right_bound_x,right_bound_y,right_bound_z,left_bound_x,left_bound_y,left_bound_z (Z-up meters)
  const rawPts = [];
  const bankingDeg = [];
  for (const line of lines) {
    const [rx, ry, rz, lx, ly, lz] = line.split(',').map(Number);
    if ([rx, ry, rz, lx, ly, lz].some(Number.isNaN)) continue;
    const cx = 0.5 * (rx + lx);
    const cy = 0.5 * (ry + ly);
    const cz = 0.5 * (rz + lz);
    const dx = rx - lx;
    const dy = ry - ly;
    const dz = rz - lz;
    const widthHoriz = Math.hypot(dx, dy);
    bankingDeg.push((Math.atan2(dz, Math.max(1e-3, widthHoriz)) * 180) / Math.PI);
    // Convert Z-up (x, y, z) -> Three.js Y-up right-handed (x, z, -y)
    rawPts.push([cx, cz, -cy]);
  }
  // Origin shift to [0, 0, 0]
  const [x0, y0, z0] = rawPts[0];
  const shifted = rawPts.map(([x, y, z]) => [x - x0, y - y0, z - z0]);
  return { rawPts: shifted, rawBankingMaxDeg: Math.max(...bankingDeg.map(Math.abs)) };
}

function orientRing(pts, desiredDirection, extraArray = null) {
  const area = signedAreaXZ(pts);
  const actualDir = area >= 0 ? 'CW' : 'CCW';
  if (actualDir !== desiredDirection) {
    const revPts = [pts[0], ...pts.slice(1).reverse()];
    const revExtra = extraArray ? [extraArray[0], ...extraArray.slice(1).reverse()] : null;
    return { pts: revPts, extra: revExtra, flipped: true, signedArea: signedAreaXZ(revPts) };
  }
  return { pts, extra: extraArray, flipped: false, signedArea: area };
}

function buildStats(pts, elevAbs = null) {
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, y, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const area = signedAreaXZ(pts);
  return {
    pointCount: pts.length,
    direction: area >= 0 ? 'CW' : 'CCW',
    widthX_m: Number((maxX - minX).toFixed(1)),
    depthZ_m: Number((maxZ - minZ).toFixed(1)),
    minY_m: Number(minY.toFixed(2)),
    maxY_m: Number(maxY.toFixed(2)),
    elevationDelta_m: Number((maxY - minY).toFixed(2)),
    absElevationRange_m: elevAbs
      ? {
          min: Number(Math.min(...elevAbs).toFixed(1)),
          max: Number(Math.max(...elevAbs).toFixed(1)),
          start: Number(elevAbs[0].toFixed(1)),
        }
      : null,
    closingGap_m: Number(measureGapClosed(pts).toFixed(2)),
  };
}

async function processTrack(spec) {
  console.log(`\n→ Processing ${spec.shortName} (${spec.officialLength} m)...`);

  if (spec.source.type === 'existing_game_module') {
    const pts = AUSTRIA_TRACK_DATA.controlPoints;
    const surf = createTrackSurface(
      { id: spec.id, name: spec.name, trackWidth: spec.width, controlPoints: pts },
      Math.max(1200, pts.length * 4)
    );
    const stats = buildStats(pts);
    return {
      ...spec,
      startTransform: AUSTRIA_TRACK_DATA.startTransform,
      elevationSource: 'existing-game-dem',
      stats: { ...stats, splineLength_m: Number(surf.totalLength.toFixed(1)) },
      controlPoints: pts,
      gpsPoints: null,
    };
  }

  if (spec.source.type === 'csv_bounds_3d') {
    const { rawPts, rawBankingMaxDeg } = await loadBathurst3DBounds(spec.source.url);
    const rawLen = measurePolyLen(rawPts);
    const spacing = spec.spacingMeters ?? 14;
    const nTarget = Math.max(250, Math.round(rawLen / spacing));
    let { points } = resampleClosedXYZ(rawPts, nTarget);
    const oriented = orientRing(points, spec.direction);
    points = fairTrackXZ(oriented.pts, 8);
    // Keep start Y anchored to 0
    const y0 = points[0][1];
    points = points.map(([x, y, z], i) => (i === 0 ? [0, 0, 0] : [x, y - y0, z]));

    const rawSurf = createTrackSurface(
      { id: spec.id, name: spec.name, trackWidth: spec.width, controlPoints: points },
      Math.max(1600, points.length * 4)
    );
    const scale = spec.officialLength / rawSurf.totalLength;
    points = points.map(([x, y, z], i) =>
      i === 0
        ? [0, 0, 0]
        : [Number((x * scale).toFixed(2)), Number((y * scale).toFixed(2)), Number((z * scale).toFixed(2))]
    );
    const finalSurf = createTrackSurface(
      { id: spec.id, name: spec.name, trackWidth: spec.width, controlPoints: points },
      Math.max(1600, points.length * 4)
    );
    const s0 = finalSurf.samples[0];
    const startHeading = Number(Math.atan2(s0.tx, s0.tz).toFixed(5));
    const stats = buildStats(points);
    return {
      ...spec,
      startTransform: { x: 0, y: 0, z: 0, heading: startHeading },
      elevationSource: `laser-3d-bounds (maxBanking=${rawBankingMaxDeg.toFixed(1)}°)`,
      stats: {
        ...stats,
        rawLength_m: Number(rawLen.toFixed(1)),
        scaleFactor: Number(scale.toFixed(5)),
        splineLength_m: Number(finalSurf.totalLength.toFixed(1)),
        flippedWinding: oriented.flipped,
      },
      controlPoints: points,
      gpsPoints: null,
    };
  }

  // GeoJSON or OSM relation
  let rawLonLat =
    spec.source.type === 'geojson'
      ? await loadGeoJsonCoords(spec.source.url)
      : await loadOsmRelationCoords(spec.source.relationId);

  const [lon0, lat0] = rawLonLat[0];
  const cos0 = Math.cos((lat0 * Math.PI) / 180);
  const approxXZ = rawLonLat.map(([lon, lat]) => [
    (lon - lon0) * (Math.PI / 180) * WGS84_RADIUS * cos0,
    0,
    -(lat - lat0) * (Math.PI / 180) * WGS84_RADIUS,
  ]);
  const rawLen = measurePolyLen(approxXZ);
  const spacing = spec.spacingMeters ?? 16;
  const nTarget = Math.max(220, Math.round(rawLen / spacing));

  let { lonLat, localPts } = resampleClosedLonLat(rawLonLat, nTarget);
  const oriented = orientRing(localPts, spec.direction, lonLat);
  const shiftLon0 = oriented.extra[0][0];
  const shiftLat0 = oriented.extra[0][1];
  const shiftCos0 = Math.cos((shiftLat0 * Math.PI) / 180);
  localPts = fairTrackXZ(oriented.pts, 8);
  // Align lonLat to the faired XZ coordinates so DEM elevation queries match exact road positions
  lonLat = localPts.map(([x, , z]) => [
    shiftLon0 + x / ((Math.PI / 180) * WGS84_RADIUS * shiftCos0),
    shiftLat0 - z / ((Math.PI / 180) * WGS84_RADIUS),
  ]);

  // Fetch real DEM elevation
  const { elevations: rawElev, sourceUsed } = await fetchElevations(lonLat, spec.elevationDataset || null);
  const smoothElev = smoothCircularArray(rawElev, 4);
  const elev0 = smoothElev[0];

  // Calibrate XY scale to official FIA/ACO length (keep real Y meters unstretched)
  const rawSurf = createTrackSurface(
    { id: spec.id, name: spec.name, trackWidth: spec.width, controlPoints: localPts },
    Math.max(1600, localPts.length * 4)
  );
  const scale = spec.officialLength / rawSurf.totalLength;

  const finalPts = localPts.map(([x, _y, z], i) =>
    i === 0
      ? [0, 0, 0]
      : [
          Number((x * scale).toFixed(2)),
          Number((smoothElev[i] - elev0).toFixed(2)),
          Number((z * scale).toFixed(2)),
        ]
  );

  const finalSurf = createTrackSurface(
    { id: spec.id, name: spec.name, trackWidth: spec.width, controlPoints: finalPts },
    Math.max(1600, finalPts.length * 4)
  );
  const s0 = finalSurf.samples[0];
  const startHeading = Number(Math.atan2(s0.tx, s0.tz).toFixed(5));
  const gpsPoints = lonLat.map(([lon, lat], i) => [
    Number(lon.toFixed(6)),
    Number(lat.toFixed(6)),
    Number(smoothElev[i].toFixed(2)),
  ]);
  const stats = buildStats(finalPts, smoothElev);

  return {
    ...spec,
    startTransform: { x: 0, y: 0, z: 0, heading: startHeading },
    elevationSource: sourceUsed,
    stats: {
      ...stats,
      rawLength_m: Number(rawLen.toFixed(1)),
      scaleFactor: Number(scale.toFixed(5)),
      splineLength_m: Number(finalSurf.totalLength.toFixed(1)),
      flippedWinding: oriented.flipped,
    },
    controlPoints: finalPts,
    gpsPoints,
  };
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const index = [];

  for (const spec of TRACK_SPECS) {
    try {
      const data = await processTrack(spec);
      const outFile = path.join(OUT_DIR, `${spec.id}.json`);
      await fs.writeFile(outFile, JSON.stringify(data, null, 2), 'utf8');
      console.log(
        `  ✓ ${data.shortName}: ${data.stats.pointCount} pts | ${data.stats.direction} | len=${data.stats.splineLength_m}m (off ${data.officialLength}m) | ΔY=${data.stats.elevationDelta_m}m [${data.stats.minY_m}..${data.stats.maxY_m}] | elev=${data.elevationSource} | flipped=${Boolean(data.stats.flippedWinding)}`
      );
      index.push({
        id: data.id,
        name: data.name,
        shortName: data.shortName,
        country: data.country,
        city: data.city,
        categories: data.categories,
        officialLength_m: data.officialLength,
        width_m: data.width,
        file: `data/track_coordinates/${data.id}.json`,
        source: data.source.label,
        elevationSource: data.elevationSource,
        startTransform: data.startTransform,
        stats: data.stats,
      });
    } catch (err) {
      console.error(`  ✗ ${spec.shortName} FAILED:`, err.message);
    }
  }

  await fs.writeFile(
    path.join(OUT_DIR, 'index.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), axes: '+X=East, +Y=Up, -Z=North, origin=Start/Finish', tracks: index }, null, 2),
    'utf8'
  );
  console.log(`\nDone! Wrote ${index.length}/${TRACK_SPECS.length} tracks to ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

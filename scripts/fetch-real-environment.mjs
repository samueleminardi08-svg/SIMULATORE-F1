#!/usr/bin/env node
/**
 * Estrae offline da OpenStreetMap (Overpass API) + SRTM DEM cache le informazioni reali 1:1 per tutte le 24 piste F1 2026:
 * - Griglia altimetrica DEM allineata 1:1 alla spline del circuito (`heightGrid`)
 * - Tribune reali (`building=grandstand`, `leisure=bleachers`, `building=stadium`)
 * - Edifici reali (`building=*`) con altezze e stile architettonico regionale
 * - Specchi d'acqua, porti e coste (`natural=water`, `leisure=marina`) + ormeggi yacht
 * - Alberi, filari e boschi (`natural=tree`, `tree_row`, `landuse=forest`, `natural=wood`, `leisure=park`)
 * Validando 0 collisioni con pista, cordoli, barriere e pit lane.
 *
 * Uso: node scripts/fetch-real-environment.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CALENDAR_2026_TRACKS } from '../src/tracks/calendar2026/index.js';
import { getTrackBiomeConfig } from '../src/tracks/TrackBiomes.js';
import {
  getTrackSceneryProfile,
  isFractionInRanges,
  isOpenCorridorAt,
  resolveTrackSideSign,
} from '../src/tracks/TrackSceneryProfiles.js';
import { createTrackSurface, queryTrackSurface } from '../src/tracks/TrackSurface.js';
import { isInsidePitFootprint } from '../src/tracks/PitLaneGeometry.js';

const USE_CACHE_ONLY = process.argv.includes('--cache-only');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'assets', 'environment');
const CACHE_GEO_DIR = path.join(ROOT_DIR, 'scripts', '.cache', 'geojson');
const CACHE_OSM_DIR = path.join(ROOT_DIR, 'scripts', '.cache', 'osm');
const CACHE_OSM_V4_DIR = path.join(ROOT_DIR, 'scripts', '.cache', 'osm_v4');
const CACHE_ELEV_DIR = path.join(ROOT_DIR, 'scripts', '.cache', 'elevation');

const BACINGER_BASE = 'https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const WGS84_RADIUS = 6378137;
const BAY_SPAN_M = 16.0;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let h = 2166136261;
  const s = String(str || 'f1_2026');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonCached(url, cachePath, options = {}) {
  try {
    const raw = await fs.readFile(cachePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    // cache miss
  }

  const res = await fetch(url, options);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const data = await res.json();
  await fs.mkdir(path.dirname(cachePath), { recursive: true });
  await fs.writeFile(cachePath, JSON.stringify(data), 'utf8');
  return data;
}

async function queryOverpassV4Cached(trackId, bboxStr) {
  const v4CachePath = path.join(CACHE_OSM_V4_DIR, `${trackId}.json`);
  try {
    const raw = await fs.readFile(v4CachePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.elements)) return parsed;
  } catch {
    // cache miss
  }

  const ql = `[out:json][timeout:35];
(
  way["building"="grandstand"](${bboxStr});
  way["leisure"="bleachers"](${bboxStr});
  way["building"="stadium"](${bboxStr});
  relation["building"="grandstand"](${bboxStr});
  way["building"](${bboxStr});
  way["natural"="water"](${bboxStr});
  relation["natural"="water"](${bboxStr});
  way["leisure"="marina"](${bboxStr});
  way["waterway"="riverbank"](${bboxStr});
  node["natural"="tree"](${bboxStr});
  way["natural"="tree_row"](${bboxStr});
  way["landuse"="forest"](${bboxStr});
  way["natural"="wood"](${bboxStr});
  way["leisure"="park"](${bboxStr});
  relation["landuse"="forest"](${bboxStr});
  relation["natural"="wood"](${bboxStr});
);
out geom;`;

  if (!USE_CACHE_ONLY) {
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 14000);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            'User-Agent': 'GiocoF1-2026-TrackEnv/2.0',
          },
          body: `data=${encodeURIComponent(ql)}`,
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) continue;
        const text = await res.text();
        if (!text.trim().startsWith('{')) continue;
        const data = JSON.parse(text);
        if (data?.error || !Array.isArray(data?.elements)) continue;
        await fs.mkdir(path.dirname(v4CachePath), { recursive: true });
        await fs.writeFile(v4CachePath, JSON.stringify(data), 'utf8');
        return data;
      } catch {
        // try next endpoint
      }
    }
  }

  // Fallback alla cache OSM v3 esistente su disco se Overpass è temporaneamente irraggiungibile
  const legacyPath = path.join(CACHE_OSM_DIR, `${trackId}.json`);
  try {
    const raw = await fs.readFile(legacyPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { elements: [] };
  }
}

function isSafePoint(trackSurface, x, z, clearanceFromBarrier = 4.0, pitMargin = 16.0) {
  const check = queryTrackSurface(trackSurface, x, z);
  if (check.surface !== 'grass' || check.inPitLane) return null;
  if (isInsidePitFootprint(trackSurface.pitLane, x, z, pitMargin)) return null;
  const safeBar = check.barrierHalfWidth ?? trackSurface.barrierHalfWidth;
  if (check.absOffset < safeBar + clearanceFromBarrier) return null;
  return check;
}

function isSafeBox(trackSurface, cx, cz, halfW, halfD, yaw, clearanceFromBarrier = 2.0, pitMargin = 16.0) {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const rx = fz;
  const rz = -fx;
  const checks = [
    [0, 0],
    [-halfW, -halfD],
    [halfW, -halfD],
    [-halfW, halfD],
    [halfW, halfD],
    [0, -halfD],
    [0, halfD],
    [-halfW, 0],
    [halfW, 0],
  ];
  for (const [lx, lz] of checks) {
    const px = cx + rx * lx + fx * lz;
    const pz = cz + rz * lx + fz * lz;
    if (!isSafePoint(trackSurface, px, pz, clearanceFromBarrier, pitMargin)) return false;
  }
  return true;
}

function pointInPolygon(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function extractPolyPoints(el, project) {
  if (el.type === 'way' && Array.isArray(el.geometry) && el.geometry.length >= 3) {
    return el.geometry.map((pt) => project(pt.lon, pt.lat));
  }
  if (el.type === 'relation' && Array.isArray(el.members)) {
    const outer = el.members.find((m) => m.role === 'outer' && Array.isArray(m.geometry) && m.geometry.length >= 3);
    if (outer) {
      return outer.geometry.map((pt) => project(pt.lon, pt.lat));
    }
  }
  return null;
}

function computeOrientedBox(pts, nearestTrackPt, maxSpan = 240, maxDepth = 36) {
  let cx = 0;
  let cz = 0;
  for (const p of pts) {
    cx += p.x;
    cz += p.z;
  }
  cx /= pts.length;
  cz /= pts.length;

  let bestLenSq = 0;
  let ux = 1;
  let uz = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz;
    if (l2 > bestLenSq) {
      bestLenSq = l2;
      const len = Math.sqrt(l2);
      ux = dx / len;
      uz = dz / len;
    }
  }

  let nx = -uz;
  let nz = ux;
  const toTrackX = nearestTrackPt.x - cx;
  const toTrackZ = nearestTrackPt.z - cz;
  if (nx * toTrackX + nz * toTrackZ < 0) {
    nx = -nx;
    nz = -nz;
  }
  ux = nz;
  uz = -nx;

  let minU = Infinity;
  let maxU = -Infinity;
  let minN = Infinity;
  let maxN = -Infinity;
  for (const p of pts) {
    const dx = p.x - cx;
    const dz = p.z - cz;
    const pu = dx * ux + dz * uz;
    const pn = dx * nx + dz * nz;
    if (pu < minU) minU = pu;
    if (pu > maxU) maxU = pu;
    if (pn < minN) minN = pn;
    if (pn > maxN) maxN = pn;
  }

  const centerShiftU = 0.5 * (minU + maxU);
  const centerShiftN = 0.5 * (minN + maxN);
  cx += ux * centerShiftU + nx * centerShiftN;
  cz += uz * centerShiftU + nz * centerShiftN;

  const spanLen = Math.max(8, Math.min(maxSpan, maxU - minU));
  const depth = Math.max(6, Math.min(maxDepth, maxN - minN));
  const yaw = Math.atan2(nx, nz);

  return { cx, cz, spanLen, depth, yaw, nx, nz };
}

function isInsideAnyBox(x, z, boxes, pad = 3.5) {
  for (const b of boxes) {
    const dx = x - b.x;
    const dz = z - b.z;
    const fx = Math.sin(b.yaw);
    const fz = Math.cos(b.yaw);
    const rx = fz;
    const rz = -fx;
    const lx = dx * rx + dz * rz;
    const lz = dx * fx + dz * fz;
    if (Math.abs(lx) <= (b.halfW ?? b.w * 0.5) + pad && Math.abs(lz) <= (b.halfD ?? b.d * 0.5) + pad) {
      return true;
    }
  }
  return false;
}

function sampleDemRaw(grid, x, z) {
  const dn = grid.size;
  const u = Math.max(0, Math.min(1, (x - grid.minX) / Math.max(1e-3, grid.maxX - grid.minX))) * (dn - 1);
  const v = Math.max(0, Math.min(1, (z - grid.minZ) / Math.max(1e-3, grid.maxZ - grid.minZ))) * (dn - 1);
  const c0 = Math.min(dn - 2, Math.floor(u));
  const r0 = Math.min(dn - 2, Math.floor(v));
  const fx = u - c0;
  const fz = v - r0;
  const vals = grid.valuesDm;
  const h00 = vals[r0 * dn + c0] * 0.1;
  const h10 = vals[r0 * dn + c0 + 1] * 0.1;
  const h01 = vals[(r0 + 1) * dn + c0] * 0.1;
  const h11 = vals[(r0 + 1) * dn + c0 + 1] * 0.1;
  return (h00 + (h10 - h00) * fx) * (1 - fz) + (h01 + (h11 - h01) * fx) * fz;
}

async function buildAlignedDemGrid(track, trackSurface) {
  const elevPath = path.join(CACHE_ELEV_DIR, `${track.id}.json`);
  try {
    const raw = JSON.parse(await fs.readFile(elevPath, 'utf8'));
    if (!raw?.grid?.valuesDm || !raw.grid.size) return null;
    const g = raw.grid;
    const samples = trackSurface.samples;
    const diffs = [];
    for (let i = 0; i < samples.length; i += 8) {
      const s = samples[i];
      diffs.push((s.y ?? 0) - sampleDemRaw(g, s.x, s.z));
    }
    diffs.sort((a, b) => a - b);
    const medianDeltaY = diffs[Math.floor(diffs.length / 2)] || 0;
    const deltaDm = Math.round(medianDeltaY * 10);

    const trackSpanY = trackSurface.bounds.maxY - trackSurface.bounds.minY;
    const isFlatUrban = Boolean(track.isStreet && trackSpanY < 12.0);
    const dn = g.size;
    const alignedValuesDm = g.valuesDm.map((v) => v + deltaDm);

    // Sui circuiti cittadini piatti (es. Singapore/Madrid/Las Vegas), attenua i picchi radar SRTM dai tetti
    if (isFlatUrban) {
      const baselineDm = Math.round(((trackSurface.bounds.minY + trackSurface.bounds.maxY) * 0.5) * 10);
      for (let i = 0; i < alignedValuesDm.length; i++) {
        const clamped = Math.max(baselineDm - 35, Math.min(baselineDm + 55, alignedValuesDm[i]));
        alignedValuesDm[i] = Math.round(baselineDm * 0.55 + clamped * 0.45);
      }
    }

    return {
      size: dn,
      minX: g.minX,
      maxX: g.maxX,
      minZ: g.minZ,
      maxZ: g.maxZ,
      valuesDm: alignedValuesDm,
    };
  } catch {
    return null;
  }
}

function getArchitectureStyle(track, biome) {
  if (track.id === 'monaco_2026') return 'riviera';
  if (track.id === 'las_vegas_2026') return 'vegas_resort';
  if (track.id === 'spa_2026' || track.id === 'red_bull_ring_2026') return 'alpine';
  if (track.id === 'monza_2026' || track.id === 'barcelona_2026' || track.id === 'hungaroring_2026' || track.id === 'silverstone_2026') return 'historic_euro';
  if (track.id === 'baku_2026') return 'baku_mix';
  if (biome?.biomeId === 'urban_street' || track.id === 'miami_2026' || track.id === 'albert_park_2026' || track.id === 'montreal_2026' || track.id === 'yas_marina_2026' || track.id === 'jeddah_2026') {
    return 'modern_glass';
  }
  return 'historic_euro';
}

function buildCuratedWaterPolygons(track, trackSurface) {
  const b = trackSurface.bounds;
  const cx = (b.minX + b.maxX) * 0.5;
  const cz = (b.minZ + b.maxZ) * 0.5;

  if (track.id === 'monaco_2026') {
    // Port Hercule & Mar Mediterraneo: segue fedelmente la banchina a est di Swimming Pool / Rascasse
    // e a sud di Tabac / Nouvelle Chicane / Tunnel (mai sotto l'asfalto)
    return {
      seaLevelY: -41.9,
      colorHex: 0x0e5a7a,
      polygons: [
        {
          kind: 'harbor',
          y: -41.9,
          points: [
            [-392, 318], [-155, 290], [25, 228], [175, 142], [264, 28],
            [295, -135], [880, -135], [880, 920], [-360, 920], [-286, 785],
            [-365, 675], [-382, 560], [-395, 465],
          ],
        },
      ],
      yachtBerths: [
        { x: -345, z: 335, yaw: 0.45 },
        { x: -305, z: 342, yaw: 0.45 },
        { x: -265, z: 348, yaw: 0.45 },
        { x: -225, z: 352, yaw: 0.45 },
        { x: -185, z: 348, yaw: 0.45 },
        { x: -115, z: 318, yaw: 0.72 },
        { x: -75, z: 300, yaw: 0.72 },
        { x: 95, z: 228, yaw: -0.42 },
        { x: 138, z: 205, yaw: -0.42 },
        { x: 178, z: 175, yaw: -0.55 },
        { x: -275, z: 425, yaw: 1.55 },
        { x: -275, z: 468, yaw: 1.55 },
        { x: -215, z: 432, yaw: 1.55 },
        { x: -215, z: 475, yaw: 1.55 },
      ],
    };
  }

  if (track.id === 'yas_marina_2026') {
    return {
      seaLevelY: -1.6,
      colorHex: 0x0d6b82,
      polygons: [
        {
          kind: 'marina',
          y: -1.6,
          points: [
            [cx - 320, b.maxZ + 65], [cx + 420, b.maxZ + 65],
            [cx + 420, b.maxZ + 620], [cx - 320, b.maxZ + 620],
          ],
        },
      ],
      yachtBerths: [
        { x: cx - 120, z: b.maxZ + 120, yaw: 0.0 },
        { x: cx - 70, z: b.maxZ + 125, yaw: 0.0 },
        { x: cx - 20, z: b.maxZ + 120, yaw: 0.0 },
        { x: cx + 30, z: b.maxZ + 125, yaw: 0.0 },
        { x: cx + 80, z: b.maxZ + 120, yaw: 0.0 },
        { x: cx + 130, z: b.maxZ + 125, yaw: 0.0 },
      ],
    };
  }

  if (track.id === 'singapore_2026') {
    return {
      seaLevelY: -1.8,
      colorHex: 0x0a2e45,
      polygons: [
        {
          kind: 'bay',
          y: -1.8,
          points: [
            [b.minX - 650, b.maxZ + 70], [b.maxX + 650, b.maxZ + 70],
            [b.maxX + 650, b.maxZ + 820], [b.minX - 650, b.maxZ + 820],
          ],
        },
      ],
      yachtBerths: [],
    };
  }

  if (track.id === 'jeddah_2026') {
    return {
      seaLevelY: -1.8,
      colorHex: 0x0b4c6b,
      polygons: [
        {
          kind: 'sea',
          y: -1.8,
          points: [
            [b.minX - 780, b.minZ - 600], [b.minX - 75, b.minZ - 600],
            [b.minX - 75, b.maxZ + 600], [b.minX - 780, b.maxZ + 600],
          ],
        },
      ],
      yachtBerths: [
        { x: b.minX - 135, z: cz - 120, yaw: 1.57 },
        { x: b.minX - 135, z: cz - 40, yaw: 1.57 },
        { x: b.minX - 135, z: cz + 40, yaw: 1.57 },
      ],
    };
  }

  if (track.id === 'baku_2026') {
    return {
      seaLevelY: -1.9,
      colorHex: 0x0d3d56,
      polygons: [
        {
          kind: 'sea',
          y: -1.9,
          points: [
            [b.minX - 600, b.maxZ + 80], [b.maxX + 600, b.maxZ + 80],
            [b.maxX + 600, b.maxZ + 800], [b.minX - 600, b.maxZ + 800],
          ],
        },
      ],
      yachtBerths: [],
    };
  }

  if (track.id === 'zandvoort_2026') {
    return {
      seaLevelY: -2.2,
      colorHex: 0x1c536e,
      polygons: [
        {
          kind: 'sea',
          y: -2.2,
          points: [
            [b.minX - 900, b.minZ - 700], [b.minX - 150, b.minZ - 700],
            [b.minX - 150, b.maxZ + 700], [b.minX - 900, b.maxZ + 700],
          ],
        },
      ],
      yachtBerths: [],
    };
  }

  if (track.id === 'albert_park_2026' || track.id === 'montreal_2026' || track.id === 'miami_2026') {
    return {
      seaLevelY: -1.4,
      colorHex: track.id === 'miami_2026' ? 0x0e7490 : 0x155263,
      polygons: [],
      yachtBerths: [],
    };
  }

  return { seaLevelY: null, colorHex: 0x0f4c6c, polygons: [], yachtBerths: [] };
}

async function processTrack(track) {
  const geoUrl = `${BACINGER_BASE}/${track.geoId}.geojson`;
  const geoCache = path.join(CACHE_GEO_DIR, `${track.geoId}.geojson`);
  const geoJson = await fetchJsonCached(geoUrl, geoCache);
  const coords = geoJson.features?.[0]?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 10) {
    throw new Error(`GeoJSON non valido per ${track.id}`);
  }

  const ring = coords.slice(0, -1);
  const [lon0, lat0] = ring[0];
  const cosLat = Math.cos((lat0 * Math.PI) / 180);

  let rawPolyLen = 0;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  const rawPts = ring.map(([lon, lat]) => {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    return {
      x: (lon - lon0) * (Math.PI / 180) * WGS84_RADIUS * cosLat,
      z: -(lat - lat0) * (Math.PI / 180) * WGS84_RADIUS,
    };
  });
  for (let i = 0; i < rawPts.length; i++) {
    const a = rawPts[i];
    const b = rawPts[(i + 1) % rawPts.length];
    rawPolyLen += Math.hypot(b.x - a.x, b.z - a.z);
  }

  const trackSurface = createTrackSurface(track, 1600);
  const scale = trackSurface.totalLength / Math.max(1, rawPolyLen);
  const project = (lon, lat) => ({
    x: (lon - lon0) * (Math.PI / 180) * WGS84_RADIUS * cosLat * scale,
    z: -(lat - lat0) * (Math.PI / 180) * WGS84_RADIUS * scale,
  });

  const padLat = 360 / 111320;
  const padLon = 360 / (111320 * Math.max(0.2, cosLat));
  const bboxStr = `${(minLat - padLat).toFixed(6)},${(minLon - padLon).toFixed(6)},${(maxLat + padLat).toFixed(6)},${(maxLon + padLon).toFixed(6)}`;

  const osm = await queryOverpassV4Cached(track.id, bboxStr);
  const elements = Array.isArray(osm?.elements) ? osm.elements : [];

  const biome = getTrackBiomeConfig(track);
  const sceneryProfile = getTrackSceneryProfile(track);
  const vegProfile = biome?.vegetationProfile || 'park';
  const archStyle = sceneryProfile.architectureStyle || getArchitectureStyle(track, biome);
  const bldPolicy = sceneryProfile.buildingPolicy;
  const vegPolicy = sceneryProfile.vegetationPolicy;
  const rand = mulberry32(hashString(track.id));
  const heightGrid = await buildAlignedDemGrid(track, trackSurface);

  // 1. Tribune reali + integrazione curve iconiche
  const grandstands = [];
  for (const el of elements) {
    const tags = el.tags || {};
    const isStand = tags.building === 'grandstand' || tags.leisure === 'bleachers' || tags.building === 'stadium';
    if (!isStand) continue;
    const pts = extractPolyPoints(el, project);
    if (!pts || pts.length < 3) continue;

    let avgX = 0;
    let avgZ = 0;
    for (const p of pts) {
      avgX += p.x;
      avgZ += p.z;
    }
    avgX /= pts.length;
    avgZ /= pts.length;

    const near = queryTrackSurface(trackSurface, avgX, avgZ);
    const nearSample = trackSurface.samples[near.sampleIndex] || { x: 0, z: 0 };
    if (near.absOffset > 220) continue;

    const box = computeOrientedBox(pts, nearSample, 240, 26);
    const isBleachers = tags.leisure === 'bleachers' || tags.covered === 'no';
    const style = track.isStreet
      ? 'street'
      : (isBleachers && box.spanLen < 75 ? 'open' : (box.depth < 12 && box.spanLen < 65 ? 'open' : 'main'));
    const bayCount = Math.max(1, Math.round(box.spanLen / BAY_SPAN_M));
    const clampedDepth = style === 'street' ? 13.5 : (style === 'open' ? 18.0 : 20.0);
    const halfW = (bayCount * BAY_SPAN_M) * 0.5;
    const halfD = clampedDepth * 0.5;

    let finalX = box.cx;
    let finalZ = box.cz;
    let placed = false;
    for (let push = 0; push <= 14.0; push += 1.75) {
      const tx = box.cx - box.nx * push;
      const tz = box.cz - box.nz * push;
      if (
        isSafeBox(trackSurface, tx, tz, halfW, halfD, box.yaw, 2.5, 16.0) &&
        !isInsideAnyBox(tx, tz, grandstands, 2.0)
      ) {
        finalX = tx;
        finalZ = tz;
        placed = true;
        break;
      }
    }
    if (!placed) continue;

    grandstands.push({
      x: Number(finalX.toFixed(2)),
      y: Number((near.elevation ?? 0).toFixed(2)),
      z: Number(finalZ.toFixed(2)),
      yaw: Number(box.yaw.toFixed(4)),
      spanLen: Number((bayCount * BAY_SPAN_M).toFixed(2)),
      depth: clampedDepth,
      halfW: Number(halfW.toFixed(2)),
      halfD: Number(halfD.toFixed(2)),
      bayCount,
      style,
      name: tags.name || null,
    });
  }

  // 1a. Integrazione tribune reali curate dalla scheda circuito (escludendo duplicati OSM)
  if (Array.isArray(sceneryProfile.curatedGrandstands)) {
    const samples = trackSurface.samples;
    const N = trackSurface.sampleCount;
    for (const cand of sceneryProfile.curatedGrandstands) {
      const idx = Math.floor((((cand.frac % 1) + 1) % 1) * N) % N;
      const s = samples[idx];
      if (!s) continue;
      const sideSign = resolveTrackSideSign(trackSurface, s, cand.side);
      const depth = cand.style === 'street' ? 13.5 : cand.style === 'open' ? 18.0 : 20.0;
      const spanLen = cand.bays * BAY_SPAN_M;
      const halfW = spanLen * 0.5;
      const halfD = depth * 0.5;
      const localBar =
        sideSign > 0
          ? (s.leftBarrierOffset ?? trackSurface.barrierHalfWidth)
          : (s.rightBarrierOffset ?? trackSurface.barrierHalfWidth);
      const yaw = Math.atan2(-sideSign * s.nx, -sideSign * s.nz);
      for (let push = 6.0; push <= 24.0; push += 3.0) {
        const centerOut = localBar + push + halfD;
        const cx = s.x + s.nx * sideSign * centerOut;
        const cz = s.z + s.nz * sideSign * centerOut;
        if (
          isSafeBox(trackSurface, cx, cz, halfW, halfD, yaw, 3.0, 16.0) &&
          !isInsideAnyBox(cx, cz, grandstands, 4.5)
        ) {
          grandstands.push({
            x: Number(cx.toFixed(2)),
            y: Number((s.y ?? 0).toFixed(2)),
            z: Number(cz.toFixed(2)),
            yaw: Number(yaw.toFixed(4)),
            spanLen: Number(spanLen.toFixed(2)),
            depth,
            halfW: Number(halfW.toFixed(2)),
            halfD: Number(halfD.toFixed(2)),
            bayCount: cand.bays,
            style: cand.style,
            name: cand.name || 'Curated Grandstand',
          });
          break;
        }
      }
    }
  }

  // 1b. Ponti Sponsor F1 2026 sopra la pista (da TrackSceneryProfiles)
  const sponsorBridges = [];
  for (const brSpec of sceneryProfile.sponsorBridges || []) {
    const idx = Math.floor((((brSpec.frac % 1) + 1) % 1) * trackSurface.sampleCount) % trackSurface.sampleCount;
    const s = trackSurface.samples[idx];
    if (!s) continue;
    const leftBar = s.leftBarrierOffset ?? trackSurface.barrierHalfWidth;
    const rightBar = s.rightBarrierOffset ?? trackSurface.barrierHalfWidth;
    const span = leftBar + rightBar + 3.2;
    if (span > 54) continue;
    sponsorBridges.push({
      x: Number(s.x.toFixed(2)),
      y: Number((s.y ?? 0).toFixed(2)),
      z: Number(s.z.toFixed(2)),
      yaw: Number(Math.atan2(s.tx, s.tz).toFixed(4)),
      span: Number(span.toFixed(2)),
      brand: brSpec.brand,
      sponsorKey: brSpec.sponsorKey,
      bgHex: brSpec.bgHex,
      textHex: brSpec.textHex,
      accentHex: brSpec.accentHex,
    });
  }

  // 2. Specchi d'acqua reali OSM + bacini/porti curati
  const waterInfo = buildCuratedWaterPolygons(track, trackSurface);
  const waterPolygons = [...waterInfo.polygons];
  for (const el of elements) {
    const tags = el.tags || {};
    const isWater = tags.natural === 'water' || tags.leisure === 'marina' || tags.waterway === 'riverbank';
    if (!isWater) continue;
    const pts = extractPolyPoints(el, project);
    if (!pts || pts.length < 4) continue;
    let avgX = 0;
    let avgZ = 0;
    for (const p of pts) {
      avgX += p.x;
      avgZ += p.z;
    }
    avgX /= pts.length;
    avgZ /= pts.length;
    const near = queryTrackSurface(trackSurface, avgX, avgZ);
    if (near.absOffset < 28 && !track.isStreet) continue;
    // Campiona al massimo 24 vertici per poligono leggero
    const step = Math.max(1, Math.floor(pts.length / 24));
    const simp = [];
    for (let i = 0; i < pts.length; i += step) {
      simp.push([Number(pts[i].x.toFixed(1)), Number(pts[i].z.toFixed(1))]);
    }
    if (simp.length >= 4) {
      const wy = waterInfo.seaLevelY ?? ((near.elevation ?? 0) - 1.6);
      waterPolygons.push({ kind: tags.leisure === 'marina' ? 'marina' : 'lake', y: Number(wy.toFixed(2)), points: simp });
    }
    if (waterPolygons.length >= 12) break;
  }

  // 3. Edifici reali da OpenStreetMap (`building=*`) filtrati secondo buildingPolicy del circuito
  const cityBuildings = [];
  const rawOsmBuildings = [];
  const minBldDist = bldPolicy?.minTrackClearanceM ?? (track.isStreet ? 18 : 54);
  for (const el of elements) {
    const tags = el.tags || {};
    if (!tags.building || tags.building === 'grandstand' || tags.building === 'stadium') continue;
    const pts = extractPolyPoints(el, project);
    if (!pts || pts.length < 4) continue;
    let avgX = 0;
    let avgZ = 0;
    for (const p of pts) {
      avgX += p.x;
      avgZ += p.z;
    }
    avgX /= pts.length;
    avgZ /= pts.length;
    const near = queryTrackSurface(trackSurface, avgX, avgZ);
    if (near.absOffset > 290 || near.absOffset < minBldDist) continue;
    const nearFrac = near.sampleIndex / Math.max(1, trackSurface.sampleCount);
    if (bldPolicy?.allowedBuildingZones && !isFractionInRanges(nearFrac, bldPolicy.allowedBuildingZones)) {
      // Fuori dalle zone edifici ammesse (es. paddock/pit/villaggio): consenti solo grandi complessi molto distanti (> 120m)
      if (near.absOffset < 120) continue;
    }
    const nearSample = trackSurface.samples[near.sampleIndex] || { x: 0, z: 0 };
    const box = computeOrientedBox(pts, nearSample, 48, 34);
    if (box.spanLen < 7 || box.depth < 6) continue;

    let levels = Number(tags['building:levels']);
    let heightM = Number(String(tags.height || '').replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(heightM) || heightM <= 2) {
      if (Number.isFinite(levels) && levels >= 1) {
        heightM = levels * 3.4;
      } else if (archStyle === 'modern_glass' || archStyle === 'vegas_resort' || archStyle === 'skyline_campus') {
        heightM = 18 + rand() * 34;
      } else if (archStyle === 'riviera') {
        heightM = 15 + rand() * 20;
      } else {
        heightM = 9 + rand() * 10;
      }
    }
    heightM = Math.max(7, Math.min(72, heightM));
    rawOsmBuildings.push({ box, heightM, dist: near.absOffset, elev: near.elevation ?? 0 });
  }
  rawOsmBuildings.sort((a, b) => a.dist - b.dist);

  const maxBld = bldPolicy?.maxOsmBuildings ?? (track.isStreet ? 150 : 28);
  for (const b of rawOsmBuildings) {
    if (cityBuildings.length >= maxBld) break;
    if (waterPolygons.some((wp) => wp.kind === 'harbor' && pointInPolygon(b.box.cx, b.box.cz, wp.points.map(([x, z]) => ({ x, z }))))) {
      continue;
    }
    const edgeClearance = Math.max(5.0, minBldDist - 16.0);
    if (
      isSafeBox(trackSurface, b.box.cx, b.box.cz, b.box.spanLen * 0.5, b.box.depth * 0.5, b.box.yaw, edgeClearance, 18.0) &&
      !isInsideAnyBox(b.box.cx, b.box.cz, grandstands, 4.5) &&
      !isInsideAnyBox(b.box.cx, b.box.cz, cityBuildings, 2.5)
    ) {
      cityBuildings.push({
        x: Number(b.box.cx.toFixed(2)),
        y: Number(b.elev.toFixed(2)),
        z: Number(b.box.cz.toFixed(2)),
        yaw: Number(b.box.yaw.toFixed(4)),
        w: Number(b.box.spanLen.toFixed(1)),
        h: Number(b.heightM.toFixed(1)),
        d: Number(b.box.depth.toFixed(1)),
        halfW: Number((b.box.spanLen * 0.5).toFixed(1)),
        halfD: Number((b.box.depth * 0.5).toFixed(1)),
        style: archStyle,
        variant: cityBuildings.length % 2,
      });
    }
  }

  // Riempimento urbano continuo SOLO per circuiti cittadini / orizzonti urbani espliciti (zero casette nei boschi/deserto)
  const desiredBuildings = bldPolicy?.allowProceduralPerimeter
    ? track.isStreet
      ? 110
      : Math.min(maxBld, 46)
    : 0;
  if (cityBuildings.length < desiredBuildings) {
    const N = trackSurface.sampleCount;
    const stepB = Math.max(6, Math.floor(N / (track.isStreet ? 95 : 42)));
    const urbanDistBase = bldPolicy?.urbanMinDistM ?? (track.isStreet ? 22 : 95);
    for (let i = 0; i < N && cityBuildings.length < desiredBuildings; i += stepB) {
      const s = trackSurface.samples[i];
      for (const side of [1, -1]) {
        if (cityBuildings.length >= desiredBuildings) break;
        if (!track.isStreet && rand() > 0.45) continue;
        const localBar = side > 0 ? (s.leftBarrierOffset ?? trackSurface.barrierHalfWidth) : (s.rightBarrierOffset ?? trackSurface.barrierHalfWidth);
        const w = track.isStreet ? 15 + rand() * 14 : 18 + rand() * 14;
        const d = track.isStreet ? 13 + rand() * 11 : 14 + rand() * 10;
        const h = archStyle === 'vegas_resort'
          ? 24 + rand() * 44
          : archStyle === 'modern_glass' || archStyle === 'skyline_campus'
            ? 20 + rand() * 38
            : archStyle === 'riviera'
              ? 16 + rand() * 22
              : 10 + rand() * 10;
        const distOut = localBar + urbanDistBase + rand() * (track.isStreet ? 44 : 60);
        const bx = s.x + s.nx * side * distOut + s.tx * (rand() - 0.5) * 6;
        const bz = s.z + s.nz * side * distOut + s.tz * (rand() - 0.5) * 6;
        if (track.id === 'monaco_2026' && waterPolygons.some((wp) => pointInPolygon(bx, bz, wp.points.map(([x, z]) => ({ x, z }))))) {
          continue;
        }
        const yaw = Math.atan2(-side * s.nx, -side * s.nz);
        if (
          isSafeBox(trackSurface, bx, bz, w * 0.5, d * 0.5, yaw, track.isStreet ? 5.0 : 28.0, 20.0) &&
          !isInsideAnyBox(bx, bz, grandstands, 5.5) &&
          !isInsideAnyBox(bx, bz, cityBuildings, 4.0)
        ) {
          cityBuildings.push({
            x: Number(bx.toFixed(2)),
            y: Number((s.y ?? 0).toFixed(2)),
            z: Number(bz.toFixed(2)),
            yaw: Number(yaw.toFixed(4)),
            w: Number(w.toFixed(1)),
            h: Number(h.toFixed(1)),
            d: Number(d.toFixed(1)),
            halfW: Number((w * 0.5).toFixed(1)),
            halfD: Number((d * 0.5).toFixed(1)),
            style: archStyle,
            variant: cityBuildings.length % 2,
          });
        }
      }
    }
  }

  // 4. Alberi reali + boschi reali OSM + macchie boschive fitte guidate da vegetationPolicy
  const isStreetTrack = Boolean(track.isStreet);
  const treeCap = vegPolicy?.targetTreeCount ?? (isStreetTrack ? 180 : 1800);
  const treeClearance = vegProfile === 'urban' || vegProfile === 'desert' ? 9.5 : 7.6;
  const candidateTrees = [];

  for (const el of elements) {
    if (el.type === 'node' && el.tags?.natural === 'tree' && Number.isFinite(el.lat) && Number.isFinite(el.lon)) {
      const p = project(el.lon, el.lat);
      candidateTrees.push({ x: p.x, z: p.z, priority: 1 });
    } else if (el.type === 'way' && el.tags?.natural === 'tree_row' && Array.isArray(el.geometry)) {
      for (let i = 0; i < el.geometry.length - 1; i++) {
        const a = project(el.geometry[i].lon, el.geometry[i].lat);
        const b = project(el.geometry[i + 1].lon, el.geometry[i + 1].lat);
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        const steps = Math.max(1, Math.floor(segLen / 9));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          candidateTrees.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, priority: 1 });
        }
      }
    }
  }

  const greenPolys = [];
  for (const el of elements) {
    const tags = el.tags || {};
    const isForest = tags.landuse === 'forest' || tags.natural === 'wood';
    const isPark = tags.leisure === 'park';
    if (!isForest && !isPark) continue;
    const poly = extractPolyPoints(el, project);
    if (!poly || poly.length < 4) continue;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    greenPolys.push({ poly, minX, maxX, minZ, maxZ, isForest });
  }

  for (const gp of greenPolys) {
    const step = gp.isForest ? 8.5 : 12;
    for (let gx = gp.minX; gx <= gp.maxX; gx += step) {
      for (let gz = gp.minZ; gz <= gp.maxZ; gz += step) {
        const jx = gx + (rand() - 0.5) * step * 0.85;
        const jz = gz + (rand() - 0.5) * step * 0.85;
        if (!pointInPolygon(jx, jz, gp.poly)) continue;
        candidateTrees.push({ x: jx, z: jz, priority: gp.isForest ? 2 : 3 });
      }
    }
  }

  // Macchie boschive fitte lungo il perimetro verde rispettando zone aperte reali
  if (vegProfile !== 'desert' && vegProfile !== 'coastal_dunes') {
    const samples = trackSurface.samples;
    const N = trackSurface.sampleCount;
    const nearBands = vegProfile === 'urban' ? [14, 30] : [10, 22, 38];
    const farBands = vegProfile === 'park' ? [60, 95, 138, 188, 240] : vegProfile === 'tropical' ? [68, 112] : [];
    const stepIdx = Math.max(3, Math.floor(N / 220));

    for (let i = 0; i < N; i += stepIdx) {
      const s = samples[i];
      const frac = i / N;
      for (const side of [1, -1]) {
        if (isOpenCorridorAt(sceneryProfile, frac, side)) continue;
        const localBar = side > 0 ? (s.leftBarrierOffset ?? trackSurface.barrierHalfWidth) : (s.rightBarrierOffset ?? trackSurface.barrierHalfWidth);
        for (const bandDist of nearBands) {
          if (vegProfile === 'urban' && rand() > 0.55) continue;
          const distOut = localBar + bandDist + (rand() - 0.5) * 6.5;
          const tx = s.x + s.nx * side * distOut + s.tx * (rand() - 0.5) * 7.5;
          const tz = s.z + s.nz * side * distOut + s.tz * (rand() - 0.5) * 7.5;
          candidateTrees.push({ x: tx, z: tz, priority: 3 });
        }
        for (const bandDist of farBands) {
          // Raggruppa 2-3 alberi in boschetto naturale invece di punti isolati
          const distOut = localBar + bandDist + (rand() - 0.5) * 18.0;
          const cx = s.x + s.nx * side * distOut;
          const cz = s.z + s.nz * side * distOut;
          const groveCount = rand() < 0.65 ? 2 : 1;
          for (let g = 0; g < groveCount; g++) {
            candidateTrees.push({
              x: cx + (rand() - 0.5) * 16.0,
              z: cz + (rand() - 0.5) * 16.0,
              priority: 5,
            });
          }
        }
      }
    }
  }

  const validCandidates = [];
  for (const c of candidateTrees) {
    const check = isSafePoint(trackSurface, c.x, c.z, treeClearance, 18.0);
    if (!check) continue;
    if (check.absOffset > 315) continue;
    if (isInsideAnyBox(c.x, c.z, grandstands, 4.5)) continue;
    if (isInsideAnyBox(c.x, c.z, cityBuildings, 3.0)) continue;
    if (waterPolygons.some((wp) => pointInPolygon(c.x, c.z, wp.points.map(([x, z]) => ({ x, z }))))) continue;
    validCandidates.push({
      x: c.x,
      z: c.z,
      dist: check.absOffset,
      priority: c.priority,
    });
  }

  validCandidates.sort((a, b) => a.priority - b.priority || a.dist - b.dist);

  const trees = [];
  const minTreeDistSq = 6.8 * 6.8;
  const nearGlbLimit = isStreetTrack ? 90 : vegProfile === 'park' ? 220 : 150;
  let nearCount = 0;
  for (const cand of validCandidates) {
    if (trees.length >= treeCap) break;
    let tooClose = false;
    for (let i = 0; i < trees.length; i++) {
      const dx = cand.x - trees[i].x;
      const dz = cand.z - trees[i].z;
      if (dx * dx + dz * dz < minTreeDistSq) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const isNear = cand.dist <= 64 && nearCount < nearGlbLimit;
    if (isNear) nearCount++;
    const farBoost = cand.dist > 85 ? 1.38 : cand.dist > 45 ? 1.15 : 1.0;
    trees.push({
      x: Number(cand.x.toFixed(2)),
      z: Number(cand.z.toFixed(2)),
      yaw: Number((rand() * Math.PI * 2).toFixed(3)),
      scale: Number(((0.9 + rand() * 0.34) * farBoost).toFixed(2)),
      tint: Number((0.84 + rand() * 0.26).toFixed(2)),
      lod: isNear ? 'near' : 'bg',
    });
  }

  const paddockUnits = [];
  if (trackSurface.pitLane?.garages?.length) {
    const garages = trackSurface.pitLane.garages;
    for (let gIdx = 0; gIdx < garages.length; gIdx++) {
      const g = garages[gIdx];
      const base = g.backPos || g.pitStopPos;
      if (!base || !Number.isFinite(g.outX) || !Number.isFinite(g.outZ)) continue;
      const px = base.x + g.outX * 22.0;
      const pz = base.z + g.outZ * 22.0;
      const yaw = Math.atan2(-g.outX, -g.outZ);
      if (
        isSafeBox(trackSurface, px, pz, 7.0, 4.5, yaw, 3.0, 6.0) &&
        !isInsideAnyBox(px, pz, grandstands, 3.0)
      ) {
        paddockUnits.push({
          x: Number(px.toFixed(2)),
          y: Number((base.y ?? 0).toFixed(2)),
          z: Number(pz.toFixed(2)),
          yaw: Number(yaw.toFixed(4)),
          w: 13.5,
          h: 4.8,
          d: 7.5,
          teamIdx: gIdx,
        });
      }
    }
  }

  const bigScreens = [];
  for (const frac of [0.10, 0.28, 0.46, 0.64, 0.80, 0.93]) {
    const idx = Math.floor(frac * trackSurface.sampleCount) % trackSurface.sampleCount;
    const s = trackSurface.samples[idx];
    if (!s) continue;
    for (const side of [1, -1]) {
      const localBar = side > 0 ? (s.leftBarrierOffset ?? trackSurface.barrierHalfWidth) : (s.rightBarrierOffset ?? trackSurface.barrierHalfWidth);
      const sx = s.x + s.nx * side * (localBar + 5.5);
      const sz = s.z + s.nz * side * (localBar + 5.5);
      const yaw = Math.atan2(-s.tx, -s.tz) + side * 0.25;
      if (
        isSafePoint(trackSurface, sx, sz, 3.5, 16.0) &&
        !isInsideAnyBox(sx, sz, grandstands, 2.5)
      ) {
        bigScreens.push({
          x: Number(sx.toFixed(2)),
          y: Number((s.y ?? 0).toFixed(2)),
          z: Number(sz.toFixed(2)),
          yaw: Number(yaw.toFixed(4)),
        });
        break;
      }
    }
  }

  const outPayload = {
    version: 4,
    trackId: track.id,
    geoId: track.geoId,
    source: 'openstreetmap+srtm_dem+curated',
    architectureStyle: archStyle,
    heightGrid,
    water: {
      seaLevelY: waterInfo.seaLevelY,
      colorHex: waterInfo.colorHex,
      polygons: waterPolygons,
      yachtBerths: waterInfo.yachtBerths,
    },
    grandstands,
    sponsorBridges,
    trees,
    cityBuildings,
    paddockUnits,
    bigScreens,
  };

  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(path.join(OUT_DIR, `${track.id}.json`), JSON.stringify(outPayload), 'utf8');

  return {
    trackId: track.id,
    dem: heightGrid ? 'YES' : 'NO',
    grandstands: grandstands.length,
    buildings: cityBuildings.length,
    waterPolys: waterPolygons.length,
    trees: trees.length,
    osmElems: elements.length,
  };
}

async function main() {
  const summary = [];
  for (const track of CALENDAR_2026_TRACKS) {
    try {
      const res = await processTrack(track);
      summary.push(res);
      console.log(
        `[fetch-real-env] ${res.trackId.padEnd(20)} | dem=${res.dem} | stands=${String(res.grandstands).padStart(2)} | bld=${String(res.buildings).padStart(3)} | water=${res.waterPolys} | trees=${String(res.trees).padStart(4)} | osm=${res.osmElems}`
      );
      await sleep(150);
    } catch (err) {
      console.error(`[fetch-real-env] ERRORE ${track.id}:`, err.message);
      summary.push({ trackId: track.id, error: err.message });
    }
  }
  console.log('\n=== RIEPILOGO AMBIENTE REALE v4 (24 PISTE) ===');
  console.table(summary);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

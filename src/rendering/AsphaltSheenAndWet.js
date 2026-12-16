/**
 * 2D Rubber & Puddle Relief Mask + Rain Puddles / Ripples / Floodlight Streaks / Reflection Probe.
 *
 * Step 2 of PIANO FINALE:
 * - Generates a 1024x1024 top-down CanvasTexture per circuit from `trackSurface.samples` and
 *   `trackSurface.racingLine`:
 *   - R channel: Gaussian rubber groove along ideal racing line + braking zone intensification
 *   - G channel: Topographic puddle relief (longitudinal sag, slope drainage, lateral gutter/curbs)
 * - Shader integration (`chainMaterialOnBeforeCompile`):
 *   - Dry asphalt: micro-grain + rubbered line sheen (roughness 0.86 -> 0.58, albedo x0.85)
 *   - Wet asphalt: pore darkening, glossy water film, mirror puddles (`roughness ~0.04`) with
 *     analytic concentric raindrop rings (`uWetTime`), cubic reflection probe, night floodlight
 *     streaks (`STREAK_STRETCH = 5.0`), and transient drying wakes behind cars (`uWakeTrail`).
 * - Safe no-op in headless Node.js (`npm test`).
 */

import * as THREE from 'three';
import {
  SURFACE_DETAIL_GLSL,
  chainMaterialOnBeforeCompile,
  getSurfaceDetailUniforms,
} from './SurfaceDetailShader.js';

export const PUDDLE_START_MM = 0.35;
export const PUDDLE_FULL_MM = 2.4;

const MASK_MARGIN_M = 40;
const RELIEF_STEP_M = 3.5;
const RELIEF_EDGE_M = 0.85;
const RELIEF_STRIPS = 12;
const SAG_WINDOW_M = 12.0;

export const DRY_ROUGHNESS = 0.86;
export const RUBBER_ROUGHNESS = 0.44;
export const EDGE_DUST_ROUGHNESS = 0.94;
export const RUBBER_ALBEDO = 0.82;
export const BRAKING_ALBEDO = 0.68;
export const EDGE_DUST_ALBEDO = 1.10;
const WET_ALBEDO = 0.46;
const DRYING_LINE_LIGHTEN = 0.40;
const DRYING_LINE_DULL = 0.58;
const DRYING_LINE_GAP = [0.03, 0.25];
const DAMP_ROUGHNESS = 0.36;
const FILM_ROUGHNESS = 0.09;
const PUDDLE_ROUGHNESS = 0.04;
const WET_PROBE_RADIUS_M = 45.0;
const STREAK_STRETCH = 5.0;

export const WET_LAMP_SLOTS = 8;
export const WET_WAKE_SLOTS = 8;

const maskCache = new WeakMap();
const reliefCache = new WeakMap();

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smooth01(e0, e1, x) {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Maps rainfall standing water depth (mm) to normalized [0, 1] puddle fill level.
 * @param {number} waterMm
 * @returns {number}
 */
export function standingWaterLevel(waterMm) {
  if (!(waterMm > PUDDLE_START_MM)) return 0;
  return clamp((waterMm - PUDDLE_START_MM) / (PUDDLE_FULL_MM - PUDDLE_START_MM), 0, 1);
}

function createFallbackCubeTexture() {
  const faceData = new Uint8Array([0, 0, 0, 255]);
  const makeFace = () => {
    const dt = new THREE.DataTexture(faceData, 1, 1, THREE.RGBAFormat);
    dt.needsUpdate = true;
    return dt;
  };
  const cube = new THREE.CubeTexture([
    makeFace(),
    makeFace(),
    makeFace(),
    makeFace(),
    makeFace(),
    makeFace(),
  ]);
  cube.generateMipmaps = false;
  cube.minFilter = THREE.LinearFilter;
  cube.magFilter = THREE.LinearFilter;
  cube.colorSpace = THREE.LinearSRGBColorSpace;
  cube.needsUpdate = true;
  return cube;
}

const FALLBACK_BLACK_CUBE = createFallbackCubeTexture();

function createFallbackMaskTexture() {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeVec4Array(count) {
  return Array.from({ length: count }, () => new THREE.Vector4(0, 0, 0, 0));
}

function makeVec3Array(count) {
  return Array.from({ length: count }, () => new THREE.Vector3(0, 0, 0));
}

/** Shared uniform objects updated in-place across patched asphalt & pit materials */
export const asphaltWetUniforms = {
  uWetness: { value: 0 },
  uLineWetness: { value: 0 },
  uWaterLevel: { value: 0 },
  uLineWaterLevel: { value: 0 },
  uRainIntensity: { value: 0 },
  uWetTime: { value: 0 },
  uAsphaltDetail: { value: 1 },
  uPuddleQuality: { value: 2 },
  uWetProbe: { value: FALLBACK_BLACK_CUBE },
  uWetProbeOn: { value: 0 },
  uWetProbePos: { value: new THREE.Vector3(0, 0, 0) },
  uWetProbeLod: { value: 6.0 },
  uWetProbeIntensity: { value: 1.0 },
  uWetLampPos: { value: makeVec4Array(WET_LAMP_SLOTS) },
  uWetLampColor: { value: makeVec3Array(WET_LAMP_SLOTS) },
  uWetLampCount: { value: 0 },
  uWakeTrail: { value: makeVec4Array(WET_WAKE_SLOTS) },
  uWakeCount: { value: 0 },
};

/**
 * Sets wet asphalt shader detail level (`low` | `medium` | `high` | `ultra`).
 * @param {string} qualityId
 */
export function setAsphaltWetQuality(qualityId) {
  if (qualityId === 'low') {
    asphaltWetUniforms.uAsphaltDetail.value = 0;
    asphaltWetUniforms.uPuddleQuality.value = 0;
    return;
  }
  asphaltWetUniforms.uAsphaltDetail.value = 1;
  asphaltWetUniforms.uPuddleQuality.value = qualityId === 'medium' ? 1 : 2;
}

/**
 * Updates global asphalt wetness, standing water levels and rainfall intensity.
 */
export function setAsphaltWetState({
  wetness = 0,
  lineWetness = wetness,
  waterLevel = 0,
  lineWaterLevel = waterLevel,
  rainIntensity = 0,
} = {}) {
  asphaltWetUniforms.uWetness.value = clamp(Number(wetness) || 0, 0, 1);
  asphaltWetUniforms.uLineWetness.value = clamp(Number(lineWetness) || 0, 0, 1);
  asphaltWetUniforms.uWaterLevel.value = clamp(Number(waterLevel) || 0, 0, 1);
  asphaltWetUniforms.uLineWaterLevel.value = clamp(Number(lineWaterLevel) || 0, 0, 1);
  asphaltWetUniforms.uRainIntensity.value = clamp(Number(rainIntensity) || 0, 0, 1);
}

/**
 * Advances raindrop ripple clock while rain is active; resets cleanly when dry.
 * @param {number} dt
 */
export function advanceAsphaltWetTime(dt) {
  if (!Number.isFinite(dt) || dt <= 0) return;
  if (asphaltWetUniforms.uRainIntensity.value > 0.001 || asphaltWetUniforms.uWetness.value > 0.05) {
    if (asphaltWetUniforms.uRainIntensity.value > 0.001) {
      asphaltWetUniforms.uWetTime.value += Math.min(0.1, dt);
      if (asphaltWetUniforms.uWetTime.value > 14400) {
        asphaltWetUniforms.uWetTime.value = 0;
      }
    }
  } else {
    asphaltWetUniforms.uWetTime.value = 0;
  }
}

/**
 * Populates up to `WET_LAMP_SLOTS` nearby floodlight sources for wet specular streaks (zero GC).
 * @param {Array<{ x: number, y: number, z: number, radius?: number, r: number, g: number, b: number }>} lamps
 */
export function setAsphaltWetFloodlights(lamps) {
  const posArr = asphaltWetUniforms.uWetLampPos.value;
  const colArr = asphaltWetUniforms.uWetLampColor.value;
  if (!Array.isArray(lamps) || lamps.length === 0) {
    asphaltWetUniforms.uWetLampCount.value = 0;
    return;
  }
  const count = Math.min(WET_LAMP_SLOTS, lamps.length);
  for (let i = 0; i < count; i++) {
    const l = lamps[i];
    if (!l) continue;
    posArr[i].set(l.x || 0, l.y || 0, l.z || 0, l.radius ?? 1.8);
    colArr[i].set(l.r ?? 1.0, l.g ?? 1.0, l.b ?? 1.0);
  }
  asphaltWetUniforms.uWetLampCount.value = count;
}

/**
 * Populates up to `WET_WAKE_SLOTS` recent car wake points that temporarily displace standing water.
 * @param {Array<{ x: number, z: number, radius?: number, strength: number }>} wakes
 */
export function setAsphaltWetWakes(wakes) {
  const arr = asphaltWetUniforms.uWakeTrail.value;
  if (!Array.isArray(wakes) || wakes.length === 0) {
    asphaltWetUniforms.uWakeCount.value = 0;
    return;
  }
  const count = Math.min(WET_WAKE_SLOTS, wakes.length);
  for (let i = 0; i < count; i++) {
    const w = wakes[i];
    if (!w) continue;
    arr[i].set(w.x || 0, w.z || 0, Math.max(0.5, w.radius ?? 3.6), clamp(w.strength ?? 0, 0, 1));
  }
  asphaltWetUniforms.uWakeCount.value = count;
}

/**
 * Sets or clears the cubic reflection probe sampled by wet asphalt and puddles.
 */
export function setAsphaltWetProbe(cubeTexture, position = null, intensity = 1.0, maxLod = 6.0) {
  if (!cubeTexture) {
    asphaltWetUniforms.uWetProbe.value = FALLBACK_BLACK_CUBE;
    asphaltWetUniforms.uWetProbeOn.value = 0;
    return;
  }
  asphaltWetUniforms.uWetProbe.value = cubeTexture;
  asphaltWetUniforms.uWetProbeOn.value = 1;
  if (position) {
    asphaltWetUniforms.uWetProbePos.value.copy(position);
  }
  asphaltWetUniforms.uWetProbeIntensity.value = Number.isFinite(intensity) ? intensity : 1.0;
  asphaltWetUniforms.uWetProbeLod.value = Number.isFinite(maxLod) ? maxLod : 6.0;
}

/**
 * Pure JS computation of where water pools along a circuit from longitudinal sag,
 * slope drainage, gutter proximity, corners, and subtle topographic micro-relief.
 *
 * @param {object} trackSurface
 */
export function computePuddleReliefGrid(trackSurface) {
  const samples = trackSurface?.samples || [];
  const cached = reliefCache.get(samples);
  if (cached) return cached;

  const picked = [];
  if (samples.length > 0) {
    picked.push(samples[0]);
    for (let i = 1; i < samples.length; i++) {
      const dist = samples[i].distance ?? 0;
      const lastDist = picked[picked.length - 1].distance ?? 0;
      if (dist - lastDist >= RELIEF_STEP_M) {
        picked.push(samples[i]);
      }
    }
  }

  const n = picked.length;
  const S = RELIEF_STRIPS;
  const halfWidthM = new Float32Array(n);
  const values = new Float32Array(n * S);

  if (n === 0) {
    const empty = { samples: picked, halfWidthM, values, strips: S, minVal: 0, maxVal: 0, meanVal: 0 };
    reliefCache.set(samples, empty);
    return empty;
  }

  const heights = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    heights[i] = picked[i].y ?? 0;
    halfWidthM[i] = (picked[i].halfWidth ?? trackSurface?.halfTrackWidth ?? 7.0) + RELIEF_EDGE_M;
  }

  const reach = Math.max(1, Math.round(SAG_WINDOW_M / RELIEF_STEP_M));
  let minVal = 1;
  let maxVal = 0;
  let sumVal = 0;

  for (let i = 0; i < n; i++) {
    const prev = picked[(i - 1 + n) % n];
    const cur = picked[i];
    const next = picked[(i + 1) % n];
    const hw = cur.halfWidth ?? trackSurface?.halfTrackWidth ?? 7.0;
    const totalHa = halfWidthM[i];
    const sDist = cur.distance ?? i * RELIEF_STEP_M;

    const ds = Math.max(1.0, Math.hypot((next.x - prev.x), (next.z - prev.z)));
    const slopePct = (Math.abs((next.y ?? 0) - (prev.y ?? 0)) / ds) * 100.0;
    const slopeDrain = 1.0 - 0.65 * smooth01(1.0, 5.5, slopePct);

    let behindMaxY = -Infinity;
    let aheadMaxY = -Infinity;
    for (let k = 1; k <= reach; k++) {
      behindMaxY = Math.max(behindMaxY, heights[(i - k + n) % n]);
      aheadMaxY = Math.max(aheadMaxY, heights[(i + k) % n]);
    }
    const sagDepth = Math.max(0, Math.min(behindMaxY, aheadMaxY) - heights[i]);
    const sagFactor = smooth01(0.004, 0.04, sagDepth);

    const hasCurbZone = Boolean(cur.hasKerb || cur.leftHasKerb || cur.rightHasKerb);
    const leftCurbBoost = cur.leftHasKerb ? 0.16 : 0.0;
    const rightCurbBoost = cur.rightHasKerb ? 0.16 : 0.0;
    const cornerBoost = hasCurbZone ? clamp(Math.abs(cur.curvature || 0) * 18.0, 0, 0.18) : 0.0;

    for (let j = 0; j < S; j++) {
      const u = -1 + (2 * j + 1) / S; // -1 (right edge) .. +1 (left edge) using lat = u * totalHa
      const lat = u * totalHa;
      const absNormLat = clamp(Math.abs(lat) / Math.max(1.0, hw), 0, 1.15);

      // Gutters along asphalt edges accumulate more water than crowned centreline
      const crownDrain = 0.24 + 0.18 * (absNormLat * absNormLat);
      const gutterFactor = smooth01(0.58, 1.02, absNormLat) * 0.34;
      const curbSideBoost = lat >= 0 ? leftCurbBoost : rightCurbBoost;

      // Deterministic spatial relief so even zero-elevation circuits have natural puddles
      const macroBasin =
        0.5 +
        0.5 *
          (0.55 * Math.sin(sDist * 0.023 + lat * 0.12) +
            0.30 * Math.cos(sDist * 0.061 - lat * 0.27) +
            0.15 * Math.sin(sDist * 0.145 + lat * 0.48));
      const microMod = clamp(0.65 * macroBasin + 0.35 * (0.5 + 0.5 * Math.sin(sDist * 0.089 + u * 2.1)), 0, 1);

      const rawRelief =
        (crownDrain + gutterFactor + sagFactor * 0.42 + cornerBoost * 0.45 + curbSideBoost * gutterFactor) *
        (0.58 + 0.42 * microMod) *
        slopeDrain;

      const v = clamp(rawRelief, 0.04, 0.98);
      values[i * S + j] = v;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
      sumVal += v;
    }
  }

  const meanVal = sumVal / (n * S);
  const grid = { samples: picked, halfWidthM, values, strips: S, minVal, maxVal, meanVal };
  reliefCache.set(samples, grid);
  return grid;
}

function paintMaskCanvas(ctx, trackSurface, originX, originZ, side, size, reliefGrid) {
  const scale = size / side;
  const samples = trackSurface?.samples || [];
  const count = samples.length;

  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  if (count < 2) return;

  const px = (x) => (x - originX) * scale;
  const pz = (z) => (z - originZ) * scale;

  const rl = trackSurface?.racingLine;
  const rlLat = rl?.lateralOffset;
  const rlSpeed = rl?.baseSpeed;

  // 1. R Channel: Gaussian rubbered racing line
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const coreWidthM = 2.4;
  const bands = [
    [coreWidthM * 2.15, 0.25],
    [coreWidthM * 1.45, 0.46],
    [coreWidthM * 1.0, 0.85],
  ];

  const strokeRacingLine = () => {
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const s = samples[i];
      const lat = rlLat ? (rlLat[i] ?? 0) : 0;
      const x = px(s.x + s.nx * lat);
      const y = pz(s.z + s.nz * lat);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  };

  for (const [widthM, alpha] of bands) {
    ctx.strokeStyle = `rgba(255,0,0,${alpha})`;
    ctx.lineWidth = Math.max(1.0, widthM * scale);
    strokeRacingLine();
  }

  // Braking-zone intensification on R channel
  if (rlSpeed) {
    ctx.lineWidth = Math.max(1.2, coreWidthM * 1.55 * scale);
    for (let i = 0; i < count; i += 2) {
      const sA = samples[i];
      const sB = samples[(i + 2) % count];
      const vCur = rlSpeed[i] ?? 75;
      const vAhead = rlSpeed[(i + 12) % count] ?? vCur;
      const brakingBoost = clamp((vCur - vAhead - 4.0) / 18.0, 0, 1);
      if (brakingBoost <= 0.04) continue;

      const latA = rlLat ? (rlLat[i] ?? 0) : 0;
      const latB = rlLat ? (rlLat[(i + 2) % count] ?? 0) : 0;
      ctx.strokeStyle = `rgba(255,0,0,${(0.38 * brakingBoost).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(px(sA.x + sA.nx * latA), pz(sA.z + sA.nz * latA));
      ctx.lineTo(px(sB.x + sB.nx * latB), pz(sB.z + sB.nz * latB));
      ctx.stroke();
    }
  }

  // 2. G Channel: Topographic puddle relief (lighten blend preserves R channel untouched)
  const picked = reliefGrid?.samples || [];
  const pCount = picked.length;
  if (pCount >= 2) {
    const overlapM = 1.2 / scale;
    const S = reliefGrid.strips;
    ctx.save();
    ctx.globalCompositeOperation = 'lighten';

    for (let i = 0; i < pCount; i++) {
      const a = picked[i];
      const b = picked[(i + 1) % pCount];
      const ha = reliefGrid.halfWidthM[i];
      const hb = reliefGrid.halfWidthM[(i + 1) % pCount];
      const tx = b.x - a.x;
      const tz = b.z - a.z;
      const len = Math.hypot(tx, tz);
      if (!(len > 0) || len > 8 * RELIEF_STEP_M) continue;

      const ox = (tx / len) * overlapM;
      const oz = (tz / len) * overlapM;

      for (let j = 0; j < S; j++) {
        const v = reliefGrid.values[i * S + j];
        if (v <= 0.01) continue;
        const u0 = -1 + (2 * j) / S;
        const u1 = -1 + (2 * (j + 1)) / S;
        const pad = 0.25 * (u1 - u0);
        const la0 = (u0 - pad) * ha;
        const la1 = (u1 + pad) * ha;
        const lb0 = (u0 - pad) * hb;
        const lb1 = (u1 + pad) * hb;

        ctx.fillStyle = `rgb(0,${Math.round(clamp(v, 0, 1) * 255)},0)`;
        ctx.beginPath();
        ctx.moveTo(px(a.x + a.nx * la0), pz(a.z + a.nz * la0));
        ctx.lineTo(px(b.x + b.nx * lb0 + ox), pz(b.z + b.nz * lb0 + oz));
        ctx.lineTo(px(b.x + b.nx * lb1 + ox), pz(b.z + b.nz * lb1 + oz));
        ctx.lineTo(px(a.x + a.nx * la1), pz(a.z + a.nz * la1));
        ctx.closePath();
        ctx.fill();
      }
    }

    // Paint subtle pit lane puddle relief so pit lane also reflects puddles cleanly
    const pitSamples = trackSurface?.pitLane?.samples || [];
    const sideSign = trackSurface?.pitLane?.sideSign ?? 1;
    if (pitSamples.length > 2) {
      for (let i = 0; i < pitSamples.length - 1; i++) {
        const a = pitSamples[i];
        const b = pitSamples[i + 1];
        const innerA = a.pitWallOuter ?? 11.0;
        const outerA = a.outerBarrierOffset ?? 22.0;
        const innerB = b.pitWallOuter ?? innerA;
        const outerB = b.outerBarrierOffset ?? outerA;
        const val = 0.42 + 0.26 * (0.5 + 0.5 * Math.sin((a.sMeters ?? i) * 0.075));
        ctx.fillStyle = `rgb(0,${Math.round(val * 255)},0)`;
        ctx.beginPath();
        ctx.moveTo(px(a.trackX + a.trackNx * sideSign * innerA), pz(a.trackZ + a.trackNz * sideSign * innerA));
        ctx.lineTo(px(b.trackX + b.trackNx * sideSign * innerB), pz(b.trackZ + b.trackNz * sideSign * innerB));
        ctx.lineTo(px(b.trackX + b.trackNx * sideSign * outerB), pz(b.trackZ + b.trackNz * sideSign * outerB));
        ctx.lineTo(px(a.trackX + a.trackNx * sideSign * outerA), pz(a.trackZ + a.trackNz * sideSign * outerA));
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }
}

/**
 * Generates and caches a 1024x1024 top-down CanvasTexture mask for `trackSurface`.
 * Returns a safe 1x1 fallback mask in headless Node.js.
 *
 * @param {object} trackSurface
 * @param {{ size?: number }} [opts]
 */
export function createTrackAsphaltMask(trackSurface, opts = {}) {
  const size = Math.max(64, Math.round(opts.size ?? 1024));
  if (trackSurface) {
    const perTrack = maskCache.get(trackSurface);
    if (perTrack) return perTrack;
  }

  const samples = trackSurface?.samples || [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.z < minZ) minZ = s.z;
    if (s.z > maxZ) maxZ = s.z;
  }

  const pitSamples = trackSurface?.pitLane?.samples || [];
  for (let i = 0; i < pitSamples.length; i++) {
    const ps = pitSamples[i];
    const wx = ps.x ?? ps.trackX ?? 0;
    const wz = ps.z ?? ps.trackZ ?? 0;
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wz < minZ) minZ = wz;
    if (wz > maxZ) maxZ = wz;
  }

  if (!Number.isFinite(minX)) {
    minX = minZ = -100;
    maxX = maxZ = 100;
  }

  const side = Math.max(16, Math.max(maxX - minX, maxZ - minZ) + 2 * MASK_MARGIN_M);
  const originX = (minX + maxX) * 0.5 - side * 0.5;
  const originZ = (minZ + maxZ) * 0.5 - side * 0.5;
  const worldMin = new THREE.Vector2(originX, originZ);
  const worldSize = new THREE.Vector2(side, side);
  const reliefGrid = computePuddleReliefGrid(trackSurface);

  let texture;
  let canvas = null;
  let ctx = null;

  if (typeof document === 'undefined') {
    texture = createFallbackMaskTexture();
  } else {
    canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    ctx = canvas.getContext('2d');
    if (ctx) {
      paintMaskCanvas(ctx, trackSurface, originX, originZ, side, size, reliefGrid);
    }
    texture = new THREE.CanvasTexture(canvas);
    texture.flipY = false;
    texture.colorSpace = THREE.NoColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
  }

  const mask = {
    texture,
    worldMin,
    worldSize,
    reliefGrid,
    canvas,
    repaint() {
      if (ctx) {
        paintMaskCanvas(ctx, trackSurface, originX, originZ, side, size, reliefGrid);
        texture.needsUpdate = true;
      }
    },
    dispose() {
      texture?.dispose?.();
    },
  };

  if (trackSurface) {
    maskCache.set(trackSurface, mask);
  }
  return mask;
}

/**
 * Repaints an existing cached mask (e.g. when asynchronous real raceline JSON arrives).
 * @param {object} trackSurface
 */
export function refreshTrackAsphaltMask(trackSurface) {
  const mask = trackSurface ? maskCache.get(trackSurface) : null;
  if (mask) {
    mask.repaint();
  }
}

const WORLD_NOISE_AND_RIPPLE_GLSL = /* glsl */ `
float f1WetHash( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
float f1WetNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	float a = f1WetHash( i );
	float b = f1WetHash( i + vec2( 1.0, 0.0 ) );
	float c = f1WetHash( i + vec2( 0.0, 1.0 ) );
	float d = f1WetHash( i + vec2( 1.0, 1.0 ) );
	return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y ) * 2.0 - 1.0;
}
vec2 f1RippleLayer( vec2 p, float cellM, float rate, float t, float intensity, float seed ) {
	vec2 q = p / cellM + seed;
	vec2 cell = floor( q );
	float h = f1WetHash( cell + seed );
	float cyc = t * rate + h;
	float n = floor( cyc );
	float ph = cyc - n;
	if ( f1WetHash( cell + vec2( n * 0.731, seed ) ) > intensity ) return vec2( 0.0 );
	vec2 c = 0.35 + 0.3 * vec2( f1WetHash( cell + vec2( n * 1.37, 3.1 ) ), f1WetHash( cell + vec2( 7.7, n * 2.11 ) ) );
	vec2 d = ( fract( q ) - c ) * cellM;
	float r = length( d );
	float x = ( r - ph * 0.16 ) / 0.024;
	if ( abs( x ) > 2.6 ) return vec2( 0.0 );
	float e = exp( -x * x );
	float env = ( 1.0 - ph ) * ( 1.0 - ph ) * smoothstep( 0.0, 0.06, ph );
	float dhdr = 0.06 * ( 3.14159 * cos( 3.14159 * x ) - 2.0 * x * sin( 3.14159 * x ) ) * e * env;
	return dhdr * d / max( r, 1e-4 );
}
vec2 f1Ripples( vec2 p, float t, float intensity, float layers ) {
	vec2 r = f1RippleLayer( p, 0.7, 1.25, t, intensity, 0.0 );
	if ( layers > 1.5 ) r += f1RippleLayer( p, 0.53, 1.6, t, intensity, 17.3 );
	return r;
}
`;

function buildUnrolledWakeSumGlsl() {
  const lines = [];
  for (let i = 0; i < WET_WAKE_SLOTS; i++) {
    lines.push(
      `if ( uWakeCount > ${i}.5 ) {`,
      `  vec4 wk = uWakeTrail[ ${i} ];`,
      `  float wd = length( vF1AsphWorld.xz - wk.xy );`,
      `  f1CarWake += ( 1.0 - smoothstep( wk.z * 0.25, wk.z, wd ) ) * wk.w;`,
      `}`
    );
  }
  return lines.join('\n');
}

function buildUnrolledWetLampGlsl() {
  const blocks = [];
  for (let i = 0; i < WET_LAMP_SLOTS; i++) {
    blocks.push(
      `if ( uWetLampCount > ${i}.5 ) {`,
      `  vec4 f1LP = uWetLampPos[ ${i} ];`,
      `  vec3 f1L = f1LP.xyz - vF1AsphWorld;`,
      `  float f1D2 = max( dot( f1L, f1L ), 0.04 );`,
      `  float f1D = sqrt( f1D2 );`,
      `  f1L /= f1D;`,
      `  if ( dot( f1LN, f1L ) > 0.0 ) {`,
      `    float f1Ax = min( 1.0, f1LA + 0.5 * f1LP.w / f1D );`,
      `    float f1Ay = min( 1.0, f1Ax * ${STREAK_STRETCH.toFixed(1)} );`,
      `    vec3 f1H = normalize( f1L + f1LV );`,
      `    float f1Ht = dot( f1H, f1LT ) / f1Ay;`,
      `    float f1Hb = dot( f1H, f1LBt ) / f1Ax;`,
      `    float f1Hn = dot( f1H, f1LN );`,
      `    float f1Den = f1Ht * f1Ht + f1Hb * f1Hb + f1Hn * f1Hn;`,
      `    float f1Dg = 1.0 / ( PI * f1Ax * f1Ay * max( f1Den * f1Den, 1e-6 ) );`,
      `    float f1Fr = 0.02 + 0.98 * pow( 1.0 - clamp( dot( f1LV, f1H ), 0.0, 1.0 ), 5.0 );`,
      `    f1Glint += uWetLampColor[ ${i} ] * ( f1Dg * f1Fr / ( 4.0 * f1LNV * f1D2 ) );`,
      `  }`,
      `}`
    );
  }
  return blocks.join('\n');
}

const puddleShoreGlsl = (lvl) => `max( 1.02 - 0.45 * ${lvl}, 1.20 - 5.20 * ${lvl} )`;
const wetPatchedMaterials = new WeakSet();

/**
 * Patches asphalt or pit-lane `MeshStandardMaterial` / `MeshPhysicalMaterial` with:
 * - World-space stochastic detail (`SurfaceDetailShader`) + `uSurfaceMotion`
 * - 2D racing line rubber groove + braking intensification (`mask`)
 * - Topographic puddles, glossy film, animated raindrop rings, cubic reflection probe,
 *   night floodlight streaks and car drying wakes.
 *
 * @param {THREE.Material} material
 * @param {ReturnType<typeof createTrackAsphaltMask>} mask
 * @param {{ isPitLane?: boolean, hasTrackMeta?: boolean }} [opts]
 * @returns {boolean}
 */
export function applyAsphaltSheenAndWet(material, mask, opts = {}) {
  if (!material || !mask || wetPatchedMaterials.has(material)) {
    return false;
  }
  wetPatchedMaterials.add(material);

  const isPitLane = Boolean(opts.isPitLane);
  const hasTrackMeta = opts.hasTrackMeta !== undefined ? Boolean(opts.hasTrackMeta) : !isPitLane;
  const surfaceKind = isPitLane ? 'pit_asphalt' : 'asphalt';
  const uniforms = {
    uRubberMask: { value: mask.texture },
    uMaskMin: { value: mask.worldMin },
    uMaskSize: { value: mask.worldSize },
    uIsPitLane: { value: isPitLane ? 1.0 : 0.0 },
    ...getSurfaceDetailUniforms(surfaceKind),
    ...asphaltWetUniforms,
  };

  const cacheTag = isPitLane ? 'asphalt_sheen_pit_v2' : 'asphalt_sheen_v2';
  const wakeLoopGlsl = buildUnrolledWakeSumGlsl();
  const wetLampGlsl = buildUnrolledWetLampGlsl();

  chainMaterialOnBeforeCompile(material, cacheTag, (shader) => {
    Object.assign(shader.uniforms, uniforms);

    if (shader.vertexShader.includes('#include <common>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        hasTrackMeta
          ? '#include <common>\nattribute vec3 aTrackMeta;\nvarying vec3 vF1AsphWorld;\nvarying vec2 vF1AsphUv;\nvarying vec3 vF1TrackMeta;'
          : '#include <common>\nvarying vec3 vF1AsphWorld;\nvarying vec2 vF1AsphUv;'
      );
    }
    if (shader.vertexShader.includes('#include <worldpos_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        {
          vec4 f1Aw = vec4( transformed, 1.0 );
          #ifdef USE_BATCHING
            f1Aw = batchingMatrix * f1Aw;
          #endif
          #ifdef USE_INSTANCING
            f1Aw = instanceMatrix * f1Aw;
          #endif
          vF1AsphWorld = ( modelMatrix * f1Aw ).xyz;
          #ifdef USE_UV
            vF1AsphUv = uv;
          #else
            vF1AsphUv = vec2( 0.0 );
          #endif
          ${hasTrackMeta ? 'vF1TrackMeta = aTrackMeta;' : ''}
        }`
      );
    }

    if (shader.fragmentShader.includes('#include <common>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uRubberMask;
        uniform vec2 uMaskMin;
        uniform vec2 uMaskSize;
        uniform float uIsPitLane;
        uniform float uSdQuality;
        uniform sampler2D uSdMap;
        uniform vec4 uSdLook;
        uniform vec2 uSdFade;
        uniform float uAsphaltDetail;
        uniform float uPuddleQuality;
        uniform float uWetness;
        uniform float uLineWetness;
        uniform float uRainIntensity;
        uniform float uWetTime;
        uniform float uWaterLevel;
        uniform float uLineWaterLevel;
        uniform samplerCube uWetProbe;
        uniform float uWetProbeOn;
        uniform vec3 uWetProbePos;
        uniform float uWetProbeLod;
        uniform float uWetProbeIntensity;
        uniform vec4 uWetLampPos[ ${WET_LAMP_SLOTS} ];
        uniform vec3 uWetLampColor[ ${WET_LAMP_SLOTS} ];
        uniform float uWetLampCount;
        uniform vec4 uWakeTrail[ ${WET_WAKE_SLOTS} ];
        uniform float uWakeCount;
        varying vec3 vF1AsphWorld;
        varying vec2 vF1AsphUv;
        ${hasTrackMeta ? 'varying vec3 vF1TrackMeta;' : ''}
        ${WORLD_NOISE_AND_RIPPLE_GLSL}
        ${SURFACE_DETAIL_GLSL}`
      );
    }

    if (shader.fragmentShader.includes('#include <roughnessmap_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `
        vec2 f1MaskUv = ( vF1AsphWorld.xz - uMaskMin ) / max( uMaskSize, vec2( 1.0 ) );
        float f1InMask = step( 0.0, f1MaskUv.x ) * step( f1MaskUv.x, 1.0 ) * step( 0.0, f1MaskUv.y ) * step( f1MaskUv.y, 1.0 );
        vec4 f1Mask = texture2D( uRubberMask, clamp( f1MaskUv, 0.0, 1.0 ) ) * f1InMask;
        vec3 f1Meta = ${hasTrackMeta ? 'clamp( vF1TrackMeta, 0.0, 1.0 )' : 'vec3( 0.0 )'};
        float f1Rubber = uIsPitLane > 0.5 ? 0.0 : clamp( max( f1Meta.x, f1Mask.r * 0.65 ), 0.0, 1.0 );
        float f1Braking = uIsPitLane > 0.5 ? 0.0 : f1Meta.y;
        float f1EdgeDust = uIsPitLane > 0.5 ? 0.0 : f1Meta.z;

        // Macro-scale (16-22 m) tonal variation, paving machine seam & wear patches (zero tiling)
        float f1MacroTone = f1WetNoise( vF1AsphWorld.xz / 19.0 ) * 0.62 + f1WetNoise( vF1AsphWorld.xz / 8.7 + vec2( 11.3, -7.1 ) ) * 0.38;
        float f1WearPatch = smoothstep( 0.15, 0.75, 0.5 + 0.5 * f1WetNoise( vF1AsphWorld.xz / 16.5 + vec2( -4.2, 19.8 ) ) );
        float f1PaveSeam = uIsPitLane > 0.5 ? 0.0 : ( 1.0 - smoothstep( 0.0, 0.035, abs( fract( vF1AsphUv.x * 1.5 + 0.5 ) - 0.5 ) ) ) * 0.35;

        // Longitudinal braking-zone rubber marks before corners
        float f1BrakeMark = 0.0;
        if ( f1Braking > 0.01 ) {
          float f1TrackLane = 0.5 + 0.5 * sin( vF1AsphUv.x * 26.0 + f1WetNoise( vec2( vF1AsphUv.y * 0.4, vF1AsphUv.x * 2.0 ) ) * 1.4 );
          float f1BrakeStreak = 0.55 + 0.45 * f1WetNoise( vec2( vF1AsphUv.x * 14.0, vF1AsphUv.y * 0.75 ) );
          f1BrakeMark = f1Braking * clamp( f1TrackLane * f1BrakeStreak, 0.0, 1.0 );
        }

        // Track-edge dust & marbles grain near white boundary lines
        float f1Marbles = 0.0;
        if ( f1EdgeDust > 0.01 ) {
          float f1Granule = smoothstep( 0.25, 0.85, 0.5 + 0.5 * f1WetNoise( vF1AsphWorld.xz / 0.55 ) );
          f1Marbles = f1EdgeDust * f1Granule;
        }

        float f1BaseDryRough = uIsPitLane > 0.5 ? max( roughness, 0.82 ) : ${DRY_ROUGHNESS.toFixed(2)};
        float f1LineRough = mix( f1BaseDryRough, max( 0.74, ${RUBBER_ROUGHNESS.toFixed(2)} ), f1Rubber );
        float f1EdgeMix = f1EdgeDust * ( 1.0 - f1Rubber * 0.75 );
        float roughnessFactor = mix( f1LineRough, ${EDGE_DUST_ROUGHNESS.toFixed(2)}, f1EdgeMix );
        roughnessFactor = clamp( roughnessFactor - 0.04 * f1BrakeMark + 0.045 * f1MacroTone - 0.03 * f1WearPatch, 0.70, 0.98 );
        #ifdef USE_ROUGHNESSMAP
          roughnessFactor *= mix( 1.0, texture2D( roughnessMap, vRoughnessMapUv ).g, 0.22 );
        #endif

        // Micro-scale (1.8 m) world-space 2-tap stochastic aggregate + anisotropic speed blur
        vec3 f1Sd = vec3( 0.0 );
        float f1SdFade = 0.0;
        if ( uSdQuality > 0.5 ) {
          vec2 f1SdUv = vF1AsphWorld.xz / uSdLook.x;
          vec2 f1SdDx = dFdx( f1SdUv );
          vec2 f1SdDy = dFdy( f1SdUv );
          f1SdFade = ( 1.0 - smoothstep( uSdLook.w, uSdFade.x, length( vViewPosition ) ) ) * F1_SD_AA( f1SdDx, f1SdDy );
          if ( f1SdFade > 0.0 && ( uSurfaceMotion.x != 0.0 || uSurfaceMotion.y != 0.0 ) ) {
            vec2 f1SdM = uSurfaceMotion / uSdLook.x;
            f1SdStreak( f1SdDx, f1SdDy, f1SdM );
            f1SdFade *= F1_SD_MOTION_FADE( f1SdM );
          }
          if ( f1SdFade > 0.0 ) {
            f1Sd = f1SdSample( uSdMap, f1SdUv, f1SdDx, f1SdDy, f1SdCell( f1SdUv ) ) * f1SdFade;
            float f1SdSwing = 2.0 * uSdLook.z * ( 1.0 - 0.55 * f1Rubber );
            roughnessFactor = clamp( roughnessFactor * ( 1.0 + f1SdSwing * f1Sd.z ), 0.68, 0.98 );
            diffuseColor.rgb *= 1.0 - 2.0 * uSdFade.y * ( 1.0 - 0.5 * f1Rubber ) * clamp( f1Sd.z, -0.5, 0.5 );
          }
        }

        diffuseColor.rgb *= 1.0 + 0.075 * f1MacroTone - 0.055 * f1PaveSeam;
        diffuseColor.rgb *= mix( 1.0, ${RUBBER_ALBEDO.toFixed(2)}, f1Rubber );
        diffuseColor.rgb *= mix( 1.0, ${BRAKING_ALBEDO.toFixed(2)}, f1BrakeMark * 0.85 );
        diffuseColor.rgb *= mix( 1.0, ${EDGE_DUST_ALBEDO.toFixed(2)}, f1EdgeDust * ( 1.0 - f1Rubber * 0.8 ) );
        diffuseColor.rgb *= 1.0 - 0.16 * f1Marbles;

        float f1WetRaw = mix( uWetness, uLineWetness, f1Rubber );
        float f1Wet = 0.0;
        float f1Mirror = 0.0;
        float f1Film = 0.0;
        float f1PuddleMask = 0.0;
        if ( f1WetRaw > 0.001 ) {
          float f1CarWake = 0.0;
          ${wakeLoopGlsl}
          f1CarWake = clamp( f1CarWake, 0.0, 0.85 );

          float f1Broad = f1WetNoise( vF1AsphWorld.xz / 9.0 );
          float f1Fine = uAsphaltDetail > 0.5 ? f1WetNoise( vF1AsphWorld.xz / 2.3 ) : 0.0;
          f1Wet = clamp( f1WetRaw * ( 1.0 + ( 0.22 * f1Broad + 0.08 * f1Fine ) * ( 1.0 - f1WetRaw ) ), 0.0, 1.0 );
          f1Wet = clamp( f1Wet * ( 1.0 - 0.42 * f1CarWake ), 0.0, 1.0 );

          float f1Level = mix( uWaterLevel, uLineWaterLevel, f1Rubber ) * ( 1.0 - 0.82 * f1CarWake );
          f1Film = smoothstep( 0.0, 0.55, f1Level );
          float f1Relief = f1Mask.g + 0.16 * f1Broad + 0.07 * f1Fine;
          float f1Shore = ${puddleShoreGlsl('f1Level')};
          f1PuddleMask = ( f1Level > 0.001 && uPuddleQuality > 0.5 )
            ? smoothstep( f1Shore, f1Shore + 0.04, f1Relief )
            : 0.0;

          float f1Swept = f1Rubber * smoothstep( ${DRYING_LINE_GAP[0].toFixed(2)}, ${DRYING_LINE_GAP[1].toFixed(2)}, max( 0.0, uWetness - uLineWetness ) );
          float f1Soak = smoothstep( 0.0, 0.6, f1Wet ) * ( 1.0 - ${DRYING_LINE_LIGHTEN.toFixed(2)} * f1Swept );

          float f1Luma = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
          diffuseColor.rgb = max( mix( vec3( f1Luma ), diffuseColor.rgb, 1.0 + 0.28 * f1Soak ), 0.0 );
          diffuseColor.rgb *= mix( 1.0, ${WET_ALBEDO.toFixed(2)}, f1Soak ) * mix( 1.0, 0.82, f1PuddleMask );

          float f1WetRough = mix( roughnessFactor, ${DAMP_ROUGHNESS.toFixed(2)}, f1Soak );
          f1WetRough = mix( f1WetRough, ${FILM_ROUGHNESS.toFixed(2)} + 0.04 * uRainIntensity, f1Film * f1Soak );
          roughnessFactor = mix( f1WetRough, ${PUDDLE_ROUGHNESS.toFixed(3)} + 0.03 * uRainIntensity, f1PuddleMask );
          f1Mirror = smoothstep( 0.05, 0.58, f1Wet ) * ( 1.0 - ${DRYING_LINE_DULL.toFixed(2)} * f1Swept ) * ( 1.0 - 0.55 * f1CarWake );
        }`
      );
    }

    if (shader.fragmentShader.includes('#include <normal_fragment_maps>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 f1Foot2 = fwidth( vF1AsphWorld.xz );
        float f1Foot = max( f1Foot2.x, f1Foot2.y );
        if ( f1WetRaw > 0.001 ) {
          normal = normalize( mix( normal, nonPerturbedNormal, clamp( 0.90 * f1PuddleMask + 0.45 * f1Film * f1Wet, 0.0, 1.0 ) ) );
        }
        if ( uSdQuality > 0.5 && f1SdFade > 0.0 ) {
          float f1DryNormMod = mix( 1.0, 0.68, f1Rubber ) * ( 1.0 + 0.30 * f1EdgeDust );
          vec2 f1SdS = f1Sd.xy * uSdLook.y * f1DryNormMod * mix( 1.0, 0.04, f1PuddleMask ) * mix( 1.0, 0.16, f1Film * f1Wet );
          normal = normalize( normal + mat3( viewMatrix ) * vec3( f1SdS.x, 0.0, f1SdS.y ) );
        }
        if ( uAsphaltDetail > 0.5 && uRainIntensity > 0.01 && f1WetRaw > 0.001 ) {
          float f1RippleW = uRainIntensity * ( f1PuddleMask + ( uPuddleQuality > 1.5 ? 0.4 * f1Film * f1Wet * ( 1.0 - f1PuddleMask ) : 0.0 ) );
          float f1RippleFade = 1.0 - smoothstep( 0.012, 0.032, f1Foot );
          if ( f1RippleW * f1RippleFade > 0.01 ) {
            vec2 f1Slope = f1Ripples( vF1AsphWorld.xz, uWetTime, uRainIntensity, uPuddleQuality ) * ( f1RippleW * f1RippleFade );
            normal = normalize( normal - mat3( viewMatrix ) * vec3( f1Slope.x, 0.0, f1Slope.y ) );
          }
        }`
      );
    }

    if (shader.fragmentShader.includes('#include <lights_fragment_maps>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
        #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
          if ( f1WetRaw <= 0.001 ) {
            float f1DrySheen = mix( 0.22, 0.36, f1Rubber ) * mix( 1.0, 0.55, f1EdgeDust );
            radiance *= f1DrySheen;
          }
          if ( f1Mirror > 0.0 && uWetProbeOn > 0.5 ) {
            vec3 f1V = normalize( cameraPosition - vF1AsphWorld );
            vec3 f1N = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
            vec3 f1R = reflect( -f1V, f1N );
            f1R.y = max( f1R.y, 0.0 );
            vec3 f1P = vF1AsphWorld - uWetProbePos;
            float f1B = dot( f1P, f1R );
            float f1C = dot( f1P, f1P ) - ${(WET_PROBE_RADIUS_M * WET_PROBE_RADIUS_M).toFixed(1)};
            vec3 f1Dir = f1C < 0.0 ? f1P + ( sqrt( max( 0.0, f1B * f1B - f1C ) ) - f1B ) * f1R : f1R;
            float f1Rgh = material.roughness;
            f1Dir = mix( normalize( f1Dir ), f1N, f1Rgh * f1Rgh * f1Rgh * f1Rgh );
            vec3 f1Probe = textureLod( uWetProbe, f1Dir, uWetProbeLod * f1Rgh * ( 2.0 - f1Rgh ) ).rgb * uWetProbeIntensity;
            radiance = mix( radiance, f1Probe, f1Mirror );
          }
        #endif`
      );
    }

    if (shader.fragmentShader.includes('#include <lights_fragment_end>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#if defined( RE_IndirectSpecular )
          if ( f1WetRaw <= 0.001 ) {
            reflectedLight.directSpecular *= mix( 0.35, 0.55, f1Rubber );
          } else if ( f1Mirror > 0.0 && uWetLampCount > 0.5 ) {
            vec3 f1LV = normalize( cameraPosition - vF1AsphWorld );
            vec3 f1LN = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
            float f1LNV = max( dot( f1LN, f1LV ), 0.08 );
            vec3 f1LT = f1LV - f1LN * dot( f1LV, f1LN );
            f1LT = dot( f1LT, f1LT ) > 1e-8 ? normalize( f1LT ) : vec3( 1.0, 0.0, 0.0 );
            vec3 f1LBt = cross( f1LN, f1LT );
            float f1LA = max( material.roughness * material.roughness, 0.002 );
            vec3 f1Glint = vec3( 0.0 );
            ${wetLampGlsl}
            reflectedLight.directSpecular += f1Glint * f1Mirror;
          }
        #endif
        #include <lights_fragment_end>`
      );
    }
  });

  return true;
}

/**
 * Lightweight rolling CubeCamera reflection probe centered near the player car in wet conditions.
 * Updates one cube face every two frames (full environment refresh every 12 frames = ~5 Hz at 60 FPS)
 * so puddles reflect surrounding trackside structures, trees, gantries and floodlights without stalls.
 */
export class WetReflectionProbe {
  constructor(size = 128, frameInterval = 2) {
    this._size = size;
    this._frameInterval = Math.max(1, Math.min(8, Math.round(frameInterval || 2)));
    this._renderTarget = null;
    this._cubeCamera = null;
    this._faceIndex = 0;
    this._frameTick = 0;
    this._completedFaces = 0;
    this._ready = false;
    this._visScratch = [];
  }

  configure(size = 128, frameInterval = 2) {
    const clampedSize = Math.max(32, Math.min(256, Math.round(size || 128)));
    const clampedInterval = Math.max(1, Math.min(8, Math.round(frameInterval || 2)));
    this._frameInterval = clampedInterval;
    if (clampedSize !== this._size) {
      this._size = clampedSize;
      if (this._renderTarget) {
        this.disable();
        this._renderTarget.dispose();
        this._renderTarget = null;
        this._cubeCamera = null;
      }
    }
  }

  _ensureInit() {
    if (this._renderTarget || typeof document === 'undefined') return Boolean(this._renderTarget);
    this._renderTarget = new THREE.WebGLCubeRenderTarget(this._size, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    this._cubeCamera = new THREE.CubeCamera(0.8, 900, this._renderTarget);
    return true;
  }

  /**
   * Captures at most one face every `_frameInterval` frames while in wet weather.
   */
  update(renderer, scene, focusPos, { hideObjects = [], intensity = 1.0 } = {}) {
    if (!renderer || !scene || !focusPos || !this._ensureInit()) return;

    this._frameTick++;
    if (this._frameTick % this._frameInterval !== 0 && this._ready) {
      asphaltWetUniforms.uWetProbePos.value.copy(focusPos);
      asphaltWetUniforms.uWetProbeIntensity.value = Number.isFinite(intensity) ? intensity : 1.0;
      return;
    }

    const cubeCam = this._cubeCamera;
    const rt = this._renderTarget;
    cubeCam.position.set(focusPos.x, (focusPos.y ?? 0) + 1.35, focusPos.z);
    cubeCam.updateMatrixWorld();

    if (cubeCam.coordinateSystem !== renderer.coordinateSystem) {
      cubeCam.coordinateSystem = renderer.coordinateSystem;
      cubeCam.updateCoordinateSystem();
    }

    const face = this._faceIndex;
    const faceCam = cubeCam.children[face];
    if (!faceCam) return;

    // Prevent WebGL2 feedback loop + capture linear radiance without expensive shadow re-rendering
    const prevProbeOn = asphaltWetUniforms.uWetProbeOn.value;
    const prevShadowEnabled = renderer.shadowMap.enabled;
    const prevToneMapping = renderer.toneMapping;
    const prevTarget = renderer.getRenderTarget();
    const prevCubeFace = renderer.getActiveCubeFace();
    const prevMip = renderer.getActiveMipmapLevel();
    const prevMipAuto = rt.texture.mipmapsAutoUpdate;

    asphaltWetUniforms.uWetProbeOn.value = 0;
    renderer.shadowMap.enabled = false;
    renderer.toneMapping = THREE.NoToneMapping;

    this._visScratch.length = 0;
    for (let i = 0; i < hideObjects.length; i++) {
      const obj = hideObjects[i];
      if (obj) {
        this._visScratch.push(obj.visible);
        obj.visible = false;
      } else {
        this._visScratch.push(false);
      }
    }

    try {
      rt.texture.mipmapsAutoUpdate = face === 5;
      renderer.setRenderTarget(rt, face, 0);
      renderer.render(scene, faceCam);
    } finally {
      rt.texture.mipmapsAutoUpdate = prevMipAuto;
      for (let i = 0; i < hideObjects.length; i++) {
        const obj = hideObjects[i];
        if (obj) obj.visible = this._visScratch[i];
      }
      renderer.setRenderTarget(prevTarget, prevCubeFace, prevMip);
      renderer.toneMapping = prevToneMapping;
      renderer.shadowMap.enabled = prevShadowEnabled;
    }

    this._completedFaces++;
    this._faceIndex = (face + 1) % 6;
    if (this._completedFaces >= 6) {
      this._ready = true;
    }

    if (this._ready) {
      const maxLod = Math.max(2, Math.log2(this._size) - 1);
      setAsphaltWetProbe(rt.texture, cubeCam.position, intensity, maxLod);
    } else {
      asphaltWetUniforms.uWetProbeOn.value = prevProbeOn;
    }
  }

  disable() {
    this._faceIndex = 0;
    this._completedFaces = 0;
    this._ready = false;
    asphaltWetUniforms.uWetProbeOn.value = 0;
  }

  dispose() {
    this.disable();
    this._renderTarget?.dispose?.();
    this._renderTarget = null;
    this._cubeCamera = null;
  }
}

#!/usr/bin/env node
/**
 * Optimizes & geometrically fixes the 2 new GT3 `.glb` vehicles in `VETTURE .glb/vetture_3/`:
 *   1. `2022_full_carbon_bmw_m4_gt3_g82.glb` -> `public/assets/3d/cars/bmw_m4_gt3_carbon_2022.glb`
 *      - Straightens pre-steered front wheels (`fl` ~17.7°, `fr` ~21.1°) onto symmetrical front axle
 *      - Straightens pre-rotated steering wheel (~20.8° roll) around its true column axis
 *      - Simplifies 609k -> ~260k tris, WebP textures + Draco (`quantizeTexcoord: 0`)
 *   2. `corvette_c8r_gt3-tf_sport.glb` -> `public/assets/3d/cars/corvette_c8r_gt3_tf_sport.glb`
 *      - Compresses uncompressed 2048px PNG textures -> crisp WebP + Draco (`quantizeTexcoord: 0`)
 * Updates `public/assets/3d/manifest.json`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, draco, textureCompress, weld, simplify } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { rebuildManifestAndCredits } from './asset-catalog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(PROJECT_ROOT, 'VETTURE .glb', 'vetture_3');
const OUT_DIR = path.join(PROJECT_ROOT, 'public', 'assets', '3d', 'cars');

function countTris(doc) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      tris += idx ? idx.getCount() / 3 : pos ? pos.getCount() / 3 : 0;
    }
  }
  return Math.round(tris);
}

function stripDeadAttributes(doc) {
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      const usedUVs = new Set([0]);
      let hasNormalMap = false;
      if (mat) {
        for (const info of [
          mat.getBaseColorTextureInfo(),
          mat.getMetallicRoughnessTextureInfo(),
          mat.getNormalTextureInfo(),
          mat.getOcclusionTextureInfo(),
          mat.getEmissiveTextureInfo(),
        ]) {
          if (info) usedUVs.add(info.getTexCoord());
        }
        hasNormalMap = Boolean(mat.getNormalTexture());
      }
      for (const sem of prim.listSemantics()) {
        if (sem.startsWith('TEXCOORD_')) {
          const idx = Number(sem.slice(9));
          if (!usedUVs.has(idx)) prim.setAttribute(sem, null);
        } else if (sem === 'TANGENT' && !hasNormalMap) {
          prim.setAttribute(sem, null);
        }
      }
    }
  }
}

// --- 4x4 column-major matrix helpers ---
function mulMat4(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function invRigidOrUniformMat4(m) {
  // General 4x4 inverse via Gauss-Jordan (exact for Sketchfab scale/rot/trans matrices)
  const a = [
    [m[0], m[4], m[8], m[12], 1, 0, 0, 0],
    [m[1], m[5], m[9], m[13], 0, 1, 0, 0],
    [m[2], m[6], m[10], m[14], 0, 0, 1, 0],
    [m[3], m[7], m[11], m[15], 0, 0, 0, 1],
  ];
  for (let i = 0; i < 4; i++) {
    let pivot = i;
    for (let r = i + 1; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[pivot][i])) pivot = r;
    [a[i], a[pivot]] = [a[pivot], a[i]];
    const div = a[i][i];
    for (let c = 0; c < 8; c++) a[i][c] /= div;
    for (let r = 0; r < 4; r++) {
      if (r === i) continue;
      const f = a[r][i];
      for (let c = 0; c < 8; c++) a[r][c] -= f * a[i][c];
    }
  }
  return [
    a[0][4], a[1][4], a[2][4], a[3][4],
    a[0][5], a[1][5], a[2][5], a[3][5],
    a[0][6], a[1][6], a[2][6], a[3][6],
    a[0][7], a[1][7], a[2][7], a[3][7],
  ];
}

function applyPoint(p, m) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

function applyDir(v, m) {
  const x = m[0] * v[0] + m[4] * v[1] + m[8] * v[2];
  const y = m[1] * v[0] + m[5] * v[1] + m[9] * v[2];
  const z = m[2] * v[0] + m[6] * v[1] + m[10] * v[2];
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function rotateAroundAxis(v, axis, angleRad) {
  // Rodrigues' rotation formula
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const dot = axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2];
  const cross = [
    axis[1] * v[2] - axis[2] * v[1],
    axis[2] * v[0] - axis[0] * v[2],
    axis[0] * v[1] - axis[1] * v[0],
  ];
  return [
    v[0] * c + cross[0] * s + axis[0] * dot * (1 - c),
    v[1] * c + cross[1] * s + axis[1] * dot * (1 - c),
    v[2] * c + cross[2] * s + axis[2] * dot * (1 - c),
  ];
}

function collectWorldPrimitives(doc) {
  const list = [];
  const ident = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  function visit(node, parentMat) {
    const wm = mulMat4(parentMat, node.getMatrix());
    const mesh = node.getMesh();
    if (mesh) {
      for (const prim of mesh.listPrimitives()) {
        list.push({
          node,
          prim,
          matName: prim.getMaterial()?.getName() || '',
          wm,
          invWm: invRigidOrUniformMat4(wm),
        });
      }
    }
    for (const ch of node.listChildren()) visit(ch, wm);
  }
  for (const ch of doc.getRoot().listScenes()[0].listChildren()) visit(ch, ident);
  return list;
}

function straightenBmwM4Carbon(doc) {
  const prims = collectWorldPrimitives(doc);

  // 1. Measure exact rear wheel axle & front wheel pre-steer angles from EXT_RIM (highest precision)
  const tyreEntry = prims.find((e) => e.matName === 'EXT_Tyre.006');
  const rimEntry = prims.find((e) => e.matName === 'EXT_RIM');
  if (!tyreEntry || !rimEntry) return;

  const measureQuad = (entry, side) => {
    const pos = entry.prim.getAttribute('POSITION');
    const tmp = [0, 0, 0];
    const pts = [];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, tmp);
      const w = applyPoint(tmp, entry.wm);
      const k = (w[2] >= 0 ? 'f' : 'r') + (w[0] >= 0 ? 'l' : 'r');
      if (k === side) pts.push(w);
    }
    let cx = 0, cy = 0, cz = 0;
    for (const p of pts) { cx += p[0]; cy += p[1]; cz += p[2]; }
    cx /= pts.length; cy /= pts.length; cz /= pts.length;
    let sxx = 0, szz = 0, sxz = 0;
    for (const p of pts) {
      const dx = p[0] - cx, dz = p[2] - cz;
      sxx += dx * dx; szz += dz * dz; sxz += dx * dz;
    }
    const yawRad = 0.5 * Math.atan2(2 * sxz, szz - sxx);
    return { c: [cx, cy, cz], yawRad, n: pts.length };
  };

  const tFL = measureQuad(tyreEntry, 'fl');
  const tFR = measureQuad(tyreEntry, 'fr');
  const tRL = measureQuad(tyreEntry, 'rl');
  const tRR = measureQuad(tyreEntry, 'rr');
  const rFL = measureQuad(rimEntry, 'fl');
  const rFR = measureQuad(rimEntry, 'fr');

  // Target symmetrical front axle matching rear track/height & exact BMW M4 GT3 wheelbase midpoint
  const targetFrontX = (Math.abs(tRL.c[0]) + Math.abs(tRR.c[0])) * 0.5;
  const targetFrontY = (tRL.c[1] + tRR.c[1]) * 0.5;
  const targetFrontZ = (tFL.c[2] + tFR.c[2]) * 0.5;

  const wheelTargets = new Set(['EXT_Tyre.006', 'EXT_RIM', 'EXT_Disc', 'EXT_RIM_BLUR', 'EXT_RIM_BLUR_STATIC']);
  for (const entry of prims) {
    if (!wheelTargets.has(entry.matName)) continue;
    const pos = entry.prim.getAttribute('POSITION');
    const nrm = entry.prim.getAttribute('NORMAL');
    const tan = entry.prim.getAttribute('TANGENT');
    if (!pos) continue;
    const tmp = [0, 0, 0];
    const tmpN = [0, 0, 0];
    const tmpT = [0, 0, 0, 1];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, tmp);
      const w = applyPoint(tmp, entry.wm);
      if (w[2] <= 0.2) continue; // leave rear wheels untouched
      const isLeft = w[0] >= 0;
      const srcCenter = isLeft ? tFL.c : tFR.c;
      const dstCenter = isLeft
        ? [targetFrontX, targetFrontY, targetFrontZ]
        : [-targetFrontX, targetFrontY, targetFrontZ];
      const yaw = isLeft ? rFL.yawRad : rFR.yawRad;
      // Rotate around +Y by -yaw to un-steer (check sign: x' = x cos + z sin, z' = -x sin + z cos for +Y rot by θ;
      // since yaw = +atan2(2sxz, szz-sxx)/2 gives angle from +Z toward +X, we rotate by +yaw around +Y to cancel +X->+Z?
      // Wait: verify Rodrigues around [0,1,0]: cross([0,1,0], [0,0,1]) = [1,0,0]! So +yaw rotates +Z -> +X.
      // Thus -yaw rotates +X -> +Z, canceling positive yawDeg!)
      const rel = [w[0] - srcCenter[0], w[1] - srcCenter[1], w[2] - srcCenter[2]];
      const un = rotateAroundAxis(rel, [0, 1, 0], -yaw);
      const nw = [dstCenter[0] + un[0], dstCenter[1] + un[1], dstCenter[2] + un[2]];
      pos.setElement(i, applyPoint(nw, entry.invWm));

      if (nrm) {
        nrm.getElement(i, tmpN);
        const wn = applyDir(tmpN, entry.wm);
        const unN = rotateAroundAxis(wn, [0, 1, 0], -yaw);
        nrm.setElement(i, applyDir(unN, entry.invWm));
      }
      if (tan) {
        tan.getElement(i, tmpT);
        const wt = applyDir([tmpT[0], tmpT[1], tmpT[2]], entry.wm);
        const unT = rotateAroundAxis(wt, [0, 1, 0], -yaw);
        const lt = applyDir(unT, entry.invWm);
        tan.setElement(i, [lt[0], lt[1], lt[2], tmpT[3]]);
      }
    }
  }

  // Verify front wheel straightness after fix
  const checkFL = measureQuad(rimEntry, 'fl');
  const checkFR = measureQuad(rimEntry, 'fr');
  const checkTFL = measureQuad(tyreEntry, 'fl');
  const checkTFR = measureQuad(tyreEntry, 'fr');
  console.log(`[BMW fix] Front wheel yaw: FL ${(rFL.yawRad * 180 / Math.PI).toFixed(2)}° -> ${(checkFL.yawRad * 180 / Math.PI).toFixed(2)}°, FR ${(rFR.yawRad * 180 / Math.PI).toFixed(2)}° -> ${(checkFR.yawRad * 180 / Math.PI).toFixed(2)}°`);
  console.log(`[BMW fix] Tyre FL c=[${checkTFL.c.map((v) => v.toFixed(3)).join(',')}] FR c=[${checkTFR.c.map((v) => v.toFixed(3)).join(',')}]`);

  // 2. Straighten steering wheel (~+20.6° pre-rolled around tilted steering column)
  const steerMats = new Set(['INT_Steer_Carbon_Forged', 'INT_Steer', 'LED_STEER_0', 'BTN_STTER']);
  const carbonEntry = prims.find((e) => e.matName === 'INT_Steer_Carbon_Forged');
  const btnEntry = prims.find((e) => e.matName === 'BTN_STTER');
  const ledEntry = prims.find((e) => e.matName === 'LED_STEER_0');
  const displayEntry = prims.find((e) => e.matName === 'DISPLAY');

  const computeCenterAndAxis = (entries) => {
    const pts = [];
    for (const entry of entries) {
      const pos = entry.prim.getAttribute('POSITION');
      const tmp = [0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, tmp);
        pts.push(applyPoint(tmp, entry.wm));
      }
    }
    let cx = 0, cy = 0, cz = 0;
    for (const p of pts) { cx += p[0]; cy += p[1]; cz += p[2]; }
    cx /= pts.length; cy /= pts.length; cz /= pts.length;
    let C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const p of pts) {
      const d = [p[0] - cx, p[1] - cy, p[2] - cz];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j];
    }
    let V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let iter = 0; iter < 30; iter++) {
      let p = 0, q = 1, mx = Math.abs(C[0][1]);
      if (Math.abs(C[0][2]) > mx) { p = 0; q = 2; mx = Math.abs(C[0][2]); }
      if (Math.abs(C[1][2]) > mx) { p = 1; q = 2; mx = Math.abs(C[1][2]); }
      if (mx < 1e-12) break;
      const phi = 0.5 * Math.atan2(2 * C[p][q], C[q][q] - C[p][p]);
      const c = Math.cos(phi), s = Math.sin(phi);
      const app = C[p][p], aqq = C[q][q], apq = C[p][q];
      C[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
      C[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
      C[p][q] = C[q][p] = 0;
      for (let r = 0; r < 3; r++) if (r !== p && r !== q) {
        const crp = C[r][p], crq = C[r][q];
        C[r][p] = C[p][r] = c * crp - s * crq;
        C[r][q] = C[q][r] = s * crp + c * crq;
      }
      for (let r = 0; r < 3; r++) {
        const vrp = V[r][p], vrq = V[r][q];
        V[r][p] = c * vrp - s * vrq;
        V[r][q] = s * vrp + c * vrq;
      }
    }
    let minIdx = 0;
    if (C[1][1] < C[minIdx][minIdx]) minIdx = 1;
    if (C[2][2] < C[minIdx][minIdx]) minIdx = 2;
    let maxIdx = 0;
    if (C[1][1] > C[maxIdx][maxIdx]) maxIdx = 1;
    if (C[2][2] > C[maxIdx][maxIdx]) maxIdx = 2;
    let n = [V[0][minIdx], V[1][minIdx], V[2][minIdx]];
    if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
    let u = [V[0][maxIdx], V[1][maxIdx], V[2][maxIdx]];
    if (u[0] < 0) u = [-u[0], -u[1], -u[2]];
    return { c: [cx, cy, cz], n, u };
  };

  if (carbonEntry && btnEntry && ledEntry) {
    const faceInfo = computeCenterAndAxis([ledEntry, btnEntry]);
    const carbInfo = computeCenterAndAxis([carbonEntry]);
    const dispCenter = displayEntry ? computeCenterAndAxis([displayEntry]).c : [0.310, 0.846, 0.350];

    // Rotation axis is perpendicular to steering wheel plane; find exact angle that brings u[1] -> 0
    // Test roll around faceInfo.n (points toward +Z forward)
    const axis = faceInfo.n;
    const pivot = [dispCenter[0], (carbInfo.c[1] + faceInfo.c[1]) * 0.5, carbInfo.c[2]];

    // Search best angle in [-35°, +35°] that minimizes |rotatedU[1]| for both carbon and led+btn
    let bestAngle = 0;
    let bestErr = Infinity;
    for (let deg = -35; deg <= 35; deg += 0.05) {
      const rad = (deg * Math.PI) / 180;
      const ru1 = rotateAroundAxis(carbInfo.u, axis, rad);
      const ru2 = rotateAroundAxis(faceInfo.u, axis, rad);
      const err = Math.abs(ru1[1]) + Math.abs(ru2[1]);
      if (err < bestErr) { bestErr = err; bestAngle = rad; }
    }

    // Apply rotation to all steering wheel parts + steering-face INT_DECALS vertices
    const decalsEntry = prims.find((e) => e.matName === 'INT_DECALS');
    const netEntry = prims.find((e) => e.matName === 'INT_NET');

    const applySteerRot = (entry, filterFn = null) => {
      if (!entry) return 0;
      const pos = entry.prim.getAttribute('POSITION');
      const nrm = entry.prim.getAttribute('NORMAL');
      const tan = entry.prim.getAttribute('TANGENT');
      const tmp = [0, 0, 0], tmpN = [0, 0, 0], tmpT = [0, 0, 0, 1];
      let moved = 0;
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, tmp);
        const w = applyPoint(tmp, entry.wm);
        if (filterFn && !filterFn(w)) continue;
        const rel = [w[0] - pivot[0], w[1] - pivot[1], w[2] - pivot[2]];
        const un = rotateAroundAxis(rel, axis, bestAngle);
        pos.setElement(i, applyPoint([pivot[0] + un[0], pivot[1] + un[1], pivot[2] + un[2]], entry.invWm));
        if (nrm) {
          nrm.getElement(i, tmpN);
          const wn = applyDir(tmpN, entry.wm);
          nrm.setElement(i, applyDir(rotateAroundAxis(wn, axis, bestAngle), entry.invWm));
        }
        if (tan) {
          tan.getElement(i, tmpT);
          const wt = applyDir([tmpT[0], tmpT[1], tmpT[2]], entry.wm);
          const lt = applyDir(rotateAroundAxis(wt, axis, bestAngle), entry.invWm);
          tan.setElement(i, [lt[0], lt[1], lt[2], tmpT[3]]);
        }
        moved++;
      }
      return moved;
    };

    for (const entry of prims) {
      if (steerMats.has(entry.matName)) applySteerRot(entry);
    }
    const movedDecals = applySteerRot(decalsEntry, (w) => w[0] > 0.14 && w[0] < 0.46 && w[1] > 0.64 && w[1] < 0.90 && w[2] > -0.01 && w[2] < 0.09);
    const movedNet = applySteerRot(netEntry, (w) => w[0] > 0.25 && w[0] < 0.38 && w[1] > 0.68 && w[1] < 0.78 && w[2] > 0.04 && w[2] < 0.12);

    // Also un-skew steering plane normal so it is cleanly pitched without side yaw
    const postCarb = computeCenterAndAxis([carbonEntry]);
    const postFace = computeCenterAndAxis([ledEntry, btnEntry]);
    console.log(`[BMW fix] Steering un-roll: ${(bestAngle * 180 / Math.PI).toFixed(2)}° around n=[${axis.map((v) => v.toFixed(3)).join(',')}] (pivot=[${pivot.map((v) => v.toFixed(3)).join(',')}])`);
    console.log(`[BMW fix] Post roll: carbon ${(Math.atan2(postCarb.u[1], postCarb.u[0]) * 180 / Math.PI).toFixed(2)}°, led+btn ${(Math.atan2(postFace.u[1], postFace.u[0]) * 180 / Math.PI).toFixed(2)}°, moved decals=${movedDecals} net=${movedNet}`);
  }
}

const CARS = [
  {
    src: '2022_full_carbon_bmw_m4_gt3_g82.glb',
    dest: 'bmw_m4_gt3_carbon_2022.glb',
    maxTris: 260000,
    error: 0.0025,
    lockBorder: true,
    preserveMats: ['EXT_Carpaint_Inst', 'EXT_Decals', 'DISPLAY', 'INT_Steer', 'INT_Steer_Carbon_Forged', 'BTN_STTER', 'LED_STEER_0', 'EXT_Banner'],
    postLoad: straightenBmwM4Carbon,
  },
  {
    src: 'corvette_c8r_gt3-tf_sport.glb',
    dest: 'corvette_c8r_gt3_tf_sport.glb',
    maxTris: 240000,
    error: 0.0025,
    lockBorder: true,
    preserveMats: ['BODY', 'INTERIOR', 'COCKPIT', 'TIRE'],
  },
];

async function main() {
  await MeshoptSimplifier.ready;
  const [decoder, encoder] = await Promise.all([
    draco3d.createDecoderModule(),
    draco3d.createEncoderModule(),
  ]);
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'draco3d.decoder': decoder,
      'draco3d.encoder': encoder,
    });

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const onlySet = new Set(process.argv.slice(2));

  for (const spec of CARS) {
    if (onlySet.size > 0 && !onlySet.has(spec.dest) && !onlySet.has(spec.dest.replace(/\.glb$/, ''))) continue;
    const srcPath = path.join(SRC_DIR, spec.src);
    const destPath = path.join(OUT_DIR, spec.dest);
    if (!fs.existsSync(srcPath)) {
      console.warn(`[skip] Non trovato: ${srcPath}`);
      continue;
    }
    const srcStat = fs.statSync(srcPath);
    const doc = await io.read(srcPath);
    if (typeof spec.postLoad === 'function') {
      spec.postLoad(doc);
    }
    const origTris = countTris(doc);
    stripDeadAttributes(doc);

    const savedTextures = new Map();
    const preserveSet = new Set(spec.preserveMats);
    for (const mat of doc.getRoot().listMaterials()) {
      if (!preserveSet.has(mat.getName())) continue;
      const tex = mat.getBaseColorTexture?.();
      const rawImg = tex?.getImage?.();
      if (tex && rawImg) {
        savedTextures.set(mat.getName(), { bytes: Buffer.from(rawImg) });
      }
    }

    const transforms = [
      dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE] }),
      prune({ keepAttributes: true, keepLeaves: true }),
      textureCompress({
        encoder: sharp,
        targetFormat: 'webp',
        resize: [1024, 1024],
        quality: 84,
      }),
    ];

    if (origTris > spec.maxTris) {
      const ratio = Math.max(0.25, Math.min(0.88, spec.maxTris / Math.max(1, origTris)));
      transforms.push(
        weld(),
        simplify({
          simplifier: MeshoptSimplifier,
          ratio,
          error: spec.error ?? 0.0025,
          lockBorder: spec.lockBorder ?? true,
        })
      );
    }

    transforms.push(draco({ method: 'edgebreaker', quantizeTexcoord: 0 }));

    await doc.transform(...transforms);

    for (const [matName, info] of savedTextures.entries()) {
      const mat = doc.getRoot().listMaterials().find((m) => m.getName() === matName);
      const tex = mat?.getBaseColorTexture?.();
      if (!tex) continue;
      try {
        const meta = await sharp(info.bytes).metadata();
        let pipeline = sharp(info.bytes);
        if ((meta.width || 0) > 2048 || (meta.height || 0) > 2048) {
          pipeline = pipeline.resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true });
        }
        const hasAlpha = Boolean(meta.hasAlpha);
        const crispWebp = await pipeline
          .webp(hasAlpha ? { quality: 92, alphaQuality: 98, effort: 4 } : { quality: 90, effort: 4 })
          .toBuffer();
        tex.setImage(new Uint8Array(crispWebp));
        tex.setMimeType('image/webp');
      } catch (err) {
        console.warn(`[warn] Texture ${matName} su ${spec.dest}:`, err.message);
      }
    }

    await io.write(destPath, doc);
    const destStat = fs.statSync(destPath);
    const newTris = countTris(doc);
    const beforeMB = (srcStat.size / 1048576).toFixed(2);
    const afterMB = (destStat.size / 1048576).toFixed(2);
    const savedPct = (((srcStat.size - destStat.size) / srcStat.size) * 100).toFixed(1);
    console.log(`[+] ${spec.dest}: ${beforeMB} MB -> ${afterMB} MB (-${savedPct}%), tris: ${origTris} -> ${newTris}, preserved: ${savedTextures.size}`);
  }

  const { manifestPath } = rebuildManifestAndCredits(PROJECT_ROOT);
  console.log(`[manifest] Aggiornato: ${manifestPath}`);
}

main().catch((err) => {
  console.error('[optimize-vetture3] Errore:', err);
  process.exit(1);
});

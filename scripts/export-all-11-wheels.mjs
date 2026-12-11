#!/usr/bin/env node
/**
 * Estrae tutti gli 11 volanti reali F1 2026 direttamente da `public/assets/3d/cars/<team>.glb`
 * usando l'esatta normalizzazione `buildTemplateFromGltfScene` di `CarModel3D.js`.
 *
 * Esporta nella directory target (`--out <dir>` o `SCRATCH_DIR`):
 *  - `wheels_11/wheel_<team>.obj` (coordinate locali SteeringWheelGroup Three.js)
 *  - `wheels_11/wheels_11_metrics.json` (misure 3D millimetriche barra manico + mensola/foro pollice)
 *  - `ref_cockpit_chassis.obj` (monoscocca Ferrari nello spazio SteeringWheelGroup per verifiche abitacolo)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { buildTemplateFromGltfScene } from '../src/cars/CarModel3D.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const ALL_11_TEAMS = [
  'ferrari',
  'mercedes',
  'mclaren',
  'red_bull',
  'aston_martin',
  'alpine',
  'audi',
  'cadillac',
  'haas',
  'racing_bulls',
  'williams',
];

function getOutDir() {
  const idx = process.argv.indexOf('--out');
  if (idx >= 0 && process.argv[idx + 1]) {
    return path.resolve(process.argv[idx + 1]);
  }
  if (process.env.F1_ARMS_SCRATCH_DIR) {
    return path.resolve(process.env.F1_ARMS_SCRATCH_DIR);
  }
  return path.resolve(PROJECT_ROOT, 'scratch');
}

async function createDracoIO() {
  const decoder = await draco3d.createDecoderModule();
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'draco3d.decoder': decoder });
}

async function loadGlbAsThreeGroup(io, absPath) {
  const doc = await io.read(absPath);
  const rootGroup = new THREE.Group();
  const scene = doc.getRoot().listScenes()[0];

  const convertNode = (node) => {
    const obj = new THREE.Group();
    obj.name = node.getName() || '';
    obj.position.fromArray(node.getTranslation());
    obj.quaternion.fromArray(node.getRotation());
    obj.scale.fromArray(node.getScale());

    const mesh = node.getMesh();
    if (mesh) {
      for (const prim of mesh.listPrimitives()) {
        const posAcc = prim.getAttribute('POSITION');
        if (!posAcc) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(posAcc.getArray()), 3));
        const normAcc = prim.getAttribute('NORMAL');
        if (normAcc) {
          geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normAcc.getArray()), 3));
        }
        const idxAcc = prim.getIndices();
        if (idxAcc) {
          const rawIdx = idxAcc.getArray();
          const idxArr = rawIdx instanceof Uint32Array ? new Uint32Array(rawIdx) : new Uint16Array(rawIdx);
          geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
        }
        const gltfMat = prim.getMaterial();
        const matName = gltfMat?.getName() || 'unnamed';
        const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, name: matName });
        const threeMesh = new THREE.Mesh(geo, mat);
        threeMesh.name = node.getName() || mesh.getName() || matName;
        obj.add(threeMesh);
      }
    }

    for (const child of node.listChildren()) {
      obj.add(convertNode(child));
    }
    return obj;
  };

  if (scene) {
    for (const rn of scene.listChildren()) {
      rootGroup.add(convertNode(rn));
    }
  }
  rootGroup.updateMatrixWorld(true);
  return rootGroup;
}

function writePartsToObj(parts, outPath, offset = [0, 0, 0], filterFn = null) {
  const lines = [];
  let vBase = 1;
  const [ox, oy, oz] = offset;

  for (const part of parts) {
    if (part.hideInCockpitOverlay) continue;
    const pos = part.geometry?.getAttribute('position');
    if (!pos) continue;

    if (filterFn) {
      const box = new THREE.Box3().setFromBufferAttribute(pos);
      if (!filterFn(box, part)) continue;
    }

    const idx = part.geometry.getIndex();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + ox;
      const y = pos.getY(i) + oy;
      const z = pos.getZ(i) + oz;
      lines.push(`v ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`);
    }
    if (idx) {
      const arr = idx.array;
      for (let i = 0; i + 2 < arr.length; i += 3) {
        lines.push(`f ${arr[i] + vBase} ${arr[i + 1] + vBase} ${arr[i + 2] + vBase}`);
      }
    } else {
      for (let i = 0; i + 2 < pos.count; i += 3) {
        lines.push(`f ${i + vBase} ${i + 1 + vBase} ${i + 2 + vBase}`);
      }
    }
    vBase += pos.count;
  }

  fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
  return vBase - 1;
}

/**
 * Misura precisa 3D in spazio locale SteeringWheelGroup (Three.js: +X sinistra pilota, +Y alto, -Z verso pilota):
 * - Sezione barra impugnatura inferiore (sotto il traverso del pollice)
 * - Inclinazione ergonomica del manico (`handlePitchDeg`, angolo Z vs Y)
 * - Posizione esatta della mensola/incavo pollice (`thumbShelfX`, `thumbShelfY`, `thumbShelfZ`, `holeHeight`, `holeWidth`)
 */
function analyzeWheelGeometry(parts, templateGripMetrics) {
  const pts = [];
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const part of parts) {
    if (part.hideInCockpitOverlay) continue;
    const pos = part.geometry?.getAttribute('position');
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      pts.push(x, y, z);
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  // 1) Analisi colonna impugnatura esterna (+X: lato sinistro del pilota)
  //    Esclude le palette cambio posteriori (z > +0.020)
  const outerBandMinX = maxX - 0.032;
  let gxMin = Infinity, gxMax = -Infinity;
  let gzMin = Infinity, gzMax = -Infinity;
  let gSumX = 0, gSumY = 0, gSumZ = 0, gCnt = 0;

  // Per stima del pitch/inclinazione della barra lungo Y in [-0.055, +0.045]
  let sy = 0, sz = 0, syy = 0, syz = 0, pCnt = 0;

  // Per stima inclinazione laterale X(Y) della barra (cant verso l'interno/esterno)
  let sxy = 0, sx = 0;

  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i], y = pts[i + 1], z = pts[i + 2];
    if (x >= outerBandMinX && z < 0.022) {
      if (y >= -0.048 && y <= -0.008) {
        if (x < gxMin) gxMin = x;
        if (x > gxMax) gxMax = x;
        if (z < gzMin) gzMin = z;
        if (z > gzMax) gzMax = z;
        gSumX += x;
        gSumY += y;
        gSumZ += z;
        gCnt++;
      }
      if (y >= -0.055 && y <= 0.042) {
        sy += y;
        sz += z;
        syy += y * y;
        syz += y * z;
        sx += x;
        sxy += x * y;
        pCnt++;
      }
    }
  }

  const gripCenterX = gCnt > 10 ? 0.5 * (gxMin + gxMax) : templateGripMetrics.gripHalfX;
  const gripWidthX = gCnt > 10 ? (gxMax - gxMin) : 0.028;
  const gripCenterZ = gCnt > 10 ? 0.5 * (gzMin + gzMax) : templateGripMetrics.gripZ;
  const gripDepthZ = gCnt > 10 ? (gzMax - gzMin) : 0.034;
  const gripFrontZ = gCnt > 10 ? gzMin : (gripCenterZ - 0.017);
  const gripBackZ = gCnt > 10 ? gzMax : (gripCenterZ + 0.017);

  const denom = pCnt * syy - sy * sy;
  const dzDy = pCnt > 20 && denom > 1e-9 ? (pCnt * syz - sy * sz) / denom : 0;
  const dxDy = pCnt > 20 && denom > 1e-9 ? (pCnt * sxy - sx * sy) / denom : 0;
  const pitchRad = Math.atan(dzDy);
  const pitchDeg = (pitchRad * 180) / Math.PI;
  const cantDeg = (Math.atan(dxDy) * 180) / Math.PI;

  // 2) Scansione griglia 2D ad alta risoluzione (2 mm) nella zona foro/incavo pollice (+X in [0.068 .. gripCenterX - 0.010], Y in [-0.015 .. +0.060], Z frontale < +0.015)
  //    Trova il vero foro/recesso aperto sopra il traverso orizzontale e sotto il corno superiore!
  const step = 0.002;
  const xStart = 0.068;
  const xEnd = Math.max(0.088, gxMin - 0.002);
  const yStart = -0.016;
  const yEnd = 0.058;
  const nx = Math.max(1, Math.floor((xEnd - xStart) / step));
  const ny = Math.max(1, Math.floor((yEnd - yStart) / step));
  const occ = new Uint8Array(nx * ny);

  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i], y = pts[i + 1], z = pts[i + 2];
    if (z > 0.016) continue; // ignora palette posteriori
    if (x < xStart - step || x > xEnd + step || y < yStart - step || y > yEnd + step) continue;
    const ix = Math.round((x - xStart) / step);
    const iy = Math.round((y - yStart) / step);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const jx = ix + dx;
        const jy = iy + dy;
        if (jx >= 0 && jx < nx && jy >= 0 && jy < ny) {
          occ[jy * nx + jx] = 1;
        }
      }
    }
  }

  // Trova il più grande blocco aperto (celle 0) con Y > -0.002 (foro/incavo pollice superiore)
  let bestComp = [];
  const visited = new Uint8Array(nx * ny);
  for (let iy = 0; iy < ny; iy++) {
    const yVal = yStart + iy * step;
    if (yVal < -0.002) continue;
    for (let ix = 0; ix < nx; ix++) {
      const idx = iy * nx + ix;
      if (occ[idx] || visited[idx]) continue;
      const comp = [];
      const stack = [idx];
      visited[idx] = 1;
      while (stack.length > 0) {
        const cur = stack.pop();
        comp.push(cur);
        const cy = Math.floor(cur / nx);
        const cx = cur - cy * nx;
        const neigh = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ];
        for (const [qx, qy] of neigh) {
          if (qx >= 0 && qx < nx && qy >= 0 && qy < ny) {
            const qyVal = yStart + qy * step;
            if (qyVal < -0.002) continue;
            const qIdx = qy * nx + qx;
            if (!occ[qIdx] && !visited[qIdx]) {
              visited[qIdx] = 1;
              stack.push(qIdx);
            }
          }
        }
      }
      if (comp.length > bestComp.length) {
        bestComp = comp;
      }
    }
  }

  let holeMinX = 0.080, holeMaxX = 0.106, holeMinY = 0.006, holeMaxY = 0.036;
  let holeCenterX = 0.093, holeCenterY = 0.021;
  if (bestComp.length >= 6) {
    holeMinX = Infinity; holeMaxX = -Infinity;
    holeMinY = Infinity; holeMaxY = -Infinity;
    let sumX = 0, sumY = 0;
    for (const cIdx of bestComp) {
      const cy = Math.floor(cIdx / nx);
      const cx = cIdx - cy * nx;
      const xv = xStart + cx * step;
      const yv = yStart + cy * step;
      if (xv < holeMinX) holeMinX = xv;
      if (xv > holeMaxX) holeMaxX = xv;
      if (yv < holeMinY) holeMinY = yv;
      if (yv > holeMaxY) holeMaxY = yv;
      sumX += xv;
      sumY += yv;
    }
    holeCenterX = sumX / bestComp.length;
    holeCenterY = sumY / bestComp.length;
  }

  // Trova la Z frontale del traverso/mensola su cui poggia il pollice (subito sotto holeMinY, attorno a holeCenterX)
  let shelfFrontZ = Infinity;
  let shelfBackZ = -Infinity;
  let shelfCnt = 0;
  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i], y = pts[i + 1], z = pts[i + 2];
    if (z < 0.018 && x >= holeMinX - 0.004 && x <= holeMaxX + 0.010 && y >= holeMinY - 0.018 && y <= holeMinY + 0.004) {
      if (z < shelfFrontZ) shelfFrontZ = z;
      if (z > shelfBackZ) shelfBackZ = z;
      shelfCnt++;
    }
  }
  if (shelfCnt < 5) {
    shelfFrontZ = gripFrontZ;
    shelfBackZ = gripBackZ;
  }

  // Calcola anche il centro della barra impugnatura direttamente sotto il traverso (da holeMinY - 0.048 a holeMinY - 0.010)
  const gripTargetY = Math.max(-0.042, Math.min(-0.012, holeMinY - 0.032));

  return {
    outerMaxX: Number(maxX.toFixed(5)),
    wheelMinY: Number(minY.toFixed(5)),
    wheelMaxY: Number(maxY.toFixed(5)),
    gripCenterX: Number(gripCenterX.toFixed(5)),
    gripInnerX: Number(gxMin.toFixed(5)),
    gripOuterX: Number(gxMax.toFixed(5)),
    gripWidthX: Number(gripWidthX.toFixed(5)),
    gripTargetY: Number(gripTargetY.toFixed(5)),
    gripCenterZ: Number(gripCenterZ.toFixed(5)),
    gripFrontZ: Number(gripFrontZ.toFixed(5)),
    gripBackZ: Number(gripBackZ.toFixed(5)),
    gripDepthZ: Number(gripDepthZ.toFixed(5)),
    pitchDeg: Number(pitchDeg.toFixed(2)),
    cantDeg: Number(cantDeg.toFixed(2)),
    holeCenterX: Number(holeCenterX.toFixed(5)),
    holeCenterY: Number(holeCenterY.toFixed(5)),
    holeMinX: Number(holeMinX.toFixed(5)),
    holeMaxX: Number(holeMaxX.toFixed(5)),
    holeMinY: Number(holeMinY.toFixed(5)),
    holeMaxY: Number(holeMaxY.toFixed(5)),
    shelfFrontZ: Number(shelfFrontZ.toFixed(5)),
    shelfBackZ: Number(shelfBackZ.toFixed(5)),
    holeAreaCells: bestComp.length,
    carModelMetrics: templateGripMetrics,
  };
}

async function main() {
  const outDir = getOutDir();
  const wheelsDir = path.join(outDir, 'wheels_11');
  fs.mkdirSync(wheelsDir, { recursive: true });

  const manifest = JSON.parse(
    fs.readFileSync(path.join(PROJECT_ROOT, 'public', 'assets', '3d', 'manifest.json'), 'utf8')
  );
  const io = await createDracoIO();
  const metricsByTeam = {};

  console.log(`[Export 11 Wheels] Output dir: ${wheelsDir}\n`);

  for (const teamId of ALL_11_TEAMS) {
    const entry = manifest.cars?.[teamId];
    if (!entry?.path) {
      throw new Error(`Manifest car mancante per ${teamId}`);
    }
    const glbPath = path.join(PROJECT_ROOT, 'public', entry.path);
    const gltfScene = await loadGlbAsThreeGroup(io, glbPath);
    const tpl = buildTemplateFromGltfScene(gltfScene, { teamId });

    const objPath = path.join(wheelsDir, `wheel_${teamId}.obj`);
    const vCount = writePartsToObj(tpl.steeringParts, objPath);
    const m = analyzeWheelGeometry(tpl.steeringParts, tpl.steeringGripMetrics);
    metricsByTeam[teamId] = m;

    // Esporta anche la monoscocca abitacolo Ferrari in spazio SteeringWheelGroup per render diagnostici
    if (teamId === 'ferrari') {
      const wp = tpl.cockpitWheelPosition || [0, 0.670, 0.326];
      const chassisPath = path.join(outDir, 'ref_cockpit_chassis.obj');
      const cv = writePartsToObj(
        tpl.bodyParts,
        chassisPath,
        [-wp[0], -wp[1], -wp[2]],
        (box) => box.max.z > -0.6 && box.min.z < 1.3 && box.max.y > 0.15
      );
      console.log(`  [Chassis] Ferrari cockpit tub -> ${chassisPath} (${cv} verts)`);
    }

    console.log(
      `  [${teamId.padEnd(12)}] verts=${String(vCount).padStart(6)} | gripX=${m.gripCenterX.toFixed(4)} (w=${(m.gripWidthX * 1000).toFixed(1)}mm) ` +
      `gripY=${m.gripTargetY.toFixed(4)} gripZ=${m.gripCenterZ.toFixed(4)} (d=${(m.gripDepthZ * 1000).toFixed(1)}mm) ` +
      `pitch=${m.pitchDeg.toFixed(1).padStart(5)}° | hole=(${m.holeCenterX.toFixed(4)}, ${m.holeCenterY.toFixed(4)}) shelfY=${m.holeMinY.toFixed(4)} shelfFrontZ=${m.shelfFrontZ.toFixed(4)}`
    );
  }

  const metricsPath = path.join(wheelsDir, 'wheels_11_metrics.json');
  fs.writeFileSync(metricsPath, JSON.stringify(metricsByTeam, null, 2) + '\n', 'utf8');
  console.log(`\n[OK] Salvate tutte le 11 mesh e metriche in ${metricsPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

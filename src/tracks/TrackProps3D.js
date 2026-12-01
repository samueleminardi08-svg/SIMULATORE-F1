/**
 * Sistema 3D per Natura per Bioma e Strutture Bordo Pista (Step 3 — PIANO A).
 *
 * Responsabilità:
 * - Calcolo deterministico e puro (Node.js headless-safe) di tutte le posizioni props/natura
 *   con verifica obbligatoria tramite `queryTrackSurface()` e `isInsidePitFootprint()`
 *   per garantire ZERO collisioni con pista, cordoli, pit lane e barriere su tutte le 24 piste.
 * - Sostituzione dei coni verdi con `THREE.InstancedMesh` dei modelli GLB 3D reali per bioma:
 *   alberi (`fir_tree_01`, `pine_tree_01`, `tree_small_02`, `island_tree_01`),
 *   felci/cespugli (`fern_02`), erba 3D (`grass_medium_01`), rocce (`rock_moss_set_01`, `namaqualand_boulder_02`).
 * - Strutture 3D bordo pista: Tribune coperte PBR, Catch-fence FIA (`modular_chainlink_fence`),
 *   Lampioni/Torri faro accesi sui GP notturni (`street_lamp_01`), Portale partenza PBR e prop FIA (`Barrel_01`, `power_box_01`).
 */

import * as THREE from 'three';
import { assetManager3D } from '../rendering/AssetManager3D.js';
import { isInsidePitFootprint } from './PitLaneGeometry.js';
import { queryTrackSurface } from './TrackSurface.js';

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

/**
 * Verifica rigorosa anti-collisione su un singolo punto (x, z) contro pista, cordoli, pit lane e barriere.
 */
export function isSafePropPoint(
  trackSurface,
  x,
  z,
  clearanceFromBarrier = 4.0,
  pitMargin = 14.0,
  maxElevationAbs = 0.45
) {
  const check = queryTrackSurface(trackSurface, x, z);
  if (check.surface !== 'grass' || check.inPitLane) {
    return null;
  }
  if (Math.abs(check.elevation ?? 0) > maxElevationAbs) {
    return null;
  }
  if (isInsidePitFootprint(trackSurface.pitLane, x, z, pitMargin)) {
    return null;
  }
  const safeBar = check.barrierHalfWidth ?? trackSurface.barrierHalfWidth;
  if (check.absOffset < safeBar + clearanceFromBarrier) {
    return null;
  }
  return check;
}

/**
 * Verifica l'intera impronta rettangolare di una struttura (es. tribuna coperta)
 * campionando centro, 4 spigoli e 4 punti medi dei lati.
 */
function isSafeFootprint(
  trackSurface,
  cx,
  cz,
  halfSpanAlongTrack,
  halfDepthPerp,
  facingYaw,
  clearanceFromBarrier,
  pitMargin = 16.0
) {
  const fx = Math.sin(facingYaw);
  const fz = Math.cos(facingYaw);
  const rx = fz;
  const rz = -fx;

  const localOffsets = [
    [0, 0],
    [-halfSpanAlongTrack, -halfDepthPerp],
    [halfSpanAlongTrack, -halfDepthPerp],
    [-halfSpanAlongTrack, halfDepthPerp],
    [halfSpanAlongTrack, halfDepthPerp],
    [0, -halfDepthPerp],
    [0, halfDepthPerp],
    [-halfSpanAlongTrack, 0],
    [halfSpanAlongTrack, 0],
  ];

  for (const [lx, lz] of localOffsets) {
    const px = cx + rx * lx + fx * lz;
    const pz = cz + rz * lx + fz * lz;
    if (!isSafePropPoint(trackSurface, px, pz, clearanceFromBarrier, pitMargin)) {
      return false;
    }
  }
  return true;
}

function isInsideAnyBox(x, z, boxes, pad = 3.0) {
  for (const b of boxes) {
    const dx = x - b.x;
    const dz = z - b.z;
    const fx = Math.sin(b.yaw);
    const fz = Math.cos(b.yaw);
    const rx = fz;
    const rz = -fx;
    const localX = dx * rx + dz * rz;
    const localZ = dx * fx + dz * fz;
    if (Math.abs(localX) <= b.halfW + pad && Math.abs(localZ) <= b.halfD + pad) {
      return true;
    }
  }
  return false;
}

function isTooCloseToPlaced(x, z, list, minDistSq) {
  for (let i = 0; i < list.length; i++) {
    const dx = x - list[i].x;
    const dz = z - list[i].z;
    if (dx * dx + dz * dz < minDistSq) return true;
  }
  return false;
}

/**
 * Calcola il layout completo e deterministico di tribune, catch-fence, torri faro/lampioni,
 * prop bordo pista e natura per bioma su qualsiasi circuito.
 * Esportato come funzione pura per test automatici di collisione su tutte le 24 piste.
 */
export function computeTrackPropsLayout(trackSurface, biome, trackData = null) {
  const trackId = trackData?.id || trackSurface?.id || biome?.trackId || 'track';
  const rand = mulberry32(hashString(trackId));
  const { samples, sampleCount, totalLength, barrierHalfWidth, pitLane } = trackSurface;
  const vegProfile = biome?.vegetationProfile || 'park';
  const isStreet = Boolean(trackSurface?.isStreet || biome?.biomeId === 'urban_street');
  const isNight = Boolean(biome?.isNight);
  const pitSide = pitLane?.sideSign ?? 1;

  const grandstands = [];
  const catchFences = [];
  const streetLamps = [];
  const barrels = [];
  const powerBoxes = [];
  const trees = [];
  const ferns = [];
  const grass = [];
  const rocks = [];

  if (!samples || sampleCount < 16) {
    return { grandstands, catchFences, streetLamps, barrels, powerBoxes, trees, ferns, grass, rocks };
  }

  // 1. Tribune Coperte (1 Main Grandstand opposta alla pit lane + fino a 3 tribune curva)
  const tryAddGrandstand = (sampleIdx, side, spanLen, depth, tierCount, variant) => {
    const s = samples[((sampleIdx % sampleCount) + sampleCount) % sampleCount];
    if (Math.abs(s.y ?? 0) > 0.35) return false;
    const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
    const frontClearance = isStreet ? 2.4 : 4.2;
    const centerDist = localBar + frontClearance + depth * 0.5;
    const cx = s.x + s.nx * side * centerDist;
    const cz = s.z + s.nz * side * centerDist;
    const facingYaw = Math.atan2(-side * s.nx, -side * s.nz);

    if (
      !isSafeFootprint(
        trackSurface,
        cx,
        cz,
        spanLen * 0.5,
        depth * 0.5,
        facingYaw,
        isStreet ? 1.8 : 3.0,
        16.0
      )
    ) {
      return false;
    }
    if (isInsideAnyBox(cx, cz, grandstands, Math.max(spanLen * 0.55, 22))) {
      return false;
    }
    grandstands.push({
      x: cx,
      y: 0,
      z: cz,
      yaw: facingYaw,
      halfW: spanLen * 0.5,
      halfD: depth * 0.5,
      spanLen,
      depth,
      tierCount,
      variant,
    });
    return true;
  };

  // Main Grandstand sul rettilineo di partenza/arrivo (lato opposto ai box)
  const mainSide = -pitSide;
  const mainSearchOffsets = [
    Math.round(sampleCount * 0.035),
    0,
    Math.round(sampleCount * 0.98),
    Math.round(sampleCount * 0.06),
  ];
  for (const idx of mainSearchOffsets) {
    if (tryAddGrandstand(idx, mainSide, 56, 13.5, 6, 'main')) break;
  }

  // Tribune secondarie intorno alle curve principali (apex con cordoli)
  const sectorTargets = [0.12, 0.36, 0.62, 0.82];
  for (const tFrac of sectorTargets) {
    if (grandstands.length >= 4) break;
    const baseIdx = Math.floor(tFrac * sampleCount);
    let placed = false;
    for (let offset = 0; offset < Math.floor(sampleCount * 0.08) && !placed; offset += 4) {
      const idx = (baseIdx + offset) % sampleCount;
      const s = samples[idx];
      if (!s.hasKerb) continue;
      for (const side of [1, -1]) {
        if (tryAddGrandstand(idx, side, 36, 11.0, 5, 'corner')) {
          placed = true;
          break;
        }
      }
    }
  }

  // 2. Catch-Fence FIA (pannelli lungo il rettilineo principale, davanti alle tribune e sui tornanti esterni)
  const panelWidth = 3.9;
  const stepDistFence = panelWidth * 1.02;
  const maxFencePanels = 110;
  let lastFenceDist = -999;

  for (let i = 0; i < sampleCount && catchFences.length < maxFencePanels; i++) {
    const s = samples[i];
    const dist = s.distance ?? (i / sampleCount) * totalLength;
    if (dist - lastFenceDist < stepDistFence) continue;
    if (Math.abs(s.y ?? 0) > 0.4) continue;

    const progress = totalLength > 0 ? dist / totalLength : i / sampleCount;
    const isMainStraight = progress < 0.08 || progress > 0.92;
    const isCorner = Boolean(s.hasKerb);
    if (!isMainStraight && !isCorner && !isStreet) continue;
    if (!isMainStraight && isStreet && i % 2 === 1) continue;

    let addedHere = false;
    for (const side of [1, -1]) {
      if (isMainStraight && pitLane && side === pitSide && dist < 350) continue;
      if (isCorner && !isMainStraight && side === 1 && i % 3 === 0) continue;

      const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
      const distOut = localBar + 0.62;
      const fx = s.x + s.nx * side * distOut;
      const fz = s.z + s.nz * side * distOut;

      const check = isSafePropPoint(trackSurface, fx, fz, 0.35, 6.0, 0.45);
      if (!check) continue;

      const yaw = Math.atan2(-side * s.nx, -side * s.nz);
      catchFences.push({
        x: fx,
        y: check.elevation ?? 0,
        z: fz,
        yaw,
        scale: 1.0,
      });
      addedHere = true;
      if (catchFences.length >= maxFencePanels) break;
    }
    if (addedHere) lastFenceDist = dist;
  }

  // 3. Lampioni / Torri Faro Bordo Pista (street_lamp_01) + Prop Bordo Pista (Barrel_01, power_box_01)
  const lampSpacing = isNight || isStreet ? 44 : 115;
  let nextLampDist = 18;
  for (let i = 0; i < sampleCount; i++) {
    const s = samples[i];
    const dist = s.distance ?? (i / sampleCount) * totalLength;
    if (dist < nextLampDist) continue;
    nextLampDist = dist + lampSpacing;

    const side = i % 2 === 0 ? -pitSide : pitSide;
    const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
    const extraOut = isNight ? 7.2 : 6.2;
    const lx = s.x + s.nx * side * (localBar + extraOut);
    const lz = s.z + s.nz * side * (localBar + extraOut);

    if (isInsideAnyBox(lx, lz, grandstands, 2.5)) continue;
    const check = isSafePropPoint(trackSurface, lx, lz, 4.2, 12.0, 0.45);
    if (!check) continue;

    const yaw = Math.atan2(-side * s.nx, -side * s.nz);
    streetLamps.push({
      x: lx,
      y: 0,
      z: lz,
      yaw,
      scale: isNight ? 2.6 : 2.1,
      lit: isNight,
    });
  }

  // Marshal / Safety Barrels & Power Boxes dietro barriere in curve / ingressi box
  const propStep = Math.max(24, Math.floor(sampleCount / 36));
  for (let i = 10; i < sampleCount; i += propStep) {
    const s = samples[i];
    if (!s.hasKerb && i % (propStep * 2) !== 0) continue;
    const side = rand() < 0.5 ? 1 : -1;
    const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
    const px = s.x + s.nx * side * (localBar + 2.2);
    const pz = s.z + s.nz * side * (localBar + 2.2);

    if (isInsideAnyBox(px, pz, grandstands, 1.5)) continue;
    const check = isSafePropPoint(trackSurface, px, pz, 1.5, 9.0, 0.45);
    if (!check) continue;

    if (barrels.length < 36 && rand() < 0.65) {
      barrels.push({
        x: px,
        y: 0,
        z: pz,
        yaw: rand() * Math.PI * 2,
        scale: 1.05 + rand() * 0.15,
      });
      if (barrels.length < 36 && rand() < 0.55) {
        const bx = px + s.tx * 0.72;
        const bz = pz + s.tz * 0.72;
        if (isSafePropPoint(trackSurface, bx, bz, 1.4, 9.0, 0.45)) {
          barrels.push({ x: bx, y: 0, z: bz, yaw: rand() * Math.PI * 2, scale: 1.0 });
        }
      }
    } else if (powerBoxes.length < 22) {
      powerBoxes.push({
        x: px,
        y: 0,
        z: pz,
        yaw: Math.atan2(-side * s.nx, -side * s.nz),
        scale: 2.2,
      });
    }
  }

  // 4. Natura 3D Istanziata per Bioma (Alberi, Felci/Cespugli, Ciuffi d'Erba 3D, Rocce)
  const treeTargetMax =
    vegProfile === 'park'
      ? 210
      : vegProfile === 'tropical'
        ? isStreet
          ? 72
          : 145
        : vegProfile === 'urban'
          ? 38
          : 22; // desert

  const treeSpeciesPool =
    vegProfile === 'park'
      ? ['fir_tree_01', 'pine_tree_01', 'tree_small_02']
      : vegProfile === 'tropical'
        ? ['palm_tree', 'palm_tree', 'island_tree_01', 'tree_small_02']
        : vegProfile === 'desert'
          ? ['palm_tree', 'island_tree_01']
          : ['tree_small_02'];

  const treeClearance = vegProfile === 'urban' || vegProfile === 'desert' ? 12.0 : 8.2;
  const treeStep = Math.max(4, Math.floor(sampleCount / 220));

  for (let i = 0; i < sampleCount && trees.length < treeTargetMax; i += treeStep) {
    const s = samples[i];
    if (Math.abs(s.y ?? 0) > 0.4) continue;

    for (const side of [1, -1]) {
      if (trees.length >= treeTargetMax) break;
      if (vegProfile === 'desert' && rand() > 0.25) continue;
      if (vegProfile === 'urban' && rand() > 0.35) continue;

      const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
      const distOut = localBar + treeClearance + 4.0 + rand() * (vegProfile === 'park' ? 42.0 : 28.0);
      const alongJitter = (rand() - 0.5) * 8.0;
      const tx = s.x + s.nx * side * distOut + s.tx * alongJitter;
      const tz = s.z + s.nz * side * distOut + s.tz * alongJitter;

      if (isInsideAnyBox(tx, tz, grandstands, 6.0)) continue;
      if (!isSafePropPoint(trackSurface, tx, tz, treeClearance, 16.0, 0.45)) continue;
      if (isTooCloseToPlaced(tx, tz, trees, 6.5 * 6.5)) continue;

      const species = treeSpeciesPool[Math.floor(rand() * treeSpeciesPool.length)];
      const baseHeightScale =
        species === 'fir_tree_01' || species === 'pine_tree_01'
          ? 0.85 + rand() * 0.35
          : species === 'island_tree_01'
            ? 0.95 + rand() * 0.35
            : 0.92 + rand() * 0.42;

      trees.push({
        species,
        x: tx,
        y: 0,
        z: tz,
        yaw: rand() * Math.PI * 2,
        scale: baseHeightScale,
        tint: 0.86 + rand() * 0.24,
      });
    }
  }

  // Felci / Cespugli 3D (`fern_02`)
  const fernMax = vegProfile === 'park' ? 130 : vegProfile === 'tropical' ? 95 : 0;
  if (fernMax > 0) {
    const fernStep = Math.max(6, Math.floor(sampleCount / 160));
    for (let i = 0; i < sampleCount && ferns.length < fernMax; i += fernStep) {
      const s = samples[i];
      if (Math.abs(s.y ?? 0) > 0.4) continue;
      const side = rand() < 0.5 ? 1 : -1;
      const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
      const distOut = localBar + 3.2 + rand() * 20.0;
      const fx = s.x + s.nx * side * distOut + s.tx * (rand() - 0.5) * 4.0;
      const fz = s.z + s.nz * side * distOut + s.tz * (rand() - 0.5) * 4.0;

      if (isInsideAnyBox(fx, fz, grandstands, 2.5)) continue;
      if (!isSafePropPoint(trackSurface, fx, fz, 2.2, 11.0, 0.45)) continue;

      ferns.push({
        x: fx,
        y: 0,
        z: fz,
        yaw: rand() * Math.PI * 2,
        scale: 1.55 + rand() * 0.85,
        tint: 0.85 + rand() * 0.25,
      });
    }
  }

  // Ciuffi d'erba 3D (`grass_medium_01`) lungo il margine esterno delle barriere e sotto gli alberi
  const grassMax =
    vegProfile === 'park'
      ? 240
      : vegProfile === 'tropical'
        ? 160
        : vegProfile === 'desert'
          ? 48
          : 36;
  const grassStep = Math.max(4, Math.floor(sampleCount / 220));
  for (let i = 0; i < sampleCount && grass.length < grassMax; i += grassStep) {
    const s = samples[i];
    if (Math.abs(s.y ?? 0) > 0.4) continue;
    if (vegProfile === 'desert' && rand() > 0.3) continue;
    if (vegProfile === 'urban' && rand() > 0.25) continue;

    const side = rand() < 0.5 ? 1 : -1;
    const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
    const distOut = localBar + 1.8 + rand() * 14.0;
    const gx = s.x + s.nx * side * distOut + s.tx * (rand() - 0.5) * 3.0;
    const gz = s.z + s.nz * side * distOut + s.tz * (rand() - 0.5) * 3.0;

    if (isInsideAnyBox(gx, gz, grandstands, 1.5)) continue;
    if (!isSafePropPoint(trackSurface, gx, gz, 1.4, 9.5, 0.45)) continue;

    grass.push({
      x: gx,
      y: 0,
      z: gz,
      yaw: rand() * Math.PI * 2,
      scale: 2.2 + rand() * 1.4,
      tint: vegProfile === 'desert' ? 0.72 + rand() * 0.2 : 0.85 + rand() * 0.28,
    });
  }

  // Rocce / Massi per Bioma (`rock_moss_set_01` per park, `namaqualand_boulder_02` per desert/tropical)
  const rockMax = vegProfile === 'desert' ? 68 : vegProfile === 'tropical' ? 48 : vegProfile === 'park' ? 42 : 0;
  const rockId = vegProfile === 'park' ? 'rock_moss_set_01' : 'namaqualand_boulder_02';
  if (rockMax > 0) {
    const rockStep = Math.max(8, Math.floor(sampleCount / 110));
    for (let i = 0; i < sampleCount && rocks.length < rockMax; i += rockStep) {
      const s = samples[i];
      if (Math.abs(s.y ?? 0) > 0.4) continue;
      const side = rand() < 0.5 ? 1 : -1;
      const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
      const distOut = localBar + 5.5 + rand() * 26.0;
      const rx = s.x + s.nx * side * distOut + s.tx * (rand() - 0.5) * 5.0;
      const rz = s.z + s.nz * side * distOut + s.tz * (rand() - 0.5) * 5.0;

      if (isInsideAnyBox(rx, rz, grandstands, 3.0)) continue;
      if (!isSafePropPoint(trackSurface, rx, rz, 4.5, 13.0, 0.45)) continue;
      if (isTooCloseToPlaced(rx, rz, rocks, 5.0 * 5.0)) continue;

      rocks.push({
        modelId: rockId,
        x: rx,
        y: 0,
        z: rz,
        yaw: rand() * Math.PI * 2,
        scale: vegProfile === 'desert' ? 1.15 + rand() * 0.95 : 0.85 + rand() * 0.65,
      });
    }
  }

  return {
    grandstands,
    catchFences,
    streetLamps,
    barrels,
    powerBoxes,
    trees,
    ferns,
    grass,
    rocks,
  };
}

function createStartBannerTexture(trackData) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0b1018';
  ctx.fillRect(0, 0, 1024, 192);

  // Fasce rossa F1 e bordi a scacchi laterali
  ctx.fillStyle = '#e10600';
  ctx.fillRect(0, 0, 1024, 24);
  ctx.fillRect(0, 168, 1024, 24);

  const sq = 24;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#111827';
      ctx.fillRect(16 + c * sq, 36 + r * sq, sq, sq);
      ctx.fillRect(1024 - 16 - (4 - c) * sq, 36 + r * sq, sq, sq);
    }
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 44px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const title = String(trackData?.gpName || trackData?.name || 'FORMULA 1 2026').toUpperCase();
  ctx.fillText(title, 512, 76, 760);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 24px Arial, sans-serif';
  ctx.fillText('FIA WORLD CHAMPIONSHIP • START / FINISH', 512, 128, 760);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Potenzia il Portale di Partenza con traliccio PBR, 5 pod semaforo FIA e banner circuito.
 */
export function upgradeStartGantryPBR(gantryGroup, { gantrySpan, leftPillarX, rightPillarX, trackData, biome, gantryMat }) {
  if (!gantryGroup) return;
  const midX = (leftPillarX + rightPillarX) * 0.5;

  const darkSteelMat =
    gantryMat ||
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.58,
      envMapIntensity: 0.5,
    });

  const padMat = new THREE.MeshStandardMaterial({
    color: 0xe10600,
    roughness: 0.65,
    metalness: 0.08,
    envMapIntensity: 0.35,
  });

  // Basi in cemento + imbottiture FIA alla base dei piloni
  const plinthGeo = new THREE.BoxGeometry(1.1, 0.45, 1.1);
  const padGeo = new THREE.BoxGeometry(0.76, 1.65, 0.76);
  for (const px of [leftPillarX, rightPillarX]) {
    const plinth = new THREE.Mesh(plinthGeo, darkSteelMat);
    plinth.position.set(px, 0.225, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(px, 1.05, 0);
    pad.castShadow = true;
    gantryGroup.add(plinth, pad);
  }

  // Passerella reticolare superiore + pannello frontale/posteriore ad alta risoluzione
  const bannerTex = createStartBannerTexture(trackData);
  if (bannerTex) {
    const bannerFaceMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      roughness: 0.44,
      metalness: 0.06,
      envMapIntensity: 0.35,
      emissive: new THREE.Color(biome?.isNight ? 0xb8c7db : 0x3b4252),
      emissiveMap: bannerTex,
      emissiveIntensity: biome?.isNight ? 0.68 : 0.38,
    });
    const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(gantrySpan + 0.8, 1.02), bannerFaceMat);
    frontFace.position.set(midX, 6.2, 0.47);
    const backFace = new THREE.Mesh(new THREE.PlaneGeometry(gantrySpan + 0.8, 1.02), bannerFaceMat);
    backFace.position.set(midX, 6.2, -0.47);
    backFace.rotation.y = Math.PI;
    gantryGroup.add(frontFace, backFace);
  }

  // Barra portafaro e 5 Pod Semafori FIA sospesi al centro sopra la griglia
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.16, 0.28), darkSteelMat);
  lightBar.position.set(0, 5.42, 0);
  gantryGroup.add(lightBar);

  const podMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f17,
    roughness: 0.42,
    metalness: 0.45,
  });
  const lensOffMat = new THREE.MeshStandardMaterial({
    color: 0x3b0a0a,
    emissive: 0x2a0505,
    emissiveIntensity: biome?.isNight ? 0.45 : 0.15,
    roughness: 0.2,
    metalness: 0.1,
  });

  const podGeo = new THREE.BoxGeometry(0.62, 0.78, 0.34);
  const lensGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12);
  lensGeo.rotateX(Math.PI / 2);

  for (let i = -2; i <= 2; i++) {
    const px = i * 1.15;
    const pod = new THREE.Mesh(podGeo, podMat);
    pod.position.set(px, 4.98, 0);
    pod.castShadow = true;
    gantryGroup.add(pod);

    for (const ly of [5.14, 4.82]) {
      const lensF = new THREE.Mesh(lensGeo, lensOffMat);
      lensF.position.set(px, ly, 0.18);
      const lensB = new THREE.Mesh(lensGeo, lensOffMat);
      lensB.position.set(px, ly, -0.18);
      gantryGroup.add(lensF, lensB);
    }
  }
}

function createGrandstandRoofBannerTexture(trackData) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = '#e10600';
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 54, 512, 10);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 26px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const city = String(trackData?.city || trackData?.country || 'F1 2026').toUpperCase();
  ctx.fillText(`${city} • GRANDSTAND`, 256, 33, 470);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildGrandstandsGroup(grandstands, trackData, biome) {
  const group = new THREE.Group();
  group.name = 'TrackGrandstands';
  if (!grandstands.length) return group;

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.22,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.55,
    envMapIntensity: 0.35,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.52,
    metalness: 0.18,
    envMapIntensity: 0.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.65,
    metalness: 0.05,
    envMapIntensity: 0.28,
  });
  const seatColors = [0xdc2626, 0xf8fafc, 0x1e293b, 0x0284c7, 0xf59e0b];
  const fasciaTex = createGrandstandRoofBannerTexture(trackData);
  const fasciaMat = fasciaTex
    ? new THREE.MeshStandardMaterial({
        map: fasciaTex,
        roughness: 0.5,
        metalness: 0.06,
        envMapIntensity: 0.3,
      })
    : accentMat;

  const nightLedMat = biome?.isNight
    ? new THREE.MeshBasicMaterial({ color: 0xfff3d6 })
    : null;

  for (let idx = 0; idx < grandstands.length; idx++) {
    const gs = grandstands[idx];
    const stand = new THREE.Group();
    stand.name = `Grandstand_${idx}`;
    stand.position.set(gs.x, gs.y, gs.z);
    stand.rotation.y = gs.yaw;

    const w = gs.spanLen;
    const d = gs.depth;
    const tiers = gs.tierCount;
    const tierStepD = (d - 1.5) / tiers;
    const tierRise = 0.72;
    const topTierY = tiers * tierRise;
    const roofH = topTierY + 3.6;

    // Piattaforma base
    const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), concreteMat);
    baseMesh.position.set(0, 0.25, 0);
    baseMesh.receiveShadow = true;
    stand.add(baseMesh);

    // Gradoni inclinati + file di seggiolini colorati
    for (let t = 0; t < tiers; t++) {
      const ty = 0.5 + (t + 0.5) * tierRise;
      const tz = d * 0.5 - 1.0 - (t + 0.5) * tierStepD;
      const stepMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.6, tierRise, tierStepD + 0.15),
        concreteMat
      );
      stepMesh.position.set(0, ty, tz);
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      stand.add(stepMesh);

      const seatMat = new THREE.MeshStandardMaterial({
        color: seatColors[(t + idx) % seatColors.length],
        roughness: 0.72,
        metalness: 0.05,
        envMapIntensity: 0.22,
      });
      const seatRow = new THREE.Mesh(
        new THREE.BoxGeometry(w - 1.4, 0.32, tierStepD * 0.55),
        seatMat
      );
      seatRow.position.set(0, ty + tierRise * 0.5 + 0.14, tz);
      stand.add(seatRow);
    }

    // Parete posteriore & piloni portanti
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, roofH, 0.45), steelMat);
    backWall.position.set(0, roofH * 0.5, -d * 0.5 + 0.22);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    stand.add(backWall);

    const colGeo = new THREE.BoxGeometry(0.42, roofH, 0.42);
    const colCount = Math.max(3, Math.round(w / 14) + 1);
    for (let c = 0; c < colCount; c++) {
      const cx = -w * 0.48 + (c / Math.max(1, colCount - 1)) * (w * 0.96);
      const col = new THREE.Mesh(colGeo, steelMat);
      col.position.set(cx, roofH * 0.5, -d * 0.44);
      col.castShadow = true;
      stand.add(col);
    }

    // Tettoia a sbalzo inclinata verso la pista (+Z locale)
    const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.28, d + 2.2), roofMat);
    roofMesh.position.set(0, roofH + 0.35, 0.6);
    roofMesh.rotation.x = 0.07;
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    stand.add(roofMesh);

    const fascia = new THREE.Mesh(new THREE.BoxGeometry(w + 0.82, 0.85, 0.22), fasciaMat);
    fascia.position.set(0, roofH - 0.18, d * 0.5 + 1.65);
    stand.add(fascia);

    if (nightLedMat) {
      const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(w - 2.0, 0.12, 0.14), nightLedMat);
      ledStrip.position.set(0, roofH - 0.48, d * 0.5 + 1.35);
      stand.add(ledStrip);
    }

    group.add(stand);
  }

  return group;
}

/**
 * Estrae una o più mesh specifiche da un GLTF (utile per i pack Poly Haven a griglia
 * come `fern_02`, `grass_medium_01`, `rock_moss_set_01`, `modular_chainlink_fence`),
 * centra X/Z a 0, appoggia minY=0 e clona geometrie e materiali per sicurezza del disposal.
 */
function extractNormalizedParts(gltf, nodeNameMatcher = null, options = {}) {
  if (!gltf?.scene) return null;
  const {
    envMapIntensity = 0.24,
    alphaTest = 0.42,
    tintColor = null,
    roughnessBoost = null,
    targetHeightM = null,
  } = options;

  const targetMeshes = [];
  gltf.scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    if (nodeNameMatcher && !nodeNameMatcher(obj.name || '', obj.parent?.name || '')) {
      return;
    }
    targetMeshes.push(obj);
  });

  if (targetMeshes.length === 0) return null;

  // Se le mesh selezionate appartengono a un pack a griglia con matcher di singola voce,
  // usiamo le sole coordinate locali della mesh; per modelli multi-parte dello stesso oggetto
  // (es. trunk + canopy) manteniamo l'offset relativo dentro il gruppo!
  gltf.scene.updateMatrixWorld(true);
  const useWorldRelative = !nodeNameMatcher || targetMeshes.length > 1;
  const combinedBox = new THREE.Box3();
  const bakedEntries = [];

  for (const mesh of targetMeshes) {
    const geo = mesh.geometry.clone();
    if (useWorldRelative && nodeNameMatcher) {
      // Per pack multi-mesh (es. singola pietra/felce), azzera la traslazione root della griglia
      geo.computeBoundingBox();
    } else if (!nodeNameMatcher) {
      mesh.updateMatrixWorld(true);
      geo.applyMatrix4(mesh.matrixWorld);
      geo.computeBoundingBox();
    } else {
      geo.computeBoundingBox();
    }
    if (geo.boundingBox) {
      combinedBox.union(geo.boundingBox);
    }

    const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const clonedMats = srcMats.map((m) => {
      if (!m) {
        return new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88, envMapIntensity });
      }
      const cm = m.clone();
      for (const texKey of ['map', 'normalMap', 'roughnessMap', 'alphaMap']) {
        if (cm[texKey]) {
          const t = cm[texKey].clone();
          t.needsUpdate = true;
          cm[texKey] = t;
        }
      }
      if ('envMapIntensity' in cm) cm.envMapIntensity = envMapIntensity;
      if (roughnessBoost !== null && 'roughness' in cm) {
        cm.roughness = Math.max(cm.roughness ?? 0.8, roughnessBoost);
      }
      if (tintColor !== null && cm.color) {
        cm.color.multiply(new THREE.Color(tintColor));
      }
      if (cm.transparent || (cm.alphaTest && cm.alphaTest > 0) || /twig|leaves|leaf|fence|wire/i.test(cm.name || '')) {
        cm.transparent = false;
        cm.alphaTest = alphaTest;
        cm.side = THREE.DoubleSide;
        cm.depthWrite = true;
      }
      cm.needsUpdate = true;
      return cm;
    });

    bakedEntries.push({
      geometry: geo,
      material: Array.isArray(mesh.material) ? clonedMats : clonedMats[0],
    });
  }

  if (combinedBox.isEmpty()) return null;
  const cx = (combinedBox.min.x + combinedBox.max.x) * 0.5;
  const cz = (combinedBox.min.z + combinedBox.max.z) * 0.5;
  const minY = combinedBox.min.y;

  const size = new THREE.Vector3();
  combinedBox.getSize(size);
  const normScale =
    typeof targetHeightM === 'number' && targetHeightM > 0 && size.y > 1e-4
      ? targetHeightM / size.y
      : 1.0;

  for (const entry of bakedEntries) {
    entry.geometry.translate(-cx, -minY, -cz);
    if (normScale !== 1.0) {
      entry.geometry.scale(normScale, normScale, normScale);
    }
    entry.geometry.computeBoundingBox();
    entry.geometry.computeBoundingSphere();
  }

  size.multiplyScalar(normScale);
  return { parts: bakedEntries, size };
}

function buildInstancedFromParts(parts, transforms, { castShadow = false, receiveShadow = true, useColorTint = false } = {}) {
  if (!parts?.length || !transforms?.length) return [];
  const meshes = [];
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  for (const part of parts) {
    const inst = new THREE.InstancedMesh(part.geometry, part.material, transforms.length);
    inst.castShadow = castShadow;
    inst.receiveShadow = receiveShadow;
    inst.frustumCulled = true;

    for (let i = 0; i < transforms.length; i++) {
      const tr = transforms[i];
      dummy.position.set(tr.x, tr.y ?? 0, tr.z);
      dummy.rotation.set(0, tr.yaw ?? 0, 0);
      dummy.scale.setScalar(tr.scale ?? 1.0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);

      if (useColorTint && tr.tint !== undefined) {
        colorTmp.setRGB(tr.tint, tr.tint, tr.tint);
        inst.setColorAt(i, colorTmp);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    meshes.push(inst);
  }
  return meshes;
}

/**
 * Costruisce tutte le strutture 3D bordo pista e la natura 3D istanziata per bioma.
 * Ritorna una funzione `dispose()` da invocare alla distruzione/cambio pista.
 */
export function buildTrackProps3D(group, trackSurface, biome, trackData = null) {
  const propsGroup = new THREE.Group();
  propsGroup.name = 'TrackProps3D';

  const layout = computeTrackPropsLayout(trackSurface, biome, trackData);

  // 1. Strutture sincrone PBR immediate (Tribune Coperte)
  const grandstandsGroup = buildGrandstandsGroup(layout.grandstands, trackData, biome);
  propsGroup.add(grandstandsGroup);

  group.add(propsGroup);

  if (typeof window === 'undefined') {
    return { layout, propsGroup, dispose: () => {} };
  }

  // 2. Caricamento asincrono GLB ad alta risoluzione per bioma & strutture FIA
  let cancelled = false;
  const asyncGroup = new THREE.Group();
  asyncGroup.name = 'TrackProps3D_GLB';
  propsGroup.add(asyncGroup);

  const loadTasks = [];

  // 2a. Alberi 3D per bioma
  const treesBySpecies = new Map();
  for (const t of layout.trees) {
    if (!treesBySpecies.has(t.species)) treesBySpecies.set(t.species, []);
    treesBySpecies.get(t.species).push(t);
  }
  for (const [species, list] of treesBySpecies.entries()) {
    const isSketchfabPalm = species === 'palm_tree';
    const loaderPromise = isSketchfabPalm
      ? assetManager3D
          .loadModel('optional', 'palm_tree')
          .then((gltf) =>
            gltf
              ? { gltf, targetHeightM: 10.5 }
              : assetManager3D.loadModel('nature', 'island_tree_01').then((fb) => (fb ? { gltf: fb, targetHeightM: null } : null))
          )
      : assetManager3D
          .loadModel('nature', species)
          .then((gltf) => (gltf ? { gltf, targetHeightM: null } : null));

    loadTasks.push(
      loaderPromise.then((res) => {
        if (cancelled || !res?.gltf) return;
        const extracted = extractNormalizedParts(res.gltf, null, {
          envMapIntensity: 0.22,
          alphaTest: 0.40,
          targetHeightM: res.targetHeightM,
        });
        if (!extracted) return;
        for (const inst of buildInstancedFromParts(extracted.parts, list, {
          castShadow: true,
          receiveShadow: true,
          useColorTint: true,
        })) {
          inst.name = `NatureTree_${species}`;
          asyncGroup.add(inst);
        }
      })
    );
  }

  // 2b. Felci / Cespugli 3D (`fern_02`)
  if (layout.ferns.length > 0) {
    loadTasks.push(
      assetManager3D.loadModel('nature', 'fern_02').then((gltf) => {
        if (cancelled || !gltf) return;
        const extracted = extractNormalizedParts(
          gltf,
          (name) => name === 'fern_02_a' || name === 'fern_02_d',
          { envMapIntensity: 0.22, alphaTest: 0.42 }
        );
        // Se non trova i singoli, prende il primo figlio mesh disponibile
        const tpl = extracted || extractNormalizedParts(gltf, (n) => n.startsWith('fern_02_b'), { envMapIntensity: 0.22 });
        if (!tpl) return;
        // Prende solo la prima parte per un instancing compatto
        for (const inst of buildInstancedFromParts([tpl.parts[0]], layout.ferns, {
          castShadow: false,
          receiveShadow: true,
          useColorTint: true,
        })) {
          inst.name = 'NatureFerns_fern_02';
          asyncGroup.add(inst);
        }
      })
    );
  }

  // 2c. Ciuffi d'erba 3D (`grass_medium_01`)
  if (layout.grass.length > 0) {
    loadTasks.push(
      assetManager3D.loadModel('nature', 'grass_medium_01').then((gltf) => {
        if (cancelled || !gltf) return;
        const isDesert = biome?.vegetationProfile === 'desert';
        const tpl = extractNormalizedParts(
          gltf,
          (name) => name === 'grass_medium_01_tall_a_LOD0',
          {
            envMapIntensity: 0.20,
            alphaTest: 0.38,
            tintColor: isDesert ? 0xc2a878 : 0xaad485,
          }
        );
        if (!tpl) return;
        for (const inst of buildInstancedFromParts([tpl.parts[0]], layout.grass, {
          castShadow: false,
          receiveShadow: true,
          useColorTint: true,
        })) {
          inst.name = 'NatureGrass_3D';
          asyncGroup.add(inst);
        }
      })
    );
  }

  // 2d. Rocce / Massi per Bioma
  if (layout.rocks.length > 0) {
    const rockModelId = layout.rocks[0].modelId;
    loadTasks.push(
      assetManager3D.loadModel('nature', rockModelId).then((gltf) => {
        if (cancelled || !gltf) return;
        const matcher =
          rockModelId === 'rock_moss_set_01'
            ? (name) => name === 'rock_moss_set_01_rock03'
            : null;
        const tpl = extractNormalizedParts(gltf, matcher, { envMapIntensity: 0.24 });
        if (!tpl) return;
        for (const inst of buildInstancedFromParts([tpl.parts[0]], layout.rocks, {
          castShadow: true,
          receiveShadow: true,
        })) {
          inst.name = `NatureRocks_${rockModelId}`;
          asyncGroup.add(inst);
        }
      })
    );
  }

  // 2e. Catch-Fence FIA (`modular_chainlink_fence`)
  if (layout.catchFences.length > 0) {
    loadTasks.push(
      assetManager3D.loadModel('track', 'modular_chainlink_fence').then((gltf) => {
        if (cancelled || !gltf) return;
        const tpl = extractNormalizedParts(
          gltf,
          (name) => name === 'modular_chainlink_fence_double' || name === 'modular_chainlink_fence',
          { envMapIntensity: 0.34, alphaTest: 0.35 }
        );
        if (!tpl) return;
        const panelPart = tpl.parts[0];
        for (const inst of buildInstancedFromParts([panelPart], layout.catchFences, {
          castShadow: true,
          receiveShadow: true,
        })) {
          inst.name = 'FIA_CatchFence';
          asyncGroup.add(inst);
        }
      })
    );
  }

  // 2f. Lampioni / Torri Faro (`street_lamp_01` + bulbi HDR accesi sui GP notturni)
  if (layout.streetLamps.length > 0) {
    loadTasks.push(
      assetManager3D.loadModel('track', 'street_lamp_01').then((gltf) => {
        if (cancelled || !gltf) return;
        const tpl = extractNormalizedParts(gltf, null, { envMapIntensity: 0.38 });
        if (!tpl) return;
        for (const inst of buildInstancedFromParts(tpl.parts, layout.streetLamps, {
          castShadow: false,
          receiveShadow: true,
        })) {
          inst.name = 'TrackStreetLamps';
          asyncGroup.add(inst);
        }

        // Sui GP notturni accendiamo la lanterna superiore con un bulbo emissivo HDR per il bloom
        if (biome?.isNight) {
          const bulbGeo = new THREE.SphereGeometry(0.18, 8, 6);
          const bulbMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(2.4, 2.05, 1.45),
            toneMapped: false,
          });
          const lampHeight = Math.max(2.5, tpl.size.y || 3.87);
          const bulbTransforms = layout.streetLamps.map((l) => ({
            x: l.x,
            y: (l.y ?? 0) + (lampHeight - 0.35) * l.scale,
            z: l.z,
            yaw: l.yaw,
            scale: l.scale,
          }));
          for (const bulbInst of buildInstancedFromParts(
            [{ geometry: bulbGeo, material: bulbMat }],
            bulbTransforms,
            { castShadow: false, receiveShadow: false }
          )) {
            bulbInst.name = 'TrackStreetLampGlow';
            asyncGroup.add(bulbInst);
          }
        }
      })
    );
  }

  // 2g. Barili sicurezza & Power Box FIA (`Barrel_01`, `power_box_01`)
  if (layout.barrels.length > 0) {
    loadTasks.push(
      assetManager3D.loadModel('track', 'Barrel_01').then((gltf) => {
        if (cancelled || !gltf) return;
        const tpl = extractNormalizedParts(gltf, null, { envMapIntensity: 0.32 });
        if (!tpl) return;
        for (const inst of buildInstancedFromParts(tpl.parts, layout.barrels, {
          castShadow: true,
          receiveShadow: true,
        })) {
          inst.name = 'TrackSafetyBarrels';
          asyncGroup.add(inst);
        }
      })
    );
  }

  if (layout.powerBoxes.length > 0) {
    loadTasks.push(
      assetManager3D.loadModel('garage', 'power_box_01').then((gltf) => {
        if (cancelled || !gltf) return;
        const tpl = extractNormalizedParts(gltf, null, { envMapIntensity: 0.34 });
        if (!tpl) return;
        for (const inst of buildInstancedFromParts(tpl.parts, layout.powerBoxes, {
          castShadow: false,
          receiveShadow: true,
        })) {
          inst.name = 'TrackPowerBoxes';
          asyncGroup.add(inst);
        }
      })
    );
  }

  Promise.allSettled(loadTasks);

  return {
    layout,
    propsGroup,
    dispose: () => {
      cancelled = true;
    },
  };
}

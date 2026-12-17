/**
 * Strutture Iconiche & Landmark Reali per Tutti i 24 Circuiti F1 2026 (Step 4 — Qualità Simulatore).
 *
 * Ogni struttura:
 * - È verificata con `queryTrackSurface()` e `isInsidePitFootprint()` (0 collisioni con asfalto, cordoli e pit lane).
 * - È ancorata alla quota esatta della strada o del terreno scolpito (`sampleTerrainHeight`) con fondazioni profonde (-10m) per evitare stacchi su pendii.
 * - Include il Tunnel reale di Monaco lungo Portier -> Nouvelle Chicane, W Abu Dhabi Hotel, The Sphere (Vegas),
 *   Marina Bay Sands + Flyer (Singapore), COTA Tower, Ruota di Suzuka, Mura & Flame Towers (Baku),
 *   Hard Rock Stadium (Miami), Silverstone Wing, Foro Sol (Mexico), Biosphère (Montreal), ecc.
 */

import * as THREE from 'three';
import { assetManager3D } from '../rendering/AssetManager3D.js';
import { applyStructureDetail, upgradeToPhysicalMaterial } from '../rendering/StructureDetailShader.js';
import { getPitSampleWorldXZ, isInsidePitFootprint } from './PitLaneGeometry.js';
import { queryTrackSurface, sampleTerrainHeight } from './TrackSurface.js';

export const RODIN_LANDMARK_SLOTS = Object.freeze([
  'w_abudhabi_hotel',
  'las_vegas_sphere',
  'marina_bay_sands',
  'singapore_flyer',
  'silverstone_wing',
  'cota_tower',
  'suzuka_ferris_wheel',
  'montreal_biosphere',
  'baku_flame_towers',
  'hard_rock_stadium',
  'foro_sol_stadium',
]);

/**
 * Tags a landmark group with its Batch 1 Hyper3D Rodin slot ID and asynchronously
 * swaps in the real GLB model when present in `manifest.json`. Zero network calls
 * or 404s if the GLB has not yet been imported; procedural fallback stays active.
 */
function attachRodinLandmarkAsync(
  placeholderGroup,
  modelId,
  { targetHeightM = 30, targetWidthM = null, baseYOffset = -2.0, yawOffset = 0, isNight = false } = {}
) {
  if (!placeholderGroup || !modelId) return;
  placeholderGroup.userData.rodinLandmarkId = modelId;
  if (typeof window === 'undefined') return;

  const fallbackChildren = [...placeholderGroup.children];
  assetManager3D
    .loadManifest()
    .then(() => {
      if (!assetManager3D.hasModel('landmarks', modelId)) return null;
      return assetManager3D.loadModel('landmarks', modelId);
    })
    .then((gltf) => {
      if (!gltf?.scene) return;
      const root = gltf.scene.clone(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      box.getSize(size);
      const scale =
        targetWidthM && size.x > 1e-3
          ? targetWidthM / size.x
          : size.y > 1e-3
            ? targetHeightM / size.y
            : 1.0;
      root.scale.setScalar(scale);
      root.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3().setFromObject(root);
      const center = new THREE.Vector3();
      scaledBox.getCenter(center);
      root.position.set(-center.x, baseYOffset - scaledBox.min.y, -center.z);
      root.rotation.y = yawOffset;

      const worldPosTmp = new THREE.Vector3();
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const nextMats = mats.map((m) => {
          if (!m || !m.isMeshStandardMaterial) return m;
          obj.getWorldPosition(worldPosTmp);
          const upgraded = upgradeToPhysicalMaterial(m, { diffuseRoughness: 0.5 });
          applyStructureDetail(upgraded, {
            kind: 'building',
            useLocalBaseY: false,
            baseY: worldPosTmp.y - 2.0,
            grimeHeight: 1.5,
            grimeStrength: 0.22,
            nightWindows: true,
            wetKind: 'hard',
          });
          if (isNight && upgraded.emissiveIntensity !== undefined) {
            upgraded.emissiveIntensity = Math.max(upgraded.emissiveIntensity, 0.35);
          }
          return upgraded;
        });
        obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
        obj.castShadow = true;
        obj.receiveShadow = true;
      });

      const wrapper = new THREE.Group();
      wrapper.name = `RodinLandmark_${modelId}`;
      wrapper.add(root);
      placeholderGroup.add(wrapper);
      for (const ch of fallbackChildren) {
        ch.visible = false;
      }
      placeholderGroup.userData.rodinGlbActive = true;
    })
    .catch(() => {
      // Keep procedural fallback silently on error
    });
}

function createSignTexture(title, subtitle = '', bgHex = '#0f172a', accentHex = '#e10600') {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 14);
  ctx.fillRect(0, 114, 512, 14);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 36px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, subtitle ? 50 : 64, 470);
  if (subtitle) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 22px Arial, sans-serif';
    ctx.fillText(subtitle, 256, 88, 470);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGridshellTexture(isNight = false) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, isNight ? '#1e3a5f' : '#7dd3fc');
  grad.addColorStop(0.5, isNight ? '#0f2744' : '#38bdf8');
  grad.addColorStop(1, isNight ? '#1e1b4b' : '#bae6fd');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Griglia diagrid bianca/argento W Abu Dhabi
  ctx.strokeStyle = isNight ? 'rgba(226, 232, 240, 0.72)' : 'rgba(248, 250, 252, 0.86)';
  ctx.lineWidth = 4;
  for (let x = -256; x < 768; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 256, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 256, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  // Fasce LED ciano/viola
  ctx.fillStyle = isNight ? 'rgba(56, 189, 248, 0.85)' : 'rgba(14, 165, 233, 0.55)';
  ctx.fillRect(0, 60, 512, 6);
  ctx.fillRect(0, 128, 512, 8);
  ctx.fillStyle = isNight ? 'rgba(192, 132, 252, 0.80)' : 'rgba(168, 85, 247, 0.45)';
  ctx.fillRect(0, 194, 512, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.needsUpdate = true;
  return tex;
}

function createCurtainWallTexture(tintHex = '#3b648c', glowHex = '#38bdf8', isNight = false, repeatX = 2, repeatY = 3) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = isNight ? '#111c2d' : tintHex;
  ctx.fillRect(0, 0, 256, 256);

  // Pannelli vetrati + luci interne casuali ma deterministiche
  const cols = 8;
  const rows = 8;
  const cw = 256 / cols;
  const ch = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const h = (r * 31 + c * 17) % 11;
      if (h < 3) {
        ctx.fillStyle = isNight ? glowHex : 'rgba(224, 242, 254, 0.58)';
      } else if (h < 6) {
        ctx.fillStyle = isNight ? '#1e3a5f' : 'rgba(148, 197, 232, 0.42)';
      } else {
        ctx.fillStyle = isNight ? '#0f172a' : 'rgba(51, 90, 130, 0.50)';
      }
      ctx.fillRect(c * cw + 3, r * ch + 3, cw - 6, ch - 6);
    }
  }

  // Traversi in alluminio argento
  ctx.fillStyle = isNight ? '#475569' : '#cbd5e1';
  for (let c = 0; c <= cols; c++) ctx.fillRect(c * cw - 1, 0, 2, 256);
  for (let r = 0; r <= rows; r++) ctx.fillRect(0, r * ch - 1, 256, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function createStoneMasonryTexture(repeatX = 4, repeatY = 2) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#c8b28d';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 32;
    for (let x = -32; x < 288; x += 64) {
      const tone = ((r * 13 + x) % 5) - 2;
      ctx.fillStyle = tone > 0 ? '#d2be9a' : tone < 0 ? '#b79f78' : '#c6b08a';
      ctx.fillRect(x + offset + 2, r * rh + 2, 60, rh - 4);
    }
  }
  ctx.strokeStyle = 'rgba(92, 76, 52, 0.45)';
  ctx.lineWidth = 2;
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * rh);
    ctx.lineTo(256, r * rh);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function createBelleEpoqueTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#eadbc4';
  ctx.fillRect(0, 0, 256, 256);
  // Marcapiano dorati / pietra
  ctx.fillStyle = '#d4c0a1';
  ctx.fillRect(0, 120, 256, 12);
  ctx.fillRect(0, 238, 256, 18);

  // Finestre ad arco Belle Époque
  for (let r = 0; r < 2; r++) {
    const wy = r === 0 ? 28 : 150;
    for (let c = 0; c < 6; c++) {
      const wx = 14 + c * 40;
      ctx.fillStyle = '#5c4b37';
      ctx.fillRect(wx, wy + 12, 22, 52);
      ctx.beginPath();
      ctx.arc(wx + 11, wy + 12, 11, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(wx + 3, wy + 14, 16, 44);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  tex.needsUpdate = true;
  return tex;
}

function createSphereLedTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, '#0c4a6e');
  grad.addColorStop(0.5, '#1d4ed8');
  grad.addColorStop(1, '#0284c7');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Bande LED grafiche F1 Las Vegas
  const bands = ['#38bdf8', '#22d3ee', '#f59e0b', '#e11d48', '#38bdf8'];
  bands.forEach((col, i) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(0, 32 + i * 44);
    ctx.bezierCurveTo(170, 12 + i * 44, 340, 56 + i * 44, 512, 32 + i * 44);
    ctx.stroke();
  });

  // Griglia exosfera a punti LED
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  for (let y = 8; y < 256; y += 16) {
    for (let x = 8; x < 512; x += 16) {
      ctx.fillRect(x, y, 4, 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function findSafeSpotNearFrac(trackSurface, frac, side, extraDist, pitMargin = 18.0, footprintRadius = 0.0) {
  const N = trackSurface.sampleCount;
  const baseIdx = Math.floor(((frac % 1 + 1) % 1) * N) % N;
  const checkPt = (px, pz, minOffsetPad = 0) => {
    const check = queryTrackSurface(trackSurface, px, pz);
    if (check.surface !== 'grass' || check.inPitLane) return false;
    if (isInsidePitFootprint(trackSurface.pitLane, px, pz, pitMargin)) return false;
    const safeBar = check.barrierHalfWidth ?? trackSurface.barrierHalfWidth;
    if (check.absOffset < safeBar + minOffsetPad) return false;
    return true;
  };
  for (let delta = 0; delta <= 140; delta += 6) {
    for (const sign of delta === 0 ? [0] : [1, -1]) {
      const idx = (baseIdx + delta * sign + N) % N;
      const s = trackSurface.samples[idx];
      const bar = side > 0 ? (s.leftBarrierOffset ?? trackSurface.barrierHalfWidth) : (s.rightBarrierOffset ?? trackSurface.barrierHalfWidth);
      const dist = bar + extraDist;
      const x = s.x + s.nx * side * dist;
      const z = s.z + s.nz * side * dist;
      const centerPad = Math.max(4.5, Math.min(12.0, extraDist * 0.55));
      if (!checkPt(x, z, centerPad)) continue;
      if (footprintRadius > 1.0) {
        let footprintSafe = true;
        for (const [ox, oz] of [
          [footprintRadius, 0],
          [-footprintRadius, 0],
          [0, footprintRadius],
          [0, -footprintRadius],
        ]) {
          if (!checkPt(x + ox, z + oz, 3.0)) {
            footprintSafe = false;
            break;
          }
        }
        if (!footprintSafe) continue;
      }
      const gy = sampleTerrainHeight(trackSurface, x, z);
      return { x, y: gy, z, yaw: Math.atan2(-side * s.nx, -side * s.nz), sample: s };
    }
  }
  return null;
}

function buildMonacoTunnel(group, trackSurface, biome) {
  // Portier -> Nouvelle Chicane (~43% .. 53.5% del giro, indipendente da sampleCount)
  const samples = trackSurface.samples;
  const N = samples.length;
  if (N < 400) return;
  const startIdx = Math.round(0.43 * N);
  const endIdx = Math.round(0.535 * N);
  const avgStepM = Math.max(0.25, (trackSurface.totalLength || 3337) / N);
  const pillarStep = Math.max(2, Math.round(10.5 / avgStepM));

  const tunnelGroup = new THREE.Group();
  tunnelGroup.name = 'Landmark_MonacoTunnel';

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xc2bcb0,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.35,
  });
  const innerTileMat = new THREE.MeshStandardMaterial({
    color: 0xd8d3c8,
    roughness: 0.65,
    metalness: 0.05,
    envMapIntensity: 0.3,
  });
  const roofDarkMat = new THREE.MeshStandardMaterial({
    color: 0x3b424c,
    roughness: 0.85,
    metalness: 0.08,
  });
  const seaColumnMat = new THREE.MeshStandardMaterial({
    color: 0xb6afa3,
    roughness: 0.76,
    metalness: 0.04,
  });
  const lightStripMat = new THREE.MeshBasicMaterial({
    color: biome?.isNight ? 0xfff4d6 : 0xf8fafc,
    toneMapped: false,
  });

  const tunnelH = 7.4; // Luce libera > 7m per visibilità perfetta da ogni camera (T-Cam & Chase)
  const positions = [];
  const uvs = [];
  const indices = [];

  // Costruisci guscio continuo (parete sinistra/montagna + soffitto + fascia superiore lato mare)
  // In Monaco idx 700..850: +nx è lato mare (Est), -nx è lato città/montagna (Ovest)
  for (let idx = startIdx; idx <= endIdx; idx++) {
    const s = samples[idx];
    const hw = s.halfWidth ?? trackSurface.halfTrackWidth;
    const leftOut = Math.max(hw + 2.4, (s.leftBarrierOffset ?? hw + 2.4) + 0.65);   // +nx (mare)
    const rightOut = Math.max(hw + 2.4, (s.rightBarrierOffset ?? hw + 2.4) + 0.65); // -nx (montagna)
    const baseY = (s.y ?? 0) - 0.5;
    const topY = (s.y ?? 0) + tunnelH;
    const roofTopY = topY + 1.25;
    const u = (idx - startIdx) * 0.25;

    // 0: city bottom outer, 1: city bottom inner, 2: city top inner, 3: sea top inner,
    // 4: sea soffit drop, 5: sea roof outer, 6: city roof outer
    const rxO = s.x - s.nx * (rightOut + 1.4);
    const rzO = s.z - s.nz * (rightOut + 1.4);
    const rxI = s.x - s.nx * rightOut;
    const rzI = s.z - s.nz * rightOut;
    const lxI = s.x + s.nx * leftOut;
    const lzI = s.z + s.nz * leftOut;
    const lxO = s.x + s.nx * (leftOut + 1.3);
    const lzO = s.z + s.nz * (leftOut + 1.3);

    positions.push(
      rxO, baseY, rzO,            // 0
      rxI, baseY, rzI,            // 1
      rxI, topY, rzI,             // 2
      lxI, topY, lzI,             // 3
      lxI, topY - 1.35, lzI,      // 4 (architrave lato mare aperto)
      lxO, roofTopY, lzO,         // 5
      rxO, roofTopY, rzO          // 6
    );
    for (let k = 0; k < 7; k++) uvs.push(u, k / 6);

    if (idx < endIdx) {
      const b = (idx - startIdx) * 7;
      const n = b + 7;
      const addQuad = (a, b2, c, d) => {
        indices.push(a, b2, c, b2, d, c);
      };
      addQuad(b + 1, b + 2, n + 1, n + 2); // Parete interna città
      addQuad(b + 2, b + 3, n + 2, n + 3); // Soffitto interno
      addQuad(b + 3, b + 4, n + 3, n + 4); // Architrave interno lato mare
      addQuad(b + 4, b + 5, n + 4, n + 5); // Facciata esterna lato mare
      addQuad(b + 5, b + 6, n + 5, n + 6); // Terrazza superiore (lungomare/giardini sopra tunnel)
      addQuad(b + 6, b + 0, n + 6, n + 0); // Parete esterna città
    }
  }

  const tunnelGeo = new THREE.BufferGeometry();
  tunnelGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  tunnelGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  tunnelGeo.setIndex(indices);
  tunnelGeo.computeVertexNormals();

  const tunnelShell = new THREE.Mesh(tunnelGeo, innerTileMat);
  tunnelShell.name = 'MonacoTunnelShell';
  tunnelShell.castShadow = true;
  tunnelShell.receiveShadow = true;
  tunnelGroup.add(tunnelShell);

  // Colonnato aperto vista mare + faretti soffitto interni istanziati
  const pillarMatrices = [];
  const lampMatrices = [];
  const dummy = new THREE.Object3D();

  for (let idx = startIdx + 2; idx <= endIdx - 2; idx += pillarStep) {
    const s = samples[idx];
    const hw = s.halfWidth ?? trackSurface.halfTrackWidth;
    const leftOut = Math.max(hw + 2.4, (s.leftBarrierOffset ?? hw + 2.4) + 0.65) + 0.65;
    const yaw = Math.atan2(s.tx, s.tz);

    // Pilastro lato mare (+nx)
    dummy.position.set(s.x + s.nx * leftOut, (s.y ?? 0) + tunnelH * 0.5 - 0.3, s.z + s.nz * leftOut);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pillarMatrices.push(dummy.matrix.clone());

    // Plafoniera LED a soffitto
    dummy.position.set(s.x, (s.y ?? 0) + tunnelH - 0.14, s.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    lampMatrices.push(dummy.matrix.clone());
  }

  if (pillarMatrices.length > 0) {
    const pillarGeo = new THREE.BoxGeometry(1.15, tunnelH + 0.6, 1.35);
    const pInst = new THREE.InstancedMesh(pillarGeo, seaColumnMat, pillarMatrices.length);
    pInst.name = 'MonacoTunnelSeaPillars';
    pInst.castShadow = true;
    pInst.receiveShadow = true;
    pillarMatrices.forEach((m, i) => pInst.setMatrixAt(i, m));
    pInst.instanceMatrix.needsUpdate = true;
    tunnelGroup.add(pInst);
  }

  if (lampMatrices.length > 0) {
    const lampGeo = new THREE.BoxGeometry(2.6, 0.14, 0.55);
    const lInst = new THREE.InstancedMesh(lampGeo, lightStripMat, lampMatrices.length);
    lInst.name = 'MonacoTunnelCeilingLights';
    lampMatrices.forEach((m, i) => lInst.setMatrixAt(i, m));
    lInst.instanceMatrix.needsUpdate = true;
    tunnelGroup.add(lInst);
  }

  // Portali ingresso / uscita Tunnel
  for (const pIdx of [startIdx, endIdx]) {
    const s = samples[pIdx];
    const hw = s.halfWidth ?? trackSurface.halfTrackWidth;
    const span = hw * 2 + 7.2;
    const portal = new THREE.Mesh(new THREE.BoxGeometry(span, 2.2, 2.4), wallMat);
    portal.position.set(s.x, (s.y ?? 0) + tunnelH + 0.5, s.z);
    portal.rotation.y = Math.atan2(s.tx, s.tz);
    portal.castShadow = true;
    tunnelGroup.add(portal);
  }

  // Terrazza scura sopra copertura tunnel
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.2, 1.0), roofDarkMat);
  roofCap.visible = false;
  tunnelGroup.add(roofCap);

  group.add(tunnelGroup);
}

function buildFerrisWheel(parent, x, y, z, yaw, radius = 28, name = 'Landmark_FerrisWheel') {
  const fw = new THREE.Group();
  fw.name = name;
  fw.position.set(x, y, z);
  fw.rotation.y = yaw;

  const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.65 });
  const rimLedMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
  const podMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.2 });

  const hubY = radius + 6.0;
  // Gambe a V
  for (const dz of [-3.5, 3.5]) {
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.05, hubY + 12.0, 8), steelMat);
      leg.position.set(sx * (radius * 0.28), (hubY - 8.0) * 0.5, dz);
      leg.rotation.z = sx * 0.22;
      fw.add(leg);
    }
  }
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.65, 8, 36), rimLedMat);
  rim.position.set(0, hubY, 0);
  fw.add(rim);

  const rimInner = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.88, 0.45, 6, 36), steelMat);
  rimInner.position.set(0, hubY, 0);
  fw.add(rimInner);

  const spokeCount = 16;
  const spokeGeo = new THREE.CylinderGeometry(0.22, 0.22, radius * 2, 6);
  const podGeo = new THREE.BoxGeometry(2.4, 2.2, 2.4);
  for (let i = 0; i < spokeCount; i++) {
    const ang = (i / spokeCount) * Math.PI * 2;
    if (i < spokeCount / 2) {
      const sp = new THREE.Mesh(spokeGeo, steelMat);
      sp.position.set(0, hubY, 0);
      sp.rotation.z = ang;
      fw.add(sp);
    }
    const pod = new THREE.Mesh(podGeo, podMat);
    pod.position.set(Math.cos(ang) * radius, hubY + Math.sin(ang) * radius, 0);
    fw.add(pod);
  }
  parent.add(fw);
  return fw;
}

function buildTower(parent, x, y, z, yaw, { height = 42, radius = 4.5, bodyColor = 0xcbd5e1, accentColor = 0xe10600, label = 'F1 2026' }) {
  const tw = new THREE.Group();
  tw.name = `Landmark_Tower_${label}`;
  tw.position.set(x, y, z);
  tw.rotation.y = yaw;

  const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.2 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.38, metalness: 0.48 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.16, metalness: 0.75 });
  const accentMat = new THREE.MeshBasicMaterial({ color: accentColor, toneMapped: false });

  // Fondazione -10m per ancoraggio sicuro su pendenze
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(radius * 2.4, 12.0, radius * 2.4), baseMat);
  plinth.position.set(0, -4.0, 0);
  tw.add(plinth);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.72, radius, height, 12), bodyMat);
  shaft.position.set(0, height * 0.5, 0);
  shaft.castShadow = true;
  tw.add(shaft);

  const deck = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.65, radius * 1.25, 4.2, 16), glassMat);
  deck.position.set(0, height * 0.82, 0);
  tw.add(deck);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.68, 0.35, 6, 20), accentMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, height * 0.82, 0);
  tw.add(ring);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.55, 14.0, 8), bodyMat);
  spire.position.set(0, height + 6.5, 0);
  tw.add(spire);

  parent.add(tw);
  return tw;
}

export function buildTrackLandmarks3D(trackSurface, biome, trackData) {
  const group = new THREE.Group();
  group.name = 'TrackLandmarks3D';
  const id = trackData?.id || '';
  const pitSide = trackSurface?.pitLane?.sideSign ?? 1;

  if (id === 'monaco_2026') {
    buildMonacoTunnel(group, trackSurface, biome);

    // Casino de Monte-Carlo & Hôtel de Paris sopra Casino Square
    const casinoSpot = findSafeSpotNearFrac(trackSurface, 0.255, -1, 24.0);
    if (casinoSpot) {
      const cGroup = new THREE.Group();
      cGroup.name = 'Landmark_MonteCarloCasino';
      cGroup.position.set(casinoSpot.x, casinoSpot.y, casinoSpot.z);
      cGroup.rotation.y = casinoSpot.yaw;

      const facadeTex = createBelleEpoqueTexture();
      const creamMat = new THREE.MeshStandardMaterial({
        map: facadeTex,
        color: 0xf5ead8,
        roughness: 0.72,
        metalness: 0.04,
      });
      const domeMat = new THREE.MeshStandardMaterial({ color: 0x3b7a6c, roughness: 0.42, metalness: 0.48 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.35, metalness: 0.72 });

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(48, 12, 28), new THREE.MeshStandardMaterial({ color: 0xbcb3a4, roughness: 0.85 }));
      plinth.position.set(0, -5.5, 0);
      const base = new THREE.Mesh(new THREE.BoxGeometry(44, 16, 24), creamMat);
      base.position.set(0, 2, 0);
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(11, 20, 20), creamMat);
      wingL.position.set(-16, 4, 1);
      const wingR = new THREE.Mesh(new THREE.BoxGeometry(11, 20, 20), creamMat);
      wingR.position.set(16, 4, 1);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(45, 3.8, 25), domeMat);
      roof.position.set(0, 11.8, 0);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(5.8, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), domeMat);
      dome.position.set(0, 13.4, 0);
      const pediment = new THREE.Mesh(new THREE.BoxGeometry(18, 2.2, 2.5), goldMat);
      pediment.position.set(0, 10.6, 12.2);

      cGroup.add(plinth, base, wingL, wingR, roof, dome, pediment);
      group.add(cGroup);
    }
  } else if (id === 'yas_marina_2026') {
    // W Abu Dhabi Hotel a ponte sopra la pista nel Settore 3
    const idx = Math.floor(0.755 * trackSurface.sampleCount) % trackSurface.sampleCount;
    const s = trackSurface.samples[idx];
    if (s) {
      const wGroup = new THREE.Group();
      wGroup.name = 'Landmark_W_AbuDhabi_Hotel';
      wGroup.position.set(s.x, s.y ?? 0, s.z);
      wGroup.rotation.y = Math.atan2(s.tx, s.tz);

      const isNight = Boolean(biome?.isNight);
      const gridTex = createGridshellTexture(isNight);
      const glassTex = createCurtainWallTexture('#6488a8', '#38bdf8', isNight, 3, 2);

      const shellMat = new THREE.MeshStandardMaterial({
        map: gridTex,
        color: isNight ? 0xbae6fd : 0xe2e8f0,
        roughness: 0.34,
        metalness: 0.32,
        emissive: new THREE.Color(isNight ? 0x0284c7 : 0x38bdf8),
        emissiveIntensity: isNight ? 0.55 : 0.14,
        side: THREE.DoubleSide,
      });
      const towerMat = new THREE.MeshStandardMaterial({
        map: glassTex,
        color: 0xdce6f2,
        roughness: 0.32,
        metalness: 0.28,
        emissive: new THREE.Color(isNight ? 0x0ea5e9 : 0x94a3b8),
        emissiveIntensity: isNight ? 0.28 : 0.06,
      });
      const trimMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.15 });

      const bridgeSpan = (s.leftBarrierOffset ?? 14) + (s.rightBarrierOffset ?? 14) + 18;
      // Volta gridshell ad arco sopra la pista (asse lungo Z, arco lungo X..+Y)
      const archR = bridgeSpan * 0.56;
      const archGeo = new THREE.CylinderGeometry(archR, archR, 22, 24, 1, false, -Math.PI * 0.5, Math.PI);
      archGeo.rotateX(-Math.PI * 0.5);
      const arch = new THREE.Mesh(archGeo, shellMat);
      arch.scale.set(1.0, 0.34, 1.0);
      arch.position.set(0, 9.8, 0);

      const trussBeam = new THREE.Mesh(new THREE.BoxGeometry(bridgeSpan + 6, 1.4, 24), trimMat);
      trussBeam.position.set(0, 9.5, 0);

      for (const sx of [-1, 1]) {
        const tx = sx * (bridgeSpan * 0.5 + 8);
        const towerBody = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 11.0, 22, 16), towerMat);
        towerBody.position.set(tx, 7.0, 0);
        const towerCap = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 11.6, 1.6, 16), trimMat);
        towerCap.position.set(tx, 18.2, 0);
        const midRing = new THREE.Mesh(new THREE.CylinderGeometry(10.8, 10.8, 1.1, 16), trimMat);
        midRing.position.set(tx, 9.2, 0);
        wGroup.add(towerBody, towerCap, midRing);
      }
      wGroup.add(arch, trussBeam);
      group.add(wGroup);
      attachRodinLandmarkAsync(wGroup, 'w_abudhabi_hotel', {
        targetHeightM: 40,
        targetWidthM: Math.max(134, bridgeSpan * 2.3),
        baseYOffset: -2.0,
        isNight,
      });
    }
  } else if (id === 'las_vegas_2026') {
    const sphereSpot = findSafeSpotNearFrac(trackSurface, 0.22, -1, 52.0, 24.0);
    if (sphereSpot) {
      const sphGroup = new THREE.Group();
      sphGroup.name = 'Landmark_LasVegasSphere';
      sphGroup.position.set(sphereSpot.x, sphereSpot.y, sphereSpot.z);
      const ledTex = createSphereLedTexture();
      const sph = new THREE.Mesh(
        new THREE.SphereGeometry(38, 32, 24),
        new THREE.MeshStandardMaterial({
          map: ledTex,
          color: 0xe0f2fe,
          emissive: 0x0284c7,
          emissiveMap: ledTex,
          emissiveIntensity: biome?.isNight ? 0.95 : 0.45,
          roughness: 0.28,
          metalness: 0.22,
        })
      );
      sph.position.set(0, 24, 0);
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(36, 40, 12, 24),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.2 })
      );
      plinth.position.set(0, -3, 0);
      sphGroup.add(sph, plinth);
      group.add(sphGroup);
      attachRodinLandmarkAsync(sphGroup, 'las_vegas_sphere', {
        targetHeightM: 64,
        baseYOffset: -9.0,
        isNight: Boolean(biome?.isNight),
      });
    }
  } else if (id === 'singapore_2026') {
    const mbsSpot = findSafeSpotNearFrac(trackSurface, 0.72, 1, 78.0, 28.0);
    if (mbsSpot) {
      const mbs = new THREE.Group();
      mbs.name = 'Landmark_MarinaBaySands';
      mbs.position.set(mbsSpot.x, mbsSpot.y, mbsSpot.z);
      mbs.rotation.y = mbsSpot.yaw;
      const isNight = Boolean(biome?.isNight);
      const towerMat = new THREE.MeshStandardMaterial({
        map: createCurtainWallTexture('#476b8c', '#fde68a', isNight, 2, 5),
        color: 0xdbeafe,
        roughness: 0.30,
        metalness: 0.42,
        emissive: 0xfef3c7,
        emissiveIntensity: isNight ? 0.28 : 0.08,
      });
      const skyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.55 });
      for (const tx of [-28, 0, 28]) {
        const t = new THREE.Mesh(new THREE.BoxGeometry(14, 92, 16), towerMat);
        t.position.set(tx, 42, 0);
        mbs.add(t);
      }
      const skypark = new THREE.Mesh(new THREE.BoxGeometry(96, 5.5, 22), skyMat);
      skypark.position.set(0, 90, 0);
      mbs.add(skypark);
      group.add(mbs);
      attachRodinLandmarkAsync(mbs, 'marina_bay_sands', {
        targetHeightM: 96,
        baseYOffset: -4.0,
        isNight,
      });
    }
    const flyerSpot = findSafeSpotNearFrac(trackSurface, 0.85, -1, 62.0, 24.0);
    if (flyerSpot) {
      const flyerGroup = buildFerrisWheel(group, flyerSpot.x, flyerSpot.y, flyerSpot.z, flyerSpot.yaw, 36, 'Landmark_SingaporeFlyer');
      attachRodinLandmarkAsync(flyerGroup, 'singapore_flyer', {
        targetHeightM: 76,
        baseYOffset: -6.0,
        isNight: Boolean(biome?.isNight),
      });
    }
  } else if (id === 'suzuka_2026') {
    const fwSpot = findSafeSpotNearFrac(trackSurface, 0.66, 1, 56.0, 22.0);
    if (fwSpot) {
      const suzukaWheel = buildFerrisWheel(group, fwSpot.x, fwSpot.y, fwSpot.z, fwSpot.yaw, 28, 'Landmark_SuzukaFerrisWheel');
      attachRodinLandmarkAsync(suzukaWheel, 'suzuka_ferris_wheel', {
        targetHeightM: 58,
        baseYOffset: -5.0,
      });
    }
  } else if (id === 'austin_2026') {
    const towerSpot = findSafeSpotNearFrac(trackSurface, 0.56, 1, 46.0, 22.0);
    if (towerSpot) {
      const cotaTower = buildTower(group, towerSpot.x, towerSpot.y, towerSpot.z, towerSpot.yaw, {
        height: 62,
        radius: 5.5,
        bodyColor: 0xe2e8f0,
        accentColor: 0xdc2626,
        label: 'COTA_Tower',
      });
      attachRodinLandmarkAsync(cotaTower, 'cota_tower', {
        targetHeightM: 68,
        baseYOffset: -6.0,
      });
    }
  } else if (id === 'baku_2026') {
    // Mura medievali merlate di Icherisheher nella Castle Section (~frac 0.38..0.44) + Flame Towers
    const castleIdx = Math.floor(0.41 * trackSurface.sampleCount) % trackSurface.sampleCount;
    const s = trackSurface.samples[castleIdx];
    const stoneTex = createStoneMasonryTexture(4, 2);
    const stoneMat = new THREE.MeshStandardMaterial({
      map: stoneTex,
      color: 0xdccbb0,
      roughness: 0.88,
      metalness: 0.02,
    });
    const capStoneMat = new THREE.MeshStandardMaterial({ color: 0xb9a27e, roughness: 0.86, metalness: 0.02 });
    if (s) {
      for (const side of [1, -1]) {
        const bar = side > 0 ? (s.leftBarrierOffset ?? 10) : (s.rightBarrierOffset ?? 10);
        const wx = s.x + s.nx * side * (bar + 9.5);
        const wz = s.z + s.nz * side * (bar + 9.5);
        const chk = queryTrackSurface(trackSurface, wx, wz);
        if (chk.surface === 'grass' && !chk.inPitLane) {
          const gy = sampleTerrainHeight(trackSurface, wx, wz);
          const wallGroup = new THREE.Group();
          wallGroup.name = `Landmark_BakuCastleWall_${side > 0 ? 'L' : 'R'}`;
          wallGroup.position.set(wx, gy, wz);
          wallGroup.rotation.y = Math.atan2(s.tx, s.tz);

          const wall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 15.0, 48.0), stoneMat);
          wall.position.set(0, 4.5, 0);
          wall.castShadow = true;
          wall.receiveShadow = true;
          wallGroup.add(wall);

          // Merloni medievali lungo il coronamento superiore
          for (let mz = -22; mz <= 22; mz += 3.2) {
            const merlon = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.6, 1.8), capStoneMat);
            merlon.position.set(0, 12.6, mz);
            wallGroup.add(merlon);
          }

          // Torri angolari cilindriche della fortezza
          for (const tz of [-23, 23]) {
            const bastion = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 17.5, 12), stoneMat);
            bastion.position.set(0, 5.5, tz);
            bastion.castShadow = true;
            wallGroup.add(bastion);
          }
          group.add(wallGroup);
        }
      }
    }
    const flameSpot = findSafeSpotNearFrac(trackSurface, 0.44, -1, 68.0, 24.0);
    if (flameSpot) {
      const flGroup = new THREE.Group();
      flGroup.name = 'Landmark_BakuFlameTowers';
      flGroup.position.set(flameSpot.x, flameSpot.y, flameSpot.z);
      flGroup.rotation.y = flameSpot.yaw;
      const isNight = Boolean(biome?.isNight);
      const flameMat = new THREE.MeshStandardMaterial({
        map: createCurtainWallTexture('#1e3a5f', '#38bdf8', isNight, 2, 4),
        color: 0xbfe3ff,
        roughness: 0.24,
        metalness: 0.52,
        emissive: 0x0284c7,
        emissiveIntensity: isNight ? 0.42 : 0.08,
      });
      for (const [fx, fz, fh] of [[-18, 0, 72], [0, -14, 86], [18, 0, 68]]) {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 9.8, fh, 16), flameMat);
        tower.position.set(fx, fh * 0.45, fz);
        flGroup.add(tower);
      }
      group.add(flGroup);
      attachRodinLandmarkAsync(flGroup, 'baku_flame_towers', {
        targetHeightM: 88,
        baseYOffset: -5.0,
        isNight,
      });
    }
  } else if (id === 'miami_2026') {
    const stadSpot = findSafeSpotNearFrac(trackSurface, 0.35, -1, 76.0, 26.0);
    if (stadSpot) {
      const st = new THREE.Group();
      st.name = 'Landmark_HardRockStadium';
      st.position.set(stadSpot.x, stadSpot.y, stadSpot.z);
      const bowlMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6, metalness: 0.12 });
      const spireMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.4 });
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(52, 46, 22, 24, 1, true), bowlMat);
      bowl.position.set(0, 9, 0);
      const roof = new THREE.Mesh(new THREE.RingGeometry(24, 54, 24), spireMat);
      roof.rotation.x = -Math.PI / 2;
      roof.position.set(0, 20, 0);
      st.add(bowl, roof);
      for (const [sx, sz] of [[-48, -48], [48, -48], [-48, 48], [48, 48]]) {
        const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.4, 44, 8), spireMat);
        sp.position.set(sx, 20, sz);
        st.add(sp);
      }
      group.add(st);
      attachRodinLandmarkAsync(st, 'hard_rock_stadium', {
        targetHeightM: 42,
        baseYOffset: -4.0,
      });
    }
  } else if (id === 'mexico_2026') {
    const foroSpot = findSafeSpotNearFrac(trackSurface, 0.84, 1, 34.0, 22.0);
    if (foroSpot) {
      const foroGroup = new THREE.Group();
      foroGroup.name = 'Landmark_ForoSol';
      foroGroup.position.set(foroSpot.x, foroSpot.y, foroSpot.z);
      const bowl = new THREE.Mesh(
        new THREE.CylinderGeometry(42, 38, 16, 20, 1, true),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.78, side: THREE.DoubleSide })
      );
      bowl.position.set(0, 6, 0);
      foroGroup.add(bowl);
      group.add(foroGroup);
      attachRodinLandmarkAsync(foroGroup, 'foro_sol_stadium', {
        targetHeightM: 24,
        baseYOffset: -4.0,
      });
    }
  } else if (id === 'montreal_2026') {
    const bioSpot = findSafeSpotNearFrac(trackSurface, 0.42, 1, 64.0, 24.0, 20.0);
    if (bioSpot) {
      const bioGroup = new THREE.Group();
      bioGroup.name = 'Landmark_Biosphere';
      bioGroup.position.set(bioSpot.x, bioSpot.y, bioSpot.z);
      const bio = new THREE.Mesh(
        new THREE.IcosahedronGeometry(24, 2),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, wireframe: true, roughness: 0.4, metalness: 0.7 })
      );
      bio.position.set(0, 18, 0);
      bioGroup.add(bio);
      group.add(bioGroup);
      attachRodinLandmarkAsync(bioGroup, 'montreal_biosphere', {
        targetHeightM: 48,
        baseYOffset: -4.0,
      });
    }
  } else if (id === 'albert_park_2026') {
    const skySpot = findSafeSpotNearFrac(trackSurface, 0.36, 1, 78.0, 24.0, 24.0);
    if (skySpot) {
      const sg = new THREE.Group();
      sg.name = 'Landmark_MelbourneSkyline';
      sg.position.set(skySpot.x, skySpot.y, skySpot.z);
      sg.rotation.y = skySpot.yaw;
      const glassMat = new THREE.MeshStandardMaterial({
        map: createCurtainWallTexture('#335675', '#bae6fd', false, 2, 5),
        color: 0xdbeafe,
        roughness: 0.24,
        metalness: 0.56,
      });
      const podMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65 });
      for (const [tx, tz, w, h, d] of [[-26, -6, 16, 74, 16], [-6, 4, 18, 92, 18], [16, -4, 15, 66, 15], [34, 6, 14, 54, 14]]) {
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 2, 12, d + 2), podMat);
        plinth.position.set(tx, -4, tz);
        const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), glassMat);
        tower.position.set(tx, h * 0.5, tz);
        sg.add(plinth, tower);
      }
      group.add(sg);
    }
  } else if (id === 'shanghai_2026') {
    // Ponte-Torre gemello sul rettilineo principale + padiglioni Lotus
    const idx = Math.floor(0.96 * trackSurface.sampleCount) % trackSurface.sampleCount;
    const s = trackSurface.samples[idx];
    if (s) {
      const barL = s.leftBarrierOffset ?? 14;
      const barR = s.rightBarrierOffset ?? 14;
      const pxL = s.x + s.nx * (barL + 7.5);
      const pzL = s.z + s.nz * (barL + 7.5);
      const pxR = s.x - s.nx * (barR + 7.5);
      const pzR = s.z - s.nz * (barR + 7.5);
      const cL = queryTrackSurface(trackSurface, pxL, pzL);
      const cR = queryTrackSurface(trackSurface, pxR, pzR);
      if (cL.surface === 'grass' && !cL.inPitLane && cR.surface === 'grass' && !cR.inPitLane) {
        const sh = new THREE.Group();
        sh.name = 'Landmark_ShanghaiMainBridge';
        sh.position.set(s.x, s.y ?? 0, s.z);
        sh.rotation.y = Math.atan2(s.tx, s.tz);
        const wingMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.38, metalness: 0.25 });
        const glassMat = new THREE.MeshStandardMaterial({
          map: createCurtainWallTexture('#27476e', '#38bdf8', false, 3, 2),
          color: 0xe0f2fe,
          roughness: 0.2,
          metalness: 0.5,
        });
        const span = barL + barR + 18;
        const deck = new THREE.Mesh(new THREE.BoxGeometry(span + 10, 4.2, 11.0), glassMat);
        deck.position.set(0, 12.2, 0);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(span + 16, 1.4, 14.0), wingMat);
        roof.position.set(0, 14.8, 0);
        sh.add(deck, roof);
        for (const sx of [-1, 1]) {
          const legX = sx * (sx > 0 ? barL + 7.5 : barR + 7.5);
          const leg = new THREE.Mesh(new THREE.BoxGeometry(5.5, 22.0, 9.0), wingMat);
          leg.position.set(legX, 4.0, 0);
          sh.add(leg);
        }
        group.add(sh);
      }
    }
  } else if (id === 'bahrain_2026') {
    const sailSpot = findSafeSpotNearFrac(trackSurface, 0.94, -(trackSurface.pitLane?.sideSign ?? 1), 36.0, 22.0, 14.0);
    if (sailSpot) {
      const sg = new THREE.Group();
      sg.name = 'Landmark_BahrainSailTower';
      sg.position.set(sailSpot.x, sailSpot.y, sailSpot.z);
      sg.rotation.y = sailSpot.yaw;
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.18 });
      const glassMat = new THREE.MeshStandardMaterial({
        map: createCurtainWallTexture('#1e3a5f', '#f59e0b', Boolean(biome?.isNight), 2, 4),
        color: 0xe2e8f0,
        roughness: 0.2,
        metalness: 0.55,
      });
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(16, 18, 12, 16), new THREE.MeshStandardMaterial({ color: 0xc2b296, roughness: 0.85 }));
      plinth.position.set(0, -4, 0);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 11.0, 62, 14), glassMat);
      core.position.set(0, 28, 0);
      const sail = new THREE.Mesh(new THREE.BoxGeometry(3.5, 68, 22), whiteMat);
      sail.position.set(0, 32, 0);
      sail.rotation.x = 0.08;
      sg.add(plinth, core, sail);
      group.add(sg);
    }
  } else if (id === 'jeddah_2026') {
    const cornicheSpot = findSafeSpotNearFrac(trackSurface, 0.56, 1, 52.0, 22.0, 18.0);
    if (cornicheSpot) {
      const jg = new THREE.Group();
      jg.name = 'Landmark_JeddahCornicheTowers';
      jg.position.set(cornicheSpot.x, cornicheSpot.y, cornicheSpot.z);
      jg.rotation.y = cornicheSpot.yaw;
      const glassMat = new THREE.MeshStandardMaterial({
        map: createCurtainWallTexture('#1e3a5f', '#38bdf8', true, 2, 5),
        color: 0xdbeafe,
        roughness: 0.2,
        metalness: 0.6,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.32,
      });
      for (const [tx, h] of [[-12, 74], [12, 62]]) {
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(16, 12, 16), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 }));
        plinth.position.set(tx, -4, 0);
        const tw = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 8.2, h, 12), glassMat);
        tw.position.set(tx, h * 0.45, 0);
        jg.add(plinth, tw);
      }
      group.add(jg);
    }
  } else if (id === 'silverstone_2026') {
    const wingSpot = findSafeSpotNearFrac(trackSurface, 0.03, -(trackSurface.pitLane?.sideSign ?? 1), 36.0, 22.0, 18.0);
    if (wingSpot) {
      const wg = new THREE.Group();
      wg.name = 'Landmark_SilverstoneWing';
      wg.position.set(wingSpot.x, wingSpot.y, wingSpot.z);
      wg.rotation.y = wingSpot.yaw;
      const aluMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.34, metalness: 0.58 });
      const glassMat = new THREE.MeshStandardMaterial({
        map: createCurtainWallTexture('#334155', '#e0f2fe', false, 4, 2),
        color: 0xf1f5f9,
        roughness: 0.22,
        metalness: 0.45,
      });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(58, 12, 22), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75 }));
      plinth.position.set(0, -4, 0);
      const body = new THREE.Mesh(new THREE.BoxGeometry(54, 14, 18), glassMat);
      body.position.set(0, 7, 0);
      const roofA = new THREE.Mesh(new THREE.BoxGeometry(34, 2.2, 24), aluMat);
      roofA.position.set(-14, 15.2, 0);
      roofA.rotation.z = 0.09;
      const roofB = new THREE.Mesh(new THREE.BoxGeometry(34, 2.2, 24), aluMat);
      roofB.position.set(14, 15.2, 0);
      roofB.rotation.z = -0.09;
      wg.add(plinth, body, roofA, roofB);
      group.add(wg);
      attachRodinLandmarkAsync(wg, 'silverstone_wing', {
        targetHeightM: 22,
        targetWidthM: 64,
        baseYOffset: -6.0,
      });
    }
  } else if (id === 'monza_2026') {
    // Villa Reale & Tribute Archi Sopraelevata all'esterno del rettilineo finale
    const templeSpot = findSafeSpotNearFrac(trackSurface, 0.88, 1, 38.0, 22.0, 16.0);
    if (templeSpot) {
      const mg = new THREE.Group();
      mg.name = 'Landmark_MonzaSopraelevataVilla';
      mg.position.set(templeSpot.x, templeSpot.y, templeSpot.z);
      mg.rotation.y = templeSpot.yaw;
      const concreteMat = new THREE.MeshStandardMaterial({ color: 0xb6afa3, roughness: 0.84 });
      const redMat = new THREE.MeshStandardMaterial({ color: 0xc81d25, roughness: 0.48 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(52, 12, 18), concreteMat);
      plinth.position.set(0, -4, 0);
      mg.add(plinth);
      for (let ax = -20; ax <= 20; ax += 8) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(2.4, 14, 6.0), concreteMat);
        col.position.set(ax, 7, -4);
        mg.add(col);
      }
      const bank = new THREE.Mesh(new THREE.BoxGeometry(50, 2.4, 13.0), concreteMat);
      bank.position.set(0, 14.5, 0);
      bank.rotation.x = 0.24;
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(50, 1.4, 0.6), redMat);
      fascia.position.set(0, 12.2, -6.5);
      mg.add(bank, fascia);
      group.add(mg);
    }
  } else if (id === 'madrid_2026') {
    const ifemaSpot = findSafeSpotNearFrac(trackSurface, 0.45, -1, 38.0, 22.0, 18.0);
    if (ifemaSpot) {
      const ig = new THREE.Group();
      ig.name = 'Landmark_MadridIFEMAHalls';
      ig.position.set(ifemaSpot.x, ifemaSpot.y, ifemaSpot.z);
      ig.rotation.y = ifemaSpot.yaw;
      const hallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.46, metalness: 0.26 });
      const glassMat = new THREE.MeshStandardMaterial({
        map: createCurtainWallTexture('#3b5a7a', '#f8fafc', false, 3, 2),
        color: 0xe0f2fe,
        roughness: 0.2,
        metalness: 0.5,
      });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(56, 12, 26), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 }));
      plinth.position.set(0, -4, 0);
      const hall = new THREE.Mesh(new THREE.BoxGeometry(52, 16, 22), glassMat);
      hall.position.set(0, 8, 0);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(56, 2.2, 26), hallMat);
      canopy.position.set(0, 16.8, 0);
      ig.add(plinth, hall, canopy);
      group.add(ig);
    }
  } else if (id === 'spa_2026') {
    // 1. Endurance Pit Building lungo il tratto La Source -> Eau Rouge
    const endSpot = findSafeSpotNearFrac(trackSurface, 0.072, pitSide, 28.0, 22.0, 12.0);
    if (endSpot) {
      const eg = new THREE.Group();
      eg.name = 'Landmark_SpaEndurancePit';
      eg.position.set(endSpot.x, endSpot.y, endSpot.z);
      eg.rotation.y = endSpot.yaw;
      const concMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 });
      const glassMat = new THREE.MeshStandardMaterial({
        map: createCurtainWallTexture('#1e293b', '#93c5fd', Boolean(biome?.isNight), 5, 2),
        color: 0xe2e8f0,
        roughness: 0.25,
        metalness: 0.45,
      });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.3 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(74, 14, 18), concMat);
      plinth.position.set(0, -6.5, 0);
      const body = new THREE.Mesh(new THREE.BoxGeometry(72, 10.5, 14), glassMat);
      body.position.set(0, 5.2, 0);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(76, 1.4, 17), roofMat);
      roof.position.set(0, 10.8, 0);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(74, 1.0, 14.5), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }));
      stripe.position.set(0, 9.8, 0);
      eg.add(plinth, body, stripe, roof);
      group.add(eg);
    }

    // 2. Grande Tribuna Gold 3 sul pendio che domina Eau Rouge / Raidillon
    const goldSpot = findSafeSpotNearFrac(trackSurface, 0.112, -pitSide, 34.0, 24.0, 14.0);
    if (goldSpot) {
      const gg = new THREE.Group();
      gg.name = 'Landmark_SpaGold3Grandstand';
      gg.position.set(goldSpot.x, goldSpot.y, goldSpot.z);
      gg.rotation.y = goldSpot.yaw;
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x3f4756, roughness: 0.8 });
      const tierMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(68, 16, 24), baseMat);
      plinth.position.set(0, -7.5, 0);
      gg.add(plinth);
      for (let tier = 0; tier < 5; tier++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(66, 2.2, 4.2), tierMat);
        step.position.set(0, 1.2 + tier * 2.1, 8.0 - tier * 3.8);
        gg.add(step);
      }
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(68, 1.2, 24), roofMat);
      canopy.position.set(0, 15.2, -1.0);
      canopy.rotation.x = 0.08;
      const accent = new THREE.Mesh(new THREE.BoxGeometry(68, 0.9, 1.2), new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4 }));
      accent.position.set(0, 14.2, 10.6);
      gg.add(canopy, accent);
      group.add(gg);
    }

    // 3. Autentico Chalet del Raidillon in legno e pietra in cima alla salita
    const chSpot = findSafeSpotNearFrac(trackSurface, 0.138, pitSide, 28.0, 18.0, 14.0);
    if (chSpot) {
      const cg = new THREE.Group();
      cg.name = 'Landmark_SpaRaidillonChalet';
      cg.position.set(chSpot.x, chSpot.y, chSpot.z);
      cg.rotation.y = chSpot.yaw;
      const stoneMat = new THREE.MeshStandardMaterial({ map: createStoneMasonryTexture(3, 2), color: 0x948979, roughness: 0.85 });
      const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.78 });
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.7 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x3f2c1e, roughness: 0.72 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(30, 14, 16), stoneMat);
      plinth.position.set(0, -6.5, 0);
      const floor1 = new THREE.Mesh(new THREE.BoxGeometry(28, 4.8, 13), stoneMat);
      floor1.position.set(0, 2.4, 0);
      const floor2 = new THREE.Mesh(new THREE.BoxGeometry(27, 4.2, 12.5), woodMat);
      floor2.position.set(0, 6.9, 0);
      const winBand = new THREE.Mesh(new THREE.BoxGeometry(26, 2.4, 12.8), glassMat);
      winBand.position.set(0, 7.0, 0);
      const pitchL = new THREE.Mesh(new THREE.BoxGeometry(29.5, 0.65, 8.2), roofMat);
      pitchL.position.set(0, 10.4, 3.4);
      pitchL.rotation.x = -0.34;
      const pitchR = new THREE.Mesh(new THREE.BoxGeometry(29.5, 0.65, 8.2), roofMat);
      pitchR.position.set(0, 10.4, -3.4);
      pitchR.rotation.x = 0.34;
      cg.add(plinth, floor1, floor2, winBand, pitchL, pitchR);
      group.add(cg);
    }
  } else if (id === 'red_bull_ring_2026') {
    const wingSpot = findSafeSpotNearFrac(trackSurface, 0.96, pitSide, 34.0, 24.0, 14.0);
    if (wingSpot) {
      const wg = new THREE.Group();
      wg.name = 'Landmark_SpielbergWing';
      wg.position.set(wingSpot.x, wingSpot.y, wingSpot.z);
      wg.rotation.y = wingSpot.yaw;
      const steelMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.28, metalness: 0.78 });
      const glassMat = new THREE.MeshStandardMaterial({
        map: createCurtainWallTexture('#1e293b', '#bae6fd', false, 4, 2),
        color: 0xf1f5f9,
        roughness: 0.22,
        metalness: 0.45,
      });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(58, 12, 22), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }));
      plinth.position.set(0, -5.5, 0);
      const hall = new THREE.Mesh(new THREE.BoxGeometry(54, 10, 16), glassMat);
      hall.position.set(0, 5.0, 0);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(62, 1.8, 22), steelMat);
      roof.position.set(0, 11.4, 1.5);
      roof.rotation.z = -0.05;
      const redRib = new THREE.Mesh(new THREE.BoxGeometry(60, 0.9, 1.1), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }));
      redRib.position.set(0, 10.4, 11.8);
      wg.add(plinth, hall, roof, redRib);
      group.add(wg);
    }
    const bullSpot = findSafeSpotNearFrac(trackSurface, 0.40, pitSide, 48.0, 26.0, 16.0);
    if (bullSpot) {
      const bg = new THREE.Group();
      bg.name = 'Landmark_SpielbergBull';
      bg.position.set(bullSpot.x, bullSpot.y, bullSpot.z);
      bg.rotation.y = bullSpot.yaw;
      const stoneMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
      const bullMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.32, metalness: 0.75 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.8 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(22, 14, 12), stoneMat);
      base.position.set(0, -4.5, 0);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(9.5, 1.1, 8, 24, Math.PI), goldMat);
      arch.position.set(0, 3.0, 0);
      const body = new THREE.Mesh(new THREE.BoxGeometry(10.5, 5.2, 4.2), bullMat);
      body.position.set(0, 6.2, 0);
      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(4.8, 6.2, 4.8), bullMat);
      shoulder.position.set(3.2, 6.8, 0);
      const horns = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.42, 6, 16, Math.PI), bullMat);
      horns.position.set(6.2, 9.6, 0);
      horns.rotation.z = -Math.PI * 0.4;
      bg.add(base, arch, body, shoulder, horns);
      group.add(bg);
    }
  } else if (id === 'barcelona_2026') {
    const bcnSpot = findSafeSpotNearFrac(trackSurface, 0.96, pitSide, 34.0, 22.0, 14.0);
    if (bcnSpot) {
      const bg = new THREE.Group();
      bg.name = 'Landmark_BarcelonaMainComplex';
      bg.position.set(bcnSpot.x, bcnSpot.y, bcnSpot.z);
      bg.rotation.y = bcnSpot.yaw;
      const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.72 });
      const ledBand = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(46, 12, 18), darkMetal);
      plinth.position.set(0, -5.5, 0);
      const hall = new THREE.Mesh(new THREE.BoxGeometry(42, 11, 14), wallMat);
      hall.position.set(-4, 5.5, 0);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 26, 16), darkMetal);
      tower.name = 'Landmark_BarcelonaScoringTower';
      tower.position.set(16, 13, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.35, 6, 20), ledBand);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(16, 22, 0);
      bg.add(plinth, hall, tower, ring);
      group.add(bg);
    }
  } else if (id === 'hungaroring_2026') {
    const huSpot = findSafeSpotNearFrac(trackSurface, 0.95, pitSide, 34.0, 22.0, 14.0);
    if (huSpot) {
      const hg = new THREE.Group();
      hg.name = 'Landmark_HungaroringNewPaddock';
      hg.position.set(huSpot.x, huSpot.y, huSpot.z);
      hg.rotation.y = huSpot.yaw;
      const glassMat = new THREE.MeshStandardMaterial({
        map: createCurtainWallTexture('#1e293b', '#bae6fd', false, 4, 2),
        color: 0xf8fafc,
        roughness: 0.25,
        metalness: 0.45,
      });
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(52, 12, 20), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }));
      plinth.position.set(0, -5.5, 0);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(48, 11.5, 15), glassMat);
      wing.position.set(0, 5.8, 0);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(52, 1.6, 19), whiteMat);
      canopy.position.set(0, 12.4, 0);
      const redBar = new THREE.Mesh(new THREE.BoxGeometry(52, 0.45, 0.6), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
      redBar.position.set(0, 12.8, 9.5);
      const greenBar = new THREE.Mesh(new THREE.BoxGeometry(52, 0.45, 0.6), new THREE.MeshStandardMaterial({ color: 0x16a34a }));
      greenBar.position.set(0, 12.0, 9.5);
      hg.add(plinth, wing, canopy, redBar, greenBar);
      group.add(hg);
    }
  } else if (id === 'zandvoort_2026') {
    const zvSpot = findSafeSpotNearFrac(trackSurface, 0.30, pitSide, 36.0, 22.0, 14.0);
    if (zvSpot) {
      const zg = new THREE.Group();
      zg.name = 'Landmark_ZandvoortDuneClub';
      zg.position.set(zvSpot.x, zvSpot.y, zvSpot.z);
      zg.rotation.y = zvSpot.yaw;
      const sandMat = new THREE.MeshStandardMaterial({ color: 0xa89772, roughness: 0.88 });
      const timberMat = new THREE.MeshStandardMaterial({ color: 0x7c5838, roughness: 0.72 });
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.7 });
      const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(44, 14, 20), sandMat);
      plinth.position.set(0, -6.5, 0);
      const pavilion = new THREE.Mesh(new THREE.BoxGeometry(38, 9.5, 14), timberMat);
      pavilion.position.set(0, 4.8, 0);
      const win = new THREE.Mesh(new THREE.BoxGeometry(36, 4.2, 14.4), glassMat);
      win.position.set(0, 5.2, 0);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(42, 1.4, 17), orangeMat);
      canopy.position.set(0, 10.2, 0);
      zg.add(plinth, pavilion, win, canopy);
      group.add(zg);
    }
  } else if (id === 'interlagos_2026') {
    const spSpot = findSafeSpotNearFrac(trackSurface, 0.24, -pitSide, 46.0, 22.0, 14.0);
    if (spSpot) {
      const ig = new THREE.Group();
      ig.name = 'Landmark_InterlagosSennaComplex';
      ig.position.set(spSpot.x, spSpot.y, spSpot.z);
      ig.rotation.y = spSpot.yaw;
      const concMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78 });
      const glassMat = new THREE.MeshStandardMaterial({
        map: createCurtainWallTexture('#1e293b', '#e2e8f0', false, 3, 4),
        color: 0xf1f5f9,
        roughness: 0.26,
        metalness: 0.48,
      });
      const canopyMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.42 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(50, 14, 22), concMat);
      plinth.position.set(0, -6.5, 0);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(46, 10, 16), glassMat);
      deck.position.set(0, 5.0, 0);
      const greenRoof = new THREE.Mesh(new THREE.BoxGeometry(48, 1.5, 18), canopyMat);
      greenRoof.position.set(0, 10.8, 0);
      ig.add(plinth, deck, greenRoof);
      // Piccoli grattacieli di San Paolo sullo sfondo lontano dietro il complesso
      for (let t = 0; t < 4; t++) {
        const th = 26 + t * 7;
        const tw = new THREE.Mesh(new THREE.BoxGeometry(10, th, 10), glassMat);
        tw.position.set(-18 + t * 12, th * 0.5, -24);
        ig.add(tw);
      }
      group.add(ig);
    }
  } else if (id === 'qatar_2026') {
    const qtSpot = findSafeSpotNearFrac(trackSurface, 0.94, pitSide, 36.0, 22.0, 14.0);
    if (qtSpot) {
      const qg = new THREE.Group();
      qg.name = 'Landmark_LusailLatticeGate';
      qg.position.set(qtSpot.x, qtSpot.y, qtSpot.z);
      qg.rotation.y = qtSpot.yaw;
      const sandStone = new THREE.MeshStandardMaterial({ color: 0xc2ab84, roughness: 0.75 });
      const goldLed = new THREE.MeshStandardMaterial({
        color: 0xd4af37,
        roughness: 0.3,
        metalness: 0.75,
        emissive: 0xd4af37,
        emissiveIntensity: biome?.isNight ? 0.45 : 0.12,
      });
      const maroonMat = new THREE.MeshStandardMaterial({ color: 0x5c0632, roughness: 0.45 });
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(48, 12, 20), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.8 }));
      plinth.position.set(0, -5.5, 0);
      const pavilion = new THREE.Mesh(new THREE.BoxGeometry(42, 12, 16), sandStone);
      pavilion.position.set(0, 6, 0);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(46, 1.8, 19), maroonMat);
      canopy.position.set(0, 13.0, 0);
      qg.add(plinth, pavilion, canopy);
      for (let k = -3; k <= 3; k++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.9, 13.5, 16.8), goldLed);
        rib.position.set(k * 5.8, 6.8, 0);
        qg.add(rib);
      }
      group.add(qg);
    }
  }

  // Cartello di benvenuto / branding circuito sul rettilineo box per ogni pista
  const signSpot = findSafeSpotNearFrac(trackSurface, 0.055, -pitSide, 14.0, 18.0);
  if (signSpot) {
    const tex = createSignTexture(
      String(trackData?.city || trackData?.name || 'F1 2026').toUpperCase(),
      String(trackData?.gpName || 'FIA FORMULA 1').toUpperCase()
    );
    if (tex) {
      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(12.0, 3.2, 0.4),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.1 })
      );
      signBoard.position.set(signSpot.x, signSpot.y + 3.0, signSpot.z);
      signBoard.rotation.y = signSpot.yaw;
      group.add(signBoard);
    }
  }

  const worldPosTmp = new THREE.Vector3();
  group.updateMatrixWorld(true);
  group.traverse((obj) => {
    if (obj !== group) {
      obj.matrixAutoUpdate = false;
      obj.updateMatrix();
    }
    if (obj.isMesh) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      let hasTransparent = false;
      let isEmissiveOnly = false;
      const upgradedMats = mats.map((m) => {
        if (!m) return m;
        if (m.transparent) hasTransparent = true;
        if ((m.emissiveIntensity ?? 0) > 1.2 || m.isMeshBasicMaterial) {
          isEmissiveOnly = true;
          return m;
        }
        if (m.isMeshStandardMaterial && !m.transparent) {
          obj.getWorldPosition(worldPosTmp);
          const isGlass = /glass|glaze|window/i.test(m.name || '') || (m.metalness > 0.4 && m.roughness < 0.32 && Boolean(m.map));
          const isConcreteOrWall = !m.map || (m.roughness ?? 0.5) >= 0.45;
          const nextMat = isConcreteOrWall && !isGlass
            ? upgradeToPhysicalMaterial(m, { diffuseRoughness: 0.5 })
            : m;
          applyStructureDetail(nextMat, {
            kind: isGlass ? 'metal' : 'building',
            useLocalBaseY: false,
            baseY: worldPosTmp.y - 2.0,
            grimeHeight: 1.4,
            grimeStrength: isGlass ? 0.1 : 0.24,
            nightWindows: !m.map && !isGlass && (m.roughness ?? 0.6) < 0.65,
            wetKind: isGlass ? 'metal' : 'hard',
          });
          return nextMat;
        }
        return m;
      });
      if (Array.isArray(obj.material)) {
        obj.material = upgradedMats;
      } else if (upgradedMats[0]) {
        obj.material = upgradedMats[0];
      }
      if (!hasTransparent && !isEmissiveOnly) {
        obj.castShadow = true;
      }
      obj.receiveShadow = true;
    }
  });
  return group;
}

/**
 * Restituisce le zone circolari di esclusione attorno ai landmark monumentali o tunnel
 * affinché edifici/tribune OSM o procedurali non si compenetrino con essi.
 */
export function computeTrackLandmarkExclusionZones(trackSurface) {
  const zones = [];
  if (!trackSurface?.samples?.length) return zones;
  const id = String(trackSurface.id || '');
  if (id === 'miami_2026') {
    const spot = findSafeSpotNearFrac(trackSurface, 0.35, -1, 76.0, 26.0);
    if (spot) zones.push({ x: spot.x, z: spot.z, radius: 66.0 });
  } else if (id === 'las_vegas_2026') {
    const spot = findSafeSpotNearFrac(trackSurface, 0.22, -1, 52.0, 24.0);
    if (spot) zones.push({ x: spot.x, z: spot.z, radius: 54.0 });
  } else if (id === 'mexico_2026') {
    const spot = findSafeSpotNearFrac(trackSurface, 0.84, 1, 34.0, 22.0);
    if (spot) zones.push({ x: spot.x, z: spot.z, radius: 48.0 });
  } else if (id === 'baku_2026') {
    const castleIdx = Math.floor(0.41 * trackSurface.sampleCount) % trackSurface.sampleCount;
    const s = trackSurface.samples[castleIdx];
    if (s) {
      for (const side of [1, -1]) {
        const bar = side > 0 ? (s.leftBarrierOffset ?? 10) : (s.rightBarrierOffset ?? 10);
        zones.push({
          x: s.x + s.nx * side * (bar + 9.5),
          z: s.z + s.nz * side * (bar + 9.5),
          radius: 30.0,
        });
      }
    }
  } else if (id === 'spa_2026') {
    const pSide = trackSurface.pitLane?.sideSign ?? -1;
    const endSpot = findSafeSpotNearFrac(trackSurface, 0.072, pSide, 28.0, 22.0, 12.0);
    if (endSpot) zones.push({ x: endSpot.x, z: endSpot.z, radius: 42.0 });
    const goldSpot = findSafeSpotNearFrac(trackSurface, 0.112, -pSide, 34.0, 24.0, 14.0);
    if (goldSpot) zones.push({ x: goldSpot.x, z: goldSpot.z, radius: 40.0 });
    const chSpot = findSafeSpotNearFrac(trackSurface, 0.138, pSide, 28.0, 18.0, 14.0);
    if (chSpot) zones.push({ x: chSpot.x, z: chSpot.z, radius: 26.0 });
  } else if (id === 'red_bull_ring_2026') {
    const pSide = trackSurface.pitLane?.sideSign ?? -1;
    const wingSpot = findSafeSpotNearFrac(trackSurface, 0.96, pSide, 34.0, 24.0, 14.0);
    if (wingSpot) zones.push({ x: wingSpot.x, z: wingSpot.z, radius: 38.0 });
    const bullSpot = findSafeSpotNearFrac(trackSurface, 0.40, pSide, 48.0, 26.0, 16.0);
    if (bullSpot) zones.push({ x: bullSpot.x, z: bullSpot.z, radius: 26.0 });
  } else if (id === 'barcelona_2026') {
    const pSide = trackSurface.pitLane?.sideSign ?? -1;
    const bcnSpot = findSafeSpotNearFrac(trackSurface, 0.96, pSide, 34.0, 22.0, 14.0);
    if (bcnSpot) zones.push({ x: bcnSpot.x, z: bcnSpot.z, radius: 34.0 });
  } else if (id === 'hungaroring_2026') {
    const pSide = trackSurface.pitLane?.sideSign ?? -1;
    const huSpot = findSafeSpotNearFrac(trackSurface, 0.95, pSide, 34.0, 22.0, 14.0);
    if (huSpot) zones.push({ x: huSpot.x, z: huSpot.z, radius: 34.0 });
  } else if (id === 'zandvoort_2026') {
    const pSide = trackSurface.pitLane?.sideSign ?? -1;
    const zvSpot = findSafeSpotNearFrac(trackSurface, 0.30, pSide, 36.0, 22.0, 14.0);
    if (zvSpot) zones.push({ x: zvSpot.x, z: zvSpot.z, radius: 30.0 });
  } else if (id === 'interlagos_2026') {
    const pSide = trackSurface.pitLane?.sideSign ?? 1;
    const spSpot = findSafeSpotNearFrac(trackSurface, 0.24, -pSide, 46.0, 22.0, 14.0);
    if (spSpot) zones.push({ x: spSpot.x, z: spSpot.z, radius: 36.0 });
  } else if (id === 'qatar_2026') {
    const pSide = trackSurface.pitLane?.sideSign ?? -1;
    const qtSpot = findSafeSpotNearFrac(trackSurface, 0.94, pSide, 36.0, 22.0, 14.0);
    if (qtSpot) zones.push({ x: qtSpot.x, z: qtSpot.z, radius: 34.0 });
  } else if (id === 'yas_marina_2026' && trackSurface.pitLane?.samples?.length) {
    const pSide = trackSurface.pitLane.sideSign ?? 1;
    const pitSamples = trackSurface.pitLane.samples;
    for (let i = 0; i < pitSamples.length; i += 4) {
      const ps = pitSamples[i];
      if (!ps.inTunnel) continue;
      const midOff = (ps.innerEdge + ps.outerBarrierOffset) * 0.5;
      const [px, pz] = getPitSampleWorldXZ(ps, pSide, midOff);
      zones.push({ x: px, z: pz, radius: 26.0 });
    }
  }
  return zones;
}

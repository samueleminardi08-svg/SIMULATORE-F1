/**
 * Architettura 3D completa e differenziata per circuito della Pit Lane e Box F1 (Fase 5).
 *
 * Componenti principali (bassi draw call tramite `mergeGeometries` + `InstancedMesh`,
 * 100% Node.js headless safe):
 * 1. Box scuderie arredati + profili architettonici dedicati per circuito (`pitStyle`:
 *    wing, monaco_compact, vegas_neon, singapore_night, monza_historic, desert_modern,
 *    street_fia, permanent_modern), più istanziazione asincrona GLB esistenti.
 * 2. Bracci aerei Pit Stop (Overhead Gantry) sopra ciascuna piazzola box.
 * 3. Muretto box realistico + 11 postazioni coperte ingegneri con schermi telemetria +
 *    catch-fence FIA con finestre segnalazione.
 * 4. Portali FIA 60/80 km/h, semaforo di uscita pit lane vivo (rosso/verde/blu) e segnaletica.
 * 5. Tunnel d'uscita sotterraneo di Yas Marina (pareti rivestite, volta curva, strisce LED
 *    a soffitto, portali e calcolo esposizione dinamica camera all'interno del tunnel).
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { F1_2026_DRIVERS } from '../config/f1_2026_data.js';
import { getTeamLogoUrl, TEAM_LOGO_INVERT_ON_DARK } from '../ui/UiTheme.js';
import { assetManager3D } from '../rendering/AssetManager3D.js';
import { applyStructureDetail } from '../rendering/StructureDetailShader.js';
import { applySurfaceDetail } from '../rendering/SurfaceDetailShader.js';
import { getPitSampleWorldXZ, queryPitLaneInto } from './PitLaneGeometry.js';

function configureTex(tex, maxAnisotropy = 16, { repeatX, repeatY, wrapS, wrapT } = {}) {
  if (!tex) return null;
  tex.colorSpace = THREE.SRGBColorSpace;
  if (wrapS !== undefined) tex.wrapS = wrapS;
  if (wrapT !== undefined) tex.wrapT = wrapT;
  if (repeatX !== undefined && repeatY !== undefined) {
    tex.repeat.set(repeatX, repeatY);
  }
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, Math.min(16, Math.floor(Number(maxAnisotropy) || 16)));
  tex.needsUpdate = true;
  return tex;
}

function normalizeForMerge(rawGeo) {
  if (!rawGeo) return null;
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  const pos = g.getAttribute('position');
  if (pos && !g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  }
  if (g !== rawGeo) rawGeo.dispose();
  return g;
}

function drawTeamSignboardCanvas(canvas, garage, driverNumbers = [], logoImg = null) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#0b1018';
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = garage.primaryColor || '#e10600';
  ctx.fillRect(0, 0, 26, 128);
  ctx.fillRect(0, 114, 512, 14);

  const badgeX = 36;
  const badgeY = 18;
  const badgeW = 76;
  const badgeH = 82;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(badgeX, badgeY, badgeW, badgeH);

  if (logoImg) {
    ctx.save();
    const tid = String(garage.teamId || '').toLowerCase();
    if (TEAM_LOGO_INVERT_ON_DARK.has(tid) && typeof ctx.filter === 'string') {
      ctx.filter = 'brightness(0) invert(1)';
    }
    const natW = logoImg.naturalWidth || logoImg.width || 1;
    const natH = logoImg.naturalHeight || logoImg.height || 1;
    const maxW = badgeW - 14;
    const maxH = badgeH - 14;
    const scale = Math.min(maxW / natW, maxH / natH);
    const drawW = natW * scale;
    const drawH = natH * scale;
    ctx.drawImage(
      logoImg,
      badgeX + (badgeW - drawW) * 0.5,
      badgeY + (badgeH - drawH) * 0.5,
      drawW,
      drawH
    );
    ctx.restore();
  } else {
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 40px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String((garage.teamIndex ?? garage.bayIndex ?? 0) + 1).padStart(2, '0'), 74, 59);
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 34px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText((garage.teamName || garage.teamId || '').toUpperCase(), 128, 48, 366);

  const numsText =
    driverNumbers.length > 0 ? driverNumbers.map((n) => `#${n}`).join('   •   ') : 'GARAGE';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 22px Arial, sans-serif';
  ctx.fillText(numsText, 128, 88, 366);
}

const _pitLogoImageCache = new Map();

function loadLogoImageAsync(url, onLoad) {
  if (typeof Image === 'undefined' || !url) return null;
  const cached = _pitLogoImageCache.get(url);
  if (cached) {
    if (cached.ready && cached.img) return cached.img;
    if (cached.callbacks && onLoad) cached.callbacks.push(onLoad);
    return null;
  }
  const entry = { img: null, ready: false, failed: false, callbacks: onLoad ? [onLoad] : [] };
  _pitLogoImageCache.set(url, entry);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    entry.img = img;
    entry.ready = true;
    const cbs = entry.callbacks;
    entry.callbacks = [];
    for (let i = 0; i < cbs.length; i++) cbs[i](img);
  };
  img.onerror = () => {
    entry.failed = true;
    entry.callbacks = [];
  };
  img.src = url;
  return null;
}

function createTeamSignboardTexture(garage, driverNumbers = [], maxAnisotropy = 16) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const logoUrl = getTeamLogoUrl(garage.teamId);
  const tex = configureTex(new THREE.CanvasTexture(canvas), maxAnisotropy);
  const immediateLogo = logoUrl
    ? loadLogoImageAsync(logoUrl, (loadedImg) => {
        if (!canvas._rebrandToken || canvas._rebrandToken === logoUrl) {
          drawTeamSignboardCanvas(canvas, canvas._garageMeta || garage, canvas._driverNums || driverNumbers, loadedImg);
          if (tex) tex.needsUpdate = true;
        }
      })
    : null;
  canvas._rebrandToken = logoUrl || '';
  canvas._garageMeta = garage;
  canvas._driverNums = driverNumbers;
  drawTeamSignboardCanvas(canvas, garage, driverNumbers, immediateLogo);
  if (tex) tex.userData = { canvas };
  return tex;
}

function createTelemetryConsoleTexture(teamColor = '#38bdf8', maxAnisotropy = 8) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#060b14';
  ctx.fillRect(0, 0, 256, 128);

  ctx.fillStyle = teamColor;
  ctx.fillRect(0, 0, 256, 10);

  // Griglia dati telemetrici / timing live stilizzata ad alto contrasto
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.lineWidth = 1;
  for (let y = 24; y < 118; y += 18) {
    ctx.beginPath();
    ctx.moveTo(8, y);
    ctx.lineTo(248, y);
    ctx.stroke();
  }
  const bars = [
    [14, 28, 86, '#22c55e'],
    [110, 28, 62, '#facc15'],
    [182, 28, 56, '#38bdf8'],
    [14, 46, 98, '#ef4444'],
    [122, 46, 70, '#a855f7'],
    [14, 64, 118, '#38bdf8'],
    [144, 64, 88, '#22c55e'],
    [14, 82, 74, '#f97316'],
    [98, 82, 130, '#e2e8f0'],
  ];
  for (const [bx, by, bw, col] of bars) {
    ctx.fillStyle = col;
    ctx.fillRect(bx, by, bw, 8);
  }
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('DELTA -0.142   S1:28.4  BOX:RDY', 12, 114);

  return configureTex(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

function createFiaSpeedSignTexture(speedLimitKmh, isEndSign, maxAnisotropy = 8) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 184);

  const cx = 128;
  const cy = 84;
  const radius = 56;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  if (isEndSign) {
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#334155';
    ctx.stroke();

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy + 34);
    ctx.lineTo(cx + 34, cy - 34);
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '900 22px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PIT EXIT', cx, 162);
  } else {
    ctx.lineWidth = 13;
    ctx.strokeStyle = '#dc2626';
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '900 54px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(speedLimitKmh), cx, cy + 3);

    ctx.fillStyle = '#facc15';
    ctx.font = '900 22px Arial, sans-serif';
    ctx.fillText('PIT LIMIT KM/H', cx, 162);
  }

  return configureTex(new THREE.CanvasTexture(canvas), maxAnisotropy);
}

function createCatchFenceAlphaTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 64; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 64);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(64, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 2);
  tex.needsUpdate = true;
  return tex;
}

function createTunnelStripeTexture(maxAnisotropy = 8) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Sfondo cemento rivestito scuro alla base, pannelli architettonici chiari sopra
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 512, 192);

  // Pannelli rivestiti Yas Marina chiari con giunti verticali netti
  ctx.fillStyle = '#dce4ee';
  ctx.fillRect(0, 12, 512, 92);
  ctx.fillStyle = '#64748b';
  for (let x = 0; x < 512; x += 128) {
    ctx.fillRect(x, 12, 4, 92);
  }

  // Doppia fascia turchese / blu Yas Marina iconica
  ctx.fillStyle = '#0891b2';
  ctx.fillRect(0, 108, 512, 22);
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(0, 130, 512, 6);

  // Chevron riflettenti gialli/bianchi ad alta visibilità sulla curva a sinistra ~95°
  for (let x = 28; x < 500; x += 84) {
    ctx.fillStyle = (x / 84) % 2 < 1 ? '#facc15' : '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(x, 148);
    ctx.lineTo(x + 26, 148);
    ctx.lineTo(x + 42, 165);
    ctx.lineTo(x + 26, 182);
    ctx.lineTo(x, 182);
    ctx.lineTo(x + 16, 165);
    ctx.closePath();
    ctx.fill();
  }

  return configureTex(new THREE.CanvasTexture(canvas), maxAnisotropy, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    repeatX: 1,
    repeatY: 1,
  });
}

function createContinuousQuadStrip(samples, pA, pB, pC, pD, doubleSided = false) {
  if (!samples || samples.length < 2) return null;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const [ax, ay, az] = pA(s, i);
    const [bx, by, bz] = pB(s, i);
    const u = i * 0.4;
    positions.push(ax, ay, az, bx, by, bz);
    uvs.push(u, 0, u, 1);

    if (i < samples.length - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
      if (doubleSided) {
        indices.push(base, base + 2, base + 1);
        indices.push(base + 1, base + 2, base + 3);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function extractFirstMeshGeometry(gltfScene) {
  if (!gltfScene) return null;
  let picked = null;
  gltfScene.updateMatrixWorld?.(true);
  gltfScene.traverse((obj) => {
    if (!picked && obj.isMesh && obj.geometry) {
      picked = {
        geometry: obj.geometry,
        material: Array.isArray(obj.material) ? obj.material[0] : obj.material,
        localMatrix: obj.matrixWorld.clone(),
      };
    }
  });
  return picked;
}

/**
 * Costruisce l'intero complesso architettonico della pit lane:
 * box F1, attrezzature, gantry aerei, muretto ingegneri, segnaletica FIA e tunnel Yas Marina.
 */
export function buildPitArchitecture3D({
  trackSurface,
  pitLane,
  biome,
  maxAnisotropy = 16,
  whiteLineMat,
  redStripeMat,
  pitRailMat,
}) {
  const root = new THREE.Group();
  root.name = 'PitArchitecture3D';

  const ownedDisposables = [];
  const trackDisposable = (item) => {
    if (item) ownedDisposables.push(item);
    return item;
  };
  let disposed = false;
  const bayBrandRefs = [];
  let _lastAppliedRebrandKey = '';

  const pitStyle = pitLane.pitStyle || 'permanent_modern';
  const { samples, sideSign, garages, stalls } = pitLane;
  const isNight = Boolean(biome?.isNight);

  // Materiali principali (garageFloorMat + garageWallMat restituiti per idratazione PBR)
  const garageFloorMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x555e6c,
      roughness: 0.42,
      metalness: 0.08,
      envMapIntensity: 0.44,
    })
  );
  const garageWallMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: pitStyle === 'desert_modern' ? 0x3b4252 : 0x222834,
      roughness: 0.80,
      metalness: 0.10,
      envMapIntensity: 0.26,
    })
  );
  const garageInteriorMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x131822,
      roughness: 0.86,
      metalness: 0.08,
      envMapIntensity: 0.22,
    })
  );
  const roofMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: pitStyle === 'wing' ? 0x94a3b8 : pitStyle === 'desert_modern' ? 0x475569 : 0x2b3240,
      roughness: pitStyle === 'wing' ? 0.36 : 0.72,
      metalness: pitStyle === 'wing' ? 0.62 : 0.20,
      envMapIntensity: pitStyle === 'wing' ? 0.55 : 0.30,
    })
  );
  const steelMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.42,
      metalness: 0.72,
      envMapIntensity: 0.45,
    })
  );
  const darkMetalMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x181d26,
      roughness: 0.48,
      metalness: 0.58,
      envMapIntensity: 0.36,
    })
  );
  const upperGlassMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: pitStyle === 'singapore_night' ? 0x0a1322 : 0x0f1c30,
      roughness: 0.18,
      metalness: 0.65,
      envMapIntensity: 0.72,
    })
  );
  const rubberCartMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x181a20,
      roughness: 0.78,
      metalness: 0.06,
      envMapIntensity: 0.24,
    })
  );
  const blanketMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.58,
      metalness: 0.14,
      envMapIntensity: 0.32,
    })
  );
  const ledStripMat = trackDisposable(
    new THREE.MeshBasicMaterial({
      color: isNight ? 0xe0f2fe : 0xf8fafc,
    })
  );
  const vegasNeonMat =
    pitStyle === 'vegas_neon'
      ? trackDisposable(
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(1.4, 0.2, 1.8),
            toneMapped: false,
          })
        )
      : null;
  const yellowBoxMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.76,
      metalness: 0.0,
      envMapIntensity: 0.34,
    })
  );
  const rubberWearMat = trackDisposable(
    new THREE.MeshStandardMaterial({
      color: 0x1b1e24,
      roughness: 0.88,
      metalness: 0.0,
      transparent: true,
      opacity: 0.52,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  // Applica dettagli PBR macro/sporco alle strutture cemento pit
  applyStructureDetail(garageWallMat, {
    kind: 'concrete',
    useLocalBaseY: false,
    baseY: 0,
    grimeHeight: 1.5,
    wetKind: 'hard',
  });
  applySurfaceDetail(garageWallMat, 'concrete');

  // 1. Pavimento interno epossidico dei 11 box
  const garageFloorSamples = samples.filter(
    (s) => s.sMeters >= pitLane.garageRowStartM - 3.0 && s.sMeters <= pitLane.garageRowEndM + 3.0
  );
  if (garageFloorSamples.length >= 2) {
    const gfPositions = [];
    const gfNormals = [];
    const gfUvs = [];
    const gfIndices = [];
    for (let i = 0; i < garageFloorSamples.length; i++) {
      const s = garageFloorSamples[i];
      const y = (s.y ?? 0) + 0.026;
      const inOff = s.garageFront - 0.1;
      const outOff = s.garageBack + 0.3;
      const ix = s.trackX + s.trackNx * sideSign * inOff;
      const iz = s.trackZ + s.trackNz * sideSign * inOff;
      const ox = s.trackX + s.trackNx * sideSign * outOff;
      const oz = s.trackZ + s.trackNz * sideSign * outOff;
      if (sideSign > 0) {
        gfPositions.push(ox, y, oz, ix, y, iz);
      } else {
        gfPositions.push(ix, y, iz, ox, y, oz);
      }
      gfNormals.push(0, 1, 0, 0, 1, 0);
      const v = s.pitArcDist / 4.0;
      const u = Math.max(0.1, Math.abs(outOff - inOff)) / 4.0;
      gfUvs.push(0, v, u, v);
      if (i < garageFloorSamples.length - 1) {
        const b = i * 2;
        gfIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const garageFloorGeo = trackDisposable(new THREE.BufferGeometry());
    garageFloorGeo.setAttribute('position', new THREE.Float32BufferAttribute(gfPositions, 3));
    garageFloorGeo.setAttribute('normal', new THREE.Float32BufferAttribute(gfNormals, 3));
    garageFloorGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gfUvs, 2));
    garageFloorGeo.setIndex(gfIndices);
    const garageFloorMesh = new THREE.Mesh(garageFloorGeo, garageFloorMat);
    garageFloorMesh.name = 'PitGarageFloor';
    garageFloorMesh.receiveShadow = true;
    root.add(garageFloorMesh);
  }

  // Mappa numeri pilota per scuderia
  const driversByTeam = {};
  for (const drv of F1_2026_DRIVERS) {
    if (!driversByTeam[drv.teamId]) driversByTeam[drv.teamId] = [];
    driversByTeam[drv.teamId].push(drv.number);
  }

  // Buckets per mergeGeometries ad alto rendimento
  let currentQualityId = 'high';
  const pitShadowCasters = [];
  const pitDetailPropMeshes = [];
  const registerPitShadow = (mesh) => {
    if (!mesh) return mesh;
    pitShadowCasters.push(mesh);
    mesh.castShadow = currentQualityId !== 'low';
    return mesh;
  };
  let pitCenterX = 0;
  let pitCenterZ = 0;
  if (garages.length > 0) {
    const gFirst = garages[0].frontPos;
    const gLast = garages[garages.length - 1].frontPos;
    pitCenterX = ((gFirst?.x ?? 0) + (gLast?.x ?? 0)) * 0.5;
    pitCenterZ = ((gFirst?.z ?? 0) + (gLast?.z ?? 0)) * 0.5;
  }
  const buckets = {
    wallShadow: [],
    interior: [],
    roofShadow: [],
    steelShadow: [],
    darkMetalShadow: [],
    upperGlassShadow: [],
    ledStrip: [],
    vegasNeon: [],
    yellowBox: [],
    whiteLine: [],
    rubberWear: [],
    gantryTruss: [],
    pitWallStands: [],
  };

  const bayTransform = new THREE.Matrix4();
  const bayPos = new THREE.Vector3();
  const bayQuat = new THREE.Quaternion();
  const bayScale = new THREE.Vector3(1, 1, 1);
  const bayEuler = new THREE.Euler();
  const localMat = new THREE.Matrix4();
  const localPos = new THREE.Vector3();
  const localQuat = new THREE.Quaternion();
  const localEuler = new THREE.Euler();

  const pushToBucket = (bucket, rawGeo, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const geo = normalizeForMerge(rawGeo);
    if (!geo) return;
    localPos.set(x, y, z);
    localEuler.set(rx, ry, rz);
    localQuat.setFromEuler(localEuler);
    localMat.compose(localPos, localQuat, bayScale);
    localMat.premultiply(bayTransform);
    geo.applyMatrix4(localMat);
    bucket.push(geo);
  };

  // Matrici per carrelli gomme con termocoperte e per props GLB asincroni
  const cartTransforms = [];
  const garagePropAnchors = {
    toolChest: [],
    shelves: [],
    powerBox: [],
    securityCam: [],
  };

  const pitWallGroup = new THREE.Group();
  pitWallGroup.name = 'PitWallEngineerStands';
  const gantryGroup = new THREE.Group();
  gantryGroup.name = 'PitOverheadGantries';
  const garagesGroup = new THREE.Group();
  garagesGroup.name = 'PitGaragesComplex';
  const raceControlGroup = new THREE.Group();
  raceControlGroup.name = 'PitRaceControlTower';
  root.add(garagesGroup, gantryGroup, pitWallGroup, raceControlGroup);

  const consoleTexCache = new Map();

  for (let idx = 0; idx < garages.length; idx++) {
    const g = garages[idx];
    const bayW = g.bayWidth;
    const depth = g.depth;
    const height = g.height;
    const pillarW = pitStyle === 'monaco_compact' ? 0.40 : 0.48;
    const fasciaH = 0.58;
    const openingH = height - 1.24;
    const canopyOverhang =
      pitStyle === 'wing'
        ? 2.85
        : pitStyle === 'singapore_night'
          ? 2.55
          : pitStyle === 'monaco_compact'
            ? 1.55
            : 2.15;

    bayPos.set(g.frontPos.x, g.frontPos.y ?? 0, g.frontPos.z);
    bayEuler.set(0, g.heading, 0);
    bayQuat.setFromEuler(bayEuler);
    bayTransform.compose(bayPos, bayQuat, bayScale);

    const bayGroup = new THREE.Group();
    bayGroup.name = `PitGarage_${g.teamId}`;
    bayGroup.position.copy(bayPos);
    bayGroup.rotation.y = g.heading;

    const toBack = sideSign;
    const toLane = -sideSign;
    const stopDeltaLat = g.garageFrontOffset - g.workingLaneOffset;
    const stopLocalX = toLane * stopDeltaLat;
    const boxW = 2.65;
    const boxL = 5.8;

    // A. Struttura Box Arredato
    // Parete posteriore esterna
    pushToBucket(
      buckets.wallShadow,
      new THREE.BoxGeometry(0.46, height, bayW + 0.04),
      toBack * (depth - 0.23),
      height * 0.5,
      0
    );
    // Parete interna scura con pannellatura attrezzature
    pushToBucket(
      buckets.interior,
      new THREE.PlaneGeometry(bayW - 0.34, openingH),
      toBack * (depth - 0.47),
      openingH * 0.5,
      0,
      0,
      toLane > 0 ? Math.PI / 2 : -Math.PI / 2,
      0
    );
    // Zoccolatura luminosa interna lungo parete posteriore
    pushToBucket(
      buckets.ledStrip,
      new THREE.BoxGeometry(0.08, 0.07, bayW - 1.2),
      toBack * (depth - 0.52),
      openingH - 0.22,
      0
    );
    // Pannelli LED soffitto interno box (2 file)
    pushToBucket(
      buckets.ledStrip,
      new THREE.BoxGeometry(1.15, 0.05, bayW - 2.0),
      toBack * (depth * 0.45),
      openingH - 0.04,
      0
    );
    // Cassonetto serranda avvolgibile aperta sopra l'architrave
    pushToBucket(
      buckets.darkMetalShadow,
      new THREE.CylinderGeometry(0.24, 0.24, bayW - pillarW * 2.1, 10),
      toBack * 0.52,
      openingH + 0.26,
      0,
      Math.PI / 2,
      0,
      0
    );

    // Divisori laterali
    pushToBucket(
      buckets.wallShadow,
      new THREE.BoxGeometry(depth, height, 0.34),
      toBack * (depth * 0.5),
      height * 0.5,
      -bayW * 0.5 + 0.17
    );
    if (idx === garages.length - 1) {
      pushToBucket(
        buckets.wallShadow,
        new THREE.BoxGeometry(depth, height, 0.34),
        toBack * (depth * 0.5),
        height * 0.5,
        bayW * 0.5 - 0.17
      );
    }

    // Pilastri frontali + architrave
    pushToBucket(
      buckets.wallShadow,
      new THREE.BoxGeometry(0.5, openingH, pillarW),
      toBack * 0.25,
      openingH * 0.5,
      -bayW * 0.5 + pillarW * 0.5
    );
    pushToBucket(
      buckets.wallShadow,
      new THREE.BoxGeometry(0.5, openingH, pillarW),
      toBack * 0.25,
      openingH * 0.5,
      bayW * 0.5 - pillarW * 0.5
    );
    const headerH = height - openingH;
    pushToBucket(
      buckets.wallShadow,
      new THREE.BoxGeometry(0.56, headerH, bayW + 0.02),
      toBack * 0.28,
      openingH + headerH * 0.5,
      0
    );

    // Ancore interne (lontane dal corridoio centrale sCenter ± 0.23 * bayW dei parcheggi vetture)
    const addAnchor = (arr, lx, ly, lz, rotY = 0) => {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, g.heading + rotY, 0));
      const p = new THREE.Vector3(lx, ly, lz).applyMatrix4(bayTransform);
      m.compose(p, q, new THREE.Vector3(1, 1, 1));
      arr.push(m);
    };
    const backWallX = toBack * (depth - 0.92);
    const sideWallZ = Math.max(2.4, bayW * 0.5 - 0.68);
    addAnchor(garagePropAnchors.toolChest, backWallX, 0.03, 0, toLane > 0 ? Math.PI / 2 : -Math.PI / 2);
    addAnchor(garagePropAnchors.shelves, toBack * (depth * 0.72), 0.03, -sideWallZ, 0);
    addAnchor(garagePropAnchors.powerBox, toBack * (depth * 0.72), 0.03, sideWallZ, Math.PI);
    addAnchor(garagePropAnchors.securityCam, toBack * 0.12, openingH - 0.2, -bayW * 0.5 + pillarW + 0.12, toLane > 0 ? Math.PI / 2 : -Math.PI / 2);
    // Carrelli porta-gomme ai due lati interni del box
    addAnchor(cartTransforms, toBack * (depth * 0.42), 0.03, -sideWallZ + 0.35, 0);
    addAnchor(cartTransforms, toBack * (depth * 0.42), 0.03, sideWallZ - 0.35, 0);

    // B. Profili Architettonici per Circuito (`pitStyle`)
    const upperH =
      pitStyle === 'monaco_compact'
        ? 2.25
        : pitStyle === 'vegas_neon' || pitStyle === 'wing'
          ? 3.2
          : 2.75;
    const roofDepth = depth + canopyOverhang;
    const roofCenterLocalX = toBack * (depth * 0.5 - canopyOverhang * 0.5);

    if (pitStyle === 'wing') {
      // Silverstone The Wing: tetto inclinato ad ala + montanti obliqui + vetrata obliqua
      const wingTilt = toLane * 0.16;
      pushToBucket(
        buckets.roofShadow,
        new THREE.BoxGeometry(roofDepth + 1.2, 0.34, bayW + 0.06),
        roofCenterLocalX + toLane * 0.3,
        height + 0.32,
        0,
        0,
        0,
        wingTilt
      );
      pushToBucket(
        buckets.upperGlassShadow,
        new THREE.BoxGeometry(depth * 0.88, upperH, bayW + 0.02),
        toBack * (depth * 0.5),
        height + upperH * 0.48,
        0,
        0,
        0,
        wingTilt * 0.45
      );
      pushToBucket(
        buckets.steelShadow,
        new THREE.BoxGeometry(0.18, upperH + 0.9, 0.22),
        toLane * 0.22,
        height + upperH * 0.5,
        -bayW * 0.46,
        0,
        0,
        toLane * 0.12
      );
    } else if (pitStyle === 'vegas_neon') {
      // Las Vegas Paddock Building: terrazze VIP illuminate + fasce LED neon dinamiche
      pushToBucket(
        buckets.roofShadow,
        new THREE.BoxGeometry(roofDepth + 0.8, 0.42, bayW + 0.04),
        roofCenterLocalX,
        height - 0.20,
        0
      );
      pushToBucket(
        buckets.upperGlassShadow,
        new THREE.BoxGeometry(depth * 0.9, upperH, bayW + 0.02),
        toBack * (depth * 0.54),
        height + upperH * 0.5,
        0
      );
      // Terrazza VIP sporgente con ringhiera vetrata
      pushToBucket(
        buckets.roofShadow,
        new THREE.BoxGeometry(canopyOverhang + 0.6, 0.24, bayW + 0.04),
        toLane * (canopyOverhang * 0.5),
        height + upperH - 0.12,
        0
      );
      pushToBucket(
        buckets.vegasNeon,
        new THREE.BoxGeometry(0.16, 0.16, bayW - 0.1),
        toLane * (canopyOverhang + 0.25),
        height + upperH - 0.08,
        0
      );
      pushToBucket(
        buckets.vegasNeon,
        new THREE.BoxGeometry(0.14, 0.12, bayW - 0.1),
        toLane * (canopyOverhang + 0.04),
        height + 0.06,
        0
      );
    } else if (pitStyle === 'singapore_night') {
      // Singapore Marina Bay: pensilina luminosa ad alta intensità + finiture scure
      pushToBucket(
        buckets.roofShadow,
        new THREE.BoxGeometry(roofDepth, 0.36, bayW + 0.04),
        roofCenterLocalX,
        height - 0.18,
        0
      );
      pushToBucket(
        buckets.ledStrip,
        new THREE.BoxGeometry(canopyOverhang * 0.72, 0.08, bayW - 0.8),
        toLane * (canopyOverhang * 0.45),
        height - 0.38,
        0
      );
      pushToBucket(
        buckets.upperGlassShadow,
        new THREE.BoxGeometry(depth * 0.86, upperH, bayW + 0.04),
        toBack * (depth * 0.52),
        height + upperH * 0.5,
        0
      );
      if (idx === 0) {
        // Torre di controllo scura all'inizio edificio box
        pushToBucket(
          buckets.darkMetalShadow,
          new THREE.BoxGeometry(depth * 0.72, 4.4, 5.2),
          toBack * (depth * 0.45),
          height + upperH + 2.2,
          -bayW * 0.22
        );
      }
    } else if (pitStyle === 'monza_historic') {
      // Monza: edificio box lineare + torretta cronometraggio + podio sospeso sopra il muretto
      pushToBucket(
        buckets.roofShadow,
        new THREE.BoxGeometry(roofDepth, 0.38, bayW + 0.04),
        roofCenterLocalX,
        height - 0.19,
        0
      );
      pushToBucket(
        buckets.upperGlassShadow,
        new THREE.BoxGeometry(depth * 0.85, upperH, bayW + 0.04),
        toBack * (depth * 0.5),
        height + upperH * 0.5,
        0
      );
      if (idx === Math.floor(garages.length / 2)) {
        // Podio sospeso iconico verso la pista + torretta cronometraggio
        const pitWallInner = g.pitWallInnerOffset ?? pitLane.pitWallInnerNominal;
        const podiumReach = Math.max(4.0, g.garageFrontOffset - pitWallInner + 1.8);
        pushToBucket(
          buckets.steelShadow,
          new THREE.BoxGeometry(podiumReach, 0.42, 7.2),
          toLane * (podiumReach * 0.5),
          height + upperH + 0.6,
          0
        );
        pushToBucket(
          buckets.ledStrip,
          new THREE.BoxGeometry(0.18, 0.24, 6.8),
          toLane * podiumReach,
          height + upperH + 0.6,
          0
        );
      }
    } else if (pitStyle === 'monaco_compact') {
      // Monaco Boulevard Albert 1er: struttura compatta doppia altezza + passerelle ravvicinate
      pushToBucket(
        buckets.roofShadow,
        new THREE.BoxGeometry(roofDepth, 0.34, bayW + 0.04),
        roofCenterLocalX,
        height - 0.17,
        0
      );
      pushToBucket(
        buckets.upperGlassShadow,
        new THREE.BoxGeometry(depth * 0.82, upperH, bayW + 0.04),
        toBack * (depth * 0.5),
        height + upperH * 0.5,
        0
      );
      pushToBucket(
        buckets.steelShadow,
        new THREE.BoxGeometry(0.14, 0.95, bayW - 0.2),
        toLane * (canopyOverhang - 0.15),
        height + 0.48,
        0
      );
    } else {
      // 'desert_modern', 'street_fia', 'permanent_modern'
      pushToBucket(
        buckets.roofShadow,
        new THREE.BoxGeometry(roofDepth, 0.38, bayW + 0.04),
        roofCenterLocalX,
        height - 0.19,
        0
      );
      pushToBucket(
        buckets.upperGlassShadow,
        new THREE.BoxGeometry(depth * 0.86, upperH, bayW + 0.04),
        toBack * (depth * 0.52),
        height + upperH * 0.5,
        0
      );
      // Montanti vetrata verticale + frangisole
      pushToBucket(
        buckets.steelShadow,
        new THREE.BoxGeometry(0.18, upperH, 0.18),
        toBack * 0.08,
        height + upperH * 0.5,
        -bayW * 0.25
      );
      pushToBucket(
        buckets.steelShadow,
        new THREE.BoxGeometry(0.18, upperH, 0.18),
        toBack * 0.08,
        height + upperH * 0.5,
        bayW * 0.25
      );
      if (pitStyle === 'desert_modern') {
        // Frangisole orizzontali desertici
        pushToBucket(
          buckets.roofShadow,
          new THREE.BoxGeometry(0.45, 0.12, bayW + 0.02),
          toLane * (canopyOverhang * 0.65),
          height + upperH * 0.78,
          0
        );
      }
    }

    // Striscia LED sottoporta box
    pushToBucket(
      buckets.ledStrip,
      new THREE.BoxGeometry(0.18, 0.06, bayW - 1.3),
      toLane * (canopyOverhang * 0.48),
      openingH + 0.08,
      0
    );

    // Fascia colore ufficiale team + insegna frontale nitida + bordi laterali piazzola pit
    const teamAccentMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: g.primaryColor,
        roughness: 0.40,
        metalness: 0.14,
        envMapIntensity: 0.44,
      })
    );
    const accentParts = [];
    const fasciaGeo = normalizeForMerge(new THREE.BoxGeometry(0.14, fasciaH, bayW - 0.12));
    fasciaGeo.translate(toLane * (canopyOverhang - 0.05), height - 0.28, 0);
    accentParts.push(fasciaGeo);

    const sideLineL = normalizeForMerge(new THREE.PlaneGeometry(0.16, boxL));
    sideLineL.rotateX(-Math.PI / 2);
    sideLineL.translate(stopLocalX - boxW * 0.5, 0.036, 0);
    accentParts.push(sideLineL);

    const sideLineR = normalizeForMerge(new THREE.PlaneGeometry(0.16, boxL));
    sideLineR.rotateX(-Math.PI / 2);
    sideLineR.translate(stopLocalX + boxW * 0.5, 0.036, 0);
    accentParts.push(sideLineR);

    const mergedAccent = trackDisposable(mergeGeometries(accentParts, false));
    for (const ag of accentParts) ag.dispose();
    if (mergedAccent) {
      bayGroup.add(new THREE.Mesh(mergedAccent, teamAccentMat));
    }

    const signW = Math.min(bayW - 1.2, 11.5);
    const signH = 1.18;
    const signTex = trackDisposable(
      createTeamSignboardTexture(g, driversByTeam[g.teamId] || [], maxAnisotropy)
    );
    const signMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        map: signTex,
        color: 0xffffff,
        roughness: 0.46,
        metalness: 0.06,
        envMapIntensity: 0.35,
        emissive: isNight ? new THREE.Color(0x1e293b) : new THREE.Color(0x000000),
        emissiveMap: isNight ? signTex : null,
        emissiveIntensity: isNight ? 0.60 : 0.0,
      })
    );
    const signGeo = trackDisposable(new THREE.PlaneGeometry(signW, signH));
    const signBoard = new THREE.Mesh(signGeo, signMat);
    signBoard.position.set(toLane * (canopyOverhang + 0.06), height + 0.48, 0);
    signBoard.rotation.y = toLane > 0 ? Math.PI / 2 : -Math.PI / 2;
    bayGroup.add(signBoard);

    bayBrandRefs[idx] = {
      bayIndex: idx,
      baseGarage: g,
      teamAccentMat,
      signMat,
      signTex,
      consoleMat: null,
    };

    // Piazzola arresto: barra gialla ruote anteriori, barra bianca posteriore, traccia gomma F1
    pushToBucket(
      buckets.yellowBox,
      new THREE.PlaneGeometry(boxW, 0.24),
      stopLocalX,
      0.037,
      boxL * 0.5,
      -Math.PI / 2,
      0,
      0
    );
    pushToBucket(
      buckets.whiteLine,
      new THREE.PlaneGeometry(boxW, 0.18),
      stopLocalX,
      0.037,
      -boxL * 0.5,
      -Math.PI / 2,
      0,
      0
    );
    pushToBucket(
      buckets.rubberWear,
      new THREE.PlaneGeometry(boxW * 0.84, boxL * 0.88),
      stopLocalX,
      0.033,
      0,
      -Math.PI / 2,
      0,
      0
    );

    garagesGroup.add(bayGroup);

    // C. Braccio Aereo Pit Stop (Overhead Gantry Boom) sopra ogni piazzola team
    const gantrySpan = Math.max(2.6, Math.abs(stopLocalX) + 0.65);
    const gantryBoomH = 2.95;
    const gantryCenterX = toLane * (gantrySpan * 0.5 - 0.15);
    pushToBucket(
      buckets.gantryTruss,
      new THREE.BoxGeometry(gantrySpan, 0.14, 0.24),
      gantryCenterX,
      gantryBoomH,
      0
    );
    // Montante laterale + tirante obliquo verso l'architrave
    pushToBucket(
      buckets.gantryTruss,
      new THREE.BoxGeometry(0.18, 1.35, 0.22),
      toBack * 0.12,
      gantryBoomH + 0.65,
      0
    );
    pushToBucket(
      buckets.gantryTruss,
      new THREE.BoxGeometry(gantrySpan * 0.72, 0.08, 0.08),
      toLane * (gantrySpan * 0.34),
      gantryBoomH + 0.42,
      0,
      0,
      0,
      toLane * -0.26
    );
    // Modulo testa telecamera FIA + pod segnali al centro piazzola
    pushToBucket(
      buckets.darkMetalShadow,
      new THREE.BoxGeometry(0.75, 0.18, 0.32),
      stopLocalX,
      gantryBoomH - 0.16,
      0
    );
    // 2 tubi aria compressa pendenti sul lato interno ed esterno del box
    pushToBucket(
      buckets.darkMetalShadow,
      new THREE.CylinderGeometry(0.035, 0.035, 1.45, 8),
      stopLocalX - 0.72,
      gantryBoomH - 0.8,
      0.35
    );
    pushToBucket(
      buckets.darkMetalShadow,
      new THREE.CylinderGeometry(0.035, 0.035, 1.45, 8),
      stopLocalX + 0.72,
      gantryBoomH - 0.8,
      -0.35
    );

    // D. Muretto Box Scuderia: Postazione Muretto Ingegneri (Pit Wall Stand)
    const wallMidOffset = (g.pitWallInnerOffset ?? pitLane.pitWallInnerNominal) + 0.32;
    const pitWallDeltaLat = g.garageFrontOffset - wallMidOffset;
    const standLocalX = toLane * pitWallDeltaLat;
    const standLen = Math.min(5.6, bayW * 0.68);
    const standW = 1.42;
    const wallTopY = 1.12;

    // Piattaforma base muretto + tettoia scuderia
    pushToBucket(
      buckets.pitWallStands,
      new THREE.BoxGeometry(standW, 0.16, standLen),
      standLocalX,
      wallTopY + 0.08,
      0
    );
    pushToBucket(
      buckets.pitWallStands,
      new THREE.BoxGeometry(standW + 0.25, 0.14, standLen + 0.25),
      standLocalX,
      wallTopY + 2.15,
      0
    );
    // 4 montanti angolari
    for (const sx of [-standW * 0.44, standW * 0.44]) {
      for (const sz of [-standLen * 0.46, standLen * 0.46]) {
        pushToBucket(
          buckets.darkMetalShadow,
          new THREE.BoxGeometry(0.08, 2.05, 0.08),
          standLocalX + sx,
          wallTopY + 1.10,
          sz
        );
      }
    }
    // 4 sedute ingegneri sul muretto
    for (let seat = 0; seat < 4; seat++) {
      const sz = -standLen * 0.33 + (seat / 3) * (standLen * 0.66);
      pushToBucket(
        buckets.darkMetalShadow,
        new THREE.BoxGeometry(0.42, 0.78, 0.44),
        standLocalX + toBack * 0.26,
        wallTopY + 0.56,
        sz
      );
    }

    // Console schermi telemetria emissivi lungo la postazione muretto
    const consoleColorKey = g.primaryColor || '#38bdf8';
    let consoleMat = consoleTexCache.get(consoleColorKey);
    if (!consoleMat) {
      const consoleTex = trackDisposable(createTelemetryConsoleTexture(consoleColorKey, 8));
      consoleMat = trackDisposable(
        new THREE.MeshStandardMaterial({
          map: consoleTex,
          color: 0xffffff,
          emissive: 0xffffff,
          emissiveMap: consoleTex,
          emissiveIntensity: isNight ? 1.15 : 0.72,
          roughness: 0.35,
        })
      );
      consoleTexCache.set(consoleColorKey, consoleMat);
    }
    const screenGeo = trackDisposable(new THREE.BoxGeometry(0.14, 0.42, standLen * 0.84));
    const screenMesh = new THREE.Mesh(screenGeo, consoleMat);
    if (bayBrandRefs[idx]) {
      bayBrandRefs[idx].consoleMat = consoleMat;
    }
    screenMesh.position.set(standLocalX + toLane * 0.36, wallTopY + 0.92, 0);
    screenMesh.rotation.z = toLane * 0.22;
    const screenWrap = new THREE.Group();
    screenWrap.position.copy(bayPos);
    screenWrap.rotation.y = g.heading;
    screenWrap.add(screenMesh);
    pitWallGroup.add(screenWrap);
  }

  // E. Catch-Fence FIA lungo il muretto box (con varchi puliti sopra le postazioni ingegneri)
  const fenceMaskFn = (s) => {
    for (let i = 0; i < garages.length; i++) {
      if (Math.abs(s.sMeters - garages[i].sCenterM) < 2.15) {
        return true; // Finestra libera davanti agli ingegneri per tabelle segnalazione
      }
    }
    return false;
  };
  const wallPostSamples = samples.filter((s) => s.hasPitWall);
  if (wallPostSamples.length >= 2) {
    // Montanti ogni ~5m
    let lastPostS = -Infinity;
    for (let i = 0; i < wallPostSamples.length; i++) {
      const s = wallPostSamples[i];
      if (s.sMeters - lastPostS < 5.2 || fenceMaskFn(s)) continue;
      lastPostS = s.sMeters;
      const midOff = (s.pitWallInner + s.pitWallOuter) * 0.5;
      const px = s.trackX + s.trackNx * sideSign * midOff;
      const pz = s.trackZ + s.trackNz * sideSign * midOff;
      const postGeo = normalizeForMerge(new THREE.BoxGeometry(0.10, 1.65, 0.10));
      postGeo.translate(px, (s.y ?? 0) + 1.12 + 0.825, pz);
      buckets.darkMetalShadow.push(postGeo);
    }

    // Rete catch-fence semi-trasparente (solo nei segmenti tra le finestre pit-board)
    const catchAlpha = trackDisposable(createCatchFenceAlphaTexture());
    const catchFenceMat = trackDisposable(
      new THREE.MeshBasicMaterial({
        color: 0x94a3b8,
        alphaMap: catchAlpha,
        transparent: true,
        opacity: catchAlpha ? 0.52 : 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const fencePos = [];
    const fenceUv = [];
    const fenceIdx = [];
    for (let i = 0; i < wallPostSamples.length - 1; i++) {
      const a = wallPostSamples[i];
      const b = wallPostSamples[i + 1];
      if (fenceMaskFn(a) || fenceMaskFn(b)) continue;
      const offA = (a.pitWallInner + a.pitWallOuter) * 0.5;
      const offB = (b.pitWallInner + b.pitWallOuter) * 0.5;
      const ax = a.trackX + a.trackNx * sideSign * offA;
      const az = a.trackZ + a.trackNz * sideSign * offA;
      const bx = b.trackX + b.trackNx * sideSign * offB;
      const bz = b.trackZ + b.trackNz * sideSign * offB;
      const base = fencePos.length / 3;
      const ay0 = (a.y ?? 0) + 1.14;
      const ay1 = ay0 + 1.56;
      const by0 = (b.y ?? 0) + 1.14;
      const by1 = by0 + 1.56;
      fencePos.push(ax, ay0, az, ax, ay1, az, bx, by1, bz, bx, by0, bz);
      fenceUv.push(0, 0, 0, 1, 1, 1, 1, 0);
      fenceIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    if (fenceIdx.length > 0) {
      const fenceGeo = trackDisposable(new THREE.BufferGeometry());
      fenceGeo.setAttribute('position', new THREE.Float32BufferAttribute(fencePos, 3));
      fenceGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fenceUv, 2));
      fenceGeo.setIndex(fenceIdx);
      fenceGeo.computeVertexNormals();
      const fenceMesh = new THREE.Mesh(fenceGeo, catchFenceMat);
      fenceMesh.name = 'PitCatchFence';
      pitWallGroup.add(fenceMesh);
    }
  }

  // E2. Torre Direzione Gara FIA integrata direttamente sul complesso Pit Building (zero torri casuali in C1)
  if (garages.length > 0) {
    const anchorG = garages[Math.min(garages.length - 1, Math.floor(garages.length * 0.42))];
    const rcPos = anchorG.frontPos;
    if (rcPos) {
      const toBack = sideSign;
      const toLane = -sideSign;
      const towerBaseH = anchorG.height + 2.6;
      const towerH = pitStyle === 'monaco_compact' ? 7.8 : pitStyle === 'wing' ? 10.6 : 9.4;
      const towerW = pitStyle === 'monaco_compact' ? 10.5 : 14.0;
      const towerD = anchorG.depth * 0.85;
      const towerLocalX = toBack * (anchorG.depth * 0.56);

      const rcWrap = new THREE.Group();
      rcWrap.name = 'PitRaceControlWrap';
      rcWrap.position.set(rcPos.x, rcPos.y ?? 0, rcPos.z);
      rcWrap.rotation.y = anchorG.heading;

      const rcCoreMat = trackDisposable(
        new THREE.MeshStandardMaterial({
          color: pitStyle === 'wing' ? 0x64748b : pitStyle === 'desert_modern' ? 0x475569 : 0x262f3e,
          roughness: 0.44,
          metalness: 0.42,
        })
      );
      const rcGlassMat = trackDisposable(
        new THREE.MeshStandardMaterial({
          color: pitStyle === 'singapore_night' ? 0x0b1628 : 0x0f1f36,
          roughness: 0.14,
          metalness: 0.84,
          emissive: isNight ? 0x38bdf8 : 0x0f172a,
          emissiveIntensity: isNight ? 0.55 : 0.12,
        })
      );
      const rcCanopyMat = trackDisposable(
        new THREE.MeshStandardMaterial({
          color: pitStyle === 'vegas_neon' ? 0x0f172a : 0xe2e8f0,
          roughness: 0.36,
          metalness: 0.35,
        })
      );

      // Basamento strutturale ancorato sopra il livello superiore box
      const plinth = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(towerD * 0.72, towerBaseH, towerW * 0.76)), rcCoreMat);
      plinth.position.set(towerLocalX, towerBaseH * 0.5, 0);
      plinth.castShadow = true;
      plinth.receiveShadow = true;

      // Sala Direzione Gara vetrata a sbalzo verso la corsia box
      const deckY = towerBaseH + towerH * 0.52;
      const ctrlDeck = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(towerD * 0.94, towerH * 0.54, towerW)), rcGlassMat);
      ctrlDeck.position.set(towerLocalX + toLane * 0.8, deckY, 0);
      ctrlDeck.castShadow = true;
      ctrlDeck.receiveShadow = true;

      // Pensilina superiore + antenne telemetria FIA
      const roofTop = new THREE.Mesh(trackDisposable(new THREE.BoxGeometry(towerD * 1.12, 0.55, towerW * 1.08)), rcCanopyMat);
      roofTop.position.set(towerLocalX + toLane * 1.0, deckY + towerH * 0.32, 0);
      roofTop.castShadow = true;

      const mast = new THREE.Mesh(trackDisposable(new THREE.CylinderGeometry(0.10, 0.22, 5.2, 8)), rcCoreMat);
      mast.position.set(towerLocalX, deckY + towerH * 0.32 + 2.6, -towerW * 0.28);

      // Insegna frontale "RACE CONTROL"
      const signTex = trackDisposable(
        createTeamSignboardTexture(
          { teamIndex: 25, teamId: 'fia', teamName: 'RACE CONTROL', primaryColor: '#e10600' },
          ['FIA'],
          maxAnisotropy
        )
      );
      const rcBanner = new THREE.Mesh(
        trackDisposable(new THREE.PlaneGeometry(towerW * 0.82, 1.05)),
        trackDisposable(
          new THREE.MeshStandardMaterial({
            map: signTex,
            color: 0xffffff,
            roughness: 0.4,
            emissive: isNight ? 0x1e293b : 0x000000,
            emissiveMap: isNight ? signTex : null,
            emissiveIntensity: isNight ? 0.65 : 0.0,
          })
        )
      );
      rcBanner.position.set(towerLocalX + toLane * (towerD * 0.48 + 0.86), deckY - towerH * 0.31, 0);
      rcBanner.rotation.y = toLane > 0 ? Math.PI / 2 : -Math.PI / 2;

      rcWrap.add(plinth, ctrlDeck, roofTop, mast, rcBanner);
      raceControlGroup.add(rcWrap);
    }
  }

  // F. Carrelli Gomme con Termocoperte (InstancedMesh) + Idratazione Asincrona GLB Garage
  if (cartTransforms.length > 0) {
    const tirePartA = normalizeForMerge(new THREE.CylinderGeometry(0.35, 0.35, 0.34, 14));
    tirePartA.rotateX(Math.PI / 2);
    tirePartA.translate(0, 0.42, -0.34);
    const tirePartB = normalizeForMerge(new THREE.CylinderGeometry(0.35, 0.35, 0.34, 14));
    tirePartB.rotateX(Math.PI / 2);
    tirePartB.translate(0, 0.42, 0.04);
    const tirePartC = normalizeForMerge(new THREE.CylinderGeometry(0.35, 0.35, 0.34, 14));
    tirePartC.rotateX(Math.PI / 2);
    tirePartC.translate(0, 0.42, 0.42);
    const mergedRackGeo = trackDisposable(mergeGeometries([tirePartA, tirePartB, tirePartC], false));
    tirePartA.dispose();
    tirePartB.dispose();
    tirePartC.dispose();
    if (mergedRackGeo) {
      const rackInst = new THREE.InstancedMesh(mergedRackGeo, blanketMat, cartTransforms.length);
      rackInst.name = 'PitGarageTireWarmers';
      registerPitShadow(rackInst);
      for (let i = 0; i < cartTransforms.length; i++) {
        rackInst.setMatrixAt(i, cartTransforms[i]);
      }
      rackInst.instanceMatrix.needsUpdate = true;
      garagesGroup.add(rackInst);
    }
  }

  // Caricamento asincrono sicuro dei GLB già presenti in `assets/3d/models/garage/*`
  if (typeof window !== 'undefined') {
    const glbSlots = [
      { id: 'metal_tool_chest', anchors: garagePropAnchors.toolChest, scale: 0.95 },
      { id: 'steel_frame_shelves_01', anchors: garagePropAnchors.shelves, scale: 0.85 },
      { id: 'power_box_01', anchors: garagePropAnchors.powerBox, scale: 0.9 },
      { id: 'security_camera_01', anchors: garagePropAnchors.securityCam, scale: 1.0 },
    ];
    for (const slot of glbSlots) {
      if (!slot.anchors.length) continue;
      assetManager3D.loadModel('garage', slot.id).then((gltf) => {
        if (disposed || !gltf?.scene) return;
        const picked = extractFirstMeshGeometry(gltf.scene);
        if (!picked) return;
        const count = slot.anchors.length;
        const cloneGeo = trackDisposable(picked.geometry.clone());
        const instMat = trackDisposable(
          picked.material?.clone?.() ||
            new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.4 })
        );
        const inst = new THREE.InstancedMesh(cloneGeo, instMat, count);
        inst.name = `PitGarageProp_${slot.id}`;
        inst.castShadow = false;
        inst.receiveShadow = true;
        inst.visible = currentQualityId === 'high' || currentQualityId === 'ultra';
        pitDetailPropMeshes.push(inst);
        const scaleMat = new THREE.Matrix4().makeScale(slot.scale, slot.scale, slot.scale);
        const finalMat = new THREE.Matrix4();
        for (let i = 0; i < count; i++) {
          finalMat.multiplyMatrices(slot.anchors[i], scaleMat);
          inst.setMatrixAt(i, finalMat);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.matrixAutoUpdate = false;
        inst.updateMatrix();
        garagesGroup.add(inst);
      });
    }
  }

  // Merge dei bucket strutturali dei Box + Muretto + Gantry
  const emitBucket = (bucket, mat, castShadow, receiveShadow, name, parent = garagesGroup) => {
    if (!bucket.length) return null;
    const geo = trackDisposable(mergeGeometries(bucket, false));
    for (const g of bucket) g.dispose();
    if (!geo) return null;
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    if (castShadow) {
      registerPitShadow(m);
    } else {
      m.castShadow = false;
    }
    m.receiveShadow = receiveShadow;
    parent.add(m);
    return m;
  };

  emitBucket(buckets.wallShadow, garageWallMat, true, true, 'PitGaragesWalls');
  emitBucket(buckets.interior, garageInteriorMat, false, false, 'PitGaragesInterior');
  emitBucket(buckets.roofShadow, roofMat, true, true, 'PitGaragesRoof');
  emitBucket(buckets.steelShadow, steelMat, true, true, 'PitGaragesSteel');
  emitBucket(buckets.darkMetalShadow, darkMetalMat, true, true, 'PitGaragesHardware');
  emitBucket(buckets.upperGlassShadow, upperGlassMat, true, true, 'PitGaragesUpperGlass');
  emitBucket(buckets.ledStrip, ledStripMat, false, false, 'PitGaragesLedBars');
  if (vegasNeonMat) {
    emitBucket(buckets.vegasNeon, vegasNeonMat, false, false, 'PitVegasNeonTrim');
  }
  emitBucket(buckets.yellowBox, yellowBoxMat, false, false, 'PitGaragesYellowBars');
  if (whiteLineMat) emitBucket(buckets.whiteLine, whiteLineMat, false, false, 'PitGaragesWhiteBars');
  emitBucket(buckets.rubberWear, rubberWearMat, false, false, 'PitBoxRubberWear');
  emitBucket(buckets.gantryTruss, steelMat, true, true, 'PitOverheadGantriesMesh', gantryGroup);
  emitBucket(buckets.pitWallStands, steelMat, true, true, 'PitWallEngineerStandsMesh', pitWallGroup);

  // 4. Portali FIA 60/80 km/h & Semaforo di Uscita Pit Lane Live
  const signageGroup = new THREE.Group();
  signageGroup.name = 'PitFiaSignage';
  root.add(signageGroup);

  let exitLightMatRed = null;
  let exitLightMatGreen = null;
  let exitLightMatBlue = null;

  const buildSpeedPortal = (frame, isEndSign) => {
    if (!frame) return;
    const laneSpan = Math.max(4.4, frame.garageFront - frame.pitWallOuter);
    const midOffset = (frame.pitWallOuter + frame.garageFront) * 0.5;
    const heading = Math.atan2(frame.trackTx, frame.trackTz);
    const portal = new THREE.Group();
    portal.name = isEndSign ? 'PitExitFiaPortal' : 'PitEntryFiaPortal';
    portal.position.set(
      frame.trackX + frame.trackNx * sideSign * midOffset,
      frame.y ?? 0,
      frame.trackZ + frame.trackNz * sideSign * midOffset
    );
    portal.rotation.y = heading;

    const beamH = 4.35;
    const colGeo = trackDisposable(new THREE.BoxGeometry(0.24, beamH, 0.24));
    const colL = new THREE.Mesh(colGeo, steelMat);
    colL.position.set(-laneSpan * 0.5 - 0.12, beamH * 0.5, 0);
    registerPitShadow(colL);
    const colR = new THREE.Mesh(colGeo, steelMat);
    colR.position.set(laneSpan * 0.5 + 0.12, beamH * 0.5, 0);
    registerPitShadow(colR);

    const spanBeamGeo = trackDisposable(new THREE.BoxGeometry(laneSpan + 0.6, 0.34, 0.28));
    const spanBeam = new THREE.Mesh(spanBeamGeo, steelMat);
    spanBeam.position.set(0, beamH - 0.17, 0);
    registerPitShadow(spanBeam);
    portal.add(colL, colR, spanBeam);

    // Pannello cartello FIA 60/80 km/h o fine limite
    const signTex = trackDisposable(
      createFiaSpeedSignTexture(pitLane.speedLimitKmh, isEndSign, maxAnisotropy)
    );
    const signMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        map: signTex,
        color: 0xffffff,
        roughness: 0.42,
        emissive: isNight ? new THREE.Color(0x334155) : new THREE.Color(0x000000),
        emissiveMap: isNight ? signTex : null,
        emissiveIntensity: isNight ? 0.55 : 0.0,
        side: THREE.DoubleSide,
      })
    );
    const signBoard = new THREE.Mesh(trackDisposable(new THREE.PlaneGeometry(2.1, 1.55)), signMat);
    signBoard.position.set(isEndSign ? -0.9 : 0, beamH + 0.82, 0);
    portal.add(signBoard);

    if (isEndSign) {
      // Semaforo FIA a 3 luci (Rosso / Verde / Blu traffico in arrivo) all'uscita pit lane
      const lightBox = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(0.68, 1.52, 0.38)),
        darkMetalMat
      );
      lightBox.position.set(laneSpan * 0.32, beamH - 0.92, 0.12);
      portal.add(lightBox);

      const lensGeo = trackDisposable(new THREE.CylinderGeometry(0.16, 0.16, 0.42, 14));
      lensGeo.rotateX(Math.PI / 2);

      exitLightMatRed = trackDisposable(
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.03, 0.03), toneMapped: false })
      );
      exitLightMatGreen = trackDisposable(
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.15, 2.4, 0.45), toneMapped: false })
      );
      exitLightMatBlue = trackDisposable(
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.03, 0.08, 0.25), toneMapped: false })
      );

      const rMesh = new THREE.Mesh(lensGeo, exitLightMatRed);
      rMesh.position.set(laneSpan * 0.32, beamH - 0.48, 0.14);
      const gMesh = new THREE.Mesh(lensGeo, exitLightMatGreen);
      gMesh.position.set(laneSpan * 0.32, beamH - 0.92, 0.14);
      const bMesh = new THREE.Mesh(lensGeo, exitLightMatBlue);
      bMesh.position.set(laneSpan * 0.32, beamH - 1.36, 0.14);
      portal.add(rMesh, gMesh, bMesh);
    }

    // Numeri corsia sull'asfalto in ingresso
    if (!isEndSign && whiteLineMat && redStripeMat) {
      const strip = new THREE.Mesh(trackDisposable(new THREE.PlaneGeometry(laneSpan, 0.36)), whiteLineMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.y = 0.036;
      portal.add(strip);
    }

    signageGroup.add(portal);
  };

  buildSpeedPortal(pitLane.speedLimitStartFrame, false);
  buildSpeedPortal(pitLane.speedLimitEndFrame, true);

  // 5. Tunnel d'Uscita Sotterraneo di Yas Marina (`YasMarinaExitTunnel`)
  let hasExitTunnel = false;
  if (pitLane.exitTunnel && pitLane.tunnelSamples && pitLane.tunnelSamples.length >= 4) {
    hasExitTunnel = true;
    const tSamples = pitLane.tunnelSamples;
    const ceilH = pitLane.exitTunnel.ceilingHeightM ?? 4.15;
    const tunnelGroup = new THREE.Group();
    tunnelGroup.name = 'YasMarinaExitTunnel';
    root.add(tunnelGroup);

    const tunnelConcreteMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.78,
        metalness: 0.08,
        envMapIntensity: 0.22,
        side: THREE.DoubleSide,
      })
    );
    applyStructureDetail(tunnelConcreteMat, {
      kind: 'concrete',
      useLocalBaseY: false,
      baseY: -3.0,
      grimeHeight: 2.2,
      wetKind: 'hard',
    });

    const wallCapMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: 0xdbe3ee,
        roughness: 0.56,
        metalness: 0.12,
        envMapIntensity: 0.34,
        side: THREE.DoubleSide,
      })
    );

    const linerTex = trackDisposable(createTunnelStripeTexture(maxAnisotropy));
    const tunnelLinerMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        map: linerTex,
        color: 0xffffff,
        emissive: new THREE.Color(0x0e4d64),
        emissiveIntensity: 0.24,
        roughness: 0.44,
        metalness: 0.15,
        envMapIntensity: 0.36,
        side: THREE.DoubleSide,
      })
    );
    const tunnelLedMat = trackDisposable(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.85, 2.15, 2.45),
        toneMapped: false,
      })
    );
    const tunnelCoverMat = trackDisposable(
      new THREE.MeshStandardMaterial({
        color: 0x2c3440,
        roughness: 0.88,
        metalness: 0.04,
        envMapIntensity: 0.18,
        side: THREE.DoubleSide,
      })
    );

    const ptAt = (s, off, y) => {
      const [wx, wz] = getPitSampleWorldXZ(s, sideSign, off);
      return [wx, y, wz];
    };

    const vaultSamples = tSamples.filter((s) => s.isCoveredTunnel);
    const firstVaultIdx = vaultSamples.length > 0 ? tSamples.indexOf(vaultSamples[0]) : -1;
    const lastVaultIdx =
      vaultSamples.length > 0 ? tSamples.indexOf(vaultSamples[vaultSamples.length - 1]) : -1;

    const rampDescSamples =
      firstVaultIdx > 0 ? tSamples.slice(0, firstVaultIdx + 1) : [];
    const rampAscSamples =
      lastVaultIdx >= 0 && lastVaultIdx < tSamples.length - 1
        ? tSamples.slice(lastVaultIdx)
        : [];

    const tGeos = [];
    const pushRetainingRamp = (rSamples) => {
      if (rSamples.length < 2) return;
      const topY = (s) => (s.trackY ?? 0) + 1.12;
      // Parete interna + esterna della rampa incassata fino alla quota barriera di superficie
      tGeos.push(
        createContinuousQuadStrip(
          rSamples,
          (s) => ptAt(s, s.innerEdge, (s.y ?? 0) - 0.15),
          (s) => ptAt(s, s.innerEdge, topY(s)),
          null,
          null,
          true
        )
      );
      tGeos.push(
        createContinuousQuadStrip(
          rSamples,
          (s) => ptAt(s, s.outerBarrierOffset, (s.y ?? 0) - 0.15),
          (s) => ptAt(s, s.outerBarrierOffset, topY(s)),
          null,
          null,
          true
        )
      );
      // Cordolo superiore dei muri di contenimento delle rampe
      const capGeoIn = createContinuousQuadStrip(
        rSamples,
        (s) => ptAt(s, s.innerEdge - 0.45, topY(s)),
        (s) => ptAt(s, s.innerEdge + 0.04, topY(s)),
        null,
        null,
        false
      );
      const capGeoOut = createContinuousQuadStrip(
        rSamples,
        (s) => ptAt(s, s.outerBarrierOffset - 0.04, topY(s)),
        (s) => ptAt(s, s.outerBarrierOffset + 0.45, topY(s)),
        null,
        null,
        false
      );
      for (const cg of [capGeoIn, capGeoOut]) {
        if (cg) {
          trackDisposable(cg);
          const cm = new THREE.Mesh(cg, wallCapMat);
          cm.receiveShadow = true;
          tunnelGroup.add(cm);
        }
      }
    };

    pushRetainingRamp(rampDescSamples);
    pushRetainingRamp(rampAscSamples);

    // Sezione coperta sotterranea sotto Curva 1: mai sporgente oltre `(trackY - 0.30)`!
    if (vaultSamples.length >= 2) {
      const coveredWallTopY = (s) =>
        Math.min((s.y ?? 0) + ceilH + 0.08, (s.trackY ?? 0) - 0.30);

      // Pareti portanti sotterranee
      tGeos.push(
        createContinuousQuadStrip(
          vaultSamples,
          (s) => ptAt(s, s.innerEdge, (s.y ?? 0) - 0.15),
          (s) => ptAt(s, s.innerEdge, coveredWallTopY(s)),
          null,
          null,
          true
        )
      );
      tGeos.push(
        createContinuousQuadStrip(
          vaultSamples,
          (s) => ptAt(s, s.outerBarrierOffset, (s.y ?? 0) - 0.15),
          (s) => ptAt(s, s.outerBarrierOffset, coveredWallTopY(s)),
          null,
          null,
          true
        )
      );

      // Volta curva interna completamente sottoterra (altezza max <= s.y + ceilH)
      const archSlices = [
        [0.0, 0.25, -0.45, 0.0],
        [0.25, 0.75, 0.0, 0.0],
        [0.75, 1.0, 0.0, -0.45],
      ];
      for (const [fA, fB, archA, archB] of archSlices) {
        tGeos.push(
          createContinuousQuadStrip(
            vaultSamples,
            (s) => {
              const off = s.innerEdge + (s.outerBarrierOffset - s.innerEdge) * fA;
              const y = Math.min((s.y ?? 0) + ceilH + archA, (s.trackY ?? 0) - 0.32);
              return ptAt(s, off, y);
            },
            (s) => {
              const off = s.innerEdge + (s.outerBarrierOffset - s.innerEdge) * fB;
              const y = Math.min((s.y ?? 0) + ceilH + archB, (s.trackY ?? 0) - 0.32);
              return ptAt(s, off, y);
            },
            null,
            null,
            true
          )
        );
      }

      // Pannelli interni rivestiti Yas Marina (parete bianca/turchese + chevron riflettenti)
      const linerGeos = [];
      for (const edgeFn of [(s) => s.innerEdge + 0.05, (s) => s.outerBarrierOffset - 0.05]) {
        const lg = createContinuousQuadStrip(
          vaultSamples,
          (s) => ptAt(s, edgeFn(s), (s.y ?? 0) + 0.12),
          (s) => ptAt(s, edgeFn(s), (s.y ?? 0) + 2.85),
          null,
          null,
          true
        );
        if (lg) linerGeos.push(normalizeForMerge(lg));
      }
      if (linerGeos.length) {
        const mergedLiner = trackDisposable(mergeGeometries(linerGeos, false));
        for (const g of linerGeos) g.dispose();
        if (mergedLiner) {
          const linerMesh = new THREE.Mesh(mergedLiner, tunnelLinerMat);
          linerMesh.name = 'YasMarinaTunnelWallLiner';
          tunnelGroup.add(linerMesh);
        }
      }

      // Strisce LED continue a soffitto sul lato sinistro e destro della volta
      const ledGeos = [];
      for (const frac of [0.22, 0.78]) {
        const lg = createContinuousQuadStrip(
          vaultSamples,
          (s) => {
            const off = s.innerEdge + (s.outerBarrierOffset - s.innerEdge) * (frac - 0.035);
            return ptAt(s, off, (s.y ?? 0) + ceilH - 0.12);
          },
          (s) => {
            const off = s.innerEdge + (s.outerBarrierOffset - s.innerEdge) * (frac + 0.035);
            return ptAt(s, off, (s.y ?? 0) + ceilH - 0.12);
          },
          null,
          null,
          true
        );
        if (lg) ledGeos.push(normalizeForMerge(lg));
      }
      if (ledGeos.length) {
        const mergedLed = trackDisposable(mergeGeometries(ledGeos, false));
        for (const g of ledGeos) g.dispose();
        if (mergedLed) {
          const ledMesh = new THREE.Mesh(mergedLed, tunnelLedMat);
          ledMesh.name = 'YasMarinaTunnelCeilingLeds';
          tunnelGroup.add(ledMesh);
        }
      }

      // Soletta superiore di copertura a filo terreno attorno ai portali (nasconde la pendenza della griglia)
      const deckFromIdx = Math.max(0, firstVaultIdx - 1);
      const deckToIdx = Math.min(tSamples.length - 1, lastVaultIdx + 1);
      const deckSamples = tSamples.slice(deckFromIdx, deckToIdx + 1);
      if (deckSamples.length >= 2) {
        const slabGeo = createContinuousQuadStrip(
          deckSamples,
          (s) => ptAt(s, s.innerEdge - 3.2, (s.trackY ?? 0) - 0.085),
          (s) => ptAt(s, s.outerBarrierOffset + 3.2, (s.trackY ?? 0) - 0.085),
          null,
          null,
          false
        );
        if (slabGeo) {
          trackDisposable(slabGeo);
          const slabMesh = new THREE.Mesh(slabGeo, tunnelCoverMat);
          slabMesh.name = 'YasMarinaTunnelTopDeck';
          slabMesh.receiveShadow = true;
          tunnelGroup.add(slabMesh);
        }
      }

      // Illuminazione interna diffusa lungo la curva sotterranea ~95° (zero ombre)
      const lightSlots = 6;
      for (let li = 0; li < lightSlots; li++) {
        const frac = (li + 0.5) / lightSlots;
        const ls = vaultSamples[Math.min(vaultSamples.length - 1, Math.floor(frac * vaultSamples.length))];
        if (!ls) continue;
        const pt = new THREE.PointLight(0xe8f6ff, 30, 42, 1.35);
        pt.castShadow = false;
        pt.position.set(ls.x, (ls.y ?? 0) + ceilH - 0.55, ls.z);
        tunnelGroup.add(pt);
      }
    }

    const cleanTunnelConcrete = tGeos.filter(Boolean).map(normalizeForMerge);
    if (cleanTunnelConcrete.length) {
      const mergedTunnel = trackDisposable(mergeGeometries(cleanTunnelConcrete, false));
      for (const g of cleanTunnelConcrete) g.dispose();
      if (mergedTunnel) {
        const tm = new THREE.Mesh(mergedTunnel, tunnelConcreteMat);
        tm.name = 'YasMarinaTunnelWallsVault';
        tm.castShadow = false;
        tm.receiveShadow = true;
        tunnelGroup.add(tm);
      }
    }

    // Portali architettonici incassati a filo muro di contenimento (senza mai sporgere fuori dal profilo)
    const cyanBeaconMat = trackDisposable(
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.15, 1.85, 2.25), toneMapped: false })
    );
    const buildTunnelPortal = (sample, name) => {
      if (!sample) return;
      const pGrp = new THREE.Group();
      pGrp.name = name;
      const midOff = (sample.innerEdge + sample.outerBarrierOffset) * 0.5;
      const [px, pz] = getPitSampleWorldXZ(sample, sideSign, midOff);
      const span = sample.outerBarrierOffset - sample.innerEdge + 1.4;
      const sampleBaseY = sample.y ?? 0;
      const groundTopY = (sample.trackY ?? 0) + 1.12;
      const headBottomY = sampleBaseY + ceilH - 0.12;
      const headH = Math.max(0.75, groundTopY - headBottomY);

      pGrp.position.set(px, sampleBaseY, pz);
      pGrp.rotation.y = Math.atan2(sample.tx, sample.tz);

      const headwall = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(span, headH, 1.25)),
        tunnelConcreteMat
      );
      headwall.position.set(0, ceilH - 0.12 + headH * 0.5, 0);
      registerPitShadow(headwall);

      const topCoping = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(span + 0.5, 0.18, 1.45)),
        wallCapMat
      );
      topCoping.position.set(0, ceilH - 0.12 + headH + 0.06, 0);

      const ledStrip = new THREE.Mesh(
        trackDisposable(new THREE.BoxGeometry(span - 1.1, 0.15, 1.32)),
        cyanBeaconMat
      );
      ledStrip.position.set(0, ceilH - 0.16, 0);
      pGrp.add(headwall, topCoping, ledStrip);
      tunnelGroup.add(pGrp);
    };

    const firstVault = vaultSamples[0] || tSamples[0];
    const lastVault = vaultSamples[vaultSamples.length - 1] || tSamples[tSamples.length - 1];
    buildTunnelPortal(firstVault, 'YasMarinaTunnelEntryPortal');
    buildTunnelPortal(lastVault, 'YasMarinaTunnelExitPortal');
  }

  const rebrandGarages = (assignments) => {
    if (disposed || !Array.isArray(assignments)) return;
    for (let i = 0; i < assignments.length; i++) {
      const a = assignments[i];
      const ref = bayBrandRefs[a.bayIndex ?? i];
      if (!ref) continue;
      if (ref.teamAccentMat && a.primaryColor) {
        ref.teamAccentMat.color.set(a.primaryColor);
      }
      const canvas = ref.signTex?.userData?.canvas;
      if (canvas) {
        const meta = {
          teamIndex: ref.bayIndex,
          teamId: a.teamId,
          teamName: a.teamName,
          primaryColor: a.primaryColor,
        };
        const nums = Array.isArray(a.driverNumbers) ? a.driverNumbers : [];
        const logoUrl = getTeamLogoUrl(a.teamId);
        canvas._rebrandToken = logoUrl || '';
        canvas._garageMeta = meta;
        canvas._driverNums = nums;
        const immediateLogo = logoUrl
          ? loadLogoImageAsync(logoUrl, (loadedImg) => {
              if (!disposed && canvas._rebrandToken === logoUrl) {
                drawTeamSignboardCanvas(canvas, canvas._garageMeta, canvas._driverNums, loadedImg);
                ref.signTex.needsUpdate = true;
              }
            })
          : null;
        drawTeamSignboardCanvas(canvas, meta, nums, immediateLogo);
        ref.signTex.needsUpdate = true;
      }
    }
  };

  // Scratch per query per-frame zero-GC
  const _pitQueryScratch = {};
  let _animTime = 0;

  const update = (dt = 1 / 60, { worldState = null, activeCar = null, camera = null } = {}) => {
    if (disposed) return { tunnelFactor: 0 };
    _animTime += Math.min(0.05, Math.max(0.0, dt));

    // 0. Aggiorna insegne box e strisce colore quando cambia la griglia di sessione (F1 Classic, WEC, GT3)
    const rebrandKey = worldState?.trackSurface?.pitLane?.sessionRebrandKey || '';
    if (rebrandKey && rebrandKey !== _lastAppliedRebrandKey) {
      _lastAppliedRebrandKey = rebrandKey;
      rebrandGarages(worldState.trackSurface.pitLane.sessionBayAssignments);
    }

    // 1. Semaforo uscita pit lane (rosso / blu traffico in arrivo / verde)
    if (exitLightMatRed && exitLightMatGreen && exitLightMatBlue) {
      const raceStatus = worldState?.raceState?.status;
      const pitClosed = Boolean(worldState?.pitExitClosed) || raceStatus === 'red_flag';
      let trafficNear = false;

      if (!pitClosed && worldState?.cars && pitLane.exitFrame) {
        const ef = pitLane.exitFrame;
        const carsMap = worldState.cars;
        for (const id in carsMap) {
          const c = carsMap[id];
          if (!c || c.surface === 'pitlane' || c.pitState === 'IN_GARAGE') continue;
          const dx = c.x - ef.trackX;
          const dz = c.z - ef.trackZ;
          const along = dx * ef.trackTx + dz * ef.trackTz;
          if (along > -95 && along < 18 && Math.hypot(dx, dz) < 100) {
            trafficNear = true;
            break;
          }
        }
      }

      if (pitClosed) {
        exitLightMatRed.color.setRGB(2.6, 0.14, 0.14);
        exitLightMatGreen.color.setRGB(0.04, 0.15, 0.06);
        exitLightMatBlue.color.setRGB(0.03, 0.06, 0.22);
      } else {
        exitLightMatRed.color.setRGB(0.20, 0.03, 0.03);
        exitLightMatGreen.color.setRGB(0.14, 2.35, 0.45);
        const blueBlink = trafficNear && Math.sin(_animTime * 14.0) > 0;
        if (blueBlink) {
          exitLightMatBlue.color.setRGB(0.16, 0.85, 2.75);
        } else {
          exitLightMatBlue.color.setRGB(0.03, 0.08, 0.22);
        }
      }
    }

    // 2. Animazione fasce LED Las Vegas Neon
    if (vegasNeonMat) {
      const hue = (_animTime * 0.06) % 1.0;
      vegasNeonMat.color.setHSL(hue, 0.88, 0.56).multiplyScalar(1.85);
    }

    // 3. Calcolo fattore tunnel camera/auto per adattamento esposizione (Yas Marina)
    let tunnelFactor = 0;
    if (hasExitTunnel) {
      const probeX = activeCar?.x ?? camera?.position?.x;
      const probeZ = activeCar?.z ?? camera?.position?.z;
      const probeY = activeCar?.y ?? camera?.position?.y ?? 0;
      if (Number.isFinite(probeX) && Number.isFinite(probeZ)) {
        const pq = queryPitLaneInto(pitLane, probeX, probeZ, null, _pitQueryScratch, probeY);
        if (pq.inPitLane && pq.inTunnel && Math.abs(probeY - (pq.elevation ?? 0)) < 2.8) {
          tunnelFactor = pq.tunnelPortalFactor ?? 0;
        }
      }
    }

    // 4. Visibilità prop interni box ad alto dettaglio solo su High/Ultra e entro 130 m dal pit building
    if (pitDetailPropMeshes.length > 0) {
      const allowDetailQuality = currentQualityId === 'high' || currentQualityId === 'ultra';
      let showDetail = allowDetailQuality;
      if (allowDetailQuality && activeCar && garages.length > 0) {
        const dx = activeCar.x - pitCenterX;
        const dz = activeCar.z - pitCenterZ;
        showDetail = dx * dx + dz * dz <= 130 * 130;
      }
      for (let i = 0; i < pitDetailPropMeshes.length; i++) {
        pitDetailPropMeshes[i].visible = showDetail;
      }
    }

    return { tunnelFactor };
  };

  const setQuality = (qualityId) => {
    currentQualityId = String(qualityId || 'high').toLowerCase();
    const allowPitShadows = currentQualityId !== 'low';
    for (let i = 0; i < pitShadowCasters.length; i++) {
      pitShadowCasters[i].castShadow = allowPitShadows;
    }
    const allowDetailQuality = currentQualityId === 'high' || currentQualityId === 'ultra';
    for (let i = 0; i < pitDetailPropMeshes.length; i++) {
      pitDetailPropMeshes[i].visible = allowDetailQuality;
    }
  };

  const dispose = () => {
    disposed = true;
    pitShadowCasters.length = 0;
    pitDetailPropMeshes.length = 0;
    for (let i = 0; i < ownedDisposables.length; i++) {
      ownedDisposables[i]?.dispose?.();
    }
    ownedDisposables.length = 0;
  };

  return {
    group: root,
    garageFloorMat,
    garageWallMat,
    rebrandGarages,
    setQuality,
    update,
    dispose,
    meta: {
      pitStyle,
      hasExitTunnel,
      garageCount: garages.length,
      stallCount: stalls.length,
    },
  };
}

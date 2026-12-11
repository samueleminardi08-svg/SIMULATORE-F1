/**
 * Sistema Acqua PBR Animata, Banchine Portuali & Superyacht (Step 4 — Qualità Simulatore).
 * Costruisce superfici d'acqua riflesse (mare, porti, laghi, baie) dai poligoni OSM / curati
 * e istanzia `yacht_luxury.glb` negli ormeggi reali (Monaco Port Hercule, Yas Marina, Miami, Jeddah).
 */

import * as THREE from 'three';
import { assetManager3D } from '../rendering/AssetManager3D.js';

function createWaterNormalTexture() {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const d = img.data;
  const tau = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = (y / size) * tau;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * tau;
      // Somma multi-ottava periodica per normal map d'acqua senza cuciture
      const dx =
        Math.cos(u * 2 + v * 1) * 0.28 +
        Math.cos(u * 4 - v * 3) * 0.18 +
        Math.sin(u * 7 + v * 5) * 0.10;
      const dy =
        Math.sin(u * 1 + v * 3) * 0.28 +
        Math.sin(u * 3 + v * 5) * 0.18 +
        Math.cos(u * 6 - v * 4) * 0.10;
      const nx = Math.max(-1, Math.min(1, dx * 0.45));
      const ny = Math.max(-1, Math.min(1, dy * 0.45));
      const nz = Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny));
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildWaterPolygonGeometry(points, yLevel) {
  if (!Array.isArray(points) || points.length < 3) return null;
  const contour = points.map(([x, z]) => new THREE.Vector2(x, z));
  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  if (!faces || faces.length === 0) return null;

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < contour.length; i++) {
    const p = contour[i];
    positions.push(p.x, yLevel, p.y);
    normals.push(0, 1, 0);
    uvs.push(p.x * 0.035, p.y * 0.035);
  }

  // Verifica orientamento: assicurati che le facce puntino verso +Y
  for (const [a, b, c] of faces) {
    const pa = contour[a];
    const pb = contour[b];
    const pc = contour[c];
    const crossY = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x);
    if (crossY > 0) {
      indices.push(a, c, b);
    } else {
      indices.push(a, b, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

export function buildTrackWater3D(trackSurface, biome, trackData, initialEnvData = null) {
  const waterGroup = new THREE.Group();
  waterGroup.name = 'TrackWater3D';

  const normalMapA = createWaterNormalTexture();
  let waterMat = null;
  let yachtGroup = null;
  let disposed = false;
  let lastBuiltKey = '';

  const populate = (envData) => {
    if (disposed) return;
    const water = envData?.water;
    const polygons = Array.isArray(water?.polygons) ? water.polygons : [];
    const berths = Array.isArray(water?.yachtBerths) ? water.yachtBerths : [];
    const key = `${polygons.length}_${berths.length}_${water?.seaLevelY ?? 'none'}`;
    if (key === lastBuiltKey) return;
    lastBuiltKey = key;

    // Pulisci eventuali mesh precedenti
    while (waterGroup.children.length > 0) {
      const child = waterGroup.children.pop();
      child.geometry?.dispose?.();
    }

    if (polygons.length === 0) return;

    const waterColor = water?.colorHex ?? 0x0e5a7a;
    if (!waterMat) {
      waterMat = new THREE.MeshPhysicalMaterial({
        color: waterColor,
        roughness: 0.14,
        metalness: 0.14,
        clearcoat: 0.9,
        clearcoatRoughness: 0.12,
        envMapIntensity: biome?.isNight ? 0.95 : 1.2,
        normalMap: normalMapA,
        normalScale: new THREE.Vector2(0.42, 0.42),
      });
    } else {
      waterMat.color.setHex(waterColor);
    }

    for (let i = 0; i < polygons.length; i++) {
      const poly = polygons[i];
      const geo = buildWaterPolygonGeometry(poly.points, poly.y ?? water?.seaLevelY ?? -1.5);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, waterMat);
      mesh.name = `WaterSurface_${poly.kind || i}`;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      waterGroup.add(mesh);
    }

    if (berths.length > 0 && typeof window !== 'undefined') {
      const seaY = water?.seaLevelY ?? -1.5;
      assetManager3D.loadModel('track', 'yacht_luxury').then((gltf) => {
        if (disposed || !gltf?.scene) return;
        const sourceMeshes = [];
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((obj) => {
          if (obj.isMesh && obj.geometry) sourceMeshes.push(obj);
        });
        if (sourceMeshes.length === 0) return;

        yachtGroup = new THREE.Group();
        yachtGroup.name = 'TrackHarborYachts';
        const dummy = new THREE.Object3D();

        for (const src of sourceMeshes) {
          const geo = src.geometry.clone();
          geo.applyMatrix4(src.matrixWorld);
          geo.computeBoundingSphere();
          const mat = src.material ? src.material.clone() : new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
          if ('envMapIntensity' in mat) mat.envMapIntensity = 0.65;

          const inst = new THREE.InstancedMesh(geo, mat, berths.length);
          inst.name = 'HarborYachtPart';
          inst.castShadow = true;
          inst.receiveShadow = true;
          for (let i = 0; i < berths.length; i++) {
            const b = berths[i];
            dummy.position.set(b.x, seaY - 0.15, b.z);
            dummy.rotation.set(0, b.yaw ?? 0, 0);
            dummy.scale.setScalar(b.scale ?? 0.92);
            dummy.updateMatrix();
            inst.setMatrixAt(i, dummy.matrix);
          }
          inst.instanceMatrix.needsUpdate = true;
          inst.matrixAutoUpdate = false;
          inst.updateMatrix();
          yachtGroup.add(inst);
        }
        yachtGroup.matrixAutoUpdate = false;
        yachtGroup.updateMatrix();
        waterGroup.add(yachtGroup);
      });
    }
  };

  if (initialEnvData) {
    populate(initialEnvData);
  }

  const update = (dt) => {
    if (disposed || !normalMapA) return;
    normalMapA.offset.x = (normalMapA.offset.x + dt * 0.018) % 1;
    normalMapA.offset.y = (normalMapA.offset.y + dt * 0.011) % 1;
  };

  const dispose = () => {
    disposed = true;
    normalMapA?.dispose?.();
    waterMat?.dispose?.();
  };

  return {
    group: waterGroup,
    applyEnvData: populate,
    update,
    dispose,
  };
}

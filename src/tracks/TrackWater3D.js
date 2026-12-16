/**
 * Sistema Acqua PBR Animata, Banchine Portuali & Superyacht (Step 4 + Fase 3 — Qualità Simulatore).
 * Costruisce superfici d'acqua riflesse (mare, porti, laghi, baie) dai poligoni OSM / curati,
 * applica uno shader custom multi-ottava con vento, raffiche, anelli di pioggia e glitter solare HDR
 * (per Monaco Port Hercule, Yas Marina, Miami, Jeddah, Melbourne), e istanzia `yacht_luxury.glb`.
 *
 * Headless Node.js safe (`npm test`).
 */

import * as THREE from 'three';
import { asphaltWetUniforms } from '../rendering/AsphaltSheenAndWet.js';
import { assetManager3D } from '../rendering/AssetManager3D.js';
import { applyStructureDetail, upgradeToPhysicalMaterial } from '../rendering/StructureDetailShader.js';
import { chainMaterialOnBeforeCompile } from '../rendering/SurfaceDetailShader.js';

export function pointInWaterPolygon(x, z, points) {
  if (!Array.isArray(points) || points.length < 3) return false;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i][0];
    const zi = points[i][1];
    const xj = points[j][0];
    const zj = points[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function resolveWaterPolygonY(poly, water, trackSurface = null) {
  const rawY = poly?.y ?? water?.seaLevelY ?? -1.5;
  if (trackSurface?.id === 'zandvoort_2026') {
    return Math.min(rawY, -3.25);
  }
  return rawY;
}

export function filterValidWaterPolygons(water, trackSurface = null) {
  const polygons = Array.isArray(water?.polygons) ? water.polygons : [];
  if (polygons.length === 0) return [];
  const samples = trackSurface?.samples;
  if (!samples || samples.length === 0) return polygons;

  const sampleStep = Math.max(1, Math.floor(samples.length / 400));
  return polygons.filter((poly) => {
    const pts = poly?.points;
    if (!Array.isArray(pts) || pts.length < 3) return false;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let k = 0; k < pts.length; k++) {
      const px = pts[k][0];
      const pz = pts[k][1];
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    let trackHits = 0;
    for (let i = 0; i < samples.length; i += sampleStep) {
      const s = samples[i];
      if (s.x < minX || s.x > maxX || s.z < minZ || s.z > maxZ) continue;
      if (pointInWaterPolygon(s.x, s.z, pts)) {
        trackHits++;
        if (trackHits > 20) return false;
      }
    }
    return true;
  });
}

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
      const dx =
        Math.cos(u * 2 + v * 1) * 0.28 +
        Math.cos(u * 4 - v * 3) * 0.18 +
        Math.sin(u * 7 + v * 5) * 0.1;
      const dy =
        Math.sin(u * 1 + v * 3) * 0.28 +
        Math.sin(u * 3 + v * 5) * 0.18 +
        Math.cos(u * 6 - v * 4) * 0.1;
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

const F1_WATER_SHADER_HELPERS = /* glsl */ `
float f1WaterHash2( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}

float f1WaterNoise2( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  float a = f1WaterHash2( i );
  float b = f1WaterHash2( i + vec2( 1.0, 0.0 ) );
  float c = f1WaterHash2( i + vec2( 0.0, 1.0 ) );
  float d = f1WaterHash2( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y ) * 2.0 - 1.0;
}

float f1WaterRainSplash( vec2 worldXZ, float wetTime, float rain ) {
  vec2 cell = floor( worldXZ * 2.4 );
  vec2 f = fract( worldXZ * 2.4 ) - 0.5;
  float r = 0.0;
  for ( int j = -1; j <= 1; j++ ) {
    for ( int i = -1; i <= 1; i++ ) {
      vec2 nb = vec2( float( i ), float( j ) );
      vec2 cid = cell + nb;
      float seed = f1WaterHash2( cid );
      if ( seed > rain * 0.92 + 0.08 ) continue;
      vec2 center = nb + ( vec2( f1WaterHash2( cid + 3.1 ), f1WaterHash2( cid + 7.9 ) ) - 0.5 ) * 0.7 - f;
      float dist = length( center );
      float phase = fract( wetTime * 1.6 + seed * 11.0 );
      float ringR = phase * 0.55;
      float ring = exp( -pow( ( dist - ringR ) * 26.0, 2.0 ) ) * ( 1.0 - phase );
      r += ring * sin( clamp( ( dist - ringR ) * 36.0, -3.14159, 3.14159 ) );
    }
  }
  return r;
}

vec3 f1WaterPerturbNormal( vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir ) {
  vec3 dPosX = dFdx( surfPos );
  vec3 dPosY = dFdy( surfPos );
  vec3 vR1 = cross( dPosY, surfNorm );
  vec3 vR2 = cross( surfNorm, dPosX );
  float fDet = dot( dPosX, vR1 ) * faceDir;
  vec3 vGrad = sign( fDet ) * ( dHdxy.x * vR1 + dHdxy.y * vR2 );
  return normalize( abs( fDet ) * surfNorm - vGrad );
}
`;

function createAdvancedWaterMaterial(waterColorHex, biome, normalMapA, waterUniforms) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: waterColorHex,
    roughness: 0.09,
    metalness: 0.06,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    envMapIntensity: biome?.isNight ? 0.95 : 1.35,
    normalMap: normalMapA,
    normalScale: new THREE.Vector2(0.16, 0.16),
    diffuseRoughness: 0.25,
  });
  mat.name = 'f1-water-surface';

  chainMaterialOnBeforeCompile(mat, 'f1-water-surface-v1', (shader) => {
    Object.assign(shader.uniforms, waterUniforms);

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
varying vec3 vF1WaterWorldPos;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
vF1WaterWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
uniform float uF1WaterTime;
uniform float uF1WaterDetail;
uniform float uF1WaterRain;
uniform float uF1WaterWetTime;
varying vec3 vF1WaterWorldPos;
${F1_WATER_SHADER_HELPERS}`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
vec2 f1WL = vF1WaterWorldPos.xz;
float f1WDist = length( vViewPosition );
float f1WFw = max( fwidth( f1WL.x ), fwidth( f1WL.y ) );
float f1WGust = 0.35 + 0.65 * smoothstep( -0.45, 0.55, f1WaterNoise2( f1WL / 160.0 + uF1WaterTime * vec2( 0.0035, 0.002 ) ) );
vec3 f1WOct = 1.0 - smoothstep( vec3( 0.25 ), vec3( 0.5 ), f1WFw / vec3( 9.0, 3.2, 0.8 ) );
float f1WLost = f1WGust * dot( 1.0 - f1WOct * uF1WaterDetail, vec3( 0.05, 0.06, 0.05 ) );
vec3 f1WViewDir = normalize( cameraPosition - vF1WaterWorldPos );
float f1WFres = pow( 1.0 - clamp( f1WViewDir.y, 0.0, 1.0 ), 3.0 );
diffuseColor.rgb = mix( diffuseColor.rgb * ( 0.90 + 0.16 * f1WGust ), diffuseColor.rgb * 0.62 + vec3( 0.02, 0.06, 0.09 ), f1WFres * 0.45 );`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
roughnessFactor = min( sqrt( roughnessFactor * roughnessFactor + 0.7 * f1WLost * f1WLost ), 0.22 );`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
{
  float f1WH = 0.0;
  if ( uF1WaterDetail > 0.0 ) {
    if ( uF1WaterDetail >= 0.75 ) {
      f1WH += 0.012 * f1WOct.z * f1WaterNoise2( f1WL / 0.8 - uF1WaterTime * vec2( 0.05, 0.08 ) );
    }
    f1WH *= f1WGust * uF1WaterDetail;
    if ( uF1WaterDetail >= 0.75 && f1WDist < 45.0 && uF1WaterRain > 0.02 ) {
      f1WH += 0.0045 * f1WaterRainSplash( f1WL, uF1WaterWetTime, uF1WaterRain ) * uF1WaterDetail * ( 1.0 - smoothstep( 15.0, 45.0, f1WDist ) );
    }
    normal = f1WaterPerturbNormal( -vViewPosition, normal, vec2( dFdx( f1WH ), dFdy( f1WH ) ), faceDirection );
  }
  vec3 f1WNx = dFdx( normal );
  vec3 f1WNy = dFdy( normal );
  roughnessFactor = sqrt( roughnessFactor * roughnessFactor + min( 0.32 * max( dot( f1WNx, f1WNx ), dot( f1WNy, f1WNy ) ), 0.014 ) );
}`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
if ( uF1WaterDetail >= 0.75 ) {
  vec3 f1WSunL = directionalLights[ 0 ].direction;
  vec3 f1WHv = normalize( geometryViewDir + f1WSunL );
  float f1WNoL = saturate( dot( normal, f1WSunL ) );
  float f1WNoV = max( dot( normal, geometryViewDir ), 1e-3 );
  float f1WNoH = saturate( dot( normal, f1WHv ) );
  float f1WVoH = saturate( dot( geometryViewDir, f1WHv ) );
  float f1WAlpha = clamp( 2.7 * roughnessFactor * roughnessFactor + 0.01, 0.014, 0.088 );
  float f1WSpec = D_GGX( f1WAlpha, f1WNoH ) * V_GGX_SmithCorrelated( f1WAlpha, f1WNoL, f1WNoV ) * F_Schlick( 0.02, 1.0, f1WVoH ) * f1WNoL;
  f1WSpec = f1WSpec / ( 1.0 + f1WSpec );
  vec2 f1WWind = vec2( 0.8638, 0.5038 );
  vec2 f1WCross = vec2( -f1WWind.y, f1WWind.x );
  vec2 f1WGp = f1WL - f1WWind * ( uF1WaterTime * 0.31 ) + f1WCross * ( uF1WaterTime * 0.047 );
  vec2 f1WGuv = vec2( dot( f1WGp, f1WWind ) * 0.72, dot( f1WGp, f1WCross ) * 1.58 );
  mat2 f1WTurn = mat2( 0.61, -0.79, 0.79, 0.61 );
  float f1WG = 0.5 + 0.5 * (
    0.26 * f1WaterNoise2( f1WGuv * 2.5 + vec2( 7.3, -4.8 ) ) +
    0.47 * f1WaterNoise2( f1WTurn * f1WGuv * 8.8 + vec2( -13.2, 19.6 ) ) +
    0.27 * f1WaterNoise2( f1WTurn * f1WGuv * 21.5 + vec2( 31.7, -9.1 ) )
  );
  float f1WGaa = max( fwidth( f1WG ) * 1.45, 0.022 );
  float f1WResolved = uF1WaterDetail * ( 1.0 - smoothstep( 62.0, 175.0, f1WDist ) );
  float f1WOcc = mix( 0.18, smoothstep( 0.5 - f1WGaa, 0.69 + f1WGaa, f1WG ), f1WResolved );
  float f1WSpark = f1WResolved * smoothstep( 0.67 - f1WGaa, 0.83 + f1WGaa, f1WG );
  reflectedLight.directSpecular += directionalLights[ 0 ].color * f1WSpec * ( 0.28 * f1WOcc + 0.72 * f1WSpark ) * f1WGust * 1.2;
}
#endif
reflectedLight.directSpecular = min( reflectedLight.directSpecular, vec3( 12.0 ) );`
    );
  });

  return mat;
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
  const waterUniforms = {
    uF1WaterTime: { value: 0.0 },
    uF1WaterDetail: { value: 1.0 },
    uF1WaterRain: asphaltWetUniforms.uRainIntensity,
    uF1WaterWetTime: asphaltWetUniforms.uWetTime,
  };

  let waterMat = null;
  let yachtGroup = null;
  let currentQualityId = 'high';
  const yachtShadowMeshes = [];
  let disposed = false;
  let lastBuiltKey = '';

  const populate = (envData) => {
    if (disposed) return;
    const water = envData?.water;
    const polygons = filterValidWaterPolygons(water, trackSurface);
    const berths = Array.isArray(water?.yachtBerths) ? water.yachtBerths : [];
    const key = `${polygons.length}_${berths.length}_${water?.seaLevelY ?? 'none'}`;
    if (key === lastBuiltKey) return;
    lastBuiltKey = key;

    while (waterGroup.children.length > 0) {
      const child = waterGroup.children.pop();
      child.geometry?.dispose?.();
    }

    if (polygons.length === 0) return;

    const waterColor = water?.colorHex ?? 0x0e5a7a;
    if (!waterMat) {
      waterMat = createAdvancedWaterMaterial(waterColor, biome, normalMapA, waterUniforms);
    } else {
      waterMat.color.setHex(waterColor);
    }

    for (let i = 0; i < polygons.length; i++) {
      const poly = polygons[i];
      const geo = buildWaterPolygonGeometry(poly.points, resolveWaterPolygonY(poly, water, trackSurface));
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, waterMat);
      mesh.name = `WaterSurface_${poly.kind || i}`;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      waterGroup.add(mesh);
    }

    const validBerths = berths.filter((b) =>
      polygons.some((p) => pointInWaterPolygon(b.x, b.z, p.points))
    );
    if (validBerths.length > 0 && typeof window !== 'undefined') {
      const seaY = resolveWaterPolygonY(null, water, trackSurface);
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
          const rawMat = src.material
            ? src.material.clone()
            : new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
          const mat = upgradeToPhysicalMaterial(rawMat, { diffuseRoughness: 0.3 });
          if ('envMapIntensity' in mat) mat.envMapIntensity = 0.65;
          applyStructureDetail(mat, {
            kind: 'roof',
            useLocalBaseY: true,
            grimeHeight: 0.9,
            grimeStrength: 0.14,
            weatheringStrength: 0.08,
            wetKind: 'paint',
          });

          const inst = new THREE.InstancedMesh(geo, mat, validBerths.length);
          inst.name = 'HarborYachtPart';
          inst.castShadow = currentQualityId === 'high' || currentQualityId === 'ultra';
          inst.receiveShadow = true;
          yachtShadowMeshes.push(inst);
          for (let i = 0; i < validBerths.length; i++) {
            const b = validBerths[i];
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
    if (disposed) return;
    if (Number.isFinite(dt) && dt > 0) {
      waterUniforms.uF1WaterTime.value = (waterUniforms.uF1WaterTime.value + dt) % 3600;
    }
    if (normalMapA && Number.isFinite(dt)) {
      normalMapA.offset.x = (normalMapA.offset.x + dt * 0.012) % 1;
      normalMapA.offset.y = (normalMapA.offset.y + dt * 0.008) % 1;
    }
  };

  const setQuality = (qualityId) => {
    currentQualityId = String(qualityId || 'high').toLowerCase();
    waterUniforms.uF1WaterDetail.value =
      currentQualityId === 'low' ? 0.0 : currentQualityId === 'medium' ? 0.5 : 1.0;
    const allowYachtShadow = currentQualityId === 'high' || currentQualityId === 'ultra';
    for (let i = 0; i < yachtShadowMeshes.length; i++) {
      yachtShadowMeshes[i].castShadow = allowYachtShadow;
    }
  };

  const dispose = () => {
    disposed = true;
    yachtShadowMeshes.length = 0;
    normalMapA?.dispose?.();
    waterMat?.dispose?.();
  };

  return {
    group: waterGroup,
    uniforms: waterUniforms,
    applyEnvData: populate,
    setQuality,
    update,
    dispose,
  };
}

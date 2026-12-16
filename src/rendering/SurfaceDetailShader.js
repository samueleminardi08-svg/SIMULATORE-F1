/**
 * World-space Stochastic Surface Detail Shader + OnBeforeCompile chaining utility.
 *
 * Breaks up texture repetition on asphalt, pit lane, kerbs, gravel/runoff, grass/terrain
 * and concrete walls using 2 stochastic cell taps with random quarter-turn rotations and
 * contrast-preserving blending, plus camera-motion-aligned anisotropic detail blur
 * (`uSurfaceMotion`) and grazing-angle / distance anti-aliasing.
 *
 * Reuses existing PBR maps in `public/assets/3d/textures/<textureId>/nor_gl.webp` and `rough.webp`.
 * Safe no-op for DOM/Canvas operations in headless Node.js (`npm test`).
 */

import * as THREE from 'three';
import { assetManager3D } from './AssetManager3D.js';

/**
 * Safely chains multiple `onBeforeCompile` shader hooks onto a single Three.js Material,
 * preserving previous hooks (such as `applySlopeRockTerrainShader`) and composing unique
 * `customProgramCacheKey` strings.
 *
 * @param {THREE.Material} material
 * @param {string} cacheTag
 * @param {(shader: any, renderer: any) => void} patchFn
 */
export function chainMaterialOnBeforeCompile(material, cacheTag, patchFn) {
  if (!material || typeof patchFn !== 'function') return;

  const prevCompile =
    typeof material.onBeforeCompile === 'function' ? material.onBeforeCompile : null;
  const prevCacheKey =
    typeof material.customProgramCacheKey === 'function'
      ? material.customProgramCacheKey
      : null;

  material.onBeforeCompile = function chainedOnBeforeCompile(shader, renderer) {
    if (prevCompile) {
      prevCompile.call(this, shader, renderer);
    }
    patchFn.call(this, shader, renderer);
  };

  material.customProgramCacheKey = function chainedProgramCacheKey() {
    const baseKey = prevCacheKey ? String(prevCacheKey.call(this) || '') : '';
    return baseKey ? `${baseKey}|${cacheTag}` : String(cacheTag || '');
  };

  material.needsUpdate = true;
}

/** Pixel footprint range (in repeats of detail tile) over which grazing-angle AA fades out */
export const SURFACE_AA_TILES = Object.freeze([0.14, 0.42]);
/** Camera frame travel range (in repeats of detail tile) over which streaked detail transitions to soft floor */
export const SURFACE_MOTION_FADE_TILES = Object.freeze([0.65, 2.40]);

/**
 * Per-category detail configuration reusing existing Poly Haven PBR assets in `public/assets/3d/textures/`.
 */
export const SURFACE_DETAIL_LOOKS = Object.freeze({
  asphalt: Object.freeze({
    textureId: 'asphalt_track',
    tileM: 1.8,
    normal: 2.9,
    rough: 0.16,
    albedo: 0.22,
    fadeNearM: 52,
    fadeFarM: 95,
  }),
  pit_asphalt: Object.freeze({
    textureId: 'asphalt_pit_lane',
    tileM: 1.8,
    normal: 2.5,
    rough: 0.14,
    albedo: 0.19,
    fadeNearM: 45,
    fadeFarM: 88,
  }),
  kerb: Object.freeze({
    textureId: 'concrete_floor_painted',
    tileM: 2.0,
    normal: 2.4,
    rough: 0.18,
    albedo: 0.12,
    fadeNearM: 25,
    fadeFarM: 80,
  }),
  gravel: Object.freeze({
    textureId: 'gravelly_sand',
    tileM: 2.2,
    normal: 0.9,
    rough: 0.08,
    albedo: 0.04,
    fadeNearM: 30,
    fadeFarM: 110,
  }),
  grass: Object.freeze({
    textureId: 'grass_004',
    tileM: 2.4,
    normal: 1.0,
    rough: 0.06,
    albedo: 0.0,
    fadeNearM: 30,
    fadeFarM: 110,
  }),
  concrete: Object.freeze({
    textureId: 'concrete_wall_007',
    tileM: 2.5,
    normal: 2.2,
    rough: 0.15,
    albedo: 0.16,
    fadeNearM: 25,
    fadeFarM: 90,
  }),
});

function createFlatNrTexture() {
  const tex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const FLAT_NR_TEXTURE = createFlatNrTexture();

/** Shared uniform objects updated in-place across all patched materials */
export const surfaceDetailQuality = { value: 1 };
export const surfaceMotion = { value: new THREE.Vector2(0, 0) };

const slotMap = new Map();
const loadState = new Map();
const ownedDetailTextures = [];
const patchedMaterials = new WeakSet();

function getOrCreateSlot(kind) {
  const resolvedKind = SURFACE_DETAIL_LOOKS[kind] ? kind : 'asphalt';
  let slot = slotMap.get(resolvedKind);
  if (!slot) {
    slot = { nr: { value: FLAT_NR_TEXTURE } };
    slotMap.set(resolvedKind, slot);
  }
  return slot;
}

function loadImageAsync(loader, url) {
  return new Promise((resolve) => {
    try {
      loader.load(
        url,
        (img) => resolve(img || null),
        undefined,
        () => resolve(null)
      );
    } catch {
      resolve(null);
    }
  });
}

function packNormalRoughnessDataTexture(normalImg, roughImg) {
  if (typeof document === 'undefined' || (!normalImg && !roughImg)) {
    return null;
  }

  const refImg = normalImg || roughImg;
  const srcW = Math.max(64, Math.min(512, refImg?.width || 512));
  const srcH = Math.max(64, Math.min(512, refImg?.height || 512));
  const size = Math.min(srcW, srcH);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  let normData = null;
  if (normalImg) {
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(normalImg, 0, 0, size, size);
    normData = ctx.getImageData(0, 0, size, size).data;
  }

  let roughData = null;
  if (roughImg) {
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(roughImg, 0, 0, size, size);
    roughData = ctx.getImageData(0, 0, size, size).data;
  }

  const count = size * size;
  let mean = 128;
  let invRange = 1 / 64;

  if (roughData) {
    let sum = 0;
    for (let i = 0; i < count; i++) {
      sum += roughData[i * 4 + 1];
    }
    mean = sum / count;

    let varSum = 0;
    for (let i = 0; i < count; i++) {
      const d = roughData[i * 4 + 1] - mean;
      varSum += d * d;
    }
    const std = Math.sqrt(varSum / count);
    invRange = 1 / Math.max(8, 2.5 * std);
  }

  const packed = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const p = i * 4;
    packed[p + 0] = normData ? normData[p + 0] : 128;
    packed[p + 1] = normData ? normData[p + 1] : 128;
    if (roughData) {
      const dev = (roughData[p + 1] - mean) * invRange;
      packed[p + 2] = Math.max(0, Math.min(255, Math.round(128 + dev * 127)));
    } else {
      packed[p + 2] = 128;
    }
    packed[p + 3] = 255;
  }

  const tex = new THREE.DataTexture(packed, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, assetManager3D.getMaxAnisotropy?.() || 8);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lazy-loads and packs normal XY + roughness deviation into an RGBA DataTexture once per kind.
 * No-op in headless Node.js environments.
 * @param {string} kind
 */
export function ensureSurfaceDetailTexture(kind) {
  const resolvedKind = SURFACE_DETAIL_LOOKS[kind] ? kind : 'asphalt';
  const slot = getOrCreateSlot(resolvedKind);
  if (typeof document === 'undefined' || typeof THREE.ImageLoader === 'undefined') {
    return;
  }
  if (surfaceDetailQuality.value < 0.5) {
    return;
  }
  if (loadState.has(resolvedKind)) {
    return;
  }

  loadState.set(resolvedKind, 'loading');
  const look = SURFACE_DETAIL_LOOKS[resolvedKind];
  const loader = new THREE.ImageLoader();
  const normUrl = assetManager3D.resolvePublicUrl(`assets/3d/textures/${look.textureId}/nor_gl.webp`);
  const roughUrl = assetManager3D.resolvePublicUrl(`assets/3d/textures/${look.textureId}/rough.webp`);

  Promise.all([loadImageAsync(loader, normUrl), loadImageAsync(loader, roughUrl)])
    .then(([normImg, roughImg]) => {
      const packed = packNormalRoughnessDataTexture(normImg, roughImg);
      if (packed) {
        slot.nr.value = packed;
        ownedDetailTextures.push(packed);
        loadState.set(resolvedKind, 'ready');
      } else {
        loadState.set(resolvedKind, 'fallback');
      }
    })
    .catch(() => {
      loadState.set(resolvedKind, 'fallback');
    });
}

/**
 * Enables/disables world-space stochastic detail globally across all patched materials.
 * @param {boolean} enabled
 */
export function setSurfaceDetailQuality(enabled) {
  surfaceDetailQuality.value = enabled ? 1 : 0;
  if (enabled) {
    for (const kind of slotMap.keys()) {
      ensureSurfaceDetailTexture(kind);
    }
  }
}

/**
 * Updates per-frame camera XZ motion vector (metres) used for motion-aligned anisotropic detail blur.
 * @param {number} dxMeters
 * @param {number} dzMeters
 */
export function setSurfaceMotion(dxMeters, dzMeters) {
  if (!Number.isFinite(dxMeters) || !Number.isFinite(dzMeters)) {
    surfaceMotion.value.set(0, 0);
    return;
  }
  const dist = Math.hypot(dxMeters, dzMeters);
  if (dist > 25) {
    // Camera teleport / lap reset: avoid streaking over huge jump
    surfaceMotion.value.set(0, 0);
    return;
  }
  surfaceMotion.value.set(dxMeters, dzMeters);
}

/**
 * Releases any packed runtime detail textures.
 */
export function disposeSurfaceDetailTextures() {
  for (const slot of slotMap.values()) {
    slot.nr.value = FLAT_NR_TEXTURE;
  }
  for (const tex of ownedDetailTextures) {
    tex?.dispose?.();
  }
  ownedDetailTextures.length = 0;
  loadState.clear();
}

/**
 * Shared GLSL stochastic tiling helpers (`f1Sd*` namespace) used by both trackside materials
 * and `AsphaltSheenAndWet.js`.
 */
export const SURFACE_DETAIL_GLSL = /* glsl */ `
#ifndef F1_SURFACE_DETAIL_GLSL
#define F1_SURFACE_DETAIL_GLSL
vec2 f1SdHash2( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.xx + p3.yz ) * p3.zy );
}
float f1SdNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	return mix(
		mix( f1SdHash2( i ).x, f1SdHash2( i + vec2( 1.0, 0.0 ) ).x, u.x ),
		mix( f1SdHash2( i + vec2( 0.0, 1.0 ) ).x, f1SdHash2( i + vec2( 1.0, 1.0 ) ).x, u.x ),
		u.y
	);
}
mat2 f1SdTurn( float k ) {
	float q = floor( f1SdHash2( vec2( k, 17.0 ) ).x * 4.0 );
	vec2 cs = q < 0.5 ? vec2( 1.0, 0.0 ) : q < 1.5 ? vec2( 0.0, 1.0 ) : q < 2.5 ? vec2( -1.0, 0.0 ) : vec2( 0.0, -1.0 );
	return mat2( cs.x, cs.y, -cs.y, cs.x );
}
vec3 f1SdTap( sampler2D mapTex, vec2 uv, vec2 dx, vec2 dy, float k ) {
	mat2 r = f1SdTurn( k );
	vec2 off = f1SdHash2( vec2( k, 3.7 ) ) * 8.0;
	vec3 t = textureGrad( mapTex, r * uv + off, r * dx, r * dy ).xyz - 0.5;
	// OpenGL normal XY rotated back into ground plane using transpose (= inverse for rotation matrix)
	return vec3( ( t.xy * 2.0 ) * r, t.z );
}
#define F1_SD_AA( dx, dy ) ( 1.0 - smoothstep( ${SURFACE_AA_TILES[0].toFixed(3)}, ${SURFACE_AA_TILES[1].toFixed(3)}, max( length( dx ), length( dy ) ) ) )
uniform vec2 uSurfaceMotion;
void f1SdStreak( inout vec2 dx, inout vec2 dy, vec2 m ) {
	float ml = length( m );
	vec2 ms = ml > 0.36 ? m * ( 0.36 / ml ) : m;
	float ax = dot( dx, ms );
	float ay = dot( dy, ms );
	if ( abs( ax ) >= abs( ay ) ) dx += ax < 0.0 ? -ms : ms;
	else dy += ay < 0.0 ? -ms : ms;
}
#define F1_SD_MOTION_FADE( m ) mix( 0.38, 1.0, 1.0 - smoothstep( ${SURFACE_MOTION_FADE_TILES[0].toFixed(3)}, ${SURFACE_MOTION_FADE_TILES[1].toFixed(3)}, length( m ) ) )
vec2 f1SdCell( vec2 uv ) {
	float l = f1SdNoise( uv * 0.8 ) * 8.0;
	return vec2( floor( l ), smoothstep( 0.25, 0.75, fract( l ) ) );
}
vec3 f1SdSample( sampler2D mapTex, vec2 uv, vec2 dx, vec2 dy, vec2 cell ) {
	vec3 a = f1SdTap( mapTex, uv, dx, dy, cell.x );
	vec3 b = f1SdTap( mapTex, uv, dx, dy, cell.x + 1.0 );
	float w = cell.y;
	return mix( a, b, w ) * inversesqrt( ( 1.0 - w ) * ( 1.0 - w ) + w * w );
}
#endif
`;

/**
 * Returns shared detail uniforms for a surface category and triggers lazy loading.
 * @param {string} kind
 */
export function getSurfaceDetailUniforms(kind) {
  const resolvedKind = SURFACE_DETAIL_LOOKS[kind] ? kind : 'asphalt';
  const look = SURFACE_DETAIL_LOOKS[resolvedKind];
  const slot = getOrCreateSlot(resolvedKind);
  ensureSurfaceDetailTexture(resolvedKind);

  return {
    uSdQuality: surfaceDetailQuality,
    uSdMap: slot.nr,
    // tileM, normalStrength, roughSwing, fadeNearM
    uSdLook: { value: new THREE.Vector4(look.tileM, look.normal, look.rough, look.fadeNearM) },
    // fadeFarM, albedoSwing
    uSdFade: { value: new THREE.Vector2(look.fadeFarM, look.albedo) },
    uSurfaceMotion: surfaceMotion,
  };
}

/**
 * Applies world-space stochastic detail to any trackside `MeshStandardMaterial`
 * (`kerb`, `gravel`, `grass`, `concrete`, `asphalt`, `pit_asphalt`), safely chaining onto
 * existing `onBeforeCompile` hooks.
 *
 * @param {THREE.Material} material
 * @param {string} kind
 * @returns {boolean}
 */
export function applySurfaceDetail(material, kind) {
  if (!material || !material.isMeshStandardMaterial || patchedMaterials.has(material)) {
    return false;
  }
  if (material.transparent && material.opacity < 0.6) {
    return false;
  }

  patchedMaterials.add(material);
  const resolvedKind = SURFACE_DETAIL_LOOKS[kind] ? kind : 'asphalt';
  const uniforms = getSurfaceDetailUniforms(resolvedKind);

  chainMaterialOnBeforeCompile(material, `surface_detail_${resolvedKind}_v2`, (shader) => {
    Object.assign(shader.uniforms, uniforms);

    if (shader.vertexShader.includes('#include <common>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vF1SdWorld;'
      );
    }
    if (shader.vertexShader.includes('#include <worldpos_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        {
          vec4 f1SdW = vec4( transformed, 1.0 );
          #ifdef USE_BATCHING
            f1SdW = batchingMatrix * f1SdW;
          #endif
          #ifdef USE_INSTANCING
            f1SdW = instanceMatrix * f1SdW;
          #endif
          vF1SdWorld = ( modelMatrix * f1SdW ).xyz;
        }`
      );
    }

    if (shader.fragmentShader.includes('#include <common>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        varying vec3 vF1SdWorld;
        uniform float uSdQuality;
        uniform sampler2D uSdMap;
        uniform vec4 uSdLook;
        uniform vec2 uSdFade;
        ${SURFACE_DETAIL_GLSL}`
      );
    }

    if (shader.fragmentShader.includes('#include <roughnessmap_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec3 f1Sd = vec3( 0.0 );
        float f1SdFade = 0.0;
        int f1SdAxis = 1;
        if ( uSdQuality > 0.5 ) {
          vec3 f1SdN = abs( normalize( cross( dFdx( vF1SdWorld ), dFdy( vF1SdWorld ) ) ) );
          f1SdAxis = f1SdN.y >= max( f1SdN.x, f1SdN.z ) ? 1 : f1SdN.x >= f1SdN.z ? 0 : 2;
          vec2 f1SdUv = ( f1SdAxis == 1 ? vF1SdWorld.xz : f1SdAxis == 0 ? vF1SdWorld.zy : vF1SdWorld.xy ) / uSdLook.x;
          vec2 f1SdDx = dFdx( f1SdUv );
          vec2 f1SdDy = dFdy( f1SdUv );
          f1SdFade = ( 1.0 - smoothstep( uSdLook.w, uSdFade.x, length( vViewPosition ) ) ) * F1_SD_AA( f1SdDx, f1SdDy );
          if ( f1SdAxis == 1 && f1SdFade > 0.0 && ( uSurfaceMotion.x != 0.0 || uSurfaceMotion.y != 0.0 ) ) {
            vec2 f1SdM = uSurfaceMotion / uSdLook.x;
            f1SdStreak( f1SdDx, f1SdDy, f1SdM );
            f1SdFade *= F1_SD_MOTION_FADE( f1SdM );
          }
          if ( f1SdFade > 0.0 ) {
            f1Sd = f1SdSample( uSdMap, f1SdUv, f1SdDx, f1SdDy, f1SdCell( f1SdUv ) ) * f1SdFade;
            roughnessFactor = clamp( roughnessFactor * ( 1.0 + 2.0 * uSdLook.z * f1Sd.z ), 0.03, 1.0 );
            diffuseColor.rgb *= 1.0 - 2.0 * uSdFade.y * clamp( f1Sd.z, -0.5, 0.5 );
          }
        }`
      );
    }

    if (shader.fragmentShader.includes('#include <normal_fragment_maps>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if ( f1SdFade > 0.0 ) {
          vec2 f1SdS = f1Sd.xy * uSdLook.y;
          vec3 f1SdT = f1SdAxis == 1
            ? vec3( f1SdS.x, 0.0, f1SdS.y )
            : f1SdAxis == 0
              ? vec3( 0.0, f1SdS.y, f1SdS.x )
              : vec3( f1SdS.x, f1SdS.y, 0.0 );
          normal = normalize( normal + mat3( viewMatrix ) * f1SdT );
        }`
      );
    }
  });

  return true;
}

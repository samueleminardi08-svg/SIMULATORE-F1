/**
 * Structure Detail, EON Rough Diffuse, Trackside Wetness & Night Windows Shader (Fase 3).
 *
 * Brings photographic grounding to grandstands, modular buildings, retaining walls,
 * barriers, bridges, kerbs and iconic landmarks:
 *  - World-space triplanar weathering & vertical wall streaks (distance-faded)
 *  - Procedural grime / splash-back band at structure base (`0–1.4 m`)
 *  - EON Rough Diffuse (`diffuseRoughness: 0.5`) on `MeshPhysicalMaterial` concrete/stone/walls
 *  - Unified trackside wetness (rain darkening & wet film specular on concrete, paint, metal, soft ground)
 *  - Procedural night emissive window grid for buildings/towers on night circuits
 *
 * Uses unique `f1Str*` / `f1Wet*` GLSL identifiers and `chainMaterialOnBeforeCompile`
 * so it composes cleanly with `SurfaceDetailShader` and `applySlopeRockTerrainShader`.
 * Headless Node.js safe (`npm test`).
 */

import * as THREE from 'three';
import { chainMaterialOnBeforeCompile } from './SurfaceDetailShader.js';

export const structureDetailUniforms = {
  uF1StrDetail: { value: 1.0 },
  uF1StrNight: { value: 0.0 },
  uF1TrackWet: { value: 0.0 },
};

/**
 * Sets global structure micro-detail toggle (`0` on `low`, `1` on `medium`/`high`/`ultra`).
 * @param {string} qualityId
 */
export function setStructureDetailQuality(qualityId) {
  structureDetailUniforms.uF1StrDetail.value = qualityId === 'low' ? 0.0 : 1.0;
}

/**
 * Sets global night window emission factor (`0..1`).
 * @param {number} factor
 */
export function setStructureNightFactor(factor) {
  const v = Number.isFinite(factor) ? Math.max(0, Math.min(1, factor)) : 0;
  structureDetailUniforms.uF1StrNight.value = v;
}

/**
 * Sets unified trackside wetness (`0` dry .. `1` soaked) synchronized with off-line road wetness.
 * @param {number} wetness
 */
export function setTracksideWetness(wetness) {
  const v = Number.isFinite(wetness) ? Math.max(0, Math.min(1, wetness)) : 0;
  structureDetailUniforms.uF1TrackWet.value = v;
}

export const TRACKSIDE_WET_PARAMS = Object.freeze({
  paint: Object.freeze({ albedo: 0.80, roughness: 0.18, veg: 0 }),
  asphalt: Object.freeze({ albedo: 0.50, roughness: 0.24, veg: 0 }),
  hard: Object.freeze({ albedo: 0.62, roughness: 0.34, veg: 0 }),
  metal: Object.freeze({ albedo: 0.90, roughness: 0.25, veg: 0 }),
  soft: Object.freeze({ albedo: 0.74, roughness: 0.62, veg: 2 }),
  generic: Object.freeze({ albedo: 0.82, roughness: 0.45, veg: 0 }),
});

/**
 * Upgrades a `MeshStandardMaterial` to `MeshPhysicalMaterial` preserving all properties,
 * defines, and `userData`, and sets `diffuseRoughness` (EON diffuse back-scattering in r187+).
 *
 * @param {THREE.Material} src
 * @param {{ diffuseRoughness?: number }} [options]
 * @returns {THREE.Material}
 */
export function upgradeToPhysicalMaterial(src, { diffuseRoughness = 0.5 } = {}) {
  if (!src?.isMeshStandardMaterial) return src;

  if (src.isMeshPhysicalMaterial) {
    src.diffuseRoughness = diffuseRoughness;
    src.needsUpdate = true;
    return src;
  }

  const dst = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(dst, src);
  dst.defines = { ...(src.defines || {}), STANDARD: '', PHYSICAL: '' };
  dst.userData = { ...(src.userData || {}) };
  if (typeof src.onBeforeCompile === 'function') {
    dst.onBeforeCompile = src.onBeforeCompile;
  }
  if (typeof src.customProgramCacheKey === 'function') {
    dst.customProgramCacheKey = src.customProgramCacheKey;
  }
  dst.diffuseRoughness = diffuseRoughness;
  dst.needsUpdate = true;
  return dst;
}

const F1_STR_NOISE_GLSL = /* glsl */ `
float f1StrHash2( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}

float f1StrNoise2( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  float a = f1StrHash2( i );
  float b = f1StrHash2( i + vec2( 1.0, 0.0 ) );
  float c = f1StrHash2( i + vec2( 0.0, 1.0 ) );
  float d = f1StrHash2( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y ) * 2.0 - 1.0;
}
`;

function resolveWetKind(kind, explicitWetKind) {
  if (explicitWetKind && TRACKSIDE_WET_PARAMS[explicitWetKind]) {
    return explicitWetKind;
  }
  if (kind === 'concrete' || kind === 'building' || kind === 'barrier') return 'hard';
  if (kind === 'roof' || kind === 'metal') return 'metal';
  if (kind === 'paint') return 'paint';
  if (kind === 'soft' || kind === 'grass' || kind === 'gravel') return 'soft';
  if (kind === 'asphalt') return 'asphalt';
  return 'generic';
}

const TRACKSIDE_WET_SNIPPET = /* glsl */ `
if ( uF1TrackWet > 0.001 ) {
  vec3 f1WetN = inverseTransformDirection( normal, viewMatrix );
  float f1WetFace = uF1TrackWet * ( 0.35 + 0.65 * smoothstep( -0.1, 0.8, f1WetN.y ) ) * smoothstep( -0.6, -0.2, f1WetN.y );
  float f1WetVeg = uF1TrackWetKind.z > 1.5 ? 1.0
    : ( uF1TrackWetKind.z > 0.5 ? smoothstep( 0.012, 0.05, diffuseColor.g - max( diffuseColor.r, diffuseColor.b ) ) : 0.0 );
  float f1WetAlbedo = mix( uF1TrackWetKind.x, ${TRACKSIDE_WET_PARAMS.soft.albedo.toFixed(2)}, f1WetVeg );
  float f1WetRough = mix( uF1TrackWetKind.y, ${TRACKSIDE_WET_PARAMS.soft.roughness.toFixed(2)}, f1WetVeg );
  float f1WetLuma = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
  diffuseColor.rgb = max( mix( vec3( f1WetLuma ), diffuseColor.rgb, 1.0 + 0.24 * f1WetFace ), vec3( 0.0 ) ) * mix( 1.0, f1WetAlbedo, f1WetFace );
  roughnessFactor = mix( roughnessFactor, min( roughnessFactor, f1WetRough ), f1WetFace );
}
#include <lights_physical_fragment>`;

/**
 * Applies architectural weathering, base grime band (`0–1.4 m`), trackside wetness,
 * optional EON diffuseRoughness and optional night emissive windows to a material.
 *
 * @param {THREE.Material} material
 * @param {{
 *   kind?: 'building'|'concrete'|'roof'|'metal'|'barrier'|'paint'|'generic',
 *   useLocalBaseY?: boolean,
 *   baseY?: number,
 *   grimeHeight?: number,
 *   grimeStrength?: number,
 *   weatheringStrength?: number,
 *   nightWindows?: boolean,
 *   wetKind?: keyof typeof TRACKSIDE_WET_PARAMS,
 *   diffuseRoughness?: number
 * }} [options]
 * @returns {boolean}
 */
export function applyStructureDetail(material, options = {}) {
  if (!material?.isMeshStandardMaterial || material.userData?.__f1StructureDetailPatched) {
    return false;
  }

  const {
    kind = 'building',
    useLocalBaseY = true,
    baseY = 0,
    grimeHeight = 1.4,
    grimeStrength = kind === 'metal' || kind === 'roof' ? 0.12 : 0.28,
    weatheringStrength = kind === 'metal' ? 0.08 : 0.16,
    nightWindows = false,
    wetKind,
    diffuseRoughness,
  } = options;

  if (typeof diffuseRoughness === 'number' && diffuseRoughness > 0 && material.isMeshPhysicalMaterial) {
    material.diffuseRoughness = diffuseRoughness;
  }

  material.userData = material.userData || {};
  material.userData.__f1StructureDetailPatched = true;
  material.userData.__f1TracksideWetPatched = true;

  const resolvedWetKind = resolveWetKind(kind, wetKind);
  const wetParams = TRACKSIDE_WET_PARAMS[resolvedWetKind];

  chainMaterialOnBeforeCompile(material, 'f1-structure-detail-v1', (shader) => {
    shader.uniforms.uF1StrDetail = structureDetailUniforms.uF1StrDetail;
    shader.uniforms.uF1StrNight = structureDetailUniforms.uF1StrNight;
    shader.uniforms.uF1TrackWet = structureDetailUniforms.uF1TrackWet;
    shader.uniforms.uF1StrUseLocalY = { value: useLocalBaseY ? 1.0 : 0.0 };
    shader.uniforms.uF1StrBaseY = { value: Number.isFinite(baseY) ? baseY : 0.0 };
    shader.uniforms.uF1StrGrimeHeight = { value: Math.max(0.05, grimeHeight) };
    shader.uniforms.uF1StrGrimeStrength = { value: Math.max(0.0, Math.min(0.65, grimeStrength)) };
    shader.uniforms.uF1StrWeathering = { value: Math.max(0.0, Math.min(0.45, weatheringStrength)) };
    shader.uniforms.uF1StrNightWindows = { value: nightWindows ? 1.0 : 0.0 };
    shader.uniforms.uF1TrackWetKind = {
      value: new THREE.Vector3(wetParams.albedo, wetParams.roughness, wetParams.veg),
    };

    if (!shader.vertexShader.includes('varying vec3 vF1StrWorldPos;')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
varying vec3 vF1StrWorldPos;
varying vec3 vF1StrWorldNormal;
varying float vF1StrLocalY;`
      );
    }

    if (shader.vertexShader.includes('#include <project_vertex>') && !shader.vertexShader.includes('vF1StrWorldPos =')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{
  vec4 f1StrLocal = vec4( transformed, 1.0 );
  vec3 f1StrNrm = objectNormal;
  #ifdef USE_BATCHING
    f1StrLocal = batchingMatrix * f1StrLocal;
    f1StrNrm = mat3( batchingMatrix ) * f1StrNrm;
  #endif
  #ifdef USE_INSTANCING
    f1StrLocal = instanceMatrix * f1StrLocal;
    f1StrNrm = mat3( instanceMatrix ) * f1StrNrm;
  #endif
  vF1StrWorldPos = ( modelMatrix * f1StrLocal ).xyz;
  vF1StrWorldNormal = normalize( mat3( modelMatrix ) * f1StrNrm );
  vF1StrLocalY = transformed.y;
}`
      );
    }

    if (!shader.fragmentShader.includes('uniform float uF1StrDetail;')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
uniform float uF1StrDetail;
uniform float uF1StrNight;
uniform float uF1TrackWet;
uniform float uF1StrUseLocalY;
uniform float uF1StrBaseY;
uniform float uF1StrGrimeHeight;
uniform float uF1StrGrimeStrength;
uniform float uF1StrWeathering;
uniform float uF1StrNightWindows;
uniform vec3 uF1TrackWetKind;
varying vec3 vF1StrWorldPos;
varying vec3 vF1StrWorldNormal;
varying float vF1StrLocalY;
${F1_STR_NOISE_GLSL}`
      );
    }

    if (shader.fragmentShader.includes('#include <color_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 f1StrN = normalize( vF1StrWorldNormal );
float f1StrDist = length( vViewPosition );
float f1StrDet = uF1StrDetail * ( 1.0 - smoothstep( 60.0, 220.0, f1StrDist ) );
float f1StrH = uF1StrUseLocalY > 0.5 ? vF1StrLocalY : ( vF1StrWorldPos.y - uF1StrBaseY );
if ( f1StrDet > 0.0 && uF1StrWeathering > 0.001 ) {
  vec3 f1StrW = pow( abs( f1StrN ), vec3( 4.0 ) );
  f1StrW /= max( f1StrW.x + f1StrW.y + f1StrW.z, 1e-4 );
  float f1StrGrime =
    f1StrW.x * f1StrNoise2( vF1StrWorldPos.zy / 1.7 ) +
    f1StrW.y * f1StrNoise2( vF1StrWorldPos.xz / 1.7 ) +
    f1StrW.z * f1StrNoise2( vF1StrWorldPos.xy / 1.7 );
  float f1StrStreak = f1StrNoise2( vec2( ( vF1StrWorldPos.x + vF1StrWorldPos.z ) / 0.45, vF1StrWorldPos.y / 6.5 ) );
  f1StrGrime = 0.6 * f1StrGrime + 0.4 * f1StrStreak * ( 1.0 - f1StrW.y );
  diffuseColor.rgb *= 1.0 - f1StrDet * uF1StrWeathering * smoothstep( -0.3, 0.9, f1StrGrime );
}
diffuseColor.rgb *= mix( 0.78, 1.0, smoothstep( -0.6, 0.0, f1StrN.y ) );
if ( uF1StrGrimeStrength > 0.001 ) {
  diffuseColor.rgb *= mix( 1.0 - uF1StrGrimeStrength, 1.0, smoothstep( 0.0, uF1StrGrimeHeight, max( 0.0, f1StrH ) ) );
}`
      );
    }

    if (shader.fragmentShader.includes('#include <roughnessmap_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = clamp( roughnessFactor + 0.09 * f1StrDet * f1StrNoise2( vF1StrWorldPos.xz / 3.1 + vF1StrWorldPos.y * 0.2 ), 0.06, 1.0 );`
      );
    }

    if (shader.fragmentShader.includes('#include <lights_physical_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        TRACKSIDE_WET_SNIPPET
      );
    }

    if (shader.fragmentShader.includes('#include <emissivemap_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if ( uF1StrNightWindows > 0.5 && uF1StrNight > 0.02 ) {
  float f1WinWall = 1.0 - smoothstep( 0.25, 0.55, abs( f1StrN.y ) );
  float f1WinHeight = smoothstep( 1.8, 3.2, f1StrH );
  float f1WinDistFade = 1.0 - smoothstep( 350.0, 1100.0, f1StrDist );
  float f1WinMask = f1WinWall * f1WinHeight * f1WinDistFade;
  if ( f1WinMask > 0.01 ) {
    float f1HorizCoord = abs( f1StrN.x ) > abs( f1StrN.z ) ? vF1StrWorldPos.z : vF1StrWorldPos.x;
    vec2 f1WinGrid = vec2( f1HorizCoord / 2.4, f1StrH / 3.4 );
    vec2 f1WinCell = floor( f1WinGrid );
    vec2 f1WinUv = fract( f1WinGrid );
    float f1PaneX = smoothstep( 0.14, 0.20, f1WinUv.x ) * ( 1.0 - smoothstep( 0.80, 0.86, f1WinUv.x ) );
    float f1PaneY = smoothstep( 0.18, 0.25, f1WinUv.y ) * ( 1.0 - smoothstep( 0.78, 0.85, f1WinUv.y ) );
    float f1LitRand = f1StrHash2( f1WinCell + vec2( 19.7, 7.3 ) );
    float f1CoolRand = f1StrHash2( f1WinCell + vec2( 43.1, 11.9 ) );
    float f1Lit = step( 0.54, f1LitRand );
    vec3 f1WinCol = mix( vec3( 1.0, 0.84, 0.56 ), vec3( 0.76, 0.88, 1.0 ), f1CoolRand );
    totalEmissiveRadiance += f1WinCol * ( f1PaneX * f1PaneY * f1Lit * f1WinMask * uF1StrNight * 0.95 );
  }
}`
      );
    }
  });

  return true;
}

/**
 * Lightweight wetness-only shader patch for materials that already use `SurfaceDetailShader`
 * (e.g. `kerbMat`, `runoffMat`, `grassMat`, barriers) so trackside surfaces darken and slicken
 * coherently with road wetness without adding redundant structure noise.
 *
 * @param {THREE.Material} material
 * @param {keyof typeof TRACKSIDE_WET_PARAMS} [kind='generic']
 * @returns {boolean}
 */
export function applyTracksideWetness(material, kind = 'generic') {
  if (!material?.isMeshStandardMaterial) return false;
  if (material.userData?.__f1StructureDetailPatched || material.userData?.__f1TracksideWetPatched) {
    return false;
  }
  const cacheKey = typeof material.customProgramCacheKey === 'function' ? String(material.customProgramCacheKey() || '') : '';
  if (cacheKey.includes('asphalt-sheen')) {
    return false;
  }

  const resolvedKind = resolveWetKind(kind, kind);
  const wetParams = TRACKSIDE_WET_PARAMS[resolvedKind] || TRACKSIDE_WET_PARAMS.generic;

  material.userData = material.userData || {};
  material.userData.__f1TracksideWetPatched = true;

  chainMaterialOnBeforeCompile(material, 'f1-trackside-wet-v1', (shader) => {
    shader.uniforms.uF1TrackWet = structureDetailUniforms.uF1TrackWet;
    shader.uniforms.uF1TrackWetKind = {
      value: new THREE.Vector3(wetParams.albedo, wetParams.roughness, wetParams.veg),
    };

    if (!shader.fragmentShader.includes('uniform float uF1TrackWet;')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
uniform float uF1TrackWet;
uniform vec3 uF1TrackWetKind;`
      );
    }

    if (shader.fragmentShader.includes('#include <lights_physical_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        TRACKSIDE_WET_SNIPPET
      );
    }
  });

  return true;
}

/**
 * Dedicated Foliage & Tree Trunk Shading (Fase 3 — Qualità Simulatore).
 *
 * Patches alpha-tested foliage materials (`fir_tree_01`, `pine_tree_01`, `tree_small_02`,
 * `island_tree_01`, `palm_tree`, `*_lod1`, `mediterranean_cypress`, `fern_02`):
 *  1. Mip-level alpha scaling (`dFdx`/`dFdy`): boosts alpha slightly at far mip levels so canopies
 *     stay dense instead of thinning away with distance.
 *  2. Continuous normals without back-face flip: removes `normal *= faceDirection;` so foliage cards
 *     shade as one cohesive organic volume.
 *  3. Fresnel specular cut (`×0.2`): eliminates silver/plastic edge glare against low sunlight.
 *  4. Soft vertical AO on indirect lighting only (`vF1LeafLocalY`).
 *
 * Headless Node.js safe (`npm test`).
 */

import * as THREE from 'three';
import { chainMaterialOnBeforeCompile } from './SurfaceDetailShader.js';

export const LEAF_SPECULAR_SCALE = 0.2;
export const LEAF_ALPHA_PER_MIP = 0.6;
export const LEAF_VERTICAL_AO_MIN = 0.62;

const FOLIAGE_NAME_RE = /leaf|leaves|twig|foliage|canopy|frond|needle|crown|fern|grass/i;

/**
 * Patches a tree/vegetation `MeshStandardMaterial` (foliage or trunk) via `chainMaterialOnBeforeCompile`.
 *
 * @param {THREE.Material} material
 * @param {{
 *   specularScale?: number,
 *   alphaPerMip?: number,
 *   verticalAoMin?: number,
 *   verticalAoHeight?: number,
 *   isFoliage?: boolean
 * }} [options]
 * @returns {boolean}
 */
export function applyLeafShading(material, options = {}) {
  if (!material?.isMeshStandardMaterial || material.userData?.__f1LeafShadingPatched) {
    return false;
  }

  const {
    specularScale = LEAF_SPECULAR_SCALE,
    alphaPerMip = LEAF_ALPHA_PER_MIP,
    verticalAoMin = LEAF_VERTICAL_AO_MIN,
    verticalAoHeight = 5.5,
    isFoliage = true,
  } = options;

  material.userData = material.userData || {};
  material.userData.__f1LeafShadingPatched = true;

  if (isFoliage && material.alphaTest > 0) {
    material.side = THREE.DoubleSide;
    material.transparent = false;
    material.depthWrite = true;
  }

  const cacheTag = isFoliage ? 'f1-leaf-foliage-v1' : 'f1-leaf-trunk-v1';

  chainMaterialOnBeforeCompile(material, cacheTag, (shader) => {
    shader.uniforms.uF1LeafSpecularScale = { value: specularScale };
    shader.uniforms.uF1LeafAlphaPerMip = { value: alphaPerMip };
    shader.uniforms.uF1LeafAoMin = { value: verticalAoMin };
    shader.uniforms.uF1LeafAoHeight = { value: Math.max(0.25, verticalAoHeight) };

    if (!shader.vertexShader.includes('varying float vF1LeafLocalY;')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
varying float vF1LeafLocalY;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vF1LeafLocalY = position.y;`
      );
    }

    if (!shader.fragmentShader.includes('uF1LeafSpecularScale')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
uniform float uF1LeafSpecularScale;
uniform float uF1LeafAlphaPerMip;
uniform float uF1LeafAoMin;
uniform float uF1LeafAoHeight;
varying float vF1LeafLocalY;`
      );
    }

    if (isFoliage) {
      const normalChunk = THREE.ShaderChunk.normal_fragment_begin;
      if (normalChunk && shader.fragmentShader.includes('#include <normal_fragment_begin>')) {
        const continuousNormalChunk = normalChunk.replace('normal *= faceDirection;', '');
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <normal_fragment_begin>',
          continuousNormalChunk
        );
      }

      if (material.alphaTest > 0 && shader.fragmentShader.includes('#include <alphatest_fragment>')) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <alphatest_fragment>',
          `#ifdef USE_MAP
  vec2 f1LeafTexel = vMapUv * vec2( textureSize( map, 0 ) );
  vec2 f1LeafDx = dFdx( f1LeafTexel );
  vec2 f1LeafDy = dFdy( f1LeafTexel );
  float f1LeafMip = max( 0.0, 0.5 * log2( max( max( dot( f1LeafDx, f1LeafDx ), dot( f1LeafDy, f1LeafDy ) ), 1e-8 ) ) );
  diffuseColor.a *= 1.0 + f1LeafMip * uF1LeafAlphaPerMip;
#endif
#include <alphatest_fragment>`
        );
      }
    }

    if (shader.fragmentShader.includes('#include <lights_physical_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
material.specularColor *= uF1LeafSpecularScale;
material.specularColorBlended *= uF1LeafSpecularScale;
material.specularF90 *= uF1LeafSpecularScale;`
      );
    }

    if (shader.fragmentShader.includes('#include <aomap_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
{
  float f1LeafAo = mix( uF1LeafAoMin, 1.0, smoothstep( 0.0, uF1LeafAoHeight, max( 0.0, vF1LeafLocalY ) ) );
  reflectedLight.indirectDiffuse *= f1LeafAo;
  reflectedLight.indirectSpecular *= f1LeafAo;
}`
      );
    }
  });

  return true;
}

/**
 * Applies `applyLeafShading` across all parts extracted from a tree GLTF (`extractNormalizedParts`).
 *
 * @param {Array<{ name?: string, material: THREE.Material | THREE.Material[] }>} parts
 * @param {number} [targetHeightM=8.0]
 * @returns {number} Count of patched materials
 */
export function applyTreePartLeafShading(parts, targetHeightM = 8.0) {
  if (!Array.isArray(parts) || parts.length === 0) return 0;
  let patched = 0;
  const foliageAoHeight = Math.max(2.5, (Number(targetHeightM) || 8.0) * 0.62);

  for (const part of parts) {
    if (!part?.material) continue;
    const mats = Array.isArray(part.material) ? part.material : [part.material];
    for (const mat of mats) {
      if (!mat?.isMeshStandardMaterial) continue;
      const hint = `${mat.name || ''} ${part.name || ''}`;
      const isFoliage = (mat.alphaTest ?? 0) > 0 || FOLIAGE_NAME_RE.test(hint);
      const ok = isFoliage
        ? applyLeafShading(mat, {
            isFoliage: true,
            specularScale: LEAF_SPECULAR_SCALE,
            alphaPerMip: LEAF_ALPHA_PER_MIP,
            verticalAoMin: LEAF_VERTICAL_AO_MIN,
            verticalAoHeight: foliageAoHeight,
          })
        : applyLeafShading(mat, {
            isFoliage: false,
            specularScale: 0.65,
            verticalAoMin: 0.54,
            verticalAoHeight: 3.2,
          });
      if (ok) patched++;
    }
  }

  return patched;
}

/**
 * Cascaded Sun Shadows (`SunLight` / `SunLightShadow` in Three.js r187) +
 * optimized 12-tap PCSS distance-softened penumbra shader patch for WebGL2.
 *
 * - On `ultra`: estimates blocker height via 4 receiver taps (early-out when lit) +
 *   2 mid-height blocker taps + 6 Vogel-disk PCF taps (12 taps max, foliage excluded).
 * - On `low`/`medium`/`high`: fast hardware PCF (no expensive shader loop).
 */

import * as THREE from 'three';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';

export const SOFT_SHADOW_CONFIG = Object.freeze({
  sunDiameterDeg: 0.53,
  softness: 3.8,
  minTexels: 2.2,
  maxTexels: 13.5,
  probeM: 3.5,
  searchTexels: 8.5,
});

export const PCF_SHADOW_RADIUS = 2.5;
export const SOFT_SHADOW_RADIUS = SOFT_SHADOW_CONFIG.maxTexels;
export const SOFT_SHADOW_RADIUS_GATE = 6.0;

let softShadowsInstalled = false;

function f4(n) {
  return Number(n).toFixed(4);
}

/**
 * Patches Three.js `shadowmap_pars_fragment` and `lights_fragment_begin` once before
 * materials compile so `SunLight` cascades support fast 12-tap soft penumbra on Ultra.
 * Idempotent & Node.js-safe.
 */
export function installSoftSunShadows() {
  if (softShadowsInstalled) return true;
  if (!THREE?.ShaderChunk?.shadowmap_pars_fragment || !THREE?.ShaderChunk?.lights_fragment_begin) {
    return false;
  }

  const probeMid = SOFT_SHADOW_CONFIG.probeM;
  const tanSun = Math.tan(
    THREE.MathUtils.degToRad(SOFT_SHADOW_CONFIG.sunDiameterDeg * SOFT_SHADOW_CONFIG.softness)
  );

  const softGlsl = /* glsl */ `
		float f1SunShadowSoft( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float maxRadius, mat4 m, vec4 worldPosition ) {
			vec4 sc = m * worldPosition;
			sc.xyz /= sc.w;
			float uvPerM = length( vec3( m[ 0 ][ 0 ], m[ 1 ][ 0 ], m[ 2 ][ 0 ] ) );
			float depthPerM = length( vec3( m[ 0 ][ 2 ], m[ 1 ][ 2 ], m[ 2 ][ 2 ] ) );
			#ifdef USE_REVERSED_DEPTH_BUFFER
				sc.z -= shadowBias;
				float toSun = 1.0;
			#else
				sc.z += shadowBias;
				float toSun = - 1.0;
			#endif
			bool inFrustum = sc.x >= 0.0 && sc.x <= 1.0 && sc.y >= 0.0 && sc.y <= 1.0 && sc.z <= 1.0;
			if ( ! inFrustum ) return 1.0;
			vec2 texel = vec2( 1.0 ) / shadowMapSize;
			float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
			vec2 search = ${f4(SOFT_SHADOW_CONFIG.searchTexels)} * texel;
			float dMid = toSun * depthPerM * ${f4(probeMid)};

			// 4 receiver taps unrolled (avoids D3D11/ANGLE X3595 gradient-in-loop warnings)
			vec2 at0 = sc.xy + vogelDiskSample( 0, 4, phi ) * search;
			vec2 at1 = sc.xy + vogelDiskSample( 1, 4, phi ) * search;
			vec2 at2 = sc.xy + vogelDiskSample( 2, 4, phi ) * search;
			vec2 at3 = sc.xy + vogelDiskSample( 3, 4, phi ) * search;
			float occ0 = ( 1.0 - texture( shadowMap, vec3( at0, sc.z ) ) )
				+ ( 1.0 - texture( shadowMap, vec3( at1, sc.z ) ) )
				+ ( 1.0 - texture( shadowMap, vec3( at2, sc.z ) ) )
				+ ( 1.0 - texture( shadowMap, vec3( at3, sc.z ) ) );
			if ( occ0 < 1e-3 ) return 1.0;

			// 2 mid-height blocker taps to estimate distance-scaled penumbra
			float occMid = ( 1.0 - texture( shadowMap, vec3( at0, sc.z + dMid ) ) )
				+ ( 1.0 - texture( shadowMap, vec3( at2, sc.z + dMid ) ) );
			float highShare = clamp( ( occMid * 2.0 ) / max( occ0, 0.01 ), 0.0, 1.0 );
			float blockerM = mix( 1.2, 8.5, highShare );
			float radius = clamp( 0.5 * blockerM * ${f4(tanSun)} * uvPerM * shadowMapSize.x, ${f4(SOFT_SHADOW_CONFIG.minTexels)}, maxRadius );
			vec2 r = radius * texel;

			// 6 Vogel-disk PCF filter taps unrolled (total 12 shadow taps max)
			float s = texture( shadowMap, vec3( sc.xy + vogelDiskSample( 0, 6, phi ) * r, sc.z ) )
				+ texture( shadowMap, vec3( sc.xy + vogelDiskSample( 1, 6, phi ) * r, sc.z ) )
				+ texture( shadowMap, vec3( sc.xy + vogelDiskSample( 2, 6, phi ) * r, sc.z ) )
				+ texture( shadowMap, vec3( sc.xy + vogelDiskSample( 3, 6, phi ) * r, sc.z ) )
				+ texture( shadowMap, vec3( sc.xy + vogelDiskSample( 4, 6, phi ) * r, sc.z ) )
				+ texture( shadowMap, vec3( sc.xy + vogelDiskSample( 5, 6, phi ) * r, sc.z ) );
			return mix( 1.0, s / 6.0, shadowIntensity );
		}
`;

  let smChunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  if (!smChunk.includes('f1SunShadowSoft')) {
    const sunAnchor = 'float getSunShadow(';
    const cascadeAnchor = '\t\t\t\t\tfloat cascadeShadow = getShadow(';
    const cascadeLoopAnchor = 'for ( int i = SUN_LIGHT_CASCADES - 1; i >= 0; i -- ) {';
    if (!smChunk.includes(sunAnchor) || !smChunk.includes(cascadeAnchor)) {
      console.warn('[SoftSunShadow] Expected shadowmap_pars_fragment anchors not found; soft PCSS patch skipped.');
      return false;
    }
    const sunSoftHelperCall = (idxExpr) => `#if defined( SHADOWMAP_TYPE_PCF ) && !defined( USE_ALPHATEST )
					if ( sunLightShadow.shadowRadius > ${f4(SOFT_SHADOW_RADIUS_GATE)} ) cascadeShadow = f1SunShadowSoft( shadowMap, sunLightShadow.shadowMapSize, sunLightShadow.shadowIntensity, sunLightShadow.shadowBias, sunLightShadow.shadowRadius, sunShadowMatrix[ cascadeOffset + ${idxExpr} ], shadowWorldPosition ); else
					#endif
					cascadeShadow = getShadow(
						shadowMap,
						sunLightShadow.shadowMapSize,
						sunLightShadow.shadowIntensity,
						sunLightShadow.shadowBias,
						sunLightShadow.shadowRadius,
						sunShadowMatrix[ cascadeOffset + ${idxExpr} ] * shadowWorldPosition
					);`;
    smChunk = smChunk.replace(
      sunAnchor,
      `#if defined( SHADOWMAP_TYPE_PCF ) && !defined( USE_ALPHATEST )\n${softGlsl}\n#endif\n\t\t${sunAnchor}`
    );
    const oldCascadeBlock = `for ( int i = SUN_LIGHT_CASCADES - 1; i >= 0; i -- ) {
				vec4 cascade = sunShadowCascade[ cascadeOffset + i ];
				if ( viewDepth >= cascade.x && viewDepth < cascade.y ) {
					float cascadeShadow = getShadow(
						shadowMap,
						sunLightShadow.shadowMapSize,
						sunLightShadow.shadowIntensity,
						sunLightShadow.shadowBias,
						sunLightShadow.shadowRadius,
						sunShadowMatrix[ cascadeOffset + i ] * shadowWorldPosition
					);
					shadow = mix( cascadeShadow, shadow, smoothstep( cascade.z, cascade.y, viewDepth ) );
				}
			}`;
    if (smChunk.includes(oldCascadeBlock)) {
      const unrolledCascades = `#if SUN_LIGHT_CASCADES == 1
				{
					vec4 cascade = sunShadowCascade[ cascadeOffset ];
					if ( viewDepth >= cascade.x && viewDepth < cascade.y ) {
						float cascadeShadow;
						${sunSoftHelperCall('0')}
						shadow = mix( cascadeShadow, shadow, smoothstep( cascade.z, cascade.y, viewDepth ) );
					}
				}
			#elif SUN_LIGHT_CASCADES == 2
				{
					vec4 cascade1 = sunShadowCascade[ cascadeOffset + 1 ];
					if ( viewDepth >= cascade1.x && viewDepth < cascade1.y ) {
						float cascadeShadow;
						${sunSoftHelperCall('1')}
						shadow = mix( cascadeShadow, shadow, smoothstep( cascade1.z, cascade1.y, viewDepth ) );
					}
					vec4 cascade0 = sunShadowCascade[ cascadeOffset ];
					if ( viewDepth >= cascade0.x && viewDepth < cascade0.y ) {
						float cascadeShadow;
						${sunSoftHelperCall('0')}
						shadow = mix( cascadeShadow, shadow, smoothstep( cascade0.z, cascade0.y, viewDepth ) );
					}
				}
			#else
				for ( int i = SUN_LIGHT_CASCADES - 1; i >= 0; i -- ) {
					vec4 cascade = sunShadowCascade[ cascadeOffset + i ];
					if ( viewDepth >= cascade.x && viewDepth < cascade.y ) {
						float cascadeShadow;
						${sunSoftHelperCall('i')}
						shadow = mix( cascadeShadow, shadow, smoothstep( cascade.z, cascade.y, viewDepth ) );
					}
				}
			#endif`;
      smChunk = smChunk.replace(oldCascadeBlock, unrolledCascades);
    } else if (smChunk.includes(cascadeLoopAnchor)) {
      smChunk = smChunk.replace(
        cascadeAnchor,
        `\t\t\t\t\tfloat cascadeShadow;
					#if defined( SHADOWMAP_TYPE_PCF ) && !defined( USE_ALPHATEST )
					if ( sunLightShadow.shadowRadius > ${f4(SOFT_SHADOW_RADIUS_GATE)} ) cascadeShadow = f1SunShadowSoft( shadowMap, sunLightShadow.shadowMapSize, sunLightShadow.shadowIntensity, sunLightShadow.shadowBias, sunLightShadow.shadowRadius, sunShadowMatrix[ cascadeOffset + i ], shadowWorldPosition ); else
					#endif
					cascadeShadow = getShadow(`
      );
    }
    THREE.ShaderChunk.shadowmap_pars_fragment = smChunk;
  }

  let lightsChunk = THREE.ShaderChunk.lights_fragment_begin;
  const sunCallAnchor =
    'directLight.color *= ( directLight.visible && receiveShadow ) ? getSunShadow( sunShadowMap[ i ], sunLightShadow, UNROLLED_LOOP_INDEX ) : 1.0;';
  if (!lightsChunk.includes('f1SunFaces')) {
    if (!lightsChunk.includes(sunCallAnchor)) {
      console.warn('[SoftSunShadow] Expected lights_fragment_begin anchor not found; early-out skipped.');
    } else {
      lightsChunk = lightsChunk.replace(
        sunCallAnchor,
        `#ifdef USE_CLEARCOAT
		bool f1SunFaces = dot( geometryNormal, directLight.direction ) > 0.0 || dot( geometryClearcoatNormal, directLight.direction ) > 0.0;
		#else
		bool f1SunFaces = dot( geometryNormal, directLight.direction ) > 0.0;
		#endif
		directLight.color *= ( directLight.visible && receiveShadow && f1SunFaces && sunLightShadow.shadowIntensity > 0.0 && dot( directLight.color, vec3( 1.0 ) ) > 0.0 ) ? getSunShadow( sunShadowMap[ i ], sunLightShadow, UNROLLED_LOOP_INDEX ) : 1.0;`
      );
      THREE.ShaderChunk.lights_fragment_begin = lightsChunk;
    }
  }

  softShadowsInstalled = true;
  return true;
}

/**
 * Instantiates and configures a Three.js r187 `SunLight` with 2-cascade CSM.
 */
export function createSunLight(color, intensity, qualityConfig) {
  const light = new SunLight(color, intensity);
  light.castShadow = true;
  light.shadow.camera.near = 1;
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.035;
  applySunShadowQuality(light, qualityConfig);
  return light;
}

/**
 * Updates `SunLight` shadow map resolution, cascade reach and soft-penumbra mode
 * without forcing material shader recompiles when only radius/reach changes.
 */
export function applySunShadowQuality(sunLight, qualityConfig, options = {}) {
  if (!sunLight?.shadow) return;

  const {
    isGarage = false,
    isOverview = false,
    isNight = false,
    isRain = false,
    softOverride = null,
    distanceScale = 1.0,
    mapSizeScale = 1.0,
  } = options;

  const shadowCfg = qualityConfig?.shadows || {
    enabled: true,
    mapSize: 2048,
    maxDistanceM: 220,
    softShadows: false,
    radius: PCF_SHADOW_RADIUS,
  };

  if (isGarage) {
    // Lo showroom usa gia keySpot dedicata per le ombre: disattiva il pass di SunLight in Garage
    sunLight.castShadow = false;
    return;
  }

  const shouldCast = Boolean(shadowCfg.enabled) && !isNight && !isRain;
  sunLight.castShadow = shouldCast;

  const rawMapSize = Math.round((shadowCfg.mapSize || 2048) * mapSizeScale);
  const clampedSize = Math.max(512, Math.min(2048, rawMapSize));
  if (sunLight.shadow.mapSize.x !== clampedSize || sunLight.shadow.mapSize.y !== clampedSize) {
    sunLight.shadow.mapSize.set(clampedSize, clampedSize);
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose();
      sunLight.shadow.map = null;
    }
  }

  const baseDist = isOverview
    ? Math.max(240, shadowCfg.maxDistanceM || 220)
    : Math.max(55, (shadowCfg.maxDistanceM || 220) * distanceScale);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = baseDist;

  const useSoft =
    !isOverview &&
    (typeof softOverride === 'boolean' ? softOverride : Boolean(shadowCfg.softShadows));
  sunLight.shadow.radius = useSoft
    ? SOFT_SHADOW_RADIUS
    : (shadowCfg.radius || PCF_SHADOW_RADIUS);
}

/**
 * Updates `SunLight` direction vector (`SunLight` shines from `position` toward world origin).
 */
export function updateSunLightDirection(sunLight, sunDir, distance = 240) {
  if (!sunLight || !sunDir) return;
  sunLight.position.set(
    sunDir.x * distance,
    Math.max(0.18, sunDir.y) * distance,
    sunDir.z * distance
  );
  sunLight.updateMatrix();
}

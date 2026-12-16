/**
 * Gran Turismo 7 (GT7) Physically Based Color Volume Mapping operator
 * (SIGGRAPH 2025, Polyphony Digital, MIT algorithm).
 *
 * Clean ES module implementation for GIOCO F1:
 *  - Pure JS CPU reference (`gt7ToneMap`, `gt7ToneMapSdr`) safe for Node.js headless tests.
 *  - Self-contained GLSL (`GT7_TONE_MAPPING_GLSL`) converting Linear sRGB (Rec.709) to
 *    Linear Rec.2020, applying `GTToneMappingCurveV2`, desaturating highlights smoothly
 *    in perceptual `ICtCp` (SMPTE ST 2084 PQ) space, blending skewed & chroma-scaled color,
 *    and mapping back to display Linear Rec.709 `[0, 1]`.
 *  - `Gt7ToneMappingEffect` for `pmndrs/postprocessing` `EffectPass`.
 *  - `installGt7ThreeToneMapping()` for `THREE.CustomToneMapping` direct draws.
 */

import * as THREE from 'three';
import { Effect } from 'postprocessing';

export const GT7_TONE_MAPPING_MODE = 'gt7';

export const GT7_REFERENCE_LUMINANCE = 100.0;
export const GT7_SDR_PAPER_WHITE = 250.0;
export const GT7_SDR_TARGET_FB = GT7_SDR_PAPER_WHITE / GT7_REFERENCE_LUMINANCE;
export const GT7_SDR_CORRECTION_FACTOR = 1.0 / GT7_SDR_TARGET_FB;
export const GT7_SDR_INPUT_SCALE = 1.75;

export const GT7_CURVE_DEFAULTS = Object.freeze({
  alpha: 0.25,
  midPoint: 0.538,
  linearSection: 0.444,
  toeStrength: 1.28,
  blendRatio: 0.6,
  fadeStart: 0.98,
  fadeEnd: 1.16,
});

export const GT7_PQ = Object.freeze({
  m1: 2610.0 / 16384.0,
  m2: (2523.0 / 4096.0) * 128.0,
  c1: 3424.0 / 4096.0,
  c2: (2413.0 / 4096.0) * 32.0,
  c3: (2392.0 / 4096.0) * 32.0,
  peakNits: 10000.0,
});

// Row-major 3x3 color transform matrices (ITU-R BT.2087 & BT.2100 ICtCp)
export const GT7_MATRICES = Object.freeze({
  rec709ToRec2020: [
    0.627404, 0.329282, 0.0433136,
    0.069097, 0.91954, 0.0113612,
    0.0163916, 0.0880132, 0.895595,
  ],
  rec2020ToRec709: [
    1.660491, -0.5876411, -0.0728499,
    -0.1245505, 1.1328999, -0.0083494,
    -0.0181508, -0.1005789, 1.1187297,
  ],
  rec2020ToLms: [
    1688 / 4096, 2146 / 4096, 262 / 4096,
    683 / 4096, 2951 / 4096, 462 / 4096,
    99 / 4096, 309 / 4096, 3688 / 4096,
  ],
  lmsToRec2020: [
    3.4366066943330793, -2.5064521186562705, 0.0698454243231915,
    -0.7913295555989289, 1.9836004517922909, -0.192270896193362,
    -0.0259498996905927, -0.0989137147117265, 1.1248636144023192,
  ],
  lmspToIctcp: [
    0.5, 0.5, 0.0,
    6610 / 4096, -13613 / 4096, 7003 / 4096,
    17933 / 4096, -17390 / 4096, -543 / 4096,
  ],
  ictcpToLmsp: [
    1.0, 0.00860903703793281, 0.11102962500302593,
    1.0, -0.00860903703793281, -0.11102962500302593,
    1.0, 0.56003133571067909, -0.3206271749873188,
  ],
});

export const GT7_SDR_DEFAULTS = Object.freeze({
  targetPeakNits: GT7_SDR_PAPER_WHITE,
  isSdr: true,
  inputScale: GT7_SDR_INPUT_SCALE,
  alpha: GT7_CURVE_DEFAULTS.alpha,
  midPoint: GT7_CURVE_DEFAULTS.midPoint,
  linearSection: GT7_CURVE_DEFAULTS.linearSection,
  toeStrength: GT7_CURVE_DEFAULTS.toeStrength,
  blendRatio: GT7_CURVE_DEFAULTS.blendRatio,
  fadeStart: GT7_CURVE_DEFAULTS.fadeStart,
  fadeEnd: GT7_CURVE_DEFAULTS.fadeEnd,
});

function clampScalar(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

function smoothstepScalar(edge0, edge1, x) {
  const t = clampScalar((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

function mulMat3(m, x, y, z) {
  return [
    m[0] * x + m[1] * y + m[2] * z,
    m[3] * x + m[4] * y + m[5] * z,
    m[6] * x + m[7] * y + m[8] * z,
  ];
}

function pqEncodeFb(fb) {
  const y = Math.max(0.0, fb) * (GT7_REFERENCE_LUMINANCE / GT7_PQ.peakNits);
  if (y <= 0.0) return 0.0;
  const ym = Math.pow(y, GT7_PQ.m1);
  return Math.pow((GT7_PQ.c1 + GT7_PQ.c2 * ym) / (1.0 + GT7_PQ.c3 * ym), GT7_PQ.m2);
}

function pqDecodeFb(n) {
  if (n <= 0.0) return 0.0;
  const nm = Math.pow(Math.max(0.0, n), 1.0 / GT7_PQ.m2);
  const num = Math.max(0.0, nm - GT7_PQ.c1);
  const den = Math.max(1e-7, GT7_PQ.c2 - GT7_PQ.c3 * nm);
  return Math.pow(num / den, 1.0 / GT7_PQ.m1) * (GT7_PQ.peakNits / GT7_REFERENCE_LUMINANCE);
}

export function computeGt7Curve(
  peakIntensity = GT7_SDR_TARGET_FB,
  alpha = GT7_CURVE_DEFAULTS.alpha,
  midPoint = GT7_CURVE_DEFAULTS.midPoint,
  linearSection = GT7_CURVE_DEFAULTS.linearSection,
  toeStrength = GT7_CURVE_DEFAULTS.toeStrength
) {
  const k = (linearSection - 1.0) / (alpha - 1.0);
  const kA = peakIntensity * linearSection + peakIntensity * k;
  const kB = -peakIntensity * k * Math.exp(linearSection / k);
  const kC = -1.0 / (k * peakIntensity);
  return {
    peakIntensity,
    alpha,
    midPoint,
    linearSection,
    linearLimit: linearSection * peakIntensity,
    toeStrength,
    kA,
    kB,
    kC,
  };
}

export function evaluateGt7Curve(x, coeffs) {
  if (!Number.isFinite(x) || x <= 0.0) return 0.0;
  if (x < coeffs.linearLimit) {
    const wLinear = smoothstepScalar(0.0, coeffs.midPoint, x);
    const toeMapped = coeffs.midPoint * Math.pow(x / coeffs.midPoint, coeffs.toeStrength);
    return (1.0 - wLinear) * toeMapped + wLinear * x;
  }
  return coeffs.kA + coeffs.kB * Math.exp(x * coeffs.kC);
}

function rec2020ToICtCp(r, g, b) {
  const [l, m, s] = mulMat3(GT7_MATRICES.rec2020ToLms, r, g, b);
  return mulMat3(GT7_MATRICES.lmspToIctcp, pqEncodeFb(l), pqEncodeFb(m), pqEncodeFb(s));
}

function ictcpToRec2020(i, ct, cp) {
  const [lp, mp, sp] = mulMat3(GT7_MATRICES.ictcpToLmsp, i, ct, cp);
  return mulMat3(GT7_MATRICES.lmsToRec2020, pqDecodeFb(lp), pqDecodeFb(mp), pqDecodeFb(sp));
}

/**
 * CPU reference implementation of GT7 Color Volume Mapping (Linear Rec.709 -> Linear Rec.709).
 */
export function gt7ToneMap(r, g, b, params = GT7_SDR_DEFAULTS) {
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return [0.0, 0.0, 0.0];
  }
  const targetFb = params.targetPeakNits / GT7_REFERENCE_LUMINANCE;
  const curve = computeGt7Curve(
    targetFb,
    params.alpha,
    params.midPoint,
    params.linearSection,
    params.toeStrength
  );
  const targetUcs = rec2020ToICtCp(targetFb, targetFb, targetFb)[0];
  const correction = params.isSdr ? 1.0 / targetFb : 1.0;

  const [r20, g20, b20] = mulMat3(
    GT7_MATRICES.rec709ToRec2020,
    Math.max(0.0, r) * params.inputScale,
    Math.max(0.0, g) * params.inputScale,
    Math.max(0.0, b) * params.inputScale
  );

  const ucs = rec2020ToICtCp(r20, g20, b20);
  const skR = evaluateGt7Curve(r20, curve);
  const skG = evaluateGt7Curve(g20, curve);
  const skB = evaluateGt7Curve(b20, curve);
  const skUcs = rec2020ToICtCp(skR, skG, skB);

  const chromaScale = 1.0 - smoothstepScalar(params.fadeStart, params.fadeEnd, ucs[0] / targetUcs);
  const [scR, scG, scB] = ictcpToRec2020(
    skUcs[0],
    ucs[1] * chromaScale,
    ucs[2] * chromaScale
  );

  const w = params.blendRatio;
  const outR20 = correction * Math.min(targetFb, (1.0 - w) * skR + w * scR);
  const outG20 = correction * Math.min(targetFb, (1.0 - w) * skG + w * scG);
  const outB20 = correction * Math.min(targetFb, (1.0 - w) * skB + w * scB);

  const [oR, oG, oB] = mulMat3(GT7_MATRICES.rec2020ToRec709, outR20, outG20, outB20);
  const hi = params.isSdr ? 1.0 : targetFb;
  return [clampScalar(oR, 0.0, hi), clampScalar(oG, 0.0, hi), clampScalar(oB, 0.0, hi)];
}

export function gt7ToneMapSdr(r, g, b) {
  return gt7ToneMap(r, g, b, GT7_SDR_DEFAULTS);
}

// ---------------------------------------------------------------------------
// GLSL shader generation from shared constants
// ---------------------------------------------------------------------------

function glslFloat(x) {
  const s = Number(x).toPrecision(9);
  return /[.e]/.test(s) ? s : `${s}.0`;
}

function glslMat3(m) {
  // GLSL mat3 constructor accepts columns; input matrices are row-major
  return `mat3(${[m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]].map(glslFloat).join(', ')})`;
}

const SDR_CURVE = computeGt7Curve(GT7_SDR_TARGET_FB);
const SDR_TARGET_UCS = rec2020ToICtCp(GT7_SDR_TARGET_FB, GT7_SDR_TARGET_FB, GT7_SDR_TARGET_FB)[0];

export const GT7_TONE_MAPPING_GLSL = /* glsl */ `
#ifndef GT7_TONE_MAPPING_INCLUDED
#define GT7_TONE_MAPPING_INCLUDED
const float GT7_PEAK_FB = ${glslFloat(GT7_SDR_TARGET_FB)};
const float GT7_SDR_CORRECTION = ${glslFloat(GT7_SDR_CORRECTION_FACTOR)};
const float GT7_INPUT_SCALE = ${glslFloat(GT7_SDR_INPUT_SCALE)};
const float GT7_MID_POINT = ${glslFloat(SDR_CURVE.midPoint)};
const float GT7_LINEAR_LIMIT = ${glslFloat(SDR_CURVE.linearLimit)};
const float GT7_TOE_STRENGTH = ${glslFloat(SDR_CURVE.toeStrength)};
const float GT7_KA = ${glslFloat(SDR_CURVE.kA)};
const float GT7_KB = ${glslFloat(SDR_CURVE.kB)};
const float GT7_KC = ${glslFloat(SDR_CURVE.kC)};
const float GT7_TARGET_UCS = ${glslFloat(SDR_TARGET_UCS)};
const float GT7_BLEND_RATIO = ${glslFloat(GT7_CURVE_DEFAULTS.blendRatio)};
const float GT7_FADE_START = ${glslFloat(GT7_CURVE_DEFAULTS.fadeStart)};
const float GT7_FADE_END = ${glslFloat(GT7_CURVE_DEFAULTS.fadeEnd)};

const float GT7_PQ_M1 = ${glslFloat(GT7_PQ.m1)};
const float GT7_PQ_M2 = ${glslFloat(GT7_PQ.m2)};
const float GT7_PQ_INV_M1 = ${glslFloat(1.0 / GT7_PQ.m1)};
const float GT7_PQ_INV_M2 = ${glslFloat(1.0 / GT7_PQ.m2)};
const float GT7_PQ_C1 = ${glslFloat(GT7_PQ.c1)};
const float GT7_PQ_C2 = ${glslFloat(GT7_PQ.c2)};
const float GT7_PQ_C3 = ${glslFloat(GT7_PQ.c3)};
const float GT7_FB_TO_PQ = ${glslFloat(GT7_REFERENCE_LUMINANCE / GT7_PQ.peakNits)};
const float GT7_PQ_TO_FB = ${glslFloat(GT7_PQ.peakNits / GT7_REFERENCE_LUMINANCE)};

const mat3 GT7_REC709_TO_REC2020 = ${glslMat3(GT7_MATRICES.rec709ToRec2020)};
const mat3 GT7_REC2020_TO_REC709 = ${glslMat3(GT7_MATRICES.rec2020ToRec709)};
const mat3 GT7_REC2020_TO_LMS = ${glslMat3(GT7_MATRICES.rec2020ToLms)};
const mat3 GT7_LMS_TO_REC2020 = ${glslMat3(GT7_MATRICES.lmsToRec2020)};

vec3 gt7SafePow(vec3 v, float p) {
  return pow(max(v, vec3(1e-10)), vec3(p)) * step(vec3(1e-10), v);
}

vec3 gt7PqEncode(vec3 fb) {
  vec3 y = max(fb, vec3(0.0)) * GT7_FB_TO_PQ;
  vec3 ym = gt7SafePow(y, GT7_PQ_M1);
  return pow((GT7_PQ_C1 + GT7_PQ_C2 * ym) / (1.0 + GT7_PQ_C3 * ym), vec3(GT7_PQ_M2)) * step(vec3(1e-10), y);
}

vec3 gt7PqDecode(vec3 n) {
  vec3 nm = gt7SafePow(n, GT7_PQ_INV_M2);
  vec3 num = max(nm - GT7_PQ_C1, vec3(0.0));
  vec3 den = max(GT7_PQ_C2 - GT7_PQ_C3 * nm, vec3(1e-7));
  return gt7SafePow(num / den, GT7_PQ_INV_M1) * GT7_PQ_TO_FB;
}

vec2 gt7PqEncode2(vec2 fb) {
  vec2 y = max(fb, vec2(0.0)) * GT7_FB_TO_PQ;
  vec2 ym = pow(max(y, vec2(1e-10)), vec2(GT7_PQ_M1)) * step(vec2(1e-10), y);
  return pow((GT7_PQ_C1 + GT7_PQ_C2 * ym) / (1.0 + GT7_PQ_C3 * ym), vec2(GT7_PQ_M2)) * step(vec2(1e-10), y);
}

float gt7EvaluateCurve(float x) {
  if (x <= 0.0) return 0.0;
  if (x >= GT7_MID_POINT && x < GT7_LINEAR_LIMIT) return x;
  if (x < GT7_LINEAR_LIMIT) {
    float wLinear = smoothstep(0.0, GT7_MID_POINT, x);
    float toeMapped = (x > 1e-10) ? (GT7_MID_POINT * pow(x / GT7_MID_POINT, GT7_TOE_STRENGTH)) : 0.0;
    return mix(toeMapped, x, wLinear);
  }
  return GT7_KA + GT7_KB * exp(x * GT7_KC);
}

vec3 gt7ToneMapSdr(vec3 linearRec709) {
  // Bit-level NaN/Inf guard avoids disabling fast-math across the whole pass on Apple GPUs
  vec3 safeIn = any(equal(floatBitsToUint(linearRec709) & 0x7f800000u, uvec3(0x7f800000u)))
    ? vec3(0.0)
    : max(linearRec709, vec3(0.0));
  vec3 rgb2020 = GT7_REC709_TO_REC2020 * (safeIn * GT7_INPUT_SCALE);
  vec3 lmsP = gt7PqEncode(GT7_REC2020_TO_LMS * rgb2020);
  float intensity = 0.5 * (lmsP.x + lmsP.y);
  vec3 skewed = vec3(
    gt7EvaluateCurve(rgb2020.r),
    gt7EvaluateCurve(rgb2020.g),
    gt7EvaluateCurve(rgb2020.b)
  );
  vec2 skewedLmP = gt7PqEncode2((GT7_REC2020_TO_LMS * skewed).xy);
  float skewedIntensity = 0.5 * (skewedLmP.x + skewedLmP.y);
  float chromaScale = 1.0 - smoothstep(GT7_FADE_START, GT7_FADE_END, intensity / GT7_TARGET_UCS);
  vec3 scaled = GT7_LMS_TO_REC2020 * gt7PqDecode(vec3(skewedIntensity) + chromaScale * (lmsP - vec3(intensity)));
  vec3 blended = mix(skewed, scaled, GT7_BLEND_RATIO);
  vec3 out2020 = GT7_SDR_CORRECTION * min(blended, vec3(GT7_PEAK_FB));
  return clamp(GT7_REC2020_TO_REC709 * out2020, 0.0, 1.0);
}
#endif
`;

export function getGt7SdrShaderConstants() {
  const curve = computeGt7Curve(GT7_SDR_TARGET_FB);
  return {
    ...curve,
    inputScale: GT7_SDR_INPUT_SCALE,
    peakFb: GT7_SDR_TARGET_FB,
    correction: GT7_SDR_CORRECTION_FACTOR,
    blendRatio: GT7_CURVE_DEFAULTS.blendRatio,
    fadeStart: GT7_CURVE_DEFAULTS.fadeStart,
    fadeEnd: GT7_CURVE_DEFAULTS.fadeEnd,
    targetUcs: pqEncodeFb(GT7_SDR_TARGET_FB),
    outMax: 1.0,
  };
}

/**
 * Postprocessing Effect applying GT7 SDR Color Volume Mapping.
 */
export class Gt7ToneMappingEffect extends Effect {
  constructor(initialExposure = 1.0) {
    super(
      'Gt7ToneMappingEffect',
      /* glsl */ `
uniform float uGt7Exposure;
${GT7_TONE_MAPPING_GLSL}
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  outputColor = vec4(gt7ToneMapSdr(inputColor.rgb * uGt7Exposure), inputColor.a);
}
`,
      {
        uniforms: new Map([['uGt7Exposure', new THREE.Uniform(initialExposure)]]),
      }
    );
  }

  update(renderer) {
    const u = this.uniforms.get('uGt7Exposure');
    if (u && renderer) {
      u.value = renderer.toneMappingExposure;
    }
  }
}

const CUSTOM_TONEMAPPING_STUB = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
let threeCustomInstalled = false;

/**
 * Registers GT7 SDR tone mapping into `THREE.ShaderChunk.tonemapping_pars_fragment`
 * so direct-to-screen renders with `renderer.toneMapping = THREE.CustomToneMapping`
 * match the `EffectComposer` output identically. Idempotent & Node.js-safe.
 */
export function installGt7ThreeToneMapping() {
  if (threeCustomInstalled) return true;
  const chunk = THREE?.ShaderChunk?.tonemapping_pars_fragment;
  if (typeof chunk !== 'string') return false;
  if (chunk.includes('gt7ToneMapSdr')) {
    threeCustomInstalled = true;
    return true;
  }
  if (!chunk.includes(CUSTOM_TONEMAPPING_STUB)) {
    console.warn('[Gt7ToneMapping] CustomToneMapping stub not found in ShaderChunk; skipping patch.');
    return false;
  }
  THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(
    CUSTOM_TONEMAPPING_STUB,
    `${GT7_TONE_MAPPING_GLSL}\nvec3 CustomToneMapping( vec3 color ) { return gt7ToneMapSdr( color * toneMappingExposure ); }`
  );
  threeCustomInstalled = true;
  return true;
}

/**
 * Half-resolution Scalable Ambient Obscurance (SAO) pass for `pmndrs/postprocessing`.
 *
 * Pipeline per frame (track mode only, medium/high presets):
 *  1. Occlusion pass (half-res): reconstructs view-space position & flat-side surface
 *     normal from the scene's depth buffer, snapping UVs to full-res depth texel centers
 *     to prevent grazing-angle banding on asphalt, then gathers spiral occlusion samples
 *     rotated by interleaved gradient noise.
 *  2. Depth-aware separable blur (H + V at half-res): removes noise while preserving crisp edges.
 *  3. `AoCompositeEffect` (inside terminal `EffectPass`, before Bloom & GT7 Tone Mapping):
 *     joint bilateral 2x2 upsample with near-field cockpit fade (0.4–1.8m), far distance
 *     fade (40–110m), sky skip, and HDR luminance preservation (`keepLumStart: 2.5`) so
 *     floodlights, brake lights, and reflections stay bright.
 */

import * as THREE from 'three';
import { BlendFunction, Effect, Pass } from 'postprocessing';

export const SAO_CONFIG = Object.freeze({
  radiusM: 1.0,
  intensity: 1.85,
  biasM: 0.03,
  angleBias: 0.22,
  maxRadiusShare: 0.12,
  samplesHigh: 12,
  samplesMedium: 8,
  spiralTurns: 7.0,
  fadeStartM: 40.0,
  fadeEndM: 110.0,
  nearStartM: 0.4,
  nearEndM: 1.8,
  nearFloor: 0.25,
  keepLumStart: 2.5,
  keepLumEnd: 8.0,
  blurTaps: 4,
  blurDepthShare: 0.04,
});

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const DEPTH_COMMON_GLSL = /* glsl */ `
uniform highp sampler2D tDepth;
uniform mat4 uProjInv;
uniform float uReversed;

float f1ReadDepth(vec2 uv) {
  return texture2D(tDepth, uv).r;
}

bool f1IsSkyDepth(float d) {
  return uReversed > 0.5 ? d <= 1e-7 : d >= 1.0 - 1e-7;
}

vec3 f1ReconstructViewPos(vec2 uv, float d) {
  float clipZ = uReversed > 0.5 ? d : d * 2.0 - 1.0;
  vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, clipZ, 1.0);
  return p.xyz / p.w;
}`;

function createOcclusionMaterial(sampleCount) {
  const safeCount = Math.max(1, Number(sampleCount) || 8);
  const unrolledSamples = Array.from({ length: safeCount }, (_, i) => {
    const a = ((i + 0.5) / safeCount).toFixed(6);
    const angExpr = `${(Number(a) * SAO_CONFIG.spiralTurns * 6.2831853).toFixed(6)} + phi`;
    return `{
      float ang = ${angExpr};
      vec2 rawSuv = f1SnapDepthUv(uv0 + vec2(cos(ang), sin(ang)) * (${a} * rPx) * t);
      float inBounds = step(0.0, rawSuv.x) * step(0.0, rawSuv.y) * step(rawSuv.x, 1.0) * step(rawSuv.y, 1.0);
      vec2 suv = clamp(rawSuv, 0.0, 1.0);
      float sd = f1ReadDepth(suv);
      float valid = inBounds * (f1IsSkyDepth(sd) ? 0.0 : 1.0);
      vec3 v = f1ReconstructViewPos(suv, sd) - p;
      float vv = dot(v, v);
      float f = max(r2 - vv, 0.0);
      sum += valid * f * f * f * max((dot(v, n) - uAngleBias * sqrt(vv) - bias) / (vv + 0.01), 0.0);
    }`;
  }).join('\n');

  return new THREE.ShaderMaterial({
    name: `ScreenAo.occlusion.${sampleCount}`,
    defines: {
      SAMPLES: sampleCount,
      TURNS: SAO_CONFIG.spiralTurns.toFixed(1),
    },
    uniforms: {
      tDepth: { value: null },
      uProjInv: { value: new THREE.Matrix4() },
      uReversed: { value: 0 },
      uFullSize: { value: new THREE.Vector2(1, 1) },
      uProjScale: { value: 1 },
      uRadius: { value: SAO_CONFIG.radiusM },
      uBias: { value: SAO_CONFIG.biasM },
      uAngleBias: { value: SAO_CONFIG.angleBias },
      uIntensity: { value: SAO_CONFIG.intensity },
      uMaxPx: { value: 100 },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */ `
${DEPTH_COMMON_GLSL}
uniform vec2 uFullSize;
uniform float uProjScale;
uniform float uRadius;
uniform float uBias;
uniform float uAngleBias;
uniform float uIntensity;
uniform float uMaxPx;
varying vec2 vUv;

float f1Ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec2 f1SnapDepthUv(vec2 uv) {
  return (floor(uv * uFullSize) + 0.5) / uFullSize;
}

void main() {
  vec2 uv0 = f1SnapDepthUv(vUv);
  float d = f1ReadDepth(uv0);
  if (f1IsSkyDepth(d)) {
    gl_FragColor = vec4(1.0, 65000.0, 0.0, 1.0);
    return;
  }

  vec3 p = f1ReconstructViewPos(uv0, d);
  vec2 t = 1.0 / uFullSize;
  vec3 pr = f1ReconstructViewPos(uv0 + vec2(t.x, 0.0), f1ReadDepth(uv0 + vec2(t.x, 0.0)));
  vec3 pl = f1ReconstructViewPos(uv0 - vec2(t.x, 0.0), f1ReadDepth(uv0 - vec2(t.x, 0.0)));
  vec3 pu = f1ReconstructViewPos(uv0 + vec2(0.0, t.y), f1ReadDepth(uv0 + vec2(0.0, t.y)));
  vec3 pd = f1ReconstructViewPos(uv0 - vec2(0.0, t.y), f1ReadDepth(uv0 - vec2(0.0, t.y)));

  vec3 dx = abs(pr.z - p.z) < abs(p.z - pl.z) ? pr - p : p - pl;
  vec3 dy = abs(pu.z - p.z) < abs(p.z - pd.z) ? pu - p : p - pd;
  vec3 n = normalize(cross(dx, dy));
  if (dot(n, p) > 0.0) n = -n;

  float dist = -p.z;
  float rPx = min(uRadius * uProjScale / max(dist, 0.05), uMaxPx);
  if (rPx < 1.0) {
    gl_FragColor = vec4(1.0, dist, 0.0, 1.0);
    return;
  }

  float phi = f1Ign(gl_FragCoord.xy) * 6.2831853;
  float r2 = uRadius * uRadius;
  float bias = uBias * (1.0 + dist * 0.05);
  float sum = 0.0;

${unrolledSamples}

  float ao = max(0.0, 1.0 - sum * uIntensity * 5.0 / (r2 * r2 * r2 * float(SAMPLES)));
  gl_FragColor = vec4(ao, dist, 0.0, 1.0);
}`,
    depthTest: false,
    depthWrite: false,
  });
}

function createBlurMaterial() {
  const taps = Math.max(1, SAO_CONFIG.blurTaps || 4);
  const unrolledBlurTaps = [];
  for (let i = 1; i <= taps; i++) {
    const g = Math.exp(-((i * i) / (taps * taps)) * 2.0).toFixed(6);
    for (const s of [-1, 1]) {
      const stepOffset = (i * s).toFixed(1);
      unrolledBlurTaps.push(`{
        vec2 o = texture2D(tAo, vUv + uStep * ${stepOffset}).rg;
        float w = ${g} * max(0.0, 1.0 - abs(o.g - c.g) / tol);
        sum += o.r * w;
        wsum += w;
      }`);
    }
  }

  return new THREE.ShaderMaterial({
    name: 'ScreenAo.blur',
    defines: {
      TAPS: taps,
    },
    uniforms: {
      tAo: { value: null },
      uStep: { value: new THREE.Vector2() },
      uDepthShare: { value: SAO_CONFIG.blurDepthShare },
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */ `
uniform sampler2D tAo;
uniform vec2 uStep;
uniform float uDepthShare;
varying vec2 vUv;

void main() {
  vec2 c = texture2D(tAo, vUv).rg;
  float tol = c.g * uDepthShare + 0.05;
  float sum = c.r;
  float wsum = 1.0;

${unrolledBlurTaps.join('\n')}
  gl_FragColor = vec4(sum / wsum, c.g, 0.0, 1.0);
}`,
    depthTest: false,
    depthWrite: false,
  });
}

/**
 * Postprocessing Effect that bilaterally upsamples and composites half-res SAO
 * ahead of Bloom and GT7 Tone Mapping.
 */
export class AoCompositeEffect extends Effect {
  constructor() {
    super(
      'AoCompositeEffect',
      /* glsl */ `
${DEPTH_COMMON_GLSL}
uniform sampler2D tAo;
uniform vec2 uAoTexel;
uniform float uAoOn;
uniform float uDebug;
uniform vec2 uFade;
uniform vec3 uNearFade;
uniform vec2 uKeep;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  outputColor = inputColor;
  if (uAoOn < 0.5) return;

  float d = f1ReadDepth(uv);
  if (f1IsSkyDepth(d)) {
    if (uDebug > 0.5) outputColor = vec4(1.0);
    return;
  }

  float z = -f1ReconstructViewPos(uv, d).z;
  vec2 f = uv / uAoTexel - 0.5;
  vec2 base = (floor(f) + 0.5) * uAoTexel;
  vec2 w = fract(f);

  vec2 o00 = texture2D(tAo, base).rg;
  float bw00 = (1.0 - w.x) * (1.0 - w.y);
  float dw00 = 1.0 / (0.02 + abs(o00.g - z) / max(z, 0.1));
  vec2 o10 = texture2D(tAo, base + vec2(uAoTexel.x, 0.0)).rg;
  float bw10 = w.x * (1.0 - w.y);
  float dw10 = 1.0 / (0.02 + abs(o10.g - z) / max(z, 0.1));
  vec2 o01 = texture2D(tAo, base + vec2(0.0, uAoTexel.y)).rg;
  float bw01 = (1.0 - w.x) * w.y;
  float dw01 = 1.0 / (0.02 + abs(o01.g - z) / max(z, 0.1));
  vec2 o11 = texture2D(tAo, base + uAoTexel).rg;
  float bw11 = w.x * w.y;
  float dw11 = 1.0 / (0.02 + abs(o11.g - z) / max(z, 0.1));
  float sum = o00.r * bw00 * dw00 + o10.r * bw10 * dw10 + o01.r * bw01 * dw01 + o11.r * bw11 * dw11;
  float wsum = bw00 * dw00 + bw10 * dw10 + bw01 * dw01 + bw11 * dw11;

  float ao = wsum > 0.0 ? sum / wsum : 1.0;
  float nearFade = mix(uNearFade.z, 1.0, smoothstep(uNearFade.x, uNearFade.y, z));
  float fade = (1.0 - smoothstep(uFade.x, uFade.y, z)) * nearFade;
  float keep = smoothstep(uKeep.x, uKeep.y, dot(inputColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
  float a = mix(1.0, ao, fade * (1.0 - keep));

  if (uDebug > 0.5) {
    outputColor = vec4(vec3(mix(1.0, ao, fade)) * 0.75, 1.0);
    return;
  }
  outputColor = vec4(inputColor.rgb * a, inputColor.a);
}`,
      {
        blendFunction: BlendFunction.SRC,
        uniforms: new Map([
          ['tDepth', new THREE.Uniform(null)],
          ['uProjInv', new THREE.Uniform(new THREE.Matrix4())],
          ['uReversed', new THREE.Uniform(0)],
          ['tAo', new THREE.Uniform(null)],
          ['uAoTexel', new THREE.Uniform(new THREE.Vector2(1, 1))],
          ['uAoOn', new THREE.Uniform(0)],
          ['uDebug', new THREE.Uniform(0)],
          ['uFade', new THREE.Uniform(new THREE.Vector2(SAO_CONFIG.fadeStartM, SAO_CONFIG.fadeEndM))],
          [
            'uNearFade',
            new THREE.Uniform(
              new THREE.Vector3(SAO_CONFIG.nearStartM, SAO_CONFIG.nearEndM, SAO_CONFIG.nearFloor)
            ),
          ],
          ['uKeep', new THREE.Uniform(new THREE.Vector2(SAO_CONFIG.keepLumStart, SAO_CONFIG.keepLumEnd))],
        ]),
      }
    );
  }
}

export class ScreenAoPass extends Pass {
  constructor(viewCamera, reversedDepth = false) {
    super('ScreenAoPass');
    this.viewCamera = viewCamera;
    this.reversedDepth = Boolean(reversedDepth);
    this.needsSwap = false;
    this.needsDepthTexture = true;
    this.enabled = false;

    this.occlusion = [
      createOcclusionMaterial(SAO_CONFIG.samplesHigh),
      createOcclusionMaterial(SAO_CONFIG.samplesMedium),
    ];
    this.blur = createBlurMaterial();

    const makeTarget = () =>
      new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        generateMipmaps: false,
      });

    this.targets = [makeTarget(), makeTarget()];
    this.composites = [];
    this.samplesIndex = 0;
    this.on = false;
    this.debug = false;
    this.fullSize = new THREE.Vector2(1, 1);
    this.fullscreenMaterial = this.occlusion[0];
  }

  createComposite() {
    const fx = new AoCompositeEffect();
    fx.uniforms.get('uReversed').value = this.reversedDepth ? 1 : 0;
    fx.uniforms.get('tAo').value = this.targets[0].texture;
    this.composites.push(fx);
    this._syncComposite(fx);
    return fx;
  }

  setViewCamera(camera) {
    this.viewCamera = camera;
  }

  setMode(on, highSamples = true, debug = false) {
    const nextOn = Boolean(on);
    const nextHigh = highSamples ? 0 : 1;
    const nextDebug = Boolean(debug);
    this.on = nextOn;
    this.enabled = nextOn;
    this.samplesIndex = nextHigh;
    this.debug = nextDebug;
    for (const fx of this.composites) {
      this._syncComposite(fx);
    }
  }

  setQualityParams({
    intensity = SAO_CONFIG.intensity,
    radius = SAO_CONFIG.radiusM,
    nearFloor = SAO_CONFIG.nearFloor,
    fadeStart = SAO_CONFIG.fadeStartM,
    fadeEnd = SAO_CONFIG.fadeEndM,
  } = {}) {
    for (const occ of this.occlusion) {
      if (occ?.uniforms?.uIntensity) occ.uniforms.uIntensity.value = intensity;
      if (occ?.uniforms?.uRadius) occ.uniforms.uRadius.value = radius;
    }
    for (const fx of this.composites) {
      const nearU = fx.uniforms.get('uNearFade');
      if (nearU?.value) {
        nearU.value.set(SAO_CONFIG.nearStartM, SAO_CONFIG.nearEndM, nearFloor);
      }
      const fadeU = fx.uniforms.get('uFade');
      if (fadeU?.value) {
        fadeU.value.set(fadeStart, fadeEnd);
      }
    }
  }

  _syncComposite(fx) {
    fx.uniforms.get('uAoOn').value = this.on ? 1 : 0;
    fx.uniforms.get('uDebug').value = this.debug ? 1 : 0;
  }

  setDepthTexture() {
    // Reads inputBuffer.depthTexture populated right after RenderPass without allocating an extra copy
  }

  setSize(width, height) {
    this.fullSize.set(Math.max(1, width), Math.max(1, height));
    const w = Math.max(1, Math.ceil(width / 2));
    const h = Math.max(1, Math.ceil(height / 2));
    for (const t of this.targets) {
      t.setSize(w, h);
    }
    for (const fx of this.composites) {
      fx.uniforms.get('uAoTexel').value.set(1 / w, 1 / h);
    }
  }

  render(renderer, inputBuffer) {
    const depth = inputBuffer?.depthTexture;
    const cam = this.viewCamera;
    if (!depth || !cam?.isPerspectiveCamera) return;

    const reversedFlag = renderer?.capabilities?.reversedDepthBuffer ? 1 : 0;
    const occ = this.occlusion[this.samplesIndex] || this.occlusion[0];
    const u = occ.uniforms;
    u.tDepth.value = depth;
    u.uProjInv.value.copy(cam.projectionMatrixInverse);
    u.uReversed.value = reversedFlag;
    u.uFullSize.value.copy(this.fullSize);
    u.uProjScale.value = cam.projectionMatrix.elements[5] * this.fullSize.y * 0.5;
    u.uMaxPx.value = SAO_CONFIG.maxRadiusShare * this.fullSize.y;

    for (const fx of this.composites) {
      fx.uniforms.get('tDepth').value = depth;
      fx.uniforms.get('uReversed').value = reversedFlag;
      fx.uniforms.get('uProjInv').value.copy(cam.projectionMatrixInverse);
    }

    const [a, b] = this.targets;
    this.fullscreenMaterial = occ;
    renderer.setRenderTarget(a);
    renderer.render(this.scene, this.camera);

    this.fullscreenMaterial = this.blur;
    const bu = this.blur.uniforms;
    bu.tAo.value = a.texture;
    bu.uStep.value.set(1 / a.width, 0);
    renderer.setRenderTarget(b);
    renderer.render(this.scene, this.camera);

    bu.tAo.value = b.texture;
    bu.uStep.value.set(0, 1 / a.height);
    renderer.setRenderTarget(a);
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    for (const m of this.occlusion) m.dispose();
    this.blur.dispose();
    for (const t of this.targets) t.dispose();
    super.dispose();
  }
}

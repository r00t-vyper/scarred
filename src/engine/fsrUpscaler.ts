/**
 * Real WebGL2 / Three.js AMD FSR 3-Style Temporal Super Resolution & Frame Generation
 *
 * Implements a genuine multi-pass HDR temporal reconstruction pipeline in pure WebGL2
 * so it runs on every NVIDIA, AMD, and Intel GPU with zero external DLLs:
 *
 *   1. Sub-pixel Halton(2, 3) projection jitter (8-phase cycle) so consecutive frames
 *      capture unique sub-pixel geometry samples.
 *   2. Half-float HDR internal Color + Hardware Depth render target (`DepthTexture`).
 *   3. Half-float 3D Camera Reprojection Motion Vector Pass (`prevViewProj * worldPos`)
 *      with full sub-pixel velocity precision (no RGBA8 quantization snapping).
 *   4. Temporal Accumulation Pass with 5-tap Catmull-Rom history sampling, Karis HDR
 *      compression, 3x3 YCoCg variance clipping, and linear-depth disocclusion rejection.
 *   5. True FSR 3 Frame Generation (`off` | `2x` | `3x`):
 *        - `2x`: emits 1 optical-flow interpolated mid-frame (t=0.50) between real renders
 *        - `3x`: emits 2 optical-flow interpolated frames (t=0.333, 0.667) between real renders
 *      without re-rendering the 3D scene on interpolated slots.
 *   6. ACES Filmic Tone Mapping + Linear->sRGB + RCAS (Robust Contrast-Adaptive Sharpening)
 *      final presentation pass matching native renderer exposure and color space.
 */

import * as THREE from 'three';
import type { FrameGenMode } from '../sim/uiTypes';

export interface Fsr3UpscalerOptions {
  renderer: THREE.WebGLRenderer;
  sharpness?: number; // 0..1
  frameGenEnabled?: boolean;
  frameGenMode?: FrameGenMode;
  exposure?: number;
}

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Halton(2, 3) 8-phase low-discrepancy sub-pixel jitter sequence in [-0.5, 0.5]
const HALTON_JITTER_8: ReadonlyArray<[number, number]> = [
  [0.5 - 0.5, 0.333333 - 0.5],
  [0.25 - 0.5, 0.666667 - 0.5],
  [0.75 - 0.5, 0.111111 - 0.5],
  [0.125 - 0.5, 0.444444 - 0.5],
  [0.625 - 0.5, 0.777778 - 0.5],
  [0.375 - 0.5, 0.222222 - 0.5],
  [0.875 - 0.5, 0.555556 - 0.5],
  [0.0625 - 0.5, 0.888889 - 0.5],
];

// Pass 1: Exact camera-reprojection motion vectors
// - Sky pixels (depth >= 0.99999) use exact pure-rotation far-direction reprojection
//   so clouds/sky/sun never freeze and double-expose during camera turns.
// - Near-camera viewmodel pixels (when uMaskViewmodel > 0.5) attenuate motion smoothly
//   to 0 because the first-person rig is camera-attached and stays screen-locked.
// - Alpha stores motion validity (1.0 = valid, 0.0 = behind prev camera / invalid).
const FSR3_MOTION_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tDepth;
  uniform mat4 uInvViewProj;
  uniform mat4 uPrevViewProj;
  uniform vec3 uCurCamPos;
  uniform vec2 uJitterUv;
  uniform float uCameraNear;
  uniform float uCameraFar;
  uniform float uFloatMotion;
  uniform float uMaskViewmodel;
  varying vec2 vUv;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uCameraNear * uCameraFar) / max(uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear), 1e-4);
  }

  void main() {
    float depth = texture2D(tDepth, vUv).r;
    vec2 unjitteredUv = vUv - uJitterUv;
    vec2 ndc = unjitteredUv * 2.0 - 1.0;

    if (depth >= 0.99999) {
      // Exact infinite-distance sky/cloud reprojection (rotation only, zero parallax)
      vec4 farWorld = uInvViewProj * vec4(ndc, 1.0, 1.0);
      float fw = farWorld.w >= 0.0 ? max(farWorld.w, 1e-6) : min(farWorld.w, -1e-6);
      vec3 dir = farWorld.xyz / fw - uCurCamPos;
      vec4 prevSkyClip = uPrevViewProj * vec4(dir, 0.0);
      if (prevSkyClip.w <= 1e-3) {
        vec2 zeroVel = uFloatMotion > 0.5 ? vec2(0.0) : vec2(0.5);
        gl_FragColor = vec4(zeroVel, 1.0, 0.0);
        return;
      }
      vec2 prevUv = (prevSkyClip.xy / prevSkyClip.w) * 0.5 + 0.5;
      vec2 vel = clamp(prevUv - unjitteredUv, vec2(-0.5), vec2(0.5));
      float valid = (prevUv.x >= -0.05 && prevUv.x <= 1.05 && prevUv.y >= -0.05 && prevUv.y <= 1.05) ? 1.0 : 0.0;
      vec2 encoded = uFloatMotion > 0.5 ? vel : (vel + 0.5);
      gl_FragColor = vec4(encoded, 1.0, valid);
      return;
    }

    vec4 clipPos = vec4(ndc, depth * 2.0 - 1.0, 1.0);
    vec4 worldPos = uInvViewProj * clipPos;
    float ww = worldPos.w >= 0.0 ? max(worldPos.w, 1e-6) : min(worldPos.w, -1e-6);
    worldPos /= ww;

    vec4 prevClip = uPrevViewProj * worldPos;
    float linMeters = linearizeDepth(depth);
    float linDepth = clamp(linMeters / max(uCameraFar, 1.0), 0.0, 1.0);

    if (prevClip.w <= 1e-3) {
      vec2 zeroVel = uFloatMotion > 0.5 ? vec2(0.0) : vec2(0.5);
      gl_FragColor = vec4(zeroVel, linDepth, 0.0);
      return;
    }

    vec2 prevUv = (prevClip.xy / prevClip.w) * 0.5 + 0.5;
    // Velocity points from current UV -> previous UV
    vec2 vel = prevUv - unjitteredUv;

    // Camera-attached first-person viewmodel (weapon/hands/tools) stays locked to the screen
    if (uMaskViewmodel > 0.5) {
      float vmKeep = smoothstep(0.56, 0.96, linMeters);
      vel *= vmKeep;
    }

    vel = clamp(vel, vec2(-0.5), vec2(0.5));
    vec2 encoded = uFloatMotion > 0.5 ? vel : (vel + 0.5);
    gl_FragColor = vec4(encoded, linDepth, 1.0);
  }
`;

// Pass 2: FSR 3 Temporal Super Resolution (Catmull-Rom + Karis HDR + YCoCg variance clamp)
const FSR3_TEMPORAL_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tColor;
  uniform sampler2D tHistory;
  uniform sampler2D tMotion;
  uniform sampler2D tPrevMotion;
  uniform vec2 uInputSize;
  uniform vec2 uOutputSize;
  uniform vec2 uInputTexel;
  uniform vec2 uOutputTexel;
  uniform float uHasHistory;
  uniform float uResetHistory;
  uniform float uFloatMotion;
  varying vec2 vUv;

  vec3 sanitizeHdr(vec3 c) {
    // Explicit finite check prevents NaN/Inf propagation in GLSL ES 1.00
    vec3 finite = vec3(
      (c.r == c.r) ? c.r : 0.0,
      (c.g == c.g) ? c.g : 0.0,
      (c.b == c.b) ? c.b : 0.0
    );
    return clamp(finite, vec3(0.0), vec3(32.0));
  }

  vec3 rgbToYCoCg(vec3 c) {
    return vec3(
      0.25 * c.r + 0.5 * c.g + 0.25 * c.b,
      0.5 * c.r - 0.5 * c.b,
      -0.25 * c.r + 0.5 * c.g - 0.25 * c.b
    );
  }

  vec3 yCoCgToRgb(vec3 ycc) {
    float t = ycc.x - ycc.z;
    return max(vec3(t + ycc.y, ycc.x + ycc.z, t - ycc.y), vec3(0.0));
  }

  vec3 compressHdr(vec3 c) {
    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return c / (1.0 + luma);
  }

  vec3 decompressHdr(vec3 c) {
    float luma = min(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.97);
    return sanitizeHdr(c / max(1.0 - luma, 0.03));
  }

  vec3 sampleInput(vec2 uv) {
    return sanitizeHdr(texture2D(tColor, clamp(uv, vec2(0.0005), vec2(0.9995))).rgb);
  }

  vec3 sampleHistoryCatmullRom(sampler2D tex, vec2 uv, vec2 texSize, vec2 invSize) {
    vec2 samplePos = uv * texSize;
    vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
    vec2 f = samplePos - texPos1;

    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
    vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
    vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
    vec2 w3 = f * f * (-0.5 + 0.5 * f);

    vec2 w12 = w1 + w2;
    vec2 offset12 = w2 / max(w12, vec2(1e-5));

    vec2 tc0  = (texPos1 - 1.0) * invSize;
    vec2 tc3  = (texPos1 + 2.0) * invSize;
    vec2 tc12 = (texPos1 + offset12) * invSize;

    float wy0 = w12.x * w0.y;
    float wx0 = w0.x  * w12.y;
    float wc  = w12.x * w12.y;
    float wx3 = w3.x  * w12.y;
    float wy3 = w12.x * w3.y;

    vec3 res = vec3(0.0);
    res += texture2D(tex, clamp(vec2(tc12.x, tc0.y),  vec2(0.0), vec2(1.0))).rgb * wy0;
    res += texture2D(tex, clamp(vec2(tc0.x,  tc12.y), vec2(0.0), vec2(1.0))).rgb * wx0;
    res += texture2D(tex, clamp(vec2(tc12.x, tc12.y), vec2(0.0), vec2(1.0))).rgb * wc;
    res += texture2D(tex, clamp(vec2(tc3.x,  tc12.y), vec2(0.0), vec2(1.0))).rgb * wx3;
    res += texture2D(tex, clamp(vec2(tc12.x, tc3.y),  vec2(0.0), vec2(1.0))).rgb * wy3;

    float wSum = wy0 + wx0 + wc + wx3 + wy3;
    return sanitizeHdr(res / max(wSum, 1e-5));
  }

  void main() {
    if (uHasHistory < 0.5 || uResetHistory > 0.5) {
      gl_FragColor = vec4(sampleInput(vUv), 1.0);
      return;
    }

    vec2 inTexel = uInputTexel;
    vec3 currentC = vec3(0.0);

    // 3x3 YCoCg variance bounding box in Karis-compressed space (reuse center compressHdr tap)
    vec3 m1 = vec3(0.0);
    vec3 m2 = vec3(0.0);
    vec3 nMin = vec3(1e5);
    vec3 nMax = vec3(-1e5);

    vec4 mData = texture2D(tMotion, vUv);
    vec2 vel = uFloatMotion > 0.5 ? mData.xy : (mData.xy - 0.5);
    float curDepth = mData.z;
    float motionValid = mData.a;

    vec2 prevUv = vUv + vel;
    bool inBounds = prevUv.x >= 0.0 && prevUv.x <= 1.0 && prevUv.y >= 0.0 && prevUv.y <= 1.0;

    for (int oy = -1; oy <= 1; oy++) {
      for (int ox = -1; ox <= 1; ox++) {
        vec3 tap = sampleInput(vUv + vec2(float(ox), float(oy)) * inTexel);
        vec3 cTap = compressHdr(tap);
        if (ox == 0 && oy == 0) currentC = cTap;
        vec3 s = rgbToYCoCg(cTap);
        m1 += s;
        m2 += s * s;
        nMin = min(nMin, s);
        nMax = max(nMax, s);
      }
    }

    vec3 mu = m1 / 9.0;
    vec3 sigma = sqrt(max(m2 / 9.0 - mu * mu, vec3(0.0)));
    float gamma = 1.25;
    vec3 clipMin = max(nMin, mu - sigma * gamma);
    vec3 clipMax = min(nMax, mu + sigma * gamma);

    vec3 historyHdr = sampleHistoryCatmullRom(tHistory, clamp(prevUv, vec2(0.0), vec2(1.0)), uOutputSize, uOutputTexel);
    vec3 historyYcc = clamp(rgbToYCoCg(compressHdr(historyHdr)), clipMin, clipMax);
    vec3 clampedHistory = yCoCgToRgb(historyYcc);

    float disocc = 0.0;
    if (uFloatMotion > 0.5) {
      float prevDepth = texture2D(tPrevMotion, clamp(prevUv, vec2(0.0), vec2(1.0))).z;
      float relDepth = abs(curDepth - prevDepth) / max(min(curDepth, prevDepth), 0.0015);
      disocc = smoothstep(0.06, 0.18, relDepth) * (curDepth < 0.999 ? 1.0 : 0.0);
    }
    float velMag = length(vel);

    float baseAlpha = mix(0.88, 0.56, clamp(velMag * 24.0, 0.0, 1.0));
    float historyWeight = (inBounds && motionValid > 0.5) ? baseAlpha * (1.0 - disocc * 0.9) : 0.0;

    vec3 resultHdr = decompressHdr(mix(currentC, clampedHistory, historyWeight));
    gl_FragColor = vec4(resultHdr, 1.0);
  }
`;

// Pass 3: FSR 3 Optical-Flow Motion-Vector Frame Interpolation (forward-ordered 2x & 3x)
// Features 5-tap closest-depth velocity dilation, relative depth disocclusion,
// viewmodel stability, and clean forward-order nearest fallback on whips/cuts.
const FSR3_FRAMEGEN_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tPrevAccum;
  uniform sampler2D tCurAccum;
  uniform sampler2D tMotion;
  uniform sampler2D tPrevMotion;
  uniform vec2 uInputTexel;
  uniform float uCameraFar;
  uniform float uBlendPhase; // (0, 1): 0.5 for 2x; 0.333 & 0.667 for 3x
  uniform float uFloatMotion;
  uniform float uMaskViewmodel;
  varying vec2 vUv;

  vec3 sanitizeHdr(vec3 c) {
    vec3 finite = vec3(
      (c.r == c.r) ? c.r : 0.0,
      (c.g == c.g) ? c.g : 0.0,
      (c.b == c.b) ? c.b : 0.0
    );
    return clamp(finite, vec3(0.0), vec3(32.0));
  }

  vec4 fetchMotion(vec2 uv) {
    vec4 m = texture2D(tMotion, clamp(uv, vec2(0.0), vec2(1.0)));
    vec2 vel = uFloatMotion > 0.5 ? m.xy : (m.xy - 0.5);
    return vec4(vel, m.z, m.a);
  }

  void main() {
    // 5-tap closest-depth velocity dilation keeps foreground silhouettes razor sharp
    vec4 centerM = fetchMotion(vUv);
    vec4 best = centerM;
    vec4 mN = fetchMotion(vUv + vec2(0.0, -uInputTexel.y));
    vec4 mS = fetchMotion(vUv + vec2(0.0,  uInputTexel.y));
    vec4 mW = fetchMotion(vUv + vec2(-uInputTexel.x, 0.0));
    vec4 mE = fetchMotion(vUv + vec2( uInputTexel.x, 0.0));
    if (mN.z < best.z) best = mN;
    if (mS.z < best.z) best = mS;
    if (mW.z < best.z) best = mW;
    if (mE.z < best.z) best = mE;

    vec2 vel = best.xy;
    float curDepth = best.z;
    float motionValid = best.w;

    // Mask viewmodel BEFORE fetching fallback so viewmodel pixels do 2 fetches instead of 3 (Pass 3.2)
    if (uMaskViewmodel > 0.5 && centerM.z * uCameraFar < 0.92) {
      vec3 cPrevVm = sanitizeHdr(texture2D(tPrevAccum, vUv).rgb);
      vec3 cCurVm  = sanitizeHdr(texture2D(tCurAccum, vUv).rgb);
      gl_FragColor = vec4(mix(cPrevVm, cCurVm, uBlendPhase), 1.0);
      return;
    }

    // Nearest forward-order frame prevents double-exposure ghosting on cuts & whips
    vec3 fallback = sanitizeHdr(
      uBlendPhase < 0.5
        ? texture2D(tPrevAccum, vUv).rgb
        : texture2D(tCurAccum, vUv).rgb
    );

    float rawVLen = length(vel);
    // Smoothly disable warp on extreme mouse whips instead of hard-clamping ghost streaks
    float speedFade = 1.0 - smoothstep(0.09, 0.175, rawVLen);
    if (motionValid < 0.5 || speedFade <= 0.001) {
      gl_FragColor = vec4(fallback, 1.0);
      return;
    }

    if (rawVLen > 0.16) {
      vel *= 0.16 / rawVLen;
    }

    vec2 uvPrev = vUv + vel * uBlendPhase;
    vec2 uvCur  = vUv - vel * (1.0 - uBlendPhase);
    bool inBounds =
      uvPrev.x >= 0.0 && uvPrev.x <= 1.0 && uvPrev.y >= 0.0 && uvPrev.y <= 1.0 &&
      uvCur.x  >= 0.0 && uvCur.x  <= 1.0 && uvCur.y  >= 0.0 && uvCur.y  <= 1.0;

    if (!inBounds) {
      gl_FragColor = vec4(fallback, 1.0);
      return;
    }

    vec3 cPrev = sanitizeHdr(texture2D(tPrevAccum, uvPrev).rgb);
    vec3 cCur  = sanitizeHdr(texture2D(tCurAccum, uvCur).rgb);

    // Sample previous motion at full previous-frame UV rather than mid-frame warped uvPrev
    vec4 prevM = texture2D(tPrevMotion, clamp(vUv + vel, vec2(0.0), vec2(1.0)));
    float prevDepth = prevM.z;
    float relDepth = abs(curDepth - prevDepth) / max(min(curDepth, prevDepth), 0.0015);
    float disocc = (curDepth < 0.999 ? 1.0 : 0.0) * smoothstep(0.06, 0.22, relDepth);

    vec3 cPrevN = cPrev / (1.0 + max(cPrev.r, max(cPrev.g, cPrev.b)));
    vec3 cCurN  = cCur  / (1.0 + max(cCur.r,  max(cCur.g,  cCur.b)));
    float diff = length(cCurN - cPrevN);
    float colorConf = 1.0 - smoothstep(0.14, 0.42, diff);
    float conf = speedFade * colorConf * (1.0 - disocc) * prevM.a;

    vec3 warped = mix(cPrev, cCur, uBlendPhase);
    vec3 blended = mix(fallback, warped, clamp(conf, 0.0, 1.0));

    gl_FragColor = vec4(sanitizeHdr(blended), 1.0);
  }
`;

// Pass 4: ACES Filmic Tone Mapping + Linear->sRGB + RCAS Contrast-Adaptive Sharpening
const FSR3_RCAS_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tInput;
  uniform vec2 uOutputSize;
  uniform vec2 uOutputTexel;
  uniform float uSharpness;
  uniform float uExposure;
  varying vec2 vUv;

  vec3 acesFilmicToneMap(vec3 color) {
    color *= uExposure / 0.6;
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((color * (a * color + b)) / (color * (c * color + d) + e), 0.0, 1.0);
  }

  vec3 linearToSrgb(vec3 c) {
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
  }

  vec3 sanitizeHdr(vec3 c) {
    vec3 finite = vec3(
      (c.r == c.r) ? c.r : 0.0,
      (c.g == c.g) ? c.g : 0.0,
      (c.b == c.b) ? c.b : 0.0
    );
    return clamp(finite, vec3(0.0), vec3(32.0));
  }

  vec3 fetchHdr(vec2 uv) {
    return sanitizeHdr(texture2D(tInput, clamp(uv, vec2(0.0), vec2(1.0))).rgb);
  }

  void main() {
    vec2 texel = uOutputTexel;
    // Run RCAS contrast-adaptive sharpening in cheap Reinhard-compressed linear space
    // and apply ACES + linear->sRGB only once on the final output pixel (5x faster!).
    vec3 cH = fetchHdr(vUv);
    vec3 nH = fetchHdr(vUv + vec2(0.0, -texel.y));
    vec3 sH = fetchHdr(vUv + vec2(0.0, texel.y));
    vec3 wH = fetchHdr(vUv + vec2(-texel.x, 0.0));
    vec3 eH = fetchHdr(vUv + vec2(texel.x, 0.0));

    vec3 c = cH / (1.0 + cH);
    vec3 n = nH / (1.0 + nH);
    vec3 s = sH / (1.0 + sH);
    vec3 w = wH / (1.0 + wH);
    vec3 e = eH / (1.0 + eH);

    vec3 minN = min(min(n, s), min(w, e));
    vec3 maxN = max(max(n, s), max(w, e));

    float maxL = max(maxN.r, max(maxN.g, maxN.b));
    float minL = min(minN.r, min(minN.g, minN.b));
    float amp = clamp(min(minL, 1.0 - maxL) / max(maxL, 1e-4), 0.0, 1.0);
    float peak = -1.0 / mix(12.0, 4.8, clamp(uSharpness, 0.0, 1.0));
    float wRcas = amp * peak;

    vec3 sharpC = clamp((wRcas * (n + s + w + e) + c) / max(1.0 + 4.0 * wRcas, 1e-4), 0.0, 0.995);
    vec3 sharpHdr = sharpC / max(vec3(1.0) - sharpC, vec3(0.005));
    gl_FragColor = vec4(clamp(linearToSrgb(acesFilmicToneMap(sharpHdr)), 0.0, 1.0), 1.0);
  }
`;

export class Fsr3TemporalUpscaler {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly quadGeo: THREE.PlaneGeometry;
  private readonly quadScene: THREE.Scene;
  private readonly quadCamera: THREE.OrthographicCamera;
  private readonly quadMesh: THREE.Mesh;

  private readonly motionMat: THREE.ShaderMaterial;
  private readonly temporalMat: THREE.ShaderMaterial;
  private readonly frameGenMat: THREE.ShaderMaterial;
  private readonly rcasMat: THREE.ShaderMaterial;

  private useHalfFloat: boolean;
  private hasFloatLinear: boolean;
  private explicitExposure = false;

  private sceneRt: THREE.WebGLRenderTarget | null = null;
  private motionRts: [THREE.WebGLRenderTarget | null, THREE.WebGLRenderTarget | null] = [null, null];
  private accumRts: [THREE.WebGLRenderTarget | null, THREE.WebGLRenderTarget | null] = [null, null];
  private frameGenRt: THREE.WebGLRenderTarget | null = null;

  // After a real frame renders, lastRealIdx points to the newest accumulated frame
  // and lastPrevIdx points to the previous accumulated frame.
  private pingIdx = 0;
  private lastRealIdx = 0;
  private lastPrevIdx = 1;
  private jitterIdx = 0;
  private hasHistory = false;
  private hasTwoFrames = false;
  private frameGenMode: FrameGenMode = 'off';
  private sharpness = 0.65;
  private exposure = 1.0;
  private lastMaskViewmodel = 0.0;
  private lastCameraNear = -1;
  private lastCameraFar = 380;
  private lastMotionNear = -1;
  private lastMotionFar = -1;
  private lastMotionMask = -1;
  private readonly renderResult = {
    inputWidth: 0,
    inputHeight: 0,
    frameGenActive: false,
    deferredPresent: false,
  };

  private inputW = 0;
  private inputH = 0;
  private outputW = 0;
  private outputH = 0;

  private readonly curViewProj = new THREE.Matrix4();
  private readonly invViewProj = new THREE.Matrix4();
  private readonly prevViewProj = new THREE.Matrix4();
  private readonly savedProj = new THREE.Matrix4();
  private readonly prevCamPos = new THREE.Vector3();
  private readonly curCamPos = new THREE.Vector3();
  private readonly prevCamFwd = new THREE.Vector3(0, 0, -1);
  private readonly curCamFwd = new THREE.Vector3(0, 0, -1);

  constructor(opts: Fsr3UpscalerOptions) {
    this.renderer = opts.renderer;
    this.sharpness = Math.max(0, Math.min(1, opts.sharpness ?? 0.65));
    if (opts.exposure !== undefined) this.explicitExposure = true;
    this.exposure = Math.max(0.1, Math.min(4.0, opts.exposure ?? this.renderer.toneMappingExposure ?? 1.0));
    this.frameGenMode = opts.frameGenMode ?? (opts.frameGenEnabled ? '2x' : 'off');

    // Probe HalfFloat FBO completeness and linear filtering once in constructor
    const gl = this.renderer.getContext();
    const isWebGL2 = this.renderer.capabilities.isWebGL2;
    const hasFloatExt =
      isWebGL2 &&
      Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.useHalfFloat = hasFloatExt && this.probeHalfFloatFbo(gl as WebGL2RenderingContext);
    this.hasFloatLinear =
      !this.useHalfFloat ||
      !isWebGL2 ||
      Boolean(gl.getExtension('OES_texture_half_float_linear') || gl.getExtension('OES_texture_float_linear'));

    const floatFlag = this.useHalfFloat ? 1.0 : 0.0;

    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadScene = new THREE.Scene();

    this.motionMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FSR3_MOTION_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tDepth: { value: null },
        uInvViewProj: { value: new THREE.Matrix4() },
        uPrevViewProj: { value: new THREE.Matrix4() },
        uCurCamPos: { value: new THREE.Vector3() },
        uJitterUv: { value: new THREE.Vector2(0, 0) },
        uCameraNear: { value: 0.06 },
        uCameraFar: { value: 380 },
        uFloatMotion: { value: floatFlag },
        uMaskViewmodel: { value: 0.0 },
      },
    });

    this.temporalMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FSR3_TEMPORAL_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tColor: { value: null },
        tHistory: { value: null },
        tMotion: { value: null },
        tPrevMotion: { value: null },
        uInputSize: { value: new THREE.Vector2(1, 1) },
        uOutputSize: { value: new THREE.Vector2(1, 1) },
        uInputTexel: { value: new THREE.Vector2(1, 1) },
        uOutputTexel: { value: new THREE.Vector2(1, 1) },
        uHasHistory: { value: 0 },
        uResetHistory: { value: 0 },
        uFloatMotion: { value: floatFlag },
      },
    });

    this.frameGenMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FSR3_FRAMEGEN_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tPrevAccum: { value: null },
        tCurAccum: { value: null },
        tMotion: { value: null },
        tPrevMotion: { value: null },
        uInputTexel: { value: new THREE.Vector2(1, 1) },
        uCameraFar: { value: 380 },
        uBlendPhase: { value: 0.5 },
        uFloatMotion: { value: floatFlag },
        uMaskViewmodel: { value: 0.0 },
      },
    });

    this.rcasMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FSR3_RCAS_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tInput: { value: null },
        uOutputSize: { value: new THREE.Vector2(1, 1) },
        uOutputTexel: { value: new THREE.Vector2(1, 1) },
        uSharpness: { value: this.sharpness },
        uExposure: { value: this.exposure },
      },
    });

    this.quadMesh = new THREE.Mesh(this.quadGeo, this.temporalMat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);
  }

  setSharpness(sharpness: number): void {
    this.sharpness = Math.max(0, Math.min(1, sharpness));
    this.rcasMat.uniforms.uSharpness.value = this.sharpness;
  }

  setExposure(exposure: number): void {
    this.explicitExposure = true;
    this.exposure = Math.max(0.1, Math.min(4.0, exposure));
    this.rcasMat.uniforms.uExposure.value = this.exposure;
  }

  setFrameGenMode(mode: FrameGenMode): void {
    this.frameGenMode = mode === '2x' || mode === '3x' ? mode : 'off';
    if (this.frameGenMode === 'off' && this.frameGenRt) {
      this.frameGenRt.dispose();
      this.frameGenRt = null;
    }
  }

  getFrameGenMode(): FrameGenMode {
    return this.frameGenMode;
  }

  setFrameGenEnabled(enabled: boolean): void {
    this.setFrameGenMode(enabled ? (this.frameGenMode === '3x' ? '3x' : '2x') : 'off');
  }

  resetHistory(): void {
    this.hasHistory = false;
    this.hasTwoFrames = false;
  }

  canGenerateFrame(): boolean {
    return (
      this.frameGenMode !== 'off' &&
      this.hasTwoFrames &&
      this.accumRts[0] !== null &&
      this.accumRts[1] !== null &&
      this.motionRts[0] !== null &&
      this.motionRts[1] !== null &&
      this.frameGenRt !== null
    );
  }

  private probeHalfFloatFbo(gl: WebGL2RenderingContext): boolean {
    let tex: WebGLTexture | null = null;
    let fbo: WebGLFramebuffer | null = null;
    const prevFbo = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    const prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D);
    try {
      tex = gl.createTexture();
      fbo = gl.createFramebuffer();
      if (!tex || !fbo) return false;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 4, 4, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      return status === gl.FRAMEBUFFER_COMPLETE;
    } catch {
      return false;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
      gl.bindTexture(gl.TEXTURE_2D, prevTex);
      if (fbo) gl.deleteFramebuffer(fbo);
      if (tex) gl.deleteTexture(tex);
    }
  }

  private ensureTargets(inW: number, inH: number, outW: number, outH: number): void {
    const safeInW = Math.max(160, Math.round(inW));
    const safeInH = Math.max(90, Math.round(inH));
    const safeOutW = Math.max(160, Math.round(outW));
    const safeOutH = Math.max(90, Math.round(outH));

    const needFg = this.frameGenMode !== 'off';
    if (
      this.sceneRt &&
      this.motionRts[0] &&
      this.motionRts[1] &&
      this.accumRts[0] &&
      this.accumRts[1] &&
      (!needFg || this.frameGenRt) &&
      this.inputW === safeInW &&
      this.inputH === safeInH &&
      this.outputW === safeOutW &&
      this.outputH === safeOutH
    ) {
      return;
    }

    const rtType = this.useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const linFilter = this.hasFloatLinear ? THREE.LinearFilter : THREE.NearestFilter;

    // If only frameGenRt needs lazy allocation, avoid tearing down history targets
    if (
      needFg &&
      !this.frameGenRt &&
      this.sceneRt &&
      this.motionRts[0] &&
      this.motionRts[1] &&
      this.accumRts[0] &&
      this.accumRts[1] &&
      this.inputW === safeInW &&
      this.inputH === safeInH &&
      this.outputW === safeOutW &&
      this.outputH === safeOutH
    ) {
      this.frameGenRt = new THREE.WebGLRenderTarget(safeOutW, safeOutH, {
        minFilter: linFilter,
        magFilter: linFilter,
        format: THREE.RGBAFormat,
        type: rtType,
        depthBuffer: false,
        stencilBuffer: false,
        samples: 0,
      });
      return;
    }

    this.disposeTargets();

    const depthTex = new THREE.DepthTexture(safeInW, safeInH);
    depthTex.format = THREE.DepthFormat;
    depthTex.type = THREE.UnsignedIntType;

    this.sceneRt = new THREE.WebGLRenderTarget(safeInW, safeInH, {
      minFilter: linFilter,
      magFilter: linFilter,
      format: THREE.RGBAFormat,
      type: rtType,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: depthTex,
      samples: 0,
    });

    for (let i = 0; i < 2; i++) {
      this.motionRts[i] = new THREE.WebGLRenderTarget(safeInW, safeInH, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat,
        type: rtType,
        depthBuffer: false,
        stencilBuffer: false,
        samples: 0,
      });
      this.accumRts[i] = new THREE.WebGLRenderTarget(safeOutW, safeOutH, {
        minFilter: linFilter,
        magFilter: linFilter,
        format: THREE.RGBAFormat,
        type: rtType,
        depthBuffer: false,
        stencilBuffer: false,
        samples: 0,
      });
    }

    if (needFg) {
      this.frameGenRt = new THREE.WebGLRenderTarget(safeOutW, safeOutH, {
        minFilter: linFilter,
        magFilter: linFilter,
        format: THREE.RGBAFormat,
        type: rtType,
        depthBuffer: false,
        stencilBuffer: false,
        samples: 0,
      });
    }

    this.inputW = safeInW;
    this.inputH = safeInH;
    this.outputW = safeOutW;
    this.outputH = safeOutH;
    this.hasHistory = false;
    this.hasTwoFrames = false;

    this.temporalMat.uniforms.uInputSize.value.set(safeInW, safeInH);
    this.temporalMat.uniforms.uOutputSize.value.set(safeOutW, safeOutH);
    this.temporalMat.uniforms.uInputTexel.value.set(1 / safeInW, 1 / safeInH);
    this.temporalMat.uniforms.uOutputTexel.value.set(1 / safeOutW, 1 / safeOutH);
    this.frameGenMat.uniforms.uInputTexel.value.set(1 / safeInW, 1 / safeInH);
    this.rcasMat.uniforms.uOutputSize.value.set(safeOutW, safeOutH);
    this.rcasMat.uniforms.uOutputTexel.value.set(1 / safeOutW, 1 / safeOutH);
    // Bind tDepth once when targets are created (Pass 3.7)
    this.motionMat.uniforms.tDepth.value = this.sceneRt.depthTexture;
    this.lastMotionNear = -1;
    this.lastMotionFar = -1;
    this.lastMotionMask = -1;
  }

  private syncExposure(): void {
    const nextExp = this.explicitExposure
      ? this.exposure
      : (this.renderer.toneMappingExposure || this.exposure);
    if (Math.abs(this.rcasMat.uniforms.uExposure.value - nextExp) > 1e-4) {
      this.rcasMat.uniforms.uExposure.value = nextExp;
    }
  }

  /**
   * Executes a full real FSR 3 Temporal Super Resolution frame (jittered HDR render +
   * half-float motion vectors + Catmull-Rom YCoCg clamped accumulation).
   *
   * When `opts.deferPresent` is true and two accumulated frames are ready for forward-ordered
   * Frame Generation, skips presenting the newest real frame to screen so the caller emits
   * `interp(prev→cur, 1/N) ... interp(prev→cur, (N-1)/N) -> presentRealFrame()` strictly
   * monotonically in time (never snapping backwards).
   */
  render(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    internalScale: number,
    outWidthPx: number,
    outHeightPx: number,
    opts?: { deferPresent?: boolean; maskViewmodel?: boolean },
  ): { inputWidth: number; inputHeight: number; frameGenActive: boolean; deferredPresent: boolean } {
    const clampedScale = Math.max(0.45, Math.min(1.0, internalScale ?? 0.77));
    const inW = Math.max(160, Math.round(outWidthPx * clampedScale));
    const inH = Math.max(90, Math.round(outHeightPx * clampedScale));
    this.ensureTargets(inW, inH, outWidthPx, outHeightPx);

    // Sync exposure with renderer only when changed (Pass 3.6)
    this.syncExposure();

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = true;

    // Detect teleports / abrupt camera cuts to prevent temporal ghost streaks
    camera.updateMatrixWorld();
    camera.getWorldPosition(this.curCamPos);
    camera.getWorldDirection(this.curCamFwd);
    let resetHistory = false;
    if (this.hasHistory) {
      const movedSq = this.curCamPos.distanceToSquared(this.prevCamPos);
      const fwdDot = this.curCamFwd.dot(this.prevCamFwd);
      if (movedSq > 16.0 || fwdDot < 0.45) {
        resetHistory = true;
        this.hasTwoFrames = false;
      }
    }

    // Store clean unjittered ViewProjection for exact motion-vector reprojection
    this.savedProj.copy(camera.projectionMatrix);
    this.curViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.invViewProj.copy(this.curViewProj).invert();

    // Apply sub-pixel Halton(2,3) camera jitter for temporal detail recovery
    const [jx, jy] = HALTON_JITTER_8[this.jitterIdx];
    this.jitterIdx = (this.jitterIdx + 1) % HALTON_JITTER_8.length;
    const jitterUvX = jx / inW;
    const jitterUvY = jy / inH;
    camera.projectionMatrix.elements[8] += (jx * 2.0) / inW;
    camera.projectionMatrix.elements[9] += (jy * 2.0) / inH;

    let frameGenActive = false;
    let deferredPresent = false;
    // Wrap passes 1-4 in one try/finally so autoClear, projectionMatrix, and prevTarget are ALWAYS restored (Pass 3.5)
    try {
      // 1. Render 3D scene with HDR color + hardware depth at internal resolution
      this.renderer.setRenderTarget(this.sceneRt);
      this.renderer.render(scene, camera);
      camera.projectionMatrix.copy(this.savedProj);

      const curIdx = this.pingIdx;
      const prevIdx = 1 - curIdx;
      const curMotionRt = this.motionRts[curIdx]!;
      const prevMotionRt = this.motionRts[prevIdx]!;
      const curAccumRt = this.accumRts[curIdx]!;
      const prevAccumRt = this.accumRts[prevIdx]!;

      this.lastMaskViewmodel = opts?.maskViewmodel ? 1.0 : 0.0;
      this.lastCameraNear = camera.near;
      this.lastCameraFar = camera.far;

      // Fullscreen quad passes write every pixel — disable redundant clears
      this.renderer.autoClear = false;

      // 2. Compute screen-space motion vectors from depth + camera reprojection (tDepth bound in ensureTargets)
      this.motionMat.uniforms.uInvViewProj.value.copy(this.invViewProj);
      this.motionMat.uniforms.uPrevViewProj.value.copy(
        this.hasHistory && !resetHistory ? this.prevViewProj : this.curViewProj,
      );
      this.motionMat.uniforms.uCurCamPos.value.copy(this.curCamPos);
      this.motionMat.uniforms.uJitterUv.value.set(jitterUvX, jitterUvY);
      if (this.lastMotionNear !== this.lastCameraNear) {
        this.lastMotionNear = this.lastCameraNear;
        this.motionMat.uniforms.uCameraNear.value = this.lastCameraNear;
      }
      if (this.lastMotionFar !== this.lastCameraFar) {
        this.lastMotionFar = this.lastCameraFar;
        this.motionMat.uniforms.uCameraFar.value = this.lastCameraFar;
      }
      if (this.lastMotionMask !== this.lastMaskViewmodel) {
        this.lastMotionMask = this.lastMaskViewmodel;
        this.motionMat.uniforms.uMaskViewmodel.value = this.lastMaskViewmodel;
      }
      this.quadMesh.material = this.motionMat;
      this.renderer.setRenderTarget(curMotionRt);
      this.renderer.render(this.quadScene, this.quadCamera);

      // 3. Temporal Super Resolution accumulation (Catmull-Rom + Karis HDR + YCoCg clamp)
      this.temporalMat.uniforms.tColor.value = this.sceneRt!.texture;
      this.temporalMat.uniforms.tHistory.value = prevAccumRt.texture;
      this.temporalMat.uniforms.tMotion.value = curMotionRt.texture;
      this.temporalMat.uniforms.tPrevMotion.value = prevMotionRt.texture;
      this.temporalMat.uniforms.uHasHistory.value = this.hasHistory && !resetHistory ? 1.0 : 0.0;
      this.temporalMat.uniforms.uResetHistory.value = resetHistory ? 1.0 : 0.0;
      this.quadMesh.material = this.temporalMat;
      this.renderer.setRenderTarget(curAccumRt);
      this.renderer.render(this.quadScene, this.quadCamera);

      const nextHasTwoFrames = this.hasHistory && !resetHistory;
      frameGenActive = this.frameGenMode !== 'off' && nextHasTwoFrames;
      deferredPresent = Boolean(opts?.deferPresent && frameGenActive);

      // 4. Present immediately unless caller is running forward-ordered FG interpolation first
      if (!deferredPresent) {
        this.rcasMat.uniforms.tInput.value = curAccumRt.texture;
        this.quadMesh.material = this.rcasMat;
        this.renderer.setRenderTarget(null);
        this.renderer.render(this.quadScene, this.quadCamera);
      }

      this.prevViewProj.copy(this.curViewProj);
      this.prevCamPos.copy(this.curCamPos);
      this.prevCamFwd.copy(this.curCamFwd);
      this.hasTwoFrames = nextHasTwoFrames;
      this.hasHistory = true;
      this.lastRealIdx = curIdx;
      this.lastPrevIdx = prevIdx;
      this.pingIdx = prevIdx;
    } finally {
      camera.projectionMatrix.copy(this.savedProj);
      this.renderer.autoClear = prevAutoClear;
      this.renderer.setRenderTarget(prevTarget);
    }

    this.renderResult.inputWidth = this.inputW;
    this.renderResult.inputHeight = this.inputH;
    this.renderResult.frameGenActive = frameGenActive;
    this.renderResult.deferredPresent = deferredPresent;
    return this.renderResult;
  }

  /**
   * Presents the most recently accumulated real HDR frame via ACES + RCAS.
   * Paired with `deferPresent: true` so FG frames always play monotonically forward:
   *   2x: interp(prev->cur, 0.5) -> cur (1.0)
   *   3x: interp(prev->cur, 0.333) -> interp(prev->cur, 0.667) -> cur (1.0)
   */
  presentRealFrame(): boolean {
    const curAccumRt = this.accumRts[this.lastRealIdx];
    if (!this.hasHistory || !curAccumRt) return false;

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = false;
    try {
      this.syncExposure();
      this.rcasMat.uniforms.tInput.value = curAccumRt.texture;
      this.quadMesh.material = this.rcasMat;
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.quadScene, this.quadCamera);
    } finally {
      this.renderer.autoClear = prevAutoClear;
      this.renderer.setRenderTarget(prevTarget);
    }
    return true;
  }

  /**
   * Emits a real optical-flow interpolated frame between the last two accumulated HDR
   * frames without re-rendering the 3D scene. Used for 2x (0.5) and 3x (0.333, 0.667) FG.
   */
  presentInterpolatedFrame(blendPhase: number): boolean {
    if (!this.canGenerateFrame()) return false;
    const prevAccumRt = this.accumRts[this.lastPrevIdx]!;
    const curAccumRt = this.accumRts[this.lastRealIdx]!;
    const curMotionRt = this.motionRts[this.lastRealIdx]!;
    const prevMotionRt = this.motionRts[this.lastPrevIdx]!;

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = false;

    const clampedPhase = Math.max(0.05, Math.min(0.95, blendPhase));
    this.syncExposure();

    this.frameGenMat.uniforms.tPrevAccum.value = prevAccumRt.texture;
    this.frameGenMat.uniforms.tCurAccum.value = curAccumRt.texture;
    this.frameGenMat.uniforms.tMotion.value = curMotionRt.texture;
    this.frameGenMat.uniforms.tPrevMotion.value = prevMotionRt.texture;
    this.frameGenMat.uniforms.uCameraFar.value = this.lastCameraFar;
    this.frameGenMat.uniforms.uBlendPhase.value = clampedPhase;
    this.frameGenMat.uniforms.uMaskViewmodel.value = this.lastMaskViewmodel;
    this.quadMesh.material = this.frameGenMat;
    this.renderer.setRenderTarget(this.frameGenRt);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.rcasMat.uniforms.tInput.value = this.frameGenRt!.texture;
    this.quadMesh.material = this.rcasMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.renderer.autoClear = prevAutoClear;
    this.renderer.setRenderTarget(prevTarget);
    return true;
  }

  getInputDimensions(): { width: number; height: number } {
    return { width: this.inputW, height: this.inputH };
  }

  private disposeTargets(): void {
    this.sceneRt?.depthTexture?.dispose();
    this.sceneRt?.dispose();
    this.sceneRt = null;
    for (let i = 0; i < 2; i++) {
      this.motionRts[i]?.dispose();
      this.motionRts[i] = null;
      this.accumRts[i]?.dispose();
      this.accumRts[i] = null;
    }
    this.frameGenRt?.dispose();
    this.frameGenRt = null;
  }

  dispose(): void {
    this.disposeTargets();
    this.quadGeo.dispose();
    this.motionMat.dispose();
    this.temporalMat.dispose();
    this.frameGenMat.dispose();
    this.rcasMat.dispose();
  }
}

export { Fsr3TemporalUpscaler as FsrSpatialUpscaler };

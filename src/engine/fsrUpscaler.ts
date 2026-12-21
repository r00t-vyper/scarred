/**
 * Real WebGL2 / Three.js AMD FSR 3-Style Temporal Super Resolution & Frame Generation
 *
 * Implements a genuine multi-pass temporal reconstruction pipeline in pure WebGL2
 * so it runs on every NVIDIA, AMD, and Intel GPU with zero external DLLs:
 *
 *   1. Sub-pixel Halton(2, 3) projection jitter (8-phase cycle) so consecutive frames
 *      capture unique sub-pixel geometry samples.
 *   2. Internal-resolution Color + Hardware Depth render target (`DepthTexture`).
 *   3. Exact 3D Camera Reprojection Motion Vector Pass (`prevViewProj * worldPos`)
 *      to compute true per-pixel velocity vectors and depth disocclusion masks.
 *   4. Temporal Accumulation Pass with YCoCg 3×3 neighborhood variance clipping
 *      (eliminates ghosting on moving objects while recovering crisp sub-pixel edges).
 *   5. RCAS (Robust Contrast-Adaptive Sharpening) presentation pass.
 *   6. Optional FSR 3 Frame Generation (`frameGenEnabled`): warps & blends between
 *      previous and current accumulated frames along the computed motion-vector field
 *      to emit a smooth interpolated mid-frame when enabled.
 */

import * as THREE from 'three';

export interface Fsr3UpscalerOptions {
  renderer: THREE.WebGLRenderer;
  sharpness?: number; // 0..1
  frameGenEnabled?: boolean;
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

// Pass 1: Exact camera-reprojection motion vectors (stored as RG = velocity in UV space, B = linear depth)
const FSR3_MOTION_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tDepth;
  uniform mat4 uInvViewProj;
  uniform mat4 uPrevViewProj;
  uniform vec2 uJitterUv;
  uniform float uCameraNear;
  uniform float uCameraFar;
  varying vec2 vUv;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uCameraNear * uCameraFar) / max(uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear), 1e-4);
  }

  void main() {
    float depth = texture2D(tDepth, vUv).r;
    if (depth >= 0.99999) {
      // Sky / far background: zero parallax motion
      gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0);
      return;
    }

    vec2 unjitteredUv = vUv - uJitterUv;
    vec4 clipPos = vec4(unjitteredUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 worldPos = uInvViewProj * clipPos;
    worldPos /= max(worldPos.w, 1e-6);

    vec4 prevClip = uPrevViewProj * worldPos;
    vec2 prevUv = (prevClip.xy / max(prevClip.w, 1e-6)) * 0.5 + 0.5;

    // Velocity points from current UV -> previous UV
    vec2 vel = clamp(prevUv - unjitteredUv, vec2(-0.5), vec2(0.5));
    float linDepth = clamp(linearizeDepth(depth) / max(uCameraFar, 1.0), 0.0, 1.0);

    // Pack velocity into [0, 1] around 0.5 so standard RGBA8 targets work cleanly everywhere
    gl_FragColor = vec4(vel + 0.5, linDepth, 1.0);
  }
`;

// Pass 2: FSR 3 Temporal Super Resolution (YCoCg neighborhood variance clamp + depth disocclusion)
const FSR3_TEMPORAL_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tColor;
  uniform sampler2D tHistory;
  uniform sampler2D tMotion;
  uniform sampler2D tPrevMotion;
  uniform vec2 uInputSize;
  uniform vec2 uOutputSize;
  uniform float uHasHistory;
  uniform float uResetHistory;
  varying vec2 vUv;

  vec3 rgbToYCoCg(vec3 c) {
    return vec3(
      0.25 * c.r + 0.5 * c.g + 0.25 * c.b,
      0.5 * c.r - 0.5 * c.b,
      -0.25 * c.r + 0.5 * c.g - 0.25 * c.b
    );
  }

  vec3 yCoCgToRgb(vec3 ycc) {
    float t = ycc.x - ycc.z;
    return clamp(vec3(t + ycc.y, ycc.x + ycc.z, t - ycc.y), 0.0, 1.0);
  }

  vec3 sampleInput(vec2 uv) {
    return texture2D(tColor, clamp(uv, vec2(0.0005), vec2(0.9995))).rgb;
  }

  void main() {
    vec2 inTexel = 1.0 / max(uInputSize, vec2(1.0));
    vec3 current = sampleInput(vUv);

    if (uHasHistory < 0.5 || uResetHistory > 0.5) {
      gl_FragColor = vec4(current, 1.0);
      return;
    }

    vec3 mData = texture2D(tMotion, vUv).rgb;
    vec2 vel = mData.xy - 0.5;
    float curDepth = mData.z;

    vec2 prevUv = vUv + vel;
    bool inBounds = prevUv.x >= 0.0 && prevUv.x <= 1.0 && prevUv.y >= 0.0 && prevUv.y <= 1.0;

    // 3x3 YCoCg variance bounding box for anti-ghosting clipping
    vec3 m1 = vec3(0.0);
    vec3 m2 = vec3(0.0);
    vec3 nMin = vec3(1e5);
    vec3 nMax = vec3(-1e5);

    for (int oy = -1; oy <= 1; oy++) {
      for (int ox = -1; ox <= 1; ox++) {
        vec3 s = rgbToYCoCg(sampleInput(vUv + vec2(float(ox), float(oy)) * inTexel));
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

    vec3 historyRgb = texture2D(tHistory, clamp(prevUv, vec2(0.0), vec2(1.0))).rgb;
    vec3 historyYcc = clamp(rgbToYCoCg(historyRgb), clipMin, clipMax);
    vec3 clampedHistory = yCoCgToRgb(historyYcc);

    // Depth & motion disocclusion confidence
    float prevDepth = texture2D(tPrevMotion, clamp(prevUv, vec2(0.0), vec2(1.0))).z;
    float depthDiff = abs(curDepth - prevDepth);
    float velMag = length(vel);
    float disocc = smoothstep(0.015, 0.06, depthDiff) * (curDepth < 0.999 ? 1.0 : 0.0);

    // Higher history blend when stationary (sub-pixel detail accumulation), lower when moving fast
    float baseAlpha = mix(0.88, 0.62, clamp(velMag * 24.0, 0.0, 1.0));
    float historyWeight = inBounds ? baseAlpha * (1.0 - disocc * 0.85) : 0.0;

    vec3 result = mix(current, clampedHistory, historyWeight);
    gl_FragColor = vec4(clamp(result, 0.0, 1.0), 1.0);
  }
`;

// Pass 3: FSR 3 Optical-Flow Motion-Vector Frame Interpolation (optional Frame Gen mid-frame)
const FSR3_FRAMEGEN_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tPrevAccum;
  uniform sampler2D tCurAccum;
  uniform sampler2D tMotion;
  uniform float uBlendPhase; // 0.5 for midpoint interpolated frame
  varying vec2 vUv;

  void main() {
    vec3 mData = texture2D(tMotion, vUv).rgb;
    vec2 vel = (mData.xy - 0.5);
    // Clamp extreme camera whips to avoid edge tearing
    float vLen = length(vel);
    if (vLen > 0.08) vel *= 0.08 / vLen;

    vec2 uvPrev = clamp(vUv + vel * uBlendPhase, vec2(0.0), vec2(1.0));
    vec2 uvCur = clamp(vUv - vel * (1.0 - uBlendPhase), vec2(0.0), vec2(1.0));

    vec3 cPrev = texture2D(tPrevAccum, uvPrev).rgb;
    vec3 cCur = texture2D(tCurAccum, uvCur).rgb;

    // Confidence fallback near large brightness deltas (prevents ghosting on thin silhouettes)
    float diff = length(cCur - cPrev);
    float conf = 1.0 - smoothstep(0.18, 0.55, diff);
    vec3 warped = mix(cPrev, cCur, uBlendPhase);
    vec3 blended = mix(cCur, warped, mix(0.35, 1.0, conf));

    gl_FragColor = vec4(clamp(blended, 0.0, 1.0), 1.0);
  }
`;

// Pass 4: RCAS Robust Contrast-Adaptive Sharpening + crisp presentation
const FSR3_RCAS_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tInput;
  uniform vec2 uOutputSize;
  uniform float uSharpness;
  varying vec2 vUv;

  void main() {
    vec2 texel = 1.0 / max(uOutputSize, vec2(1.0));
    vec3 c = texture2D(tInput, vUv).rgb;
    vec3 n = texture2D(tInput, vUv + vec2(0.0, -texel.y)).rgb;
    vec3 s = texture2D(tInput, vUv + vec2(0.0, texel.y)).rgb;
    vec3 w = texture2D(tInput, vUv + vec2(-texel.x, 0.0)).rgb;
    vec3 e = texture2D(tInput, vUv + vec2(texel.x, 0.0)).rgb;

    vec3 minN = min(min(n, s), min(w, e));
    vec3 maxN = max(max(n, s), max(w, e));

    float maxL = max(maxN.r, max(maxN.g, maxN.b));
    float minL = min(minN.r, min(minN.g, minN.b));
    float amp = clamp(min(minL, 1.0 - maxL) / max(maxL, 1e-4), 0.0, 1.0);
    float peak = -1.0 / mix(12.0, 4.8, clamp(uSharpness, 0.0, 1.0));
    float wRcas = amp * peak;

    vec3 outCol = (wRcas * (n + s + w + e) + c) / max(1.0 + 4.0 * wRcas, 1e-4);
    gl_FragColor = vec4(clamp(outCol, 0.0, 1.0), 1.0);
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

  private sceneRt: THREE.WebGLRenderTarget | null = null;
  private motionRts: [THREE.WebGLRenderTarget | null, THREE.WebGLRenderTarget | null] = [null, null];
  private accumRts: [THREE.WebGLRenderTarget | null, THREE.WebGLRenderTarget | null] = [null, null];
  private frameGenRt: THREE.WebGLRenderTarget | null = null;

  private pingIdx = 0;
  private jitterIdx = 0;
  private hasHistory = false;
  private frameGenEnabled = false;
  private sharpness = 0.65;

  private inputW = 0;
  private inputH = 0;
  private outputW = 0;
  private outputH = 0;

  private readonly curViewProj = new THREE.Matrix4();
  private readonly invViewProj = new THREE.Matrix4();
  private readonly prevViewProj = new THREE.Matrix4();
  private readonly savedProj = new THREE.Matrix4();

  constructor(opts: Fsr3UpscalerOptions) {
    this.renderer = opts.renderer;
    this.sharpness = Math.max(0, Math.min(1, opts.sharpness ?? 0.65));
    this.frameGenEnabled = Boolean(opts.frameGenEnabled);

    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadScene = new THREE.Scene();

    this.motionMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FSR3_MOTION_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDepth: { value: null },
        uInvViewProj: { value: new THREE.Matrix4() },
        uPrevViewProj: { value: new THREE.Matrix4() },
        uJitterUv: { value: new THREE.Vector2(0, 0) },
        uCameraNear: { value: 0.1 },
        uCameraFar: { value: 800 },
      },
    });

    this.temporalMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FSR3_TEMPORAL_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: null },
        tHistory: { value: null },
        tMotion: { value: null },
        tPrevMotion: { value: null },
        uInputSize: { value: new THREE.Vector2(1, 1) },
        uOutputSize: { value: new THREE.Vector2(1, 1) },
        uHasHistory: { value: 0 },
        uResetHistory: { value: 0 },
      },
    });

    this.frameGenMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FSR3_FRAMEGEN_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tPrevAccum: { value: null },
        tCurAccum: { value: null },
        tMotion: { value: null },
        uBlendPhase: { value: 0.5 },
      },
    });

    this.rcasMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FSR3_RCAS_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tInput: { value: null },
        uOutputSize: { value: new THREE.Vector2(1, 1) },
        uSharpness: { value: this.sharpness },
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

  setFrameGenEnabled(enabled: boolean): void {
    this.frameGenEnabled = Boolean(enabled);
  }

  resetHistory(): void {
    this.hasHistory = false;
  }

  private ensureTargets(inW: number, inH: number, outW: number, outH: number): void {
    const safeInW = Math.max(160, Math.round(inW));
    const safeInH = Math.max(90, Math.round(inH));
    const safeOutW = Math.max(160, Math.round(outW));
    const safeOutH = Math.max(90, Math.round(outH));

    if (
      this.sceneRt &&
      this.motionRts[0] &&
      this.accumRts[0] &&
      this.inputW === safeInW &&
      this.inputH === safeInH &&
      this.outputW === safeOutW &&
      this.outputH === safeOutH
    ) {
      return;
    }

    this.disposeTargets();

    const depthTex = new THREE.DepthTexture(safeInW, safeInH);
    depthTex.format = THREE.DepthFormat;
    depthTex.type = THREE.UnsignedIntType;

    this.sceneRt = new THREE.WebGLRenderTarget(safeInW, safeInH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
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
        depthBuffer: false,
        stencilBuffer: false,
        samples: 0,
      });
      this.accumRts[i] = new THREE.WebGLRenderTarget(safeOutW, safeOutH, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        stencilBuffer: false,
        samples: 0,
      });
    }

    this.frameGenRt = new THREE.WebGLRenderTarget(safeOutW, safeOutH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
      samples: 0,
    });

    this.inputW = safeInW;
    this.inputH = safeInH;
    this.outputW = safeOutW;
    this.outputH = safeOutH;
    this.hasHistory = false;

    this.temporalMat.uniforms.uInputSize.value.set(safeInW, safeInH);
    this.temporalMat.uniforms.uOutputSize.value.set(safeOutW, safeOutH);
    this.rcasMat.uniforms.uOutputSize.value.set(safeOutW, safeOutH);
  }

  /**
   * Executes full FSR 3 Temporal Super Resolution (jittered render + motion vectors
   * + YCoCg clamped accumulation + optional motion-vector Frame Gen + RCAS sharpen).
   */
  render(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    internalScale: number,
    outWidthPx: number,
    outHeightPx: number,
  ): { inputWidth: number; inputHeight: number; frameGenActive: boolean } {
    const clampedScale = Math.max(0.45, Math.min(1.0, internalScale || 0.77));
    const inW = Math.max(160, Math.round(outWidthPx * clampedScale));
    const inH = Math.max(90, Math.round(outHeightPx * clampedScale));
    this.ensureTargets(inW, inH, outWidthPx, outHeightPx);

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = true;

    // Store clean unjittered ViewProjection for exact motion-vector reprojection
    camera.updateMatrixWorld();
    this.savedProj.copy(camera.projectionMatrix);
    this.curViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.invViewProj.copy(this.curViewProj).invert();

    // Apply sub-pixel Halton(2,3) camera jitter for temporal detail recovery
    const [jx, jy] = HALTON_JITTER_8[this.jitterIdx];
    this.jitterIdx = (this.jitterIdx + 1) % HALTON_JITTER_8.length;
    const jitterUvX = jx / inW;
    const jitterUvY = jy / inH;
    camera.projectionMatrix.elements[8] += jx * 2.0 / inW;
    camera.projectionMatrix.elements[9] += jy * 2.0 / inH;

    // 1. Render 3D scene with color + hardware depth at internal resolution
    this.renderer.setRenderTarget(this.sceneRt);
    this.renderer.render(scene, camera);

    // Restore unjittered projection matrix immediately so raycasts/HUD stay exact
    camera.projectionMatrix.copy(this.savedProj);

    const curIdx = this.pingIdx;
    const prevIdx = 1 - curIdx;
    const curMotionRt = this.motionRts[curIdx]!;
    const prevMotionRt = this.motionRts[prevIdx]!;
    const curAccumRt = this.accumRts[curIdx]!;
    const prevAccumRt = this.accumRts[prevIdx]!;

    // 2. Compute screen-space motion vectors from depth + camera reprojection
    this.motionMat.uniforms.tDepth.value = this.sceneRt!.depthTexture;
    this.motionMat.uniforms.uInvViewProj.value.copy(this.invViewProj);
    this.motionMat.uniforms.uPrevViewProj.value.copy(this.hasHistory ? this.prevViewProj : this.curViewProj);
    this.motionMat.uniforms.uJitterUv.value.set(jitterUvX, jitterUvY);
    this.motionMat.uniforms.uCameraNear.value = camera.near;
    this.motionMat.uniforms.uCameraFar.value = camera.far;
    this.quadMesh.material = this.motionMat;
    this.renderer.setRenderTarget(curMotionRt);
    this.renderer.render(this.quadScene, this.quadCamera);

    // 3. Temporal Super Resolution accumulation with YCoCg variance clamp
    this.temporalMat.uniforms.tColor.value = this.sceneRt!.texture;
    this.temporalMat.uniforms.tHistory.value = prevAccumRt.texture;
    this.temporalMat.uniforms.tMotion.value = curMotionRt.texture;
    this.temporalMat.uniforms.tPrevMotion.value = prevMotionRt.texture;
    this.temporalMat.uniforms.uHasHistory.value = this.hasHistory ? 1.0 : 0.0;
    this.temporalMat.uniforms.uResetHistory.value = 0.0;
    this.quadMesh.material = this.temporalMat;
    this.renderer.setRenderTarget(curAccumRt);
    this.renderer.render(this.quadScene, this.quadCamera);

    // 4. Optional motion-vector Frame Generation intermediate pass
    let presentTex = curAccumRt.texture;
    const frameGenActive = this.frameGenEnabled && this.hasHistory && this.frameGenRt !== null;
    if (frameGenActive) {
      this.frameGenMat.uniforms.tPrevAccum.value = prevAccumRt.texture;
      this.frameGenMat.uniforms.tCurAccum.value = curAccumRt.texture;
      this.frameGenMat.uniforms.tMotion.value = curMotionRt.texture;
      this.frameGenMat.uniforms.uBlendPhase.value = 0.5;
      this.quadMesh.material = this.frameGenMat;
      this.renderer.setRenderTarget(this.frameGenRt);
      this.renderer.render(this.quadScene, this.quadCamera);
      presentTex = this.frameGenRt!.texture;
    }

    // 5. RCAS sharpening presentation pass -> screen
    this.rcasMat.uniforms.tInput.value = presentTex;
    this.quadMesh.material = this.rcasMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.prevViewProj.copy(this.curViewProj);
    this.hasHistory = true;
    this.pingIdx = prevIdx;

    this.renderer.autoClear = prevAutoClear;
    if (prevTarget) this.renderer.setRenderTarget(prevTarget);

    return { inputWidth: this.inputW, inputHeight: this.inputH, frameGenActive };
  }

  /**
   * Presents the raw latest accumulated frame cleanly (used when alternating with FG).
   */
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

// Keep alias so any older import name continues to resolve cleanly
export { Fsr3TemporalUpscaler as FsrSpatialUpscaler };

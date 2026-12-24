/**
 * True Picture-in-Picture (PiP) Scope Renderer
 *
 * Renders a real secondary magnified camera pass into a reusable WebGLRenderTarget
 * and displays it directly on the active optic's rear ocular circular lens mesh
 * using a custom GLSL optical shader featuring:
 *  - Real magnified world view (keeping the outer world & 3D scope body unmagnified!)
 *  - Matte-black optical tube inner vignette & chamfer falloff
 *  - Dynamic eye-box scope shadow shifting with weapon sway & recoil
 *  - Subtle chromatic aberration rim & anti-reflective glass sheen
 *  - Etched/illuminated reticles (Prism, ACOG chevron, Duplex, Mil-Dot, NV, Thermal FLIR)
 *  - Safe WebGL FBO fallback & software-GL resolution scaling
 */

import * as THREE from 'three';
import {
  computeEyeBoxOffset,
  isPipScopeVisual,
  PIP_SCOPE_SPECS,
  PipScopeVisual,
} from '../sim/gunplayMetrics';

const PIP_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vNdc;
  void main() {
    vUv = uv;
    vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vNdc = clipPos.xy / max(0.0001, clipPos.w);
    gl_Position = clipPos;
  }
`;

const PIP_FRAG = /* glsl */ `
  uniform sampler2D tScope;
  uniform float uTime;
  uniform float uAdsAlpha;
  uniform int uReticleCode;
  uniform int uOpticMode;
  uniform float uVignette;
  uniform float uChroma;
  uniform vec2 uEyeBox;
  uniform vec2 uParallax;
  uniform float uShadowRadius;
  uniform float uAmbientLux;
  varying vec2 vUv;
  varying vec2 vNdc;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float segDist(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / max(1e-6, dot(ba, ba)), 0.0, 1.0);
    return length(pa - ba * h);
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);

    // Hard circular glass boundary inside optical housing ring
    if (r > 1.0) {
      discard;
    }

    // Subtle anti-reflective sheen even on dark un-aimed glass
    float sheen = smoothstep(0.24, 0.0, length(p - vec2(-0.34, 0.42))) * 0.08;
    vec3 blackGlass = vec3(0.012, 0.015, 0.020) + vec3(0.28, 0.42, 0.52) * sheen;

    // Early out when un-aimed: smooth pure black glass (zero PiP bleed at hipfire & faster GPU!)
    float adsReveal = smoothstep(0.20, 0.88, uAdsAlpha);
    if (adsReveal <= 0.002) {
      gl_FragColor = vec4(blackGlass, 1.0);
      return;
    }

    // Subtle pincushion barrel distortion typical of precision glass optics
    float distAmt = 0.065 * uVignette;
    vec2 warped = p * (1.0 + distAmt * r * r);
    vec2 sUv = warped * 0.5 + 0.5;

    // Chromatic rim aberration near outer lens edge
    vec3 col;
    if (uChroma > 0.0001) {
      vec2 dir = r > 0.001 ? p / r : vec2(0.0);
      float ca = uChroma * pow(r, 2.2);
      float colR = texture2D(tScope, clamp(sUv + dir * ca, 0.002, 0.998)).r;
      float colG = texture2D(tScope, clamp(sUv, 0.002, 0.998)).g;
      float colB = texture2D(tScope, clamp(sUv - dir * ca, 0.002, 0.998)).b;
      col = vec3(colR, colG, colB);
    } else {
      col = texture2D(tScope, clamp(sUv, 0.002, 0.998)).rgb;
    }

    // Optic optical-mode grading (kept strictly INSIDE the lens so periphery stays crisp & natural!)
    if (uOpticMode == 1) {
      // Real Gen-3 Night Vision phosphor response: crisp green amplification at night,
      // bright overexposed washout in daylight (uAmbientLux -> 1.0) like real NV scopes!
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      float nightGain = mix(2.35, 1.85, clamp(uAmbientLux, 0.0, 1.0));
      float dayBloom = smoothstep(0.32, 0.92, uAmbientLux) * 0.62;
      float boosted = pow(max(0.0, lum * nightGain + 0.06 + dayBloom * 0.45), 0.72);
      vec2 gp = floor(vUv * 96.0) + floor(uTime * 18.0);
      float grain = (hash12(gp) - 0.5) * mix(0.11, 0.035, clamp(uAmbientLux, 0.0, 1.0));
      float scan = 0.95 + 0.05 * sin(vUv.y * 190.0);
      vec3 nvBase = vec3(boosted * 0.20, boosted * 1.12 + grain, boosted * 0.30) * scan;
      // Auto-gating high-lux daylight white-green bloom
      col = mix(nvBase, vec3(0.76, 0.99, 0.80), dayBloom * smoothstep(0.22, 0.95, lum + 0.35));
    } else if (uOpticMode == 2) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      float hot = smoothstep(0.16, 0.90, lum * 1.12);
      vec2 gp = floor(vUv * 84.0) + floor(uTime * 15.0);
      float grain = (hash12(gp) - 0.5) * 0.045;
      vec3 cold = vec3(0.05, 0.07, 0.12);
      vec3 mid = vec3(0.30, 0.34, 0.42);
      vec3 warm = vec3(0.98, 0.95, 0.86);
      col = hot < 0.58 ? mix(cold, mid, hot / 0.58) : mix(mid, warm, (hot - 0.58) / 0.42);
      col += grain;
    } else {
      col = pow(max(vec3(0.0), col), vec3(0.96)) * vec3(0.98, 1.01, 1.03);
    }

    // TRUE COLLIMATED RETICLE: follows the true world aim ray in camera NDC space,
    // matching red dots & holosights while staying clipped cleanly inside the scope glass.
    vec2 rp = (vNdc - uParallax) * vec2(7.6, 4.5);
    float rr = length(rp);

    vec3 retCol = uOpticMode == 1 ? vec3(0.55, 1.0, 0.65)
                : uOpticMode == 2 ? vec3(0.15, 0.15, 0.18)
                : vec3(0.05, 0.05, 0.06);
    vec3 glowCol = uOpticMode == 1 ? vec3(0.75, 1.0, 0.80)
                 : uOpticMode == 2 ? vec3(1.0, 0.35, 0.22)
                 : vec3(1.0, 0.22, 0.16);
    float retMask = 0.0;
    float glowMask = 0.0;

    if (uReticleCode == 0) {
      float ring = abs(rr - 0.22);
      if (ring < 0.014 && rp.y > -0.14) glowMask = max(glowMask, 1.0);
      if (abs(rp.x) < 0.008 && rp.y < -0.12 && rp.y > -0.58) retMask = max(retMask, 0.9);
      if (abs(rp.y) < 0.008 && abs(rp.x) > 0.26 && abs(rp.x) < 0.64) retMask = max(retMask, 0.9);
      if (rr < 0.022) glowMask = max(glowMask, 1.0);
    } else if (uReticleCode == 1) {
      float dL = segDist(rp, vec2(-0.075, -0.07), vec2(0.0, 0.0));
      float dR = segDist(rp, vec2(0.075, -0.07), vec2(0.0, 0.0));
      if (min(dL, dR) < 0.014) glowMask = max(glowMask, 1.0);
      if (abs(rp.x) < 0.0065 && rp.y < -0.08 && rp.y > -0.78) retMask = max(retMask, 1.0);
      for (int i = 1; i <= 4; i++) {
        float y = -0.14 - float(i) * 0.12;
        float w = 0.055 - float(i) * 0.006;
        if (abs(rp.y - y) < 0.0065 && abs(rp.x) < w) retMask = max(retMask, 0.95);
      }
      if (abs(rp.y) < 0.0065 && abs(rp.x) > 0.18 && abs(rp.x) < 0.88) retMask = max(retMask, 0.92);
    } else if (uReticleCode == 2) {
      bool hLine = abs(rp.y) < (abs(rp.x) > 0.34 ? 0.016 : 0.006) && abs(rp.x) < 0.95;
      bool vLine = abs(rp.x) < (abs(rp.y) > 0.34 ? 0.016 : 0.006) && abs(rp.y) < 0.95;
      if (hLine || vLine) retMask = max(retMask, 0.95);
      if (rr < 0.016) glowMask = max(glowMask, 1.0);
    } else if (uReticleCode == 3) {
      bool hLine = abs(rp.y) < (abs(rp.x) > 0.62 ? 0.016 : 0.0055) && abs(rp.x) < 0.98;
      bool vLine = abs(rp.x) < (abs(rp.y) > 0.62 ? 0.016 : 0.0055) && abs(rp.y) < 0.98;
      if (hLine || vLine) retMask = max(retMask, 0.95);
      for (int i = -4; i <= 4; i++) {
        if (i == 0) continue;
        float pos = float(i) * 0.14;
        if (length(rp - vec2(pos, 0.0)) < 0.013) retMask = max(retMask, 0.95);
        if (length(rp - vec2(0.0, pos)) < 0.013) retMask = max(retMask, 0.95);
      }
      if (rr < 0.014) glowMask = max(glowMask, 1.0);
    } else if (uReticleCode == 4) {
      if (abs(rp.y) < 0.007 && abs(rp.x) > 0.08 && abs(rp.x) < 0.72) glowMask = max(glowMask, 0.85);
      if (abs(rp.x) < 0.007 && abs(rp.y) > 0.08 && abs(rp.y) < 0.72) glowMask = max(glowMask, 0.85);
      if (rr < 0.018) glowMask = max(glowMask, 1.0);
      float box = max(abs(rp.x), abs(rp.y));
      if (abs(box - 0.56) < 0.009 && min(abs(rp.x), abs(rp.y)) > 0.42) glowMask = max(glowMask, 0.7);
    } else {
      if (abs(rp.y) < 0.009 && abs(rp.x) > 0.11 && abs(rp.x) < 0.76) retMask = max(retMask, 0.92);
      if (abs(rp.x) < 0.009 && abs(rp.y) > 0.11 && abs(rp.y) < 0.76) retMask = max(retMask, 0.92);
      float diam = abs(rp.x) + abs(rp.y);
      if (abs(diam - 0.11) < 0.012) glowMask = max(glowMask, 0.95);
      if (rr < 0.016) glowMask = max(glowMask, 1.0);
    }

    // Smooth circular mask inside bezel so reticle never clips awkwardly
    float retClip = 1.0 - smoothstep(0.86, 0.97, r);
    col = mix(col, retCol, retMask * retClip * 0.94);
    col = mix(col, glowCol, glowMask * retClip * 0.96);

    col += vec3(0.75, 0.92, 1.0) * sheen * 0.85;

    // Realistic matte-black optical tube vignette + dynamic eye-box shadow crescent
    float tubeVig = smoothstep(0.64, 0.99, r);
    float eyeDist = length(p - uEyeBox);
    float eyeBox = smoothstep(uShadowRadius - 0.15, uShadowRadius + 0.06, eyeDist);
    float darkFactor = max(tubeVig * 0.92, eyeBox * 0.96);
    vec3 lensOut = mix(col, vec3(0.012, 0.014, 0.018), darkFactor);

    // Smooth transition: pure black glass -> live magnified PiP view when zooming in!
    vec3 finalCol = mix(blackGlass, lensOut, adsReveal);
    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

export interface PipScopeRenderParams {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  mainCamera: THREE.PerspectiveCamera;
  viewmodelRoot: THREE.Object3D;
  scopeVisual: string;
  adsAlpha: number;
  swayYawRad: number;
  swayPitchRad: number;
  swayX: number;
  swayY: number;
  recoilPitch: number;
  recoilRoll: number;
  timeSec: number;
  /** Scene daylight level 0 (night) .. 1 (bright noon) for realistic NV tube exposure. */
  ambientLux?: number;
  /** Objects to hide during inner lens pass (e.g. local player rig). */
  hideObjects?: THREE.Object3D[];
  /** Optional hook run strictly around the offscreen magnified scope pass (e.g. thermal emissive swap). */
  onBeforeRender?: () => void;
  onAfterRender?: () => void;
}

export class PipScopeRenderer {
  private rt: THREE.WebGLRenderTarget | null = null;
  private readonly rtSize: number;
  private readonly pipCam = new THREE.PerspectiveCamera(16, 1.0, 0.45, 650);
  readonly lensMat: THREE.ShaderMaterial;
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly swayQuat = new THREE.Quaternion();
  private readonly prevHideStates: boolean[] = [];
  private activeVisual: PipScopeVisual | null = null;
  private supported = true;
  private lastPipFov = -1;
  private lastPipFar = -1;
  private readonly lastPipQuat = new THREE.Quaternion();
  private hasLastPipQuat = false;
  private pipFrameToggle = false;

  constructor(sizePx = 512) {
    this.rtSize = Math.max(128, Math.min(1024, Math.round(sizePx)));
    this.lensMat = new THREE.ShaderMaterial({
      uniforms: {
        tScope: { value: null },
        uTime: { value: 0 },
        uAdsAlpha: { value: 0 },
        uReticleCode: { value: 1 },
        uOpticMode: { value: 0 },
        uVignette: { value: 0.9 },
        uChroma: { value: 0.007 },
        uEyeBox: { value: new THREE.Vector2(0, 0) },
        uParallax: { value: new THREE.Vector2(0, 0) },
        uShadowRadius: { value: 0.92 },
        uAmbientLux: { value: 0.5 },
      },
      vertexShader: PIP_VERT,
      fragmentShader: PIP_FRAG,
      transparent: false,
      depthWrite: true,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      toneMapped: false,
    });
  }

  private ensureRenderTarget(): THREE.WebGLRenderTarget {
    if (!this.rt) {
      this.rt = new THREE.WebGLRenderTarget(this.rtSize, this.rtSize, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
        stencilBuffer: false,
      });
      this.rt.texture.colorSpace = THREE.SRGBColorSpace;
      this.lensMat.uniforms.tScope.value = this.rt.texture;
    }
    return this.rt;
  }

  getActiveVisual(): PipScopeVisual | null {
    return this.activeVisual;
  }

  getOuterAdsFovDeg(visual: string | undefined | null): number | null {
    if (!isPipScopeVisual(visual)) return null;
    return PIP_SCOPE_SPECS[visual].outerAdsFovDeg;
  }

  /**
   * Renders the magnified scene into the scope's WebGLRenderTarget if a magnified
   * optic is currently active & aimed near eye. Returns true if PiP is actively displayed.
   */
  render(params: PipScopeRenderParams): boolean {
    if (!this.supported || !isPipScopeVisual(params.scopeVisual) || params.adsAlpha < 0.16) {
      this.activeVisual = null;
      this.lensMat.uniforms.uAdsAlpha.value = 0;
      return false;
    }

    const spec = PIP_SCOPE_SPECS[params.scopeVisual];
    this.activeVisual = params.scopeVisual;

    // Update lens shader optical parameters
    const eyeBox = computeEyeBoxOffset(
      params.swayX,
      params.swayY,
      params.recoilPitch,
      params.recoilRoll,
      spec.eyeBoxSensitivity,
    );
    const u = this.lensMat.uniforms;
    u.uTime.value = params.timeSec;
    u.uAdsAlpha.value = params.adsAlpha;
    u.uReticleCode.value = spec.reticleCode;
    u.uOpticMode.value = spec.opticMode;
    u.uVignette.value = spec.vignetteStrength;
    u.uChroma.value = spec.chromaticRim;
    (u.uEyeBox.value as THREE.Vector2).set(eyeBox.x, eyeBox.y);
    // Reticle stays locked to the true optical axis matching mainCamera's unified shoulder sway
    (u.uParallax.value as THREE.Vector2).set(params.swayYawRad * -0.35, params.swayPitchRad * 0.35);
    u.uShadowRadius.value = eyeBox.shadowRadius;
    u.uAmbientLux.value = typeof params.ambientLux === 'number' ? Math.max(0, Math.min(1, params.ambientLux)) : 0.5;

    // Sync PiP camera with player eye + true zoom FOV + any residual non-camera sway offset
    const targetFar = Math.max(300, params.mainCamera.far);
    if (this.lastPipFov !== spec.pipFovDeg || this.lastPipFar !== targetFar || Math.abs(this.pipCam.aspect - 1.0) > 0.001) {
      this.lastPipFov = spec.pipFovDeg;
      this.lastPipFar = targetFar;
      this.pipCam.fov = spec.pipFovDeg;
      this.pipCam.aspect = 1.0;
      this.pipCam.near = 0.45;
      this.pipCam.far = targetFar;
      this.pipCam.updateProjectionMatrix();
    }

    params.mainCamera.getWorldPosition(this.pipCam.position);
    params.mainCamera.getWorldQuaternion(this.tmpQuat);
    if (params.swayPitchRad !== 0 || params.swayYawRad !== 0) {
      this.euler.set(params.swayPitchRad, params.swayYawRad, 0, 'YXZ');
      this.swayQuat.setFromEuler(this.euler);
      this.pipCam.quaternion.copy(this.tmpQuat).multiply(this.swayQuat);
    } else {
      this.pipCam.quaternion.copy(this.tmpQuat);
    }

    // Temporarily hide viewmodel & specified local body meshes so lens never sees inside its own housing
    const prevVmVis = params.viewmodelRoot.visible;
    const hideList = params.hideObjects ?? [];
    const hideLen = hideList.length;
    this.prevHideStates.length = hideLen;
    for (let i = 0; i < hideLen; i++) {
      this.prevHideStates[i] = hideList[i].visible;
      hideList[i].visible = false;
    }
    params.viewmodelRoot.visible = false;

    const prevTarget = params.renderer.getRenderTarget();
    const prevShadowAuto = params.renderer.shadowMap.autoUpdate;
    const prevMatrixAuto = params.scene.matrixWorldAutoUpdate;
    const qDot = this.hasLastPipQuat ? Math.abs(this.lastPipQuat.dot(this.pipCam.quaternion)) : 1;
    this.pipFrameToggle = !this.pipFrameToggle;
    const skipFastTurn = this.hasLastPipQuat && qDot < 0.9992 && this.pipFrameToggle && this.rt !== null;
    this.lastPipQuat.copy(this.pipCam.quaternion);
    this.hasLastPipQuat = true;
    let calledBefore = false;
    try {
      if (!skipFastTurn) {
        this.pipCam.updateMatrixWorld(true);
        params.renderer.shadowMap.autoUpdate = false;
        // Scene world matrices were already computed for the main pass this exact frame — skip duplicate traversal!
        params.scene.matrixWorldAutoUpdate = false;
        if (params.onBeforeRender) {
          calledBefore = true;
          params.onBeforeRender();
        }
        params.renderer.setRenderTarget(this.ensureRenderTarget());
        params.renderer.render(params.scene, this.pipCam);
      }
    } catch {
      this.supported = false;
      this.activeVisual = null;
    } finally {
      if (calledBefore && params.onAfterRender) {
        params.onAfterRender();
      }
      params.scene.matrixWorldAutoUpdate = prevMatrixAuto;
      params.renderer.setRenderTarget(prevTarget);
      params.renderer.shadowMap.autoUpdate = prevShadowAuto;
      params.viewmodelRoot.visible = prevVmVis;
      for (let i = 0; i < hideLen; i++) hideList[i].visible = this.prevHideStates[i];
    }

    return this.supported;
  }

  private binoQuadScene: THREE.Scene | null = null;
  private binoQuadCam: THREE.OrthographicCamera | null = null;
  private binoQuadMat: THREE.ShaderMaterial | null = null;
  private binoQuadGeo: THREE.PlaneGeometry | null = null;

  private ensureBinocularQuad(): {
    scene: THREE.Scene;
    cam: THREE.OrthographicCamera;
    mat: THREE.ShaderMaterial;
  } {
    if (!this.binoQuadScene || !this.binoQuadCam || !this.binoQuadMat) {
      this.binoQuadScene = new THREE.Scene();
      this.binoQuadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.binoQuadGeo = new THREE.PlaneGeometry(2, 2);
      this.binoQuadMat = new THREE.ShaderMaterial({
        uniforms: {
          tBino: { value: null },
          uAspect: { value: 16 / 9 },
          uTime: { value: 0 },
          uChroma: { value: 0.0045 },
          uSway: { value: new THREE.Vector2(0, 0) },
          uZoom: { value: 4 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D tBino;
          uniform float uAspect;
          uniform float uTime;
          uniform float uChroma;
          uniform vec2 uSway;
          uniform float uZoom;
          varying vec2 vUv;

          void main() {
            // Aspect-corrected coordinates centered at (0,0)
            vec2 p = vec2((vUv.x - 0.5) * uAspect, vUv.y - 0.5) - uSway * 0.015;
            // Dual overlapping binocular ocular tubes (real figure-8 FOV!)
            float sep = 0.215;
            float tubeR = 0.365;
            float dL = length(p - vec2(-sep, 0.0));
            float dR = length(p - vec2( sep, 0.0));
            float dMin = min(dL, dR);

            // Soft black matte rubber housing bezel around the dual lenses
            float bezelWidth = 0.038;
            if (dMin > tubeR + bezelWidth) {
              // Darkened unmagnified outer world for genuine Picture-in-Picture context!
              float outerFade = smoothstep(tubeR + bezelWidth, tubeR + 0.34, dMin);
              gl_FragColor = vec4(0.02, 0.022, 0.024, mix(0.92, 0.72, outerFade));
              return;
            }
            if (dMin > tubeR) {
              float bevel = smoothstep(tubeR, tubeR + bezelWidth, dMin);
              vec3 rub = mix(vec3(0.055, 0.06, 0.065), vec3(0.012, 0.013, 0.015), bevel);
              gl_FragColor = vec4(rub, 1.0);
              return;
            }

            // Inside magnified lenses: subtle pincushion distortion + chromatic edge rim
            float normR = clamp(dMin / tubeR, 0.0, 1.0);
            float warp = 1.0 + 0.055 * normR * normR;
            vec2 sp = p * warp;
            // Map aspect-corrected dual-tube space cleanly to square RT texture covering the pair
            float spanX = (sep + tubeR) * 2.02;
            float spanY = tubeR * 2.02;
            vec2 sUv = vec2(sp.x / spanX + 0.5, sp.y / spanY + 0.5);

            vec2 caDir = dMin > 0.001 ? normalize(p) : vec2(0.0);
            float ca = uChroma * (0.6 + 0.1 * uZoom) * pow(normR, 2.2);
            float colR = texture2D(tBino, clamp(sUv + caDir * ca, 0.002, 0.998)).r;
            float colG = texture2D(tBino, clamp(sUv, 0.002, 0.998)).g;
            float colB = texture2D(tBino, clamp(sUv - caDir * ca, 0.002, 0.998)).b;
            vec3 col = vec3(colR, colG, colB);

            // Subtle optical anti-reflective green-cyan multi-coat tint + crisp contrast
            col = pow(max(vec3(0.0), col), vec3(0.95)) * vec3(0.985, 1.015, 1.01);
            float sheenL = smoothstep(0.22, 0.0, length(p - vec2(-sep - 0.12, 0.16))) * 0.055;
            float sheenR = smoothstep(0.22, 0.0, length(p - vec2( sep - 0.12, 0.16))) * 0.055;
            col += vec3(0.55, 0.85, 0.95) * (sheenL + sheenR);

            // Inner lens barrel shadow vignette for authentic optical tube depth
            float innerVig = smoothstep(0.70, 1.0, normR);
            col = mix(col, vec3(0.014, 0.016, 0.020), innerVig * 0.82);

            gl_FragColor = vec4(col, 1.0);
          }
        `,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      const quad = new THREE.Mesh(this.binoQuadGeo, this.binoQuadMat);
      quad.frustumCulled = false;
      this.binoQuadScene.add(quad);
    }
    return {
      scene: this.binoQuadScene,
      cam: this.binoQuadCam,
      mat: this.binoQuadMat,
    };
  }

  /**
   * Renders true Picture-in-Picture dual-lens magnified binoculars directly on top of
   * the already-rendered unmagnified main frame.
   */
  renderBinocularsComposite(params: {
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    mainCamera: THREE.PerspectiveCamera;
    viewmodelRoot: THREE.Object3D;
    zoomMag: number;
    timeSec: number;
    swayX?: number;
    swayY?: number;
    hideObjects?: THREE.Object3D[];
  }): boolean {
    if (!this.supported) return false;
    const zoom = Math.max(2, Math.min(16, params.zoomMag));
    const verticalFov = Math.max(4.5, Math.min(28, 66 / zoom));
    const binoAspect = 0.58 / 0.365; // matches (sep+tubeR)/tubeR dual-lens aspect
    const targetFar = Math.max(350, params.mainCamera.far);
    if (Math.abs(this.pipCam.fov - verticalFov) > 0.05 || Math.abs(this.pipCam.aspect - binoAspect) > 0.01 || this.lastPipFar !== targetFar) {
      this.lastPipFov = verticalFov;
      this.lastPipFar = targetFar;
      this.pipCam.fov = verticalFov;
      this.pipCam.aspect = binoAspect;
      this.pipCam.near = 0.45;
      this.pipCam.far = targetFar;
      this.pipCam.updateProjectionMatrix();
    }
    params.mainCamera.getWorldPosition(this.pipCam.position);
    params.mainCamera.getWorldQuaternion(this.tmpQuat);
    this.pipCam.quaternion.copy(this.tmpQuat);
    this.pipCam.updateMatrixWorld(true);

    const prevVmVis = params.viewmodelRoot.visible;
    const hideList = params.hideObjects ?? [];
    const hideLen = hideList.length;
    this.prevHideStates.length = hideLen;
    for (let i = 0; i < hideLen; i++) {
      this.prevHideStates[i] = hideList[i].visible;
      hideList[i].visible = false;
    }
    params.viewmodelRoot.visible = false;

    const prevTarget = params.renderer.getRenderTarget();
    const prevAutoClear = params.renderer.autoClear;
    const prevShadowAuto = params.renderer.shadowMap.autoUpdate;
    const prevMatrixAuto = params.scene.matrixWorldAutoUpdate;
    try {
      params.renderer.shadowMap.autoUpdate = false;
      params.scene.matrixWorldAutoUpdate = false;
      const rt = this.ensureRenderTarget();
      params.renderer.setRenderTarget(rt);
      params.renderer.render(params.scene, this.pipCam);

      const { scene: qScene, cam: qCam, mat: qMat } = this.ensureBinocularQuad();
      qMat.uniforms.tBino.value = rt.texture;
      qMat.uniforms.uAspect.value = Math.max(0.5, params.mainCamera.aspect || 16 / 9);
      qMat.uniforms.uTime.value = params.timeSec;
      qMat.uniforms.uZoom.value = zoom;
      (qMat.uniforms.uSway.value as THREE.Vector2).set(params.swayX ?? 0, params.swayY ?? 0);

      params.renderer.setRenderTarget(prevTarget);
      params.renderer.autoClear = false;
      params.renderer.clearDepth();
      params.renderer.render(qScene, qCam);
    } catch {
      this.supported = false;
    } finally {
      params.renderer.autoClear = prevAutoClear;
      params.renderer.shadowMap.autoUpdate = prevShadowAuto;
      params.scene.matrixWorldAutoUpdate = prevMatrixAuto;
      params.renderer.setRenderTarget(prevTarget);
      params.viewmodelRoot.visible = prevVmVis;
      for (let i = 0; i < hideLen; i++) hideList[i].visible = this.prevHideStates[i];
    }
    return this.supported;
  }

  dispose(): void {
    this.rt?.dispose();
    this.rt = null;
    this.lensMat.dispose();
    this.binoQuadGeo?.dispose();
    this.binoQuadGeo = null;
    this.binoQuadMat?.dispose();
    this.binoQuadMat = null;
    this.binoQuadScene = null;
    this.binoQuadCam = null;
  }
}


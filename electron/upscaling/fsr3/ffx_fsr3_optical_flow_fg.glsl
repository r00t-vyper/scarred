// =============================================================================
// SCARRED — AMD FidelityFX Super Resolution 3 (FSR 3) Optical-Flow Frame Gen
// Reference GLSL shader matching src/engine/fsrUpscaler.ts WebGL2 pipeline.
//
// Features:
//   - Strictly monotonic forward-order 2x (0.50 -> 1.00) & 3x (0.33 -> 0.67 -> 1.00)
//   - 5-tap closest-depth velocity dilation (prevents silhouette tearing)
//   - Relative depth disocclusion + motion validity mask
//   - Camera-attached viewmodel stability (prevents gun smearing on mouse turns)
//   - Clean forward-order nearest fallback on whips/cuts (zero double-exposure)
// =============================================================================

precision highp float;

uniform sampler2D tPrevAccum;
uniform sampler2D tCurAccum;
uniform sampler2D tMotion;
uniform sampler2D tPrevMotion;
uniform vec2 uInputTexel;
uniform float uCameraFar;
uniform float uBlendPhase; // (0, 1): 0.5 for 2x FG; 0.333 & 0.667 for 3x FG
uniform float uFloatMotion;
uniform float uMaskViewmodel;

varying vec2 vUv;

vec3 sanitizeHdr(vec3 c) {
  return clamp(max(c, vec3(0.0)), vec3(0.0), vec3(32.0));
}

vec4 fetchMotion(vec2 uv) {
  vec4 m = texture2D(tMotion, clamp(uv, vec2(0.0), vec2(1.0)));
  vec2 vel = uFloatMotion > 0.5 ? m.xy : (m.xy - 0.5);
  return vec4(vel, m.z, m.a);
}

void main() {
  // 5-tap closest-depth velocity dilation keeps foreground silhouettes sharp
  vec4 best = fetchMotion(vUv);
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

  // Nearest forward-order frame prevents double-exposure ghosting on cuts & whips
  vec3 fallback = sanitizeHdr(
    uBlendPhase < 0.5
      ? texture2D(tPrevAccum, vUv).rgb
      : texture2D(tCurAccum, vUv).rgb
  );

  // Keep camera-attached viewmodel crisp without smearing into background terrain
  if (uMaskViewmodel > 0.5 && curDepth * uCameraFar < 0.92) {
    vec3 cPrevVm = sanitizeHdr(texture2D(tPrevAccum, vUv).rgb);
    vec3 cCurVm  = sanitizeHdr(texture2D(tCurAccum, vUv).rgb);
    gl_FragColor = vec4(mix(cPrevVm, cCurVm, uBlendPhase), 1.0);
    return;
  }

  float rawVLen = length(vel);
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

  vec4 prevM = texture2D(tPrevMotion, uvPrev);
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

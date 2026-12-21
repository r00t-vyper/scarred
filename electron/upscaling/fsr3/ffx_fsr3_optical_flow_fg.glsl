// =============================================================================
// SCARRED — AMD FidelityFX Super Resolution 3 (FSR 3) Optical-Flow Frame Gen
// Reference GLSL shader matching src/engine/fsrUpscaler.ts WebGL2 pipeline.
//
// Supports both 2x (uBlendPhase = 0.50) and 3x (uBlendPhase = 0.333, 0.667)
// frame interpolation between consecutive temporally accumulated HDR frames.
// =============================================================================

precision highp float;

uniform sampler2D tPrevAccum;
uniform sampler2D tCurAccum;
uniform sampler2D tMotion;
uniform sampler2D tPrevMotion;
uniform float uBlendPhase; // (0, 1): 0.5 for 2x FG; 0.333 & 0.667 for 3x FG

varying vec2 vUv;

void main() {
  vec3 curMotion = texture2D(tMotion, vUv).rgb;
  vec2 vel = curMotion.xy;
  float curDepth = curMotion.z;

  // Clamp extreme camera whips to avoid tearing along screen borders
  float vLen = length(vel);
  if (vLen > 0.085) {
    vel *= 0.085 / vLen;
  }

  vec2 uvPrev = vUv + vel * uBlendPhase;
  vec2 uvCur  = vUv - vel * (1.0 - uBlendPhase);

  bool prevInBounds = uvPrev.x >= 0.0 && uvPrev.x <= 1.0 && uvPrev.y >= 0.0 && uvPrev.y <= 1.0;
  bool curInBounds  = uvCur.x  >= 0.0 && uvCur.x  <= 1.0 && uvCur.y  >= 0.0 && uvCur.y  <= 1.0;

  vec3 cPrev = texture2D(tPrevAccum, clamp(uvPrev, vec2(0.0), vec2(1.0))).rgb;
  vec3 cCur  = texture2D(tCurAccum,  clamp(uvCur,  vec2(0.0), vec2(1.0))).rgb;

  // Depth disocclusion + luminance delta confidence prevents silhouette ghosting
  float prevDepth = texture2D(tPrevMotion, clamp(uvPrev, vec2(0.0), vec2(1.0))).z;
  float depthDiff = abs(curDepth - prevDepth);
  float disocc = smoothstep(0.015, 0.055, depthDiff);

  vec3 cPrevN = cPrev / (1.0 + max(cPrev.r, max(cPrev.g, cPrev.b)));
  vec3 cCurN  = cCur  / (1.0 + max(cCur.r,  max(cCur.g,  cCur.b)));
  float diff = length(cCurN - cPrevN);
  float colorConf = 1.0 - smoothstep(0.16, 0.48, diff);
  float conf = (prevInBounds && curInBounds) ? colorConf * (1.0 - disocc * 0.85) : 0.0;

  vec3 warped = mix(cPrev, cCur, uBlendPhase);
  vec3 fallback = texture2D(tCurAccum, vUv).rgb;
  vec3 blended = mix(fallback, warped, mix(0.25, 1.0, conf));

  gl_FragColor = vec4(max(blended, vec3(0.0)), 1.0);
}

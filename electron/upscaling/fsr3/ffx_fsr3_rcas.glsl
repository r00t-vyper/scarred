// =============================================================================
// SCARRED — AMD FidelityFX Super Resolution 3 (FSR 3) RCAS Sharpening + Output
// Reference GLSL shader matching src/engine/fsrUpscaler.ts WebGL2 pipeline.
//
// Applies ACES Filmic tone mapping, linear->sRGB encoding, and Robust
// Contrast-Adaptive Sharpening (RCAS) for final screen presentation.
// =============================================================================

precision highp float;

uniform sampler2D tInput;
uniform vec2 uOutputSize;
uniform float uSharpness; // 0..1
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

vec3 fetchDisplay(vec2 uv) {
  vec3 hdr = max(texture2D(tInput, clamp(uv, vec2(0.0), vec2(1.0))).rgb, vec3(0.0));
  return linearToSrgb(acesFilmicToneMap(hdr));
}

void main() {
  vec2 texel = 1.0 / max(uOutputSize, vec2(1.0));
  vec3 c = fetchDisplay(vUv);
  vec3 n = fetchDisplay(vUv + vec2(0.0, -texel.y));
  vec3 s = fetchDisplay(vUv + vec2(0.0,  texel.y));
  vec3 w = fetchDisplay(vUv + vec2(-texel.x, 0.0));
  vec3 e = fetchDisplay(vUv + vec2( texel.x, 0.0));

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

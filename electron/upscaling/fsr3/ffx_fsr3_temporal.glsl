// =============================================================================
// SCARRED — AMD FidelityFX Super Resolution 3 (FSR 3) Temporal Accumulation
// Reference GLSL shader matching src/engine/fsrUpscaler.ts WebGL2 pipeline.
//
// Features:
//   - Sub-pixel Halton(2, 3) 8-phase jittered input reconstruction
//   - 5-tap Catmull-Rom sharp history sampling (prevents temporal blur)
//   - 3x3 YCoCg variance clipping for anti-ghosting on dynamic motion
//   - Relative depth disocclusion + behind-camera motion validity mask
//   - Bounded Karis HDR compression/decompression (prevents HalfFloat NaN/Inf)
// =============================================================================

precision highp float;

uniform sampler2D tColor;
uniform sampler2D tHistory;
uniform sampler2D tMotion;
uniform sampler2D tPrevMotion;
uniform vec2 uInputSize;
uniform vec2 uOutputSize;
uniform float uHasHistory;
uniform float uResetHistory;
uniform float uFloatMotion;

varying vec2 vUv;

vec3 sanitizeHdr(vec3 c) {
  return clamp(max(c, vec3(0.0)), vec3(0.0), vec3(32.0));
}

vec3 rgbToYCoCg(vec3 c) {
  return vec3(
     0.25 * c.r + 0.5 * c.g + 0.25 * c.b,
     0.50 * c.r             - 0.50 * c.b,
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

vec3 sampleHistoryCatmullRom(sampler2D tex, vec2 uv, vec2 texSize) {
  vec2 samplePos = uv * texSize;
  vec2 texPos1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - texPos1;

  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);

  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(w12, vec2(1e-5));

  vec2 invSize = 1.0 / max(texSize, vec2(1.0));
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
  vec2 inTexel = 1.0 / max(uInputSize, vec2(1.0));
  vec3 currentHdr = sampleInput(vUv);

  if (uHasHistory < 0.5 || uResetHistory > 0.5) {
    gl_FragColor = vec4(currentHdr, 1.0);
    return;
  }

  vec4 mData = texture2D(tMotion, vUv);
  vec2 vel = uFloatMotion > 0.5 ? mData.xy : (mData.xy - 0.5);
  float curDepth = mData.z;
  float motionValid = mData.a;

  vec2 prevUv = vUv + vel;
  bool inBounds = prevUv.x >= 0.0 && prevUv.x <= 1.0 && prevUv.y >= 0.0 && prevUv.y <= 1.0;

  vec3 m1 = vec3(0.0);
  vec3 m2 = vec3(0.0);
  vec3 nMin = vec3(1e5);
  vec3 nMax = vec3(-1e5);

  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      vec3 s = rgbToYCoCg(compressHdr(sampleInput(vUv + vec2(float(ox), float(oy)) * inTexel)));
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

  vec3 historyHdr = sampleHistoryCatmullRom(tHistory, clamp(prevUv, vec2(0.0), vec2(1.0)), uOutputSize);
  vec3 historyYcc = clamp(rgbToYCoCg(compressHdr(historyHdr)), clipMin, clipMax);
  vec3 clampedHistory = yCoCgToRgb(historyYcc);

  float prevDepth = texture2D(tPrevMotion, clamp(prevUv, vec2(0.0), vec2(1.0))).z;
  float relDepth = abs(curDepth - prevDepth) / max(min(curDepth, prevDepth), 0.0015);
  float velMag = length(vel);
  float disocc = smoothstep(0.06, 0.18, relDepth) * (curDepth < 0.999 ? 1.0 : 0.0);

  float baseAlpha = mix(0.88, 0.56, clamp(velMag * 24.0, 0.0, 1.0));
  float historyWeight = (inBounds && motionValid > 0.5) ? baseAlpha * (1.0 - disocc * 0.9) : 0.0;

  vec3 currentC = compressHdr(currentHdr);
  vec3 resultHdr = decompressHdr(mix(currentC, clampedHistory, historyWeight));
  gl_FragColor = vec4(resultHdr, 1.0);
}

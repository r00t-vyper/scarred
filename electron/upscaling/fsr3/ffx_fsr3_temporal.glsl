// =============================================================================
// SCARRED — AMD FidelityFX Super Resolution 3 (FSR 3) Temporal Accumulation
// Reference GLSL shader matching src/engine/fsrUpscaler.ts WebGL2 pipeline.
//
// Features:
//   - Sub-pixel Halton(2, 3) 8-phase jittered input reconstruction
//   - 5-tap Catmull-Rom sharp history sampling (prevents temporal blur)
//   - 3x3 YCoCg variance clipping for anti-ghosting on dynamic motion
//   - Linear depth disocclusion rejection
//   - Perceptual luminance weighting for HDR highlight stability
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

varying vec2 vUv;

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

// Karis tone-weight compresses HDR fireflies during temporal blend
vec3 compressHdr(vec3 c) {
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return c / (1.0 + luma);
}

vec3 decompressHdr(vec3 c) {
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return c / max(1.0 - luma, 1e-4);
}

vec3 sampleInput(vec2 uv) {
  return max(texture2D(tColor, clamp(uv, vec2(0.0005), vec2(0.9995))).rgb, vec3(0.0));
}

// 5-tap Catmull-Rom filter (Jimenez / Filmic SMAA / FSR2-style sharp history fetch)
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

  vec3 res = vec3(0.0);
  res += texture2D(tex, clamp(vec2(tc12.x, tc0.y),  vec2(0.0), vec2(1.0))).rgb * (w12.x * w0.y);
  res += texture2D(tex, clamp(vec2(tc0.x,  tc12.y), vec2(0.0), vec2(1.0))).rgb * (w0.x  * w12.y);
  res += texture2D(tex, clamp(vec2(tc12.x, tc12.y), vec2(0.0), vec2(1.0))).rgb * (w12.x * w12.y);
  res += texture2D(tex, clamp(vec2(tc3.x,  tc12.y), vec2(0.0), vec2(1.0))).rgb * (w3.x  * w12.y);
  res += texture2D(tex, clamp(vec2(tc12.x, tc3.y),  vec2(0.0), vec2(1.0))).rgb * (w12.x * w3.y);

  float weightSum = (w12.x * w0.y) + (w0.x * w12.y) + (w12.x * w12.y) + (w3.x * w12.y) + (w12.x * w3.y);
  return max(res / max(weightSum, 1e-5), vec3(0.0));
}

void main() {
  vec2 inTexel = 1.0 / max(uInputSize, vec2(1.0));
  vec3 currentHdr = sampleInput(vUv);

  if (uHasHistory < 0.5 || uResetHistory > 0.5) {
    gl_FragColor = vec4(currentHdr, 1.0);
    return;
  }

  vec3 mData = texture2D(tMotion, vUv).rgb;
  vec2 vel = mData.xy;
  float curDepth = mData.z;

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
  const float gamma = 1.25;
  vec3 clipMin = max(nMin, mu - sigma * gamma);
  vec3 clipMax = min(nMax, mu + sigma * gamma);

  vec3 historyHdr = sampleHistoryCatmullRom(tHistory, clamp(prevUv, vec2(0.0), vec2(1.0)), uOutputSize);
  vec3 historyYcc = clamp(rgbToYCoCg(compressHdr(historyHdr)), clipMin, clipMax);
  vec3 clampedHistory = yCoCgToRgb(historyYcc);

  float prevDepth = texture2D(tPrevMotion, clamp(prevUv, vec2(0.0), vec2(1.0))).z;
  float depthDiff = abs(curDepth - prevDepth);
  float velMag = length(vel);
  float disocc = smoothstep(0.012, 0.045, depthDiff) * (curDepth < 0.999 ? 1.0 : 0.0);

  float baseAlpha = mix(0.89, 0.60, clamp(velMag * 28.0, 0.0, 1.0));
  float historyWeight = inBounds ? baseAlpha * (1.0 - disocc * 0.88) : 0.0;

  vec3 currentC = compressHdr(currentHdr);
  vec3 blended = decompressHdr(mix(currentC, clampedHistory, historyWeight));
  gl_FragColor = vec4(blended, 1.0);
}

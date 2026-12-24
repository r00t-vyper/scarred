/**
 * WebGL2 GLSL ES 3.00 Vertex-Pulling shaders for 2 x Uint32 packed quads.
 *
 * Bit layout matches world-contract.ts & FORMAT.md exactly:
 *   lo: x(5) | y(5)<<5 | z(5)<<10 | wMinus1(5)<<15 | hMinus1(5)<<20 | face(3)<<25 | aoAvg(4)<<28
 *   hi: blockId(10) | sky(4)<<10 | blockLight(4)<<14 | pass(2)<<18 | rotFlip(2)<<20 | emissive(1)<<22 | skirt(1)<<23 | aoCorners(8)<<24
 */

export const PACKED_QUAD_VERT_GLSL = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

layout(location = 0) in uvec2 aQuad; // per-instance packed (lo, hi)

uniform mat4 uViewProj;
uniform vec4 uChunkOriginScale; // xyz = chunk world min corner, w = voxel step (1<<lod)
uniform vec3 uCamPos;
uniform float uTime;
uniform int uDebugMode;
uniform int uChunkLod;
uniform int uChunkHadStructure;
uniform float uChunkUploadAge; // 0 = just uploaded, 1 = settled

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out float vAo;
out float vSkyLight;
out float vBlockLight;
flat out uint vBlockId;
flat out uint vPass;
flat out uint vEmissive;
flat out uint vSkirt;
flat out uint vFace;
flat out int vLod;
flat out int vHadStructure;
out float vUploadAge;

const vec3 FACE_NORMALS[6] = vec3[6](
  vec3( 1.0,  0.0,  0.0),
  vec3(-1.0,  0.0,  0.0),
  vec3( 0.0,  1.0,  0.0),
  vec3( 0.0, -1.0,  0.0),
  vec3( 0.0,  0.0,  1.0),
  vec3( 0.0,  0.0, -1.0)
);

void main() {
  uint lo = aQuad.x;
  uint hi = aQuad.y;

  uint qx = lo & 31u;
  uint qy = (lo >> 5u) & 31u;
  uint qz = (lo >> 10u) & 31u;
  float qw = float(((lo >> 15u) & 31u) + 1u);
  float qh = float(((lo >> 20u) & 31u) + 1u);
  uint face = (lo >> 25u) & 7u;

  uint blockId = hi & 1023u;
  uint sky = (hi >> 10u) & 15u;
  uint bl = (hi >> 14u) & 15u;
  uint pass = (hi >> 18u) & 3u;
  uint emissive = (hi >> 22u) & 1u;
  uint skirt = (hi >> 23u) & 1u;
  uint aoBits = (hi >> 24u) & 255u;

  // Quad corner from gl_VertexID (0=(0,0), 1=(1,0), 2=(0,1), 3=(1,1))
  float cu = float(gl_VertexID & 1);
  float cv = float((gl_VertexID >> 1) & 1);

  float uLen = cu * qw;
  float vLen = cv * qh;

  vec3 local = vec3(float(qx), float(qy), float(qz));
  if (face == 0u) {
    // +X: u=y, v=z
    local += vec3(1.0, uLen, vLen);
  } else if (face == 1u) {
    // -X
    local += vec3(0.0, uLen, vLen);
  } else if (face == 2u) {
    // +Y: u=x, v=z
    local += vec3(uLen, 1.0, vLen);
  } else if (face == 3u) {
    // -Y
    local += vec3(uLen, 0.0, vLen);
  } else if (face == 4u) {
    // +Z: u=x, v=y
    local += vec3(uLen, vLen, 1.0);
  } else {
    // -Z
    local += vec3(uLen, vLen, 0.0);
  }

  // Slight anti-crack downward drop on edge skirts
  if (skirt == 1u) {
    local.y -= (1.0 - cu) * 1.1;
  }

  float scale = uChunkOriginScale.w;
  vec3 worldPos = uChunkOriginScale.xyz + local * scale;

  // Subtle animated wave displacement on translucent water tops
  if (pass == 2u && blockId == 10u && face == 2u) {
    float wave = sin(worldPos.x * 0.45 + uTime * 1.8) * cos(worldPos.z * 0.37 + uTime * 1.3);
    worldPos.y += wave * 0.08 - 0.12;
  }

  // Per-corner AO extraction (0..3 -> 0.45..1.0)
  uint cIdx = uint(gl_VertexID) * 2u;
  float aoRaw = float((aoBits >> cIdx) & 3u);
  vAo = mix(0.45, 1.0, aoRaw * 0.333333);

  vWorldPos = worldPos;
  vNormal = FACE_NORMALS[min(face, 5u)];
  vUv = vec2(uLen, vLen);
  vSkyLight = float(sky) * 0.066667;
  vBlockLight = float(bl) * 0.066667;
  vBlockId = blockId;
  vPass = pass;
  vEmissive = emissive;
  vSkirt = skirt;
  vFace = face;
  vLod = uChunkLod;
  vHadStructure = uChunkHadStructure;
  vUploadAge = uChunkUploadAge;

  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

export const PACKED_QUAD_FRAG_GLSL = `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D uPaletteTex;  // 1024x1 RGBA8 albedo
uniform sampler2D uMaterialTex; // 1024x1 RGBA8 (roughness, emissive, metallic, pass)
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime;
uniform int uDebugMode;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in float vAo;
in float vSkyLight;
in float vBlockLight;
flat in uint vBlockId;
flat in uint vPass;
flat in uint vEmissive;
flat in uint vSkirt;
flat in uint vFace;
flat in int vLod;
flat in int vHadStructure;
in float vUploadAge;

out vec4 fragColor;

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

// Deterministic crisp voxel micro-grain to eliminate flat plastic look
float blockNoise(vec2 p, uint id) {
  vec2 ip = floor(p);
  float n = fract(sin(dot(ip + float(id) * 13.7, vec2(127.1, 311.7))) * 43758.5453);
  return (n - 0.5) * 0.08;
}

void main() {
  vec2 lutUv = vec2((float(vBlockId) + 0.5) / 1024.0, 0.5);
  vec4 albedoAlpha = texture(uPaletteTex, lutUv);
  vec4 matExtra = texture(uMaterialTex, lutUv);

  // sRGB -> linear
  vec3 albedo = pow(albedoAlpha.rgb, vec3(2.2));
  float alpha = albedoAlpha.a;

  // Crisp subtle tile grain + bevel darkening
  float grain = blockNoise(vUv * 4.0, vBlockId);
  albedo = max(vec3(0.01), albedo + grain * (1.0 - matExtra.g));

  // Cutout foliage/bars subtle alpha mask pattern
  if (vPass == 1u && vBlockId == 20u) {
    vec2 cell = fract(vUv * 2.0) - 0.5;
    if (dot(cell, cell) > 0.48 && fract(sin(dot(floor(vUv * 2.0), vec2(12.9898, 78.233))) * 43758.5453) > 0.65) {
      discard;
    }
  }

  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 H = normalize(L + V);

  float ndl = max(dot(N, L), 0.0);
  float skyHemi = N.y * 0.5 + 0.5;
  vec3 skyAmbient = mix(vec3(0.14, 0.16, 0.20), vec3(0.38, 0.48, 0.66), skyHemi) * vSkyLight;
  vec3 sunColor = vec3(1.65, 1.48, 1.24) * ndl;

  float rough = max(0.08, matExtra.r);
  float specPow = mix(96.0, 6.0, rough);
  float spec = pow(max(dot(N, H), 0.0), specPow) * (1.0 - rough) * ndl;

  vec3 color = albedo * (skyAmbient * vAo + sunColor * mix(0.65, 1.0, vAo)) + vec3(spec * 0.45);

  // Warm block / emissive glow (lanterns, torches, beacon crystals stay vivid at LOD5!)
  if (vEmissive == 1u || matExtra.g > 0.5) {
    float pulse = 1.0 + 0.12 * sin(uTime * 3.1 + float(vBlockId));
    color = albedo * (2.1 * pulse);
  } else if (vBlockLight > 0.05) {
    color += albedo * vec3(1.0, 0.72, 0.36) * (vBlockLight * 0.55);
  }

  // Water Fresnel shimmer
  if (vPass == 2u && vBlockId == 10u) {
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 skyRefl = vec3(0.38, 0.58, 0.82);
    color = mix(color, skyRefl, fres * 0.68);
    alpha = mix(0.62, 0.92, fres);
  }

  // Aerial perspective distance fog extending cleanly out to 8192m
  float dist = length(uCamPos - vWorldPos);
  float fogT = 1.0 - exp(-pow(dist * 0.00024, 1.35));
  vec3 horizonColor = mix(vec3(0.46, 0.56, 0.68), vec3(0.72, 0.68, 0.62), max(dot(-V, L), 0.0) * 0.6);
  color = mix(color, horizonColor, clamp(fogT, 0.0, 0.92));

  // Debug visualization overlays
  if (uDebugMode == 1) {
    // LOD Tier colors: 0=green, 1=lime, 2=yellow, 3=orange, 4=red, 5=magenta
    const vec3 LOD_COLS[6] = vec3[6](
      vec3(0.15, 0.9, 0.35),
      vec3(0.65, 0.95, 0.2),
      vec3(1.0, 0.85, 0.15),
      vec3(1.0, 0.45, 0.1),
      vec3(0.95, 0.15, 0.25),
      vec3(0.85, 0.2, 0.95)
    );
    color = mix(color * 0.4, LOD_COLS[clamp(vLod, 0, 5)], 0.72);
  } else if (uDebugMode == 2) {
    // Uniform skip / chunk seam grid
    vec3 edge = abs(fract(vWorldPos / (32.0 * float(1 << vLod))) - 0.5);
    float seam = step(0.485, max(edge.x, max(edge.y, edge.z)));
    color = mix(color, vec3(0.1, 0.95, 1.0), seam * 0.85);
  } else if (uDebugMode == 3) {
    // Face-bucket color coding
    const vec3 FACE_COLS[6] = vec3[6](
      vec3(1.0, 0.2, 0.2), vec3(0.55, 0.05, 0.05),
      vec3(0.2, 1.0, 0.2), vec3(0.05, 0.55, 0.05),
      vec3(0.2, 0.4, 1.0), vec3(0.05, 0.15, 0.55)
    );
    color = mix(color * 0.35, FACE_COLS[min(vFace, 5u)], 0.75);
  } else if (uDebugMode == 4) {
    // Dirty / recently uploaded highlight
    color = mix(color, vec3(1.0, 0.92, 0.15), clamp(1.0 - vUploadAge, 0.0, 1.0) * 0.85);
  } else if (uDebugMode == 5) {
    // Structure-overlapping chunk tint
    if (vHadStructure == 1) {
      color = mix(color, vec3(0.95, 0.35, 1.0), 0.55);
    }
  }

  // Tone-map & encode sRGB
  color = pow(acesToneMap(color), vec3(1.0 / 2.2));
  fragColor = vec4(color, alpha);
}
`;

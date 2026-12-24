/**
 * Atmospheric Skybox Dome, Sculpted Volumetric Voxel Clouds, 8-Phase Moon & Frontier Lighting
 *
 * - Procedural atmospheric gradient sky dome with solar disc, twilight horizon band, twinkling stars,
 *   and 8-phase Wyoming moon disc (`uMoonPhaseIdx`, `uMoonIllum`, `uNightFactor`).
 * - Sculpted multi-tiered volumetric voxel clouds that wrap seamlessly around the infinite world.
 * - Full support for all 9 WeatherPreset lighting/fog states: clear (gritty dusk), dawn, noon, fog,
 *   chinook, squall, blizzard, night, and eerie full_moon!
 */

import * as THREE from 'three';
import { MoonPhaseInfo } from '../sim/progression';
import { ClimateState } from '../sim/worldGen';

const _skyScratchColor = new THREE.Color();

interface CloudPuff {
  ox: number;
  oy: number;
  oz: number;
  sx: number;
  sy: number;
  sz: number;
  isTop: boolean;
}

interface CloudCluster {
  x: number;
  y: number;
  z: number;
  speedMult: number;
  topPuffs: CloudPuff[];
  basePuffs: CloudPuff[];
}

const _cloudMat4 = new THREE.Matrix4();
const _cloudPos = new THREE.Vector3();
const _cloudScale = new THREE.Vector3();
const _cloudQuat = new THREE.Quaternion();
const _basisUpRef = new THREE.Vector3();

export type CloudQuality = 'off' | 'flat' | 'low' | 'medium' | 'high';

export class WyomingSkyAndClouds {
  readonly skyMesh: THREE.Mesh;
  readonly cloudGroup = new THREE.Group();
  private readonly skyUniforms: {
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uGroundColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunRayRight: { value: THREE.Vector3 };
    uSunRayOrtho: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uMoonDir: { value: THREE.Vector3 };
    uMoonRight: { value: THREE.Vector3 };
    uMoonUp: { value: THREE.Vector3 };
    uNightFactor: { value: number };
    uMoonIllum: { value: number };
    uMoonPhaseIdx: { value: number };
    uTime: { value: number };
    uStarVisibility: { value: number };
  };
  private readonly clouds: CloudCluster[] = [];
  private readonly cloudTopMat: THREE.MeshStandardMaterial;
  private readonly cloudBaseMat: THREE.MeshStandardMaterial;
  private readonly flatCloudMat: THREE.MeshBasicMaterial;
  private readonly cloudTopInst: THREE.InstancedMesh;
  private readonly cloudBaseInst: THREE.InstancedMesh;
  private readonly flatCloudInst: THREE.InstancedMesh;
  private readonly unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly flatPlaneGeo: THREE.PlaneGeometry;
  private cloudQuality: CloudQuality = 'high';
  private hasInitialized = false;
  private skyElapsed = 0;
  private cloudOffsetX = 0;
  private cloudOffsetZ = 0;
  private lastSunSnapX = NaN;
  private lastSunSnapY = NaN;
  private lastSunSnapZ = NaN;
  private lastSunFx = NaN;
  private lastSunFy = NaN;
  private lastSunFz = NaN;
  private readonly baseZenithColor = new THREE.Color(0x246cd1);
  private readonly baseHorizonColor = new THREE.Color(0xcde3f7);
  private readonly baseSunColor = new THREE.Color(0xfff6dc);
  private readonly baseSceneBg = new THREE.Color(0xd6e6f5);
  private baseSunIntensity = 4.45;
  private baseHemiIntensity = 0.64;

  constructor(scene: THREE.Scene) {
    this.skyUniforms = {
      uZenithColor: { value: new THREE.Color(0x246cd1) },
      uHorizonColor: { value: new THREE.Color(0xcde3f7) },
      uGroundColor: { value: new THREE.Color(0xc4d4e3) },
      uSunDir: { value: new THREE.Vector3(0.68, 0.48, -0.55).normalize() },
      uSunRayRight: { value: new THREE.Vector3(0.63, 0, 0.78).normalize() },
      uSunRayOrtho: { value: new THREE.Vector3(-0.37, 0.88, 0.30).normalize() },
      uSunColor: { value: new THREE.Color(0xfff6dc) },
      uMoonDir: { value: new THREE.Vector3(-0.68, -0.48, 0.55).normalize() },
      uMoonRight: { value: new THREE.Vector3(-0.63, 0, -0.78).normalize() },
      uMoonUp: { value: new THREE.Vector3(-0.37, 0.88, 0.30).normalize() },
      uNightFactor: { value: 0.0 },
      uMoonIllum: { value: 0.5 },
      uMoonPhaseIdx: { value: 4 },
      uTime: { value: 0.0 },
      uStarVisibility: { value: 0.0 },
    };

    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunRayRight;
        uniform vec3 uSunRayOrtho;
        uniform vec3 uSunColor;
        uniform vec3 uMoonDir;
        uniform vec3 uMoonRight;
        uniform vec3 uMoonUp;
        uniform float uNightFactor;
        uniform float uMoonIllum;
        uniform float uMoonPhaseIdx;
        uniform float uTime;
        uniform float uStarVisibility;
        varying vec3 vWorldDir;

        float starHash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y;
          vec3 col;
          if (h >= 0.0) {
            float t = pow(clamp(h, 0.0, 1.0), 0.46);
            col = mix(uHorizonColor, uZenithColor, t);
            float band = exp(-abs(h) * 6.8);
            col = mix(col, uHorizonColor * 1.18, band * 0.52);
          } else {
            float t = clamp(-h * 3.0, 0.0, 1.0);
            col = mix(uHorizonColor, uGroundColor, t);
          }

          // Realistic Solar Disc, Autumn Mie Scatter & Sunset/Sunrise Horizon Glow
          vec3 sDir = uSunDir;
          float sunAbove = smoothstep(-0.08, 0.08, sDir.y);
          float sunDot = max(dot(dir, sDir), 0.0);
          float lowSun = smoothstep(0.42, -0.04, sDir.y) * smoothstep(-0.18, 0.02, sDir.y);
          float twilightScatter = pow(sunDot, 2.6) * exp(-abs(h) * 4.4) * lowSun * 0.68;
          col += vec3(1.0, 0.54, 0.24) * twilightScatter;

          // Subtle lightweight procedural high-altitude autumn cirrus wisps (no texture lookup!)
          if (h > 0.03 && uNightFactor < 0.85) {
            vec2 cUv = (dir.xz / (h + 0.22)) * 1.45 + vec2(uTime * 0.004, uTime * 0.0018);
            float wisp = sin(cUv.x * 2.1 + sin(cUv.y * 1.7) * 1.4) * sin(cUv.y * 3.4 - cUv.x * 0.9);
            float wispMask = smoothstep(0.28, 0.88, wisp) * smoothstep(0.03, 0.22, h) * (1.0 - smoothstep(0.68, 0.98, h));
            vec3 cTint = mix(vec3(0.98, 0.91, 0.80), vec3(1.0, 0.72, 0.46), lowSun * 0.75 + (sunDot * sunDot * sunDot) * 0.4);
            col = mix(col, cTint, wispMask * 0.24 * (1.0 - uNightFactor));
          }

          // Warm golden sun halo, crisp corona, glowing disc & guarded crepuscular sunrays
          float halo = pow(sunDot, 5.2) * 0.72 * sunAbove * (1.0 - uNightFactor * 0.7);
          float corona = pow(sunDot, 42.0) * 1.25 * sunAbove;
          float core = smoothstep(0.9958, 0.9984, sunDot) * 2.85 * sunAbove;
          float sunRays = 0.0;
          if (sunAbove > 0.001 && uNightFactor < 0.99 && sunDot > 0.42) {
            vec3 rel = dir - sDir * dot(dir, sDir);
            float rayAng = atan(dot(rel, uSunRayOrtho), dot(rel, uSunRayRight));
            float rayWave = 0.5 + 0.5 * sin(rayAng * 9.0 + uTime * 0.08);
            float rayWave2 = 0.5 + 0.5 * sin(rayAng * 15.0 - uTime * 0.05 + 1.7);
            float rm = rayWave * 0.62 + rayWave2 * 0.38;
            float rayMask = rm * rm * rm;
            float sd2 = sunDot * sunDot;
            sunRays = sd2 * sd2 * rayMask * 0.42 * sunAbove * (1.0 - uNightFactor) * smoothstep(-0.08, 0.32, h + 0.12);
          }
          col += uSunColor * (halo + corona + core + sunRays);

          // Rich Multi-Magnitude Twinkling Wyoming Night Starfield + Subtle Milky Way Band
          if (h > 0.02 && uStarVisibility > 0.04) {
            float elevFade = smoothstep(0.02, 0.24, h) * uStarVisibility;
            // Subtle galactic Milky Way ribbon arcing overhead
            float galPlane = abs(dot(dir, vec3(0.5389, 0.4191, -0.7285)));
            float milky = exp(-galPlane * galPlane * 16.0) * 0.075 * elevFade;
            float dust = starHash(floor(dir * 26.0)) * 0.5 + 0.5;
            col += vec3(0.42, 0.50, 0.68) * milky * dust;

            // Layer 1: Primary bright navigational stars (colored warm/cool + gentle atmospheric scintillation)
            vec3 cellA = floor(dir * 135.0);
            float stA = starHash(cellA);
            if (stA > 0.986) {
              float mag = pow((stA - 0.986) / 0.014, 1.35);
              float twinkle = 0.72 + 0.28 * sin(uTime * (2.2 + fract(stA * 91.7) * 3.8) + stA * 628.0);
              vec3 starTint = mix(vec3(0.76, 0.86, 1.0), vec3(1.0, 0.90, 0.74), fract(stA * 37.3));
              col += starTint * mag * twinkle * elevFade * 1.15;
            }
            // Layer 2: Crisp fine star dust across dark sky
            vec3 cellB = floor(dir * 240.0);
            float stB = starHash(cellB + 11.3);
            if (stB > 0.990) {
              float magB = (stB - 0.990) / 0.010;
              float twinkleB = 0.78 + 0.22 * sin(uTime * 3.1 + stB * 412.0);
              col += vec3(0.84, 0.89, 0.98) * magB * twinkleB * elevFade * 0.68;
            }
          }

          // Accurate 180-deg Opposite Phased Moon Disc, Lunar Maria Texture & Silver Atmospheric Glow
          vec3 mDir = uMoonDir;
          float moonAbove = smoothstep(-0.06, 0.06, mDir.y);
          float moonDot = max(dot(dir, mDir), 0.0);
          float moonHalo = moonDot > 0.5 ? pow(moonDot, 18.0) * (0.14 + uMoonIllum * 0.26) * max(0.18, uNightFactor) * moonAbove : 0.0;
          float moonDisc = smoothstep(0.9980, 0.9988, moonDot) * moonAbove;
          if (moonDisc > 0.01 && h > -0.02) {
            vec2 mUv = vec2(dot(dir - mDir, uMoonRight), dot(dir - mDir, uMoonUp)) / 0.056;
            float phaseNorm = uMoonPhaseIdx / 4.0 - 1.0; // -1 new .. 0 full .. +1 waning
            float shade = smoothstep(-0.32 + abs(phaseNorm) * 0.84, -0.10 + abs(phaseNorm) * 0.84, mUv.x * (phaseNorm >= 0.0 ? -1.0 : 1.0) + 0.55);
            float litDisc = mix(shade, 1.0, clamp(uMoonIllum * 1.15 - 0.15, 0.0, 1.0));
            // Subtle crisp pixel-like lunar maria craters across the face
            float maria = 0.86 + 0.14 * starHash(floor(vec3(mUv * 7.0, 1.0)));
            vec3 moonCol = mix(vec3(0.78, 0.85, 0.96), vec3(0.96, 0.97, 1.0), uMoonIllum) * maria;
            col = mix(col, moonCol * (0.55 + uNightFactor * 0.85), moonDisc * litDisc);
          }
          col += vec3(0.46, 0.58, 0.76) * moonHalo;

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(210, 24, 16), skyMat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = 100;
    scene.add(this.skyMesh);

    this.cloudTopMat = new THREE.MeshBasicMaterial({
      color: 0xdadcd8,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      fog: true,
    }) as unknown as THREE.MeshStandardMaterial;
    this.cloudBaseMat = new THREE.MeshBasicMaterial({
      color: 0x6c7a86,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      fog: true,
    }) as unknown as THREE.MeshStandardMaterial;
    this.flatPlaneGeo = new THREE.PlaneGeometry(1, 1);
    this.flatPlaneGeo.rotateX(-Math.PI / 2);
    this.flatCloudMat = new THREE.MeshBasicMaterial({
      color: 0xd0d4d2,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      fog: true,
    });

    const cloudCount = 24;
    let totalTop = 0;
    let totalBase = 0;
    for (let i = 0; i < cloudCount; i++) {
      const topPuffs: CloudPuff[] = [];
      const basePuffs: CloudPuff[] = [];

      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin(i * 78.233 + 1.3) * 29873.12;
      const r2 = s2 - Math.floor(s2);
      const s3 = Math.sin(i * 39.42 + 4.7) * 18421.7;
      const r3 = s3 - Math.floor(s3);

      const cx = -40 + r1 * 210;
      const cz = -40 + r2 * 210;
      const cy = 118 + r3 * 34;

      const puffCount = 5 + (i % 4);
      for (let p = 0; p < puffCount; p++) {
        const ang = (p / puffCount) * Math.PI * 2 + r1 * 3;
        const rad = p === 0 ? 0 : 2.8 + ((p * 7) % 5) * 1.1;
        const px = Math.cos(ang) * rad * 1.3;
        const pz = Math.sin(ang) * rad * 0.9;
        const w = (p === 0 ? 9.5 : 5.2 + (p % 3) * 2.0) * (0.85 + r2 * 0.35);
        const d = (p === 0 ? 7.0 : 4.2 + ((p + 1) % 3) * 1.8) * (0.85 + r3 * 0.35);
        const hBase = 1.6 + (p % 2) * 0.7;

        basePuffs.push({ ox: px, oy: 0, oz: pz, sx: w, sy: hBase, sz: d, isTop: false });
        totalBase++;
        topPuffs.push({ ox: px * 0.85, oy: hBase * 0.95, oz: pz * 0.85, sx: w * 0.82, sy: hBase * 1.35, sz: d * 0.82, isTop: true });
        totalTop++;
        if (p < 3) {
          topPuffs.push({ ox: px * 0.65, oy: hBase * 2.0, oz: pz * 0.65, sx: w * 0.52, sy: hBase * 1.25, sz: d * 0.54, isTop: true });
          totalTop++;
        }
      }

      this.clouds.push({
        x: cx,
        y: cy,
        z: cz,
        speedMult: 0.65 + r3 * 0.75,
        topPuffs,
        basePuffs,
      });
    }

    this.cloudBaseInst = new THREE.InstancedMesh(this.unitBoxGeo, this.cloudBaseMat, totalBase);
    this.cloudTopInst = new THREE.InstancedMesh(this.unitBoxGeo, this.cloudTopMat, totalTop);
    this.flatCloudInst = new THREE.InstancedMesh(this.flatPlaneGeo, this.flatCloudMat, totalBase);
    this.cloudBaseInst.frustumCulled = false;
    this.cloudTopInst.frustumCulled = false;
    this.flatCloudInst.frustumCulled = false;
    this.cloudBaseInst.castShadow = false;
    this.cloudTopInst.castShadow = false;
    this.flatCloudInst.castShadow = false;
    this.cloudBaseInst.receiveShadow = false;
    this.cloudTopInst.receiveShadow = false;
    this.flatCloudInst.receiveShadow = false;
    this.cloudBaseInst.renderOrder = -2;
    this.cloudTopInst.renderOrder = -1;
    this.flatCloudInst.renderOrder = -2;
    this.flatCloudInst.visible = false;
    this.cloudGroup.add(this.cloudBaseInst, this.cloudTopInst, this.flatCloudInst);
    this.flushCloudInstances();

    scene.add(this.cloudGroup);
  }

  setCloudQuality(quality: CloudQuality): void {
    if (quality === this.cloudQuality) return;
    this.cloudQuality = quality;
    const isOff = quality === 'off';
    const isFlat = quality === 'flat';
    this.cloudGroup.visible = !isOff;
    this.flatCloudInst.visible = !isOff && isFlat;
    this.cloudBaseInst.visible = !isOff && !isFlat;
    this.cloudTopInst.visible = !isOff && !isFlat;
    this.flushCloudInstances();
  }

  private flushCloudInstances(): void {
    if (this.cloudQuality === 'off') return;
    if (this.cloudQuality === 'flat') {
      // Exact same base puff silhouettes rendered as flat horizontal 2D planes
      let fi = 0;
      for (let ci = 0; ci < this.clouds.length; ci++) {
        const c = this.clouds[ci];
        for (let i = 0; i < c.basePuffs.length; i++) {
          const p = c.basePuffs[i];
          _cloudPos.set(c.x + p.ox, c.y + p.oy, c.z + p.oz);
          _cloudScale.set(p.sx, 1, p.sz);
          _cloudMat4.compose(_cloudPos, _cloudQuat, _cloudScale);
          this.flatCloudInst.setMatrixAt(fi++, _cloudMat4);
        }
      }
      this.flatCloudInst.count = fi;
      this.flatCloudInst.instanceMatrix.needsUpdate = true;
      this.cloudOffsetX = 0;
      this.cloudOffsetZ = 0;
      this.cloudGroup.position.set(0, 0, 0);
      return;
    }

    const stride = this.cloudQuality === 'low' ? 3 : this.cloudQuality === 'medium' ? 2 : 1;
    let ti = 0;
    let bi = 0;
    for (let ci = 0; ci < this.clouds.length; ci++) {
      if (ci % stride !== 0) continue;
      const c = this.clouds[ci];
      for (let i = 0; i < c.basePuffs.length; i++) {
        const p = c.basePuffs[i];
        _cloudPos.set(c.x + p.ox, c.y + p.oy, c.z + p.oz);
        _cloudScale.set(p.sx, p.sy, p.sz);
        _cloudMat4.compose(_cloudPos, _cloudQuat, _cloudScale);
        this.cloudBaseInst.setMatrixAt(bi++, _cloudMat4);
      }
      for (let i = 0; i < c.topPuffs.length; i++) {
        const p = c.topPuffs[i];
        _cloudPos.set(c.x + p.ox, c.y + p.oy, c.z + p.oz);
        _cloudScale.set(p.sx, p.sy, p.sz);
        _cloudMat4.compose(_cloudPos, _cloudQuat, _cloudScale);
        this.cloudTopInst.setMatrixAt(ti++, _cloudMat4);
      }
    }
    this.cloudBaseInst.count = bi;
    this.cloudTopInst.count = ti;
    this.cloudBaseInst.instanceMatrix.needsUpdate = true;
    this.cloudTopInst.instanceMatrix.needsUpdate = true;
    this.cloudOffsetX = 0;
    this.cloudOffsetZ = 0;
    this.cloudGroup.position.set(0, 0, 0);
  }

  getSunDirection(): THREE.Vector3 {
    return this.skyUniforms.uSunDir.value;
  }

  update(
    dt: number,
    climate: ClimateState,
    cameraPos: THREE.Vector3,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    fog: THREE.FogExp2,
    sceneBg: THREE.Color,
    moonPhase?: MoonPhaseInfo,
    shadowFocusPos?: THREE.Vector3,
    lightningFlash = 0,
  ): void {
    this.skyMesh.position.copy(cameraPos);

    const hr = climate.timeOfDayHours;
    const isSunny = climate.preset === 'sunny';
    const isCloudy = climate.preset === 'cloudy';
    const isRain = climate.preset === 'rain';
    const isThunder = climate.preset === 'thunder';
    const isBlizz = climate.preset === 'blizzard';
    const isSquall = climate.preset === 'squall';
    const isChinook = climate.preset === 'chinook';
    const isFog = climate.preset === 'fog';
    const isDawn = climate.preset === 'dawn' || (hr >= 5.2 && hr < 7.6);
    const isNoon = climate.preset === 'noon' || (hr >= 9.5 && hr <= 15.2);
    const isNightHour = hr < 5.2 || hr >= 19.6 || climate.preset === 'night' || climate.preset === 'full_moon';
    const isFullMoon = climate.preset === 'full_moon' || Boolean(moonPhase?.isFullMoon);

    this.skyElapsed += dt;
    this.skyUniforms.uTime.value = this.skyElapsed;

    const moonIllum = moonPhase?.illumination ?? (isFullMoon ? 1.0 : 0.45);
    const moonIdx = moonPhase?.phaseIndex ?? (isFullMoon ? 4 : 2);
    const nightWeight = isNightHour
      ? 1.0
      : hr >= 18.0
        ? Math.min(1, (hr - 18.0) / 1.8)
        : hr < 6.4
          ? Math.min(1, (6.4 - hr) / 1.4)
          : 0.0;

    // Cloud/storm/fog attenuation dims night stars authentically during blizzards, squalls, rain, thunder & thick fog
    const weatherClearness = isBlizz ? 0.06 : isThunder ? 0.04 : isRain || isSquall ? 0.14 : isCloudy ? 0.35 : isFog ? 0.25 : 1.0;
    this.skyUniforms.uNightFactor.value = nightWeight;
    this.skyUniforms.uStarVisibility.value = nightWeight * weatherClearness;
    this.skyUniforms.uMoonIllum.value = moonIllum;
    this.skyUniforms.uMoonPhaseIdx.value = moonIdx;

    // True 360° Wyoming Solar Orbit (43°N latitude tilt: East rise at 6:00, Southern Noon apex at 12:30, West set at 19:00)
    // Moon orbits cleanly ~180° opposite the Sun so Moon rises as Sun sets and illuminates the night terrain!
    const orbitAngle = ((hr - 6.0) / 24.0) * Math.PI * 2; // 0 = East horizon, PI/2 = Noon zenith, PI = West horizon, 3PI/2 = Midnight nadir
    const latTilt = 0.42; // 43°N Wyoming southern arc inclination
    const sx = Math.cos(orbitAngle);
    const sy = Math.sin(orbitAngle) * Math.cos(latTilt);
    const sz = Math.sin(orbitAngle) * Math.sin(latTilt) + 0.18;
    this.skyUniforms.uSunDir.value.set(sx, sy, sz).normalize();
    {
      const sd = this.skyUniforms.uSunDir.value;
      if (Math.abs(sd.y) > 0.92) _basisUpRef.set(1, 0, 0);
      else _basisUpRef.set(0, 1, 0);
      this.skyUniforms.uSunRayRight.value.crossVectors(_basisUpRef, sd).normalize();
      this.skyUniforms.uSunRayOrtho.value.crossVectors(sd, this.skyUniforms.uSunRayRight.value);
    }

    // Moon sits opposite the Sun with slight lunar nodal inclination so full/gibbous moon shines clearly across the sky
    const moonAngle = orbitAngle + Math.PI + (moonIdx - 4) * 0.08;
    const mx = Math.cos(moonAngle);
    const my = Math.sin(moonAngle) * Math.cos(latTilt * 0.85);
    const mz = Math.sin(moonAngle) * Math.sin(latTilt * 0.85) - 0.14;
    this.skyUniforms.uMoonDir.value.set(mx, my, mz).normalize();
    {
      const md = this.skyUniforms.uMoonDir.value;
      if (Math.abs(md.y) > 0.95) _basisUpRef.set(1, 0, 0);
      else _basisUpRef.set(0, 1, 0);
      this.skyUniforms.uMoonRight.value.crossVectors(_basisUpRef, md).normalize();
      this.skyUniforms.uMoonUp.value.crossVectors(md, this.skyUniforms.uMoonRight.value).normalize();
    }

    // Smooth continuous sun/moon shadow-caster rotation (eliminates discrete 2.5-min shadow snapping!)
    const activeOrbit = isNightHour ? orbitAngle + Math.PI + (moonIdx - 4) * 0.08 : orbitAngle;
    const activeX = Math.cos(activeOrbit);
    const activeY = Math.max(0.28, Math.sin(activeOrbit) * Math.cos(latTilt));
    const activeZ = Math.sin(activeOrbit) * Math.sin(latTilt) + (isNightHour ? -0.14 : 0.18);

    const lx = activeX;
    const ly = activeY;
    const lz = activeZ;

    // True light-view-space texel snapping: project camera focus onto directional light's (right, up, forward) basis
    // and snap right/up/forward to exact shadow-map world texel increments -> zero shadow edge crawl/flicker or Y pop!
    const invL = 1 / (Math.sqrt(lx * lx + ly * ly + lz * lz) || 1);
    const fx = lx * invL;
    const fy = ly * invL;
    const fz = lz * invL;
    // right = normalize(cross(worldUp(0,1,0), forward)) = normalize(fz, 0, -fx)
    const invR = 1 / (Math.sqrt(fz * fz + fx * fx) || 1);
    const rx = fz * invR;
    const rz = -fx * invR;
    // up = cross(forward, right)
    const ux = fy * rz;
    const uy = fz * rx - fx * rz;
    const uz = -fy * rx;

    const sFocus = shadowFocusPos ?? cameraPos;
    const focusX = sFocus.x;
    const focusY = sFocus.y;
    const focusZ = sFocus.z;

    const frustumSpan = sunLight.shadow.camera.right - sunLight.shadow.camera.left || 96;
    const mapRes = sunLight.shadow.mapSize.x || 2048;
    const texelWorld = frustumSpan / mapRes;

    const projR = Math.round((focusX * rx + focusZ * rz) / texelWorld) * texelWorld;
    const projU = Math.round((focusX * ux + focusY * uy + focusZ * uz) / texelWorld) * texelWorld;
    const projF = Math.round((focusX * fx + focusY * fy + focusZ * fz) / texelWorld) * texelWorld;

    const snapX = rx * projR + ux * projU + fx * projF;
    const snapY = uy * projU + fy * projF;
    const snapZ = rz * projR + uz * projU + fz * projF;

    const dirChanged =
      Math.abs(fx - this.lastSunFx) > 0.00035 ||
      Math.abs(fy - this.lastSunFy) > 0.00035 ||
      Math.abs(fz - this.lastSunFz) > 0.00035;
    if (
      snapX !== this.lastSunSnapX ||
      snapY !== this.lastSunSnapY ||
      snapZ !== this.lastSunSnapZ ||
      dirChanged
    ) {
      this.lastSunSnapX = snapX;
      this.lastSunSnapY = snapY;
      this.lastSunSnapZ = snapZ;
      if (dirChanged) {
        this.lastSunFx = fx;
        this.lastSunFy = fy;
        this.lastSunFz = fz;
      }
      sunLight.target.position.set(snapX, snapY, snapZ);
      sunLight.position.set(
        snapX + this.lastSunFx * 96,
        snapY + this.lastSunFy * 96,
        snapZ + this.lastSunFz * 96,
      );
      sunLight.target.updateMatrixWorld();
      sunLight.updateMatrixWorld();
    }

    // Vibrant Wyoming autumn atmospheric palette: crisp sapphire-cobalt zenith,
    // warm golden-apricot horizon, and sky-matched exponential distance fog that smoothly veils
    // low-LOD transitions into the skyline.
    // Default 'clear' (Clear Skies): crisp daylight with light atmospheric weather fog.
    let zenith = 0x456e94;
    let horizon = 0xcad2d6;
    let sunCol = 0xffe8c8;
    let hemiSky = 0x86a1b5;
    let hemiGnd = 0x2a241e;
    let fogHex = 0xc6cdd1;
    let fogDensity = 0.0155;
    let sunInt = 2.95;
    let hemiInt = 0.52;
    let topHex = 0xe6e6e2;
    let baseHex = 0x889096;

    if (isNightHour) {
      zenith = isFullMoon ? 0x0b1626 : 0x060b13;
      horizon = isFullMoon ? 0x1e2e40 : 0x121924;
      sunCol = isFullMoon ? 0x91add0 : 0x5d728a;
      hemiSky = isFullMoon ? 0x223246 : 0x131c28;
      hemiGnd = 0x070a0e;
      fogHex = isFullMoon ? 0x1c2b3c : 0x101722;
      fogDensity = isFullMoon ? 0.0165 : 0.019;
      sunInt = isFullMoon ? 1.05 : 0.42 + moonIllum * 0.32;
      hemiInt = isFullMoon ? 0.24 : 0.16;
      topHex = isFullMoon ? 0x3f5063 : 0x1c2430;
      baseHex = 0x0e131b;
    } else if (isBlizz) {
      zenith = 0x45535e;
      horizon = 0x828e96;
      sunCol = 0xc4d0d9;
      hemiSky = 0x677580;
      hemiGnd = 0x23272a;
      fogHex = 0x7f8b93;
      fogDensity = 0.0255;
      sunInt = 1.38;
      hemiInt = 0.42;
      topHex = 0x939ea6;
      baseHex = 0x505a62;
    } else if (isThunder) {
      zenith = 0x151e29;
      horizon = 0x2f3b47;
      sunCol = 0x7a90a8;
      hemiSky = 0x2f3e4f;
      hemiGnd = 0x101315;
      fogHex = 0x2c3742;
      fogDensity = 0.0215;
      sunInt = 0.92;
      hemiInt = 0.30;
      topHex = 0x3b4652;
      baseHex = 0x192028;
    } else if (isRain) {
      zenith = 0x2d3c4a;
      horizon = 0x5c6c78;
      sunCol = 0x9cb0bf;
      hemiSky = 0x4f6170;
      hemiGnd = 0x1a1d1f;
      fogHex = 0x566570;
      fogDensity = 0.0175;
      sunInt = 1.48;
      hemiInt = 0.42;
      topHex = 0x677580;
      baseHex = 0x343f48;
    } else if (isCloudy) {
      zenith = 0x4d6070;
      horizon = 0x969fa3;
      sunCol = 0xd8dce0;
      hemiSky = 0x75838f;
      hemiGnd = 0x272521;
      fogHex = 0x8d969c;
      fogDensity = 0.0146;
      sunInt = 2.08;
      hemiInt = 0.56;
      topHex = 0xbec5c9;
      baseHex = 0x636c73;
    } else if (isSunny) {
      zenith = 0x1678f2;
      horizon = 0xf2e9ca;
      sunCol = 0xffd22e;
      hemiSky = 0x9cd0ff;
      hemiGnd = 0x6b501e;
      fogHex = 0xebe0be;
      fogDensity = 0.0022;
      sunInt = 5.65;
      hemiInt = 0.72;
      topHex = 0xfffce6;
      baseHex = 0xc8d2da;
    } else if (isSquall) {
      zenith = 0x202c36;
      horizon = 0x45525d;
      sunCol = 0x8899a6;
      hemiSky = 0x3d4d5a;
      hemiGnd = 0x161714;
      fogHex = 0x424e59;
      fogDensity = 0.0195;
      sunInt = 1.24;
      hemiInt = 0.32;
      topHex = 0x505a63;
      baseHex = 0x252d36;
    } else if (isFog) {
      zenith = 0x626c6e;
      horizon = 0xa2a59d;
      sunCol = 0xdfd8c8;
      hemiSky = 0x787d78;
      hemiGnd = 0x282722;
      fogHex = 0x9da098;
      fogDensity = 0.0285;
      sunInt = 1.48;
      hemiInt = 0.44;
      topHex = 0xb0afa6;
      baseHex = 0x686e70;
    } else if (isDawn) {
      zenith = 0x324d73;
      horizon = 0xd68c5b;
      sunCol = 0xffbe7d;
      hemiSky = 0x747385;
      hemiGnd = 0x271b13;
      fogHex = 0xc98a60;
      fogDensity = 0.0148;
      sunInt = 2.68;
      hemiInt = 0.40;
      topHex = 0xebaa7d;
      baseHex = 0x5e4d54;
    } else if (isNoon) {
      zenith = 0x3569a6;
      horizon = 0xcdbca4;
      sunCol = 0xfff0cf;
      hemiSky = 0x7ca2c4;
      hemiGnd = 0x292118;
      fogHex = 0xc6b59d;
      fogDensity = 0.0126;
      sunInt = 3.55;
      hemiInt = 0.50;
      topHex = 0xf7eee0;
      baseHex = 0x828b94;
    } else if (isChinook) {
      zenith = 0x3a5d82;
      horizon = 0xd19462;
      sunCol = 0xffcb8c;
      hemiSky = 0x738491;
      hemiGnd = 0x291e14;
      fogHex = 0xc48e62;
      fogDensity = 0.0142;
      sunInt = 2.86;
      hemiInt = 0.42;
      topHex = 0xe3b185;
      baseHex = 0x63554d;
    }

    const lerpRate = this.hasInitialized ? Math.min(1, dt * 1.4) : 1.0;
    this.hasInitialized = true;
    const tmpCol = _skyScratchColor;
    // Update un-flashed base targets so lightning flashes NEVER accumulate across frames (Pass 2.2)
    this.baseZenithColor.lerp(tmpCol.setHex(zenith), lerpRate);
    this.baseHorizonColor.lerp(tmpCol.setHex(horizon), lerpRate);
    this.baseSunColor.lerp(tmpCol.setHex(sunCol), lerpRate);
    this.baseSceneBg.lerp(tmpCol.setHex(fogHex), lerpRate);
    this.baseSunIntensity += (sunInt - this.baseSunIntensity) * lerpRate;
    this.baseHemiIntensity += (hemiInt - this.baseHemiIntensity) * lerpRate;

    this.skyUniforms.uZenithColor.value.copy(this.baseZenithColor);
    this.skyUniforms.uHorizonColor.value.copy(this.baseHorizonColor);
    this.skyUniforms.uGroundColor.value.lerp(tmpCol.setHex(fogHex), lerpRate);
    this.skyUniforms.uSunColor.value.copy(this.baseSunColor);

    sunLight.color.copy(this.baseSunColor);
    sunLight.intensity = this.baseSunIntensity;
    hemiLight.color.lerp(tmpCol.setHex(hemiSky), lerpRate);
    hemiLight.groundColor.lerp(tmpCol.setHex(hemiGnd), lerpRate);
    hemiLight.intensity = this.baseHemiIntensity;
    sceneBg.copy(this.baseSceneBg);

    // Dramatic lightning flash kick for thunder/squall strikes (non-accumulating offset)
    if (lightningFlash > 0.01) {
      const f = Math.max(0, Math.min(1, lightningFlash));
      sunLight.intensity = this.baseSunIntensity + f * 5.2;
      sunLight.color.lerp(tmpCol.setHex(0xdceeff), f * 0.85);
      hemiLight.intensity = this.baseHemiIntensity + f * 1.45;
      this.skyUniforms.uZenithColor.value.lerp(tmpCol.setHex(0xa8c8ea), f * 0.65);
      this.skyUniforms.uHorizonColor.value.lerp(tmpCol.setHex(0xddeeff), f * 0.72);
      sceneBg.lerp(tmpCol.setHex(0xcce2f5), Math.min(0.65, f * 0.55));
    }

    fog.color.copy(sceneBg);
    fog.density += (fogDensity - fog.density) * lerpRate;

    this.cloudTopMat.color.lerp(tmpCol.setHex(topHex), lerpRate);
    this.cloudBaseMat.color.lerp(tmpCol.setHex(baseHex), lerpRate);
    this.flatCloudMat.color.copy(this.cloudBaseMat.color).lerp(this.cloudTopMat.color, 0.72);
    const stormOpaque = isSquall || isThunder || isRain || isBlizz || isFog || isCloudy;
    this.cloudTopMat.opacity = stormOpaque ? 0.94 : 0.86;
    this.flatCloudMat.opacity = stormOpaque ? 0.92 : 0.82;

    if (this.cloudQuality !== 'off') {
      const windX = climate.windX * 0.24 + 0.65;
      const windZ = climate.windZ * 0.24 + 0.2;
      const wrapHalf = 145;
      const wrapSpan = wrapHalf * 2;
      const stepX = windX * dt;
      const stepZ = windZ * dt;
      this.cloudOffsetX += stepX;
      this.cloudOffsetZ += stepZ;
      this.cloudGroup.position.x = this.cloudOffsetX;
      this.cloudGroup.position.z = this.cloudOffsetZ;

      let wrapped = false;
      for (const c of this.clouds) {
        const dx = c.x + this.cloudOffsetX - cameraPos.x;
        const dz = c.z + this.cloudOffsetZ - cameraPos.z;
        if (dx > wrapHalf || dx < -wrapHalf || dz > wrapHalf || dz < -wrapHalf) {
          wrapped = true;
          break;
        }
      }
      // Pass 4.3: Only rebuild & upload instanced cloud matrices when a cluster wraps
      if (wrapped) {
        for (const c of this.clouds) {
          c.x += this.cloudOffsetX;
          c.z += this.cloudOffsetZ;
          const dx = c.x - cameraPos.x;
          if (dx > wrapHalf || dx < -wrapHalf) {
            c.x = cameraPos.x + ((((dx + wrapHalf) % wrapSpan) + wrapSpan) % wrapSpan) - wrapHalf;
          }
          const dz = c.z - cameraPos.z;
          if (dz > wrapHalf || dz < -wrapHalf) {
            c.z = cameraPos.z + ((((dz + wrapHalf) % wrapSpan) + wrapSpan) % wrapSpan) - wrapHalf;
          }
        }
        this.flushCloudInstances();
      }
    }
  }

  dispose(): void {
    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as THREE.Material).dispose();
    this.unitBoxGeo.dispose();
    this.flatPlaneGeo.dispose();
    this.cloudBaseInst.dispose();
    this.cloudTopInst.dispose();
    this.flatCloudInst.dispose();
    this.cloudTopMat.dispose();
    this.cloudBaseMat.dispose();
    this.flatCloudMat.dispose();
  }
}

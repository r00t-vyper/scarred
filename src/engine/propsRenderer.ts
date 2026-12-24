/**
 * Pixel-Textured World Props & Night Fireflies Renderer
 *
 * Renders:
 * - Smoking Crashed Bush Plane (broken fuselage, tilted wings, tail fin, cockpit)
 * - Ground Skeleton Meshes (bleached skull, ribcage, pelvis & limbs beside the crash)
 * - Pixel-Style Broken-Down Vehicles (ranch pickups, weathered sedans, Roadside Ambulance #4)
 * - Rusted Wyoming Street Signs
 * - Weather-Dependent Glowing Night Fireflies drifting over meadows and creeks
 */

import * as THREE from 'three';
import { WorldPropPlacement } from '../sim/prefabs';
import { pickVehiclePaintVariant } from '../sim/vehicleGeometry';
import { makeStenciledCanvasMat } from './pbrMaterials';
import { makePixelatedRoughnessMap, makePixelatedRoughnessMapFromCanvas } from './pixelMaterials';
import { disposeBatchedGroup, mergeStaticGroupByMaterial } from './meshBatcher';
import {
  computeOctagonVertices,
  HIGHWAY_SIGN_GLYPHS,
  HIGHWAY_SIGN_PLATE,
  HIGHWAY_SIGN_WEAR,
  isInsideOctagonPixel,
  isOctagonBorderPixel,
  mapOctagonUV,
  SHOP_SIGN_PLATE,
  STOP_SIGN_GLYPHS,
  STOP_SIGN_PLATE,
} from '../sim/signMetrics';
import {
  WATER_TOWER_DIMS,
  computeWaterTowerTextLayout,
  pickWaterTowerStyle,
} from '../sim/waterTowerStyle';

let sharedBloodPuddlePool: {
  geo: THREE.PlaneGeometry;
  texs: THREE.CanvasTexture[];
  mats: THREE.MeshBasicMaterial[];
} | null = null;

function getSharedBloodPuddlePool() {
  if (sharedBloodPuddlePool) return sharedBloodPuddlePool;
  const geo = new THREE.PlaneGeometry(1, 1);
  const texs: THREE.CanvasTexture[] = [];
  const mats: THREE.MeshBasicMaterial[] = [];
  for (let v = 0; v < 3; v++) {
    const bc = document.createElement('canvas');
    bc.width = 24;
    bc.height = 24;
    const bctx = bc.getContext('2d');
    if (bctx) {
      bctx.imageSmoothingEnabled = false;
      const seed = 17 + v * 43;
      for (let py = 0; py < 24; py++) {
        for (let px = 0; px < 24; px++) {
          const dx = (px - 11.5) / 8.5;
          const dy = (py - 11.5) / 7.5;
          const n = ((px * 31 + py * 57 + seed) & 15) / 15;
          if (dx * dx + dy * dy < 0.55 + n * 0.45) {
            bctx.fillStyle = n > 0.5 ? 'rgba(72, 12, 12, 0.82)' : 'rgba(98, 18, 16, 0.72)';
            bctx.fillRect(px, py, 1, 1);
          }
        }
      }
    }
    const bTex = new THREE.CanvasTexture(bc);
    bTex.colorSpace = THREE.SRGBColorSpace;
    bTex.magFilter = THREE.NearestFilter;
    bTex.minFilter = THREE.NearestFilter;
    bTex.generateMipmaps = false;
    const bMat = new THREE.MeshBasicMaterial({
      map: bTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    texs.push(bTex);
    mats.push(bMat);
  }
  sharedBloodPuddlePool = { geo, texs, mats };
  return sharedBloodPuddlePool;
}

export function applyWorldBoxUVs(
  geo: THREE.BoxGeometry,
  w: number,
  h: number,
  d: number,
  metersPerTile = 0.5,
): THREE.BoxGeometry {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  // Exact 32 texels/meter (16px tile = 0.5m) on every face — zero stretching or tiny high-res pixels
  const scales: Array<[number, number]> = [
    [d / metersPerTile, h / metersPerTile], // +X
    [d / metersPerTile, h / metersPerTile], // -X
    [w / metersPerTile, d / metersPerTile], // +Y
    [w / metersPerTile, d / metersPerTile], // -Y
    [w / metersPerTile, h / metersPerTile], // +Z
    [w / metersPerTile, h / metersPerTile], // -Z
  ];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = scales[f];
    for (let k = 0; k < 4; k++) {
      const idx = f * 4 + k;
      uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function makePropMat(hex: number, accentHex: number, roughness = 0.72, metalness = 0.22): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    const r = (hex >> 16) & 255;
    const g = (hex >> 8) & 255;
    const b = hex & 255;
    const ar = (accentHex >> 16) & 255;
    const ag = (accentHex >> 8) & 255;
    const ab = accentHex & 255;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const rust = (((x * 41 + y * 29) & 31) > 28) || (x === 0 && (y & 3) === 0);
        const n = (((x * 19 + y * 53) & 15) - 7) * 2;
        const cr = Math.max(0, Math.min(255, (rust ? ar : r) + n));
        const cg = Math.max(0, Math.min(255, (rust ? ag : g) + n));
        const cb = Math.max(0, Math.min(255, (rust ? ab : b) + n));
        ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  const roughMap = makePixelatedRoughnessMapFromCanvas(c, roughness, Math.max(0.14, (1 - roughness) * 0.42), (hex ^ accentHex) & 255, 5);
  return new THREE.MeshStandardMaterial({ map: tex, roughnessMap: roughMap, roughness: 1.0, metalness });
}

/** Clean weathered automotive paint texture without noisy tile-border rust grids. */
function makeAutoPaintMat(
  baseHex: number,
  grimeHex: number,
  roughness = 0.56,
  metalness = 0.34,
): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    const r = (baseHex >> 16) & 255;
    const g = (baseHex >> 8) & 255;
    const b = baseHex & 255;
    const gr = (grimeHex >> 16) & 255;
    const gg = (grimeHex >> 8) & 255;
    const gb = grimeHex & 255;
    for (let y = 0; y < 16; y++) {
      // Subtle vertical weathering near lower body edge
      const dustMix = y > 12 ? 0.28 : y > 10 ? 0.12 : 0;
      for (let x = 0; x < 16; x++) {
        const micro = (((x * 17 + y * 31) ^ (x * 7)) & 7) - 3;
        const flake = ((x * 53 + y * 97) & 63) === 0 ? 0.22 : 0;
        const m = Math.max(dustMix, flake);
        const cr = Math.max(0, Math.min(255, Math.round(r * (1 - m) + gr * m) + micro * 2));
        const cg = Math.max(0, Math.min(255, Math.round(g * (1 - m) + gg * m) + micro * 2));
        const cb = Math.max(0, Math.min(255, Math.round(b * (1 - m) + gb * m) + micro * 2));
        ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  const roughMap = makePixelatedRoughnessMapFromCanvas(c, roughness, Math.max(0.18, (1 - roughness) * 0.56), (baseHex ^ grimeHex) & 255, 5);
  return new THREE.MeshStandardMaterial({ map: tex, roughnessMap: roughMap, roughness: 1.0, metalness });
}

/** Weathered rusted automotive paint texture (peeling base paint + oxidized orange/brown rust patches, zero stretched UVs). */
function makeRustedAutoPaintMat(baseHex: number, seedHash: number): THREE.MeshStandardMaterial {
  const size = 32;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    const br = (baseHex >> 16) & 255;
    const bg = (baseHex >> 8) & 255;
    const bb = baseHex & 255;
    const pxHash = (x: number, y: number, s: number) => {
      let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041);
      n = (n ^ (n >>> 13)) >>> 0;
      n = Math.imul(n, 1274126177) >>> 0;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    };
    const rustMask = (x: number, y: number) => {
      const coarse = pxHash(x >> 2, y >> 2, seedHash + 17);
      const mid = pxHash(x >> 1, y >> 1, seedHash + 43);
      const fine = pxHash(x, y, seedHash + 91);
      const edgeBias = y < 5 ? 0.16 : y > 24 ? 0.22 : 0;
      return coarse * 0.5 + mid * 0.3 + fine * 0.2 + edgeBias;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const rm = rustMask(x, y);
        const micro = (pxHash(x, y, seedHash + 131) - 0.5) * 18;
        let r = br * 0.86 + micro;
        let g = bg * 0.84 + micro;
        let b = bb * 0.82 + micro;
        if (rm > 0.66) {
          // Deep pitted iron rust core
          r = 92 + micro * 0.8;
          g = 46 + micro * 0.5;
          b = 26 + micro * 0.4;
        } else if (rm > 0.52) {
          // Bright flaky orange-brown rust halo matching Wytex rust blocks
          const t = (rm - 0.52) / 0.14;
          r = r * (1 - t) + (158 + micro) * t;
          g = g * (1 - t) + (78 + micro * 0.6) * t;
          b = b * (1 - t) + (38 + micro * 0.5) * t;
        } else if (y > 26) {
          // Mud & road dust splash along lower body skirt
          r = r * 0.72 + 96 * 0.28;
          g = g * 0.72 + 78 * 0.28;
          b = b * 0.72 + 62 * 0.28;
        }
        ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, Math.round(r)))},${Math.max(0, Math.min(255, Math.round(g)))},${Math.max(0, Math.min(255, Math.round(b)))})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // Vertical rust drip streaks from trim/bolts
    for (let i = 0; i < 6; i++) {
      const sx = Math.floor(pxHash(i, 3, seedHash + 211) * size);
      const sy = Math.floor(pxHash(i, 7, seedHash + 223) * (size * 0.55));
      const len = 5 + Math.floor(pxHash(i, 11, seedHash + 227) * 9);
      for (let dy = 0; dy < len && sy + dy < size; dy++) {
        ctx.fillStyle = `rgba(116,58,28,${0.48 - dy / (len * 2)})`;
        ctx.fillRect(sx, sy + dy, 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  // Rough matte oxidized rust vs mildly glossy peeling paint patches
  const roughMap = makePixelatedRoughnessMapFromCanvas(c, 0.88, 0.28, (baseHex ^ seedHash) & 255, 6);
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex,
    roughnessMap: roughMap,
    roughness: 1.0,
    metalness: 0.24,
  });
}

function makeTireMat(): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (ctx) {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const tread = (x % 4 === 0) || ((y + Math.floor(x / 4)) % 3 === 0);
        const v = tread ? 28 : 42;
        const n = ((x * 13 + y * 23) & 3) - 1;
        ctx.fillStyle = `rgb(${v + n},${v + n},${v + n + 2})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.94, metalness: 0.04 });
}

function makeGrilleMat(): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (ctx) {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const bar = y % 4 === 0 || x === 0 || x === 15 || x === 7 || x === 8;
        ctx.fillStyle = bar ? 'rgb(138,144,148)' : 'rgb(28,30,33)';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  const roughMap = makePixelatedRoughnessMapFromCanvas(c, 0.46, 0.34, 71, 4);
  return new THREE.MeshStandardMaterial({ map: tex, roughnessMap: roughMap, roughness: 1.0, metalness: 0.65 });
}

export class WorldPropsRenderer {
  readonly group = new THREE.Group();
  private readonly meshes = new Map<string, THREE.Group>();
  private readonly propChunkCoords = new Map<string, { cx: number; cy: number; cz: number }>();
  private readonly aliveCampfireIds = new Set<string>();
  private readonly alivePropIds = new Set<string>();
  private readonly campfireMeshes = new Map<string, { root: THREE.Group; flames: THREE.Mesh[] }>();
  private readonly mats: Record<string, THREE.Material>;
  private readonly paintMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly shopSignMats = new Map<string, THREE.MeshStandardMaterial>();
  private readonly lampBulbs = new Map<string, { mesh: THREE.Mesh; isNpcTown: boolean }>();
  private lastLampNight: boolean | null = null;
  private readonly boxGeoCache = new Map<string, THREE.BoxGeometry>();
  private readonly unitBoxGeoCache = new Map<string, THREE.BoxGeometry>();
  private readonly octagonBackGeoCache = new Map<string, THREE.ExtrudeGeometry>();
  private readonly octagonFaceGeoCache = new Map<string, THREE.ShapeGeometry>();
  private readonly tentGableGeoCache = new Map<string, THREE.ExtrudeGeometry>();
  private readonly fireflies: THREE.Points;
  private readonly fireflyPos: Float32Array;
  private readonly fireflyCol: Float32Array;
  private readonly fireflyAgents: Array<{
    x: number;
    y: number;
    z: number;
    vx: number;
    vz: number;
    hoverOffset: number;
    turnTimer: number;
    flashPhase: number;
    flashPeriod: number;
    groundY: number;
    groundRefreshTimer: number;
    seeded: boolean;
  }> = [];
  private readonly fireflyMat: THREE.PointsMaterial;
  private readonly fireflyTex: THREE.CanvasTexture;
  private smokeParticles: THREE.Mesh[] = [];
  private smokeOrigin = new THREE.Vector3();
  private hasCrashPlane = false;
  private crashPlaneId: string | null = null;

  private getBoxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`;
    let geo = this.boxGeoCache.get(key);
    if (!geo) {
      geo = applyWorldBoxUVs(new THREE.BoxGeometry(w, h, d), w, h, d);
      this.boxGeoCache.set(key, geo);
    }
    return geo;
  }

  /** Un-tiled BoxGeometry with exact [0, 1] x [0, 1] UVs per face for stenciled signs. */
  private getUnitBoxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`;
    let geo = this.unitBoxGeoCache.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      this.unitBoxGeoCache.set(key, geo);
    }
    return geo;
  }

  /** Regular octagonal backing plate centered in Z (depth = depthM). */
  private getOctagonBackGeo(sizeM: number, depthM: number): THREE.ExtrudeGeometry {
    const key = `${sizeM.toFixed(3)},${depthM.toFixed(3)}`;
    let geo = this.octagonBackGeoCache.get(key);
    if (!geo) {
      const verts = computeOctagonVertices(sizeM);
      const shape = new THREE.Shape();
      verts.forEach(([vx, vy], i) => {
        if (i === 0) shape.moveTo(vx, vy);
        else shape.lineTo(vx, vy);
      });
      shape.closePath();
      geo = new THREE.ExtrudeGeometry(shape, { depth: depthM, bevelEnabled: false, curveSegments: 1 });
      geo.translate(0, 0, -depthM * 0.5);
      geo.computeVertexNormals();
      this.octagonBackGeoCache.set(key, geo);
    }
    return geo;
  }

  /** Regular octagonal face plate with exact [0, 1] x [0, 1] planar UVs. */
  private getOctagonFaceGeo(sizeM: number): THREE.ShapeGeometry {
    const key = `${sizeM.toFixed(3)}`;
    let geo = this.octagonFaceGeoCache.get(key);
    if (!geo) {
      const verts = computeOctagonVertices(sizeM);
      const shape = new THREE.Shape();
      verts.forEach(([vx, vy], i) => {
        if (i === 0) shape.moveTo(vx, vy);
        else shape.lineTo(vx, vy);
      });
      shape.closePath();
      geo = new THREE.ShapeGeometry(shape);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const [u, v] = mapOctagonUV(pos.getX(i), pos.getY(i), sizeM);
        uv.setXY(i, u, v);
      }
      uv.needsUpdate = true;
      this.octagonFaceGeoCache.set(key, geo);
    }
    return geo;
  }

  private getVehiclePaintMat(propId: string, rusted = false): THREE.MeshStandardMaterial {
    const v = pickVehiclePaintVariant(propId);
    const key = rusted ? `${v.id}_rusted` : v.id;
    let mat = this.paintMatCache.get(key);
    if (!mat) {
      mat = rusted
        ? makeRustedAutoPaintMat(v.bodyHex, Math.abs(v.bodyHex ^ propId.length * 97))
        : makeAutoPaintMat(v.bodyHex, v.grimeHex, 0.56, 0.34);
      this.paintMatCache.set(key, mat);
    }
    return mat;
  }

  private waterTowerMatCache = new Map<string, {
    tankMat: THREE.MeshStandardMaterial;
    signMat: THREE.MeshStandardMaterial;
    bowlMat: THREE.MeshStandardMaterial;
    roofMat: THREE.MeshStandardMaterial;
    steelMat: THREE.MeshStandardMaterial;
    pipeMat: THREE.MeshStandardMaterial;
    catwalkMat: THREE.MeshStandardMaterial;
    texs: THREE.Texture[];
  }>();

  private getWaterTowerMaterials(townName: string, texSeed: number) {
    const key = `${townName}|${texSeed}`;
    const cached = this.waterTowerMatCache.get(key);
    if (cached) return cached;

    const style = pickWaterTowerStyle(townName, texSeed);
    const { palette, font, textColor, outlineColor, rustIntensity } = style;
    const W = 512;
    const H = 192;

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = W;
    albedoCanvas.height = H;
    const actx = albedoCanvas.getContext('2d')!;
    actx.imageSmoothingEnabled = false;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = W;
    roughCanvas.height = H;
    const rctx = roughCanvas.getContext('2d')!;
    rctx.imageSmoothingEnabled = false;

    const metalCanvas = document.createElement('canvas');
    metalCanvas.width = W;
    metalCanvas.height = H;
    const mctx = metalCanvas.getContext('2d')!;
    mctx.imageSmoothingEnabled = false;

    const h2 = (x: number, y: number, s: number) => {
      let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041);
      n = (n ^ (n >>> 13)) >>> 0;
      n = Math.imul(n, 1274126177) >>> 0;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    };

    // Pixel-block weathered paint & matching pixelated roughness/metalness reflection maps (exact same resolution!)
    const blk = 4;
    const cols = W / blk;
    const rows = H / blk;
    const baseCol = new THREE.Color(palette.tankBase);
    const bandCol = new THREE.Color(palette.tankBand);
    const rustCol = new THREE.Color(palette.rustPrimary);
    const rustDarkCol = new THREE.Color(palette.rustDark);

    for (let gy = 0; gy < rows; gy++) {
      const py = gy * blk;
      const inUpperBand = py >= 28 && py < 40;
      const inLowerBand = py >= H - 30 && py < H - 16;
      const isSeamRow = gy % 12 === 0;
      for (let gx = 0; gx < cols; gx++) {
        const px = gx * blk;
        const isSeamCol = gx % 16 === 0;
        const cNoise = h2(gx >> 2, gy >> 2, style.texSeed + 13);
        const mNoise = h2(gx >> 1, gy >> 1, style.texSeed + 29);
        const fNoise = h2(gx, gy, style.texSeed + 53);
        const lowerBias = Math.max(0, (gy / rows - 0.52) * 0.65);
        const rustScore = cNoise * 0.48 + mNoise * 0.34 + fNoise * 0.18 + lowerBias + (rustIntensity - 0.5) * 0.45;

        let r = (inUpperBand || inLowerBand ? bandCol.r : baseCol.r);
        let g = (inUpperBand || inLowerBand ? bandCol.g : baseCol.g);
        let b = (inUpperBand || inLowerBand ? bandCol.b : baseCol.b);
        let rough = palette.paintRoughness;
        let metal = palette.baseMetalness;

        if (rustScore > 0.72) {
          r = rustDarkCol.r;
          g = rustDarkCol.g;
          b = rustDarkCol.b;
          rough = palette.rustRoughness;
          metal = 0.12;
        } else if (rustScore > 0.56) {
          const t = (rustScore - 0.56) / 0.16;
          r = r * (1 - t) + rustCol.r * t;
          g = g * (1 - t) + rustCol.g * t;
          b = b * (1 - t) + rustCol.b * t;
          rough = rough * (1 - t) + palette.rustRoughness * t;
          metal = metal * (1 - t) + 0.18 * t;
        }
        // Subtle rivet plate darkening
        const jitter = (fNoise - 0.5) * 0.09 - (isSeamRow || isSeamCol ? 0.12 : 0);
        const rr = Math.max(0, Math.min(255, Math.round((r + jitter) * 255)));
        const gg = Math.max(0, Math.min(255, Math.round((g + jitter) * 255)));
        const bb = Math.max(0, Math.min(255, Math.round((b + jitter) * 255)));
        actx.fillStyle = `rgb(${rr},${gg},${bb})`;
        actx.fillRect(px, py, blk, blk);

        const rg = Math.max(0, Math.min(255, Math.round((rough + (fNoise - 0.5) * 0.08) * 255)));
        rctx.fillStyle = `rgb(${rg},${rg},${rg})`;
        rctx.fillRect(px, py, blk, blk);

        const mg = Math.max(0, Math.min(255, Math.round((metal + (isSeamRow || isSeamCol ? -0.06 : 0.02)) * 255)));
        mctx.fillStyle = `rgb(${mg},${mg},${mg})`;
        mctx.fillRect(px, py, blk, blk);
      }
    }

    // Crisp pixelated auto-scaled town name painted on BOTH front and back arcs of the cylindrical tank!
    const displayText = style.uppercase ? townName.toUpperCase() : townName;
    const panelW = W * 0.44;
    const panelH = H - 76;
    const layout = computeWaterTowerTextLayout(displayText, panelW, panelH, font.letterSpacingRatio);

    const drawNameAt = (centerX: number) => {
      actx.save();
      actx.textAlign = 'center';
      actx.textBaseline = 'middle';
      actx.font = `${font.weight} ${layout.fontSizePx}px ${font.family}`;
      const startY = H * 0.5 - ((layout.lines.length - 1) * layout.lineHeightPx) * 0.5 - (style.subtitle ? 6 : 0);
      for (let li = 0; li < layout.lines.length; li++) {
        const line = layout.lines[li];
        const ly = startY + li * layout.lineHeightPx;
        const measured = actx.measureText(line).width || 1;
        // Scale down safely (never stretch > 1!) if canvas font renders wider than monospace estimate
        const maxW = layout.maxWidthPx;
        const sx = measured > maxW ? maxW / measured : 1;
        actx.save();
        actx.translate(centerX, ly);
        if (sx < 1) actx.scale(sx, 1);
        actx.lineWidth = font.outlineWidth * 2;
        actx.strokeStyle = outlineColor;
        actx.strokeText(line, 0, 0);
        actx.fillStyle = textColor;
        actx.fillText(line, 0, 0);
        actx.restore();
      }
      if (style.subtitle) {
        const subSize = Math.max(8, Math.floor(layout.fontSizePx * 0.42));
        actx.font = `bold ${subSize}px monospace`;
        actx.fillStyle = textColor;
        actx.fillText(style.subtitle, centerX, startY + layout.lines.length * layout.lineHeightPx + 2);
      }
      actx.restore();
    };

    // Cylinder UV u=0.25 faces +Z front, u=0.75 faces -Z back (both visible from town streets!)
    drawNameAt(W * 0.25);
    drawNameAt(W * 0.75);

    const makeTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 2;
      return t;
    };

    const tankMap = makeTex(albedoCanvas, true);
    const tankRoughMap = makeTex(roughCanvas, false);
    const tankMetalMap = makeTex(metalCanvas, false);

    // Pixelated steel/rust material for bowl, roof, legs, riser pipe
    const makeSolidPixelSteel = (hexStr: string, metal: number, rough: number, rustAmt: number) => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      const col = new THREE.Color(hexStr);
      const rc = new THREE.Color(palette.rustPrimary);
      for (let y = 0; y < 64; y += 2) {
        for (let x = 0; x < 64; x += 2) {
          const n = h2(x >> 2, y >> 2, style.texSeed + 313) * 0.65 + h2(x, y, style.texSeed + 331) * 0.35;
          const rt = n > (1 - rustAmt * 0.55) ? (n - (1 - rustAmt * 0.55)) * 1.6 : 0;
          const rr = Math.max(0, Math.min(255, Math.round((col.r * (1 - rt) + rc.r * rt + (n - 0.5) * 0.08) * 255)));
          const gg = Math.max(0, Math.min(255, Math.round((col.g * (1 - rt) + rc.g * rt + (n - 0.5) * 0.08) * 255)));
          const bb = Math.max(0, Math.min(255, Math.round((col.b * (1 - rt) + rc.b * rt + (n - 0.5) * 0.08) * 255)));
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          ctx.fillRect(x, y, 2, 2);
        }
      }
      const tex = makeTex(c, true);
      const rMap = makePixelatedRoughnessMapFromCanvas(c, rough, 0.25, style.texSeed & 255, 6);
      rMap.wrapS = THREE.RepeatWrapping;
      rMap.wrapT = THREE.RepeatWrapping;
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex,
        roughnessMap: rMap,
        roughness: 1.0,
        metalness: metal,
      });
      return { mat, tex, rMap };
    };

    const bowl = makeSolidPixelSteel(palette.bowlColor, 0.42, 0.64, rustIntensity * 0.5);
    const roof = makeSolidPixelSteel(palette.roofColor, 0.44, 0.74, rustIntensity * 0.85);
    const steel = makeSolidPixelSteel(palette.steelColor, 0.52, 0.80, rustIntensity * 0.9);
    const pipe = makeSolidPixelSteel(palette.tankBase, 0.36, 0.78, rustIntensity * 0.95);
    const catwalkBase = makeSolidPixelSteel(palette.steelColor, 0.56, 0.78, rustIntensity * 0.75);
    const tankWall = makeSolidPixelSteel(palette.tankBase, palette.baseMetalness, palette.paintRoughness, rustIntensity * 0.7);
    const tankMat = tankWall.mat;

    // Crisp pixelated flat front/back voxel sign canvas painted with the dynamic town name
    const SW = 160;
    const SH = 64;
    const signCanvas = document.createElement('canvas');
    signCanvas.width = SW;
    signCanvas.height = SH;
    const sctx = signCanvas.getContext('2d')!;
    sctx.imageSmoothingEnabled = false;
    const sblk = 4;
    for (let gy = 0; gy < SH / sblk; gy++) {
      for (let gx = 0; gx < SW / sblk; gx++) {
        const isBand = gy <= 1 || gy >= SH / sblk - 2;
        const cNoise = h2(gx >> 1, gy >> 1, style.texSeed + 419);
        const fNoise = h2(gx, gy, style.texSeed + 433);
        const rustScore = cNoise * 0.55 + fNoise * 0.45 + (rustIntensity - 0.5) * 0.4;
        const src = isBand ? bandCol : baseCol;
        let rr = src.r;
        let gg = src.g;
        let bb = src.b;
        if (rustScore > 0.74) {
          rr = rustDarkCol.r * 0.65 + rr * 0.35;
          gg = rustDarkCol.g * 0.65 + gg * 0.35;
          bb = rustDarkCol.b * 0.65 + bb * 0.35;
        } else if (rustScore > 0.60) {
          rr = rustCol.r * 0.42 + rr * 0.58;
          gg = rustCol.g * 0.42 + gg * 0.58;
          bb = rustCol.b * 0.42 + bb * 0.58;
        }
        const j = (fNoise - 0.5) * 0.08;
        sctx.fillStyle = `rgb(${Math.max(0, Math.min(255, Math.round((rr + j) * 255)))},${Math.max(0, Math.min(255, Math.round((gg + j) * 255)))},${Math.max(0, Math.min(255, Math.round((bb + j) * 255)))})`;
        sctx.fillRect(gx * sblk, gy * sblk, sblk, sblk);
      }
    }
    const signLayout = computeWaterTowerTextLayout(displayText, SW - 12, SH - 18, font.letterSpacingRatio);
    sctx.save();
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.font = `${font.weight} ${Math.max(10, Math.round(signLayout.fontSizePx))}px ${font.family}`;
    const sStartY = SH * 0.5 - ((signLayout.lines.length - 1) * signLayout.lineHeightPx) * 0.5 - (style.subtitle ? 4 : 0);
    for (let li = 0; li < signLayout.lines.length; li++) {
      const line = signLayout.lines[li];
      const ly = sStartY + li * signLayout.lineHeightPx;
      const measured = sctx.measureText(line).width || 1;
      const sx = measured > SW - 14 ? (SW - 14) / measured : 1;
      sctx.save();
      sctx.translate(SW * 0.5, ly);
      if (sx < 1) sctx.scale(sx, 1);
      sctx.lineWidth = Math.max(2, font.outlineWidth);
      sctx.strokeStyle = outlineColor;
      sctx.strokeText(line, 0, 0);
      sctx.fillStyle = textColor;
      sctx.fillText(line, 0, 0);
      sctx.restore();
    }
    if (style.subtitle) {
      sctx.font = 'bold 8px monospace';
      sctx.fillStyle = textColor;
      sctx.fillText(style.subtitle, SW * 0.5, SH - 12);
    }
    sctx.restore();
    const signMap = new THREE.CanvasTexture(signCanvas);
    signMap.colorSpace = THREE.SRGBColorSpace;
    signMap.magFilter = THREE.NearestFilter;
    signMap.minFilter = THREE.NearestFilter;
    signMap.generateMipmaps = false;
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signMap,
      roughness: palette.paintRoughness,
      metalness: palette.baseMetalness,
    });

    const entry = {
      tankMat,
      signMat,
      bowlMat: bowl.mat,
      roofMat: roof.mat,
      steelMat: steel.mat,
      pipeMat: pipe.mat,
      catwalkMat: catwalkBase.mat,
      texs: [tankMap, tankRoughMap, tankMetalMap, signMap, tankWall.tex, tankWall.rMap, bowl.tex, bowl.rMap, roof.tex, roof.rMap, steel.tex, steel.rMap, pipe.tex, pipe.rMap, catwalkBase.tex, catwalkBase.rMap],
    };
    this.waterTowerMatCache.set(key, entry);
    return entry;
  }

  private getShopSignMat(label: string): THREE.MeshStandardMaterial {
    const clean = label.replace(/^SHOP_/, '').replace(/_/g, ' ').trim().toUpperCase().slice(0, 16) || 'SHOP';
    let mat = this.shopSignMats.get(clean);
    if (!mat) {
      mat = makeStenciledCanvasMat(SHOP_SIGN_PLATE.texW, SHOP_SIGN_PLATE.texH, (ctx, w, h) => {
        ctx.imageSmoothingEnabled = false;
        // Dark weathered enamel/painted timber storefront sign board
        ctx.fillStyle = '#241d17';
        ctx.fillRect(0, 0, w, h);
        // Subtle woodgrain streaks
        ctx.fillStyle = '#2d241c';
        ctx.fillRect(0, 5, w, 2);
        ctx.fillRect(0, 13, w, 2);
        ctx.fillRect(0, 21, w, 2);
        // Double brass/cream border frame
        ctx.fillStyle = '#d8b46a';
        ctx.fillRect(2, 2, w - 4, 2);
        ctx.fillRect(2, h - 4, w - 4, 2);
        ctx.fillRect(2, 2, 2, h - 4);
        ctx.fillRect(w - 4, 2, 2, h - 4);
        // Crisp bold signage text scaled cleanly to fit inside the border frame
        ctx.fillStyle = '#f2e8cf';
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(clean, w / 2, h / 2 + 1, w - 14);
      }, { roughness: 0.65, metalness: 0.12, nearest: true });
      this.shopSignMats.set(clean, mat);
    }
    return mat;
  }

  constructor() {
    this.mats = {
      aluminum: makeAutoPaintMat(0xa5adb0, 0x73797d, 0.46, 0.52),
      planeStripe: makeAutoPaintMat(0x963228, 0x62211b, 0.56, 0.22),
      bone: makePropMat(0xd6cdb8, 0xa89e88, 0.88, 0.02),
      boneAged: makePropMat(0xb7ac96, 0x897e69, 0.91, 0.02),
      boneDark: new THREE.MeshStandardMaterial({ color: 0x241f1a, roughness: 0.95, metalness: 0.0 }),
      pilotCloth: makePropMat(0x473b2c, 0x2a2319, 0.92, 0.04),
      goggleBrass: makePropMat(0x8e6b32, 0x4f3918, 0.44, 0.65),
      pickup: makeAutoPaintMat(0x436052, 0x5c4738, 0.58, 0.32),
      pickupBed: makeAutoPaintMat(0x2e3432, 0x4a3b30, 0.86, 0.18),
      pickupRust: makeAutoPaintMat(0x6e442f, 0x472c1e, 0.84, 0.16),
      sedan: makeAutoPaintMat(0x4d5f73, 0x5a4c40, 0.52, 0.38),
      ambulanceWhite: makeAutoPaintMat(0xdcded8, 0x8a877d, 0.48, 0.22),
      ambulanceRed: makeAutoPaintMat(0xb02e26, 0x6b1e1a, 0.50, 0.20),
      ambulanceBlue: new THREE.MeshStandardMaterial({ color: 0x2a5ea8, emissive: 0x1a3c70, emissiveIntensity: 0.22, roughnessMap: makePixelatedRoughnessMap(16, 0.36, 0.28, 93, 4), roughness: 1.0, metalness: 0.2 }),
      chrome: new THREE.MeshStandardMaterial({ color: 0x9aa2a8, roughnessMap: makePixelatedRoughnessMap(16, 0.36, 0.28, 107, 4), roughness: 1.0, metalness: 0.82 }),
      chassisDark: new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.82, metalness: 0.42 }),
      tire: makeTireMat(),
      rim: new THREE.MeshStandardMaterial({ color: 0x7c848a, roughness: 0.38, metalness: 0.72 }),
      headlight: new THREE.MeshStandardMaterial({ color: 0xdfd8b8, emissive: 0x554c2e, emissiveIntensity: 0.25, roughness: 0.22, metalness: 0.15 }),
      taillight: new THREE.MeshStandardMaterial({ color: 0xa82820, emissive: 0x4a100c, emissiveIntensity: 0.3, roughness: 0.32, metalness: 0.12 }),
      grille: makeGrilleMat(),
      glass: new THREE.MeshStandardMaterial({ color: 0x2d4350, roughness: 0.16, metalness: 0.48 }),
      charredSteel: makePropMat(0x1b1a19, 0x3b281c, 0.96, 0.14),
      charredTrim: makePropMat(0x121110, 0x2c1d15, 0.98, 0.08),
      signYellow: makeAutoPaintMat(0xc4a438, 0x72562d, 0.58, 0.32),
      signFace: makeStenciledCanvasMat(HIGHWAY_SIGN_PLATE.texW, HIGHWAY_SIGN_PLATE.texH, (ctx, w, h) => {
        ctx.imageSmoothingEnabled = false;
        // Weathered yellow enamel base with crisp inset dark border
        ctx.fillStyle = '#c8a332';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#1b1d1c';
        ctx.fillRect(1, 1, w - 2, 1);
        ctx.fillRect(1, h - 2, w - 2, 1);
        ctx.fillRect(1, 1, 1, h - 2);
        ctx.fillRect(w - 2, 1, 1, h - 2);
        // Subtle corner/edge weathering kept clear of all text glyphs
        for (const r of HIGHWAY_SIGN_WEAR) {
          ctx.fillStyle = r.color;
          ctx.fillRect(r.x, r.y, r.w, r.h);
        }
        // Symmetrically centered pixel font for "RTE 28 ->"
        ctx.fillStyle = '#191b1a';
        for (const g of HIGHWAY_SIGN_GLYPHS) {
          for (let r = 0; r < g.rows.length; r++) {
            for (let c = 0; c < g.rows[r].length; c++) {
              if (g.rows[r][c] === '#') ctx.fillRect(g.ox + c, g.oy + r, 1, 1);
            }
          }
        }
      }, { roughness: 0.62, metalness: 0.22, nearest: true }),
      signStop: makeStenciledCanvasMat(STOP_SIGN_PLATE.texW, STOP_SIGN_PLATE.texH, (ctx, w, h) => {
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = '#a1231d';
        ctx.fillRect(0, 0, w, h);
        const chamfer = 7;
        // True octagonal crimson enamel body + crisp inset reflective white border
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (!isInsideOctagonPixel(x, y, w, chamfer)) continue;
            const isInsetBorder = isOctagonBorderPixel(x - 1, y - 1, w - 2, chamfer - 1);
            if (isInsetBorder) {
              ctx.fillStyle = '#efe9dc';
              ctx.fillRect(x, y, 1, 1);
            }
          }
        }
        // Subtle edge wear strictly near lower rim
        ctx.fillStyle = '#622317';
        ctx.fillRect(9, h - 3, 3, 1);
        ctx.fillRect(15, h - 3, 2, 1);
        ctx.fillStyle = '#7e1c17';
        ctx.fillRect(2, 11, 1, 3);
        ctx.fillRect(w - 3, 10, 1, 2);
        // Symmetrically centered bold 3x7 pixel "STOP"
        ctx.fillStyle = '#f2ece0';
        for (const g of STOP_SIGN_GLYPHS) {
          for (let r = 0; r < g.rows.length; r++) {
            for (let c = 0; c < g.rows[r].length; c++) {
              if (g.rows[r][c] === '#') ctx.fillRect(g.ox + c, g.oy + r, 1, 1);
            }
          }
        }
      }, { roughness: 0.56, metalness: 0.16, nearest: true }),
      smoke: new THREE.MeshBasicMaterial({ color: 0x3b3835, transparent: true, opacity: 0.22, depthWrite: false }),
      lampIron: makeAutoPaintMat(0x282d30, 0x3d332a, 0.46, 0.72),
      lampGlow: new THREE.MeshStandardMaterial({
        color: 0xffd996,
        emissive: 0xe69638,
        emissiveIntensity: 0.68,
        roughness: 0.3,
      }),
      lampOff: new THREE.MeshStandardMaterial({
        color: 0x3b3d40,
        emissive: 0x000000,
        emissiveIntensity: 0.0,
        roughness: 0.38,
        metalness: 0.2,
      }),
      riverStone: makePropMat(0x6d6c68, 0x44423e, 0.9, 0.06),
      firewood: makePropMat(0x543822, 0x261a11, 0.88, 0.03),
      tentCanvas: makeAutoPaintMat(0x5a684e, 0x424d39, 0.92, 0.02),
      tentTrim: makeAutoPaintMat(0x8c7b5c, 0x645740, 0.9, 0.02),
      tentPole: makePropMat(0x684b32, 0x463221, 0.86, 0.05),
      emberBed: new THREE.MeshStandardMaterial({
        color: 0x5c1808,
        emissive: 0xe04e14,
        emissiveIntensity: 0.62,
        roughness: 0.85,
      }),
      flameOuter: new THREE.MeshBasicMaterial({
        color: 0xff6b1a,
        transparent: true,
        opacity: 0.88,
      }),
      flameInner: new THREE.MeshBasicMaterial({
        color: 0xffd452,
        transparent: true,
        opacity: 0.94,
      }),
    };

    // Realistic Dynamic Dusk/Night Firefly Swarm (96 autonomous wandering meadow/forest bioluminescent insects)
    const count = 96;
    this.fireflyPos = new Float32Array(count * 3);
    this.fireflyCol = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.fireflyAgents.push({
        x: 0,
        y: 0,
        z: 0,
        vx: (Math.random() - 0.5) * 0.8,
        vz: (Math.random() - 0.5) * 0.8,
        hoverOffset: 0.45 + Math.random() * 2.1,
        turnTimer: Math.random() * 2.5,
        flashPhase: Math.random() * Math.PI * 2,
        flashPeriod: 2.6 + Math.random() * 3.8,
        groundY: 0,
        groundRefreshTimer: (i / count) * 0.25,
        seeded: false,
      });
    }
    const ffCanvas = document.createElement('canvas');
    ffCanvas.width = 16;
    ffCanvas.height = 16;
    const fctx = ffCanvas.getContext('2d')!;
    const grad = fctx.createRadialGradient(8, 8, 1, 8, 8, 8);
    grad.addColorStop(0, 'rgba(255,255,220,1)');
    grad.addColorStop(0.4, 'rgba(210,248,96,0.85)');
    grad.addColorStop(1, 'rgba(170,220,40,0)');
    fctx.fillStyle = grad;
    fctx.fillRect(0, 0, 16, 16);
    this.fireflyTex = new THREE.CanvasTexture(ffCanvas);
    this.fireflyTex.needsUpdate = true;

    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(this.fireflyPos, 3));
    ffGeo.setAttribute('color', new THREE.BufferAttribute(this.fireflyCol, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      map: this.fireflyTex,
      vertexColors: true,
      size: 0.24,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireflies = new THREE.Points(ffGeo, this.fireflyMat);
    this.fireflies.frustumCulled = false;
    this.group.add(this.fireflies);
  }

  private buildProp(p: WorldPropPlacement): THREE.Group {
    const root = new THREE.Group();
    const box = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      rx = 0,
      ry = 0,
      rz = 0,
      parent: THREE.Object3D = root,
      castShadow = false,
    ) => {
      const m = new THREE.Mesh(this.getBoxGeo(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    const addWheel = (wx: number, wz: number, radius: number, width: number) => {
      const s = radius * 1.414;
      const sideSign = wz >= 0 ? 1 : -1;
      // Grounded dual-box octagonal voxel tire (bottom strictly at y = 0)
      box(s, s, width, wx, radius, wz, this.mats.tire, 0, 0, 0);
      box(s * 0.92, s * 0.92, width * 0.96, wx, radius, wz, this.mats.tire, 0, 0, Math.PI * 0.25);
      // Steel rim & center hubcap
      box(radius * 0.92, radius * 0.92, width + 0.03, wx, radius, wz, this.mats.rim, 0, 0, 0);
      box(radius * 0.36, radius * 0.36, width + 0.06, wx, radius, wz + sideSign * 0.005, this.mats.chrome, 0, 0, 0).castShadow = false;
    };

    const addAxle = (wx: number, radius: number, spanZ: number) => {
      box(0.14, 0.14, spanZ, wx, radius, 0, this.mats.chassisDark);
    };

    if (p.kind === 'crashed_plane') {
      // Detailed Split Bush-Plane Wreck (32 px/m pixel-art parity, torn forward cockpit + severed tail section)
      root.userData.alwaysVisible = true;
      const fwdHull = new THREE.Group();
      fwdHull.position.set(0.55, 0.08, 0.04);
      fwdHull.rotation.set(0.05, -0.06, -0.18);
      // Forward cabin floor, armored nose cowl, fuselage cheeks & twin high-vis stripes (strictly stepped widths!)
      box(2.55, 0.22, 1.50, 0.1, 0.30, 0, this.mats.chassisDark, 0, 0, 0, fwdHull);
      box(2.45, 0.96, 1.44, 0.05, 0.89, 0, this.mats.aluminum, 0, 0, 0, fwdHull);
      box(2.50, 0.22, 1.50, 0.05, 0.84, 0, this.mats.planeStripe, 0, 0, 0, fwdHull);
      // Exposed bush-pilot cockpit: cracked canopy mullions outside glass, dark bulkhead behind glass
      box(0.28, 0.54, 1.24, 0.90, 1.32, 0, this.mats.chassisDark, 0, 0, 0, fwdHull);
      box(0.08, 0.28, 0.22, 0.70, 1.28, 0.32, this.mats.chrome, 0, 0, -0.35, fwdHull);
      box(0.92, 0.54, 1.24, 0.28, 1.54, 0, this.mats.glass, 0, 0, -0.08, fwdHull);
      box(0.10, 0.62, 0.10, 0.74, 1.56, -0.68, this.mats.aluminum, 0, 0, -0.24, fwdHull);
      box(0.10, 0.62, 0.10, 0.74, 1.56, 0.68, this.mats.aluminum, 0, 0, -0.24, fwdHull);
      // Radial cowled piston engine nose + smoking embers + bent 3-blade prop
      box(0.74, 0.92, 1.08, 1.66, 0.82, 0, this.mats.chassisDark, 0, 0, 0, fwdHull);
      box(0.79, 0.24, 1.14, 1.66, 1.18, 0, this.mats.planeStripe, 0, 0, 0, fwdHull);
      box(0.32, 0.14, 0.54, 1.72, 0.60, 0.12, this.mats.emberBed, 0, 0.18, 0, fwdHull);
      box(0.26, 0.26, 0.26, 2.12, 0.80, 0, this.mats.chrome, 0, 0, 0, fwdHull);
      box(0.07, 1.48, 0.13, 2.26, 0.76, 0, this.mats.chassisDark, 0.52, 0.08, 0.18, fwdHull);
      box(0.07, 1.15, 0.13, 2.26, 0.72, 0, this.mats.chassisDark, -1.04, -0.06, -0.14, fwdHull);
      // Left full swept wing (tilted high, rooted cleanly above fuselage cheek)
      const leftWing = new THREE.Group();
      leftWing.position.set(-0.05, 1.48, -2.85);
      leftWing.rotation.set(0.18, 0.08, -0.05);
      box(1.52, 0.18, 4.25, 0, 0, 0, this.mats.aluminum, 0, 0, 0, leftWing);
      box(1.58, 0.23, 0.48, 0, 0, -1.68, this.mats.planeStripe, 0, 0, 0, leftWing);
      fwdHull.add(leftWing);
      // Torn right wing stub (tilted low into dirt, rooted cleanly outside fuselage cheek)
      const rightWing = new THREE.Group();
      rightWing.position.set(-0.15, 0.76, 2.02);
      rightWing.rotation.set(-0.36, -0.24, 0.08);
      box(1.48, 0.18, 2.55, 0, 0, 0, this.mats.aluminum, 0, 0, 0, rightWing);
      fwdHull.add(rightWing);
      // Torn outer right wingtip lying detached in grass beside wreck (shared parent group so stripe sits flush!)
      const detachedWing = new THREE.Group();
      detachedWing.position.set(0.25, 0.14, 4.10);
      detachedWing.rotation.set(0.08, -0.48, 0.12);
      box(1.32, 0.14, 1.68, 0, 0, 0, this.mats.aluminum, 0, 0, 0, detachedWing);
      box(1.38, 0.18, 0.42, 0, 0, 0.56, this.mats.planeStripe, 0, 0, 0, detachedWing);
      root.add(detachedWing);
      root.add(fwdHull);

      // Severed Rear Fuselage & Tall Stabilizer Fin rotated at impact angle
      const rearHull = new THREE.Group();
      rearHull.position.set(-2.35, 0.04, -0.28);
      rearHull.rotation.set(-0.04, 0.34, 0.11);
      box(2.35, 1.05, 1.24, 0, 0.68, 0, this.mats.aluminum, 0, 0, 0, rearHull);
      box(2.41, 0.22, 1.30, 0, 0.66, 0, this.mats.planeStripe, 0, 0, 0, rearHull);
      box(1.12, 1.46, 0.14, -0.82, 1.72, 0, this.mats.planeStripe, 0, 0, -0.24, rearHull);
      box(0.86, 0.12, 2.52, -0.85, 1.08, 0, this.mats.aluminum, 0, 0, 0.06, rearHull);
      root.add(rearHull);

      this.hasCrashPlane = true;
      this.crashPlaneId = p.id;
      this.smokeOrigin.set(p.x + 2.15, p.y + 0.95, p.z + 0.1);
      if (this.smokeParticles.length === 0) {
        const smGeo = this.getBoxGeo(0.42, 0.34, 0.42);
        for (let i = 0; i < 16; i++) {
          const sm = new THREE.Mesh(smGeo, this.mats.smoke);
          const seed = (i * 1.6180339) % 1;
          sm.userData.phase = i / 16;
          sm.userData.jitterX = (Math.sin(i * 4.3) * 0.5 + (seed - 0.5) * 0.4) * 0.85;
          sm.userData.jitterZ = (Math.cos(i * 3.7) * 0.5 + (seed - 0.5) * 0.3) * 0.85;
          sm.userData.rotSpeedX = (i % 2 === 0 ? 1 : -1) * (0.22 + seed * 0.25);
          sm.userData.rotSpeedY = (i % 3 === 0 ? -1 : 1) * (0.18 + seed * 0.22);
          sm.rotation.set(seed * 3.1, i * 0.9, seed * 1.7);
          this.group.add(sm);
          this.smokeParticles.push(sm);
        }
      } else {
        for (const sm of this.smokeParticles) sm.visible = true;
      }
    } else if (p.kind === 'skeleton') {
      if (p.meta === 'sitting_wall' || p.meta === 'slumped_wall') {
        const leanZ = p.meta === 'slumped_wall' ? 0.34 : 0.16;
        const leanX = p.meta === 'slumped_wall' ? 0.18 : 0.04;
        const sk = new THREE.Group();
        // Back/pelvis seated upright against -Z wall, legs splayed forward along +Z
        box(0.28, 0.10, 0.18, 0, 0.08, -0.02, this.mats.bone, 0, 0, 0, sk); // pelvis
        const torso = new THREE.Group();
        torso.position.set(0, 0.12, -0.06);
        torso.rotation.set(leanZ, 0, leanX);
        // Spine
        box(0.08, 0.48, 0.06, 0, 0.24, -0.02, this.mats.boneAged, 0, 0, 0, torso);
        // Ribs
        for (let r = 0; r < 5; r++) {
          const ry = 0.14 + r * 0.07;
          const rw = r === 2 ? 0.30 : r === 4 ? 0.22 : 0.27;
          box(rw, 0.036, 0.04, 0, ry, 0.03, this.mats.bone, 0, 0, 0, torso);
          box(0.034, 0.034, 0.12, -rw * 0.5, ry, 0.08, this.mats.boneAged, 0, 0, 0, torso);
          box(0.034, 0.034, 0.12, rw * 0.5, ry, 0.08, this.mats.boneAged, 0, 0, 0, torso);
        }
        box(0.06, 0.28, 0.035, 0, 0.29, 0.12, this.mats.boneAged, 0, 0, 0, torso); // sternum
        // Clavicles
        box(0.42, 0.04, 0.04, 0, 0.44, 0.02, this.mats.bone, 0, 0, 0, torso);
        // Skull drooping sideways/forward
        const skHead = new THREE.Group();
        skHead.position.set(p.meta === 'slumped_wall' ? 0.06 : 0.01, 0.58, 0.06);
        skHead.rotation.set(0.36, p.meta === 'slumped_wall' ? 0.42 : -0.18, p.meta === 'slumped_wall' ? 0.32 : 0.12);
        box(0.20, 0.19, 0.21, 0, 0.02, 0, this.mats.bone, 0, 0, 0, skHead);
        box(0.052, 0.046, 0.03, -0.05, 0.02, 0.10, this.mats.boneDark, 0, 0, 0, skHead);
        box(0.052, 0.046, 0.03, 0.05, 0.02, 0.10, this.mats.boneDark, 0, 0, 0, skHead);
        box(0.13, 0.045, 0.12, 0, -0.07, 0.05, this.mats.boneAged, 0, 0, 0, skHead);
        torso.add(skHead);
        // Arms resting limp at sides
        box(0.055, 0.30, 0.055, -0.22, 0.28, 0.05, this.mats.bone, 0.25, 0, 0.18, torso);
        box(0.048, 0.28, 0.048, -0.28, 0.08, 0.18, this.mats.boneAged, 0.85, 0, 0.25, torso);
        box(0.055, 0.30, 0.055, 0.22, 0.28, 0.05, this.mats.bone, 0.20, 0, -0.16, torso);
        box(0.048, 0.28, 0.048, 0.27, 0.08, 0.16, this.mats.boneAged, 0.78, 0, -0.22, torso);
        sk.add(torso);
        // Legs bent forward on ground
        box(0.07, 0.068, 0.38, -0.12, 0.08, 0.24, this.mats.bone, -0.08, 0.18, 0, sk);
        box(0.058, 0.056, 0.36, -0.19, 0.06, 0.56, this.mats.boneAged, 0.08, 0.24, 0, sk);
        box(0.07, 0.068, 0.38, 0.13, 0.08, 0.24, this.mats.bone, -0.12, -0.22, 0, sk);
        box(0.058, 0.056, 0.36, 0.22, 0.06, 0.55, this.mats.boneAged, 0.10, -0.28, 0, sk);
        // Tattered cloth scrap beneath seated skeleton
        box(0.42, 0.022, 0.36, 0, 0.012, 0.04, this.mats.pilotCloth, 0, 0.12, 0, sk);
        root.add(sk);
        mergeStaticGroupByMaterial(root, { minShadowExtent: 999 });
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) obj.castShadow = false;
        });
        return root;
      }
      // Strictly connected, anatomically joined ground skeleton at 32 texels/m world pixel scale
      // Every bone chain is parented/connected joint-to-joint (zero floating disconnected limbs!).
      const addJointChain = (
        x0: number,
        y0: number,
        z0: number,
        x1: number,
        y1: number,
        z1: number,
        thickX: number,
        thickY: number,
        mat: THREE.Material,
      ) => {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dy, dz);
        const mx = (x0 + x1) * 0.5;
        const my = (y0 + y1) * 0.5;
        const mz = (z0 + z1) * 0.5;
        const geo = this.getBoxGeo(thickX, thickY, len + 0.025);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(mx, my, mz);
        mesh.lookAt(x1, y1, z1);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        root.add(mesh);
      };

      // 1. Skull cleanly joined to cervical neck vertebrae at z = -0.62
      const skull = new THREE.Group();
      skull.position.set(0.0, 0.11, -0.71);
      skull.rotation.set(0.12, 0.24, 0.14);
      box(0.21, 0.19, 0.22, 0, 0.02, 0, this.mats.bone, 0, 0, 0, skull); // cranium
      box(0.18, 0.045, 0.06, 0, 0.06, 0.1, this.mats.bone, 0, 0, 0, skull); // brow ridge
      box(0.055, 0.048, 0.035, -0.052, 0.015, 0.105, this.mats.boneDark, 0, 0, 0, skull); // L eye socket
      box(0.055, 0.048, 0.035, 0.052, 0.015, 0.105, this.mats.boneDark, 0, 0, 0, skull); // R eye socket
      box(0.026, 0.042, 0.035, 0, -0.015, 0.108, this.mats.boneDark, 0, 0, 0, skull); // nasal cavity
      box(0.17, 0.04, 0.07, 0, -0.025, 0.085, this.mats.boneAged, 0, 0, 0, skull); // maxilla
      box(0.13, 0.04, 0.13, 0, -0.078, 0.055, this.mats.boneAged, 0, 0, 0, skull); // mandible
      root.add(skull);

      // 2. Continuous Vertebral Column connecting skull base (-0.64) directly into pelvis (+0.04)
      addJointChain(0, 0.075, -0.64, 0, 0.055, 0.04, 0.075, 0.06, this.mats.boneAged);
      for (let v = 0; v < 7; v++) {
        const vz = -0.56 + v * 0.092;
        box(0.09, 0.065, 0.055, 0, 0.058, vz, v % 2 === 0 ? this.mats.bone : this.mats.boneAged);
      }

      // 3. Connected Ribcage (5 paired ribs anchored directly into spine and joined by sternum)
      box(0.068, 0.035, 0.30, 0, 0.15, -0.34, this.mats.boneAged); // sternum
      for (let r = 0; r < 5; r++) {
        const rz = -0.48 + r * 0.068;
        const span = 0.15 + (r === 2 ? 0.024 : r === 1 || r === 3 ? 0.014 : -0.014);
        // Back rib strut from spine to side
        addJointChain(0, 0.055, rz, -span, 0.065, rz, 0.032, 0.032, this.mats.bone);
        addJointChain(0, 0.055, rz, span, 0.065, rz, 0.032, 0.032, this.mats.bone);
        // Side rib riser up to chest arch
        addJointChain(-span, 0.065, rz, -span * 0.92, 0.145, rz, 0.032, 0.032, this.mats.bone);
        addJointChain(span, 0.065, rz, span * 0.92, 0.145, rz, 0.032, 0.032, this.mats.bone);
        // Upper rib bridge directly into sternum
        addJointChain(-span * 0.92, 0.145, rz, 0, 0.15, rz, 0.03, 0.03, this.mats.bone);
        addJointChain(span * 0.92, 0.145, rz, 0, 0.15, rz, 0.03, 0.03, this.mats.bone);
      }

      // Clavicles connecting top of sternum directly to left & right shoulder sockets
      const lShoulder: [number, number, number] = [-0.21, 0.08, -0.52];
      const rShoulder: [number, number, number] = [0.21, 0.08, -0.52];
      addJointChain(0, 0.12, -0.51, lShoulder[0], lShoulder[1], lShoulder[2], 0.038, 0.038, this.mats.bone);
      addJointChain(0, 0.12, -0.51, rShoulder[0], rShoulder[1], rShoulder[2], 0.038, 0.038, this.mats.bone);
      box(0.068, 0.064, 0.068, lShoulder[0], lShoulder[1], lShoulder[2], this.mats.boneAged);
      box(0.068, 0.064, 0.068, rShoulder[0], rShoulder[1], rShoulder[2], this.mats.boneAged);

      // 4. Connected Pelvis (sacrum + hip sockets)
      box(0.28, 0.085, 0.14, 0, 0.065, 0.05, this.mats.bone);
      const lHip: [number, number, number] = [-0.13, 0.06, 0.08];
      const rHip: [number, number, number] = [0.13, 0.06, 0.08];
      box(0.075, 0.072, 0.075, lHip[0], lHip[1], lHip[2], this.mats.boneAged);
      box(0.075, 0.072, 0.075, rHip[0], rHip[1], rHip[2], this.mats.boneAged);

      // 5. Connected Arms: Shoulder -> Elbow -> Wrist -> Hand
      const lElbow: [number, number, number] = [-0.31, 0.048, -0.25];
      const lWrist: [number, number, number] = [-0.42, 0.036, 0.01];
      addJointChain(...lShoulder, ...lElbow, 0.056, 0.052, this.mats.bone);
      box(0.06, 0.055, 0.06, ...lElbow, this.mats.boneAged);
      addJointChain(...lElbow, ...lWrist, 0.048, 0.044, this.mats.boneAged);
      box(0.09, 0.028, 0.11, lWrist[0] - 0.03, 0.026, lWrist[2] + 0.05, this.mats.bone, 0, 0.35, 0);

      const rElbow: [number, number, number] = [0.33, 0.048, -0.27];
      const rWrist: [number, number, number] = [0.41, 0.036, -0.01];
      addJointChain(...rShoulder, ...rElbow, 0.056, 0.052, this.mats.bone);
      box(0.06, 0.055, 0.06, ...rElbow, this.mats.boneAged);
      addJointChain(...rElbow, ...rWrist, 0.048, 0.044, this.mats.boneAged);
      box(0.09, 0.028, 0.11, rWrist[0] + 0.02, 0.026, rWrist[2] + 0.05, this.mats.bone, 0, -0.25, 0);

      // 6. Connected Legs: Hip -> Knee -> Ankle -> Foot
      const lKnee: [number, number, number] = [-0.18, 0.054, 0.45];
      const lAnkle: [number, number, number] = [-0.16, 0.044, 0.80];
      addJointChain(...lHip, ...lKnee, 0.068, 0.062, this.mats.bone);
      box(0.068, 0.062, 0.068, ...lKnee, this.mats.boneAged);
      addJointChain(...lKnee, ...lAnkle, 0.056, 0.052, this.mats.bone);
      box(0.088, 0.05, 0.15, lAnkle[0] - 0.01, 0.042, lAnkle[2] + 0.06, this.mats.boneAged, 0.14, 0.16, 0);

      const rKnee: [number, number, number] = [0.21, 0.054, 0.44];
      const rAnkle: [number, number, number] = [0.26, 0.044, 0.79];
      addJointChain(...rHip, ...rKnee, 0.068, 0.062, this.mats.bone);
      box(0.068, 0.062, 0.068, ...rKnee, this.mats.boneAged);
      addJointChain(...rKnee, ...rAnkle, 0.056, 0.052, this.mats.bone);
      box(0.088, 0.05, 0.15, rAnkle[0] + 0.02, 0.042, rAnkle[2] + 0.06, this.mats.boneAged, 0.16, -0.22, 0);

      // 7. Tattered weathered bush-pilot jacket scraps & cracked aviator goggles beside skull
      box(0.42, 0.024, 0.44, 0.0, 0.014, -0.34, this.mats.pilotCloth, 0, 0.08, 0);
      box(0.13, 0.04, 0.05, 0.22, 0.028, -0.71, this.mats.goggleBrass, 0, 0.45, 0);
      // Disable shadow casting on tiny skeleton bone struts, joints & goggles
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) obj.castShadow = false;
      });
    } else if (p.kind === 'corpse_survivor' || p.kind === 'corpse_worker') {
      const isWorker = p.kind === 'corpse_worker';
      const hashSeed = Math.abs(Math.round(p.x * 37 + p.z * 73));
      // 5 distinct grounded Wyoming dead-body variants matching raider/town NPC pixel-art style!
      const variant = isWorker ? 4 : hashSeed % 4;
      // 0: Town survivor (flannel + jeans + backpack)
      // 1: Raider (camo/olive vest + combat pants + dark bandana)
      // 2: Medic (slate scrubs/jacket + trauma pouch + pale cross badge)
      // 3: Hiker (rust parka + cargo pants + canvas pack)
      // 4: Road worker (hi-vis orange/amber jacket + reflective strips + knocked-off hard hat)
      const makeCorpseTexMat = (
        baseHex: number,
        pattern: 'skin' | 'face' | 'flannel' | 'camo' | 'hivis' | 'denim' | 'gear',
        roughness = 0.9,
      ): THREE.MeshStandardMaterial => {
        const key = `corpse_${pattern}_${baseHex.toString(16)}`;
        const cache = (this as unknown as { corpseMatCache?: Map<string, THREE.MeshStandardMaterial> }).corpseMatCache
          ?? ((this as unknown as { corpseMatCache: Map<string, THREE.MeshStandardMaterial> }).corpseMatCache = new Map());
        const existing = cache.get(key);
        if (existing) return existing;
        const c = document.createElement('canvas');
        c.width = 16;
        c.height = 16;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          const br = (baseHex >> 16) & 255;
          const bg = (baseHex >> 8) & 255;
          const bb = baseHex & 255;
          const pxHash = (x: number, y: number, s: number) => {
            let n = (x * 374761 + y * 668265 + s * 9173) | 0;
            n = Math.imul(n ^ (n >>> 13), 1274126177);
            return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
          };
          for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
              const n = pxHash(x, y, baseHex & 255);
              let r = br + Math.floor((n - 0.5) * 24);
              let g = bg + Math.floor((n - 0.5) * 24);
              let b = bb + Math.floor((n - 0.5) * 24);
              if (pattern === 'face') {
                const bx = x >> 1;
                const by = y >> 1;
                if (by < 2 || (by === 2 && (bx === 0 || bx === 7))) { r = 56; g = 44; b = 36; }
                else if (by === 3 && (bx === 1 || bx === 2 || bx === 5 || bx === 6)) { r = 36; g = 30; b = 30; }
                else if (by === 6 && bx >= 2 && bx <= 5) { r = 68; g = 42; b = 42; }
              } else if (pattern === 'flannel') {
                if (x % 4 === 0 || y % 4 === 0) { r -= 30; g -= 28; b -= 26; }
                else if (x % 4 === 2 && y % 4 === 2) { r += 20; g += 14; b += 12; }
                if (y > 10 && n > 0.78) { r = 78; g = 22; b = 20; }
              } else if (pattern === 'camo') {
                const blob = pxHash(x >> 1, y >> 1, 91);
                if (blob < 0.36) { r -= 26; g -= 22; b -= 18; }
                else if (blob > 0.74) { r += 18; g += 16; b += 10; }
              } else if (pattern === 'hivis') {
                if (y === 5 || y === 6 || y === 11 || y === 12) { r = 216; g = 220; b = 148; }
                else if (y > 10 && n > 0.8) { r = 76; g = 24; b = 20; }
              } else if (pattern === 'denim') {
                if (((x + y) & 3) === 0) { r += 10; g += 10; b += 12; }
                if (y >= 11) { r = 68; g = 56; b = 44; }
              } else if (pattern === 'gear') {
                if (y % 4 === 1) { r -= 18; g -= 18; b -= 18; }
                if (n > 0.88) { r += 28; g += 26; b += 22; }
              }
              ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, r))},${Math.max(0, Math.min(255, g))},${Math.max(0, Math.min(255, b))})`;
              ctx.fillRect(x, y, 1, 1);
            }
          }
        }
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.anisotropy = 1;
        const mat = new THREE.MeshStandardMaterial({ map: tex, roughness, metalness: pattern === 'gear' ? 0.14 : 0.02 });
        cache.set(key, mat);
        return mat;
      };

      const skinHex = variant === 1 ? 0xb49f90 : 0xbaa89c;
      const skinMat = makeCorpseTexMat(skinHex, 'skin', 0.9);
      const faceMat = makeCorpseTexMat(skinHex, 'face', 0.88);
      const shirtSpecs: Array<[number, 'flannel' | 'camo' | 'hivis']> = [
        [0x6e433a, 'flannel'], // town survivor flannel
        [0x4f5642, 'camo'],    // raider olive/camo
        [0x4a6b78, 'flannel'], // clinic medic slate
        [0x7c5439, 'flannel'], // hiker rust jacket
        [0xb96a26, 'hivis'],   // road worker hi-vis
      ];
      const [shirtHex, shirtPat] = shirtSpecs[variant];
      const pantsHex = variant === 1 ? 0x3b3d35 : variant === 2 ? 0x38434e : variant === 4 ? 0x383430 : 0x3b4d62;
      const jacketMat = makeCorpseTexMat(shirtHex, shirtPat, 0.92);
      const pantsMat = makeCorpseTexMat(pantsHex, 'denim', 0.94);
      const gearMat = makeCorpseTexMat(variant === 1 ? 0x3c4036 : variant === 4 ? 0xd2a434 : 0x5c4c38, 'gear', variant === 4 ? 0.56 : 0.85);
      const bootMat = makeCorpseTexMat(0x2d221b, 'gear', 0.88);
      const hairMat = makeCorpseTexMat(hashSeed % 2 === 0 ? 0x3c2c22 : 0x5d4736, 'gear', 0.95);
      const headMats = [skinMat, skinMat, hairMat, skinMat, faceMat, skinMat];

      // Pixelated blood pool around corpse (~65% chance, or always on bloody/abandoned town corpses)
      const isSeatedPose = p.meta === 'sitting_wall' || p.meta === 'slumped_wall';
      if ((p.meta === 'bloody' || isSeatedPose || hashSeed % 10 < 6) && typeof document !== 'undefined') {
        const puddlePool = getSharedBloodPuddlePool();
        const puddleMat = puddlePool.mats[hashSeed % puddlePool.mats.length];
        const puddle = new THREE.Mesh(puddlePool.geo, puddleMat);
        const sX = 1.25 + (hashSeed % 4) * 0.18;
        const sZ = 1.2 + ((hashSeed >> 1) % 4) * 0.16;
        puddle.scale.set(sX, sZ, 1);
        puddle.rotation.x = -Math.PI / 2;
        puddle.rotation.z = (hashSeed % 12) * 0.52;
        puddle.position.set(((hashSeed % 5) - 2) * 0.06, 0.015, isSeatedPose ? 0.12 : -0.3 + ((hashSeed % 3) - 1) * 0.12);
        root.add(puddle);
      }

      // Articulated NPC/raider-proportion corpse: lying flat OR seated/slumped against walls!
      const poseSide = hashSeed % 2 === 0 ? 1 : -1;
      const faceUp = hashSeed % 3 === 0;
      const bodyGroup = new THREE.Group();
      if (isSeatedPose) {
        const slumped = p.meta === 'slumped_wall';
        bodyGroup.position.set(0, 0.16, -0.18);
        bodyGroup.rotation.set(slumped ? -0.34 : -0.18, slumped ? poseSide * 0.16 : 0, slumped ? poseSide * 0.24 : poseSide * 0.06);
      } else if (faceUp) {
        bodyGroup.rotation.set(-Math.PI * 0.5 + 0.06, (hashSeed % 5 - 2) * 0.1, poseSide * 0.14);
        bodyGroup.position.set(0, 0.12, 0.14);
      } else {
        bodyGroup.rotation.set(Math.PI * 0.5 - 0.06, (hashSeed % 5 - 2) * 0.12, poseSide * 0.22);
        bodyGroup.position.set(0, 0.13, -0.14);
      }
      root.add(bodyGroup);

      const addLimb = (w: number, h: number, d: number, px: number, py: number, pz: number, mat: THREE.Material | THREE.Material[], rx = 0, ry = 0, rz = 0) => {
        const m = new THREE.Mesh(this.getBoxGeo(w, h, d), mat);
        m.position.set(px, py, pz);
        m.rotation.set(rx, ry, rz);
        m.castShadow = false;
        bodyGroup.add(m);
        return m;
      };

      // Pelvis & Torso matching NPC / Raider silhouette (0.41x0.48x0.23 torso, 0.25 head)
      addLimb(0.36, 0.16, 0.22, 0, -0.06, 0, pantsMat, 0.05, poseSide * 0.12, poseSide * 0.06);
      addLimb(0.41, 0.48, 0.23, 0, 0.24, 0, jacketMat, -0.04, -poseSide * 0.1, poseSide * 0.05);
      // Head with world-scaled pixel-art face
      const headMesh = new THREE.Mesh(this.getBoxGeo(0.25, 0.25, 0.25), headMats);
      headMesh.position.set(0.02 * poseSide, 0.61, isSeatedPose ? 0.06 : 0.01);
      headMesh.rotation.set(
        isSeatedPose ? 0.48 : faceUp ? -0.22 : 0.18,
        poseSide * (isSeatedPose ? 0.28 : 0.52),
        -poseSide * (isSeatedPose ? 0.34 : 0.2),
      );
      headMesh.castShadow = false;
      bodyGroup.add(headMesh);

      // Variant gear (backpack / tactical vest / knocked-off hard hat / trauma pouch)
      if (variant === 0 || variant === 3) {
        addLimb(0.29, 0.34, 0.13, 0, 0.24, -0.17, gearMat);
      } else if (variant === 1) {
        addLimb(0.44, 0.38, 0.27, 0, 0.25, 0, gearMat);
        box(0.27, 0.14, 0.27, 0.36 * poseSide, 0.07, isSeatedPose ? 0.38 : -0.7, gearMat, 0.14, 0.4, -0.22 * poseSide);
      } else if (variant === 2) {
        const medRed = makeCorpseTexMat(0x9f2826, 'gear', 0.8);
        addLimb(0.22, 0.18, 0.12, 0.2, 0.06, 0.12, medRed);
      } else if (variant === 4) {
        box(0.26, 0.13, 0.28, 0.34 * poseSide, 0.065, isSeatedPose ? 0.4 : -0.68, gearMat, 0.18, 0.4 * poseSide, -0.22 * poseSide);
      }

      if (isSeatedPose) {
        // Hanging/resting arms slumped onto knees & ground
        addLimb(0.13, 0.46, 0.13, -0.25, 0.14, 0.08, jacketMat, -0.35, 0, -0.16);
        addLimb(0.11, 0.12, 0.11, -0.29, -0.06, 0.22, skinMat);
        addLimb(0.13, 0.46, 0.13, 0.25, 0.14, 0.07, jacketMat, -0.28, 0, 0.22);
        addLimb(0.11, 0.12, 0.11, 0.31, -0.06, 0.20, skinMat);
        // Legs bent forward flat along floor from wall
        addLimb(0.16, 0.16, 0.56, -0.13, -0.08, 0.30, pantsMat, 0.08, 0.14, 0);
        addLimb(0.15, 0.18, 0.15, -0.17, -0.06, 0.62, bootMat, 0.18, 0.18, 0);
        addLimb(0.16, 0.16, 0.56, 0.14, -0.08, 0.30, pantsMat, 0.08, -0.22, 0);
        addLimb(0.15, 0.18, 0.15, 0.21, -0.06, 0.61, bootMat, 0.18, -0.24, 0);
      } else {
        // Sprawled arms & hands
        addLimb(0.13, 0.48, 0.13, -0.28, 0.26, 0.02, jacketMat, 0.2 * poseSide, 0, -0.58);
        addLimb(0.11, 0.12, 0.11, -0.42, 0.06, 0.06, skinMat);
        addLimb(0.13, 0.48, 0.13, 0.28, 0.22, 0.02, jacketMat, -0.18 * poseSide, 0, 0.72);
        addLimb(0.11, 0.12, 0.11, 0.44, 0.04, 0.04, skinMat);
        // Twisted legs & boots
        addLimb(0.16, 0.56, 0.16, -0.11, -0.39, 0, pantsMat, 0.06, 0, -0.14);
        addLimb(0.15, 0.16, 0.2, -0.15, -0.72, 0.04, bootMat);
        addLimb(0.16, 0.56, 0.16, 0.12, -0.39, 0, pantsMat, -0.1, 0, 0.22);
        addLimb(0.15, 0.16, 0.2, 0.19, -0.71, 0.05, bootMat);
      }
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) obj.castShadow = false;
      });
    } else if (p.kind === 'canvas_tent') {
      // Crisp world-space non-stretched pixel-art tent textures (32 px/m, NearestFilter!)
      const styleRaw = p.meta || 'aframe_olive';
      const isTorn = styleRaw === 'aframe_torn';
      const isTan = styleRaw === 'aframe_tan';
      const isPup = styleRaw === 'pup_dome';
      const isLeanTo = styleRaw === 'leanto_tarp';
      const tentCache = (this as unknown as { tentMatCache?: Map<string, THREE.MeshStandardMaterial> }).tentMatCache
        ?? ((this as unknown as { tentMatCache: Map<string, THREE.MeshStandardMaterial> }).tentMatCache = new Map());

      const getTentMat = (variantKey: string, baseHex: number, tornHoles: boolean): THREE.MeshStandardMaterial => {
        const hit = tentCache.get(variantKey);
        if (hit) return hit;
        const c = document.createElement('canvas');
        c.width = 32;
        c.height = 32;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          const br = (baseHex >> 16) & 255;
          const bg = (baseHex >> 8) & 255;
          const bb = baseHex & 255;
          const h2 = (x: number, y: number, s: number) => {
            let n = (x * 374761 + y * 668265 + s * 9173) | 0;
            n = Math.imul(n ^ (n >>> 13), 1274126177);
            return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
          };
          for (let y = 0; y < 32; y++) {
            for (let x = 0; x < 32; x++) {
              // Ragged alpha-cutout see-through holes on torn tents!
              if (tornHoles) {
                const hole1 = Math.hypot((x - 10) * 1.1, y - 14) + (h2(x, y, 17) - 0.5) * 3.4 < 4.4;
                const hole2 = Math.hypot(x - 23, (y - 22) * 1.2) + (h2(x, y, 29) - 0.5) * 3.0 < 3.8;
                const ripEdge = y >= 27 && h2(x, 3, 51) > 0.42;
                const gash = Math.abs((x - 16) + (y - 9) * 0.4) < 1.35 && y > 4 && y < 14;
                if (hole1 || hole2 || ripEdge || gash) {
                  continue; // Leave pixel fully transparent so players see right through!
                }
              }
              const n = h2(x, y, baseHex & 255);
              let r = br + Math.floor((n - 0.5) * 20);
              let g = bg + Math.floor((n - 0.5) * 20);
              let b = bb + Math.floor((n - 0.5) * 18);
              // Woven canvas seam ribs
              if (x % 8 === 0 || y % 12 === 0) { r -= 16; g -= 16; b -= 14; }
              // Bottom dirt/mud grime splash
              if (y > 24 && h2(x, y, 77) > 0.3) { r -= 24; g -= 22; b -= 20; }
              // Blood/rust stain & stitched patch on torn raider tarp
              if (tornHoles && x >= 19 && x <= 25 && y >= 6 && y <= 12) {
                r = 88; g = 74; b = 56;
                if (x === 19 || x === 25 || y === 6 || y === 12) { r = 42; g = 34; b = 28; }
              }
              if (tornHoles && h2(x >> 1, y >> 1, 131) > 0.87 && y > 10) {
                r = 92; g = 30; b = 26;
              }
              ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, r))},${Math.max(0, Math.min(255, g))},${Math.max(0, Math.min(255, b))})`;
              ctx.fillRect(x, y, 1, 1);
            }
          }
        }
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.anisotropy = 1;
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.94,
          metalness: 0.02,
          alphaTest: tornHoles ? 0.5 : 0,
          side: tornHoles ? THREE.DoubleSide : THREE.FrontSide,
        });
        tentCache.set(variantKey, mat);
        return mat;
      };

      const worldBox = (w: number, h: number, d: number, px: number, py: number, pz: number, mat: THREE.Material, rx = 0, ry = 0, rz = 0) => {
        const g = this.getUnitBoxGeo(w, h, d);
        const m = new THREE.Mesh(g, mat);
        m.position.set(px, py, pz);
        m.rotation.set(rx, ry, rz);
        m.castShadow = true;
        m.receiveShadow = true;
        root.add(m);
        return m;
      };

      const fabricMat = isTorn
        ? getTentMat('torn_canvas', 0x5c5142, true)
        : isTan
          ? getTentMat('tan_canvas', 0x9b8862, false)
          : isLeanTo
            ? getTentMat('tarp_canvas', 0x45606e, false)
            : getTentMat('olive_canvas', 0x5a684e, false);

      if (isLeanTo) {
        // Slanted survival tarp lean-to shelter with twin front poles & taut guy-lines
        box(0.08, 1.48, 0.08, -1.12, 0.74, 0.92, this.mats.tentPole);
        box(0.08, 1.48, 0.08, 1.12, 0.74, 0.92, this.mats.tentPole);
        box(2.38, 0.08, 0.08, 0, 1.48, 0.92, this.mats.tentPole);
        worldBox(2.36, 0.06, 2.28, 0, 0.86, 0.0, fabricMat, 0.56, 0, 0);
        worldBox(2.22, 0.04, 1.98, 0, 0.02, -0.05, this.mats.tentTrim);
        for (const sx of [-1.05, 1.05]) {
          box(0.055, 0.22, 0.055, sx, 0.09, -1.12, this.mats.tentPole, -0.25, 0, 0);
          box(0.025, 0.025, 0.86, sx * 1.12, 0.72, 1.32, this.mats.boneAged, 0.92, 0, 0).castShadow = false;
        }
      } else if (isPup) {
        // Low-profile rounded pup/dome expedition tent with curved side walls & proper gable back
        box(0.07, 1.24, 0.07, 0, 0.62, -1.16, this.mats.tentPole);
        box(0.07, 1.24, 0.07, 0, 0.62, 1.16, this.mats.tentPole);
        box(0.08, 0.08, 2.44, 0, 1.22, 0, this.mats.tentPole);
        // Upper roof slope & steeper lower skirt walls
        worldBox(0.06, 1.02, 2.38, -0.39, 1.02, 0, fabricMat, 0, 0, -1.02);
        worldBox(0.06, 1.02, 2.38, 0.39, 1.02, 0, fabricMat, 0, 0, 1.02);
        worldBox(0.06, 0.88, 2.38, -0.92, 0.42, 0, fabricMat, 0, 0, -0.32);
        worldBox(0.06, 0.88, 2.38, 0.92, 0.42, 0, fabricMat, 0, 0, 0.32);
        // Flush polygonal rear tent gable (zero blocky overhangs!)
        {
          const shape = new THREE.Shape();
          shape.moveTo(-1.02, 0);
          shape.lineTo(1.02, 0);
          shape.lineTo(0.76, 0.82);
          shape.lineTo(0, 1.22);
          shape.lineTo(-0.76, 0.82);
          shape.closePath();
          const gableKey = 'dome_1.02_1.22_0.06';
          let gableGeo = this.tentGableGeoCache.get(gableKey);
          if (!gableGeo) {
            gableGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false });
            const gPos = gableGeo.getAttribute('position') as THREE.BufferAttribute;
            const gUv = gableGeo.getAttribute('uv') as THREE.BufferAttribute;
            for (let vi = 0; vi < gPos.count; vi++) {
              gUv.setXY(vi, (gPos.getX(vi) + 1.02) / 2.04, gPos.getY(vi) / 1.22);
            }
            gUv.needsUpdate = true;
            this.tentGableGeoCache.set(gableKey, gableGeo);
          }
          const gable = new THREE.Mesh(gableGeo, fabricMat);
          gable.position.set(0, 0, -1.19);
          gable.castShadow = true;
          gable.receiveShadow = true;
          root.add(gable);
        }
        worldBox(2.08, 0.04, 2.36, 0, 0.02, 0, this.mats.tentTrim).castShadow = false;
        box(0.16, 1.12, 0.12, -0.82, 0.56, 1.16, this.mats.tentTrim, 0, 0, -0.2);
        box(0.16, 1.12, 0.12, 0.82, 0.56, 1.16, this.mats.tentTrim, 0, 0, 0.2);
      } else {
        // Upgraded A-Frame Canvas Tent (clean olive, faded tan, OR torn see-through alpha-cutout holes!)
        box(0.08, 1.56, 0.08, 0, 0.78, -1.19, this.mats.tentPole);
        box(0.08, 1.56, 0.08, 0, 0.78, 1.25, this.mats.tentPole);
        box(0.09, 0.09, 2.66, 0, 1.54, 0, this.mats.tentPole);
        // Non-stretched world-UV canvas roof walls
        worldBox(0.07, 1.88, 2.62, -0.66, 0.80, 0, fabricMat, 0, 0, -0.64);
        worldBox(0.07, 1.88, 2.62, 0.66, 0.80, 0, fabricMat, 0, 0, 0.64);
        // True triangular A-frame gable back panel tucked cleanly flush beneath roof eaves!
        {
          const halfBase = 1.16;
          const ridgeH = 1.54;
          const shape = new THREE.Shape();
          shape.moveTo(-halfBase, 0);
          shape.lineTo(halfBase, 0);
          shape.lineTo(0, ridgeH);
          shape.closePath();
          const gableKey = `aframe_${halfBase}_${ridgeH}_0.065`;
          let gableGeo = this.tentGableGeoCache.get(gableKey);
          if (!gableGeo) {
            gableGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.065, bevelEnabled: false });
            const gPos = gableGeo.getAttribute('position') as THREE.BufferAttribute;
            const gUv = gableGeo.getAttribute('uv') as THREE.BufferAttribute;
            for (let vi = 0; vi < gPos.count; vi++) {
              gUv.setXY(vi, (gPos.getX(vi) + halfBase) / (halfBase * 2), gPos.getY(vi) / ridgeH);
            }
            gUv.needsUpdate = true;
            this.tentGableGeoCache.set(gableKey, gableGeo);
          }
          const gable = new THREE.Mesh(gableGeo, fabricMat);
          gable.position.set(0, 0, -1.27);
          gable.castShadow = true;
          gable.receiveShadow = true;
          root.add(gable);
        }
        // Subtle stitched rear center seam pole trim
        box(0.05, 1.50, 0.03, 0, 0.75, -1.28, this.mats.tentTrim).castShadow = false;
        // Rolled entrance flaps + tie-back straps + ground tarp
        box(0.18, 1.48, 0.14, -0.96, 0.74, 1.26, this.mats.tentTrim, 0, 0, -0.22);
        box(0.18, 1.48, 0.14, 0.96, 0.74, 1.26, this.mats.tentTrim, 0, 0, 0.22);
        box(0.22, 0.06, 0.18, -0.96, 0.62, 1.26, this.mats.pilotCloth, 0, 0, -0.22);
        box(0.22, 0.06, 0.18, 0.96, 0.62, 1.26, this.mats.pilotCloth, 0, 0, 0.22);
        worldBox(2.14, 0.04, 2.52, 0, 0.02, 0, this.mats.tentTrim).castShadow = false;
        // Tensioned guy-lines & driven tent pegs
        for (const sx of [-1, 1]) {
          for (const sz of [-0.96, 0.96]) {
            box(0.025, 0.025, 0.78, sx * 1.18, 0.38, sz, this.mats.boneAged, 0, sx * 0.15, sx * 0.76).castShadow = false;
            box(0.055, 0.20, 0.055, sx * 1.46, 0.09, sz, this.mats.tentPole, 0, 0, sx * -0.28);
          }
        }
        box(0.025, 1.54, 0.025, 0, 0.72, 1.72, this.mats.boneAged, -0.58, 0, 0).castShadow = false;
        box(0.055, 0.22, 0.055, 0, 0.09, 2.16, this.mats.tentPole, 0.25, 0, 0);
      }
    } else if (p.kind === 'head_on_stake') {
      // Violent Raider Camp marker: Survivor head impaled on a blood-stained sharpened stake!
      // Reuses the EXACT same 16×16 corpse head texture pipeline as dead bodies (zero stretching!).
      const seed = Math.abs(Math.round(p.x * 19 + p.z * 37));
      const variant = Math.abs(parseInt(p.meta || String(seed), 10) || 0) % 5;
      const cache = (this as unknown as { corpseMatCache?: Map<string, THREE.MeshStandardMaterial> }).corpseMatCache
        ?? ((this as unknown as { corpseMatCache: Map<string, THREE.MeshStandardMaterial> }).corpseMatCache = new Map());

      const makeHeadTexMat = (baseHex: number, pattern: 'skin' | 'face' | 'hair' | 'blood'): THREE.MeshStandardMaterial => {
        const key = pattern === 'blood' ? 'stake_blood' : `corpse_${pattern === 'hair' ? 'gear' : pattern}_${baseHex.toString(16)}`;
        const hit = cache.get(key);
        if (hit) return hit;
        const c = document.createElement('canvas');
        c.width = 16;
        c.height = 16;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          const br = (baseHex >> 16) & 255;
          const bg = (baseHex >> 8) & 255;
          const bb = baseHex & 255;
          const h2 = (x: number, y: number, s: number) => {
            let n = (x * 374761 + y * 668265 + s * 9173) | 0;
            n = Math.imul(n ^ (n >>> 13), 1274126177);
            return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
          };
          for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
              const n = h2(x, y, baseHex & 255);
              let r = br + Math.floor((n - 0.5) * 24);
              let g = bg + Math.floor((n - 0.5) * 24);
              let b = bb + Math.floor((n - 0.5) * 24);
              if (pattern === 'face') {
                const bx = x >> 1;
                const by = y >> 1;
                if (by < 2 || (by === 2 && (bx === 0 || bx === 7))) { r = 56; g = 44; b = 36; }
                else if (by === 3 && (bx === 1 || bx === 2 || bx === 5 || bx === 6)) { r = 36; g = 30; b = 30; }
                else if (by === 6 && bx >= 2 && bx <= 5) { r = 68; g = 42; b = 42; }
              } else if (pattern === 'hair') {
                if (y % 4 === 1) { r -= 18; g -= 18; b -= 18; }
                if (n > 0.88) { r += 28; g += 26; b += 22; }
              } else if (pattern === 'blood') {
                r = 96 + Math.floor(n * 30);
                g = 14 + Math.floor(n * 10);
                b = 12 + Math.floor(n * 10);
              }
              ctx.fillStyle = `rgb(${Math.max(0, Math.min(255, r))},${Math.max(0, Math.min(255, g))},${Math.max(0, Math.min(255, b))})`;
              ctx.fillRect(x, y, 1, 1);
            }
          }
        }
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: pattern === 'blood' ? 0.42 : 0.9, metalness: 0.02 });
        cache.set(key, mat);
        return mat;
      };

      // Crooked sharpened wooden pole + stone brace at base
      const tiltX = ((seed % 5) - 2) * 0.05;
      const tiltZ = (((seed >> 2) % 5) - 2) * 0.05;
      const poleGrp = new THREE.Group();
      poleGrp.rotation.set(tiltX, 0, tiltZ);
      box(0.08, 1.56, 0.08, 0, 0.78, 0, this.mats.tentPole, 0, 0, 0, poleGrp);
      box(0.06, 0.22, 0.06, 0, 1.66, 0, this.mats.tentPole, 0, 0.7, 0, poleGrp);
      // Crimson dried blood streaks just beneath impaled head
      const bloodMat = makeHeadTexMat(0x6e1210, 'blood');
      box(0.09, 0.24, 0.09, 0, 1.24, 0, bloodMat, 0, 0, 0, poleGrp);
      box(0.28, 0.08, 0.28, 0, 0.04, 0, this.mats.riverStone, 0, 0.4, 0, poleGrp);
      // Exact corpse head cube (0.25x0.25x0.25) with dead body pixel face/skin/hair!
      const skinHex = variant === 1 ? 0xb49f90 : 0xbaa89c;
      const skinMat = makeHeadTexMat(skinHex, 'skin');
      const faceMat = makeHeadTexMat(skinHex, 'face');
      const hairMat = makeHeadTexMat(seed % 2 === 0 ? 0x3c2c22 : 0x5d4736, 'hair');
      const headMats = [skinMat, skinMat, hairMat, skinMat, faceMat, skinMat];
      const head = new THREE.Mesh(this.getBoxGeo(0.25, 0.25, 0.25), headMats);
      head.position.set(0, 1.48, 0);
      head.rotation.set(0.24 + (seed % 3) * 0.05, ((seed % 7) - 3) * 0.14, (seed % 2 === 0 ? 1 : -1) * 0.12);
      head.castShadow = true;
      poleGrp.add(head);
      // Splatter puddle around stake base
      const puddlePool = getSharedBloodPuddlePool();
      const puddle = new THREE.Mesh(puddlePool.geo, puddlePool.mats[seed % puddlePool.mats.length]);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(0, 0.02, 0);
      puddle.scale.set(0.68, 0.68, 1);
      root.add(puddle);
      root.add(poleGrp);
    } else if (p.kind === 'barbed_wire') {
      // Dirty rusted barbed wire cheval-de-frise barrier (zero stretched textures!)
      const wireCache = (this as unknown as { wireMat?: THREE.MeshStandardMaterial }).wireMat;
      let wireMat = wireCache;
      if (!wireMat) {
        const c = document.createElement('canvas');
        c.width = 32;
        c.height = 16;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, 32, 16);
          ctx.fillStyle = '#4e3e34';
          // Horizontal twisted wire strands + crisp pixel barbs
          for (let x = 0; x < 32; x++) {
            const y1 = 4 + Math.round(Math.sin(x * 0.78) * 1.4);
            const y2 = 11 + Math.round(Math.cos(x * 0.78) * 1.4);
            ctx.fillStyle = x % 3 === 0 ? '#6e452b' : '#3a3430';
            ctx.fillRect(x, y1, 1, 1);
            ctx.fillRect(x, y2, 1, 1);
            if (x % 6 === 2) {
              // Razor barb cross
              ctx.fillStyle = '#8b8e92';
              ctx.fillRect(x - 1, y1 - 1, 3, 1);
              ctx.fillRect(x, y1 - 2, 1, 4);
              ctx.fillRect(x - 1, y2 - 1, 3, 1);
              ctx.fillRect(x, y2 - 2, 1, 4);
            }
          }
        }
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(2, 1);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        wireMat = new THREE.MeshStandardMaterial({
          map: tex,
          alphaTest: 0.5,
          side: THREE.DoubleSide,
          roughness: 0.72,
          metalness: 0.45,
        });
        (this as unknown as { wireMat: THREE.MeshStandardMaterial }).wireMat = wireMat;
      }
      // Crossed weathered timber X-stakes at each end
      for (const sx of [-0.95, 0.95]) {
        box(0.08, 1.05, 0.08, sx, 0.46, 0, this.mats.tentPole, 0.52, 0, 0);
        box(0.08, 1.05, 0.08, sx, 0.46, 0, this.mats.tentPole, -0.52, 0, 0);
      }
      box(2.04, 0.07, 0.07, 0, 0.46, 0, this.mats.tentPole);
      // Crossed crisp pixel barbed-wire strips (front/back/top planes so visible from all angles!)
      const wireGeo = new THREE.PlaneGeometry(2.0, 0.62);
      const wFront = new THREE.Mesh(wireGeo, wireMat);
      wFront.position.set(0, 0.52, 0.22);
      wFront.rotation.x = -0.35;
      root.add(wFront);
      const wBack = new THREE.Mesh(wireGeo, wireMat);
      wBack.position.set(0, 0.52, -0.22);
      wBack.rotation.x = 0.35;
      root.add(wBack);
      const wTop = new THREE.Mesh(wireGeo, wireMat);
      wTop.position.set(0, 0.78, 0);
      wTop.rotation.x = 0.05;
      root.add(wTop);
    } else if (p.kind === 'broken_ambulance') {
      const charred = p.meta === 'charred';
      const rusted = !charred && p.meta === 'rusted';
      const wRad = 0.34;
      const trackZ = 0.90;
      let ambRustedWhite = this.paintMatCache.get('ambulance_white_rusted');
      if (rusted && !ambRustedWhite) {
        ambRustedWhite = makeRustedAutoPaintMat(0xd5d4ca, 419);
        this.paintMatCache.set('ambulance_white_rusted', ambRustedWhite);
      }
      let ambRustedRed = this.paintMatCache.get('ambulance_red_rusted');
      if (rusted && !ambRustedRed) {
        ambRustedRed = makeRustedAutoPaintMat(0x9e2525, 733);
        this.paintMatCache.set('ambulance_red_rusted', ambRustedRed);
      }
      const shellWhite = charred ? this.mats.charredSteel : rusted ? ambRustedWhite! : this.mats.ambulanceWhite;
      const shellRed = charred ? this.mats.charredTrim : rusted ? ambRustedRed! : this.mats.ambulanceRed;
      const trimChrome = charred ? this.mats.charredTrim : rusted ? this.mats.pickupRust : this.mats.chrome;
      const darkFrame = charred ? this.mats.charredTrim : rusted ? this.mats.pickupRust : this.mats.chassisDark;
      if (charred) {
        root.rotation.z = 0.06;
        root.position.y -= 0.06;
      }
      // Solid undercarriage frame & connected axles
      box(4.25, 0.18, 1.56, 0.0, 0.42, 0, darkFrame);
      addAxle(-1.32, wRad, trackZ * 2);
      addAxle(1.36, wRad, trackZ * 2);
      // Grounded dual-rear & front wheels
      addWheel(-1.32, -trackZ, wRad, 0.32);
      addWheel(-1.32, trackZ, wRad, 0.32);
      addWheel(1.36, -trackZ, wRad, 0.26);
      addWheel(1.36, trackZ, wRad, 0.26);
      // Lower skirt & rear step bumper
      box(2.68, 0.22, 1.94, -0.78, 0.62, 0, darkFrame);
      box(0.24, 0.16, 1.98, -2.20, 0.48, 0, trimChrome);
      // Patient module box
      box(2.64, 1.48, 1.98, -0.78, 1.46, 0, shellWhite);
      // Crisp crimson emergency side stripes & rear band (scorched if exploded)
      box(2.68, 0.22, 2.02, -0.78, 1.24, 0, shellRed);
      box(2.68, 0.08, 2.01, -0.78, 1.42, 0, shellRed);
      if (!charred) {
        for (const sz of [-1.01, 1.01]) {
          box(0.48, 0.16, 0.04, -0.78, 1.72, sz, this.mats.ambulanceRed).castShadow = false;
          box(0.16, 0.48, 0.048, -0.78, 1.72, sz, this.mats.ambulanceRed).castShadow = false;
        }
      }
      // Rear double-door frame seam & taillights
      box(0.05, 1.26, 0.04, -2.11, 1.38, 0, darkFrame).castShadow = false;
      if (!charred) {
        box(0.06, 0.30, 0.20, -2.11, 0.90, -0.82, this.mats.taillight).castShadow = false;
        box(0.06, 0.30, 0.20, -2.11, 0.90, 0.82, this.mats.taillight).castShadow = false;
        box(0.06, 0.26, 0.46, -2.11, 1.76, -0.44, this.mats.glass);
        box(0.06, 0.26, 0.46, -2.11, 1.76, 0.44, this.mats.glass);
      }
      // Cab lower body, engine hood & grille
      box(1.52, 0.56, 1.78, 1.24, 0.78, 0, shellWhite);
      box(0.84, 0.28, 1.74, 1.62, 1.12, 0, shellWhite, 0, 0, charred ? -0.14 : 0);
      box(0.08, 0.38, 1.02, 2.02, 0.84, 0, charred ? this.mats.charredTrim : this.mats.grille);
      box(0.22, 0.18, 1.88, 2.06, 0.52, 0, trimChrome);
      if (!charred) {
        // Headlights
        box(0.06, 0.20, 0.28, 2.03, 0.88, -0.72, this.mats.headlight).castShadow = false;
        box(0.06, 0.20, 0.28, 2.03, 0.88, 0.72, this.mats.headlight).castShadow = false;
        // Cab greenhouse glass
        box(0.82, 0.58, 1.66, 0.90, 1.38, 0, this.mats.glass);
      }
      box(0.88, 0.12, 1.72, 0.90, 1.72, 0, shellWhite);
      box(0.10, 0.62, 0.10, 1.26, 1.40, -0.79, shellWhite, 0, 0, 0.16);
      box(0.10, 0.62, 0.10, 1.26, 1.40, 0.79, shellWhite, 0, 0, 0.16);
      // Side mirrors
      box(0.08, 0.22, 0.12, 1.08, 1.32, -0.96, darkFrame).castShadow = false;
      box(0.08, 0.22, 0.12, 1.08, 1.32, 0.96, darkFrame).castShadow = false;
      // Roof emergency lightbar (blown off on charred wreck)
      if (!charred) {
        box(0.26, 0.14, 0.44, 0.64, 2.26, -0.44, this.mats.ambulanceRed);
        box(0.26, 0.14, 0.28, 0.64, 2.26, 0, this.mats.chrome);
        box(0.26, 0.14, 0.44, 0.64, 2.26, 0.44, this.mats.ambulanceBlue);
      }
    } else if (p.kind === 'broken_pickup') {
      const charred = p.meta === 'charred';
      const rusted = p.meta === 'rusted';
      const bodyMat = charred ? this.mats.charredSteel : this.getVehiclePaintMat(p.id, rusted);
      const trimChrome = charred ? this.mats.charredTrim : rusted ? this.mats.pickupRust : this.mats.chrome;
      const darkFrame = charred ? this.mats.charredTrim : this.mats.chassisDark;
      if (charred) {
        root.rotation.z = -0.055;
        root.position.y -= 0.06;
      }
      const wRad = 0.33;
      const trackZ = 0.86;
      // Solid steel chassis frame & connected front/rear axles
      box(3.92, 0.18, 1.46, 0.0, 0.40, 0, darkFrame);
      addAxle(-1.26, wRad, trackZ * 2);
      addAxle(1.24, wRad, trackZ * 2);
      // 4 grounded octagonal treaded tires with steel rims
      addWheel(-1.26, -trackZ, wRad, 0.28);
      addWheel(-1.26, trackZ, wRad, 0.28);
      addWheel(1.24, -trackZ, wRad, 0.28);
      addWheel(1.24, trackZ, wRad, 0.28);
      // Wheel-arch fender flares connecting cleanly into lower body
      for (const [fx, fz] of [[-1.26, -0.84], [-1.26, 0.84], [1.24, -0.84], [1.24, 0.84]]) {
        box(0.92, 0.14, 0.24, fx, 0.72, fz, charred ? this.mats.charredTrim : this.mats.pickupRust);
      }
      // Front & rear chrome bumpers
      box(0.18, 0.18, 1.88, 2.02, 0.50, 0, trimChrome);
      box(0.18, 0.18, 1.88, -2.02, 0.50, 0, trimChrome);
      // Recessed rear pickup cargo bed (solid floor + left/right walls + tailgate)
      box(1.76, 0.14, 1.72, -1.04, 0.56, 0, charred ? this.mats.charredTrim : this.mats.pickupBed);
      box(1.72, 0.44, 0.16, -1.00, 0.82, -0.82, bodyMat);
      box(1.72, 0.44, 0.16, -1.00, 0.82, 0.82, bodyMat);
      box(0.16, 0.44, 1.78, -1.90, 0.82, 0, bodyMat);
      // Bed cap rails
      box(1.82, 0.06, 0.18, -1.04, 1.06, -0.82, darkFrame);
      box(1.82, 0.06, 0.18, -1.04, 1.06, 0.82, darkFrame);
      if (!charred) {
        box(0.06, 0.24, 0.18, -1.96, 0.84, -0.74, this.mats.taillight).castShadow = false;
        box(0.06, 0.24, 0.18, -1.96, 0.84, 0.74, this.mats.taillight).castShadow = false;
      }
      // Cab lower body & long Wyoming pickup hood
      box(1.16, 0.54, 1.76, 0.40, 0.76, 0, bodyMat);
      box(1.02, 0.50, 1.72, 1.44, 0.74, 0, bodyMat);
      box(1.00, 0.09, 1.56, 1.42, 1.02, 0, bodyMat, 0, 0, charred ? 0.18 : 0);
      // Front grille & twin headlights
      box(0.08, 0.32, 0.96, 1.96, 0.78, 0, charred ? this.mats.charredTrim : this.mats.grille);
      if (!charred) {
        box(0.06, 0.18, 0.26, 1.97, 0.80, -0.68, this.mats.headlight).castShadow = false;
        box(0.06, 0.18, 0.26, 1.97, 0.80, 0.68, this.mats.headlight).castShadow = false;
      }
      // Cab interior bulkhead, glass (omitted when exploded/charred!), roof & pillars
      box(0.14, 0.62, 1.62, -0.10, 1.32, 0, bodyMat);
      if (!charred) {
        box(0.96, 0.54, 1.56, 0.40, 1.32, 0, this.mats.glass);
      }
      box(1.18, 0.12, 1.68, 0.38, charred ? 1.59 : 1.64, 0, bodyMat, charred ? 0.04 : 0, 0, charred ? -0.05 : 0);
      // A-pillars & B-pillars
      box(0.10, 0.60, 0.10, 0.90, 1.34, -0.76, bodyMat, 0, 0, 0.22);
      box(0.10, 0.60, 0.10, 0.90, 1.34, 0.76, bodyMat, 0, 0, 0.22);
      box(0.12, 0.58, 0.10, -0.13, 1.32, -0.77, bodyMat);
      box(0.12, 0.58, 0.10, -0.13, 1.32, 0.77, bodyMat);
      // Side mirrors
      box(0.08, 0.18, 0.16, 0.78, 1.24, -0.94, darkFrame).castShadow = false;
      box(0.08, 0.18, 0.16, 0.78, 1.24, 0.94, darkFrame).castShadow = false;
    } else if (p.kind === 'broken_sedan') {
      const charred = p.meta === 'charred';
      const rusted = p.meta === 'rusted';
      const bodyMat = charred ? this.mats.charredSteel : this.getVehiclePaintMat(p.id, rusted);
      const trimChrome = charred ? this.mats.charredTrim : rusted ? this.mats.pickupRust : this.mats.chrome;
      const darkFrame = charred ? this.mats.charredTrim : this.mats.chassisDark;
      if (charred) {
        root.rotation.z = 0.05;
        root.position.y -= 0.05;
      }
      const wRad = 0.29;
      const trackZ = 0.82;
      // Undercarriage & connected axles
      box(3.72, 0.16, 1.44, 0, 0.34, 0, darkFrame);
      addAxle(-1.18, wRad, trackZ * 2);
      addAxle(1.18, wRad, trackZ * 2);
      addWheel(-1.18, -trackZ, wRad, 0.24);
      addWheel(-1.18, trackZ, wRad, 0.24);
      addWheel(1.18, -trackZ, wRad, 0.24);
      addWheel(1.18, trackZ, wRad, 0.24);
      // Bumpers
      box(0.16, 0.16, 1.76, 1.90, 0.44, 0, trimChrome);
      box(0.16, 0.16, 1.76, -1.90, 0.44, 0, trimChrome);
      // Main sedan beltline body, trunk & sloping hood
      box(3.72, 0.48, 1.68, 0, 0.64, 0, bodyMat);
      box(0.92, 0.08, 1.56, 1.34, 0.90, 0, bodyMat, 0, 0, charred ? 0.16 : -0.06);
      box(0.84, 0.08, 1.56, -1.36, 0.90, 0, bodyMat, 0, 0, charred ? -0.10 : 0.05);
      // Lights & grille
      box(0.08, 0.22, 0.84, 1.88, 0.66, 0, charred ? this.mats.charredTrim : this.mats.grille);
      if (!charred) {
        box(0.06, 0.16, 0.26, 1.89, 0.66, -0.62, this.mats.headlight).castShadow = false;
        box(0.06, 0.16, 0.26, 1.89, 0.66, 0.62, this.mats.headlight).castShadow = false;
        box(0.06, 0.18, 0.30, -1.89, 0.68, -0.62, this.mats.taillight).castShadow = false;
        box(0.06, 0.18, 0.30, -1.89, 0.68, 0.62, this.mats.taillight).castShadow = false;
        // Greenhouse glass omitted on exploded charred wrecks!
        box(1.66, 0.46, 1.48, -0.06, 1.12, 0, this.mats.glass);
      }
      box(1.48, 0.10, 1.52, -0.08, charred ? 1.33 : 1.38, 0, bodyMat, charred ? -0.03 : 0, 0, charred ? 0.04 : 0);
      for (const sz of [-0.72, 0.72]) {
        box(0.09, 0.50, 0.09, 0.72, 1.12, sz, bodyMat, 0, 0, 0.34);
        box(0.09, 0.48, 0.09, -0.10, 1.12, sz, bodyMat);
        box(0.10, 0.50, 0.09, -0.84, 1.12, sz, bodyMat, 0, 0, -0.34);
      }
      box(0.08, 0.14, 0.14, 0.56, 1.00, -0.86, darkFrame).castShadow = false;
      box(0.08, 0.14, 0.14, 0.56, 1.00, 0.86, darkFrame).castShadow = false;
    } else if (p.kind === 'moving_truck') {
      const charred = p.meta === 'charred';
      const rusted = p.meta === 'rusted';
      const wRad = 0.36;
      const trackZ = 1.08;
      const cargoMat = charred ? this.mats.charredSteel : rusted ? this.getVehiclePaintMat(`${p.id}_cargo`, true) : this.mats.ambulanceWhite;
      const cabMat = charred ? this.mats.charredSteel : this.getVehiclePaintMat(p.id, rusted);
      const stripeMat = charred ? this.mats.charredTrim : this.mats.ambulanceBlue;
      const trimChrome = charred ? this.mats.charredTrim : rusted ? this.mats.pickupRust : this.mats.chrome;
      const darkFrame = charred ? this.mats.charredTrim : this.mats.chassisDark;
      if (charred) {
        root.rotation.z = -0.05;
        root.position.y -= 0.06;
      }
      // Heavy frame rails & axles
      box(5.65, 0.22, 1.72, -0.08, 0.44, 0, darkFrame);
      addAxle(-1.72, wRad, trackZ * 2);
      addAxle(1.78, wRad, trackZ * 2);
      // 4 rugged tires (wider dual-style rear)
      addWheel(-1.72, -trackZ, wRad, 0.36);
      addWheel(-1.72, trackZ, wRad, 0.36);
      addWheel(1.78, -trackZ, wRad, 0.28);
      addWheel(1.78, trackZ, wRad, 0.28);
      // Rear step bumper & deck apron
      box(0.28, 0.16, 2.38, -2.98, 0.50, 0, trimChrome);
      box(3.72, 0.18, 2.38, -1.04, 0.68, 0, darkFrame);
      // Block-built cargo box (3x2x6 silhouette reads immediately at 8+ blocks!)
      box(3.68, 1.88, 2.38, -1.04, 1.72, 0, cargoMat);
      // Painted side freight stripe & roof trim rail
      box(3.72, 0.22, 2.42, -1.04, 1.44, 0, stripeMat);
      box(3.74, 0.10, 2.42, -1.04, 2.66, 0, darkFrame);
      // Slatted roll-up rear door ribs
      for (let ry = 0.92; ry <= 2.36; ry += 0.28) {
        box(0.05, 0.06, 1.96, -2.90, ry, 0, darkFrame).castShadow = false;
      }
      // Rear corner taillights & upper clearance markers
      if (!charred) {
        box(0.06, 0.26, 0.22, -2.90, 0.92, -0.96, this.mats.taillight).castShadow = false;
        box(0.06, 0.26, 0.22, -2.90, 0.92, 0.96, this.mats.taillight).castShadow = false;
      }
      // Over-cab attic fairing (signature moving truck silhouette)
      box(0.84, 0.52, 2.32, 1.18, 2.36, 0, cargoMat);
      box(0.08, 0.26, 1.62, 1.62, 2.36, 0, stripeMat).castShadow = false;
      // Forward cab, sloping hood, grille & bumper
      box(1.42, 0.66, 2.08, 1.48, 0.90, 0, cabMat);
      box(0.76, 0.34, 2.02, 2.34, 1.12, 0, cabMat, 0, 0, charred ? -0.14 : -0.05);
      box(0.10, 0.44, 1.24, 2.74, 0.88, 0, charred ? this.mats.charredTrim : this.mats.grille);
      box(0.24, 0.20, 2.18, 2.82, 0.54, 0, trimChrome);
      if (!charred) {
        box(0.06, 0.22, 0.30, 2.75, 0.88, -0.82, this.mats.headlight).castShadow = false;
        box(0.06, 0.22, 0.30, 2.75, 0.88, 0.82, this.mats.headlight).castShadow = false;
        // 2-block glass windscreen & cab side glass (omitted on charred wrecks!)
        box(0.92, 0.66, 1.94, 1.38, 1.56, 0, this.mats.glass);
      }
      box(1.06, 0.14, 2.04, 1.38, 1.96, 0, cabMat);
      for (const sz of [-0.94, 0.94]) {
        box(0.10, 0.68, 0.10, 1.82, 1.56, sz, cabMat, 0, 0, 0.16);
        box(0.10, 0.68, 0.10, 0.94, 1.56, sz, cabMat);
        // Side wing mirrors
        box(0.08, 0.28, 0.14, 1.66, 1.52, sz * 1.18, darkFrame).castShadow = false;
      }
    } else if (p.kind === 'street_sign') {
      if (p.meta?.startsWith('SHOP_')) {
        // Wall-mounted horizontal storefront signboard above the doorway facing +Z (toward the road)
        root.rotation.y = p.yaw || 0;
        const boardMat = this.getShopSignMat(p.meta);
        // Solid timber backing + unit-UV front painted face (+Z outward) + mounting brackets
        box(1.62, 0.48, 0.08, 0, 0, -0.02, this.mats.firewood);
        const shopFace = new THREE.Mesh(
          this.getUnitBoxGeo(SHOP_SIGN_PLATE.widthM, SHOP_SIGN_PLATE.heightM, SHOP_SIGN_PLATE.depthM),
          boardMat,
        );
        shopFace.position.set(0, 0, 0.025);
        shopFace.castShadow = false;
        shopFace.receiveShadow = true;
        root.add(shopFace);
        box(0.08, 0.10, 0.09, -0.58, 0.18, -0.07, this.mats.chassisDark, 0, 0, 0, root, false);
        box(0.08, 0.10, 0.09, 0.58, 0.18, -0.07, this.mats.chassisDark, 0, 0, 0, root, false);
      } else {
        const isStop = Math.abs(Math.round(p.x * 3 + p.z * 7)) % 3 === 0;
        const leanZ = ((Math.abs(Math.round(p.x * 5 + p.z * 11)) % 3) - 1) * 0.032;
        // Anchor plate flush on ground
        box(0.24, 0.05, 0.24, 0, 0.025, 0, this.mats.chassisDark);
        // Single aligned assembly so post never scissors through blade and faces never z-fight
        const asm = new THREE.Group();
        asm.rotation.z = leanZ;
        const addPart = (
          w: number,
          h: number,
          d: number,
          px: number,
          py: number,
          pz: number,
          mat: THREE.Material,
          ry = 0,
          cast = true,
          unitUV = false,
        ) => {
          const m = new THREE.Mesh(unitUV ? this.getUnitBoxGeo(w, h, d) : this.getBoxGeo(w, h, d), mat);
          m.position.set(px, py, pz);
          if (ry) m.rotation.y = ry;
          m.castShadow = cast;
          m.receiveShadow = true;
          asm.add(m);
        };
        // Galvanized U-channel post offset cleanly behind sign blade
        addPart(0.08, 2.34, 0.075, 0, 1.17, -0.052, this.mats.aluminum);
        // Rear clamp brackets securing blade to post
        addPart(0.14, 0.05, 0.04, 0, 2.06, -0.004, this.mats.chassisDark, 0, false);
        addPart(0.14, 0.05, 0.04, 0, 2.28, -0.004, this.mats.chassisDark, 0, false);
        if (isStop) {
          // True regular octagonal backing plate + crisp unit-UV front STOP face
          const octBack = new THREE.Mesh(this.getOctagonBackGeo(0.58, 0.026), this.mats.aluminum);
          octBack.position.set(0, 2.17, 0.024);
          octBack.castShadow = true;
          octBack.receiveShadow = true;
          asm.add(octBack);
          const octFace = new THREE.Mesh(this.getOctagonFaceGeo(STOP_SIGN_PLATE.widthM), this.mats.signStop);
          octFace.position.set(0, 2.17, 0.041);
          octFace.castShadow = false;
          octFace.receiveShadow = true;
          asm.add(octFace);
        } else {
          // Backing aluminum blade + flush unit-UV front/back pixel plates (zero clipping or stretching)
          addPart(1.04, 0.36, 0.030, 0, 2.17, 0.024, this.mats.signYellow);
          addPart(
            HIGHWAY_SIGN_PLATE.widthM,
            HIGHWAY_SIGN_PLATE.heightM,
            HIGHWAY_SIGN_PLATE.depthM,
            0,
            2.17,
            0.0425,
            this.mats.signFace,
            0,
            false,
            true,
          );
          addPart(
            HIGHWAY_SIGN_PLATE.widthM,
            HIGHWAY_SIGN_PLATE.heightM,
            HIGHWAY_SIGN_PLATE.depthM,
            0,
            2.17,
            0.0055,
            this.mats.signFace,
            Math.PI,
            false,
            true,
          );
        }
        root.add(asm);
      }
    } else if (p.kind === 'street_lamp') {
      // Ornate frontier cast-iron streetlamp — lights up at night in NPC-lived towns (meta === 'npc_town')
      box(0.44, 0.14, 0.44, 0, 0.07, 0, this.mats.lampIron);
      box(0.30, 0.36, 0.30, 0, 0.32, 0, this.mats.lampIron);
      box(0.16, 0.10, 0.16, 0, 0.55, 0, this.mats.lampIron);
      box(0.11, 2.95, 0.11, 0, 2.02, 0, this.mats.lampIron);
      // Curved bracket arm & diagonal scroll brace
      box(0.76, 0.08, 0.09, 0.32, 3.45, 0, this.mats.lampIron);
      box(0.46, 0.055, 0.055, 0.20, 3.24, 0, this.mats.lampIron, 0, 0, 0.72);
      // Lantern glass housing + glowing bulb + corner mullions + peaked iron cap & finial
      const bulb = box(0.24, 0.30, 0.24, 0.62, 3.23, 0, this.mats.lampOff);
      bulb.castShadow = false;
      this.lampBulbs.set(p.id, { mesh: bulb, isNpcTown: p.meta === 'npc_town' });
      for (const mx of [-0.135, 0.135]) {
        for (const mz of [-0.135, 0.135]) {
          box(0.032, 0.34, 0.032, 0.62 + mx, 3.23, mz, this.mats.lampIron).castShadow = false;
        }
      }
      box(0.34, 0.05, 0.34, 0.62, 3.06, 0, this.mats.lampIron);
      box(0.40, 0.07, 0.40, 0.62, 3.42, 0, this.mats.lampIron);
      box(0.24, 0.08, 0.24, 0.62, 3.49, 0, this.mats.lampIron);
      box(0.07, 0.12, 0.07, 0.62, 3.58, 0, this.mats.lampIron);
    } else if (p.kind === 'water_tower') {
      // Chunky Pixelated Voxel Elevated Water Tower (100% crisp BoxGeometry tiers matching terrain & exact colliders!)
      const townLabel = p.label || 'TOWN';
      const texSeed = Math.abs(parseInt(p.meta || '0', 10) || Math.round(p.x * 13 + p.z * 29));
      const wtMats = this.getWaterTowerMaterials(townLabel, texSeed);
      const {
        catwalkHeightM,
        tankHeightM,
        tankRadiusM,
        catwalkRadiusM,
        roofHeightM,
        bowlDepthM,
        riserRadiusM,
        legBaseSpreadM,
        ladderOffsetZM,
      } = WATER_TOWER_DIMS;

      const addBeam = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, mat: THREE.Material) => {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dy, dz);
        const geo = this.getBoxGeo(r, r, len);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
        mesh.lookAt(x1, y1, z1);
        mesh.castShadow = r >= 0.14;
        mesh.receiveShadow = true;
        root.add(mesh);
      };

      // 1. Voxel central square riser pipe with riveted flange collar bands
      const riserH = catwalkHeightM - bowlDepthM * 0.4;
      const riserW = riserRadiusM * 2;
      box(riserW, riserH, riserW, 0, riserH * 0.5, 0, wtMats.pipeMat);
      for (let fy = 2.0; fy < riserH; fy += 2.6) {
        box(riserW + 0.22, 0.22, riserW + 0.22, 0, fy, 0, wtMats.steelMat);
      }

      // 2. Four segmented voxel steel legs with concrete pier blocks & crisp horizontal/X girts
      const baseSpread = legBaseSpreadM * Math.SQRT1_2;
      const topSpread = (tankRadiusM + 0.12) * Math.SQRT1_2;
      const legCorners: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const legH = catwalkHeightM - 0.30;
      const legSegs = 8;
      const legSegH = legH / legSegs;
      for (const [sx, sz] of legCorners) {
        // Chunky concrete footing pier
        box(0.72, 0.95, 0.72, sx * baseSpread, 0.475, sz * baseSpread, wtMats.bowlMat);
        // Stacked voxel column segments matching getWaterTowerColliderBoxes identically!
        for (let s = 0; s < legSegs; s++) {
          const tMid = (s + 0.5) / legSegs;
          const sp = baseSpread + (topSpread - baseSpread) * tMid;
          box(0.38, legSegH + 0.04, 0.38, sx * sp, (s + 0.5) * legSegH, sz * sp, wtMats.steelMat);
        }
      }
      // Horizontal voxel girt beams + X tie rods at matching collider tiers
      const legAt = (sx: number, sz: number, t: number) => {
        const sp = baseSpread + (topSpread - baseSpread) * t;
        return { x: sx * sp, y: legH * t, z: sz * sp };
      };
      const tierTs = [0.06, 0.34, 0.67, 0.94];
      for (let ti = 0; ti < tierTs.length - 1; ti++) {
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          const a0 = legAt(legCorners[i][0], legCorners[i][1], tierTs[ti]);
          const b0 = legAt(legCorners[j][0], legCorners[j][1], tierTs[ti]);
          const a1 = legAt(legCorners[i][0], legCorners[i][1], tierTs[ti + 1]);
          const b1 = legAt(legCorners[j][0], legCorners[j][1], tierTs[ti + 1]);
          if (ti < 2) {
            // Thick horizontal beam at 0.34 and 0.67
            addBeam(a1.x, a1.y, a1.z, b1.x, b1.y, b1.z, 0.24, wtMats.steelMat);
          } else {
            addBeam(a1.x, a1.y, a1.z, b1.x, b1.y, b1.z, 0.18, wtMats.steelMat);
          }
          addBeam(a0.x, a0.y, a0.z, b1.x, b1.y, b1.z, 0.075, wtMats.steelMat);
          addBeam(b0.x, b0.y, b0.z, a1.x, a1.y, a1.z, 0.075, wtMats.steelMat);
        }
      }

      // 3. Stepped voxel underside bowl (4 crisp concentric stacked octagonal tiers matching colliders!)
      const bowlSteps = 4;
      const bStepH = bowlDepthM / bowlSteps;
      for (let i = 0; i < bowlSteps; i++) {
        const t = (i + 1) / bowlSteps;
        const r = riserRadiusM + (tankRadiusM * 0.94 - riserRadiusM) * Math.sin(t * Math.PI * 0.5);
        const by = catwalkHeightM - bowlDepthM + (i + 0.5) * bStepH;
        const w1 = r * 1.76;
        const w2 = r * 0.92;
        box(w1, bStepH, w2, 0, by, 0, wtMats.bowlMat);
        box(w2, bStepH, w1, 0, by, 0, wtMats.bowlMat);
        box(r * 1.44, bStepH, r * 1.44, 0, by, 0, wtMats.bowlMat);
      }

      // 4. Crisp stepped octagonal voxel tank wall + painted iron band strips (matches colliders!)
      const tankY = catwalkHeightM + tankHeightM * 0.5;
      const tankFlat = tankRadiusM * 1.92;
      const tankNarrow = tankRadiusM * 0.92;
      const tankMid = tankRadiusM * 1.56;
      box(tankFlat, tankHeightM, tankNarrow, 0, tankY, 0, wtMats.tankMat);
      box(tankNarrow, tankHeightM, tankFlat, 0, tankY, 0, wtMats.tankMat);
      box(tankMid, tankHeightM, tankMid, 0, tankY, 0, wtMats.tankMat);
      // Chunky riveted steel hoop bands around the voxel tank
      for (const bandY of [catwalkHeightM + 0.36, catwalkHeightM + tankHeightM - 0.36]) {
        box(tankFlat + 0.14, 0.24, tankNarrow + 0.14, 0, bandY, 0, wtMats.steelMat);
        box(tankNarrow + 0.14, 0.24, tankFlat + 0.14, 0, bandY, 0, wtMats.steelMat);
        box(tankMid + 0.14, 0.24, tankMid + 0.14, 0, bandY, 0, wtMats.steelMat);
      }
      // Crisp pixelated town-name sign plates mounted cleanly on +Z, -Z, +X, -X tank faces
      const signW = tankNarrow * 1.25;
      const signH = signW * (64 / 160);
      const signGeo = new THREE.PlaneGeometry(signW, signH);
      const signOff = tankRadiusM * 0.96 + 0.04;
      for (const [sx, sz, ry] of [
        [0, signOff, 0],
        [0, -signOff, Math.PI],
        [signOff, 0, Math.PI * 0.5],
        [-signOff, 0, -Math.PI * 0.5],
      ] as Array<[number, number, number]>) {
        const sm = new THREE.Mesh(signGeo, wtMats.signMat);
        sm.position.set(sx, tankY + 0.1, sz);
        sm.rotation.y = ry;
        sm.receiveShadow = true;
        root.add(sm);
      }

      // 5. Walkable blocky voxel catwalk deck & crisp square handrail posts (exact hatch opening at +Z!)
      const deckY = catwalkHeightM - 0.15;
      const deckT = 0.30;
      const hatchHalfW = 0.48;
      const deckDepth = catwalkRadiusM - (tankRadiusM - 0.25);
      // North deck slab
      box(catwalkRadiusM * 2, deckT, deckDepth, 0, deckY, -(tankRadiusM - 0.25 + deckDepth * 0.5), wtMats.catwalkMat);
      // West & East deck slabs
      const sideLen = catwalkRadiusM + (tankRadiusM - 0.25);
      const sideMidZ = (catwalkRadiusM - (tankRadiusM - 0.25)) * 0.5;
      box(deckDepth, deckT, sideLen, -(tankRadiusM - 0.25 + deckDepth * 0.5), deckY, sideMidZ, wtMats.catwalkMat);
      box(deckDepth, deckT, sideLen, tankRadiusM - 0.25 + deckDepth * 0.5, deckY, sideMidZ, wtMats.catwalkMat);
      // South deck slabs flanking the open ladder hatch
      const sSpan = tankRadiusM - 0.25 - hatchHalfW;
      if (sSpan > 0.05) {
        const sZ = tankRadiusM - 0.25 + deckDepth * 0.5;
        box(sSpan, deckT, deckDepth, -(hatchHalfW + sSpan * 0.5), deckY, sZ, wtMats.catwalkMat);
        box(sSpan, deckT, deckDepth, hatchHalfW + sSpan * 0.5, deckY, sZ, wtMats.catwalkMat);
      }
      // Outer handrail rails & vertical posts matching colliders
      const railPostCoords: Array<[number, number]> = [
        [-catwalkRadiusM, -catwalkRadiusM],
        [-catwalkRadiusM * 0.5, -catwalkRadiusM],
        [0, -catwalkRadiusM],
        [catwalkRadiusM * 0.5, -catwalkRadiusM],
        [catwalkRadiusM, -catwalkRadiusM],
        [-catwalkRadiusM, 0],
        [catwalkRadiusM, 0],
        [-catwalkRadiusM, catwalkRadiusM],
        [catwalkRadiusM, catwalkRadiusM],
        [-hatchHalfW - 0.06, catwalkRadiusM],
        [hatchHalfW + 0.06, catwalkRadiusM],
      ];
      for (const [rx, rz] of railPostCoords) {
        box(0.09, 1.04, 0.09, rx, catwalkHeightM + 0.52, rz, wtMats.steelMat);
      }
      for (const ry of [catwalkHeightM + 0.52, catwalkHeightM + 1.0]) {
        box(catwalkRadiusM * 2, 0.08, 0.08, 0, ry, -catwalkRadiusM, wtMats.steelMat);
        box(0.08, 0.08, catwalkRadiusM * 2, -catwalkRadiusM, ry, 0, wtMats.steelMat);
        box(0.08, 0.08, catwalkRadiusM * 2, catwalkRadiusM, ry, 0, wtMats.steelMat);
        const srW = catwalkRadiusM - (hatchHalfW + 0.06);
        box(srW, 0.08, 0.08, -(hatchHalfW + 0.06 + srW * 0.5), ry, catwalkRadiusM, wtMats.steelMat);
        box(srW, 0.08, 0.08, hatchHalfW + 0.06 + srW * 0.5, ry, catwalkRadiusM, wtMats.steelMat);
      }

      // 6. Stepped pixelated voxel roof & blocky lightning finial (zero smooth cone/sphere!)
      const tankTop = catwalkHeightM + tankHeightM;
      const roofSteps = 3;
      const rStepH = roofHeightM / roofSteps;
      for (let i = 0; i < roofSteps; i++) {
        const r = (tankRadiusM + 0.35) * (1 - (i + 0.5) / (roofSteps + 0.2));
        const ry = tankTop + (i + 0.5) * rStepH;
        box(r * 1.76, rStepH, r * 0.92, 0, ry, 0, wtMats.roofMat);
        box(r * 0.92, rStepH, r * 1.76, 0, ry, 0, wtMats.roofMat);
        box(r * 1.44, rStepH, r * 1.44, 0, ry, 0, wtMats.roofMat);
      }
      // Roof overhang lip + voxel spire finial
      box(0.32, 0.68, 0.32, 0, tankTop + roofHeightM + 0.34, 0, wtMats.steelMat);
      box(0.14, 0.95, 0.14, 0, tankTop + roofHeightM + 1.05, 0, wtMats.roofMat);
      box(0.42, 0.42, 0.42, 0, tankTop + roofHeightM + 0.72, 0, wtMats.roofMat);

      // 7. Integrated Climbable Pixelated Steel Ladder (+Z side, exact match to getWaterTowerLadderZone!)
      const lz = ladderOffsetZM;
      const ladTopY = catwalkHeightM + 0.95;
      box(0.08, ladTopY, 0.08, -0.26, ladTopY * 0.5, lz, wtMats.steelMat);
      box(0.08, ladTopY, 0.08, 0.26, ladTopY * 0.5, lz, wtMats.steelMat);
      for (let ry = 0.38; ry <= ladTopY - 0.12; ry += 0.42) {
        box(0.56, 0.06, 0.06, 0, ry, lz, wtMats.steelMat);
      }
      // Stand-off mounting brackets anchoring ladder into concrete/tank face
      for (const by of [catwalkHeightM - 0.22, catwalkHeightM + 0.85]) {
        box(0.06, 0.08, 0.52, -0.26, by, lz - 0.26, wtMats.steelMat);
        box(0.06, 0.08, 0.52, 0.26, by, lz - 0.26, wtMats.steelMat);
      }
    }

    // Collapse multi-part vehicles, planes, lamps, tents & signs by material (keep streetlamp bulb excluded for night glow swap)
    const lampBulb = this.lampBulbs.get(p.id)?.mesh;
    const excludeSet = lampBulb ? new Set<THREE.Object3D>([lampBulb]) : undefined;
    mergeStaticGroupByMaterial(root, { exclude: excludeSet, minShadowExtent: 0.28 });
    root.position.set(p.x, p.y, p.z);
    root.rotation.y = p.yaw;
    return root;
  }

  private buildCampfireMesh(x: number, y: number, z: number): { root: THREE.Group; flames: THREE.Mesh[] } {
    const root = new THREE.Group();
    root.position.set(x, y, z);

    // Ring of 8 river cobble stones at exact 32 texels/m world pixel density
    const stoneGeo = this.getBoxGeo(0.15, 0.11, 0.13);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const st = new THREE.Mesh(stoneGeo, this.mats.riverStone);
      st.position.set(Math.cos(ang) * 0.23, 0.055, Math.sin(ang) * 0.23);
      st.rotation.y = -ang + 0.2;
      st.castShadow = false;
      st.receiveShadow = true;
      root.add(st);
    }

    // Glowing coal ember bed
    const embers = new THREE.Mesh(this.getBoxGeo(0.28, 0.05, 0.28), this.mats.emberBed);
    embers.position.set(0, 0.035, 0);
    root.add(embers);

    // 3 crossed split pine firewood logs matched to world pixel scale
    const logGeo = this.getBoxGeo(0.42, 0.08, 0.085);
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(logGeo, this.mats.firewood);
      log.position.set(0, 0.105 + i * 0.015, 0);
      log.rotation.set(0.22, (i / 3) * Math.PI + 0.25, 0.16);
      log.castShadow = false;
      root.add(log);
    }

    // 3 blocky voxel-style flickering flame tongues (no smooth cones!)
    const flames: THREE.Mesh[] = [];
    const specs: Array<[number, number, number, THREE.Material]> = [
      [0, 0.25, 0.13, this.mats.flameOuter],
      [0.05, 0.23, 0.095, this.mats.flameOuter],
      [-0.035, 0.27, 0.085, this.mats.flameInner],
    ];
    for (const [fx, fy, sz, mat] of specs) {
      const fl = new THREE.Mesh(this.getBoxGeo(sz, sz * 2.2, sz), mat);
      fl.position.set(fx, fy, (fx - 0.01) * 0.6);
      fl.userData.baseY = fy;
      fl.userData.baseScale = 1.0;
      root.add(fl);
      flames.push(fl);
    }

    // Dynamic forged-iron / timber tripod & suspended cast-iron cooking pot with generous room over flames
    const yawSeed = Math.abs(Math.sin(x * 12.9898 + z * 78.233)) * Math.PI * 2;
    const potAssembly = new THREE.Group();
    potAssembly.rotation.y = yawSeed;

    // 3 angled timber tripod poles firmly planted outside the stone ring (radius 0.56m) converging at apex y=1.22m
    const legGeo = this.getBoxGeo(0.055, 1.38, 0.055);
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(legGeo, this.mats.tentPole);
      leg.position.set(Math.cos(ang) * 0.28, 0.62, Math.sin(ang) * 0.28);
      // Tilt inward toward apex (0, 1.22, 0)
      leg.rotation.order = 'YXZ';
      leg.rotation.y = -ang + Math.PI * 0.5;
      leg.rotation.x = -0.41;
      leg.castShadow = false;
      leg.receiveShadow = true;
      potAssembly.add(leg);
    }
    // Lashed rope collar at apex
    const lash = new THREE.Mesh(this.getBoxGeo(0.16, 0.09, 0.16), this.mats.tentTrim);
    lash.position.set(0, 1.15, 0);
    potAssembly.add(lash);

    // Hanging iron chain link rod (clears flame tips comfortably)
    const chain = new THREE.Mesh(this.getBoxGeo(0.025, 0.28, 0.025), this.mats.chassisDark);
    chain.position.set(0, 1.00, 0);
    potAssembly.add(chain);

    // Bail handle arch across pot rim
    const bailTop = new THREE.Mesh(this.getBoxGeo(0.32, 0.024, 0.024), this.mats.chassisDark);
    bailTop.position.set(0, 0.86, 0);
    potAssembly.add(bailTop);
    for (const sx of [-0.15, 0.15]) {
      const bailSide = new THREE.Mesh(this.getBoxGeo(0.024, 0.14, 0.024), this.mats.chassisDark);
      bailSide.position.set(sx, 0.79, 0);
      potAssembly.add(bailSide);
    }

    // Cast-iron Dutch oven / camp cooking pot body, rim lip & lid knob (bottom y=0.53m, plenty of flame room!)
    const potBody = new THREE.Mesh(this.getBoxGeo(0.28, 0.20, 0.28), this.mats.chassisDark);
    potBody.position.set(0, 0.63, 0);
    potBody.castShadow = false;
    potBody.receiveShadow = true;
    potAssembly.add(potBody);

    const potRim = new THREE.Mesh(this.getBoxGeo(0.32, 0.036, 0.32), this.mats.chassisDark);
    potRim.position.set(0, 0.73, 0);
    potAssembly.add(potRim);

    const potLid = new THREE.Mesh(this.getBoxGeo(0.29, 0.032, 0.29), this.mats.aluminum);
    potLid.position.set(0, 0.76, 0);
    potAssembly.add(potLid);

    const lidKnob = new THREE.Mesh(this.getBoxGeo(0.06, 0.035, 0.06), this.mats.chassisDark);
    lidKnob.position.set(0, 0.79, 0);
    potAssembly.add(lidKnob);

    root.add(potAssembly);
    mergeStaticGroupByMaterial(root, { exclude: new Set<THREE.Object3D>(flames), minShadowExtent: 999 });

    return { root, flames };
  }

  syncCampfires(
    campfires: Array<{ key: string; x: number; y: number; z: number }>,
    elapsed: number,
    playerX?: number,
    playerZ?: number,
  ): void {
    const alive = this.aliveCampfireIds;
    alive.clear();
    const hasPos = playerX !== undefined && playerZ !== undefined;
    for (const cf of campfires) {
      alive.add(cf.key);
      let entry = this.campfireMeshes.get(cf.key);
      if (!entry) {
        entry = this.buildCampfireMesh(cf.x, cf.y, cf.z);
        this.campfireMeshes.set(cf.key, entry);
        this.group.add(entry.root);
      }
      entry.root.position.set(cf.x, cf.y, cf.z);
      if (hasPos) {
        const dx = cf.x - playerX;
        const dz = cf.z - playerZ;
        if (dx * dx + dz * dz > 6400) continue;
      }
      for (let i = 0; i < entry.flames.length; i++) {
        const fl = entry.flames[i];
        const wave = Math.sin(elapsed * 11 + i * 2.3 + cf.x * 3.1);
        const sway = Math.cos(elapsed * 8.5 + i * 1.7 + cf.z * 2.7);
        fl.scale.set(0.9 + wave * 0.14, 0.85 + Math.abs(wave) * 0.42, 0.9 + sway * 0.14);
        fl.position.y = (fl.userData.baseY as number) + wave * 0.025;
        fl.rotation.z = sway * 0.18;
      }
    }
    for (const [key, entry] of this.campfireMeshes) {
      if (!alive.has(key)) {
        this.group.remove(entry.root);
        disposeBatchedGroup(entry.root);
        this.campfireMeshes.delete(key);
      }
    }
  }

  sync(props: WorldPropPlacement[], isSubchunkReady?: (cx: number, cy: number, cz: number) => boolean): void {
    const alive = this.alivePropIds;
    alive.clear();
    for (const p of props) {
      alive.add(p.id);
      let g = this.meshes.get(p.id);
      if (!g) {
        g = this.buildProp(p);
        this.meshes.set(p.id, g);
        this.group.add(g);
      }
      g.position.set(p.x, p.y, p.z);
      const cx = Math.floor(p.x / 8);
      const cy = Math.floor(p.y / 8);
      const cz = Math.floor(p.z / 8);
      let coord = this.propChunkCoords.get(p.id);
      if (!coord) {
        coord = { cx, cy, cz };
        this.propChunkCoords.set(p.id, coord);
      } else {
        coord.cx = cx;
        coord.cy = cy;
        coord.cz = cz;
      }
      if (p.kind === 'crashed_plane') {
        this.hasCrashPlane = true;
        this.crashPlaneId = p.id;
        this.smokeOrigin.set(p.x + 2.15, p.y + 0.95, p.z + 0.1);
        for (const sm of this.smokeParticles) sm.visible = true;
      } else if (isSubchunkReady) {
        g.visible = isSubchunkReady(cx, cy, cz);
      }
    }
    for (const [id, g] of this.meshes) {
      if (!alive.has(id)) {
        disposeBatchedGroup(g);
        this.group.remove(g);
        this.meshes.delete(id);
        this.propChunkCoords.delete(id);
        this.lampBulbs.delete(id);
        if (id === this.crashPlaneId) {
          this.hasCrashPlane = false;
          this.crashPlaneId = null;
          for (const sm of this.smokeParticles) sm.visible = false;
        }
      }
    }
    this.lastLampNight = null;
  }

  addProps(props: WorldPropPlacement[], isSubchunkReady?: (cx: number, cy: number, cz: number) => boolean): void {
    if (props.length === 0) return;
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (this.meshes.has(p.id)) continue;
      const g = this.buildProp(p);
      this.meshes.set(p.id, g);
      this.group.add(g);
      g.position.set(p.x, p.y, p.z);
      const cx = Math.floor(p.x / 8);
      const cy = Math.floor(p.y / 8);
      const cz = Math.floor(p.z / 8);
      this.propChunkCoords.set(p.id, { cx, cy, cz });
      if (p.kind === 'crashed_plane') {
        this.hasCrashPlane = true;
        this.crashPlaneId = p.id;
        this.smokeOrigin.set(p.x + 2.15, p.y + 0.95, p.z + 0.1);
        for (const sm of this.smokeParticles) sm.visible = true;
      } else if (isSubchunkReady) {
        g.visible = isSubchunkReady(cx, cy, cz);
      }
    }
    this.lastLampNight = null;
  }

  rebuildProp(p: WorldPropPlacement): void {
    const old = this.meshes.get(p.id);
    if (old) {
      disposeBatchedGroup(old);
      this.group.remove(old);
      this.meshes.delete(p.id);
      this.lampBulbs.delete(p.id);
    }
    const g = this.buildProp(p);
    g.position.set(p.x, p.y, p.z);
    g.visible = true;
    this.meshes.set(p.id, g);
    this.group.add(g);
    this.propChunkCoords.set(p.id, {
      cx: Math.floor(p.x / 8),
      cy: Math.floor(p.y / 8),
      cz: Math.floor(p.z / 8),
    });
    this.lastLampNight = null;
  }

  updateVisibility(isSubchunkReady: (cx: number, cy: number, cz: number) => boolean): void {
    for (const [id, g] of this.meshes) {
      const ck = this.propChunkCoords.get(id);
      if (!ck) continue;
      if (g.userData.alwaysVisible) continue;
      g.visible = isSubchunkReady(ck.cx, ck.cy, ck.cz);
    }
  }

  update(
    dt: number,
    elapsed: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    isNight: boolean,
    isCalmWeather: boolean,
    sampleGroundY?: (wx: number, wz: number) => number,
    windX = 0,
    windZ = 0,
  ): void {
    // Toggle streetlight lantern bulbs strictly ON at night AND strictly in NPC-lived towns (cached!)
    if (this.lastLampNight !== isNight) {
      this.lastLampNight = isNight;
      for (const info of this.lampBulbs.values()) {
        const targetMat = isNight && info.isNpcTown ? this.mats.lampGlow : this.mats.lampOff;
        if (info.mesh.material !== targetMat) {
          info.mesh.material = targetMat;
        }
      }
    }

    // Rising crash-site smoke plume with wind drift, tumble, and smooth dissolve taper (distance-culled >140m)
    if (this.hasCrashPlane) {
      const sdx = this.smokeOrigin.x - playerX;
      const sdz = this.smokeOrigin.z - playerZ;
      if (sdx * sdx + sdz * sdz <= 140 * 140) {
        for (const sm of this.smokeParticles) {
          sm.visible = true;
          sm.userData.phase = (sm.userData.phase + dt * 0.14) % 1;
          const ph = sm.userData.phase as number;
          const jx = (sm.userData.jitterX as number) || 0;
          const jz = (sm.userData.jitterZ as number) || 0;
          const windDrift = ph * ph * 3.4;
          sm.position.set(
            this.smokeOrigin.x + windDrift + jx * ph + Math.sin(elapsed * 0.9 + ph * 6.5) * (0.18 + ph * 0.55),
            this.smokeOrigin.y + ph * 7.8,
            this.smokeOrigin.z + ph * 0.95 + jz * ph + Math.cos(elapsed * 0.7 + ph * 5.2) * (0.16 + ph * 0.48),
          );
          sm.rotation.x += ((sm.userData.rotSpeedX as number) || 0.25) * dt;
          sm.rotation.y += ((sm.userData.rotSpeedY as number) || 0.2) * dt;
          const fadeOut = ph > 0.72 ? Math.max(0.05, 1 - (ph - 0.72) / 0.28) : 1;
          const baseScale = (0.34 + ph * 1.45) * fadeOut;
          sm.scale.set(baseScale * 1.15, baseScale * 0.78, baseScale * 1.05);
        }
      } else {
        for (const sm of this.smokeParticles) sm.visible = false;
      }
    }

    // Realistic Interactive Dynamic Fireflies: autonomous terrain-following meadow drift,
    // curious orbiting around quiet/lit players, scattering when startled, & warm flash cycles!
    const targetOp = isNight && isCalmWeather ? 0.98 : 0;
    this.fireflyMat.opacity += (targetOp - this.fireflyMat.opacity) * Math.min(1, dt * 1.4);
    if (this.fireflyMat.opacity > 0.02) {
      this.fireflies.visible = true;
      const maxRange = 28;
      const maxRangeSq = maxRange * maxRange;
      for (let i = 0; i < this.fireflyAgents.length; i++) {
        const a = this.fireflyAgents[i];
        const dx = a.x - playerX;
        const dz = a.z - playerZ;
        const distSq = dx * dx + dz * dz;
        if (!a.seeded || distSq > maxRangeSq) {
          const ang = Math.random() * Math.PI * 2;
          const rad = 2.6 + Math.random() * (maxRange - 4.0);
          a.x = playerX + Math.cos(ang) * rad;
          a.z = playerZ + Math.sin(ang) * rad;
          a.groundY = sampleGroundY ? sampleGroundY(a.x, a.z) : playerY;
          a.groundRefreshTimer = 0.25 * (0.5 + Math.random());
          a.y = a.groundY + a.hoverOffset;
          a.seeded = true;
        }

        // Organic lazy wandering velocity with gentle wind drift
        a.turnTimer -= dt;
        if (a.turnTimer <= 0) {
          a.turnTimer = 1.0 + Math.random() * 2.2;
          const steerAng = Math.random() * Math.PI * 2;
          const spd = 0.28 + Math.random() * 0.62;
          a.vx = Math.cos(steerAng) * spd;
          a.vz = Math.sin(steerAng) * spd;
        }

        // Interactive player reaction: dart away if very close (<1.6m), gently orbit if curious (1.6m..7.5m)
        const dist = Math.sqrt(Math.max(0.001, distSq));
        let glowBoost = 1.0;
        if (dist < 1.85) {
          const fleePush = (1.85 - dist) * 2.8;
          a.vx += (dx / dist) * fleePush * dt * 4.5;
          a.vz += (dz / dist) * fleePush * dt * 4.5;
          glowBoost = 1.55; // startled bright shimmer!
        } else if (dist < 7.5) {
          // Curious tangential swirl gently pulled toward a cozy 3.4m orbit halo
          const tangentX = -dz / dist;
          const tangentZ = dx / dist;
          const radialPull = (dist - 3.4) * 0.28;
          a.vx += (tangentX * 0.65 - (dx / dist) * radialPull) * dt * 2.0;
          a.vz += (tangentZ * 0.65 - (dz / dist) * radialPull) * dt * 2.0;
          glowBoost = 1.0 + (1 - dist / 7.5) * 0.55;
        }
        // Soft damping keeps bursts silky smooth
        const spdSq = a.vx * a.vx + a.vz * a.vz;
        if (spdSq > 10.24) {
          const k = 3.2 / Math.sqrt(spdSq);
          a.vx *= k;
          a.vz *= k;
        }
        a.vx *= Math.exp(-0.55 * dt);
        a.vz *= Math.exp(-0.55 * dt);

        a.x += (a.vx + windX * 0.06) * dt;
        a.z += (a.vz + windZ * 0.06) * dt;
        a.groundRefreshTimer -= dt;
        if (a.groundRefreshTimer <= 0) {
          a.groundRefreshTimer = 0.25;
          a.groundY = sampleGroundY ? sampleGroundY(a.x, a.z) : playerY;
        }
        const gY = sampleGroundY ? a.groundY : playerY;
        const targetY = gY + a.hoverOffset + Math.sin(elapsed * 1.45 + i * 1.9) * 0.36;
        a.y += (targetY - a.y) * Math.min(1, dt * 2.4);

        // Staggered realistic firefly lantern flash: sharp warm burst -> soft fade -> dark pause!
        const cyc = ((elapsed / a.flashPeriod) + a.flashPhase * 0.159) % 1;
        const decay = cyc < 0.46 ? 1 - (cyc - 0.16) / 0.3 : 0;
        const flash = Math.min(
          1.4,
          glowBoost *
            (cyc < 0.16
              ? Math.sin((cyc / 0.16) * Math.PI * 0.5)
              : cyc < 0.46
                ? decay * decay * (0.78 + 0.22 * decay)
                : 0.08),
        );

        this.fireflyPos[i * 3] = a.x;
        this.fireflyPos[i * 3 + 1] = a.y;
        this.fireflyPos[i * 3 + 2] = a.z;
        this.fireflyCol[i * 3] = Math.min(1, 0.92 * flash);
        this.fireflyCol[i * 3 + 1] = Math.min(1, 1.0 * flash);
        this.fireflyCol[i * 3 + 2] = Math.min(1, 0.36 * flash);
      }
      if (dt > 0 && this.fireflyAgents.length > 0) {
        const floatCount = this.fireflyAgents.length * 3;
        const posAttr = this.fireflies.geometry.attributes.position as THREE.BufferAttribute;
        const colAttr = this.fireflies.geometry.attributes.color as THREE.BufferAttribute;
        posAttr.clearUpdateRanges();
        posAttr.addUpdateRange(0, floatCount);
        posAttr.needsUpdate = true;
        colAttr.clearUpdateRanges();
        colAttr.addUpdateRange(0, floatCount);
        colAttr.needsUpdate = true;
      }
    } else if (targetOp === 0) {
      this.fireflyMat.opacity = 0;
      this.fireflies.visible = false;
    }
  }

  /** Scatters nearby fireflies outward (e.g., on footsteps, melee swings, or gunshots). */
  scatterFireflies(x: number, y: number, z: number, radiusM = 6.5, strength = 2.8): void {
    if (!this.fireflies.visible) return;
    const r2 = radiusM * radiusM;
    const invRadius = 1 / radiusM;
    const agents = this.fireflyAgents;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.seeded) continue;
      const dx = a.x - x;
      const dz = a.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < r2 && Math.abs(a.y - y) < 4.5) {
        const d = Math.sqrt(Math.max(0.05, d2));
        const invD = 1 / d;
        const push = (1 - d * invRadius) * strength;
        a.vx += dx * invD * push;
        a.vz += dz * invD * push;
        a.turnTimer = 0.7 + Math.random() * 0.9;
      }
    }
  }

  dispose(): void {
    for (const g of this.boxGeoCache.values()) g.dispose();
    this.boxGeoCache.clear();
    for (const g of this.unitBoxGeoCache.values()) g.dispose();
    this.unitBoxGeoCache.clear();
    for (const g of this.octagonBackGeoCache.values()) g.dispose();
    this.octagonBackGeoCache.clear();
    for (const g of this.octagonFaceGeoCache.values()) g.dispose();
    this.octagonFaceGeoCache.clear();
    for (const m of Object.values(this.mats)) {
      const std = m as THREE.MeshStandardMaterial;
      std.map?.dispose();
      std.roughnessMap?.dispose();
      m.dispose();
    }
    for (const m of this.paintMatCache.values()) {
      m.map?.dispose();
      m.roughnessMap?.dispose();
      m.dispose();
    }
    this.paintMatCache.clear();
    for (const m of this.shopSignMats.values()) {
      m.map?.dispose();
      m.dispose();
    }
    this.shopSignMats.clear();
    for (const entry of this.waterTowerMatCache.values()) {
      entry.tankMat.dispose();
      entry.signMat.dispose();
      entry.bowlMat.dispose();
      entry.roofMat.dispose();
      entry.steelMat.dispose();
      entry.pipeMat.dispose();
      entry.catwalkMat.dispose();
      for (const tx of entry.texs) tx.dispose();
    }
    this.waterTowerMatCache.clear();
    const corpseCache = (this as unknown as { corpseMatCache?: Map<string, THREE.MeshStandardMaterial> }).corpseMatCache;
    if (corpseCache) {
      for (const m of corpseCache.values()) {
        m.map?.dispose();
        m.dispose();
      }
      corpseCache.clear();
    }
    const tentCache = (this as unknown as { tentMatCache?: Map<string, THREE.MeshStandardMaterial> }).tentMatCache;
    if (tentCache) {
      for (const m of tentCache.values()) {
        m.map?.dispose();
        m.dispose();
      }
      tentCache.clear();
      (this as unknown as { tentMatCache?: Map<string, THREE.MeshStandardMaterial> }).tentMatCache = undefined;
    }
    const wireMat = (this as unknown as { wireMat?: THREE.MeshStandardMaterial }).wireMat;
    if (wireMat) {
      wireMat.map?.dispose();
      wireMat.dispose();
      (this as unknown as { wireMat?: THREE.MeshStandardMaterial }).wireMat = undefined;
    }
    this.lampBulbs.clear();
    this.fireflies.geometry.dispose();
    this.fireflyMat.dispose();
    this.fireflyTex.dispose();
    for (const g of this.meshes.values()) disposeBatchedGroup(g);
    for (const sm of this.smokeParticles) this.group.remove(sm);
    this.smokeParticles.length = 0;
    this.hasCrashPlane = false;
    this.crashPlaneId = null;
    this.meshes.clear();
    this.propChunkCoords.clear();
    this.alivePropIds.clear();
    this.aliveCampfireIds.clear();
    this.campfireMeshes.clear();
  }
}
/**
 * Optimized Blocky Rolling Tumbleweed Renderer (Desert / Red Badlands)
 *
 * Uses 3 nested concentric cutout-alpha pixel-art twig cubes (outer, middle, inner)
 * with rotated UVs per layer for crisp fake voxel depth matching the game's art style.
 * Strictly grounded on dry desert terrain with a restrained spawn cap.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HalfVoxelWorld, VOXEL_SIZE } from '../sim/voxelWorld';
import { getBiomeAt } from '../sim/worldGen';

interface TumbleweedItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  radius: number;
  life: number;
}

const MAX_TUMBLEWEEDS = 6;

function createTumbleweedTexture(): THREE.CanvasTexture {
  const size = 16;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;

    const hash = (x: number, y: number, salt: number): number => {
      let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041);
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };

    const palette = [
      '#5e4324',
      '#785630',
      '#946c3d',
      '#ad824d',
      '#c3985e',
      '#46311a',
    ];

    // Criss-crossing dried desert twig pixels with genuine open alpha holes so nested inner cubes peek through!
    const drawTwig = (x0: number, y0: number, x1: number, y1: number, shadeIdx: number) => {
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const px = Math.round(x0 + (x1 - x0) * t);
        const py = Math.round(y0 + (y1 - y0) * t);
        if (px < 0 || py < 0 || px >= size || py >= size) continue;
        const n = hash(px, py, shadeIdx * 31 + 7);
        const col = palette[Math.min(palette.length - 1, Math.max(0, shadeIdx + (n > 0.65 ? 1 : n < 0.25 ? -1 : 0)))];
        ctx.fillStyle = col;
        ctx.fillRect(px, py, 1, 1);
      }
    };

    // Organic tangled bramble network leaving crisp transparent gaps
    drawTwig(0, 3, 15, 11, 2);
    drawTwig(2, 0, 12, 15, 1);
    drawTwig(15, 2, 1, 13, 3);
    drawTwig(13, 0, 4, 15, 0);
    drawTwig(0, 8, 15, 6, 4);
    drawTwig(6, 0, 9, 15, 2);
    drawTwig(0, 13, 9, 1, 1);
    drawTwig(8, 15, 15, 4, 3);
    drawTwig(2, 5, 13, 3, 2);
    drawTwig(3, 12, 14, 10, 0);
    drawTwig(1, 1, 6, 8, 4);
    drawTwig(10, 7, 14, 14, 1);

    // Extra sparse dry twig speckles around the edges for authentic pixel silhouette
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const h = hash(x, y, 409);
        if (h > 0.86) {
          ctx.fillStyle = palette[Math.floor(hash(x, y, 911) * 5)];
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    // Keep a few guaranteed see-through perforations near corners & center
    const holes: Array<[number, number]> = [
      [0, 0], [1, 0], [15, 0], [0, 15], [15, 15], [14, 15],
      [4, 4], [5, 4], [11, 5], [7, 10], [8, 10], [11, 12],
      [2, 9], [13, 8], [6, 2], [9, 13],
    ];
    for (const [hx, hy] of holes) {
      ctx.clearRect(hx, hy, 1, 1);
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
  tex.needsUpdate = true;
  return tex;
}

/** Rotates each face's UVs by `quarterTurns` (0..3) and offsets to give every nested cube distinct layered depth. */
function rotateAndOffsetFaceUVs(geo: THREE.BoxGeometry, quarterTurns: number, uOff: number, vOff: number): void {
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    let u = uv.getX(i) - 0.5;
    let v = uv.getY(i) - 0.5;
    for (let t = 0; t < quarterTurns; t++) {
      const nu = -v;
      const nv = u;
      u = nu;
      v = nv;
    }
    uv.setXY(i, u + 0.5 + uOff, v + 0.5 + vOff);
  }
  uv.needsUpdate = true;
}

function buildLayeredCubeTumbleweedGeo(): THREE.BufferGeometry {
  // Three concentric cutout-alpha cubes stepping down from outer shell → middle layer → dense inner core
  const layers: Array<{ size: number; turns: number; uOff: number; vOff: number; ry: number; rx: number; shade: number }> = [
    { size: 0.56, turns: 0, uOff: 0.0, vOff: 0.0, ry: 0.0, rx: 0.0, shade: 1.0 },
    { size: 0.43, turns: 1, uOff: 0.25, vOff: 0.125, ry: 0.14, rx: 0.08, shade: 0.84 },
    { size: 0.29, turns: 2, uOff: 0.5, vOff: 0.375, ry: -0.18, rx: 0.14, shade: 0.68 },
  ];

  const parts: THREE.BufferGeometry[] = [];
  for (const l of layers) {
    const g = new THREE.BoxGeometry(l.size, l.size, l.size);
    rotateAndOffsetFaceUVs(g, l.turns, l.uOff, l.vOff);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(l.rx, l.ry, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    g.applyMatrix4(m);
    const pos = g.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      colors[i * 3] = l.shade;
      colors[i * 3 + 1] = l.shade * 0.97;
      colors[i * 3 + 2] = l.shade * 0.92;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return new THREE.BoxGeometry(0.48, 0.48, 0.48);
  merged.computeVertexNormals();
  return merged;
}

export class TumbleweedRenderer {
  private readonly mesh: THREE.InstancedMesh;
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.MeshStandardMaterial;
  private readonly tex: THREE.CanvasTexture;
  private readonly items: TumbleweedItem[] = [];
  private readonly dummy = new THREE.Object3D();
  private spawnTimer = 2.4;
  private windAngle = 0.55;
  private elapsed = 0;

  constructor(scene: THREE.Scene) {
    this.geo = buildLayeredCubeTumbleweedGeo();
    this.tex = createTumbleweedTexture();
    this.mat = new THREE.MeshStandardMaterial({
      map: this.tex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, MAX_TUMBLEWEEDS);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = MAX_TUMBLEWEEDS;
    this.mesh.frustumCulled = false;

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_TUMBLEWEEDS; i++) {
      this.items.push({
        active: false,
        x: 0, y: -100, z: 0,
        vx: 0, vy: 0, vz: 0,
        rx: 0, ry: 0, rz: 0,
        radius: 0.28,
        life: 0,
      });
      this.mesh.setMatrixAt(i, zeroMat);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    scene.add(this.mesh);
  }

  update(world: HalfVoxelWorld, playerX: number, playerZ: number, dt: number, windStrength = 1.0): void {
    const stepDt = Math.min(0.05, Math.max(0.001, dt));
    this.elapsed += stepDt;
    this.windAngle += Math.sin(this.elapsed * 0.17) * stepDt * 0.08;
    const windDirX = Math.cos(this.windAngle);
    const windDirZ = Math.sin(this.windAngle);
    const targetSpeed = 1.45 + windStrength * 1.25;

    this.spawnTimer -= stepDt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 3.2;
      const pvX = Math.floor(playerX / VOXEL_SIZE);
      const pvZ = Math.floor(playerZ / VOXEL_SIZE);
      const biome = getBiomeAt(pvX, pvZ);
      if (biome === 'red_badlands' || biome === 'sage_plains') {
        const allowCount = biome === 'red_badlands' ? MAX_TUMBLEWEEDS : 2;
        let activeCount = 0;
        let freeSlot = -1;
        for (let i = 0; i < MAX_TUMBLEWEEDS; i++) {
          if (this.items[i].active) activeCount++;
          else if (freeSlot < 0) freeSlot = i;
        }
        if (freeSlot >= 0 && activeCount < allowCount) {
          // Spawn upwind strictly on dry ground
          const spread = (Math.random() - 0.5) * 40;
          const dist = 20 + Math.random() * 24;
          const sx = playerX - windDirX * dist - windDirZ * spread;
          const sz = playerZ - windDirZ * dist + windDirX * spread;
          const sb = getBiomeAt(Math.floor(sx / VOXEL_SIZE), Math.floor(sz / VOXEL_SIZE));
          if (sb === 'red_badlands' || (sb === 'sage_plains' && Math.random() < 0.25)) {
            const groundY = world.getGroundHeightAt(sx, sz);
            const waterY = world.getWaterSurfaceY(sx, groundY + 0.2, sz, 2.0, true);
            const overheadBlock = world.getBlock(
              Math.floor(sx / VOXEL_SIZE),
              Math.floor((groundY + 0.5) / VOXEL_SIZE),
              Math.floor(sz / VOXEL_SIZE),
            );
            if (waterY < groundY - 0.08 && groundY > 4 && overheadBlock === 0) {
              const it = this.items[freeSlot];
              it.active = true;
              it.radius = 0.25 + Math.random() * 0.08;
              it.x = sx;
              it.y = groundY + it.radius;
              it.z = sz;
              it.vx = windDirX * targetSpeed * (0.85 + Math.random() * 0.3);
              it.vz = windDirZ * targetSpeed * (0.85 + Math.random() * 0.3);
              it.vy = 0;
              it.rx = Math.random() * Math.PI * 2;
              it.ry = Math.random() * Math.PI * 2;
              it.rz = Math.random() * Math.PI * 2;
              it.life = 18 + Math.random() * 14;
            }
          }
        }
      }
    }

    let dirty = false;
    for (let i = 0; i < MAX_TUMBLEWEEDS; i++) {
      const it = this.items[i];
      if (!it.active) continue;
      dirty = true;
      it.life -= stepDt;
      const dx = it.x - playerX;
      const dz = it.z - playerZ;
      if (it.life <= 0 || dx * dx + dz * dz > 58 * 58) {
        it.active = false;
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const blend = Math.min(1, stepDt * 1.4);
      it.vx += (windDirX * targetSpeed - it.vx) * blend;
      it.vz += (windDirZ * targetSpeed - it.vz) * blend;

      const nextX = it.x + it.vx * stepDt;
      const nextZ = it.z + it.vz * stepDt;
      const groundY = world.getGroundHeightAt(nextX, nextZ);
      const waterY = world.getWaterSurfaceY(nextX, groundY + 0.2, nextZ, 2.0, true);
      if (waterY >= groundY - 0.05) {
        it.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      if (groundY - (it.y - it.radius) > 0.75) {
        it.vx *= -0.45;
        it.vz *= -0.45;
        it.vy = Math.max(it.vy, 1.3);
      } else {
        it.x = nextX;
        it.z = nextZ;
      }

      // Strictly grounded rolling with gentle small hops along dry desert sand
      it.vy -= 12.5 * stepDt;
      it.y += it.vy * stepDt;
      const floorCenter = groundY + it.radius;
      if (it.y <= floorCenter) {
        it.y = floorCenter;
        if (Math.abs(it.vy) > 1.0) {
          it.vy = Math.abs(it.vy) * 0.35;
        } else {
          it.vy = Math.random() < stepDt * 0.75 ? 1.15 + Math.random() * 0.7 : 0;
        }
      }

      const spd = Math.sqrt(it.vx * it.vx + it.vz * it.vz);
      const rollRad = (spd * stepDt) / Math.max(0.18, it.radius);
      it.rx += rollRad * (it.vz / Math.max(0.1, spd));
      it.rz -= rollRad * (it.vx / Math.max(0.1, spd));
      it.ry += stepDt * 0.28;

      const sc = it.radius / 0.28;
      this.dummy.position.set(it.x, it.y, it.z);
      this.dummy.rotation.set(it.rx, it.ry, it.rz);
      this.dummy.scale.set(sc, sc, sc);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }

    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
    this.mesh.parent?.remove(this.mesh);
  }
}

/**
 * Contoured Procedural PBR 2-Person Tandem Kayak Scene Renderer
 *
 * Replaces stacked rectangular boxes with a beveled, tapered ExtrudeGeometry
 * rotomolded hull, raised bow/stern rockers, contoured cockpit coaming rings,
 * ergonomic seatbacks, crisscrossed bungee rigging, bow/stern carry loops,
 * aluminum-shaft feathered double paddle, and 32×32 paired albedo+bump textures.
 */

import * as THREE from 'three';
import { KayakEntity } from '../sim/kayaks';
import { disposePbrMaterial, makePbrMaterial } from './pbrMaterials';
import { disposeBatchedGroup, mergeStaticGroupByMaterial } from './meshBatcher';

interface KayakMeshNode {
  group: THREE.Group;
  stowedPaddle: THREE.Group;
}

function buildHullGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  // Top-down symmetrical kayak hull profile (Z = length ±2.28m, X = beam ±0.40m)
  s.moveTo(0, -2.28);
  s.quadraticCurveTo(0.28, -1.78, 0.39, -0.95);
  s.lineTo(0.40, 0.95);
  s.quadraticCurveTo(0.28, 1.78, 0, 2.28);
  s.quadraticCurveTo(-0.28, 1.78, -0.39, 0.95);
  s.lineTo(-0.40, -0.95);
  s.quadraticCurveTo(-0.28, -1.78, 0, -2.28);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 8,
  });
  // Rotate so length lies along Z and height lies along Y (bottom near y=0)
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0.28, 0);
  // Add subtle bow/stern rocker curve so ends lift gracefully above waterline
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const normZ = Math.min(1, Math.abs(z) / 2.28);
    const rocker = normZ * normZ * 0.11;
    pos.setY(i, y + rocker);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildCoamingGeometry(): THREE.ExtrudeGeometry {
  const outer = new THREE.Shape();
  outer.ellipse(0, 0, 0.26, 0.42, 0, Math.PI * 2, false, 0);
  const inner = new THREE.Path();
  inner.ellipse(0, 0, 0.20, 0.35, 0, Math.PI * 2, true, 0);
  outer.holes.push(inner);
  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 1,
    curveSegments: 12,
  });
  geo.rotateX(Math.PI / 2);
  return geo;
}

export class KayakSceneRenderer {
  private readonly nodes = new Map<number, KayakMeshNode>();
  private readonly hullMats = new Map<number, THREE.MeshStandardMaterial>();
  private readonly darkTrimMat = makePbrMaterial({ baseHex: 0x262a2e, accentHex: 0x131618, pattern: 'brushed_steel', roughness: 0.62, metalness: 0.22, bumpScale: 0.012 });
  private readonly seatMat = makePbrMaterial({ baseHex: 0x3a3e42, accentHex: 0x1e2124, pattern: 'quilt_fabric', roughness: 0.92, metalness: 0.02, bumpScale: 0.018 });
  private readonly cavityMat = new THREE.MeshStandardMaterial({ color: 0x121417, roughness: 0.96, metalness: 0.02 });
  private readonly paddleShaftMat = makePbrMaterial({ baseHex: 0x676f78, accentHex: 0x3a4046, pattern: 'brushed_steel', roughness: 0.36, metalness: 0.78, bumpScale: 0.01 });
  private readonly paddleBladeMat = makePbrMaterial({ baseHex: 0xc97b28, accentHex: 0x764310, pattern: 'polyethylene', roughness: 0.56, metalness: 0.08, bumpScale: 0.012 });
  private readonly cordMat = makePbrMaterial({ baseHex: 0xd8cdb5, accentHex: 0x877b64, pattern: 'canvas_weave', roughness: 0.88, metalness: 0.02, bumpScale: 0.012 });

  private readonly hullGeo = buildHullGeometry();
  private readonly coamingGeo = buildCoamingGeometry();
  private readonly cavityGeo = new THREE.CylinderGeometry(0.20, 0.19, 0.05, 12);
  private readonly backGeo = new THREE.BoxGeometry(0.34, 0.22, 0.055);
  private readonly gripGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.16, 8);
  private readonly cordGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.48, 6);
  private readonly shaftGeo = new THREE.CylinderGeometry(0.014, 0.014, 1.92, 8);
  private readonly bladeGeo = new THREE.BoxGeometry(0.14, 0.014, 0.38);
  private readonly tipCapGeo = new THREE.BoxGeometry(0.16, 0.16, 0.12);

  constructor(private readonly scene: THREE.Scene) {
    this.cavityGeo.scale(1, 1, 1.75);
    this.gripGeo.rotateZ(Math.PI / 2);
    this.cordGeo.rotateZ(Math.PI / 2);
    this.shaftGeo.rotateX(Math.PI / 2);
  }

  private getHullMat(colorHex: number): THREE.MeshStandardMaterial {
    let mat = this.hullMats.get(colorHex);
    if (!mat) {
      const r = Math.max(0, ((colorHex >> 16) & 255) - 46);
      const g = Math.max(0, ((colorHex >> 8) & 255) - 46);
      const b = Math.max(0, (colorHex & 255) - 46);
      const darkHex = (r << 16) | (g << 8) | b;
      mat = makePbrMaterial({
        baseHex: colorHex,
        accentHex: darkHex,
        pattern: 'polyethylene',
        roughness: 0.48,
        metalness: 0.08,
        bumpScale: 0.018,
      });
      this.hullMats.set(colorHex, mat);
    }
    return mat;
  }

  private buildKayakNode(colorHex: number): KayakMeshNode {
    const group = new THREE.Group();
    const hullMat = this.getHullMat(colorHex);

    const hull = new THREE.Mesh(this.hullGeo, hullMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    group.add(hull);

    // Bow & stern protective rubber bumper caps + carry handles
    for (const dir of [1, -1]) {
      const tip = new THREE.Mesh(this.tipCapGeo, this.darkTrimMat);
      tip.position.set(0, 0.28, dir * 2.24);
      tip.rotation.x = dir * -0.18;
      group.add(tip);

      const handle = new THREE.Mesh(this.gripGeo, this.cordMat);
      handle.position.set(0, 0.41, dir * 2.04);
      group.add(handle);
    }

    // Dual contoured tandem cockpits with raised coaming rims & ergonomic seatbacks
    for (const cz of [0.54, -0.58]) {
      const coaming = new THREE.Mesh(this.coamingGeo, this.darkTrimMat);
      coaming.position.set(0, 0.365, cz);
      coaming.receiveShadow = true;
      group.add(coaming);

      const cavity = new THREE.Mesh(this.cavityGeo, this.cavityMat);
      cavity.position.set(0, 0.335, cz);
      group.add(cavity);

      const back = new THREE.Mesh(this.backGeo, this.seatMat);
      back.position.set(0, 0.37, cz - 0.26);
      back.rotation.x = -0.22;
      group.add(back);
    }

    // Crisscrossing bow & stern elastic deck bungee rigging cords
    for (const bz of [1.26, -1.28]) {
      for (const tilt of [-0.36, 0.36]) {
        const cord = new THREE.Mesh(this.cordGeo, this.cordMat);
        cord.position.set(0, 0.36, bz);
        cord.rotation.y = tilt;
        group.add(cord);
      }
      const straight = new THREE.Mesh(this.cordGeo, this.cordMat);
      straight.scale.set(0.86, 1, 1);
      straight.position.set(0, 0.355, bz + (bz > 0 ? 0.22 : -0.22));
      group.add(straight);
    }

    // Aluminum-shaft feathered double paddle stowed along starboard gunwale
    const stowedPaddle = new THREE.Group();
    const shaft = new THREE.Mesh(this.shaftGeo, this.paddleShaftMat);
    const b1 = new THREE.Mesh(this.bladeGeo, this.paddleBladeMat);
    b1.position.set(0, 0, 1.02);
    b1.rotation.z = 0.25;
    const b2 = new THREE.Mesh(this.bladeGeo, this.paddleBladeMat);
    b2.position.set(0, 0, -1.02);
    b2.rotation.z = -0.3;
    stowedPaddle.add(shaft, b1, b2);
    stowedPaddle.position.set(0.39, 0.38, 0.08);
    stowedPaddle.rotation.y = 0.06;
    group.add(stowedPaddle);

    // Collapse static rigging cords, handles, seats & hull by material while keeping stowedPaddle toggleable
    mergeStaticGroupByMaterial(group, { exclude: new Set([stowedPaddle]), minShadowExtent: 0.35 });
    return { group, stowedPaddle };
  }

  private readonly aliveIdsScratch = new Set<number>();

  sync(kayaks: KayakEntity[]): void {
    const alive = this.aliveIdsScratch;
    alive.clear();
    for (let i = 0; i < kayaks.length; i++) {
      const k = kayaks[i];
      alive.add(k.id);
      let node = this.nodes.get(k.id);
      if (!node) {
        node = this.buildKayakNode(k.colorHex);
        this.nodes.set(k.id, node);
        this.scene.add(node.group);
      }
      node.group.position.set(k.x, k.y, k.z);
      node.group.rotation.set(k.pitchBob, k.yaw, k.rollBob);
      node.stowedPaddle.visible = !k.mounted;
    }
    for (const [id, node] of this.nodes.entries()) {
      if (!alive.has(id)) {
        disposeBatchedGroup(node.group);
        this.scene.remove(node.group);
        this.nodes.delete(id);
      }
    }
  }

  dispose(): void {
    for (const node of this.nodes.values()) {
      disposeBatchedGroup(node.group);
      this.scene.remove(node.group);
    }
    this.nodes.clear();
    for (const mat of this.hullMats.values()) {
      disposePbrMaterial(mat);
    }
    this.hullMats.clear();
    for (const m of [
      this.darkTrimMat,
      this.seatMat,
      this.cavityMat,
      this.paddleShaftMat,
      this.paddleBladeMat,
      this.cordMat,
    ]) {
      disposePbrMaterial(m);
    }
    this.hullGeo.dispose();
    this.coamingGeo.dispose();
    this.cavityGeo.dispose();
    this.backGeo.dispose();
    this.gripGeo.dispose();
    this.cordGeo.dispose();
    this.shaftGeo.dispose();
    this.bladeGeo.dispose();
    this.tipCapGeo.dispose();
  }
}

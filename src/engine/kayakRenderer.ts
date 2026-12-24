/**
 * Contoured Procedural PBR 2-Person Tandem Kayak Scene Renderer
 *
 * Uses a true hollow dual-cockpit ExtrudeGeometry hull with raised bow/stern rockers,
 * normalized box-projected UVs (zero stretched textures), recessed cockpit floor pans,
 * flush coaming rims seated cleanly above the deck, ergonomic seats tucked inside
 * the cockpits (zero hull clipping), flush bow/stern carry loops, bungee rigging,
 * and an aluminum-shaft feathered double paddle.
 */

import * as THREE from 'three';
import { KayakEntity } from '../sim/kayaks';
import { disposePbrMaterial, makePbrMaterial } from './pbrMaterials';
import { disposeBatchedGroup, mergeStaticGroupByMaterial } from './meshBatcher';
import { createContactShadowMaterial, getSharedContactShadowGeo } from './contactShadow';

interface KayakMeshNode {
  group: THREE.Group;
  stowedPaddle: THREE.Group;
  contactShadow: THREE.Mesh;
}

const COCKPIT_ZS = [0.58, -0.58] as const;
const COCKPIT_RX = 0.23;
const COCKPIT_RZ = 0.42;

/**
 * Recomputes uniform world-scale box-projected UVs so textures never stretch along
 * curved bow/stern tapers or extruded side walls.
 */
function applyBoxProjectedUvs(geo: THREE.BufferGeometry, tileMeters = 0.72): void {
  geo.computeVertexNormals();
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const uvs = new Float32Array(pos.count * 2);
  const inv = 1 / Math.max(0.05, tileMeters);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));
    if (ay >= ax && ay >= az) {
      uvs[i * 2] = x * inv;
      uvs[i * 2 + 1] = z * inv;
    } else if (ax >= az) {
      uvs[i * 2] = z * inv;
      uvs[i * 2 + 1] = y * inv;
    } else {
      uvs[i * 2] = x * inv;
      uvs[i * 2 + 1] = y * inv;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function getRockerY(z: number): number {
  const normZ = Math.min(1, Math.abs(z) / 2.28);
  return normZ * normZ * 0.105;
}

/** Lower solid keel/floor shell sitting strictly beneath the open cockpit floor. */
function buildLowerHullGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  // Shape Y maps to world Z after rotateX(PI/2)
  s.moveTo(0, -2.26);
  s.quadraticCurveTo(0.28, -1.78, 0.38, -0.95);
  s.lineTo(0.39, 0.95);
  s.quadraticCurveTo(0.28, 1.78, 0, 2.26);
  s.quadraticCurveTo(-0.28, 1.78, -0.39, 0.95);
  s.lineTo(-0.38, -0.95);
  s.quadraticCurveTo(-0.28, -1.78, 0, -2.26);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.13,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.rotateX(Math.PI / 2);
  // Top surface sits near y = 0.165, bottom near y = 0.01
  geo.translate(0, 0.14, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const y = pos.getY(i);
    pos.setY(i, y + getRockerY(z));
  }
  applyBoxProjectedUvs(geo, 0.65);
  return geo;
}

/** Upper rotomolded deck shell with two true cutout cockpit holes (no deck clipping!). */
function buildUpperDeckGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -2.28);
  s.quadraticCurveTo(0.29, -1.78, 0.40, -0.95);
  s.lineTo(0.41, 0.95);
  s.quadraticCurveTo(0.29, 1.78, 0, 2.28);
  s.quadraticCurveTo(-0.29, 1.78, -0.41, 0.95);
  s.lineTo(-0.40, -0.95);
  s.quadraticCurveTo(-0.29, -1.78, 0, -2.28);

  for (const cz of COCKPIT_ZS) {
    const hole = new THREE.Path();
    hole.ellipse(0, cz, COCKPIT_RX, COCKPIT_RZ, 0, Math.PI * 2, true, 0);
    s.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.024,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.rotateX(Math.PI / 2);
  // Spans y = 0.14..0.338 cleanly stacked on top of the lower shell
  geo.translate(0, 0.31, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const y = pos.getY(i);
    pos.setY(i, y + getRockerY(z));
  }
  applyBoxProjectedUvs(geo, 0.65);
  return geo;
}

/** Raised black rubber cockpit coaming collar seated cleanly above the open cutout. */
function buildCoamingGeometry(): THREE.ExtrudeGeometry {
  const outer = new THREE.Shape();
  outer.ellipse(0, 0, COCKPIT_RX + 0.045, COCKPIT_RZ + 0.05, 0, Math.PI * 2, false, 0);
  const inner = new THREE.Path();
  inner.ellipse(0, 0, COCKPIT_RX - 0.015, COCKPIT_RZ - 0.015, 0, Math.PI * 2, true, 0);
  outer.holes.push(inner);
  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 1,
    curveSegments: 16,
  });
  geo.rotateX(Math.PI / 2);
  applyBoxProjectedUvs(geo, 0.45);
  return geo;
}

export class KayakSceneRenderer {
  private readonly nodes = new Map<number, KayakMeshNode>();
  private readonly hullMats = new Map<number, THREE.MeshStandardMaterial>();
  private readonly darkTrimMat = makePbrMaterial({ baseHex: 0x262a2e, accentHex: 0x131618, pattern: 'brushed_steel', roughness: 0.62, metalness: 0.22, bumpScale: 0.012 });
  private readonly seatMat = makePbrMaterial({ baseHex: 0x3b4046, accentHex: 0x1f2328, pattern: 'quilt_fabric', roughness: 0.92, metalness: 0.02, bumpScale: 0.016 });
  private readonly cavityMat = makePbrMaterial({ baseHex: 0x191d22, accentHex: 0x0e1114, pattern: 'polyethylene', roughness: 0.94, metalness: 0.04, bumpScale: 0.01 });
  private readonly paddleShaftMat = makePbrMaterial({ baseHex: 0x676f78, accentHex: 0x3a4046, pattern: 'brushed_steel', roughness: 0.36, metalness: 0.78, bumpScale: 0.01 });
  private readonly paddleBladeMat = makePbrMaterial({ baseHex: 0xc97b28, accentHex: 0x764310, pattern: 'polyethylene', roughness: 0.56, metalness: 0.08, bumpScale: 0.012 });
  private readonly cordMat = makePbrMaterial({ baseHex: 0xd8cdb5, accentHex: 0x877b64, pattern: 'canvas_weave', roughness: 0.88, metalness: 0.02, bumpScale: 0.01 });

  private readonly lowerHullGeo = buildLowerHullGeometry();
  private readonly upperDeckGeo = buildUpperDeckGeometry();
  private readonly coamingGeo = buildCoamingGeometry();
  private readonly cavityFloorGeo = new THREE.CylinderGeometry(COCKPIT_RX - 0.012, COCKPIT_RX - 0.022, 0.025, 16);
  private readonly seatPanGeo = new THREE.BoxGeometry(0.32, 0.05, 0.28);
  private readonly backGeo = new THREE.BoxGeometry(0.31, 0.19, 0.05);
  private readonly gripGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.15, 8);
  private readonly anchorGeo = new THREE.BoxGeometry(0.032, 0.025, 0.032);
  private readonly cordGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.44, 6);
  private readonly shaftGeo = new THREE.CylinderGeometry(0.013, 0.013, 1.92, 8);
  private readonly bladeGeo = new THREE.BoxGeometry(0.14, 0.014, 0.38);
  private readonly tipCapGeo = new THREE.BoxGeometry(0.13, 0.17, 0.11);

  constructor(private readonly scene: THREE.Scene) {
    this.cavityFloorGeo.scale(1, 1, (COCKPIT_RZ - 0.01) / (COCKPIT_RX - 0.012));
    this.gripGeo.rotateZ(Math.PI / 2);
    this.cordGeo.rotateZ(Math.PI / 2);
    this.shaftGeo.rotateX(Math.PI / 2);
    applyBoxProjectedUvs(this.seatPanGeo, 0.38);
    applyBoxProjectedUvs(this.backGeo, 0.38);
    applyBoxProjectedUvs(this.tipCapGeo, 0.35);
    applyBoxProjectedUvs(this.bladeGeo, 0.35);
  }

  private getHullMat(colorHex: number): THREE.MeshStandardMaterial {
    let mat = this.hullMats.get(colorHex);
    if (!mat) {
      const r = Math.max(0, ((colorHex >> 16) & 255) - 38);
      const g = Math.max(0, ((colorHex >> 8) & 255) - 38);
      const b = Math.max(0, (colorHex & 255) - 38);
      const darkHex = (r << 16) | (g << 8) | b;
      mat = makePbrMaterial({
        baseHex: colorHex,
        accentHex: darkHex,
        pattern: 'polyethylene',
        roughness: 0.46,
        metalness: 0.06,
        bumpScale: 0.012,
      });
      this.hullMats.set(colorHex, mat);
    }
    return mat;
  }

  private buildKayakNode(colorHex: number): KayakMeshNode {
    const group = new THREE.Group();
    const hullMat = this.getHullMat(colorHex);

    const lower = new THREE.Mesh(this.lowerHullGeo, hullMat);
    lower.castShadow = true;
    lower.receiveShadow = true;
    group.add(lower);

    const deck = new THREE.Mesh(this.upperDeckGeo, hullMat);
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    // Bow & stern protective rubber bumper caps + properly anchored carry handles
    for (const dir of [1, -1]) {
      const tipY = 0.25 + getRockerY(2.24);
      const tip = new THREE.Mesh(this.tipCapGeo, this.darkTrimMat);
      tip.position.set(0, tipY, dir * 2.25);
      tip.rotation.x = dir * -0.14;
      group.add(tip);

      const handleZ = dir * 1.98;
      const deckTopY = 0.338 + getRockerY(handleZ);
      const handle = new THREE.Mesh(this.gripGeo, this.cordMat);
      handle.position.set(0, deckTopY + 0.048, handleZ);
      group.add(handle);

      for (const sx of [-0.075, 0.075]) {
        const post = new THREE.Mesh(this.anchorGeo, this.darkTrimMat);
        post.position.set(sx, deckTopY + 0.02, handleZ);
        group.add(post);
      }
    }

    // True recessed dual tandem cockpits with raised coaming collars & properly seated chairs
    for (const cz of COCKPIT_ZS) {
      const rimY = 0.342 + getRockerY(cz) + 0.048;
      const coaming = new THREE.Mesh(this.coamingGeo, this.darkTrimMat);
      coaming.position.set(0, rimY, cz);
      coaming.receiveShadow = true;
      coaming.castShadow = false;
      group.add(coaming);

      // Dark non-clipping floor pan strictly recessed inside the cutout opening
      const floorY = 0.175 + getRockerY(cz);
      const cavityFloor = new THREE.Mesh(this.cavityFloorGeo, this.cavityMat);
      cavityFloor.position.set(0, floorY, cz);
      cavityFloor.receiveShadow = true;
      group.add(cavityFloor);

      // Ergonomic seat cushion seated flat on cockpit floor
      const pan = new THREE.Mesh(this.seatPanGeo, this.seatMat);
      pan.position.set(0, floorY + 0.032, cz - 0.12);
      pan.receiveShadow = true;
      group.add(pan);

      // Low contoured backrest tucked inside rear cockpit rim (zero hull clipping)
      const back = new THREE.Mesh(this.backGeo, this.seatMat);
      back.position.set(0, floorY + 0.135, cz - 0.27);
      back.rotation.x = -0.18;
      back.castShadow = false;
      group.add(back);
    }

    // Crisscrossing bow & stern elastic deck bungee rigging cords flush above rocker
    for (const bz of [1.34, -1.34]) {
      const dy = 0.344 + getRockerY(bz);
      for (const tilt of [-0.34, 0.34]) {
        const cord = new THREE.Mesh(this.cordGeo, this.cordMat);
        cord.position.set(0, dy + 0.012, bz);
        cord.rotation.y = tilt;
        group.add(cord);
      }
      const fwdZ = bz + (bz > 0 ? 0.21 : -0.21);
      const straight = new THREE.Mesh(this.cordGeo, this.cordMat);
      straight.scale.set(0.84, 1, 1);
      straight.position.set(0, 0.344 + getRockerY(fwdZ) + 0.012, fwdZ);
      group.add(straight);
    }

    // Aluminum-shaft feathered double paddle stowed cleanly along starboard gunwale
    const stowedPaddle = new THREE.Group();
    const shaft = new THREE.Mesh(this.shaftGeo, this.paddleShaftMat);
    shaft.castShadow = true;
    const b1 = new THREE.Mesh(this.bladeGeo, this.paddleBladeMat);
    b1.position.set(0, 0, 1.02);
    b1.rotation.z = 0.22;
    b1.castShadow = true;
    const b2 = new THREE.Mesh(this.bladeGeo, this.paddleBladeMat);
    b2.position.set(0, 0, -1.02);
    b2.rotation.z = -0.26;
    b2.castShadow = true;
    stowedPaddle.add(shaft, b1, b2);
    stowedPaddle.position.set(0.395, 0.365, 0.04);
    stowedPaddle.rotation.y = 0.03;
    group.add(stowedPaddle);

    mergeStaticGroupByMaterial(group, { exclude: new Set([stowedPaddle]), minShadowExtent: 0.16 });
    const contactShadow = new THREE.Mesh(getSharedContactShadowGeo(), this.contactShadowMat);
    contactShadow.scale.set(0.96, 1, 4.55);
    contactShadow.renderOrder = -1;
    contactShadow.userData.ignoreRaycast = true;
    return { group, stowedPaddle, contactShadow };
  }

  private readonly contactShadowMat = createContactShadowMaterial(0.34);
  private readonly aliveIdsScratch = new Set<number>();

  sync(kayaks: KayakEntity[], shakeKayakId: number | null = null, shakeTimer = 0): void {
    const alive = this.aliveIdsScratch;
    alive.clear();
    const shakeAmt = shakeTimer > 0 ? Math.min(1, shakeTimer / 0.55) : 0;
    for (let i = 0; i < kayaks.length; i++) {
      const k = kayaks[i];
      alive.add(k.id);
      let node = this.nodes.get(k.id);
      if (!node) {
        node = this.buildKayakNode(k.colorHex);
        this.nodes.set(k.id, node);
        this.scene.add(node.group);
        this.scene.add(node.contactShadow);
      }
      const isShaking = shakeKayakId !== null && k.id === shakeKayakId && shakeAmt > 0;
      const shakeRoll = isShaking ? Math.sin(shakeTimer * 44) * 0.16 * shakeAmt : 0;
      const shakePitch = isShaking ? Math.cos(shakeTimer * 36) * 0.06 * shakeAmt : 0;
      const shakeDrop = isShaking ? -Math.abs(Math.sin(shakeTimer * 30)) * 0.055 * shakeAmt : 0;
      node.group.position.set(k.x, k.y + shakeDrop, k.z);
      node.group.rotation.set(k.pitchBob + shakePitch, k.yaw, k.rollBob + shakeRoll);
      node.stowedPaddle.visible = !k.mounted;
      // Keep contact shadow flush on water/ground plane beneath kayak hull
      node.contactShadow.position.set(k.x, k.y + 0.015, k.z);
      node.contactShadow.rotation.set(0, k.yaw, 0);
    }
    for (const [id, node] of this.nodes.entries()) {
      if (!alive.has(id)) {
        disposeBatchedGroup(node.group);
        this.scene.remove(node.group);
        this.scene.remove(node.contactShadow);
        this.nodes.delete(id);
      }
    }
  }

  dispose(): void {
    for (const node of this.nodes.values()) {
      disposeBatchedGroup(node.group);
      this.scene.remove(node.group);
      this.scene.remove(node.contactShadow);
    }
    this.nodes.clear();
    this.contactShadowMat.dispose();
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
    this.lowerHullGeo.dispose();
    this.upperDeckGeo.dispose();
    this.coamingGeo.dispose();
    this.cavityFloorGeo.dispose();
    this.seatPanGeo.dispose();
    this.backGeo.dispose();
    this.gripGeo.dispose();
    this.anchorGeo.dispose();
    this.cordGeo.dispose();
    this.shaftGeo.dispose();
    this.bladeGeo.dispose();
    this.tipCapGeo.dispose();
  }
}

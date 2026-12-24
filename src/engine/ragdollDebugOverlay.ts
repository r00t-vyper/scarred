/**
 * Toggleable Three.js wireframe debug overlay for the universal XPBD ragdoll engine.
 * Colors inset proxies by state:
 *  - Active (FullRagdoll / HitReact / Stagger / Animated): bright phosphor lime
 *  - Sleeping: cool slate blue
 *  - Clamped (depenetration / velocity safety hit): magenta
 *  - Submerged (inside voxel fluid): cyan
 * Also renders joint anchor frames, swing limit cones, live contact normals, and friction vectors.
 */

import * as THREE from 'three';
import type { RagdollWorld } from '../sim/ragdoll';

const COLOR_ACTIVE = 0x56f07a;
const COLOR_SLEEPING = 0x5c8ab8;
const COLOR_CLAMPED = 0xf244a4;
const COLOR_SUBMERGED = 0x38d8f0;
const COLOR_NORMAL = 0xffb830;
const COLOR_FRICTION = 0xff4c4c;
const COLOR_JOINT = 0xe8f5e9;

export class RagdollDebugOverlay {
  readonly group = new THREE.Group();
  private visible = false;
  private proxyLines: THREE.LineSegments;
  private vectorLines: THREE.LineSegments;
  private proxyPositions: Float32Array;
  private proxyColors: Float32Array;
  private vectorPositions: Float32Array;
  private vectorColors: Float32Array;
  private readonly maxSegments = 4096;
  private readonly maxVectorSegments = 1024;
  private readonly tmpColor = new THREE.Color();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();

  constructor() {
    this.group.name = 'ragdoll_debug_overlay';
    this.group.visible = false;

    this.proxyPositions = new Float32Array(this.maxSegments * 6);
    this.proxyColors = new Float32Array(this.maxSegments * 6);
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.proxyPositions, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(this.proxyColors, 3));
    pGeo.setDrawRange(0, 0);
    const pMat = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.92 });
    this.proxyLines = new THREE.LineSegments(pGeo, pMat);
    this.proxyLines.frustumCulled = false;
    this.proxyLines.renderOrder = 999;

    this.vectorPositions = new Float32Array(this.maxVectorSegments * 6);
    this.vectorColors = new Float32Array(this.maxVectorSegments * 6);
    const vGeo = new THREE.BufferGeometry();
    vGeo.setAttribute('position', new THREE.BufferAttribute(this.vectorPositions, 3));
    vGeo.setAttribute('color', new THREE.BufferAttribute(this.vectorColors, 3));
    vGeo.setDrawRange(0, 0);
    const vMat = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.95 });
    this.vectorLines = new THREE.LineSegments(vGeo, vMat);
    this.vectorLines.frustumCulled = false;
    this.vectorLines.renderOrder = 1000;

    this.group.add(this.proxyLines, this.vectorLines);
  }

  isEnabled(): boolean {
    return this.visible;
  }

  setEnabled(enabled: boolean): void {
    this.visible = enabled;
    this.group.visible = enabled;
  }

  toggle(): boolean {
    this.setEnabled(!this.visible);
    return this.visible;
  }

  update(world: RagdollWorld): void {
    if (!this.visible) return;
    let pSeg = 0;
    let vSeg = 0;
    const pPos = this.proxyPositions;
    const pCol = this.proxyColors;
    const vPos = this.vectorPositions;
    const vCol = this.vectorColors;

    const pushSeg = (arrP: Float32Array, arrC: Float32Array, idx: number, maxS: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, hex: number) => {
      if (idx >= maxS) return idx;
      this.tmpColor.setHex(hex);
      const o = idx * 6;
      arrP[o] = ax; arrP[o + 1] = ay; arrP[o + 2] = az;
      arrP[o + 3] = bx; arrP[o + 4] = by; arrP[o + 5] = bz;
      arrC[o] = this.tmpColor.r; arrC[o + 1] = this.tmpColor.g; arrC[o + 2] = this.tmpColor.b;
      arrC[o + 3] = this.tmpColor.r; arrC[o + 4] = this.tmpColor.g; arrC[o + 5] = this.tmpColor.b;
      return idx + 1;
    };

    const instances = world.getInstances();
    for (let ii = 0; ii < instances.length; ii++) {
      const inst = instances[ii];
      for (let bi = 0; bi < inst.bodies.length; bi++) {
        const b = inst.bodies[bi];
        const colHex = b.clampedThisTick
          ? COLOR_CLAMPED
          : b.submergedFraction > 0.05
            ? COLOR_SUBMERGED
            : inst.state === 'Sleeping'
              ? COLOR_SLEEPING
              : COLOR_ACTIVE;

        this.tmpQ.set(b.rot.x, b.rot.y, b.rot.z, b.rot.w);
        const r = b.collRadius;
        const hh = b.collHalfHeight;

        // Wireframe cross-axis + capsule/box rings (8 lightweight segments per body)
        for (const [ax, ay, az] of [
          [r, 0, 0],
          [0, hh + r, 0],
          [0, 0, r],
        ]) {
          this.tmpA.set(-ax, -ay, -az).applyQuaternion(this.tmpQ);
          this.tmpB.set(ax, ay, az).applyQuaternion(this.tmpQ);
          pSeg = pushSeg(
            pPos, pCol, pSeg, this.maxSegments,
            b.pos.x + this.tmpA.x, b.pos.y + this.tmpA.y, b.pos.z + this.tmpA.z,
            b.pos.x + this.tmpB.x, b.pos.y + this.tmpB.y, b.pos.z + this.tmpB.z,
            colHex,
          );
        }
        // Octagonal equatorial rings at -hh and +hh
        const yOffs = hh > 0.04 ? [-hh, hh] : [0];
        for (const yo of yOffs) {
          for (let k = 0; k < 6; k++) {
            const a0 = (k / 6) * Math.PI * 2;
            const a1 = ((k + 1) / 6) * Math.PI * 2;
            this.tmpA.set(Math.cos(a0) * r, yo, Math.sin(a0) * r).applyQuaternion(this.tmpQ);
            this.tmpB.set(Math.cos(a1) * r, yo, Math.sin(a1) * r).applyQuaternion(this.tmpQ);
            pSeg = pushSeg(
              pPos, pCol, pSeg, this.maxSegments,
              b.pos.x + this.tmpA.x, b.pos.y + this.tmpA.y, b.pos.z + this.tmpA.z,
              b.pos.x + this.tmpB.x, b.pos.y + this.tmpB.y, b.pos.z + this.tmpB.z,
              colHex,
            );
          }
        }
      }

      // Joint limit frames & cone edges
      for (let ji = 0; ji < inst.joints.length; ji++) {
        const j = inst.joints[ji];
        if (j.broken) continue;
        const pa = inst.bodies[j.parentIdx];
        this.tmpQ.set(pa.rot.x, pa.rot.y, pa.rot.z, pa.rot.w);
        this.tmpV.set(j.def.anchorParent[0], j.def.anchorParent[1], j.def.anchorParent[2]).applyQuaternion(this.tmpQ);
        const px = pa.pos.x + this.tmpV.x;
        const py = pa.pos.y + this.tmpV.y;
        const pz = pa.pos.z + this.tmpV.z;
        const coneLen = 0.14;
        const coneHex = j.limitActive ? COLOR_CLAMPED : COLOR_JOINT;
        const sY = j.def.type === 'ConeTwist' ? Math.sin(j.def.swingY ?? 0.6) * coneLen : 0;
        const sZ = j.def.type === 'ConeTwist' ? Math.sin(j.def.swingZ ?? 0.6) * coneLen : 0;
        if (j.def.type === 'ConeTwist') {
          for (const [dx, dy, dz] of [[0, coneLen, sZ], [0, coneLen, -sZ], [sY, coneLen, 0], [-sY, coneLen, 0]]) {
            this.tmpA.set(dx, dy, dz).applyQuaternion(this.tmpQ);
            vSeg = pushSeg(vPos, vCol, vSeg, this.maxVectorSegments, px, py, pz, px + this.tmpA.x, py + this.tmpA.y, pz + this.tmpA.z, coneHex);
          }
        } else {
          const ax = j.def.axis ?? [1, 0, 0];
          this.tmpA.set(ax[0] * coneLen, ax[1] * coneLen, ax[2] * coneLen).applyQuaternion(this.tmpQ);
          vSeg = pushSeg(vPos, vCol, vSeg, this.maxVectorSegments, px - this.tmpA.x, py - this.tmpA.y, pz - this.tmpA.z, px + this.tmpA.x, py + this.tmpA.y, pz + this.tmpA.z, coneHex);
        }
      }

      // Live contact normals & friction vectors
      for (let ci = 0; ci < inst.contacts.length; ci++) {
        const c = inst.contacts[ci];
        vSeg = pushSeg(
          vPos, vCol, vSeg, this.maxVectorSegments,
          c.point.x, c.point.y, c.point.z,
          c.point.x + c.normal.x * 0.28, c.point.y + c.normal.y * 0.28, c.point.z + c.normal.z * 0.28,
          COLOR_NORMAL,
        );
        const fLen = Math.hypot(c.frictionVec.x, c.frictionVec.y, c.frictionVec.z);
        if (fLen > 0.05) {
          const s = Math.min(0.4, fLen * 0.08) / fLen;
          vSeg = pushSeg(
            vPos, vCol, vSeg, this.maxVectorSegments,
            c.point.x, c.point.y, c.point.z,
            c.point.x + c.frictionVec.x * s, c.point.y + c.frictionVec.y * s, c.point.z + c.frictionVec.z * s,
            COLOR_FRICTION,
          );
        }
      }
    }

    (this.proxyLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.proxyLines.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.proxyLines.geometry.setDrawRange(0, pSeg * 2);

    (this.vectorLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.vectorLines.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.vectorLines.geometry.setDrawRange(0, vSeg * 2);
  }

  dispose(): void {
    this.proxyLines.geometry.dispose();
    (this.proxyLines.material as THREE.Material).dispose();
    this.vectorLines.geometry.dispose();
    (this.vectorLines.material as THREE.Material).dispose();
  }
}

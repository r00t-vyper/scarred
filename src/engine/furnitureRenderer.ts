/**
 * High-Detail Procedural PBR 3D Furniture & Searchable EFT Container Renderer
 *
 * Uses paired 32×32 Albedo+Bump procedural textures, crisp stenciled decals
 * (red medical cross, radiation trefoil, military supply stencil), calibrated
 * roughness/metalness contrast, radial ambient-occlusion contact shadows, and
 * rich multi-part silhouettes for every container & furniture piece.
 */

import * as THREE from 'three';
import { WorldContainer } from '../sim/prefabs';
import { applyWorldBoxUVs } from './propsRenderer';
import {
  disposePbrMaterial,
  makeContactShadowTexture,
  makePbrMaterial,
  makeStenciledCanvasMat,
} from './pbrMaterials';
import { disposeBatchedGroup, mergeStaticGroupByMaterial } from './meshBatcher';

export class FurnitureRenderer {
  readonly group = new THREE.Group();
  private readonly meshes = new Map<string, THREE.Group>();
  private readonly containerChunkKeys = new Map<string, string>();
  private readonly mats: Record<string, THREE.Material>;
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly boxGeoCache = new Map<string, THREE.BoxGeometry>();
  private readonly cylGeoCache = new Map<string, THREE.CylinderGeometry>();
  private readonly shadowGeo = new THREE.PlaneGeometry(1, 1);

  constructor() {
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.shadowTex = makeContactShadowTexture();
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const medCrossMat = makeStenciledCanvasMat(64, 64, (ctx, w, h) => {
      ctx.fillStyle = '#dcdad2';
      ctx.fillRect(0, 0, w, h);
      // Recessed door perimeter frame
      ctx.strokeStyle = '#9aa0a0';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      // Crisp crimson emergency cross
      ctx.fillStyle = '#9e211b';
      ctx.fillRect(25, 13, 14, 38);
      ctx.fillRect(13, 25, 38, 14);
      // Subtle highlight edge
      ctx.fillStyle = '#c43b33';
      ctx.fillRect(26, 14, 12, 3);
      ctx.fillRect(14, 26, 36, 3);
      // Small EMT corner stripe
      ctx.fillStyle = '#2d4557';
      ctx.fillRect(6, 54, 52, 4);
    }, { roughness: 0.42, metalness: 0.16 });

    const radBandMat = makeStenciledCanvasMat(128, 64, (ctx, w, h) => {
      // Weathered hazard yellow band with black stripes & radiation trefoils
      ctx.fillStyle = '#bfa02c';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#222424';
      ctx.fillRect(0, 0, w, 9);
      ctx.fillRect(0, h - 9, w, 9);
      // Diagonal hazard chevron trim
      for (let x = -16; x < w + 16; x += 16) {
        ctx.fillStyle = '#262826';
        ctx.fillRect(x, 0, 8, 9);
        ctx.fillRect(x + 4, h - 9, 8, 9);
      }
      // Subtle vertical rust grime streaks
      ctx.fillStyle = 'rgba(84, 46, 22, 0.35)';
      ctx.fillRect(12, 0, 5, h);
      ctx.fillRect(78, 9, 7, h - 18);
      ctx.fillRect(114, 0, 4, h);
      // Crisp trefoil emblem repeated twice around drum circumference
      for (const cx of [34, 96]) {
        const cy = 32;
        ctx.fillStyle = '#1b1d1c';
        ctx.beginPath();
        ctx.arc(cx, cy, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d4b233';
        ctx.beginPath();
        ctx.arc(cx, cy, 13.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1b1d1c';
        for (let a = 0; a < 3; a++) {
          const ang = a * ((Math.PI * 2) / 3) - Math.PI / 6;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, 11.5, ang - 0.52, ang + 0.52);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = '#d4b233';
        ctx.beginPath();
        ctx.arc(cx, cy, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1b1d1c';
        ctx.beginPath();
        ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }, { roughness: 0.48, metalness: 0.42, repeat: true, nearest: false });

    const vaultFrontMat = makeStenciledCanvasMat(64, 128, (ctx, w, h) => {
      ctx.fillStyle = '#566068';
      ctx.fillRect(0, 0, w, h);
      // Heavy riveted frame border
      ctx.fillStyle = '#363e45';
      ctx.fillRect(0, 0, w, 6);
      ctx.fillRect(0, h - 6, w, 6);
      ctx.fillRect(0, 0, 5, h);
      ctx.fillRect(w - 5, 0, 5, h);
      // Hazard stripe header
      ctx.fillStyle = '#c2922c';
      ctx.fillRect(8, 10, w - 16, 10);
      ctx.fillStyle = '#1e2124';
      for (let x = 8; x < w - 10; x += 12) {
        ctx.fillRect(x, 10, 6, 10);
      }
      // Upper louver ventilation slits
      for (let y = 26; y <= 46; y += 5) {
        ctx.fillStyle = '#252b30';
        ctx.fillRect(12, y, w - 24, 3);
        ctx.fillStyle = '#6c7782';
        ctx.fillRect(12, y + 3, w - 24, 1);
      }
      // Lower louver slits
      for (let y = 96; y <= 112; y += 5) {
        ctx.fillStyle = '#252b30';
        ctx.fillRect(12, y, w - 24, 3);
        ctx.fillStyle = '#6c7782';
        ctx.fillRect(12, y + 3, w - 24, 1);
      }
      // Subtle rivets
      ctx.fillStyle = '#8b959e';
      for (const rx of [9, w - 11]) {
        for (const ry of [22, 62, 92, 118]) {
          ctx.fillRect(rx, ry, 2, 2);
        }
      }
      // Stencil plate
      ctx.fillStyle = '#d4cab5';
      ctx.fillRect(16, 56, 32, 8);
      ctx.fillStyle = '#23282d';
      ctx.fillRect(19, 59, 6, 2);
      ctx.fillRect(28, 59, 10, 2);
      ctx.fillRect(41, 59, 4, 2);
    }, { roughness: 0.44, metalness: 0.62 });

    const crateStencilMat = makeStenciledCanvasMat(64, 64, (ctx, w, h) => {
      ctx.fillStyle = '#7e5c3b';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = y % 32 === 0 ? '#785738' : '#85623f';
        ctx.fillRect(0, y, w, 15);
        ctx.fillStyle = '#47311e';
        ctx.fillRect(0, y + 15, w, 1);
      }
      // Stenciled "SUPPLIES" / arrow marks
      ctx.fillStyle = 'rgba(28, 22, 16, 0.78)';
      ctx.fillRect(14, 24, 36, 4);
      ctx.fillRect(18, 32, 28, 3);
      ctx.fillRect(46, 12, 4, 8);
      ctx.fillRect(42, 14, 12, 2);
    }, { roughness: 0.86, metalness: 0.04 });

    const milCrateMat = makeStenciledCanvasMat(64, 64, (ctx, w, h) => {
      ctx.fillStyle = '#44543a';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#2b3624';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.fillStyle = '#d4b24c';
      ctx.fillRect(10, 14, 24, 4);
      ctx.fillStyle = '#e6dec8';
      ctx.fillRect(10, 22, 34, 2);
      ctx.fillRect(10, 27, 20, 2);
      // Orange drop stripe
      ctx.fillStyle = '#c95a28';
      ctx.fillRect(0, 44, w, 8);
    }, { roughness: 0.62, metalness: 0.24 });

    this.mats = {
      wood: makePbrMaterial({ baseHex: 0x7e5b3c, accentHex: 0x4b331e, pattern: 'wood_plank', roughness: 0.84, metalness: 0.04, bumpScale: 0.022 }),
      darkWood: makePbrMaterial({ baseHex: 0x523823, accentHex: 0x2c1d11, pattern: 'wood_grain', roughness: 0.82, metalness: 0.05, bumpScale: 0.02 }),
      pine: makePbrMaterial({ baseHex: 0x9b724a, accentHex: 0x624429, pattern: 'wood_plank', roughness: 0.86, metalness: 0.03, bumpScale: 0.02 }),
      olive: makePbrMaterial({ baseHex: 0x4b583b, accentHex: 0x2c3422, pattern: 'painted_metal', roughness: 0.62, metalness: 0.22, bumpScale: 0.018 }),
      luggage: makePbrMaterial({ baseHex: 0x3b4956, accentHex: 0x222b33, pattern: 'canvas_weave', roughness: 0.78, metalness: 0.06, bumpScale: 0.02 }),
      leather: makePbrMaterial({ baseHex: 0x5c3621, accentHex: 0x361d10, pattern: 'leather', roughness: 0.54, metalness: 0.08, bumpScale: 0.018 }),
      med: makePbrMaterial({ baseHex: 0xd8d7cf, accentHex: 0x9aa0a2, pattern: 'painted_metal', roughness: 0.44, metalness: 0.16, bumpScale: 0.014 }),
      medCross: medCrossMat,
      medRed: makePbrMaterial({ baseHex: 0x9e211b, accentHex: 0x5e120f, pattern: 'painted_metal', roughness: 0.45, metalness: 0.12, bumpScale: 0.012 }),
      steel: makePbrMaterial({ baseHex: 0x626c75, accentHex: 0x333a40, pattern: 'riveted_steel', roughness: 0.36, metalness: 0.74, bumpScale: 0.022 }),
      darkSteel: makePbrMaterial({ baseHex: 0x30363c, accentHex: 0x1a1d21, pattern: 'brushed_steel', roughness: 0.46, metalness: 0.78, bumpScale: 0.016 }),
      brass: makePbrMaterial({ baseHex: 0xc49c46, accentHex: 0x76591e, pattern: 'brushed_steel', roughness: 0.32, metalness: 0.86, bumpScale: 0.012 }),
      feltRed: makePbrMaterial({ baseHex: 0x61211d, accentHex: 0x38100d, pattern: 'canvas_weave', roughness: 0.94, metalness: 0.02, bumpScale: 0.012 }),
      radBody: makePbrMaterial({ baseHex: 0xb69628, accentHex: 0x5e3e1c, pattern: 'rust_drum', roughness: 0.52, metalness: 0.38, bumpScale: 0.028 }),
      radBand: radBandMat,
      vaultFront: vaultFrontMat,
      crateStencil: crateStencilMat,
      milCrate: milCrateMat,
      hazardYellow: makePbrMaterial({ baseHex: 0xc79d2d, accentHex: 0x302914, pattern: 'painted_metal', roughness: 0.48, metalness: 0.25, bumpScale: 0.014 }),
      orangeStrap: makePbrMaterial({ baseHex: 0xcf5a26, accentHex: 0x702d12, pattern: 'canvas_weave', roughness: 0.76, metalness: 0.04, bumpScale: 0.016 }),
      cloth: makePbrMaterial({ baseHex: 0x787262, accentHex: 0x524e42, pattern: 'quilt_fabric', roughness: 0.94, metalness: 0.02, bumpScale: 0.02 }),
      pillow: makePbrMaterial({ baseHex: 0xd9d2c4, accentHex: 0xaba393, pattern: 'canvas_weave', roughness: 0.92, metalness: 0.01, bumpScale: 0.012 }),
      bedrollPad: makePbrMaterial({ baseHex: 0x4d5d42, accentHex: 0x303b28, pattern: 'quilt_fabric', roughness: 0.9, metalness: 0.02, bumpScale: 0.022 }),
      bedrollBlanket: makePbrMaterial({ baseHex: 0x8f6b46, accentHex: 0x594129, pattern: 'quilt_fabric', roughness: 0.94, metalness: 0.02, bumpScale: 0.022 }),
      sofaFabric: makePbrMaterial({ baseHex: 0x5c4f41, accentHex: 0x3c3228, pattern: 'canvas_weave', roughness: 0.95, metalness: 0.02, bumpScale: 0.024 }),
      canBlue: makePbrMaterial({ baseHex: 0x3b6884, accentHex: 0x223d4e, pattern: 'painted_metal', roughness: 0.36, metalness: 0.56, bumpScale: 0.01 }),
      canAmber: makePbrMaterial({ baseHex: 0xa66a2e, accentHex: 0x5c3614, pattern: 'painted_metal', roughness: 0.32, metalness: 0.25, bumpScale: 0.01 }),
      glass: new THREE.MeshStandardMaterial({
        color: 0x9ec0cb,
        transparent: true,
        opacity: 0.32,
        roughness: 0.1,
        metalness: 0.28,
        depthWrite: false,
      }),
      beaconGlow: new THREE.MeshStandardMaterial({
        color: 0xff9238,
        emissive: new THREE.Color(0xff5218),
        emissiveIntensity: 1.6,
        roughness: 0.22,
        metalness: 0.1,
      }),
    };
  }

  private getBoxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`;
    let geo = this.boxGeoCache.get(key);
    if (!geo) {
      geo = applyWorldBoxUVs(new THREE.BoxGeometry(w, h, d), w, h, d);
      this.boxGeoCache.set(key, geo);
    }
    return geo;
  }

  private getCylGeo(rt: number, rb: number, h: number, segs: number, openEnded = false): THREE.CylinderGeometry {
    const key = `${rt.toFixed(3)},${rb.toFixed(3)},${h.toFixed(3)},${segs},${openEnded ? 1 : 0}`;
    let geo = this.cylGeoCache.get(key);
    if (!geo) {
      geo = new THREE.CylinderGeometry(rt, rb, h, segs, 1, openEnded);
      this.cylGeoCache.set(key, geo);
    }
    return geo;
  }

  private buildMesh(c: WorldContainer): THREE.Group {
    const root = new THREE.Group();
    const box = (
      w: number,
      h: number,
      d: number,
      y: number,
      mat: THREE.Material,
      x = 0,
      z = 0,
      rx = 0,
      ry = 0,
      rz = 0,
    ) => {
      const m = new THREE.Mesh(this.getBoxGeo(w, h, d), mat);
      m.position.set(x, y, z);
      if (rx || ry || rz) m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      root.add(m);
      return m;
    };
    const cyl = (
      rt: number,
      rb: number,
      h: number,
      segs: number,
      y: number,
      mat: THREE.Material,
      x = 0,
      z = 0,
      rx = 0,
      rz = 0,
      openEnded = false,
    ) => {
      const m = new THREE.Mesh(this.getCylGeo(rt, rb, h, segs, openEnded), mat);
      m.position.set(x, y, z);
      if (rx || rz) m.rotation.set(rx, 0, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      root.add(m);
      return m;
    };
    const addShadow = (sx: number, sz: number) => {
      const sh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      sh.scale.set(sx, 1, sz);
      sh.position.y = 0.012;
      sh.receiveShadow = false;
      sh.castShadow = false;
      root.add(sh);
    };

    if (c.kind === 'luggage') {
      addShadow(0.95, 0.72);
      const variant = (c.meta || 'navy').toLowerCase();
      const palette: Record<string, { main: number; accent: number; strap: number }> = {
        burgundy: { main: 0x6c272c, accent: 0x421519, strap: 0x4a2b19 },
        navy: { main: 0x2e4159, accent: 0x1b2736, strap: 0x5c3820 },
        tan: { main: 0x9b7a52, accent: 0x695033, strap: 0x472c18 },
        charcoal: { main: 0x3a3e44, accent: 0x202327, strap: 0x2c241f },
        teal: { main: 0x32696c, accent: 0x1e4345, strap: 0x5c3a22 },
        olive: { main: 0x4c5838, accent: 0x2f3721, strap: 0x3e2a18 },
      };
      const p = palette[variant] ?? palette.navy;
      const bodyKey = `lug_body_${variant}`;
      const strapKey = `lug_strap_${variant}`;
      if (!this.mats[bodyKey]) {
        this.mats[bodyKey] = makePbrMaterial({ baseHex: p.main, accentHex: p.accent, pattern: 'canvas_weave', roughness: 0.68, metalness: 0.1, bumpScale: 0.02 });
      }
      if (!this.mats[strapKey]) {
        this.mats[strapKey] = makePbrMaterial({ baseHex: p.strap, accentHex: 0x1f120b, pattern: 'leather', roughness: 0.56, metalness: 0.06, bumpScale: 0.016 });
      }
      const bodyMat = this.mats[bodyKey];
      const strapMat = this.mats[strapKey];
      // Main ribbed suitcase body + zipper seam
      box(0.68, 0.28, 0.44, 0.145, bodyMat);
      box(0.695, 0.024, 0.455, 0.185, this.mats.darkSteel);
      for (const rz of [-0.14, -0.05, 0.05, 0.14]) {
        box(0.66, 0.012, 0.028, 0.286, bodyMat, 0, rz);
      }
      // Twin stitched leather cinch straps & brass buckles
      for (const sx of [-0.21, 0.21]) {
        box(0.052, 0.305, 0.462, 0.15, strapMat, sx, 0);
        box(0.066, 0.044, 0.032, 0.16, this.mats.brass, sx, 0.232);
      }
      // Riveted brass corner bumpers
      for (const cx of [-0.33, 0.33]) {
        for (const cz of [-0.21, 0.21]) {
          box(0.052, 0.052, 0.052, 0.275, this.mats.brass, cx, cz);
          box(0.052, 0.052, 0.052, 0.03, this.mats.brass, cx, cz);
        }
      }
      // Telescopic pull bar & arched carry handle
      if (variant === 'navy' || variant === 'charcoal') {
        box(0.024, 0.024, 0.14, 0.17, this.mats.steel, -0.07, -0.26);
        box(0.024, 0.024, 0.14, 0.17, this.mats.steel, 0.07, -0.26);
        box(0.18, 0.032, 0.035, 0.17, this.mats.darkSteel, 0, -0.33);
      }
      box(0.028, 0.048, 0.028, 0.302, this.mats.darkSteel, -0.09, 0);
      box(0.028, 0.048, 0.028, 0.302, this.mats.darkSteel, 0.09, 0);
      box(0.20, 0.030, 0.042, 0.332, strapMat, 0, 0);
      // Airline transit tag sticker
      box(0.13, 0.008, 0.075, 0.292, this.mats.hazardYellow, 0.06, 0.13, 0, 0.18, 0).castShadow = false;
    } else if (c.kind === 'duffle_bag') {
      addShadow(0.92, 0.56);
      const variant = (c.meta || 'od_green').toLowerCase();
      const dColors: Record<string, { base: number; acc: number; web: number }> = {
        od_green: { base: 0x4b5739, acc: 0x2f3723, web: 0x2c2e25 },
        woodland_camo: { base: 0x465236, acc: 0x625034, web: 0x282722 },
        black_tac: { base: 0x2b2f35, acc: 0x181b1f, web: 0x44484f },
        crimson_gym: { base: 0x7c262b, acc: 0x4d1519, web: 0x242428 },
        desert_tan: { base: 0x9b8662, acc: 0x6f5d42, web: 0x423828 },
      };
      const dc = dColors[variant] ?? dColors.od_green;
      const dKey = `duf_${variant}`;
      const wKey = `duf_w_${variant}`;
      if (!this.mats[dKey]) {
        this.mats[dKey] = makePbrMaterial({ baseHex: dc.base, accentHex: dc.acc, pattern: 'canvas_weave', roughness: 0.84, metalness: 0.04, bumpScale: 0.024 });
      }
      if (!this.mats[wKey]) {
        this.mats[wKey] = makePbrMaterial({ baseHex: dc.web, accentHex: 0x171717, pattern: 'canvas_weave', roughness: 0.9, metalness: 0.02, bumpScale: 0.015 });
      }
      const dMat = this.mats[dKey];
      const wMat = this.mats[wKey];
      // Rounded cylindrical barrel duffle + stitched end caps + top zip flap
      cyl(0.15, 0.15, 0.66, 10, 0.15, dMat, 0, 0, 0, Math.PI / 2);
      cyl(0.156, 0.156, 0.05, 10, 0.15, wMat, -0.32, 0, 0, Math.PI / 2);
      cyl(0.156, 0.156, 0.05, 10, 0.15, wMat, 0.32, 0, 0, Math.PI / 2);
      // Webbing straps wrapping barrel
      box(0.048, 0.31, 0.315, 0.15, wMat, -0.16, 0);
      box(0.048, 0.31, 0.315, 0.15, wMat, 0.16, 0);
      // Side zippered organizer pouch + brass zipper pull
      box(0.32, 0.14, 0.06, 0.13, dMat, 0, 0.15);
      box(0.28, 0.018, 0.016, 0.18, this.mats.brass, 0, 0.182);
      // Carry handles & shoulder D-rings
      box(0.28, 0.028, 0.036, 0.315, wMat, 0, 0);
      box(0.032, 0.032, 0.032, 0.25, this.mats.brass, -0.34, 0);
      box(0.032, 0.032, 0.032, 0.25, this.mats.brass, 0.34, 0);
    } else if (c.kind === 'backpack_loot') {
      addShadow(0.62, 0.48);
      const variant = (c.meta || 'coyote_tac').toLowerCase();
      const bColors: Record<string, { base: number; acc: number; trim: number }> = {
        woodland_camo: { base: 0x455336, acc: 0x624d32, trim: 0x262922 },
        flannel_red: { base: 0x7f2f2b, acc: 0x422020, trim: 0x5c3a22 },
        coyote_tac: { base: 0x8f744c, acc: 0x5e4a2d, trim: 0x352e22 },
        navy_hike: { base: 0x314a6b, acc: 0x1d2d44, trim: 0xc2923c },
        orange_rescue: { base: 0xb85527, acc: 0x753214, trim: 0xd8c89c },
      };
      const bc = bColors[variant] ?? bColors.coyote_tac;
      const bKey = `bpk_${variant}`;
      const tKey = `bpk_t_${variant}`;
      if (!this.mats[bKey]) {
        this.mats[bKey] = makePbrMaterial({ baseHex: bc.base, accentHex: bc.acc, pattern: 'canvas_weave', roughness: 0.85, metalness: 0.04, bumpScale: 0.022 });
      }
      if (!this.mats[tKey]) {
        this.mats[tKey] = makePbrMaterial({ baseHex: bc.trim, accentHex: 0x1c1c1c, pattern: 'leather', roughness: 0.65, metalness: 0.05, bumpScale: 0.014 });
      }
      const bMat = this.mats[bKey];
      const tMat = this.mats[tKey];
      // Slumped upright pack body, top flap hood, front pouch & bedroll strapped underneath
      box(0.42, 0.44, 0.24, 0.23, bMat, 0, 0, -0.14);
      box(0.43, 0.14, 0.26, 0.43, bMat, 0, 0.02, -0.08);
      box(0.32, 0.20, 0.08, 0.18, bMat, 0, 0.14, -0.14);
      for (const sx of [-0.11, 0.11]) {
        box(0.042, 0.34, 0.028, 0.26, tMat, sx, 0.13, -0.14);
        box(0.052, 0.042, 0.028, 0.12, this.mats.brass, sx, 0.175);
      }
      // Rolled blanket/pad tied to bottom of pack
      cyl(0.068, 0.068, 0.46, 8, 0.068, this.mats.bedrollPad, 0, -0.12, 0, Math.PI / 2);
      // Shoulder straps resting behind
      box(0.06, 0.36, 0.035, 0.22, tMat, -0.12, -0.13, -0.16);
      box(0.06, 0.36, 0.035, 0.22, tMat, 0.12, -0.13, -0.16);
    } else if (c.kind === 'bird_nest') {
      addShadow(0.42, 0.42);
      const twigMat = this.mats.darkWood;
      const strawMat = this.mats.bedrollBlanket;
      // Woven twig ring bowl built from stepped voxel segments (zero stretched UVs)
      cyl(0.17, 0.13, 0.05, 8, 0.025, twigMat);
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        box(0.14, 0.055, 0.052, 0.068, k % 2 === 0 ? twigMat : strawMat, Math.cos(ang) * 0.12, Math.sin(ang) * 0.12, 0, -ang);
      }
      // 3 speckled robin-blue / cream eggs nestled inside
      const eggGeo = this.getCylGeo(0.028, 0.034, 0.064, 7, false);
      const eggMat = this.mats.pillow;
      const eOffs: Array<[number, number, number]> = [
        [-0.045, 0.03, 0.35],
        [0.048, 0.022, -0.4],
        [0.0, -0.048, 0.2],
      ];
      for (const [ex, ez, er] of eOffs) {
        const egg = new THREE.Mesh(eggGeo, eggMat);
        egg.position.set(ex, 0.062, ez);
        egg.rotation.z = er;
        egg.rotation.x = 0.25;
        root.add(egg);
      }
    } else if (c.kind === 'ambulance_med') {
      addShadow(1.06, 0.74);
      // Heavy enameled base plinth & corner leveling feet
      box(0.80, 0.07, 0.48, 0.035, this.mats.darkSteel);
      // Separate rear/left/right/top/bottom carcass walls so upper display niche is truly recessed (ZERO z-fighting!)
      box(0.82, 0.90, 0.05, 0.52, this.mats.med, 0, -0.21); // back wall
      box(0.05, 0.90, 0.46, 0.52, this.mats.med, -0.385, 0.0); // left wall
      box(0.05, 0.90, 0.46, 0.52, this.mats.med, 0.385, 0.0); // right wall
      box(0.76, 0.44, 0.42, 0.29, this.mats.med, 0, 0.01); // lower solid storage compartment
      box(0.76, 0.035, 0.44, 0.535, this.mats.darkSteel, 0, 0.0); // recessed middle shelf deck
      box(0.86, 0.055, 0.51, 0.995, this.mats.darkSteel, 0, 0.0); // overhanging steel cap top
      // Lower hinged double doors with strict forward Z clearance (+0.232 vs carcass front +0.220)
      box(0.35, 0.39, 0.022, 0.29, this.mats.pillow, -0.185, 0.232);
      box(0.35, 0.39, 0.022, 0.29, this.mats.pillow, 0.185, 0.232);
      // Center seam bar & brass pulls strictly proud of door face (+0.252)
      box(0.016, 0.40, 0.012, 0.29, this.mats.darkSteel, 0, 0.246);
      box(0.022, 0.11, 0.026, 0.31, this.mats.brass, -0.055, 0.254);
      box(0.022, 0.11, 0.026, 0.31, this.mats.brass, 0.055, 0.254);
      // Crisp raised medical cross badge on left lower door (strictly proud at +0.248 — ZERO overlap!)
      box(0.11, 0.036, 0.012, 0.29, this.mats.medRed, -0.20, 0.249).castShadow = false;
      box(0.036, 0.11, 0.012, 0.29, this.mats.medRed, -0.20, 0.249).castShadow = false;
      // Upper recessed medical supply shelf contents (amber tincture, saline, gauze roll, red antiseptic)
      cyl(0.038, 0.038, 0.16, 8, 0.635, this.mats.canAmber, -0.23, 0.0);
      cyl(0.022, 0.022, 0.04, 8, 0.73, this.mats.darkSteel, -0.23, 0.0);
      cyl(0.036, 0.036, 0.18, 8, 0.645, this.mats.canBlue, -0.09, -0.02);
      cyl(0.042, 0.042, 0.14, 8, 0.625, this.mats.medRed, 0.06, 0.03);
      box(0.15, 0.09, 0.14, 0.60, this.mats.pillow, 0.23, -0.01);
      box(0.09, 0.025, 0.025, 0.65, this.mats.medRed, 0.23, 0.062).castShadow = false;
      // Framed glass display door (glass strictly forward of contents at +0.215, frame bars at +0.228)
      const gPane = box(0.70, 0.36, 0.012, 0.75, this.mats.glass, 0, 0.212);
      gPane.castShadow = false;
      box(0.74, 0.026, 0.024, 0.935, this.mats.darkSteel, 0, 0.224);
      box(0.74, 0.026, 0.024, 0.565, this.mats.darkSteel, 0, 0.224);
      box(0.026, 0.39, 0.024, 0.75, this.mats.darkSteel, -0.357, 0.224);
      box(0.026, 0.39, 0.024, 0.75, this.mats.darkSteel, 0.357, 0.224);
      box(0.02, 0.07, 0.02, 0.85, this.mats.steel, -0.375, 0.238);
      box(0.02, 0.07, 0.02, 0.64, this.mats.steel, -0.375, 0.238);
      box(0.02, 0.07, 0.02, 0.40, this.mats.steel, -0.375, 0.244);
      box(0.02, 0.07, 0.02, 0.18, this.mats.steel, -0.375, 0.244);
      // Side painted medical stripe on cabinet flanks
      box(0.012, 0.12, 0.38, 0.29, this.mats.medRed, -0.416, 0.0).castShadow = false;
      box(0.012, 0.12, 0.38, 0.29, this.mats.medRed, 0.416, 0.0).castShadow = false;
    } else if (c.kind === 'grocery_shelf') {
      addShadow(1.62, 0.74);
      // 4 upright corner angle-iron posts + 3 plank shelves
      for (const px of [-0.66, 0.66]) {
        for (const pz of [-0.21, 0.21]) {
          box(0.06, 1.50, 0.06, 0.75, this.mats.darkSteel, px, pz);
        }
      }
      box(1.38, 1.48, 0.03, 0.74, this.mats.darkWood, 0, -0.22);
      for (const sy of [0.18, 0.62, 1.06, 1.48]) {
        box(1.36, 0.045, 0.46, sy, this.mats.wood, 0, 0);
      }
      // Shelf 1: olive supply cartons & tin cans
      box(0.32, 0.22, 0.24, 0.31, this.mats.olive, -0.42, 0.02);
      box(0.26, 0.20, 0.22, 0.30, this.mats.crateStencil, -0.06, 0.0);
      cyl(0.065, 0.065, 0.18, 8, 0.29, this.mats.canBlue, 0.24, 0.04);
      cyl(0.065, 0.065, 0.18, 8, 0.29, this.mats.canBlue, 0.40, -0.04);
      cyl(0.065, 0.065, 0.15, 8, 0.275, this.mats.medRed, 0.52, 0.05);
      // Shelf 2: amber jars, water jugs & cereal/ration boxes
      box(0.22, 0.28, 0.16, 0.78, this.mats.hazardYellow, -0.48, 0.02);
      box(0.20, 0.25, 0.16, 0.765, this.mats.medRed, -0.24, -0.01);
      cyl(0.055, 0.055, 0.19, 8, 0.735, this.mats.canAmber, 0.02, 0.02);
      cyl(0.055, 0.055, 0.16, 8, 0.72, this.mats.canAmber, 0.16, -0.04);
      cyl(0.075, 0.08, 0.26, 8, 0.77, this.mats.glass, 0.38, 0.02);
      box(0.06, 0.05, 0.06, 0.915, this.mats.canBlue, 0.38, 0.02);
      // Shelf 3: stacked tins & folded cloth pack
      cyl(0.07, 0.07, 0.16, 8, 1.16, this.mats.steel, -0.46, 0.0);
      cyl(0.07, 0.07, 0.16, 8, 1.16, this.mats.steel, -0.30, 0.04);
      cyl(0.065, 0.065, 0.14, 8, 1.31, this.mats.medRed, -0.38, 0.02);
      box(0.36, 0.14, 0.24, 1.15, this.mats.cloth, 0.05, 0.02);
      box(0.26, 0.24, 0.22, 1.20, this.mats.olive, 0.44, 0.0);
    } else if (c.kind === 'gun_case') {
      addShadow(1.52, 0.80);
      // Dark walnut base cabinet + brass trim molding + lower cabinet doors
      box(1.28, 0.06, 0.56, 0.03, this.mats.darkWood);
      box(1.24, 0.56, 0.52, 0.34, this.mats.darkWood);
      box(1.30, 0.05, 0.58, 0.64, this.mats.wood);
      // Brass door pulls on cabinet
      box(0.54, 0.42, 0.025, 0.34, this.mats.wood, -0.30, 0.268);
      box(0.54, 0.42, 0.025, 0.34, this.mats.wood, 0.30, 0.268);
      box(0.04, 0.09, 0.028, 0.36, this.mats.brass, -0.07, 0.285);
      box(0.04, 0.09, 0.028, 0.36, this.mats.brass, 0.07, 0.285);
      // Crimson felt rack bed inside glass display case
      box(1.18, 0.03, 0.46, 0.68, this.mats.feltRed);
      // Displayed rack firearms (walnut stocks + blued barrels + brass optics)
      for (const rz of [-0.10, 0.05]) {
        box(0.36, 0.055, 0.048, 0.74, this.mats.wood, -0.28, rz, 0, 0, 0.08);
        cyl(0.016, 0.018, 0.66, 8, 0.77, this.mats.darkSteel, 0.22, rz, 0, Math.PI / 2);
        cyl(0.022, 0.022, 0.16, 8, 0.815, this.mats.darkSteel, 0.02, rz, 0, Math.PI / 2);
      }
      // Small brass ammo box beside rifles
      box(0.16, 0.10, 0.12, 0.74, this.mats.brass, -0.38, 0.15);
      // Corner oak mullions framing the glass vitrine hood
      for (const mx of [-0.60, 0.60]) {
        for (const mz of [-0.24, 0.24]) {
          box(0.045, 0.38, 0.045, 0.85, this.mats.darkWood, mx, mz);
        }
      }
      box(1.26, 0.04, 0.54, 1.05, this.mats.darkWood);
      box(1.18, 0.36, 0.46, 0.855, this.mats.glass).castShadow = false;
    } else if (c.kind === 'dresser') {
      addShadow(1.22, 0.78);
      // Carved oak cabinet carcass + raised molding top + base feet
      for (const fx of [-0.42, 0.42]) {
        for (const fz of [-0.21, 0.21]) {
          box(0.08, 0.08, 0.08, 0.04, this.mats.darkWood, fx, fz);
        }
      }
      box(0.96, 0.76, 0.50, 0.46, this.mats.wood);
      box(1.04, 0.06, 0.56, 0.86, this.mats.darkWood);
      // 3 individually recessed drawers aligned cleanly with brass knobs
      const drawerZ = [0.258, 0.258, 0.258];
      const drawerY = [0.22, 0.47, 0.71];
      for (let i = 0; i < 3; i++) {
        box(0.84, 0.19, 0.045, drawerY[i], this.mats.pine, 0, drawerZ[i]);
        box(0.86, 0.025, 0.05, drawerY[i] + 0.095, this.mats.darkWood, 0, drawerZ[i]);
        cyl(0.022, 0.018, 0.032, 8, drawerY[i], this.mats.brass, -0.24, drawerZ[i] + 0.036, Math.PI / 2);
        cyl(0.022, 0.018, 0.032, 8, drawerY[i], this.mats.brass, 0.24, drawerZ[i] + 0.036, Math.PI / 2);
      }
      // Small frontier bedside tin & brass candlestick accent on top
      cyl(0.055, 0.065, 0.04, 10, 0.91, this.mats.brass, 0.32, -0.06);
      cyl(0.02, 0.02, 0.12, 8, 0.99, this.mats.pillow, 0.32, -0.06);
    } else if (c.kind === 'footlocker') {
      addShadow(1.22, 0.74);
      // Olive drab riveted military chest with black angle-iron edge frames
      box(0.94, 0.38, 0.50, 0.20, this.mats.milCrate);
      box(0.96, 0.09, 0.52, 0.435, this.mats.olive);
      // Angle-iron vertical corner braces & rim band
      for (const cx of [-0.465, 0.465]) {
        for (const cz of [-0.245, 0.245]) {
          box(0.045, 0.48, 0.045, 0.24, this.mats.darkSteel, cx, cz);
        }
        // Side carry drop handles
        box(0.035, 0.04, 0.20, 0.28, this.mats.darkSteel, cx + (cx < 0 ? -0.025 : 0.025), 0);
      }
      box(0.975, 0.035, 0.535, 0.39, this.mats.darkSteel);
      // Front padlock hasp + twin latch clasps
      box(0.06, 0.11, 0.036, 0.38, this.mats.brass, 0, 0.27);
      box(0.04, 0.065, 0.025, 0.32, this.mats.darkSteel, 0, 0.278);
      box(0.045, 0.08, 0.03, 0.38, this.mats.darkSteel, -0.32, 0.268);
      box(0.045, 0.08, 0.03, 0.38, this.mats.darkSteel, 0.32, 0.268);
    } else if (c.kind === 'vault_locker') {
      addShadow(1.12, 0.85);
      // Heavy riveted steel Continuity locker
      box(0.86, 1.72, 0.58, 0.86, this.mats.steel);
      box(0.90, 0.07, 0.62, 1.74, this.mats.darkSteel);
      box(0.90, 0.06, 0.62, 0.03, this.mats.darkSteel);
      // Front stenciled louvered blast door panel
      const door = box(0.76, 1.56, 0.03, 0.88, this.mats.vaultFront, 0, 0.295);
      door.castShadow = false;
      // Brass combination dial wheel + heavy steel L-latch handle
      cyl(0.068, 0.068, 0.036, 12, 0.96, this.mats.brass, 0.16, 0.325, Math.PI / 2);
      cyl(0.032, 0.032, 0.055, 10, 0.96, this.mats.darkSteel, 0.16, 0.335, Math.PI / 2);
      box(0.036, 0.20, 0.045, 0.96, this.mats.darkSteel, 0.29, 0.33);
      box(0.09, 0.034, 0.034, 0.88, this.mats.hazardYellow, 0.27, 0.335);
    } else if (c.kind === 'rad_barrel') {
      addShadow(0.88, 0.88);
      // Authentic 12-sided ribbed yellow steel radioactive waste drum!
      cyl(0.285, 0.285, 0.86, 12, 0.43, this.mats.radBody);
      // Mid trefoil hazard decal wrap sleeve
      cyl(0.29, 0.29, 0.34, 12, 0.44, this.mats.radBand, 0, 0, 0, 0, true);
      // 3 raised steel rolling hoops / chimes
      cyl(0.302, 0.302, 0.042, 12, 0.04, this.mats.darkSteel);
      cyl(0.304, 0.304, 0.038, 12, 0.31, this.mats.darkSteel);
      cyl(0.304, 0.304, 0.038, 12, 0.59, this.mats.darkSteel);
      cyl(0.304, 0.304, 0.052, 12, 0.855, this.mats.darkSteel);
      // Top lid bung plugs (large 2" steel bung + brass vent cap)
      cyl(0.045, 0.045, 0.036, 8, 0.885, this.mats.steel, -0.12, 0.08);
      cyl(0.028, 0.028, 0.032, 8, 0.882, this.mats.brass, 0.13, -0.07);
    } else if (c.kind === 'airdrop_pallet') {
      addShadow(1.65, 1.65);
      // Persistent looted military drop pallet & opened crate (replaces vault_locker morph!)
      for (const sz of [-0.46, 0, 0.46]) {
        box(1.36, 0.08, 0.16, 0.04, this.mats.pine, 0, sz);
      }
      box(1.38, 0.05, 1.24, 0.105, this.mats.wood);
      box(1.16, 0.64, 1.06, 0.45, this.mats.milCrate);
      // Corner iron frames & open tilted lid
      for (const cx of [-0.56, 0.56]) {
        for (const cz of [-0.51, 0.51]) {
          box(0.07, 0.68, 0.07, 0.45, this.mats.darkSteel, cx, cz);
        }
      }
      box(1.22, 0.08, 1.12, 0.86, this.mats.olive, 0, -0.34, -0.58);
      box(0.14, 0.04, 1.12, 0.48, this.mats.orangeStrap, -0.32, 0);
      box(0.14, 0.04, 1.12, 0.48, this.mats.orangeStrap, 0.32, 0);
      // Spent red flare tube lying on skid edge
      cyl(0.032, 0.032, 0.24, 8, 0.165, this.mats.medRed, 0.58, 0.42, 0, Math.PI * 0.48);
    } else if (c.kind === 'distress_cache') {
      addShadow(1.28, 1.05);
      // Grounded emergency trail cache under folded tarp + pelican case + beacon mast
      box(1.06, 0.04, 0.86, 0.02, this.mats.olive);
      box(0.76, 0.30, 0.50, 0.18, this.mats.hazardYellow, -0.06, 0.04);
      box(0.79, 0.05, 0.53, 0.33, this.mats.darkSteel, -0.06, 0.04);
      box(0.12, 0.09, 0.04, 0.22, this.mats.darkSteel, -0.22, 0.305);
      box(0.12, 0.09, 0.04, 0.22, this.mats.darkSteel, 0.10, 0.305);
      // Whip ELT antenna + blinking amber beacon cap
      cyl(0.015, 0.022, 0.66, 6, 0.62, this.mats.darkSteel, 0.28, -0.18);
      cyl(0.048, 0.055, 0.09, 8, 0.96, this.mats.beaconGlow, 0.28, -0.18).castShadow = false;
      // Spent amber flare
      cyl(0.028, 0.028, 0.20, 8, 0.06, this.mats.orangeStrap, 0.44, 0.24, 0.2, 1.32);
    } else if (c.kind === 'bed') {
      addShadow(1.38, 2.24);
      // 4 turned corner posts + side rails + slatted headboard & footboard
      for (const px of [-0.52, 0.52]) {
        box(0.09, 0.96, 0.09, 0.48, this.mats.darkWood, px, -0.92);
        box(0.09, 0.62, 0.09, 0.31, this.mats.darkWood, px, 0.92);
        box(0.06, 0.16, 1.78, 0.26, this.mats.darkWood, px, 0);
      }
      box(1.06, 0.10, 0.08, 0.88, this.mats.darkWood, 0, -0.92);
      for (const sx of [-0.32, -0.16, 0, 0.16, 0.32]) {
        box(0.06, 0.48, 0.04, 0.60, this.mats.wood, sx, -0.92);
      }
      box(1.06, 0.08, 0.07, 0.56, this.mats.darkWood, 0, 0.92);
      // Quilted mattress + folded wool blanket + plump pillow
      box(0.98, 0.22, 1.76, 0.40, this.mats.pillow);
      box(1.01, 0.24, 1.24, 0.42, this.mats.cloth, 0, 0.28);
      box(1.02, 0.07, 0.26, 0.54, this.mats.bedrollBlanket, 0, -0.22);
      box(0.76, 0.15, 0.38, 0.56, this.mats.pillow, 0, -0.66, 0.08, 0, 0);
    } else if (c.kind === 'bedroll') {
      addShadow(1.12, 2.08);
      // Quilted sleeping mat + blanket + bolstered canvas pillow + leather cinch straps
      box(0.88, 0.08, 1.84, 0.04, this.mats.bedrollPad);
      box(0.84, 0.095, 1.34, 0.105, this.mats.bedrollBlanket, 0, 0.16);
      // Transverse quilt seams
      for (const sz of [-0.32, 0.04, 0.40]) {
        box(0.85, 0.015, 0.03, 0.158, this.mats.leather, 0, sz).castShadow = false;
      }
      cyl(0.11, 0.11, 0.78, 10, 0.13, this.mats.pillow, 0, -0.72, 0, Math.PI / 2);
      for (const sx of [-0.24, 0.24]) {
        cyl(0.12, 0.12, 0.055, 10, 0.13, this.mats.leather, sx, -0.72, 0, Math.PI / 2);
        box(0.06, 0.04, 0.04, 0.22, this.mats.brass, sx, -0.62);
      }
    } else if (c.kind === 'couch') {
      addShadow(2.05, 1.12);
      // Solid timber base + angled armrests + 3 segmented cushions + throw blanket
      box(1.74, 0.22, 0.80, 0.16, this.mats.darkWood);
      for (const fx of [-0.76, 0.76]) {
        for (const fz of [-0.32, 0.32]) {
          box(0.09, 0.08, 0.09, 0.04, this.mats.darkWood, fx, fz);
        }
      }
      // 3 distinct seat cushions
      for (const cx of [-0.48, 0, 0.48]) {
        box(0.46, 0.17, 0.68, 0.34, this.mats.sofaFabric, cx, 0.05);
      }
      // Slightly reclined backrest frame + 3 plush back cushions
      box(1.56, 0.54, 0.14, 0.58, this.mats.darkWood, 0, -0.34, -0.1);
      for (const cx of [-0.48, 0, 0.48]) {
        box(0.45, 0.44, 0.15, 0.60, this.mats.sofaFabric, cx, -0.24, -0.12);
      }
      // Wide weathered wood armrests
      box(0.17, 0.40, 0.82, 0.42, this.mats.wood, -0.80, 0);
      box(0.17, 0.40, 0.82, 0.42, this.mats.wood, 0.80, 0);
      // Folded wool throw blanket draped across right seat + tilted pillow on left
      box(0.36, 0.19, 0.72, 0.43, this.mats.bedrollBlanket, 0.44, 0.07);
      box(0.30, 0.28, 0.14, 0.54, this.mats.olive, -0.52, -0.12, -0.28, 0.35, 0.12);
    } else if (c.kind === 'coffee_table') {
      addShadow(1.38, 0.90);
      // Joinery table top + apron rail + lower slatted magazine shelf + tapered legs
      box(1.16, 0.065, 0.66, 0.41, this.mats.pine);
      box(1.06, 0.055, 0.56, 0.355, this.mats.darkWood);
      box(0.98, 0.032, 0.48, 0.14, this.mats.wood);
      for (const lx of [-0.49, 0.49]) {
        for (const lz of [-0.25, 0.25]) {
          box(0.07, 0.39, 0.07, 0.195, this.mats.darkWood, lx, lz);
        }
      }
      // Enamel tin mug & folded field map on tabletop
      cyl(0.044, 0.044, 0.085, 8, 0.485, this.mats.canBlue, 0.28, 0.08);
      box(0.30, 0.014, 0.22, 0.45, this.mats.pillow, -0.22, -0.04, 0, 0.18, 0).castShadow = false;
    } else {
      // Reinforced timber supply crate with diagonal X-braces & corner iron straps
      addShadow(1.04, 1.04);
      box(0.72, 0.66, 0.72, 0.34, this.mats.crateStencil);
      // Corner timber battens
      for (const cx of [-0.34, 0.34]) {
        for (const cz of [-0.34, 0.34]) {
          box(0.08, 0.70, 0.08, 0.35, this.mats.darkWood, cx, cz);
        }
      }
      // Top & bottom rim frames
      box(0.78, 0.065, 0.78, 0.67, this.mats.darkWood);
      box(0.78, 0.055, 0.78, 0.028, this.mats.darkWood);
      // Diagonal front/back brace boards
      box(0.74, 0.07, 0.035, 0.34, this.mats.pine, 0, 0.365, 0, 0, 0.68);
      box(0.74, 0.07, 0.035, 0.34, this.mats.pine, 0, -0.365, 0, 0, -0.68);
      // Steel corner brackets
      for (const cx of [-0.38, 0.38]) {
        for (const cz of [-0.38, 0.38]) {
          box(0.05, 0.07, 0.05, 0.67, this.mats.darkSteel, cx, cz);
        }
      }
    }

    // Collapse static sub-parts by material & skip shadow casting on tiny hardware (<0.28m)
    mergeStaticGroupByMaterial(root, { minShadowExtent: 0.28 });
    root.position.set(c.x, c.y, c.z);
    root.rotation.y = c.yaw;
    return root;
  }

  private readonly aliveIdsScratch = new Set<string>();
  private readonly containerChunkCoords = new Map<string, { cx: number; cy: number; cz: number }>();

  sync(containers: WorldContainer[], isSubchunkReady?: (cx: number, cy: number, cz: number) => boolean): void {
    const alive = this.aliveIdsScratch;
    alive.clear();
    for (let i = 0; i < containers.length; i++) {
      const c = containers[i];
      alive.add(c.id);
      let g = this.meshes.get(c.id);
      if (!g) {
        g = this.buildMesh(c);
        this.meshes.set(c.id, g);
        this.group.add(g);
      }
      g.position.set(c.x, c.y, c.z);
      const cx = Math.floor(c.x / 8);
      const cy = Math.floor(c.y / 8);
      const cz = Math.floor(c.z / 8);
      let coord = this.containerChunkCoords.get(c.id);
      if (!coord) {
        coord = { cx, cy, cz };
        this.containerChunkCoords.set(c.id, coord);
      } else {
        coord.cx = cx;
        coord.cy = cy;
        coord.cz = cz;
      }
      if (isSubchunkReady) {
        g.visible = isSubchunkReady(cx, cy, cz);
      }
    }
    for (const [id, g] of this.meshes) {
      if (!alive.has(id)) {
        disposeBatchedGroup(g);
        this.group.remove(g);
        this.meshes.delete(id);
        this.containerChunkCoords.delete(id);
      }
    }
  }

  addContainers(containers: WorldContainer[], isSubchunkReady?: (cx: number, cy: number, cz: number) => boolean): void {
    for (let i = 0; i < containers.length; i++) {
      const c = containers[i];
      if (this.meshes.has(c.id)) continue;
      const g = this.buildMesh(c);
      this.meshes.set(c.id, g);
      this.group.add(g);
      const cx = Math.floor(c.x / 8);
      const cy = Math.floor(c.y / 8);
      const cz = Math.floor(c.z / 8);
      this.containerChunkCoords.set(c.id, { cx, cy, cz });
      if (isSubchunkReady) {
        g.visible = isSubchunkReady(cx, cy, cz);
      }
    }
  }

  /** Fast zero-alloc visibility pass when subchunks finish meshing or get evicted. */
  updateVisibility(isSubchunkReady: (cx: number, cy: number, cz: number) => boolean): void {
    for (const [id, g] of this.meshes) {
      const ck = this.containerChunkCoords.get(id);
      if (!ck) continue;
      g.visible = isSubchunkReady(ck.cx, ck.cy, ck.cz);
    }
  }

  dispose(): void {
    for (const g of this.meshes.values()) disposeBatchedGroup(g);
    for (const g of this.boxGeoCache.values()) g.dispose();
    this.boxGeoCache.clear();
    for (const g of this.cylGeoCache.values()) g.dispose();
    this.cylGeoCache.clear();
    this.shadowGeo.dispose();
    this.shadowTex.dispose();
    this.shadowMat.dispose();
    for (const m of Object.values(this.mats)) {
      disposePbrMaterial(m);
    }
    this.meshes.clear();
    this.containerChunkCoords.clear();
    this.containerChunkKeys.clear();
  }
}

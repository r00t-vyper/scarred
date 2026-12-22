/**
 * Custom Multi-Part 3D Ground Loot & Dropped Firearm Renderer
 *
 * - Crisp 16x16 nearest-neighbor pixel-art textures shared across pickups (low draw calls)
 * - Distinct custom silhouettes for ALL 13 hero weapons (with live mounted attachments!),
 *   caliber-matched ammo boxes, cookware (pot/pan/tin/canteen), raw/cooked/burnt steaks,
 *   drinks, berries, medical kits/pills/splints/gauze/syringes, weapon attachments, melee tools,
 *   helmets/armor/undersuits, flashlights, trinkets, and raw ore/lumber materials.
 * - Zero generic rusted-scrap catchall for real items.
 */

import * as THREE from 'three';
import { WorldLootItem } from '../sim/worldLoot';

interface LootNode {
  root: THREE.Group;
  ring: THREE.Mesh;
  baseY: number;
}

function makePixelLootTex(draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class WorldLootRenderer {
  private readonly parentGroup = new THREE.Group();
  private readonly nodes = new Map<number, LootNode>();
  private readonly activeIdsScratch = new Set<number>();

  // Shared primitive geometries (unit-ish scales reused cleanly)
  private readonly stockGeo = new THREE.BoxGeometry(0.06, 0.08, 0.34);
  private readonly barrelGeo = new THREE.CylinderGeometry(0.015, 0.017, 0.56, 8);
  private readonly scopeGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.2, 8);
  private readonly magGeo = new THREE.BoxGeometry(0.03, 0.1, 0.055);
  private readonly pistolGripGeo = new THREE.BoxGeometry(0.045, 0.11, 0.065);
  private readonly pistolSlideGeo = new THREE.BoxGeometry(0.042, 0.05, 0.22);
  private readonly ammoBoxGeo = new THREE.BoxGeometry(0.28, 0.15, 0.16);
  private readonly ammoLidGeo = new THREE.BoxGeometry(0.295, 0.032, 0.175);
  private readonly handleGeo = new THREE.BoxGeometry(0.11, 0.018, 0.022);
  private readonly medkitGeo = new THREE.BoxGeometry(0.25, 0.11, 0.2);
  private readonly medStrapGeo = new THREE.BoxGeometry(0.036, 0.116, 0.206);
  private readonly bandageGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.125, 10);
  private readonly bandageCoreGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.132, 8);
  private readonly canGeo = new THREE.CylinderGeometry(0.058, 0.058, 0.12, 10);
  private readonly canRimGeo = new THREE.CylinderGeometry(0.063, 0.063, 0.016, 10);
  private readonly bottleGeo = new THREE.CylinderGeometry(0.046, 0.05, 0.21, 10);
  private readonly bottleNeckGeo = new THREE.CylinderGeometry(0.02, 0.038, 0.065, 8);
  private readonly rationPackGeo = new THREE.BoxGeometry(0.21, 0.065, 0.16);
  private readonly steakGeo = new THREE.BoxGeometry(0.19, 0.045, 0.13);
  private readonly potGeo = new THREE.CylinderGeometry(0.115, 0.105, 0.135, 12);
  private readonly panGeo = new THREE.CylinderGeometry(0.125, 0.112, 0.042, 12);
  private readonly panHandleGeo = new THREE.BoxGeometry(0.032, 0.018, 0.19);
  private readonly scrapGeo = new THREE.BoxGeometry(0.22, 0.035, 0.15);
  private readonly boltGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.05, 6);
  private readonly shaftGeo = new THREE.CylinderGeometry(0.015, 0.018, 0.56, 7);
  private readonly helmetGeo = new THREE.SphereGeometry(0.125, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.6);
  private readonly drumGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.052, 12);
  private readonly ringGeo = new THREE.RingGeometry(0.24, 0.3, 18);

  private readonly textures: THREE.CanvasTexture[] = [];
  private readonly mats: THREE.Material[] = [];

  private readonly bluedSteel: THREE.MeshStandardMaterial;
  private readonly tinSteel: THREE.MeshStandardMaterial;
  private readonly castIron: THREE.MeshStandardMaterial;
  private readonly enamelBlue: THREE.MeshStandardMaterial;
  private readonly walnutWood: THREE.MeshStandardMaterial;
  private readonly bakeliteRed: THREE.MeshStandardMaterial;
  private readonly tacticPolymer: THREE.MeshStandardMaterial;
  private readonly brassMat: THREE.MeshStandardMaterial;
  private readonly ammoOlive: THREE.MeshStandardMaterial;
  private readonly ammoRed: THREE.MeshStandardMaterial;
  private readonly ammoBlue: THREE.MeshStandardMaterial;
  private readonly medRed: THREE.MeshStandardMaterial;
  private readonly pillOrange: THREE.MeshStandardMaterial;
  private readonly clothWhite: THREE.MeshStandardMaterial;
  private readonly rationLabel: THREE.MeshStandardMaterial;
  private readonly rationTan: THREE.MeshStandardMaterial;
  private readonly waterBlue: THREE.MeshStandardMaterial;
  private readonly murkyGreen: THREE.MeshStandardMaterial;
  private readonly meatRaw: THREE.MeshStandardMaterial;
  private readonly meatCooked: THREE.MeshStandardMaterial;
  private readonly meatBurnt: THREE.MeshStandardMaterial;
  private readonly berryMat: THREE.MeshStandardMaterial;
  private readonly oilCanMat: THREE.MeshStandardMaterial;
  private readonly rustSteel: THREE.MeshStandardMaterial;
  private readonly camoMat: THREE.MeshStandardMaterial;
  private readonly fdeTan: THREE.MeshStandardMaterial;
  private readonly olivePoly: THREE.MeshStandardMaterial;
  private readonly lensMat: THREE.MeshStandardMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    this.barrelGeo.rotateX(Math.PI / 2);
    this.scopeGeo.rotateX(Math.PI / 2);
    this.drumGeo.rotateX(Math.PI / 2);
    this.shaftGeo.rotateX(Math.PI / 2);
    this.ringGeo.rotateX(-Math.PI / 2);

    const track = <T extends THREE.Material>(m: T): T => {
      this.mats.push(m);
      return m;
    };

    const ammoTex = makePixelLootTex((ctx) => {
      ctx.fillStyle = '#435036'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#36412b'; ctx.fillRect(0, 0, 16, 2); ctx.fillRect(0, 14, 16, 2);
      ctx.fillStyle = '#c8ad55'; ctx.fillRect(3, 6, 10, 1); ctx.fillRect(4, 8, 8, 2); ctx.fillRect(5, 11, 6, 1);
    });
    const shellTex = makePixelLootTex((ctx) => {
      ctx.fillStyle = '#8b2620'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#c8ad55'; ctx.fillRect(0, 11, 16, 5);
      ctx.fillStyle = '#efe6d2'; ctx.fillRect(3, 3, 10, 4);
      ctx.fillStyle = '#4f120e'; ctx.fillRect(5, 4, 6, 2);
    });
    const rimTex = makePixelLootTex((ctx) => {
      ctx.fillStyle = '#2d4e73'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#e3c868'; ctx.fillRect(2, 5, 12, 6);
      ctx.fillStyle = '#1b314a'; ctx.fillRect(4, 7, 8, 2);
    });
    const medTex = makePixelLootTex((ctx) => {
      ctx.fillStyle = '#8b2722'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#6f1d19'; ctx.fillRect(0, 0, 16, 2); ctx.fillRect(0, 14, 16, 2);
      ctx.fillStyle = '#e6ded0'; ctx.fillRect(6, 3, 4, 10); ctx.fillRect(3, 6, 10, 4);
    });
    const labelTex = makePixelLootTex((ctx) => {
      ctx.fillStyle = '#7e6547'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#9a3a2c'; ctx.fillRect(0, 3, 16, 4);
      ctx.fillStyle = '#d4c39b'; ctx.fillRect(0, 7, 16, 5);
      ctx.fillStyle = '#433524'; ctx.fillRect(2, 9, 12, 1); ctx.fillRect(4, 11, 8, 1);
    });
    const scrapTex = makePixelLootTex((ctx) => {
      ctx.fillStyle = '#4a4e54'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#6a442d'; ctx.fillRect(2, 2, 4, 5); ctx.fillRect(10, 9, 5, 4);
      ctx.fillStyle = '#2d3136'; ctx.fillRect(0, 7, 16, 1); ctx.fillRect(7, 0, 1, 16);
    });
    const gauzeTex = makePixelLootTex((ctx) => {
      ctx.fillStyle = '#d6cfc2'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#c1b9ab'; for (let y = 0; y < 16; y += 3) ctx.fillRect(0, y, 16, 1);
      ctx.fillStyle = '#9f2a24'; ctx.fillRect(0, 6, 16, 2);
    });
    const woodTex = makePixelLootTex((ctx) => {
      ctx.fillStyle = '#5c3c22'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#492e19'; for (let y = 1; y < 16; y += 3) ctx.fillRect(0, y, 16, 1);
      ctx.fillStyle = '#6f4b2c'; ctx.fillRect(0, 5, 16, 1); ctx.fillRect(0, 11, 16, 1);
    });
    const rawMeatTex = makePixelLootTex((ctx) => {
      ctx.fillStyle = '#9e2e2e'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#b94545'; ctx.fillRect(2, 2, 11, 10);
      ctx.fillStyle = '#e8dfd1'; ctx.fillRect(0, 0, 16, 2); ctx.fillRect(4, 6, 4, 2); ctx.fillRect(9, 10, 3, 2);
    });
    const cookedMeatTex = makePixelLootTex((ctx) => {
      ctx.fillStyle = '#59331f'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#73452a'; ctx.fillRect(2, 2, 12, 12);
      ctx.fillStyle = '#2d180e'; ctx.fillRect(0, 4, 16, 2); ctx.fillRect(0, 10, 16, 2);
    });
    const camoTex = makePixelLootTex((ctx) => {
      ctx.fillStyle = '#5d6647'; ctx.fillRect(0, 0, 16, 16);
      ctx.fillStyle = '#474c35'; ctx.fillRect(2, 2, 5, 4); ctx.fillRect(10, 9, 5, 5);
      ctx.fillStyle = '#7a785c'; ctx.fillRect(9, 2, 4, 3); ctx.fillRect(2, 10, 4, 3);
    });
    this.textures.push(ammoTex, shellTex, rimTex, medTex, labelTex, scrapTex, gauzeTex, woodTex, rawMeatTex, cookedMeatTex, camoTex);

    this.bluedSteel = track(new THREE.MeshStandardMaterial({ color: 0x25282c, roughness: 0.36, metalness: 0.78 }));
    this.tinSteel = track(new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.32, metalness: 0.84 }));
    this.castIron = track(new THREE.MeshStandardMaterial({ color: 0x222427, roughness: 0.65, metalness: 0.65 }));
    this.enamelBlue = track(new THREE.MeshStandardMaterial({ color: 0x314e63, roughness: 0.28, metalness: 0.32 }));
    this.walnutWood = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.78, metalness: 0.04 }));
    this.bakeliteRed = track(new THREE.MeshStandardMaterial({ color: 0x8a3a26, roughness: 0.45, metalness: 0.12 }));
    this.tacticPolymer = track(new THREE.MeshStandardMaterial({ color: 0x2c302b, roughness: 0.62, metalness: 0.22 }));
    this.brassMat = track(new THREE.MeshStandardMaterial({ color: 0xc29a48, roughness: 0.32, metalness: 0.84 }));
    this.ammoOlive = track(new THREE.MeshStandardMaterial({ map: ammoTex, roughness: 0.82, metalness: 0.2 }));
    this.ammoRed = track(new THREE.MeshStandardMaterial({ map: shellTex, roughness: 0.76, metalness: 0.15 }));
    this.ammoBlue = track(new THREE.MeshStandardMaterial({ map: rimTex, roughness: 0.76, metalness: 0.2 }));
    this.medRed = track(new THREE.MeshStandardMaterial({ map: medTex, roughness: 0.72, metalness: 0.08 }));
    this.pillOrange = track(new THREE.MeshStandardMaterial({ color: 0xd47d2a, roughness: 0.35, metalness: 0.05 }));
    this.clothWhite = track(new THREE.MeshStandardMaterial({ map: gauzeTex, roughness: 0.9, metalness: 0.02 }));
    this.rationLabel = track(new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.78, metalness: 0.08 }));
    this.rationTan = track(new THREE.MeshStandardMaterial({ color: 0x7c674a, roughness: 0.86, metalness: 0.04 }));
    this.waterBlue = track(new THREE.MeshStandardMaterial({ color: 0x4b93b8, roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.88 }));
    this.murkyGreen = track(new THREE.MeshStandardMaterial({ color: 0x5c6e4b, roughness: 0.25, metalness: 0.08, transparent: true, opacity: 0.9 }));
    this.meatRaw = track(new THREE.MeshStandardMaterial({ map: rawMeatTex, roughness: 0.42, metalness: 0.02 }));
    this.meatCooked = track(new THREE.MeshStandardMaterial({ map: cookedMeatTex, roughness: 0.65, metalness: 0.04 }));
    this.meatBurnt = track(new THREE.MeshStandardMaterial({ color: 0x221d1a, roughness: 0.95, metalness: 0.02 }));
    this.berryMat = track(new THREE.MeshStandardMaterial({ color: 0x523c8a, roughness: 0.55, metalness: 0.04 }));
    this.oilCanMat = track(new THREE.MeshStandardMaterial({ color: 0x496170, roughness: 0.52, metalness: 0.42 }));
    this.rustSteel = track(new THREE.MeshStandardMaterial({ map: scrapTex, roughness: 0.72, metalness: 0.56 }));
    this.camoMat = track(new THREE.MeshStandardMaterial({ map: camoTex, roughness: 0.88, metalness: 0.02 }));
    this.fdeTan = track(new THREE.MeshStandardMaterial({ color: 0xaa926a, roughness: 0.72, metalness: 0.1 }));
    this.olivePoly = track(new THREE.MeshStandardMaterial({ color: 0x4b563a, roughness: 0.74, metalness: 0.08 }));
    this.lensMat = track(new THREE.MeshStandardMaterial({ color: 0x3b7699, roughness: 0.12, metalness: 0.55 }));
    this.ringMat = track(new THREE.MeshBasicMaterial({
      color: 0xd99b4e,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }));

    scene.add(this.parentGroup);
  }

  private buildNode(item: WorldLootItem): LootNode {
    const root = new THREE.Group();
    const visual = new THREE.Group();
    root.add(visual);
    const lbl = (item.label ?? '').toLowerCase();

    if (item.kind === 'gun') {
      const wc = item.weaponCode ?? '';
      const isRevolver = wc === 'wpn_357_revolver' || wc.includes('revolver') || wc.includes('wheelgun') || wc.includes('trailhawk');
      const isDeagle = wc === 'wpn_deagle_50_ae';
      const is1911 = wc === 'wpn_1911_45_acp';
      const isMacUzi = wc === 'wpn_mac10_9mm_machine' || wc === 'wpn_uzi_micro_9mm';
      const isPistol = wc === 'wpn_9mm_pistol' || isRevolver || isDeagle || is1911 || isMacUzi || wc.includes('pistol') || wc.includes('sidearm') || wc.includes('p17') || wc.includes('p22');
      const isBow = wc === 'wpn_hunting_bow';
      const isCrossbow = wc === 'wpn_crossbow_tactical';
      const isSlingshot = wc === 'wpn_slingshot';
      const isDbl = wc === 'wpn_dbl_12ga' || wc.includes('sxs');
      const isTrench = wc === 'wpn_trench_1897' || wc.includes('riot');
      const isSmg = wc === 'wpn_mp5_smg' || wc === 'wpn_p90_pdw_57' || wc === 'wpn_vector_45_smg' || wc === 'wpn_ump45_smg';
      const isAkm = wc === 'wpn_akm_762' || wc === 'wpn_galil_ace_762' || wc === 'wpn_saiga_12ga_auto';
      const is22 = wc === 'wpn_22lr_trail' || wc.includes('22_lr');
      const isLever = wc === 'wpn_3030_lever' || wc.includes('lever');
      const isBarrett = wc === 'wpn_barrett_50_amr';
      const isSvd = wc === 'wpn_svd_dragunov_762';
      const isSks = wc === 'wpn_sks_classic_762';
      const isM24 = wc === 'wpn_m24_sniper_308';
      const isMk14 = wc === 'wpn_mk14_ebr_762';
      const isScar = wc === 'wpn_scar_h_308';
      const isAug = wc === 'wpn_aug_a3_556';
      const isFamas = wc === 'wpn_famas_f1_556';
      const isKsg = wc === 'wpn_ksg_12ga_bullpup';
      const isBenelli = wc === 'wpn_benelli_m4_12ga';
      const isTactical =
        wc === 'wpn_300blk_suppressed' || wc === 'wpn_ar15_556' || isSmg || isAkm ||
        isBarrett || isMk14 || isScar || isAug || isFamas || isKsg || isBenelli ||
        wc.includes('223') || wc.includes('dmr') || wc.includes('556');
      const atts = item.attachments;

      if (isSlingshot) {
        const stem = new THREE.Mesh(this.pistolGripGeo, this.walnutWood);
        stem.scale.set(0.55, 0.9, 0.55); stem.position.set(0, 0.05, 0.05); stem.rotation.x = Math.PI / 2;
        const forkL = new THREE.Mesh(this.boltGeo, this.walnutWood);
        forkL.scale.set(0.65, 2.2, 0.65); forkL.position.set(-0.038, 0.05, -0.05); forkL.rotation.z = 0.42;
        const forkR = forkL.clone(); forkR.position.x = 0.038; forkR.rotation.z = -0.42;
        visual.add(stem, forkL, forkR);
      } else if (isCrossbow) {
        const stock = new THREE.Mesh(this.stockGeo, this.olivePoly);
        stock.scale.set(0.85, 0.8, 1.35); stock.position.set(0, 0.055, 0.06);
        const rail = new THREE.Mesh(this.pistolSlideGeo, this.bluedSteel);
        rail.scale.set(0.8, 0.55, 2.0); rail.position.set(0, 0.088, -0.08);
        const prodL = new THREE.Mesh(this.handleGeo, this.tacticPolymer);
        prodL.scale.set(2.2, 1.3, 1.2); prodL.position.set(-0.14, 0.085, -0.22); prodL.rotation.y = 0.25;
        const prodR = prodL.clone(); prodR.position.x = 0.14; prodR.rotation.y = -0.25;
        const optic = new THREE.Mesh(this.scopeGeo, this.castIron);
        optic.scale.set(0.85, 0.85, 0.65); optic.position.set(0, 0.125, -0.02);
        visual.add(stock, rail, prodL, prodR, optic);
      } else if (isBow) {
        const riser = new THREE.Mesh(this.pistolSlideGeo, this.ammoOlive);
        riser.scale.set(0.6, 0.55, 1.05); riser.position.set(0.04, 0.052, 0);
        const grip = new THREE.Mesh(this.pistolGripGeo, this.walnutWood);
        grip.scale.set(0.55, 0.45, 0.85); grip.position.set(0.04, 0.054, 0.02); grip.rotation.x = Math.PI / 2;
        const limbTop = new THREE.Mesh(this.barrelGeo, this.tacticPolymer);
        limbTop.scale.set(0.65, 0.55, 0.48); limbTop.position.set(0.0, 0.052, -0.16); limbTop.rotation.y = 0.36;
        const limbBot = new THREE.Mesh(this.barrelGeo, this.tacticPolymer);
        limbBot.scale.set(0.65, 0.55, 0.48); limbBot.position.set(0.0, 0.052, 0.16); limbBot.rotation.y = -0.36;
        const camTop = new THREE.Mesh(this.drumGeo, this.brassMat);
        camTop.scale.set(0.32, 0.20, 0.32); camTop.position.set(-0.045, 0.052, -0.25);
        const camBot = camTop.clone(); camBot.position.z = 0.25;
        const bStr = new THREE.Mesh(this.boltGeo, this.tinSteel);
        bStr.scale.set(0.28, 7.6, 0.28); bStr.position.set(-0.06, 0.052, 0); bStr.rotation.x = Math.PI / 2;
        const stab = new THREE.Mesh(this.boltGeo, this.castIron);
        stab.scale.set(0.65, 1.5, 0.65); stab.position.set(0.11, 0.052, 0.05); stab.rotation.z = Math.PI / 2;
        visual.add(riser, grip, limbTop, limbBot, camTop, camBot, bStr, stab);
      } else if (isPistol) {
        const gripMat = isRevolver || is1911 ? this.walnutWood : this.tacticPolymer;
        const slideMat = isDeagle ? this.tinSteel : is1911 ? this.castIron : this.bluedSteel;
        const grip = new THREE.Mesh(this.pistolGripGeo, gripMat);
        grip.position.set(0, 0.05, 0.06); grip.rotation.x = 0.25;
        const frame = new THREE.Mesh(this.pistolSlideGeo, slideMat);
        frame.scale.set(
          isDeagle ? 1.25 : isMacUzi ? 1.3 : 1.0,
          isDeagle ? 1.25 : isMacUzi ? 1.45 : 1.0,
          isDeagle ? 1.25 : isMacUzi ? 1.15 : 1.0,
        );
        frame.position.set(0, 0.09, -0.04);
        visual.add(grip, frame);
        if (isRevolver) {
          const cyl = new THREE.Mesh(this.drumGeo, this.brassMat);
          cyl.scale.set(0.65, 0.65, 1.3); cyl.position.set(0, 0.09, -0.01);
          visual.add(cyl);
        } else if (isMacUzi) {
          const mag = new THREE.Mesh(this.magGeo, this.castIron);
          mag.scale.set(0.85, 1.2, 0.8); mag.position.set(0, 0.02, 0.04);
          visual.add(mag);
        }
      } else {
        const isShotgun = wc === 'wpn_12ga_pump' || isDbl || isTrench || wc === 'wpn_saiga_12ga_auto' || isBenelli || isKsg || wc.includes('12ga') || wc.includes('20ga');
        const stockMat =
          isScar ? this.fdeTan
            : isM24 || isAug ? this.olivePoly
              : isAkm && wc !== 'wpn_akm_762' ? this.tacticPolymer
                : isAkm || isSvd || isSks || !isTactical ? this.walnutWood
                  : this.tacticPolymer;
        const stock = new THREE.Mesh(this.stockGeo, stockMat);
        stock.scale.set(is22 ? 0.8 : isBarrett ? 1.25 : 1, is22 ? 0.85 : isKsg ? 1.25 : 1, isSmg ? 0.65 : isBarrett ? 1.25 : isAug || isFamas || isKsg ? 0.82 : 1);
        stock.position.set(0, 0.05, isSmg ? 0.13 : 0.18);
        visual.add(stock);

        if (isDbl || isKsg) {
          for (const bx of isDbl ? [-0.017, 0.017] : [-0.015, 0.015]) {
            const b = new THREE.Mesh(this.barrelGeo, isKsg ? this.castIron : this.bluedSteel);
            b.scale.set(isKsg ? 1.15 : 0.95, isKsg ? 1.15 : 0.95, isKsg ? 0.72 : 0.88);
            b.position.set(bx, isKsg ? 0.065 : 0.08, -0.14);
            visual.add(b);
          }
          if (isKsg) {
            const topB = new THREE.Mesh(this.barrelGeo, this.bluedSteel);
            topB.scale.set(1.05, 1.05, 0.74); topB.position.set(0, 0.098, -0.14);
            visual.add(topB);
          }
        } else {
          const barrel = new THREE.Mesh(this.barrelGeo, isMk14 ? this.tinSteel : this.bluedSteel);
          barrel.scale.set(
            isShotgun ? 1.4 : isBarrett ? 1.55 : is22 ? 0.72 : 1,
            isShotgun ? 1.3 : isBarrett ? 1.55 : is22 ? 0.72 : 1,
            isBarrett ? 1.48 : isSvd ? 1.25 : isM24 ? 1.18 : isSmg ? 0.72 : 1.05,
          );
          barrel.position.set(0, 0.08, isBarrett ? -0.26 : isSvd ? -0.19 : isSmg ? -0.08 : -0.14);
          visual.add(barrel);
          if (isTrench) {
            const shroud = new THREE.Mesh(this.scopeGeo, this.castIron);
            shroud.scale.set(1.25, 1.25, 1.35); shroud.position.set(0, 0.085, -0.18);
            visual.add(shroud);
          } else if (isBarrett) {
            const brake = new THREE.Mesh(this.magGeo, this.castIron);
            brake.scale.set(1.8, 0.65, 1.35); brake.position.set(0, 0.08, -0.66);
            visual.add(brake);
          }
        }
        const receiverMat = isScar ? this.fdeTan : isAug ? this.olivePoly : isTactical ? this.bluedSteel : isLever ? this.brassMat : this.tinSteel;
        const receiver = new THREE.Mesh(this.pistolSlideGeo, receiverMat);
        receiver.scale.set(isBarrett ? 1.45 : isFamas ? 1.2 : 1.15, isBarrett ? 1.4 : wc === 'wpn_vector_45_smg' ? 1.55 : 0.95, isBarrett ? 1.3 : 0.9);
        receiver.position.set(0, 0.08, 0.02);
        visual.add(receiver);
        if (wc === 'wpn_p90_pdw_57') {
          const topMag = new THREE.Mesh(this.pistolSlideGeo, this.rationTan);
          topMag.scale.set(0.95, 0.52, 0.95); topMag.position.set(0, 0.118, -0.06);
          visual.add(topMag);
        } else if (isFamas) {
          const handle = new THREE.Mesh(this.pistolSlideGeo, this.tacticPolymer);
          handle.scale.set(0.6, 0.65, 1.1); handle.position.set(0, 0.125, -0.01);
          visual.add(handle);
        }
        if (isTactical && wc !== 'wpn_p90_pdw_57' && !isBenelli && !isKsg) {
          const mag = new THREE.Mesh(this.magGeo, wc === 'wpn_akm_762' ? this.bakeliteRed : isScar ? this.fdeTan : this.tacticPolymer);
          mag.scale.set(isBarrett ? 1.35 : 1, isBarrett ? 1.15 : isSvd ? 0.85 : 1, isBarrett ? 1.85 : 1);
          mag.position.set(0, 0.02, wc === 'wpn_aug_a3_556' || isFamas ? 0.14 : -0.02);
          mag.rotation.x = wc === 'wpn_akm_762' ? 0.34 : 0.18;
          visual.add(mag);
        }
        if (isLever) {
          const loop = new THREE.Mesh(this.handleGeo, this.bluedSteel);
          loop.scale.set(0.25, 1.8, 3.2); loop.position.set(0, 0.03, 0.06);
          visual.add(loop);
        }
      }
      // Show live mounted attachments on ground weapons!
      if (atts?.optic || wc === 'wpn_ranch_3006_bolt' || wc === 'wpn_300blk_suppressed' || isM24 || isBarrett || isSvd || isMk14 || isScar || isAug) {
        const sc = new THREE.Mesh(this.scopeGeo, atts?.optic === 'opt_thermal_flir' ? this.fdeTan : this.bluedSteel);
        const longScope = atts?.optic === 'opt_sniper_8x' || atts?.optic === 'opt_sniper_12x_mil' || isM24 || isBarrett || isSvd;
        sc.scale.set(1, 1, longScope ? 1.38 : atts?.optic === 'opt_red_dot' || atts?.optic === 'opt_canted_irons' ? 0.42 : 0.9);
        sc.position.set(0, 0.125, -0.02);
        visual.add(sc);
      }
      if (atts?.muzzle?.includes('supp') || wc === 'wpn_300blk_suppressed') {
        const isOil = atts?.muzzle === 'muz_oil_can_supp';
        const isMono = atts?.muzzle === 'muz_monolithic_supp';
        const sup = new THREE.Mesh(this.scopeGeo, isOil ? this.oilCanMat : isMono ? this.castIron : this.tacticPolymer);
        sup.scale.set(isOil ? 1.65 : isMono ? 1.45 : 1.15, isOil ? 1.65 : isMono ? 1.45 : 1.15, isMono ? 1.15 : 0.95);
        sup.position.set(0, 0.08, -0.44);
        visual.add(sup);
      }
      if (atts?.mag === 'mag_drum' || atts?.mag === 'mag_casket_60') {
        const drm = new THREE.Mesh(this.drumGeo, this.castIron);
        drm.position.set(0, 0.02, -0.04);
        visual.add(drm);
      }
      visual.rotation.z = Math.PI * 0.42;
      visual.position.y = 0.04;
    } else if (item.kind === 'ammo') {
      const is12g = (item.ammoKey ?? '').includes('12') || lbl.includes('12ga') || lbl.includes('buck');
      const is22 = (item.ammoKey ?? '').includes('22') || lbl.includes('.22');
      const isArrows = (item.ammoKey ?? '').includes('arrow') || lbl.includes('arrow');
      if (isArrows) {
        const quiv = new THREE.Mesh(this.canGeo, this.walnutWood);
        quiv.scale.set(0.95, 2.2, 0.95); quiv.position.set(0, 0.08, 0); quiv.rotation.z = Math.PI * 0.46;
        const fletch = new THREE.Mesh(this.scrapGeo, this.medRed);
        fletch.scale.set(0.35, 1.4, 0.45); fletch.position.set(-0.14, 0.09, 0);
        visual.add(quiv, fletch);
      } else {
        const mat = is12g ? this.ammoRed : is22 ? this.ammoBlue : this.ammoOlive;
        const box = new THREE.Mesh(this.ammoBoxGeo, mat);
        box.position.y = 0.075;
        const lid = new THREE.Mesh(this.ammoLidGeo, mat);
        lid.position.y = 0.15;
        const latch = new THREE.Mesh(this.boltGeo, this.brassMat);
        latch.scale.set(1.4, 0.9, 0.6); latch.position.set(0, 0.14, 0.085);
        const handle = new THREE.Mesh(this.handleGeo, this.bluedSteel);
        handle.position.set(0, 0.175, 0);
        visual.add(box, lid, latch, handle);
      }
    } else if (item.kind === 'attachment' || item.attachmentId) {
      const aid = item.attachmentId ?? item.expansionItemId ?? '';
      if (aid.includes('supp') || aid.includes('oil') || aid.includes('comp') || aid.includes('brake') || aid.includes('hider') || aid.includes('choke') || aid.includes('spike')) {
        const isOil = aid.includes('oil');
        const isMono = aid.includes('monolithic');
        const isShort = !aid.includes('supp') && !isOil;
        const c = new THREE.Mesh(this.scopeGeo, isOil ? this.oilCanMat : aid.includes('choke') || aid.includes('duckbill') ? this.brassMat : aid.includes('spike') ? this.tinSteel : this.castIron);
        c.scale.set(isOil ? 1.85 : isMono ? 1.55 : aid.includes('duckbill') ? 1.8 : 1.25, isOil ? 1.85 : isMono ? 1.55 : aid.includes('duckbill') ? 0.85 : 1.25, isShort ? 0.52 : isMono ? 1.28 : 1.05);
        c.position.y = 0.048;
        const collar = new THREE.Mesh(this.canRimGeo, aid.includes('brake') ? this.tinSteel : this.brassMat);
        collar.rotation.x = Math.PI / 2; collar.scale.set(0.32, 0.7, 0.32); collar.position.set(0, 0.048, isShort ? 0.055 : 0.11);
        visual.add(c, collar);
      } else if (aid.startsWith('opt_') || lbl.includes('optic') || lbl.includes('scope') || lbl.includes('dot')) {
        const isThermal = aid.includes('thermal');
        const isLong = aid.includes('8x') || aid.includes('12x') || aid.includes('scout');
        const isIrons = aid.includes('irons') || aid.includes('red_dot');
        const body = new THREE.Mesh(
          isThermal ? this.rationPackGeo : this.scopeGeo,
          isThermal ? this.fdeTan : aid.includes('nv_') || aid.includes('acog') ? this.olivePoly : this.tacticPolymer,
        );
        if (isThermal) {
          body.scale.set(0.45, 0.95, 0.9);
        } else {
          body.scale.set(isIrons ? 0.9 : 1.25, isIrons ? 0.9 : 1.25, isLong ? 1.38 : isIrons ? 0.45 : 0.85);
        }
        body.position.y = 0.058;
        const lens = new THREE.Mesh(this.canRimGeo, isThermal ? this.pillOrange : this.lensMat);
        lens.rotation.x = Math.PI / 2; lens.scale.set(0.36, 0.5, 0.36); lens.position.set(0, 0.058, isLong ? 0.13 : 0.08);
        const base = new THREE.Mesh(this.scrapGeo, this.bluedSteel);
        base.scale.set(0.28, 0.6, 0.72); base.position.y = 0.015;
        visual.add(body, lens, base);
      } else if (aid.includes('drum') || aid.includes('casket')) {
        const isCasket = aid.includes('casket');
        const d = new THREE.Mesh(isCasket ? this.ammoBoxGeo : this.drumGeo, this.castIron);
        if (isCasket) d.scale.set(0.42, 0.9, 0.75);
        d.position.y = 0.068;
        const tower = new THREE.Mesh(this.magGeo, this.bluedSteel);
        tower.position.set(0, 0.12, 0);
        visual.add(d, tower);
      } else if (aid.includes('mag') || aid.includes('quiver') || aid.includes('speedloader')) {
        const m = new THREE.Mesh(this.magGeo, aid.includes('quiver') ? this.walnutWood : aid.includes('skeleton') ? this.tinSteel : aid.includes('speedloader') ? this.brassMat : this.bluedSteel);
        m.scale.set(1.35, 1.35, 1.35); m.position.y = 0.04; m.rotation.x = Math.PI / 2;
        visual.add(m);
      } else if (aid.includes('wrap') || aid.includes('riser') || aid.startsWith('stk_')) {
        const isWire = aid.includes('wire') || aid.includes('folding');
        const w = new THREE.Mesh(
          isWire ? this.handleGeo : this.rationPackGeo,
          aid.includes('riser') || aid.includes('paracord') ? this.walnutWood : aid.includes('chassis') ? this.fdeTan : aid.includes('wire') ? this.tinSteel : this.camoMat,
        );
        w.scale.set(isWire ? 2.1 : 0.75, isWire ? 1.8 : 1.0, isWire ? 1.6 : 0.95); w.position.y = 0.038;
        visual.add(w);
      } else if (aid.includes('bipod') || aid.includes('monopod')) {
        const base = new THREE.Mesh(this.scrapGeo, this.bluedSteel);
        base.scale.set(0.32, 0.7, 0.65); base.position.y = 0.025;
        const legL = new THREE.Mesh(this.boltGeo, this.castIron);
        legL.scale.set(0.45, 3.6, 0.45); legL.position.set(-0.045, 0.035, -0.05); legL.rotation.x = Math.PI / 2.2; legL.rotation.z = 0.28;
        visual.add(base, legL);
        if (aid.includes('bipod')) {
          const legR = legL.clone(); legR.position.x = 0.045; legR.rotation.z = -0.28;
          visual.add(legR);
        }
      } else if (aid.startsWith('rail_')) {
        const body = new THREE.Mesh(this.pistolSlideGeo, aid.includes('calc') || aid.includes('rangefinder') ? this.olivePoly : this.castIron);
        body.scale.set(1.2, 1.0, 0.65); body.position.y = 0.038;
        const emitter = new THREE.Mesh(this.boltGeo, aid.includes('green') || aid.includes('ir_') ? this.ammoOlive : aid.includes('laser') ? this.medRed : this.tinSteel);
        emitter.rotation.x = Math.PI / 2; emitter.scale.set(0.65, 0.5, 0.65); emitter.position.set(0, 0.038, -0.075);
        visual.add(body, emitter);
      } else {
        const g = new THREE.Mesh(this.pistolGripGeo, aid.includes('stubby') ? this.fdeTan : this.tacticPolymer);
        g.rotation.x = Math.PI / 2; g.scale.set(1.0, 1.15, 0.9); g.position.y = 0.035;
        const rail = new THREE.Mesh(this.scrapGeo, this.tinSteel);
        rail.scale.set(0.22, 0.65, 0.75); rail.position.y = 0.015;
        visual.add(g, rail);
      }
    } else if (item.kind === 'cookware' || item.cookwareId) {
      const cw = item.cookwareId ?? (lbl.includes('pan') ? 'frying_pan' : lbl.includes('tin') ? 'tin_can_pot' : lbl.includes('canteen') ? 'canteen' : 'cooking_pot');
      if (cw === 'frying_pan') {
        const pan = new THREE.Mesh(this.panGeo, this.castIron);
        pan.position.y = 0.025;
        const handle = new THREE.Mesh(this.panHandleGeo, this.castIron);
        handle.position.set(0, 0.036, 0.19);
        visual.add(pan, handle);
      } else if (cw === 'canteen') {
        const body = new THREE.Mesh(this.bottleGeo, this.ammoOlive);
        body.scale.set(1.15, 0.78, 0.72); body.position.y = 0.08;
        const cap = new THREE.Mesh(this.canRimGeo, this.tinSteel);
        cap.scale.set(0.42, 1.6, 0.42); cap.position.y = 0.175;
        visual.add(body, cap);
      } else if (cw === 'tin_can_pot') {
        const tin = new THREE.Mesh(this.canGeo, this.tinSteel);
        tin.scale.set(1.3, 1.25, 1.3); tin.position.y = 0.075;
        const wire = new THREE.Mesh(this.handleGeo, this.bluedSteel);
        wire.scale.set(1.3, 0.8, 0.5); wire.position.y = 0.16;
        visual.add(tin, wire);
      } else {
        const pot = new THREE.Mesh(this.potGeo, this.enamelBlue);
        pot.position.y = 0.068;
        const rim = new THREE.Mesh(this.canRimGeo, this.tinSteel);
        rim.scale.set(1.9, 0.9, 1.9); rim.position.y = 0.135;
        const h1 = new THREE.Mesh(this.handleGeo, this.tinSteel);
        h1.scale.set(0.65, 1, 1); h1.position.set(-0.13, 0.095, 0);
        const h2 = h1.clone(); h2.position.x = 0.13;
        visual.add(pot, rim, h1, h2);
      }
    } else if (item.kind === 'meat' || item.foodItemKey === 'raw_venison' || item.foodItemKey === 'raw_poultry' || lbl.includes('steak') || lbl.includes('venison') || lbl.includes('meat')) {
      const m = item.foodDoneness === 'burnt' ? this.meatBurnt : item.foodDoneness === 'raw' || lbl.includes('raw') ? this.meatRaw : this.meatCooked;
      const steak = new THREE.Mesh(this.steakGeo, m);
      steak.position.y = 0.025;
      visual.add(steak);
    } else if (item.kind === 'drink' || item.foodItemKey === 'murky_water' || lbl.includes('water') || lbl.includes('tea')) {
      const mat = lbl.includes('murky') || lbl.includes('dirty') ? this.murkyGreen : this.waterBlue;
      const body = new THREE.Mesh(this.bottleGeo, mat);
      body.position.y = 0.105;
      const neck = new THREE.Mesh(this.bottleNeckGeo, mat);
      neck.position.y = 0.22;
      const cap = new THREE.Mesh(this.canRimGeo, this.tinSteel);
      cap.scale.set(0.35, 1.2, 0.35); cap.position.y = 0.26;
      visual.add(body, neck, cap);
    } else if (item.kind === 'medkit') {
      if (lbl.includes('pill') || lbl.includes('antibiotic') || lbl.includes('pain') || lbl.includes('charcoal') || lbl.includes('ki')) {
        const bottle = new THREE.Mesh(this.canGeo, this.pillOrange);
        bottle.scale.set(0.75, 1.15, 0.75); bottle.position.y = 0.07;
        const cap = new THREE.Mesh(this.canRimGeo, this.clothWhite);
        cap.scale.set(0.75, 1.2, 0.75); cap.position.y = 0.14;
        visual.add(bottle, cap);
      } else {
        const bag = new THREE.Mesh(this.medkitGeo, this.medRed);
        bag.position.y = 0.055;
        const strapL = new THREE.Mesh(this.medStrapGeo, this.tacticPolymer);
        strapL.position.set(-0.075, 0.056, 0);
        const strapR = strapL.clone(); strapR.position.x = 0.075;
        const handle = new THREE.Mesh(this.handleGeo, this.tacticPolymer);
        handle.position.set(0, 0.12, 0);
        visual.add(bag, strapL, strapR, handle);
      }
    } else if (item.kind === 'bandage') {
      const roll = new THREE.Mesh(this.bandageGeo, this.clothWhite);
      roll.position.set(0, 0.062, 0);
      const core = new THREE.Mesh(this.bandageCoreGeo, this.rationTan);
      core.position.set(0, 0.062, 0);
      visual.add(roll, core);
    } else if (item.kind === 'ration') {
      if (lbl.includes('lion')) {
        const puff = new THREE.Mesh(this.helmetGeo, this.clothWhite);
        puff.scale.set(0.65, 0.9, 0.65); puff.position.set(0, 0.02, 0);
        const tuft = new THREE.Mesh(this.helmetGeo, this.rationTan);
        tuft.scale.set(0.4, 0.55, 0.4); tuft.position.set(0.05, 0.04, 0.02);
        visual.add(puff, tuft);
      } else if (lbl.includes('reishi')) {
        const fan = new THREE.Mesh(this.drumGeo, this.medRed);
        fan.rotation.x = Math.PI / 2; fan.scale.set(1.5, 0.45, 1.15); fan.position.set(0, 0.06, 0);
        const rim = new THREE.Mesh(this.canRimGeo, this.pillOrange);
        rim.scale.set(1.3, 0.8, 1.0); rim.position.set(0.01, 0.055, 0);
        const stem = new THREE.Mesh(this.boltGeo, this.bakeliteRed);
        stem.position.set(-0.04, 0.03, 0);
        visual.add(fan, rim, stem);
      } else if (lbl.includes('amanita')) {
        const stem = new THREE.Mesh(this.boltGeo, this.clothWhite);
        stem.scale.set(1.3, 1.6, 1.3); stem.position.set(0, 0.04, 0);
        const cap = new THREE.Mesh(this.helmetGeo, this.medRed);
        cap.scale.set(0.75, 0.6, 0.75); cap.position.set(0, 0.075, 0);
        const spot = new THREE.Mesh(this.boltGeo, this.clothWhite);
        spot.scale.set(0.55, 0.35, 0.55); spot.position.set(0.03, 0.135, 0.02);
        visual.add(stem, cap, spot);
      } else if (lbl.includes('mushroom') || lbl.includes('cap')) {
        const stem = new THREE.Mesh(this.boltGeo, this.rationTan);
        stem.scale.set(0.9, 1.5, 0.9); stem.position.set(0, 0.04, 0);
        const cap = new THREE.Mesh(this.helmetGeo, this.brassMat);
        cap.scale.set(0.55, 0.45, 0.55); cap.position.set(0, 0.072, 0);
        visual.add(stem, cap);
      } else if (lbl.includes('berr')) {
        const pouch = new THREE.Mesh(this.rationPackGeo, this.berryMat);
        pouch.scale.set(0.7, 1.2, 0.85); pouch.position.y = 0.04;
        visual.add(pouch);
      } else {
        const can = new THREE.Mesh(this.canGeo, this.rationLabel);
        can.position.set(-0.05, 0.06, 0.02);
        const rimTop = new THREE.Mesh(this.canRimGeo, this.tinSteel);
        rimTop.position.set(-0.05, 0.118, 0.02);
        const rimBot = new THREE.Mesh(this.canRimGeo, this.tinSteel);
        rimBot.position.set(-0.05, 0.008, 0.02);
        const pack = new THREE.Mesh(this.rationPackGeo, this.rationTan);
        pack.scale.set(0.66, 0.9, 0.8); pack.position.set(0.075, 0.03, -0.02); pack.rotation.y = 0.32;
        visual.add(can, rimTop, rimBot, pack);
      }
    } else if (item.kind === 'melee' || item.kind === 'tool' || item.meleeId) {
      const mId = item.meleeId ?? '';
      if (mId === 'wooden_spear' || lbl.includes('spear') || lbl.includes('pitchfork') || lbl.includes('halberd')) {
        const shaft = new THREE.Mesh(this.shaftGeo, this.walnutWood);
        shaft.scale.set(0.85, 0.85, 2.05);
        shaft.position.set(0, 0.032, 0);
        const lash = new THREE.Mesh(this.canRimGeo, this.rationTan);
        lash.rotation.x = Math.PI / 2;
        lash.scale.set(0.36, 1.8, 0.36);
        lash.position.set(0, 0.032, -0.56);
        const tip = new THREE.Mesh(this.bottleNeckGeo, this.tinSteel);
        tip.rotation.x = -Math.PI / 2;
        tip.scale.set(1.2, 2.4, 0.45);
        tip.position.set(0, 0.032, -0.64);
        visual.add(shaft, lash, tip);
      } else if (mId === 'crowbar' || lbl.includes('crowbar')) {
        const bar = new THREE.Mesh(this.shaftGeo, this.medRed);
        bar.scale.set(0.75, 0.75, 1.05);
        bar.position.set(0, 0.03, 0);
        const hook = new THREE.Mesh(this.panHandleGeo, this.tinSteel);
        hook.scale.set(1.1, 1.2, 0.65);
        hook.rotation.y = 0.6;
        hook.position.set(0.03, 0.03, -0.31);
        visual.add(bar, hook);
      } else if (mId === 'fire_axe' || mId === 'hatchet' || mId === 'stone_hatchet' || lbl.includes('axe') || lbl.includes('hatchet')) {
        const isBig = mId === 'fire_axe';
        const shaft = new THREE.Mesh(this.shaftGeo, mId === 'fire_axe' ? this.pillOrange : this.walnutWood);
        shaft.scale.set(0.9, 0.9, isBig ? 1.35 : 0.78);
        shaft.position.set(0, 0.032, 0);
        const blade = new THREE.Mesh(this.scrapGeo, mId === 'fire_axe' ? this.medRed : mId === 'stone_hatchet' ? this.castIron : this.tinSteel);
        blade.scale.set(0.62, 1.0, 0.9);
        blade.position.set(0.075, 0.032, isBig ? -0.32 : -0.18);
        visual.add(shaft, blade);
      } else if (mId === 'machete' || mId === 'stone_knife' || lbl.includes('machete') || lbl.includes('knife')) {
        const isKnife = mId === 'stone_knife' || lbl.includes('knife');
        const grip = new THREE.Mesh(this.shaftGeo, this.walnutWood);
        grip.scale.set(0.95, 0.95, isKnife ? 0.24 : 0.3);
        grip.position.set(0, 0.028, 0.14);
        const blade = new THREE.Mesh(this.scrapGeo, isKnife ? this.castIron : this.tinSteel);
        blade.scale.set(0.24, 0.45, isKnife ? 1.25 : 2.7);
        blade.position.set(0, 0.028, isKnife ? -0.02 : -0.12);
        visual.add(grip, blade);
      } else if (mId === 'spiked_bat' || lbl.includes('bat')) {
        const bat = new THREE.Mesh(this.bottleGeo, this.walnutWood);
        bat.rotation.x = Math.PI / 2;
        bat.scale.set(0.58, 3.2, 0.58);
        bat.position.set(0, 0.036, 0);
        const spike = new THREE.Mesh(this.boltGeo, this.tinSteel);
        spike.rotation.z = Math.PI / 2;
        spike.scale.set(0.55, 2.2, 0.55);
        spike.position.set(0, 0.036, -0.22);
        visual.add(bat, spike);
      } else if (mId === 'pickaxe' || mId === 'stone_pickaxe' || lbl.includes('pickaxe')) {
        const shaft = new THREE.Mesh(this.shaftGeo, this.walnutWood);
        shaft.scale.set(0.9, 0.9, 1.3);
        shaft.position.set(0, 0.032, 0);
        const pick = new THREE.Mesh(this.panHandleGeo, mId === 'stone_pickaxe' ? this.castIron : this.tinSteel);
        pick.rotation.y = Math.PI / 2;
        pick.scale.set(1.2, 1.5, 2.0);
        pick.position.set(0, 0.032, -0.3);
        visual.add(shaft, pick);
      } else if (mId === 'shovel' || lbl.includes('shovel')) {
        const shaft = new THREE.Mesh(this.shaftGeo, this.walnutWood);
        shaft.scale.set(0.85, 0.85, 1.5);
        shaft.position.set(0, 0.032, 0.05);
        const spade = new THREE.Mesh(this.scrapGeo, this.castIron);
        spade.scale.set(0.9, 0.45, 1.35);
        spade.position.set(0, 0.025, -0.44);
        visual.add(shaft, spade);
      } else if (mId === 'handsaw' || lbl.includes('saw')) {
        const handle = new THREE.Mesh(this.scrapGeo, this.walnutWood);
        handle.scale.set(0.45, 0.9, 0.8);
        handle.position.set(0.01, 0.032, 0.16);
        const blade = new THREE.Mesh(this.scrapGeo, this.tinSteel);
        blade.scale.set(0.42, 0.25, 2.4);
        blade.position.set(0, 0.025, -0.08);
        visual.add(handle, blade);
      } else {
        const shaft = new THREE.Mesh(this.shaftGeo, this.walnutWood);
        shaft.position.y = 0.035;
        const head = new THREE.Mesh(this.scrapGeo, this.tinSteel);
        head.scale.set(0.85, 1.15, 0.6); head.position.set(0, 0.04, -0.24);
        visual.add(shaft, head);
      }
    } else if (item.kind === 'light' || lbl.includes('flashlight') || lbl.includes('torch')) {
      const body = new THREE.Mesh(this.scopeGeo, this.castIron);
      body.scale.set(1.25, 1.25, 1.05); body.position.y = 0.03;
      const bezel = new THREE.Mesh(this.canRimGeo, this.tinSteel);
      bezel.rotation.x = Math.PI / 2; bezel.scale.set(0.45, 0.85, 0.45); bezel.position.set(0, 0.03, 0.11);
      visual.add(body, bezel);
    } else if (item.kind === 'gear' || lbl.includes('bedroll') || lbl.includes('suit') || lbl.includes('pack') || lbl.includes('liner') || lbl.includes('helmet')) {
      if (lbl.includes('helmet') || lbl.includes('hat')) {
        const dome = new THREE.Mesh(this.helmetGeo, lbl.includes('hard') ? this.pillOrange : this.ammoOlive);
        dome.position.y = 0.015;
        visual.add(dome);
      } else {
        const bundle = new THREE.Mesh(this.rationPackGeo, lbl.includes('hazmat') ? this.pillOrange : this.ammoOlive);
        bundle.scale.set(1.25, 1.35, 1.1); bundle.position.set(0, 0.05, 0);
        const strap1 = new THREE.Mesh(this.medStrapGeo, this.walnutWood);
        strap1.position.set(-0.08, 0.05, 0);
        const strap2 = strap1.clone(); strap2.position.x = 0.08;
        visual.add(bundle, strap1, strap2);
      }
    } else if (item.expansionItemId?.includes('compass') || item.expansionItemId?.includes('geiger') || lbl.includes('compass') || lbl.includes('charm') || lbl.includes('locket') || lbl.includes('watch')) {
      const disc = new THREE.Mesh(this.canGeo, this.brassMat);
      disc.scale.set(0.75, 0.35, 0.75); disc.position.set(0, 0.03, 0);
      const dial = new THREE.Mesh(this.canRimGeo, this.tinSteel);
      dial.scale.set(0.68, 0.5, 0.68); dial.position.set(0, 0.05, 0);
      visual.add(disc, dial);
    } else if (item.kind === 'block') {
      const mat =
        lbl.includes('log') || lbl.includes('pine') || lbl.includes('plank') || lbl.includes('wood') || lbl.includes('cedar') || lbl.includes('birch') || lbl.includes('spruce') || lbl.includes('lumber') || lbl.includes('aspen')
          ? this.walnutWood
          : lbl.includes('iron') || lbl.includes('steel') || lbl.includes('metal') || lbl.includes('tin') || lbl.includes('scrap')
            ? this.tinSteel
            : lbl.includes('copper') || lbl.includes('gold') || lbl.includes('brass') || lbl.includes('sand') || lbl.includes('clay')
              ? this.brassMat
              : lbl.includes('brick') || lbl.includes('hematite') || lbl.includes('red')
                ? this.bakeliteRed
                : lbl.includes('leaf') || lbl.includes('needle') || lbl.includes('grass') || lbl.includes('moss') || lbl.includes('cactus') || lbl.includes('berry')
                  ? this.ammoOlive
                  : this.castIron;
      const cube = new THREE.Mesh(this.scrapGeo, mat);
      const isLog = lbl.includes('log');
      if (isLog) {
        cube.scale.set(1.15, 2.4, 1.15);
        cube.position.y = 0.08;
        cube.rotation.z = Math.PI * 0.5;
      } else {
        cube.scale.set(1.35, 3.6, 1.35);
        cube.position.y = 0.09;
      }
      visual.add(cube);
    } else if (item.kind === 'material') {
      const mat =
        lbl.includes('wood') || lbl.includes('lumber') || lbl.includes('pine') || lbl.includes('plank')
          ? this.walnutWood
          : lbl.includes('brass') || lbl.includes('gold') || lbl.includes('copper')
            ? this.brassMat
            : lbl.includes('cloth') || lbl.includes('leather') || lbl.includes('rope')
              ? this.rationTan
              : lbl.includes('brick') || lbl.includes('clay')
                ? this.bakeliteRed
                : lbl.includes('fuel') || lbl.includes('gas') || lbl.includes('oil')
                  ? this.medRed
                  : this.tinSteel;
      const isFuel = lbl.includes('fuel') || lbl.includes('gas') || lbl.includes('jerry');
      if (isFuel) {
        const can = new THREE.Mesh(this.rationPackGeo, this.medRed);
        can.scale.set(0.75, 2.8, 1.15); can.position.y = 0.09;
        const spout = new THREE.Mesh(this.canRimGeo, this.brassMat);
        spout.scale.set(0.4, 1.4, 0.4); spout.position.set(0.03, 0.19, 0.04);
        visual.add(can, spout);
      } else {
        const block = new THREE.Mesh(this.scrapGeo, mat);
        block.scale.set(0.95, 2.2, 0.85); block.position.y = 0.04;
        const top = new THREE.Mesh(this.scrapGeo, mat);
        top.scale.set(0.88, 1.8, 0.72); top.position.set(0.02, 0.09, -0.01); top.rotation.y = 0.25;
        visual.add(block, top);
      }
    } else if (lbl.includes('lantern') || lbl.includes('lamp')) {
      const base = new THREE.Mesh(this.canGeo, this.castIron);
      base.scale.set(1.0, 0.65, 1.0); base.position.y = 0.04;
      const glass = new THREE.Mesh(this.bottleGeo, this.pillOrange);
      glass.scale.set(0.92, 0.62, 0.92); glass.position.y = 0.125;
      const cap = new THREE.Mesh(this.canRimGeo, this.castIron);
      cap.scale.set(1.05, 1.2, 1.05); cap.position.y = 0.2;
      visual.add(base, glass, cap);
    } else if (lbl.includes('binocular') || lbl.includes('radio') || lbl.includes('battery') || lbl.includes('circuit')) {
      const body = new THREE.Mesh(this.rationPackGeo, this.tacticPolymer);
      body.scale.set(0.9, 1.2, 0.9); body.position.y = 0.04;
      const lensA = new THREE.Mesh(this.canRimGeo, this.lensMat);
      lensA.rotation.x = Math.PI / 2; lensA.scale.set(0.45, 0.8, 0.45); lensA.position.set(-0.045, 0.045, 0.08);
      const lensB = lensA.clone(); lensB.position.x = 0.045;
      visual.add(body, lensA, lensB);
    } else if (lbl.includes('wall') || lbl.includes('block') || lbl.includes('slab') || lbl.includes('brick') || lbl.includes('concrete') || lbl.includes('log') || lbl.includes('siding') || lbl.includes('plank') || item.expansionItemId?.startsWith('blk_')) {
      // Crisp half-voxel miniature block ground model for placed/dropped building blocks
      const blkMat = lbl.includes('wood') || lbl.includes('pine') || lbl.includes('cedar') || lbl.includes('log') || lbl.includes('plank')
        ? this.walnutWood
        : lbl.includes('brick')
          ? this.bakeliteRed
          : lbl.includes('steel') || lbl.includes('iron') || lbl.includes('tin') || lbl.includes('vault')
            ? this.tinSteel
            : lbl.includes('sand') || lbl.includes('adobe') || lbl.includes('mud')
              ? this.rationTan
              : this.rustSteel;
      const cube = new THREE.Mesh(this.ammoBoxGeo, blkMat);
      cube.scale.set(0.86, 1.55, 1.48);
      cube.position.y = 0.115;
      visual.add(cube);
    } else if (item.expansionItemId?.startsWith('wpn_') || lbl.includes('rifle') || lbl.includes('shotgun') || lbl.includes('pistol') || lbl.includes('musket') || lbl.includes('revolver')) {
      const stock = new THREE.Mesh(this.stockGeo, this.walnutWood);
      stock.position.set(0, 0.05, 0.16);
      const barrel = new THREE.Mesh(this.barrelGeo, this.bluedSteel);
      barrel.position.set(0, 0.08, -0.14);
      visual.add(stock, barrel);
      visual.rotation.z = Math.PI * 0.42;
      visual.position.y = 0.04;
    } else if (item.kind === 'scrap' && (lbl.includes('cloth') || lbl.includes('rag') || lbl.includes('fabric'))) {
      const bundle = new THREE.Mesh(this.rationPackGeo, this.clothWhite);
      bundle.scale.set(0.95, 0.9, 0.9); bundle.position.y = 0.035;
      visual.add(bundle);
    } else {
      const p1 = new THREE.Mesh(this.scrapGeo, this.rustSteel);
      p1.position.set(0, 0.018, 0); p1.rotation.y = 0.18;
      const p2 = new THREE.Mesh(this.scrapGeo, this.bluedSteel);
      p2.scale.set(0.72, 1.0, 0.65); p2.position.set(0.04, 0.045, -0.03); p2.rotation.set(0.06, -0.5, 0.08);
      const bolt1 = new THREE.Mesh(this.boltGeo, this.brassMat);
      bolt1.position.set(-0.06, 0.045, 0.04); bolt1.rotation.z = Math.PI * 0.48;
      visual.add(p1, p2, bolt1);
    }

    const ring = new THREE.Mesh(this.ringGeo, this.ringMat);
    ring.position.y = 0.02;
    root.add(ring);

    root.position.set(item.x, item.y, item.z);
    root.rotation.y = item.yaw;
    this.parentGroup.add(root);

    return { root, ring, baseY: item.y };
  }

  sync(items: WorldLootItem[], playerX: number, playerZ: number, timeSec: number, showRings = true): void {
    const activeIds = this.activeIdsScratch;
    activeIds.clear();
    const pulse = 0.92 + Math.sin(timeSec * 3.0) * 0.12;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.pickedUp) continue;
      activeIds.add(item.id);
      let node = this.nodes.get(item.id);
      if (!node) {
        node = this.buildNode(item);
        this.nodes.set(item.id, node);
      }
      const dx = item.x - playerX;
      const dz = item.z - playerZ;
      const distSq = dx * dx + dz * dz;
      const vis = distSq < 68 * 68;
      if (node.root.visible !== vis) node.root.visible = vis;
      if (vis) {
        const showRing = showRings;
        if (node.ring.visible !== showRing) node.ring.visible = showRing;
        if (showRing) node.ring.scale.setScalar(pulse);
      }
    }

    for (const [id, node] of this.nodes.entries()) {
      if (!activeIds.has(id)) {
        this.parentGroup.remove(node.root);
        this.nodes.delete(id);
      }
    }
  }

  dispose(): void {
    this.stockGeo.dispose(); this.barrelGeo.dispose(); this.scopeGeo.dispose(); this.magGeo.dispose();
    this.pistolGripGeo.dispose(); this.pistolSlideGeo.dispose(); this.ammoBoxGeo.dispose(); this.ammoLidGeo.dispose();
    this.handleGeo.dispose(); this.medkitGeo.dispose(); this.medStrapGeo.dispose(); this.bandageGeo.dispose();
    this.bandageCoreGeo.dispose(); this.canGeo.dispose(); this.canRimGeo.dispose(); this.bottleGeo.dispose();
    this.bottleNeckGeo.dispose(); this.rationPackGeo.dispose(); this.steakGeo.dispose(); this.potGeo.dispose();
    this.panGeo.dispose(); this.panHandleGeo.dispose(); this.scrapGeo.dispose(); this.boltGeo.dispose();
    this.shaftGeo.dispose(); this.helmetGeo.dispose(); this.drumGeo.dispose(); this.ringGeo.dispose();
    for (const t of this.textures) t.dispose();
    for (const m of this.mats) m.dispose();
    this.nodes.clear();
  }
}

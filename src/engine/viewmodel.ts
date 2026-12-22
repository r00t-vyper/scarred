/**
 * Physical First-Person Arms-on-Guns, Tools, Bow, Ladder, Swimming & Off-Hand Light Viewmodel Rig
 *
 * - Crisp 16x16 pixel-art procedural textures on steel, walnut, olive polymer, sleeves & leather gloves.
 * - Uses the SAME first-person survival arm/sleeve/glove model from swimming/ladder climbing,
 *   ergonomically positioned holding EVERY firearm, bow, melee tool, block, and empty hand!
 * - Supports all 13 hero weapons + all 9 melee/tools (Empty Hand, Crowbar, Hatchet, Fire Axe,
 *   Spiked Bat, Machete, Pickaxe, Shovel, Handsaw) + Build Block (8x14 112-tile atlas) + Medkit + Bicycle.
 * - Animations: Sprint low-ready, Hold-to-charge cleave, Bow draw + arrow pullback, Handsaw rhythmic
 *   push-pull sawing, Multi-stage reload, Alternating ladder climb, Breaststroke swim, and [L] off-hand light.
 */

import * as THREE from 'three';
import { HandheldLightId } from '../sim/progression';
import { AttachmentSlot, WeaponAttachmentLoadout } from '../sim/attachments';
import { NetGearSignature } from '../sim/gearRegistry';
import { makeGearPatternTex, resolveEquippedClothingSpecs } from './playerRig';
import { ATLAS_COLS, ATLAS_ROWS } from './voxelMesher';
import {
  applyWeaponTreeUVs,
  buildAttachmentMeshGroup,
  buildNewFirearmModels,
  upgradeOriginalFirearmsDetail,
  WeaponMaterialBank,
} from './weaponModels';
import { BillboardMuzzleFlash } from './muzzleFlashPool';

const _vmZAxis = new THREE.Vector3(0, 0, 1);
const _vmYAxis = new THREE.Vector3(0, 1, 0);
const _vmBandDir = new THREE.Vector3();

export type HotbarSlotMode =
  | 'empty_hand'
  | 'rifle_3006'
  | 'carbine_300blk'
  | 'shotgun_12ga'
  | 'lever_3030'
  | 'revolver_357'
  | 'revolver_44mag'
  | 'revolver_45_wheelgun'
  | 'revolver_22_kit'
  | 'carbine_556'
  | 'pistol_9mm'
  | 'mp5_smg'
  | 'dbl_12ga'
  | 'trail_22lr'
  | 'trench_1897'
  | 'akm_762'
  | 'hunting_bow'
  | 'slingshot'
  | 'slingshot_pro'
  | 'm24_sniper'
  | 'barrett_50'
  | 'svd_dragunov'
  | 'mk14_ebr'
  | 'scar_h'
  | 'aug_a3'
  | 'famas_f1'
  | 'galil_ace'
  | 'sks_classic'
  | 'p90_pdw'
  | 'vector_45'
  | 'ump45_smg'
  | 'uzi_micro'
  | 'saiga_12'
  | 'benelli_m4'
  | 'ksg_12'
  | 'pistol_1911'
  | 'deagle_50'
  | 'mac10_9mm'
  | 'crossbow_tac'
  | 'crowbar'
  | 'hatchet'
  | 'fire_axe'
  | 'spiked_bat'
  | 'machete'
  | 'pickaxe'
  | 'shovel'
  | 'handsaw'
  | 'stone_knife'
  | 'stone_hatchet'
  | 'stone_pickaxe'
  | 'wooden_spear'
  | 'copper_pipe_club'
  | 'copper_blade'
  | 'pipe_shotgun'
  | 'pipe_smg'
  | 'vault_carbine'
  | 'vault_pdw'
  | 'axe'
  | 'build'
  | 'medkit'
  | 'bicycle'
  | 'moped'
  | 'kayak';

interface ArmGripPose {
  rightPos: [number, number, number];
  rightRot: [number, number, number];
  leftPos: [number, number, number];
  leftRot: [number, number, number];
  leftVisible: boolean;
  adsY: number;
}

interface WeaponSocketSpec {
  muzzleZ: number;
  muzzleY: number;
  optic?: [number, number, number];
  muzzle?: [number, number, number];
  underbarrel?: [number, number, number];
  rail?: [number, number, number];
  mag?: [number, number, number];
  stock?: [number, number, number];
}

function makePixelMatTex(baseHex: number, accentHex: number, pattern: 'steel' | 'wood' | 'cloth' | 'skin' | 'glove'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (ctx) {
    const br = (baseHex >> 16) & 255;
    const bg = (baseHex >> 8) & 255;
    const bb = baseHex & 255;
    const ar = (accentHex >> 16) & 255;
    const ag = (accentHex >> 8) & 255;
    const ab = accentHex & 255;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const h = (((x * 73 + y * 139) ^ (x * y * 17)) & 31) / 31;
        let mix = 0;
        if (pattern === 'wood') {
          mix = ((y + Math.floor(Math.sin(x * 0.6) * 2)) % 4 === 0) ? 0.42 : h * 0.18;
        } else if (pattern === 'cloth') {
          mix = ((x + y) % 2 === 0 ? 0.14 : 0.04) + h * 0.1;
        } else if (pattern === 'steel') {
          mix = (y % 5 === 0 ? 0.25 : 0) + (h > 0.85 ? 0.35 : h * 0.14);
        } else if (pattern === 'glove') {
          mix = (y === 4 || y === 11) ? 0.38 : h * 0.18;
        } else {
          mix = h * 0.14;
        }
        const r = Math.min(255, Math.max(0, Math.round(br * (1 - mix) + ar * mix + (h - 0.5) * 14)));
        const g = Math.min(255, Math.max(0, Math.round(bg * (1 - mix) + ag * mix + (h - 0.5) * 14)));
        const b = Math.min(255, Math.max(0, Math.round(bb * (1 - mix) + ab * mix + (h - 0.5) * 14)));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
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
  return tex;
}

export interface ViewmodelUpdateParams {
  dt: number;
  ads: boolean;
  wallDistanceM: number;
  bobOffsetX: number;
  bobOffsetY: number;
  bobRoll: number;
  heartRateBpm: number;
  leanAmount: number;
  timeSec: number;
  isSwimming: boolean;
  swimPhase: number;
  onLadder?: boolean;
  ladderPhase?: number;
  isSprinting?: boolean;
  reloadAlpha?: number; // 0..1 during reload
  chargeAlpha?: number; // 0..1 during melee heavy charge
  bowDrawAlpha?: number; // 0..1 during bow draw
  sawingActive?: boolean;
  miningActive?: boolean;
  activeLight?: HandheldLightId;
  lightOn?: boolean;
  scopedHideViewmodel?: boolean;
  /** Rider head look offset (rad) while on bicycle so handlebars stay locked to frame! */
  bikeHeadYawOffset?: number;
  /** Bicycle steering angle (-1..+1) for handlebar turn */
  bikeSteerAngle?: number;
  /** Kayak paddle stroke phase (rad) for alternating arm + double-blade animation */
  kayakPaddlePhase?: number;
  /** Kayak steering turn input (-1..+1) */
  kayakSteerAngle?: number;
  /** Shows 3D field wristwatch strapped on left wrist */
  watchEquipped?: boolean;
  /** Subtle mouse/look inertia deltas (rad) for realistic weapon sway */
  lookDeltaYaw?: number;
  lookDeltaPitch?: number;
  /** Player horizontal speed (m/s) for non-linear Lissajous stride inertia */
  moveSpeedMs?: number;
  /** Vertical landing dip velocity impact (0..1) */
  landingDip?: number;
  /** Injured-arm/cold/sickness sway tremor multiplier (>=1) */
  armTremor?: number;
  /** Active laser color (0xff2828 or 0x2cff6e) if laser attachment mounted */
  laserColor?: number | null;
  /** Distance to surface/target hit for laser dot placement */
  laserDistM?: number;
  /** Dynamic ADS speed multiplier from attachments */
  adsSpeedMult?: number;
  /** 0..1 animation progress during L4D2 weapon shove */
  shovePhase?: number;
  /** 0..1 progress while holding LMB/RT to eat/drink */
  eatProgress?: number;
  /** Food prop silhouette while equipped/eating */
  foodPropKind?: 'none' | 'can' | 'bottle' | 'food';
}

export class ViewmodelRig {
  readonly root = new THREE.Group();
  private readonly weaponPivot = new THREE.Group();
  private readonly swimHandsGroup = new THREE.Group();
  private readonly leftSwimArm: THREE.Group;
  private readonly rightSwimArm: THREE.Group;
  private readonly leftGripArm: THREE.Group;
  private readonly rightGripArm: THREE.Group;
  private readonly offhandLightGroup = new THREE.Group();
  private readonly lightBodyMesh: THREE.Mesh;
  private readonly lightTipMesh: THREE.Mesh;
  private readonly muzzleFlash: BillboardMuzzleFlash;
  private readonly teamArmbandMat: THREE.MeshStandardMaterial;
  private readonly teamArmbands: THREE.Mesh[] = [];
  private readonly laserBeam: THREE.Mesh;
  private readonly bowArrowGroup = new THREE.Group();
  private readonly wristWatchGroup = new THREE.Group();
  private readonly attachmentMountGroup = new THREE.Group();

  // Dynamic mechanical moving parts per weapon for authentic cycling!
  private boltHandle?: THREE.Object3D;
  private pumpForend?: THREE.Object3D;
  private trenchPumpForend?: THREE.Object3D;
  private leverLoop?: THREE.Object3D;
  private revolverCyl?: THREE.Object3D;
  private readonly revolverCyls: Partial<Record<HotbarSlotMode, THREE.Object3D>> = {};
  private pistolSlide?: THREE.Object3D;
  private bowTopLimb?: THREE.Object3D;
  private bowBotLimb?: THREE.Object3D;
  private bowTopCam?: THREE.Object3D;
  private bowBotCam?: THREE.Object3D;
  private bowStringTop?: THREE.Mesh;
  private bowStringBot?: THREE.Mesh;
  private bowCableTop?: THREE.Mesh;
  private bowCableBot?: THREE.Mesh;
  private bowStringMat?: THREE.MeshStandardMaterial;
  private slingshotBandL?: THREE.Mesh;
  private slingshotBandR?: THREE.Mesh;
  private slingshotPouch?: THREE.Mesh;
  private slingshotRock?: THREE.Mesh;
  private slingshotProBandL?: THREE.Mesh;
  private slingshotProBandR?: THREE.Mesh;
  private slingshotProPouch?: THREE.Mesh;
  private slingshotProRock?: THREE.Mesh;

  private readonly models: Record<HotbarSlotMode, THREE.Group>;
  private readonly armPoses: Record<HotbarSlotMode, ArmGripPose>;
  private readonly weaponSockets: Partial<Record<HotbarSlotMode, WeaponSocketSpec>> = {};
  private readonly buildCube: THREE.Mesh;
  private readonly buildCubeMat: THREE.MeshStandardMaterial;
  private activeMode: HotbarSlotMode = 'crowbar';
  private activeAttachmentsKey = '';
  private activeAttachments: WeaponAttachmentLoadout = {};

  private readonly sleeveMat: THREE.MeshStandardMaterial;
  private readonly cuffMat: THREE.MeshStandardMaterial;
  private readonly gloveMat: THREE.MeshStandardMaterial;
  private lastClothingKey = '';
  private dynamicClothingTexs: THREE.Texture[] = [];

  private readonly attMats: WeaponMaterialBank;

  private adsAlpha = 0;
  private coverTuck = 0;
  private swimAlpha = 0;
  private ladderAlpha = 0;
  private sprintAlpha = 0;
  private recoilZ = 0;
  private recoilPitch = 0;
  private recoilRoll = 0;
  private actionCycleAlpha = 0;
  private swayX = 0;
  private swayY = 0;
  private swayVelX = 0;
  private swayVelY = 0;
  private bobLissajousPhase = 0;
  private smoothLandDip = 0;
  private smoothLandVel = 0;
  private swingAlpha = 0;
  private swingHeavy = false;
  private muzzleFlashTimer = 0;
  private lastActionCycleSpeed = 7.2;
  private switchPhase: 'idle' | 'drop' | 'rise' = 'idle';
  private switchTimer = 0;
  private switchPendingMode: HotbarSlotMode | null = null;
  private readonly switchDropDur = 0.085;
  private readonly switchRiseDur = 0.145;
  private sawPhase = 0;
  private minePhase = 0;
  private drawDelayTimer = 0;
  private wasInHandsMode = false;

  constructor() {
    this.root.add(this.weaponPivot);
    this.root.add(this.swimHandsGroup);
    this.root.add(this.offhandLightGroup);

    const steelTex = makePixelMatTex(0x3a4048, 0x22262c, 'steel');
    const darkSteelTex = makePixelMatTex(0x272b30, 0x15181c, 'steel');
    const walnutTex = makePixelMatTex(0x72492b, 0x4b2e18, 'wood');
    const hickoryTex = makePixelMatTex(0x98724b, 0x6b4c2f, 'wood');
    const oliveTex = makePixelMatTex(0x525d43, 0x38402e, 'cloth');
    const sleeveTex = makePixelMatTex(0x555f4a, 0x3b4434, 'cloth');
    const gloveTex = makePixelMatTex(0x47382c, 0x2c2119, 'glove');
    const skinTex = makePixelMatTex(0xc89e7c, 0xa87e5e, 'skin');
    const crowbarTex = makePixelMatTex(0x8c3a30, 0x45221e, 'steel');

    const bluedSteel = new THREE.MeshStandardMaterial({ map: steelTex, roughness: 0.44, metalness: 0.42 });
    const darkSteel = new THREE.MeshStandardMaterial({ map: darkSteelTex, roughness: 0.4, metalness: 0.5 });
    const matteAlloy = new THREE.MeshStandardMaterial({ map: steelTex, color: 0x8f948e, roughness: 0.52, metalness: 0.3 });
    const walnutWood = new THREE.MeshStandardMaterial({ map: walnutTex, roughness: 0.72, metalness: 0.04 });
    const hickoryWood = new THREE.MeshStandardMaterial({ map: hickoryTex, roughness: 0.78, metalness: 0.02 });
    const brassAccent = new THREE.MeshStandardMaterial({ color: 0xc9a354, roughness: 0.34, metalness: 0.58 });
    // Real see-through anti-reflective coated optic glass (previously opaque solid blue!)
    const lensGlass = new THREE.MeshStandardMaterial({
      color: 0x3b8ea5,
      emissive: 0x0c2430,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.65,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const oliveCrate = new THREE.MeshStandardMaterial({ map: oliveTex, roughness: 0.82, metalness: 0.06 });
    const medCloth = new THREE.MeshStandardMaterial({ color: 0x9c4236, roughness: 0.85, metalness: 0.04 });
    const crowbarRed = new THREE.MeshStandardMaterial({ map: crowbarTex, roughness: 0.46, metalness: 0.45 });
    const sleeveMat = new THREE.MeshStandardMaterial({ map: sleeveTex, roughness: 0.88, metalness: 0.02 });
    const cuffMat = new THREE.MeshStandardMaterial({ map: oliveTex.clone(), roughness: 0.84, metalness: 0.04 });
    cuffMat.map!.needsUpdate = true;
    const gloveMat = new THREE.MeshStandardMaterial({ map: gloveTex, roughness: 0.82, metalness: 0.04 });
    this.sleeveMat = sleeveMat;
    this.cuffMat = cuffMat;
    this.gloveMat = gloveMat;
    const skinMat = new THREE.MeshStandardMaterial({ map: skinTex, roughness: 0.78, metalness: 0.02 });
    const redDotMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    const greenDotMat = new THREE.MeshBasicMaterial({ color: 0x3dff7d });
    const orangeOilMat = new THREE.MeshStandardMaterial({ map: makePixelMatTex(0xb85e2a, 0x8a4218, 'steel'), roughness: 0.42, metalness: 0.35 });
    const camoMat = new THREE.MeshStandardMaterial({ map: makePixelMatTex(0x646e50, 0x484f3a, 'cloth'), roughness: 0.9, metalness: 0.02 });
    const boreDark = new THREE.MeshBasicMaterial({ color: 0x0b0c0d });

    const stainlessMat = new THREE.MeshStandardMaterial({ map: makePixelMatTex(0xc6cdd4, 0x9aa3ad, 'steel'), roughness: 0.24, metalness: 0.78 });
    const fdeTanMat = new THREE.MeshStandardMaterial({ map: makePixelMatTex(0xa8926d, 0x826f4f, 'cloth'), roughness: 0.74, metalness: 0.08 });
    const bakeliteMat = new THREE.MeshStandardMaterial({ map: makePixelMatTex(0x9b4d23, 0x6b2f13, 'wood'), roughness: 0.52, metalness: 0.08 });
    const polymerMat = new THREE.MeshStandardMaterial({ map: makePixelMatTex(0x2d3034, 0x1e2024, 'cloth'), roughness: 0.78, metalness: 0.08 });
    const amberGlowMat = new THREE.MeshBasicMaterial({ color: 0xffaa2a });
    const cyanOledMat = new THREE.MeshBasicMaterial({ color: 0x3ef0ff });

    this.attMats = {
      steel: bluedSteel,
      dark: darkSteel,
      alloy: matteAlloy,
      stainless: stainlessMat,
      walnut: walnutWood,
      hickory: hickoryWood,
      brass: brassAccent,
      olive: oliveCrate,
      fdeTan: fdeTanMat,
      bakelite: bakeliteMat,
      polymer: polymerMat,
      camo: camoMat,
      orangeOil: orangeOilMat,
      leather: walnutWood,
      glass: lensGlass,
      redDot: redDotMat,
      greenDot: greenDotMat,
      amberGlow: amberGlowMat,
      cyanOled: cyanOledMat,
      bore: boreDark,
    };

    // Unified Survival Forearm + Dynamic Shirt Cuff + Leather Fingerless Glove Builder
    const buildSurvivalArm = (withHandGrip = true): THREE.Group => {
      const g = new THREE.Group();
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.074, 0.34), sleeveMat);
      sleeve.position.set(0, 0, 0.16);
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.078, 0.04), cuffMat);
      cuff.position.set(0, 0, 0.0);
      const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.056, 0.055), skinMat);
      wrist.position.set(0, -0.002, -0.04);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.052, 0.105), gloveMat);
      hand.position.set(0, -0.004, -0.105);
      g.add(sleeve, cuff, wrist, hand);
      if (withHandGrip) {
        const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.036, 0.055), skinMat);
        fingers.position.set(0, -0.012, -0.16);
        g.add(fingers);
      }
      return g;
    };

    // Swimming / Ladder Arms
    this.leftSwimArm = buildSurvivalArm(true);
    this.rightSwimArm = buildSurvivalArm(true);
    this.leftSwimArm.position.set(-0.22, -0.24, -0.26);
    this.rightSwimArm.position.set(0.22, -0.24, -0.26);
    this.swimHandsGroup.add(this.leftSwimArm, this.rightSwimArm);
    this.swimHandsGroup.visible = false;

    // Weapon / Tool Holding Arms
    this.leftGripArm = buildSurvivalArm(true);
    this.rightGripArm = buildSurvivalArm(true);
    this.teamArmbandMat = new THREE.MeshStandardMaterial({
      color: 0xdc4a40,
      emissive: 0x220808,
      emissiveIntensity: 0.25,
      roughness: 0.72,
      metalness: 0.04,
    });
    const makeArmband = (): THREE.Mesh => {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.084, 0.068), this.teamArmbandMat);
      band.position.set(0, 0, 0.088);
      band.visible = false;
      return band;
    };
    const gripBand = makeArmband();
    const swimBand = makeArmband();
    this.rightGripArm.add(gripBand);
    this.rightSwimArm.add(swimBand);
    this.teamArmbands.push(gripBand, swimBand);
    this.weaponPivot.add(this.leftGripArm, this.rightGripArm);
    this.weaponPivot.add(this.attachmentMountGroup);

    // Laser aiming beam (hidden unless laser attachment mounted)
    const beamGeo = new THREE.CylinderGeometry(0.0016, 0.0016, 1, 5);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, -0.5);
    this.laserBeam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({ color: 0xff2828, transparent: true, opacity: 0.48, depthWrite: false }),
    );
    this.laserBeam.visible = false;
    this.weaponPivot.add(this.laserBeam);

    // 3D Wristwatch anchored cleanly onto the left wrist
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.062, 0.026), darkSteel);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.016, 0.044), matteAlloy);
    bezel.position.set(0, 0.034, 0);
    const dialMat = new THREE.MeshStandardMaterial({
      color: 0x3f644d,
      emissive: 0x1e402b,
      emissiveIntensity: 0.75,
      roughness: 0.28,
    });
    const dial = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.006, 0.034), dialMat);
    dial.position.set(0, 0.042, 0);
    this.wristWatchGroup.add(strap, bezel, dial);
    this.wristWatchGroup.position.set(0, 0.002, -0.042);
    this.wristWatchGroup.visible = false;
    this.leftGripArm.add(this.wristWatchGroup);

    // Off-hand [L] Handheld Light
    const offArm = buildSurvivalArm(true);
    offArm.position.set(0, -0.06, 0.16);
    offArm.rotation.set(0.18, 0.16, 0);
    this.lightBodyMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.22, 8), darkSteel);
    this.lightBodyMesh.rotation.x = Math.PI / 2;
    this.lightBodyMesh.position.set(0, 0, -0.02);
    this.lightTipMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.02, 0.045, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff0c4 }),
    );
    this.lightTipMesh.rotation.x = Math.PI / 2;
    this.lightTipMesh.position.set(0, 0, -0.14);
    this.offhandLightGroup.add(offArm, this.lightBodyMesh, this.lightTipMesh);
    this.offhandLightGroup.position.set(-0.26, -0.17, -0.34);
    this.offhandLightGroup.visible = false;

    const addPicRail = (grp: THREE.Group, y: number, z: number, len: number) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.009, len), darkSteel);
      rail.position.set(0, y, z);
      grp.add(rail);
    };

    // --- 0. Empty Hands ---
    const emptyHand = new THREE.Group();

    // --- 1. Model 70 Ranch .30-06 Bolt-Action ---
    const rifle = new THREE.Group();
    const rStock = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.092, 0.44), walnutWood);
    rStock.position.set(0, -0.025, 0.14);
    const rButtPad = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.096, 0.025), darkSteel);
    rButtPad.position.set(0, -0.026, 0.365);
    const rForend = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.044, 0.36), walnutWood);
    rForend.position.set(0, -0.020, -0.25);
    const rReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.050, 0.23), bluedSteel);
    rReceiver.position.set(0, 0.020, -0.04);
    const rBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.015, 0.58, 10), bluedSteel);
    rBarrel.rotation.x = Math.PI / 2;
    rBarrel.position.set(0, 0.024, -0.42);
    const rMuzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.01, 8), boreDark);
    rMuzzle.rotation.x = Math.PI / 2;
    rMuzzle.position.set(0, 0.024, -0.71);
    const rBolt = new THREE.Group();
    const rBoltStem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.068, 8), brassAccent);
    rBoltStem.rotation.z = Math.PI / 2.6;
    const rBoltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), darkSteel);
    rBoltKnob.position.set(0.032, -0.012, 0);
    rBolt.add(rBoltStem, rBoltKnob);
    rBolt.position.set(0.026, 0.02, 0.01);
    this.boltHandle = rBolt;
    const rFloorPlate = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.014, 0.14), darkSteel);
    rFloorPlate.position.set(0, -0.038, -0.06);
    const rFrontPost = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.016, 0.012), brassAccent);
    rFrontPost.position.set(0, 0.04, -0.68);
    addPicRail(rifle, 0.047, -0.04, 0.17);
    rifle.add(rStock, rButtPad, rForend, rReceiver, rBarrel, rMuzzle, rBolt, rFloorPlate, rFrontPost);
    this.weaponSockets.rifle_3006 = {
      muzzleZ: -0.73, muzzleY: 0.024,
      optic: [0, 0.064, -0.045],
      muzzle: [0, 0.024, -0.71],
      underbarrel: [0, -0.04, -0.34],
      rail: [0.032, 0.022, -0.31],
      mag: [0, -0.055, -0.06],
      stock: [0, 0.005, 0.22],
    };

    // --- 2. Suppressed .300 BLK Subsonic Carbine ---
    const carbine = new THREE.Group();
    const cUpper = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.068, 0.28), matteAlloy);
    cUpper.position.set(0, 0.015, -0.02);
    const cDeflector = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.024, 0.028), darkSteel);
    cDeflector.position.set(0.03, 0.02, 0.02);
    const cCharge = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.012, 0.032), darkSteel);
    cCharge.position.set(0, 0.052, 0.1);
    const cStock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.09, 0.26), darkSteel);
    cStock.position.set(0, -0.015, 0.22);
    const cHandguard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.056, 0.28), oliveCrate);
    cHandguard.position.set(0, 0.018, -0.28);
    const cBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.14, 10), darkSteel);
    cBarrel.rotation.x = Math.PI / 2;
    cBarrel.position.set(0, 0.022, -0.45);
    const cMag = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.145, 0.062), darkSteel);
    cMag.rotation.x = 0.16;
    cMag.position.set(0, -0.08, -0.09);
    const cGrip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.095, 0.045), darkSteel);
    cGrip.rotation.x = 0.3;
    cGrip.position.set(0, -0.055, 0.075);
    addPicRail(carbine, 0.052, -0.14, 0.44);
    carbine.add(cUpper, cDeflector, cCharge, cStock, cHandguard, cBarrel, cMag, cGrip);
    this.weaponSockets.carbine_300blk = {
      muzzleZ: -0.56, muzzleY: 0.022,
      optic: [0, 0.068, -0.04],
      muzzle: [0, 0.022, -0.50],
      underbarrel: [0, -0.02, -0.31],
      rail: [0.034, 0.02, -0.34],
      mag: [0, -0.1, -0.095],
      stock: [0, -0.008, 0.22],
    };

    // --- 3. 870 Ranch 12ga Pump Shotgun ---
    const shotgun = new THREE.Group();
    const sStock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.088, 0.36), walnutWood);
    sStock.position.set(0, -0.026, 0.16);
    const sRec = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.064, 0.22), bluedSteel);
    sRec.position.set(0, 0.014, -0.04);
    const sEject = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.024, 0.085), matteAlloy);
    sEject.position.set(0.027, 0.018, -0.05);
    const sBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.56, 10), bluedSteel);
    sBarrel.rotation.x = Math.PI / 2;
    sBarrel.position.set(0, 0.032, -0.4);
    const sBore = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.01, 8), boreDark);
    sBore.rotation.x = Math.PI / 2;
    sBore.position.set(0, 0.032, -0.68);
    const sTube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.44, 10), matteAlloy);
    sTube.rotation.x = Math.PI / 2;
    sTube.position.set(0, 0.002, -0.34);
    const sClamp = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.046, 0.02), darkSteel);
    sClamp.position.set(0, 0.016, -0.54);
    const sPump = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.18, 10), walnutWood);
    sPump.rotation.x = Math.PI / 2;
    sPump.position.set(0, 0.002, -0.32);
    this.pumpForend = sPump;
    const sBead = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 6), brassAccent);
    sBead.position.set(0, 0.052, -0.66);
    shotgun.add(sStock, sRec, sEject, sBarrel, sBore, sTube, sClamp, sPump, sBead);
    this.weaponSockets.shotgun_12ga = {
      muzzleZ: -0.7, muzzleY: 0.032,
      optic: [0, 0.058, -0.04],
      muzzle: [0, 0.032, -0.68],
      underbarrel: [0, -0.026, -0.34],
      rail: [0.032, 0.016, -0.5],
      mag: [0, 0.0, -0.45],
      stock: [0, 0.005, 0.2],
    };

    // --- 4. Model 94 .30-30 Saddle Lever-Action ---
    const lever = new THREE.Group();
    const lStock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.082, 0.36), walnutWood);
    lStock.position.set(0, -0.025, 0.15);
    const lRec = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.06, 0.19), brassAccent);
    lRec.position.set(0, 0.014, -0.03);
    const lRing = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.003, 6, 12), brassAccent);
    lRing.rotation.y = Math.PI / 2;
    lRing.position.set(-0.029, 0.004, 0.03);
    const lForend = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.048, 0.26), walnutWood);
    lForend.position.set(0, -0.006, -0.25);
    const lBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.52, 10), bluedSteel);
    lBarrel.rotation.x = Math.PI / 2;
    lBarrel.position.set(0, 0.026, -0.38);
    const lTube = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.44, 8), bluedSteel);
    lTube.rotation.x = Math.PI / 2;
    lTube.position.set(0, 0.002, -0.34);
    const lLoop = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.056, 0.115), bluedSteel);
    lLoop.position.set(0, -0.048, 0.01);
    this.leverLoop = lLoop;
    const lRearSight = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.02), darkSteel);
    lRearSight.position.set(0, 0.04, -0.18);
    const lSight = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.02, 0.012), brassAccent);
    lSight.position.set(0, 0.045, -0.62);
    lever.add(lStock, lRec, lRing, lForend, lBarrel, lTube, lLoop, lRearSight, lSight);
    this.weaponSockets.lever_3030 = {
      muzzleZ: -0.66, muzzleY: 0.026,
      optic: [0, 0.058, -0.04],
      muzzle: [0, 0.026, -0.64],
      underbarrel: [0, -0.028, -0.28],
      rail: [0.028, 0.015, -0.3],
      stock: [0, 0.002, 0.2],
    };

    // --- 5. Trailwatch .357 Magnum Revolver (vented-rib blued barrel, stainless frame, fluted cylinder) ---
    const rvRubberMat = new THREE.MeshStandardMaterial({ map: darkSteelTex, color: 0x24272a, roughness: 0.9, metalness: 0.05 });
    const rvIvoryMat = new THREE.MeshStandardMaterial({ color: 0xdcd4be, roughness: 0.65, metalness: 0.04 });
    const rvFiberOrange = new THREE.MeshStandardMaterial({ color: 0xf06b22, emissive: 0x772808, emissiveIntensity: 0.7, roughness: 0.35 });
    const rvFiberYellow = new THREE.MeshStandardMaterial({ color: 0xd8f03a, emissive: 0x5c6e0a, emissiveIntensity: 0.7, roughness: 0.35 });
    const rvOliveMat = new THREE.MeshStandardMaterial({ map: oliveTex, color: 0x59624e, roughness: 0.56, metalness: 0.25 });

    const makeRevolverCylinder = (radius: number, len: number, chambers: number, mat: THREE.Material, fluted: boolean): THREE.Group => {
      const grp = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 12), mat);
      body.rotation.x = Math.PI / 2;
      grp.add(body);
      for (let i = 0; i < chambers; i++) {
        const ang = (i / chambers) * Math.PI * 2;
        if (fluted) {
          const flute = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.21, radius * 0.21, len * 0.88, 6), boreDark);
          flute.rotation.x = Math.PI / 2;
          flute.position.set(Math.cos(ang) * radius * 0.76, Math.sin(ang) * radius * 0.76, -0.002);
          grp.add(flute);
        }
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, 0.006, 6), brassAccent);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(Math.cos(ang) * radius * 0.56, Math.sin(ang) * radius * 0.56, len * 0.5 + 0.001);
        grp.add(rim);
      }
      return grp;
    };

    const revolver = new THREE.Group();
    const rvGrip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.112, 0.052), walnutWood);
    rvGrip.position.set(0, -0.056, -0.018);
    rvGrip.rotation.x = 0.3;
    const rvBackstrap = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.11, 0.014), matteAlloy);
    rvBackstrap.position.set(0, -0.054, 0.008);
    rvBackstrap.rotation.x = 0.3;
    const rvFrame = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.058, 0.135), matteAlloy);
    rvFrame.position.set(0, 0.014, -0.088);
    const rvTopStrap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.105), matteAlloy);
    rvTopStrap.position.set(0, 0.046, -0.095);
    const rvHammer = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.022), darkSteel);
    rvHammer.position.set(0, 0.04, -0.014);
    rvHammer.rotation.x = 0.42;
    const rvCyl = makeRevolverCylinder(0.024, 0.068, 6, bluedSteel, true);
    rvCyl.position.set(0, 0.017, -0.098);
    this.revolverCyl = rvCyl;
    this.revolverCyls.revolver_357 = rvCyl;
    const rvBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0145, 0.21, 10), bluedSteel);
    rvBarrel.rotation.x = Math.PI / 2;
    rvBarrel.position.set(0, 0.028, -0.245);
    const rvUnderlug = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.175), bluedSteel);
    rvUnderlug.position.set(0, 0.012, -0.23);
    const rvRib = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.2), bluedSteel);
    rvRib.position.set(0, 0.043, -0.242);
    for (let v = 0; v < 3; v++) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.005, 0.028), boreDark);
      vent.position.set(0, 0.042, -0.19 - v * 0.048);
      revolver.add(vent);
    }
    const rvRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.15, 8), matteAlloy);
    rvRod.rotation.x = Math.PI / 2;
    rvRod.position.set(0, 0.008, -0.22);
    const rvSight = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.017, 0.018), brassAccent);
    rvSight.position.set(0, 0.052, -0.335);
    const rvRear = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.009, 0.018), darkSteel);
    rvRear.position.set(0, 0.054, -0.05);
    revolver.add(rvGrip, rvBackstrap, rvFrame, rvTopStrap, rvHammer, rvCyl, rvBarrel, rvUnderlug, rvRib, rvRod, rvSight, rvRear);
    this.weaponSockets.revolver_357 = {
      muzzleZ: -0.355, muzzleY: 0.028,
      optic: [0, 0.056, -0.12],
      rail: [0.024, 0.014, -0.22],
      stock: [0, -0.05, -0.02],
    };

    // --- 5b. Trailhawk .44 Magnum (heavy 8" stainless hunting magnum, full underlug, black rubber grip) ---
    const revolver44 = new THREE.Group();
    const r44Grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.122, 0.058), rvRubberMat);
    r44Grip.position.set(0, -0.06, -0.014);
    r44Grip.rotation.x = 0.28;
    for (let g = 0; g < 3; g++) {
      const fingerGroove = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.01, 0.016), darkSteel);
      fingerGroove.position.set(0, -0.032 - g * 0.026, -0.04 - g * 0.008);
      revolver44.add(fingerGroove);
    }
    const r44Frame = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.066, 0.155), matteAlloy);
    r44Frame.position.set(0, 0.016, -0.095);
    const r44Hammer = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.032, 0.024), darkSteel);
    r44Hammer.position.set(0, 0.046, -0.012);
    r44Hammer.rotation.x = 0.48;
    const r44Cyl = makeRevolverCylinder(0.029, 0.078, 6, matteAlloy, true);
    r44Cyl.position.set(0, 0.018, -0.102);
    this.revolverCyls.revolver_44mag = r44Cyl;
    const r44Barrel = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.036, 0.285), matteAlloy);
    r44Barrel.position.set(0, 0.028, -0.292);
    const r44Lug = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.024, 0.278), matteAlloy);
    r44Lug.position.set(0, 0.004, -0.288);
    const r44TopRail = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.01, 0.28), darkSteel);
    r44TopRail.position.set(0, 0.05, -0.24);
    for (let v = 0; v < 4; v++) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.032), boreDark);
      vent.position.set(0, 0.042, -0.2 - v * 0.055);
      revolver44.add(vent);
    }
    const r44Bore = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.014, 8), boreDark);
    r44Bore.rotation.x = Math.PI / 2;
    r44Bore.position.set(0, 0.03, -0.436);
    const r44Front = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.02, 0.022), rvFiberOrange);
    r44Front.position.set(0, 0.06, -0.415);
    const r44Rear = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.012, 0.022), darkSteel);
    r44Rear.position.set(0, 0.058, -0.048);
    const r44Guard = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.024, 0.052), darkSteel);
    r44Guard.position.set(0, -0.022, -0.066);
    revolver44.add(r44Grip, r44Frame, r44Hammer, r44Cyl, r44Barrel, r44Lug, r44TopRail, r44Bore, r44Front, r44Rear, r44Guard);
    this.weaponSockets.revolver_44mag = {
      muzzleZ: -0.442, muzzleY: 0.03,
      optic: [0, 0.06, -0.17],
      rail: [0.026, 0.006, -0.28],
      stock: [0, -0.055, -0.016],
    };

    // --- 5c. Frontier Wheelgun .45 (classic cowboy single-action, brass frame, ivory grip, octagonal barrel) ---
    const revolver45 = new THREE.Group();
    const r45Grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.118, 0.05), rvIvoryMat);
    r45Grip.position.set(0, -0.058, -0.008);
    r45Grip.rotation.x = 0.44;
    const r45Backstrap = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.12, 0.012), brassAccent);
    r45Backstrap.position.set(0, -0.056, 0.016);
    r45Backstrap.rotation.x = 0.44;
    const r45Frame = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.052, 0.128), brassAccent);
    r45Frame.position.set(0, 0.012, -0.082);
    const r45Gate = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.026, 0.036), brassAccent);
    r45Gate.position.set(0.02, 0.016, -0.065);
    const r45Hammer = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.038, 0.024), darkSteel);
    r45Hammer.position.set(0, 0.046, -0.012);
    r45Hammer.rotation.x = 0.56;
    const r45Cyl = makeRevolverCylinder(0.023, 0.066, 6, darkSteel, false);
    r45Cyl.position.set(0, 0.016, -0.095);
    this.revolverCyls.revolver_45_wheelgun = r45Cyl;
    // Classic octagonal barrel (8 segments)
    const r45Barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0135, 0.255, 8), bluedSteel);
    r45Barrel.rotation.x = Math.PI / 2;
    r45Barrel.position.set(0, 0.029, -0.268);
    // Side-mounted ejector rod housing
    const r45EjHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.19, 8), darkSteel);
    r45EjHousing.rotation.x = Math.PI / 2;
    r45EjHousing.position.set(0.012, 0.016, -0.245);
    const r45EjCap = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.014, 8), brassAccent);
    r45EjCap.rotation.x = Math.PI / 2;
    r45EjCap.position.set(0.012, 0.016, -0.15);
    const r45Blade = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.02, 0.02), brassAccent);
    r45Blade.position.set(0, 0.048, -0.376);
    const r45Bore = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8), boreDark);
    r45Bore.rotation.x = Math.PI / 2;
    r45Bore.position.set(0, 0.029, -0.396);
    const r45Guard = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.022, 0.048), brassAccent);
    r45Guard.position.set(0, -0.02, -0.06);
    revolver45.add(r45Grip, r45Backstrap, r45Frame, r45Gate, r45Hammer, r45Cyl, r45Barrel, r45EjHousing, r45EjCap, r45Blade, r45Bore, r45Guard);
    this.weaponSockets.revolver_45_wheelgun = {
      muzzleZ: -0.402, muzzleY: 0.029,
      optic: [0, 0.052, -0.11],
      rail: [0.022, 0.015, -0.24],
      stock: [0, -0.05, -0.01],
    };

    // --- 5d. Trail Kit .22 Revolver (compact olive field frame, 10-shot cylinder, threaded barrel, hi-viz bead) ---
    const revolver22 = new THREE.Group();
    const r22Grip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.096, 0.046), hickoryWood);
    r22Grip.position.set(0, -0.048, -0.02);
    r22Grip.rotation.x = 0.25;
    const r22Frame = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.05, 0.12), rvOliveMat);
    r22Frame.position.set(0, 0.012, -0.078);
    const r22Hammer = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.022, 0.018), darkSteel);
    r22Hammer.position.set(0, 0.036, -0.016);
    r22Hammer.rotation.x = 0.32;
    const r22Cyl = makeRevolverCylinder(0.021, 0.054, 10, darkSteel, true);
    r22Cyl.position.set(0, 0.014, -0.088);
    this.revolverCyls.revolver_22_kit = r22Cyl;
    const r22Barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.0105, 0.155, 8), darkSteel);
    r22Barrel.rotation.x = Math.PI / 2;
    r22Barrel.position.set(0, 0.024, -0.198);
    const r22Shroud = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.018, 0.12), rvOliveMat);
    r22Shroud.position.set(0, 0.015, -0.18);
    const r22ThreadCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.024, 8), matteAlloy);
    r22ThreadCap.rotation.x = Math.PI / 2;
    r22ThreadCap.position.set(0, 0.024, -0.278);
    const r22Bead = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.013, 0.012), rvFiberYellow);
    r22Bead.position.set(0, 0.04, -0.26);
    const r22Rear = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.008, 0.016), darkSteel);
    r22Rear.position.set(0, 0.041, -0.048);
    const r22Guard = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.042), darkSteel);
    r22Guard.position.set(0, -0.018, -0.056);
    revolver22.add(r22Grip, r22Frame, r22Hammer, r22Cyl, r22Barrel, r22Shroud, r22ThreadCap, r22Bead, r22Rear, r22Guard);
    this.weaponSockets.revolver_22_kit = {
      muzzleZ: -0.292, muzzleY: 0.024,
      optic: [0, 0.045, -0.10],
      rail: [0.02, 0.014, -0.18],
      stock: [0, -0.046, -0.018],
    };

    // --- 6. Guardline 5.56mm Carbine ---
    const carbine556 = new THREE.Group();
    const mUpper = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.072, 0.28), darkSteel);
    mUpper.position.set(0, 0.015, -0.02);
    const mCharge = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.012, 0.03), matteAlloy);
    mCharge.position.set(0, 0.05, 0.11);
    const mBuffer = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 10), darkSteel);
    mBuffer.rotation.x = Math.PI / 2;
    mBuffer.position.set(0, 0.018, 0.19);
    const mStock = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.095, 0.16), matteAlloy);
    mStock.position.set(0, -0.012, 0.27);
    const mRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.054, 0.26), matteAlloy);
    mRail.position.set(0, 0.018, -0.28);
    const mBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.24, 10), darkSteel);
    mBarrel.rotation.x = Math.PI / 2;
    mBarrel.position.set(0, 0.022, -0.49);
    const mFsp = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.048, 0.022), darkSteel);
    mFsp.position.set(0, 0.044, -0.44);
    const mMag = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.16, 0.062), oliveCrate);
    mMag.rotation.x = 0.18;
    mMag.position.set(0, -0.088, -0.09);
    const mGrip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.095, 0.046), darkSteel);
    mGrip.rotation.x = 0.3;
    mGrip.position.set(0, -0.055, 0.07);
    addPicRail(carbine556, 0.054, -0.15, 0.45);
    carbine556.add(mUpper, mCharge, mBuffer, mStock, mRail, mBarrel, mFsp, mMag, mGrip);
    this.weaponSockets.carbine_556 = {
      muzzleZ: -0.63, muzzleY: 0.022,
      optic: [0, 0.066, -0.03],
      muzzle: [0, 0.022, -0.61],
      underbarrel: [0, -0.02, -0.3],
      rail: [0.034, 0.02, -0.34],
      mag: [0, -0.105, -0.095],
      stock: [0, -0.005, 0.25],
    };

    // --- 7. M9 9mm Field Pistol ---
    const pistol9mm = new THREE.Group();
    const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.115, 0.054), darkSteel);
    pGrip.position.set(0, -0.054, -0.02);
    pGrip.rotation.x = 0.24;
    const pFrame = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.024, 0.2), matteAlloy);
    pFrame.position.set(0, 0.0, -0.1);
    const pSlideGrp = new THREE.Group();
    const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.04, 0.24), bluedSteel);
    pSlide.position.set(0, 0.022, -0.12);
    const pSightF = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.011, 0.012), brassAccent);
    pSightF.position.set(0, 0.046, -0.23);
    const pSightR = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.01, 0.01), darkSteel);
    pSightR.position.set(0, 0.046, -0.02);
    pSlideGrp.add(pSlide, pSightF, pSightR);
    this.pistolSlide = pSlideGrp;
    const pBarrelTip = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.03, 8), matteAlloy);
    pBarrelTip.rotation.x = Math.PI / 2;
    pBarrelTip.position.set(0, 0.026, -0.245);
    pistol9mm.add(pGrip, pFrame, pSlideGrp, pBarrelTip);
    this.weaponSockets.pistol_9mm = {
      muzzleZ: -0.28, muzzleY: 0.026,
      optic: [0, 0.05, -0.08],
      muzzle: [0, 0.026, -0.255],
      rail: [0, -0.015, -0.17],
      mag: [0, -0.105, -0.035],
      stock: [0, -0.05, -0.02],
    };

    // --- 8. MP5A3 9mm Submachine Gun ---
    const mp5Smg = new THREE.Group();
    const mpRec = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.064, 0.34), darkSteel);
    mpRec.position.set(0, 0.014, -0.08);
    const mpCockTube = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 8), bluedSteel);
    mpCockTube.rotation.x = Math.PI / 2;
    mpCockTube.position.set(0, 0.044, -0.24);
    const mpHand = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.048, 0.16), matteAlloy);
    mpHand.position.set(0, 0.002, -0.27);
    const mpBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 10), darkSteel);
    mpBarrel.rotation.x = Math.PI / 2;
    mpBarrel.position.set(0, 0.018, -0.4);
    const mpDrumSight = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.018, 10), darkSteel);
    mpDrumSight.position.set(0, 0.055, 0.01);
    const mpMag = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.18, 0.042), darkSteel);
    mpMag.rotation.x = 0.22;
    mpMag.position.set(0, -0.095, -0.16);
    const mpStock = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.2), darkSteel);
    mpStock.position.set(0, -0.008, 0.18);
    addPicRail(mp5Smg, 0.05, -0.06, 0.14);
    mp5Smg.add(mpRec, mpCockTube, mpHand, mpBarrel, mpDrumSight, mpMag, mpStock);
    this.weaponSockets.mp5_smg = {
      muzzleZ: -0.49, muzzleY: 0.018,
      optic: [0, 0.066, -0.06],
      muzzle: [0, 0.018, -0.47],
      underbarrel: [0, -0.026, -0.27],
      rail: [0.032, 0.016, -0.29],
      mag: [0, -0.105, -0.165],
      stock: [0, -0.004, 0.18],
    };

    // --- 8b. Copper Pipe Shotgun (Shotstapler-inspired oxidized copper break-barrel) ---
    const oxidizedCopperMat = new THREE.MeshStandardMaterial({ color: 0x8d573e, roughness: 0.62, metalness: 0.68 });
    const copperRimMat = new THREE.MeshStandardMaterial({ color: 0xb07452, roughness: 0.48, metalness: 0.78 });
    const rivetSteelMat = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.56, metalness: 0.72 });
    const pipeShotgun = new THREE.Group();
    const psBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.25, 12), oxidizedCopperMat);
    psBarrel.rotation.x = Math.PI / 2;
    psBarrel.position.set(0, 0.046, -0.2);
    const psBore = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.02, 10), rivetSteelMat);
    psBore.rotation.x = Math.PI / 2;
    psBore.position.set(0, 0.046, -0.322);
    const psCollar = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.036, 0.085), rivetSteelMat);
    psCollar.position.set(0, 0.015, -0.185);
    const psBody = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.105, 0.21), oxidizedCopperMat);
    psBody.position.set(0, -0.004, -0.055);
    // Brass break-ring collar at barrel breech
    const psBreakRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0265, 0.0265, 0.014, 12), brassAccent);
    psBreakRing.rotation.x = Math.PI / 2;
    psBreakRing.position.set(0, 0.046, -0.085);
    // Curved steel stapler trigger blade underneath
    const psStapleArm = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.105, 0.022), rivetSteelMat);
    psStapleArm.rotation.x = -0.34;
    psStapleArm.position.set(0, -0.075, -0.125);
    const psStapleTip = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.075), rivetSteelMat);
    psStapleTip.rotation.x = 0.28;
    psStapleTip.position.set(0, -0.122, -0.085);
    // Dark ribbed vertical grip & rear curved copper squeeze lever
    const psGrip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.155, 0.048), rivetSteelMat);
    psGrip.rotation.x = 0.06;
    psGrip.position.set(0, -0.118, -0.042);
    const psRearLever = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.165, 0.024), oxidizedCopperMat);
    psRearLever.rotation.x = -0.44;
    psRearLever.position.set(0, -0.102, 0.052);
    // Decorative steel side rivets
    for (const rx of [-0.026, 0.026]) {
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.012), copperRimMat);
      r1.position.set(rx, 0.022, -0.09);
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.012), rivetSteelMat);
      r2.position.set(rx, -0.025, 0.01);
      pipeShotgun.add(r1, r2);
    }
    const psRearLatch = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.085, 0.036), rivetSteelMat);
    psRearLatch.position.set(0, 0.005, 0.056);
    pipeShotgun.add(psBarrel, psBore, psCollar, psBody, psBreakRing, psStapleArm, psStapleTip, psGrip, psRearLever, psRearLatch);
    this.weaponSockets.pipe_shotgun = {
      muzzleZ: -0.34, muzzleY: 0.046,
      optic: [0, 0.072, -0.12],
      muzzle: [0, 0.046, -0.33],
      underbarrel: [0, -0.03, -0.18],
      rail: [0.032, 0.02, -0.15],
      mag: [0, -0.06, -0.06],
      stock: [0, -0.01, 0.06],
    };

    // --- 8c. Scrap Perforated SMG (Michelle-inspired weathered blue-grey shroud + taped wood foregrip + exposed mag) ---
    const scrapSteelMat = new THREE.MeshStandardMaterial({ color: 0x5c6d75, roughness: 0.64, metalness: 0.66 });
    const tapeMat = new THREE.MeshStandardMaterial({ color: 0xd9d3c3, roughness: 0.92, metalness: 0.0 });
    const orangeGripMat = new THREE.MeshStandardMaterial({ color: 0xc44c2f, roughness: 0.78, metalness: 0.05 });
    const rustAccentMat = new THREE.MeshStandardMaterial({ color: 0x6b452f, roughness: 0.85, metalness: 0.28 });
    const pipeSmg = new THREE.Group();
    const smgRec = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.044, 0.36), scrapSteelMat);
    smgRec.position.set(0, 0.024, -0.06);
    // Rust patch seams along upper receiver
    const smgRust = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.016, 0.09), rustAccentMat);
    smgRust.position.set(0, 0.026, -0.2);
    // Perforated cooling barrel shroud with dark drilled vent dots
    const smgShroud = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.16, 10), scrapSteelMat);
    smgShroud.rotation.x = Math.PI / 2;
    smgShroud.position.set(0, 0.024, -0.32);
    for (let hi = 0; hi < 4; hi++) {
      for (const side of [-0.0185, 0.0185]) {
        const hole = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.008, 0.01), rivetSteelMat);
        hole.position.set(side, 0.024 + (hi % 2 === 0 ? 0.005 : -0.005), -0.27 - hi * 0.028);
        pipeSmg.add(hole);
      }
    }
    const smgThinBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.11, 8), darkSteel);
    smgThinBarrel.rotation.x = Math.PI / 2;
    smgThinBarrel.position.set(0, 0.024, -0.44);
    // Exposed brass cartridge strip inside top ejection slot
    for (let si = 0; si < 5; si++) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.014), brassAccent);
      sh.position.set(0.019, 0.036, -0.02 - si * 0.018);
      pipeSmg.add(sh);
    }
    // Vertical wooden foregrip wrapped with white duct tape
    const smgForegrip = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.185, 0.032), walnutWood);
    smgForegrip.position.set(0, -0.088, -0.245);
    const smgTape = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.056, 0.036), tapeMat);
    smgTape.position.set(0, -0.082, -0.245);
    // Long exposed vertical straight magazine with brass cartridges visible
    const smgMag = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.23, 0.036), rivetSteelMat);
    smgMag.position.set(0, -0.112, -0.11);
    for (let bi = 0; bi < 6; bi++) {
      const rd = new THREE.Mesh(new THREE.BoxGeometry(0.027, 0.014, 0.014), brassAccent);
      rd.position.set(0, -0.025 - bi * 0.031, -0.11);
      pipeSmg.add(rd);
    }
    // Rear lower housing, wire trigger loop & red-orange taped makeshift pistol grip
    const smgLower = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.038, 0.12), scrapSteelMat);
    smgLower.position.set(0, -0.01, 0.065);
    const smgOrangeGrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.115, 0.038), orangeGripMat);
    smgOrangeGrip.rotation.x = 0.28;
    smgOrangeGrip.position.set(0, -0.072, 0.115);
    const smgWireGuard = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.012, 0.088), darkSteel);
    smgWireGuard.position.set(0, -0.095, 0.06);
    const smgWireFront = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.065, 0.01), darkSteel);
    smgWireFront.position.set(0, -0.062, 0.022);
    // Iron sights
    const smgFrontSight = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.022, 0.012), darkSteel);
    smgFrontSight.position.set(0, 0.052, -0.235);
    const smgRearSight = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.016), darkSteel);
    smgRearSight.position.set(0, 0.05, 0.095);
    pipeSmg.add(
      smgRec, smgRust, smgShroud, smgThinBarrel, smgForegrip, smgTape,
      smgMag, smgLower, smgOrangeGrip, smgWireGuard, smgWireFront, smgFrontSight, smgRearSight,
    );
    this.weaponSockets.pipe_smg = {
      muzzleZ: -0.5, muzzleY: 0.024,
      optic: [0, 0.056, -0.04],
      muzzle: [0, 0.024, -0.495],
      underbarrel: [0, -0.012, -0.245],
      rail: [0.026, 0.024, -0.28],
      mag: [0, -0.115, -0.11],
      stock: [0, 0.01, 0.12],
    };

    // --- 8d. Site-7 Tactical Carbine (Unique Vault Security Rifle) ---
    const vaultOliveMat = new THREE.MeshStandardMaterial({ color: 0x3a433d, roughness: 0.52, metalness: 0.35 });
    const vaultCarbine = new THREE.Group();
    const vcRec = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.064, 0.29), darkSteel);
    vcRec.position.set(0, 0.014, -0.07);
    const vcHand = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.046, 0.25), vaultOliveMat);
    vcHand.position.set(0, 0.014, -0.32);
    const vcBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.18, 10), bluedSteel);
    vcBarrel.rotation.x = Math.PI / 2;
    vcBarrel.position.set(0, 0.018, -0.5);
    const vcStripe = new THREE.Mesh(new THREE.BoxGeometry(0.049, 0.012, 0.07), brassAccent);
    vcStripe.position.set(0, 0.018, -0.25);
    const vcMag = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.16, 0.052), rivetSteelMat);
    vcMag.rotation.x = 0.18;
    vcMag.position.set(0, -0.088, -0.145);
    const vcStock = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.072, 0.22), vaultOliveMat);
    vcStock.position.set(0, -0.002, 0.18);
    addPicRail(vaultCarbine, 0.048, -0.18, 0.36);
    vaultCarbine.add(vcRec, vcHand, vcBarrel, vcStripe, vcMag, vcStock);
    this.weaponSockets.vault_carbine = {
      muzzleZ: -0.6, muzzleY: 0.018,
      optic: [0, 0.062, -0.07],
      muzzle: [0, 0.018, -0.59],
      underbarrel: [0, -0.018, -0.31],
      rail: [0.03, 0.016, -0.33],
      mag: [0, -0.09, -0.145],
      stock: [0, 0, 0.18],
    };

    // --- 8e. Bulkhead 9mm PDW (Unique Vault Corridor Sub-Gun) ---
    const vaultPdw = new THREE.Group();
    const vpRec = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.068, 0.28), rivetSteelMat);
    vpRec.position.set(0, 0.014, -0.08);
    const vpShroud = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.05, 0.14), vaultOliveMat);
    vpShroud.position.set(0, 0.01, -0.26);
    const vpBand = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.012, 0.06), brassAccent);
    vpBand.position.set(0, 0.016, -0.16);
    const vpBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.11, 10), bluedSteel);
    vpBarrel.rotation.x = Math.PI / 2;
    vpBarrel.position.set(0, 0.016, -0.37);
    const vpMag = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.17, 0.04), darkSteel);
    vpMag.position.set(0, -0.092, -0.115);
    const vpStock = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.056, 0.18), darkSteel);
    vpStock.position.set(0, 0.0, 0.14);
    addPicRail(vaultPdw, 0.052, -0.08, 0.22);
    vaultPdw.add(vpRec, vpShroud, vpBand, vpBarrel, vpMag, vpStock);
    this.weaponSockets.vault_pdw = {
      muzzleZ: -0.43, muzzleY: 0.016,
      optic: [0, 0.066, -0.07],
      muzzle: [0, 0.016, -0.425],
      underbarrel: [0, -0.02, -0.25],
      rail: [0.03, 0.014, -0.26],
      mag: [0, -0.092, -0.115],
      stock: [0, 0, 0.14],
    };

    // --- Copper Makeshift Melee Tools ---
    const copperPipeClub = new THREE.Group();
    const ccShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.015, 0.62, 10), oxidizedCopperMat);
    ccShaft.position.set(0, 0.24, 0);
    const ccHead = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.026, 0.17, 10), copperRimMat);
    ccHead.position.set(0, 0.48, 0);
    const ccWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 8), tapeMat);
    ccWrap.position.set(0, 0.04, 0);
    const ccRing = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.022, 10), rivetSteelMat);
    ccRing.position.set(0, 0.43, 0);
    copperPipeClub.add(ccShaft, ccHead, ccWrap, ccRing);

    const copperBlade = new THREE.Group();
    const cbHandle = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.18, 0.034), walnutWood);
    cbHandle.position.set(0, 0.04, 0);
    const cbGuard = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.022, 0.058), rivetSteelMat);
    cbGuard.position.set(0, 0.135, 0);
    const cbBlade = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.34, 0.072), copperRimMat);
    cbBlade.position.set(0, 0.31, -0.008);
    const cbSpine = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.32, 0.022), oxidizedCopperMat);
    cbSpine.position.set(0, 0.3, 0.024);
    copperBlade.add(cbHandle, cbGuard, cbBlade, cbSpine);

    // --- 9. Coach 12ga Double-Barrel Shotgun (twin bores + hammers + brass bead) ---
    const dbl12ga = new THREE.Group();
    const dStock = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.088, 0.34), walnutWood);
    dStock.position.set(0, -0.026, 0.15);
    const dRec = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.058, 0.14), brassAccent);
    dRec.position.set(0, 0.012, -0.03);
    const dFore = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.042, 0.22), walnutWood);
    dFore.position.set(0, -0.004, -0.2);
    const dRib = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.008, 0.46), bluedSteel);
    dRib.position.set(0, 0.038, -0.34);
    const dBead = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 6, 6), brassAccent);
    dBead.position.set(0, 0.046, -0.56);
    for (const bx of [-0.0155, 0.0155]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.48, 10), bluedSteel);
      b.rotation.x = Math.PI / 2;
      b.position.set(bx, 0.026, -0.34);
      const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.01, 8), boreDark);
      bore.rotation.x = Math.PI / 2;
      bore.position.set(bx, 0.026, -0.58);
      const hammer = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.026, 0.022), darkSteel);
      hammer.position.set(bx * 0.9, 0.042, 0.02);
      hammer.rotation.x = 0.45;
      dbl12ga.add(b, bore, hammer);
    }
    dbl12ga.add(dStock, dRec, dFore, dRib, dBead);
    this.weaponSockets.dbl_12ga = {
      muzzleZ: -0.6, muzzleY: 0.026,
      muzzle: [0, 0.026, -0.58],
      underbarrel: [0, -0.025, -0.22],
      stock: [0, 0.005, 0.16],
    };

    // --- 10. .22 LR Trail Carbine ---
    const trail22 = new THREE.Group();
    const tStock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.072, 0.36), hickoryWood);
    tStock.position.set(0, -0.02, 0.12);
    const tFore = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.042, 0.28), hickoryWood);
    tFore.position.set(0, -0.008, -0.18);
    const tRec = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.04, 0.17), bluedSteel);
    tRec.position.set(0, 0.014, -0.04);
    const tBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.54, 8), bluedSteel);
    tBarrel.rotation.x = Math.PI / 2;
    tBarrel.position.set(0, 0.02, -0.34);
    const tFrontSight = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.013, 0.008), brassAccent);
    tFrontSight.position.set(0, 0.033, -0.58);
    const tRearSight = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.009, 0.008), darkSteel);
    tRearSight.position.set(0, 0.03, -0.14);
    addPicRail(trail22, 0.038, -0.04, 0.12);
    trail22.add(tStock, tFore, tRec, tBarrel, tFrontSight, tRearSight);
    this.weaponSockets.trail_22lr = {
      muzzleZ: -0.63, muzzleY: 0.02,
      optic: [0, 0.052, -0.04],
      muzzle: [0, 0.02, -0.61],
      underbarrel: [0, -0.03, -0.24],
      rail: [0.026, 0.012, -0.28],
      mag: [0, -0.05, -0.09],
      stock: [0, 0.002, 0.16],
    };

    // --- 11. Model 1897 Trench 12ga (REAL slatted perforated heat shield + bayonet lug!) ---
    const trench1897 = new THREE.Group();
    const trStock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.088, 0.36), walnutWood);
    trStock.position.set(0, -0.026, 0.16);
    const trRec = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.064, 0.22), darkSteel);
    trRec.position.set(0, 0.014, -0.04);
    const trBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.56, 10), bluedSteel);
    trBarrel.rotation.x = Math.PI / 2;
    trBarrel.position.set(0, 0.032, -0.4);
    const trTube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.44, 10), matteAlloy);
    trTube.rotation.x = Math.PI / 2;
    trTube.position.set(0, 0.002, -0.34);
    const trPump = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.18, 10), hickoryWood);
    trPump.rotation.x = Math.PI / 2;
    trPump.position.set(0, 0.002, -0.32);
    this.trenchPumpForend = trPump;
    // Slatted ventilated barrel shroud ribs (not a solid cylinder!)
    for (let ring = 0; ring < 7; ring++) {
      const rz = -0.29 - ring * 0.048;
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0038, 6, 10, Math.PI * 1.15), darkSteel);
      rib.position.set(0, 0.032, rz);
      rib.rotation.z = -Math.PI * 0.075;
      trench1897.add(rib);
    }
    const trSpineL = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.008, 0.34), darkSteel);
    trSpineL.position.set(-0.018, 0.034, -0.43);
    const trSpineR = trSpineL.clone();
    trSpineR.position.x = 0.018;
    const trLug = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.024, 0.048), matteAlloy);
    trLug.position.set(0, 0.012, -0.61);
    const trBead = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 6), brassAccent);
    trBead.position.set(0, 0.056, -0.64);
    trench1897.add(trStock, trRec, trBarrel, trTube, trPump, trSpineL, trSpineR, trLug, trBead);
    this.weaponSockets.trench_1897 = {
      muzzleZ: -0.7, muzzleY: 0.032,
      optic: [0, 0.06, -0.04],
      muzzle: [0, 0.032, -0.68],
      underbarrel: [0, -0.026, -0.34],
      rail: [0.032, 0.016, -0.52],
      mag: [0, 0.0, -0.46],
      stock: [0, 0.005, 0.2],
    };

    // --- 12. AKM 7.62×39mm Rifle (rivets + slanted brake + dovetail rail + Bakelite curved mag) ---
    const akm762 = new THREE.Group();
    const akStock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.088, 0.3), walnutWood);
    akStock.position.set(0, -0.02, 0.2);
    const akRec = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.068, 0.28), darkSteel);
    akRec.position.set(0, 0.014, -0.03);
    const akDust = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.016, 0.22), bluedSteel);
    akDust.position.set(0, 0.05, -0.02);
    const akHand = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.056, 0.22), walnutWood);
    akHand.position.set(0, 0.012, -0.26);
    const akBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.32, 10), darkSteel);
    akBarrel.rotation.x = Math.PI / 2;
    akBarrel.position.set(0, 0.02, -0.5);
    const akGas = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 8), darkSteel);
    akGas.rotation.x = Math.PI / 2;
    akGas.position.set(0, 0.042, -0.34);
    const akSlant = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.042, 8), matteAlloy);
    akSlant.rotation.x = Math.PI / 2;
    akSlant.position.set(0, 0.02, -0.66);
    const akMag = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.18, 0.064), crowbarRed);
    akMag.rotation.x = 0.34;
    akMag.position.set(0, -0.1, -0.11);
    const akGrip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.095, 0.044), walnutWood);
    akGrip.rotation.x = 0.28;
    akGrip.position.set(0, -0.055, 0.065);
    const akSight = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.038, 0.014), darkSteel);
    akSight.position.set(0, 0.048, -0.62);
    addPicRail(akm762, 0.062, -0.04, 0.14);
    akm762.add(akStock, akRec, akDust, akHand, akBarrel, akGas, akSlant, akMag, akGrip, akSight);
    this.weaponSockets.akm_762 = {
      muzzleZ: -0.69, muzzleY: 0.02,
      optic: [0, 0.072, -0.04],
      muzzle: [0, 0.02, -0.66],
      underbarrel: [0, -0.02, -0.28],
      rail: [0.034, 0.022, -0.32],
      mag: [0, -0.11, -0.12],
      stock: [0, 0.002, 0.22],
    };

    // --- 13. Compound Hunting Bow (Crisp CNC cutaway riser, split carbon limbs, integral eccentric cams, cable guard + dual buss cables, open multi-pin sight, exact anchored string & broadhead arrow) ---
    const huntingBow = new THREE.Group();
    const carbonCanvas = document.createElement('canvas');
    carbonCanvas.width = 16;
    carbonCanvas.height = 16;
    const cctx = carbonCanvas.getContext('2d')!;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const twill = (x + y) % 4 < 2;
        const v = twill ? 38 + ((x ^ y) & 1) * 8 : 22 + ((x + y) & 1) * 6;
        cctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
        cctx.fillRect(x, y, 1, 1);
      }
    }
    const carbonTex = new THREE.CanvasTexture(carbonCanvas);
    carbonTex.colorSpace = THREE.SRGBColorSpace;
    carbonTex.magFilter = THREE.NearestFilter;
    carbonTex.minFilter = THREE.NearestFilter;
    carbonTex.wrapS = THREE.RepeatWrapping;
    carbonTex.wrapT = THREE.RepeatWrapping;
    const carbonMat = new THREE.MeshStandardMaterial({ map: carbonTex, roughness: 0.44, metalness: 0.34 });
    const bowWoodMat = new THREE.MeshStandardMaterial({ map: makePixelMatTex(0x6e3e24, 0x402011, 'wood'), roughness: 0.64, metalness: 0.05 });
    const bowGripLeather = new THREE.MeshStandardMaterial({ color: 0x2a1f18, roughness: 0.9, metalness: 0.02 });
    const bowStringMat = new THREE.MeshStandardMaterial({ color: 0xe3d8bc, roughness: 0.9, metalness: 0.02, transparent: true, opacity: 1.0 });
    const bowCableMat = new THREE.MeshStandardMaterial({ color: 0x353733, roughness: 0.72, metalness: 0.28, transparent: true, opacity: 1.0 });
    this.bowStringMat = bowStringMat;
    const arrowCrestMat = new THREE.MeshStandardMaterial({ color: 0xeae2d2, roughness: 0.65 });
    const fletchRedMat = new THREE.MeshStandardMaterial({ color: 0xc23428, roughness: 0.78, side: THREE.DoubleSide });
    const fletchWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf2ecda, roughness: 0.78, side: THREE.DoubleSide });
    const nockGlowMat = new THREE.MeshBasicMaterial({ color: 0xff922b });

    const BOW_Z = -0.38;
    // Lower riser truss & ergonomic walnut/leather grip
    const riserLower = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.165, 0.038), oliveCrate);
    riserLower.position.set(0, -0.092, BOW_Z);
    const riserGripBack = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.096, 0.022), bowWoodMat);
    riserGripBack.position.set(0, -0.068, BOW_Z + 0.012);
    const riserGripFront = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.088, 0.020), bowGripLeather);
    riserGripFront.position.set(0, -0.068, BOW_Z - 0.010);
    const gripCollarTop = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.014, 0.044), darkSteel);
    gripCollarTop.position.set(0, -0.018, BOW_Z);
    const gripCollarBot = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.014, 0.044), darkSteel);
    gripCollarBot.position.set(0, -0.118, BOW_Z);

    // Arrow shelf & open shoot-through left sight-window strut (right side stays wide open!)
    const riserShelf = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.018, 0.046), darkSteel);
    riserShelf.position.set(-0.008, 0.004, BOW_Z - 0.002);
    const riserWindowLeft = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.146, 0.030), oliveCrate);
    riserWindowLeft.position.set(-0.022, 0.080, BOW_Z);
    const riserWindowBrace = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.044, 0.016), darkSteel);
    riserWindowBrace.position.set(-0.022, 0.080, BOW_Z - 0.018);
    const riserBridgeTop = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.030, 0.042), oliveCrate);
    riserBridgeTop.position.set(-0.006, 0.156, BOW_Z);
    const riserBridgeBot = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.028, 0.042), oliveCrate);
    riserBridgeBot.position.set(0, -0.162, BOW_Z);

    // Machined limb pocket clamps + recessed brass pivot bolts
    const pocketTop = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.034, 0.048), darkSteel);
    pocketTop.position.set(0, 0.18, BOW_Z);
    const boltTop = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.044, 8), brassAccent);
    boltTop.rotation.z = Math.PI / 2;
    boltTop.position.set(0, 0.18, BOW_Z);
    const pocketBot = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.034, 0.048), darkSteel);
    pocketBot.position.set(0, -0.18, BOW_Z);
    const boltBot = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.044, 8), brassAccent);
    boltBot.rotation.z = Math.PI / 2;
    boltBot.position.set(0, -0.18, BOW_Z);

    // Whisker biscuit arrow rest seated cleanly on the shelf centered at y = 0.026
    const restArm = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.006, 0.014), matteAlloy);
    restArm.position.set(-0.012, 0.018, BOW_Z - 0.012);
    const restRing = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0028, 6, 12), darkSteel);
    restRing.position.set(0, 0.026, BOW_Z - 0.012);

    // Tactical front stabilizer with harmonic rubber dampener & brass end-cap
    const bowStabStub = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0085, 0.115, 8), carbonMat);
    bowStabStub.rotation.x = Math.PI / 2;
    bowStabStub.position.set(0, -0.112, BOW_Z - 0.078);
    const bowStabDamp = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.016, 8), bowGripLeather);
    bowStabDamp.rotation.x = Math.PI / 2;
    bowStabDamp.position.set(0, -0.112, BOW_Z - 0.112);
    const bowStabTip = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.020, 8), brassAccent);
    bowStabTip.rotation.x = Math.PI / 2;
    bowStabTip.position.set(0, -0.112, BOW_Z - 0.138);

    // Cable guard rod mounted solidly into the right side of the riser + cable slide block
    const cableGuardRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.105, 6), matteAlloy);
    cableGuardRod.rotation.x = Math.PI / 2;
    cableGuardRod.position.set(0.018, -0.008, BOW_Z + 0.052);
    const cableGuardMount = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.018), darkSteel);
    cableGuardMount.position.set(0.012, -0.008, BOW_Z + 0.006);
    const cableSlide = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.018, 0.014), darkSteel);
    cableSlide.position.set(0.018, -0.008, BOW_Z + 0.095);

    // Pivoting upper & lower split carbon-fiber limbs + integral eccentric cam wheels
    const makeCamWheel = (): THREE.Group => {
      const cam = new THREE.Group();
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.008, 12), matteAlloy);
      rim.rotation.z = Math.PI / 2;
      const groove = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.009, 12), darkSteel);
      groove.rotation.z = Math.PI / 2;
      const modBar = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.042, 0.010), brassAccent);
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.036, 8), brassAccent);
      axle.rotation.z = Math.PI / 2;
      cam.add(rim, groove, modBar, axle);
      return cam;
    };

    const topLimbPivot = new THREE.Group();
    topLimbPivot.position.set(0, 0.18, BOW_Z);
    topLimbPivot.rotation.x = 0.34;
    const topBladeL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.225, 0.026), carbonMat);
    topBladeL.position.set(-0.0115, 0.1125, 0);
    const topBladeR = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.225, 0.026), carbonMat);
    topBladeR.position.set(0.0115, 0.1125, 0);
    const topDecal = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.020, 0.028), oliveCrate);
    topDecal.position.set(0, 0.11, 0);
    const topDamp = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.020, 0.022), bowGripLeather);
    topDamp.position.set(0, 0.165, 0);
    const topCam = makeCamWheel();
    topCam.position.set(0, 0.225, 0);
    topLimbPivot.add(topBladeL, topBladeR, topDecal, topDamp, topCam);
    this.bowTopLimb = topLimbPivot;
    this.bowTopCam = topCam;

    const botLimbPivot = new THREE.Group();
    botLimbPivot.position.set(0, -0.18, BOW_Z);
    botLimbPivot.rotation.x = -0.34;
    const botBladeL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.225, 0.026), carbonMat);
    botBladeL.position.set(-0.0115, -0.1125, 0);
    const botBladeR = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.225, 0.026), carbonMat);
    botBladeR.position.set(0.0115, -0.1125, 0);
    const botDecal = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.020, 0.028), oliveCrate);
    botDecal.position.set(0, -0.11, 0);
    const botDamp = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.020, 0.022), bowGripLeather);
    botDamp.position.set(0, -0.165, 0);
    const botCam = makeCamWheel();
    botCam.position.set(0, -0.225, 0);
    botLimbPivot.add(botBladeL, botBladeR, botDecal, botDamp, botCam);
    this.bowBotLimb = botLimbPivot;
    this.bowBotCam = botCam;

    // Crisp octagonal voxel-machined multi-pin fiber-optic bow sight centered at (0, 0.075, BOW_Z - 0.07)
    const SIGHT_Y = 0.075;
    const SIGHT_Z = BOW_Z - 0.07;
    const sightBracket = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.014, 0.076), darkSteel);
    sightBracket.position.set(-0.024, SIGHT_Y, BOW_Z - 0.036);
    const sightMountBlock = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.030, 0.014), matteAlloy);
    sightMountBlock.position.set(-0.024, SIGHT_Y, SIGHT_Z);
    const sightHood = new THREE.Group();
    sightHood.position.set(0, SIGHT_Y, SIGHT_Z);
    const shR = 0.024;
    const shThick = 0.0042;
    const shDepth = 0.016;
    const shTop = new THREE.Mesh(new THREE.BoxGeometry(shR * 2, shThick, shDepth), darkSteel);
    shTop.position.set(0, shR, 0);
    const shBot = new THREE.Mesh(new THREE.BoxGeometry(shR * 2, shThick, shDepth), darkSteel);
    shBot.position.set(0, -shR, 0);
    const shL = new THREE.Mesh(new THREE.BoxGeometry(shThick, shR * 2, shDepth), darkSteel);
    shL.position.set(-shR, 0, 0);
    const shRside = new THREE.Mesh(new THREE.BoxGeometry(shThick, shR * 2, shDepth), darkSteel);
    shRside.position.set(shR, 0, 0);
    const pinStem = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.0022, 0.0022), darkSteel);
    pinStem.position.set(-0.011, 0, 0);
    const pinStemA = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.0020, 0.0020), darkSteel);
    pinStemA.position.set(-0.011, -0.008, 0);
    const pinStemR = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.0020, 0.0020), darkSteel);
    pinStemR.position.set(-0.011, -0.015, 0);
    const bowSightPinGreen = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.004), greenDotMat);
    bowSightPinGreen.position.set(0, 0, 0);
    const bowSightPinAmber = new THREE.Mesh(new THREE.BoxGeometry(0.0034, 0.0034, 0.0034), amberGlowMat);
    bowSightPinAmber.position.set(0, -0.008, 0);
    const bowSightPinRed = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.0032, 0.0032), redDotMat);
    bowSightPinRed.position.set(0, -0.015, 0);
    const sightBubble = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.0035, 0.004), greenDotMat);
    sightBubble.position.set(0, -shR + 0.004, 0);
    sightHood.add(shTop, shBot, shL, shRside, pinStem, pinStemA, pinStemR, bowSightPinGreen, bowSightPinAmber, bowSightPinRed, sightBubble);

    // Dynamic 2-segment taut string + dual cam-to-slide buss cables (all unit height, oriented exactly each frame!)
    const strTop = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 1, 5), bowStringMat);
    const strBot = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 1, 5), bowStringMat);
    const cableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 1, 5), bowCableMat);
    const cableBot = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 1, 5), bowCableMat);
    this.bowStringTop = strTop;
    this.bowStringBot = strBot;
    this.bowCableTop = cableTop;
    this.bowCableBot = cableBot;

    // Precision Carbon Arrow seated cleanly at y = 0.026 (well BELOW the sight pin at 0.075!)
    const ARROW_Y = 0.026;
    const NOCK_REST_Z = BOW_Z + 0.099; // exact match to resting cam back-groove tangent!
    const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.47, 8, 1, false), carbonMat);
    arrowShaft.rotation.x = Math.PI / 2;
    arrowShaft.position.set(0, ARROW_Y, NOCK_REST_Z - 0.235);
    const arrowCrest = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.056, 8, 1, false), arrowCrestMat);
    arrowCrest.rotation.x = Math.PI / 2;
    arrowCrest.position.set(0, ARROW_Y, NOCK_REST_Z - 0.095);
    const arrowFerrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0042, 0.020, 8), stainlessMat);
    arrowFerrule.rotation.x = Math.PI / 2;
    arrowFerrule.position.set(0, ARROW_Y, NOCK_REST_Z - 0.468);
    const arrowTip = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.048, 3), stainlessMat);
    arrowTip.rotation.x = -Math.PI / 2;
    arrowTip.position.set(0, ARROW_Y, NOCK_REST_Z - 0.494);
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.0020, 0.038), stainlessMat);
    blade1.position.set(0, ARROW_Y, NOCK_REST_Z - 0.480);
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.0020, 0.024, 0.038), stainlessMat);
    blade2.position.set(0, ARROW_Y, NOCK_REST_Z - 0.480);
    for (let v = 0; v < 3; v++) {
      const ang = (v / 3) * Math.PI * 2;
      const vane = new THREE.Mesh(
        new THREE.BoxGeometry(0.0020, 0.012, 0.056),
        v === 0 ? fletchWhiteMat : fletchRedMat,
      );
      vane.position.set(Math.sin(ang) * 0.0085, ARROW_Y + Math.cos(ang) * 0.0085, NOCK_REST_Z - 0.042);
      vane.rotation.z = -ang;
      this.bowArrowGroup.add(vane);
    }
    const nockCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0044, 0.0044, 0.014, 6), nockGlowMat);
    nockCap.rotation.x = Math.PI / 2;
    nockCap.position.set(0, ARROW_Y, NOCK_REST_Z);
    this.bowArrowGroup.add(arrowShaft, arrowCrest, arrowFerrule, arrowTip, blade1, blade2, nockCap);

    huntingBow.add(
      riserLower, riserGripBack, riserGripFront, gripCollarTop, gripCollarBot,
      riserShelf, riserWindowLeft, riserWindowBrace, riserBridgeTop, riserBridgeBot,
      pocketTop, boltTop, pocketBot, boltBot,
      restArm, restRing, bowStabStub, bowStabDamp, bowStabTip,
      cableGuardRod, cableGuardMount, cableSlide,
      topLimbPivot, botLimbPivot,
      sightBracket, sightMountBlock, sightHood,
      strTop, strBot, cableTop, cableBot,
      this.bowArrowGroup,
    );
    this.weaponSockets.hunting_bow = {
      muzzleZ: NOCK_REST_Z - 0.51, muzzleY: SIGHT_Y,
      optic: [0, SIGHT_Y, SIGHT_Z],
      underbarrel: [0, -0.112, BOW_Z - 0.12],
      rail: [0.022, 0.04, BOW_Z],
      mag: [-0.032, -0.04, BOW_Z],
      stock: [0, -0.02, BOW_Z],
    };

    const slingshot = new THREE.Group();
    const sBandMat = new THREE.MeshStandardMaterial({ color: 0xc28a38, roughness: 0.62 });
    const sWrapMat = new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 0.85 });
    const sHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.14, 8), walnutWood);
    sHandle.position.set(0, -0.06, -0.18);
    const sForkL = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.11, 8), walnutWood);
    sForkL.position.set(-0.042, 0.02, -0.18);
    sForkL.rotation.z = 0.56;
    const sForkR = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.11, 8), walnutWood);
    sForkR.position.set(0.042, 0.02, -0.18);
    sForkR.rotation.z = -0.56;
    const tipX = 0.042 + Math.sin(0.56) * 0.050;
    const tipY = 0.02 + Math.cos(0.56) * 0.050;
    const tipZ = -0.18;
    const sWrapL = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0135, 0.02, 8), sWrapMat);
    sWrapL.position.set(-tipX, tipY, tipZ);
    sWrapL.rotation.z = 0.56;
    const sWrapR = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0135, 0.02, 8), sWrapMat);
    sWrapR.position.set(tipX, tipY, tipZ);
    sWrapR.rotation.z = -0.56;
    // Unit-length Z boxes dynamically stretched & oriented straight from fork tips to pouch
    const sBandL = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.009, 1.0), sBandMat);
    const sBandR = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.009, 1.0), sBandMat);
    const sPouch = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.024, 0.016), hickoryWood);
    sPouch.position.set(0, 0.058, -0.115);
    const sRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.012, 0), bluedSteel);
    sRock.position.set(0, 0.058, -0.125);
    const zAxisInit = new THREE.Vector3(0, 0, 1);
    const placeBand = (mesh: THREE.Mesh, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const len = Math.max(0.01, Math.hypot(dx, dy, dz));
      mesh.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
      mesh.scale.set(1, 1, len);
      mesh.quaternion.setFromUnitVectors(zAxisInit, new THREE.Vector3(dx / len, dy / len, dz / len));
    };
    placeBand(sBandL, -tipX, tipY, tipZ, -0.014, 0.058, -0.115);
    placeBand(sBandR, tipX, tipY, tipZ, 0.014, 0.058, -0.115);
    this.slingshotBandL = sBandL;
    this.slingshotBandR = sBandR;
    this.slingshotPouch = sPouch;
    this.slingshotRock = sRock;
    slingshot.add(sHandle, sForkL, sForkR, sWrapL, sWrapR, sBandL, sBandR, sPouch, sRock);
    this.weaponSockets.slingshot = {
      muzzleZ: -0.24, muzzleY: 0.06,
      optic: [0, 0.06, -0.18],
      underbarrel: [0, -0.08, -0.18],
      rail: [0, 0.04, -0.18],
      mag: [0, -0.04, -0.18],
      stock: [0, -0.06, -0.14],
    };

    // Metal Wrist-Stabilizer Hunting Slingshot (yellow latex bands, leather forearm brace, fiber-optic sight ring!)
    const slingshotPro = new THREE.Group();
    const spMetal = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.3, metalness: 0.85 });
    const spDark = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.72, metalness: 0.45 });
    const spYellowBand = new THREE.MeshStandardMaterial({ color: 0xf4c418, roughness: 0.46, metalness: 0.05 });
    const spSightGlow = new THREE.MeshBasicMaterial({ color: 0x55ff7c });
    const spGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0165, 0.135, 10), spDark);
    spGrip.position.set(0, -0.062, -0.18);
    const spCollar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.018, 0.028), spMetal);
    spCollar.position.set(0, 0.0, -0.18);
    // Steel Y-fork rods sweeping up & forward slightly
    const spForkL = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0085, 0.115, 8), spMetal);
    spForkL.position.set(-0.044, 0.03, -0.184);
    spForkL.rotation.z = 0.50;
    const spForkR = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0085, 0.115, 8), spMetal);
    spForkR.position.set(0.044, 0.03, -0.184);
    spForkR.rotation.z = -0.50;
    const spTipX = 0.044 + Math.sin(0.50) * 0.054;
    const spTipY = 0.03 + Math.cos(0.50) * 0.054;
    const spTipZ = -0.184;
    const spCapL = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.022, 8), spDark);
    spCapL.position.set(-spTipX, spTipY, spTipZ);
    spCapL.rotation.z = 0.50;
    const spCapR = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.022, 8), spDark);
    spCapR.position.set(spTipX, spTipY, spTipZ);
    spCapR.rotation.z = -0.50;
    // Wrist stabilizer wire brace extending back over forearm + leather cuff pad
    const spBraceL = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.165, 8), spMetal);
    spBraceL.rotation.x = Math.PI / 2 - 0.16;
    spBraceL.position.set(-0.022, -0.095, -0.105);
    const spBraceR = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.165, 8), spMetal);
    spBraceR.rotation.x = Math.PI / 2 - 0.16;
    spBraceR.position.set(0.022, -0.095, -0.105);
    const spWristPad = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.014, 0.044), hickoryWood);
    spWristPad.position.set(0, -0.082, -0.025);
    const spStrap = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.022, 0.024), spDark);
    spStrap.position.set(0, -0.094, -0.025);
    // Adjustable fiber-optic sight bracket & green glowing pin ring
    const spSightBar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.007, 0.012), spDark);
    spSightBar.position.set(-0.052, 0.058, -0.194);
    const spSightRing = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0022, 8, 16), spMetal);
    spSightRing.position.set(0, 0.06, -0.198);
    const spSightPin = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 6, 6), spSightGlow);
    spSightPin.position.set(0, 0.06, -0.198);
    // High-visibility yellow latex surgical bands!
    const spBandL = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.009, 1.0), spYellowBand);
    const spBandR = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.009, 1.0), spYellowBand);
    const spPouch = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.024, 0.016), spDark);
    spPouch.position.set(0, 0.06, -0.115);
    const spRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.012, 0), bluedSteel);
    spRock.position.set(0, 0.06, -0.125);
    placeBand(spBandL, -spTipX, spTipY, spTipZ, -0.015, 0.06, -0.115);
    placeBand(spBandR, spTipX, spTipY, spTipZ, 0.015, 0.06, -0.115);
    this.slingshotProBandL = spBandL;
    this.slingshotProBandR = spBandR;
    this.slingshotProPouch = spPouch;
    this.slingshotProRock = spRock;
    slingshotPro.add(
      spGrip, spCollar, spForkL, spForkR, spCapL, spCapR,
      spBraceL, spBraceR, spWristPad, spStrap,
      spSightBar, spSightRing, spSightPin,
      spBandL, spBandR, spPouch, spRock,
    );
    this.weaponSockets.slingshot_pro = {
      muzzleZ: -0.25, muzzleY: 0.06,
      optic: [0, 0.064, -0.19],
      underbarrel: [0, -0.08, -0.18],
      rail: [0, 0.04, -0.18],
      mag: [0, -0.04, -0.18],
      stock: [0, -0.082, -0.04],
    };

    // --- Melee & Tools ---
    const crowbar = new THREE.Group();
    const cbShaft = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.54, 0.026), crowbarRed);
    cbShaft.position.set(0, 0.02, -0.22);
    cbShaft.rotation.x = -0.25;
    const cbHook = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.04, 0.14), bluedSteel);
    cbHook.position.set(0, 0.28, -0.32);
    cbHook.rotation.x = 0.4;
    crowbar.add(cbShaft, cbHook);

    const axe = new THREE.Group();
    const aHaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.58, 8), hickoryWood);
    aHaft.position.set(0, -0.04, -0.18);
    aHaft.rotation.x = -0.32;
    const aCollar = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.075, 0.095), bluedSteel);
    aCollar.position.set(0, 0.2, -0.28);
    const aBlade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.105, 0.14), matteAlloy);
    aBlade.position.set(0, 0.2, -0.36);
    const aEdge = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.108, 0.028), brassAccent);
    aEdge.position.set(0, 0.2, -0.43);
    axe.add(aHaft, aCollar, aBlade, aEdge);

    const hatchet = axe.clone();
    hatchet.scale.set(0.84, 0.78, 0.84);

    const fireAxe = axe.clone();
    const faRed = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.11, 0.15), crowbarRed);
    faRed.position.set(0, 0.2, -0.35);
    fireAxe.add(faRed);

    const spikedBat = new THREE.Group();
    const batBody = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.016, 0.62, 10), walnutWood);
    batBody.position.set(0, 0.02, -0.2);
    batBody.rotation.x = -0.28;
    spikedBat.add(batBody);
    for (let i = 0; i < 6; i++) {
      const spk = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.048, 5), bluedSteel);
      spk.position.set((i % 2 === 0 ? 1 : -1) * 0.032, 0.12 + i * 0.032, -0.25 - i * 0.01);
      spk.rotation.z = (i % 2 === 0 ? -1 : 1) * 1.4;
      spikedBat.add(spk);
    }

    const machete = new THREE.Group();
    const mcGrip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.14, 0.038), walnutWood);
    mcGrip.position.set(0, -0.12, -0.18);
    const mcBlade = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.44, 0.068), matteAlloy);
    mcBlade.position.set(0, 0.14, -0.24);
    mcBlade.rotation.x = -0.22;
    machete.add(mcGrip, mcBlade);

    const pickaxe = new THREE.Group();
    const pkHaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.019, 0.6, 8), hickoryWood);
    pkHaft.position.set(0, -0.04, -0.18);
    pkHaft.rotation.x = -0.3;
    const pkHead = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.045, 0.36), darkSteel);
    pkHead.position.set(0, 0.22, -0.28);
    pickaxe.add(pkHaft, pkHead);

    const shovel = new THREE.Group();
    const shHaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.62, 8), hickoryWood);
    shHaft.position.set(0, -0.06, -0.18);
    shHaft.rotation.x = -0.3;
    const shScoop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.02), matteAlloy);
    shScoop.position.set(0, 0.24, -0.3);
    shScoop.rotation.x = -0.4;
    shovel.add(shHaft, shScoop);

    const handsaw = new THREE.Group();
    const swHandle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.12, 0.09), walnutWood);
    swHandle.position.set(0, -0.04, -0.12);
    const swBlade = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.088, 0.44), matteAlloy);
    swBlade.position.set(0, -0.02, -0.36);
    const swTeeth = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.016, 0.42), darkSteel);
    swTeeth.position.set(0, -0.068, -0.36);
    handsaw.add(swHandle, swBlade, swTeeth);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x7c7e76, roughness: 0.9, metalness: 0.05 });
    const lashingMat = new THREE.MeshStandardMaterial({ color: 0xa49664, roughness: 0.95, metalness: 0.02 });

    const stoneKnife = new THREE.Group();
    const skHandle = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.12, 0.03), hickoryWood);
    skHandle.position.set(0, -0.08, -0.16);
    const skLash = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.036), lashingMat);
    skLash.position.set(0, -0.015, -0.16);
    const skBlade = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.16, 0.046), stoneMat);
    skBlade.position.set(0, 0.075, -0.175);
    skBlade.rotation.x = -0.15;
    stoneKnife.add(skHandle, skLash, skBlade);

    const stoneHatchet = new THREE.Group();
    const shH = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.44, 7), hickoryWood);
    shH.position.set(0, -0.04, -0.18);
    shH.rotation.x = -0.32;
    const shStone = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.072, 0.12), stoneMat);
    shStone.position.set(0, 0.16, -0.26);
    const shLash = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.078, 0.048), lashingMat);
    shLash.position.set(0, 0.16, -0.23);
    stoneHatchet.add(shH, shStone, shLash);

    const stonePickaxe = new THREE.Group();
    const spH = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.52, 7), hickoryWood);
    spH.position.set(0, -0.04, -0.18);
    spH.rotation.x = -0.3;
    const spHead = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.046, 0.28), stoneMat);
    spHead.position.set(0, 0.18, -0.26);
    const spLash = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.056, 0.056), lashingMat);
    spLash.position.set(0, 0.18, -0.26);
    stonePickaxe.add(spH, spHead, spLash);

    const woodenSpear = new THREE.Group();
    const wsPivot = new THREE.Group();
    wsPivot.position.set(0.02, -0.02, -0.34);
    wsPivot.rotation.x = 0.14;
    const wsShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 1.24, 8), hickoryWood);
    wsShaft.rotation.x = -Math.PI / 2;
    wsShaft.position.set(0, 0, 0);
    const wsFerrule = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.015, 0.06, 8), darkSteel);
    wsFerrule.rotation.x = -Math.PI / 2;
    wsFerrule.position.set(0, 0, -0.58);
    const wsLash = new THREE.Mesh(new THREE.CylinderGeometry(0.0175, 0.0175, 0.055, 8), lashingMat);
    wsLash.rotation.x = -Math.PI / 2;
    wsLash.position.set(0, 0, -0.53);
    const wsTip = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.19, 4), stoneMat);
    wsTip.scale.set(0.45, 1.0, 1.15);
    wsTip.rotation.x = -Math.PI / 2;
    wsTip.position.set(0, 0, -0.70);
    const wsWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0165, 0.14, 8), lashingMat);
    wsWrap.rotation.x = -Math.PI / 2;
    wsWrap.position.set(0, 0, 0.12);
    wsPivot.add(wsShaft, wsFerrule, wsLash, wsTip, wsWrap);
    woodenSpear.add(wsPivot);

    // --- Builder Block (112-tile 8x14 atlas) ---
    const build = new THREE.Group();
    this.buildCubeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.05,
    });
    this.buildCube = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.17, 0.17), this.buildCubeMat);
    this.buildCube.position.set(0, -0.02, -0.26);
    this.buildCube.rotation.set(0.24, 0.48, 0);
    build.add(this.buildCube);

    // --- Medkit ---
    const medkit = new THREE.Group();
    const mPouch = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.12, 0.07), medCloth);
    mPouch.position.set(0, -0.04, -0.24);
    mPouch.rotation.set(0.15, -0.35, 0.08);
    const mCrossH = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.018, 0.074), oliveCrate);
    mCrossH.position.copy(mPouch.position);
    mCrossH.rotation.copy(mPouch.rotation);
    const mCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.06, 0.078), oliveCrate);
    mCrossV.position.copy(mPouch.position);
    mCrossV.rotation.copy(mPouch.rotation);
    medkit.add(mPouch, mCrossH, mCrossV);

    // --- 25. First-Person Bicycle Handlebars ---
    const bikeBars = new THREE.Group();
    const bStem = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.03), darkSteel);
    bStem.position.set(0, -0.06, 0);
    const bBar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.028, 0.028), bluedSteel);
    const bGripL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.036, 0.036), darkSteel);
    bGripL.position.set(-0.24, 0, 0);
    const bGripR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.036, 0.036), darkSteel);
    bGripR.position.set(0.24, 0, 0);
    bikeBars.add(bStem, bBar, bGripL, bGripR);
    bikeBars.position.set(0, -0.04, -0.16);

    // --- 25b. First-Person Dedicated Moped Handlebars (painted cowl, speedo gauge, chrome mirrors, levers) ---
    const mopedBars = new THREE.Group();
    const mpPaintMat = new THREE.MeshStandardMaterial({ color: 0xa8342a, roughness: 0.42, metalness: 0.25 });
    const mpTrimMat = new THREE.MeshStandardMaterial({ color: 0xd6ccb4, roughness: 0.52, metalness: 0.14 });
    const mpMirrorMat = new THREE.MeshStandardMaterial({ color: 0xb7cad6, roughness: 0.14, metalness: 0.92 });
    const mpGaugeCanvas = document.createElement('canvas');
    mpGaugeCanvas.width = 16;
    mpGaugeCanvas.height = 16;
    const mpCtx = mpGaugeCanvas.getContext('2d')!;
    mpCtx.fillStyle = '#1b1d1e';
    mpCtx.fillRect(0, 0, 16, 16);
    mpCtx.fillStyle = '#e0e6da';
    mpCtx.fillRect(2, 2, 12, 12);
    mpCtx.fillStyle = '#25292b';
    mpCtx.fillRect(3, 10, 10, 3);
    mpCtx.fillStyle = '#383c3e';
    mpCtx.fillRect(3, 5, 1, 2);
    mpCtx.fillRect(7, 3, 2, 1);
    mpCtx.fillRect(12, 5, 1, 2);
    mpCtx.fillStyle = '#e0582c';
    mpCtx.fillRect(8, 8, 1, 1);
    mpCtx.fillRect(9, 7, 1, 1);
    mpCtx.fillRect(10, 6, 1, 1);
    const mpGaugeTex = new THREE.CanvasTexture(mpGaugeCanvas);
    mpGaugeTex.colorSpace = THREE.SRGBColorSpace;
    mpGaugeTex.magFilter = THREE.NearestFilter;
    mpGaugeTex.minFilter = THREE.NearestFilter;
    const mpGaugeMat = new THREE.MeshBasicMaterial({ map: mpGaugeTex });

    const mpNeck = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.18, 0.07), mpTrimMat);
    mpNeck.position.set(0, -0.14, 0.02);
    const mpCowl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 0.13), mpPaintMat);
    mpCowl.position.set(0, 0.0, -0.01);
    const mpTilt = 0.42;
    const mpPod = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.08), darkSteel);
    mpPod.position.set(0, 0.062, 0.008);
    mpPod.rotation.x = mpTilt;
    const mpDial = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.012, 0.06), mpGaugeMat);
    const mpDialOff = 0.023;
    mpDial.position.set(
      0,
      0.062 + Math.cos(mpTilt) * mpDialOff,
      0.008 + Math.sin(mpTilt) * mpDialOff,
    );
    mpDial.rotation.x = mpTilt;
    // Inner metal bar ends inside grip collars so caps never Z-fight
    const mpBar = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.03, 0.03), bluedSteel);
    mpBar.position.set(0, -0.005, 0.0);
    const mpPodL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.048, 0.048), darkSteel);
    mpPodL.position.set(-0.175, -0.005, 0.0);
    const mpPodR = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.048, 0.048), darkSteel);
    mpPodR.position.set(0.175, -0.005, 0.0);
    const mpGripL = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.046, 0.046), darkSteel);
    mpGripL.position.set(-0.278, -0.005, 0.0);
    const mpGripR = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.046, 0.046), darkSteel);
    mpGripR.position.set(0.278, -0.005, 0.0);
    const mpLeverL = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.012, 0.016), bluedSteel);
    mpLeverL.position.set(-0.24, -0.008, -0.038);
    mpLeverL.rotation.y = -0.14;
    const mpLeverR = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.012, 0.016), bluedSteel);
    mpLeverR.position.set(0.24, -0.008, -0.038);
    mpLeverR.rotation.y = 0.14;
    // Mirror stems start above switch pods (y = 0.020) and terminate cleanly beneath mirror bottom (y = 0.136)
    const mpStemL = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.116, 0.014), bluedSteel);
    mpStemL.position.set(-0.205, 0.078, 0.0);
    const mpStemR = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.116, 0.014), bluedSteel);
    mpStemR.position.set(0.205, 0.078, 0.0);
    const mpMirrorL = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.058, 0.022), darkSteel);
    mpMirrorL.position.set(-0.235, 0.165, 0.0);
    const mpMirrorR = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.058, 0.022), darkSteel);
    mpMirrorR.position.set(0.235, 0.165, 0.0);
    // Mirror glass back face at z = 0.013 clears mirror front face (z = 0.011)
    const mpGlassL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.044, 0.008), mpMirrorMat);
    mpGlassL.position.set(-0.235, 0.165, 0.017);
    const mpGlassR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.044, 0.008), mpMirrorMat);
    mpGlassR.position.set(0.235, 0.165, 0.017);
    mopedBars.add(
      mpNeck,
      mpCowl,
      mpPod,
      mpDial,
      mpBar,
      mpPodL,
      mpPodR,
      mpGripL,
      mpGripR,
      mpLeverL,
      mpLeverR,
      mpStemL,
      mpStemR,
      mpMirrorL,
      mpMirrorR,
      mpGlassL,
      mpGlassR,
    );
    mopedBars.position.set(0, -0.03, -0.17);

    // --- 26. First-Person Kayak Double-Bladed Paddle ---
    const kayakPaddle = new THREE.Group();
    const paddleBladeMat = new THREE.MeshStandardMaterial({ color: 0xc97b2b, roughness: 0.55, metalness: 0.12 });
    const kShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.05, 8), darkSteel);
    kShaft.rotation.z = Math.PI / 2;
    const kGripL = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.14, 8), lashingMat);
    kGripL.rotation.z = Math.PI / 2;
    kGripL.position.set(-0.20, 0, 0);
    const kGripR = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.14, 8), lashingMat);
    kGripR.rotation.z = Math.PI / 2;
    kGripR.position.set(0.20, 0, 0);
    const kBladeL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.095, 0.014), paddleBladeMat);
    kBladeL.position.set(-0.62, 0, 0);
    kBladeL.rotation.x = 0.25;
    const kBladeR = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.095, 0.014), paddleBladeMat);
    kBladeR.position.set(0.62, 0, 0);
    kBladeR.rotation.x = -0.35;
    kayakPaddle.add(kShaft, kGripL, kGripR, kBladeL, kBladeR);
    kayakPaddle.position.set(0, -0.15, -0.22);

    const newFirearms = buildNewFirearmModels(this.attMats);
    for (const [k, s] of Object.entries(newFirearms.sockets)) {
      this.weaponSockets[k as HotbarSlotMode] = s;
    }

    this.models = {
      empty_hand: emptyHand,
      rifle_3006: rifle,
      carbine_300blk: carbine,
      shotgun_12ga: shotgun,
      lever_3030: lever,
      revolver_357: revolver,
      revolver_44mag: revolver44,
      revolver_45_wheelgun: revolver45,
      revolver_22_kit: revolver22,
      carbine_556: carbine556,
      pistol_9mm: pistol9mm,
      mp5_smg: mp5Smg,
      dbl_12ga: dbl12ga,
      trail_22lr: trail22,
      trench_1897: trench1897,
      akm_762: akm762,
      hunting_bow: huntingBow,
      slingshot,
      slingshot_pro: slingshotPro,
      ...(newFirearms.models as Record<
        | 'm24_sniper' | 'barrett_50' | 'svd_dragunov' | 'mk14_ebr'
        | 'scar_h' | 'aug_a3' | 'famas_f1' | 'galil_ace' | 'sks_classic'
        | 'p90_pdw' | 'vector_45' | 'ump45_smg' | 'uzi_micro'
        | 'saiga_12' | 'benelli_m4' | 'ksg_12'
        | 'pistol_1911' | 'deagle_50' | 'mac10_9mm' | 'crossbow_tac',
        THREE.Group
      >),
      crowbar,
      hatchet,
      fire_axe: fireAxe,
      spiked_bat: spikedBat,
      machete,
      pickaxe,
      shovel,
      handsaw,
      stone_knife: stoneKnife,
      stone_hatchet: stoneHatchet,
      stone_pickaxe: stonePickaxe,
      wooden_spear: woodenSpear,
      copper_pipe_club: copperPipeClub,
      copper_blade: copperBlade,
      pipe_shotgun: pipeShotgun,
      pipe_smg: pipeSmg,
      vault_carbine: vaultCarbine,
      vault_pdw: vaultPdw,
      axe,
      build,
      medkit,
      bicycle: bikeBars,
      moped: mopedBars,
      kayak: kayakPaddle,
    };
    upgradeOriginalFirearmsDetail(this.models, this.attMats);

    // Ergonomic per-weapon Arm Grip Poses:
    // Right forearm angles from right shoulder (+X,+Z) onto grip; left forearm angles from LEFT shoulder (-X,+Z)
    // (negative rotY swings the +Z sleeve toward -X left shoulder!) onto each weapon's actual handguard/forend.
    const riflePose: ArmGripPose = {
      rightPos: [0.036, -0.072, 0.145],
      rightRot: [0.14, -0.22, 0.06],
      leftPos: [-0.022, -0.056, -0.165],
      leftRot: [0.14, -0.58, 0.14],
      leftVisible: true,
      adsY: -0.066,
    };
    const shotgunPose: ArmGripPose = {
      rightPos: [0.038, -0.074, 0.155],
      rightRot: [0.13, -0.21, 0.06],
      leftPos: [-0.02, -0.058, -0.22],
      leftRot: [0.13, -0.54, 0.12],
      leftVisible: true,
      adsY: -0.056,
    };
    const pistolPose: ArmGripPose = {
      rightPos: [0.028, -0.082, 0.095],
      rightRot: [0.22, -0.20, 0.06],
      leftPos: [-0.028, -0.092, 0.08],
      leftRot: [0.22, -0.46, 0.12],
      leftVisible: true,
      adsY: -0.048,
    };
    const oneHandToolPose: ArmGripPose = {
      rightPos: [0.03, -0.12, -0.02],
      rightRot: [0.3, -0.18, 0.06],
      leftPos: [-0.28, -0.22, 0.04],
      leftRot: [0.1, -0.25, 0],
      leftVisible: false,
      adsY: -0.07,
    };
    const twoHandToolPose: ArmGripPose = {
      rightPos: [0.036, -0.125, -0.015],
      rightRot: [0.28, -0.2, 0.06],
      leftPos: [-0.03, -0.16, -0.025],
      leftRot: [0.28, -0.48, 0.12],
      leftVisible: true,
      adsY: -0.07,
    };

    this.armPoses = {
      empty_hand: {
        rightPos: [0.10, -0.25, 0.04],
        rightRot: [0.22, -0.24, 0.12],
        leftPos: [-0.42, -0.25, 0.04],
        leftRot: [0.22, -0.24, -0.12],
        leftVisible: true,
        adsY: -0.18,
      },
      rifle_3006: { ...riflePose, leftPos: [-0.02, -0.056, -0.155], leftRot: [0.14, -0.58, 0.14], adsY: -0.068 },
      carbine_300blk: { ...riflePose, leftPos: [-0.022, -0.052, -0.195], leftRot: [0.12, -0.60, 0.15], adsY: -0.064 },
      shotgun_12ga: shotgunPose,
      lever_3030: { ...riflePose, leftPos: [-0.02, -0.052, -0.175], leftRot: [0.14, -0.58, 0.14], adsY: -0.052 },
      revolver_357: pistolPose,
      revolver_44mag: { ...pistolPose, adsY: -0.056 },
      revolver_45_wheelgun: { ...pistolPose, adsY: -0.05 },
      revolver_22_kit: { ...pistolPose, adsY: -0.042 },
      carbine_556: { ...riflePose, leftPos: [-0.022, -0.052, -0.195], leftRot: [0.12, -0.60, 0.15], adsY: -0.066 },
      pistol_9mm: pistolPose,
      mp5_smg: { ...riflePose, leftPos: [-0.022, -0.06, -0.18], leftRot: [0.13, -0.58, 0.14], adsY: -0.056 },
      dbl_12ga: { ...shotgunPose, leftPos: [-0.02, -0.054, -0.165] },
      trail_22lr: { ...riflePose, leftPos: [-0.02, -0.05, -0.14], adsY: -0.032 },
      trench_1897: shotgunPose,
      akm_762: { ...riflePose, leftPos: [-0.022, -0.056, -0.185], leftRot: [0.13, -0.62, 0.15], adsY: -0.055 },
      hunting_bow: {
        rightPos: [0.082, -0.068, -0.118],
        rightRot: [0.16, 0.38, -0.82],
        leftPos: [-0.036, -0.112, -0.255],
        leftRot: [0.06, -0.24, 0.04],
        leftVisible: true,
        adsY: -0.075,
      },
      slingshot: {
        rightPos: [0.03, -0.04, 0.02],
        rightRot: [0.04, -0.12, 0.0],
        leftPos: [-0.08, -0.06, -0.10],
        leftRot: [0.08, -0.25, 0.05],
        leftVisible: true,
        adsY: -0.048,
      },
      slingshot_pro: {
        rightPos: [0.03, -0.042, 0.022],
        rightRot: [0.04, -0.12, 0.0],
        leftPos: [-0.08, -0.06, -0.10],
        leftRot: [0.08, -0.25, 0.05],
        leftVisible: true,
        adsY: -0.056,
      },
      crowbar: oneHandToolPose,
      hatchet: oneHandToolPose,
      fire_axe: twoHandToolPose,
      spiked_bat: twoHandToolPose,
      machete: oneHandToolPose,
      pickaxe: twoHandToolPose,
      shovel: twoHandToolPose,
      handsaw: {
        rightPos: [0.03, -0.11, 0.04],
        rightRot: [0.18, -0.14, 0.04],
        leftPos: [-0.26, -0.18, 0.02],
        leftRot: [0.1, -0.25, 0],
        leftVisible: false,
        adsY: -0.07,
      },
      stone_knife: oneHandToolPose,
      stone_hatchet: oneHandToolPose,
      stone_pickaxe: twoHandToolPose,
      wooden_spear: twoHandToolPose,
      copper_pipe_club: oneHandToolPose,
      copper_blade: oneHandToolPose,
      pipe_shotgun: { ...pistolPose, adsY: -0.054 },
      pipe_smg: { ...riflePose, leftPos: [-0.022, -0.078, -0.22], leftRot: [0.1, -0.52, 0.12], adsY: -0.052 },
      vault_carbine: { ...riflePose, leftPos: [-0.022, -0.052, -0.2], leftRot: [0.12, -0.6, 0.15], adsY: -0.062 },
      vault_pdw: { ...riflePose, leftPos: [-0.022, -0.058, -0.18], leftRot: [0.13, -0.58, 0.14], adsY: -0.056 },
      axe: twoHandToolPose,
      build: {
        rightPos: [0.06, -0.12, -0.09],
        rightRot: [0.22, -0.25, 0.1],
        leftPos: [-0.09, -0.12, -0.09],
        leftRot: [0.22, -0.25, -0.1],
        leftVisible: true,
        adsY: -0.07,
      },
      medkit: {
        rightPos: [0.05, -0.12, -0.09],
        rightRot: [0.22, -0.22, 0.08],
        leftPos: [-0.08, -0.12, -0.09],
        leftRot: [0.22, -0.22, -0.08],
        leftVisible: true,
        adsY: -0.07,
      },
      bicycle: {
        rightPos: [0.18, -0.06, -0.08],
        rightRot: [0.2, -0.18, 0.1],
        leftPos: [-0.18, -0.06, -0.08],
        leftRot: [0.2, -0.18, -0.1],
        leftVisible: true,
        adsY: 0,
      },
      moped: {
        rightPos: [0.22, -0.055, -0.10],
        rightRot: [0.18, -0.14, 0.08],
        leftPos: [-0.22, -0.055, -0.10],
        leftRot: [0.18, 0.14, -0.08],
        leftVisible: true,
        adsY: 0,
      },
      ...(newFirearms.poses as Record<
        | 'm24_sniper' | 'barrett_50' | 'svd_dragunov' | 'mk14_ebr'
        | 'scar_h' | 'aug_a3' | 'famas_f1' | 'galil_ace' | 'sks_classic'
        | 'p90_pdw' | 'vector_45' | 'ump45_smg' | 'uzi_micro'
        | 'saiga_12' | 'benelli_m4' | 'ksg_12'
        | 'pistol_1911' | 'deagle_50' | 'mac10_9mm' | 'crossbow_tac',
        ArmGripPose
      >),
      kayak: {
        rightPos: [0.20, -0.12, -0.10],
        rightRot: [0.18, -0.14, 0.08],
        leftPos: [-0.20, -0.12, -0.10],
        leftRot: [0.18, 0.14, -0.08],
        leftVisible: true,
        adsY: 0,
      },
    };

    for (const grp of Object.values(this.models)) {
      grp.visible = false;
      this.weaponPivot.add(grp);
    }
    this.models[this.activeMode].visible = true;

    // Fix texture stretching across ALL held arms, firearms, tools & props by applying physical world-space UVs
    // to every unique BoxGeometry AND CylinderGeometry under this.root (skipping buildCube which uses tile-atlas UVs).
    applyWeaponTreeUVs(this.root, this.buildCube, 0.14);

    this.muzzleFlash = new BillboardMuzzleFlash(0.32, 18);
    this.muzzleFlash.sprite.position.set(0, 0.025, -0.74);
    this.weaponPivot.add(this.muzzleFlash.sprite);
  }

  setTeamColor(hex: number | null): void {
    const visible = hex !== null && Number.isFinite(hex);
    if (visible) {
      this.teamArmbandMat.color.setHex(hex);
      this.teamArmbandMat.emissive.setHex(hex).multiplyScalar(0.18);
    }
    for (let i = 0; i < this.teamArmbands.length; i++) {
      this.teamArmbands[i].visible = visible;
    }
  }

  setMode(mode: HotbarSlotMode, instant = false): void {
    if (this.activeMode === mode && this.switchPhase === 'idle') return;
    if (instant) {
      this.models[this.activeMode].visible = false;
      this.activeMode = mode;
      this.models[this.activeMode].visible = true;
      this.switchPhase = 'idle';
      this.switchTimer = 0;
      this.switchPendingMode = null;
      this.activeAttachmentsKey = '';
      this.rebuildAttachmentMeshes();
      return;
    }
    this.switchPendingMode = mode;
    if (this.switchPhase !== 'drop') {
      this.switchPhase = 'drop';
      this.switchTimer = this.switchDropDur;
    }
  }

  /** Subtle drop/rise animation when switching between two hotbar items that share the same viewmodel mode (e.g. blocks). */
  triggerSwitch(): void {
    if (this.switchPhase === 'idle') {
      this.switchPendingMode = this.activeMode;
      this.switchPhase = 'drop';
      this.switchTimer = this.switchDropDur;
    }
  }

  setAttachments(loadout?: WeaponAttachmentLoadout | null): void {
    const next = loadout ?? {};
    const key = `${this.activeMode}|${next.optic ?? ''}|${next.muzzle ?? ''}|${next.underbarrel ?? ''}|${next.mag ?? ''}|${next.rail ?? ''}|${next.stock ?? ''}`;
    if (key === this.activeAttachmentsKey) return;
    this.activeAttachmentsKey = key;
    this.activeAttachments = { ...next };
    this.rebuildAttachmentMeshes();
  }

  private clearAttachmentMeshes(): void {
    while (this.attachmentMountGroup.children.length > 0) {
      const ch = this.attachmentMountGroup.children[0];
      ch.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      this.attachmentMountGroup.remove(ch);
    }
  }

  private rebuildAttachmentMeshes(): void {
    this.clearAttachmentMeshes();
    const sock = this.weaponSockets[this.activeMode];
    if (!sock) return;
    const slots: AttachmentSlot[] = ['optic', 'muzzle', 'underbarrel', 'rail', 'mag', 'stock'];
    for (const slot of slots) {
      const id = this.activeAttachments[slot];
      const pos = sock[slot];
      if (!id || !pos) continue;
      const g = buildAttachmentMeshGroup(slot, id, this.attMats);
      g.position.set(pos[0], pos[1], pos[2]);
      this.attachmentMountGroup.add(g);
    }
  }

  setBuildBlockTile(
    albedoTex: THREE.Texture,
    normalTex: THREE.Texture,
    roughnessTex: THREE.Texture,
    tileId: number,
    isGlass = false,
  ): void {
    const cols = ATLAS_COLS;
    const rows = ATLAS_ROWS;
    const col = tileId % cols;
    const row = Math.floor(tileId / cols);
    const pad = 0.0014;
    const u0 = col / cols + pad;
    const u1 = (col + 1) / cols - pad;
    const v0 = (rows - 1 - row) / rows + pad;
    const v1 = (rows - row) / rows - pad;

    const uvAttr = this.buildCube.geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let f = 0; f < 6; f++) {
      const base = f * 4;
      uvAttr.setXY(base + 0, u0, v1);
      uvAttr.setXY(base + 1, u1, v1);
      uvAttr.setXY(base + 2, u0, v0);
      uvAttr.setXY(base + 3, u1, v0);
    }
    uvAttr.needsUpdate = true;

    const transparencyChanged = this.buildCubeMat.transparent !== isGlass;
    this.buildCubeMat.map = albedoTex;
    this.buildCubeMat.normalMap = normalTex;
    this.buildCubeMat.roughnessMap = roughnessTex;
    this.buildCubeMat.normalScale.set(0.65, 0.65);
    this.buildCubeMat.transparent = isGlass;
    this.buildCubeMat.opacity = isGlass ? 0.72 : 1.0;
    if (transparencyChanged) {
      this.buildCubeMat.needsUpdate = true;
    }
  }

  triggerFire(recoilStrength: number, suppressed: boolean, muzzleFlashMult = 1.0, shotIntervalSec = 0.14): void {
    // Crisp Valve-inspired snappy rearward kick + subtle roll twist
    this.recoilZ = Math.min(0.18, this.recoilZ + 0.064 * recoilStrength);
    this.recoilPitch = Math.min(0.34, this.recoilPitch + 0.115 * recoilStrength);
    this.recoilRoll += (Math.random() - 0.5) * 0.068 * recoilStrength;
    this.actionCycleAlpha = 1.0;
    this.lastActionCycleSpeed = Math.max(1.8, Math.min(18.0, 1.0 / Math.max(0.045, shotIntervalSec * 0.92)));
    if (!suppressed && this.activeMode !== 'hunting_bow' && this.activeMode !== 'slingshot' && this.activeMode !== 'slingshot_pro' && this.activeMode !== 'crossbow_tac' && muzzleFlashMult > 0.05) {
      const sock = this.weaponSockets[this.activeMode];
      const suppExtend = this.activeAttachments.muzzle?.includes('supp') ? -0.18 : 0;
      const jitterX = (Math.random() - 0.5) * 0.022;
      const jitterY = (Math.random() - 0.5) * 0.022;
      this.muzzleFlash.sprite.position.set(jitterX, (sock?.muzzleY ?? 0.025) + jitterY, (sock?.muzzleZ ?? -0.68) + suppExtend);
      const baseScale = Math.max(0.55, Math.min(1.65, muzzleFlashMult * (0.85 + recoilStrength * 0.28)));
      const flashDur = Math.max(0.028, Math.min(0.068, shotIntervalSec * 0.52));
      this.muzzleFlash.trigger(baseScale, flashDur);
      this.muzzleFlashTimer = flashDur;
    }
  }

  /** Returns the exact world-space tip of the currently held weapon barrel (tracks lean, recoil & ADS!). */
  getMuzzleWorldPos(out: THREE.Vector3): THREE.Vector3 {
    const sock = this.weaponSockets[this.activeMode];
    const suppExtend = this.activeAttachments.muzzle?.includes('supp') ? -0.18 : 0;
    this.root.updateMatrixWorld(true);
    out.set(0, sock?.muzzleY ?? 0.025, (sock?.muzzleZ ?? -0.68) + suppExtend);
    return this.weaponPivot.localToWorld(out);
  }

  triggerSwing(heavy = false): void {
    this.swingAlpha = 1.0;
    this.swingHeavy = heavy;
  }

  update(params: ViewmodelUpdateParams): void {
    const {
      dt,
      ads,
      wallDistanceM,
      bobOffsetX,
      bobOffsetY,
      bobRoll,
      heartRateBpm,
      leanAmount,
      timeSec,
      isSwimming,
      swimPhase,
      onLadder = false,
      ladderPhase = 0,
      isSprinting = false,
      reloadAlpha = 0,
      chargeAlpha = 0,
      bowDrawAlpha = 0,
      sawingActive = false,
      miningActive = false,
      activeLight = 'none',
      lightOn = false,
      scopedHideViewmodel = false,
      bikeHeadYawOffset = 0,
      bikeSteerAngle = 0,
      kayakPaddlePhase = 0,
      kayakSteerAngle = 0,
      watchEquipped = false,
      lookDeltaYaw = 0,
      lookDeltaPitch = 0,
      moveSpeedMs = 0,
      landingDip = 0,
      armTremor = 1.0,
      laserColor = null,
      laserDistM = 28,
      adsSpeedMult = 1.0,
      shovePhase = 0,
      eatProgress = 0,
      foodPropKind = 'none',
    } = params;
    this.wristWatchGroup.visible = Boolean(watchEquipped) && !(this.activeMode === 'hunting_bow' && this.adsAlpha > 0.25);

    const isFirearm =
      this.activeMode === 'rifle_3006' ||
      this.activeMode === 'carbine_300blk' ||
      this.activeMode === 'shotgun_12ga' ||
      this.activeMode === 'lever_3030' ||
      this.activeMode === 'revolver_357' ||
      this.activeMode === 'revolver_44mag' ||
      this.activeMode === 'revolver_45_wheelgun' ||
      this.activeMode === 'revolver_22_kit' ||
      this.activeMode === 'carbine_556' ||
      this.activeMode === 'pistol_9mm' ||
      this.activeMode === 'mp5_smg' ||
      this.activeMode === 'dbl_12ga' ||
      this.activeMode === 'trail_22lr' ||
      this.activeMode === 'trench_1897' ||
      this.activeMode === 'akm_762' ||
      this.activeMode === 'hunting_bow' ||
      this.activeMode === 'slingshot' ||
      this.activeMode === 'slingshot_pro' ||
      this.activeMode === 'm24_sniper' ||
      this.activeMode === 'barrett_50' ||
      this.activeMode === 'svd_dragunov' ||
      this.activeMode === 'mk14_ebr' ||
      this.activeMode === 'scar_h' ||
      this.activeMode === 'aug_a3' ||
      this.activeMode === 'famas_f1' ||
      this.activeMode === 'galil_ace' ||
      this.activeMode === 'sks_classic' ||
      this.activeMode === 'p90_pdw' ||
      this.activeMode === 'vector_45' ||
      this.activeMode === 'ump45_smg' ||
      this.activeMode === 'uzi_micro' ||
      this.activeMode === 'saiga_12' ||
      this.activeMode === 'benelli_m4' ||
      this.activeMode === 'ksg_12' ||
      this.activeMode === 'pistol_1911' ||
      this.activeMode === 'deagle_50' ||
      this.activeMode === 'mac10_9mm' ||
      this.activeMode === 'crossbow_tac' ||
      this.activeMode === 'pipe_shotgun' ||
      this.activeMode === 'pipe_smg' ||
      this.activeMode === 'vault_carbine' ||
      this.activeMode === 'vault_pdw';

    const inHandsMode = isSwimming || onLadder;
    if (this.wasInHandsMode && !inHandsMode) {
      this.drawDelayTimer = 0.18;
    }
    this.wasInHandsMode = inHandsMode;
    if (this.drawDelayTimer > 0) this.drawDelayTimer = Math.max(0, this.drawDelayTimer - dt);

    this.swimAlpha += ((isSwimming ? 1 : 0) - this.swimAlpha) * (1 - Math.exp(-13 * dt));
    this.ladderAlpha += ((onLadder && !isSwimming ? 1 : 0) - this.ladderAlpha) * (1 - Math.exp(-15 * dt));
    const sprintRate = isSprinting ? 13.5 : 16.0;
    this.sprintAlpha +=
      ((isSprinting && !ads && !isSwimming && !onLadder && reloadAlpha <= 0 ? 1 : 0) - this.sprintAlpha) *
      (1 - Math.exp(-sprintRate * dt));

    const targetAds = ads && isFirearm && !isSwimming && !onLadder && reloadAlpha <= 0 && this.drawDelayTimer <= 0 ? 1 : 0;
    // Ultra-responsive ADS snap (HL2/CS feel)
    this.adsAlpha += (targetAds - this.adsAlpha) * (1 - Math.exp(-20 * adsSpeedMult * dt));

    const barrelReach = isFirearm && this.activeMode !== 'hunting_bow' && this.activeMode !== 'slingshot' && this.activeMode !== 'slingshot_pro' && this.activeMode !== 'crossbow_tac' ? 0.78 : 0.0;
    const targetTuck =
      barrelReach > 0 && wallDistanceM < barrelReach
        ? Math.max(0, Math.min(1, (barrelReach - wallDistanceM) / 0.45))
        : 0;
    this.coverTuck += (targetTuck - this.coverTuck) * (1 - Math.exp(-16 * dt));

    // Snappy spring-damped recoil recovery
    this.recoilZ *= Math.exp(-17 * dt);
    this.recoilPitch *= Math.exp(-13.5 * dt);
    this.recoilRoll *= Math.exp(-14.5 * dt);
    if (this.actionCycleAlpha > 0) {
      const cycSpeed =
        this.activeMode === 'rifle_3006' || this.activeMode === 'm24_sniper' ? 2.4
          : this.activeMode === 'barrett_50' ? 1.8
            : this.activeMode === 'shotgun_12ga' || this.activeMode === 'trench_1897' || this.activeMode === 'ksg_12' ? 3.1
              : this.activeMode === 'lever_3030' ? 3.6
                : this.lastActionCycleSpeed;
      this.actionCycleAlpha = Math.max(0, this.actionCycleAlpha - dt * cycSpeed);
    }

    // Subtle weapon / item / block drop-and-rise switching animation
    let switchDip = 0;
    if (this.switchPhase === 'drop') {
      this.switchTimer -= dt;
      if (this.switchTimer <= 0) {
        if (this.switchPendingMode && this.switchPendingMode !== this.activeMode) {
          this.models[this.activeMode].visible = false;
          this.activeMode = this.switchPendingMode;
          this.models[this.activeMode].visible = true;
          this.activeAttachmentsKey = '';
          this.rebuildAttachmentMeshes();
        }
        this.switchPendingMode = null;
        this.switchPhase = 'rise';
        this.switchTimer = this.switchRiseDur;
        switchDip = 1;
      } else {
        const u = 1 - this.switchTimer / this.switchDropDur;
        switchDip = u * u;
      }
    } else if (this.switchPhase === 'rise') {
      this.switchTimer -= dt;
      if (this.switchTimer <= 0) {
        this.switchTimer = 0;
        this.switchPhase = 'idle';
        switchDip = 0;
      } else {
        const u = this.switchTimer / this.switchRiseDur;
        switchDip = u * u;
      }
    }

    // Crisp spring-damped weapon sway from mouse/look inertia!
    const swayClamp = 0.052 * (1 - this.adsAlpha * 0.72);
    const swayTargetX = Math.max(-swayClamp, Math.min(swayClamp, -lookDeltaYaw * 0.78));
    const swayTargetY = Math.max(-swayClamp, Math.min(swayClamp, lookDeltaPitch * 0.65));
    const stiffness = 175;
    const damping = 18;
    const fX = (swayTargetX - this.swayX) * stiffness - this.swayVelX * damping;
    const fY = (swayTargetY - this.swayY) * stiffness - this.swayVelY * damping;
    this.swayVelX += fX * dt;
    this.swayVelY += fY * dt;
    this.swayX += this.swayVelX * dt;
    this.swayY += this.swayVelY * dt;

    // Subtle damped spring landing dip
    const dipForce = (landingDip * 0.035 - this.smoothLandDip) * 145 - this.smoothLandVel * 16;
    this.smoothLandVel += dipForce * dt;
    this.smoothLandDip += this.smoothLandVel * dt;

    if (this.swingAlpha > 0) this.swingAlpha = Math.max(0, this.swingAlpha - dt * (this.swingHeavy ? 2.15 : 2.85));
    if (sawingActive) this.sawPhase += dt * 15.5;
    else this.sawPhase *= Math.exp(-10 * dt);
    if (miningActive) this.minePhase += dt * 11.5;
    else this.minePhase *= Math.exp(-10 * dt);

    this.muzzleFlash.update(dt);
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    }

    const pose = this.armPoses[this.activeMode];
    const handsStow = this.drawDelayTimer > 0 ? Math.min(1, this.drawDelayTimer / 0.24) : 0;
    const hideHands = Math.max(this.swimAlpha, this.ladderAlpha, handsStow);

    // Non-linear organic Lissajous / figure-8 weapon bobbing (velocity-scaled, asymmetrical heel strike!)
    const adsDamp = 1 - this.adsAlpha * 0.85;
    const sprintBobDamp = 1 - this.sprintAlpha * 0.68;
    const speedN = Math.min(1.4, moveSpeedMs / 4.4);
    const freq = 4.6 + speedN * 3.8;
    if (speedN > 0.08 && !isSwimming && !onLadder) {
      this.bobLissajousPhase += dt * freq;
    }
    const p = this.bobLissajousPhase;
    // Asymmetrical gravity-weighted stride curve (NOT a linear triangle/sine!)
    const heelDrop = Math.pow(Math.abs(Math.sin(p)), 1.45) * -1 + 0.45;
    const lissX = (Math.sin(p) + Math.sin(p * 3) * 0.14) * 0.011 * speedN;
    const lissY = (heelDrop * 0.012 + Math.cos(p * 2 + 0.35) * 0.004) * speedN;
    const lissRoll = (Math.sin(p - 0.35) * 0.018 + Math.cos(p * 2) * 0.004) * speedN;

    const bobX = (lissX + bobOffsetX * 0.12) * adsDamp * sprintBobDamp;
    const bobY = (lissY + bobOffsetY * 0.10) * adsDamp * sprintBobDamp - this.smoothLandDip;
    const hrMult = (1 + Math.max(0, (heartRateBpm - 70) / 96)) * Math.max(0.75, armTremor);
    const breathY =
      (Math.sin(timeSec * 1.38) * 0.0022 + Math.sin(timeSec * 2.91) * 0.0007) *
      hrMult * (1 - this.adsAlpha * 0.56) * (1 - this.sprintAlpha * 0.68);
    const breathX =
      (Math.cos(timeSec * 0.82) * 0.0017 + Math.sin(timeSec * 1.93) * 0.0006) *
      hrMult * (1 - this.adsAlpha * 0.56) * (1 - this.sprintAlpha * 0.68);

    const hipX = 0.21;
    const hipY = this.activeMode === 'hunting_bow' ? -0.155 : -0.19;
    const hipZ = this.activeMode === 'hunting_bow' ? -0.30 : -0.36;
    const adsX = 0.0;
    const adsY = pose.adsY;
    const adsZ = this.activeMode === 'hunting_bow' ? -0.34 : -0.24;

    let px = hipX + (adsX - hipX) * this.adsAlpha + bobX + breathX + this.swayX;
    let py = hipY + (adsY - hipY) * this.adsAlpha + bobY + breathY + this.swayY - hideHands * 0.36;
    let pz = hipZ + (adsZ - hipZ) * this.adsAlpha + this.recoilZ;

    // Sprint low-ready carry pose
    const isOneHandedGun =
      this.activeMode === 'revolver_357' ||
      this.activeMode === 'revolver_44mag' ||
      this.activeMode === 'revolver_45_wheelgun' ||
      this.activeMode === 'revolver_22_kit' ||
      this.activeMode === 'pistol_9mm' ||
      this.activeMode === 'pistol_1911' ||
      this.activeMode === 'deagle_50' ||
      this.activeMode === 'mac10_9mm' ||
      this.activeMode === 'uzi_micro';
    const spX = isFirearm ? (isOneHandedGun ? -0.055 : -0.092) : -0.028;
    const spY = isFirearm ? (isOneHandedGun ? -0.115 : -0.128) : -0.042;
    const spZ = isFirearm ? 0.048 : 0.018;
    const spSwayX = this.sprintAlpha * Math.sin(p) * 0.011;
    const spSwayY = this.sprintAlpha * Math.pow(Math.abs(Math.sin(p)), 1.5) * -0.009;
    px += this.sprintAlpha * spX + spSwayX;
    py += this.sprintAlpha * spY + spSwayY;
    pz += this.sprintAlpha * spZ;

    const reloadArc = Math.sin(reloadAlpha * Math.PI);
    py -= reloadArc * 0.095;
    px -= reloadArc * 0.04;
    py += chargeAlpha * 0.08;
    pz += chargeAlpha * 0.1;

    const sawStroke = sawingActive ? Math.sin(this.sawPhase) * 0.085 : 0;
    pz += sawStroke;

    const isShovel = this.activeMode === 'shovel';
    const mineStroke = miningActive ? Math.max(0, Math.sin(this.minePhase)) * (isShovel ? 0.5 : 0.65) : 0;
    const shovelScoopZ = isShovel && miningActive ? Math.sin(this.minePhase) * 0.095 : 0;
    const shovelScoopY = isShovel && miningActive ? Math.max(0, -Math.cos(this.minePhase)) * 0.045 : 0;

    pz += this.coverTuck * 0.16 + shovelScoopZ;
    py -= this.coverTuck * 0.06 - shovelScoopY;

    const swingT = this.swingAlpha > 0 ? 1 - this.swingAlpha : 0;
    const isThrustWeapon =
      this.activeMode === 'wooden_spear' ||
      this.activeMode === 'stone_knife';
    let swingWindX = 0;
    let swingWindY = 0;
    let swingStrikeZ = 0;
    let swingRotX = 0;
    let swingRotY = 0;
    let swingRotZ = 0;
    if (swingT > 0) {
      const h = this.swingHeavy ? 1.42 : 1.12;
      if (isThrustWeapon) {
        if (swingT < 0.24) {
          const w = swingT / 0.24;
          const e = w * w;
          swingStrikeZ = e * 0.14 * h;
          swingWindY = -e * 0.025 * h;
          swingRotX = e * 0.06 * h;
        } else if (swingT < 0.50) {
          const s = (swingT - 0.24) / 0.26;
          const e = 1 - Math.pow(1 - s, 3);
          swingStrikeZ = (0.14 - e * 0.44) * h;
          swingWindY = (-0.025 + e * 0.055) * h;
          swingRotX = (0.06 - e * 0.12) * h;
        } else {
          const r = (swingT - 0.50) / 0.50;
          const e = 1 - r * r;
          swingStrikeZ = -0.30 * e * h;
          swingWindY = 0.03 * e * h;
          swingRotX = -0.06 * e * h;
        }
      } else if (swingT < 0.22) {
        const w = swingT / 0.22;
        const e = w * w;
        swingWindX = e * 0.085 * h;
        swingWindY = e * 0.075 * h;
        swingStrikeZ = e * 0.08 * h;
        swingRotX = e * 0.36 * h;
        swingRotY = -e * 0.28 * h;
        swingRotZ = -e * 0.24 * h;
      } else if (swingT < 0.52) {
        const s = (swingT - 0.22) / 0.3;
        const e = 1 - Math.pow(1 - s, 3);
        swingWindX = (0.085 - e * 0.265) * h;
        swingWindY = (0.075 - e * 0.19) * h;
        swingStrikeZ = (0.08 - e * 0.22) * h;
        swingRotX = (0.36 - e * 1.48) * h;
        swingRotY = (-0.28 + e * 0.94) * h;
        swingRotZ = (-0.24 + e * 0.72) * h;
      } else {
        const r = (swingT - 0.52) / 0.48;
        const e = 1 - r * r;
        swingWindX = -0.18 * e * h;
        swingWindY = -0.115 * e * h;
        swingStrikeZ = -0.14 * e * h;
        swingRotX = -1.12 * e * h;
        swingRotY = 0.66 * e * h;
        swingRotZ = 0.48 * e * h;
      }
    }
    const spRotX = isFirearm ? (isOneHandedGun ? -0.44 : -0.38) : -0.12;
    const spRotY = isFirearm ? (isOneHandedGun ? 0.36 : 0.56) : 0.12;
    const spRotZ = isFirearm ? (isOneHandedGun ? 0.18 : 0.15) : 0.04;

    const isBike = this.activeMode === 'bicycle' || this.activeMode === 'moped';
    const isKayak = this.activeMode === 'kayak';
    const strokeSin = Math.sin(kayakPaddlePhase);
    const strokeCos = Math.cos(kayakPaddlePhase);
    if (isBike) {
      const barDist = 0.36;
      const counterYaw = -bikeHeadYawOffset;
      px = Math.sin(counterYaw) * barDist + bobOffsetX * 0.12;
      py = -0.23 + Math.abs(bobOffsetY) * 0.18;
      pz = -Math.cos(counterYaw) * barDist;
    } else if (isKayak) {
      const kDist = 0.42;
      const counterYaw = -bikeHeadYawOffset;
      px = Math.sin(counterYaw) * kDist + strokeSin * 0.065;
      py = -0.30 + Math.abs(strokeCos) * 0.038;
      pz = -Math.cos(counterYaw) * kDist + Math.abs(strokeSin) * 0.025;
    } else {
      px += swingWindX;
      py += swingWindY;
      pz += swingStrikeZ;
    }

    const rotX = isBike
      ? -0.07 + Math.abs(bobOffsetY) * 0.15
      : isKayak
        ? -0.05 + strokeCos * 0.14
        : this.recoilPitch +
          this.swayY * 1.3 +
          this.coverTuck * 0.58 +
          swingRotX -
          mineStroke -
          hideHands * 0.55 +
          this.sprintAlpha * spRotX +
          chargeAlpha * 0.52 -
          reloadArc * 0.32;
    const rotY = isBike
      ? -bikeHeadYawOffset - bikeSteerAngle * 0.28
      : isKayak
        ? -bikeHeadYawOffset - kayakSteerAngle * 0.22 + strokeSin * 0.38
        : -this.coverTuck * 0.42 -
          this.swayX * 1.65 +
          swingRotY +
          this.sprintAlpha * spRotY +
          reloadArc * 0.35;
    const rotZ = isBike
      ? -leanAmount * 0.16 + bobRoll * 1.45
      : isKayak
        ? -leanAmount * 0.12 + strokeSin * 0.52
        : -leanAmount * 0.12 +
          this.recoilRoll -
          this.swayX * 1.2 +
          (bobRoll * 0.45 + lissRoll) * adsDamp * sprintBobDamp +
          this.coverTuck * 0.18 +
          swingRotZ +
          this.sprintAlpha * spRotZ +
          reloadArc * 0.42;

    // First-person L4D2 shove thrust (punchy forward push + cant across chest)
    let shoveX = 0, shoveY = 0, shoveZ = 0, shoveRx = 0, shoveRy = 0, shoveRz = 0;
    if (shovePhase > 0.001) {
      const sp = Math.sin(Math.min(1, shovePhase) * Math.PI);
      shoveX = -sp * 0.085;
      shoveY = sp * 0.042;
      shoveZ = -sp * 0.16;
      shoveRx = sp * 0.22;
      shoveRy = sp * 0.34;
      shoveRz = sp * 0.28;
    }

    // First-person eating/drinking animation (raises item toward mouth with rhythmic chewing/sipping bob)
    let eatX = 0, eatY = 0, eatZ = 0, eatRx = 0, eatRz = 0;
    if (eatProgress > 0.001) {
      const raise = Math.min(1, eatProgress * 4.5);
      const bob = Math.sin(timeSec * 12.5) * 0.018 * raise;
      const tilt = foodPropKind === 'bottle' ? 0.55 : 0.28;
      eatX = -0.14 * raise;
      eatY = 0.10 * raise + bob;
      eatZ = -0.06 * raise;
      eatRx = tilt * raise + bob * 2.2;
      eatRz = 0.22 * raise;
    } else if (foodPropKind !== 'none') {
      eatY = 0.015;
    }

    this.weaponPivot.position.set(
      px + switchDip * 0.032 + shoveX + eatX,
      py - switchDip * 0.165 + shoveY + eatY,
      pz + switchDip * 0.055 + shoveZ + eatZ,
    );
    this.weaponPivot.rotation.set(
      rotX - switchDip * 0.44 + shoveRx + eatRx,
      rotY - switchDip * 0.08 + shoveRy,
      rotZ + switchDip * 0.16 + shoveRz + eatRz,
    );
    this.weaponPivot.visible = hideHands < 0.16 && Math.max(this.swimAlpha, this.ladderAlpha) < 0.12 && !scopedHideViewmodel;
    this.attachmentMountGroup.visible = isFirearm;
    if (scopedHideViewmodel) {
      this.muzzleFlash.sprite.visible = false;
    }

    // Per-weapon mechanical action animations (bolt cycle, pump slide, lever throw, revolver spin, pistol slide!)
    const cyc = Math.sin(this.actionCycleAlpha * Math.PI);
    if (this.boltHandle && this.activeMode === 'rifle_3006') {
      this.boltHandle.rotation.z = cyc * 0.85;
      this.boltHandle.position.z = 0.01 + cyc * 0.065;
    }
    if (this.pumpForend && this.activeMode === 'shotgun_12ga') {
      this.pumpForend.position.z = -0.32 + cyc * 0.09;
    }
    if (this.trenchPumpForend && this.activeMode === 'trench_1897') {
      this.trenchPumpForend.position.z = -0.32 + cyc * 0.09;
    }
    if (this.leverLoop && this.activeMode === 'lever_3030') {
      this.leverLoop.rotation.x = -cyc * 0.65;
    }
    const activeRevCyl = this.revolverCyls[this.activeMode] ?? (this.activeMode === 'revolver_357' ? this.revolverCyl : undefined);
    if (activeRevCyl) {
      activeRevCyl.rotation.z = (activeRevCyl.rotation.z + cyc * dt * 16) % (Math.PI * 2);
    }
    if (this.pistolSlide && this.activeMode === 'pistol_9mm') {
      this.pistolSlide.position.z = cyc * 0.048;
    }

    // Laser beam tracking
    const showLaser = isFirearm && laserColor !== null && this.weaponPivot.visible && !scopedHideViewmodel;
    this.laserBeam.visible = showLaser;
    if (showLaser && laserColor !== null) {
      const sock = this.weaponSockets[this.activeMode];
      const [lx, ly, lz] = sock?.rail ?? [0.032, 0.02, -0.32];
      this.laserBeam.position.set(lx + 0.008, ly, lz - 0.038);
      this.laserBeam.scale.set(1, 1, Math.max(1, Math.min(48, laserDistM)));
      (this.laserBeam.material as THREE.MeshBasicMaterial).color.setHex(laserColor);
    }

    // Arms gripping active weapon/tool (plus subtle bike/kayak arm articulation!)
    const pumpShift = (this.activeMode === 'shotgun_12ga' || this.activeMode === 'trench_1897') ? cyc * 0.08 : 0;
    const kayakArmShiftR = isKayak ? strokeSin * 0.04 : 0;
    const kayakArmShiftL = isKayak ? -strokeSin * 0.04 : 0;
    const drawArmPull =
      this.activeMode === 'hunting_bow'
        ? bowDrawAlpha * 0.16
        : (this.activeMode === 'slingshot' || this.activeMode === 'slingshot_pro')
          ? bowDrawAlpha * 0.155
          : 0;
    const bowDrawLiftY = this.activeMode === 'hunting_bow' ? bowDrawAlpha * 0.028 : 0;
    this.rightGripArm.position.set(
      pose.rightPos[0],
      pose.rightPos[1] + bowDrawLiftY + (isBike ? Math.abs(bobOffsetY) * 0.06 : isKayak ? strokeCos * 0.025 : (this.activeMode === 'slingshot' || this.activeMode === 'slingshot_pro') ? -bowDrawAlpha * 0.012 : 0),
      pose.rightPos[2] + drawArmPull + kayakArmShiftR,
    );
    this.rightGripArm.rotation.set(pose.rightRot[0] + (isKayak ? strokeCos * 0.08 : 0), pose.rightRot[1], pose.rightRot[2]);

    const leftReloadDrop = reloadAlpha > 0.12 && reloadAlpha < 0.85 ? Math.sin(((reloadAlpha - 0.12) / 0.73) * Math.PI) * 0.14 : 0;
    const hideLeftForLight =
      !isBike && !isKayak && lightOn && activeLight !== 'none' && !scopedHideViewmodel && this.adsAlpha < 0.6;
    this.leftGripArm.visible = pose.leftVisible && !hideLeftForLight;
    this.leftGripArm.position.set(
      pose.leftPos[0],
      pose.leftPos[1] - leftReloadDrop + (isBike ? Math.abs(bobOffsetY) * 0.06 : isKayak ? -strokeCos * 0.025 : 0),
      pose.leftPos[2] + pumpShift + kayakArmShiftL,
    );
    this.leftGripArm.rotation.set(pose.leftRot[0] + leftReloadDrop * 2.2 + (isKayak ? -strokeCos * 0.08 : 0), pose.leftRot[1], pose.leftRot[2]);

    // Compound Bow: flexing split carbon limbs + spinning eccentric cams + exact vector-anchored string & dual buss cables
    if (this.activeMode === 'hunting_bow') {
      const pullZ = bowDrawAlpha * 0.16;
      this.bowArrowGroup.position.set(0, 0, pullZ);
      const topAngle = 0.34 + bowDrawAlpha * 0.20;
      const botAngle = -0.34 - bowDrawAlpha * 0.20;
      if (this.bowTopLimb && this.bowBotLimb) {
        this.bowTopLimb.rotation.x = topAngle;
        this.bowBotLimb.rotation.x = botAngle;
      }
      if (this.bowTopCam && this.bowBotCam) {
        this.bowTopCam.rotation.x = -bowDrawAlpha * 1.35;
        this.bowBotCam.rotation.x = bowDrawAlpha * 1.35;
      }
      if (this.bowStringMat) {
        // Keep taut string crisp in hipfire and subtly softer when aiming right past it in ADS so pins stay crystal clear
        this.bowStringMat.opacity = 1.0 - this.adsAlpha * 0.62;
      }
      if (this.bowStringTop && this.bowStringBot) {
        const BOW_Z = -0.38;
        const armLen = 0.225;
        const camTopY = 0.18 + Math.cos(topAngle) * armLen;
        const camTopZ = BOW_Z + Math.sin(topAngle) * armLen;
        const camBotY = -0.18 - Math.cos(botAngle) * armLen;
        const camBotZ = BOW_Z - Math.sin(botAngle) * armLen;
        // Back groove of each cam wheel (radius 0.024)
        const topStrY = camTopY - 0.006;
        const topStrZ = camTopZ + 0.024;
        const botStrY = camBotY + 0.006;
        const botStrZ = camBotZ + 0.024;
        const nockY = 0.026;
        const nockZ = BOW_Z + 0.099 + pullZ;

        const alignSeg3D = (
          mesh: THREE.Mesh,
          ax: number, ay: number, az: number,
          bx: number, by: number, bz: number,
        ) => {
          const dx = bx - ax;
          const dy = by - ay;
          const dz = bz - az;
          const len = Math.max(0.015, Math.hypot(dx, dy, dz));
          mesh.scale.set(1, len, 1);
          mesh.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
          _vmBandDir.set(dx / len, dy / len, dz / len);
          mesh.quaternion.setFromUnitVectors(_vmYAxis, _vmBandDir);
        };
        alignSeg3D(this.bowStringTop, 0, nockY, nockZ, 0, topStrY, topStrZ);
        alignSeg3D(this.bowStringBot, 0, botStrY, botStrZ, 0, nockY, nockZ);
        if (this.bowCableTop && this.bowCableBot) {
          alignSeg3D(this.bowCableTop, 0.014, camTopY, camTopZ, 0.018, -0.008, BOW_Z + 0.095);
          alignSeg3D(this.bowCableBot, 0.014, camBotY, camBotZ, 0.018, -0.008, BOW_Z + 0.095);
        }
      }
    } else if (
      this.activeMode === 'slingshot' &&
      this.slingshotBandL &&
      this.slingshotBandR &&
      this.slingshotPouch &&
      this.slingshotRock
    ) {
      // Slingshot: both rubberbands connect cleanly from fork tips to drawn pouch & stretch dynamically!
      const tipX = 0.042 + Math.sin(0.56) * 0.050;
      const tipY = 0.02 + Math.cos(0.56) * 0.050;
      const tipZ = -0.18;
      const pouchY = 0.058 - bowDrawAlpha * 0.012;
      const pouchZ = -0.115 + bowDrawAlpha * 0.165;
      const thin = 1.0 - bowDrawAlpha * 0.3;
      this.slingshotPouch.position.set(0, pouchY, pouchZ);
      this.slingshotPouch.rotation.x = bowDrawAlpha * 0.14;
      this.slingshotRock.position.set(0, pouchY, pouchZ - 0.010);
      this.slingshotRock.visible = reloadAlpha < 0.1;

      const updateBand = (mesh: THREE.Mesh, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
        const dx = bx - ax;
        const dy = by - ay;
        const dz = bz - az;
        const len = Math.max(0.01, Math.hypot(dx, dy, dz));
        mesh.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
        mesh.scale.set(thin, thin, len);
        _vmBandDir.set(dx / len, dy / len, dz / len);
        mesh.quaternion.setFromUnitVectors(_vmZAxis, _vmBandDir);
      };
      updateBand(this.slingshotBandL, -tipX, tipY, tipZ, -0.014, pouchY, pouchZ);
      updateBand(this.slingshotBandR, tipX, tipY, tipZ, 0.014, pouchY, pouchZ);
    } else if (
      this.activeMode === 'slingshot_pro' &&
      this.slingshotProBandL &&
      this.slingshotProBandR &&
      this.slingshotProPouch &&
      this.slingshotProRock
    ) {
      const tipX = 0.044 + Math.sin(0.50) * 0.054;
      const tipY = 0.03 + Math.cos(0.50) * 0.054;
      const tipZ = -0.184;
      const pouchY = 0.06 - bowDrawAlpha * 0.012;
      const pouchZ = -0.115 + bowDrawAlpha * 0.175;
      const thin = 1.0 - bowDrawAlpha * 0.3;
      this.slingshotProPouch.position.set(0, pouchY, pouchZ);
      this.slingshotProPouch.rotation.x = bowDrawAlpha * 0.14;
      this.slingshotProRock.position.set(0, pouchY, pouchZ - 0.010);
      this.slingshotProRock.visible = reloadAlpha < 0.1;

      const updateBand = (mesh: THREE.Mesh, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
        const dx = bx - ax;
        const dy = by - ay;
        const dz = bz - az;
        const len = Math.max(0.01, Math.hypot(dx, dy, dz));
        mesh.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
        mesh.scale.set(thin, thin, len);
        _vmBandDir.set(dx / len, dy / len, dz / len);
        mesh.quaternion.setFromUnitVectors(_vmZAxis, _vmBandDir);
      };
      updateBand(this.slingshotProBandL, -tipX, tipY, tipZ, -0.015, pouchY, pouchZ);
      updateBand(this.slingshotProBandR, tipX, tipY, tipZ, 0.015, pouchY, pouchZ);
    }

    // Off-Hand [L] Handheld Light (Flashlight, Torch, Green/Amber Glowstick)
    const showOffLight = lightOn && activeLight !== 'none' && hideHands < 0.5 && !scopedHideViewmodel && this.adsAlpha < 0.6;
    this.offhandLightGroup.visible = showOffLight;
    if (showOffLight) {
      const tipMat = this.lightTipMesh.material as THREE.MeshBasicMaterial;
      if (activeLight === 'hand_torch') {
        tipMat.color.setHex(0xffa038);
        this.lightTipMesh.scale.set(1.3, 1.8 + Math.sin(timeSec * 18) * 0.25, 1.3);
      } else if (activeLight === 'glowstick_green') {
        tipMat.color.setHex(0x6dff8c);
        this.lightTipMesh.scale.set(0.75, 2.2, 0.75);
      } else if (activeLight === 'glowstick_amber') {
        tipMat.color.setHex(0xffc65c);
        this.lightTipMesh.scale.set(0.75, 2.2, 0.75);
      } else {
        tipMat.color.setHex(0xfff5dc);
        this.lightTipMesh.scale.set(1.1, 1.0, 1.1);
      }
      this.offhandLightGroup.position.set(-0.25 + bobX * 0.6, -0.18 + bobY * 0.6 + breathY, -0.34);
    }

    // Ladder Climbing Arms (hide first-person hands completely while swimming or scoped)
    this.swimHandsGroup.visible = this.ladderAlpha > 0.08 && !isSwimming && !scopedHideViewmodel && this.drawDelayTimer <= 0;
    if (this.swimHandsGroup.visible) {
      if (this.ladderAlpha > this.swimAlpha) {
        // Hand-over-hand ladder rung climbing!
        const lUp = Math.sin(ladderPhase);
        const rUp = -lUp;
        this.leftSwimArm.position.set(-0.19, -0.14 + lUp * 0.14, -0.34);
        this.leftSwimArm.rotation.set(0.42 + lUp * 0.25, 0.08, 0.05);
        this.rightSwimArm.position.set(0.19, -0.14 + rUp * 0.14, -0.34);
        this.rightSwimArm.rotation.set(0.42 + rUp * 0.25, -0.08, -0.05);
      } else {
        // Fluid breaststroke swim sweep
        const reach = Math.cos(swimPhase);
        const sweep = Math.sin(swimPhase);
        const liftY = -0.24 + (1 - this.swimAlpha) * -0.16 + Math.sin(swimPhase * 2) * 0.025;
        this.leftSwimArm.position.set(-0.16 - Math.max(0, sweep) * 0.14, liftY, -0.28 - reach * 0.13);
        this.leftSwimArm.rotation.set(-0.18 + reach * 0.22, 0.24 + sweep * 0.42, 0.12);
        this.rightSwimArm.position.set(0.16 + Math.max(0, sweep) * 0.14, liftY, -0.28 - reach * 0.13);
        this.rightSwimArm.rotation.set(-0.18 + reach * 0.22, -0.24 - sweep * 0.42, -0.12);
      }
    }
  }

  setClothingAppearance(gear: NetGearSignature | null | undefined, outfitHex: number): void {
    const key = JSON.stringify([outfitHex, gear?.jacket ?? null, gear?.undersuit ?? null, gear?.vest ?? null, gear?.boots ?? null]);
    if (key === this.lastClothingKey) return;
    this.lastClothingKey = key;

    const specs = resolveEquippedClothingSpecs(gear, outfitHex);
    const oldTexs = this.dynamicClothingTexs;
    const nextSleeveTex = makeGearPatternTex(specs.jacket, 191, false);
    const nextCuffTex = makeGearPatternTex({ pattern: specs.jacket.pattern, baseHex: specs.cuffHex, accentHex: specs.jacket.baseHex }, 293, false);
    const nextGloveTex = makeGearPatternTex({ pattern: 'work_boots', baseHex: specs.gloveHex, accentHex: specs.gloveAccentHex }, 397, false);
    this.dynamicClothingTexs = [nextSleeveTex, nextCuffTex, nextGloveTex];

    this.sleeveMat.map = nextSleeveTex;
    this.sleeveMat.needsUpdate = true;
    this.cuffMat.map = nextCuffTex;
    this.cuffMat.needsUpdate = true;
    this.gloveMat.map = nextGloveTex;
    this.gloveMat.needsUpdate = true;

    for (const t of oldTexs) t.dispose();
  }

  dispose(): void {
    for (const t of this.dynamicClothingTexs) t.dispose();
    this.dynamicClothingTexs.length = 0;
    const mats = new Set<THREE.Material>();
    const texs = new Set<THREE.Texture>();
    const geos = new Set<THREE.BufferGeometry>();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geos.add(obj.geometry);
        const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mList) {
          mats.add(m);
          const std = m as THREE.MeshStandardMaterial;
          if (std.map && m !== this.buildCubeMat) texs.add(std.map);
        }
      }
    });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    for (const t of texs) t.dispose();
    this.muzzleFlash.dispose();
    this.root.parent?.remove(this.root);
  }
}

export interface FirstPersonLegsParams {
  x: number;
  y: number;
  z: number;
  yaw: number;
  horizSpeed: number;
  vy: number;
  grounded: boolean;
  stance: 'stand' | 'crouch' | 'prone';
  isSprinting: boolean;
  onLadder: boolean;
  ladderPhase: number;
  isSwimming: boolean;
  swimPhase: number;
  gaitPhase: number;
  mountedBicycle: boolean;
  bikePedalPhase: number;
  /** Sampled real terrain/floor surface Y beneath boots so legs NEVER hover on slopes/slabs */
  footGroundY?: number | null;
  creativeFlying?: boolean;
  dt: number;
}

/**
 * Grounded First-Person 3D Survivor Legs, Waist & Boots Rig
 *
 * Connected seamlessly from lower frontier coat & leather belt through hips, thighs,
 * knees, shins, and boots, dynamically anchored onto the sampled surface directly
 * beneath the player's feet with a subtle boot contact shadow so legs never float.
 */
export class FirstPersonLegsRig {
  readonly group = new THREE.Group();
  private readonly pelvis = new THREE.Group();
  private readonly leftHip = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightKnee = new THREE.Group();
  private readonly groundShadow: THREE.Mesh;
  private readonly mats: THREE.Material[] = [];
  private readonly coatMat: THREE.MeshStandardMaterial;
  private readonly denimMat: THREE.MeshStandardMaterial;
  private readonly bootMat: THREE.MeshStandardMaterial;
  private lastClothingKey = '';
  private dynamicClothingTexs: THREE.Texture[] = [];

  private smoothYaw = 0;
  private smoothFootY = 0;
  private hasInitFootY = false;
  private leftHipAngle = 0;
  private rightHipAngle = 0;
  private leftKneeAngle = 0;
  private rightKneeAngle = 0;
  private crouchBlend = 0;
  private airBlend = 0;

  constructor(scene: THREE.Scene) {
    const makePixelCloth = (rgb: [number, number, number], variance: number, seed: number) => {
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 16;
      const ctx = c.getContext('2d')!;
      let s = seed | 0;
      const rnd = () => {
        s = (Math.imul(s, 1664525) + 1013904223) | 0;
        return ((s >>> 0) % 1000) / 1000;
      };
      for (let py = 0; py < 16; py++) {
        for (let px = 0; px < 16; px++) {
          const weave = (py & 1) === 0 ? 4 : -4;
          const n = Math.round((rnd() - 0.5) * variance * 2) + weave;
          const r = Math.max(0, Math.min(255, rgb[0] + n));
          const g = Math.max(0, Math.min(255, rgb[1] + n));
          const b = Math.max(0, Math.min(255, rgb[2] + n));
          ctx.fillStyle = `rgb(${r},${g},${b})`;
          ctx.fillRect(px, py, 1, 1);
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestMipmapLinearFilter;
      const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0.04 });
      this.mats.push(m);
      return m;
    };

    const coatMat = makePixelCloth([84, 62, 44], 10, 710);
    const denimMat = makePixelCloth([56, 70, 84], 10, 711);
    const beltMat = makePixelCloth([52, 36, 24], 8, 712);
    const buckleMat = makePixelCloth([166, 146, 98], 8, 715);
    const bootMat = makePixelCloth([58, 41, 28], 10, 713);
    const soleMat = makePixelCloth([28, 26, 24], 6, 714);
    this.coatMat = coatMat;
    this.denimMat = denimMat;
    this.bootMat = bootMat;

    const makeBox = (w: number, h: number, d: number, mat: THREE.Material) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      const scales: Array<[number, number]> = [
        [d / 0.5, h / 0.5],
        [d / 0.5, h / 0.5],
        [w / 0.5, d / 0.5],
        [w / 0.5, d / 0.5],
        [w / 0.5, h / 0.5],
        [w / 0.5, h / 0.5],
      ];
      for (let f = 0; f < 6; f++) {
        const [su, sv] = scales[f];
        for (let k = 0; k < 4; k++) {
          const idx = f * 4 + k;
          uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
        }
      }
      uv.needsUpdate = true;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      return mesh;
    };

    // Connected torso/waist/pelvis core positioned naturally beneath & slightly behind eye pivot so
    // looking straight down (pitch = -1.52) NEVER shows floating/detached legs OR clips into the viewmodel!
    // Exact vertical chain: pelvisY (0.90) -> hip (-0.03) -> thigh (-0.43) -> knee -> boot sole bottom (-0.44) => 0.00m flush!
    this.pelvis.position.set(0, 0.90, -0.16);

    // Tapered upper waist / coat body rising smoothly upward to chest height behind eye pivot (zero hollow gap!)
    const upperWaist = makeBox(0.30, 0.28, 0.16, coatMat);
    upperWaist.position.set(0, 0.30, -0.025);
    this.pelvis.add(upperWaist);

    const lowerTorso = makeBox(0.32, 0.20, 0.19, coatMat);
    lowerTorso.position.set(0, 0.11, -0.01);
    this.pelvis.add(lowerTorso);

    const belt = makeBox(0.33, 0.068, 0.20, beltMat);
    belt.position.set(0, 0.005, -0.008);
    this.pelvis.add(belt);

    const buckle = makeBox(0.065, 0.056, 0.03, buckleMat);
    buckle.position.set(0, 0.005, 0.094);
    this.pelvis.add(buckle);

    const pelvisBlock = makeBox(0.31, 0.14, 0.185, denimMat);
    pelvisBlock.position.set(0, -0.055, 0);
    this.pelvis.add(pelvisBlock);

    const buildLeg = (hipGroup: THREE.Group, kneeGroup: THREE.Group, sideX: number) => {
      hipGroup.position.set(sideX, -0.03, 0.0);
      const thigh = makeBox(0.148, 0.43, 0.165, denimMat);
      thigh.position.set(0, -0.20, 0);
      hipGroup.add(thigh);

      const kneeCap = makeBox(0.146, 0.105, 0.164, denimMat);
      kneeCap.position.set(0, -0.42, 0.012);
      hipGroup.add(kneeCap);

      kneeGroup.position.set(0, -0.43, 0);
      const kneeJoin = makeBox(0.138, 0.085, 0.156, denimMat);
      kneeJoin.position.set(0, -0.01, 0);
      kneeGroup.add(kneeJoin);

      const shin = makeBox(0.134, 0.34, 0.15, denimMat);
      shin.position.set(0, -0.16, 0);
      kneeGroup.add(shin);

      const bootUpper = makeBox(0.146, 0.12, 0.23, bootMat);
      bootUpper.position.set(0, -0.355, 0.045);
      kneeGroup.add(bootUpper);

      const bootSole = makeBox(0.154, 0.036, 0.25, soleMat);
      bootSole.position.set(0, -0.422, 0.048);
      kneeGroup.add(bootSole);

      hipGroup.add(kneeGroup);
      this.pelvis.add(hipGroup);
    };

    buildLeg(this.leftHip, this.leftKnee, -0.084);
    buildLeg(this.rightHip, this.rightKnee, 0.084);
    this.group.add(this.pelvis);

    // Subtle soft radial contact shadow beneath boots with polygonOffset (zero Z-fighting!)
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x090b0c,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
    this.mats.push(shadowMat);
    this.groundShadow = new THREE.Mesh(new THREE.CircleGeometry(0.24, 14), shadowMat);
    this.groundShadow.rotation.x = -Math.PI * 0.5;
    this.groundShadow.position.set(0, 0.016, -0.12);
    this.group.add(this.groundShadow);

    scene.add(this.group);
  }

  update(p: FirstPersonLegsParams): void {
    const dt = Math.min(0.05, Math.max(0.001, p.dt));
    // Hide while prone, flying in Creative mode, or mounted on bicycle (bike view locks forward)
    this.group.visible = p.stance !== 'prone' && !p.creativeFlying && !p.mountedBicycle;
    if (!this.group.visible) return;

    // Smooth yaw follow so turning feels grounded like HL2/DayZ body inertia
    let yawDiff = p.yaw - this.smoothYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.smoothYaw += yawDiff * (1 - Math.exp(-18 * dt));

    // Anchor boots directly to real ground/slab surface when grounded (eliminates ALL floating!)
    const desiredFootY = p.grounded && p.footGroundY != null ? Math.min(p.y + 0.04, Math.max(p.y - 0.35, p.footGroundY)) : p.y;
    if (!this.hasInitFootY || Math.abs(desiredFootY - this.smoothFootY) > 1.5) {
      this.smoothFootY = desiredFootY;
      this.hasInitFootY = true;
    } else {
      this.smoothFootY += (desiredFootY - this.smoothFootY) * (1 - Math.exp(-22 * dt));
    }

    this.group.position.set(p.x, this.smoothFootY, p.z);
    // Align forward (+Z in rig local space) with camera facing direction (-sin(yaw), -cos(yaw))
    this.group.rotation.set(0, this.smoothYaw + Math.PI, 0);
    this.groundShadow.visible = p.grounded && !p.isSwimming && !p.onLadder;

    const targetCrouch = p.stance === 'crouch' ? 1 : 0;
    this.crouchBlend += (targetCrouch - this.crouchBlend) * (1 - Math.exp(-12 * dt));
    const targetAir = !p.grounded && !p.onLadder && !p.mountedBicycle && !p.isSwimming ? 1 : 0;
    this.airBlend += (targetAir - this.airBlend) * (1 - Math.exp(-10 * dt));

    let tLHip = 0;
    let tRHip = 0;
    let tLKnee = 0;
    let tRKnee = 0;
    let pelvisY = 0.90 - this.crouchBlend * 0.24;
    let pelvisZ = -0.16 - this.crouchBlend * 0.06;

    if (p.onLadder) {
      // Alternating rung-stepping climb animation
      const lStep = Math.sin(p.ladderPhase);
      const rStep = -lStep;
      pelvisZ = -0.15;
      tLHip = -0.35 - Math.max(0, lStep) * 0.55;
      tRHip = -0.35 - Math.max(0, rStep) * 0.55;
      tLKnee = 0.38 + Math.max(0, lStep) * 0.65;
      tRKnee = 0.38 + Math.max(0, rStep) * 0.65;
    } else if (p.isSwimming) {
      // Flutter kick while swimming
      const kick = Math.sin(p.swimPhase * 2.2) * 0.45;
      tLHip = 0.35 + kick;
      tRHip = 0.35 - kick;
      tLKnee = 0.22 + Math.max(0, -kick) * 0.4;
      tRKnee = 0.22 + Math.max(0, kick) * 0.4;
    } else {
      // Ground locomotion (idle, walk, jog/sprint) + crouch + crisp knee-joint bending + airborne jump tuck
      const speedNorm = Math.min(1.25, p.horizSpeed / 4.2);
      const moveAmt = Math.min(1, speedNorm);
      const strideAmp = (p.isSprinting ? 0.72 : 0.48) * moveAmt;
      const swing = Math.sin(p.gaitPhase) * strideAmp;
      // Asymmetric knee flexion: bends strongly on forward swing lift AND on trailing push-off!
      const swingLiftL = Math.max(0, Math.cos(p.gaitPhase));
      const swingLiftR = Math.max(0, -Math.cos(p.gaitPhase));
      const pushOffL = Math.max(0, -Math.sin(p.gaitPhase - 0.35)) * 0.38;
      const pushOffR = Math.max(0, Math.sin(p.gaitPhase - 0.35)) * 0.38;
      const kneePeak = p.isSprinting ? 1.18 : 0.72;

      // Subtle vertical gait bob synced to stride
      pelvisY += Math.abs(Math.sin(p.gaitPhase)) * (p.isSprinting ? 0.032 : 0.016) * moveAmt * (1 - this.airBlend);

      // Ground gait angles (negative hip X swings thigh forward +Z; positive knee X bends calf back)
      tLHip = -swing - (p.isSprinting ? 0.08 * moveAmt : 0) - this.crouchBlend * 0.56;
      tRHip = swing - (p.isSprinting ? 0.08 * moveAmt : 0) - this.crouchBlend * 0.56;
      tLKnee = (swingLiftL * kneePeak + pushOffL * 0.65) * moveAmt + this.crouchBlend * 1.06;
      tRKnee = (swingLiftR * kneePeak + pushOffR * 0.65) * moveAmt + this.crouchBlend * 1.06;

      // Jump / airborne knee-tuck animation (distinct rising tuck vs falling landing brace)
      if (this.airBlend > 0.01) {
        const isRising = p.vy > 0.25;
        const hipL = isRising ? -0.68 : -0.34;
        const hipR = isRising ? -0.42 : -0.18;
        const kneeL = isRising ? 1.18 : 0.58;
        const kneeR = isRising ? 0.92 : 0.42;
        pelvisY += (isRising ? 0.06 : 0.02) * this.airBlend;
        tLHip = tLHip * (1 - this.airBlend) + hipL * this.airBlend;
        tRHip = tRHip * (1 - this.airBlend) + hipR * this.airBlend;
        tLKnee = tLKnee * (1 - this.airBlend) + kneeL * this.airBlend;
        tRKnee = tRKnee * (1 - this.airBlend) + kneeR * this.airBlend;
      }
    }

    const blend = 1 - Math.exp(-15 * dt);
    this.leftHipAngle += (tLHip - this.leftHipAngle) * blend;
    this.rightHipAngle += (tRHip - this.rightHipAngle) * blend;
    this.leftKneeAngle += (tLKnee - this.leftKneeAngle) * blend;
    this.rightKneeAngle += (tRKnee - this.rightKneeAngle) * blend;

    this.pelvis.position.set(0, pelvisY, pelvisZ);
    this.leftHip.rotation.x = this.leftHipAngle;
    this.rightHip.rotation.x = this.rightHipAngle;
    this.leftKnee.rotation.x = this.leftKneeAngle;
    this.rightKnee.rotation.x = this.rightKneeAngle;
  }

  setClothingAppearance(gear: NetGearSignature | null | undefined, outfitHex: number): void {
    const key = JSON.stringify([outfitHex, gear?.jacket ?? null, gear?.undersuit ?? null, gear?.pants ?? null, gear?.boots ?? null]);
    if (key === this.lastClothingKey) return;
    this.lastClothingKey = key;

    const specs = resolveEquippedClothingSpecs(gear, outfitHex);
    const oldTexs = this.dynamicClothingTexs;
    const nextCoatTex = makeGearPatternTex(specs.jacket, 511, false);
    const nextPantsTex = makeGearPatternTex(specs.pants, 613, false);
    const nextBootTex = makeGearPatternTex(specs.boots, 719, false);
    this.dynamicClothingTexs = [nextCoatTex, nextPantsTex, nextBootTex];

    this.coatMat.map = nextCoatTex;
    this.coatMat.needsUpdate = true;
    this.denimMat.map = nextPantsTex;
    this.denimMat.needsUpdate = true;
    this.bootMat.map = nextBootTex;
    this.bootMat.needsUpdate = true;

    for (const t of oldTexs) t.dispose();
  }

  dispose(): void {
    for (const t of this.dynamicClothingTexs) t.dispose();
    this.dynamicClothingTexs.length = 0;
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    this.group.parent?.remove(this.group);
    for (const m of this.mats) m.dispose();
  }
}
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
import { createContactShadowMaterial, getSharedContactShadowGeo, getSharedContactShadowTexture } from './contactShadow';
import { HandheldLightId } from '../sim/progression';
import { AttachmentSlot, WeaponAttachmentLoadout } from '../sim/attachments';
import { getGearItem, NetGearSignature } from '../sim/gearRegistry';
import { makeGearPatternTex, resolveEquippedClothingSpecs } from './playerRig';
import { ATLAS_COLS, ATLAS_ROWS } from './voxelMesher';
import {
  applyWeaponTreeUVs,
  buildAttachmentMeshGroup,
  buildDetailedMeleeGroup,
  buildNewFirearmModels,
  upgradeOriginalFirearmsDetail,
  WeaponMaterialBank,
} from './weaponModels';
import { buildConsumableModelBank, ConsumableModelBank } from './consumableModels';
import { registerFirstPersonModelProvider } from './sharedHeldModels';
import { ConsumableVisualKey, getConsumableAnimKind } from '../sim/consumablesMeta';
import { BillboardMuzzleFlash } from './muzzleFlashPool';
import { makePixelatedRoughnessMapFromCanvas } from './pixelMaterials';
import {
  applyRecoilImpulse,
  computeAlignedAdsY,
  createRecoilSpringState,
  getGunRecoilProfile,
  IRON_SIGHT_SPECS,
  RecoilSpringState,
  stepRecoilSpring,
} from '../sim/gunplayMetrics';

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
  | 'pipe_pistol'
  | 'pipe_revolver'
  | 'pipe_rifle'
  | 'pipe_auto_carbine'
  | 'black_powder_musket'
  | 'vault_carbine'
  | 'vault_pdw'
  | 'axe'
  | 'build'
  | 'medkit'
  | 'bedroll'
  | 'binoculars'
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

type WeaponTexPattern =
  | 'steel'
  | 'wood'
  | 'cloth'
  | 'skin'
  | 'glove'
  | 'polymer'
  | 'carbon'
  | 'rubber'
  | 'brass'
  | 'bakelite';

function makePixelMatCanvas(baseHex: number, accentHex: number, pattern: WeaponTexPattern, size = 32): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const br = (baseHex >> 16) & 255;
    const bg = (baseHex >> 8) & 255;
    const bb = baseHex & 255;
    const ar = (accentHex >> 16) & 255;
    const ag = (accentHex >> 8) & 255;
    const ab = accentHex & 255;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const h = (((x * 73 + y * 139) ^ (x * y * 17)) & 31) / 31;
        const h2 = (((x * 37 + y * 193) ^ ((x + 7) * (y + 11))) & 15) / 15;
        let mix = 0;
        let edgeHighlight = 0;
        if (pattern === 'wood') {
          const wave = Math.sin(x * 0.34 + Math.sin(y * 0.19) * 1.4) * 2.4;
          const ring = (y + Math.floor(wave) + size) % 5;
          mix = ring === 0 ? 0.5 : ring === 2 ? 0.24 : h * 0.16;
          if (ring === 1 && h > 0.72) edgeHighlight = 8;
        } else if (pattern === 'cloth') {
          const warp = (x % 2 === 0 ? 0.16 : 0.03);
          const weft = (y % 2 === 0 ? 0.12 : 0.02);
          mix = ((x + y) % 2 === 0 ? warp : weft) + h * 0.09;
        } else if (pattern === 'steel') {
          const brush = (y % 3 === 0 ? 0.18 : 0.05) + (h > 0.88 ? 0.36 : 0);
          const speck = h2 > 0.86 ? 0.22 : 0;
          mix = brush + speck + h * 0.1;
          if (y === 0 || (x % 16 === 0 && h > 0.55)) edgeHighlight = 10;
        } else if (pattern === 'brass') {
          const grain = (y % 4 === 0 ? 0.22 : 0.04) + Math.abs(Math.sin((x + y) * 0.28)) * 0.18;
          mix = grain + h * 0.12;
          if (h > 0.84) edgeHighlight = 16;
        } else if (pattern === 'polymer') {
          // Fine bead-blasted stipple matching tactical polymer frames
          const stipple = ((x * 5 + y * 9) % 3 === 0 ? 0.24 : 0.06) + h2 * 0.18;
          mix = stipple;
        } else if (pattern === 'rubber') {
          // Grippy diamond-checkered knurling
          const d1 = (x + y) % 4 === 0;
          const d2 = (x - y + size) % 4 === 0;
          mix = (d1 || d2 ? 0.42 : 0.08) + h * 0.08;
        } else if (pattern === 'carbon') {
          // Crisp 2x2 diagonal carbon twill weave
          const twill = ((x >> 1) + (y >> 1)) % 2 === 0;
          const sub = ((x + y) % 2 === 0 ? 0.14 : 0.0);
          mix = (twill ? 0.55 : 0.12) + sub;
          if (twill && (x % 2 === 0)) edgeHighlight = 10;
        } else if (pattern === 'bakelite') {
          const swirl = Math.sin(x * 0.28 + y * 0.16) * 0.5 + 0.5;
          mix = swirl * 0.48 + h * 0.2;
          if (h2 > 0.85) edgeHighlight = 10;
        } else if (pattern === 'glove') {
          const seam = y === 4 || y === 12 || y === 22;
          mix = seam ? 0.44 : ((x + y) % 3 === 0 ? 0.2 : h * 0.14);
        } else {
          mix = h * 0.14;
        }
        const r = Math.min(255, Math.max(0, Math.round(br * (1 - mix) + ar * mix + (h - 0.5) * 14 + edgeHighlight)));
        const g = Math.min(255, Math.max(0, Math.round(bg * (1 - mix) + ag * mix + (h - 0.5) * 14 + edgeHighlight)));
        const b = Math.min(255, Math.max(0, Math.round(bb * (1 - mix) + ab * mix + (h - 0.5) * 14 + edgeHighlight)));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return c;
}

function makePixelMatTex(baseHex: number, accentHex: number, pattern: WeaponTexPattern): THREE.CanvasTexture {
  const c = makePixelMatCanvas(baseHex, accentHex, pattern, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

function makePixelMatPair(
  baseHex: number,
  accentHex: number,
  pattern: WeaponTexPattern,
  baseRough: number,
  roughSpread: number,
  seed: number,
  texSize = 32,
): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const c = makePixelMatCanvas(baseHex, accentHex, pattern, texSize);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  const roughnessMap = makePixelatedRoughnessMapFromCanvas(c, baseRough, roughSpread, seed, 5);
  return { map, roughnessMap };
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
  /** Food/medical prop silhouette while equipped/eating (legacy fallback) */
  foodPropKind?: 'none' | 'can' | 'bottle' | 'food';
  /** Specific high-detail 3D consumable model key */
  consumableKey?: ConsumableVisualKey;
  /** Holding breath (Shift while ADS) dampens organic sway significantly */
  breathHeld?: boolean;
  /** Crouching/prone lowers breathing sway */
  isCrouching?: boolean;
  /** Lateral strafe input (-1..1) for subtle weapon cant */
  strafeInput?: number;
  /** True when player holds Right-Click to block melee with empty hands or melee weapon */
  isBlocking?: boolean;
  /** True angular sway from ScopeSwayController for authentic collimated optic reticle parallax */
  scopeSwayYawRad?: number;
  scopeSwayPitchRad?: number;
  /** One-handed equipped throwable kind when held in hotbar */
  throwableHold?: 'none' | 'dynamite' | 'frag_grenade';
  /** 0..1 windup charge progress while holding LMB on a throwable */
  throwChargeAlpha?: number;
  /** 0..1 binoculars opacity multiplier (used to smoothly fade out viewmodel when PiP is disabled) */
  binocularsOpacity?: number;
  /** 1..0 forward follow-through timer right after releasing a throwable */
  throwReleaseAlpha?: number;
}

interface EjectedShell {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
  rvx: number;
  rvy: number;
  rvz: number;
}

interface ShellEjectSpec {
  cal: 'rifle' | 'steel_rifle' | '50bmg' | '12ga' | 'pistol' | '22lr';
  port: [number, number, number];
  dir: [number, number, number];
  speed: number;
}

const SHELL_PORT_BY_MODE: Partial<Record<HotbarSlotMode, ShellEjectSpec>> = {
  rifle_3006: { cal: 'rifle', port: [0.028, 0.032, -0.02], dir: [1.0, 0.56, 0.42], speed: 2.35 },
  m24_sniper: { cal: 'rifle', port: [0.028, 0.034, -0.02], dir: [0.95, 0.52, 0.36], speed: 2.0 },
  barrett_50: { cal: '50bmg', port: [0.038, 0.042, -0.03], dir: [1.0, 0.48, 0.48], speed: 2.55 },
  svd_dragunov: { cal: 'steel_rifle', port: [0.032, 0.036, -0.02], dir: [1.05, 0.54, 0.52], speed: 2.45 },
  mk14_ebr: { cal: 'rifle', port: [0.030, 0.034, -0.02], dir: [1.0, 0.58, 0.42], speed: 2.4 },
  carbine_300blk: { cal: 'rifle', port: [0.028, 0.032, -0.03], dir: [1.05, 0.45, 0.35], speed: 2.5 },
  carbine_556: { cal: 'rifle', port: [0.028, 0.032, -0.03], dir: [1.05, 0.42, 0.36], speed: 2.55 },
  scar_h: { cal: 'rifle', port: [0.032, 0.036, -0.04], dir: [1.0, 0.5, 0.32], speed: 2.45 },
  aug_a3: { cal: 'rifle', port: [0.030, 0.030, 0.08], dir: [1.0, 0.48, 0.42], speed: 2.35 },
  famas_f1: { cal: 'rifle', port: [-0.030, 0.032, 0.08], dir: [-0.95, 0.48, 0.42], speed: 2.3 },
  galil_ace: { cal: 'rifle', port: [0.030, 0.032, -0.02], dir: [1.05, 0.55, 0.45], speed: 2.45 },
  akm_762: { cal: 'steel_rifle', port: [0.032, 0.034, -0.02], dir: [1.1, 0.62, 0.36], speed: 2.65 },
  sks_classic: { cal: 'steel_rifle', port: [0.026, 0.036, -0.02], dir: [0.68, 1.05, 0.25], speed: 2.4 },
  lever_3030: { cal: 'rifle', port: [0.022, 0.038, -0.02], dir: [0.78, 0.92, 0.32], speed: 2.15 },
  shotgun_12ga: { cal: '12ga', port: [0.032, 0.028, -0.04], dir: [1.0, 0.48, 0.44], speed: 2.2 },
  trench_1897: { cal: '12ga', port: [0.032, 0.030, -0.03], dir: [0.95, 0.55, 0.42], speed: 2.15 },
  saiga_12: { cal: '12ga', port: [0.034, 0.032, -0.03], dir: [1.05, 0.54, 0.46], speed: 2.35 },
  benelli_m4: { cal: '12ga', port: [0.032, 0.030, -0.03], dir: [1.0, 0.5, 0.44], speed: 2.3 },
  ksg_12: { cal: '12ga', port: [0.0, -0.055, 0.08], dir: [0.16, -0.95, 0.38], speed: 1.4 },
  pipe_shotgun: { cal: '12ga', port: [0.028, 0.028, -0.02], dir: [0.9, 0.52, 0.4], speed: 2.0 },
  mp5_smg: { cal: 'pistol', port: [0.026, 0.028, -0.04], dir: [1.05, 0.55, 0.32], speed: 2.4 },
  p90_pdw: { cal: 'pistol', port: [0.0, -0.055, 0.06], dir: [0.12, -1.0, 0.32], speed: 1.55 },
  vector_45: { cal: 'pistol', port: [0.026, 0.028, -0.03], dir: [1.0, 0.5, 0.3], speed: 2.35 },
  ump45_smg: { cal: 'pistol', port: [0.028, 0.030, -0.04], dir: [1.05, 0.52, 0.35], speed: 2.3 },
  uzi_micro: { cal: 'pistol', port: [0.026, 0.030, -0.02], dir: [0.92, 0.65, 0.32], speed: 2.25 },
  mac10_9mm: { cal: 'pistol', port: [0.026, 0.032, -0.02], dir: [0.95, 0.68, 0.28], speed: 2.35 },
  pipe_smg: { cal: 'pistol', port: [0.026, 0.028, -0.02], dir: [0.98, 0.52, 0.36], speed: 2.2 },
  pipe_pistol: { cal: 'pistol', port: [0.026, 0.032, -0.02], dir: [0.92, 0.5, 0.34], speed: 1.9 },
  pipe_rifle: { cal: 'rifle', port: [0.028, 0.034, -0.02], dir: [0.95, 0.56, 0.32], speed: 2.4 },
  pipe_auto_carbine: { cal: 'rifle', port: [0.028, 0.034, -0.02], dir: [1.0, 0.52, 0.36], speed: 2.4 },
  vault_carbine: { cal: 'rifle', port: [0.028, 0.034, -0.02], dir: [1.05, 0.46, 0.34], speed: 2.45 },
  vault_pdw: { cal: 'pistol', port: [0.026, 0.030, -0.02], dir: [1.02, 0.52, 0.34], speed: 2.35 },
  pistol_9mm: { cal: 'pistol', port: [0.022, 0.038, -0.03], dir: [0.88, 0.85, 0.36], speed: 2.15 },
  pistol_1911: { cal: 'pistol', port: [0.022, 0.040, -0.03], dir: [0.82, 0.90, 0.38], speed: 2.05 },
  deagle_50: { cal: 'rifle', port: [0.026, 0.046, -0.04], dir: [0.92, 0.82, 0.44], speed: 2.35 },
  trail_22lr: { cal: '22lr', port: [0.020, 0.030, -0.02], dir: [0.95, 0.52, 0.32], speed: 1.9 },
};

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
  private readonly revolverCranes: Partial<Record<HotbarSlotMode, THREE.Group>> = {};
  private readonly revolverCraneKeys: HotbarSlotMode[] = [
    'revolver_357',
    'revolver_44mag',
    'revolver_45_wheelgun',
    'revolver_22_kit',
  ];
  private readonly revolverLoaders: Partial<Record<HotbarSlotMode, THREE.Group>> = {};
  private revolverDumpedThisReload = false;
  private pistolSlide?: THREE.Object3D;
  private extraBolts: Partial<Record<HotbarSlotMode, THREE.Object3D>> = {};
  private extraSlides: Partial<Record<HotbarSlotMode, THREE.Object3D>> = {};
  private extraPumps: Partial<Record<HotbarSlotMode, THREE.Object3D>> = {};
  private readonly actionRestZ = new Map<THREE.Object3D, number>();
  private pipLensMat?: THREE.ShaderMaterial;
  private opticRenderMode: 'pip' | 'overlay' = 'pip';
  private activeOpticLensOffsetY: number | null = null;
  private activeOpticLensOffsetZ: number | null = null;
  private activeOpticIsPip = false;
  private activeOpticIsCollimated = false;
  private activeCollimatedMat: THREE.ShaderMaterial | null = null;
  private readonly collimatedMats: Partial<Record<'red_dot' | 'holo' | 'reflex_green' | 'rmr_green' | 'dot_amber' | 'holo_cyan' | 'reflex_tpost' | 'holo_delta' | 'scrap_red_dot', THREE.ShaderMaterial>> = {};
  private viewportAspect = 16 / 9;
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
  private readonly buildStairGroup: THREE.Group;
  private readonly buildStairMeshes: [THREE.Mesh, THREE.Mesh];
  private readonly buildLadderMesh: THREE.Mesh;
  private readonly buildLadderMat: THREE.MeshStandardMaterial;
  private readonly consumableBank: ConsumableModelBank;
  private readonly medkitFallbackGroup = new THREE.Group();
  private activeConsumableKey: ConsumableVisualKey = 'none';
  private activeMode: HotbarSlotMode = 'crowbar';
  private activeAttachmentsKey = '';
  private activeAttachments: WeaponAttachmentLoadout = {};

  private readonly sleeveMat: THREE.MeshStandardMaterial;
  private readonly cuffMat: THREE.MeshStandardMaterial;
  private readonly gloveMat: THREE.MeshStandardMaterial;
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly binoFadeMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly binoBaseOpacities: number[] = [];
  private lastBinoOpacity = 1;
  private binoRaiseAlpha = 0;
  private lastSkinHex = -1;
  private dynamicSkinTex: THREE.CanvasTexture | null = null;
  private lastClothingKey = '';
  private dynamicClothingTexs: THREE.Texture[] = [];

  private readonly attMats: WeaponMaterialBank;
  private readonly meleeMats: WeaponMaterialBank;
  private readonly shellGroup = new THREE.Group();
  private readonly shellPool: EjectedShell[] = [];
  private shellCursor = 0;
  private readonly shellGeos: Record<ShellEjectSpec['cal'], THREE.CylinderGeometry>;
  private readonly shellMats: Record<ShellEjectSpec['cal'], THREE.MeshStandardMaterial>;
  private readonly shellScratchPos = new THREE.Vector3();
  private readonly shellScratchDir = new THREE.Vector3();
  private readonly shellScratchQuat = new THREE.Quaternion();

  private adsAlpha = 0;
  private blockAlpha = 0;
  private coverTuck = 0;
  private swimAlpha = 0;
  private ladderAlpha = 0;
  private sprintAlpha = 0;
  private recoilState: RecoilSpringState = createRecoilSpringState();
  private actionCycleAlpha = 0;
  private swayX = 0;
  private swayY = 0;
  private swayVelX = 0;
  private swayVelY = 0;
  private swayBarrelX = 0;
  private swayBarrelY = 0;
  private swayBarrelVelX = 0;
  private swayBarrelVelY = 0;
  private strafeRoll = 0;
  private breathHoldAlpha = 0;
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

    const steelPair = makePixelMatPair(0x3f4650, 0x22262c, 'steel', 0.42, 0.24, 11);
    const darkSteelPair = makePixelMatPair(0x272b30, 0x15181c, 'steel', 0.38, 0.22, 13);
    const alloyPair = makePixelMatPair(0x7c827e, 0x525753, 'steel', 0.48, 0.22, 17);
    const walnutPair = makePixelMatPair(0x754a2c, 0x472a16, 'wood', 0.72, 0.22, 19);
    const hickoryPair = makePixelMatPair(0x9a734c, 0x67472a, 'wood', 0.76, 0.22, 23);
    const brassPair = makePixelMatPair(0xcfa85a, 0x8f6e2d, 'brass', 0.34, 0.22, 29);
    const olivePair = makePixelMatPair(0x525d43, 0x363e2c, 'polymer', 0.78, 0.2, 31);
    const sleeveTex = makePixelMatTex(0x555f4a, 0x3b4434, 'cloth');
    const gloveTex = makePixelMatTex(0x47382c, 0x2c2119, 'glove');
    const skinTex = makePixelMatTex(0xc89e7c, 0xa87e5e, 'skin');
    const crowbarPair = makePixelMatPair(0x8c3a30, 0x45221e, 'steel', 0.48, 0.24, 37);
    const orangeOilPair = makePixelMatPair(0xb85e2a, 0x843e16, 'steel', 0.44, 0.24, 41);
    const camoPair = makePixelMatPair(0x646e50, 0x444b36, 'cloth', 0.88, 0.18, 43);
    const stainlessPair = makePixelMatPair(0xcad1d8, 0x949ea8, 'steel', 0.26, 0.18, 47);
    const fdeTanPair = makePixelMatPair(0xab946e, 0x7f6b4a, 'polymer', 0.72, 0.2, 53);
    const bakelitePair = makePixelMatPair(0xa04f24, 0x662a10, 'bakelite', 0.5, 0.22, 59);
    const polymerPair = makePixelMatPair(0x2d3136, 0x1b1e22, 'polymer', 0.76, 0.2, 61);
    const rubberPair = makePixelMatPair(0x232528, 0x131517, 'rubber', 0.88, 0.16, 67);
    const carbonPair = makePixelMatPair(0x2c3035, 0x14171a, 'carbon', 0.42, 0.24, 71);
    const leatherPair = makePixelMatPair(0x523420, 0x2e1b0f, 'glove', 0.74, 0.22, 73);

    const bluedSteel = new THREE.MeshStandardMaterial({ map: steelPair.map, roughnessMap: steelPair.roughnessMap, roughness: 1.0, metalness: 0.48 });
    const darkSteel = new THREE.MeshStandardMaterial({ map: darkSteelPair.map, roughnessMap: darkSteelPair.roughnessMap, roughness: 1.0, metalness: 0.56 });
    const matteAlloy = new THREE.MeshStandardMaterial({ map: alloyPair.map, roughnessMap: alloyPair.roughnessMap, roughness: 1.0, metalness: 0.36 });
    const walnutWood = new THREE.MeshStandardMaterial({ map: walnutPair.map, roughnessMap: walnutPair.roughnessMap, roughness: 1.0, metalness: 0.04 });
    const hickoryWood = new THREE.MeshStandardMaterial({ map: hickoryPair.map, roughnessMap: hickoryPair.roughnessMap, roughness: 1.0, metalness: 0.02 });
    const brassAccent = new THREE.MeshStandardMaterial({ map: brassPair.map, roughnessMap: brassPair.roughnessMap, roughness: 1.0, metalness: 0.64 });
    // Real see-through anti-reflective coated optic glass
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
    const oliveCrate = new THREE.MeshStandardMaterial({ map: olivePair.map, roughnessMap: olivePair.roughnessMap, roughness: 1.0, metalness: 0.06 });
    const medCloth = new THREE.MeshStandardMaterial({ color: 0x9c4236, roughness: 0.85, metalness: 0.04 });
    const crowbarRed = new THREE.MeshStandardMaterial({ map: crowbarPair.map, roughnessMap: crowbarPair.roughnessMap, roughness: 1.0, metalness: 0.45 });
    const sleeveMat = new THREE.MeshStandardMaterial({ map: sleeveTex, roughness: 0.88, metalness: 0.02 });
    const cuffMat = new THREE.MeshStandardMaterial({ map: olivePair.map.clone(), roughness: 0.84, metalness: 0.04 });
    cuffMat.map!.needsUpdate = true;
    const gloveMat = new THREE.MeshStandardMaterial({ map: gloveTex, roughness: 0.82, metalness: 0.04 });
    this.sleeveMat = sleeveMat;
    this.cuffMat = cuffMat;
    this.gloveMat = gloveMat;
    const skinMat = new THREE.MeshStandardMaterial({ map: skinTex, roughness: 0.78, metalness: 0.02 });
    this.skinMat = skinMat;
    const redDotMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    const greenDotMat = new THREE.MeshBasicMaterial({ color: 0x3dff7d });
    const orangeOilMat = new THREE.MeshStandardMaterial({ map: orangeOilPair.map, roughnessMap: orangeOilPair.roughnessMap, roughness: 1.0, metalness: 0.36 });
    const camoMat = new THREE.MeshStandardMaterial({ map: camoPair.map, roughnessMap: camoPair.roughnessMap, roughness: 1.0, metalness: 0.02 });
    const boreDark = new THREE.MeshBasicMaterial({ color: 0x0b0c0d });

    const stainlessMat = new THREE.MeshStandardMaterial({ map: stainlessPair.map, roughnessMap: stainlessPair.roughnessMap, roughness: 1.0, metalness: 0.8 });
    const fdeTanMat = new THREE.MeshStandardMaterial({ map: fdeTanPair.map, roughnessMap: fdeTanPair.roughnessMap, roughness: 1.0, metalness: 0.08 });
    const bakeliteMat = new THREE.MeshStandardMaterial({ map: bakelitePair.map, roughnessMap: bakelitePair.roughnessMap, roughness: 1.0, metalness: 0.08 });
    const polymerMat = new THREE.MeshStandardMaterial({ map: polymerPair.map, roughnessMap: polymerPair.roughnessMap, roughness: 1.0, metalness: 0.1 });
    const rubberMat = new THREE.MeshStandardMaterial({ map: rubberPair.map, roughnessMap: rubberPair.roughnessMap, roughness: 1.0, metalness: 0.04 });
    const carbonWeaveMat = new THREE.MeshStandardMaterial({ map: carbonPair.map, roughnessMap: carbonPair.roughnessMap, roughness: 1.0, metalness: 0.38 });
    const leatherGripMat = new THREE.MeshStandardMaterial({ map: leatherPair.map, roughnessMap: leatherPair.roughnessMap, roughness: 1.0, metalness: 0.04 });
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
      carbon: carbonWeaveMat,
      rubber: rubberMat,
      camo: camoMat,
      orangeOil: orangeOilMat,
      leather: leatherGripMat,
      glass: lensGlass,
      redDot: redDotMat,
      greenDot: greenDotMat,
      amberGlow: amberGlowMat,
      cyanOled: cyanOledMat,
      bore: boreDark,
    };

    // Lower-res 16x16 voxel-matched pixel PBR bank exclusively for melee tools & weapons
    const mSteelPair = makePixelMatPair(0x3f4650, 0x22262c, 'steel', 0.48, 0.24, 111, 16);
    const mDarkPair = makePixelMatPair(0x272b30, 0x15181c, 'steel', 0.44, 0.22, 113, 16);
    const mAlloyPair = makePixelMatPair(0x7c827e, 0x525753, 'steel', 0.52, 0.22, 117, 16);
    const mWalnutPair = makePixelMatPair(0x754a2c, 0x472a16, 'wood', 0.78, 0.22, 119, 16);
    const mHickoryPair = makePixelMatPair(0x9a734c, 0x67472a, 'wood', 0.80, 0.22, 123, 16);
    const mLeatherPair = makePixelMatPair(0x523420, 0x2e1b0f, 'glove', 0.78, 0.22, 173, 16);
    const mOlivePair = makePixelMatPair(0x525d43, 0x363e2c, 'polymer', 0.82, 0.2, 131, 16);
    const mPolymerPair = makePixelMatPair(0x2d3136, 0x1b1e22, 'polymer', 0.80, 0.2, 161, 16);
    this.meleeMats = {
      ...this.attMats,
      steel: new THREE.MeshStandardMaterial({ map: mSteelPair.map, roughnessMap: mSteelPair.roughnessMap, roughness: 1.0, metalness: 0.42 }),
      dark: new THREE.MeshStandardMaterial({ map: mDarkPair.map, roughnessMap: mDarkPair.roughnessMap, roughness: 1.0, metalness: 0.48 }),
      alloy: new THREE.MeshStandardMaterial({ map: mAlloyPair.map, roughnessMap: mAlloyPair.roughnessMap, roughness: 1.0, metalness: 0.34 }),
      walnut: new THREE.MeshStandardMaterial({ map: mWalnutPair.map, roughnessMap: mWalnutPair.roughnessMap, roughness: 1.0, metalness: 0.04 }),
      hickory: new THREE.MeshStandardMaterial({ map: mHickoryPair.map, roughnessMap: mHickoryPair.roughnessMap, roughness: 1.0, metalness: 0.02 }),
      leather: new THREE.MeshStandardMaterial({ map: mLeatherPair.map, roughnessMap: mLeatherPair.roughnessMap, roughness: 1.0, metalness: 0.04 }),
      olive: new THREE.MeshStandardMaterial({ map: mOlivePair.map, roughnessMap: mOlivePair.roughnessMap, roughness: 1.0, metalness: 0.06 }),
      polymer: new THREE.MeshStandardMaterial({ map: mPolymerPair.map, roughnessMap: mPolymerPair.roughnessMap, roughness: 1.0, metalness: 0.08 }),
    };

    // Pooled dynamic viewmodel shell casings (zero per-shot allocations)
    this.shellGeos = {
      rifle: new THREE.CylinderGeometry(0.0054, 0.0058, 0.046, 7),
      steel_rifle: new THREE.CylinderGeometry(0.0058, 0.0062, 0.038, 7),
      '50bmg': new THREE.CylinderGeometry(0.0092, 0.0102, 0.088, 8),
      '12ga': new THREE.CylinderGeometry(0.0102, 0.0105, 0.056, 8),
      pistol: new THREE.CylinderGeometry(0.0052, 0.0054, 0.021, 7),
      '22lr': new THREE.CylinderGeometry(0.0029, 0.0031, 0.016, 6),
    };
    const brassShellMat = new THREE.MeshStandardMaterial({ color: 0xd4ad52, roughness: 0.28, metalness: 0.85 });
    const steelShellMat = new THREE.MeshStandardMaterial({ color: 0x5c6652, roughness: 0.42, metalness: 0.65 });
    const hull12gaMat = new THREE.MeshStandardMaterial({ color: 0x9e2420, roughness: 0.56, metalness: 0.14 });
    this.shellMats = {
      rifle: brassShellMat,
      steel_rifle: steelShellMat,
      '50bmg': brassShellMat,
      '12ga': hull12gaMat,
      pistol: brassShellMat,
      '22lr': brassShellMat,
    };
    this.root.add(this.shellGroup);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(this.shellGeos.rifle, this.shellMats.rifle);
      m.visible = false;
      this.shellGroup.add(m);
      this.shellPool.push({ mesh: m, active: false, age: 0, life: 0.9, vx: 0, vy: 0, vz: 0, rvx: 0, rvy: 0, rvz: 0 });
    }

    // Unified Survival Forearm + Dynamic Shirt Cuff + Leather Fingerless Glove Builder
    // Sleeves extend deep behind the camera (0.78m) so arms stay anchored even at high FOV (105-120 deg)
    const armContactMat = createContactShadowMaterial(0.28);
    const buildSurvivalArm = (withHandGrip = true): THREE.Group => {
      const g = new THREE.Group();
      const sleeveGeo = new THREE.BoxGeometry(0.078, 0.074, 0.78);
      const uv = sleeveGeo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        // Faces 0,1 (±X) and 2,3 (±Y) stretch along Z -> scale U/V so pixel cloth stays crisp
        const face = Math.floor(i / 4);
        if (face === 0 || face === 1) {
          uv.setX(i, uv.getX(i) * 2.25);
        } else if (face === 2 || face === 3) {
          uv.setY(i, uv.getY(i) * 2.25);
        }
      }
      uv.needsUpdate = true;
      const sleeve = new THREE.Mesh(sleeveGeo, sleeveMat);
      sleeve.position.set(0, 0, 0.38);
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.078, 0.04), cuffMat);
      cuff.position.set(0, 0, 0.0);
      const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.056, 0.055), skinMat);
      wrist.position.set(0, -0.002, -0.04);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.052, 0.105), gloveMat);
      hand.position.set(0, -0.004, -0.105);
      // Soft contact-shadow AO band under the palm/grip interface
      const palmContact = new THREE.Mesh(getSharedContactShadowGeo(), armContactMat);
      palmContact.scale.set(0.095, 1, 0.145);
      palmContact.position.set(0, 0.025, -0.095);
      palmContact.renderOrder = 2;
      g.add(sleeve, cuff, wrist, hand, palmContact);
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
    addPicRail(rifle, 0.047, -0.04, 0.17);
    rifle.add(rStock, rButtPad, rForend, rReceiver, rBarrel, rMuzzle, rBolt, rFloorPlate);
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
    shotgun.add(sStock, sRec, sEject, sBarrel, sBore, sTube, sClamp, sPump);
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
    lever.add(lStock, lRec, lRing, lForend, lBarrel, lTube, lLoop);
    this.weaponSockets.lever_3030 = {
      muzzleZ: -0.66, muzzleY: 0.026,
      optic: [0, 0.058, -0.04],
      muzzle: [0, 0.026, -0.64],
      underbarrel: [0, -0.028, -0.28],
      rail: [0.028, 0.015, -0.3],
      stock: [0, 0.002, 0.2],
    };

    // --- 5. Trailwatch .357 Magnum Revolver (vented-rib blued barrel, stainless frame, fluted cylinder) ---
    const rvRubberMat = new THREE.MeshStandardMaterial({ map: rubberPair.map, roughnessMap: rubberPair.roughnessMap, roughness: 1.0, metalness: 0.04 });
    const rvIvoryMat = new THREE.MeshStandardMaterial({ color: 0xdcd4be, roughness: 0.65, metalness: 0.04 });
    const rvFiberOrange = new THREE.MeshStandardMaterial({ color: 0xf06b22, emissive: 0x772808, emissiveIntensity: 0.42, roughness: 0.35 });
    const rvFiberYellow = new THREE.MeshStandardMaterial({ color: 0xd8f03a, emissive: 0x5c6e0a, emissiveIntensity: 0.42, roughness: 0.35 });
    const rvOliveMat = new THREE.MeshStandardMaterial({ map: olivePair.map, roughnessMap: olivePair.roughnessMap, color: 0x7c866d, roughness: 1.0, metalness: 0.14 });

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
    // Helper: crisp rear U-notch + contrasting front ramp blade aligned to `sightY`
    const addRevolverSights = (
      grp: THREE.Group,
      rearZ: number,
      frontZ: number,
      sightY: number,
      rearBaseY: number,
      frontBaseY: number,
      mat: THREE.Material,
      tipMat: THREE.Material,
    ) => {
      const rH = Math.max(0.005, sightY - rearBaseY + 0.002);
      const rL = new THREE.Mesh(new THREE.BoxGeometry(0.007, rH, 0.012), mat);
      rL.position.set(-0.0068, rearBaseY + rH * 0.5, rearZ);
      const rR = new THREE.Mesh(new THREE.BoxGeometry(0.007, rH, 0.012), mat);
      rR.position.set(0.0068, rearBaseY + rH * 0.5, rearZ);
      const rBase = new THREE.Mesh(new THREE.BoxGeometry(0.021, 0.0032, 0.014), mat);
      rBase.position.set(0, rearBaseY + 0.0012, rearZ);
      // White outline tabs flanking notch for instant daylight acquisition
      const wL = new THREE.Mesh(new THREE.BoxGeometry(0.0022, 0.0042, 0.002), tipMat);
      wL.position.set(-0.0062, sightY - 0.0012, rearZ + 0.0062);
      const wR = new THREE.Mesh(new THREE.BoxGeometry(0.0022, 0.0042, 0.002), tipMat);
      wR.position.set(0.0062, sightY - 0.0012, rearZ + 0.0062);
      const fH = Math.max(0.006, sightY - frontBaseY);
      const fBase = new THREE.Mesh(new THREE.BoxGeometry(0.0046, fH, 0.018), mat);
      fBase.position.set(0, frontBaseY + fH * 0.5, frontZ);
      const fTip = new THREE.Mesh(new THREE.BoxGeometry(0.0048, 0.0044, 0.0055), tipMat);
      fTip.position.set(0, sightY - 0.0016, frontZ + 0.0072);
      grp.add(rL, rR, rBase, wL, wR, fBase, fTip);
    };
    const addSpeedloader = (radius: number, rounds: number, zPos: number): THREE.Group => {
      const ld = new THREE.Group();
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.65, radius * 0.65, 0.022, 10), darkSteel);
      knob.rotation.x = Math.PI / 2;
      knob.position.z = 0.036;
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, 0.009, 12), matteAlloy);
      plate.rotation.x = Math.PI / 2;
      plate.position.z = 0.022;
      ld.add(knob, plate);
      for (let i = 0; i < rounds; i++) {
        const a = (i / rounds) * Math.PI * 2;
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.21, radius * 0.22, 0.044, 6), brassAccent);
        tip.rotation.x = Math.PI / 2;
        tip.position.set(Math.cos(a) * radius * 0.56, Math.sin(a) * radius * 0.56, 0);
        ld.add(tip);
      }
      ld.position.set(0, 0, zPos);
      ld.visible = false;
      return ld;
    };
    const hiVisMat = new THREE.MeshBasicMaterial({ color: 0xff7a2f });

    const rvFrame = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.058, 0.135), matteAlloy);
    rvFrame.position.set(0, 0.014, -0.088);
    const rvTopStrap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.105), matteAlloy);
    rvTopStrap.position.set(0, 0.046, -0.095);
    const rvHammer = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.016, 0.018), darkSteel);
    rvHammer.position.set(0, 0.028, -0.012); // tucked neatly below 0.056 sightline
    rvHammer.rotation.x = 0.42;
    const rvCrane = new THREE.Group();
    rvCrane.position.set(-0.018, -0.006, -0.098);
    const rvCyl = makeRevolverCylinder(0.024, 0.068, 6, bluedSteel, true);
    rvCyl.position.set(0.018, 0.023, 0);
    const rvLoader = addSpeedloader(0.023, 6, 0.08);
    rvLoader.position.set(0.018, 0.023, 0.08);
    rvCrane.add(rvCyl, rvLoader);
    this.revolverCyl = rvCyl;
    this.revolverCyls.revolver_357 = rvCyl;
    this.revolverCranes.revolver_357 = rvCrane;
    this.revolverLoaders.revolver_357 = rvLoader;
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
    addRevolverSights(revolver, -0.056, -0.332, 0.058, 0.051, 0.048, darkSteel, hiVisMat);
    revolver.add(rvGrip, rvBackstrap, rvFrame, rvTopStrap, rvHammer, rvCrane, rvBarrel, rvUnderlug, rvRib, rvRod);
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
    const r44Hammer = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.018, 0.018), darkSteel);
    r44Hammer.position.set(0, 0.031, -0.012); // tucked below 0.062 sightline
    r44Hammer.rotation.x = 0.44;
    const r44Crane = new THREE.Group();
    r44Crane.position.set(-0.021, -0.008, -0.102);
    const r44Cyl = makeRevolverCylinder(0.029, 0.078, 6, matteAlloy, true);
    r44Cyl.position.set(0.021, 0.026, 0);
    const r44Loader = addSpeedloader(0.027, 6, 0.085);
    r44Loader.position.set(0.021, 0.026, 0.085);
    r44Crane.add(r44Cyl, r44Loader);
    this.revolverCyls.revolver_44mag = r44Cyl;
    this.revolverCranes.revolver_44mag = r44Crane;
    this.revolverLoaders.revolver_44mag = r44Loader;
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
    const r44Guard = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.024, 0.052), darkSteel);
    r44Guard.position.set(0, -0.022, -0.066);
    addRevolverSights(revolver44, -0.038, -0.422, 0.064, 0.055, 0.052, darkSteel, hiVisMat);
    revolver44.add(r44Grip, r44Frame, r44Hammer, r44Crane, r44Barrel, r44Lug, r44TopRail, r44Bore, r44Guard);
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
    const r45Hammer = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.015, 0.016), darkSteel);
    r45Hammer.position.set(0, 0.024, -0.012); // tucked below 0.051 sightline
    r45Hammer.rotation.x = 0.44;
    const r45Crane = new THREE.Group();
    r45Crane.position.set(-0.017, -0.006, -0.095);
    const r45Cyl = makeRevolverCylinder(0.023, 0.066, 6, darkSteel, false);
    r45Cyl.position.set(0.017, 0.022, 0);
    const r45Loader = addSpeedloader(0.022, 6, 0.078);
    r45Loader.position.set(0.017, 0.022, 0.078);
    r45Crane.add(r45Cyl, r45Loader);
    this.revolverCyls.revolver_45_wheelgun = r45Cyl;
    this.revolverCranes.revolver_45_wheelgun = r45Crane;
    this.revolverLoaders.revolver_45_wheelgun = r45Loader;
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
    const r45Bore = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8), boreDark);
    r45Bore.rotation.x = Math.PI / 2;
    r45Bore.position.set(0, 0.029, -0.396);
    const r45Guard = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.022, 0.048), brassAccent);
    r45Guard.position.set(0, -0.02, -0.06);
    addRevolverSights(revolver45, -0.036, -0.382, 0.051, 0.038, 0.04, brassAccent, hiVisMat);
    revolver45.add(r45Grip, r45Backstrap, r45Frame, r45Gate, r45Hammer, r45Crane, r45Barrel, r45EjHousing, r45EjCap, r45Bore, r45Guard);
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
    const r22Hammer = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.013, 0.014), darkSteel);
    r22Hammer.position.set(0, 0.022, -0.015);
    r22Hammer.rotation.x = 0.36;
    const r22Crane = new THREE.Group();
    r22Crane.position.set(-0.016, -0.006, -0.088);
    const r22Cyl = makeRevolverCylinder(0.021, 0.054, 10, darkSteel, true);
    r22Cyl.position.set(0.016, 0.02, 0);
    const r22Loader = addSpeedloader(0.02, 8, 0.068);
    r22Loader.position.set(0.016, 0.02, 0.068);
    r22Crane.add(r22Cyl, r22Loader);
    this.revolverCyls.revolver_22_kit = r22Cyl;
    this.revolverCranes.revolver_22_kit = r22Crane;
    this.revolverLoaders.revolver_22_kit = r22Loader;
    const r22Barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.0105, 0.155, 8), darkSteel);
    r22Barrel.rotation.x = Math.PI / 2;
    r22Barrel.position.set(0, 0.024, -0.198);
    const r22Shroud = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.018, 0.12), rvOliveMat);
    r22Shroud.position.set(0, 0.015, -0.18);
    const r22ThreadCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.024, 8), matteAlloy);
    r22ThreadCap.rotation.x = Math.PI / 2;
    r22ThreadCap.position.set(0, 0.024, -0.278);
    const r22Guard = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.042), darkSteel);
    r22Guard.position.set(0, -0.018, -0.056);
    addRevolverSights(revolver22, -0.036, -0.268, 0.043, 0.036, 0.033, darkSteel, hiVisMat);
    revolver22.add(r22Grip, r22Frame, r22Hammer, r22Crane, r22Barrel, r22Shroud, r22ThreadCap, r22Guard);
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
    const mMag = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.16, 0.062), oliveCrate);
    mMag.rotation.x = 0.18;
    mMag.position.set(0, -0.088, -0.09);
    const mGrip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.095, 0.046), darkSteel);
    mGrip.rotation.x = 0.3;
    mGrip.position.set(0, -0.055, 0.07);
    addPicRail(carbine556, 0.054, -0.15, 0.45);
    carbine556.add(mUpper, mCharge, mBuffer, mStock, mRail, mBarrel, mMag, mGrip);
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
    pSlideGrp.add(pSlide);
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
    const mpMag = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.18, 0.042), darkSteel);
    mpMag.rotation.x = 0.22;
    mpMag.position.set(0, -0.095, -0.16);
    const mpStock = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.2), darkSteel);
    mpStock.position.set(0, -0.008, 0.18);
    addPicRail(mp5Smg, 0.05, -0.06, 0.14);
    mp5Smg.add(mpRec, mpCockTube, mpHand, mpBarrel, mpMag, mpStock);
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
    pipeSmg.add(
      smgRec, smgRust, smgShroud, smgThinBarrel, smgForegrip, smgTape,
      smgMag, smgLower, smgOrangeGrip, smgWireGuard, smgWireFront,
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

    // --- Copper Makeshift Melee Tools (crisp 16x16 voxel-matched pixel PBR) ---
    const copperPipeClub = buildDetailedMeleeGroup('copper_pipe_club', this.meleeMats);
    const copperBlade = buildDetailedMeleeGroup('copper_blade', this.meleeMats);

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
    for (const bx of [-0.0155, 0.0155]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.48, 10), bluedSteel);
      b.rotation.x = Math.PI / 2;
      b.position.set(bx, 0.026, -0.34);
      const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.01, 8), boreDark);
      bore.rotation.x = Math.PI / 2;
      bore.position.set(bx, 0.026, -0.58);
      const hammer = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.018, 0.02), darkSteel);
      hammer.position.set(bx * 1.32, 0.033, 0.022);
      hammer.rotation.x = 0.58;
      dbl12ga.add(b, bore, hammer);
    }
    dbl12ga.add(dStock, dRec, dFore, dRib);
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
    addPicRail(trail22, 0.038, -0.04, 0.12);
    trail22.add(tStock, tFore, tRec, tBarrel);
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
    trench1897.add(trStock, trRec, trBarrel, trTube, trPump, trSpineL, trSpineR, trLug);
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
    addPicRail(akm762, 0.062, -0.04, 0.14);
    akm762.add(akStock, akRec, akDust, akHand, akBarrel, akGas, akSlant, akMag, akGrip);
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
    const placeBand = (mesh: THREE.Mesh, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const len = Math.max(0.01, Math.sqrt(dx * dx + dy * dy + dz * dz));
      mesh.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
      mesh.scale.set(1, 1, len);
      _vmBandDir.set(dx / len, dy / len, dz / len);
      mesh.quaternion.setFromUnitVectors(_vmZAxis, _vmBandDir);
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

    // --- Melee & Tools (crisp 16x16 voxel-matched pixel PBR — no over-detailed high-res texture) ---
    const crowbar = buildDetailedMeleeGroup('crowbar', this.meleeMats);
    const axe = buildDetailedMeleeGroup('axe', this.meleeMats);
    const hatchet = buildDetailedMeleeGroup('hatchet', this.meleeMats);
    const fireAxe = buildDetailedMeleeGroup('fire_axe', this.meleeMats);
    const spikedBat = buildDetailedMeleeGroup('spiked_bat', this.meleeMats);
    const machete = buildDetailedMeleeGroup('machete', this.meleeMats);
    const pickaxe = buildDetailedMeleeGroup('pickaxe', this.meleeMats);
    const shovel = buildDetailedMeleeGroup('shovel', this.meleeMats);
    const handsaw = buildDetailedMeleeGroup('handsaw', this.meleeMats);
    const stoneKnife = buildDetailedMeleeGroup('stone_knife', this.meleeMats);
    const stoneHatchet = buildDetailedMeleeGroup('stone_hatchet', this.meleeMats);
    const stonePickaxe = buildDetailedMeleeGroup('stone_pickaxe', this.meleeMats);
    const woodenSpear = buildDetailedMeleeGroup('wooden_spear', this.meleeMats);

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

    // 3D Stepped Stair model held in hand (2-step L-shape matching world stair geometry!)
    const stairGrp = new THREE.Group();
    stairGrp.position.set(0, -0.02, -0.26);
    stairGrp.rotation.set(0.24, 0.48, 0);
    stairGrp.visible = false;
    const stairBottom = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.085, 0.17), this.buildCubeMat);
    stairBottom.position.set(0, -0.0425, 0);
    const stairTop = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.085, 0.085), this.buildCubeMat);
    stairTop.position.set(0, 0.0425, -0.0425);
    stairGrp.add(stairBottom, stairTop);
    build.add(stairGrp);
    this.buildStairGroup = stairGrp;
    this.buildStairMeshes = [stairBottom, stairTop];

    // Flat Minecraft-style Ladder item plane held in hand (double-sided cutout, NOT a cube!)
    this.buildLadderMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.08,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
    });
    this.buildLadderMesh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.21, 0.018), this.buildLadderMat);
    this.buildLadderMesh.position.set(0.01, -0.02, -0.25);
    this.buildLadderMesh.rotation.set(0.16, 0.34, -0.05);
    this.buildLadderMesh.visible = false;
    build.add(this.buildLadderMesh);

    // --- Medkit / Consumables Showcase Rig ---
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
    this.medkitFallbackGroup.add(mPouch, mCrossH, mCrossV);
    this.consumableBank = buildConsumableModelBank();
    this.consumableBank.root.position.set(-0.01, -0.03, -0.22);
    this.consumableBank.root.rotation.set(0.14, -0.28, 0.05);
    this.consumableBank.root.scale.setScalar(1.38);
    medkit.add(this.medkitFallbackGroup, this.consumableBank.root);

    // --- 24b. Rolled Camping Bedroll (held horizontally across both forearms) ---
    const bedroll = new THREE.Group();
    const brOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.42, 16), oliveCrate);
    brOuter.rotation.z = Math.PI / 2;
    const brInner = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.424, 14), fdeTanMat);
    brInner.rotation.z = Math.PI / 2;
    const brCore = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.428, 12), leatherGripMat);
    brCore.rotation.z = Math.PI / 2;
    const brStrapL = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.028, 16), leatherGripMat);
    brStrapL.rotation.z = Math.PI / 2;
    brStrapL.position.x = -0.125;
    const brStrapR = brStrapL.clone();
    brStrapR.position.x = 0.125;
    const brBuckleL = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.022, 0.024), brassAccent);
    brBuckleL.position.set(-0.125, 0.088, 0.032);
    const brBuckleR = brBuckleL.clone();
    brBuckleR.position.x = 0.125;
    const brLoop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.014, 0.022), leatherGripMat);
    brLoop.position.set(0, 0.102, 0);
    bedroll.add(brOuter, brInner, brCore, brStrapL, brStrapR, brBuckleL, brBuckleR, brLoop);
    bedroll.position.set(-0.04, -0.04, -0.26);
    bedroll.rotation.set(0.14, 0.18, -0.06);

    // --- 24c. High-Detail Tactical Field Binoculars (right-hand grip, gun-grade PBR materials & lenses) ---
    const binoculars = new THREE.Group();
    const binoArmorMat = oliveCrate.clone();
    binoArmorMat.color.setHex(0x3a403a);
    binoArmorMat.roughness = 0.92;
    binoArmorMat.metalness = 0.08;
    const binoRubberMat = leatherGripMat.clone();
    binoRubberMat.color.setHex(0x232629);
    binoRubberMat.roughness = 0.94;
    binoRubberMat.metalness = 0.05;
    const binoSteelMat = darkSteel.clone();
    binoSteelMat.color.setHex(0x2b3036);
    binoSteelMat.metalness = 0.68;
    const binoAlloyMat = matteAlloy.clone();
    binoAlloyMat.color.setHex(0x646c73);
    binoAlloyMat.metalness = 0.56;
    const binoBrassMat = brassAccent.clone();
    binoBrassMat.metalness = 0.78;
    const binoObjLensMat = new THREE.MeshStandardMaterial({
      color: 0x0b2a36,
      emissive: 0x0e4f52,
      emissiveIntensity: 0.42,
      roughness: 0.08,
      metalness: 0.92,
    });
    const binoEyeLensMat = new THREE.MeshStandardMaterial({
      color: 0x0f2538,
      emissive: 0x1e4d6b,
      emissiveIntensity: 0.32,
      roughness: 0.06,
      metalness: 0.95,
    });
    this.binoFadeMaterials.push(
      binoArmorMat, binoRubberMat, binoSteelMat, binoAlloyMat, binoBrassMat, binoObjLensMat, binoEyeLensMat,
    );
    for (const bm of this.binoFadeMaterials) this.binoBaseOpacities.push(1.0);

    const tubeHalfSep = 0.036;
    for (const side of [-1, 1] as const) {
      const tx = side * tubeHalfSep;
      // Main stepped barrel (objective bell -> tapered mid-tube -> prism housing -> eyepiece neck)
      const objBell = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.027, 0.068, 16), binoArmorMat);
      objBell.rotation.x = Math.PI / 2;
      objBell.position.set(tx, 0, -0.082);
      const objBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.0305, 0.0305, 0.012, 16), binoSteelMat);
      objBezel.rotation.x = Math.PI / 2;
      objBezel.position.set(tx, 0, -0.114);
      const objRim = new THREE.Mesh(new THREE.CylinderGeometry(0.0272, 0.0272, 0.008, 16), binoRubberMat);
      objRim.rotation.x = Math.PI / 2;
      objRim.position.set(tx, 0, -0.12);
      const objLens = new THREE.Mesh(new THREE.CylinderGeometry(0.0245, 0.0245, 0.004, 16), binoObjLensMat);
      objLens.rotation.x = Math.PI / 2;
      objLens.position.set(tx, 0, -0.111);
      const objRingTrim = new THREE.Mesh(new THREE.TorusGeometry(0.0278, 0.0018, 6, 18), binoAlloyMat);
      objRingTrim.position.set(tx, 0, -0.106);

      const midTube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.0225, 0.072, 16), binoArmorMat);
      midTube.rotation.x = Math.PI / 2;
      midTube.position.set(tx, 0, -0.018);

      // Tactile rubber armor grip ribs wrapped around each barrel
      for (let ri = 0; ri < 3; ri++) {
        const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.0282 - ri * 0.0008, 0.0282 - ri * 0.0008, 0.009, 14), binoRubberMat);
        rib.rotation.x = Math.PI / 2;
        rib.position.set(tx, 0, -0.046 + ri * 0.022);
        binoculars.add(rib);
      }
      // Subtle molded thumb-rest / side grip bolster
      const gripBolster = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.024, 0.056), binoRubberMat);
      gripBolster.position.set(tx + side * 0.024, -0.006, -0.016);

      // Machined prism housing collar & eyepiece tube
      const prismCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.0235, 0.0235, 0.028, 14), binoSteelMat);
      prismCollar.rotation.x = Math.PI / 2;
      prismCollar.position.set(tx, 0, 0.028);
      const diopterRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.016, 14), side === 1 ? binoBrassMat : binoAlloyMat);
      diopterRing.rotation.x = Math.PI / 2;
      diopterRing.position.set(tx, 0, 0.046);
      const eyeCup = new THREE.Mesh(new THREE.CylinderGeometry(0.0225, 0.0195, 0.022, 16), binoRubberMat);
      eyeCup.rotation.x = Math.PI / 2;
      eyeCup.position.set(tx, 0, 0.064);
      const eyeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0165, 0.004, 16), binoEyeLensMat);
      eyeLens.rotation.x = Math.PI / 2;
      eyeLens.position.set(tx, 0, 0.058);

      // Side strap lug & steel D-ring
      const lug = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.016), binoSteelMat);
      lug.position.set(tx + side * 0.026, 0.012, 0.012);
      const dRing = new THREE.Mesh(new THREE.TorusGeometry(0.007, 0.0014, 6, 10), binoAlloyMat);
      dRing.rotation.y = Math.PI / 2;
      dRing.position.set(tx + side * 0.032, 0.012, 0.012);

      // Lower dovetail rail ridge / plate
      const underPlate = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.008, 0.068), binoSteelMat);
      underPlate.position.set(tx, -0.025, -0.034);

      binoculars.add(
        objBell, objBezel, objRim, objLens, objRingTrim,
        midTube, gripBolster, prismCollar, diopterRing, eyeCup, eyeLens,
        lug, dRing, underPlate,
      );
    }

    // Center articulated hinge bridge, tension cap & knurled focus wheel
    const bridgeFront = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.018, 0.022), binoSteelMat);
    bridgeFront.position.set(0, 0.004, -0.056);
    const bridgeRear = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.016, 0.020), binoSteelMat);
    bridgeRear.position.set(0, 0.006, 0.018);
    const hingeAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.118, 12), binoSteelMat);
    hingeAxle.rotation.x = Math.PI / 2;
    hingeAxle.position.set(0, 0.006, -0.022);
    const tripodCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.010, 12), binoBrassMat);
    tripodCap.rotation.x = Math.PI / 2;
    tripodCap.position.set(0, 0.006, -0.084);
    const focusWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.028, 16), binoRubberMat);
    focusWheel.rotation.x = Math.PI / 2;
    focusWheel.position.set(0, 0.016, -0.012);
    const focusRingF = new THREE.Mesh(new THREE.TorusGeometry(0.0162, 0.0018, 6, 16), binoAlloyMat);
    focusRingF.position.set(0, 0.016, -0.024);
    const focusRingB = new THREE.Mesh(new THREE.TorusGeometry(0.0162, 0.0018, 6, 16), binoAlloyMat);
    focusRingB.position.set(0, 0.016, 0.0);
    // Top spec plate with brass rivets
    const specPlate = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.004, 0.016), binoBrassMat);
    specPlate.position.set(0.036, 0.0265, -0.018);
    binoculars.add(bridgeFront, bridgeRear, hingeAxle, tripodCap, focusWheel, focusRingF, focusRingB, specPlate);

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
    const kGripL = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.14, 8), rubberMat);
    kGripL.rotation.z = Math.PI / 2;
    kGripL.position.set(-0.20, 0, 0);
    const kGripR = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.14, 8), rubberMat);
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
    this.extraBolts = newFirearms.actionParts.bolts as Partial<Record<HotbarSlotMode, THREE.Object3D>>;
    this.extraSlides = newFirearms.actionParts.slides as Partial<Record<HotbarSlotMode, THREE.Object3D>>;
    this.extraPumps = newFirearms.actionParts.pumps as Partial<Record<HotbarSlotMode, THREE.Object3D>>;
    for (const obj of [
      ...Object.values(this.extraBolts),
      ...Object.values(this.extraSlides),
      ...Object.values(this.extraPumps),
    ]) {
      if (obj) this.actionRestZ.set(obj, obj.position.z);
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
      pipe_pistol: newFirearms.models.pipe_pistol,
      pipe_revolver: newFirearms.models.pipe_revolver,
      pipe_rifle: newFirearms.models.pipe_rifle,
      pipe_auto_carbine: newFirearms.models.pipe_auto_carbine,
      black_powder_musket: newFirearms.models.black_powder_musket,
      vault_carbine: vaultCarbine,
      vault_pdw: vaultPdw,
      axe,
      build,
      medkit,
      bedroll,
      binoculars,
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
      revolver_357: { ...pistolPose, adsY: -0.058 },
      revolver_44mag: { ...pistolPose, adsY: -0.064 },
      revolver_45_wheelgun: { ...pistolPose, adsY: -0.051 },
      revolver_22_kit: { ...pistolPose, adsY: -0.043 },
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
      pipe_pistol: newFirearms.poses.pipe_pistol as ArmGripPose,
      pipe_revolver: newFirearms.poses.pipe_revolver as ArmGripPose,
      pipe_rifle: newFirearms.poses.pipe_rifle as ArmGripPose,
      pipe_auto_carbine: newFirearms.poses.pipe_auto_carbine as ArmGripPose,
      black_powder_musket: newFirearms.poses.black_powder_musket as ArmGripPose,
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
      bedroll: {
        rightPos: [0.14, -0.09, -0.12],
        rightRot: [0.22, -0.28, 0.14],
        leftPos: [-0.22, -0.085, -0.14],
        leftRot: [0.22, 0.34, -0.16],
        leftVisible: true,
        adsY: 0,
      },
      binoculars: {
        rightPos: [0.062, -0.062, 0.022],
        rightRot: [0.16, -0.24, 0.06],
        leftPos: [-0.08, -0.12, -0.09],
        leftRot: [0.22, -0.22, -0.08],
        leftVisible: false,
        adsY: 0,
      },
    };

    // Authoritatively lock ADS eye height to every firearm's exact IRON_SIGHT_SPECS sightline!
    for (const [key, spec] of Object.entries(IRON_SIGHT_SPECS)) {
      const pose = this.armPoses[key as HotbarSlotMode];
      if (pose && spec) {
        pose.adsY = computeAlignedAdsY(spec);
      }
    }
    // Share exact high-detail 1P weapon, bow, crossbow, slingshot & melee models with 3P rigs & AI!
    registerFirstPersonModelProvider((mode) => this.cloneModelForThirdPerson(mode as HotbarSlotMode));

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

  /** Connects the live Picture-in-Picture scope ShaderMaterial so mounted scopes display real magnified optics. */
  setPipLensMaterial(mat: THREE.ShaderMaterial): void {
    this.pipLensMat = mat;
    this.attMats.pipLens = mat;
    this.activeAttachmentsKey = '';
    this.rebuildAttachmentMeshes();
  }

  /** Swaps between 3D PiP/collimated optics ('pip') and classic 2D scope overlays ('overlay'). */
  setOpticRenderMode(mode: 'pip' | 'overlay'): void {
    if (this.opticRenderMode === mode) return;
    this.opticRenderMode = mode;
    this.activeAttachmentsKey = '';
    this.rebuildAttachmentMeshes();
  }

  setViewportAspect(aspect: number): void {
    const clamped = Math.max(0.5, Math.min(4.0, Number.isFinite(aspect) ? aspect : 16 / 9));
    this.viewportAspect = clamped;
    for (const mat of Object.values(this.collimatedMats)) {
      if (mat) mat.uniforms.uAspect.value = clamped;
    }
  }

  private getOrCreateCollimatedMat(kind: 'red_dot' | 'holo' | 'reflex_green' | 'rmr_green' | 'dot_amber' | 'holo_cyan' | 'reflex_tpost' | 'holo_delta' | 'scrap_red_dot'): THREE.ShaderMaterial {
    const existing = this.collimatedMats[kind];
    if (existing) return existing;
    const isGreen = kind === 'reflex_green' || kind === 'rmr_green' || kind === 'reflex_tpost';
    const isAmber = kind === 'dot_amber' || kind === 'holo_delta';
    const isCyan = kind === 'holo_cyan';
    const tint = isCyan
      ? new THREE.Vector3(0.06, 0.19, 0.24)
      : isGreen
        ? new THREE.Vector3(0.08, 0.22, 0.16)
        : isAmber
          ? new THREE.Vector3(0.14, 0.17, 0.20)
          : new THREE.Vector3(0.09, 0.16, 0.22);
    const color = isCyan
      ? new THREE.Vector3(0.27, 0.94, 1.0)
      : isGreen
        ? new THREE.Vector3(0.28, 1.0, 0.52)
        : kind === 'dot_amber'
          ? new THREE.Vector3(1.0, 0.72, 0.22)
          : kind === 'holo_delta'
            ? new THREE.Vector3(1.0, 0.84, 0.34)
            : kind === 'scrap_red_dot'
              ? new THREE.Vector3(1.0, 0.28, 0.14)
              : new THREE.Vector3(1.0, 0.24, 0.18);
    const uKind =
      kind === 'holo' ? 1.0
      : kind === 'reflex_green' ? 2.0
      : kind === 'dot_amber' ? 3.0
      : kind === 'holo_cyan' ? 4.0
      : kind === 'reflex_tpost' ? 5.0
      : kind === 'holo_delta' ? 6.0
      : kind === 'scrap_red_dot' ? 7.0
      : 0.0;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uParallax: { value: new THREE.Vector2(0, 0) },
        uAds: { value: 0 },
        uAspect: { value: this.viewportAspect },
        uTint: { value: tint },
        uColor: { value: color },
        uKind: { value: uKind },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec2 vNdc;
        void main() {
          vUv = uv;
          vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          vNdc = clipPos.xy / max(0.0001, clipPos.w);
          gl_Position = clipPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec2 uParallax;
        uniform float uAds;
        uniform float uAspect;
        uniform vec3 uTint;
        uniform vec3 uColor;
        uniform float uKind;
        varying vec2 vUv;
        varying vec2 vNdc;

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          // TRUE INFINITE-FOCUS COLLIMATED CROSSHAIR:
          // Projects the reticle in camera NDC screen space relative to the true aim ray (uParallax),
          // so the crosshair stays locked on the world target even as the optic housing shifts/bobs/sways!
          float retScale = mix(8.5, 11.2, uAds);
          vec2 r = (vNdc - uParallax) * retScale;
          r.x *= uAspect;

          float ret = 0.0;
          if (uKind < 0.5) {
            // Crisp glowing red/green dot with tight soft halo
            float d = length(r);
            float core = 1.0 - smoothstep(0.036, 0.082, d);
            float halo = (1.0 - smoothstep(0.045, 0.22, d)) * 0.24;
            ret = max(core, halo);
          } else if (uKind < 1.5) {
            // True floating EOTech holographic 65-MOA ring + cardinal stadia ticks + center dot
            float d = length(r);
            float dotCore = 1.0 - smoothstep(0.028, 0.064, d);
            float ring = 1.0 - smoothstep(0.022, 0.052, abs(d - 0.42));
            float hTick = (1.0 - smoothstep(0.016, 0.038, abs(r.y))) * step(0.32, abs(r.x)) * (1.0 - step(0.58, abs(r.x)));
            float vTick = (1.0 - smoothstep(0.016, 0.038, abs(r.x))) * step(0.32, abs(r.y)) * (1.0 - step(0.58, abs(r.y)));
            ret = max(max(dotCore, ring * 0.88), max(hTick, vTick) * 0.92);
          } else if (uKind < 2.5) {
            // Crisp green triangular chevron apex
            vec2 c = r;
            c.y -= 0.02;
            float dy = -c.y;
            float wing = abs(abs(c.x) - dy * 0.62);
            float arms = (1.0 - smoothstep(0.02, 0.052, wing)) * step(-0.02, dy) * (1.0 - step(0.24, dy));
            float apex = 1.0 - smoothstep(0.024, 0.06, length(c));
            ret = max(arms * 0.95, apex);
          } else if (uKind < 3.5) {
            // Amber micro dot with fine horizontal stadia wings
            float d = length(r);
            float core = 1.0 - smoothstep(0.032, 0.072, d);
            float hWing = (1.0 - smoothstep(0.014, 0.032, abs(r.y))) * step(0.16, abs(r.x)) * (1.0 - step(0.42, abs(r.x)));
            ret = max(core, hWing * 0.78);
          } else if (uKind < 4.5) {
            // Cyan dual-ring diamond holo reticle
            float d = length(r);
            float dotCore = 1.0 - smoothstep(0.026, 0.058, d);
            float innerRing = 1.0 - smoothstep(0.018, 0.044, abs(d - 0.28));
            float diamond = abs(r.x) + abs(r.y);
            float dLine = 1.0 - smoothstep(0.020, 0.048, abs(diamond - 0.50));
            ret = max(max(dotCore, innerRing * 0.72), dLine * 0.85);
          } else if (uKind < 5.5) {
            // Green tactical T-post reflex reticle
            float d = length(r);
            float dotCore = 1.0 - smoothstep(0.028, 0.060, d);
            float hBar = (1.0 - smoothstep(0.018, 0.042, abs(r.y))) * step(0.11, abs(r.x)) * (1.0 - step(0.44, abs(r.x)));
            float vPost = (1.0 - smoothstep(0.020, 0.044, abs(r.x))) * step(0.09, -r.y) * (1.0 - step(0.46, -r.y));
            ret = max(dotCore, max(hBar, vPost) * 0.90);
          } else if (uKind < 6.5) {
            // Coyote-tan delta-triangle holo
            float topTip = 1.0 - smoothstep(0.026, 0.06, length(r - vec2(0.0, 0.14)));
            float dy = 0.14 - r.y;
            float side = abs(abs(r.x) - dy * 0.65);
            float sides = (1.0 - smoothstep(0.020, 0.048, side)) * step(0.0, dy) * (1.0 - step(0.36, dy));
            float base = (1.0 - smoothstep(0.020, 0.048, abs(dy - 0.36))) * (1.0 - step(0.24, abs(r.x)));
            float tick = (1.0 - smoothstep(0.014, 0.032, abs(r.x))) * step(0.28, r.y) * (1.0 - step(0.46, r.y));
            ret = max(max(topTip, max(sides, base) * 0.9), tick * 0.72);
          } else {
            // Scrap red dot: chunky emitter dot + faint crude wire crosshair
            float d = length(r);
            float core = 1.0 - smoothstep(0.046, 0.105, d);
            float halo = (1.0 - smoothstep(0.06, 0.28, d)) * 0.30;
            float crossH = (1.0 - smoothstep(0.014, 0.030, abs(r.y))) * step(0.11, abs(r.x)) * (1.0 - step(0.28, abs(r.x)));
            float crossV = (1.0 - smoothstep(0.014, 0.030, abs(r.x))) * step(0.11, abs(r.y)) * (1.0 - step(0.28, abs(r.y)));
            ret = max(max(core, halo), max(crossH, crossV) * 0.55);
          }

          // Clip reticle strictly inside collimator glass edge
          float edge = min(1.0 - smoothstep(0.86, 1.0, abs(p.x)), 1.0 - smoothstep(0.86, 1.0, abs(p.y)));
          float retAlpha = ret * edge * mix(0.42, 1.0, uAds);
          // Subtle anti-reflective lens sheen
          float sheen = (0.04 + 0.032 * max(0.0, 1.0 - abs(p.x - p.y * 0.7))) * mix(0.75, 0.46, uAds);
          vec3 col = mix(uTint, uColor * 1.18, clamp(retAlpha * 1.3, 0.0, 1.0));
          float alpha = clamp(max(sheen, retAlpha * 0.98), 0.0, 1.0);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      side: THREE.DoubleSide,
    });
    this.collimatedMats[kind] = mat;
    return mat;
  }

  /** Returns a deep clone of the exact first-person 3D model for third-person rendering. */
  cloneModelForThirdPerson(mode: HotbarSlotMode): THREE.Group | null {
    const src = this.models[mode];
    if (!src) return null;
    const clone = src.clone(true);
    clone.visible = true;
    clone.position.set(0, 0, 0);
    clone.rotation.set(0, 0, 0);
    clone.scale.set(1, 1, 1);
    return clone;
  }

  getAdsAlpha(): number {
    return this.adsAlpha;
  }

  getRecoilState(): Readonly<RecoilSpringState> {
    return this.recoilState;
  }

  getSwayState(): { x: number; y: number } {
    return { x: this.swayX, y: this.swayY };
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
      this.pendingAttachments = null;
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

  /** Selects the active high-detail 3D consumable model displayed inside the hands. */
  setConsumableKey(key: ConsumableVisualKey): void {
    if (this.activeConsumableKey === key) return;
    const prev = this.consumableBank.models[this.activeConsumableKey];
    if (prev) prev.visible = false;
    this.activeConsumableKey = key;
    const next = this.consumableBank.models[key];
    if (next) {
      next.visible = true;
      this.medkitFallbackGroup.visible = false;
    } else {
      this.medkitFallbackGroup.visible = true;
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

  private pendingAttachments: WeaponAttachmentLoadout | null = null;

  setAttachments(loadout?: WeaponAttachmentLoadout | null): void {
    const next = loadout ?? {};
    if (this.switchPhase === 'drop' && this.switchPendingMode && this.switchPendingMode !== this.activeMode) {
      this.pendingAttachments = { ...next };
      return;
    }
    const key = `${this.activeMode}|${next.optic ?? ''}|${next.muzzle ?? ''}|${next.underbarrel ?? ''}|${next.mag ?? ''}|${next.rail ?? ''}|${next.stock ?? ''}`;
    if (key === this.activeAttachmentsKey) return;
    this.activeAttachmentsKey = key;
    this.activeAttachments = { ...next };
    this.pendingAttachments = null;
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
    this.activeOpticLensOffsetY = null;
    this.activeOpticLensOffsetZ = null;
    this.activeOpticIsPip = false;
    this.activeOpticIsCollimated = false;
    this.activeCollimatedMat = null;
    const sock = this.weaponSockets[this.activeMode];
    if (!sock) return;
    const slots: AttachmentSlot[] = ['optic', 'muzzle', 'underbarrel', 'rail', 'mag', 'stock'];
    for (const slot of slots) {
      const id = this.activeAttachments[slot];
      const pos = sock[slot];
      if (!id || !pos) continue;
      const g = buildAttachmentMeshGroup(slot, id, this.attMats);
      g.position.set(pos[0], pos[1], pos[2]);
      if (slot === 'optic') {
        g.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.userData?.isPipLens) {
            obj.renderOrder = 40;
            if (this.opticRenderMode === 'pip' && this.pipLensMat) {
              obj.material = this.pipLensMat;
              this.activeOpticIsPip = true;
            }
            this.activeOpticLensOffsetY = pos[1] + obj.position.y;
            this.activeOpticLensOffsetZ = pos[2] + obj.position.z;
          } else if (obj instanceof THREE.Mesh && obj.userData?.isCollimatedGlass) {
            obj.renderOrder = 40;
            const kind = obj.userData.reticleKind as 'red_dot' | 'holo' | 'reflex_green' | 'rmr_green' | 'dot_amber' | 'holo_cyan' | 'reflex_tpost' | 'holo_delta' | 'scrap_red_dot';
            if (this.opticRenderMode === 'pip' && kind) {
              const mat = this.getOrCreateCollimatedMat(kind);
              obj.material = mat;
              this.activeCollimatedMat = mat;
              this.activeOpticIsCollimated = true;
              this.activeOpticLensOffsetY = pos[1] + obj.position.y;
              this.activeOpticLensOffsetZ = pos[2] + obj.position.z;
            }
          } else if (obj instanceof THREE.Mesh && obj.userData?.isStaticReticle) {
            if (this.opticRenderMode === 'pip') obj.visible = false;
          }
        });
      }
      this.attachmentMountGroup.add(g);
    }
  }

  setBuildBlockTile(
    albedoTex: THREE.Texture,
    normalTex: THREE.Texture,
    roughnessTex: THREE.Texture,
    tileId: number,
    isGlass = false,
    shape: 'cube' | 'stair' | 'ladder' = 'cube',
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
    const applyBoxUv = (mesh: THREE.Mesh, vScale = 1, uScale = 1) => {
      const uvAttr = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
      const mu1 = u0 + (u1 - u0) * uScale;
      const mv0 = v1 - (v1 - v0) * vScale;
      for (let f = 0; f < 6; f++) {
        const base = f * 4;
        uvAttr.setXY(base + 0, u0, v1);
        uvAttr.setXY(base + 1, mu1, v1);
        uvAttr.setXY(base + 2, u0, mv0);
        uvAttr.setXY(base + 3, mu1, mv0);
      }
      uvAttr.needsUpdate = true;
    };

    this.buildCube.visible = shape === 'cube';
    this.buildStairGroup.visible = shape === 'stair';
    this.buildLadderMesh.visible = shape === 'ladder';

    if (shape === 'ladder') {
      applyBoxUv(this.buildLadderMesh);
      this.buildLadderMat.map = albedoTex;
      this.buildLadderMat.normalMap = normalTex;
      this.buildLadderMat.roughnessMap = roughnessTex;
      this.buildLadderMat.normalScale.set(0.55, 0.55);
      this.buildLadderMat.needsUpdate = true;
      return;
    }

    if (shape === 'stair') {
      applyBoxUv(this.buildStairMeshes[0], 0.5, 1);
      applyBoxUv(this.buildStairMeshes[1], 0.5, 0.5);
    } else {
      applyBoxUv(this.buildCube);
    }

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
    // Realistic two-stage spring recoil impulse tailored per weapon class
    const prof = getGunRecoilProfile(this.activeMode);
    applyRecoilImpulse(
      this.recoilState,
      prof,
      recoilStrength,
      (Math.random() - 0.5) * 2,
      (Math.random() - 0.5) * 2,
    );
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

    // Dynamic pooled shell casing ejection (matches caliber, port location & direction with realistic spread)
    const eject = SHELL_PORT_BY_MODE[this.activeMode];
    if (eject) {
      const sh = this.shellPool[this.shellCursor];
      this.shellCursor = (this.shellCursor + 1) % this.shellPool.length;
      sh.mesh.geometry = this.shellGeos[eject.cal];
      sh.mesh.material = this.shellMats[eject.cal];
      // Transform weaponPivot ejection port into viewmodel root space
      this.weaponPivot.updateMatrix();
      this.shellScratchPos.set(eject.port[0], eject.port[1], eject.port[2]).applyMatrix4(this.weaponPivot.matrix);
      sh.mesh.position.copy(this.shellScratchPos);
      this.shellScratchQuat.setFromEuler(this.weaponPivot.rotation);
      this.shellScratchDir
        .set(
          eject.dir[0] + (Math.random() - 0.5) * 0.36,
          eject.dir[1] + (Math.random() - 0.5) * 0.30,
          eject.dir[2] + (Math.random() - 0.5) * 0.38,
        )
        .normalize()
        .applyQuaternion(this.shellScratchQuat);
      const spd = eject.speed * (0.82 + Math.random() * 0.36);
      sh.vx = this.shellScratchDir.x * spd;
      sh.vy = this.shellScratchDir.y * spd;
      sh.vz = this.shellScratchDir.z * spd;
      sh.rvx = (Math.random() > 0.5 ? 1 : -1) * (14 + Math.random() * 14);
      sh.rvy = (Math.random() - 0.5) * 18;
      sh.rvz = (Math.random() > 0.5 ? 1 : -1) * (12 + Math.random() * 16);
      sh.age = 0;
      sh.life = 0.72 + Math.random() * 0.22;
      sh.active = true;
      sh.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.PI * 0.5);
      sh.mesh.visible = true;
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
      consumableKey = 'none',
      breathHeld = false,
      isCrouching = false,
      strafeInput = 0,
      isBlocking = false,
      scopeSwayYawRad = 0,
      scopeSwayPitchRad = 0,
      throwableHold = 'none',
      throwChargeAlpha = 0,
      throwReleaseAlpha = 0,
      binocularsOpacity = 1,
    } = params;
    const isOneHandThrowable = throwableHold !== 'none' && this.activeMode === 'medkit';
    if (this.activeMode === 'medkit') {
      this.setConsumableKey(isOneHandThrowable ? throwableHold : consumableKey);
    }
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
      this.activeMode === 'pipe_pistol' ||
      this.activeMode === 'pipe_revolver' ||
      this.activeMode === 'pipe_rifle' ||
      this.activeMode === 'pipe_auto_carbine' ||
      this.activeMode === 'black_powder_musket' ||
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

    const isBinoculars = this.activeMode === 'binoculars';
    const targetBinoRaise = isBinoculars && ads && !isSwimming && !onLadder && !isSprinting && this.drawDelayTimer <= 0 ? 1 : 0;
    this.binoRaiseAlpha += (targetBinoRaise - this.binoRaiseAlpha) * (1 - Math.exp(-15 * dt));

    const targetAds = ads && isFirearm && !isSwimming && !onLadder && reloadAlpha <= 0 && this.drawDelayTimer <= 0 ? 1 : 0;
    // Ultra-responsive ADS snap (HL2/CS feel)
    this.adsAlpha += (targetAds - this.adsAlpha) * (1 - Math.exp(-20 * adsSpeedMult * dt));
    const canBlock =
      isBlocking &&
      !isFirearm &&
      !isBinoculars &&
      !isSwimming &&
      !onLadder &&
      reloadAlpha <= 0 &&
      this.swingAlpha <= 0.15 &&
      (this.activeMode === 'empty_hand' ||
        this.activeMode === 'crowbar' ||
        this.activeMode === 'axe' ||
        this.activeMode === 'hatchet' ||
        this.activeMode === 'fire_axe' ||
        this.activeMode === 'spiked_bat' ||
        this.activeMode === 'machete' ||
        this.activeMode === 'pickaxe' ||
        this.activeMode === 'shovel' ||
        this.activeMode === 'handsaw' ||
        this.activeMode === 'stone_knife' ||
        this.activeMode === 'stone_hatchet' ||
        this.activeMode === 'stone_pickaxe' ||
        this.activeMode === 'wooden_spear' ||
        this.activeMode === 'copper_pipe_club' ||
        this.activeMode === 'copper_blade');
    this.blockAlpha += ((canBlock ? 1 : 0) - this.blockAlpha) * (1 - Math.exp(-16 * dt));

    const barrelReach = isFirearm && this.activeMode !== 'hunting_bow' && this.activeMode !== 'slingshot' && this.activeMode !== 'slingshot_pro' && this.activeMode !== 'crossbow_tac' ? 0.78 : 0.0;
    const targetTuck =
      barrelReach > 0 && wallDistanceM < barrelReach
        ? Math.max(0, Math.min(1, (barrelReach - wallDistanceM) / 0.45))
        : 0;
    this.coverTuck += (targetTuck - this.coverTuck) * (1 - Math.exp(-16 * dt));

    // Frame-rate-independent two-stage spring recoil recovery
    stepRecoilSpring(this.recoilState, getGunRecoilProfile(this.activeMode), dt);
    this.breathHoldAlpha += ((breathHeld ? 1 : 0) - this.breathHoldAlpha) * (1 - Math.exp(-9.5 * dt));
    const targetStrafeRoll = Math.max(-1, Math.min(1, strafeInput)) * -0.055 * (1 - this.adsAlpha * 0.65);
    this.strafeRoll += (targetStrafeRoll - this.strafeRoll) * (1 - Math.exp(-11 * dt));
    if (this.actionCycleAlpha > 0) {
      const cycSpeed =
        this.activeMode === 'rifle_3006' || this.activeMode === 'm24_sniper' ? 1.55
          : this.activeMode === 'barrett_50' ? 1.28
            : this.activeMode === 'shotgun_12ga' || this.activeMode === 'trench_1897' || this.activeMode === 'ksg_12' ? 2.9
              : this.activeMode === 'lever_3030' ? 3.2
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
          if (this.pendingAttachments) {
            this.activeAttachments = { ...this.pendingAttachments };
            this.pendingAttachments = null;
          }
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

    // Two-stage smooth weapon sway: barrel leads slightly first, then stock/player aligns smoothly behind it!
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
    const swayClamp = 0.058 * (1 - this.adsAlpha * 0.62);
    const rawYaw = Number.isFinite(lookDeltaYaw) ? lookDeltaYaw : 0;
    const rawPitch = Number.isFinite(lookDeltaPitch) ? lookDeltaPitch : 0;
    const swayGainX = 0.92 * (1 - this.adsAlpha * 0.25);
    const swayGainY = 0.78 * (1 - this.adsAlpha * 0.25);
    const swayTargetX = Math.max(-swayClamp, Math.min(swayClamp, -rawYaw * swayGainX));
    const swayTargetY = Math.max(-swayClamp, Math.min(swayClamp, rawPitch * swayGainY));
    const barrelStiff = this.adsAlpha > 0.2 ? 168 : 210;
    const barrelDamp = this.adsAlpha > 0.2 ? 20.5 : 22;
    const stockStiff = this.adsAlpha > 0.2 ? 88 : 112;
    const stockDamp = this.adsAlpha > 0.2 ? 19.5 : 21.5;
    const swaySteps = safeDt > 0.016 ? 3 : safeDt > 0 ? 1 : 0;
    const sDt = swaySteps > 0 ? safeDt / swaySteps : 0;
    for (let si = 0; si < swaySteps; si++) {
      // Stage 1: barrel/muzzle swings slightly first
      const bfX = (swayTargetX - this.swayBarrelX) * barrelStiff - this.swayBarrelVelX * barrelDamp;
      const bfY = (swayTargetY - this.swayBarrelY) * barrelStiff - this.swayBarrelVelY * barrelDamp;
      this.swayBarrelVelX += bfX * sDt;
      this.swayBarrelVelY += bfY * sDt;
      this.swayBarrelX += this.swayBarrelVelX * sDt;
      this.swayBarrelY += this.swayBarrelVelY * sDt;

      // Stage 2: stock/body follows and aligns smoothly behind barrel
      const fX = (this.swayBarrelX - this.swayX) * stockStiff - this.swayVelX * stockDamp;
      const fY = (this.swayBarrelY - this.swayY) * stockStiff - this.swayVelY * stockDamp;
      this.swayVelX += fX * sDt;
      this.swayVelY += fY * sDt;
      this.swayX += this.swayVelX * sDt;
      this.swayY += this.swayVelY * sDt;
    }
    this.swayBarrelX = Math.max(-0.085, Math.min(0.085, Number.isFinite(this.swayBarrelX) ? this.swayBarrelX : 0));
    this.swayBarrelY = Math.max(-0.085, Math.min(0.085, Number.isFinite(this.swayBarrelY) ? this.swayBarrelY : 0));
    this.swayX = Math.max(-0.08, Math.min(0.08, Number.isFinite(this.swayX) ? this.swayX : 0));
    this.swayY = Math.max(-0.08, Math.min(0.08, Number.isFinite(this.swayY) ? this.swayY : 0));
    if (Math.abs(this.swayBarrelX) < 0.0001 && Math.abs(this.swayBarrelVelX) < 0.001 && swayTargetX === 0) {
      this.swayBarrelX = 0;
      this.swayBarrelVelX = 0;
    }
    if (Math.abs(this.swayBarrelY) < 0.0001 && Math.abs(this.swayBarrelVelY) < 0.001 && swayTargetY === 0) {
      this.swayBarrelY = 0;
      this.swayBarrelVelY = 0;
    }
    if (Math.abs(this.swayX) < 0.0001 && Math.abs(this.swayVelX) < 0.001 && swayTargetX === 0 && Math.abs(this.swayBarrelX) < 0.0001) {
      this.swayX = 0;
      this.swayVelX = 0;
    }
    if (Math.abs(this.swayY) < 0.0001 && Math.abs(this.swayVelY) < 0.001 && swayTargetY === 0 && Math.abs(this.swayBarrelY) < 0.0001) {
      this.swayY = 0;
      this.swayVelY = 0;
    }

    // Subtle damped spring landing dip (clamped dt)
    if (safeDt > 0) {
      const dipTarget = (Number.isFinite(landingDip) ? landingDip : 0) * 0.035;
      const dipForce = (dipTarget - this.smoothLandDip) * 145 - this.smoothLandVel * 20;
      this.smoothLandVel += dipForce * safeDt;
      this.smoothLandDip += this.smoothLandVel * safeDt;
      this.smoothLandDip = Math.max(-0.08, Math.min(0.08, Number.isFinite(this.smoothLandDip) ? this.smoothLandDip : 0));
    }

    if (this.swingAlpha > 0) this.swingAlpha = Math.max(0, this.swingAlpha - dt * (this.swingHeavy ? 2.15 : 2.85));
    if (sawingActive) this.sawPhase += dt * 15.5;
    else this.sawPhase *= Math.exp(-10 * dt);
    if (miningActive) this.minePhase += dt * 11.5;
    else this.minePhase *= Math.exp(-10 * dt);

    this.muzzleFlash.update(dt);
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    }

    // Step pooled viewmodel shell casings (gravity + spin + hide on expire)
    for (let i = 0; i < this.shellPool.length; i++) {
      const sh = this.shellPool[i];
      if (!sh.active) continue;
      sh.age += safeDt;
      if (sh.age >= sh.life || sh.mesh.position.y < -1.1) {
        sh.active = false;
        sh.mesh.visible = false;
        continue;
      }
      sh.vy -= 9.2 * safeDt;
      sh.mesh.position.x += sh.vx * safeDt;
      sh.mesh.position.y += sh.vy * safeDt;
      sh.mesh.position.z += sh.vz * safeDt;
      sh.mesh.rotation.x += sh.rvx * safeDt;
      sh.mesh.rotation.y += sh.rvy * safeDt;
      sh.mesh.rotation.z += sh.rvz * safeDt;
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

    const bobX = (lissX + bobOffsetX * 0.14) * adsDamp * (1 - this.sprintAlpha * 0.35);
    const bobY = (lissY + bobOffsetY * 0.16) * adsDamp * (1 - this.sprintAlpha * 0.35) - this.smoothLandDip;
    const stanceDamp = isCrouching ? 0.66 : 1.0;
    const breathHoldDamp = 1 - this.breathHoldAlpha * 0.72;
    const hrMult = (1 + Math.max(0, (heartRateBpm - 70) / 96)) * Math.max(0.75, armTremor) * stanceDamp * breathHoldDamp;
    const heartbeat = Math.pow(Math.max(0, Math.sin(timeSec * Math.PI * (heartRateBpm / 60))), 6) * 0.00095;
    const breathY =
      (Math.sin(timeSec * 1.32) * 0.0024 + Math.sin(timeSec * 2.81) * 0.00075 + heartbeat) *
      hrMult * (1 - this.adsAlpha * 0.48) * (1 - this.sprintAlpha * 0.68);
    const breathX =
      (Math.cos(timeSec * 0.78) * 0.0019 + Math.sin(timeSec * 1.87) * 0.00065) *
      hrMult * (1 - this.adsAlpha * 0.48) * (1 - this.sprintAlpha * 0.68);

    const hipX = 0.21;
    const hipY = this.activeMode === 'hunting_bow' ? -0.155 : -0.19;
    const hipZ = this.activeMode === 'hunting_bow' ? -0.30 : -0.36;
    const adsX = 0.0;
    const has3dOpticCenter = (this.activeOpticIsPip || this.activeOpticIsCollimated) && this.activeOpticLensOffsetY !== null;
    const adsY = has3dOpticCenter
      ? -(this.activeOpticLensOffsetY as number)
      : pose.adsY;
    const adsZ = this.activeOpticIsPip && this.activeOpticLensOffsetZ !== null
      ? Math.max(-0.30, Math.min(-0.08, -0.092 - this.activeOpticLensOffsetZ))
      : this.activeOpticIsCollimated && this.activeOpticLensOffsetZ !== null
        ? Math.max(-0.28, Math.min(-0.115, -0.155 - this.activeOpticLensOffsetZ))
        : this.activeMode === 'hunting_bow' ? -0.34 : -0.24;

    const opticSwayTighten = this.activeOpticIsPip
      ? 1 - this.adsAlpha * 0.42
      : this.activeOpticIsCollimated
        ? 1 - this.adsAlpha * 0.32
        : 1;
    let px = hipX + (adsX - hipX) * this.adsAlpha + (bobX + breathX + this.swayX) * opticSwayTighten;
    let py = hipY + (adsY - hipY) * this.adsAlpha + (bobY + breathY + this.swayY) * opticSwayTighten - hideHands * 0.36;
    const adsRecoilZScale = (this.activeOpticIsPip || this.activeOpticIsCollimated) ? 1 - this.adsAlpha * 0.48 : 1;
    let pz = hipZ + (adsZ - hipZ) * this.adsAlpha + this.recoilState.z * adsRecoilZScale;

    // Sprint low-ready carry pose with heavier, weightier stride heave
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
    const spX = isFirearm ? (isOneHandedGun ? -0.055 : -0.108) : -0.028;
    const spY = isFirearm ? (isOneHandedGun ? -0.115 : -0.178) : -0.042;
    const spZ = isFirearm ? (isOneHandedGun ? 0.048 : 0.072) : 0.018;
    const spSwayX = this.sprintAlpha * Math.sin(p) * (isOneHandedGun ? 0.022 : 0.028);
    const spSwayY = this.sprintAlpha * (Math.pow(Math.abs(Math.sin(p)), 1.4) * -0.026 + 0.008);
    const spSwayZ = this.sprintAlpha * Math.cos(p * 2) * 0.014;
    px += this.sprintAlpha * spX + spSwayX;
    py += this.sprintAlpha * spY + spSwayY;
    pz += this.sprintAlpha * spZ + spSwayZ;

    // Multi-stage tactical reload choreography (bespoke revolver swing-out LEFT -> lift & dump brass -> speedloader -> snap shut!)
    const r = Math.max(0, Math.min(1, reloadAlpha));
    const isRevolverMode =
      this.activeMode === 'revolver_357' ||
      this.activeMode === 'revolver_44mag' ||
      this.activeMode === 'revolver_45_wheelgun' ||
      this.activeMode === 'revolver_22_kit' ||
      this.activeMode === 'pipe_revolver';
    let reloadDropY = 0;
    let reloadSideX = 0;
    let reloadPullZ = 0;
    let reloadPitch = 0;
    let reloadRoll = 0;
    let reloadYaw = 0;
    const revCrane = this.revolverCranes[this.activeMode];
    const revLoader = this.revolverLoaders[this.activeMode];
    const revCylObj = this.revolverCyls[this.activeMode];
    // Reset all inactive revolver cranes & loaders so switching guns mid-reload never leaves one stuck open
    for (let ki = 0; ki < this.revolverCraneKeys.length; ki++) {
      const key = this.revolverCraneKeys[ki];
      if (key !== this.activeMode || r <= 0.01) {
        const cr = this.revolverCranes[key];
        if (cr) cr.rotation.z = 0;
        const ld = this.revolverLoaders[key];
        if (ld) {
          ld.visible = false;
          ld.rotation.z = 0;
        }
      }
    }
    if (r <= 0.01) {
      this.revolverDumpedThisReload = false;
    } else if (isRevolverMode && revCrane) {
      // Positive +Z rotation on left-mounted crane swings the cylinder cleanly OUT to the LEFT (-X),
      // while negative -Z weapon roll tilts the LEFT side UP toward the camera for clear sightline!
      const openAngle = 1.38;
      if (r < 0.18) {
        // Stage 1: Release latch & flick cylinder crane cleanly OUT to the left
        const u = r / 0.18;
        const e = Math.sin(u * Math.PI * 0.5);
        revCrane.rotation.z = e * openAngle;
        reloadRoll = -e * 0.52;
        reloadSideX = e * 0.045;
        reloadDropY = -e * 0.014;
        reloadYaw = -e * 0.12;
        if (revLoader) revLoader.visible = false;
        if (revCylObj) revCylObj.rotation.z = e * 0.4;
      } else if (r < 0.44) {
        // Stage 2: Tilt muzzle UP & shake gently so spent brass slides straight out the rear
        const t = (r - 0.18) / 0.26;
        const lift = Math.sin(t * Math.PI);
        revCrane.rotation.z = openAngle;
        reloadPitch = lift * 0.84; // muzzle pointed skyward so gravity drops casings out the rear!
        reloadDropY = -0.014 + lift * 0.022;
        reloadRoll = -0.52 - lift * 0.16;
        reloadSideX = 0.045;
        reloadYaw = -0.12;
        if (revLoader) revLoader.visible = false;
        if (!this.revolverDumpedThisReload && t > 0.22) {
          this.revolverDumpedThisReload = true;
          this.weaponPivot.updateMatrix();
          const dropCount = this.activeMode === 'revolver_22_kit' ? 8 : 6;
          for (let ci = 0; ci < dropCount; ci++) {
            const sh = this.shellPool[this.shellCursor];
            this.shellCursor = (this.shellCursor + 1) % this.shellPool.length;
            const cal: ShellEjectSpec['cal'] = this.activeMode === 'revolver_22_kit' ? '22lr' : 'pistol';
            sh.mesh.geometry = this.shellGeos[cal];
            sh.mesh.material = this.shellMats[cal];
            const ang = (ci / dropCount) * Math.PI * 2;
            // Spawn directly behind the swung-out LEFT cylinder chambers
            this.shellScratchPos
              .set(-0.048 + Math.cos(ang) * 0.016, 0.016 + Math.sin(ang) * 0.016, -0.068)
              .applyMatrix4(this.weaponPivot.matrix);
            sh.mesh.position.copy(this.shellScratchPos);
            sh.vx = -0.22 + (Math.random() - 0.5) * 0.28;
            sh.vy = -0.78 - Math.random() * 0.48;
            sh.vz = 0.42 + (Math.random() - 0.5) * 0.28;
            sh.rvx = (Math.random() - 0.5) * 18;
            sh.rvy = (Math.random() - 0.5) * 14;
            sh.rvz = (Math.random() - 0.5) * 18;
            sh.age = 0;
            sh.life = 0.65 + Math.random() * 0.22;
            sh.active = true;
            sh.mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
            sh.mesh.visible = true;
          }
        }
      } else if (r < 0.78) {
        // Stage 3: Lower muzzle & push speedloader straight into open left cylinder, twist to lock & drop clear
        const t = (r - 0.44) / 0.34;
        const pushIn = t < 0.48 ? Math.sin((t / 0.48) * Math.PI * 0.5) : t < 0.72 ? 1.0 : Math.max(0, 1 - (t - 0.72) / 0.28);
        const twist = t >= 0.45 && t < 0.78 ? (t - 0.45) / 0.33 : t >= 0.78 ? 1 : 0;
        revCrane.rotation.z = openAngle;
        reloadPitch = -0.32 * (1 - t * 0.35);
        reloadRoll = -0.46;
        reloadDropY = 0.018;
        reloadSideX = 0.048;
        reloadYaw = -0.14;
        if (revCylObj) {
          revCylObj.rotation.z = 0.4 + twist * 1.15;
        }
        if (revLoader) {
          revLoader.visible = t < 0.94;
          const dropClear = t > 0.72 ? (t - 0.72) / 0.28 : 0;
          revLoader.position.z = 0.132 - pushIn * 0.092 + dropClear * 0.035;
          revLoader.rotation.z = twist * 1.1;
        }
      } else {
        // Stage 4: Crisp right-wrist flick snapping crane sharply shut with cylinder indexing spin
        const t = (r - 0.78) / 0.22;
        const easeClose = Math.pow(Math.max(0, 1 - t), 2.1);
        const snapOvershoot = Math.sin(t * Math.PI) * 0.18;
        revCrane.rotation.z = openAngle * easeClose;
        reloadRoll = -0.46 * easeClose + snapOvershoot;
        reloadPitch = -0.2 * easeClose;
        reloadDropY = 0.018 * easeClose;
        reloadSideX = 0.048 * easeClose;
        reloadYaw = -0.14 * easeClose;
        if (revCylObj) {
          revCylObj.rotation.z = 1.55 * easeClose;
        }
        if (revLoader) {
          revLoader.visible = false;
          revLoader.rotation.z = 0;
        }
      }
    } else if (isRevolverMode) {
      // Pipe revolver (fixed frame without separate crane mesh): smooth tilt-up dump & seat gesture
      if (r < 0.35) {
        const e = Math.sin((r / 0.35) * Math.PI * 0.5);
        reloadRoll = -e * 0.48;
        reloadPitch = e * 0.58;
        reloadSideX = e * 0.042;
      } else if (r < 0.76) {
        const t = (r - 0.35) / 0.41;
        reloadRoll = -0.48;
        reloadPitch = 0.58 - t * 0.85;
        reloadSideX = 0.042;
        reloadDropY = Math.sin(t * Math.PI) * 0.024;
      } else {
        const inv = Math.max(0, 1 - (r - 0.76) / 0.24);
        reloadRoll = -0.48 * inv + Math.sin((1 - inv) * Math.PI) * 0.15;
        reloadPitch = -0.27 * inv;
        reloadSideX = 0.042 * inv;
      }
    } else if (r > 0.001) {
      if (r < 0.28) {
        // Stage 1: Cant weapon inward & drop mag
        const t = r / 0.28;
        const e = t * t * (3 - 2 * t);
        reloadDropY = e * 0.068;
        reloadSideX = e * 0.058;
        reloadPullZ = e * 0.028;
        reloadPitch = -e * 0.28;
        reloadRoll = e * 0.48;
        reloadYaw = e * 0.22;
      } else if (r < 0.62) {
        // Stage 2: Hold canted & slap new mag home with sharp upward impulse at t~0.75
        const t = (r - 0.28) / 0.34;
        const slap = t > 0.68 ? Math.sin(((t - 0.68) / 0.32) * Math.PI) : 0;
        reloadDropY = 0.068 - slap * 0.036;
        reloadSideX = 0.058 - slap * 0.012;
        reloadPullZ = 0.028 - slap * 0.022;
        reloadPitch = -0.28 + slap * 0.24;
        reloadRoll = 0.48 - slap * 0.14;
        reloadYaw = 0.22;
      } else if (r < 0.84) {
        // Stage 3: Tactical rack / bolt slap
        const t = (r - 0.62) / 0.22;
        const rack = Math.sin(t * Math.PI);
        reloadDropY = 0.068 * (1 - t * 0.72);
        reloadSideX = 0.058 * (1 - t * 0.75);
        reloadPullZ = rack * 0.052;
        reloadPitch = -0.28 * (1 - t * 0.6) + rack * 0.12;
        reloadRoll = 0.48 * (1 - t * 0.65) - rack * 0.22;
        reloadYaw = 0.22 * (1 - t * 0.75);
      } else {
        // Stage 4: Snap smoothly back onto sightline
        const t = (r - 0.84) / 0.16;
        const inv = (1 - t) * (1 - t);
        reloadDropY = 0.019 * inv;
        reloadSideX = 0.015 * inv;
        reloadPitch = -0.11 * inv;
        reloadRoll = 0.16 * inv;
        reloadYaw = 0.055 * inv;
      }
    }
    const reloadArc = Math.sin(r * Math.PI);
    py -= reloadDropY;
    px -= reloadSideX;
    pz += reloadPullZ;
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
    const spRotX = isFirearm ? (isOneHandedGun ? -0.44 : -0.52) : -0.12;
    const spRotY = isFirearm ? (isOneHandedGun ? 0.36 : 0.62) : 0.12;
    const spRotZ = isFirearm ? (isOneHandedGun ? 0.18 : 0.22) : 0.04;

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

    // Lock angular gun recoil on ironsights so front & rear sights NEVER shift apart;
    // the camera/screen lifts with the recoil pattern instead!
    const isIronAds = isFirearm && !this.activeOpticIsPip && !this.activeOpticIsCollimated;
    const recoilRotLock = isIronAds
      ? Math.max(0, 1 - this.adsAlpha * 0.98)
      : isFirearm
        ? Math.max(0.28, 1 - this.adsAlpha * 0.62)
        : 1;
    const swayLeadX = this.swayBarrelX - this.swayX;
    const swayLeadY = this.swayBarrelY - this.swayY;
    // Real cheek-weld damping: camera carries breathing sway, optic housing lags smoothly without whipping!
    const adsSwayRotLock = isIronAds
      ? Math.max(0.14, 1 - this.adsAlpha * 0.86)
      : this.activeOpticIsPip
        ? Math.max(0.20, 1 - this.adsAlpha * 0.80)
        : this.activeOpticIsCollimated
          ? Math.max(0.32, 1 - this.adsAlpha * 0.68)
          : 1;
    const spRollOsc = this.sprintAlpha * Math.sin(p - 0.3) * 0.042;

    const rotX = isBike
      ? -0.07 + Math.abs(bobOffsetY) * 0.15
      : isKayak
        ? -0.05 + strokeCos * 0.14
        : this.recoilState.pitch * recoilRotLock +
          (this.swayY * 1.05 + swayLeadY * 2.15) * adsSwayRotLock +
          this.coverTuck * 0.58 +
          swingRotX -
          mineStroke -
          hideHands * 0.55 +
          this.sprintAlpha * spRotX +
          chargeAlpha * 0.52 +
          reloadPitch;
    const rotY = isBike
      ? -bikeHeadYawOffset - bikeSteerAngle * 0.28
      : isKayak
        ? -bikeHeadYawOffset - kayakSteerAngle * 0.22 + strokeSin * 0.38
        : this.recoilState.yaw * recoilRotLock -
          this.coverTuck * 0.42 -
          (this.swayX * 1.28 + swayLeadX * 2.65) * adsSwayRotLock +
          swingRotY +
          this.sprintAlpha * spRotY +
          reloadYaw;
    const rotZ = isBike
      ? -leanAmount * 0.16 + bobRoll * 1.45
      : isKayak
        ? -leanAmount * 0.12 + strokeSin * 0.52
        : -leanAmount * 0.12 * adsDamp +
          this.strafeRoll * adsDamp +
          this.recoilState.roll * recoilRotLock -
          (this.swayX * 0.95 + swayLeadX * 1.55) * adsSwayRotLock +
          (bobRoll * 0.55 + lissRoll) * adsDamp * sprintBobDamp +
          spRollOsc +
          this.coverTuck * 0.18 +
          swingRotZ +
          this.sprintAlpha * spRotZ +
          reloadRoll;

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

    // Bespoke first-person hold & consume animations for all food, drink, and medical items
    let eatX = 0, eatY = 0, eatZ = 0, eatRx = 0, eatRy = 0, eatRz = 0;
    const activeAnimKind = consumableKey !== 'none'
      ? getConsumableAnimKind(consumableKey)
      : foodPropKind === 'bottle'
        ? 'drink'
        : foodPropKind === 'can'
          ? 'spoon'
          : foodPropKind === 'food'
            ? 'bite'
            : 'none';

    if (eatProgress > 0.001 && activeAnimKind !== 'none') {
      const p = Math.min(1, eatProgress);
      const raise = Math.min(1, p * 4.5);
      if (activeAnimKind === 'drink') {
        const sip = Math.sin(timeSec * 10.5) * 0.016 * raise;
        eatX = -0.195 * raise;
        eatY = 0.152 * raise + sip;
        eatZ = 0.125 * raise;
        eatRx = 0.88 * raise + sip * 4.5;
        eatRz = 0.14 * raise;
      } else if (activeAnimKind === 'spoon') {
        const scoop = Math.sin(timeSec * 8.5);
        eatX = -0.192 * raise + scoop * 0.014 * raise;
        eatY = 0.144 * raise + Math.max(0, scoop) * 0.032 * raise;
        eatZ = 0.115 * raise;
        eatRx = 0.36 * raise + Math.max(0, scoop) * 0.28 * raise;
        eatRz = 0.16 * raise;
      } else if (activeAnimKind === 'wrap') {
        const arc = Math.sin(p * Math.PI * 3.0);
        eatX = -0.155 * raise + arc * 0.055 * raise;
        eatY = 0.088 * raise + Math.abs(arc) * 0.028 * raise;
        eatZ = 0.065 * raise;
        eatRx = 0.24 * raise + arc * 0.16;
        eatRy = arc * 0.44 * raise;
        eatRz = 0.36 * raise + arc * 0.24 * raise;
      } else if (activeAnimKind === 'pill') {
        const shake = Math.sin(timeSec * 19.0) * 0.014 * (p < 0.62 ? 1 : 0);
        const swallow = p > 0.58 ? Math.sin(((p - 0.58) / 0.42) * Math.PI) : 0;
        eatX = -0.195 * raise + shake;
        eatY = 0.148 * raise + swallow * 0.048;
        eatZ = 0.132 * raise;
        eatRx = 0.46 * raise + swallow * 0.48;
        eatRz = -0.18 * raise + shake * 2.5;
      } else if (activeAnimKind === 'inject') {
        const thrust = p < 0.35 ? (p / 0.35) : p < 0.62 ? 1.0 - Math.sin(((p - 0.35) / 0.27) * Math.PI) * 0.95 : 1 - (p - 0.62) / 0.38;
        eatX = -0.14 * raise;
        eatY = 0.075 * raise - (1 - thrust) * 0.12 * raise;
        eatZ = 0.04 * raise;
        eatRx = -0.68 * raise - (1 - thrust) * 0.45;
        eatRz = 0.28 * raise;
      } else if (activeAnimKind === 'puff') {
        const inhale = Math.sin(p * Math.PI);
        eatX = -0.205 * raise;
        eatY = 0.164 * raise + inhale * 0.018;
        eatZ = 0.155 * raise;
        eatRx = -0.16 * raise;
        eatRy = 0.32 * raise;
        eatRz = -0.34 * raise;
        if (this.consumableBank.jointEmber) {
          this.consumableBank.jointEmber.scale.setScalar(1.0 + inhale * 0.65);
        }
      } else if (activeAnimKind === 'pour') {
        const dab = Math.sin(timeSec * 11.0) * 0.02 * raise;
        eatX = -0.165 * raise;
        eatY = 0.125 * raise + dab;
        eatZ = 0.08 * raise;
        eatRx = -0.45 * raise + dab * 2.5;
        eatRz = 0.44 * raise;
      } else if (activeAnimKind === 'throw') {
        // Distinct 3-phase explosive throw: arm/pull-pin -> wind back overhead -> snappy forward release
        if (p < 0.34) {
          const w = p / 0.34;
          eatX = -0.09 * w;
          eatY = 0.08 * w;
          eatZ = 0.05 * w;
          eatRx = 0.32 * w;
          eatRy = -0.22 * w;
          eatRz = 0.18 * w;
        } else if (p < 0.72) {
          const b = (p - 0.34) / 0.38;
          eatX = -0.09 + 0.16 * b;
          eatY = 0.08 + 0.18 * b;
          eatZ = 0.05 - 0.19 * b;
          eatRx = 0.32 + 0.85 * b;
          eatRy = -0.22 - 0.32 * b;
          eatRz = 0.18 - 0.45 * b;
        } else {
          const f = (p - 0.72) / 0.28;
          const snap = Math.sin(f * Math.PI * 0.5);
          eatX = 0.07 - 0.18 * snap;
          eatY = 0.26 - 0.34 * snap;
          eatZ = -0.14 + 0.28 * snap;
          eatRx = 1.17 - 1.92 * snap;
          eatRy = -0.54 + 0.72 * snap;
          eatRz = -0.27 + 0.42 * snap;
        }
      } else {
        // Bite / chew right up close to mouth!
        const chew = Math.sin(timeSec * 13.5) * 0.022 * raise;
        eatX = -0.205 * raise;
        eatY = 0.162 * raise + chew;
        eatZ = 0.142 * raise;
        eatRx = 0.38 * raise + chew * 3.4;
        eatRz = 0.18 * raise;
      }
    } else if (isOneHandThrowable) {
      // One-handed throwable stance: right hand carries dynamite/grenade upright on the right,
      // coils overhead as charge builds, and whips sharply forward & down on release!
      if (throwReleaseAlpha > 0.001) {
        const snap = 1 - throwReleaseAlpha; // 0 at release -> 1 follow-through
        const ease = Math.sin(snap * Math.PI * 0.5);
        eatX = 0.14 - 0.24 * ease;
        eatY = 0.14 - 0.36 * ease;
        eatZ = 0.06 - 0.22 * ease;
        eatRx = 0.72 - 1.68 * ease;
        eatRy = -0.28 + 0.44 * ease;
        eatRz = -0.24 + 0.42 * ease;
      } else if (throwChargeAlpha > 0.001) {
        const c = Math.min(1, throwChargeAlpha);
        const coil = Math.sin(c * Math.PI * 0.5);
        const tremor = Math.sin(timeSec * 18.0) * 0.004 * c;
        eatX = 0.08 + 0.07 * coil + tremor;
        eatY = 0.01 + 0.15 * coil;
        eatZ = 0.02 + 0.08 * coil;
        eatRx = 0.10 + 0.68 * coil;
        eatRy = -0.10 - 0.22 * coil;
        eatRz = -0.06 - 0.22 * coil;
      } else {
        // Confident one-handed ready pose tucked comfortably to the right
        eatX = 0.085;
        eatY = 0.015 + Math.sin(timeSec * 2.1) * 0.006;
        eatZ = 0.02;
        eatRx = 0.10;
        eatRy = -0.08;
        eatRz = -0.04 + Math.sin(timeSec * 1.2) * 0.025;
      }
    } else if (activeAnimKind !== 'none' && this.activeMode === 'medkit') {
      // Gentle living idle hold sway for consumables
      eatY = 0.012 + Math.sin(timeSec * 1.9) * 0.005;
      eatRz = Math.sin(timeSec * 1.1) * 0.03;
      if (this.consumableBank.jointEmber) {
        this.consumableBank.jointEmber.scale.setScalar(0.9 + Math.sin(timeSec * 7.5) * 0.15);
      }
    }

    // Melee parry guard / Boxing fist guard offset
    const ba = this.blockAlpha;
    let blkX = 0;
    let blkY = 0;
    let blkZ = 0;
    let blkRx = 0;
    let blkRy = 0;
    let blkRz = 0;
    if (ba > 0.005) {
      const guardBreathe = Math.sin(timeSec * 3.1) * 0.005 * ba;
      if (this.activeMode === 'empty_hand') {
        blkY = 0.055 * ba + guardBreathe;
        blkZ = -0.025 * ba;
        blkRx = 0.12 * ba;
      } else {
        // Diagonal two-hand melee weapon guard across chest/eye line
        blkX = -0.145 * ba;
        blkY = 0.088 * ba + guardBreathe;
        blkZ = 0.04 * ba;
        blkRx = 0.24 * ba;
        blkRy = 0.42 * ba;
        blkRz = 0.94 * ba;
      }
    }

    let binoX = 0;
    let binoY = 0;
    let binoZ = 0;
    let binoRx = 0;
    let binoRy = 0;
    let binoRz = 0;
    if (isBinoculars && this.binoRaiseAlpha > 0.002) {
      const ba = this.binoRaiseAlpha;
      const eased = ba * ba * (3 - 2 * ba);
      binoX = -hipX * eased;
      binoY = -hipY * eased;
      binoZ = (-0.115 - hipZ) * eased;
      binoRx = 0.015 * eased;
      binoRy = 0.04 * eased;
      binoRz = -0.02 * eased;
    }

    this.weaponPivot.position.set(
      px + switchDip * 0.032 + shoveX + eatX + blkX + binoX,
      py - switchDip * 0.165 + shoveY + eatY + blkY + binoY,
      pz + switchDip * 0.055 + shoveZ + eatZ + blkZ + binoZ,
    );
    this.weaponPivot.rotation.set(
      rotX - switchDip * 0.44 + shoveRx + eatRx + blkRx + binoRx,
      rotY - switchDip * 0.08 + shoveRy + eatRy + blkRy + binoRy,
      rotZ + switchDip * 0.16 + shoveRz + eatRz + blkRz + binoRz,
    );
    const clampedBinoOp = Math.max(0, Math.min(1, isBinoculars ? binocularsOpacity : 1));
    if (Math.abs(clampedBinoOp - this.lastBinoOpacity) > 0.008) {
      this.lastBinoOpacity = clampedBinoOp;
      const needTrans = clampedBinoOp < 0.992;
      for (let i = 0; i < this.binoFadeMaterials.length; i++) {
        const bm = this.binoFadeMaterials[i];
        bm.transparent = needTrans;
        bm.opacity = this.binoBaseOpacities[i] * clampedBinoOp;
        bm.depthWrite = !needTrans;
      }
      // Fade right hand/sleeve subtly along with binoculars when PiP is disabled
      const hideHandForFade = isBinoculars && clampedBinoOp < 0.992;
      this.sleeveMat.transparent = hideHandForFade;
      this.sleeveMat.opacity = clampedBinoOp;
      this.cuffMat.transparent = hideHandForFade;
      this.cuffMat.opacity = clampedBinoOp;
      this.gloveMat.transparent = hideHandForFade;
      this.gloveMat.opacity = clampedBinoOp;
      this.skinMat.transparent = hideHandForFade;
      this.skinMat.opacity = clampedBinoOp;
    }
    this.weaponPivot.visible =
      hideHands < 0.16 &&
      Math.max(this.swimAlpha, this.ladderAlpha) < 0.12 &&
      !scopedHideViewmodel &&
      (!isBinoculars || clampedBinoOp > 0.025);
    this.attachmentMountGroup.visible = isFirearm;
    if (this.activeCollimatedMat) {
      this.activeCollimatedMat.uniforms.uAds.value = this.adsAlpha;
      this.activeCollimatedMat.uniforms.uAspect.value = this.viewportAspect;
      // Unified shoulder-weld mode: main camera carries true breathing sway, so the collimated
      // reticle locks onto NDC (0,0) while the sight shroud naturally lags/breathes around it!
      const resParallax = 1 - this.adsAlpha;
      const ndcAimX = scopeSwayYawRad * -1.45 * resParallax;
      const ndcAimY = scopeSwayPitchRad * 1.45 * resParallax;
      this.activeCollimatedMat.uniforms.uParallax.value.set(ndcAimX, ndcAimY);
    }
    if (scopedHideViewmodel) {
      this.muzzleFlash.sprite.visible = false;
    }

    // Per-weapon mechanical action animations (4-stage bolt cocking, pump slide, lever throw, revolver spin, pistol slide!)
    const cyc = Math.sin(this.actionCycleAlpha * Math.PI);
    // 4-stage bolt progression (u = 0 at shot -> 1 locked): lift -> pull back -> push forward -> lock down
    const boltU = 1 - this.actionCycleAlpha;
    let boltLift = 0;
    let boltPull = 0;
    if (this.actionCycleAlpha > 0.001) {
      if (boltU < 0.2) {
        boltLift = boltU / 0.2;
      } else if (boltU < 0.5) {
        boltLift = 1;
        boltPull = (boltU - 0.2) / 0.3;
      } else if (boltU < 0.8) {
        boltLift = 1;
        boltPull = 1 - (boltU - 0.5) / 0.3;
      } else {
        boltLift = Math.max(0, 1 - (boltU - 0.8) / 0.2);
      }
    }
    if (this.boltHandle && this.activeMode === 'rifle_3006') {
      this.boltHandle.rotation.z = boltLift * 1.05;
      this.boltHandle.position.z = 0.01 + boltPull * 0.088;
      // Subtle rifle roll cant while manually working the bolt handle
      this.weaponPivot.rotation.z -= boltLift * 0.085;
      this.weaponPivot.rotation.x += boltPull * 0.032;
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
    const exBolt = this.extraBolts[this.activeMode];
    if (exBolt) {
      const rest = this.actionRestZ.get(exBolt) ?? exBolt.position.z;
      const isBoltRifle = this.activeMode === 'm24_sniper' || this.activeMode === 'barrett_50' || this.activeMode === 'pipe_rifle';
      const travel = isBoltRifle ? 0.09 : 0.046;
      exBolt.position.z = rest + (isBoltRifle ? boltPull : cyc) * travel;
      if (isBoltRifle) {
        exBolt.rotation.z = boltLift * 0.98;
        this.weaponPivot.rotation.z -= boltLift * 0.082;
        this.weaponPivot.rotation.x += boltPull * 0.034;
      }
    }
    const exSlide = this.extraSlides[this.activeMode];
    if (exSlide) {
      const rest = this.actionRestZ.get(exSlide) ?? exSlide.position.z;
      exSlide.position.z = rest + cyc * 0.048;
    }
    const exPump = this.extraPumps[this.activeMode];
    if (exPump) {
      const rest = this.actionRestZ.get(exPump) ?? exPump.position.z;
      exPump.position.z = rest + cyc * 0.085;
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
    const isFistGuard = this.activeMode === 'empty_hand' && this.blockAlpha > 0.005;
    const fg = isFistGuard ? this.blockAlpha : 0;
    const fgWave = fg * Math.sin(timeSec * 3.1) * 0.008;
    const throwArmShiftX = isOneHandThrowable ? (throwReleaseAlpha > 0.01 ? -0.04 * (1 - throwReleaseAlpha) : 0.065 + throwChargeAlpha * 0.04) : 0;
    const throwArmShiftY = isOneHandThrowable ? (throwReleaseAlpha > 0.01 ? 0.06 * throwReleaseAlpha - 0.10 * (1 - throwReleaseAlpha) : 0.01 + throwChargeAlpha * 0.075) : 0;
    const throwArmShiftZ = isOneHandThrowable ? (throwReleaseAlpha > 0.01 ? -0.14 * (1 - throwReleaseAlpha) : throwChargeAlpha * 0.06) : 0;
    const throwArmRotX = isOneHandThrowable ? (throwReleaseAlpha > 0.01 ? 0.55 - 1.15 * (1 - throwReleaseAlpha) : throwChargeAlpha * 0.42) : 0;
    this.rightGripArm.position.set(
      pose.rightPos[0] - fg * 0.095 + throwArmShiftX,
      pose.rightPos[1] + bowDrawLiftY + fg * 0.165 + fgWave + throwArmShiftY + (isBike ? Math.abs(bobOffsetY) * 0.06 : isKayak ? strokeCos * 0.025 : (this.activeMode === 'slingshot' || this.activeMode === 'slingshot_pro') ? -bowDrawAlpha * 0.012 : 0),
      pose.rightPos[2] + drawArmPull + kayakArmShiftR + fg * -0.055 + throwArmShiftZ,
    );
    this.rightGripArm.rotation.set(
      pose.rightRot[0] + fg * 0.42 + throwArmRotX + (isKayak ? strokeCos * 0.08 : 0),
      pose.rightRot[1] + fg * 0.28,
      pose.rightRot[2] + fg * 0.22 - (isOneHandThrowable ? throwChargeAlpha * 0.18 : 0),
    );

    const leftReloadDrop = reloadAlpha > 0.12 && reloadAlpha < 0.85 ? Math.sin(((reloadAlpha - 0.12) / 0.73) * Math.PI) * 0.14 : 0;
    const hideLeftForLight =
      !isBike && !isKayak && !isFistGuard && lightOn && activeLight !== 'none' && !scopedHideViewmodel && this.adsAlpha < 0.6;
    // Keep throwables strictly one-handed (right hand only; hide left arm!)
    this.leftGripArm.visible = (pose.leftVisible || isFistGuard) && !hideLeftForLight && !isOneHandThrowable;
    this.leftGripArm.position.set(
      pose.leftPos[0] + fg * 0.035,
      pose.leftPos[1] - leftReloadDrop + fg * 0.155 - fgWave + (isBike ? Math.abs(bobOffsetY) * 0.06 : isKayak ? -strokeCos * 0.025 : 0),
      pose.leftPos[2] + pumpShift + kayakArmShiftL + fg * -0.04,
    );
    this.leftGripArm.rotation.set(
      pose.leftRot[0] + leftReloadDrop * 2.2 + fg * 0.42 + (isKayak ? -strokeCos * 0.08 : 0),
      pose.leftRot[1] - fg * 0.26,
      pose.leftRot[2] - fg * 0.20,
    );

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
          const len = Math.max(0.015, Math.sqrt(dx * dx + dy * dy + dz * dz));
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
        const len = Math.max(0.01, Math.sqrt(dx * dx + dy * dy + dz * dz));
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
        const len = Math.max(0.01, Math.sqrt(dx * dx + dy * dy + dz * dz));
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

  setSkinHex(skinHex: number, shadowHex: number): void {
    const clean = skinHex & 0xffffff;
    if (clean === this.lastSkinHex) return;
    this.lastSkinHex = clean;
    const prev = this.dynamicSkinTex;
    const nextTex = makePixelMatTex(clean, shadowHex & 0xffffff, 'skin');
    this.dynamicSkinTex = nextTex;
    this.skinMat.map = nextTex;
    this.skinMat.needsUpdate = true;
    if (prev) prev.dispose();
  }

  dispose(): void {
    if (this.dynamicSkinTex) {
      this.dynamicSkinTex.dispose();
      this.dynamicSkinTex = null;
    }
    for (const t of this.dynamicClothingTexs) t.dispose();
    this.dynamicClothingTexs.length = 0;
    const sharedContactGeo = getSharedContactShadowGeo();
    const sharedContactTex = getSharedContactShadowTexture();
    const mats = new Set<THREE.Material>();
    const texs = new Set<THREE.Texture>();
    const geos = new Set<THREE.BufferGeometry>();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry !== sharedContactGeo) geos.add(obj.geometry);
        const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mList) {
          mats.add(m);
          const std = m as THREE.MeshStandardMaterial;
          if (m !== this.buildCubeMat) {
            if (std.map && std.map !== sharedContactTex) texs.add(std.map);
            if (std.roughnessMap) texs.add(std.roughnessMap);
            if (std.normalMap) texs.add(std.normalMap);
          }
        }
      }
    });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    for (const t of texs) t.dispose();
    this.consumableBank.dispose();
    this.muzzleFlash.dispose();
    for (const geo of Object.values(this.shellGeos)) geo.dispose();
    const sMats = new Set(Object.values(this.shellMats));
    for (const sm of sMats) sm.dispose();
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
  private readonly torsoGroup = new THREE.Group();
  private readonly gearOverlayGroup = new THREE.Group();
  private readonly leftHip = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightKnee = new THREE.Group();
  private readonly groundShadow: THREE.Mesh;
  private readonly mats: THREE.Material[] = [];
  private readonly coatMat: THREE.MeshStandardMaterial;
  private readonly denimMat: THREE.MeshStandardMaterial;
  private readonly bootMat: THREE.MeshStandardMaterial;
  private readonly collarMat: THREE.MeshStandardMaterial;
  private readonly dynamicGearGeos: THREE.BufferGeometry[] = [];
  private readonly dynamicGearMats: THREE.Material[] = [];
  private lastClothingKey = '';
  private readonly baseClothingTexs: THREE.Texture[] = [];
  private dynamicClothingTexs: THREE.Texture[] = [];

  private smoothYaw = 0;
  private hasInitYaw = false;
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
      this.baseClothingTexs.push(tex);
      this.mats.push(m);
      return m;
    };

    const coatMat = makePixelCloth([84, 62, 44], 10, 710);
    const denimMat = makePixelCloth([56, 70, 84], 10, 711);
    const beltMat = makePixelCloth([52, 36, 24], 8, 712);
    const buckleMat = makePixelCloth([166, 146, 98], 8, 715);
    const bootMat = makePixelCloth([58, 41, 28], 10, 713);
    const soleMat = makePixelCloth([28, 26, 24], 6, 714);
    const collarMat = makePixelCloth([72, 54, 40], 8, 716);
    this.coatMat = coatMat;
    this.denimMat = denimMat;
    this.bootMat = bootMat;
    this.collarMat = collarMat;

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

    // First-person lower body + torso (shows equipped shirt/jacket, undersuit, armor vest, backpack straps, belt, pants, boots).
    // Positioned slightly behind eye center so forward view stays 100% clear while looking down reveals chest & legs cleanly.
    // Exact vertical chain: pelvisY (0.90) -> hip (-0.03) -> thigh (-0.43) -> knee -> boot sole bottom (-0.44) => 0.00m flush!
    this.pelvis.position.set(0, 0.90, -0.22);

    this.torsoGroup.position.set(0, 0.02, 0);
    const torsoCore = makeBox(0.35, 0.44, 0.195, coatMat);
    torsoCore.position.set(0, 0.22, 0);
    this.torsoGroup.add(torsoCore);

    // Subtle upper-chest taper & side shoulder caps for a believable downward silhouette
    const leftShoulder = makeBox(0.11, 0.16, 0.175, coatMat);
    leftShoulder.position.set(-0.215, 0.34, 0.005);
    leftShoulder.rotation.z = 0.14;
    this.torsoGroup.add(leftShoulder);

    const rightShoulder = makeBox(0.11, 0.16, 0.175, coatMat);
    rightShoulder.position.set(0.215, 0.34, 0.005);
    rightShoulder.rotation.z = -0.14;
    this.torsoGroup.add(rightShoulder);

    // Base collar & placket strip reflecting shirt/undersuit trim
    const collar = makeBox(0.20, 0.048, 0.18, collarMat);
    collar.position.set(0, 0.445, 0.004);
    this.torsoGroup.add(collar);

    const chestPlacket = makeBox(0.052, 0.38, 0.014, collarMat);
    chestPlacket.position.set(0, 0.22, 0.10);
    this.torsoGroup.add(chestPlacket);

    // Dynamic Layer 2 clothing overlays (armor vest/plate carrier, undersuit seam, backpack straps)
    this.torsoGroup.add(this.gearOverlayGroup);
    this.pelvis.add(this.torsoGroup);

    const belt = makeBox(0.34, 0.064, 0.205, beltMat);
    belt.position.set(0, 0.005, -0.002);
    this.pelvis.add(belt);

    const buckle = makeBox(0.064, 0.052, 0.028, buckleMat);
    buckle.position.set(0, 0.005, 0.098);
    this.pelvis.add(buckle);

    const pelvisBlock = makeBox(0.32, 0.13, 0.185, denimMat);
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

    buildLeg(this.leftHip, this.leftKnee, -0.088);
    buildLeg(this.rightHip, this.rightKnee, 0.088);
    this.group.add(this.pelvis);

    // Soft radial contact shadow beneath boots with polygonOffset (zero Z-fighting!)
    const shadowMat = createContactShadowMaterial(0.46);
    this.mats.push(shadowMat);
    this.groundShadow = new THREE.Mesh(getSharedContactShadowGeo(), shadowMat);
    this.groundShadow.scale.set(0.84, 1, 0.84);
    this.groundShadow.position.set(0, 0.016, -0.12);
    this.groundShadow.castShadow = false;
    this.groundShadow.receiveShadow = false;
    this.groundShadow.renderOrder = 1;
    this.group.add(this.groundShadow);

    scene.add(this.group);
  }

  private clearDynamicGearOverlays(): void {
    while (this.gearOverlayGroup.children.length > 0) {
      this.gearOverlayGroup.remove(this.gearOverlayGroup.children[0]);
    }
    for (const g of this.dynamicGearGeos) g.dispose();
    this.dynamicGearGeos.length = 0;
    for (const m of this.dynamicGearMats) m.dispose();
    this.dynamicGearMats.length = 0;
  }

  update(p: FirstPersonLegsParams): void {
    const dt = Math.min(0.05, Math.max(0.001, p.dt));
    // Hide while prone, flying in Creative mode, or mounted on bicycle (bike view locks forward)
    this.group.visible = p.stance !== 'prone' && !p.creativeFlying && !p.mountedBicycle;
    if (!this.group.visible) return;

    // Smooth yaw follow so turning feels grounded like HL2/DayZ body inertia (snap on first frame)
    if (!this.hasInitYaw) {
      this.smoothYaw = p.yaw;
      this.hasInitYaw = true;
    } else {
      let yawDiff = p.yaw - this.smoothYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.smoothYaw += yawDiff * (1 - Math.exp(-18 * dt));
    }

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
    let pelvisZ = -0.22 - this.crouchBlend * 0.08;
    let torsoPitch = 0.03 + this.crouchBlend * 0.14;
    let torsoRoll = 0;

    if (p.onLadder) {
      // Alternating rung-stepping climb animation
      const lStep = Math.sin(p.ladderPhase);
      const rStep = -lStep;
      pelvisZ = -0.21;
      torsoPitch = 0.08;
      tLHip = -0.35 - Math.max(0, lStep) * 0.55;
      tRHip = -0.35 - Math.max(0, rStep) * 0.55;
      tLKnee = 0.38 + Math.max(0, lStep) * 0.65;
      tRKnee = 0.38 + Math.max(0, rStep) * 0.65;
    } else if (p.isSwimming) {
      // Flutter kick while swimming
      const kick = Math.sin(p.swimPhase * 2.2) * 0.45;
      torsoPitch = 0.18;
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

      // Subtle vertical gait bob synced to stride + subtle counter-sway on torso
      pelvisY += Math.abs(Math.sin(p.gaitPhase)) * (p.isSprinting ? 0.032 : 0.016) * moveAmt * (1 - this.airBlend);
      torsoPitch += (p.isSprinting ? 0.09 : 0.03) * moveAmt;
      torsoRoll = Math.sin(p.gaitPhase) * (p.isSprinting ? 0.035 : 0.018) * moveAmt;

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
    // Keep torso slightly shorter when crouching so top of chest never clips eye near plane
    this.torsoGroup.scale.set(1, 1 - this.crouchBlend * 0.14, 1);
    this.torsoGroup.rotation.set(torsoPitch, 0, torsoRoll);
    this.leftHip.rotation.x = this.leftHipAngle;
    this.rightHip.rotation.x = this.rightHipAngle;
    this.leftKnee.rotation.x = this.leftKneeAngle;
    this.rightKnee.rotation.x = this.rightKneeAngle;
  }

  setClothingAppearance(gear: NetGearSignature | null | undefined, outfitHex: number): void {
    const key = JSON.stringify([
      outfitHex,
      gear?.jacket ?? null,
      gear?.undersuit ?? null,
      gear?.vest ?? null,
      gear?.backpack ?? null,
      gear?.pants ?? null,
      gear?.boots ?? null,
    ]);
    if (key === this.lastClothingKey) return;
    this.lastClothingKey = key;

    const specs = resolveEquippedClothingSpecs(gear, outfitHex);
    const oldTexs = this.dynamicClothingTexs;
    const nextCoatTex = makeGearPatternTex(specs.jacket, 511, false);
    const nextPantsTex = makeGearPatternTex(specs.pants, 613, false);
    const nextBootTex = makeGearPatternTex(specs.boots, 719, false);
    const nextTexs: THREE.Texture[] = [nextCoatTex, nextPantsTex, nextBootTex];

    this.coatMat.map = nextCoatTex;
    this.coatMat.needsUpdate = true;
    this.denimMat.map = nextPantsTex;
    this.denimMat.needsUpdate = true;
    this.bootMat.map = nextBootTex;
    this.bootMat.needsUpdate = true;
    this.collarMat.color.set(specs.cuffHex);

    this.clearDynamicGearOverlays();

    const addOverlayBox = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
    ) => {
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
      this.dynamicGearGeos.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.gearOverlayGroup.add(mesh);
    };

    // Equipped undersuit peek (collar ring & chest seam)
    const undersuitDef = getGearItem(gear?.undersuit);
    if (undersuitDef) {
      const uTex = makeGearPatternTex(undersuitDef.texture, 355, false);
      nextTexs.push(uTex);
      const uMat = new THREE.MeshStandardMaterial({ map: uTex, roughness: 0.88, metalness: 0.04 });
      this.dynamicGearMats.push(uMat);
      addOverlayBox(0.22, 0.055, 0.19, 0, 0.448, 0.004, uMat);
      addOverlayBox(0.088, 0.24, 0.018, 0, 0.30, 0.104, uMat);
    }

    // Equipped outer armor vest / plate carrier / chest rig
    const vestDef = getGearItem(gear?.vest);
    if (vestDef) {
      const vTex = makeGearPatternTex(vestDef.texture, 404, true);
      nextTexs.push(vTex);
      const vMat = new THREE.MeshStandardMaterial({
        map: vTex,
        roughness: 0.72,
        metalness: 0.18,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
      });
      this.dynamicGearMats.push(vMat);
      const off = Math.max(0.02, Math.min(0.06, vestDef.offset));
      addOverlayBox(0.36 + off, 0.34 + off * 0.4, 0.205 + off, 0, 0.22, 0, vMat);
      // Front ballistic plate & lower pouches
      addOverlayBox(0.28, 0.14, 0.042, 0, 0.23, 0.108 + off * 0.55, vMat);
      // Shoulder carrier straps
      addOverlayBox(0.068, 0.09, 0.21 + off * 0.8, -0.12, 0.415, 0, vMat);
      addOverlayBox(0.068, 0.09, 0.21 + off * 0.8, 0.12, 0.415, 0, vMat);
    }

    // Equipped backpack shoulder harness straps across front chest
    const packDef = getGearItem(gear?.backpack);
    if (packDef) {
      const pTex = makeGearPatternTex(packDef.texture, 707, false);
      nextTexs.push(pTex);
      const pMat = new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.88, metalness: 0.04 });
      this.dynamicGearMats.push(pMat);
      const strapZ = vestDef ? 0.128 : 0.104;
      addOverlayBox(0.042, 0.40, 0.018, -0.118, 0.24, strapZ, pMat);
      addOverlayBox(0.042, 0.40, 0.018, 0.118, 0.24, strapZ, pMat);
      // Cross-chest sternum strap
      addOverlayBox(0.26, 0.026, 0.018, 0, 0.29, strapZ + 0.008, pMat);
    }

    this.dynamicClothingTexs = nextTexs;
    for (const t of oldTexs) t.dispose();
  }

  dispose(): void {
    this.clearDynamicGearOverlays();
    for (const t of this.dynamicClothingTexs) t.dispose();
    this.dynamicClothingTexs.length = 0;
    for (const t of this.baseClothingTexs) t.dispose();
    this.baseClothingTexs.length = 0;
    const sharedContactGeo = getSharedContactShadowGeo();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry !== sharedContactGeo) {
        obj.geometry.dispose();
      }
    });
    this.group.parent?.remove(this.group);
    for (const m of this.mats) m.dispose();
  }
}
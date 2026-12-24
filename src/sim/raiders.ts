/**
 * Frontier Raiders with Realistic Aim, Cover/Peek & Mutual Faction Combat
 *
 * - Spawn rarely at Weed Farms, Grain Silos, and Bandit Camps (>= 65m from crash spawn).
 * - Realistic stealth detection (<= 22m daylight FOV, close proximity, 24m gunshot hearing).
 * - Aimbot removed: uses angular yaw slew + physical spread cone + voxel-occluded raycast (max 20m).
 * - Tactical combat rhythm: 3-round bursts, crouch cover/peek pauses, strafing, hit-zone stumble
 *   animations, directional detection arcs, and audible chatter callouts.
 * - Engages zombies AND armed Frontier Townsfolk in mutual battles!
 */

import { CharacterState, HitZoneId, applyPlayerTrauma } from './character';
import { InfectedEntity, applyInfectedBallisticHit } from './infected';
import { InventorySlotItem } from './inventory';
import { BLOCK_IDS } from './catalog';
import { HalfVoxelWorld, VOXEL_SIZE, findSafeTerrainSpawnY } from './voxelWorld';
import { generateCorpseLootGrid } from './worldLoot';
import { sharedRaiderTrappedRegister } from './aiTrappedRegister';
import { sharedRaiderPathCache, resolveEntityVerticalMove } from './aiPathfinding';
import { isRaiderNeutralBySeed } from './worldPolish';
import { computeStealthDetectionRate } from './stealthRules';
import {
  getHumanTacticalPosture,
  selectHumanTacticalMode,
  type HumanTacticalMode,
} from './aiMind';
import {
  computeRaiderAimError,
  getWeaponFireRateStats,
  isGoreCapableWeapon,
  pickWeightedWeapon,
  type WeightedWeaponEntry,
} from './combatRules';

export type RaiderAIState = 'patrol' | 'suspicious' | 'investigate' | 'combat';
export type RaiderRole = 'smg' | 'shotgunner' | 'pistol' | 'lever' | 'rifle' | 'sniper' | 'bat' | 'machete' | 'pipe' | 'axe';

export interface RaiderEntity {
  id: number;
  name: string;
  role: RaiderRole;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy?: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  koTimer: number;
  hitFlashTimer: number;
  state: RaiderAIState;
  detectionMeter: number;
  alertTimer: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  patrolTimer: number;
  fireCooldown: number;
  burstLeft: number;
  strafeDir: number;
  stridePhase: number;
  inCover: boolean;
  coverTimer: number;
  tacticalMode?: HumanTacticalMode;
  muzzleFlashTimer: number;
  weaponCode: string;
  lootGrid: Array<InventorySlotItem | null>;
  looted: boolean;
  stumbleTimer: number;
  stumbleMaxTimer?: number;
  stumbleDirX: number;
  stumbleDirZ: number;
  stumbleZone: 'head' | 'torso' | 'limbs' | 'none';
  stumbleVariant?: number;
  chatterCooldown: number;
  pitch?: number;
  aimDelayTimer?: number;
  reloadTimer?: number;
  roundsFired?: number;
  isSwimming?: boolean;
  meleeSwingTimer?: number;
  blockingTimer?: number;
  neutralUntilProvoked?: boolean;
  eventObjective?: { x: number; z: number; kind: 'airdrop' | 'ambush' };
  /** Seconds since death (used for corpse cleanup TTL). */
  deadAgeSec?: number;
  /** Cooldown before firearm raider reacts to player aiming again. */
  dodgeCooldown?: number;
  /** Remaining duration of active dodge-strafe or cover duck. */
  dodgeTimer?: number;
  /** True when converted from a neutral town/wandering survivor. */
  convertedFromSurvivor?: boolean;
  /** Severed gore limbs (hidden on rig & excluded from future raycasts). */
  severedLimbs?: {
    head?: boolean;
    leftArm?: boolean;
    rightArm?: boolean;
    leftLeg?: boolean;
    rightLeg?: boolean;
  };
  /** Accumulated heavy/gore-capable hits per limb (raiders are tougher to dismember than zombies). */
  goreLimbHits?: Partial<Record<'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg', number>>;
  deathImpulseX?: number;
  deathImpulseZ?: number;
  /** Persistent injured arm/leg states driving clutching and limping animations. */
  woundedArm?: 'none' | 'left' | 'right';
  woundedLeg?: 'none' | 'left' | 'right';
  /** Weapon stowed when shooting arm is hit (disarmed flee). */
  stowedWeapon?: string;
  disarmedFlee?: boolean;
  /** True when aiming close-to-eye cheek-weld ADS. */
  adsClose?: boolean;
}

/**
 * Rarity-weighted weapon pools per class (higher weight = more common; better weapons are rarer).
 * Strictly enforces melee roles ONLY receive melee weapons!
 */
export const RAIDER_WEAPON_POOLS: Record<RaiderRole, readonly WeightedWeaponEntry[]> = {
  pistol: [
    { code: 'wpn_22lr_trail', weight: 2.2 },
    { code: 'wpn_9mm_pistol', weight: 3.0 },
    { code: 'wpn_1911_45_acp', weight: 1.5 },
    { code: 'wpn_357_revolver', weight: 1.1 },
    { code: 'wpn_deagle_50_ae', weight: 0.25 },
  ],
  smg: [
    { code: 'wpn_pipe_smg', weight: 2.2 },
    { code: 'wpn_mac10_9mm_machine', weight: 1.7 },
    { code: 'wpn_uzi_micro_9mm', weight: 1.5 },
    { code: 'wpn_mp5_smg', weight: 1.3 },
    { code: 'wpn_ump45_smg', weight: 0.9 },
    { code: 'wpn_vector_45_smg', weight: 0.4 },
    { code: 'wpn_p90_pdw_57', weight: 0.25 },
  ],
  shotgunner: [
    { code: 'wpn_pipe_shotgun', weight: 2.0 },
    { code: 'wpn_dbl_12ga', weight: 1.8 },
    { code: 'wpn_12ga_pump', weight: 1.7 },
    { code: 'wpn_trench_1897', weight: 1.2 },
    { code: 'wpn_benelli_m4_12ga', weight: 0.45 },
    { code: 'wpn_ksg_12ga_bullpup', weight: 0.35 },
    { code: 'wpn_saiga_12ga_auto', weight: 0.22 },
  ],
  lever: [
    { code: 'wpn_3030_lever', weight: 2.4 },
    { code: 'wpn_sks_classic_762', weight: 1.5 },
    { code: 'wpn_ranch_3006_bolt', weight: 1.1 },
    { code: 'wpn_vault_carbine', weight: 0.5 },
  ],
  rifle: [
    { code: 'wpn_sks_classic_762', weight: 2.0 },
    { code: 'wpn_akm_762', weight: 1.5 },
    { code: 'wpn_ar15_556', weight: 1.3 },
    { code: 'wpn_galil_ace_762', weight: 0.7 },
    { code: 'wpn_famas_f1_556', weight: 0.55 },
    { code: 'wpn_aug_a3_556', weight: 0.4 },
    { code: 'wpn_300blk_suppressed', weight: 0.35 },
    { code: 'wpn_scar_h_308', weight: 0.22 },
  ],
  sniper: [
    { code: 'wpn_ranch_3006_bolt', weight: 2.2 },
    { code: 'wpn_m24_sniper_308', weight: 1.1 },
    { code: 'wpn_mk14_ebr_762', weight: 0.55 },
    { code: 'wpn_svd_dragunov_762', weight: 0.45 },
    { code: 'wpn_barrett_50_amr', weight: 0.14 },
  ],
  bat: [
    { code: 'melee_bat', weight: 3.0 },
    { code: 'melee_pipe', weight: 1.0 },
  ],
  machete: [
    { code: 'melee_machete', weight: 3.0 },
    { code: 'melee_knife', weight: 1.2 },
  ],
  pipe: [
    { code: 'melee_pipe', weight: 3.0 },
    { code: 'melee_crowbar', weight: 1.2 },
  ],
  axe: [
    { code: 'melee_axe', weight: 2.5 },
    { code: 'melee_hatchet', weight: 1.5 },
    { code: 'melee_fire_axe', weight: 0.6 },
  ],
};

const RAIDER_ROLE_CONFIG: Record<RaiderRole, { label: string; weaponCode: string; hpMult: number; burst: number; isMelee?: boolean }> = {
  smg: { label: 'SMG Flanker', weaponCode: 'wpn_mp5_smg', hpMult: 0.92, burst: 3 },
  shotgunner: { label: 'Shotgun Breacher', weaponCode: 'wpn_trench_1897', hpMult: 1.05, burst: 1 },
  pistol: { label: 'Pistol Lookout', weaponCode: 'wpn_9mm_pistol', hpMult: 0.82, burst: 2 },
  lever: { label: 'Rifle Scout', weaponCode: 'wpn_3030_lever', hpMult: 0.9, burst: 1 },
  rifle: { label: 'Rifleman', weaponCode: 'wpn_akm_762', hpMult: 0.96, burst: 3 },
  sniper: { label: 'Marksman', weaponCode: 'wpn_m24_sniper_308', hpMult: 0.86, burst: 1 },
  bat: { label: 'Bat Bruiser', weaponCode: 'melee_bat', hpMult: 0.85, burst: 1, isMelee: true },
  machete: { label: 'Machete Stalker', weaponCode: 'melee_machete', hpMult: 0.8, burst: 1, isMelee: true },
  pipe: { label: 'Pipe Scrapper', weaponCode: 'melee_pipe', hpMult: 0.82, burst: 1, isMelee: true },
  axe: { label: 'Axe Raider', weaponCode: 'melee_axe', hpMult: 0.9, burst: 1, isMelee: true },
};

const RANGED_ROLES: RaiderRole[] = ['pistol', 'smg', 'shotgunner', 'lever', 'rifle', 'sniper'];
const MELEE_ROLES: RaiderRole[] = ['bat', 'machete', 'pipe', 'axe'];

export function isRaiderMeleeRole(role: RaiderRole): boolean {
  return Boolean(RAIDER_ROLE_CONFIG[role]?.isMelee);
}

/**
 * Picks a dynamic rarity-weighted weapon strictly matching the given raider role.
 * Melee roles are guaranteed to never receive a firearm.
 */
export function pickRaiderWeaponForRole(role: RaiderRole, rng: () => number = Math.random): string {
  const pool = RAIDER_WEAPON_POOLS[role];
  const chosen = pickWeightedWeapon(pool, rng, RAIDER_ROLE_CONFIG[role].weaponCode);
  if (isRaiderMeleeRole(role) && !chosen.startsWith('melee_')) {
    return RAIDER_ROLE_CONFIG[role].weaponCode;
  }
  return chosen;
}

/**
 * Infers a matching raider role from any weapon code (for survivor-to-raider conversion).
 */
export function inferRaiderRoleFromWeapon(weaponCode?: string): RaiderRole {
  const w = (weaponCode ?? '').toLowerCase();
  if (w.startsWith('melee_')) {
    if (w.includes('axe') || w.includes('hatchet')) return 'axe';
    if (w.includes('machete') || w.includes('knife')) return 'machete';
    if (w.includes('pipe') || w.includes('crowbar')) return 'pipe';
    return 'bat';
  }
  if (w.includes('sniper') || w.includes('m24') || w.includes('barrett') || w.includes('svd') || w.includes('mk14')) return 'sniper';
  if (w.includes('12ga') || w.includes('shotgun') || w.includes('trench') || w.includes('ksg') || w.includes('benelli') || w.includes('saiga') || w.includes('dbl')) return 'shotgunner';
  if (w.includes('smg') || w.includes('mp5') || w.includes('uzi') || w.includes('mac10') || w.includes('ump') || w.includes('vector') || w.includes('p90')) return 'smg';
  if (w.includes('lever') || w.includes('3030') || w.includes('3006')) return 'lever';
  if (w.includes('pistol') || w.includes('9mm') || w.includes('revolver') || w.includes('357') || w.includes('1911') || w.includes('22') || w.includes('deagle')) return 'pistol';
  return 'rifle';
}

/**
 * Converts a neutral/attacked survivor into a full hostile RaiderEntity immediately in combat.
 */
export function convertSurvivorToRaider(
  npc: {
    id: string;
    name: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    hp: number;
    maxHp: number;
    homeX: number;
    homeZ: number;
    weaponCode?: string;
  },
  targetX: number,
  targetZ: number,
): RaiderEntity {
  const role = inferRaiderRoleFromWeapon(npc.weaponCode);
  const rcfg = RAIDER_ROLE_CONFIG[role];
  const weaponCode = npc.weaponCode || pickRaiderWeaponForRole(role);
  const safeWeapon = isRaiderMeleeRole(role) && !weaponCode.startsWith('melee_') ? rcfg.weaponCode : weaponCode;
  const wStats = getWeaponFireRateStats(safeWeapon);
  const id = nextRaiderId++;
  return {
    id,
    name: npc.name,
    role,
    x: npc.x,
    y: npc.y,
    z: npc.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: npc.yaw,
    hp: Math.max(10, Math.round(npc.hp)),
    maxHp: Math.max(60, Math.round(npc.maxHp)),
    alive: true,
    koTimer: 0,
    hitFlashTimer: 0.16,
    state: 'combat',
    detectionMeter: 1,
    alertTimer: 35,
    homeX: npc.homeX,
    homeZ: npc.homeZ,
    targetX,
    targetZ,
    patrolTimer: 1.5,
    fireCooldown: isRaiderMeleeRole(role) ? 0.35 : Math.max(0.35, wStats.shotIntervalSec),
    burstLeft: wStats.burstMax,
    strafeDir: id % 2 === 0 ? 1 : -1,
    stridePhase: 0,
    inCover: false,
    coverTimer: 0,
    muzzleFlashTimer: 0,
    weaponCode: safeWeapon,
    lootGrid: generateCorpseLootGrid('raider', id),
    looted: false,
    stumbleTimer: 0,
    stumbleDirX: 0,
    stumbleDirZ: 0,
    stumbleZone: 'none',
    chatterCooldown: 1.2,
    neutralUntilProvoked: false,
    convertedFromSurvivor: true,
  };
}

const RAIDER_NAMES = [
  'Red-Rock',
  'Highway',
  'Silo',
  'Canyon',
  'Basin',
  'Rust',
];

let nextRaiderId = 1;
let raiderAiTick = 0;
const raiderLastLosPlayer = new Map<number, boolean>();
const raiderLastLosInfId = new Map<number, number>();
const raiderLastLosInfVisible = new Map<number, boolean>();
const raiderLastLosNpcId = new Map<number, string>();
const raiderLastLosNpcVisible = new Map<number, boolean>();
const raiderIdleGroundCache = new Map<number, { floorY: number; waterY: number }>();
const RAIDER_STEER_ANGLES = [0, 0.48, -0.48, 0.98, -0.98, 1.5, -1.5] as const;
const _raiderSinglePlayer: CharacterState[] = [];

export function resetRaiderAiCaches(): void {
  raiderAiTick = 0;
  raiderLastLosPlayer.clear();
  raiderLastLosInfId.clear();
  raiderLastLosInfVisible.clear();
  raiderLastLosNpcId.clear();
  raiderLastLosNpcVisible.clear();
  raiderIdleGroundCache.clear();
  sharedRaiderTrappedRegister.resetAll();
  sharedRaiderPathCache.resetAll();
}

export function spawnRaiderSquadAt(
  world: HalfVoxelWorld,
  cx: number,
  cz: number,
  count: number,
  hpMult = 1.0,
  objective?: { x: number; z: number; kind: 'airdrop' | 'ambush' },
  playerHasGuns = true,
): RaiderEntity[] {
  const squad: RaiderEntity[] = [];
  // When player is limited to melee / starter gear, heavily favor melee raiders so fights stay fair & tense
  const meleeChance = playerHasGuns ? 0.34 : 0.78;
  for (let i = 0; i < count; i++) {
    const ang = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.4;
    const rx = cx + Math.cos(ang) * (2.2 + i * 1.4);
    const rz = cz + Math.sin(ang) * (2.2 + i * 1.4);
    world.ensureColumn(Math.floor(rx / 8), Math.floor(rz / 8));
    const safeSpawn = findSafeTerrainSpawnY(world, rx, rz, 0.22, 1.72);
    const id = nextRaiderId++;
    const pickMelee = ((id * 37 + i * 13) % 100) / 100 < meleeChance;
    const role = pickMelee
      ? MELEE_ROLES[(id + i) % MELEE_ROLES.length]
      : RANGED_ROLES[(id + i) % RANGED_ROLES.length];
    const rcfg = RAIDER_ROLE_CONFIG[role];
    const scaledHp = Math.round(88 * hpMult * rcfg.hpMult);
    // Dynamic rarity-weighted weapon matched strictly to the role (melee roles NEVER get guns!)
    const weaponCode = pickRaiderWeaponForRole(role);
    const wStats = isRaiderMeleeRole(role) ? null : getWeaponFireRateStats(weaponCode);
    squad.push({
      id,
      name: `${RAIDER_NAMES[id % RAIDER_NAMES.length]} ${rcfg.label}`,
      role,
      x: safeSpawn.x,
      y: safeSpawn.y,
      z: safeSpawn.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: ang,
      hp: scaledHp,
      maxHp: scaledHp,
      alive: true,
      koTimer: 0,
      hitFlashTimer: 0,
      state: objective ? 'investigate' : 'patrol',
      detectionMeter: objective ? 0.4 : 0,
      alertTimer: objective ? 45 : 0,
      homeX: objective ? objective.x : cx,
      homeZ: objective ? objective.z : cz,
      targetX: objective ? objective.x : safeSpawn.x,
      targetZ: objective ? objective.z : safeSpawn.z,
      patrolTimer: 2 + (id % 4),
      fireCooldown: wStats ? Math.max(0.45, wStats.shotIntervalSec) : 0.65,
      burstLeft: wStats ? wStats.burstMax : 1,
      strafeDir: id % 2 === 0 ? 1 : -1,
      stridePhase: 0,
      inCover: false,
      coverTimer: 0,
      muzzleFlashTimer: 0,
      weaponCode,
      lootGrid: generateCorpseLootGrid('raider', id),
      looted: false,
      stumbleTimer: 0,
      stumbleDirX: 0,
      stumbleDirZ: 0,
      stumbleZone: 'none',
      chatterCooldown: 2 + (id % 5) * 1.4,
      neutralUntilProvoked: !objective && isRaiderNeutralBySeed(id),
      eventObjective: objective,
    });
  }
  return squad;
}

export function spawnRaidersAtCamps(
  world: HalfVoxelWorld,
  camps: Array<{ x: number; z: number; count: number }>,
  hpMult = 1.0,
  playerHasGuns = true,
): RaiderEntity[] {
  const list: RaiderEntity[] = [];
  for (let c = 0; c < camps.length; c++) {
    const camp = camps[c];
    const squad = spawnRaiderSquadAt(world, camp.x, camp.z, camp.count, hpMult, undefined, playerHasGuns);
    list.push(...squad);
  }
  return list;
}

/**
 * Alerts raiders when a weapon is fired within hearing range (scaled by suppression & optional voxel occlusion).
 */
export function notifyRaidersOfGunshot(
  raiders: RaiderEntity[],
  shotX: number,
  shotZ: number,
  suppressed: boolean,
  world?: HalfVoxelWorld,
  shotY?: number,
  radiusOverrideM?: number,
): number {
  const hearRadiusM = radiusOverrideM ?? (suppressed ? 11.0 : 46.0);
  const hearRadiusM2 = hearRadiusM * hearRadiusM;
  let alerted = 0;
  for (const r of raiders) {
    if (!r.alive || r.neutralUntilProvoked) continue;
    const dx = r.x - shotX;
    const dz = r.z - shotZ;
    const dist2 = dx * dx + dz * dz;
    if (dist2 <= hearRadiusM2) {
      if (world && shotY !== undefined && dist2 > 36) {
        const dy = r.y + 1.4 - shotY;
        const len = Math.hypot(dx, dy, dz) || 1;
        // Rough wall muffling: thick terrain drops hearing range unless very close
        const hit = world.raycast(shotX, shotY, shotZ, dx / len, dy / len, dz / len, Math.max(0.5, len - 0.5), false);
        if (hit && dist2 > (suppressed ? 49 : 225)) continue;
      }
      r.targetX = shotX;
      r.targetZ = shotZ;
      r.detectionMeter = Math.min(1, r.detectionMeter + (dist2 < 169 ? 0.78 : 0.48));
      r.alertTimer = Math.max(r.alertTimer, 14);
      r.state = r.detectionMeter >= 0.95 ? 'combat' : 'investigate';
      alerted++;
    }
  }
  return alerted;
}

export function findNearestCoverPoint(
  world: HalfVoxelWorld,
  x: number,
  y: number,
  z: number,
  threatX: number,
  threatZ: number,
  radiusM = 5.5,
): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestScore = Infinity;
  const eyeY = y + 1.35;
  const step = 1.5;
  for (let ox = -radiusM; ox <= radiusM; ox += step) {
    for (let oz = -radiusM; oz <= radiusM; oz += step) {
      const dist2 = ox * ox + oz * oz;
      if (dist2 < 1.0 || dist2 > radiusM * radiusM) continue;
      const cx = x + ox;
      const cz = z + oz;
      if (world.hasColumnGenerator && !world.isColumnGenerated(Math.floor(cx / 8), Math.floor(cz / 8))) continue;
      const floorY = world.getSupportFloorY(cx, y + 0.14, cz, 0.18, 0.65, true);
      if (Math.abs(floorY - y) > 1.1) continue;
      if (world.collidesBox(cx, floorY + 0.03, cz, 0.21, 1.72)) continue;
      const dx = threatX - cx;
      const dz = threatZ - cz;
      const dLen = Math.hypot(dx, dz) || 1;
      // Cover means a solid block blocks LOS toward the threat from crouch/stand height
      const blocked = world.raycast(cx, floorY + 1.15, cz, dx / dLen, (eyeY - (floorY + 1.15)) / dLen, dz / dLen, Math.min(dLen, 6.0), true);
      if (blocked && dist2 < bestScore) {
        bestScore = dist2;
        best = { x: cx, z: cz };
      }
    }
  }
  return best;
}

export function applyRaiderHit(
  raider: RaiderEntity,
  zone: 'head' | 'torso' | 'limbs',
  energyJ: number,
  hitDirX = 0,
  hitDirZ = 0,
  world?: HalfVoxelWorld,
  opts?: { isMelee?: boolean; heavyCleave?: boolean; goreLimb?: 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg' },
): { damageDealt: number; killed: boolean; blocked?: boolean; guardBroken?: boolean } {
  if (!raider.alive) return { damageDealt: 0, killed: false };
  const mult = zone === 'head' ? 2.6 : zone === 'torso' ? 1.1 : 0.72;
  const hadBlock = Boolean(opts?.isMelee && (raider.blockingTimer ?? 0) > 0 && zone !== 'head');
  const guardBroken = Boolean(hadBlock && opts?.heavyCleave);
  const blocked = hadBlock && !guardBroken;
  const rawDmg = Math.min(220, Math.max(12, energyJ * 0.052 * mult));
  const dmg = blocked ? Math.max(4, Math.round(rawDmg * 0.36)) : guardBroken ? Math.round(rawDmg * 1.15) : rawDmg;
  raider.hp = Math.max(0, raider.hp - dmg);
  raider.hitFlashTimer = blocked ? 0.08 : guardBroken ? 0.22 : 0.14;
  raider.neutralUntilProvoked = false;
  raider.detectionMeter = 1.0;
  raider.state = 'combat';
  raider.alertTimer = 18;
  // Persistent limb wound reactions: leg -> limp, support arm w/ 2H gun -> switch to pistol, main arm -> stow & flee!
  const hitLimb = opts?.goreLimb;
  if (raider.hp > 0 && (zone === 'limbs' || hitLimb)) {
    if (hitLimb === 'leftLeg' || hitLimb === 'rightLeg') {
      raider.woundedLeg = hitLimb === 'leftLeg' ? 'left' : 'right';
    } else if (hitLimb === 'leftArm' || hitLimb === 'rightArm') {
      raider.woundedArm = hitLimb === 'leftArm' ? 'left' : 'right';
      const wCode = raider.weaponCode ?? '';
      const isMeleeWpn = wCode.startsWith('melee_');
      const isPistol =
        wCode === 'wpn_9mm_pistol' ||
        wCode === 'wpn_1911_45_acp' ||
        wCode === 'wpn_357_revolver' ||
        wCode === 'wpn_22lr_trail' ||
        wCode === 'wpn_deagle_50_ae';
      const isUnarmed = wCode === '' || wCode === 'none';
      if (!isUnarmed && !isMeleeWpn) {
        if (hitLimb === 'leftArm' && !isPistol) {
          // Support arm injured on a 2-handed gun -> transition to pistol sidearm!
          raider.stowedWeapon = wCode;
          raider.weaponCode = 'wpn_9mm_pistol';
          raider.role = 'pistol';
          raider.reloadTimer = 0.55;
        } else {
          // Main shooting arm hit (or already on pistol) -> stow gun & flee!
          raider.stowedWeapon = wCode;
          raider.weaponCode = 'none';
          raider.disarmedFlee = true;
          raider.burstLeft = 0;
          raider.inCover = false;
        }
      } else if (hitLimb === 'rightArm') {
        raider.disarmedFlee = true;
        raider.inCover = false;
      }
    }
  }
  // Heavy melee strikes shatter a blocking raider's guard into a long stagger; light hits prompt tactical blocking.
  if (guardBroken) {
    raider.blockingTimer = 0;
  } else if (opts?.isMelee && raider.hp > 0 && !blocked && Math.random() < 0.48) {
    raider.blockingTimer = 0.55 + Math.random() * 0.32;
  }
  const stDur = guardBroken ? 0.72 : zone === 'head' ? 0.54 : zone === 'limbs' ? 0.44 : 0.34;
  raider.stumbleTimer = stDur;
  raider.stumbleMaxTimer = stDur;
  raider.stumbleDirX = hitDirX || -Math.sin(raider.yaw);
  raider.stumbleDirZ = hitDirZ || -Math.cos(raider.yaw);
  raider.stumbleZone = zone;
  raider.stumbleVariant = ((raider.stumbleVariant ?? Math.abs(Math.floor(raider.id))) + 1 + (zone === 'head' ? 2 : zone === 'limbs' ? 1 : 0)) & 3;
  // Collision-safe knockback flinch from hit direction
  if (raider.hp > 0) {
    const push = guardBroken ? 0.36 : zone === 'head' ? 0.22 : 0.14;
    const nx = raider.x + raider.stumbleDirX * push;
    const nz = raider.z + raider.stumbleDirZ * push;
    if (!world || !world.collidesBox(nx, raider.y + 0.04, nz, 0.21, 1.72)) {
      raider.x = nx;
      raider.z = nz;
    }
    if (!raider.disarmedFlee && Math.random() < (raider.hp < raider.maxHp * 0.6 ? 0.68 : 0.42)) {
      raider.inCover = true;
      raider.coverTimer = Math.max(raider.coverTimer, 0.85);
    }
  }
  if (raider.hp <= 0) {
    raider.hp = 0;
    raider.alive = false;
    raider.koTimer = 0.01;
    raider.deathImpulseX = raider.stumbleDirX * (zone === 'head' ? 3.2 : 2.4);
    raider.deathImpulseZ = raider.stumbleDirZ * (zone === 'head' ? 3.2 : 2.4);
    sharedRaiderTrappedRegister.clear(raider.id);
    sharedRaiderPathCache.clear(raider.id);
    return { damageDealt: dmg, killed: true };
  }
  return { damageDealt: dmg, killed: false, blocked, guardBroken };
}

export interface RaiderShotEvent {
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  hitPlayer: boolean;
  victimChar?: CharacterState;
  hitInfectedId?: number;
  killedInfectedId?: number;
  hitNpcId?: string;
  killedNpcId?: string;
  damage: number;
  zone?: HitZoneId;
  raiderName: string;
  isMelee?: boolean;
  blocked?: boolean;
}

export interface RaiderNpcTarget {
  id: string;
  x: number;
  y: number;
  z: number;
}

export interface RaiderDetectionArc {
  id: string;
  bearingDeg: number; // -180..180 relative to player facing (0 = ahead)
  amount: number; // 0..1
  state: 'suspicious' | 'alert';
  distanceM: number;
}

export interface RaiderSpeechEvent {
  raiderId: number;
  speaker: string;
  text: string;
  x: number;
  y: number;
  z: number;
  distanceM: number;
  bearingDeg: number;
}

const RAIDER_LINES_PATROL = [
  'Stay sharp out by the fence line.',
  'Thought I heard gravel shifting west.',
  'Quiet out here today... too quiet.',
  'Check the barrels before dusk hits.',
  'Keep the lantern low.',
];
const RAIDER_LINES_SUSPICIOUS = [
  'Hold up... somebody move over there?',
  'Wait—I saw motion by the brush!',
  'Hey! Who is creeping on the ridge?',
];
const RAIDER_LINES_COMBAT = [
  'Contact! Pin them down!',
  'Open up! Don’t let them flank!',
  'Over there—lights out!',
  'Reloading—cover the line!',
];

export function stepRaidersAI(
  raiders: RaiderEntity[],
  player: CharacterState,
  world: HalfVoxelWorld,
  dt: number,
  playerVulnerable = true,
  armorDamageReduction = 0,
  infected: InfectedEntity[] = [],
  npcs: RaiderNpcTarget[] = [],
  damageMult = 1.0,
  detectMult = 1.0,
  extraPlayers: CharacterState[] = [],
  playerBlockingMelee = false,
): {
  maxDetectionMeter: number;
  shots: RaiderShotEvent[];
  detectionArcs: RaiderDetectionArc[];
  speechEvents: RaiderSpeechEvent[];
} {
  raiderAiTick = (raiderAiTick + 1) | 0;
  let maxDetectionMeter = 0;
  const shots: RaiderShotEvent[] = [];
  const detectionArcs: RaiderDetectionArc[] = [];
  const speechEvents: RaiderSpeechEvent[] = [];
  const pEyeY = player.y + player.eyeHeight;

  let allCandidatePlayers: CharacterState[];
  if (extraPlayers.length > 0) {
    allCandidatePlayers = [player, ...extraPlayers];
  } else {
    _raiderSinglePlayer[0] = player;
    _raiderSinglePlayer.length = 1;
    allCandidatePlayers = _raiderSinglePlayer;
  }

  for (const r of raiders) {
    if (r.hitFlashTimer > 0) r.hitFlashTimer = Math.max(0, r.hitFlashTimer - dt);
    if (r.muzzleFlashTimer > 0) r.muzzleFlashTimer = Math.max(0, r.muzzleFlashTimer - dt);
    if (r.stumbleTimer > 0) {
      r.stumbleTimer = Math.max(0, r.stumbleTimer - dt);
      if (r.stumbleTimer <= 0) r.stumbleZone = 'none';
    }
    if (r.chatterCooldown > 0) r.chatterCooldown = Math.max(0, r.chatterCooldown - dt);

    if (!r.alive) {
      if (r.koTimer < 1) r.koTimer = Math.min(1, r.koTimer + dt * 2.1);
      r.deadAgeSec = (r.deadAgeSec ?? 0) + dt;
      raiderLastLosPlayer.delete(r.id);
      raiderLastLosInfId.delete(r.id);
      raiderLastLosInfVisible.delete(r.id);
      raiderLastLosNpcId.delete(r.id);
      raiderLastLosNpcVisible.delete(r.id);
      raiderIdleGroundCache.delete(r.id);
      continue;
    }

    if (r.fireCooldown > 0) r.fireCooldown = Math.max(0, r.fireCooldown - dt);
    if ((r.meleeSwingTimer ?? 0) > 0) r.meleeSwingTimer = Math.max(0, (r.meleeSwingTimer ?? 0) - dt);
    if ((r.reloadTimer ?? 0) > 0) {
      r.reloadTimer = Math.max(0, (r.reloadTimer ?? 0) - dt);
      if (r.reloadTimer === 0) r.roundsFired = 0;
    }
    if ((r.dodgeCooldown ?? 0) > 0) r.dodgeCooldown = Math.max(0, (r.dodgeCooldown ?? 0) - dt);
    if ((r.dodgeTimer ?? 0) > 0) r.dodgeTimer = Math.max(0, (r.dodgeTimer ?? 0) - dt);
    if (r.coverTimer > 0) {
      r.coverTimer = Math.max(0, r.coverTimer - dt);
      if (r.coverTimer <= 0) r.inCover = false;
    }

    let activePlayer = player;
    if (allCandidatePlayers.length > 1) {
      let bestPScore2 = Infinity;
      for (const cp of allCandidatePlayers) {
        if (!cp.bio.alive) continue;
        const cdx = cp.x - r.x;
        const cdz = cp.z - r.z;
        const invVis = 1 / Math.max(0.4, cp.stealthVisibility || 1);
        const eff2 = (cdx * cdx + cdz * cdz) * invVis * invVis;
        if (eff2 < bestPScore2) {
          bestPScore2 = eff2;
          activePlayer = cp;
        }
      }
    }

    const dxP = activePlayer.x - r.x;
    const dzP = activePlayer.z - r.z;
    const distP2 = dxP * dxP + dzP * dzP;
    const distP = Math.sqrt(distP2);
    const dyP = activePlayer.y + activePlayer.eyeHeight - (r.y + 1.52);

    // 1. Realistic Stealth Perception (<= 22m daylight FOV Cone + Close Proximity + Voxel LOS)
    // 10% of raiders are neutral until provoked — they ignore peaceful passersby!
    let hasClearLosPlayer = false;
    if (playerVulnerable && !r.neutralUntilProvoked && activePlayer.bio.alive && distP2 <= 484) {
      const fwdX = Math.sin(r.yaw);
      const fwdZ = Math.cos(r.yaw);
      const cosFov = distP > 0.05 ? (dxP * fwdX + dzP * fwdZ) / distP : 1;
      const proxRadius = activePlayer.stance === 'prone' ? 2.0 : activePlayer.stance === 'crouch' ? 2.8 : 4.0;
      const inFov = cosFov >= 0.48 || distP < proxRadius || (r.state === 'combat' && cosFov >= -0.2);

      if (inFov) {
        const shouldCastPlayerLos =
          r.state === 'combat' ||
          distP <= 6 ||
          ((r.id + raiderAiTick) & 1) === 0 ||
          !raiderLastLosPlayer.has(r.id);
        if (shouldCastPlayerLos) {
          const len = Math.sqrt(dxP * dxP + dyP * dyP + dzP * dzP) || 1;
          const losHit = world.raycast(
            r.x,
            r.y + 1.52,
            r.z,
            dxP / len,
            dyP / len,
            dzP / len,
            Math.max(0.2, distP - 0.35),
            true,
          );
          hasClearLosPlayer = !losHit;
          raiderLastLosPlayer.set(r.id, hasClearLosPlayer);
        } else {
          hasClearLosPlayer = raiderLastLosPlayer.get(r.id) ?? false;
        }
      } else {
        raiderLastLosPlayer.set(r.id, false);
      }

      if (hasClearLosPlayer) {
        const isMovingP = activePlayer.vx * activePlayer.vx + activePlayer.vz * activePlayer.vz > 0.1225;
        const rate = computeStealthDetectionRate({
          distM: distP,
          maxVisRangeM: 22 * Math.max(0.7, detectMult),
          cosFov,
          stance: activePlayer.stance,
          hasLos: true,
          isMoving: isMovingP,
          alreadyAlerted: r.state === 'combat',
        });
        r.detectionMeter = Math.max(0, Math.min(1, r.detectionMeter + rate * dt));
        if (r.detectionMeter >= 1.0) {
          r.state = 'combat';
          r.targetX = activePlayer.x;
          r.targetZ = activePlayer.z;
          r.alertTimer = 14;
          // Squad callout alerts nearby raiders in the same camp
          for (const mate of raiders) {
            if (!mate.alive || mate.id === r.id || mate.neutralUntilProvoked) continue;
            const mdx = mate.x - r.x;
            const mdz = mate.z - r.z;
            if (mdx * mdx + mdz * mdz < 256) {
              mate.detectionMeter = Math.max(mate.detectionMeter, 0.55);
              mate.targetX = activePlayer.x;
              mate.targetZ = activePlayer.z;
              mate.alertTimer = Math.max(mate.alertTimer, 10);
              if (mate.state === 'patrol' || mate.state === 'suspicious') mate.state = 'investigate';
            }
          }
        } else if (r.detectionMeter >= 0.3 && r.state === 'patrol') {
          r.state = 'suspicious';
          r.targetX = activePlayer.x;
          r.targetZ = activePlayer.z;
        }
      } else {
        r.detectionMeter = Math.max(0, r.detectionMeter - 0.32 * dt);
      }
    } else if (!playerVulnerable) {
      // Creative mode: raiders completely ignore the player
      r.detectionMeter = 0;
      raiderLastLosPlayer.set(r.id, false);
    } else {
      r.detectionMeter = Math.max(0, r.detectionMeter - 0.36 * dt);
      raiderLastLosPlayer.set(r.id, false);
    }

    // Relative bearing angle for Far Cry-style directional detection arc & spatial chatter
    const angleToRaider = Math.atan2(-(r.x - player.x), -(r.z - player.z));
    let relRad = angleToRaider - player.yaw;
    while (relRad > Math.PI) relRad -= Math.PI * 2;
    while (relRad < -Math.PI) relRad += Math.PI * 2;
    const bearingDeg = (relRad * 180) / Math.PI;

    if (playerVulnerable && distP < 28 && r.detectionMeter > 0.08) {
      detectionArcs.push({
        id: `raider_${r.id}`,
        bearingDeg,
        amount: r.detectionMeter,
        state: r.state === 'combat' || r.detectionMeter >= 0.92 ? 'alert' : 'suspicious',
        distanceM: Math.round(distP),
      });
    }
    if (distP < 26 && r.chatterCooldown <= 0) {
      const bank =
        r.state === 'combat'
          ? RAIDER_LINES_COMBAT
          : r.state === 'suspicious' || r.state === 'investigate'
            ? RAIDER_LINES_SUSPICIOUS
            : RAIDER_LINES_PATROL;
      const line = bank[Math.floor((r.id * 7 + Math.random() * bank.length) % bank.length)];
      speechEvents.push({
        raiderId: r.id,
        speaker: r.name,
        text: line,
        x: r.x,
        y: r.y + 1.65,
        z: r.z,
        distanceM: distP,
        bearingDeg,
      });
      r.chatterCooldown = r.state === 'combat' ? 4.8 + Math.random() * 3.2 : 8.5 + Math.random() * 6.5;
    }

    if (distP < 28 && r.detectionMeter > maxDetectionMeter) {
      maxDetectionMeter = r.detectionMeter;
    }

    if (r.alertTimer > 0) {
      r.alertTimer = Math.max(0, r.alertTimer - dt);
      if (r.alertTimer <= 0 && !hasClearLosPlayer) {
        r.state = 'patrol';
        r.inCover = false;
      }
    }

    // 2. Scan nearby Zombies & Armed Townsfolk for Mutual Faction Combat
    let nearestInf: InfectedEntity | null = null;
    let nearestInfDist2 = 576; // 24m^2
    for (const inf of infected) {
      if (!inf.alive) continue;
      const idx = inf.x - r.x;
      const idz = inf.z - r.z;
      const d2 = idx * idx + idz * idz;
      if (d2 <= nearestInfDist2) {
        nearestInfDist2 = d2;
        nearestInf = inf;
      }
    }
    let nearestInfDist = Infinity;
    if (nearestInf) {
      const candDist = Math.sqrt(nearestInfDist2);
      const cachedInfId = raiderLastLosInfId.get(r.id);
      const shouldCastInfLos =
        cachedInfId !== nearestInf.id ||
        candDist < 9.5 ||
        ((r.id + raiderAiTick) & 3) === 0;
      let infVisible: boolean;
      if (shouldCastInfLos) {
        const eyeY = r.y + 1.48;
        const tx = nearestInf.x - r.x;
        const ty = nearestInf.y + (nearestInf.archetype === 'crawler' ? 0.35 : 1.2) - eyeY;
        const tz = nearestInf.z - r.z;
        const len = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
        const blk = world.raycast(r.x, eyeY, r.z, tx / len, ty / len, tz / len, Math.max(0.2, candDist - 0.35), true);
        infVisible = !blk;
        raiderLastLosInfId.set(r.id, nearestInf.id);
        raiderLastLosInfVisible.set(r.id, infVisible);
      } else {
        infVisible = raiderLastLosInfVisible.get(r.id) ?? false;
      }
      if (infVisible) {
        nearestInfDist = candDist;
      } else {
        nearestInf = null;
      }
    } else {
      raiderLastLosInfId.delete(r.id);
      raiderLastLosInfVisible.delete(r.id);
    }

    let nearestNpc: RaiderNpcTarget | null = null;
    let nearestNpcDist2 = 576; // 24m^2
    for (const npc of npcs) {
      if ((npc as { alive?: boolean }).alive === false) continue;
      const ndx = npc.x - r.x;
      const ndz = npc.z - r.z;
      const d2 = ndx * ndx + ndz * ndz;
      if (d2 <= nearestNpcDist2) {
        nearestNpcDist2 = d2;
        nearestNpc = npc;
      }
    }
    let nearestNpcDist = Infinity;
    if (nearestNpc) {
      const candDist = Math.sqrt(nearestNpcDist2);
      const cachedNpcId = raiderLastLosNpcId.get(r.id);
      const shouldCastNpcLos =
        cachedNpcId !== nearestNpc.id ||
        candDist < 9.5 ||
        ((r.id + raiderAiTick) & 3) === 0;
      let npcVisible: boolean;
      if (shouldCastNpcLos) {
        const eyeY0 = r.y + 1.45;
        const ndx = nearestNpc.x - r.x;
        const dyN = nearestNpc.y + 1.25 - eyeY0;
        const ndz = nearestNpc.z - r.z;
        const lenN = Math.hypot(ndx, dyN, ndz) || 1;
        npcVisible = !world.raycast(r.x, eyeY0, r.z, ndx / lenN, dyN / lenN, ndz / lenN, Math.max(0.2, candDist - 0.3), false);
        raiderLastLosNpcId.set(r.id, nearestNpc.id);
        raiderLastLosNpcVisible.set(r.id, npcVisible);
      } else {
        npcVisible = raiderLastLosNpcVisible.get(r.id) ?? false;
      }
      if (!npcVisible) {
        nearestNpc = null;
      } else {
        nearestNpcDist = candDist;
      }
    } else {
      raiderLastLosNpcId.delete(r.id);
      raiderLastLosNpcVisible.delete(r.id);
    }

    // Target priority: zombie pushing close (< 9m) OR spotted player OR visible zombie/NPC
    let aimTargetKind: 'none' | 'player' | 'infected' | 'npc' = 'none';
    let aimX = r.targetX;
    let aimY = r.y + 1.25;
    let aimZ = r.targetZ;
    let aimDist = 999;

    if (nearestInf && (nearestInfDist < 9.5 || !hasClearLosPlayer || r.state !== 'combat')) {
      aimTargetKind = 'infected';
      aimX = nearestInf.x;
      aimY = nearestInf.y + (nearestInf.archetype === 'crawler' ? 0.35 : 1.18);
      aimZ = nearestInf.z;
      aimDist = nearestInfDist;
      r.state = 'combat';
      r.alertTimer = Math.max(r.alertTimer, 10);
    } else if (r.state === 'combat' && hasClearLosPlayer && playerVulnerable && activePlayer.bio.alive) {
      aimTargetKind = 'player';
      aimX = activePlayer.x;
      aimY = activePlayer.y + (activePlayer.stance === 'prone' ? 0.35 : activePlayer.stance === 'crouch' ? 0.92 : 1.22);
      aimZ = activePlayer.z;
      aimDist = distP;
    } else if (nearestNpc && nearestNpcDist < 22) {
      aimTargetKind = 'npc';
      aimX = nearestNpc.x;
      aimY = nearestNpc.y + 1.25;
      aimZ = nearestNpc.z;
      aimDist = nearestNpcDist;
      r.state = 'combat';
      r.alertTimer = Math.max(r.alertTimer, 10);
    }

    // 3. Realistic Aim Lag + Spread Cone Firing (Zero Aimbot!) + Cover Peek Cadence
    if (aimTargetKind !== 'none') {
      const targetYaw = Math.atan2(aimX - r.x, aimZ - r.z);
      let dy = targetYaw - r.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      r.yaw += dy * Math.min(1, dt * 4.6);
      const eyeY = r.y + 1.45;
      const tdx = aimX - r.x;
      const tdy = aimY - eyeY;
      const tdz = aimZ - r.z;
      const tLen = Math.hypot(tdx, tdy, tdz) || 1;
      const targetPitch = Math.asin(Math.max(-0.85, Math.min(0.85, tdy / tLen)));
      r.pitch = (r.pitch ?? 0) + (targetPitch - (r.pitch ?? 0)) * Math.min(1, dt * 6.0);

      const isDisarmed = Boolean(r.disarmedFlee) || r.weaponCode === 'none';
      const isMeleeRaider = !isDisarmed && (isRaiderMeleeRole(r.role) || (r.weaponCode ?? '').startsWith('melee_'));
      const wCode = isDisarmed
        ? 'none'
        : isMeleeRaider
          ? ((r.weaponCode ?? '').startsWith('melee_') ? r.weaponCode : RAIDER_ROLE_CONFIG[r.role]?.weaponCode ?? 'melee_bat')
          : (r.weaponCode || RAIDER_ROLE_CONFIG[r.role]?.weaponCode || 'wpn_akm_762');
      r.weaponCode = wCode;
      r.adsClose = !isDisarmed && !isMeleeRaider && !r.inCover && !r.isSwimming && r.stumbleTimer <= 0 && aimDist > 3.5 && aimDist < 34;

      // Check if player is actively aiming at this firearm raider -> trigger dodge or cover duck!
      let playerAimingAtRaider = false;
      if (aimTargetKind === 'player' && !isMeleeRaider && playerVulnerable) {
        const toRx = r.x - activePlayer.x;
        const toRz = r.z - activePlayer.z;
        const toRLen = Math.hypot(toRx, toRz) || 1;
        const pFwdX = -Math.sin(activePlayer.yaw);
        const pFwdZ = -Math.cos(activePlayer.yaw);
        const aimDot = (toRx * pFwdX + toRz * pFwdZ) / toRLen;
        if (aimDot >= 0.945 && aimDist < 36 && hasClearLosPlayer) {
          playerAimingAtRaider = true;
          if ((r.dodgeCooldown ?? 0) <= 0 && r.stumbleTimer <= 0) {
            r.strafeDir = Math.random() < 0.5 ? -1 : 1;
            if (Math.random() < 0.45 && r.role !== 'shotgunner') {
              r.inCover = true;
              r.coverTimer = 0.75 + Math.random() * 0.65;
            } else {
              r.dodgeTimer = 0.65 + Math.random() * 0.4;
              r.inCover = false;
            }
            r.dodgeCooldown = 1.6 + Math.random() * 1.4;
          }
        }
      }

      if (r.isSwimming) {
        r.muzzleFlashTimer = 0;
        r.aimDelayTimer = 0;
        r.burstLeft = 0;
        r.inCover = false;
      }

      if (isDisarmed) {
        r.muzzleFlashTimer = 0;
        r.aimDelayTimer = 0;
        r.burstLeft = 0;
        r.inCover = false;
      } else if (isMeleeRaider) {
        r.inCover = false;
        if (!r.isSwimming && r.stumbleTimer <= 0 && r.fireCooldown <= 0 && aimDist < 2.0 && Math.abs(dy) < 0.9 && Math.abs(aimY - eyeY) <= 1.65) {
          r.meleeSwingTimer = 0.34;
          r.fireCooldown = 0.92 + Math.random() * 0.3;
          const mDmg = Math.max(4, Math.round(10 * damageMult * (1 - Math.min(0.65, armorDamageReduction))));
          if (aimTargetKind === 'player') {
            const zone: HitZoneId = Math.random() < 0.35 ? 'leftArm' : 'thorax';
            const blocked = Boolean(playerBlockingMelee);
            const appliedDmg = blocked ? Math.max(1, Math.round(mDmg * 0.35)) : mDmg;
            applyPlayerTrauma(activePlayer, zone, appliedDmg, blocked ? 0.04 : 0.22, 0);
            shots.push({
              fromX: r.x, fromY: eyeY, fromZ: r.z,
              toX: aimX, toY: aimY, toZ: aimZ,
              hitPlayer: true, victimChar: activePlayer, damage: appliedDmg, zone, raiderName: r.name, isMelee: true, blocked,
            });
          } else if (aimTargetKind === 'infected' && nearestInf) {
            const allowGore = isGoreCapableWeapon({ weaponCode: wCode, damage: mDmg });
            const zRes = applyInfectedBallisticHit(nearestInf, 'torso', 650, 1, tdx / tLen, tdz / tLen, r.x, r.z, infected, allowGore);
            shots.push({
              fromX: r.x, fromY: eyeY, fromZ: r.z,
              toX: aimX, toY: aimY, toZ: aimZ,
              hitPlayer: false, hitInfectedId: nearestInf.id, killedInfectedId: zRes.killed ? nearestInf.id : undefined, damage: Math.round(zRes.damageDealt), raiderName: r.name, isMelee: true,
            });
          } else if (aimTargetKind === 'npc' && nearestNpc) {
            const mutableNpc = nearestNpc as { hp?: number; alive?: boolean; hitFlashTimer?: number };
            if (typeof mutableNpc.hp === 'number' && mutableNpc.alive !== false) {
              mutableNpc.hp = Math.max(0, mutableNpc.hp - mDmg);
              mutableNpc.hitFlashTimer = 0.14;
              const killed = mutableNpc.hp <= 0;
              if (killed) mutableNpc.alive = false;
              shots.push({
                fromX: r.x, fromY: eyeY, fromZ: r.z,
                toX: aimX, toY: aimY, toZ: aimZ,
                hitPlayer: false, hitNpcId: nearestNpc.id, killedNpcId: killed ? nearestNpc.id : undefined, damage: mDmg, raiderName: r.name, isMelee: true,
              });
            }
          }
        }
      } else {
        const wStats = getWeaponFireRateStats(wCode);
        const isShotgun = wStats.pellets > 1;
        const wBurstMax = wStats.burstMax;
        // Strictly enforce real weapon RPM/interval (never shoot faster than held weapon!)
        const wShotDelay = wStats.shotIntervalSec;
        const wBaseDmg = wStats.baseDmg;
        const wSpread = wStats.spreadRad;
        const wPenClass = wStats.penClass;
        const wPellets = wStats.pellets;
        const wEnergyJ = wStats.energyJ;

        if (!r.isSwimming && (r.reloadTimer ?? 0) <= 0 && !r.inCover && r.stumbleTimer <= 0 && r.fireCooldown <= 0 && aimDist < wStats.maxRangeM && Math.abs(dy) < 0.42) {
        // Brief readable aim telegraph before opening burst
        if (r.burstLeft <= 0 && (r.aimDelayTimer ?? 0) <= 0) {
          r.aimDelayTimer = r.role === 'sniper' ? 0.55 : r.role === 'lever' ? 0.36 : 0.22;
        } else if ((r.aimDelayTimer ?? 0) > 0) {
          r.aimDelayTimer = Math.max(0, (r.aimDelayTimer ?? 0) - dt);
        }
        if ((r.aimDelayTimer ?? 0) <= 0) {
          r.muzzleFlashTimer = 0.08;
          if (r.burstLeft <= 0) r.burstLeft = wBurstMax;
          r.burstLeft -= 1;
          r.roundsFired = (r.roundsFired ?? 0) + 1;

          const magLimit = Math.max(1, Math.min(wStats.magSize, isShotgun ? 6 : r.role === 'sniper' ? 5 : r.role === 'lever' ? 5 : 18));
          if (r.roundsFired >= magLimit) {
            r.reloadTimer = wStats.reloadSec;
            r.inCover = true;
            r.coverTimer = r.reloadTimer;
            r.fireCooldown = r.reloadTimer;
          } else if (r.burstLeft === 0) {
            r.inCover = true;
            r.coverTimer = Math.max(wShotDelay, (r.role === 'sniper' ? 1.8 : r.role === 'lever' ? 1.2 : 1.35) + Math.random() * 0.75);
            r.fireCooldown = r.coverTimer;
          } else {
            // Strictly >= actual weapon shot interval!
            r.fireCooldown = Math.max(wShotDelay, wShotDelay * (1 + Math.random() * 0.22));
          }

          const targetSpeed = aimTargetKind === 'player' ? Math.hypot(activePlayer.vx ?? 0, activePlayer.vz ?? 0) : 0.8;
          const shooterSpeed = Math.hypot(r.vx ?? 0, r.vz ?? 0);
          const aimStance: 'stand' | 'crouch' | 'prone' = aimTargetKind === 'player' ? activePlayer.stance : 'stand';

          for (let pel = 0; pel < wPellets; pel++) {
            const err = computeRaiderAimError({
              distM: aimDist,
              baseSpreadRad: wSpread,
              targetSpeedMs: targetSpeed,
              targetStance: aimStance,
              shooterSuppressed: playerAimingAtRaider || (r.dodgeTimer ?? 0) > 0,
              shooterStumbling: r.stumbleTimer > 0,
              shooterMoving: shooterSpeed > 1.0,
              shooterRole: r.role,
              consecutiveShots: Math.max(0, wBurstMax - r.burstLeft),
            });
            const yawErr = err.yawErrRad;
            const pitchErr = err.pitchErrRad;

            const baseAng = r.yaw + yawErr;
            const flatCos = Math.cos(Math.asin(Math.max(-0.9, Math.min(0.9, tdy / tLen))) + pitchErr);
            const rayX = Math.sin(baseAng) * flatCos;
            const rayY = Math.max(-0.85, Math.min(0.85, tdy / tLen + pitchErr));
            const rayZ = Math.cos(baseAng) * flatCos;
            const rNorm = Math.hypot(rayX, rayY, rayZ) || 1;
            const dirX = rayX / rNorm;
            const dirY = rayY / rNorm;
            const dirZ = rayZ / rNorm;

            const voxStop = world.raycast(r.x, eyeY, r.z, dirX, dirY, dirZ, aimDist + 4, false);
            const maxFlight = voxStop ? voxStop.distanceM : aimDist + 4;

            let endX = r.x + dirX * maxFlight;
            let endY = eyeY + dirY * maxFlight;
            let endZ = r.z + dirZ * maxFlight;
            let hitPlayer = false;
            let dmg = 0;
            let hitZone: HitZoneId | undefined;
            let hitInfectedId: number | undefined;
            let killedInfectedId: number | undefined;
            let hitNpcId: string | undefined;
            let killedNpcId: string | undefined;

            if (aimTargetKind === 'player' && maxFlight >= aimDist - 0.25) {
              const cx = r.x + dirX * aimDist;
              const cy = eyeY + dirY * aimDist;
              const cz = r.z + dirZ * aimDist;
              const horizErr = Math.hypot(cx - activePlayer.x, cz - activePlayer.z);
              const capRadius = activePlayer.stance === 'prone' ? 0.34 : 0.32;
              if (horizErr <= capRadius && cy >= activePlayer.y && cy <= activePlayer.y + activePlayer.eyeHeight + 0.22) {
                hitPlayer = true;
                endX = cx; endY = cy; endZ = cz;
                const zones: HitZoneId[] =
                  cy >= activePlayer.y + activePlayer.eyeHeight - 0.14
                    ? ['head', 'thorax']
                    : ['thorax', 'abdomen', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
                hitZone = zones[Math.floor(Math.random() * zones.length)];
                const zoneScale = hitZone === 'head' ? 1.5 : hitZone === 'thorax' ? 1.0 : 0.72;
                dmg = Math.max(2, Math.round(wBaseDmg * zoneScale * damageMult * (1 - Math.min(0.68, armorDamageReduction))));
                applyPlayerTrauma(activePlayer, hitZone, dmg, isShotgun ? 0.14 : 0.22, 0);
              }
            } else if (aimTargetKind === 'infected' && nearestInf && nearestInf.alive && maxFlight >= nearestInfDist - 0.25) {
              const cx = r.x + dirX * nearestInfDist;
              const cy = eyeY + dirY * nearestInfDist;
              const cz = r.z + dirZ * nearestInfDist;
              const infH = nearestInf.archetype === 'crawler' ? 0.65 : 1.8;
              const headY = nearestInf.archetype === 'crawler' ? 0.42 : 1.35;
              const idx = cx - nearestInf.x;
              const idz = cz - nearestInf.z;
              if (idx * idx + idz * idz <= 0.1764 && cy >= nearestInf.y && cy <= nearestInf.y + infH) {
                const allowGore = isGoreCapableWeapon({ weaponCode: wCode, kineticEnergyJ: wEnergyJ });
                const zRes = applyInfectedBallisticHit(nearestInf, cy - nearestInf.y > headY ? 'head' : 'torso', wEnergyJ, wPenClass, dirX, dirZ, r.x, r.z, infected, allowGore);
                hitInfectedId = nearestInf.id;
                dmg = Math.round(zRes.damageDealt);
                if (zRes.killed) killedInfectedId = nearestInf.id;
                endX = cx; endY = cy; endZ = cz;
              }
            } else if (aimTargetKind === 'npc' && nearestNpc && maxFlight >= nearestNpcDist - 0.25) {
              const cx = r.x + dirX * nearestNpcDist;
              const cy = eyeY + dirY * nearestNpcDist;
              const cz = r.z + dirZ * nearestNpcDist;
              const ndx = cx - nearestNpc.x;
              const ndz = cz - nearestNpc.z;
              if (ndx * ndx + ndz * ndz <= 0.1764 && cy >= nearestNpc.y && cy <= nearestNpc.y + 1.8) {
                const mutableNpc = nearestNpc as { hp?: number; alive?: boolean; hitFlashTimer?: number };
                if (typeof mutableNpc.hp === 'number' && mutableNpc.alive !== false) {
                  dmg = Math.round(wBaseDmg * damageMult);
                  mutableNpc.hp = Math.max(0, mutableNpc.hp - dmg);
                  mutableNpc.hitFlashTimer = 0.14;
                  hitNpcId = nearestNpc.id;
                  if (mutableNpc.hp <= 0) {
                    mutableNpc.alive = false;
                    killedNpcId = nearestNpc.id;
                  }
                }
                endX = cx; endY = cy; endZ = cz;
              }
            }

            shots.push({
              fromX: r.x, fromY: eyeY, fromZ: r.z,
              toX: endX, toY: endY, toZ: endZ,
              hitPlayer,
              victimChar: hitPlayer ? activePlayer : undefined,
              hitInfectedId,
              killedInfectedId,
              hitNpcId,
              killedNpcId,
              damage: dmg,
              zone: hitZone,
              raiderName: r.name,
            });
          }
        }
      }
      }
    }

    // 4. Movement: Stumble pause, Melee Charge, Dodge-Strafe when aimed at, Cover Peek, Backpedal Kiting & 2.5D A* Pathfinding
    const isMeleeRaiderMove = isRaiderMeleeRole(r.role) || (r.weaponCode ?? '').startsWith('melee_');
    // Compute smart tactical mode across wander / aggro / stealth / defend
    let alliesNearby = 0;
    for (let oi = 0; oi < raiders.length; oi++) {
      const other = raiders[oi];
      if (other !== r && other.alive && Math.hypot(other.x - r.x, other.z - r.z) < 22) alliesNearby++;
    }
    const nearHomeAnchor = Math.hypot(r.x - r.homeX, r.z - r.homeZ) < 18;
    const isGuardRaider = r.role === 'sniper' || r.role === 'lever' || r.role === 'rifle';
    r.tacticalMode = selectHumanTacticalMode({
      hpRatio: r.maxHp > 0 ? r.hp / r.maxHp : 1,
      hasThreat: r.state === 'combat' && aimTargetKind !== 'none',
      canSeeThreat: r.state === 'combat' && (hasClearLosPlayer || aimTargetKind !== 'player'),
      alertLevel: r.detectionMeter / 100,
      threatMemorySec: r.alertTimer,
      distToThreatM: aimDist,
      preferredRangeM: r.role === 'sniper' ? 28 : r.role === 'shotgunner' ? 7 : 15,
      aggression: isMeleeRaiderMove ? 0.96 : r.role === 'shotgunner' ? 0.88 : r.role === 'sniper' ? 0.58 : 0.72,
      hasRangedWeapon: !isMeleeRaiderMove,
      alliesNearby,
      enemiesNearby: (aimTargetKind !== 'none' ? 1 : 0) + (nearestInf && nearestInfDist < 22 ? 1 : 0),
      nearDefendAnchor: nearHomeAnchor,
      isGuardRole: isGuardRaider,
      hasSoundSuspicion: r.state === 'suspicious' || r.state === 'investigate',
      inCover: r.inCover,
      stealthTrait: ((r.id * 37) % 100) / 100,
    });
    const tacPosture = getHumanTacticalPosture(r.tacticalMode, r.inCover);
    if (r.tacticalMode === 'stealth' && !r.isSwimming && r.stumbleTimer <= 0 && !isMeleeRaiderMove) {
      r.inCover = true;
    }

    let moveSpeed = 1.2;
    if (r.stumbleTimer > 0) {
      moveSpeed = 0;
    } else if (!isMeleeRaiderMove && nearestInf && nearestInfDist < 8.0) {
      const awayYaw = Math.atan2(r.x - nearestInf.x, r.z - nearestInf.z);
      r.targetX = r.x + Math.sin(awayYaw) * 5.0;
      r.targetZ = r.z + Math.cos(awayYaw) * 5.0;
      r.inCover = false;
      moveSpeed = 2.55;
    } else if (r.state === 'patrol') {
      r.patrolTimer -= dt;
      if (r.patrolTimer <= 0) {
        r.patrolTimer = 3.5 + Math.random() * 4.5;
        const ang = Math.random() * Math.PI * 2;
        const rad = 2.5 + Math.random() * 6.5;
        r.targetX = r.homeX + Math.cos(ang) * rad;
        r.targetZ = r.homeZ + Math.sin(ang) * rad;
      }
      moveSpeed = 1.15 * tacPosture.speedMult;
    } else if (r.state === 'suspicious') {
      moveSpeed = 0.4 * tacPosture.speedMult;
      const lookYaw = Math.atan2(r.targetX - r.x, r.targetZ - r.z);
      const rawDy = lookYaw - r.yaw;
      const dy = Number.isFinite(rawDy) ? Math.atan2(Math.sin(rawDy), Math.cos(rawDy)) : 0;
      r.yaw = (Number.isFinite(r.yaw) ? r.yaw : 0) + dy * Math.min(1, dt * 4.5);
    } else if (r.state === 'investigate') {
      const invDist = Math.hypot(r.targetX - r.x, r.targetZ - r.z);
      if (invDist <= 0.65) {
        moveSpeed = 0.0;
        r.yaw = (Number.isFinite(r.yaw) ? r.yaw : 0) + Math.sin(raiderAiTick * 0.07 + r.id) * dt * 1.6;
        r.alertTimer = Math.max(0, r.alertTimer - dt * 1.8);
      } else {
        moveSpeed = 2.15 * tacPosture.speedMult;
      }
    } else if (r.state === 'combat') {
      if (r.disarmedFlee && aimTargetKind !== 'none') {
        // Shooting arm hit: tuck weapon away and sprint intelligently for distant cover!
        const awayAng = Math.atan2(r.x - aimX, r.z - aimZ);
        const fleeCover = findNearestCoverPoint(world, r.x + Math.sin(awayAng) * 6.0, r.y, r.z + Math.cos(awayAng) * 6.0, aimX, aimZ, Math.max(7.5, tacPosture.coverSeekRadiusM));
        r.targetX = fleeCover ? fleeCover.x : r.x + Math.sin(awayAng) * 14.0;
        r.targetZ = fleeCover ? fleeCover.z : r.z + Math.cos(awayAng) * 14.0;
        r.inCover = false;
        r.adsClose = false;
        moveSpeed = 3.65;
      } else if (isMeleeRaiderMove && aimTargetKind !== 'none') {
        // Melee raiders aggressively sprint/charge straight at their aggro'd target!
        r.targetX = aimX;
        r.targetZ = aimZ;
        moveSpeed = aimDist > 1.65 ? 3.65 : 0.9;
      } else if ((r.dodgeTimer ?? 0) > 0 && aimTargetKind !== 'none') {
        // Swift lateral dodge away from player's line of aim
        const perpX = Math.cos(r.yaw) * r.strafeDir;
        const perpZ = -Math.sin(r.yaw) * r.strafeDir;
        r.targetX = r.x + perpX * 4.2;
        r.targetZ = r.z + perpZ * 4.2;
        moveSpeed = 3.05;
      } else if (r.inCover) {
        const coverSpot = aimTargetKind !== 'none'
          ? findNearestCoverPoint(world, r.x, r.y, r.z, aimX, aimZ, tacPosture.coverSeekRadiusM)
          : null;
        if (coverSpot) {
          r.targetX = coverSpot.x;
          r.targetZ = coverSpot.z;
          moveSpeed = 2.05 * tacPosture.speedMult;
        } else {
          // Shift flank side dynamically so raiders don't stay glued to one firing lane
          if (r.coverTimer < 0.35 && Math.random() < dt * 2.5) {
            r.strafeDir = (r.strafeDir >= 0 ? -1 : 1);
          }
          const perpX = Math.cos(r.yaw) * r.strafeDir;
          const perpZ = -Math.sin(r.yaw) * r.strafeDir;
          r.targetX = r.x + perpX * 3.0;
          r.targetZ = r.z + perpZ * 3.0;
          moveSpeed = 1.35 * tacPosture.speedMult;
        }
      } else if (aimTargetKind !== 'none' && aimDist < (r.role === 'sniper' ? 38 : 22) && aimDist > 7.5) {
        // Smart flanking & periodic cover seeking when wounded or defending
        if ((r.hp < r.maxHp * 0.55 || r.tacticalMode === 'defend') && Math.random() < dt * (r.tacticalMode === 'defend' ? 1.4 : 0.9)) {
          const coverSpot = findNearestCoverPoint(world, r.x, r.y, r.z, aimX, aimZ, tacPosture.coverSeekRadiusM);
          if (coverSpot) {
            r.inCover = true;
            r.coverTimer = 1.6 + Math.random() * 1.2;
            r.targetX = coverSpot.x;
            r.targetZ = coverSpot.z;
          }
        }
        const perpX = Math.cos(r.yaw) * r.strafeDir;
        const perpZ = -Math.sin(r.yaw) * r.strafeDir;
        r.targetX = r.x + perpX * 3.4;
        r.targetZ = r.z + perpZ * 3.4;
        if (Math.random() < dt * 0.55) r.strafeDir *= -1;
        moveSpeed = 1.95;
      } else if (aimTargetKind !== 'none' && aimDist <= 7.5) {
        const backAng = Math.atan2(r.x - aimX, r.z - aimZ);
        r.targetX = r.x + Math.sin(backAng) * 4.2;
        r.targetZ = r.z + Math.cos(backAng) * 4.2;
        moveSpeed = 2.15;
      } else {
        moveSpeed = 2.45;
      }
    }

    // Leg wounds enforce visible slower limping movement speed
    if (moveSpeed > 0 && (r.woundedLeg === 'left' || r.woundedLeg === 'right')) {
      moveSpeed *= 0.54;
    }

    if (!playerVulnerable && aimTargetKind === 'none' && r.state !== 'patrol') {
      r.state = 'patrol';
      r.inCover = false;
      r.alertTimer = 0;
    }

    // Raider-to-raider separation so raiders don't stack
    let sepX = 0;
    let sepZ = 0;
    for (let j = 0; j < raiders.length; j++) {
      const other = raiders[j];
      if (other.id === r.id || !other.alive || Math.abs(other.y - r.y) > 1.7) continue;
      const sx = r.x - other.x;
      const sz = r.z - other.z;
      const sd2 = sx * sx + sz * sz;
      if (sd2 > 0.0001 && sd2 < 1.0) {
        const sd = Math.sqrt(sd2);
        const push = (1.0 - sd);
        sepX += (sx / sd) * push * 0.55;
        sepZ += (sz / sd) * push * 0.55;
      }
    }

    const raiderRadius = 0.21;
    const tx = r.targetX - r.x;
    const tz = r.targetZ - r.z;
    const tDist = Math.hypot(tx, tz);
    const applyRaiderIdleGravity = () => {
      if (world.hasColumnGenerator && !world.isColumnGenerated(Math.floor(r.x / 8), Math.floor(r.z / 8))) {
        raiderIdleGroundCache.delete(r.id);
        r.vy = 0;
        return;
      }
      const pDistSq = (r.x - activePlayer.x) ** 2 + (r.z - activePlayer.z) ** 2;
      let cached = raiderIdleGroundCache.get(r.id);
      if (!cached || pDistSq <= 1600 || ((r.id + raiderAiTick) & 3) === 0) {
        const floorY = world.getSupportFloorY(r.x, r.y + 0.06, r.z, raiderRadius * 0.75, 0.54, true);
        const waterY = world.getWaterSurfaceY(r.x, r.y + 0.45, r.z, 2.8, true);
        cached = { floorY, waterY };
        raiderIdleGroundCache.set(r.id, cached);
      }
      const inW = cached.waterY > 0 && cached.waterY - cached.floorY > 0.62;
      r.isSwimming = inW;
      if (!inW || (r.vy ?? 0) <= 0.25) {
        resolveEntityVerticalMove(r, inW ? Math.max(cached.floorY, cached.waterY - 0.94) : cached.floorY, 0.54, inW, dt);
      } else {
        // Preserve mid-jump arc when leaping out of water
        resolveEntityVerticalMove(r, cached.floorY + 0.5, 0.54, false, dt);
      }
    };
    if (tDist > 0.65 && moveSpeed > 0.45) {
      const trapState = sharedRaiderTrappedRegister.get(r.id);
      if (trapState?.trapped && trapState.relaxTimerSec > 0) {
        sharedRaiderTrappedRegister.update(r.id, r.x, r.z, false, false, dt, 2.7);
        r.vx = 0;
        r.vz = 0;
        applyRaiderIdleGravity();
        continue;
      }
      const effSpeed = trapState?.trapped ? Math.min(moveSpeed, 0.78) : moveSpeed;
      const wp = trapState?.trapped
        ? { x: r.targetX, z: r.targetZ }
        : sharedRaiderPathCache.getNextWaypoint(r.id, world, r.x, r.y, r.z, r.targetX, r.targetZ, dt, {
            radius: raiderRadius,
            height: 1.72,
            maxStepM: 0.54,
            maxJumpM: 1.08,
            maxDropM: 3.6,
            allowWater: true,
            avoidSludge: true,
            maxExpansions: r.state === 'combat' ? 140 : 90,
            maxRadiusM: 15,
          });
      const wpDx = wp.x - r.x;
      const wpDz = wp.z - r.z;
      const wpLen = Math.hypot(wpDx, wpDz) || 1;
      const baseAng = trapState?.trapped
        ? trapState.paceAngleRad
        : Math.atan2(wpDx / wpLen + sepX * 0.3, wpDz / wpLen + sepZ * 0.3);
      // Open closed pine doors directly in a raider's path
      const doorFeetVy = Math.max(0, Math.floor((r.y + 0.25) / VOXEL_SIZE));
      const doorVx = Math.floor((r.x + Math.sin(baseAng) * 0.72) / VOXEL_SIZE);
      const doorVz = Math.floor((r.z + Math.cos(baseAng) * 0.72) / VOXEL_SIZE);
      for (let dvy = 0; dvy <= 2; dvy++) {
        if (world.getBlock(doorVx, doorFeetVy + dvy, doorVz) === BLOCK_IDS.PINE_DOOR_PANEL) {
          world.setBlock(doorVx, doorFeetVy + dvy, doorVz, BLOCK_IDS.AIR);
        }
      }
      let moved = false;
      const curWaterY = world.getWaterSurfaceY(r.x, r.y + 0.45, r.z, 2.8, true);
      const curInWater = Boolean(r.isSwimming) || (curWaterY > 0 && curWaterY - r.y > -0.25);
      const isRisingFromWater = curInWater && (r.vy ?? 0) > 0.15;
      for (const off of RAIDER_STEER_ANGLES) {
        const ang = baseAng + off;
        const sinA = Math.sin(ang);
        const cosA = Math.cos(ang);
        const nx = r.x + sinA * effSpeed * dt;
        const nz = r.z + cosA * effSpeed * dt;
        if (world.hasColumnGenerator && !world.isColumnGenerated(Math.floor(nx / 8), Math.floor(nz / 8))) continue;
        let floorY = world.getSupportFloorY(nx, r.y + 0.14, nz, raiderRadius * 0.75, (curInWater || isRisingFromWater) ? 1.72 : 1.08, true);
        const solidFloor = floorY;
        const waterY = world.getWaterSurfaceY(nx, r.y + 0.45, nz, 2.8, true);
        const inWater = waterY > 0 && waterY - solidFloor > 0.62;
        if (inWater) {
          const swimFloor = waterY - 0.74;
          if (swimFloor > floorY) floorY = swimFloor;
        }
        const climb = floorY - r.y;
        const drop = r.y - floorY;
        const exitingWater = (curInWater || isRisingFromWater) && !inWater;
        const maxAllowedClimb = exitingWater ? 1.72 : 1.08;
        if (climb > maxAllowedClimb || (drop > 3.6 && !inWater)) continue;
        const destCheckY = climb > 0.54 ? floorY + 0.03 : Math.max(r.y, floorY) + 0.03;
        if (!world.collidesBox(nx, destCheckY, nz, raiderRadius, 1.72)) {
          const waterSpd = inWater ? effSpeed * 0.64 : effSpeed;
          const vRes = resolveEntityVerticalMove(r, floorY, 0.54, curInWater && !exitingWater ? true : (inWater && !isRisingFromWater), dt);
          if (exitingWater && vRes.jumping) {
            // Keep climbing/swimming state until feet clear bank top
            r.isSwimming = r.y < floorY - 0.18;
          } else {
            r.isSwimming = inWater;
          }
          if (vRes.horizontalAllowed) {
            r.x = r.x + sinA * waterSpd * dt;
            r.z = r.z + cosA * waterSpd * dt;
            r.vx = sinA * waterSpd;
            r.vz = cosA * waterSpd;
          } else if (!vRes.jumping) {
            r.vx = 0;
            r.vz = 0;
          }
          if (r.state !== 'combat') {
            const rawDy = ang - r.yaw;
            const dy = Number.isFinite(rawDy) ? Math.atan2(Math.sin(rawDy), Math.cos(rawDy)) : 0;
            r.yaw = (Number.isFinite(r.yaw) ? r.yaw : 0) + dy * Math.min(1, dt * 6.5);
          }
          r.stridePhase += (vRes.horizontalAllowed ? waterSpd : waterSpd * 0.3) * dt * (inWater ? 3.4 : 2.4);
          moved = vRes.horizontalAllowed || Boolean(vRes.jumping);
          break;
        }
      }
      const trRes = sharedRaiderTrappedRegister.update(r.id, r.x, r.z, true, moved, dt, 2.7);
      if (!moved || (trRes.trapped && trRes.relax)) {
        r.vx = 0;
        r.vz = 0;
        r.strafeDir *= -1;
        sharedRaiderPathCache.clear(r.id);
        if (!trRes.trapped && r.state === 'patrol') r.patrolTimer = 0.2;
        applyRaiderIdleGravity();
      }
    } else {
      sharedRaiderTrappedRegister.update(r.id, r.x, r.z, false, false, dt, 2.7);
      r.vx = 0;
      r.vz = 0;
      applyRaiderIdleGravity();
    }
  }

  return { maxDetectionMeter, shots, detectionArcs, speechEvents };
}
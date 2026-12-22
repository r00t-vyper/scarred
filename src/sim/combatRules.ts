/**
 * Pure Gameplay Rules for Combat Polish, Gore Gating, Shove, Hold-to-Eat,
 * Dynamic Weapon Pools, AI Aim Overshoot/Undershoot, and Decal/Corpse TTL.
 *
 * Zero Three.js or DOM dependencies so simulation, MP server, and unit tests
 * share a single source of truth.
 */

import type { InventorySlotItem } from './inventory';
import { getCatalogItemByCode } from './catalog';

// ── 1. Gore Capability Gating ────────────────────────────────────────────────

export interface GoreCapabilityInput {
  weaponCode?: string;
  meleeId?: string;
  isExplosive?: boolean;
  heavyCleave?: boolean;
  kineticEnergyJ?: number;
  damage?: number;
}

const GORE_CAPABLE_MELEE_IDS: ReadonlySet<string> = new Set([
  'fire_axe',
  'hatchet',
  'wood_axe',
  'axe',
  'machete',
  'sledgehammer',
  'chainsaw',
  'pickaxe',
  'shovel',
  'crowbar',
  'katana',
  'cleaver',
  'greatsword',
]);

const LIGHT_NON_GORE_WEAPONS: ReadonlySet<string> = new Set([
  'wpn_slingshot',
  'wpn_hunting_bow',
  'wpn_9mm_pistol',
  'wpn_22_pistol',
  'wpn_mp5_smg',
  'wpn_uzi_smg',
  'wpn_mac10_smg',
  'wpn_pipe_smg',
  'wpn_vector_45_smg',
  'wpn_ump45_smg',
  'wpn_glock19',
  'wpn_1911_45',
  'wpn_makarov_9mm',
  'wpn_walther_ppk',
  'wpn_38_snub',
  'wpn_revolver_22',
]);

/**
 * Determines whether a hit/kill comes from a weapon physically capable of
 * severing limbs or blasting gore gibs. Normal blood splatters always remain
 * enabled regardless of this check.
 */
export function isGoreCapableWeapon(input: GoreCapabilityInput): boolean {
  if (input.isExplosive) return true;

  if (input.meleeId) {
    const m = input.meleeId.toLowerCase();
    if (m === 'empty_hand' || m === 'fists' || m === 'stick' || m === 'bat' || m === 'pipe' || m === 'wrench' || m === 'hammer' || m === 'knife' || m === 'handsaw') {
      return false;
    }
    if (GORE_CAPABLE_MELEE_IDS.has(m)) {
      if (m === 'crowbar' || m === 'shovel' || m === 'pickaxe') {
        return Boolean(input.heavyCleave || (input.damage ?? 0) >= 34);
      }
      return true;
    }
    return false;
  }

  const code = (input.weaponCode ?? '').toLowerCase();
  if (!code || code === 'empty_hand') return false;
  if (code.startsWith('melee_')) {
    return isGoreCapableWeapon({
      meleeId: code.slice('melee_'.length),
      heavyCleave: input.heavyCleave,
      damage: input.damage,
    });
  }
  if (LIGHT_NON_GORE_WEAPONS.has(code)) return false;

  // High-power classes always capable of dismemberment/gore
  if (
    code.includes('12ga') ||
    code.includes('shotgun') ||
    code.includes('trench') ||
    code.includes('ksg') ||
    code.includes('benelli') ||
    code.includes('sniper') ||
    code.includes('m24') ||
    code.includes('barrett') ||
    code.includes('50bmg') ||
    code.includes('3006') ||
    code.includes('308') ||
    code.includes('300') ||
    code.includes('762') ||
    code.includes('3030') ||
    code.includes('4570') ||
    code.includes('44') ||
    code.includes('357') ||
    code.includes('scar') ||
    code.includes('fal') ||
    code.includes('m14') ||
    code.includes('akm') ||
    code.includes('mosin') ||
    code.includes('dmr')
  ) {
    return true;
  }

  // Fallback on catalog or kinetic energy threshold (>= 1150J ~ rifle/heavy round)
  if ((input.kineticEnergyJ ?? 0) >= 1150) return true;
  const cat = getCatalogItemByCode(code);
  if (cat?.firearm) {
    const f = cat.firearm;
    const cal = (f.caliber ?? '').toLowerCase();
    if (cal.includes('12ga') || cal.includes('20ga') || cal.includes('.308') || cal.includes('.30-06') || cal.includes('.300') || cal.includes('7.62') || cal.includes('.50') || cal.includes('.44') || cal.includes('.357') || cal.includes('45-70')) {
      return true;
    }
    const muzzleJ = 0.5 * ((f.bulletMassG ?? 8) / 1000) * (f.muzzleVelocityMs ?? 400) ** 2;
    return muzzleJ >= 1150;
  }
  return false;
}

export type GoreTargetKind = 'infected' | 'raider' | 'npc' | 'wildlife';

export interface LimbDismembermentInput extends GoreCapabilityInput {
  targetKind: GoreTargetKind;
  isCorpse: boolean;
  /** Accumulated kinetic/melee hits already landed on this specific limb. */
  priorLimbHits?: number;
  /** Whether this shot/swing actually killed the target. */
  isKill?: boolean;
  /** Approximate target size/toughness scale (e.g. deer ~1.0, bear ~1.65, hare ~0.55). */
  toughnessScale?: number;
}

export interface LimbDismembermentResult {
  allowed: boolean;
  severed: boolean;
  nextLimbHits: number;
  hitsRequired: number;
}

/**
 * Shared dismemberment gate across zombies, raiders, town NPCs, survivors, and wildlife.
 * Rotting zombies lose limbs readily on heavy strikes; living humans (raiders/NPCs) and
 * tough wildlife require stronger rounds/heavy cleaves or repeated hits to the same limb.
 */
export function evaluateLimbDismemberment(input: LimbDismembermentInput): LimbDismembermentResult {
  const capable = isGoreCapableWeapon(input);
  const prior = Math.max(0, Math.floor(input.priorLimbHits ?? 0));
  if (!capable) {
    return { allowed: false, severed: false, nextLimbHits: prior, hitsRequired: 99 };
  }

  const size = Math.max(0.45, Math.min(2.2, input.toughnessScale ?? 1.0));
  const keJ = input.kineticEnergyJ ?? 0;
  const dmg = input.damage ?? 0;
  const isOverkill =
    Boolean(input.isExplosive) ||
    keJ >= 2600 ||
    (input.weaponCode ?? '').toLowerCase().includes('50bmg') ||
    (input.weaponCode ?? '').toLowerCase().includes('barrett') ||
    (input.weaponCode ?? '').toLowerCase().includes('12ga') ||
    (input.weaponCode ?? '').toLowerCase().includes('shotgun') ||
    (input.meleeId ?? '').toLowerCase() === 'chainsaw' ||
    (input.meleeId ?? '').toLowerCase() === 'sledgehammer';

  const baseHitsRequired =
    input.targetKind === 'infected'
      ? 1
      : input.targetKind === 'raider' || input.targetKind === 'npc'
        ? input.isCorpse ? 2 : 3
        : input.isCorpse ? Math.max(1, Math.round(1.6 * size)) : Math.max(2, Math.round(2.4 * size));

  // Heavy shotguns, .50 BMG, explosives, chainsaw, and heavy axe cleaves punch through resistance faster
  const hitWeight = input.isExplosive
    ? 4
    : isOverkill
      ? (input.targetKind === 'infected' ? 2 : input.isCorpse ? 2 : 2)
      : input.heavyCleave || dmg >= 48 || keJ >= 1900
        ? 2
        : 1;

  const nextLimbHits = prior + hitWeight;
  const canSeverNow = Boolean(
    nextLimbHits >= baseHitsRequired ||
      (input.isKill && input.targetKind === 'infected') ||
      (input.isKill && input.targetKind !== 'infected' && (input.isExplosive || keJ >= 3200 || (input.heavyCleave && dmg >= 55))),
  );

  return {
    allowed: true,
    severed: canSeverNow,
    nextLimbHits,
    hitsRequired: baseHitsRequired,
  };
}

// ── 2. L4D2-Style Weapon Shove / Knockback ───────────────────────────────────

export const SHOVE_CONFIG = {
  reachM: 2.65,
  cosHalfAngle: 0.53, // ~58 degree half-angle cone
  cooldownSec: 0.78,
  animDurationSec: 0.34,
  staminaCost: 11,
  baseKnockbackMs: 5.1,
  heavyKnockbackMs: 5.9,
  upwardHopMs: 1.05,
  staggerDurationSec: 0.95,
  chipDamage: 2,
} as const;

export function isTargetInShoveCone(
  originX: number,
  originY: number,
  originZ: number,
  fwdX: number,
  fwdZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  reachM: number = SHOVE_CONFIG.reachM,
): { inCone: boolean; dist: number; dirX: number; dirZ: number } {
  const dx = targetX - originX;
  const dz = targetZ - originZ;
  const dy = Math.abs(targetY - originY);
  const dist = Math.hypot(dx, dz);
  if (dist < 0.01 || dist > reachM || dy > 1.75) {
    return { inCone: false, dist, dirX: fwdX, dirZ: fwdZ };
  }
  const fLen = Math.hypot(fwdX, fwdZ) || 1;
  const nfx = fwdX / fLen;
  const nfz = fwdZ / fLen;
  const ndx = dx / dist;
  const ndz = dz / dist;
  const dot = nfx * ndx + nfz * ndz;
  return {
    inCone: dot >= SHOVE_CONFIG.cosHalfAngle || dist <= 0.85,
    dist,
    dirX: ndx,
    dirZ: ndz,
  };
}

export function computeShoveImpulse(
  distM: number,
  hasTwoHandWeapon: boolean,
  targetMassScale = 1.0,
): { horizSpeedMs: number; upSpeedMs: number; staggerSec: number; damage: number } {
  const falloff = Math.max(0.58, 1 - (distM / (SHOVE_CONFIG.reachM + 0.5)) * 0.42);
  const base = hasTwoHandWeapon ? SHOVE_CONFIG.heavyKnockbackMs : SHOVE_CONFIG.baseKnockbackMs;
  const invMass = 1 / Math.max(0.6, Math.min(2.2, targetMassScale));
  return {
    horizSpeedMs: base * falloff * invMass,
    upSpeedMs: SHOVE_CONFIG.upwardHopMs * falloff * invMass,
    staggerSec: SHOVE_CONFIG.staggerDurationSec * Math.max(0.7, falloff),
    damage: SHOVE_CONFIG.chipDamage,
  };
}

// ── 3. Hold-to-Eat Consumable Mechanics ──────────────────────────────────────

const DRINK_EFFECT_KEYS: ReadonlySet<string> = new Set([
  'water_bottle',
  'dirty_water',
  'clean_water',
  'soda',
  'coffee',
  'tea',
  'canteen',
  'broth',
  'juice',
  'milk',
  'murky_water',
  'creek_water',
]);

export function isEquippableFoodItem(item: InventorySlotItem | null | undefined): boolean {
  if (!item || item.quantity <= 0) return false;
  if (item.effectKind === 'empty_can' || item.effectKind === 'empty_bottle' || item.effectKind === 'apple_spoiled') {
    return false;
  }
  if (item.foodItemKey && item.foodDoneness) return true;
  if (item.category === 'food') return true;
  const ek = item.effectKind ?? '';
  if (
    ek &&
    (DRINK_EFFECT_KEYS.has(ek) ||
      ek.includes('apple') ||
      ek.includes('berry') ||
      ek.includes('meat') ||
      ek.includes('jerky') ||
      ek.includes('ration') ||
      ek.includes('can_') ||
      ek.includes('bread') ||
      ek.includes('soup') ||
      ek.includes('stew') ||
      ek.includes('corn') ||
      ek.includes('beans') ||
      ek.includes('venison') ||
      ek.includes('fish') ||
      ek.includes('mushroom') ||
      ek.includes('snack') ||
      ek.includes('candy') ||
      ek.includes('cracker') ||
      ek.includes('food'))
  ) {
    return true;
  }
  return false;
}

export function getConsumeDurationSec(item: InventorySlotItem | null | undefined): number {
  if (!item) return 1.8;
  const ek = (item.effectKind ?? '').toLowerCase();
  const fk = (item.foodItemKey ?? '').toLowerCase();
  const name = (item.name ?? '').toLowerCase();
  if (DRINK_EFFECT_KEYS.has(ek) || fk.includes('water') || name.includes('water') || name.includes('tea') || name.includes('coffee') || name.includes('soda') || name.includes('broth')) {
    return 1.35;
  }
  if (name.includes('stew') || name.includes('soup') || name.includes('steak') || name.includes('roast') || name.includes('ration')) {
    return 2.15;
  }
  return 1.75;
}

export interface EatProgressStep {
  elapsedSec: number;
  progress01: number;
  completed: boolean;
  cancelled: boolean;
}

export function stepEatProgress(
  elapsedSec: number,
  durationSec: number,
  dt: number,
  holdingTrigger: boolean,
  canEat: boolean,
): EatProgressStep {
  if (!holdingTrigger || !canEat) {
    return {
      elapsedSec: 0,
      progress01: 0,
      completed: false,
      cancelled: elapsedSec > 0,
    };
  }
  const dur = Math.max(0.4, durationSec);
  const next = elapsedSec + Math.max(0, dt);
  if (next >= dur) {
    return { elapsedSec: dur, progress01: 1, completed: true, cancelled: false };
  }
  return { elapsedSec: next, progress01: next / dur, completed: false, cancelled: false };
}

// ── 4. Decal & Corpse Cleanup TTL ────────────────────────────────────────────

export const BLOOD_DECAL_TTL_SEC = 55;
export const TIRE_DECAL_TTL_SEC = 42;
export const CORPSE_TTL_SEC = 75;
export const MAX_CORPSES = 24;

export function computeDecalFadeScale(ageSec: number, maxAgeSec: number): number {
  if (ageSec >= maxAgeSec) return 0;
  if (ageSec <= 0) return 1;
  const fadeStart = maxAgeSec * 0.72;
  if (ageSec <= fadeStart) return 1;
  const t = (ageSec - fadeStart) / Math.max(0.01, maxAgeSec - fadeStart);
  return Math.max(0, Math.min(1, 1 - t));
}

export function shouldPruneCorpse(
  ageSec: number,
  activeDeadCount: number,
  maxCorpses: number = MAX_CORPSES,
  ttlSec: number = CORPSE_TTL_SEC,
): boolean {
  if (ageSec >= ttlSec) return true;
  if (activeDeadCount > maxCorpses && ageSec >= 12) return true;
  return false;
}

// ── 5. Rarity-Weighted Dynamic Weapon Selection & Fire-Rate Lookup ───────────

export interface WeightedWeaponEntry {
  code: string;
  weight: number; // Higher = more common; rare weapons have low weight (e.g. 0.25..1.0)
}

export function pickWeightedWeapon(
  pool: readonly WeightedWeaponEntry[],
  rng: () => number = Math.random,
  fallback = 'wpn_9mm_pistol',
): string {
  if (pool.length === 0) return fallback;
  let total = 0;
  for (let i = 0; i < pool.length; i++) total += Math.max(0.01, pool[i].weight);
  let r = Math.max(0, Math.min(0.999999, rng())) * total;
  for (let i = 0; i < pool.length; i++) {
    r -= Math.max(0.01, pool[i].weight);
    if (r <= 0) return pool[i].code;
  }
  return pool[pool.length - 1].code;
}

export interface WeaponFireRateStats {
  rpm: number;
  shotIntervalSec: number;
  burstMax: number;
  baseDmg: number;
  spreadRad: number;
  pellets: number;
  penClass: number;
  energyJ: number;
  magSize: number;
  reloadSec: number;
  maxRangeM: number;
}

export function getWeaponFireRateStats(weaponCode: string): WeaponFireRateStats {
  const code = (weaponCode || 'wpn_9mm_pistol').toLowerCase();
  const cat = getCatalogItemByCode(code);
  const f = cat?.firearm;
  const isShotgun = code.includes('12ga') || code.includes('shotgun') || code.includes('trench') || code.includes('ksg') || code.includes('benelli') || code.includes('dbl') || code.includes('pump');
  const isSniper = code.includes('sniper') || code.includes('m24') || code.includes('barrett') || code.includes('50bmg') || code.includes('mosin') || code.includes('300_mag') || code.includes('700_270');
  const isSmg = code.includes('smg') || code.includes('mp5') || code.includes('uzi') || code.includes('vector') || code.includes('ump') || code.includes('mac10') || code.includes('p90');
  const isPistol = code.includes('pistol') || code.includes('9mm') || code.includes('revolver') || code.includes('357') || code.includes('44') || code.includes('glock') || code.includes('1911') || code.includes('makarov') || code.includes('22');
  const isLeverOrBolt = code.includes('lever') || code.includes('bolt') || code.includes('3030') || code.includes('3006') || f?.action === 'bolt' || f?.action === 'lever';

  // Honor actual catalog RPM strictly so AI NEVER shoots faster than its weapon!
  const fallbackRpm = isSniper ? 42 : isShotgun ? 72 : isLeverOrBolt ? 65 : isSmg ? 620 : isPistol ? 290 : 480;
  const rpm = Math.max(25, Math.min(1150, f?.rpm ?? fallbackRpm));
  const shotIntervalSec = 60 / rpm;

  const burstMax = isSniper || isShotgun || isLeverOrBolt ? 1 : isSmg ? 4 : isPistol ? 2 : 3;
  const baseDmg = isSniper ? 26 : isShotgun ? 6.5 : isLeverOrBolt ? 18 : isSmg ? 8.5 : isPistol ? 10 : 12.5;
  const spreadRad = isSniper ? 0.028 : isShotgun ? 0.135 : isLeverOrBolt ? 0.048 : isSmg ? 0.095 : isPistol ? 0.072 : 0.068;
  const pellets = isShotgun ? 4 : 1;
  const penClass = isSniper || isLeverOrBolt || code.includes('akm') || code.includes('ar15') || code.includes('308') || code.includes('762') ? 2 : 1;
  const energyJ = isSniper ? 3200 : isLeverOrBolt ? 2050 : isShotgun ? 680 : isSmg ? 560 : isPistol ? 480 : 1380;
  const magSize = Math.max(1, f?.magCapacity ?? (isSniper ? 5 : isShotgun ? 5 : isLeverOrBolt ? 5 : isSmg ? 24 : isPistol ? 10 : 20));
  const reloadSec = Math.max(1.2, isShotgun ? 2.6 : isSniper ? 2.7 : isLeverOrBolt ? 2.4 : isSmg ? 2.0 : isPistol ? 1.65 : 2.15);
  const maxRangeM = isShotgun ? 16 : isSniper ? 54 : isLeverOrBolt ? 38 : isPistol ? 22 : isSmg ? 24 : 34;

  return {
    rpm,
    shotIntervalSec,
    burstMax,
    baseDmg,
    spreadRad,
    pellets,
    penClass,
    energyJ,
    magSize,
    reloadSec,
    maxRangeM,
  };
}

// ── 6. Dynamic Raider Overshoot / Undershoot Aim Error ───────────────────────

export interface AimErrorInput {
  distM: number;
  baseSpreadRad: number;
  targetSpeedMs: number;
  targetStance: 'stand' | 'crouch' | 'prone';
  shooterSuppressed: boolean;
  shooterStumbling: boolean;
  shooterMoving: boolean;
  shooterRole: string;
  consecutiveShots: number;
  rng?: () => number;
}

export interface AimErrorResult {
  yawErrRad: number;
  pitchErrRad: number;
  biasKind: 'overshoot' | 'undershoot' | 'on_target';
}

/**
 * Dynamically decides whether a shooter overshoots, undershoots, or hits near
 * target based on distance, target movement, suppression, recoil build-up,
 * shooter stance/movement, and role skill.
 */
export function computeRaiderAimError(input: AimErrorInput): AimErrorResult {
  const rng = input.rng ?? Math.random;
  const distFactor = Math.min(1.65, 0.35 + input.distM / 28);
  const moveFactor = 1 + Math.min(0.85, input.targetSpeedMs / 6.0);
  const stanceFactor = input.targetStance === 'prone' ? 1.48 : input.targetStance === 'crouch' ? 1.22 : 1.0;
  const stressFactor = (input.shooterSuppressed ? 1.55 : 1.0) * (input.shooterStumbling ? 1.7 : 1.0) * (input.shooterMoving ? 1.22 : 1.0);
  const skillMult = input.shooterRole === 'sniper' ? 0.52 : input.shooterRole === 'lever' ? 0.72 : input.shooterRole === 'smg' ? 1.18 : 1.0;
  const recoilClimb = Math.min(0.06, Math.max(0, input.consecutiveShots) * 0.011);

  const effectiveSpread = input.baseSpreadRad * distFactor * moveFactor * stanceFactor * stressFactor * skillMult;

  // Situation-driven probability of overshoot vs undershoot vs dialed-in shot
  const missChance = Math.min(0.78, 0.22 + (distFactor - 0.35) * 0.18 + (input.shooterSuppressed ? 0.24 : 0) + (input.targetSpeedMs > 3.2 ? 0.14 : 0) - (input.shooterRole === 'sniper' ? 0.18 : 0));
  const roll = rng();

  if (roll < missChance * 0.52) {
    // Overshoot: high/wide ahead of recoil climb
    const dir = rng() < 0.5 ? -1 : 1;
    return {
      yawErrRad: dir * effectiveSpread * (0.75 + rng() * 0.9),
      pitchErrRad: (effectiveSpread * (0.45 + rng() * 0.75)) + recoilClimb,
      biasKind: 'overshoot',
    };
  }
  if (roll < missChance) {
    // Undershoot: low/short (common on hasty first shots or suppressed fire)
    const dir = rng() < 0.5 ? -1 : 1;
    return {
      yawErrRad: dir * effectiveSpread * (0.65 + rng() * 0.85),
      pitchErrRad: -(effectiveSpread * (0.42 + rng() * 0.7)),
      biasKind: 'undershoot',
    };
  }
  return {
    yawErrRad: (rng() - 0.5) * effectiveSpread * 1.15,
    pitchErrRad: (rng() - 0.5) * effectiveSpread * 0.85 + recoilClimb * 0.4,
    biasKind: 'on_target',
  };
}

/**
 * VOXEL SURVIVAL — SYSTEMS SPEC v0.9 Core Pure Modules
 *
 * Covers:
 * - §1 Tree/bush/climbable fence/watchtower bolt-cutter parameters
 * - §3 Scrip currency wallet (0..99,999) & exact reference buy/sell price table with ±15% stock drift
 * - §4 Noise radius model with wall occlusion, witness pipeline (110° cone, 24m, 0.8s confirm, 5s alarm)
 * - §5 NPC archetypes, rats & snakes stats
 * - §6 Six factions, -1000..+1000 reputation scale, & decayed weighted mean Team Join Gate
 * - §7 7-block Hex Territory lattice & 64-bit packed cell word
 */

export const NOISE_RADIUS_BLOCKS = {
  crouch_walk: 1,
  walk: 4,
  gate_swing: 7,
  silenced_gunshot: 9,
  sprint: 12,
  bolt_cutters: 18,
  engine: 30,
  gunshot: 45,
  car_alarm: 55,
  explosion: 90,
} as const;

export type NoiseActionKind = keyof typeof NOISE_RADIUS_BLOCKS;

/**
 * §4.1 Computes effective noise hearing radius after wall occlusion (each wall block halves radius).
 */
export function computeEffectiveNoiseRadius(action: NoiseActionKind, wallBlocksBetween: number): number {
  const base = NOISE_RADIUS_BLOCKS[action];
  const walls = Math.max(0, Math.floor(wallBlocksBetween));
  return base * Math.pow(0.5, walls);
}

export interface WitnessState {
  phase: 'unaware' | 'alert' | 'confirmed' | 'alarm_raised' | 'silenced';
  suspicion: number; // 0..100
  confirmTimerSec: number; // confirms at 0.8s
  alarmCountdownSec: number; // raises town alarm at 5.0s unless silenced
}

export function createWitnessState(): WitnessState {
  return {
    phase: 'unaware',
    suspicion: 0,
    confirmTimerSec: 0,
    alarmCountdownSec: 5.0,
  };
}

export function isInsideWitnessCone(
  npcX: number,
  npcZ: number,
  npcYaw: number,
  targetX: number,
  targetZ: number,
  crouching = false,
  wallBlocksBetween = 0,
): boolean {
  const dx = targetX - npcX;
  const dz = targetZ - npcZ;
  const dist = Math.hypot(dx, dz);
  const maxRange = crouching ? 12 : 24;
  if (dist > maxRange || wallBlocksBetween > 0) return false;
  if (dist < 0.01) return true;
  const fwdX = -Math.sin(npcYaw);
  const fwdZ = -Math.cos(npcYaw);
  const dot = (dx * fwdX + dz * fwdZ) / dist;
  // 110° total cone -> ±55° half angle
  return dot >= Math.cos((55 * Math.PI) / 180);
}

export function stepWitnessPipeline(
  w: WitnessState,
  dt: number,
  seesCrime: boolean,
  heardNoise: boolean,
  targetAlive: boolean,
): WitnessState {
  if (!targetAlive) {
    return { ...w, phase: 'silenced' };
  }
  const safeDt = Math.max(0, dt);
  if (w.phase === 'alarm_raised' || w.phase === 'silenced') return w;

  if (w.phase === 'unaware') {
    if (seesCrime || heardNoise) {
      w.phase = 'alert';
      w.confirmTimerSec = 0;
      w.suspicion = Math.min(100, w.suspicion + (seesCrime ? 45 : 22));
    }
    return w;
  }

  if (w.phase === 'alert') {
    if (seesCrime) {
      w.confirmTimerSec += safeDt;
      w.suspicion = Math.min(100, w.suspicion + safeDt * 60);
      if (w.confirmTimerSec >= 0.8) {
        w.phase = 'confirmed';
        w.alarmCountdownSec = 5.0;
      }
    } else if (!heardNoise) {
      w.confirmTimerSec = Math.max(0, w.confirmTimerSec - safeDt * 0.5);
      w.suspicion = Math.max(0, w.suspicion - safeDt * 10);
      if (w.suspicion <= 0) w.phase = 'unaware';
    }
    return w;
  }

  if (w.phase === 'confirmed') {
    w.alarmCountdownSec = Math.max(0, w.alarmCountdownSec - safeDt);
    if (w.alarmCountdownSec <= 0) {
      w.phase = 'alarm_raised';
    }
  }
  return w;
}

// ============================================================================
// §3 Scrip Economy & Reference Price Table
// ============================================================================

export const MAX_SCRIP_WALLET = 99_999;

export function clampScripWallet(value: number): number {
  return Math.max(0, Math.min(MAX_SCRIP_WALLET, Math.round(value)));
}

export interface PriceTableEntry {
  itemId: string;
  label: string;
  buy: number;
  sell: number | null; // null = non-resellable (e.g. fuel)
}

export const SCRIP_PRICE_TABLE: Readonly<Record<string, PriceTableEntry>> = {
  bread: { itemId: 'bread', label: 'Bread', buy: 6, sell: 2 },
  bandage: { itemId: 'bandage', label: 'Bandage', buy: 12, sell: 4 },
  repair_kit: { itemId: 'repair_kit', label: 'Repair kit', buy: 80, sell: 32 },
  jerry_can: { itemId: 'jerry_can', label: 'Jerry can', buy: 30, sell: 12 },
  fuel_liter: { itemId: 'fuel_liter', label: 'Fuel (1 L)', buy: 9, sell: null },
  moped_tire: { itemId: 'moped_tire', label: 'Moped tire', buy: 45, sell: 18 },
  ammo_9mm_12: { itemId: 'ammo_9mm_12', label: 'Ammo (9mm ×12)', buy: 25, sell: 10 },
  pistol: { itemId: 'pistol', label: 'Pistol', buy: 260, sell: 104 },
  rifle: { itemId: 'rifle', label: 'Rifle', buy: 850, sell: 340 },
  silencer: { itemId: 'silencer', label: 'Silencer', buy: 400, sell: 160 },
  bolt_cutters: { itemId: 'bolt_cutters', label: 'Bolt cutters', buy: 120, sell: 48 },
  armband_blank: { itemId: 'armband_blank', label: 'Armband blank', buy: 15, sell: 6 },
  flag_canvas: { itemId: 'flag_canvas', label: 'Flag canvas', buy: 60, sell: 24 },
  team_charter: { itemId: 'team_charter', label: 'Team charter', buy: 200, sell: 80 },
};

/**
 * Applies ±15% town stock drift while enforcing floor/ceiling bounds so nothing becomes a money printer.
 */
export function resolveDriftedPrice(
  itemId: string,
  side: 'buy' | 'sell',
  stockDriftNeg1ToPos1 = 0,
): number | null {
  const entry = SCRIP_PRICE_TABLE[itemId];
  if (!entry) return null;
  const base = side === 'buy' ? entry.buy : entry.sell;
  if (base === null) return null;
  const drift = Math.max(-1, Math.min(1, stockDriftNeg1ToPos1)) * 0.15;
  const price = Math.max(1, Math.round(base * (1 + drift)));
  if (side === 'sell') {
    const minBuy = Math.max(1, Math.round(entry.buy * 0.85));
    return Math.min(price, Math.max(1, minBuy - 1));
  }
  return price;
}

// ============================================================================
// §6 Six Factions, -1000..+1000 Reputation Scale & Decayed Team Join Gate
// ============================================================================

export type FactionId =
  | 'town_watch'
  | 'scrappers'
  | 'marsh_union'
  | 'cinder_pact'
  | 'rail_co'
  | 'hollow';

export interface FactionDef {
  id: FactionId;
  name: string;
  homeBiome: string;
  paletteHex: number;
}

export const FACTIONS: readonly FactionDef[] = [
  { id: 'town_watch', name: 'Town Watch', homeBiome: 'flat_grass', paletteHex: 0x3b5978 },
  { id: 'scrappers', name: 'Scrappers', homeBiome: 'ruins', paletteHex: 0x8f6b3a },
  { id: 'marsh_union', name: 'Marsh Union', homeBiome: 'river', paletteHex: 0x3a6b52 },
  { id: 'cinder_pact', name: 'Cinder Pact', homeBiome: 'scrub_ash', paletteHex: 0x9c3828 },
  { id: 'rail_co', name: 'Rail Co.', homeBiome: 'highway', paletteHex: 0x5c5346 },
  { id: 'hollow', name: 'Hollow', homeBiome: 'caves', paletteHex: 0x4b3f5e },
];

export type FactionStandingState = 'Allied' | 'Friendly' | 'Neutral' | 'Hostile' | 'Hunted';

export const FACTION_REP_DELTAS = {
  murder_witnessed: -80,
  murder_unwitnessed_discovered: -25,
  theft: -15,
  quest: 40,
  tithe: 10,
  defend_town_zombies: 35,
  defend_town_raiders: 60,
} as const;

export function clampFactionRep(value: number): number {
  return Math.max(-1000, Math.min(1000, Math.round(value)));
}

export function getFactionStandingState(rep: number): FactionStandingState {
  const r = clampFactionRep(rep);
  if (r >= 600) return 'Allied';
  if (r >= 200) return 'Friendly';
  if (r >= -199) return 'Neutral';
  if (r >= -599) return 'Hostile';
  return 'Hunted';
}

export interface TeamMemberRepSample {
  memberId: string;
  memberName: string;
  rep: number;
  weeksSinceJoin: number;
}

/**
 * §6.4 Decayed weighted mean team standing:
 * R_{team,f} = sum(w_i * R_{i,f}) / sum(w_i), w_i = 0.6^(t_i)
 * Newer members exert stronger influence; older sins fade gradually.
 */
export function computeDecayedTeamStanding(members: ReadonlyArray<TeamMemberRepSample>): number {
  if (members.length === 0) return 0;
  let num = 0;
  let den = 0;
  for (const m of members) {
    const t = Math.max(0, m.weeksSinceJoin);
    const w = Math.pow(0.6, t);
    num += w * clampFactionRep(m.rep);
    den += w;
  }
  if (den <= 1e-9) return 0;
  return clampFactionRep(num / den);
}

// ============================================================================
// §7 Hex Territory Lattice (7-block cell) & 64-bit Packed Word
// ============================================================================

export const HEX_CELL_BLOCKS = 7;

export interface HexTerritoryCell {
  ownerId: number; // 0..15 (0 = unclaimed)
  level: number; // 0..15
  claimStrength: number; // 0..255
  biomeMatch: boolean;
  contested: boolean;
}

export function packHexTerritoryWord(cell: HexTerritoryCell): bigint {
  const owner = BigInt(Math.max(0, Math.min(15, Math.floor(cell.ownerId))));
  const level = BigInt(Math.max(0, Math.min(15, Math.floor(cell.level))));
  const strength = BigInt(Math.max(0, Math.min(255, Math.floor(cell.claimStrength))));
  const biome = cell.biomeMatch ? 1n : 0n;
  const contested = cell.contested ? 1n : 0n;
  return owner | (level << 4n) | (strength << 8n) | (biome << 16n) | (contested << 17n);
}

export function unpackHexTerritoryWord(word: bigint): HexTerritoryCell {
  return {
    ownerId: Number(word & 0xfn),
    level: Number((word >> 4n) & 0xfn),
    claimStrength: Number((word >> 8n) & 0xffn),
    biomeMatch: ((word >> 16n) & 1n) === 1n,
    contested: ((word >> 17n) & 1n) === 1n,
  };
}

export function worldBlockToHexCoord(bx: number, bz: number): { q: number; r: number } {
  const size = HEX_CELL_BLOCKS;
  const qf = ((Math.sqrt(3) / 3) * bx - (1 / 3) * bz) / size;
  const rf = ((2 / 3) * bz) / size;
  const sf = -qf - rf;

  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);
  const dq = Math.abs(q - qf);
  const dr = Math.abs(r - rf);
  const ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q, r };
}

// ============================================================================
// §1 & §3.4 & §5 Spec Reference Constants
// ============================================================================

export const CLIMB_FENCE_SPEED_BPS = 1.1;
export const CLIMB_LADDER_SPEED_BPS = 2.2;
export const FENCE_MANTLE_STAGGER_SEC = 0.4;
export const BARBED_WIRE_CLIMB_DMG = 2;
export const BOLT_CUTTER_COST_SCRIP = 120;
export const BOLT_CUTTER_USES = 12;
export const BOLT_CUTTER_HOLD_SEC = 2.0;

export const JERRY_CAN_CAPACITY_L = 10;
export const MOPED_TANK_L = 6;
export const MOPED_BLOCKS_PER_L = 90;
export const FUEL_POUR_SEC_PER_L = 3.0;

export const SPEC_BUSH_TYPES = ['berry', 'thorn', 'fern', 'reed', 'dead_scrub', 'bramble'] as const;
export const SPEC_NPC_ARCHETYPES = [
  'vendor',
  'guard',
  'mechanic',
  'farmer',
  'courier',
  'drunk',
  'kid',
  'elder',
  'officer',
] as const;

export const CRITTERS_SPEC = {
  rat: { sizeBlocks: 0.5, minHp: 2, maxHp: 4, infectionRollPct: 2, drop: 'filth' },
  snake: { sizeBlocks: 1.0, hp: 8, venomDamage: 6, lungeSec: 0.25, drops: ['venom_sac', 'hide'] },
} as const;

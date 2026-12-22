/**
 * Grounded 3-Faction Infinite Lore, Subfaction, Reputation, Outpost & Side-Quest Simulation
 *
 * Pure deterministic simulation module (no Three.js / DOM dependencies):
 * - 3 consistent lore-grounded core factions (never randomized per world) plus hostile Raiders
 * - Deterministic regional subfactions across the infinite map (>= 260m spacing)
 * - Inter-faction relation matrix with gradual escalation / de-escalation
 * - Witness & rumor propagation across subfactions when witnesses escape alive
 * - Multiplayer team reputation averaging with bounded sway on new member join
 * - Faction power levels (Lv.1..10) grown by roving scavenger/exploration squads
 * - Outpost takeover blueprints (barbed-wire road approaches, guards, HQ desk leader & armory key)
 * - Grounded, non-repetitive side-quest contracts with persuasion/charisma bypass options
 */

import { clampFactionRep, type FactionId } from './voxelSystemsV09';
import { getBarterModifiers } from './progression';

export type CoreFactionId =
  | 'ironward_compact'
  | 'basin_directorate'
  | 'ashroad_freeholders';

export interface CoreFactionDef {
  id: CoreFactionId;
  name: string;
  shortName: string;
  mindset: string;
  baseArchetype: 'town' | 'military_compound' | 'salvage_outpost';
  paletteHex: number;
  paletteCss: string;
  secondaryCss: string;
  legacyIds: readonly FactionId[];
  merchantRole: string;
}

export const CORE_FACTIONS: readonly CoreFactionDef[] = [
  {
    id: 'ironward_compact',
    name: 'Ironward Civic Compact',
    shortName: 'Ironward',
    mindset: 'Keep water pumps running, ration grain fairly, and shoot looters before they reach Main Street.',
    baseArchetype: 'town',
    paletteHex: 0x3b6382,
    paletteCss: '#3b6382',
    secondaryCss: '#b9c6d1',
    legacyIds: ['town_watch', 'marsh_union'],
    merchantRole: 'Supply Clerk',
  },
  {
    id: 'basin_directorate',
    name: 'Basin Redoubt Directorate',
    shortName: 'Directorate',
    mindset: 'Hold the highways, tax fuel convoys, and maintain chain of command behind razor wire.',
    baseArchetype: 'military_compound',
    paletteHex: 0x625243,
    paletteCss: '#625243',
    secondaryCss: '#b59f83',
    legacyIds: ['rail_co', 'cinder_pact'],
    merchantRole: 'Quartermaster',
  },
  {
    id: 'ashroad_freeholders',
    name: 'Ashroad Freeholders',
    shortName: 'Freeholders',
    mindset: 'Claim dead iron before anyone else does, trade straight, and keep nobody’s ledger.',
    baseArchetype: 'salvage_outpost',
    paletteHex: 0x8a6a38,
    paletteCss: '#8a6a38',
    secondaryCss: '#d1b57a',
    legacyIds: ['scrappers', 'hollow'],
    merchantRole: 'Yard Broker',
  },
];

export const CORE_FACTION_BY_ID: Record<CoreFactionId, CoreFactionDef> = {
  ironward_compact: CORE_FACTIONS[0],
  basin_directorate: CORE_FACTIONS[1],
  ashroad_freeholders: CORE_FACTIONS[2],
};

export function mapLegacyFactionToCore(factionId: FactionId): CoreFactionId {
  if (factionId === 'rail_co' || factionId === 'cinder_pact') return 'basin_directorate';
  if (factionId === 'scrappers' || factionId === 'hollow') return 'ashroad_freeholders';
  return 'ironward_compact';
}

export function getCoreFactionColorCss(id: CoreFactionId): string {
  return CORE_FACTION_BY_ID[id].paletteCss;
}

export interface SubfactionRecord {
  id: string;
  coreFactionId: CoreFactionId;
  name: string;
  regionCode: string;
  anchorX: number;
  anchorZ: number;
  rep: number; // -1000..+1000 local standing
  powerLevel: number; // 1..10
  discovered: boolean;
  takenOver: boolean;
  leaderAlive: boolean;
  armoryUnlocked: boolean;
  rumorAlertSec: number;
  lastIncidentDay: number;
}

export interface ScavengerGroupState {
  id: string;
  coreFactionId: CoreFactionId;
  subfactionId: string;
  x: number;
  z: number;
  foodCollected: number;
  gearCollected: number;
  scrapCollected: number;
  status: 'outbound' | 'scavenging' | 'returning';
}

export type FactionQuestKind =
  | 'recon_cache'
  | 'supply_run'
  | 'broker_truce'
  | 'salvage_ledger'
  | 'roadblock_sweep'
  | 'courier_dispatch'
  | 'leader_bounty';

export interface FactionQuestContract {
  id: string;
  kind: FactionQuestKind;
  coreFactionId: CoreFactionId;
  subfactionId: string;
  targetFactionId?: CoreFactionId;
  title: string;
  briefing: string;
  objectiveLabel: string;
  rewardDollars: number;
  rewardRep: number;
  persuasionDc?: number;
  persuasionOptionLabel?: string;
  status: 'available' | 'active' | 'completed' | 'failed';
}

export interface OutpostBlueprint {
  outpostId: string;
  subfactionId: string;
  coreFactionId: CoreFactionId;
  archetype: CoreFactionDef['baseArchetype'];
  centerX: number;
  centerZ: number;
  radiusM: number;
  barbedWireApproaches: Array<{ x: number; z: number; yaw: number }>;
  guardPosts: Array<{ x: number; z: number; role: 'gate_guard' | 'watch_sentry' | 'hq_guard' }>;
  hqOffice: {
    x: number;
    z: number;
    leaderName: string;
    armoryKeyItemId: string;
  };
  armoryTier: number;
}

export interface ArmoryLootEntry {
  itemCode: string;
  label: string;
  qty: number;
}

export interface FactionLoreState {
  seed: number;
  /** Player personal standing per core faction (-1000..+1000) */
  coreRep: Record<CoreFactionId, number>;
  /** Power level 1..10 per core faction */
  powerLevels: Record<CoreFactionId, number>;
  /** XP progress toward next power level */
  powerProgress: Record<CoreFactionId, number>;
  /** Inter-faction standing matrix (-1000..+1000) */
  relations: Record<CoreFactionId, Record<CoreFactionId, number>>;
  /** Discovered/seeded infinite regional subfactions */
  subfactions: Map<string, SubfactionRecord>;
  /** Active roving scavenger/exploration squads */
  scavengerGroups: ScavengerGroupState[];
  /** Generated grounded side quests */
  activeQuests: FactionQuestContract[];
  /** Armory keys looted from defeated outpost leaders */
  ownedArmoryKeys: Set<string>;
}

const SUBFACTION_SECTOR_M = 340;
const MIN_SUBFACTION_SPACING_M = 260;

const TOWN_PREFIXES = ['Northgate', 'Cedar', 'Drywell', 'Alder', 'Millbrook', 'Copper', 'Silt', 'Highline'];
const TOWN_SUFFIXES = ['Ward', 'Crossing', 'Precinct', 'Commons', 'Holding', 'Switch'];
const MIL_PREFIXES = ['Redoubt', 'Depot', 'Battery', 'Checkpoint', 'Outpost', 'Section'];
const MIL_SUFFIXES = ['Three', 'Seven', 'Nine', 'Twelve', 'East', 'West', 'Line'];
const SCAV_PREFIXES = ['Ashroad', 'Salt-Flats', 'Gravel', 'Trestle', 'Cinder', 'Rustline', 'Kerosene'];
const SCAV_SUFFIXES = ['Crew', 'Syndicate', 'Salvagers', 'Drifters', 'Yard', 'Pack'];
const LEADER_FIRST = ['Grant', 'Hollis', 'Maren', 'Cole', 'Nora', 'Vance', 'Ruth', 'Decker', 'Elias', 'Tess'];
const LEADER_LAST = ['Bramwell', 'Harkin', 'Sutter', 'Callahan', 'Kessler', 'Mercer', 'Dunn', 'Pryor', 'Orr', 'Gage'];

function detHash(seed: number, a: number, b: number, c = 0): number {
  let h = (Math.imul(seed | 0, 0x27d4eb2d) ^ Math.imul(a | 0, 0x165667b1) ^ Math.imul(b | 0, 0x9e3779b1) ^ Math.imul(c | 0, 0x85ebca6b)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) | 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function createInitialFactionLoreState(seed: number): FactionLoreState {
  return {
    seed,
    coreRep: {
      ironward_compact: 100,
      basin_directorate: 0,
      ashroad_freeholders: 25,
    },
    powerLevels: {
      ironward_compact: 1,
      basin_directorate: 1,
      ashroad_freeholders: 1,
    },
    powerProgress: {
      ironward_compact: 0,
      basin_directorate: 0,
      ashroad_freeholders: 0,
    },
    relations: {
      ironward_compact: {
        ironward_compact: 1000,
        basin_directorate: -120,
        ashroad_freeholders: 140,
      },
      basin_directorate: {
        ironward_compact: -120,
        basin_directorate: 1000,
        ashroad_freeholders: -280,
      },
      ashroad_freeholders: {
        ironward_compact: 140,
        basin_directorate: -280,
        ashroad_freeholders: 1000,
      },
    },
    subfactions: new Map(),
    scavengerGroups: [
      {
        id: 'scav_iw_1',
        coreFactionId: 'ironward_compact',
        subfactionId: 'sub_ironward_0_0',
        x: 240,
        z: 180,
        foodCollected: 0,
        gearCollected: 0,
        scrapCollected: 0,
        status: 'outbound',
      },
      {
        id: 'scav_bd_1',
        coreFactionId: 'basin_directorate',
        subfactionId: 'sub_directorate_0_0',
        x: -260,
        z: 210,
        foodCollected: 0,
        gearCollected: 0,
        scrapCollected: 0,
        status: 'outbound',
      },
      {
        id: 'scav_af_1',
        coreFactionId: 'ashroad_freeholders',
        subfactionId: 'sub_freeholders_0_0',
        x: 30,
        z: -290,
        foodCollected: 0,
        gearCollected: 0,
        scrapCollected: 0,
        status: 'outbound',
      },
    ],
    activeQuests: [],
    ownedArmoryKeys: new Set(),
  };
}

function buildSubfactionName(seed: number, coreId: CoreFactionId, sx: number, sz: number): string {
  const r1 = detHash(seed, sx, sz, 11);
  const r2 = detHash(seed, sx, sz, 23);
  if (coreId === 'ironward_compact') {
    return `${TOWN_PREFIXES[Math.floor(r1 * TOWN_PREFIXES.length)]} ${TOWN_SUFFIXES[Math.floor(r2 * TOWN_SUFFIXES.length)]}`;
  }
  if (coreId === 'basin_directorate') {
    return `${MIL_PREFIXES[Math.floor(r1 * MIL_PREFIXES.length)]} ${MIL_SUFFIXES[Math.floor(r2 * MIL_SUFFIXES.length)]}`;
  }
  return `${SCAV_PREFIXES[Math.floor(r1 * SCAV_PREFIXES.length)]} ${SCAV_SUFFIXES[Math.floor(r2 * SCAV_SUFFIXES.length)]}`;
}

/**
 * Deterministically resolves or creates the regional subfaction governing world (x, z).
 * Works across the infinite map with wide >= 260m spacing between settlements.
 */
export function resolveSubfactionAtWorldPos(
  state: FactionLoreState,
  x: number,
  z: number,
  preferredCore?: CoreFactionId,
): SubfactionRecord {
  const sx = Math.floor(x / SUBFACTION_SECTOR_M);
  const sz = Math.floor(z / SUBFACTION_SECTOR_M);
  const id = `sub_${sx}_${sz}`;
  const existing = state.subfactions.get(id);
  if (existing) return existing;

  const coreIdx = Math.floor(detHash(state.seed, sx, sz, 3) * CORE_FACTIONS.length);
  const coreFactionId = preferredCore ?? CORE_FACTIONS[coreIdx].id;

  const pad = (SUBFACTION_SECTOR_M - MIN_SUBFACTION_SPACING_M) * 0.5;
  const anchorX = sx * SUBFACTION_SECTOR_M + pad + detHash(state.seed, sx, sz, 5) * MIN_SUBFACTION_SPACING_M;
  const anchorZ = sz * SUBFACTION_SECTOR_M + pad + detHash(state.seed, sx, sz, 7) * MIN_SUBFACTION_SPACING_M;
  const ring = Math.hypot(anchorX, anchorZ) / 480;
  const powerLevel = Math.max(1, Math.min(10, state.powerLevels[coreFactionId] + Math.floor(ring * 0.65)));

  const rec: SubfactionRecord = {
    id,
    coreFactionId,
    name: buildSubfactionName(state.seed, coreFactionId, sx, sz),
    regionCode: `${sx >= 0 ? 'E' : 'W'}${Math.abs(sx)}-${sz >= 0 ? 'N' : 'S'}${Math.abs(sz)}`,
    anchorX,
    anchorZ,
    rep: state.coreRep[coreFactionId],
    powerLevel,
    discovered: false,
    takenOver: false,
    leaderAlive: true,
    armoryUnlocked: false,
    rumorAlertSec: 0,
    lastIncidentDay: 0,
  };
  state.subfactions.set(id, rec);
  return rec;
}

/**
 * Records a hostile or positive incident against a regional subfaction.
 * If witnesses survive a bad incident, rumors propagate to the parent core faction
 * and adjacent regional subfactions. Persuasion/Charisma soften rumor fallout.
 */
export function reportSubfactionIncident(
  state: FactionLoreState,
  subfactionId: string,
  repDelta: number,
  witnessesAlive: number,
  dayCount: number,
  charismaLevel = 0,
  persuasionLevel = 0,
): { rumorSpread: boolean; coreDelta: number; nearbyAffected: number } {
  const sub = state.subfactions.get(subfactionId);
  if (!sub) return { rumorSpread: false, coreDelta: 0, nearbyAffected: 0 };

  const mods = getBarterModifiers(charismaLevel, persuasionLevel);
  const adjustedDelta =
    repDelta >= 0
      ? Math.round(repDelta * mods.repGainMult)
      : Math.round(repDelta * (1 - mods.deescalateFactor * 0.45));

  sub.rep = clampFactionRep(sub.rep + adjustedDelta);
  sub.lastIncidentDay = dayCount;

  // Cleanly silenced incidents (0 witnesses left) stay local to the outpost
  if (adjustedDelta < 0 && witnessesAlive <= 0) {
    return { rumorSpread: false, coreDelta: 0, nearbyAffected: 0 };
  }

  const spreadScale = adjustedDelta < 0 ? Math.min(0.8, 0.35 + witnessesAlive * 0.1) : 0.45;
  const coreDelta = Math.round(adjustedDelta * spreadScale);
  state.coreRep[sub.coreFactionId] = clampFactionRep(state.coreRep[sub.coreFactionId] + coreDelta);
  if (adjustedDelta < 0) sub.rumorAlertSec = 180;

  let nearbyAffected = 0;
  for (const other of state.subfactions.values()) {
    if (other.id === sub.id || other.coreFactionId !== sub.coreFactionId) continue;
    if (Math.hypot(other.anchorX - sub.anchorX, other.anchorZ - sub.anchorZ) <= 780) {
      other.rep = clampFactionRep(other.rep + Math.round(coreDelta * 0.55));
      nearbyAffected++;
    }
  }
  return { rumorSpread: true, coreDelta, nearbyAffected };
}

/**
 * Computes shared multiplayer team reputation across team members.
 * When a new member with differing standing joins, team standing shifts within `joinSwayCap`.
 */
export function computeTeamFactionStanding(
  memberReps: ReadonlyArray<{ memberId: string; rep: number }>,
  previousTeamRep: number | null = null,
  joinSwayCap = 220,
): number {
  if (memberReps.length === 0) return clampFactionRep(previousTeamRep ?? 0);
  let sum = 0;
  for (const m of memberReps) sum += clampFactionRep(m.rep);
  const avg = clampFactionRep(sum / memberReps.length);
  if (previousTeamRep === null) return avg;
  const delta = avg - previousTeamRep;
  const clampedDelta = Math.max(-joinSwayCap, Math.min(joinSwayCap, delta));
  return clampFactionRep(previousTeamRep + clampedDelta);
}

/**
 * Advances inter-faction tension slowly on world tick (call every ~10s or per day).
 * Higher-power militant Directorate pushes border friction; Freeholders & Ironward stabilize trade.
 */
export function stepFactionEscalation(
  state: FactionLoreState,
  elapsedSec: number,
  playerBrokerBonus = 0,
): Array<{ from: CoreFactionId; to: CoreFactionId; relation: number; status: 'escalation' | 'truce' }> {
  const events: Array<{ from: CoreFactionId; to: CoreFactionId; relation: number; status: 'escalation' | 'truce' }> = [];
  if (elapsedSec <= 0) return events;
  const scale = Math.min(1, elapsedSec / 30);

  const pairs: Array<[CoreFactionId, CoreFactionId, number]> = [
    ['basin_directorate', 'ashroad_freeholders', -2.4],
    ['ironward_compact', 'basin_directorate', -0.9],
    ['ironward_compact', 'ashroad_freeholders', 1.3],
  ];

  for (const [a, b, drift] of pairs) {
    const powerBias = (state.powerLevels[a] - state.powerLevels[b]) * 0.35;
    const net = (drift - Math.sign(drift) * powerBias * 0.4 + playerBrokerBonus) * scale;
    const prev = state.relations[a][b];
    const next = clampFactionRep(prev + net);
    state.relations[a][b] = next;
    state.relations[b][a] = next;
    if (prev > -450 && next <= -450) {
      events.push({ from: a, to: b, relation: next, status: 'escalation' });
    } else if (prev < 200 && next >= 200) {
      events.push({ from: a, to: b, relation: next, status: 'truce' });
    }
  }
  return events;
}

/**
 * Ticks roving scavenger/exploration squads gathering food, gear, and scrap to raise
 * faction power levels organically from Lv.1 up to Lv.10 as gameplay progresses.
 */
export function stepScavengerGroups(
  state: FactionLoreState,
  elapsedSec: number,
): Array<{ factionId: CoreFactionId; newLevel: number }> {
  const leveled: Array<{ factionId: CoreFactionId; newLevel: number }> = [];
  if (elapsedSec <= 0) return leveled;

  for (const g of state.scavengerGroups) {
    const step = elapsedSec * 0.14;
    if (g.status === 'outbound') {
      g.foodCollected += step * 0.9;
      if (g.foodCollected >= 3) g.status = 'scavenging';
    } else if (g.status === 'scavenging') {
      g.scrapCollected += step * 1.4;
      g.gearCollected += step * 0.65;
      if (g.scrapCollected >= 6) g.status = 'returning';
    } else {
      const gained = Math.round(g.foodCollected + g.scrapCollected + g.gearCollected * 2);
      g.foodCollected = 0;
      g.scrapCollected = 0;
      g.gearCollected = 0;
      g.status = 'outbound';
      state.powerProgress[g.coreFactionId] += Math.max(2, gained);
      const curLv = state.powerLevels[g.coreFactionId];
      const threshold = 45 + curLv * 35;
      if (curLv < 10 && state.powerProgress[g.coreFactionId] >= threshold) {
        state.powerProgress[g.coreFactionId] -= threshold;
        state.powerLevels[g.coreFactionId] = curLv + 1;
        leveled.push({ factionId: g.coreFactionId, newLevel: curLv + 1 });
      }
    }
  }
  return leveled;
}

/**
 * Generates an outpost compound layout with barbed-wire road approaches,
 * security guards, and an HQ office desk Leader holding the armory key.
 */
export function buildOutpostBlueprint(sub: SubfactionRecord, seed: number): OutpostBlueprint {
  const def = CORE_FACTIONS.find((f) => f.id === sub.coreFactionId) ?? CORE_FACTIONS[0];
  const radiusM = def.baseArchetype === 'military_compound' ? 30 : def.baseArchetype === 'town' ? 36 : 24;
  const fIdx = Math.floor(detHash(seed, sub.anchorX | 0, sub.anchorZ | 0, 31) * LEADER_FIRST.length);
  const lIdx = Math.floor(detHash(seed, sub.anchorX | 0, sub.anchorZ | 0, 37) * LEADER_LAST.length);

  const barbedWireApproaches = [
    { x: sub.anchorX + radiusM, z: sub.anchorZ, yaw: Math.PI * 0.5 },
    { x: sub.anchorX - radiusM, z: sub.anchorZ, yaw: Math.PI * 0.5 },
    { x: sub.anchorX, z: sub.anchorZ + radiusM, yaw: 0 },
  ];
  const guardPosts: OutpostBlueprint['guardPosts'] = [
    { x: sub.anchorX + radiusM - 3, z: sub.anchorZ - 2, role: 'gate_guard' },
    { x: sub.anchorX - radiusM + 3, z: sub.anchorZ + 2, role: 'gate_guard' },
    { x: sub.anchorX + 6, z: sub.anchorZ + radiusM - 5, role: 'watch_sentry' },
    { x: sub.anchorX - 3, z: sub.anchorZ - 6, role: 'hq_guard' },
  ];

  return {
    outpostId: `outpost_${sub.id}`,
    subfactionId: sub.id,
    coreFactionId: sub.coreFactionId,
    archetype: def.baseArchetype,
    centerX: sub.anchorX,
    centerZ: sub.anchorZ,
    radiusM,
    barbedWireApproaches,
    guardPosts,
    hqOffice: {
      x: sub.anchorX,
      z: sub.anchorZ - 4,
      leaderName: `${LEADER_FIRST[fIdx]} ${LEADER_LAST[lIdx]}`,
      armoryKeyItemId: `armory_key_${sub.id}`,
    },
    armoryTier: Math.max(1, Math.min(5, Math.ceil(sub.powerLevel * 0.5))),
  };
}

/**
 * Balanced, difficulty-scaled armory loot unlocked by the desk Leader's key (never OP).
 */
export function generateOutpostArmoryLoot(tier: number, coreFactionId: CoreFactionId): ArmoryLootEntry[] {
  const safeTier = Math.max(1, Math.min(5, Math.round(tier)));
  const loot: ArmoryLootEntry[] = [
    { itemCode: 'dollars', label: 'Frontier Scrip', qty: 35 + safeTier * 22 },
    { itemCode: 'bandage', label: 'Field Bandages', qty: 2 + Math.floor(safeTier / 2) },
  ];
  if (coreFactionId === 'basin_directorate') {
    loot.push({ itemCode: 'shotgun12ga', label: '12ga Buckshot Shells', qty: 6 + safeTier * 3 });
    loot.push({ itemCode: 'iron', label: 'Salvaged Steel Plates', qty: 8 + safeTier * 4 });
  } else if (coreFactionId === 'ironward_compact') {
    loot.push({ itemCode: 'pistol9mm', label: '9mm Patrol Rounds', qty: 12 + safeTier * 6 });
    loot.push({ itemCode: 'painkillers', label: 'Painkiller Pack', qty: 1 + Math.floor(safeTier / 2) });
  } else {
    loot.push({ itemCode: 'brass', label: 'Pulled Brass Casings', qty: 10 + safeTier * 5 });
    loot.push({ itemCode: 'carbine300blk', label: 'Salvaged .223/.300 Rounds', qty: 8 + safeTier * 4 });
  }
  return loot;
}

const QUEST_TEMPLATES: ReadonlyArray<{
  kind: FactionQuestKind;
  title: string;
  briefing: string;
  objectiveLabel: string;
  baseDollars: number;
  baseRep: number;
  persuasionDc?: number;
  persuasionOptionLabel?: string;
}> = [
  {
    kind: 'supply_run',
    title: 'Short on Dry Meds',
    briefing: 'The north gate crew burned through their gauze after last night’s fence repair. Bring clean cloth and rations before dusk.',
    objectiveLabel: 'Deliver cloth and food rations to the supply clerk',
    baseDollars: 48,
    baseRep: 45,
  },
  {
    kind: 'recon_cache',
    title: 'Missing Fuel Tally',
    briefing: 'Our courier hid two jerry cans behind the old grain culvert and never checked back in. Confirm the drop is intact.',
    objectiveLabel: 'Inspect the culvert cache and report back',
    baseDollars: 55,
    baseRep: 40,
  },
  {
    kind: 'broker_truce',
    title: 'Bad Blood on Route 4',
    briefing: 'Both patrols are shooting on sight over a miscounted toll manifest. Talk the sergeant down before another convoy burns.',
    objectiveLabel: 'Meet the border sergeant and settle the toll dispute',
    baseDollars: 72,
    baseRep: 65,
    persuasionDc: 3,
    persuasionOptionLabel: 'Broker a clean 3-day crossing truce (Persuasion)',
  },
  {
    kind: 'salvage_ledger',
    title: 'Scrapyard Ledger',
    briefing: 'Someone skimmed brass from the yard weigh-scale. Track the missing tally sheet back to the roadside shack.',
    objectiveLabel: 'Recover the weigh-scale ledger without escalating',
    baseDollars: 62,
    baseRep: 50,
    persuasionDc: 2,
    persuasionOptionLabel: 'Press the clerk to return the ledger quietly',
  },
  {
    kind: 'roadblock_sweep',
    title: 'Clear the Wire',
    briefing: 'Raiders dropped barbed barricades across the east spur and caught two scavengers inside. Push them off the road.',
    objectiveLabel: 'Clear hostile raiders from the roadblock approach',
    baseDollars: 85,
    baseRep: 75,
  },
  {
    kind: 'courier_dispatch',
    title: 'Sealed Dispatch',
    briefing: 'Carry this water-damaged notice to the neighboring outpost. Do not break the wax — they will know if you did.',
    objectiveLabel: 'Deliver the sealed notice to the neighboring officer',
    baseDollars: 44,
    baseRep: 42,
  },
  {
    kind: 'leader_bounty',
    title: 'Desk Officer’s Key',
    briefing: 'Their outpost commander ordered the convoy seizure. Reach the HQ desk, take him out or force a surrender, and bring back the armory key.',
    objectiveLabel: 'Secure the armory key from the outpost HQ office',
    baseDollars: 120,
    baseRep: 90,
    persuasionDc: 6,
    persuasionOptionLabel: 'Leverage a clean handover to avoid bloodshed',
  },
];

export function generateFactionQuest(
  coreFactionId: CoreFactionId,
  subfactionId: string,
  powerLevel: number,
  seed: number,
  existingIds: ReadonlySet<string>,
): FactionQuestContract | null {
  const candidates = QUEST_TEMPLATES.filter((t) => !existingIds.has(`${subfactionId}_${t.kind}`));
  if (candidates.length === 0) return null;
  const pickIdx = Math.floor(detHash(seed, subfactionId.length, powerLevel, existingIds.size + 1) * candidates.length);
  const tpl = candidates[pickIdx];
  const others = CORE_FACTIONS.filter((f) => f.id !== coreFactionId);
  const targetFactionId =
    tpl.kind === 'broker_truce' || tpl.kind === 'leader_bounty'
      ? others[Math.floor(detHash(seed, pickIdx, powerLevel, 99) * others.length)].id
      : undefined;
  return {
    id: `${subfactionId}_${tpl.kind}`,
    kind: tpl.kind,
    coreFactionId,
    subfactionId,
    targetFactionId,
    title: tpl.title,
    briefing: tpl.briefing,
    objectiveLabel: tpl.objectiveLabel,
    rewardDollars: Math.round(tpl.baseDollars * (1 + (powerLevel - 1) * 0.14)),
    rewardRep: tpl.baseRep,
    persuasionDc: tpl.persuasionDc,
    persuasionOptionLabel: tpl.persuasionOptionLabel,
    status: 'available',
  };
}

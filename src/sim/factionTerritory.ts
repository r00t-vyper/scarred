/**
 * Faction Hex Territory Simulation
 *
 * Pure deterministic module managing faction-controlled hexagon regions on the world map,
 * every-other-day expansion into neighboring hexes, border contestation, and spawn bonuses
 * for faction exploration squads inside their turf.
 */

import { FACTIONS, FactionDef, FactionId } from './voxelSystemsV09';

export const TERRITORY_HEX_RADIUS_M = 28;
const SQRT3 = Math.sqrt(3);

export interface HexCoord {
  q: number;
  r: number;
}

export interface PlayerTeamClaim {
  teamId: string;
  teamName: string;
  primaryHex: number;
  emblemPixels?: string[];
}

export interface TerritoryHex {
  q: number;
  r: number;
  factionId: FactionId;
  level: number; // 1 = frontier outpost, 2 = held sector, 3 = core stronghold
  contested: boolean;
  claimedDay: number;
  /** Set when a player/team captures this hex with a Territory Flag. */
  teamClaim?: PlayerTeamClaim;
}

export interface FactionTerritoryState {
  hexes: Map<string, TerritoryHex>;
  lastExpansionDay: number;
  seed: number;
}

export interface TerritoryExpansionEvent {
  factionId: FactionId;
  factionName: string;
  gainedCount: number;
  contestedCount: number;
  day: number;
}

export interface TerritoryPoiHint {
  kind: string;
  x: number;
  z: number;
}

const AXIAL_DIRS: readonly HexCoord[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export function hexKey(q: number, r: number): string {
  return `${q},${r}`;
}

export function getFactionDef(factionId: FactionId): FactionDef {
  return FACTIONS.find((f) => f.id === factionId) ?? FACTIONS[0];
}

export function factionColorCss(factionId: FactionId): string {
  const hex = getFactionDef(factionId).paletteHex;
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** Pointy-top hex coordinate from world (x, z) meters */
export function worldToTerritoryHex(x: number, z: number, radiusM = TERRITORY_HEX_RADIUS_M): HexCoord {
  const qf = ((SQRT3 / 3) * x - (1 / 3) * z) / radiusM;
  const rf = ((2 / 3) * z) / radiusM;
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

/** World (x, z) center of a pointy-top hex coordinate */
export function territoryHexToWorld(q: number, r: number, radiusM = TERRITORY_HEX_RADIUS_M): { x: number; z: number } {
  return {
    x: radiusM * (SQRT3 * q + (SQRT3 / 2) * r),
    z: radiusM * ((3 / 2) * r),
  };
}

/** 6 pointy-top corner offsets around (cx, cz) */
export function getHexCorners(cx: number, cz: number, radius = TERRITORY_HEX_RADIUS_M): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push([cx + radius * Math.cos(angle), cz + radius * Math.sin(angle)]);
  }
  return pts;
}

function hashSeed(seed: number, step: number): number {
  let x = (Math.imul(seed | 0, 0x27d4eb2d) ^ Math.imul(step | 0, 0x165667b1)) | 0;
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b) | 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) | 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function pickPoiAnchorForFaction(
  faction: FactionDef,
  pois: ReadonlyArray<TerritoryPoiHint>,
  idx: number,
  seed: number,
  originX: number,
  originZ: number,
  existingCenters: ReadonlyArray<{ x: number; z: number }>,
): { x: number; z: number } {
  const MIN_DIST_FROM_SPAWN_M = 210;
  const MIN_DIST_BETWEEN_FACTIONS_M = 195;

  const isWellSpaced = (x: number, z: number): boolean => {
    if (Math.hypot(x - originX, z - originZ) < MIN_DIST_FROM_SPAWN_M) return false;
    for (const c of existingCenters) {
      if (Math.hypot(x - c.x, z - c.z) < MIN_DIST_BETWEEN_FACTIONS_M) return false;
    }
    return true;
  };

  const matchKinds: Record<FactionId, string[]> = {
    town_watch: ['town', 'watchtower', 'suburb'],
    scrappers: ['trailer_park', 'ranch', 'farm', 'crash'],
    marsh_union: ['campsite', 'ambulance', 'farm'],
    cinder_pact: ['raider_camp', 'silo', 'weed_farm'],
    rail_co: ['checkpoint', 'silo', 'town'],
    hollow: ['mine', 'vault', 'watchtower'],
  };
  const wanted = matchKinds[faction.id] ?? [];
  const matching = pois.filter((p) => wanted.includes(p.kind) && isWellSpaced(p.x, p.z));
  if (matching.length > 0) {
    // Prefer POIs farthest from spawn among candidates for clean spacing
    const sorted = [...matching].sort(
      (a, b) => Math.hypot(b.x - originX, b.z - originZ) - Math.hypot(a.x - originX, a.z - originZ),
    );
    const pool = sorted.slice(0, Math.min(3, sorted.length));
    const picked = pool[Math.floor(hashSeed(seed, idx * 17 + 3) * pool.length)];
    return { x: picked.x, z: picked.z };
  }

  // Fallback radial ring well outside spawn (240–360m) spread evenly around origin
  for (let attempt = 0; attempt < 12; attempt++) {
    const angle =
      ((idx + attempt * 0.25) / FACTIONS.length) * Math.PI * 2 +
      (hashSeed(seed, idx * 31 + attempt * 7) - 0.5) * 0.32;
    const dist = 240 + hashSeed(seed, idx * 53 + attempt * 13) * 120;
    const x = originX + Math.cos(angle) * dist;
    const z = originZ + Math.sin(angle) * dist;
    if (isWellSpaced(x, z)) {
      return { x, z };
    }
  }
  const fallbackAng = (idx / FACTIONS.length) * Math.PI * 2;
  const fallbackDist = 275 + (idx % 2) * 55;
  return {
    x: originX + Math.cos(fallbackAng) * fallbackDist,
    z: originZ + Math.sin(fallbackAng) * fallbackDist,
  };
}

/**
 * Seeds initial colored hex territory clusters for all 6 factions spaced far from spawn.
 * Each faction starts with strictly 2–5 hexes total (1 stronghold + 1–4 neighbors).
 */
export function createInitialFactionTerritories(
  pois: ReadonlyArray<TerritoryPoiHint>,
  seed: number,
  originX = 0,
  originZ = 0,
): FactionTerritoryState {
  const hexes = new Map<string, TerritoryHex>();
  const existingCenters: Array<{ x: number; z: number }> = [];

  FACTIONS.forEach((faction, idx) => {
    let anchor = pickPoiAnchorForFaction(faction, pois, idx, seed, originX, originZ, existingCenters);
    let center = worldToTerritoryHex(anchor.x, anchor.z);
    if (hexes.has(hexKey(center.q, center.r))) {
      const angle = (idx / FACTIONS.length) * Math.PI * 2 + 0.35;
      anchor = {
        x: originX + Math.cos(angle) * (215 + (idx % 2) * 45),
        z: originZ + Math.sin(angle) * (215 + (idx % 2) * 45),
      };
      center = worldToTerritoryHex(anchor.x, anchor.z);
    }
    const centerWorld = territoryHexToWorld(center.q, center.r);
    existingCenters.push(centerWorld);

    hexes.set(hexKey(center.q, center.r), {
      q: center.q,
      r: center.r,
      factionId: faction.id,
      level: 3,
      contested: false,
      claimedDay: 1,
    });

    // Claim 1–4 adjacent hexes around the stronghold => 2–5 TOTAL starting hexes max!
    const wantNeighbors = 1 + Math.floor(hashSeed(seed, idx * 41 + 9) * 4);
    let claimed = 0;
    const startDir = Math.floor(hashSeed(seed, idx * 13 + 7) * 6);
    for (let i = 0; i < 6 && claimed < wantNeighbors; i++) {
      const d = AXIAL_DIRS[(startDir + i) % 6];
      const nq = center.q + d.q;
      const nr = center.r + d.r;
      const nk = hexKey(nq, nr);
      const existing = hexes.get(nk);
      if (!existing) {
        hexes.set(nk, {
          q: nq,
          r: nr,
          factionId: faction.id,
          level: 2,
          contested: false,
          claimedDay: 1,
        });
        claimed++;
      } else if (existing.factionId !== faction.id) {
        existing.contested = true;
      }
    }
  });

  recomputeContestedBorders(hexes);
  return { hexes, lastExpansionDay: 1, seed };
}

function recomputeContestedBorders(hexes: Map<string, TerritoryHex>): void {
  for (const h of hexes.values()) {
    let enemyAdjacent = false;
    for (const d of AXIAL_DIRS) {
      const n = hexes.get(hexKey(h.q + d.q, h.r + d.r));
      if (n && n.factionId !== h.factionId) {
        enemyAdjacent = true;
        break;
      }
    }
    h.contested = enemyAdjacent;
  }
}

/**
 * Every other in-game day (day >= lastExpansionDay + 2), some factions slowly expand
 * into 1 adjacent unclaimed hex (never exploding out of control).
 */
export function maybeExpandFactionTerritories(
  state: FactionTerritoryState,
  dayCount: number,
  maxHexesPerFaction = 14,
): TerritoryExpansionEvent[] {
  const safeDay = Math.max(1, Math.floor(dayCount));
  if (safeDay < state.lastExpansionDay + 2) return [];

  const events: TerritoryExpansionEvent[] = [];
  state.lastExpansionDay = safeDay;

  FACTIONS.forEach((faction, idx) => {
    // Only expand sometimes (~55% chance per faction on expansion days) for organic slow growth
    const roll = hashSeed(state.seed, safeDay * 97 + idx * 19);
    if (roll > 0.55) return;

    const owned: TerritoryHex[] = [];
    for (const h of state.hexes.values()) {
      if (h.factionId === faction.id) owned.push(h);
    }
    if (owned.length === 0 || owned.length >= maxHexesPerFaction) return;

    // Collect adjacent unclaimed frontier candidates
    const candidates: HexCoord[] = [];
    const seen = new Set<string>();
    for (const h of owned) {
      for (const d of AXIAL_DIRS) {
        const nq = h.q + d.q;
        const nr = h.r + d.r;
        const nk = hexKey(nq, nr);
        if (seen.has(nk) || state.hexes.has(nk)) continue;
        seen.add(nk);
        candidates.push({ q: nq, r: nr });
      }
    }
    if (candidates.length === 0) return;

    const pickCount = roll < 0.14 && candidates.length >= 2 && owned.length + 2 <= maxHexesPerFaction ? 2 : 1;
    let gained = 0;
    for (let p = 0; p < pickCount; p++) {
      const cIdx = Math.floor(hashSeed(state.seed, safeDay * 131 + idx * 37 + p * 11) * candidates.length);
      const chosen = candidates.splice(cIdx, 1)[0];
      if (!chosen) break;
      state.hexes.set(hexKey(chosen.q, chosen.r), {
        q: chosen.q,
        r: chosen.r,
        factionId: faction.id,
        level: 1,
        contested: false,
        claimedDay: safeDay,
      });
      gained++;
    }

    if (gained > 0) {
      recomputeContestedBorders(state.hexes);
      let contestedCount = 0;
      for (const h of state.hexes.values()) {
        if (h.factionId === faction.id && h.contested) contestedCount++;
      }
      events.push({
        factionId: faction.id,
        factionName: faction.name,
        gainedCount: gained,
        contestedCount,
        day: safeDay,
      });
    }
  });

  return events;
}

export function getTerritoryAtWorldPos(
  state: FactionTerritoryState,
  x: number,
  z: number,
): TerritoryHex | null {
  const { q, r } = worldToTerritoryHex(x, z);
  return state.hexes.get(hexKey(q, r)) ?? null;
}

/**
 * Higher faction spawn density inside faction territories (stronger at core strongholds).
 */
export function getFactionSpawnMultiplier(state: FactionTerritoryState, x: number, z: number): number {
  const cell = getTerritoryAtWorldPos(state, x, z);
  if (!cell) return 1.0;
  return cell.level >= 3 ? 2.1 : cell.level === 2 ? 1.65 : 1.35;
}

export function getFactionHexCounts(state: FactionTerritoryState): Record<FactionId, number> {
  const counts: Record<FactionId, number> = {
    town_watch: 0,
    scrappers: 0,
    marsh_union: 0,
    cinder_pact: 0,
    rail_co: 0,
    hollow: 0,
  };
  for (const h of state.hexes.values()) {
    counts[h.factionId] = (counts[h.factionId] ?? 0) + 1;
  }
  return counts;
}

const FRONTIER_REGION_SIZE_M = 460;

/**
 * Dynamically seeds spaced-out faction territory clusters across the infinite world
 * as the player ventures beyond the starting map. Safe to call throttled by player grid cell.
 */
export function ensureTerritoriesAroundPlayer(
  state: FactionTerritoryState,
  playerX: number,
  playerZ: number,
  radiusRegions = 1,
): number {
  const rcx = Math.floor(playerX / FRONTIER_REGION_SIZE_M);
  const rcz = Math.floor(playerZ / FRONTIER_REGION_SIZE_M);
  let seededClusters = 0;

  for (let dx = -radiusRegions; dx <= radiusRegions; dx++) {
    for (let dz = -radiusRegions; dz <= radiusRegions; dz++) {
      const rx = rcx + dx;
      const rz = rcz + dz;
      // Leave origin region to initial spawn seeding
      if (Math.abs(rx) <= 0 && Math.abs(rz) <= 0) continue;

      const stepKey = rx * 73856093 ^ rz * 19349663;
      const spawnRoll = hashSeed(state.seed, stepKey + 17);
      if (spawnRoll > 0.62) continue;

      const cx = rx * FRONTIER_REGION_SIZE_M + 110 + hashSeed(state.seed, stepKey + 31) * 240;
      const cz = rz * FRONTIER_REGION_SIZE_M + 110 + hashSeed(state.seed, stepKey + 47) * 240;
      const center = worldToTerritoryHex(cx, cz);
      const ck = hexKey(center.q, center.r);
      if (state.hexes.has(ck)) continue;

      // Ensure generous spacing from any existing stronghold center
      let tooClose = false;
      for (const h of state.hexes.values()) {
        if (h.level < 3) continue;
        const hw = territoryHexToWorld(h.q, h.r);
        if (Math.hypot(hw.x - cx, hw.z - cz) < 230) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      // Pick consistently among the 3 core lore faction representatives
      const coreRepFactionIds: readonly FactionId[] = ['town_watch', 'rail_co', 'scrappers'];
      const factionId = coreRepFactionIds[Math.floor(hashSeed(state.seed, stepKey + 71) * coreRepFactionIds.length)];

      state.hexes.set(ck, {
        q: center.q,
        r: center.r,
        factionId,
        level: 3,
        contested: false,
        claimedDay: Math.max(1, state.lastExpansionDay),
      });

      const wantNeighbors = 1 + Math.floor(hashSeed(state.seed, stepKey + 89) * 3);
      const startDir = Math.floor(hashSeed(state.seed, stepKey + 101) * 6);
      let claimed = 0;
      for (let i = 0; i < 6 && claimed < wantNeighbors; i++) {
        const d = AXIAL_DIRS[(startDir + i) % 6];
        const nk = hexKey(center.q + d.q, center.r + d.r);
        if (!state.hexes.has(nk)) {
          state.hexes.set(nk, {
            q: center.q + d.q,
            r: center.r + d.r,
            factionId,
            level: 2,
            contested: false,
            claimedDay: Math.max(1, state.lastExpansionDay),
          });
          claimed++;
        }
      }
      seededClusters++;
    }
  }

  if (seededClusters > 0) {
    recomputeContestedBorders(state.hexes);
  }
  return seededClusters;
}

/**
 * Conquers an entire connected faction territory area when a player places a Territory Flag
 * inside one of that faction's hexes (or claims a single unclaimed hex if outside faction turf).
 */
export function conquerConnectedFactionHexes(
  state: FactionTerritoryState,
  q: number,
  r: number,
  teamClaim: PlayerTeamClaim,
  dayCount: number,
): { conqueredCount: number; previousFactionId: FactionId | null; conqueredKeys: string[] } {
  const startKey = hexKey(q, r);
  const startHex = state.hexes.get(startKey);
  if (!startHex) {
    state.hexes.set(startKey, {
      q,
      r,
      factionId: 'town_watch',
      level: 2,
      contested: false,
      claimedDay: Math.max(1, Math.floor(dayCount)),
      teamClaim,
    });
    recomputeContestedBorders(state.hexes);
    return { conqueredCount: 1, previousFactionId: null, conqueredKeys: [startKey] };
  }

  const targetFaction = startHex.factionId;
  const isAlreadyPlayerOwned = Boolean(startHex.teamClaim);
  const conqueredKeys: string[] = [];

  if (isAlreadyPlayerOwned) {
    // Re-flagging an already player-owned hex flips connected hexes of that team
    const prevTeam = startHex.teamClaim!.teamId;
    const queue: HexCoord[] = [{ q, r }];
    const visited = new Set<string>([startKey]);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const ck = hexKey(cur.q, cur.r);
      const cell = state.hexes.get(ck);
      if (!cell || cell.teamClaim?.teamId !== prevTeam) continue;
      cell.teamClaim = { ...teamClaim };
      cell.claimedDay = Math.max(1, Math.floor(dayCount));
      conqueredKeys.push(ck);
      for (const d of AXIAL_DIRS) {
        const nq = cur.q + d.q;
        const nr = cur.r + d.r;
        const nk = hexKey(nq, nr);
        if (visited.has(nk)) continue;
        visited.add(nk);
        const nb = state.hexes.get(nk);
        if (nb && nb.teamClaim?.teamId === prevTeam) queue.push({ q: nq, r: nr });
      }
    }
    return { conqueredCount: conqueredKeys.length, previousFactionId: null, conqueredKeys };
  }

  // BFS across all connected hexes belonging to the conquered faction
  const queue: HexCoord[] = [{ q, r }];
  const visited = new Set<string>([startKey]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const ck = hexKey(cur.q, cur.r);
    const cell = state.hexes.get(ck);
    if (!cell || cell.teamClaim || cell.factionId !== targetFaction) continue;
    cell.teamClaim = { ...teamClaim };
    cell.claimedDay = Math.max(1, Math.floor(dayCount));
    cell.contested = false;
    conqueredKeys.push(ck);
    for (const d of AXIAL_DIRS) {
      const nq = cur.q + d.q;
      const nr = cur.r + d.r;
      const nk = hexKey(nq, nr);
      if (visited.has(nk)) continue;
      visited.add(nk);
      const nb = state.hexes.get(nk);
      if (nb && !nb.teamClaim && nb.factionId === targetFaction) {
        queue.push({ q: nq, r: nr });
      }
    }
  }

  recomputeContestedBorders(state.hexes);
  return { conqueredCount: conqueredKeys.length, previousFactionId: targetFaction, conqueredKeys };
}

/**
 * Finds the closest non-player faction hex with hostile reputation to send rare counter-attack troops.
 */
export function pickCounterAttackFaction(
  state: FactionTerritoryState,
  flagX: number,
  flagZ: number,
  reputationByFaction: Partial<Record<FactionId, number>>,
  preferredFactionId?: FactionId | null,
  maxDistM = 460,
): { factionId: FactionId; spawnX: number; spawnZ: number; distanceM: number } | null {
  let best: { factionId: FactionId; spawnX: number; spawnZ: number; distanceM: number } | null = null;
  for (const h of state.hexes.values()) {
    if (h.teamClaim) continue;
    const rep = reputationByFaction[h.factionId] ?? 0;
    const isHostile = rep <= -15 || (preferredFactionId && h.factionId === preferredFactionId && rep <= 5);
    if (!isHostile) continue;
    const wc = territoryHexToWorld(h.q, h.r);
    const dist = Math.hypot(wc.x - flagX, wc.z - flagZ);
    if (dist < 40 || dist > maxDistM) continue;
    if (!best || dist < best.distanceM) {
      best = { factionId: h.factionId, spawnX: wc.x, spawnZ: wc.z, distanceM: dist };
    }
  }
  return best;
}

/**
 * Shared Terraria-style Team Definitions & Unified World Marker Constants
 * Keeps HUD, World Map, Player Armbands, Viewmodel, and Multiplayer Protocol in sync.
 */

export type TeamId = 'red' | 'blue' | 'green' | 'amber' | 'purple' | 'cyan';

export interface TeamDefinition {
  id: TeamId;
  label: string;
  hex: number;
  css: string;
}

export const TEAM_DEFINITIONS: ReadonlyArray<TeamDefinition> = [
  { id: 'red', label: 'Red', hex: 0xd94848, css: '#e05252' },
  { id: 'blue', label: 'Blue', hex: 0x3b82f6, css: '#4b92ff' },
  { id: 'green', label: 'Green', hex: 0x22c55e, css: '#34d46e' },
  { id: 'amber', label: 'Gold', hex: 0xf59e0b, css: '#f5b025' },
  { id: 'purple', label: 'Purple', hex: 0xa855f7, css: '#b46bff' },
  { id: 'cyan', label: 'Teal', hex: 0x06b6d4, css: '#22d3ee' },
];

export const TEAM_IDS: ReadonlySet<string> = new Set(TEAM_DEFINITIONS.map((t) => t.id));

/** Unified marker color for player waypoints (yellow across HUD, compass, and world map). */
export const WAYPOINT_MARKER_CSS = '#facc15';
export const WAYPOINT_MARKER_HEX = 0xfacc15;

/** Unified marker color & shape for supply drops / airdrops (matching diamond icon on HUD and map). */
export const SUPPLY_DROP_MARKER_CSS = '#38bdf8';
export const SUPPLY_DROP_MARKER_HEX = 0x38bdf8;

export const DISTRESS_CACHE_MARKER_CSS = '#fb923c';
export const RAIDER_AMBUSH_MARKER_CSS = '#f25c54';

export function sanitizeTeamId(raw: unknown): TeamId | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === 'none' || trimmed === 'unassigned') return null;
  return TEAM_IDS.has(trimmed) ? (trimmed as TeamId) : null;
}

export function getTeamDefinition(team: TeamId | string | null | undefined): TeamDefinition | null {
  const id = sanitizeTeamId(team);
  if (!id) return null;
  return TEAM_DEFINITIONS.find((t) => t.id === id) ?? null;
}

export function getTeamColorHex(team: TeamId | string | null | undefined): number | null {
  return getTeamDefinition(team)?.hex ?? null;
}

export function getTeamColorCss(team: TeamId | string | null | undefined): string | null {
  return getTeamDefinition(team)?.css ?? null;
}

export function areTeammates(a: TeamId | string | null | undefined, b: TeamId | string | null | undefined): boolean {
  const ta = sanitizeTeamId(a);
  const tb = sanitizeTeamId(b);
  return ta !== null && tb !== null && ta === tb;
}

export function getMarkerColorForRemotePlayer(
  remoteTeam: TeamId | string | null | undefined,
  outfitHex: number,
): string {
  const teamCss = getTeamColorCss(remoteTeam);
  if (teamCss) return teamCss;
  return `#${(outfitHex & 0xffffff).toString(16).padStart(6, '0')}`;
}

export const COMPASS_VISIBLE_HALF_ARC_DEG = 74;

/** Signed shortest angle from currentHeadingDeg to targetBearingDeg in (-180, 180]. */
export function getRelativeBearingDiffDeg(targetBearingDeg: number, currentHeadingDeg: number): number {
  let d = ((targetBearingDeg - currentHeadingDeg + 540) % 360) - 180;
  if (d === -180) d = 180;
  return d;
}

/**
 * Returns the signed offset in degrees if the target is within the visible compass arc,
 * or null if the player is looking away (never clamps off-direction icons onto the tape).
 */
export function getVisibleCompassOffsetDeg(
  targetBearingDeg: number,
  currentHeadingDeg: number,
  halfArcDeg = COMPASS_VISIBLE_HALF_ARC_DEG,
): number | null {
  const d = getRelativeBearingDiffDeg(targetBearingDeg, currentHeadingDeg);
  return Math.abs(d) <= halfArcDeg ? d : null;
}

/**
 * Pure 2D circular compass projection: computes signed shortest yaw delta in (-180, 180]
 * and clamps off-arc bearings (including 180° directly behind) to the nearest edge (-halfArc or +halfArc).
 * Never projects rear targets onto the center/top of the compass ribbon.
 */
export function getClampedCompassOffsetDeg(
  targetBearingDeg: number,
  currentHeadingDeg: number,
  halfArcDeg = COMPASS_VISIBLE_HALF_ARC_DEG,
): { offsetDeg: number; clamped: boolean; side: -1 | 0 | 1; rawDiffDeg: number } {
  const rawDiffDeg = getRelativeBearingDiffDeg(targetBearingDeg, currentHeadingDeg);
  if (rawDiffDeg < -halfArcDeg) {
    return { offsetDeg: -halfArcDeg, clamped: true, side: -1, rawDiffDeg };
  }
  if (rawDiffDeg > halfArcDeg) {
    return { offsetDeg: halfArcDeg, clamped: true, side: 1, rawDiffDeg };
  }
  return { offsetDeg: rawDiffDeg, clamped: false, side: 0, rawDiffDeg };
}

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function formatCardinalHeading(headingDeg: number): string {
  const norm = ((Math.round(headingDeg) % 360) + 360) % 360;
  const idx = Math.round(norm / 45) % 8;
  return `${COMPASS_POINTS[idx]} ${String(norm).padStart(3, '0')}°`;
}

/**
 * Pure compass heading from horizontal look direction vector (Three.js: -Z = North 0°, +X = East 90°, +Z = South 180°, -X = West 270°).
 * Falls back cleanly to yaw when looking nearly straight up or down.
 */
export function computeHeadingDegFromDir(dirX: number, dirZ: number, fallbackYawRad: number): number {
  const horiz = Math.hypot(dirX, dirZ);
  if (horiz > 0.05 && Number.isFinite(dirX) && Number.isFinite(dirZ)) {
    return (((Math.atan2(dirX, -dirZ) * 180) / Math.PI) % 360 + 360) % 360;
  }
  return (((-fallbackYawRad * 180) / Math.PI) % 360 + 360) % 360;
}

// ============================================================================
// Custom Player-Created Teams, 16x16 Pixel Emblems (Armband & Flag) & Claims
// ============================================================================

export const EMBLEM_SIZE = 16;
export const EMBLEM_PIXEL_COUNT = EMBLEM_SIZE * EMBLEM_SIZE; // 256

export interface CustomTeamDef {
  id: string;
  name: string;
  leaderId: string;
  leaderName: string;
  primaryHex: number;
  secondaryHex: number;
  /** Length-256 array of RGB hex strings (`#rrggbb`) or empty string `""` for transparent. */
  emblemPixels: string[];
  createdAtMs: number;
}

export function createBlankEmblem16x16(fillHex = ''): string[] {
  return Array.from({ length: EMBLEM_PIXEL_COUNT }, () => fillHex);
}

export function createDefaultTeamEmblem(primaryCss: string, secondaryCss = '#f4ead5'): string[] {
  const px = createBlankEmblem16x16(primaryCss);
  for (let y = 0; y < EMBLEM_SIZE; y++) {
    for (let x = 0; x < EMBLEM_SIZE; x++) {
      const border = x === 0 || y === 0 || x === 15 || y === 15;
      if (border) {
        px[y * EMBLEM_SIZE + x] = secondaryCss;
      }
      // Subtle bold diamond chevron
      const dx = Math.abs(x - 7.5);
      const dy = Math.abs(y - 7.5);
      if (Math.abs(dx + dy - 4.5) < 1.15) {
        px[y * EMBLEM_SIZE + x] = secondaryCss;
      }
    }
  }
  return px;
}

export function sanitizeEmblemPixels(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length !== EMBLEM_PIXEL_COUNT) {
    return createBlankEmblem16x16('');
  }
  return raw.map((p) => {
    if (typeof p !== 'string') return '';
    const trimmed = p.trim();
    if (!trimmed) return '';
    return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : '';
  });
}

export function sanitizeCustomTeam(raw: unknown): CustomTeamDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === 'string' ? o.id.trim().slice(0, 40) : '';
  const name = typeof o.name === 'string' ? o.name.trim().slice(0, 24) : '';
  if (!id || !name) return null;
  const leaderId = typeof o.leaderId === 'string' ? o.leaderId.slice(0, 64) : 'local';
  const leaderName = typeof o.leaderName === 'string' ? o.leaderName.slice(0, 24) : 'Survivor';
  const primaryHex =
    typeof o.primaryHex === 'number' && Number.isFinite(o.primaryHex) ? o.primaryHex & 0xffffff : 0xc85c28;
  const secondaryHex =
    typeof o.secondaryHex === 'number' && Number.isFinite(o.secondaryHex) ? o.secondaryHex & 0xffffff : 0xf2e8d5;
  const emblemPixels = sanitizeEmblemPixels(o.emblemPixels);
  const createdAtMs = typeof o.createdAtMs === 'number' && Number.isFinite(o.createdAtMs) ? o.createdAtMs : Date.now();
  return { id, name, leaderId, leaderName, primaryHex, secondaryHex, emblemPixels, createdAtMs };
}

export function createCustomTeam(opts: {
  name: string;
  leaderId: string;
  leaderName: string;
  primaryHex: number;
  secondaryHex?: number;
  emblemPixels?: string[];
}): CustomTeamDef {
  const safeName = opts.name.trim().slice(0, 24) || 'Frontier Crew';
  const slug = safeName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 18) || 'team';
  const id = `ct_${slug}_${Date.now().toString(36).slice(-4)}`;
  const primaryHex = opts.primaryHex & 0xffffff;
  const secondaryHex = (opts.secondaryHex ?? 0xf2e8d5) & 0xffffff;
  const pCss = `#${primaryHex.toString(16).padStart(6, '0')}`;
  const sCss = `#${secondaryHex.toString(16).padStart(6, '0')}`;
  const emblemPixels = opts.emblemPixels && opts.emblemPixels.length === EMBLEM_PIXEL_COUNT
    ? sanitizeEmblemPixels(opts.emblemPixels)
    : createDefaultTeamEmblem(pCss, sCss);
  return {
    id,
    name: safeName,
    leaderId: opts.leaderId,
    leaderName: opts.leaderName,
    primaryHex,
    secondaryHex,
    emblemPixels,
    createdAtMs: Date.now(),
  };
}

/** Draw a 16x16 team emblem onto a CanvasRenderingContext2D (crisp pixel-art). */
export function drawEmblem16x16ToCanvas(
  ctx: CanvasRenderingContext2D,
  emblemPixels: ReadonlyArray<string> | null | undefined,
  primaryHex: number,
  targetSize = 16,
): void {
  const baseCss = `#${(primaryHex & 0xffffff).toString(16).padStart(6, '0')}`;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = baseCss;
  ctx.fillRect(0, 0, targetSize, targetSize);
  if (!emblemPixels || emblemPixels.length !== EMBLEM_PIXEL_COUNT) return;
  const cell = targetSize / EMBLEM_SIZE;
  for (let y = 0; y < EMBLEM_SIZE; y++) {
    for (let x = 0; x < EMBLEM_SIZE; x++) {
      const col = emblemPixels[y * EMBLEM_SIZE + x];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(Math.floor(x * cell), Math.floor(y * cell), Math.ceil(cell), Math.ceil(cell));
    }
  }
}

export function renderEmblemDataUrl(
  emblemPixels: ReadonlyArray<string> | null | undefined,
  primaryHex: number,
  size = 64,
): string {
  if (typeof document === 'undefined') return '';
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  drawEmblem16x16ToCanvas(ctx, emblemPixels, primaryHex, size);
  return c.toDataURL('image/png');
}

export const CUSTOM_TEAMS_STORAGE_KEY = 'scarred_custom_teams_v1';

export function loadSavedCustomTeams(): CustomTeamDef[] {
  try {
    const raw = localStorage.getItem(CUSTOM_TEAMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeCustomTeam).filter((t): t is CustomTeamDef => t !== null);
  } catch {
    return [];
  }
}

export function saveCustomTeams(teams: ReadonlyArray<CustomTeamDef>): void {
  try {
    localStorage.setItem(CUSTOM_TEAMS_STORAGE_KEY, JSON.stringify(teams.slice(0, 24)));
  } catch {
    // ignore storage errors
  }
}

/**
 * Territory Flag Claim Eligibility Check:
 * Allowed if NO hostiles are in the area, OR if inside a town where >= 90% of alive NPCs
 * are passive/friendly to the player's team.
 */
export function canClaimTerritoryWithFlag(input: {
  hostilesNearby: number;
  inTown: boolean;
  totalTownNpcsAlive: number;
  passiveTownNpcs: number;
}): { allowed: boolean; reason: string; passiveRatio: number } {
  const passiveRatio =
    input.totalTownNpcsAlive > 0 ? input.passiveTownNpcs / input.totalTownNpcsAlive : 1;
  if (input.hostilesNearby <= 0) {
    return { allowed: true, reason: 'Area is clear of hostiles.', passiveRatio };
  }
  if (input.inTown && input.totalTownNpcsAlive > 0 && passiveRatio >= 0.9) {
    return {
      allowed: true,
      reason: `Town accepts your banner (${Math.round(passiveRatio * 100)}% passive).`,
      passiveRatio,
    };
  }
  if (input.inTown && input.totalTownNpcsAlive > 0) {
    return {
      allowed: false,
      reason: `Cannot claim: only ${Math.round(passiveRatio * 100)}% of town NPCs are passive (need 90%+).`,
      passiveRatio,
    };
  }
  return {
    allowed: false,
    reason: `Cannot claim: ${input.hostilesNearby} hostile(s) remain nearby.`,
    passiveRatio,
  };
}

/** Ping color threshold: green = good (<80ms), yellow = mid (80-159ms), red = high/poor (>=160ms). */
export function getPingColorCss(pingMs: number): string {
  if (!Number.isFinite(pingMs) || pingMs <= 0) return '#9aa0a6';
  if (pingMs < 80) return '#4ade80';
  if (pingMs < 160) return '#facc15';
  return '#f87171';
}

export type PlayerDeathCause =
  | 'horde'
  | 'infected'
  | 'raider'
  | 'predator'
  | 'fall'
  | 'illness'
  | 'infection'
  | 'poison'
  | 'radiation'
  | 'bleed'
  | 'starvation'
  | 'dehydration'
  | 'hypothermia'
  | 'drowning'
  | 'explosion'
  | 'fire'
  | 'pvp'
  | 'unknown';

export function formatTerrariaDeathMessage(
  playerName: string,
  cause: PlayerDeathCause | string,
  detail?: string,
): string {
  const name = (playerName || 'Survivor').trim();
  const c = String(cause || 'unknown').toLowerCase();
  if (c === 'horde' || c === 'infected' || c.includes('zombie')) {
    return `${name} was eaten by the horde.`;
  }
  if (c === 'raider') {
    return detail ? `${name} was gunned down by ${detail}.` : `${name} was cut down by raiders.`;
  }
  if (c === 'predator' || c.includes('wolf') || c.includes('bear') || c.includes('snake')) {
    return detail ? `${name} was mauled by a ${detail}.` : `${name} was torn apart by wildlife.`;
  }
  if (c === 'fall') return `${name} fell too high.`;
  if (c === 'illness' || c === 'infection') return `${name} fell to their illness.`;
  if (c === 'poison') return `${name} succumbed to poison.`;
  if (c === 'radiation') return `${name} dissolved in fallout.`;
  if (c === 'bleed') return `${name} bled out in the dust.`;
  if (c === 'starvation') return `${name} starved to death.`;
  if (c === 'dehydration') return `${name} dried up in the wastes.`;
  if (c === 'hypothermia') return `${name} froze solid.`;
  if (c === 'drowning') return `${name} ran out of air.`;
  if (c === 'exhaustion' || c === 'sleep') return `${name} collapsed from fatal exhaustion.`;
  if (c === 'explosion') return `${name} was blown to bits.`;
  if (c === 'fire') return `${name} went up in flames.`;
  if (c === 'pvp') return detail ? `${name} was eliminated by ${detail}.` : `${name} lost a gunfight.`;
  return detail ? `${name} fell to ${detail}.` : `${name} was claimed by the wastes.`;
}



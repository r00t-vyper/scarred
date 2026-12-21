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


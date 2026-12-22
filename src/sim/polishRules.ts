/**
 * Pure Simulation Rules for:
 * - Dynamic town & structure naming + discovery compass filtering
 * - Build radial wheel wall/floor scaling (preventing double floor+block clashes)
 * - Locational limb gore detection (head, left/right arm, left/right leg) for
 *   zombies, raiders/NPCs, and wildlife + downed-body shooting
 * - Car alarm 2-hit & 4-block jump drop trigger
 * - Arrow-only quiver compatibility rules for bows & crossbows
 */

export type GoreLimbKind = 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';

export type PoiIconKind =
  | 'town'
  | 'ranch'
  | 'watchtower'
  | 'mine'
  | 'farm'
  | 'checkpoint'
  | 'crash'
  | 'weed_farm'
  | 'campsite'
  | 'silo'
  | 'trailer_park'
  | 'suburb'
  | 'vault'
  | 'raider_camp'
  | 'ambulance';

const TOWN_PREFIXES = [
  'Redrock', 'Bitterroot', 'Copperhead', 'Sagebrush', 'Timberline', 'Ironwood',
  'Drycreek', 'Alder', 'Cinder', 'Windbreak', 'Blackpine', 'Silverbell',
  'Rattlesnake', 'Maverick', 'Buckhorn', 'Larkspur', 'Cedar', 'Ashen',
  'Flintlock', 'Elkhorn', 'Gravel', 'Highland', 'Deadwood', 'Cottonwood',
];

const TOWN_SUFFIXES = [
  'Crossing', 'Hollow', 'Junction', 'Gulch', 'Basin', 'Springs',
  'Flat', 'Bluff', 'Ridge', 'Fork', 'Bend', 'Creek',
  'Station', 'Landing', 'Butte', 'Grove', 'Pass', 'Mesa',
];

const KIND_LABELS: Record<PoiIconKind, readonly string[]> = {
  town: ['Town', 'Settlement', 'Outpost'],
  ranch: ['Ranch', 'Homestead', 'Corral'],
  watchtower: ['Lookout Tower', 'Fire Tower', 'Watchtower'],
  mine: ['Mine Shaft', 'Drift Mine', 'Quarry'],
  farm: ['Farmstead', 'Orchard', 'Fields'],
  checkpoint: ['Checkpoint', 'Roadblock', 'Post'],
  crash: ['Crash Site', 'Wreckage'],
  weed_farm: ['Grow Camp', 'Greenhouse'],
  campsite: ['Campsite', 'Camp', 'Bivouac'],
  silo: ['Grain Silo', 'Feed Tower', 'Silo'],
  trailer_park: ['Trailer Park', 'Motor Court', 'Lot'],
  suburb: ['Subdivision', 'Heights', 'Acres'],
  vault: ['Bunker', 'Vault', 'Shelter'],
  raider_camp: ['Raider Camp', 'Hideout', 'Den'],
  ambulance: ['Ambulance Wreck', 'Med Evac'],
};

function hashInt(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Generates a memorable, deterministic frontier name for any town or structure
 * based on world coordinates, seed, and POI kind.
 */
export function generateDynamicPoiName(
  kind: string,
  x: number,
  z: number,
  seed: number,
  fallbackName?: string,
): string {
  const safeKind = (kind in KIND_LABELS ? kind : 'town') as PoiIconKind;
  if (safeKind === 'crash' && fallbackName?.includes('SC-482')) return fallbackName;
  const gx = Math.round(x / 8);
  const gz = Math.round(z / 8);
  const h = hashInt(gx, gz, seed ^ safeKind.length * 97);
  const prefix = TOWN_PREFIXES[h % TOWN_PREFIXES.length];
  if (safeKind === 'town') {
    const suffix = TOWN_SUFFIXES[(h >>> 7) % TOWN_SUFFIXES.length];
    return `${prefix} ${suffix}`;
  }
  const labels = KIND_LABELS[safeKind];
  const label = labels[(h >>> 9) % labels.length];
  return `${prefix} ${label}`;
}

export const COMPASS_POI_VISIBLE_RANGE_M = 135;

export interface CompassPoiCandidate {
  id: string;
  name: string;
  kind: string;
  x: number;
  z: number;
  discovered: boolean;
}

export interface CompassPoiMarker {
  id: string;
  name: string;
  kind: string;
  bearingDeg: number;
  distanceM: number;
}

/**
 * Returns ONLY discovered POIs that are within `maxRangeM` of the player,
 * sorted closest-first, capped so the compass stays crisp and uncluttered.
 */
export function computeVisibleCompassPois(
  pois: readonly CompassPoiCandidate[],
  playerX: number,
  playerZ: number,
  maxRangeM: number = COMPASS_POI_VISIBLE_RANGE_M,
  maxCount = 6,
): CompassPoiMarker[] {
  const maxSq = maxRangeM * maxRangeM;
  const out: CompassPoiMarker[] = [];
  for (let i = 0; i < pois.length; i++) {
    const p = pois[i];
    if (!p.discovered) continue;
    const dx = p.x - playerX;
    const dz = p.z - playerZ;
    const dSq = dx * dx + dz * dz;
    if (dSq > maxSq) continue;
    const distanceM = Math.sqrt(dSq);
    const bearingDeg = (((Math.atan2(dx, -dz) * 180) / Math.PI) % 360 + 360) % 360;
    out.push({ id: p.id, name: p.name, kind: p.kind, bearingDeg, distanceM });
  }
  out.sort((a, b) => a.distanceM - b.distanceM);
  return out.slice(0, maxCount);
}

// ── Locational Limb Gore Detection ───────────────────────────────────────────

/**
 * Determines the exact anatomical limb hit from the 3D world-space impact point
 * relative to the target's base position and facing yaw (forward = +Z).
 */
export function resolveLocationalGoreLimb(
  hitX: number,
  hitY: number,
  hitZ: number,
  entX: number,
  entY: number,
  entZ: number,
  entYaw: number,
  heightM = 1.82,
  isProneOrDead = false,
): GoreLimbKind {
  const h = Math.max(0.6, heightM);
  // Lateral vector (anatomical right side of entity facing +Z rotated by yaw: fwd x up = (-cos(yaw), 0, sin(yaw)))
  const rightX = -Math.cos(entYaw);
  const rightZ = Math.sin(entYaw);
  const dx = hitX - entX;
  const dz = hitZ - entZ;
  const side = dx * rightX + dz * rightZ;

  if (isProneOrDead) {
    // Fallen body laid along forward (+Z) axis
    const fwdX = Math.sin(entYaw);
    const fwdZ = Math.cos(entYaw);
    const along = dx * fwdX + dz * fwdZ;
    if (along >= 0.42) return 'head';
    if (along <= -0.18) return side >= 0 ? 'rightLeg' : 'leftLeg';
    return side >= 0 ? 'rightArm' : 'leftArm';
  }

  const relY = hitY - entY;
  if (relY >= h * 0.78) return 'head';
  if (relY <= h * 0.44) return side >= 0 ? 'rightLeg' : 'leftLeg';
  // Mid-body: outer flank = arm, upper shoulder edges also favor arm
  return side >= 0 ? 'rightArm' : 'leftArm';
}

// ── Car Alarm 2-Hit & 8-Block Jump Trigger ───────────────────────────────────

/** 8 half-voxels × 0.5m = 4.0m drop onto a car roof/hood triggers its alarm (normal jumps never set it off). */
export const CAR_ALARM_FALL_BLOCKS = 8;
export const CAR_ALARM_FALL_HEIGHT_M = CAR_ALARM_FALL_BLOCKS * 0.5;
export const CAR_ALARM_REQUIRED_HITS = 2;

export function shouldFallTriggerCarAlarm(fallDistanceM: number, alreadyAlarmed: boolean, alreadyExploded: boolean): boolean {
  if (alreadyAlarmed || alreadyExploded) return false;
  return fallDistanceM >= CAR_ALARM_FALL_HEIGHT_M;
}

// ── Arrow-Only Quiver Compatibility ──────────────────────────────────────────

export function isBowOrCrossbowWeapon(weaponCode: string): boolean {
  const c = (weaponCode || '').toLowerCase();
  return c.includes('bow') || c.includes('crossbow');
}

export function isArrowQuiverAttachment(attachmentId: string): boolean {
  const id = (attachmentId || '').toLowerCase();
  return id.includes('quiver');
}

export function isUniversalOrBowAttachmentAllowed(
  weaponCode: string,
  attachmentId: string,
  allowedCrossbowSlots?: ReadonlySet<string>,
  attachmentSlot?: string,
): boolean {
  const wLower = (weaponCode || '').toLowerCase();
  const isBowOrXbow = isBowOrCrossbowWeapon(wLower);
  if (isArrowQuiverAttachment(attachmentId)) {
    return isBowOrXbow;
  }
  if (wLower.includes('crossbow') && attachmentSlot) {
    // Crossbow explicitly accepts sight (optic), stock, underbarrel, and quiver (mag)
    if (allowedCrossbowSlots && !allowedCrossbowSlots.has(attachmentSlot)) {
      return false;
    }
  }
  // Regular firearms must NOT accept arrow-based bow attachments
  if (!isBowOrXbow && (attachmentId.includes('quiver') || attachmentId.includes('bow_'))) {
    return false;
  }
  return true;
}

// ── Build Wall/Floor Scale Helper ────────────────────────────────────────────

export const MIN_BUILD_WALL_SCALE = 1;
export const MAX_BUILD_WALL_SCALE = 5;

export function clampBuildScale(scale: number): number {
  return Math.max(MIN_BUILD_WALL_SCALE, Math.min(MAX_BUILD_WALL_SCALE, Math.round(scale)));
}

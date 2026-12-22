/**
 * Vehicle Alarm, Explosion Escalation, Off-FOV Wave Spawning & Town Defense Events
 *
 * Pure simulation helpers decoupled from Three.js so every rule is deterministic and unit-testable.
 */

export const VEHICLE_PROP_KINDS = [
  'broken_pickup',
  'broken_sedan',
  'broken_ambulance',
  'moving_truck',
] as const;

export type VehiclePropKind = (typeof VEHICLE_PROP_KINDS)[number];

export function isVehiclePropKind(kind: string): kind is VehiclePropKind {
  return (
    kind === 'broken_pickup' ||
    kind === 'broken_sedan' ||
    kind === 'broken_ambulance' ||
    kind === 'moving_truck'
  );
}

export function getVehicleMaxHp(kind: string): number {
  if (kind === 'moving_truck') return 820;
  if (kind === 'broken_ambulance') return 640;
  return 520;
}

/** Melee strikes dent doors and trigger alarms without blowing up vehicles immediately. */
export function getVehicleMeleeDamageScale(): number {
  return 0.28;
}

export function getVehicleHitHalfExtents(kind: string): { hx: number; hy: number; hz: number } {
  if (kind === 'moving_truck') return { hx: 2.98, hy: 2.68, hz: 1.24 };
  if (kind === 'broken_ambulance') return { hx: 2.22, hy: 2.28, hz: 1.01 };
  if (kind === 'broken_pickup') return { hx: 2.08, hy: 1.70, hz: 0.94 };
  return { hx: 1.94, hy: 1.44, hz: 0.86 };
}

export interface VehicleAlarmEntry {
  remaining: number;
  beepAccum: number;
  beepHigh: boolean;
  alertAccum: number;
  spawnAccum: number;
  spawnedZombies: number;
  maxSpawnZombies: number;
  raiderScoutQueued: boolean;
  x: number;
  y: number;
  z: number;
  elapsed: number;
}

export interface PendingScoutWave {
  id: number;
  kind: 'raider_scout' | 'zombie_wave';
  reason: 'car_alarm' | 'explosion';
  targetX: number;
  targetZ: number;
  delaySec: number;
  count: number;
  nearTownName?: string;
}

/**
 * Picks a ground spawn point strictly outside the player's camera forward FOV cone.
 * Guarantees zombies and raiders attracted by alarms or explosions don't pop into view directly ahead.
 */
export function pickOffFovSpawnPoint(
  playerX: number,
  playerZ: number,
  playerYaw: number,
  targetX: number,
  targetZ: number,
  minDistM = 28,
  maxDistM = 48,
  rand: () => number = Math.random,
  halfFovRad = (70 * Math.PI) / 180,
): { x: number; z: number } {
  // Forward unit vector matching engine yaw convention (yaw = 0 looks along -Z)
  const fwdX = -Math.sin(playerYaw);
  const fwdZ = -Math.cos(playerYaw);
  const cosLimit = Math.cos(Math.max(0.55, Math.min(Math.PI * 0.85, halfFovRad)));

  // Anchor between target and player so hostiles approach the noise source naturally
  const anchorX = playerX * 0.55 + targetX * 0.45;
  const anchorZ = playerZ * 0.55 + targetZ * 0.45;

  for (let attempt = 0; attempt < 24; attempt++) {
    const ang = rand() * Math.PI * 2;
    const dist = minDistM + rand() * Math.max(2, maxDistM - minDistM);
    const x = anchorX + Math.cos(ang) * dist;
    const z = anchorZ + Math.sin(ang) * dist;

    const dxP = x - playerX;
    const dzP = z - playerZ;
    const lenP = Math.hypot(dxP, dzP);
    if (lenP < minDistM * 0.8) continue;

    const dot = (dxP * fwdX + dzP * fwdZ) / lenP;
    if (dot < cosLimit) {
      return { x, z };
    }
  }

  // Deterministic fallback strictly behind the player
  const backDist = minDistM + 6;
  const sideJitter = (rand() - 0.5) * 14;
  const rightX = Math.cos(playerYaw);
  const rightZ = -Math.sin(playerYaw);
  return {
    x: playerX - fwdX * backDist + rightX * sideJitter,
    z: playerZ - fwdZ * backDist + rightZ * sideJitter,
  };
}

export function createVehicleAlarmEntry(x: number, y: number, z: number): VehicleAlarmEntry {
  return {
    remaining: 18.0,
    beepAccum: 0,
    beepHigh: true,
    alertAccum: 0,
    spawnAccum: 1.5, // First off-FOV zombie wave arrives promptly once alarm blares
    spawnedZombies: 0,
    maxSpawnZombies: 8,
    raiderScoutQueued: false,
    x,
    y,
    z,
    elapsed: 0,
  };
}

export function createExplosionEscalation(
  id: number,
  x: number,
  z: number,
  rand: () => number = Math.random,
  nearTownName?: string,
): { immediateZombieCount: number; pendingWaves: PendingScoutWave[] } {
  const immediateZombieCount = 5 + Math.floor(rand() * 3); // 5..7 zombies drawn immediately off-FOV
  const raiderDelay = 9.5 + rand() * 5.5; // 9.5..15s later raiders come to scout the blast!
  const raiderCount = 2 + Math.floor(rand() * 2); // 2..3 scouts
  const followUpZombieDelay = 5.5 + rand() * 3.0;
  return {
    immediateZombieCount,
    pendingWaves: [
      {
        id: id * 10 + 1,
        kind: 'zombie_wave',
        reason: 'explosion',
        targetX: x,
        targetZ: z,
        delaySec: followUpZombieDelay,
        count: 3 + Math.floor(rand() * 2),
        nearTownName,
      },
      {
        id: id * 10 + 2,
        kind: 'raider_scout',
        reason: 'explosion',
        targetX: x,
        targetZ: z,
        delaySec: raiderDelay,
        count: raiderCount,
        nearTownName,
      },
    ],
  };
}

export type TownThreatKind = 'zombies' | 'raiders' | 'mixed';

export interface TownDefenseState {
  townId: string;
  townName: string;
  centerX: number;
  centerZ: number;
  radiusM: number;
  threatKind: TownThreatKind;
  remainingZombies: number;
  remainingRaiders: number;
  killsByPlayer: number;
  npcsAlive: number;
  npcsLost: number;
  initialNpcCount: number;
  calmTimerSec: number;
  durationSec: number;
  repReward: number;
  scripReward: number;
  status: 'active' | 'victory' | 'failed';
  notified: boolean;
}

export interface TownDefenseStepResult {
  justStarted: boolean;
  justWon: boolean;
  justFailed: boolean;
  repDelta: number;
  scripDelta: number;
}

/**
 * Evaluates living threats inside a town's defense perimeter and advances the active defense event.
 * Fires a DEFEND "<townName>" alert whenever zombies or raiders threaten living townspeople.
 */
export function evaluateTownDefenseStep(
  current: TownDefenseState | null,
  town: { id: string; name: string; x: number; z: number; radiusM?: number },
  zombiesInTown: number,
  raidersInTown: number,
  npcsAlive: number,
  initialNpcCount: number,
  dt: number,
): { state: TownDefenseState | null; result: TownDefenseStepResult } {
  const result: TownDefenseStepResult = {
    justStarted: false,
    justWon: false,
    justFailed: false,
    repDelta: 0,
    scripDelta: 0,
  };

  const totalThreats = zombiesInTown + raidersInTown;
  const radiusM = town.radiusM ?? 48;
  const threatKind: TownThreatKind =
    raidersInTown > 0 && zombiesInTown > 0
      ? 'mixed'
      : raidersInTown > 0
        ? 'raiders'
        : 'zombies';

  if (!current || current.status !== 'active') {
    const significantThreat = raidersInTown > 0 || zombiesInTown >= 2;
    if (significantThreat && npcsAlive > 0) {
      const next: TownDefenseState = {
        townId: town.id,
        townName: town.name,
        centerX: town.x,
        centerZ: town.z,
        radiusM,
        threatKind,
        remainingZombies: zombiesInTown,
        remainingRaiders: raidersInTown,
        killsByPlayer: 0,
        npcsAlive,
        npcsLost: Math.max(0, initialNpcCount - npcsAlive),
        initialNpcCount: Math.max(1, initialNpcCount),
        calmTimerSec: 0,
        durationSec: 0,
        repReward: threatKind === 'raiders' ? 55 : threatKind === 'mixed' ? 75 : 35,
        scripReward: threatKind === 'raiders' ? 85 : threatKind === 'mixed' ? 120 : 45,
        status: 'active',
        notified: true,
      };
      result.justStarted = true;
      return { state: next, result };
    }
    return { state: null, result };
  }

  current.remainingZombies = zombiesInTown;
  current.remainingRaiders = raidersInTown;
  current.durationSec += Math.max(0, dt);
  current.npcsAlive = npcsAlive;
  current.npcsLost = Math.max(current.npcsLost, Math.max(0, current.initialNpcCount - npcsAlive));

  // Escalate threatKind & reward if raiders join a zombie attack!
  if (raidersInTown > 0 && current.threatKind === 'zombies') {
    current.threatKind = 'mixed';
    current.repReward = Math.max(current.repReward, 75);
    current.scripReward = Math.max(current.scripReward, 120);
  } else if (raidersInTown > 0 && zombiesInTown > 0) {
    current.threatKind = 'mixed';
  }

  if (npcsAlive <= 0) {
    current.status = 'failed';
    result.justFailed = true;
    result.repDelta = -20;
    return { state: current, result };
  }

  if (totalThreats === 0) {
    current.calmTimerSec += Math.max(0, dt);
    if (current.calmTimerSec >= 2.2) {
      current.status = 'victory';
      result.justWon = true;
      const killBonus = Math.min(35, current.killsByPlayer * 6);
      result.repDelta = current.killsByPlayer > 0 ? current.repReward + killBonus : Math.round(current.repReward * 0.45);
      result.scripDelta = current.killsByPlayer > 0 ? current.scripReward + current.killsByPlayer * 8 : 0;
      return { state: current, result };
    }
  } else {
    current.calmTimerSec = 0;
  }

  return { state: current, result };
}

export interface DefendableTownCandidate {
  id: string;
  name: string;
  kind: string;
  x: number;
  z: number;
  discovered: boolean;
}

/**
 * Selects the best defendable town POI: strictly ignores undiscovered towns.
 * Prefers the active defense town if still discovered, otherwise the closest discovered town to the player.
 */
export function pickDefendableTownPoi(
  pois: ReadonlyArray<DefendableTownCandidate>,
  playerX: number,
  playerZ: number,
  activeTownId?: string | null,
): DefendableTownCandidate | null {
  if (activeTownId) {
    const active = pois.find((p) => p.kind === 'town' && p.discovered && p.id === activeTownId);
    if (active) return active;
  }
  let best: DefendableTownCandidate | null = null;
  let bestDistSq = Infinity;
  for (let i = 0; i < pois.length; i++) {
    const p = pois[i];
    if (p.kind !== 'town' || !p.discovered) continue;
    const dx = p.x - playerX;
    const dz = p.z - playerZ;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = p;
    }
  }
  return best;
}


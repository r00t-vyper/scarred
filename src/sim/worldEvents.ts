export type WorldEventKind = 'airdrop' | 'raider_ambush' | 'airdrop_raiders' | 'distress_cache';

export interface ActiveAirdrop {
  id: number;
  x: number;
  y: number;
  targetGroundY: number;
  z: number;
  landed: boolean;
  looted: boolean;
  raidersDispatched: boolean;
  smokeTimer: number;
  beaconTimer: number;
  ageSec: number;
  label: string;
}

export interface ActiveDistressCache {
  id: number;
  x: number;
  y: number;
  z: number;
  looted: boolean;
  smokeTimer: number;
  beepTimer: number;
  ageSec: number;
  label: string;
}

export interface PdaEventPing {
  id: number;
  kind: WorldEventKind;
  x: number;
  z: number;
  label: string;
  ageSec: number;
  maxAgeSec: number;
}

let nextEventId = 1;

export function resetWorldEventIds(): void {
  nextEventId = 1;
}

export function createAirdropEvent(
  x: number,
  z: number,
  groundY: number,
  label = 'Supply Airdrop Beacon',
): { drop: ActiveAirdrop; ping: PdaEventPing } {
  const id = nextEventId++;
  return {
    drop: {
      id,
      x,
      y: groundY + 72,
      targetGroundY: groundY,
      z,
      landed: false,
      looted: false,
      raidersDispatched: false,
      smokeTimer: 0,
      beaconTimer: 0,
      ageSec: 0,
      label,
    },
    ping: {
      id,
      kind: 'airdrop',
      x,
      z,
      label,
      ageSec: 0,
      maxAgeSec: 280,
    },
  };
}

export function createDistressCacheEvent(
  x: number,
  z: number,
  groundY: number,
  label = 'Distress Beacon Cache',
): { cache: ActiveDistressCache; ping: PdaEventPing } {
  const id = nextEventId++;
  return {
    cache: {
      id,
      x,
      y: groundY,
      z,
      looted: false,
      smokeTimer: 0,
      beepTimer: 0,
      ageSec: 0,
      label,
    },
    ping: {
      id,
      kind: 'distress_cache',
      x,
      z,
      label,
      ageSec: 0,
      maxAgeSec: 320,
    },
  };
}

export function createAmbushPing(
  x: number,
  z: number,
  label = 'Raider Ambush Contact',
): PdaEventPing {
  const id = nextEventId++;
  return {
    id,
    kind: 'raider_ambush',
    x,
    z,
    label,
    ageSec: 0,
    maxAgeSec: 180,
  };
}

export function createAirdropRaidersPing(
  x: number,
  z: number,
  label = 'Raiders Moving on Airdrop',
): PdaEventPing {
  const id = nextEventId++;
  return {
    id,
    kind: 'airdrop_raiders',
    x,
    z,
    label,
    ageSec: 0,
    maxAgeSec: 180,
  };
}

export function stepAirdrops(
  drops: ActiveAirdrop[],
  pings: PdaEventPing[],
  dt: number,
): {
  justLanded: ActiveAirdrop[];
  smokeSpawns: Array<{ x: number; y: number; z: number }>;
  beaconPulses: ActiveAirdrop[];
} {
  const justLanded: ActiveAirdrop[] = [];
  const smokeSpawns: Array<{ x: number; y: number; z: number }> = [];
  const beaconPulses: ActiveAirdrop[] = [];

  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.ageSec += dt;
    if (!d.landed) {
      d.y = Math.max(d.targetGroundY, d.y - 6.8 * dt);
      if (d.y <= d.targetGroundY + 0.01) {
        d.y = d.targetGroundY;
        d.landed = true;
        justLanded.push(d);
      }
    }
    if (!d.looted && d.ageSec < 420) {
      d.smokeTimer -= dt;
      if (d.smokeTimer <= 0) {
        d.smokeTimer = d.landed ? 0.22 : 0.34;
        smokeSpawns.push({ x: d.x + 0.45, y: d.y + 0.85, z: d.z + 0.32 });
      }
      if (d.landed) {
        d.beaconTimer -= dt;
        if (d.beaconTimer <= 0) {
          d.beaconTimer = 2.6;
          beaconPulses.push(d);
        }
      }
    }
    if ((d.looted && d.ageSec > 90) || d.ageSec > 900) {
      drops.splice(i, 1);
    }
  }

  for (let i = pings.length - 1; i >= 0; i--) {
    pings[i].ageSec += dt;
    if (pings[i].ageSec >= pings[i].maxAgeSec) {
      pings.splice(i, 1);
    }
  }

  return { justLanded, smokeSpawns, beaconPulses };
}

/**
 * Checks every landed airdrop against the current solid voxel/ground surface beneath it.
 * If the supporting tree/platform was chopped, burned, or collapsed, marks the crate falling again.
 */
export function recheckAirdropSupport(
  drops: ActiveAirdrop[],
  getSupportY: (x: number, y: number, z: number) => number,
): ActiveAirdrop[] {
  const resumed: ActiveAirdrop[] = [];
  for (let i = 0; i < drops.length; i++) {
    const d = drops[i];
    if (!d.landed) continue;
    const supportY = getSupportY(d.x, d.y + 0.25, d.z);
    if (supportY < d.y - 0.18) {
      d.targetGroundY = supportY;
      d.landed = false;
      resumed.push(d);
    }
  }
  return resumed;
}

export function stepDistressCaches(
  caches: ActiveDistressCache[],
  dt: number,
): {
  smokeSpawns: Array<{ x: number; y: number; z: number }>;
  beepPulses: ActiveDistressCache[];
} {
  const smokeSpawns: Array<{ x: number; y: number; z: number }> = [];
  const beepPulses: ActiveDistressCache[] = [];

  for (let i = caches.length - 1; i >= 0; i--) {
    const c = caches[i];
    c.ageSec += dt;
    if (!c.looted && c.ageSec < 480) {
      c.smokeTimer -= dt;
      if (c.smokeTimer <= 0) {
        c.smokeTimer = 0.28;
        smokeSpawns.push({ x: c.x + 0.38, y: c.y + 0.45, z: c.z + 0.2 });
      }
      c.beepTimer -= dt;
      if (c.beepTimer <= 0) {
        c.beepTimer = 3.2;
        beepPulses.push(c);
      }
    }
    if ((c.looted && c.ageSec > 60) || c.ageSec > 900) {
      caches.splice(i, 1);
    }
  }

  return { smokeSpawns, beepPulses };
}

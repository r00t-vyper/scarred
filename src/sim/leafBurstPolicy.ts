/**
 * Pure, unit-testable falling leaf burst retention & delayed fade policy.
 *
 * Contract:
 *  - Shooting a leaf block NEVER clears or cancels already-falling leaves from earlier shots.
 *  - When fewer than FULL_PLAYOUT_BURST_THRESHOLD (6) shot bursts are active, every leaf
 *    from those shots falls all the way down to the ground, rests briefly, then smoothly fades out.
 *  - Once 6 or more shot bursts overlap (or pool saturation rises), oldest bursts receive a
 *    graceful staggered fade delay rather than popping out abruptly.
 */

export const FULL_PLAYOUT_SHOT_THRESHOLD = 6;
export const DEFAULT_GROUND_REST_SEC = 2.8;
export const DEFAULT_LEAF_FADE_SEC = 1.15;
export const OVERLOAD_FADE_DELAY_BASE_SEC = 0.45;
export const OVERLOAD_FADE_DELAY_STEP_SEC = 0.22;

export interface LeafBurstRecord {
  burstId: number;
  createdAtSec: number;
  leafCount: number;
}

export interface LeafFadeSchedule {
  fadeDelayAfterGroundSec: number;
  fadeDurationSec: number;
  acceleratedFade: boolean;
}

export class LeafBurstTracker {
  private nextId = 1;
  private activeBursts: LeafBurstRecord[] = [];

  beginBurst(nowSec: number, leafCount: number): number {
    const burstId = this.nextId++;
    this.activeBursts.push({ burstId, createdAtSec: nowSec, leafCount: Math.max(1, leafCount) });
    return burstId;
  }

  /** Removes bursts that have zero remaining live leaves. */
  pruneDeadBursts(liveBurstIds: ReadonlySet<number>): void {
    this.activeBursts = this.activeBursts.filter((b) => liveBurstIds.has(b.burstId));
  }

  getActiveBurstCount(): number {
    return this.activeBursts.length;
  }

  getBursts(): readonly LeafBurstRecord[] {
    return this.activeBursts;
  }

  /**
   * Computes whether a specific burst should play out completely on the ground or
   * begin a delayed staggered fade-out due to 6+ overlapping bursts.
   */
  getFadeScheduleForBurst(burstId: number, activeCountOverride?: number): LeafFadeSchedule {
    const count = activeCountOverride ?? this.activeBursts.length;
    if (count < FULL_PLAYOUT_SHOT_THRESHOLD) {
      return {
        fadeDelayAfterGroundSec: DEFAULT_GROUND_REST_SEC,
        fadeDurationSec: DEFAULT_LEAF_FADE_SEC,
        acceleratedFade: false,
      };
    }
    const idx = this.activeBursts.findIndex((b) => b.burstId === burstId);
    const overload = count - (FULL_PLAYOUT_SHOT_THRESHOLD - 1);
    const isOlder = idx >= 0 && idx < overload;
    if (isOlder) {
      return {
        fadeDelayAfterGroundSec: OVERLOAD_FADE_DELAY_BASE_SEC + idx * OVERLOAD_FADE_DELAY_STEP_SEC,
        fadeDurationSec: 0.72,
        acceleratedFade: true,
      };
    }
    return {
      fadeDelayAfterGroundSec: DEFAULT_GROUND_REST_SEC,
      fadeDurationSec: DEFAULT_LEAF_FADE_SEC,
      acceleratedFade: false,
    };
  }

  reset(): void {
    this.activeBursts = [];
  }
}

/**
 * Pure opacity curve for a single falling/grounded leaf particle.
 * Returns [0..1]. Shot leaves stay 100% opaque while falling and resting on the ground,
 * then smoothly fade out once `groundAge >= fadeDelayAfterGroundSec`.
 */
export function computeLeafOpacity(params: {
  isShotLeaf: boolean;
  grounded: boolean;
  life: number;
  maxLife: number;
  groundAge: number;
  fadeDelayAfterGroundSec: number;
  fadeDurationSec: number;
}): number {
  if (params.isShotLeaf) {
    if (!params.grounded) {
      // Allow a very long airborne cap so tall canopy leaves always reach the ground first
      const airStartFade = Math.max(8.0, params.maxLife - params.fadeDurationSec);
      if (params.life <= airStartFade) return 1;
      return Math.max(0, 1 - (params.life - airStartFade) / Math.max(0.1, params.fadeDurationSec));
    }
    if (params.groundAge <= params.fadeDelayAfterGroundSec) return 1;
    const t = (params.groundAge - params.fadeDelayAfterGroundSec) / Math.max(0.1, params.fadeDurationSec);
    return Math.max(0, 1 - t);
  }
  const fadeStart = params.maxLife * 0.72;
  if (params.life <= fadeStart) return 1;
  return Math.max(0, 1 - (params.life - fadeStart) / Math.max(0.1, params.maxLife - fadeStart));
}

/**
 * Chooses the best slot index when allocating a new leaf in a fixed-size pool.
 * Protects active `<6`-burst shot leaves by preferring:
 *   1) inactive slots
 *   2) ambient (non-shot) leaves
 *   3) already-fading/grounded oldest shot leaves
 *   4) oldest shot leaf as absolute last resort
 */
export function pickLeafSlotIndex(
  slots: ReadonlyArray<{ active: boolean; isShotLeaf: boolean; grounded: boolean; life: number; groundAge: number }>,
  activeCap: number,
  isNewShotLeaf: boolean,
): number {
  const cap = Math.max(1, Math.min(slots.length, activeCap));
  for (let i = 0; i < cap; i++) {
    if (!slots[i].active) return i;
  }
  if (!isNewShotLeaf) {
    // Ambient wind leaf must never overwrite a shot leaf burst!
    let bestAmbient = -1;
    let bestLife = -1;
    for (let i = 0; i < cap; i++) {
      const s = slots[i];
      if (!s.isShotLeaf && s.life > bestLife) {
        bestLife = s.life;
        bestAmbient = i;
      }
    }
    return bestAmbient; // -1 means skip spawning ambient leaf while pool is full of shot leaves
  }
  let bestAmbient = -1;
  let bestAmbientLife = -1;
  let bestGrounded = -1;
  let bestGroundAge = -1;
  let oldestAny = 0;
  let oldestAnyLife = -1;
  for (let i = 0; i < cap; i++) {
    const s = slots[i];
    if (!s.isShotLeaf && s.life > bestAmbientLife) {
      bestAmbientLife = s.life;
      bestAmbient = i;
    }
    if (s.isShotLeaf && s.grounded && s.groundAge > bestGroundAge) {
      bestGroundAge = s.groundAge;
      bestGrounded = i;
    }
    if (s.life > oldestAnyLife) {
      oldestAnyLife = s.life;
      oldestAny = i;
    }
  }
  if (bestAmbient >= 0) return bestAmbient;
  if (bestGrounded >= 0) return bestGrounded;
  return oldestAny;
}

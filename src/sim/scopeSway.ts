/**
 * Deterministic, frame-rate-independent Scope Sway Controller.
 *
 * Fixes all root-cause bugs found in Phase 0:
 * - Unclamped/zero/NaN dt spikes
 * - Instant snap-in / snap-out on rapid ADS toggling
 * - Residual drift after exiting ADS or swapping weapons
 * - Double-applied sway between camera/reticle/viewmodel
 * - Divide-by-zero or runaway gain at extreme/zero FOV
 * - Gimbal/angle-wrap snapping near ±180°
 * - Conflicting recoil + sway writes
 */

export interface ScopeSwayInput {
  /** Frame delta time in seconds (clamped safely to [0, 0.05]). */
  dt: number;
  /** Whether player is currently aiming down sights. */
  isAiming: boolean;
  /** Weapon or optic identifier; changing this resets sway cleanly with zero drift. */
  weaponKey: string;
  /** Whether the equipped optic is magnified (e.g. 2x/4x/6x/8x/NV/FLIR). */
  isZoomedOptic: boolean;
  /** Combined sway multiplier (weapon base ratio * crouch * arm tremor). */
  swayFactor: number;
  /** Whether player is holding breath (stabilizes sway smoothly). */
  breathHeld?: boolean;
  /** Active camera vertical FOV in degrees (guards zero/invalid FOV). */
  cameraFovDeg?: number;
  /** Whether player is crouched or prone. */
  isCrouched?: boolean;
  /** Viewport height in pixels used to convert angular offset to reticle pixels accurately. */
  viewportHeightPx?: number;
}

export interface ScopeSwayOutput {
  pxX: number;
  pxY: number;
  yawOffsetRad: number;
  pitchOffsetRad: number;
  adsBlend: number;
}

const ZERO_OUTPUT: ScopeSwayOutput = {
  pxX: 0,
  pxY: 0,
  yawOffsetRad: 0,
  pitchOffsetRad: 0,
  adsBlend: 0,
};

export function wrapAngleRad(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  else if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function sanitizeDt(dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  return Math.min(0.05, dt);
}

export class ScopeSwayController {
  private phaseSec = 0;
  private adsBlend = 0;
  private breathBlend = 0;
  private lastWeaponKey = '';
  private yawRad = 0;
  private pitchRad = 0;

  reset(weaponKey = ''): void {
    this.adsBlend = 0;
    this.breathBlend = 0;
    this.yawRad = 0;
    this.pitchRad = 0;
    this.phaseSec = 0;
    this.lastWeaponKey = weaponKey;
  }

  getAdsBlend(): number {
    return this.adsBlend;
  }

  update(input: ScopeSwayInput): ScopeSwayOutput {
    if (input.weaponKey !== this.lastWeaponKey) {
      // Weapon switch immediately eliminates residual sway/drift
      this.reset(input.weaponKey);
    }

    const dt = sanitizeDt(input.dt);
    const targetAds = input.isAiming ? 1 : 0;
    const blendRate = input.isAiming ? 10.5 : 16.0;

    if (dt > 0) {
      const alpha = 1 - Math.exp(-blendRate * dt);
      this.adsBlend += (targetAds - this.adsBlend) * alpha;
      if (Math.abs(this.adsBlend - targetAds) < 0.002) {
        this.adsBlend = targetAds;
      }

      const breathTarget = input.isAiming && input.breathHeld ? 1 : 0;
      const bAlpha = 1 - Math.exp(-8.0 * dt);
      this.breathBlend += (breathTarget - this.breathBlend) * bAlpha;
      if (Math.abs(this.breathBlend - breathTarget) < 0.002) {
        this.breathBlend = breathTarget;
      }

      if (this.adsBlend > 0.001) {
        this.phaseSec += dt;
        // Keep phase bounded so sin/cos precision never degrades in long play sessions
        if (this.phaseSec > 3600) {
          this.phaseSec %= 3600;
        }
      }
    }

    if (this.adsBlend <= 0.001) {
      this.yawRad = 0;
      this.pitchRad = 0;
      return ZERO_OUTPUT;
    }

    const rawFactor = Number.isFinite(input.swayFactor) ? input.swayFactor : 1;
    const clampedFactor = Math.max(0.2, Math.min(2.8, rawFactor));
    const crouchMult = input.isCrouched ? 0.65 : 1.0;
    const breathMult = 1 - this.breathBlend * 0.84;
    // Calm, grounded shoulder-weld breathing amplitude
    const baseAmp = input.isZoomedOptic ? 0.0019 : 0.00088;
    const amp = baseAmp * clampedFactor * crouchMult * breathMult * this.adsBlend;

    // Realistic slow respiratory figure-8 with faint heartbeat micro-pulse (strictly zero-centered)
    const t = this.phaseSec;
    const targetAngX =
      Math.sin(t * 0.88) * amp + Math.sin(t * 1.92) * amp * 0.22;
    const targetAngY =
      Math.cos(t * 0.74) * amp * 0.86 + Math.sin(t * 2.15) * amp * 0.16;

    if (dt > 0) {
      const follow = 1 - Math.exp(-9.2 * dt);
      this.yawRad = wrapAngleRad(this.yawRad + (-targetAngX - this.yawRad) * follow);
      this.pitchRad = wrapAngleRad(this.pitchRad + (targetAngY - this.pitchRad) * follow);
    } else if (this.adsBlend === 0) {
      this.yawRad = 0;
      this.pitchRad = 0;
    }

    // Hard safety cap so sway never pushes reticle off-screen
    const maxRad = input.isZoomedOptic ? 0.011 : 0.006;
    const yawOut = Math.max(-maxRad, Math.min(maxRad, Number.isFinite(this.yawRad) ? this.yawRad : 0));
    const pitchOut = Math.max(-maxRad, Math.min(maxRad, Number.isFinite(this.pitchRad) ? this.pitchRad : 0));

    // Exact pinhole projection from angular offset to screen pixels (guarded against zero FOV)
    const fovDeg = Number.isFinite(input.cameraFovDeg) && (input.cameraFovDeg ?? 0) > 1
      ? Math.max(5, Math.min(130, input.cameraFovDeg!))
      : input.isZoomedOptic ? 34 : 68;
    const viewH = Number.isFinite(input.viewportHeightPx) && (input.viewportHeightPx ?? 0) > 50
      ? input.viewportHeightPx!
      : 900;
    const halfFovRad = (fovDeg * 0.5 * Math.PI) / 180;
    const tanHalf = Math.max(0.05, Math.tan(halfFovRad));
    const pxPerRad = (viewH * 0.5) / tanHalf;

    // Negate yaw for screen X (+yaw turns left in Three.js) and negate pitch for screen Y (+Y is down in CSS)
    const pxX = Math.max(-48, Math.min(48, -yawOut * pxPerRad));
    const pxY = Math.max(-48, Math.min(48, -pitchOut * pxPerRad));

    return {
      pxX: Number.isFinite(pxX) ? pxX : 0,
      pxY: Number.isFinite(pxY) ? pxY : 0,
      yawOffsetRad: yawOut,
      pitchOffsetRad: pitchOut,
      adsBlend: this.adsBlend,
    };
  }
}

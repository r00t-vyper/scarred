/**
 * Pure firearm fire-mode logic (semi / burst / auto) and fall-impact feedback math.
 * Decoupled from Three.js/DOM so unit tests can verify behavior directly.
 */

export type FireMode = 'semi' | 'burst' | 'auto';

export interface WeaponFireModeSpec {
  modes: readonly FireMode[];
  defaultMode: FireMode;
  burstCount: number;
}

const FIRE_MODE_SPECS: Record<string, WeaponFireModeSpec> = {
  // Full-auto / select-fire assault & battle rifles
  wpn_akm_762: { modes: ['auto', 'semi'], defaultMode: 'auto', burstCount: 3 },
  wpn_ar15_556: { modes: ['semi', 'burst', 'auto'], defaultMode: 'semi', burstCount: 3 },
  wpn_scar_h_308: { modes: ['auto', 'semi'], defaultMode: 'auto', burstCount: 3 },
  wpn_aug_a3_556: { modes: ['auto', 'burst', 'semi'], defaultMode: 'auto', burstCount: 3 },
  wpn_famas_f1_556: { modes: ['burst', 'auto', 'semi'], defaultMode: 'burst', burstCount: 3 },
  wpn_galil_ace_762: { modes: ['auto', 'semi'], defaultMode: 'auto', burstCount: 3 },
  // SMGs / PDWs / machine pistols
  wpn_mp5_smg: { modes: ['auto', 'burst', 'semi'], defaultMode: 'auto', burstCount: 3 },
  wpn_p90_pdw_57: { modes: ['auto', 'semi'], defaultMode: 'auto', burstCount: 3 },
  wpn_vector_45_smg: { modes: ['auto', 'burst', 'semi'], defaultMode: 'auto', burstCount: 2 },
  wpn_ump45_smg: { modes: ['auto', 'burst', 'semi'], defaultMode: 'auto', burstCount: 2 },
  wpn_uzi_micro_9mm: { modes: ['auto', 'semi'], defaultMode: 'auto', burstCount: 3 },
  wpn_mac10_9mm_machine: { modes: ['auto', 'semi'], defaultMode: 'auto', burstCount: 3 },
  // Automatic box-fed shotgun
  wpn_saiga_12ga_auto: { modes: ['semi', 'auto'], defaultMode: 'semi', burstCount: 3 },
};

const SEMI_ONLY: WeaponFireModeSpec = {
  modes: ['semi'],
  defaultMode: 'semi',
  burstCount: 1,
};

export function getWeaponFireModeSpec(weaponCode: string): WeaponFireModeSpec {
  return FIRE_MODE_SPECS[weaponCode] ?? SEMI_ONLY;
}

export function getWeaponFireModes(weaponCode: string): readonly FireMode[] {
  return getWeaponFireModeSpec(weaponCode).modes;
}

export function getDefaultFireMode(weaponCode: string): FireMode {
  return getWeaponFireModeSpec(weaponCode).defaultMode;
}

export function resolveFireMode(weaponCode: string, requested?: FireMode | null): FireMode {
  const spec = getWeaponFireModeSpec(weaponCode);
  if (requested && spec.modes.includes(requested)) return requested;
  return spec.defaultMode;
}

export function cycleFireMode(weaponCode: string, current?: FireMode | null): FireMode {
  const spec = getWeaponFireModeSpec(weaponCode);
  if (spec.modes.length <= 1) return spec.modes[0];
  const cur = resolveFireMode(weaponCode, current);
  const idx = spec.modes.indexOf(cur);
  return spec.modes[(idx + 1) % spec.modes.length];
}

export function getBurstRoundCount(weaponCode: string, mode: FireMode): number {
  if (mode !== 'burst') return 1;
  return Math.max(2, getWeaponFireModeSpec(weaponCode).burstCount);
}

export function isHoldToFireMode(mode: FireMode): boolean {
  return mode === 'auto';
}

export function formatFireModeLabel(mode: FireMode): string {
  if (mode === 'auto') return 'AUTO';
  if (mode === 'burst') return 'BURST';
  return 'SEMI';
}

export interface FallFeedback {
  /** Normalized camera dip impulse (0..1) applied to jump/landing spring */
  landingDip: number;
  /** Downward vertical camera kick in meters */
  camDipMeters: number;
  /** Additional camera trauma shake (0..0.75) */
  traumaAdd: number;
  /** Peak dizzy chromatic aberration intensity (0..1) */
  chromaticAberration: number;
  /** Duration of chromatic aberration effect in seconds */
  chromaticDurationSec: number;
  /** True if impact speed is severe enough to cause a leg bone fracture */
  causesFracture: boolean;
}

/**
 * Pure mapping from vertical landing impact speed (m/s) to camera bob, screen shake,
 * dizzy chromatic aberration, and heavy fracture threshold (matches character.ts 14.5 m/s).
 */
export function computeFallFeedback(landedImpactMs: number): FallFeedback {
  const impact = Math.max(0, Number.isFinite(landedImpactMs) ? landedImpactMs : 0);
  if (impact < 1.2) {
    return {
      landingDip: 0,
      camDipMeters: 0,
      traumaAdd: 0,
      chromaticAberration: 0,
      chromaticDurationSec: 0,
      causesFracture: false,
    };
  }
  const norm = Math.min(1, (impact - 1.2) / 14.8);
  const landingDip = Math.min(1, 0.14 + norm * 0.86);
  const camDipMeters = Math.min(0.32, 0.035 + norm * norm * 0.285);
  const traumaAdd = impact > 5.0 ? Math.min(0.75, ((impact - 5.0) / 12.0) * 0.65) : 0;
  const causesFracture = impact > 14.5;
  const chromaticAberration =
    impact > 10.5 ? Math.min(1, 0.35 + ((impact - 10.5) / 6.5) * 0.65) : 0;
  const chromaticDurationSec =
    chromaticAberration > 0 ? Math.min(1.6, 0.85 + chromaticAberration * 0.55) : 0;

  return {
    landingDip,
    camDipMeters,
    traumaAdd,
    chromaticAberration,
    chromaticDurationSec,
    causesFracture,
  };
}

/** Jump takeoff bob impulse (subtle upward anticipation then settle). */
export const JUMP_BOB_IMPULSE = 0.085;

/**
 * Detects whether any limb zone transitioned from unfractured -> fractured.
 * Useful for playing the bone crunch audio cue accurately on both falls and combat hits.
 */
export function detectNewlyFracturedZone(
  before: Record<string, boolean>,
  after: Record<string, { fractured: boolean }>,
): { zone: string | null; isLeg: boolean } {
  for (const [zone, state] of Object.entries(after)) {
    if (state.fractured && !before[zone]) {
      return { zone, isLeg: zone === 'leftLeg' || zone === 'rightLeg' };
    }
  }
  return { zone: null, isLeg: false };
}

/**
 * Lightweight zero-allocation pub/sub bus for high-frequency HUD pulse overlays
 * (shot recoil vignette, ADS sustained-fire tunnel, chromatic edge aberration,
 * and gore blood-splash slide). Driving these directly via DOM refs avoids
 * 31 Hz root React App re-renders during gunfights while keeping motion smooth.
 */

export interface HudPulseState {
  shotVignetteTimer: number;
  shotVignetteIntensity: number;
  adsFireVignette: number;
  chromaticAberration: number;
  bloodSplashAlpha: number;
  bloodSplashSlidePx: number;
  bloodSplashVariant: number;
}

type PulseListener = (state: HudPulseState) => void;

const _state: HudPulseState = {
  shotVignetteTimer: 0,
  shotVignetteIntensity: 0.16,
  adsFireVignette: 0,
  chromaticAberration: 0,
  bloodSplashAlpha: 0,
  bloodSplashSlidePx: 0,
  bloodSplashVariant: 0,
};

const _listeners = new Set<PulseListener>();

export function getHudPulseState(): HudPulseState {
  return _state;
}

export function subscribeHudPulse(listener: PulseListener): () => void {
  _listeners.add(listener);
  listener(_state);
  return () => {
    _listeners.delete(listener);
  };
}

export function publishHudPulse(
  shotVignetteTimer: number,
  shotVignetteIntensity: number,
  adsFireVignette: number,
  chromaticAberration: number,
  bloodSplashAlpha: number,
  bloodSplashSlidePx: number,
  bloodSplashVariant: number,
): void {
  if (
    _state.shotVignetteTimer === shotVignetteTimer &&
    _state.shotVignetteIntensity === shotVignetteIntensity &&
    _state.adsFireVignette === adsFireVignette &&
    _state.chromaticAberration === chromaticAberration &&
    _state.bloodSplashAlpha === bloodSplashAlpha &&
    _state.bloodSplashSlidePx === bloodSplashSlidePx &&
    _state.bloodSplashVariant === bloodSplashVariant
  ) {
    return;
  }
  _state.shotVignetteTimer = shotVignetteTimer;
  _state.shotVignetteIntensity = shotVignetteIntensity;
  _state.adsFireVignette = adsFireVignette;
  _state.chromaticAberration = chromaticAberration;
  _state.bloodSplashAlpha = bloodSplashAlpha;
  _state.bloodSplashSlidePx = bloodSplashSlidePx;
  _state.bloodSplashVariant = bloodSplashVariant;
  for (const listener of _listeners) listener(_state);
}

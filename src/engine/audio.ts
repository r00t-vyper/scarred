/**
 * Procedural Web Audio Engine with Stereo Canyon/Indoor Reverb, Solo Violin Title Theme & Frontier Ambience
 *
 * - Noticeably louder, punchier caliber-specific gunshots with balanced pixel crunch & chest-thump kick
 * - Eerie solo bowed Violin Title Screen theme (starts on title, fades out cleanly on deployment)
 * - 2 Distant Woods Scream variants & 2 Distant Wolf Howl variants (more frequent on Full Moon nights!)
 * - Quiet Plane Crash ELT alarm beep, fire crackle, explosion boom, bow twang, handsaw push-pull stroke,
 *   mining chip, melee cleave, ladder rung step, quest/skill chime, and lively day/night wilderness ambience
 */

import type { ImpactMaterialKind } from '../sim/materialImpact';
import { HighlineAudioAssets } from './audioAssets';

export const MAX_3D_VOICES = 56;
export const MAX_ZOMBIE_GROANS = 6;
export const MAX_GUNSHOT_VOICES = 14;
export const HRTF_MAX_DIST_M = 28;
export const MAX_AUDIO_DIST_M = 96;

/** Pure distance-squared pre-culling check before allocating any Web Audio nodes. */
export function shouldCullVoiceDistSq(distSq: number, maxDistM = MAX_AUDIO_DIST_M): boolean {
  return !Number.isFinite(distSq) || distSq > maxDistM * maxDistM;
}

/** 2-tier spatialization LOD: close threats/gunfire use HRTF, distant ambient emitters use equalpower. */
export function chooseSpatialPanningModel(distM: number, isHighPriority = false): PanningModelType {
  return isHighPriority || distM < HRTF_MAX_DIST_M ? 'HRTF' : 'equalpower';
}

/** Realistic distance air-absorption lowpass frequency (~16 kHz close -> ~1.1 kHz far). */
export function computeAirAbsorptionHz(distM: number, occlusionLossDb = 0): number {
  const d = Math.max(0, Math.min(MAX_AUDIO_DIST_M, distM));
  const distCutoff = 16000 * Math.pow(1100 / 16000, d / MAX_AUDIO_DIST_M);
  const occFactor = Math.pow(0.5, Math.max(0, Math.min(24, occlusionLossDb)) / 10);
  return Math.max(420, Math.min(18000, distCutoff * occFactor));
}

/**
 * Smooth gain attenuation when many gunshots overlap during rapid/full-auto fire
 * so the master compressor stays punchy instead of pumping or distorting.
 */
export function computeGunshotRapidFireScale(activeVoices: number): number {
  const n = Math.max(0, Math.floor(Number.isFinite(activeVoices) ? activeVoices : 0));
  if (n <= 1) return 1.0;
  return Math.max(0.56, 1.0 / Math.sqrt(1 + (n - 1) * 0.24));
}

/**
 * Decides which secondary gunshot layers to schedule under heavy rapid fire so
 * primary muzzle bark + transient + chest thump never get starved.
 */
export function selectGunshotLayers(activeVoices: number): {
  includeTail: boolean;
  includeShell: boolean;
  includeSubOctave: boolean;
  includeCrack: boolean;
} {
  const n = Math.max(0, Math.floor(Number.isFinite(activeVoices) ? activeVoices : 0));
  return {
    includeTail: n < 4,
    includeShell: n < 4,
    includeSubOctave: n < 7,
    includeCrack: n < 10,
  };
}

export class HighlineAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private brownNoiseBuffer: AudioBuffer | null = null;
  private crunchBuffer: AudioBuffer | null = null;
  private gritCurve: Float32Array<ArrayBuffer> | null = null;
  private gritShaper: WaveShaperNode | null = null;
  private gritShaperPool: WaveShaperNode[] = [];
  private gritShaperCursor = 0;
  private masterGain: GainNode | null = null;
  private gasMaskFilter: BiquadFilterNode | null = null;
  private gasMaskMuffled = false;
  private sfxBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private weaponsBus: GainNode | null = null;
  private uiBus: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private outdoorReverb: ConvolverNode | null = null;
  private indoorReverb: ConvolverNode | null = null;
  private caveReverb: ConvolverNode | null = null;
  private outdoorWetGain: GainNode | null = null;
  private indoorWetGain: GainNode | null = null;
  private caveWetGain: GainNode | null = null;
  private activeReverbMode: 'outdoor' | 'indoor' | 'cave' | null = null;
  private reverbSendBuses: GainNode[] = [];
  private activeSfxVoices = 0;
  private activeZombieGroans = 0;
  private activeGunshots = 0;
  private readonly maxActiveSfxVoices = MAX_3D_VOICES;
  private sharedGunLp: BiquadFilterNode | null = null;
  private sharedGunGain: GainNode | null = null;
  private sharedImpactLp: BiquadFilterNode | null = null;
  private sharedImpactGain: GainNode | null = null;
  readonly assets = new HighlineAudioAssets();
  private lastZombieGroanMs = 0;
  private lastWaterSplashMs = 0;
  private lastPaddleSplashMs = 0;
  private lastSwimStrokeMs = 0;
  private lastOcclusionLossDb = 0;
  private currentBiomeId = 'sage_plains';

  private windSrc: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private riverSrc: AudioBufferSourceNode | null = null;
  private riverFilter: BiquadFilterNode | null = null;
  private riverGain: GainNode | null = null;
  private birdTimer = 3.0;
  private wildlifeAmbTimer = 8.0;
  private isIndoors = false;
  private isInCave = false;
  private titleMusicActive = false;
  private titleMusicTimer: number | null = null;
  private titleMusicStep = 0;
  private titleDroneCleanup: (() => void) | null = null;
  private titleDroneTimeoutId: number | null = null;
  private readonly pendingCleanupTimers = new Set<number>();
  private titleGestureDetach: (() => void) | null = null;
  private listenerUpSet = false;
  private lastListenerX = NaN;
  private lastListenerY = NaN;
  private lastListenerZ = NaN;
  private lastListenerFx = NaN;
  private lastListenerFy = NaN;
  private lastListenerFz = NaN;
  private lastWindTargetFreq = NaN;
  private lastAmbienceTargetGain = NaN;
  private masterVolume = 0.85;
  muted = false;

  private createImpulseResponse(
    ctx: AudioContext,
    durationSec: number,
    decay: number,
    slapDelaySec: number,
  ): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * durationSec);
    const buf = ctx.createBuffer(2, len, rate);
    const slapSample = Math.floor(slapDelaySec * rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        let env = Math.pow(1 - t, decay);
        if (slapSample > 0 && Math.abs(i - slapSample) < rate * 0.04) {
          env += 0.24 * (1 - Math.abs(i - slapSample) / (rate * 0.04));
        }
        // Subtle air-absorption lowpass so reflections get darker naturally over time
        const coef = 0.28 + 0.42 * t;
        const raw = (Math.random() * 2 - 1) * env * 0.58;
        lp += (raw - lp) * (1 - coef * 0.65);
        data[i] = lp;
      }
    }
    return buf;
  }

  unlock(): void {
    if (this.muted) return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        const len = this.ctx.sampleRate * 2;
        this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

        // Warm earthy brown/pink-tilted noise for gritty footsteps, wind rumble & chest impacts
        this.brownNoiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const bData = this.brownNoiseBuffer.getChannelData(0);
        let bLast = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          bLast = (bLast + 0.06 * white) / 1.06;
          bData[i] = Math.max(-1, Math.min(1, bLast * 3.1 + white * 0.22));
        }

        // Gentle warm tape saturation curve (no harsh digital clipping)
        const curve = new Float32Array(new ArrayBuffer(512 * 4));
        for (let i = 0; i < 512; i++) {
          const x = (i * 2) / 511 - 1;
          curve[i] = Math.tanh(x * 1.45) / Math.tanh(1.45);
        }
        this.gritCurve = curve;
        this.gritShaper = null;
        this.gritShaperPool = Array.from({ length: 24 }, () => {
          const ws = this.ctx!.createWaveShaper();
          ws.curve = curve;
          ws.oversample = 'none';
          return ws;
        });
        this.gritShaperCursor = 0;

        // Organic pink/textured noise (replaces harsh aliased sample-and-hold bitcrusher)
        this.crunchBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const cData = this.crunchBuffer.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856;
          b4 = 0.55000 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.0168980;
          const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.095;
          b6 = w * 0.115926;
          cData[i] = Math.max(-1, Math.min(1, pink * 1.15));
        }

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

        // Studio master bus conditioning: trim sub-rumble, add low-mid warmth, tame harsh 3-6 kHz fizz, and glue peaks cleanly
        const masterHp = this.ctx.createBiquadFilter();
        masterHp.type = 'highpass';
        masterHp.frequency.value = 38;
        masterHp.Q.value = 0.6;

        const masterWarmth = this.ctx.createBiquadFilter();
        masterWarmth.type = 'lowshelf';
        masterWarmth.frequency.value = 115;
        masterWarmth.gain.value = 2.0;

        const masterDeHarsh = this.ctx.createBiquadFilter();
        masterDeHarsh.type = 'peaking';
        masterDeHarsh.frequency.value = 3600;
        masterDeHarsh.Q.value = 1.1;
        masterDeHarsh.gain.value = -4.2;

        const masterAirShelf = this.ctx.createBiquadFilter();
        masterAirShelf.type = 'highshelf';
        masterAirShelf.frequency.value = 6800;
        masterAirShelf.gain.value = -3.8;

        const masterComp = this.ctx.createDynamicsCompressor();
        masterComp.threshold.value = -12;
        masterComp.knee.value = 14;
        masterComp.ratio.value = 3.2;
        masterComp.attack.value = 0.005;
        masterComp.release.value = 0.085;

        this.gasMaskFilter = this.ctx.createBiquadFilter();
        this.gasMaskFilter.type = 'lowpass';
        this.gasMaskFilter.frequency.value = this.gasMaskMuffled ? 4200 : 20000;
        this.gasMaskFilter.Q.value = 0.55;
        this.masterGain
          .connect(masterHp)
          .connect(masterWarmth)
          .connect(masterDeHarsh)
          .connect(masterAirShelf)
          .connect(masterComp)
          .connect(this.gasMaskFilter)
          .connect(this.ctx.destination);

        // Separate Gain Buses (SFX, Ambience, Weapons, UI) — balanced to avoid ear fatigue
        this.sfxBus = this.ctx.createGain();
        this.sfxBus.gain.value = 0.92;
        this.sfxBus.connect(this.masterGain);

        this.ambienceBus = this.ctx.createGain();
        this.ambienceBus.gain.value = 0.78;
        this.ambienceBus.connect(this.masterGain);

        this.weaponsBus = this.ctx.createGain();
        this.weaponsBus.gain.value = 0.88;
        this.weaponsBus.connect(this.masterGain);

        this.uiBus = this.ctx.createGain();
        this.uiBus.gain.value = 0.52;
        this.uiBus.connect(this.masterGain);

        this.dryBus = this.ctx.createGain();
        this.dryBus.gain.value = 1.0;
        this.dryBus.connect(this.sfxBus);

        this.sharedGunLp = this.ctx.createBiquadFilter();
        this.sharedGunLp.type = 'lowpass';
        this.sharedGunLp.frequency.value = 14000;
        this.sharedGunLp.Q.value = 0.7;
        this.sharedGunGain = this.ctx.createGain();
        this.sharedGunGain.gain.value = 1.0;
        this.sharedGunLp.connect(this.sharedGunGain).connect(this.weaponsBus);

        this.sharedImpactLp = this.ctx.createBiquadFilter();
        this.sharedImpactLp.type = 'lowpass';
        this.sharedImpactLp.frequency.value = 6000;
        this.sharedImpactLp.Q.value = 0.8;
        this.sharedImpactGain = this.ctx.createGain();
        this.sharedImpactGain.gain.value = 1.0;
        this.sharedImpactLp.connect(this.sharedImpactGain).connect(this.sfxBus);

        this.outdoorReverb = this.ctx.createConvolver();
        this.outdoorReverb.buffer = this.createImpulseResponse(this.ctx, 1.95, 2.3, 0.25);
        this.outdoorWetGain = this.ctx.createGain();
        this.outdoorWetGain.gain.value = 0.3;
        this.outdoorReverb.connect(this.outdoorWetGain).connect(this.masterGain);

        this.indoorReverb = this.ctx.createConvolver();
        this.indoorReverb.buffer = this.createImpulseResponse(this.ctx, 0.62, 3.2, 0.04);
        this.indoorWetGain = this.ctx.createGain();
        this.indoorWetGain.gain.value = 0.0;
        this.indoorReverb.connect(this.indoorWetGain).connect(this.masterGain);

        this.caveReverb = this.ctx.createConvolver();
        this.caveReverb.buffer = this.createImpulseResponse(this.ctx, 2.85, 1.55, 0.19);
        this.caveWetGain = this.ctx.createGain();
        this.caveWetGain.gain.value = 0.0;
        this.caveReverb.connect(this.caveWetGain).connect(this.masterGain);

        // 4 pooled reverb send buses (0.25, 0.50, 0.75, 0.95) gated to only the active convolver so inactive 5.42s FFT IRs do not run continuously.
        this.reverbSendBuses = [0.25, 0.5, 0.75, 0.95].map((amt) => {
          const g = this.ctx!.createGain();
          g.gain.value = amt;
          return g;
        });
        this.activeReverbMode = null;
        this.updateReverbRouting(false, false);

        this.windSrc = this.ctx.createBufferSource();
        this.windSrc.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
        this.windSrc.loop = true;
        this.windFilter = this.ctx.createBiquadFilter();
        this.windFilter.type = 'bandpass';
        this.windFilter.frequency.value = 260;
        this.windFilter.Q.value = 0.85;
        this.windGain = this.ctx.createGain();
        this.windGain.gain.value = 0.018;
        this.windSrc.connect(this.windFilter).connect(this.windGain).connect(this.ambienceBus ?? this.masterGain);
        this.windSrc.start();

        this.riverFilter = this.ctx.createBiquadFilter();
        this.riverFilter.type = 'bandpass';
        this.riverFilter.frequency.value = 920;
        this.riverFilter.Q.value = 0.85;
        this.riverGain = this.ctx.createGain();
        this.riverGain.gain.value = 0.0;
        this.riverFilter.connect(this.riverGain).connect(this.ambienceBus ?? this.masterGain);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().then(() => {
          if (this.titleMusicActive && this.ctx?.state === 'running') {
            this.ensureTitleDrone();
          }
        }).catch(() => {});
      } else if (this.titleMusicActive && this.ctx.state === 'running') {
        this.ensureTitleDrone();
      }
    } catch {
      // Ignore audio errors in headless environments
    }
  }

  /** Very subtle atmospheric low-pass muffle when wearing a respirator or gas mask. */
  setGasMaskMuffle(active: boolean): void {
    if (this.gasMaskMuffled === active) return;
    this.gasMaskMuffled = active;
    if (!this.ctx || !this.gasMaskFilter) return;
    const t = this.ctx.currentTime;
    this.gasMaskFilter.frequency.setTargetAtTime(active ? 4200 : 20000, t, 0.14);
    this.gasMaskFilter.Q.setTargetAtTime(active ? 0.8 : 0.55, t, 0.14);
  }

  private audioPreset: 'headphones' | 'tv' = 'headphones';
  private sfxVolumeMult = 0.9;
  private gunfireVolumeMult = 1.0;
  private ambienceVolumeMult = 0.72;
  private reverbAmountMult = 0.65;
  private spatialStrength = 1.0;

  setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.05);
    }
  }

  setAudioConfig(cfg: {
    masterVolume?: number;
    audioPreset?: 'headphones' | 'tv';
    sfxVolume?: number;
    gunfireVolume?: number;
    ambienceVolume?: number;
    reverbAmount?: number;
    spatialStrength?: number;
  }): void {
    if (typeof cfg.masterVolume === 'number') this.setMasterVolume(cfg.masterVolume);
    if (cfg.audioPreset === 'tv' || cfg.audioPreset === 'headphones') this.audioPreset = cfg.audioPreset;
    if (typeof cfg.sfxVolume === 'number') this.sfxVolumeMult = Math.max(0, Math.min(1, cfg.sfxVolume));
    if (typeof cfg.gunfireVolume === 'number') this.gunfireVolumeMult = Math.max(0, Math.min(1, cfg.gunfireVolume));
    if (typeof cfg.ambienceVolume === 'number') this.ambienceVolumeMult = Math.max(0, Math.min(1, cfg.ambienceVolume));
    if (typeof cfg.reverbAmount === 'number') this.reverbAmountMult = Math.max(0, Math.min(1, cfg.reverbAmount));
    if (typeof cfg.spatialStrength === 'number') this.spatialStrength = Math.max(0.2, Math.min(1.5, cfg.spatialStrength));

    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(0.92 * this.sfxVolumeMult, t, 0.05);
    if (this.weaponsBus) this.weaponsBus.gain.setTargetAtTime(0.88 * this.gunfireVolumeMult, t, 0.05);
    if (this.ambienceBus) this.ambienceBus.gain.setTargetAtTime(0.78 * this.ambienceVolumeMult, t, 0.08);
    if (this.outdoorWetGain) this.outdoorWetGain.gain.setTargetAtTime(0.28 * this.reverbAmountMult, t, 0.08);
  }

  /**
   * Plays a directional 3D muffled/reverberant gunshot from a remote player or distant shooter,
   * scaled by distance, relative bearing, TV/Headphones preset, and spatial strength.
   */
  playRemoteGunshot(
    distanceM: number,
    pan: number,
    lowpassHz: number,
    reverbSend: number,
    suppressed = false,
    isShotgun = false,
  ): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const presetScale = this.audioPreset === 'tv' ? 0.65 : 1.0;
    const clampedPan = Math.max(-1, Math.min(1, pan * presetScale * this.spatialStrength));
    const maxRange = suppressed ? 65 : 185;
    if (distanceM > maxRange) return;

    const falloff = Math.pow(Math.max(0, 1 - distanceM / maxRange), 1.45);
    const vol = (suppressed ? 0.11 : isShotgun ? 0.42 : 0.3) * falloff * this.gunfireVolumeMult;
    if (vol < 0.008) return;

    if (this.activeGunshots >= MAX_GUNSHOT_VOICES) return;
    const rapidScale = computeGunshotRapidFireScale(this.activeGunshots);
    const volScaled = vol * rapidScale;
    this.activeGunshots++;
    let gunReleased = false;
    let gunFallbackTimer = 0;
    const releaseGun = () => {
      if (gunReleased) return;
      gunReleased = true;
      if (gunFallbackTimer) {
        window.clearTimeout(gunFallbackTimer);
        this.pendingCleanupTimers.delete(gunFallbackTimer);
        gunFallbackTimer = 0;
      }
      this.activeGunshots = Math.max(0, this.activeGunshots - 1);
    };

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const topFreq = this.audioPreset === 'tv' ? 8400 : 14000;
    const cutoff = suppressed ? Math.max(480, Math.min(2200, lowpassHz * 0.72)) : Math.max(420, Math.min(topFreq, lowpassHz));
    const tail = isShotgun ? 0.36 : suppressed ? 0.075 : 0.24;
    const durSec = tail + Math.min(suppressed ? 0.11 : 0.32, distanceM * 0.002);
    const endTime = t + durSec;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(volScaled, t + (suppressed ? 0.002 : 0.004));
    g.gain.exponentialRampToValueAtTime(0.001, t + tail + Math.min(suppressed ? 0.08 : 0.28, distanceM * 0.0015));

    // Per-voice filter prevents overlapping remote gunshots from cross-modulating or double-routing
    const lp = this.ctx.createBiquadFilter();
    lp.type = suppressed ? 'bandpass' : 'lowpass';
    lp.frequency.setValueAtTime(cutoff, t);
    lp.Q.value = suppressed ? 1.15 : 0.7;
    src.connect(lp).connect(g);

    const effReverb = Math.min(
      0.95,
      reverbSend * this.reverbAmountMult * (suppressed ? 0.28 : 1.0) * (this.audioPreset === 'tv' ? 0.85 : 1.0),
    );
    const routed = this.routeSfx(g, effReverb, src, clampedPan, true);
    if (!routed) {
      try { src.disconnect(); lp.disconnect(); g.disconnect(); } catch { /* ignore */ }
      releaseGun();
      return;
    }
    gunFallbackTimer = window.setTimeout(releaseGun, Math.ceil((durSec + 0.5) * 1000));
    this.pendingCleanupTimers.add(gunFallbackTimer);
    src.addEventListener('ended', () => {
      try { lp.disconnect(); } catch { /* ignore */ }
      releaseGun();
    }, { once: true });
    src.start(t);
    src.stop(endTime);

    // Distant low-end thump for unsuppressed rifles/shotguns; tight pneumatic puff for suppressed
    if (suppressed && distanceM < 45) {
      const sOsc = this.ctx.createOscillator();
      sOsc.type = 'sine';
      sOsc.frequency.setValueAtTime(118, t);
      sOsc.frequency.exponentialRampToValueAtTime(48, t + 0.055);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(volScaled * 0.65, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.062);
      sOsc.connect(sg);
      if (this.routeSfx(sg, effReverb * 0.35, sOsc, clampedPan)) {
        sOsc.start(t);
        sOsc.stop(t + 0.07);
      }
    } else if (!suppressed && distanceM < 130 && this.activeGunshots < 10) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isShotgun ? 115 : 155, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.12);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(volScaled * 0.55, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(og);
      if (this.routeSfx(og, effReverb * 0.65, osc, clampedPan)) {
        osc.start(t);
        osc.stop(t + 0.15);
      }
    }
  }

  private canPlaySfx(): boolean {
    return (
      !this.muted &&
      this.ctx !== null &&
      this.ctx.state === 'running' &&
      this.activeSfxVoices < this.maxActiveSfxVoices
    );
  }

  private routeSfx(
    node: AudioNode,
    reverbSend = 0.45,
    sourceNode?: AudioScheduledSourceNode,
    pan = 0,
    isPriorityWeapon = false,
  ): boolean {
    if (!this.ctx || !this.dryBus) return false;
    const voiceCap = isPriorityWeapon ? this.maxActiveSfxVoices + 12 : this.maxActiveSfxVoices;
    if (this.activeSfxVoices >= voiceCap) {
      // Softly shed excess overlapping foley voices so rapid gunfire/footsteps never stall Web Audio
      if (node instanceof GainNode) {
        try { node.gain.value = 0; } catch { /* ignore */ }
      }
      if (sourceNode) {
        try { sourceNode.disconnect(); } catch { /* ignore */ }
      }
      return false;
    }
    this.activeSfxVoices++;
    let outNode: AudioNode = node;
    let panner: StereoPannerNode | undefined;
    if (Math.abs(pan) > 0.025 && typeof this.ctx.createStereoPanner === 'function') {
      try {
        panner = this.ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), this.ctx.currentTime);
        node.connect(panner);
        outNode = panner;
      } catch {
        outNode = node;
      }
    }
    outNode.connect(this.dryBus);
    if (reverbSend > 0 && this.reverbSendBuses.length === 4) {
      const idx = reverbSend < 0.36 ? 0 : reverbSend < 0.62 ? 1 : reverbSend < 0.84 ? 2 : 3;
      outNode.connect(this.reverbSendBuses[idx]);
    }
    let cleaned = false;
    let fallbackTimerId = 0;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (fallbackTimerId) {
        window.clearTimeout(fallbackTimerId);
        this.pendingCleanupTimers.delete(fallbackTimerId);
        fallbackTimerId = 0;
      }
      try { node.disconnect(); } catch { /* already disconnected */ }
      if (panner) {
        try { panner.disconnect(); } catch { /* already disconnected */ }
      }
      this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
    };
    if (sourceNode) {
      // Use addEventListener so caller-registered ended handlers (e.g. activeGunshots release) are never clobbered
      sourceNode.addEventListener('ended', cleanup, { once: true });
      fallbackTimerId = window.setTimeout(cleanup, 3200);
      this.pendingCleanupTimers.add(fallbackTimerId);
    } else {
      fallbackTimerId = window.setTimeout(cleanup, 2600);
      this.pendingCleanupTimers.add(fallbackTimerId);
    }
    return true;
  }

  dispose(): void {
    this.stopTitleMusic();
    if (this.titleDroneTimeoutId !== null) {
      window.clearTimeout(this.titleDroneTimeoutId);
      this.titleDroneTimeoutId = null;
    }
    for (const id of this.pendingCleanupTimers) {
      window.clearTimeout(id);
    }
    this.pendingCleanupTimers.clear();
    if (this.titleGestureDetach) {
      this.titleGestureDetach();
      this.titleGestureDetach = null;
    }
    try {
      this.windSrc?.stop();
      this.windSrc?.disconnect();
    } catch { /* already stopped */ }
    try {
      this.riverSrc?.stop();
      this.riverSrc?.disconnect();
    } catch { /* already stopped */ }
    const nodesToDisconnect: Array<AudioNode | null> = [
      this.windFilter,
      this.windGain,
      this.riverFilter,
      this.riverGain,
      this.gritShaper,
      this.masterGain,
      this.sfxBus,
      this.ambienceBus,
      this.weaponsBus,
      this.uiBus,
      this.gasMaskFilter,
      this.dryBus,
      this.outdoorReverb,
      this.indoorReverb,
      this.caveReverb,
      this.outdoorWetGain,
      this.indoorWetGain,
      this.caveWetGain,
      ...this.reverbSendBuses,
      ...this.gritShaperPool,
    ];
    for (let i = 0; i < nodesToDisconnect.length; i++) {
      try { nodesToDisconnect[i]?.disconnect(); } catch { /* already disconnected */ }
    }
    if (this.ctx) {
      void this.ctx.close();
    }
    this.listenerUpSet = false;
    this.lastListenerX = NaN;
    this.lastWindTargetFreq = NaN;
    this.lastAmbienceTargetGain = NaN;
    this.windSrc = null;
    this.windFilter = null;
    this.windGain = null;
    this.riverSrc = null;
    this.riverFilter = null;
    this.riverGain = null;
    this.gritShaper = null;
    this.gritShaperPool = [];
    this.gritShaperCursor = 0;
    this.gritCurve = null;
    this.noiseBuffer = null;
    this.brownNoiseBuffer = null;
    this.crunchBuffer = null;
    this.masterGain = null;
    this.sfxBus = null;
    this.ambienceBus = null;
    this.weaponsBus = null;
    this.uiBus = null;
    this.gasMaskFilter = null;
    this.dryBus = null;
    this.outdoorReverb = null;
    this.indoorReverb = null;
    this.caveReverb = null;
    this.outdoorWetGain = null;
    this.indoorWetGain = null;
    this.caveWetGain = null;
    this.activeReverbMode = null;
    this.reverbSendBuses = [];
    this.activeSfxVoices = 0;
    this.activeZombieGroans = 0;
    this.activeGunshots = 0;
    this.ctx = null;
  }

  private updateReverbRouting(inCave: boolean, underRoof: boolean): void {
    const mode: 'outdoor' | 'indoor' | 'cave' = inCave ? 'cave' : underRoof ? 'indoor' : 'outdoor';
    if (mode === this.activeReverbMode) return;
    this.activeReverbMode = mode;
    const target = mode === 'cave' ? this.caveReverb : mode === 'indoor' ? this.indoorReverb : this.outdoorReverb;
    for (let i = 0; i < this.reverbSendBuses.length; i++) {
      const bus = this.reverbSendBuses[i];
      try { bus.disconnect(); } catch { /* noop */ }
      if (target) bus.connect(target);
    }
  }

  setCaveAcoustics(inCave: boolean): void {
    this.isInCave = inCave;
    if (!this.ctx) return;
    this.updateReverbRouting(inCave, this.isIndoors);
    const t = this.ctx.currentTime;
    if (this.caveWetGain) {
      this.caveWetGain.gain.setTargetAtTime(inCave ? 0.68 : 0.0, t, 0.25);
    }
    if (this.outdoorWetGain) {
      this.outdoorWetGain.gain.setTargetAtTime(inCave ? 0.0 : this.isIndoors ? 0.06 : 0.36, t, 0.25);
    }
    if (this.indoorWetGain) {
      this.indoorWetGain.gain.setTargetAtTime(inCave ? 0.06 : this.isIndoors ? 0.44 : 0.02, t, 0.25);
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : this.masterVolume, this.ctx.currentTime, 0.06);
    }
  }

  /**
   * SCARRED Main Menu Theme — brooding dark D-Phrygian survival score:
   * warm low sub-drone + detuned bowed cello bed + sparse mournful metallic chime & slow harmonic swells.
   */
  private ensureTitleDrone(): void {
    if (!this.titleMusicActive || !this.ctx || this.ctx.state !== 'running' || this.titleDroneCleanup) return;
    const now = this.ctx.currentTime;
    const droneBus = this.ctx.createGain();
    droneBus.gain.setValueAtTime(0.0005, now);
    droneBus.gain.linearRampToValueAtTime(0.045, now + 2.8);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(210, now);
    lp.Q.value = 1.2;

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.11;
    lfoGain.gain.value = 78;
    lfo.connect(lfoGain).connect(lp.frequency);

    const d1 = this.ctx.createOscillator();
    d1.type = 'sawtooth';
    d1.frequency.value = 73.42; // D2

    const d2 = this.ctx.createOscillator();
    d2.type = 'triangle';
    d2.frequency.value = 110.0; // A2

    const d3 = this.ctx.createOscillator();
    d3.type = 'sine';
    d3.frequency.value = 36.71; // D1 sub weight

    const d3g = this.ctx.createGain();
    d3g.gain.value = 0.55;

    d1.connect(lp);
    d2.connect(lp);
    d3.connect(d3g).connect(droneBus);
    lp.connect(droneBus);
    if (this.ambienceBus) {
      droneBus.connect(this.ambienceBus);
    } else if (this.masterGain) {
      droneBus.connect(this.masterGain);
    }
    if (this.outdoorReverb && this.outdoorWetGain) {
      droneBus.connect(this.outdoorReverb);
    }

    d1.start(now);
    d2.start(now);
    d3.start(now);
    lfo.start(now);

    this.titleDroneCleanup = () => {
      if (!this.ctx) return;
      const stopAt = this.ctx.currentTime + 0.65;
      try {
        droneBus.gain.cancelScheduledValues(this.ctx.currentTime);
        droneBus.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.18);
        d1.stop(stopAt);
        d2.stop(stopAt);
        d3.stop(stopAt);
        lfo.stop(stopAt);
        if (this.titleDroneTimeoutId !== null) window.clearTimeout(this.titleDroneTimeoutId);
        this.titleDroneTimeoutId = window.setTimeout(() => {
          this.titleDroneTimeoutId = null;
          try {
            d1.disconnect();
            d2.disconnect();
            d3.disconnect();
            d3g.disconnect();
            lfo.disconnect();
            lfoGain.disconnect();
            lp.disconnect();
            droneBus.disconnect();
          } catch { /* ignore */ }
        }, 760);
      } catch { /* ignore */ }
    };
  }

  private detachTitleGestureListener(): void {
    if (this.titleGestureDetach) {
      this.titleGestureDetach();
      this.titleGestureDetach = null;
    }
  }

  startTitleMusic(): void {
    this.titleMusicActive = true;
    this.unlock();
    this.ensureTitleDrone();

    // Auto-start drone & phrase on the very first user gesture if the browser blocked initial autoplay
    if (typeof window !== 'undefined' && !this.titleGestureDetach && (!this.ctx || this.ctx.state !== 'running')) {
      const onFirstGesture = () => {
        if (!this.titleMusicActive) {
          this.detachTitleGestureListener();
          return;
        }
        this.unlock();
        if (this.ctx && this.ctx.state === 'running') {
          this.ensureTitleDrone();
          this.detachTitleGestureListener();
        }
      };
      const opts = { capture: true, passive: true } as const;
      window.addEventListener('pointerdown', onFirstGesture, opts);
      window.addEventListener('keydown', onFirstGesture, opts);
      window.addEventListener('touchstart', onFirstGesture, opts);
      this.titleGestureDetach = () => {
        window.removeEventListener('pointerdown', onFirstGesture, opts);
        window.removeEventListener('keydown', onFirstGesture, opts);
        window.removeEventListener('touchstart', onFirstGesture, opts);
      };
    }

    if (this.titleMusicTimer !== null) return;

    // D Phrygian dark scarred phrase (low cello/guitar notes + occasional rusted harmonic chime)
    const celloPhrase: Array<{ freq: number; dur: number; chime?: number }> = [
      { freq: 146.83, dur: 3.1, chime: 587.33 }, // D3 + D5 harmonic
      { freq: 155.56, dur: 2.8 },                // Eb3 (Phrygian tension)
      { freq: 146.83, dur: 2.9 },                // D3
      { freq: 110.0, dur: 3.2, chime: 466.16 },  // A2 + Bb4 mournful chime
      { freq: 116.54, dur: 2.9 },                // Bb2
      { freq: 130.81, dur: 2.7 },                // C3
      { freq: 98.0, dur: 3.1, chime: 440.0 },    // G2 + A4
      { freq: 110.0, dur: 3.3 },                 // A2 resolve
    ];

    const playNote = () => {
      if (!this.canPlaySfx() || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const step = celloPhrase[this.titleMusicStep % celloPhrase.length];
      this.titleMusicStep++;

      // Bowed low cello voice (pair of slightly detuned saw + triangle)
      const oscA = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.setValueAtTime(step.freq, now);
      const oscB = this.ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.setValueAtTime(step.freq * 1.004, now);

      const vib = this.ctx.createOscillator();
      const vibG = this.ctx.createGain();
      vib.frequency.value = 3.8;
      vibG.gain.value = step.freq * 0.008;
      vib.connect(vibG).connect(oscA.frequency);
      vibG.connect(oscB.frequency);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(340, now);
      lp.frequency.linearRampToValueAtTime(620, now + step.dur * 0.35);
      lp.frequency.exponentialRampToValueAtTime(240, now + step.dur);
      lp.Q.value = 1.4;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime(0.056, now + 0.72);
      g.gain.exponentialRampToValueAtTime(0.026, now + step.dur * 0.68);
      g.gain.exponentialRampToValueAtTime(0.0004, now + step.dur + 0.45);

      oscA.connect(lp);
      oscB.connect(lp);
      lp.connect(g);
      this.routeSfx(g, 0.92, oscA);
      oscA.addEventListener('ended', () => {
        try {
          oscA.disconnect();
          oscB.disconnect();
          vib.disconnect();
          vibG.disconnect();
          lp.disconnect();
          g.disconnect();
        } catch { /* ignore */ }
      }, { once: true });
      oscA.start(now);
      oscB.start(now);
      vib.start(now);
      oscA.stop(now + step.dur + 0.55);
      oscB.stop(now + step.dur + 0.55);
      vib.stop(now + step.dur + 0.55);

      // Sparse hollow metallic harmonic / bowed steel note
      if (step.chime) {
        const cOsc = this.ctx.createOscillator();
        cOsc.type = 'sine';
        cOsc.frequency.setValueAtTime(step.chime, now + 0.25);
        const cOver = this.ctx.createOscillator();
        cOver.type = 'triangle';
        cOver.frequency.setValueAtTime(step.chime * 2.71, now + 0.25); // subtle inharmonic steel overtone
        const cOg = this.ctx.createGain();
        cOg.gain.value = 0.22;

        const cG = this.ctx.createGain();
        cG.gain.setValueAtTime(0.0003, now + 0.25);
        cG.gain.linearRampToValueAtTime(0.024, now + 0.33);
        cG.gain.exponentialRampToValueAtTime(0.0003, now + 3.2);

        cOsc.connect(cG);
        cOver.connect(cOg).connect(cG);
        this.routeSfx(cG, 1.0, cOsc);
        cOsc.addEventListener('ended', () => {
          try { cOsc.disconnect(); cOver.disconnect(); cOg.disconnect(); cG.disconnect(); } catch { /* ignore */ }
        }, { once: true });
        cOsc.start(now + 0.25);
        cOver.start(now + 0.25);
        cOsc.stop(now + 3.3);
        cOver.stop(now + 3.3);
      }
    };

    playNote();
    this.titleMusicTimer = window.setInterval(playNote, 3100);
  }

  stopTitleMusic(): void {
    this.titleMusicActive = false;
    this.detachTitleGestureListener();
    if (this.titleMusicTimer !== null) {
      window.clearInterval(this.titleMusicTimer);
      this.titleMusicTimer = null;
    }
    if (this.titleDroneCleanup) {
      this.titleDroneCleanup();
      this.titleDroneCleanup = null;
    }
  }

  updateAmbience(
    windSpeedMs: number,
    underRoof: boolean,
    distToRiverM: number,
    isStorm: boolean,
    paused: boolean,
    dt: number,
    isNight = false,
    altitudeAboveGroundM = 0,
  ): void {
    if (!this.ctx || !this.windGain || !this.windFilter || !this.riverGain) return;
    const t = this.ctx.currentTime;
    this.isIndoors = underRoof;
    this.updateReverbRouting(this.isInCave, underRoof);

    if (this.outdoorWetGain && this.indoorWetGain) {
      const targetOutWet = this.isInCave ? 0.0 : underRoof ? 0.06 : 0.36;
      const targetInWet = this.isInCave ? 0.06 : underRoof ? 0.44 : 0.02;
      if (Math.abs(this.outdoorWetGain.gain.value - targetOutWet) > 0.005) {
        this.outdoorWetGain.gain.setTargetAtTime(targetOutWet, t, 0.25);
      }
      if (Math.abs(this.indoorWetGain.gain.value - targetInWet) > 0.005) {
        this.indoorWetGain.gain.setTargetAtTime(targetInWet, t, 0.25);
      }
    }
    if (this.caveWetGain) {
      const targetCaveWet = this.isInCave ? 0.68 : 0.0;
      if (Math.abs(this.caveWetGain.gain.value - targetCaveWet) > 0.005) {
        this.caveWetGain.gain.setTargetAtTime(targetCaveWet, t, 0.25);
      }
    }

    const indoorDamp = this.isInCave ? 0.14 : underRoof ? 0.36 : 1.0;
    const altBoost = Math.max(0, Math.min(1, altitudeAboveGroundM / 48));
    const targetWind = this.muted || paused ? 0 : Math.min(0.24, (0.01 + (windSpeedMs / 20) * 0.055 + altBoost * 0.145) * indoorDamp);
    const targetWindFreq = (this.isInCave ? 130 : underRoof ? 180 : 250) + windSpeedMs * 20 + altBoost * 680;
    if (Math.abs(this.windGain.gain.value - targetWind) > 0.002) {
      this.windGain.gain.setTargetAtTime(targetWind, t, 0.14);
    }
    if (Math.abs(this.windFilter.frequency.value - targetWindFreq) > 4.0) {
      this.windFilter.frequency.setTargetAtTime(targetWindFreq, t, 0.14);
    }

    const riverProx = Math.max(0, 1 - distToRiverM / 24);
    const targetRiver = this.muted || paused ? 0 : riverProx * riverProx * 0.052 * indoorDamp;
    if (Math.abs(this.riverGain.gain.value - targetRiver) > 0.001) {
      this.riverGain.gain.setTargetAtTime(targetRiver, t, 0.2);
    }
    if (targetRiver > 0.0005) {
      if (!this.riverSrc && this.noiseBuffer && this.riverFilter) {
        this.riverSrc = this.ctx.createBufferSource();
        this.riverSrc.buffer = this.noiseBuffer;
        this.riverSrc.loop = true;
        this.riverSrc.connect(this.riverFilter);
        this.riverSrc.start();
      }
    } else if (this.riverSrc && this.riverGain.gain.value <= 0.0005) {
      try {
        this.riverSrc.stop();
        this.riverSrc.disconnect();
      } catch { /* already stopped */ }
      this.riverSrc = null;
    }

    // Subtle, immersive biome-matched nature soundscape
    if (!this.muted && !paused && !underRoof && !isStorm && !this.isInCave) {
      const b = this.currentBiomeId;
      const isBurn = b === 'ashfall_exclusion_zone' || b === 'scorched_timber_burn';
      const isAlpine = b === 'alpine_ridge' || b === 'alpine_talus_ridge';
      const isDesert = b === 'red_badlands' || b === 'alkali_salt_flats';
      const isBog = b === 'peat_bog_mire' || b === 'flooded_quarry_flats';
      const isForest = b === 'conifer_forest' || b === 'river_meadow';

      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        if (isBurn) {
          this.birdTimer = 9.0 + Math.random() * 10.0;
          this.playAmbientBreezeRustle(0.015, 220);
        } else if (isNight) {
          this.birdTimer = (isDesert ? 7.5 : 6.0) + Math.random() * 6.5;
          if (Math.random() < (isAlpine ? 0.35 : 0.72)) this.playAmbientCricket();
          else if (!isDesert) this.playAmbientOwl();
        } else if (isAlpine) {
          this.birdTimer = 9.5 + Math.random() * 11.0;
          if (Math.random() < 0.6) this.playAmbientBreezeRustle(0.022, 620);
          else this.playAmbientCrow();
        } else if (isDesert) {
          this.birdTimer = 7.5 + Math.random() * 8.5;
          if (Math.random() < 0.68) this.playAmbientCicada();
          else this.playAmbientCrow();
        } else if (isBog) {
          this.birdTimer = 8.0 + Math.random() * 9.0;
          if (Math.random() < 0.58) this.playAmbientFrog();
          else this.playAmbientBreezeRustle(0.016, 360);
        } else if (isForest) {
          this.birdTimer = 6.2 + Math.random() * 7.8;
          const roll = Math.random();
          if (roll < 0.62) this.playAmbientBirdChirp();
          else if (roll < 0.84) this.playAmbientBreezeRustle(0.018, 880);
          else this.playAmbientCrow();
        } else {
          // Sage plains & open meadows
          this.birdTimer = 7.2 + Math.random() * 8.5;
          const roll = Math.random();
          if (roll < 0.48) this.playAmbientBirdChirp();
          else if (roll < 0.76) this.playAmbientCricket();
          else this.playAmbientBreezeRustle(0.016, 540);
        }
      }

      if (distToRiverM < 18 || isBog) {
        this.wildlifeAmbTimer -= dt;
        if (this.wildlifeAmbTimer <= 0) {
          this.wildlifeAmbTimer = (isBog ? 7.0 : 9.0) + Math.random() * 9.0;
          this.playAmbientFrog();
        }
      }
    }
  }

  private playAmbientBirdChirp(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.45;
    const species = Math.floor(Math.random() * 4);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;

    if (species === 0) {
      // Wood thrush: warm liquid two-note flute phrase
      const base = 1580 + Math.random() * 340;
      const notes = [base, base * 1.24, base * 1.12];
      for (let i = 0; i < notes.length; i++) {
        const s = now + i * (0.14 + Math.random() * 0.03);
        const dur = i === 2 ? 0.22 : 0.11;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(notes[i] * 0.94, s);
        osc.frequency.exponentialRampToValueAtTime(notes[i] * (i === 2 ? 1.06 : 1.02), s + dur);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0004, s);
        g.gain.linearRampToValueAtTime(0.020, s + 0.024);
        g.gain.exponentialRampToValueAtTime(0.0004, s + dur);
        osc.connect(g).connect(lp);
        if (i === 0) this.routeSfx(lp, 0.72, osc, pan);
        osc.start(s);
        osc.stop(s + dur + 0.02);
      }
    } else if (species === 1) {
      // Chickadee: gentle whistling descending two-note
      const base = 2480 + Math.random() * 320;
      const freqs = [base, base * 0.84];
      for (let i = 0; i < 2; i++) {
        const s = now + i * 0.23;
        const dur = i === 0 ? 0.16 : 0.20;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freqs[i], s);
        osc.frequency.linearRampToValueAtTime(freqs[i] * 0.985, s + dur);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0004, s);
        g.gain.linearRampToValueAtTime(0.016, s + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0004, s + dur);
        osc.connect(g).connect(lp);
        if (i === 0) this.routeSfx(lp, 0.68, osc, pan);
        osc.start(s);
        osc.stop(s + dur + 0.02);
      }
    } else if (species === 2) {
      // Robin: cheerful soft low-mid rolling warble
      const base = 1850 + Math.random() * 360;
      const steps = [1.0, 1.18, 0.95, 1.12];
      for (let i = 0; i < steps.length; i++) {
        const s = now + i * 0.11;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(base * steps[i], s);
        osc.frequency.exponentialRampToValueAtTime(base * steps[i] * (i % 2 === 0 ? 1.12 : 0.90), s + 0.08);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0004, s);
        g.gain.linearRampToValueAtTime(0.014, s + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0004, s + 0.095);
        osc.connect(g).connect(lp);
        if (i === 0) this.routeSfx(lp, 0.72, osc, pan);
        osc.start(s);
        osc.stop(s + 0.105);
      }
    } else {
      // Mourning dove: soft breathy low coo
      const base = 460 + Math.random() * 60;
      const starts = [0, 0.34, 0.72];
      const durs = [0.24, 0.28, 0.36];
      for (let i = 0; i < starts.length; i++) {
        const s = now + starts[i];
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base * (i === 0 ? 0.96 : i === 1 ? 1.14 : 0.92), s);
        osc.frequency.exponentialRampToValueAtTime(base * (i === 1 ? 1.06 : 0.88), s + durs[i]);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0004, s);
        g.gain.linearRampToValueAtTime(0.022, s + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0004, s + durs[i]);
        osc.connect(g).connect(lp);
        if (i === 0) this.routeSfx(lp, 0.82, osc, pan);
        osc.start(s);
        osc.stop(s + durs[i] + 0.03);
      }
    }
  }

  /** Soft gentle foliage/canyon breeze swell with layered pine whisper routed into the outdoor ambience mix. */
  private playAmbientBreezeRustle(peakGain = 0.018, centerFreq = 640): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 2.2 + Math.random() * 1.6;
    const pan = (Math.random() - 0.5) * 0.85;
    const src = this.ctx.createBufferSource();
    src.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(centerFreq * 0.78, now);
    bp.frequency.linearRampToValueAtTime(centerFreq * 1.14, now + dur * 0.45);
    bp.frequency.linearRampToValueAtTime(centerFreq * 0.72, now + dur);
    bp.Q.value = 1.25;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0004, now);
    g.gain.linearRampToValueAtTime(peakGain, now + dur * 0.38);
    g.gain.exponentialRampToValueAtTime(0.0004, now + dur);
    src.connect(bp).connect(g);
    this.routeSfx(g, 0.74, src, pan);
    src.start(now);
    src.stop(now + dur + 0.05);

    // Subtle upper leaf/pine needle shimmer layer (warmly capped below 2.4kHz)
    const leaf = this.ctx.createBufferSource();
    leaf.buffer = this.noiseBuffer;
    const lbp = this.ctx.createBiquadFilter();
    lbp.type = 'bandpass';
    lbp.frequency.setValueAtTime(1450 + Math.random() * 480, now + 0.12);
    lbp.frequency.linearRampToValueAtTime(1950, now + dur * 0.55);
    lbp.frequency.linearRampToValueAtTime(1180, now + dur);
    lbp.Q.value = 1.9;
    const lg = this.ctx.createGain();
    lg.gain.setValueAtTime(0.0003, now + 0.1);
    lg.gain.linearRampToValueAtTime(peakGain * 0.32, now + dur * 0.48);
    lg.gain.exponentialRampToValueAtTime(0.0003, now + dur);
    leaf.connect(lbp).connect(lg);
    this.routeSfx(lg, 0.65, leaf, -pan * 0.6);
    leaf.start(now + 0.1);
    leaf.stop(now + dur + 0.05);
  }

  /** Warm desert cicada pulse for badlands & alkali flats (de-harshad below 3.6kHz). */
  private playAmbientCicada(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 1.5 + Math.random() * 1.1;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3050 + Math.random() * 520;
    bp.Q.value = 5.2;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0003, now);
    g.gain.linearRampToValueAtTime(0.0095, now + 0.38);
    g.gain.setValueAtTime(0.0085, now + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.0003, now + dur);
    src.connect(bp).connect(lp).connect(g);
    this.routeSfx(g, 0.85, src, (Math.random() - 0.5) * 1.15);
    src.start(now);
    src.stop(now + dur + 0.05);
  }

  private playAmbientCrow(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.4;
    const calls = Math.random() < 0.45 ? 3 : 2;
    for (let i = 0; i < calls; i++) {
      const start = now + i * (0.28 + Math.random() * 0.14);
      const dur = 0.21 + Math.random() * 0.08;
      const baseF = 680 + Math.random() * 140 - i * 32;

      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseF * 0.92, start);
      osc.frequency.linearRampToValueAtTime(baseF * 1.08, start + 0.035);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.64, start + dur);

      // Rough vocal rasp AM flutter unique to ravens/crows
      const lfo = this.ctx.createOscillator();
      lfo.type = 'triangle';
      lfo.frequency.value = 34 + Math.random() * 14;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 0.014;

      const bp1 = this.ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.frequency.setValueAtTime(1180 + Math.random() * 180, start);
      bp1.frequency.linearRampToValueAtTime(880, start + dur);
      bp1.Q.value = 2.6;

      const bp2 = this.ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.value = 2150 + Math.random() * 260;
      bp2.Q.value = 3.2;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0008, start);
      g.gain.linearRampToValueAtTime(0.032, start + 0.025);
      g.gain.setValueAtTime(0.026, start + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0005, start + dur);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1850;
      lfo.connect(lfoGain).connect(g.gain);
      osc.connect(bp1).connect(lp).connect(g);
      osc.connect(bp2).connect(lp);

      // Breathy raspy air layer
      const n = this.ctx.createBufferSource();
      n.buffer = this.crunchBuffer ?? this.noiseBuffer;
      const nbp = this.ctx.createBiquadFilter();
      nbp.type = 'bandpass';
      nbp.frequency.value = 1220;
      nbp.Q.value = 1.9;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.0005, start);
      ng.gain.linearRampToValueAtTime(0.011, start + 0.02);
      ng.gain.exponentialRampToValueAtTime(0.0004, start + dur);
      n.connect(nbp).connect(ng).connect(g);

      this.routeSfx(g, 0.86, osc, pan);
      osc.start(start);
      lfo.start(start);
      n.start(start);
      osc.stop(start + dur + 0.03);
      lfo.stop(start + dur + 0.03);
      n.stop(start + dur + 0.03);
    }
  }

  private playAmbientCricket(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.25;
    const baseHz = 3080 + Math.random() * 340;
    const pulses = Math.random() < 0.5 ? 3 : 4;
    for (let i = 0; i < pulses; i++) {
      const start = now + i * (0.058 + Math.random() * 0.012);
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseHz + (i % 2) * 32, start);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0004, start);
      g.gain.linearRampToValueAtTime(0.0095, start + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0004, start + 0.046);
      osc.connect(g);
      this.routeSfx(g, 0.52, osc, pan);
      osc.start(start);
      osc.stop(start + 0.052);
    }
  }

  private playAmbientOwl(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.25;
    // Great Horned Owl cadence: whoo - whoo-whoo - whoo
    const timings = [0, 0.46, 0.72, 1.18];
    const durs = [0.28, 0.16, 0.34, 0.36];
    const freqs = [342, 346, 336, 318];
    for (let i = 0; i < timings.length; i++) {
      const start = now + timings[i];
      const dur = durs[i];
      const f = freqs[i] * (0.94 + Math.random() * 0.12);

      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * 0.96, start);
      osc.frequency.linearRampToValueAtTime(f * 1.03, start + dur * 0.25);
      osc.frequency.exponentialRampToValueAtTime(f * 0.90, start + dur);

      const harm = this.ctx.createOscillator();
      harm.type = 'triangle';
      harm.frequency.setValueAtTime(f * 2.0, start);
      harm.frequency.exponentialRampToValueAtTime(f * 1.82, start + dur);
      const hg = this.ctx.createGain();
      hg.gain.value = 0.12;

      const breath = this.ctx.createBufferSource();
      breath.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
      const bbp = this.ctx.createBiquadFilter();
      bbp.type = 'bandpass';
      bbp.frequency.value = f * 1.4;
      bbp.Q.value = 3.0;
      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(0.0004, start);
      bg.gain.linearRampToValueAtTime(0.012, start + 0.04);
      bg.gain.exponentialRampToValueAtTime(0.0004, start + dur);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0006, start);
      g.gain.linearRampToValueAtTime(i === 2 ? 0.036 : 0.028, start + 0.055);
      g.gain.exponentialRampToValueAtTime(0.0004, start + dur);

      osc.connect(g);
      harm.connect(hg).connect(g);
      breath.connect(bbp).connect(bg).connect(g);
      this.routeSfx(g, 0.92, osc, pan);
      osc.start(start);
      harm.start(start);
      breath.start(start);
      osc.stop(start + dur + 0.03);
      harm.stop(start + dur + 0.03);
      breath.stop(start + dur + 0.03);
    }
  }

  private playAmbientFrog(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.1;
    if (Math.random() < 0.55) {
      // Deep bullfrog resonant croak
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const base = 118 + Math.random() * 28;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.38, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.28);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 360;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime(0.024, now + 0.045);
      g.gain.exponentialRampToValueAtTime(0.0004, now + 0.30);
      osc.connect(lp).connect(g);
      this.routeSfx(g, 0.62, osc, pan);
      osc.start(now);
      osc.stop(now + 0.32);
    } else {
      // Soft treefrog double-trill
      const f = 920 + Math.random() * 220;
      for (let i = 0; i < 2; i++) {
        const s = now + i * 0.13;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, s);
        osc.frequency.exponentialRampToValueAtTime(f * 1.14, s + 0.075);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0004, s);
        g.gain.linearRampToValueAtTime(0.011, s + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0004, s + 0.09);
        osc.connect(g);
        this.routeSfx(g, 0.68, osc, pan);
        osc.start(s);
        osc.stop(s + 0.10);
      }
    }
  }

  /**
   * 2 Distant Woods Scream Variants (echoing eerie backcountry horror cries — warm filtered, no raw saw buzz).
   */
  playDistantWoodsScream(variant: 0 | 1): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.25;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const startF = variant === 0 ? 520 : 420;
    const peakF = variant === 0 ? 820 : 680;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.linearRampToValueAtTime(peakF, now + 0.32);
    osc.frequency.exponentialRampToValueAtTime(variant === 0 ? 310 : 250, now + 1.48);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(variant === 0 ? 920 : 720, now);
    bp.frequency.linearRampToValueAtTime(variant === 0 ? 640 : 490, now + 1.4);
    bp.Q.value = 2.6;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1550;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(0.036, now + 0.28);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 1.56);
    osc.connect(bp).connect(lp).connect(g);

    const breath = this.ctx.createBufferSource();
    breath.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
    const bbp = this.ctx.createBiquadFilter();
    bbp.type = 'bandpass';
    bbp.frequency.value = variant === 0 ? 840 : 660;
    bbp.Q.value = 2.2;
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.0004, now);
    bg.gain.linearRampToValueAtTime(0.022, now + 0.3);
    bg.gain.exponentialRampToValueAtTime(0.0004, now + 1.45);
    breath.connect(bbp).connect(bg).connect(g);

    this.routeSfx(g, 0.96, osc, pan);
    osc.start(now);
    breath.start(now);
    osc.stop(now + 1.6);
    breath.stop(now + 1.55);
  }

  /**
   * 2 Distant Timber Wolf Howl Variants (especially haunting during Full Moon nights!).
   */
  playDistantWolfHowl(variant: 0 | 1): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const basePan = variant === 0 ? -0.52 : 0.48;
    const rootHz = variant === 0 ? 286 : 242;
    this.emitRealisticWolfHowl(this.ctx.currentTime, 0.088, basePan, rootHz, 0.96);
    if (variant === 1) {
      // Answering distant pack mate a moment later
      this.emitRealisticWolfHowl(this.ctx.currentTime + 1.15, 0.056, -0.36, rootHz * 1.24, 0.98);
    }
  }

  private emitRealisticWolfHowl(startTime: number, peakVol: number, pan: number, f0: number, reverbSend: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const dur = 2.6 + Math.random() * 0.85;
    const fPeak = f0 * (1.58 + Math.random() * 0.22);
    const fTail = f0 * (0.86 + Math.random() * 0.08);

    // Warm organic fundamental (sine) + gentle 2nd harmonic (triangle) — eliminates harsh sawtooth buzz
    const fund = this.ctx.createOscillator();
    fund.type = 'sine';
    fund.frequency.setValueAtTime(f0 * 0.94, startTime);
    fund.frequency.exponentialRampToValueAtTime(f0 * 1.12, startTime + 0.22);
    fund.frequency.exponentialRampToValueAtTime(fPeak, startTime + 0.72);
    fund.frequency.linearRampToValueAtTime(fPeak * 0.97, startTime + dur * 0.54);
    fund.frequency.exponentialRampToValueAtTime(fPeak * 0.86, startTime + dur * 0.78);
    fund.frequency.exponentialRampToValueAtTime(fTail, startTime + dur);

    const harm = this.ctx.createOscillator();
    harm.type = 'triangle';
    harm.frequency.setValueAtTime(f0 * 1.88, startTime);
    harm.frequency.exponentialRampToValueAtTime(f0 * 2.24, startTime + 0.22);
    harm.frequency.exponentialRampToValueAtTime(fPeak * 2.0, startTime + 0.72);
    harm.frequency.linearRampToValueAtTime(fPeak * 1.94, startTime + dur * 0.54);
    harm.frequency.exponentialRampToValueAtTime(fPeak * 1.72, startTime + dur * 0.78);
    harm.frequency.exponentialRampToValueAtTime(fTail * 2.0, startTime + dur);

    // Soft nasal formant harmonic swell (subtle 3rd harmonic fade-in during peak)
    const nasal = this.ctx.createOscillator();
    nasal.type = 'sine';
    nasal.frequency.setValueAtTime(f0 * 2.82, startTime);
    nasal.frequency.exponentialRampToValueAtTime(fPeak * 3.0, startTime + 0.72);
    nasal.frequency.exponentialRampToValueAtTime(fTail * 3.0, startTime + dur);

    // Gentle organic throat vibrato (slow, subtle pitch waver)
    const vib = this.ctx.createOscillator();
    vib.type = 'sine';
    vib.frequency.value = 4.6 + Math.random() * 1.1;
    const vibGain = this.ctx.createGain();
    vibGain.gain.setValueAtTime(0.0, startTime);
    vibGain.gain.linearRampToValueAtTime(f0 * 0.014, startTime + 0.85);
    vibGain.gain.linearRampToValueAtTime(f0 * 0.006, startTime + dur);
    vib.connect(vibGain);
    vibGain.connect(fund.frequency);
    vibGain.connect(harm.frequency);

    // Broad warm vocal tract shaping ("oooh" -> "owww" -> "ooh")
    const tract = this.ctx.createBiquadFilter();
    tract.type = 'bandpass';
    tract.frequency.setValueAtTime(460, startTime);
    tract.frequency.linearRampToValueAtTime(760, startTime + 0.74);
    tract.frequency.linearRampToValueAtTime(520, startTime + dur);
    tract.Q.value = 1.45;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1450, startTime);
    lp.frequency.linearRampToValueAtTime(1850, startTime + 0.72);
    lp.frequency.linearRampToValueAtTime(920, startTime + dur);

    const harmGain = this.ctx.createGain();
    harmGain.gain.setValueAtTime(0.08, startTime);
    harmGain.gain.linearRampToValueAtTime(0.24, startTime + 0.75);
    harmGain.gain.linearRampToValueAtTime(0.06, startTime + dur);

    const nasalGain = this.ctx.createGain();
    nasalGain.gain.setValueAtTime(0.0, startTime);
    nasalGain.gain.linearRampToValueAtTime(0.075, startTime + 0.82);
    nasalGain.gain.linearRampToValueAtTime(0.0, startTime + dur * 0.92);

    // Soft airy breath rushing through throat
    const breath = this.ctx.createBufferSource();
    breath.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
    const bFilter = this.ctx.createBiquadFilter();
    bFilter.type = 'bandpass';
    bFilter.frequency.setValueAtTime(580, startTime);
    bFilter.frequency.linearRampToValueAtTime(980, startTime + 0.72);
    bFilter.frequency.linearRampToValueAtTime(520, startTime + dur);
    bFilter.Q.value = 1.15;
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.0002, startTime);
    bg.gain.linearRampToValueAtTime(peakVol * 0.34, startTime + 0.42);
    bg.gain.exponentialRampToValueAtTime(0.0002, startTime + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0002, startTime);
    env.gain.linearRampToValueAtTime(peakVol, startTime + 0.44);
    env.gain.setValueAtTime(peakVol * 0.92, startTime + dur * 0.56);
    env.gain.exponentialRampToValueAtTime(0.0002, startTime + dur);

    const dryFund = this.ctx.createGain();
    dryFund.gain.value = 0.72;

    fund.connect(dryFund).connect(lp);
    fund.connect(tract);
    harm.connect(harmGain).connect(tract);
    nasal.connect(nasalGain).connect(tract);
    tract.connect(lp);
    lp.connect(env);
    breath.connect(bFilter).connect(bg).connect(env);

    this.routeSfx(env, reverbSend, fund, pan);
    fund.start(startTime);
    harm.start(startTime);
    nasal.start(startTime);
    vib.start(startTime);
    breath.start(startTime);
    const stopAt = startTime + dur + 0.08;
    fund.stop(stopAt);
    harm.stop(stopAt);
    nasal.stop(stopAt);
    vib.stop(stopAt);
    breath.stop(stopAt);
  }

  /**
   * Quiet Plane Crash ELT Emergency Beacon Beep (attenuates cleanly with distance).
   */
  playPlaneEltBeep(distanceM: number): void {
    if (!this.canPlaySfx() || !this.ctx || distanceM > 28) return;
    const atten = Math.max(0.04, 1 - distanceM / 28);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1420, now);
    osc.frequency.linearRampToValueAtTime(980, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.022 * atten, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.16);
    osc.connect(g);
    this.routeSfx(g, 0.35, osc);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playFireCrackle(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 2400 + Math.random() * 1600;
    hp.Q.value = 2.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.042, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);
    n.connect(hp).connect(g);
    this.routeSfx(g, 0.25, n);
    n.start(now);
    n.stop(now + 0.065);
  }

  playExplosionBoom(volume = 1.0, pan = 0): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const v = Math.max(0, Math.min(2.2, volume));

    // 1. High-energy initial shockwave crack
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now);
    bp.frequency.exponentialRampToValueAtTime(220, now + 0.16);
    bp.Q.value = 0.7;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.72 * v, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    crack.connect(bp).connect(cg);
    this.routeSfx(cg, 0.9, crack, pan);
    crack.start(now);
    crack.stop(now + 0.21);

    // 2. Heavy rolling blast roar & debris tail
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(840, now);
    lp.frequency.exponentialRampToValueAtTime(42, now + 1.45);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.95 * v, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.55);
    n.connect(lp).connect(g);
    this.routeSfx(g, 0.98, n, pan);
    n.start(now);
    n.stop(now + 1.6);

    // 3. Chest-thumping sub-bass drop
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(21, now + 0.65);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.88 * v, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    osc.connect(og);
    this.routeSfx(og, 0.72, osc, pan);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  /** Subtle airy cloth/breath takeoff whoosh on jump. */
  playJumpWhoosh(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(340, now);
    bp.frequency.exponentialRampToValueAtTime(920, now + 0.11);
    bp.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);
    n.connect(bp).connect(g);
    this.routeSfx(g, 0.15, n);
    n.start(now);
    n.stop(now + 0.14);
  }

  /** Subtle weighted boot-impact thud scaled to fall strength (0.2..1.0). */
  playLandThud(intensity = 0.6): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const k = Math.max(0.2, Math.min(1.0, intensity));
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92 + k * 28, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.11);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.095 * k, now);
    og.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);
    osc.connect(og);
    this.routeSfx(og, 0.18, osc);
    osc.start(now);
    osc.stop(now + 0.14);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520 + k * 420, now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.068 * k, now);
    ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    n.connect(lp).connect(ng);
    this.routeSfx(ng, 0.15, n);
    n.start(now);
    n.stop(now + 0.1);
  }

  /** Crisp damped metallic clang or wooden forearm/guard thud when blocking a melee attack (3 variants). */
  playMeleeBlock(metallic = true): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const v = Math.floor(Math.random() * 3);
    const pitch = [0.94, 1.0, 1.07][v];

    const osc = this.ctx.createOscillator();
    osc.type = metallic ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime((metallic ? 520 : 148) * pitch, now);
    osc.frequency.exponentialRampToValueAtTime((metallic ? 210 : 54) * pitch, now + (metallic ? 0.14 : 0.10));
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = metallic ? 1850 : 620;
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(metallic ? 0.21 : 0.25, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + (metallic ? 0.16 : 0.11));
    osc.connect(lp).connect(og);
    this.routeSfx(og, 0.36, osc);
    osc.start(now);
    osc.stop(now + 0.17);

    // Tactile guard clash noise crunch
    const crunch = this.ctx.createBufferSource();
    crunch.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime((metallic ? 1550 : 480) * pitch, now);
    bp.Q.value = metallic ? 2.8 : 1.4;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(metallic ? 0.16 : 0.14, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    crunch.connect(bp).connect(cg);
    this.routeSfx(cg, 0.28, crunch);
    crunch.start(now);
    crunch.stop(now + 0.095);
  }

  playBowRelease(drawFactor = 1.0): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const df = Math.max(0.35, Math.min(1.0, drawFactor));
    const jit = 0.94 + Math.random() * 0.12;

    // 1. Taut bowstring twang (fundamental + damped harmonic)
    const str = this.ctx.createOscillator();
    str.type = 'triangle';
    str.frequency.setValueAtTime((165 + df * 115) * jit, now);
    str.frequency.exponentialRampToValueAtTime(68 * jit, now + 0.19);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.18 + df * 0.1, now + 0.006);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    str.connect(sg);
    this.routeSfx(sg, 0.22, str);
    str.start(now);
    str.stop(now + 0.24);

    // 2. Wooden limb flex thump
    const limb = this.ctx.createOscillator();
    limb.type = 'sine';
    limb.frequency.setValueAtTime(118 * jit, now);
    limb.frequency.exponentialRampToValueAtTime(42, now + 0.08);
    const lg = this.ctx.createGain();
    lg.gain.setValueAtTime(0.22 * df, now);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    limb.connect(lg);
    this.routeSfx(lg, 0.18, limb);
    limb.start(now);
    limb.stop(now + 0.1);

    // 3. Fletched arrow air whoosh passing the bow riser
    const air = this.ctx.createBufferSource();
    air.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200 + df * 1100, now + 0.01);
    bp.frequency.exponentialRampToValueAtTime(750, now + 0.15);
    bp.Q.value = 1.6;
    const ag = this.ctx.createGain();
    ag.gain.setValueAtTime(0.001, now);
    ag.gain.linearRampToValueAtTime(0.16 * df, now + 0.025);
    ag.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    air.connect(bp).connect(ag);
    this.routeSfx(ag, 0.3, air);
    air.start(now);
    air.stop(now + 0.18);
  }

  playCrossbowFire(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const jit = 0.94 + Math.random() * 0.12;

    // 1. Crisp metallic trigger-sear latch clack
    const latch = this.ctx.createBufferSource();
    latch.buffer = this.noiseBuffer;
    const lbp = this.ctx.createBiquadFilter();
    lbp.type = 'bandpass';
    lbp.frequency.setValueAtTime(3400 * jit, now);
    lbp.Q.value = 4.5;
    const lg = this.ctx.createGain();
    lg.gain.setValueAtTime(0.32, now);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    latch.connect(lbp).connect(lg);
    this.routeSfx(lg, 0.18, latch);
    latch.start(now);
    latch.stop(now + 0.04);

    // 2. Heavy taut steel-prod/cable thump (short punchy impulse, much tighter than bow)
    const prod = this.ctx.createOscillator();
    prod.type = 'sawtooth';
    const plp = this.ctx.createBiquadFilter();
    plp.type = 'lowpass';
    plp.frequency.setValueAtTime(720, now);
    plp.frequency.exponentialRampToValueAtTime(140, now + 0.11);
    prod.frequency.setValueAtTime(155 * jit, now);
    prod.frequency.exponentialRampToValueAtTime(52, now + 0.12);
    const pg = this.ctx.createGain();
    pg.gain.setValueAtTime(0.28, now + 0.004);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    prod.connect(plp).connect(pg);
    this.routeSfx(pg, 0.25, prod);
    prod.start(now + 0.004);
    prod.stop(now + 0.15);

    // 3. Fast supersonic bolt zip hiss
    const zip = this.ctx.createBufferSource();
    zip.buffer = this.noiseBuffer;
    const zbp = this.ctx.createBiquadFilter();
    zbp.type = 'bandpass';
    zbp.frequency.setValueAtTime(3800 * jit, now + 0.01);
    zbp.frequency.exponentialRampToValueAtTime(1150, now + 0.11);
    zbp.Q.value = 2.4;
    const zg = this.ctx.createGain();
    zg.gain.setValueAtTime(0.2, now + 0.01);
    zg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    zip.connect(zbp).connect(zg);
    this.routeSfx(zg, 0.32, zip);
    zip.start(now + 0.01);
    zip.stop(now + 0.13);
  }

  playHandsawStroke(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.crunchBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.crunchBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, now);
    bp.frequency.linearRampToValueAtTime(980, now + 0.14);
    bp.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    n.connect(bp).connect(g);
    this.routeSfx(g, 0.22, n);
    n.start(now);
    n.stop(now + 0.16);
  }

  playMiningChip(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.crunchBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.crunchBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1650 + Math.random() * 450;
    bp.Q.value = 2.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    n.connect(bp).connect(g);
    this.routeSfx(g, 0.28, n);
    n.start(now);
    n.stop(now + 0.09);
  }

  playMeleeCleave(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const variant = Math.floor(Math.random() * 3);
    const startHz = [1120, 880, 740][variant] * (0.94 + Math.random() * 0.12);
    const dur = [0.19, 0.24, 0.29][variant];
    const n = this.ctx.createBufferSource();
    n.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(startHz, now);
    bp.frequency.exponentialRampToValueAtTime(180, now + dur);
    bp.Q.value = 1.15;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime([0.22, 0.26, 0.29][variant], now + dur * 0.2);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    n.connect(bp).connect(g);
    this.routeSfx(g, 0.36, n);
    n.start(now);
    n.stop(now + dur + 0.03);

    // Weighted low-mid whoosh body
    const body = this.ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime([178, 152, 128][variant], now + 0.01);
    body.frequency.exponentialRampToValueAtTime(52, now + dur * 0.85);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.001, now);
    bg.gain.linearRampToValueAtTime(0.10, now + 0.04);
    bg.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);
    body.connect(bg);
    this.routeSfx(bg, 0.25, body);
    body.start(now);
    body.stop(now + dur);
  }

  playLadderStep(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210 + Math.random() * 45, now);
    osc.frequency.exponentialRampToValueAtTime(80, now + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.095, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    this.routeSfx(g, 0.28, osc);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playQuestChime(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99];
    freqs.forEach((f, i) => {
      if (!this.ctx) return;
      const start = now + i * 0.09;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.09, start);
      g.gain.exponentialRampToValueAtTime(0.0008, start + 0.28);
      osc.connect(g);
      this.routeSfx(g, 0.55, osc);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  /**
   * Gritty, raw caliber-tuned gunshots: saturated chamber bark + chest-thump sub kick +
   * supersonic crack + mechanical clack + subtle delayed brass casing tinkle.
   */
  playGunshot(
    suppressed: boolean,
    supersonicCrack: boolean,
    shotgun: boolean,
    action: 'bolt' | 'semi' | 'pump' | 'lever' | 'revolver' | 'bow' | 'double_barrel' = 'bolt',
    volume = 1.0,
    pan = 0,
    caliberWeight = 1.0,
  ): void {
    if (action === 'bow') {
      this.playBowRelease();
      return;
    }
    if (volume <= 0.001) return;
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.noiseBuffer) return;
    if (this.activeGunshots >= MAX_GUNSHOT_VOICES) return;
    const prevShots = this.activeGunshots;
    const rapidScale = computeGunshotRapidFireScale(prevShots);
    const layers = selectGunshotLayers(prevShots);
    this.activeGunshots++;
    let gunReleased = false;
    let gunFallbackTimer = 0;
    const releaseGunshot = () => {
      if (gunReleased) return;
      gunReleased = true;
      if (gunFallbackTimer) {
        window.clearTimeout(gunFallbackTimer);
        this.pendingCleanupTimers.delete(gunFallbackTimer);
        gunFallbackTimer = 0;
      }
      this.activeGunshots = Math.max(0, this.activeGunshots - 1);
    };
    const now = this.ctx.currentTime;
    const pitchJitter = 0.93 + Math.random() * 0.14;
    const isRevolver = action === 'revolver';
    const isLever = action === 'lever';
    const v = Math.max(0, Math.min(2, volume)) * rapidScale;
    const cw = Math.max(0.85, Math.min(1.8, Number.isFinite(caliberWeight) ? caliberWeight : 1.0));
    const heavyExtra = Math.max(0, cw - 1.0); // >0 for .308/.30-06/7.62/.44/.50/12ga

    // Dedicated realistic suppressed gunshot: tight baffle gas-chuff + dry sub-pop + delayed bolt/slide clack
    if (suppressed) {
      // A. Primary baffled gas puff ("pfft/thwip" bandpass sweep)
      const puff = this.ctx.createBufferSource();
      puff.buffer = this.noiseBuffer;
      const pFilter = this.ctx.createBiquadFilter();
      pFilter.type = 'bandpass';
      const pStart = (shotgun ? 860 : 1780) / (1 + heavyExtra * 0.28);
      pFilter.frequency.setValueAtTime(pStart * pitchJitter, now);
      pFilter.frequency.exponentialRampToValueAtTime((shotgun ? 210 : 340) / (1 + heavyExtra * 0.2), now + (shotgun ? 0.11 : 0.072));
      pFilter.Q.value = shotgun ? 0.95 : 1.25;
      const pGain = this.ctx.createGain();
      const pPeak = (shotgun ? 0.30 : 0.22) * v * (1 + heavyExtra * 0.10);
      pGain.gain.setValueAtTime(0.001, now);
      pGain.gain.linearRampToValueAtTime(Math.min(0.55, pPeak), now + 0.002);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + (shotgun ? 0.125 : 0.082) * (1 + heavyExtra * 0.16));
      puff.connect(pFilter).connect(pGain);
      if (!this.routeSfx(pGain, 0.14, puff, pan, true)) {
        try { puff.disconnect(); pFilter.disconnect(); pGain.disconnect(); } catch { /* ignore */ }
        releaseGunshot();
        return;
      }
      gunFallbackTimer = window.setTimeout(releaseGunshot, 650);
      this.pendingCleanupTimers.add(gunFallbackTimer);
      puff.addEventListener('ended', () => {
        try { pFilter.disconnect(); } catch { /* ignore */ }
        releaseGunshot();
      }, { once: true });
      puff.start(now);
      puff.stop(now + 0.16);

      // B. Short muted air-seal low thump (no boomy valley reverb!)
      const sOsc = this.ctx.createOscillator();
      sOsc.type = 'sine';
      sOsc.frequency.setValueAtTime((shotgun ? 112 : 136) / (1 + heavyExtra * 0.22) * pitchJitter, now);
      sOsc.frequency.exponentialRampToValueAtTime(44, now + (shotgun ? 0.085 : 0.058));
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.001, now);
      sGain.gain.linearRampToValueAtTime((shotgun ? 0.28 : 0.20) * v * (1 + heavyExtra * 0.20), now + 0.002);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + (shotgun ? 0.095 : 0.068));
      sOsc.connect(sGain);
      if (this.routeSfx(sGain, 0.12, sOsc, pan, true)) {
        sOsc.start(now);
        sOsc.stop(now + 0.11);
      }

      // C. Crisp mechanical bolt / slide cycle clack (the signature sound of a real suppressed shot)
      const cycleDelay = action === 'bolt' ? 0.0 : action === 'revolver' ? 0.012 : 0.024 + Math.random() * 0.008;
      if (this.crunchBuffer) {
        const clack = this.ctx.createBufferSource();
        clack.buffer = this.crunchBuffer;
        const cBp = this.ctx.createBiquadFilter();
        cBp.type = 'bandpass';
        cBp.frequency.setValueAtTime((action === 'revolver' ? 2800 : 2350) * pitchJitter, now + cycleDelay);
        cBp.Q.value = 1.9;
        const cG = this.ctx.createGain();
        cG.gain.setValueAtTime(0.001, now + cycleDelay);
        cG.gain.linearRampToValueAtTime((action === 'semi' ? 0.20 : 0.13) * v, now + cycleDelay + 0.002);
        cG.gain.exponentialRampToValueAtTime(0.001, now + cycleDelay + 0.042);
        clack.connect(cBp).connect(cG);
        if (this.routeSfx(cG, 0.08, clack, pan)) {
          clack.addEventListener('ended', () => { try { cBp.disconnect(); } catch { /* ignore */ } }, { once: true });
          clack.start(now + cycleDelay);
          clack.stop(now + cycleDelay + 0.048);
        }
      }

      // D. Soft muted supersonic whip crack (only when firing supersonic rounds through a can)
      if (supersonicCrack && layers.includeCrack) {
        const crack = this.ctx.createBufferSource();
        crack.buffer = this.crunchBuffer ?? this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(2400, now + 0.006);
        const crG = this.ctx.createGain();
        crG.gain.setValueAtTime(0.001, now);
        crG.gain.setValueAtTime(0.16 * v, now + 0.006);
        crG.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        crack.connect(hp).connect(crG);
        if (this.routeSfx(crG, 0.28, crack, pan)) {
          crack.addEventListener('ended', () => { try { hp.disconnect(); } catch { /* ignore */ } }, { once: true });
          crack.start(now + 0.006);
          crack.stop(now + 0.062);
        }
      }

      return;
    }

    // 1. Saturated Raw Chamber Bark (dedicated per-shot WaveShaper sharing gritCurve => ZERO cross-talk on fast fire!)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseFreq = (shotgun ? 640 : isRevolver ? 1480 : isLever ? 1040 : 1180) / (1 + heavyExtra * 0.36);
    filter.frequency.setValueAtTime(baseFreq * pitchJitter, now);
    filter.frequency.exponentialRampToValueAtTime(
      128 / (1 + heavyExtra * 0.28),
      now + (shotgun ? 0.42 : 0.31) * (1 + heavyExtra * 0.28),
    );
    filter.Q.value = 0.58 + heavyExtra * 0.14;

    const gain = this.ctx.createGain();
    const peak = (shotgun ? 0.78 : isRevolver ? 0.62 : 0.68) * v * (1 + heavyExtra * 0.16);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(Math.min(1.05, peak), now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (shotgun ? 0.42 : 0.31) * (1 + heavyExtra * 0.22));

    let shotShaper: WaveShaperNode | null = null;
    if (this.gritCurve) {
      shotShaper = this.ctx.createWaveShaper();
      shotShaper.curve = this.gritCurve;
      shotShaper.oversample = 'none';
      noise.connect(filter).connect(shotShaper).connect(gain);
    } else {
      noise.connect(filter).connect(gain);
    }
    if (!this.routeSfx(gain, 0.90, noise, pan, true)) {
      try {
        noise.disconnect();
        filter.disconnect();
        shotShaper?.disconnect();
        gain.disconnect();
      } catch { /* ignore */ }
      releaseGunshot();
      return;
    }
    gunFallbackTimer = window.setTimeout(releaseGunshot, 950);
    this.pendingCleanupTimers.add(gunFallbackTimer);
    noise.addEventListener('ended', () => {
      try {
        filter.disconnect();
        shotShaper?.disconnect();
      } catch { /* already disconnected */ }
      releaseGunshot();
    }, { once: true });
    noise.start(now);
    noise.stop(now + (shotgun ? 0.46 : 0.36));

    // 1b. Outdoor Valley / Ridge Slapback Reflection Tail (skipped during heavy rapid fire to prevent mud & pumping)
    if (v > 0.12 && layers.includeTail) {
      const tailDelay = 0.075 + Math.random() * 0.045;
      const tail = this.ctx.createBufferSource();
      tail.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
      const tlp = this.ctx.createBiquadFilter();
      tlp.type = 'lowpass';
      tlp.frequency.setValueAtTime(shotgun ? 720 : 880, now + tailDelay);
      tlp.frequency.exponentialRampToValueAtTime(140, now + tailDelay + (shotgun ? 0.78 : 0.62));
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(0.0005, now + tailDelay);
      tg.gain.linearRampToValueAtTime((shotgun ? 0.24 : 0.17) * v, now + tailDelay + 0.02);
      tg.gain.exponentialRampToValueAtTime(0.0005, now + tailDelay + (shotgun ? 0.85 : 0.68));
      tail.connect(tlp).connect(tg);
      if (this.routeSfx(tg, 0.90, tail, pan * 0.6)) {
        tail.addEventListener('ended', () => { try { tlp.disconnect(); } catch { /* ignore */ } }, { once: true });
        tail.start(now + tailDelay);
        tail.stop(now + tailDelay + 0.9);
      }
    }

    // 2. Gritty Mechanical Breech Snap + Crunch Transient
    if (this.crunchBuffer) {
      const crunch = this.ctx.createBufferSource();
      crunch.buffer = this.crunchBuffer;
      const cFilter = this.ctx.createBiquadFilter();
      cFilter.type = 'bandpass';
      cFilter.frequency.setValueAtTime((shotgun ? 1320 : 2100) * pitchJitter, now);
      cFilter.Q.value = 1.1;
      const cGain = this.ctx.createGain();
      const cPeak = (shotgun ? 0.40 : 0.32) * v;
      cGain.gain.setValueAtTime(cPeak, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + (shotgun ? 0.15 : 0.10));
      crunch.connect(cFilter).connect(cGain);
      if (this.routeSfx(cGain, 0.50, crunch, pan, true)) {
        crunch.addEventListener('ended', () => { try { cFilter.disconnect(); } catch { /* ignore */ } }, { once: true });
        crunch.start(now);
        crunch.stop(now + 0.16);
      }
    }

    // 3. Heavy Chest-Thump Sub-Bass Kick + Pressure Wave (extra bassy punch on heavy calibers)
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(((shotgun ? 138 : isRevolver ? 176 : 162) / (1 + heavyExtra * 0.30)) * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(16, 22 - heavyExtra * 5.5), now + (shotgun ? 0.22 : 0.16) * (1 + heavyExtra * 0.42));
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(Math.min(1.05, (shotgun ? 0.80 : 0.64) * v * (1 + heavyExtra * 0.52)), now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + (shotgun ? 0.24 : 0.18) * (1 + heavyExtra * 0.45));
    osc.connect(oGain);
    if (this.routeSfx(oGain, 0.54 + heavyExtra * 0.24, osc, pan, true)) {
      osc.start(now);
      osc.stop(now + 0.25 * (1 + heavyExtra * 0.50));
    }

    // 3b. Extra sub-octave boom layer for heavy/magnum/shotgun/AMR/musket calibers
    if (heavyExtra > 0.08 && layers.includeSubOctave) {
      const subOsc = this.ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime((80 - Math.min(30, heavyExtra * 30)) * pitchJitter, now);
      subOsc.frequency.exponentialRampToValueAtTime(19, now + 0.28 + heavyExtra * 0.18);
      const subG = this.ctx.createGain();
      subG.gain.setValueAtTime(0.001, now);
      subG.gain.linearRampToValueAtTime(Math.min(0.68, 0.42 * heavyExtra * v), now + 0.005);
      subG.gain.exponentialRampToValueAtTime(0.0005, now + 0.32 + heavyExtra * 0.20);
      subOsc.connect(subG);
      if (this.routeSfx(subG, 0.72, subOsc, pan)) {
        subOsc.start(now);
        subOsc.stop(now + 0.38 + heavyExtra * 0.24);
      }
    }

    // 4. Supersonic Whip Crack (band-limited so gunfire punches without ear fatigue)
    if (supersonicCrack && layers.includeCrack) {
      const crack = this.ctx.createBufferSource();
      crack.buffer = this.crunchBuffer ?? this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2150, now + 0.008);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(5600, now + 0.008);
      const cGain = this.ctx.createGain();
      cGain.gain.setValueAtTime(0.001, now);
      cGain.gain.setValueAtTime(0.26 * v, now + 0.008);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      crack.connect(hp).connect(lp).connect(cGain);
      if (this.routeSfx(cGain, 0.74, crack, pan)) {
        crack.addEventListener('ended', () => { try { hp.disconnect(); lp.disconnect(); } catch { /* ignore */ } }, { once: true });
        crack.start(now + 0.008);
        crack.stop(now + 0.105);
      }
    }

    void layers.includeShell;
  }

  /**
   * Subtle, quiet, height-delayed & stereo-panned spent casing landing sound (brass or plastic shotgun hull).
   * Designed so you gently notice it after ejection — quieter on soft ground, randomized volume & secondary micro-bounce.
   */
  playCasingDrop(
    pan = 0.62,
    delaySec = 0.46,
    volumeScale = 1.0,
    isShotgunHull = false,
  ): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const clampedPan = Math.max(-0.95, Math.min(0.95, Number.isFinite(pan) ? pan : 0.62));
    // Natural quiet-to-subtle variance (some casings land noticeably softer on grass/duff/dirt)
    const quietVar = 0.42 + Math.random() * 0.62;
    const gainMult = Math.max(0.005, Math.min(1.0, volumeScale * quietVar));
    const t0 = this.ctx.currentTime + Math.max(0.14, Math.min(1.1, delaySec + (Math.random() - 0.5) * 0.09));

    const playTick = (tHit: number, amp: number, pitchMul: number) => {
      if (!this.ctx) return;
      if (isShotgunHull) {
        // Hollow plastic 12ga hull click-thud
        const hull = this.ctx.createOscillator();
        hull.type = 'triangle';
        hull.frequency.setValueAtTime((620 + Math.random() * 140) * pitchMul, tHit);
        hull.frequency.exponentialRampToValueAtTime(240, tHit + 0.026);
        const hg = this.ctx.createGain();
        hg.gain.setValueAtTime(0.0003, tHit);
        hg.gain.linearRampToValueAtTime(0.022 * amp, tHit + 0.002);
        hg.gain.exponentialRampToValueAtTime(0.0002, tHit + 0.032);
        hull.connect(hg);
        if (this.routeSfx(hg, 0.14, hull, clampedPan)) {
          hull.start(tHit);
          hull.stop(tHit + 0.038);
        }
        return;
      }
      // Subtle high metallic brass ping (quiet enough to feel grounded, crisp enough to notice when paying attention)
      const baseHz = (4600 + Math.random() * 1450) * pitchMul;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseHz, tHit);
      osc.frequency.exponentialRampToValueAtTime(baseHz * 0.72, tHit + 0.026);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0002, tHit);
      g.gain.linearRampToValueAtTime(0.017 * amp, tHit + 0.0018);
      g.gain.exponentialRampToValueAtTime(0.0002, tHit + 0.034);
      osc.connect(g);
      if (this.routeSfx(g, 0.15, osc, clampedPan)) {
        osc.start(tHit);
        osc.stop(tHit + 0.038);
      }
    };

    playTick(t0, gainMult, 1.0);
    // Tiny delayed secondary bounce clink (~65% of drops)
    if (Math.random() < 0.68) {
      playTick(t0 + 0.072 + Math.random() * 0.055, gainMult * (0.38 + Math.random() * 0.24), 1.08);
    }
  }

  /**
   * Cascading metallic brass casings hitting & bouncing on the ground during revolver reload dump.
   */
  playRevolverBrassDump(count = 6): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const n = Math.max(2, Math.min(8, count));
    for (let i = 0; i < n; i++) {
      const hitT = now + 0.14 + i * (0.042 + Math.random() * 0.038);
      const baseHz = 3600 + Math.random() * 1400;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseHz, hitT);
      osc.frequency.exponentialRampToValueAtTime(baseHz * 0.56, hitT + 0.036);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, hitT);
      g.gain.linearRampToValueAtTime(0.045 + Math.random() * 0.022, hitT + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0005, hitT + 0.048);
      osc.connect(g);
      this.routeSfx(g, 0.22, osc, (Math.random() - 0.5) * 0.35);
      osc.start(hitT);
      osc.stop(hitT + 0.055);
      // Tiny secondary bounce clink
      const bT = hitT + 0.068 + Math.random() * 0.045;
      const bOsc = this.ctx.createOscillator();
      bOsc.type = 'sine';
      bOsc.frequency.setValueAtTime(baseHz * 1.12, bT);
      bOsc.frequency.exponentialRampToValueAtTime(baseHz * 0.72, bT + 0.022);
      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(0.0005, bT);
      bg.gain.linearRampToValueAtTime(0.018, bT + 0.002);
      bg.gain.exponentialRampToValueAtTime(0.0005, bT + 0.028);
      bOsc.connect(bg);
      this.routeSfx(bg, 0.16, bOsc, (Math.random() - 0.5) * 0.45);
      bOsc.start(bT);
      bOsc.stop(bT + 0.032);
    }
  }

  /**
   * Distance-attenuated, stereo-panned gunshot for NPCs (raiders, town guards, remote players).
   * Noticeably lower volume than first-person player gunshots, with natural distance roll-off
   * and stereo spatialization so distant firefights add atmosphere without deafening the player.
   */
  playNpcGunshot(
    distM: number,
    relativeBearingDeg = 0,
    suppressed = false,
    shotgun = false,
    action: 'bolt' | 'semi' | 'pump' | 'lever' | 'revolver' | 'double_barrel' = 'semi',
  ): void {
    if (distM > 85) return;
    // NPC gunshots base scale is ~0.24 of player first-person volume at close range
    const distFactor = Math.max(0.03, 1 / (1 + distM * 0.075));
    const npcVolume = (suppressed ? 0.16 : 0.24) * distFactor;
    if (npcVolume < 0.008) return;

    // Stereo panning based on relative bearing to player (-90 = left, +90 = right)
    const pan = Math.max(-0.95, Math.min(0.95, Math.sin((relativeBearingDeg * Math.PI) / 180)));

    // Distant shots (> 16m) soften/skip supersonic crack unless nearby
    const playCrack = !suppressed && distM < 16;

    // Spent brass casing audio only audible within 8m
    const effectiveAction = distM < 8 ? action : 'bolt';

    this.playGunshot(suppressed, playCrack, shotgun, effectiveAction, npcVolume, pan);
  }

  playDryClick(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1400, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.025);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g);
    this.routeSfx(g, 0.2, osc);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  playWeaponCycle(kind: 'bolt' | 'pump' | 'lever' | 'reload'): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const steps =
      kind === 'bolt'
        ? [
            { t: 0.22, f: 2100, dur: 0.045, gain: 0.075 },
            { t: 0.34, f: 1450, dur: 0.055, gain: 0.085 },
            { t: 0.46, f: 2400, dur: 0.04, gain: 0.07 },
          ]
        : kind === 'pump'
          ? [
              { t: 0.16, f: 1150, dur: 0.065, gain: 0.11 },
              { t: 0.28, f: 1620, dur: 0.06, gain: 0.1 },
            ]
          : kind === 'lever'
            ? [
                { t: 0.14, f: 1820, dur: 0.042, gain: 0.09 },
                { t: 0.24, f: 2320, dur: 0.045, gain: 0.085 },
              ]
            : [
                { t: 0.08, f: 1750, dur: 0.04, gain: 0.08 },
                { t: 0.48, f: 1320, dur: 0.05, gain: 0.095 },
                { t: 0.92, f: 2250, dur: 0.045, gain: 0.09 },
              ];
    for (const s of steps) {
      const start = now + s.t;
      const n = this.ctx.createBufferSource();
      n.buffer = this.crunchBuffer ?? this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(s.f * (0.94 + Math.random() * 0.12), start);
      bp.Q.value = 3.0;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(s.gain, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, start + s.dur);
      n.connect(bp).connect(g);
      this.routeSfx(g, 0.25, n);
      n.start(start);
      n.stop(start + s.dur + 0.015);
    }
  }

  playSuppressorToggle(attached: boolean): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const steps = attached
      ? [
          { t: 0.0, f: 1600, dur: 0.048, gain: 0.08 },
          { t: 0.07, f: 1950, dur: 0.045, gain: 0.085 },
          { t: 0.14, f: 2450, dur: 0.04, gain: 0.09 },
          { t: 0.21, f: 3100, dur: 0.032, gain: 0.105 },
        ]
      : [
          { t: 0.0, f: 2800, dur: 0.035, gain: 0.095 },
          { t: 0.065, f: 2200, dur: 0.042, gain: 0.085 },
          { t: 0.13, f: 1700, dur: 0.048, gain: 0.08 },
          { t: 0.2, f: 1300, dur: 0.052, gain: 0.075 },
        ];
    for (const s of steps) {
      const start = now + s.t;
      const n = this.ctx.createBufferSource();
      n.buffer = this.crunchBuffer ?? this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(s.f * (0.95 + Math.random() * 0.1), start);
      bp.Q.value = 5.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(s.gain, start + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, start + s.dur);
      n.connect(bp).connect(g);
      this.routeSfx(g, 0.28, n);
      n.start(start);
      n.stop(start + s.dur + 0.015);
    }
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const lockT = now + (attached ? 0.215 : 0.005);
    osc.frequency.setValueAtTime(attached ? 920 : 1280, lockT);
    osc.frequency.exponentialRampToValueAtTime(attached ? 1480 : 620, lockT + 0.045);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.001, lockT);
    og.gain.linearRampToValueAtTime(0.06, lockT + 0.006);
    og.gain.exponentialRampToValueAtTime(0.0008, lockT + 0.055);
    osc.connect(og);
    this.routeSfx(og, 0.22, osc);
    osc.start(lockT);
    osc.stop(lockT + 0.06);
  }

  /**
   * Subtle, mechanical per-stage reload foley clicks synced to gun animation phases.
   */
  playReloadStep(
    stage:
      | 'mag_out'
      | 'mag_in'
      | 'bolt_open'
      | 'bolt_close'
      | 'slide_rack'
      | 'pump_back'
      | 'pump_fwd'
      | 'lever_down'
      | 'lever_up'
      | 'cyl_open'
      | 'cyl_click'
      | 'cyl_close'
      | 'shell_in'
      | 'bow_nock',
  ): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const spec: Record<typeof stage, { f: number; fEnd: number; q: number; dur: number; gain: number; tone?: number; toneGain?: number }> = {
      mag_out: { f: 1680, fEnd: 980, q: 3.6, dur: 0.048, gain: 0.052, tone: 820, toneGain: 0.018 },
      mag_in: { f: 1120, fEnd: 680, q: 2.8, dur: 0.062, gain: 0.068, tone: 410, toneGain: 0.028 },
      bolt_open: { f: 2250, fEnd: 1580, q: 4.2, dur: 0.046, gain: 0.056, tone: 1420, toneGain: 0.022 },
      bolt_close: { f: 2560, fEnd: 1240, q: 3.4, dur: 0.055, gain: 0.068, tone: 980, toneGain: 0.026 },
      slide_rack: { f: 2420, fEnd: 1750, q: 3.8, dur: 0.052, gain: 0.062, tone: 1260, toneGain: 0.022 },
      pump_back: { f: 1080, fEnd: 740, q: 2.4, dur: 0.068, gain: 0.072 },
      pump_fwd: { f: 1480, fEnd: 960, q: 2.9, dur: 0.064, gain: 0.074, tone: 640, toneGain: 0.024 },
      lever_down: { f: 1920, fEnd: 1280, q: 4.0, dur: 0.042, gain: 0.056, tone: 1140, toneGain: 0.02 },
      lever_up: { f: 2380, fEnd: 1520, q: 4.2, dur: 0.046, gain: 0.062, tone: 1380, toneGain: 0.022 },
      cyl_open: { f: 1540, fEnd: 1120, q: 4.8, dur: 0.04, gain: 0.054, tone: 1680, toneGain: 0.022 },
      cyl_click: { f: 2950, fEnd: 2200, q: 6.0, dur: 0.022, gain: 0.048, tone: 2150, toneGain: 0.02 },
      cyl_close: { f: 1780, fEnd: 920, q: 3.8, dur: 0.046, gain: 0.064, tone: 960, toneGain: 0.026 },
      shell_in: { f: 1320, fEnd: 880, q: 3.2, dur: 0.038, gain: 0.048, tone: 540, toneGain: 0.018 },
      bow_nock: { f: 960, fEnd: 640, q: 3.0, dur: 0.036, gain: 0.044 },
    };
    const s = spec[stage];
    const jitter = 0.94 + Math.random() * 0.12;
    const src = this.ctx.createBufferSource();
    src.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(s.f * jitter, now);
    bp.frequency.exponentialRampToValueAtTime(Math.max(240, s.fEnd * jitter), now + s.dur);
    bp.Q.value = s.q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0008, now);
    g.gain.linearRampToValueAtTime(s.gain, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0006, now + s.dur);
    src.connect(bp).connect(g);
    this.routeSfx(g, 0.22, src);
    src.start(now);
    src.stop(now + s.dur + 0.015);

    if (s.tone && s.toneGain) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(s.tone * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(140, s.tone * 0.56), now + s.dur * 0.8);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(s.toneGain, now);
      og.gain.exponentialRampToValueAtTime(0.0006, now + s.dur * 0.85);
      osc.connect(og);
      this.routeSfx(og, 0.2, osc);
      osc.start(now);
      osc.stop(now + s.dur + 0.01);
    }
  }

  playDoorToggle(isIron: boolean, opening: boolean): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = isIron ? 'sawtooth' : 'triangle';
    const startF = isIron ? (opening ? 240 : 340) : (opening ? 190 : 280);
    const endF = isIron ? (opening ? 460 : 140) : (opening ? 340 : 120);
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(endF, now + 0.16);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = isIron ? 760 : 420;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(f).connect(g);
    this.routeSfx(g, 0.5, osc);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playGlassShatter(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Crisp high-frequency initial glass fracture burst
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(3400, now);
    hp.frequency.exponentialRampToValueAtTime(1600, now + 0.14);
    hp.Q.value = 0.7;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.001, now);
    cg.gain.linearRampToValueAtTime(0.28, now + 0.004);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    crack.connect(hp).connect(cg);
    this.routeSfx(cg, 0.55, crack);
    crack.start(now);
    crack.stop(now + 0.2);
    // Cascading tinkling shard chimes
    for (let i = 0; i < 6; i++) {
      const t = now + i * (0.02 + Math.random() * 0.018);
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(2400 + Math.random() * 3200, t);
      osc.frequency.exponentialRampToValueAtTime(950 + Math.random() * 450, t + 0.09);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.085, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      osc.connect(g);
      this.routeSfx(g, 0.62, osc);
      osc.start(t);
      osc.stop(t + 0.11);
    }
  }

  playFoliageRustle(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.045, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    n.connect(f).connect(g);
    this.routeSfx(g, 0.2, n);
    n.start(now);
    n.stop(now + 0.16);
  }

  playSwimStroke(fast = false, pan = 0): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const msNow = performance.now();
    if (msNow - this.lastSwimStrokeMs < (fast ? 180 : 250)) return;
    this.lastSwimStrokeMs = msNow;
    const now = this.ctx.currentTime;
    const variant = Math.floor(Math.random() * 3); // 0=scoop pull, 1=surface chop, 2=deep kick roll
    const jit = 0.78 + Math.random() * 0.44;
    const volScale = fast ? 1.48 : 0.92 + Math.random() * 0.24;
    const durScale = fast ? 0.85 + Math.random() * 0.22 : 0.9 + Math.random() * 0.35;

    // 1. Sub-surface low swirl / body push
    const n1 = this.ctx.createBufferSource();
    n1.buffer = this.noiseBuffer;
    const f1 = this.ctx.createBiquadFilter();
    f1.type = 'bandpass';
    const startHz = (variant === 0 ? 440 : variant === 1 ? 660 : 340) * jit;
    const endHz = (variant === 2 ? 120 : 175) * (0.85 + Math.random() * 0.25);
    f1.frequency.setValueAtTime(startHz, now);
    f1.frequency.exponentialRampToValueAtTime(Math.max(85, endHz), now + 0.28 * durScale);
    f1.Q.value = variant === 2 ? 0.8 : 1.15 + Math.random() * 0.5;
    const g1 = this.ctx.createGain();
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.linearRampToValueAtTime((fast ? 0.19 : 0.12) * volScale, now + 0.025 + Math.random() * 0.03);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.30 * durScale);
    n1.connect(f1).connect(g1);
    this.routeSfx(g1, fast ? 0.42 : 0.28, n1, pan + (Math.random() - 0.5) * 0.25);
    n1.start(now, Math.random() * 0.4);
    n1.stop(now + 0.33 * durScale);

    // 2. Crisp frothy surface splash spray (staggered naturally)
    const sprayDelay = 0.015 + Math.random() * 0.055;
    const n2 = this.ctx.createBufferSource();
    n2.buffer = this.noiseBuffer;
    const f2 = this.ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime((fast ? 1650 : 1220) * jit, now + sprayDelay);
    f2.frequency.exponentialRampToValueAtTime((fast ? 760 : 580) * jit, now + sprayDelay + 0.18 * durScale);
    f2.Q.value = 0.7 + Math.random() * 0.6;
    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.001, now + sprayDelay);
    g2.gain.linearRampToValueAtTime((fast ? 0.14 : 0.055) * volScale, now + sprayDelay + 0.022);
    g2.gain.exponentialRampToValueAtTime(0.001, now + sprayDelay + 0.20 * durScale);
    n2.connect(f2).connect(g2);
    this.routeSfx(g2, fast ? 0.34 : 0.20, n2, pan + (Math.random() - 0.5) * 0.38);
    n2.start(now + sprayDelay, Math.random() * 0.5);
    n2.stop(now + sprayDelay + 0.23 * durScale);

    // 3. Organic micro-bubbles & droplet pops (breaks repetitive noise rhythm)
    const popCount = fast ? 3 + Math.floor(Math.random() * 2) : 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < popCount; i++) {
      const t0 = now + 0.03 + Math.random() * (fast ? 0.18 : 0.24);
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const fBase = 240 + Math.random() * 480;
      osc.frequency.setValueAtTime(fBase, t0);
      osc.frequency.exponentialRampToValueAtTime(fBase * (1.45 + Math.random() * 0.5), t0 + 0.045);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.0005, t0);
      og.gain.linearRampToValueAtTime((fast ? 0.032 : 0.018) * (0.7 + Math.random() * 0.6), t0 + 0.008);
      og.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.055);
      osc.connect(og);
      this.routeSfx(og, 0.24, osc, pan + (Math.random() - 0.5) * 0.5);
      osc.start(t0);
      osc.stop(t0 + 0.06);
    }
  }

  playCarAlarmPulse(
    highTone: boolean,
    pan = 0,
    lowpassHz = 6500,
    reverbSend = 0.28,
    distanceM = 0,
  ): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0.05, 1 / (1 + distanceM * 0.032 + distanceM * distanceM * 0.0005));
    const f1Hz = highTone ? 880 : 660;
    const f2Hz = highTone ? 1110 : 830;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.max(420, Math.min(12000, lowpassHz));

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14 * atten, now + 0.014);
    g.gain.setValueAtTime(0.13 * atten, now + 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.30);

    const o1 = this.ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.setValueAtTime(f1Hz, now);
    const o2 = this.ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.setValueAtTime(f2Hz, now);
    const mix2 = this.ctx.createGain();
    mix2.gain.value = 0.35;

    o1.connect(lp);
    o2.connect(mix2).connect(lp);
    lp.connect(g);
    this.routeSfx(g, Math.min(0.85, reverbSend), o1, pan);
    o1.start(now);
    o2.start(now);
    o1.stop(now + 0.32);
    o2.stop(now + 0.32);
  }

  /**
   * Layered physically-inspired water splash synthesizer:
   * pink/brown weighted cavity plunge, staggered liquid slap curtains, soft plunge thump,
   * and Minnaert resonant rising-pitch bubble/droplet plops.
   */
  playWaterSplash(intensity = 0.7, pan = 0, distanceM = 0): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const msNow = performance.now();
    if (msNow - this.lastWaterSplashMs < 110) return;
    this.lastWaterSplashMs = msNow;
    const now = this.ctx.currentTime;
    const k = Math.max(0.18, Math.min(1.4, intensity));
    const atten = distanceM > 0 ? Math.max(0.06, 1 / (1 + distanceM * 0.05 + distanceM * distanceM * 0.0014)) : 1.0;
    const gainCap = Math.min(0.72, (0.20 + k * 0.36) * atten);
    const jit = 0.88 + Math.random() * 0.24;
    const fluidBuf = this.crunchBuffer ?? this.brownNoiseBuffer ?? this.noiseBuffer;
    const deepBuf = this.brownNoiseBuffer ?? this.crunchBuffer ?? this.noiseBuffer;

    // 1. Deep wet cavity plunge (pink/brown weighted noise swept downward through resonant bandpass)
    const cavity = this.ctx.createBufferSource();
    cavity.buffer = deepBuf;
    const cBp = this.ctx.createBiquadFilter();
    cBp.type = 'bandpass';
    cBp.frequency.setValueAtTime((620 + k * 210) * jit, now);
    cBp.frequency.exponentialRampToValueAtTime(Math.max(95, (145 - k * 22) * jit), now + 0.28 + k * 0.22);
    cBp.Q.value = 1.05 + Math.random() * 0.4;
    const cLp = this.ctx.createBiquadFilter();
    cLp.type = 'lowpass';
    cLp.frequency.setValueAtTime(2200 * jit, now);
    cLp.frequency.exponentialRampToValueAtTime(480, now + 0.34 + k * 0.24);
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.001, now);
    cGain.gain.linearRampToValueAtTime(Math.min(0.65, gainCap * 1.15), now + 0.018);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38 + k * 0.28);
    cavity.connect(cBp).connect(cLp).connect(cGain);
    this.routeSfx(cGain, 0.46, cavity, pan);
    cavity.start(now, Math.random() * 0.6);
    cavity.stop(now + 0.42 + k * 0.30);

    // 2. Initial liquid surface slap (broadband shaped sheet impact — no harsh hiss)
    const slap = this.ctx.createBufferSource();
    slap.buffer = fluidBuf;
    const sBp = this.ctx.createBiquadFilter();
    sBp.type = 'bandpass';
    sBp.frequency.setValueAtTime((1420 + (1 - k) * 380) * jit, now);
    sBp.frequency.exponentialRampToValueAtTime(420 * jit, now + 0.14 + k * 0.12);
    sBp.Q.value = 0.72;
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.001, now);
    sGain.gain.linearRampToValueAtTime(Math.min(0.48, gainCap * 0.85), now + 0.008);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19 + k * 0.16);
    slap.connect(sBp).connect(sGain);
    this.routeSfx(sGain, 0.38, slap, pan + (Math.random() - 0.5) * 0.18);
    slap.start(now, Math.random() * 0.7);
    slap.stop(now + 0.22 + k * 0.18);

    // 3. Soft sub-surface plunge thump (gives heavy weight to jumps, bodies & boulders)
    if (k >= 0.35) {
      const thump = this.ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime((118 + k * 28) * jit, now);
      thump.frequency.exponentialRampToValueAtTime(38, now + 0.13 + k * 0.09);
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(0.001, now);
      tg.gain.linearRampToValueAtTime(Math.min(0.36, gainCap * 0.52), now + 0.012);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.17 + k * 0.10);
      thump.connect(tg);
      this.routeSfx(tg, 0.28, thump, pan);
      thump.start(now);
      thump.stop(now + 0.19 + k * 0.12);
    }

    // 4. Staggered falling-sheet curtain & fizzing foam tail
    const sprayDelay = 0.05 + Math.random() * 0.04;
    const spray = this.ctx.createBufferSource();
    spray.buffer = fluidBuf;
    const spBp = this.ctx.createBiquadFilter();
    spBp.type = 'bandpass';
    spBp.frequency.setValueAtTime((1850 + k * 420) * jit, now + sprayDelay);
    spBp.frequency.exponentialRampToValueAtTime(680 * jit, now + sprayDelay + 0.34 + k * 0.28);
    spBp.Q.value = 0.62;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, now + sprayDelay);
    sg.gain.linearRampToValueAtTime(Math.min(0.34, gainCap * 0.52), now + sprayDelay + 0.055);
    sg.gain.exponentialRampToValueAtTime(0.001, now + sprayDelay + 0.42 + k * 0.32);
    spray.connect(spBp).connect(sg);
    this.routeSfx(sg, 0.54, spray, pan + (Math.random() - 0.5) * 0.26);
    spray.start(now + sprayDelay, Math.random() * 0.8);
    spray.stop(now + sprayDelay + 0.45 + k * 0.34);

    // 5. Organic Minnaert rising-pitch bubble cluster & secondary droplet plops
    const bubbleCount = Math.min(8, Math.max(3, Math.round(2.5 + k * 4.5)));
    for (let i = 0; i < bubbleCount; i++) {
      const t0 = now + 0.025 + Math.random() * (0.24 + k * 0.30);
      const dur = 0.038 + Math.random() * 0.045;
      const osc = this.ctx.createOscillator();
      osc.type = i % 3 === 0 ? 'triangle' : 'sine';
      const baseHz = (210 + Math.random() * 540) * (1.15 - Math.min(0.35, k * 0.22));
      osc.frequency.setValueAtTime(baseHz, t0);
      osc.frequency.exponentialRampToValueAtTime(baseHz * (1.55 + Math.random() * 0.65), t0 + dur * 0.9);
      const bg = this.ctx.createGain();
      const bPeak = Math.min(0.095, gainCap * (0.09 + Math.random() * 0.08));
      bg.gain.setValueAtTime(0.0005, t0);
      bg.gain.linearRampToValueAtTime(bPeak, t0 + 0.008);
      bg.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
      osc.connect(bg);
      this.routeSfx(bg, 0.34, osc, Math.max(-1, Math.min(1, pan + (Math.random() - 0.5) * 0.55)));
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    }
  }

  /**
   * Crisp kayak paddle entry, swirling pull drag, and delicate droplet pops.
   */
  playPaddleSplash(pan = 0, distanceM = 0, intensity = 0.42): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const msNow = performance.now();
    if (msNow - this.lastPaddleSplashMs < 140) return;
    this.lastPaddleSplashMs = msNow;
    const now = this.ctx.currentTime;
    const k = Math.max(0.2, Math.min(0.95, intensity));
    const atten = distanceM > 0 ? Math.max(0.05, 1 / (1 + distanceM * 0.065 + distanceM * distanceM * 0.002)) : 1.0;
    const vol = Math.min(0.28, (0.11 + k * 0.16) * atten);
    const jit = 0.9 + Math.random() * 0.2;
    const fluidBuf = this.crunchBuffer ?? this.brownNoiseBuffer ?? this.noiseBuffer;

    // 1. Blade slice & scoop pull
    const scoop = this.ctx.createBufferSource();
    scoop.buffer = fluidBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520 * jit, now);
    bp.frequency.exponentialRampToValueAtTime(1020 * jit, now + 0.08);
    bp.frequency.exponentialRampToValueAtTime(240 * jit, now + 0.28);
    bp.Q.value = 1.25;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(vol, now + 0.025);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    scoop.connect(bp).connect(sg);
    this.routeSfx(sg, 0.32, scoop, pan);
    scoop.start(now, Math.random() * 0.7);
    scoop.stop(now + 0.32);

    // 2. Two/three gentle sparkling paddle droplets
    const pops = 2 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < pops; i++) {
      const t0 = now + 0.03 + i * 0.055 + Math.random() * 0.04;
      const dur = 0.032 + Math.random() * 0.028;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const hz = (360 + Math.random() * 440) * jit;
      osc.frequency.setValueAtTime(hz, t0);
      osc.frequency.exponentialRampToValueAtTime(hz * (1.5 + Math.random() * 0.45), t0 + dur * 0.9);
      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(0.0005, t0);
      pg.gain.linearRampToValueAtTime(vol * (0.28 + Math.random() * 0.16), t0 + 0.006);
      pg.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
      osc.connect(pg);
      this.routeSfx(pg, 0.28, osc, Math.max(-1, Math.min(1, pan + (Math.random() - 0.5) * 0.22)));
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    }
  }

  playGatherChime(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.08);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    this.routeSfx(g, 0.3, osc);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Subtle muted chime when discovering a town or structure during active gameplay. */
  playDiscoverySparkle(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [440, 659.25, 880];
    for (let i = 0; i < notes.length; i++) {
      const t = now + i * 0.085;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], t);
      osc.frequency.exponentialRampToValueAtTime(notes[i] * 1.003, t + 0.32);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(0.024 * (1 - i * 0.16), t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0004, t + 0.42 + i * 0.05);
      osc.connect(g);
      this.routeSfx(g, 0.4, osc);
      osc.start(t);
      osc.stop(t + 0.5 + i * 0.05);
    }
  }

  playArmorClang(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1950 + Math.random() * 280, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    this.routeSfx(g, 0.55, osc);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playImpact(kind: 'wood' | 'stone' | 'flesh' | 'collapse', volume = 1.0, pan = 0, distanceMeters?: number): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dist = typeof distanceMeters === 'number' && Number.isFinite(distanceMeters) ? Math.max(0, distanceMeters) : 0;
    // Distance attenuation: crisp & loud up close, naturally quieter and slightly muffled from afar
    const distAtten = dist > 0 ? Math.max(0.14, 1 / (1 + dist * 0.048 + dist * dist * 0.0012)) : 1.0;
    const airMuffle = dist > 0 ? Math.max(0.32, 1 / (1 + dist * 0.032)) : 1.0;
    const v = Math.max(0, Math.min(2.2, volume * distAtten));
    const jit = 0.88 + Math.random() * 0.26;

    if (kind === 'flesh') {
      // Layered wet flesh gush: (1) high-energy wet puncture squelch, (2) sloshing arterial gush tail,
      // (3) wet cartilage/bone snap, (4) punchy meaty body thump
      const gush = this.ctx.createBufferSource();
      gush.buffer = this.noiseBuffer;
      const gbp = this.ctx.createBiquadFilter();
      gbp.type = 'bandpass';
      gbp.frequency.setValueAtTime(1480 * jit * airMuffle, now);
      gbp.frequency.exponentialRampToValueAtTime(340 * jit * airMuffle, now + 0.13);
      gbp.Q.value = 1.65;
      const gg = this.ctx.createGain();
      gg.gain.setValueAtTime(0.001, now);
      gg.gain.linearRampToValueAtTime(0.46 * v, now + 0.006);
      gg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      gush.connect(gbp).connect(gg);
      this.routeSfx(gg, 0.56, gush, pan);
      gush.start(now);
      gush.stop(now + 0.16);

      // Wet arterial slosh tail (slightly delayed resonant filter sweep feels squishy/gushy!)
      const slosh = this.ctx.createBufferSource();
      slosh.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
      const sbp = this.ctx.createBiquadFilter();
      sbp.type = 'bandpass';
      sbp.frequency.setValueAtTime(760 * jit * airMuffle, now + 0.018);
      sbp.frequency.exponentialRampToValueAtTime(210 * jit * airMuffle, now + 0.19);
      sbp.Q.value = 3.1;
      const slg = this.ctx.createGain();
      slg.gain.setValueAtTime(0.001, now + 0.015);
      slg.gain.linearRampToValueAtTime(0.32 * v, now + 0.042);
      slg.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      slosh.connect(sbp).connect(slg);
      this.routeSfx(slg, 0.48, slosh, pan);
      slosh.start(now + 0.015);
      slosh.stop(now + 0.22);

      // Subtle wet tissue rip / bone snap transient (fades quickly over distance)
      if (dist < 48) {
        const snap = this.ctx.createBufferSource();
        snap.buffer = this.crunchBuffer ?? this.noiseBuffer;
        const hbp = this.ctx.createBiquadFilter();
        hbp.type = 'bandpass';
        hbp.frequency.setValueAtTime(2450 * jit * airMuffle, now + 0.004);
        hbp.frequency.exponentialRampToValueAtTime(680 * jit * airMuffle, now + 0.068);
        hbp.Q.value = 2.1;
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.22 * v, now + 0.004);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        snap.connect(hbp).connect(sg);
        this.routeSfx(sg, 0.40, snap, pan);
        snap.start(now + 0.004);
        snap.stop(now + 0.085);
      }

      // Meaty low-end kinetic punch
      const thud = this.ctx.createOscillator();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(138 * jit, now);
      thud.frequency.exponentialRampToValueAtTime(34, now + 0.125);
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(0.34 * v, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.135);
      thud.connect(tg);
      this.routeSfx(tg, 0.46, thud, pan);
      thud.start(now);
      thud.stop(now + 0.145);
      return;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = kind === 'collapse' ? (this.brownNoiseBuffer ?? this.noiseBuffer) : this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = kind === 'collapse' ? 140 : kind === 'stone' ? 1550 : 620;
    f.Q.value = 1.8;
    const g = this.ctx.createGain();
    const dur = kind === 'collapse' ? 0.58 : 0.11;
    g.gain.setValueAtTime((kind === 'collapse' ? 0.44 : 0.18) * v, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(f).connect(g);
    this.routeSfx(g, kind === 'collapse' ? 0.85 : 0.36, noise, pan);
    noise.start(now);
    noise.stop(now + dur + 0.02);

    // Hollow axe knock for wood hits
    if (kind === 'wood') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(195 * jit, now);
      osc.frequency.exponentialRampToValueAtTime(78, now + 0.085);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.16 * v, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(og);
      this.routeSfx(og, 0.24, osc, pan);
      osc.start(now);
      osc.stop(now + 0.1);
    }
  }

  /**
   * Realistic per-material Web Audio foley for bullets, HL2-style melee strikes, block breaks & placements.
   */
  playMaterialImpact(kind: ImpactMaterialKind, mode: 'bullet' | 'melee' | 'break' | 'place'): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    if (kind === 'glass' && (mode === 'break' || mode === 'bullet')) {
      this.playGlassShatter();
      return;
    }

    const now = this.ctx.currentTime;
    const jitter = 0.88 + Math.random() * 0.24;
    const volScale = mode === 'break' ? 1.25 : mode === 'place' ? 0.62 : mode === 'melee' ? 1.05 : 0.92;
    const durScale = mode === 'break' ? 1.45 : mode === 'place' ? 0.72 : 1.0;

    // 1. Primary textured noise transient per material
    const noise = this.ctx.createBufferSource();
    noise.buffer =
      kind === 'dirt' || kind === 'mud' || kind === 'wood'
        ? (this.brownNoiseBuffer ?? this.noiseBuffer)
        : (this.crunchBuffer ?? this.noiseBuffer);
    const filter = this.ctx.createBiquadFilter();
    filter.type = kind === 'sand' || kind === 'snow' ? 'highpass' : 'bandpass';
    const baseFreq: Record<ImpactMaterialKind, number> = {
      dirt: 440,
      sand: 1850,
      mud: 310,
      snow: 1450,
      grass: 1200,
      wood: 660,
      stone: 1480,
      concrete: 1180,
      metal: 2850,
      glass: 3400,
    };
    filter.frequency.setValueAtTime(baseFreq[kind] * jitter, now);
    if (kind === 'mud') filter.frequency.exponentialRampToValueAtTime(160, now + 0.11 * durScale);
    filter.Q.value = kind === 'metal' ? 4.2 : kind === 'stone' || kind === 'concrete' ? 2.1 : kind === 'grass' ? 1.1 : 1.6;

    const ng = this.ctx.createGain();
    const dur = (kind === 'sand' ? 0.14 : kind === 'snow' ? 0.11 : kind === 'metal' ? 0.08 : 0.1) * durScale;
    ng.gain.setValueAtTime(Math.min(0.45, 0.19 * volScale), now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter).connect(ng);
    this.routeSfx(ng, this.isInCave ? 0.68 : 0.34, noise);
    noise.start(now);
    noise.stop(now + dur + 0.02);

    // 2. Body resonance / HL2 crowbar-on-metal dual-harmonic ring
    if (kind === 'metal') {
      const f1 = (mode === 'melee' ? 980 : 1620) * jitter;
      const f2 = (mode === 'melee' ? 2360 : 3180) * jitter;
      const ringDur = (mode === 'melee' ? 0.28 : mode === 'break' ? 0.34 : 0.18);
      for (let i = 0; i < 2; i++) {
        const osc = this.ctx.createOscillator();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(i === 0 ? f1 : f2, now);
        osc.frequency.exponentialRampToValueAtTime((i === 0 ? f1 : f2) * 0.78, now + ringDur);
        const og = this.ctx.createGain();
        og.gain.setValueAtTime((i === 0 ? 0.18 : 0.12) * volScale, now);
        og.gain.exponentialRampToValueAtTime(0.001, now + ringDur);
        osc.connect(og);
        this.routeSfx(og, this.isInCave ? 0.78 : 0.48, osc);
        osc.start(now);
        osc.stop(now + ringDur + 0.02);
      }
      return;
    }

    if (kind === 'glass') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(3200 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(2100, now + 0.09);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.11 * volScale, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(og);
      this.routeSfx(og, 0.3, osc);
      osc.start(now);
      osc.stop(now + 0.11);
      return;
    }

    // Low earthy thump / hollow wood knock / stone crack body
    const osc = this.ctx.createOscillator();
    osc.type = kind === 'wood' ? 'triangle' : 'sine';
    const startHz =
      kind === 'wood' ? 215 : kind === 'dirt' ? 112 : kind === 'mud' ? 96 : kind === 'stone' || kind === 'concrete' ? 168 : 135;
    osc.frequency.setValueAtTime(startHz * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(startHz * 0.42, now + 0.08 * durScale);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(Math.min(0.28, (kind === 'wood' ? 0.17 : kind === 'dirt' ? 0.16 : 0.12) * volScale), now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.09 * durScale);
    osc.connect(og);
    this.routeSfx(og, this.isInCave ? 0.62 : 0.24, osc);
    osc.start(now);
    osc.stop(now + 0.1 * durScale + 0.01);
  }

  /**
   * Stereo Doppler bullet whiz & supersonic snap when enemy gunfire misses close past the player.
   */
  playBulletWhiz(closestDistM: number, relativeBearingDeg: number): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const closeness = Math.max(0.15, Math.min(1, 1 - closestDistM / 3.6));
    const pan = Math.max(-1, Math.min(1, Math.sin((relativeBearingDeg * Math.PI) / 180)));

    const out: AudioNode =
      typeof this.ctx.createStereoPanner === 'function'
        ? (() => {
            const p = this.ctx!.createStereoPanner();
            p.pan.setValueAtTime(pan, now);
            return p;
          })()
        : this.ctx.createGain();

    // Doppler zip sweep
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3400 + closeness * 1600, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.19);
    bp.Q.value = 3.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.004, now);
    g.gain.linearRampToValueAtTime(0.24 * closeness, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    n.connect(bp).connect(g).connect(out);
    this.routeSfx(out, 0.28, n);
    n.start(now);
    n.stop(now + 0.22);

    // Sharp supersonic crack transient for very close passes (< 2.2m)
    if (closestDistM < 2.2) {
      const snap = this.ctx.createOscillator();
      snap.type = 'sawtooth';
      snap.frequency.setValueAtTime(1950 + Math.random() * 450, now + 0.02);
      snap.frequency.exponentialRampToValueAtTime(220, now + 0.065);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.18 * closeness, now + 0.02);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      snap.connect(sg).connect(out);
      snap.start(now + 0.02);
      snap.stop(now + 0.075);
    }
  }

  playFootstep(surfaceName: string, intensity: 'walk' | 'run' | 'crouch' = 'walk'): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const jitter = 0.86 + Math.random() * 0.28;
    const volScale = intensity === 'run' ? 1.48 : intensity === 'crouch' ? 0.42 : 1.0;
    const isWater = surfaceName.includes('Water') || surfaceName.includes('Bentonite') || surfaceName.includes('Mud');
    const isSnow = surfaceName.includes('Snow') || surfaceName.includes('Frost') || surfaceName.includes('Ice');
    const isWood =
      surfaceName.includes('Lumber') ||
      surfaceName.includes('Pine') ||
      surfaceName.includes('Barn') ||
      surfaceName.includes('Timber') ||
      surfaceName.includes('Plank') ||
      surfaceName.includes('Door');
    const isMetal = surfaceName.includes('Steel') || surfaceName.includes('Tin') || surfaceName.includes('Iron') || surfaceName.includes('Corrugated');
    const isGravel =
      surfaceName.includes('Gravel') ||
      surfaceName.includes('Scree') ||
      surfaceName.includes('Granite') ||
      surfaceName.includes('Limestone') ||
      surfaceName.includes('Asphalt') ||
      surfaceName.includes('Brick') ||
      surfaceName.includes('Concrete');

    // Stage 1: Primary heel-strike surface crunch
    const n = this.ctx.createBufferSource();
    n.buffer = isGravel || isSnow ? (this.crunchBuffer ?? this.noiseBuffer) : (this.brownNoiseBuffer ?? this.noiseBuffer);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = (isWater ? 460 : isSnow ? 1520 : isMetal ? 2550 : isGravel ? 1780 : isWood ? 580 : 820) * jitter;
    f.Q.value = isMetal ? 3.8 : isSnow ? 1.7 : isGravel ? 1.5 : 1.05;
    const g = this.ctx.createGain();
    const peak = (isGravel ? 0.095 : isWater ? 0.105 : isSnow ? 0.08 : isMetal ? 0.078 : isWood ? 0.064 : 0.06) * volScale;
    const dur = isWater ? 0.15 : isSnow ? 0.1 : isGravel ? 0.085 : 0.072;
    g.gain.setValueAtTime(peak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    n.connect(f).connect(g);
    this.routeSfx(g, this.isInCave ? 0.68 : this.isIndoors ? 0.46 : 0.18, n);
    n.start(now);
    n.stop(now + dur + 0.02);

    // Stage 2: Delayed toe-scuff / push-off grit for realistic rolling stride
    const toeDelay = intensity === 'run' ? 0.042 : 0.068;
    const tn = this.ctx.createBufferSource();
    tn.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const tf = this.ctx.createBiquadFilter();
    tf.type = 'bandpass';
    tf.frequency.value = (isMetal ? 2100 : isGravel ? 2250 : isSnow ? 1900 : 1280) * jitter;
    tf.Q.value = 1.8;
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.0005, now + toeDelay);
    tg.gain.linearRampToValueAtTime(peak * 0.48, now + toeDelay + 0.008);
    tg.gain.exponentialRampToValueAtTime(0.0008, now + toeDelay + 0.055);
    tn.connect(tf).connect(tg);
    this.routeSfx(tg, this.isInCave ? 0.55 : this.isIndoors ? 0.36 : 0.12, tn);
    tn.start(now + toeDelay);
    tn.stop(now + toeDelay + 0.065);

    // Boot heel weight thud (heavier sub-punch when running)
    const osc = this.ctx.createOscillator();
    osc.type = isMetal ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime((isMetal ? 360 : isWood ? 124 : isGravel ? 158 : 98) * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(isMetal ? 185 : 38, now + (intensity === 'run' ? 0.075 : 0.06));
    const og = this.ctx.createGain();
    og.gain.setValueAtTime((isWood ? 0.11 : isMetal ? 0.068 : 0.062) * volScale, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(og);
    this.routeSfx(og, this.isInCave ? 0.64 : this.isIndoors ? 0.48 : 0.16, osc);
    osc.start(now);
    osc.stop(now + 0.085);

    // Layered tactical gear foley: canvas/jacket rustle + strap/buckle rattle when moving briskly
    if (intensity === 'run' || (intensity === 'walk' && Math.random() < 0.72)) {
      const rustle = this.ctx.createBufferSource();
      rustle.buffer = this.noiseBuffer;
      const rbp = this.ctx.createBiquadFilter();
      rbp.type = 'bandpass';
      rbp.frequency.setValueAtTime((intensity === 'run' ? 2300 : 1850) * jitter, now + 0.015);
      rbp.frequency.linearRampToValueAtTime(1100, now + 0.12);
      rbp.Q.value = 1.6;
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.0005, now + 0.012);
      rg.gain.linearRampToValueAtTime(intensity === 'run' ? 0.044 : 0.016, now + 0.032);
      rg.gain.exponentialRampToValueAtTime(0.0005, now + (intensity === 'run' ? 0.14 : 0.095));
      rustle.connect(rbp).connect(rg);
      this.routeSfx(rg, 0.12, rustle);
      rustle.start(now + 0.012);
      rustle.stop(now + 0.15);

      if (intensity === 'run' && Math.random() < 0.78) {
        const clinkT = now + 0.028 + Math.random() * 0.035;
        const clink = this.ctx.createOscillator();
        clink.type = 'triangle';
        clink.frequency.setValueAtTime(3400 + Math.random() * 1400, clinkT);
        clink.frequency.exponentialRampToValueAtTime(2200, clinkT + 0.028);
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(0.0004, clinkT);
        cg.gain.linearRampToValueAtTime(0.016, clinkT + 0.003);
        cg.gain.exponentialRampToValueAtTime(0.0004, clinkT + 0.032);
        clink.connect(cg);
        this.routeSfx(cg, 0.18, clink);
        clink.start(clinkT);
        clink.stop(clinkT + 0.038);
      }
    }
  }

  /**
   * Spatialized hollow wood thud / metallic door clang when zombies pound on closed doors.
   */
  playDoorBeat(isMetal: boolean, distanceM: number, pan = 0, broken = false): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer || distanceM > 42) return;
    const atten = Math.max(0.06, 1 - distanceM / 42);
    const now = this.ctx.currentTime;
    const jitter = 0.88 + Math.random() * 0.24;

    // Low resonant door panel thump
    const osc = this.ctx.createOscillator();
    osc.type = isMetal ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime((isMetal ? 210 : 128) * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(isMetal ? 68 : 42, now + (isMetal ? 0.22 : 0.14));
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = isMetal ? 980 : 420;
    const og = this.ctx.createGain();
    og.gain.setValueAtTime((broken ? 0.44 : isMetal ? 0.28 : 0.34) * atten, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + (isMetal ? 0.26 : 0.18));
    osc.connect(lp).connect(og);
    this.routeSfx(og, this.isIndoors ? 0.72 : 0.45, osc, pan);
    osc.start(now);
    osc.stop(now + 0.28);

    // Surface smack / latch rattle / splinter burst
    const smack = this.ctx.createBufferSource();
    smack.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const sbp = this.ctx.createBiquadFilter();
    sbp.type = 'bandpass';
    sbp.frequency.setValueAtTime((broken ? 1450 : isMetal ? 1650 : 620) * jitter, now);
    sbp.Q.value = isMetal ? 3.2 : 1.4;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime((broken ? 0.48 : 0.24) * atten, now);
    sg.gain.exponentialRampToValueAtTime(0.0008, now + (broken ? 0.34 : 0.12));
    smack.connect(sbp).connect(sg);
    this.routeSfx(sg, this.isIndoors ? 0.65 : 0.42, smack, pan);
    smack.start(now);
    smack.stop(now + (broken ? 0.36 : 0.14));

    // Secondary latch/frame rattle 55ms later
    if (!broken) {
      const rt = now + 0.052;
      const rattle = this.ctx.createBufferSource();
      rattle.buffer = this.crunchBuffer ?? this.noiseBuffer;
      const rbp = this.ctx.createBiquadFilter();
      rbp.type = 'bandpass';
      rbp.frequency.value = isMetal ? 2400 * jitter : 920 * jitter;
      rbp.Q.value = 2.6;
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.09 * atten, rt);
      rg.gain.exponentialRampToValueAtTime(0.0006, rt + 0.065);
      rattle.connect(rbp).connect(rg);
      this.routeSfx(rg, 0.35, rattle, pan);
      rattle.start(rt);
      rattle.stop(rt + 0.075);
    }
  }

  playGeigerClick(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(3200, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.065, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.008);
    osc.connect(g);
    this.routeSfx(g, 0.1, osc);
    osc.start(now);
    osc.stop(now + 0.01);
  }

  /**
   * Cohesive guttural multi-formant infected vocalization helper.
   * Uses 4 tightly related timbre presets (±12% pitch/formant drift) so every zombie
   * sounds authentically varied yet belongs to the exact same infected voice family.
   */
  private emitZombieVocalFormant(
    mode: 'ambient' | 'telegraph' | 'spatial',
    volume: number,
    pan = 0,
    targetNode?: AudioNode,
  ): OscillatorNode | null {
    if (!this.ctx || !this.noiseBuffer) return null;
    const now = this.ctx.currentTime;
    // 5 guttural undead profiles: chest groan, wet wheeze, raspy snarl, hollow exhale, heavy rasp
    const profiles = [
      { baseHz: 82, drop: 0.62, f1: 245, f2: 590, dur: 0.86, breath: 0.62, toneMix: 0.36 },
      { baseHz: 96, drop: 0.68, f1: 295, f2: 680, dur: 0.74, breath: 0.78, toneMix: 0.28 },
      { baseHz: 74, drop: 0.58, f1: 215, f2: 520, dur: 0.96, breath: 0.58, toneMix: 0.42 },
      { baseHz: 108, drop: 0.65, f1: 330, f2: 740, dur: 0.62, breath: 0.84, toneMix: 0.26 },
      { baseHz: 88, drop: 0.71, f1: 265, f2: 625, dur: 0.78, breath: 0.72, toneMix: 0.32 },
    ];
    const p = profiles[Math.floor(Math.random() * profiles.length)];
    const jitter = 0.92 + Math.random() * 0.16;
    const isAggro = mode === 'telegraph';
    const dur = isAggro ? p.dur * 0.58 : p.dur * (0.9 + Math.random() * 0.26);
    const f0 = p.baseHz * jitter * (isAggro ? 1.22 : 1.0);

    // Warm sub-chest vocal fundamental + softened triangle harmonic (no buzzy sawtooth chorus)
    const cordA = this.ctx.createOscillator();
    cordA.type = 'triangle';
    cordA.frequency.setValueAtTime(f0, now);
    cordA.frequency.linearRampToValueAtTime(f0 * (isAggro ? 1.12 : 1.04), now + dur * 0.16);
    cordA.frequency.exponentialRampToValueAtTime(Math.max(36, f0 * p.drop), now + dur);

    const cordSub = this.ctx.createOscillator();
    cordSub.type = 'sine';
    cordSub.frequency.setValueAtTime(f0 * 0.5, now);
    cordSub.frequency.exponentialRampToValueAtTime(Math.max(24, f0 * 0.5 * p.drop), now + dur);

    // Low-pass the voice source heavily so it sounds wet & throaty instead of metallic
    const cordLp = this.ctx.createBiquadFilter();
    cordLp.type = 'lowpass';
    cordLp.frequency.setValueAtTime(isAggro ? 680 : 480, now);
    cordLp.frequency.exponentialRampToValueAtTime(220, now + dur);

    // Noise-based irregular vocal-fry modulation (far more organic than a periodic oscillator)
    const rattle = this.ctx.createBufferSource();
    rattle.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
    const rattleLp = this.ctx.createBiquadFilter();
    rattleLp.type = 'lowpass';
    rattleLp.frequency.value = isAggro ? 48 : 30;
    const rattleDepth = this.ctx.createGain();
    rattleDepth.gain.value = isAggro ? 1.15 : 0.85;

    const cordMix = this.ctx.createGain();
    cordMix.gain.value = p.toneMix;
    rattle.connect(rattleLp).connect(rattleDepth).connect(cordMix.gain);

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.65;

    cordA.connect(cordLp);
    cordSub.connect(subGain).connect(cordLp);
    cordLp.connect(cordMix);

    // Warm chest/throat vowel formants
    const f1 = this.ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(p.f1 * jitter * (isAggro ? 1.16 : 1.0), now);
    f1.frequency.linearRampToValueAtTime(p.f1 * 0.74, now + dur);
    f1.Q.value = 1.9;

    const f2 = this.ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(p.f2 * jitter * (isAggro ? 1.18 : 1.0), now);
    f2.frequency.linearRampToValueAtTime(p.f2 * 0.68, now + dur);
    f2.Q.value = 2.1;

    const f1g = this.ctx.createGain();
    f1g.gain.value = 0.95;
    const f2g = this.ctx.createGain();
    f2g.gain.value = isAggro ? 0.44 : 0.28;

    const out = this.ctx.createGain();
    out.gain.setValueAtTime(0.0004, now);
    out.gain.linearRampToValueAtTime(volume, now + (isAggro ? 0.055 : 0.16));
    out.gain.exponentialRampToValueAtTime(volume * 0.58, now + dur * 0.54);
    out.gain.exponentialRampToValueAtTime(0.0004, now + dur);

    cordMix.connect(f1).connect(f1g).connect(out);
    cordMix.connect(f2).connect(f2g).connect(out);

    // Primary wet phlegm & exhaled rasp breath layer (gives real organic texture!)
    const hiss = this.ctx.createBufferSource();
    hiss.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const hbp = this.ctx.createBiquadFilter();
    hbp.type = 'bandpass';
    hbp.frequency.setValueAtTime(isAggro ? 760 : 520, now);
    hbp.frequency.exponentialRampToValueAtTime(240, now + dur);
    hbp.Q.value = 1.35;
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.0004, now);
    hg.gain.linearRampToValueAtTime(volume * p.breath * (isAggro ? 1.25 : 0.95), now + (isAggro ? 0.04 : 0.12));
    hg.gain.exponentialRampToValueAtTime(0.0004, now + dur * 0.95);
    hiss.connect(hbp).connect(hg).connect(out);

    // Airy brown-noise chest exhale bed
    const air = this.ctx.createBufferSource();
    air.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
    const abp = this.ctx.createBiquadFilter();
    abp.type = 'bandpass';
    abp.frequency.setValueAtTime(isAggro ? 340 : 250, now);
    abp.Q.value = 1.0;
    const ag = this.ctx.createGain();
    ag.gain.setValueAtTime(0.0004, now);
    ag.gain.linearRampToValueAtTime(volume * 0.42, now + 0.08);
    ag.gain.exponentialRampToValueAtTime(0.0004, now + dur);
    air.connect(abp).connect(ag).connect(out);

    if (targetNode) {
      out.connect(targetNode);
    } else {
      this.routeSfx(out, isAggro ? 0.58 : 0.72, cordA, pan);
    }

    cordA.addEventListener('ended', () => {
      try {
        cordA.disconnect();
        cordSub.disconnect();
        subGain.disconnect();
        cordLp.disconnect();
        rattle.disconnect();
        rattleLp.disconnect();
        rattleDepth.disconnect();
        cordMix.disconnect();
        f1.disconnect();
        f2.disconnect();
        f1g.disconnect();
        f2g.disconnect();
        hiss.disconnect();
        hbp.disconnect();
        hg.disconnect();
        air.disconnect();
        abp.disconnect();
        ag.disconnect();
        out.disconnect();
      } catch { /* ignore */ }
    }, { once: true });

    cordA.start(now);
    cordSub.start(now);
    rattle.start(now);
    hiss.start(now);
    air.start(now);
    const stopAt = now + dur + 0.05;
    cordA.stop(stopAt);
    cordSub.stop(stopAt);
    rattle.stop(stopAt);
    hiss.stop(stopAt);
    air.stop(stopAt);
    return cordA;
  }

  /**
   * Guttural dual-formant infected lunge snarl (tightly voiced with ambient groans).
   */
  playInfectedTelegraph(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    this.emitZombieVocalFormant('telegraph', 0.18, 0);
  }

  playZombieAmbientRasp(distanceM: number, relativeBearingDeg = 0): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer || distanceM > 42) return;
    const atten = Math.max(0.1, 1 - distanceM / 42);
    const pan = Math.max(-0.95, Math.min(0.95, Math.sin((relativeBearingDeg * Math.PI) / 180)));
    this.emitZombieVocalFormant('ambient', 0.13 * atten, pan);
  }

  playZombieFeed(distanceM: number, relativeBearingDeg = 0): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer || distanceM > 28) return;
    const atten = Math.max(0.08, 1 - distanceM / 28);
    const pan = Math.max(-0.95, Math.min(0.95, Math.sin((relativeBearingDeg * Math.PI) / 180)));
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520 + Math.random() * 240, now);
    bp.frequency.linearRampToValueAtTime(240, now + 0.28);
    bp.Q.value = 1.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.095 * atten, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.3);
    n.connect(bp).connect(g);
    this.routeSfx(g, 0.52, n, pan);
    n.start(now);
    n.stop(now + 0.32);
  }

  /**
   * Distance-attenuated haunting Timber Wolf pack howl (dual-harmonic pitch contour).
   */
  playWolfHowl(distanceM: number, relativeBearingDeg = 0): void {
    if (!this.canPlaySfx() || !this.ctx || distanceM > 110) return;
    const atten = Math.max(0.16, 1 - distanceM / 110);
    const pan = Math.max(-0.95, Math.min(0.95, Math.sin((relativeBearingDeg * Math.PI) / 180)));
    const base = 235 + Math.random() * 58;
    this.emitRealisticWolfHowl(this.ctx.currentTime, 0.115 * atten, pan, base, 0.94);
    if (Math.random() < 0.45) {
      this.emitRealisticWolfHowl(
        this.ctx.currentTime + 0.95 + Math.random() * 0.45,
        0.068 * atten,
        Math.max(-0.95, Math.min(0.95, pan + (pan > 0 ? -0.32 : 0.32))),
        base * (1.16 + Math.random() * 0.14),
        0.96,
      );
    }
  }

  /**
   * Tactile 7 Days to Die–style rummaging foley while searching cars, trunks, and crates.
   */
  playSearchRummage(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(980 + Math.random() * 720, now);
    bp.frequency.linearRampToValueAtTime(520 + Math.random() * 340, now + 0.16);
    bp.Q.value = 2.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    n.connect(bp).connect(g);
    this.routeSfx(g, 0.22, n);
    n.start(now);
    n.stop(now + 0.21);
  }

  /**
   * Subtle to heavy out-of-breath panting/exhale noise scaled by stamina depletion or cold weather.
   */
  playBreathExhale(intensity01: number): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const lvl = Math.max(0.05, Math.min(1, intensity01));
    const now = this.ctx.currentTime;
    const dur = 0.28 + lvl * 0.26;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520 + lvl * 340, now);
    bp.frequency.exponentialRampToValueAtTime(280 + lvl * 120, now + dur);
    bp.Q.value = 1.65;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0008, now);
    g.gain.linearRampToValueAtTime(0.022 + lvl * 0.068, now + dur * 0.24);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    n.connect(bp).connect(g);
    this.routeSfx(g, 0.05, n);
    n.start(now);
    n.stop(now + dur + 0.03);
  }

  /**
   * Echoing water droplet splash inside limestone caves.
   */
  playCaveDrip(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const base = 1050 + Math.random() * 680;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 2.15, now + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.065, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0006, now + 0.09);
    osc.connect(g);
    this.routeSfx(g, 0.95, osc);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /**
   * Crisp bicycle freehub ratchet & spoke tick scaled to wheel rotation speed.
   */
  playBikeTick(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1920 + Math.random() * 280, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.013);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.038, now);
    g.gain.exponentialRampToValueAtTime(0.0006, now + 0.017);
    osc.connect(g);
    this.routeSfx(g, 0.16, osc);
    osc.start(now);
    osc.stop(now + 0.019);
  }

  /**
   * Stereo-panned gritty radio-squelch raider voice chatter so players can locate raiders by ear.
   */
  playRaiderChatter(relativeBearingDeg: number, distM: number): void {
    if (!this.canPlaySfx() || !this.ctx || distM > 34) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0.08, 1 - distM / 34);
    const pan = Math.max(-1, Math.min(1, Math.sin((relativeBearingDeg * Math.PI) / 180)));

    const out: AudioNode =
      typeof this.ctx.createStereoPanner === 'function'
        ? (() => {
            const p = this.ctx!.createStereoPanner();
            p.pan.value = pan;
            return p;
          })()
        : this.ctx.createGain();

    // Subtle walkie-talkie static squelch click before syllables
    if (this.noiseBuffer) {
      const sq = this.ctx.createBufferSource();
      sq.buffer = this.noiseBuffer;
      const sbp = this.ctx.createBiquadFilter();
      sbp.type = 'bandpass';
      sbp.frequency.value = 2400;
      sbp.Q.value = 3.2;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.025 * atten, now);
      sg.gain.exponentialRampToValueAtTime(0.0006, now + 0.032);
      sq.connect(sbp).connect(sg).connect(out);
      sq.start(now);
      sq.stop(now + 0.038);
    }

    const syllables = 2 + Math.floor(Math.random() * 2);
    const pitchBase = 114 + Math.random() * 44;
    let lastOsc: OscillatorNode | undefined;
    for (let i = 0; i < syllables; i++) {
      const t = now + 0.03 + i * 0.125 + Math.random() * 0.02;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(pitchBase * (0.9 + Math.random() * 0.25), t);
      osc.frequency.linearRampToValueAtTime(pitchBase * (0.76 + Math.random() * 0.3), t + 0.09);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 560 + Math.random() * 580;
      bp.Q.value = 2.8;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.082 * atten, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.1);

      osc.connect(bp).connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 0.11);
      lastOsc = osc;
    }

    this.routeSfx(out, 0.46, lastOsc);
  }

  /**
   * Single zero-allocation AudioListener transform update per frame.
   */
  updateListener(x: number, y: number, z: number, yaw: number, pitch = 0): void {
    if (!this.ctx) return;
    const fx = -Math.sin(yaw) * Math.cos(pitch);
    const fy = Math.sin(pitch);
    const fz = -Math.cos(yaw) * Math.cos(pitch);
    const eps = 1e-4;
    if (
      Math.abs(x - this.lastListenerX) <= eps &&
      Math.abs(y - this.lastListenerY) <= eps &&
      Math.abs(z - this.lastListenerZ) <= eps &&
      Math.abs(fx - this.lastListenerFx) <= eps &&
      Math.abs(fy - this.lastListenerFy) <= eps &&
      Math.abs(fz - this.lastListenerFz) <= eps
    ) {
      return;
    }
    this.lastListenerX = x;
    this.lastListenerY = y;
    this.lastListenerZ = z;
    this.lastListenerFx = fx;
    this.lastListenerFy = fy;
    this.lastListenerFz = fz;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX && l.forwardX) {
      l.positionX.setValueAtTime(x, t);
      l.positionY.setValueAtTime(y, t);
      l.positionZ.setValueAtTime(z, t);
      l.forwardX.setValueAtTime(fx, t);
      l.forwardY.setValueAtTime(fy, t);
      l.forwardZ.setValueAtTime(fz, t);
      if (!this.listenerUpSet) {
        l.upX.setValueAtTime(0, t);
        l.upY.setValueAtTime(1, t);
        l.upZ.setValueAtTime(0, t);
        this.listenerUpSet = true;
      }
    } else if (typeof l.setPosition === 'function') {
      l.setPosition(x, y, z);
      l.setOrientation?.(fx, fy, fz, 0, 1, 0);
    }
  }

  /**
   * Creates a 2-tier spatial PannerNode + distance air-absorption lowpass filter chain.
   * Caller connects source -> returned inputNode; cleaned up automatically on `source.onended`.
   */
  playSpatialTone3d(
    sx: number,
    sy: number,
    sz: number,
    listenerX: number,
    listenerY: number,
    listenerZ: number,
    category: 'sfx' | 'zombie' | 'gunshot',
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    gainPeak: number,
    occlusionLossDb = this.lastOcclusionLossDb,
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.dryBus) return;
    const dx = sx - listenerX;
    const dy = sy - listenerY;
    const dz = sz - listenerZ;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (shouldCullVoiceDistSq(distSq)) return;
    if (this.activeSfxVoices >= this.maxActiveSfxVoices) return;
    if (category === 'zombie') {
      const nowMs = performance.now();
      if (this.activeZombieGroans >= MAX_ZOMBIE_GROANS || nowMs - this.lastZombieGroanMs < 380) return;
      this.lastZombieGroanMs = nowMs;
      this.activeZombieGroans++;
    } else if (category === 'gunshot') {
      if (this.activeGunshots >= MAX_GUNSHOT_VOICES) return;
      this.activeGunshots++;
    }

    const distM = Math.sqrt(distSq);
    const now = this.ctx.currentTime;
    const panner = this.ctx.createPanner();
    panner.panningModel = chooseSpatialPanningModel(distM, category === 'gunshot');
    panner.distanceModel = 'inverse';
    panner.refDistance = category === 'gunshot' ? 6 : 2.5;
    panner.maxDistance = MAX_AUDIO_DIST_M;
    panner.rolloffFactor = 1.2;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(sx, now);
      panner.positionY.setValueAtTime(sy, now);
      panner.positionZ.setValueAtTime(sz, now);
    } else {
      panner.setPosition?.(sx, sy, sz);
    }

    if (category === 'zombie') {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(computeAirAbsorptionHz(distM, occlusionLossDb), now);
      lp.connect(panner).connect(this.dryBus);
      const lead = this.emitZombieVocalFormant('spatial', Math.max(0.08, gainPeak * 1.1), 0, lp);
      if (!lead) {
        try { lp.disconnect(); panner.disconnect(); } catch { /* ignore */ }
        this.activeZombieGroans = Math.max(0, this.activeZombieGroans - 1);
        return;
      }
      this.activeSfxVoices++;
      lead.addEventListener('ended', () => {
        try { lp.disconnect(); panner.disconnect(); } catch { /* ignore */ }
        this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
        this.activeZombieGroans = Math.max(0, this.activeZombieGroans - 1);
      }, { once: true });
      return;
    }

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(computeAirAbsorptionHz(distM, occlusionLossDb), now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

    this.activeSfxVoices++;
    osc.connect(lp).connect(g).connect(panner).connect(category === 'gunshot' && this.weaponsBus ? this.weaponsBus : this.dryBus);
    osc.onended = () => {
      try { osc.disconnect(); lp.disconnect(); g.disconnect(); panner.disconnect(); } catch { /* ignore */ }
      this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
      if (category === 'gunshot') this.activeGunshots = Math.max(0, this.activeGunshots - 1);
    };
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  /**
   * Caliber-distinct gunshot profile wrapper with optional CC0 buffer override & gunshot voice cap.
   */
  playCaliberGunshot(
    caliber: '22lr' | '9mm' | '357' | 'shotgun' | '3030' | '308' | '762' | '556' | 'suppressed',
    suppressed: boolean,
    action: 'bolt' | 'semi' | 'pump' | 'lever' | 'revolver' | 'bow' = 'semi',
    volume = 1.0,
    pan = 0,
  ): void {
    if (this.activeGunshots >= MAX_GUNSHOT_VOICES && action !== 'bow') return;
    const scaleByCaliber: Record<string, number> = {
      '22lr': 0.56,
      '9mm': 0.78,
      '357': 1.05,
      shotgun: 1.25,
      '3030': 1.08,
      '308': 1.18,
      '762': 1.12,
      '556': 0.96,
      suppressed: 0.45,
    };
    const effectiveVol = volume * (scaleByCaliber[caliber] ?? 1.0);
    const isShotgun = caliber === 'shotgun';
    const crack = !suppressed && caliber !== '22lr';
    this.playGunshot(suppressed || caliber === 'suppressed', crack, isShotgun, action, effectiveVol, pan);
  }

  /**
   * Smoothly crossfades biome & weather ambience filter characteristics + cached occlusion.
   */
  setBiomeAmbience(biomeId: string, rainIntensity01 = 0, occlusionLossDb = 0): void {
    this.currentBiomeId = biomeId;
    this.lastOcclusionLossDb = Math.max(0, Math.min(24, occlusionLossDb));
    if (!this.ctx || !this.windFilter || !this.ambienceBus) return;
    const t = this.ctx.currentTime;
    const baseFreq =
      biomeId === 'alpine_ridge' || biomeId === 'alpine_talus_ridge'
        ? 440
        : biomeId === 'ashfall_exclusion_zone' || biomeId === 'scorched_timber_burn'
          ? 210
          : biomeId === 'peat_bog_mire'
            ? 280
            : biomeId === 'conifer_forest'
              ? 360
              : 320;
    const occScale = this.isInCave ? 0.42 : this.isIndoors ? 0.62 : 1.0;
    const targetFreq = baseFreq * occScale + rainIntensity01 * 220;
    const targetGain = this.muted ? 0 : 0.92 * (this.isInCave ? 0.45 : 1);
    if (Math.abs(targetFreq - this.lastWindTargetFreq) > 1e-4) {
      this.lastWindTargetFreq = targetFreq;
      this.windFilter.frequency.setTargetAtTime(targetFreq, t, 0.45);
    }
    if (Math.abs(targetGain - this.lastAmbienceTargetGain) > 1e-4) {
      this.lastAmbienceTargetGain = targetGain;
      this.ambienceBus.gain.setTargetAtTime(targetGain, t, 0.35);
    }
    void this.currentBiomeId;
  }

  /** Tactile wildlife skinning/harvest foley. */
  playSkinningFoley(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.crunchBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.crunchBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(940, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.14);
    bp.Q.value = 1.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    n.connect(bp).connect(g);
    this.routeSfx(g, 0.18, n);
    n.start(now);
    n.stop(now + 0.16);
  }

  /** Sharp metallic tripwire / alarm snap cue. */
  playTripwireAlarm(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.09;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1680 - i * 240, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(g);
      this.routeSfx(g, 0.45, osc);
      osc.start(t);
      osc.stop(t + 0.085);
    }
  }

  /** Subtle 2D UI focus tick for controller/menu navigation. */
  playUiFocusTick(): void {
    if (this.muted || !this.ctx || !this.uiBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.028);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.045, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g).connect(this.uiBus);
    osc.onended = () => {
      try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ }
    };
    osc.start(now);
    osc.stop(now + 0.035);
  }

  /** Crisp 2D UI confirm click. */
  playUiConfirm(): void {
    if (this.muted || !this.ctx || !this.uiBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.045);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g).connect(this.uiBus);
    osc.onended = () => {
      try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ }
    };
    osc.start(now);
    osc.stop(now + 0.065);
  }

  /** Subtle, crisp Rust-style steel/polymer latch click for builder menu tabs, categories, and page switches. */
  playRustMenuClick(variant: 'category' | 'tab' | 'page' = 'tab'): void {
    if (this.muted || !this.ctx || !this.uiBus) return;
    const now = this.ctx.currentTime;
    const jitter = 0.96 + Math.random() * 0.08;

    // 1. Tight damped metallic detent click (filtered noise transient)
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const centerHz = variant === 'page' ? 1850 : variant === 'category' ? 1420 : 2250;
      bp.frequency.setValueAtTime(centerHz * jitter, now);
      bp.frequency.exponentialRampToValueAtTime(centerHz * 0.52 * jitter, now + 0.022);
      bp.Q.value = variant === 'page' ? 3.2 : 2.6;
      const ng = this.ctx.createGain();
      const peak = variant === 'page' ? 0.055 : variant === 'category' ? 0.048 : 0.036;
      ng.gain.setValueAtTime(peak, now);
      ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.024);
      src.connect(bp).connect(ng).connect(this.uiBus);
      src.onended = () => {
        try { src.disconnect(); bp.disconnect(); ng.disconnect(); } catch { /* ignore */ }
      };
      src.start(now);
      src.stop(now + 0.028);
    }

    // 2. Subtle hollow mechanical tick body
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const fStart = variant === 'page' ? 420 : variant === 'category' ? 310 : 540;
    const fEnd = variant === 'page' ? 210 : variant === 'category' ? 165 : 290;
    osc.frequency.setValueAtTime(fStart * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(fEnd * jitter, now + 0.026);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(variant === 'tab' ? 0.028 : 0.042, now);
    og.gain.exponentialRampToValueAtTime(0.0008, now + 0.03);
    osc.connect(og).connect(this.uiBus);
    osc.onended = () => {
      try { osc.disconnect(); og.disconnect(); } catch { /* ignore */ }
    };
    osc.start(now);
    osc.stop(now + 0.034);
  }

  /** Procedural lightning snap + rolling canyon thunderclap scaled by proximity/intensity. */
  playThunderclap(intensity = 0.85): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const lvl = Math.max(0.2, Math.min(1.3, intensity));
    const jit = 0.85 + Math.random() * 0.3;

    // Soft-capped electrical crack if close
    if (this.noiseBuffer && lvl > 0.55) {
      const crack = this.ctx.createBufferSource();
      crack.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(1480 * jit, now);
      hp.frequency.exponentialRampToValueAtTime(290, now + 0.28);
      hp.Q.value = 0.8;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2200;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.001, now);
      cg.gain.linearRampToValueAtTime(0.16 * lvl, now + 0.018);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      crack.connect(hp).connect(lp).connect(cg);
      this.routeSfx(cg, 0.25, crack);
      crack.start(now);
      crack.stop(now + 0.44);
    }

    // Long rolling low-frequency thunder boom
    const buf = this.brownNoiseBuffer ?? this.noiseBuffer;
    if (buf) {
      const delay = 0.06 + (1 - Math.min(1, lvl)) * 0.45;
      const startT = now + delay;
      const dur = 2.6 + Math.random() * 1.6;
      const rumble = this.ctx.createBufferSource();
      rumble.buffer = buf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(210 * jit, startT);
      lp.frequency.exponentialRampToValueAtTime(52, startT + dur);
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.001, startT);
      rg.gain.linearRampToValueAtTime(0.32 * lvl, startT + 0.14);
      rg.gain.exponentialRampToValueAtTime(0.12 * lvl, startT + dur * 0.38);
      rg.gain.linearRampToValueAtTime(0.18 * lvl, startT + dur * 0.52);
      rg.gain.exponentialRampToValueAtTime(0.001, startT + dur);
      rumble.connect(lp).connect(rg);
      this.routeSfx(rg, 0.4, rumble);
      rumble.start(startT);
      rumble.stop(startT + dur + 0.05);
    }
  }

  /** Distinct chop/snap confirmation cue played whenever a block, tree log, or cactus finishes breaking. */
  playBlockBreakConfirm(material: 'wood' | 'stone' | 'metal' | 'dirt' | 'glass' | 'foliage' | 'cactus' = 'stone'): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const jit = 0.92 + Math.random() * 0.16;

    if (material === 'cactus') {
      // Wet fibrous hollow cactus chop + juicy pulp snap + spine rustle
      const thump = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(245 * jit, now);
      thump.frequency.exponentialRampToValueAtTime(78 * jit, now + 0.12);
      tg.gain.setValueAtTime(0.21, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      thump.connect(tg);
      this.routeSfx(tg, 0.58, thump);
      thump.start(now);
      thump.stop(now + 0.14);

      if (this.noiseBuffer) {
        const wet = this.ctx.createBufferSource();
        wet.buffer = this.crunchBuffer ?? this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1150 * jit, now);
        bp.frequency.exponentialRampToValueAtTime(380 * jit, now + 0.11);
        bp.Q.value = 1.7;
        const wg = this.ctx.createGain();
        wg.gain.setValueAtTime(0.18, now);
        wg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        wet.connect(bp).connect(wg);
        this.routeSfx(wg, 0.5, wet);
        wet.start(now);
        wet.stop(now + 0.13);
      }
      return;
    }

    if (material === 'wood') {
      // Woody axe-chop crack + hollow timber snap so felling trees feels unmistakable
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220 * jit, now);
      osc.frequency.exponentialRampToValueAtTime(64 * jit, now + 0.12);
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.135);
      osc.connect(g);
      this.routeSfx(g, 0.62, osc);
      osc.start(now);
      osc.stop(now + 0.14);

      if (this.noiseBuffer) {
        const crack = this.ctx.createBufferSource();
        crack.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(760 * jit, now);
        bp.frequency.exponentialRampToValueAtTime(240 * jit, now + 0.09);
        bp.Q.value = 2.0;
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(0.22, now);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.105);
        crack.connect(bp).connect(cg);
        this.routeSfx(cg, 0.52, crack);
        crack.start(now);
        crack.stop(now + 0.12);
      }
      return;
    }

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const startHz =
      material === 'metal' ? 420 : material === 'glass' ? 1120 : material === 'foliage' ? 320 : material === 'dirt' ? 145 : 230;
    osc.type = material === 'metal' || material === 'glass' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(startHz * 1.15 * jit, now);
    osc.frequency.exponentialRampToValueAtTime(startHz * 0.42, now + 0.09);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    this.routeSfx(g, 0.55, osc);
    osc.start(now);
    osc.stop(now + 0.12);
    // Warm transient snap (triangle + filtered grit instead of buzzy square)
    const pop = this.ctx.createOscillator();
    const pg = this.ctx.createGain();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime(startHz * 1.9 * jit, now);
    pop.frequency.exponentialRampToValueAtTime(startHz * 0.72, now + 0.04);
    pg.gain.setValueAtTime(0.075, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    pop.connect(pg);
    this.routeSfx(pg, 0.32, pop);
    pop.start(now);
    pop.stop(now + 0.05);
  }

  /** Deep snarling growl telegraph when a wolf lunges to attack. */
  playWolfGrowlLunge(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const jit = 0.88 + Math.random() * 0.24;
    const dur = 0.58;

    // Chest rumble noise layer modulated by ragged laryngeal flutter
    const rumble = this.ctx.createBufferSource();
    rumble.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(175 * jit, now);
    bp.frequency.linearRampToValueAtTime(360 * jit, now + 0.19);
    bp.frequency.exponentialRampToValueAtTime(125, now + dur);
    bp.Q.value = 1.8;

    const amNoise = this.ctx.createBufferSource();
    amNoise.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const amLp = this.ctx.createBiquadFilter();
    amLp.type = 'lowpass';
    amLp.frequency.value = 34 + Math.random() * 14;
    const amGain = this.ctx.createGain();
    amGain.gain.value = 0.78;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.36, now + 0.055);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    amNoise.connect(amLp).connect(amGain).connect(g.gain);

    // Subtle raspy throat harmonic + upper nasal snarl hiss
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(84 * jit, now);
    osc.frequency.linearRampToValueAtTime(126 * jit, now + 0.20);
    osc.frequency.exponentialRampToValueAtTime(62, now + dur);
    const oscLp = this.ctx.createBiquadFilter();
    oscLp.type = 'lowpass';
    oscLp.frequency.setValueAtTime(420, now);
    oscLp.frequency.linearRampToValueAtTime(680, now + 0.2);
    oscLp.frequency.exponentialRampToValueAtTime(280, now + dur);
    const og = this.ctx.createGain();
    og.gain.value = 0.22;

    const snarl = this.ctx.createBufferSource();
    snarl.buffer = this.noiseBuffer;
    const snarlBp = this.ctx.createBiquadFilter();
    snarlBp.type = 'bandpass';
    snarlBp.frequency.setValueAtTime(1350 * jit, now);
    snarlBp.frequency.exponentialRampToValueAtTime(720, now + dur * 0.85);
    snarlBp.Q.value = 2.4;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.09, now + 0.09);
    sg.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);

    rumble.connect(bp).connect(g);
    osc.connect(oscLp).connect(og).connect(bp);
    snarl.connect(snarlBp).connect(sg);
    this.routeSfx(g, 0.76, rumble);
    this.routeSfx(sg, 0.45, snarl);
    rumble.start(now);
    amNoise.start(now);
    osc.start(now);
    snarl.start(now);
    rumble.stop(now + dur + 0.04);
    amNoise.stop(now + dur + 0.04);
    osc.stop(now + dur + 0.04);
    snarl.stop(now + dur + 0.04);
  }

  /**
   * Authentic formant- & noise-synthesized wildlife vocalizations attenuated by distance.
   */
  playAnimalVocal(
    species: string,
    kind: 'alert' | 'flee' | 'roar' | 'ambient' = 'ambient',
    distanceM = 12,
    relativeBearingDeg = 0,
  ): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    if (distanceM > 95) return;
    const atten = Math.max(0.08, Math.pow(1 - distanceM / 95, 1.35));
    const pan = Math.max(-0.92, Math.min(0.92, Math.sin((relativeBearingDeg * Math.PI) / 180)));
    const now = this.ctx.currentTime;
    const jit = 0.9 + Math.random() * 0.2;

    if (species === 'timber_wolf') {
      if (kind === 'roar' || kind === 'alert') this.playWolfGrowlLunge();
      else this.playWolfHowl(distanceM, relativeBearingDeg);
      return;
    }

    if (species === 'black_bear') {
      // Deep chesty bear roar / guttural huff-grunt
      const dur = kind === 'roar' ? 0.92 : 0.42;
      const n = this.ctx.createBufferSource();
      n.buffer = this.brownNoiseBuffer ?? this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((kind === 'roar' ? 210 : 140) * jit, now);
      bp.frequency.linearRampToValueAtTime((kind === 'roar' ? 390 : 185) * jit, now + dur * 0.28);
      bp.frequency.exponentialRampToValueAtTime(95, now + dur);
      bp.Q.value = 1.9;
      const f2 = this.ctx.createBiquadFilter();
      f2.type = 'lowpass';
      f2.frequency.value = Math.max(380, 1100 * (0.4 + 0.6 * atten));
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime((kind === 'roar' ? 98 : 68) * jit, now);
      osc.frequency.linearRampToValueAtTime((kind === 'roar' ? 142 : 76) * jit, now + dur * 0.24);
      osc.frequency.exponentialRampToValueAtTime(52, now + dur);
      const og = this.ctx.createGain();
      og.gain.value = kind === 'roar' ? 0.26 : 0.16;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 26 + Math.random() * 9;
      const lfoG = this.ctx.createGain();
      lfoG.gain.value = 0.35;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime((kind === 'roar' ? 0.38 : 0.24) * atten, now + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      lfo.connect(lfoG).connect(g.gain);
      n.connect(bp).connect(f2).connect(g);
      osc.connect(og).connect(bp);
      this.routeSfx(g, 0.72 * atten, n);
      n.start(now); osc.start(now); lfo.start(now);
      n.stop(now + dur + 0.04); osc.stop(now + dur + 0.04); lfo.stop(now + dur + 0.04);
      void pan;
      return;
    }

    if (species === 'coyote') {
      // Authentic high staccato yip-yip-howl series
      const yips = kind === 'flee' ? 2 : 3;
      for (let i = 0; i < yips; i++) {
        const t = now + i * (0.19 + Math.random() * 0.08);
        const isLast = i === yips - 1 && kind === 'ambient';
        const dur = isLast ? 0.62 : 0.14;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        const f0 = (isLast ? 480 : 620) * jit * (1 + i * 0.06);
        osc.frequency.setValueAtTime(f0 * 0.85, t);
        osc.frequency.exponentialRampToValueAtTime(f0 * (isLast ? 1.55 : 1.38), t + dur * 0.38);
        osc.frequency.exponentialRampToValueAtTime(f0 * (isLast ? 0.78 : 0.92), t + dur);
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1150, t);
        bp.Q.value = 2.6;
        const br = this.ctx.createBufferSource();
        br.buffer = this.noiseBuffer;
        const bg = this.ctx.createGain();
        bg.gain.value = 0.25;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.14 * atten, t + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(bp).connect(g);
        br.connect(bg).connect(bp);
        this.routeSfx(g, 0.35 * atten, osc);
        osc.start(t); br.start(t);
        osc.stop(t + dur + 0.03); br.stop(t + dur + 0.03);
      }
      return;
    }

    if (species === 'elk') {
      // Iconic Rocky Mountain elk bugle: soaring whistle-harmonic dropping to chest grunt
      const dur = 1.65;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420 * jit, now);
      osc.frequency.exponentialRampToValueAtTime(1780 * jit, now + 0.42);
      osc.frequency.linearRampToValueAtTime(1620 * jit, now + 1.05);
      osc.frequency.exponentialRampToValueAtTime(290 * jit, now + dur);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1250, now);
      bp.frequency.linearRampToValueAtTime(2150, now + 0.45);
      bp.frequency.exponentialRampToValueAtTime(520, now + dur);
      bp.Q.value = 3.2;
      const air = this.ctx.createBufferSource();
      air.buffer = this.noiseBuffer;
      const ag = this.ctx.createGain();
      ag.gain.value = 0.18;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.13 * atten, now + 0.14);
      g.gain.linearRampToValueAtTime(0.11 * atten, now + 1.0);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(bp).connect(g);
      air.connect(ag).connect(bp);
      this.routeSfx(g, 0.48 * atten, osc);
      osc.start(now); air.start(now);
      osc.stop(now + dur + 0.05); air.stop(now + dur + 0.05);
      return;
    }

    if (species === 'cow' || species === 'bison') {
      // Deep resonant cow/bison bellow
      const dur = 0.95;
      const fBase = (species === 'bison' ? 88 : 122) * jit;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(fBase * 0.92, now);
      osc.frequency.linearRampToValueAtTime(fBase * 1.18, now + 0.25);
      osc.frequency.exponentialRampToValueAtTime(fBase * 0.82, now + dur);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(260, now);
      bp.frequency.linearRampToValueAtTime(420, now + 0.35);
      bp.frequency.linearRampToValueAtTime(240, now + dur);
      bp.Q.value = 2.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16 * atten, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(bp).connect(g);
      this.routeSfx(g, 0.42 * atten, osc);
      osc.start(now); osc.stop(now + dur + 0.04);
      return;
    }

    if (species === 'rattlesnake') {
      // Authentic dry rapid-fire tail buzz-rattle + sharp breathy hiss
      const dur = kind === 'alert' ? 0.65 : 0.45;
      const n = this.ctx.createBufferSource();
      n.buffer = this.crunchBuffer ?? this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(4800 * jit, now);
      hp.Q.value = 2.2;
      const am = this.ctx.createOscillator();
      am.type = 'square';
      am.frequency.value = 46 + Math.random() * 12;
      const amG = this.ctx.createGain();
      amG.gain.value = 0.45;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.14 * atten, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      am.connect(amG).connect(g.gain);
      n.connect(hp).connect(g);
      this.routeSfx(g, 0.28 * atten, n);
      n.start(now); am.start(now);
      n.stop(now + dur + 0.03); am.stop(now + dur + 0.03);
      return;
    }

    if (species === 'deer' || species === 'mule_deer' || species === 'pronghorn' || species === 'bighorn_sheep') {
      // Crisp deer alarm snort / nasal wheeze
      const dur = 0.26;
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450 * jit, now);
      bp.frequency.exponentialRampToValueAtTime(520, now + dur);
      bp.Q.value = 1.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.19 * atten, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      n.connect(bp).connect(g);
      this.routeSfx(g, 0.26 * atten, n);
      n.start(now); n.stop(now + dur + 0.02);
      return;
    }

    if (species === 'boar' || species === 'pig') {
      const dur = 0.24;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(135 * jit, now);
      osc.frequency.exponentialRampToValueAtTime(78, now + dur);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 340;
      bp.Q.value = 2.0;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18 * atten, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(bp).connect(g);
      this.routeSfx(g, 0.3 * atten, osc);
      osc.start(now); osc.stop(now + dur + 0.03);
      return;
    }

    if (species === 'eagle' || species === 'hawk' || species === 'bird') {
      const dur = 0.72;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(2850 * jit, now);
      osc.frequency.exponentialRampToValueAtTime(1420 * jit, now + dur);
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400 * jit, now);
      bp.frequency.exponentialRampToValueAtTime(1350, now + dur);
      bp.Q.value = 4.2;
      const ng = this.ctx.createGain();
      ng.gain.value = 0.32;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.095 * atten, now + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(bp).connect(g);
      n.connect(ng).connect(bp);
      this.routeSfx(g, 0.25 * atten, osc);
      osc.start(now); n.start(now);
      osc.stop(now + dur + 0.03); n.stop(now + dur + 0.03);
      return;
    }

    // Small prey (rabbit, snowshoe_hare, squirrel): soft quiet panic squeak
    const dur = 0.14;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1950 * jit, now);
    osc.frequency.exponentialRampToValueAtTime(1280 * jit, now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.06 * atten, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    this.routeSfx(g, 0.14 * atten, osc);
    osc.start(now); osc.stop(now + dur + 0.02);
  }

  /** Visceral wolf bite jaw snap + crunch + heavy impact thud. */
  playWolfBite(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const jit = 0.9 + Math.random() * 0.2;
    const buf = this.crunchBuffer ?? this.noiseBuffer;
    if (buf) {
      // Crisp teeth clack / jaw snap
      const snap = this.ctx.createBufferSource();
      snap.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650 * jit, now);
      bp.frequency.exponentialRampToValueAtTime(480, now + 0.09);
      bp.Q.setValueAtTime(1.5, now);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.36, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      snap.connect(bp).connect(ng);
      this.routeSfx(ng, 0.85, snap);
      snap.start(now);
      snap.stop(now + 0.13);

      // Wet flesh rip follow-through
      const rip = this.ctx.createBufferSource();
      rip.buffer = buf;
      const rbp = this.ctx.createBiquadFilter();
      rbp.type = 'bandpass';
      rbp.frequency.setValueAtTime(760 * jit, now + 0.03);
      rbp.frequency.exponentialRampToValueAtTime(220, now + 0.19);
      rbp.Q.value = 1.2;
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.001, now);
      rg.gain.linearRampToValueAtTime(0.24, now + 0.045);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      rip.connect(rbp).connect(rg);
      this.routeSfx(rg, 0.65, rip);
      rip.start(now);
      rip.stop(now + 0.22);
    }
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(145 * jit, now);
    thud.frequency.exponentialRampToValueAtTime(36, now + 0.18);
    tg.gain.setValueAtTime(0.36, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    thud.connect(tg);
    this.routeSfx(tg, 0.85, thud);
    thud.start(now);
    thud.stop(now + 0.21);
  }

  /** Heavy wet flesh slam, slap transient & subtle bone crunch when a zombie lands a melee hit. */
  playZombieStrikeImpact(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const jit = 0.88 + Math.random() * 0.24;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(132 * jit, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.22);
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    this.routeSfx(g, 0.85, osc);
    osc.start(now);
    osc.stop(now + 0.25);
    if (this.noiseBuffer) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.crunchBuffer ?? this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920 * jit, now);
      bp.frequency.exponentialRampToValueAtTime(185, now + 0.15);
      bp.Q.value = 1.25;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.34, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      n.connect(bp).connect(ng);
      this.routeSfx(ng, 0.72, n);
      n.start(now);
      n.stop(now + 0.17);
    }
  }

  /** Wet bursting pop and squelch when a zombie or raider limb pops off. */
  playZombieGorePop(): void {
    if (!this.canPlaySfx() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const jit = 0.9 + Math.random() * 0.2;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(185 * jit, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    this.routeSfx(g, 0.78, osc);
    osc.start(now);
    osc.stop(now + 0.19);
    if (this.noiseBuffer) {
      const wet = this.ctx.createBufferSource();
      wet.buffer = this.crunchBuffer ?? this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1180 * jit, now);
      bp.frequency.exponentialRampToValueAtTime(280, now + 0.14);
      bp.Q.value = 1.4;
      const wg = this.ctx.createGain();
      wg.gain.setValueAtTime(0.28, now);
      wg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      wet.connect(bp).connect(wg);
      this.routeSfx(wg, 0.65, wet);
      wet.start(now);
      wet.stop(now + 0.17);
    }
  }

  /** Crisp tactical two-tone PDA ping when an airdrop/ambush event triggers. */
  playPdaPing(): void {
    if (this.muted || !this.ctx || !this.uiBus) return;
    const now = this.ctx.currentTime;
    const freqs = [1180, 1580, 1580];
    const times = [0, 0.11, 0.21];
    for (let i = 0; i < freqs.length; i++) {
      const t = now + times[i];
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(i === 2 ? 0.08 : 0.11, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g).connect(this.uiBus);
      osc.onended = () => {
        try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ }
      };
      osc.start(t);
      osc.stop(t + 0.1);
    }
  }

  /** Elastic latex band snap + leather pouch flap + stone zing for the Frontier Slingshot. */
  playSlingshotTwang(drawFactor = 1.0): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const df = Math.max(0.4, Math.min(1.0, drawFactor));
    const jit = 0.93 + Math.random() * 0.14;

    // 1. Snappy rubber band recoil chirp
    const band = this.ctx.createOscillator();
    band.type = 'triangle';
    band.frequency.setValueAtTime((360 + df * 120) * jit, now);
    band.frequency.exponentialRampToValueAtTime(115 * jit, now + 0.085);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.001, now);
    bg.gain.linearRampToValueAtTime(0.22 + df * 0.06, now + 0.004);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.105);
    band.connect(bg);
    this.routeSfx(bg, 0.35, band);
    band.start(now);
    band.stop(now + 0.115);

    // 2. Crisp leather pouch snap
    const snap = this.ctx.createBufferSource();
    snap.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2100 * jit, now);
    bp.Q.value = 2.8;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.18 * df, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    snap.connect(bp).connect(sg);
    this.routeSfx(sg, 0.25, snap);
    snap.start(now);
    snap.stop(now + 0.045);

    // 3. Tiny pebble zing whip
    const zing = this.ctx.createOscillator();
    zing.type = 'sine';
    zing.frequency.setValueAtTime(1650 * jit, now + 0.01);
    zing.frequency.exponentialRampToValueAtTime(680 * jit, now + 0.09);
    const zg = this.ctx.createGain();
    zg.gain.setValueAtTime(0.055 * df, now + 0.01);
    zg.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    zing.connect(zg);
    this.routeSfx(zg, 0.2, zing);
    zing.start(now + 0.01);
    zing.stop(now + 0.1);
  }

  /** Subtle double-thud warning when inventory has no free space to loot/pick up. */
  playInventoryFull(): void {
    if (this.muted || !this.ctx || !this.uiBus) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.085;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190 - i * 32, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      osc.connect(g).connect(this.uiBus);
      osc.onended = () => {
        try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ }
      };
      osc.start(t);
      osc.stop(t + 0.075);
    }
  }

  /**
   * Distinct tactile container-opening foley matched to material (wood drawer, zipper bag,
   * steel latch, glass vitrine, vault wheel, barrel lid, or military pallet pry).
   */
  playContainerOpen(kind: string): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchJit = 0.94 + Math.random() * 0.12;

    if (kind === 'dresser' || kind === 'grocery_shelf' || kind === 'crate' || kind === 'table') {
      // Dry wooden drawer slide + soft stop knock
      const src = this.ctx.createBufferSource();
      src.buffer = this.crunchBuffer ?? this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340 * pitchJit, now);
      bp.frequency.linearRampToValueAtTime(210 * pitchJit, now + 0.14);
      bp.Q.value = 1.9;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      src.connect(bp).connect(g);
      this.routeSfx(g, 0.32, src);
      src.start(now);
      src.stop(now + 0.18);
    } else if (kind === 'luggage' || kind === 'distress_cache') {
      // Crisp canvas zipper pull sweep
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600 * pitchJit, now);
      bp.frequency.exponentialRampToValueAtTime(3200 * pitchJit, now + 0.16);
      bp.Q.value = 4.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.075, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      src.connect(bp).connect(g);
      this.routeSfx(g, 0.25, src);
      src.start(now);
      src.stop(now + 0.19);
    } else if (kind === 'gun_case') {
      // Sliding glass vitrine + brass latch click
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1480 * pitchJit, now);
      osc.frequency.exponentialRampToValueAtTime(920 * pitchJit, now + 0.09);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(g);
      this.routeSfx(g, 0.28, osc);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (kind === 'vault_locker' || kind === 'airdrop_pallet') {
      // Heavy steel bolt clank + latch snap
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195 * pitchJit, now);
      osc.frequency.exponentialRampToValueAtTime(64, now + 0.18);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      osc.connect(g);
      this.routeSfx(g, 0.55, osc);
      osc.start(now);
      osc.stop(now + 0.22);

      const clink = this.ctx.createOscillator();
      clink.type = 'square';
      clink.frequency.setValueAtTime(980 * pitchJit, now + 0.03);
      clink.frequency.exponentialRampToValueAtTime(420, now + 0.09);
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.06, now + 0.03);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      clink.connect(bp).connect(cg);
      this.routeSfx(cg, 0.3, clink);
      clink.start(now + 0.03);
      clink.stop(now + 0.11);
    } else {
      // Footlocker / ambulance med / barrel metal lid snap
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime((kind === 'rad_barrel' ? 140 : 420) * pitchJit, now);
      osc.frequency.exponentialRampToValueAtTime(kind === 'rad_barrel' ? 58 : 165, now + 0.12);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(g);
      this.routeSfx(g, 0.36, osc);
      osc.start(now);
      osc.stop(now + 0.15);
    }
  }

  /** Tactile category-aware item transfer/loot foley (ammo brass, gun clack, cloth rustle, glass bottle). */
  playLootTransfer(category?: string): void {
    if (this.muted || !this.ctx || !this.uiBus || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const jit = 0.92 + Math.random() * 0.16;

    if (category === 'ammo') {
      // Crisp double brass cartridge clink
      for (let i = 0; i < 2; i++) {
        const t = now + i * 0.036;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime((2450 + i * 320) * jit, t);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.06, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
        osc.connect(g).connect(this.uiBus);
        osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ } };
        osc.start(t);
        osc.stop(t + 0.05);
      }
    } else if (category === 'weapon' || category === 'melee' || category === 'attachment') {
      // Solid machined steel rack clack
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240 * jit, now);
      osc.frequency.exponentialRampToValueAtTime(88, now + 0.075);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(lp).connect(g).connect(this.uiBus);
      osc.onended = () => { try { osc.disconnect(); lp.disconnect(); g.disconnect(); } catch { /* ignore */ } };
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (category === 'drink' || category === 'medical') {
      // Soft bottle/vial tick
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1180 * jit, now);
      osc.frequency.exponentialRampToValueAtTime(760 * jit, now + 0.06);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.055, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(g).connect(this.uiBus);
      osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ } };
      osc.start(now);
      osc.stop(now + 0.075);
    } else {
      // Fabric/gear pack rustle
      const src = this.ctx.createBufferSource();
      src.buffer = this.crunchBuffer ?? this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920 * jit, now);
      bp.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.055, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      src.connect(bp).connect(g).connect(this.uiBus);
      src.onended = () => { try { src.disconnect(); bp.disconnect(); g.disconnect(); } catch { /* ignore */ } };
      src.start(now);
      src.stop(now + 0.11);
    }
  }

  /** Deep sub-bass touchdown slam + gravel rattle when a supply airdrop pallet lands. */
  playAirdropThud(distanceM = 18): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    if (shouldCullVoiceDistSq(distanceM * distanceM, 130)) return;
    const now = this.ctx.currentTime;
    const att = Math.max(0.08, Math.min(1, 1 - distanceM / 120));

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.45 * att, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(sg);
    this.routeSfx(sg, 0.85, sub);
    sub.start(now);
    sub.stop(now + 0.5);

    const n = this.ctx.createBufferSource();
    n.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(computeAirAbsorptionHz(distanceM), now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.24 * att, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    n.connect(lp).connect(ng);
    this.routeSfx(ng, 0.72, n);
    n.start(now);
    n.stop(now + 0.38);
  }

  /** Subtle whistling flare hiss when standing near a burning airdrop or distress cache. */
  playFlareHiss(distanceM = 8): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    if (distanceM > 32) return;
    const now = this.ctx.currentTime;
    const att = Math.max(0.05, 1 - distanceM / 32);
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2600 + Math.random() * 650, now);
    bp.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.048 * att, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    n.connect(bp).connect(g);
    this.routeSfx(g, 0.25, n);
    n.start(now);
    n.stop(now + 0.5);
  }

  /** Forceful braced polearm/spear impact when halting a leaping wolf or infected mid-lunge. */
  playLungeBlock(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const jit = 0.92 + Math.random() * 0.16;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210 * jit, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    this.routeSfx(g, 0.65, osc);
    osc.start(now);
    osc.stop(now + 0.17);

    const slam = this.ctx.createBufferSource();
    slam.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620 * jit;
    bp.Q.value = 1.6;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.22, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    slam.connect(bp).connect(sg);
    this.routeSfx(sg, 0.45, slam);
    slam.start(now);
    slam.stop(now + 0.13);
  }

  /** Gritty metallic whetstone honing pass played when sharpening a blade. */
  playWhetstoneScrape(): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.21;
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1950 + i * 240, t);
      bp.frequency.linearRampToValueAtTime(2850 + i * 180, t + 0.15);
      bp.Q.value = 5.4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.095, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      n.connect(bp).connect(g);
      this.routeSfx(g, 0.36, n);
      n.start(t);
      n.stop(t + 0.18);
    }
  }

  /** Distinct weighty melee wound-profile audio accent with 3 tactile variants per profile. */
  playMeleeWoundImpact(profile: 'blunt' | 'slash' | 'pierce', heavy = false): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const variant = Math.floor(Math.random() * 3);
    const pitch = [0.90, 1.0, 1.11][variant];
    const vol = (heavy ? 1.22 : 0.94) * (0.94 + Math.random() * 0.12);
    const n = this.ctx.createBufferSource();
    n.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    if (profile === 'slash') {
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1420 * pitch, now);
      bp.frequency.exponentialRampToValueAtTime(360, now + 0.15);
      bp.Q.value = 1.35;
    } else if (profile === 'pierce') {
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920 * pitch, now);
      bp.frequency.exponentialRampToValueAtTime(260, now + 0.11);
      bp.Q.value = 2.0;
    } else {
      bp.type = 'lowpass';
      bp.frequency.setValueAtTime(440 * pitch, now);
      bp.frequency.exponentialRampToValueAtTime(135, now + 0.16);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    n.connect(bp).connect(g);
    this.routeSfx(g, 0.45 * vol, n);
    n.start(now);
    n.stop(now + 0.18);

    // Resonant low-end body thud so melee hits carry real physical weight
    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    const startHz = profile === 'blunt' ? 142 : profile === 'slash' ? 118 : 152;
    thud.frequency.setValueAtTime(startHz * pitch, now);
    thud.frequency.exponentialRampToValueAtTime(profile === 'blunt' ? 32 : 42, now + (heavy ? 0.20 : 0.14));
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime((profile === 'blunt' ? 0.34 : 0.24) * vol, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.21 : 0.15));
    thud.connect(tg);
    this.routeSfx(tg, 0.52 * vol, thud);
    thud.start(now);
    thud.stop(now + (heavy ? 0.22 : 0.16));
  }

  /** Dry snapping bone-fracture crunch with multi-variant cartilage/bone pops (no piercing high ping). */
  playBoneCrunch(subtle = false): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const vol = subtle ? 0.40 : 0.88;
    const bursts = subtle ? [0, 0.044] : [0, 0.038, 0.092];
    const baseShift = 0.88 + Math.random() * 0.24;

    for (let i = 0; i < bursts.length; i++) {
      const t = now + bursts[i];
      const n = this.ctx.createBufferSource();
      n.buffer = this.crunchBuffer ?? this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const baseHz = (i === 0 ? 1280 : i === 1 ? 1820 : 860) * baseShift;
      bp.frequency.setValueAtTime(baseHz, t);
      bp.frequency.exponentialRampToValueAtTime(baseHz * 0.34, t + 0.068);
      bp.Q.value = i === 1 ? 2.2 : 1.6;

      const g = this.ctx.createGain();
      const peak = (i === 0 ? 0.38 : i === 1 ? 0.26 : 0.22) * vol;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.088);

      n.connect(bp).connect(g);
      this.routeSfx(g, 0.65 * vol, n);
      n.start(t);
      n.stop(t + 0.095);
    }

    // Hollow snap pop (lower weight on heavy fall break)
    const snap = this.ctx.createOscillator();
    snap.type = 'triangle';
    snap.frequency.setValueAtTime((subtle ? 260 : 190) * baseShift, now);
    snap.frequency.exponentialRampToValueAtTime(subtle ? 88 : 50, now + (subtle ? 0.07 : 0.11));
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime((subtle ? 0.13 : 0.26) * vol, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + (subtle ? 0.08 : 0.12));
    snap.connect(sg);
    this.routeSfx(sg, 0.6 * vol, snap);
    snap.start(now);
    snap.stop(now + (subtle ? 0.085 : 0.13));
  }

  /** Visceral close-up wet blood splatter spray + squelch (played when hitting targets within ~3.8m). */
  playBloodSplatterClose(intensity = 1.0, pan = 0, distanceM = 0): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const atten = Math.max(0.18, Math.min(1, 1 - distanceM / 4.2));
    const lvl = Math.max(0.35, Math.min(1.25, intensity)) * atten;
    const now = this.ctx.currentTime;
    const variant = Math.floor(Math.random() * 3);
    const pitch = [0.92, 1.0, 1.12][variant];

    // 1. Wet arterial spray burst
    const spray = this.ctx.createBufferSource();
    spray.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const sbp = this.ctx.createBiquadFilter();
    sbp.type = 'bandpass';
    sbp.frequency.setValueAtTime(1180 * pitch, now);
    sbp.frequency.exponentialRampToValueAtTime(340, now + 0.13);
    sbp.Q.value = 1.65;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.24 * lvl, now + 0.012);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    spray.connect(sbp).connect(sg);
    this.routeSfx(sg, 0.34, spray, pan);
    spray.start(now);
    spray.stop(now + 0.16);

    // 2. Soft low wet squelch droplets
    const drop = this.ctx.createOscillator();
    drop.type = 'sine';
    drop.frequency.setValueAtTime((240 + Math.random() * 90) * pitch, now + 0.018);
    drop.frequency.exponentialRampToValueAtTime(76, now + 0.095);
    const dg = this.ctx.createGain();
    dg.gain.setValueAtTime(0.001, now + 0.018);
    dg.gain.linearRampToValueAtTime(0.14 * lvl, now + 0.028);
    dg.gain.exponentialRampToValueAtTime(0.001, now + 0.105);
    drop.connect(dg);
    this.routeSfx(dg, 0.25, drop, pan);
    drop.start(now + 0.018);
    drop.stop(now + 0.115);
  }

  /** Visceral close-up limb/head sever: wet tearing sinew + bone shear + arterial splash + meaty drop. */
  playLimbSeverClose(isHead = false, pan = 0, distanceM = 0): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer) return;
    const atten = Math.max(0.25, Math.min(1, 1 - distanceM / 5.5));
    const lvl = (isHead ? 1.12 : 0.96) * atten;
    const now = this.ctx.currentTime;
    const pitch = 0.92 + Math.random() * 0.16;

    // 1. Bone shear crunch
    const bone = this.ctx.createBufferSource();
    bone.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const bbp = this.ctx.createBiquadFilter();
    bbp.type = 'bandpass';
    bbp.frequency.setValueAtTime((isHead ? 1480 : 1240) * pitch, now);
    bbp.frequency.exponentialRampToValueAtTime(320, now + 0.12);
    bbp.Q.value = 1.9;
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.32 * lvl, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    bone.connect(bbp).connect(bg);
    this.routeSfx(bg, 0.42, bone, pan);
    bone.start(now);
    bone.stop(now + 0.14);

    // 2. Pressurized wet rip & spray
    const rip = this.ctx.createBufferSource();
    rip.buffer = this.crunchBuffer ?? this.noiseBuffer;
    const rbp = this.ctx.createBiquadFilter();
    rbp.type = 'bandpass';
    rbp.frequency.setValueAtTime(860 * pitch, now + 0.02);
    rbp.frequency.exponentialRampToValueAtTime(220, now + 0.28);
    rbp.Q.value = 1.25;
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(0.001, now + 0.02);
    rg.gain.linearRampToValueAtTime(0.30 * lvl, now + 0.048);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    rip.connect(rbp).connect(rg);
    this.routeSfx(rg, 0.48, rip, pan);
    rip.start(now + 0.02);
    rip.stop(now + 0.32);

    // 3. Heavy meaty detachment thud
    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime((isHead ? 132 : 112) * pitch, now);
    thud.frequency.exponentialRampToValueAtTime(32, now + 0.20);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.34 * lvl, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    thud.connect(tg);
    this.routeSfx(tg, 0.38, thud, pan);
    thud.start(now);
    thud.stop(now + 0.23);

    // 4. Delayed wet arterial splatter drips
    for (let i = 0; i < 2; i++) {
      const t = now + 0.11 + i * 0.085 + Math.random() * 0.025;
      const d = this.ctx.createOscillator();
      d.type = 'sine';
      d.frequency.setValueAtTime(210 + i * 65, t);
      d.frequency.exponentialRampToValueAtTime(68, t + 0.08);
      const dg = this.ctx.createGain();
      dg.gain.setValueAtTime(0.001, t);
      dg.gain.linearRampToValueAtTime(0.11 * lvl, t + 0.012);
      dg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      d.connect(dg);
      this.routeSfx(dg, 0.28, d, pan);
      d.start(t);
      d.stop(t + 0.095);
    }
  }

  /** Soft warm medical chime played when a Town Doctor treats wounds. */
  playDoctorHeal(): void {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const notes = [392.0, 493.88, 587.33];
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      const lp = this.ctx!.createBiquadFilter();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.08);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, t + idx * 0.08);
      gain.gain.setValueAtTime(0.0001, t + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.06, t + idx * 0.08 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + idx * 0.08 + 0.45);
      osc.connect(lp).connect(gain).connect(this.uiBus ?? this.masterGain!);
      osc.start(t + idx * 0.08);
      osc.stop(t + idx * 0.08 + 0.48);
    });
  }
}
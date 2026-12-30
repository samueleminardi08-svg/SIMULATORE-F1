/**
 * Motore audio procedurale Web Audio API a zero asset esterni:
 * - Sintesi motore V6 Turbo-Hybrid F1 (fondamentale + armoniche + filtro dinamico RPM/gas + rev-limiter)
 * - Rumore frenata/bloccaggio gomme e cordoli/fuoripista (buffer rumore condiviso a zero allocazioni)
 * - Segnali acustici semaforo di partenza (1..5 luci rosse + spegnimento "LIGHTS OUT")
 * - Sblocco automatico sicuro sulla prima interazione utente e toggle muto su F9 (salvato in localStorage).
 */

import { CAR_PHYSICS_CONFIG } from '../config/constants.js';
import { getVehiclePhysicsProfile } from '../config/vehiclePhysicsProfiles.js';
import { getScopedStorageKey } from '../career/AccountStorage.js';
import { clamp } from '../utils/math.js';

const AUDIO_MUTE_STORAGE_KEY = 'f1_game_audio_muted_v1';

export class ProceduralAudioEngine {
  constructor(targetWindow = typeof window !== 'undefined' ? window : null) {
    this._window = targetWindow;
    this._ctx = null;
    this._masterGain = null;
    this._engineGain = null;
    this._engineFilter = null;
    this._oscBase = null;
    this._oscHarm = null;
    this._oscSub = null;
    this._screechGain = null;
    this._screechFilter = null;
    this._rumbleGain = null;
    this._rumbleFilter = null;
    this._noiseBuffer = null;

    this._baseMix = null;
    this._harmMix = null;
    this._subMix = null;
    this._muted = this._loadSavedMute();
    this._initialized = false;
    this._prevLightsOn = 0;
    this._prevRaceStatus = '';
    this._lastGearLabel = '';
    this._shiftCutTimer = 0;

    this._onUserGesture = () => this.unlock();
    this._onKeyDown = (e) => {
      if (e.code === 'F9' && !e.repeat) {
        this.toggleMute();
      }
      this.unlock();
    };

    if (this._window) {
      this._window.addEventListener('pointerdown', this._onUserGesture, { passive: true });
      this._window.addEventListener('keydown', this._onKeyDown, { passive: true });
    }
  }

  _loadSavedMute() {
    try {
      if (typeof localStorage !== 'undefined') {
        return localStorage.getItem(getScopedStorageKey(AUDIO_MUTE_STORAGE_KEY)) === '1';
      }
    } catch {
      // Ignore storage errors
    }
    return false;
  }

  isMuted() {
    return this._muted;
  }

  setMuted(muted) {
    this._muted = Boolean(muted);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(
          getScopedStorageKey(AUDIO_MUTE_STORAGE_KEY),
          this._muted ? '1' : '0'
        );
      }
    } catch {
      // Ignore
    }
    if (this._masterGain && this._ctx) {
      this._masterGain.gain.setTargetAtTime(this._muted ? 0 : 0.22, this._ctx.currentTime, 0.03);
    }
    return this._muted;
  }

  toggleMute() {
    return this.setMuted(!this._muted);
  }

  unlock() {
    if (!this._window) return false;
    const AudioCtx = this._window.AudioContext || this._window.webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this._ctx) {
      try {
        this._ctx = new AudioCtx();
        this._setupGraph();
      } catch {
        return false;
      }
    }
    if (this._ctx.state === 'suspended') {
      this._ctx.resume().catch(() => {});
    }
    return true;
  }

  _setupGraph() {
    const ctx = this._ctx;
    if (!ctx || this._initialized) return;

    this._masterGain = ctx.createGain();
    this._masterGain.gain.value = this._muted ? 0 : 0.22;
    this._masterGain.connect(ctx.destination);

    // Motore V6 (3 oscillatori leggeri -> filtro lowpass -> gain)
    this._engineFilter = ctx.createBiquadFilter();
    this._engineFilter.type = 'lowpass';
    this._engineFilter.frequency.value = 650;
    this._engineFilter.Q.value = 2.6;

    this._engineGain = ctx.createGain();
    this._engineGain.gain.value = 0;

    this._oscBase = ctx.createOscillator();
    this._oscBase.type = 'sawtooth';
    this._oscBase.frequency.value = 88;

    this._oscHarm = ctx.createOscillator();
    this._oscHarm.type = 'triangle';
    this._oscHarm.frequency.value = 176;

    this._oscSub = ctx.createOscillator();
    this._oscSub.type = 'sine';
    this._oscSub.frequency.value = 44;

    const baseMix = ctx.createGain();
    baseMix.gain.value = 0.50;
    const harmMix = ctx.createGain();
    harmMix.gain.value = 0.34;
    const subMix = ctx.createGain();
    subMix.gain.value = 0.28;
    this._baseMix = baseMix;
    this._harmMix = harmMix;
    this._subMix = subMix;

    this._oscBase.connect(baseMix);
    this._oscHarm.connect(harmMix);
    this._oscSub.connect(subMix);
    baseMix.connect(this._engineFilter);
    harmMix.connect(this._engineFilter);
    subMix.connect(this._engineFilter);

    this._engineFilter.connect(this._engineGain);
    this._engineGain.connect(this._masterGain);

    this._oscBase.start();
    this._oscHarm.start();
    this._oscSub.start();

    // Buffer rumore riutilizzato per stridio bloccaggio gomme + vibrazione cordoli/erba
    const sampleRate = ctx.sampleRate || 44100;
    const bufferLen = sampleRate * 2;
    this._noiseBuffer = ctx.createBuffer(1, bufferLen, sampleRate);
    const data = this._noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const screechSrc = ctx.createBufferSource();
    screechSrc.buffer = this._noiseBuffer;
    screechSrc.loop = true;
    this._screechFilter = ctx.createBiquadFilter();
    this._screechFilter.type = 'bandpass';
    this._screechFilter.frequency.value = 1750;
    this._screechFilter.Q.value = 4.5;
    this._screechGain = ctx.createGain();
    this._screechGain.gain.value = 0;
    screechSrc.connect(this._screechFilter);
    this._screechFilter.connect(this._screechGain);
    this._screechGain.connect(this._masterGain);
    screechSrc.start();

    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = this._noiseBuffer;
    rumbleSrc.loop = true;
    this._rumbleFilter = ctx.createBiquadFilter();
    this._rumbleFilter.type = 'lowpass';
    this._rumbleFilter.frequency.value = 190;
    this._rumbleFilter.Q.value = 1.4;
    this._rumbleGain = ctx.createGain();
    this._rumbleGain.gain.value = 0;
    rumbleSrc.connect(this._rumbleFilter);
    this._rumbleFilter.connect(this._rumbleGain);
    this._rumbleGain.connect(this._masterGain);
    rumbleSrc.start();

    this._initialized = true;
  }

  _playBeep(freqHz, durationSec = 0.09, gainLevel = 0.24) {
    if (!this._initialized || !this._ctx || !this._masterGain || this._muted) return;
    if (this._ctx.state !== 'running') return;
    const now = this._ctx.currentTime;
    const osc = this._ctx.createOscillator();
    const g = this._ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gainLevel, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(g);
    g.connect(this._masterGain);
    osc.start(now);
    osc.stop(now + durationSec + 0.015);
  }

  update(worldState, activeCarId, dt = 1 / 60, options = {}) {
    const race = worldState?.raceState;
    if (race) {
      const lightsOn = race.lightsOn || 0;
      const status = race.status || '';
      if (status === 'countdown' && lightsOn > this._prevLightsOn) {
        this._playBeep(587.33, 0.09, 0.22);
      } else if (this._prevRaceStatus === 'countdown' && status !== 'countdown') {
        this._playBeep(987.77, 0.16, 0.28);
      }
      this._prevLightsOn = lightsOn;
      this._prevRaceStatus = status;
    }

    if (!this._initialized || !this._ctx || this._ctx.state !== 'running') return;

    const now = this._ctx.currentTime;
    const silence = Boolean(options.muted) || this._muted;
    const car = worldState?.getCar?.(activeCarId);

    if (silence || !car) {
      this._engineGain.gain.setTargetAtTime(0, now, 0.035);
      this._screechGain.gain.setTargetAtTime(0, now, 0.03);
      this._rumbleGain.gain.setTargetAtTime(0, now, 0.03);
      return;
    }

    const profile = getVehiclePhysicsProfile(car);
    const vCfg = profile.car;
    const aCfg = profile.audio;

    const gearLabel = String(car.gearLabel || 'N');
    if (this._lastGearLabel && gearLabel !== this._lastGearLabel && gearLabel !== 'R' && gearLabel !== 'N') {
      this._shiftCutTimer = aCfg?.shiftCutDurationS ?? 0.045;
    }
    this._lastGearLabel = gearLabel;
    if (this._shiftCutTimer > 0) {
      this._shiftCutTimer = Math.max(0, this._shiftCutTimer - dt);
    }

    const idleRpm = vCfg?.idleRpm || CAR_PHYSICS_CONFIG.idleRpm || 4200;
    const maxRpm = vCfg?.maxRpm || CAR_PHYSICS_CONFIG.maxRpm || 15000;
    const rpm = clamp(car.rpm ?? idleRpm, idleRpm, maxRpm);
    const rpmNorm = (rpm - idleRpm) / Math.max(1, maxRpm - idleRpm);
    const throttle = clamp(car.throttleInput ?? 0, 0, 1);

    // Frequenza & timbro dedicati per classe (F1 V6 acuto, GT3 cupo V8/Flat-6, WEC corposo, Classic meccanico)
    const fMin = aCfg?.fundamentalMinHz ?? 62;
    const fMax = aCfg?.fundamentalMaxHz ?? 305;
    const fundamental = fMin + rpmNorm * (fMax - fMin);
    this._oscBase.frequency.setTargetAtTime(fundamental, now, 0.018);
    this._oscHarm.frequency.setTargetAtTime(fundamental * (aCfg?.harmonicRatio ?? 2.0), now, 0.018);
    this._oscSub.frequency.setTargetAtTime(fundamental * (aCfg?.subRatio ?? 0.5), now, 0.018);

    if (this._baseMix && this._harmMix && this._subMix) {
      this._baseMix.gain.setTargetAtTime(aCfg?.baseMixGain ?? 0.50, now, 0.04);
      this._harmMix.gain.setTargetAtTime(aCfg?.harmMixGain ?? 0.34, now, 0.04);
      this._subMix.gain.setTargetAtTime(aCfg?.subMixGain ?? 0.28, now, 0.04);
    }

    const filterFreq =
      (aCfg?.filterBaseHz ?? 420) +
      rpmNorm * (aCfg?.filterRpmSpanHz ?? 1950) +
      throttle * (aCfg?.filterThrottleSpanHz ?? 900);
    this._engineFilter.frequency.setTargetAtTime(filterFreq, now, 0.022);

    let engineVol = 0.14 + rpmNorm * 0.16 + throttle * 0.10;
    if (this._shiftCutTimer > 0) {
      engineVol *= 0.28;
    } else if (rpmNorm >= 0.96 && Math.floor(now * 26) % 2 === 0) {
      engineVol *= 0.55;
    }
    this._engineGain.gain.setTargetAtTime(engineVol, now, 0.02);

    // Bloccaggio pneumatici / perdita aderenza laterale
    const lockup = clamp(car.aeroTire?.lockupIntensity ?? 0, 0, 1);
    const speedKmh = Math.abs(car.forwardSpeed ?? car.speed ?? 0) * 3.6;
    const slipLateral = speedKmh > 60 ? clamp((Math.abs(car.lateralSpeed ?? 0) - 5.5) / 14, 0, 1) : 0;
    const screechAmt = Math.max(lockup, slipLateral * 0.65);
    this._screechGain.gain.setTargetAtTime(screechAmt * 0.18, now, 0.025);
    this._screechFilter.frequency.setTargetAtTime(1450 + screechAmt * 650, now, 0.03);

    // Vibrazione cordoli / erba / ghiaia
    const speedFactor = clamp(speedKmh / 180, 0, 1);
    const kerbHit = clamp(car._cachedTrackQuery?.kerbFactor ?? (car.isOnKerb ? 0.65 : 0), 0, 1);
    const offTrack = car.surface === 'grass' || (car.isOffTrack && car.surface !== 'runoff') ? 1.0 : 0.0;
    const rumbleAmt = Math.max(kerbHit * 0.8, offTrack) * speedFactor;
    this._rumbleGain.gain.setTargetAtTime(rumbleAmt * 0.24, now, 0.025);
    this._rumbleFilter.frequency.setTargetAtTime(130 + speedFactor * 160, now, 0.03);
  }

  dispose() {
    if (this._window) {
      this._window.removeEventListener('pointerdown', this._onUserGesture);
      this._window.removeEventListener('keydown', this._onKeyDown);
    }
    if (this._ctx) {
      try {
        this._ctx.close();
      } catch {
        // Ignore
      }
      this._ctx = null;
    }
    this._initialized = false;
  }
}

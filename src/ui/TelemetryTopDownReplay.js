/**
 * Replay Video dall'Alto 2D HiDPI per la sezione TELEMETRIA:
 * - Renderizza in tempo reale (Canvas 2D leggero, zero GPU extra Three.js) il tracciato 1:1
 *   con asfalto, linee bianche track-limits, cordoli FIA reali, traguardo a scacchi,
 *   cartelli staccata 50/100/150/200m e delimitatori S1/S2/S3.
 * - Supporta da 1 a 6+ vetture contemporaneamente (colore scuderia + bordo colore traccia,
 *   ruote anteriori sterzanti, scia gas/freno, LED posteriore frenata, sagoma F1 o GT3/WEC).
 * - Due modalità camera: "Segui Auto" (zoom dinamico regolabile) e "Pista Intera".
 * - Due modalità sync: "Tempo Reale" (stesso cronometro -> distacco fisico reale in metri)
 *   e "Stessa Posizione" (tutte le vetture allineate al cursore distanza del grafico).
 * - Completamente compatibile con import headless Node.js.
 */

import { getTeamMetaAny } from '../config/classic_cars_data.js';
import { formatDeltaTime, formatLapTime } from '../race/TimingSystem.js';
import {
  interpolateSampleAtProgress,
  interpolateSampleAtTime,
} from '../telemetry/TelemetryFormat.js';

const REPLAY_KERB_PALETTES = Object.freeze({
  italian: ['#1a7440', '#dde1e6', '#b52831'],
  australian: ['#186f3e', '#d6b329', '#dde1e6'],
  chinese: ['#bc2b1d', '#d9be2b', '#dde1e6'],
  japanese: ['#bd1e1c', '#dfe3e8'],
  bahrain: ['#b21d2b', '#dfe3e8'],
  saudi: ['#19613a', '#dfe3e8'],
  miami: ['#1f84ad', '#c84b86', '#dfe3e8'],
  le_mans_aco: ['#1b4f9c', '#e5b818'],
  laguna_michelin: ['#1d5fa7', '#e5b818'],
  sebring_endurance: ['#b92b27', '#d8dce2', '#1d4ed8', '#d8dce2'],
  bathurst_concrete: ['#c41e2a', '#e4e7ec'],
  nordschleife_historic: ['#b62b26', '#d6dae0'],
  standard: ['#ba1c2c', '#dde1e6'],
});

const SPEEDS = [0.25, 0.5, 1, 2, 4];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatClockTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00.000';
  return formatLapTime(sec);
}

function isClosedBodyClass(physicsClassId) {
  return (
    physicsClassId === 'gt3' ||
    physicsClassId === 'wec_hypercar' ||
    physicsClassId === 'wec_classic'
  );
}

function pickScaleBarMeters(pxPerMeter) {
  const candidates = [5, 10, 20, 25, 50, 100, 200, 500];
  const targetPx = 72;
  let best = 50;
  let bestErr = Infinity;
  for (const m of candidates) {
    const err = Math.abs(m * pxPerMeter - targetPx);
    if (err < bestErr) {
      bestErr = err;
      best = m;
    }
  }
  return best;
}

export class TelemetryTopDownReplay {
  /**
   * @param {HTMLElement} containerEl
   * @param {object} [options]
   * @param {(progress01: number) => void} [options.onProgressChange]
   */
  constructor(containerEl, options = {}) {
    this.container = containerEl;
    this.onProgressChange =
      typeof options.onProgressChange === 'function' ? options.onProgressChange : null;

    this.entries = [];
    this.referenceIndex = 0;
    this.trackSurface = null;
    this.brakingBoards = [];
    this.trackDef = null;
    this.sectorSplits = [0.3333, 0.6666, 1.0];

    this.cameraMode = 'follow'; // 'follow' | 'full'
    this.syncMode = 'time'; // 'time' | 'distance'
    this.followZoom = 5.2;
    this.followEntryId = null;
    this.playbackSpeed = 1;
    this.loop = true;
    this.isPlaying = false;

    this.currentTimeSec = 0;
    this.currentProgress = 0;
    this.maxDurationSec = 0;

    this._rafId = null;
    this._lastFrameMs = 0;
    this._resizeObserver = null;
    this._isScrubbing = false;
    this._lastHudSyncMs = 0;
    this._lastCardIdsSig = '';
    this._camX = 0;
    this._camZ = 0;
    this._camInit = false;

    if (this.container && typeof document !== 'undefined') {
      this._buildDom();
      this._bindEvents();
    }
  }

  _buildDom() {
    this.container.classList.add('f1-replay-card');
    this.container.innerHTML = `
      <div class="f1-replay-head">
        <div class="f1-replay-title-group">
          <span class="f1-replay-title">🎬 REPLAY DALL'ALTO</span>
          <span class="f1-replay-pill" data-rp-count>0 vetture</span>
          <span class="f1-replay-sub" data-rp-track>—</span>
        </div>
        <div class="f1-replay-mode-group">
          <div class="f1-replay-seg" role="group" aria-label="Sincronizzazione vetture">
            <button type="button" class="f1-replay-seg-btn is-active" data-rp-sync="time" title="Stesso cronometro: mostra il distacco fisico reale tra le vetture">Tempo Reale</button>
            <button type="button" class="f1-replay-seg-btn" data-rp-sync="distance" title="Allinea tutte le vetture allo stesso metro del tracciato">Stessa Posizione</button>
          </div>
          <div class="f1-replay-seg" role="group" aria-label="Inquadratura replay">
            <button type="button" class="f1-replay-seg-btn is-active" data-rp-cam="follow" title="Inquadratura ravvicinata che segue l'auto">Segui Auto</button>
            <button type="button" class="f1-replay-seg-btn" data-rp-cam="full" title="Vista completa dell'intero circuito">Pista Intera</button>
          </div>
          <div class="f1-replay-zoom" data-rp-zoom-group>
            <button type="button" class="f1-replay-icon-btn" data-rp-zoom="out" title="Allontana camera">−</button>
            <span class="f1-replay-zoom-val" data-rp-zoom-val>5.2×</span>
            <button type="button" class="f1-replay-icon-btn" data-rp-zoom="in" title="Avvicina camera">+</button>
          </div>
        </div>
      </div>

      <div class="f1-replay-canvas-wrap">
        <canvas class="f1-replay-canvas"></canvas>
        <div class="f1-replay-empty" data-rp-empty>
          Carica almeno una telemetria qui sopra per vedere il replay dall'alto della vettura sul circuito.
        </div>
      </div>

      <div class="f1-replay-controls">
        <div class="f1-replay-transport">
          <button type="button" class="f1-replay-play-btn" data-rp-play title="Play / Pausa replay">▶</button>
          <button type="button" class="f1-replay-icon-btn" data-rp-restart title="Torna alla linea di partenza">⏮</button>
          <button type="button" class="f1-replay-loop-btn is-active" data-rp-loop title="Ripetizione continua">↻ Loop</button>
        </div>

        <div class="f1-replay-scrubber-wrap">
          <div class="f1-replay-scrubber-track">
            <input type="range" class="f1-replay-scrubber" data-rp-scrub min="0" max="1000" step="1" value="0" aria-label="Timeline replay dall'alto" />
            <div class="f1-replay-sector-ticks" data-rp-ticks></div>
          </div>
          <div class="f1-replay-time-row">
            <span class="f1-replay-clock" data-rp-clock>0:00.000 / 0:00.000</span>
            <span class="f1-replay-dist" data-rp-dist>0 m • 0.0% • S1</span>
          </div>
        </div>

        <div class="f1-replay-speeds" role="group" aria-label="Velocità riproduzione">
          ${SPEEDS.map(
            (spd) =>
              `<button type="button" class="f1-replay-spd-btn ${spd === 1 ? 'is-active' : ''}" data-rp-spd="${spd}">${spd}×</button>`
          ).join('')}
        </div>
      </div>

      <div class="f1-replay-cars-strip" data-rp-cars></div>
    `;

    this.canvas = this.container.querySelector('.f1-replay-canvas');
    this.ctx = this.canvas?.getContext('2d');
    this.canvasWrap = this.container.querySelector('.f1-replay-canvas-wrap');
    this.emptyEl = this.container.querySelector('[data-rp-empty]');
    this.countEl = this.container.querySelector('[data-rp-count]');
    this.trackEl = this.container.querySelector('[data-rp-track]');
    this.playBtnEl = this.container.querySelector('[data-rp-play]');
    this.loopBtnEl = this.container.querySelector('[data-rp-loop]');
    this.scrubberEl = this.container.querySelector('[data-rp-scrub]');
    this.ticksEl = this.container.querySelector('[data-rp-ticks]');
    this.clockEl = this.container.querySelector('[data-rp-clock]');
    this.distEl = this.container.querySelector('[data-rp-dist]');
    this.zoomGroupEl = this.container.querySelector('[data-rp-zoom-group]');
    this.zoomValEl = this.container.querySelector('[data-rp-zoom-val]');
    this.carsStripEl = this.container.querySelector('[data-rp-cars]');
  }

  _bindEvents() {
    this.container.addEventListener('click', (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;

      const playBtn = target.closest('[data-rp-play]');
      if (playBtn) {
        this.togglePlay();
        return;
      }

      const restartBtn = target.closest('[data-rp-restart]');
      if (restartBtn) {
        this.currentTimeSec = 0;
        this.currentProgress = 0;
        this._camInit = false;
        this._notifyProgress();
        this._syncHudDom(true);
        this.renderFrame();
        return;
      }

      const loopBtn = target.closest('[data-rp-loop]');
      if (loopBtn) {
        this.loop = !this.loop;
        loopBtn.classList.toggle('is-active', this.loop);
        return;
      }

      const syncBtn = target.closest('[data-rp-sync]');
      if (syncBtn) {
        const next = syncBtn.getAttribute('data-rp-sync');
        if (next === 'time' || next === 'distance') {
          this.syncMode = next;
          this.container.querySelectorAll('[data-rp-sync]').forEach((b) => {
            b.classList.toggle('is-active', b.getAttribute('data-rp-sync') === next);
          });
          this._syncHudDom(true);
          this.renderFrame();
        }
        return;
      }

      const camBtn = target.closest('[data-rp-cam]');
      if (camBtn) {
        const next = camBtn.getAttribute('data-rp-cam');
        if (next === 'follow' || next === 'full') {
          this.cameraMode = next;
          this.container.querySelectorAll('[data-rp-cam]').forEach((b) => {
            b.classList.toggle('is-active', b.getAttribute('data-rp-cam') === next);
          });
          if (this.zoomGroupEl) {
            this.zoomGroupEl.style.display = next === 'follow' ? 'inline-flex' : 'none';
          }
          this._camInit = false;
          this.renderFrame();
        }
        return;
      }

      const zoomBtn = target.closest('[data-rp-zoom]');
      if (zoomBtn) {
        const act = zoomBtn.getAttribute('data-rp-zoom');
        if (act === 'in') {
          this.followZoom = clamp(Math.round(this.followZoom * 1.28 * 10) / 10, 2.0, 14.0);
        } else {
          this.followZoom = clamp(Math.round((this.followZoom / 1.28) * 10) / 10, 2.0, 14.0);
        }
        if (this.zoomValEl) this.zoomValEl.textContent = `${this.followZoom.toFixed(1)}×`;
        this.renderFrame();
        return;
      }

      const spdBtn = target.closest('[data-rp-spd]');
      if (spdBtn) {
        const spd = Number(spdBtn.getAttribute('data-rp-spd'));
        if (Number.isFinite(spd) && spd > 0) {
          this.playbackSpeed = spd;
          this.container.querySelectorAll('[data-rp-spd]').forEach((b) => {
            b.classList.toggle('is-active', Number(b.getAttribute('data-rp-spd')) === spd);
          });
        }
        return;
      }

      const carCard = target.closest('[data-rp-follow-id]');
      if (carCard) {
        const id = carCard.getAttribute('data-rp-follow-id');
        if (id) {
          this.followEntryId = id;
          this.cameraMode = 'follow';
          this.container.querySelectorAll('[data-rp-cam]').forEach((b) => {
            b.classList.toggle('is-active', b.getAttribute('data-rp-cam') === 'follow');
          });
          if (this.zoomGroupEl) this.zoomGroupEl.style.display = 'inline-flex';
          this._camInit = false;
          this._syncHudDom(true);
          this.renderFrame();
        }
      }
    });

    if (this.scrubberEl) {
      const onScrub = () => {
        const frac = clamp(Number(this.scrubberEl.value) / 1000, 0, 1);
        if (this.syncMode === 'time') {
          this.currentTimeSec = frac * Math.max(0.01, this.maxDurationSec);
          const ref = this._getFollowEntry();
          const sample = ref ? interpolateSampleAtTime(ref.lap, this.currentTimeSec) : null;
          this.currentProgress = sample ? sample.d : frac;
        } else {
          this.currentProgress = frac;
          const ref = this._getFollowEntry();
          const sample = ref ? interpolateSampleAtProgress(ref.lap, frac) : null;
          this.currentTimeSec = sample ? sample.t : frac * Math.max(0.01, this.maxDurationSec);
        }
        this._notifyProgress();
        this._syncHudDom(true);
        this.renderFrame();
      };
      this.scrubberEl.addEventListener('pointerdown', () => {
        this._isScrubbing = true;
      });
      this.scrubberEl.addEventListener('pointerup', () => {
        this._isScrubbing = false;
      });
      this.scrubberEl.addEventListener('input', onScrub);
      this.scrubberEl.addEventListener('change', onScrub);
    }

    if (this.canvas) {
      this.canvas.addEventListener(
        'wheel',
        (e) => {
          if (this.cameraMode !== 'follow' || this.getVisibleEntries().length === 0) return;
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
          this.followZoom = clamp(Math.round(this.followZoom * factor * 10) / 10, 2.0, 14.0);
          if (this.zoomValEl) this.zoomValEl.textContent = `${this.followZoom.toFixed(1)}×`;
          this.renderFrame();
        },
        { passive: false }
      );
    }

    if (typeof ResizeObserver !== 'undefined' && this.canvasWrap) {
      this._resizeObserver = new ResizeObserver(() => {
        this.renderFrame();
      });
      this._resizeObserver.observe(this.canvasWrap);
    }
  }

  getVisibleEntries() {
    return this.entries.filter((e) => e && e.visible !== false && e.lap?.samples?.d?.length >= 2);
  }

  _getReferenceEntry() {
    const visible = this.getVisibleEntries();
    if (visible.length === 0) return null;
    const direct = this.entries[this.referenceIndex];
    if (direct && direct.visible !== false) return direct;
    return visible[0];
  }

  _getFollowEntry() {
    const visible = this.getVisibleEntries();
    if (visible.length === 0) return null;
    if (this.followEntryId) {
      const found = visible.find((e) => e.id === this.followEntryId);
      if (found) return found;
    }
    return this._getReferenceEntry() || visible[0];
  }

  setState({
    entries = [],
    referenceIndex = 0,
    trackSurface = null,
    brakingBoards = [],
    trackDef = null,
    sectorSplits = [0.3333, 0.6666, 1.0],
  } = {}) {
    this.entries = Array.isArray(entries) ? entries : [];
    this.referenceIndex = referenceIndex;
    this.trackSurface = trackSurface;
    this.brakingBoards = Array.isArray(brakingBoards) ? brakingBoards : [];
    this.trackDef = trackDef;
    if (Array.isArray(sectorSplits) && sectorSplits.length === 3) {
      this.sectorSplits = [...sectorSplits];
    }

    const visible = this.getVisibleEntries();
    this.maxDurationSec = visible.reduce(
      (maxT, e) => Math.max(maxT, Number(e.lap?.lapTimeSec) || 0),
      0
    );
    if (visible.length === 0) {
      this.pause();
      this.currentTimeSec = 0;
      this.currentProgress = 0;
    } else {
      if (!visible.some((e) => e.id === this.followEntryId)) {
        this.followEntryId = (this._getReferenceEntry() || visible[0]).id;
      }
      if (this.currentTimeSec > this.maxDurationSec) {
        this.currentTimeSec = 0;
        this.currentProgress = 0;
      }
    }

    this._camInit = false;
    this._renderTicks();
    this._syncHudDom(true);
    this.renderFrame();
  }

  /**
   * Sincronizzazione esterna dal cursore del grafico principale (solo quando il replay è in pausa).
   */
  syncFromChartProgress(progress01) {
    if (this.isPlaying || this._isScrubbing) return;
    const visible = this.getVisibleEntries();
    if (visible.length === 0) return;
    const p = clamp(Number(progress01) || 0, 0, 1);
    this.currentProgress = p;
    const ref = this._getFollowEntry();
    const s = ref ? interpolateSampleAtProgress(ref.lap, p) : null;
    if (s) {
      this.currentTimeSec = clamp(s.t, 0, Math.max(0.01, this.maxDurationSec));
    }
    this._syncHudDom(false);
    this.renderFrame();
  }

  _notifyProgress() {
    if (!this.onProgressChange) return;
    this.onProgressChange(clamp(this.currentProgress, 0, 1));
  }

  _renderTicks() {
    if (!this.ticksEl) return;
    const s1 = clamp(this.sectorSplits[0] || 0.3333, 0.05, 0.9) * 100;
    const s2 = clamp(this.sectorSplits[1] || 0.6666, s1 / 100 + 0.05, 0.96) * 100;
    this.ticksEl.innerHTML = `
      <span class="f1-replay-tick" style="left:${s1.toFixed(2)}%"><i>S2</i></span>
      <span class="f1-replay-tick" style="left:${s2.toFixed(2)}%"><i>S3</i></span>
    `;
  }

  togglePlay() {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  play() {
    if (this.getVisibleEntries().length === 0) return;
    if (this.syncMode === 'time' && this.currentTimeSec >= this.maxDurationSec - 0.02) {
      this.currentTimeSec = 0;
      this.currentProgress = 0;
    } else if (this.syncMode === 'distance' && this.currentProgress >= 0.998) {
      this.currentProgress = 0;
      this.currentTimeSec = 0;
    }
    this.isPlaying = true;
    this._lastFrameMs = 0;
    if (this.playBtnEl) this.playBtnEl.textContent = '⏸';
    this._ensureRaf();
  }

  pause() {
    this.isPlaying = false;
    if (this._rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this.playBtnEl) this.playBtnEl.textContent = '▶';
  }

  destroy() {
    this.pause();
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
  }

  _ensureRaf() {
    if (this._rafId !== null || typeof requestAnimationFrame !== 'function') return;
    const tick = (nowMs) => {
      this._rafId = null;
      if (!this.isPlaying) return;
      // Ferma automaticamente il loop se il pannello non è visibile (0% CPU in background)
      if (!this.container || this.container.offsetParent === null) {
        this.pause();
        return;
      }

      if (this._lastFrameMs <= 0) this._lastFrameMs = nowMs;
      const dtSec = clamp((nowMs - this._lastFrameMs) / 1000, 0, 0.08);
      this._lastFrameMs = nowMs;

      if (this.syncMode === 'time') {
        this.currentTimeSec += dtSec * this.playbackSpeed;
        if (this.currentTimeSec >= this.maxDurationSec) {
          if (this.loop) {
            this.currentTimeSec = 0;
            this._camInit = false;
          } else {
            this.currentTimeSec = this.maxDurationSec;
            this.pause();
          }
        }
        const ref = this._getFollowEntry();
        const s = ref ? interpolateSampleAtTime(ref.lap, this.currentTimeSec) : null;
        this.currentProgress = s ? s.d : clamp(this.currentTimeSec / Math.max(0.01, this.maxDurationSec), 0, 1);
      } else {
        const ref = this._getFollowEntry();
        const lapDur = Math.max(5, Number(ref?.lap?.lapTimeSec) || this.maxDurationSec || 75);
        this.currentProgress += (dtSec * this.playbackSpeed) / lapDur;
        if (this.currentProgress >= 1) {
          if (this.loop) {
            this.currentProgress = 0;
            this._camInit = false;
          } else {
            this.currentProgress = 1;
            this.pause();
          }
        }
        const s = ref ? interpolateSampleAtProgress(ref.lap, this.currentProgress) : null;
        this.currentTimeSec = s ? s.t : this.currentProgress * lapDur;
      }

      this._notifyProgress();
      this._syncHudDom(false, nowMs);
      this.renderFrame();

      if (this.isPlaying) {
        this._rafId = requestAnimationFrame(tick);
      }
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _sampleCarStates() {
    const visible = this.getVisibleEntries();
    const refEntry = this._getReferenceEntry();
    const refState = refEntry
      ? this.syncMode === 'time'
        ? interpolateSampleAtTime(refEntry.lap, this.currentTimeSec)
        : interpolateSampleAtProgress(refEntry.lap, this.currentProgress)
      : null;

    return visible.map((entry) => {
      const state =
        this.syncMode === 'time'
          ? interpolateSampleAtTime(entry.lap, this.currentTimeSec)
          : interpolateSampleAtProgress(entry.lap, this.currentProgress);
      let deltaSec = null;
      let gapMeters = null;
      if (refEntry && entry.id !== refEntry.id && state && refState) {
        if (this.syncMode === 'time') {
          // Tempo impiegato da ref per raggiungere la stessa posizione d di questa vettura
          const refAtSameD = interpolateSampleAtProgress(refEntry.lap, state.d);
          if (refAtSameD) {
            deltaSec = state.t - refAtSameD.t;
          }
          const trackLen = Number(entry.lap?.trackLengthM) || Number(refEntry.lap?.trackLengthM) || 5000;
          gapMeters = (state.d - refState.d) * trackLen;
        } else {
          deltaSec = state.t - refState.t;
          gapMeters = 0;
        }
      }
      return {
        entry,
        isRef: Boolean(refEntry && entry.id === refEntry.id),
        sample: state,
        deltaSec,
        gapMeters,
      };
    });
  }

  _syncHudDom(force = false, nowMs = 0) {
    if (!this.container) return;
    const tNow = nowMs || (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (!force && tNow - this._lastHudSyncMs < 55) return;
    this._lastHudSyncMs = tNow;

    const visible = this.getVisibleEntries();
    if (this.emptyEl) {
      this.emptyEl.style.display = visible.length === 0 ? 'flex' : 'none';
    }
    if (this.countEl) {
      this.countEl.textContent =
        visible.length === 1 ? '1 vettura' : `${visible.length} vetture`;
    }
    const follow = this._getFollowEntry();
    if (this.trackEl) {
      this.trackEl.textContent =
        this.trackDef?.name ||
        (follow?.lap?.trackName && follow.lap.trackName !== 'Circuito F1'
          ? follow.lap.trackName
          : follow?.lap?.trackId) ||
        '—';
    }

    const frac =
      this.syncMode === 'time'
        ? this.maxDurationSec > 0
          ? clamp(this.currentTimeSec / this.maxDurationSec, 0, 1)
          : 0
        : clamp(this.currentProgress, 0, 1);
    if (this.scrubberEl && !this._isScrubbing) {
      this.scrubberEl.value = String(Math.round(frac * 1000));
    }

    if (this.clockEl) {
      this.clockEl.textContent = `${formatClockTime(this.currentTimeSec)} / ${formatClockTime(
        this.maxDurationSec
      )}`;
    }
    if (this.distEl) {
      const trackLen = Number(follow?.lap?.trackLengthM) || 5000;
      const distM = Math.round(this.currentProgress * trackLen);
      const sec =
        this.currentProgress < this.sectorSplits[0]
          ? 'S1'
          : this.currentProgress < this.sectorSplits[1]
            ? 'S2'
            : 'S3';
      this.distEl.textContent = `${distM} m • ${(this.currentProgress * 100).toFixed(1)}% • ${sec}`;
    }

    if (this.carsStripEl) {
      const states = this._sampleCarStates();
      const idsSig = `${states.map((s) => s.entry.id).join('|')}__${this.followEntryId || ''}`;
      if (force || idsSig !== this._lastCardIdsSig) {
        this._lastCardIdsSig = idsSig;
        this.carsStripEl.innerHTML = states
          .map(({ entry, isRef }) => {
            const isFollow = entry.id === this.followEntryId;
            return `
              <button type="button" class="f1-replay-car-card ${isFollow ? 'is-followed' : ''}" data-rp-follow-id="${escapeHtml(entry.id)}" style="--car-accent:${entry.color}" title="Segui questa vettura in camera Segui Auto">
                <span class="f1-replay-car-head">
                  <span class="f1-replay-car-dot" style="background:${entry.color}"></span>
                  <span class="f1-replay-car-name">${escapeHtml(entry.label)}</span>
                  ${isRef ? '<span class="f1-replay-ref-tag">RIF</span>' : ''}
                  ${isFollow ? '<span class="f1-replay-cam-tag">CAM</span>' : ''}
                </span>
                <span class="f1-replay-car-metrics" data-rp-metrics="${escapeHtml(entry.id)}">—</span>
                <span class="f1-replay-pedal-bars">
                  <span class="f1-replay-bar-th"><i data-rp-th="${escapeHtml(entry.id)}"></i></span>
                  <span class="f1-replay-bar-br"><i data-rp-br="${escapeHtml(entry.id)}"></i></span>
                </span>
              </button>
            `;
          })
          .join('');
      }

      for (const { entry, isRef, sample, deltaSec, gapMeters } of states) {
        if (!sample) continue;
        const mEl = this.carsStripEl.querySelector(`[data-rp-metrics="${CSS.escape(entry.id)}"]`);
        if (mEl) {
          const spd = Math.round(sample.v || 0);
          const gear = sample.g > 0 ? `M${sample.g}` : 'N';
          let deltaHtml = '';
          if (!isRef && deltaSec !== null) {
            const cls = deltaSec <= 0 ? 'is-ahead' : 'is-behind';
            const gapTxt =
              this.syncMode === 'time' && gapMeters !== null
                ? ` (${gapMeters >= 0 ? '+' : ''}${Math.round(gapMeters)}m)`
                : '';
            deltaHtml = ` • <b class="${cls}">${formatDeltaTime(deltaSec)}${gapTxt}</b>`;
          }
          mEl.innerHTML = `<b>${spd}</b> km/h • ${gear} • Gas ${Math.round(sample.th)}% • Fre ${Math.round(sample.br)}%${deltaHtml}`;
        }
        const thEl = this.carsStripEl.querySelector(`[data-rp-th="${CSS.escape(entry.id)}"]`);
        if (thEl) thEl.style.width = `${clamp(sample.th || 0, 0, 100).toFixed(0)}%`;
        const brEl = this.carsStripEl.querySelector(`[data-rp-br="${CSS.escape(entry.id)}"]`);
        if (brEl) brEl.style.width = `${clamp(sample.br || 0, 0, 100).toFixed(0)}%`;
      }
    }
  }

  _estimateHeadingAt(entry, sample) {
    const d0 = clamp((sample?.d ?? 0) - 0.0025, 0, 1);
    const d1 = clamp((sample?.d ?? 0) + 0.0025, 0, 1);
    const a = interpolateSampleAtProgress(entry.lap, d0);
    const b = interpolateSampleAtProgress(entry.lap, d1);
    if (a && b) {
      const dx = (b.x ?? 0) - (a.x ?? 0);
      const dz = (b.z ?? 0) - (a.z ?? 0);
      if (Math.hypot(dx, dz) > 0.05) {
        return Math.atan2(dz, dx);
      }
    }
    return 0;
  }

  _drawCarSprite(ctx, cx, cy, headingRad, scale, entry, sample) {
    const isClosed = isClosedBodyClass(entry.lap?.physicsClassId);
    const teamMeta = getTeamMetaAny(entry.lap?.teamId);
    const bodyColor = teamMeta?.primaryColor || entry.color || '#e11d48';
    const accentColor = entry.color || '#38bdf8';

    // Dimensioni realistiche (m -> px) con minimo leggibile anche da "Pista Intera"
    const pxPerM = Math.max(scale, 0.35);
    const visualScale =
      this.cameraMode === 'full'
        ? clamp(1.35 / Math.max(0.2, scale), 1.6, 5.5)
        : clamp(1.0, 0.85, 1.35);
    const len = Math.max(14, (isClosed ? 4.8 : 5.6) * pxPerM * visualScale);
    const wid = Math.max(7, (isClosed ? 2.05 : 2.0) * pxPerM * visualScale);
    const steerRad = clamp(((sample?.st ?? 0) / 100) * 0.42, -0.45, 0.45);
    const isBraking = (sample?.br ?? 0) >= 15;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(headingRad);

    // Alone esterno colore traccia (per distinguere subito 2 auto identiche dello stesso team)
    ctx.save();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.1;
    ctx.shadowColor = accentColor;
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.ellipse(0, 0, len * 0.62, wid * 0.72, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Ombra a terra
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.ellipse(-1, 2, len * 0.56, wid * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    const wheelL = len * 0.16;
    const wheelW = wid * 0.22;
    const drawWheel = (wx, wy, rot = 0) => {
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(rot);
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.roundRect(-wheelL * 0.5, -wheelW * 0.5, wheelL, wheelW, wheelW * 0.22);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    if (isClosed) {
      // Sagoma GT3 / WEC coperta
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = '#0b101b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-len * 0.5, -wid * 0.48, len, wid * 0.96, wid * 0.28);
      ctx.fill();
      ctx.stroke();

      // Parabrezza / abitacolo
      ctx.fillStyle = '#0e1726';
      ctx.beginPath();
      ctx.roundRect(-len * 0.18, -wid * 0.34, len * 0.44, wid * 0.68, wid * 0.18);
      ctx.fill();

      // Alettone posteriore
      ctx.fillStyle = accentColor;
      ctx.fillRect(-len * 0.54, -wid * 0.5, len * 0.12, wid);

      // Fari anteriori
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(len * 0.42, -wid * 0.36, len * 0.08, wid * 0.2);
      ctx.fillRect(len * 0.42, wid * 0.16, len * 0.08, wid * 0.2);
    } else {
      // Ruote scoperte Formula 1 (anteriori sterzanti!)
      drawWheel(-len * 0.32, -wid * 0.44, 0);
      drawWheel(-len * 0.32, wid * 0.44, 0);
      drawWheel(len * 0.28, -wid * 0.44, steerRad);
      drawWheel(len * 0.28, wid * 0.44, steerRad);

      // Scocca / sidepods
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = '#0b101b';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(len * 0.5, 0);
      ctx.lineTo(len * 0.28, wid * 0.12);
      ctx.lineTo(len * 0.12, wid * 0.32);
      ctx.lineTo(-len * 0.3, wid * 0.3);
      ctx.lineTo(-len * 0.44, wid * 0.15);
      ctx.lineTo(-len * 0.44, -wid * 0.15);
      ctx.lineTo(-len * 0.3, -wid * 0.3);
      ctx.lineTo(len * 0.12, -wid * 0.32);
      ctx.lineTo(len * 0.28, -wid * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Alettone anteriore
      ctx.fillStyle = '#111827';
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 0.8;
      ctx.fillRect(len * 0.4, -wid * 0.48, len * 0.11, wid * 0.96);
      ctx.strokeRect(len * 0.4, -wid * 0.48, len * 0.11, wid * 0.96);

      // Alettone posteriore
      ctx.fillStyle = accentColor;
      ctx.fillRect(-len * 0.5, -wid * 0.32, len * 0.1, wid * 0.64);

      // Abitacolo / casco
      ctx.fillStyle = '#0b1220';
      ctx.beginPath();
      ctx.ellipse(-len * 0.04, 0, len * 0.14, wid * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(-len * 0.05, 0, wid * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Luce posteriore frenata (LED rosso acceso)
    if (isBraking) {
      ctx.save();
      ctx.fillStyle = '#ff2a2a';
      ctx.shadowColor = '#ff2a2a';
      ctx.shadowBlur = 10;
      ctx.fillRect(-len * 0.53, -wid * 0.12, len * 0.07, wid * 0.24);
      ctx.restore();
    }

    ctx.restore();
  }

  renderFrame() {
    if (!this.canvas || !this.ctx || !this.canvasWrap) return;
    const visible = this.getVisibleEntries();
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const wrapW = Math.max(320, Math.floor(this.canvasWrap.clientWidth || 720));
    const wrapH = this.cameraMode === 'full' ? 360 : 390;

    if (
      this.canvas.width !== Math.floor(wrapW * dpr) ||
      this.canvas.height !== Math.floor(wrapH * dpr)
    ) {
      this.canvas.width = Math.floor(wrapW * dpr);
      this.canvas.height = Math.floor(wrapH * dpr);
      this.canvas.style.width = `${wrapW}px`;
      this.canvas.style.height = `${wrapH}px`;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, wrapW, wrapH);

    // Sfondo stile vista aerea/broadcast
    ctx.fillStyle = '#0c1522';
    ctx.fillRect(0, 0, wrapW, wrapH);

    // Griglia sottile di riferimento
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;
    const gridStep = 40;
    ctx.beginPath();
    for (let x = 0; x < wrapW; x += gridStep) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, wrapH);
    }
    for (let y = 0; y < wrapH; y += gridStep) {
      ctx.moveTo(0, y);
      ctx.lineTo(wrapW, y);
    }
    ctx.stroke();

    if (visible.length === 0) {
      ctx.restore();
      return;
    }

    const ts = this.trackSurface;
    const states = this._sampleCarStates();
    const followState = states.find((s) => s.entry.id === this.followEntryId) || states[0];

    // Bounding box completo della pista
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    const expand = (x, z) => {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    };
    if (ts?.samples?.length >= 4) {
      const step = Math.max(1, Math.floor(ts.samples.length / 400));
      for (let i = 0; i < ts.samples.length; i += step) {
        expand(ts.samples[i].x, ts.samples[i].z);
      }
    } else {
      for (const entry of visible) {
        const s = entry.lap.samples;
        for (let i = 0; i < s.x.length; i += 2) {
          if (s.x[i] !== 0 || s.z[i] !== 0) expand(s.x[i], s.z[i]);
        }
      }
    }
    if (!Number.isFinite(minX) || maxX - minX < 1 || maxZ - minZ < 1) {
      ctx.restore();
      return;
    }

    const pad = 34;
    const baseScale = Math.min((wrapW - pad * 2) / (maxX - minX), (wrapH - pad * 2) / (maxZ - minZ));
    const scale =
      this.cameraMode === 'follow'
        ? baseScale * clamp(this.followZoom, 2.0, 14.0)
        : baseScale;

    let targetX = (minX + maxX) * 0.5;
    let targetZ = (minZ + maxZ) * 0.5;
    if (this.cameraMode === 'follow' && followState?.sample) {
      targetX = followState.sample.x;
      targetZ = followState.sample.z;
    }
    if (!this._camInit || !this.isPlaying || this.cameraMode === 'full') {
      this._camX = targetX;
      this._camZ = targetZ;
      this._camInit = true;
    } else {
      // Smooth follow damping per una ripresa fluida tipo elicottero
      this._camX += (targetX - this._camX) * 0.24;
      this._camZ += (targetZ - this._camZ) * 0.24;
    }

    const toScreen = (x, z) => ({
      sx: wrapW * 0.5 + (x - this._camX) * scale,
      sy: wrapH * 0.5 + (z - this._camZ) * scale,
    });

    // 1) Tracciato realistico (asfalto, via di fuga morbida, linee bianche, cordoli reali)
    if (ts?.samples?.length >= 4) {
      const samples = ts.samples;
      const n = samples.length;
      const kerbW = ts.kerbWidth ?? 1.4;
      const kerbPalette =
        REPLAY_KERB_PALETTES[this.trackDef?.kerbStyle] || REPLAY_KERB_PALETTES.standard;
      const viewPad = 80;
      const inView = (s) => {
        const pt = toScreen(s.x, s.z);
        return pt.sx >= -viewPad && pt.sx <= wrapW + viewPad && pt.sy >= -viewPad && pt.sy <= wrapH + viewPad;
      };

      if (this.cameraMode === 'follow' || scale >= 0.45) {
        // Fascia run-off morbida attorno al circuito
        for (let i = 0; i < n; i++) {
          const a = samples[i];
          const b = samples[(i + 1) % n];
          if (!inView(a) && !inView(b)) continue;
          const rA = (a.halfWidth ?? ts.halfTrackWidth ?? 7.0) + kerbW + 5.5;
          const rB = (b.halfWidth ?? ts.halfTrackWidth ?? 7.0) + kerbW + 5.5;
          const al = toScreen(a.x + a.nx * rA, a.z + a.nz * rA);
          const ar = toScreen(a.x - a.nx * rA, a.z - a.nz * rA);
          const bl = toScreen(b.x + b.nx * rB, b.z + b.nz * rB);
          const br = toScreen(b.x - b.nx * rB, b.z - b.nz * rB);
          ctx.fillStyle = '#15261e';
          ctx.beginPath();
          ctx.moveTo(al.sx, al.sy);
          ctx.lineTo(bl.sx, bl.sy);
          ctx.lineTo(br.sx, br.sy);
          ctx.lineTo(ar.sx, ar.sy);
          ctx.closePath();
          ctx.fill();
        }

        // Asfalto 1:1 + linee bianche + cordoli
        for (let i = 0; i < n; i++) {
          const a = samples[i];
          const b = samples[(i + 1) % n];
          if (!inView(a) && !inView(b)) continue;
          const hwA = a.halfWidth ?? ts.halfTrackWidth ?? 7.0;
          const hwB = b.halfWidth ?? ts.halfTrackWidth ?? 7.0;
          const al = toScreen(a.x + a.nx * hwA, a.z + a.nz * hwA);
          const ar = toScreen(a.x - a.nx * hwA, a.z - a.nz * hwA);
          const bl = toScreen(b.x + b.nx * hwB, b.z + b.nz * hwB);
          const br = toScreen(b.x - b.nx * hwB, b.z - b.nz * hwB);

          ctx.fillStyle = '#252c38';
          ctx.beginPath();
          ctx.moveTo(al.sx, al.sy);
          ctx.lineTo(bl.sx, bl.sy);
          ctx.lineTo(br.sx, br.sy);
          ctx.lineTo(ar.sx, ar.sy);
          ctx.closePath();
          ctx.fill();

          // Linee bianche track limits
          ctx.strokeStyle = 'rgba(241, 245, 249, 0.8)';
          ctx.lineWidth = Math.max(0.9, 0.2 * scale);
          ctx.beginPath();
          ctx.moveTo(al.sx, al.sy);
          ctx.lineTo(bl.sx, bl.sy);
          ctx.moveTo(ar.sx, ar.sy);
          ctx.lineTo(br.sx, br.sy);
          ctx.stroke();

          // Cordoli reali
          if (a.leftHasKerb || a.rightHasKerb) {
            const colorIdx = Math.floor((a.distance || i) / 2.4) % kerbPalette.length;
            ctx.fillStyle = kerbPalette[colorIdx];
            if (a.leftHasKerb) {
              const koA = toScreen(a.x + a.nx * (hwA + kerbW), a.z + a.nz * (hwA + kerbW));
              const koB = toScreen(b.x + b.nx * (hwB + kerbW), b.z + b.nz * (hwB + kerbW));
              ctx.beginPath();
              ctx.moveTo(al.sx, al.sy);
              ctx.lineTo(bl.sx, bl.sy);
              ctx.lineTo(koB.sx, koB.sy);
              ctx.lineTo(koA.sx, koA.sy);
              ctx.closePath();
              ctx.fill();
            }
            if (a.rightHasKerb) {
              const koA = toScreen(a.x - a.nx * (hwA + kerbW), a.z - a.nz * (hwA + kerbW));
              const koB = toScreen(b.x - b.nx * (hwB + kerbW), b.z - b.nz * (hwB + kerbW));
              ctx.beginPath();
              ctx.moveTo(ar.sx, ar.sy);
              ctx.lineTo(br.sx, br.sy);
              ctx.lineTo(koB.sx, koB.sy);
              ctx.lineTo(koA.sx, koA.sy);
              ctx.closePath();
              ctx.fill();
            }
          }
        }
      } else {
        // Vista pista intera compatta
        const step = Math.max(1, Math.floor(n / 420));
        ctx.strokeStyle = '#2b3446';
        ctx.lineWidth = Math.max(6, Math.min(14, (ts.halfTrackWidth ?? 7) * 2 * scale * 1.4));
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < n; i += step) {
          const p = toScreen(samples[i].x, samples[i].z);
          if (i === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        }
        ctx.closePath();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Linea traguardo a scacchi
      const s0 = samples[0];
      const hw0 = s0.halfWidth ?? ts.halfTrackWidth ?? 7.0;
      const fl = toScreen(s0.x + s0.nx * hw0, s0.z + s0.nz * hw0);
      const fr = toScreen(s0.x - s0.nx * hw0, s0.z - s0.nz * hw0);
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(fl.sx, fl.sy);
      ctx.lineTo(fr.sx, fr.sy);
      ctx.stroke();
      ctx.restore();

      // Cartelli staccata FIA 50/100/150/200m (solo in Segui Auto ravvicinato)
      if (this.cameraMode === 'follow' && scale >= 0.9 && this.brakingBoards.length > 0) {
        ctx.save();
        ctx.font = '800 9.5px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const totalLen = Math.max(1, ts.totalLength || 1);
        const nS = samples.length;
        for (const bd of this.brakingBoards) {
          const sp = toScreen(bd.x, bd.z);
          if (sp.sx < -48 || sp.sx > wrapW + 48 || sp.sy < -48 || sp.sy > wrapH + 48) continue;
          const distVal = bd.distanceMeters ?? bd.distanceM ?? bd.label ?? '';
          if (distVal === '') continue;

          const sIdx = Math.floor(((((bd.arcDistance || 0) % totalLen) + totalLen) % totalLen) / totalLen * nS) % nS;
          const s = samples[sIdx];
          const side = bd.sideSign || 1;
          let labelX = sp.sx;
          let labelY = sp.sy;

          if (s) {
            const hw = s.halfWidth ?? ts.halfTrackWidth ?? 7.0;
            const edgeL = toScreen(s.x + s.nx * hw, s.z + s.nz * hw);
            const edgeR = toScreen(s.x - s.nx * hw, s.z - s.nz * hw);
            const edgeSame = side > 0 ? edgeL : edgeR;

            ctx.save();
            ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
            ctx.lineWidth = 1.3;
            ctx.setLineDash([3, 2]);
            ctx.beginPath();
            ctx.moveTo(edgeL.sx, edgeL.sy);
            ctx.lineTo(edgeR.sx, edgeR.sy);
            ctx.stroke();
            ctx.restore();

            const edgeToBoardX = sp.sx - edgeSame.sx;
            const edgeToBoardY = sp.sy - edgeSame.sy;
            const edgeToBoardLen = Math.hypot(edgeToBoardX, edgeToBoardY);
            const nxScr = s.nx * side * scale;
            const nyScr = s.nz * side * scale;
            const nLen = Math.max(1e-4, Math.hypot(nxScr, nyScr));
            const ux = edgeToBoardLen > 1 ? edgeToBoardX / edgeToBoardLen : nxScr / nLen;
            const uy = edgeToBoardLen > 1 ? edgeToBoardY / edgeToBoardLen : nyScr / nLen;
            const targetOffset = Math.max(24, (kerbW + 3.0) * scale + 14);
            if (edgeToBoardLen < targetOffset) {
              labelX = edgeSame.sx + ux * targetOffset;
              labelY = edgeSame.sy + uy * targetOffset;
            }

            ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(edgeSame.sx, edgeSame.sy);
            ctx.lineTo(labelX, labelY);
            ctx.stroke();

            ctx.fillStyle = '#facc15';
            ctx.beginPath();
            ctx.arc(edgeSame.sx, edgeSame.sy, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }

          const label = String(distVal);
          const pw = label.length >= 3 ? 28 : 22;
          const ph = 15;
          ctx.fillStyle = '#f8fafc';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(labelX - pw * 0.5, labelY - ph * 0.5, pw, ph, 2.5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(labelX - pw * 0.5 + 1, labelY - ph * 0.5 + 1, pw - 2, 2.6);
          ctx.fillStyle = '#0f172a';
          ctx.fillText(label, labelX, labelY + 1.5);
        }
        ctx.restore();
      }
    }

    // 2) Traiettorie complete (leggere) + scia gas/freno dietro ogni vettura
    for (const { entry, sample } of states) {
      const s = entry.lap.samples;
      if (!s || s.x.length < 2) continue;

      // Linea fantasma intero giro
      ctx.save();
      ctx.strokeStyle = entry.color;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = this.cameraMode === 'follow' ? 1.5 : 1.1;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < s.x.length; i++) {
        const pt = toScreen(s.x[i], s.z[i]);
        if (!started) {
          ctx.moveTo(pt.sx, pt.sy);
          started = true;
        } else {
          ctx.lineTo(pt.sx, pt.sy);
        }
      }
      ctx.stroke();
      ctx.restore();

      // Scia colorata gas (verde) / rilascio (giallo) / freno (rosso) sugli ultimi ~16% del giro
      if (sample) {
        const curD = sample.d;
        const tailSpan = this.cameraMode === 'follow' ? 0.14 : 0.2;
        const tailStart = Math.max(0, curD - tailSpan);
        let prevPt = null;
        for (let i = 0; i < s.d.length; i++) {
          const d = s.d[i];
          if (d < tailStart || d > curD) continue;
          const pt = toScreen(s.x[i], s.z[i]);
          if (prevPt) {
            const age = clamp((d - tailStart) / Math.max(0.001, curD - tailStart), 0, 1);
            const br = s.br?.[i] ?? 0;
            const th = s.th?.[i] ?? 0;
            const segColor = br >= 15 ? '#ef4444' : th >= 70 ? '#22c55e' : '#facc15';
            ctx.strokeStyle = segColor;
            ctx.globalAlpha = 0.25 + age * 0.65;
            ctx.lineWidth = this.cameraMode === 'follow' ? 3.2 : 2.3;
            ctx.beginPath();
            ctx.moveTo(prevPt.sx, prevPt.sy);
            ctx.lineTo(pt.sx, pt.sy);
            ctx.stroke();
          }
          prevPt = pt;
        }
        ctx.globalAlpha = 1;
      }
    }

    // 3) Sagome vetture + HUD pill sopra ogni vettura
    const labelBoxes = [];
    for (const { entry, isRef, sample, deltaSec } of states) {
      if (!sample) continue;
      const pt = toScreen(sample.x, sample.z);
      if (pt.sx < -40 || pt.sx > wrapW + 40 || pt.sy < -40 || pt.sy > wrapH + 40) continue;

      const heading = this._estimateHeadingAt(entry, sample);
      this._drawCarSprite(ctx, pt.sx, pt.sy, heading, scale, entry, sample);

      // Badge sopra l'auto (con anti-sovrapposizione verticale)
      const code = entry.lap?.driverCode || 'PIL';
      const spd = `${Math.round(sample.v || 0)} km/h`;
      const deltaTxt =
        !isRef && deltaSec !== null ? ` ${formatDeltaTime(deltaSec)}` : isRef ? ' RIF' : '';
      const text = `${code} • ${spd}${deltaTxt}`;
      ctx.font = '700 10.5px ui-monospace, SFMono-Regular, monospace';
      const tw = ctx.measureText(text).width;
      const bw = tw + 14;
      const bh = 18;
      let bx = clamp(pt.sx - bw * 0.5, 6, wrapW - bw - 6);
      let by = pt.sy - 28;
      if (by < 8) by = pt.sy + 14;
      for (const prev of labelBoxes) {
        if (Math.abs(bx - prev.x) < (bw + prev.w) * 0.52 && Math.abs(by - prev.y) < bh + 3) {
          by = prev.y - bh - 4;
          if (by < 8) by = prev.y + bh + 6;
        }
      }
      labelBoxes.push({ x: bx, y: by, w: bw, h: bh });

      ctx.fillStyle = 'rgba(7, 11, 20, 0.9)';
      ctx.strokeStyle = entry.color;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + 7, by + bh * 0.5 + 0.5);
    }

    // 4) Barra di scala metrica + bussola compatta in basso a destra
    const barM = pickScaleBarMeters(scale);
    const barPx = barM * scale;
    if (barPx >= 24 && barPx <= 160) {
      const x2 = wrapW - 14;
      const x1 = x2 - barPx;
      const y = wrapH - 16;
      ctx.fillStyle = 'rgba(7, 11, 20, 0.78)';
      ctx.beginPath();
      ctx.roundRect(x1 - 8, y - 16, barPx + 16, 22, 5);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
      ctx.moveTo(x1, y - 4);
      ctx.lineTo(x1, y + 2);
      ctx.moveTo(x2, y - 4);
      ctx.lineTo(x2, y + 2);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 9.5px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${barM} m`, (x1 + x2) * 0.5, y - 8);
    }

    // Badge modalità in alto a sinistra
    ctx.fillStyle = 'rgba(7, 11, 20, 0.8)';
    ctx.beginPath();
    ctx.roundRect(10, 10, 196, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const camLbl = this.cameraMode === 'follow' ? 'SEGUI AUTO' : 'PISTA INTERA';
    const syncLbl = this.syncMode === 'time' ? 'TEMPO REALE' : 'STESSA POS.';
    ctx.fillText(`${camLbl} • ${syncLbl}`, 18, 21);

    ctx.restore();
  }
}

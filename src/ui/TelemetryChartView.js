/**
 * Motore Grafico Telemetria F1 Interattivo (Canvas 2D HiDPI + Minimappa Circuito Sincronizzata):
 * - Supporta da 1 a 6+ telemetrie contemporaneamente.
 * - Toggle individuali per canale: Acceleratore, Freno, Sterzo, Velocità, Marcia/RPM, Delta.
 * - Doppio Layout commutabile:
 *   1) 'stacked' (Pannelli Impilati Sincronizzati): un grafico per ogni canale attivo, colore per giro.
 *   2) 'overlay' (Sovrapponi Input Acc/Fre/Ste): sovrappone Acceleratore (verde), Freno (rosso) e
 *      Sterzo (ciano) nello stesso riquadro, distinguendo i diversi giri per stile di tratto
 *      (continua, tratteggiata, puntinata, tratto-punto) + spessore.
 * - Cursore sincronizzato su tutti i grafici + lettura live + posizione vetture sulla minimappa.
 * - Zoom con rotellina, drag-to-zoom su qualsiasi curva, e preset rapidi Intero / S1 / S2 / S3.
 */

import { formatDeltaTime, formatLapTime, formatSectorTime } from '../race/TimingSystem.js';
import { getTrackById } from '../tracks/calendar2026/index.js';
import {
  getMicroSectorIndex,
  getTrackMicroSectorLayout,
} from '../race/MicroSectors.js';
import {
  computeDeltaSeries,
  computeLapSummaryStats,
  interpolateSampleAtProgress,
} from '../telemetry/TelemetryFormat.js';

export const LAP_PALETTE = Object.freeze([
  '#38bdf8', // Ciano elettrico
  '#ff3b30', // Rosso Ferrari
  '#facc15', // Giallo oro
  '#e879f9', // Magenta neon
  '#22c55e', // Verde smeraldo
  '#fb923c', // Arancio papaya
]);

export const LAP_DASH_STYLES = Object.freeze([
  { dash: [], label: 'Linea continua', cssPreview: 'solid' },
  { dash: [10, 5], label: 'Tratteggio lungo', cssPreview: 'dashed' },
  { dash: [3, 4], label: 'Puntinato', cssPreview: 'dotted' },
  { dash: [12, 4, 2, 4], label: 'Tratto-punto', cssPreview: 'dashdot' },
  { dash: [6, 3, 2, 3, 2, 3], label: 'Doppio punto', cssPreview: 'dashed' },
  { dash: [16, 4], label: 'Tratto largo', cssPreview: 'dashed' },
]);

export const OVERLAY_CHANNEL_COLORS = Object.freeze({
  throttle: '#22c55e', // Verde
  brake: '#ef4444', // Rosso
  steer: '#38bdf8', // Ciano/Blu
});

const CHANNEL_DEFS = Object.freeze([
  { key: 'speed', label: 'Velocità', unit: 'km/h', accent: '#38bdf8' },
  { key: 'throttle', label: 'Acceleratore', unit: '%', accent: '#22c55e' },
  { key: 'brake', label: 'Freno', unit: '%', accent: '#ef4444' },
  { key: 'steer', label: 'Sterzo', unit: '%', accent: '#a855f7' },
  { key: 'gear', label: 'Marcia / RPM', unit: '', accent: '#f59e0b' },
  { key: 'delta', label: 'Delta', unit: 's', accent: '#facc15' },
]);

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

export class TelemetryChartView {
  /**
   * @param {HTMLElement} containerEl
   * @param {object} [options]
   */
  constructor(containerEl, options = {}) {
    this.container = containerEl;
    this.compact = Boolean(options.compact);
    this.showStatsTable = options.showStatsTable !== false;

    /** @type {Array<{ id: string, lap: object, color: string, dashIdx: number, visible: boolean, label: string }>} */
    this.entries = [];
    this.referenceIndex = 0;

    this.layoutMode = options.defaultLayout === 'overlay' ? 'overlay' : 'stacked';
    this.channels = {
      speed: options.defaultChannels?.speed ?? true,
      throttle: options.defaultChannels?.throttle ?? true,
      brake: options.defaultChannels?.brake ?? true,
      steer: options.defaultChannels?.steer ?? true,
      gear: options.defaultChannels?.gear ?? !this.compact,
      delta: options.defaultChannels?.delta ?? true,
    };

    this.zoomStart = 0;
    this.zoomEnd = 1;
    this.minimapZoom = 1.0;
    this.hoverProgress = null; // 0..1 or null
    this._dragStartX = null;
    this._dragCurrentX = null;
    this._plotRect = { left: 54, right: 16, top: 8, bottom: 24, width: 400 };
    this._deltaCache = new Map();
    this._resizeObserver = null;

    this._buildDom();
    this._bindEvents();
  }

  _buildDom() {
    if (!this.container) return;
    this.container.classList.add('f1-tel-view');
    if (this.compact) this.container.classList.add('is-compact');

    this.container.innerHTML = `
      <div class="f1-tel-toolbar">
        <div class="f1-tel-channels-group" role="group" aria-label="Canali telemetria">
          ${CHANNEL_DEFS.map(
            (ch) => `
            <button type="button" class="f1-tel-chip ${this.channels[ch.key] ? 'is-active' : ''}" data-tel-channel="${ch.key}" style="--ch-accent:${ch.accent}">
              <span class="f1-tel-chip-dot"></span>
              <span>${ch.label}</span>
            </button>
          `
          ).join('')}
        </div>

        <div class="f1-tel-tools-right">
          <div class="f1-tel-presets" role="group" aria-label="Preset canali">
            <button type="button" class="f1-tel-mini-btn" data-tel-preset="all">Tutti</button>
            <button type="button" class="f1-tel-mini-btn" data-tel-preset="inputs">Acc/Fre/Ste</button>
            <button type="button" class="f1-tel-mini-btn" data-tel-preset="pedals">Gas &amp; Freno</button>
          </div>
          <div class="f1-tel-layout-toggle" role="group" aria-label="Disposizione grafici">
            <button type="button" class="f1-tel-layout-btn ${this.layoutMode === 'stacked' ? 'is-active' : ''}" data-tel-layout="stacked" title="Un pannello sincronizzato per ogni canale">Impilati</button>
            <button type="button" class="f1-tel-layout-btn ${this.layoutMode === 'overlay' ? 'is-active' : ''}" data-tel-layout="overlay" title="Sovrapponi Acceleratore, Freno e Sterzo nello stesso grafico">Sovrapponi Input</button>
          </div>
        </div>
      </div>

      <div class="f1-tel-zoombar">
        <div class="f1-tel-zoom-btns">
          <span class="f1-tel-zoom-lbl">Zoom:</span>
          <button type="button" class="f1-tel-mini-btn is-active" data-tel-zoom="full">Intero Giro</button>
          <button type="button" class="f1-tel-mini-btn" data-tel-zoom="s1">S1</button>
          <button type="button" class="f1-tel-mini-btn" data-tel-zoom="s2">S2</button>
          <button type="button" class="f1-tel-mini-btn" data-tel-zoom="s3">S3</button>
          <span class="f1-tel-zoom-hint">Rotellina o trascina sul grafico per zoomare</span>
        </div>
        <div class="f1-tel-legend-strip" data-tel-legend></div>
      </div>

      <div class="f1-tel-workspace">
        <div class="f1-tel-canvas-col">
          <div class="f1-tel-canvas-wrap">
            <canvas class="f1-tel-main-canvas"></canvas>
            <div class="f1-tel-empty-state" data-tel-empty>
              <span>Nessuna telemetria caricata. Seleziona un giro dalla libreria, dalla Top 20 o importa un file <code>.f1tel.json</code>.</span>
            </div>
          </div>
        </div>

        <aside class="f1-tel-side-col">
          <div class="f1-tel-minimap-card">
            <div class="f1-tel-side-head">
              <span>MINIMAPPA LIVE</span>
              <span data-tel-cursor-dist class="f1-tel-cursor-dist">0 m (0.0%)</span>
            </div>
            <div class="f1-tel-mm-zoom-row">
              <button type="button" class="f1-tel-mm-btn" data-tel-mm-zoom="out" title="Zoom - minimappa">−</button>
              <span class="f1-tel-mm-val" data-tel-mm-val>1.0×</span>
              <button type="button" class="f1-tel-mm-btn" data-tel-mm-zoom="in" title="Zoom + minimappa">+</button>
              <button type="button" class="f1-tel-mm-btn" data-tel-mm-zoom="reset" title="Reset zoom minimappa">↺</button>
            </div>
            <canvas class="f1-tel-minimap-canvas" width="240" height="190"></canvas>
          </div>
          <div class="f1-tel-readout-card">
            <div class="f1-tel-side-head">
              <span>VALORI AL CURSORE</span>
              <span data-tel-cursor-sector class="f1-tel-cursor-sec">S1</span>
            </div>
            <div class="f1-tel-readout-list" data-tel-readout></div>
          </div>
        </aside>
      </div>

      <div class="f1-tel-stats-wrap" data-tel-stats-wrap style="${this.showStatsTable ? '' : 'display:none;'}"></div>
    `;

    this.mainCanvas = this.container.querySelector('.f1-tel-main-canvas');
    this.mainCtx = this.mainCanvas?.getContext('2d');
    this.canvasWrap = this.container.querySelector('.f1-tel-canvas-wrap');
    this.emptyEl = this.container.querySelector('[data-tel-empty]');
    this.minimapCanvas = this.container.querySelector('.f1-tel-minimap-canvas');
    this.minimapCtx = this.minimapCanvas?.getContext('2d');
    this.minimapZoomValEl = this.container.querySelector('[data-tel-mm-val]');
    this.legendEl = this.container.querySelector('[data-tel-legend]');
    this.cursorDistEl = this.container.querySelector('[data-tel-cursor-dist]');
    this.cursorSectorEl = this.container.querySelector('[data-tel-cursor-sector]');
    this.readoutEl = this.container.querySelector('[data-tel-readout]');
    this.statsWrapEl = this.container.querySelector('[data-tel-stats-wrap]');
  }

  _bindEvents() {
    if (!this.container) return;

    this.container.addEventListener('click', (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;

      const chBtn = target.closest('[data-tel-channel]');
      if (chBtn) {
        const key = chBtn.getAttribute('data-tel-channel');
        if (key in this.channels) {
          this.channels[key] = !this.channels[key];
          // Assicura che resti almeno un canale attivo
          const anyOn = Object.values(this.channels).some(Boolean);
          if (!anyOn) this.channels[key] = true;
          this._syncControlStates();
          this.render();
        }
        return;
      }

      const presetBtn = target.closest('[data-tel-preset]');
      if (presetBtn) {
        const preset = presetBtn.getAttribute('data-tel-preset');
        if (preset === 'all') {
          this.channels = { speed: true, throttle: true, brake: true, steer: true, gear: true, delta: true };
        } else if (preset === 'inputs') {
          this.channels = { speed: false, throttle: true, brake: true, steer: true, gear: false, delta: false };
        } else if (preset === 'pedals') {
          this.channels = { speed: false, throttle: true, brake: true, steer: false, gear: false, delta: false };
        }
        this._syncControlStates();
        this.render();
        return;
      }

      const layoutBtn = target.closest('[data-tel-layout]');
      if (layoutBtn) {
        const nextLayout = layoutBtn.getAttribute('data-tel-layout');
        if (nextLayout === 'stacked' || nextLayout === 'overlay') {
          this.layoutMode = nextLayout;
          this._syncControlStates();
          this.render();
        }
        return;
      }

      const mmZoomBtn = target.closest('[data-tel-mm-zoom]');
      if (mmZoomBtn) {
        const act = mmZoomBtn.getAttribute('data-tel-mm-zoom');
        if (act === 'in') {
          this.minimapZoom = clamp(Math.round(this.minimapZoom * 1.4 * 10) / 10, 1.0, 8.0);
        } else if (act === 'out') {
          this.minimapZoom = clamp(Math.round((this.minimapZoom / 1.4) * 10) / 10, 1.0, 8.0);
        } else {
          this.minimapZoom = 1.0;
        }
        if (this.minimapZoomValEl) {
          this.minimapZoomValEl.textContent = `${this.minimapZoom.toFixed(1)}×`;
        }
        this._renderMinimapAndReadout(
          this.hoverProgress !== null ? this.hoverProgress : (this.zoomStart + this.zoomEnd) * 0.5
        );
        return;
      }

      const zoomBtn = target.closest('[data-tel-zoom]');
      if (zoomBtn) {
        const mode = zoomBtn.getAttribute('data-tel-zoom');
        const splits = this._getSectorSplits();
        if (mode === 'full') {
          this.setZoomRange(0, 1);
        } else if (mode === 's1') {
          this.setZoomRange(0, splits[0]);
        } else if (mode === 's2') {
          this.setZoomRange(splits[0], splits[1]);
        } else if (mode === 's3') {
          this.setZoomRange(splits[1], 1);
        }
      }
    });

    if (this.mainCanvas) {
      const clientXToProgress = (clientX) => {
        const rect = this.mainCanvas.getBoundingClientRect();
        const x = clientX - rect.left;
        const frac = clamp((x - this._plotRect.left) / Math.max(1, this._plotRect.width), 0, 1);
        return this.zoomStart + frac * (this.zoomEnd - this.zoomStart);
      };

      this.mainCanvas.addEventListener('mousemove', (e) => {
        if (this.getVisibleEntries().length === 0) return;
        const rect = this.mainCanvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        this.hoverProgress = clientXToProgress(e.clientX);
        if (this._dragStartX !== null) {
          this._dragCurrentX = clamp(x, this._plotRect.left, this._plotRect.left + this._plotRect.width);
        }
        this.render();
      });

      this.mainCanvas.addEventListener('mouseleave', () => {
        if (this._dragStartX !== null) {
          this._dragStartX = null;
          this._dragCurrentX = null;
        }
        this.hoverProgress = null;
        this.render();
      });

      this.mainCanvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || this.getVisibleEntries().length === 0) return;
        const rect = this.mainCanvas.getBoundingClientRect();
        const x = clamp(e.clientX - rect.left, this._plotRect.left, this._plotRect.left + this._plotRect.width);
        this._dragStartX = x;
        this._dragCurrentX = x;
      });

      window.addEventListener('mouseup', () => {
        if (this._dragStartX === null || this._dragCurrentX === null) return;
        const x0 = Math.min(this._dragStartX, this._dragCurrentX);
        const x1 = Math.max(this._dragStartX, this._dragCurrentX);
        this._dragStartX = null;
        this._dragCurrentX = null;

        if (x1 - x0 >= 18) {
          const span = this.zoomEnd - this.zoomStart;
          const nextStart =
            this.zoomStart + ((x0 - this._plotRect.left) / Math.max(1, this._plotRect.width)) * span;
          const nextEnd =
            this.zoomStart + ((x1 - this._plotRect.left) / Math.max(1, this._plotRect.width)) * span;
          this.setZoomRange(nextStart, nextEnd);
        } else {
          this.render();
        }
      });

      this.mainCanvas.addEventListener(
        'wheel',
        (e) => {
          if (this.getVisibleEntries().length === 0) return;
          e.preventDefault();
          const anchor = clientXToProgress(e.clientX);
          const span = this.zoomEnd - this.zoomStart;
          const factor = e.deltaY > 0 ? 1.25 : 0.78;
          const nextSpan = clamp(span * factor, 0.03, 1.0);
          const relAnchor = (anchor - this.zoomStart) / Math.max(1e-6, span);
          let nextStart = anchor - relAnchor * nextSpan;
          let nextEnd = nextStart + nextSpan;
          if (nextStart < 0) {
            nextEnd -= nextStart;
            nextStart = 0;
          }
          if (nextEnd > 1) {
            nextStart -= nextEnd - 1;
            nextEnd = 1;
          }
          this.setZoomRange(clamp(nextStart, 0, 1), clamp(nextEnd, 0, 1));
        },
        { passive: false }
      );
    }

    if (this.minimapCanvas) {
      this.minimapCanvas.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.25 : 0.8;
          this.minimapZoom = clamp(Math.round(this.minimapZoom * factor * 10) / 10, 1.0, 8.0);
          if (this.minimapZoomValEl) {
            this.minimapZoomValEl.textContent = `${this.minimapZoom.toFixed(1)}×`;
          }
          this._renderMinimapAndReadout(
            this.hoverProgress !== null ? this.hoverProgress : (this.zoomStart + this.zoomEnd) * 0.5
          );
        },
        { passive: false }
      );
    }

    if (typeof ResizeObserver !== 'undefined' && this.canvasWrap) {
      this._resizeObserver = new ResizeObserver(() => {
        this.render();
      });
      this._resizeObserver.observe(this.canvasWrap);
    }
  }

  destroy() {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
  }

  setZoomRange(start, end) {
    const s = clamp(Math.min(start, end), 0, 0.97);
    const e = clamp(Math.max(start, end), s + 0.02, 1);
    this.zoomStart = s;
    this.zoomEnd = e;
    this._syncControlStates();
    this.render();
  }

  /**
   * Imposta la lista delle telemetrie da visualizzare/confrontare.
   * @param {Array<object>} lapsOrEntries - Array di oggetti TelemetryLap o `{ lap, color, visible, label }`
   * @param {{ referenceIndex?: number, resetZoom?: boolean }} [options]
   */
  setLaps(lapsOrEntries = [], options = {}) {
    this._deltaCache.clear();
    this.entries = (Array.isArray(lapsOrEntries) ? lapsOrEntries : [])
      .map((item, idx) => {
        const lap = item?.lap ? item.lap : item;
        if (!lap || !lap.samples) return null;
        return {
          id: item?.id || lap.id || `slot_${idx}`,
          lap,
          color: item?.color || LAP_PALETTE[idx % LAP_PALETTE.length],
          dashIdx: item?.dashIdx ?? idx % LAP_DASH_STYLES.length,
          visible: item?.visible !== false,
          label:
            item?.label ||
            `${lap.driverCode || 'PIL'} • ${formatLapTime(lap.lapTimeSec)}`,
        };
      })
      .filter(Boolean);

    if (typeof options.referenceIndex === 'number') {
      this.referenceIndex = clamp(options.referenceIndex, 0, Math.max(0, this.entries.length - 1));
    } else if (this.referenceIndex >= this.entries.length) {
      this.referenceIndex = 0;
    }

    if (options.resetZoom !== false) {
      this.zoomStart = 0;
      this.zoomEnd = 1;
    }
    this.hoverProgress = null;
    this._syncControlStates();
    this.render();
  }

  getVisibleEntries() {
    return this.entries.filter((e) => e.visible && e.lap?.samples?.d?.length >= 2);
  }

  _getReferenceEntry() {
    const visible = this.getVisibleEntries();
    if (visible.length === 0) return null;
    const direct = this.entries[this.referenceIndex];
    if (direct && direct.visible) return direct;
    return visible[0];
  }

  _getSectorSplits() {
    const ref = this._getReferenceEntry();
    const splits = ref?.lap?.sectorSplits;
    if (Array.isArray(splits) && splits.length === 3 && splits[0] > 0 && splits[1] > splits[0] && splits[1] < 1) {
      return splits;
    }
    return [0.3333, 0.6666, 1.0];
  }

  _getDeltaSeries(refEntry, cmpEntry) {
    const key = `${refEntry.id}__${cmpEntry.id}`;
    if (this._deltaCache.has(key)) return this._deltaCache.get(key);
    const series = computeDeltaSeries(refEntry.lap, cmpEntry.lap, 260);
    this._deltaCache.set(key, series);
    return series;
  }

  _syncControlStates() {
    if (!this.container) return;
    const visibleCount = this.getVisibleEntries().length;

    this.container.querySelectorAll('[data-tel-channel]').forEach((btn) => {
      const key = btn.getAttribute('data-tel-channel');
      btn.classList.toggle('is-active', Boolean(this.channels[key]));
      if (key === 'delta') {
        btn.classList.toggle('is-muted', visibleCount < 2);
      }
    });

    this.container.querySelectorAll('[data-tel-layout]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-tel-layout') === this.layoutMode);
    });

    const isFull = this.zoomStart <= 0.001 && this.zoomEnd >= 0.999;
    this.container.querySelectorAll('[data-tel-zoom]').forEach((btn) => {
      const m = btn.getAttribute('data-tel-zoom');
      btn.classList.toggle('is-active', m === 'full' && isFull);
    });

    this._renderLegendStrip();
    this._renderStatsTable();
  }

  _renderLegendStrip() {
    if (!this.legendEl) return;
    const visible = this.getVisibleEntries();
    if (visible.length === 0) {
      this.legendEl.innerHTML = '';
      return;
    }

    if (this.layoutMode === 'overlay') {
      const chBadges = [];
      if (this.channels.throttle) {
        chBadges.push(
          `<span class="f1-tel-leg-pill"><i class="f1-tel-leg-swatch" style="background:${OVERLAY_CHANNEL_COLORS.throttle}"></i>Acceleratore</span>`
        );
      }
      if (this.channels.brake) {
        chBadges.push(
          `<span class="f1-tel-leg-pill"><i class="f1-tel-leg-swatch" style="background:${OVERLAY_CHANNEL_COLORS.brake}"></i>Freno</span>`
        );
      }
      if (this.channels.steer) {
        chBadges.push(
          `<span class="f1-tel-leg-pill"><i class="f1-tel-leg-swatch" style="background:${OVERLAY_CHANNEL_COLORS.steer}"></i>Sterzo</span>`
        );
      }
      const lapBadges = visible.map((entry, i) => {
        const dashInfo = LAP_DASH_STYLES[entry.dashIdx % LAP_DASH_STYLES.length];
        const borderStyle = dashInfo.cssPreview === 'dotted' ? 'dotted' : dashInfo.cssPreview === 'solid' ? 'solid' : 'dashed';
        return `<span class="f1-tel-leg-pill f1-tel-leg-lap"><i class="f1-tel-leg-line" style="border-top:2.5px ${borderStyle} ${entry.color}"></i>G${i + 1}: ${escapeHtml(entry.label)}</span>`;
      });
      this.legendEl.innerHTML = `${chBadges.join('')}${lapBadges.join('')}`;
      return;
    }

    this.legendEl.innerHTML = visible
      .map(
        (entry, i) => `
      <span class="f1-tel-leg-pill f1-tel-leg-lap">
        <i class="f1-tel-leg-swatch" style="background:${entry.color}"></i>
        <span>${i === 0 ? '★ ' : ''}${escapeHtml(entry.label)}</span>
      </span>`
      )
      .join('');
  }

  _renderStatsTable() {
    if (!this.statsWrapEl || !this.showStatsTable) return;
    const visible = this.getVisibleEntries();
    if (visible.length === 0) {
      this.statsWrapEl.innerHTML = '';
      return;
    }
    const ref = this._getReferenceEntry();

    const rowsHtml = visible
      .map((entry) => {
        const lap = entry.lap;
        const stats = computeLapSummaryStats(lap);
        const delta = ref && entry.id !== ref.id ? lap.lapTimeSec - ref.lap.lapTimeSec : null;
        const deltaText =
          delta === null
            ? '<span class="f1-tel-ref-tag">RIF</span>'
            : `<span class="${delta <= 0 ? 'f1-tel-delta-fast' : 'f1-tel-delta-slow'}">${formatDeltaTime(delta)}s</span>`;

        return `
          <tr>
            <td>
              <span class="f1-tel-row-dot" style="background:${entry.color}"></span>
              <strong>${escapeHtml(lap.driverName)}</strong>
              <span class="f1-tel-row-sub">${escapeHtml(lap.carName)} • ${escapeHtml(lap.compound)}</span>
            </td>
            <td class="f1-tel-mono"><strong>${formatLapTime(lap.lapTimeSec)}</strong></td>
            <td class="f1-tel-mono">${deltaText}</td>
            <td class="f1-tel-mono">${formatSectorTime(lap.sectors?.[0])}</td>
            <td class="f1-tel-mono">${formatSectorTime(lap.sectors?.[1])}</td>
            <td class="f1-tel-mono">${formatSectorTime(lap.sectors?.[2])}</td>
            <td class="f1-tel-mono">${stats.maxSpeedKmh.toFixed(0)} km/h</td>
            <td class="f1-tel-mono">${stats.fullThrottlePct.toFixed(0)}%</td>
            <td class="f1-tel-mono">${stats.brakingPct.toFixed(0)}%</td>
          </tr>
        `;
      })
      .join('');

    this.statsWrapEl.innerHTML = `
      <table class="f1-tel-stats-table">
        <thead>
          <tr>
            <th>Pilota / Vettura</th>
            <th>Tempo Giro</th>
            <th>Delta</th>
            <th>S1</th>
            <th>S2</th>
            <th>S3</th>
            <th>V.Max</th>
            <th>Full Gas</th>
            <th>Frenata</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }

  _buildActiveLanes() {
    const visible = this.getVisibleEntries();
    const lanes = [];

    if (this.layoutMode === 'overlay') {
      const hasInputOverlay = this.channels.throttle || this.channels.brake || this.channels.steer;
      if (this.channels.speed) {
        lanes.push({ id: 'speed', title: 'VELOCITÀ (km/h)', weight: 1.15 });
      }
      if (hasInputOverlay) {
        const activeNames = [];
        if (this.channels.throttle) activeNames.push('ACC');
        if (this.channels.brake) activeNames.push('FRENO');
        if (this.channels.steer) activeNames.push('STERZO');
        lanes.push({
          id: 'overlay_inputs',
          title: `INPUT SOVRAPPOSTI (${activeNames.join(' + ')})`,
          weight: 1.85,
        });
      }
      if (this.channels.gear) {
        lanes.push({ id: 'gear', title: 'MARCIA / RPM', weight: 0.85 });
      }
      if (this.channels.delta && visible.length >= 2) {
        lanes.push({ id: 'delta', title: 'DELTA TEMPO vs RIF (s)', weight: 0.9 });
      }
      return lanes;
    }

    // Modalità 'stacked' (Pannelli Impilati Sincronizzati)
    if (this.channels.speed) lanes.push({ id: 'speed', title: 'VELOCITÀ (km/h)', weight: 1.25 });
    if (this.channels.throttle) lanes.push({ id: 'throttle', title: 'ACCELERATORE (%)', weight: 0.95 });
    if (this.channels.brake) lanes.push({ id: 'brake', title: 'FRENO (%)', weight: 0.95 });
    if (this.channels.steer) lanes.push({ id: 'steer', title: 'STERZO (-100% SX / +100% DX)', weight: 1.0 });
    if (this.channels.gear) lanes.push({ id: 'gear', title: 'MARCIA / RPM', weight: 0.85 });
    if (this.channels.delta && visible.length >= 2) {
      lanes.push({ id: 'delta', title: 'DELTA TEMPO vs RIF (s)', weight: 0.95 });
    }
    return lanes;
  }

  render() {
    if (!this.mainCanvas || !this.mainCtx) return;
    const visible = this.getVisibleEntries();
    if (this.emptyEl) {
      this.emptyEl.style.display = visible.length === 0 ? 'flex' : 'none';
    }

    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const wrapW = Math.max(320, Math.floor(this.canvasWrap?.clientWidth || 680));
    const lanes = this._buildActiveLanes();
    const baseLaneH = this.compact ? 86 : 108;
    const totalWeight = lanes.reduce((acc, l) => acc + l.weight, 0) || 1;
    const desiredH = clamp(
      Math.round(totalWeight * baseLaneH + 34),
      this.compact ? 250 : 320,
      this.compact ? 540 : 680
    );

    if (
      this.mainCanvas.width !== Math.floor(wrapW * dpr) ||
      this.mainCanvas.height !== Math.floor(desiredH * dpr)
    ) {
      this.mainCanvas.width = Math.floor(wrapW * dpr);
      this.mainCanvas.height = Math.floor(desiredH * dpr);
      this.mainCanvas.style.width = `${wrapW}px`;
      this.mainCanvas.style.height = `${desiredH}px`;
    }

    const ctx = this.mainCtx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, wrapW, desiredH);

    // Background
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, wrapW, desiredH);

    if (visible.length === 0 || lanes.length === 0) {
      ctx.restore();
      this._renderMinimapAndReadout(null);
      return;
    }

    const padL = 56;
    const padR = 46;
    const padT = 8;
    const padB = 26;
    const plotW = Math.max(120, wrapW - padL - padR);
    const plotH = Math.max(120, desiredH - padT - padB);
    this._plotRect = { left: padL, right: padR, top: padT, bottom: padB, width: plotW, height: plotH };

    const gapY = 10;
    const availH = Math.max(60, plotH - gapY * Math.max(0, lanes.length - 1));
    const z0 = this.zoomStart;
    const z1 = this.zoomEnd;
    const zSpan = Math.max(0.001, z1 - z0);
    const refEntry = this._getReferenceEntry();
    const trackLenM = refEntry?.lap?.trackLengthM || 5000;
    const splits = this._getSectorSplits();

    const pToX = (p) => padL + ((p - z0) / zSpan) * plotW;

    // Precompute max speed & max abs delta
    let maxSpeed = 340;
    for (const entry of visible) {
      for (const v of entry.lap.samples.v) {
        if (v > maxSpeed) maxSpeed = Math.ceil(v / 20) * 20;
      }
    }
    let maxAbsDelta = 0.5;
    if (visible.length >= 2 && refEntry) {
      for (const entry of visible) {
        if (entry.id === refEntry.id) continue;
        const series = this._getDeltaSeries(refEntry, entry);
        for (let i = 0; i < series.d.length; i++) {
          if (series.d[i] < z0 || series.d[i] > z1) continue;
          const a = Math.abs(series.delta[i]);
          if (a > maxAbsDelta) maxAbsDelta = a;
        }
      }
      maxAbsDelta = Math.max(0.25, Math.ceil(maxAbsDelta * 4) / 4);
    }

    // Disegna ogni corsia
    let curY = padT;
    for (let li = 0; li < lanes.length; li++) {
      const lane = lanes[li];
      const laneH = Math.max(46, Math.round((lane.weight / totalWeight) * availH));
      const yTop = curY;
      const yBot = yTop + laneH;
      const innerTop = yTop + 18;
      const innerBot = yBot - 6;
      const innerH = Math.max(20, innerBot - innerTop);

      // Lane container
      ctx.fillStyle = 'rgba(15, 23, 38, 0.85)';
      ctx.fillRect(padL, yTop, plotW, laneH);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.strokeRect(padL + 0.5, yTop + 0.5, plotW - 1, laneH - 1);

      // Subtle alternating tint per main sector (S1/S2/S3)
      const msLayout = getTrackMicroSectorLayout({
        trackLengthM: trackLenM,
        sectorSplits: splits,
      });
      const secTints = [
        { a: 0, b: splits[0], bg: 'rgba(239, 68, 68, 0.045)' },
        { a: splits[0], b: splits[1], bg: 'rgba(56, 189, 248, 0.045)' },
        { a: splits[1], b: 1, bg: 'rgba(250, 204, 21, 0.045)' },
      ];
      for (const st of secTints) {
        const va = Math.max(z0, st.a);
        const vb = Math.min(z1, st.b);
        if (vb > va) {
          ctx.fillStyle = st.bg;
          ctx.fillRect(pToX(va), yTop + 1, pToX(vb) - pToX(va), laneH - 2);
        }
      }

      // Highlight currently hovered micro-sector band
      if (this.hoverProgress !== null) {
        const hIdx = getMicroSectorIndex(msLayout, clamp(this.hoverProgress, 0, 0.9999));
        const ma = Math.max(z0, msLayout.boundaries[hIdx]);
        const mb = Math.min(z1, msLayout.boundaries[hIdx + 1]);
        if (mb > ma) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.10)';
          ctx.fillRect(pToX(ma), yTop + 1, pToX(mb) - pToX(ma), laneH - 2);
        }
      }

      // Subtle vertical micro-sector lines
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 4]);
      for (let m = 1; m < msLayout.boundaries.length - 1; m++) {
        const mp = msLayout.boundaries[m];
        if (mp <= z0 || mp >= z1) continue;
        // Skip main S1/S2 splits (drawn boldly below)
        if (Math.abs(mp - splits[0]) < 0.002 || Math.abs(mp - splits[1]) < 0.002) continue;
        const mx = pToX(mp);
        ctx.beginPath();
        ctx.moveTo(mx, yTop);
        ctx.lineTo(mx, yBot);
        ctx.stroke();
      }
      ctx.restore();

      // Prominent Vertical Sector Split lines (S1/S2/S3)
      for (let sIdx = 0; sIdx < 2; sIdx++) {
        const sp = splits[sIdx];
        if (sp >= z0 && sp <= z1) {
          const sx = pToX(sp);
          ctx.save();
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.78)';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 3]);
          ctx.beginPath();
          ctx.moveTo(sx, yTop);
          ctx.lineTo(sx, yBot);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Lane Header Label
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 10px "Orbitron", "Rajdhani", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(lane.title, padL + 8, yTop + 4);

      // Horizontal Grid & Y-Axis ticks
      const drawYTick = (normY, label, rightLabel = null, highlightZero = false) => {
        const py = innerBot - normY * innerH;
        ctx.strokeStyle = highlightZero
          ? 'rgba(148, 163, 184, 0.36)'
          : 'rgba(148, 163, 184, 0.10)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, py);
        ctx.lineTo(padL + plotW, py);
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 10px monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, padL - 6, py);

        if (rightLabel !== null) {
          ctx.fillStyle = '#38bdf8';
          ctx.textAlign = 'left';
          ctx.fillText(rightLabel, padL + plotW + 6, py);
        }
      };

      // Clip plotting area
      ctx.save();
      if (lane.id === 'speed') {
        drawYTick(0, '0');
        drawYTick(0.5, `${Math.round(maxSpeed * 0.5)}`);
        drawYTick(1, `${Math.round(maxSpeed)}`);
      } else if (lane.id === 'throttle' || lane.id === 'brake') {
        drawYTick(0, '0%');
        drawYTick(0.5, '50%');
        drawYTick(1, '100%');
      } else if (lane.id === 'steer') {
        drawYTick(0, '-100%');
        drawYTick(0.5, '0%', null, true);
        drawYTick(1, '+100%');
      } else if (lane.id === 'gear') {
        drawYTick(0, '1');
        drawYTick(0.5, '4');
        drawYTick(1, '8');
      } else if (lane.id === 'delta') {
        drawYTick(0, `+${maxAbsDelta.toFixed(2)}`);
        drawYTick(0.5, '0.00', null, true);
        drawYTick(1, `-${maxAbsDelta.toFixed(2)}`);
      } else if (lane.id === 'overlay_inputs') {
        drawYTick(0, '0%', this.channels.steer ? '-100°' : null);
        drawYTick(0.5, '50%', this.channels.steer ? '0°' : null, true);
        drawYTick(1, '100%', this.channels.steer ? '+100°' : null);
      }

      ctx.beginPath();
      ctx.rect(padL, innerTop - 2, plotW, innerH + 4);
      ctx.clip();

      const drawSeriesLine = (dArr, valArr, mapY, color, dash = [], lineWidth = 2.0, fillAlpha = 0) => {
        if (!dArr || dArr.length < 2) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.setLineDash(dash);

        ctx.beginPath();
        let started = false;
        let firstX = padL;
        let lastX = padL;
        for (let i = 0; i < dArr.length; i++) {
          const p = dArr[i];
          if (p < z0 - 0.02 || p > z1 + 0.02) continue;
          const px = pToX(p);
          const py = mapY(valArr[i]);
          if (!started) {
            ctx.moveTo(px, py);
            firstX = px;
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
          lastX = px;
        }
        ctx.stroke();

        if (fillAlpha > 0 && started) {
          ctx.setLineDash([]);
          ctx.lineTo(lastX, innerBot);
          ctx.lineTo(firstX, innerBot);
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.globalAlpha = fillAlpha;
          ctx.fill();
        }
        ctx.restore();
      };

      if (lane.id === 'overlay_inputs') {
        // Sovrappone Acceleratore (verde), Freno (rosso), Sterzo (ciano)
        // Ogni giro distinto per pattern di tratteggio + spessore!
        visible.forEach((entry, idx) => {
          const s = entry.lap.samples;
          const dash = visible.length === 1 ? [] : LAP_DASH_STYLES[entry.dashIdx % LAP_DASH_STYLES.length].dash;
          const lw = idx === 0 ? 2.5 : 2.0;

          if (this.channels.steer) {
            drawSeriesLine(
              s.d,
              s.st,
              (v) => innerBot - ((clamp(v, -100, 100) + 100) / 200) * innerH,
              OVERLAY_CHANNEL_COLORS.steer,
              dash,
              lw,
              0
            );
          }
          if (this.channels.throttle) {
            drawSeriesLine(
              s.d,
              s.th,
              (v) => innerBot - (clamp(v, 0, 100) / 100) * innerH,
              OVERLAY_CHANNEL_COLORS.throttle,
              dash,
              lw,
              visible.length === 1 ? 0.12 : 0
            );
          }
          if (this.channels.brake) {
            drawSeriesLine(
              s.d,
              s.br,
              (v) => innerBot - (clamp(v, 0, 100) / 100) * innerH,
              OVERLAY_CHANNEL_COLORS.brake,
              dash,
              lw,
              visible.length === 1 ? 0.14 : 0
            );
          }
        });
      } else if (lane.id === 'delta' && refEntry) {
        visible.forEach((entry, idx) => {
          if (entry.id === refEntry.id) return;
          const series = this._getDeltaSeries(refEntry, entry);
          // Negative delta (faster) goes UP, positive (slower) goes DOWN
          drawSeriesLine(
            series.d,
            series.delta,
            (val) => innerBot - clamp(0.5 - val / (2 * maxAbsDelta), 0, 1) * innerH,
            entry.color,
            idx > 1 ? [6, 3] : [],
            2.2,
            0
          );
        });
      } else {
        // Modalità stacked standard: 1 colore distinto per giro
        visible.forEach((entry, idx) => {
          const s = entry.lap.samples;
          const fillAlpha = visible.length === 1 ? 0.14 : 0;
          const lw = idx === 0 ? 2.3 : 1.9;
          const dash = [];

          if (lane.id === 'speed') {
            drawSeriesLine(
              s.d,
              s.v,
              (v) => innerBot - (clamp(v, 0, maxSpeed) / maxSpeed) * innerH,
              entry.color,
              dash,
              lw,
              fillAlpha
            );
          } else if (lane.id === 'throttle') {
            drawSeriesLine(
              s.d,
              s.th,
              (v) => innerBot - (clamp(v, 0, 100) / 100) * innerH,
              visible.length === 1 ? OVERLAY_CHANNEL_COLORS.throttle : entry.color,
              dash,
              lw,
              fillAlpha
            );
          } else if (lane.id === 'brake') {
            drawSeriesLine(
              s.d,
              s.br,
              (v) => innerBot - (clamp(v, 0, 100) / 100) * innerH,
              visible.length === 1 ? OVERLAY_CHANNEL_COLORS.brake : entry.color,
              dash,
              lw,
              fillAlpha
            );
          } else if (lane.id === 'steer') {
            drawSeriesLine(
              s.d,
              s.st,
              (v) => innerBot - ((clamp(v, -100, 100) + 100) / 200) * innerH,
              visible.length === 1 ? '#a855f7' : entry.color,
              dash,
              lw,
              0
            );
          } else if (lane.id === 'gear') {
            // Disegna curva a gradini per le marce
            ctx.save();
            ctx.strokeStyle = entry.color;
            ctx.lineWidth = lw;
            ctx.beginPath();
            let started = false;
            let prevY = innerBot;
            for (let i = 0; i < s.d.length; i++) {
              const p = s.d[i];
              if (p < z0 - 0.02 || p > z1 + 0.02) continue;
              const px = pToX(p);
              const py = innerBot - (clamp(s.g[i] - 1, 0, 7) / 7) * innerH;
              if (!started) {
                ctx.moveTo(px, py);
                started = true;
              } else {
                ctx.lineTo(px, prevY);
                ctx.lineTo(px, py);
              }
              prevY = py;
            }
            ctx.stroke();
            ctx.restore();
          }
        });
      }

      ctx.restore(); // unclip lane
      curY += laneH + gapY;
    }

    // X-Axis Distance labels (in metri)
    const tickCount = Math.max(4, Math.min(10, Math.floor(plotW / 85)));
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 10px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i <= tickCount; i++) {
      const frac = i / tickCount;
      const p = z0 + frac * zSpan;
      const px = padL + frac * plotW;
      const distM = Math.round(p * trackLenM);
      ctx.fillText(`${distM}m`, px, padT + plotH + 6);
    }

    // Sector header pill tags along bottom (high visibility)
    const sectorBounds = [
      { label: 'S1', a: 0, b: splits[0], bg: 'rgba(239, 68, 68, 0.25)', fg: '#fca5a5', brd: '#ef4444' },
      { label: 'S2', a: splits[0], b: splits[1], bg: 'rgba(56, 189, 248, 0.25)', fg: '#7dd3fc', brd: '#38bdf8' },
      { label: 'S3', a: splits[1], b: 1, bg: 'rgba(250, 204, 21, 0.22)', fg: '#fde047', brd: '#facc15' },
    ];
    for (const sec of sectorBounds) {
      const visA = Math.max(z0, sec.a);
      const visB = Math.min(z1, sec.b);
      if (visB - visA > zSpan * 0.06) {
        const midX = pToX((visA + visB) * 0.5);
        const pillW = 28;
        const pillH = 13;
        const py = padT + plotH + 15;
        ctx.save();
        ctx.fillStyle = sec.bg;
        ctx.strokeStyle = sec.brd;
        ctx.lineWidth = 1;
        ctx.fillRect(midX - pillW / 2, py, pillW, pillH);
        ctx.strokeRect(midX - pillW / 2, py, pillW, pillH);
        ctx.fillStyle = sec.fg;
        ctx.font = '800 9px "Orbitron", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sec.label, midX, py + pillH * 0.5 + 0.5);
        ctx.restore();
      }
    }

    // Drag-to-zoom selection highlight
    if (this._dragStartX !== null && this._dragCurrentX !== null) {
      const rx = Math.min(this._dragStartX, this._dragCurrentX);
      const rw = Math.abs(this._dragCurrentX - this._dragStartX);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.fillRect(rx, padT, rw, plotH);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 1;
      ctx.strokeRect(rx + 0.5, padT + 0.5, rw, plotH - 1);
    }

    // Hover vertical crosshair
    const activeCursorP =
      this.hoverProgress !== null ? clamp(this.hoverProgress, z0, z1) : (z0 + z1) * 0.5;
    if (this.hoverProgress !== null) {
      const cx = pToX(activeCursorP);
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, padT);
      ctx.lineTo(cx, padT + plotH);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
    this._renderMinimapAndReadout(activeCursorP);
  }

  _renderMinimapAndReadout(cursorProgress) {
    const visible = this.getVisibleEntries();
    const refEntry = this._getReferenceEntry();

    // 1. Aggiorna pannello lettura live al cursore
    if (this.readoutEl) {
      if (visible.length === 0 || cursorProgress === null) {
        this.readoutEl.innerHTML = '<div class="f1-tel-readout-empty">Passa il mouse sui grafici per leggere i valori istantanei.</div>';
      } else {
        const trackLenM = refEntry?.lap?.trackLengthM || 5000;
        const splits = this._getSectorSplits();
        const msLayout = getTrackMicroSectorLayout({
          trackLengthM: trackLenM,
          sectorSplits: splits,
        });
        const msIdx = getMicroSectorIndex(msLayout, cursorProgress);
        const secLabel = cursorProgress < splits[0] ? 'S1' : cursorProgress < splits[1] ? 'S2' : 'S3';
        if (this.cursorDistEl) {
          this.cursorDistEl.textContent = `${Math.round(cursorProgress * trackLenM)} m (${(cursorProgress * 100).toFixed(1)}%)`;
        }
        if (this.cursorSectorEl) {
          this.cursorSectorEl.textContent = `${secLabel} • MS ${msIdx + 1}/${msLayout.total}`;
        }

        const refSample = refEntry ? interpolateSampleAtProgress(refEntry.lap, cursorProgress) : null;
        this.readoutEl.innerHTML = visible
          .map((entry) => {
            const smp = interpolateSampleAtProgress(entry.lap, cursorProgress);
            if (!smp) return '';
            const delta =
              refSample && refEntry && entry.id !== refEntry.id ? smp.t - refSample.t : null;
            const deltaHtml =
              delta !== null
                ? `<span class="f1-tel-ro-delta ${delta <= 0 ? 'is-fast' : 'is-slow'}">${formatDeltaTime(delta)}s</span>`
                : '<span class="f1-tel-ro-delta is-ref">RIF</span>';
            const gearStr = smp.g <= 0 ? (smp.g < 0 ? 'R' : 'N') : `${smp.g}ª`;

            return `
              <div class="f1-tel-ro-card" style="border-left-color:${entry.color}">
                <div class="f1-tel-ro-head">
                  <span class="f1-tel-ro-name">${escapeHtml(entry.lap.driverCode || entry.lap.driverName)}</span>
                  ${deltaHtml}
                </div>
                <div class="f1-tel-ro-grid">
                  <span><b>${Math.round(smp.v)}</b> km/h</span>
                  <span style="color:#22c55e">GAS <b>${Math.round(smp.th)}%</b></span>
                  <span style="color:#ef4444">FRE <b>${Math.round(smp.br)}%</b></span>
                  <span style="color:#38bdf8">STE <b>${smp.st > 0 ? '+' : ''}${Math.round(smp.st)}%</b></span>
                  <span style="color:#f59e0b">M<b>${gearStr}</b> • ${(smp.rpm / 1000).toFixed(1)}k</span>
                  <span>T <b>${smp.t.toFixed(2)}s</b></span>
                </div>
              </div>
            `;
          })
          .join('');
      }
    }

    // 2. Disegna Minimappa Circuito sincronizzata
    if (!this.minimapCanvas || !this.minimapCtx) return;
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#070b13';
    ctx.fillRect(0, 0, w, h);

    if (visible.length === 0 || !refEntry) return;

    // Raccoglie punti pista: preferisce controlPoints ufficiali del tracciato, fallback su campioni (x,z)
    const trackDef = getTrackById(refEntry.lap.trackId);
    let outlinePts = [];
    if (Array.isArray(trackDef?.controlPoints) && trackDef.controlPoints.length >= 4) {
      outlinePts = trackDef.controlPoints.map((pt) => ({
        x: Array.isArray(pt) ? pt[0] : pt.x,
        z: Array.isArray(pt) ? (pt.length >= 3 ? pt[2] : pt[1]) : pt.z,
      }));
    } else {
      const s = refEntry.lap.samples;
      for (let i = 0; i < s.x.length; i++) {
        outlinePts.push({ x: s.x[i], z: s.z[i] });
      }
    }

    // Bounding box combinato (pista + traiettorie registrate)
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
    for (const p of outlinePts) expand(p.x, p.z);
    for (const entry of visible) {
      const s = entry.lap.samples;
      for (let i = 0; i < s.x.length; i += 3) {
        if (s.x[i] !== 0 || s.z[i] !== 0) expand(s.x[i], s.z[i]);
      }
    }

    if (!Number.isFinite(minX) || maxX - minX < 1 || maxZ - minZ < 1) return;

    const pad = 18;
    const baseScale = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxZ - minZ));
    const zoom = clamp(this.minimapZoom || 1.0, 1.0, 8.0);
    const scale = baseScale * zoom;
    // When zoomed in, smoothly center the minimap around the active cursor position
    let focusX = (minX + maxX) * 0.5;
    let focusZ = (minZ + maxZ) * 0.5;
    if (zoom > 1.02 && cursorProgress !== null) {
      const refCursor = interpolateSampleAtProgress(refEntry.lap, cursorProgress);
      if (refCursor && (refCursor.x !== 0 || refCursor.z !== 0)) {
        focusX = refCursor.x;
        focusZ = refCursor.z;
      }
    }
    const toCanvas = (x, z) => ({
      cx: w * 0.5 + (x - focusX) * scale,
      cy: h * 0.5 + (z - focusZ) * scale,
    });

    // Clip to minimap canvas bounds
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();

    // Tracciato base
    if (outlinePts.length >= 3) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
      ctx.lineWidth = Math.max(4, Math.min(10, 5.5 * Math.sqrt(zoom)));
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      outlinePts.forEach((pt, idx) => {
        const { cx, cy } = toCanvas(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Indicatori micro-settori sulla minimappa quando si zooma (>= 1.8x)
    if (zoom >= 1.8) {
      const splits = this._getSectorSplits();
      const msLayout = getTrackMicroSectorLayout({
        trackLengthM: refEntry?.lap?.trackLengthM || 5000,
        sectorSplits: splits,
      });
      ctx.save();
      for (let m = 1; m < msLayout.boundaries.length - 1; m++) {
        const smp = interpolateSampleAtProgress(refEntry.lap, msLayout.boundaries[m]);
        if (!smp || (smp.x === 0 && smp.z === 0)) continue;
        const { cx, cy } = toCanvas(smp.x, smp.z);
        const isMain = Math.abs(msLayout.boundaries[m] - splits[0]) < 0.002 ||
          Math.abs(msLayout.boundaries[m] - splits[1]) < 0.002;
        ctx.fillStyle = isMain ? '#facc15' : 'rgba(148, 163, 184, 0.72)';
        ctx.beginPath();
        ctx.arc(cx, cy, isMain ? 3.5 : 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Traiettorie registrate dei giri + evidenziazione zona zoomata
    for (const entry of visible) {
      const s = entry.lap.samples;
      if (!s.x || s.x.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = entry.color;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < s.d.length; i++) {
        if (s.x[i] === 0 && s.z[i] === 0) continue;
        const { cx, cy } = toCanvas(s.x[i], s.z[i]);
        if (!started) {
          ctx.moveTo(cx, cy);
          started = true;
        } else {
          ctx.lineTo(cx, cy);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    // Pallini posizione live al cursore
    if (cursorProgress !== null) {
      for (const entry of visible) {
        const smp = interpolateSampleAtProgress(entry.lap, cursorProgress);
        if (!smp || (smp.x === 0 && smp.z === 0)) continue;
        const { cx, cy } = toCanvas(smp.x, smp.z);
        ctx.save();
        ctx.fillStyle = entry.color;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }
}

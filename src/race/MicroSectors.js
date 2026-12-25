/**
 * Micro-Settori (Mini-Settori) F1 ufficiali:
 * - Ogni circuito viene suddiviso nei 3 settori ufficiali (S1/S2/S3) e poi in
 *   mini-settori da ~220 m ciascuno (6–10 per settore, ~20–30 per giro sui tracciati F1/GT3/WEC),
 *   rispecchiando la prassi broadcast F1 (codice colori Viola / Verde / Giallo).
 * - Puramente deterministico e Node.js headless-safe.
 */

export const MICRO_SECTOR_COLORS = Object.freeze({
  purple: '#a855f7', // Miglior tempo assoluto di sessione
  green: '#22c55e',  // Miglior tempo personale
  yellow: '#facc15', // Più lento del personale
  pending: '#334155', // Non ancora completato nel giro corrente
});

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Calcola la suddivisione esatta dei micro-settori per un dato circuito.
 * Accetta sia un oggetto `trackData` (`officialLength`, `sectorSplits`) sia `{ trackLengthM, sectorSplits }`.
 */
export function getTrackMicroSectorLayout(trackOrMeta = null) {
  const rawSplits = Array.isArray(trackOrMeta?.sectorSplits) ? trackOrMeta.sectorSplits : [1 / 3, 2 / 3];
  const s1End = clamp(Number(rawSplits[0]) || 1 / 3, 0.15, 0.55);
  const s2End = clamp(Number(rawSplits[1]) || 2 / 3, s1End + 0.15, 0.88);
  const lengthM = Math.max(
    1800,
    Number(trackOrMeta?.officialLength ?? trackOrMeta?.trackLengthM ?? 5000) || 5000
  );

  // Lunghezze effettive dei 3 settori principali (m)
  const sectorFracs = [s1End, s2End - s1End, 1 - s2End];
  // ~220 m per micro-settore stile F1 ufficiale, limitato a 6–10 per settore per leggibilità broadcast
  const perSector = sectorFracs.map((f) => {
    const segM = lengthM * f;
    return clamp(Math.round(segM / 220), 6, 10);
  });

  const boundaries = [0];
  const sectorBounds = [
    [0, perSector[0] - 1],
    [perSector[0], perSector[0] + perSector[1] - 1],
    [perSector[0] + perSector[1], perSector[0] + perSector[1] + perSector[2] - 1],
  ];

  const sectorStarts = [0, s1End, s2End];
  const sectorEnds = [s1End, s2End, 1.0];
  for (let s = 0; s < 3; s++) {
    const count = perSector[s];
    const start = sectorStarts[s];
    const span = sectorEnds[s] - start;
    for (let k = 1; k <= count; k++) {
      boundaries.push(s === 2 && k === count ? 1.0 : start + (span * k) / count);
    }
  }

  return {
    total: perSector[0] + perSector[1] + perSector[2],
    perSector,
    sectorBounds,
    sectorSplits: [s1End, s2End],
    boundaries,
    trackLengthM: lengthM,
  };
}

/**
 * Restituisce l'indice del micro-settore [0..total-1] corrispondente alla frazione di giro `frac ∈ [0, 1)`.
 */
export function getMicroSectorIndex(layout, lapFrac) {
  const f = clamp(Number(lapFrac) || 0, 0, 0.999999);
  const b = layout.boundaries;
  for (let i = 0; i < layout.total; i++) {
    if (f < b[i + 1]) return i;
  }
  return Math.max(0, layout.total - 1);
}

/**
 * Valuta i colori Viola/Verde/Giallo dei micro-settori confrontando due giri campionati (telemetria).
 */
export function computeLapMicroSectorDurations(lap, layout) {
  const out = new Array(layout.total).fill(null);
  const samples = Array.isArray(lap?.samples) ? lap.samples : [];
  if (samples.length < 2) return out;

  const entryTimes = new Array(layout.total + 1).fill(null);
  entryTimes[0] = Number(samples[0].t) || 0;

  let prevIdx = getMicroSectorIndex(layout, samples[0].s);
  for (let i = 1; i < samples.length; i++) {
    const sp = samples[i];
    const idx = getMicroSectorIndex(layout, sp.s);
    if (idx > prevIdx) {
      const tNow = Number(sp.t);
      if (Number.isFinite(tNow)) {
        for (let k = prevIdx + 1; k <= idx; k++) {
          if (entryTimes[k] === null) entryTimes[k] = tNow;
        }
      }
      prevIdx = idx;
    }
  }
  const lastT = Number(samples[samples.length - 1].t);
  if (Number.isFinite(lastT)) {
    entryTimes[layout.total] = lastT;
  }

  for (let i = 0; i < layout.total; i++) {
    const t0 = entryTimes[i];
    const t1 = entryTimes[i + 1];
    if (Number.isFinite(t0) && Number.isFinite(t1) && t1 > t0) {
      out[i] = t1 - t0;
    }
  }
  return out;
}

/**
 * Tracker live leggero per i micro-settori del giocatore (usato dall'HUD in pista).
 */
export class LiveMicroSectorTracker {
  constructor() {
    this._trackId = null;
    this._layout = getTrackMicroSectorLayout();
    this._lastIdx = -1;
    this._lastLapTime = 0;
    this._lastLapNumber = 0;
    this._currentStatuses = [];
    this._currentTimes = [];
    this._personalBest = [];
    this._sessionBest = [];
    this._resetArrays();
  }

  _resetArrays() {
    const n = this._layout.total;
    this._currentStatuses = new Array(n).fill('pending');
    this._currentTimes = new Array(n).fill(null);
    this._personalBest = new Array(n).fill(null);
    this._sessionBest = new Array(n).fill(null);
    this._lastIdx = -1;
    this._lastLapTime = 0;
  }

  update(trackData, lapNumber, lapFrac, lapTimeSec) {
    const tid = trackData?.id || 'default';
    if (tid !== this._trackId) {
      this._trackId = tid;
      this._layout = getTrackMicroSectorLayout(trackData);
      this._lastLapNumber = Number(lapNumber) || 0;
      this._resetArrays();
    }

    const lapNum = Number(lapNumber) || 0;
    const tSec = Number(lapTimeSec) || 0;
    const idx = getMicroSectorIndex(this._layout, lapFrac);

    if (lapNum !== this._lastLapNumber || (this._lastIdx > idx + 3 && tSec < this._lastLapTime)) {
      this._currentStatuses.fill('pending');
      this._currentTimes.fill(null);
      this._lastIdx = idx;
      this._lastLapTime = tSec;
      this._lastLapNumber = lapNum;
      return this.getSnapshot(idx);
    }

    if (this._lastIdx >= 0 && idx > this._lastIdx && tSec >= this._lastLapTime) {
      const spanCount = Math.max(1, idx - this._lastIdx);
      const segDur = (tSec - this._lastLapTime) / spanCount;
      if (segDur > 0.05 && segDur < 30) {
        for (let k = this._lastIdx; k < idx; k++) {
          this._currentTimes[k] = segDur;
          const prevSess = this._sessionBest[k];
          const prevPers = this._personalBest[k];
          if (prevSess === null || segDur < prevSess - 0.001) {
            this._sessionBest[k] = segDur;
            this._personalBest[k] = segDur;
            this._currentStatuses[k] = 'purple';
          } else if (prevPers === null || segDur < prevPers - 0.001) {
            this._personalBest[k] = segDur;
            this._currentStatuses[k] = 'green';
          } else {
            this._currentStatuses[k] = 'yellow';
          }
        }
      }
      this._lastLapTime = tSec;
    }

    this._lastIdx = idx;
    this._lastLapNumber = lapNum;
    return this.getSnapshot(idx);
  }

  getSnapshot(activeIdx = this._lastIdx) {
    return {
      total: this._layout.total,
      perSector: this._layout.perSector,
      sectorBounds: this._layout.sectorBounds,
      sectorSplits: this._layout.sectorSplits,
      activeIdx,
      statuses: this._currentStatuses,
    };
  }
}

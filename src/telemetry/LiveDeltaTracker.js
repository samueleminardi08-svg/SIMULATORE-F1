/**
 * Motore Delta Live Reale basato su Telemetria (`d, t, v`):
 * - Confronta la vettura del giocatore con la "macchina virtuale" del giro di riferimento
 *   partita insieme sul traguardo, interpolando a parità di distanza normalizzata `d ∈ [0, 1]`:
 *     • deltaSec = currentLapTime - refTime(d)  ('-' verde = in vantaggio, '+' rosso = in svantaggio)
 *     • speedDeltaKmh = currentSpeedKmh - refSpeed(d)  (trend istantaneo guadagno/perdita)
 * - Supporta 3 modalità configurabili nel widget `lap_delta`:
 *     • 'personal' : Miglior giro personale salvato di sempre (per pista e classe fisica)
 *     • 'global'   : Record Globale Top 1 dal Cloud (per pista e classe fisica)
 *     • 'session'  : Miglior giro valido della sessione attuale
 * - Fallback silenzioso: se la fonte scelta non ha ancora una telemetria, scala sul miglior giro
 *   valido della sessione; se manca anche quello, restituisce `deltaSec = null` (nessuna stima finta).
 * - Disattivato in Out-Lap, Pit Lane e Giro 1 da fermo (a meno che il riferimento stesso non sia
 *   un giro di gara partito da fermo).
 */

import { getScopedStorageKey } from '../career/AccountStorage.js';
import { resolveVehicleClassId } from '../config/vehiclePhysicsProfiles.js';
import { interpolateSampleAtProgress } from './TelemetryFormat.js';
import { listSavedTelemetries } from './TelemetryLibraryStorage.js';

export const PERSONAL_BEST_DELTA_STORAGE_KEY = 'f1_2026_personal_best_delta_refs_v1';
export const DELTA_REFERENCE_MODES = Object.freeze(['personal', 'global', 'session']);

const SPEED_TREND_THRESHOLD_KMH = 2.0;
const STANDING_START_MAX_SPEED_KMH = 30.0;

const memoryStoreByKey = new Map();

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function resolveStorage(explicitStorage = null) {
  if (explicitStorage) return explicitStorage;
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  return null;
}

function resolveKey(explicitStorage = null) {
  return getScopedStorageKey(PERSONAL_BEST_DELTA_STORAGE_KEY, explicitStorage);
}

export function normalizeDeltaReferenceMode(mode) {
  return DELTA_REFERENCE_MODES.includes(mode) ? mode : 'personal';
}

function makeTrackClassKey(trackId, physicsClassId) {
  const t = String(trackId || '').trim();
  const c = String(physicsClassId || 'f1_modern').trim();
  return `${t}::${c}`;
}

function resolveLapPhysicsClass(lap) {
  if (!lap || typeof lap !== 'object') return 'f1_modern';
  if (typeof lap.physicsClassId === 'string' && lap.physicsClassId.trim()) {
    return lap.physicsClassId.trim();
  }
  return resolveVehicleClassId(lap.teamId || 'ferrari', null);
}

function hasUsableTelemetrySamples(lap) {
  const s = lap?.samples;
  return Boolean(
    s &&
      Array.isArray(s.d) &&
      Array.isArray(s.t) &&
      Array.isArray(s.v) &&
      s.d.length >= 2 &&
      s.t.length >= 2 &&
      s.v.length >= 2
  );
}

function compactRefLapForStorage(lap) {
  if (!lap || !hasUsableTelemetrySamples(lap)) return null;
  const s = lap.samples;
  const len = Math.min(s.d.length, s.t.length, s.v.length);
  const d = new Array(len);
  const t = new Array(len);
  const v = new Array(len);
  for (let i = 0; i < len; i++) {
    d[i] = Math.round((Number(s.d[i]) || 0) * 10000) / 10000;
    t[i] = Math.round((Number(s.t[i]) || 0) * 1000) / 1000;
    v[i] = Math.round((Number(s.v[i]) || 0) * 10) / 10;
  }
  return {
    id: lap.id || `pb_${Date.now().toString(36)}`,
    trackId: String(lap.trackId || ''),
    physicsClassId: resolveLapPhysicsClass(lap),
    lapTimeSec: Number(lap.lapTimeSec),
    valid: true,
    sessionMode: lap.sessionMode || 'practice',
    driverCode: lap.driverCode || 'PIL',
    recordedAt: lap.recordedAt || new Date().toISOString(),
    source: 'personal_best',
    samples: { d, t, v },
  };
}

export function loadPersonalBestDeltaRefs(explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  const key = resolveKey(explicitStorage);
  let raw = null;
  if (storage && typeof storage.getItem === 'function') {
    raw = storage.getItem(key);
  } else {
    raw = memoryStoreByKey.get(key) || null;
  }
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function savePersonalBestDeltaRef(lap, explicitStorage = null) {
  if (!lap || !lap.valid || !Number.isFinite(lap.lapTimeSec) || lap.lapTimeSec <= 1) {
    return false;
  }
  const compact = compactRefLapForStorage(lap);
  if (!compact || !compact.trackId) return false;

  const map = loadPersonalBestDeltaRefs(explicitStorage);
  const k = makeTrackClassKey(compact.trackId, compact.physicsClassId);
  const prev = map[k];
  if (prev && Number.isFinite(prev.lapTimeSec) && prev.lapTimeSec <= compact.lapTimeSec) {
    return false;
  }

  map[k] = compact;

  const storage = resolveStorage(explicitStorage);
  const key = resolveKey(explicitStorage);
  const keysByAge = Object.keys(map).sort((a, b) =>
    String(map[a]?.recordedAt || '').localeCompare(String(map[b]?.recordedAt || ''))
  );

  let serialized = JSON.stringify(map);
  memoryStoreByKey.set(key, serialized);
  if (storage && typeof storage.setItem === 'function') {
    while (keysByAge.length > 0) {
      try {
        storage.setItem(key, serialized);
        break;
      } catch {
        // Quota exceeded: drop oldest non-current track/class entry
        const dropKey = keysByAge.shift();
        if (dropKey && dropKey !== k) {
          delete map[dropKey];
          serialized = JSON.stringify(map);
          memoryStoreByKey.set(key, serialized);
        } else {
          break;
        }
      }
    }
  }
  return true;
}

export function isStandingStartReferenceLap(refLap) {
  if (!hasUsableTelemetrySamples(refLap)) return false;
  return refLap.sessionMode === 'race' && (Number(refLap.samples.v[0]) || 0) <= STANDING_START_MAX_SPEED_KMH;
}

/**
 * Calcola in modo puro il delta temporale e il confronto velocità istantaneo
 * rispetto alla telemetria del giro di riferimento.
 */
export function computeLiveTelemetryDelta(car, refLap, options = {}) {
  const raceStatus = options.raceStatus || 'racing';
  const sessionMode = options.sessionMode || 'practice';
  const timing = car?.timing;

  if (!car || !timing) {
    return {
      active: false,
      status: 'inactive',
      deltaSec: null,
      speedDeltaKmh: null,
      trend: 'none',
      refLapTimeSec: null,
    };
  }

  if (
    raceStatus === 'countdown' ||
    raceStatus === 'grid_wait' ||
    raceStatus === 'finished' ||
    car.raceFinished
  ) {
    return {
      active: false,
      status: 'inactive',
      deltaSec: null,
      speedDeltaKmh: null,
      trend: 'none',
      refLapTimeSec: refLap?.lapTimeSec ?? null,
    };
  }

  const inPit = Boolean(
    (car.pitState && car.pitState !== 'ON_TRACK') || car.surface === 'pitlane'
  );
  if (inPit) {
    return {
      active: false,
      status: 'pit',
      deltaSec: null,
      speedDeltaKmh: null,
      trend: 'none',
      refLapTimeSec: refLap?.lapTimeSec ?? null,
    };
  }

  if (timing.isOutLap && sessionMode !== 'race') {
    return {
      active: false,
      status: 'outlap',
      deltaSec: null,
      speedDeltaKmh: null,
      trend: 'none',
      refLapTimeSec: refLap?.lapTimeSec ?? null,
    };
  }

  if (!timing.lapStarted) {
    return {
      active: false,
      status: 'waiting',
      deltaSec: null,
      speedDeltaKmh: null,
      trend: 'none',
      refLapTimeSec: refLap?.lapTimeSec ?? null,
    };
  }

  const progress = clamp(Number(timing.lapProgress) || 0, 0, 1);
  if (timing.highestSectorReached === 0 && progress > 0.85) {
    return {
      active: false,
      status: 'waiting',
      deltaSec: null,
      speedDeltaKmh: null,
      trend: 'none',
      refLapTimeSec: refLap?.lapTimeSec ?? null,
    };
  }

  if (!hasUsableTelemetrySamples(refLap)) {
    return {
      active: false,
      status: 'no_ref',
      deltaSec: null,
      speedDeltaKmh: null,
      trend: 'none',
      refLapTimeSec: null,
    };
  }

  // Giro 1 da fermo dalla griglia: disabilitato a meno che anche il riferimento non sia partito da fermo in gara
  if (timing.isStandingStartLap && !isStandingStartReferenceLap(refLap)) {
    return {
      active: false,
      status: 'standing_start',
      deltaSec: null,
      speedDeltaKmh: null,
      trend: 'none',
      refLapTimeSec: refLap.lapTimeSec ?? null,
    };
  }

  const refSample = interpolateSampleAtProgress(refLap, progress);
  if (!refSample || !Number.isFinite(refSample.t)) {
    return {
      active: false,
      status: 'no_ref',
      deltaSec: null,
      speedDeltaKmh: null,
      trend: 'none',
      refLapTimeSec: refLap.lapTimeSec ?? null,
    };
  }

  const curLapTime = Number(timing.currentLapTime) || 0;
  const deltaSec = curLapTime - refSample.t;

  const speedMs = Number.isFinite(car.vx) && Number.isFinite(car.vz)
    ? Math.hypot(car.vx, car.vz)
    : Math.abs(Number(car.forwardSpeed) || 0);
  const currentSpeedKmh = speedMs * 3.6;
  const refSpeedKmh = Number.isFinite(refSample.v) ? refSample.v : currentSpeedKmh;
  const speedDeltaKmh = currentSpeedKmh - refSpeedKmh;

  let trend = 'steady';
  if (speedDeltaKmh > SPEED_TREND_THRESHOLD_KMH) {
    trend = 'gaining';
  } else if (speedDeltaKmh < -SPEED_TREND_THRESHOLD_KMH) {
    trend = 'losing';
  }

  return {
    active: true,
    status: 'active',
    deltaSec,
    speedDeltaKmh,
    trend,
    refLapTimeSec: refLap.lapTimeSec ?? null,
  };
}

/**
 * Gestore stato delta live per la sessione corrente:
 * - Risolve il giro di riferimento in base a `referenceMode` ('personal' | 'global' | 'session')
 *   e alla coppia `(trackId, physicsClassId)`.
 * - Carica in modo asincrono e non bloccante il Record Globale Top 1 quando richiesto.
 * - Aggiorna `car.timing.liveDelta`, `liveDeltaSpeedKmh`, `liveDeltaTrend`, `liveDeltaSource`.
 */
export class LiveDeltaTracker {
  constructor(options = {}) {
    this.cloudSync = options.cloudSync || null;
    this.lapRecorder = options.lapRecorder || null;
    this.explicitStorage = options.explicitStorage || null;

    this.referenceMode = normalizeDeltaReferenceMode(options.referenceMode || 'personal');
    this._trackId = '';
    this._physicsClassId = 'f1_modern';

    this._personalBestRef = null;
    this._globalBestRef = null;
    this._globalFetchKey = '';
    this._globalFetchInFlight = false;
  }

  setReferenceMode(mode) {
    const next = normalizeDeltaReferenceMode(mode);
    if (next === this.referenceMode) return;
    this.referenceMode = next;
    if (next === 'global' && this._trackId) {
      this._ensureGlobalRefLoaded(this._trackId, this._physicsClassId);
    }
  }

  setSessionContext({ trackId, physicsClassId } = {}) {
    const nextTrack = String(trackId || '').trim();
    const nextClass = String(physicsClassId || 'f1_modern').trim();
    const changed = nextTrack !== this._trackId || nextClass !== this._physicsClassId;
    this._trackId = nextTrack;
    this._physicsClassId = nextClass;

    if (changed) {
      this._personalBestRef = this._loadBestPersonalRef(nextTrack, nextClass);
      this._globalBestRef = null;
      this._globalFetchKey = '';
      if (this.referenceMode === 'global' && nextTrack) {
        this._ensureGlobalRefLoaded(nextTrack, nextClass);
      }
    }
  }

  refreshPersonalBest() {
    if (!this._trackId) return;
    this._personalBestRef = this._loadBestPersonalRef(this._trackId, this._physicsClassId);
  }

  recordCompletedLap(lap) {
    if (!lap || !lap.valid || !hasUsableTelemetrySamples(lap)) return false;
    const saved = savePersonalBestDeltaRef(lap, this.explicitStorage);
    const lapTrack = String(lap.trackId || this._trackId || '').trim();
    const lapClass = resolveLapPhysicsClass(lap);
    if (lapTrack === this._trackId && lapClass === this._physicsClassId) {
      if (
        !this._personalBestRef ||
        !Number.isFinite(this._personalBestRef.lapTimeSec) ||
        lap.lapTimeSec < this._personalBestRef.lapTimeSec
      ) {
        this._personalBestRef = compactRefLapForStorage(lap) || lap;
      }
    }
    return saved;
  }

  _loadBestPersonalRef(trackId, physicsClassId) {
    if (!trackId) return null;
    const candidates = [];

    // 1. Store automatico personal best per delta
    const map = loadPersonalBestDeltaRefs(this.explicitStorage);
    const stored = map[makeTrackClassKey(trackId, physicsClassId)];
    if (hasUsableTelemetrySamples(stored) && Number.isFinite(stored.lapTimeSec)) {
      candidates.push(stored);
    }

    // 2. Libreria telemetrie salvate manualmente dall'utente
    try {
      const savedList = listSavedTelemetries(this.explicitStorage);
      for (const lap of savedList) {
        if (!lap || !lap.valid) continue;
        if (lap.trackId !== trackId) continue;
        if (resolveLapPhysicsClass(lap) !== physicsClassId) continue;
        if (!hasUsableTelemetrySamples(lap)) continue;
        candidates.push(lap);
      }
    } catch {
      // ignore storage read issues
    }

    let best = null;
    for (const c of candidates) {
      if (!best || c.lapTimeSec < best.lapTimeSec) {
        best = c;
      }
    }
    return best;
  }

  _getBestSessionRef(trackId, physicsClassId) {
    const laps = this.lapRecorder?.getSessionLaps?.() || [];
    let best = null;
    for (const lap of laps) {
      if (!lap || !lap.valid || !hasUsableTelemetrySamples(lap)) continue;
      if (trackId && lap.trackId && lap.trackId !== trackId) continue;
      if (physicsClassId && resolveLapPhysicsClass(lap) !== physicsClassId) continue;
      if (!best || lap.lapTimeSec < best.lapTimeSec) {
        best = lap;
      }
    }
    return best;
  }

  async _ensureGlobalRefLoaded(trackId, physicsClassId) {
    if (!this.cloudSync || !trackId) return;
    const key = makeTrackClassKey(trackId, physicsClassId);
    if (this._globalFetchKey === key && (this._globalBestRef || this._globalFetchInFlight)) {
      return;
    }
    this._globalFetchKey = key;
    this._globalFetchInFlight = true;
    try {
      const rows = await this.cloudSync.fetchTrackLeaderboard(trackId, {
        physicsClass: physicsClassId,
        limit: 1,
      });
      if (this._globalFetchKey !== key) return;
      const top = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
      if (top && top.id) {
        const tel = await this.cloudSync.fetchGlobalLapTelemetry(top.id);
        if (this._globalFetchKey !== key) return;
        if (hasUsableTelemetrySamples(tel)) {
          this._globalBestRef = tel;
        }
      }
    } catch {
      // Offline / cloud unavailable: silent fallback to session best
    } finally {
      if (this._globalFetchKey === key) {
        this._globalFetchInFlight = false;
      }
    }
  }

  resolveActiveReference(trackId, physicsClassId) {
    const sessionBest = this._getBestSessionRef(trackId, physicsClassId);

    if (this.referenceMode === 'session') {
      return sessionBest
        ? { refLap: sessionBest, source: 'session' }
        : { refLap: null, source: 'none' };
    }

    if (this.referenceMode === 'global') {
      if (hasUsableTelemetrySamples(this._globalBestRef)) {
        return { refLap: this._globalBestRef, source: 'global' };
      }
      // Fallback silenzioso al miglior giro valido della sessione
      return sessionBest
        ? { refLap: sessionBest, source: 'session' }
        : { refLap: null, source: 'none' };
    }

    // Default: 'personal' (miglior personale di sempre + miglior sessione)
    let bestPersonal = hasUsableTelemetrySamples(this._personalBestRef)
      ? this._personalBestRef
      : null;
    if (sessionBest && (!bestPersonal || sessionBest.lapTimeSec < bestPersonal.lapTimeSec)) {
      bestPersonal = sessionBest;
    }
    if (bestPersonal) {
      return { refLap: bestPersonal, source: 'personal' };
    }
    return { refLap: null, source: 'none' };
  }

  /**
   * Aggiorna `car.timing.liveDelta` e i campi correlati per il giocatore ad ogni tick di simulazione.
   */
  updatePlayerDelta(worldState, playerCarId, referenceModeOverride = null) {
    if (!worldState || !playerCarId) return null;
    const car =
      typeof worldState.getCar === 'function'
        ? worldState.getCar(playerCarId)
        : worldState.cars?.[playerCarId];
    if (!car || !car.timing) return null;

    if (referenceModeOverride) {
      this.setReferenceMode(referenceModeOverride);
    }

    const trackId = worldState.trackData?.id || this._trackId;
    const physicsClassId =
      car.physicsClassId ||
      resolveVehicleClassId(
        car.teamId || worldState.sessionConfig?.playerTeamId || 'ferrari',
        car.modelVariant || worldState.sessionConfig?.playerModelVariant || null
      );

    if (trackId && (trackId !== this._trackId || physicsClassId !== this._physicsClassId)) {
      this.setSessionContext({ trackId, physicsClassId });
    }

    const { refLap, source } = this.resolveActiveReference(this._trackId, this._physicsClassId);
    const raceStatus = worldState.raceState?.status || 'racing';
    const sessionMode = worldState.raceState?.mode || worldState.sessionConfig?.mode || 'practice';

    const result = computeLiveTelemetryDelta(car, refLap, { raceStatus, sessionMode });
    const t = car.timing;
    t.liveDelta = result.active ? result.deltaSec : null;
    t.liveDeltaSpeedKmh = result.active ? result.speedDeltaKmh : null;
    t.liveDeltaTrend = result.active ? result.trend : 'none';
    t.liveDeltaSource = result.active ? source : 'none';
    t.liveDeltaStatus = result.status;
    t.liveDeltaRefLapTime = result.refLapTimeSec;

    return result;
  }
}

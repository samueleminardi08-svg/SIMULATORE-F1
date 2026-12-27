/**
 * Gestione persistente dei Record Assoluti per ciascuna delle 24 piste F1 2026:
 * - Miglior giro Qualifica (`qualifyingBestLap`)
 * - Miglior giro Gara (`raceBestLap`)
 * - Miglior giro Prove Libere (`practiceBestLap`)
 * - Miglior giro Asciutto (`dryBestLap`) e Pioggia (`wetBestLap`), qualsiasi sessione
 * - Migliori 3 Settori (`bestSectors[0..2]`)
 * Puro JavaScript compatibile sia con localStorage nel browser sia con storage iniettato nei test.
 */

import { getScopedStorageKey } from './AccountStorage.js';
import { VEHICLE_PHYSICS_PROFILES } from '../config/vehiclePhysicsProfiles.js';

const DEFAULT_PHYSICS_PROFILE_ID = 'f1_modern';

export const TRACK_RECORDS_STORAGE_KEY = 'f1_game_track_records_v1';
export const TRACK_RECORDS_S2_FIX_KEY = 'f1_game_track_records_s2_fix_v1';
export const TRACK_RECORDS_FLYING_LAP_FIX_KEY = 'f1_game_track_records_flying_fix_v1';
export const GLOBAL_TIMES_WIPE_KEEP_MELBOURNE_KEY = 'f1_2026_global_times_wipe_keep_mel_wr_v1';
export const PENDING_CLOUD_TIMES_WIPE_KEY = 'f1_2026_pending_cloud_times_wipe_v1';
export const MELBOURNE_TRACK_ID = 'albert_park_2026';
export const FLYING_LAP_FIX_ISO = '2026-12-22T20:01:26.000Z';
export const MIN_VALID_SECTOR_SEC = 2.0;
export const MIN_VALID_LAP_SEC = 15.0;
export const RECORD_EPSILON_SEC = 0.0005;

const TELEMETRY_LIBRARY_BASE_KEY = 'f1_2026_telemetry_library_v1';
const AI_COACH_BEST_MS_BASE_KEY = 'f1_2026_ai_coach_best_microsectors_v1';
const ACCOUNTS_REGISTRY_BASE_KEY = 'f1_2026_accounts_registry_v2';
const ACCOUNT_PREFIX = 'f1_2026_acc_';
const LOCAL_CLOUD_DB_BASE_KEY = 'f1_2026_local_cloud_db_v1';

// Limite fisico inferiore per settore (lunghezza settore / 115 m/s = 414 km/h costanti):
// impedisce a teletrasporti (es. Giro Lanciato 300m prima del traguardo = ~3.7s) di salvare record impossibili.
const TRACK_MIN_SECTOR_SEC = Object.freeze({
  albert_park_2026: [14.2, 15.1, 16.5],
  shanghai_2026: [15.1, 14.6, 17.5],
  suzuka_2026: [17.1, 15.6, 17.6],
  bahrain_2026: [14.5, 17.3, 15],
  jeddah_2026: [17.7, 17.7, 18.2],
  miami_2026: [14.1, 17.3, 15.5],
  montreal_2026: [12.4, 12.4, 12.8],
  monaco_2026: [9.5, 9.5, 9.8],
  barcelona_2026: [13.3, 13.3, 13.7],
  red_bull_ring_2026: [12.3, 12.3, 12.7],
  silverstone_2026: [16.8, 16.8, 17.4],
  spa_2026: [20, 20, 20.6],
  hungaroring_2026: [12.5, 12.5, 12.9],
  zandvoort_2026: [12.2, 12.2, 12.5],
  monza_2026: [13, 13, 24.1],
  madrid_2026: [15.6, 15.6, 16.1],
  baku_2026: [17.2, 17.2, 17.7],
  singapore_2026: [14.1, 14.1, 14.5],
  austin_2026: [15.7, 15.7, 16.2],
  mexico_2026: [12.3, 12.3, 12.7],
  interlagos_2026: [12.3, 12.3, 12.7],
  las_vegas_2026: [17.7, 17.7, 18.3],
  qatar_2026: [15.4, 15.4, 15.8],
  yas_marina_2026: [15.1, 15.1, 15.5],
  imola_wec: [13.6, 14, 14.9],
  nurburgring_gp: [14.7, 14.7, 15.2],
  nurburgring_nordschleife: [59.7, 61.5, 59.7],
  le_mans_sarthe: [36.7, 39.1, 42.6],
  bathurst_mount_panorama: [18.3, 18.3, 17.2],
  laguna_seca: [10.6, 10.3, 10.3],
  daytona_road_course: [15.9, 16.9, 16.9],
  sebring_wec: [17.2, 17.2, 17.7],
  fuji_speedway: [12.3, 12.6, 14.6],
  mugello: [15, 15, 15.5],
});

export function getMinValidSectorSec(trackId, sectorIndex = 0) {
  const row = trackId ? TRACK_MIN_SECTOR_SEC[trackId] : null;
  const idx = Number(sectorIndex);
  if (Array.isArray(row) && Number.isInteger(idx) && idx >= 0 && idx <= 2 && Number.isFinite(row[idx])) {
    return row[idx];
  }
  return 8.0;
}

export const RECORD_PHYSICS_CLASS_IDS = Object.freeze(Object.keys(VEHICLE_PHYSICS_PROFILES));

export function normalizePhysicsClassId(raw) {
  const key = typeof raw === 'string' ? raw.trim() : '';
  return key && Object.prototype.hasOwnProperty.call(VEHICLE_PHYSICS_PROFILES, key)
    ? key
    : DEFAULT_PHYSICS_PROFILE_ID;
}

const memoryFallbackByKey = new Map();

function resolveRecordsKey(explicitStorage = null) {
  return getScopedStorageKey(TRACK_RECORDS_STORAGE_KEY, explicitStorage);
}

function resolveS2FixKey(explicitStorage = null) {
  return getScopedStorageKey(TRACK_RECORDS_S2_FIX_KEY, explicitStorage);
}

function resolveFlyingFixKey(explicitStorage = null) {
  return getScopedStorageKey(TRACK_RECORDS_FLYING_LAP_FIX_KEY, explicitStorage);
}

function resolveTelemetryLibraryKey(explicitStorage = null) {
  return getScopedStorageKey(TELEMETRY_LIBRARY_BASE_KEY, explicitStorage);
}

const S2_FIX_AFFECTED_TRACK_IDS = new Set([
  'yas_marina_2026',
  'austin_2026',
  'red_bull_ring_2026',
  'bahrain_2026',
  'baku_2026',
  'barcelona_2026',
  'hungaroring_2026',
  'interlagos_2026',
  'jeddah_2026',
  'las_vegas_2026',
  'albert_park_2026',
  'mexico_2026',
  'miami_2026',
  'monaco_2026',
  'montreal_2026',
  'monza_2026',
  'qatar_2026',
  'shanghai_2026',
  'silverstone_2026',
  'singapore_2026',
  'spa_2026',
  'suzuka_2026',
  'zandvoort_2026',
]);

function resolveStorage(explicitStorage = null) {
  if (explicitStorage) return explicitStorage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return null;
}

function normalizeEntry(raw, includeMode = false) {
  if (!raw || typeof raw !== 'object') return null;
  const time = Number(raw.time);
  if (!Number.isFinite(time) || time <= 0) return null;

  const entry = {
    time,
    driverName:
      typeof raw.driverName === 'string' && raw.driverName.trim()
        ? raw.driverName.trim().slice(0, 32)
        : 'Pilota F1',
    driverCode:
      typeof raw.driverCode === 'string' && raw.driverCode.trim()
        ? raw.driverCode.trim().slice(0, 4).toUpperCase()
        : 'PIL',
    teamId: typeof raw.teamId === 'string' && raw.teamId ? raw.teamId : 'ferrari',
    teamName:
      typeof raw.teamName === 'string' && raw.teamName.trim()
        ? raw.teamName.trim().slice(0, 36)
        : 'F1 Team',
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  };

  if (includeMode) {
    entry.mode =
      raw.mode === 'qualifying' || raw.mode === 'race' || raw.mode === 'practice'
        ? raw.mode
        : 'practice';
  }
  return entry;
}

function buildEntry(timeSec, meta = {}, includeMode = false) {
  const entry = {
    time: Number(timeSec),
    driverName:
      typeof meta?.driverName === 'string' && meta.driverName.trim()
        ? meta.driverName.trim().slice(0, 32)
        : 'Pilota F1',
    driverCode:
      typeof meta?.driverCode === 'string' && meta.driverCode.trim()
        ? meta.driverCode.trim().replace(/\*$/, '').slice(0, 4).toUpperCase()
        : 'PIL',
    teamId: typeof meta?.teamId === 'string' && meta.teamId ? meta.teamId : 'ferrari',
    teamName:
      typeof meta?.teamName === 'string' && meta.teamName.trim()
        ? meta.teamName.trim().slice(0, 36)
        : 'F1 Team',
    updatedAt: Date.now(),
  };

  if (includeMode) {
    entry.mode =
      meta?.mode === 'qualifying' || meta?.mode === 'race' || meta?.mode === 'practice'
        ? meta.mode
        : 'practice';
  }
  return entry;
}

function createEmptyRecordBucket(raw = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawSectors = Array.isArray(src.bestSectors) ? src.bestSectors : [];
  return {
    qualifyingBestLap: normalizeEntry(src.qualifyingBestLap, false),
    raceBestLap: normalizeEntry(src.raceBestLap, false),
    practiceBestLap: normalizeEntry(src.practiceBestLap, false),
    dryBestLap: normalizeEntry(src.dryBestLap, false),
    wetBestLap: normalizeEntry(src.wetBestLap, false),
    bestSectors: [
      normalizeEntry(rawSectors[0], true),
      normalizeEntry(rawSectors[1], true),
      normalizeEntry(rawSectors[2], true),
    ],
  };
}

function hasAnyRecordInBucket(bucket) {
  if (!bucket || typeof bucket !== 'object') return false;
  return Boolean(
    bucket.qualifyingBestLap ||
    bucket.raceBestLap ||
    bucket.practiceBestLap ||
    bucket.dryBestLap ||
    bucket.wetBestLap ||
    (Array.isArray(bucket.bestSectors) && bucket.bestSectors.some(Boolean))
  );
}

function buildEntryWithClass(timeSec, meta = {}, includeMode = false, physicsClassId = null) {
  const entry = buildEntry(timeSec, meta, includeMode);
  if (physicsClassId) {
    entry.physicsClassId = normalizePhysicsClassId(physicsClassId);
  }
  return entry;
}

export function createEmptyTrackRecord(raw = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const topBucket = createEmptyRecordBucket(src);
  const rawByClass = src.byClass && typeof src.byClass === 'object' && !Array.isArray(src.byClass)
    ? src.byClass
    : null;

  const byClass = {};
  for (const cid of RECORD_PHYSICS_CLASS_IDS) {
    byClass[cid] = createEmptyRecordBucket(rawByClass ? rawByClass[cid] : null);
  }

  // Retrocompatibilità: se il record salvato è nel vecchio formato piatto (senza byClass),
  // assegna automaticamente i tempi storici a f1_modern per non perdere alcun record.
  if (!rawByClass && hasAnyRecordInBucket(topBucket)) {
    byClass[DEFAULT_PHYSICS_PROFILE_ID] = createEmptyRecordBucket(topBucket);
  }

  return {
    ...topBucket,
    byClass,
  };
}

/**
 * Pulizia one-shot sicura: rimuove eventuali record bestSectors[1] corrotti
 * sui 23 circuiti precedentemente affetti dal bug sectorSplits[1] === 0
 * (lascia intatti giri record, S1, S3 e madrid_2026).
 */
export function runS2RecordMigrationIfNeeded(explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    return false;
  }
  const s2Key = resolveS2FixKey(explicitStorage);
  const recKey = resolveRecordsKey(explicitStorage);
  try {
    if (storage.getItem(s2Key) === '1') {
      return false;
    }
    const rawJson = storage.getItem(recKey);
    if (rawJson) {
      try {
        const parsed = JSON.parse(rawJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          let dirty = false;
          for (const [trackId, rec] of Object.entries(parsed)) {
            if (!S2_FIX_AFFECTED_TRACK_IDS.has(trackId)) continue;
            if (Array.isArray(rec?.bestSectors) && rec.bestSectors[1] != null) {
              rec.bestSectors[1] = null;
              dirty = true;
            }
            if (rec?.byClass && typeof rec.byClass === 'object') {
              for (const bucket of Object.values(rec.byClass)) {
                if (Array.isArray(bucket?.bestSectors) && bucket.bestSectors[1] != null) {
                  bucket.bestSectors[1] = null;
                  dirty = true;
                }
              }
            }
          }
          if (dirty) {
            storage.setItem(recKey, JSON.stringify(parsed));
          }
        }
      } catch {
        // Ignora JSON corrotto, marca comunque migrazione eseguita
      }
    }
    storage.setItem(s2Key, '1');
    return true;
  } catch {
    return false;
  }
}

function buildBestValidSectorCandidatesFromTelemetry(storage, minRecordedAtMs = 0) {
  // key: `${trackId}::${classId}` -> [entry0 | null, entry1 | null, entry2 | null]
  const bestByTrackClass = new Map();
  if (!storage || typeof storage.getItem !== 'function') {
    return bestByTrackClass;
  }
  let rawLib = null;
  try {
    rawLib = storage.getItem(resolveTelemetryLibraryKey(storage));
  } catch {
    return bestByTrackClass;
  }
  if (!rawLib) return bestByTrackClass;

  let laps = null;
  try {
    laps = JSON.parse(rawLib);
  } catch {
    return bestByTrackClass;
  }
  if (!Array.isArray(laps)) return bestByTrackClass;

  for (const lap of laps) {
    if (!lap || typeof lap !== 'object') continue;
    if (lap.valid === false) continue;
    const trackId = typeof lap.trackId === 'string' ? lap.trackId.trim() : '';
    const lapTimeSec = Number(lap.lapTimeSec);
    if (!trackId || !Number.isFinite(lapTimeSec) || lapTimeSec < MIN_VALID_LAP_SEC) continue;

    if (minRecordedAtMs > 0 && lap.recordedAt) {
      const ts = Date.parse(lap.recordedAt);
      if (Number.isFinite(ts) && ts < minRecordedAtMs) continue;
    }

    const sectors = Array.isArray(lap.sectors) ? lap.sectors : null;
    if (!sectors || sectors.length < 3) continue;
    const s0 = Number(sectors[0]);
    const s1 = Number(sectors[1]);
    const s2 = Number(sectors[2]);
    if (!Number.isFinite(s0) || !Number.isFinite(s1) || !Number.isFinite(s2)) continue;
    if (Math.abs(s0 + s1 + s2 - lapTimeSec) > 0.6) continue;

    const secs = [s0, s1, s2];
    const classId = normalizePhysicsClassId(lap.physicsClassId);
    const mapKey = `${trackId}::${classId}`;
    let slot = bestByTrackClass.get(mapKey);
    if (!slot) {
      slot = [null, null, null];
      bestByTrackClass.set(mapKey, slot);
    }

    const rawMode = lap.sessionMode || lap.mode || 'practice';
    const mode = rawMode === 'qualifying' || rawMode === 'race' || rawMode === 'practice' ? rawMode : 'practice';
    const driverName = typeof lap.driverName === 'string' && lap.driverName.trim() ? lap.driverName.trim() : 'Pilota F1';
    const driverCode = typeof lap.driverCode === 'string' && lap.driverCode.trim()
      ? lap.driverCode.trim().replace(/\*$/, '').toUpperCase().slice(0, 4)
      : 'PIL';
    const teamId = typeof lap.teamId === 'string' && lap.teamId ? lap.teamId : 'ferrari';
    const teamName =
      typeof lap.teamName === 'string' && lap.teamName.trim()
        ? lap.teamName.trim()
        : typeof lap.carName === 'string' && lap.carName.trim()
          ? lap.carName.trim()
          : 'F1 Team';
    const updatedAt = lap.recordedAt && Number.isFinite(Date.parse(lap.recordedAt))
      ? Date.parse(lap.recordedAt)
      : Date.now();

    for (let i = 0; i < 3; i++) {
      const val = secs[i];
      if (val < getMinValidSectorSec(trackId, i)) continue;
      if (!slot[i] || val < slot[i].time - RECORD_EPSILON_SEC) {
        slot[i] = {
          time: val,
          driverName: driverName.slice(0, 32),
          driverCode,
          teamId,
          teamName: teamName.slice(0, 36),
          mode,
          physicsClassId: classId,
          updatedAt,
        };
      }
    }
  }

  return bestByTrackClass;
}

/**
 * Ripara record settore fisicamente impossibili (es. S3 = 03.733 causato dal vecchio Giro Lanciato
 * che partiva 300m prima del traguardo) sostituendoli con il miglior tempo valido post-fix trovato
 * nella libreria telemetrie salvata (`f1_2026_telemetry_library_v1`), oppure rimuovendoli se assenti.
 */
export function repairCorruptedSectorRecords(
  explicitStorage = null,
  { minRecordedAtIso = FLYING_LAP_FIX_ISO } = {}
) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    return { changed: false, repairedCount: 0, clearedCount: 0 };
  }
  const recKey = resolveRecordsKey(explicitStorage);
  const rawJson = storage.getItem(recKey);
  if (!rawJson) {
    return { changed: false, repairedCount: 0, clearedCount: 0 };
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { changed: false, repairedCount: 0, clearedCount: 0 };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { changed: false, repairedCount: 0, clearedCount: 0 };
  }

  const minRecordedAtMs = minRecordedAtIso ? Date.parse(minRecordedAtIso) : 0;
  const bestByTrackClass = buildBestValidSectorCandidatesFromTelemetry(
    storage,
    Number.isFinite(minRecordedAtMs) ? minRecordedAtMs : 0
  );

  let changed = false;
  let repairedCount = 0;
  let clearedCount = 0;

  for (const [trackId, rawRec] of Object.entries(parsed)) {
    if (!trackId || !rawRec || typeof rawRec !== 'object') continue;
    const rec = createEmptyTrackRecord(rawRec);
    let trackDirty = false;
    const repairedSectorIdx = [false, false, false];

    for (const cid of RECORD_PHYSICS_CLASS_IDS) {
      const bucket = rec.byClass[cid];
      if (!bucket || !Array.isArray(bucket.bestSectors)) continue;
      const candidates = bestByTrackClass.get(`${trackId}::${cid}`) || null;

      for (let i = 0; i < 3; i++) {
        const entry = bucket.bestSectors[i];
        if (!entry) continue;
        const minSec = getMinValidSectorSec(trackId, i);
        if (!Number.isFinite(entry.time) || entry.time < minSec) {
          repairedSectorIdx[i] = true;
          trackDirty = true;
          if (candidates && candidates[i]) {
            bucket.bestSectors[i] = { ...candidates[i] };
            repairedCount += 1;
          } else {
            bucket.bestSectors[i] = null;
            clearedCount += 1;
          }
        }
      }
    }

    // Controlla anche bestSectors piatto e riallinea con il miglior valore valido tra le classi
    for (let i = 0; i < 3; i++) {
      const flatEntry = rec.bestSectors[i];
      const minSec = getMinValidSectorSec(trackId, i);
      const flatInvalid = flatEntry && (!Number.isFinite(flatEntry.time) || flatEntry.time < minSec);
      if (!flatInvalid && !repairedSectorIdx[i]) continue;

      let bestValid = null;
      for (const cid of RECORD_PHYSICS_CLASS_IDS) {
        const e = rec.byClass[cid]?.bestSectors?.[i];
        if (e && Number.isFinite(e.time) && e.time >= minSec) {
          if (!bestValid || e.time < bestValid.time) {
            bestValid = { ...e, physicsClassId: cid };
          }
        }
      }
      if (!bestValid) {
        // Fallback: controlla la telemetria post-fix su qualsiasi classe di quel circuito
        for (const [k, slot] of bestByTrackClass.entries()) {
          if (!k.startsWith(`${trackId}::`)) continue;
          const cand = slot[i];
          if (cand && (!bestValid || cand.time < bestValid.time)) {
            bestValid = { ...cand };
          }
        }
      }

      if (flatInvalid && !repairedSectorIdx[i]) {
        if (bestValid) repairedCount += 1;
        else clearedCount += 1;
      }
      rec.bestSectors[i] = bestValid;
      trackDirty = true;
    }

    if (trackDirty) {
      parsed[trackId] = rec;
      changed = true;
    }
  }

  if (changed) {
    storage.setItem(recKey, JSON.stringify(parsed));
    memoryFallbackByKey.set(recKey, JSON.stringify(parsed));
  }

  return { changed, repairedCount, clearedCount };
}

/**
 * Migrazione one-shot sicura per sostituire/rimuovere eventuali settori impossibili
 * generati dal vecchio bug del Giro Lanciato (`03.733` ecc.).
 */
export function runFlyingLapSectorFixIfNeeded(explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    return { ran: false, changed: false, repairedCount: 0, clearedCount: 0 };
  }
  const flagKey = resolveFlyingFixKey(explicitStorage);
  try {
    if (storage.getItem(flagKey) === '1') {
      return { ran: false, changed: false, repairedCount: 0, clearedCount: 0 };
    }
    const res = repairCorruptedSectorRecords(storage);
    storage.setItem(flagKey, '1');
    return { ran: true, ...res };
  } catch {
    return { ran: false, changed: false, repairedCount: 0, clearedCount: 0 };
  }
}

/**
 * Pulizia one-shot di TUTTI i dati tempi del gioco (record pista/settori locali,
 * telemetrie personali salvate, micro-settori salvati e record cloud locali
 * delle altre piste), preservando SOLO il record mondiale di Melbourne (`albert_park_2026`).
 * NON tocca carriera, trofei, statistiche gare/vittorie, impostazioni o account.
 */
export function runGlobalTimesWipeExceptMelbourneWrIfNeeded(explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    return { ran: false, accountsWiped: 0, removedGlobalRecords: 0, keptMelbourneRecords: 0 };
  }

  try {
    if (storage.getItem(GLOBAL_TIMES_WIPE_KEEP_MELBOURNE_KEY) === '1') {
      return { ran: false, accountsWiped: 0, removedGlobalRecords: 0, keptMelbourneRecords: 0 };
    }
  } catch {
    return { ran: false, accountsWiped: 0, removedGlobalRecords: 0, keptMelbourneRecords: 0 };
  }

  const wipedAccountIds = new Set();
  // 1) Raccoglie tutti gli account registrati
  try {
    const rawReg = storage.getItem(ACCOUNTS_REGISTRY_BASE_KEY);
    if (rawReg) {
      const reg = JSON.parse(rawReg);
      if (Array.isArray(reg?.accounts)) {
        for (const acc of reg.accounts) {
          if (acc?.id) wipedAccountIds.add(String(acc.id));
        }
      }
    }
  } catch {
    // ignore malformed registry
  }

  // 2) Azzera anche eventuali chiavi account-scoped scoperte direttamente in storage
  if (typeof storage.length === 'number' && typeof storage.key === 'function') {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (typeof k !== 'string' || !k.startsWith(ACCOUNT_PREFIX)) continue;
      const suffixMatch = k.match(/^f1_2026_acc_(.+?)__(?:f1_game_track_records_v1|f1_2026_telemetry_library_v1|f1_2026_ai_coach_best_microsectors_v1)$/);
      if (suffixMatch && suffixMatch[1]) {
        wipedAccountIds.add(suffixMatch[1]);
      }
    }
  }

  const clearNamespace = (prefix) => {
    try {
      storage.setItem(`${prefix}${TRACK_RECORDS_STORAGE_KEY}`, '{}');
      storage.setItem(`${prefix}${TELEMETRY_LIBRARY_BASE_KEY}`, '[]');
      storage.setItem(`${prefix}${AI_COACH_BEST_MS_BASE_KEY}`, '{}');
      storage.setItem(`${prefix}${PENDING_CLOUD_TIMES_WIPE_KEY}`, '1');
      storage.setItem(`${prefix}${TRACK_RECORDS_S2_FIX_KEY}`, '1');
      storage.setItem(`${prefix}${TRACK_RECORDS_FLYING_LAP_FIX_KEY}`, '1');
      memoryFallbackByKey.delete(`${prefix}${TRACK_RECORDS_STORAGE_KEY}`);
    } catch {
      // ignore quota errors
    }
  };

  for (const accId of wipedAccountIds) {
    clearNamespace(`${ACCOUNT_PREFIX}${accId}__`);
  }
  // Namespace guest / legacy
  clearNamespace('');

  // 3) Pulisce il DB cloud locale mantenendo SOLO i record mondiali di Melbourne (albert_park_2026)
  let removedGlobalRecords = 0;
  let keptMelbourneRecords = 0;
  try {
    const rawCloud = storage.getItem(LOCAL_CLOUD_DB_BASE_KEY);
    if (rawCloud) {
      const db = JSON.parse(rawCloud);
      if (db && typeof db === 'object') {
        if (db.users && typeof db.users === 'object') {
          for (const userEntry of Object.values(db.users)) {
            if (!userEntry || typeof userEntry !== 'object') continue;
            if (userEntry.snapshot && typeof userEntry.snapshot === 'object') {
              userEntry.snapshot.track_records = {};
            }
            userEntry.savedTelemetries = [];
          }
        }
        if (Array.isArray(db.globalLapRecords)) {
          const kept = [];
          for (const row of db.globalLapRecords) {
            if (row && row.track_id === MELBOURNE_TRACK_ID) {
              kept.push(row);
              keptMelbourneRecords += 1;
            } else {
              removedGlobalRecords += 1;
            }
          }
          db.globalLapRecords = kept;
        }
        storage.setItem(LOCAL_CLOUD_DB_BASE_KEY, JSON.stringify(db));
      }
    }
  } catch {
    // ignore malformed local cloud db
  }

  try {
    storage.setItem(GLOBAL_TIMES_WIPE_KEEP_MELBOURNE_KEY, '1');
  } catch {
    // ignore quota errors
  }

  return {
    ran: true,
    accountsWiped: wipedAccountIds.size,
    removedGlobalRecords,
    keptMelbourneRecords,
  };
}

export function loadAllTrackRecords(explicitStorage = null) {
  runS2RecordMigrationIfNeeded(explicitStorage);
  runFlyingLapSectorFixIfNeeded(explicitStorage);
  const storage = resolveStorage(explicitStorage);
  const recKey = resolveRecordsKey(explicitStorage);
  let rawJson = null;
  if (storage && typeof storage.getItem === 'function') {
    rawJson = storage.getItem(recKey);
  } else {
    rawJson = memoryFallbackByKey.get(recKey) || null;
  }

  if (!rawJson) return {};

  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const normalized = {};
    for (const [trackId, rec] of Object.entries(parsed)) {
      if (trackId) {
        normalized[trackId] = createEmptyTrackRecord(rec);
      }
    }
    return normalized;
  } catch {
    return {};
  }
}

export function saveAllTrackRecords(recordsMap, explicitStorage = null) {
  const normalized = {};
  if (recordsMap && typeof recordsMap === 'object') {
    for (const [trackId, rec] of Object.entries(recordsMap)) {
      if (trackId) {
        normalized[trackId] = createEmptyTrackRecord(rec);
      }
    }
  }
  const serialized = JSON.stringify(normalized);
  const recKey = resolveRecordsKey(explicitStorage);
  memoryFallbackByKey.set(recKey, serialized);
  const storage = resolveStorage(explicitStorage);
  if (storage && typeof storage.setItem === 'function') {
    storage.setItem(recKey, serialized);
  }
  return normalized;
}

export function getTrackRecord(trackId, explicitStorage = null, physicsClassId = null) {
  const full = !trackId
    ? createEmptyTrackRecord()
    : createEmptyTrackRecord(loadAllTrackRecords(explicitStorage)[trackId]);
  if (physicsClassId) {
    const cid = normalizePhysicsClassId(physicsClassId);
    const bucket = full.byClass?.[cid] || createEmptyRecordBucket();
    return {
      ...createEmptyRecordBucket(bucket),
      physicsClassId: cid,
    };
  }
  return full;
}

export function getTrackClassSummary(trackId, explicitStorage = null) {
  const full = getTrackRecord(trackId, explicitStorage);
  return RECORD_PHYSICS_CLASS_IDS.map((classId) => {
    const profile = VEHICLE_PHYSICS_PROFILES[classId];
    const bucket = full.byClass?.[classId] || createEmptyRecordBucket();
    const candidates = [
      bucket.qualifyingBestLap,
      bucket.raceBestLap,
      bucket.practiceBestLap,
    ].filter((e) => e && Number.isFinite(e.time));
    const bestLap =
      candidates.length > 0
        ? candidates.reduce((a, b) => (a.time <= b.time ? a : b))
        : null;
    return {
      classId,
      label: profile?.label || classId,
      shortLabel: profile?.shortLabel || classId,
      hasAnyRecord: hasAnyRecordInBucket(bucket),
      bestLap,
      ...bucket,
    };
  });
}

function getLapFieldForMode(sessionMode) {
  if (sessionMode === 'qualifying') return { field: 'qualifyingBestLap', category: 'qualifying' };
  if (sessionMode === 'race') return { field: 'raceBestLap', category: 'race' };
  return { field: 'practiceBestLap', category: 'practice' };
}

export function evaluateSectorRecord(
  trackId,
  sectorIndex,
  durationSec,
  meta = {},
  explicitStorage = null
) {
  const idx = Number(sectorIndex);
  const classId = normalizePhysicsClassId(meta?.physicsClassId);
  const minValidSectorSec = getMinValidSectorSec(trackId, idx);
  if (
    !trackId ||
    !Number.isInteger(idx) ||
    idx < 0 ||
    idx > 2 ||
    !Number.isFinite(durationSec) ||
    durationSec < minValidSectorSec
  ) {
    return {
      isNewRecord: false,
      isFirstRecord: false,
      physicsClassId: classId,
      sectorIndex: idx,
      time: durationSec,
      previousTime: null,
      delta: null,
      record: getTrackRecord(trackId, explicitStorage, classId),
    };
  }

  const all = loadAllTrackRecords(explicitStorage);
  const record = createEmptyTrackRecord(all[trackId]);
  const bucket = record.byClass[classId] || createEmptyRecordBucket();
  const prev = bucket.bestSectors[idx];

  // Aggiorna anche il miglior settore assoluto piatto (retrocompatibilità)
  const prevOverall = record.bestSectors[idx];
  let overallUpdated = false;
  if (prevOverall === null || durationSec < prevOverall.time - RECORD_EPSILON_SEC) {
    record.bestSectors[idx] = buildEntryWithClass(durationSec, meta, true, classId);
    overallUpdated = true;
  }

  if (prev === null || durationSec < prev.time - RECORD_EPSILON_SEC) {
    bucket.bestSectors[idx] = buildEntryWithClass(durationSec, meta, true, classId);
    record.byClass[classId] = bucket;
    all[trackId] = record;
    saveAllTrackRecords(all, explicitStorage);
    return {
      isNewRecord: true,
      isFirstRecord: prev === null,
      physicsClassId: classId,
      sectorIndex: idx,
      time: durationSec,
      previousTime: prev?.time ?? null,
      delta: prev ? durationSec - prev.time : null,
      record: { ...createEmptyRecordBucket(bucket), physicsClassId: classId },
    };
  }

  if (overallUpdated) {
    all[trackId] = record;
    saveAllTrackRecords(all, explicitStorage);
  }

  return {
    isNewRecord: false,
    isFirstRecord: false,
    physicsClassId: classId,
    sectorIndex: idx,
    time: durationSec,
    previousTime: prev.time,
    delta: durationSec - prev.time,
    record: { ...createEmptyRecordBucket(bucket), physicsClassId: classId },
  };
}

export function evaluateLapRecord(
  trackId,
  sessionMode,
  lapTimeSec,
  meta = {},
  explicitStorage = null
) {
  const { field, category } = getLapFieldForMode(sessionMode);
  const classId = normalizePhysicsClassId(meta?.physicsClassId);
  if (!trackId || !Number.isFinite(lapTimeSec) || lapTimeSec < MIN_VALID_LAP_SEC) {
    return {
      isNewRecord: false,
      isFirstRecord: false,
      isOverallTrackRecord: false,
      physicsClassId: classId,
      category,
      time: lapTimeSec,
      previousTime: null,
      delta: null,
      record: getTrackRecord(trackId, explicitStorage, classId),
    };
  }

  const all = loadAllTrackRecords(explicitStorage);
  const record = createEmptyTrackRecord(all[trackId]);
  const bucket = record.byClass[classId] || createEmptyRecordBucket();
  const prev = bucket[field];

  // Miglior giro per condizione meteo nella classe specifica
  const weatherField = meta?.weather === 'rain' ? 'wetBestLap' : 'dryBestLap';
  const prevWeather = bucket[weatherField];
  let weatherUpdated = false;
  if (prevWeather === null || lapTimeSec < prevWeather.time - RECORD_EPSILON_SEC) {
    bucket[weatherField] = buildEntryWithClass(lapTimeSec, { ...meta, mode: category }, false, classId);
    weatherUpdated = true;
  }

  // Aggiorna anche i campi piatti assoluti per retrocompatibilità
  let overallUpdated = false;
  const prevOverallField = record[field];
  if (prevOverallField === null || lapTimeSec < prevOverallField.time - RECORD_EPSILON_SEC) {
    record[field] = buildEntryWithClass(lapTimeSec, { ...meta, mode: category }, false, classId);
    overallUpdated = true;
  }
  const prevOverallWeather = record[weatherField];
  if (prevOverallWeather === null || lapTimeSec < prevOverallWeather.time - RECORD_EPSILON_SEC) {
    record[weatherField] = buildEntryWithClass(lapTimeSec, { ...meta, mode: category }, false, classId);
    overallUpdated = true;
  }

  const existingClassTimes = [
    bucket.qualifyingBestLap?.time,
    bucket.raceBestLap?.time,
    bucket.practiceBestLap?.time,
  ].filter((t) => Number.isFinite(t));
  const prevClassOverallBest = existingClassTimes.length > 0 ? Math.min(...existingClassTimes) : null;

  if (prev === null || lapTimeSec < prev.time - RECORD_EPSILON_SEC) {
    bucket[field] = buildEntryWithClass(lapTimeSec, { ...meta, mode: category }, false, classId);
    record.byClass[classId] = bucket;
    all[trackId] = record;
    saveAllTrackRecords(all, explicitStorage);
    return {
      isNewRecord: true,
      isFirstRecord: prev === null,
      isOverallTrackRecord:
        prevClassOverallBest === null || lapTimeSec < prevClassOverallBest - RECORD_EPSILON_SEC,
      physicsClassId: classId,
      category,
      time: lapTimeSec,
      previousTime: prev?.time ?? null,
      delta: prev ? lapTimeSec - prev.time : null,
      record: { ...createEmptyRecordBucket(bucket), physicsClassId: classId },
    };
  }

  if (weatherUpdated || overallUpdated) {
    record.byClass[classId] = bucket;
    all[trackId] = record;
    saveAllTrackRecords(all, explicitStorage);
  }

  return {
    isNewRecord: false,
    isFirstRecord: false,
    isOverallTrackRecord: false,
    physicsClassId: classId,
    category,
    time: lapTimeSec,
    previousTime: prev.time,
    delta: lapTimeSec - prev.time,
    record: { ...createEmptyRecordBucket(bucket), physicsClassId: classId },
  };
}

export function getTheoreticalBestLap(record) {
  if (!record || !Array.isArray(record.bestSectors)) return null;
  const s0 = record.bestSectors[0]?.time;
  const s1 = record.bestSectors[1]?.time;
  const s2 = record.bestSectors[2]?.time;
  if (!Number.isFinite(s0) || !Number.isFinite(s1) || !Number.isFinite(s2)) {
    return null;
  }
  return s0 + s1 + s2;
}

export function resetTrackRecords(trackId = null, explicitStorage = null, physicsClassId = null) {
  if (!trackId) {
    return saveAllTrackRecords({}, explicitStorage);
  }
  const all = loadAllTrackRecords(explicitStorage);
  if (physicsClassId && all[trackId]) {
    const cid = normalizePhysicsClassId(physicsClassId);
    const rec = createEmptyTrackRecord(all[trackId]);
    rec.byClass[cid] = createEmptyRecordBucket();
    // Ricalcola i campi piatti assoluti dalle classi rimanenti
    const merged = createEmptyRecordBucket();
    for (const otherId of RECORD_PHYSICS_CLASS_IDS) {
      const b = rec.byClass[otherId];
      for (const f of ['qualifyingBestLap', 'raceBestLap', 'practiceBestLap', 'dryBestLap', 'wetBestLap']) {
        if (b[f] && (!merged[f] || b[f].time < merged[f].time)) merged[f] = b[f];
      }
      for (let i = 0; i < 3; i++) {
        if (b.bestSectors[i] && (!merged.bestSectors[i] || b.bestSectors[i].time < merged.bestSectors[i].time)) {
          merged.bestSectors[i] = b.bestSectors[i];
        }
      }
    }
    all[trackId] = { ...merged, byClass: rec.byClass };
    return saveAllTrackRecords(all, explicitStorage);
  }
  delete all[trackId];
  return saveAllTrackRecords(all, explicitStorage);
}

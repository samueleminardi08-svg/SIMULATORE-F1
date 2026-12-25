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
export const MIN_VALID_SECTOR_SEC = 2.0;
export const MIN_VALID_LAP_SEC = 15.0;
export const RECORD_EPSILON_SEC = 0.0005;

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

export function loadAllTrackRecords(explicitStorage = null) {
  runS2RecordMigrationIfNeeded(explicitStorage);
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
  if (
    !trackId ||
    !Number.isInteger(idx) ||
    idx < 0 ||
    idx > 2 ||
    !Number.isFinite(durationSec) ||
    durationSec < MIN_VALID_SECTOR_SEC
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

/**
 * Libreria Telemetrie Personali dell'Account Attivo (`localStorage` scoped per account + sync Cloud):
 * - Salva fino a 36 giri telemetrici completi per account (pronti per confronti immediati
 *   sia dalla Top 20 in Track Select sia dalla sezione dedicata TELEMETRIA).
 * - Compatibile sia con browser (`window.localStorage`) sia con `explicitStorage` nei test Node.js.
 */

import { getScopedStorageKey } from '../career/AccountStorage.js';
import { normalizeTelemetryLap } from './TelemetryFormat.js';

export const TELEMETRY_LIBRARY_STORAGE_KEY = 'f1_2026_telemetry_library_v1';
export const MAX_SAVED_TELEMETRIES = 36;

const memoryFallbackByKey = new Map();

function resolveStorage(explicitStorage = null) {
  if (explicitStorage) return explicitStorage;
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  return null;
}

function resolveKey(explicitStorage = null) {
  return getScopedStorageKey(TELEMETRY_LIBRARY_STORAGE_KEY, explicitStorage);
}

export function listSavedTelemetries(explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  const key = resolveKey(explicitStorage);
  let raw = null;
  if (storage && typeof storage.getItem === 'function') {
    raw = storage.getItem(key);
  } else {
    raw = memoryFallbackByKey.get(key) || null;
  }
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const list = [];
    for (const item of parsed) {
      const norm = normalizeTelemetryLap(item);
      if (norm) list.push(norm);
    }
    return list;
  } catch {
    return [];
  }
}

export function replaceSavedTelemetries(laps = [], explicitStorage = null) {
  const dedup = new Map();
  for (const raw of Array.isArray(laps) ? laps : []) {
    const norm = normalizeTelemetryLap(raw);
    if (norm && !dedup.has(norm.id)) {
      dedup.set(norm.id, norm);
    }
  }
  let list = [...dedup.values()]
    .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)))
    .slice(0, MAX_SAVED_TELEMETRIES);

  const storage = resolveStorage(explicitStorage);
  const key = resolveKey(explicitStorage);
  let serialized = JSON.stringify(list);
  memoryFallbackByKey.set(key, serialized);

  if (storage && typeof storage.setItem === 'function') {
    while (list.length >= 0) {
      try {
        storage.setItem(key, serialized);
        break;
      } catch {
        // Quota exceeded: drop oldest entry and retry
        if (list.length === 0) break;
        list = list.slice(0, list.length - 1);
        serialized = JSON.stringify(list);
        memoryFallbackByKey.set(key, serialized);
      }
    }
  }
  return list;
}

export function saveTelemetryToLibrary(rawLap, explicitStorage = null) {
  const norm = normalizeTelemetryLap(rawLap);
  if (!norm) return null;
  const existing = listSavedTelemetries(explicitStorage).filter((item) => item.id !== norm.id);
  const updated = [{ ...norm, source: 'library' }, ...existing];
  replaceSavedTelemetries(updated, explicitStorage);
  return norm;
}

export function deleteSavedTelemetry(lapId, explicitStorage = null) {
  if (!lapId) return listSavedTelemetries(explicitStorage);
  const next = listSavedTelemetries(explicitStorage).filter((item) => item.id !== lapId);
  return replaceSavedTelemetries(next, explicitStorage);
}

export function getSavedTelemetryById(lapId, explicitStorage = null) {
  if (!lapId) return null;
  return listSavedTelemetries(explicitStorage).find((item) => item.id === lapId) || null;
}

export function hasSavedTelemetry(lapId, explicitStorage = null) {
  return Boolean(getSavedTelemetryById(lapId, explicitStorage));
}

export function findSavedTelemetriesByTrack(trackId, explicitStorage = null) {
  const all = listSavedTelemetries(explicitStorage);
  if (!trackId) return all;
  return all
    .filter((item) => item.trackId === trackId)
    .sort((a, b) => a.lapTimeSec - b.lapTimeSec);
}

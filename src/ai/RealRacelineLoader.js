/**
 * Loader asincrono on-demand delle traiettorie ideali reali da `public/assets/racelines/<trackId>.json`.
 * Evita di includere ~416 KB di dati statici nel bundle JavaScript iniziale.
 */

import { assetManager3D } from '../rendering/AssetManager3D.js';

const _racelineCache = new Map();
const _inflightPromises = new Map();

function toFloat32OrNull(arr) {
  return Array.isArray(arr) && arr.length > 0 ? new Float32Array(arr) : null;
}

/**
 * Restituisce sincronamente i dati raceline già caricati in cache (oppure null).
 * @param {string} trackId
 */
export function getCachedRealRacelineData(trackId) {
  if (!trackId) return null;
  return _racelineCache.get(trackId) || null;
}

/**
 * Carica e mette in cache la raceline reale di un singolo circuito on-demand.
 * @param {string} trackId
 * @returns {Promise<object | null>}
 */
export async function loadRealRacelineData(trackId) {
  if (!trackId) return null;
  if (_racelineCache.has(trackId)) {
    return _racelineCache.get(trackId);
  }
  if (_inflightPromises.has(trackId)) {
    return _inflightPromises.get(trackId);
  }
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return null;
  }

  const url = assetManager3D.resolvePublicUrl(`assets/racelines/${trackId}.json`);
  const promise = fetch(url, { cache: 'default' })
    .then(async (res) => {
      if (!res.ok) return null;
      const json = await res.json();
      const lateralOffset = toFloat32OrNull(json?.lateralOffset);
      const vTarget = toFloat32OrNull(json?.vTarget);
      if (!lateralOffset || !vTarget) return null;
      const parsed = {
        source: json.source || 'real',
        sourceRef: json.sourceRef || '',
        sampleCount: Number(json.sampleCount) || lateralOffset.length,
        alignmentRmsM: Number(json.alignmentRmsM) || 0,
        lateralOffset,
        leftWidth: toFloat32OrNull(json?.leftWidth),
        rightWidth: toFloat32OrNull(json?.rightWidth),
        vTarget,
      };
      _racelineCache.set(trackId, parsed);
      return parsed;
    })
    .catch(() => null)
    .finally(() => {
      _inflightPromises.delete(trackId);
    });

  _inflightPromises.set(trackId, promise);
  return promise;
}

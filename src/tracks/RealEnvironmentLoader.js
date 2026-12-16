/**
 * Loader asincrono con cache in memoria per i layout ambientali reali (tribune e alberi OpenStreetMap)
 * generati in `public/assets/environment/<trackId>.json`.
 */

import { assetManager3D } from '../rendering/AssetManager3D.js';

const ENVIRONMENT_CACHE = new Map();
const IN_FLIGHT = new Map();

export function resolveRealEnvironmentUrl(trackId, prefixOverride) {
  const relPath = `assets/environment/${encodeURIComponent(trackId)}.json`;
  return prefixOverride === undefined
    ? assetManager3D.resolvePublicUrl(relPath)
    : assetManager3D.resolvePublicUrl(relPath, prefixOverride);
}

export function getCachedRealEnvironmentData(trackId) {
  if (!trackId) return null;
  return ENVIRONMENT_CACHE.get(trackId) || null;
}

export async function loadRealEnvironmentData(trackId) {
  if (!trackId) return null;
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return null;
  }
  if (ENVIRONMENT_CACHE.has(trackId)) {
    return ENVIRONMENT_CACHE.get(trackId);
  }
  if (IN_FLIGHT.has(trackId)) {
    return IN_FLIGHT.get(trackId);
  }

  const primaryPrefix = assetManager3D._publicPrefix;
  const fallbackPrefix = primaryPrefix === 'public/' ? '' : 'public/';
  const primaryUrl = resolveRealEnvironmentUrl(trackId, primaryPrefix);

  const promise = fetch(primaryUrl, { cache: 'default' })
    .then(async (res) => {
      if (res.ok) return res.json();
      const altUrl = resolveRealEnvironmentUrl(trackId, fallbackPrefix);
      const altRes = await fetch(altUrl, { cache: 'default' });
      if (!altRes.ok) return null;
      return altRes.json();
    })
    .then((data) => {
      if (!data || typeof data !== 'object') return null;
      ENVIRONMENT_CACHE.set(trackId, data);
      return data;
    })
    .catch(() => null)
    .finally(() => {
      IN_FLIGHT.delete(trackId);
    });

  IN_FLIGHT.set(trackId, promise);
  return promise;
}

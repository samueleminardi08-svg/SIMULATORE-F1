/**
 * Loader asincrono con cache in memoria per i layout ambientali reali (tribune e alberi OpenStreetMap)
 * generati in `public/assets/environment/<trackId>.json`.
 */

const ENVIRONMENT_CACHE = new Map();
const IN_FLIGHT = new Map();

export function getCachedRealEnvironmentData(trackId) {
  if (!trackId) return null;
  return ENVIRONMENT_CACHE.get(trackId) || null;
}

export async function loadRealEnvironmentData(trackId) {
  if (!trackId) return null;
  if (ENVIRONMENT_CACHE.has(trackId)) {
    return ENVIRONMENT_CACHE.get(trackId);
  }
  if (IN_FLIGHT.has(trackId)) {
    return IN_FLIGHT.get(trackId);
  }

  const base =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const url = `${normalizedBase}assets/environment/${encodeURIComponent(trackId)}.json`;

  const promise = fetch(url, { cache: 'default' })
    .then(async (res) => {
      if (!res.ok) return null;
      const data = await res.json();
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

/**
 * Configurazione Supabase per Account Cloud Multi-PC e Classifica Mondiale Top 20.
 * - Legge automaticamente `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` da `.env` / build CI.
 * - Supporta anche override runtime in `localStorage` (`f1_2026_supabase_runtime_cfg_v1`) così
 *   l'utente può collegare il proprio progetto Supabase direttamente dalle impostazioni Cloud
 *   senza dover ricompilare il bundle.
 */

export const SUPABASE_RUNTIME_CONFIG_KEY = 'f1_2026_supabase_runtime_cfg_v1';

function readEnv(key) {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env[key] === 'string') {
      return import.meta.env[key].trim();
    }
  } catch {
    // Node.js headless fallback
  }
  if (typeof process !== 'undefined' && process.env && typeof process.env[key] === 'string') {
    return process.env[key].trim();
  }
  return '';
}

function resolveStorage(explicitStorage = null) {
  if (explicitStorage) return explicitStorage;
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  return null;
}

export function getSupabaseConfig(explicitStorage = null) {
  const envUrl = readEnv('VITE_SUPABASE_URL');
  const envAnonKey = readEnv('VITE_SUPABASE_ANON_KEY');

  let runtimeUrl = '';
  let runtimeAnonKey = '';
  const storage = resolveStorage(explicitStorage);
  if (storage && typeof storage.getItem === 'function') {
    try {
      const raw = storage.getItem(SUPABASE_RUNTIME_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          runtimeUrl = typeof parsed.url === 'string' ? parsed.url.trim() : '';
          runtimeAnonKey = typeof parsed.anonKey === 'string' ? parsed.anonKey.trim() : '';
        }
      }
    } catch {
      // Ignore malformed config
    }
  }

  const url = (runtimeUrl || envUrl || '').replace(/\/+$/, '');
  const anonKey = runtimeAnonKey || envAnonKey || '';
  const configured = Boolean(url && anonKey && /^https?:\/\//i.test(url));

  return {
    url,
    anonKey,
    configured,
    source: runtimeUrl && runtimeAnonKey ? 'runtime' : envUrl && envAnonKey ? 'env' : 'none',
  };
}

export function saveSupabaseRuntimeConfig({ url = '', anonKey = '' } = {}, explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  const cleanUrl = String(url || '').trim().replace(/\/+$/, '');
  const cleanKey = String(anonKey || '').trim();
  if (!storage || typeof storage.setItem !== 'function') {
    return getSupabaseConfig(explicitStorage);
  }
  try {
    if (!cleanUrl && !cleanKey) {
      storage.removeItem?.(SUPABASE_RUNTIME_CONFIG_KEY);
    } else {
      storage.setItem(
        SUPABASE_RUNTIME_CONFIG_KEY,
        JSON.stringify({ url: cleanUrl, anonKey: cleanKey })
      );
    }
  } catch {
    // Ignore quota errors
  }
  return getSupabaseConfig(explicitStorage);
}

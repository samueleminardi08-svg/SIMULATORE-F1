/**
 * Gestione Account Personali Isolati per Visitatori (GitHub Pages & Multi-Profilo locale):
 * - Esegue al boot una pulizia one-shot delle vecchie chiavi globali legacy (`f1_game_*_v1`)
 *   azzerando completamente i dati residui per ogni nuovo rilascio.
 * - Ogni visitatore riceve un `accountId` univoco con storage isolato su localStorage:
 *   Carriera, Trofei, Record Pista, Statistiche e Impostazioni appartengono solo a quell'account.
 * - Node.js headless safe con supporto `explicitStorage` per i test automatizzati.
 */

export const ACCOUNTS_REGISTRY_KEY = 'f1_2026_accounts_registry_v2';
export const GLOBAL_WIPE_FLAG_KEY = 'f1_2026_clean_wipe_v2';
export const ACCOUNT_KEY_PREFIX = 'f1_2026_acc_';

export const LEGACY_GLOBAL_STORAGE_KEYS = Object.freeze([
  'f1_game_career_v1',
  'f1_game_track_records_v1',
  'f1_game_track_records_s2_fix_v1',
  'f1_game_hud_layout_v1',
  'f1_game_keybindings_v1',
  'f1_game_physics_settings_v1',
  'f1_game_default_camera_v1',
  'f1_game_dynamic_racing_line_v1',
  'f1_2026_graphics_quality_v1',
  'f1_2026_night_quality_v1',
  'f1_2026_sky_preset_v1',
  'f1_game_audio_muted_v1',
]);

let memoryRegistryJson = null;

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

function removeKeySafe(storage, key) {
  if (!storage || !key) return;
  try {
    if (typeof storage.removeItem === 'function') {
      storage.removeItem(key);
    } else if (typeof storage.delete === 'function') {
      storage.delete(key);
    } else if (typeof storage.setItem === 'function') {
      storage.setItem(key, '');
    }
  } catch {
    // Ignore storage removal errors
  }
}

export function deriveAccountCode(name = 'Pilota') {
  const cleaned = String(name || 'Pilota')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase();
  if (!cleaned) return 'PIL';
  return cleaned.slice(0, 3).padEnd(3, 'X');
}

export function generateAccountId() {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `acc_${ts}_${rand}`;
}

export function createEmptyAccountQuickStats(raw = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    races: Math.max(0, Math.floor(Number(src.races) || 0)),
    wins: Math.max(0, Math.floor(Number(src.wins) || 0)),
    podiums: Math.max(0, Math.floor(Number(src.podiums) || 0)),
    mpRaces: Math.max(0, Math.floor(Number(src.mpRaces) || 0)),
    mpWins: Math.max(0, Math.floor(Number(src.mpWins) || 0)),
    totalLaps: Math.max(0, Math.floor(Number(src.totalLaps) || 0)),
  };
}

function normalizeAccountEntry(raw, fallbackIdx = 0) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const id =
    typeof src.id === 'string' && src.id.trim()
      ? src.id.trim().replace(/[^a-zA-Z0-9_-]/g, '')
      : generateAccountId();
  const name =
    typeof src.name === 'string' && src.name.trim()
      ? src.name.trim().slice(0, 24)
      : `Pilota ${fallbackIdx + 1}`;
  const nowIso = new Date().toISOString();
  return {
    id,
    name,
    code:
      typeof src.code === 'string' && src.code.trim()
        ? src.code.trim().toUpperCase().slice(0, 4)
        : deriveAccountCode(name),
    preferredTeamId:
      typeof src.preferredTeamId === 'string' && src.preferredTeamId.trim()
        ? src.preferredTeamId.trim()
        : 'ferrari',
    preferredDriverId:
      typeof src.preferredDriverId === 'string' && src.preferredDriverId.trim()
        ? src.preferredDriverId.trim()
        : 'leclerc',
    createdAt: typeof src.createdAt === 'string' && src.createdAt ? src.createdAt : nowIso,
    lastActiveAt: typeof src.lastActiveAt === 'string' && src.lastActiveAt ? src.lastActiveAt : nowIso,
    quickStats: createEmptyAccountQuickStats(src.quickStats),
  };
}

export function createDefaultPersonalAccount(overrides = {}) {
  return normalizeAccountEntry({
    id: overrides.id || generateAccountId(),
    name: overrides.name || 'Pilota F1',
    code: overrides.code || deriveAccountCode(overrides.name || 'Pilota F1'),
    preferredTeamId: overrides.preferredTeamId || 'ferrari',
    preferredDriverId: overrides.preferredDriverId || 'leclerc',
    quickStats: overrides.quickStats || null,
  });
}

function normalizeRegistry(raw = null) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawAccounts = Array.isArray(src.accounts) ? src.accounts : [];
  const dedup = new Map();
  rawAccounts.forEach((entry, idx) => {
    const norm = normalizeAccountEntry(entry, idx);
    if (!dedup.has(norm.id)) {
      dedup.set(norm.id, norm);
    }
  });

  if (dedup.size === 0) {
    const starter = createDefaultPersonalAccount({ name: 'Pilota F1' });
    dedup.set(starter.id, starter);
    return {
      version: 2,
      needsOnboarding: src.needsOnboarding !== false,
      activeAccountId: starter.id,
      accounts: [starter],
    };
  }

  const accounts = [...dedup.values()];
  const activeExists = accounts.some((a) => a.id === src.activeAccountId);
  return {
    version: 2,
    needsOnboarding: Boolean(src.needsOnboarding),
    activeAccountId: activeExists ? src.activeAccountId : accounts[0].id,
    accounts,
  };
}

export function saveAccountsRegistry(registry, explicitStorage = null) {
  const normalized = normalizeRegistry(registry);
  const serialized = JSON.stringify(normalized);
  memoryRegistryJson = serialized;
  const storage = resolveStorage(explicitStorage);
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(ACCOUNTS_REGISTRY_KEY, serialized);
    } catch {
      // Ignore quota errors
    }
  }
  return normalized;
}

/**
 * Rimuove una sola volta tutte le vecchie chiavi globali legacy
 * e azzera eventuali vecchi salvataggi prima dell'introduzione del sistema multi-account v2.
 */
export function purgeLegacyGlobalStorage(explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    return false;
  }
  try {
    if (storage.getItem(GLOBAL_WIPE_FLAG_KEY) === '1') {
      return false;
    }
    for (const key of LEGACY_GLOBAL_STORAGE_KEYS) {
      removeKeySafe(storage, key);
    }
    storage.setItem(GLOBAL_WIPE_FLAG_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

export function initAccountSystem(explicitStorage = null) {
  purgeLegacyGlobalStorage(explicitStorage);
  const storage = resolveStorage(explicitStorage);
  let rawJson = null;
  if (storage && typeof storage.getItem === 'function') {
    rawJson = storage.getItem(ACCOUNTS_REGISTRY_KEY);
  } else {
    rawJson = memoryRegistryJson;
  }

  if (!rawJson) {
    const initial = normalizeRegistry({ needsOnboarding: true, accounts: [] });
    return saveAccountsRegistry(initial, explicitStorage);
  }

  try {
    const parsed = JSON.parse(rawJson);
    const normalized = normalizeRegistry(parsed);
    if (!parsed || typeof parsed !== 'object' || normalized.activeAccountId !== parsed.activeAccountId) {
      return saveAccountsRegistry(normalized, explicitStorage);
    }
    return normalized;
  } catch {
    const initial = normalizeRegistry({ needsOnboarding: true, accounts: [] });
    return saveAccountsRegistry(initial, explicitStorage);
  }
}

export function loadAccountsRegistry(explicitStorage = null) {
  return initAccountSystem(explicitStorage);
}

export function getActiveAccount(explicitStorage = null) {
  const reg = loadAccountsRegistry(explicitStorage);
  return reg.accounts.find((a) => a.id === reg.activeAccountId) || reg.accounts[0];
}

export function listPersonalAccounts(explicitStorage = null) {
  return loadAccountsRegistry(explicitStorage).accounts;
}

export function needsAccountOnboarding(explicitStorage = null) {
  return Boolean(loadAccountsRegistry(explicitStorage).needsOnboarding);
}

export function completeAccountOnboarding(
  { name, teamId, driverId } = {},
  explicitStorage = null
) {
  const reg = loadAccountsRegistry(explicitStorage);
  const active = reg.accounts.find((a) => a.id === reg.activeAccountId) || reg.accounts[0];
  const cleanName =
    typeof name === 'string' && name.trim() ? name.trim().slice(0, 24) : active.name || 'Pilota F1';
  const nextAccounts = reg.accounts.map((acc) =>
    acc.id === active.id
      ? normalizeAccountEntry({
          ...acc,
          name: cleanName,
          code: deriveAccountCode(cleanName),
          ...(teamId ? { preferredTeamId: teamId } : {}),
          ...(driverId ? { preferredDriverId: driverId } : {}),
          lastActiveAt: new Date().toISOString(),
        })
      : acc
  );
  return saveAccountsRegistry(
    {
      ...reg,
      needsOnboarding: false,
      activeAccountId: active.id,
      accounts: nextAccounts,
    },
    explicitStorage
  );
}

export function createPersonalAccount(
  { name = 'Nuovo Pilota', teamId = 'ferrari', driverId = 'leclerc' } = {},
  explicitStorage = null
) {
  const reg = loadAccountsRegistry(explicitStorage);
  const cleanName =
    typeof name === 'string' && name.trim()
      ? name.trim().slice(0, 24)
      : `Pilota ${reg.accounts.length + 1}`;
  const created = createDefaultPersonalAccount({
    name: cleanName,
    preferredTeamId: teamId,
    preferredDriverId: driverId,
  });
  const nextReg = saveAccountsRegistry(
    {
      ...reg,
      needsOnboarding: false,
      activeAccountId: created.id,
      accounts: [...reg.accounts, created],
    },
    explicitStorage
  );
  return {
    registry: nextReg,
    account: nextReg.accounts.find((a) => a.id === created.id) || created,
  };
}

export function switchPersonalAccount(accountId, explicitStorage = null) {
  const reg = loadAccountsRegistry(explicitStorage);
  if (!reg.accounts.some((a) => a.id === accountId)) {
    return reg;
  }
  const nowIso = new Date().toISOString();
  const nextAccounts = reg.accounts.map((a) =>
    a.id === accountId ? { ...a, lastActiveAt: nowIso } : a
  );
  return saveAccountsRegistry(
    {
      ...reg,
      needsOnboarding: false,
      activeAccountId: accountId,
      accounts: nextAccounts,
    },
    explicitStorage
  );
}

export function updateActiveAccountProfile(updates = {}, explicitStorage = null) {
  const reg = loadAccountsRegistry(explicitStorage);
  const active = reg.accounts.find((a) => a.id === reg.activeAccountId) || reg.accounts[0];
  if (!active) return reg;
  const cleanName =
    typeof updates.name === 'string' && updates.name.trim()
      ? updates.name.trim().slice(0, 24)
      : active.name;
  const nextAccounts = reg.accounts.map((acc) => {
    if (acc.id !== active.id) return acc;
    return normalizeAccountEntry({
      ...acc,
      name: cleanName,
      code:
        typeof updates.code === 'string' && updates.code.trim()
          ? updates.code.trim().toUpperCase().slice(0, 4)
          : deriveAccountCode(cleanName),
      ...(updates.preferredTeamId ? { preferredTeamId: updates.preferredTeamId } : {}),
      ...(updates.preferredDriverId ? { preferredDriverId: updates.preferredDriverId } : {}),
      ...(updates.quickStats
        ? { quickStats: createEmptyAccountQuickStats(updates.quickStats) }
        : {}),
      lastActiveAt: new Date().toISOString(),
    });
  });
  return saveAccountsRegistry(
    {
      ...reg,
      accounts: nextAccounts,
    },
    explicitStorage
  );
}

export function recordPersonalSessionStats(
  { won = false, podium = false, isMultiplayer = false, lapsCompleted = 0 } = {},
  explicitStorage = null
) {
  const reg = loadAccountsRegistry(explicitStorage);
  const active = reg.accounts.find((a) => a.id === reg.activeAccountId) || reg.accounts[0];
  if (!active) return null;
  const prev = createEmptyAccountQuickStats(active.quickStats);
  const nextStats = {
    races: prev.races + 1,
    wins: prev.wins + (won ? 1 : 0),
    podiums: prev.podiums + (podium ? 1 : 0),
    mpRaces: prev.mpRaces + (isMultiplayer ? 1 : 0),
    mpWins: prev.mpWins + (isMultiplayer && won ? 1 : 0),
    totalLaps: prev.totalLaps + Math.max(0, Math.floor(Number(lapsCompleted) || 0)),
  };
  updateActiveAccountProfile({ quickStats: nextStats }, explicitStorage);
  return nextStats;
}

export function getAccountScopedKey(accountId, baseKey) {
  const safeAcc = String(accountId || 'default').replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  return `${ACCOUNT_KEY_PREFIX}${safeAcc}_${baseKey}`;
}

/**
 * Restituisce la chiave localStorage isolata per l'account attivo.
 * Se viene passato un `explicitStorage` privo di registro multi-account (es. test legacy isolati),
 * mantiene la chiave base invariata per piena retrocompatibilità.
 */
export function getScopedStorageKey(baseKey, explicitStorage = null) {
  if (explicitStorage) {
    try {
      const raw = explicitStorage.getItem?.(ACCOUNTS_REGISTRY_KEY);
      if (!raw) {
        return baseKey;
      }
      const parsed = JSON.parse(raw);
      if (parsed?.activeAccountId) {
        return getAccountScopedKey(parsed.activeAccountId, baseKey);
      }
    } catch {
      return baseKey;
    }
    return baseKey;
  }

  const storage = resolveStorage(null);
  if (!storage) {
    return getAccountScopedKey('memory', baseKey);
  }
  const active = getActiveAccount(storage);
  return getAccountScopedKey(active?.id || 'default', baseKey);
}

function clearAccountNamespaceKeys(accountId, explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || !accountId) return;
  const prefix = `${ACCOUNT_KEY_PREFIX}${String(accountId).replace(/[^a-zA-Z0-9_-]/g, '')}_`;

  for (const baseKey of LEGACY_GLOBAL_STORAGE_KEYS) {
    removeKeySafe(storage, `${prefix}${baseKey}`);
  }

  if (typeof storage.length === 'number' && typeof storage.key === 'function') {
    const matchingKeys = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(prefix)) {
        matchingKeys.push(k);
      }
    }
    for (const k of matchingKeys) {
      removeKeySafe(storage, k);
    }
  }
}

/**
 * Azzera completamente Carriera, Trofei, Record Pista, Preferenze e Statistiche
 * dell'account attualmente attivo (lasciando intatti gli altri account locali).
 */
export function resetActiveAccountAllData(explicitStorage = null) {
  const reg = loadAccountsRegistry(explicitStorage);
  const active = reg.accounts.find((a) => a.id === reg.activeAccountId) || reg.accounts[0];
  if (!active) return reg;
  clearAccountNamespaceKeys(active.id, explicitStorage);
  const nextAccounts = reg.accounts.map((acc) =>
    acc.id === active.id
      ? normalizeAccountEntry({
          ...acc,
          quickStats: createEmptyAccountQuickStats(),
          lastActiveAt: new Date().toISOString(),
        })
      : acc
  );
  return saveAccountsRegistry(
    {
      ...reg,
      accounts: nextAccounts,
    },
    explicitStorage
  );
}

export function deletePersonalAccount(accountId, explicitStorage = null) {
  const reg = loadAccountsRegistry(explicitStorage);
  clearAccountNamespaceKeys(accountId, explicitStorage);
  const remaining = reg.accounts.filter((a) => a.id !== accountId);
  if (remaining.length === 0) {
    const fresh = createDefaultPersonalAccount({ name: 'Pilota F1' });
    return saveAccountsRegistry(
      {
        version: 2,
        needsOnboarding: true,
        activeAccountId: fresh.id,
        accounts: [fresh],
      },
      explicitStorage
    );
  }
  const nextActiveId =
    reg.activeAccountId === accountId ? remaining[0].id : reg.activeAccountId;
  return saveAccountsRegistry(
    {
      ...reg,
      needsOnboarding: false,
      activeAccountId: nextActiveId,
      accounts: remaining,
    },
    explicitStorage
  );
}

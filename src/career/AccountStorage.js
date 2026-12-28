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
export const FULL_LOCAL_RESET_FLAG_KEY = 'f1_2026_full_local_reset_v1';
export const SUPABASE_RUNTIME_CFG_KEEP_KEY = 'f1_2026_supabase_runtime_cfg_v1';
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
  'f1_2026_telemetry_library_v1',
]);

export const ACCOUNT_SCOPED_SETTINGS_KEYS = Object.freeze([
  'f1_game_hud_layout_v1',
  'f1_game_keybindings_v1',
  'f1_game_physics_settings_v1',
  'f1_game_default_camera_v1',
  'f1_game_halo_column_mode_v1',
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
    username:
      typeof src.username === 'string' && src.username.trim()
        ? src.username.trim().slice(0, 24)
        : '',
    cloudUserId:
      typeof src.cloudUserId === 'string' && src.cloudUserId.trim()
        ? src.cloudUserId.trim()
        : '',
    authMode: src.authMode === 'cloud' ? 'cloud' : 'local',
    lastSyncedAt:
      typeof src.lastSyncedAt === 'string' && src.lastSyncedAt ? src.lastSyncedAt : null,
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

/**
 * Reset totale one-shot di TUTTI i dati locali del gioco nel browser:
 * account, carriera, trofei, record pista/settori, telemetrie, HUD, comandi,
 * impostazioni, DB cloud locale e sessione locale Supabase (`sb-*`).
 * NON tocca alcun dato salvato su Supabase remoto e preserva solo
 * `f1_2026_supabase_runtime_cfg_v1` (endpoint connessione).
 */
export function runFullLocalDataResetIfNeeded(explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    return { ran: false, removedCount: 0 };
  }
  try {
    if (storage.getItem(FULL_LOCAL_RESET_FLAG_KEY) === '1') {
      return { ran: false, removedCount: 0 };
    }

    const keysToRemove = [];
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (typeof k !== 'string' || !k) continue;
        if (k === FULL_LOCAL_RESET_FLAG_KEY || k === SUPABASE_RUNTIME_CFG_KEEP_KEY) continue;
        if (/^(f1_|gioco_f1_|sb-)/i.test(k)) {
          keysToRemove.push(k);
        }
      }
    }

    for (const k of keysToRemove) {
      removeKeySafe(storage, k);
    }
    for (const key of LEGACY_GLOBAL_STORAGE_KEYS) {
      removeKeySafe(storage, key);
    }
    removeKeySafe(storage, ACCOUNTS_REGISTRY_KEY);

    memoryRegistryJson = null;
    storage.setItem(FULL_LOCAL_RESET_FLAG_KEY, '1');
    storage.setItem(GLOBAL_WIPE_FLAG_KEY, '1');
    storage.setItem('f1_2026_global_times_wipe_keep_mel_wr_v1', '1');
    return { ran: true, removedCount: keysToRemove.length };
  } catch {
    return { ran: false, removedCount: 0 };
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
      ...(typeof updates.username === 'string' ? { username: updates.username } : {}),
      ...(typeof updates.cloudUserId === 'string' ? { cloudUserId: updates.cloudUserId } : {}),
      ...(updates.authMode === 'cloud' || updates.authMode === 'local'
        ? { authMode: updates.authMode }
        : {}),
      ...(updates.lastSyncedAt !== undefined ? { lastSyncedAt: updates.lastSyncedAt } : {}),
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

/**
 * Crea o aggiorna un account collegato al Cloud nel registro locale e lo imposta come attivo.
 */
export function upsertCloudAccountInRegistry(
  {
    cloudUserId,
    username = '',
    name = 'Pilota F1',
    code = '',
    preferredTeamId = 'ferrari',
    preferredDriverId = 'leclerc',
    quickStats = null,
    authMode = 'cloud',
    lastSyncedAt = null,
  } = {},
  explicitStorage = null
) {
  const reg = loadAccountsRegistry(explicitStorage);
  const safeId = cloudUserId
    ? `cloud_${String(cloudUserId).replace(/[^a-zA-Z0-9_-]/g, '')}`
    : generateAccountId();
  const cleanName =
    typeof name === 'string' && name.trim() ? name.trim().slice(0, 24) : username || 'Pilota F1';
  const existingIdx = reg.accounts.findIndex(
    (a) => a.id === safeId || (cloudUserId && a.cloudUserId === cloudUserId)
  );
  const nowIso = new Date().toISOString();

  const entry = normalizeAccountEntry({
    ...(existingIdx >= 0 ? reg.accounts[existingIdx] : {}),
    id: existingIdx >= 0 ? reg.accounts[existingIdx].id : safeId,
    name: cleanName,
    code: code || deriveAccountCode(cleanName),
    preferredTeamId: preferredTeamId || 'ferrari',
    preferredDriverId: preferredDriverId || 'leclerc',
    quickStats: quickStats || (existingIdx >= 0 ? reg.accounts[existingIdx].quickStats : null),
    username: String(username || '').trim().slice(0, 24),
    cloudUserId: String(cloudUserId || ''),
    authMode: authMode === 'cloud' ? 'cloud' : 'local',
    lastSyncedAt: lastSyncedAt || nowIso,
    lastActiveAt: nowIso,
  });

  let nextAccounts;
  if (existingIdx >= 0) {
    nextAccounts = reg.accounts.map((a, i) => (i === existingIdx ? entry : a));
  } else {
    // Se l'account attivo era un profilo ospite locale senza cloudUserId (con lo stesso nome o iniziale),
    // lo sostituiamo per evitare duplicati nel menu a tendina "Seleziona account personale"
    const activeGuest = reg.accounts.find((a) => a.id === reg.activeAccountId);
    const shouldReplaceGuest =
      (reg.needsOnboarding && reg.accounts.length === 1 && !reg.accounts[0].cloudUserId) ||
      (activeGuest &&
        !activeGuest.cloudUserId &&
        activeGuest.name.trim().toLowerCase() === cleanName.trim().toLowerCase());
    if (shouldReplaceGuest) {
      nextAccounts = reg.accounts.map((a) => (a.id === activeGuest.id ? entry : a));
    } else {
      nextAccounts = [...reg.accounts, entry];
    }
  }

  const nextReg = saveAccountsRegistry(
    {
      ...reg,
      needsOnboarding: false,
      activeAccountId: entry.id,
      accounts: nextAccounts,
    },
    explicitStorage
  );
  return {
    registry: nextReg,
    account: nextReg.accounts.find((a) => a.id === entry.id) || entry,
  };
}

/**
 * Esporta l'intero snapshot serializzabile di un account (Carriera, Record Pista,
 * tutte le Impostazioni scoped e Libreria Telemetrie) per la sincronizzazione Cloud multi-PC.
 */
export function exportAccountFullSnapshot(accountId = null, explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  const reg = loadAccountsRegistry(explicitStorage);
  const targetId = accountId || reg.activeAccountId;
  const account = reg.accounts.find((a) => a.id === targetId) || reg.accounts[0];

  const readJsonSafe = (baseKey, fallback) => {
    if (!storage || typeof storage.getItem !== 'function') return fallback;
    try {
      const raw = storage.getItem(getAccountScopedKey(account.id, baseKey));
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };

  const settings = {};
  if (storage && typeof storage.getItem === 'function') {
    for (const baseKey of ACCOUNT_SCOPED_SETTINGS_KEYS) {
      const val = storage.getItem(getAccountScopedKey(account.id, baseKey));
      if (val !== null && val !== undefined) {
        settings[baseKey] = val;
      }
    }
  }

  return {
    profile: {
      name: account.name,
      code: account.code,
      username: account.username || '',
      preferredTeamId: account.preferredTeamId,
      preferredDriverId: account.preferredDriverId,
      quickStats: createEmptyAccountQuickStats(account.quickStats),
    },
    career_state: readJsonSafe('f1_game_career_v1', null),
    track_records: readJsonSafe('f1_game_track_records_v1', {}),
    settings,
    saved_telemetries: readJsonSafe('f1_2026_telemetry_library_v1', []),
    updated_at: new Date().toISOString(),
  };
}

/**
 * Ripristina nel namespace locale di un account l'intero snapshot scaricato dal Cloud.
 */
export function importAccountFullSnapshot(accountId, snapshot = {}, explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || typeof storage.setItem !== 'function' || !accountId || !snapshot) {
    return false;
  }
  const writeSafe = (baseKey, val) => {
    try {
      storage.setItem(getAccountScopedKey(accountId, baseKey), val);
    } catch {
      // Ignore quota errors
    }
  };

  if (snapshot.career_state && typeof snapshot.career_state === 'object' && Object.keys(snapshot.career_state).length > 0) {
    writeSafe('f1_game_career_v1', JSON.stringify(snapshot.career_state));
  }
  if (snapshot.track_records && typeof snapshot.track_records === 'object') {
    writeSafe('f1_game_track_records_v1', JSON.stringify(snapshot.track_records));
    writeSafe('f1_game_track_records_s2_fix_v1', '1');
    // Forza il controllo sui record importati dal cloud dopo il ripristino di saved_telemetries
    try {
      storage.removeItem?.(getAccountScopedKey(accountId, 'f1_game_track_records_flying_fix_v1'));
    } catch {
      // Ignore storage errors
    }
  }
  if (snapshot.settings && typeof snapshot.settings === 'object') {
    for (const baseKey of ACCOUNT_SCOPED_SETTINGS_KEYS) {
      if (typeof snapshot.settings[baseKey] === 'string') {
        writeSafe(baseKey, snapshot.settings[baseKey]);
      }
    }
  }
  if (Array.isArray(snapshot.saved_telemetries)) {
    writeSafe('f1_2026_telemetry_library_v1', JSON.stringify(snapshot.saved_telemetries));
  }
  return true;
}

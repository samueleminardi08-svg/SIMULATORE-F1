/**
 * Servizio Cloud Account Multi-PC & Classifica Mondiale Top 20:
 * - Modalità 1 (Supabase): autenticazione reale Username + Password via Supabase Auth,
 *   sincronizzazione completa profilo/carriera/record/impostazioni/libreria telemetrie
 *   tra computer diversi e Classifica Mondiale Top 20 con telemetrie on-demand.
 * - Modalità 2 (Fallback Cloud Locale): quando Supabase non è ancora configurato o offline,
 *   fornisce le stesse identiche API (`register`, `login`, `logout`, `sync`, `submitGlobalLapRecord`,
 *   `fetchAllTracksWorldRecords`, `fetchTrackLeaderboard`, `fetchGlobalLapTelemetry`) tramite
 *   uno store locale condiviso tra account (`f1_2026_local_cloud_db_v1`) così ogni funzione
 *   è immediatamente utilizzabile e testabile al 100%.
 */

import {
  deriveAccountCode,
  exportAccountFullSnapshot,
  getAccountScopedKey,
  getActiveAccount,
  importAccountFullSnapshot,
  updateActiveAccountProfile,
  upsertCloudAccountInRegistry,
} from '../career/AccountStorage.js';
import { getSupabaseConfig, saveSupabaseRuntimeConfig } from '../config/supabaseConfig.js';
import {
  getVehiclePhysicsProfile,
  resolveVehicleClassId,
} from '../config/vehiclePhysicsProfiles.js';
import {
  MIN_VALID_LAP_SEC,
  PENDING_CLOUD_TIMES_WIPE_KEY,
  runFlyingLapSectorFixIfNeeded,
} from '../career/TrackRecordsStorage.js';
import {
  generateTelemetryId,
  normalizeTelemetryLap,
} from '../telemetry/TelemetryFormat.js';
import {
  listSavedTelemetries,
  replaceSavedTelemetries,
} from '../telemetry/TelemetryLibraryStorage.js';

export const LOCAL_CLOUD_DB_KEY = 'f1_2026_local_cloud_db_v1';
export const LOCAL_CLOUD_SESSION_KEY = 'f1_2026_local_cloud_session_v1';

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,24}$/;

function resolveStorage(explicitStorage = null) {
  if (explicitStorage) return explicitStorage;
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
  return null;
}

export function normalizeUsername(raw) {
  return String(raw || '').trim();
}

export function validateCredentials(username, password) {
  const cleanUser = normalizeUsername(username);
  if (!USERNAME_REGEX.test(cleanUser)) {
    return {
      ok: false,
      error: 'Username non valido: usa 3–24 caratteri (lettere, numeri, _ . -).',
    };
  }
  const cleanPass = String(password || '');
  if (cleanPass.length < 4) {
    return {
      ok: false,
      error: 'La password deve avere almeno 4 caratteri (consigliati 6+ per Supabase).',
    };
  }
  return { ok: true, username: cleanUser, slug: cleanUser.toLowerCase(), password: cleanPass };
}

function usernameToSyntheticEmail(slug) {
  // Supabase Auth accetta email sintetiche deterministe quando "Confirm email" è disattivato
  const safeSlug = String(slug || '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_');
  return `${safeSlug}@players.f1sim.app`;
}

/**
 * Hash deterministico leggero con salt per la modalità Fallback Locale (compatibile browser & Node).
 */
function hashPasswordLocal(password, salt) {
  const input = `${salt}::${password}::f1_2026_salt_v1`;
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function createEmptyLocalCloudDb() {
  return {
    version: 1,
    users: {}, // slug -> { id, username, slug, passwordHash, salt, profile, snapshot, savedTelemetries, createdAt, updatedAt }
    globalRecords: [], // Array of global_lap_records rows
  };
}

function loadLocalCloudDb(explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || typeof storage.getItem !== 'function') {
    return createEmptyLocalCloudDb();
  }
  try {
    const raw = storage.getItem(LOCAL_CLOUD_DB_KEY);
    if (!raw) return createEmptyLocalCloudDb();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createEmptyLocalCloudDb();
    return {
      version: 1,
      users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
      globalRecords: Array.isArray(parsed.globalRecords) ? parsed.globalRecords : [],
    };
  } catch {
    return createEmptyLocalCloudDb();
  }
}

function saveLocalCloudDb(db, explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(LOCAL_CLOUD_DB_KEY, JSON.stringify(db));
  } catch {
    // Se quota piena, prova a sfoltire i campioni più vecchi oltre top 25 per pista
    try {
      const byTrack = new Map();
      for (const rec of db.globalRecords || []) {
        const list = byTrack.get(rec.track_id) || [];
        list.push(rec);
        byTrack.set(rec.track_id, list);
      }
      const trimmed = [];
      for (const list of byTrack.values()) {
        list.sort((a, b) => a.lap_time_sec - b.lap_time_sec);
        trimmed.push(...list.slice(0, 25));
      }
      db.globalRecords = trimmed;
      storage.setItem(LOCAL_CLOUD_DB_KEY, JSON.stringify(db));
    } catch {
      // Ignore quota errors
    }
  }
}

function loadLocalSession(explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(LOCAL_CLOUD_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveLocalSession(session, explicitStorage = null) {
  const storage = resolveStorage(explicitStorage);
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    if (!session) {
      storage.removeItem?.(LOCAL_CLOUD_SESSION_KEY);
    } else {
      storage.setItem(LOCAL_CLOUD_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage errors
  }
}

function formatLeaderboardRow(raw, rank = 1, leaderTime = null) {
  const lapTimeSec = Number(raw.lap_time_sec ?? raw.lapTimeSec);
  const gapToLeader =
    leaderTime !== null && Number.isFinite(leaderTime) ? Math.max(0, lapTimeSec - leaderTime) : 0;
  const teamId = String(raw.team_id ?? raw.teamId ?? 'ferrari');
  const carName = String(raw.car_name ?? raw.carName ?? 'F1 2026');
  const physicsClassId =
    raw.physics_class_id ||
    raw.physicsClassId ||
    raw.telemetry_json?.physicsClassId ||
    resolveVehicleClassId(teamId, raw.model_variant ?? raw.modelVariant ?? null);
  const classProfile = getVehiclePhysicsProfile(physicsClassId);
  return {
    rank,
    id: String(raw.id),
    trackId: String(raw.track_id ?? raw.trackId),
    userId: String(raw.user_id ?? raw.userId ?? ''),
    username: String(raw.username || ''),
    driverName: String(raw.driver_name ?? raw.driverName ?? 'Pilota F1'),
    driverCode: String(raw.driver_code ?? raw.driverCode ?? 'PIL').toUpperCase().slice(0, 4),
    teamId,
    carName,
    physicsClassId: classProfile?.id || 'f1_modern',
    physicsClassShort: classProfile?.shortLabel || 'F1',
    lapTimeSec,
    gapToLeader: Math.round(gapToLeader * 1000) / 1000,
    sectors: Array.isArray(raw.sectors) ? raw.sectors.slice(0, 3) : [null, null, null],
    sessionMode: String(raw.session_mode ?? raw.sessionMode ?? 'practice'),
    weather: String(raw.weather || 'dry'),
    compound: String(raw.compound || 'M'),
    physicsActiveCount: Number(raw.physics_active_count ?? raw.physicsActiveCount ?? 7),
    physicsLabel: String(raw.physics_label ?? raw.physicsLabel ?? 'Fisica 7/7'),
    recordedAt: String(raw.recorded_at ?? raw.recordedAt ?? new Date().toISOString()),
  };
}

let cachedCreateClient = null;
async function loadSupabaseCreateClient() {
  if (cachedCreateClient) return cachedCreateClient;
  const mod = await import('@supabase/supabase-js');
  cachedCreateClient = mod.createClient;
  return cachedCreateClient;
}

export class CloudSyncService {
  constructor(options = {}) {
    this.explicitStorage = options.explicitStorage || null;
    this.onStatusChange = typeof options.onStatusChange === 'function' ? options.onStatusChange : null;
    this.onAccountHydrated =
      typeof options.onAccountHydrated === 'function' ? options.onAccountHydrated : null;
    this.onWorldRecordsChanged =
      typeof options.onWorldRecordsChanged === 'function' ? options.onWorldRecordsChanged : null;

    this._supabase = null;
    this._config = getSupabaseConfig(this.explicitStorage);
    this._session = null; // { userId, username, displayName, mode: 'supabase' | 'local_fallback' }
    this._syncTimer = null;
    this._syncing = false;
    this._lastSyncedAt = null;
    this._lastError = null;
    this._worldRecordsCache = {}; // trackId -> #1 row
    this._worldRecordsFetchedAt = 0;
  }

  _emitStatus() {
    if (this.onStatusChange) {
      try {
        this.onStatusChange(this.getStatus());
      } catch {
        // ignore UI listener errors
      }
    }
  }

  getStatus() {
    return {
      mode: this._config.configured ? 'supabase' : 'local_fallback',
      configured: this._config.configured,
      configSource: this._config.source,
      supabaseUrl: this._config.url,
      signedIn: Boolean(this._session?.userId),
      userId: this._session?.userId || null,
      username: this._session?.username || '',
      displayName: this._session?.displayName || '',
      syncing: this._syncing,
      lastSyncedAt: this._lastSyncedAt,
      lastError: this._lastError,
    };
  }

  async _ensureSupabaseClient() {
    this._config = getSupabaseConfig(this.explicitStorage);
    if (!this._config.configured) {
      this._supabase = null;
      return null;
    }
    if (this._supabase) return this._supabase;
    const createClient = await loadSupabaseCreateClient();
    this._supabase = createClient(this._config.url, this._config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
    return this._supabase;
  }

  async updateSupabaseConnection({ url = '', anonKey = '' } = {}) {
    this._config = saveSupabaseRuntimeConfig({ url, anonKey }, this.explicitStorage);
    this._supabase = null;
    this._session = null;
    this._worldRecordsCache = {};
    this._worldRecordsFetchedAt = 0;
    await this.init();
    this._emitStatus();
    return this.getStatus();
  }

  async init() {
    this._config = getSupabaseConfig(this.explicitStorage);
    this._lastError = null;

    if (this._config.configured) {
      try {
        const sb = await this._ensureSupabaseClient();
        const { data, error } = await sb.auth.getSession();
        if (!error && data?.session?.user) {
          const user = data.session.user;
          const username =
            user.user_metadata?.username ||
            String(user.email || '').split('@')[0] ||
            'pilota';
          this._session = {
            userId: user.id,
            username,
            displayName: user.user_metadata?.display_name || username,
            mode: 'supabase',
          };
          await this.pullFullProfile();
        }
      } catch (err) {
        this._lastError = err?.message || 'Errore connessione Supabase';
      }
    } else {
      const localSess = loadLocalSession(this.explicitStorage);
      if (localSess?.userId && localSess?.slug) {
        const db = loadLocalCloudDb(this.explicitStorage);
        const userEntry = db.users[localSess.slug];
        if (userEntry && userEntry.id === localSess.userId) {
          this._session = {
            userId: userEntry.id,
            username: userEntry.username,
            slug: userEntry.slug,
            displayName: userEntry.profile?.name || userEntry.username,
            mode: 'local_fallback',
          };
          this._hydrateFromSnapshotData(userEntry.id, userEntry.username, userEntry.profile, userEntry.snapshot, userEntry.savedTelemetries);
        } else {
          saveLocalSession(null, this.explicitStorage);
        }
      }
    }

    this._emitStatus();
    return this.getStatus();
  }

  _hydrateFromSnapshotData(userId, username, profile, snapshot, savedTelemetries = null) {
    const { account } = upsertCloudAccountInRegistry(
      {
        cloudUserId: userId,
        username,
        name: profile?.name || profile?.display_name || username || 'Pilota F1',
        code: profile?.code || deriveAccountCode(profile?.name || username),
        preferredTeamId: profile?.preferredTeamId || profile?.preferred_team_id || 'ferrari',
        preferredDriverId: profile?.preferredDriverId || profile?.preferred_driver_id || 'leclerc',
        quickStats: profile?.quickStats || profile?.quick_stats || null,
        authMode: 'cloud',
        lastSyncedAt: new Date().toISOString(),
      },
      this.explicitStorage
    );

    if (snapshot && typeof snapshot === 'object') {
      const storage = resolveStorage(this.explicitStorage);
      const pendingWipeKey = getAccountScopedKey(account.id, PENDING_CLOUD_TIMES_WIPE_KEY);
      const hasPendingWipe = Boolean(
        storage && typeof storage.getItem === 'function' && storage.getItem(pendingWipeKey) === '1'
      );

      if (hasPendingWipe) {
        // Evita che il cloud ri-importi i vecchi tempi appena cancellati localmente
        importAccountFullSnapshot(
          account.id,
          {
            career_state: snapshot.career_state,
            track_records: {},
            settings: snapshot.settings,
            saved_telemetries: [],
          },
          this.explicitStorage
        );
        this._flushPendingCloudTimesWipe(account.id, userId);
      } else {
        importAccountFullSnapshot(
          account.id,
          {
            career_state: snapshot.career_state,
            track_records: snapshot.track_records,
            settings: snapshot.settings,
            saved_telemetries: Array.isArray(savedTelemetries)
              ? savedTelemetries
              : snapshot.saved_telemetries,
          },
          this.explicitStorage
        );
        const fixRes = runFlyingLapSectorFixIfNeeded(this.explicitStorage);
        if (fixRes?.changed) {
          this.scheduleSync(800);
        }
      }
    } else if (Array.isArray(savedTelemetries)) {
      replaceSavedTelemetries(savedTelemetries, this.explicitStorage);
    }

    this._lastSyncedAt = new Date().toISOString();
    if (this.onAccountHydrated) {
      try {
        this.onAccountHydrated(account);
      } catch {
        // ignore callback errors
      }
    }
    return account;
  }

  /**
   * Registra un nuovo account Cloud con Username + Password.
   * Migra automaticamente i dati locali correnti (se `importCurrentGuestData` è true).
   */
  async registerWithUsername({
    username,
    password,
    displayName = '',
    teamId = 'ferrari',
    driverId = 'leclerc',
    importCurrentGuestData = true,
  } = {}) {
    const check = validateCredentials(username, password);
    if (!check.ok) return check;

    const cleanDisplayName =
      typeof displayName === 'string' && displayName.trim()
        ? displayName.trim().slice(0, 24)
        : check.username;
    const code = deriveAccountCode(cleanDisplayName);

    const guestSnapshot = importCurrentGuestData
      ? exportAccountFullSnapshot(null, this.explicitStorage)
      : null;

    this._lastError = null;
    this._syncing = true;
    this._emitStatus();

    try {
      if (this._config.configured) {
        if (check.password.length < 6) {
          this._syncing = false;
          this._emitStatus();
          return {
            ok: false,
            error: 'Su Supabase la password deve avere almeno 6 caratteri.',
          };
        }
        const sb = await this._ensureSupabaseClient();
        const email = usernameToSyntheticEmail(check.slug);
        const { data, error } = await sb.auth.signUp({
          email,
          password: check.password,
          options: {
            data: {
              username: check.username,
              display_name: cleanDisplayName,
            },
          },
        });
        if (error) {
          const msg = /already registered/i.test(error.message)
            ? 'Questo username è già registrato. Usa "Accedi".'
            : error.message;
          this._lastError = msg;
          this._syncing = false;
          this._emitStatus();
          return { ok: false, error: msg };
        }
        const user = data?.user;
        if (!user) {
          this._syncing = false;
          this._emitStatus();
          return { ok: false, error: 'Registrazione incompleta: controlla che "Confirm email" sia disattivato su Supabase.' };
        }

        const quickStats = guestSnapshot?.profile?.quickStats || {
          races: 0,
          wins: 0,
          podiums: 0,
          mpRaces: 0,
          mpWins: 0,
          totalLaps: 0,
        };

        await sb.from('profiles').upsert({
          id: user.id,
          username: check.username,
          display_name: cleanDisplayName,
          code,
          preferred_team_id: teamId,
          preferred_driver_id: driverId,
          quick_stats: quickStats,
          updated_at: new Date().toISOString(),
        });

        await sb.from('account_snapshots').upsert({
          user_id: user.id,
          career_state: guestSnapshot?.career_state || {},
          track_records: guestSnapshot?.track_records || {},
          settings: guestSnapshot?.settings || {},
          updated_at: new Date().toISOString(),
        });

        this._session = {
          userId: user.id,
          username: check.username,
          displayName: cleanDisplayName,
          mode: 'supabase',
        };

        const account = this._hydrateFromSnapshotData(
          user.id,
          check.username,
          {
            name: cleanDisplayName,
            code,
            preferredTeamId: teamId,
            preferredDriverId: driverId,
            quickStats,
          },
          guestSnapshot
        );

        // Carica eventuali telemetrie salvate ospite in cloud
        if (Array.isArray(guestSnapshot?.saved_telemetries) && guestSnapshot.saved_telemetries.length > 0) {
          for (const tel of guestSnapshot.saved_telemetries) {
            await this.saveTelemetryToCloudLibrary(tel);
          }
        }

        this._syncing = false;
        this._emitStatus();
        return { ok: true, account, mode: 'supabase' };
      }

      // Modalità Fallback Cloud Locale
      const db = loadLocalCloudDb(this.explicitStorage);
      if (db.users[check.slug]) {
        this._syncing = false;
        this._emitStatus();
        return { ok: false, error: 'Username già esistente. Usa "Accedi" con la tua password.' };
      }

      const userId = `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const salt = Math.random().toString(36).slice(2, 10);
      const nowIso = new Date().toISOString();
      const profile = {
        name: cleanDisplayName,
        code,
        username: check.username,
        preferredTeamId: teamId,
        preferredDriverId: driverId,
        quickStats: guestSnapshot?.profile?.quickStats || {
          races: 0,
          wins: 0,
          podiums: 0,
          mpRaces: 0,
          mpWins: 0,
          totalLaps: 0,
        },
      };
      const snapshot = {
        career_state: guestSnapshot?.career_state || null,
        track_records: guestSnapshot?.track_records || {},
        settings: guestSnapshot?.settings || {},
        updated_at: nowIso,
      };
      const savedTelemetries = Array.isArray(guestSnapshot?.saved_telemetries)
        ? guestSnapshot.saved_telemetries
        : [];

      db.users[check.slug] = {
        id: userId,
        username: check.username,
        slug: check.slug,
        salt,
        passwordHash: hashPasswordLocal(check.password, salt),
        profile,
        snapshot,
        savedTelemetries,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      saveLocalCloudDb(db, this.explicitStorage);

      this._session = {
        userId,
        username: check.username,
        slug: check.slug,
        displayName: cleanDisplayName,
        mode: 'local_fallback',
      };
      saveLocalSession({ userId, username: check.username, slug: check.slug }, this.explicitStorage);

      const account = this._hydrateFromSnapshotData(
        userId,
        check.username,
        profile,
        snapshot,
        savedTelemetries
      );
      this._syncing = false;
      this._emitStatus();
      return { ok: true, account, mode: 'local_fallback' };
    } catch (err) {
      this._lastError = err?.message || 'Errore durante la registrazione';
      this._syncing = false;
      this._emitStatus();
      return { ok: false, error: this._lastError };
    }
  }

  /**
   * Accede a un account esistente con Username + Password da qualsiasi PC
   * e scarica l'intero profilo (Carriera, Trofei, Record, Impostazioni, Telemetrie).
   */
  async loginWithUsername({ username, password } = {}) {
    const check = validateCredentials(username, password);
    if (!check.ok) return check;

    this._lastError = null;
    this._syncing = true;
    this._emitStatus();

    try {
      if (this._config.configured) {
        const sb = await this._ensureSupabaseClient();
        const email = usernameToSyntheticEmail(check.slug);
        const { data, error } = await sb.auth.signInWithPassword({
          email,
          password: check.password,
        });
        if (error || !data?.user) {
          const msg = 'Username o password non corretti.';
          this._lastError = msg;
          this._syncing = false;
          this._emitStatus();
          return { ok: false, error: msg };
        }
        const user = data.user;
        const resolvedUsername = user.user_metadata?.username || check.username;
        this._session = {
          userId: user.id,
          username: resolvedUsername,
          displayName: user.user_metadata?.display_name || resolvedUsername,
          mode: 'supabase',
        };
        const account = await this.pullFullProfile();
        this._syncing = false;
        this._emitStatus();
        return { ok: true, account, mode: 'supabase' };
      }

      // Modalità Fallback Cloud Locale
      const db = loadLocalCloudDb(this.explicitStorage);
      const userEntry = db.users[check.slug];
      if (!userEntry) {
        this._syncing = false;
        this._emitStatus();
        return { ok: false, error: 'Account non trovato. Controlla lo username o registrati.' };
      }
      const expectedHash = hashPasswordLocal(check.password, userEntry.salt);
      if (expectedHash !== userEntry.passwordHash) {
        this._syncing = false;
        this._emitStatus();
        return { ok: false, error: 'Password errata.' };
      }

      this._session = {
        userId: userEntry.id,
        username: userEntry.username,
        slug: userEntry.slug,
        displayName: userEntry.profile?.name || userEntry.username,
        mode: 'local_fallback',
      };
      saveLocalSession(
        { userId: userEntry.id, username: userEntry.username, slug: userEntry.slug },
        this.explicitStorage
      );

      const account = this._hydrateFromSnapshotData(
        userEntry.id,
        userEntry.username,
        userEntry.profile,
        userEntry.snapshot,
        userEntry.savedTelemetries
      );
      this._syncing = false;
      this._emitStatus();
      return { ok: true, account, mode: 'local_fallback' };
    } catch (err) {
      this._lastError = err?.message || 'Errore durante il login';
      this._syncing = false;
      this._emitStatus();
      return { ok: false, error: this._lastError };
    }
  }

  async logout() {
    if (this._syncTimer) {
      clearTimeout(this._syncTimer);
      this._syncTimer = null;
    }
    if (this._config.configured && this._supabase) {
      try {
        await this._supabase.auth.signOut();
      } catch {
        // ignore
      }
    }
    saveLocalSession(null, this.explicitStorage);
    this._session = null;
    this._lastError = null;
    this._emitStatus();
    return { ok: true };
  }

  async pullFullProfile() {
    if (!this._session?.userId) return null;

    if (this._config.configured && this._session.mode === 'supabase') {
      const sb = await this._ensureSupabaseClient();
      const uid = this._session.userId;

      const [{ data: profRow }, { data: snapRow }, { data: telRows }] = await Promise.all([
        sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
        sb.from('account_snapshots').select('*').eq('user_id', uid).maybeSingle(),
        sb
          .from('saved_telemetries')
          .select('*')
          .eq('user_id', uid)
          .order('recorded_at', { ascending: false })
          .limit(36),
      ]);

      const normalizedTels = Array.isArray(telRows)
        ? telRows.map((r) => normalizeTelemetryLap({ ...r, source: 'library' })).filter(Boolean)
        : [];

      const profile = profRow
        ? {
            name: profRow.display_name,
            code: profRow.code,
            username: profRow.username,
            preferredTeamId: profRow.preferred_team_id,
            preferredDriverId: profRow.preferred_driver_id,
            quickStats: profRow.quick_stats,
          }
        : {
            name: this._session.displayName || this._session.username,
            code: deriveAccountCode(this._session.displayName || this._session.username),
            username: this._session.username,
          };

      this._session.displayName = profile.name;
      return this._hydrateFromSnapshotData(
        uid,
        profile.username || this._session.username,
        profile,
        snapRow || {},
        normalizedTels
      );
    }

    // Fallback locale
    const db = loadLocalCloudDb(this.explicitStorage);
    const userEntry = db.users[this._session.slug];
    if (!userEntry) return null;
    return this._hydrateFromSnapshotData(
      userEntry.id,
      userEntry.username,
      userEntry.profile,
      userEntry.snapshot,
      userEntry.savedTelemetries
    );
  }

  async _flushPendingCloudTimesWipe(accountId, userId) {
    const storage = resolveStorage(this.explicitStorage);
    const pendingWipeKey = getAccountScopedKey(accountId, PENDING_CLOUD_TIMES_WIPE_KEY);
    try {
      if (this._config.configured && this._session?.mode === 'supabase' && userId) {
        const sb = await this._ensureSupabaseClient();
        // Svuota solo i record personali dell'account e le sue telemetrie salvate;
        // NON tocca global_lap_records (il record mondiale di Melbourne resta intatto!)
        await sb.from('account_snapshots').update({
          track_records: {},
          updated_at: new Date().toISOString(),
        }).eq('user_id', userId);
        await sb.from('saved_telemetries').delete().eq('user_id', userId);
      }
      storage?.removeItem?.(pendingWipeKey);
    } catch {
      // Mantiene il flag attivo così verrà riprovato al prossimo avvio online
    }
  }

  scheduleSync(delayMs = 1500) {
    if (!this._session?.userId) return;
    if (this._syncTimer) {
      clearTimeout(this._syncTimer);
    }
    this._syncTimer = setTimeout(() => {
      this._syncTimer = null;
      this.syncNow();
    }, Math.max(100, delayMs));
  }

  async syncNow() {
    if (!this._session?.userId) {
      return { ok: false, skipped: true };
    }
    const activeAcc = getActiveAccount(this.explicitStorage);
    if (!activeAcc || (activeAcc.cloudUserId && activeAcc.cloudUserId !== this._session.userId)) {
      return { ok: false, skipped: true };
    }

    const fullSnap = exportAccountFullSnapshot(activeAcc.id, this.explicitStorage);
    const nowIso = new Date().toISOString();
    this._syncing = true;
    this._lastError = null;
    this._emitStatus();

    try {
      if (this._config.configured && this._session.mode === 'supabase') {
        const sb = await this._ensureSupabaseClient();
        const uid = this._session.userId;

        const { error: pErr } = await sb.from('profiles').upsert({
          id: uid,
          username: this._session.username,
          display_name: fullSnap.profile.name,
          code: fullSnap.profile.code,
          preferred_team_id: fullSnap.profile.preferredTeamId,
          preferred_driver_id: fullSnap.profile.preferredDriverId,
          quick_stats: fullSnap.profile.quickStats,
          updated_at: nowIso,
        });
        if (pErr) throw pErr;

        const { error: sErr } = await sb.from('account_snapshots').upsert({
          user_id: uid,
          career_state: fullSnap.career_state || {},
          track_records: fullSnap.track_records || {},
          settings: fullSnap.settings || {},
          updated_at: nowIso,
        });
        if (sErr) throw sErr;
      } else {
        const db = loadLocalCloudDb(this.explicitStorage);
        const userEntry = db.users[this._session.slug];
        if (userEntry) {
          userEntry.profile = {
            ...fullSnap.profile,
            username: this._session.username,
          };
          userEntry.snapshot = {
            career_state: fullSnap.career_state,
            track_records: fullSnap.track_records,
            settings: fullSnap.settings,
            updated_at: nowIso,
          };
          userEntry.savedTelemetries = Array.isArray(fullSnap.saved_telemetries)
            ? fullSnap.saved_telemetries
            : [];
          userEntry.updatedAt = nowIso;
          saveLocalCloudDb(db, this.explicitStorage);
        }
      }

      this._lastSyncedAt = nowIso;
      updateActiveAccountProfile({ lastSyncedAt: nowIso }, this.explicitStorage);
      this._syncing = false;
      this._emitStatus();
      return { ok: true, syncedAt: nowIso };
    } catch (err) {
      this._lastError = err?.message || 'Errore sincronizzazione cloud';
      this._syncing = false;
      this._emitStatus();
      return { ok: false, error: this._lastError };
    }
  }

  async saveTelemetryToCloudLibrary(rawLap) {
    const lap = normalizeTelemetryLap(rawLap);
    if (!lap) return { ok: false, error: 'Telemetria non valida' };

    if (!this._session?.userId) {
      return { ok: true, localOnly: true };
    }

    if (this._config.configured && this._session.mode === 'supabase') {
      try {
        const sb = await this._ensureSupabaseClient();
        const { error } = await sb.from('saved_telemetries').upsert({
          id: lap.id,
          user_id: this._session.userId,
          track_id: lap.trackId,
          track_name: lap.trackName,
          lap_number: lap.lapNumber,
          lap_time_sec: lap.lapTimeSec,
          valid: lap.valid,
          session_mode: lap.sessionMode,
          qualifying_stage: lap.qualifyingStage,
          weather: lap.weather,
          compound: lap.compound,
          driver_name: lap.driverName,
          driver_code: lap.driverCode,
          team_id: lap.teamId,
          car_name: lap.carName,
          physics_class_id: lap.physicsClassId || resolveVehicleClassId(lap.teamId, null),
          physics_active_count: lap.physicsActiveCount,
          physics_label: lap.physicsLabel,
          sectors: lap.sectors,
          track_length_m: lap.trackLengthM,
          sector_splits: lap.sectorSplits,
          samples: lap.samples,
          recorded_at: lap.recordedAt,
        });
        if (error) throw error;
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err?.message || 'Errore salvataggio telemetria cloud' };
      }
    }

    // Fallback locale: sincronizza l'array corrente della libreria
    const db = loadLocalCloudDb(this.explicitStorage);
    const userEntry = db.users[this._session.slug];
    if (userEntry) {
      userEntry.savedTelemetries = listSavedTelemetries(this.explicitStorage);
      userEntry.updatedAt = new Date().toISOString();
      saveLocalCloudDb(db, this.explicitStorage);
    }
    return { ok: true };
  }

  async deleteTelemetryFromCloudLibrary(lapId) {
    if (!lapId || !this._session?.userId) return { ok: true };
    if (this._config.configured && this._session.mode === 'supabase') {
      try {
        const sb = await this._ensureSupabaseClient();
        await sb
          .from('saved_telemetries')
          .delete()
          .eq('id', lapId)
          .eq('user_id', this._session.userId);
      } catch {
        // ignore
      }
    } else {
      const db = loadLocalCloudDb(this.explicitStorage);
      const userEntry = db.users[this._session.slug];
      if (userEntry) {
        userEntry.savedTelemetries = listSavedTelemetries(this.explicitStorage).filter(
          (l) => l.id !== lapId
        );
        saveLocalCloudDb(db, this.explicitStorage);
      }
    }
    return { ok: true };
  }

  /**
   * Invia un giro valido alla Classifica Mondiale della pista (aggiorna solo se migliora
   * il record personale del giocatore in quel bucket track+weather+mode).
   */
  async submitGlobalLapRecord(rawLap) {
    const lap = normalizeTelemetryLap(rawLap);
    if (!lap || !lap.valid || lap.lapTimeSec < MIN_VALID_LAP_SEC) {
      return { ok: false, skipped: true, reason: 'invalid_or_too_short' };
    }

    const activeAcc = getActiveAccount(this.explicitStorage);
    const userId = this._session?.userId || activeAcc?.id || 'local_guest';
    const username = this._session?.username || activeAcc?.username || activeAcc?.name || 'Pilota';
    const driverName = activeAcc?.name || lap.driverName || username;
    const driverCode = activeAcc?.code || lap.driverCode || deriveAccountCode(driverName);

    if (this._config.configured && this._session?.userId && this._session.mode === 'supabase') {
      try {
        const sb = await this._ensureSupabaseClient();
        const { data, error } = await sb.rpc('upsert_global_lap_record', {
          p_track_id: lap.trackId,
          p_username: username,
          p_driver_name: driverName,
          p_driver_code: driverCode,
          p_team_id: lap.teamId,
          p_car_name: lap.carName,
          p_lap_time_sec: lap.lapTimeSec,
          p_sectors: lap.sectors,
          p_session_mode: lap.sessionMode,
          p_weather: lap.weather,
          p_compound: lap.compound,
          p_physics_active_count: lap.physicsActiveCount,
          p_physics_label: lap.physicsLabel,
          p_track_length_m: lap.trackLengthM,
          p_sector_splits: lap.sectorSplits,
          p_telemetry_samples: lap.samples,
          p_physics_class_id: lap.physicsClassId || resolveVehicleClassId(lap.teamId, null),
        });
        if (error) throw error;
        this._worldRecordsFetchedAt = 0; // Invalida cache
        if (this.onWorldRecordsChanged) this.onWorldRecordsChanged(lap.trackId);
        return { ok: true, id: data };
      } catch (err) {
        return { ok: false, error: err?.message || 'Errore invio classifica mondiale' };
      }
    }

    // Fallback locale multi-account (funziona sia per account registrati che locali sul PC)
    const lapClassId = lap.physicsClassId || resolveVehicleClassId(lap.teamId, null);
    const db = loadLocalCloudDb(this.explicitStorage);
    const idx = db.globalRecords.findIndex(
      (r) =>
        r.track_id === lap.trackId &&
        r.user_id === userId &&
        r.weather === lap.weather &&
        r.session_mode === lap.sessionMode &&
        (r.physics_class_id || resolveVehicleClassId(r.team_id, null)) === lapClassId
    );
    const nowIso = new Date().toISOString();

    if (idx >= 0) {
      if (lap.lapTimeSec >= db.globalRecords[idx].lap_time_sec - 0.0005) {
        return { ok: true, improved: false, id: db.globalRecords[idx].id };
      }
      db.globalRecords[idx] = {
        ...db.globalRecords[idx],
        username,
        driver_name: driverName,
        driver_code: driverCode,
        team_id: lap.teamId,
        car_name: lap.carName,
        physics_class_id: lapClassId,
        lap_time_sec: lap.lapTimeSec,
        sectors: lap.sectors,
        compound: lap.compound,
        physics_active_count: lap.physicsActiveCount,
        physics_label: lap.physicsLabel,
        track_length_m: lap.trackLengthM,
        sector_splits: lap.sectorSplits,
        telemetry_samples: lap.samples,
        recorded_at: lap.recordedAt || nowIso,
        updated_at: nowIso,
      };
      saveLocalCloudDb(db, this.explicitStorage);
      this._worldRecordsFetchedAt = 0;
      if (this.onWorldRecordsChanged) this.onWorldRecordsChanged(lap.trackId);
      return { ok: true, improved: true, id: db.globalRecords[idx].id };
    }

    const recId = generateTelemetryId('glap');
    db.globalRecords.push({
      id: recId,
      track_id: lap.trackId,
      user_id: userId,
      username,
      driver_name: driverName,
      driver_code: driverCode,
      team_id: lap.teamId,
      car_name: lap.carName,
      physics_class_id: lapClassId,
      lap_time_sec: lap.lapTimeSec,
      sectors: lap.sectors,
      session_mode: lap.sessionMode,
      weather: lap.weather,
      compound: lap.compound,
      physics_active_count: lap.physicsActiveCount,
      physics_label: lap.physicsLabel,
      track_length_m: lap.trackLengthM,
      sector_splits: lap.sectorSplits,
      telemetry_samples: lap.samples,
      recorded_at: lap.recordedAt || nowIso,
      updated_at: nowIso,
    });
    saveLocalCloudDb(db, this.explicitStorage);
    this._worldRecordsFetchedAt = 0;
    if (this.onWorldRecordsChanged) this.onWorldRecordsChanged(lap.trackId);
    return { ok: true, improved: true, id: recId };
  }

  /**
   * Restituisce una mappa `{ [trackId]: bestRow }` del miglior tempo mondiale (#1) per ogni pista.
   */
  async fetchAllTracksWorldRecords({ forceRefresh = false } = {}) {
    const now = Date.now();
    if (!forceRefresh && now - this._worldRecordsFetchedAt < 15000 && Object.keys(this._worldRecordsCache).length > 0) {
      return { ...this._worldRecordsCache };
    }

    const map = {};
    if (this._config.configured) {
      try {
        const sb = await this._ensureSupabaseClient();
        const { data, error } = await sb.rpc('get_all_tracks_world_records');
        if (!error && Array.isArray(data)) {
          for (const row of data) {
            const formatted = formatLeaderboardRow(row, 1, Number(row.lap_time_sec));
            map[formatted.trackId] = formatted;
          }
          this._worldRecordsCache = map;
          this._worldRecordsFetchedAt = now;
          return { ...map };
        }
      } catch {
        // Fallback to cache if offline
      }
    }

    const db = loadLocalCloudDb(this.explicitStorage);
    const bestByTrack = new Map();
    for (const r of db.globalRecords) {
      const prev = bestByTrack.get(r.track_id);
      if (!prev || r.lap_time_sec < prev.lap_time_sec) {
        bestByTrack.set(r.track_id, r);
      }
    }
    for (const [trackId, row] of bestByTrack.entries()) {
      map[trackId] = formatLeaderboardRow(row, 1, Number(row.lap_time_sec));
    }
    this._worldRecordsCache = map;
    this._worldRecordsFetchedAt = now;
    return { ...map };
  }

  /**
   * Restituisce la Classifica Mondiale Top 20 per una pista (1 miglior tempo per giocatore!).
   */
  async fetchTrackLeaderboard(
    trackId,
    { weather = 'all', mode = 'all', physicsClass = 'all', limit = 20 } = {}
  ) {
    if (!trackId) return [];
    const safeLimit = Math.max(1, Math.min(50, Math.floor(limit || 20)));
    const wantClass = physicsClass && physicsClass !== 'all' ? physicsClass : null;

    if (this._config.configured) {
      try {
        const sb = await this._ensureSupabaseClient();
        const { data, error } = await sb.rpc('get_track_leaderboard', {
          p_track_id: trackId,
          p_weather: weather && weather !== 'all' ? weather : null,
          p_mode: mode && mode !== 'all' ? mode : null,
          p_limit: safeLimit,
          p_physics_class: wantClass,
        });
        if (!error && Array.isArray(data)) {
          let rows = data.map((row, i) => formatLeaderboardRow(row, i + 1, null));
          if (wantClass) {
            rows = rows.filter((r) => r.physicsClassId === wantClass);
          }
          rows = rows.slice(0, safeLimit);
          const leader = rows.length > 0 ? rows[0].lapTimeSec : null;
          return rows.map((r, i) => ({
            ...r,
            rank: i + 1,
            gapToLeader:
              leader !== null ? Math.round(Math.max(0, r.lapTimeSec - leader) * 1000) / 1000 : 0,
          }));
        }
      } catch {
        // fallback below if offline
      }
    }

    const db = loadLocalCloudDb(this.explicitStorage);
    const filtered = db.globalRecords.filter((r) => {
      if (r.track_id !== trackId) return false;
      if (weather && weather !== 'all' && r.weather !== weather) return false;
      if (mode && mode !== 'all' && r.session_mode !== mode) return false;
      if (wantClass) {
        const rowClass =
          r.physics_class_id ||
          r.telemetry_json?.physicsClassId ||
          resolveVehicleClassId(r.team_id, null);
        if (rowClass !== wantClass) return false;
      }
      return true;
    });

    // DISTINCT ON (user_id) => 1 miglior tempo per giocatore!
    const bestPerUser = new Map();
    for (const r of filtered) {
      const uid = r.user_id || r.username;
      const prev = bestPerUser.get(uid);
      if (
        !prev ||
        r.lap_time_sec < prev.lap_time_sec ||
        (r.lap_time_sec === prev.lap_time_sec && String(r.recorded_at) < String(prev.recorded_at))
      ) {
        bestPerUser.set(uid, r);
      }
    }

    const sorted = [...bestPerUser.values()]
      .sort(
        (a, b) =>
          a.lap_time_sec - b.lap_time_sec ||
          String(a.recorded_at).localeCompare(String(b.recorded_at))
      )
      .slice(0, safeLimit);

    const leader = sorted.length > 0 ? Number(sorted[0].lap_time_sec) : null;
    return sorted.map((row, i) => formatLeaderboardRow(row, i + 1, leader));
  }

  /**
   * Scarica la telemetria completa di una voce della Top 20 on-demand.
   */
  async fetchGlobalLapTelemetry(recordId) {
    if (!recordId) return null;

    if (this._config.configured) {
      try {
        const sb = await this._ensureSupabaseClient();
        const { data, error } = await sb.rpc('get_global_lap_telemetry', {
          p_record_id: recordId,
        });
        if (!error && Array.isArray(data) && data[0]) {
          return normalizeTelemetryLap({ ...data[0], source: 'global_top20' });
        }
      } catch {
        // fallback below
      }
    }

    const db = loadLocalCloudDb(this.explicitStorage);
    const found = db.globalRecords.find((r) => String(r.id) === String(recordId));
    if (!found) return null;
    return normalizeTelemetryLap({ ...found, source: 'global_top20' });
  }
}

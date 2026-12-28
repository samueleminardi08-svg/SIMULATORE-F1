/**
 * Controller UI Unificato per:
 * 1. Account Cloud Multi-PC (Onboarding, Login/Registrazione Username+Password, Sync, Config Supabase)
 * 2. Giri & Telemetria Sessione (Pausa & Fine Sessione — elenco giri, grafico, download JSON/CSV, libreria)
 * 3. Classifica Mondiale Top 20 in Track Select (banner #1, menu a tendina Top 20 con filtri,
 *    ispezione telemetria e confronto con propria telemetria scaricata/salvata)
 * 4. Sezione Top-Menu TELEMETRIA (Confronto multi-telemetria 2+ giri con doppio layout impilato/sovrapposto)
 */

import { getTeamMetaAny } from '../config/classic_cars_data.js';
import { getSupabaseConfig } from '../config/supabaseConfig.js';
import { ALL_TRACKS, getTrackById } from '../tracks/calendar2026/index.js';
import {
  completeAccountOnboarding,
  getActiveAccount,
} from '../career/AccountStorage.js';
import { loadCareerState, updateCareerProfile } from '../career/CareerStorage.js';
import { formatDeltaTime, formatLapTime, formatSectorTime } from '../race/TimingSystem.js';
import {
  downloadTelemetryLap,
  parseTelemetryJson,
} from '../telemetry/TelemetryFormat.js';
import {
  deleteSavedTelemetry,
  hasSavedTelemetry,
  listSavedTelemetries,
  saveTelemetryToLibrary,
} from '../telemetry/TelemetryLibraryStorage.js';
import { LAP_PALETTE, TelemetryChartView } from './TelemetryChartView.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatModeShort(mode) {
  if (mode === 'qualifying') return 'Q';
  if (mode === 'race') return 'GARA';
  return 'PROVE';
}

function formatWeatherIcon(weather) {
  return weather === 'rain' ? '🌧' : '☀️';
}

export class TelemetryAndCloudController {
  constructor({
    cloudSync,
    lapRecorder,
    modalManager,
    menuManager,
    onOpenMenuForTelemetry = null,
  }) {
    this.cloudSync = cloudSync;
    this.lapRecorder = lapRecorder;
    this.modalManager = modalManager;
    this.menuManager = menuManager;
    this.onOpenMenuForTelemetry = onOpenMenuForTelemetry;

    // Session telemetry modal state
    this._selectedSessionLapId = null;
    this._sessionChartView = null;

    // Track Select World Leaderboard state
    this._activeTrackId = this.menuManager?.state?.trackId || 'albert_park_2026';
    this._wrDropdownOpen = false;
    this._wrFilter = 'all'; // 'all' | 'dry' | 'rain' | 'qualifying' | 'race' | 'practice'
    this._wrClassFilter = 'all'; // 'all' | 'f1_modern' | 'f1_classic' | 'wec_hypercar' | 'wec_classic' | 'gt3'
    this._worldRecordsMap = {};
    this._globalInspectLap = null;
    this._globalCompareLap = null;
    this._globalUploadedLap = null;
    this._globalChartView = null;

    // Dedicated Top-Menu Telemetry Studio state
    /** @type {Array<{ id: string, lap: object, color: string, dashIdx: number, visible: boolean, label: string }>} */
    this._compSlots = [];
    this._compRefIndex = 0;
    this._compChartView = null;
    this._pickerMode = 'library'; // 'library' | 'top20'

    // Cloud auth UI state
    this._profileAuthTab = 'login';
    this._onboardingTab = 'register';

    this._cacheElements();
    this._registerModals();
    this._initChartViews();
    this._bindEvents();
    this.refreshCloudStatusUI();
    this.updateSessionLapCountBadge();
  }

  _cacheElements() {
    // Pause & Finish buttons
    this.pauseTelemetryBtn = document.getElementById('pause-telemetry-btn');
    this.pauseTelemetryCountEl = document.getElementById('pause-telemetry-count');
    this.finishTelemetryBtn = document.getElementById('finish-telemetry-btn');
    this.qualiTelemetryBtn = document.getElementById('quali-telemetry-btn');

    // Session Telemetry Modal
    this.sessionTelModalEl = document.getElementById('session-telemetry-modal');
    this.sessionTelSubtitleEl = document.getElementById('session-tel-subtitle');
    this.sessionTelLapCountEl = document.getElementById('session-tel-lap-count');
    this.sessionTelLapListEl = document.getElementById('session-tel-lap-list');
    this.sessionTelActionBarEl = document.getElementById('session-tel-actionbar');
    this.sessionTelSelectedMetaEl = document.getElementById('session-tel-selected-meta');
    this.sessionTelDownloadJsonBtn = document.getElementById('session-tel-download-json-btn');
    this.sessionTelDownloadCsvBtn = document.getElementById('session-tel-download-csv-btn');
    this.sessionTelSaveLibBtn = document.getElementById('session-tel-save-lib-btn');
    this.sessionTelOpenCompBtn = document.getElementById('session-tel-open-comp-btn');
    this.sessionTelChartMount = document.getElementById('session-telemetry-chart-mount');

    // Track Select World Record & Top-20 Dropdown
    this.wrTriggerBtn = document.getElementById('track-world-record-trigger');
    this.wrTimeEl = document.getElementById('track-wr-time');
    this.wrMetaEl = document.getElementById('track-wr-meta');
    this.wrDropdownEl = document.getElementById('track-world-leaderboard-dropdown');
    this.wrDropdownSubtitleEl = document.getElementById('track-wr-dd-subtitle');
    this.wrCloseBtn = document.getElementById('track-wr-dd-close');
    this.wrFilterBtns = [...document.querySelectorAll('[data-wr-filter]')];
    this.wrClassFilterBtns = [...document.querySelectorAll('[data-wr-class]')];
    this.wrListEl = document.getElementById('track-world-leaderboard-list');
    this.trackCarouselEl = document.getElementById('f1-track-carousel');

    // Global Lap Telemetry Modal
    this.globalTelModalEl = document.getElementById('global-lap-telemetry-modal');
    this.globalTelTitleEl = document.getElementById('global-tel-modal-title');
    this.globalTelSubtitleEl = document.getElementById('global-tel-subtitle');
    this.globalTelMySelectEl = document.getElementById('global-tel-my-select');
    this.globalTelUploadBtn = document.getElementById('global-tel-upload-btn');
    this.globalTelUploadInput = document.getElementById('global-tel-upload-input');
    this.globalTelDownloadBtn = document.getElementById('global-tel-download-btn');
    this.globalTelOpenStudioBtn = document.getElementById('global-tel-open-studio-btn');
    this.globalTelChartMount = document.getElementById('global-telemetry-chart-mount');

    // Top-Menu Telemetry Studio
    this.compAddLibBtn = document.getElementById('tel-comp-add-library-btn');
    this.compAddTop20Btn = document.getElementById('tel-comp-add-top20-btn');
    this.compImportBtn = document.getElementById('tel-comp-import-file-btn');
    this.compClearBtn = document.getElementById('tel-comp-clear-btn');
    this.compFileInput = document.getElementById('tel-comp-file-input');
    this.compDropzoneEl = document.getElementById('tel-comp-dropzone');
    this.compSlotsListEl = document.getElementById('tel-comp-slots-list');
    this.compChartMount = document.getElementById('telemetry-comparator-mount');

    // Telemetry Picker Modal
    this.pickerModalEl = document.getElementById('telemetry-picker-modal');
    this.pickerTitleEl = document.getElementById('tel-picker-modal-title');
    this.pickerTrackSelectEl = document.getElementById('tel-picker-track-filter');
    this.pickerHintEl = document.getElementById('tel-picker-hint');
    this.pickerListEl = document.getElementById('tel-picker-list');

    // Cloud Auth UI (Header, Profile Modal, Onboarding)
    this.headerCloudPillEl = document.getElementById('gp-cloud-status-pill');
    this.cloudStatusLineEl = document.getElementById('cloud-status-line');
    this.cloudModeBadgeEl = document.getElementById('cloud-mode-badge');
    this.cloudSignedOutBoxEl = document.getElementById('cloud-signed-out-box');
    this.cloudSignedInBoxEl = document.getElementById('cloud-signed-in-box');
    this.cloudAuthTabBtns = [...document.querySelectorAll('[data-cloud-auth-tab]')];
    this.cloudUsernameInputEl = document.getElementById('cloud-username-input');
    this.cloudPasswordInputEl = document.getElementById('cloud-password-input');
    this.cloudAuthErrorEl = document.getElementById('cloud-auth-error');
    this.cloudAuthSubmitBtn = document.getElementById('cloud-auth-submit-btn');
    this.cloudSignedUsernameEl = document.getElementById('cloud-signed-username');
    this.cloudLastSyncLabelEl = document.getElementById('cloud-last-sync-label');
    this.cloudSyncNowBtn = document.getElementById('cloud-sync-now-btn');
    this.cloudLogoutBtn = document.getElementById('cloud-logout-btn');
    this.supabaseUrlInputEl = document.getElementById('supabase-url-input');
    this.supabaseKeyInputEl = document.getElementById('supabase-key-input');
    this.supabaseSaveCfgBtn = document.getElementById('supabase-save-cfg-btn');
    this.supabaseClearCfgBtn = document.getElementById('supabase-clear-cfg-btn');
    this.supabaseCfgDetailsEl = document.querySelector('.f1-cloud-config-details');

    // Onboarding Cloud controls
    this.onboardingTabBtns = [...document.querySelectorAll('[data-onboarding-tab]')];
    this.onboardingNameRowEl = document.getElementById('onboarding-name-row');
    this.onboardingNameInputEl = document.getElementById('onboarding-player-name');
    this.onboardingUsernameEl = document.getElementById('onboarding-username');
    this.onboardingPasswordEl = document.getElementById('onboarding-password');
    this.onboardingErrorEl = document.getElementById('onboarding-error');
    this.onboardingSubmitBtn = document.getElementById('onboarding-submit-btn');
  }

  _registerModals() {
    if (this.sessionTelModalEl) {
      this.modalManager.register('session-telemetry-modal', {
        element: this.sessionTelModalEl,
      });
    }
    if (this.globalTelModalEl) {
      this.modalManager.register('global-lap-telemetry-modal', {
        element: this.globalTelModalEl,
      });
    }
    if (this.pickerModalEl) {
      this.modalManager.register('telemetry-picker-modal', {
        element: this.pickerModalEl,
      });
    }
  }

  _initChartViews() {
    if (this.sessionTelChartMount) {
      this._sessionChartView = new TelemetryChartView(this.sessionTelChartMount, {
        compact: true,
        defaultLayout: 'stacked',
      });
    }
    if (this.globalTelChartMount) {
      this._globalChartView = new TelemetryChartView(this.globalTelChartMount, {
        compact: true,
        defaultLayout: 'stacked',
      });
    }
    if (this.compChartMount) {
      this._compChartView = new TelemetryChartView(this.compChartMount, {
        compact: false,
        defaultLayout: 'stacked',
        showTopDownReplay: true,
      });
    }
  }

  _bindEvents() {
    // 1. Pause & End-of-Session Telemetry Triggers
    this.pauseTelemetryBtn?.addEventListener('click', () => this.openSessionTelemetryModal());
    this.finishTelemetryBtn?.addEventListener('click', () => this.openSessionTelemetryModal());
    this.qualiTelemetryBtn?.addEventListener('click', () => this.openSessionTelemetryModal());

    // Session Telemetry Modal actions
    this.sessionTelDownloadJsonBtn?.addEventListener('click', () => {
      const lap = this._getSelectedSessionLap();
      if (lap) downloadTelemetryLap(lap, 'json');
    });
    this.sessionTelDownloadCsvBtn?.addEventListener('click', () => {
      const lap = this._getSelectedSessionLap();
      if (lap) downloadTelemetryLap(lap, 'csv');
    });
    this.sessionTelSaveLibBtn?.addEventListener('click', async () => {
      const lap = this._getSelectedSessionLap();
      if (!lap) return;
      saveTelemetryToLibrary(lap);
      await this.cloudSync.saveTelemetryToCloudLibrary(lap);
      this._syncSessionSaveButton(lap);
    });
    this.sessionTelOpenCompBtn?.addEventListener('click', () => {
      const lap = this._getSelectedSessionLap();
      if (!lap) return;
      this.addLapToComparator(lap, { openTab: true });
      this.modalManager.close('session-telemetry-modal', 'open-comparator');
      this.modalManager.close('pause-modal', 'open-comparator');
      this.modalManager.close('race-finish-modal', 'open-comparator');
      this.modalManager.close('qualifying-modal', 'open-comparator');
      if (this.onOpenMenuForTelemetry) {
        this.onOpenMenuForTelemetry();
      } else {
        this.menuManager?.open();
        this.menuManager?.setActiveTab('telemetry');
      }
    });

    // 2. Track Select World Record & Top-20 Dropdown
    this.wrTriggerBtn?.addEventListener('click', () => {
      this._setWrDropdownOpen(!this._wrDropdownOpen);
    });
    this.wrCloseBtn?.addEventListener('click', () => {
      this._setWrDropdownOpen(false);
    });
    this.wrFilterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this._wrFilter = btn.getAttribute('data-wr-filter') || 'all';
        this.wrFilterBtns.forEach((b) =>
          b.classList.toggle('is-active', b.getAttribute('data-wr-filter') === this._wrFilter)
        );
        this.refreshTrackLeaderboardDropdown();
      });
    });
    this.wrClassFilterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this._wrClassFilter = btn.getAttribute('data-wr-class') || 'all';
        this.wrClassFilterBtns.forEach((b) =>
          b.classList.toggle('is-active', b.getAttribute('data-wr-class') === this._wrClassFilter)
        );
        this.refreshTrackLeaderboardDropdown();
      });
    });

    // Global Lap Telemetry Modal actions
    this.globalTelMySelectEl?.addEventListener('change', () => {
      const val = this.globalTelMySelectEl.value;
      if (!val) {
        this._globalCompareLap = null;
      } else if (val === '__uploaded__' && this._globalUploadedLap) {
        this._globalCompareLap = this._globalUploadedLap;
      } else {
        const allCandidates = this._collectUserComparisonLaps();
        this._globalCompareLap = allCandidates.find((l) => l.id === val) || null;
      }
      this._renderGlobalTelemetryChart();
    });

    this.globalTelUploadBtn?.addEventListener('click', () => {
      this.globalTelUploadInput?.click();
    });

    this.globalTelUploadInput?.addEventListener('change', async () => {
      const file = this.globalTelUploadInput.files?.[0];
      this.globalTelUploadInput.value = '';
      if (!file) return;
      const text = await file.text();
      const parsed = parseTelemetryJson(text);
      if (!parsed.ok) {
        if (this.globalTelSubtitleEl) {
          this.globalTelSubtitleEl.textContent = `⚠ ${parsed.error}`;
        }
        return;
      }
      this._globalUploadedLap = { ...parsed.lap, source: 'file' };
      this._globalCompareLap = this._globalUploadedLap;
      this._populateGlobalCompareSelect(this._globalInspectLap?.trackId);
      if (this.globalTelMySelectEl) {
        this.globalTelMySelectEl.value = '__uploaded__';
      }
      this._renderGlobalTelemetryChart();
    });

    this.globalTelDownloadBtn?.addEventListener('click', () => {
      if (this._globalInspectLap) {
        downloadTelemetryLap(this._globalInspectLap, 'json');
      }
    });

    this.globalTelOpenStudioBtn?.addEventListener('click', () => {
      const laps = [this._globalInspectLap, this._globalCompareLap].filter(Boolean);
      if (laps.length > 0) {
        this._compSlots = [];
        laps.forEach((l) => this.addLapToComparator(l, { openTab: false }));
      }
      this.modalManager.close('global-lap-telemetry-modal', 'open-studio');
      this._setWrDropdownOpen(false);
      this.menuManager?.setActiveTab('telemetry');
      this._renderComparator();
    });

    // 3. Dedicated Top-Menu Telemetry Studio
    this.compAddLibBtn?.addEventListener('click', () => this._openTelemetryPicker('library'));
    this.compAddTop20Btn?.addEventListener('click', () => this._openTelemetryPicker('top20'));
    this.compImportBtn?.addEventListener('click', () => this.compFileInput?.click());
    this.compClearBtn?.addEventListener('click', () => {
      this._compSlots = [];
      this._compRefIndex = 0;
      this._renderComparator();
    });

    this.compFileInput?.addEventListener('change', async () => {
      const files = [...(this.compFileInput.files || [])];
      this.compFileInput.value = '';
      await this._importFilesIntoComparator(files);
    });

    if (this.compDropzoneEl) {
      this.compDropzoneEl.addEventListener('dragover', (e) => {
        e.preventDefault();
        this.compDropzoneEl.classList.add('is-dragover');
      });
      this.compDropzoneEl.addEventListener('dragleave', () => {
        this.compDropzoneEl.classList.remove('is-dragover');
      });
      this.compDropzoneEl.addEventListener('drop', async (e) => {
        e.preventDefault();
        this.compDropzoneEl.classList.remove('is-dragover');
        const files = [...(e.dataTransfer?.files || [])];
        await this._importFilesIntoComparator(files);
      });
    }

    this.pickerTrackSelectEl?.addEventListener('change', () => {
      this._renderPickerList();
    });

    // 4. Cloud Auth (Profile Modal + Onboarding)
    this.cloudAuthTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this._profileAuthTab = btn.getAttribute('data-cloud-auth-tab') || 'login';
        this.cloudAuthTabBtns.forEach((b) => {
          const isAct = b.getAttribute('data-cloud-auth-tab') === this._profileAuthTab;
          b.classList.toggle('is-active', isAct);
          b.setAttribute('aria-selected', isAct ? 'true' : 'false');
        });
        if (this.cloudAuthSubmitBtn) {
          this.cloudAuthSubmitBtn.textContent =
            this._profileAuthTab === 'register'
              ? 'CREA ACCOUNT CLOUD ▶'
              : 'ACCEDI AL TUO ACCOUNT ▶';
        }
        this._setCloudAuthError('');
      });
    });

    this.cloudAuthSubmitBtn?.addEventListener('click', async () => {
      const username = this.cloudUsernameInputEl?.value?.trim() || '';
      const password = this.cloudPasswordInputEl?.value || '';
      this._setCloudAuthError('');
      this.cloudAuthSubmitBtn.disabled = true;

      let res;
      if (this._profileAuthTab === 'register') {
        const active = getActiveAccount();
        res = await this.cloudSync.registerWithUsername({
          username,
          password,
          displayName: active?.name || username,
          teamId: this.menuManager?.state?.quickTeamId || active?.preferredTeamId || 'ferrari',
          driverId: this.menuManager?.state?.playerDriverId || active?.preferredDriverId || 'leclerc',
          importCurrentGuestData: true,
        });
      } else {
        res = await this.cloudSync.loginWithUsername({ username, password });
      }

      this.cloudAuthSubmitBtn.disabled = false;
      if (!res?.ok) {
        this._setCloudAuthError(res?.error || 'Operazione non riuscita.');
        return;
      }
      if (this.cloudPasswordInputEl) this.cloudPasswordInputEl.value = '';
      this.refreshCloudStatusUI();
      await this.refreshAllWorldRecords({ forceRefresh: true });
    });

    this.cloudSyncNowBtn?.addEventListener('click', async () => {
      this.cloudSyncNowBtn.disabled = true;
      await this.cloudSync.syncNow();
      this.cloudSyncNowBtn.disabled = false;
      this.refreshCloudStatusUI();
    });

    this.cloudLogoutBtn?.addEventListener('click', async () => {
      await this.cloudSync.logout();
      this.refreshCloudStatusUI();
    });

    this.supabaseSaveCfgBtn?.addEventListener('click', async () => {
      const url = this.supabaseUrlInputEl?.value?.trim() || '';
      const anonKey = this.supabaseKeyInputEl?.value?.trim() || '';
      await this.cloudSync.updateSupabaseConnection({ url, anonKey });
      this.refreshCloudStatusUI();
      await this.refreshAllWorldRecords({ forceRefresh: true });
    });

    this.supabaseClearCfgBtn?.addEventListener('click', async () => {
      if (this.supabaseUrlInputEl) this.supabaseUrlInputEl.value = '';
      if (this.supabaseKeyInputEl) this.supabaseKeyInputEl.value = '';
      await this.cloudSync.updateSupabaseConnection({ url: '', anonKey: '' });
      this.refreshCloudStatusUI();
      await this.refreshAllWorldRecords({ forceRefresh: true });
    });

    // Onboarding tabs
    this.onboardingTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this._onboardingTab = btn.getAttribute('data-onboarding-tab') || 'register';
        this.onboardingTabBtns.forEach((b) => {
          const isAct = b.getAttribute('data-onboarding-tab') === this._onboardingTab;
          b.classList.toggle('is-active', isAct);
          b.setAttribute('aria-selected', isAct ? 'true' : 'false');
        });
        if (this.onboardingNameRowEl) {
          this.onboardingNameRowEl.style.display = this._onboardingTab === 'login' ? 'none' : 'flex';
        }
        if (this.onboardingSubmitBtn) {
          this.onboardingSubmitBtn.textContent =
            this._onboardingTab === 'login' ? 'ACCEDI AL TUO ACCOUNT ▶' : 'CREA IL MIO ACCOUNT ▶';
        }
        this._setOnboardingError('');
      });
    });
  }

  /**
   * Gestisce il pulsante di conferma nella modale Onboarding (chiamato da MenuManager).
   */
  async handleOnboardingSubmit() {
    this._setOnboardingError('');
    const displayName = this.onboardingNameInputEl?.value?.trim() || 'Pilota F1';
    const username = this.onboardingUsernameEl?.value?.trim() || '';
    const password = this.onboardingPasswordEl?.value || '';

    if (this._onboardingTab === 'login') {
      if (!username || !password) {
        this._setOnboardingError('Inserisci Username e Password per accedere al tuo account.');
        return;
      }
      const res = await this.cloudSync.loginWithUsername({ username, password });
      if (!res?.ok) {
        this._setOnboardingError(res?.error || 'Accesso fallito.');
        return;
      }
      this.modalManager.close('account-onboarding-modal', 'cloud-login');
      this.refreshCloudStatusUI();
      await this.refreshAllWorldRecords({ forceRefresh: true });
      return;
    }

    // Tab "Nuovo Account": se username o password sono compilati, registra account Cloud; altrimenti locale ospite
    if (username || password) {
      const res = await this.cloudSync.registerWithUsername({
        username,
        password,
        displayName,
        importCurrentGuestData: true,
      });
      if (!res?.ok) {
        this._setOnboardingError(res?.error || 'Registrazione non riuscita.');
        return;
      }
      this.modalManager.close('account-onboarding-modal', 'cloud-register');
      this.refreshCloudStatusUI();
      await this.refreshAllWorldRecords({ forceRefresh: true });
      return;
    }

    completeAccountOnboarding({ name: displayName });
    const cur = loadCareerState();
    if (cur && displayName) {
      updateCareerProfile(cur, { playerName: displayName });
    }
    this.modalManager.close('account-onboarding-modal', 'confirm');
    this.menuManager?.reloadActiveAccountFromCloud();
  }

  _setCloudAuthError(msg) {
    if (!this.cloudAuthErrorEl) return;
    if (!msg) {
      this.cloudAuthErrorEl.style.display = 'none';
      this.cloudAuthErrorEl.textContent = '';
    } else {
      this.cloudAuthErrorEl.style.display = 'block';
      this.cloudAuthErrorEl.textContent = msg;
    }
  }

  _setOnboardingError(msg) {
    if (!this.onboardingErrorEl) return;
    if (!msg) {
      this.onboardingErrorEl.style.display = 'none';
      this.onboardingErrorEl.textContent = '';
    } else {
      this.onboardingErrorEl.style.display = 'block';
      this.onboardingErrorEl.textContent = msg;
    }
  }

  refreshCloudStatusUI() {
    const st = this.cloudSync.getStatus();
    const cfg = getSupabaseConfig();

    if (this.headerCloudPillEl) {
      this.headerCloudPillEl.classList.remove('is-local', 'is-cloud', 'is-syncing');
      if (st.syncing) {
        this.headerCloudPillEl.classList.add('is-syncing');
        this.headerCloudPillEl.textContent = '⟳ Sync...';
      } else if (st.signedIn) {
        this.headerCloudPillEl.classList.add('is-cloud');
        this.headerCloudPillEl.textContent =
          st.mode === 'supabase' ? `☁ @${st.username}` : `● @${st.username}`;
      } else {
        this.headerCloudPillEl.classList.add('is-local');
        this.headerCloudPillEl.textContent = '● Locale';
      }
    }

    if (this.cloudModeBadgeEl) {
      this.cloudModeBadgeEl.classList.toggle('is-supabase', st.mode === 'supabase');
      this.cloudModeBadgeEl.textContent =
        st.mode === 'supabase' ? 'CLOUD ONLINE' : 'FALLBACK LOCALE';
    }

    if (this.cloudStatusLineEl) {
      if (st.signedIn) {
        this.cloudStatusLineEl.textContent =
          st.mode === 'supabase'
            ? 'Profilo, carriera, record, impostazioni e telemetrie sincronizzati su tutti i PC.'
            : 'Account protetto da password attivo (modalità fallback locale: configura Supabase per sync tra PC diversi).';
      } else {
        this.cloudStatusLineEl.textContent =
          st.mode === 'supabase'
            ? 'Accedi o registrati per sincronizzare il tuo account da qualsiasi PC.'
            : 'Modalità ospite locale. Registrati o accedi con Username + Password.';
      }
    }

    if (this.cloudSignedOutBoxEl) {
      this.cloudSignedOutBoxEl.style.display = st.signedIn ? 'none' : 'flex';
    }
    if (this.cloudSignedInBoxEl) {
      this.cloudSignedInBoxEl.style.display = st.signedIn ? 'flex' : 'none';
    }
    if (this.cloudSignedUsernameEl && st.signedIn) {
      this.cloudSignedUsernameEl.textContent = `@${st.username}`;
    }
    if (this.cloudLastSyncLabelEl) {
      if (st.syncing) {
        this.cloudLastSyncLabelEl.textContent = 'Sincronizzazione...';
      } else if (st.lastSyncedAt) {
        const dt = new Date(st.lastSyncedAt);
        this.cloudLastSyncLabelEl.textContent = `Sync ${dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      } else {
        this.cloudLastSyncLabelEl.textContent = 'Pronto';
      }
    }

    if (this.supabaseCfgDetailsEl) {
      this.supabaseCfgDetailsEl.style.display =
        cfg.source === 'builtin' || cfg.source === 'env' ? 'none' : '';
    }
    if (this.supabaseUrlInputEl && document.activeElement !== this.supabaseUrlInputEl) {
      this.supabaseUrlInputEl.value = cfg.source === 'builtin' ? '' : (cfg.url || '');
    }
    if (this.supabaseKeyInputEl && document.activeElement !== this.supabaseKeyInputEl) {
      this.supabaseKeyInputEl.value = cfg.source === 'builtin' ? '' : (cfg.anonKey || '');
    }
  }

  // ===========================================================================
  // 2. SESSION TELEMETRY (PAUSA & FINE SESSIONE)
  // ===========================================================================

  updateSessionLapCountBadge() {
    const count = this.lapRecorder ? this.lapRecorder.getSessionLaps().length : 0;
    const label = count === 1 ? '1 giro' : `${count} giri`;
    if (this.pauseTelemetryCountEl) {
      this.pauseTelemetryCountEl.textContent = label;
    }
    if (this.finishTelemetryBtn) {
      this.finishTelemetryBtn.textContent = `📈 Giri & Telemetria (${count})`;
    }
    if (this.qualiTelemetryBtn) {
      this.qualiTelemetryBtn.textContent = `📈 Giri & Telemetria (${count})`;
    }
  }

  _getSelectedSessionLap() {
    if (!this.lapRecorder || !this._selectedSessionLapId) return null;
    return this.lapRecorder.getLapById(this._selectedSessionLapId);
  }

  _syncSessionSaveButton(lap) {
    if (!this.sessionTelSaveLibBtn || !lap) return;
    const saved = hasSavedTelemetry(lap.id);
    this.sessionTelSaveLibBtn.textContent = saved ? '★ Salvato in Libreria' : '★ Salva in Libreria';
    this.sessionTelSaveLibBtn.classList.toggle('is-primary', saved);
  }

  openSessionTelemetryModal() {
    if (!this.sessionTelModalEl) return;
    const laps = this.lapRecorder ? this.lapRecorder.getSessionLaps() : [];
    const bestValid = this.lapRecorder?.getBestValidLap();

    if (this.sessionTelLapCountEl) {
      this.sessionTelLapCountEl.textContent = String(laps.length);
    }

    if (
      !this._selectedSessionLapId ||
      !laps.some((l) => l.id === this._selectedSessionLapId)
    ) {
      this._selectedSessionLapId = bestValid?.id || laps[laps.length - 1]?.id || null;
    }

    this._renderSessionLapList(laps, bestValid?.id || null);
    this.modalManager.open('session-telemetry-modal');
    // Render chart after modal becomes visible so clientWidth is accurate
    requestAnimationFrame(() => this._renderSelectedSessionLapChart());
  }

  _renderSessionLapList(laps, fastestId) {
    if (!this.sessionTelLapListEl) return;
    if (laps.length === 0) {
      this.sessionTelLapListEl.innerHTML =
        '<div class="f1-wr-empty">Completa almeno un giro cronometrato in questa sessione per vedere l\'elenco e la telemetria.</div>';
      if (this.sessionTelActionBarEl) this.sessionTelActionBarEl.style.display = 'none';
      this._sessionChartView?.setLaps([]);
      return;
    }

    this.sessionTelLapListEl.innerHTML = laps
      .map((lap) => {
        const isSel = lap.id === this._selectedSessionLapId;
        const isFastest = lap.id === fastestId;
        const stageTag = lap.qualifyingStage ? ` • ${lap.qualifyingStage}` : '';
        const statusTag = !lap.valid
          ? '<span class="f1-tel-badge-invalid">ANNULLATO</span>'
          : isFastest
            ? '<span class="f1-tel-badge-best">BEST</span>'
            : '';

        return `
          <button type="button" class="f1-tel-lap-item ${isSel ? 'is-selected' : ''} ${isFastest ? 'is-fastest' : ''} ${!lap.valid ? 'is-invalid' : ''}" data-session-lap-id="${escapeHtml(lap.id)}">
            <div class="f1-tel-lap-top">
              <span><strong>Giro ${lap.lapNumber}</strong>${escapeHtml(stageTag)}</span>
              <span class="f1-tel-lap-time">${formatLapTime(lap.lapTimeSec)}</span>
            </div>
            <div class="f1-tel-lap-sub">
              <span>${formatWeatherIcon(lap.weather)} ${escapeHtml(lap.compound)} • S1 ${formatSectorTime(lap.sectors?.[0])} / S2 ${formatSectorTime(lap.sectors?.[1])}</span>
              ${statusTag}
            </div>
          </button>
        `;
      })
      .join('');

    this.sessionTelLapListEl.querySelectorAll('[data-session-lap-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._selectedSessionLapId = btn.getAttribute('data-session-lap-id');
        this._renderSessionLapList(laps, fastestId);
        this._renderSelectedSessionLapChart();
      });
    });
  }

  _renderSelectedSessionLapChart() {
    const lap = this._getSelectedSessionLap();
    if (!lap) {
      if (this.sessionTelActionBarEl) this.sessionTelActionBarEl.style.display = 'none';
      this._sessionChartView?.setLaps([]);
      return;
    }
    if (this.sessionTelActionBarEl) this.sessionTelActionBarEl.style.display = 'flex';
    if (this.sessionTelSelectedMetaEl) {
      this.sessionTelSelectedMetaEl.textContent = `Giro ${lap.lapNumber} • ${formatLapTime(lap.lapTimeSec)} • ${lap.carName} (${lap.compound}) • ${lap.valid ? 'Valido' : 'Track Limits (Annullato)'}`;
    }
    if (this.sessionTelSubtitleEl) {
      this.sessionTelSubtitleEl.textContent = `${lap.trackName} • ${formatModeShort(lap.sessionMode)} • ${lap.physicsLabel}`;
    }
    this._syncSessionSaveButton(lap);
    this._sessionChartView?.setLaps([
      {
        id: lap.id,
        lap,
        color: LAP_PALETTE[0],
        dashIdx: 0,
        visible: true,
        label: `Giro ${lap.lapNumber} • ${formatLapTime(lap.lapTimeSec)}`,
      },
    ]);
  }

  // ===========================================================================
  // 3. TRACK SELECT — RECORD MONDIALE ASSOLUTO & TOP 20 DROPDOWN
  // ===========================================================================

  async refreshAllWorldRecords({ forceRefresh = false } = {}) {
    this._worldRecordsMap = await this.cloudSync.fetchAllTracksWorldRecords({ forceRefresh });
    this._updateTrackCarouselWrBadges();
    this.syncTrackWorldRecordBanner(this._activeTrackId);
    if (this._wrDropdownOpen) {
      await this.refreshTrackLeaderboardDropdown();
    }
  }

  onTrackChanged(trackId) {
    if (!trackId) return;
    const changed = this._activeTrackId !== trackId;
    this._activeTrackId = trackId;
    this.syncTrackWorldRecordBanner(trackId);
    if (changed && this._wrDropdownOpen) {
      this.refreshTrackLeaderboardDropdown();
    }
  }

  syncTrackWorldRecordBanner(trackId = this._activeTrackId) {
    const rec = this._worldRecordsMap[trackId] || null;
    if (this.wrTimeEl) {
      this.wrTimeEl.textContent = rec ? formatLapTime(rec.lapTimeSec) : '--:--.---';
    }
    if (this.wrMetaEl) {
      this.wrMetaEl.textContent = rec
        ? `${rec.driverName} (${rec.driverCode}) • ${rec.carName} • ${formatWeatherIcon(rec.weather)} ${rec.compound}`
        : 'Nessun tempo mondiale registrato — sii il primo!';
    }
  }

  _updateTrackCarouselWrBadges() {
    if (!this.trackCarouselEl) return;
    this.trackCarouselEl.querySelectorAll('[data-track-card]').forEach((card) => {
      const tid = card.getAttribute('data-track-card');
      const rec = this._worldRecordsMap[tid];
      let badge = card.querySelector('.f1-track-card-wr-badge');
      if (rec) {
        if (!badge) {
          badge = document.createElement('div');
          badge.className = 'f1-track-card-wr-badge';
          card.appendChild(badge);
        }
        badge.textContent = `🌍 ${formatLapTime(rec.lapTimeSec)} • ${rec.driverCode}`;
      } else if (badge) {
        badge.remove();
      }
    });
  }

  _setWrDropdownOpen(open) {
    this._wrDropdownOpen = Boolean(open);
    if (this.wrDropdownEl) {
      this.wrDropdownEl.classList.toggle('is-open', this._wrDropdownOpen);
      this.wrDropdownEl.setAttribute('aria-hidden', this._wrDropdownOpen ? 'false' : 'true');
    }
    if (this.wrTriggerBtn) {
      this.wrTriggerBtn.setAttribute('aria-expanded', this._wrDropdownOpen ? 'true' : 'false');
    }
    if (this._wrDropdownOpen) {
      this.refreshTrackLeaderboardDropdown();
    }
  }

  async refreshTrackLeaderboardDropdown() {
    if (!this.wrListEl) return;
    const track = getTrackById(this._activeTrackId);
    if (this.wrDropdownSubtitleEl) {
      this.wrDropdownSubtitleEl.textContent = `${track.name} • 1 miglior tempo per giocatore • Clicca un tempo per telemetria e confronto`;
    }

    const filterOpts = {
      weather: 'all',
      mode: 'all',
      physicsClass: this._wrClassFilter || 'all',
      limit: 20,
    };
    if (this._wrFilter === 'dry' || this._wrFilter === 'rain') {
      filterOpts.weather = this._wrFilter;
    } else if (['qualifying', 'race', 'practice'].includes(this._wrFilter)) {
      filterOpts.mode = this._wrFilter;
    }

    this.wrListEl.innerHTML = '<div class="f1-wr-empty">Caricamento classifica mondiale Top 20...</div>';
    const rows = await this.cloudSync.fetchTrackLeaderboard(this._activeTrackId, filterOpts);

    if (!rows || rows.length === 0) {
      this.wrListEl.innerHTML =
        '<div class="f1-wr-empty">Nessun giro valido registrato per questo filtro. Scendi in pista per stabilire il primo record!</div>';
      return;
    }

    this.wrListEl.innerHTML = rows
      .map((row) => {
        const teamMeta = getTeamMetaAny(row.teamId);
        const teamColor = teamMeta?.primaryColor || '#e10600';
        const rankCls =
          row.rank === 1 ? 'is-p1' : row.rank === 2 ? 'is-p2' : row.rank === 3 ? 'is-p3' : '';
        const gapStr = row.rank === 1 ? 'RECORD' : formatDeltaTime(row.gapToLeader) + 's';

        return `
          <button type="button" class="f1-wr-row" data-wr-record-id="${escapeHtml(row.id)}" title="Clicca per aprire la telemetria e confrontarla con la tua">
            <span class="f1-wr-rank ${rankCls}">#${row.rank}</span>
            <span class="f1-wr-driver-col">
              <span class="f1-wr-driver-name">${escapeHtml(row.driverName)} <small style="opacity:0.65;">(${escapeHtml(row.driverCode)})</small></span>
              <span class="f1-wr-car-meta">
                <i class="f1-wr-team-bar" style="background:${teamColor}"></i>
                <span>${escapeHtml(row.carName)}</span>
              </span>
            </span>
            <span class="f1-wr-badges">
              <span class="f1-wr-pill f1-wr-pill--class">${escapeHtml(row.physicsClassShort || 'F1')}</span>
              <span class="f1-wr-pill f1-wr-pill--${escapeHtml(row.compound)}">${escapeHtml(row.compound)}</span>
              <span class="f1-wr-pill">${formatWeatherIcon(row.weather)} ${formatModeShort(row.sessionMode)}</span>
              <span class="f1-wr-pill">${row.physicsActiveCount}/7</span>
            </span>
            <span class="f1-wr-time-col">
              <span class="f1-wr-row-time">${formatLapTime(row.lapTimeSec)}</span>
              <span class="f1-wr-row-gap">${gapStr} • 📊</span>
            </span>
          </button>
        `;
      })
      .join('');

    this.wrListEl.querySelectorAll('[data-wr-record-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const recId = btn.getAttribute('data-wr-record-id');
        if (recId) this.openGlobalLapTelemetryModal(recId);
      });
    });
  }

  _collectUserComparisonLaps() {
    const library = listSavedTelemetries();
    const session = this.lapRecorder ? this.lapRecorder.getSessionLaps() : [];
    const map = new Map();
    for (const lap of [...library, ...session]) {
      if (lap && !map.has(lap.id)) map.set(lap.id, lap);
    }
    return [...map.values()].sort((a, b) => a.lapTimeSec - b.lapTimeSec);
  }

  _populateGlobalCompareSelect(trackId) {
    if (!this.globalTelMySelectEl) return;
    const allUserLaps = this._collectUserComparisonLaps();
    const sameTrack = allUserLaps.filter((l) => l.trackId === trackId);
    const otherTracks = allUserLaps.filter((l) => l.trackId !== trackId);

    let html = '<option value="">— Solo giro selezionato —</option>';
    if (this._globalUploadedLap) {
      html += `<option value="__uploaded__">📁 File caricato: ${escapeHtml(this._globalUploadedLap.driverName)} (${formatLapTime(this._globalUploadedLap.lapTimeSec)})</option>`;
    }
    if (sameTrack.length > 0) {
      html += '<optgroup label="Le mie telemetrie su questa pista">';
      html += sameTrack
        .map(
          (l) =>
            `<option value="${escapeHtml(l.id)}">${formatLapTime(l.lapTimeSec)} • ${escapeHtml(l.carName)} (${l.compound}) ${formatWeatherIcon(l.weather)}</option>`
        )
        .join('');
      html += '</optgroup>';
    }
    if (otherTracks.length > 0) {
      html += '<optgroup label="Altre mie telemetrie salvate">';
      html += otherTracks
        .map(
          (l) =>
            `<option value="${escapeHtml(l.id)}">[${escapeHtml(l.trackName)}] ${formatLapTime(l.lapTimeSec)} • ${escapeHtml(l.carName)}</option>`
        )
        .join('');
      html += '</optgroup>';
    }
    this.globalTelMySelectEl.innerHTML = html;
  }

  async openGlobalLapTelemetryModal(recordId) {
    const lap = await this.cloudSync.fetchGlobalLapTelemetry(recordId);
    if (!lap) return;

    this._globalInspectLap = lap;
    this._globalCompareLap = null;
    this._globalUploadedLap = null;

    if (this.globalTelTitleEl) {
      this.globalTelTitleEl.textContent = `Telemetria Top 20 • ${lap.driverName} (${formatLapTime(lap.lapTimeSec)})`;
    }
    if (this.globalTelSubtitleEl) {
      this.globalTelSubtitleEl.textContent = `${lap.trackName} • ${lap.carName} • ${formatWeatherIcon(lap.weather)} ${formatModeShort(lap.sessionMode)} • Mescola ${lap.compound} • ${lap.physicsLabel}`;
    }

    this._populateGlobalCompareSelect(lap.trackId);
    this.modalManager.open('global-lap-telemetry-modal');
    requestAnimationFrame(() => this._renderGlobalTelemetryChart());
  }

  _renderGlobalTelemetryChart() {
    if (!this._globalChartView || !this._globalInspectLap) return;
    const list = [
      {
        id: this._globalInspectLap.id,
        lap: this._globalInspectLap,
        color: LAP_PALETTE[0],
        dashIdx: 0,
        visible: true,
        label: `TOP20 ${this._globalInspectLap.driverCode} • ${formatLapTime(this._globalInspectLap.lapTimeSec)}`,
      },
    ];
    if (this._globalCompareLap) {
      list.push({
        id: this._globalCompareLap.id,
        lap: this._globalCompareLap,
        color: LAP_PALETTE[1],
        dashIdx: 1,
        visible: true,
        label: `MIA ${this._globalCompareLap.driverCode} • ${formatLapTime(this._globalCompareLap.lapTimeSec)}`,
      });
    }
    this._globalChartView.setLaps(list, { referenceIndex: 0 });
  }

  // ===========================================================================
  // 4. DEDICATED TOP-MENU STUDIO: TELEMETRIA (2+ TELEMETRIE)
  // ===========================================================================

  onTabActivated(tab) {
    if (tab !== 'track' && this._wrDropdownOpen) {
      this._setWrDropdownOpen(false);
    }
    if (tab === 'track') {
      this.refreshAllWorldRecords();
    }
    if (tab === 'telemetry') {
      requestAnimationFrame(() => this._renderComparator());
    }
  }

  addLapToComparator(rawLap, { openTab = false } = {}) {
    if (!rawLap || !rawLap.samples) return;
    const existingIdx = this._compSlots.findIndex((s) => s.id === rawLap.id);
    if (existingIdx < 0) {
      const colorIdx = this._compSlots.length % LAP_PALETTE.length;
      this._compSlots.push({
        id: rawLap.id,
        lap: rawLap,
        color: LAP_PALETTE[colorIdx],
        dashIdx: colorIdx,
        visible: true,
        label: `${rawLap.driverCode || 'PIL'} • ${formatLapTime(rawLap.lapTimeSec)}`,
      });
    }
    if (openTab) {
      this.menuManager?.setActiveTab('telemetry');
    }
    this._renderComparator();
  }

  async _importFilesIntoComparator(files) {
    for (const file of files) {
      try {
        const text = await file.text();
        const parsed = parseTelemetryJson(text);
        if (parsed.ok) {
          this.addLapToComparator({ ...parsed.lap, source: 'file' });
        }
      } catch {
        // ignore unreadable file
      }
    }
  }

  _renderComparator() {
    if (this.compSlotsListEl) {
      if (this._compSlots.length === 0) {
        this.compSlotsListEl.innerHTML =
          '<span style="font-size:12px; color:#94a3b8;">Nessun giro caricato: aggiungi 2 o più telemetrie da Libreria, Top 20 o file <code>.f1tel.json</code>.</span>';
      } else {
        this.compSlotsListEl.innerHTML = this._compSlots
          .map((slot, idx) => {
            const isRef = idx === this._compRefIndex;
            const lap = slot.lap;
            return `
              <div class="f1-tel-slot-chip ${slot.visible ? '' : 'is-hidden'}" style="--slot-color:${slot.color}">
                <div class="f1-tel-slot-meta">
                  <strong>#${idx + 1} ${escapeHtml(lap.driverName)} • ${formatLapTime(lap.lapTimeSec)}</strong>
                  <span class="f1-tel-slot-sub">${escapeHtml(lap.trackName)} • ${escapeHtml(lap.carName)} (${escapeHtml(lap.compound)})</span>
                </div>
                <button type="button" class="f1-tel-slot-btn ${isRef ? 'is-ref' : ''}" data-slot-ref="${idx}" title="Imposta come giro di riferimento per il Delta">${isRef ? '★ RIF' : '☆'}</button>
                <button type="button" class="f1-tel-slot-btn" data-slot-toggle="${idx}" title="Mostra/Nascondi linea">${slot.visible ? '👁' : '🚫'}</button>
                <button type="button" class="f1-tel-slot-btn" data-slot-remove="${idx}" title="Rimuovi dal confronto">✕</button>
              </div>
            `;
          })
          .join('');

        this.compSlotsListEl.querySelectorAll('[data-slot-ref]').forEach((btn) => {
          btn.addEventListener('click', () => {
            this._compRefIndex = Number(btn.getAttribute('data-slot-ref')) || 0;
            this._renderComparator();
          });
        });
        this.compSlotsListEl.querySelectorAll('[data-slot-toggle]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const i = Number(btn.getAttribute('data-slot-toggle'));
            if (this._compSlots[i]) {
              this._compSlots[i].visible = !this._compSlots[i].visible;
              this._renderComparator();
            }
          });
        });
        this.compSlotsListEl.querySelectorAll('[data-slot-remove]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const i = Number(btn.getAttribute('data-slot-remove'));
            this._compSlots.splice(i, 1);
            if (this._compRefIndex >= this._compSlots.length) {
              this._compRefIndex = Math.max(0, this._compSlots.length - 1);
            }
            this._renderComparator();
          });
        });
      }
    }

    this._compChartView?.setLaps(this._compSlots, {
      referenceIndex: this._compRefIndex,
      resetZoom: false,
    });
  }

  _openTelemetryPicker(mode = 'library') {
    this._pickerMode = mode;
    if (this.pickerTitleEl) {
      this.pickerTitleEl.textContent =
        mode === 'top20'
          ? 'Aggiungi Telemetria dalla Classifica Mondiale Top 20'
          : 'Aggiungi Telemetria dalla Libreria o Sessione Corrente';
    }
    if (this.pickerTrackSelectEl) {
      const prefix = mode === 'library' ? '<option value="all">Tutti i Circuiti</option>' : '';
      this.pickerTrackSelectEl.innerHTML =
        prefix +
        ALL_TRACKS.map(
          (t) =>
            `<option value="${escapeHtml(t.id)}">${t.trackSeries === 'wec_gt3' ? 'WEC/GT3' : `R${t.round}`} • ${escapeHtml(t.name)}</option>`
        ).join('');
      this.pickerTrackSelectEl.value = mode === 'top20' ? this._activeTrackId : 'all';
    }
    this.modalManager.open('telemetry-picker-modal');
    this._renderPickerList();
  }

  async _renderPickerList() {
    if (!this.pickerListEl) return;
    const selectedTrack = this.pickerTrackSelectEl?.value || 'all';

    if (this._pickerMode === 'top20') {
      this.pickerListEl.innerHTML = '<div class="f1-wr-empty">Caricamento Top 20...</div>';
      const rows = await this.cloudSync.fetchTrackLeaderboard(selectedTrack, { limit: 20 });
      if (!rows.length) {
        this.pickerListEl.innerHTML =
          '<div class="f1-wr-empty">Nessun giro mondiale registrato su questo circuito.</div>';
        return;
      }
      this.pickerListEl.innerHTML = rows
        .map((row) => {
          const teamColor = getTeamMetaAny(row.teamId)?.primaryColor || '#e10600';
          return `
            <button type="button" class="f1-wr-row" data-pick-global-id="${escapeHtml(row.id)}">
              <span class="f1-wr-rank ${row.rank <= 3 ? `is-p${row.rank}` : ''}">#${row.rank}</span>
              <span class="f1-wr-driver-col">
                <span class="f1-wr-driver-name">${escapeHtml(row.driverName)} (${escapeHtml(row.driverCode)})</span>
                <span class="f1-wr-car-meta"><i class="f1-wr-team-bar" style="background:${teamColor}"></i>${escapeHtml(row.carName)}</span>
              </span>
              <span class="f1-wr-badges">
                <span class="f1-wr-pill f1-wr-pill--${escapeHtml(row.compound)}">${escapeHtml(row.compound)}</span>
                <span class="f1-wr-pill">${formatWeatherIcon(row.weather)} ${formatModeShort(row.sessionMode)}</span>
              </span>
              <span class="f1-wr-time-col">
                <span class="f1-wr-row-time">${formatLapTime(row.lapTimeSec)}</span>
                <span class="f1-wr-row-gap">+ Aggiungi</span>
              </span>
            </button>
          `;
        })
        .join('');

      this.pickerListEl.querySelectorAll('[data-pick-global-id]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const recId = btn.getAttribute('data-pick-global-id');
          const lap = await this.cloudSync.fetchGlobalLapTelemetry(recId);
          if (lap) {
            this.addLapToComparator(lap);
            this.modalManager.close('telemetry-picker-modal', 'picked');
          }
        });
      });
      return;
    }

    // Mode 'library' (Libreria salvata + Giri sessione corrente)
    const all = this._collectUserComparisonLaps().filter(
      (l) => selectedTrack === 'all' || l.trackId === selectedTrack
    );
    if (!all.length) {
      this.pickerListEl.innerHTML =
        '<div class="f1-wr-empty">Nessuna telemetria salvata nella libreria o nella sessione. Completa un giro e premi "Salva in Libreria" o importa un file <code>.f1tel.json</code>.</div>';
      return;
    }

    this.pickerListEl.innerHTML = all
      .map((lap) => {
        const teamColor = getTeamMetaAny(lap.teamId)?.primaryColor || '#38bdf8';
        const isSaved = hasSavedTelemetry(lap.id);
        return `
          <div class="f1-wr-row" style="cursor:default;">
            <span class="f1-wr-rank">${isSaved ? '★' : '⏱'}</span>
            <button type="button" data-pick-lib-id="${escapeHtml(lap.id)}" style="background:none; border:none; color:inherit; text-align:left; cursor:pointer; padding:0;" class="f1-wr-driver-col">
              <span class="f1-wr-driver-name">${escapeHtml(lap.trackName)} — ${escapeHtml(lap.driverName)}</span>
              <span class="f1-wr-car-meta"><i class="f1-wr-team-bar" style="background:${teamColor}"></i>${escapeHtml(lap.carName)} • ${formatWeatherIcon(lap.weather)} ${formatModeShort(lap.sessionMode)}</span>
            </button>
            <span class="f1-wr-badges">
              <span class="f1-wr-pill f1-wr-pill--${escapeHtml(lap.compound)}">${escapeHtml(lap.compound)}</span>
              ${isSaved ? `<button type="button" class="f1-tel-slot-btn" data-del-lib-id="${escapeHtml(lap.id)}" title="Elimina dalla libreria">🗑</button>` : ''}
            </span>
            <button type="button" data-pick-lib-id="${escapeHtml(lap.id)}" style="background:none; border:none; color:inherit; cursor:pointer; padding:0;" class="f1-wr-time-col">
              <span class="f1-wr-row-time">${formatLapTime(lap.lapTimeSec)}</span>
              <span class="f1-wr-row-gap">+ Aggiungi</span>
            </button>
          </div>
        `;
      })
      .join('');

    this.pickerListEl.querySelectorAll('[data-pick-lib-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-pick-lib-id');
        const found = all.find((l) => l.id === id);
        if (found) {
          this.addLapToComparator(found);
          this.modalManager.close('telemetry-picker-modal', 'picked');
        }
      });
    });

    this.pickerListEl.querySelectorAll('[data-del-lib-id]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-del-lib-id');
        if (!id) return;
        deleteSavedTelemetry(id);
        await this.cloudSync.deleteTelemetryFromCloudLibrary(id);
        this._renderPickerList();
      });
    });
  }
}

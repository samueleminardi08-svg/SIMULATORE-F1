/**
 * Gestore dell'interfaccia HUD 4K stile F1 TV (Step 4 & Step 5).
 * - A sinistra a tutta altezza: sessione, tempi 2x2 e torre delta con tutti i 22 piloti senza scroll
 *   e scorrimento GPU (translate3d) delle righe durante i sorpassi con dirty-checking DOM a 60 FPS.
 * - In basso al centro: barra dei 3 settori ufficiali (S1, S2, S3) colorati
 *   in viola/verde/giallo e telemetria centrale (tempo giro m:ss.SSS, delta, marcia, km/h, RPM, superficie).
 */

import {
  CAR_PHYSICS_CONFIG,
  SURFACE_PHYSICS,
  TIMING_CONFIG,
  TIRE_COMPOUNDS,
  WEATHER_CONFIG,
} from '../config/constants.js';
import { getDifficultyConfig } from '../config/difficulty.js';
import {
  formatKeyCodeLabel,
  loadKeybindings,
  normalizeKeybindings,
} from '../config/keybindings.js';
import {
  applyHudLayoutToBody,
  cycleHudLayoutId,
  getHudLayoutConfig,
  loadSavedHudLayout,
  normalizeHudLayoutId,
  saveHudLayout,
} from '../config/hudLayouts.js';
import {
  WIDGET_CATALOG,
  applyWidgetPlacementToElement,
  getActiveCustomHudProfile,
  getEffectiveWidgetVisibility,
  loadCustomHudStore,
} from '../config/customHudConfig.js';
import {
  CustomHudWidgets,
  buildLiveHudSnapshot,
  buildMockHudSnapshot,
} from './CustomHudWidgets.js';
import { PHYSICS_TOGGLE_DEFS, normalizePhysicsSettings } from '../config/physicsSettings.js';
import { getVehiclePhysicsProfile } from '../config/vehiclePhysicsProfiles.js';
import { computePitStopVisualState } from '../race/PitLaneManager.js';
import { CAREER_RACE_LAPS, RACE_TOTAL_LAPS } from '../config/f1_2026_data.js';
import { formatAwardsSummary } from '../career/F1Awards.js';
import { evaluateLapRecord, evaluateSectorRecord } from '../career/TrackRecordsStorage.js';
import { formatDeltaTime, formatLapTime, formatSectorTime } from '../race/TimingSystem.js';
import { computeCarTelemetrySnapshot } from '../physics/PhysicsDiagnostics.js';
import { queryPitLane } from '../tracks/PitLaneGeometry.js';
import { getCarTrackRecoveryState } from '../core/WorldState.js';
import { ModalManager } from './ModalManager.js';
import { getTeamLogoUrl, TEAM_LOGO_INVERT_ON_DARK } from './UiTheme.js';
import { getSkyPresetById } from '../rendering/SkyPresets.js';

const COMPOUND_POOL = ['S', 'S', 'M', 'M', 'H'];
export const MAX_MULTIPLAYER_TIMING_CARDS = 3;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveDriverCompound(rowData, sessionMode, weather, carRef = null) {
  const realComp = carRef?.aeroTire?.compound;
  if (realComp && TIRE_COMPOUNDS[realComp]) return realComp;
  if (weather === 'rain') return 'W';
  if (sessionMode === 'qualifying') return 'S';
  const seed = Number(rowData?.driverNumber) || Number(rowData?.position) || 1;
  return COMPOUND_POOL[seed % COMPOUND_POOL.length];
}

function getLogoClassName(teamId, baseClass) {
  const key = String(teamId || '').toLowerCase();
  if (TEAM_LOGO_INVERT_ON_DARK.has(key)) return `${baseClass} is-invert-dark`;
  if (key === 'alpine') return `${baseClass} is-alpine-tint`;
  return baseClass;
}

const TYRE_KEYS = ['fl', 'fr', 'rl', 'rr'];
const _surnameCache = new Map();

function extractDriverSurname(driverName, fallbackCode) {
  const clean = String(driverName || '').trim();
  const key = `${clean}|${fallbackCode || ''}`;
  const cached = _surnameCache.get(key);
  if (cached !== undefined) return cached;
  let res;
  if (!clean) {
    res = String(fallbackCode || 'PIL').replace(/\*$/, '').toUpperCase();
  } else {
    const parts = clean.split(/\s+/);
    res = parts[parts.length - 1].toUpperCase();
  }
  if (_surnameCache.size > 128) _surnameCache.clear();
  _surnameCache.set(key, res);
  return res;
}

function getRpmBarColor(rpmRatio) {
  if (rpmRatio >= 0.88) return '#a855f7'; // Viola cambiata
  if (rpmRatio >= 0.72) return '#ef4444'; // Rosso zona alta
  if (rpmRatio >= 0.5) return '#f59e0b';  // Ambra
  return '#22c55e';                       // Verde
}

function getDeltaColorClass(deltaSeconds, isOverallBestPace = false) {
  if (deltaSeconds === null || deltaSeconds === undefined || !Number.isFinite(deltaSeconds)) {
    return 'delta-neutral';
  }
  if (isOverallBestPace && deltaSeconds < -0.001) return 'delta-purple';
  if (deltaSeconds < -0.001) return 'delta-green';
  if (deltaSeconds > 0.001) return 'delta-yellow';
  return 'delta-neutral';
}

function formatTimerMMSS(seconds) {
  const safe = Math.max(0, Math.ceil(seconds ?? 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export class HudOverlay {
  constructor(options = {}) {
    this.onCareerRaceFinished = options.onCareerRaceFinished || null;
    this.onSessionRaceFinished = options.onSessionRaceFinished || null;
    this.onFinishModalClose = options.onFinishModalClose || null;
    this.onQualiModalClose = options.onQualiModalClose || null;
    this.onTrackRecordUpdated = options.onTrackRecordUpdated || null;
    this.modalManager = options.modalManager || new ModalManager();
    this._roomCode = '';
    this._roomRole = 'offline';
    this._sessionStatGrantedKey = '';

    this.trackNameEl = document.getElementById('track-name');
    this.cameraLabelEl = document.getElementById('camera-label');
    this.roomBadgeEl = document.getElementById('hud-room-badge');
    this.hudCycleLayoutBtnEl = document.getElementById('hud-cycle-layout-btn');
    this.minimalPillEl = document.getElementById('hud-minimal-pill');
    this.minLapEl = document.getElementById('hud-min-lap');
    this.minPosEl = document.getElementById('hud-min-pos');
    this.minTimeEl = document.getElementById('hud-min-time');
    this.minDeltaEl = document.getElementById('hud-min-delta');
    this.inputTraceCardEl = document.getElementById('hud-input-trace-card');
    this.inputTraceCanvasEl = document.getElementById('hud-input-trace-canvas');
    this.traceAccValEl = document.getElementById('hud-trace-acc-val');
    this.traceFreValEl = document.getElementById('hud-trace-fre-val');
    this.traceSteValEl = document.getElementById('hud-trace-ste-val');
    this._inputTraceCtx = this.inputTraceCanvasEl?.getContext?.('2d') || null;
    this._inputTraceHistory = [];
    this._hudLayoutId = normalizeHudLayoutId(options.hudLayoutId || loadSavedHudLayout());
    this._customHudProfile =
      options.customHudProfile || getActiveCustomHudProfile(loadCustomHudStore());
    this._customHudWidgets = new CustomHudWidgets();
    this._hudEditorActive = false;
    this._hudEditorCameraOverride = null;
    this._appliedCustomExistingEls = new Set();
    this._customTimingMaxRows = null;

    // Pannello sinistro: Hero Giri / Cronometro Q, Best Lap & Settori in risalto, Classifica Gara
    this.heroSessionBoxEl = document.getElementById('hud-hero-session-box');
    this.heroStageEl = document.getElementById('hud-hero-stage');
    this.lapNumberEl = document.getElementById('hud-lap-number');
    this.posBadgeEl = document.getElementById('hud-pos-badge');
    this.leftDeltaBadgeEl = document.getElementById('hud-left-delta');
    this.leftCurrentLapEl = document.getElementById('hud-left-current-lap');
    this.leftLastLapEl = document.getElementById('hud-left-last-lap');
    this.bestLapCardEl = document.getElementById('hud-best-lap-card');
    this.recLapCardEl = document.getElementById('hud-rec-lap-card');
    this.leftBestLapEl = document.getElementById('hud-left-best-lap');
    this.leftOverallBestEl = document.getElementById('hud-left-overall-best');
    this.leftSectorItems = [1, 2, 3].map((n) => ({
      box: document.getElementById(`hud-left-s${n}`),
      timeEl: document.getElementById(`hud-left-s${n}-time`),
    }));
    this.leftDriverRowsEl = document.getElementById('hud-driver-rows');

    // Semaforo partenza F1 (5 luci rosse) & Modale fine gara
    this.startGantryEl = document.getElementById('start-lights-gantry');
    this.startLightsStatusEl = document.getElementById('start-lights-status');
    this.startLightEls = [1, 2, 3, 4, 5].map((n) => document.getElementById(`start-light-${n}`));
    this.raceFinishModalEl = document.getElementById('race-finish-modal');
    this.finishTitleEl = document.getElementById('race-finish-title');
    this.finishSummaryEl = document.getElementById('race-finish-summary');
    this.careerRewardBoxEl = document.getElementById('race-career-reward-box');
    this.finishOpenMenuBtnEl = document.getElementById('finish-open-menu-btn');
    this.finishTableBodyEl = document.getElementById('race-finish-table-body');
    this._finishShown = false;

    // Pannello in basso al centro: 3 Settori F1 e telemetria
    this.sectorsContainerEl = document.getElementById('sectors-bar');
    this.centerLapTimeEl = document.getElementById('center-lap-time');
    this.centerDeltaEl = document.getElementById('center-delta-value');
    this.gearValueEl = document.getElementById('gear-value');
    this.speedValueEl = document.getElementById('speed-value');
    this.rpmValueEl = document.getElementById('rpm-value');
    this.rpmBarFillEl = document.getElementById('rpm-bar-fill');
    this.surfaceBadgeEl = document.getElementById('surface-badge');
    this.weatherBadgeEl = document.getElementById('weather-badge');
    this.tireHealthValueEl = document.getElementById('tire-health-value');
    this.tireBarFillEl = document.getElementById('tire-bar-fill');
    this.tireCompoundBadgeEl = document.getElementById('hud-tire-compound-badge');
    this.tireTempEl = document.getElementById('hud-tire-temp');
    this.grainingChipEl = document.getElementById('hud-graining-chip');
    this.blisteringChipEl = document.getElementById('hud-blistering-chip');
    this.racePitWidgetEl = document.getElementById('hud-race-pit-widget');
    this.boxRequestBtnEl = document.getElementById('hud-box-request-btn');
    this.pitCompLabelEl = document.getElementById('hud-pit-comp-label');
    this.pitCompToastEl = document.getElementById('hud-pit-comp-toast');
    this.nextCompoundBtns = [...document.querySelectorAll('[data-next-compound]')];
    this.pdiagKeyBadgeEl = document.getElementById('pdiag-key-badge');
    this._keybindings = normalizeKeybindings(options.keybindings || loadKeybindings());
    this._pitToastText = '';
    this._pitToastUntil = 0;
    this.pitStopTimerEl = document.getElementById('hud-pitstop-timer');
    this.pitStopClockEl = document.getElementById('hud-pitstop-clock');
    this.pitStopPhaseEl = document.getElementById('hud-pitstop-phase');
    this.pitStopCompoundEl = document.getElementById('hud-pitstop-compound');

    // Grafica AWS F1 TYRE PERFORMANCE in basso a destra
    this.tyreCardEl = document.getElementById('hud-tyre-perf-card');
    this.tyreTeamBarEl = document.getElementById('tyre-card-team-bar');
    this.tyreDriverEl = document.getElementById('tyre-card-driver');
    this.tyrePctEls = {
      fl: document.getElementById('tyre-pct-fl'),
      fr: document.getElementById('tyre-pct-fr'),
      rl: document.getElementById('tyre-pct-rl'),
      rr: document.getElementById('tyre-pct-rr'),
    };
    this.tyreTempEls = {
      fl: document.getElementById('tyre-temp-fl'),
      fr: document.getElementById('tyre-temp-fr'),
      rl: document.getElementById('tyre-temp-rl'),
      rr: document.getElementById('tyre-temp-rr'),
    };
    this.tyreSvgEls = {
      fl: document.getElementById('tyre-svg-fl'),
      fr: document.getElementById('tyre-svg-fr'),
      rl: document.getElementById('tyre-svg-rl'),
      rr: document.getElementById('tyre-svg-rr'),
    };
    this.tyreCompBadgeEl = document.getElementById('tyre-card-comp-badge');
    this.tyreCompNameEl = document.getElementById('tyre-card-comp-name');
    this.tyreStintLapsEl = document.getElementById('tyre-card-stint-laps');
    this.tyreDegBadgeEl = document.getElementById('tyre-card-deg-badge');
    this.downforceValueEl = document.getElementById('downforce-value');
    this.lockupAlertEl = document.getElementById('lockup-alert');
    this.trackLimitsBadgeEl = document.getElementById('track-limits-badge');
    this.trackLimitsBannerEl = document.getElementById('track-limits-banner');
    this.pitReleaseIndicatorEl = document.getElementById('pit-release-indicator');
    this.pitReleaseTextEl = document.getElementById('pit-release-text');
    this.pitReleaseMetaEl = document.getElementById('pit-release-meta');
    this.pitActionBarEl = document.getElementById('hud-pit-action-bar');
    this.pitActionTextEl = document.getElementById('hud-pit-action-text');
    this.exitPitBtnEl = document.getElementById('hud-exit-pit-btn');
    this.quickPitReturnBtnEl = document.getElementById('hud-quick-pit-return-btn');
    this.resetTrackBtnEl = document.getElementById('hud-reset-track-btn');
    this.recoveryProgressEl = document.getElementById('hud-recovery-progress');
    this.recoveryProgressFillEl = document.getElementById('hud-recovery-progress-fill');
    this.recoveryVignetteEl = document.getElementById('recovery-fx-vignette');
    this.trackRecordBannerEl = document.getElementById('track-record-banner');
    this.trackRecordBadgeEl = document.getElementById('track-record-badge');
    this.trackRecordTitleEl = document.getElementById('track-record-title');
    this.trackRecordSubEl = document.getElementById('track-record-sub');
    this._recordsTrackId = null;
    this._seenSectorSeq = 0;
    this._seenLapSeq = 0;
    this._recordBannerUntil = 0;
    this._recordBannerState = null;

    // Qualifiche Q1/Q2/Q3 & Modale riepilogo (Step 8–10)
    this.qualiHudControlsEl = document.getElementById('qualifying-hud-controls');
    this.qualiCutoffInfoEl = document.getElementById('quali-cutoff-info');
    this.qualiSkipVotesInfoEl = document.getElementById('quali-skip-votes-info');
    this.qualiModalEl = document.getElementById('qualifying-modal');
    this.qualiModalTitleEl = document.getElementById('quali-modal-title');
    this.qualiModalSummaryEl = document.getElementById('quali-modal-summary');
    this.qualiModalTableBodyEl = document.getElementById('quali-modal-table-body');
    this.qualiNextBtnEl = document.getElementById('quali-next-btn');
    this.qualiSkipToRaceBtnEl = document.getElementById('quali-skip-to-race-btn');
    this._finishDismissed = false;
    this._lastQualiModalKey = '';
    this._activeQualiModalKey = '';
    this._dismissedQualiModalKey = '';

    this._sectorCards = [];
    this._driverRowById = new Map();
    this._activeDriverIds = new Set();
    this._cameraModeId = 'tcam';

    // Elementi Halo Onboard Telemetry HUD (F1 2026 Broadcast)
    this.haloHudEl = document.getElementById('f1-halo-hud');
    this.haloSpeedKmhEl = document.getElementById('halo-speed-kmh');
    this.haloSpeedMphEl = document.getElementById('halo-speed-mph');
    this.haloSpeedArcEl = document.getElementById('halo-speed-arc');
    this.haloRpmArcEl = document.getElementById('halo-rpm-arc');
    this.haloRechargeArcEl = document.getElementById('halo-recharge-arc');
    this.haloDeployArcEl = document.getElementById('halo-deploy-arc');
    this.haloRechargeLabelEl = document.getElementById('halo-recharge-label');
    this.haloDeployLabelEl = document.getElementById('halo-deploy-label');
    this.haloAeroLine1El = document.getElementById('halo-aero-line1');
    this.haloAeroLine2El = document.getElementById('halo-aero-line2');
    this.haloRpmMaxLabelEl = document.getElementById('halo-rpm-max-label');
    this.haloClassBadgeGroupEl = document.getElementById('halo-class-badge-group');
    this.haloClassBadgeBgEl = document.getElementById('halo-class-badge-bg');
    this.haloClassBadgeEl = document.getElementById('halo-class-badge');
    this.haloTireFillEl = document.getElementById('halo-tire-fill');
    this.haloStatusPrimaryEl = document.getElementById('halo-status-primary');
    this.haloStatusPrimaryBgEl = document.getElementById('halo-status-primary-bg');
    this.haloStatusSecondaryEl = document.getElementById('halo-status-secondary');
    this.haloStatusSecondaryBgEl = document.getElementById('halo-status-secondary-bg');
    this.haloDownforceValEl = document.getElementById('halo-downforce-val');
    this.haloTurnStatusEl = document.getElementById('halo-turn-status');
    this.haloTlStatusEl = document.getElementById('halo-tl-status');
    this.haloRivalAheadEl = document.getElementById('halo-rival-ahead');
    this.haloPlayerTagEl = document.getElementById('halo-player-tag');
    this.haloPlayerAccentEl = document.getElementById('halo-player-accent');
    this.haloBrakeSegs = Array.from({ length: 10 }, (_, idx) =>
      document.getElementById(`halo-brake-seg-${idx}`)
    );
    this.haloThrottleSegs = Array.from({ length: 10 }, (_, idx) =>
      document.getElementById(`halo-throttle-seg-${idx}`)
    );
    this.haloGearMap = {
      N: document.getElementById('halo-gear-N'),
      1: document.getElementById('halo-gear-1'),
      2: document.getElementById('halo-gear-2'),
      3: document.getElementById('halo-gear-3'),
      4: document.getElementById('halo-gear-4'),
      5: document.getElementById('halo-gear-5'),
      6: document.getElementById('halo-gear-6'),
      7: document.getElementById('halo-gear-7'),
      8: document.getElementById('halo-gear-8'),
    };
    this.haloGearEntries = Object.entries(this.haloGearMap);
    // Dock Card Tempi Broadcast F1 2026 (in basso al centro, entrambe le viste T-Cam e Abitacolo:
    // attivo solo in Qualifiche, Prove Libere e Multigiocatore; nascosto in Gara singolo giocatore)
    this.timingCardsDockEl = document.getElementById('f1-timing-cards-dock');
    this.timingCardsRowEl = document.getElementById('f1-timing-cards-row');
    this.mpTimingPickerEl = document.getElementById('f1-mp-timing-picker');
    this.mpTimingToggleBtnEl = document.getElementById('f1-mp-timing-toggle-btn');
    this.mpTimingCountEl = document.getElementById('f1-mp-timing-count');
    this.mpTimingChevronEl = document.getElementById('f1-mp-timing-chevron');
    this.mpTimingChipsEl = document.getElementById('f1-mp-timing-chips');
    this.timingCardSlots = this._collectTimingCardSlots();
    this._mpSelectedTimingIds = [];
    this._mpHasManualSelection = false;
    this._mpPickerCollapsed = false;
    this._mpPickerKey = '';
    this._lastTimingDockContext = null;

    // Compatibilità riferimenti slot 0
    const firstSlot = this.timingCardSlots[0] || null;
    this.haloCardPosEl = firstSlot?.posEl || document.getElementById('halo-card-pos');
    this.haloCardLogoEl = firstSlot?.logoEl || document.getElementById('halo-card-logo');
    this.haloCardNameEl = firstSlot?.nameEl || document.getElementById('halo-card-name');
    this.haloCardCompoundEl =
      firstSlot?.compoundEl || document.getElementById('halo-card-compound');
    this.haloCardAccentEl = firstSlot?.accentEl || document.getElementById('halo-card-accent');
    this.haloCardLapEl = firstSlot?.lapEl || document.getElementById('halo-card-lap');
    this.haloCardRefTimeEl =
      firstSlot?.refTimeEl || document.getElementById('halo-card-ref-time');
    this.haloCardRefLabelEl =
      firstSlot?.refLabelEl || document.getElementById('halo-card-ref-label');
    this.haloSectorEls = firstSlot?.sectorEls || [
      document.getElementById('halo-s1'),
      document.getElementById('halo-s2'),
      document.getElementById('halo-s3'),
    ];
    this._bindMultiplayerTimingPicker();

    // Pannello temporaneo Diagnosi Fisica Step 6a (toggle F3)
    this._physicsDebugVisible = false;
    this.pdiagPanelEl = document.getElementById('physics-debug-panel');
    this.pdiagInputsEl = document.getElementById('pdiag-inputs');
    this.pdiagSteerEl = document.getElementById('pdiag-steer');
    this.pdiagRadiusEl = document.getElementById('pdiag-radius');
    this.pdiagLockupRatioEl = document.getElementById('pdiag-lockup-ratio');
    this.pdiagLockupStateEl = document.getElementById('pdiag-lockup-state');
    this.pdiagEnvEl = document.getElementById('pdiag-env');

    this._activeSkyLabel = null;
    this._activeSkyPreset = null;
    this._buildSectorCards();
    this._registerModals();
    this.setKeybindings(this._keybindings);
    this.setHudLayout(this._hudLayoutId, { persist: false, silent: true });
  }

  setKeybindings(nextBindings) {
    this._keybindings = normalizeKeybindings(nextBindings);
    if (this.hudCycleLayoutBtnEl) {
      const cfg = getHudLayoutConfig(this._hudLayoutId);
      const hudKey = formatKeyCodeLabel(this._keybindings.cycleHud || 'KeyH');
      this._setAttr(
        this.hudCycleLayoutBtnEl,
        'title',
        `Cambia stile HUD (${cfg.label}) [${hudKey}]`
      );
    }
    if (this.pdiagKeyBadgeEl) {
      this._setText(this.pdiagKeyBadgeEl, `[${formatKeyCodeLabel(this._keybindings.physicsDebug)}]`);
    }
    if (this.exitPitBtnEl) {
      this._setText(
        this.exitPitBtnEl,
        `Esci dai Box [${formatKeyCodeLabel(this._keybindings.accelerate)}]`
      );
    }
    if (this.resetTrackBtnEl) {
      this._setText(
        this.resetTrackBtnEl,
        `Rimetti in Pista [${formatKeyCodeLabel(this._keybindings.resetToTrack)}]`
      );
    }
  }

  notifyTrackReset() {
    this._pitToastText = 'VETTURA RIMESSA IN PISTA — PROTEZIONE 2s';
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._pitToastUntil = now + 2600;
  }

  notifyFlyingLap(speedKmh = null) {
    const speedLabel = Number.isFinite(speedKmh) ? ` • ${Math.round(speedKmh)} KM/H` : '';
    this._pitToastText = `GIRO LANCIATO • 300m DAL TRAGUARDO${speedLabel}`;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._pitToastUntil = now + 2600;
  }

  notifyFlyingLapUnavailable(message = 'GIRO LANCIATO NON DISPONIBILE IN GARA') {
    this._pitToastText = message;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._pitToastUntil = now + 2200;
  }

  notifyPitCompoundChanged(compoundId, fittedNow = false) {
    const spec = TIRE_COMPOUNDS[compoundId];
    if (!spec) return;
    this._pitToastText = fittedNow
      ? `GOMME MONTATE AI BOX: ${spec.name.toUpperCase()} (${spec.id})`
      : `PROSSIMO PIT STOP: ${spec.name.toUpperCase()} (${spec.id})`;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._pitToastUntil = now + 2600;
  }

  setSkyLabel(label) {
    this._activeSkyLabel = label || null;
  }

  setSkyPreset(preset) {
    this._activeSkyPreset = preset || null;
    this._activeSkyLabel = preset?.label || preset?.shortLabel || null;
  }

  _setAttr(el, name, value) {
    if (!el) return;
    const str = String(value ?? '');
    const cache = (el.__hudAttrs ||= {});
    if (cache[name] !== str) {
      cache[name] = str;
      el.setAttribute(name, str);
    }
  }

  _setText(el, value) {
    if (!el) return;
    const str = String(value ?? '');
    if (el.__hudText !== str) {
      el.__hudText = str;
      el.textContent = str;
    }
  }

  _setClass(el, className) {
    if (!el) return;
    if (el.__hudClass !== className) {
      el.__hudClass = className;
      el.className = className;
    }
  }

  _setDisplay(el, display) {
    if (!el) return;
    if (el.__hudDisplay !== display) {
      el.__hudDisplay = display;
      el.style.display = display;
    }
  }

  _setStyle(el, prop, value) {
    if (!el) return;
    const cache = (el.__hudStyles ||= {});
    if (cache[prop] !== value) {
      cache[prop] = value;
      el.style[prop] = value;
    }
  }

  _setCssVar(el, name, value) {
    if (!el) return;
    const cache = (el.__hudVars ||= {});
    if (cache[name] !== value) {
      cache[name] = value;
      el.style.setProperty(name, value);
    }
  }

  _registerModals() {
    this.modalManager.register('race-finish-modal', {
      element: this.raceFinishModalEl,
      onClose: () => {
        this._finishShown = false;
        this._finishDismissed = true;
        if (this.careerRewardBoxEl) {
          this.careerRewardBoxEl.style.display = 'none';
        }
        if (this.onFinishModalClose) {
          this.onFinishModalClose();
        }
      },
    });

    this.modalManager.register('qualifying-modal', {
      element: this.qualiModalEl,
      onClose: () => {
        this._dismissedQualiModalKey = this._activeQualiModalKey;
        this._lastQualiModalKey = '';
        if (this.onQualiModalClose) {
          this.onQualiModalClose();
        }
      },
    });
  }

  resetDismissedModals() {
    this._dismissedQualiModalKey = '';
  }

  resetTrackRecordTracking(trackId = null) {
    this._recordsTrackId = trackId || null;
    this._seenSectorSeq = 0;
    this._seenLapSeq = 0;
    this._recordBannerUntil = 0;
    this._recordBannerState = null;
    this._setDisplay(this.trackRecordBannerEl, 'none');
  }

  setTrackName(name) {
    this._setText(this.trackNameEl, name);
  }

  setCameraLabel(label) {
    this._setText(this.cameraLabelEl, label);
  }

  setCameraMode(mode) {
    if (!mode) return;
    this._cameraModeId = mode.id || 'tcam';
    this.setCameraLabel(mode.label || '');
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.cameraMode = this._cameraModeId;
    }
    if (this._hudLayoutId === 'custom' && !this._hudEditorActive) {
      this.applyCustomHudLayoutNow();
    }
  }

  getHudLayout() {
    return this._hudLayoutId;
  }

  setHudLayout(layoutId, { persist = true, silent = false } = {}) {
    const normalized = persist ? saveHudLayout(layoutId) : normalizeHudLayoutId(layoutId);
    const prevLayout = this._hudLayoutId;
    this._hudLayoutId = normalized;
    applyHudLayoutToBody(normalized);
    if (normalized !== 'custom' && !this._hudEditorActive && prevLayout === 'custom') {
      this._clearCustomHudInlineStyles();
    }
    if (normalized === 'custom' || this._hudEditorActive) {
      this.applyCustomHudLayoutNow();
    } else {
      this._customHudWidgets?.setVisible(false);
    }
    const cfg = getHudLayoutConfig(normalized);
    if (this.hudCycleLayoutBtnEl) {
      const hudKey = formatKeyCodeLabel(this._keybindings?.cycleHud || 'KeyH');
      this._setText(this.hudCycleLayoutBtnEl, `HUD: ${cfg.shortLabel}`);
      this._setAttr(
        this.hudCycleLayoutBtnEl,
        'title',
        `Cambia stile HUD (${cfg.label}) [${hudKey}]`
      );
    }
    if (!silent) {
      this._pitToastText = `LAYOUT HUD: ${cfg.label.toUpperCase()}`;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this._pitToastUntil = now + 2200;
    }
    return normalized;
  }

  setCustomHudProfile(profile, { refreshNow = true } = {}) {
    if (profile && typeof profile === 'object') {
      this._customHudProfile = profile;
      if (refreshNow && (this._hudLayoutId === 'custom' || this._hudEditorActive)) {
        this.applyCustomHudLayoutNow();
      }
    }
  }

  getCustomHudProfile() {
    return this._customHudProfile;
  }

  getCustomHudWidgets() {
    return this._customHudWidgets;
  }

  getDeltaReferenceMode() {
    const w = this._customHudProfile?.widgets?.find((x) => x.type === 'lap_delta');
    const mode = w?.options?.referenceMode;
    return mode === 'global' || mode === 'session' || mode === 'personal' ? mode : 'personal';
  }

  setHudEditorMode(active, { cameraOverride = null } = {}) {
    this._hudEditorActive = Boolean(active);
    this._hudEditorCameraOverride = cameraOverride || null;
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('is-hud-editor-open', this._hudEditorActive);
    }
    if (this._hudEditorActive) {
      this.applyCustomHudLayoutNow();
    } else if (this._hudLayoutId === 'custom') {
      this.applyCustomHudLayoutNow();
    } else {
      this._clearCustomHudInlineStyles();
      this._customHudWidgets?.setVisible(false);
    }
  }

  _clearCustomHudInlineStyles() {
    for (const el of this._appliedCustomExistingEls) {
      if (!el) continue;
      el.style.position = '';
      el.style.left = '';
      el.style.top = '';
      el.style.right = '';
      el.style.bottom = '';
      el.style.margin = '';
      el.style.transformOrigin = '';
      el.style.transform = '';
      el.style.opacity = '';
      el.style.display = '';
      el.style.zIndex = '';
      delete el.dataset.widgetBg;
      delete el.dataset.widgetInstance;
      el.classList.remove('is-editor-cam-hidden', 'is-custom-hud-hidden');
      // Pulisce sub-toggle interni
      el.removeAttribute('data-cw-hide-header');
      el.removeAttribute('data-cw-hide-laptimes');
      el.removeAttribute('data-cw-hide-sectors');
      el.removeAttribute('data-cw-hide-tower');
      el.removeAttribute('data-cw-hide-compound');
      el.removeAttribute('data-cw-hide-logos');
      el.removeAttribute('data-cw-hide-pos');
      el.removeAttribute('data-cw-hide-lap');
      el.removeAttribute('data-cw-hide-delta');
      el.removeAttribute('data-cw-hide-windbtn');
      el.removeAttribute('data-cw-hide-perfbar');
      el.removeAttribute('data-cw-hide-numbers');
      el.removeAttribute('data-cw-hide-physics');
      el.removeAttribute('data-cw-hide-badges');
      el.removeAttribute('data-cw-hide-wings');
      el.removeAttribute('data-cw-hide-boxbtn');
      el.removeAttribute('data-cw-hide-compounds');
      el.removeAttribute('data-cw-max-rows');
    }
    this._appliedCustomExistingEls.clear();
    this._customTimingMaxRows = null;
  }

  _getEffectiveCameraForHud() {
    return this._hudEditorActive && this._hudEditorCameraOverride
      ? this._hudEditorCameraOverride
      : this._cameraModeId;
  }

  applyCustomHudLayoutNow(snapshot = null) {
    if (typeof document === 'undefined' || !this._customHudProfile) return;
    const isCustomOrEdit = this._hudLayoutId === 'custom' || this._hudEditorActive;
    if (!isCustomOrEdit) {
      this._customHudWidgets?.setVisible(false);
      return;
    }

    const camId = this._getEffectiveCameraForHud();
    const configuredExistingTypes = new Map();
    for (const w of this._customHudProfile.widgets || []) {
      const def = WIDGET_CATALOG[w.type];
      if (def?.category === 'existing') {
        configuredExistingTypes.set(w.type, w);
      }
    }

    for (const [type, def] of Object.entries(WIDGET_CATALOG)) {
      if (def.category !== 'existing' || !def.domId) continue;
      const el = document.getElementById(def.domId);
      if (!el) continue;
      this._appliedCustomExistingEls.add(el);

      const wCfg = configuredExistingTypes.get(type);
      if (!wCfg || !wCfg.enabled) {
        el.style.display = 'none';
        el.classList.add('is-custom-hud-hidden');
        el.classList.remove('is-editor-cam-hidden');
        continue;
      }

      const opts = wCfg.options || {};
      const camMatch = getEffectiveWidgetVisibility(wCfg, camId);
      const isContextualPitHidden =
        type === 'pit_map' && opts.contextualOnly !== false && !this._hudEditorActive && el.getAttribute('aria-hidden') === 'true';
      const isTimingCardsHidden =
        type === 'timing_cards' && !opts.alwaysShow && !this._hudEditorActive && el.dataset.sessionShow === '0';

      el.classList.remove('is-custom-hud-hidden');
      if (!this._hudEditorActive && (!camMatch || isContextualPitHidden || isTimingCardsHidden)) {
        el.style.display = 'none';
        el.classList.remove('is-editor-cam-hidden');
        continue;
      }

      const flexTypes = new Set([
        'timing_tower', 'minimal_pill', 'tyre_perf', 'input_trace', 'bottom_bar', 'timing_cards', 'pit_strategy',
      ]);
      el.style.display = flexTypes.has(type) ? 'flex' : 'block';
      applyWidgetPlacementToElement(el, wCfg);
      el.classList.toggle('is-editor-cam-hidden', this._hudEditorActive && !camMatch);

      // Sub-toggle interni puliti via attributi data-cw-*
      const toggleAttr = (attr, hide) => {
        if (hide) el.setAttribute(attr, '1');
        else el.removeAttribute(attr);
      };
      if (type === 'timing_tower') {
        toggleAttr('data-cw-hide-header', opts.showHeader === false);
        toggleAttr('data-cw-hide-laptimes', opts.showLapTimes === false);
        toggleAttr('data-cw-hide-sectors', opts.showSectors === false);
        toggleAttr('data-cw-hide-tower', opts.showTower === false);
        toggleAttr('data-cw-hide-compound', opts.showCompound === false);
        toggleAttr('data-cw-hide-logos', opts.showLogos === false);
        const maxRows = Math.max(1, Math.min(22, Number(opts.maxRows) || 22));
        this._customTimingMaxRows = maxRows;
        el.setAttribute('data-cw-max-rows', String(maxRows));
      } else if (type === 'minimal_pill') {
        toggleAttr('data-cw-hide-pos', opts.showPosition === false);
        toggleAttr('data-cw-hide-lap', opts.showLap === false);
        toggleAttr('data-cw-hide-delta', opts.showDelta === false);
      } else if (type === 'track_map') {
        toggleAttr('data-cw-hide-header', opts.showHeader === false);
        toggleAttr('data-cw-hide-windbtn', opts.showWindButton === false);
      } else if (type === 'tyre_perf') {
        toggleAttr('data-cw-hide-compound', opts.showCompound === false);
        toggleAttr('data-cw-hide-perfbar', opts.showPerfBar === false);
      } else if (type === 'input_trace') {
        toggleAttr('data-cw-hide-numbers', opts.showNumbers === false);
      } else if (type === 'bottom_bar') {
        toggleAttr('data-cw-hide-sectors', opts.showSectors === false);
        toggleAttr('data-cw-hide-physics', opts.showPhysicsStatus === false);
        toggleAttr('data-cw-hide-badges', opts.showBadges === false);
      } else if (type === 'halo_hud') {
        toggleAttr('data-cw-hide-wings', opts.showSideWings === false);
      } else if (type === 'pit_strategy') {
        toggleAttr('data-cw-hide-boxbtn', opts.showBoxButton === false);
        toggleAttr('data-cw-hide-compounds', opts.showCompounds === false);
      }
    }

    this._customHudWidgets?.setVisible(true);
    const snapToUse =
      snapshot ||
      (this._hudEditorActive ? buildMockHudSnapshot((typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000) : null);
    this._customHudWidgets?.syncAndUpdate(this._customHudProfile, snapToUse, {
      cameraModeId: camId,
      editorMode: this._hudEditorActive,
    });
  }

  getExistingWidgetElement(type) {
    const def = WIDGET_CATALOG[type];
    if (!def || def.category !== 'existing' || !def.domId) return null;
    return typeof document !== 'undefined' ? document.getElementById(def.domId) : null;
  }

  isCustomWidgetEnabled(type) {
    if (this._hudLayoutId !== 'custom' && !this._hudEditorActive) return false;
    const w = this._customHudProfile?.widgets?.find((x) => x.type === type);
    return Boolean(w && getEffectiveWidgetVisibility(w, this._getEffectiveCameraForHud()));
  }

  cycleHudLayout() {
    const nextId = cycleHudLayoutId(this._hudLayoutId);
    return this.setHudLayout(nextId, { persist: true, silent: false });
  }

  togglePhysicsDebugPanel(forceState = null) {
    this._physicsDebugVisible =
      typeof forceState === 'boolean' ? forceState : !this._physicsDebugVisible;
    if (this.pdiagPanelEl) {
      this._setClass(
        this.pdiagPanelEl,
        this._physicsDebugVisible ? 'is-visible' : ''
      );
      this._setAttr(
        this.pdiagPanelEl,
        'aria-hidden',
        this._physicsDebugVisible ? 'false' : 'true'
      );
    }
    return this._physicsDebugVisible;
  }

  setRoomInfo(roomCode = '', role = 'offline') {
    const prevCode = this._roomCode;
    const prevRole = this._roomRole;
    this._roomCode = roomCode || '';
    this._roomRole = role || 'offline';
    this._lastQualiModalKey = '';
    if (prevCode !== this._roomCode || prevRole !== this._roomRole) {
      this._mpSelectedTimingIds = [];
      this._mpHasManualSelection = false;
      this._mpPickerCollapsed = false;
      this._mpPickerKey = '';
    }
  }

  _collectTimingCardSlots() {
    if (!this.timingCardsRowEl || typeof this.timingCardsRowEl.querySelectorAll !== 'function') {
      return [];
    }
    const cardEls = Array.from(this.timingCardsRowEl.querySelectorAll('[data-timing-slot]'));
    return cardEls.map((cardEl) => ({
      cardEl,
      posEl: cardEl.querySelector('[data-role="pos"]'),
      logoEl: cardEl.querySelector('[data-role="logo"]'),
      nameEl: cardEl.querySelector('[data-role="name"]'),
      compoundEl: cardEl.querySelector('[data-role="compound"]'),
      accentEl: cardEl.querySelector('[data-role="accent"]'),
      lapEl: cardEl.querySelector('[data-role="lap"]'),
      refTimeEl: cardEl.querySelector('[data-role="ref-time"]'),
      refLabelEl: cardEl.querySelector('[data-role="ref-label"]'),
      sectorEls: [
        cardEl.querySelector('[data-role="s1"]'),
        cardEl.querySelector('[data-role="s2"]'),
        cardEl.querySelector('[data-role="s3"]'),
      ],
    }));
  }

  _bindMultiplayerTimingPicker() {
    if (this.mpTimingToggleBtnEl) {
      this.mpTimingToggleBtnEl.addEventListener('click', () => {
        this._mpPickerCollapsed = !this._mpPickerCollapsed;
        this._mpPickerKey = '';
        if (typeof this.mpTimingToggleBtnEl.blur === 'function') {
          this.mpTimingToggleBtnEl.blur();
        }
        if (this._lastTimingDockContext) {
          const { worldState, localPlayerId, sessionMode } = this._lastTimingDockContext;
          this._updateTimingCardsDock(worldState, localPlayerId, sessionMode);
        }
      });
    }

    if (this.mpTimingChipsEl) {
      this.mpTimingChipsEl.addEventListener('click', (event) => {
        const target = event?.target;
        const btn =
          target && typeof target.closest === 'function'
            ? target.closest('[data-mp-timing-car-id]')
            : target?.dataset?.mpTimingCarId
              ? target
              : null;
        if (!btn) return;
        const carId = btn.dataset?.mpTimingCarId;
        if (!carId) return;
        const localPlayerId = this._lastTimingDockContext?.localPlayerId || null;
        this.toggleMultiplayerTimingPlayer(carId, localPlayerId);
        if (typeof btn.blur === 'function') {
          btn.blur();
        }
      });
    }
  }

  getSelectedMultiplayerTimingIds() {
    return [...this._mpSelectedTimingIds];
  }

  setSelectedMultiplayerTimingIds(carIds = []) {
    const unique = [];
    for (const id of Array.isArray(carIds) ? carIds : []) {
      if (id && !unique.includes(id)) {
        unique.push(id);
        if (unique.length >= MAX_MULTIPLAYER_TIMING_CARDS) break;
      }
    }
    this._mpSelectedTimingIds = unique;
    this._mpHasManualSelection = true;
    this._mpPickerKey = '';
    if (this._lastTimingDockContext) {
      const { worldState, localPlayerId, sessionMode } = this._lastTimingDockContext;
      this._updateTimingCardsDock(worldState, localPlayerId, sessionMode);
    }
    return [...this._mpSelectedTimingIds];
  }

  toggleMultiplayerTimingPlayer(carId, localPlayerId = null) {
    if (!carId) return [...this._mpSelectedTimingIds];
    this._mpHasManualSelection = true;
    const idx = this._mpSelectedTimingIds.indexOf(carId);
    if (idx >= 0) {
      this._mpSelectedTimingIds.splice(idx, 1);
    } else {
      if (this._mpSelectedTimingIds.length >= MAX_MULTIPLAYER_TIMING_CARDS) {
        const replaceIdx = this._mpSelectedTimingIds.findIndex((id) => id !== localPlayerId);
        if (replaceIdx >= 0) {
          this._mpSelectedTimingIds.splice(replaceIdx, 1);
        } else {
          this._mpSelectedTimingIds.shift();
        }
      }
      this._mpSelectedTimingIds.push(carId);
    }
    this._mpPickerKey = '';
    if (this._lastTimingDockContext) {
      const { worldState, localPlayerId: lastLocalId, sessionMode } = this._lastTimingDockContext;
      this._updateTimingCardsDock(worldState, localPlayerId || lastLocalId, sessionMode);
    }
    return [...this._mpSelectedTimingIds];
  }

  _buildSectorCards() {
    if (!this.sectorsContainerEl) return;
    this.sectorsContainerEl.innerHTML = '';
    this._sectorCards = [];

    const count = TIMING_CONFIG.sectorCount;
    for (let i = 0; i < count; i++) {
      const card = document.createElement('div');
      card.className = 'sector-card status-pending';

      const headerRow = document.createElement('div');
      headerRow.className = 'sector-card-header';

      const labelEl = document.createElement('span');
      labelEl.className = 'sector-card-label';
      labelEl.textContent = `SETTORE ${i + 1}`;

      const timeEl = document.createElement('span');
      timeEl.className = 'sector-card-time';
      timeEl.textContent = '--.---';

      headerRow.append(labelEl, timeEl);

      const barEl = document.createElement('div');
      barEl.className = 'sector-card-bar';

      card.append(headerRow, barEl);
      this.sectorsContainerEl.appendChild(card);
      this._sectorCards.push({ card, timeEl });
    }
  }

  _updateSurfaceBadge(carState) {
    if (!this.surfaceBadgeEl) return;

    if (carState.collidingWithBarrier) {
      this._setText(this.surfaceBadgeEl, 'Urto Barriera!');
      this._setClass(this.surfaceBadgeEl, 'surface-badge surface-barrier');
      return;
    }

    if (carState.pitState === 'IN_GARAGE') {
      this._setText(this.surfaceBadgeEl, 'Nel Box');
      this._setClass(this.surfaceBadgeEl, 'surface-badge surface-pitlane');
      return;
    }
    if (carState.pitState === 'EXITING_GARAGE') {
      this._setText(this.surfaceBadgeEl, 'Uscita Box');
      this._setClass(this.surfaceBadgeEl, 'surface-badge surface-pitlane');
      return;
    }
    if (carState.pitState === 'AUTO_PARKING') {
      this._setText(this.surfaceBadgeEl, 'Parcheggio Box');
      this._setClass(this.surfaceBadgeEl, 'surface-badge surface-pitlane');
      return;
    }
    if (carState.pitState === 'PARKED_STAGE_END') {
      this._setText(this.surfaceBadgeEl, 'Ai Box');
      this._setClass(this.surfaceBadgeEl, 'surface-badge surface-pitlane');
      return;
    }
    if (carState.pitState === 'AUTO_BOX_STOP') {
      this._setText(this.surfaceBadgeEl, 'Ingresso Box (Auto)');
      this._setClass(this.surfaceBadgeEl, 'surface-badge surface-pitlane');
      return;
    }
    if (carState.pitState === 'PIT_STOPPING') {
      this._setText(this.surfaceBadgeEl, 'Pit Stop');
      this._setClass(this.surfaceBadgeEl, 'surface-badge surface-pitlane');
      return;
    }
    if (carState.pitState === 'IN_PIT_BOX') {
      this._setText(this.surfaceBadgeEl, 'Fermo al Box');
      this._setClass(this.surfaceBadgeEl, 'surface-badge surface-pitlane');
      return;
    }
    if (carState.pitQueueAutoActive) {
      this._setText(this.surfaceBadgeEl, 'Coda Auto (2m)');
      this._setClass(this.surfaceBadgeEl, 'surface-badge surface-pitlane');
      return;
    }
    if (carState.pitLimiterActive) {
      this._setText(this.surfaceBadgeEl, `Pit Limit ${carState.pitLimitKmh || 80}`);
      this._setClass(this.surfaceBadgeEl, 'surface-badge surface-pitlane');
      return;
    }

    const surfaceKey = carState.surface || 'asphalt';
    const props = SURFACE_PHYSICS[surfaceKey] || SURFACE_PHYSICS.asphalt;
    this._setText(this.surfaceBadgeEl, props.label);
    this._setClass(this.surfaceBadgeEl, `surface-badge surface-${surfaceKey}`);
  }

  _updateSectors(timing) {
    if (!timing) return;

    const showLastLapTail =
      timing.currentLapTime < 3.5 &&
      Array.isArray(timing.lastLapSectorStatuses) &&
      Array.isArray(timing.lastLapSectorTimes);

    const sectorCount = Math.max(this._sectorCards.length, this.leftSectorItems.length);
    for (let i = 0; i < sectorCount; i++) {
      let status = timing.currentSectorStatuses[i] || 'pending';
      let secTime = timing.currentSectorTimes[i];

      if (status === 'pending' && showLastLapTail) {
        status = timing.lastLapSectorStatuses[i] || 'pending';
        secTime = timing.lastLapSectorTimes[i];
      } else if (timing.lapStarted && i === timing.currentSectorIndex && secTime === null) {
        secTime = Math.max(0, timing.currentLapTime - timing.sectorStartTime);
      }

      const isActive = timing.lapStarted && i === timing.currentSectorIndex;
      const formattedTime = formatSectorTime(secTime);

      const bottomItem = this._sectorCards[i];
      if (bottomItem) {
        this._setClass(bottomItem.card, `sector-card status-${status}${isActive ? ' is-active' : ''}`);
        this._setText(bottomItem.timeEl, formattedTime);
      }

      const leftItem = this.leftSectorItems[i];
      if (leftItem?.box) {
        this._setClass(leftItem.box, `left-sector-box status-${status}${isActive ? ' is-active' : ''}`);
        this._setText(leftItem.timeEl, formattedTime);
      }
    }
  }

  _updateLeftDeltaPanel(worldState, localPlayerId) {
    const playerCar = worldState.getCar(localPlayerId);
    const sessionTiming = worldState.sessionTiming;
    const race = worldState.raceState;
    const t = playerCar?.timing || null;

    const q = worldState.qualifyingState;
    const isQuali = Boolean(q && race?.mode === 'qualifying');
    const sessionMode = worldState.sessionConfig?.mode || race?.mode || 'practice';

    if (this.lapNumberEl) {
      let stageTag = 'GIRO';
      let heroVal;
      let heroCls = 'hud-hero-session is-race';

      if (isQuali) {
        stageTag = q.stageId || 'Q1';
        const rem = Math.max(0, q.timeRemaining ?? 0);
        const isFlagged = q.status === 'chequered_flag' || q.status === 'in_lap' || rem <= 0;
        heroVal = isFlagged ? '00:00' : formatTimerMMSS(rem);
        heroCls = `hud-hero-session is-quali${
          isFlagged ? ' is-flag' : rem <= 15 ? ' is-urgent' : rem <= 45 ? ' is-warn' : ''
        }`;
      } else if (race && race.totalLaps !== null && t) {
        stageTag = playerCar?.raceFinished ? 'FINE' : 'GIRO';
        const displayLap = Math.min(t.currentLap, race.totalLaps);
        heroVal = `${displayLap} / ${race.totalLaps}`;
        heroCls = 'hud-hero-session is-race';
      } else if (t) {
        stageTag = 'GIRO';
        heroVal = `${t.currentLap} / ∞`;
        heroCls = 'hud-hero-session is-practice';
      } else {
        stageTag = 'LIVE';
        heroVal = '--';
        heroCls = 'hud-hero-session is-practice';
      }

      this._setText(this.heroStageEl, stageTag);
      this._setText(this.lapNumberEl, heroVal);
      this._setClass(this.heroSessionBoxEl, heroCls);
    }

    if (this.posBadgeEl) {
      if (isQuali && playerCar) {
        this._setDisplay(this.posBadgeEl, 'inline-block');
        this._setText(this.posBadgeEl, `P${playerCar.racePosition} / ${q.activeDriverIds.length}`);
      } else if (race && race.standings.length > 1 && playerCar) {
        this._setDisplay(this.posBadgeEl, 'inline-block');
        this._setText(this.posBadgeEl, `P${playerCar.racePosition} / ${race.standings.length}`);
      } else if (isQuali && !playerCar) {
        this._setDisplay(this.posBadgeEl, 'inline-block');
        this._setText(this.posBadgeEl, 'ELIM');
      } else {
        this._setDisplay(this.posBadgeEl, 'none');
      }
    }

    const isOutLap = Boolean(t && sessionMode === 'qualifying' && t.isOutLap);
    const lapInvalid =
      Boolean(t?.currentLapInvalidated) &&
      (sessionMode === 'qualifying' || sessionMode === 'practice');

    const deltaFormatted = !t
      ? 'ELIM'
      : isOutLap
        ? 'OUT LAP'
        : lapInvalid
          ? 'ANNULLATO'
          : formatDeltaTime(t.liveDelta);
    const deltaClass = !t || isOutLap
      ? 'delta-neutral'
      : lapInvalid
        ? 'delta-invalid'
        : getDeltaColorClass(t.liveDelta, false);

    if (this.leftDeltaBadgeEl) {
      this._setText(this.leftDeltaBadgeEl, deltaFormatted);
      this._setClass(this.leftDeltaBadgeEl, `delta-pill ${deltaClass}`);
    }
    if (this.leftCurrentLapEl) {
      this._setText(this.leftCurrentLapEl, formatLapTime(t?.currentLapTime));
      this._setClass(this.leftCurrentLapEl, `lap-time-val${lapInvalid ? ' is-invalidated' : ''}`);
    }
    if (this.minimalPillEl) {
      const minLapStr = isQuali
        ? `${q.stageId || 'Q1'} ${formatTimerMMSS(Math.max(0, q.timeRemaining ?? 0))}`
        : race && race.totalLaps !== null && t
          ? `G${Math.min(t.currentLap, race.totalLaps)}/${race.totalLaps}`
          : t
            ? `G${t.currentLap}`
            : '--';
      this._setText(this.minLapEl, minLapStr);
      this._setText(this.minPosEl, playerCar ? `P${playerCar.racePosition}` : 'ELIM');
      this._setText(this.minTimeEl, formatLapTime(t?.currentLapTime));
      this._setText(this.minDeltaEl, deltaFormatted);
      this._setClass(this.minDeltaEl, `delta-pill ${deltaClass}`);
    }
    if (this.leftLastLapEl) {
      this._setText(this.leftLastLapEl, formatLapTime(t?.lastLapTime));
    }
    if (this.leftBestLapEl) {
      this._setText(this.leftBestLapEl, formatLapTime(t?.bestLapTime));
    }
    if (this.bestLapCardEl) {
      const holdsOverallBest =
        Boolean(t) &&
        t.bestLapTime !== null &&
        sessionTiming?.overallBestLapTime !== null &&
        Math.abs(t.bestLapTime - sessionTiming.overallBestLapTime) < 0.0005;
      this._setClass(
        this.bestLapCardEl,
        `lap-highlight-card is-personal${holdsOverallBest ? ' is-overall-holder' : ''}`
      );
    }
    if (this.leftOverallBestEl && sessionTiming) {
      this._setText(this.leftOverallBestEl, formatLapTime(sessionTiming.overallBestLapTime));
    }

    if (this.leftDriverRowsEl) {
      const standings = race?.standings?.length
        ? race.standings
        : Object.values(worldState.cars).map((car, idx) => ({
            id: car.id,
            position: idx + 1,
            code: car.code || (car.id === localPlayerId ? 'TU' : car.id.slice(0, 3).toUpperCase()),
            driverNumber: car.driverNumber ?? 1,
            teamId: car.teamId || 'ferrari',
            color: car.color || '#38bdf8',
            bestLapTime: car.timing?.bestLapTime ?? null,
            gapToLeader: car.timing ? formatDeltaTime(car.timing.liveDelta) : '±0.000',
            raceFinished: car.raceFinished,
          }));

      const maxCustomRows =
        this._hudLayoutId === 'custom' && this._customTimingMaxRows
          ? this._customTimingMaxRows
          : standings.length;
      const effectiveRowsCount = Math.max(1, Math.min(standings.length, maxCustomRows));
      this._setCssVar(
        this.leftDriverRowsEl,
        '--tower-count',
        String(effectiveRowsCount)
      );

      const weather = worldState.weather || 'dry';
      this._activeDriverIds.clear();
      for (let i = 0; i < effectiveRowsCount; i++) {
        const rowData = standings[i];
        const carId = String(rowData.id ?? `slot-${i}`);
        this._activeDriverIds.add(carId);

        let item = this._driverRowById.get(carId);
        if (!item) {
          const row = document.createElement('div');
          row.className = 'driver-delta-row';

          const posEl = document.createElement('span');
          posEl.className = 'driver-pos';
          const colorEl = document.createElement('span');
          colorEl.className = 'driver-color-bar';
          const logoWrapEl = document.createElement('span');
          logoWrapEl.className = 'driver-team-logo-wrap';
          const logoEl = document.createElement('img');
          logoEl.className = 'driver-team-logo';
          logoEl.alt = '';
          logoEl.draggable = false;
          logoWrapEl.appendChild(logoEl);
          const codeEl = document.createElement('span');
          codeEl.className = 'driver-code';
          const deltaEl = document.createElement('span');
          deltaEl.className = 'driver-delta';
          const compoundEl = document.createElement('span');
          compoundEl.className = 'driver-compound compound-s';

          row.append(posEl, colorEl, logoWrapEl, codeEl, deltaEl, compoundEl);
          this._setCssVar(row, '--slot', String(i));
          this._setDisplay(row, 'flex');
          this.leftDriverRowsEl.appendChild(row);

          item = {
            row,
            posEl,
            colorEl,
            logoEl,
            codeEl,
            deltaEl,
            compoundEl,
            lastSlot: i,
            lastVisible: true,
          };
          this._driverRowById.set(carId, item);
        } else if (!item.lastVisible) {
          // Posiziona sullo slot prima di mostrare la riga per evitare animazioni residue dalla sessione precedente
          this._setCssVar(item.row, '--slot', String(i));
          this._setDisplay(item.row, 'flex');
          item.lastVisible = true;
          item.lastSlot = i;
        } else if (item.lastSlot !== i) {
          this._setCssVar(item.row, '--slot', String(i));
          item.lastSlot = i;
        }

        const isLocal = rowData.id === localPlayerId;
        const isLeader = rowData.position === 1;
        const isCutoffFirst =
          Boolean(rowData.inEliminationZone) &&
          (i === 0 || !standings[i - 1]?.inEliminationZone);
        const cleanCode = String(rowData.code || 'PIL').replace(/\*$/, '').toUpperCase();
        const carRef = worldState.cars?.[rowData.id];
        const teamId = rowData.teamId || carRef?.teamId || 'ferrari';
        const logoUrl = getTeamLogoUrl(teamId);
        const compound = resolveDriverCompound(rowData, sessionMode, weather, carRef);

        let gapDisplay = rowData.gapToLeader;
        if (
          isLeader &&
          sessionMode === 'practice' &&
          rowData.bestLapTime !== null &&
          rowData.bestLapTime !== undefined
        ) {
          gapDisplay = formatLapTime(rowData.bestLapTime);
        }

        this._setClass(
          item.row,
          `driver-delta-row${isLeader ? ' is-leader' : ''}${isLocal ? ' is-local' : ''}${
            rowData.inEliminationZone ? ' is-elim-zone' : ''
          }${isCutoffFirst ? ' is-elim-cutoff' : ''}`
        );
        this._setText(item.posEl, String(rowData.position));
        this._setStyle(item.colorEl, 'backgroundColor', rowData.color || '#38bdf8');
        if (logoUrl) {
          this._setAttr(item.logoEl, 'src', logoUrl);
          this._setClass(item.logoEl, getLogoClassName(teamId, 'driver-team-logo'));
          this._setDisplay(item.logoEl, 'block');
        } else {
          this._setDisplay(item.logoEl, 'none');
        }
        this._setText(item.codeEl, cleanCode);
        this._setText(item.deltaEl, gapDisplay);
        this._setClass(
          item.deltaEl,
          `driver-delta ${
            isLeader
              ? 'delta-purple'
              : rowData.penaltySeconds > 0
                ? 'delta-invalid'
                : 'delta-neutral'
          }`
        );
        this._setText(item.compoundEl, compound);
        this._setClass(item.compoundEl, `driver-compound compound-${compound.toLowerCase()}`);
      }

      for (const [carId, item] of this._driverRowById.entries()) {
        if (!this._activeDriverIds.has(carId) && item.lastVisible) {
          this._setDisplay(item.row, 'none');
          item.lastVisible = false;
          item.lastSlot = -1;
        }
      }
    }
  }

  hideRaceFinish(keepDismissed = false) {
    this._finishShown = false;
    if (!keepDismissed) {
      this._finishDismissed = false;
    }
    this.modalManager.syncVisibility('race-finish-modal', false);
    if (this.careerRewardBoxEl) {
      this.careerRewardBoxEl.style.display = 'none';
    }
  }

  hideQualifyingModal() {
    this._lastQualiModalKey = '';
    this.modalManager.syncVisibility('qualifying-modal', false);
  }

  _updateRaceOverlays(worldState, localPlayerId) {
    const race = worldState.raceState;
    if (!race) return;

    if (this.startGantryEl) {
      const showGantry =
        race.status === 'grid_wait' ||
        race.status === 'countdown' ||
        race.lightsOutFlashTimer > 0;
      this._setDisplay(this.startGantryEl, showGantry ? 'flex' : 'none');

      if (showGantry) {
        for (let i = 0; i < this.startLightEls.length; i++) {
          const el = this.startLightEls[i];
          if (!el) continue;
          const isLit = race.status === 'countdown' && i < race.lightsOn;
          this._setClass(el, isLit ? 'start-light is-on' : 'start-light');
        }
        if (this.startLightsStatusEl) {
          if (race.status === 'grid_wait') {
            const waitSec = Math.max(1, Math.ceil(race.gridWaitTimer ?? 0));
            this._setText(
              this.startLightsStatusEl,
              `GRIGLIA DI PARTENZA — SEMAFORI TRA ${waitSec}s`
            );
            this._setClass(this.startLightsStatusEl, 'start-status waiting');
          } else if (race.status === 'countdown') {
            this._setText(this.startLightsStatusEl, 'ATTENDI IL VIA...');
            this._setClass(this.startLightsStatusEl, 'start-status waiting');
          } else {
            this._setText(this.startLightsStatusEl, 'VIA! PARTENZA!');
            this._setClass(this.startLightsStatusEl, 'start-status go');
          }
        }
      }
    }

    if (race.status !== 'finished') {
      this._finishDismissed = false;
      this._sessionStatGrantedKey = '';
      if (this._finishShown) {
        this.hideRaceFinish();
      }
    }

    // Salva il risultato Carriera o Statistiche Sessione Personale (1 volta per sessione finita)
    if (race.status === 'finished') {
      const finishPlayerCar = worldState.getCar(localPlayerId);
      if (
        Boolean(worldState.sessionConfig?.isCareer && race.mode === 'race') &&
        !worldState.careerRewardGranted &&
        this.onCareerRaceFinished &&
        finishPlayerCar
      ) {
        const res = this.onCareerRaceFinished(worldState, finishPlayerCar);
        if (res?.reward) {
          worldState.careerRewardGranted = true;
          worldState.lastCareerReward = res.reward;
        }
        worldState._lastCareerFinishMeta = res || null;
      } else if (
        !worldState.sessionConfig?.isCareer &&
        finishPlayerCar &&
        this.onSessionRaceFinished
      ) {
        const finishKey = `${worldState.sessionConfig?.trackId || ''}:${race.mode}:${race.totalLaps ?? 0}:${this._roomCode}`;
        if (this._sessionStatGrantedKey !== finishKey) {
          this._sessionStatGrantedKey = finishKey;
          this.onSessionRaceFinished(worldState, finishPlayerCar);
        }
      }
    }

    if (
      race.status === 'finished' &&
      !this._finishShown &&
      !this._finishDismissed &&
      this.raceFinishModalEl
    ) {
      this._finishShown = true;
      this.modalManager.syncVisibility('race-finish-modal', true);

      const playerCar = worldState.getCar(localPlayerId);
      const winner = race.standings[0];
      if (this.finishTitleEl) {
        const lapsText = race.totalLaps !== null ? `${race.totalLaps} Giri` : 'Sessione';
        const modeTitle = race.mode === 'practice' ? 'Fine Prove Libere' : 'Fine Gara';
        this.finishTitleEl.textContent = `Bandiera a Scacchi — ${modeTitle} (${lapsText})`;
      }
      if (this.finishSummaryEl && playerCar) {
        if (race.standings.length === 1) {
          this.finishSummaryEl.textContent = `Sessione completata — Miglior giro: ${formatLapTime(playerCar.timing?.bestLapTime)}`;
        } else {
          this.finishSummaryEl.textContent = `Hai concluso ${playerCar.racePosition}° su ${race.standings.length} — Vincitore: ${winner?.driverName ?? ''} (${winner?.teamName ?? ''})`;
        }
      }

      if (this.careerRewardBoxEl) {
        const isCareer = Boolean(worldState.sessionConfig?.isCareer && race.mode === 'race');
        if (isCareer && playerCar) {
          const reward = worldState.lastCareerReward;
          const careerMetaRes = worldState._lastCareerFinishMeta || null;
          if (reward) {
            const gridPos = reward.gridPosition ?? playerCar.gridPosition ?? reward.position;
            const finishPos = reward.finishPosition ?? reward.position;
            const awardsSummary = formatAwardsSummary(reward.awards);
            const awardsStr = awardsSummary ? ` • Premi F1: ${awardsSummary}` : '';
            let seasonProgressStr = '';
            if (careerMetaRes?.seasonCompleted && careerMetaRes?.seasonSummary) {
              const ss = careerMetaRes.seasonSummary;
              const fiaSummary = formatAwardsSummary(ss.seasonAwards);
              const fiaStr = fiaSummary ? ` • Titoli FIA: ${fiaSummary}` : '';
              seasonProgressStr = ` • CARRIERA COMPLETATA! Campione Piloti: ${ss.championDriverName} (${ss.championDriverPoints} pt) • Campione Costruttori: ${ss.championTeamName} • Tu: P${ss.playerPosition} (${ss.playerPoints} pt)${fiaStr} — Carriera archiviata nello Storico!`;
            } else if (careerMetaRes?.nextTrack && careerMetaRes?.careerState) {
              const nextR = (careerMetaRes.careerState.currentRoundIndex ?? 0) + 1;
              seasonProgressStr = ` • Prossimo GP: R${String(nextR).padStart(2, '0')}/24 ${careerMetaRes.nextTrack.gpName}`;
            }
            this.careerRewardBoxEl.style.display = 'block';
            this.careerRewardBoxEl.textContent =
              `Risultato Carriera: Griglia P${gridPos} → Arrivo P${finishPos} (+${reward.points} pt)${awardsStr}${seasonProgressStr}`;
          }
          if (this.finishOpenMenuBtnEl) {
            this.finishOpenMenuBtnEl.textContent = 'Menu Carriera';
          }
        } else {
          this.careerRewardBoxEl.style.display = 'none';
          if (this.finishOpenMenuBtnEl) {
            this.finishOpenMenuBtnEl.textContent = 'Menu Sessione';
          }
        }
      }

      if (this.finishTableBodyEl) {
        this.finishTableBodyEl.innerHTML = race.standings
          .map((row) => {
            const isLocal = row.id === localPlayerId;
            const penTag =
              row.penaltySeconds > 0
                ? ` <span class="pen-inline-badge">+${escapeHtml(row.penaltySeconds)}s TL (${escapeHtml(row.trackLimitsCount)})</span>`
                : '';
            const timeOrGap =
              row.position === 1
                ? `${escapeHtml(formatLapTime(row.finishTime))}${penTag}`
                : escapeHtml(row.gapToLeader);
            return `
              <tr class="${isLocal ? 'finish-row-local' : ''}">
                <td>${escapeHtml(row.position)}°</td>
                <td><span class="finish-team-dot" style="background:${escapeHtml(row.color)}"></span>#${escapeHtml(row.driverNumber)} ${escapeHtml(row.driverName)}</td>
                <td>${escapeHtml(row.teamName)}</td>
                <td>${escapeHtml(formatLapTime(row.bestLapTime))}</td>
                <td>${timeOrGap}</td>
              </tr>
            `;
          })
          .join('');
      }
    }
  }

  /**
   * Aggiorna tutti gli elementi HUD a partire dallo stato corrente di WorldState.
   * @param {import('../core/WorldState.js').WorldState} worldState
   * @param {string} localPlayerId
   */
  render(worldState, localPlayerId) {
    const playerCar = worldState.getCar(localPlayerId);
    const sessionMode = worldState.sessionConfig?.mode || worldState.raceState?.mode || 'practice';

    this._updateSessionBadges(worldState, playerCar);
    this._updateQualifyingOverlays(worldState, localPlayerId);
    this._updateLeftDeltaPanel(worldState, localPlayerId);

    if (!playerCar) {
      this._setDisplay(this.trackLimitsBannerEl, 'none');
      this._setDisplay(this.trackRecordBannerEl, 'none');
      this._setDisplay(this.pitActionBarEl, 'none');
      this._setDisplay(this.tyreCardEl, 'none');
      this._setDisplay(this.racePitWidgetEl, 'none');
      this._setDisplay(this.pitStopTimerEl, 'none');
      this._setDisplay(this.recoveryProgressEl, 'none');
      this._setDisplay(this.timingCardsDockEl, 'none');
      if (this.recoveryVignetteEl) {
        this._setStyle(this.recoveryVignetteEl, 'opacity', '0');
      }
      if (this.pitReleaseIndicatorEl) {
        this._setClass(this.pitReleaseIndicatorEl, 'is-green');
      }
      return;
    }

    this._checkAndUpdateTrackRecordBanner(worldState, playerCar, sessionMode);

    if (playerCar.timing) {
      const isOutLap = Boolean(sessionMode === 'qualifying' && playerCar.timing.isOutLap);
      const lapInvalid =
        Boolean(playerCar.timing.currentLapInvalidated) &&
        (sessionMode === 'qualifying' || sessionMode === 'practice');

      this._updateSectors(playerCar.timing);
      if (this.centerLapTimeEl) {
        this._setText(this.centerLapTimeEl, formatLapTime(playerCar.timing.currentLapTime));
        this._setClass(this.centerLapTimeEl, `center-lap-time${lapInvalid ? ' is-invalidated' : ''}`);
      }
      if (this.centerDeltaEl) {
        this._setText(
          this.centerDeltaEl,
          isOutLap
            ? 'OUT LAP'
            : lapInvalid
              ? 'GIRO ANNULLATO'
              : formatDeltaTime(playerCar.timing.liveDelta)
        );
        this._setClass(
          this.centerDeltaEl,
          `center-delta ${
            isOutLap
              ? 'delta-neutral'
              : lapInvalid
                ? 'delta-invalid'
                : getDeltaColorClass(playerCar.timing.liveDelta)
          }`
        );
      }
    }

    if (this.speedValueEl) {
      const totalSpeedMs = Math.hypot(playerCar.vx, playerCar.vz);
      this._setText(this.speedValueEl, String(Math.round(totalSpeedMs * 3.6)));
    }
    if (this.gearValueEl) {
      this._setText(this.gearValueEl, playerCar.gearLabel);
    }
    if (this.rpmValueEl && this.rpmBarFillEl) {
      const roundedRpm = Math.round(playerCar.rpm);
      this._setText(this.rpmValueEl, `${roundedRpm} RPM`);
      const rpmRatio = Math.max(
        0,
        Math.min(1, roundedRpm / CAR_PHYSICS_CONFIG.maxRpm)
      );
      const scaleX = (Math.round(rpmRatio * 1000) / 1000).toFixed(3);
      this._setStyle(this.rpmBarFillEl, 'transform', `scaleX(${scaleX})`);
      this._setStyle(this.rpmBarFillEl, 'backgroundColor', getRpmBarColor(rpmRatio));
    }

    this._updateSurfaceBadge(playerCar);
    this._updateAdvancedPhysics(
      playerCar,
      worldState.weather || 'dry',
      worldState.skyPresetId || null
    );
    this._updateTrackLimitsHud(playerCar, sessionMode);
    this._updatePitReleaseIndicator(worldState, playerCar);
    this._updateTyrePerformanceCard(worldState, playerCar);
    this._updateRacePitHud(worldState, playerCar, sessionMode);
    this._updateRaceOverlays(worldState, localPlayerId);
    this._updateTimingCardsDock(worldState, localPlayerId, sessionMode);
    const haloEnabledForCustom =
      this._hudLayoutId === 'custom' && this.isCustomWidgetEnabled('halo_hud');
    const traceEnabledForCustom =
      this._hudLayoutId === 'custom' && this.isCustomWidgetEnabled('input_trace');
    if (
      haloEnabledForCustom ||
      (this._cameraModeId === 'tcam' &&
        (this._hudLayoutId === 'broadcast' || this._hudLayoutId === 'f1_arc'))
    ) {
      this._updateHaloHud(worldState, playerCar, localPlayerId, sessionMode);
    }
    if (this._hudLayoutId === 'lama' || traceEnabledForCustom) {
      this._updateInputTraceHud(
        playerCar,
        worldState.weather || 'dry',
        worldState.physicsSettings || worldState.difficultyId
      );
    }
    if (this._hudLayoutId === 'custom' && !this._hudEditorActive) {
      const snap = buildLiveHudSnapshot(worldState, playerCar);
      this.applyCustomHudLayoutNow(snap);
    }
    if (this._physicsDebugVisible) {
      this._updatePhysicsDebugPanel(
        playerCar,
        worldState.weather || 'dry',
        worldState.physicsSettings || worldState.difficultyId
      );
    }
  }

  _checkAndUpdateTrackRecordBanner(worldState, playerCar, sessionMode) {
    const t = playerCar?.timing;
    const trackId = worldState.trackData?.id || worldState.sessionConfig?.trackId || null;

    if (trackId !== this._recordsTrackId) {
      this._recordsTrackId = trackId;
      this._seenSectorSeq = 0;
      this._seenLapSeq = 0;
      this._recordBannerUntil = 0;
      this._recordBannerState = null;
    }

    if (t && trackId && !playerCar.isBot) {
      const curSecSeq = t.sectorCompletionSeq ?? 0;
      const curLapSeq = t.lapCompletionSeq ?? 0;
      if (curSecSeq < this._seenSectorSeq) this._seenSectorSeq = 0;
      if (curLapSeq < this._seenLapSeq) this._seenLapSeq = 0;

      const physicsClassId = playerCar.physicsClassId || worldState.sessionConfig?.physicsClassId || 'f1_modern';
      const physicsProfile = getVehiclePhysicsProfile(physicsClassId);
      const classShort = physicsProfile?.shortLabel || 'F1';
      const meta = {
        driverName: playerCar.driverName,
        driverCode: String(playerCar.code || 'PIL').replace(/\*$/, '').toUpperCase(),
        teamId: playerCar.teamId,
        teamName: playerCar.teamName,
        mode: sessionMode,
        weather: worldState.weather === 'rain' ? 'rain' : 'dry',
        physicsClassId: physicsProfile?.id || physicsClassId,
      };

      let sectorRes = null;
      const pendingSectors = Array.isArray(t.pendingCompletedSectors)
        ? t.pendingCompletedSectors
        : null;
      if (pendingSectors && pendingSectors.length > 0) {
        for (let i = 0; i < pendingSectors.length; i++) {
          const ev = pendingSectors[i];
          if (!ev || ev.seq <= this._seenSectorSeq) continue;
          this._seenSectorSeq = ev.seq;
          if (ev.valid) {
            const evalRes = evaluateSectorRecord(trackId, ev.sectorIndex, ev.duration, meta);
            if (evalRes?.isNewRecord) {
              sectorRes = evalRes;
            }
          }
        }
      } else if (
        t.lastCompletedSector &&
        t.lastCompletedSector.seq > 0 &&
        t.lastCompletedSector.seq !== this._seenSectorSeq
      ) {
        this._seenSectorSeq = t.lastCompletedSector.seq;
        if (t.lastCompletedSector.valid) {
          sectorRes = evaluateSectorRecord(
            trackId,
            t.lastCompletedSector.sectorIndex,
            t.lastCompletedSector.duration,
            meta
          );
        }
      }

      let lapRes = null;
      if (
        t.lastCompletedLap &&
        t.lastCompletedLap.seq > 0 &&
        t.lastCompletedLap.seq !== this._seenLapSeq
      ) {
        this._seenLapSeq = t.lastCompletedLap.seq;
        if (t.lastCompletedLap.valid) {
          lapRes = evaluateLapRecord(
            trackId,
            t.lastCompletedLap.sessionMode || sessionMode,
            t.lastCompletedLap.lapTime,
            meta
          );
        }
      }

      const nowMs =
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : Date.now();

      if (lapRes?.isNewRecord) {
        const catLabel =
          lapRes.category === 'qualifying'
            ? 'QUALIFICA'
            : lapRes.category === 'race'
              ? 'GARA'
              : 'PROVE LIBERE';
        const badge = lapRes.isOverallTrackRecord
          ? `RECORD ${classShort} PISTA`
          : `RECORD ${catLabel} • ${classShort}`;
        const title = `NUOVO RECORD ${catLabel} (${classShort}) • ${formatLapTime(lapRes.time)}`;
        let sub =
          lapRes.delta !== null
            ? `${formatDeltaTime(lapRes.delta)}s (prec. ${formatLapTime(lapRes.previousTime)})`
            : `Primo record ${classShort} su questo circuito!`;
        if (sectorRes?.isNewRecord) {
          sub += ` • + RECORD S${sectorRes.sectorIndex + 1} (${formatSectorTime(sectorRes.time)})`;
        }
        this._recordBannerState = { variant: 'trb-lap', badge, title, sub };
        this._recordBannerUntil = nowMs + 5000;
        if (this.onTrackRecordUpdated) {
          this.onTrackRecordUpdated(trackId);
        }
      } else if (sectorRes?.isNewRecord) {
        const secNum = sectorRes.sectorIndex + 1;
        const badge = `RECORD ${classShort} S${secNum}`;
        const title = `NUOVO MIGLIOR SETTORE ${secNum} (${classShort}) • ${formatSectorTime(sectorRes.time)}`;
        const sub =
          sectorRes.delta !== null
            ? `${formatDeltaTime(sectorRes.delta)}s (prec. ${formatSectorTime(sectorRes.previousTime)})`
            : `Primo miglior settore ${classShort} su questa pista!`;
        this._recordBannerState = { variant: 'trb-sector', badge, title, sub };
        this._recordBannerUntil = nowMs + 4200;
        if (this.onTrackRecordUpdated) {
          this.onTrackRecordUpdated(trackId);
        }
      }
    }

    if (this.trackRecordBannerEl) {
      const nowMs =
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : Date.now();
      if (this._recordBannerState && nowMs < this._recordBannerUntil) {
        this._setDisplay(this.trackRecordBannerEl, 'flex');
        this._setClass(this.trackRecordBannerEl, this._recordBannerState.variant);
        this._setText(this.trackRecordBadgeEl, this._recordBannerState.badge);
        this._setText(this.trackRecordTitleEl, this._recordBannerState.title);
        this._setText(this.trackRecordSubEl, this._recordBannerState.sub);
      } else {
        this._setDisplay(this.trackRecordBannerEl, 'none');
      }
    }
  }

  _updateInputTraceHud(playerCar, weatherId, difficultyId) {
    if (!playerCar) return;
    const throttle = Math.max(0, Math.min(1, Number(playerCar.throttleInput) || 0));
    const brake = Math.max(0, Math.min(1, Number(playerCar.brakeInput) || 0));
    const snap = computeCarTelemetrySnapshot(playerCar, weatherId, difficultyId);
    const steerNorm = Math.max(-1, Math.min(1, Number(snap?.steerInput) || 0));
    const steerDeg = Math.round(snap?.steerAngleDeg || 0);

    this._setText(this.traceAccValEl, `${Math.round(throttle * 100)}%`);
    this._setText(this.traceFreValEl, `${Math.round(brake * 100)}%`);
    this._setText(this.traceSteValEl, `${steerDeg > 0 ? `+${steerDeg}` : steerDeg}°`);

    this._inputTraceHistory.push({ throttle, brake, steerNorm });
    if (this._inputTraceHistory.length > 96) {
      this._inputTraceHistory.shift();
    }

    const ctx = this._inputTraceCtx;
    const canvas = this.inputTraceCanvasEl;
    if (!ctx || !canvas) return;
    const w = canvas.width || 210;
    const h = canvas.height || 68;
    ctx.clearRect(0, 0, w, h);

    // Subtle horizontal reference grid (0%, 50%, 100%)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.moveTo(0, h * 0.25);
    ctx.lineTo(w, h * 0.25);
    ctx.moveTo(0, h * 0.75);
    ctx.lineTo(w, h * 0.75);
    ctx.stroke();

    const len = this._inputTraceHistory.length;
    if (len < 2) return;
    const padY = 4;
    const drawH = h - padY * 2;
    const xStep = w / 95;
    const xStart = w - (len - 1) * xStep;

    const plotSeries = (color, getY) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < len; i++) {
        const x = xStart + i * xStep;
        const y = getY(this._inputTraceHistory[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    // Sterzo (cyan, centrato a metà altezza)
    plotSeries('#38bdf8', (pt) => padY + drawH * (0.5 - pt.steerNorm * 0.45));
    // Freno (rosso)
    plotSeries('#ef4444', (pt) => padY + drawH * (1 - pt.brake));
    // Acceleratore (verde)
    plotSeries('#22c55e', (pt) => padY + drawH * (1 - pt.throttle));
  }

  _updatePhysicsDebugPanel(playerCar, weatherId, difficultyId) {
    const snap = computeCarTelemetrySnapshot(playerCar, weatherId, difficultyId);
    if (!snap) return;

    this._setText(
      this.pdiagInputsEl,
      `${snap.throttleInput.toFixed(2)} / ${snap.brakeInput.toFixed(2)} / ${snap.steerInput.toFixed(2)}`
    );
    this._setText(
      this.pdiagSteerEl,
      `${snap.steerAngleDeg.toFixed(1)}° → ${snap.effectiveSteerDeg.toFixed(1)}°`
    );
    const radiusStr = snap.turnRadiusM !== null ? `${snap.turnRadiusM.toFixed(1)} m` : '∞ m';
    this._setText(this.pdiagRadiusEl, `${radiusStr} / ${snap.lateralG.toFixed(2)} G`);

    const resStr = Number.isFinite(snap.lockupResistance)
      ? snap.lockupResistance.toFixed(2)
      : 'ABS';
    this._setText(this.pdiagLockupRatioEl, `${snap.brakeDemand.toFixed(2)} / ${resStr}`);
    this._setClass(
      this.pdiagLockupRatioEl,
      `pdiag-val ${snap.wheelLockup ? 'is-danger' : snap.brakeDemand > 0 ? 'is-warn' : ''}`
    );

    const holdMs = Math.round(snap.brakeHoldTime * 1000);
    if (snap.wheelLockup) {
      this._setText(this.pdiagLockupStateEl, `LOCKUP (${holdMs}ms)`);
      this._setClass(this.pdiagLockupStateEl, 'pdiag-val is-danger');
    } else if (snap.highSpeedBraking) {
      this._setText(this.pdiagLockupStateEl, `HARD BRAKE (${holdMs}ms)`);
      this._setClass(this.pdiagLockupStateEl, 'pdiag-val is-warn');
    } else {
      this._setText(this.pdiagLockupStateEl, `GRIP OK (${holdMs}ms)`);
      this._setClass(this.pdiagLockupStateEl, 'pdiag-val is-ok');
    }

    this._setText(
      this.pdiagEnvEl,
      `${snap.surface} / ${snap.weatherId} • [${snap.compound}] ${snap.tireTempC}°C G:${snap.grainingPct}% B:${snap.blisteringPct}%`
    );
  }

  _updateHaloHud(worldState, playerCar, localPlayerId, sessionMode) {
    if (!this.haloHudEl || !playerCar) return;

    const totalSpeedMs = Math.hypot(playerCar.vx, playerCar.vz);
    const speedKmh = Math.round(totalSpeedMs * 3.6);
    const speedMph = Math.round(speedKmh * 0.621371);
    this._setText(this.haloSpeedKmhEl, String(speedKmh));
    this._setText(this.haloSpeedMphEl, String(speedMph));

    // Arco circolare velocità (270° max -> 334 su circonferenza 446)
    if (this.haloSpeedArcEl) {
      const speedRatio = Math.max(0, Math.min(1, speedKmh / 355));
      const dashOffset = (446 - speedRatio * 334).toFixed(1);
      this._setAttr(this.haloSpeedArcEl, 'stroke-dashoffset', dashOffset);
      this._setAttr(
        this.haloSpeedArcEl,
        'stroke',
        speedRatio > 0.86 ? '#a855f7' : speedRatio > 0.65 ? '#38bdf8' : '#22d3ee'
      );
    }

    const profile = getVehiclePhysicsProfile(playerCar);
    const classId = profile.id;
    const isF1Modern = classId === 'f1_modern';
    const isGt3 = classId === 'gt3';
    const isWecHypercar = classId === 'wec_hypercar';
    const isClassicClass = Boolean(profile.isClassic);
    const vCfg = profile.car;
    const gearCount = vCfg?.gearCount ?? 8;
    const classMaxRpm = vCfg?.maxRpm || CAR_PHYSICS_CONFIG.maxRpm;

    // Badge classe (nascosto su F1 2026 moderna per zero variazioni visive)
    if (this.haloClassBadgeGroupEl) {
      if (isF1Modern) {
        this._setDisplay(this.haloClassBadgeGroupEl, 'none');
      } else {
        this._setDisplay(this.haloClassBadgeGroupEl, '');
        const badgeText = profile.hud?.badge || (isGt3 ? 'GT3' : isWecHypercar ? 'WEC' : 'CLASSIC');
        const badgeBg = isGt3 ? '#38bdf8' : isWecHypercar ? '#f59e0b' : '#e2e8f0';
        this._setText(this.haloClassBadgeEl, badgeText);
        this._setAttr(this.haloClassBadgeBgEl, 'fill', badgeBg);
      }
    }

    // Etichette laterali e box Aero dedicate per classe
    if (isF1Modern) {
      this._setText(this.haloRechargeLabelEl, 'RECHARGE');
      this._setText(this.haloDeployLabelEl, 'DEPLOY');
      this._setText(this.haloAeroLine1El, 'ACTIVE');
      this._setText(this.haloAeroLine2El, 'AERO');
    } else if (isGt3) {
      this._setText(this.haloRechargeLabelEl, 'ABS');
      this._setText(this.haloDeployLabelEl, 'TC');
      this._setText(this.haloAeroLine1El, 'DOWN');
      this._setText(this.haloAeroLine2El, 'FORCE');
    } else if (isWecHypercar) {
      this._setText(this.haloRechargeLabelEl, 'BRAKE');
      this._setText(this.haloDeployLabelEl, 'TC');
      this._setText(this.haloAeroLine1El, 'DOWN');
      this._setText(this.haloAeroLine2El, 'FORCE');
    } else {
      this._setText(this.haloRechargeLabelEl, 'BRAKE');
      this._setText(this.haloDeployLabelEl, 'MECH');
      this._setText(this.haloAeroLine1El, 'DOWN');
      this._setText(this.haloAeroLine2El, 'FORCE');
    }
    const maxRpmLabel =
      classMaxRpm % 1000 === 0
        ? String(classMaxRpm / 1000)
        : (classMaxRpm / 1000).toFixed(1);
    this._setText(this.haloRpmMaxLabelEl, maxRpmLabel);

    // Arco RPM x1000 (lunghezza 172) normalizzato sul limitatore reale della classe
    const roundedRpm = Math.round(playerCar.rpm || 0);
    const rpmRatio = Math.max(0, Math.min(1, roundedRpm / classMaxRpm));
    if (this.haloRpmArcEl) {
      const rpmOffset = (172 * (1 - rpmRatio)).toFixed(1);
      this._setAttr(this.haloRpmArcEl, 'stroke-dashoffset', rpmOffset);
      this._setAttr(this.haloRpmArcEl, 'stroke', getRpmBarColor(rpmRatio));
    }

    // Marce R / N / 1..gearCount lungo l'arco destro (nasconde le marce inesistenti per la classe)
    const activeGear = String(playerCar.gearLabel || 'N');
    const isReverse = activeGear === 'R';
    for (let gIdx = 0; gIdx < this.haloGearEntries.length; gIdx++) {
      const [gearKey, gearEl] = this.haloGearEntries[gIdx];
      if (!gearEl) continue;
      if (gearKey === 'N') {
        this._setDisplay(gearEl, '');
        this._setText(gearEl, isReverse ? 'R' : 'N');
        this._setAttr(
          gearEl,
          'class',
          isReverse
            ? 'halo-gear-item is-active is-reverse'
            : activeGear === 'N'
              ? 'halo-gear-item is-active'
              : 'halo-gear-item'
        );
      } else {
        const gearNum = Number(gearKey);
        if (Number.isFinite(gearNum) && gearNum > gearCount) {
          this._setDisplay(gearEl, 'none');
        } else {
          this._setDisplay(gearEl, '');
          this._setAttr(
            gearEl,
            'class',
            gearKey === activeGear ? 'halo-gear-item is-active' : 'halo-gear-item'
          );
        }
      }
    }

    // Segmenti BRAKE (10) e THROTTLE (10)
    const brakeLit = Math.round(Math.max(0, Math.min(1, playerCar.brakeInput || 0)) * 10);
    for (let i = 0; i < this.haloBrakeSegs.length; i++) {
      const seg = this.haloBrakeSegs[i];
      if (!seg) continue;
      this._setAttr(seg, 'fill-opacity', i < brakeLit ? '0.96' : '0.16');
    }

    const throttleLit = Math.round(Math.max(0, Math.min(1, playerCar.throttleInput || 0)) * 10);
    for (let i = 0; i < this.haloThrottleSegs.length; i++) {
      const seg = this.haloThrottleSegs[i];
      if (!seg) continue;
      this._setAttr(seg, 'fill-opacity', i < throttleLit ? '0.96' : '0.16');
    }

    // Barre RECHARGE / DEPLOY / Gomme
    const aero = playerCar.aeroTire;
    const tirePct = Math.max(0, Math.min(1, aero?.tireHealth ?? 1));
    const downforceKg = Math.round(aero?.downforceKg ?? 0);
    if (this.haloRechargeArcEl) {
      const rechargeRatio = Math.max(0.12, Math.min(1, 0.2 + (playerCar.brakeInput || 0) * 0.8));
      this._setAttr(this.haloRechargeArcEl, 'stroke-dashoffset', (74 * (1 - rechargeRatio)).toFixed(1));
    }
    if (this.haloDeployArcEl) {
      const deployRatio = Math.max(0.12, Math.min(1, 0.15 + (playerCar.throttleInput || 0) * 0.85));
      this._setAttr(this.haloDeployArcEl, 'stroke-dashoffset', (74 * (1 - deployRatio)).toFixed(1));
    }
    if (this.haloTireFillEl) {
      this._setAttr(this.haloTireFillEl, 'width', (48 * tirePct).toFixed(1));
      this._setAttr(
        this.haloTireFillEl,
        'fill',
        tirePct > 0.55 ? '#38bdf8' : tirePct > 0.25 ? '#facc15' : '#ef4444'
      );
    }
    this._setText(this.haloDownforceValEl, `${downforceKg} KG`);

    // Pillole centrali class-aware (F1 invariata; GT3 ABS/TC; WEC TC; Classic MECH)
    const isRain = worldState.weather === 'rain';
    const isHeavyRain = worldState.skyPresetId === 'heavy_rain';
    const isAbsActive = Boolean(playerCar.absActive || aero?.absActive);
    const isTcActive = Boolean(playerCar.tcActive);
    if (aero?.wheelLockup) {
      this._setText(this.haloStatusPrimaryEl, 'LOCKUP');
      this._setAttr(this.haloStatusPrimaryBgEl, 'fill', 'rgba(220,38,38,0.86)');
    } else if (isGt3 && isAbsActive) {
      this._setText(this.haloStatusPrimaryEl, 'ABS ATTIVO');
      this._setAttr(this.haloStatusPrimaryBgEl, 'fill', 'rgba(245,158,11,0.90)');
    } else if (isRain) {
      this._setText(this.haloStatusPrimaryEl, isHeavyRain ? 'PIOGGIA FORTE' : 'PIOGGIA');
      this._setAttr(
        this.haloStatusPrimaryBgEl,
        'fill',
        isHeavyRain ? 'rgba(14,116,144,0.92)' : 'rgba(2,132,199,0.78)'
      );
    } else if (isF1Modern) {
      if (speedKmh >= 295 && (playerCar.throttleInput || 0) > 0.8) {
        this._setText(this.haloStatusPrimaryEl, 'BOOST');
        this._setAttr(this.haloStatusPrimaryBgEl, 'fill', 'rgba(56,189,248,0.45)');
      } else {
        this._setText(this.haloStatusPrimaryEl, 'ERS OK');
        this._setAttr(this.haloStatusPrimaryBgEl, 'fill', 'rgba(148,163,184,0.26)');
      }
    } else if (isGt3) {
      this._setText(this.haloStatusPrimaryEl, 'ABS / TC');
      this._setAttr(this.haloStatusPrimaryBgEl, 'fill', 'rgba(56,189,248,0.34)');
    } else if (isWecHypercar) {
      this._setText(this.haloStatusPrimaryEl, 'HYPERCAR');
      this._setAttr(this.haloStatusPrimaryBgEl, 'fill', 'rgba(245,158,11,0.36)');
    } else if (isClassicClass) {
      this._setText(this.haloStatusPrimaryEl, 'MECH');
      this._setAttr(this.haloStatusPrimaryBgEl, 'fill', 'rgba(148,163,184,0.32)');
    }

    if ((isGt3 || isWecHypercar) && isTcActive) {
      this._setText(this.haloStatusSecondaryEl, 'TC ATTIVO');
      this._setAttr(this.haloStatusSecondaryBgEl, 'fill', 'rgba(14,165,233,0.90)');
    } else if (aero?.highSpeedBraking) {
      this._setText(this.haloStatusSecondaryEl, 'FRENATA');
      this._setAttr(this.haloStatusSecondaryBgEl, 'fill', 'rgba(234,88,12,0.88)');
    } else if (isF1Modern && speedKmh >= 270 && (playerCar.throttleInput || 0) > 0.85) {
      this._setText(this.haloStatusSecondaryEl, 'OVERTAKE');
      this._setAttr(this.haloStatusSecondaryBgEl, 'fill', 'rgba(34,197,94,0.82)');
    } else if (!isF1Modern && speedKmh >= 250 && (playerCar.throttleInput || 0) > 0.85) {
      this._setText(this.haloStatusSecondaryEl, 'FULL THROT.');
      this._setAttr(this.haloStatusSecondaryBgEl, 'fill', 'rgba(34,197,94,0.82)');
    } else {
      this._setText(this.haloStatusSecondaryEl, 'GRIP OK');
      this._setAttr(this.haloStatusSecondaryBgEl, 'fill', 'rgba(22,163,74,0.72)');
    }

    // Superficie e Track Limits sull'ala sinistra (etichetta breve per zero collisioni)
    const surfaceProps = SURFACE_PHYSICS[playerCar.surface || 'asphalt'] || SURFACE_PHYSICS.asphalt;
    const shortSurfaceLabel = String(surfaceProps.label || 'ASFALTO').split(' ')[0].toUpperCase();
    this._setText(
      this.haloTurnStatusEl,
      playerCar.collidingWithBarrier ? 'URTO!' : shortSurfaceLabel
    );
    const t = playerCar.timing;
    if (t) {
      const tlText =
        t.penaltySeconds > 0
          ? `PEN +${t.penaltySeconds}S`
          : sessionMode === 'race'
            ? t.blackAndWhiteFlag
              ? 'B/W 3/3'
              : `TL ${t.trackLimitsCount}/3`
            : t.currentLapInvalidated
              ? 'GIRO ANN.'
              : `TL ${t.trackLimitsCount}`;
      this._setText(this.haloTlStatusEl, tlText);
    }

    // Tag rivale davanti e pilota locale sull'ala sinistra
    const standings = worldState.raceState?.standings || [];
    const localIdx = standings.findIndex((r) => r.id === localPlayerId);
    const rivalAhead = localIdx > 0 ? standings[localIdx - 1] : null;
    const playerSurname = extractDriverSurname(playerCar.driverName, playerCar.code);
    const playerPos = playerCar.racePosition || (localIdx >= 0 ? localIdx + 1 : 1);

    if (rivalAhead) {
      const rivalSurname = extractDriverSurname(rivalAhead.driverName, rivalAhead.code);
      this._setText(this.haloRivalAheadEl, `${rivalAhead.position}  ${rivalSurname}`);
    } else {
      this._setText(this.haloRivalAheadEl, 'P1  LEADER');
    }
    this._setText(this.haloPlayerTagEl, `${playerPos}  ${playerSurname}`);
    this._setAttr(this.haloPlayerAccentEl, 'stroke', playerCar.color || '#00d2be');
  }

  _collectHumanCars(worldState, localPlayerId) {
    const cars = Object.values(worldState?.cars || {}).filter((car) => car && !car.isBot);
    const configuredOrder = Array.isArray(worldState?.sessionConfig?.humanPlayers)
      ? worldState.sessionConfig.humanPlayers.map((h) => h.carId)
      : [];
    cars.sort((a, b) => {
      if (a.id === localPlayerId && b.id !== localPlayerId) return -1;
      if (b.id === localPlayerId && a.id !== localPlayerId) return 1;
      const ia = configuredOrder.indexOf(a.id);
      const ib = configuredOrder.indexOf(b.id);
      if (ia !== -1 && ib !== -1 && ia !== ib) return ia - ib;
      return String(a.id).localeCompare(String(b.id));
    });
    return cars;
  }

  _updateTimingCardsDock(worldState, localPlayerId, sessionMode) {
    if (!this.timingCardsDockEl) return;
    this._lastTimingDockContext = { worldState, localPlayerId, sessionMode };

    const humanCars = this._collectHumanCars(worldState, localPlayerId);
    const isMultiplayer =
      this._roomRole !== 'offline' ||
      humanCars.length > 1 ||
      (Array.isArray(worldState?.sessionConfig?.humanPlayers) &&
        worldState.sessionConfig.humanPlayers.length > 1);

    // Visibile soltanto in Qualifiche, Prove Libere e Multigiocatore (o sempre se 'alwaysShow' in layout custom)
    const showDockBySession = isMultiplayer || sessionMode === 'qualifying' || sessionMode === 'practice';
    this.timingCardsDockEl.dataset.sessionShow = showDockBySession ? '1' : '0';
    const customAlways =
      this._hudLayoutId === 'custom' &&
      Boolean(this._customHudProfile?.widgets?.find((w) => w.type === 'timing_cards')?.options?.alwaysShow);
    const showDock = showDockBySession || customAlways || this._hudEditorActive;
    if (!showDock) {
      this._setDisplay(this.timingCardsDockEl, 'none');
      return;
    }

    const activeStandings =
      sessionMode === 'qualifying' && worldState.qualifyingState?.standings?.length
        ? worldState.qualifyingState.standings
        : worldState.raceState?.standings || [];

    let targetCars = [];
    if (isMultiplayer) {
      const humanById = new Map(humanCars.map((c) => [c.id, c]));
      this._mpSelectedTimingIds = this._mpSelectedTimingIds.filter((id) => humanById.has(id));

      if (!this._mpHasManualSelection) {
        const autoIds = [];
        if (humanById.has(localPlayerId)) autoIds.push(localPlayerId);
        for (const car of humanCars) {
          if (autoIds.length >= MAX_MULTIPLAYER_TIMING_CARDS) break;
          if (!autoIds.includes(car.id)) autoIds.push(car.id);
        }
        this._mpSelectedTimingIds = autoIds;
      } else if (this._mpSelectedTimingIds.length > MAX_MULTIPLAYER_TIMING_CARDS) {
        this._mpSelectedTimingIds = this._mpSelectedTimingIds.slice(0, MAX_MULTIPLAYER_TIMING_CARDS);
      }

      targetCars = this._mpSelectedTimingIds
        .slice(0, MAX_MULTIPLAYER_TIMING_CARDS)
        .map((id) => humanById.get(id))
        .filter(Boolean);

      this._updateMultiplayerTimingPicker(humanCars, localPlayerId);
    } else {
      this._setDisplay(this.mpTimingPickerEl, 'none');
      const localCar = worldState.getCar(localPlayerId);
      if (localCar) {
        targetCars = [localCar];
      }
    }

    if (!isMultiplayer && targetCars.length === 0) {
      this._setDisplay(this.timingCardsDockEl, 'none');
      return;
    }

    this._setDisplay(this.timingCardsDockEl, 'flex');

    for (let i = 0; i < this.timingCardSlots.length; i++) {
      const slot = this.timingCardSlots[i];
      const car = targetCars[i] || null;
      if (!car) {
        this._setDisplay(slot.cardEl, 'none');
        continue;
      }
      this._setDisplay(slot.cardEl, 'block');
      this._renderTimingCardSlot(
        slot,
        car,
        worldState,
        activeStandings,
        sessionMode,
        isMultiplayer,
        car.id === localPlayerId
      );
    }
  }

  _updateMultiplayerTimingPicker(humanCars, localPlayerId) {
    if (!this.mpTimingPickerEl) return;
    if (!humanCars.length) {
      this._setDisplay(this.mpTimingPickerEl, 'none');
      return;
    }

    this._setDisplay(this.mpTimingPickerEl, 'flex');
    const selectedSet = new Set(this._mpSelectedTimingIds);
    const selectedCount = this._mpSelectedTimingIds.length;

    this._setClass(
      this.mpTimingPickerEl,
      `f1-mp-timing-picker${this._mpPickerCollapsed ? ' is-collapsed' : ''}`
    );
    this._setText(
      this.mpTimingCountEl,
      `${selectedCount}/${MAX_MULTIPLAYER_TIMING_CARDS}`
    );
    this._setClass(
      this.mpTimingCountEl,
      `f1-mp-timing-count${selectedCount >= MAX_MULTIPLAYER_TIMING_CARDS ? ' is-max' : ''}`
    );
    this._setText(this.mpTimingChevronEl, this._mpPickerCollapsed ? '▸' : '▾');

    const pickerKey =
      `${this._mpPickerCollapsed ? 'C' : 'E'}|` +
      humanCars
        .map((c) => {
          const label = extractDriverSurname(c.driverName, c.code);
          const sel = selectedSet.has(c.id) ? '1' : '0';
          return `${c.id}:${label}:${c.color || ''}:${sel}`;
        })
        .join(',');

    if (pickerKey === this._mpPickerKey || !this.mpTimingChipsEl) return;
    this._mpPickerKey = pickerKey;

    if (typeof document === 'undefined') return;
    this.mpTimingChipsEl.innerHTML = '';
    for (const car of humanCars) {
      const isSelected = selectedSet.has(car.id);
      const isLocal = car.id === localPlayerId;
      const chipBtn = document.createElement('button');
      chipBtn.type = 'button';
      chipBtn.className = `f1-mp-timing-chip${isSelected ? ' is-selected' : ''}`;
      chipBtn.dataset.mpTimingCarId = car.id;
      chipBtn.title = isSelected
        ? `Nascondi card tempi di ${car.driverName || car.id}`
        : `Mostra card tempi di ${car.driverName || car.id} (max ${MAX_MULTIPLAYER_TIMING_CARDS})`;

      const dot = document.createElement('span');
      dot.className = 'f1-mp-timing-chip-dot';
      dot.style.backgroundColor = car.color || '#38bdf8';

      const nameSpan = document.createElement('span');
      const surname = extractDriverSurname(car.driverName, car.code);
      nameSpan.textContent = isLocal ? `${surname} (TU)` : surname;

      chipBtn.append(dot, nameSpan);
      if (isSelected) {
        const check = document.createElement('span');
        check.className = 'f1-mp-timing-chip-check';
        check.textContent = '✓';
        chipBtn.append(check);
      }

      this.mpTimingChipsEl.appendChild(chipBtn);
    }
  }

  _renderTimingCardSlot(
    slot,
    car,
    worldState,
    standings,
    sessionMode,
    isMultiplayer,
    isLocalPlayer
  ) {
    const standingIdx = standings.findIndex((r) => r.id === car.id);
    const standingRow = standingIdx >= 0 ? standings[standingIdx] : null;
    const carPos =
      standingRow?.position ||
      car.racePosition ||
      (standingIdx >= 0 ? standingIdx + 1 : 1);
    const carSurname = extractDriverSurname(car.driverName, car.code);

    this._setClass(
      slot.cardEl,
      `halo-driver-card${isMultiplayer && isLocalPlayer ? ' is-local-mp' : ''}`
    );
    this._setText(slot.posEl, String(carPos));
    this._setText(slot.nameEl, carSurname);
    this._setStyle(slot.accentEl, 'backgroundColor', car.color || '#00d2be');

    const logoUrl = getTeamLogoUrl(car.teamId);
    if (slot.logoEl) {
      if (logoUrl) {
        this._setAttr(slot.logoEl, 'src', logoUrl);
        this._setClass(slot.logoEl, getLogoClassName(car.teamId, 'halo-card-logo'));
        this._setDisplay(slot.logoEl, 'block');
      } else {
        this._setDisplay(slot.logoEl, 'none');
      }
    }

    const compound = resolveDriverCompound(
      { driverNumber: car.driverNumber, position: carPos },
      sessionMode,
      worldState.weather || 'dry',
      car
    );
    this._setText(slot.compoundEl, compound);
    this._setClass(
      slot.compoundEl,
      `halo-card-compound compound-${compound.toLowerCase()}`
    );

    const t = car.timing;
    if (t) {
      const lapInvalid =
        Boolean(t.currentLapInvalidated) &&
        (sessionMode === 'qualifying' || sessionMode === 'practice');
      this._setText(slot.lapEl, formatLapTime(t.currentLapTime));
      this._setClass(slot.lapEl, `halo-card-lap${lapInvalid ? ' is-invalidated' : ''}`);

      if (isMultiplayer) {
        if (t.bestLapTime !== null && t.bestLapTime !== undefined) {
          this._setText(slot.refTimeEl, formatLapTime(t.bestLapTime));
          this._setText(slot.refLabelEl, 'BEST');
        } else {
          this._setText(slot.refTimeEl, formatDeltaTime(t.liveDelta));
          this._setText(slot.refLabelEl, 'DELTA');
        }
      } else {
        const overallBest = worldState.sessionTiming?.overallBestLapTime ?? null;
        const overallBestCarId = worldState.sessionTiming?.overallBestCarId ?? null;
        const holderCar = overallBestCarId ? worldState.cars?.[overallBestCarId] : null;
        const holderRow =
          holderCar ||
          (overallBestCarId ? standings.find((r) => r.id === overallBestCarId) : null) ||
          standings[0] ||
          null;
        if (overallBest !== null) {
          this._setText(slot.refTimeEl, formatLapTime(overallBest));
          const holderLabel = holderRow
            ? extractDriverSurname(holderRow.driverName, holderRow.code)
            : 'RECORD';
          this._setText(slot.refLabelEl, holderLabel);
        } else if (t.bestLapTime !== null && t.bestLapTime !== undefined) {
          this._setText(slot.refTimeEl, formatLapTime(t.bestLapTime));
          this._setText(slot.refLabelEl, 'PERSONAL BEST');
        } else {
          this._setText(slot.refTimeEl, formatDeltaTime(t.liveDelta));
          this._setText(slot.refLabelEl, 'DELTA');
        }
      }

      const showLastLapTail =
        t.currentLapTime < 3.5 && Array.isArray(t.lastLapSectorStatuses);
      for (let i = 0; i < slot.sectorEls.length; i++) {
        const el = slot.sectorEls[i];
        if (!el) continue;
        let status = t.currentSectorStatuses?.[i] || 'pending';
        if (status === 'pending' && showLastLapTail) {
          status = t.lastLapSectorStatuses[i] || 'pending';
        }
        const isActive = Boolean(t.lapStarted) && i === t.currentSectorIndex;
        this._setClass(el, `halo-sector-chip status-${status}${isActive ? ' is-active' : ''}`);
      }
    } else {
      this._setText(slot.lapEl, '0:00.000');
      this._setClass(slot.lapEl, 'halo-card-lap');
      this._setText(slot.refTimeEl, '--:--.---');
      this._setText(slot.refLabelEl, 'DELTA');
      for (let i = 0; i < slot.sectorEls.length; i++) {
        const el = slot.sectorEls[i];
        if (el) this._setClass(el, 'halo-sector-chip status-pending');
      }
    }
  }

  _updateSessionBadges() {
    if (this.roomBadgeEl) {
      if (this._roomRole !== 'offline' && this._roomCode) {
        this._setDisplay(this.roomBadgeEl, 'inline-block');
        const roleTag = this._roomRole === 'host' ? 'HOST' : 'CLIENT';
        this._setText(this.roomBadgeEl, `${this._roomCode} · ${roleTag}`);
      } else {
        this._setDisplay(this.roomBadgeEl, 'none');
      }
    }
  }

  _updateTrackLimitsHud(playerCar, sessionMode) {
    const t = playerCar?.timing;
    if (!t) return;

    if (this.trackLimitsBadgeEl) {
      if (sessionMode === 'qualifying' || sessionMode === 'practice') {
        if (t.currentLapInvalidated) {
          this._setText(this.trackLimitsBadgeEl, 'GIRO ANNULLATO');
          this._setClass(this.trackLimitsBadgeEl, 'physics-alert alert-lockup');
        } else {
          this._setText(this.trackLimitsBadgeEl, `TL: ${t.trackLimitsCount}`);
          this._setClass(
            this.trackLimitsBadgeEl,
            t.trackLimitsCount > 0 ? 'physics-alert alert-braking' : 'physics-alert alert-ok'
          );
        }
      } else if (t.penaltySeconds > 0) {
        this._setText(
          this.trackLimitsBadgeEl,
          `PEN +${t.penaltySeconds}s (TL:${t.trackLimitsCount})`
        );
        this._setClass(this.trackLimitsBadgeEl, 'physics-alert alert-lockup');
      } else if (t.blackAndWhiteFlag) {
        this._setText(this.trackLimitsBadgeEl, '⚑ B/W (3/3)');
        this._setClass(this.trackLimitsBadgeEl, 'physics-alert alert-bw-flag');
      } else {
        this._setText(this.trackLimitsBadgeEl, `TL: ${t.trackLimitsCount}/3`);
        this._setClass(
          this.trackLimitsBadgeEl,
          t.trackLimitsCount >= 2 ? 'physics-alert alert-braking' : 'physics-alert alert-ok'
        );
      }
    }

    if (this.trackLimitsBannerEl) {
      if (t.trackLimitAlertTimer > 0 && t.trackLimitAlertText) {
        const sev = t.trackLimitAlertSeverity;
        const bannerCls =
          sev === 'bw_flag'
            ? 'tl-banner-bw-flag'
            : sev === 'penalty' || t.penaltySeconds > 0 || (t.currentLapInvalidated && sessionMode !== 'race')
              ? 'tl-banner-penalty'
              : 'tl-banner-warn';
        this._setDisplay(this.trackLimitsBannerEl, 'block');
        this._setText(this.trackLimitsBannerEl, t.trackLimitAlertText);
        this._setClass(this.trackLimitsBannerEl, bannerCls);
      } else {
        this._setDisplay(this.trackLimitsBannerEl, 'none');
      }
    }
  }

  _updateQualifyingOverlays(worldState, localPlayerId) {
    const q = worldState.qualifyingState;
    const isQuali = Boolean(q && worldState.raceState?.mode === 'qualifying');

    if (this.qualiHudControlsEl) {
      this._setDisplay(this.qualiHudControlsEl, isQuali ? 'flex' : 'none');
    }

    if (!isQuali) {
      this.hideQualifyingModal();
      return;
    }

    if (this.qualiCutoffInfoEl) {
      const cutoffText =
        q.stageId === 'Q1'
          ? 'Taglio Q1: Top 16 in Q2 (P17–P22 out)'
          : q.stageId === 'Q2'
            ? 'Taglio Q2: Top 10 in Q3 (P11–P16 out)'
            : 'Top 10 Shootout — Pole Position';
      this._setText(this.qualiCutoffInfoEl, cutoffText);
    }

    if (this.qualiSkipVotesInfoEl) {
      const req = q.skipVotes?.requiredPlayers || [];
      const approved = q.skipVotes?.approvedBy || [];
      if (req.length > 1 || approved.length > 0) {
        this._setDisplay(this.qualiSkipVotesInfoEl, 'block');
        const actionLabel =
          q.skipVotes?.requestedAction === 'all' ? 'Vai alla Gara' : 'Salta Fase';
        this._setText(
          this.qualiSkipVotesInfoEl,
          `Voti Skip (${actionLabel}): ${approved.length}/${req.length} (unanimità)`
        );
      } else {
        this._setDisplay(this.qualiSkipVotesInfoEl, 'none');
      }
    }

    if (q.status === 'running' || q.status === 'chequered_flag' || q.status === 'in_lap') {
      this._dismissedQualiModalKey = '';
      this._activeQualiModalKey = '';
      this.hideQualifyingModal();
      return;
    }

    const localCar = worldState.getCar(localPlayerId);
    const humanSlot = worldState.sessionConfig?.humanPlayers?.find((p) => p.carId === localPlayerId);
    const localDriverId = localCar?.driverId || humanSlot?.driverId || q.playerDriverId;
    const playerRow = q.standings.find(
      (r) => r.id === localPlayerId || r.driverId === localDriverId
    );
    const localEliminated = playerRow
      ? Boolean(playerRow.inEliminationZone)
      : Boolean(q.eliminatedByDriverId?.[localDriverId] || (localDriverId === q.playerDriverId && q.playerEliminated));

    const reqCount = q.skipVotes?.requiredPlayers?.length || 1;
    const appCount = q.skipVotes?.approvedBy?.length || 0;
    const modalKey = `${q.stageId}:${q.status}:${localEliminated}:${q.standings.length}:${q.finalGrid.length}:${appCount}/${reqCount}:${this._roomRole}`;
    this._activeQualiModalKey = modalKey;

    if (this._dismissedQualiModalKey && modalKey === this._dismissedQualiModalKey) {
      this.modalManager.syncVisibility('qualifying-modal', false);
      return;
    }

    this.modalManager.syncVisibility('qualifying-modal', true);

    const isClient = this._roomRole === 'client';
    const autoSec = Math.max(0, Math.ceil(q.autoAdvanceTimer ?? 0));
    const raceLaps =
      worldState.sessionConfig?.raceLaps ??
      worldState.sessionConfig?.lapLimit ??
      RACE_TOTAL_LAPS;

    // Aggiorna sempre il countdown live (10s -> 1s) sul bottone primario senza ricostruire la tabella
    if (this.qualiNextBtnEl) {
      this.qualiNextBtnEl.disabled = isClient;
      if (q.status === 'stage_complete') {
        const nextShort = q.stageId === 'Q1' ? 'Q2' : 'Q3';
        this._setText(
          this.qualiNextBtnEl,
          isClient
            ? `Avvio ${nextShort} tra ${autoSec}s…`
            : q.allHumansEliminated
              ? `Griglia Finale tra ${autoSec}s… (Avanza ora)`
              : `Avvio ${nextShort} tra ${autoSec}s… (Avanza ora)`
        );
      } else if (q.status === 'qualifying_complete') {
        this._setText(
          this.qualiNextBtnEl,
          isClient
            ? `Schieramento in griglia tra ${autoSec}s…`
            : `Schieramento in griglia tra ${autoSec}s… (Avvia Gara ${raceLaps} Giri)`
        );
      }
    }

    if (modalKey === this._lastQualiModalKey) {
      return;
    }
    this._lastQualiModalKey = modalKey;

    if (q.status === 'stage_complete') {
      if (this.qualiModalTitleEl) {
        this.qualiModalTitleEl.textContent = `Bandiera a Scacchi — Fine ${q.stageLabel}`;
      }
      if (this.qualiModalSummaryEl) {
        const posStr = playerRow ? `${playerRow.position}°` : '-';
        this.qualiModalSummaryEl.textContent = localEliminated
          ? `Sei stato eliminato in ${q.stageId} (${posStr} posto) • Avanzamento automatico in 10s.`
          : `Qualificato alla fase successiva! Hai chiuso ${q.stageId} in ${posStr} posizione • Avanzamento automatico in 10s.`;
      }
      if (this.qualiSkipToRaceBtnEl) {
        this.qualiSkipToRaceBtnEl.style.display = 'inline-block';
        this.qualiSkipToRaceBtnEl.disabled = false;
        this.qualiSkipToRaceBtnEl.textContent =
          reqCount > 1
            ? `Vota Skip Qualifiche (${appCount}/${reqCount})`
            : 'Salta Qualifiche → Gara';
      }
      if (this.qualiModalTableBodyEl) {
        this.qualiModalTableBodyEl.innerHTML = q.standings
          .map((row) => {
            const isLocal = row.id === localPlayerId || row.driverId === localDriverId;
            const statusText = row.inEliminationZone ? 'ELIMINATO' : 'AVANZA';
            return `
              <tr class="${isLocal ? 'finish-row-local' : ''}${row.inEliminationZone ? ' quali-row-elim' : ''}">
                <td>${escapeHtml(row.position)}°</td>
                <td><span class="finish-team-dot" style="background:${escapeHtml(row.color)}"></span>#${escapeHtml(row.driverNumber)} ${escapeHtml(row.driverName)}</td>
                <td>${escapeHtml(row.teamName)}</td>
                <td>${escapeHtml(formatLapTime(row.bestLapTime))}</td>
                <td>${escapeHtml(row.position === 1 ? 'LEADER' : row.gapToLeader)} · ${escapeHtml(statusText)}</td>
              </tr>
            `;
          })
          .join('');
      }
      return;
    }

    if (q.status === 'qualifying_complete') {
      const grid = q.finalGrid || [];
      const pole = grid[0];
      const playerGridRow =
        grid.find((r) => r.id === localPlayerId) ||
        grid.find((r) => r.driverId === localDriverId);
      if (this.qualiModalTitleEl) {
        this.qualiModalTitleEl.textContent = `Griglia di Partenza Ufficiale — Gara (${raceLaps} Giri)`;
      }
      if (this.qualiModalSummaryEl) {
        this.qualiModalSummaryEl.textContent = `Pole Position: ${pole?.driverName ?? '-'} (${formatLapTime(pole?.bestLapTime)}) • La tua partenza in griglia: ${playerGridRow ? `${playerGridRow.position}°` : '-'} • Schieramento automatico in 10s.`;
      }
      if (this.qualiSkipToRaceBtnEl) {
        this.qualiSkipToRaceBtnEl.style.display = 'none';
      }
      if (this.qualiModalTableBodyEl) {
        this.qualiModalTableBodyEl.innerHTML = grid
          .map((row) => {
            const isLocal = row.id === localPlayerId || row.driverId === localDriverId;
            return `
              <tr class="${isLocal ? 'finish-row-local' : ''}">
                <td>${escapeHtml(row.position)}°</td>
                <td><span class="finish-team-dot" style="background:${escapeHtml(row.color)}"></span>#${escapeHtml(row.driverNumber)} ${escapeHtml(row.driverName)}</td>
                <td>${escapeHtml(row.teamName)}</td>
                <td>${escapeHtml(formatLapTime(row.bestLapTime))}</td>
                <td>${escapeHtml(row.stageEliminated)}</td>
              </tr>
            `;
          })
          .join('');
      }
    }
  }

  _updatePitReleaseIndicator(worldState, playerCar) {
    if (!this.pitReleaseIndicatorEl) return;

    const pitLane = worldState?.trackSurface?.pitLane || null;
    const speedLimitKmh = pitLane?.speedLimitKmh ?? 80;
    const explicit = worldState?.pitReleaseStatus || playerCar?.pitReleaseSafety || null;

    let visible = false;
    let isGreen = true;
    let statusText = 'VIA LIBERA — ESCI';
    let metaText = `${speedLimitKmh} KM/H`;

    if (explicit) {
      visible = explicit.visible !== false;
      isGreen = Boolean(explicit.isGreen);
      if (isGreen) {
        statusText = explicit.label || 'VIA LIBERA — ESCI';
      } else if (
        explicit.reason === 'UNSAFE_APPROACHING' ||
        explicit.reason === 'UNSAFE_OCCUPIED' ||
        explicit.reason === 'UNSAFE_ADJACENT_EXIT'
      ) {
        statusText = explicit.label || 'STOP — UNSAFE RELEASE FIA';
      } else if (explicit.reason === 'PIT_EXIT_QUEUE' || explicit.reason === 'PIT_EXIT_LIGHT') {
        statusText = explicit.label || 'SEMAFORO USCITA PIT — ATTENDI';
      } else {
        statusText = explicit.label || 'ATTENDI — TRAFFICO IN PIT LANE';
      }
      if (!isGreen && Number.isFinite(explicit.waitSeconds) && explicit.waitSeconds > 0.05) {
        metaText = `${explicit.waitSeconds.toFixed(1)}s`;
      } else {
        metaText = `${speedLimitKmh} KM/H`;
      }
    } else if (playerCar && pitLane) {
      const pitState = playerCar.pitState || null;
      if (pitState === 'AUTO_BOX_STOP') {
        visible = true;
        isGreen = false;
        statusText = 'INGRESSO AL BOX — COMANDI BLOCCATI';
        metaText = 'AUTO';
      } else if (pitState === 'IN_PIT_BOX') {
        visible = true;
        const holdLeft = playerCar.pitBoxHoldTimer ?? 0;
        if (holdLeft > 0.05) {
          isGreen = false;
          statusText = 'FERMO AL BOX — ATTENDI';
          metaText = `${holdLeft.toFixed(1)}s`;
        } else {
          const myPq = queryPitLane(pitLane, playerCar.x, playerCar.z, playerCar.teamId);
          let hasTraffic = false;
          const refS = myPq.sample ? myPq.sMeters : 0;
          for (const other of Object.values(worldState.cars || {})) {
            if (!other || other.id === playerCar.id) continue;
            const opq = queryPitLane(pitLane, other.x, other.z);
            if (!opq.inPitLane || opq.inGarage) continue;
            const deltaS = refS - opq.sMeters;
            if (deltaS >= -18 && deltaS <= 45) {
              hasTraffic = true;
              break;
            }
          }
          isGreen = !hasTraffic;
          const accKey = formatKeyCodeLabel(this._keybindings.accelerate);
          statusText = isGreen
            ? `VIA LIBERA — PREMI ${accKey} PER USCIRE`
            : 'ATTENDI — TRAFFICO IN PIT LANE';
          metaText = `${speedLimitKmh} KM/H`;
        }
      } else {
        const inReleaseState =
          pitState === 'IN_GARAGE' || pitState === 'EXITING_GARAGE' || pitState === 'PIT_STOPPING';
        const speedMs = Math.hypot(playerCar.vx || 0, playerCar.vz || 0);
        const stoppedInPit = playerCar.surface === 'pitlane' && speedMs < 4.5;

        if (inReleaseState || stoppedInPit) {
          const myPq = queryPitLane(pitLane, playerCar.x, playerCar.z, playerCar.teamId);
          if (inReleaseState || myPq.zone === 'speed_zone' || myPq.zone === 'garage') {
            visible = true;
            let hasTraffic = false;
            const refS = myPq.sample ? myPq.sMeters : 0;
            for (const other of Object.values(worldState.cars || {})) {
              if (!other || other.id === playerCar.id) continue;
              const opq = queryPitLane(pitLane, other.x, other.z);
              if (!opq.inPitLane || opq.inGarage) continue;
              const deltaS = refS - opq.sMeters;
              if (deltaS >= -18 && deltaS <= 45) {
                hasTraffic = true;
                break;
              }
            }
            isGreen = !hasTraffic;
            statusText = isGreen ? 'VIA LIBERA — ESCI' : 'ATTENDI — TRAFFICO IN PIT LANE';
            metaText = `${speedLimitKmh} KM/H`;
          }
        }
      }
    }

    const cls = `${isGreen ? 'is-green' : 'is-red'}${visible ? ' is-visible' : ''}`;
    this._setClass(this.pitReleaseIndicatorEl, cls);
    if (visible) {
      this._setText(this.pitReleaseTextEl, statusText);
      this._setText(this.pitReleaseMetaEl, metaText);
    }

    // Barra azioni contestuali: ESCI DAI BOX [W] o BANDIERA A SCACCHI o RECUPERO IN PISTA
    if (this.pitActionBarEl) {
      const q = worldState?.qualifyingState || null;
      const isQuali = Boolean(q && worldState?.raceState?.mode === 'qualifying');
      const ps = playerCar?.pitState || null;
      const recAnim = playerCar?.trackRecoveryAnim || null;

      if (recAnim) {
        const u = Math.max(0, Math.min(1, recAnim.progress ?? 0));
        this._setDisplay(this.pitActionBarEl, 'flex');
        this._setClass(this.pitActionBarEl, 'is-recovering');
        this._setText(this.pitActionTextEl, 'RIPOSIZIONAMENTO IN PISTA...');
        this._setDisplay(this.exitPitBtnEl, 'none');
        this._setDisplay(this.quickPitReturnBtnEl, 'none');
        this._setDisplay(this.resetTrackBtnEl, 'none');
        this._setDisplay(this.recoveryProgressEl, 'block');
        if (this.recoveryProgressFillEl) {
          this._setStyle(this.recoveryProgressFillEl, 'transform', `scaleX(${u.toFixed(3)})`);
        }
        if (this.recoveryVignetteEl) {
          const glow = (Math.sin(Math.PI * u) * 0.9).toFixed(2);
          this._setStyle(this.recoveryVignetteEl, 'opacity', glow);
        }
      } else {
        this._setDisplay(this.recoveryProgressEl, 'none');
        if (this.recoveryVignetteEl) {
          this._setStyle(this.recoveryVignetteEl, 'opacity', '0');
        }

        if (ps === 'IN_GARAGE' && (!isQuali || q.status === 'running')) {
          const accKey = formatKeyCodeLabel(this._keybindings.accelerate);
          this._setDisplay(this.pitActionBarEl, 'flex');
          this._setClass(this.pitActionBarEl, isGreen ? 'is-inlap' : '');
          this._setText(
            this.pitActionTextEl,
            isGreen
              ? `PRONTO IN BOX — PREMI ${accKey} PER USCIRE`
              : 'UNSAFE RELEASE FIA — ATTENDI VIA LIBERA'
          );
          this._setText(this.exitPitBtnEl, `Esci dai Box [${accKey}]`);
          this._setDisplay(this.exitPitBtnEl, 'inline-block');
          this._setDisplay(this.quickPitReturnBtnEl, 'none');
          this._setDisplay(this.resetTrackBtnEl, 'none');
          if (this.exitPitBtnEl) {
            this.exitPitBtnEl.disabled = !isGreen;
          }
        } else if (ps === 'PIT_EXIT_LANE' && playerCar?.pitQueueAutoActive && isQuali && q.status === 'running') {
          this._setDisplay(this.pitActionBarEl, 'flex');
          this._setClass(this.pitActionBarEl, '');
          const pos = playerCar.pitQueuePosition ?? 1;
          this._setText(
            this.pitActionTextEl,
            pos > 1
              ? `BLOCCO AUTOMATICO A ~2m (${pos}° IN CODA) — AVANZA CON L'AUTO DAVANTI`
              : 'AL SEMAFORO DI USCITA — ATTESA 3s POI USCITA AUTOMATICA'
          );
          this._setDisplay(this.exitPitBtnEl, 'none');
          this._setDisplay(this.quickPitReturnBtnEl, 'none');
          this._setDisplay(this.resetTrackBtnEl, 'none');
        } else if (isQuali && q.status === 'chequered_flag') {
          this._setDisplay(this.pitActionBarEl, 'flex');
          this._setClass(this.pitActionBarEl, 'is-chequered');
          this._setText(this.pitActionTextEl, 'BANDIERA A SCACCHI — COMPLETA IL GIRO LANCIATO');
          this._setDisplay(this.exitPitBtnEl, 'none');
          this._setDisplay(this.quickPitReturnBtnEl, 'none');
          this._setDisplay(this.resetTrackBtnEl, 'none');
        } else if (
          isQuali &&
          q.status === 'in_lap' &&
          ps !== 'AUTO_PARKING' &&
          ps !== 'PARKED_STAGE_END'
        ) {
          this._setDisplay(this.pitActionBarEl, 'flex');
          this._setClass(this.pitActionBarEl, 'is-inlap');
          this._setText(this.pitActionTextEl, 'BANDIERA A SCACCHI — RIENTRA AI BOX');
          this._setDisplay(this.exitPitBtnEl, 'none');
          this._setDisplay(this.resetTrackBtnEl, 'none');
          const showQuickBtn = ps !== 'PIT_ENTRY_LANE';
          this._setDisplay(this.quickPitReturnBtnEl, showQuickBtn ? 'inline-block' : 'none');
        } else {
          const recovery = getCarTrackRecoveryState(worldState, playerCar);
          if (recovery.showPrompt) {
            const resetKey = formatKeyCodeLabel(this._keybindings.resetToTrack);
            const msg =
              recovery.reason === 'off_track'
                ? `FUORI PISTA — PREMI [${resetKey}] PER RIMETTERTI IN PISTA`
                : `BLOCCATO / CONTROMANO — PREMI [${resetKey}] PER RIMETTERTI IN PISTA`;
            this._setDisplay(this.pitActionBarEl, 'flex');
            this._setClass(this.pitActionBarEl, 'is-reset-track');
            this._setText(this.pitActionTextEl, msg);
            this._setDisplay(this.exitPitBtnEl, 'none');
            this._setDisplay(this.quickPitReturnBtnEl, 'none');
            this._setText(this.resetTrackBtnEl, `Rimetti in Pista [${resetKey}]`);
            this._setDisplay(this.resetTrackBtnEl, 'inline-block');
          } else {
            this._setDisplay(this.pitActionBarEl, 'none');
            this._setDisplay(this.resetTrackBtnEl, 'none');
          }
        }
      }
    }
  }

  _getTyrePerformanceColor(health01) {
    if (health01 >= 0.72) return '#22c55e';
    if (health01 >= 0.50) return '#eab308';
    if (health01 >= 0.28) return '#f97316';
    return '#ef4444';
  }

  _updateTyrePerformanceCard(worldState, playerCar) {
    if (!this.tyreCardEl) return;
    if (!playerCar) {
      this._setDisplay(this.tyreCardEl, 'none');
      return;
    }
    this._setDisplay(this.tyreCardEl, 'flex');

    const aero = playerCar.aeroTire || {};
    const avgHealth = Math.max(0, Math.min(1, aero.tireHealth ?? 1));
    const wh = aero.wheelHealth || {
      fl: avgHealth,
      fr: avgHealth,
      rl: avgHealth,
      rr: avgHealth,
    };
    const avgTemp = aero.tireTempC ?? 76;
    const wt = aero.wheelTempC || {
      fl: avgTemp,
      fr: avgTemp,
      rl: avgTemp,
      rr: avgTemp,
    };

    const surname = extractDriverSurname(playerCar.driverName, playerCar.code);
    this._setText(this.tyreDriverEl, surname);
    this._setStyle(this.tyreTeamBarEl, 'backgroundColor', playerCar.color || '#dc0000');

    for (let kIdx = 0; kIdx < TYRE_KEYS.length; kIdx++) {
      const key = TYRE_KEYS[kIdx];
      const h = Math.max(0, Math.min(1, wh[key] ?? avgHealth));
      const pct = Math.round(h * 100);
      const col = this._getTyrePerformanceColor(h);
      this._setText(this.tyrePctEls[key], `${pct}%`);
      this._setStyle(this.tyrePctEls[key], 'color', h < 0.30 ? '#fca5a5' : '#f8fafc');
      this._setText(this.tyreTempEls[key], `${Math.round(wt[key] ?? avgTemp)}°`);
      this._setAttr(this.tyreSvgEls[key], 'fill', col);
    }

    const compId = TIRE_COMPOUNDS[aero.compound] ? aero.compound : 'M';
    const compSpec = TIRE_COMPOUNDS[compId] || TIRE_COMPOUNDS.M;
    this._setText(this.tyreCompBadgeEl, compId);
    this._setClass(this.tyreCompBadgeEl, `compound-${compId.toLowerCase()}`);
    this._setText(this.tyreCompNameEl, compSpec.name.toUpperCase());

    const completedLaps = playerCar.timing?.completedLaps ?? 0;
    const stintLaps = Math.max(0, completedLaps - (aero.stintStartLap ?? 0));
    this._setText(this.tyreStintLapsEl, stintLaps === 1 ? '1 LAP' : `${stintLaps} LAPS`);

    if (this.tyreDegBadgeEl) {
      const gPct = Math.round((aero.grainingLevel ?? 0) * 100);
      const bPct = Math.round((aero.blisteringLevel ?? 0) * 100);
      if (bPct >= 10 && bPct >= gPct) {
        this._setText(this.tyreDegBadgeEl, `BLS ${bPct}%`);
        this._setClass(this.tyreDegBadgeEl, 'is-blistering');
      } else if (gPct >= 10) {
        this._setText(this.tyreDegBadgeEl, `GRN ${gPct}%`);
        this._setClass(this.tyreDegBadgeEl, 'is-graining');
      } else {
        this._setText(this.tyreDegBadgeEl, '');
        this._setClass(this.tyreDegBadgeEl, '');
      }
    }
  }

  _updateRacePitHud(worldState, playerCar, sessionMode) {
    const hasPitLane = Boolean(worldState?.trackSurface?.pitLane);
    const showPitWidget =
      hasPitLane &&
      (sessionMode === 'race' || sessionMode === 'practice' || sessionMode === 'qualifying') &&
      !playerCar.raceFinished;

    if (this.racePitWidgetEl) {
      if (this._hudEditorActive) {
        // Durante l'editing, la visibilità e la posizione sono gestite da applyCustomHudLayoutNow().
      } else if (this._hudLayoutId === 'custom') {
        const allowPitCustom = this.isCustomWidgetEnabled('pit_strategy');
        this._setDisplay(this.racePitWidgetEl, showPitWidget && allowPitCustom ? 'flex' : 'none');
      } else {
        this._setDisplay(this.racePitWidgetEl, showPitWidget ? 'flex' : 'none');
      }
    }

    if (showPitWidget) {
      const pitKey = formatKeyCodeLabel(this._keybindings.pitRequest);
      const compKey = formatKeyCodeLabel(this._keybindings.cyclePitCompound);
      const isQuali = sessionMode === 'qualifying';
      const inBoxNow =
        playerCar.pitState === 'IN_GARAGE' || playerCar.pitState === 'IN_PIT_BOX';
      const requested = Boolean(playerCar.pitStopRequested);

      if (this.boxRequestBtnEl) {
        this._setDisplay(this.boxRequestBtnEl, isQuali ? 'none' : 'inline-flex');
        this._setText(
          this.boxRequestBtnEl,
          requested ? `BOX ATTIVO [${pitKey}]` : `BOX [${pitKey}]`
        );
        this._setClass(this.boxRequestBtnEl, requested ? 'is-active' : '');
      }

      if (this.pitCompLabelEl) {
        this._setText(
          this.pitCompLabelEl,
          inBoxNow ? `GOMME [${compKey}]` : `PIT [${compKey}]`
        );
      }

      const activeSelectComp = inBoxNow
        ? playerCar.aeroTire?.compound || playerCar.nextPitCompound || 'M'
        : playerCar.nextPitCompound || playerCar.aeroTire?.compound || 'M';
      for (let i = 0; i < this.nextCompoundBtns.length; i++) {
        const btn = this.nextCompoundBtns[i];
        const isSel = btn.dataset.nextCompound === activeSelectComp;
        this._setClass(btn, isSel ? 'hud-pit-comp-btn is-selected' : 'hud-pit-comp-btn');
      }

      if (this.pitCompToastEl) {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const showToast = now < this._pitToastUntil && Boolean(this._pitToastText);
        if (showToast) {
          this._setDisplay(this.pitCompToastEl, 'block');
          this._setText(this.pitCompToastEl, this._pitToastText);
        } else if (requested && !isQuali) {
          const nextSpec = TIRE_COMPOUNDS[activeSelectComp] || TIRE_COMPOUNDS.M;
          this._setDisplay(this.pitCompToastEl, 'block');
          this._setText(
            this.pitCompToastEl,
            `BOX PRENOTATO • MONTA ${nextSpec.name.toUpperCase()} (${nextSpec.id})`
          );
        } else {
          this._setDisplay(this.pitCompToastEl, 'none');
        }
      }
    } else if (this.pitCompToastEl) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now < this._pitToastUntil && Boolean(this._pitToastText)) {
        this._setDisplay(this.pitCompToastEl, 'block');
        this._setText(this.pitCompToastEl, this._pitToastText);
      } else {
        this._setDisplay(this.pitCompToastEl, 'none');
      }
    }

    if (this.pitStopTimerEl) {
      const isStopping = playerCar.pitState === 'PIT_STOPPING';
      this._setDisplay(this.pitStopTimerEl, isStopping ? 'flex' : 'none');
      if (isStopping) {
        const vis = computePitStopVisualState(playerCar);
        this._setText(this.pitStopClockEl, `${vis.elapsed.toFixed(1)}s`);
        const phaseLabel =
          vis.elapsed >= vis.duration
            ? 'CONTROLLO UNSAFE RELEASE'
            : vis.phase === 1
              ? (vis.usesAirJacks ? 'SOLLEVAMENTO AIR-JACK' : 'SOLLEVAMENTO MARTINETTI')
              : vis.phase === 2
                ? (vis.swapped ? 'SERRAGGIO RUOTE NUOVE' : 'SOSTITUZIONE 4 GOMME')
                : (vis.usesAirJacks ? 'ABBASSAMENTO AIR-JACK' : 'ABBASSAMENTO & RILASCIO');
        this._setText(this.pitStopPhaseEl, phaseLabel);
        this._setText(this.pitStopCompoundEl, `${vis.oldCompound} → ${vis.newCompound}`);
      }
    }
  }

  _updateAdvancedPhysics(carState, weatherId, skyPresetId = null) {
    if (this.weatherBadgeEl) {
      const wProps = WEATHER_CONFIG[weatherId] || WEATHER_CONFIG.dry;
      const preset = skyPresetId ? getSkyPresetById(skyPresetId) : this._activeSkyPreset;
      const badgeText =
        preset?.label ||
        this._activeSkyLabel ||
        (weatherId === 'rain' ? 'Pioggia' : wProps.label);
      const badgeTheme = preset?.badgeTheme || weatherId;
      this._setText(this.weatherBadgeEl, badgeText);
      this._setClass(this.weatherBadgeEl, `weather-badge weather-${badgeTheme}`);
    }

    const aero = carState.aeroTire;
    if (!aero) return;

    if (this.downforceValueEl) {
      this._setText(this.downforceValueEl, `${aero.downforceKg} kg`);
    }

    if (this.tireHealthValueEl && this.tireBarFillEl) {
      const pct = Math.round(aero.tireHealth * 100);
      const clampedRatio = Math.max(0, Math.min(1, aero.tireHealth));
      const scaleX = (Math.round(clampedRatio * 100) / 100).toFixed(2);
      this._setText(this.tireHealthValueEl, `${pct}%`);
      this._setStyle(this.tireBarFillEl, 'transform', `scaleX(${scaleX})`);
      this._setStyle(
        this.tireBarFillEl,
        'backgroundColor',
        pct > 65 ? '#22c55e' : pct > 30 ? '#f59e0b' : '#ef4444'
      );
    }

    const compId = TIRE_COMPOUNDS[aero.compound] ? aero.compound : 'M';
    const compSpec = TIRE_COMPOUNDS[compId] || TIRE_COMPOUNDS.M;
    if (this.tireCompoundBadgeEl) {
      this._setText(this.tireCompoundBadgeEl, compId);
      this._setClass(
        this.tireCompoundBadgeEl,
        `hud-tire-compound-badge compound-${compId.toLowerCase()}`
      );
    }
    if (this.tireTempEl) {
      const tempC = Math.round(aero.tireTempC ?? 92);
      this._setText(this.tireTempEl, `${tempC}°C`);
      const tempCls =
        tempC < compSpec.optTempMin - 4
          ? 'hud-tire-temp is-cold'
          : tempC > compSpec.optTempMax + 10
            ? 'hud-tire-temp is-overheat'
            : tempC > compSpec.optTempMax + 3
              ? 'hud-tire-temp is-hot'
              : 'hud-tire-temp';
      this._setClass(this.tireTempEl, tempCls);
    }
    if (this.grainingChipEl) {
      const gPct = Math.round((aero.grainingLevel ?? 0) * 100);
      if (gPct >= 8) {
        this._setText(this.grainingChipEl, `GRN ${gPct}%`);
        this._setClass(this.grainingChipEl, 'hud-tire-deg-chip is-graining');
      } else {
        this._setClass(this.grainingChipEl, 'hud-tire-deg-chip is-graining is-hidden');
      }
    }
    if (this.blisteringChipEl) {
      const bPct = Math.round((aero.blisteringLevel ?? 0) * 100);
      if (bPct >= 8) {
        this._setText(this.blisteringChipEl, `BLS ${bPct}%`);
        this._setClass(this.blisteringChipEl, 'hud-tire-deg-chip is-blistering');
      } else {
        this._setClass(this.blisteringChipEl, 'hud-tire-deg-chip is-blistering is-hidden');
      }
    }

    if (this.lockupAlertEl) {
      if (aero.wheelLockup) {
        this._setText(this.lockupAlertEl, 'BLOCCAGGIO!');
        this._setClass(this.lockupAlertEl, 'physics-alert alert-lockup');
      } else if (aero.highSpeedBraking) {
        this._setText(this.lockupAlertEl, 'STACCATA AL LIMITE');
        this._setClass(this.lockupAlertEl, 'physics-alert alert-braking');
      } else {
        this._setText(this.lockupAlertEl, 'GRIP OK');
        this._setClass(this.lockupAlertEl, 'physics-alert alert-ok');
      }
    }
  }
}

/**
 * Entry point principale del Gioco F1 3D (Step 11).
 * Integra Selettore Circuiti F1 2026 (Australia, Cina, Giappone, Monza),
 * Showroom Garage 3D, Multigiocatore Online PeerJS + BroadcastChannel
 * con codice stanza e voto unanime per lo skip delle qualifiche, Carriera,
 * Qualifiche Q1/Q2/Q3, Track Limits, Prove Libere e Gara da 10 Giri.
 */

import { LOCAL_PLAYER_ID, TIRE_COMPOUNDS } from './config/constants.js';
import { loadKeybindings } from './config/keybindings.js';
import {
  PHYSICS_TOGGLE_DEFS,
  loadPhysicsSettings,
  normalizePhysicsSettings,
} from './config/physicsSettings.js';
import {
  CAREER_RACE_LAPS,
  RACE_TOTAL_LAPS,
  getCareerWeekendPreset,
} from './config/f1_2026_data.js';
import { WorldState } from './core/WorldState.js';
import { GameLoop } from './core/GameLoop.js';
import { installDebugBridge } from './core/DebugBridge.js';
import { InputManager } from './input/InputManager.js';
import { getTrackById } from './tracks/calendar2026/index.js';
import { SceneManager } from './rendering/SceneManager.js';
import { loadRealRacelineData } from './ai/RealRacelineLoader.js';
import { initGraphicsDebugPane } from './rendering/GraphicsDebugPane.js';
import { loadDefaultCameraMode, loadHaloColumnMode } from './rendering/CameraController.js';
import { loadSavedHudLayout } from './config/hudLayouts.js';
import { loadDynamicRacingLineMode } from './rendering/DynamicRacingLine.js';
import { loadSavedGraphicsQuality } from './rendering/GraphicsQualityConfig.js';
import { getSkyPresetById, loadSavedSkyPresetOption } from './rendering/SkyPresets.js';
import { TrackMapHud } from './ui/TrackMapHud.js';
import { PitLaneMapHud } from './ui/PitLaneMapHud.js';
import { WindMapHud } from './ui/WindMapHud.js';
import { formatWindCardinal, loadSavedWindConfig } from './physics/WindSystem.js';
import { LoadingScreenManager } from './ui/LoadingScreenManager.js';
import { HudOverlay } from './ui/HudOverlay.js';
import { HudEditorOverlay } from './ui/HudEditorOverlay.js';
import { buildLiveHudSnapshot } from './ui/CustomHudWidgets.js';
import { MenuManager } from './ui/MenuManager.js';
import { ModalManager } from './ui/ModalManager.js';
import {
  getCareerCurrentTrack,
  loadCareerState,
  recordCareerRaceResult,
} from './career/CareerStorage.js';
import {
  getActiveAccount,
  initAccountSystem,
  recordPersonalSessionStats,
  runFullLocalDataResetIfNeeded,
} from './career/AccountStorage.js';
import { CloudSyncService } from './cloud/CloudSyncService.js';
import { LapTelemetryRecorder } from './telemetry/LapTelemetryRecorder.js';
import { LiveDeltaTracker } from './telemetry/LiveDeltaTracker.js';
import { runGlobalTimesWipeExceptMelbourneWrIfNeeded } from './career/TrackRecordsStorage.js';
import { TelemetryAndCloudController } from './ui/TelemetryAndCloudController.js';
import { RoomManager } from './network/RoomManager.js';
import { preloadCategoryCarModels } from './cars/CarModel3D.js';
import {
  getCategoryForTemplateKey,
  getTemplateKeyForTeamAndVariant,
} from './config/classic_cars_data.js';
import { ProceduralAudioEngine } from './audio/ProceduralAudioEngine.js';

function initGame() {
  const canvas = document.getElementById('game-canvas');
  const trackMapCanvas = document.getElementById('track-map-canvas');
  const pitMapCanvas = document.getElementById('pit-map-canvas');
  const pitMapContainer = document.getElementById('pit-map-container');
  const windMapContainer = document.getElementById('wind-map-container');
  const windMapCanvas = document.getElementById('hud-wind-map-canvas');
  const hudWindToggleBtn = document.getElementById('hud-wind-map-toggle-btn');
  const hudWindCloseBtn = document.getElementById('hud-wind-map-close-btn');
  const hudWindPillEl = document.getElementById('hud-wind-pill');
  const hudWindSummaryBadgeEl = document.getElementById('hud-wind-summary-badge');
  const hudWindCarReadoutEl = document.getElementById('hud-wind-car-readout');
  const hudWindAlertPillEl = document.getElementById('hud-wind-alert-pill');
  const restartBtn = document.getElementById('restart-race-btn');
  const finishOpenMenuBtn = document.getElementById('finish-open-menu-btn');
  const hudSkipStageBtn = document.getElementById('hud-skip-stage-btn');
  const hudSkipQualiBtn = document.getElementById('hud-skip-quali-btn');
  const hudExitPitBtn = document.getElementById('hud-exit-pit-btn');
  const hudQuickPitReturnBtn = document.getElementById('hud-quick-pit-return-btn');
  const hudResetTrackBtn = document.getElementById('hud-reset-track-btn');
  const hudBoxRequestBtn = document.getElementById('hud-box-request-btn');
  const hudCycleLayoutBtn = document.getElementById('hud-cycle-layout-btn');
  const hudNextCompoundBtns = [...document.querySelectorAll('[data-next-compound]')];
  const qualiNextBtn = document.getElementById('quali-next-btn');
  const qualiSkipToRaceBtn = document.getElementById('quali-skip-to-race-btn');
  const pauseModalEl = document.getElementById('pause-modal');
  const pauseMetaTrackEl = document.getElementById('pause-meta-track');
  const pauseMetaModeEl = document.getElementById('pause-meta-mode');
  const pauseMetaWeatherEl = document.getElementById('pause-meta-weather');
  const pauseMetaDifficultyEl = document.getElementById('pause-meta-difficulty');
  const pauseResumeBtn = document.getElementById('pause-resume-btn');
  const pauseRestartBtn = document.getElementById('pause-restart-btn');
  const pauseSettingsBtn = document.getElementById('pause-settings-btn');
  const pauseHudEditorBtn = document.getElementById('pause-hud-editor-btn');
  const pauseMenuBtn = document.getElementById('pause-menu-btn');
  const pitCompModalEl = document.getElementById('pit-compound-select-modal');
  const pitCompTitleEl = document.getElementById('pit-comp-modal-title');
  const pitCompSessionPillEl = document.getElementById('pit-comp-session-pill');
  const pitCompWeatherBannerEl = document.getElementById('pit-comp-weather-banner');
  const pitCompWeatherLabelEl = document.getElementById('pit-comp-weather-label');
  const pitCompRecPillEl = document.getElementById('pit-comp-rec-pill');
  const pitCompCardBtns = [...document.querySelectorAll('[data-box-compound]')];
  const pitCompConfirmBtn = document.getElementById('pit-comp-confirm-btn');
  let selectedBoxCompound = 'M';
  let lastGridCompoundPromptedKey = '';

  // 0. Reset totale one-shot dei dati locali del browser (senza toccare Supabase remoto)
  runFullLocalDataResetIfNeeded();
  // 1. Inizializza Sistema Account Personali + Purge legacy + Carriera persistente
  initAccountSystem();
  let careerState = loadCareerState();
  let activeTrack = getCareerCurrentTrack(careerState);
  let menuManager = null;
  let hudOverlay = null;
  let trackMapHud = null;
  let pitLaneMapHud = null;
  const loadingScreen = new LoadingScreenManager();

  // 1. Stato puro della simulazione & gestore input con comandi personalizzabili
  const initialKeybindings = loadKeybindings();
  const worldState = new WorldState(activeTrack);
  worldState.setWindConfig(loadSavedWindConfig());
  const inputManager = new InputManager(window, initialKeybindings);
  const modalManager = new ModalManager(window);
  const audioEngine = new ProceduralAudioEngine(window);

  // 2. Scena 3D (con preset qualità grafica unificata, cielo 2K Pure Skies e visuale predefinita salvata)
  const initialGraphicsQuality = loadSavedGraphicsQuality();
  const initialSkyPreset = loadSavedSkyPresetOption();
  const initialCameraMode = loadDefaultCameraMode();
  const initialHudLayout = loadSavedHudLayout();
  const initialRacingLineMode = loadDynamicRacingLineMode();
  const initialHaloColumnMode = loadHaloColumnMode();
  const sceneManager = new SceneManager(canvas, activeTrack, {
    graphicsQuality: initialGraphicsQuality,
    skyPreset: initialSkyPreset,
    defaultCameraMode: initialCameraMode,
    haloColumnMode: initialHaloColumnMode,
    hudLayout: initialHudLayout,
    racingLineMode: initialRacingLineMode,
  });
  initGraphicsDebugPane(sceneManager);

  if (canvas) {
    canvas.addEventListener('pointerdown', () => {
      if (
        document.activeElement &&
        document.activeElement !== document.body &&
        typeof document.activeElement.blur === 'function'
      ) {
        document.activeElement.blur();
      }
    });
  }

  const applyTrackPreview = (trackId) => {
    const nextTrack = getTrackById(trackId);
    if (!nextTrack) return activeTrack;
    activeTrack = nextTrack;
    sceneManager.setTrackPreview(activeTrack);
    return activeTrack;
  };

  const applyActiveTrack = (trackId) => {
    const nextTrack = getTrackById(trackId);
    if (!nextTrack) return activeTrack;
    if (
      activeTrack?.id === nextTrack.id &&
      worldState.trackData?.id === nextTrack.id &&
      sceneManager.trackData?.id === nextTrack.id &&
      !sceneManager._isTrackPreview
    ) {
      return activeTrack;
    }
    activeTrack = nextTrack;
    worldState.setTrack(activeTrack);
    sceneManager.setTrack(activeTrack, { trackSurface: worldState.trackSurface });
    if (hudOverlay) {
      hudOverlay.setTrackName(`${activeTrack.name} — ${activeTrack.country}`);
    }
    if (trackMapHud) {
      trackMapHud.setTrackSurface(worldState.trackSurface);
    }
    if (pitLaneMapHud) {
      pitLaneMapHud.setTrackSurface(worldState.trackSurface);
    }
    if (hudWindMap) {
      hudWindMap.setTrackSurface(worldState.trackSurface);
    }
    return activeTrack;
  };

  const formatLoadingModeLabel = (cfg, isMultiplayer = false) => {
    if (cfg?.isCareer && !isMultiplayer) {
      const roundNum = Number.isFinite(Number(cfg.careerRoundIndex))
        ? Number(cfg.careerRoundIndex) + 1
        : (careerState.currentRoundIndex ?? 0) + 1;
      const preset = getCareerWeekendPreset(cfg.careerPresetId || careerState.weekendPresetId);
      const roundTag = `CARRIERA R${String(roundNum).padStart(2, '0')} • ${preset.shortLabel.toUpperCase()} • `;
      if (cfg?.mode === 'qualifying') return `${roundTag}QUALIFICHE Q1–Q3`;
      return `${roundTag}GARA ${preset.raceLaps} GIRI`;
    }
    const prefix = isMultiplayer ? 'MULTIPLAYER • ' : cfg?.isCareer ? 'CARRIERA • ' : '';
    if (cfg?.mode === 'qualifying') return `${prefix}QUALIFICHE Q1–Q3`;
    if (cfg?.mode === 'practice') return `${prefix}PROVE LIBERE`;
    const laps = cfg?.raceLaps ?? cfg?.lapLimit ?? (cfg?.isCareer ? CAREER_RACE_LAPS : RACE_TOTAL_LAPS);
    return `${prefix}GARA ${laps} GIRI`;
  };

  const clearAllBlockingModals = () => {
    const ids = [
      'pause-modal',
      'pit-compound-select-modal',
      'gp-multiplayer-popup',
      'gp-settings-popup',
      'gp-customize-subcard',
      'career-season-modal',
      'career-reset-confirm-modal',
      'account-onboarding-modal',
      'race-finish-modal',
      'qualifying-modal',
      'session-telemetry-modal',
      'global-lap-telemetry-modal',
      'telemetry-picker-modal',
    ];
    for (const id of ids) {
      modalManager.syncVisibility(id, false);
    }
    if (
      typeof document !== 'undefined' &&
      document.activeElement &&
      document.activeElement !== document.body &&
      typeof document.activeElement.blur === 'function'
    ) {
      document.activeElement.blur();
    }
  };

  // 3. Gestore Multigiocatore P2P (PeerJS + BroadcastChannel)
  const roomManager = new RoomManager({
    onRosterChange: () => {
      if (menuManager) menuManager.updateMultiplayerUI();
    },
    onStatusChange: (msg, role, code) => {
      if (menuManager) menuManager.updateMultiplayerStatus(msg);
      if (hudOverlay) hudOverlay.setRoomInfo(code, role);
    },
    onSessionStart: (sessionConfig, snapshot) => {
      if (!menuManager) return;
      const incomingTrackId = snapshot?.trackId || sessionConfig?.trackId || activeTrack.id;
      const targetTrack = getTrackById(incomingTrackId);
      const skyId = snapshot?.skyPresetId || sessionConfig?.skyPresetId || menuManager.state.skyPreset;
      loadingScreen.runTransition({
        trackData: targetTrack,
        modeLabel: formatLoadingModeLabel(sessionConfig, true),
        skyPresetId: skyId,
        renderer: sceneManager.renderer,
        prepareFn: () => {
          if (incomingTrackId && incomingTrackId !== activeTrack.id) {
            applyActiveTrack(incomingTrackId);
          }
          menuManager.hasActiveSession = true;
          menuManager.activeTab = 'home';
          menuManager.close({ instant: true });
          clearAllBlockingModals();
          hudOverlay.hideRaceFinish();
          hudOverlay.hideQualifyingModal();
          hudOverlay.resetTrackRecordTracking(incomingTrackId || activeTrack.id);
          hudOverlay.setRoomInfo(roomManager.roomCode, roomManager.role);
          const mpCamMode = sceneManager.setCameraMode(
            menuManager?.state?.defaultCameraMode || loadDefaultCameraMode()
          );
          hudOverlay.setCameraMode(mpCamMode);
          inputManager.reset();
          if (snapshot) {
            worldState.applySnapshot(snapshot);
          } else if (sessionConfig) {
            worldState.startSession(sessionConfig, roomManager.getLocalCarId());
          }
        },
        compileFn: () => sceneManager.compileSceneShaders(),
      }).catch((err) => {
        console.error('[Main] Transizione caricamento MP fallita:', err);
        loadingScreen.hideImmediate();
      });
    },
    onSnapshot: (snapshot) => {
      if (roomManager.isClient() && snapshot) {
        const incomingTrackId = snapshot.trackId || snapshot.sessionConfig?.trackId;
        if (incomingTrackId && incomingTrackId !== activeTrack.id) {
          applyActiveTrack(incomingTrackId);
        }
        worldState.applySnapshot(snapshot);
        lapRecorder?.sampleFromWorldState(worldState, roomManager.getLocalCarId());
        liveDeltaTracker?.updatePlayerDelta(
          worldState,
          roomManager.getLocalCarId(),
          hudOverlay?.getDeltaReferenceMode?.()
        );
      }
    },
    onRemoteSkipVote: (carId, action) => {
      if (!roomManager.isHost()) return;
      const voteRes = worldState.registerQualifyingSkipVote(carId, action);
      if (voteRes.executed && !worldState.qualifyingState) {
        roomManager.broadcastSessionStart(worldState.sessionConfig, worldState.getSnapshot());
      } else {
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      }
    },
    onRemotePlayerAction: (carId, action, payload = {}) => {
      if (!roomManager.isHost() || !carId) return;
      if (action === 'request_pit_exit') {
        worldState.requestPlayerPitExit(carId);
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      } else if (action === 'quick_pit_return') {
        worldState.quickReturnToPitEntry(carId);
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      } else if (action === 'toggle_pit_request') {
        worldState.togglePlayerPitStopRequest(carId);
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      } else if (action === 'cycle_pit_compound') {
        worldState.cyclePlayerNextPitCompound(carId);
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      } else if (action === 'reset_to_track') {
        worldState.resetCarToTrack(carId);
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      } else if (action === 'flying_lap') {
        worldState.teleportCarToFlyingLap(carId);
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      } else if (action === 'set_pit_compound' && payload?.compound) {
        worldState.setPlayerNextPitCompound(carId, payload.compound);
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      }
    },
    onClientLeft: (carId) => {
      if (!roomManager.isHost()) return;
      if (worldState.handleRemotePlayerDisconnect(carId)) {
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      }
    },
  });

  let telemetryController = null;
  const cloudSync = new CloudSyncService({
    onStatusChange: () => {
      telemetryController?.refreshCloudStatusUI();
    },
    onAccountHydrated: () => {
      modalManager.syncVisibility('account-onboarding-modal', false);
      menuManager?.reloadActiveAccountFromCloud?.();
      telemetryController?.refreshCloudStatusUI();
    },
    onWorldRecordsChanged: () => {
      telemetryController?.refreshAllWorldRecords({ forceRefresh: true });
    },
  });

  let liveDeltaTracker = null;
  const lapRecorder = new LapTelemetryRecorder({
    sampleEveryTicks: 3, // 20 Hz
    onLapRecorded: (lap) => {
      telemetryController?.updateSessionLapCountBadge();
      if (lap?.valid) {
        liveDeltaTracker?.recordCompletedLap(lap);
        cloudSync.submitGlobalLapRecord(lap);
      }
    },
  });
  liveDeltaTracker = new LiveDeltaTracker({
    cloudSync,
    lapRecorder,
    referenceMode: 'personal',
  });

  hudOverlay = new HudOverlay({
    modalManager,
    keybindings: initialKeybindings,
    hudLayoutId: initialHudLayout,
    onTrackRecordUpdated: () => {
      if (menuManager) menuManager.refreshTrackRecords();
      cloudSync.scheduleSync();
    },
    onFinishModalClose: () => {
      inputManager.reset();
      cloudSync.syncNow();
      menuManager?.open();
    },
    onQualiModalClose: () => {
      inputManager.reset();
      cloudSync.syncNow();
      menuManager?.open();
    },
    onCareerRaceFinished: (ws, playerCar) => {
      const myId = roomManager.getLocalCarId();
      const fastestLap = ws.sessionTiming?.overallBestCarId === myId;
      const polePosition = Boolean(ws.sessionConfig?.qualifiedPole);
      const gridPosition = Number.isFinite(Number(ws.sessionConfig?.playerGridPosition))
        ? Number(ws.sessionConfig.playerGridPosition)
        : Number.isFinite(Number(playerCar.gridPosition))
          ? Number(playerCar.gridPosition)
          : (ws.sessionConfig?.playerGridIndex ?? 0) + 1;
      const result = recordCareerRaceResult(careerState, {
        position: playerCar.racePosition,
        gridPosition,
        difficultyId: ws.difficultyId,
        physicsSettings: ws.physicsSettings,
        fastestLap,
        polePosition,
        standings: ws.raceState?.standings || [],
        playerDriverId: playerCar.driverId,
        presetId: ws.sessionConfig?.careerPresetId || careerState.weekendPresetId,
        raceLaps: ws.raceState?.totalLaps ?? ws.sessionConfig?.raceLaps,
      });
      careerState = result.state;
      sceneManager.setTrophyMuseumCareerData(careerState);
      if (menuManager) {
        menuManager.setCareerState(careerState);
      }
      return { ...result, careerState };
    },
    onSessionRaceFinished: (ws, playerCar) => {
      if (ws.raceState?.mode === 'race') {
        const pos = Number(playerCar?.racePosition || 22);
        recordPersonalSessionStats({
          won: pos === 1,
          podium: pos <= 3,
          isMultiplayer: roomManager.isActive(),
          lapsCompleted: ws.raceState?.totalLaps ?? 0,
        });
        menuManager?._syncUI?.();
      }
    },
  });
  hudOverlay.setTrackName(`${activeTrack.name} — ${activeTrack.country}`);
  hudOverlay.setCameraMode(sceneManager.getCameraMode());

  trackMapHud = trackMapCanvas
    ? new TrackMapHud(trackMapCanvas, worldState.trackSurface, { size: 220, padding: 20 })
    : null;

  pitLaneMapHud = pitMapCanvas
    ? new PitLaneMapHud(pitMapCanvas, pitMapContainer, worldState.trackSurface, {
        width: 148,
        height: 220,
      })
    : null;

  const hudWindMap = windMapCanvas
    ? new WindMapHud(windMapCanvas, { width: 220, height: 176, padding: 18, compact: true })
    : null;
  if (hudWindMap && worldState.trackSurface) {
    hudWindMap.setTrackSurface(worldState.trackSurface);
  }
  const WIND_MAP_VIS_KEY = 'f1_2026_wind_map_visible_v1';
  let windMapVisible = false;
  try {
    windMapVisible = localStorage.getItem(WIND_MAP_VIS_KEY) === '1';
  } catch {
    windMapVisible = false;
  }
  const setWindMapVisible = (visible, persist = true) => {
    windMapVisible = Boolean(visible);
    if (windMapContainer) {
      windMapContainer.style.display = windMapVisible ? 'flex' : 'none';
      windMapContainer.setAttribute('aria-hidden', windMapVisible ? 'false' : 'true');
    }
    if (hudWindToggleBtn) {
      hudWindToggleBtn.classList.toggle('is-active', windMapVisible);
      hudWindToggleBtn.setAttribute('aria-pressed', windMapVisible ? 'true' : 'false');
    }
    if (persist) {
      try {
        localStorage.setItem(WIND_MAP_VIS_KEY, windMapVisible ? '1' : '0');
      } catch {
        // ignore storage quota
      }
    }
  };
  setWindMapVisible(windMapVisible, false);
  if (hudWindToggleBtn) {
    hudWindToggleBtn.addEventListener('click', () => {
      hudWindToggleBtn.blur?.();
      setWindMapVisible(!windMapVisible);
    });
  }
  if (hudWindCloseBtn) {
    hudWindCloseBtn.addEventListener('click', () => {
      hudWindCloseBtn.blur?.();
      setWindMapVisible(false);
    });
  }
  if (hudWindPillEl) {
    hudWindPillEl.addEventListener('click', () => {
      setWindMapVisible(!windMapVisible);
    });
  }

  const startConfiguredSession = (config) => {
    if (config?.trackId) {
      applyActiveTrack(config.trackId);
    }
    clearAllBlockingModals();
    lastGridCompoundPromptedKey = '';
    hudOverlay.resetDismissedModals();
    hudOverlay.hideRaceFinish();
    hudOverlay.hideQualifyingModal();
    hudOverlay.resetTrackRecordTracking(config?.trackId || activeTrack.id);
    hudOverlay.setRoomInfo(roomManager.roomCode, roomManager.role);
    const defaultCam = sceneManager.setCameraMode(
      menuManager?.state?.defaultCameraMode || loadDefaultCameraMode()
    );
    hudOverlay.setCameraMode(defaultCam);
    inputManager.reset();
    worldState.startSession(config, LOCAL_PLAYER_ID);
    if (config?.withBots !== false && config?.mode !== 'practice' && !config?.isCareer) {
      const cat = getCategoryForTemplateKey(
        getTemplateKeyForTeamAndVariant(config?.playerTeamId || 'ferrari', config?.playerModelVariant || null)
      );
      if (cat === 'wec' || cat === 'gt3') {
        preloadCategoryCarModels(cat).catch(() => {});
      }
    }
    const activeAcc = getActiveAccount();
    const st = cloudSync.getStatus();
    lapRecorder.resetSession({
      trackId: worldState.trackData?.id || activeTrack.id,
      trackName: worldState.trackData?.name || activeTrack.name,
      trackLengthM: Math.round(worldState.trackSurface?.totalLength || activeTrack.officialLength || 5000),
      sectorSplits: worldState.sessionTiming?.sectorSplits || [0.3333, 0.6666, 1],
      driverName: activeAcc?.name || config?.playerName || 'Pilota F1',
      driverCode: activeAcc?.code || 'PIL',
      username: st.username || activeAcc?.username || '',
    });
    const localPlayerCar = worldState.getCar(LOCAL_PLAYER_ID);
    liveDeltaTracker.setReferenceMode(hudOverlay.getDeltaReferenceMode());
    liveDeltaTracker.setSessionContext({
      trackId: worldState.trackData?.id || activeTrack.id,
      physicsClassId: localPlayerCar?.physicsClassId || 'f1_modern',
    });
    telemetryController?.updateSessionLapCountBadge();
  };

  const applySelectedBoxCompound = (compoundId) => {
    const safeComp = TIRE_COMPOUNDS[compoundId] ? compoundId : 'M';
    selectedBoxCompound = safeComp;
    pitCompCardBtns.forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.boxCompound === safeComp);
    });
    if (roomManager.isClient()) return;
    const carId = roomManager.getLocalCarId();
    const playerCar = worldState.getCar(carId);
    if (!playerCar) return;
    worldState.fitCarFreshTires(carId, safeComp);
    const totalLaps = worldState.raceState?.totalLaps ?? 10;
    const nextDefault =
      worldState.weather === 'rain'
        ? 'W'
        : safeComp === 'S'
          ? 'M'
          : safeComp === 'H'
            ? 'M'
            : totalLaps >= 8
              ? 'H'
              : 'S';
    playerCar.nextPitCompound = nextDefault;
    if (roomManager.isHost()) {
      roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
    }
  };

  const openPreSessionCompoundModal = () => {
    if (!pitCompModalEl || menuManager?.isOpen || roomManager.isActive()) return;
    const carId = roomManager.getLocalCarId();
    const playerCar = worldState.getCar(carId);
    if (!playerCar) return;

    const isRain = worldState.weather === 'rain';
    const skyPreset = worldState.skyPresetId
      ? getSkyPresetById(worldState.skyPresetId)
      : sceneManager.getResolvedSkyPreset?.(worldState);
    const mode = worldState.raceState?.mode || worldState.sessionConfig?.mode || 'practice';
    const inGarage = playerCar.pitState === 'IN_GARAGE' || mode === 'qualifying';
    const recommended = isRain ? 'W' : mode === 'qualifying' ? 'S' : 'M';
    const recSpec = TIRE_COMPOUNDS[recommended] || TIRE_COMPOUNDS.M;

    if (pitCompTitleEl) {
      pitCompTitleEl.textContent = inGarage
        ? 'Box Scuderia • Scelta Mescola Gomme'
        : mode === 'race'
          ? 'Griglia di Partenza • Scelta Mescola Gomme'
          : 'Pre-Sessione • Scelta Mescola Gomme';
    }
    if (pitCompSessionPillEl) {
      const trackShort = (activeTrack?.name || 'F1 2026').toUpperCase();
      const modeShort =
        mode === 'qualifying'
          ? `QUALIFICHE ${worldState.qualifyingState?.stageId || 'Q1'}`
          : mode === 'race'
            ? `GARA ${worldState.raceState?.totalLaps ?? RACE_TOTAL_LAPS} GIRI`
            : 'PROVE LIBERE';
      pitCompSessionPillEl.textContent = `${trackShort} • ${modeShort}`;
    }
    if (pitCompWeatherBannerEl) {
      pitCompWeatherBannerEl.classList.toggle('is-rain', isRain);
    }
    if (pitCompWeatherLabelEl) {
      const skyName = (skyPreset?.label || (isRain ? 'Pioggia' : 'Asciutto')).toUpperCase();
      const icon = isRain
        ? skyPreset?.id === 'heavy_rain'
          ? '⛈️'
          : '🌧️'
        : skyPreset?.isNight
          ? '🌙'
          : '☀️';
      const trackCond = isRain ? 'ASFALTO BAGNATO' : 'ASFALTO ASCIUTTO';
      pitCompWeatherLabelEl.textContent = `${icon} ${skyName} — ${trackCond}`;
    }
    if (pitCompRecPillEl) {
      pitCompRecPillEl.textContent = `INGEGNERE: CONSIGLIATA ${recSpec.name.toUpperCase()} (${recSpec.id})`;
    }
    if (pitCompConfirmBtn) {
      pitCompConfirmBtn.textContent = inGarage
        ? 'MONTA GOMME NEL BOX ▶'
        : 'MONTA GOMME & INIZIA ▶';
    }

    pitCompCardBtns.forEach((btn) => {
      btn.classList.toggle('is-recommended', btn.dataset.boxCompound === recommended);
    });

    applySelectedBoxCompound(recommended);
    inputManager.reset();
    modalManager.open('pit-compound-select-modal');
  };

  modalManager.register('pit-compound-select-modal', {
    element: pitCompModalEl,
    closeOnBackdrop: false,
    onClose: () => {
      inputManager.reset();
      if (roomManager.isHost()) {
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      }
    },
  });

  pitCompCardBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const comp = btn.dataset.boxCompound;
      if (comp) {
        applySelectedBoxCompound(comp);
      }
    });
  });

  if (pitCompConfirmBtn) {
    pitCompConfirmBtn.addEventListener('click', () => {
      modalManager.close('pit-compound-select-modal', 'confirm');
    });
  }

  const launchSessionWithLoading = (
    config,
    { closeMenuFn = null, isMultiplayer = false, onPrepared = null } = {}
  ) => {
    const targetTrack = getTrackById(config?.trackId || activeTrack.id);
    const skyId = config?.skyPresetId || menuManager?.state?.skyPreset || 'auto';
    loadingScreen.runTransition({
      trackData: targetTrack,
      modeLabel: formatLoadingModeLabel(config, isMultiplayer),
      skyPresetId: skyId,
      renderer: sceneManager.renderer,
      playerTeamId: config?.playerTeamId || menuManager?.state?.teamId || 'ferrari',
      prepareFn: () => {
        if (closeMenuFn) {
          closeMenuFn();
        } else if (menuManager?.isOpen) {
          menuManager.close({ instant: true });
        }
        startConfiguredSession(config);
        onPrepared?.();
      },
      compileFn: () => sceneManager.compileSceneShaders(),
      onAfterReveal: () => {
        if (!isMultiplayer && !roomManager.isActive()) {
          openPreSessionCompoundModal();
        }
      },
    }).catch((err) => {
      console.error('[Main] Transizione caricamento sessione fallita:', err);
      loadingScreen.hideImmediate();
    });
  };

  const syncPauseModalMeta = () => {
    if (pauseMetaTrackEl) {
      pauseMetaTrackEl.textContent = activeTrack?.name || 'Circuito F1';
    }
    if (pauseMetaModeEl) {
      if (worldState.qualifyingState) {
        const qStage = worldState.qualifyingState.stageId || 'Q1';
        if (worldState.sessionConfig?.isCareer) {
          const roundNum = Number.isFinite(Number(worldState.sessionConfig.careerRoundIndex))
            ? Number(worldState.sessionConfig.careerRoundIndex) + 1
            : (careerState.currentRoundIndex ?? 0) + 1;
          const preset = getCareerWeekendPreset(
            worldState.sessionConfig.careerPresetId || careerState.weekendPresetId
          );
          pauseMetaModeEl.textContent = `Carriera R${String(roundNum).padStart(2, '0')} • ${qStage} (${preset.shortLabel})`;
        } else {
          pauseMetaModeEl.textContent = `Qualifiche ${qStage}`;
        }
      } else if (worldState.sessionConfig?.mode === 'practice') {
        pauseMetaModeEl.textContent = 'Prove Libere';
      } else if (worldState.sessionConfig?.isCareer) {
        const preset = getCareerWeekendPreset(
          worldState.sessionConfig.careerPresetId || careerState.weekendPresetId
        );
        const laps =
          worldState.raceState?.totalLaps ??
          worldState.sessionConfig?.raceLaps ??
          preset.raceLaps;
        const roundNum = Number.isFinite(Number(worldState.sessionConfig.careerRoundIndex))
          ? Number(worldState.sessionConfig.careerRoundIndex) + 1
          : (careerState.currentRoundIndex ?? 0) + 1;
        pauseMetaModeEl.textContent = `Carriera R${String(roundNum).padStart(2, '0')} • Gara ${laps} Giri (${preset.shortLabel})`;
      } else {
        const laps =
          worldState.raceState?.totalLaps ??
          worldState.sessionConfig?.raceLaps ??
          worldState.sessionConfig?.lapLimit ??
          RACE_TOTAL_LAPS;
        pauseMetaModeEl.textContent = `Gara ${laps} Giri`;
      }
    }
    if (pauseMetaWeatherEl) {
      const activePreset = worldState.skyPresetId
        ? getSkyPresetById(worldState.skyPresetId)
        : sceneManager.getResolvedSkyPreset(worldState);
      pauseMetaWeatherEl.textContent =
        activePreset?.label || (worldState.weather === 'rain' ? 'Pioggia' : 'Asciutto');
    }
    if (pauseMetaDifficultyEl) {
      const ps = normalizePhysicsSettings(
        worldState.physicsSettings || menuManager?.state?.physicsSettings
      );
      const activeCount = PHYSICS_TOGGLE_DEFS.filter((d) => Boolean(ps[d.key])).length;
      pauseMetaDifficultyEl.textContent = `Fisica ${activeCount}/7 • IA ${ps.botAiLevel}%`;
    }
    if (pauseRestartBtn) {
      pauseRestartBtn.disabled = roomManager.isClient();
    }
  };

  const openPauseModal = () => {
    if (!pauseModalEl || menuManager?.isOpen) return;
    syncPauseModalMeta();
    telemetryController?.updateSessionLapCountBadge();
    inputManager.reset();
    modalManager.open('pause-modal');
  };

  modalManager.register('pause-modal', {
    element: pauseModalEl,
    onClose: () => {
      inputManager.reset();
    },
  });

  if (pauseResumeBtn) {
    pauseResumeBtn.addEventListener('click', () => {
      modalManager.close('pause-modal', 'resume');
    });
  }

  if (pauseRestartBtn) {
    pauseRestartBtn.addEventListener('click', () => {
      if (roomManager.isClient()) return;
      modalManager.close('pause-modal', 'restart');
      const baseCfg = worldState.sessionConfig?.isCareer
        ? menuManager.buildSessionConfig()
        : worldState.sessionConfig
          ? {
              ...worldState.sessionConfig,
              difficultyId: menuManager.state.difficultyId,
              physicsSettings: { ...menuManager.state.physicsSettings },
              weather: menuManager.state.weather,
              skyPresetId:
                worldState.sessionConfig.requestedSkyPresetId || menuManager.state.skyPreset,
            }
          : menuManager.buildSessionConfig();
      startConfiguredSession(baseCfg);
      if (roomManager.isHost()) {
        roomManager.broadcastSessionStart(worldState.sessionConfig, worldState.getSnapshot());
      }
      openPreSessionCompoundModal();
    });
  }

  let hudEditorReturnToPause = false;
  const hudEditorOverlay = new HudEditorOverlay({
    hudOverlay,
    onSaveAndClose: () => {
      hudOverlay?.setHudLayout('custom', { persist: true, silent: false });
      menuManager?.setHudLayout('custom');
      inputManager.reset();
      if (hudEditorReturnToPause && !menuManager.isOpen) {
        hudEditorReturnToPause = false;
        openPauseModal();
      }
    },
    onClose: () => {
      inputManager.reset();
      if (hudEditorReturnToPause && !menuManager.isOpen) {
        hudEditorReturnToPause = false;
        openPauseModal();
      }
    },
  });

  const openHudEditor = ({ reopenPauseOnClose = false } = {}) => {
    if (hudEditorOverlay.isOpen()) return;
    hudEditorReturnToPause = Boolean(reopenPauseOnClose);
    if (modalManager.hasOpenModal()) {
      modalManager.closeAll();
    }
    inputManager.reset();
    const inTrack = Boolean(!menuManager.isOpen && menuManager.hasActiveSession);
    hudEditorOverlay.open({
      cameraModeId: sceneManager?.getCurrentCameraMode?.()?.id || 'tcam',
      getLiveSnapshot: inTrack
        ? () => {
            const pCar = worldState.getCar(roomManager.getLocalCarId());
            return pCar ? buildLiveHudSnapshot(worldState, pCar) : null;
          }
        : null,
    });
  };

  if (pauseHudEditorBtn) {
    pauseHudEditorBtn.addEventListener('click', () => {
      openHudEditor({ reopenPauseOnClose: true });
    });
  }

  // Scorciatoia globale [U] (o tasto personalizzato `editHud`) attiva anche da Menu / Impostazioni
  window.addEventListener('keydown', (e) => {
    if (e.repeat || hudEditorOverlay.isOpen()) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const editCode = inputManager?.keybindings?.editHud || 'KeyU';
    if (e.code === editCode && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      openHudEditor({ reopenPauseOnClose: false });
    }
  });

  if (pauseSettingsBtn) {
    pauseSettingsBtn.addEventListener('click', () => {
      if (menuManager) {
        menuManager.state.weather = worldState.weather;
        menuManager.setPhysicsSettings(worldState.physicsSettings);
        if (!worldState.sessionConfig?.isCareer && worldState.skyPresetId) {
          menuManager.state.skyPreset = worldState.skyPresetId;
        }
        menuManager._syncUI();
      }
      modalManager.open('gp-settings-popup');
    });
  }

  if (pauseMenuBtn) {
    pauseMenuBtn.addEventListener('click', () => {
      modalManager.close('pause-modal', 'open-menu');
      menuManager.open();
    });
  }

  const initialPhysicsSettings = loadPhysicsSettings();
  worldState.setPhysicsSettings(initialPhysicsSettings);

  // 4. Menu configurazione sessione, Showroom Garage 3D & Lobby Multiplayer
  menuManager = new MenuManager({
    careerState,
    roomManager,
    modalManager,
    graphicsQuality: initialGraphicsQuality,
    skyPreset: initialSkyPreset,
    physicsSettings: initialPhysicsSettings,
    defaultCameraMode: initialCameraMode,
    haloColumnMode: initialHaloColumnMode,
    hudLayout: initialHudLayout,
    racingLineMode: initialRacingLineMode,
    keybindings: initialKeybindings,
    onKeybindingsChange: (nextBindings) => {
      inputManager.setKeybindings(nextBindings);
      hudOverlay?.setKeybindings(nextBindings);
      cloudSync.scheduleSync();
    },
    onKeybindCaptureChange: (isCapturing) => {
      inputManager.setCapturing(isCapturing);
      modalManager.setKeyboardSuspended(isCapturing);
    },
    onDefaultCameraChange: (nextCamId) => {
      const mode = sceneManager.setCameraMode(nextCamId);
      hudOverlay?.setCameraMode(mode);
      cloudSync.scheduleSync();
    },
    onHudLayoutChange: (nextHudId) => {
      hudOverlay?.setHudLayout(nextHudId, { persist: true, silent: true });
      cloudSync.scheduleSync();
    },
    onOpenHudEditor: () => {
      openHudEditor({ reopenPauseOnClose: false });
    },
    onRacingLineModeChange: (nextMode) => {
      sceneManager.setRacingLineMode(nextMode);
      cloudSync.scheduleSync();
    },
    onHaloColumnModeChange: (nextMode) => {
      sceneManager.setHaloColumnMode(nextMode);
      cloudSync.scheduleSync();
    },
    onPhysicsSettingsChange: (nextPhysics) => {
      if (!roomManager.isClient()) {
        worldState.setPhysicsSettings(nextPhysics);
        if (roomManager.isHost()) {
          roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
        }
      }
      syncPauseModalMeta();
      cloudSync.scheduleSync();
    },
    onGraphicsQualityChange: (nextQuality) => {
      sceneManager.setGraphicsQuality(nextQuality);
      cloudSync.scheduleSync();
    },
    onSkyPresetChange: (nextSky) => {
      if (!menuManager?.isOpen && !roomManager.isClient()) {
        const applied = worldState.setSkyPreset(nextSky);
        if (roomManager.isHost()) {
          roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
        }
        hudOverlay?.setSkyPreset(applied);
        syncPauseModalMeta();
      }
      const resolved = sceneManager.setSkyPreset(nextSky);
      if (resolved) {
        if (menuManager?.isOpen) {
          sceneManager.setWeatherPreview(resolved.physicsWeather);
        }
        if (hudOverlay) {
          hudOverlay.setSkyPreset(resolved);
        }
      }
      cloudSync.scheduleSync();
      return resolved;
    },
    onOpenHudMenu: () => openPauseModal(),
    onSettingsClose: () => {
      syncPauseModalMeta();
      cloudSync.scheduleSync();
    },
    onCareerChange: (nextCareerState) => {
      careerState = nextCareerState;
      sceneManager.setTrophyMuseumCareerData(careerState);
      cloudSync.scheduleSync();
    },
    onTabChange: (nextTab) => {
      telemetryController?.onTabActivated(nextTab);
    },
    onTrackUiSync: (track) => {
      telemetryController?.onTrackChanged(track?.id);
    },
    onOnboardingSubmitCloud: () => {
      telemetryController?.handleOnboardingSubmit();
    },
    onAccountChanged: (_acc, nextCareerState, menuState) => {
      hudEditorOverlay?.reloadFromStorage();
      careerState = nextCareerState;
      sceneManager.setTrophyMuseumCareerData(careerState);
      worldState.setPhysicsSettings(menuState.physicsSettings);
      inputManager.setKeybindings(menuState.keybindings);
      hudOverlay?.setKeybindings(menuState.keybindings);
      const camMode = sceneManager.setCameraMode(menuState.defaultCameraMode);
      hudOverlay?.setCameraMode(camMode);
      sceneManager.setHaloColumnMode(menuState.haloColumnMode);
      hudOverlay?.setHudLayout(menuState.hudLayout, { persist: false, silent: true });
      sceneManager.setRacingLineMode(menuState.racingLineMode);
      sceneManager.setGraphicsQuality(menuState.graphicsQuality);
      const resolvedSky = sceneManager.setSkyPreset(menuState.skyPreset);
      if (resolvedSky && hudOverlay) {
        hudOverlay.setSkyPreset(resolvedSky);
      }
      if (audioEngine?._loadSavedMute) {
        audioEngine.setMuted(audioEngine._loadSavedMute());
      }
      menuManager?.refreshTrackRecords?.();
      lapRecorder.updatePlayerIdentity({
        driverName: _acc?.name,
        driverCode: _acc?.code,
        username: _acc?.username || '',
      });
      telemetryController?.refreshCloudStatusUI();
    },
    onTrackChange: (trackId) => {
      // Track Select now uses instant pre-rendered in-game photo slideshow (zero 3D preview rebuild while browsing).
      // Full 3D track is loaded only when starting the session.
      if (!menuManager?.hasActiveSession && menuManager?.activeTab !== 'track') {
        applyTrackPreview(trackId);
      }
    },
    onShowroomUpdate: (isOpen, appearance, viewMode) => {
      sceneManager.setGarageMode(isOpen, appearance, viewMode);
    },
    onToggleCameraRotate: () => sceneManager.toggleGarageCameraRotate(),
    onResetGarageOrbit: () => sceneManager.resetGarageOrbit(),
    onOrbitRotate: (dYaw, dPitch) => sceneManager.rotateGarageOrbit(dYaw, dPitch),
    onOrbitZoom: (dZoom) => sceneManager.zoomGarageOrbit(dZoom),
    onGetMuseumState: () => sceneManager.getTrophyMuseumState(),
    onMuseumAction: (action, payload) => {
      switch (action) {
        case 'cycle_pedestal':
          return sceneManager.cycleTrophyMuseumPedestal(payload);
        case 'enter_wall':
          return sceneManager.enterTrophyMuseumWall(payload);
        case 'return_corridor':
          return sceneManager.returnTrophyMuseumCorridor();
        case 'shelf_preset':
          return sceneManager.setTrophyMuseumShelfPreset(payload);
        case 'inspect_slot':
          return sceneManager.inspectTrophyMuseumGpSlot(payload);
        case 'clear_inspect':
          return sceneManager.clearTrophyMuseumGpInspection();
        case 'select_career':
          return sceneManager.selectTrophyMuseumCareer(payload?.careerId, Boolean(payload?.openWall));
        case 'orbit':
          sceneManager.rotateTrophyMuseumOrbit(payload?.dx || 0, payload?.dy || 0);
          return null;
        case 'zoom':
          sceneManager.zoomTrophyMuseumOrbit(payload || 0);
          return null;
        case 'pointer_hover':
          return sceneManager.hoverTrophyMuseumPointer(payload?.ndcX || 0, payload?.ndcY || 0);
        case 'pointer_click':
          return sceneManager.clickTrophyMuseumPointer(payload?.ndcX || 0, payload?.ndcY || 0);
        default:
          return sceneManager.getTrophyMuseumState();
      }
    },
    onWeatherChange: (weatherId) => {
      sceneManager.setWeatherPreview(weatherId);
      if (!menuManager?.isOpen && !roomManager.isClient()) {
        worldState.setWeather(weatherId);
      }
      syncPauseModalMeta();
    },
    onWindConfigChange: (windCfg) => {
      if (!roomManager.isClient()) {
        worldState.setWindConfig(windCfg);
        if (roomManager.isHost()) {
          roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
        }
      }
    },
    onStartMultiplayerSession: (
      { mode, difficultyId, physicsSettings, weather, skyPresetId, windConfig, trackId, raceLaps, startingCompound },
      closeMenuFn
    ) => {
      if (!roomManager.isHost()) return;
      const humanPlayers = roomManager.getPlayers();
      const safeRaceLaps = Math.max(
        1,
        Math.min(99, Math.round(Number(raceLaps) || RACE_TOTAL_LAPS))
      );
      const config = {
        trackId: trackId || activeTrack.id,
        mode,
        difficultyId,
        physicsSettings: physicsSettings || menuManager.state.physicsSettings,
        weather,
        skyPresetId: skyPresetId || menuManager.state.skyPreset,
        windConfig: windConfig || menuManager.state.windConfig,
        startingCompound: startingCompound && startingCompound !== 'auto' ? startingCompound : null,
        withBots: mode === 'practice' ? Boolean(menuManager?.state?.withBots ?? true) : true,
        raceLaps: safeRaceLaps,
        lapLimit: mode === 'race' ? safeRaceLaps : null,
        playerGridIndex: mode === 'race' ? (menuManager?.state?.playerGridIndex ?? 7) : 7,
        humanPlayers,
        isCareer: false,
      };
      launchSessionWithLoading(config, {
        closeMenuFn,
        isMultiplayer: true,
        onPrepared: () => {
          roomManager.broadcastSessionStart(worldState.sessionConfig, worldState.getSnapshot());
        },
      });
    },
    onStartSession: (config, closeMenuFn) => {
      if (roomManager.isActive()) {
        roomManager.leaveRoom();
      }
      hudOverlay.setRoomInfo('', 'offline');
      launchSessionWithLoading(config, { closeMenuFn });
    },
    onResume: () => {
      hudOverlay.resetDismissedModals();
      if (sceneManager.trackData?.id !== activeTrack?.id) {
        sceneManager.setTrack(activeTrack, { trackSurface: worldState.trackSurface });
      }
      inputManager.reset();
    },
  });

  // Inizializza la vista Showroom Garage 3D & Stanza Museo Trofei 3D dietro al menu iniziale
  sceneManager.setTrophyMuseumCareerData(careerState);
  sceneManager.setWeatherPreview(menuManager.state.weather);
  sceneManager.setGarageMode(
    menuManager.isOpen,
    menuManager.getShowcaseAppearance(),
    menuManager.getShowcaseViewMode()
  );

  // Pre-carica l'anteprima della sessione in pista dietro al menu iniziale
  worldState.startSession(menuManager.buildSessionConfig(), LOCAL_PLAYER_ID);
  if (activeTrack?.id) {
    loadRealRacelineData(activeTrack.id).then((rl) => {
      if (rl && worldState.refreshTrackRacingLine(activeTrack.id)) {
        sceneManager.refreshTrackRacingLine(activeTrack.id);
      }
    });
  }

  if (restartBtn) {
    restartBtn.addEventListener('click', () => {
      if (roomManager.isClient()) return;
      const config = worldState.sessionConfig?.isCareer
        ? menuManager.buildSessionConfig()
        : worldState.sessionConfig || menuManager.buildSessionConfig();
      startConfiguredSession(config);
      if (roomManager.isHost()) {
        roomManager.broadcastSessionStart(worldState.sessionConfig, worldState.getSnapshot());
      }
    });
  }

  if (finishOpenMenuBtn) {
    finishOpenMenuBtn.addEventListener('click', () => {
      hudOverlay.hideRaceFinish(true);
      inputManager.reset();
      menuManager.open();
    });
  }

  const submitSkipVote = (action) => {
    inputManager.reset();
    if (roomManager.isClient()) {
      roomManager.sendSkipVote(action);
      return;
    }
    const voteRes = worldState.registerQualifyingSkipVote(roomManager.getLocalCarId(), action);
    if (roomManager.isHost()) {
      if (voteRes.executed && !worldState.qualifyingState) {
        roomManager.broadcastSessionStart(worldState.sessionConfig, worldState.getSnapshot());
      } else {
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      }
    }
  };

  if (hudSkipStageBtn) {
    hudSkipStageBtn.addEventListener('click', () => {
      hudSkipStageBtn.blur?.();
      submitSkipVote('stage');
    });
  }

  if (hudSkipQualiBtn) {
    hudSkipQualiBtn.addEventListener('click', () => {
      hudSkipQualiBtn.blur?.();
      submitSkipVote('all');
    });
  }

  if (hudExitPitBtn) {
    hudExitPitBtn.addEventListener('click', () => {
      hudExitPitBtn.blur?.();
      if (roomManager.isClient()) {
        roomManager.sendPlayerAction('request_pit_exit');
        return;
      }
      worldState.requestPlayerPitExit(roomManager.getLocalCarId());
    });
  }

  let clientResetTrackQueued = false;

  if (hudQuickPitReturnBtn) {
    hudQuickPitReturnBtn.addEventListener('click', () => {
      hudQuickPitReturnBtn.blur?.();
      inputManager.reset();
      if (roomManager.isClient()) {
        roomManager.sendPlayerAction('quick_pit_return');
        return;
      }
      worldState.quickReturnToPitEntry(roomManager.getLocalCarId());
      if (roomManager.isHost()) {
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      }
    });
  }

  if (hudResetTrackBtn) {
    hudResetTrackBtn.addEventListener('click', () => {
      hudResetTrackBtn.blur?.();
      if (roomManager.isClient()) {
        clientResetTrackQueued = true;
        hudOverlay?.notifyTrackReset();
        return;
      }
      inputManager.reset();
      const res = worldState.resetCarToTrack(roomManager.getLocalCarId());
      if (res?.ok) {
        hudOverlay?.notifyTrackReset();
        if (roomManager.isHost()) {
          roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
        }
      }
    });
  }

  if (hudBoxRequestBtn) {
    hudBoxRequestBtn.addEventListener('click', () => {
      hudBoxRequestBtn.blur?.();
      if (roomManager.isClient()) {
        roomManager.sendPlayerAction('toggle_pit_request');
        sceneManager.triggerPlayerSteeringAction(roomManager.getLocalCarId(), 'pit_request');
        return;
      }
      const carId = roomManager.getLocalCarId();
      worldState.togglePlayerPitStopRequest(carId);
      sceneManager.triggerPlayerSteeringAction(carId, 'pit_request');
      if (roomManager.isHost()) {
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      }
    });
  }

  if (hudCycleLayoutBtn) {
    hudCycleLayoutBtn.addEventListener('click', () => {
      hudCycleLayoutBtn.blur?.();
      const nextHudId = hudOverlay?.cycleHudLayout();
      if (nextHudId && menuManager) {
        menuManager.setHudLayout(nextHudId);
      }
    });
  }

  hudNextCompoundBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.blur?.();
      const comp = btn.dataset.nextCompound;
      if (!comp) return;
      const carId = roomManager.getLocalCarId();
      if (roomManager.isClient()) {
        roomManager.sendPlayerAction('set_pit_compound', { compound: comp });
        sceneManager.triggerPlayerSteeringAction(carId, 'pit_compound');
        hudOverlay?.notifyPitCompoundChanged(comp, false);
        return;
      }
      const car = worldState.getCar(carId);
      const fittedNow = car?.pitState === 'IN_GARAGE' || car?.pitState === 'IN_PIT_BOX';
      const chosen = worldState.setPlayerNextPitCompound(carId, comp);
      if (chosen) {
        sceneManager.triggerPlayerSteeringAction(carId, 'pit_compound');
        hudOverlay?.notifyPitCompoundChanged(chosen, fittedNow);
      }
      if (roomManager.isHost()) {
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      }
    });
  });

  if (qualiNextBtn) {
    qualiNextBtn.addEventListener('click', () => {
      if (roomManager.isClient()) return;
      hudOverlay.hideQualifyingModal();
      inputManager.reset();
      worldState.advanceQualifyingToNextStage(LOCAL_PLAYER_ID);
      if (roomManager.isHost()) {
        roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
      }
    });
  }

  if (qualiSkipToRaceBtn) {
    qualiSkipToRaceBtn.addEventListener('click', () => submitSkipVote('all'));
  }

  // 5. Avvio GameLoop (simulazione a 60 Hz + sync P2P Host/Client)
  let sampleFrameMetrics = null;
  let wasMenuOpen = menuManager.isOpen;
  const gameLoop = new GameLoop({
    onSimulationStep: (dt) => {
      if (inputManager.consumeMenuToggle()) {
        inputManager.reset();
        if (!modalManager.handleEscape()) {
          if (hudEditorOverlay.isOpen()) {
            return;
          }
          if (!menuManager.isOpen && menuManager.hasActiveSession) {
            openPauseModal();
          } else {
            menuManager.handleEscapeKey();
          }
        }
      }

      const isPauseActive =
        modalManager.isOpen('pause-modal') ||
        modalManager.isOpen('session-telemetry-modal') ||
        modalManager.isOpen('pit-compound-select-modal') ||
        (!menuManager.isOpen && modalManager.isOpen('gp-settings-popup'));
      const blockTrackInput =
        menuManager.isOpen || modalManager.hasOpenModal() || loadingScreen.isLoading;

      if (blockTrackInput && !wasMenuOpen) {
        inputManager.reset();
        wasMenuOpen = true;
      } else if (!blockTrackInput) {
        wasMenuOpen = false;
      }

      const activePlayerId = roomManager.getLocalCarId();
      if (hudEditorOverlay.isOpen()) {
        return;
      }
      const localInput = blockTrackInput
        ? { forward: false, backward: false, left: false, right: false }
        : inputManager.getInputSnapshot();

      if (roomManager.isClient()) {
        inputManager.consumeWeatherToggle();
        if (!blockTrackInput && inputManager.consumePitToggle()) {
          roomManager.sendPlayerAction('toggle_pit_request');
          sceneManager.triggerPlayerSteeringAction(activePlayerId, 'pit_request');
        } else if (blockTrackInput) {
          inputManager.consumePitToggle();
        }
        if (!blockTrackInput && inputManager.consumeCyclePitCompound()) {
          roomManager.sendPlayerAction('cycle_pit_compound');
          sceneManager.triggerPlayerSteeringAction(activePlayerId, 'pit_compound');
        } else if (blockTrackInput) {
          inputManager.consumeCyclePitCompound();
        }
        const resetRequested =
          (!blockTrackInput && inputManager.consumeResetToTrack()) || clientResetTrackQueued;
        clientResetTrackQueued = false;
        if (blockTrackInput) {
          inputManager.consumeResetToTrack();
        }
        if (resetRequested) {
          roomManager.sendPlayerAction('reset_to_track');
          hudOverlay?.notifyTrackReset();
        }
        if (!blockTrackInput && inputManager.consumeFlyingLap()) {
          const mode = worldState.raceState?.mode || worldState.sessionConfig?.mode || 'practice';
          if (mode === 'race') {
            hudOverlay?.notifyFlyingLapUnavailable();
          } else {
            roomManager.sendPlayerAction('flying_lap');
            hudOverlay?.notifyFlyingLap();
          }
        } else if (blockTrackInput) {
          inputManager.consumeFlyingLap();
        }
        roomManager.sendInput(localInput);
        return;
      }

      if ((menuManager.isOpen || isPauseActive || loadingScreen.isLoading) && !roomManager.isHost()) {
        inputManager.consumeWeatherToggle();
        inputManager.consumePitToggle();
        inputManager.consumeCyclePitCompound();
        inputManager.consumeResetToTrack();
        inputManager.consumeFlyingLap();
        return;
      }

      if (!blockTrackInput && inputManager.consumeFlyingLap()) {
        const res = worldState.teleportCarToFlyingLap(activePlayerId);
        if (res?.ok) {
          inputManager.reset();
          hudOverlay?.notifyFlyingLap(res.speedKmh);
          if (roomManager.isHost()) {
            roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
          }
        } else if (res?.reason === 'not_allowed_in_race') {
          hudOverlay?.notifyFlyingLapUnavailable();
        } else if (res?.reason === 'eliminated') {
          hudOverlay?.notifyFlyingLapUnavailable('SEI STATO ELIMINATO DALLA QUALIFICA');
        } else if (res?.reason === 'quali_not_running') {
          hudOverlay?.notifyFlyingLapUnavailable('GIRO LANCIATO NON DISPONIBILE ORA');
        }
      } else if (blockTrackInput) {
        inputManager.consumeFlyingLap();
      }

      if (!blockTrackInput && inputManager.consumeResetToTrack()) {
        const res = worldState.resetCarToTrack(activePlayerId);
        if (res?.ok) {
          inputManager.reset();
          hudOverlay?.notifyTrackReset();
          if (roomManager.isHost()) {
            roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
          }
        }
      } else if (blockTrackInput) {
        inputManager.consumeResetToTrack();
      }

      if (!blockTrackInput && inputManager.consumeWeatherToggle()) {
        const nextPreset = worldState.cycleWeatherPreset();
        hudOverlay?.setSkyPreset(nextPreset);
        syncPauseModalMeta();
        if (roomManager.isHost()) {
          roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
        }
      } else if (blockTrackInput) {
        inputManager.consumeWeatherToggle();
      }

      if (!blockTrackInput && inputManager.consumePitToggle()) {
        worldState.togglePlayerPitStopRequest(activePlayerId);
        sceneManager.triggerPlayerSteeringAction(activePlayerId, 'pit_request');
        if (roomManager.isHost()) {
          roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
        }
      } else if (blockTrackInput) {
        inputManager.consumePitToggle();
      }

      if (!blockTrackInput && inputManager.consumeCyclePitCompound()) {
        const activeCar = worldState.getCar(activePlayerId);
        const fittedNow =
          activeCar?.pitState === 'IN_GARAGE' || activeCar?.pitState === 'IN_PIT_BOX';
        const nextComp = worldState.cyclePlayerNextPitCompound(activePlayerId);
        if (nextComp) {
          sceneManager.triggerPlayerSteeringAction(activePlayerId, 'pit_compound');
          hudOverlay?.notifyPitCompoundChanged(nextComp, fittedNow);
        }
        if (roomManager.isHost()) {
          roomManager.broadcastSnapshot(worldState.getSnapshot(), true);
        }
      } else if (blockTrackInput) {
        inputManager.consumeCyclePitCompound();
      }

      const allInputs = roomManager.isHost()
        ? { [LOCAL_PLAYER_ID]: localInput, ...roomManager.getRemoteInputs() }
        : { [LOCAL_PLAYER_ID]: localInput };

      worldState.step(allInputs, dt, activePlayerId);
      lapRecorder.sampleFromWorldState(worldState, activePlayerId);
      liveDeltaTracker.updatePlayerDelta(
        worldState,
        activePlayerId,
        hudOverlay?.getDeltaReferenceMode?.()
      );

      // Dopo il passaggio Qualifiche Q3 -> Griglia Gara, offre la scelta mescola per la gara in base al meteo
      if (
        !menuManager.isOpen &&
        !loadingScreen.isLoading &&
        !roomManager.isClient() &&
        worldState.raceState?.mode === 'race' &&
        worldState.raceState?.status === 'grid_wait' &&
        !modalManager.hasOpenModal()
      ) {
        const gridPromptKey = `${worldState.trackData?.id}:${worldState.sessionConfig?.raceLaps}:grid`;
        if (lastGridCompoundPromptedKey !== gridPromptKey) {
          lastGridCompoundPromptedKey = gridPromptKey;
          openPreSessionCompoundModal();
        }
      }

      if (roomManager.isHost()) {
        roomManager.broadcastSnapshot(worldState.getSnapshot());
      }
    },
    onRender: (interpolationAlpha) => {
      const activePlayerId = roomManager.getLocalCarId();
      if (!menuManager.isOpen && !modalManager.hasOpenModal() && !hudEditorOverlay.isOpen()) {
        if (inputManager.consumeCameraToggle()) {
          const mode = sceneManager.cycleCameraMode();
          hudOverlay.setCameraMode(mode);
        }
        if (inputManager.consumeHudCycleToggle()) {
          const nextHudId = hudOverlay.cycleHudLayout();
          if (menuManager) {
            menuManager.setHudLayout(nextHudId);
          }
        }
        if (inputManager.consumeHudEditorToggle()) {
          openHudEditor({ reopenPauseOnClose: false });
        }
        if (inputManager.consumePhysicsDebugToggle()) {
          hudOverlay.togglePhysicsDebugPanel();
        }
        if (inputManager.consumeToggleWindMap()) {
          setWindMapVisible(!windMapVisible);
        }
      } else {
        inputManager.consumeCameraToggle();
        inputManager.consumeHudCycleToggle();
        inputManager.consumeHudEditorToggle();
        inputManager.consumePhysicsDebugToggle();
        inputManager.consumeToggleWindMap();
      }

      sceneManager.render(worldState, activePlayerId, interpolationAlpha);
      audioEngine.update(worldState, activePlayerId, 1 / 60, {
        muted: menuManager.isOpen || modalManager.hasOpenModal() || loadingScreen.isLoading,
      });
      if (!menuManager.isOpen) {
        const activePreset = sceneManager.getResolvedSkyPreset?.(worldState);
        if (activePreset) {
          hudOverlay.setSkyPreset(activePreset);
        }
        if (trackMapHud) {
          trackMapHud.render(worldState, activePlayerId);
        }
        if (pitLaneMapHud) {
          pitLaneMapHud.render(worldState, activePlayerId);
        }
        const wsWind = worldState.windState;
        const activeCarNow = worldState.getCar(activePlayerId);
        if (hudWindPillEl) {
          if (wsWind?.active && (wsWind.speedKmh || 0) > 0.5) {
            const spd = Math.round(wsWind.speedKmh);
            const card = wsWind.cardinal || formatWindCardinal(wsWind.directionDeg);
            hudWindPillEl.style.display = 'inline-flex';
            hudWindPillEl.textContent = `💨 ${spd} km/h ${card}`;
            hudWindPillEl.classList.toggle('is-critical', Boolean(activeCarNow?.windTelemetry?.zoneRisk === 2));
          } else {
            hudWindPillEl.style.display = 'none';
          }
        }
        if (windMapVisible && hudWindMap) {
          const wInfo = hudWindMap.render(wsWind, activeCarNow);
          if (wInfo && hudWindSummaryBadgeEl) {
            hudWindSummaryBadgeEl.textContent = wInfo.active
              ? `${wInfo.directionDeg}° ${wInfo.cardinal} • ${wInfo.speedKmh} km/h`
              : 'CALMO • 0 km/h';
          }
          if (hudWindCarReadoutEl) {
            const wt = activeCarNow?.windTelemetry;
            if (!wsWind?.active) {
              hudWindCarReadoutEl.textContent = 'Vento assente sul tracciato';
            } else if (!wt?.active) {
              const spdLive = Math.round(wsWind.speedKmh || 0);
              const gustLive = Math.round(wsWind.gustKmh || spdLive);
              hudWindCarReadoutEl.textContent = `In box • Vento ${spdLive} km/h (raffiche ${gustLive})`;
            } else {
              const hw = Math.round((wt.headwindMs || 0) * 3.6);
              const cw = Math.round((wt.crosswindMs || 0) * 3.6);
              const longLbl = hw >= 4 ? `Frontale +${hw}` : hw <= -4 ? `Coda ${hw}` : 'Neutro';
              const latLbl = Math.abs(cw) >= 4 ? `Lat ${Math.abs(cw)} km/h` : 'Lat lieve';
              const expPct = Math.round((wt.exposure ?? 1) * 100);
              hudWindCarReadoutEl.textContent = `${longLbl} • ${latLbl} • Esp ${expPct}%`;
            }
          }
          if (hudWindAlertPillEl) {
            const wt = activeCarNow?.windTelemetry;
            const showCrit = Boolean(
              wsWind?.active && (wt?.zoneRisk === 2 || wt?.approachingCritical)
            );
            hudWindAlertPillEl.style.display = showCrit ? 'block' : 'none';
            if (showCrit) {
              hudWindAlertPillEl.textContent =
                wt?.zoneRisk === 2 ? '⚠ ZONA RAFFICHE CRITICA' : '⚠ ZONA CRITICA IN ARRIVO';
            }
          }
        }
        hudOverlay.render(worldState, activePlayerId);
      } else {
        menuManager.renderLobbyWindMaps();
      }

      if (sampleFrameMetrics) {
        sampleFrameMetrics();
      }
    },
  });

  // Pulizia one-shot richiesta: azzera tutti i tempi locali/telemetrie tranne il record mondiale di Melbourne
  runGlobalTimesWipeExceptMelbourneWrIfNeeded();

  telemetryController = new TelemetryAndCloudController({
    cloudSync,
    lapRecorder,
    modalManager,
    menuManager,
    onOpenMenuForTelemetry: () => {
      menuManager.open();
      menuManager.setActiveTab('telemetry');
    },
  });

  if (typeof window !== 'undefined') {
    window.__f1CloudSync = cloudSync;
    window.__f1LapRecorder = lapRecorder;
    window.__f1LiveDeltaTracker = liveDeltaTracker;
    window.__f1TelemetryController = telemetryController;
  }

  cloudSync.init().then(() => {
    telemetryController.refreshCloudStatusUI();
    telemetryController.refreshAllWorldRecords({ forceRefresh: true });
  });

  sampleFrameMetrics = installDebugBridge({
    worldState,
    sceneManager,
    roomManager,
    menuManager,
    modalManager,
    hudOverlay,
    gameLoop,
    startConfiguredSession,
    getActiveTrack: () => activeTrack,
  });

  // Hook opzionale per la cattura automatica delle foto dei 24 circuiti (attivo solo con ?capture=1)
  if (typeof window !== 'undefined' && window.location?.search?.includes('capture=1')) {
    window.__f1Capture = {
      listTracks: async () => {
        const mod = await import('./tracks/calendar2026/index.js');
        return mod.CALENDAR_2026_TRACKS.map((t) => ({
          id: t.id,
          name: t.name,
          isNight: Boolean(t.isNight || t.biome === 'night'),
        }));
      },
      loadFullTrack: async (trackId) => {
        const trackData = getTrackById(trackId);
        activeTrack = trackData;
        sceneManager.setGarageMode(false);
        sceneManager.setTrack(trackData);
        sceneManager.garageScene.group.visible = false;
        sceneManager.trophyMuseumScene.group.visible = false;
        sceneManager.trackGroup.visible = true;
        sceneManager.pitGuide?.setVisible(false);
        sceneManager.dynamicRacingLine?.setVisible(false);
        sceneManager.pitStopAnimator?.setVisible(false);
        sceneManager.weatherFx?.setVisible(false);
        for (const carModel of sceneManager.carMeshes.values()) {
          carModel.root.visible = false;
        }
        const isNight = Boolean(sceneManager.biomeConfig?.isNight);
        sceneManager.setSkyPreset(isNight ? 'night_clear' : 'partly_cloudy');
        sceneManager._currentWeather = null;
        sceneManager._updateWeatherVisuals?.('dry');
        // Settle async PBR textures, sky dome 2K HDR/WebP & GLB props
        await new Promise((r) => setTimeout(r, 1500));
        return {
          id: trackData.id,
          isNight,
          sampleCount: sceneManager.trackSurface?.samples?.length || 0,
        };
      },
      renderShotDataUrl: (shotName) => {
        const surf = sceneManager.trackSurface;
        const samples = surf?.samples || [];
        const b = surf?.bounds || { minX: -400, maxX: 400, minY: 0, maxY: 10, minZ: -400, maxZ: 400 };
        const n = samples.length;
        const cx = (b.minX + b.maxX) * 0.5;
        const cy = (b.minY + b.maxY) * 0.5;
        const cz = (b.minZ + b.maxZ) * 0.5;
        const spanX = Math.max(120, b.maxX - b.minX);
        const spanZ = Math.max(120, b.maxZ - b.minZ);
        const aspect = 16 / 9;
        const fovDeg = shotName === 'overview' ? 45 : 54;
        const fovRad = (fovDeg * Math.PI) / 180;
        const tanHalfV = Math.tan(fovRad * 0.5);
        const tanHalfH = tanHalfV * aspect;

        const findSharpestCorner = (fracMin, fracMax) => {
          if (n < 20) return Math.floor(n * (fracMin + fracMax) * 0.5);
          let bestIdx = Math.floor(n * fracMin);
          let bestTurn = -1;
          const iMin = Math.floor(n * fracMin);
          const iMax = Math.floor(n * fracMax);
          const step = Math.max(3, Math.floor(n * 0.012));
          for (let i = iMin; i <= iMax; i++) {
            const a = samples[(i - step + n) % n];
            const c = samples[(i + step) % n];
            const dot = Math.max(-1, Math.min(1, a.tx * c.tx + a.tz * c.tz));
            const turn = Math.acos(dot);
            if (turn > bestTurn) {
              bestTurn = turn;
              bestIdx = i;
            }
          }
          return bestIdx;
        };

        let camPos = [cx, cy + 400, cz + 200];
        let lookAt = [cx, cy, cz];
        let upVec = [0, 1, 0];

        if (shotName === 'overview') {
          const pad = 1.18;
          // Orient camera so the track's longer axis aligns horizontally across the 16:9 frame
          const longIsZ = spanZ > spanX * 1.05;
          const horizSpan = longIsZ ? spanZ : spanX;
          const vertSpan = longIsZ ? spanX : spanZ;
          const reqDistV = (vertSpan * 0.5 * pad) / tanHalfV;
          const reqDistH = (horizSpan * 0.5 * pad) / tanHalfH;
          const dist = Math.max(reqDistH, reqDistV, 260);
          camPos = [cx, cy + dist, cz + (longIsZ ? 0 : dist * 0.06)];
          lookAt = [cx, cy, cz];
          upVec = longIsZ ? [1, 0, 0] : [0, 0, -1];
        } else if (shotName === 'pit_straight' && n > 10) {
          const s0 = samples[0];
          const sFwd = samples[Math.min(n - 1, Math.floor(n * 0.05))];
          const hw = s0.halfWidth || 7;
          camPos = [
            s0.x - s0.tx * 55 + s0.nx * (hw * 0.5),
            s0.y + 11,
            s0.z - s0.tz * 55 + s0.nz * (hw * 0.5),
          ];
          lookAt = [sFwd.x, sFwd.y + 2.5, sFwd.z];
        } else if (shotName === 'sector_mid' && n > 20) {
          const idx = findSharpestCorner(0.28, 0.56);
          const sc = samples[idx];
          const sLook = samples[(idx + Math.max(2, Math.floor(n * 0.015))) % n];
          camPos = [
            sc.x - sc.tx * 42 + sc.nx * 34,
            sc.y + 19,
            sc.z - sc.tz * 42 + sc.nz * 34,
          ];
          lookAt = [sLook.x, sLook.y + 1.8, sLook.z];
        } else if (shotName === 'sector_final' && n > 20) {
          const idx = findSharpestCorner(0.68, 0.90);
          const sc = samples[idx];
          const sLook = samples[(idx + Math.max(2, Math.floor(n * 0.018))) % n];
          camPos = [
            sc.x - sc.tx * 48 - sc.nx * 38,
            sc.y + 22,
            sc.z - sc.tz * 48 - sc.nz * 38,
          ];
          lookAt = [sLook.x, sLook.y + 2.0, sLook.z];
        }

        const cam = sceneManager.menuCamera;
        cam.aspect = aspect;
        cam.fov = fovDeg;
        cam.near = 1;
        cam.far = Math.max(12000, spanX * 8, spanZ * 8);
        cam.up.set(upVec[0], upVec[1], upVec[2]);
        cam.position.set(camPos[0], camPos[1], camPos[2]);
        cam.lookAt(lookAt[0], lookAt[1], lookAt[2]);
        cam.updateProjectionMatrix();

        // Hide cars & overlays
        for (const carModel of sceneManager.carMeshes.values()) {
          carModel.root.visible = false;
        }
        const savedFog = sceneManager.scene.fog;
        const savedDayVis = sceneManager.daySkyDome?.group?.visible;
        const savedNightVis = sceneManager.nightSky?.group?.visible;
        const isNight = Boolean(sceneManager.biomeConfig?.isNight);

        if (shotName === 'overview') {
          // Clear fog, hide sky domes, and brighten global light so the full-track bird's-eye photo is vivid & crisp
          sceneManager.scene.fog = null;
          if (sceneManager.daySkyDome?.group) sceneManager.daySkyDome.group.visible = false;
          if (sceneManager.nightSky?.group) sceneManager.nightSky.group.visible = false;
          const savedSunInt = sceneManager.sunLight?.intensity;
          const savedSunShadow = sceneManager.sunLight?.castShadow;
          const savedHemiInt = sceneManager.hemiLight?.intensity;
          const savedExp = sceneManager.renderer.toneMappingExposure;
          if (sceneManager.sunLight) {
            sceneManager.sunLight.intensity = isNight ? 1.8 : 3.2;
            sceneManager.sunLight.castShadow = false;
          }
          if (sceneManager.hemiLight) {
            sceneManager.hemiLight.intensity = isNight ? 1.15 : 2.1;
          }
          sceneManager.renderer.toneMappingExposure = Math.max(1.25, (savedExp || 1.0) * 1.45);
          sceneManager.renderer.render(sceneManager.scene, cam);
          const ovDataUrl = sceneManager.renderer.domElement.toDataURL('image/png');
          // Restore lighting & scene state
          if (sceneManager.sunLight) {
            if (savedSunInt !== undefined) sceneManager.sunLight.intensity = savedSunInt;
            if (savedSunShadow !== undefined) sceneManager.sunLight.castShadow = savedSunShadow;
          }
          if (sceneManager.hemiLight && savedHemiInt !== undefined) {
            sceneManager.hemiLight.intensity = savedHemiInt;
          }
          if (savedExp !== undefined) sceneManager.renderer.toneMappingExposure = savedExp;
          sceneManager.scene.fog = savedFog;
          if (sceneManager.daySkyDome?.group && savedDayVis !== undefined) {
            sceneManager.daySkyDome.group.visible = savedDayVis;
          }
          if (sceneManager.nightSky?.group && savedNightVis !== undefined) {
            sceneManager.nightSky.group.visible = savedNightVis;
          }
          return ovDataUrl;
        } else {
          if (isNight) {
            sceneManager.nightSky?.update?.(cam, 0);
          } else {
            sceneManager.daySkyDome?.update?.(cam, 0);
          }
          sceneManager._syncSunShadowProfile?.({
            isOverview: false,
            isNight,
            isRain: false,
          });
        }

        sceneManager.renderer.render(sceneManager.scene, cam);
        const dataUrl = sceneManager.renderer.domElement.toDataURL('image/png');

        // Restore scene state
        sceneManager.scene.fog = savedFog;
        if (sceneManager.daySkyDome?.group && savedDayVis !== undefined) {
          sceneManager.daySkyDome.group.visible = savedDayVis;
        }
        if (sceneManager.nightSky?.group && savedNightVis !== undefined) {
          sceneManager.nightSky.group.visible = savedNightVis;
        }
        return dataUrl;
      },
    };
  }

  if (
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    import.meta.env.DEV &&
    typeof window !== 'undefined' &&
    window.location?.search?.includes('pitTest=1')
  ) {
    const params = new URLSearchParams(window.location.search);
    const reqTeam = params.get('team') || 'renault';
    const reqVariant = params.get('variant') || null;
    const reqTrack = params.get('track') || 'monza_2026';
    const reqMode = params.get('mode') || 'practice';
    const reqElapsed = Number(params.get('t') || '1.6');
    const reqComp = (params.get('comp') || 'S').toUpperCase();
    const reqAngle = params.get('view') || 'front34';

    const runPitTest = async () => {
      const { ensureSessionPitAssignments, getCarPitGarage, beginRacePitStop } = await import(
        './race/PitLaneManager.js'
      );
      const trackData = getTrackById(reqTrack);
      activeTrack = trackData;
      const cfg = {
        ...menuManager.buildSessionConfig(),
        trackId: reqTrack,
        mode: reqMode,
        playerTeamId: reqTeam,
        playerModelVariant: reqVariant,
      };
      if (menuManager?.isOpen && typeof menuManager.close === 'function') {
        menuManager.close();
      }
      startConfiguredSession(cfg);
      await new Promise((r) => setTimeout(r, 1200));

      const car = worldState.getCar(LOCAL_PLAYER_ID);
      const pitLane = worldState.trackSurface?.pitLane;
      if (!car || !pitLane) return;
      ensureSessionPitAssignments(pitLane, worldState.cars);
      const garage = getCarPitGarage(pitLane, car);
      if (!garage) return;

      car.x = garage.pitStopPos.x;
      car.y = garage.pitStopPos.y ?? 0;
      car.z = garage.pitStopPos.z;
      car.heading = garage.pitStopPos.heading;
      car.vx = 0;
      car.vz = 0;
      car.forwardSpeed = 0;
      car.lateralSpeed = 0;
      car.speed = 0;
      car.nextPitCompound = reqComp;
      beginRacePitStop(car, worldState);
      car.pitStopElapsed = Math.min(car.pitStopDuration * 0.55, Math.max(0.2, reqElapsed));
      worldState.pitGuideActive = false;

      // Lascia che gameLoop posizioni la mesh della vettura e aggiorni l'HUD pit stop una volta, poi fissa l'inquadratura
      await new Promise((r) => setTimeout(r, 260));
      gameLoop.stop();
      car.pitStopElapsed = Math.min(car.pitStopDuration * 0.55, Math.max(0.2, reqElapsed));
      car.pitState = 'PIT_STOPPING';
      hudOverlay.update?.(worldState, LOCAL_PLAYER_ID, 0.016);

      // Inquadratura esterna 3/4 lato fast-lane verso vettura, meccanici, martinetti/air-jack e insegna box
      const freezeCam = () => {
        if (!car || !garage) return;
        const fwdX = Math.sin(garage.heading);
        const fwdZ = Math.cos(garage.heading);
        const outX = garage.outX;
        const outZ = garage.outZ;
        const camDist = reqAngle === 'side' ? 5.8 : 6.2;
        const camFwd = reqAngle === 'side' ? 0.1 : reqAngle === 'rear34' ? -3.8 : 3.9;
        const camY = reqAngle === 'side' ? 1.55 : 2.15;
        const camPosX = car.x + outX * camDist + fwdX * camFwd;
        const camPosY = (car.y ?? 0) + camY;
        const camPosZ = car.z + outZ * camDist + fwdZ * camFwd;
        const lookX = car.x - outX * 1.1;
        const lookY = (car.y ?? 0) + 1.05;
        const lookZ = car.z - outZ * 1.1;
        sceneManager.camera.position.set(camPosX, camPosY, camPosZ);
        sceneManager.camera.lookAt(lookX, lookY, lookZ);
        sceneManager.camera.updateMatrixWorld(true);
        sceneManager.pitStopAnimator?.update(worldState, sceneManager.carMeshes, LOCAL_PLAYER_ID, 0.016);
        sceneManager.trackGroup?.userData?.updatePitArchitecture?.(0.016, {
          worldState,
          activeCar: car,
          camera: sceneManager.camera,
          isNight: false,
        });
        sceneManager.renderer.render(sceneManager.scene, sceneManager.camera);
        requestAnimationFrame(freezeCam);
      };
      requestAnimationFrame(freezeCam);

      const badge = document.createElement('div');
      badge.id = 'dev-pittest-info';
      badge.style.cssText =
        'position:fixed;bottom:14px;left:14px;z-index:9999;background:rgba(8,12,20,0.88);color:#f8fafc;border:1px solid #38bdf8;border-radius:8px;padding:8px 12px;font:700 12px monospace;';
      badge.textContent = `PIT TEST | team=${car.teamId} | class=${car.physicsClassId} | bay=${garage.teamIndex + 1} (${garage.teamName}) | rebranded=${Boolean(garage.isGuestBay)} | dur=${car.pitStopDuration}s | airJacks=${Boolean(car.pitStopUsesAirJacks)} | mode=${reqMode}`;
      document.body.appendChild(badge);
    };
    setTimeout(runPitTest, 600);
  }

  gameLoop.start();
}

initGame();

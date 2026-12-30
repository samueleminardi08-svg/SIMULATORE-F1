import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPhysicsDiagnosticSuite } from '../src/physics/PhysicsDiagnostics.js';
import { GameLoop } from '../src/core/GameLoop.js';
import {
  LiveDeltaTracker,
  computeLiveTelemetryDelta,
  savePersonalBestDeltaRef,
} from '../src/telemetry/LiveDeltaTracker.js';
import { InputManager } from '../src/input/InputManager.js';
import { stepVirtualInput } from '../src/input/VirtualInputFilter.js';
import { LoadingScreenManager } from '../src/ui/LoadingScreenManager.js';
import { WorldState } from '../src/core/WorldState.js';
import { computeBotInput } from '../src/ai/BotController.js';
import { ALL_TRACKS, getTrackById, CALENDAR_2026_TRACKS } from '../src/tracks/calendar2026/index.js';
import { getTrackBiomeConfig } from '../src/tracks/TrackBiomes.js';
import { TRACK_SCENERY_PROFILES, getTrackSceneryProfile } from '../src/tracks/TrackSceneryProfiles.js';
import { createTrackSurface, normalizeSectorSplits, queryTrackSurface, queryTrackSurfaceInto } from '../src/tracks/TrackSurface.js';
import { resolveTrackBarrierCollision } from '../src/physics/Collisions.js';
import {
  TRACK_RECORDS_S2_FIX_KEY,
  TRACK_RECORDS_STORAGE_KEY,
  evaluateLapRecord,
  evaluateSectorRecord,
  loadAllTrackRecords,
} from '../src/career/TrackRecordsStorage.js';
import {
  ACCOUNTS_REGISTRY_KEY,
  GLOBAL_WIPE_FLAG_KEY,
  LEGACY_GLOBAL_STORAGE_KEYS,
  createPersonalAccount,
  getActiveAccount,
  initAccountSystem,
  resetActiveAccountAllData,
  switchPersonalAccount,
} from '../src/career/AccountStorage.js';
import { loadCareerState, saveCareerState } from '../src/career/CareerStorage.js';
import { RoomManager } from '../src/network/RoomManager.js';
import { F1_2026_DRIVERS } from '../src/config/f1_2026_data.js';
import {
  VEHICLE_PHYSICS_PROFILES,
  getVehiclePhysicsProfile,
  resolveVehicleClassId,
} from '../src/config/vehiclePhysicsProfiles.js';
import {
  createCarTimingState,
  createSessionTimingState,
  recordTrackLimitViolation,
  updateCarTiming,
} from '../src/race/TimingSystem.js';
import { getEffectiveTotalProgress, updateRaceState } from '../src/race/RaceManager.js';
import {
  MIN_PIT_RELEASE_INTERVAL_S,
  PIT_EXIT_GATE_INTERVAL_S,
  getCarPitGarage,
  handleAutoPitBoxControl,
} from '../src/race/PitLaneManager.js';
import {
  createInitialQualifyingState,
  finalizeQualifyingStage,
  isDriverEliminatedInQualifying,
  updateQualifyingState,
} from '../src/race/QualifyingManager.js';
import {
  PIT_ARCHITECTURE_STYLES,
  PIT_LANE_CONFIG_BY_TRACK,
  getPitLaneConfig,
} from '../src/tracks/PitLaneConfig.js';
import {
  computeDeltaSeries,
  computeLapSummaryStats,
  exportTelemetryCsv,
  interpolateSampleAtProgress,
  parseTelemetryJson,
  serializeTelemetryJson,
} from '../src/telemetry/TelemetryFormat.js';
import { LapTelemetryRecorder } from '../src/telemetry/LapTelemetryRecorder.js';
import {
  deleteSavedTelemetry,
  findSavedTelemetriesByTrack,
  listSavedTelemetries,
  saveTelemetryToLibrary,
} from '../src/telemetry/TelemetryLibraryStorage.js';
import { CloudSyncService, LOCAL_CLOUD_DB_KEY } from '../src/cloud/CloudSyncService.js';
import {
  evaluateExitTunnelProfile,
  isInsidePitFootprint,
  queryPitLaneInto,
} from '../src/tracks/PitLaneGeometry.js';
import { buildTrackMeshGroup, buildTrackPreviewMeshGroup, evaluateGrassMeshHeightAt } from '../src/tracks/TrackBuilder.js';
import {
  WIND_INTENSITY_PRESETS,
  buildTrackWindExposureProfile,
  evaluateWindAtTime,
  normalizeWindConfig,
  sampleWindForCar,
} from '../src/physics/WindSystem.js';
import { WeatherAndTireFx, WEATHER_FX_CONFIG } from '../src/rendering/WeatherAndTireFx.js';
import { createInitialCarState, stepCarPhysics } from '../src/physics/CarPhysics.js';
import { DEFAULT_KEYBINDINGS, KEYBIND_ACTIONS } from '../src/config/keybindings.js';
import { createF1CarMesh } from '../src/cars/CarModel3D.js';
import { PitGuideOverlay3D } from '../src/rendering/PitGuideOverlay3D.js';
import { PitStopAnimator3D } from '../src/rendering/PitStopAnimator3D.js';
import {
  buildTrackWater3D,
  filterValidWaterPolygons,
  resolveWaterPolygonY,
} from '../src/tracks/TrackWater3D.js';
import * as THREE from 'three';
import {
  AdaptiveQualityController,
  GRAPHICS_QUALITY_PRESETS,
  getGraphicsQualityConfig,
  resolveEffectiveQualityConfig,
} from '../src/rendering/GraphicsQualityConfig.js';
import { getGt7SdrShaderConstants, gt7ToneMapSdr } from '../src/rendering/Gt7ToneMapping.js';
import { RODIN_LANDMARK_SLOTS, buildTrackLandmarks3D } from '../src/tracks/TrackLandmarks3D.js';
import { RODIN_BATCH1_CATALOG } from './import-rodin-glbs.mjs';
import {
  SURFACE_AA_TILES,
  SURFACE_DETAIL_LOOKS,
  SURFACE_MOTION_FADE_TILES,
  setSurfaceDetailQuality,
  setSurfaceMotion,
  surfaceDetailQuality,
  surfaceMotion,
} from '../src/rendering/SurfaceDetailShader.js';
import {
  DRY_ROUGHNESS,
  EDGE_DUST_ROUGHNESS,
  PUDDLE_FULL_MM,
  PUDDLE_START_MM,
  RUBBER_ALBEDO,
  RUBBER_ROUGHNESS,
  applyAsphaltSheenAndWet,
  asphaltWetUniforms,
  computePuddleReliefGrid,
  createTrackAsphaltMask,
  setAsphaltWetFloodlights,
  setAsphaltWetQuality,
  setAsphaltWetState,
  setAsphaltWetWakes,
  standingWaterLevel,
} from '../src/rendering/AsphaltSheenAndWet.js';
import {
  LEAF_ALPHA_PER_MIP,
  LEAF_SPECULAR_SCALE,
  applyLeafShading,
} from '../src/rendering/LeafShading.js';
import {
  applyStructureDetail,
  applyTracksideWetness,
  setStructureDetailQuality,
  setStructureNightFactor,
  setTracksideWetness,
  structureDetailUniforms,
  upgradeToPhysicalMaterial,
} from '../src/rendering/StructureDetailShader.js';
import { applySurfaceDetail } from '../src/rendering/SurfaceDetailShader.js';
import { SKY_PRESET_LIST, SKY_PRESETS, getPhysicalAtmosphereParams } from '../src/rendering/SkyPresets.js';
import { DaySkyDome } from '../src/rendering/DaySkyDome.js';
import { computeTrackPropsLayout } from '../src/tracks/TrackProps3D.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function runAllTests() {
  console.log('=== 1. PhysicsDiagnosticSuite (7 deterministic scenarios) ===');
  const suite = runPhysicsDiagnosticSuite();
  for (const [name, result] of Object.entries(suite)) {
    if (name === 'tickRateHz') continue;
    const assertions = result?.assertions;
    if (assertions && typeof assertions === 'object') {
      for (const [key, passed] of Object.entries(assertions)) {
        assert.equal(passed, true, `Assertion failed in ${name}.${key}`);
      }
      console.log(`  PASS ${name} (${Object.keys(assertions).length} assertions)`);
    } else {
      assert.ok(result, `Missing result for ${name}`);
      console.log(`  PASS ${name}`);
    }
  }

  console.log('=== 2. 22-car Multi-Track Simulation Smoke Test (120 ticks, zero NaN) ===');
  const smokeTracks = [
    CALENDAR_2026_TRACKS[0],
    CALENDAR_2026_TRACKS.find((t) => t.id.includes('monaco')) || CALENDAR_2026_TRACKS[7],
    CALENDAR_2026_TRACKS.find((t) => t.id.includes('vegas')) || CALENDAR_2026_TRACKS[21],
  ];
  for (const track of smokeTracks) {
    const trackId = track.id;
    assert.ok(track, `Track ${trackId} must exist`);
    const ws = new WorldState(track);
    ws.startSession({
      mode: 'race',
      trackId,
      weather: 'dry',
      difficultyId: 'realistic',
      raceLaps: 3,
      physicsSettings: { botAiLevel: 100 },
    });
    // Accelera subito la griglia per simulare macchine in movimento
    ws.raceState.status = 'racing';
    ws.raceState.gridWaitTimer = 0;
    const carsList = Object.values(ws.cars);
    for (const car of carsList) {
      car.pitControlsLocked = false;
    }

    const dt = 1 / 60;
    const input = { player_1: { forward: true, backward: false, left: false, right: false } };
    for (let tick = 0; tick < 120; tick++) {
      ws.step(input, dt, 'player_1');
    }

    assert.equal(carsList.length, 22, `${trackId} must have 22 cars`);
    assert.equal(ws.raceState.standings.length, 22, `${trackId} standings must have 22 entries`);
    for (const car of carsList) {
      assert.ok(Number.isFinite(car.x) && Number.isFinite(car.y) && Number.isFinite(car.z), `${car.id} non-finite coords on ${trackId}`);
      assert.ok(Number.isFinite(car.forwardSpeed) && Number.isFinite(car.heading), `${car.id} non-finite speed/heading on ${trackId}`);
    }
    console.log(`  PASS ${trackId} (22 cars x 120 ticks clean)`);
  }

  console.log('=== 3. Regression Checks (Snapshots, MP Disconnect, Skip Votes, Zero-GC Queries, Racelines) ===');
  const monza = CALENDAR_2026_TRACKS.find((t) => t.id.includes('monza')) || getTrackById('monza');
  const ws = new WorldState(monza);
  ws.startSession({
    mode: 'qualifying',
    trackId: monza.id,
    humanPlayers: [
      { carId: 'player_1', playerName: 'P1', teamId: 'ferrari', isHost: true },
      { carId: 'player_2', playerName: 'P2', teamId: 'mclaren', isHost: false },
    ],
  });

  // Verifica che i voti skip 'stage' non vengano promossi silenziosamente a 'all'
  const vote1 = ws.registerQualifyingSkipVote('player_1', 'all');
  assert.equal(vote1.executed, false, 'First vote must wait for second human player');
  const voteRes = ws.registerQualifyingSkipVote('player_2', 'stage');
  assert.equal(voteRes.action, 'stage', 'Skip vote action must resolve to stage when player votes stage');
  assert.ok(ws.qualifyingState !== null, 'Stage skip must keep qualifyingState active instead of skipping all to race');
  assert.equal(ws.qualifyingState.skipVotes.requestedAction, 'stage', 'skipVotes.requestedAction must remain stage');

  // Verifica deep clone snapshot senza _cachedTrackQuery e con aeroTire completo
  const snap = ws.getSnapshot();
  assert.equal(Object.keys(snap.cars).length, 22, 'Snapshot must contain all 22 cars');
  const snapP1 = snap.cars.player_1;
  assert.equal('_cachedTrackQuery' in snapP1, false, '_cachedTrackQuery must be stripped from snapshot');
  assert.ok(snapP1.aeroTire?.wheelLocked && snapP1.aeroTire?.wheelSlipRatio && snapP1.aeroTire?.wheelFlatSpot, 'aeroTire sub-objects must exist in snapshot');
  snapP1.aeroTire.wheelLocked.fl = true;
  assert.notEqual(ws.getCar('player_1').aeroTire.wheelLocked.fl, true, 'Snapshot clone must not mutate live aeroTire.wheelLocked');

  // Verifica disconnessione client multiplayer trasformata in AI senza drop macchina
  const discChanged = ws.handleRemotePlayerDisconnect('player_2');
  const p2After = ws.getCar('player_2');
  assert.equal(discChanged, true, 'handleRemotePlayerDisconnect must report true');
  assert.equal(p2After.isBot, true, 'Disconnected remote car must have isBot=true');
  assert.equal(ws.qualifyingState.skipVotes.requiredPlayers.includes('player_2'), false, 'Disconnected carId must be removed from requiredPlayers');

  // Verifica query zero-GC track + pit lane
  const surface = createTrackSurface(monza, 800);
  const trackOut = {};
  queryTrackSurfaceInto(surface, surface.samples[0].x, surface.samples[0].z, 0, trackOut);
  assert.ok(Number.isFinite(trackOut.arcDistance) && Number.isFinite(trackOut.lateralOffset), 'queryTrackSurfaceInto must populate numeric fields');
  if (surface.pitLane) {
    const ps = surface.pitLane.samples[Math.floor(surface.pitLane.samples.length / 2)];
    const side = surface.pitLane.sideSign;
    const pitOut = {};
    queryPitLaneInto(
      surface.pitLane,
      ps.trackX + ps.trackNx * side * ps.fastLaneCenter,
      ps.trackZ + ps.trackNz * side * ps.fastLaneCenter,
      null,
      pitOut
    );
    assert.ok(pitOut.inPitLane && Number.isFinite(pitOut.sMeters), 'queryPitLaneInto must populate numeric fields');
  }

  // Verifica copertura JSON raceline per tutti i 24 circuiti
  for (const t of CALENDAR_2026_TRACKS) {
    const rlPath = path.join(ROOT, 'public', 'assets', 'racelines', `${t.id}.json`);
    assert.ok(fs.existsSync(rlPath), `Missing raceline JSON for track ${t.id}`);
  }
  console.log(`  PASS all regression checks & ${CALENDAR_2026_TRACKS.length}/24 raceline JSON files present`);

  console.log('=== 4. Step 2 WebGL2 Rendering Pipeline (GraphicsQualityConfig & GT7 Tone Mapping) ===');
  for (const deletedRel of [
    'src/rendering/TracksideGrass3D.js',
    'src/rendering/PhysicalSkyManager.js',
    'src/rendering/webgpu/WebGpuGrassBlades.js',
    'src/rendering/webgpu/WebGpuOffroadMap.js',
    'src/rendering/webgpu/WebGpuRendererAdapter.js',
  ]) {
    assert.equal(
      fs.existsSync(path.join(ROOT, deletedRel)),
      false,
      `Deleted dead/heavy module must stay removed: ${deletedRel}`
    );
  }

  for (const qid of ['low', 'medium', 'high', 'ultra']) {
    const cfg = getGraphicsQualityConfig(qid);
    assert.equal(cfg.id, qid, `Preset ${qid} must resolve cleanly`);
    const eff = resolveEffectiveQualityConfig(qid);
    assert.equal(eff.rendererBackend, 'webgl2', `Preset ${qid} must run natively on WebGL2`);
    assert.equal(eff.usingWebGpuFallback, false, `Preset ${qid} must not have WebGPU fallback`);
    assert.ok(eff.shadows.mapSize >= 512 && eff.shadows.mapSize <= 2048);
  }
  assert.equal(GRAPHICS_QUALITY_PRESETS.low.postProcessing, false, 'Low preset must bypass EffectComposer');
  assert.equal(GRAPHICS_QUALITY_PRESETS.medium.postProcessing, true, 'Medium preset must enable EffectComposer');
  assert.equal(GRAPHICS_QUALITY_PRESETS.low.ao.enabled, false, 'Low preset must disable SAO');
  assert.equal(GRAPHICS_QUALITY_PRESETS.medium.ao.enabled, false, 'Medium preset must disable SAO for 60 FPS');
  assert.equal(GRAPHICS_QUALITY_PRESETS.high.ao.enabled, true, 'High preset must enable SAO');
  assert.equal(GRAPHICS_QUALITY_PRESETS.high.ao.samples, 8, 'High preset must use 8 SAO samples');
  assert.equal(GRAPHICS_QUALITY_PRESETS.ultra.ao.samples, 12, 'Ultra preset must use 12 SAO samples');
  assert.equal(GRAPHICS_QUALITY_PRESETS.high.shadows.softShadows, false, 'High preset must use fast hardware PCF');
  assert.equal(GRAPHICS_QUALITY_PRESETS.ultra.shadows.softShadows, true, 'Ultra preset must enable soft PCSS');
  assert.equal(GRAPHICS_QUALITY_PRESETS.low.garageReflector, false, 'Low preset must disable Garage Reflector');
  assert.equal(GRAPHICS_QUALITY_PRESETS.high.garageReflector, true, 'High preset must enable Garage Reflector');
  assert.ok(
    GRAPHICS_QUALITY_PRESETS.low.cullDistanceScale < GRAPHICS_QUALITY_PRESETS.medium.cullDistanceScale &&
      GRAPHICS_QUALITY_PRESETS.medium.cullDistanceScale < GRAPHICS_QUALITY_PRESETS.high.cullDistanceScale &&
      GRAPHICS_QUALITY_PRESETS.high.cullDistanceScale < GRAPHICS_QUALITY_PRESETS.ultra.cullDistanceScale,
    'Cull distance scale must strictly increase across low < medium < high < ultra'
  );
  assert.ok(
    GRAPHICS_QUALITY_PRESETS.low.pixelRatioScale < GRAPHICS_QUALITY_PRESETS.medium.pixelRatioScale &&
      GRAPHICS_QUALITY_PRESETS.medium.maxPixelRatio < GRAPHICS_QUALITY_PRESETS.high.maxPixelRatio &&
      GRAPHICS_QUALITY_PRESETS.high.pixelRatioScale < GRAPHICS_QUALITY_PRESETS.ultra.pixelRatioScale,
    'Resolution scale / cap must strictly differentiate low, medium, high, and ultra'
  );
  assert.ok(
    GRAPHICS_QUALITY_PRESETS.low.aiLod1DistM < GRAPHICS_QUALITY_PRESETS.medium.aiLod1DistM &&
      GRAPHICS_QUALITY_PRESETS.medium.aiLod1DistM < GRAPHICS_QUALITY_PRESETS.high.aiLod1DistM &&
      GRAPHICS_QUALITY_PRESETS.high.aiLod1DistM < GRAPHICS_QUALITY_PRESETS.ultra.aiLod1DistM,
    'AI LOD1/LOD2 threshold distances must strictly increase across low < medium < high < ultra'
  );

  const realEnvLoaderSrc = fs.readFileSync(path.join(ROOT, 'src/tracks/RealEnvironmentLoader.js'), 'utf8');
  assert.equal(realEnvLoaderSrc.includes('assetManager3D.resolvePublicUrl'), true, 'RealEnvironmentLoader must resolve public assets via assetManager3D.resolvePublicUrl');
  assert.equal(realEnvLoaderSrc.includes('import.meta.env?.BASE_URL'), false, 'RealEnvironmentLoader must not depend on import.meta.env.BASE_URL (breaks unbundled GitHub Pages)');

  const assetMgrSrc = fs.readFileSync(path.join(ROOT, 'src/rendering/AssetManager3D.js'), 'utf8');
  assert.equal(assetMgrSrc.includes('setDecoderConfig'), false, 'AssetManager3D must not call deprecated DRACOLoader.setDecoderConfig');

  const mainCssSrc = fs.readFileSync(path.join(ROOT, 'src/styles/main.css'), 'utf8');
  assert.equal(/backdrop-filter\s*:\s*blur\(/i.test(mainCssSrc), false, 'src/styles/main.css must not use expensive GPU backdrop-filter blur overlays');

  const aiLod2Car = createF1CarMesh({ teamId: 'mclaren', isPlayerCar: false });
  aiLod2Car.setLodState(false, false, true);
  assert.equal(
    aiLod2Car.bodyGroup.getObjectByName('AiLod2Group')?.visible,
    true,
    'AI car far LOD2 must activate and show AiLod2Group'
  );
  aiLod2Car.setLodState(true, true, false);
  assert.equal(
    aiLod2Car.bodyGroup.getObjectByName('AiLod2Group')?.visible,
    false,
    'AI car returning close to LOD0 must hide AiLod2Group'
  );
  aiLod2Car.dispose();

  const adaptive = new AdaptiveQualityController();
  for (let i = 0; i < 60; i++) adaptive.update(1 / 20);
  assert.equal(adaptive.rung, 0, 'AdaptiveQualityController must never silently downgrade user quality preset');

  const gt0 = gt7ToneMapSdr(0, 0, 0);
  assert.deepEqual(gt0, [0, 0, 0], 'GT7 black must map strictly to [0,0,0]');
  const gtNan = gt7ToneMapSdr(Number.NaN, Number.POSITIVE_INFINITY, -1);
  assert.deepEqual(gtNan, [0, 0, 0], 'GT7 non-finite/negative input must clamp safely to [0,0,0]');
  const gtMid = gt7ToneMapSdr(0.5, 0.5, 0.5);
  const gtHdr = gt7ToneMapSdr(10.0, 2.0, 0.2);
  const gtPeak = gt7ToneMapSdr(100.0, 100.0, 100.0);
  for (const ch of [...gtMid, ...gtHdr, ...gtPeak]) {
    assert.ok(Number.isFinite(ch) && ch >= 0 && ch <= 1, 'GT7 SDR output must stay finite in [0,1]');
  }
  assert.ok(gtPeak[0] > gtMid[0], 'GT7 luminance must remain monotonic');
  console.log('  PASS GraphicsQualityConfig & Gt7ToneMapping checks');

  console.log('=== 5. Fase 2 Surface Detail & Asphalt Wet Pipeline ===');
  assert.deepEqual([...SURFACE_AA_TILES], [0.14, 0.42], 'SURFACE_AA_TILES must preserve long-range asphalt grain');
  assert.deepEqual([...SURFACE_MOTION_FADE_TILES], [0.65, 2.40], 'SURFACE_MOTION_FADE_TILES must keep motion floor at speed');
  assert.equal(SURFACE_DETAIL_LOOKS.asphalt.tileM, 1.8, 'Asphalt micro scale must be 1.8m');
  assert.ok(SURFACE_DETAIL_LOOKS.asphalt.fadeFarM >= 90, 'Asphalt micro detail must reach >= 90m');
  assert.equal(DRY_ROUGHNESS, 0.86);
  assert.equal(RUBBER_ROUGHNESS, 0.44);
  assert.equal(EDGE_DUST_ROUGHNESS, 0.94);
  assert.equal(RUBBER_ALBEDO, 0.82);

  for (const kind of ['asphalt', 'pit_asphalt', 'kerb', 'gravel', 'grass', 'concrete']) {
    const look = SURFACE_DETAIL_LOOKS[kind];
    assert.ok(look && look.textureId, `Missing surface detail look for ${kind}`);
    assert.ok(look.tileM > 0 && look.fadeFarM > look.fadeNearM && look.fadeNearM > 0, `Invalid look range for ${kind}`);
  }
  setSurfaceDetailQuality(false);
  assert.equal(surfaceDetailQuality.value, 0, 'Surface detail quality must toggle off');
  setSurfaceDetailQuality(true);
  assert.equal(surfaceDetailQuality.value, 1, 'Surface detail quality must toggle on');
  setSurfaceMotion(0.45, -0.32);
  assert.ok(Math.abs(surfaceMotion.value.x - 0.45) < 1e-6 && Math.abs(surfaceMotion.value.y + 0.32) < 1e-6);
  setSurfaceMotion(Number.NaN, 100);
  assert.deepEqual([surfaceMotion.value.x, surfaceMotion.value.y], [0, 0], 'Invalid/teleport motion must reset to [0,0]');

  assert.equal(standingWaterLevel(0), 0);
  assert.equal(standingWaterLevel(PUDDLE_START_MM), 0);
  assert.equal(standingWaterLevel(PUDDLE_FULL_MM), 1);
  assert.ok(standingWaterLevel(1.2) > 0 && standingWaterLevel(1.2) < 1);

  const spa = getTrackById('spa_2026');
  const spaSurface = createTrackSurface(spa, 800);
  const monzaRelief = computePuddleReliefGrid(surface);
  const spaRelief = computePuddleReliefGrid(spaSurface);
  for (const grid of [monzaRelief, spaRelief]) {
    assert.ok(grid.samples.length > 50, 'Puddle relief grid must sample full circuit');
    assert.ok(grid.minVal >= 0 && grid.maxVal <= 1, 'Relief values must stay bounded in [0,1]');
    assert.ok(grid.maxVal > grid.minVal, 'Relief must vary topographically across track');
  }

  const mask = createTrackAsphaltMask(spaSurface, { size: 1024 });
  assert.ok(mask.worldSize.x === mask.worldSize.y && mask.worldSize.x > 100, 'Asphalt mask bounds must be square & world-sized');
  assert.ok(Number.isFinite(mask.worldMin.x) && Number.isFinite(mask.worldMin.y));
  assert.ok(mask.texture, 'Asphalt mask must provide fallback texture in Node headless');

  // Verify Step 3 multi-scale dry+wet shader injection for track vs pit lane
  const trackMat = new THREE.MeshPhysicalMaterial({ color: 0x9298a2, roughness: 0.86 });
  assert.equal(applyAsphaltSheenAndWet(trackMat, mask, { isPitLane: false }), true);
  const mockTrackShader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <worldpos_vertex>',
    fragmentShader:
      '#include <common>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_maps>\n#include <lights_fragment_end>',
  };
  trackMat.onBeforeCompile(mockTrackShader, null);
  assert.ok(mockTrackShader.vertexShader.includes('attribute vec3 aTrackMeta'), 'Track shader must bind aTrackMeta');
  assert.ok(mockTrackShader.fragmentShader.includes('vF1TrackMeta'), 'Track fragment must read vF1TrackMeta');
  assert.ok(mockTrackShader.fragmentShader.includes('f1MacroTone'), 'Asphalt shader must apply macro variation');
  assert.ok(mockTrackShader.fragmentShader.includes('f1BrakeMark'), 'Asphalt shader must apply braking zone marks');
  assert.ok(mockTrackShader.fragmentShader.includes('f1DrySheen'), 'Asphalt shader must shape dry grazing sheen');
  trackMat.dispose();

  const pitMat = new THREE.MeshPhysicalMaterial({ color: 0x8a919c, roughness: 0.86 });
  assert.equal(applyAsphaltSheenAndWet(pitMat, mask, { isPitLane: true }), true);
  const mockPitShader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <worldpos_vertex>',
    fragmentShader:
      '#include <common>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_maps>\n#include <lights_fragment_end>',
  };
  pitMat.onBeforeCompile(mockPitShader, null);
  assert.ok(!mockPitShader.vertexShader.includes('attribute vec3 aTrackMeta'), 'Pit lane shader must not bind missing aTrackMeta');
  pitMat.dispose();

  // Verify per-vertex aTrackMeta encoding on built Monza asphalt mesh
  const monzaBuiltCheck = buildTrackMeshGroup(getTrackById('monza_2026'), { maxAnisotropy: 4 });
  const monzaAsphaltMesh = monzaBuiltCheck.group.children[3];
  const metaAttr = monzaAsphaltMesh?.geometry?.getAttribute?.('aTrackMeta');
  assert.ok(metaAttr && metaAttr.itemSize === 3 && metaAttr.count > 1000, 'Built asphalt mesh must carry aTrackMeta');
  let maxGroove = 0;
  let maxBraking = 0;
  let maxEdgeDust = 0;
  for (let i = 0; i < metaAttr.count; i++) {
    maxGroove = Math.max(maxGroove, metaAttr.getX(i));
    maxBraking = Math.max(maxBraking, metaAttr.getY(i));
    maxEdgeDust = Math.max(maxEdgeDust, metaAttr.getZ(i));
  }
  assert.ok(maxGroove > 0.85, `Expected rubberGroove peak > 0.85, got ${maxGroove}`);
  assert.ok(maxBraking > 0.25, `Expected brakingZone peak > 0.25, got ${maxBraking}`);
  assert.ok(maxEdgeDust > 0.75, `Expected edgeDust peak > 0.75, got ${maxEdgeDust}`);
  monzaBuiltCheck.disposePbr();

  assert.ok(
    SKY_PRESETS.clear_day.asphaltEnvIntensity >= 0.12 && SKY_PRESETS.clear_day.asphaltEnvIntensity <= 0.25,
    'Clear day matte asphaltEnvIntensity must stay restrained in [0.12, 0.25] (LibreCorsa style)'
  );
  assert.ok(
    SKY_PRESETS.clear_day.asphaltSpecularIntensity >= 0.12 && SKY_PRESETS.clear_day.asphaltSpecularIntensity <= 0.25,
    'Clear day matte asphaltSpecularIntensity must stay restrained in [0.12, 0.25] (no mirror glare)'
  );

  setAsphaltWetQuality('low');
  assert.equal(asphaltWetUniforms.uPuddleQuality.value, 0);
  setAsphaltWetQuality('high');
  assert.equal(asphaltWetUniforms.uPuddleQuality.value, 2);
  setAsphaltWetState({ wetness: 0.9, lineWetness: 0.7, waterLevel: 0.6, lineWaterLevel: 0.3, rainIntensity: 0.85 });
  assert.ok(asphaltWetUniforms.uWetness.value > 0.85 && asphaltWetUniforms.uRainIntensity.value > 0.8);
  setAsphaltWetFloodlights([{ x: 10, y: 18, z: -20, radius: 2, r: 1.5, g: 1.6, b: 2.0 }]);
  assert.equal(asphaltWetUniforms.uWetLampCount.value, 1);
  setAsphaltWetWakes([{ x: 0, z: 0, radius: 3.5, strength: 0.9 }]);
  assert.equal(asphaltWetUniforms.uWakeCount.value, 1);
  setAsphaltWetState({ wetness: 0, lineWetness: 0, waterLevel: 0, lineWaterLevel: 0, rainIntensity: 0 });
  setAsphaltWetFloodlights(null);
  setAsphaltWetWakes(null);
  mask.dispose();
  console.log('  PASS SurfaceDetailShader & AsphaltSheenAndWet checks');

  console.log('6. Running Fase 3 Nature, StructureDetail, No-Grass & TrackWater checks...');

  // 6a. LeafShading: continuous normal (no back-face flip), mip alpha scaling, Fresnel specular cut & chaining
  const leafMat = new THREE.MeshStandardMaterial({
    map: new THREE.Texture(),
    alphaTest: 0.4,
    roughness: 0.8,
  });
  let dummyPrevCalled = false;
  leafMat.onBeforeCompile = () => {
    dummyPrevCalled = true;
  };
  leafMat.customProgramCacheKey = () => 'prev-leaf';
  assert.equal(applyLeafShading(leafMat, { isFoliage: true }), true);
  assert.equal(applyLeafShading(leafMat, { isFoliage: true }), false, 'LeafShading must guard against double patching');
  const mockLeafShader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader:
      '#include <common>\n#include <normal_fragment_begin>\n#include <lights_physical_fragment>\n#include <aomap_fragment>\n#include <alphatest_fragment>',
  };
  leafMat.onBeforeCompile(mockLeafShader, null);
  assert.equal(dummyPrevCalled, true, 'LeafShading must chain prior onBeforeCompile hooks');
  assert.ok(!mockLeafShader.fragmentShader.includes('normal *= faceDirection;'), 'Foliage must strip back-face normal flip');
  assert.ok(mockLeafShader.fragmentShader.includes('textureSize( map, 0 )'), 'Foliage must include mip-level alpha scaling');
  assert.ok(mockLeafShader.fragmentShader.includes('uF1LeafSpecularScale'), 'Foliage must attenuate Fresnel specular');
  assert.equal(mockLeafShader.uniforms.uF1LeafSpecularScale.value, LEAF_SPECULAR_SCALE);
  assert.equal(mockLeafShader.uniforms.uF1LeafAlphaPerMip.value, LEAF_ALPHA_PER_MIP);
  leafMat.dispose();

  // 6b. StructureDetailShader: EON upgrade, chaining with SurfaceDetailShader & uniforms
  const rawConcreteMat = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.85 });
  const physConcreteMat = upgradeToPhysicalMaterial(rawConcreteMat, { diffuseRoughness: 0.5 });
  assert.equal(physConcreteMat.isMeshPhysicalMaterial, true);
  assert.equal(physConcreteMat.diffuseRoughness, 0.5);
  applySurfaceDetail(physConcreteMat, 'concrete');
  assert.equal(
    applyStructureDetail(physConcreteMat, { kind: 'concrete', nightWindows: true }),
    true
  );
  assert.equal(applyTracksideWetness(physConcreteMat, 'hard'), false, 'StructureDetail already provides wetness');
  setStructureDetailQuality('low');
  assert.equal(structureDetailUniforms.uF1StrDetail.value, 0.0);
  setStructureDetailQuality('high');
  assert.equal(structureDetailUniforms.uF1StrDetail.value, 1.0);
  setStructureNightFactor(1.0);
  assert.equal(structureDetailUniforms.uF1StrNight.value, 1.0);
  setTracksideWetness(0.85);
  assert.ok(Math.abs(structureDetailUniforms.uF1TrackWet.value - 0.85) < 1e-6);
  setStructureNightFactor(0);
  setTracksideWetness(0);
  physConcreteMat.dispose();
  rawConcreteMat.dispose();

  // 6c. Zero procedural/GLB grass blades across circuits (removed per Step 2)
  const monzaData = getTrackById('monza_2026');
  const monzaBiome = getTrackBiomeConfig(monzaData);
  const monzaPropsLayout = computeTrackPropsLayout(surface, monzaBiome, monzaData);
  assert.equal(
    Array.isArray(monzaPropsLayout.grass) ? monzaPropsLayout.grass.length : 0,
    0,
    'TrackProps3D must emit 0 grass_medium_01 tufts'
  );
  assert.ok(
    monzaPropsLayout.trees.length >= 250,
    `Monza must keep rich trackside forest density (>= 250 trees, got ${monzaPropsLayout.trees.length})`
  );

  // 6d. TrackWater3D: custom 3-tier wave/glitter uniforms + quality & time progression
  const monacoData = getTrackById('monaco_2026');
  const monacoBiome = getTrackBiomeConfig(monacoData);
  const waterCtrl = buildTrackWater3D(null, monacoBiome, monacoData, {
    water: {
      seaLevelY: -1.5,
      colorHex: 0x0e5a7a,
      polygons: [{ kind: 'harbor', points: [[0, 0], [40, 0], [40, 40], [0, 40]], y: -1.5 }],
      yachtBerths: [],
    },
  });
  assert.ok(waterCtrl.group.children.length >= 1, 'TrackWater3D must build water polygon mesh');
  waterCtrl.setQuality('low');
  assert.equal(waterCtrl.uniforms.uF1WaterDetail.value, 0.0);
  waterCtrl.setQuality('medium');
  assert.equal(waterCtrl.uniforms.uF1WaterDetail.value, 0.5);
  waterCtrl.setQuality('high');
  assert.equal(waterCtrl.uniforms.uF1WaterDetail.value, 1.0);
  waterCtrl.setQuality('ultra');
  assert.equal(waterCtrl.uniforms.uF1WaterDetail.value, 1.0);
  const t0 = waterCtrl.uniforms.uF1WaterTime.value;
  waterCtrl.update(0.25);
  assert.ok(waterCtrl.uniforms.uF1WaterTime.value > t0, 'TrackWater3D update must advance shader wave time');
  waterCtrl.dispose();

  console.log('  PASS Fase 3 Nature, StructureDetail, No-Grass & TrackWater checks');

  console.log('7. Running Lean DaySkyDome & LibreCorsa SkyPresets checks...');

  // 7a. All 9 sky presets carry valid daylight/night LibreCorsa energy & unchanged physicsWeather
  assert.equal(SKY_PRESET_LIST.length, 9, 'Expected 9 sky presets');
  for (const preset of SKY_PRESET_LIST) {
    assert.ok(preset.physicalAtmosphere, `Preset ${preset.id} must define physicalAtmosphere`);
    assert.ok(
      preset.physicsWeather === 'dry' || preset.physicsWeather === 'rain',
      `Preset ${preset.id} physicsWeather unchanged`
    );
    assert.ok(preset.sunIntensity > 0.8 && preset.toneMappingExposure >= 0.95, `Preset ${preset.id} must carry calibrated GT7 energy`);
    const params = getPhysicalAtmosphereParams(preset.id);
    assert.equal(typeof params.cloudType, 'string');
    assert.ok(Number.isFinite(params.elevationDeg) && Number.isFinite(params.windVxMs));
  }
  assert.ok(SKY_PRESETS.clear_day.sunIntensity >= 2.8, 'Clear day must use LibreCorsa high-energy sun');
  assert.equal(SKY_PRESETS.rain.physicsWeather, 'rain');
  assert.equal(SKY_PRESETS.heavy_rain.physicsWeather, 'rain');
  assert.equal(SKY_PRESETS.overcast.physicsWeather, 'dry');
  assert.equal(SKY_PRESETS.night_clear.isNight, true);

  // 7b. DaySkyDome visibility and texture readiness helpers
  const dome = new DaySkyDome();
  assert.equal(dome.isTextureReady(), false);
  dome.setVisible(true);
  assert.equal(dome.group.visible, true);
  dome.setVisible(false);
  assert.equal(dome.group.visible, false);
  dome.dispose();

  console.log('  PASS Lean DaySkyDome & LibreCorsa SkyPresets checks');

  console.log('=== 8. Fase 5 Pit Architecture, Yas Marina Tunnel, Dynamic Pit Box & Pit Crew Animator ===');

  // 8a. All 24 circuits define valid pitStyle + 6 signature profiles
  const styleSet = new Set(PIT_ARCHITECTURE_STYLES);
  assert.equal(Object.keys(PIT_LANE_CONFIG_BY_TRACK).length, 24, 'All 24 circuits must configure pit lane');
  for (const [trackId, cfg] of Object.entries(PIT_LANE_CONFIG_BY_TRACK)) {
    assert.ok(styleSet.has(cfg.pitStyle), `${trackId} has invalid pitStyle: ${cfg.pitStyle}`);
  }
  assert.equal(getPitLaneConfig('silverstone_2026').pitStyle, 'wing');
  assert.equal(getPitLaneConfig('monaco_2026').pitStyle, 'monaco_compact');
  assert.equal(getPitLaneConfig('las_vegas_2026').pitStyle, 'vegas_neon');
  assert.equal(getPitLaneConfig('singapore_2026').pitStyle, 'singapore_night');
  assert.equal(getPitLaneConfig('monza_2026').pitStyle, 'monza_historic');
  assert.equal(getPitLaneConfig('yas_marina_2026').pitStyle, 'desert_modern');
  assert.ok(getPitLaneConfig('yas_marina_2026').exitTunnel, 'Yas Marina must configure exitTunnel');

  // 8b. C1 boundary continuity + Yas Marina subterranean tunnel surface/query + barrier continuity
  const ymCfg = getPitLaneConfig('yas_marina_2026');
  const profStart = evaluateExitTunnelProfile(ymCfg.exitTunnel.startS, ymCfg.exitTunnel);
  const profMid = evaluateExitTunnelProfile(
    (ymCfg.exitTunnel.startS + ymCfg.exitTunnel.endS) * 0.5,
    ymCfg.exitTunnel
  );
  const profEnd = evaluateExitTunnelProfile(ymCfg.exitTunnel.endS, ymCfg.exitTunnel);
  assert.equal(profStart.depthM, 0, 'Tunnel entry depth must be 0');
  assert.equal(profEnd.depthM, 0, 'Tunnel exit depth must be 0');
  assert.ok(Math.abs(profStart.slopeY) < 1e-6 && Math.abs(profEnd.slopeY) < 1e-6, 'Tunnel C1 slope must be zero at portals');
  assert.ok(Math.abs(profMid.depthM - ymCfg.exitTunnel.maxDepthM) < 1e-6, 'Tunnel midpoint depth must equal maxDepthM');

  const ymTrack = getTrackById('yas_marina_2026');
  const ymSurface = createTrackSurface(ymTrack, 800);
  assert.ok(ymSurface.pitLane.tunnelSamples.length >= 20, 'Yas Marina must emit subterranean tunnel samples');
  const ymMidTunnel = ymSurface.pitLane.tunnelSamples[Math.floor(ymSurface.pitLane.tunnelSamples.length / 2)];
  const ymPitOut = {};
  queryPitLaneInto(ymSurface.pitLane, ymMidTunnel.x, ymMidTunnel.z, null, ymPitOut);
  assert.equal(ymPitOut.inTunnel, true, 'Midpoint sample must resolve inTunnel=true');
  assert.ok(ymPitOut.elevation < ymPitOut.trackY - 4.5, 'Midpoint tunnel elevation must drop >4.5m under track');
  assert.equal(
    ymSurface.pitLane.mainBarrierSkipMask[ymMidTunnel.trackSampleIndex],
    false,
    'Main track barrier over submerged tunnel must remain closed'
  );

  // 8c. buildTrackMeshGroup across 6 signature tracks (children[0..3] invariant + PitArchitecture3D groups)
  for (const tid of ['yas_marina_2026', 'silverstone_2026', 'monaco_2026', 'las_vegas_2026', 'singapore_2026', 'monza_2026']) {
    const td = getTrackById(tid);
    const built = buildTrackMeshGroup(td, { maxAnisotropy: 4 });
    const grp = built.group;
    assert.ok(grp.children.length >= 4, `${tid} must preserve group.children[0..3]`);
    assert.equal(grp.children[0], built.asphaltMesh || grp.children[0]);
    assert.ok(grp.getObjectByName('PitOverheadGantries'), `${tid} missing PitOverheadGantries`);
    assert.ok(grp.getObjectByName('PitWallEngineerStands'), `${tid} missing PitWallEngineerStands`);
    assert.ok(grp.getObjectByName('PitFiaSignage'), `${tid} missing PitFiaSignage`);
    assert.equal(
      Boolean(grp.getObjectByName('YasMarinaExitTunnel')),
      tid === 'yas_marina_2026',
      `${tid} YasMarinaExitTunnel presence mismatch`
    );
    const archState = grp.userData.updatePitArchitecture?.(0.016, {
      activeCar: tid === 'yas_marina_2026' ? { x: ymMidTunnel.x, y: ymMidTunnel.y, z: ymMidTunnel.z } : null,
    });
    if (tid === 'yas_marina_2026') {
      assert.ok(archState.tunnelFactor > 0.9, 'Yas Marina midpoint tunnelFactor must approach 1');
    }
    built.disposePbr();
  }

  // 8d. PitGuideOverlay3D dynamic stall + seatOnGround + 4-state colors
  const guide = new PitGuideOverlay3D();
  guide.setTrackSurface(ymSurface);
  const ferrariGarage = ymSurface.pitLane.garageByTeamId.ferrari;
  const dummyWorld = { sessionConfig: { mode: 'race', careerTeamId: 'ferrari' }, pitGuideActive: true, pitReleaseStatus: { isGreen: true } };
  const pitCar = {
    teamId: 'ferrari',
    pitState: 'PIT_ENTRY_LANE',
    surface: 'pitlane',
    x: ymSurface.pitLane.entryFrame.x,
    y: ymSurface.pitLane.entryFrame.y,
    z: ymSurface.pitLane.entryFrame.z,
  };
  guide.update({ worldState: dummyWorld, activeCar: pitCar, dt: 0.016 });
  assert.equal(guide.pitBoxState, 'amber');

  pitCar.x = ferrariGarage.pitStopPos.x;
  pitCar.z = ferrariGarage.pitStopPos.z;
  guide.update({ worldState: dummyWorld, activeCar: pitCar, dt: 0.016 });
  assert.equal(guide.pitBoxState, 'green');

  pitCar.pitState = 'PIT_STOPPING';
  pitCar.pitStopElapsed = 0.8;
  pitCar.pitStopDuration = 2.4;
  guide.update({ worldState: dummyWorld, activeCar: pitCar, dt: 0.016 });
  assert.equal(guide.pitBoxState, 'red');

  pitCar.pitStopElapsed = 2.35;
  guide.update({ worldState: dummyWorld, activeCar: pitCar, dt: 0.016 });
  assert.equal(guide.pitBoxState, 'released');

  // Verify seatOnGround plane least squares accuracy
  const planeHeightAt = (px, pz) => 2.0 + 0.1 * (px - ferrariGarage.pitStopPos.x) - 0.05 * (pz - ferrariGarage.pitStopPos.z);
  guide.seatOnGround(planeHeightAt);
  assert.ok(Math.abs(guide._pitBoxGroup.position.y - 2.032) < 1e-3, 'seatOnGround center elevation must fit plane + 0.032m clearance');
  guide.dispose();

  // 8e. PitStopAnimator3D 3-phase rig synchronization & release lights
  const anim = new PitStopAnimator3D();
  let lastCarPitState = null;
  const mockCarMesh = {
    setPitStopVisualState(state) {
      lastCarPitState = { ...state };
    },
  };
  const carMeshesMap = new Map([['p1', mockCarMesh]]);
  const animWorld = {
    pitReleaseStatus: { isGreen: false },
    cars: {
      p1: {
        id: 'p1',
        teamId: 'ferrari',
        color: '#dc0000',
        pitState: 'PIT_STOPPING',
        pitStopElapsed: 0.25,
        pitStopDuration: 2.4,
        nextPitCompound: 'S',
        aeroTire: { compound: 'M' },
        x: ferrariGarage.pitStopPos.x,
        y: ferrariGarage.pitStopPos.y,
        z: ferrariGarage.pitStopPos.z,
        heading: 0,
      },
    },
  };
  anim.update(animWorld, carMeshesMap, 'p1', 0.016);
  assert.equal(anim.group.visible, true);
  assert.ok(lastCarPitState && lastCarPitState.jackLiftM > 0, 'Phase 1 must lift chassis with jack');
  assert.ok(anim._rigs[0].gantryLedMat.color.r > 1.5, 'Phase 1 gantry LED must glow red');

  animWorld.cars.p1.pitStopElapsed = 1.05;
  anim.update(animWorld, carMeshesMap, 'p1', 0.016);
  assert.ok(lastCarPitState.wheelOutOffsetM > 0.4, 'Phase 2 must slide wheels outward for swap');

  animWorld.cars.p1.pitStopElapsed = 2.35;
  anim.update(animWorld, carMeshesMap, 'p1', 0.016);
  assert.ok(anim._rigs[0].gantryLedMat.color.b > 1.5, 'Unsafe release hold must glow blue');

  animWorld.pitReleaseStatus.isGreen = true;
  anim.update(animWorld, carMeshesMap, 'p1', 0.016);
  assert.ok(anim._rigs[0].gantryLedMat.color.g > 1.5, 'Safe release must glow green');

  anim.dispose();
  console.log('  PASS Fase 5 Pit Architecture, Yas Marina Tunnel, Dynamic Pit Box & Pit Crew Animator');

  console.log('=== 9. Pipeline Hyper3D Rodin Landmarks & GT7 Shader Constants ===');

  const gt7Consts = getGt7SdrShaderConstants();
  assert.ok(
    Number.isFinite(gt7Consts.kA) &&
      Number.isFinite(gt7Consts.kB) &&
      Number.isFinite(gt7Consts.kC) &&
      Number.isFinite(gt7Consts.targetUcs) &&
      gt7Consts.inputScale > 0
  );

  // Hyper3D Rodin pipeline files, catalog (18 slots) & all 11 landmark async tags + fallback
  assert.equal(fs.existsSync(path.join(ROOT, 'scripts/blender/prepare_rodin_asset.py')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'scripts/import-rodin-glbs.mjs')), true);
  assert.equal(RODIN_BATCH1_CATALOG.length, 18, 'Batch 1 Rodin catalog must define 18 asset slots');
  assert.equal(RODIN_LANDMARK_SLOTS.length, 11, 'Batch 1 must define 11 iconic landmarks');

  const landmarkTracks = [
    'yas_marina_2026',
    'las_vegas_2026',
    'singapore_2026',
    'suzuka_2026',
    'austin_2026',
    'baku_2026',
    'miami_2026',
    'mexico_2026',
    'montreal_2026',
    'silverstone_2026',
  ];
  const foundLandmarkTags = new Set();
  for (const tid of landmarkTracks) {
    const td = getTrackById(tid);
    const ts = createTrackSurface(td, 640);
    const lmGroup = buildTrackLandmarks3D(ts, getTrackBiomeConfig(td), td);
    lmGroup.traverse((obj) => {
      if (obj.userData?.rodinLandmarkId) {
        foundLandmarkTags.add(obj.userData.rodinLandmarkId);
        assert.ok(obj.children.length > 0, `Landmark ${obj.userData.rodinLandmarkId} must retain procedural fallback children`);
      }
    });
  }
  for (const slot of RODIN_LANDMARK_SLOTS) {
    assert.ok(foundLandmarkTags.has(slot), `Missing Batch 1 landmark tag in scene: ${slot}`);
  }

  console.log('  PASS Pipeline Hyper3D Rodin Landmarks & GT7 Shader Constants');

  console.log('\n--- Test Step 1: GameLoop, InputManager, VirtualInputFilter & LoadingScreenManager ---');

  // 1) GameLoop: un'eccezione in simulation o render NON deve fermare il ciclo requestAnimationFrame
  {
    const origRaf = globalThis.requestAnimationFrame;
    const origCaf = globalThis.cancelAnimationFrame;
    const origPerfNow = globalThis.performance?.now?.bind(globalThis.performance);
    const origErr = console.error;
    const queuedCallbacks = [];
    let nextRafId = 1;
    let fakeNowMs = 1000;
    try {
      globalThis.requestAnimationFrame = (cb) => {
        const id = nextRafId++;
        queuedCallbacks.push({ id, cb });
        return id;
      };
      globalThis.cancelAnimationFrame = () => {};
      if (globalThis.performance) {
        globalThis.performance.now = () => fakeNowMs;
      }
      console.error = () => {};

      let simCalls = 0;
      let renderCalls = 0;
      const loop = new GameLoop({
        onSimulationStep: () => {
          simCalls += 1;
          if (simCalls === 1) throw new Error('Simulated step failure');
        },
        onRender: () => {
          renderCalls += 1;
          if (renderCalls === 1) throw new Error('Simulated render failure');
        },
      });
      loop.start();
      assert.equal(queuedCallbacks.length, 1, 'GameLoop.start() schedules initial RAF');
      fakeNowMs += 20;
      queuedCallbacks.shift().cb(fakeNowMs);
      assert.ok(simCalls >= 1 && renderCalls >= 1, 'First frame executed step and render');
      assert.equal(queuedCallbacks.length, 1, 'Next RAF still scheduled even after step+render threw');
      fakeNowMs += 20;
      queuedCallbacks.shift().cb(fakeNowMs);
      assert.ok(simCalls >= 2 && renderCalls >= 2, 'Second frame executes normally after errors');
      loop.stop();
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCaf;
      if (globalThis.performance && origPerfNow) {
        globalThis.performance.now = origPerfNow;
      }
      console.error = origErr;
    }
  }

  // 2) InputManager: keyup su INPUT non blocca rilascio, ctrl/alt/meta ignorati, visibilitychange/contextmenu resettano
  {
    const winListeners = new Map();
    const docListeners = new Map();
    const fakeDoc = {
      hidden: false,
      addEventListener: (type, fn) => {
        if (!docListeners.has(type)) docListeners.set(type, new Set());
        docListeners.get(type).add(fn);
      },
      removeEventListener: (type, fn) => docListeners.get(type)?.delete(fn),
    };
    const fakeWin = {
      document: fakeDoc,
      addEventListener: (type, fn) => {
        if (!winListeners.has(type)) winListeners.set(type, new Set());
        winListeners.get(type).add(fn);
      },
      removeEventListener: (type, fn) => winListeners.get(type)?.delete(fn),
    };
    const emit = (map, type, evt) => {
      for (const fn of map.get(type) || []) fn(evt);
    };

    const im = new InputManager(fakeWin);
    emit(winListeners, 'keydown', { code: 'KeyW', target: { tagName: 'CANVAS' }, preventDefault() {} });
    assert.equal(im.getInputSnapshot().forward, true);

    // keyup proveniente da un INPUT deve comunque rilasciare KeyW
    emit(winListeners, 'keyup', { code: 'KeyW', target: { tagName: 'INPUT' } });
    assert.equal(im.getInputSnapshot().forward, false, 'keyup must clear _pressedCodes even on INPUT');

    // Ctrl/Alt/Meta non devono incastrare tasti di movimento
    emit(winListeners, 'keydown', { code: 'KeyD', ctrlKey: true, target: { tagName: 'CANVAS' }, preventDefault() {} });
    assert.equal(im.getInputSnapshot().right, false, 'ctrl+KeyD must not latch steering');

    // visibilitychange hidden & contextmenu devono resettare i tasti premuti
    emit(winListeners, 'keydown', { code: 'KeyA', target: { tagName: 'CANVAS' }, preventDefault() {} });
    assert.equal(im.getInputSnapshot().left, true);
    fakeDoc.hidden = true;
    emit(docListeners, 'visibilitychange', {});
    assert.equal(im.getInputSnapshot().left, false, 'visibilitychange hidden resets InputManager');

    emit(winListeners, 'keydown', { code: 'KeyW', target: { tagName: 'CANVAS' }, preventDefault() {} });
    emit(winListeners, 'contextmenu', {});
    assert.equal(im.getInputSnapshot().forward, false, 'contextmenu resets InputManager');

    // Space su bottone HUD fuori dalle modali deve chiamare preventDefault()
    let prevented = false;
    emit(winListeners, 'keydown', {
      code: 'Space',
      target: { tagName: 'BUTTON', closest: () => null },
      preventDefault() {
        prevented = true;
      },
    });
    assert.equal(prevented, true, 'Space on HUD button must call preventDefault');
    im.dispose();
    assert.equal((winListeners.get('contextmenu')?.size ?? 0), 0, 'dispose cleans up contextmenu listener');
    assert.equal((docListeners.get('visibilitychange')?.size ?? 0), 0, 'dispose cleans up visibilitychange listener');
  }

  // 3) VirtualInputFilter: pressione simultanea W+S dà precedenza al freno (brakeInput > 0, throttleInput === 0)
  {
    const testCar = {
      isBot: false,
      throttleInput: 0.85,
      brakeInput: 0,
      steerInput: 0,
      forwardSpeed: 50,
    };
    stepVirtualInput(testCar, { forward: true, backward: true, left: false, right: false }, 1 / 60);
    assert.equal(testCar.throttleInput, 0, 'Simultaneous W+S must cut throttle');
    assert.ok(testCar.brakeInput > 0, 'Simultaneous W+S must engage brake instead of dead coasting');
  }

  // 4) LoadingScreenManager: un errore in prepareFn non deve lasciare isLoading=true o overlay bloccato visibile
  {
    const classes = new Set();
    const attrs = new Map();
    const lsm = new LoadingScreenManager();
    lsm.rootEl = {
      classList: {
        add: (...names) => names.forEach((n) => classes.add(n)),
        remove: (...names) => names.forEach((n) => classes.delete(n)),
        contains: (name) => classes.has(name),
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k),
    };
    const origErr = console.error;
    console.error = () => {};
    try {
      await lsm.runTransition({
        trackData: CALENDAR_2026_TRACKS[0],
        prepareFn: async () => {
          throw new Error('Simulated prepare crash');
        },
      });
    } finally {
      console.error = origErr;
    }
    assert.equal(lsm.isLoading, false, 'LoadingScreenManager must reset isLoading after failure');
    assert.equal(classes.has('is-visible'), false, 'LoadingScreenManager must remove is-visible after failure');
    assert.equal(classes.has('is-hiding'), false, 'LoadingScreenManager must remove is-hiding after failure');
    assert.equal(attrs.get('aria-hidden'), 'true', 'LoadingScreenManager must set aria-hidden=true after failure');
  }

  console.log('  PASS Step 1 Core Loop, InputManager, VirtualInputFilter & LoadingScreenManager');

  console.log('\n--- Test Step 4: Yas Marina 1:1 Underpass Tunnel, Monaco startIdx & 24-Track Grid/Pit Separation ---');
  // 1) Monaco startIdx e posizione box su Boulevard Albert 1er
  {
    const monacoData = getTrackById('monaco_2026');
    const monacoSurface = createTrackSurface(monacoData, 800);
    assert.equal(monacoSurface.startIdx, 0, 'Monaco TrackSurface startIdx must match startTransform');
    assert.equal(monacoSurface.pitLane.startIdx, 0, 'Monaco PitLane startIdx must match startTransform');
    const firstGarage = monacoSurface.pitLane.garages[0];
    assert.ok(
      Math.hypot(firstGarage.centerPos.x - monacoData.startTransform.x, firstGarage.centerPos.z - monacoData.startTransform.z) < 220,
      'Monaco garages must lie on Boulevard Albert 1er near start/finish'
    );
  }

  // 2) Zero sovrapposizioni griglia P1..P22 / finestra ingresso pit su tutti i 24 circuiti
  for (const td of CALENDAR_2026_TRACKS) {
    const surf = createTrackSurface(td, 600);
    assert.ok(
      surf.pitLane.pitWallStartM < -170.3,
      `${td.id} pitWallStartM (${surf.pitLane.pitWallStartM.toFixed(1)}m) must protect P22 slot (-170.3m)`
    );
  }

  // 3) Yas Marina 1:1 underpass Turn 1: curvatura spline >= 29m, volta sotterranea, isolamento verticale & zero teletrasporto rettilineo
  {
    const ymData = getTrackById('yas_marina_2026');
    const ymSurface = createTrackSurface(ymData, 800);
    const pit = ymSurface.pitLane;
    assert.equal(pit.exitTunnel?.mode, 'underpass_turn1', 'Yas Marina must use underpass_turn1 mode');

    const covered = pit.samples.filter((s) => s.isCoveredTunnel);
    assert.ok(covered.length >= 20, 'Yas Marina must emit covered tunnel samples');
    const ceilH = pit.exitTunnel.ceilingHeightM;
    for (const s of covered) {
      assert.ok(s.y + ceilH < s.trackY - 0.5, 'Covered tunnel roof must stay strictly below Turn 1 ground');
    }

    const custom = pit.samples.filter((s) => s.isCustomExitSpline);
    let minR = Infinity;
    for (let i = 1; i < custom.length - 1; i++) {
      const a = custom[i - 1];
      const b = custom[i];
      const c = custom[i + 1];
      const ux = b.x - a.x;
      const uz = b.z - a.z;
      const vx = c.x - b.x;
      const vz = c.z - b.z;
      const dTheta = Math.atan2(Math.abs(ux * vz - uz * vx), Math.max(1e-6, ux * vx + uz * vz));
      const ds = 0.5 * (Math.hypot(ux, uz) + Math.hypot(vx, vz));
      if (dTheta > 1e-4) minR = Math.min(minR, ds / dTheta);
    }
    assert.ok(minR >= 29.0, `Yas Marina exit spline min radius must be >= 29m, got ${minR.toFixed(1)}m`);

    const midCov = covered[Math.floor(covered.length / 2)];
    const qUnder = {};
    queryTrackSurfaceInto(ymSurface, midCov.x, midCov.z, null, qUnder, null, midCov.y);
    assert.equal(qUnder.inPitLane, true, 'At tunnel elevation, queryTrackSurfaceInto must resolve pitlane');
    assert.equal(qUnder.surface, 'pitlane');
    assert.equal(qUnder.pitQuery?.isCoveredTunnel, true);

    const qAbove = {};
    queryTrackSurfaceInto(ymSurface, midCov.x, midCov.z, null, qAbove, null, midCov.trackY);
    assert.equal(qAbove.inPitLane, false, 'At Turn 1 surface elevation above tunnel, inPitLane must be false');
    assert.equal(qAbove.pitQuery?.inTunnel, false);

    // Anti-teletrasporto partenza: guida sul lato sinistro del rettilineo principale s=0..220m (d=+2.5m)
    const testCar = {
      x: 0,
      y: 0,
      z: 0,
      vx: 70,
      vz: -9.5,
      heading: ymData.startTransform.heading,
      forwardSpeed: 70,
      lateralSpeed: 0,
      speed: 70,
      trackSampleIndex: 0,
      pitState: 'ON_TRACK',
      surface: 'asphalt',
      collidingWithBarrier: false,
      collisionImpact: 0,
    };
    const startSample = ymSurface.samples[ymSurface.startIdx];
    const dStep = ymSurface.totalLength / ymSurface.sampleCount;
    for (let sOff = 0; sOff <= 220; sOff += 10) {
      const idx = (ymSurface.startIdx + Math.round(sOff / dStep)) % ymSurface.sampleCount;
      const s = ymSurface.samples[idx];
      testCar.x = s.x + s.nx * 2.5;
      testCar.z = s.z + s.nz * 2.5;
      testCar.y = s.y;
      testCar.vx = s.tx * 70;
      testCar.vz = s.tz * 70;
      resolveTrackBarrierCollision(testCar, ymSurface);
      assert.notEqual(testCar.surface, 'pitlane', `Main straight s=${sOff}m must never resolve to pitlane`);
      assert.equal(testCar.collidingWithBarrier, false, `Main straight left lane s=${sOff}m must not hit barrier`);
    }

    // TunnelFactor attivo solo dentro al tunnel, mai sul rettilineo principale o sopra Curva 1
    const builtYm = buildTrackMeshGroup(ymData, { maxAnisotropy: 4 });
    const grp = builtYm.group;
    const fUnder = grp.userData.updatePitArchitecture?.(0.016, {
      activeCar: { x: midCov.x, y: midCov.y, z: midCov.z },
    });
    const fAbove = grp.userData.updatePitArchitecture?.(0.016, {
      activeCar: { x: midCov.x, y: midCov.trackY, z: midCov.z },
    });
    const fStraight = grp.userData.updatePitArchitecture?.(0.016, {
      activeCar: { x: startSample.x + 95, y: startSample.y, z: startSample.z - 13 },
    });
    assert.ok(fUnder.tunnelFactor > 0.9, 'tunnelFactor must be active inside covered tunnel');
    assert.equal(fAbove.tunnelFactor, 0, 'tunnelFactor must be 0 above Turn 1');
    assert.equal(fStraight.tunnelFactor, 0, 'tunnelFactor must be 0 on main straight');
    builtYm.disposePbr();
  }

  // 4) normalizeSectorSplits sanity
  assert.deepEqual(normalizeSectorSplits([0.33, 0, 1]), [0.33, 0.66, 1.0]);
  assert.deepEqual(normalizeSectorSplits([0.26, 0.52, 1]), [0.26, 0.52, 1.0]);

  console.log('  PASS Step 4 Yas Marina 1:1 Tunnel, Monaco startIdx & 24-Track Grid/Pit Checks');

  console.log('\n--- Test Step 5: 24-Track S2/Y Integrity, TrackRecords, Timing, Qualifying & Pit Exit ---');

  // 1) Scan completo 24/24 piste: sectorSplits, controlPoints[0][1] === startTransform.y, wrap Y, startIdx
  for (const trackData of CALENDAR_2026_TRACKS) {
    const splits = trackData.sectorSplits;
    assert.ok(Array.isArray(splits) && splits.length === 3, `${trackData.id} sectorSplits length`);
    assert.ok(
      splits[0] > 0 && splits[0] < splits[1] && splits[1] < 1 && splits[2] === 1,
      `${trackData.id} sectorSplits valid (${JSON.stringify(splits)})`
    );
    const cps = trackData.controlPoints;
    const n = cps.length;
    assert.equal(cps[0][1], trackData.startTransform.y, `${trackData.id} cp[0].y === startTransform.y`);
    if (trackData.id !== 'monaco_2026') {
      assert.equal(cps[0][1], 0, `${trackData.id} cp[0].y === 0`);
    }
    assert.ok(Math.abs(cps[0][1] - cps[n - 1][1]) < 1.2, `${trackData.id} smooth Y wrap at S/F`);
    const surf = createTrackSurface(trackData, 600);
    const sPt = surf.samples[surf.startIdx];
    const dStart = Math.hypot(
      sPt.x - trackData.startTransform.x,
      sPt.z - trackData.startTransform.z
    );
    assert.ok(dStart < 5.0, `${trackData.id} startIdx within 5m of startTransform (${dStart.toFixed(2)}m)`);
  }

  // 2) TrackRecordsStorage one-shot S2 migration
  {
    const store = new Map();
    const mockStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
    };
    const mkEntry = (time) => ({
      time,
      driverName: 'Leclerc',
      driverCode: 'LEC',
      teamId: 'ferrari',
      teamName: 'Ferrari',
      mode: 'practice',
    });
    store.set(
      TRACK_RECORDS_STORAGE_KEY,
      JSON.stringify({
        yas_marina_2026: {
          raceBestLap: mkEntry(84.5),
          bestSectors: [mkEntry(17.2), mkEntry(0.012), mkEntry(31.4)],
        },
        monza_2026: {
          bestSectors: [mkEntry(26.1), mkEntry(0.015), mkEntry(28.9)],
        },
        madrid_2026: {
          bestSectors: [mkEntry(25.0), mkEntry(30.0), mkEntry(24.0)],
        },
      })
    );
    const loaded1 = loadAllTrackRecords(mockStorage);
    assert.equal(mockStorage.getItem(TRACK_RECORDS_S2_FIX_KEY), '1');
    assert.equal(loaded1.yas_marina_2026.bestSectors[1], null, 'yas_marina corrupted S2 cleared');
    assert.equal(loaded1.yas_marina_2026.bestSectors[0].time, 17.2, 'yas_marina S1 preserved');
    assert.equal(loaded1.yas_marina_2026.bestSectors[2].time, 31.4, 'yas_marina S3 preserved');
    assert.equal(loaded1.yas_marina_2026.raceBestLap.time, 84.5, 'yas_marina raceBestLap preserved');
    assert.equal(loaded1.monza_2026.bestSectors[1], null, 'monza corrupted S2 cleared');
    assert.equal(loaded1.madrid_2026.bestSectors[1].time, 30.0, 'madrid valid S2 untouched');
    // Scrittura di un nuovo record S2 dopo la migrazione: non deve essere più azzerato
    evaluateSectorRecord('yas_marina_2026', 1, 35.123, { mode: 'practice' }, mockStorage);
    const loaded2 = loadAllTrackRecords(mockStorage);
    assert.equal(loaded2.yas_marina_2026.bestSectors[1].time, 35.123);
  }

  // 3) TimingSystem: 3 settori su Yas Marina & Monza, no exploit skip, out-lap qualifica & track limits S/F
  for (const tid of ['yas_marina_2026', 'monza_2026']) {
    const tData = getTrackById(tid);
    const tSurf = createTrackSurface(tData, 800);
    const sessTiming = createSessionTimingState(tSurf, tData.startTransform);
    const car = {
      id: 'test_car',
      x: tData.startTransform.x,
      y: tData.startTransform.y,
      z: tData.startTransform.z,
      vx: 0,
      vz: 0,
      forwardSpeed: 65,
      throttleInput: 1,
      trackSampleIndex: tSurf.startIdx,
      pitState: 'ON_TRACK',
      surface: 'asphalt',
      timing: createCarTimingState(tSurf, tData.startTransform, tData.startTransform),
    };
    const stepsPerLap = 120;
    const stepSamples = tSurf.sampleCount / stepsPerLap;
    for (let k = 1; k <= stepsPerLap + 2; k++) {
      const idx = (tSurf.startIdx + Math.round(k * stepSamples)) % tSurf.sampleCount;
      const s = tSurf.samples[idx];
      car.x = s.x;
      car.y = s.y;
      car.z = s.z;
      car.trackSampleIndex = idx;
      car._cachedTrackQuery = null;
      updateCarTiming(car, sessTiming, tSurf, 0.75, 'racing', 'practice');
    }
    assert.equal(car.timing.completedLaps, 1, `${tid} must complete 1 full lap`);
    assert.ok(Array.isArray(car.timing.lastLapSectorTimes), `${tid} lastLapSectorTimes present`);
    assert.ok(
      car.timing.lastLapSectorTimes.every((sec) => Number.isFinite(sec) && sec > 5),
      `${tid} all 3 sectors (S1, S2, S3) must have valid durations: ${JSON.stringify(car.timing.lastLapSectorTimes)}`
    );
    assert.equal(car.timing.pendingCompletedSectors.length, 3, `${tid} queued all 3 sector events`);
    assert.deepEqual(
      car.timing.pendingCompletedSectors.map((e) => e.sectorIndex),
      [0, 1, 2],
      `${tid} sector queue order [0, 1, 2]`
    );
  }

  {
    const ymData = getTrackById('yas_marina_2026');
    const ymSurf = createTrackSurface(ymData, 800);
    const sessTiming = createSessionTimingState(ymSurf, ymData.startTransform);

    // Exploit guard: S1 (10%) -> salto a S3 (75%) NON deve completare S1/S2
    const jumpCar = {
      id: 'jump_car',
      x: ymData.startTransform.x,
      y: ymData.startTransform.y,
      z: ymData.startTransform.z,
      forwardSpeed: 50,
      throttleInput: 1,
      trackSampleIndex: ymSurf.startIdx,
      pitState: 'ON_TRACK',
      surface: 'asphalt',
      timing: createCarTimingState(ymSurf, ymData.startTransform, ymData.startTransform),
    };
    const s10 = ymSurf.samples[(ymSurf.startIdx + Math.round(ymSurf.sampleCount * 0.1)) % ymSurf.sampleCount];
    jumpCar.x = s10.x;
    jumpCar.y = s10.y;
    jumpCar.z = s10.z;
    updateCarTiming(jumpCar, sessTiming, ymSurf, 1.0, 'racing', 'practice');
    assert.equal(jumpCar.timing.currentSectorIndex, 0);

    const s75 = ymSurf.samples[(ymSurf.startIdx + Math.round(ymSurf.sampleCount * 0.75)) % ymSurf.sampleCount];
    jumpCar.x = s75.x;
    jumpCar.y = s75.y;
    jumpCar.z = s75.z;
    jumpCar._cachedTrackQuery = null;
    updateCarTiming(jumpCar, sessTiming, ymSurf, 1.0, 'racing', 'practice');
    assert.equal(jumpCar.timing.currentSectorIndex, 0, 'Skip-sector exploit blocked');
    assert.equal(jumpCar.timing.pendingCompletedSectors.length, 0);

    // Track limits cross S/F (0.99 -> 0.01): effectiveLapProgress is 0.01 so nextLapInvalidated stays false
    jumpCar.timing.lapProgress = 0.99;
    recordTrackLimitViolation(jumpCar.timing, 'qualifying', { lapProgress: 0.01 });
    assert.equal(jumpCar.timing.nextLapInvalidated, false, 'Violation after S/F must not invalidate next lap');

    // Out-lap Qualifica: in pit crossing s=0 non avvia il giro, in pista 0.9 -> 0.05 avvia il flying lap
    const outCar = {
      id: 'out_car',
      x: ymSurf.pitLane.samples[Math.floor(ymSurf.pitLane.samples.length * 0.5)].x,
      y: ymSurf.pitLane.samples[Math.floor(ymSurf.pitLane.samples.length * 0.5)].y,
      z: ymSurf.pitLane.samples[Math.floor(ymSurf.pitLane.samples.length * 0.5)].z,
      forwardSpeed: 20,
      throttleInput: 1,
      trackSampleIndex: ymSurf.startIdx,
      pitState: 'PIT_EXIT_LANE',
      surface: 'pitlane',
      timing: createCarTimingState(ymSurf, ymData.startTransform, ymData.startTransform),
    };
    outCar.timing.isOutLap = true;
    outCar.timing.rawLapProgress = 0.98;
    const pitCrossSample = ymSurf.samples[ymSurf.startIdx];
    outCar.x = pitCrossSample.x;
    outCar.y = pitCrossSample.y;
    outCar.z = pitCrossSample.z;
    // Simula attraversamento in pit lane (inPit = true via pitState PIT_EXIT_LANE)
    updateCarTiming(outCar, sessTiming, ymSurf, 1.0, 'racing', 'qualifying');
    assert.equal(outCar.timing.isOutLap, true, 'Crossing S/F inside pit lane keeps isOutLap=true');
    assert.equal(outCar.timing.currentLapTime, 0);

    // Ora su asfalto in pista: 0.9 -> 0.04 attraversa il traguardo e fa partire il giro lanciato
    outCar.pitState = 'ON_TRACK';
    outCar.surface = 'asphalt';
    const s90 = ymSurf.samples[(ymSurf.startIdx + Math.round(ymSurf.sampleCount * 0.9)) % ymSurf.sampleCount];
    outCar.x = s90.x;
    outCar.y = s90.y;
    outCar.z = s90.z;
    outCar._cachedTrackQuery = null;
    updateCarTiming(outCar, sessTiming, ymSurf, 1.0, 'racing', 'qualifying');
    assert.equal(outCar.timing.isOutLap, true);

    const s04 = ymSurf.samples[(ymSurf.startIdx + Math.round(ymSurf.sampleCount * 0.04)) % ymSurf.sampleCount];
    outCar.x = s04.x;
    outCar.y = s04.y;
    outCar.z = s04.z;
    outCar._cachedTrackQuery = null;
    updateCarTiming(outCar, sessTiming, ymSurf, 0.5, 'racing', 'qualifying');
    assert.equal(outCar.timing.isOutLap, false, 'Crossing S/F on track ends out-lap');
    assert.equal(outCar.timing.lapStarted, true);
    assert.equal(outCar.timing.currentLapTime, 0, 'Flying lap clock starts cleanly at 0');
  }

  // 4) RaceManager: getEffectiveTotalProgress su Giro 2+ & classifica Prove Libere
  {
    const lap2Car = {
      timing: {
        completedLaps: 1,
        highestSectorReached: 0,
        rawLapProgress: 0.98,
        lapProgress: 0,
      },
    };
    const eff = getEffectiveTotalProgress(lap2Car);
    assert.ok(Math.abs(eff - 0.98) < 1e-6, `Lap 2 behind S/F must be 0.98, got ${eff}`);

    const ymData = getTrackById('yas_marina_2026');
    const mockWs = new WorldState(ymData);
    mockWs.startSession({ mode: 'practice', withBots: true, trackId: 'yas_marina_2026', playerDriverId: 'leclerc' }, 'player_1');
    const c1 = mockWs.getCar('player_1');
    const bots = Object.values(mockWs.cars).filter((c) => c.id !== c1.id);
    Object.values(mockWs.cars).forEach((c) => { c.timing.bestLapTime = null; });
    bots[0].timing.bestLapTime = 84.12;
    c1.timing.bestLapTime = 83.45;
    updateRaceState(mockWs, 0.016, 'player_1');
    assert.equal(mockWs.raceState.standings[0].id, c1.id, 'Fastest lap car is P1 in practice');
    assert.equal(mockWs.raceState.standings[1].id, bots[0].id, '2nd fastest lap car is P2');
    assert.equal(mockWs.raceState.standings[1].gapToLeader, '+0.670s', 'Practice gap is time delta');
    assert.equal(mockWs.raceState.standings[2].gapToLeader, '--', 'No-time cars show -- at bottom');
  }

  // 5) PitLaneManager & QualifyingManager
  {
    assert.equal(MIN_PIT_RELEASE_INTERVAL_S, 3.0);
    assert.equal(PIT_EXIT_GATE_INTERVAL_S, 3.0);

    const ymData = getTrackById('yas_marina_2026');
    const mockWs = new WorldState(ymData);
    const ymSurf = mockWs.trackSurface;
    mockWs.startQualifying({ mode: 'qualifying', trackId: 'yas_marina_2026', playerDriverId: 'leclerc' }, 'player_1');
    const p1 = mockWs.getCar('player_1');
    const garage = getCarPitGarage(ymSurf.pitLane, p1) || ymSurf.pitLane.garages[0];
    p1.pitState = 'PIT_EXIT_LANE';
    p1.pitBoxLeaveCooldown = 0;
    p1.x = garage.pitStopPos.x;
    p1.z = garage.pitStopPos.z;
    p1.y = garage.pitStopPos.y ?? 0;
    const captured = handleAutoPitBoxControl(
      mockWs,
      p1,
      { forward: true },
      ymSurf.pitLane,
      ymSurf,
      { inPitLane: true, zone: 'speed_zone', sMeters: garage.sCenterM },
      garage,
      0.016
    );
    assert.equal(captured, false, 'PIT_EXIT_LANE car must never be re-captured into AUTO_BOX_STOP');

    // A 0:00 in Qualifica, PIT_EXIT_LANE non deve diventare PIT_ENTRY_LANE; e failsafe 45s in_lap
    mockWs.qualifyingState.timeRemaining = 0;
    updateQualifyingState(mockWs, 0.016, 'player_1');
    assert.equal(p1.pitState, 'PIT_EXIT_LANE', '0:00 must not overwrite PIT_EXIT_LANE');
    assert.equal(mockWs.qualifyingState.status, 'in_lap');
    updateQualifyingState(mockWs, 45.1, 'player_1');
    assert.equal(mockWs.qualifyingState.status, 'stage_complete', 'in_lap 45s failsafe finalizes stage');

    // Per-player elimination isolation in multiplayer Q1
    const qMp = createInitialQualifyingState(
      Object.values(mockWs.cars).map((c) => c.driverId),
      'leclerc',
      ['player_1', 'player_2'],
      ['leclerc', 'verstappen']
    );
    const mpWs = new WorldState(ymData);
    mpWs.startQualifying(
      {
        mode: 'qualifying',
        trackId: 'yas_marina_2026',
        humanPlayers: [
          { carId: 'player_1', driverId: 'leclerc' },
          { carId: 'player_2', driverId: 'verstappen' },
        ],
      },
      'player_1'
    );
    mpWs.qualifyingState = qMp;
    const allCarList = Object.values(mpWs.cars);
    for (let i = 0; i < allCarList.length; i++) {
      const d = allCarList[i];
      if (d.driverId === 'leclerc') d.timing.bestLapTime = 82.5;
      else if (d.driverId === 'verstappen') d.timing.bestLapTime = 95.0; // bottom P22
      else d.timing.bestLapTime = 84.0 + i * 0.25;
    }
    finalizeQualifyingStage(mpWs, 'player_1', { simulatePlayerIfMissing: false });
    assert.equal(mpWs.qualifyingState.playerEliminated, false, 'P1 Leclerc qualified so playerEliminated=false');
    assert.equal(isDriverEliminatedInQualifying(mpWs.qualifyingState, 'leclerc'), false);
    assert.equal(isDriverEliminatedInQualifying(mpWs.qualifyingState, 'verstappen'), true, 'P2 Verstappen eliminated independently');

    // Regression: bot in PIT_EXIT_LANE during qualifying must never throw ReferenceError and must clear the exit queue cleanly
    const qExitWs = new WorldState(getTrackById('jeddah_2026'));
    qExitWs.startQualifying({ mode: 'qualifying', trackId: 'jeddah_2026', playerDriverId: 'leclerc' }, 'player_1');
    const qPit = qExitWs.trackSurface.pitLane;
    const pCar = qExitWs.getCar('player_1');
    const botLead = Object.values(qExitWs.cars).find((c) => c.isBot);
    const gateS = qPit.speedEndM - 2.0;
    const botSample = qPit.samples.find((s) => s.sMeters >= gateS - 5.0) || qPit.samples[Math.floor(qPit.samples.length * 0.5)];
    const pSample = qPit.samples.find((s) => s.sMeters >= (botSample.sMeters - 9.0)) || qPit.samples[Math.floor(qPit.samples.length * 0.45)];
    botLead.pitState = 'PIT_EXIT_LANE';
    botLead.pitExitCleared = false;
    botLead.x = botSample.x;
    botLead.z = botSample.z;
    botLead.y = botSample.y ?? 0;
    botLead.heading = Math.atan2(botSample.tx, botSample.tz);
    pCar.pitState = 'PIT_EXIT_LANE';
    pCar.pitExitCleared = false;
    pCar.x = pSample.x;
    pCar.z = pSample.z;
    pCar.y = pSample.y ?? 0;
    pCar.heading = Math.atan2(pSample.tx, pSample.tz);

    const botCmd = computeBotInput(botLead, qExitWs);
    assert.ok(botCmd && typeof botCmd.forward === 'boolean', 'computeBotInput in PIT_EXIT_LANE must execute without ReferenceError');

    for (let stepIdx = 0; stepIdx < 360; stepIdx++) {
      qExitWs.step({ player_1: { forward: true } }, 1 / 60, 'player_1');
    }
    assert.ok(
      botLead.pitExitCleared || botLead.pitState === 'ON_TRACK',
      'Lead AI car at qualifying pit exit must be released cleanly onto track'
    );
  }

  console.log('  PASS Step 5 24-Track Integrity, TrackRecords, Timing, Practice, Pit & Qualifying Checks');

  console.log('\n--- Test Step 6: 24-Track Terrain Clearance, Water Safety, Barrier Offsets & Garage No-Helmet ---');
  {
    const garageSrc = fs.readFileSync(path.join(ROOT, 'src/rendering/GarageScene3D.js'), 'utf8');
    assert.equal(garageSrc.includes('createDriverHelmetAssembly'), false, 'GarageScene3D must not import driver helmet');
    assert.equal(garageSrc.includes('GarageHelmetDisplayPedestal'), false, 'GarageScene3D must not build helmet pedestal');
    assert.equal(garageSrc.includes('helmetPedestalAssembly'), false, 'GarageScene3D must not retain helmet pedestal reference');

    for (const trackData of CALENDAR_2026_TRACKS) {
      const envPath = path.join(ROOT, 'public/assets/environment', `${trackData.id}.json`);
      const envData = fs.existsSync(envPath) ? JSON.parse(fs.readFileSync(envPath, 'utf8')) : null;
      const built = buildTrackMeshGroup(trackData, { maxAnisotropy: 4 });
      if (envData) {
        built.applyDemHeightGrid?.(envData.heightGrid || null, envData.water || null);
      }

      const ts = built.trackSurface;
      let minTrackY = Infinity;
      for (const s of ts.samples) {
        if ((s.y ?? 0) < minTrackY) minTrackY = s.y ?? 0;
        assert.ok(
          Number.isFinite(s.leftBarrierOffset) && s.leftBarrierOffset >= s.halfWidth + 0.12,
          `${trackData.id} leftBarrierOffset valid (>= halfWidth + 0.12)`
        );
        assert.ok(
          Number.isFinite(s.rightBarrierOffset) && s.rightBarrierOffset >= s.halfWidth + 0.12,
          `${trackData.id} rightBarrierOffset valid (>= halfWidth + 0.12)`
        );
      }

      if (Array.isArray(envData?.water?.polygons)) {
        const validPolys = filterValidWaterPolygons(envData.water.polygons, ts);
        if (trackData.id === 'montreal_2026') {
          assert.ok(
            validPolys.length < envData.water.polygons.length,
            'Montreal giant track-covering polygon must be filtered out'
          );
        }
        for (const wp of validPolys) {
          const wy = resolveWaterPolygonY(wp, ts, minTrackY);
          assert.ok(wy <= minTrackY - 0.5, `${trackData.id} water level ${wy.toFixed(2)} must stay <= minTrackY - 0.5`);
          if (trackData.id === 'zandvoort_2026') {
            assert.ok(wy <= -3.25, `Zandvoort North Sea level ${wy.toFixed(2)} must be <= -3.25`);
          }
        }
      }

      const grassMesh = built.group.children.find((c) => Number.isFinite(c?.userData?.terrainSegs));
      assert.ok(grassMesh, `${trackData.id} must have terrain mesh`);

      const step = Math.max(1, Math.floor(ts.sampleCount / 140));
      for (let i = 0; i < ts.sampleCount; i += step) {
        const s = ts.samples[i];
        const gh = evaluateGrassMeshHeightAt(grassMesh, s.x, s.z);
        assert.ok(
          gh === null || gh <= (s.y ?? 0) - 0.10,
          `${trackData.id} sample ${i} terrain height ${gh?.toFixed(3)} pokes asphalt (${(s.y ?? 0).toFixed(3)})`
        );
      }

      const pitSamples = ts.pitLane?.samples || [];
      const pitStep = Math.max(1, Math.floor(pitSamples.length / 40));
      for (let i = 0; i < pitSamples.length; i += pitStep) {
        const ps = pitSamples[i];
        if (ps.isCoveredTunnel) continue;
        const gh = evaluateGrassMeshHeightAt(grassMesh, ps.x, ps.z);
        assert.ok(
          gh === null || gh <= (ps.y ?? 0) - 0.10,
          `${trackData.id} pit sample ${i} terrain height ${gh?.toFixed(3)} pokes pit lane (${(ps.y ?? 0).toFixed(3)})`
        );
      }

      built.disposePbr();
    }
  }

  console.log('  PASS Step 6 24-Track Terrain Clearance, Water Safety, Barrier Offsets & Garage No-Helmet');

  console.log('\n--- Test Step 7: 24-Track Real Scenery, Zero-Artifact & Preset Scaling ---');
  {
    assert.equal(Object.keys(TRACK_SCENERY_PROFILES).length, ALL_TRACKS.length, 'TRACK_SCENERY_PROFILES must cover all 34 circuits (24 F1 + 10 WEC/GT3)');
    assert.equal(GRAPHICS_QUALITY_PRESETS.low.vegetationDensity, 0.35);
    assert.equal(GRAPHICS_QUALITY_PRESETS.medium.vegetationDensity, 0.65);
    assert.equal(GRAPHICS_QUALITY_PRESETS.high.vegetationDensity, 0.95);
    assert.equal(GRAPHICS_QUALITY_PRESETS.ultra.vegetationDensity, 1.0);

    const noHistoricEuroTracks = new Set([
      'bahrain_2026',
      'qatar_2026',
      'yas_marina_2026',
      'jeddah_2026',
      'shanghai_2026',
      'austin_2026',
      'suzuka_2026',
      'interlagos_2026',
      'mexico_2026',
    ]);
    const noPalmTracks = new Set([
      'zandvoort_2026',
      'austin_2026',
      'spa_2026',
      'red_bull_ring_2026',
      'monza_2026',
      'silverstone_2026',
      'suzuka_2026',
      'hungaroring_2026',
      'barcelona_2026',
      'montreal_2026',
      'albert_park_2026',
      'interlagos_2026',
      'shanghai_2026',
      'mexico_2026',
    ]);
    const denseForestTracks = new Set([
      'spa_2026',
      'monza_2026',
      'red_bull_ring_2026',
      'suzuka_2026',
      'interlagos_2026',
      'hungaroring_2026',
    ]);

    for (const trackData of CALENDAR_2026_TRACKS) {
      const profile = getTrackSceneryProfile(trackData);
      assert.equal(profile.trackId, trackData.id, `Missing explicit scenery profile for ${trackData.id}`);
      const biome = getTrackBiomeConfig(trackData);
      const envPath = path.join(ROOT, 'public/assets/environment', `${trackData.id}.json`);
      const envData = JSON.parse(fs.readFileSync(envPath, 'utf8'));

      const built = buildTrackMeshGroup(trackData, { maxAnisotropy: 4 });
      if (envData) {
        built.applyDemHeightGrid?.(envData.heightGrid || null, envData.water || null);
      }
      const ts = built.trackSurface;
      const layout = computeTrackPropsLayout(ts, biome, trackData, envData);

      assert.ok(built.group.getObjectByName('PitRaceControlTower'), `${trackData.id} must have PitRaceControlTower`);
      assert.ok(layout.sponsorBridges.length >= 2, `${trackData.id} must have >= 2 sponsor bridges (got ${layout.sponsorBridges.length})`);
      assert.equal(
        layout.trees.some((t) => t.species === 'grass_medium_01'),
        false,
        `${trackData.id} must never emit grass_medium_01`
      );

      if (noHistoricEuroTracks.has(trackData.id)) {
        const histCount = layout.cityBuildings.filter((b) => b.style === 'historic_euro').length;
        assert.equal(histCount, 0, `${trackData.id} must have 0 historic_euro buildings (got ${histCount})`);
      }

      if (noPalmTracks.has(trackData.id)) {
        const palmCount = layout.trees.filter((t) => t.species.includes('palm')).length;
        assert.equal(palmCount, 0, `${trackData.id} must have 0 palm trees (got ${palmCount})`);
      }

      if (denseForestTracks.has(trackData.id)) {
        assert.ok(layout.trees.length >= 1800, `${trackData.id} forest circuit must have >= 1800 trees (got ${layout.trees.length})`);
      }

      if (trackData.id === 'zandvoort_2026') {
        assert.equal(biome.vegetationProfile, 'coastal_dunes');
      }

      if (!trackData.isStreet) {
        for (const b of layout.cityBuildings) {
          const q = queryTrackSurface(ts, b.x, b.z);
          assert.ok(
            q.absOffset >= 36.0,
            `${trackData.id} non-street building (${b.style}) too close to track (${q.absOffset.toFixed(1)}m)`
          );
        }
      }

      const lmGroup = buildTrackLandmarks3D(ts, biome, trackData);
      let hasOldGenericTower = false;
      lmGroup.traverse((o) => {
        if (String(o.name || '').endsWith('_RaceControl')) {
          hasOldGenericTower = true;
        }
      });
      assert.equal(hasOldGenericTower, false, `${trackData.id} must not spawn standalone _RaceControl cylinder tower`);

      built.disposePbr();
    }
  }
  console.log('  PASS Step 7 24-Track Real Scenery, Zero-Artifact & Preset Scaling');

  console.log('\n--- Test Step 8: Personal Accounts, Data Wipe, Multiplayer E2E & 22 Driver Portraits ---');
  {
    const mem = new Map();
    const mockStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
      key: (i) => Array.from(mem.keys())[i] ?? null,
      get length() {
        return mem.size;
      },
    };
    for (const oldKey of LEGACY_GLOBAL_STORAGE_KEYS) {
      mockStorage.setItem(oldKey, JSON.stringify({ legacy: true }));
    }
    const reg = initAccountSystem(mockStorage);
    assert.equal(mockStorage.getItem(GLOBAL_WIPE_FLAG_KEY), '1', 'Global legacy wipe flag must be set');
    for (const oldKey of LEGACY_GLOBAL_STORAGE_KEYS) {
      assert.equal(mockStorage.getItem(oldKey), null, `Legacy key ${oldKey} must be wiped`);
    }
    assert.equal(reg.accounts.length, 1);

    const { account: accA } = createPersonalAccount({ name: 'Luca Bianchi' }, mockStorage);
    const { account: accB } = createPersonalAccount({ name: 'Sara Verdi' }, mockStorage);
    assert.notEqual(accA.id, accB.id);

    switchPersonalAccount(accA.id, mockStorage);
    assert.equal(getActiveAccount(mockStorage).id, accA.id);
    const careerA = loadCareerState(mockStorage);
    assert.equal(careerA.completedCareers.length, 0, 'Fresh personal account must have 0 simulated completedCareers');
    assert.equal(careerA.stats.racesCompleted, 0);
    evaluateLapRecord('monza_2026', 'practice', 79.456, {
      driverName: accA.name,
      driverCode: accA.code,
      teamId: 'ferrari',
      teamName: 'Scuderia Ferrari',
    }, mockStorage);

    switchPersonalAccount(accB.id, mockStorage);
    const careerB = loadCareerState(mockStorage);
    careerB.stats.racesCompleted = 3;
    saveCareerState(careerB, mockStorage);
    const recB = loadAllTrackRecords(mockStorage);
    assert.equal(recB.monza_2026, undefined, 'Account B must not inherit Account A track records');

    switchPersonalAccount(accA.id, mockStorage);
    const recA = loadAllTrackRecords(mockStorage);
    assert.equal(recA.monza_2026?.practiceBestLap?.time, 79.456, 'Account A must keep own Monza record');
    assert.equal(loadCareerState(mockStorage).stats.racesCompleted, 0, 'Account A career stats stay isolated');

    resetActiveAccountAllData(mockStorage);
    const recAAfterWipe = loadAllTrackRecords(mockStorage);
    assert.equal(recAAfterWipe.monza_2026, undefined, 'resetActiveAccountAllData must clear Account A records');

    switchPersonalAccount(accB.id, mockStorage);
    assert.equal(loadCareerState(mockStorage).stats.racesCompleted, 3, 'Account B career must remain untouched after resetting Account A');

    // Multiplayer E2E loopback between Host and Client RoomManager instances + WorldState
    const monzaData = getTrackById('monza_2026');
    const hostWs = new WorldState(monzaData);
    const clientWs = new WorldState(monzaData);
    const receivedActions = [];
    let hostStartedCfg = null;
    let clientStarted = false;
    let clientSnapshots = 0;

    const hostRm = new RoomManager({
      onRemoteSkipVote: (carId, action) => {
        hostWs.registerQualifyingSkipVote(carId, action);
      },
      onRemotePlayerAction: (carId, action, payload) => {
        receivedActions.push({ carId, action, payload });
        if (action === 'request_pit_exit') hostWs.requestPlayerPitExit(carId);
        if (action === 'set_pit_compound') hostWs.setPlayerNextPitCompound(carId, payload.compound);
      },
    });
    const clientRm = new RoomManager({
      onSessionStart: (cfg, snap) => {
        clientStarted = true;
        hostStartedCfg = cfg;
        clientWs.applySnapshot(snap);
      },
      onSnapshot: (snap) => {
        clientSnapshots += 1;
        clientWs.applySnapshot(snap);
      },
    });

    // Bridge RoomManager messages cleanly in Node test without BroadcastChannel
    const code = hostRm.createRoom({ playerName: 'Host Luca', playerCode: 'LUC', teamId: 'ferrari' });
    clientRm.joinRoom(code, { playerName: 'Client Sara', playerCode: 'SAR', teamId: 'mclaren' });
    // Connect mocked transport
    hostRm._sendToClients = (payload) => {
      clientRm._handleIncomingMessage({ ...payload, senderTag: hostRm._localPeerTag }, null);
    };
    clientRm._sendToHost = (payload) => {
      hostRm._handleIncomingMessage({ ...payload, senderTag: clientRm._localPeerTag }, null);
    };
    // Trigger join_request through mocked reliable channel
    hostRm._handleIncomingMessage({
      type: 'join_request',
      profile: { playerName: 'Client Sara', playerCode: 'SAR', teamId: 'mclaren' },
      senderTag: clientRm._localPeerTag,
    }, {
      open: true,
      on: () => {},
      once: () => {},
      send: (msg) => clientRm._handleIncomingMessage(msg, null),
    });

    assert.equal(hostRm.getPlayers().length, 2, 'Host roster must contain Host + Client');
    assert.equal(clientRm.getLocalCarId(), 'player_2', 'Client must be assigned player_2');
    assert.equal(clientRm.getPlayers().length, 2, 'Client roster must mirror Host roster');

    hostWs.startSession({
      mode: 'qualifying',
      trackId: monzaData.id,
      humanPlayers: hostRm.getPlayers(),
    }, 'player_1');
    hostRm.broadcastSessionStart(hostWs.sessionConfig, hostWs.getSnapshot());
    assert.equal(clientStarted, true, 'Client must receive session_start');
    assert.equal(Object.keys(clientWs.cars).length, 22, 'Client WorldState must mirror 22 cars');

    clientRm.sendInput({ forward: true, backward: false, left: false, right: false });
    assert.equal(hostRm.getRemoteInputs().player_2?.forward, true, 'Host must receive Client driving input');

    clientRm.sendPlayerAction('set_pit_compound', { compound: 'M' });
    clientRm.sendPlayerAction('request_pit_exit');
    assert.equal(receivedActions.length, 2, 'Host must receive Client player_action messages');
    assert.equal(hostWs.getCar('player_2').pitExitRequested, true, 'Host must apply Client pit exit request');

    hostWs.step({ player_1: { forward: false }, ...hostRm.getRemoteInputs() }, 1 / 60, 'player_1');
    hostRm.broadcastSnapshot(hostWs.getSnapshot(), true);
    assert.ok(clientSnapshots >= 1, 'Client must receive Host world snapshots');
    assert.ok(Number.isFinite(clientWs.getCar('player_2')?.x), 'Client local car position synced from Host');

    clientRm.leaveRoom();
    assert.equal(hostRm.getPlayers().length, 1, 'Client leave_room must update Host roster cleanly');
    hostRm.leaveRoom();

    // Verify all 22 driver portraits exist on disk
    for (const driver of F1_2026_DRIVERS) {
      const imgPath = path.join(ROOT, 'public', 'assets', 'drivers', `${driver.id}.webp`);
      assert.ok(fs.existsSync(imgPath), `Missing driver photo portrait for ${driver.id}`);
      assert.ok(fs.statSync(imgPath).size > 2048, `Driver photo too small for ${driver.id}`);
    }
  }
  console.log('  PASS Step 8 Personal Accounts, Data Wipe, Multiplayer E2E & 22 Driver Portraits');

  // --- Test Step 9: WindSystem, Aero Wind Physics, Vertical Rain / Spray, Fast Track Preview & Camara #50 ---
  console.log('\n--- Test Step 9: WindSystem, Wind Aero, Rain/Spray, Fast Preview & 2026 Haas Camara ---');
  {
    // 9a. Roster 2026: Rafael Câmara #50 on Haas + toggleWindMap keybind
    const camara = F1_2026_DRIVERS.find((d) => d.id === 'camara');
    assert.ok(camara, 'Rafael Camara must exist in F1_2026_DRIVERS');
    assert.equal(camara.teamId, 'haas', 'Rafael Camara must race for Haas');
    assert.equal(camara.number, 50, 'Rafael Camara must carry race number #50');
    assert.equal(DEFAULT_KEYBINDINGS.toggleWindMap, 'KeyV', 'Default Wind Map hotkey must be KeyV');
    assert.ok(
      KEYBIND_ACTIONS.some((a) => a.id === 'toggleWindMap'),
      'KEYBIND_ACTIONS must expose customizable toggleWindMap action'
    );

    // 9b. WindSystem presets, normalization, exposure profile & dynamic evolution
    assert.equal(Object.keys(WIND_INTENSITY_PRESETS).length, 5, 'WindSystem must define 5 intensity presets');
    const normWind = normalizeWindConfig({ presetId: 'strong', directionDeg: 405, dynamicEvolution: true });
    assert.equal(normWind.speedKmh, 48, 'Strong wind preset must default to 48 km/h');
    assert.equal(normWind.directionDeg, 45, 'Wind angle must wrap cleanly into [0, 359]');
    const wsT0 = evaluateWindAtTime(normWind, 0, 'monaco_2026');
    const wsT60 = evaluateWindAtTime(normWind, 60, 'monaco_2026');
    assert.equal(wsT0.active, true, 'Strong wind must be active');
    assert.ok(Math.abs(wsT60.directionDeg - wsT0.directionDeg) > 0.01, 'Dynamic wind must evolve direction over time');

    const monacoSurf = createTrackSurface(getTrackById('monaco_2026'));
    const expProf = buildTrackWindExposureProfile(monacoSurf, wsT0);
    assert.ok(expProf && expProf.count === monacoSurf.sampleCount, 'Wind exposure profile must cover all track samples');
    assert.ok(
      expProf.isTunnel.some((v) => v === 1),
      'Monaco wind exposure profile must shelter the tunnel section'
    );
    const tunnelIdx = expProf.isTunnel.findIndex((v) => v === 1);
    assert.ok(expProf.exposure[tunnelIdx] <= 0.1, 'Tunnel exposure must be near zero');

    // 9c. Headwind vs Tailwind & Crosswind aerodynamics in CarPhysics
    const makeTestCar = (heading = 0) => {
      const c = createInitialCarState('test', { x: 0, y: 0, z: 0, heading });
      c.vx = Math.sin(heading) * 65;
      c.vz = Math.cos(heading) * 65;
      c.forwardSpeed = 65;
      c.speed = 65;
      c.gear = 6;
      return c;
    };
    const headWind = evaluateWindAtTime({ presetId: 'storm', directionDeg: 180, dynamicEvolution: false }, 0, 'monza_2026');
    const tailWind = evaluateWindAtTime({ presetId: 'storm', directionDeg: 0, dynamicEvolution: false }, 0, 'monza_2026');
    const crossWind = evaluateWindAtTime({ presetId: 'storm', directionDeg: 90, dynamicEvolution: false }, 0, 'monza_2026');

    const carHead = makeTestCar(0);
    const carTail = makeTestCar(0);
    const carCross = makeTestCar(0);
    stepCarPhysics(carHead, { forward: true }, 1 / 60, null, 'dry', 'realistic', headWind);
    stepCarPhysics(carTail, { forward: true }, 1 / 60, null, 'dry', 'realistic', tailWind);
    stepCarPhysics(carCross, { forward: true }, 1 / 60, null, 'dry', 'realistic', crossWind);

    assert.ok(
      carHead.aeroTire.downforceKg > carTail.aeroTire.downforceKg,
      `Headwind must generate more downforce than tailwind (${carHead.aeroTire.downforceKg} vs ${carTail.aeroTire.downforceKg})`
    );
    assert.ok(
      Math.abs(carCross.lateralSpeed) > 0.005 || Math.abs(carCross.yawRate) > 0.005,
      'Crosswind must induce measurable lateral push / yaw perturbation'
    );

    // 9d. WorldState wind snapshot serialization for Multiplayer
    const wsHost = new WorldState(getTrackById('monza_2026'));
    wsHost.startSession({
      mode: 'practice',
      withBots: false,
      windConfig: { presetId: 'strong', directionDeg: 135, dynamicEvolution: true },
    });
    wsHost.step({}, 1 / 60);
    const snap = wsHost.getSnapshot();
    const wsClient = new WorldState(getTrackById('monza_2026'));
    wsClient.applySnapshot(snap);
    assert.equal(wsClient.windConfig.presetId, 'strong', 'Snapshot must sync windConfig preset');
    assert.equal(wsClient.windConfig.directionDeg, 135, 'Snapshot must sync windConfig angle');
    assert.equal(wsClient.windState.active, true, 'Snapshot must sync active windState');

    // 9e. Vertical rain at wind=0 vs slanted rain with wind + denser spray config
    assert.ok(WEATHER_FX_CONFIG.spray.poolSize >= 300, 'Wet spray pool must be enlarged for denser spray');
    const fx = new WeatherAndTireFx();
    const dummyCar = makeTestCar(0);
    fx.update({
      activeCar: dummyCar,
      followedCarId: 'test',
      weatherId: 'rain',
      rainIntensity: 1.2,
      windState: evaluateWindAtTime({ presetId: 'off', directionDeg: 0 }, 0, 'monza_2026'),
      dt: 1 / 60,
    });
    const posCalm = fx._rainNear.positions;
    const dxCalm = Math.abs(posCalm[3] - posCalm[0]);
    const dzCalm = Math.abs(posCalm[5] - posCalm[2]);
    assert.ok(dxCalm < 1e-4 && dzCalm < 1e-4, `Rain without wind must be strictly vertical (dx=${dxCalm}, dz=${dzCalm})`);

    fx.update({
      activeCar: dummyCar,
      followedCarId: 'test',
      weatherId: 'rain',
      rainIntensity: 1.2,
      windState: crossWind,
      dt: 1 / 60,
    });
    const posWind = fx._rainNear.positions;
    const dxWind = Math.abs(posWind[3] - posWind[0]);
    assert.ok(dxWind > 0.05, `Rain with storm crosswind must visibly slant (dx=${dxWind})`);
    fx.dispose();

    // 9f. Ultra-fast Track Select preview builder (<60 ms)
    const tPrev0 = performance.now();
    const prevBuilt = buildTrackPreviewMeshGroup(getTrackById('australia_2026'));
    const prevMs = performance.now() - tPrev0;
    assert.ok(prevBuilt.isPreview === true && prevBuilt.group.children.length >= 5, 'Preview builder must produce lightweight track mesh group');
    assert.ok(prevMs < 150, `Track Select preview build must be ultra-fast (got ${prevMs.toFixed(1)} ms)`);
  }
  console.log('  PASS Step 9 WindSystem, Wind Aero, Vertical Rain/Spray, Fast Track Preview & Camara #50');

  // Step 10: Telemetria Giri (.f1tel.json / CSV / Delta), Recorder, Libreria & Cloud Multi-PC + Top 20
  {
    const makeMockStorage = () => {
      const map = new Map();
      return {
        get length() {
          return map.size;
        },
        key(i) {
          return [...map.keys()][i] ?? null;
        },
        getItem(k) {
          return map.has(k) ? map.get(k) : null;
        },
        setItem(k, v) {
          map.set(String(k), String(v));
        },
        removeItem(k) {
          map.delete(k);
        },
      };
    };

    const makeSyntheticLap = ({
      id,
      trackId = 'monza_2026',
      lapTimeSec = 81.25,
      driverName = 'Matteo Rossi',
      driverCode = 'ROS',
      carName = 'Ferrari SF-26',
      teamId = 'ferrari',
      weather = 'dry',
      sessionMode = 'qualifying',
      valid = true,
    }) => {
      const n = 40;
      const d = [];
      const t = [];
      const v = [];
      const th = [];
      const br = [];
      const st = [];
      const g = [];
      const rpm = [];
      const x = [];
      const z = [];
      for (let i = 0; i <= n; i++) {
        const p = i / n;
        d.push(p);
        t.push(p * lapTimeSec);
        v.push(140 + Math.sin(p * Math.PI * 4) * 160);
        th.push(p % 0.25 < 0.18 ? 100 : 0);
        br.push(p % 0.25 >= 0.18 ? 85 : 0);
        st.push(Math.cos(p * Math.PI * 6) * 75);
        g.push(Math.max(1, Math.min(8, Math.round(3 + Math.sin(p * Math.PI * 4) * 4))));
        rpm.push(11500);
        x.push(Math.cos(p * Math.PI * 2) * 500);
        z.push(Math.sin(p * Math.PI * 2) * 300);
      }
      return {
        id,
        trackId,
        trackName: 'Autodromo Nazionale Monza',
        trackLengthM: 5793,
        sectorSplits: [0.33, 0.66, 1],
        lapNumber: 1,
        lapTimeSec,
        valid,
        sessionMode,
        weather,
        compound: weather === 'rain' ? 'W' : 'S',
        driverName,
        driverCode,
        teamId,
        carName,
        physicsActiveCount: 7,
        physicsLabel: 'Fisica 7/7 • IA 95%',
        sectors: [lapTimeSec * 0.33, lapTimeSec * 0.33, lapTimeSec * 0.34],
        samples: { d, t, v, th, br, st, g, rpm, x, z },
      };
    };

    // 10a. TelemetryFormat serialize/parse, CSV, interpolation & delta
    const lapFast = makeSyntheticLap({ id: 'lap_fast', lapTimeSec: 80.5 });
    const lapSlow = makeSyntheticLap({ id: 'lap_slow', lapTimeSec: 82.0, driverName: 'Luca Verdi', driverCode: 'VER' });
    const rawJson = serializeTelemetryJson(lapFast);
    const parsed = parseTelemetryJson(rawJson);
    assert.equal(parsed.ok, true, 'parseTelemetryJson must parse serialized .f1tel.json');
    assert.equal(parsed.lap.lapTimeSec, 80.5, 'Parsed lapTimeSec must match');
    assert.ok(parsed.lap.samples.d.length === 41, 'Parsed samples must keep full resolution');

    const csv = exportTelemetryCsv(parsed.lap);
    assert.ok(csv.includes('Speed_kmh,Throttle_pct,Brake_pct,Steer_pct'), 'CSV export must include telemetry headers');

    const mid = interpolateSampleAtProgress(parsed.lap, 0.5);
    assert.ok(Math.abs(mid.t - 40.25) < 0.05, `Mid-lap interpolated time should be ~40.25s (got ${mid.t})`);

    const deltaSeries = computeDeltaSeries(lapFast, lapSlow, 50);
    const endDelta = deltaSeries.delta[deltaSeries.delta.length - 1];
    assert.ok(Math.abs(endDelta - 1.5) < 0.05, `End-lap delta must be +1.5s (got ${endDelta})`);

    const stats = computeLapSummaryStats(parsed.lap);
    assert.ok(stats.maxSpeedKmh > 250 && stats.fullThrottlePct > 0 && stats.brakingPct > 0, 'Lap summary stats must compute speed/throttle/brake');

    // 10b. LapTelemetryRecorder capture (valid + invalidated Track Limits laps)
    const recordedEvents = [];
    const recorder = new LapTelemetryRecorder({
      sampleEveryTicks: 1,
      onLapRecorded: (lap) => recordedEvents.push(lap),
    });
    recorder.resetSession({
      trackId: 'monza_2026',
      trackName: 'Autodromo Nazionale Monza',
      trackLengthM: 5793,
      driverName: 'Test Driver',
      driverCode: 'TST',
    });

    const mockWs = {
      weather: 'dry',
      physicsSettings: { abs: false },
      trackData: { id: 'monza_2026', name: 'Autodromo Nazionale Monza', officialLength: 5793 },
      trackSurface: { totalLength: 5793 },
      sessionTiming: { sectorSplits: [0.33, 0.66, 1] },
      raceState: { mode: 'qualifying', status: 'racing' },
      qualifyingState: { stage: 'Q1' },
      sessionConfig: { mode: 'qualifying', teamId: 'ferrari', modelVariant: 'sf26' },
      cars: {
        player_1: {
          id: 'player_1',
          teamId: 'ferrari',
          modelVariant: 'sf26',
          forwardSpeed: 72,
          throttleInput: 0.95,
          brakeInput: 0,
          steerInput: 0.15,
          gear: 7,
          rpm: 11800,
          x: 10,
          z: 20,
          aeroTire: { compound: 'S' },
          timing: {
            lapStarted: true,
            isOutLap: false,
            lapProgress: 0.05,
            currentLapTime: 4,
            lastCompletedLap: null,
            lastLapSectorTimes: [27.1, 27.3, 27.0],
          },
        },
      },
      getCar(id) {
        return this.cars[id];
      },
    };

    for (let step = 1; step <= 12; step++) {
      mockWs.cars.player_1.timing.lapProgress = step * 0.08;
      mockWs.cars.player_1.timing.currentLapTime = step * 6.5;
      recorder.sampleFromWorldState(mockWs, 'player_1');
    }
    mockWs.cars.player_1.timing.lastCompletedLap = {
      seq: 1,
      lapTime: 81.4,
      valid: true,
      sessionMode: 'qualifying',
    };
    mockWs.cars.player_1.timing.lapProgress = 0.001;
    mockWs.cars.player_1.timing.currentLapTime = 0.05;
    recorder.sampleFromWorldState(mockWs, 'player_1');

    assert.equal(recorder.getSessionLaps().length, 1, 'Recorder must capture completed valid lap');
    assert.equal(recordedEvents.length, 1, 'onLapRecorded callback must fire once');
    assert.equal(recordedEvents[0].valid, true, 'Valid lap must be flagged valid=true');
    assert.equal(recordedEvents[0].qualifyingStage, 'Q1', 'Qualifying stage must be recorded');

    // Second lap invalidated by FIA Track Limits must still appear in session list with valid=false
    for (let step = 1; step <= 10; step++) {
      mockWs.cars.player_1.timing.lapProgress = step * 0.09;
      mockWs.cars.player_1.timing.currentLapTime = step * 7.2;
      recorder.sampleFromWorldState(mockWs, 'player_1');
    }
    mockWs.cars.player_1.timing.lastCompletedLap = {
      seq: 2,
      lapTime: 79.9,
      valid: false,
      sessionMode: 'qualifying',
    };
    recorder.sampleFromWorldState(mockWs, 'player_1');
    assert.equal(recorder.getSessionLaps().length, 2, 'Invalidated lap must still be inspectable in session laps');
    assert.equal(recorder.getSessionLaps()[1].valid, false, 'Invalidated lap must be flagged valid=false');

    // 10c. CloudSyncService (Multi-PC Login, Full Sync, Telemetry Library & Global Top-20)
    const pcAStorage = makeMockStorage();
    initAccountSystem(pcAStorage);
    const cloudPcA = new CloudSyncService({ explicitStorage: pcAStorage });
    await cloudPcA.init();

    const regA = await cloudPcA.registerWithUsername({
      username: 'matteo_f1',
      password: 'secret123',
      displayName: 'Matteo Rossi',
      teamId: 'ferrari',
    });
    assert.equal(regA.ok, true, 'Registering matteo_f1 must succeed');

    // Save active career progress, track record, setting, and telemetry library on PC A
    const carA = loadCareerState(pcAStorage);
    carA.careerStatus = 'active';
    carA.stats.racesCompleted = 5;
    carA.stats.wins = 3;
    carA.currentRoundIndex = 5;
    saveCareerState(carA, pcAStorage);
    evaluateLapRecord('monza_2026', 'qualifying', 80.5, { driverName: 'Matteo Rossi', driverCode: 'ROS', teamId: 'ferrari', teamName: 'Scuderia Ferrari' }, pcAStorage);
    saveTelemetryToLibrary(lapFast, pcAStorage);
    await cloudPcA.saveTelemetryToCloudLibrary(lapFast);
    await cloudPcA.syncNow();

    // Submit 2 valid laps for Matteo (only fastest should appear in Top 20) + 1 invalid lap (ignored)
    await cloudPcA.submitGlobalLapRecord(makeSyntheticLap({ id: 'm_slow', lapTimeSec: 82.4, driverName: 'Matteo Rossi', driverCode: 'ROS' }));
    await cloudPcA.submitGlobalLapRecord(makeSyntheticLap({ id: 'm_fast', lapTimeSec: 80.5, driverName: 'Matteo Rossi', driverCode: 'ROS', carName: 'Ferrari SF-26' }));
    await cloudPcA.submitGlobalLapRecord(makeSyntheticLap({ id: 'm_rain', lapTimeSec: 89.1, driverName: 'Matteo Rossi', driverCode: 'ROS', weather: 'rain' }));
    const invRes = await cloudPcA.submitGlobalLapRecord(makeSyntheticLap({ id: 'm_inv', lapTimeSec: 75.0, valid: false }));
    assert.equal(invRes.skipped, true, 'Invalid Track Limits lap must be rejected from global leaderboard');

    // Register a second player and submit a faster lap
    await cloudPcA.logout();
    const regB = await cloudPcA.registerWithUsername({
      username: 'luca_ver',
      password: 'pass456',
      displayName: 'Luca Verdi',
      teamId: 'mclaren',
    });
    assert.equal(regB.ok, true, 'Registering second player luca_ver must succeed');
    await cloudPcA.submitGlobalLapRecord(
      makeSyntheticLap({
        id: 'l_fast',
        lapTimeSec: 79.85,
        driverName: 'Luca Verdi',
        driverCode: 'VER',
        teamId: 'mclaren',
        carName: 'McLaren MCL40',
      })
    );

    // Check Global Top 20 (1 best per player!)
    const worldRecords = await cloudPcA.fetchAllTracksWorldRecords({ forceRefresh: true });
    assert.ok(worldRecords.monza_2026, 'World record map must include monza_2026');
    assert.equal(worldRecords.monza_2026.lapTimeSec, 79.85, 'World record #1 must be 79.85s');
    assert.equal(worldRecords.monza_2026.carName, 'McLaren MCL40', 'World record #1 must include car name');

    const top20All = await cloudPcA.fetchTrackLeaderboard('monza_2026', { weather: 'all', mode: 'all', limit: 20 });
    assert.equal(top20All.length, 2, 'Top 20 must deduplicate to 1 best lap per player (Matteo + Luca = 2)');
    assert.equal(top20All[0].driverName, 'Luca Verdi', '#1 in Top 20 must be Luca Verdi');
    assert.equal(top20All[1].driverName, 'Matteo Rossi', '#2 in Top 20 must be Matteo Rossi');
    assert.equal(top20All[1].lapTimeSec, 80.5, 'Matteo best lap in Top 20 must be 80.5s');

    const top20Rain = await cloudPcA.fetchTrackLeaderboard('monza_2026', { weather: 'rain', mode: 'all', limit: 20 });
    assert.equal(top20Rain.length, 1, 'Rain filter must return Matteo wet lap');
    assert.equal(top20Rain[0].lapTimeSec, 89.1, 'Rain filter best lap must be 89.1s');

    // Fetch telemetry on-demand for #1 row
    const top1Tel = await cloudPcA.fetchGlobalLapTelemetry(top20All[0].id);
    assert.ok(top1Tel && top1Tel.samples.d.length >= 10, 'On-demand Top 20 telemetry must include full samples');

    // Simulate logging into matteo_f1 from a BRAND NEW COMPUTER (fresh storage with shared cloud DB)
    const pcBStorage = makeMockStorage();
    pcBStorage.setItem(LOCAL_CLOUD_DB_KEY, pcAStorage.getItem(LOCAL_CLOUD_DB_KEY));
    initAccountSystem(pcBStorage);
    const cloudPcB = new CloudSyncService({ explicitStorage: pcBStorage });
    await cloudPcB.init();

    const badLogin = await cloudPcB.loginWithUsername({ username: 'matteo_f1', password: 'wrong' });
    assert.equal(badLogin.ok, false, 'Wrong password must be rejected');

    const goodLogin = await cloudPcB.loginWithUsername({ username: 'matteo_f1', password: 'secret123' });
    assert.equal(goodLogin.ok, true, 'Login from second computer with valid credentials must succeed');
    assert.equal(getActiveAccount(pcBStorage).name, 'Matteo Rossi', 'PC B must hydrate account display name');
    const hydratedCareer = loadCareerState(pcBStorage);
    assert.equal(hydratedCareer.currentRoundIndex, 5, 'PC B must hydrate full career progress');
    assert.equal(hydratedCareer.stats.wins, 3, 'PC B must hydrate career wins');
    assert.equal(loadAllTrackRecords(pcBStorage).monza_2026?.qualifyingBestLap?.time, 80.5, 'PC B must hydrate track records');
    assert.equal(listSavedTelemetries(pcBStorage).length, 1, 'PC B must hydrate saved telemetry library');
    assert.equal(findSavedTelemetriesByTrack('monza_2026', pcBStorage)[0].id, 'lap_fast', 'PC B library lap must match');

    deleteSavedTelemetry('lap_fast', pcBStorage);
    assert.equal(listSavedTelemetries(pcBStorage).length, 0, 'Deleting telemetry from library must succeed');
  }
  console.log('  PASS Step 10 Cloud Multi-PC Accounts, Lap Telemetry Recorder, .f1tel.json/CSV & Global Top 20');

  // --- Test Step 11: Multi-Class Dedicated Physics (F1 Modern / F1 Classic / WEC Hypercar / WEC Classic / GT3) ---
  console.log('\n--- Test Step 11: Multi-Class Dedicated Physics (5 Profiles, ABS/TC, Suspension, Endurance Wear) ---');
  {
    const DT = 1 / 60;
    const defaultRealisticSettings = {
      aerodynamics: true,
      tireDegradation: true,
      wheelLockup: true,
      tractionControlOff: false,
      highSpeedBrakeInstability: true,
      offTrackPenalties: true,
      rainPhysics: true,
      botAiLevel: 94,
    };

    const sampleCars = [
      { id: 'f1_modern', teamId: 'ferrari', modelVariant: 'sf26' },
      { id: 'f1_classic', teamId: 'lotus', modelVariant: 'lotus_72d' },
      { id: 'wec_hypercar', teamId: 'ferrari', modelVariant: '499p' },
      { id: 'wec_classic', teamId: 'mazda', modelVariant: '787b' },
      { id: 'gt3', teamId: 'porsche', modelVariant: '992_gt3_r' },
    ];

    // 11a. Top speed, max gear, 0-100 / 0-200 & RPM range across all 5 classes (45s full throttle)
    const topSpeeds = {};
    const accelStats = {};
    for (const spec of sampleCars) {
      assert.equal(resolveVehicleClassId(spec.teamId, spec.modelVariant), spec.id);
      const prof = VEHICLE_PHYSICS_PROFILES[spec.id];
      const car = createInitialCarState(`mc_top_${spec.id}`, { x: 0, y: 0, z: 0, heading: 0 }, spec);
      assert.equal(car.physicsClassId, spec.id);
      let maxGearSeen = 0;
      let maxRpmSeen = 0;
      let t100 = null;
      let t200 = null;
      for (let i = 1; i <= 45 * 60; i++) {
        stepCarPhysics(car, { forward: true, analogThrottle: 1 }, DT, null, 'dry', defaultRealisticSettings);
        const kmh = car.forwardSpeed * 3.6;
        if (t100 === null && kmh >= 100) t100 = i * DT;
        if (t200 === null && kmh >= 200) t200 = i * DT;
        if (car.gear > maxGearSeen) maxGearSeen = car.gear;
        if (car.rpm > maxRpmSeen) maxRpmSeen = car.rpm;
      }
      assert.ok(Number.isFinite(car.forwardSpeed), `${spec.id} forwardSpeed finite`);
      assert.equal(maxGearSeen, prof.car.gearCount, `${spec.id} must reach exact gearCount (${prof.car.gearCount}), got ${maxGearSeen}`);
      assert.ok(
        car.forwardSpeed <= prof.car.gearTopSpeeds[prof.car.gearCount] + 0.05,
        `${spec.id} must not exceed top gear cap`
      );
      assert.ok(maxRpmSeen <= prof.car.maxRpm + 5, `${spec.id} RPM must stay <= ${prof.car.maxRpm}`);
      topSpeeds[spec.id] = car.forwardSpeed;
      accelStats[spec.id] = { t100, t200, topKmh: car.forwardSpeed * 3.6 };
    }
    // Check prompt-velocità.md exact targets (F1: 345 / 2.6s / 4.8s, WEC: 330 / 3.0s / 7.0s, GT3: 285 / 3.2s / 9.8s)
    assert.ok(Math.abs(accelStats.f1_modern.topKmh - 345) <= 2.0, `F1 top speed ${accelStats.f1_modern.topKmh.toFixed(1)} != 345`);
    assert.ok(Math.abs(accelStats.wec_hypercar.topKmh - 330) <= 2.0, `WEC top speed ${accelStats.wec_hypercar.topKmh.toFixed(1)} != 330`);
    assert.ok(Math.abs(accelStats.gt3.topKmh - 285) <= 2.0, `GT3 top speed ${accelStats.gt3.topKmh.toFixed(1)} != 285`);
    assert.ok(Math.abs(accelStats.f1_modern.t100 - 2.6) <= 0.2, `F1 0-100 ${accelStats.f1_modern.t100?.toFixed(2)}s != 2.6s`);
    assert.ok(Math.abs(accelStats.f1_modern.t200 - 4.8) <= 0.3, `F1 0-200 ${accelStats.f1_modern.t200?.toFixed(2)}s != 4.8s`);
    assert.ok(Math.abs(accelStats.wec_hypercar.t100 - 3.0) <= 0.2, `WEC 0-100 ${accelStats.wec_hypercar.t100?.toFixed(2)}s != 3.0s`);
    assert.ok(Math.abs(accelStats.wec_hypercar.t200 - 7.0) <= 0.4, `WEC 0-200 ${accelStats.wec_hypercar.t200?.toFixed(2)}s != 7.0s`);
    assert.ok(Math.abs(accelStats.gt3.t100 - 3.2) <= 0.2, `GT3 0-100 ${accelStats.gt3.t100?.toFixed(2)}s != 3.2s`);
    assert.ok(Math.abs(accelStats.gt3.t200 - 9.8) <= 0.5, `GT3 0-200 ${accelStats.gt3.t200?.toFixed(2)}s != 9.8s`);
    assert.ok(
      topSpeeds.f1_modern > topSpeeds.wec_hypercar &&
        topSpeeds.wec_hypercar > topSpeeds.f1_classic &&
        topSpeeds.f1_classic > topSpeeds.gt3,
      `Top speed order invalid: F1=${topSpeeds.f1_modern.toFixed(1)}, WEC=${topSpeeds.wec_hypercar.toFixed(1)}, F1C=${topSpeeds.f1_classic.toFixed(1)}, GT3=${topSpeeds.gt3.toFixed(1)}`
    );

    // 11b. Braking distance from 200 km/h (55.56 m/s): F1 < WEC < GT3
    const measureBrakeDist = (spec) => {
      const car = createInitialCarState(`mc_brk_${spec.id}`, { x: 0, y: 0, z: 0, heading: 0 }, spec);
      const v0 = 200 / 3.6;
      car.vz = v0;
      car.forwardSpeed = v0;
      car.speed = v0;
      car.gear = Math.min(5, getVehiclePhysicsProfile(car).car.gearCount);
      for (let i = 0; i < 10 * 60 && car.forwardSpeed > 1.0; i++) {
        stepCarPhysics(car, { backward: true, analogBrake: 0.72 }, DT, null, 'dry', defaultRealisticSettings);
      }
      return car.z;
    };
    const brkF1 = measureBrakeDist(sampleCars[0]);
    const brkWec = measureBrakeDist(sampleCars[2]);
    const brkGt3 = measureBrakeDist(sampleCars[4]);
    assert.ok(
      brkF1 < brkWec && brkWec < brkGt3,
      `Braking distance order invalid: F1=${brkF1.toFixed(1)}m, WEC=${brkWec.toFixed(1)}m, GT3=${brkGt3.toFixed(1)}m`
    );

    // 11c. GT3 Racing ABS prevents front wheel lockup during hard turn-in braking, while F1 & WEC lock up
    const runHardTrailBrake = (spec) => {
      const car = createInitialCarState(`mc_abs_${spec.id}`, { x: 0, y: 0, z: 0, heading: 0 }, spec);
      car.vz = 62.0;
      car.forwardSpeed = 62.0;
      car.speed = 62.0;
      car.gear = 4;
      let anyLock = false;
      let anyAbs = false;
      for (let i = 0; i < 90 && car.forwardSpeed > 12; i++) {
        stepCarPhysics(
          car,
          { backward: true, left: true, analogBrake: 1.0, analogSteer: 0.55 },
          DT,
          null,
          'dry',
          defaultRealisticSettings
        );
        if (car.aeroTire.wheelLockup) anyLock = true;
        if (car.absActive) anyAbs = true;
      }
      return { anyLock, anyAbs };
    };
    const absF1 = runHardTrailBrake(sampleCars[0]);
    const absWec = runHardTrailBrake(sampleCars[2]);
    const absGt3 = runHardTrailBrake(sampleCars[4]);
    assert.equal(absF1.anyLock, true, 'F1 must lock up on hard trail braking with wheelLockup=true');
    assert.equal(absWec.anyLock, true, 'WEC Hypercar must lock up (no ABS) on hard trail braking');
    assert.equal(absGt3.anyLock, false, 'GT3 Racing ABS must prevent wheel lockup');
    assert.equal(absGt3.anyAbs, true, 'GT3 Racing ABS must report absActive=true');

    // 11d. Cornering downforce, lateral G, body roll & endurance tire wear (F1 vs WEC vs GT3)
    const runCornering = (spec, seconds = 6) => {
      const car = createInitialCarState(`mc_cor_${spec.id}`, { x: 0, y: 0, z: 0, heading: 0 }, spec);
      car.vz = 50.0;
      car.forwardSpeed = 50.0;
      car.speed = 50.0;
      car.gear = 4;
      let peakLat = 0;
      let peakDf = 0;
      let peakRoll = 0;
      for (let i = 0; i < seconds * 60; i++) {
        // Hold speed around ~50 m/s while cornering
        const keepThrottle = car.forwardSpeed < 50.0 ? 0.85 : 0.2;
        stepCarPhysics(
          car,
          { forward: true, left: true, analogThrottle: keepThrottle, analogSteer: 0.65 },
          DT,
          null,
          'dry',
          defaultRealisticSettings
        );
        peakLat = Math.max(peakLat, Math.abs(car.lastLatAccel));
        peakDf = Math.max(peakDf, car.aeroTire.downforceKg);
        peakRoll = Math.max(peakRoll, Math.abs(car.suspension.roll));
      }
      return { peakLat, peakDf, peakRoll, wear: 1.0 - car.aeroTire.tireHealth };
    };
    const corF1 = runCornering(sampleCars[0]);
    const corWec = runCornering(sampleCars[2]);
    const corGt3 = runCornering(sampleCars[4]);
    assert.ok(corF1.peakDf > corWec.peakDf && corWec.peakDf > corGt3.peakDf, 'Downforce order F1 > WEC > GT3');
    assert.ok(corF1.peakLat > corWec.peakLat && corWec.peakLat > corGt3.peakLat, 'Lateral accel order F1 > WEC > GT3');
    assert.ok(corGt3.peakRoll > corF1.peakRoll * 1.15, `GT3 roll (${corGt3.peakRoll.toFixed(4)}) must exceed F1 roll (${corF1.peakRoll.toFixed(4)})`);
    assert.ok(corWec.wear < corF1.wear * 0.80 && corGt3.wear < corF1.wear * 0.80, 'WEC/GT3 endurance tire wear must be lower than F1');

    // 11e. GT3 Racing TC activates on hard corner-exit throttle and obeys tractionControlOff override
    const runExitThrottle = (tcOff) => {
      const car = createInitialCarState('mc_tc_gt3', { x: 0, y: 0, z: 0, heading: 0 }, sampleCars[4]);
      car.vz = 18.0;
      car.forwardSpeed = 18.0;
      car.speed = 18.0;
      car.gear = 1;
      let anyTc = false;
      let maxSpin = 0;
      const settings = { ...defaultRealisticSettings, tractionControlOff: tcOff };
      for (let i = 0; i < 60; i++) {
        stepCarPhysics(
          car,
          { forward: true, left: true, analogThrottle: 1.0, analogSteer: 0.75 },
          DT,
          null,
          'rain',
          settings
        );
        if (car.tcActive) anyTc = true;
        maxSpin = Math.max(maxSpin, car.wheelSpinSlip);
      }
      return { anyTc, maxSpin };
    };
    const tcDefault = runExitThrottle(false);
    const tcDisabled = runExitThrottle(true);
    assert.equal(tcDefault.anyTc, true, 'GT3 Racing TC must activate on wet corner exit');
    assert.equal(tcDisabled.anyTc, false, 'tractionControlOff=true must disable GT3 Racing TC');
    assert.ok(tcDisabled.maxSpin > tcDefault.maxSpin, 'Disabling GT3 Racing TC must increase rear wheelspin');

    console.log(
      `  PASS Step 11 Multi-Class Physics (Top km/h: F1 ${(topSpeeds.f1_modern * 3.6).toFixed(0)} | WEC ${(topSpeeds.wec_hypercar * 3.6).toFixed(0)} | F1C ${(topSpeeds.f1_classic * 3.6).toFixed(0)} | GT3 ${(topSpeeds.gt3 * 3.6).toFixed(0)}; 0-100/0-200: F1 ${accelStats.f1_modern.t100.toFixed(2)}/${accelStats.f1_modern.t200.toFixed(2)}s | WEC ${accelStats.wec_hypercar.t100.toFixed(2)}/${accelStats.wec_hypercar.t200.toFixed(2)}s | GT3 ${accelStats.gt3.t100.toFixed(2)}/${accelStats.gt3.t200.toFixed(2)}s; Brake 200->0: F1 ${brkF1.toFixed(0)}m | WEC ${brkWec.toFixed(0)}m | GT3 ${brkGt3.toFixed(0)}m)`
    );
  }

  console.log('\n--- Test Step 12: Multi-Class AI Grids (22 GT3 @ Imola, 16 WEC @ Le Mans) & Qualifying ---');
  {
    const { LOCAL_PLAYER_ID } = await import('../src/config/constants.js');
    const { getCategoryGridRoster } = await import('../src/config/classic_cars_data.js');
    const { normalizeTelemetryLap } = await import('../src/telemetry/TelemetryFormat.js');

    const gt3Roster = getCategoryGridRoster('gt3');
    const wecRoster = getCategoryGridRoster('wec');
    assert.equal(gt3Roster.length, 22, `Expected 22 GT3 drivers, got ${gt3Roster.length}`);
    assert.ok(gt3Roster.some((d) => d.templateKey === 'bmw_m4_gt3_carbon_2022'), 'GT3 roster must include bmw_m4_gt3_carbon_2022');
    assert.ok(gt3Roster.some((d) => d.templateKey === 'corvette_c8r_gt3_tf_sport'), 'GT3 roster must include corvette_c8r_gt3_tf_sport');
    assert.equal(wecRoster.length, 16, `Expected 16 WEC drivers, got ${wecRoster.length}`);
    assert.equal(getCategoryGridRoster('f1'), null, 'F1 grid must keep F1_2026_DRIVERS default');

    const runGridSmoke = (trackId, teamId, modelVariant, driverId, expectedCount, expectedClasses) => {
      const ws = new WorldState(getTrackById(trackId));
      ws.startSession(
        {
          trackId,
          mode: 'race',
          withBots: true,
          playerTeamId: teamId,
          playerModelVariant: modelVariant,
          playerDriverId: driverId,
          playerGridIndex: 4,
          lapLimit: 3,
          skipCountdown: true,
        },
        LOCAL_PLAYER_ID
      );
      if (ws.raceState) {
        ws.raceState.status = 'racing';
        ws.raceState.lightsOn = 0;
      }
      const cars = Object.values(ws.cars);
      assert.equal(cars.length, expectedCount, `${trackId} expected ${expectedCount} cars, got ${cars.length}`);
      for (const c of cars) {
        assert.ok(c.modelVariant, `${c.id} must have modelVariant assigned`);
        assert.ok(expectedClasses.includes(c.physicsClassId), `${c.id} invalid physicsClassId ${c.physicsClassId}`);
      }
      // Step 120 ticks (2.0s) with player holding full throttle
      for (let t = 0; t < 120; t++) {
        ws.step({ [LOCAL_PLAYER_ID]: { forward: true, analogThrottle: 1.0 } }, 1 / 60);
      }
      for (const c of Object.values(ws.cars)) {
        assert.ok(Number.isFinite(c.x) && Number.isFinite(c.z) && Number.isFinite(c.speed), `${c.id} produced NaN`);
        const prof = getVehiclePhysicsProfile(c);
        const topCap = prof.car.gearTopSpeeds[prof.car.gearCount] * 1.12;
        assert.ok(c.speed <= topCap, `${c.id} speed ${c.speed.toFixed(1)} exceeded cap ${topCap.toFixed(1)}`);
      }
      return ws;
    };

    const gt3Ws = runGridSmoke('imola_wec', 'porsche', '992_gt3_r', 'estre_992', 22, ['gt3']);
    const wecWs = runGridSmoke('le_mans_sarthe', 'ferrari', '499p', 'fuoco', 16, ['wec_hypercar', 'wec_classic']);

    // Verify F1 2026 grid remains strictly 22 f1_modern cars
    const f1Ws = new WorldState(getTrackById('monza_2026'));
    f1Ws.startSession(
      { trackId: 'monza_2026', mode: 'race', withBots: true, playerTeamId: 'ferrari', playerModelVariant: 'sf26', playerDriverId: 'leclerc' },
      LOCAL_PLAYER_ID
    );
    assert.equal(Object.keys(f1Ws.cars).length, 22, 'F1 2026 grid must stay 22 cars');
    assert.ok(Object.values(f1Ws.cars).every((c) => c.physicsClassId === 'f1_modern'), 'All F1 2026 cars must be f1_modern');

    // Verify Qualifying dynamic cutoffs for GT3 (22 -> 17 -> 10) & WEC (16 -> 12 -> 8)
    for (const [tid, tm, mv, drv, expectedTotal, q1Next, q2Next] of [
      ['imola_wec', 'porsche', '992_gt3_r', 'estre_992', 22, 17, 10],
      ['le_mans_sarthe', 'ferrari', '499p', 'fuoco', 16, 12, 8],
    ]) {
      const qws = new WorldState(getTrackById(tid));
      qws.startSession(
        { trackId: tid, mode: 'qualifying', withBots: true, playerTeamId: tm, playerModelVariant: mv, playerDriverId: drv },
        LOCAL_PLAYER_ID
      );
      assert.equal(qws.qualifyingState.activeDriverIds.length, expectedTotal, `${tid} Q1 count`);
      qws.skipAllQualifyingToRace(LOCAL_PLAYER_ID);
      assert.equal(Object.keys(qws.cars).length, expectedTotal, `${tid} race grid after quali must keep ${expectedTotal} cars`);
      assert.ok(
        Object.values(qws.cars).every((c) => c.modelVariant),
        `${tid} race cars after quali must keep modelVariant`
      );
    }

    // Verify telemetry metadata preserves physicsClassId
    const telLap = normalizeTelemetryLap({
      trackId: 'imola_wec',
      lapTimeSec: 102.456,
      physicsClassId: 'gt3',
      samples: { d: [0, 0.5, 1], t: [0, 51, 102.456], v: [120, 210, 140], th: [100, 100, 100], br: [0, 0, 0] },
    });
    assert.equal(telLap.physicsClassId, 'gt3', 'Telemetry lap must preserve physicsClassId');

    console.log(
      `  PASS Step 12 Multi-Class Grids (${Object.keys(gt3Ws.cars).length} GT3 @ Imola, ${Object.keys(wecWs.cars).length} WEC @ Le Mans, 22 F1 @ Monza + dynamic Q1/Q2/Q3 & telemetry class)`
    );
  }

  console.log('\n--- Test Step 13: Custom HUD Config, 21 Widgets, Multi-Profiles & JSON Import/Export ---');
  {
    const {
      CUSTOM_METRIC_DEFS,
      WIDGET_CATALOG,
      WIDGET_CATALOG_LIST,
      buildCustomProfileFromPreset,
      createCustomHudProfile,
      createDefaultCustomHudState,
      createWidgetInstance,
      deleteCustomHudProfile,
      duplicateCustomHudProfile,
      exportCustomHudProfileJson,
      getEffectiveWidgetVisibility,
      importCustomHudProfileJson,
      renameCustomHudProfile,
    } = await import('../src/config/customHudConfig.js');
    const { HUD_LAYOUTS, normalizeHudLayoutId } = await import('../src/config/hudLayouts.js');
    const { KEYBIND_ACTIONS } = await import('../src/config/keybindings.js');

    assert.equal(HUD_LAYOUTS.length, 5, 'Expected 5 HUD layouts including custom');
    assert.equal(normalizeHudLayoutId('custom'), 'custom', 'custom HUD layout must normalize cleanly');
    assert.ok(KEYBIND_ACTIONS.some((a) => a.id === 'editHud'), 'editHud keybind action must exist');
    assert.equal(WIDGET_CATALOG_LIST.length, 21, `Expected 21 widget types, got ${WIDGET_CATALOG_LIST.length}`);
    assert.ok(CUSTOM_METRIC_DEFS.length >= 22, 'Expected >= 22 custom metric definitions');

    // Preset conversion sanity for all 4 presets
    for (const preset of ['broadcast', 'lama', 'f1_arc', 'minimal']) {
      const p = buildCustomProfileFromPreset(preset);
      assert.ok(p.widgets.length >= 3, `Preset ${preset} must produce >= 3 widgets`);
      assert.ok(p.widgets.every((w) => WIDGET_CATALOG[w.type]), `Preset ${preset} has unknown widget type`);
    }

    // CRUD multi-profile lifecycle
    let store = createDefaultCustomHudState();
    assert.ok(store.profiles.length >= 1, 'Default store must have at least 1 profile');
    const created = createCustomHudProfile(store, 'Test Gara', 'lama');
    assert.equal(created.error, null);
    store = created.store;
    const newId = created.profile.id;
    store = renameCustomHudProfile(store, newId, 'Gara Endurance');
    assert.equal(store.profiles.find((p) => p.id === newId).name, 'Gara Endurance');
    const dup = duplicateCustomHudProfile(store, newId);
    assert.equal(dup.error, null);
    store = dup.store;
    // Delete all down to 1 -> last must be protected
    while (store.profiles.length > 1) {
      const del = deleteCustomHudProfile(store, store.profiles[store.profiles.length - 1].id);
      assert.equal(del.deleted, true);
      store = del.store;
    }
    const lastDel = deleteCustomHudProfile(store, store.profiles[0].id);
    assert.equal(lastDel.deleted, false, 'Must protect the last remaining custom HUD profile');

    // Export / Import round-trip + invalid JSON rejection + clamping
    const customCard = createWidgetInstance('custom_metrics', {
      xPct: 999,
      yPct: -50,
      scale: 9.9,
      opacity: 0.01,
      options: { title: 'GOMME', columns: 2, metrics: ['speedKmh', 'tireTempAvg', 'invalid_metric'] },
    });
    assert.equal(customCard.xPct, 100, 'xPct must clamp to 100');
    assert.equal(customCard.yPct, 0, 'yPct must clamp to 0');
    assert.equal(customCard.scale, 1.6, 'scale must clamp to 1.6');
    assert.equal(customCard.opacity, 0.25, 'opacity must clamp to 0.25');
    assert.deepEqual(customCard.options.metrics, ['speedKmh', 'tireTempAvg'], 'Invalid metrics must be filtered');

    const exported = exportCustomHudProfileJson({ ...store.profiles[0], widgets: [...store.profiles[0].widgets, customCard] });
    const imported = importCustomHudProfileJson(exported);
    assert.equal(imported.ok, true, 'Valid exported JSON must import cleanly');
    assert.ok(imported.profile.widgets.some((w) => w.type === 'custom_metrics' && w.options.title === 'GOMME'));
    assert.equal(importCustomHudProfileJson('{broken').ok, false, 'Broken JSON must fail safely');
    assert.equal(importCustomHudProfileJson('{"widgets":[]}').ok, false, 'Empty widgets must fail safely');

    // cameraRule evaluation matrix
    const wAll = createWidgetInstance('speed_gear', { cameraRule: 'all', enabled: true });
    const wNoCockpit = createWidgetInstance('halo_hud', { cameraRule: 'hide_cockpit', enabled: true });
    const wTcamOnly = createWidgetInstance('g_force', { cameraRule: 'tcam_only', enabled: true });
    assert.equal(getEffectiveWidgetVisibility(wAll, 'cockpit'), true);
    assert.equal(getEffectiveWidgetVisibility(wNoCockpit, 'cockpit'), false);
    assert.equal(getEffectiveWidgetVisibility(wNoCockpit, 'tcam'), true);
    assert.equal(getEffectiveWidgetVisibility(wNoCockpit, 'bonnet'), true);
    assert.equal(getEffectiveWidgetVisibility(wTcamOnly, 'tcam'), true);
    assert.equal(getEffectiveWidgetVisibility(wTcamOnly, 'bonnet'), false);
    assert.equal(getEffectiveWidgetVisibility(wTcamOnly, 'cockpit'), false);

    console.log(
      `  PASS Step 13 Custom HUD (${WIDGET_CATALOG_LIST.length} widgets, ${CUSTOM_METRIC_DEFS.length} metrics, 4 preset seeds, CRUD, JSON round-trip & camera rules)`
    );
  }

  console.log('\n--- Test Step 14: Per-Physics-Class Track Records (5 Classes & Legacy Migration) ---');
  {
    const {
      RECORD_PHYSICS_CLASS_IDS,
      getTrackClassSummary,
      getTrackRecord,
      resetTrackRecords,
    } = await import('../src/career/TrackRecordsStorage.js');

    const map = new Map();
    const mockStorage = {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
    };

    assert.equal(RECORD_PHYSICS_CLASS_IDS.length, 5, 'Expected 5 distinct physics classes');

    // Legacy flat record migration -> mapped to f1_modern
    mockStorage.setItem(TRACK_RECORDS_STORAGE_KEY, JSON.stringify({
      monza_2026: {
        qualifyingBestLap: { time: 79.123, driverName: 'Legacy', driverCode: 'LEG', teamId: 'ferrari', teamName: 'Ferrari' },
        bestSectors: [{ time: 24.5, mode: 'qualifying' }, null, null],
      },
    }));
    const legacyF1 = getTrackRecord('monza_2026', mockStorage, 'f1_modern');
    assert.equal(legacyF1.qualifyingBestLap?.time, 79.123, 'Legacy record must migrate into f1_modern');
    const legacyGt3 = getTrackRecord('monza_2026', mockStorage, 'gt3');
    assert.equal(legacyGt3.qualifyingBestLap, null, 'Legacy F1 record must not leak into gt3');

    // Save separate records for F1, WEC, GT3 on the same track
    const rGt3 = evaluateLapRecord('monza_2026', 'qualifying', 105.4, {
      driverName: 'GT Driver', driverCode: 'GTD', teamId: 'porsche', teamName: 'Porsche', physicsClassId: 'gt3',
    }, mockStorage);
    assert.equal(rGt3.isNewRecord, true);
    assert.equal(rGt3.physicsClassId, 'gt3');

    const rWec = evaluateLapRecord('monza_2026', 'qualifying', 92.8, {
      driverName: 'WEC Driver', driverCode: 'WEC', teamId: 'ferrari', teamName: 'Ferrari', physicsClassId: 'wec_hypercar',
    }, mockStorage);
    assert.equal(rWec.isNewRecord, true);
    assert.equal(rWec.physicsClassId, 'wec_hypercar');

    evaluateSectorRecord('monza_2026', 0, 31.2, { physicsClassId: 'gt3', mode: 'qualifying' }, mockStorage);

    assert.equal(getTrackRecord('monza_2026', mockStorage, 'f1_modern').qualifyingBestLap?.time, 79.123);
    assert.equal(getTrackRecord('monza_2026', mockStorage, 'wec_hypercar').qualifyingBestLap?.time, 92.8);
    assert.equal(getTrackRecord('monza_2026', mockStorage, 'gt3').qualifyingBestLap?.time, 105.4);
    assert.equal(getTrackRecord('monza_2026', mockStorage, 'gt3').bestSectors[0]?.time, 31.2);
    assert.equal(getTrackRecord('monza_2026', mockStorage, 'f1_modern').bestSectors[0]?.time, 24.5);

    const summary = getTrackClassSummary('monza_2026', mockStorage);
    assert.equal(summary.length, 5);
    assert.equal(summary.find((s) => s.classId === 'f1_modern')?.hasAnyRecord, true);
    assert.equal(summary.find((s) => s.classId === 'gt3')?.hasAnyRecord, true);
    assert.equal(summary.find((s) => s.classId === 'wec_classic')?.hasAnyRecord, false);

    // Resetting only GT3 must keep F1 & WEC untouched
    resetTrackRecords('monza_2026', mockStorage, 'gt3');
    assert.equal(getTrackRecord('monza_2026', mockStorage, 'gt3').qualifyingBestLap, null);
    assert.equal(getTrackRecord('monza_2026', mockStorage, 'f1_modern').qualifyingBestLap?.time, 79.123);
    assert.equal(getTrackRecord('monza_2026', mockStorage, 'wec_hypercar').qualifyingBestLap?.time, 92.8);

    console.log('  PASS Step 14 Per-Physics-Class Track Records (5 classes, legacy migration, class reset)');
  }

  console.log('\n--- Test Step 15: Multi-Class Pit Stops (Renault, F1 Classic, WEC, GT3, Air-Jacks & All Modes) ---');
  {
    const {
      ensureSessionPitAssignments,
      getCarPitGarage,
      getCarPitStall,
      getPitStopTimingForClass,
      beginRacePitStop,
      computePitStopVisualState,
      handleAutoPitBoxControl,
      updatePitLaneManager,
    } = await import('../src/race/PitLaneManager.js');

    // 1) Verifica durate e tipo martinetti per ciascuna delle 5 classi fisiche
    const tF1Mod = getPitStopTimingForClass('f1_modern');
    const tF1Cl = getPitStopTimingForClass('f1_classic');
    const tGt3 = getPitStopTimingForClass('gt3');
    const tWec = getPitStopTimingForClass('wec_hypercar');
    const tWecCl = getPitStopTimingForClass('wec_classic');
    assert.ok(tF1Mod.minDuration >= 2.2 && tF1Mod.minDuration <= 2.5 && !tF1Mod.usesAirJacks);
    assert.ok(tF1Cl.minDuration >= 4.0 && tF1Cl.minDuration <= 4.6 && !tF1Cl.usesAirJacks);
    assert.ok(tGt3.minDuration >= 5.0 && tGt3.minDuration <= 5.6 && tGt3.usesAirJacks);
    assert.ok(tWec.minDuration >= 6.0 && tWec.minDuration <= 6.6 && tWec.usesAirJacks);
    assert.ok(tWecCl.minDuration >= 6.2 && tWecCl.minDuration <= 6.8 && tWecCl.usesAirJacks);

    // 2) Cattura automatica nel box e pit stop completo su Renault F1, Porsche GT3, Peugeot WEC, Mazda WEC, Lotus Classic
    const monzaData = getTrackById('monza_2026');
    const extraCases = [
      { mode: 'practice', teamId: 'renault', driverId: 'alonso', number: 5, classId: 'f1_classic', expectAir: false },
      { mode: 'race', teamId: 'porsche', driverId: 'bernhard', number: 911, classId: 'gt3', expectAir: true },
      { mode: 'qualifying', teamId: 'peugeot', driverId: 'vergn_wec', number: 93, classId: 'wec_hypercar', expectAir: true },
      { mode: 'practice', teamId: 'mazda', driverId: 'herbert', number: 55, classId: 'wec_classic', expectAir: true },
      { mode: 'race', teamId: 'lotus', driverId: 'fittipaldi', number: 8, classId: 'f1_classic', expectAir: false },
      { mode: 'practice', teamId: 'bmw', driverId: 'bmwd', number: 46, classId: 'gt3', expectAir: true },
      { mode: 'practice', teamId: 'lamborghini', driverId: 'lamd', number: 63, classId: 'gt3', expectAir: true },
      { mode: 'practice', teamId: 'mercedes_amg', driverId: 'amgd', number: 77, classId: 'gt3', expectAir: true },
    ];

    for (const tc of extraCases) {
      const ws = new WorldState(monzaData);
      ws.startSession({
        mode: tc.mode,
        trackId: 'monza_2026',
        startingCompound: 'M',
        playerTeamId: tc.teamId,
        playerDriverId: tc.driverId,
      }, 'player_1');
      const pitLane = ws.trackSurface.pitLane;
      const car = ws.getCar('player_1');
      assert.ok(car, `player_1 missing for ${tc.teamId}`);
      car.teamId = tc.teamId;
      car.driverId = tc.driverId;
      car.number = tc.number;
      car.physicsClassId = tc.classId;
      car.nextPitCompound = 'S';
      car.pitBoxLeaveCooldown = 0;

      // Inizializza assegnazione dinamica del box
      const assignments = ensureSessionPitAssignments(pitLane, ws.cars);
      assert.ok(Array.isArray(assignments) && assignments.length === pitLane.garages.length);
      const garage = getCarPitGarage(pitLane, car);
      const stall = getCarPitStall(pitLane, car);
      assert.ok(garage && garage.teamId === tc.teamId, `${tc.teamId} must receive a dynamic garage`);
      assert.ok(stall && stall.teamId === tc.teamId, `${tc.teamId} must receive a dynamic stall`);
      assert.ok(
        assignments.some((a) => a.teamId === tc.teamId && a.isRebranded === true),
        `${tc.teamId} must mark its assigned bay as rebranded`
      );

      // Posiziona l'auto poco prima della piazzola in speed_zone e verifica la cattura AUTO_BOX_STOP
      car.x = garage.pitStopPos.x - Math.sin(garage.heading) * 4.0;
      car.y = garage.pitStopPos.y ?? 0;
      car.z = garage.pitStopPos.z - Math.cos(garage.heading) * 4.0;
      car.heading = garage.heading;
      car.vx = Math.sin(garage.heading) * 8.0;
      car.vz = Math.cos(garage.heading) * 8.0;
      car.pitState = 'PIT_ENTRY_LANE';
      const pq = { inPitLane: true, zone: 'speed_zone', sMeters: garage.sCenterM - 4.0 };
      const captured = handleAutoPitBoxControl(car, { forward: false }, 0.05, ws.trackSurface, pq, null);
      assert.equal(captured, true, `${tc.teamId} must be captured by handleAutoPitBoxControl`);
      assert.equal(car.pitState, 'AUTO_BOX_STOP', `${tc.teamId} must transition to AUTO_BOX_STOP`);

      // Simula fine allineamento -> IN_PIT_BOX -> PIT_STOPPING animato in tutte e 3 le modalità
      car.pitState = 'IN_PIT_BOX';
      ws.raceState.mode = tc.mode;
      if (tc.mode === 'qualifying') {
        ws.qualifyingState = { status: 'running' };
      }
      updatePitLaneManager(ws, {}, 0.05, 'player_1');
      assert.equal(car.pitState, 'PIT_STOPPING', `${tc.teamId} (${tc.mode}) must start animated PIT_STOPPING`);
      const visStart = computePitStopVisualState(car);
      assert.equal(visStart.usesAirJacks, tc.expectAir, `${tc.teamId} usesAirJacks mismatch`);
      assert.equal(visStart.swapped, false);

      // Avanza fino al completamento della sosta
      let guard = 0;
      while (car.pitState === 'PIT_STOPPING' && guard < 400) {
        updatePitLaneManager(ws, {}, 0.05, 'player_1');
        guard += 1;
      }
      assert.equal(car.pitState, 'PIT_EXIT_LANE', `${tc.teamId} (${tc.mode}) must finish pit stop and release`);
      assert.equal(car.aeroTire.compound, 'S', `${tc.teamId} must fit requested S compound`);
      assert.equal(car.pitStopCount, 1);
    }

    // 3) Verifica beginRacePitStop su f1_modern non ha regressioni di durata
    const f1Car = { id: 'f1', driverId: 'lec', physicsClassId: 'f1_modern', pitStopCount: 0, aeroTire: { compound: 'M' }, nextPitCompound: 'S' };
    beginRacePitStop(f1Car, { tick: 10, weather: 'dry' });
    assert.ok(f1Car.pitStopDuration >= 2.25 && f1Car.pitStopDuration <= 2.77, `f1_modern duration unexpected: ${f1Car.pitStopDuration}`);
    assert.equal(f1Car.pitStopUsesAirJacks, false);

    console.log('  PASS Step 15 Multi-Class Pit Stops (8 extra teams, 5 classes, air-jacks & race/practice/qualifying)');
  }

  console.log('\n--- Test Step 16: Real Telemetry Live Delta Engine & Reference Modes ---');
  {
    const memMap = new Map();
    const fakeStorage = {
      getItem: (k) => (memMap.has(k) ? memMap.get(k) : null),
      setItem: (k, v) => memMap.set(k, String(v)),
      removeItem: (k) => memMap.delete(k),
    };

    const makeRefLap = (id, lapTimeSec, { v0 = 280, physicsClassId = 'f1_modern', sessionMode = 'practice', trackId = 'monza_2026' } = {}) => ({
      id,
      trackId,
      physicsClassId,
      lapTimeSec,
      valid: true,
      sessionMode,
      samples: {
        d: [0, 0.25, 0.5, 0.75, 1.0],
        t: [0, lapTimeSec * 0.25, lapTimeSec * 0.5, lapTimeSec * 0.75, lapTimeSec],
        v: [v0, 310, 260, 290, 320],
      },
    });

    // 1) Pure math: ahead (-) & gaining speed vs behind (+) & losing speed
    const flyingRef = makeRefLap('pb_monza', 80.0, { v0: 295 });
    const carAhead = {
      vx: 0,
      vz: 272 / 3.6, // 272 km/h vs ref 260 km/h at d=0.5 => +12 km/h gaining
      pitState: 'ON_TRACK',
      surface: 'asphalt',
      timing: {
        lapStarted: true,
        isOutLap: false,
        isStandingStartLap: false,
        highestSectorReached: 1,
        lapProgress: 0.5,
        currentLapTime: 39.6, // ref at d=0.5 is 40.0 => -0.400s ahead
      },
    };
    const resAhead = computeLiveTelemetryDelta(carAhead, flyingRef, { raceStatus: 'racing', sessionMode: 'practice' });
    assert.equal(resAhead.active, true);
    assert.ok(Math.abs(resAhead.deltaSec - -0.4) < 1e-6, `Expected -0.400s, got ${resAhead.deltaSec}`);
    assert.ok(Math.abs(resAhead.speedDeltaKmh - 12.0) < 0.2, `Expected +12 km/h, got ${resAhead.speedDeltaKmh}`);
    assert.equal(resAhead.trend, 'gaining');

    const carBehind = {
      ...carAhead,
      vz: 245 / 3.6, // 245 vs 260 => -15 km/h losing
      timing: { ...carAhead.timing, currentLapTime: 40.75 }, // +0.750s behind
    };
    const resBehind = computeLiveTelemetryDelta(carBehind, flyingRef, { raceStatus: 'racing', sessionMode: 'practice' });
    assert.equal(resBehind.active, true);
    assert.ok(Math.abs(resBehind.deltaSec - 0.75) < 1e-6);
    assert.equal(resBehind.trend, 'losing');

    // 2) Guards: out-lap, pit lane, and standing-start Lap 1 vs flying lap
    const resOutLap = computeLiveTelemetryDelta(
      { ...carAhead, timing: { ...carAhead.timing, isOutLap: true } },
      flyingRef,
      { raceStatus: 'racing', sessionMode: 'qualifying' }
    );
    assert.equal(resOutLap.active, false);
    assert.equal(resOutLap.deltaSec, null);

    const resStandingVsFlying = computeLiveTelemetryDelta(
      { ...carAhead, timing: { ...carAhead.timing, isStandingStartLap: true } },
      flyingRef,
      { raceStatus: 'racing', sessionMode: 'race' }
    );
    assert.equal(resStandingVsFlying.active, false);
    assert.equal(resStandingVsFlying.status, 'standing_start');

    const raceStandingRef = makeRefLap('race_l1', 85.0, { v0: 0, sessionMode: 'race' });
    const resStandingVsRace = computeLiveTelemetryDelta(
      { ...carAhead, timing: { ...carAhead.timing, isStandingStartLap: true, currentLapTime: 42.0 } },
      raceStandingRef,
      { raceStatus: 'racing', sessionMode: 'race' }
    );
    assert.equal(resStandingVsRace.active, true);
    assert.ok(Math.abs(resStandingVsRace.deltaSec - -0.5) < 1e-6);

    // 3) LiveDeltaTracker reference modes + silent fallback + persistence
    const sessionLaps = [];
    const mockRecorder = { getSessionLaps: () => sessionLaps };
    const globalRef = makeRefLap('wr_monza', 78.0);
    const mockCloud = {
      fetchTrackLeaderboard: async () => [{ id: 'wr_monza', lapTimeSec: 78.0 }],
      fetchGlobalLapTelemetry: async () => globalRef,
    };

    const tracker = new LiveDeltaTracker({
      cloudSync: mockCloud,
      lapRecorder: mockRecorder,
      explicitStorage: fakeStorage,
      referenceMode: 'personal',
    });

    const mockWs = {
      trackData: { id: 'monza_2026' },
      raceState: { status: 'racing', mode: 'practice' },
      cars: { p1: { ...carAhead, physicsClassId: 'f1_modern', timing: { ...carAhead.timing } } },
    };

    // No ref yet -> silent null (no fake synthetic delta!)
    tracker.updatePlayerDelta(mockWs, 'p1');
    assert.equal(mockWs.cars.p1.timing.liveDelta, null);
    assert.equal(mockWs.cars.p1.timing.liveDeltaStatus, 'no_ref');

    // Save personal best -> active immediately
    assert.equal(savePersonalBestDeltaRef(flyingRef, fakeStorage), true);
    tracker.refreshPersonalBest();
    tracker.updatePlayerDelta(mockWs, 'p1');
    assert.ok(Math.abs(mockWs.cars.p1.timing.liveDelta - -0.4) < 1e-6);
    assert.equal(mockWs.cars.p1.timing.liveDeltaSource, 'personal');

    // Switch to session mode with no session laps -> null
    tracker.updatePlayerDelta(mockWs, 'p1', 'session');
    assert.equal(mockWs.cars.p1.timing.liveDelta, null);

    // Add a valid session lap (82.0s) -> session mode compares against 82.0s (41.0s at d=0.5 -> -1.4s)
    sessionLaps.push(makeRefLap('sess_1', 82.0));
    tracker.updatePlayerDelta(mockWs, 'p1', 'session');
    assert.ok(Math.abs(mockWs.cars.p1.timing.liveDelta - -1.4) < 1e-6);
    assert.equal(mockWs.cars.p1.timing.liveDeltaSource, 'session');

    // Switch to global mode -> async fetch populates WR (78.0s -> 39.0s at d=0.5 -> +0.6s)
    tracker.setReferenceMode('global');
    await new Promise((r) => setTimeout(r, 20));
    tracker.updatePlayerDelta(mockWs, 'p1', 'global');
    assert.ok(Math.abs(mockWs.cars.p1.timing.liveDelta - 0.6) < 1e-6);
    assert.equal(mockWs.cars.p1.timing.liveDeltaSource, 'global');

    console.log('  PASS Step 16 Real Telemetry Live Delta Engine & Reference Modes');
  }

  // Step 18: Flying Lap Timing Reset & Corrupted Sector Record Repair
  {
    const {
      TRACK_RECORDS_STORAGE_KEY,
      TRACK_RECORDS_S2_FIX_KEY,
      TRACK_RECORDS_FLYING_LAP_FIX_KEY,
      getMinValidSectorSec,
      loadAllTrackRecords,
      evaluateSectorRecord,
      repairCorruptedSectorRecords,
    } = await import('../src/career/TrackRecordsStorage.js');
    const { WorldState } = await import('../src/core/WorldState.js');
    const { getScopedStorageKey } = await import('../src/career/AccountStorage.js');

    const map = new Map();
    const mockStorage = {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
    };

    // 1) Physical lower bound rejects bogus 03.733 flying-lap S3
    assert.ok(getMinValidSectorSec('albert_park_2026', 2) >= 16.0);
    assert.ok(getMinValidSectorSec('monza_2026', 2) >= 23.0);
    const rejected = evaluateSectorRecord(
      'albert_park_2026',
      2,
      3.733,
      { driverName: 'samuele minardi', driverCode: 'SAM', teamId: 'mclaren', mode: 'practice', physicsClassId: 'f1_modern' },
      mockStorage
    );
    assert.equal(rejected.isNewRecord, false, '03.733 S3 must be rejected as physically impossible');

    // 2) One-shot migration replaces corrupted 03.733 with best valid post-fix telemetry sector
    const recKey = getScopedStorageKey(TRACK_RECORDS_STORAGE_KEY, mockStorage);
    const s2Key = getScopedStorageKey(TRACK_RECORDS_S2_FIX_KEY, mockStorage);
    const flyKey = getScopedStorageKey(TRACK_RECORDS_FLYING_LAP_FIX_KEY, mockStorage);
    const libKey = getScopedStorageKey('f1_2026_telemetry_library_v1', mockStorage);

    mockStorage.setItem(s2Key, '1');
    mockStorage.removeItem(flyKey);
    mockStorage.setItem(recKey, JSON.stringify({
      albert_park_2026: {
        bestSectors: [
          { time: 21.317, driverName: 'samuele minardi', driverCode: 'SAM', teamId: 'mclaren', teamName: 'McLaren', mode: 'practice', physicsClassId: 'f1_modern' },
          { time: 20.333, driverName: 'samuele minardi', driverCode: 'SAM', teamId: 'mclaren', teamName: 'McLaren', mode: 'practice', physicsClassId: 'f1_modern' },
          { time: 3.733, driverName: 'samuele minardi', driverCode: 'SAM', teamId: 'mclaren', teamName: 'McLaren', mode: 'practice', physicsClassId: 'f1_modern' },
        ],
        byClass: {
          f1_modern: {
            bestSectors: [
              { time: 21.317, driverName: 'samuele minardi', driverCode: 'SAM', teamId: 'mclaren', teamName: 'McLaren', mode: 'practice', physicsClassId: 'f1_modern' },
              { time: 20.333, driverName: 'samuele minardi', driverCode: 'SAM', teamId: 'mclaren', teamName: 'McLaren', mode: 'practice', physicsClassId: 'f1_modern' },
              { time: 3.733, driverName: 'samuele minardi', driverCode: 'SAM', teamId: 'mclaren', teamName: 'McLaren', mode: 'practice', physicsClassId: 'f1_modern' },
            ],
          },
          gt3: {
            bestSectors: [null, null, { time: 4.102, driverName: 'Test', driverCode: 'TST', teamId: 'corvette', teamName: 'Corvette', mode: 'practice', physicsClassId: 'gt3' }],
          },
        },
      },
    }));
    mockStorage.setItem(libKey, JSON.stringify([
      {
        trackId: 'albert_park_2026',
        physicsClassId: 'f1_modern',
        valid: true,
        sessionMode: 'practice',
        lapTimeSec: 68.150,
        sectors: [21.400, 20.467, 26.283],
        driverName: 'samuele minardi',
        driverCode: 'SAM',
        teamId: 'mclaren',
        carName: 'McLaren MCL40 (2026)',
        recordedAt: '2026-12-26T12:00:00.000Z',
      },
      {
        trackId: 'albert_park_2026',
        physicsClassId: 'f1_modern',
        valid: true,
        sessionMode: 'practice',
        lapTimeSec: 66.967,
        sectors: [21.317, 20.333, 25.317],
        driverName: 'samuele minardi',
        driverCode: 'SAM',
        teamId: 'mclaren',
        carName: 'McLaren MCL40 (2026)',
        recordedAt: '2026-12-26T14:00:00.000Z',
      },
    ]));

    const loaded = loadAllTrackRecords(mockStorage);
    assert.equal(loaded.albert_park_2026.byClass.f1_modern.bestSectors[2].time, 25.317, 'F1 corrupted S3 replaced with best valid post-fix lap S3');
    assert.equal(loaded.albert_park_2026.bestSectors[2].time, 25.317, 'Flat S3 synced with repaired valid S3');
    assert.equal(loaded.albert_park_2026.byClass.f1_modern.bestSectors[0].time, 21.317, 'Valid S1 preserved');
    assert.equal(loaded.albert_park_2026.byClass.gt3.bestSectors[2], null, 'Corrupted GT3 S3 with no matching telemetry cleared');
    assert.equal(mockStorage.getItem(flyKey), '1', 'Flying-lap fix flag persisted');

    // Direct repair call is idempotent after cleanup
    const secondPass = repairCorruptedSectorRecords(mockStorage);
    assert.equal(secondPass.changed, false, 'Repair must be idempotent');

    // 3) teleportCarToFlyingLap resets real TimingSystem fields cleanly
    const { getTrackById: getTrackForFly } = await import('../src/tracks/calendar2026/index.js');
    const ws = new WorldState(getTrackForFly('albert_park_2026'));
    ws.startSession({ mode: 'practice', teamId: 'mclaren', driverId: 'norris', weather: 'dry' });
    const player = ws.getCar('player_1');
    player.timing.currentSectorIndex = 2;
    player.timing.highestSectorReached = 2;
    player.timing.currentSectorStatuses = ['green', 'green', 'pending'];
    player.timing.currentSectorTimes = [21.3, 20.4, null];
    player.timing.pendingCompletedSectors = [{ seq: 99, sectorIndex: 1, duration: 20.4, valid: true }];
    const tp = ws.teleportCarToFlyingLap('player_1', 300);
    assert.equal(tp.ok, true);
    assert.equal(player.timing.isOutLap, true);
    assert.equal(player.timing.lapStarted, false);
    assert.equal(player.timing.currentSectorIndex, 0);
    assert.equal(player.timing.highestSectorReached, 0);
    assert.equal(player.timing.pendingCompletedSectors.length, 0);
    assert.ok(player.timing.rawLapProgress > 0.85, `Expected spawn rawLapProgress near end of lap, got ${player.timing.rawLapProgress}`);

    console.log(
      '  PASS Step 18 Flying Lap Timing Reset & Corrupted Sector Repair (03.733 rejected & replaced with 25.317, GT3 bogus S3 cleared, real fields reset)'
    );
  }

  // Step 19: Global Times Wipe (keep Melbourne WR) & Top-Down Replay Time Interpolation
  {
    const {
      GLOBAL_TIMES_WIPE_KEEP_MELBOURNE_KEY,
      PENDING_CLOUD_TIMES_WIPE_KEY,
      runGlobalTimesWipeExceptMelbourneWrIfNeeded,
    } = await import('../src/career/TrackRecordsStorage.js');
    const { interpolateSampleAtTime } = await import('../src/telemetry/TelemetryFormat.js');
    const { TelemetryTopDownReplay } = await import('../src/ui/TelemetryTopDownReplay.js');

    // 1) Time interpolation for Tempo Reale replay
    const lapA = {
      samples: {
        d: [0, 0.5, 1.0],
        t: [0, 30, 60],
        v: [200, 300, 250],
        th: [100, 100, 80],
        br: [0, 0, 20],
        st: [0, -10, 5],
        g: [5, 8, 7],
        rpm: [11000, 12500, 11800],
        x: [0, 100, 200],
        z: [0, 50, 100],
      },
    };
    const mid = interpolateSampleAtTime(lapA, 15);
    assert.ok(Math.abs(mid.d - 0.25) < 1e-4);
    assert.ok(Math.abs(mid.v - 250) < 1e-4);
    assert.ok(Math.abs(mid.x - 50) < 1e-4);
    assert.equal(mid.finished, false);
    const done = interpolateSampleAtTime(lapA, 90);
    assert.equal(done.finished, true);
    assert.equal(done.d, 1.0);

    // 2) Global times wipe preserves ONLY Melbourne world record + career/settings
    const storeMap = new Map();
    const mockStore = {
      getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
      setItem: (k, v) => storeMap.set(k, String(v)),
      removeItem: (k) => storeMap.delete(k),
      key: (i) => [...storeMap.keys()][i] ?? null,
      get length() { return storeMap.size; },
    };
    mockStore.setItem('f1_2026_accounts_registry_v2', JSON.stringify({
      activeAccountId: 'acc_sam',
      accounts: [{ id: 'acc_sam', name: 'Sam' }],
    }));
    mockStore.setItem('f1_2026_acc_acc_sam__f1_game_track_records_v1', JSON.stringify({
      monza_2026: { bestSectors: [{ time: 25.0 }, { time: 24.0 }, { time: 26.0 }] },
      albert_park_2026: { bestSectors: [{ time: 21.3 }, { time: 20.3 }, { time: 25.3 }] },
    }));
    mockStore.setItem('f1_2026_acc_acc_sam__f1_2026_telemetry_library_v1', JSON.stringify([{ id: 'lap1' }]));
    mockStore.setItem('f1_2026_acc_acc_sam__f1_2026_ai_coach_best_microsectors_v1', JSON.stringify({ monza: [1, 2] }));
    mockStore.setItem('f1_2026_acc_acc_sam__f1_game_career_v1', JSON.stringify({ playerName: 'Sam', stats: { wins: 3 } }));
    mockStore.setItem('f1_2026_local_cloud_db_v1', JSON.stringify({
      users: {
        sam: {
          id: 'u1',
          snapshot: { track_records: { monza_2026: {} }, career_state: { wins: 3 } },
          savedTelemetries: [{ id: 'cloud_lap' }],
        },
      },
      globalLapRecords: [
        { id: 'wr_mel', track_id: 'albert_park_2026', lap_time_sec: 66.967 },
        { id: 'wr_monza', track_id: 'monza_2026', lap_time_sec: 72.100 },
      ],
    }));

    const wipeRes = runGlobalTimesWipeExceptMelbourneWrIfNeeded(mockStore);
    assert.equal(wipeRes.ran, true);
    assert.equal(wipeRes.accountsWiped, 1);
    assert.equal(wipeRes.keptMelbourneRecords, 1);
    assert.equal(wipeRes.removedGlobalRecords, 1);
    assert.equal(mockStore.getItem('f1_2026_acc_acc_sam__f1_game_track_records_v1'), '{}');
    assert.equal(mockStore.getItem('f1_2026_acc_acc_sam__f1_2026_telemetry_library_v1'), '[]');
    assert.equal(mockStore.getItem('f1_2026_acc_acc_sam__f1_2026_ai_coach_best_microsectors_v1'), '{}');
    assert.equal(mockStore.getItem(`f1_2026_acc_acc_sam__${PENDING_CLOUD_TIMES_WIPE_KEY}`), '1');
    // Career untouched
    assert.deepEqual(JSON.parse(mockStore.getItem('f1_2026_acc_acc_sam__f1_game_career_v1')), { playerName: 'Sam', stats: { wins: 3 } });
    // Cloud DB keeps ONLY Melbourne WR
    const cloudAfter = JSON.parse(mockStore.getItem('f1_2026_local_cloud_db_v1'));
    assert.equal(cloudAfter.globalLapRecords.length, 1);
    assert.equal(cloudAfter.globalLapRecords[0].track_id, 'albert_park_2026');
    assert.deepEqual(cloudAfter.users.sam.snapshot.track_records, {});
    assert.deepEqual(cloudAfter.users.sam.savedTelemetries, []);
    // Idempotent second call
    const wipeAgain = runGlobalTimesWipeExceptMelbourneWrIfNeeded(mockStore);
    assert.equal(wipeAgain.ran, false);
    assert.equal(mockStore.getItem(GLOBAL_TIMES_WIPE_KEEP_MELBOURNE_KEY), '1');
    // Headless instantiation safe
    const rp = new TelemetryTopDownReplay(null);
    assert.equal(typeof rp.play, 'function');
    assert.equal(typeof rp.setState, 'function');
    rp.destroy();

    console.log(
      '  PASS Step 19 Global Times Wipe (kept Melbourne WR only, career safe, idempotent) & Top-Down Replay Time Interpolation'
    );
  }

  // Step 20: Full Local Data Reset (all local data wiped, remote Supabase config kept, idempotent)
  {
    const {
      FULL_LOCAL_RESET_FLAG_KEY,
      SUPABASE_RUNTIME_CFG_KEEP_KEY,
      runFullLocalDataResetIfNeeded,
    } = await import('../src/career/AccountStorage.js');

    const map = new Map([
      ['f1_2026_accounts_registry_v2', '{"accounts":[{"id":"acc_1"}]}'],
      ['f1_2026_acc_acc_1__f1_game_career_v1', '{"wins":5}'],
      ['f1_2026_acc_acc_1__f1_game_track_records_v1', '{"albert_park_2026":{}}'],
      ['f1_2026_acc_acc_1__f1_2026_telemetry_library_v1', '[{"id":"lap1"}]'],
      ['f1_2026_acc_acc_1__f1_game_custom_hud_profiles_v1', '{"profiles":[]}'],
      ['f1_2026_acc_acc_1__f1_game_keybindings_v1', '{"throttle":"KeyW"}'],
      ['f1_2026_local_cloud_db_v1', '{"globalLapRecords":[{"track_id":"albert_park_2026"}]}'],
      ['gioco_f1_team_models_v1', '{"ferrari":"sf26"}'],
      ['sb-demo-auth-token', '{"access_token":"tok"}'],
      ['unrelated_key', 'keep_me'],
      [SUPABASE_RUNTIME_CFG_KEEP_KEY, '{"url":"https://x.supabase.co","anonKey":"k"}'],
    ]);
    const mockStore = {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
      key: (i) => [...map.keys()][i] ?? null,
      get length() { return map.size; },
    };

    const res = runFullLocalDataResetIfNeeded(mockStore);
    assert.equal(res.ran, true);
    assert.equal(res.removedCount, 9);
    assert.equal(mockStore.getItem('f1_2026_accounts_registry_v2'), null);
    assert.equal(mockStore.getItem('f1_2026_acc_acc_1__f1_game_career_v1'), null);
    assert.equal(mockStore.getItem('f1_2026_acc_acc_1__f1_game_track_records_v1'), null);
    assert.equal(mockStore.getItem('f1_2026_acc_acc_1__f1_2026_telemetry_library_v1'), null);
    assert.equal(mockStore.getItem('f1_2026_acc_acc_1__f1_game_custom_hud_profiles_v1'), null);
    assert.equal(mockStore.getItem('f1_2026_acc_acc_1__f1_game_keybindings_v1'), null);
    assert.equal(mockStore.getItem('f1_2026_local_cloud_db_v1'), null);
    assert.equal(mockStore.getItem('gioco_f1_team_models_v1'), null);
    assert.equal(mockStore.getItem('sb-demo-auth-token'), null);
    assert.equal(mockStore.getItem('unrelated_key'), 'keep_me');
    assert.ok(mockStore.getItem(SUPABASE_RUNTIME_CFG_KEEP_KEY));
    assert.equal(mockStore.getItem(FULL_LOCAL_RESET_FLAG_KEY), '1');
    assert.equal(mockStore.getItem('f1_2026_pending_cloud_times_wipe_v1'), null, 'Must NOT trigger remote Supabase wipe');

    // Idempotent second call
    const again = runFullLocalDataResetIfNeeded(mockStore);
    assert.equal(again.ran, false);

    console.log(
      '  PASS Step 20 Full Local Data Reset (9 local keys wiped, remote Supabase untouched, idempotent)'
    );
  }

  // Step 21: Transparent Halo Central Column Setting & F1 Halo Whitelist
  {
    const {
      DEFAULT_HALO_COLUMN_MODE,
      loadHaloColumnMode,
      normalizeHaloColumnMode,
      saveHaloColumnMode,
    } = await import('../src/rendering/CameraController.js');
    const { HALO_F1_TEMPLATE_IDS, templateHasHalo } = await import('../src/cars/CarModel3D.js');

    const map = new Map();
    const mockStore = {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
    };
    assert.equal(DEFAULT_HALO_COLUMN_MODE, 'solid');
    assert.equal(loadHaloColumnMode(mockStore), 'solid');
    assert.equal(normalizeHaloColumnMode('bogus'), 'solid');
    assert.equal(saveHaloColumnMode('transparent', mockStore), 'transparent');
    assert.equal(loadHaloColumnMode(mockStore), 'transparent');
    assert.equal(saveHaloColumnMode('solid', mockStore), 'solid');

    // Only F1 cars with Halo (11 F1 2026 + SF71H 2018 + RB16B 2021 = 13)
    assert.equal(HALO_F1_TEMPLATE_IDS.size, 13);
    assert.equal(templateHasHalo('ferrari'), true);
    assert.equal(templateHasHalo('mclaren'), true);
    assert.equal(templateHasHalo('ferrari_sf71h'), true);
    assert.equal(templateHasHalo('red_bull_rb16b'), true);
    // Pre-2018 F1 and WEC/GT3 must NOT have Halo
    assert.equal(templateHasHalo('ferrari_f2004'), false);
    assert.equal(templateHasHalo('renault_r25'), false);
    assert.equal(templateHasHalo('ferrari_499p'), false);
    assert.equal(templateHasHalo('ferrari_296_gt3'), false);
    assert.equal(templateHasHalo('corvette_c8r_gt3_tf_sport'), false);

    console.log(
      '  PASS Step 21 Transparent Halo Central Column (13 Halo F1 models whitelisted, non-Halo F1/WEC/GT3 excluded, storage round-trip)'
    );
  }

  // Step 22: Surface-Aware Runoff (Grass Shake & Grip Loss Only on Grass/Gravel, Not Concrete/Asphalt)
  {
    const { createTrackSurface, queryTrackSurface } = await import('../src/tracks/TrackSurface.js');
    const { getTrackById } = await import('../src/tracks/calendar2026/index.js');
    const { SURFACE_PHYSICS } = await import('../src/config/constants.js');
    const { createInitialCarState, stepCarPhysics } = await import('../src/physics/CarPhysics.js');
    const { FIXED_DT } = await import('../src/config/constants.js');

    assert.equal(SURFACE_PHYSICS.runoff.gripMultiplier, 1.0);
    assert.equal(SURFACE_PHYSICS.runoff.tractionMultiplier, 1.0);
    assert.equal(SURFACE_PHYSICS.runoff.brakeMultiplier, 1.0);
    assert.equal(SURFACE_PHYSICS.runoff.extraRollingDrag, 0.0);
    assert.equal(SURFACE_PHYSICS.runoff.yawInstability, 0.0);

    const findSidePoint = (surf, sideSign, extraFromEdgeM) => {
      // Sceglie un campione lontano dalla pit lane così si verifica la via di fuga esterna pura
      const s = surf.samples[Math.floor(surf.sampleCount * 0.45)];
      const barOff = sideSign >= 0 ? s.leftBarrierOffset : s.rightBarrierOffset;
      const hw = s.halfWidth ?? surf.halfTrackWidth;
      const hasK = sideSign >= 0 ? s.leftHasKerb : s.rightHasKerb;
      const edge = hw + (hasK ? surf.kerbWidth : 0);
      const lat = Math.min(barOff - 0.15, edge + extraFromEdgeM);
      return {
        s,
        x: s.x + s.nx * lat * sideSign,
        z: s.z + s.nz * lat * sideSign,
        barOff,
        edge,
      };
    };

    const melbSurf = createTrackSurface(getTrackById('albert_park_2026'));
    const bhrSurf = createTrackSurface(getTrackById('bahrain_2026'));
    const monSurf = createTrackSurface(getTrackById('monaco_2026'));
    const monzaSurf = createTrackSurface(getTrackById('monza_2026'));

    assert.equal(melbSurf.runoffMode, 'gravel');
    assert.equal(bhrSurf.runoffMode, 'striped_asphalt');
    assert.equal(monSurf.runoffMode, 'street');
    assert.equal(monzaSurf.runoffMode, 'italian_apron_gravel');

    // Melbourne: fuori dalle righe/cordolo -> 'grass' (perdita grip + effetto tremante + contaminazione)
    const melbPt = findSidePoint(melbSurf, 1, 1.2);
    const melbQ = queryTrackSurface(melbSurf, melbPt.x, melbPt.z);
    assert.equal(melbQ.surface, 'grass', `Melbourne runoff must be grass, got ${melbQ.surface}`);

    // Bahrain: fuori dalle righe/cordolo ma dentro barriera -> 'runoff' (cemento: grip 100%, zero tremolio)
    const bhrPt = findSidePoint(bhrSurf, 1, 2.0);
    const bhrQ = queryTrackSurface(bhrSurf, bhrPt.x, bhrPt.z);
    assert.equal(bhrQ.surface, 'runoff', `Bahrain runoff must be runoff, got ${bhrQ.surface}`);

    // Bahrain: oltre barriera -> fallback 'grass'
    const bhrFarQ = queryTrackSurface(
      bhrSurf,
      bhrPt.s.x + bhrPt.s.nx * (bhrPt.barOff + 4.0),
      bhrPt.s.z + bhrPt.s.nz * (bhrPt.barOff + 4.0)
    );
    assert.equal(bhrFarQ.surface, 'grass', 'Beyond barrier must remain grass fallback');

    // Monaco (cittadino): fuori dalle righe -> 'runoff'
    const monPt = findSidePoint(monSurf, 1, 0.5);
    const monQ = queryTrackSurface(monSurf, monPt.x, monPt.z);
    assert.equal(monQ.surface, 'runoff', `Monaco runoff must be runoff, got ${monQ.surface}`);

    // Monza (italian_apron_gravel): grembiule interno = 'runoff', ghiaia esterna = 'grass'
    const mzInnerPt = findSidePoint(monzaSurf, 1, 0.6);
    const mzOuterPt = findSidePoint(monzaSurf, 1, Math.max(3.5, (mzInnerPt.barOff - mzInnerPt.edge) * 0.78));
    assert.equal(queryTrackSurface(monzaSurf, mzInnerPt.x, mzInnerPt.z).surface, 'runoff', 'Monza inner apron must be runoff');
    assert.equal(queryTrackSurface(monzaSurf, mzOuterPt.x, mzOuterPt.z).surface, 'grass', 'Monza outer gravel must be grass');

    // Verifica fisica reale a 180 km/h: Bahrein (runoff) vs Melbourne (grass)
    const initAt = (pt, surf) => {
      const car = createInitialCarState({ id: 't' });
      car.x = pt.x;
      car.z = pt.z;
      car.heading = Math.atan2(pt.s.tx, pt.s.tz);
      const spd = 180 / 3.6;
      car.vx = pt.s.tx * spd;
      car.vz = pt.s.tz * spd;
      car.forwardSpeed = spd;
      car.speed = spd;
      car.surface = queryTrackSurface(surf, pt.x, pt.z).surface;
      car.trackSampleIndex = pt.s.index;
      return car;
    };

    const carBhr = initAt(bhrPt, bhrSurf);
    const carMelb = initAt(melbPt, melbSurf);
    const keepOnBand = (car, surf, sideSign, extraM) => {
      const idx = car.trackSampleIndex ?? 0;
      const s = surf.samples[idx];
      const hw = s.halfWidth ?? surf.halfTrackWidth;
      const barOff = sideSign >= 0 ? s.leftBarrierOffset : s.rightBarrierOffset;
      const hasK = sideSign >= 0 ? s.leftHasKerb : s.rightHasKerb;
      const lat = Math.min(barOff - 0.15, hw + (hasK ? surf.kerbWidth : 0) + extraM);
      car.x = s.x + s.nx * lat * sideSign;
      car.z = s.z + s.nz * lat * sideSign;
      car.heading = Math.atan2(s.tx, s.tz);
      car.vx = s.tx * car.forwardSpeed;
      car.vz = s.tz * car.forwardSpeed;
      car.surface = queryTrackSurface(surf, car.x, car.z).surface;
    };
    for (let i = 0; i < 45; i++) {
      stepCarPhysics(carBhr, { forward: false, backward: false, left: false, right: false }, FIXED_DT, bhrSurf, 'dry', 'realistic');
      stepCarPhysics(carMelb, { forward: false, backward: false, left: false, right: false }, FIXED_DT, melbSurf, 'dry', 'realistic');
      keepOnBand(carBhr, bhrSurf, 1, 2.0);
      keepOnBand(carMelb, melbSurf, 1, 1.2);
    }
    assert.equal(carBhr.surface, 'runoff', 'Bahrain car must remain on concrete runoff');
    assert.equal(carMelb.surface, 'grass', 'Melbourne car must remain on grass runoff');
    assert.equal(carBhr.smoothedSurfaceGrip, 1.0, 'Bahrain concrete runoff must preserve 100% grip');
    assert.equal(carBhr.aeroTire.contaminationLevel, 0, 'Bahrain concrete runoff must NOT contaminate tires');
    assert.ok(carMelb.smoothedSurfaceGrip < 0.45, `Melbourne grass runoff must lose grip, got ${carMelb.smoothedSurfaceGrip}`);
    assert.ok(carMelb.aeroTire.contaminationLevel > 0.1, 'Melbourne grass runoff must contaminate tires');
    assert.ok(
      carBhr.forwardSpeed > carMelb.forwardSpeed + 5.0,
      `Bahrain concrete must decelerate much less than Melbourne grass (${carBhr.forwardSpeed.toFixed(1)} vs ${carMelb.forwardSpeed.toFixed(1)})`
    );

    // Verifica camera vibration: zero tremolio su cemento ('runoff'), attivo su erba ('grass')
    const { CameraController } = await import('../src/rendering/CameraController.js');
    const camBhr = new CameraController();
    const camMelb = new CameraController();
    let vibBhr = null;
    let vibMelb = null;
    for (let i = 0; i < 20; i++) {
      vibBhr = camBhr._computeMicroVibration({ surface: 'runoff', speed: 50 }, 'cockpit', 50, FIXED_DT);
      vibMelb = camMelb._computeMicroVibration({ surface: 'grass', speed: 50 }, 'cockpit', 50, FIXED_DT);
    }
    assert.equal(vibBhr.dx, 0, 'Camera dx shake must be 0 on concrete runoff');
    assert.equal(vibBhr.dy, 0, 'Camera dy shake must be 0 on concrete runoff');
    assert.equal(vibBhr.roll, 0, 'Camera roll shake must be 0 on concrete runoff');
    assert.ok(
      Math.hypot(vibMelb.dx, vibMelb.dy) > 0 || Math.abs(vibMelb.roll) > 0,
      'Camera shake must be active on grass runoff'
    );

    // Regressione: i cartelli staccata 50/100/150/200m in runoff non devono sparire sulle piste in cemento ('runoff')
    const { computeBrakingBoardsLayout } = await import('../src/tracks/TrackProps3D.js');
    const bhrBoards = computeBrakingBoardsLayout(bhrSurf, getTrackBiomeConfig(getTrackById('bahrain_2026')));
    const melbBoards = computeBrakingBoardsLayout(melbSurf, getTrackBiomeConfig(getTrackById('albert_park_2026')));
    const bhrRunoffBoards = bhrBoards.filter((b) => b.mountMode === 'runoff');
    const monzaBoards = computeBrakingBoardsLayout(monzaSurf, getTrackBiomeConfig(getTrackById('monza_2026')));
    assert.ok(bhrBoards.length >= 12, `Bahrain must place braking boards (got ${bhrBoards.length})`);
    assert.ok(bhrRunoffBoards.length >= 8, `Bahrain concrete runoff must still host runoff braking boards (got ${bhrRunoffBoards.length})`);
    assert.ok(monzaBoards.length >= 8, `Monza must place braking boards (got ${monzaBoards.length})`);
    assert.ok(melbBoards.length >= 10, `Melbourne must place braking boards (got ${melbBoards.length})`);

    console.log(
      `  PASS Step 22 Surface-Aware Runoff (Melbourne grass grip=${carMelb.smoothedSurfaceGrip.toFixed(2)} contam=${carMelb.aeroTire.contaminationLevel.toFixed(2)} | Bahrain concrete grip=${carBhr.smoothedSurfaceGrip.toFixed(2)} contam=0 | Boards BHR=${bhrBoards.length} (runoff=${bhrRunoffBoards.length}) MON=${monzaBoards.length} MEL=${melbBoards.length})`
    );
  }
  console.log('\nALL TESTS PASSED!');
}

runAllTests().catch((err) => {
  console.error(err);
  process.exit(1);
});

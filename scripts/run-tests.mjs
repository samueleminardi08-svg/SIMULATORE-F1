import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPhysicsDiagnosticSuite } from '../src/physics/PhysicsDiagnostics.js';
import { GameLoop } from '../src/core/GameLoop.js';
import { InputManager } from '../src/input/InputManager.js';
import { stepVirtualInput } from '../src/input/VirtualInputFilter.js';
import { LoadingScreenManager } from '../src/ui/LoadingScreenManager.js';
import { WorldState } from '../src/core/WorldState.js';
import { getTrackById, CALENDAR_2026_TRACKS } from '../src/tracks/calendar2026/index.js';
import { getTrackBiomeConfig } from '../src/tracks/TrackBiomes.js';
import { createTrackSurface, queryTrackSurface, queryTrackSurfaceInto } from '../src/tracks/TrackSurface.js';
import {
  PIT_ARCHITECTURE_STYLES,
  PIT_LANE_CONFIG_BY_TRACK,
  getPitLaneConfig,
} from '../src/tracks/PitLaneConfig.js';
import {
  evaluateExitTunnelProfile,
  isInsidePitFootprint,
  queryPitLaneInto,
} from '../src/tracks/PitLaneGeometry.js';
import { buildTrackMeshGroup } from '../src/tracks/TrackBuilder.js';
import { PitGuideOverlay3D } from '../src/rendering/PitGuideOverlay3D.js';
import { PitStopAnimator3D } from '../src/rendering/PitStopAnimator3D.js';
import { buildTrackWater3D } from '../src/tracks/TrackWater3D.js';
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
    SKY_PRESETS.clear_day.asphaltEnvIntensity >= 0.48 && SKY_PRESETS.clear_day.asphaltEnvIntensity <= 0.65,
    'Clear day asphaltEnvIntensity must be calibrated in [0.48, 0.65]'
  );
  assert.ok(
    SKY_PRESETS.clear_day.asphaltSpecularIntensity >= 0.55 && SKY_PRESETS.clear_day.asphaltSpecularIntensity <= 0.70,
    'Clear day asphaltSpecularIntensity must be calibrated in [0.55, 0.70]'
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
  console.log('\nALL TESTS PASSED!');
}

runAllTests().catch((err) => {
  console.error(err);
  process.exit(1);
});

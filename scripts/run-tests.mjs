import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPhysicsDiagnosticSuite } from '../src/physics/PhysicsDiagnostics.js';
import { WorldState } from '../src/core/WorldState.js';
import { getTrackById, CALENDAR_2026_TRACKS } from '../src/tracks/calendar2026/index.js';
import { createTrackSurface, queryTrackSurfaceInto } from '../src/tracks/TrackSurface.js';
import { queryPitLaneInto } from '../src/tracks/PitLaneGeometry.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function runAllTests() {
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
  console.log('\nALL TESTS PASSED!');
}

runAllTests();

#!/usr/bin/env node
/**
 * Verifica automatica rigorosa su TUTTE le 24 piste FIA F1 2026:
 * 1. Controlla `buildTrackMeshGroup(track)` su tutti i 24 circuiti (zero errori headless,
 *    preservazione indici child 0..3, presenza di `TrackProps3D`, `TrackGrandstands`,
 *    `TrackBrakingBoards`, `TrackWater3D`, `TrackLandmarks3D`, `FIA_ContinuousCatchFence`).
 * 2. Verifica `0` penetrazioni terreno/erba sopra asfalto, cordoli e pit lane (pre e post DEM).
 * 3. Verifica `0` tratti stradali sospesi nel vuoto senza sottostruttura (`RoadSubstructure` / `OverpassBridgeDeck`).
 * 4. Verifica `0` collisioni e `0` prop fluttuanti (`|y - grassY| <= 0.25m`) per TUTTI gli oggetti a terra.
 * 5. Verifica `0` geometrie low-poly (`bg_forest` / `barrels` / `powerBoxes` = 0) e 24/24 environment JSON v4 con DEM.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CALENDAR_2026_TRACKS } from '../src/tracks/calendar2026/index.js';
import { getTrackBiomeConfig } from '../src/tracks/TrackBiomes.js';
import { buildTrackMeshGroup, computeOverpassMask, evaluateGrassMeshHeightAt } from '../src/tracks/TrackBuilder.js';
import { computeTrackPropsLayout } from '../src/tracks/TrackProps3D.js';
import { evaluateExitTunnelProfile, isInsidePitFootprint } from '../src/tracks/PitLaneGeometry.js';
import { queryTrackSurface } from '../src/tracks/TrackSurface.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_DIR = path.resolve(__dirname, '../public/assets/environment');

let totalCollisions = 0;
let totalFloating = 0;
let totalInstances = 0;

console.log('=== VERIFICA COMPLETA 24 PISTE F1 2026 (BUGFIX + QUALITA SIMULATORE) ===\n');

for (const track of CALENDAR_2026_TRACKS) {
  let realEnv = null;
  const envFile = path.join(ENV_DIR, `${track.id}.json`);
  if (!fs.existsSync(envFile)) {
    throw new Error(`Track ${track.id}: file environment JSON mancante (${envFile})`);
  }
  realEnv = JSON.parse(fs.readFileSync(envFile, 'utf8'));
  if ((realEnv.version ?? 0) < 4 || !realEnv.heightGrid?.valuesDm?.length) {
    throw new Error(`Track ${track.id}: environment JSON deve essere v4 con heightGrid DEM valido!`);
  }

  const built = buildTrackMeshGroup(track);
  const { group, trackSurface, biome } = built;
  const resolvedBiome = biome || getTrackBiomeConfig(track);

  if (!group || group.children.length < 5) {
    throw new Error(`Track ${track.id}: struttura group inattesa (${group?.children?.length})`);
  }
  if (!group.getObjectByName('TrackProps3D')) throw new Error(`Track ${track.id}: TrackProps3D mancante!`);
  if (!group.getObjectByName('TrackGrandstands')) throw new Error(`Track ${track.id}: TrackGrandstands mancante!`);
  const brakingBoardsGroup = group.getObjectByName('TrackBrakingBoards');
  if (!brakingBoardsGroup || brakingBoardsGroup.children.length === 0) {
    throw new Error(`Track ${track.id}: TrackBrakingBoards mancante o vuoto!`);
  }
  if (!group.getObjectByName('TrackWater3D')) throw new Error(`Track ${track.id}: TrackWater3D mancante!`);
  if (!group.getObjectByName('TrackLandmarks3D')) throw new Error(`Track ${track.id}: TrackLandmarks3D mancante!`);
  if (!group.getObjectByName('FIA_ContinuousCatchFence')) {
    throw new Error(`Track ${track.id}: FIA_ContinuousCatchFence mancante!`);
  }

  const grassMesh = group.children[0];
  const checkGrassUnderTrack = (phaseLabel) => {
    for (let i = 0; i < trackSurface.sampleCount; i++) {
      const s = trackSurface.samples[i];
      const hw = s.halfWidth ?? trackSurface.halfTrackWidth;
      const roadY = s.y ?? 0;
      const pts = [
        [s.x, s.z],
        [s.x + s.nx * hw, s.z + s.nz * hw],
        [s.x - s.nx * hw, s.z - s.nz * hw],
      ];
      for (const [px, pz] of pts) {
        const gy = evaluateGrassMeshHeightAt(grassMesh, px, pz);
        if (gy > roadY - 0.02) {
          throw new Error(
            `[SOVRAPPOSIZIONE ERBA] ${track.id} (${phaseLabel}) sample=${i}: grassY=${gy.toFixed(3)} > roadY=${roadY.toFixed(3)}`
          );
        }
      }
    }
    for (const ps of trackSurface.pitLane?.samples || []) {
      const py = ps.y ?? 0;
      const gy = evaluateGrassMeshHeightAt(grassMesh, ps.x, ps.z);
      if (gy > py - 0.02) {
        throw new Error(
          `[SOVRAPPOSIZIONE ERBA PIT] ${track.id} (${phaseLabel}): grassY=${gy.toFixed(3)} > pitY=${py.toFixed(3)}`
        );
      }
    }
  };
  checkGrassUnderTrack('initial');
  built.applyDemHeightGrid?.(realEnv.heightGrid);
  checkGrassUnderTrack('dem');

  // Verifica sottostruttura per tratti sopraelevati / switchback
  const overpassMask = computeOverpassMask(trackSurface.samples);
  if (overpassMask.some(Boolean) && !group.getObjectByName('OverpassBridgeDeck')) {
    throw new Error(`Track ${track.id}: rilevati tratti sopraelevati senza OverpassBridgeDeck!`);
  }
  let hasRoadGapAboveGround = false;
  for (let i = 0; i < trackSurface.sampleCount; i += 4) {
    const s = trackSurface.samples[i];
    const barL = s.leftBarrierOffset ?? trackSurface.barrierHalfWidth;
    const barR = s.rightBarrierOffset ?? trackSurface.barrierHalfWidth;
    const gL = evaluateGrassMeshHeightAt(grassMesh, s.x + s.nx * barL, s.z + s.nz * barL);
    const gR = evaluateGrassMeshHeightAt(grassMesh, s.x - s.nx * barR, s.z - s.nz * barR);
    if ((s.y ?? 0) - Math.min(gL, gR) > 0.20) {
      hasRoadGapAboveGround = true;
      break;
    }
  }
  if (hasRoadGapAboveGround && !group.getObjectByName('RoadSubstructure')) {
    throw new Error(`Track ${track.id}: tratti rialzati senza muro di contenimento RoadSubstructure!`);
  }

  const layout = computeTrackPropsLayout(trackSurface, resolvedBiome, track, realEnv);
  if (!resolvedBiome.isNight && layout.streetLamps.length !== 0) {
    throw new Error(`Track ${track.id}: pista non notturna deve avere 0 lampioni`);
  }
  if (resolvedBiome.isNight && layout.streetLamps.length === 0) {
    throw new Error(`Track ${track.id}: pista notturna deve avere lampioni (> 0)`);
  }
  if ((layout.barrels?.length || 0) > 0 || (layout.powerBoxes?.length || 0) > 0) {
    throw new Error(`Track ${track.id}: trovati prop sparsi legacy (barrels=${layout.barrels.length}, powerBoxes=${layout.powerBoxes.length})`);
  }
  if (layout.trees.some((t) => t.species === 'bg_forest')) {
    throw new Error(`Track ${track.id}: trovati alberi low-poly bg_forest!`);
  }

  const groundBuckets = [
    ['grandstands', layout.grandstands, 1.5],
    ['cityBuildings', layout.cityBuildings || [], 4.0],
    ['paddockUnits', layout.paddockUnits || [], 2.0],
    ['bigScreens', layout.bigScreens || [], 2.5],
    ['streetLamps', layout.streetLamps, 3.5],
    ['tecproBarriers', layout.tecproBarriers || [], 0.85],
    ['tireBarriers', layout.tireBarriers || [], 0.85],
    ['marshalPosts', layout.marshalPosts || [], 1.8],
    ['tvTowers', layout.tvTowers || [], 3.5],
    ['trees', layout.trees, 7.2],
    ['ferns', layout.ferns, 2.0],
    ['grass', layout.grass, 1.2],
    ['rocks', layout.rocks, 4.0],
  ];

  let trackCollisions = 0;
  let trackFloating = 0;
  for (const [bucketName, list, minClearance] of groundBuckets) {
    for (const item of list) {
      totalInstances++;
      const check = queryTrackSurface(trackSurface, item.x, item.z);
      const inPit = isInsidePitFootprint(trackSurface.pitLane, item.x, item.z, 5.0);
      const safeBar = check.barrierHalfWidth ?? trackSurface.barrierHalfWidth;
      if (
        check.surface !== 'grass' ||
        check.inPitLane ||
        inPit ||
        check.absOffset < safeBar + minClearance * 0.85
      ) {
        trackCollisions++;
        totalCollisions++;
        console.error(
          `[COLLISIONE] ${track.id} (${bucketName}): surface=${check.surface}, inPit=${check.inPitLane || inPit}, absOffset=${check.absOffset.toFixed(2)}, safeBar=${safeBar.toFixed(2)}`
        );
      }

      const gy = evaluateGrassMeshHeightAt(grassMesh, item.x, item.z);
      const floatDiff = Math.abs((item.y ?? 0) - gy);
      if (floatDiff > 0.25) {
        trackFloating++;
        totalFloating++;
        console.error(
          `[FLUTTUANTE] ${track.id} (${bucketName}): itemY=${(item.y ?? 0).toFixed(2)}, grassY=${gy.toFixed(2)}, diff=${floatDiff.toFixed(2)}m`
        );
      }
    }
  }

  for (const board of layout.brakingBoards || []) {
    totalInstances++;
    const check = queryTrackSurface(trackSurface, board.x, board.z);
    const inPit = isInsidePitFootprint(trackSurface.pitLane, board.x, board.z, 2.5);
    const safeBar = check.barrierHalfWidth ?? trackSurface.barrierHalfWidth;
    const badRunoff =
      board.mountMode === 'runoff' &&
      (check.surface !== 'grass' ||
        check.absOffset < check.halfTrackWidth + 0.5 ||
        check.absOffset > safeBar - 0.65);
    const badBarrier =
      board.mountMode === 'barrier' && check.absOffset < safeBar + 0.04;
    if (check.surface === 'asphalt' || check.surface === 'kerb' || check.inPitLane || inPit || badRunoff || badBarrier) {
      trackCollisions++;
      totalCollisions++;
      console.error(
        `[COLLISIONE] ${track.id} (brakingBoards ${board.distanceMeters}m ${board.mountMode}): surface=${check.surface}, inPit=${check.inPitLane || inPit}, absOffset=${check.absOffset.toFixed(2)}, safeBar=${safeBar.toFixed(2)}`
      );
    }
  }

  if (track.id === 'yas_marina_2026') {
    const pitLane = trackSurface.pitLane;
    if (!pitLane?.exitTunnel || !pitLane.tunnelSamples?.length) {
      throw new Error('yas_marina_2026: exitTunnel e tunnelSamples mancanti!');
    }
    const ceilingH = pitLane.exitTunnel.ceilingHeightM ?? 4.2;
    if (ceilingH < 3.8) {
      throw new Error(`yas_marina_2026: tunnel ceilingHeightM=${ceilingH}m < 3.8m!`);
    }
    if ((pitLane.exitTunnel.maxDepthM ?? 0) < ceilingH + 0.8) {
      throw new Error(`yas_marina_2026: maxDepthM=${pitLane.exitTunnel.maxDepthM}m insufficiente rispetto a ceilingH=${ceilingH}m!`);
    }
    let maxAbsSlope = 0;
    const tSamples = pitLane.tunnelSamples;
    for (let ti = 0; ti < tSamples.length; ti++) {
      const ts = tSamples[ti];
      const prof = evaluateExitTunnelProfile(ts.sMeters, pitLane.exitTunnel);
      maxAbsSlope = Math.max(maxAbsSlope, Math.abs(prof.slopeY || 0));
      if (ti > 0) {
        const prev = tSamples[ti - 1];
        const ds = Math.max(0.1, Math.abs((ts.sMeters ?? 0) - (prev.sMeters ?? 0)));
        const dy = Math.abs((ts.y ?? 0) - (prev.y ?? 0));
        if ((dy / ds) > 0.17 || (dy > 0.6 && ds < 3.0)) {
          throw new Error(`yas_marina_2026: gradino altimetrico nel tunnel (dy=${dy.toFixed(2)}m su ds=${ds.toFixed(2)}m)!`);
        }
      }
      if (!Number.isFinite(ts.y) || !Number.isFinite(ts.x) || !Number.isFinite(ts.z)) {
        throw new Error('yas_marina_2026: tunnelSample con coordinate non finite!');
      }
    }
    if (maxAbsSlope > 0.16) {
      throw new Error(`yas_marina_2026: pendenza rampa tunnel eccessiva (${(maxAbsSlope * 100).toFixed(1)}%)!`);
    }
    if (!group.getObjectByName('YasMarinaExitTunnel')) {
      throw new Error('yas_marina_2026: YasMarinaExitTunnel mesh group mancante!');
    }
  }

  built.disposePbr?.();

  console.log(
    `${track.id.padEnd(20)} | ${resolvedBiome.biomeId.padEnd(16)} | GS=${String(layout.grandstands.length).padStart(2)} ` +
      `BLD=${String((layout.cityBuildings || []).length).padStart(3)} ` +
      `TP=${String((layout.tecproBarriers || []).length).padStart(2)} ` +
      `TR=${String(layout.trees.length).padStart(4)} ` +
      `coll=${trackCollisions} float=${trackFloating}`
  );
}

console.log(`\nTotale istanze verificate: ${totalInstances}, collisioni: ${totalCollisions}, fluttuanti: ${totalFloating}`);
if (totalCollisions > 0 || totalFloating > 0) {
  process.exit(1);
}

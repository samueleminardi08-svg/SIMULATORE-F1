#!/usr/bin/env node
/**
 * Verifica automatica Step 3 (PIANO A) su tutte le 24 piste FIA:
 * 1. Controlla `buildTrackMeshGroup(track)` su tutti i 24 circuiti (zero errori headless,
 *    preservazione degli indici child 0..3, presenza di `TrackProps3D` e `TrackGrandstands`).
 * 2. Verifica con `queryTrackSurface()` e `isInsidePitFootprint()` OGNI singola istanza
 *    generata da `computeTrackPropsLayout()` (alberi, felci, erba, rocce, tribune,
 *    catch-fence, lampioni/torri faro, barili, power box) -> 0 collisioni ammesse.
 */

import { CALENDAR_2026_TRACKS } from '../src/tracks/calendar2026/index.js';
import { getTrackBiomeConfig } from '../src/tracks/TrackBiomes.js';
import { buildTrackMeshGroup } from '../src/tracks/TrackBuilder.js';
import { computeTrackPropsLayout } from '../src/tracks/TrackProps3D.js';
import { isInsidePitFootprint } from '../src/tracks/PitLaneGeometry.js';
import { queryTrackSurface } from '../src/tracks/TrackSurface.js';

let totalCollisions = 0;
let totalInstances = 0;

console.log('=== VERIFICA STEP 3 PIANO A SU TUTTE LE 24 PISTE FIA ===\n');

for (const track of CALENDAR_2026_TRACKS) {
  const built = buildTrackMeshGroup(track);
  const { group, trackSurface, biome } = built;
  const resolvedBiome = biome || getTrackBiomeConfig(track);

  if (!group || group.children.length < 5) {
    throw new Error(`Track ${track.id}: struttura group inattesa (${group?.children?.length})`);
  }
  const propsGroup = group.getObjectByName('TrackProps3D');
  if (!propsGroup) {
    throw new Error(`Track ${track.id}: gruppo TrackProps3D mancante!`);
  }
  const grandstandsGroup = propsGroup.getObjectByName('TrackGrandstands');
  if (!grandstandsGroup) {
    throw new Error(`Track ${track.id}: gruppo TrackGrandstands mancante!`);
  }
  const brakingBoardsGroup = propsGroup.getObjectByName('TrackBrakingBoards');
  if (!brakingBoardsGroup || brakingBoardsGroup.children.length === 0) {
    throw new Error(`Track ${track.id}: gruppo TrackBrakingBoards mancante o vuoto!`);
  }

  const layout = computeTrackPropsLayout(trackSurface, resolvedBiome, track);
  if (layout.grandstands.length !== 0) {
    throw new Error(`Track ${track.id}: attesi 0 spalti (grandstands), trovati ${layout.grandstands.length}`);
  }
  if (!resolvedBiome.isNight && layout.streetLamps.length !== 0) {
    throw new Error(`Track ${track.id}: pista non notturna deve avere 0 lampioni, trovati ${layout.streetLamps.length}`);
  }
  if (resolvedBiome.isNight && layout.streetLamps.length === 0) {
    throw new Error(`Track ${track.id}: pista notturna deve avere lampioni (> 0)`);
  }
  const buckets = [
    ['grandstands', layout.grandstands, 1.5],
    ['catchFences', layout.catchFences, 0.3],
    ['streetLamps', layout.streetLamps, 3.5],
    ['barrels', layout.barrels, 1.2],
    ['powerBoxes', layout.powerBoxes, 1.2],
    ['trees', layout.trees, 7.5],
    ['ferns', layout.ferns, 2.0],
    ['grass', layout.grass, 1.2],
    ['rocks', layout.rocks, 4.0],
  ];

  let trackCollisions = 0;
  for (const [bucketName, list, minClearance] of buckets) {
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

  built.disposePbr?.();

  console.log(
    `${track.id.padEnd(20)} | ${resolvedBiome.biomeId.padEnd(16)} | veg=${resolvedBiome.vegetationProfile.padEnd(8)} | ` +
      `GS=${String(layout.grandstands.length).padStart(1)} CF=${String(layout.catchFences.length).padStart(3)} ` +
      `BB=${String((layout.brakingBoards || []).length).padStart(2)} ` +
      `LP=${String(layout.streetLamps.length).padStart(2)} TR=${String(layout.trees.length).padStart(3)} ` +
      `FN=${String(layout.ferns.length).padStart(3)} GR=${String(layout.grass.length).padStart(3)} ` +
      `RK=${String(layout.rocks.length).padStart(2)} | coll=${trackCollisions}`
  );
}

console.log(`\nTotale istanze verificate: ${totalInstances}, collisioni totali: ${totalCollisions}`);
if (totalCollisions > 0) {
  process.exit(1);
}

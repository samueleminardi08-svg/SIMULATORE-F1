/**
 * Sistema 3D per Natura per Bioma e Strutture Bordo Pista (Step 3 — PIANO A).
 *
 * Responsabilità:
 * - Calcolo deterministico e puro (Node.js headless-safe) di tutte le posizioni props/natura
 *   con verifica obbligatoria tramite `queryTrackSurface()` e `isInsidePitFootprint()`
 *   per garantire ZERO collisioni con pista, cordoli, pit lane e barriere su tutte le 24 piste.
 * - Sostituzione dei coni verdi con `THREE.InstancedMesh` dei modelli GLB 3D reali per bioma:
 *   alberi (`fir_tree_01`, `pine_tree_01`, `tree_small_02`, `island_tree_01`),
 *   felci/cespugli (`fern_02`), rocce (`rock_moss_set_01`, `namaqualand_boulder_02`).
 * - Strutture 3D bordo pista: Tribune coperte PBR, Catch-fence FIA (`modular_chainlink_fence`),
 *   Lampioni/Torri faro accesi sui GP notturni (`street_lamp_01`), Portale partenza PBR e prop FIA (`Barrel_01`, `power_box_01`).
 */

import * as THREE from 'three';
import { assetManager3D } from '../rendering/AssetManager3D.js';
import { applyLeafShading, applyTreePartLeafShading } from '../rendering/LeafShading.js';
import {
  applyStructureDetail,
  applyTracksideWetness,
  upgradeToPhysicalMaterial,
} from '../rendering/StructureDetailShader.js';
import { isInsidePitFootprint } from './PitLaneGeometry.js';
import { getCachedRealEnvironmentData, loadRealEnvironmentData } from './RealEnvironmentLoader.js';
import { computeTrackLandmarkExclusionZones } from './TrackLandmarks3D.js';
import { queryTrackSurface, sampleTerrainHeight } from './TrackSurface.js';
import { getTrackVisualStyle } from './TrackVisualStyles.js';
import {
  getTrackSceneryProfile,
  isFractionInRanges,
  isOpenCorridorAt,
  resolveTrackSideSign,
} from './TrackSceneryProfiles.js';
import { filterValidWaterPolygons, pointInWaterPolygon } from './TrackWater3D.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let h = 2166136261;
  const s = String(str || 'f1_2026');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Verifica rigorosa anti-collisione su un singolo punto (x, z) contro pista, cordoli, pit lane e barriere.
 */
export function isSafePropPoint(
  trackSurface,
  x,
  z,
  clearanceFromBarrier = 4.0,
  pitMargin = 14.0,
  maxElevationAbs = Infinity
) {
  const check = queryTrackSurface(trackSurface, x, z);
  if (check.surface !== 'grass' || check.inPitLane) {
    return null;
  }
  if (Number.isFinite(maxElevationAbs) && Math.abs(check.elevation ?? 0) > maxElevationAbs) {
    return null;
  }
  if (isInsidePitFootprint(trackSurface.pitLane, x, z, pitMargin)) {
    return null;
  }
  const safeBar = check.barrierHalfWidth ?? trackSurface.barrierHalfWidth;
  if (check.absOffset < safeBar + clearanceFromBarrier) {
    return null;
  }
  return check;
}

/**
 * Verifica l'intera impronta rettangolare di una struttura (es. tribuna coperta)
 * campionando centro, 4 spigoli e 4 punti medi dei lati.
 */
function isSafeFootprint(
  trackSurface,
  cx,
  cz,
  halfSpanAlongTrack,
  halfDepthPerp,
  facingYaw,
  clearanceFromBarrier,
  pitMargin = 16.0
) {
  const fx = Math.sin(facingYaw);
  const fz = Math.cos(facingYaw);
  const rx = fz;
  const rz = -fx;

  const localOffsets = [
    [0, 0],
    [-halfSpanAlongTrack, -halfDepthPerp],
    [halfSpanAlongTrack, -halfDepthPerp],
    [-halfSpanAlongTrack, halfDepthPerp],
    [halfSpanAlongTrack, halfDepthPerp],
    [0, -halfDepthPerp],
    [0, halfDepthPerp],
    [-halfSpanAlongTrack, 0],
    [halfSpanAlongTrack, 0],
  ];

  for (const [lx, lz] of localOffsets) {
    const px = cx + rx * lx + fx * lz;
    const pz = cz + rz * lx + fz * lz;
    if (!isSafePropPoint(trackSurface, px, pz, clearanceFromBarrier, pitMargin)) {
      return false;
    }
  }
  return true;
}

function isInsideAnyBox(x, z, boxes, pad = 3.0) {
  for (const b of boxes) {
    const dx = x - b.x;
    const dz = z - b.z;
    const fx = Math.sin(b.yaw);
    const fz = Math.cos(b.yaw);
    const rx = fz;
    const rz = -fx;
    const localX = dx * rx + dz * rz;
    const localZ = dx * fx + dz * fz;
    if (Math.abs(localX) <= b.halfW + pad && Math.abs(localZ) <= b.halfD + pad) {
      return true;
    }
  }
  return false;
}

function isTooCloseToPlaced(x, z, list, minDistSq) {
  for (let i = 0; i < list.length; i++) {
    const dx = x - list[i].x;
    const dz = z - list[i].z;
    if (dx * dx + dz * dz < minDistSq) return true;
  }
  return false;
}

export const BRAKING_BOARD_DISTANCES = [200, 150, 100, 50];

/**
 * Interpola posizione, tangente, normale e offset barriere lungo la spline chiusa a una distanza d'arco.
 */
function sampleTrackAtArcDist(trackSurface, rawArcDist) {
  const { samples, sampleCount, totalLength, barrierHalfWidth } = trackSurface;
  const wrapped = ((rawArcDist % totalLength) + totalLength) % totalLength;
  const fIdx = (wrapped / totalLength) * sampleCount;
  const i0 = Math.floor(fIdx) % sampleCount;
  const i1 = (i0 + 1) % sampleCount;
  const alpha = fIdx - Math.floor(fIdx);
  const a = samples[i0];
  const b = samples[i1];

  const rawTx = a.tx + (b.tx - a.tx) * alpha;
  const rawTz = a.tz + (b.tz - a.tz) * alpha;
  const tLen = Math.max(1e-6, Math.hypot(rawTx, rawTz));
  const tx = rawTx / tLen;
  const tz = rawTz / tLen;

  return {
    sampleIdx: i0,
    x: a.x + (b.x - a.x) * alpha,
    y: (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * alpha,
    z: a.z + (b.z - a.z) * alpha,
    tx,
    tz,
    nx: tz,
    nz: -tx,
    leftBarrierOffset:
      (a.leftBarrierOffset ?? barrierHalfWidth) +
      ((b.leftBarrierOffset ?? barrierHalfWidth) - (a.leftBarrierOffset ?? barrierHalfWidth)) * alpha,
    rightBarrierOffset:
      (a.rightBarrierOffset ?? barrierHalfWidth) +
      ((b.rightBarrierOffset ?? barrierHalfWidth) - (a.rightBarrierOffset ?? barrierHalfWidth)) * alpha,
    hasKerb: Boolean(a.hasKerb || b.hasKerb),
  };
}

function circularArcDeltaForward(fromDist, toDist, totalLength) {
  return ((toDist - fromDist) % totalLength + totalLength) % totalLength;
}

/**
 * Analizza le staccate reali della pista usando `RacingLineSolver` (`baseSpeed`, `cornerSpeed`,
 * `curvature`, `signedCurvature`) e posiziona i cartelli FIA `50 / 100 / 150 / (200)` metri
 * lungo il lato esterno prima del punto di ingresso curva, interrompendo la sequenza se un
 * cartello ricade dentro o troppo vicino a una curva precedente.
 */
export function computeBrakingBoardsLayout(trackSurface, biome = null) {
  const boards = [];
  const rl = trackSurface?.racingLine;
  const samples = trackSurface?.samples;
  const N = trackSurface?.sampleCount || 0;
  const totalLength = trackSurface?.totalLength || 0;
  if (!rl || !samples || N < 32 || totalLength < 400) return boards;

  const { baseSpeed, cornerSpeed, curvature, signedCurvature } = rl;
  const stepM = totalLength / N;
  const isStreet = Boolean(trackSurface?.isStreet || biome?.biomeId === 'urban_street');
  const minWindowSamples = Math.max(4, Math.round(34 / stepM));

  // 1. Individua tutti i minimi locali di velocità (potenziali apex di curva)
  const rawMinima = [];
  for (let i = 0; i < N; i++) {
    const v = baseSpeed[i];
    if (v > 73.5) continue; // Oltre ~265 km/h: curva percorribile in pieno (flat-out)
    let isLocalMin = true;
    for (let k = -minWindowSamples; k <= minWindowSamples; k++) {
      if (k === 0) continue;
      const idx = (i + k + N) % N;
      if (baseSpeed[idx] < v - 0.05) {
        isLocalMin = false;
        break;
      }
      if (Math.abs(baseSpeed[idx] - v) <= 0.05 && k < 0) {
        // Tie-break: prendi il primo campione del plateau minimo
        isLocalMin = false;
        break;
      }
    }
    if (!isLocalMin) continue;

    // Cerca picco di velocità in avvicinamento entro [35m..260m] prima dell'apex
    const lookBackMin = Math.max(2, Math.round(35 / stepM));
    const lookBackMax = Math.max(lookBackMin + 4, Math.round(260 / stepM));
    let vApproach = v;
    for (let k = lookBackMin; k <= lookBackMax; k++) {
      const idx = (i - k + N) % N;
      if (baseSpeed[idx] > vApproach) vApproach = baseSpeed[idx];
    }

    const deltaV = vApproach - v;
    if (deltaV < 12.5) continue; // Filtra curve veloci / lievi lift (< 45 km/h di decelerazione)

    // Verifica curvatura significativa nell'intorno dell'apex (±18m)
    const curvWin = Math.max(2, Math.round(18 / stepM));
    let peakCurv = 0;
    let dominantSignedCurv = 0;
    for (let k = -curvWin; k <= curvWin; k++) {
      const idx = (i + k + N) % N;
      const c = curvature[idx] ?? 0;
      if (c > peakCurv) peakCurv = c;
      const sc = signedCurvature[idx] ?? 0;
      if (Math.abs(sc) > Math.abs(dominantSignedCurv)) dominantSignedCurv = sc;
    }
    if (peakCurv < 0.0048 || Math.abs(dominantSignedCurv) < 0.0022) continue;

    rawMinima.push({
      apexIdx: i,
      apexDist: samples[i].distance ?? i * stepM,
      vApex: v,
      vApproach,
      deltaV,
      peakCurv,
      dominantSignedCurv,
    });
  }

  if (rawMinima.length === 0) return boards;

  // 2. Filtra chicane ravvicinate: mantieni solo il primo ingresso curva quando due apex distano < 110m
  rawMinima.sort((a, b) => a.apexDist - b.apexDist);
  const brakingZones = [];
  for (const cand of rawMinima) {
    if (brakingZones.length === 0) {
      brakingZones.push(cand);
      continue;
    }
    const prev = brakingZones[brakingZones.length - 1];
    const gapFwd = circularArcDeltaForward(prev.apexDist, cand.apexDist, totalLength);
    if (gapFwd < 110.0) {
      continue;
    }
    brakingZones.push(cand);
  }
  if (brakingZones.length > 1) {
    const first = brakingZones[0];
    const last = brakingZones[brakingZones.length - 1];
    if (circularArcDeltaForward(last.apexDist, first.apexDist, totalLength) < 110.0) {
      brakingZones.pop();
    }
  }

  // 3. Per ogni staccata valida, individua il punto di ingresso curva (turn-in) e posiziona 50/100/150/(200)m
  const prevApexDists = brakingZones.map((z) => z.apexDist);
  const placedPositions = [];
  const kerbWidth = trackSurface.kerbWidth ?? (isStreet ? 1.1 : 1.4);

  for (let zIdx = 0; zIdx < brakingZones.length; zIdx++) {
    const zone = brakingZones[zIdx];

    // Cammina a ritroso dall'apex (10m..65m) finché non si esce dall'arco di ingresso della curva corrente
    const maxTurnInSamples = Math.max(6, Math.round(65 / stepM));
    const minTurnInSamples = Math.max(2, Math.round(10 / stepM));
    let turnInOffsetSamples = minTurnInSamples;
    const cornerDropThresh = Math.min(78.0, zone.vApproach - 6.0);

    for (let k = minTurnInSamples; k <= maxTurnInSamples; k++) {
      const idx = (zone.apexIdx - k + N) % N;
      const centerCurv = samples[idx]?.curvature ?? 0;
      const rlCurv = curvature[idx] ?? 0;
      const inCurve =
        (cornerSpeed[idx] ?? 93.5) < cornerDropThresh ||
        centerCurv >= 0.0052 ||
        rlCurv >= 0.0052;
      if (inCurve) {
        turnInOffsetSamples = k;
      } else {
        break;
      }
    }

    const turnInIdx = (zone.apexIdx - turnInOffsetSamples + N) % N;
    const turnInDist = samples[turnInIdx].distance ?? turnInIdx * stepM;

    // Lato esterno della curva:
    // signedCurvature > 0 = curva a DESTRA -> lato esterno è SINISTRA (sideSign = +1)
    // signedCurvature < 0 = curva a SINISTRA -> lato esterno è DESTRA (sideSign = -1)
    let entrySignedCurv = zone.dominantSignedCurv;
    let bestEntryAbs = 0;
    const entrySpan = Math.max(4, turnInOffsetSamples + Math.round(8 / stepM));
    for (let k = 0; k <= entrySpan; k++) {
      const idx = (turnInIdx + k) % N;
      const sc = signedCurvature[idx] ?? 0;
      if (Math.abs(sc) > bestEntryAbs) {
        bestEntryAbs = Math.abs(sc);
        entrySignedCurv = sc;
      }
    }
    const outsideSide = entrySignedCurv >= 0 ? 1 : -1;

    // 200m solo nei rettilinei ad alta velocità (>= 260 km/h e decelerazione forte >= 95 km/h)
    const allow200 = zone.vApproach >= 72.0 && zone.deltaV >= 26.5;
    const distancesToTry = allow200 ? [50, 100, 150, 200] : [50, 100, 150];

    let prevCheckedDistM = 0;
    for (const distM of distancesToTry) {
      // Interrompi la sequenza se camminando a ritroso si entra o ci si avvicina troppo a una curva precedente
      const checkStartM = Math.max(10, prevCheckedDistM);
      const checkEndM = distM + 10;
      const stepsCheck = Math.max(3, Math.ceil((checkEndM - checkStartM) / Math.max(2.5, stepM)));
      let blockedByPrevCorner = false;

      for (let st = 0; st <= stepsCheck; st++) {
        const backM = checkStartM + ((checkEndM - checkStartM) * st) / stepsCheck;
        const testArc = ((turnInDist - backM) % totalLength + totalLength) % totalLength;
        const sIdx = Math.floor((testArc / totalLength) * N) % N;
        const centerCurvHere = samples[sIdx]?.curvature ?? 0;
        const vCornerHere = cornerSpeed[sIdx] ?? 93.5;
        if (centerCurvHere > 0.0095 || vCornerHere < 64.0) {
          blockedByPrevCorner = true;
          break;
        }
        // Evita sovrapposizione con la zona apex di una curva precedente
        for (let pIdx = 0; pIdx < prevApexDists.length; pIdx++) {
          if (pIdx === zIdx) continue;
          const distFromPrevApex = circularArcDeltaForward(prevApexDists[pIdx], testArc, totalLength);
          if (distFromPrevApex < 40.0 || totalLength - distFromPrevApex < 22.0) {
            blockedByPrevCorner = true;
            break;
          }
        }
        if (blockedByPrevCorner) break;
      }

      if (blockedByPrevCorner) {
        break;
      }
      prevCheckedDistM = distM;

      const boardArc = ((turnInDist - distM) % totalLength + totalLength) % totalLength;
      const s = sampleTrackAtArcDist(trackSurface, boardArc);
      const sIdx = s.sampleIdx;
      const hw = samples[sIdx]?.halfWidth ?? trackSurface.halfTrackWidth ?? 7.0;

      // Prova prima il lato esterno naturale della curva; se occupato dalla pit lane, ripiega sul lato opposto
      let chosenEntry = null;
      for (const candidateSide of [outsideSide, -outsideSide]) {
        const localBar = candidateSide > 0 ? s.leftBarrierOffset : s.rightBarrierOffset;
        const runoffRoom = localBar - hw;

        // Su piste con via di fuga ampia (>= 4.2m tra bordo pista e barriera):
        // posiziona il cartello vicino al bordo pista nella via di fuga, DAVANTI a barriera e catch-fence!
        // Su cittadini o punti stretti (< 4.2m): monta il cartello sopra la barriera (davanti al catch-fence).
        const canPlaceInRunoff = !isStreet && runoffRoom >= 4.2;
        let lateralDist;
        let mountMode;

        if (canPlaceInRunoff) {
          const minClearFromAsphalt = hw + (s.hasKerb ? kerbWidth + 0.95 : 1.85);
          const maxClearInsideBarrier = localBar - 1.15;
          if (maxClearInsideBarrier >= minClearFromAsphalt) {
            lateralDist = Math.min(maxClearInsideBarrier, minClearFromAsphalt + 0.35);
            mountMode = 'runoff';
          } else {
            lateralDist = localBar + 0.16;
            mountMode = 'barrier';
          }
        } else {
          lateralDist = localBar + 0.16;
          mountMode = 'barrier';
        }

        const bx = s.x + s.nx * candidateSide * lateralDist;
        const bz = s.z + s.nz * candidateSide * lateralDist;

        // Query globale (senza hintIndex) per evitare incroci figure-8 (Suzuka) o rettilinei affiancati (Baku)
        const check = queryTrackSurface(trackSurface, bx, bz);
        if (check.surface === 'asphalt' || check.surface === 'kerb' || check.inPitLane) {
          continue;
        }
        if (Math.abs((check.elevation ?? 0) - (s.y ?? 0)) > 0.6) {
          continue;
        }
        if (isInsidePitFootprint(trackSurface.pitLane, bx, bz, mountMode === 'runoff' ? 3.2 : 2.6)) {
          continue;
        }
        const safeBar = check.barrierHalfWidth ?? localBar;
        if (mountMode === 'runoff') {
          if (
            (check.surface !== 'grass' && check.surface !== 'runoff') ||
            check.absOffset < check.halfTrackWidth + (s.hasKerb ? kerbWidth + 0.6 : 1.35) ||
            check.absOffset > safeBar - 0.75
          ) {
            continue;
          }
        } else {
          if (check.absOffset < safeBar + 0.06) {
            continue;
          }
        }

        if (isTooCloseToPlaced(bx, bz, placedPositions, 6.0 * 6.0)) {
          continue;
        }

        // Orientamento perpendicolare alla direzione di arrivo (-tx, -tz) + leggero toe-in (~4°) verso la pista
        const baseYaw = Math.atan2(-s.tx, -s.tz);
        const yaw = baseYaw + candidateSide * 0.07;
        chosenEntry = {
          distanceMeters: distM,
          x: bx,
          y: (s.y ?? 0) + (mountMode === 'runoff' ? 0.52 : 1.16),
          z: bz,
          yaw,
          sideSign: candidateSide,
          mountMode,
          isStreetMount: mountMode === 'barrier',
          arcDistance: boardArc,
          zoneIndex: zIdx,
        };
        break;
      }

      if (chosenEntry) {
        boards.push(chosenEntry);
        placedPositions.push(chosenEntry);
      }
    }
  }

  return boards;
}

/**
 * Calcola il layout completo e deterministico di tribune, catch-fence, torri faro/lampioni,
 * cartelli distanza frenata FIA (`200/150/100/50`), prop bordo pista e natura per bioma su qualsiasi circuito.
 * Esportato come funzione pura per test automatici di collisione su tutte le 24 piste.
 */
export function computeTrackPropsLayout(trackSurface, biome, trackData = null, realEnvData = null) {
  const trackId = trackData?.id || trackSurface?.id || biome?.trackId || 'track';
  const rand = mulberry32(hashString(trackId));
  const { samples, sampleCount, totalLength, barrierHalfWidth, pitLane } = trackSurface;
  const vegProfile = biome?.vegetationProfile || 'park';
  const isStreet = Boolean(trackSurface?.isStreet || biome?.biomeId === 'urban_street');
  const isNight = Boolean(biome?.isNight);
  const pitSide = pitLane?.sideSign ?? 1;
  const envData = realEnvData || getCachedRealEnvironmentData(trackId);

  const grandstands = [];
  const sponsorBridges = [];
  const footBridges = [];
  const cityBuildings = [];
  const paddockUnits = [];
  const bigScreens = [];
  const catchFences = [];
  const streetLamps = [];
  const tecproBarriers = [];
  const tireBarriers = [];
  const marshalPosts = [];
  const tvTowers = [];
  const barrels = [];
  const powerBoxes = [];
  const trees = [];
  const ferns = [];
  const grass = [];
  const rocks = [];

  if (!samples || sampleCount < 16) {
    return {
      grandstands,
      sponsorBridges,
      footBridges,
      cityBuildings,
      paddockUnits,
      bigScreens,
      catchFences,
      streetLamps,
      tecproBarriers,
      tireBarriers,
      marshalPosts,
      tvTowers,
      barrels,
      powerBoxes,
      trees,
      ferns,
      grass,
      rocks,
      brakingBoards: [],
    };
  }

  // 1. Tribune Imponenti Reali (OpenStreetMap 1:1 + integrazione curve iconiche, appoggiate su terreno 3D)
  if (Array.isArray(envData?.grandstands) && envData.grandstands.length > 0) {
    for (const gs of envData.grandstands) {
      if (!Number.isFinite(gs?.x) || !Number.isFinite(gs?.z)) continue;
      if (!isSafePropPoint(trackSurface, gs.x, gs.z, 1.8, 12.0)) continue;
      const spanLen = Math.max(12, Number(gs.spanLen) || 16.0);
      const style = gs.style === 'street' ? 'street' : (gs.style === 'open' ? 'open' : 'main');
      const depth = Math.max(12, Number(gs.depth) || (style === 'street' ? 13.5 : style === 'open' ? 18.0 : 20.0));
      const bayCount = Math.max(1, Number(gs.bayCount) || Math.round(spanLen / 16.0));
      const groundY = sampleTerrainHeight(trackSurface, gs.x, gs.z);
      grandstands.push({
        x: gs.x,
        y: groundY,
        z: gs.z,
        yaw: gs.yaw ?? 0,
        spanLen,
        depth,
        halfW: gs.halfW ?? spanLen * 0.5,
        halfD: gs.halfD ?? depth * 0.5,
        bayCount,
        style,
        name: gs.name || null,
      });
    }
  }

  if (Array.isArray(envData?.sponsorBridges) && envData.sponsorBridges.length > 0) {
    for (const br of envData.sponsorBridges) {
      if (!Number.isFinite(br?.x) || !Number.isFinite(br?.z)) continue;
      sponsorBridges.push({
        x: br.x,
        y: br.y ?? 0,
        z: br.z,
        yaw: br.yaw ?? 0,
        span: br.span ?? 22.4,
        brand: br.brand || null,
        bgHex: br.bgHex || null,
        textHex: br.textHex || null,
        accentHex: br.accentHex || null,
      });
    }
  } else {
    const profileBridges = getTrackSceneryProfile(trackData).sponsorBridges || [];
    for (const brSpec of profileBridges) {
      const idx = Math.floor((((brSpec.frac % 1) + 1) % 1) * sampleCount) % sampleCount;
      const s = samples[idx];
      if (!s) continue;
      const span =
        (s.leftBarrierOffset ?? barrierHalfWidth) +
        (s.rightBarrierOffset ?? barrierHalfWidth) +
        3.2;
      if (span > 54) continue;
      sponsorBridges.push({
        x: s.x,
        y: s.y ?? 0,
        z: s.z,
        yaw: Math.atan2(s.tx, s.tz),
        span,
        brand: brSpec.brand,
        bgHex: brSpec.bgHex,
        textHex: brSpec.textHex,
        accentHex: brSpec.accentHex,
      });
    }
  }

  const sceneryProfile = getTrackSceneryProfile(trackData);
  const bldPolicy = sceneryProfile.buildingPolicy;
  const vegPolicy = sceneryProfile.vegetationPolicy;
  const defaultArchStyle =
    sceneryProfile.architectureStyle ||
    envData?.architectureStyle ||
    biome?.architectureStyle ||
    (isStreet ? 'modern_glass' : 'paddock_club');
  const validWaterAABBs = filterValidWaterPolygons(envData?.water, trackSurface).map((poly) => {
    const pts = poly.points;
    let wMinX = Infinity;
    let wMaxX = -Infinity;
    let wMinZ = Infinity;
    let wMaxZ = -Infinity;
    for (let k = 0; k < pts.length; k++) {
      const px = pts[k][0];
      const pz = pts[k][1];
      if (px < wMinX) wMinX = px;
      if (px > wMaxX) wMaxX = px;
      if (pz < wMinZ) wMinZ = pz;
      if (pz > wMaxZ) wMaxZ = pz;
    }
    return { points: pts, minX: wMinX, maxX: wMaxX, minZ: wMinZ, maxZ: wMaxZ };
  });
  const isInWater = (px, pz, pad = 2.0) => {
    for (let wi = 0; wi < validWaterAABBs.length; wi++) {
      const w = validWaterAABBs[wi];
      if (px < w.minX - pad || px > w.maxX + pad || pz < w.minZ - pad || pz > w.maxZ + pad) continue;
      if (pointInWaterPolygon(px, pz, w.points)) return true;
      if (pad > 0) {
        if (
          pointInWaterPolygon(px + pad, pz, w.points) ||
          pointInWaterPolygon(px - pad, pz, w.points) ||
          pointInWaterPolygon(px, pz + pad, w.points) ||
          pointInWaterPolygon(px, pz - pad, w.points)
        ) {
          return true;
        }
      }
    }
    return false;
  };
  const landmarkZones = computeTrackLandmarkExclusionZones(trackSurface);
  const isNearLandmarkOrTunnel = (px, pz, extraPad = 0) => {
    for (let zi = 0; zi < landmarkZones.length; zi++) {
      const z = landmarkZones[zi];
      const r = z.radius + extraPad;
      const dx = px - z.x;
      const dz = pz - z.z;
      if (dx * dx + dz * dz <= r * r) return true;
    }
    return false;
  };

  // Filtra anche eventuali tribune dentro acqua o troppo vicine ai landmark monumentali
  for (let gi = grandstands.length - 1; gi >= 0; gi--) {
    const g = grandstands[gi];
    if (isInWater(g.x, g.z, 3.0) || isNearLandmarkOrTunnel(g.x, g.z, 6.0)) {
      grandstands.splice(gi, 1);
    }
  }

  // Integra eventuali tribune curate SOLO se `envData.grandstands` non è già popolato (es. chiamate headless senza JSON)
  if (grandstands.length === 0 && Array.isArray(sceneryProfile.curatedGrandstands)) {
    for (const cand of sceneryProfile.curatedGrandstands) {
      const idx = Math.floor((((cand.frac % 1) + 1) % 1) * sampleCount) % sampleCount;
      const s = samples[idx];
      if (!s) continue;
      const sideSign = resolveTrackSideSign(trackSurface, s, cand.side);
      const depth = cand.style === 'street' ? 13.5 : cand.style === 'open' ? 18.0 : 20.0;
      const spanLen = (cand.bays || 5) * 16.0;
      const distOut =
        (sideSign > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth)) +
        depth * 0.5 +
        8.5;
      const gx = s.x + s.nx * sideSign * distOut;
      const gz = s.z + s.nz * sideSign * distOut;
      const yaw = Math.atan2(-sideSign * s.nx, -sideSign * s.nz);
      if (isInWater(gx, gz, 4.0) || isNearLandmarkOrTunnel(gx, gz, 8.0)) continue;
      if (!isSafeFootprint(trackSurface, gx, gz, spanLen * 0.5 + 2.0, depth * 0.5 + 1.5, yaw, 4.0, 14.0)) {
        continue;
      }
      if (isInsideAnyBox(gx, gz, grandstands, Math.max(spanLen, depth) * 0.55 + 6.0)) continue;
      grandstands.push({
        x: gx,
        y: sampleTerrainHeight(trackSurface, gx, gz),
        z: gz,
        yaw,
        spanLen,
        depth,
        halfW: spanLen * 0.5,
        halfD: depth * 0.5,
        bayCount: cand.bays || 5,
        style: cand.style || (isStreet ? 'street' : 'main'),
        name: cand.name || null,
      });
    }
  }

  const buildingBoxes = [...grandstands];
  const minBldClearance = bldPolicy?.minTrackClearanceM ?? (isStreet ? 18 : 52);
  if (Array.isArray(envData?.cityBuildings)) {
    for (let i = 0; i < envData.cityBuildings.length; i++) {
      const b = envData.cityBuildings[i];
      if (!Number.isFinite(b?.x) || !Number.isFinite(b?.z)) continue;
      const nearCheck = isSafePropPoint(trackSurface, b.x, b.z, 5.0, 15.0);
      if (!nearCheck) continue;
      if (nearCheck.absOffset < minBldClearance) continue;
      const bFrac = (nearCheck.sampleIndex ?? 0) / Math.max(1, sampleCount);
      if (bldPolicy?.allowedBuildingZones && !isFractionInRanges(bFrac, bldPolicy.allowedBuildingZones)) {
        if (nearCheck.absOffset < 120) continue;
      }
      if (isInWater(b.x, b.z, 4.0) || isNearLandmarkOrTunnel(b.x, b.z, 6.0)) continue;
      const bw = b.w ?? 20;
      const bd = b.d ?? 16;
      const byaw = b.yaw ?? 0;
      if (isInsideAnyBox(b.x, b.z, buildingBoxes, Math.max(bw, bd) * 0.45)) continue;
      const item = {
        x: b.x,
        y: sampleTerrainHeight(trackSurface, b.x, b.z),
        z: b.z,
        yaw: byaw,
        w: bw,
        h: b.h ?? 24,
        d: bd,
        halfW: bw * 0.5,
        halfD: bd * 0.5,
        style: b.style || defaultArchStyle,
        variant: b.variant ?? (i % 2),
      };
      cityBuildings.push(item);
      buildingBoxes.push(item);
    }
  }

  // 1b. Edifici Paddock/Media Center SOLO in zona box/traguardo + skyline SOLO su circuiti urbani/perimetrali ammessi
  const allowedStyles =
    Array.isArray(bldPolicy?.allowedStyles) && bldPolicy.allowedStyles.length > 0
      ? bldPolicy.allowedStyles
      : [defaultArchStyle];
  const maxBuildingCap = bldPolicy?.allowProceduralPerimeter
    ? Math.max(cityBuildings.length, bldPolicy.maxOsmBuildings ?? 140)
    : Math.max(cityBuildings.length + 6, bldPolicy?.maxOsmBuildings ?? 24);

  const tryPlaceCityBuilding = (cx, cz, yaw, w, h, d, style, variant, barrierClear = 5.5) => {
    if (cityBuildings.length >= maxBuildingCap) return false;
    const safeCheck = isSafePropPoint(trackSurface, cx, cz, barrierClear, 17.0);
    if (!safeCheck) return false;
    if (safeCheck.absOffset < (isStreet ? 16 : 38)) return false;
    if (isInWater(cx, cz, 5.0) || isNearLandmarkOrTunnel(cx, cz, 6.0)) return false;
    if (!isSafeFootprint(trackSurface, cx, cz, w * 0.5 + 2.2, d * 0.5 + 2.2, yaw, barrierClear, 17.0)) return false;
    if (isInsideAnyBox(cx, cz, buildingBoxes, Math.max(w, d) * 0.55 + 3.0)) return false;
    const item = {
      x: cx,
      y: sampleTerrainHeight(trackSurface, cx, cz),
      z: cz,
      yaw,
      w,
      h,
      d,
      halfW: w * 0.5,
      halfD: d * 0.5,
      style,
      variant,
    };
    cityBuildings.push(item);
    buildingBoxes.push(item);
    return true;
  };

  // Strutture hospitality/Media Center esclusivamente dietro la zona box/paddock reale
  const paddockFracs = bldPolicy?.paddockZoneFracs || [0.97, 0.02];
  for (let pfi = 0; pfi < paddockFracs.length; pfi++) {
    const frac = paddockFracs[pfi];
    const idx = Math.floor((((frac % 1) + 1) % 1) * sampleCount) % sampleCount;
    const s = samples[idx];
    if (!s) continue;
    const localBar = pitSide > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
    const distOut = localBar + (isStreet ? 32.0 : 42.0);
    const cx = s.x + s.nx * pitSide * distOut;
    const cz = s.z + s.nz * pitSide * distOut;
    const yaw = Math.atan2(-pitSide * s.nx, -pitSide * s.nz);
    const style = allowedStyles.includes('arabic_paddock')
      ? 'arabic_paddock'
      : pfi === 0
        ? 'paddock_club'
        : 'media_center';
    tryPlaceCityBuilding(cx, cz, yaw, 30, 14, 15, style, idx % 2, 12.0);
  }

  // Riempimento urbano/skyline SOLO quando abilitato dalla policy del circuito (es. cittadini e sfondi urbani)
  const minUrbanTarget = bldPolicy?.allowProceduralPerimeter
    ? isStreet
      ? 112
      : Math.min(maxBuildingCap, 48)
    : 0;
  if (cityBuildings.length < minUrbanTarget) {
    const bldStep = Math.max(6, Math.floor(sampleCount / (isStreet ? 88 : 44)));
    const urbanDistBase = bldPolicy?.urbanMinDistM ?? (isStreet ? 22.0 : 96.0);
    for (let pass = 0; pass < 3 && cityBuildings.length < minUrbanTarget; pass++) {
      for (let i = pass * 3; i < sampleCount && cityBuildings.length < minUrbanTarget; i += bldStep) {
        const s = samples[i];
        const side = (i + pass) % 2 === 0 ? 1 : -1;
        if (!isStreet && side === pitSide) continue;
        const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
        const tierDist = isStreet ? urbanDistBase + pass * 26.0 + rand() * 18.0 : urbanDistBase + pass * 34.0 + rand() * 38.0;
        const alongJ = (rand() - 0.5) * 14.0;
        const cx = s.x + s.nx * side * (localBar + tierDist) + s.tx * alongJ;
        const cz = s.z + s.nz * side * (localBar + tierDist) + s.tz * alongJ;
        const style = allowedStyles[(i + pass + Math.floor(rand() * allowedStyles.length)) % allowedStyles.length];
        const isTower = style === 'modern_glass' || style === 'skyline_campus' || style === 'vegas_resort';
        const w = isTower ? 18 + rand() * 12 : 16 + rand() * 10;
        const d = isTower ? 18 + rand() * 10 : 14 + rand() * 6;
        const h =
          style === 'alpine'
            ? 10 + rand() * 6
            : isTower
              ? 24 + pass * 10 + rand() * 22
              : 14 + rand() * 12;
        const yaw = Math.atan2(-side * s.nx, -side * s.nz) + (rand() - 0.5) * 0.16;
        tryPlaceCityBuilding(cx, cz, yaw, w, h, d, style, (i + pass) % 2, isStreet ? 5.2 : 26.0);
      }
    }
  }

  // 1c. Passerelle Pedonali Coperte FIA (`footbridge_arch.glb`) su rettilinei veloci fuori pit lane
  const bridgeFracs = [0.28, 0.62, 0.79];
  for (const bFrac of bridgeFracs) {
    if (footBridges.length >= 2) break;
    const idx = Math.floor(bFrac * sampleCount) % sampleCount;
    const s = samples[idx];
    if (!s || (s.radius ?? 9999) < 280) continue;
    const prevS = samples[(idx - 6 + sampleCount) % sampleCount];
    const nextS = samples[(idx + 6) % sampleCount];
    const slope = Math.abs(((nextS?.y ?? 0) - (prevS?.y ?? 0)) / 12.0);
    if (slope > 0.04) continue;
    if (isInsidePitFootprint(pitLane, s.x, s.z, 22.0)) continue;
    const barL = s.leftBarrierOffset ?? barrierHalfWidth;
    const barR = s.rightBarrierOffset ?? barrierHalfWidth;
    const pierLx = s.x + s.nx * (barL + 2.8);
    const pierLz = s.z + s.nz * (barL + 2.8);
    const pierRx = s.x - s.nx * (barR + 2.8);
    const pierRz = s.z - s.nz * (barR + 2.8);
    if (!isSafePropPoint(trackSurface, pierLx, pierLz, 1.8, 14.0)) continue;
    if (!isSafePropPoint(trackSurface, pierRx, pierRz, 1.8, 14.0)) continue;
    const gL = sampleTerrainHeight(trackSurface, pierLx, pierLz);
    const gR = sampleTerrainHeight(trackSurface, pierRx, pierRz);
    if (Math.abs(gL - (s.y ?? 0)) > 1.8 || Math.abs(gR - (s.y ?? 0)) > 1.8) continue;
    if (isInsideAnyBox(pierLx, pierLz, buildingBoxes, 2.5) || isInsideAnyBox(pierRx, pierRz, buildingBoxes, 2.5)) continue;
    if (isTooCloseToPlaced(s.x, s.z, [...sponsorBridges, ...footBridges], 140 * 140)) continue;
    footBridges.push({
      x: s.x,
      y: s.y ?? 0,
      z: s.z,
      yaw: Math.atan2(s.tx, s.tz),
      span: barL + barR + 5.6,
    });
  }

  if (Array.isArray(envData?.paddockUnits)) {
    for (let i = 0; i < envData.paddockUnits.length; i++) {
      const p = envData.paddockUnits[i];
      if (!Number.isFinite(p?.x) || !Number.isFinite(p?.z)) continue;
      if (!isSafePropPoint(trackSurface, p.x, p.z, 2.2, 6.0)) continue;
      if (isInWater(p.x, p.z, 3.0) || isNearLandmarkOrTunnel(p.x, p.z, 4.0)) continue;
      paddockUnits.push({
        x: p.x,
        y: sampleTerrainHeight(trackSurface, p.x, p.z),
        z: p.z,
        yaw: p.yaw ?? 0,
        w: p.w ?? 13.5,
        h: p.h ?? 4.8,
        d: p.d ?? 7.5,
      });
    }
  }

  if (Array.isArray(envData?.bigScreens)) {
    for (const bs of envData.bigScreens) {
      if (!Number.isFinite(bs?.x) || !Number.isFinite(bs?.z)) continue;
      if (!isSafePropPoint(trackSurface, bs.x, bs.z, 2.8, 12.0)) continue;
      if (isInWater(bs.x, bs.z, 2.5) || isNearLandmarkOrTunnel(bs.x, bs.z, 4.0)) continue;
      bigScreens.push({
        x: bs.x,
        y: sampleTerrainHeight(trackSurface, bs.x, bs.z),
        z: bs.z,
        yaw: bs.yaw ?? 0,
      });
    }
  }

  // 2. Barriere TecPro & Muri di Gomme FIA lungo le staccate critiche e curve esterne
  const brakingBoards = computeBrakingBoardsLayout(trackSurface, biome);
  const safetyStep = Math.max(8, Math.floor(sampleCount / 90));
  for (let i = 12; i < sampleCount; i += safetyStep) {
    const s = samples[i];
    if (!s.hasKerb || s.radius > 160) continue;
    const rlSc = trackSurface?.racingLine?.signedCurvature?.[i] ?? 0;
    const outsideSide = rlSc >= 0 ? 1 : -1;
    const localBar = outsideSide > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
    const px = s.x + s.nx * outsideSide * (localBar + 1.45);
    const pz = s.z + s.nz * outsideSide * (localBar + 1.45);
    if (isInsideAnyBox(px, pz, grandstands, 2.0)) continue;
    const check = isSafePropPoint(trackSurface, px, pz, 1.0, 10.0);
    if (!check) continue;
    const yaw = Math.atan2(-outsideSide * s.nx, -outsideSide * s.nz);
    const groundY = sampleTerrainHeight(trackSurface, px, pz);
    if (s.radius < 75 && tecproBarriers.length < 48) {
      tecproBarriers.push({ x: px, y: groundY, z: pz, yaw, scale: 1.0 });
    } else if (tireBarriers.length < 44) {
      tireBarriers.push({ x: px, y: groundY, z: pz, yaw, scale: 1.0 });
    }
  }

  // Postazioni Commissari FIA & Torri Telecamera Broadcast
  for (const frac of [0.11, 0.25, 0.39, 0.53, 0.67, 0.81, 0.93]) {
    const idx = Math.floor(frac * sampleCount) % sampleCount;
    const s = samples[idx];
    const side = idx % 2 === 0 ? -pitSide : pitSide;
    const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
    const mx = s.x + s.nx * side * (localBar + 2.8);
    const mz = s.z + s.nz * side * (localBar + 2.8);
    if (!isInsideAnyBox(mx, mz, grandstands, 2.0) && isSafePropPoint(trackSurface, mx, mz, 2.0, 14.0)) {
      marshalPosts.push({
        x: mx,
        y: sampleTerrainHeight(trackSurface, mx, mz),
        z: mz,
        yaw: Math.atan2(-side * s.nx, -side * s.nz),
        scale: 1.0,
      });
    }
  }

  for (const frac of [0.16, 0.42, 0.69, 0.87]) {
    const idx = Math.floor(frac * sampleCount) % sampleCount;
    const s = samples[idx];
    const side = -pitSide;
    const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
    const tx = s.x + s.nx * side * (localBar + 5.2);
    const tz = s.z + s.nz * side * (localBar + 5.2);
    if (!isInsideAnyBox(tx, tz, grandstands, 3.0) && isSafePropPoint(trackSurface, tx, tz, 4.0, 15.0)) {
      tvTowers.push({
        x: tx,
        y: sampleTerrainHeight(trackSurface, tx, tz),
        z: tz,
        yaw: Math.atan2(-side * s.nx, -side * s.nz),
        scale: 1.0,
      });
    }
  }

  // 3. Lampioni / Torri Faro Bordo Pista (street_lamp_01) esclusivamente sui GP notturni
  if (isNight) {
    const lampSpacing = 44;
    let nextLampDist = 18;
    for (let i = 0; i < sampleCount; i++) {
      const s = samples[i];
      const dist = s.distance ?? (i / sampleCount) * totalLength;
      if (dist < nextLampDist) continue;
      nextLampDist = dist + lampSpacing;

      const side = i % 2 === 0 ? -pitSide : pitSide;
      const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
      const extraOut = 7.2;
      const lx = s.x + s.nx * side * (localBar + extraOut);
      const lz = s.z + s.nz * side * (localBar + extraOut);

      if (isInsideAnyBox(lx, lz, grandstands, 2.5)) continue;
      const check = isSafePropPoint(trackSurface, lx, lz, 4.2, 12.0);
      if (!check) continue;

      const yaw = Math.atan2(-side * s.nx, -side * s.nz);
      streetLamps.push({
        x: lx,
        y: sampleTerrainHeight(trackSurface, lx, lz),
        z: lz,
        yaw,
        scale: 2.6,
        lit: true,
      });
    }
  }

  // 4. Natura 3D Volumetric PBR Istanziata guidata da `TrackSceneryProfiles` (ottimizzata per fluidità ULTRA)
  const treeTargetMax = vegPolicy?.targetTreeCount ?? (isStreet ? 180 : 1600);
  const treeSpeciesNearPool =
    Array.isArray(vegPolicy?.speciesNear) && vegPolicy.speciesNear.length > 0
      ? vegPolicy.speciesNear
      : ['tree_small_02'];
  const treeSpeciesLod1Pool =
    Array.isArray(vegPolicy?.speciesFar) && vegPolicy.speciesFar.length > 0
      ? vegPolicy.speciesFar
      : ['deciduous_tree_lod1'];

  const treeClearance = vegProfile === 'urban' || vegProfile === 'desert' ? 9.5 : 7.4;
  const hasRealTrees = Array.isArray(envData?.trees) && envData.trees.length > 0;
  const treeGrid = new Map();
  const addToTreeGrid = (x, z) => {
    const gx = Math.floor(x / 8);
    const gz = Math.floor(z / 8);
    const key = `${gx},${gz}`;
    let cell = treeGrid.get(key);
    if (!cell) {
      cell = [];
      treeGrid.set(key, cell);
    }
    cell.push(x, z);
  };
  const isTreeTooClose = (x, z, minDistSq) => {
    const gx = Math.floor(x / 8);
    const gz = Math.floor(z / 8);
    for (let dxCell = -1; dxCell <= 1; dxCell++) {
      for (let dzCell = -1; dzCell <= 1; dzCell++) {
        const cell = treeGrid.get(`${gx + dxCell},${gz + dzCell}`);
        if (!cell) continue;
        for (let k = 0; k < cell.length; k += 2) {
          const dx = x - cell[k];
          const dz = z - cell[k + 1];
          if (dx * dx + dz * dz < minDistSq) return true;
        }
      }
    }
    return false;
  };

  const nearGlbCap = isStreet
    ? 65
    : vegProfile === 'desert'
      ? 35
      : totalLength > 7500
        ? Math.min(640, Math.round(220 * (totalLength / 5200)))
        : 220;
  let nearGlbUsed = 0;
  if (hasRealTrees) {
    for (let idx = 0; idx < envData.trees.length && trees.length < treeTargetMax; idx++) {
      const rt = envData.trees[idx];
      if (!Number.isFinite(rt?.x) || !Number.isFinite(rt?.z)) continue;
      if (isInWater(rt.x, rt.z, 3.0) || isNearLandmarkOrTunnel(rt.x, rt.z, 2.0)) continue;
      if (isInsideAnyBox(rt.x, rt.z, grandstands, 4.0)) continue;
      if (isInsideAnyBox(rt.x, rt.z, cityBuildings, 2.5)) continue;
      const check = isSafePropPoint(trackSurface, rt.x, rt.z, treeClearance, 14.0);
      if (!check) continue;
      const useNear = rt.lod === 'near' && check.absOffset <= 68 && nearGlbUsed < nearGlbCap;
      if (useNear) nearGlbUsed++;
      const species = useNear
        ? treeSpeciesNearPool[Math.floor(rand() * treeSpeciesNearPool.length)]
        : treeSpeciesLod1Pool[Math.floor(rand() * treeSpeciesLod1Pool.length)];
      const rawScale = rt.scale ?? 1.0;
      const duneScale = vegPolicy?.profile === 'coastal_dunes' ? Math.min(0.82, rawScale * 0.72) : rawScale;
      trees.push({
        species,
        x: rt.x,
        y: sampleTerrainHeight(trackSurface, rt.x, rt.z),
        z: rt.z,
        yaw: rt.yaw ?? rand() * Math.PI * 2,
        scale: duneScale,
        tint: rt.tint ?? 0.90,
      });
      addToTreeGrid(rt.x, rt.z);
    }
  }

  // Riempimento multi-fascia continuo guidato da vegetationPolicy (parete boschiva vicina + colline LOD1 lontane)
  const effectiveTreeCap = treeTargetMax;
  if (trees.length < effectiveTreeCap) {
    const isLongTrack = totalLength > 7500;
    const baseSpacingM = Math.max(4.5, vegPolicy?.corridorSpacingM ?? 8.0);
    const nearDepthMax = vegPolicy?.nearDepthMaxM ?? 28;
    const midDepthMax = vegPolicy?.midDepthMaxM ?? 108;
    const ridgeDepthMax = vegPolicy?.ridgeDepthMaxM ?? 220;
    const isSparseBiome = vegProfile === 'desert' || vegProfile === 'urban' || vegPolicy?.profile === 'coastal_dunes';
    const bandCount = isSparseBiome ? 2 : 3;

    const initialRemaining = Math.max(1, effectiveTreeCap - trees.length);
    let band0SlotIdx = 0;

    for (let band = 0; band < bandCount && trees.length < effectiveTreeCap; band++) {
      const bandShare = band === 0 ? 0.45 : band === 1 ? 0.35 : 0.20;
      const bandSpacingM = isLongTrack
        ? Math.max(baseSpacingM, (totalLength * 2) / Math.max(120, initialRemaining * bandShare))
        : baseSpacingM;
      const treeStep = Math.max(2, Math.floor((bandSpacingM / Math.max(1, totalLength)) * sampleCount));
      const bandBudget = isLongTrack
        ? Math.min(
            effectiveTreeCap,
            band === bandCount - 1
              ? effectiveTreeCap
              : trees.length + Math.max(100, Math.round(initialRemaining * bandShare))
          )
        : effectiveTreeCap;
      const expectedBand0Slots = isLongTrack && band === 0
        ? Math.max(1, Math.floor(sampleCount / treeStep) * 2)
        : 1;
      const nearGlbStride = isLongTrack && band === 0 && nearGlbCap > 0
        ? Math.max(1, Math.floor(expectedBand0Slots / nearGlbCap))
        : 1;
      const minSpacingSq = band === 0 ? 4.8 * 4.8 : band === 1 ? 7.0 * 7.0 : 10.5 * 10.5;
      for (let i = band * 2; i < sampleCount && trees.length < bandBudget; i += treeStep) {
        const s = samples[i];
        const frac = i / sampleCount;

        for (const side of [1, -1]) {
          if (trees.length >= bandBudget) break;
          if (band === 0 && isOpenCorridorAt(sceneryProfile, frac, side)) continue;
          if (vegProfile === 'desert' && rand() > 0.35) continue;
          if (vegProfile === 'urban' && rand() > 0.45) continue;
          if (vegPolicy?.profile === 'coastal_dunes' && (band === 0 ? rand() > 0.35 : rand() > 0.55)) continue;

          const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
          const distOut =
            band === 0
              ? localBar + treeClearance + 1.8 + rand() * Math.max(8, nearDepthMax - treeClearance)
              : band === 1
                ? localBar + nearDepthMax + 4.0 + rand() * Math.max(24, midDepthMax - nearDepthMax)
                : localBar + midDepthMax + 8.0 + rand() * Math.max(40, ridgeDepthMax - midDepthMax);
          const alongJitter = (rand() - 0.5) * bandSpacingM * 0.9;
          const tx = s.x + s.nx * side * distOut + s.tx * alongJitter;
          const tz = s.z + s.nz * side * distOut + s.tz * alongJitter;

          if (isInWater(tx, tz, 3.0) || isNearLandmarkOrTunnel(tx, tz, 2.0)) continue;
          if (isInsideAnyBox(tx, tz, buildingBoxes, 4.2)) continue;
          if (!isSafePropPoint(trackSurface, tx, tz, treeClearance, 15.0)) continue;
          if (isTreeTooClose(tx, tz, minSpacingSq)) continue;

          const pickNear =
            band === 0 &&
            nearGlbUsed < nearGlbCap &&
            (!isLongTrack || band0SlotIdx % nearGlbStride === 0);
          if (band === 0) band0SlotIdx++;
          if (pickNear) nearGlbUsed++;
          const pool = pickNear ? treeSpeciesNearPool : treeSpeciesLod1Pool;
          const species = pool[Math.floor(rand() * pool.length)];
          const farBoost = band === 2 ? 1.32 : band === 1 ? 1.14 : 1.0;
          const duneMul = vegPolicy?.profile === 'coastal_dunes' ? 0.68 : 1.0;
          const baseHeightScale = (0.90 + rand() * 0.42) * farBoost * duneMul;

          trees.push({
            species,
            x: tx,
            y: sampleTerrainHeight(trackSurface, tx, tz),
            z: tz,
            yaw: rand() * Math.PI * 2,
            scale: baseHeightScale,
            tint: 0.80 + rand() * 0.28,
          });
          addToTreeGrid(tx, tz);
        }
      }
    }
  }

  // Felci / Cespugli 3D (`fern_02`) - assenti sui cittadini e deserto per 60 FPS
  const fernMax =
    vegPolicy?.allowFerns === false || isStreet
      ? 0
      : vegPolicy?.fernMax ?? (vegProfile === 'park' ? 240 : 140);
  if (fernMax > 0) {
    const fernStep =
      totalLength > 7500
        ? Math.max(4, Math.floor(sampleCount / Math.max(120, Math.round(fernMax * 1.15))))
        : Math.max(4, Math.floor(sampleCount / 280));
    for (let i = 0; i < sampleCount && ferns.length < fernMax; i += fernStep) {
      const s = samples[i];
      const side = rand() < 0.5 ? 1 : -1;
      const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
      const distOut = localBar + 2.2 + rand() * 32.0;
      const fx = s.x + s.nx * side * distOut + s.tx * (rand() - 0.5) * 4.0;
      const fz = s.z + s.nz * side * distOut + s.tz * (rand() - 0.5) * 4.0;

      if (isInWater(fx, fz, 2.0) || isNearLandmarkOrTunnel(fx, fz, 2.0)) continue;
      if (isInsideAnyBox(fx, fz, buildingBoxes, 2.5)) continue;
      if (!isSafePropPoint(trackSurface, fx, fz, 2.2, 11.0)) continue;

      ferns.push({
        x: fx,
        y: sampleTerrainHeight(trackSurface, fx, fz),
        z: fz,
        yaw: rand() * Math.PI * 2,
        scale: 1.65 + rand() * 0.95,
        tint: 0.85 + rand() * 0.25,
      });
    }
  }

  // Rocce / Massi per Bioma (`rock_moss_set_01` per forest/park, `namaqualand_boulder_02` per desert/dunes)
  const rockMax =
    vegPolicy?.rockMax !== undefined
      ? vegPolicy.rockMax
      : vegProfile === 'desert'
        ? 84
        : vegProfile === 'tropical'
          ? 58
          : vegProfile === 'park'
            ? 56
            : 0;
  const rockId =
    vegProfile === 'park' || vegPolicy?.profile === 'conifer_forest' || vegPolicy?.profile === 'park_forest' || vegPolicy?.profile === 'park_groves'
      ? 'rock_moss_set_01'
      : 'namaqualand_boulder_02';
  if (rockMax > 0) {
    const rockStep =
      totalLength > 7500
        ? Math.max(8, Math.floor(sampleCount / Math.max(60, Math.round(rockMax * 1.25))))
        : Math.max(8, Math.floor(sampleCount / 110));
    for (let i = 0; i < sampleCount && rocks.length < rockMax; i += rockStep) {
      const s = samples[i];
      const side = rand() < 0.5 ? 1 : -1;
      const localBar = side > 0 ? (s.leftBarrierOffset ?? barrierHalfWidth) : (s.rightBarrierOffset ?? barrierHalfWidth);
      const distOut = localBar + 5.5 + rand() * 26.0;
      const rx = s.x + s.nx * side * distOut + s.tx * (rand() - 0.5) * 5.0;
      const rz = s.z + s.nz * side * distOut + s.tz * (rand() - 0.5) * 5.0;

      if (isInWater(rx, rz, 3.0) || isNearLandmarkOrTunnel(rx, rz, 2.0)) continue;
      if (isInsideAnyBox(rx, rz, grandstands, 3.0)) continue;
      if (!isSafePropPoint(trackSurface, rx, rz, 4.5, 13.0)) continue;
      if (isTooCloseToPlaced(rx, rz, rocks, 5.0 * 5.0)) continue;

      rocks.push({
        modelId: rockId,
        x: rx,
        y: sampleTerrainHeight(trackSurface, rx, rz),
        z: rz,
        yaw: rand() * Math.PI * 2,
        scale: vegProfile === 'desert' ? 1.15 + rand() * 0.95 : 0.85 + rand() * 0.65,
      });
    }
  }

  return {
    grandstands,
    sponsorBridges,
    footBridges,
    cityBuildings,
    paddockUnits,
    bigScreens,
    catchFences,
    streetLamps,
    tecproBarriers,
    tireBarriers,
    marshalPosts,
    tvTowers,
    barrels,
    powerBoxes,
    trees,
    ferns,
    grass,
    rocks,
    brakingBoards,
  };
}

function createBigScreenTexture(trackData, maxAnisotropy = 16) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#e10600';
  ctx.fillRect(0, 0, 512, 42);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 24px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const label = String(trackData?.city || trackData?.name || 'F1 2026').toUpperCase();
  ctx.fillText(`F1 LIVE  •  ${label}`, 20, 22, 470);

  const rows = ['1  HAM   1:20.412', '2  VER   +0.184', '3  LEC   +0.312', '4  NOR   +0.490'];
  ctx.font = '700 28px monospace';
  rows.forEach((line, idx) => {
    ctx.fillStyle = idx === 0 ? '#a855f7' : '#e2e8f0';
    ctx.fillText(line, 28, 86 + idx * 42);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(16, Math.floor(Number(maxAnisotropy) || 16)));
  tex.needsUpdate = true;
  return tex;
}

function createStartBannerTexture(trackData, maxAnisotropy = 16) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0b1018';
  ctx.fillRect(0, 0, 1024, 192);

  // Fasce rossa F1 e bordi a scacchi laterali
  ctx.fillStyle = '#c81d25';
  ctx.fillRect(0, 0, 1024, 24);
  ctx.fillRect(0, 168, 1024, 24);

  const sq = 24;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#e2e6ec' : '#111827';
      ctx.fillRect(16 + c * sq, 36 + r * sq, sq, sq);
      ctx.fillRect(1024 - 16 - (4 - c) * sq, 36 + r * sq, sq, sq);
    }
  }

  ctx.fillStyle = '#eef2f6';
  ctx.font = '900 44px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const title = String(trackData?.gpName || trackData?.name || 'FORMULA 1 2026').toUpperCase();
  ctx.fillText(title, 512, 76, 760);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 24px Arial, sans-serif';
  ctx.fillText('FIA WORLD CHAMPIONSHIP • START / FINISH', 512, 128, 760);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, Math.min(16, Math.floor(Number(maxAnisotropy) || 16)));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Potenzia il Portale di Partenza con traliccio PBR, 5 pod semaforo FIA e banner circuito.
 */
export function upgradeStartGantryPBR(gantryGroup, { gantrySpan, leftPillarX, rightPillarX, trackData, biome, gantryMat, maxAnisotropy = 16 }) {
  if (!gantryGroup) return;
  const midX = (leftPillarX + rightPillarX) * 0.5;

  const darkSteelMat =
    gantryMat ||
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.58,
      envMapIntensity: 0.5,
    });

  const padMat = new THREE.MeshStandardMaterial({
    color: 0xe10600,
    roughness: 0.65,
    metalness: 0.08,
    envMapIntensity: 0.35,
  });

  // Basi in cemento + imbottiture FIA alla base dei piloni
  const plinthGeo = new THREE.BoxGeometry(1.1, 0.45, 1.1);
  const padGeo = new THREE.BoxGeometry(0.76, 1.65, 0.76);
  for (const px of [leftPillarX, rightPillarX]) {
    const plinth = new THREE.Mesh(plinthGeo, darkSteelMat);
    plinth.position.set(px, 0.225, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(px, 1.05, 0);
    pad.castShadow = true;
    gantryGroup.add(plinth, pad);
  }

  // Passerella reticolare superiore + pannello frontale/posteriore ad alta risoluzione
  const bannerTex = createStartBannerTexture(trackData, maxAnisotropy);
  if (bannerTex) {
    const bannerFaceMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      roughness: 0.44,
      metalness: 0.06,
      envMapIntensity: 0.35,
      emissive: new THREE.Color(biome?.isNight ? 0xb8c7db : 0x3b4252),
      emissiveMap: bannerTex,
      emissiveIntensity: biome?.isNight ? 0.68 : 0.38,
    });
    const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(gantrySpan + 0.8, 1.02), bannerFaceMat);
    frontFace.position.set(midX, 6.2, 0.47);
    const backFace = new THREE.Mesh(new THREE.PlaneGeometry(gantrySpan + 0.8, 1.02), bannerFaceMat);
    backFace.position.set(midX, 6.2, -0.47);
    backFace.rotation.y = Math.PI;
    gantryGroup.add(frontFace, backFace);
  }

  // Barra portafaro e 5 Pod Semafori FIA sospesi al centro sopra la griglia
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.16, 0.28), darkSteelMat);
  lightBar.position.set(0, 5.42, 0);
  gantryGroup.add(lightBar);

  const podMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f17,
    roughness: 0.42,
    metalness: 0.45,
  });
  const lensOffMat = new THREE.MeshStandardMaterial({
    color: 0x3b0a0a,
    emissive: 0x2a0505,
    emissiveIntensity: biome?.isNight ? 0.45 : 0.15,
    roughness: 0.2,
    metalness: 0.1,
  });

  const podGeo = new THREE.BoxGeometry(0.62, 0.78, 0.34);
  const lensGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12);
  lensGeo.rotateX(Math.PI / 2);

  for (let i = -2; i <= 2; i++) {
    const px = i * 1.15;
    const pod = new THREE.Mesh(podGeo, podMat);
    pod.position.set(px, 4.98, 0);
    pod.castShadow = true;
    gantryGroup.add(pod);

    for (const ly of [5.14, 4.82]) {
      const lensF = new THREE.Mesh(lensGeo, lensOffMat);
      lensF.position.set(px, ly, 0.18);
      const lensB = new THREE.Mesh(lensGeo, lensOffMat);
      lensB.position.set(px, ly, -0.18);
      gantryGroup.add(lensF, lensB);
    }
  }
}

function createGrandstandRoofBannerTexture(trackData, maxAnisotropy = 16) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = '#c81d25';
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 54, 512, 10);

  ctx.fillStyle = '#e8edf3';
  ctx.font = '900 26px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const city = String(trackData?.city || trackData?.country || 'F1 2026').toUpperCase();
  ctx.fillText(`${city} • GRANDSTAND`, 256, 33, 470);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, Math.min(16, Math.floor(Number(maxAnisotropy) || 16)));
  tex.needsUpdate = true;
  return tex;
}

function buildGrandstandsGroup(grandstands, trackData, biome, maxAnisotropy = 16) {
  const group = new THREE.Group();
  group.name = 'TrackGrandstands';
  if (!grandstands.length) return group;

  const concreteMat = upgradeToPhysicalMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.22,
    }),
    { diffuseRoughness: 0.5 }
  );
  applyStructureDetail(concreteMat, {
    kind: 'concrete',
    useLocalBaseY: true,
    grimeHeight: 1.4,
    wetKind: 'hard',
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.55,
    envMapIntensity: 0.35,
  });
  applyStructureDetail(steelMat, {
    kind: 'metal',
    useLocalBaseY: true,
    grimeHeight: 1.2,
    wetKind: 'metal',
  });

  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.52,
    metalness: 0.18,
    envMapIntensity: 0.35,
  });
  applyStructureDetail(roofMat, {
    kind: 'roof',
    useLocalBaseY: true,
    grimeHeight: 0.8,
    wetKind: 'metal',
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.65,
    metalness: 0.05,
    envMapIntensity: 0.28,
  });
  applyStructureDetail(accentMat, {
    kind: 'paint',
    useLocalBaseY: true,
    grimeHeight: 0.6,
    wetKind: 'paint',
  });

  const seatColors = [0xdc2626, 0xf8fafc, 0x1e293b, 0x0284c7, 0xf59e0b];
  const sharedSeatMats = seatColors.map((hex) => {
    const sm = new THREE.MeshStandardMaterial({
      color: hex,
      roughness: 0.72,
      metalness: 0.05,
      envMapIntensity: 0.22,
    });
    applyTracksideWetness(sm, 'paint');
    return sm;
  });

  const fasciaTex = createGrandstandRoofBannerTexture(trackData, maxAnisotropy);
  const fasciaMat = fasciaTex
    ? new THREE.MeshStandardMaterial({
        map: fasciaTex,
        roughness: 0.5,
        metalness: 0.06,
        envMapIntensity: 0.3,
      })
    : accentMat;
  if (fasciaTex) {
    applyStructureDetail(fasciaMat, {
      kind: 'paint',
      useLocalBaseY: true,
      grimeHeight: 0.5,
      wetKind: 'paint',
    });
  }

  const nightLedMat = biome?.isNight
    ? new THREE.MeshBasicMaterial({ color: 0xfff3d6 })
    : null;

  for (let idx = 0; idx < grandstands.length; idx++) {
    const gs = grandstands[idx];
    const stand = new THREE.Group();
    stand.name = `Grandstand_${idx}`;
    stand.position.set(gs.x, gs.y, gs.z);
    stand.rotation.y = gs.yaw;

    const w = gs.spanLen;
    const d = gs.depth;
    const tiers = gs.tierCount ?? 10;
    const tierStepD = (d - 1.5) / tiers;
    const tierRise = 0.72;
    const topTierY = tiers * tierRise;
    const roofH = topTierY + 3.6;

    // Piattaforma base
    const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), concreteMat);
    baseMesh.position.set(0, 0.25, 0);
    baseMesh.receiveShadow = true;
    stand.add(baseMesh);

    // Gradoni inclinati + file di seggiolini colorati
    for (let t = 0; t < tiers; t++) {
      const ty = 0.5 + (t + 0.5) * tierRise;
      const tz = d * 0.5 - 1.0 - (t + 0.5) * tierStepD;
      const stepMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.6, tierRise, tierStepD + 0.15),
        concreteMat
      );
      stepMesh.position.set(0, ty, tz);
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      stand.add(stepMesh);

      const seatMat = sharedSeatMats[(t + idx) % sharedSeatMats.length];
      const seatRow = new THREE.Mesh(
        new THREE.BoxGeometry(w - 1.4, 0.32, tierStepD * 0.55),
        seatMat
      );
      seatRow.position.set(0, ty + tierRise * 0.5 + 0.14, tz);
      stand.add(seatRow);
    }

    // Parete posteriore & piloni portanti
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, roofH, 0.45), steelMat);
    backWall.position.set(0, roofH * 0.5, -d * 0.5 + 0.22);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    stand.add(backWall);

    const colGeo = new THREE.BoxGeometry(0.42, roofH, 0.42);
    const colCount = Math.max(3, Math.round(w / 14) + 1);
    for (let c = 0; c < colCount; c++) {
      const cx = -w * 0.48 + (c / Math.max(1, colCount - 1)) * (w * 0.96);
      const col = new THREE.Mesh(colGeo, steelMat);
      col.position.set(cx, roofH * 0.5, -d * 0.44);
      col.castShadow = true;
      stand.add(col);
    }

    // Tettoia a sbalzo inclinata verso la pista (+Z locale)
    const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.28, d + 2.2), roofMat);
    roofMesh.position.set(0, roofH + 0.35, 0.6);
    roofMesh.rotation.x = 0.07;
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    stand.add(roofMesh);

    const fascia = new THREE.Mesh(new THREE.BoxGeometry(w + 0.82, 0.85, 0.22), fasciaMat);
    fascia.position.set(0, roofH - 0.18, d * 0.5 + 1.65);
    stand.add(fascia);

    if (nightLedMat) {
      const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(w - 2.0, 0.12, 0.14), nightLedMat);
      ledStrip.position.set(0, roofH - 0.48, d * 0.5 + 1.35);
      stand.add(ledStrip);
    }

    group.add(stand);
  }

  return group;
}

/**
 * Estrae una o più mesh specifiche da un GLTF (utile per i pack Poly Haven a griglia
 * come `fern_02`, `rock_moss_set_01`, `modular_chainlink_fence`),
 * centra X/Z a 0, appoggia minY=0 e clona geometrie e materiali per sicurezza del disposal.
 */
function extractNormalizedParts(gltf, nodeNameMatcher = null, options = {}) {
  if (!gltf?.scene) return null;
  const {
    envMapIntensity = 0.24,
    alphaTest = 0.42,
    tintColor = null,
    roughnessBoost = null,
    targetHeightM = null,
    preserveOriginY = false,
  } = options;

  const targetMeshes = [];
  gltf.scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    if (nodeNameMatcher && !nodeNameMatcher(obj.name || '', obj.parent?.name || '')) {
      return;
    }
    targetMeshes.push(obj);
  });

  if (targetMeshes.length === 0) return null;

  // Se le mesh selezionate appartengono a un pack a griglia con matcher di singola voce,
  // usiamo le sole coordinate locali della mesh; per modelli multi-parte dello stesso oggetto
  // (es. trunk + canopy) manteniamo l'offset relativo dentro il gruppo!
  gltf.scene.updateMatrixWorld(true);
  const useWorldRelative = !nodeNameMatcher || targetMeshes.length > 1;
  const combinedBox = new THREE.Box3();
  const bakedEntries = [];

  for (const mesh of targetMeshes) {
    const geo = mesh.geometry.clone();
    if (useWorldRelative && nodeNameMatcher) {
      // Per pack multi-mesh (es. singola pietra/felce), azzera la traslazione root della griglia
      geo.computeBoundingBox();
    } else if (!nodeNameMatcher) {
      mesh.updateMatrixWorld(true);
      geo.applyMatrix4(mesh.matrixWorld);
      geo.computeBoundingBox();
    } else {
      geo.computeBoundingBox();
    }
    if (geo.boundingBox) {
      combinedBox.union(geo.boundingBox);
    }

    const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const clonedMats = srcMats.map((m) => {
      if (!m) {
        return new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88, envMapIntensity });
      }
      const cm = m.clone();
      for (const texKey of ['map', 'normalMap', 'roughnessMap', 'alphaMap']) {
        if (cm[texKey]) {
          const t = cm[texKey].clone();
          t.needsUpdate = true;
          cm[texKey] = t;
        }
      }
      if ('envMapIntensity' in cm) cm.envMapIntensity = envMapIntensity;
      if (roughnessBoost !== null && 'roughness' in cm) {
        cm.roughness = Math.max(cm.roughness ?? 0.8, roughnessBoost);
      }
      if (tintColor !== null && cm.color) {
        cm.color.multiply(new THREE.Color(tintColor));
      }
      if (cm.transparent || (cm.alphaTest && cm.alphaTest > 0) || /twig|leaves|leaf|fence|wire/i.test(cm.name || '')) {
        cm.transparent = false;
        cm.alphaTest = alphaTest;
        cm.side = THREE.DoubleSide;
        cm.depthWrite = true;
      }
      cm.needsUpdate = true;
      return cm;
    });

    bakedEntries.push({
      name: mesh.name || '',
      geometry: geo,
      material: Array.isArray(mesh.material) ? clonedMats : clonedMats[0],
    });
  }

  if (combinedBox.isEmpty()) return null;
  const cx = (combinedBox.min.x + combinedBox.max.x) * 0.5;
  const cz = (combinedBox.min.z + combinedBox.max.z) * 0.5;
  const minY = preserveOriginY ? 0 : combinedBox.min.y;

  const size = new THREE.Vector3();
  combinedBox.getSize(size);
  const normScale =
    typeof targetHeightM === 'number' && targetHeightM > 0 && size.y > 1e-4
      ? targetHeightM / size.y
      : 1.0;

  for (const entry of bakedEntries) {
    entry.geometry.translate(-cx, -minY, -cz);
    if (normScale !== 1.0) {
      entry.geometry.scale(normScale, normScale, normScale);
    }
    entry.geometry.computeBoundingBox();
    entry.geometry.computeBoundingSphere();
  }

  size.multiplyScalar(normScale);
  return { parts: bakedEntries, size };
}

function buildInstancedFromParts(parts, transforms, { castShadow = false, receiveShadow = true, useColorTint = false } = {}) {
  if (!parts?.length || !transforms?.length) return [];
  const meshes = [];
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  for (const part of parts) {
    const posAttr = part.geometry?.getAttribute?.('position');
    if (!posAttr || posAttr.count === 0) continue;
    const validList = transforms.filter(
      (tr) => Number.isFinite(tr.x) && Number.isFinite(tr.y ?? 0) && Number.isFinite(tr.z)
    );
    if (validList.length === 0) continue;

    const inst = new THREE.InstancedMesh(part.geometry, part.material, validList.length);
    inst.castShadow = typeof part.castShadow === 'boolean' ? part.castShadow : castShadow;
    inst.receiveShadow = receiveShadow;
    inst.frustumCulled = true;

    for (let i = 0; i < validList.length; i++) {
      const tr = validList[i];
      dummy.position.set(tr.x, tr.y ?? 0, tr.z);
      dummy.rotation.set(0, tr.yaw ?? 0, 0);
      if (tr.scaleX !== undefined || tr.scaleY !== undefined || tr.scaleZ !== undefined) {
        dummy.scale.set(
          tr.scaleX ?? tr.scale ?? 1.0,
          tr.scaleY ?? tr.scale ?? 1.0,
          tr.scaleZ ?? tr.scale ?? 1.0
        );
      } else {
        dummy.scale.setScalar(tr.scale ?? 1.0);
      }
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);

      if (useColorTint && part.allowColorTint !== false) {
        if (tr.colorHex !== undefined) {
          colorTmp.setHex(tr.colorHex);
          inst.setColorAt(i, colorTmp);
        } else if (tr.tint !== undefined) {
          colorTmp.setRGB(tr.tint, tr.tint, tr.tint);
          inst.setColorAt(i, colorTmp);
        }
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    if (!part.geometry.boundingSphere || Number.isNaN(part.geometry.boundingSphere.radius)) {
      part.geometry.computeBoundingSphere();
    }
    inst.computeBoundingSphere?.();
    inst.matrixAutoUpdate = false;
    inst.updateMatrix();
    meshes.push(inst);
  }
  return meshes;
}

/**
 * Suddivide le istanze in celle spaziali (chunking) per rendere efficace il frustum culling
 * di Three.js su circuiti lunghi 5-6 km e mantenere i 60 FPS.
 */
function buildChunkedInstancedFromParts(parts, transforms, options = {}) {
  if (!parts?.length || !transforms?.length) return [];
  const chunkSize = options.chunkSize ?? 320;
  if (chunkSize <= 0 || transforms.length <= 8) {
    const workingTransforms = options.shuffleSeed ? [...transforms] : transforms;
    if (options.shuffleSeed) {
      const rand = mulberry32(options.shuffleSeed);
      for (let i = workingTransforms.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const tmp = workingTransforms[i];
        workingTransforms[i] = workingTransforms[j];
        workingTransforms[j] = tmp;
      }
    }
    const plain = buildInstancedFromParts(parts, workingTransforms, options);
    let sx = 0;
    let sz = 0;
    for (let i = 0; i < workingTransforms.length; i++) {
      sx += workingTransforms[i].x || 0;
      sz += workingTransforms[i].z || 0;
    }
    const avgX = sx / workingTransforms.length;
    const avgZ = sz / workingTransforms.length;
    const cutoff = (options.maxCullDist || 0) + 40;
    const maxDistSq = cutoff * cutoff;
    for (const m of plain) {
      if (options.cullList && options.maxCullDist > 0) {
        options.cullList.push({ mesh: m, cx: avgX, cz: avgZ, baseCutoff: cutoff, maxDistSq });
      }
      if (options.regroundList) {
        options.regroundList.push({ inst: m, items: workingTransforms, yOffset: options.yOffset || 0, fixedScale: null });
      }
    }
    return plain;
  }

  const buckets = new Map();
  for (let i = 0; i < transforms.length; i++) {
    const tr = transforms[i];
    const cx = Math.floor((tr.x || 0) / chunkSize);
    const cz = Math.floor((tr.z || 0) / chunkSize);
    const key = `${cx}_${cz}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(tr);
  }

  const allMeshes = [];
  const halfDiag = chunkSize * 0.72 + 25;
  let chunkIdx = 0;
  for (const list of buckets.values()) {
    chunkIdx++;
    if (options.shuffleSeed && list.length > 1) {
      const rand = mulberry32((options.shuffleSeed ^ (chunkIdx * 2654435761)) >>> 0);
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const tmp = list[i];
        list[i] = list[j];
        list[j] = tmp;
      }
    }
    const chunkMeshes = buildInstancedFromParts(parts, list, options);
    let sx = 0;
    let sz = 0;
    for (let i = 0; i < list.length; i++) {
      sx += list[i].x || 0;
      sz += list[i].z || 0;
    }
    const avgX = sx / list.length;
    const avgZ = sz / list.length;
    const cutoff = (options.maxCullDist || 0) + halfDiag;
    const maxDistSq = cutoff * cutoff;
    for (const m of chunkMeshes) {
      if (options.cullList && options.maxCullDist > 0) {
        options.cullList.push({ mesh: m, cx: avgX, cz: avgZ, baseCutoff: cutoff, maxDistSq });
      }
      if (options.regroundList) {
        options.regroundList.push({ inst: m, items: list, yOffset: options.yOffset || 0, fixedScale: null });
      }
      allMeshes.push(m);
    }
  }
  return allMeshes;
}

const BRAKING_BOARD_TEXTURE_CACHE = new Map();

/**
 * Crea (in cache condivisa) la CanvasTexture FIA ad alta nitidezza per un cartello distanza frenata (`200`, `150`, `100`, `50`).
 * Fascia superiore [v: 0.16..1.0]: faccia frontale FIA bianca con numero nero bold e banda superiore.
 * Fascia inferiore [v: 0.00..0.14]: acciaio scuro opaco per retro, bordi e pali di supporto integrati.
 */
function getSharedBrakingBoardTexture(distanceMeters, maxAnisotropy = 16) {
  if (typeof document === 'undefined') return null;
  const key = String(distanceMeters);
  if (BRAKING_BOARD_TEXTURE_CACHE.has(key)) {
    const cached = BRAKING_BOARD_TEXTURE_CACHE.get(key);
    const targetAniso = Math.max(1, Math.min(16, Math.floor(Number(maxAnisotropy) || 16)));
    if (cached && cached.anisotropy !== targetAniso) {
      cached.anisotropy = targetAniso;
      cached.needsUpdate = true;
    }
    return cached;
  }

  const w = 512;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // In WebGL UV v=1 corrisponde a canvas y=0 (top), v=0 corrisponde a canvas y=h (bottom)
  const faceH = Math.round(h * 0.84); // y: 0..269 -> v: 0.16..1.0

  // 1. Faccia frontale FIA bianco nitido ad alto contrasto
  ctx.fillStyle = '#f2f5f9';
  ctx.fillRect(0, 0, w, faceH);

  // Bordo perimetrale nero FIA spesso e nitido
  ctx.strokeStyle = '#0b0e14';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, w - 18, faceH - 18);

  // Banda superiore rossa FIA ad alta visibilità
  ctx.fillStyle = '#c81e24';
  ctx.fillRect(18, 18, w - 36, 20);

  // Numero distanza frenata (200 / 150 / 100 / 50) nero bold extra-leggibile da 200m
  ctx.fillStyle = '#090c12';
  ctx.font = '900 206px "Arial Black", "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(distanceMeters), w * 0.5, faceH * 0.58, w - 42);

  // 2. Fascia inferiore (y: 269..320 -> v: 0.00..0.16): metallo scuro opaco per retro, lati e pali
  ctx.fillStyle = '#242a34';
  ctx.fillRect(0, faceH, w, h - faceH);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, Math.min(16, Math.floor(Number(maxAnisotropy) || 16)));
  tex.userData = { ...(tex.userData || {}), sharedCache: true };
  tex.needsUpdate = true;

  BRAKING_BOARD_TEXTURE_CACHE.set(key, tex);
  return tex;
}

/**
 * Costruisce una geometria unica compatta per il cartello FIA:
 * - Pannello frontale (1.34m × 0.76m × 0.06m) posizionato da y = +0.06m a +0.82m (faccia numerata su +Z)
 * - Due montanti metallici verticali che scendono da y = +0.08m fino a y = -1.15m (appoggio su terreno o su barriera 1.15m)
 * Usa un solo materiale / draw call per ciascuna distanza (`4 InstancedMesh` totali).
 */
function createBrakingBoardGeometry() {
  const parts = [];

  const appendBox = (bw, bh, bd, cx, cy, cz, mapFrontFace = false) => {
    const g = new THREE.BoxGeometry(bw, bh, bd);
    g.translate(cx, cy, cz);
    const uvAttr = g.getAttribute('uv');
    const normAttr = g.getAttribute('normal');
    if (uvAttr && normAttr) {
      for (let i = 0; i < uvAttr.count; i++) {
        const nz = normAttr.getZ(i);
        if (mapFrontFace && nz > 0.5) {
          // Rimappa faccia frontale (+Z) nella regione numerata v in [0.17, 0.99]
          const u = uvAttr.getX(i);
          const v = uvAttr.getY(i);
          uvAttr.setXY(i, u, 0.17 + v * 0.82);
        } else {
          // Retro, lati e montanti campionano la fascia metallica scura inferiore (v = 0.06)
          uvAttr.setXY(i, 0.5, 0.06);
        }
      }
      uvAttr.needsUpdate = true;
    }
    const nonIndexed = g.index ? g.toNonIndexed() : g;
    parts.push(nonIndexed);
    if (nonIndexed !== g) g.dispose();
  };

  // Pannello cartello FIA grande e leggibile a 330 km/h (2.05m × 1.14m, centro +0.62m)
  appendBox(2.05, 1.14, 0.075, 0, 0.62, 0, true);
  // Due pali/staffe di supporto verticali (-1.16 .. +0.08)
  appendBox(0.065, 1.24, 0.065, -0.66, -0.54, -0.01, false);
  appendBox(0.065, 1.24, 0.065, 0.66, -0.54, -0.01, false);

  let totalVerts = 0;
  for (const p of parts) totalVerts += p.getAttribute('position').count;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (const p of parts) {
    const pos = p.getAttribute('position');
    const nor = p.getAttribute('normal');
    const uv = p.getAttribute('uv');
    positions.set(pos.array, offset * 3);
    normals.set(nor.array, offset * 3);
    uvs.set(uv.array, offset * 2);
    offset += pos.count;
    p.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Crea i 4 `InstancedMesh` dedicati (`200`, `150`, `100`, `50`) per i cartelli distanza frenata FIA.
 */
function createSponsorBridgeTexture(br, maxAnisotropy = 16) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const bg = br?.bgHex || '#0b1e3f';
  const fg = br?.textHex || '#f8fafc';
  const accent = br?.accentHex || '#38bdf8';
  const brand = String(br?.brand || 'FORMULA 1  •  2026').toUpperCase();

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 192);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 1024, 14);
  ctx.fillRect(0, 178, 1024, 14);
  ctx.fillRect(0, 0, 32, 192);
  ctx.fillRect(992, 0, 32, 192);

  ctx.fillStyle = fg;
  ctx.font = '900 58px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(brand, 512, 98, 920);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, Math.min(16, Math.floor(Number(maxAnisotropy) || 16)));
  tex.needsUpdate = true;
  return tex;
}

function buildBrandedSponsorBridgesGroup(sponsorBridges, biome, trackSurface, maxAnisotropy = 16) {
  const group = new THREE.Group();
  group.name = 'TrackSponsorBridges';
  if (!Array.isArray(sponsorBridges) || sponsorBridges.length === 0) return group;

  const isNight = Boolean(biome?.isNight);
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    roughness: 0.42,
    metalness: 0.72,
    envMapIntensity: 0.45,
  });

  for (let i = 0; i < sponsorBridges.length; i++) {
    const br = sponsorBridges[i];
    const span = Math.max(18, Math.min(54, Number(br.span) || 26));
    const halfSpan = span * 0.5;
    const roadY = br.y ?? sampleTerrainHeight(trackSurface, br.x, br.z);
    const pierLx = br.x + Math.cos(br.yaw || 0) * halfSpan;
    const pierLz = br.z - Math.sin(br.yaw || 0) * halfSpan;
    const pierRx = br.x - Math.cos(br.yaw || 0) * halfSpan;
    const pierRz = br.z + Math.sin(br.yaw || 0) * halfSpan;
    const minFootY = Math.min(
      sampleTerrainHeight(trackSurface, pierLx, pierLz),
      sampleTerrainHeight(trackSurface, pierRx, pierRz),
      roadY
    );
    const footBottomY = minFootY - roadY - 7.5;
    const deckTopY = 8.4;
    const colHeight = deckTopY - footBottomY;
    const colCenterY = (deckTopY + footBottomY) * 0.5;

    const bg = new THREE.Group();
    bg.name = `SponsorBridge_${i}_${br.sponsorKey || 'F1'}`;
    bg.position.set(br.x, roadY, br.z);
    bg.rotation.y = br.yaw ?? 0;

    const colGeo = new THREE.BoxGeometry(0.95, colHeight, 1.35);
    const leftCol = new THREE.Mesh(colGeo, steelMat);
    leftCol.position.set(-halfSpan, colCenterY, 0);
    const rightCol = new THREE.Mesh(colGeo, steelMat);
    rightCol.position.set(halfSpan, colCenterY, 0);

    const beamGeo = new THREE.BoxGeometry(span + 1.4, 0.55, 1.85);
    const upperBeam = new THREE.Mesh(beamGeo, steelMat);
    upperBeam.position.set(0, 8.15, 0);
    const lowerBeam = new THREE.Mesh(new THREE.BoxGeometry(span + 1.1, 0.42, 1.65), steelMat);
    lowerBeam.position.set(0, 5.75, 0);

    const tex = createSponsorBridgeTexture(br, maxAnisotropy);
    const boardMat = new THREE.MeshStandardMaterial({
      map: tex,
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.08,
      emissive: isNight ? new THREE.Color(0xe2e8f0) : new THREE.Color(0xffffff),
      emissiveMap: tex,
      emissiveIntensity: isNight ? 0.65 : 0.22,
    });
    const boardGeo = new THREE.BoxGeometry(Math.max(12, span - 1.6), 2.25, 0.48);
    const frontBoard = new THREE.Mesh(boardGeo, boardMat);
    frontBoard.position.set(0, 6.95, 0.96);
    const backBoard = new THREE.Mesh(boardGeo, boardMat);
    backBoard.position.set(0, 6.95, -0.96);
    backBoard.rotation.y = Math.PI;

    for (const m of [leftCol, rightCol, upperBeam, lowerBeam, frontBoard, backBoard]) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    bg.add(leftCol, rightCol, upperBeam, lowerBeam, frontBoard, backBoard);
    group.add(bg);
  }
  return group;
}

function buildBrakingBoardsGroup(brakingBoards, biome, maxAnisotropy = 16) {
  const group = new THREE.Group();
  group.name = 'TrackBrakingBoards';
  if (!Array.isArray(brakingBoards) || brakingBoards.length === 0) return group;

  const byDist = {
    200: [],
    150: [],
    100: [],
    50: [],
  };
  for (const b of brakingBoards) {
    if (byDist[b.distanceMeters]) {
      byDist[b.distanceMeters].push(b);
    }
  }

  const sharedGeo = createBrakingBoardGeometry();
  const dummy = new THREE.Object3D();
  const isNight = Boolean(biome?.isNight);

  for (const distM of BRAKING_BOARD_DISTANCES) {
    const list = byDist[distM];
    if (!list || list.length === 0) continue;

    const tex = getSharedBrakingBoardTexture(distM, maxAnisotropy);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.18,
      // Leggera auto-illuminazione sotto soglia Bloom (1.12) così i cartelli restano nitidi anche controluce al tramonto
      emissive: isNight ? new THREE.Color(0xc8d4e3) : new THREE.Color(0xffffff),
      emissiveMap: tex,
      emissiveIntensity: isNight ? 0.62 : 0.36,
    });
    applyTracksideWetness(mat, 'paint');

    const inst = new THREE.InstancedMesh(sharedGeo, mat, list.length);
    inst.name = `BrakingBoard_${distM}`;
    inst.castShadow = false;
    inst.receiveShadow = true;
    inst.frustumCulled = false;

    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }

  return group;
}

/**
 * Costruisce tutte le strutture 3D bordo pista e la natura 3D istanziata per bioma.
 * Ritorna una funzione `dispose()` da invocare alla distruzione/cambio pista.
 */
export function buildTrackProps3D(group, trackSurface, biome, trackData = null, options = {}) {
  const maxAnisotropy = Math.max(
    1,
    Math.min(16, Math.floor(Number(options?.maxAnisotropy ?? assetManager3D.getMaxAnisotropy?.() ?? 16) || 16))
  );
  const propsGroup = new THREE.Group();
  propsGroup.name = 'TrackProps3D';

  const layout = computeTrackPropsLayout(trackSurface, biome, trackData);

  // 1. Strutture sincrone PBR immediate (Tribune Coperte + 4 InstancedMesh Cartelli Frenata FIA)
  const grandstandsGroup = buildGrandstandsGroup(layout.grandstands, trackData, biome, maxAnisotropy);
  propsGroup.add(grandstandsGroup);

  const brakingBoardsGroup = buildBrakingBoardsGroup(layout.brakingBoards, biome, maxAnisotropy);
  propsGroup.add(brakingBoardsGroup);

  group.add(propsGroup);

  if (typeof window === 'undefined') {
    return {
      layout,
      propsGroup,
      setQuality: () => {},
      dispose: () => {},
    };
  }

  // 2. Caricamento asincrono dati reali OpenStreetMap + GLB ad alta risoluzione per bioma & strutture FIA
  let cancelled = false;
  let currentQualityId = String(options?.qualityId || 'high').toLowerCase();
  let currentVegDensity = Math.max(0.25, Math.min(1.0, Number(options?.vegetationDensity ?? 1.0) || 1.0));
  let currentCullScale = Math.max(0.4, Math.min(1.5, Number(options?.cullDistanceScale ?? 1.0) || 1.0));
  const distanceCulledChunks = [];
  const scalableVegetationMeshes = [];
  const nearStructureShadowMeshes = [];
  const selectiveShadowMeshes = [];
  const treeShadowMeshes = [];
  const detailPropsHiddenOnLow = [];

  grandstandsGroup.traverse((obj) => {
    if (obj.isMesh && obj.castShadow) {
      nearStructureShadowMeshes.push(obj);
      obj.castShadow = currentQualityId === 'high' || currentQualityId === 'ultra';
    }
  });

  const registerScalableVegetation = (mesh) => {
    if (!mesh) return;
    const maxCount = mesh.count;
    scalableVegetationMeshes.push({ mesh, maxCount });
    mesh.count = Math.max(1, Math.round(maxCount * currentVegDensity));
  };
  const registerSelectiveShadow = (mesh) => {
    if (!mesh) return;
    treeShadowMeshes.push(mesh);
    mesh.castShadow = currentQualityId === 'high' || currentQualityId === 'ultra';
  };
  const registerBuildingShadow = (mesh) => {
    if (!mesh) return;
    selectiveShadowMeshes.push(mesh);
    mesh.castShadow = currentQualityId === 'high' || currentQualityId === 'ultra';
  };
  const applyStructurePartsStyle = (parts, { kind = 'building', nightWindows = false, diffuseRoughness = 0.5 } = {}) => {
    if (!Array.isArray(parts)) return;
    for (const part of parts) {
      if (!part?.material) continue;
      const isArr = Array.isArray(part.material);
      const mats = isArr ? part.material : [part.material];
      const nextMats = mats.map((m) => {
        if (!m?.isMeshStandardMaterial || m.transparent || (m.emissiveIntensity ?? 0) > 1.2) {
          return m;
        }
        const mname = (m.name || part.name || '').toLowerCase();
        const isGlass = /glass|window|glaze/i.test(mname) || (m.metalness > 0.55 && m.roughness < 0.3);
        const isMetal = /metal|steel|alu|frame|truss|rail|pole/i.test(mname);
        const upgraded =
          !isGlass && diffuseRoughness > 0 ? upgradeToPhysicalMaterial(m, { diffuseRoughness }) : m;
        applyStructureDetail(upgraded, {
          kind: isMetal ? 'metal' : kind,
          useLocalBaseY: true,
          grimeHeight: 1.4,
          nightWindows: nightWindows && !isGlass,
          wetKind: isMetal ? 'metal' : kind === 'paint' ? 'paint' : 'hard',
        });
        return upgraded;
      });
      part.material = isArr ? nextMats : nextMats[0];
    }
  };
  const asyncGroup = new THREE.Group();
  asyncGroup.name = 'TrackProps3D_GLB';
  propsGroup.add(asyncGroup);

  const loadTasks = [];
  const regroundHandles = [];
  const registerRegroundable = (inst, items, yOffset = 0, fixedScale = null) => {
    regroundHandles.push({ inst, items, yOffset, fixedScale });
  };

  const envPromise = trackData?.id ? loadRealEnvironmentData(trackData.id) : Promise.resolve(null);
  let onTerrainUpdated = () => {};

  loadTasks.push(
    envPromise.then((envData) => {
      if (cancelled) return;
      const activeLayout = envData ? computeTrackPropsLayout(trackSurface, biome, trackData, envData) : layout;
      const subTasks = [];

      onTerrainUpdated = () => {
        if (cancelled) return;
        const dummy = new THREE.Object3D();
        for (const h of regroundHandles) {
          const { inst, items, yOffset, fixedScale } = h;
          for (let i = 0; i < items.length; i++) {
            const tr = items[i];
            const ny = sampleTerrainHeight(trackSurface, tr.x, tr.z) + yOffset;
            tr.y = ny;
            dummy.position.set(tr.x, ny, tr.z);
            dummy.rotation.set(0, tr.yaw ?? 0, 0);
            if (fixedScale) {
              dummy.scale.set(fixedScale.x ?? 1, fixedScale.y ?? 1, fixedScale.z ?? 1);
            } else if (tr.scaleX !== undefined || tr.scaleY !== undefined || tr.scaleZ !== undefined) {
              dummy.scale.set(tr.scaleX ?? tr.scale ?? 1, tr.scaleY ?? tr.scale ?? 1, tr.scaleZ ?? tr.scale ?? 1);
            } else {
              dummy.scale.setScalar(tr.scale ?? 1);
            }
            dummy.updateMatrix();
            inst.setMatrixAt(i, dummy.matrix);
          }
          inst.instanceMatrix.needsUpdate = true;
        }
      };

      // 2a-bis. Tribune Imponenti Istanziate (`grandstand_main.glb`, `grandstand_open.glb`, `grandstand_street.glb`)
      if (activeLayout.grandstands.length > 0) {
        const visualStyle = getTrackVisualStyle(trackData, biome);
        const crowdTintHex = visualStyle?.crowdTintHex ?? 0xf8fafc;
        const mainBays = [];
        const openBays = [];
        const streetBays = [];

        for (let gsIdx = 0; gsIdx < activeLayout.grandstands.length; gsIdx++) {
          const gs = activeLayout.grandstands[gsIdx];
          const bayUnit = 16.0;
          const bayCount = Math.max(1, gs.bayCount || Math.round((gs.spanLen || bayUnit) / bayUnit));
          const bayPitch = (gs.spanLen || bayCount * bayUnit) / bayCount;
          const scaleX = bayPitch / bayUnit;
          const cosY = Math.cos(gs.yaw || 0);
          const sinY = Math.sin(gs.yaw || 0);

          for (let b = 0; b < bayCount; b++) {
            const u = (b - (bayCount - 1) * 0.5) * bayPitch;
            const bx = gs.x + cosY * u;
            const bz = gs.z - sinY * u;
            const by = sampleTerrainHeight(trackSurface, bx, bz);
            const entry = {
              x: bx,
              y: by,
              z: bz,
              yaw: gs.yaw ?? 0,
              scale: 1.0,
              scaleX,
              scaleZ: 1.0,
              colorHex: crowdTintHex,
            };
            if (gs.style === 'street') streetBays.push(entry);
            else if (gs.style === 'open') openBays.push(entry);
            else mainBays.push(entry);
          }
        }

        const spawnStandModel = (modelKey, transforms, meshLabel) => {
          if (transforms.length === 0) return Promise.resolve();
          return assetManager3D.loadModel('track', modelKey).then((gltf) => {
            if (cancelled || !gltf) return;
            const tpl = extractNormalizedParts(gltf, null, {
              envMapIntensity: 0.28,
              alphaTest: 0.0,
              preserveOriginY: true,
            });
            if (!tpl) return;
            for (const part of tpl.parts) {
              const mname = (part.material?.name || part.name || '').toLowerCase();
              const isCrowd = mname.includes('crowd') || mname.includes('seat');
              part._canCastShadow = !isCrowd;
              part.castShadow = !isCrowd && (currentQualityId === 'high' || currentQualityId === 'ultra');
              part.allowColorTint = isCrowd;
            }
            applyStructurePartsStyle(tpl.parts, { kind: 'concrete', nightWindows: false, diffuseRoughness: 0.5 });
            let partIdx = 0;
            for (const inst of buildChunkedInstancedFromParts(tpl.parts, transforms, {
              castShadow: false,
              receiveShadow: true,
              useColorTint: true,
              chunkSize: 180,
              maxCullDist: 560,
              cullList: distanceCulledChunks,
              regroundList: regroundHandles,
            })) {
              inst.name = meshLabel;
              const srcPart = tpl.parts[partIdx % tpl.parts.length];
              partIdx++;
              if (srcPart?._canCastShadow || inst.castShadow) {
                nearStructureShadowMeshes.push(inst);
                inst.castShadow = currentQualityId === 'high' || currentQualityId === 'ultra';
              }
              asyncGroup.add(inst);
            }
            grandstandsGroup.visible = false;
          });
        };

        subTasks.push(
          spawnStandModel('grandstand_main', mainBays, 'TrackGrandstandMain'),
          spawnStandModel('grandstand_open', openBays, 'TrackGrandstandOpen'),
          spawnStandModel('grandstand_street', streetBays, 'TrackGrandstandStreet')
        );
      }

      // 2a-ter. Ponti Sponsor F1 2026 branded + Passerelle Pedonali (`footbridge_arch.glb`)
      if (activeLayout.sponsorBridges?.length > 0) {
        const brandedBridges = buildBrandedSponsorBridgesGroup(
          activeLayout.sponsorBridges,
          biome,
          trackSurface,
          maxAnisotropy
        );
        asyncGroup.add(brandedBridges);
      }

      if (activeLayout.footBridges?.length > 0) {
        const fbTransforms = activeLayout.footBridges.map((br) => ({
          x: br.x,
          y: br.y ?? 0,
          z: br.z,
          yaw: br.yaw ?? 0,
          scale: 1.0,
          scaleX: Math.max(0.95, (br.span || 22.4) / 22.4),
          scaleZ: 1.0,
        }));
        subTasks.push(
          assetManager3D.loadModel('track', 'footbridge_arch').then((gltf) => {
            if (cancelled || !gltf) return;
            const tpl = extractNormalizedParts(gltf, null, { envMapIntensity: 0.38, preserveOriginY: true });
            if (!tpl) return;
            applyStructurePartsStyle(tpl.parts, { kind: 'metal', nightWindows: false, diffuseRoughness: 0.45 });
            for (const inst of buildInstancedFromParts(tpl.parts, fbTransforms, {
              castShadow: true,
              receiveShadow: true,
            })) {
              inst.name = 'TrackFootBridges';
              registerBuildingShadow(inst);
              asyncGroup.add(inst);
            }
          })
        );
      }

      // 2a. Alberi 3D Volumetrici PBR per Bioma (GLB Poly Haven vicino pista + LOD1 botanico reale sullo sfondo)
      const treesBySpecies = new Map();
      for (const t of activeLayout.trees) {
        if (!treesBySpecies.has(t.species)) treesBySpecies.set(t.species, []);
        treesBySpecies.get(t.species).push(t);
      }
      for (const [species, list] of treesBySpecies.entries()) {
        const isLod1 = species.endsWith('_lod1') || species === 'mediterranean_cypress';
        const isSketchfabPalm = species === 'palm_tree';
        const loaderPromise = isSketchfabPalm
          ? assetManager3D
              .loadModel('optional', 'palm_tree')
              .then((gltf) =>
                gltf
                  ? { gltf, targetHeightM: 10.5 }
                  : assetManager3D.loadModel('nature', 'palm_tree_lod1').then((fb) => (fb ? { gltf: fb, targetHeightM: 10.5 } : null))
              )
          : assetManager3D
              .loadModel('nature', species)
              .then((gltf) => (gltf ? { gltf, targetHeightM: species === 'mediterranean_cypress' ? 11.0 : null } : null));

        subTasks.push(
          loaderPromise.then((res) => {
            if (cancelled || !res?.gltf) return;
            const extracted = extractNormalizedParts(res.gltf, null, {
              envMapIntensity: 0.22,
              alphaTest: 0.38,
              targetHeightM: res.targetHeightM,
            });
            if (!extracted) return;
            applyTreePartLeafShading(extracted.parts, res.targetHeightM || (isLod1 ? 10.0 : 9.0));
            const maxCull = isLod1 ? 1050 : 320;
            const castTreeShadow = !isLod1 && (currentQualityId === 'high' || currentQualityId === 'ultra');
            for (const inst of buildChunkedInstancedFromParts(extracted.parts, list, {
              castShadow: castTreeShadow,
              receiveShadow: true,
              useColorTint: true,
              chunkSize: isLod1 ? 240 : 160,
              maxCullDist: maxCull,
              cullList: distanceCulledChunks,
              regroundList: regroundHandles,
              shuffleSeed: hashString(species) ^ 0x9e3779b9,
            })) {
              inst.name = `NatureTree_${species}`;
              registerScalableVegetation(inst);
              if (!isLod1) registerSelectiveShadow(inst);
              asyncGroup.add(inst);
            }
          })
        );
      }

      // 2a-quater. Edifici Architettonici Regionali PBR (Blender Kit con fondazione -14m)
      if (activeLayout.cityBuildings?.length > 0) {
        const bldBuckets = new Map();
        const pickModelKey = (b) => {
          const st = b.style || 'historic_euro';
          const v = (b.variant ?? 0) % 2;
          const isMiddleEastTrack =
            trackData?.id === 'bahrain_2026' ||
            trackData?.id === 'qatar_2026' ||
            trackData?.id === 'jeddah_2026' ||
            trackData?.id === 'yas_marina_2026';
          if (
            (st === 'arabic_paddock' || (isMiddleEastTrack && (st === 'paddock_club' || st === 'modern_glass') && v === 0)) &&
            assetManager3D.hasModel('buildings', 'bld_arabic_paddock')
          ) {
            return 'bld_arabic_paddock';
          }
          if (st === 'media_center') return 'bld_media_center';
          if (st === 'paddock_club') return 'bld_paddock_club';
          if (st === 'skyline_campus') return 'bld_skyline_campus';
          if (st === 'riviera') return v === 0 ? 'bld_riviera_a' : 'bld_riviera_b';
          if (st === 'vegas_resort') return v === 0 ? 'bld_vegas_resort' : 'bld_modern_tower_a';
          if (st === 'alpine') return 'bld_chalet_alpine';
          if (st === 'baku_mix') return v === 0 ? 'bld_historic_euro' : 'bld_modern_tower_a';
          if (st === 'modern_glass') return v === 0 ? 'bld_modern_tower_a' : 'bld_modern_tower_b';
          return 'bld_historic_euro';
        };
        for (const b of activeLayout.cityBuildings) {
          const key = pickModelKey(b);
          if (!bldBuckets.has(key)) bldBuckets.set(key, []);
          bldBuckets.get(key).push({
            x: b.x,
            y: sampleTerrainHeight(trackSurface, b.x, b.z),
            z: b.z,
            yaw: b.yaw ?? 0,
            scaleX: b.w,
            scaleY: b.h,
            scaleZ: b.d,
          });
        }

        for (const [modelKey, transforms] of bldBuckets.entries()) {
          subTasks.push(
            assetManager3D.loadModel('buildings', modelKey).then((gltf) => {
              if (cancelled || !gltf) return;
              const tpl = extractNormalizedParts(gltf, null, {
                envMapIntensity: 0.35,
                alphaTest: 0.0,
                preserveOriginY: true,
              });
              if (!tpl) return;
              applyStructurePartsStyle(tpl.parts, { kind: 'building', nightWindows: true, diffuseRoughness: 0.5 });
              for (const inst of buildChunkedInstancedFromParts(tpl.parts, transforms, {
                castShadow: false,
                receiveShadow: true,
                chunkSize: 220,
                maxCullDist: 760,
                cullList: distanceCulledChunks,
                regroundList: regroundHandles,
              })) {
                inst.name = `TrackBuilding_${modelKey}`;
                asyncGroup.add(inst);
              }
            })
          );
        }
      }

      // Paddock Hospitality & Motorhome 2 piani PBR (`buildings/paddock_hospitality`)
      if (activeLayout.paddockUnits?.length > 0) {
        const pTransforms = activeLayout.paddockUnits.map((p) => ({
          x: p.x,
          y: sampleTerrainHeight(trackSurface, p.x, p.z),
          z: p.z,
          yaw: p.yaw ?? 0,
          scaleX: p.w,
          scaleY: p.h,
          scaleZ: p.d,
        }));
        subTasks.push(
          assetManager3D.loadModel('buildings', 'paddock_hospitality').then((gltf) => {
            if (cancelled || !gltf) return;
            const tpl = extractNormalizedParts(gltf, null, {
              envMapIntensity: 0.42,
              alphaTest: 0.0,
              preserveOriginY: true,
            });
            if (!tpl) return;
            applyStructurePartsStyle(tpl.parts, { kind: 'building', nightWindows: true, diffuseRoughness: 0.48 });
            for (const inst of buildInstancedFromParts(tpl.parts, pTransforms, {
              castShadow: true,
              receiveShadow: true,
            })) {
              inst.name = 'TrackPaddockHospitality';
              registerBuildingShadow(inst);
              registerRegroundable(inst, pTransforms);
              asyncGroup.add(inst);
            }
          })
        );
      }

      // Maxischermi TV F1
      if (activeLayout.bigScreens?.length > 0) {
        const postGeo = new THREE.BoxGeometry(0.6, 5.2, 0.6);
        postGeo.translate(0, 2.6, 0);
        const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 });
        const scrGeo = new THREE.BoxGeometry(9.6, 5.4, 0.35);
        scrGeo.translate(0, 7.6, 0);
        const scrTex = createBigScreenTexture(trackData, maxAnisotropy);
        const scrMat = new THREE.MeshStandardMaterial({
          map: scrTex || null,
          color: 0xffffff,
          roughness: 0.35,
          emissive: new THREE.Color(0xdbeafe),
          emissiveMap: scrTex || null,
          emissiveIntensity: biome?.isNight ? 0.72 : 0.45,
        });
        for (const inst of buildInstancedFromParts(
          [
            { geometry: postGeo, material: postMat, allowColorTint: false },
            { geometry: scrGeo, material: scrMat, allowColorTint: false },
          ],
          activeLayout.bigScreens,
          { castShadow: false, receiveShadow: true }
        )) {
          inst.name = 'TrackBigScreens';
          registerRegroundable(inst, activeLayout.bigScreens);
          asyncGroup.add(inst);
        }
      }

      // Barriere TecPro, Muri di Gomme, Postazioni Commissari & Torri TV
      const spawnTrackFurniture = (modelKey, items, label, cullDist = 420) => {
        if (!items?.length) return;
        subTasks.push(
          assetManager3D.loadModel('track', modelKey).then((gltf) => {
            if (cancelled || !gltf) return;
            const tpl = extractNormalizedParts(gltf, null, { envMapIntensity: 0.32, preserveOriginY: true });
            if (!tpl) return;
            applyStructurePartsStyle(tpl.parts, {
              kind: modelKey.includes('barrier') ? 'barrier' : 'metal',
              nightWindows: false,
              diffuseRoughness: 0.45,
            });
            for (const inst of buildChunkedInstancedFromParts(tpl.parts, items, {
              castShadow: false,
              receiveShadow: true,
              chunkSize: 180,
              maxCullDist: cullDist,
              cullList: distanceCulledChunks,
              regroundList: regroundHandles,
            })) {
              inst.name = label;
              asyncGroup.add(inst);
            }
          })
        );
      };

      spawnTrackFurniture('tecpro_barrier', activeLayout.tecproBarriers, 'FIA_TecProBarriers', 400);
      spawnTrackFurniture('tire_barrier', activeLayout.tireBarriers, 'FIA_TireBarriers', 400);
      spawnTrackFurniture('marshal_post', activeLayout.marshalPosts, 'FIA_MarshalPosts', 480);
      spawnTrackFurniture('tv_camera_tower', activeLayout.tvTowers, 'BroadcastTVTowers', 620);

      return Promise.allSettled(subTasks);
    })
  );

  // 2b. Felci / Cespugli 3D (`fern_02`)
  if (layout.ferns.length > 0) {
    loadTasks.push(
      assetManager3D.loadModel('nature', 'fern_02').then((gltf) => {
        if (cancelled || !gltf) return;
        const extracted = extractNormalizedParts(
          gltf,
          (name) => name === 'fern_02_a' || name === 'fern_02_d',
          { envMapIntensity: 0.22, alphaTest: 0.42 }
        );
        const tpl = extracted || extractNormalizedParts(gltf, (n) => n.startsWith('fern_02_b'), { envMapIntensity: 0.22 });
        if (!tpl) return;
        applyLeafShading(tpl.parts[0]?.material, {
          isFoliage: true,
          specularScale: 0.22,
          verticalAoMin: 0.65,
          verticalAoHeight: 0.9,
        });
        for (const inst of buildChunkedInstancedFromParts([tpl.parts[0]], layout.ferns, {
          castShadow: false,
          receiveShadow: true,
          useColorTint: true,
          chunkSize: 160,
          maxCullDist: 160,
          cullList: distanceCulledChunks,
          regroundList: regroundHandles,
          shuffleSeed: 0x517cc1b7,
        })) {
          inst.name = 'NatureFerns_fern_02';
          inst.visible = currentQualityId !== 'low';
          detailPropsHiddenOnLow.push(inst);
          registerScalableVegetation(inst);
          asyncGroup.add(inst);
        }
      })
    );
  }

  // 2d. Rocce / Massi per Bioma
  if (layout.rocks.length > 0) {
    const rockModelId = layout.rocks[0].modelId;
    loadTasks.push(
      assetManager3D.loadModel('nature', rockModelId).then((gltf) => {
        if (cancelled || !gltf) return;
        const matcher =
          rockModelId === 'rock_moss_set_01'
            ? (name) => name === 'rock_moss_set_01_rock03'
            : null;
        const tpl = extractNormalizedParts(gltf, matcher, { envMapIntensity: 0.24 });
        if (!tpl) return;
        if (tpl.parts[0]?.material) {
          tpl.parts[0].material = upgradeToPhysicalMaterial(tpl.parts[0].material, { diffuseRoughness: 0.5 });
          applyStructureDetail(tpl.parts[0].material, {
            kind: 'concrete',
            useLocalBaseY: true,
            grimeHeight: 0.9,
            wetKind: 'hard',
          });
        }
        for (const inst of buildChunkedInstancedFromParts([tpl.parts[0]], layout.rocks, {
          castShadow: false,
          receiveShadow: true,
          chunkSize: 160,
          maxCullDist: 160,
          cullList: distanceCulledChunks,
          regroundList: regroundHandles,
        })) {
          inst.name = `NatureRocks_${rockModelId}`;
          inst.visible = currentQualityId !== 'low';
          detailPropsHiddenOnLow.push(inst);
          asyncGroup.add(inst);
        }
      })
    );
  }

  // 2e. Lampioni / Torri Faro (`street_lamp_01` + bulbi HDR accesi sui GP notturni)
  if (layout.streetLamps.length > 0) {
    loadTasks.push(
      assetManager3D.loadModel('track', 'street_lamp_01').then((gltf) => {
        if (cancelled || !gltf) return;
        const tpl = extractNormalizedParts(gltf, null, { envMapIntensity: 0.38 });
        if (!tpl) return;
        applyStructurePartsStyle(tpl.parts, { kind: 'metal', nightWindows: false, diffuseRoughness: 0.35 });
        for (const inst of buildInstancedFromParts(tpl.parts, layout.streetLamps, {
          castShadow: false,
          receiveShadow: true,
        })) {
          inst.name = 'TrackStreetLamps';
          registerRegroundable(inst, layout.streetLamps);
          asyncGroup.add(inst);
        }

        if (biome?.isNight) {
          const bulbGeo = new THREE.SphereGeometry(0.18, 8, 6);
          const bulbMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(2.4, 2.05, 1.45),
            toneMapped: false,
          });
          const lampHeight = Math.max(2.5, tpl.size.y || 3.87);
          const bulbTransforms = layout.streetLamps.map((l) => ({
            x: l.x,
            y: (l.y ?? 0) + (lampHeight - 0.35) * l.scale,
            z: l.z,
            yaw: l.yaw,
            scale: l.scale,
          }));
          for (const bulbInst of buildInstancedFromParts(
            [{ geometry: bulbGeo, material: bulbMat }],
            bulbTransforms,
            { castShadow: false, receiveShadow: false }
          )) {
            bulbInst.name = 'TrackStreetLampGlow';
            asyncGroup.add(bulbInst);
          }
        }
      })
    );
  }

  Promise.allSettled(loadTasks);

  const updateVisibility = (focusX, focusZ, forceAllVisible = false) => {
    const hideDetailProps = !forceAllVisible && currentQualityId === 'low';
    for (let i = 0; i < detailPropsHiddenOnLow.length; i++) {
      if (hideDetailProps) detailPropsHiddenOnLow[i].visible = false;
    }
    if (forceAllVisible) {
      for (let i = 0; i < detailPropsHiddenOnLow.length; i++) {
        detailPropsHiddenOnLow[i].visible = true;
      }
      for (let i = 0; i < distanceCulledChunks.length; i++) {
        distanceCulledChunks[i].mesh.visible = true;
      }
      return;
    }
    if (!Number.isFinite(focusX) || !Number.isFinite(focusZ)) return;
    for (let i = 0; i < distanceCulledChunks.length; i++) {
      const entry = distanceCulledChunks[i];
      if (hideDetailProps && detailPropsHiddenOnLow.includes(entry.mesh)) {
        entry.mesh.visible = false;
        continue;
      }
      const dx = entry.cx - focusX;
      const dz = entry.cz - focusZ;
      const effCutoff = entry.baseCutoff ? entry.baseCutoff * currentCullScale : 0;
      const limitSq = effCutoff > 0 ? effCutoff * effCutoff : entry.maxDistSq;
      entry.mesh.visible = dx * dx + dz * dz <= limitSq;
    }
  };

  const setQuality = (qualityId, vegetationDensity = 1.0, cullDistanceScale = 1.0) => {
    currentQualityId = String(qualityId || 'high').toLowerCase();
    currentVegDensity = Number.isFinite(vegetationDensity)
      ? Math.max(0.25, Math.min(1.0, vegetationDensity))
      : 1.0;
    currentCullScale = Number.isFinite(cullDistanceScale)
      ? Math.max(0.4, Math.min(1.5, cullDistanceScale))
      : 1.0;

    for (let i = 0; i < detailPropsHiddenOnLow.length; i++) {
      detailPropsHiddenOnLow[i].visible = currentQualityId !== 'low';
    }
    for (let i = 0; i < scalableVegetationMeshes.length; i++) {
      const item = scalableVegetationMeshes[i];
      item.mesh.count = Math.max(1, Math.min(item.maxCount, Math.round(item.maxCount * currentVegDensity)));
    }
    const allowNearShadows = currentQualityId === 'high' || currentQualityId === 'ultra';
    for (let i = 0; i < nearStructureShadowMeshes.length; i++) {
      nearStructureShadowMeshes[i].castShadow = allowNearShadows;
    }
    const allowHighShadows = currentQualityId === 'high' || currentQualityId === 'ultra';
    for (let i = 0; i < selectiveShadowMeshes.length; i++) {
      selectiveShadowMeshes[i].castShadow = allowHighShadows;
    }
    for (let i = 0; i < treeShadowMeshes.length; i++) {
      // Disabilita ombre sugli alberi alpha-cutout per mantenere FPS elevati su ULTRA;
      // auto, pilota, tribune, gantry e box mantengono ombre complete e nitide.
      treeShadowMeshes[i].castShadow = false;
    }
  };

  return {
    layout,
    propsGroup,
    updateVisibility,
    setQuality,
    onTerrainUpdated: () => onTerrainUpdated(),
    dispose: () => {
      cancelled = true;
      distanceCulledChunks.length = 0;
      scalableVegetationMeshes.length = 0;
      nearStructureShadowMeshes.length = 0;
      selectiveShadowMeshes.length = 0;
      treeShadowMeshes.length = 0;
      detailPropsHiddenOnLow.length = 0;
    },
  };
}

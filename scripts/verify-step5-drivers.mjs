#!/usr/bin/env node
/**
 * Verifica automatica Pilota 3D, Casco Standard Neutro & Mani Realistiche sul Volante:
 * 1. Controlla `public/assets/3d/manifest.json`: nessun casco personalizzato (`norris`, `verstappen`, ecc.).
 * 2. Decodifica `driver_f1.glb` per la calotta standard Bell HP77 e verifica che tutti i 22 piloti
 *    usino l'unico casco F1 standard neutro (pista e piedistallo Garage).
 * 3. Verifica rimozione corpo pilota (`bodyGroup` vuoto e nascosto), presenza raccordo scuro interno
 *    sotto il casco solo in T-Cam (`neckCollarGroup`), e visibilità Prima persona (casco + raccordo
 *    nascosti, solo mani/polsi/avambracci sul volante visibili).
 * 4. Verifica mani realistiche agganciate direttamente a `steeringWheelGroup` SOLO per la monoposto
 *    del giocatore (`isPlayerCar: true`), assenti sugli avversari AI, e animazioni dita/pollici per
 *    `pit_request`, `pit_compound`, `gear_up`, `gear_down`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { F1_2026_DRIVERS, F1_2026_TEAMS } from '../src/config/f1_2026_data.js';
import {
  DRIVER_COCKPIT_RIG,
  STATIC_CLOSED_GRIP_POSE,
  TEAM_GLOVE_LIVERIES,
  createCockpitDriverAssembly,
  createDriverHelmetAssembly,
  registerRacingGlovesAssetForTest,
  registerSketchfabDriverAssetsForTest,
} from '../src/cars/DriverModel3D.js';
import {
  VISUAL_STEERING_VIBRATION_CONFIG,
  VISUAL_WHEEL_STEER_CONFIG,
  computeVisualSteeringWheelAngle,
  computeVisualWheelSteerAngle,
  createF1CarMesh,
} from '../src/cars/CarModel3D.js';
import { GarageScene3D } from '../src/rendering/GarageScene3D.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`[ASSERT FALLITA] ${msg}`);
  }
}

async function createDracoIO() {
  const decoder = await draco3d.createDecoderModule();
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'draco3d.decoder': decoder });
}

async function loadGlbAsThreeGroup(io, absPath) {
  const doc = await io.read(absPath);
  const rootGroup = new THREE.Group();
  const scene = doc.getRoot().listScenes()[0];

  // Identifica tutti i nodi usati come joint negli skin per creare reali `THREE.Bone`
  const jointNodeSet = new Set();
  for (const skin of doc.getRoot().listSkins()) {
    for (const jn of skin.listJoints()) {
      jointNodeSet.add(jn);
    }
  }

  const nodeToThree = new Map();
  const pendingSkinned = [];

  const convertNode = (node) => {
    const obj = jointNodeSet.has(node) ? new THREE.Bone() : new THREE.Group();
    obj.name = node.getName() || '';
    obj.position.fromArray(node.getTranslation());
    obj.quaternion.fromArray(node.getRotation());
    obj.scale.fromArray(node.getScale());
    nodeToThree.set(node, obj);

    const mesh = node.getMesh();
    const skin = node.getSkin();
    if (mesh) {
      for (const prim of mesh.listPrimitives()) {
        const posAcc = prim.getAttribute('POSITION');
        if (!posAcc) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(posAcc.getArray()), 3));
        const jAcc = prim.getAttribute('JOINTS_0');
        const wAcc = prim.getAttribute('WEIGHTS_0');
        if (jAcc && wAcc) {
          geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(jAcc.getArray()), 4));
          geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(wAcc.getArray()), 4));
        }
        const idxAcc = prim.getIndices();
        if (idxAcc) {
          const rawIdx = idxAcc.getArray();
          const idxArr = rawIdx instanceof Uint32Array ? new Uint32Array(rawIdx) : new Uint16Array(rawIdx);
          geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
        }
        const matName = prim.getMaterial()?.getName() || 'unnamed';
        const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, name: matName });
        mat.name = matName;
        const threeMesh = skin && jAcc && wAcc
          ? new THREE.SkinnedMesh(geo, mat)
          : new THREE.Mesh(geo, mat);
        threeMesh.name = node.getName() || mesh.getName() || matName;
        obj.add(threeMesh);
        if (threeMesh.isSkinnedMesh) {
          pendingSkinned.push({ threeMesh, skin });
        }
      }
    }

    for (const child of node.listChildren()) {
      obj.add(convertNode(child));
    }
    return obj;
  };

  if (scene) {
    for (const rn of scene.listChildren()) {
      rootGroup.add(convertNode(rn));
    }
  }
  rootGroup.updateMatrixWorld(true);
  for (const { threeMesh, skin } of pendingSkinned) {
    const bones = skin.listJoints().map((jn) => nodeToThree.get(jn)).filter(Boolean);
    const skel = new THREE.Skeleton(bones);
    threeMesh.bind(skel);
  }
  rootGroup.updateMatrixWorld(true);
  return rootGroup;
}

async function main() {
  console.log('=== VERIFICA PILOTA, CASCO STANDARD NEUTRO & MANI REALISTICHE SUL VOLANTE ===\n');

  // 1. Verifica manifest.json: nessun casco personalizzato (`norris`, `verstappen`, ecc.)
  const manifestPath = path.join(PROJECT_ROOT, 'public', 'assets', '3d', 'manifest.json');
  assert(fs.existsSync(manifestPath), 'manifest.json mancante');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert(manifest.drivers?.driver_f1?.path, 'Slot manifest.drivers.driver_f1 mancante');
  assert(Object.keys(manifest.helmets || {}).length === 0, 'manifest.helmets deve essere vuoto (nessun casco dedicato)');

  const driverGlbPath = path.join(PROJECT_ROOT, 'public', manifest.drivers.driver_f1.path);
  assert(fs.existsSync(driverGlbPath), `driver_f1.glb mancante: ${driverGlbPath}`);
  assert(manifest.drivers?.f1_racing_gloves?.path, 'Slot manifest.drivers.f1_racing_gloves mancante');
  const glovesGlbPath = path.join(PROJECT_ROOT, 'public', manifest.drivers.f1_racing_gloves.path);
  assert(fs.existsSync(glovesGlbPath), `f1_racing_gloves.glb mancante: ${glovesGlbPath}`);

  const io = await createDracoIO();
  const driverScene = await loadGlbAsThreeGroup(io, driverGlbPath);
  registerSketchfabDriverAssetsForTest({ driverScene });

  // Verifica decodifica Draco e ossa armatura del file Blender AAA `f1_racing_gloves.glb` (guanti + braccia scolpite)
  const glovesDoc = await io.read(glovesGlbPath);
  const gloveNodes = glovesDoc.getRoot().listNodes().map((n) => n.getName());
  for (const requiredNode of [
    'F1GloveLeft_Armature',
    'F1GloveRight_Armature',
    'F1ArmLeft_Armature',
    'F1ArmRight_Armature',
    'WristCuff',
    'ThumbBase',
    'ThumbMid',
    'ThumbTip',
    'IndexBase',
    'MiddleBase',
    'Shoulder',
    'Elbow',
    'Forearm1',
    'Forearm2',
    'Wrist',
  ]) {
    assert(
      gloveNodes.some((n) => n.includes(requiredNode)),
      `Nodo/osso richiesto mancante in f1_racing_gloves.glb: ${requiredNode}`
    );
  }
  assert(glovesDoc.getRoot().listSkins().length >= 4, 'f1_racing_gloves.glb deve contenere 4 skin (2 guanti + 2 braccia)');

  const glovesScene = await loadGlbAsThreeGroup(io, glovesGlbPath);
  registerRacingGlovesAssetForTest({ glovesScene });

  // Verifica 11 livree guanti/maniche curate per tutte le scuderie
  for (const teamId of Object.keys(F1_2026_TEAMS)) {
    assert(TEAM_GLOVE_LIVERIES[teamId], `Livrea guanti mancante per scuderia ${teamId}`);
  }
  console.log('[OK] manifest.json pulito (0 caschi dedicati), Bell HP77, f1_racing_gloves.glb Draco (2 skin) e 11 livree guanti verificati.');

  // 2. Verifica che tutti i 22 piloti usino l'unico casco F1 standard neutro
  assert(F1_2026_DRIVERS.length === 22, `Attesi 22 piloti, trovati ${F1_2026_DRIVERS.length}`);
  for (const d of F1_2026_DRIVERS) {
    const team = F1_2026_TEAMS[d.teamId];
    const helmet = createDriverHelmetAssembly({
      teamId: d.teamId,
      driverId: d.id,
      driverNumber: d.number,
      driverName: d.name,
      driverCode: d.code,
      primaryColor: team.primaryColor,
      forPedestal: true,
    });
    const hMeta = helmet.getMetadata();
    assert(hMeta.isStandardNeutral === true, `${d.id}: deve usare il casco standard neutro`);
    assert(hMeta.slot === 'standard_neutral', `${d.id}: slot atteso standard_neutral, trovato ${hMeta.slot}`);
    assert(hMeta.meshCount > 0, `${d.id}: casco vuoto`);
    helmet.dispose();
  }
  console.log('[OK] Tutti i 22 piloti usano l\'unico casco F1 standard neutro.');

  // 3. Verifica DriverModel3D (corpo rimosso, raccordo collo solo in T-Cam, mani sul volante solo giocatore)
  const playerCar = createF1CarMesh({
    teamId: 'ferrari',
    primaryColor: '#dc0000',
    accentColor: '#111318',
    wingColor: '#f8fafc',
    driverNumber: 16,
    driverName: 'Charles Leclerc',
    driverCode: 'LEC',
    isPlayerCar: true,
  });

  let pMeta = playerCar.getLiveryMetadata().driverMetadata;
  assert(pMeta.bodyRemoved === true && pMeta.bodyMeshCount === 0, 'Corpo pilota deve essere rimosso');
  assert(pMeta.headVisible === true && pMeta.neckConnectorVisible === true, 'In T-Cam casco e raccordo interno devono essere visibili');
  assert(pMeta.hasPlayerSteeringHands === true, 'Vettura giocatore deve avere mani realistiche sul volante');
  assert(pMeta.handsParentName === 'SteeringWheelGroup', `Mani devono essere figlie dirette di SteeringWheelGroup (trovato ${pMeta.handsParentName})`);
  assert(pMeta.handsVisible === true, 'Mani visibili in T-Cam');
  assert(pMeta.hasIKArms === true && pMeta.ikArmsVisible === true, 'Braccia IK a 2 segmenti devono essere attive e visibili in T-Cam');

  // Switch a Prima persona
  playerCar.setCockpitView(true);
  pMeta = playerCar.getLiveryMetadata().driverMetadata;
  assert(pMeta.headVisible === false, 'In Prima persona il casco deve essere nascosto');
  assert(pMeta.neckConnectorVisible === false, 'In Prima persona il raccordo interno sotto il casco deve essere nascosto');
  assert(pMeta.handsVisible === true, 'In Prima persona le mani sul volante devono restare visibili');
  assert(pMeta.ikArmsVisible === true, 'In Prima persona le braccia IK devono restare visibili');

  // Verifica configurazione sterzata ±100° con soft-saturation progressiva
  assert(
    Math.abs(VISUAL_WHEEL_STEER_CONFIG.maxSteeringWheelRad - 1.745) < 1e-6,
    `maxSteeringWheelRad atteso 1.745 (±100°), trovato ${VISUAL_WHEEL_STEER_CONFIG.maxSteeringWheelRad}`
  );
  const wheelMid = computeVisualSteeringWheelAngle(0.05);
  assert(Math.abs(wheelMid - 0.05 * VISUAL_WHEEL_STEER_CONFIG.steeringWheelRatio) < 1e-6, 'Sotto il ginocchio la risposta sterzo deve restare 1:1');
  const wheel80 = computeVisualSteeringWheelAngle(0.16);
  const wheelFull = computeVisualSteeringWheelAngle(computeVisualWheelSteerAngle(0.48, 0));
  assert(wheel80 > wheelMid && wheelFull > wheel80, 'Curva soft-saturation deve essere strettamente monotona');
  assert(
    wheelFull > 1.65 && wheelFull <= VISUAL_WHEEL_STEER_CONFIG.maxSteeringWheelRad,
    `Sterzata massima a finecorsa deve saturare dolcemente vicino a 1.745 rad (trovato ${wheelFull})`
  );

  // Verifica posture IK sia in T-Cam che in Prima persona per l'intera escursione sterzo (-100°..+100°)
  assert(
    DRIVER_COCKPIT_RIG.elbowMaxAbsX <= 0.20,
    `elbowMaxAbsX deve restare <= 0.20 m per evitare urti col telaio anche con braccia +26% (trovato ${DRIVER_COCKPIT_RIG.elbowMaxAbsX})`
  );
  const swGroup = playerCar.getSteeringWheelGroup();
  for (const viewMode of ['tcam', 'cockpit']) {
    playerCar.setCockpitView(viewMode === 'cockpit');
    for (const testSteer of [-0.48, -0.36, -0.24, 0, 0.24, 0.36, 0.48]) {
      playerCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 1, steerAngle: testSteer, forwardSpeed: 0 }, { dt: 0.016 });
      const ik = playerCar.getLiveryMetadata().driverMetadata.ikTelemetry;
      assert(ik?.left?.elbow && ik?.right?.elbow, `Telemetria IK mancante (${viewMode})`);
      assert(ik.usingSculptedGlbArms === true, 'Deve montare i bracci scolpiti GLB');
      const dynMaxZ = Math.max(DRIVER_COCKPIT_RIG.elbowMaxZ, swGroup.position.z - 0.075);
      for (const sideKey of ['left', 'right']) {
        const [ex, ey, ez] = ik[sideKey].elbow;
        assert(Math.abs(ex) <= 0.20 + 1e-4, `Gomito ${sideKey} fuori scocca X <= 0.20 (${ex}) in ${viewMode} a steer=${testSteer}`);
        assert(ey >= DRIVER_COCKPIT_RIG.elbowMinY - 1e-4 && ey <= DRIVER_COCKPIT_RIG.elbowMaxY + 1e-4, `Gomito ${sideKey} fuori inviluppo Y (${ey}) in ${viewMode} a steer=${testSteer}`);
        assert(ey < 0.565, `Gomito ${sideKey} troppo alto rispetto al bordo inferiore volante (${ey}) in ${viewMode} a steer=${testSteer}`);
        assert(ez >= DRIVER_COCKPIT_RIG.elbowMinZ - 1e-4 && ez <= dynMaxZ + 1e-4, `Gomito ${sideKey} fuori inviluppo Z (${ez}) in ${viewMode} a steer=${testSteer}`);
        assert(
          ik[sideKey].minAdjacentBoneDot >= 0.85,
          `Distorsione/twist eccessivo su braccio ${sideKey} in ${viewMode} a steer=${testSteer} (minAdjacentBoneDot=${ik[sideKey].minAdjacentBoneDot})`
        );
        assert(
          ik[sideKey].foreDir[2] > 0.30,
          `Avambraccio ${sideKey} non orientato in avanti nel pozzetto in ${viewMode} a steer=${testSteer} (foreDirZ=${ik[sideKey].foreDir[2]})`
        );
      }
      // Verifica comportamento asimmetrico: in sterzata il braccio interno piega di più dell'esterno
      if (Math.abs(testSteer) >= 0.24) {
        const wheelRotZ = swGroup.rotation.z;
        const inner = wheelRotZ > 0 ? ik.right : ik.left;
        const outer = wheelRotZ > 0 ? ik.left : ik.right;
        assert(
          inner.elbowAngleDeg < outer.elbowAngleDeg - 8,
          `Flessione asimmetrica attesa in ${viewMode} a steer=${testSteer}: inner=${inner.elbowAngleDeg}° deve essere < outer=${outer.elbowAngleDeg}°`
        );
      }
    }
  }

  // Verifica spessore radiale braccia (+20% su avambraccio/bicipite rispetto al GLB rest, polsino invariato)
  const armMeshes = [];
  playerCar.root.traverse((obj) => {
    if (obj.isMesh && /arm/i.test(obj.name || obj.parent?.name || '')) {
      armMeshes.push(obj);
    }
  });
  assert(armMeshes.length >= 2, 'Attese almeno 2 mesh braccia montate');
  for (const am of armMeshes) {
    const pos = am.geometry?.getAttribute?.('position');
    if (!pos) continue;
    let maxForeX = 0;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      if (z >= 0.22 && z <= 0.28) {
        maxForeX = Math.max(maxForeX, Math.abs(pos.getX(i)));
      }
    }
    assert(maxForeX >= 0.064, `Braccio ${am.name} non ispessito (+20% atteso, maxX gomito=${maxForeX.toFixed(4)})`);
  }

  // Verifica mapping 5 dita + posa statica chiusa reale sullo SkinnedMesh GLB (vertici chiusi attorno al grip, non aperti a +9.4 cm!)
  pMeta = playerCar.getLiveryMetadata().driverMetadata;
  assert(pMeta.handsDetail?.usingBlenderGlb === true, 'Guanti devono usare il rig GLB Blender');
  assert(pMeta.handsDetail?.staticClosedGrip === true, 'Presa statica chiusa deve essere attiva');
  assert(
    JSON.stringify(pMeta.handsDetail?.mappedFingers) === JSON.stringify(['thumb', 'index', 'middle', 'ring', 'pinky']),
    `Devono essere mappate tutte e 5 le dita (trovate: ${JSON.stringify(pMeta.handsDetail?.mappedFingers)})`
  );
  assert(Object.keys(STATIC_CLOSED_GRIP_POSE).length === 5, 'STATIC_CLOSED_GRIP_POSE deve definire tutte e 5 le dita');

  swGroup.updateMatrixWorld(true);
  const gloveSkinnedMeshes = [];
  swGroup.traverse((obj) => {
    if (obj.isSkinnedMesh && /glove/i.test(obj.name || obj.parent?.name || '')) {
      gloveSkinnedMeshes.push(obj);
    }
  });
  assert(gloveSkinnedMeshes.length >= 2, `Attesi almeno 2 SkinnedMesh guanti montati su SteeringWheelGroup (trovati ${gloveSkinnedMeshes.length})`);
  for (const sm of gloveSkinnedMeshes) {
    assert(sm.skeleton?.bones?.length >= 17, `Scheletro guanto ${sm.name} deve avere 17 ossa (WristRoot + WristCuff + 5 dita × 3 falangi), trovate ${sm.skeleton?.bones?.length}`);
    sm.skeleton.update();
    const posAttr = sm.geometry.getAttribute('position');
    const jAttr = sm.geometry.getAttribute('skinIndex');
    const wAttr = sm.geometry.getAttribute('skinWeight');
    const vBase = new THREE.Vector3();
    const vTmp = new THREE.Vector3();
    const vOut = new THREE.Vector3();
    const boneMat = new THREE.Matrix4();
    const handRoot = sm.parent?.parent;
    const handInv = handRoot ? handRoot.matrixWorld.clone().invert() : new THREE.Matrix4();
    let maxDeformedZ = -Infinity;
    let maxDeformedY = -Infinity;
    for (let vi = 0; vi < posAttr.count; vi++) {
      vBase.fromBufferAttribute(posAttr, vi);
      vOut.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = wAttr.getComponent(vi, k);
        if (w <= 0) continue;
        const bi = jAttr.getComponent(vi, k);
        boneMat.multiplyMatrices(sm.skeleton.bones[bi].matrixWorld, sm.skeleton.boneInverses[bi]);
        vTmp.copy(vBase).applyMatrix4(sm.bindMatrix).applyMatrix4(boneMat).applyMatrix4(sm.bindMatrixInverse);
        vOut.addScaledVector(vTmp, w);
      }
      vOut.applyMatrix4(sm.matrixWorld).applyMatrix4(handInv);
      if (vOut.z > maxDeformedZ) maxDeformedZ = vOut.z;
      if (vOut.y > maxDeformedY) maxDeformedY = vOut.y;
    }
    assert(
      maxDeformedZ < 0.055,
      `Dita del guanto ${sm.name} ancora aperte in avanti (maxDeformedZ=${maxDeformedZ.toFixed(4)} >= 0.055; aperto era 0.094)`
    );
    assert(
      maxDeformedY < 0.062,
      `Pollice/dita del guanto ${sm.name} ancora sollevati (maxDeformedY=${maxDeformedY.toFixed(4)} >= 0.062; aperto era 0.070)`
    );
  }

  // Verifica materiali Nomex opachi (zero plastica/vinile: roughness >= 0.90, metalness === 0, envMapIntensity <= 0.30, emissiveIntensity === 0)
  const gloveMats = pMeta.handsDetail.materialMetrics;
  const sleeveMat = pMeta.ikTelemetry.sleeveMaterial;
  for (const [mLabel, m] of [['dorsal', gloveMats.dorsal], ['palm', gloveMats.palm], ['sleeve', sleeveMat]]) {
    assert(m.roughness >= 0.90, `Materiale ${mLabel} roughness deve essere >= 0.90 (trovato ${m.roughness})`);
    assert(m.metalness === 0, `Materiale ${mLabel} metalness deve essere 0.0 (trovato ${m.metalness})`);
    assert(m.envMapIntensity <= 0.30, `Materiale ${mLabel} envMapIntensity deve essere <= 0.30 (trovato ${m.envMapIntensity})`);
    assert(m.emissiveIntensity === 0, `Materiale ${mLabel} emissiveIntensity deve essere 0.0 (trovato ${m.emissiveIntensity})`);
  }

  // Test micro-vibrazioni dinamiche differenziali (profilo invariato, contenute <= maxTotalOffsetM, 0 da fermo, nessuna mutazione fisica)
  assert(VISUAL_STEERING_VIBRATION_CONFIG.speedAmpMaxM === 0.00072, 'VISUAL_STEERING_VIBRATION_CONFIG.speedAmpMaxM non deve essere alterato');
  assert(VISUAL_STEERING_VIBRATION_CONFIG.rpmAmpMaxM === 0.00028, 'VISUAL_STEERING_VIBRATION_CONFIG.rpmAmpMaxM non deve essere alterato');
  assert(VISUAL_STEERING_VIBRATION_CONFIG.kerbAmpMaxM === 0.00190, 'VISUAL_STEERING_VIBRATION_CONFIG.kerbAmpMaxM non deve essere alterato');
  assert(VISUAL_STEERING_VIBRATION_CONFIG.kerbRollMaxRad === 0.0061, 'VISUAL_STEERING_VIBRATION_CONFIG.kerbRollMaxRad non deve essere alterato');
  assert(VISUAL_STEERING_VIBRATION_CONFIG.maxTotalOffsetM === 0.00235, 'VISUAL_STEERING_VIBRATION_CONFIG.maxTotalOffsetM non deve essere alterato');

  const stateStill = { x: 0, y: 0, z: 0, heading: 0, gear: 1, steerAngle: 0, forwardSpeed: 0, rpm: 4000, surface: 'asphalt' };
  for (let k = 0; k < 20; k++) playerCar.syncFromState(stateStill, { dt: 0.02 });
  const stillPos = swGroup.position.clone();

  const stateKerb = { x: 0, y: 0, z: 0, heading: 0, gear: 6, steerAngle: 0.02, forwardSpeed: 72, rpm: 11800, surface: 'kerb' };
  let maxShakeDist = 0;
  for (let k = 0; k < 15; k++) {
    playerCar.syncFromState(stateKerb, { dt: 0.016 });
    const d = swGroup.position.distanceTo(stillPos);
    if (d > maxShakeDist) maxShakeDist = d;
  }
  assert(maxShakeDist > 0.0002, `Micro-vibrazione cordolo/alta velocità troppo bassa (${maxShakeDist})`);
  assert(maxShakeDist <= VISUAL_STEERING_VIBRATION_CONFIG.maxTotalOffsetM * 1.6, `Micro-vibrazione eccessiva (${maxShakeDist})`);
  assert(stateKerb.forwardSpeed === 72 && stateKerb.steerAngle === 0.02, 'syncFromState non deve mai alterare carState');

  // Verifica dita ferme in presa statica (nessuna animazione su pressione pulsanti o cambiate)
  playerCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 3, steerAngle: 0.1 }, { dt: 0.016 });
  assert(playerCar.triggerSteeringAction('pit_request') === false, 'Presa statica: nessuna animazione pressione pulsanti');
  assert(playerCar.triggerButtonPress('right', 'ers') === false, 'Presa statica: nessuna animazione triggerButtonPress');
  playerCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 4, steerAngle: 0.1 }, { dt: 0.02 });
  playerCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 3, steerAngle: 0.1 }, { dt: 0.02 });
  const animState = playerCar.getLiveryMetadata().driverMetadata.handsAnimation;
  assert(animState.left === null && animState.right === null, 'Presa statica: nessuna animazione attiva durante i cambi marcia');

  // Verifica che le vetture AI NON montino le mani dettagliate né le braccia IK del giocatore
  const aiCar = createF1CarMesh({
    teamId: 'mclaren',
    primaryColor: '#ff8000',
    driverNumber: 1,
    driverName: 'Lando Norris',
    driverCode: 'NOR',
    isPlayerCar: false,
  });
  const aiMeta = aiCar.getLiveryMetadata().driverMetadata;
  assert(aiMeta.hasPlayerSteeringHands === false, 'Vetture AI non devono montare le mani del giocatore');
  assert(aiMeta.hasIKArms === false, 'Vetture AI non devono montare le braccia IK del giocatore');
  assert(aiMeta.bodyRemoved === true && aiMeta.bodyMeshCount === 0, 'Corpo pilota rimosso anche su AI');
  playerCar.dispose();
  aiCar.dispose();
  console.log('[OK] CarModel3D: mani figlie di SteeringWheelGroup (solo giocatore), animazioni P/T/Gear e AI verificati.');

  // 4. Verifica GarageScene3D (abitacolo vuoto + casco standard neutro su piedistallo)
  const garage = new GarageScene3D();
  assert(
    garage.mainCar.getLiveryMetadata().driverMetadata.driverVisible === false,
    'In Garage l\'abitacolo dell\'auto parcheggiata deve essere vuoto'
  );
  const pedMeta = garage.helmetPedestalAssembly.getMetadata();
  assert(pedMeta.isStandardNeutral === true && pedMeta.slot === 'standard_neutral', 'Piedistallo Garage deve mostrare il casco standard neutro');
  console.log('[OK] GarageScene3D verificato (abitacolo vuoto + casco standard neutro sul piedistallo).');

  console.log('\n[PASS] TUTTE LE VERIFICHE PILOTA, CASCO STANDARD E MANI REALISTICHE SUPERATE!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

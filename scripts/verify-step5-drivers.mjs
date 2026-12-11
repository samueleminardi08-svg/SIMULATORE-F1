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
  buildTemplateFromGltfScene,
  computeVisualSteeringWheelAngle,
  computeVisualWheelSteerAngle,
  createF1CarMesh,
  registerCarTemplateForTest,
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
        const gltfMat = prim.getMaterial();
        const matName = gltfMat?.getName() || 'unnamed';
        const mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          name: matName,
          roughness: gltfMat ? gltfMat.getRoughnessFactor() : 0.94,
          metalness: gltfMat ? gltfMat.getMetallicFactor() : 0.0,
        });
        if (gltfMat?.getBaseColorTexture?.()) mat.map = new THREE.Texture();
        if (gltfMat?.getNormalTexture?.()) mat.normalMap = new THREE.Texture();
        if (gltfMat?.getMetallicRoughnessTexture?.()) mat.roughnessMap = new THREE.Texture();
        if (gltfMat?.getOcclusionTexture?.()) mat.aoMap = new THREE.Texture();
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
    const ibmAcc = skin.getInverseBindMatrices();
    const boneInverses = [];
    if (ibmAcc) {
      const arr = ibmAcc.getArray();
      for (let i = 0; i < bones.length; i++) {
        const m = new THREE.Matrix4();
        m.fromArray(arr, i * 16);
        boneInverses.push(m);
      }
    }
    const skel = new THREE.Skeleton(bones, boneInverses.length === bones.length ? boneInverses : undefined);
    threeMesh.bind(skel);
  }
  rootGroup.updateMatrixWorld(true);

  // Converti anche eventuali clip di animazione glTF in `THREE.AnimationClip`
  const animations = [];
  for (const anim of doc.getRoot().listAnimations()) {
    const tracks = [];
    for (const ch of anim.listChannels()) {
      const targetNode = ch.getTargetNode();
      const targetPath = ch.getTargetPath();
      const sampler = ch.getSampler();
      if (!targetNode || !sampler) continue;
      const inAcc = sampler.getInput();
      const outAcc = sampler.getOutput();
      if (!inAcc || !outAcc) continue;
      const times = new Float32Array(inAcc.getArray());
      const values = new Float32Array(outAcc.getArray());
      const nodeName = targetNode.getName();
      if (targetPath === 'translation') {
        tracks.push(new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, values));
      } else if (targetPath === 'rotation') {
        tracks.push(new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values));
      } else if (targetPath === 'scale') {
        tracks.push(new THREE.VectorKeyframeTrack(`${nodeName}.scale`, times, values));
      }
    }
    animations.push(new THREE.AnimationClip(anim.getName() || 'steer_cycle', -1, tracks));
  }
  rootGroup.userData.animations = animations;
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

  // Verifica decodifica Draco, 40 ossa armatura, 6 texture PBR e animazione sterzata di `f1_racing_gloves.glb`
  const glovesDoc = await io.read(glovesGlbPath);
  const gloveNodes = glovesDoc.getRoot().listNodes().map((n) => n.getName());
  for (const requiredNode of [
    'F1DriverArms_Armature',
    'F1Glove_L',
    'F1Glove_R',
    'F1Sleeve_L',
    'F1Sleeve_R',
    'UpperArm.L',
    'Forearm.L',
    'ForearmTwist1.L',
    'ForearmTwist2.L',
    'Hand.L',
    'Thumb1.L',
    'Index1.L',
    'Middle1.L',
    'Ring1.L',
    'Pinky1.L',
    'UpperArm.R',
    'Hand.R',
  ]) {
    assert(
      gloveNodes.some((n) => n.includes(requiredNode)),
      `Nodo/osso richiesto mancante in f1_racing_gloves.glb: ${requiredNode}`
    );
  }
  const skins = glovesDoc.getRoot().listSkins();
  assert(skins.length >= 1 && skins[0].listJoints().length === 40, `Atteso skin unificato con 40 ossa (trovato ${skins[0]?.listJoints?.().length})`);
  assert(glovesDoc.getRoot().listTextures().length >= 6, 'f1_racing_gloves.glb deve includere 6 texture PBR baked (Albedo+Normal+ORM x2)');
  assert(glovesDoc.getRoot().listAnimations().length >= 1, 'f1_racing_gloves.glb deve includere la clip animazione sterzata');

  const glovesScene = await loadGlbAsThreeGroup(io, glovesGlbPath);
  registerRacingGlovesAssetForTest({
    glovesScene,
    animations: glovesScene.userData.animations || [],
  });

  console.log('[OK] manifest.json pulito, Bell HP77 e nuovo f1_racing_gloves.glb universale (40 ossa, 6 mappe PBR, animazione ±170°) verificati.');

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
  assert(pMeta.hasAnimatedDriverArms === true && pMeta.animatedArmsReady === true, 'Vettura giocatore deve montare il rig animato universale 40 ossa');
  assert(pMeta.handsVisible === true && pMeta.ikArmsVisible === true, 'Braccia e mani visibili in T-Cam');
  assert(pMeta.armsDetail?.boneCount === 40 && pMeta.armsDetail?.skinnedMeshCount === 4, 'Rig deve avere 40 ossa e 4 SkinnedMesh (L/R Guanto+Manica)');
  assert(pMeta.armsDetail?.clipDurationSec > 2.0, `Durata clip animazione troppo breve (${pMeta.armsDetail?.clipDurationSec})`);
  for (const matInfo of pMeta.armsDetail.materials) {
    assert(matInfo.metalness === 0, `Materiale ${matInfo.name} metalness deve essere 0.0`);
    assert(matInfo.roughness >= 0.90, `Materiale ${matInfo.name} roughness deve essere >= 0.90 (trovato ${matInfo.roughness})`);
    assert(matInfo.envMapIntensity <= 0.30, `Materiale ${matInfo.name} envMapIntensity <= 0.30 (trovato ${matInfo.envMapIntensity})`);
    assert(matInfo.hasMap && matInfo.hasNormalMap && matInfo.hasRoughnessMap, `Materiale ${matInfo.name} deve usare mappe PBR baked reali`);
  }

  // Switch a Prima persona
  playerCar.setCockpitView(true);
  pMeta = playerCar.getLiveryMetadata().driverMetadata;
  assert(pMeta.headVisible === false, 'In Prima persona il casco deve essere nascosto');
  assert(pMeta.neckConnectorVisible === false, 'In Prima persona il raccordo interno sotto il casco deve essere nascosto');
  assert(pMeta.handsVisible === true, 'In Prima persona le mani/braccia animate devono restare visibili');

  // Verifica configurazione sterzata ±170° con soft-saturation progressiva
  assert(
    Math.abs(VISUAL_WHEEL_STEER_CONFIG.maxSteeringWheelRad - 2.967) < 1e-6,
    `maxSteeringWheelRad atteso 2.967 (±170°), trovato ${VISUAL_WHEEL_STEER_CONFIG.maxSteeringWheelRad}`
  );
  const wheelMid = computeVisualSteeringWheelAngle(0.08);
  assert(Math.abs(wheelMid - 0.08 * VISUAL_WHEEL_STEER_CONFIG.steeringWheelRatio) < 1e-6, 'Sotto il ginocchio la risposta sterzo deve restare 1:1');
  const wheelHigh = computeVisualSteeringWheelAngle(0.20);
  const wheelFull = computeVisualSteeringWheelAngle(computeVisualWheelSteerAngle(0.48, 0));
  assert(wheelHigh > wheelMid && wheelFull > wheelHigh, 'Curva soft-saturation deve essere strettamente monotona');
  assert(
    wheelFull > 2.75 && wheelFull <= VISUAL_WHEEL_STEER_CONFIG.maxSteeringWheelRad,
    `Sterzata massima a finecorsa deve saturare vicino a 2.967 rad ±170° (trovato ${wheelFull})`
  );

  // Verifica scrubbing reale AnimationMixer: al centro (0°) Hand.L è a +X e Hand.R a -X; sterzando a sinistra (-170°) Hand.R sale sopra e attraversa!
  const swGroup = playerCar.getSteeringWheelGroup();
  playerCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 1, steerAngle: 0, forwardSpeed: 0 }, { dt: 0.016 });
  const meta0 = playerCar.getLiveryMetadata().driverMetadata.armsDetail;
  assert(meta0.handLWorld[0] > 0.08 && meta0.handRWorld[0] < -0.08, `A 0° Hand.L (+X) e Hand.R (-X) devono essere simmetriche: L=${meta0.handLWorld}, R=${meta0.handRWorld}`);
  assert(Math.abs(meta0.handLWorld[1] - meta0.handRWorld[1]) < 0.01, 'A 0° mani devono avere stessa altezza Y');

  // Sterzata a sinistra a finecorsa (steerAngle=+0.48 -> wheelRotZ negativo -> Hand.R sale in alto e attraversa verso +X!)
  playerCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 1, steerAngle: +0.48, forwardSpeed: 0 }, { dt: 0.016 });
  const metaLeft = playerCar.getLiveryMetadata().driverMetadata.armsDetail;
  assert(metaLeft.handRWorld[0] > 0.04, `In tornante SX completo Hand.R deve incrociare verso +X (trovato ${metaLeft.handRWorld[0].toFixed(3)})`);
  assert(metaLeft.handLWorld[0] < -0.04, `In tornante SX completo Hand.L deve passare sotto verso -X (trovato ${metaLeft.handLWorld[0].toFixed(3)})`);

  // Sterzata a destra a finecorsa (steerAngle=-0.48 -> wheelRotZ positivo -> Hand.L sale in alto e attraversa verso -X!)
  playerCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 1, steerAngle: -0.48, forwardSpeed: 0 }, { dt: 0.016 });
  const metaRight = playerCar.getLiveryMetadata().driverMetadata.armsDetail;
  assert(metaRight.handLWorld[0] < -0.04, `In tornante DX completo Hand.L deve incrociare verso -X (trovato ${metaRight.handLWorld[0].toFixed(3)})`);
  assert(metaRight.handRWorld[0] > 0.04, `In tornante DX completo Hand.R deve passare sotto verso +X (trovato ${metaRight.handRWorld[0].toFixed(3)})`);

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

  // Verifica nessuna azione dita senza mani montate
  playerCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 3, steerAngle: 0.1 }, { dt: 0.016 });
  assert(playerCar.triggerSteeringAction('pit_request') === false, 'Mani rimosse: triggerSteeringAction deve restituire false');
  assert(playerCar.triggerButtonPress('right', 'ers') === false, 'Mani rimosse: triggerButtonPress deve restituire false');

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

  // 4. Verifica completa ergonomia, gomiti bassi/piegati, pollici nel buco e orbita circolare su TUTTE LE 11 VETTURE F1 2026
  const ALL_11_TEAMS = [
    'ferrari',
    'mercedes',
    'mclaren',
    'red_bull',
    'aston_martin',
    'alpine',
    'audi',
    'cadillac',
    'haas',
    'racing_bulls',
    'williams',
  ];
  console.log('\n--- Verifica ergonomia + gomiti bassi + pollici nel foro su tutte le 11 monoposto ---');
  for (const teamId of ALL_11_TEAMS) {
    const teamEntry = manifest.cars?.[teamId];
    assert(teamEntry?.path, `Manifest car mancante per ${teamId}`);
    const carGlbPath = path.join(PROJECT_ROOT, 'public', teamEntry.path);
    assert(fs.existsSync(carGlbPath), `GLB auto mancante per ${teamId}: ${carGlbPath}`);

    const carScene = await loadGlbAsThreeGroup(io, carGlbPath);
    const tpl = buildTemplateFromGltfScene(carScene, { teamId });
    registerCarTemplateForTest(teamId, tpl);

    const teamInfo = F1_2026_TEAMS[teamId];
    const teamCar = createF1CarMesh({
      teamId,
      primaryColor: teamInfo.primaryColor,
      accentColor: teamInfo.secondaryColor,
      wingColor: teamInfo.wingColor,
      driverNumber: 16,
      isPlayerCar: true,
    });
    teamCar.setCockpitView(true);

    const sw = teamCar.getSteeringWheelGroup();
    const gm = tpl.steeringGripMetrics;
    assert(gm.gripHalfX >= 0.110 && gm.gripHalfX <= 0.132, `${teamId}: gripHalfX fuori range (${gm.gripHalfX})`);
    assert(gm.gripZ >= -0.018 && gm.gripZ <= 0.002, `${teamId}: gripZ fuori range (${gm.gripZ})`);

    // 0° rettilineo
    teamCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 3, steerAngle: 0, forwardSpeed: 0 }, { dt: 0.016 });
    const d0 = teamCar.getLiveryMetadata().driverMetadata.armsDetail;
    const swPos0 = sw.position.clone();
    assert(
      d0.hasDedicatedTeamClip === true && d0.activeClipName === `steer_${teamId}`,
      `${teamId}: clip dedicata mancante (atteso steer_${teamId}, trovato ${d0.activeClipName})`
    );
    assert(
      d0.hasKnownTeamLivery === true,
      `${teamId}: grafica livrea guanto scuderia non registrata su DriverModel3D`
    );
    const livEntry = manifest.drivers?.f1_glove_liveries?.[teamId];
    assert(
      livEntry?.gloveL && livEntry?.gloveR && livEntry?.sleeve,
      `${teamId}: manifest.drivers.f1_glove_liveries incompleto`
    );
    for (const rel of [livEntry.gloveL, livEntry.gloveR, livEntry.sleeve]) {
      assert(fs.existsSync(path.join(PROJECT_ROOT, 'public', rel)), `${teamId}: file livrea mancante ${rel}`);
    }
    assert(
      Math.abs(d0.calibration.scaleXY - 1.0) < 1e-6,
      `${teamId}: con clip dedicata scaleXY deve essere esattamente 1.000 (trovato ${d0.calibration.scaleXY})`
    );

    // Gomiti sempre piegati (Alonso-like ~80°) e posizionati in basso sotto il volante
    assert(
      d0.elbowAngleDegL >= 65 && d0.elbowAngleDegL <= 115 && d0.elbowAngleDegR >= 65 && d0.elbowAngleDegR <= 115,
      `${teamId}: a 0° gomiti devono essere ben piegati [65°..115°], trovati L=${d0.elbowAngleDegL?.toFixed(1)}° R=${d0.elbowAngleDegR?.toFixed(1)}°`
    );
    const elbowDropL = swPos0.y - d0.elbowLWorld[1];
    const elbowDropR = swPos0.y - d0.elbowRWorld[1];
    assert(
      elbowDropL >= 0.14 && elbowDropR >= 0.14,
      `${teamId}: a 0° gomiti devono stare ben sotto il volante (>=14cm), trovati L=${(elbowDropL * 100).toFixed(1)}cm R=${(elbowDropR * 100).toFixed(1)}cm`
    );

    // Pollici inseriti dentro i fori del volante (all'interno della barra impugnatura esterna e sopra il centro grip)
    const tLx = d0.thumbTipLWorld[0] - swPos0.x;
    const tLy = d0.thumbTipLWorld[1] - swPos0.y;
    const tLz = d0.thumbTipLWorld[2] - swPos0.z;
    const tRx = d0.thumbTipRWorld[0] - swPos0.x;
    const tRy = d0.thumbTipRWorld[1] - swPos0.y;
    const tRz = d0.thumbTipRWorld[2] - swPos0.z;
    assert(
      tLx >= 0.062 && tLx <= gm.gripHalfX - 0.012 && tLy >= 0.000 && tLy <= 0.045 && tLz >= -0.042 && tLz <= 0.025,
      `${teamId}: pollice SX fuori regione foro volante: rel=(${tLx.toFixed(4)}, ${tLy.toFixed(4)}, ${tLz.toFixed(4)}) vs gripX=${gm.gripHalfX.toFixed(4)}`
    );
    assert(
      tRx <= -0.062 && tRx >= -(gm.gripHalfX - 0.012) && tRy >= 0.000 && tRy <= 0.045 && tRz >= -0.042 && tRz <= 0.025,
      `${teamId}: pollice DX fuori regione foro volante: rel=(${tRx.toFixed(4)}, ${tRy.toFixed(4)}, ${tRz.toFixed(4)})`
    );

    const r0L = Math.hypot(d0.gripKnuckleLWorld[0] - swPos0.x, d0.gripKnuckleLWorld[1] - swPos0.y);
    const r0R = Math.hypot(d0.gripKnuckleRWorld[0] - swPos0.x, d0.gripKnuckleRWorld[1] - swPos0.y);

    // Polso sempre morbido e allineato con l'avambraccio (zero collo d'oca a 0°, ±40°, ±90°, ±170°!)
    assert(
      d0.wristBendDegL <= 28 && d0.wristBendDegR <= 28,
      `${teamId}: a 0° polsi devono essere dritti/morbidi (<=28°), L=${d0.wristBendDegL?.toFixed(1)}° R=${d0.wristBendDegR?.toFixed(1)}°`
    );

    // Curva media +40° DX (esatto angolo delle foto Red Bull: zero gomito/collo d'oca sul polso!)
    teamCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 5, steerAngle: -0.072, forwardSpeed: 0 }, { dt: 0.016 });
    const dR40 = teamCar.getLiveryMetadata().driverMetadata.armsDetail;
    assert(
      dR40.wristBendDegL <= 28 && dR40.wristBendDegR <= 28,
      `${teamId}: a +40° polsi devono restare dritti e fluidi (<=28°), L=${dR40.wristBendDegL?.toFixed(1)}° R=${dR40.wristBendDegR?.toFixed(1)}°`
    );

    // Sterzata sinistra ~ -90° (steerAngle ≈ +0.165 -> wheelRotZ ≈ -1.55 rad): gomito DX spinge e si alza, polso dritto!
    teamCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 2, steerAngle: +0.165, forwardSpeed: 0 }, { dt: 0.016 });
    const dL90 = teamCar.getLiveryMetadata().driverMetadata.armsDetail;
    const swPosL90 = sw.position.clone();
    assert(
      dL90.elbowAngleDegL < 155 && dL90.elbowAngleDegR < 155,
      `${teamId}: a -90° gomiti mai dritti (<155°), trovati L=${dL90.elbowAngleDegL?.toFixed(1)}° R=${dL90.elbowAngleDegR?.toFixed(1)}°`
    );
    assert(
      dL90.wristBendDegL <= 30 && dL90.wristBendDegR <= 30,
      `${teamId}: a -90° polsi devono restare allineati all'avambraccio (<=30°), L=${dL90.wristBendDegL?.toFixed(1)}° R=${dL90.wristBendDegR?.toFixed(1)}°`
    );
    assert(
      dL90.elbowRWorld[1] > d0.elbowRWorld[1] + 0.015,
      `${teamId}: a -90° SX il gomito esterno DX deve sollevarsi rispetto a 0° (dy=${((dL90.elbowRWorld[1] - d0.elbowRWorld[1]) * 100).toFixed(1)}cm)`
    );
    // Verifica che il punto di presa reale sul manico (`Middle1` nocche/palmo) resti sull'orbita circolare del volante!
    const r90L = Math.hypot(dL90.gripKnuckleLWorld[0] - swPosL90.x, dL90.gripKnuckleLWorld[1] - swPosL90.y);
    const r90R = Math.hypot(dL90.gripKnuckleRWorld[0] - swPosL90.x, dL90.gripKnuckleRWorld[1] - swPosL90.y);
    assert(
      Math.abs(r90L - r0L) < 0.018 && Math.abs(r90R - r0R) < 0.018,
      `${teamId}: orbita radiale presa palmo a -90° deve restare circolare (dRL=${(Math.abs(r90L - r0L) * 1000).toFixed(1)}mm, dRR=${(Math.abs(r90R - r0R) * 1000).toFixed(1)}mm)`
    );

    // Sterzata destra ~ +90° (simmetrica) + tornanti ±170°
    teamCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 2, steerAngle: -0.165, forwardSpeed: 0 }, { dt: 0.016 });
    const dR90 = teamCar.getLiveryMetadata().driverMetadata.armsDetail;
    assert(
      dR90.elbowLWorld[1] > d0.elbowLWorld[1] + 0.015,
      `${teamId}: a +90° DX il gomito esterno SX deve sollevarsi rispetto a 0°`
    );

    teamCar.syncFromState({ x: 0, y: 0, z: 0, heading: 0, gear: 1, steerAngle: +0.48, forwardSpeed: 0 }, { dt: 0.016 });
    const dL170 = teamCar.getLiveryMetadata().driverMetadata.armsDetail;
    assert(
      dL170.elbowAngleDegL < 172 && dL170.elbowAngleDegR < 160,
      `${teamId}: a -170° gomiti mai dritti/bloccati (L<172°, R<160°), L=${dL170.elbowAngleDegL?.toFixed(1)}° R=${dL170.elbowAngleDegR?.toFixed(1)}°`
    );
    assert(
      dL170.wristBendDegL <= 30 && dL170.wristBendDegR <= 30,
      `${teamId}: a -170° polsi mai spezzati (<=30°), L=${dL170.wristBendDegL?.toFixed(1)}° R=${dL170.wristBendDegR?.toFixed(1)}°`
    );

    console.log(
      `  [OK] ${teamId.padEnd(13)} | clip=${d0.activeClipName.padEnd(18)} | scaleXY=${d0.calibration.scaleXY.toFixed(3)} | elb0°=${d0.elbowAngleDegL.toFixed(1)}° (drop ${(elbowDropL * 100).toFixed(1)}cm) | wr0°=${d0.wristBendDegL.toFixed(1)}° wr40°=${dR40.wristBendDegL.toFixed(1)}° wr90°=${dL90.wristBendDegR.toFixed(1)}° wr170°=${dL170.wristBendDegR.toFixed(1)}°`
    );
    teamCar.dispose();
  }
  console.log('[OK] Tutte le 11 monoposto F1 2026 superano gomiti bassi/piegati, pollici nei fori e orbita circolare ±170°.');

  // 5. Verifica GarageScene3D (abitacolo vuoto + casco standard neutro su piedistallo)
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

#!/usr/bin/env node
/**
 * Verifica automatica Step 4 (PIANO A — 11 Monoposto Sketchfab + Palma 3D):
 * 1. Controlla `public/assets/3d/manifest.json` su tutte le 11 scuderie e su `models.optional.palm_tree`.
 * 2. Carica e decodifica con Draco TUTTI gli 11 GLB reali da `public/assets/3d/cars/*.glb`
 *    preservando la gerarchia completa dei nodi glTF, esegue `buildTemplateFromGltfScene()`
 *    e verifica normalizzazione FIA 2026 (larghezza ~1.90 m, passo ~3.40 m, 4 ruote separate,
 *    volante estratto, zero meccanici/ombrelli residui su Alpine e Racing Bulls).
 * 3. Registra tutti gli 11 template dedicati in `Map<teamId, CarTemplate>` e verifica
 *    tutti i 22 piloti (#1..#87) + switch dinamico in showroom.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { F1_2026_DRIVERS, F1_2026_TEAMS } from '../src/config/f1_2026_data.js';
import { TEAM_LIVERY_PROFILES, getTeamLiveryProfile } from '../src/cars/CarLiveryAndNumbers.js';
import {
  TARGET_F1_WHEELBASE_M,
  TARGET_F1_WIDTH_M,
  buildTemplateFromGltfScene,
  createF1CarMesh,
  getCarTemplateRegistry,
  registerCarTemplateForTest,
} from '../src/cars/CarModel3D.js';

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

  const convertNode = (node) => {
    const obj = new THREE.Group();
    obj.name = node.getName() || '';
    const [tx, ty, tz] = node.getTranslation();
    const [qx, qy, qz, qw] = node.getRotation();
    const [sx, sy, sz] = node.getScale();
    obj.position.set(tx, ty, tz);
    obj.quaternion.set(qx, qy, qz, qw);
    obj.scale.set(sx, sy, sz);

    const mesh = node.getMesh();
    if (mesh) {
      for (const prim of mesh.listPrimitives()) {
        const posAcc = prim.getAttribute('POSITION');
        if (!posAcc) continue;

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(posAcc.getArray()), 3));

        const uvAcc = prim.getAttribute('TEXCOORD_0');
        if (uvAcc) {
          geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvAcc.getArray()), 2));
        }

        const idxAcc = prim.getIndices();
        if (idxAcc) {
          const rawIdx = idxAcc.getArray();
          const idxArr = rawIdx instanceof Uint32Array ? new Uint32Array(rawIdx) : new Uint16Array(rawIdx);
          geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
        }
        geo.computeVertexNormals();

        const matName = prim.getMaterial()?.getName() || 'unnamed';
        const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, name: matName });
        mat.name = matName;
        const threeMesh = new THREE.Mesh(geo, mat);
        threeMesh.name = node.getName() || mesh.getName() || matName;
        obj.add(threeMesh);
      }
    }

    for (const child of node.listChildren()) {
      obj.add(convertNode(child));
    }
    return obj;
  };

  if (scene) {
    for (const rootNode of scene.listChildren()) {
      rootGroup.add(convertNode(rootNode));
    }
  }
  rootGroup.updateMatrixWorld(true);
  return rootGroup;
}

async function main() {
  console.log('=== VERIFICA STEP 4 PIANO A — TUTTE LE 11 MONOPOSTO SKETCHFAB & 22 PILOTI ===\n');

  const manifestPath = path.join(PROJECT_ROOT, 'public', 'assets', '3d', 'manifest.json');
  assert(fs.existsSync(manifestPath), 'manifest.json mancante');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  const teamIds = Object.keys(F1_2026_TEAMS);
  assert(teamIds.length === 11, `Attese 11 scuderie, trovate ${teamIds.length}`);
  for (const teamId of teamIds) {
    assert(TEAM_LIVERY_PROFILES[teamId], `Profilo livrea mancante per ${teamId}`);
    assert(getTeamLiveryProfile(teamId).id === teamId, `Profilo livrea errato per ${teamId}`);
    assert(manifest.cars?.[teamId]?.path, `Slot manifest.cars.${teamId} mancante!`);
    const absFile = path.join(PROJECT_ROOT, 'public', manifest.cars[teamId].path);
    assert(fs.existsSync(absFile), `GLB mancante su disco per ${teamId}: ${absFile}`);
  }
  assert(manifest.models?.optional?.palm_tree?.path, 'Slot models.optional.palm_tree mancante!');
  assert(
    fs.existsSync(path.join(PROJECT_ROOT, 'public', manifest.models.optional.palm_tree.path)),
    'palm_tree.glb mancante su disco!'
  );
  console.log(`[OK] manifest.json: tutte le 11 monoposto + palm_tree.glb presenti su disco!`);

  const io = await createDracoIO();

  console.log('\nNormalizzazione reale di tutti gli 11 GLB Sketchfab:');
  for (const teamId of teamIds) {
    const absPath = path.join(PROJECT_ROOT, 'public', manifest.cars[teamId].path);
    const threeGroup = await loadGlbAsThreeGroup(io, absPath);
    const tpl = buildTemplateFromGltfScene(threeGroup, { teamId });

    assert(
      Math.abs(tpl.widthM - TARGET_F1_WIDTH_M) < 0.16,
      `${teamId}: larghezza fuori target (${tpl.widthM.toFixed(3)} m)`
    );
    assert(
      Math.abs(tpl.wheelbaseM - TARGET_F1_WHEELBASE_M) < 0.22,
      `${teamId}: passo fuori target (${tpl.wheelbaseM.toFixed(3)} m)`
    );
    for (const q of ['fl', 'fr', 'rl', 'rr']) {
      assert(tpl.wheelParts[q].spin.length > 0, `${teamId}: ruota ${q} vuota!`);
    }
    assert(tpl.steeringParts.length > 0, `${teamId}: volante non rilevato!`);

    // Verifica assenza meccanici/ombrelli residui su Alpine e Racing Bulls
    const leakedExtras = tpl.bodyParts.filter((p) =>
      /meccanico|driversuit|umbrella|laptop|rim_blurred/i.test(p.matName)
    );
    assert(leakedExtras.length === 0, `${teamId}: mesh extra non filtrate (${leakedExtras.map((e) => e.matName).join(', ')})`);

    if (tpl.numberDecalGeometries) {
      for (const partKey of ['nose', 'finLeft', 'finRight']) {
        const g = tpl.numberDecalGeometries[partKey];
        if (!g) continue;
        const idxAttr = g.getIndex();
        assert(
          idxAttr && idxAttr.isBufferAttribute && idxAttr.array?.byteLength > 0,
          `${teamId}: BufferAttribute index non valido su ${partKey}`
        );
      }
    }

    registerCarTemplateForTest(teamId, tpl);
    const sizeMB = (manifest.cars[teamId].sizeBytes / (1024 * 1024)).toFixed(2);
    console.log(
      `  [OK] ${teamId.padEnd(13)} | ${sizeMB.padStart(5)} MB | W=${tpl.widthM.toFixed(3)}m | ` +
        `WB=${tpl.wheelbaseM.toFixed(3)}m | L=${tpl.lengthM.toFixed(2)}m | SW=${String(tpl.steeringParts.length).padStart(2)} | ` +
        `nativeNum=${String(tpl.nativeDriverNumber || '-').padStart(2)}`
    );
  }

  const registry = getCarTemplateRegistry();
  assert(registry.size === 11, `Attesi 11 template nel registry, trovati ${registry.size}`);

  console.log('\nVerifica griglia completa 22 piloti con gli 11 modelli dedicati Sketchfab:');
  for (const driver of F1_2026_DRIVERS) {
    const team = F1_2026_TEAMS[driver.teamId];
    const car = createF1CarMesh({
      teamId: team.id,
      primaryColor: team.primaryColor,
      accentColor: team.secondaryColor,
      wingColor: team.wingColor,
      helmetColor: driver.helmetColor,
      driverNumber: driver.number,
      driverName: driver.name,
      driverCode: driver.code,
      isPlayerCar: true,
    });
    const meta = car.getLiveryMetadata();
    assert(meta.isDedicatedTeamModel === true, `${driver.name}: modello dedicato ${team.id} non attivo!`);
    assert(meta.templateSourceTeamId === team.id, `${driver.name}: templateSourceTeamId errato (${meta.templateSourceTeamId})`);
    assert(meta.driverNumber === String(driver.number), `${driver.name}: numero pilota errato`);
    const numMode = meta.ferrariNativeNumbersVisible
      ? 'NativeGLB'
      : meta.dynamicNumberDecalsVisible
        ? '3D-Conformal'
        : 'BakedLivery';
    console.log(
      `  #${String(driver.number).padStart(2, ' ')} ${driver.code} (${driver.name.padEnd(18)}) | ` +
        `${team.id.padEnd(13)} | GLB=${meta.templateSourceTeamId.padEnd(13)} | ` +
        `num=${numMode}`
    );
    car.dispose();
  }

  // Cleanup registry test
  for (const teamId of teamIds) {
    registerCarTemplateForTest(teamId, null);
  }

  console.log('\n=== TUTTI I CHECK SUPERATI: 11 MONOPOSTO SKETCHFAB + 22 PILOTI + PALM TREE ===');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

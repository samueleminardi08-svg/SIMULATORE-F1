/**
 * Animatore 3D del Pit Stop in Gara (Fase 5 — F1 Crew & Equipment Realistici):
 * - Riutilizza un pool leggero di piazzole animate (zero allocazioni a runtime,
 *   visibilità 0 quando nessuna vettura è in stato `PIT_STOPPING`).
 * - Mostra cric anteriore/posteriore a leva con ruote pivottanti, 10 meccanici F1
 *   anatomici e articolati (casco integrale visiera riflettente, ginocchiere kevlar,
 *   guanti, imbottiture spalle, radio), pistole pneumatiche con tubi aerei verso
 *   il gantry, 4 ruote Pirelli dettagliate con banda mescola e micro-FX aria/scintille.
 * - Semaforo aereo F1 a barra RGB + 4 LED di stato ruota sincronizzato al millisecondo
 *   con `computePitStopVisualState(car)` e `worldState.pitReleaseStatus`.
 */

import * as THREE from 'three';
import { TIRE_COMPOUNDS } from '../config/constants.js';
import { computePitStopVisualState } from '../race/PitLaneManager.js';
import { assetManager3D } from './AssetManager3D.js';

const MAX_ACTIVE_RIGS = 3;

const CORNER_DEFS = [
  { key: 'fl', sign: 1, z: 1.48 },
  { key: 'fr', sign: -1, z: 1.48 },
  { key: 'rl', sign: 1, z: -1.84 },
  { key: 'rr', sign: -1, z: -1.84 },
];

function createAnatomicalMechanic(suitMat, darkMat, visorMat, bootMat, metalMat, role = 'carrier') {
  const grp = new THREE.Group();

  // Optional hook for future Fase 6 articulated GLB pit mechanic (no network request if absent)
  if (assetManager3D.hasModel('garage', 'f1_mechanic') && typeof window !== 'undefined') {
    grp.userData.canUpgradeRodinMechanic = true;
  }

  // Gambe accovacciate / pronte all'intervento (scarponi ignifughi, polpacci, ginocchiere kevlar, cosce)
  const bootGeo = new THREE.BoxGeometry(0.11, 0.08, 0.24);
  const calfGeo = new THREE.CylinderGeometry(0.062, 0.052, 0.34, 8);
  const thighGeo = new THREE.CylinderGeometry(0.078, 0.064, 0.36, 8);
  const kneePadGeo = new THREE.BoxGeometry(0.11, 0.10, 0.07);

  for (const legSide of [-1, 1]) {
    const lx = legSide * 0.125;
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(lx, 0.04, 0.04);
    boot.castShadow = true;

    const calf = new THREE.Mesh(calfGeo, suitMat);
    calf.position.set(lx, 0.22, -0.02);
    calf.rotation.x = 0.32;
    calf.castShadow = true;

    const kneePad = new THREE.Mesh(kneePadGeo, darkMat);
    kneePad.position.set(lx, 0.37, 0.08);

    const thigh = new THREE.Mesh(thighGeo, suitMat);
    thigh.position.set(lx, 0.48, -0.03);
    thigh.rotation.x = -0.34;
    thigh.castShadow = true;

    grp.add(boot, calf, kneePad, thigh);
  }

  // Bacino / cintura ignifuga
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.22), darkMat);
  pelvis.position.set(0, 0.62, -0.04);
  grp.add(pelvis);

  // Busto articolato inclinato verso la vettura
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.66, -0.04);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.44, 10), suitMat);
  chest.scale.set(1.18, 1.0, 0.72);
  chest.position.set(0, 0.23, 0.02);
  chest.castShadow = true;
  torsoPivot.add(chest);

  // Fascia spalle + protezioni kevlar scure
  const shoulderPad = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.22), darkMat);
  shoulderPad.position.set(0, 0.43, 0.02);
  torsoPivot.add(shoulderPad);

  // Casco integrale F1 pit crew + mentoniera + visiera riflettente + microfono/antenna radio
  const helmetGroup = new THREE.Group();
  helmetGroup.position.set(0, 0.61, 0.04);

  const helmetShell = new THREE.Mesh(new THREE.SphereGeometry(0.132, 14, 12), darkMat);
  helmetShell.scale.set(0.95, 1.05, 1.12);
  helmetShell.castShadow = true;

  const chinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.08, 0.12), darkMat);
  chinGuard.position.set(0, -0.045, 0.09);

  const visor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.128, 0.128, 0.075, 12, 1, false, -0.85, 1.7),
    visorMat
  );
  visor.position.set(0, 0.015, 0.015);

  const earCup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.26, 8), suitMat);
  earCup.rotation.z = Math.PI / 2;
  earCup.position.set(0, -0.01, -0.01);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.16, 6), metalMat);
  antenna.position.set(0.11, 0.10, -0.04);

  helmetGroup.add(helmetShell, chinGuard, visor, earCup, antenna);
  torsoPivot.add(helmetGroup);

  // Braccia articolate (spalla -> avambraccio -> guanto ignifugo)
  const upperArmGeo = new THREE.CylinderGeometry(0.048, 0.044, 0.24, 8);
  const forearmGeo = new THREE.CylinderGeometry(0.042, 0.036, 0.24, 8);
  const gloveGeo = new THREE.BoxGeometry(0.075, 0.075, 0.10);

  for (const armSide of [-1, 1]) {
    const armRoot = new THREE.Group();
    armRoot.position.set(armSide * 0.22, 0.40, 0.04);
    armRoot.rotation.x = role === 'jack' ? -1.05 : -0.82;
    armRoot.rotation.z = armSide * -0.14;

    const uArm = new THREE.Mesh(upperArmGeo, suitMat);
    uArm.position.y = -0.12;
    const fArm = new THREE.Mesh(forearmGeo, suitMat);
    fArm.position.set(0, -0.28, 0.09);
    fArm.rotation.x = -0.68;
    const glove = new THREE.Mesh(gloveGeo, bootMat);
    glove.position.set(0, -0.37, 0.18);

    armRoot.add(uArm, fArm, glove);
    torsoPivot.add(armRoot);
  }

  let gunMesh = null;
  let hoseMesh = null;
  let puffMesh = null;
  let sparkMesh = null;

  if (role === 'gunner') {
    const gunGroup = new THREE.Group();
    gunGroup.position.set(0, 0.16, 0.34);

    // Corpo avvitatore pneumatico a T + impugnatura + bussola metallica + raccordo aria
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.10, 0.26), darkMat);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.06), darkMat);
    grip.position.set(0, -0.09, -0.05);
    grip.rotation.x = 0.28;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.034, 0.16, 10), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0, 0.18);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 6, 12), suitMat);
    collar.position.set(0, 0, 0.11);

    gunGroup.add(body, grip, barrel, collar);
    torsoPivot.add(gunGroup);
    gunMesh = gunGroup;

    // Tubo aria compressa flessibile collegato al gantry aereo (y ≈ 2.65 m)
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.78, 0.22),
      new THREE.Vector3(0.18, 1.38, 0.14),
      new THREE.Vector3(0.08, 2.02, 0.04),
      new THREE.Vector3(0, 2.62, 0),
    ]);
    hoseMesh = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 10, 0.018, 6, false), darkMat);
    grp.add(hoseMesh);

    // Micro-FX: sbuffo aria compressa + scintilla dadini
    puffMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.06, 0.16, 14),
      new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    puffMesh.position.set(0, 0.16, 0.62);
    torsoPivot.add(puffMesh);

    sparkMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.055, 0),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.4, 1.45, 0.35),
        transparent: true,
        opacity: 0,
        toneMapped: false,
        depthWrite: false,
      })
    );
    sparkMesh.position.set(0, 0.16, 0.60);
    torsoPivot.add(sparkMesh);
  }

  grp.add(torsoPivot);

  if (typeof window !== 'undefined' && assetManager3D.hasModel('garage', 'f1_mechanic')) {
    const fallbackBody = grp.children.filter((c) => c !== hoseMesh);
    assetManager3D
      .loadModel('garage', 'f1_mechanic')
      .then((gltf) => {
        if (!gltf?.scene) return;
        const mechRoot = gltf.scene.clone(true);
        const box = new THREE.Box3().setFromObject(mechRoot);
        const size = new THREE.Vector3();
        box.getSize(size);
        const scale = size.y > 1e-3 ? 1.55 / size.y : 1.0;
        mechRoot.scale.setScalar(scale);
        mechRoot.updateMatrixWorld(true);
        const scaledBox = new THREE.Box3().setFromObject(mechRoot);
        const center = new THREE.Vector3();
        scaledBox.getCenter(center);
        mechRoot.position.set(-center.x, -scaledBox.min.y, -center.z);
        mechRoot.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (/suit|torso|jacket|body/i.test(obj.name || '') && obj.material?.color && suitMat?.color) {
            obj.material = obj.material.clone();
            obj.material.color.copy(suitMat.color);
          }
        });
        for (const ch of fallbackBody) {
          if (ch !== torsoPivot) ch.visible = false;
        }
        // Keep torsoPivot attached for gun/FX micro-animations while hiding procedural mannequin meshes
        torsoPivot.traverse((ch) => {
          if (ch.isMesh && ch !== puffMesh && ch !== sparkMesh && !gunMesh?.children?.includes(ch)) {
            ch.visible = false;
          }
        });
        grp.add(mechRoot);
        grp.userData.rodinMechanicActive = true;
      })
      .catch(() => {});
  }

  return { root: grp, torsoPivot, gunMesh, hoseMesh, puffMesh, sparkMesh };
}

function createQuickLiftJack(metalMat, darkMat, suitMat, isFront = true) {
  const jackPivot = new THREE.Group();
  const dirZ = isFront ? 1 : -1;

  // Piastra / forca di sollevamento sotto musetto o struttura crash posteriore
  const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.32), darkMat);
  cradle.position.set(0, -0.04, -dirZ * 0.18);
  const railL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.42), metalMat);
  railL.position.set(-0.18, -0.02, -dirZ * 0.04);
  const railR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.42), metalMat);
  railR.position.set(0.18, -0.02, -dirZ * 0.04);

  // Ruote pivottanti laterali del cric
  const wheelGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.045, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const wL = new THREE.Mesh(wheelGeo, darkMat);
  wL.position.set(-0.24, -0.04, dirZ * 0.04);
  const wR = new THREE.Mesh(wheelGeo, darkMat);
  wR.position.set(0.24, -0.04, dirZ * 0.04);

  // Asta leva + impugnatura sgancio rapido
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.12, 8), metalMat);
  handle.position.set(0, 0.44, dirZ * 0.32);
  handle.rotation.x = dirZ * 0.54;
  const tBar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.38, 8), suitMat);
  tBar.rotation.z = Math.PI / 2;
  tBar.position.set(0, 0.92, dirZ * 0.61);

  jackPivot.add(cradle, railL, railR, wL, wR, handle, tBar);
  return jackPivot;
}

function createSpareWheelMesh(rubberMat, rimMat, metalMat, stripeMat) {
  const wheelGrp = new THREE.Group();

  // Battistrada + spalle smussate 18" F1
  const treadGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.31, 22);
  treadGeo.rotateZ(Math.PI / 2);
  const tread = new THREE.Mesh(treadGeo, rubberMat);
  tread.castShadow = true;
  wheelGrp.add(tread);

  const shoulderGeo = new THREE.CylinderGeometry(0.33, 0.348, 0.36, 22);
  shoulderGeo.rotateZ(Math.PI / 2);
  const shoulder = new THREE.Mesh(shoulderGeo, rubberMat);
  wheelGrp.add(shoulder);

  // Cerchio lega scuro + razze a stella + dado centrale
  const rimGeo = new THREE.CylinderGeometry(0.228, 0.228, 0.372, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheelGrp.add(rim);

  const hubGeo = new THREE.CylinderGeometry(0.065, 0.075, 0.39, 10);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, metalMat);
  wheelGrp.add(hub);

  const spokeGeo = new THREE.BoxGeometry(0.38, 0.032, 0.42);
  for (let s = 0; s < 3; s++) {
    const spoke = new THREE.Mesh(spokeGeo, metalMat);
    spoke.rotation.x = (s * Math.PI) / 3;
    wheelGrp.add(spoke);
  }

  // Banda colore Pirelli su entrambe le spalle
  const stripeGeo = new THREE.TorusGeometry(0.268, 0.02, 8, 22);
  stripeGeo.rotateY(Math.PI / 2);
  const s1 = new THREE.Mesh(stripeGeo, stripeMat);
  s1.position.x = 0.184;
  const s2 = new THREE.Mesh(stripeGeo, stripeMat);
  s2.position.x = -0.184;
  wheelGrp.add(s1, s2);

  return wheelGrp;
}

function createPitStopRig() {
  const root = new THREE.Group();
  root.visible = false;

  const suitMat = new THREE.MeshStandardMaterial({
    color: 0xdc0000,
    roughness: 0.68,
    metalness: 0.10,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    roughness: 0.42,
    metalness: 0.38,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x0f1218,
    roughness: 0.72,
    metalness: 0.12,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.28,
    metalness: 0.80,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.12,
    metalness: 0.88,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x181a20,
    roughness: 0.78,
    metalness: 0.06,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x262c36,
    roughness: 0.34,
    metalness: 0.68,
  });
  const spareStripeMat = new THREE.MeshBasicMaterial({ color: TIRE_COMPOUNDS.M.colorHex });
  const gantryLedMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 0.12, 0.12),
    toneMapped: false,
  });
  const cornerReadyMats = CORNER_DEFS.map(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.3, 0.05, 0.05),
        toneMapped: false,
      })
  );

  // 1. Cric Anteriore + Meccanico Front Jack (1)
  const frontJackPivot = createQuickLiftJack(metalMat, darkMat, suitMat, true);
  frontJackPivot.position.set(0, 0.12, 2.38);
  root.add(frontJackPivot);

  const frontJackMan = createAnatomicalMechanic(suitMat, darkMat, visorMat, bootMat, metalMat, 'jack');
  frontJackMan.root.position.set(0, 0, 3.04);
  frontJackMan.root.rotation.y = Math.PI;
  root.add(frontJackMan.root);

  // 2. Cric Posteriore + Meccanico Rear Jack (2)
  const rearJackPivot = createQuickLiftJack(metalMat, darkMat, suitMat, false);
  rearJackPivot.position.set(0, 0.12, -2.42);
  root.add(rearJackPivot);

  const rearJackMan = createAnatomicalMechanic(suitMat, darkMat, visorMat, bootMat, metalMat, 'jack');
  rearJackMan.root.position.set(0, 0, -3.04);
  rearJackMan.root.rotation.y = 0;
  root.add(rearJackMan.root);

  // 2b. 4 Pistoni pneumatici air-jack integrati sotto scocca (WEC / GT3)
  const airJackGroup = new THREE.Group();
  airJackGroup.visible = false;
  const airJackMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.22,
    metalness: 0.88,
  });
  const airJackFootMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.55,
    metalness: 0.5,
  });
  const airJackCylGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.22, 10);
  const airJackFootGeo = new THREE.CylinderGeometry(0.068, 0.072, 0.018, 12);
  const airJackOffsets = [
    [0.52, 0.92],
    [-0.52, 0.92],
    [0.52, -0.92],
    [-0.52, -0.92],
  ];
  const airJackPistons = airJackOffsets.map(([ax, az]) => {
    const unit = new THREE.Group();
    unit.position.set(ax, 0, az);
    const foot = new THREE.Mesh(airJackFootGeo, airJackFootMat);
    foot.position.y = 0.009;
    const piston = new THREE.Mesh(airJackCylGeo, airJackMat);
    piston.position.y = 0.11;
    unit.add(foot, piston);
    airJackGroup.add(unit);
    return { unit, piston };
  });
  root.add(airJackGroup);

  // 3. 8 Meccanici Ruote (Avvitatore con pistola/tubo/FX + Portagomme con ruota Pirelli) -> 10 meccanici totali
  const corners = CORNER_DEFS.map((def) => {
    const faceCarYaw = def.sign > 0 ? -Math.PI / 2 : Math.PI / 2;

    const gunner = createAnatomicalMechanic(suitMat, darkMat, visorMat, bootMat, metalMat, 'gunner');
    gunner.root.position.set(def.sign * 1.46, 0, def.z);
    gunner.root.rotation.y = faceCarYaw;
    root.add(gunner.root);

    const carrier = createAnatomicalMechanic(suitMat, darkMat, visorMat, bootMat, metalMat, 'carrier');
    carrier.root.position.set(def.sign * 1.98, 0, def.z + (def.z > 0 ? -0.56 : 0.56));
    carrier.root.rotation.y = faceCarYaw;
    root.add(carrier.root);

    const spareWheel = createSpareWheelMesh(rubberMat, rimMat, metalMat, spareStripeMat);
    spareWheel.position.set(def.sign * 1.66, 0.42, def.z + (def.z > 0 ? -0.42 : 0.42));
    root.add(spareWheel);

    return { def, gunner, carrier, spareWheel };
  });

  // 4. Braccio Semaforo Pit Stop Aereo F1 (barra principale RGB + 4 LED stato singoli angoli)
  const gantryGroup = new THREE.Group();
  const gantryArm = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.08, 0.14), darkMat);
  gantryArm.position.set(0, 2.62, 1.05);
  const gantryBox = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.20, 0.18), darkMat);
  gantryBox.position.set(0, 2.48, 1.05);
  const gantryLed = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.085, 0.20), gantryLedMat);
  gantryLed.position.set(0, 2.50, 1.05);
  gantryGroup.add(gantryArm, gantryBox, gantryLed);

  for (let c = 0; c < cornerReadyMats.length; c++) {
    const dot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.20), cornerReadyMats[c]);
    dot.position.set(-0.22 + c * 0.145, 2.41, 1.05);
    gantryGroup.add(dot);
  }
  root.add(gantryGroup);

  return {
    root,
    suitMat,
    spareStripeMat,
    gantryLedMat,
    cornerReadyMats,
    frontJackPivot,
    rearJackPivot,
    frontJackMan,
    rearJackMan,
    airJackGroup,
    airJackPistons,
    corners,
    dispose() {
      root.traverse((obj) => {
        if (obj.isMesh && obj.geometry) {
          obj.geometry.dispose();
        }
        if (obj.isMesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m?.dispose?.();
        }
      });
      suitMat.dispose();
      darkMat.dispose();
      bootMat.dispose();
      metalMat.dispose();
      visorMat.dispose();
      rubberMat.dispose();
      rimMat.dispose();
      spareStripeMat.dispose();
      airJackMat.dispose();
      airJackFootMat.dispose();
      gantryLedMat.dispose();
      for (const cm of cornerReadyMats) cm.dispose();
    },
  };
}

export class PitStopAnimator3D {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'PitStopAnimator3D';
    this.group.visible = false;
    this._rigs = Array.from({ length: MAX_ACTIVE_RIGS }, () => {
      const rig = createPitStopRig();
      this.group.add(rig.root);
      return rig;
    });
    this._activePitCarIds = new Set();
    this._nextActiveIds = new Set();
    this._pittingCarsScratch = [];
  }

  setVisible(visible) {
    this.group.visible = Boolean(visible);
  }

  /**
   * Aggiorna tutte le animazioni pit stop attive in gara e sincronizza
   * il sollevamento telaio + scorrimento ruote sulle mesh delle vetture.
   */
  update(worldState, carMeshes, followedCarId, _dt = 1 / 60) {
    if (!worldState?.cars || !carMeshes) {
      this.group.visible = false;
      return;
    }

    // Trova tutte le vetture attualmente in fase PIT_STOPPING (priorità al giocatore)
    const pittingCars = this._pittingCarsScratch;
    pittingCars.length = 0;
    const nextActiveIds = this._nextActiveIds;
    nextActiveIds.clear();
    const carsMap = worldState.cars;
    for (const id in carsMap) {
      const car = carsMap[id];
      if (car && car.pitState === 'PIT_STOPPING') {
        pittingCars.push(car);
        nextActiveIds.add(car.id);
      }
    }

    // Ripristina immediatamente il telaio/ruote delle vetture uscite da PIT_STOPPING
    for (const prevId of this._activePitCarIds) {
      if (!nextActiveIds.has(prevId)) {
        const prevModel = carMeshes.get(prevId);
        prevModel?.setPitStopVisualState?.({ jackLiftM: 0, wheelOutOffsetM: 0 });
      }
    }
    this._activePitCarIds.clear();
    for (const id of nextActiveIds) {
      this._activePitCarIds.add(id);
    }

    if (pittingCars.length === 0) {
      this.group.visible = false;
      for (let i = 0; i < this._rigs.length; i++) {
        this._rigs[i].root.visible = false;
      }
      return;
    }

    pittingCars.sort((a, b) => {
      if (a.id === followedCarId) return -1;
      if (b.id === followedCarId) return 1;
      return 0;
    });

    this.group.visible = true;

    for (let i = 0; i < this._rigs.length; i++) {
      const rig = this._rigs[i];
      const car = pittingCars[i] || null;
      if (!car) {
        rig.root.visible = false;
        continue;
      }

      const vis = computePitStopVisualState(car);
      const carModel = carMeshes.get(car.id);
      carModel?.setPitStopVisualState?.({
        jackLiftM: vis.jackLiftM,
        wheelOutOffsetM: vis.wheelOutOffsetM,
      });

      rig.root.visible = true;
      rig.root.position.set(car.x, car.y ?? 0, car.z);
      rig.root.rotation.y = car.heading ?? 0;

      // Colora tute meccanici con la livrea del team
      rig.suitMat.color.set(car.color || '#dc0000');

      // Colora anello Pirelli delle ruote portate dai meccanici
      const shownSpareCompound = vis.swapped ? vis.oldCompound : vis.newCompound;
      const spareSpec = TIRE_COMPOUNDS[shownSpareCompound] || TIRE_COMPOUNDS.M;
      rig.spareStripeMat.color.set(spareSpec.colorHex);

      // Animazione martinetti: manuali (F1 / F1 Classic) vs air-jack pneumatici integrati (WEC / GT3)
      const maxLift = Math.max(0.04, vis.maxJackLiftM || 0.055);
      const liftRatio = Math.min(1, vis.jackLiftM / maxLift);
      const useAirJacks = Boolean(vis.usesAirJacks);

      rig.frontJackPivot.visible = !useAirJacks;
      rig.rearJackPivot.visible = !useAirJacks;
      rig.frontJackMan.root.visible = !useAirJacks;
      rig.rearJackMan.root.visible = !useAirJacks;
      rig.airJackGroup.visible = useAirJacks;

      if (useAirJacks) {
        const extScaleY = 0.25 + liftRatio * 1.15;
        for (let a = 0; a < rig.airJackPistons.length; a++) {
          const p = rig.airJackPistons[a].piston;
          p.scale.y = extScaleY;
          p.position.y = 0.018 + 0.11 * extScaleY;
        }
      } else {
        const clearSwing = vis.phase === 3 ? Math.max(0, 1 - liftRatio) : 0;
        rig.frontJackPivot.rotation.x = liftRatio * 0.28;
        rig.rearJackPivot.rotation.x = -liftRatio * 0.28;
        rig.frontJackMan.root.position.set(clearSwing * 0.65, 0, 3.04 + clearSwing * 0.28);
        rig.rearJackMan.root.position.set(-clearSwing * 0.55, 0, -3.04 - clearSwing * 0.24);
        rig.frontJackMan.torsoPivot.rotation.x = 0.16 + liftRatio * 0.24;
        rig.rearJackMan.torsoPivot.rotation.x = 0.16 + liftRatio * 0.24;
      }

      // Animazione meccanici ruote, micro-FX pistola e ruote di scorta (sincronizzata alla durata di classe)
      const outRatio = Math.min(1, vis.wheelOutOffsetM / 0.45);
      const isWorking = vis.phase === 2;
      const workPulse = isWorking ? Math.sin(vis.elapsed * 28.0) * 0.045 : 0;
      const p1 = Number.isFinite(vis.phase1End) ? vis.phase1End : 0.35;
      const p2 = Number.isFinite(vis.phase2End) ? vis.phase2End : 1.95;
      const workSpan = Math.max(0.4, p2 - p1);
      const isUnscrewBurst = isWorking && vis.elapsed >= p1 && vis.elapsed <= p1 + workSpan * 0.24;
      const isTightenBurst = isWorking && vis.elapsed >= p2 - workSpan * 0.24 && vis.elapsed <= p2;
      const fxActive = isUnscrewBurst || isTightenBurst;

      for (let c = 0; c < rig.corners.length; c++) {
        const corner = rig.corners[c];
        const s = corner.def.sign;
        const zBase = corner.def.z;
        const zShift = zBase > 0 ? -0.56 : 0.56;

        // Avvitatore si avvicina in fase 1/2, arretra leggermente per il cambio ruota e rincula su serraggio
        const recoil = fxActive ? Math.sin(vis.elapsed * 42.0 + c) * 0.025 : 0;
        corner.gunner.root.position.set(s * (1.42 + outRatio * 0.24 + recoil), 0, zBase);
        corner.gunner.torsoPivot.rotation.x = (isWorking ? 0.38 : 0.18) + workPulse;

        if (corner.gunner.puffMesh && corner.gunner.sparkMesh) {
          const burstPulse = fxActive ? Math.max(0, Math.sin(vis.elapsed * 32.0 + c * 1.4)) : 0;
          corner.gunner.puffMesh.material.opacity = burstPulse * 0.42;
          const puffScale = 0.75 + burstPulse * 0.9;
          corner.gunner.puffMesh.scale.set(puffScale, puffScale, 1);
          corner.gunner.sparkMesh.material.opacity = isTightenBurst ? burstPulse * 0.85 : burstPulse * 0.35;
          corner.gunner.sparkMesh.rotation.z = vis.elapsed * 18.0 + c;
        }

        // Portagomme avvicina la ruota nuova verso il mozzo al culmine della Fase 2
        const carrierX = 1.98 - outRatio * 0.24;
        corner.carrier.root.position.set(s * carrierX, 0, zBase + zShift);
        corner.carrier.torsoPivot.rotation.x = 0.22 + outRatio * 0.24;

        // Ruota di scorta portata dal meccanico: si avvicina al mozzo e si scambia con quella smontata
        const spareX = vis.swapped ? 1.56 + (1 - outRatio) * 0.46 : 1.72 - outRatio * 0.28;
        const spareZ = zBase + zShift * (1 - outRatio * 0.48);
        corner.spareWheel.visible = vis.phase <= 2 || vis.elapsed < vis.duration - 0.12;
        corner.spareWheel.position.set(s * spareX, 0.39 + outRatio * 0.05, spareZ);

        // LED individuale corner: verde non appena la ruota è serrata (proporzionale a phase2End)
        const cornerLocked = vis.swapped && (vis.phase === 3 || vis.elapsed >= p2 - workSpan * 0.14 + c * 0.05);
        if (cornerLocked) {
          rig.cornerReadyMats[c].color.setRGB(0.14, 2.4, 0.45);
        } else if (isWorking) {
          rig.cornerReadyMats[c].color.setRGB(1.8, 1.05, 0.12);
        } else {
          rig.cornerReadyMats[c].color.setRGB(0.35, 0.05, 0.05);
        }
      }

      // Semaforo aereo: Rosso durante cambio gomme, Blu/Rosso in attesa traffico, Verde lampeggiante al rilascio
      const unsafeHold =
        Boolean(worldState.pitReleaseStatus && !worldState.pitReleaseStatus.isGreen && !car.isBot) &&
        vis.elapsed >= vis.duration - 0.16;
      const isReadyGreen =
        vis.elapsed >= vis.duration - 0.08 &&
        (!worldState.pitReleaseStatus || worldState.pitReleaseStatus.isGreen || car.isBot);
      if (isReadyGreen) {
        rig.gantryLedMat.color.setRGB(0.12, 2.8, 0.45);
      } else if (unsafeHold) {
        rig.gantryLedMat.color.setRGB(0.18, 1.0, 2.8);
      } else {
        rig.gantryLedMat.color.setRGB(2.6, 0.12, 0.12);
      }
    }
  }

  dispose() {
    for (let i = 0; i < this._rigs.length; i++) {
      this._rigs[i].dispose();
    }
    this._rigs.length = 0;
    this._activePitCarIds.clear();
  }
}

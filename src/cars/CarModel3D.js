/**
 * Costruttore 3D della monoposto di Formula 1 in Three.js.
 * Gestisce un registry multi-team `Map<teamId, CarTemplate>` che carica automaticamente
 * il GLB dedicato di ogni scuderia registrata in `public/assets/3d/manifest.json`
 * (normalizzando passo 3.40 m, larghezza 1.90 m, 4 ruote e volante) e usa la scocca
 * F1 2026 pulita senza decal Ferrari + decal 3D numeri pilota (`#1..#87`) per gli altri team,
 * mantenendo un fallback procedurale immediato durante il caricamento o nei test headless Node.
 *
 * Orientamento locale: musetto verso +Z, alettone posteriore verso -Z,
 * lato sinistro verso +X, lato destro verso -X, appoggio pneumatici a Y = 0.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR_PHYSICS_CONFIG, TIRE_COMPOUNDS } from '../config/constants.js';
import { assetManager3D } from '../rendering/AssetManager3D.js';
import { queryTrackSurfaceInto } from '../tracks/TrackSurface.js';

const _wheelQueryScratch = {};
import {
  FERRARI_NUMBER_MATERIALS,
  FERRARI_SPONSOR_MATERIALS,
  createDriverNumberDecalsAssembly,
  extractConformalNumberGeometries,
  getFerrariNumbersAtlasTexture,
  getTeamLiveryProfile,
  isFerrariRedColor,
  normalizeDriverNumber,
  resolveCanonicalTeamId,
  resolveDriverInfo,
  shouldHideFerrariFallbackDecals,
} from './CarLiveryAndNumbers.js';
import { createCockpitDriverAssembly } from './DriverModel3D.js';
import {
  getCategoryModelSpecs,
  getDefaultModelForTeam,
  getTemplateKeyForTeamAndVariant,
  isClassicTemplateKey,
  isNonF1TemplateKey,
  loadSavedTeamModelVariants,
  normalizeTeamModelVariant,
  saveTeamModelVariant,
  TEMPLATE_TO_DRIVER_TEAM_ID,
} from '../config/classic_cars_data.js';
import { getVehiclePhysicsProfile } from '../config/vehiclePhysicsProfiles.js';
import {
  getTireTreadTextureSet,
  getTireTreadTexture,
  getCachedGlbTreadMaterial,
  getCachedGlbSidewallMaterial,
  createCockpitSteeringOverlay,
} from './CarTireTextures.js';

export { getTireTreadTextureSet, getTireTreadTexture };

const WHEEL_KEYS = ['fl', 'fr', 'rl', 'rr'];

let SHARED_AI_LOD2_ASSETS = null;
function getSharedAiLod2Assets() {
  if (SHARED_AI_LOD2_ASSETS) return SHARED_AI_LOD2_ASSETS;
  const makePart = (geo, tx, ty, tz, rx = 0, ry = 0, rz = 0) => {
    if (rx) geo.rotateX(rx);
    if (ry) geo.rotateY(ry);
    if (rz) geo.rotateZ(rz);
    geo.translate(tx, ty, tz);
    return geo;
  };
  const primaryParts = [
    makePart(new THREE.BoxGeometry(0.62, 0.42, 3.6), 0, 0.36, -0.05),
    makePart(new THREE.BoxGeometry(0.32, 0.24, 1.35), 0, 0.28, 2.05),
    makePart(new THREE.BoxGeometry(1.34, 0.34, 1.95), 0, 0.32, -0.35),
    makePart(new THREE.BoxGeometry(0.24, 0.38, 1.45), 0, 0.68, -0.95),
  ];
  const accentParts = [
    makePart(new THREE.BoxGeometry(1.86, 0.08, 0.56), 0, 0.14, 2.45),
    makePart(new THREE.BoxGeometry(1.04, 0.22, 0.44), 0, 0.90, -2.35),
    makePart(new THREE.BoxGeometry(1.52, 0.05, 3.8), 0, 0.09, -0.15),
    makePart(new THREE.BoxGeometry(0.26, 0.24, 0.26), 0, 0.62, 0.18),
  ];
  const tireParts = [
    makePart(new THREE.CylinderGeometry(0.35, 0.35, 0.33, 10, 1), 0.79, 0.35, 1.65, 0, 0, Math.PI / 2),
    makePart(new THREE.CylinderGeometry(0.35, 0.35, 0.33, 10, 1), -0.79, 0.35, 1.65, 0, 0, Math.PI / 2),
    makePart(new THREE.CylinderGeometry(0.35, 0.35, 0.40, 10, 1), 0.75, 0.35, -1.75, 0, 0, Math.PI / 2),
    makePart(new THREE.CylinderGeometry(0.35, 0.35, 0.40, 10, 1), -0.75, 0.35, -1.75, 0, 0, Math.PI / 2),
  ];
  const primaryGeo = mergeGeometries(primaryParts, false);
  const accentGeo = mergeGeometries(accentParts, false);
  const tireGeo = mergeGeometries(tireParts, false);
  for (const g of primaryParts) g.dispose();
  for (const g of accentParts) g.dispose();
  for (const g of tireParts) g.dispose();
  const shadowHullGeo = mergeGeometries([primaryGeo, accentGeo, tireGeo], false);
  const shadowProxyMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x181a1f,
    roughness: 0.72,
    metalness: 0.08,
  });
  SHARED_AI_LOD2_ASSETS = { primaryGeo, accentGeo, tireGeo, shadowHullGeo, shadowProxyMat, tireMat };
  return SHARED_AI_LOD2_ASSETS;
}

export const LOCKUP_INNER_STEER_THRESHOLD = 0.025;

// Parametri sospensioni attive visive (100% estetici: scocca ferma stile F1, nessuna modifica fisica)
export const VISUAL_SUSPENSION_LIMITS = {
  maxPitchRad: 0.0085,   // ±0.487° max
  maxRollRad: 0.0075,    // ±0.430° max
  maxAeroDropM: 0.018,   // -1.8 cm max schiacciamento aero morbido
  dampingRate: 12.0,     // 1 - exp(-12 * dt)
};

// Sollevamento localizzato ruota singola su cordolo (kerb) + micro-zigrinatura
export const VISUAL_KERB_LIFT = {
  minM: 0.015,           // +1.5 cm minimo su cordolo
  maxM: 0.025,           // +2.5 cm massimo su cordolo
  serrationAmpM: 0.0025, // ±2.5 mm micro-zigrinatura
  serrationPitchM: 0.65, // passo denti cordolo lungo l'arco (m)
  dampingRate: 26.0,     // transizione fluida su/giù dal cordolo
};

// Sterzata visiva realistica ruote anteriori F1 (attenuata con la velocità come in onboard reale, fino a ±170° nei tornanti)
export const VISUAL_WHEEL_STEER_CONFIG = {
  maxLowSpeedRad: 0.31,       // ~17.8° max a vettura ferma / tornante stretto (F1 Monaco Loews)
  ackermannInnerMult: 1.06,   // leggera geometria Ackermann sulla ruota interna
  ackermannOuterMult: 0.94,   // leggera geometria Ackermann sulla ruota esterna
  steeringWheelRatio: 11.2,   // rapporto cremagliera F1 reattivo
  maxSteeringWheelRad: 2.967, // ±170° rotazione massima volante per lato (incrocio braccia reale)
  softSaturationKneeFrac: 0.72, // tratto 1:1 fino a ~122°, poi curva morbida C¹ fino a ±170°
};

// Micro-vibrazioni visive differenziali volante + mani (profilo bilanciato F1 TV, 0% effetto su fisica)
export const VISUAL_STEERING_VIBRATION_CONFIG = {
  speedThresholdMs: 18.0,     // ~65 km/h: inizio micro-vibrazione aerodinamica/asfalto
  maxSpeedMs: 90.0,           // ~324 km/h
  speedAmpMaxM: 0.00072,      // ~0.72 mm ad alta velocità
  rpmThreshold: 8800,
  rpmMax: 12400,
  rpmAmpMaxM: 0.00028,        // ~0.28 mm ad alti RPM (totale rettilineo <= 1.0 mm)
  kerbAmpMaxM: 0.00190,       // ~1.90 mm sui cordoli
  grassAmpMaxM: 0.00215,      // ~2.15 mm su erba/ghiaia
  kerbRollMaxRad: 0.0061,     // ±0.35° micro-roll meccanico sui cordoli
  maxTotalOffsetM: 0.00235,   // clamp assoluto <= 2.35 mm (display OLED sempre leggibile)
  envelopeRate: 22.0,
};

/**
 * Converte l'angolo sterzo grezzo di fisica (`carState.steerAngle`) nell'angolo visivo reale
 * delle ruote anteriori F1 in base alla velocità (m/s): ~15.5° da fermo, ~6.8° a 100 km/h,
 * ~2.9° a 200 km/h, ~2.0° a 260 km/h, ~1.5° a 320 km/h.
 * @param {number} steerAngle
 * @param {number} forwardSpeedMs
 * @returns {number}
 */
export function computeVisualWheelSteerAngle(steerAngle, forwardSpeedMs = 0) {
  if (typeof steerAngle !== 'number' || !Number.isFinite(steerAngle) || steerAngle === 0) {
    return 0;
  }
  const maxRaw = CAR_PHYSICS_CONFIG.maxSteerAngle || 0.48;
  const steerNorm = clamp(steerAngle / maxRaw, -1, 1);
  const speed = Math.abs(Number.isFinite(forwardSpeedMs) ? forwardSpeedMs : 0);
  const speedAtten =
    1 /
    (1 +
      Math.pow(
        speed / CAR_PHYSICS_CONFIG.highSpeedSteerScale,
        CAR_PHYSICS_CONFIG.highSpeedSteerExponent
      ));
  return steerNorm * VISUAL_WHEEL_STEER_CONFIG.maxLowSpeedRad * speedAtten;
}

/**
 * Calcola l'angolo visivo del volante F1 con curva progressiva dolce (*soft-saturation*)
 * fino al finecorsa di ±100° (`±1.745 rad`): lineare 1:1 fino al ginocchio (~55°), poi
 * transizione C¹ asintotica con `tanh` senza clamp secco nei tornanti stretti.
 * @param {number} visualWheelSteer
 * @returns {number}
 */
export function computeVisualSteeringWheelAngle(visualWheelSteer) {
  if (typeof visualWheelSteer !== 'number' || !Number.isFinite(visualWheelSteer) || visualWheelSteer === 0) {
    return 0;
  }
  const maxRad = VISUAL_WHEEL_STEER_CONFIG.maxSteeringWheelRad;
  const raw = visualWheelSteer * VISUAL_WHEEL_STEER_CONFIG.steeringWheelRatio;
  const absRaw = Math.abs(raw);
  const knee = maxRad * (VISUAL_WHEEL_STEER_CONFIG.softSaturationKneeFrac ?? 0.55);
  if (absRaw <= knee) {
    return raw;
  }
  const headroom = Math.max(1e-4, maxRad - knee);
  const saturated = knee + headroom * Math.tanh((absRaw - knee) / headroom);
  return Math.sign(raw) * Math.min(maxRad, saturated);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export const DEFAULT_CAMERA_ANCHORS = {
  cockpit: {
    offsetX: 0,
    offsetY: 0.790,
    offsetZ: 0.005,
    lookY: 0.630,
    lookDist: 18.0,
    fovMin: 72,
    fovMax: 78,
  },
  tcam: {
    offsetX: 0,
    offsetY: 1.235,
    offsetZ: -0.295,
    lookY: -3.42,
    lookDist: 18.0,
    fovMin: 61,
    fovMax: 67,
  },
};

/**
 * Determina quale/i ruota/e anteriore/i è/sono visivamente bloccata/e durante `wheelLockup`.
 * Legge prioritariamente il contratto per-ruota `carState?.aeroTire?.wheelLocked` (`{ fl, fr, rl, rr }`)
 * popolato dalla fisica frenata/carico laterale, con fallback alla logica legacy `wheelLockup + steerAngle`.
 * @param {object} carState
 * @returns {{ fl: boolean, fr: boolean, any: boolean }}
 */
export function resolveLockedFrontWheels(carState) {
  const wl = carState?.aeroTire?.wheelLocked;
  if (wl && typeof wl === 'object' && ('fl' in wl || 'fr' in wl)) {
    const fl = Boolean(wl.fl);
    const fr = Boolean(wl.fr);
    return { fl, fr, any: fl || fr };
  }
  if (!carState?.aeroTire?.wheelLockup) {
    return { fl: false, fr: false, any: false };
  }
  const steer = carState.steerAngle ?? 0;
  if (steer > LOCKUP_INNER_STEER_THRESHOLD) {
    return { fl: true, fr: false, any: true };
  }
  if (steer < -LOCKUP_INNER_STEER_THRESHOLD) {
    return { fl: false, fr: true, any: true };
  }
  return { fl: true, fr: true, any: true };
}

const WHEEL_SPIN_MATERIALS = new Set([
  'tyre_sides',
  'sf25_wheel_hub',
  'tyre_tread',
]);
const WHEEL_BRAKE_MATERIALS = new Set(['discs.008']);
const STEERING_WHEEL_MATERIALS = new Set([
  'kers_green.004',
  'kers_red.004',
  'kers_blue',
  'CLEARLED.004',
  'plastic_interior.002',
  'sf25_lcd',
  'CLARED',
  'sf25_sw_carbon',
  'sf25_sw',
  'sf25_sw_decals',
]);
const TRANSPARENT_DECAL_MATERIALS = new Set([
  'sf25_decals',
  'sf25_decals2',
  'sf25_sw_decals',
  'numbers',
  'glass',
]);
// Mesh interne/micro-dettagli non visibili sugli avversari AI in gara (-55% draw call & -1.1M tris su 21 bot)
const AI_SKIP_BODY_MATERIALS = new Set([
  'gp21_cinture.005',
  'sf25_details',
  'sf25_generics',
  'sf25_decals2',
  'sf25_decals',
  'glass',
  'sf25_carbon3',
  'sf25_mirrorl',
  'black_s.002',
  'mirrorlight',
  'chrome_ao.002',
  'rear_light.001',
]);
const AI_DISTANT_HIDE_MATERIALS = new Set(['chrome.005', 'numbers', 'sf25_wheel_hub']);
const SHADOW_CASTING_BODY_MATERIALS = new Set([
  'sf25_paints',
  'sf25_carbon1',
  'sf25_carbon2',
  'sf25_carbon1_white',
]);

// Scala esatta F1 2026 (1 unità = 1 metro): larghezza 1.90 m, passo 3.40 m (ruote circolari: scaleY === scaleZ)
export const GLB_SCALE_X = 1.90 / 1.955686;
export const GLB_SCALE_YZ = 3.40 / 3.533;

const WHEEL_CENTERS = {
  fl: [0.800 * GLB_SCALE_X, 0.364 * GLB_SCALE_YZ, 1.522 * GLB_SCALE_YZ],
  fr: [-0.800 * GLB_SCALE_X, 0.366 * GLB_SCALE_YZ, 1.522 * GLB_SCALE_YZ],
  rl: [0.764 * GLB_SCALE_X, 0.358 * GLB_SCALE_YZ, -2.011 * GLB_SCALE_YZ],
  rr: [-0.764 * GLB_SCALE_X, 0.359 * GLB_SCALE_YZ, -2.011 * GLB_SCALE_YZ],
};
const STEERING_PIVOT = [0, 0.680 * GLB_SCALE_YZ, 0.455 * GLB_SCALE_YZ];

const TEMP_COLOR = new THREE.Color();
const UNIT_X = new THREE.Vector3(1, 0, 0);

/**
 * Calcola il vero versore dell'asse di rotazione (camber + convergenza/toe) di una ruota
 * tramite PCA 3×3 (autovettore associato all'autovalore minimo della covarianza dei vertici
 * del battistrada, risolto con algoritmo di Jacobi esatto).
 * Elimina la precessione laterale (wobble ~22 mm) sulle ruote anteriori modellate con camber negativo.
 * @param {Array<{ geometry: THREE.BufferGeometry }>} refParts
 * @returns {THREE.Vector3}
 */
export function computeWheelAxleVector(refParts) {
  let count = 0;
  let mx = 0;
  let my = 0;
  let mz = 0;

  for (const part of refParts) {
    const pos = part.geometry?.getAttribute('position');
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      mx += pos.getX(i);
      my += pos.getY(i);
      mz += pos.getZ(i);
    }
    count += pos.count;
  }

  if (count < 12) return UNIT_X.clone();
  mx /= count;
  my /= count;
  mz /= count;

  let cxx = 0;
  let cyy = 0;
  let czz = 0;
  let cxy = 0;
  let cxz = 0;
  let cyz = 0;

  for (const part of refParts) {
    const pos = part.geometry?.getAttribute('position');
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) - mx;
      const y = pos.getY(i) - my;
      const z = pos.getZ(i) - mz;
      cxx += x * x;
      cyy += y * y;
      czz += z * z;
      cxy += x * y;
      cxz += x * z;
      cyz += y * z;
    }
  }

  const A = [
    [cxx, cxy, cxz],
    [cxy, cyy, cyz],
    [cxz, cyz, czz],
  ];
  const V = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  for (let iter = 0; iter < 40; iter++) {
    let p = 0;
    let q = 1;
    let maxOff = Math.abs(A[0][1]);
    if (Math.abs(A[0][2]) > maxOff) {
      p = 0;
      q = 2;
      maxOff = Math.abs(A[0][2]);
    }
    if (Math.abs(A[1][2]) > maxOff) {
      p = 1;
      q = 2;
      maxOff = Math.abs(A[1][2]);
    }
    if (maxOff < 1e-12) break;

    const apq = A[p][q];
    const theta = (A[q][q] - A[p][p]) / (2 * apq);
    const t =
      (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(1 + theta * theta));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;
    const tau = s / (1 + c);

    A[p][p] -= t * apq;
    A[q][q] += t * apq;
    A[p][q] = 0;
    A[q][p] = 0;

    const r = 3 - p - q;
    const arp = A[r][p];
    const arq = A[r][q];
    A[r][p] = A[p][r] = arp - s * (arq + tau * arp);
    A[r][q] = A[q][r] = arq + s * (arp - tau * arq);

    for (let k = 0; k < 3; k++) {
      const vkp = V[k][p];
      const vkq = V[k][q];
      V[k][p] = vkp - s * (vkq + tau * vkp);
      V[k][q] = vkq + s * (vkp - tau * vkq);
    }
  }

  let minIdx = 0;
  if (A[1][1] < A[minIdx][minIdx]) minIdx = 1;
  if (A[2][2] < A[minIdx][minIdx]) minIdx = 2;

  const axle = new THREE.Vector3(V[0][minIdx], V[1][minIdx], V[2][minIdx]);
  if (axle.lengthSq() < 1e-8) return UNIT_X.clone();
  axle.normalize();
  if (axle.x < 0) axle.negate();
  // Guard contro geometrie degenerate: camber/toe F1 reali restano sempre ampiamente entro ±25°
  if (axle.x < 0.9) return UNIT_X.clone();
  return axle;
}

export const TARGET_F1_WIDTH_M = 1.90;
export const TARGET_F1_WHEELBASE_M = 3.40;
export const TARGET_F1_LENGTH_M = 5.32;
const BASE_FALLBACK_TEAM_ID = 'ferrari';
export const FERRARI_MODEL_KEY_STORAGE = 'gioco_f1_ferrari_model_v1';

export function normalizeFerrariModelVariant(variant) {
  return normalizeTeamModelVariant('ferrari', variant) || 'sf26';
}

export function loadSavedFerrariModelVariant() {
  return loadSavedTeamModelVariants().ferrari || 'sf26';
}

export function saveFerrariModelVariant(variant) {
  return saveTeamModelVariant('ferrari', variant) || 'sf26';
}

export function resolveCarTemplateKey(teamId, modelVariant = null) {
  const canonicalId = resolveCanonicalTeamId({ teamId });
  const saved = modelVariant ?? (getDefaultModelForTeam(canonicalId) ? loadSavedTeamModelVariants()[canonicalId] : null);
  return getTemplateKeyForTeamAndVariant(canonicalId, saved);
}

/** @type {Map<string, object>} Registry multi-team `Map<teamId, CarTemplate>` */
const CAR_TEMPLATE_REGISTRY = new Map();
/** @type {Map<string, Promise<object | null>>} */
const CAR_TEMPLATE_PROMISES = new Map();
/** @type {Map<string, object>} Registry LOD1 per auto AI distanti (> 48 m) */
const CAR_LOD1_REGISTRY = new Map();
/** @type {Map<string, Promise<object | null>>} */
const CAR_LOD1_PROMISES = new Map();
/** @type {Map<string, Set<Function>>} */
const TEAM_UPGRADE_LISTENERS = new Map();
const FALLBACK_UPGRADE_LISTENERS = new Set();

let glbTemplate = null;
let sharedContactShadowTexture = null;

/**
 * Filtra mesh accessorie non appartenenti alla monoposto presenti in alcuni GLB Sketchfab
 * (es. meccanici in griglia, ombrello, laptop, cerchioni motion-blur duplicati su Alpine/VCARB).
 */
function isIgnoredExtraMesh(matName, nodeName = '', teamId = '') {
  const m = String(matName || '').toLowerCase();
  const n = String(nodeName || '').toLowerCase();
  if (
    /^(rt_driversuit|rt_gloves|rt_driver_face|gadgets_meccanico|umbrella_|laptop_|wind$|wind_in$|rim_blurred$|ext_rim_blur|rim_blur|williamsrim_blur)/.test(m)
  ) {
    return true;
  }
  if (/^(meca|mecanic|rim_blur_)/.test(n)) {
    return true;
  }
  // Ferrari F60 GLB includes both Massa (#3) and Raikkonen (#4) overlapping bodies
  if (teamId === 'ferrari_f60' && /^fer04_body_hi/.test(n)) {
    return true;
  }
  // Ferrari SF71H GLB includes a low-res duplicate cockpit/steering wheel (`Cockpit_LR.001`) behind the high-res wheel
  if (teamId === 'ferrari_sf71h' && /^cockpit_lr/i.test(m)) {
    return true;
  }
  // Ferrari 296 GT3 GLB includes baked-in static white/grey driver hands & forearms (`Object_104`, `mat_215`)
  if (teamId === 'ferrari_296_gt3' && /^mat_215$/i.test(m)) {
    return true;
  }
  // Ferrari 499P GLB includes low-poly duplicate interior LOD nodes (Object_502..577) overlapping high-poly cockpit
  if (teamId === 'ferrari_499p') {
    const numMatch = n.match(/^object_(\d+)$/);
    if (numMatch) {
      const idx = Number(numMatch[1]);
      if (idx >= 502 && idx <= 577) return true;
    }
  }
  // BMW M4 GT3 Full Carbon includes duplicate low-res cockpit/steering wheel mesh (`COCKPIT_LR`, Object_50)
  if (teamId === 'bmw_m4_gt3_carbon_2022' && /^cockpit_lr/i.test(m)) {
    return true;
  }
  return false;
}

function isAiSkipBodyRole(matName) {
  if (AI_SKIP_BODY_MATERIALS.has(matName)) return true;
  const m = String(matName || '').toLowerCase();
  return /^(gp21_cinture|cockpit_|rtt_cinture|rtt_cockpit|headrest_pads|glass)/.test(m) || /_mirror/.test(m);
}

const RB16B_TIRE_MATERIALS = new Set([
  'material_25',
  'material_26',
  'material_27',
  'material_29',
  'material_30',
  'material_31',
  'material_32',
  'material_33',
]);

const NON_F1_TARGET_LENGTHS_M = Object.freeze({
  alfa_romeo_t33_2: 4.35,
  bugatti_eb110_lm: 4.49,
  bmw_m3_touring_24h: 4.80,
  lamborghini_huracan_gt3: 4.56,
  mercedes_amg_gt3: 4.65,
  mazda_787b_1991: 4.78,
  peugeot_9x8_evo_2024: 5.00,
  cadillac_v_series_r_2023: 5.10,
  ferrari_296_gt3: 4.56,
  porsche_992_gt3_r_2024: 4.62,
  bmw_m4_gt3_2022: 5.02,
  bmw_m4_gt3_carbon_2022: 5.02,
  corvette_c8r_gt3_tf_sport: 4.63,
  audi_r8_lms_gt3_2019: 4.57,
  mclaren_720s_gt3_2020: 4.66,
});

const BUGATTI_WHEEL_SPIN_MATS = new Set([
  'facia_alloy.006_2',
  'facia_alloy.006_3',
  'facia_alloy.006_5',
]);

function isWheelSpinRole(matName, nodeName = '', teamId = '') {
  if (WHEEL_SPIN_MATERIALS.has(matName)) return true;
  const m = String(matName || '').toLowerCase();
  const n = String(nodeName || '').toLowerCase();
  // Red Bull RB16B exports outer tire tread & sidewall meshes under generic Material_25..33 names
  if (teamId === 'red_bull_rb16b' && RB16B_TIRE_MATERIALS.has(m)) {
    return true;
  }
  // Bugatti EB110 LM exports wheels under generic facia_alloy.006_* material names
  if (teamId === 'bugatti_eb110_lm' && BUGATTI_WHEEL_SPIN_MATS.has(m)) {
    return true;
  }
  // New Sketchfab F1/WEC/GT3 wheel rules
  if (teamId === 'ferrari_312t_1976') {
    return /^(tire|rim)[13]mtl$/.test(m);
  }
  if (teamId === 'ferrari_f2004') {
    return /^(treadlrtread|sidelrside|rimlfsub)/.test(m);
  }
  if (teamId === 'lotus_72d_1972') {
    return m.startsWith('rims__') || m.startsWith('tyres__');
  }
  if (teamId === 'mclaren_mp423_2008') {
    return (
      m.startsWith('tread') ||
      m === 'side' ||
      m.startsWith('rim') ||
      /^(tread|side|rim_blur|outer_ring|ring|mp423_tire_opt)_/i.test(n)
    );
  }
  if (teamId === 'mazda_787b_1991') {
    return m === 'tire' || m.startsWith('rims') || m === 'rim_buxiugang';
  }
  if (teamId === 'peugeot_9x8_evo_2024') {
    return m === 'ext_tires' || m.startsWith('ext_rim');
  }
  if (teamId === 'cadillac_v_series_r_2023') {
    return m === 'ext_tyres' || m.startsWith('ext_rim');
  }
  if (teamId === 'porsche_992_gt3_r_2024') {
    return m.startsWith('mi_tyre_flex') || m.startsWith('ext_rim');
  }
  if (teamId === 'mclaren_720s_gt3_2020') {
    return m === 'tyre' || m === 'ext_rim' || m === 'rim_blurred' || m === 'rim_0';
  }
  if (teamId === 'bmw_m4_gt3_2022' || teamId === 'audi_r8_lms_gt3_2019') {
    return m.includes('wheel1a_3d') && !/caliper|calliper|disc|brake/.test(m);
  }
  if (teamId === 'bmw_m4_gt3_carbon_2022') {
    return m === 'ext_tyre.006' || m === 'ext_rim';
  }
  if (teamId === 'corvette_c8r_gt3_tf_sport') {
    return false; // handled strictly via parent node names (`Wheel-Wheel-*`, `Tire-*`, etc.)
  }
  if (teamId === 'ferrari_296_gt3') {
    return m === 'mat_36' || m === 'mat_75';
  }
  // Exclude Renault R25 carbon steering wheel (`RENAULTWHEELCARBON`), Ferrari F60 steering wheel (`fer_wheel`, `FERWHEEL`),
  // road/GT3 steering wheels, and stationary aero wheel covers (`fer_cov_*`)
  if (/^renaultwheel/.test(m) || /^fer_wheel|^ferwh|^fer_cov_|^fercov|steering_wheel|steeringwheel|int_steer/.test(n) || /^ferwh|^fercov|steering_wheel|int_steer/.test(m)) {
    return false;
  }
  // Exclude brake discs / calipers explicitly (even when inside wheel node hierarchies like RB16B / 499P / GT3)
  if (/^(disc|brake_disk|caliper|ext_disc|ext_caliper|f2002_disc|f2002_caliper|rotor|m_calipers|plasticetrier|chromeetrier|mlogosetrier)/.test(m) || /(oreca_03_caliper|oreca_03a_disc|hub_caliper_|^disc_|brake_caliper|brake_disc|caliper_inst|_rotor)/.test(n)) {
    return false;
  }
  if (
    m.includes('wheel_hub') ||
    m === 'force_india_wheel' ||
    m === 'hub_nut' ||
    m === 'hub.001' ||
    m === 'tyre_tread' ||
    m === 'tyre_sides' ||
    m === 'treadbs' ||
    m === 'ring_fer' ||
    m === 'rim_fer' ||
    m === 'tirewall' ||
    m.startsWith('williamshub') ||
    m.startsWith('williamsrim') ||
    m.startsWith('williamsspoke') ||
    m.startsWith('treadmh') ||
    m.startsWith('rim_blur') ||
    m.startsWith('rim_logos') ||
    m.startsWith('rim_alpha') ||
    m.startsWith('rim_decals') ||
    m.startsWith('rimaccents') ||
    m.startsWith('ext_rim_blur') ||
    m.startsWith('ext_rim') ||
    m.startsWith('inner_rim') ||
    m.startsWith('outer_rim') ||
    m.startsWith('ext_tyre') ||
    m.startsWith('mi_tyre_') ||
    m.includes('mm_tyre') ||
    m.includes('mm_wheel') ||
    m.includes('evo_tyre_inst') ||
    m.includes('evo_rim_inst') ||
    m === 'rims' ||
    m === 'wheels' ||
    m.startsWith('tread_medium') ||
    m.startsWith('sidewall') ||
    m.startsWith('tire_tread') ||
    m.startsWith('tire_sides') ||
    m.startsWith('rtt_tire')
  ) {
    return true;
  }
  if (/(tyre|tire|wheel|rim|pirelli|rubber)/.test(m) && !/(steering|sw_|ferwh|brake|disc|caliper|wing|body|paint|decal|steer|trim|weatherstrip|rotor)/.test(m)) {
    return true;
  }
  if (/^(rim|tyre|tire|f60_tire|g_tyre|geo_tyre|wheel_fr|wheel_fl|wheel_br|wheel_bl|rim_rr|rim_lr|rim_lf|rim_rf)([_ -]|$)/i.test(n)) {
    return true;
  }
  if (/(^|[_ -])(wheel|tyre|tire|rim)([_ -]|$)/.test(n) && !/(steering|sw|cockpit|fer_wheel|decals|steeringwheel)/.test(n)) {
    return true;
  }
  return false;
}

function isWheelBrakeRole(matName, nodeName = '') {
  if (WHEEL_BRAKE_MATERIALS.has(matName)) return true;
  const m = String(matName || '').toLowerCase();
  const n = String(nodeName || '').toLowerCase();
  return (
    /^(discs|brake_disc|brake_disk|brake_caliper|brakedisc|caliper|brake\.001|ext_disc|ext_caliper|f2002_disc|f2002_caliper|rotor\.|m_calipers|plasticetrier|chromeetrier|mlogosetrier)/.test(m) ||
    /(brake_disc|brake_disk|caliper|fer_brake_|oreca_03_caliper|oreca_03a_disc|^disc_(fr|fl|br|bl)|sm_brake_|sm_disk_|mm_rotor|brake_disc_inst|caliper_inst)/.test(n)
  );
}

function isNonSteeringCockpitRole(matName, nodeName = '') {
  const m = String(matName || '').toLowerCase();
  const n = String(nodeName || '').toLowerCase();
  if (
    (/(glass|windscreen|visor|cinture|harness|seatbelt)/.test(m) &&
      !/(steer_glass|display_glass)/.test(m)) ||
    (/(windscreen|glass|cinture|belt)/.test(n) &&
      !/(steer_glass|display_glass)/.test(n))
  ) {
    return true;
  }
  // Il cromo puro dell'abitacolo/cinture (`chrome`, `chrome.002`) non fa parte del volante (il cromo volante è `*_sw_chrome`)
  if (/^chrome(\.\d+)?$/.test(m) && !/(steering|volante|sw_)/.test(n)) {
    return true;
  }
  return false;
}

function isSteeringLcdMaterialRole(matName, teamId = '') {
  const m = String(matName || '').toLowerCase();
  if (teamId === 'renault_r25' && m === 'material') return true;
  if (teamId === 'bmw_m4_gt3_carbon_2022' && m === 'display') return false; // fixed dash screen, NOT on wheel
  return /(^|_)lcd($|_|\.)|^lcd_|^display$/.test(m);
}

function isSteeringShiftLedMaterialRole(matName) {
  const m = String(matName || '').toLowerCase();
  return /^(vehicle_revs|rev_lights|clearled|plastic_interior\.002)/.test(m);
}

function isSteeringStaticOverlayRole(matName) {
  const m = String(matName || '').toLowerCase();
  return /^(kers_|whitelight|tag_drs_on|clearled_pre)/.test(m);
}

function isSteeringWheelRole(matName, nodeName = '', teamId = '') {
  if (STEERING_WHEEL_MATERIALS.has(matName)) return true;
  if (isNonSteeringCockpitRole(matName, nodeName)) return false;
  const m = String(matName || '').toLowerCase();
  const n = String(nodeName || '').toLowerCase();
  // Non-F1 vehicles: keep explicit steering wheel parts strictly separate from fixed dashboard screens
  if (teamId === 'lamborghini_huracan_gt3') {
    return m === 'steer_alcantara' || m === 'int_steer' || m === 'int_steer_carbon';
  }
  if (teamId === 'bmw_m3_touring_24h') {
    return m === 'int_steer_carbon_forged' || m === 'int_steer' || m === 'lcdsteer' || /^led_steer_/.test(m) || /^led_steer_/.test(n);
  }
  if (teamId === 'bmw_m4_gt3_carbon_2022') {
    return m === 'int_steer_carbon_forged' || m === 'int_steer' || m === 'led_steer_0' || m === 'btn_stter';
  }
  if (teamId === 'corvette_c8r_gt3_tf_sport') {
    return false; // handled strictly via Cockpit-* parent node names
  }
  if (teamId === 'mercedes_amg_gt3') {
    return m === 'mi_mercedes_amg_gt3_evo_steering_wheel_inst' || m === 'mi_carbon_fiber_tile_tow_normalmap_steering_wheel';
  }
  if (teamId === 'bugatti_eb110_lm') {
    return n === 'object_178' || n === 'object_176';
  }
  if (teamId === 'alfa_romeo_t33_2') {
    return m === 'int_steer_badge.003';
  }
  // New Sketchfab F1/WEC/GT3 steering wheel rules
  if (teamId === 'ferrari_f2004') {
    return /^meshpart(64|67|68|70)mtl\.001$/.test(m);
  }
  if (teamId === 'ferrari_296_gt3') {
    return m === 'mat_225';
  }
  if (teamId === 'lotus_72d_1972') {
    return /geo_steer/.test(n) && !/circle_003|cylinder_020/.test(n);
  }
  if (teamId === 'mclaren_mp423_2008') {
    return (/steer_hr|mcl22_swheel/.test(n) || m.startsWith('steeringwheel') || m === 'steer_carbon') && !/mp423_body/.test(n);
  }
  if (teamId === 'mclaren_mp44_1988') {
    return (/steer_hr|^steer_/.test(n)) && !/susp_steer|arm_steer|center_steer/.test(n);
  }
  if (teamId === 'mazda_787b_1991') {
    return (/steer_hr|steeringwheel/.test(n) && !/_lr/.test(n)) || m === 'steerrim' || m === 'steeringseam';
  }
  if (teamId === 'cadillac_v_series_r_2023') {
    return (
      /steer_hr|steer_decals|steer_buttons|steer_glass|steer_carbon|steer_color|display_glass|ledpit|rpmled/.test(n) ||
      /^(steer_decals|steer_button|steer_display|steer_carbon|steer_color|display_glass|ledgreen|ledyellow|ledred)$/.test(m)
    );
  }
  if (teamId === 'peugeot_9x8_evo_2024') {
    // Captured strictly via the STEER_HR hierarchy check (`inSteerHr`) so fixed dashboard
    // `DISPLAY2_glass` (`INT_GLASS_STEER`) and duplicate `STEER_LR` never leak into the wheel.
    return false;
  }
  if (teamId === 'porsche_992_gt3_r_2024') {
    return /steer_hr/.test(n) || /^(int_steer|steer_plastic)/.test(m);
  }
  if (teamId === 'mclaren_720s_gt3_2020') {
    return /steer_hr|int_steer|int_shifter/.test(n) || /^int_steer/.test(m);
  }
  // Ferrari 499P dashboard displays/shift-lights are fixed to the chassis, NOT the steering wheel
  if (teamId === 'ferrari_499p' && /^(display2|shift_lights|display_transparente)/.test(m)) {
    return false;
  }
  // Ferrari F2001 dedicated steering wheel LEDs & carbon paddle backing plate
  if (teamId === 'ferrari_f2001' && (m === 'int_leds.001' || m === 'int_carbon1mult250.001' || m === 'steer_glass.001')) {
    return true;
  }
  // Renault R25 Alcantara steering rim & LCD strip (node `Object_13`, mesh `Object_9`, mat `material`)
  if (
    teamId === 'renault_r25' &&
    (m === 'alc.002' || m === 'renaultwheelcarbon' || (m === 'material' && (n === 'object_13' || n === 'object_9')))
  ) {
    return true;
  }
  // Red Bull RB16B steering wheel carbon body, LEDs, LCD & backing plate
  if (teamId === 'red_bull_rb16b' && (m === 'toro_rosso_carbon4' || m === 'kers_brown' || m === 'black.002' || m === 'mesh_1754.rip' || (m === 'material' && n === 'object_130'))) {
    return true;
  }
  if (
    /(^|_)(sw|sw_carbon|sw_decals|sw_handles|sw_buttons|sw_chrome|sw_qr|sw_white|sw_plastic|sw_switches|sw_metal|lcd)($|_|\.)/.test(m) ||
    /^(clearled|clared|kers_|indicator|rev_lights|vehicle_revs|tag_drs_on|whitelight|gp21_lcd|generic_lcd|generics_lcd|lcd_|963_sw_carbon|963_clearled|display$|logo_cos$|renaultbuttons|renaultwheelcarbon|renaultswhl|int_steer_carbon|int_steer_decals|int_steer_details_plastic|int_steer_rubber|f2002_steer0_color|steer_cf|steer_glass|steer_leather|steer_plastic|steer_wheel_decals|steer_details|steer_lcd|steer_led_rpm_l|toro_rosso_steeringwheel)/.test(m)
  ) {
    return true;
  }
  if (/(steering|volante|cockpit_wheel|ferwh)/.test(m) || /(steering_wheel|steeringwheel|volante|fer_wheel|steer_hr)/.test(n)) {
    return !/int_steer_details_metal|steeringarm/.test(m) && !/steeringarm/.test(n);
  }
  return false;
}

function isTireTreadRole(matName) {
  const m = String(matName || '').toLowerCase();
  return (
    m === 'tyre_tread' ||
    m.startsWith('tread_medium') ||
    m.startsWith('tire_tread') ||
    m.startsWith('rtt_tire_tread') ||
    (m.includes('tread') && (m.includes('tyre') || m.includes('tire')))
  );
}

function isTireSidewallRole(matName) {
  const m = String(matName || '').toLowerCase();
  return (
    m === 'tyre_sides' ||
    m.startsWith('sidewall') ||
    m.startsWith('tire_sides') ||
    m === 'rtt_tire' ||
    (m.includes('side') && (m.includes('tyre') || m.includes('tire')))
  );
}

const RB16B_TREAD_MATERIALS = new Set([
  'material_26', // FL tread
  'material_29', // FR tread
  'material_30', // RR tread
  'material_33', // RL tread
]);

/**
 * Identifies the circular tire mesh used strictly as geometric/PCA reference
 * for wheel centering and axle alignment without renaming its original material
 * (preserving authentic per-wheel GLB textures on classic/WEC models).
 */
function isWheelRefTireRole(matName, teamId = '') {
  const m = String(matName || '').toLowerCase();
  if (teamId === 'red_bull_rb16b') {
    return RB16B_TREAD_MATERIALS.has(m);
  }
  if (teamId === 'bugatti_eb110_lm') {
    return m === 'facia_alloy.006_3';
  }
  if (teamId === 'lamborghini_huracan_gt3') {
    return m === 'mi_tyre_flex_dry_l';
  }
  if (teamId === 'mercedes_amg_gt3') {
    return m === 'mi_mercedes_amg_gt3_evo_tyre_inst';
  }
  if (teamId === 'ferrari_312t_1976') {
    return m === 'tire1mtl' || m === 'tire3mtl';
  }
  if (teamId === 'ferrari_f2004') {
    return m.startsWith('treadlrtread');
  }
  if (teamId === 'lotus_72d_1972') {
    return m.startsWith('tyres__');
  }
  if (teamId === 'mclaren_mp423_2008') {
    return m.startsWith('tread');
  }
  if (teamId === 'mazda_787b_1991') {
    return m === 'tire';
  }
  if (teamId === 'peugeot_9x8_evo_2024') {
    return m === 'ext_tires';
  }
  if (teamId === 'cadillac_v_series_r_2023') {
    return m === 'ext_tyres';
  }
  if (teamId === 'porsche_992_gt3_r_2024') {
    return m.startsWith('mi_tyre_flex');
  }
  if (teamId === 'mclaren_720s_gt3_2020') {
    return m === 'tyre';
  }
  if (teamId === 'bmw_m4_gt3_2022' || teamId === 'audi_r8_lms_gt3_2019') {
    return m.includes('wheel1a_3d');
  }
  if (teamId === 'bmw_m4_gt3_carbon_2022') {
    return m === 'ext_tyre.006';
  }
  if (teamId === 'corvette_c8r_gt3_tf_sport') {
    return m === 'tire';
  }
  if (teamId === 'ferrari_296_gt3') {
    return m === 'mat_36';
  }
  return (
    m === 'treadbs' ||
    m.startsWith('ext_tyre') ||
    /^tyre(\.\d+)?$/.test(m)
  );
}

function isNumbersMaterialRole(matName) {
  const m = String(matName || '').toLowerCase();
  return (
    FERRARI_NUMBER_MATERIALS.has(matName) ||
    m === 'numbers' ||
    m.endsWith('_numbers') ||
    /_number_\d+/i.test(m)
  );
}

function extractNativeCarNumber(matName) {
  const match = String(matName || '').match(/_number_(\d+)/i);
  if (match) return match[1];
  if (String(matName || '').toLowerCase() === 'numbers') return '44';
  return null;
}

function isTransparentDecalRole(matName) {
  if (TRANSPARENT_DECAL_MATERIALS.has(matName)) return true;
  const m = String(matName || '').toLowerCase();
  if (m === 'decals_noalpha') return false;
  return (
    m === 'rb_paint' ||
    /(^|_)decals?(\.|$|_)/.test(m) ||
    isNumbersMaterialRole(matName) ||
    /^glass(\.|$)/.test(m)
  );
}

function isPrimaryPaintRole(matName) {
  const m = String(matName || '').toLowerCase();
  if (m === 'rb_paint') return false;
  return (
    m === 'sf25_paints' ||
    m === 'ferrarietop' ||
    m === 'ferrari_left' ||
    m === 'ferrari_right' ||
    m.startsWith('wccarbody') ||
    m.startsWith('body.001') ||
    m === 'body' ||
    m === 'main' ||
    m.startsWith('ext_body_main') ||
    m.startsWith('ext_body_nose_cone') ||
    /_paints?(\.\d+)?$/.test(m) ||
    m === 'car_chassis' ||
    m.startsWith('chasis')
  );
}

function isTylerDaveCarScene(gltfScene) {
  let hasTylerMat = false;
  let hasSf25Mat = false;
  gltfScene.traverse((child) => {
    if (!child.isMesh) return;
    const mat = Array.isArray(child.material) ? child.material[0] : child.material;
    const name = String(mat?.name || '');
    if (name === 'sf25_paints' || name === 'sf25_decals' || name === 'sf25_wheel_hub') {
      hasSf25Mat = true;
      hasTylerMat = true;
    } else if (
      name === 'tyre_tread' ||
      name === 'tyre_sides' ||
      /^discs(\.\d+)?$/i.test(name) ||
      /_paints?(\.\d+)?$/i.test(name) ||
      /_wheel_hub(\.\d+)?$/i.test(name) ||
      /^tread_medium/i.test(name)
    ) {
      hasTylerMat = true;
    }
  });
  return { hasTylerMat, hasSf25Mat };
}

/**
 * Calcola la matrice di normalizzazione nello spazio vettura FIA 2026
 * (`+Z` muso, `-Z` retrotreno, `+Y` alto con appoggio gomme a `Y = 0`, larghezza `1.90 m`,
 * passo `3.40 m`) sia per la famiglia `Tyler_Dave` sia per GLB generici di terze parti.
 */
function computeNormalizationMatrix(gltfScene, { hasTylerMat, hasSf25Mat }, teamId = '') {
  gltfScene.updateMatrixWorld(true);

  if (hasSf25Mat) {
    // Calibrazione esatta sub-millimetrica verificata della Ferrari SF-26 (passo 3.40 m, larghezza 1.90 m)
    return {
      isTylerDaveFamily: true,
      useMeshMatrixWorld: false,
      toCarSpace: new THREE.Matrix4()
        .makeTranslation(0, 0.0257, 0)
        .multiply(new THREE.Matrix4().makeScale(GLB_SCALE_X, GLB_SCALE_YZ, GLB_SCALE_YZ))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)),
    };
  }

  // Analizza il bounding box grezzo di tutte le mesh vettura (escludendo meccanici/ombrello/blur)
  const rawBox = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  const meshCountRef = { count: 0 };

  gltfScene.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    const mat = Array.isArray(child.material) ? child.material[0] : child.material;
    if (isIgnoredExtraMesh(mat?.name || '', child.name || '', teamId)) return;
    child.geometry.computeBoundingBox();
    if (!child.geometry.boundingBox) return;
    tmpBox.copy(child.geometry.boundingBox).applyMatrix4(child.matrixWorld);
    rawBox.union(tmpBox);
    meshCountRef.count++;
  });

  if (rawBox.isEmpty() || meshCountRef.count === 0) {
    return {
      isTylerDaveFamily: Boolean(hasTylerMat),
      useMeshMatrixWorld: true,
      toCarSpace: new THREE.Matrix4(),
    };
  }

  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  // 1. Determina la rotazione d'asse per portare lunghezza su Z, altezza su Y e larghezza su X
  const rotMat = new THREE.Matrix4();
  const isZUpBlender = hasTylerMat && rawSize.y > rawSize.z * 1.45 && rawSize.y > rawSize.x * 1.45;
  if (isZUpBlender) {
    rotMat.makeRotationX(Math.PI / 2);
  } else {
    const dims = [
      { axis: 'x', size: rawSize.x },
      { axis: 'y', size: rawSize.y },
      { axis: 'z', size: rawSize.z },
    ].sort((a, b) => b.size - a.size);
    const lengthAxis = dims[0].axis;
    const heightAxis = dims[2].axis;

    if (lengthAxis === 'x' && heightAxis === 'y') {
      rotMat.makeRotationY(-Math.PI / 2);
    } else if (lengthAxis === 'y' && heightAxis === 'z') {
      rotMat.makeRotationX(Math.PI / 2);
    } else if (lengthAxis === 'x' && heightAxis === 'z') {
      rotMat
        .makeRotationX(Math.PI / 2)
        .multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2));
    }
  }

  // 1b. Verifica polarità muso (+Z avanti vs -Z indietro): su qualsiasi F1 la parte alta
  //     (airbox + alettone posteriore, Y > 65% dell'altezza) si trova sempre nella metà posteriore (-Z).
  let highZSum = 0;
  let highZCount = 0;
  const preCheckBox = new THREE.Box3();
  gltfScene.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    const mat = Array.isArray(child.material) ? child.material[0] : child.material;
    if (isIgnoredExtraMesh(mat?.name || '', child.name || '', teamId)) return;
    const m = new THREE.Matrix4().multiplyMatrices(rotMat, child.matrixWorld);
    tmpBox.copy(child.geometry.boundingBox).applyMatrix4(m);
    preCheckBox.union(tmpBox);
  });
  if (!preCheckBox.isEmpty()) {
    const preSize = new THREE.Vector3();
    const preCenter = new THREE.Vector3();
    preCheckBox.getSize(preSize);
    preCheckBox.getCenter(preCenter);
    const highYThresh = preCheckBox.min.y + preSize.y * 0.68;
    const vTmp = new THREE.Vector3();
    gltfScene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const mat = Array.isArray(child.material) ? child.material[0] : child.material;
      if (isIgnoredExtraMesh(mat?.name || '', child.name || '', teamId)) return;
      const pos = child.geometry.getAttribute('position');
      if (!pos) return;
      const m = new THREE.Matrix4().multiplyMatrices(rotMat, child.matrixWorld);
      const step = Math.max(1, Math.floor(pos.count / 250));
      for (let i = 0; i < pos.count; i += step) {
        vTmp.fromBufferAttribute(pos, i).applyMatrix4(m);
        if (vTmp.y >= highYThresh) {
          highZSum += vTmp.z;
          highZCount++;
        }
      }
    });
    if (highZCount > 10 && highZSum / highZCount > preCenter.z + preSize.z * 0.04 && teamId !== 'ferrari_f2001' && !isNonF1TemplateKey(teamId)) {
      rotMat.premultiply(new THREE.Matrix4().makeRotationY(Math.PI));
    }
    if (teamId === 'mercedes_amg_gt3') {
      // AMG GT3 Evo GLB has nose oriented along +X; rotate -90° around Y so nose faces +Z and LHD steering sits at +X
      rotMat.makeRotationY(-Math.PI / 2);
    }
  }

  // 2. Valuta il bounding box orientato per calcolare scala X (1.90 m) e scala YZ (passo 3.40 m)
  const orientedBox = new THREE.Box3();
  const orientedWheelPoints = [];
  const orientedMeshBoxes = [];

  gltfScene.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    const mat = Array.isArray(child.material) ? child.material[0] : child.material;
    if (isIgnoredExtraMesh(mat?.name || '', child.name || '', teamId)) return;
    const isWheel = isWheelSpinRole(mat?.name || '', child.name || '', teamId);
    const m = new THREE.Matrix4().multiplyMatrices(rotMat, child.matrixWorld);
    tmpBox.copy(child.geometry.boundingBox).applyMatrix4(m);
    orientedBox.union(tmpBox);
    orientedMeshBoxes.push({ child, box: tmpBox.clone(), isWheel });
    if (isWheel) {
      const c = new THREE.Vector3();
      tmpBox.getCenter(c);
      orientedWheelPoints.push({ box: tmpBox.clone(), center: c });
    }
  });

  const orientedSize = new THREE.Vector3();
  const orientedCenter = new THREE.Vector3();
  orientedBox.getSize(orientedSize);
  orientedBox.getCenter(orientedCenter);

  // Fallback geometrico per GLB con nomi materiale generici (es. `Material.003` su VCARB01):
  // rileva la mesh ruote che poggia a terra (`minY` sul suolo, altezza ~60% auto, larghezza >85% auto)
  const geometricWheelMeshes = new Set();
  if (orientedWheelPoints.length === 0 && orientedSize.y > 1e-4 && orientedSize.x > 1e-4) {
    for (const entry of orientedMeshBoxes) {
      const b = entry.box;
      const bSpanX = b.max.x - b.min.x;
      const bSpanY = b.max.y - b.min.y;
      const touchesGround = b.min.y <= orientedBox.min.y + orientedSize.y * 0.06;
      const isTireHeight = bSpanY > orientedSize.y * 0.42 && bSpanY < orientedSize.y * 0.72;
      const isFullTrackWidth = bSpanX > orientedSize.x * 0.85;
      if (touchesGround && isTireHeight && isFullTrackWidth) {
        geometricWheelMeshes.add(entry.child);
        const c = new THREE.Vector3();
        b.getCenter(c);
        orientedWheelPoints.push({ box: b, center: c });
      }
    }
  }

  // Stima passo grezzo dai centri delle ruote (split anteriore/posteriore attorno a orientedCenter.z)
  let frontWheelZSum = 0;
  let frontWheelCount = 0;
  let rearWheelZSum = 0;
  let rearWheelCount = 0;
  let wheelOuterWidth = 0;

  if (orientedWheelPoints.length > 0) {
    let wMinX = Infinity;
    let wMaxX = -Infinity;
    for (const wp of orientedWheelPoints) {
      if (wp.box.min.x < wMinX) wMinX = wp.box.min.x;
      if (wp.box.max.x > wMaxX) wMaxX = wp.box.max.x;
    }
    wheelOuterWidth = Math.max(0, wMaxX - wMinX);

    gltfScene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const mat = Array.isArray(child.material) ? child.material[0] : child.material;
      if (isIgnoredExtraMesh(mat?.name || '', child.name || '', teamId)) return;
      if (!isWheelSpinRole(mat?.name || '', child.name || '', teamId) && !geometricWheelMeshes.has(child)) return;
      const pos = child.geometry.getAttribute('position');
      if (!pos) return;
      const m = new THREE.Matrix4().multiplyMatrices(rotMat, child.matrixWorld);
      const v = new THREE.Vector3();
      const step = Math.max(1, Math.floor(pos.count / 400));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m);
        if (v.z >= orientedCenter.z) {
          frontWheelZSum += v.z;
          frontWheelCount++;
        } else {
          rearWheelZSum += v.z;
          rearWheelCount++;
        }
      }
    });
  }

  const rawWidth = wheelOuterWidth > orientedSize.x * 0.65 ? wheelOuterWidth : orientedSize.x;
  const nonF1TargetLen = NON_F1_TARGET_LENGTHS_M[teamId] || 0;
  let scaleX;
  let scaleYZ;
  if (nonF1TargetLen > 0 && orientedSize.z > 1e-4) {
    // Keep 1:1 authentic real-world aspect ratio for all WEC / GT3 / Street cars
    const uniformScale = nonF1TargetLen / orientedSize.z;
    scaleX = uniformScale;
    scaleYZ = uniformScale;
  } else {
    scaleX = rawWidth > 1e-4 ? TARGET_F1_WIDTH_M / rawWidth : 1.0;

    let rawWheelbase = 0;
    let rawWheelMidZ = orientedCenter.z;
    if (frontWheelCount > 8 && rearWheelCount > 8) {
      const fz = frontWheelZSum / frontWheelCount;
      const rz = rearWheelZSum / rearWheelCount;
      rawWheelbase = Math.abs(fz - rz);
      rawWheelMidZ = (fz + rz) * 0.5;
    }

    scaleYZ =
      rawWheelbase > orientedSize.z * 0.4 && rawWheelbase < orientedSize.z * 0.9
        ? TARGET_F1_WHEELBASE_M / rawWheelbase
        : orientedSize.z > 1e-4
          ? TARGET_F1_LENGTH_M / orientedSize.z
          : scaleX;

    if (!Number.isFinite(scaleYZ) || scaleYZ <= 0) scaleYZ = scaleX;
    // Update rawWheelMidZ for F1 placement
    var _f1MidZ = rawWheelMidZ;
  }
  const rawWheelMidZFinal = typeof _f1MidZ === 'number' ? _f1MidZ : orientedCenter.z;

  const targetMidZ = nonF1TargetLen > 0 ? 0.0 : -0.235;
  const transX = -orientedCenter.x * scaleX;
  const transY = -orientedBox.min.y * scaleYZ;
  const transZ = targetMidZ - rawWheelMidZFinal * scaleYZ;

  const toCarSpace = new THREE.Matrix4()
    .makeTranslation(transX, transY, transZ)
    .multiply(new THREE.Matrix4().makeScale(scaleX, scaleYZ, scaleYZ))
    .multiply(rotMat);

  return {
    isTylerDaveFamily: Boolean(hasTylerMat),
    useMeshMatrixWorld: true,
    geometricWheelMeshes,
    toCarSpace,
  };
}

export const CAR_VISUAL_CONFIG = {
  contactShadowY: 0.024,
  contactShadowWidth: 2.34,
  contactShadowLength: 5.72,
  contactShadowZOffset: -0.08,
  contactShadowOpacity: 0.78,
  carEnvMapIntensity: 0.58,
};

/**
 * Crea una singola CanvasTexture radiale morbida condivisa fra tutte le 22 monoposto
 * (soft contact shadow + impronta dei 4 pneumatici per ancoraggio visivo all'asfalto).
 */
function getSharedContactShadowTexture() {
  if (sharedContactShadowTexture) return sharedContactShadowTexture;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return null;

  ctx.clearRect(0, 0, 256, 512);

  // 1. Alone morbido esterno ellittico sotto l'intera sagoma F1
  ctx.save();
  ctx.translate(128, 256);
  ctx.scale(1.0, 2.0);
  const outerGrad = ctx.createRadialGradient(0, 0, 20, 0, 0, 122);
  outerGrad.addColorStop(0.0, 'rgba(3, 5, 10, 0.88)');
  outerGrad.addColorStop(0.42, 'rgba(3, 5, 10, 0.64)');
  outerGrad.addColorStop(0.74, 'rgba(4, 7, 12, 0.24)');
  outerGrad.addColorStop(1.0, 'rgba(4, 7, 12, 0.0)');
  ctx.fillStyle = outerGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 122, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Nucleo più scuro sotto fondo piatto / pance / diffusore
  ctx.save();
  ctx.translate(128, 266);
  ctx.scale(0.68, 1.85);
  const coreGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, 96);
  coreGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.72)');
  coreGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
  coreGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 3. Quattro impronte di contatto morbide sotto le gomme (FL, FR, RL, RR)
  const tirePatches = [
    { x: 46, y: 120, rx: 28, ry: 46 },
    { x: 210, y: 120, rx: 28, ry: 46 },
    { x: 50, y: 398, rx: 32, ry: 50 },
    { x: 206, y: 398, rx: 32, ry: 50 },
  ];
  for (const patch of tirePatches) {
    ctx.save();
    ctx.translate(patch.x, patch.y);
    ctx.scale(1.0, patch.ry / patch.rx);
    const tGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, patch.rx);
    tGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.65)');
    tGrad.addColorStop(0.6, 'rgba(0, 0, 0, 0.25)');
    tGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = tGrad;
    ctx.beginPath();
    ctx.arc(0, 0, patch.rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedContactShadowTexture = tex;
  return tex;
}

function calibrateCarPbrMaterial(material) {
  if (!material) return material;

  // Anisotropia 16x universale su tutte le mappe della monoposto (elimina blur obliquo su sponsor, carbonio e gomme)
  for (const mapKey of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap']) {
    const tex = material[mapKey];
    if (tex && tex.anisotropy !== 16) {
      tex.anisotropy = 16;
      tex.needsUpdate = true;
    }
  }

  if ('envMapIntensity' in material && !material.userData?._carEnvCalibrated) {
    material.envMapIntensity = CAR_VISUAL_CONFIG.carEnvMapIntensity;
    material.userData = { ...(material.userData || {}), _carEnvCalibrated: true };
  }

  const matName = material.name || '';
  const matLower = matName.toLowerCase();
  if (!material.userData?._carCockpitCalibrated) {
    material.userData = { ...(material.userData || {}), _carCockpitCalibrated: true };
    if (matName === 'sf25_lcd' || matLower.includes('lcd')) {
      material.emissive = new THREE.Color(0xd8f1ff);
      if (material.map) material.emissiveMap = material.map;
      material.emissiveIntensity = 0.95;
      material.roughness = 0.16;
      material.metalness = 0.05;
    } else if (
      matLower === 'glass.001' ||
      (matLower === 'glass' && !material.transparent) ||
      /^(window|glassin|int_windshield|ext_windows|int_windows|windows_glass|mm_windows|uv1mat_glass|windowglass|332_team_windows|332h_team_windows|mi_mercedes_amg_gt3_evo_windows_glass_inst)/.test(matLower)
    ) {
      material.transparent = true;
      material.opacity = Math.min(material.opacity ?? 1, 0.24);
      material.depthWrite = false;
      material.roughness = 0.08;
      material.metalness = 0.1;
    } else if (matLower.startsWith('clearled') || matName === 'CLARED') {
      material.emissive = new THREE.Color(0xffffff);
      if (material.map) material.emissiveMap = material.map;
      material.emissiveIntensity = 0.85;
      material.roughness = 0.25;
    } else if (matLower.startsWith('kers_green')) {
      material.emissive = new THREE.Color(0x22c55e);
      material.emissiveIntensity = 0.65;
    } else if (matLower.startsWith('kers_red')) {
      material.emissive = new THREE.Color(0xef4444);
      material.emissiveIntensity = 0.65;
    } else if (matLower.startsWith('kers_blue')) {
      material.emissive = new THREE.Color(0x38bdf8);
      material.emissiveIntensity = 0.65;
    } else if (isPrimaryPaintRole(matName)) {
      material.roughness = 0.24;
      material.metalness = 0.12;
      if ('clearcoat' in material) {
        material.clearcoat = 0.78;
        material.clearcoatRoughness = 0.10;
      }
      if ('envMapIntensity' in material) {
        material.envMapIntensity = 0.78;
      }
    } else if (isTransparentDecalRole(matName) && !matLower.startsWith('glass')) {
      // Zero Z-fighting e aloni trasparenti preservando doubleSided originale su tutti gli 11 GLB
      material.polygonOffset = true;
      material.polygonOffsetFactor = isNumbersMaterialRole(matName) ? -3 : -2;
      material.polygonOffsetUnits = isNumbersMaterialRole(matName) ? -3 : -2;
      material.alphaTest = 0.04;
      material.side = THREE.DoubleSide;
      material.roughness = 0.26;
      material.metalness = 0.05;
      if ('clearcoat' in material) {
        material.clearcoat = 0.72;
        material.clearcoatRoughness = 0.12;
      }
      if ('envMapIntensity' in material) {
        material.envMapIntensity = 0.75;
      }
    } else if (matLower.includes('carbon') && !matLower.includes('white')) {
      material.roughness = 0.36;
      material.metalness = 0.10;
      if ('clearcoat' in material) {
        material.clearcoat = 0.26;
        material.clearcoatRoughness = 0.24;
      }
      if ('envMapIntensity' in material) {
        material.envMapIntensity = 0.58;
      }
    } else if (matName === 'sf25_carbon1_white') {
      material.roughness = 0.34;
      material.metalness = 0.04;
      if ('clearcoat' in material) {
        material.clearcoat = 0.40;
        material.clearcoatRoughness = 0.18;
      }
      if ('envMapIntensity' in material) {
        material.envMapIntensity = 0.62;
      }
    } else if (isTireSidewallRole(matName)) {
      material.roughness = 0.58;
      material.metalness = 0.04;
      if ('clearcoat' in material) {
        material.clearcoat = 0.06;
        material.clearcoatRoughness = 0.48;
      }
      if ('envMapIntensity' in material) {
        material.envMapIntensity = 0.55;
      }
    } else if (isTireTreadRole(matName)) {
      material.roughness = 0.66;
      material.metalness = 0.03;
      if ('envMapIntensity' in material) {
        material.envMapIntensity = 0.48;
      }
    } else if (matLower.includes('wheel_hub') || matName === 'force_india_wheel') {
      material.roughness = 0.28;
      material.metalness = 0.42;
      if ('clearcoat' in material) {
        material.clearcoat = 0.30;
        material.clearcoatRoughness = 0.18;
      }
      if ('envMapIntensity' in material) {
        material.envMapIntensity = 0.72;
      }
    } else if (matLower.startsWith('chrome')) {
      material.roughness = 0.14;
      material.metalness = 1.0;
      if ('envMapIntensity' in material) {
        material.envMapIntensity = 0.95;
      }
    }
    if (typeof material.roughness === 'number' && material.roughness < 0.04) {
      material.roughness = 0.04;
    }
    material.needsUpdate = true;
  }
  return material;
}

function isDefaultFerrariRed(color) {
  if (color === undefined || color === null) return false;
  if (typeof color === 'number') {
    return color === 0xdc0000 || color === 0xe10600;
  }
  if (typeof color === 'string') {
    const trimmed = color.trim().toLowerCase();
    if (trimmed === '#dc0000' || trimmed === '#e10600' || trimmed === '0xdc0000') {
      return true;
    }
  }
  try {
    TEMP_COLOR.set(color);
    const hex = TEMP_COLOR.getHex();
    return hex === 0xdc0000 || hex === 0xe10600;
  } catch {
    return false;
  }
}

/**
 * Separa una geometria ruote già portata nello spazio vettura (+Z avanti, +X sinistra)
 * nei 4 quadranti (fl, fr, rl, rr) mantenendo le coordinate nello spazio vettura
 * per consentire la centratura geometrica esatta sul bounding-box di `tyre_tread`.
 * @param {THREE.BufferGeometry} geometry
 * @returns {Partial<Record<'fl' | 'fr' | 'rl' | 'rr', THREE.BufferGeometry>>}
 */
function splitGeometryByWheelQuadrant(geometry) {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) return {};

  const indexAttr = geometry.getIndex();
  const triCount = indexAttr
    ? Math.floor(indexAttr.count / 3)
    : Math.floor(posAttr.count / 3);

  const buckets = { fl: [], fr: [], rl: [], rr: [] };
  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const cx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
    const cz = (posAttr.getZ(i0) + posAttr.getZ(i1) + posAttr.getZ(i2)) / 3;
    const key = `${cz >= 0 ? 'f' : 'r'}${cx >= 0 ? 'l' : 'r'}`;
    buckets[key].push(i0, i1, i2);
  }

  const result = {};
  const remap = new Int32Array(posAttr.count);

  for (const [quadKey, indices] of Object.entries(buckets)) {
    if (indices.length === 0) continue;

    remap.fill(-1);
    const usedVerts = [];
    const newIndices = new Array(indices.length);

    for (let i = 0; i < indices.length; i++) {
      const oldIdx = indices[i];
      let mapped = remap[oldIdx];
      if (mapped === -1) {
        mapped = usedVerts.length;
        remap[oldIdx] = mapped;
        usedVerts.push(oldIdx);
      }
      newIndices[i] = mapped;
    }

    const subGeo = new THREE.BufferGeometry();

    for (const [attrName, attr] of Object.entries(geometry.attributes)) {
      const itemSize = attr.itemSize;
      const ArrayCtor = attr.array.constructor;
      const dest = new ArrayCtor(usedVerts.length * itemSize);
      const src = attr.array;
      const stride = attr.isInterleavedBufferAttribute ? attr.data.stride : itemSize;
      const offset = attr.isInterleavedBufferAttribute ? attr.offset : 0;

      for (let k = 0; k < usedVerts.length; k++) {
        const s = usedVerts[k] * stride + offset;
        const d = k * itemSize;
        for (let c = 0; c < itemSize; c++) {
          dest[d + c] = src[s + c];
        }
      }

      subGeo.setAttribute(
        attrName,
        new THREE.BufferAttribute(dest, itemSize, attr.normalized)
      );
    }

    const indexArray =
      usedVerts.length > 65535
        ? new Uint32Array(newIndices)
        : new Uint16Array(newIndices);
    subGeo.setIndex(new THREE.BufferAttribute(indexArray, 1));
    subGeo.computeBoundingBox();
    subGeo.computeBoundingSphere();

    result[quadKey] = subGeo;
  }

  return result;
}

/**
 * Estrae i triangoli di una geometria il cui baricentro cade dentro `box` (es. corpo volante
 * fuso in una mesh carbonio della scocca come `sauber_carbon3.007` su Audi), restituendo
 * `{ inside, outside }` compattati senza vertici orfani.
 * @param {THREE.BufferGeometry} geometry
 * @param {THREE.Box3} box
 * @returns {{ inside: THREE.BufferGeometry | null, outside: THREE.BufferGeometry | null, insideTriCount: number }}
 */
function splitGeometryByBox(geometry, box) {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || !box || box.isEmpty()) {
    return { inside: null, outside: geometry, insideTriCount: 0 };
  }
  const indexAttr = geometry.getIndex();
  const triCount = indexAttr
    ? Math.floor(indexAttr.count / 3)
    : Math.floor(posAttr.count / 3);

  const inIndices = [];
  const outIndices = [];
  const { min, max } = box;

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const cx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
    const cy = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
    const cz = (posAttr.getZ(i0) + posAttr.getZ(i1) + posAttr.getZ(i2)) / 3;

    if (
      cx >= min.x && cx <= max.x &&
      cy >= min.y && cy <= max.y &&
      cz >= min.z && cz <= max.z
    ) {
      inIndices.push(i0, i1, i2);
    } else {
      outIndices.push(i0, i1, i2);
    }
  }

  if (inIndices.length === 0) {
    return { inside: null, outside: geometry, insideTriCount: 0 };
  }

  const buildSubGeo = (indices) => {
    if (indices.length === 0) return null;
    const remap = new Int32Array(posAttr.count).fill(-1);
    const usedVerts = [];
    const newIndices = new Array(indices.length);
    for (let i = 0; i < indices.length; i++) {
      const oldIdx = indices[i];
      let mapped = remap[oldIdx];
      if (mapped === -1) {
        mapped = usedVerts.length;
        remap[oldIdx] = mapped;
        usedVerts.push(oldIdx);
      }
      newIndices[i] = mapped;
    }
    const subGeo = new THREE.BufferGeometry();
    for (const [attrName, attr] of Object.entries(geometry.attributes)) {
      const itemSize = attr.itemSize;
      const ArrayCtor = attr.array.constructor;
      const dest = new ArrayCtor(usedVerts.length * itemSize);
      const src = attr.array;
      const stride = attr.isInterleavedBufferAttribute ? attr.data.stride : itemSize;
      const offset = attr.isInterleavedBufferAttribute ? attr.offset : 0;
      for (let k = 0; k < usedVerts.length; k++) {
        const s = usedVerts[k] * stride + offset;
        const d = k * itemSize;
        for (let c = 0; c < itemSize; c++) {
          dest[d + c] = src[s + c];
        }
      }
      subGeo.setAttribute(attrName, new THREE.BufferAttribute(dest, itemSize, attr.normalized));
    }
    const indexArray =
      usedVerts.length > 65535
        ? new Uint32Array(newIndices)
        : new Uint16Array(newIndices);
    subGeo.setIndex(new THREE.BufferAttribute(indexArray, 1));
    subGeo.computeBoundingBox();
    subGeo.computeBoundingSphere();
    return subGeo;
  };

  return {
    inside: buildSubGeo(inIndices),
    outside: buildSubGeo(outIndices),
    insideTriCount: inIndices.length / 3,
  };
}

// Tutte le monoposto F1 dotate di Halo (11 scuderie F1 2026 + F1 Classic 2018+ con Halo)
export const HALO_F1_TEMPLATE_IDS = Object.freeze(
  new Set([
    'ferrari',
    'mclaren',
    'mercedes',
    'red_bull',
    'aston_martin',
    'alpine',
    'williams',
    'racing_bulls',
    'haas',
    'audi',
    'cadillac',
    'ferrari_sf71h',
    'red_bull_rb16b',
  ])
);

export function templateHasHalo(templateKey) {
  if (typeof templateKey !== 'string') return false;
  return HALO_F1_TEMPLATE_IDS.has(templateKey.trim().toLowerCase());
}

/**
 * Individua e separa i triangoli della colonna centrale verticale dell'Halo sulle sole F1 con Halo,
 * calcolando i limiti esatti (base muso -> intradosso arco superiore) per sfumarla in modo continuo
 * in visuale Prima Persona lasciando arco superiore e base completamente solidi.
 */
function extractHaloCentralPillar(template) {
  if (!template || !templateHasHalo(template.teamId) || !Array.isArray(template.bodyParts)) {
    return;
  }

  // 1) Individua il vero arco superiore dell'Halo: deve avere sia la zona centrale (|x|<0.045)
  //    sia i bracci laterali dell'arco (|x| in [0.065, 0.16]) alla stessa Z e quota —
  //    evita di agganciare antenne/tubi di Pitot sul muso (es. Red Bull RB16B a z=0.85).
  const archBins = new Map();
  for (const part of template.bodyParts) {
    const pos = part?.geometry?.getAttribute('position');
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (z <= 0.18 || z >= 0.72 || y <= 0.72 || y >= 1.14) continue;
      const ax = Math.abs(x);
      if (ax > 0.16) continue;
      const bz = Math.round(z * 50) / 50; // step 2 cm
      let bin = archBins.get(bz);
      if (!bin) {
        bin = { centerMaxY: -Infinity, sideCount: 0, sideMinY: Infinity, sideMaxY: -Infinity };
        archBins.set(bz, bin);
      }
      if (ax < 0.045) {
        if (y > bin.centerMaxY) bin.centerMaxY = y;
      } else if (ax >= 0.065 && ax <= 0.16) {
        bin.sideCount += 1;
        if (y < bin.sideMinY) bin.sideMinY = y;
        if (y > bin.sideMaxY) bin.sideMaxY = y;
      }
    }
  }

  let haloTopY = -Infinity;
  let haloTopZ = 0.44;
  for (const [bz, bin] of archBins.entries()) {
    if (
      Number.isFinite(bin.centerMaxY) &&
      bin.sideCount >= 2 &&
      bin.sideMaxY >= bin.centerMaxY - 0.095
    ) {
      if (bin.centerMaxY > haloTopY) {
        haloTopY = bin.centerMaxY;
        haloTopZ = bz;
      }
    }
  }
  if (!Number.isFinite(haloTopY) || haloTopY < 0.76) {
    for (const part of template.bodyParts) {
      const pos = part?.geometry?.getAttribute('position');
      if (!pos) continue;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (Math.abs(x) < 0.04 && z > 0.18 && z < 0.70 && y > 0.72 && y < 1.14) {
          if (y > haloTopY) {
            haloTopY = y;
            haloTopZ = z;
          }
        }
      }
    }
  }
  if (!Number.isFinite(haloTopY) || haloTopY < 0.76) {
    return;
  }

  let haloUnderY = Infinity;
  for (const part of template.bodyParts) {
    const pos = part?.geometry?.getAttribute('position');
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ax = Math.abs(x);
      // Cerca strettamente sotto l'arco superiore dell'Halo (esclude il bordo abitacolo più in basso)
      if (
        ax >= 0.065 &&
        ax <= 0.155 &&
        Math.abs(z - haloTopZ) < 0.09 &&
        y > haloTopY - 0.115 &&
        y < haloTopY - 0.015
      ) {
        if (y < haloUnderY) haloUnderY = y;
      }
    }
  }
  if (!Number.isFinite(haloUnderY) || haloUnderY > haloTopY - 0.025 || haloUnderY < haloTopY - 0.12) {
    haloUnderY = haloTopY - 0.072;
  }

  // 2) Individua il dorso reale del musetto alla base della colonna Halo:
  //    usa la mediana dei massimi per sezione longitudinale (banda |x| in [0.055, 0.115])
  //    scartando sia eventuali buchi/interni abitacolo troppo bassi sia bracci sospensione/winglet
  //    più alti della scocca (es. Racing Bulls, Alpine, RB16B).
  const noseBins = new Map();
  for (const part of template.bodyParts) {
    const pos = part?.geometry?.getAttribute('position');
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ax = Math.abs(x);
      if (
        ax >= 0.055 &&
        ax <= 0.115 &&
        z >= haloTopZ + 0.14 &&
        z <= haloTopZ + 0.38 &&
        y > 0.58 &&
        y < haloUnderY - 0.05
      ) {
        const bz = Math.round(z * 25) / 25; // step 4 cm
        let nb = noseBins.get(bz);
        if (!nb) {
          nb = { maxY: -Infinity, count: 0 };
          noseBins.set(bz, nb);
        }
        nb.count += 1;
        if (y > nb.maxY) nb.maxY = y;
      }
    }
  }
  const noseHeights = [];
  for (const nb of noseBins.values()) {
    if (nb.count >= 4) {
      noseHeights.push(nb.maxY);
    }
  }
  let noseTopY = -Infinity;
  if (noseHeights.length > 0) {
    noseHeights.sort((a, b) => a - b);
    noseTopY = noseHeights[Math.floor((noseHeights.length - 1) * 0.5)];
  }
  if (!Number.isFinite(noseTopY) || noseTopY < 0.58) {
    noseTopY = haloUnderY - 0.185;
  }

  // 3) Campiona la colonna verticale libera tra musetto e biforcazione superiore,
  //    fermandosi prima di eventuali antenne/tubi di Pitot sul muso davanti al pilastro.
  const sliceMinY = Math.max(noseTopY + 0.032, haloUnderY - 0.145);
  const sliceMaxY = Math.max(sliceMinY + 0.04, haloUnderY - 0.015);
  let pillarZMin = Infinity;
  let pillarZMax = -Infinity;
  let pillarMaxAbsX = 0;
  let pillarVerts = 0;

  const pillarBins = new Map();
  for (const part of template.bodyParts) {
    const pos = part?.geometry?.getAttribute('position');
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ax = Math.abs(x);
      if (ax < 0.065 && y >= sliceMinY && y <= sliceMaxY && z >= haloTopZ - 0.06 && z <= haloTopZ + 0.40) {
        const bz = Math.round(z * 50) / 50; // step 2 cm
        let pb = pillarBins.get(bz);
        if (!pb) {
          pb = { count: 0, maxX: 0 };
          pillarBins.set(bz, pb);
        }
        pb.count += 1;
        if (ax > pb.maxX) pb.maxX = ax;
      }
    }
  }

  const sortedPillarZs = [...pillarBins.keys()].sort((a, b) => a - b);
  let lastValidZ = null;
  for (const bz of sortedPillarZs) {
    const pb = pillarBins.get(bz);
    // Ignora piccoli salti isolati nel vuoto oltre il piede anteriore della colonna (es. tubo di Pitot)
    if (lastValidZ !== null && bz - lastValidZ > 0.045 && bz > haloTopZ + 0.16) {
      break;
    }
    if (pb.count >= 2) {
      if (bz < pillarZMin) pillarZMin = bz;
      if (bz > pillarZMax) pillarZMax = bz;
      if (pb.maxX > pillarMaxAbsX) pillarMaxAbsX = pb.maxX;
      pillarVerts += pb.count;
      lastValidZ = bz;
    }
  }

  if (pillarVerts < 4 || !Number.isFinite(pillarZMin) || !Number.isFinite(pillarZMax)) {
    pillarZMin = haloTopZ - 0.02;
    pillarZMax = haloTopZ + 0.28;
    pillarMaxAbsX = 0.036;
  }

  // Finestra di trasparenza fedele allo stile sim/iRacing:
  // - Base muso solida fino a noseTopY + ~1.4 cm, poi sfumatura morbida verso ~16% opacità
  // - Arco superiore Halo solido sopra haloUnderY - ~1.4 cm
  const baseY = noseTopY + 0.014;
  const topY = Math.max(baseY + 0.095, haloUnderY - 0.014);
  const halfX = clamp(pillarMaxAbsX + 0.014, 0.038, 0.068);
  const zMin = pillarZMin - 0.055;
  const zMax = pillarZMax + 0.055;

  // Finestra splitBox strettamente confinata al pilastro verticale in aria libera
  // (mai oltre topY - 0.002 dentro l'arco superiore né sotto la pelle del musetto)
  const splitBox = new THREE.Box3(
    new THREE.Vector3(-(halfX + 0.008), baseY - 0.006, zMin - 0.02),
    new THREE.Vector3(halfX + 0.008, topY - 0.002, zMax + 0.02)
  );

  const updatedBody = [];
  let extractedCount = 0;
  for (const part of template.bodyParts) {
    if (!part?.geometry || part.hideInCockpitView) {
      updatedBody.push(part);
      continue;
    }
    const b = part.geometry.boundingBox;
    if (!b) {
      part.geometry.computeBoundingBox();
    }
    if (!part.geometry.boundingBox || !splitBox.intersectsBox(part.geometry.boundingBox)) {
      updatedBody.push(part);
      continue;
    }
    const { inside, outside } = splitGeometryByBox(part.geometry, splitBox);
    if (inside) {
      updatedBody.push({
        ...part,
        geometry: inside,
        isHaloPillarPart: true,
      });
      extractedCount += 1;
      if (outside) {
        updatedBody.push({
          ...part,
          geometry: outside,
          isHaloPillarPart: false,
        });
      }
      part.geometry.dispose();
    } else {
      updatedBody.push(part);
    }
  }

  if (extractedCount > 0) {
    template.bodyParts = updatedBody;
    template.haloPillarMetrics = {
      baseY,
      topY,
      halfX,
      zMin,
      zMax,
      minAlpha: 0.16,
    };
  }
}

/**
 * Patch shader leggera in spazio locale vettura: sfuma con continuità solo la colonna centrale
 * dell'Halo (da opaco sull'arco superiore e sulla base fino a ~18% al centro del pilastro).
 */
function applyHaloPillarFadeShader(material, metrics) {
  const uniforms = {
    uHaloFade: { value: 0.0 },
    uHaloY: { value: new THREE.Vector3(metrics.baseY, metrics.topY, metrics.minAlpha ?? 0.18) },
    uHaloXZ: { value: new THREE.Vector3(metrics.halfX, metrics.zMin, metrics.zMax) },
  };
  const prevCompile = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'f1_halo_pillar_fade_v1';
  material.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') {
      prevCompile.call(material, shader, renderer);
    }
    shader.uniforms.uHaloFade = uniforms.uHaloFade;
    shader.uniforms.uHaloY = uniforms.uHaloY;
    shader.uniforms.uHaloXZ = uniforms.uHaloXZ;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vHaloLocalPos;'
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvHaloLocalPos = position;'
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vHaloLocalPos;\nuniform float uHaloFade;\nuniform vec3 uHaloY;\nuniform vec3 uHaloXZ;'
      )
      .replace(
        '#include <opaque_fragment>',
        `if (uHaloFade > 0.001) {
          float hBot = smoothstep(uHaloY.x - 0.006, uHaloY.x + 0.024, vHaloLocalPos.y);
          float hTop = 1.0 - smoothstep(uHaloY.y - 0.032, uHaloY.y - 0.002, vHaloLocalPos.y);
          float hX = 1.0 - smoothstep(uHaloXZ.x, uHaloXZ.x + 0.008, abs(vHaloLocalPos.x));
          float hZ = smoothstep(uHaloXZ.y - 0.02, uHaloXZ.y + 0.015, vHaloLocalPos.z)
                   * (1.0 - smoothstep(uHaloXZ.z - 0.015, uHaloXZ.z + 0.02, vHaloLocalPos.z));
          float haloPillarMask = clamp(hBot * hTop * hX * hZ, 0.0, 1.0);
          diffuseColor.a *= mix(1.0, uHaloY.z, haloPillarMask * uHaloFade);
        }
        #include <opaque_fragment>`
      );
  };
  return uniforms;
}

/**
 * Calcola gli ancoraggi camera (`cockpit` e `tcam`) e l'offset ergonomico pilota (`driverRigOffset`)
 * direttamente dalla geometria normalizzata di ciascuna delle 11 monoposto GLB (airbox/TV Pod,
 * arco/pilastro Halo, altezza musetto e posizione abitacolo) garantendo:
 * - Zero clipping con airbox/TV Pod o Halo in tutte le 11 vetture.
 * - Inquadratura T-Cam broadcast F1 unificata (casco + volante + Halo + ruote anteriori + ala simmetrici).
 * - Inquadratura Cockpit unificata (orizzonte pulito sopra il muso, pilastro Halo centrato, specchietti,
 *   ruote anteriori e display OLED + 15 LED completamente leggibili).
 */
function computeTemplateCockpitAndCameraAnchors(template) {
  let airboxPeakY = -Infinity;
  let airboxFrontZ = -0.30;
  let haloTopY = -Infinity;
  let haloTopZ = 0.40;
  let haloUnderY = Infinity;
  let noseY105 = -Infinity;

  for (const part of template.bodyParts) {
    const pos = part.geometry?.getAttribute('position');
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ax = Math.abs(x);

      // Airbox / TV Pod centrale dietro l'abitacolo
      if (ax < 0.22 && z > -0.75 && z < 0.12) {
        if (y > airboxPeakY) {
          airboxPeakY = y;
        }
      }
      // Arco superiore Halo centrale
      if (ax < 0.035 && z > 0.30 && z < 0.75 && y > 0.76 && y < 1.06) {
        if (y > haloTopY) {
          haloTopY = y;
          haloTopZ = z;
        }
      }
      // Profilo superiore musetto a z ~ 1.05 m (esclude antenne/pitot al centro esatto)
      if (ax >= 0.03 && ax <= 0.10 && z > 0.99 && z < 1.11 && y < 0.85) {
        if (y > noseY105) {
          noseY105 = y;
        }
      }
    }
  }

  if (!Number.isFinite(airboxPeakY) || airboxPeakY < 0.90) airboxPeakY = 1.178;
  if (!Number.isFinite(haloTopY) || haloTopY < 0.78) haloTopY = 0.960;
  if (!Number.isFinite(noseY105) || noseY105 < 0.50) noseY105 = 0.730;

  // Seconda passata: fronte airbox alto (y > airboxPeakY - 0.14) e intradosso arco Halo
  let highAirZ = -Infinity;
  for (const part of template.bodyParts) {
    const pos = part.geometry?.getAttribute('position');
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ax = Math.abs(x);
      if (ax < 0.22 && z > -0.65 && z < 0.10 && y > airboxPeakY - 0.14) {
        if (z > highAirZ) highAirZ = z;
      }
      if (ax > 0.06 && ax < 0.16 && Math.abs(z - haloTopZ) < 0.08 && y > 0.75 && y < 1.05) {
        if (y < haloUnderY) haloUnderY = y;
      }
    }
  }
  if (Number.isFinite(highAirZ) && highAirZ > -0.55) {
    airboxFrontZ = highAirZ;
  }
  if (!Number.isFinite(haloUnderY) || haloUnderY > haloTopY) {
    haloUnderY = haloTopY - 0.075;
  }

  // Offset cockpit rispetto al riferimento Ferrari SF-26 (haloUnder=0.881, nose=0.730, haloTopZ=0.40)
  const rawOffsetY = (haloUnderY - 0.881) * 0.55 + (noseY105 - 0.730) * 0.45;
  const offsetY = template.hasSf25Materials ? 0 : clamp(rawOffsetY, -0.105, 0.055);
  // Shift longitudinale cockpit (es. Williams/Haas con abitacolo/Halo/airbox avanzati di ~+11 cm)
  const haloShiftZ = haloTopZ - 0.41;
  const rawOffsetZ = Math.abs(haloShiftZ) > 0.09 ? haloShiftZ * 0.68 : 0;
  const offsetZ = template.hasSf25Materials ? 0 : clamp(rawOffsetZ, -0.04, 0.125);

  // 1. Ancoraggio Cockpit: occhio centrato sotto l'Halo e sopra il musetto con orizzonte pulito
  const teamCockpitBoostY = template.teamId === 'cadillac' ? 0.015 : 0;
  const cockpitEyeY = clamp(
    0.790 + offsetY + teamCockpitBoostY,
    noseY105 + 0.056,
    haloUnderY - 0.072
  );
  const cockpitEyeZ = 0.005 + offsetZ;
  const cockpitLookDist = 18.0;
  // Leggero pitch verso il basso (~0.5°) per orizzonte pulito sopra il muso e volante OLED pieno
  const cockpitLookY = cockpitEyeY - 0.16;

  // 2. Ancoraggio T-Cam (TV Pod broadcast stile F1 reale / bloccaggio.mp4):
  // - Altezza >= airboxPeakY + 0.068 m e >= haloTopY + 0.292 m: zero clipping airbox/TV Pod su tutte le 11 vetture
  //   e visuale pulita sopra la cima del casco verso volante + mani dentro l'Halo.
  // - Z posizionata sul bordo anteriore del TV Pod (+0.010 m dal fronte airbox alto, clamp [-0.295, -0.140]).
  const tcamY = Math.max(airboxPeakY + 0.068, haloTopY + 0.292);
  const tcamZ = clamp(Math.max(airboxFrontZ + 0.010, -0.285 + offsetZ), -0.295, -0.140);
  const tcamLookDist = 18.0;
  // Pitch broadcast F1 reale (~15.2° verso il basso): orizzonte a ~72% dal basso,
  // cima casco in basso al centro, volante + mani ben visibili dentro l'Halo, ruote anteriori e ala simmetriche
  const tcamPitchDownRad = (15.2 * Math.PI) / 180;
  const tcamLookY = tcamY - Math.tan(tcamPitchDownRad) * (tcamLookDist - tcamZ);

  return {
    driverRigOffset: { y: offsetY, z: offsetZ },
    cameraAnchors: {
      cockpit: {
        offsetX: 0,
        offsetY: cockpitEyeY,
        offsetZ: cockpitEyeZ,
        lookY: cockpitLookY,
        lookDist: cockpitLookDist,
        fovMin: 72,
        fovMax: 78,
      },
      tcam: {
        offsetX: 0,
        offsetY: tcamY,
        offsetZ: tcamZ,
        lookY: tcamLookY,
        lookDist: tcamLookDist,
        fovMin: 61,
        fovMax: 67,
      },
    },
  };
}

/**
 * Estrae geometrie e materiali condivisi dal GLB caricato nel registry multi-team,
 * normalizzando passo (3.40 m), larghezza (1.90 m), 4 ruote (con centratura bounding-box
 * e asse PCA su `tyre_tread` per 0.0 mm di eccentricità) e volante abitacolo.
 * @param {THREE.Group} gltfScene
 * @param {{ teamId?: string }} [options]
 */
export function buildTemplateFromGltfScene(gltfScene, options = {}) {
  const familyInfo = isTylerDaveCarScene(gltfScene);
  const norm = computeNormalizationMatrix(gltfScene, familyInfo, options.teamId || '');
  const toCarSpace = norm.toCarSpace;

  const rawWheelParts = {
    fl: { spin: [], brake: [] },
    fr: { spin: [], brake: [] },
    rl: { spin: [], brake: [] },
    rr: { spin: [], brake: [] },
  };
  const rawSteeringParts = [];
  const fullCarBounds = new THREE.Box3();
  const tmpMatrix = new THREE.Matrix4();

  const template = {
    teamId: options.teamId || BASE_FALLBACK_TEAM_ID,
    isTylerDaveFamily: norm.isTylerDaveFamily,
    hasSf25Materials: familyInfo.hasSf25Mat,
    bodyParts: [],
    steeringParts: [],
    steeringPivot: [...STEERING_PIVOT],
    steeringColumnPitchRad: 0,
    enableOledInCockpit: false,
    cockpitWheelPosition: [0, 0.670, 0.326],
    steeringGripMetrics: {
      gripHalfX: 0.1223,
      gripY: -0.0154,
      gripZ: -0.0107,
      wheelPitchRad: -0.171,
      outerHalfWidth: 0.136,
    },
    driverRigOffset: { y: 0, z: 0 },
    cameraAnchors: {
      cockpit: { ...DEFAULT_CAMERA_ANCHORS.cockpit },
      tcam: { ...DEFAULT_CAMERA_ANCHORS.tcam },
    },
    steeringDisplayMetrics: {
      lcdPos: [0, 0.044, -0.0226],
      lcdSize: [0.095, 0.055],
      lcdPitch: 0,
      ledPos: [0, 0.0755, -0.0228],
      ledSpan: 0.084,
      needsBackplate: false,
    },
    wheelCenters: {
      fl: [...WHEEL_CENTERS.fl],
      fr: [...WHEEL_CENTERS.fr],
      rl: [...WHEEL_CENTERS.rl],
      rr: [...WHEEL_CENTERS.rr],
    },
    wheelAxleQuaternions: {
      fl: new THREE.Quaternion(),
      fr: new THREE.Quaternion(),
      rl: new THREE.Quaternion(),
      rr: new THREE.Quaternion(),
    },
    wheelParts: {
      fl: { spin: [], brake: [] },
      fr: { spin: [], brake: [] },
      rl: { spin: [], brake: [] },
      rr: { spin: [], brake: [] },
    },
    numberDecalGeometries: null,
    nativeDriverNumber: null,
    numberDecalAnchors: {
      nose: { y: 0.688, z: 1.40, pitch: -Math.PI / 2 + 0.19 },
      fin: { x: 0.022, y: 0.84, z: -1.56 },
    },
    rearLightZ: -2.58,
    rearWingZ: -2.52,
    rearWingHalfX: 0.585,
    frontNoseZ: 2.38,
    wheelbaseM: TARGET_F1_WHEELBASE_M,
    widthM: TARGET_F1_WIDTH_M,
    lengthM: TARGET_F1_LENGTH_M,
  };

  const hasNodeAncestor = (obj, rx) => {
    let cur = obj;
    while (cur) {
      if (cur.name && rx.test(cur.name)) return true;
      cur = cur.parent;
    }
    return false;
  };

  gltfScene.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;

    const rawMat = Array.isArray(child.material) ? child.material[0] : child.material;
    const rawMatName = rawMat?.name || '';
    const nodeName = child.name || '';
    if (isIgnoredExtraMesh(rawMatName, nodeName, template.teamId)) return;
    // Mazda 787B & Peugeot 9X8 Evo: remove duplicate low-res cockpit/steering meshes (and Mazda's center wiper,
    // plus Peugeot's overlapping light-grey `STEEER_DISPLAY` slab behind `STEERWHEEL_GLASS` that can z-fight at 90° steer)
    if (
      (template.teamId === 'mazda_787b_1991' && hasNodeAncestor(child, /^(wiper|steer_lr|cockpit_lr)/i)) ||
      (template.teamId === 'peugeot_9x8_evo_2024' &&
        (hasNodeAncestor(child, /^(steer_lr|cockpit_lr)/i) || /^steeer_display/i.test(nodeName)))
    ) {
      return;
    }

    const material = calibrateCarPbrMaterial(rawMat);
    if (!material) return;

    const matName = material.name || '';
    const isTransparent =
      Boolean(material.transparent) ||
      isTransparentDecalRole(matName);
    const castShadow =
      !isTransparent &&
      (SHADOW_CASTING_BODY_MATERIALS.has(matName) || !familyInfo.hasSf25Mat);

    const geo = child.geometry.clone();
    if (norm.useMeshMatrixWorld) {
      tmpMatrix.multiplyMatrices(toCarSpace, child.matrixWorld);
      geo.applyMatrix4(tmpMatrix);
    } else {
      geo.applyMatrix4(toCarSpace);
    }
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      fullCarBounds.union(geo.boundingBox);
    }

    const mp44OrMp423Wheel =
      (template.teamId === 'mclaren_mp44_1988' || template.teamId === 'mclaren_mp423_2008') &&
      hasNodeAncestor(child, /^WHEEL_(LF|RF|LR|RR)/i) &&
      !hasNodeAncestor(child, /(DISC|BRAKE|CALIPER)/i);
    const corvetteWheelSpin =
      template.teamId === 'corvette_c8r_gt3_tf_sport' &&
      hasNodeAncestor(child, /^(wheel-wheel-|wheel-hub-|wheel-nut-|tire-)/i);
    const corvetteWheelBrake =
      template.teamId === 'corvette_c8r_gt3_tf_sport' &&
      hasNodeAncestor(child, /^(wheel-brakedisc-|wheel-caliper-)/i);
    if (mp44OrMp423Wheel || corvetteWheelSpin || isWheelSpinRole(matName, nodeName, template.teamId) || norm.geometricWheelMeshes?.has(child)) {
      const quads = splitGeometryByWheelQuadrant(geo);
      geo.dispose();
      const canonicalWheelMat = isTireTreadRole(matName)
        ? 'tyre_tread'
        : isTireSidewallRole(matName)
          ? 'tyre_sides'
          : matName;
      for (const [qKey, subGeo] of Object.entries(quads)) {
        rawWheelParts[qKey].spin.push({
          geometry: subGeo,
          material,
          matName: canonicalWheelMat,
          castShadow:
            canonicalWheelMat === 'tyre_tread' ||
            canonicalWheelMat === 'tyre_sides' ||
            !familyInfo.hasSf25Mat,
        });
      }
      return;
    }

    if (corvetteWheelBrake || isWheelBrakeRole(matName, nodeName)) {
      const quads = splitGeometryByWheelQuadrant(geo);
      geo.dispose();
      for (const [qKey, subGeo] of Object.entries(quads)) {
        rawWheelParts[qKey].brake.push({
          geometry: subGeo,
          material,
          matName,
          castShadow: false,
        });
      }
      return;
    }

    // Universal STEER_HR / GEO_Steer hierarchy capture: ensures ALL buttons, decals, LEDs, and paddles
    // rotate together with the steering wheel on every car (old & new — e.g. Porsche 992 GT3 R, BMW M3 24H, Cadillac, Peugeot, McLaren, etc.)
    const isExcludedColumnShaft =
      (template.teamId === 'mclaren_mp44_1988' && /^light_glass_cover_45$/i.test(matName)) ||
      (template.teamId === 'lotus_72d_1972' && /^dashboard_nonm__dashboard$/i.test(matName)) ||
      (template.teamId === 'bmw_m4_gt3_carbon_2022' && /^display$/i.test(matName));
    const corvetteSteerWhole =
      template.teamId === 'corvette_c8r_gt3_tf_sport' &&
      hasNodeAncestor(child, /^(cockpit-rubber_|cockpit-carbonfiber_|cockpit-paintgold_|cockpit-plasticpurple_|cockpit-plasticred_)/i);
    const inSteerHr =
      !isExcludedColumnShaft &&
      hasNodeAncestor(child, /^(steer_hr|geo_steer|steering_?wheel)/i) &&
      !hasNodeAncestor(child, /(susp_steer|steer_lr)/i) &&
      !/circle_003|cylinder_020/i.test(nodeName);
    if (!isExcludedColumnShaft && (corvetteSteerWhole || inSteerHr || isSteeringWheelRole(matName, nodeName, template.teamId))) {
      rawSteeringParts.push({
        geometry: geo,
        material,
        matName,
        nodeName,
        parentNodeName: child.parent?.name || '',
      });
      return;
    }

    if (isNumbersMaterialRole(matName)) {
      const nativeNum = extractNativeCarNumber(matName);
      if (nativeNum && !template.nativeDriverNumber) {
        template.nativeDriverNumber = nativeNum;
      }
      if (!template.numberDecalGeometries) {
        const extracted = extractConformalNumberGeometries(geo);
        if (extracted) {
          template.numberDecalGeometries = extracted;
        }
      }
    }

    // Hide windshield wipers and obstructing driver seat headrests strictly in First-Person Cockpit view
    const isWiperPart =
      hasNodeAncestor(child, /^(wiper|ext_wiper|geo_wiper|chassis-wiper)/i) ||
      /^(wiper|ext_wiper|geo_wiper|chassis-wiper)/i.test(nodeName) ||
      (template.teamId === 'ferrari_296_gt3' && /^mat_236$/i.test(matName));
    const isCockpitSeatObstacle =
      template.teamId === 'ferrari_296_gt3' && /^mat_74$/i.test(matName);

    geo.computeBoundingSphere();
    if (geo.boundingBox) {
      if (geo.boundingBox.min.z < template.rearLightZ) {
        template.rearLightZ = geo.boundingBox.min.z;
      }
      if (geo.boundingBox.max.z > template.frontNoseZ) {
        template.frontNoseZ = geo.boundingBox.max.z;
      }
    }
    template.bodyParts.push({
      geometry: geo,
      material,
      matName,
      nodeName,
      parentNodeName: child.parent?.name || '',
      castShadow,
      hideInCockpitView: Boolean(isWiperPart || isCockpitSeatObstacle),
    });
  });

  // Ferrari F2001: trim extra cockpit-bulkhead triangles merged inside STEER_CF / STEER_WHEEL_DECALS / STEER_DETAILS
  // so steeringPivot centers accurately on the true leather steering wheel grips.
  if (template.teamId === 'ferrari_f2001' && rawSteeringParts.length > 0) {
    const leatherPart = rawSteeringParts.find((p) => /steer_leather/i.test(p.matName));
    if (leatherPart?.geometry?.boundingBox) {
      const lb = leatherPart.geometry.boundingBox;
      const trimBox = new THREE.Box3(
        new THREE.Vector3(lb.min.x - 0.015, lb.min.y - 0.015, lb.min.z - 0.015),
        new THREE.Vector3(lb.max.x + 0.015, lb.max.y + 0.030, lb.max.z + 0.140)
      );
      const trimmedSteering = [];
      for (const part of rawSteeringParts) {
        if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
        const pb = part.geometry.boundingBox;
        if (pb && (pb.min.y < trimBox.min.y - 0.02 || pb.min.x < trimBox.min.x - 0.02 || pb.max.x > trimBox.max.x + 0.02)) {
          const { inside, outside } = splitGeometryByBox(part.geometry, trimBox);
          if (inside) trimmedSteering.push({ ...part, geometry: inside });
          if (outside) {
            template.bodyParts.push({
              geometry: outside,
              material: part.material,
              matName: part.matName,
              castShadow: false,
            });
          }
          part.geometry.dispose();
        } else {
          trimmedSteering.push(part);
        }
      }
      rawSteeringParts.length = 0;
      for (const p of trimmedSteering) rawSteeringParts.push(p);
    }
  }

  // Extract authentic fused steering wheel sub-meshes on Alfa Romeo T33/2, Audi R8 LMS GT3, BMW M4 GT3, and Ferrari 312T
  const FUSED_STEER_SPLIT_SPECS = {
    alfa_romeo_t33_2: {
      box: new THREE.Box3(new THREE.Vector3(0.055, 0.385, 0.455), new THREE.Vector3(0.370, 0.690, 0.565)),
      matRx: /^(leather\.005|material_3\.003|metal\.001|chrome\.005|bump_stitching\.003)$/i,
    },
    audi_r8_lms_gt3_2019: {
      box: new THREE.Box3(new THREE.Vector3(0.150, 0.520, 0.270), new THREE.Vector3(0.500, 0.840, 0.470)),
      matRx: /^r?audi_r8lmsgt3_2019(interiora|carbon1)_material1$/i,
    },
    bmw_m4_gt3_2022: {
      box: new THREE.Box3(new THREE.Vector3(0.155, 0.655, 0.000), new THREE.Vector3(0.465, 0.890, 0.110)),
      matRx: /^bmw_m4gt3_2022(textured2a|coloured|interiora|badgea)_material$/i,
    },
    ferrari_312t_1976: {
      box: new THREE.Box3(new THREE.Vector3(-0.135, 0.520, 0.295), new THREE.Vector3(0.165, 0.925, 0.445)),
      matRx: /^(meshpart9mtl|meshpart8mtl\.001)$/i,
    },
  };
  const fusedSpec = FUSED_STEER_SPLIT_SPECS[template.teamId];
  if (fusedSpec) {
    const extractBox = fusedSpec.box;
    const matRx = fusedSpec.matRx;
    const keptBody = [];
    for (const part of template.bodyParts) {
      if (!matRx.test(part.matName || '')) {
        keptBody.push(part);
        continue;
      }
      if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
      if (!part.geometry.boundingBox || !extractBox.intersectsBox(part.geometry.boundingBox)) {
        keptBody.push(part);
        continue;
      }
      const { inside, outside } = splitGeometryByBox(part.geometry, extractBox);
      if (inside) {
        rawSteeringParts.push({
          geometry: inside,
          material: part.material,
          matName: part.matName,
        });
      }
      if (outside) {
        keptBody.push({ ...part, geometry: outside });
      }
      part.geometry.dispose();
    }
    template.bodyParts = keptBody;
  }

  // Extract co-located steering wheel buttons, dials, decals, stickers & center hubs that share
  // interior materials with the dashboard (fixes frozen wheel buttons on Lamborghini, Mercedes GT3,
  // Ferrari 296 GT3, Porsche 992 GT3 R, F2004, SF71H, Bugatti, Mazda 787B, Alpine, Racing Bulls, etc.)
  const OVERLAP_STEER_SPLIT_SPECS = {
    lamborghini_huracan_gt3: {
      matRx: /^(int_decals|int_electronics|int_mang2|int_metal_gray|int_plastic_gray|int_metal_gray_gray|int_chrome|int_led)$/i,
      maxDepthZ: 0.095,
    },
    mercedes_amg_gt3: {
      matRx: /^mi_mercedes_amg_gt3_evo_interior_(details|stickers)$/i,
      maxDepthZ: 0.085,
    },
    ferrari_296_gt3: {
      matRx: /^(mat_46|mat_224)$/i,
      maxDepthZ: 0.130,
    },
    ferrari_f2001: {
      matRx: /^(int_metal|fasteners|plastic|int_plastic|solid_black|chrome|int_emissive|metal_color_001|metal|f2002_black_001)(\.\d+)?$/i,
      maxDepthZ: 0.085,
    },
    ferrari_f2004: {
      matRx: /^meshpart(61|62|65|66)mtl\.001$/i,
      maxDepthZ: 0.110,
    },
    ferrari_sf71h: {
      matRx: /^int_steer_details_metal\.001$/i,
      maxDepthZ: 0.095,
    },
    bugatti_eb110_lm: {
      matRx: /^facia_alloy\.006_(0|1|26|62)$/i,
      maxDepthZ: 0.105,
    },
    porsche_992_gt3_r_2024: {
      matRx: /^(int_carbon_1|int_electronics_3|int_metal_parts)$/i,
      maxDepthZ: 0.085,
    },
    mazda_787b_1991: {
      matRx: /^interior_parts$/i,
      maxDepthZ: 0.075,
    },
    mclaren_720s_gt3_2020: {
      matRx: /^(int_decals|int_electronics|cockpit_lr)$/i,
      maxDepthZ: 0.085,
    },
    alpine: {
      matRx: /^(cockpit_buttons|procedural_brushed_chrome)$/i,
      maxDepthZ: 0.080,
    },
    racing_bulls: {
      matRx: /^material\.007$/i,
      maxDepthZ: 0.080,
    },
    bmw_m4_gt3_carbon_2022: {
      matRx: /^(int_decals|int_net)$/i,
      maxDepthZ: 0.115,
    },
  };
  const overlapSpec = OVERLAP_STEER_SPLIT_SPECS[template.teamId];
  if (overlapSpec && rawSteeringParts.length > 0) {
    const swBounds = new THREE.Box3();
    for (const part of rawSteeringParts) {
      if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) swBounds.union(part.geometry.boundingBox);
    }
    if (!swBounds.isEmpty()) {
      const splitBox = new THREE.Box3(
        new THREE.Vector3(swBounds.min.x - 0.008, swBounds.min.y - 0.008, swBounds.min.z - 0.008),
        new THREE.Vector3(
          swBounds.max.x + 0.008,
          swBounds.max.y + 0.008,
          Math.min(swBounds.max.z + 0.006, swBounds.min.z + overlapSpec.maxDepthZ)
        )
      );
      const keptBody = [];
      for (const part of template.bodyParts) {
        if (!overlapSpec.matRx.test(part.matName || '')) {
          keptBody.push(part);
          continue;
        }
        if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
        if (!part.geometry.boundingBox || !splitBox.intersectsBox(part.geometry.boundingBox)) {
          keptBody.push(part);
          continue;
        }
        const { inside, outside } = splitGeometryByBox(part.geometry, splitBox);
        if (inside) {
          rawSteeringParts.push({
            geometry: inside,
            material: part.material,
            matName: part.matName,
          });
        }
        if (outside) {
          keptBody.push({ ...part, geometry: outside });
        }
        part.geometry.dispose();
      }
      template.bodyParts = keptBody;
    }
  }

  // Corvette C8.R: split shared `Cockpit-*` button/knob/hub/paddle meshes dynamically from actual steering wheel bounds
  // so ALL wheel controls (incl. top-horn Radio/Flash/Drive/Pit) rotate cleanly while center console stays fixed
  if (template.teamId === 'corvette_c8r_gt3_tf_sport' && rawSteeringParts.length > 0) {
    const swBounds = new THREE.Box3();
    for (const part of rawSteeringParts) {
      if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) swBounds.union(part.geometry.boundingBox);
    }
    const splitBox = !swBounds.isEmpty()
      ? new THREE.Box3(
          new THREE.Vector3(swBounds.min.x - 0.010, swBounds.min.y - 0.010, swBounds.min.z - 0.014),
          new THREE.Vector3(swBounds.max.x + 0.010, swBounds.max.y + 0.014, swBounds.max.z + 0.012)
        )
      : new THREE.Box3(
          new THREE.Vector3(0.130, 0.520, 0.060),
          new THREE.Vector3(0.500, 0.820, 0.200)
        );
    const keptBody = [];
    for (const part of template.bodyParts) {
      const pn = part.parentNodeName || '';
      if (!/^cockpit-(plastic|paintblack|steel)/i.test(pn) || /seatbelt/i.test(pn)) {
        keptBody.push(part);
        continue;
      }
      if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
      if (!part.geometry.boundingBox || !splitBox.intersectsBox(part.geometry.boundingBox)) {
        keptBody.push(part);
        continue;
      }
      const { inside, outside } = splitGeometryByBox(part.geometry, splitBox);
      if (inside) {
        rawSteeringParts.push({
          geometry: inside,
          material: part.material,
          matName: part.matName,
          nodeName: part.nodeName,
          parentNodeName: pn,
        });
      }
      if (outside) {
        keptBody.push({ ...part, geometry: outside });
      }
      part.geometry.dispose();
    }
    template.bodyParts = keptBody;
  }

  // Seconda passata di estrazione volante (esclude parabrezza/cinture/cromo abitacolo e
  // aggrega corpo carbonio volante Williams/Haas, backing plate LCD e volanti single-material come Racing Bulls)
  // Third-pass split skips classic templates whose steering wheels are already cleanly separated
  if (!familyInfo.hasSf25Mat && !isClassicTemplateKey(template.teamId)) {
    if (rawSteeringParts.length > 0) {
      const coreSwBox = new THREE.Box3();
      const coreLcdBox = new THREE.Box3();
      for (const part of rawSteeringParts) {
        if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
        if (!part.geometry.boundingBox) continue;
        coreSwBox.union(part.geometry.boundingBox);
        if (isSteeringLcdMaterialRole(part.matName)) {
          coreLcdBox.union(part.geometry.boundingBox);
        }
      }
      const coreCenter = new THREE.Vector3();
      coreSwBox.getCenter(coreCenter);
      const lcdCenter = new THREE.Vector3();
      if (!coreLcdBox.isEmpty()) coreLcdBox.getCenter(lcdCenter);

      const keptBodyParts = [];
      for (const part of template.bodyParts) {
        const b = part.geometry.boundingBox;
        if (!b || isNonSteeringCockpitRole(part.matName)) {
          keptBodyParts.push(part);
          continue;
        }
        const sx = b.max.x - b.min.x;
        const sy = b.max.y - b.min.y;
        const sz = b.max.z - b.min.z;
        const cx = (b.min.x + b.max.x) * 0.5;
        const cy = (b.min.y + b.max.y) * 0.5;
        const cz = (b.min.z + b.max.z) * 0.5;

        const isCoLocatedWheelBody =
          !coreSwBox.isEmpty() &&
          sx > 0.18 && sx < 0.34 &&
          sy > 0.09 && sy < 0.22 &&
          sz < 0.14 &&
          Math.abs(cx - coreCenter.x) < 0.05 &&
          Math.abs(cy - coreCenter.y) < 0.05 &&
          Math.abs(cz - coreCenter.z) < 0.07 &&
          coreSwBox.intersectsBox(b);

        const isCoLocatedLcdBacking =
          !coreLcdBox.isEmpty() &&
          sx > 0.07 && sx < 0.13 &&
          sy > 0.035 && sy < 0.085 &&
          sz < 0.015 &&
          Math.abs(cx - lcdCenter.x) < 0.018 &&
          Math.abs(cy - lcdCenter.y) < 0.018 &&
          Math.abs(cz - lcdCenter.z) < 0.018;

        if (isCoLocatedWheelBody || isCoLocatedLcdBacking) {
          rawSteeringParts.push({
            geometry: part.geometry,
            material: part.material,
            matName: part.matName,
          });
        } else {
          keptBodyParts.push(part);
        }
      }
      template.bodyParts = keptBodyParts;
    } else {
      // Fallback geometrico per GLB a materiale unico (es. Racing Bulls `material_0`)
      const keptBodyParts = [];
      for (const part of template.bodyParts) {
        const b = part.geometry.boundingBox;
        if (!b || isNonSteeringCockpitRole(part.matName)) {
          keptBodyParts.push(part);
          continue;
        }
        const sx = b.max.x - b.min.x;
        const sy = b.max.y - b.min.y;
        const sz = b.max.z - b.min.z;
        const cx = (b.min.x + b.max.x) * 0.5;
        const cy = (b.min.y + b.max.y) * 0.5;
        const cz = (b.min.z + b.max.z) * 0.5;
        const isGeometricSw =
          Math.abs(cx) < 0.06 &&
          sx > 0.14 && sx < 0.34 &&
          sy > 0.04 && sy < 0.24 &&
          sz < 0.18 &&
          cy > 0.44 && cy < 0.80 &&
          cz > 0.20 && cz < 0.72;
        if (isGeometricSw) {
          rawSteeringParts.push({
            geometry: part.geometry,
            material: part.material,
            matName: part.matName,
          });
        } else {
          keptBodyParts.push(part);
        }
      }
      template.bodyParts = keptBodyParts;
    }

    // Terza passata mirata: estrae triangoli del corpo volante fusi dentro mesh carbonio/scocca
    // (es. `sauber_carbon3.007` su Audi o pulsantiera frontale `Material.007`/`Material.008` su Racing Bulls)
    // eliminando ogni "volante fantasma" statico quando il volante ruota o si avvicina in Cockpit.
    if (rawSteeringParts.length > 0) {
      const swFaceBox = new THREE.Box3();
      for (const part of rawSteeringParts) {
        if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
        if (part.geometry.boundingBox) swFaceBox.union(part.geometry.boundingBox);
      }
      if (!swFaceBox.isEmpty()) {
        const splitBox = new THREE.Box3(
          new THREE.Vector3(
            Math.max(-0.152, swFaceBox.min.x - 0.008),
            swFaceBox.min.y - 0.010,
            swFaceBox.min.z - 0.006
          ),
          new THREE.Vector3(
            Math.min(0.152, swFaceBox.max.x + 0.008),
            swFaceBox.max.y + 0.010,
            Math.min(swFaceBox.max.z - 0.002, swFaceBox.min.z + 0.064)
          )
        );
        const updatedBodyParts = [];
        for (const part of template.bodyParts) {
          const b = part.geometry.boundingBox;
          if (!b || isNonSteeringCockpitRole(part.matName) || !splitBox.intersectsBox(b)) {
            updatedBodyParts.push(part);
            continue;
          }
          const pos = part.geometry.getAttribute('position');
          if (!pos) {
            updatedBodyParts.push(part);
            continue;
          }
          let inVerts = 0;
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i);
            const vy = pos.getY(i);
            const vz = pos.getZ(i);
            if (
              vx >= splitBox.min.x && vx <= splitBox.max.x &&
              vy >= splitBox.min.y && vy <= splitBox.max.y &&
              vz >= splitBox.min.z && vz <= splitBox.max.z
            ) {
              inVerts++;
            }
          }
          if (inVerts >= 400) {
            const { inside, outside } = splitGeometryByBox(part.geometry, splitBox);
            if (inside) {
              rawSteeringParts.push({
                geometry: inside,
                material: part.material,
                matName: part.matName,
              });
            }
            if (outside) {
              updatedBodyParts.push({
                ...part,
                geometry: outside,
              });
            }
            part.geometry.dispose();
          } else {
            updatedBodyParts.push(part);
          }
        }
        template.bodyParts = updatedBodyParts;
      }
    }
  }

  // Alfa Romeo T33/2: hide merged windshield wiper blade triangles strictly in cockpit view
  const COCKPIT_WIPER_SPLIT = {
    alfa_romeo_t33_2: {
      matRx: /^alfa_t33-2_interior_bl\.007$/i,
      box: new THREE.Box3(new THREE.Vector3(-0.34, 0.56, 0.58), new THREE.Vector3(0.24, 0.98, 1.18)),
    },
  };
  const wiperSplit = COCKPIT_WIPER_SPLIT[template.teamId];
  if (wiperSplit) {
    const updatedBody = [];
    for (const part of template.bodyParts) {
      if (!wiperSplit.matRx.test(part.matName || '') || !part.geometry.boundingBox || !wiperSplit.box.intersectsBox(part.geometry.boundingBox)) {
        updatedBody.push(part);
        continue;
      }
      const { inside, outside } = splitGeometryByBox(part.geometry, wiperSplit.box);
      if (inside) {
        updatedBody.push({ ...part, geometry: inside, hideInCockpitView: true });
      }
      if (outside) {
        updatedBody.push({ ...part, geometry: outside });
      }
      part.geometry.dispose();
    }
    template.bodyParts = updatedBody;
  }

  // Calcola ancoraggi camera (`cockpit`, `tcam`) e offset pilota (`driverRigOffset`) dalla geometria reale del GLB
  const computedAnchors = computeTemplateCockpitAndCameraAnchors(template);
  template.driverRigOffset = computedAnchors.driverRigOffset;
  template.cameraAnchors = computedAnchors.cameraAnchors;

  // Fallback closed-cockpit & camera tuning for non-F1 models whose steering wheel is fused into the interior mesh
  if (rawSteeringParts.length === 0 && isClassicTemplateKey(template.teamId)) {
    const fallbackNonF1 = {
      ferrari_296_gt3: {
        closedCockpit: true,
        hideHandsInCockpit: true,
        dx: 0.0, dy: 1.46, dz: 0.42, lookDy: -0.14, tcamY: 1.84, tcamZ: -0.12,
      },
      bmw_m4_gt3_2022: {
        closedCockpit: true,
        dx: 0.32, dy: 0.96, dz: -0.31, lookDy: -0.23, tcamY: 1.52, tcamZ: -0.15,
        steeringPivot: [0.32, 0.72, 0.24],
        handCalibration: { scaleXY: 1.02, offsetX: 0, offsetY: 0.020, offsetZ: 0.004, pitchDeltaX: 0 },
      },
      audi_r8_lms_gt3_2019: {
        closedCockpit: true,
        dx: 0.31, dy: 0.90, dz: -0.14, lookDy: -0.17, tcamY: 1.46, tcamZ: -0.15,
        steeringPivot: [0.31, 0.69, 0.25],
        handCalibration: { scaleXY: 1.02, offsetX: 0, offsetY: 0.008, offsetZ: 0.004, pitchDeltaX: 0 },
      },
      ferrari_312t_1976: {
        closedCockpit: false,
        dx: 0.0, dy: 1.035, dz: 0.14, lookDy: -0.25, tcamY: 1.38, tcamZ: -0.22,
        steeringPivot: [0, 0.78, 0.46],
        handCalibration: { scaleXY: 0.94, offsetX: 0, offsetY: 0.032, offsetZ: 0.004, pitchDeltaX: 0 },
      },
    };
    const fb = fallbackNonF1[template.teamId];
    if (fb) {
      template.isClosedCockpit = Boolean(fb.closedCockpit);
      if (fb.hideHandsInCockpit) template.hideHandsInCockpit = true;
      if (fb.handCalibration) template.handCalibration = fb.handCalibration;
      if (fb.steeringPivot) {
        template.steeringPivot = [...fb.steeringPivot];
        template.cockpitWheelPosition = [...fb.steeringPivot];
      }
      template.cameraAnchors.cockpit = {
        ...template.cameraAnchors.cockpit,
        offsetX: fb.dx,
        offsetY: fb.dy,
        offsetZ: fb.dz,
        lookY: fb.dy + fb.lookDy,
        lookDist: 18.0,
        fovMin: fb.closedCockpit ? 74 : 72,
        fovMax: fb.closedCockpit ? 80 : 78,
      };
      template.cameraAnchors.tcam = {
        ...template.cameraAnchors.tcam,
        offsetX: 0,
        offsetY: fb.tcamY,
        offsetZ: fb.tcamZ,
        lookY: fb.closedCockpit ? -2.45 : -4.00,
        lookDist: 18.0,
        fovMin: fb.closedCockpit ? 64 : 61,
        fovMax: fb.closedCockpit ? 70 : 67,
      };
    }
  }

  // Centratura volante sul pivot esatto normalizzato sul piano frontale del display (uniforme su tutti gli 11 team)
  if (rawSteeringParts.length > 0) {
    let pivot = [...STEERING_PIVOT];
    if (!familyInfo.hasSf25Mat) {
      const swBox = new THREE.Box3();
      let rawLcdBox = null;
      let hubCenterOverride = null;
      for (const part of rawSteeringParts) {
        if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
        if (!part.geometry.boundingBox) continue;
        swBox.union(part.geometry.boundingBox);
        if (!rawLcdBox && isSteeringLcdMaterialRole(part.matName)) {
          rawLcdBox = part.geometry.boundingBox.clone();
        }
        // True hub / emblem center override (fixes eccentric vertical/lateral rotation on asymmetric butterfly rims)
        if (
          (template.teamId === 'mercedes_amg_gt3' && /^mi_carbon_fiber_tile_tow_normalmap_steering_wheel$/i.test(part.matName)) ||
          (template.teamId === 'bmw_m4_gt3_2022' && /^bmw_m4gt3_2022badgea_material$/i.test(part.matName)) ||
          (template.teamId === 'corvette_c8r_gt3_tf_sport' && /^cockpit-paintgold_/i.test(part.parentNodeName || ''))
        ) {
          hubCenterOverride = part.geometry.boundingBox.getCenter(new THREE.Vector3());
        }
      }
      if (!swBox.isEmpty()) {
        const swCenter = new THREE.Vector3();
        swBox.getCenter(swCenter);
        if (hubCenterOverride) {
          swCenter.x = hubCenterOverride.x;
          swCenter.y = hubCenterOverride.y;
        }
        // Allinea il piano frontale (LCD o cornice frontale) a localZ = -0.0211 come la Ferrari SF-26
        const frontFaceZ = rawLcdBox
          ? (rawLcdBox.min.z + rawLcdBox.max.z) * 0.5
          : swBox.min.z + 0.0074;
        pivot = [swCenter.x, swCenter.y, frontFaceZ + 0.0211];
      }
    }
    template.steeringPivot = pivot;

    // Translate to hub-centered local space first
    for (const part of rawSteeringParts) {
      part.geometry.translate(-pivot[0], -pivot[1], -pivot[2]);
      part.geometry.computeBoundingBox();
    }

    // Measure true tilted steering column plane pitch (dz/dy) on outer rim vertices for classic/WEC/GT3 cars
    // so tilted steering wheels rotate strictly in their own plane without off-axis wobbling!
    let columnPitchRad = 0;
    if (template.teamId === 'ferrari_296_gt3') {
      // Measure true faceplate pitch strictly from front-facing normals of the wheel rim (`mat_225`)
      // so turning the wheel stays dead-flat in its column plane instead of tilting backward.
      let nx = 0, ny = 0, nz = 0, nNorm = 0;
      for (const part of rawSteeringParts) {
        if (!/^mat_225$/i.test(part.matName || '')) continue;
        const normAttr = part.geometry.getAttribute('normal');
        if (!normAttr) continue;
        for (let i = 0; i < normAttr.count; i++) {
          const vx = normAttr.getX(i);
          const vy = normAttr.getY(i);
          const vz = normAttr.getZ(i);
          if (vz < -0.7) {
            nx += vx;
            ny += vy;
            nz += vz;
            nNorm++;
          }
        }
      }
      if (nNorm >= 24 && Math.abs(nz) > 1e-4) {
        const measuredPitch = Math.atan2(ny, -nz);
        if (Math.abs(measuredPitch) > 0.045 && Math.abs(measuredPitch) < 0.65) {
          columnPitchRad = measuredPitch;
        }
      }
    } else if (isClassicTemplateKey(template.teamId)) {
      let sy = 0, sz = 0, syy = 0, syz = 0, nP = 0;
      for (const part of rawSteeringParts) {
        const pos = part.geometry.getAttribute('position');
        if (!pos) continue;
        const step = Math.max(1, Math.floor(pos.count / 450));
        for (let i = 0; i < pos.count; i += step) {
          const vx = pos.getX(i);
          const vy = pos.getY(i);
          const vz = pos.getZ(i);
          if (Math.abs(vx) > 0.045 && vz < 0.065) {
            sy += vy;
            sz += vz;
            syy += vy * vy;
            syz += vy * vz;
            nP++;
          }
        }
      }
      const denom = nP * syy - sy * sy;
      if (nP >= 24 && denom > 1e-8) {
        // Plane z = m * y + c: rotating by -atan(m) around +X flattens z' = y*sin(-a) + (m*y)*cos(-a) = 0,
        // and applying steeringWheelGroup.rotation.x = +atan(m) restores the exact steering column tilt!
        const rawSlope = (nP * syz - sy * sz) / denom;
        const measuredPitch = Math.atan(rawSlope);
        if (Math.abs(measuredPitch) > 0.045 && Math.abs(measuredPitch) < 0.65) {
          columnPitchRad = measuredPitch;
        }
      }
    }
    template.steeringColumnPitchRad = columnPitchRad;

    const localSwBox = new THREE.Box3();
    for (const part of rawSteeringParts) {
      if (columnPitchRad !== 0) {
        part.geometry.rotateX(-columnPitchRad);
      }
      part.geometry.computeBoundingBox();
      part.geometry.computeBoundingSphere();
      if (part.geometry.boundingBox) localSwBox.union(part.geometry.boundingBox);
      template.steeringParts.push(part);
    }

    // Calcola metriche esatte del display OLED e della barra 15 LED in coordinate locali del volante
    let displayMetrics = {
      lcdPos: [0, 0.044, -0.0226],
      lcdSize: [0.095, 0.055],
      lcdPitch: 0,
      ledPos: [0, 0.0755, -0.0228],
      ledSpan: 0.084,
      needsBackplate: false,
    };

    const lcdPart = template.steeringParts.find((p) =>
      isSteeringLcdMaterialRole(p.matName, template.teamId)
    );
    if (lcdPart && lcdPart.geometry.boundingBox && template.teamId === 'renault_r25') {
      // Renault R25: striscia LCD compatta reale (~54 x 13.4 mm) bloccata dentro il volante rotante
      const lb = lcdPart.geometry.boundingBox;
      const lcdW = (lb.max.x - lb.min.x) + 0.0012;
      const lcdH = (lb.max.y - lb.min.y) + 0.0012;
      const lcdCx = (lb.min.x + lb.max.x) * 0.5;
      const lcdCy = (lb.min.y + lb.max.y) * 0.5;
      const lcdFrontZ = lb.min.z;

      let lcdPitch = 0;
      const nAttr = lcdPart.geometry.getAttribute('normal');
      if (nAttr && nAttr.count > 0) {
        const avgN = new THREE.Vector3();
        for (let i = 0; i < nAttr.count; i++) {
          avgN.x += nAttr.getX(i);
          avgN.y += nAttr.getY(i);
          avgN.z += nAttr.getZ(i);
        }
        if (avgN.lengthSq() > 1e-6) {
          avgN.normalize();
          if (avgN.z < -0.5) {
            lcdPitch = Math.asin(clamp(avgN.y, -0.18, 0.18));
          }
        }
      }

      // Nasconde il rettangolo verde statico originale e lo sostituisce con lo schermo LCD live (tachimetro + marcia + RPM)
      lcdPart.hideInCockpitOverlay = true;
      template.enableOledInCockpit = true;

      displayMetrics = {
        lcdPos: [lcdCx, lcdCy, lcdFrontZ - 0.0012],
        lcdSize: [lcdW, lcdH],
        lcdPitch,
        ledPos: [lcdCx, lcdCy + lcdH * 0.8, lcdFrontZ - 0.0012],
        ledSpan: lcdW,
        needsBackplate: false,
        hideLeds: true,
        layout: 'compact_strip',
      };
    } else if (lcdPart && lcdPart.geometry.boundingBox) {
      const lb = lcdPart.geometry.boundingBox;
      const lcdW = clamp((lb.max.x - lb.min.x) + 0.0022, 0.082, 0.108);
      const lcdH = clamp((lb.max.y - lb.min.y) + 0.0022, 0.048, 0.066);
      const lcdCx = (lb.min.x + lb.max.x) * 0.5;
      const lcdCy = (lb.min.y + lb.max.y) * 0.5;
      let lcdFrontZ = lb.min.z;

      // Nasconde i quad KERS/indicatori statici che si sovrappongono al display live OLED
      // e porta lo schermo OLED sempre davanti a qualunque residuo sullo schermo
      for (const part of template.steeringParts) {
        if (!isSteeringStaticOverlayRole(part.matName) || !part.geometry.boundingBox) continue;
        const pb = part.geometry.boundingBox;
        const overlapsLcd =
          pb.max.x >= lcdCx - lcdW * 0.54 &&
          pb.min.x <= lcdCx + lcdW * 0.54 &&
          pb.max.y >= lcdCy - lcdH * 0.54 &&
          pb.min.y <= lcdCy + lcdH * 0.54;
        if (overlapsLcd) {
          lcdFrontZ = Math.min(lcdFrontZ, pb.min.z);
          part.hideInCockpitOverlay = true;
        }
      }

      let lcdPitch = 0;
      const nAttr = lcdPart.geometry.getAttribute('normal');
      if (nAttr && nAttr.count > 0) {
        const avgN = new THREE.Vector3();
        for (let i = 0; i < nAttr.count; i++) {
          avgN.x += nAttr.getX(i);
          avgN.y += nAttr.getY(i);
          avgN.z += nAttr.getZ(i);
        }
        if (avgN.lengthSq() > 1e-6) {
          avgN.normalize();
          if (avgN.z < -0.5) {
            lcdPitch = Math.asin(clamp(avgN.y, -0.18, 0.18));
          }
        }
      }

      // Individua la barra LED di cambiata reale sopra il display LCD
      const targetLedY = lcdCy + lcdH * 0.5 + 0.008;
      let bestRev = null;
      let bestRevScore = Infinity;
      let fallbackLedMinZ = lcdFrontZ;
      for (const part of template.steeringParts) {
        if (!part.geometry.boundingBox) continue;
        const pb = part.geometry.boundingBox;
        const pw = pb.max.x - pb.min.x;
        const ph = pb.max.y - pb.min.y;
        const pcy = (pb.min.y + pb.max.y) * 0.5;
        if (isSteeringShiftLedMaterialRole(part.matName) && pcy > lcdCy + lcdH * 0.25) {
          fallbackLedMinZ = Math.min(fallbackLedMinZ, pb.min.z);
          if (ph < 0.018 && pw > 0.065 && pw < 0.135) {
            const priorityBias = /^(vehicle_revs|rev_lights|plastic_interior\.002)/i.test(part.matName) ? 0 : 0.004;
            const score = Math.abs(pcy - targetLedY) + priorityBias;
            if (score < bestRevScore) {
              bestRevScore = score;
              bestRev = { pb, pw, pcy };
            }
          }
        }
      }

      const maxLedY = !localSwBox.isEmpty() ? localSwBox.max.y - 0.0045 : targetLedY + 0.01;
      const ledY = bestRev
        ? clamp(bestRev.pcy, lcdCy + lcdH * 0.5 + 0.0048, maxLedY)
        : clamp(targetLedY, lcdCy + lcdH * 0.5 + 0.005, maxLedY);
      const ledZ = (bestRev ? Math.min(bestRev.pb.min.z, lcdFrontZ) : fallbackLedMinZ) - 0.0014;
      const ledSpan = bestRev
        ? clamp(bestRev.pw * 0.88, 0.076, 0.094)
        : clamp(lcdW * 0.88, 0.076, 0.092);

      displayMetrics = {
        lcdPos: [lcdCx, lcdCy, lcdFrontZ - 0.0018],
        lcdSize: [lcdW, lcdH],
        lcdPitch,
        ledPos: [lcdCx, ledY, ledZ],
        ledSpan,
        needsBackplate: false,
      };
    } else if (!familyInfo.hasSf25Mat) {
      // Volante single-material con finestra incassata centrale (es. Racing Bulls `material_0`):
      // sostituisce il materiale bianco condiviso con la carrozzeria con fibra di carbonio F1 scura + comandi antracite
      const carbonWheelMat = new THREE.MeshStandardMaterial({
        name: 'f1_sw_carbon_matte',
        color: 0x161a22,
        roughness: 0.44,
        metalness: 0.22,
        envMapIntensity: 0.46,
      });
      const buttonsPlateMat = new THREE.MeshStandardMaterial({
        name: 'f1_sw_buttons_anodized',
        color: 0x2a3140,
        roughness: 0.34,
        metalness: 0.38,
        envMapIntensity: 0.56,
      });
      for (const part of template.steeringParts) {
        if (/^material_0$/i.test(part.matName || '')) {
          const pb = part.geometry.boundingBox;
          const depthZ = pb ? pb.max.z - pb.min.z : 0.05;
          part.material = depthZ < 0.015 ? buttonsPlateMat : carbonWheelMat;
        }
      }
      displayMetrics = {
        lcdPos: [0, 0.036, -0.0212],
        lcdSize: [0.090, 0.054],
        lcdPitch: 0,
        ledPos: [0, 0.0735, -0.0215],
        ledSpan: 0.082,
        needsBackplate: true,
      };
    }

    template.steeringDisplayMetrics = displayMetrics;

    // Posizione in vista Prima Persona ancorata all'occhio calibrato della specifica monoposto
    // (garantisce display OLED + 15 LED identici, centrati e zero volante fluttuante su Alpine/RB/Williams/Haas/McLaren)
    if (familyInfo.hasSf25Mat) {
      template.cockpitWheelPosition = [0, 0.670, 0.326];
    } else if (isClassicTemplateKey(template.teamId)) {
      // Keep every classic / WEC steering wheel strictly at its authentic Blender steering shaft position!
      const p = template.steeringPivot;
      template.cockpitWheelPosition = [p[0], p[1], p[2]];
      const CLASSIC_MODEL_TUNING = {
        ferrari_499p: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.140, dz: -0.360, lookDy: -0.16, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.40, offsetZ: -0.05, lookY: -2.20, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 0.90, offsetX: 0, offsetY: 0.004, offsetZ: 0.002, pitchDeltaX: 0 },
        },
        renault_r25: {
          cockpit: { dx: 0, dy: 0.195, dz: -0.370, lookDy: -0.28, fovMin: 72, fovMax: 78 },
          tcam: { offsetX: 0, offsetY: 1.26, offsetZ: -0.26, lookY: -4.15, fovMin: 61, fovMax: 67 },
          handCalibration: { scaleXY: 0.96, offsetX: 0, offsetY: 0.004, offsetZ: 0.002, pitchDeltaX: 0 },
        },
        red_bull_rb16b: {
          cockpit: { dx: 0, dy: 0.155, dz: -0.360, lookDy: -0.21, minY: 0.66, fovMin: 72, fovMax: 78 },
          tcam: { offsetX: 0, offsetY: 1.24, offsetZ: -0.24, lookY: -4.35, fovMin: 61, fovMax: 67 },
          handCalibration: { scaleXY: 1.00, offsetX: 0, offsetY: -0.012, offsetZ: 0, pitchDeltaX: 0 },
        },
        ferrari_sf71h: {
          cockpit: { dx: 0, dy: 0.128, dz: -0.360, lookDy: -0.17, minY: 0.64, fovMin: 72, fovMax: 78 },
          tcam: { offsetX: 0, offsetY: 1.21, offsetZ: -0.28, lookY: -4.35, fovMin: 61, fovMax: 67 },
          handCalibration: { scaleXY: 0.99, offsetX: 0, offsetY: -0.014, offsetZ: 0, pitchDeltaX: 0 },
        },
        ferrari_f60: {
          cockpit: { dx: 0, dy: 0.195, dz: -0.370, lookDy: -0.29, fovMin: 72, fovMax: 78 },
          tcam: { offsetX: 0, offsetY: 1.24, offsetZ: -0.20, lookY: -4.40, fovMin: 61, fovMax: 67 },
          handCalibration: { scaleXY: 1.03, offsetX: 0, offsetY: -0.010, offsetZ: 0, pitchDeltaX: 0 },
        },
        ferrari_f2001: {
          cockpit: { dx: 0, dy: 0.215, dz: -0.370, lookDy: -0.29, fovMin: 72, fovMax: 78 },
          tcam: { offsetX: 0, offsetY: 1.28, offsetZ: -0.26, lookY: -4.20, fovMin: 61, fovMax: 67 },
          handCalibration: { scaleXY: 1.04, offsetX: 0, offsetY: 0.024, offsetZ: 0, pitchDeltaX: 0 },
        },
        alfa_romeo_t33_2: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.195, dz: -0.380, lookDy: -0.15, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.38, offsetZ: -0.25, lookY: -2.60, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.00, offsetX: 0, offsetY: 0.005, offsetZ: 0.002, pitchDeltaX: 0 },
        },
        bugatti_eb110_lm: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.210, dz: -0.370, lookDy: -0.18, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.34, offsetZ: -0.20, lookY: -2.60, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.18, offsetX: 0, offsetY: 0.010, offsetZ: 0.004, pitchDeltaX: 0 },
        },
        lamborghini_huracan_gt3: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.190, dz: -0.380, lookDy: -0.18, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.46, offsetZ: -0.15, lookY: -2.40, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.00, offsetX: 0, offsetY: 0.004, offsetZ: 0.004, pitchDeltaX: 0 },
        },
        mercedes_amg_gt3: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.215, dz: -0.385, lookDy: -0.26, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.46, offsetZ: -0.15, lookY: -2.40, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.28, offsetX: 0, offsetY: -0.012, offsetZ: -0.006, pitchDeltaX: 0 },
        },
        bmw_m3_touring_24h: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.205, dz: -0.380, lookDy: -0.18, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.62, offsetZ: -0.15, lookY: -2.60, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.00, offsetX: 0, offsetY: 0.004, offsetZ: 0.004, pitchDeltaX: 0 },
        },
        // --- 5 New F1 Classics ---
        ferrari_f2004: {
          cockpit: { dx: 0, dy: 0.185, dz: -0.350, lookDy: -0.26, fovMin: 72, fovMax: 78 },
          tcam: { offsetX: 0, offsetY: 1.24, offsetZ: -0.26, lookY: -4.25, fovMin: 61, fovMax: 67 },
          handCalibration: { scaleXY: 1.04, offsetX: 0, offsetY: 0.028, offsetZ: 0, pitchDeltaX: 0 },
        },
        ferrari_312t_1976: {
          cockpitWheelOffset: [0, 0.095, -0.025],
          cockpit: { dx: 0, dy: 0.365, dz: -0.390, lookDy: -0.35, fovMin: 72, fovMax: 78 },
          tcam: { offsetX: 0, offsetY: 1.32, offsetZ: -0.22, lookY: -4.00, fovMin: 61, fovMax: 67 },
          handCalibration: { scaleXY: 1.02, offsetX: 0, offsetY: 0.015, offsetZ: 0.004, pitchDeltaX: 0 },
        },
        mclaren_mp44_1988: {
          cockpitWheelOffset: [0, 0.045, 0],
          cockpit: { dx: 0, dy: 0.245, dz: -0.355, lookDy: -0.28, fovMin: 72, fovMax: 78 },
          tcam: { offsetX: 0, offsetY: 1.28, offsetZ: -0.24, lookY: -4.20, fovMin: 61, fovMax: 67 },
          handCalibration: { scaleXY: 0.96, offsetX: 0, offsetY: 0.020, offsetZ: 0, pitchDeltaX: 0 },
        },
        mclaren_mp423_2008: {
          cockpit: { dx: 0, dy: 0.200, dz: -0.370, lookDy: -0.28, fovMin: 72, fovMax: 78 },
          tcam: { offsetX: 0, offsetY: 1.25, offsetZ: -0.24, lookY: -4.35, fovMin: 61, fovMax: 67 },
          handCalibration: { scaleXY: 1.00, offsetX: 0, offsetY: 0.006, offsetZ: 0, pitchDeltaX: 0 },
        },
        lotus_72d_1972: {
          cockpit: { dx: 0, dy: 0.240, dz: -0.360, lookDy: -0.25, fovMin: 72, fovMax: 78 },
          tcam: { offsetX: 0, offsetY: 1.28, offsetZ: -0.22, lookY: -4.00, fovMin: 61, fovMax: 67 },
          handCalibration: { scaleXY: 0.86, offsetX: 0, offsetY: 0.010, offsetZ: 0.006, pitchDeltaX: 0 },
        },
        // --- WEC / Le Mans ---
        mazda_787b_1991: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.195, dz: -0.370, lookDy: -0.18, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.32, offsetZ: -0.22, lookY: -2.60, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.05, offsetX: 0, offsetY: 0.006, offsetZ: 0.004, pitchDeltaX: 0 },
        },
        peugeot_9x8_evo_2024: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.185, dz: -0.370, lookDy: -0.17, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.36, offsetZ: -0.18, lookY: -2.55, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.02, offsetX: 0, offsetY: 0.004, offsetZ: 0.004, pitchDeltaX: 0 },
        },
        cadillac_v_series_r_2023: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.185, dz: -0.370, lookDy: -0.17, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.38, offsetZ: -0.18, lookY: -2.55, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.02, offsetX: 0, offsetY: 0.004, offsetZ: 0.004, pitchDeltaX: 0 },
        },
        // --- 5 New GT3 ---
        ferrari_296_gt3: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.210, dz: -0.395, lookDy: -0.19, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.48, offsetZ: -0.15, lookY: -2.45, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 0.98, offsetX: 0, offsetY: -0.002, offsetZ: 0.002, pitchDeltaX: 0 },
        },
        porsche_992_gt3_r_2024: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.195, dz: -0.375, lookDy: -0.18, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.50, offsetZ: -0.15, lookY: -2.45, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.06, offsetX: 0, offsetY: 0.004, offsetZ: 0.002, pitchDeltaX: 0 },
        },
        bmw_m4_gt3_2022: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.195, dz: -0.380, lookDy: -0.20, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.52, offsetZ: -0.15, lookY: -2.45, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.10, offsetX: 0, offsetY: 0.006, offsetZ: -0.004, pitchDeltaX: 0 },
        },
        bmw_m4_gt3_carbon_2022: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.195, dz: -0.390, lookDy: -0.19, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.52, offsetZ: -0.15, lookY: -2.45, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.06, offsetX: 0, offsetY: 0.004, offsetZ: 0.002, pitchDeltaX: 0 },
        },
        corvette_c8r_gt3_tf_sport: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.195, dz: -0.385, lookDy: -0.18, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.48, offsetZ: 0.06, lookY: -2.45, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.08, offsetX: 0, offsetY: 0.008, offsetZ: 0.002, pitchDeltaX: 0 },
        },
        audi_r8_lms_gt3_2019: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.195, dz: -0.365, lookDy: -0.17, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.46, offsetZ: -0.15, lookY: -2.45, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.06, offsetX: 0, offsetY: 0.006, offsetZ: 0.002, pitchDeltaX: 0 },
        },
        mclaren_720s_gt3_2020: {
          closedCockpit: true,
          cockpit: { dx: p[0], dy: 0.185, dz: -0.375, lookDy: -0.17, fovMin: 74, fovMax: 80 },
          tcam: { offsetX: 0, offsetY: 1.44, offsetZ: -0.15, lookY: -2.45, fovMin: 64, fovMax: 70 },
          handCalibration: { scaleXY: 1.06, offsetX: 0, offsetY: 0.004, offsetZ: 0.002, pitchDeltaX: 0 },
        },
      };
      const cfg = CLASSIC_MODEL_TUNING[template.teamId];
      if (cfg) {
        if (Array.isArray(cfg.cockpitWheelOffset)) {
          template.cockpitWheelPosition = [
            p[0] + cfg.cockpitWheelOffset[0],
            p[1] + cfg.cockpitWheelOffset[1],
            p[2] + cfg.cockpitWheelOffset[2],
          ];
        }
        const minCockpitY = cfg.closedCockpit ? 0.68 : (cfg.cockpit.minY ?? 0.72);
        const maxCockpitY = cfg.closedCockpit ? 1.18 : 1.12;
        const ckptY = clamp(p[1] + cfg.cockpit.dy, minCockpitY, maxCockpitY);
        const ckptZ = p[2] + cfg.cockpit.dz;
        template.isClosedCockpit = Boolean(cfg.closedCockpit);
        if (cfg.hideHandsInCockpit) template.hideHandsInCockpit = true;
        template.handCalibration = cfg.handCalibration || null;
        template.cameraAnchors.cockpit = {
          ...template.cameraAnchors.cockpit,
          offsetX: cfg.cockpit.dx ?? 0,
          offsetY: ckptY,
          offsetZ: ckptZ,
          lookY: ckptY + cfg.cockpit.lookDy,
          lookDist: 18.0,
          fovMin: cfg.cockpit.fovMin,
          fovMax: cfg.cockpit.fovMax,
        };
        template.cameraAnchors.tcam = {
          ...template.cameraAnchors.tcam,
          offsetX: cfg.tcam.offsetX,
          offsetY: cfg.tcam.offsetY,
          offsetZ: cfg.tcam.offsetZ,
          lookY: cfg.tcam.lookY,
          lookDist: 18.0,
          fovMin: cfg.tcam.fovMin,
          fovMax: cfg.tcam.fovMax,
        };
      } else {
        const ckptY = clamp(p[1] + 0.195, 0.72, 0.92);
        const ckptZ = p[2] - 0.37;
        template.cameraAnchors.cockpit = {
          ...template.cameraAnchors.cockpit,
          offsetX: 0,
          offsetY: ckptY,
          offsetZ: ckptZ,
          lookY: ckptY - 0.30,
          lookDist: 18.0,
          fovMin: 72,
          fovMax: 78,
        };
        const tc = template.cameraAnchors.tcam;
        template.cameraAnchors.tcam = {
          ...tc,
          offsetY: Math.min(tc.offsetY, 1.24),
          offsetZ: Math.max(tc.offsetZ, p[2] - 0.62),
        };
      }
    } else {
      const ckptCam = template.cameraAnchors.cockpit;
      const targetLcdY = ckptCam.offsetY - 0.0763;
      const extraZ =
        template.teamId === 'mercedes'
          ? 0.014
          : template.teamId === 'aston_martin' || template.teamId === 'williams' || template.teamId === 'audi'
            ? 0.010
            : 0;
      const targetLcdZ = ckptCam.offsetZ + 0.300 + extraZ;
      const lcdFaceLocalZ = displayMetrics.lcdPos[2] + 0.0018;
      template.cockpitWheelPosition = [
        -displayMetrics.lcdPos[0],
        clamp(targetLcdY - displayMetrics.lcdPos[1], ckptCam.offsetY - 0.132, ckptCam.offsetY - 0.114),
        clamp(targetLcdZ - lcdFaceLocalZ, ckptCam.offsetZ + 0.305, ckptCam.offsetZ + 0.352),
      ];
    }

    if (!localSwBox.isEmpty()) {
      let maxX = -Infinity;
      for (const part of template.steeringParts) {
        if (part.hideInCockpitOverlay) continue;
        const pos = part.geometry.getAttribute('position');
        if (!pos) continue;
        for (let i = 0; i < pos.count; i++) {
          const vx = pos.getX(i);
          if (vx > maxX) maxX = vx;
        }
      }
      const swWidth = localSwBox.max.x - localSwBox.min.x;
      if (!Number.isFinite(maxX) || maxX < 0.08) {
        maxX = swWidth * 0.5;
      }

      // Campiona la barra impugnatura esterna reale (`+X` ore 9 / speculare `-X` ore 3) sotto il foro pollice
      // (`y in [-0.042, -0.006]`, `z < 0.025` per escludere le palette del cambio posteriori) su TUTTE le 11 vetture.
      let bxMin = Infinity;
      let bxMax = -Infinity;
      let bzMin = Infinity;
      let bzMax = -Infinity;
      let gySum = 0;
      let gCount = 0;

      // Regressione lineare z(y) lungo la barra impugnatura esterna per il cant ergonomico del volante
      let sy = 0;
      let sz = 0;
      let syy = 0;
      let syz = 0;
      let pCount = 0;

      for (const part of template.steeringParts) {
        if (part.hideInCockpitOverlay) continue;
        const pos = part.geometry.getAttribute('position');
        if (!pos) continue;
        for (let i = 0; i < pos.count; i++) {
          const vx = pos.getX(i);
          const vy = pos.getY(i);
          const vz = pos.getZ(i);
          if (vx > maxX - 0.030 && vy >= -0.042 && vy <= -0.006 && vz < 0.025) {
            if (vx < bxMin) bxMin = vx;
            if (vx > bxMax) bxMax = vx;
            if (vz < bzMin) bzMin = vz;
            if (vz > bzMax) bzMax = vz;
            gySum += vy;
            gCount++;
          }
          if (Math.abs(vx) > maxX - 0.030 && vy >= -0.055 && vy <= 0.045 && vz < 0.025) {
            sy += vy;
            sz += vz;
            syy += vy * vy;
            syz += vy * vz;
            pCount++;
          }
        }
      }

      const computedGripHalfX = gCount >= 12 ? 0.5 * (bxMin + bxMax) : swWidth * 0.435;
      const computedGripZ = gCount >= 12 ? 0.5 * (bzMin + bzMax) : -0.0107;
      const computedGripY = gCount >= 12 ? gySum / gCount : -0.0154;
      const pitchDenom = pCount * syy - sy * sy;
      const wheelPitchRad =
        pCount >= 20 && pitchDenom > 1e-9
          ? clamp(Math.atan((pCount * syz - sy * sz) / pitchDenom), -0.45, 0.45)
          : -0.171;

      template.steeringGripMetrics = {
        gripHalfX: clamp(computedGripHalfX, 0.100, 0.168),
        gripY: clamp(computedGripY, -0.032, 0.004),
        gripZ: clamp(computedGripZ, -0.022, 0.006),
        wheelPitchRad,
        outerHalfWidth: maxX,
      };
    }
  }

  // Seconda passata: calcola centro geometrico esatto e vero asse 3D (camber/toe) via PCA su `tyre_tread`.
  // Allinea le mesh rotanti sull'asse locale +X (zero precessione laterale / wobble), ri-centra nel frame
  // privo di camber e ripristina l'inclinazione camber autentica sul gruppo statico `camberGroup`.
  const centerBox = new THREE.Box3();
  const centerVec = new THREE.Vector3();
  const localCenterVec = new THREE.Vector3();

  for (const qKey of WHEEL_KEYS) {
    const spinList = rawWheelParts[qKey].spin;
    const brakeList = rawWheelParts[qKey].brake;

    centerBox.makeEmpty();
    const treadParts = spinList.filter((p) => p.matName === 'tyre_tread');
    const tireRefParts = spinList.filter((p) => isWheelRefTireRole(p.matName, template.teamId));
    const sideParts = spinList.filter((p) => p.matName === 'tyre_sides');
    const refParts =
      treadParts.length > 0
        ? treadParts
        : tireRefParts.length > 0
          ? tireRefParts
          : sideParts.length > 0
            ? sideParts
            : spinList;

    for (const part of refParts) {
      if (!part.geometry.boundingBox) {
        part.geometry.computeBoundingBox();
      }
      if (part.geometry.boundingBox) {
        centerBox.union(part.geometry.boundingBox);
      }
    }

    let cx0;
    let cy0;
    let cz0;
    if (!centerBox.isEmpty()) {
      centerBox.getCenter(centerVec);
      cx0 = centerVec.x;
      cy0 = centerVec.y;
      cz0 = centerVec.z;
    } else {
      [cx0, cy0, cz0] = WHEEL_CENTERS[qKey];
    }

    const axle = refParts.length > 0 ? computeWheelAxleVector(refParts) : UNIT_X.clone();
    const qToX = new THREE.Quaternion().setFromUnitVectors(axle, UNIT_X);
    const qFromX = qToX.clone().invert();

    for (const part of spinList) {
      part.geometry.translate(-cx0, -cy0, -cz0);
      part.geometry.applyQuaternion(qToX);
      part.geometry.computeBoundingBox();
    }

    // Ri-centratura esatta nel frame allineato all'asse reale (senza bias da camber sulla bounding-box)
    centerBox.makeEmpty();
    for (const part of refParts) {
      if (part.geometry.boundingBox) {
        centerBox.union(part.geometry.boundingBox);
      }
    }
    if (!centerBox.isEmpty()) {
      centerBox.getCenter(localCenterVec);
    } else {
      localCenterVec.set(0, 0, 0);
    }

    const shiftCarSpace = localCenterVec.clone().applyQuaternion(qFromX);
    const finalCx = cx0 + shiftCarSpace.x;
    const finalCy = cy0 + shiftCarSpace.y;
    const finalCz = cz0 + shiftCarSpace.z;

    template.wheelCenters[qKey] = [finalCx, finalCy, finalCz];
    template.wheelAxleQuaternions[qKey] = qFromX;

    for (const part of spinList) {
      part.geometry.translate(-localCenterVec.x, -localCenterVec.y, -localCenterVec.z);
      part.geometry.computeBoundingBox();
      part.geometry.computeBoundingSphere();
      template.wheelParts[qKey].spin.push(part);
    }

    for (const part of brakeList) {
      part.geometry.translate(-finalCx, -finalCy, -finalCz);
      part.geometry.computeBoundingBox();
      part.geometry.computeBoundingSphere();
      template.wheelParts[qKey].brake.push(part);
    }
  }

  // Metriche dimensionali normalizzate e ancoraggi decal universali
  const frontZAvg = (template.wheelCenters.fl[2] + template.wheelCenters.fr[2]) * 0.5;
  const rearZAvg = (template.wheelCenters.rl[2] + template.wheelCenters.rr[2]) * 0.5;
  template.wheelbaseM = Math.abs(frontZAvg - rearZAvg);
  if (!fullCarBounds.isEmpty()) {
    const size = new THREE.Vector3();
    fullCarBounds.getSize(size);
    template.widthM = size.x;
    template.lengthM = size.z;
    const maxY = fullCarBounds.max.y;
    template.numberDecalAnchors = {
      nose: {
        y: Math.max(0.48, Math.min(0.76, maxY * 0.60)),
        z: frontZAvg - 0.08,
        pitch: -Math.PI / 2 + 0.19,
      },
      fin: {
        x: 0.024,
        y: Math.max(0.72, Math.min(0.95, maxY * 0.76)),
        z: rearZAvg + 0.34,
      },
    };
  }

  // Posizionamento accurato delle luci posteriori sul bordo di uscita del modello GLB
  template.rearWingZ = template.rearLightZ + 0.04;

  // Separa i triangoli della colonna centrale Halo sulle sole F1 con Halo prima del merge geometrie
  extractHaloCentralPillar(template);

  // Fonde in un'unica BufferGeometry le parti scocca con stesso materiale e firma attributi
  // (riduce i draw call di Alpine/Haas/Williams da ~200 a ~25 senza alcuna perdita visiva).
  if (template.bodyParts.length > 1) {
    const groups = new Map();
    const unmerged = [];
    for (const part of template.bodyParts) {
      if (
        !part?.geometry ||
        !part.material ||
        FERRARI_SPONSOR_MATERIALS.has(part.matName) ||
        isNumbersMaterialRole(part.matName)
      ) {
        unmerged.push(part);
        continue;
      }
      const attrSig = Object.keys(part.geometry.attributes).sort().join(',');
      const key = `${part.material.uuid}|${part.matName}|${part.castShadow ? 1 : 0}|${part.hideInCockpitView ? 1 : 0}|${part.isHaloPillarPart ? 1 : 0}|${Boolean(part.geometry.index)}|${attrSig}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(part);
    }
    const mergedParts = [...unmerged];
    for (const list of groups.values()) {
      if (list.length === 1) {
        mergedParts.push(list[0]);
        continue;
      }
      const geos = list.map((p) => p.geometry);
      const mergedGeo = mergeGeometries(geos, false);
      if (mergedGeo) {
        mergedGeo.computeBoundingBox();
        mergedGeo.computeBoundingSphere();
        for (const g of geos) g.dispose();
        mergedParts.push({
          geometry: mergedGeo,
          material: list[0].material,
          matName: list[0].matName,
          castShadow: list[0].castShadow,
          hideInCockpitView: Boolean(list[0].hideInCockpitView),
          isHaloPillarPart: Boolean(list[0].isHaloPillarPart),
        });
      } else {
        for (const p of list) mergedParts.push(p);
      }
    }
    template.bodyParts = mergedParts;

    for (const qKey of WHEEL_KEYS) {
      const spinList = template.wheelParts[qKey]?.spin;
      if (!spinList || spinList.length <= 1) continue;
      const wGroups = new Map();
      for (const part of spinList) {
        if (!part?.geometry || !part.material) continue;
        const attrSig = Object.keys(part.geometry.attributes).sort().join(',');
        const key = `${part.material.uuid}|${part.matName}|${part.castShadow ? 1 : 0}|${Boolean(part.geometry.index)}|${attrSig}`;
        if (!wGroups.has(key)) wGroups.set(key, []);
        wGroups.get(key).push(part);
      }
      const mergedSpin = [];
      for (const list of wGroups.values()) {
        if (list.length === 1) {
          mergedSpin.push(list[0]);
          continue;
        }
        const geos = list.map((p) => p.geometry);
        const mergedGeo = mergeGeometries(geos, false);
        if (mergedGeo) {
          mergedGeo.computeBoundingBox();
          mergedGeo.computeBoundingSphere();
          for (const g of geos) g.dispose();
          mergedSpin.push({
            geometry: mergedGeo,
            material: list[0].material,
            matName: list[0].matName,
            castShadow: list[0].castShadow,
          });
        } else {
          for (const p of list) mergedSpin.push(p);
        }
      }
      template.wheelParts[qKey].spin = mergedSpin;
    }
  }

  // Grounding exact tire/body bottom to Y=0 for models with stray lower nodes or raised origin (MP4/4, Mazda 787B, Cadillac, Ferrari 296 GT3)
  if (
    template.teamId === 'mclaren_mp44_1988' ||
    template.teamId === 'mazda_787b_1991' ||
    template.teamId === 'cadillac_v_series_r_2023' ||
    template.teamId === 'ferrari_296_gt3'
  ) {
    let minGroundY = Infinity;
    if (template.teamId === 'ferrari_296_gt3') {
      for (const part of template.bodyParts) {
        if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
        if (part.geometry.boundingBox) {
          minGroundY = Math.min(minGroundY, part.geometry.boundingBox.min.y);
        }
      }
    } else {
      for (const qKey of ['fl', 'fr', 'rl', 'rr']) {
        const wc = template.wheelCenters[qKey];
        const sp = template.wheelParts[qKey]?.spin || [];
        if (!wc || !sp.length) continue;
        for (const p of sp) {
          if (!p.geometry.boundingBox) p.geometry.computeBoundingBox();
          if (p.geometry.boundingBox) {
            minGroundY = Math.min(minGroundY, wc[1] + p.geometry.boundingBox.min.y);
          }
        }
      }
    }
    if (Number.isFinite(minGroundY) && Math.abs(minGroundY) > 0.008 && Math.abs(minGroundY) < 0.8) {
      const dy = -minGroundY;
      for (const part of template.bodyParts) {
        part.geometry.translate(0, dy, 0);
        part.geometry.computeBoundingBox();
        part.geometry.computeBoundingSphere();
      }
      for (const qKey of ['fl', 'fr', 'rl', 'rr']) {
        if (template.wheelCenters[qKey]) template.wheelCenters[qKey][1] += dy;
      }
      if (template.steeringPivot) template.steeringPivot[1] += dy;
      if (template.cockpitWheelPosition) template.cockpitWheelPosition[1] += dy;
      if (template.cameraAnchors?.cockpit) {
        const minCkptY = (template.steeringPivot ? template.steeringPivot[1] : 0.60) + (template.isClosedCockpit ? 0.18 : 0.22);
        const rawNewY = template.cameraAnchors.cockpit.offsetY + dy;
        const deltaLook = template.cameraAnchors.cockpit.lookY - template.cameraAnchors.cockpit.offsetY;
        template.cameraAnchors.cockpit.offsetY = Math.max(rawNewY, minCkptY);
        template.cameraAnchors.cockpit.lookY = template.cameraAnchors.cockpit.offsetY + deltaLook;
        if (template.teamId === 'mclaren_mp44_1988') {
          template.cameraAnchors.cockpit.offsetY = 0.865;
          template.cameraAnchors.cockpit.offsetZ = 0.08;
          template.cameraAnchors.cockpit.lookY = 0.625;
        }
      }
      if (template.cameraAnchors?.tcam && template.teamId !== 'mclaren_mp44_1988' && template.teamId !== 'ferrari_296_gt3') {
        template.cameraAnchors.tcam.offsetY = Math.max(1.22, template.cameraAnchors.tcam.offsetY + dy);
      }
      if (template.teamId === 'mclaren_mp44_1988' && template.cameraAnchors?.tcam) {
        template.cameraAnchors.tcam.offsetY = 1.28;
        template.cameraAnchors.tcam.offsetZ = -0.24;
      }
    }
  }

  // Display telemetrico live (velocità in primo piano) su TUTTE le vetture che non hanno già un OLED F1 nativo:
  // calcolato DOPO il grounding così `wheelPos` e `cameraAnchors.cockpit` sono già allineati al millimetro.
  const WHEEL_EMBEDDED_DISPLAY_TUNING = {
    ferrari_499p: { cx: 0, cy: 0.038, w: 0.104, h: 0.062, zOff: -0.005, hideLeds: true },
    peugeot_9x8_evo_2024: { cx: 0, cy: 0.038, w: 0.110, h: 0.064, zOff: -0.005, hideLeds: true },
    cadillac_v_series_r_2023: { cx: 0, cy: 0.038, w: 0.108, h: 0.064, zOff: -0.005, hideLeds: true },
    ferrari_f2001: { cx: 0, cy: 0.072, w: 0.064, h: 0.038, zOff: -0.009, hideLeds: true },
    ferrari_f2004: { cx: 0, cy: 0.132, w: 0.100, h: 0.056, zOff: -0.010, hideLeds: true },
  };
  const wheelScreenCfg = WHEEL_EMBEDDED_DISPLAY_TUNING[template.teamId];
  const VINTAGE_F1_DASH_MODELS = new Set([
    'ferrari_312t_1976',
    'lotus_72d_1972',
    'mclaren_mp44_1988',
  ]);
  if (!template.enableOledInCockpit && wheelScreenCfg && template.steeringParts.length > 0) {
    // Campiona il piano frontale (min.z verso il pilota) nella regione centrale del volante
    let centerFrontZ = Infinity;
    for (const part of template.steeringParts) {
      if (part.hideInCockpitOverlay) continue;
      const pos = part.geometry?.getAttribute?.('position');
      if (!pos) continue;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        if (Math.abs(vx - wheelScreenCfg.cx) <= wheelScreenCfg.w * 0.45 && Math.abs(vy - wheelScreenCfg.cy) <= wheelScreenCfg.h * 0.45) {
          if (vz < centerFrontZ) centerFrontZ = vz;
        }
      }
    }
    if (!Number.isFinite(centerFrontZ)) centerFrontZ = -0.020;
    const lcdZ = centerFrontZ + (wheelScreenCfg.zOff ?? -0.004);
    template.enableOledInCockpit = true;
    template.steeringDisplayMetrics = {
      mount: 'wheel',
      lcdPos: [wheelScreenCfg.cx, wheelScreenCfg.cy, lcdZ],
      lcdSize: [wheelScreenCfg.w, wheelScreenCfg.h],
      lcdPitch: 0,
      ledPos: [wheelScreenCfg.cx, wheelScreenCfg.cy + wheelScreenCfg.h * 0.5 + 0.007, lcdZ],
      ledSpan: wheelScreenCfg.w * 0.86,
      needsBackplate: true,
      hideLeds: Boolean(wheelScreenCfg.hideLeds),
    };
  } else if (
    !template.enableOledInCockpit &&
    (isNonF1TemplateKey(template.teamId) || VINTAGE_F1_DASH_MODELS.has(template.teamId))
  ) {
    const wheelPos = template.cockpitWheelPosition || template.steeringPivot || STEERING_PIVOT;
    const cam = template.cameraAnchors?.cockpit || {
      offsetX: wheelPos[0],
      offsetY: wheelPos[1] + 0.19,
      offsetZ: wheelPos[2] - 0.37,
    };
    const isClosed = Boolean(template.isClosedCockpit);
    const DASH_DISPLAY_TUNING = {
      // WEC Classiche (volante tondo a razze: display centrato pulito dentro l'arco del volante)
      alfa_romeo_t33_2: { dx: 0, dy: 0.064, dz: 0.110, w: 0.092, h: 0.048 },
      mazda_787b_1991: { dx: 0, dy: 0.075, dz: 0.110, w: 0.100, h: 0.052 },
      bugatti_eb110_lm: { dx: 0, dy: 0.090, dz: 0.115, w: 0.102, h: 0.052 },
      // GT3 & Touring
      ferrari_296_gt3: { dx: 0, dy: 0.096, dz: 0.095, w: 0.130, h: 0.070 },
      porsche_992_gt3_r_2024: { dx: 0, dy: 0.108, dz: 0.115, w: 0.132, h: 0.070 },
      bmw_m4_gt3_2022: { dx: 0, dy: 0.108, dz: 0.115, w: 0.132, h: 0.070 },
      bmw_m4_gt3_carbon_2022: { dx: 0, dy: 0.074, dz: 0.285, w: 0.148, h: 0.086, hideLeds: true },
      corvette_c8r_gt3_tf_sport: { dx: -0.008, dy: 0.078, dz: 0.190, w: 0.148, h: 0.074, hideLeds: true },
      bmw_m3_touring_24h: { dx: 0, dy: 0.115, dz: 0.115, w: 0.128, h: 0.068 },
      audi_r8_lms_gt3_2019: { dx: 0, dy: 0.108, dz: 0.115, w: 0.132, h: 0.070 },
      mclaren_720s_gt3_2020: { dx: 0, dy: 0.095, dz: 0.115, w: 0.130, h: 0.068 },
      lamborghini_huracan_gt3: { dx: 0, dy: 0.105, dz: 0.115, w: 0.132, h: 0.070 },
      mercedes_amg_gt3: { dx: 0, dy: 0.112, dz: 0.115, w: 0.132, h: 0.070 },
      // F1 Classiche / Vintage (volante tondo a razze: display centrato pulito dentro l'arco superiore)
      ferrari_312t_1976: { dx: 0, dy: 0.068, dz: 0.095, w: 0.086, h: 0.045 },
      lotus_72d_1972: { dx: 0, dy: 0.076, dz: 0.095, w: 0.086, h: 0.045 },
      mclaren_mp44_1988: { dx: 0, dy: 0.055, dz: 0.110, w: 0.092, h: 0.048 },
    };
    const dt = DASH_DISPLAY_TUNING[template.teamId] || {
      dx: 0,
      dy: isClosed ? 0.108 : 0.075,
      dz: isClosed ? 0.115 : 0.100,
      w: isClosed ? 0.128 : 0.092,
      h: isClosed ? 0.068 : 0.048,
    };
    const dashX = wheelPos[0] + (dt.dx || 0);
    const dashY = wheelPos[1] + dt.dy;
    const dashZ = wheelPos[2] + dt.dz;
    const autoPitch = clamp(
      Math.atan2(cam.offsetY - dashY, Math.max(0.15, dashZ - cam.offsetZ)) * 0.72 + (dt.pitchOffset || 0),
      0.03,
      0.34
    );
    template.enableOledInCockpit = true;
    template.steeringDisplayMetrics = {
      mount: 'dash',
      lcdPos: [dashX, dashY, dashZ],
      lcdSize: [dt.w, dt.h],
      lcdPitch: autoPitch,
      ledPos: [dashX, dashY + dt.h * 0.5 + 0.006, dashZ],
      ledSpan: dt.w * 0.86,
      needsBackplate: false,
      hideLeds: Boolean(dt.hideLeds),
    };
  }

  // Auto-compute centered Bonnet ("Cofano") camera anchor for every car from actual hood/cowl height
  let hoodMaxY = -Infinity;
  for (const part of template.bodyParts) {
    const pos = part.geometry?.getAttribute?.('position');
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 180));
    for (let i = 0; i < pos.count; i += step) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (Math.abs(x) < 0.26 && z >= 0.55 && z <= 1.15) {
        if (y > hoodMaxY) hoodMaxY = y;
      }
    }
  }
  const bonnetY = Number.isFinite(hoodMaxY)
    ? clamp(hoodMaxY + 0.15, 0.78, 1.38)
    : clamp((template.cameraAnchors?.tcam?.offsetY ?? 1.24) - 0.24, 0.82, 1.30);
  template.cameraAnchors.bonnet = {
    offsetX: 0,
    offsetY: bonnetY,
    offsetZ: 0.65,
    lookY: bonnetY - 0.14,
    lookDist: 18.0,
    fovMin: 68,
    fovMax: 74,
  };

  return template;
}

function notifyTeamUpgradeListeners(teamId, template) {
  const listeners = TEAM_UPGRADE_LISTENERS.get(teamId);
  if (listeners && listeners.size > 0) {
    for (const fn of [...listeners]) {
      fn(template, { isDedicatedTeamModel: true, sourceTeamId: teamId });
    }
  }
  if (teamId === BASE_FALLBACK_TEAM_ID && FALLBACK_UPGRADE_LISTENERS.size > 0) {
    for (const fn of [...FALLBACK_UPGRADE_LISTENERS]) {
      fn(template, { isDedicatedTeamModel: false, sourceTeamId: BASE_FALLBACK_TEAM_ID });
    }
  }
}

/**
 * Restituisce il registry multi-team `Map<teamId, CarTemplate>` per diagnostica e test.
 */
export function getCarTemplateRegistry() {
  return CAR_TEMPLATE_REGISTRY;
}

/**
 * Registra manualmente un `CarTemplate` nel registry (usato dai test headless Node).
 * @param {string} teamId
 * @param {object | null} template
 */
export function registerCarTemplateForTest(teamId, template) {
  const canonicalId = resolveCanonicalTeamId({ teamId });
  if (!template) {
    CAR_TEMPLATE_REGISTRY.delete(canonicalId);
    if (canonicalId === BASE_FALLBACK_TEAM_ID) glbTemplate = null;
    return;
  }
  CAR_TEMPLATE_REGISTRY.set(canonicalId, template);
  if (canonicalId === BASE_FALLBACK_TEAM_ID) {
    glbTemplate = template;
  }
  notifyTeamUpgradeListeners(canonicalId, template);
}

/**
 * Risolve sincronicamente il miglior template attualmente disponibile in cache per `teamId`:
 * - se esiste un GLB dedicato in `CAR_TEMPLATE_REGISTRY.get(teamId)`, lo restituisce (`isDedicatedTeamModel: true`)
 * - altrimenti restituisce la scocca F1 2026 base (`ferrari`) come fallback pulito (`isDedicatedTeamModel: false`).
 */
export function getResolvedCarTemplate(teamId, modelVariant = null) {
  const canonicalId = resolveCanonicalTeamId({ teamId });
  const templateKey = resolveCarTemplateKey(canonicalId, modelVariant);
  if (CAR_TEMPLATE_REGISTRY.has(templateKey)) {
    return {
      template: CAR_TEMPLATE_REGISTRY.get(templateKey),
      isDedicatedTeamModel: true,
      sourceTeamId: templateKey,
    };
  }
  if (templateKey !== canonicalId && CAR_TEMPLATE_REGISTRY.has(canonicalId)) {
    return {
      template: CAR_TEMPLATE_REGISTRY.get(canonicalId),
      isDedicatedTeamModel: false,
      sourceTeamId: canonicalId,
    };
  }
  const fallback = CAR_TEMPLATE_REGISTRY.get(BASE_FALLBACK_TEAM_ID) || glbTemplate;
  if (fallback) {
    return {
      template: fallback,
      isDedicatedTeamModel: canonicalId === BASE_FALLBACK_TEAM_ID && templateKey === canonicalId,
      sourceTeamId: BASE_FALLBACK_TEAM_ID,
    };
  }
  return {
    template: null,
    isDedicatedTeamModel: false,
    sourceTeamId: null,
  };
}

/**
 * Carica e normalizza in singleton il GLB dedicato di una scuderia dal `manifest.json`
 * (zero richieste 404 se lo slot non è ancora stato importato) con fallback alla scocca base 2026.
 */
export async function preloadTeamCarModel(teamId = BASE_FALLBACK_TEAM_ID, modelVariant = null) {
  const canonicalId = resolveCanonicalTeamId({ teamId });
  const templateKey = resolveCarTemplateKey(canonicalId, modelVariant);
  if (CAR_TEMPLATE_REGISTRY.has(templateKey)) {
    return CAR_TEMPLATE_REGISTRY.get(templateKey);
  }
  if (typeof window === 'undefined') return null;

  const manifest = await assetManager3D.loadManifest();
  const hasDedicated = Boolean(manifest?.cars?.[templateKey]?.path);
  const targetTeamId = hasDedicated ? templateKey : (manifest?.cars?.[canonicalId]?.path ? canonicalId : BASE_FALLBACK_TEAM_ID);

  if (CAR_TEMPLATE_REGISTRY.has(targetTeamId)) {
    return CAR_TEMPLATE_REGISTRY.get(targetTeamId);
  }
  if (CAR_TEMPLATE_PROMISES.has(targetTeamId)) {
    return CAR_TEMPLATE_PROMISES.get(targetTeamId);
  }

  const relPath =
    manifest?.cars?.[targetTeamId]?.path ||
    (targetTeamId === BASE_FALLBACK_TEAM_ID ? 'assets/3d/cars/ferrari.glb' : null);
  if (!relPath) return null;

  const loadPromise = assetManager3D
    .loadGLTF(relPath)
    .then((gltf) => {
      if (!gltf?.scene) {
        CAR_TEMPLATE_PROMISES.delete(targetTeamId);
        return null;
      }
      const built = buildTemplateFromGltfScene(gltf.scene, { teamId: targetTeamId });
      CAR_TEMPLATE_REGISTRY.set(targetTeamId, built);
      if (targetTeamId === BASE_FALLBACK_TEAM_ID) {
        glbTemplate = built;
      }
      notifyTeamUpgradeListeners(targetTeamId, built);
      return built;
    })
    .catch((err) => {
      console.warn(`[CarModel3D] Errore caricamento GLB scuderia (${targetTeamId}):`, err);
      CAR_TEMPLATE_PROMISES.delete(targetTeamId);
      return null;
    });

  CAR_TEMPLATE_PROMISES.set(targetTeamId, loadPromise);
  return loadPromise;
}

/**
 * Carica in modo pigro il modello LOD1 decimato (~45k tris) per auto AI oltre 48 m.
 */
async function preloadTeamCarLod1Model(teamId = BASE_FALLBACK_TEAM_ID) {
  const canonicalId = resolveCanonicalTeamId({ teamId });
  if (CAR_LOD1_REGISTRY.has(canonicalId)) {
    return CAR_LOD1_REGISTRY.get(canonicalId);
  }
  if (typeof window === 'undefined') return null;

  const manifest = await assetManager3D.loadManifest();
  const relPath = manifest?.carsLod1?.[canonicalId]?.path;
  if (!relPath) return null;

  if (CAR_LOD1_PROMISES.has(canonicalId)) {
    return CAR_LOD1_PROMISES.get(canonicalId);
  }

  const promise = assetManager3D
    .loadGLTF(relPath)
    .then((gltf) => {
      if (!gltf?.scene) {
        CAR_LOD1_PROMISES.delete(canonicalId);
        return null;
      }
      const built = buildTemplateFromGltfScene(gltf.scene, { teamId: canonicalId });
      CAR_LOD1_REGISTRY.set(canonicalId, built);
      return built;
    })
    .catch(() => {
      CAR_LOD1_PROMISES.delete(canonicalId);
      return null;
    });

  CAR_LOD1_PROMISES.set(canonicalId, promise);
  return promise;
}

/**
 * Avvia il caricamento della scocca base F1 2026 (`ferrari`) e di tutti i modelli
 * dedicati delle scuderie presenti in `public/assets/3d/manifest.json`.
 */
export async function preloadAllManifestCarModels() {
  if (typeof window === 'undefined') return [];
  const manifest = await assetManager3D.loadManifest();
  const carIds = new Set([BASE_FALLBACK_TEAM_ID, ...Object.keys(manifest?.cars || {})]);
  return Promise.all([...carIds].map((id) => preloadTeamCarModel(id)));
}

/**
 * Precarica tutti i modelli 3D dei bot di una categoria (`wec` o `gt3`).
 */
export async function preloadCategoryCarModels(categoryId) {
  if (typeof window === 'undefined') return [];
  const specs = getCategoryModelSpecs(categoryId);
  const seen = new Set();
  const tasks = [];
  for (const s of specs) {
    const key = `${s.teamId}::${s.modelVariant}`;
    if (seen.has(key)) continue;
    seen.add(key);
    tasks.push(preloadTeamCarModel(s.teamId, s.modelVariant));
  }
  return Promise.all(tasks);
}

export function preloadF1CarModel(teamId = BASE_FALLBACK_TEAM_ID) {
  // Caricamento lazy per scuderia: all'avvio carica solo il team richiesto/base (~4-19 MB)
  // invece di scaricare tutti gli 11 GLB contemporaneamente; le altre scuderie vengono
  // caricate on-demand dal manifest quando selezionate nello showroom o spawnate in gara.
  return preloadTeamCarModel(teamId);
}


/**
 * Crea un gruppo ruota composto da:
 * - `steerPivot` (sterzata attorno a Y)
 * - `camberGroup` (orientamento statico dell'asse reale camber/toe del mozzo)
 * - `spinGroup` (rotolamento puro attorno al vero asse ruota locale X)
 */
function createWheelAssembly(radius = 0.36, width = 0.34, isFront = true) {
  const steerPivot = new THREE.Group();
  const camberGroup = new THREE.Group();
  const spinGroup = new THREE.Group();

  // Pneumatico Pirelli slick HD di fallback (48 segmenti lisci + PBR)
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 48);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.72,
    metalness: 0.06,
  });
  tireMat.name = 'tyre_tread';
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  spinGroup.add(tireMesh);

  // Cerchione / copricerchio aerodinamico HD
  const rimGeo = new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.01, 32);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x27272a,
    roughness: 0.30,
    metalness: 0.68,
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  spinGroup.add(rimMesh);

  // Banda Pirelli colorata sul fianco (si aggiorna dinamicamente su mescola S/M/H/W)
  const stripeGeo = new THREE.TorusGeometry(radius * 0.78, 0.018, 12, 40);
  stripeGeo.rotateY(Math.PI / 2);
  const sideStripeMat = new THREE.MeshBasicMaterial({ color: TIRE_COMPOUNDS.M.colorHex });
  sideStripeMat.name = 'tyre_sides';
  const stripeOuter = new THREE.Mesh(stripeGeo, sideStripeMat);
  stripeOuter.position.x = width * 0.5 + 0.004;
  const stripeInner = new THREE.Mesh(stripeGeo, sideStripeMat);
  stripeInner.position.x = -(width * 0.5 + 0.004);
  spinGroup.add(stripeOuter, stripeInner);

  // Dado centrale ruota + razza di riferimento visivo della rotazione
  const spokeGeo = new THREE.BoxGeometry(width + 0.02, radius * 1.15, 0.045);
  const spokeMat = new THREE.MeshBasicMaterial({ color: 0xe10600 });
  const spokeMesh = new THREE.Mesh(spokeGeo, spokeMat);
  spinGroup.add(spokeMesh);

  camberGroup.add(spinGroup);
  steerPivot.add(camberGroup);
  return {
    steerPivot,
    camberGroup,
    spinGroup,
    tireMesh,
    tireMat,
    sideStripeMat,
    isFront,
    baseX: 0,
    baseY: radius,
    baseZ: 0,
  };
}

export function createF1CarMesh(options = {}) {
  const initialTeamId = resolveCanonicalTeamId({
    teamId: options.teamId,
    primaryColor: options.primaryColor,
    driverNumber: options.driverNumber,
  });
  const initialProfile = getTeamLiveryProfile(initialTeamId, {
    primaryColor: options.primaryColor,
    secondaryColor: options.accentColor ?? options.secondaryColor,
    wingColor: options.wingColor,
    driverNumber: options.driverNumber,
  });
  const initialDriver = resolveDriverInfo({
    driverNumber: options.driverNumber,
    driverName: options.driverName,
    driverCode: options.driverCode,
    teamId: initialTeamId,
  });

  const primaryColor = options.primaryColor ?? initialProfile.primaryColor ?? 0xdc0000;   // Colore scuderia
  const accentColor = options.accentColor ?? options.secondaryColor ?? initialProfile.secondaryColor ?? 0x111318;     // Carbonio / secondario
  const wingColor = options.wingColor ?? initialProfile.wingColor ?? 0xf8fafc;         // Dettaglio ali
  const driverNumber = initialDriver.number;
  const detailedCar = options.isPlayerCar !== false;
  const useFastShadowProxy = options.useFastShadowProxy ?? true;

  const appearanceState = {
    teamId: initialTeamId,
    modelVariant: options.modelVariant !== undefined
      ? options.modelVariant
      : (getDefaultModelForTeam(initialTeamId) ? loadSavedTeamModelVariants()[initialTeamId] : null),
    primaryColor,
    secondaryColor: accentColor,
    wingColor,
    driverNumber,
    driverName: initialDriver.name,
    driverCode: initialDriver.code,
    roughness: null,
    metalness: null,
  };
  let isCockpitView = false;
  let haloColumnTransparent = Boolean(options.haloColumnTransparent);
  let isDriverVisible = true;
  const shadowCastingMeshes = [];
  const distantDetailMeshes = [];
  const cockpitHiddenMeshes = [];
  const haloPillarControls = [];
  let proceduralHaloPillar = null;
  const lod0Meshes = [];
  const lod1Meshes = [];
  const lod1ShadowMeshes = [];
  let lod1BuiltForTeamId = null;
  let lod1BodyGroup = null;
  let lod2BodyGroup = null;
  let lod2PrimaryMat = null;
  let lod2AccentMat = null;
  let shadowProxyMesh = null;
  let lodIsClose = true;
  let lodUseFarLod2 = false;
  let lodAllowShadows = true;
  let wantsDynamicNumberDecals = false;
  let activeTemplate = null;
  let activeTemplateIsDedicated = false;
  let activeTemplateSourceTeamId = null;
  let driverNumberDecals = null;
  let driverAssembly = null;
  let subscribedTeamId = null;
  let isDisposed = false;

  const root = new THREE.Group();
  root.name = 'F1CarRoot';
  root.rotation.order = 'YXZ';

  // Soft contact shadow ancorata a terra sotto la monoposto (incollata all'asfalto, zero z-fighting)
  const contactShadowGeo = new THREE.PlaneGeometry(
    CAR_VISUAL_CONFIG.contactShadowWidth,
    CAR_VISUAL_CONFIG.contactShadowLength
  );
  contactShadowGeo.rotateX(-Math.PI / 2);
  const contactShadowTex = getSharedContactShadowTexture();
  const contactShadowMat = new THREE.MeshBasicMaterial({
    color: contactShadowTex ? 0xffffff : 0x05070c,
    map: contactShadowTex || null,
    transparent: true,
    opacity: contactShadowTex ? CAR_VISUAL_CONFIG.contactShadowOpacity : 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const contactShadowMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadowMesh.name = 'CarContactShadow';
  contactShadowMesh.position.set(
    0,
    CAR_VISUAL_CONFIG.contactShadowY,
    CAR_VISUAL_CONFIG.contactShadowZOffset
  );
  contactShadowMesh.renderOrder = 2;
  contactShadowMesh.castShadow = false;
  contactShadowMesh.receiveShadow = false;
  root.add(contactShadowMesh);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const syncShadowProxyState = () => {
    if (!shadowProxyMesh) return;
    const activeShadow = Boolean(lodAllowShadows && (detailedCar || !lodUseFarLod2));
    shadowProxyMesh.castShadow = activeShadow;
    shadowProxyMesh.visible = activeShadow;
  };
  if (useFastShadowProxy) {
    const proxyAssets = getSharedAiLod2Assets();
    if (proxyAssets?.shadowHullGeo && proxyAssets?.shadowProxyMat) {
      shadowProxyMesh = new THREE.Mesh(proxyAssets.shadowHullGeo, proxyAssets.shadowProxyMat);
      shadowProxyMesh.name = 'CarFastShadowProxy';
      shadowProxyMesh.receiveShadow = false;
      shadowProxyMesh.renderOrder = -1;
      syncShadowProxyState();
      bodyGroup.add(shadowProxyMesh);
    }
  }

  const primaryMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.25,
    metalness: 0.35,
    envMapIntensity: CAR_VISUAL_CONFIG.carEnvMapIntensity,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.52,
    metalness: 0.25,
    envMapIntensity: CAR_VISUAL_CONFIG.carEnvMapIntensity,
  });

  const whiteAccentMat = new THREE.MeshStandardMaterial({
    color: wingColor,
    roughness: 0.3,
    envMapIntensity: CAR_VISUAL_CONFIG.carEnvMapIntensity,
  });

  // 4 ruote (anteriori sterzanti + posteriori motrici) scalate a F1 2026 (passo 3.40 m, larghezza 1.90 m)
  const wheelFL = createWheelAssembly(0.35, 0.32, true);
  wheelFL.baseX = 0.79;
  wheelFL.baseY = 0.35;
  wheelFL.baseZ = 1.65;
  wheelFL.steerPivot.position.set(wheelFL.baseX, wheelFL.baseY, wheelFL.baseZ);

  const wheelFR = createWheelAssembly(0.35, 0.32, true);
  wheelFR.baseX = -0.79;
  wheelFR.baseY = 0.35;
  wheelFR.baseZ = 1.65;
  wheelFR.steerPivot.position.set(wheelFR.baseX, wheelFR.baseY, wheelFR.baseZ);

  const wheelRL = createWheelAssembly(0.35, 0.40, false);
  wheelRL.baseX = 0.75;
  wheelRL.baseY = 0.35;
  wheelRL.baseZ = -1.75;
  wheelRL.steerPivot.position.set(wheelRL.baseX, wheelRL.baseY, wheelRL.baseZ);

  const wheelRR = createWheelAssembly(0.35, 0.40, false);
  wheelRR.baseX = -0.75;
  wheelRR.baseY = 0.35;
  wheelRR.baseZ = -1.75;
  wheelRR.steerPivot.position.set(wheelRR.baseX, wheelRR.baseY, wheelRR.baseZ);

  root.add(wheelFL.steerPivot, wheelFR.steerPivot, wheelRL.steerPivot, wheelRR.steerPivot);

  const wheels = {
    fl: wheelFL,
    fr: wheelFR,
    rl: wheelRL,
    rr: wheelRR,
  };

  // Stato visivo smorzato (solo Presentation Layer: sospensioni attive F1, sollevamento cordolo per ruota, blocco ant. interna)
  const visualSusp = { pitch: 0, roll: 0, heave: 0, slopePitch: 0 };
  const visualWheelLift = { fl: 0, fr: 0, rl: 0, rr: 0 };
  const pitVisualState = { jackLiftM: 0, wheelOutOffsetM: 0 };
  let lastRearWheelRot = null;
  const visualFrontRot = { fl: 0, fr: 0 };
  const visualRearRot = { rl: 0, rr: 0 };

  let steeringWheelGroup = new THREE.Group();
  steeringWheelGroup.name = 'SteeringWheelGroup';
  const baseWheelPos = [0, 0.61, 0.45];
  let steeringVibPhase = 0;
  let steeringVibAmpEnv = 0;
  let steeringVibRollEnv = 0;
  let cockpitWheelOverlay = null;
  let cockpitClockSec = 0;
  let lastSyncedGear = null;
  let helmetMesh = null;
  let glbMaterials = null;
  const glbTireTreadMeshes = [];
  const glbTireSideMeshes = [];
  const brakeDiscGlowMats = [];
  let brakeDiscHeat = 0;
  let glbBaseTreadMat = null;
  let glbBaseSideMat = null;
  let lastTireVisualKey = '';
  let lastSidewallCompound = '';

  const syncTireVisuals = (aeroTire) => {
    const compound = TIRE_COMPOUNDS[aeroTire?.compound] ? aeroTire.compound : 'M';
    const gBin = Math.round(clamp(aeroTire?.grainingLevel ?? 0, 0, 1) * 20);
    const bBin = Math.round(clamp(aeroTire?.blisteringLevel ?? 0, 0, 1) * 20);
    const nextKey = `${compound}|${gBin}|${bBin}`;
    if (nextKey === lastTireVisualKey) return;
    lastTireVisualKey = nextKey;

    const compSpec = TIRE_COMPOUNDS[compound] || TIRE_COMPOUNDS.M;
    if (glbTireTreadMeshes.length > 0 && glbBaseTreadMat) {
      const treadMat = getCachedGlbTreadMaterial(glbBaseTreadMat, compound, gBin, bBin);
      if (treadMat) {
        for (let i = 0; i < glbTireTreadMeshes.length; i++) {
          glbTireTreadMeshes[i].material = treadMat;
        }
      }
    } else {
      const procSet = getTireTreadTextureSet(gBin, bBin, compound);
      const gRatio = gBin / 20;
      const bRatio = bBin / 20;
      const nextRough = procSet?.roughnessMap
        ? 1.0
        : clamp(0.68 + gRatio * 0.18 + bRatio * 0.16, 0.62, 0.98);
      for (let i = 0; i < WHEEL_KEYS.length; i++) {
        const w = wheels[WHEEL_KEYS[i]];
        if (w?.tireMat) {
          if (procSet?.map) {
            w.tireMat.map = procSet.map;
            w.tireMat.color.setHex(0xffffff);
          }
          if (procSet?.bumpMap) {
            w.tireMat.bumpMap = procSet.bumpMap;
            w.tireMat.bumpScale = compound === 'W' ? 0.028 : 0.014;
          }
          if (procSet?.roughnessMap) {
            w.tireMat.roughnessMap = procSet.roughnessMap;
          }
          w.tireMat.roughness = nextRough;
          w.tireMat.needsUpdate = true;
        }
      }
    }

    if (compound !== lastSidewallCompound) {
      lastSidewallCompound = compound;
      if (glbTireSideMeshes.length > 0 && glbBaseSideMat) {
        const sideMat = getCachedGlbSidewallMaterial(glbBaseSideMat, compound);
        if (sideMat) {
          for (let i = 0; i < glbTireSideMeshes.length; i++) {
            glbTireSideMeshes[i].material = sideMat;
          }
        }
      }
      for (let i = 0; i < WHEEL_KEYS.length; i++) {
        const w = wheels[WHEEL_KEYS[i]];
        if (w?.sideStripeMat) {
          w.sideStripeMat.color.set(compSpec.colorHex);
        }
      }
    }
  };

  const buildProceduralBody = () => {
    bodyGroup.clear();

    // 1. Fondo piatto (Floor / Plank)
    const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.06, 4.1), carbonMat);
    floorMesh.position.set(0, 0.14, -0.05);
    floorMesh.castShadow = true;
    bodyGroup.add(floorMesh);

    // 2. Monoscocca centrale
    const chassisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 2.3), primaryMat);
    chassisMesh.position.set(0, 0.38, -0.05);
    chassisMesh.castShadow = true;
    bodyGroup.add(chassisMesh);

    // 3. Musetto anteriore (Nosecone inclinato verso +Z)
    const noseGeo = new THREE.BoxGeometry(0.42, 0.24, 1.45);
    const noseMesh = new THREE.Mesh(noseGeo, primaryMat);
    noseMesh.position.set(0, 0.30, 1.65);
    noseMesh.rotation.x = 0.09;
    noseMesh.castShadow = true;
    bodyGroup.add(noseMesh);

    // 4. Alettone anteriore (Front Wing + Endplates a larghezza 1.90 m)
    const frontWingMain = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 0.38), carbonMat);
    frontWingMain.position.set(0, 0.16, 2.38);
    frontWingMain.castShadow = true;
    bodyGroup.add(frontWingMain);

    const frontWingFlap = new THREE.Mesh(new THREE.BoxGeometry(1.80, 0.04, 0.22), whiteAccentMat);
    frontWingFlap.position.set(0, 0.21, 2.28);
    frontWingFlap.rotation.x = -0.18;
    bodyGroup.add(frontWingFlap);

    const fwEndplateGeo = new THREE.BoxGeometry(0.05, 0.24, 0.48);
    const fwEndplateLeft = new THREE.Mesh(fwEndplateGeo, primaryMat);
    fwEndplateLeft.position.set(0.925, 0.24, 2.35);
    const fwEndplateRight = new THREE.Mesh(fwEndplateGeo, primaryMat);
    fwEndplateRight.position.set(-0.925, 0.24, 2.35);
    bodyGroup.add(fwEndplateLeft, fwEndplateRight);

    // 5. Pance laterali (Sidepods)
    const sidepodGeo = new THREE.BoxGeometry(0.46, 0.34, 1.65);
    const leftSidepod = new THREE.Mesh(sidepodGeo, primaryMat);
    leftSidepod.position.set(0.52, 0.34, -0.25);
    leftSidepod.castShadow = true;

    const rightSidepod = new THREE.Mesh(sidepodGeo, primaryMat);
    rightSidepod.position.set(-0.52, 0.34, -0.25);
    rightSidepod.castShadow = true;
    bodyGroup.add(leftSidepod, rightSidepod);

    // 6. Cofano motore e Airbox superiore
    const airboxMesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 1.35), primaryMat);
    airboxMesh.position.set(0, 0.72, -0.65);
    airboxMesh.castShadow = true;
    bodyGroup.add(airboxMesh);

    const sharkFinMesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 1.05), carbonMat);
    sharkFinMesh.position.set(0, 0.82, -1.25);
    bodyGroup.add(sharkFinMesh);

    // 7. Abitacolo, Volante F1, Casco pilota e Halo
    const cockpitRecess = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.75), carbonMat);
    cockpitRecess.position.set(0, 0.56, 0.22);
    bodyGroup.add(cockpitRecess);

    steeringWheelGroup = new THREE.Group();
    steeringWheelGroup.name = 'SteeringWheelGroup';
    baseWheelPos[0] = 0;
    baseWheelPos[1] = 0.61;
    baseWheelPos[2] = 0.45;
    steeringWheelGroup.position.set(baseWheelPos[0], baseWheelPos[1], baseWheelPos[2]);
    steeringWheelGroup.rotation.x = -0.22;

    const wheelRim = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.03), carbonMat);
    const wheelScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.055, 0.034),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9 })
    );
    wheelScreen.position.set(0, 0.02, -0.004);

    const gripMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.72 });
    const leftGrip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.12, 0.038), gripMat);
    leftGrip.position.set(0.115, -0.005, 0);
    const rightGrip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.12, 0.038), gripMat);
    rightGrip.position.set(-0.115, -0.005, 0);

    steeringWheelGroup.add(wheelRim, wheelScreen, leftGrip, rightGrip);
    bodyGroup.add(steeringWheelGroup);

    driverAssembly?.dispose?.();
    driverAssembly = createCockpitDriverAssembly({
      ...appearanceState,
      detailedCar,
      steeringGripHalfX: 0.115,
      steeringGripY: -0.005,
      steeringGripZ: 0,
    });
    if (detailedCar) {
      driverAssembly.attachToSteeringWheel(steeringWheelGroup, {
        gripHalfX: 0.115,
        gripY: -0.005,
        gripZ: 0,
      });
    }
    driverAssembly.setVisible(isDriverVisible);
    driverAssembly.setCockpitView(isCockpitView);
    driverAssembly.setLodDetailed(detailedCar || lodIsClose);
    driverAssembly.syncSteering(
      [steeringWheelGroup.position.x, steeringWheelGroup.position.y, steeringWheelGroup.position.z],
      steeringWheelGroup.rotation.z,
      steeringWheelGroup.rotation.x,
      0
    );
    bodyGroup.add(driverAssembly.root);
    helmetMesh = driverAssembly.headGroup;

    const haloPillarMat = carbonMat.clone();
    const haloPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.24, 8), haloPillarMat);
    haloPillar.position.set(0, 0.67, 0.56);
    haloPillar.rotation.x = -0.30;
    proceduralHaloPillar = { mesh: haloPillar, material: haloPillarMat };
    bodyGroup.add(haloPillar);

    const haloLeftRail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.68), carbonMat);
    haloLeftRail.position.set(0.24, 0.79, 0.26);
    const haloRightRail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.68), carbonMat);
    haloRightRail.position.set(-0.24, 0.79, 0.26);
    const haloFrontBar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.045, 0.08), carbonMat);
    haloFrontBar.position.set(0, 0.78, 0.58);
    const haloRearBar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.045, 0.08), carbonMat);
    haloRearBar.position.set(0, 0.80, -0.06);
    bodyGroup.add(haloLeftRail, haloRightRail, haloFrontBar, haloRearBar);

    // 8. Alettone posteriore (Rear Wing)
    const rearWingMain = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.07, 0.34), carbonMat);
    rearWingMain.position.set(0, 0.88, -2.05);
    rearWingMain.castShadow = true;
    bodyGroup.add(rearWingMain);

    const rearWingUpper = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.12, 0.08), whiteAccentMat);
    rearWingUpper.position.set(0, 0.99, -2.16);
    bodyGroup.add(rearWingUpper);

    const rwEndplateGeo = new THREE.BoxGeometry(0.05, 0.62, 0.46);
    const rwLeft = new THREE.Mesh(rwEndplateGeo, primaryMat);
    rwLeft.position.set(0.56, 0.76, -2.05);
    const rwRight = new THREE.Mesh(rwEndplateGeo, primaryMat);
    rwRight.position.set(-0.56, 0.76, -2.05);
    bodyGroup.add(rwLeft, rwRight);

    driverNumberDecals = createDriverNumberDecalsAssembly({ isProcedural: true });
    bodyGroup.add(driverNumberDecals.group);
    applyAppearanceState();
    attachNightLightsToBody();
  };

  // Luci LED vettura F1 per GP notturni e pioggia (emissivi HDR per bloom selettivo)
  let isNightVisualMode = false;
  let isRainVisualMode = false;
  let nightClockSec = 0;

  const rearRainLedMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 0.12, 0.12),
    toneMapped: false,
  });
  const brakeLedMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.4, 0.08, 0.08),
    toneMapped: false,
  });
  const frontMarkerLedMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 2.55, 3.0),
    toneMapped: false,
  });

  const nightLightsGroup = new THREE.Group();
  nightLightsGroup.name = 'F1NightCarLights';

  // Luce posteriore FIA centrale (rain / ERS light sulla crash structure posteriore)
  const rearRainLed = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.11, 0.04), rearRainLedMat);
  rearRainLed.position.set(0, 0.36, -2.27);
  nightLightsGroup.add(rearRainLed);

  // Barre LED rosse sugli endplate dell'ala posteriore (si illuminano intensamente in frenata)
  const brakeLedGeo = new THREE.BoxGeometry(0.022, 0.22, 0.036);
  const brakeLedLeft = new THREE.Mesh(brakeLedGeo, brakeLedMat);
  brakeLedLeft.position.set(0.54, 0.76, -2.23);
  const brakeLedRight = new THREE.Mesh(brakeLedGeo, brakeLedMat);
  brakeLedRight.position.set(-0.54, 0.76, -2.23);
  nightLightsGroup.add(brakeLedLeft, brakeLedRight);

  // Sottili marker LED bianchi sul muso/ala anteriore (visibili di notte)
  const frontMarkerGeo = new THREE.BoxGeometry(0.06, 0.024, 0.035);
  const frontMarkerLeft = new THREE.Mesh(frontMarkerGeo, frontMarkerLedMat);
  frontMarkerLeft.position.set(0.22, 0.28, 2.26);
  const frontMarkerRight = new THREE.Mesh(frontMarkerGeo, frontMarkerLedMat);
  frontMarkerRight.position.set(-0.22, 0.28, 2.26);
  nightLightsGroup.add(frontMarkerLeft, frontMarkerRight);

  const syncNightLightsVisibility = (brakeAmount = 0) => {
    const showRearRain = isNightVisualMode || isRainVisualMode;
    const showBrake = isNightVisualMode || brakeAmount > 0.08;
    const showFront = isNightVisualMode;

    rearRainLed.visible = showRearRain;
    brakeLedLeft.visible = showBrake;
    brakeLedRight.visible = showBrake;
    frontMarkerLeft.visible = showFront;
    frontMarkerRight.visible = showFront;
    nightLightsGroup.visible = showRearRain || showBrake || showFront;

    if (showBrake) {
      const b = Math.max(0, Math.min(1, brakeAmount));
      const gain = isNightVisualMode ? 1.85 + b * 3.4 : 0.95 + b * 2.6;
      brakeLedMat.color.setRGB(gain, 0.015 + b * 0.04, 0.015 + b * 0.02);
    }
    if (showRearRain) {
      const pulse = isRainVisualMode
        ? (Math.sin(nightClockSec * 22.0) > -0.15 ? 3.8 : 0.45)
        : 2.65;
      rearRainLedMat.color.setRGB(pulse, 0.02, 0.02);
    }
  };

  const attachNightLightsToBody = (template = null) => {
    if (template) {
      const trailingZ = (template.rearLightZ ?? -2.635) - 0.008;
      const wingX = template.rearWingHalfX ?? 0.585;
      const frontZ = (template.frontNoseZ ?? 2.38) - 0.28;
      rearRainLed.position.set(0, 0.40, trailingZ);
      brakeLedLeft.position.set(wingX, 0.84, trailingZ);
      brakeLedRight.position.set(-wingX, 0.84, trailingZ);
      frontMarkerLeft.position.set(0.24, 0.26, frontZ);
      frontMarkerRight.position.set(-0.24, 0.26, frontZ);
    } else {
      rearRainLed.position.set(0, 0.36, -2.27);
      brakeLedLeft.position.set(0.54, 0.76, -2.23);
      brakeLedRight.position.set(-0.54, 0.76, -2.23);
      frontMarkerLeft.position.set(0.22, 0.28, 2.26);
      frontMarkerRight.position.set(-0.22, 0.28, 2.26);
    }
    if (nightLightsGroup.parent !== bodyGroup) {
      bodyGroup.add(nightLightsGroup);
    }
    syncNightLightsVisibility(0);
  };

  const applyAppearanceState = () => {
    const {
      teamId: currentTeamId,
      primaryColor: nextPrimary,
      secondaryColor: nextSecondary,
      wingColor: nextWing,
      driverNumber: nextNumber,
      driverName: nextDriverName,
      driverCode: nextDriverCode,
      roughness,
      metalness,
    } = appearanceState;

    const canonicalTeamId = resolveCanonicalTeamId({
      teamId: currentTeamId,
      primaryColor: nextPrimary,
      driverNumber: nextNumber,
    });
    const liveryProfile = getTeamLiveryProfile(canonicalTeamId, {
      primaryColor: nextPrimary,
      secondaryColor: nextSecondary,
      wingColor: nextWing,
      driverNumber: nextNumber,
    });
    const driverInfo = resolveDriverInfo({
      driverNumber: nextNumber,
      driverName: nextDriverName,
      driverCode: nextDriverCode,
      teamId: canonicalTeamId,
    });

    if (nextPrimary !== undefined) {
      primaryMat.color.set(nextPrimary);
    }
    if (nextSecondary !== undefined) carbonMat.color.set(nextSecondary);
    if (nextWing !== undefined) whiteAccentMat.color.set(nextWing);
    if (lod2PrimaryMat) {
      lod2PrimaryMat.color.set(nextPrimary ?? liveryProfile.primaryColor ?? 0xdc0000);
    }
    if (lod2AccentMat) {
      lod2AccentMat.color.set(nextSecondary ?? liveryProfile.secondaryColor ?? 0x111318);
    }

    if (driverAssembly) {
      driverAssembly.updateAppearance({
        teamId: canonicalTeamId,
        primaryColor: nextPrimary ?? liveryProfile.primaryColor,
        secondaryColor: nextSecondary ?? liveryProfile.secondaryColor,
        wingColor: nextWing ?? liveryProfile.wingColor,
        driverNumber: driverInfo.number,
        driverName: driverInfo.name,
        driverCode: driverInfo.code,
      });
    }
    if (typeof roughness === 'number' && Number.isFinite(roughness)) {
      primaryMat.roughness = Math.max(0.04, Math.min(0.95, roughness));
    } else {
      primaryMat.roughness = liveryProfile.roughness;
    }
    if (typeof metalness === 'number' && Number.isFinite(metalness)) {
      primaryMat.metalness = Math.max(0, Math.min(1, metalness));
    } else {
      primaryMat.metalness = liveryProfile.metalness;
    }

    if (!glbMaterials) {
      wantsDynamicNumberDecals = true;
      if (driverNumberDecals) {
        driverNumberDecals.update({
          teamId: canonicalTeamId,
          driverNumber: driverInfo.number,
          driverCode: driverInfo.code,
          primaryColor: nextPrimary ?? liveryProfile.primaryColor,
          wingColor: nextWing ?? liveryProfile.wingColor,
          visible: !lodUseFarLod2,
        });
      }
      return;
    }

    const {
      paintMat,
      originalPaintMap,
      originalPaintColorHex,
      wingWhiteMat,
      originalWingMap,
      driverColorMat,
      originalDriverColorMap,
      originalDriverColorHex,
      ferrariSponsorMeshes,
      ferrariNumberMeshes,
      ferrariNumbersMat,
      originalNumbersMap,
    } = glbMaterials;

    const isDedicatedNonFerrari =
      activeTemplateIsDedicated && canonicalTeamId !== BASE_FALLBACK_TEAM_ID;
    const isClassicTemplate = isClassicTemplateKey(activeTemplateSourceTeamId);
    const hideFerrariDecals = shouldHideFerrariFallbackDecals({
      teamId: canonicalTeamId,
      primaryColor: nextPrimary,
      isDedicatedTeamModel: activeTemplateIsDedicated,
    });
    const keepOriginalFerrariLivery =
      isClassicTemplate ||
      (canonicalTeamId === BASE_FALLBACK_TEAM_ID &&
        !hideFerrariDecals &&
        isFerrariRedColor(nextPrimary));

    if (paintMat) {
      if (isDedicatedNonFerrari) {
        if (originalPaintMap && paintMat.map !== originalPaintMap) {
          paintMat.map = originalPaintMap;
          paintMat.needsUpdate = true;
        }
        paintMat.color.setHex(originalPaintColorHex ?? 0xffffff);
      } else if (keepOriginalFerrariLivery && originalPaintMap) {
        if (paintMat.map !== originalPaintMap) {
          paintMat.map = originalPaintMap;
          paintMat.needsUpdate = true;
        }
        paintMat.color.setHex(0xffffff);
      } else if (nextPrimary !== undefined) {
        if (paintMat.map !== null) {
          paintMat.map = null;
          paintMat.needsUpdate = true;
        }
        paintMat.color.set(nextPrimary);
      }

      const effectiveRoughness =
        typeof roughness === 'number' && Number.isFinite(roughness)
          ? Math.max(0.04, Math.min(0.95, roughness))
          : liveryProfile.roughness;
      const effectiveMetalness =
        typeof metalness === 'number' && Number.isFinite(metalness)
          ? Math.max(0, Math.min(1, metalness))
          : liveryProfile.metalness;

      paintMat.roughness = effectiveRoughness;
      paintMat.metalness = effectiveMetalness;
      if ('clearcoat' in paintMat) {
        paintMat.clearcoat = liveryProfile.clearcoat;
        paintMat.clearcoatRoughness = liveryProfile.clearcoatRoughness;
      }
    }

    // Nasconde rigorosamente le decal Ferrari (`sf25_decals`, `sf25_decals2`) sulle scuderie non-Ferrari in fallback
    if (Array.isArray(ferrariSponsorMeshes)) {
      const showFerrariSponsors = keepOriginalFerrariLivery;
      for (const mesh of ferrariSponsorMeshes) {
        mesh.visible = showFerrariSponsors;
      }
    }

    // Gestione numeri pilota:
    // - Ferrari ufficiale: usa la mesh `numbers` SF-26 (originale per #44 Hamilton, atlante dinamico per #16 Leclerc)
    // - GLB dedicato di scuderia con mesh `*_number_XX` (Red Bull #3, Mercedes #63, McLaren #1, Aston #14, Audi #27, Cadillac #11):
    //   mantiene il numero nativo autentico quando il pilota coincide, e usa le decal 3D conformali per il compagno di squadra!
    // - Tutte le altre scuderie (fallback pulito o GLB senza mesh numero dedicata): decal 3D dinamiche `#1..#87`.
    const hasNativeNumberMeshes =
      Array.isArray(ferrariNumberMeshes) && ferrariNumberMeshes.length > 0;
    const useFerrariNativeAtlas = keepOriginalFerrariLivery && hasNativeNumberMeshes;
    const useDedicatedNativeNumber =
      isDedicatedNonFerrari &&
      hasNativeNumberMeshes &&
      Boolean(activeTemplate?.nativeDriverNumber) &&
      driverInfo.number === activeTemplate.nativeDriverNumber;
    const showNativeNumberMesh = useFerrariNativeAtlas || useDedicatedNativeNumber;

    if (Array.isArray(ferrariNumberMeshes)) {
      for (const mesh of ferrariNumberMeshes) {
        mesh.visible = showNativeNumberMesh;
      }
    }

    if (useFerrariNativeAtlas && ferrariNumbersMat) {
      const isDefaultHamilton44 =
        driverInfo.number === '44' &&
        (!driverInfo.name || driverInfo.name.toLowerCase().includes('hamilton'));
      if (isDefaultHamilton44 && originalNumbersMap) {
        if (ferrariNumbersMat.map !== originalNumbersMap) {
          ferrariNumbersMat.map = originalNumbersMap;
          ferrariNumbersMat.needsUpdate = true;
        }
      } else {
        const dynamicAtlas = getFerrariNumbersAtlasTexture({
          driverNumber: driverInfo.number,
          driverName: driverInfo.name || 'Charles Leclerc',
          originalNumbersMap,
        });
        if (dynamicAtlas && ferrariNumbersMat.map !== dynamicAtlas) {
          ferrariNumbersMat.map = dynamicAtlas;
          ferrariNumbersMat.needsUpdate = true;
        }
      }
    }

    wantsDynamicNumberDecals = !showNativeNumberMesh;
    if (driverNumberDecals) {
      driverNumberDecals.update({
        teamId: canonicalTeamId,
        driverNumber: driverInfo.number,
        driverCode: driverInfo.code,
        primaryColor: nextPrimary ?? liveryProfile.primaryColor,
        wingColor: nextWing ?? liveryProfile.wingColor,
        visible: wantsDynamicNumberDecals && !lodUseFarLod2,
      });
    }

    if (wingWhiteMat) {
      if ((keepOriginalFerrariLivery || isDedicatedNonFerrari) && originalWingMap) {
        if (wingWhiteMat.map !== originalWingMap) {
          wingWhiteMat.map = originalWingMap;
          wingWhiteMat.needsUpdate = true;
        }
        wingWhiteMat.color.setHex(0xffffff);
      } else if (nextWing !== undefined) {
        if (wingWhiteMat.map !== null) {
          wingWhiteMat.map = null;
          wingWhiteMat.needsUpdate = true;
        }
        wingWhiteMat.color.set(nextWing);
      }
    }

    if (driverColorMat) {
      if (keepOriginalFerrariLivery || isDedicatedNonFerrari) {
        if (driverColorMat.map !== originalDriverColorMap) {
          driverColorMat.map = originalDriverColorMap ?? null;
          driverColorMat.needsUpdate = true;
        }
        driverColorMat.color.setHex(originalDriverColorHex ?? 0xffffff);
      } else {
        if (driverColorMat.map !== null) {
          driverColorMat.map = null;
          driverColorMat.needsUpdate = true;
        }
        driverColorMat.color.setHex(0xeef1f5);
      }
    }
  };

  const syncHaloColumnVisual = () => {
    const modelHasHalo = activeTemplate
      ? templateHasHalo(activeTemplateSourceTeamId || activeTemplate.teamId)
      : templateHasHalo(appearanceState.teamId);
    const active = Boolean(detailedCar && isCockpitView && haloColumnTransparent && modelHasHalo);

    for (let i = 0; i < haloPillarControls.length; i++) {
      const ctrl = haloPillarControls[i];
      if (!ctrl?.material || !ctrl?.mesh) continue;
      ctrl.uniforms.uHaloFade.value = active ? 1.0 : 0.0;
      const wantTransparent = active ? true : Boolean(ctrl.origTransparent);
      const wantDepthWrite = active ? false : Boolean(ctrl.origDepthWrite);
      const wantSide = active ? THREE.FrontSide : ctrl.origSide;
      if (
        ctrl.material.transparent !== wantTransparent ||
        ctrl.material.depthWrite !== wantDepthWrite ||
        ctrl.material.side !== wantSide
      ) {
        ctrl.material.transparent = wantTransparent;
        ctrl.material.depthWrite = wantDepthWrite;
        ctrl.material.side = wantSide;
        ctrl.material.needsUpdate = true;
      }
      ctrl.mesh.renderOrder = active ? 4 : ctrl.origRenderOrder;
      ctrl.mesh.castShadow = active ? false : ctrl.origCastShadow;
    }

    if (proceduralHaloPillar?.material && proceduralHaloPillar?.mesh) {
      const wantTransparent = active;
      if (proceduralHaloPillar.material.transparent !== wantTransparent) {
        proceduralHaloPillar.material.transparent = wantTransparent;
        proceduralHaloPillar.material.opacity = wantTransparent ? 0.18 : 1.0;
        proceduralHaloPillar.material.depthWrite = !wantTransparent;
        proceduralHaloPillar.material.needsUpdate = true;
      }
      proceduralHaloPillar.mesh.renderOrder = wantTransparent ? 4 : 0;
    }
  };

  const disposeGlbInstanceResources = () => {
    cockpitWheelOverlay?.dispose?.();
    cockpitWheelOverlay = null;
    for (const ctrl of haloPillarControls) {
      ctrl?.material?.dispose?.();
    }
    haloPillarControls.length = 0;
    proceduralHaloPillar = null;
    if (glbMaterials) {
      glbMaterials.paintMat?.dispose?.();
      glbMaterials.wingWhiteMat?.dispose?.();
      glbMaterials.driverColorMat?.dispose?.();
      glbMaterials.ferrariNumbersMat?.dispose?.();
      glbMaterials = null;
    }
    for (const bm of brakeDiscGlowMats) {
      bm?.dispose?.();
    }
    brakeDiscGlowMats.length = 0;
  };

  const ensureLod2Group = () => {
    if (detailedCar || lod2BodyGroup || isDisposed) return;
    const assets = getSharedAiLod2Assets();
    lod2PrimaryMat = new THREE.MeshStandardMaterial({
      color: appearanceState.primaryColor ?? 0xdc0000,
      roughness: 0.35,
      metalness: 0.28,
    });
    lod2AccentMat = new THREE.MeshStandardMaterial({
      color: appearanceState.secondaryColor ?? 0x111318,
      roughness: 0.52,
      metalness: 0.22,
    });
    lod2BodyGroup = new THREE.Group();
    lod2BodyGroup.name = 'AiLod2Group';
    const bodyM = new THREE.Mesh(assets.primaryGeo, lod2PrimaryMat);
    const accentM = new THREE.Mesh(assets.accentGeo, lod2AccentMat);
    const tireM = new THREE.Mesh(assets.tireGeo, assets.tireMat);
    bodyM.castShadow = false;
    bodyM.receiveShadow = false;
    accentM.castShadow = false;
    accentM.receiveShadow = false;
    tireM.castShadow = false;
    tireM.receiveShadow = false;
    lod2BodyGroup.add(bodyM, accentM, tireM);
    lod2BodyGroup.visible = false;
    bodyGroup.add(lod2BodyGroup);
  };

  const syncLod0VsLod1Visibility = () => {
    if (detailedCar) return;
    const useLod2 = lodUseFarLod2;
    const useLod1 = !useLod2 && !lodIsClose && lod1Meshes.length > 0;
    const useLod0 = !useLod2 && !useLod1;
    for (let i = 0; i < lod0Meshes.length; i++) {
      const m = lod0Meshes[i];
      if (useLod0) {
        m.visible = m.userData?.isDistantDetail ? lodIsClose : true;
      } else {
        m.visible = false;
      }
    }
    for (let i = 0; i < shadowCastingMeshes.length; i++) {
      shadowCastingMeshes[i].castShadow = !useFastShadowProxy && lodAllowShadows && useLod0;
    }
    for (let i = 0; i < lod1Meshes.length; i++) {
      lod1Meshes[i].visible = useLod1;
    }
    for (let i = 0; i < lod1ShadowMeshes.length; i++) {
      lod1ShadowMeshes[i].castShadow = !useFastShadowProxy && lodAllowShadows && useLod1;
    }
    syncShadowProxyState();
    if (lod1BodyGroup) {
      lod1BodyGroup.visible = useLod1;
    }
    if (useLod2 && !lod2BodyGroup) {
      ensureLod2Group();
    }
    if (lod2BodyGroup) {
      lod2BodyGroup.visible = useLod2;
    }
    for (let i = 0; i < WHEEL_KEYS.length; i++) {
      wheels[WHEEL_KEYS[i]].steerPivot.visible = !useLod2;
    }
    if (driverNumberDecals?.group) {
      driverNumberDecals.group.visible = !useLod2 && wantsDynamicNumberDecals;
    }
    driverAssembly?.setVisible(isDriverVisible && !useLod2);
  };

  const buildAiLod1FromTemplate = (lod1Tpl, teamKey) => {
    if (detailedCar || isDisposed || !lod1Tpl || lod1BuiltForTeamId === teamKey) return;
    if (lod1BodyGroup) {
      bodyGroup.remove(lod1BodyGroup);
      lod1BodyGroup = null;
    }
    for (const m of lod1Meshes) {
      m.parent?.remove(m);
    }
    lod1Meshes.length = 0;
    lod1ShadowMeshes.length = 0;
    lod1BuiltForTeamId = teamKey;

    lod1BodyGroup = new THREE.Group();
    lod1BodyGroup.name = 'AiLod1BodyGroup';
    for (const part of lod1Tpl.bodyParts) {
      if (isAiSkipBodyRole(part.matName) || FERRARI_SPONSOR_MATERIALS.has(part.matName) || isNumbersMaterialRole(part.matName)) {
        continue;
      }
      let mat = part.material;
      if (glbMaterials?.paintMat && (part.matName === 'sf25_paints' || /_paints?(\.\d+)?$/i.test(part.matName))) {
        mat = glbMaterials.paintMat;
      } else if (glbMaterials?.wingWhiteMat && part.matName === 'sf25_carbon1_white') {
        mat = glbMaterials.wingWhiteMat;
      } else if (glbMaterials?.driverColorMat && part.matName === 'driver_color') {
        mat = glbMaterials.driverColorMat;
      }
      const mesh = new THREE.Mesh(part.geometry, mat);
      mesh.castShadow = Boolean(!useFastShadowProxy && part.castShadow && lodAllowShadows && !lodIsClose);
      mesh.receiveShadow = false;
      if (part.castShadow && !useFastShadowProxy) {
        lod1ShadowMeshes.push(mesh);
      }
      lod1BodyGroup.add(mesh);
      lod1Meshes.push(mesh);
    }
    bodyGroup.add(lod1BodyGroup);

    for (const qKey of WHEEL_KEYS) {
      const wheel = wheels[qKey];
      const spinParts = lod1Tpl.wheelParts?.[qKey]?.spin || [];
      for (const part of spinParts) {
        if (AI_DISTANT_HIDE_MATERIALS.has(part.matName)) continue;
        let mat = part.material;
        if (part.matName === 'tyre_tread' && glbTireTreadMeshes[0]?.material) {
          mat = glbTireTreadMeshes[0].material;
        } else if (part.matName === 'tyre_sides' && glbTireSideMeshes[0]?.material) {
          mat = glbTireSideMeshes[0].material;
        }
        const mesh = new THREE.Mesh(part.geometry, mat);
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        wheel.spinGroup.add(mesh);
        lod1Meshes.push(mesh);
      }
    }
    syncLod0VsLod1Visibility();
  };

  const applyGlbTemplate = (template, meta = {}) => {
    if (!template || isDisposed) return;

    activeTemplate = template;
    activeTemplateIsDedicated = Boolean(meta.isDedicatedTeamModel);
    activeTemplateSourceTeamId = meta.sourceTeamId || template.teamId || BASE_FALLBACK_TEAM_ID;

    if (contactShadowMesh) {
      contactShadowMesh.visible = true;
    }
    disposeGlbInstanceResources();
    bodyGroup.clear();
    if (shadowProxyMesh) {
      bodyGroup.add(shadowProxyMesh);
    }
    shadowCastingMeshes.length = 0;
    distantDetailMeshes.length = 0;
    cockpitHiddenMeshes.length = 0;
    lod0Meshes.length = 0;
    lod1Meshes.length = 0;
    lod1ShadowMeshes.length = 0;
    lod1BuiltForTeamId = null;
    lod1BodyGroup = null;
    lod2BodyGroup = null;
    lod2PrimaryMat?.dispose?.();
    lod2AccentMat?.dispose?.();
    lod2PrimaryMat = null;
    lod2AccentMat = null;
    glbTireTreadMeshes.length = 0;
    glbTireSideMeshes.length = 0;
    brakeDiscHeat = 0;
    glbBaseTreadMat = null;
    glbBaseSideMat = null;
    lastTireVisualKey = '';
    lastSidewallCompound = '';
    helmetMesh = null;
    driverNumberDecals = null;

    let paintMat = null;
    let originalPaintMap = null;
    let originalPaintColorHex = 0xffffff;
    let wingWhiteMat = null;
    let originalWingMap = null;
    let driverColorMat = null;
    let originalDriverColorMap = null;
    let originalDriverColorHex = 0xffffff;
    let ferrariNumbersMat = null;
    let originalNumbersMap = null;
    const ferrariSponsorMeshes = [];
    const ferrariNumberMeshes = [];

    const resolveMaterial = (part) => {
      if (isClassicTemplateKey(activeTemplateSourceTeamId)) {
        return part.material;
      }
      if (part.matName === 'sf25_paints' || /_paints?(\.\d+)?$/i.test(part.matName)) {
        if (!paintMat) {
          originalPaintMap = part.material.map ?? null;
          originalPaintColorHex = part.material.color ? part.material.color.getHex() : 0xffffff;
          paintMat = part.material.clone();
        }
        return paintMat;
      }
      if (part.matName === 'sf25_carbon1_white') {
        if (!wingWhiteMat) {
          originalWingMap = part.material.map ?? null;
          wingWhiteMat = part.material.clone();
        }
        return wingWhiteMat;
      }
      if (part.matName === 'driver_color') {
        if (!driverColorMat) {
          originalDriverColorMap = part.material.map ?? null;
          originalDriverColorHex = part.material.color ? part.material.color.getHex() : 0xffffff;
          driverColorMat = part.material.clone();
        }
        return driverColorMat;
      }
      if (isNumbersMaterialRole(part.matName)) {
        if (!ferrariNumbersMat) {
          originalNumbersMap = part.material.map ?? null;
          ferrariNumbersMat = part.material.clone();
        }
        return ferrariNumbersMat;
      }
      return part.material;
    };

    for (const part of template.bodyParts) {
      if (!detailedCar && isAiSkipBodyRole(part.matName)) continue;
      let mat = resolveMaterial(part);
      let haloUniforms = null;
      const isHaloFadePart = Boolean(
        detailedCar && part.isHaloPillarPart && template.haloPillarMetrics && mat
      );
      if (isHaloFadePart) {
        mat = mat.clone();
        haloUniforms = applyHaloPillarFadeShader(mat, template.haloPillarMetrics);
      }
      const mesh = new THREE.Mesh(part.geometry, mat);
      const origCastShadow = !useFastShadowProxy && part.castShadow && lodAllowShadows;
      mesh.castShadow = origCastShadow;
      mesh.receiveShadow = detailedCar && part.castShadow;
      if (isHaloFadePart && haloUniforms) {
        haloPillarControls.push({
          mesh,
          material: mat,
          uniforms: haloUniforms,
          origCastShadow,
          origTransparent: Boolean(mat.transparent),
          origDepthWrite: Boolean(mat.depthWrite),
          origSide: mat.side,
          origRenderOrder: FERRARI_SPONSOR_MATERIALS.has(part.matName)
            ? 2
            : isNumbersMaterialRole(part.matName)
              ? 3
              : 0,
        });
      }
      if (FERRARI_SPONSOR_MATERIALS.has(part.matName)) {
        mesh.renderOrder = 2;
        ferrariSponsorMeshes.push(mesh);
      } else if (isNumbersMaterialRole(part.matName)) {
        mesh.renderOrder = 3;
        ferrariNumberMeshes.push(mesh);
      }
      if (part.castShadow && !useFastShadowProxy) {
        shadowCastingMeshes.push(mesh);
      }
      if (part.hideInCockpitView) {
        mesh.visible = !isCockpitView;
        cockpitHiddenMeshes.push(mesh);
      }
      // Non aggiunge `numbers` a distantDetailMeshes per non ri-mostrare mai la decal Ferrari su scuderie non-Ferrari
      if (
        !detailedCar &&
        AI_DISTANT_HIDE_MATERIALS.has(part.matName) &&
        !isNumbersMaterialRole(part.matName)
      ) {
        mesh.userData.isDistantDetail = true;
        mesh.visible = lodIsClose;
        distantDetailMeshes.push(mesh);
      }
      if (!detailedCar) lod0Meshes.push(mesh);
      bodyGroup.add(mesh);
    }

    const templatePivot = template.steeringPivot || STEERING_PIVOT;
    const cockpitWheelPos = template.cockpitWheelPosition || [0, 0.670, 0.326];
    steeringWheelGroup = new THREE.Group();
    steeringWheelGroup.name = 'SteeringWheelGroup';
    steeringWheelGroup.rotation.order = 'XYZ';
    steeringWheelGroup.rotation.x = template.steeringColumnPitchRad || 0;
    if (isCockpitView && detailedCar) {
      baseWheelPos[0] = cockpitWheelPos[0];
      baseWheelPos[1] = cockpitWheelPos[1];
      baseWheelPos[2] = cockpitWheelPos[2];
    } else {
      baseWheelPos[0] = templatePivot[0];
      baseWheelPos[1] = templatePivot[1];
      baseWheelPos[2] = templatePivot[2];
    }
    steeringWheelGroup.position.set(baseWheelPos[0], baseWheelPos[1], baseWheelPos[2]);
    cockpitWheelOverlay = null;
    if (detailedCar) {
      for (const part of template.steeringParts) {
        if (part.hideInCockpitOverlay) continue;
        const mesh = new THREE.Mesh(part.geometry, part.material);
        steeringWheelGroup.add(mesh);
      }
      const isDashDisplay = template.steeringDisplayMetrics?.mount === 'dash';
      if (
        (template.enableOledInCockpit || !isNonF1TemplateKey(template.teamId)) &&
        (isDashDisplay || template.steeringParts.length > 0)
      ) {
        cockpitWheelOverlay = createCockpitSteeringOverlay(template.steeringDisplayMetrics);
        cockpitWheelOverlay.setVisibleInCockpit(isCockpitView);
        if (isDashDisplay) {
          bodyGroup.add(cockpitWheelOverlay.group);
        } else {
          steeringWheelGroup.add(cockpitWheelOverlay.group);
        }
      }
      bodyGroup.add(steeringWheelGroup);
    }

    for (const qKey of WHEEL_KEYS) {
      const wheel = wheels[qKey];
      const [cx, cy, cz] = template.wheelCenters?.[qKey] ?? WHEEL_CENTERS[qKey];
      wheel.baseX = cx;
      wheel.baseY = cy;
      wheel.baseZ = cz;
      wheel.steerPivot.position.set(cx, cy + visualWheelLift[qKey], cz);
      wheel.steerPivot.clear();
      wheel.camberGroup.clear();
      wheel.spinGroup.clear();
      if (template.wheelAxleQuaternions?.[qKey]) {
        wheel.camberGroup.quaternion.copy(template.wheelAxleQuaternions[qKey]);
      } else {
        wheel.camberGroup.quaternion.identity();
      }
      wheel.camberGroup.add(wheel.spinGroup);
      wheel.steerPivot.add(wheel.camberGroup);

      for (const part of template.wheelParts[qKey].spin) {
        const mesh = new THREE.Mesh(part.geometry, part.material);
        mesh.castShadow = !useFastShadowProxy && part.castShadow && lodAllowShadows;
        mesh.receiveShadow = detailedCar;
        if (part.matName === 'tyre_tread') {
          if (!glbBaseTreadMat) glbBaseTreadMat = part.material;
          glbTireTreadMeshes.push(mesh);
        } else if (part.matName === 'tyre_sides') {
          if (!glbBaseSideMat) glbBaseSideMat = part.material;
          glbTireSideMeshes.push(mesh);
        }
        if (part.castShadow && !useFastShadowProxy) {
          shadowCastingMeshes.push(mesh);
        }
        if (!detailedCar && AI_DISTANT_HIDE_MATERIALS.has(part.matName)) {
          mesh.userData.isDistantDetail = true;
          mesh.visible = lodIsClose;
          distantDetailMeshes.push(mesh);
        }
        if (!detailedCar) lod0Meshes.push(mesh);
        wheel.spinGroup.add(mesh);
      }

      if (detailedCar) {
        for (const part of template.wheelParts[qKey].brake) {
          let brakeMat = part.material;
          if (/^(discs|brake_disc|brakedisc)/i.test(part.matName || '') && brakeMat?.clone) {
            brakeMat = brakeMat.clone();
            brakeMat.emissive = new THREE.Color(0x000000);
            brakeMat.emissiveIntensity = 0;
            brakeDiscGlowMats.push(brakeMat);
          }
          const mesh = new THREE.Mesh(part.geometry, brakeMat);
          mesh.castShadow = false;
          wheel.steerPivot.add(mesh);
        }
      }
    }

    glbMaterials = {
      paintMat,
      originalPaintMap,
      originalPaintColorHex,
      wingWhiteMat,
      originalWingMap,
      driverColorMat,
      originalDriverColorMap,
      originalDriverColorHex,
      ferrariSponsorMeshes,
      ferrariNumberMeshes,
      ferrariNumbersMat,
      originalNumbersMap,
    };

    if (paintMat) {
      materials.primaryMat = paintMat;
    }
    if (wingWhiteMat) {
      materials.whiteAccentMat = wingWhiteMat;
    }

    const gripMetrics = template.steeringGripMetrics || {
      gripHalfX: 0.1223,
      gripY: -0.0154,
      gripZ: -0.0107,
      wheelPitchRad: -0.171,
    };
    const driverRigOffset = template.driverRigOffset || { y: 0, z: 0 };
    const driverTeamId =
      TEMPLATE_TO_DRIVER_TEAM_ID[template.teamId] || template.teamId || appearanceState.teamId;
    const driverGroup = (() => {
      driverAssembly?.dispose?.();
      driverAssembly = createCockpitDriverAssembly({
        ...appearanceState,
        teamId: driverTeamId,
        detailedCar,
        steeringGripHalfX: gripMetrics.gripHalfX,
        steeringGripY: gripMetrics.gripY,
        steeringGripZ: gripMetrics.gripZ,
        steeringWheelPitchRad: gripMetrics.wheelPitchRad,
        handCalibration: template.handCalibration || null,
        cockpitOffsetY: driverRigOffset.y,
        cockpitOffsetZ: driverRigOffset.z,
      });
      if (detailedCar && steeringWheelGroup && !template.hideHandsInCockpit) {
        driverAssembly.attachToSteeringWheel(steeringWheelGroup, {
          ...gripMetrics,
          teamId: driverTeamId,
          customCalibration: template.handCalibration || null,
        });
      }
      driverAssembly.setVisible(isDriverVisible);
      driverAssembly.setCockpitView(Boolean(isCockpitView || template.isClosedCockpit));
      driverAssembly.setLodDetailed(detailedCar || lodIsClose);
      driverAssembly.syncSteering(
        [steeringWheelGroup.position.x, steeringWheelGroup.position.y, steeringWheelGroup.position.z],
        steeringWheelGroup.rotation.z,
        steeringWheelGroup.rotation.x,
        0
      );
      return driverAssembly;
    })();
    bodyGroup.add(driverGroup.root);
    helmetMesh = driverGroup.headGroup;

    // Decal 3D numero pilota:
    // - Sui GLB dedicati Sketchfab (`activeTemplateIsDedicated`) usa SOLO geometrie conformali
    //   estratte dal modello (zero piani fluttuanti sopra pinne inclinate o numeri già stampati in texture).
    // - Sulla scocca fallback pulita usa tutte e 3 le geometrie conformali muso+pinna L/R.
    driverNumberDecals = createDriverNumberDecalsAssembly({
      conformalGeometries: template.numberDecalGeometries || null,
      anchors: template.numberDecalAnchors || null,
      isProcedural: false,
      conformalOnly: activeTemplateIsDedicated,
    });
    bodyGroup.add(driverNumberDecals.group);

    applyAppearanceState();
    attachNightLightsToBody(template);
    driverAssembly?.setVisible(isDriverVisible);
    driverAssembly?.setCockpitView(Boolean(isCockpitView || template.isClosedCockpit));
    syncHaloColumnVisual();

    if (!detailedCar && !lodUseFarLod2) {
      const lod1Cached = CAR_LOD1_REGISTRY.get(activeTemplateSourceTeamId);
      if (lod1Cached) {
        buildAiLod1FromTemplate(lod1Cached, activeTemplateSourceTeamId);
      } else if (!lodIsClose) {
        const requestedTeam = activeTemplateSourceTeamId;
        preloadTeamCarLod1Model(requestedTeam).then((tpl) => {
          if (!isDisposed && tpl && activeTemplateSourceTeamId === requestedTeam) {
            buildAiLod1FromTemplate(tpl, requestedTeam);
          }
        });
      }
    } else if (!detailedCar && lodUseFarLod2) {
      syncLod0VsLod1Visibility();
    }
  };

  const handleTemplateUpgrade = (template, meta = {}) => {
    if (isDisposed || !template) return;
    const currentTeamId = resolveCanonicalTeamId({
      teamId: appearanceState.teamId,
      primaryColor: appearanceState.primaryColor,
      driverNumber: appearanceState.driverNumber,
    });
    const expectedTemplateKey = resolveCarTemplateKey(currentTeamId, appearanceState.modelVariant);
    // Non sovrascrive mai un modello dedicato già applicato con il fallback base
    if (activeTemplateIsDedicated && activeTemplateSourceTeamId === expectedTemplateKey && !meta.isDedicatedTeamModel) return;
    const isDedicated = Boolean(meta.isDedicatedTeamModel) && meta.sourceTeamId === expectedTemplateKey;
    if (meta.sourceTeamId && meta.sourceTeamId !== expectedTemplateKey && activeTemplateSourceTeamId === expectedTemplateKey) {
      return;
    }
    applyGlbTemplate(template, {
      isDedicatedTeamModel: isDedicated || currentTeamId === BASE_FALLBACK_TEAM_ID,
      sourceTeamId: meta.sourceTeamId || template.teamId || BASE_FALLBACK_TEAM_ID,
    });
  };

  const unregisterUpgradeListeners = () => {
    FALLBACK_UPGRADE_LISTENERS.delete(handleTemplateUpgrade);
    if (subscribedTeamId && TEAM_UPGRADE_LISTENERS.has(subscribedTeamId)) {
      TEAM_UPGRADE_LISTENERS.get(subscribedTeamId).delete(handleTemplateUpgrade);
    }
    subscribedTeamId = null;
  };

  const bindTeamTemplate = (targetTeamId, targetModelVariant = null) => {
    if (isDisposed) return;
    const canonicalId = resolveCanonicalTeamId({
      teamId: targetTeamId,
      primaryColor: appearanceState.primaryColor,
      driverNumber: appearanceState.driverNumber,
    });
    const templateKey = resolveCarTemplateKey(canonicalId, targetModelVariant);

    unregisterUpgradeListeners();
    subscribedTeamId = templateKey;
    if (!TEAM_UPGRADE_LISTENERS.has(templateKey)) {
      TEAM_UPGRADE_LISTENERS.set(templateKey, new Set());
    }
    TEAM_UPGRADE_LISTENERS.get(templateKey).add(handleTemplateUpgrade);
    if (canonicalId !== BASE_FALLBACK_TEAM_ID) {
      FALLBACK_UPGRADE_LISTENERS.add(handleTemplateUpgrade);
    }

    const resolved = getResolvedCarTemplate(canonicalId, targetModelVariant);
    if (resolved.template) {
      const needsTemplateSwap =
        activeTemplate !== resolved.template ||
        activeTemplateIsDedicated !== resolved.isDedicatedTeamModel ||
        activeTemplateSourceTeamId !== resolved.sourceTeamId;
      if (needsTemplateSwap) {
        applyGlbTemplate(resolved.template, resolved);
      } else {
        applyAppearanceState();
      }
      // Se stiamo usando il fallback, avvia comunque un check lazy per eventuale GLB dedicato nel manifest
      if (!resolved.isDedicatedTeamModel && typeof window !== 'undefined') {
        preloadTeamCarModel(canonicalId, targetModelVariant);
      }
    } else if (typeof window !== 'undefined') {
      if (contactShadowMesh) {
        contactShadowMesh.visible = false;
      }
      preloadTeamCarModel(canonicalId, targetModelVariant);
      if (canonicalId !== BASE_FALLBACK_TEAM_ID) {
        preloadTeamCarModel(BASE_FALLBACK_TEAM_ID);
      }
    } else {
      buildProceduralBody();
    }
  };

  const materials = {
    primaryMat,
    carbonMat,
    whiteAccentMat,
  };

  bindTeamTemplate(initialTeamId, appearanceState.modelVariant);

  return {
    root,
    bodyGroup,
    contactShadowMesh,
    materials,
    wheels,
    getSteeringWheelGroup() {
      return steeringWheelGroup;
    },
    /**
     * Restituisce gli ancoraggi telecamera calibrati per la specifica monoposto (`cockpit` e `tcam`),
     * con fallback sicuro su `DEFAULT_CAMERA_ANCHORS`.
     */
    getCameraAnchors() {
      return activeTemplate?.cameraAnchors || DEFAULT_CAMERA_ANCHORS;
    },
    /**
     * Hook visivo generico per animare dita/pollici sul volante del giocatore
     * (`pit_request`, `pit_compound`, `gear_up`, `gear_down` o futuri trigger).
     */
    triggerSteeringAction(actionId) {
      if (!detailedCar || !driverAssembly) return false;
      return driverAssembly.triggerSteeringAction(actionId);
    },
    /**
     * Alias pubblico pronto per futuri comandi volante (`ERS`, `Brake Bias`, `Diff`, `Pit`, `Compound`, `Paddle`).
     */
    triggerButtonPress(side, buttonType = 'top') {
      if (!detailedCar || !driverAssembly) return false;
      return driverAssembly.triggerButtonPress(side, buttonType);
    },
    setAppearance({
      teamId: nextTeamId,
      modelVariant: nextModelVariant,
      primaryColor: nextPrimary,
      secondaryColor: nextSecondary,
      wingColor: nextWing,
      driverNumber: nextNumber,
      driverName: nextDriverName,
      driverCode: nextDriverCode,
      roughness,
      metalness,
    } = {}) {
      const prevTeamId = appearanceState.teamId;
      const prevTemplateKey = resolveCarTemplateKey(prevTeamId, appearanceState.modelVariant);
      if (nextPrimary !== undefined) appearanceState.primaryColor = nextPrimary;
      if (nextSecondary !== undefined) appearanceState.secondaryColor = nextSecondary;
      if (nextWing !== undefined) appearanceState.wingColor = nextWing;
      if (nextNumber !== undefined) {
        appearanceState.driverNumber = normalizeDriverNumber(
          nextNumber,
          nextTeamId || appearanceState.teamId
        );
      }
      if (nextDriverName !== undefined) appearanceState.driverName = nextDriverName;
      if (nextDriverCode !== undefined) appearanceState.driverCode = nextDriverCode;
      if (typeof roughness === 'number' && Number.isFinite(roughness)) {
        appearanceState.roughness = roughness;
      }
      if (typeof metalness === 'number' && Number.isFinite(metalness)) {
        appearanceState.metalness = metalness;
      }

      const resolvedNextTeam = resolveCanonicalTeamId({
        teamId: nextTeamId ?? appearanceState.teamId,
        primaryColor: appearanceState.primaryColor,
        driverNumber: appearanceState.driverNumber,
      });
      appearanceState.teamId = resolvedNextTeam;
      if (nextModelVariant !== undefined) {
        appearanceState.modelVariant = getDefaultModelForTeam(resolvedNextTeam)
          ? normalizeTeamModelVariant(resolvedNextTeam, nextModelVariant)
          : null;
      } else if (!getDefaultModelForTeam(resolvedNextTeam)) {
        appearanceState.modelVariant = null;
      }
      const nextTemplateKey = resolveCarTemplateKey(resolvedNextTeam, appearanceState.modelVariant);

      if (resolvedNextTeam !== prevTeamId || nextTemplateKey !== prevTemplateKey) {
        bindTeamTemplate(resolvedNextTeam, appearanceState.modelVariant);
      } else {
        applyAppearanceState();
      }
    },
    /**
     * Restituisce metadati di livrea, template multi-team e decal numeri pilota (diagnostica / test).
     */
    getLiveryMetadata() {
      const canonicalTeamId = resolveCanonicalTeamId({
        teamId: appearanceState.teamId,
        primaryColor: appearanceState.primaryColor,
        driverNumber: appearanceState.driverNumber,
      });
      const driverInfo = resolveDriverInfo({
        driverNumber: appearanceState.driverNumber,
        driverName: appearanceState.driverName,
        driverCode: appearanceState.driverCode,
        teamId: canonicalTeamId,
      });
      const sponsorMeshes = glbMaterials?.ferrariSponsorMeshes || [];
      const numberMeshes = glbMaterials?.ferrariNumberMeshes || [];
      return {
        teamId: canonicalTeamId,
        driverNumber: driverInfo.number,
        driverCode: driverInfo.code,
        isDedicatedTeamModel: activeTemplateIsDedicated,
        templateSourceTeamId: activeTemplateSourceTeamId,
        usesGlbTemplate: Boolean(activeTemplate),
        usesCleanFallbackLivery:
          Boolean(activeTemplate) &&
          !activeTemplateIsDedicated &&
          canonicalTeamId !== BASE_FALLBACK_TEAM_ID,
        ferrariSponsorsVisible: sponsorMeshes.some((m) => m.visible),
        ferrariNativeNumbersVisible: numberMeshes.some((m) => m.visible),
        dynamicNumberDecalsVisible: Boolean(driverNumberDecals?.group?.visible),
        usesConformalNumberDecals: Boolean(driverNumberDecals?.usesConformalGeometry),
        driverMetadata: driverAssembly?.getMetadata?.() || null,
      };
    },
    /**
     * Deregistra i listener di upgrade asincrono quando la vettura viene rimossa dalla scena.
     */
    dispose() {
      isDisposed = true;
      unregisterUpgradeListeners();
      driverAssembly?.dispose?.();
      disposeGlbInstanceResources();
      lod2PrimaryMat?.dispose?.();
      lod2AccentMat?.dispose?.();
      lod2PrimaryMat = null;
      lod2AccentMat = null;
    },
    /**
     * Mostra o nasconde l'intero pilota nell'abitacolo (usato dal Garage per auto parcheggiata vuota).
     */
    setDriverVisible(visible) {
      isDriverVisible = Boolean(visible);
      driverAssembly?.setVisible(isDriverVisible && !(!detailedCar && lodUseFarLod2));
    },
    /**
     * Nasconde esclusivamente la testa/casco in visuale prima persona mantenendo busto e braccia sul volante.
     */
    setCockpitView(isCockpit) {
      isCockpitView = Boolean(isCockpit);
      for (let i = 0; i < cockpitHiddenMeshes.length; i++) {
        cockpitHiddenMeshes[i].visible = !isCockpitView;
      }
      driverAssembly?.setCockpitView(Boolean(isCockpitView || activeTemplate?.isClosedCockpit));
      syncHaloColumnVisual();
      if (cockpitWheelOverlay) {
        cockpitWheelOverlay.setVisibleInCockpit(isCockpitView);
      }
      if (detailedCar && steeringWheelGroup) {
        steeringWheelGroup.rotation.order = 'XYZ';
        steeringWheelGroup.rotation.x = activeTemplate?.steeringColumnPitchRad || 0;
        const pivot = activeTemplate?.steeringPivot || STEERING_PIVOT;
        const cockpitPos = activeTemplate?.cockpitWheelPosition || pivot;
        if (isCockpitView) {
          baseWheelPos[0] = cockpitPos[0];
          baseWheelPos[1] = cockpitPos[1];
          baseWheelPos[2] = cockpitPos[2];
        } else {
          baseWheelPos[0] = pivot[0];
          baseWheelPos[1] = pivot[1];
          baseWheelPos[2] = pivot[2];
        }
        steeringWheelGroup.position.set(baseWheelPos[0], baseWheelPos[1], baseWheelPos[2]);
        driverAssembly?.syncSteering(
          [steeringWheelGroup.position.x, steeringWheelGroup.position.y, steeringWheelGroup.position.z],
          steeringWheelGroup.rotation.z,
          steeringWheelGroup.rotation.x,
          0
        );
      }
    },
    /**
     * Attiva/disattiva la colonna centrale semitrasparente dell'Halo (solo in Prima Persona sulle F1 con Halo).
     */
    setHaloColumnTransparent(enabled) {
      haloColumnTransparent = Boolean(enabled);
      syncHaloColumnVisual();
    },
    /**
     * Regola dinamicamente LOD secondario / LOD2 lontano e shadow casting in base alla distanza dalla camera attiva.
     */
    setLodState(isClose, allowShadows = true, useFarLod2 = false) {
      const nextClose = Boolean(isClose);
      const nextFarLod2 = !detailedCar && Boolean(useFarLod2);
      const nextShadows = Boolean(allowShadows) && !nextFarLod2;
      if (nextClose !== lodIsClose || nextFarLod2 !== lodUseFarLod2) {
        lodIsClose = nextClose;
        lodUseFarLod2 = nextFarLod2;
        for (let i = 0; i < distantDetailMeshes.length; i++) {
          distantDetailMeshes[i].visible = !lodUseFarLod2 && lodIsClose;
        }
        if (!detailedCar && !lodUseFarLod2 && !lodIsClose && activeTemplate && lod1Meshes.length === 0) {
          const requestedTeam = activeTemplateSourceTeamId;
          const lod1Cached = CAR_LOD1_REGISTRY.get(requestedTeam);
          if (lod1Cached) {
            buildAiLod1FromTemplate(lod1Cached, requestedTeam);
          } else if (lod1BuiltForTeamId !== requestedTeam) {
            preloadTeamCarLod1Model(requestedTeam).then((tpl) => {
              if (!isDisposed && tpl && activeTemplateSourceTeamId === requestedTeam) {
                buildAiLod1FromTemplate(tpl, requestedTeam);
              }
            });
          }
        }
        syncLod0VsLod1Visibility();
        driverAssembly?.setLodDetailed(detailedCar || (!lodUseFarLod2 && lodIsClose));
      }
      if (nextShadows !== lodAllowShadows) {
        lodAllowShadows = nextShadows;
        const useLod2 = !detailedCar && lodUseFarLod2;
        const useLod1 = !detailedCar && !useLod2 && !lodIsClose && lod1Meshes.length > 0;
        const useLod0 = !useLod2 && !useLod1;
        for (let i = 0; i < shadowCastingMeshes.length; i++) {
          shadowCastingMeshes[i].castShadow = !useFastShadowProxy && lodAllowShadows && useLod0;
        }
        for (let i = 0; i < lod1ShadowMeshes.length; i++) {
          lod1ShadowMeshes[i].castShadow = !useFastShadowProxy && lodAllowShadows && useLod1;
        }
        syncShadowProxyState();
      } else {
        syncShadowProxyState();
      }
    },
    /**
     * Abilita/disabilita luci LED vettura per GP notturni e pioggia.
     */
    setNightMode(isNight, isRain = false) {
      const nextNight = Boolean(isNight);
      const nextRain = Boolean(isRain);
      if (nextNight === isNightVisualMode && nextRain === isRainVisualMode) return;
      isNightVisualMode = nextNight;
      isRainVisualMode = nextRain;
      syncNightLightsVisibility(0);
    },
    /**
     * Imposta sollevamento martinetti e traslazione laterale delle 4 ruote durante il Pit Stop animato.
     */
    setPitStopVisualState({ jackLiftM = 0, wheelOutOffsetM = 0 } = {}) {
      const nextLift = clamp(Number(jackLiftM) || 0, 0, 0.14);
      const nextOut = clamp(Number(wheelOutOffsetM) || 0, 0, 0.75);
      pitVisualState.jackLiftM = nextLift;
      pitVisualState.wheelOutOffsetM = nextOut;
      bodyGroup.position.y = visualSusp.heave + nextLift;
      const pitWheelLift = nextOut > 0.01 ? 0.035 * Math.min(1, nextOut / 0.14) : 0;
      for (let i = 0; i < WHEEL_KEYS.length; i++) {
        const qKey = WHEEL_KEYS[i];
        const wheel = wheels[qKey];
        const outSign = wheel.baseX >= 0 ? 1 : -1;
        wheel.steerPivot.position.x = wheel.baseX + outSign * nextOut;
        wheel.steerPivot.position.y = wheel.baseY + visualWheelLift[qKey] + pitWheelLift;
      }
    },
    /**
     * Restituisce l'ultima chiave di stato visivo gomme applicata (diagnostica / test).
     */
    getTireVisualKey() {
      return lastTireVisualKey;
    },
    /**
     * Sincronizza posizione, orientamento, sospensioni attive visive smorzate,
     * sollevamento individuale della sola ruota su cordolo (`kerb`), volante e
     * bloccaggio rotazione sulla sola ruota anteriore interna.
     * Modifica 100% visiva — non altera mai `carState` né la fisica.
     * @param {object} carState
     * @param {{ trackSurface?: object | null, dt?: number }} [syncOptions]
     */
    syncFromState(carState, syncOptions = {}) {
      const trackSurface = syncOptions?.trackSurface ?? null;
      const rawDt = syncOptions?.dt;
      const safeDt = clamp(
        typeof rawDt === 'number' && Number.isFinite(rawDt) && rawDt > 0 ? rawDt : 1 / 60,
        0.001,
        0.05
      );

      const renderX = Number.isFinite(syncOptions?.x) ? syncOptions.x : carState.x;
      const renderY = Number.isFinite(syncOptions?.y) ? syncOptions.y : carState.y;
      const renderZ = Number.isFinite(syncOptions?.z) ? syncOptions.z : carState.z;
      const renderHeading = Number.isFinite(syncOptions?.heading)
        ? syncOptions.heading
        : carState.heading;

      root.position.set(renderX, renderY, renderZ);
      root.rotation.y = renderHeading;

      // Pitch visivo reale della pendenza pista (salite/discese tipo Eau Rouge/Raidillon e Austin T1)
      let targetSlopePitch = 0;
      const samples = trackSurface?.samples;
      const sampleCount = trackSurface?.sampleCount || 0;
      if (samples && sampleCount > 8) {
        const idx = carState._cachedTrackQuery?.sampleIndex ?? carState.trackSampleIndex ?? 0;
        const prevS = samples[(idx - 2 + sampleCount) % sampleCount];
        const nextS = samples[(idx + 2) % sampleCount];
        if (prevS && nextS) {
          const dx = nextS.x - prevS.x;
          const dz = nextS.z - prevS.z;
          const ds = Math.hypot(dx, dz);
          if (ds > 0.5) {
            const carDotTrack =
              Math.sin(renderHeading) * (dx / ds) + Math.cos(renderHeading) * (dz / ds);
            const dy = (nextS.y ?? 0) - (prevS.y ?? 0);
            targetSlopePitch = clamp(-Math.atan2(dy * carDotTrack, ds), -0.30, 0.30);
          }
        }
      }
      const slopeAlpha = 1 - Math.exp(-14 * safeDt);
      visualSusp.slopePitch += (targetSlopePitch - visualSusp.slopePitch) * slopeAlpha;
      root.rotation.x = visualSusp.slopePitch;

      // Fast-path LOD2 per bot lontani (>65m): salta sospensioni, query cordoli, battistrada e sterzata ruote
      if (!detailedCar && lodUseFarLod2) {
        return;
      }

      // 1. Sospensioni attive visive scalate per classe (F1 rigidissime, GT3/storiche con beccheggio e rollio visibili)
      const susp = carState.suspension;
      const vehProfile = getVehiclePhysicsProfile(carState);
      const suspCfg = vehProfile.advanced.suspension;
      const pitchScale = suspCfg?.pitchScale ?? 1.0;
      const rollScale = suspCfg?.rollScale ?? 1.0;
      const maxVisualPitch = VISUAL_SUSPENSION_LIMITS.maxPitchRad * pitchScale;
      const maxVisualRoll = VISUAL_SUSPENSION_LIMITS.maxRollRad * rollScale;
      const targetPitch = susp
        ? clamp((susp.pitch ?? 0) * 0.22 * pitchScale, -maxVisualPitch, maxVisualPitch)
        : 0;
      const targetRoll = susp
        ? clamp((susp.roll ?? 0) * 0.165 * rollScale, -maxVisualRoll, maxVisualRoll)
        : 0;

      let targetHeave = 0;
      const downforceKg = carState.aeroTire?.downforceKg;
      const maxDfKg = vehProfile.advanced.maxDownforceKg || 1250;
      if (
        typeof downforceKg === 'number' &&
        Number.isFinite(downforceKg) &&
        (downforceKg > 0 || Math.abs(carState.forwardSpeed ?? 0) > 1.0)
      ) {
        const downforceRatio = clamp(downforceKg / maxDfKg, 0, 1);
        targetHeave = -VISUAL_SUSPENSION_LIMITS.maxAeroDropM * downforceRatio;
      } else if (susp && typeof susp.heave === 'number' && Number.isFinite(susp.heave)) {
        targetHeave = clamp(susp.heave * 0.4, -VISUAL_SUSPENSION_LIMITS.maxAeroDropM, 0);
      }

      const suspAlpha = 1 - Math.exp(-VISUAL_SUSPENSION_LIMITS.dampingRate * safeDt);
      visualSusp.pitch += (targetPitch - visualSusp.pitch) * suspAlpha;
      visualSusp.roll += (targetRoll - visualSusp.roll) * suspAlpha;
      visualSusp.heave += (targetHeave - visualSusp.heave) * suspAlpha;

      bodyGroup.position.y = visualSusp.heave + pitVisualState.jackLiftM;
      bodyGroup.rotation.x = visualSusp.pitch;
      bodyGroup.rotation.z = visualSusp.roll;

      // 2. Ruote piantate a terra su asfalto (rimosso `susp.wheelOffsetY`) +
      //    sollevamento localizzato (+1.5..2.5 cm con micro-zigrinatura) SOLO sulla ruota su cordolo
      const cachedQ = carState._cachedTrackQuery;
      const nearTrackEdge =
        !cachedQ ||
        carState.surface !== 'asphalt' ||
        cachedQ.absOffset > (cachedQ.halfTrackWidth ?? 7.0) - 1.5;
      // Query cordoli per-ruota (4x queryTrackSurfaceInto) riservata alla monoposto del giocatore (risparmia fino a 84 query/frame sui bot)
      const shouldQueryWheels = Boolean(trackSurface) && detailedCar && nearTrackEdge;
      const heading = carState.heading ?? 0;
      const sinH = Math.sin(heading);
      const cosH = Math.cos(heading);
      const leftX = cosH;
      const leftZ = -sinH;
      const absSpeed = Math.abs(carState.forwardSpeed ?? carState.speed ?? 0);
      const serrationSpeedFactor = clamp(absSpeed / 12, 0.2, 1.0);
      const wheelSmoothAlpha = 1 - Math.exp(-VISUAL_KERB_LIFT.dampingRate * safeDt);
      let hintIdx =
        typeof carState.trackSampleIndex === 'number' && carState.trackSampleIndex >= 0
          ? carState.trackSampleIndex
          : null;

      for (let i = 0; i < WHEEL_KEYS.length; i++) {
        const qKey = WHEEL_KEYS[i];
        const wheel = wheels[qKey];
        let targetLift = 0;

        if (shouldQueryWheels) {
          const wx = carState.x + leftX * wheel.baseX + sinH * wheel.baseZ;
          const wz = carState.z + leftZ * wheel.baseX + cosH * wheel.baseZ;
          const q = queryTrackSurfaceInto(trackSurface, wx, wz, hintIdx, _wheelQueryScratch, null, carState.y ?? null);
          if (hintIdx === null && q && typeof q.sampleIndex === 'number') {
            hintIdx = q.sampleIndex;
          }
          if (q && q.surface === 'kerb') {
            const kerbWidth = trackSurface.kerbWidth || 1.4;
            const intoKerb = clamp(
              (q.absOffset - q.halfTrackWidth) / Math.max(0.25, kerbWidth),
              0,
              1
            );
            const profileLift = 0.0175 + 0.0045 * Math.sin(intoKerb * Math.PI * 0.9);
            const serrationWave =
              Math.sin(
                (q.arcDistance ?? 0) * ((Math.PI * 2) / VISUAL_KERB_LIFT.serrationPitchM)
              ) *
              VISUAL_KERB_LIFT.serrationAmpM *
              serrationSpeedFactor;
            targetLift = clamp(
              profileLift + serrationWave,
              VISUAL_KERB_LIFT.minM,
              VISUAL_KERB_LIFT.maxM
            );
          }
        }

        visualWheelLift[qKey] += (targetLift - visualWheelLift[qKey]) * wheelSmoothAlpha;
        if (targetLift === 0 && Math.abs(visualWheelLift[qKey]) < 1e-5) {
          visualWheelLift[qKey] = 0;
        }
        const outSign = wheel.baseX >= 0 ? 1 : -1;
        const pitWheelLift =
          pitVisualState.wheelOutOffsetM > 0.01
            ? 0.035 * Math.min(1, pitVisualState.wheelOutOffsetM / 0.14)
            : 0;
        wheel.steerPivot.position.x = wheel.baseX + outSign * pitVisualState.wheelOutOffsetM;
        wheel.steerPivot.position.y = wheel.baseY + visualWheelLift[qKey] + pitWheelLift;
      }

      // 2b. Aggiornamento visivo battistrada (Graining/Blistering 5%) + banda Pirelli mescola (S/M/H/W)
      syncTireVisuals(carState.aeroTire);

      // 3. Volante, micro-vibrazioni differenziali F1 TV, schermo LCD telemetria live, braccia IK e sterzata ruote anteriori
      const steerAngle = carState.steerAngle ?? 0;
      const visualWheelSteer = computeVisualWheelSteerAngle(steerAngle, absSpeed);
      const wheelRotZ = -computeVisualSteeringWheelAngle(visualWheelSteer);
      if (detailedCar) {
        const vCfg = VISUAL_STEERING_VIBRATION_CONFIG;
        const frontOnKerb =
          visualWheelLift.fl > 0.004 ||
          visualWheelLift.fr > 0.004 ||
          carState.surface === 'kerb';
        const onGrass = carState.surface === 'grass' || carState.surface === 'gravel';

        let targetVibAmp = 0;
        let targetVibRoll = 0;

        if (absSpeed > 0.8) {
          const speedNorm = clamp(
            (absSpeed - vCfg.speedThresholdMs) / Math.max(1, vCfg.maxSpeedMs - vCfg.speedThresholdMs),
            0,
            1
          );
          const rpm = Number.isFinite(carState.rpm) ? carState.rpm : 0;
          const rpmNorm = clamp(
            (rpm - vCfg.rpmThreshold) / Math.max(1, vCfg.rpmMax - vCfg.rpmThreshold),
            0,
            1
          );
          targetVibAmp = speedNorm * speedNorm * vCfg.speedAmpMaxM + rpmNorm * vCfg.rpmAmpMaxM;

          if (frontOnKerb && absSpeed > 3.5) {
            const kScale = clamp((absSpeed - 3.5) / 28.0, 0.35, 1.0);
            targetVibAmp = Math.max(targetVibAmp, vCfg.kerbAmpMaxM * kScale);
            targetVibRoll = Math.max(targetVibRoll, vCfg.kerbRollMaxRad * kScale);
          } else if (onGrass && absSpeed > 2.5) {
            const gScale = clamp((absSpeed - 2.5) / 22.0, 0.35, 1.0);
            targetVibAmp = Math.max(targetVibAmp, vCfg.grassAmpMaxM * gScale);
            targetVibRoll = Math.max(targetVibRoll, vCfg.kerbRollMaxRad * 1.1 * gScale);
          }
          targetVibAmp = Math.min(targetVibAmp, vCfg.maxTotalOffsetM);
        }

        const vibAlpha = 1 - Math.exp(-vCfg.envelopeRate * safeDt);
        steeringVibAmpEnv += (targetVibAmp - steeringVibAmpEnv) * vibAlpha;
        steeringVibRollEnv += (targetVibRoll - steeringVibRollEnv) * vibAlpha;
        if (targetVibAmp === 0 && steeringVibAmpEnv < 1e-6) steeringVibAmpEnv = 0;
        if (targetVibRoll === 0 && steeringVibRollEnv < 1e-6) steeringVibRollEnv = 0;

        let shakeX = 0;
        let shakeY = 0;
        let shakeZ = 0;
        let shakeRoll = 0;
        if (steeringVibAmpEnv > 1e-6) {
          const freqScale = 26.0 + clamp(absSpeed * 0.45, 0, 28.0);
          steeringVibPhase += safeDt * freqScale;
          const p = steeringVibPhase;
          const wX = Math.sin(p * 1.73 + 0.4) * 0.62 + Math.cos(p * 3.81) * 0.38;
          const wY = Math.sin(p * 2.19) * 0.68 + Math.sin(p * 4.93 + 1.2) * 0.32;
          const wZ = Math.cos(p * 2.61 + 0.8) * 0.55 + Math.sin(p * 5.37) * 0.45;
          const wR = Math.sin(p * 1.91 + 1.7) * 0.65 + Math.cos(p * 4.13) * 0.35;
          shakeX = clamp(wX * steeringVibAmpEnv * 0.65, -vCfg.maxTotalOffsetM, vCfg.maxTotalOffsetM);
          shakeY = clamp(wY * steeringVibAmpEnv, -vCfg.maxTotalOffsetM, vCfg.maxTotalOffsetM);
          shakeZ = clamp(wZ * steeringVibAmpEnv * 0.40, -vCfg.maxTotalOffsetM, vCfg.maxTotalOffsetM);
          shakeRoll = wR * steeringVibRollEnv;
        }

        steeringWheelGroup.position.set(
          baseWheelPos[0] + shakeX,
          baseWheelPos[1] + shakeY,
          baseWheelPos[2] + shakeZ
        );
        steeringWheelGroup.rotation.z = wheelRotZ + shakeRoll;

        if (cockpitWheelOverlay) {
          cockpitClockSec += safeDt;
          cockpitWheelOverlay.updateTelemetry(carState, cockpitClockSec);
        }
      }
      if (driverAssembly && isDriverVisible && (detailedCar || lodIsClose)) {
        // Dita ferme in presa statica sul volante (nessuna animazione di pressione pulsanti o cambiate)
        if (detailedCar && typeof carState.gear === 'number') {
          lastSyncedGear = carState.gear;
        }
        driverAssembly.updateAnimations(safeDt);
        driverAssembly.syncSteering(
          [steeringWheelGroup.position.x, steeringWheelGroup.position.y, steeringWheelGroup.position.z],
          steeringWheelGroup.rotation.z,
          steeringWheelGroup.rotation.x,
          visualWheelSteer
        );
      }

      // Leggera geometria Ackermann: ruota interna sterza +6%, esterna -6%
      const flSteer =
        visualWheelSteer >= 0
          ? visualWheelSteer * VISUAL_WHEEL_STEER_CONFIG.ackermannInnerMult
          : visualWheelSteer * VISUAL_WHEEL_STEER_CONFIG.ackermannOuterMult;
      const frSteer =
        visualWheelSteer >= 0
          ? visualWheelSteer * VISUAL_WHEEL_STEER_CONFIG.ackermannOuterMult
          : visualWheelSteer * VISUAL_WHEEL_STEER_CONFIG.ackermannInnerMult;
      wheelFL.steerPivot.rotation.y = flSteer;
      wheelFR.steerPivot.rotation.y = frSteer;

      // 4. Rotolamento ruote + bloccaggio visivo asimmetrico per singola ruota (`wheelLocked.fl/fr/rl/rr`)
      const rearRot = carState.wheelRotation ?? 0;
      if (lastRearWheelRot === null) {
        lastRearWheelRot = rearRot;
        const initFront = carState.frontWheelRotation ?? rearRot;
        visualFrontRot.fl = initFront;
        visualFrontRot.fr = initFront;
        visualRearRot.rl = rearRot;
        visualRearRot.rr = rearRot;
      } else {
        let dRot = rearRot - lastRearWheelRot;
        lastRearWheelRot = rearRot;
        if (Math.abs(dRot) > 40) {
          const resetFront = carState.frontWheelRotation ?? rearRot;
          visualFrontRot.fl = resetFront;
          visualFrontRot.fr = resetFront;
          visualRearRot.rl = rearRot;
          visualRearRot.rr = rearRot;
        } else {
          if (Math.abs(dRot) < 1e-6 && Math.abs(carState.forwardSpeed ?? 0) > 0.25) {
            dRot = ((carState.forwardSpeed ?? 0) / (CAR_PHYSICS_CONFIG.wheelRadius || 0.35)) * safeDt;
          }
          const lockedFront = resolveLockedFrontWheels(carState);
          const wl = carState?.aeroTire?.wheelLocked;
          const ws = carState?.aeroTire?.wheelSlipRatio;
          const braking = (carState.brakeInput ?? 0) > 0.15;
          const slipScale = (wKey) => {
            if (!braking || !ws || !Number.isFinite(ws[wKey])) return 1.0;
            return ws[wKey] > 0.12 ? 1.0 - clamp(ws[wKey] * 0.42, 0, 0.45) : 1.0;
          };
          if (!lockedFront.fl) visualFrontRot.fl += dRot * slipScale('fl');
          if (!lockedFront.fr) visualFrontRot.fr += dRot * slipScale('fr');
          if (!Boolean(wl?.rl)) visualRearRot.rl += dRot * slipScale('rl');
          if (!Boolean(wl?.rr)) visualRearRot.rr += dRot * slipScale('rr');
        }
      }

      wheelFL.spinGroup.rotation.x = visualFrontRot.fl;
      wheelFR.spinGroup.rotation.x = visualFrontRot.fr;
      wheelRL.spinGroup.rotation.x = visualRearRot.rl;
      wheelRR.spinGroup.rotation.x = visualRearRot.rr;

      if (brakeDiscGlowMats.length > 0) {
        const brakeAmt = clamp(carState.brakeInput ?? 0, 0, 1);
        const speedNorm = clamp((absSpeed - 18) / 55, 0, 1);
        const targetHeat = brakeAmt > 0.25 ? brakeAmt * speedNorm : 0;
        const rate = targetHeat > brakeDiscHeat ? 6.5 : 2.2;
        brakeDiscHeat += (targetHeat - brakeDiscHeat) * (1 - Math.exp(-rate * safeDt));
        if (brakeDiscHeat < 0.01) brakeDiscHeat = 0;
        const glow = brakeDiscHeat > 0.08 ? Math.pow((brakeDiscHeat - 0.08) / 0.92, 1.35) : 0;
        for (let i = 0; i < brakeDiscGlowMats.length; i++) {
          const bm = brakeDiscGlowMats[i];
          if (glow > 0.01) {
            bm.emissive.setRGB(glow * 3.1, glow * 0.56, glow * 0.05);
            bm.emissiveIntensity = 1.0;
          } else if (bm.emissiveIntensity !== 0) {
            bm.emissive.setRGB(0, 0, 0);
            bm.emissiveIntensity = 0;
          }
        }
      }

      if (isNightVisualMode || isRainVisualMode || (carState.brakeInput ?? 0) > 0.08) {
        nightClockSec += safeDt;
        syncNightLightsVisibility(carState.brakeInput ?? 0);
      } else if (nightLightsGroup.visible) {
        syncNightLightsVisibility(0);
      }
    },
  };
}

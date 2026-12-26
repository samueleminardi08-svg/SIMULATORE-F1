/**
 * Sistema Pilota 3D, Casco F1 Standard Neutro e Mani Realistiche sul Volante:
 * - Rimozione corpo pilota 3D in pista (`bodyGroup` vuoto/nascosto):
 *   - In vista esterna/T-Cam resta visibile solo il casco F1 standard neutro con un raccordo
 *     scuro interno sotto il casco (`neckCollarGroup`) affinché non sembri sospeso nel vuoto.
 *   - In `Prima persona` (`setCockpitView(true)`) vengono nascosti casco e raccordo scuro,
 *     lasciando visibile esclusivamente il gruppo mani/polsi/avambracci sul volante.
 * - Unico casco F1 standard neutro e pulito ovunque (pista e piedistallo Garage):
 *   calotta bianco lucido / fibra di carbonio scuro con visiera fumé scura (nessun casco
 *   dedicato per pilota né palette personalizzate).
 * - Mani realistiche con guanti da gara (esclusivamente vettura del giocatore):
 *   figlie dirette di `steeringWheelGroup` in coordinate locali con palmi centrati sulle
 *   impugnature, 5 dita articolate con falangi, cuciture, polsino/avambraccio visibile e
 *   animazioni fluide per pressione pulsanti reali (`pit_request`, `pit_compound`) e palette
 *   cambio marcia (`gear_up`, `gear_down`), più hook generico per futuri trigger.
 */

import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { F1_2026_DRIVERS, F1_2026_TEAMS } from '../config/f1_2026_data.js';
import { assetManager3D } from '../rendering/AssetManager3D.js';
import { resolveCanonicalTeamId, resolveDriverInfo } from './CarLiveryAndNumbers.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Configurazione posizionamento casco, raccordo interno e ancore IK spalle abitacolo F1 2026
// (+Z avanti verso musetto, +Y su, +X sinistra pilota)
export const DRIVER_COCKPIT_RIG = {
  helmetTargetX: 0.0,
  helmetTargetY: 0.762,
  helmetTargetZ: 0.042,
  targetHelmetSpanM: 0.305,
  maxHeadYawRad: 0.14, // ~8° rotazione testa in curva
  // Ancore spalle raccolte e alte il giusto in postura F1 (zero collisioni con le paratie del telaio <= 0.258 m)
  shoulderX: 0.162,
  shoulderY: 0.485,
  shoulderZ: -0.159,
  upperArmLenM: 0.295,
  forearmLenM: 0.285,
  // Inviluppo sicurezza gomito dentro la cellula cockpit (X <= 0.195 m: zero urti con le paratie anche con braccia +26%)
  elbowMaxAbsX: 0.195,
  elbowMinY: 0.240,
  elbowMaxY: 0.560,
  elbowMinZ: -0.165,
  elbowMaxZ: 0.255,
  // Socket polso centrato esattamente sul pivot `WristCuff` misurato dal mesh AAA (100% concentrico!)
  wristLocalOffsetX: 0.0247,
  wristLocalOffsetY: -0.0356,
  wristLocalOffsetZ: -0.0672,
};

// Palette unica neutra del casco F1 standard (calotta bianco perla / carbonio scuro + visiera fumé scura)
export const STANDARD_HELMET_STYLE = {
  shellHex: 0xeef1f5,
  carbonHex: 0x161a22,
  visorHex: 0x0b0f17,
  visorEmissiveHex: 0x060910,
};

// Livree guanti + maniche Nomex curate per tutte le 11 scuderie F1 2026 (calibrate per massima leggibilità sotto l'ombra dell'Halo)
export const TEAM_GLOVE_LIVERIES = {
  ferrari: {
    gloveBase: '#e41e2b',
    gloveSecondary: '#1c202a',
    stripePrimary: '#ffffff',
    stripeSecondary: '#ffd026',
    stitchColor: 'rgba(255, 255, 255, 0.85)',
    sleeveBase: '#dc1a27',
    sleeveStripe: '#ffffff',
    palmHex: '#181c24',
  },
  mercedes: {
    // Calibrata sul riferimento video `mani.mp4` (blu cobalto vivido opaco + grafiche bianche nitide + accento Petronas)
    gloveBase: '#2a5be0',
    gloveSecondary: '#163175',
    stripePrimary: '#ffffff',
    stripeSecondary: '#00e5cf',
    stitchColor: 'rgba(255, 255, 255, 0.88)',
    sleeveBase: '#2450cc',
    sleeveStripe: '#ffffff',
    palmHex: '#161a22',
  },
  mclaren: {
    gloveBase: '#f77d14',
    gloveSecondary: '#1e222b',
    stripePrimary: '#ffffff',
    stripeSecondary: '#ffaa4c',
    stitchColor: 'rgba(255, 255, 255, 0.82)',
    sleeveBase: '#ee7510',
    sleeveStripe: '#1e222b',
    palmHex: '#171a20',
  },
  red_bull: {
    gloveBase: '#274ca8',
    gloveSecondary: '#162756',
    stripePrimary: '#ef2a38',
    stripeSecondary: '#facc15',
    stitchColor: 'rgba(255, 255, 255, 0.84)',
    sleeveBase: '#234498',
    sleeveStripe: '#ef2a38',
    palmHex: '#161a22',
  },
  aston_martin: {
    gloveBase: '#008c7b',
    gloveSecondary: '#0a4d45',
    stripePrimary: '#d4fc79',
    stripeSecondary: '#ffffff',
    stitchColor: 'rgba(241, 245, 249, 0.84)',
    sleeveBase: '#007e6f',
    sleeveStripe: '#d4fc79',
    palmHex: '#161c1b',
  },
  williams: {
    gloveBase: '#1b6ef3',
    gloveSecondary: '#113a8c',
    stripePrimary: '#ffffff',
    stripeSecondary: '#38bdf8',
    stitchColor: 'rgba(255, 255, 255, 0.88)',
    sleeveBase: '#1762de',
    sleeveStripe: '#38bdf8',
    palmHex: '#161a22',
  },
  alpine: {
    gloveBase: '#1896ff',
    gloveSecondary: '#1d355e',
    stripePrimary: '#ff5eb0',
    stripeSecondary: '#ffffff',
    stitchColor: 'rgba(255, 255, 255, 0.86)',
    sleeveBase: '#1488ea',
    sleeveStripe: '#ff5eb0',
    palmHex: '#161a22',
  },
  racing_bulls: {
    gloveBase: '#eef2f8',
    gloveSecondary: '#2766ee',
    stripePrimary: '#2766ee',
    stripeSecondary: '#ef2a38',
    stitchColor: 'rgba(30, 41, 59, 0.65)',
    sleeveBase: '#e8edf5',
    sleeveStripe: '#2766ee',
    palmHex: '#181c22',
  },
  haas: {
    gloveBase: '#eef1f6',
    gloveSecondary: '#232730',
    stripePrimary: '#e52430',
    stripeSecondary: '#232730',
    stitchColor: 'rgba(30, 41, 59, 0.62)',
    sleeveBase: '#e6ebf2',
    sleeveStripe: '#e52430',
    palmHex: '#181a1f',
  },
  audi: {
    gloveBase: '#cfd7e2',
    gloveSecondary: '#22262e',
    stripePrimary: '#f02454',
    stripeSecondary: '#ffffff',
    stitchColor: 'rgba(30, 41, 59, 0.65)',
    sleeveBase: '#c6cfd9',
    sleeveStripe: '#f02454',
    palmHex: '#171a20',
  },
  cadillac: {
    gloveBase: '#384052',
    gloveSecondary: '#1c202a',
    stripePrimary: '#f2c12e',
    stripeSecondary: '#ffffff',
    stitchColor: 'rgba(255, 255, 255, 0.80)',
    sleeveBase: '#31394a',
    sleeveStripe: '#f2c12e',
    palmHex: '#15181e',
  },
  renault: {
    gloveBase: '#f5c400',
    gloveSecondary: '#102347',
    stripePrimary: '#1898e0',
    stripeSecondary: '#ffffff',
    stitchColor: 'rgba(16, 35, 71, 0.72)',
    sleeveBase: '#e8b800',
    sleeveStripe: '#1898e0',
    palmHex: '#161a22',
  },
  alfa_romeo: {
    gloveBase: '#a6101c',
    gloveSecondary: '#181c22',
    stripePrimary: '#ffffff',
    stripeSecondary: '#15803d',
    stitchColor: 'rgba(255, 255, 255, 0.84)',
    sleeveBase: '#99101a',
    sleeveStripe: '#ffffff',
    palmHex: '#161a22',
  },
  bugatti: {
    gloveBase: '#0a66c2',
    gloveSecondary: '#0e1e42',
    stripePrimary: '#ffffff',
    stripeSecondary: '#d91620',
    stitchColor: 'rgba(255, 255, 255, 0.86)',
    sleeveBase: '#095cb0',
    sleeveStripe: '#ffffff',
    palmHex: '#161a22',
  },
  lamborghini: {
    gloveBase: '#181c22',
    gloveSecondary: '#101318',
    stripePrimary: '#6cc417',
    stripeSecondary: '#f0c84b',
    stitchColor: 'rgba(108, 196, 23, 0.85)',
    sleeveBase: '#161a20',
    sleeveStripe: '#6cc417',
    palmHex: '#14171d',
  },
  mercedes_amg: {
    gloveBase: '#1a1f28',
    gloveSecondary: '#b8c3ce',
    stripePrimary: '#e11d48',
    stripeSecondary: '#00d4be',
    stitchColor: 'rgba(241, 245, 249, 0.84)',
    sleeveBase: '#181d25',
    sleeveStripe: '#e11d48',
    palmHex: '#15181e',
  },
  bmw: {
    gloveBase: '#edf1f7',
    gloveSecondary: '#0f1f48',
    stripePrimary: '#009ada',
    stripeSecondary: '#e21a2c',
    stitchColor: 'rgba(15, 31, 72, 0.70)',
    sleeveBase: '#e5eaf2',
    sleeveStripe: '#009ada',
    palmHex: '#171a20',
  },
  lotus: {
    gloveBase: '#0a523e',
    gloveSecondary: '#182430',
    stripePrimary: '#f5c518',
    stripeSecondary: '#e2e8f0',
    stitchColor: 'rgba(245, 197, 24, 0.84)',
    sleeveBase: '#094a38',
    sleeveStripe: '#f5c518',
    palmHex: '#15191d',
  },
  porsche: {
    gloveBase: '#eceff4',
    gloveSecondary: '#181b22',
    stripePrimary: '#d61720',
    stripeSecondary: '#d4a72c',
    stitchColor: 'rgba(24, 27, 34, 0.68)',
    sleeveBase: '#e5e9f0',
    sleeveStripe: '#d61720',
    palmHex: '#161920',
  },
  mazda: {
    gloveBase: '#f05a14',
    gloveSecondary: '#146b3a',
    stripePrimary: '#ffffff',
    stripeSecondary: '#146b3a',
    stitchColor: 'rgba(255, 255, 255, 0.85)',
    sleeveBase: '#e6520f',
    sleeveStripe: '#146b3a',
    palmHex: '#161a20',
  },
  peugeot: {
    gloveBase: '#242933',
    gloveSecondary: '#141820',
    stripePrimary: '#b6f224',
    stripeSecondary: '#ffffff',
    stitchColor: 'rgba(182, 242, 36, 0.85)',
    sleeveBase: '#20252e',
    sleeveStripe: '#b6f224',
    palmHex: '#15181e',
  },
};

export function resolveTeamGloveLivery(teamId, primaryColor = '#dc0000', accentColor = '#f8fafc') {
  const key = String(teamId || '').toLowerCase();
  if (TEAM_GLOVE_LIVERIES[key]) {
    return { teamKey: key, ...TEAM_GLOVE_LIVERIES[key] };
  }
  return {
    teamKey: `custom:${primaryColor}|${accentColor}`,
    gloveBase: primaryColor || '#dc0000',
    gloveSecondary: '#171a22',
    stripePrimary: accentColor || '#f8fafc',
    stripeSecondary: primaryColor || '#dc0000',
    stitchColor: 'rgba(241, 245, 249, 0.70)',
    sleeveBase: primaryColor || '#dc0000',
    sleeveStripe: accentColor || '#f8fafc',
    palmHex: '#161920',
  };
}

// Cache globale condivisa delle geometrie Bell HP77 estratte da `driver_f1.glb`
let cachedDriverBundle = null; // { bellHelmetParts, bellHelmetBottomOffsetY }
let driverBundlePromise = null;
const DRIVER_BUNDLE_LISTENERS = new Set();

// Cache globale condivisa dei guanti F1 organici riggati (`drivers/f1_racing_gloves.glb`)
let cachedGlovesBundle = null; // { leftTemplate, rightTemplate }
let glovesBundlePromise = null;
const GLOVES_BUNDLE_LISTENERS = new Set();

// Cache condivisa texture guanti & maniche per scuderia (zero allocazioni per frame)
const GLOVE_TEXTURE_CACHE = new Map();
const SLEEVE_TEXTURE_CACHE = new Map();
const TEAM_LIVERY_WEBP_PROMISES = new Map();

const KNOWN_GLOVE_LIVERY_TEAMS = new Set([
  'ferrari',
  'mercedes',
  'mclaren',
  'red_bull',
  'aston_martin',
  'williams',
  'alpine',
  'racing_bulls',
  'haas',
  'audi',
  'cadillac',
  'renault',
  'alfa_romeo',
  'bugatti',
  'lamborghini',
  'mercedes_amg',
  'bmw',
  'lotus',
  'porsche',
  'mazda',
  'peugeot',
  'corvette',
]);

/**
 * Carica in modo asincrono e condiviso le texture 2K WebP della grafica scuderia (guanto SX, guanto DX
 * con logo non specchiato, manica tuta Nomex) per la sola scuderia attiva del giocatore.
 */
function loadTeamGloveLiveryMaps(teamKey) {
  const key = String(teamKey || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!KNOWN_GLOVE_LIVERY_TEAMS.has(key)) return Promise.resolve(null);
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (TEAM_LIVERY_WEBP_PROMISES.has(key)) return TEAM_LIVERY_WEBP_PROMISES.get(key);

  const texOpts = {
    colorSpace: THREE.SRGBColorSpace,
    flipY: false,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  };
  const promise = Promise.all([
    assetManager3D.loadTexture(`assets/3d/drivers/liveries/${key}_glove_l.webp`, texOpts),
    assetManager3D.loadTexture(`assets/3d/drivers/liveries/${key}_glove_r.webp`, texOpts),
    assetManager3D.loadTexture(`assets/3d/drivers/liveries/${key}_sleeve.webp`, texOpts),
  ])
    .then(([gloveL, gloveR, sleeve]) => {
      if (!gloveL && !gloveR && !sleeve) return null;
      return { teamKey: key, gloveL, gloveR, sleeve };
    })
    .catch(() => null);

  TEAM_LIVERY_WEBP_PROMISES.set(key, promise);
  return promise;
}

/**
 * Risolve il profilo visivo scuderia/pilota (colori dettagli guanti e metadati, senza livree casco).
 */
export function resolveDriverVisualProfile(options = {}) {
  const teamId = resolveCanonicalTeamId({
    teamId: options.teamId,
    primaryColor: options.primaryColor,
    driverNumber: options.driverNumber,
  });
  const team = F1_2026_TEAMS[teamId] || F1_2026_TEAMS.ferrari;
  const driverInfo = resolveDriverInfo({
    driverNumber: options.driverNumber,
    driverName: options.driverName,
    driverCode: options.driverCode,
    teamId,
  });

  const matchedDriver =
    driverInfo.driverRecord ||
    F1_2026_DRIVERS.find((d) => d.number === Number(driverInfo.number)) ||
    F1_2026_DRIVERS.find((d) => d.code === driverInfo.code) ||
    F1_2026_DRIVERS.find((d) => d.teamId === teamId) ||
    F1_2026_DRIVERS[0];

  const driverId = options.driverId || matchedDriver?.id || 'leclerc';

  return {
    teamId,
    teamName: team.name,
    driverId,
    driverNumber: Number(driverInfo.number) || matchedDriver?.number || 16,
    driverCode: driverInfo.code,
    driverName: driverInfo.name,
    suitPrimary: options.primaryColor || team.primaryColor || '#dc0000',
    suitSecondary: options.secondaryColor || team.secondaryColor || '#111318',
    suitAccent: options.wingColor || team.wingColor || '#f8fafc',
  };
}

function isHeadOrHelmetMesh(nodeName, matName) {
  const n = String(nodeName || '').toLowerCase();
  const m = String(matName || '').toLowerCase();
  return (
    n.startsWith('helmet_') ||
    n.startsWith('visor_sticker') ||
    n.includes('balaclava') ||
    n.includes('driver_face') ||
    n.includes('driver_eyes') ||
    m.startsWith('helmet_') ||
    m.startsWith('visor_') ||
    m === 'balaclava' ||
    m === 'head' ||
    m === 'head_eyes' ||
    m === 'logo'
  );
}

function isInteriorFaceMesh(nodeName, matName) {
  const n = String(nodeName || '').toLowerCase();
  const m = String(matName || '').toLowerCase();
  return (
    n.includes('balaclava') ||
    n.includes('driver_face') ||
    n.includes('driver_eyes') ||
    m === 'balaclava' ||
    m === 'head' ||
    m === 'head_eyes'
  );
}

function classifyHelmetMaterialRole(matName, nodeName = '') {
  const m = String(matName || '').toLowerCase();
  const n = String(nodeName || '').toLowerCase();
  if (m === 'helmet_base' && !n.includes('wing')) return 'helmet_shell';
  if (m === 'helmet_base_0' || m === 'helmet_base_1' || (m.startsWith('helmet_base') && n.includes('wing'))) {
    return 'helmet_wing';
  }
  if (m.startsWith('helmet_visor_strip') || n.startsWith('visor_sticker')) return 'visor_strip';
  if (m === 'helmet_visor' || m === 'helmet_tearoff' || m === 'visor_decal') return 'visor';
  if (m.startsWith('helmet_clear')) return 'helmet_clear';
  return 'static';
}

function createStandardNeutralMaterial(rawMat, role) {
  if (role === 'helmet_shell') {
    return new THREE.MeshPhysicalMaterial({
      color: STANDARD_HELMET_STYLE.shellHex,
      roughness: 0.16,
      metalness: 0.06,
      clearcoat: 0.92,
      clearcoatRoughness: 0.06,
      envMapIntensity: 0.72,
    });
  }
  if (role === 'helmet_wing' || role === 'visor_strip') {
    return new THREE.MeshPhysicalMaterial({
      color: STANDARD_HELMET_STYLE.carbonHex,
      roughness: 0.30,
      metalness: 0.14,
      clearcoat: 0.45,
      clearcoatRoughness: 0.16,
      envMapIntensity: 0.62,
    });
  }
  if (role === 'visor') {
    return new THREE.MeshPhysicalMaterial({
      color: STANDARD_HELMET_STYLE.visorHex,
      emissive: STANDARD_HELMET_STYLE.visorEmissiveHex,
      emissiveIntensity: 0.12,
      roughness: 0.05,
      metalness: 0.88,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 0.95,
    });
  }
  if (role === 'helmet_clear') {
    return new THREE.MeshPhysicalMaterial({
      color: 0x1e2430,
      transparent: true,
      opacity: 0.22,
      roughness: 0.08,
      metalness: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 0.65,
    });
  }
  const mat = rawMat ? rawMat.clone() : new THREE.MeshStandardMaterial({ color: 0x161a22, roughness: 0.48 });
  if (mat.color) mat.color.setHex(0x181c24);
  if ('map' in mat) mat.map = null;
  if ('roughness' in mat) mat.roughness = Math.max(0.32, mat.roughness ?? 0.45);
  if ('envMapIntensity' in mat) mat.envMapIntensity = 0.55;
  mat.needsUpdate = true;
  return mat;
}

/**
 * Estrae esclusivamente la calotta reale Bell HP77 da `driver_f1.glb`,
 * scartando busto, spalle, gambe e i vecchi guanti disallineati.
 */
export function buildDriverBundleFromGltfScene(gltfScene) {
  gltfScene.updateMatrixWorld(true);

  const rawHeadParts = [];
  const helmetBaseBox = new THREE.Box3();
  const fullHeadBox = new THREE.Box3();

  gltfScene.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    const rawMat = Array.isArray(child.material) ? child.material[0] : child.material;
    const matName = rawMat?.name || '';
    const nodeName = child.name || '';

    if (!isHeadOrHelmetMesh(nodeName, matName)) return;

    const geo = child.geometry.clone();
    geo.applyMatrix4(child.matrixWorld);
    geo.computeBoundingBox();

    const role = classifyHelmetMaterialRole(matName, nodeName);
    const entry = {
      geometry: geo,
      material: createStandardNeutralMaterial(rawMat, role),
      matName,
      nodeName,
      role,
      isInteriorFace: isInteriorFaceMesh(nodeName, matName),
    };

    rawHeadParts.push(entry);
    if (geo.boundingBox) {
      fullHeadBox.union(geo.boundingBox);
      if (matName.toLowerCase() === 'helmet_base' && !nodeName.toLowerCase().includes('wing')) {
        helmetBaseBox.union(geo.boundingBox);
      }
    }
  });

  const refHelmetBox = helmetBaseBox.isEmpty() ? fullHeadBox : helmetBaseBox;
  const rawHelmetCenter = new THREE.Vector3();
  const rawHelmetSize = new THREE.Vector3();
  refHelmetBox.getCenter(rawHelmetCenter);
  refHelmetBox.getSize(rawHelmetSize);

  const rawMaxHelmetSpan = Math.max(rawHelmetSize.x, rawHelmetSize.y, rawHelmetSize.z, 1e-5);
  const helmetUniformScale = DRIVER_COCKPIT_RIG.targetHelmetSpanM / rawMaxHelmetSpan;

  const bellNormBox = new THREE.Box3();
  const bellHelmetParts = rawHeadParts.map((part) => {
    part.geometry.translate(-rawHelmetCenter.x, -rawHelmetCenter.y, -rawHelmetCenter.z);
    part.geometry.scale(helmetUniformScale, helmetUniformScale, helmetUniformScale);
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
    if (!part.isInteriorFace && part.geometry.boundingBox) {
      bellNormBox.union(part.geometry.boundingBox);
    }
    return part;
  });

  return {
    bellHelmetParts,
    bellHelmetBottomOffsetY: bellNormBox.isEmpty() ? 0.135 : -bellNormBox.min.y,
  };
}

/**
 * Registra manualmente il template `driver_f1.glb` in ambiente headless Node.js per test automatici.
 */
export function registerSketchfabDriverAssetsForTest({ driverScene = null } = {}) {
  if (driverScene) {
    cachedDriverBundle = buildDriverBundleFromGltfScene(driverScene);
    for (const cb of DRIVER_BUNDLE_LISTENERS) {
      try {
        cb(cachedDriverBundle);
      } catch {
        // ignore listener errors in test
      }
    }
  }
}

/**
 * Avvia il caricamento asincrono condiviso di `drivers/driver_f1.glb` per la geometria casco Bell HP77.
 */
export function loadSharedDriverBundle() {
  if (cachedDriverBundle) return Promise.resolve(cachedDriverBundle);
  if (driverBundlePromise) return driverBundlePromise;
  if (typeof window === 'undefined') return Promise.resolve(null);

  driverBundlePromise = assetManager3D
    .loadDriverModel('driver_f1')
    .then((gltf) => {
      if (!gltf?.scene) return null;
      cachedDriverBundle = buildDriverBundleFromGltfScene(gltf.scene);
      for (const cb of DRIVER_BUNDLE_LISTENERS) {
        try {
          cb(cachedDriverBundle);
        } catch {
          // ignore
        }
      }
      return cachedDriverBundle;
    })
    .catch((err) => {
      console.warn('[DriverModel3D] Errore caricamento driver_f1.glb:', err);
      return null;
    });

  return driverBundlePromise;
}

/**
 * Estrae i template AAA riggati (`F1GloveLeft_Armature`, `F1GloveRight_Armature`,
 * `F1ArmLeft_Armature`, `F1ArmRight_Armature`) e le relative texture/normal map da studio
 * da `public/assets/3d/drivers/f1_racing_gloves.glb`.
 */
const UNIVERSAL_STEER_ANIM_MAX_RAD = (170 * Math.PI) / 180;
const REF_WHEEL_GRIP_HALF_X = 0.1223;
const REF_WHEEL_GRIP_Y = -0.0154;
const REF_WHEEL_GRIP_Z = -0.0107;
const REF_WHEEL_PITCH_RAD = -0.171; // Cant ergonomico barra impugnatura volante Ferrari SF-26 (-9.8°)

function buildGlovesBundleFromGltfScene(gltfScene, animations = []) {
  if (!gltfScene) return null;
  gltfScene.updateMatrixWorld(true);

  // Rileva il nuovo rig animato unificato derivato da Arm_format1.blend (40 ossa + 4 SkinnedMesh PBR + clip sterzata)
  let hasUnifiedArmature = false;
  let skinnedMeshCount = 0;
  gltfScene.traverse((obj) => {
    const n = String(obj.name || '');
    if (n.includes('F1DriverArms_Armature') || n.includes('F1Glove_L') || n.includes('F1Sleeve_L')) {
      hasUnifiedArmature = true;
    }
    if (obj.isSkinnedMesh) {
      skinnedMeshCount++;
    }
  });

  if (hasUnifiedArmature && skinnedMeshCount >= 4) {
    const animList = Array.isArray(animations) ? animations : [];
    const steerClipsByTeam = new Map();
    let fallbackClip = null;
    for (const a of animList) {
      const aName = String(a?.name || '').trim().toLowerCase();
      if (aName === 'steer_cycle') {
        fallbackClip = a;
      } else if (aName.startsWith('steer_')) {
        const teamKey = aName.slice('steer_'.length);
        if (teamKey) {
          steerClipsByTeam.set(teamKey, a);
        }
      }
    }
    if (!fallbackClip) {
      fallbackClip = steerClipsByTeam.get('ferrari') || animList[0] || null;
    }
    return {
      isUnifiedAnimatedRig: true,
      sceneTemplate: gltfScene,
      steerClip: fallbackClip,
      steerClipsByTeam,
      maxSteerAnimRad: UNIVERSAL_STEER_ANIM_MAX_RAD,
    };
  }

  let leftTemplate = null;
  let rightTemplate = null;
  let leftArmTemplate = null;
  let rightArmTemplate = null;
  let gloveSourceMap = null;
  let gloveNormalMap = null;
  let suitSourceMap = null;
  let suitNormalMap = null;

  for (const child of gltfScene.children) {
    const n = String(child.name || '').toLowerCase();
    if (n.includes('glove') && n.includes('left')) {
      leftTemplate = child;
    } else if (n.includes('glove') && n.includes('right')) {
      rightTemplate = child;
    } else if (!n.includes('glove') && n.includes('arm') && n.includes('left')) {
      leftArmTemplate = child;
    } else if (!n.includes('glove') && n.includes('arm') && n.includes('right')) {
      rightArmTemplate = child;
    }
  }

  gltfScene.traverse((obj) => {
    const n = String(obj.name || '').toLowerCase();
    if (!leftTemplate && n.includes('gloveleft')) {
      leftTemplate = obj.parent && obj.parent !== gltfScene ? obj.parent : obj;
    } else if (!rightTemplate && n.includes('gloveright')) {
      rightTemplate = obj.parent && obj.parent !== gltfScene ? obj.parent : obj;
    } else if (!leftArmTemplate && n.includes('armleft')) {
      leftArmTemplate = obj.parent && obj.parent !== gltfScene ? obj.parent : obj;
    } else if (!rightArmTemplate && n.includes('armright')) {
      rightArmTemplate = obj.parent && obj.parent !== gltfScene ? obj.parent : obj;
    }
    if (obj.isMesh && obj.material) {
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (n.includes('glove')) {
        if (!gloveSourceMap && mat?.map) gloveSourceMap = mat.map;
        if (!gloveNormalMap && mat?.normalMap) gloveNormalMap = mat.normalMap;
      } else if (n.includes('arm')) {
        if (!suitSourceMap && mat?.map) suitSourceMap = mat.map;
        if (!suitNormalMap && mat?.normalMap) suitNormalMap = mat.normalMap;
      }
    }
  });

  if (!leftTemplate || !rightTemplate) return null;
  return {
    isUnifiedAnimatedRig: false,
    leftTemplate,
    rightTemplate,
    leftArmTemplate,
    rightArmTemplate,
    gloveSourceMap,
    gloveNormalMap,
    suitSourceMap,
    suitNormalMap,
  };
}

/**
 * Registra manualmente `f1_racing_gloves.glb` in ambiente headless Node.js per test automatici.
 */
export function registerRacingGlovesAssetForTest({ glovesScene = null, animations = [] } = {}) {
  if (glovesScene) {
    cachedGlovesBundle = buildGlovesBundleFromGltfScene(glovesScene, animations);
    for (const cb of GLOVES_BUNDLE_LISTENERS) {
      try {
        cb(cachedGlovesBundle);
      } catch {
        // ignore listener errors in test
      }
    }
  }
}

/**
 * Avvia il caricamento asincrono condiviso di `drivers/f1_racing_gloves.glb` (braccia + mani F1 animate Blender PBR).
 */
export function loadSharedGlovesBundle() {
  if (cachedGlovesBundle) return Promise.resolve(cachedGlovesBundle);
  if (glovesBundlePromise) return glovesBundlePromise;
  if (typeof window === 'undefined') return Promise.resolve(null);

  glovesBundlePromise = assetManager3D
    .loadDriverModel('f1_racing_gloves')
    .then((gltf) => {
      if (!gltf?.scene) return null;
      cachedGlovesBundle = buildGlovesBundleFromGltfScene(gltf.scene, gltf.animations || []);
      for (const cb of GLOVES_BUNDLE_LISTENERS) {
        try {
          cb(cachedGlovesBundle);
        } catch {
          // ignore
        }
      }
      return cachedGlovesBundle;
    })
    .catch((err) => {
      console.warn('[DriverModel3D] Errore caricamento f1_racing_gloves.glb:', err);
      return null;
    });

  return glovesBundlePromise;
}

/**
 * Casco F1 standard neutro di fallback immediato (calotta bianco lucido + carbonio + visiera scura)
 * prima che il GLB Bell HP77 sia pronto o in test headless.
 */
function buildProceduralStandardHelmet(castShadow = true) {
  const group = new THREE.Group();
  group.name = 'StandardF1HelmetProcedural';

  const shellMat = createStandardNeutralMaterial(null, 'helmet_shell');
  const carbonMat = createStandardNeutralMaterial(null, 'helmet_wing');
  const visorMat = createStandardNeutralMaterial(null, 'visor');

  const shellGeo = new THREE.SphereGeometry(0.132, 24, 18);
  shellGeo.scale(0.95, 0.96, 1.12);
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.castShadow = castShadow;
  shell.receiveShadow = true;
  group.add(shell);

  const chinGeo = new THREE.CylinderGeometry(0.118, 0.112, 0.095, 20, 1, false, -Math.PI * 0.55, Math.PI * 1.1);
  const chin = new THREE.Mesh(chinGeo, carbonMat);
  chin.position.set(0, -0.056, 0.025);
  chin.castShadow = castShadow;
  group.add(chin);

  const visorGeo = new THREE.SphereGeometry(0.134, 22, 12, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.30, Math.PI * 0.32);
  visorGeo.scale(0.96, 0.96, 1.13);
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 0.008, 0.004);
  group.add(visor);

  const stripGeo = new THREE.SphereGeometry(0.1355, 20, 6, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.25, Math.PI * 0.08);
  stripGeo.scale(0.96, 0.96, 1.13);
  const strip = new THREE.Mesh(stripGeo, carbonMat);
  strip.position.set(0, 0.010, 0.004);
  group.add(strip);

  const spoilerGeo = new THREE.BoxGeometry(0.135, 0.020, 0.055);
  const spoiler = new THREE.Mesh(spoilerGeo, carbonMat);
  spoiler.position.set(0, -0.022, -0.138);
  spoiler.rotation.x = 0.26;
  group.add(spoiler);

  return {
    group,
    materials: [shellMat, carbonMat, visorMat],
    geometries: [shellGeo, chinGeo, visorGeo, stripGeo, spoilerGeo],
    bottomOffsetY: 0.128,
  };
}

/**
 * Crea l'unico casco F1 standard neutro e pulito (usato sia in pista sia sul piedistallo Garage):
 * calotta bianco lucido/fibra di carbonio scuro con visiera fumé scura, identico per tutti i piloti.
 */
export function createDriverHelmetAssembly(initialOptions = {}) {
  const forPedestal = Boolean(initialOptions.forPedestal);
  const detailedHelmet = initialOptions.detailed !== false;
  const castShadow = detailedHelmet;

  const root = new THREE.Group();
  root.name = 'F1StandardHelmetAssembly';

  const contentGroup = new THREE.Group();
  contentGroup.name = 'HelmetContent';
  root.add(contentGroup);

  let currentProfile = resolveDriverVisualProfile(initialOptions);
  let activeSourceType = 'standard_fallback'; // 'standard_bell' | 'standard_fallback'
  let activeSlotId = 'standard_neutral';
  let currentBottomOffsetY = 0.128;
  let isDisposed = false;
  const onLayoutChange =
    typeof initialOptions.onLayoutChange === 'function' ? initialOptions.onLayoutChange : null;

  let ownedFallback = null;

  const clearFallback = () => {
    if (!ownedFallback) return;
    for (const g of ownedFallback.geometries) g?.dispose?.();
    for (const m of ownedFallback.materials) m?.dispose?.();
    ownedFallback = null;
  };

  const mountFallbackHelmet = () => {
    contentGroup.clear();
    clearFallback();
    ownedFallback = buildProceduralStandardHelmet(castShadow);
    contentGroup.add(ownedFallback.group);
    activeSourceType = 'standard_fallback';
    activeSlotId = 'standard_neutral';
    currentBottomOffsetY = ownedFallback.bottomOffsetY;
    onLayoutChange?.({
      bottomOffsetY: currentBottomOffsetY,
      sourceType: activeSourceType,
      slot: activeSlotId,
    });
  };

  const mountStandardBellHelmet = (bundle) => {
    if (isDisposed || !bundle?.bellHelmetParts?.length) return;
    contentGroup.clear();
    clearFallback();
    for (const part of bundle.bellHelmetParts) {
      if (forPedestal && part.isInteriorFace) continue;
      const mesh = new THREE.Mesh(part.geometry, part.material);
      mesh.castShadow = castShadow && part.role !== 'helmet_clear';
      mesh.receiveShadow = part.role !== 'helmet_clear';
      contentGroup.add(mesh);
    }
    activeSourceType = 'standard_bell';
    activeSlotId = 'standard_neutral';
    currentBottomOffsetY = bundle.bellHelmetBottomOffsetY;
    onLayoutChange?.({
      bottomOffsetY: currentBottomOffsetY,
      sourceType: activeSourceType,
      slot: activeSlotId,
    });
  };

  const onBundleReady = (bundle) => {
    if (!isDisposed && bundle) {
      mountStandardBellHelmet(bundle);
    }
  };
  if (detailedHelmet || forPedestal) {
    DRIVER_BUNDLE_LISTENERS.add(onBundleReady);
    if (cachedDriverBundle) {
      mountStandardBellHelmet(cachedDriverBundle);
    } else {
      mountFallbackHelmet();
      loadSharedDriverBundle();
    }
  } else {
    mountFallbackHelmet();
  }

  return {
    group: root,
    setDetailVisible(_showDetails) {},
    update(opts = {}) {
      currentProfile = resolveDriverVisualProfile(opts);
    },
    getProfile() {
      return currentProfile;
    },
    getMetadata() {
      return {
        sourceType: activeSourceType,
        slot: activeSlotId,
        bottomOffsetY: currentBottomOffsetY,
        meshCount: contentGroup.children.length,
        driverId: currentProfile.driverId,
        driverNumber: currentProfile.driverNumber,
        isStandardNeutral: true,
      };
    },
    dispose() {
      isDisposed = true;
      DRIVER_BUNDLE_LISTENERS.delete(onBundleReady);
      contentGroup.clear();
      clearFallback();
    },
  };
}

/**
 * Crea il raccordo scuro interno sotto il casco (sottocasco Nomex + base collare carbonio)
 * visibile SOLO da viste esterne / T-Cam per evitare che il casco sembri sospeso nel vuoto.
 */
function buildHelmetNeckConnector() {
  const group = new THREE.Group();
  group.name = 'F1HelmetNeckConnector';

  const nomexMat = new THREE.MeshStandardMaterial({
    color: 0x0d1016,
    roughness: 0.90,
    metalness: 0.04,
    envMapIntensity: 0.25,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0x151922,
    roughness: 0.44,
    metalness: 0.16,
    envMapIntensity: 0.35,
  });

  // Collo sottocasco scuro immediatamente sotto la calotta (y: 0.56..0.67)
  const neckGeo = new THREE.CylinderGeometry(0.068, 0.088, 0.135, 16);
  const neckMesh = new THREE.Mesh(neckGeo, nomexMat);
  neckMesh.position.set(0, 0.628, 0.036);
  group.add(neckMesh);

  // Raccordo scuro sagomato che chiude l'imboccatura abitacolo sotto il casco (non sporge sulle spalle)
  const collarGeo = new THREE.CylinderGeometry(0.118, 0.136, 0.085, 18);
  collarGeo.scale(1.18, 1.0, 0.92);
  const collarMesh = new THREE.Mesh(collarGeo, collarMat);
  collarMesh.position.set(0, 0.565, 0.030);
  group.add(collarMesh);

  // Collare HANS compatto scuro incassato dietro il collo
  const hansGeo = new THREE.TorusGeometry(0.098, 0.017, 10, 20, Math.PI * 1.12);
  const hansMesh = new THREE.Mesh(hansGeo, collarMat);
  hansMesh.position.set(0, 0.598, 0.034);
  hansMesh.rotation.set(Math.PI * 0.54, 0, Math.PI * 0.94);
  group.add(hansMesh);

  return {
    group,
    dispose() {
      neckGeo.dispose();
      collarGeo.dispose();
      hansGeo.dispose();
      nomexMat.dispose();
      collarMat.dispose();
    },
  };
}

/**
 * Genera (in cache) texture PBR ad alta definizione (512×512) per i guanti F1 del giocatore:
 * - Albedo (`map`): trama fine Nomex opaca nel colore livrea scuderia, grafiche FIA opache a contrasto,
 *   cuciture esterne in rilievo, ombreggiatura pieghe polso/incavo pollice e pannello palmo scamosciato.
 * - Bump (`bumpMap`): micro-trama diagonale Nomex + pieghe di flessione reali sul dorso del polso +
 *   cuciture esterne FIA + micro-grip silicone sul palmo.
 * - Roughness (`roughnessMap`): tessuto Nomex ultra-opaco (`0.86-0.92`, zero effetto plastica) e palmo scamosciato (`0.90-0.94`).
 */
function getGloveTextureBundle(livery) {
  if (typeof document === 'undefined') return null;
  const key = livery?.teamKey || `${livery?.gloveBase}|${livery?.stripePrimary}`;
  if (GLOVE_TEXTURE_CACHE.has(key)) return GLOVE_TEXTURE_CACHE.get(key);

  const size = 512;
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = size;
  mapCanvas.height = size;
  const ctx = mapCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (!ctx || !bCtx || !rCtx) return null;

  // 1. Base Nomex opaco colore scuderia
  ctx.fillStyle = livery.gloveBase;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Roughness base tessuto Nomex: ~0.89 (227 / 255) -> zero effetto plastica
  rCtx.fillStyle = 'rgb(228,228,228)';
  rCtx.fillRect(0, 0, size, size);

  // 2. Micro-trama tessile ignifuga Nomex (intreccio fine diagonale + granulometria)
  for (let y = 0; y < size; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.055)';
    ctx.fillRect(0, y, size, 2);
    const bv = y % 8 === 0 ? 136 : 120;
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, size, 2);
  }
  for (let x = 0; x < size; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.042)';
    ctx.fillRect(x, 0, 2, size);
    const bv = x % 8 === 0 ? 134 : 122;
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.48)`;
    bCtx.fillRect(x, 0, 2, size);
  }
  // Micro-variazione organica roughness tessuto (0.86..0.92)
  for (let y = 0; y < size; y += 8) {
    const rv = y % 16 === 0 ? 222 : 235;
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, size, 4);
  }

  // 3. Pannello tecnico secondario sul dorso + zona nocche imbottita (u ~ 0.30..0.70, v ~ 0.42..0.76 -> y ~ 122..298)
  ctx.fillStyle = livery.gloveSecondary;
  ctx.beginPath();
  ctx.moveTo(165, 118);
  ctx.quadraticCurveTo(256, 102, 347, 118);
  ctx.lineTo(360, 250);
  ctx.quadraticCurveTo(256, 272, 152, 250);
  ctx.closePath();
  ctx.fill();

  // Rilievo pannello dorsale su bump & leggero contrasto roughness (0.83)
  bCtx.strokeStyle = '#a8a8a8';
  bCtx.lineWidth = 4;
  bCtx.beginPath();
  ctx.moveTo(165, 118);
  bCtx.moveTo(165, 118);
  bCtx.quadraticCurveTo(256, 102, 347, 118);
  bCtx.lineTo(360, 250);
  bCtx.quadraticCurveTo(256, 272, 152, 250);
  bCtx.closePath();
  bCtx.stroke();
  rCtx.fillStyle = 'rgb(218,218,218)';
  rCtx.fillRect(160, 122, 192, 130);

  // 4. Grafiche dinamiche stile FIA / Puma (ispirate a `mani.mp4`: linee curve pulite su dorso e polsino)
  ctx.strokeStyle = livery.stripePrimary;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(148, 435);
  ctx.bezierCurveTo(175, 340, 188, 260, 224, 172);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(364, 435);
  ctx.bezierCurveTo(337, 340, 324, 260, 288, 172);
  ctx.stroke();

  // Accento grafico secondario su dorso nocche + fascia polsino
  ctx.strokeStyle = livery.stripeSecondary;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(174, 156);
  ctx.quadraticCurveTo(256, 136, 338, 156);
  ctx.stroke();

  // Banda elastica polsino inferiore (v ~ 0.10..0.24 -> y ~ 390..462)
  ctx.fillStyle = livery.gloveSecondary;
  ctx.fillRect(0, 412, size, 52);
  ctx.fillStyle = livery.stripePrimary;
  ctx.fillRect(0, 404, size, 10);
  ctx.fillStyle = livery.stripeSecondary;
  ctx.fillRect(0, 464, size, 6);

  // 5. Pieghe di flessione tessuto morbide sul dorso del polso (ombreggiatura sfumata + bump naturale)
  for (let i = 0; i < 5; i++) {
    const wy = 298 + i * 21;
    const tilt = (i % 2 === 0 ? 1 : -1) * 10;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.13)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(118, wy);
    ctx.quadraticCurveTo(256, wy + tilt, 394, wy - tilt * 0.5);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(120, wy - 5);
    ctx.quadraticCurveTo(256, wy + tilt - 5, 392, wy - tilt * 0.5 - 5);
    ctx.stroke();

    bCtx.strokeStyle = '#5c5c5c';
    bCtx.lineWidth = 7;
    bCtx.beginPath();
    bCtx.moveTo(118, wy);
    bCtx.quadraticCurveTo(256, wy + tilt, 394, wy - tilt * 0.5);
    bCtx.stroke();

    bCtx.strokeStyle = '#a8a8a8';
    bCtx.lineWidth = 5;
    bCtx.beginPath();
    bCtx.moveTo(118, wy - 6);
    bCtx.quadraticCurveTo(256, wy + tilt - 6, 394, wy - tilt * 0.5 - 6);
    bCtx.stroke();
  }

  // Pieghe incavo pollice-indice (u ~ 0.66..0.82 -> x ~ 340..425, y ~ 200..310)
  for (let i = 0; i < 4; i++) {
    const px = 348 + i * 16;
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(px, 210);
    ctx.quadraticCurveTo(px + 10, 260, px - 6, 310);
    ctx.stroke();

    bCtx.strokeStyle = '#525252';
    bCtx.lineWidth = 4;
    bCtx.beginPath();
    bCtx.moveTo(px, 210);
    bCtx.quadraticCurveTo(px + 10, 260, px - 6, 310);
    bCtx.stroke();
  }

  // 6. Pannello palmo scamosciato scuro opaco (bordi U: x < 68 e x > 444, y < 385) con micro-grip
  ctx.fillStyle = livery.palmHex;
  ctx.fillRect(0, 0, 68, 385);
  ctx.fillRect(size - 68, 0, 68, 385);
  rCtx.fillStyle = 'rgb(236,236,236)'; // roughness ~0.925 scamosciato opaco
  rCtx.fillRect(0, 0, 68, 385);
  rCtx.fillRect(size - 68, 0, 68, 385);

  // Micro-punti antiscivolo silicone su palmo
  bCtx.fillStyle = '#a2a2a2';
  for (let y = 16; y < 370; y += 14) {
    for (let x = 10; x < 62; x += 12) {
      bCtx.fillRect(x, y, 4, 4);
      bCtx.fillRect(size - x - 4, y, 4, 4);
    }
  }

  // 7. Cuciture esterne FIA tratteggiate in rilievo (laterali + giunzione palmo/dorso + polsino)
  ctx.strokeStyle = livery.stitchColor;
  ctx.lineWidth = 2.6;
  ctx.setLineDash([8, 6]);
  for (const sxLine of [68, size - 68, 152, 360]) {
    ctx.beginPath();
    ctx.moveTo(sxLine, 18);
    ctx.lineTo(sxLine, 396);
    ctx.stroke();
  }
  for (const syLine of [118, 256, 396, 474]) {
    ctx.beginPath();
    ctx.moveTo(0, syLine);
    ctx.lineTo(size, syLine);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Rilievo cuciture FIA sulla bump map
  bCtx.strokeStyle = '#c4c4c4';
  bCtx.lineWidth = 3;
  bCtx.setLineDash([8, 6]);
  for (const sxLine of [68, size - 68, 152, 360]) {
    bCtx.beginPath();
    ctx.moveTo(sxLine, 18);
    bCtx.lineTo(sxLine, 396);
    bCtx.stroke();
  }
  bCtx.setLineDash([]);

  const maxAniso = assetManager3D.getMaxAnisotropy?.() || 16;

  const mapTex = new THREE.CanvasTexture(mapCanvas);
  mapTex.colorSpace = THREE.SRGBColorSpace;
  mapTex.wrapS = THREE.RepeatWrapping;
  mapTex.wrapT = THREE.ClampToEdgeWrapping;
  mapTex.generateMipmaps = true;
  mapTex.minFilter = THREE.LinearMipmapLinearFilter;
  mapTex.magFilter = THREE.LinearFilter;
  mapTex.anisotropy = maxAniso;
  mapTex.needsUpdate = true;

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.ClampToEdgeWrapping;
  bumpTex.generateMipmaps = true;
  bumpTex.minFilter = THREE.LinearMipmapLinearFilter;
  bumpTex.anisotropy = maxAniso;
  bumpTex.needsUpdate = true;

  const roughTex = new THREE.CanvasTexture(roughCanvas);
  roughTex.wrapS = THREE.RepeatWrapping;
  roughTex.wrapT = THREE.ClampToEdgeWrapping;
  roughTex.generateMipmaps = true;
  roughTex.minFilter = THREE.LinearMipmapLinearFilter;
  roughTex.anisotropy = maxAniso;
  roughTex.needsUpdate = true;

  const bundle = { map: mapTex, bumpMap: bumpTex, roughnessMap: roughTex };
  GLOVE_TEXTURE_CACHE.set(key, bundle);
  return bundle;
}

/**
 * Genera (in cache) texture PBR 512×512 per la manica Nomex della tuta (IK braccio/avambraccio):
 * livrea coordinata alla scuderia, bande longitudinali stile F1, pieghe di compressione al gomito.
 */
function getSleeveTextureBundle(livery) {
  if (typeof document === 'undefined') return null;
  const key = livery?.teamKey || `${livery?.sleeveBase}|${livery?.sleeveStripe}`;
  if (SLEEVE_TEXTURE_CACHE.has(key)) return SLEEVE_TEXTURE_CACHE.get(key);

  const size = 512;
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = size;
  mapCanvas.height = size;
  const ctx = mapCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (!ctx || !bCtx || !rCtx) return null;

  ctx.fillStyle = livery.sleeveBase;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Tessuto Nomex tuta molto opaco (~0.90)
  rCtx.fillStyle = 'rgb(231,231,231)';
  rCtx.fillRect(0, 0, size, size);

  // Trama Nomex fine
  for (let y = 0; y < size; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.048)';
    ctx.fillRect(0, y, size, 2);
    const bv = y % 8 === 0 ? 135 : 121;
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, size, 2);
  }

  // Pannello scuro inferiore interno manica (lato gomito) + banda sportiva longitudinale esterna (come `mani.mp4`)
  ctx.fillStyle = livery.gloveSecondary;
  ctx.fillRect(0, 0, 96, size);
  ctx.fillRect(size - 96, 0, 96, size);

  // Doppia striscia racing esterna lungo avambraccio (u ~ 0.44..0.56)
  ctx.fillStyle = livery.sleeveStripe;
  ctx.fillRect(232, 0, 22, size);
  ctx.fillStyle = livery.stripeSecondary;
  ctx.fillRect(260, 0, 10, size);

  // Cuciture longitudinali manica FIA
  ctx.strokeStyle = livery.stitchColor;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([9, 7]);
  for (const sxLine of [96, size - 96, 226, 276]) {
    ctx.beginPath();
    ctx.moveTo(sxLine, 0);
    ctx.lineTo(sxLine, size);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Pieghe diagonali naturali di tessuto compresso attorno al gomito e polso
  for (let i = 0; i < 10; i++) {
    const wy = 48 + i * 44;
    const wave = (i % 2 === 0 ? 1 : -1) * 18;
    ctx.strokeStyle = 'rgba(0,0,0,0.20)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, wy);
    ctx.quadraticCurveTo(256, wy + wave, size, wy - wave * 0.5);
    ctx.stroke();

    bCtx.strokeStyle = '#565656';
    bCtx.lineWidth = 6;
    bCtx.beginPath();
    bCtx.moveTo(0, wy);
    bCtx.quadraticCurveTo(256, wy + wave, size, wy - wave * 0.5);
    bCtx.stroke();

    bCtx.strokeStyle = '#aeaeae';
    bCtx.lineWidth = 4;
    bCtx.beginPath();
    bCtx.moveTo(0, wy - 6);
    bCtx.quadraticCurveTo(256, wy + wave - 6, size, wy - wave * 0.5 - 6);
    bCtx.stroke();
  }

  const maxAniso = assetManager3D.getMaxAnisotropy?.() || 16;

  const mapTex = new THREE.CanvasTexture(mapCanvas);
  mapTex.colorSpace = THREE.SRGBColorSpace;
  mapTex.wrapS = THREE.RepeatWrapping;
  mapTex.wrapT = THREE.ClampToEdgeWrapping;
  mapTex.generateMipmaps = true;
  mapTex.minFilter = THREE.LinearMipmapLinearFilter;
  mapTex.magFilter = THREE.LinearFilter;
  mapTex.anisotropy = maxAniso;
  mapTex.needsUpdate = true;

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.ClampToEdgeWrapping;
  bumpTex.generateMipmaps = true;
  bumpTex.minFilter = THREE.LinearMipmapLinearFilter;
  bumpTex.anisotropy = maxAniso;
  bumpTex.needsUpdate = true;

  const roughTex = new THREE.CanvasTexture(roughCanvas);
  roughTex.wrapS = THREE.RepeatWrapping;
  roughTex.wrapT = THREE.ClampToEdgeWrapping;
  roughTex.generateMipmaps = true;
  roughTex.minFilter = THREE.LinearMipmapLinearFilter;
  roughTex.anisotropy = maxAniso;
  roughTex.needsUpdate = true;

  const bundle = { map: mapTex, bumpMap: bumpTex, roughnessMap: roughTex };
  SLEEVE_TEXTURE_CACHE.set(key, bundle);
  return bundle;
}

const STUDIO_GLOVE_TEX_CACHE = new Map();
const STUDIO_SLEEVE_TEX_CACHE = new Map();

/**
 * Compone la livrea scuderia (11 team) tramite blending `multiply` direttamente sopra
 * il template AAA 1024×512 dei guanti FIA (`Driver_Gloves`: dorso bianco + palmo scamosciato nero
 * + grip silicone + etichetta FIA 8856-2018), preservando al 100% AO e cuciture da studio.
 */
function getStudioTintedGloveTexture(livery, sourceMap) {
  if (typeof document === 'undefined' || !sourceMap?.image) return null;
  const key = `studio_glove_v3:${livery?.teamKey || livery?.gloveBase}`;
  if (STUDIO_GLOVE_TEX_CACHE.has(key)) return STUDIO_GLOVE_TEX_CACHE.get(key);

  const img = sourceMap.image;
  const w = img.width || 1024;
  const h = img.height || 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. Disegna il template originale da studio normalizzando il bianco base (~1.30x)
  ctx.save();
  ctx.filter = 'brightness(1.30) contrast(1.10)';
  ctx.drawImage(img, 0, 0, w, h);
  ctx.restore();

  // 2. Singolo passaggio multiply pulito nel colore Nomex della scuderia (mantiene il palmo nero scamosciato intatto!)
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = livery.gloveBase;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // 3. Grafiche FIA / Puma nitide stile `mani.mp4` sulla zona dorsale e polsino ben esposta in camera pilota
  const drawDorsalGraphics = (x0, x1) => {
    const cx = (x0 + x1) * 0.5;
    const span = x1 - x0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, h * 0.14, span, h * 0.78);
    ctx.clip();

    // Banda elastica polsino colore accento (allineata esattamente alla cucitura elastica del guanto)
    ctx.globalAlpha = 0.96;
    ctx.fillStyle = livery.stripePrimary;
    ctx.fillRect(x0 + span * 0.02, h * 0.305, span * 0.96, h * 0.044);
    ctx.fillStyle = livery.stripeSecondary;
    ctx.fillRect(x0 + span * 0.03, h * 0.354, span * 0.94, h * 0.022);

    // Grafica curva dinamica bianca/accento su dorso mano + dorsale nocche (stile `mani.mp4`)
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = livery.stripePrimary;
    ctx.lineWidth = Math.max(6, w * 0.0085);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0 + span * 0.08, h * 0.62);
    ctx.quadraticCurveTo(cx, h * 0.46, x1 - span * 0.08, h * 0.62);
    ctx.stroke();

    // Profili longitudinali esterni FIA (visibili lungo entrambi i lati della mano dal POV pilota)
    ctx.lineWidth = Math.max(5, w * 0.0062);
    ctx.beginPath();
    ctx.moveTo(x0 + span * 0.10, h * 0.18);
    ctx.quadraticCurveTo(x0 + span * 0.15, h * 0.48, x0 + span * 0.22, h * 0.78);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x1 - span * 0.10, h * 0.18);
    ctx.quadraticCurveTo(x1 - span * 0.15, h * 0.48, x1 - span * 0.22, h * 0.78);
    ctx.stroke();

    // Sottile accento secondario parallelo
    ctx.strokeStyle = livery.stripeSecondary;
    ctx.lineWidth = Math.max(3, w * 0.0038);
    ctx.beginPath();
    ctx.moveTo(x0 + span * 0.14, h * 0.67);
    ctx.quadraticCurveTo(cx, h * 0.52, x1 - span * 0.14, h * 0.67);
    ctx.stroke();

    // Leggero velo AO (0.20) per integrare pieghe e cuciture senza scurire il bianco
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.20;
    ctx.drawImage(img, 0, 0, w, h);
    ctx.restore();
  };

  drawDorsalGraphics(w * 0.088, w * 0.276);
  drawDorsalGraphics(w * 0.724, w * 0.912);

  // Sottile linea bianca sul profilo superiore del pollice (stile `mani.mp4`)
  ctx.save();
  ctx.strokeStyle = livery.stripePrimary;
  ctx.lineWidth = Math.max(4, w * 0.005);
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(w * 0.295, h * 0.60);
  ctx.quadraticCurveTo(w * 0.34, h * 0.74, w * 0.355, h * 0.90);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w * 0.705, h * 0.60);
  ctx.quadraticCurveTo(w * 0.66, h * 0.74, w * 0.645, h * 0.90);
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = Boolean(sourceMap.flipY);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = assetManager3D.getMaxAnisotropy?.() || 16;
  tex.needsUpdate = true;

  STUDIO_GLOVE_TEX_CACHE.set(key, tex);
  return tex;
}

/**
 * Compone la livrea scuderia (11 team) tramite blending `multiply` direttamente sopra
 * il template AAA 1024×1024 della tuta (`Driver_Suit`: maniche bianche con pieghe AO reali
 * e polsino elastico nero a costine), preservando pieghe e normal map da studio.
 */
function getStudioTintedSleeveTexture(livery, sourceMap) {
  if (typeof document === 'undefined' || !sourceMap?.image) return null;
  const key = `studio_sleeve_v3:${livery?.teamKey || livery?.sleeveBase}`;
  if (STUDIO_SLEEVE_TEX_CACHE.has(key)) return STUDIO_SLEEVE_TEX_CACHE.get(key);

  const img = sourceMap.image;
  const w = img.width || 1024;
  const h = img.height || 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. Normalizza il bianco base del template tuta mantenendo le pieghe AO e il polsino nero a costine
  ctx.save();
  ctx.filter = 'brightness(1.30) contrast(1.10)';
  ctx.drawImage(img, 0, 0, w, h);
  ctx.restore();

  // 2. Singolo multiply pulito nel colore tuta scuderia
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = livery.sleeveBase;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // 3. Doppia banda longitudinale racing ben visibile lungo entrambe le maniche (stile `mani.mp4`)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, h * 0.252, w * 0.52, h * 0.262);
  ctx.clip();

  for (const sxFrac of [0.068, 0.148, 0.328, 0.408]) {
    ctx.globalAlpha = 0.94;
    ctx.fillStyle = livery.sleeveStripe;
    ctx.fillRect(w * sxFrac, h * 0.256, w * 0.020, h * 0.252);
    ctx.fillStyle = livery.stripeSecondary;
    ctx.fillRect(w * (sxFrac + 0.023), h * 0.256, w * 0.009, h * 0.252);
  }

  // Leggero velo AO (0.22) sopra le bande per integrare le pieghe del gomito senza scurire il bianco
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 0.22;
  ctx.drawImage(img, 0, 0, w, h);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = Boolean(sourceMap.flipY);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = assetManager3D.getMaxAnisotropy?.() || 16;
  tex.needsUpdate = true;

  STUDIO_SLEEVE_TEX_CACHE.set(key, tex);
  return tex;
}

// Configurazione pose target animate per pollici (pulsanti/selettori) e dita posteriori (palette cambio).
// Le rotazioni sono espresse nel frame locale del guanto (+Z verso il musetto/pulsanti, +Y su, +X sinistra):
// - liftZ = -side * liftAngle solleva il pollice verso i pulsanti superiori
// - pressY = +side * pressAngle preme la punta del pollice in avanti (+Z) sul pulsante
// - paddleY = -side * pullAngle tira indietro (-Z) la paletta del cambio
export const STEERING_HAND_ACTIONS = {
  // Comandi reali del simulatore
  pit_request: {
    hand: 'right',
    type: 'thumb',
    duration: 0.30,
    // Pollice destro sale leggermente dall'incavo e preme il pulsante "P" superiore destro (stile 00:19 mani.mp4)
    baseOffset: [0.008, 0.011, -0.005],
    pressDepthZ: 0.0085,
    liftRad: 0.36,
    pressRad: 0.28,
    midFlexRad: 0.18,
    tipFlexRad: 0.14,
  },
  pit_compound: {
    hand: 'left',
    type: 'thumb',
    duration: 0.30,
    // Pollice sinistro sale e preme il pulsante/selettore mescola superiore sinistro
    baseOffset: [-0.008, 0.010, -0.005],
    pressDepthZ: 0.0085,
    liftRad: 0.34,
    pressRad: 0.28,
    midFlexRad: 0.18,
    tipFlexRad: 0.14,
  },
  gear_up: {
    hand: 'right',
    type: 'paddle',
    duration: 0.16,
    pullAngle: 0.28,
  },
  gear_down: {
    hand: 'left',
    type: 'paddle',
    duration: 0.16,
    pullAngle: 0.28,
  },
  // Hook visivi pronti per futuri comandi (ERS, DRS, Brake Bias, Diff)
  right_thumb_top: {
    hand: 'right',
    type: 'thumb',
    duration: 0.30,
    baseOffset: [0.008, 0.011, -0.005],
    pressDepthZ: 0.0085,
    liftRad: 0.36,
    pressRad: 0.28,
    midFlexRad: 0.18,
    tipFlexRad: 0.14,
  },
  right_thumb_mid: {
    hand: 'right',
    type: 'thumb',
    duration: 0.28,
    baseOffset: [0.007, 0.002, -0.004],
    pressDepthZ: 0.008,
    liftRad: 0.10,
    pressRad: 0.26,
    midFlexRad: 0.14,
    tipFlexRad: 0.12,
  },
  right_rotary: {
    hand: 'right',
    type: 'thumb',
    duration: 0.32,
    baseOffset: [0.006, -0.008, -0.004],
    pressDepthZ: 0.007,
    liftRad: -0.16,
    pressRad: 0.24,
    midFlexRad: 0.20,
    tipFlexRad: 0.14,
  },
  left_thumb_top: {
    hand: 'left',
    type: 'thumb',
    duration: 0.30,
    baseOffset: [-0.008, 0.010, -0.005],
    pressDepthZ: 0.0085,
    liftRad: 0.34,
    pressRad: 0.28,
    midFlexRad: 0.18,
    tipFlexRad: 0.14,
  },
  left_thumb_mid: {
    hand: 'left',
    type: 'thumb',
    duration: 0.28,
    baseOffset: [-0.007, 0.002, -0.004],
    pressDepthZ: 0.008,
    liftRad: 0.10,
    pressRad: 0.26,
    midFlexRad: 0.14,
    tipFlexRad: 0.12,
  },
  left_rotary: {
    hand: 'left',
    type: 'thumb',
    duration: 0.32,
    baseOffset: [-0.006, -0.008, -0.004],
    pressDepthZ: 0.007,
    liftRad: -0.16,
    pressRad: 0.24,
    midFlexRad: 0.20,
    tipFlexRad: 0.14,
  },
};

/**
 * Risolve l'alias pubblico `triggerButtonPress(side, buttonType)` in un `actionId` di `STEERING_HAND_ACTIONS`.
 * @param {'left'|'right'} side
 * @param {string} buttonType
 * @returns {string|null}
 */
export function resolveButtonPressActionId(side, buttonType = 'top') {
  const s = String(side || '').toLowerCase().trim();
  const isLeft = s === 'left' || s === 'l' || s === 'sx' || s === '+1';
  const isRight = s === 'right' || s === 'r' || s === 'dx' || s === '-1';
  if (!isLeft && !isRight) return null;

  const b = String(buttonType || 'top').toLowerCase().trim();
  if (STEERING_HAND_ACTIONS[b]) return b;

  if (b === 'paddle' || b === 'shift' || b === 'gear' || b === 'gear_up' || b === 'gear_down') {
    return isRight ? 'gear_up' : 'gear_down';
  }
  if (b === 'pit' || b === 'pit_request' || b === 'box') {
    return 'pit_request';
  }
  if (b === 'compound' || b === 'pit_compound' || b === 'tyre' || b === 'tire') {
    return 'pit_compound';
  }
  if (b === 'rotary' || b === 'diff' || b === 'bbal' || b === 'brake_bias' || b === 'dial') {
    return isRight ? 'right_rotary' : 'left_rotary';
  }
  if (b === 'mid' || b === 'ers' || b === 'drs' || b === 'overtake' || b === 'deploy') {
    return isRight ? 'right_thumb_mid' : 'left_thumb_mid';
  }
  return isRight ? 'right_thumb_top' : 'left_thumb_top';
}

/**
 * Costruisce una geometria organica loftata continua lungo una serie di sezioni ellittiche
 * (normali morbide continue, zero sfere o spigoli ai giunti).
 */
function buildOrganicLoftedGeometry(sections, radialSegments = 16, capEnds = true) {
  const ringCount = sections.length;
  const cols = radialSegments + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  const tang = new THREE.Vector3();
  const upHint = new THREE.Vector3();
  const uAxis = new THREE.Vector3();
  const vAxis = new THREE.Vector3();
  const pt = new THREE.Vector3();

  for (let i = 0; i < ringCount; i++) {
    const sec = sections[i];
    const center = sec.center;
    if (i === 0) {
      tang.subVectors(sections[1].center, center);
    } else if (i === ringCount - 1) {
      tang.subVectors(center, sections[i - 1].center);
    } else {
      tang.subVectors(sections[i + 1].center, sections[i - 1].center);
    }
    if (tang.lengthSq() < 1e-10) tang.set(0, 0, 1);
    tang.normalize();

    if (sec.up) {
      upHint.copy(sec.up);
    } else {
      upHint.set(0, 1, 0);
    }
    uAxis.copy(upHint).addScaledVector(tang, -upHint.dot(tang));
    if (uAxis.lengthSq() < 1e-6) {
      upHint.set(Math.abs(tang.x) < 0.85 ? 1 : 0, 0, Math.abs(tang.x) < 0.85 ? 0 : 1);
      uAxis.copy(upHint).addScaledVector(tang, -upHint.dot(tang));
    }
    uAxis.normalize();
    vAxis.crossVectors(tang, uAxis).normalize();

    const vCoord = i / Math.max(1, ringCount - 1);
    for (let s = 0; s <= radialSegments; s++) {
      const uFrac = s / radialSegments;
      const ang = uFrac * Math.PI * 2;
      pt.copy(center)
        .addScaledVector(uAxis, Math.cos(ang) * sec.rx)
        .addScaledVector(vAxis, Math.sin(ang) * sec.ry);
      positions.push(pt.x, pt.y, pt.z);
      uvs.push(uFrac, vCoord);
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    const row0 = i * cols;
    const row1 = (i + 1) * cols;
    for (let s = 0; s < radialSegments; s++) {
      const a = row0 + s;
      const b = row0 + s + 1;
      const c = row1 + s + 1;
      const d = row1 + s;
      indices.push(a, d, b, b, d, c);
    }
  }

  if (capEnds && ringCount >= 2) {
    const startCenterIdx = positions.length / 3;
    const s0 = sections[0].center;
    positions.push(s0.x, s0.y, s0.z);
    uvs.push(0.5, 0);
    for (let s = 0; s < radialSegments; s++) {
      indices.push(startCenterIdx, s, s + 1);
    }

    const endCenterIdx = positions.length / 3;
    const se = sections[ringCount - 1].center;
    positions.push(se.x, se.y, se.z);
    uvs.push(0.5, 1);
    const lastRow = (ringCount - 1) * cols;
    for (let s = 0; s < radialSegments; s++) {
      indices.push(endCenterIdx, lastRow + s + 1, lastRow + s);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Crea un helper di controllo osso/pivot che applica delta di rotazione/traslazione
 * espressi nel frame locale del guanto, preservando esattamente la rest-pose dell'armatura Blender.
 */
function createBoneControl(bone, handRoot) {
  if (!bone) return null;
  handRoot.updateMatrixWorld(true);

  const rootWorldQuat = new THREE.Quaternion();
  handRoot.getWorldQuaternion(rootWorldQuat);
  const rootWorldQuatInv = rootWorldQuat.clone().invert();

  const parentWorldQuat = new THREE.Quaternion();
  if (bone.parent) {
    bone.parent.getWorldQuaternion(parentWorldQuat);
  }
  // Rotazione del parent espressa nel frame locale di handRoot
  const parentInHandQuat = rootWorldQuatInv.clone().multiply(parentWorldQuat);
  const parentInHandQuatInv = parentInHandQuat.clone().invert();

  return {
    bone,
    restPos: bone.position.clone(),
    restQuat: bone.quaternion.clone(),
    parentInHandQuat,
    parentInHandQuatInv,
  };
}

// Oggetti temporanei pre-allocati per animazioni ossa (zero allocazioni nel loop 60 FPS)
const _animDeltaEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _animDeltaHandQuat = new THREE.Quaternion();
const _animDeltaParentQuat = new THREE.Quaternion();
const _animOffsetVec = new THREE.Vector3();

function applyBoneHandDelta(ctrl, rx = 0, ry = 0, rz = 0, ox = 0, oy = 0, oz = 0) {
  if (!ctrl?.bone) return;
  _animDeltaEuler.set(rx, ry, rz, 'XYZ');
  _animDeltaHandQuat.setFromEuler(_animDeltaEuler);
  // Q_delta_parent = Q_parent^{-1} * Q_delta_hand * Q_parent
  _animDeltaParentQuat
    .copy(ctrl.parentInHandQuatInv)
    .multiply(_animDeltaHandQuat)
    .multiply(ctrl.parentInHandQuat);
  ctrl.bone.quaternion.copy(_animDeltaParentQuat).multiply(ctrl.restQuat);

  if (ox !== 0 || oy !== 0 || oz !== 0) {
    _animOffsetVec.set(ox, oy, oz).applyQuaternion(ctrl.parentInHandQuatInv);
    ctrl.bone.position.copy(ctrl.restPos).add(_animOffsetVec);
  } else {
    ctrl.bone.position.copy(ctrl.restPos);
  }
}

function resetBoneControl(ctrl) {
  if (!ctrl?.bone) return;
  ctrl.bone.position.copy(ctrl.restPos);
  ctrl.bone.quaternion.copy(ctrl.restQuat);
}

// Posa statica chiusa a ore 9 e 3 per tutte le 5 dita del guanto GLB (rotazioni Euler XYZ nel frame locale mano)
// - Le 4 dita (indice, medio, anulare, mignolo) avvolgono saldamente il retro (+Z -> -side*X -> -Z) delle impugnature
// - I pollici scendono e poggiano in modo naturale sul fronte (-Z) vicino ai rotori superiori senza compenetrazioni
export const STATIC_CLOSED_GRIP_POSE = {
  thumb: {
    base: [0.10, 0.22, 0.62],
    mid: [0.06, 0.14, 0.36],
    tip: [0.08, 0.08, 0.24],
  },
  index: {
    base: [0.28, -0.78, 0.28],
    mid: [0.06, -1.24, 0.16],
    tip: [0.04, -0.90, 0.08],
  },
  middle: {
    base: [0.24, -0.80, 0.20],
    mid: [0.06, -1.26, 0.12],
    tip: [0.04, -0.92, 0.06],
  },
  ring: {
    base: [0.22, -0.82, 0.14],
    mid: [0.06, -1.24, 0.08],
    tip: [0.04, -0.88, 0.04],
  },
  pinky: {
    base: [0.18, -0.82, 0.10],
    mid: [0.05, -1.20, 0.06],
    tip: [0.04, -0.84, 0.04],
  },
};

function applyStaticClosedGripPose(controls, side) {
  if (!controls) return;
  const s = side >= 0 ? 1 : -1;
  const applyFinger = (prefix, spec) => {
    if (!spec) return;
    applyBoneHandDelta(controls[`${prefix}Base`], spec.base[0], s * spec.base[1], s * spec.base[2]);
    applyBoneHandDelta(controls[`${prefix}Mid`], spec.mid[0], s * spec.mid[1], s * spec.mid[2]);
    applyBoneHandDelta(controls[`${prefix}Tip`], spec.tip[0], s * spec.tip[1], s * spec.tip[2]);
  };
  applyFinger('thumb', STATIC_CLOSED_GRIP_POSE.thumb);
  applyFinger('index', STATIC_CLOSED_GRIP_POSE.index);
  applyFinger('middle', STATIC_CLOSED_GRIP_POSE.middle);
  applyFinger('ring', STATIC_CLOSED_GRIP_POSE.ring);
  applyFinger('pinky', STATIC_CLOSED_GRIP_POSE.pinky);
}

/**
 * Ri-binda una tantum al mount lo `SkinnedMesh` di `f1_racing_gloves.glb` estendendo l'armatura
 * a tutte e 5 le dita (pollice, indice, medio, anulare, mignolo × 3 falangi = 15 ossa dita +
 * `WristRoot` + `WristCuff`) con pesi anatomici morbidi calcolati sulla geometria reale della mano
 * aperta, preservando integralmente i pesi originali del polsino `WristCuff` e a costo 0 per frame.
 */
function rebindGloveMeshWithFiveFingers(cloned, side, handRoot, boneByName) {
  const s = side >= 0 ? 1 : -1;
  const findBoneLocal = (name) => {
    if (boneByName.has(name)) return boneByName.get(name);
    const low = name.toLowerCase();
    for (const [k, b] of boneByName.entries()) {
      if (k.toLowerCase().includes(low)) return b;
    }
    return null;
  };

  const wristRoot = findBoneLocal('WristRoot');
  const wristCuff = findBoneLocal('WristCuff');
  if (!wristRoot) return { ownedGeos: [] };

  let skinnedMesh = null;
  cloned.traverse((obj) => {
    if (!skinnedMesh && obj.isSkinnedMesh && obj.geometry?.getAttribute('position')) {
      skinnedMesh = obj;
    }
  });

  // Coordinate anatomiche esatte dei giunti MCP/PIP/DIP (e CMC/MCP/IP pollice) in frame `handRoot`
  const fingerDefs = [
    {
      prefix: 'Thumb',
      label: 0,
      joints: [
        new THREE.Vector3(s * 0.019, 0.025, -0.028),
        new THREE.Vector3(s * 0.008, 0.042, -0.018),
        new THREE.Vector3(s * -0.005, 0.056, -0.011),
        new THREE.Vector3(s * -0.017, 0.068, -0.004),
      ],
    },
    {
      prefix: 'Index',
      label: 1,
      joints: [
        new THREE.Vector3(s * 0.025, 0.028, 0.022),
        new THREE.Vector3(s * 0.019, 0.038, 0.045),
        new THREE.Vector3(s * 0.012, 0.047, 0.066),
        new THREE.Vector3(s * 0.008, 0.054, 0.086),
      ],
    },
    {
      prefix: 'Middle',
      label: 2,
      joints: [
        new THREE.Vector3(s * 0.019, 0.011, 0.024),
        new THREE.Vector3(s * 0.013, 0.021, 0.049),
        new THREE.Vector3(s * 0.008, 0.029, 0.072),
        new THREE.Vector3(s * 0.006, 0.034, 0.094),
      ],
    },
    {
      prefix: 'Ring',
      label: 3,
      joints: [
        new THREE.Vector3(s * 0.015, -0.013, 0.024),
        new THREE.Vector3(s * 0.009, -0.004, 0.048),
        new THREE.Vector3(s * 0.003, 0.005, 0.070),
        new THREE.Vector3(s * 0.000, 0.010, 0.092),
      ],
    },
    {
      prefix: 'Pinky',
      label: 4,
      joints: [
        new THREE.Vector3(s * 0.007, -0.032, 0.022),
        new THREE.Vector3(s * 0.002, -0.025, 0.044),
        new THREE.Vector3(s * 0.000, -0.019, 0.064),
        new THREE.Vector3(s * -0.001, -0.016, 0.084),
      ],
    },
  ];

  // Calcola trasformazione inversa di `WristRoot` in frame locale `handRoot`
  handRoot.updateMatrixWorld(true);
  const handInvMat = handRoot.matrixWorld.clone().invert();
  const wristRootInHand = handInvMat.clone().multiply(wristRoot.matrixWorld);
  const wristRootInHandInv = wristRootInHand.clone().invert();
  const wristRootInHandQuat = new THREE.Quaternion().setFromRotationMatrix(wristRootInHand);
  const wristRootInHandQuatInv = wristRootInHandQuat.clone().invert();

  const skeletonBones = [wristRoot];
  const cuffBoneIndex = wristCuff ? 1 : -1;
  if (wristCuff) skeletonBones.push(wristCuff);

  const ensureBone = (name, parentBone) => {
    let b = findBoneLocal(name);
    if (!b) {
      b = new THREE.Bone();
      b.name = name;
    }
    if (b.parent !== parentBone) {
      b.parent?.remove?.(b);
      parentBone.add(b);
    }
    boneByName.set(name, b);
    return b;
  };

  const chainBoneIndices = new Map();
  for (const def of fingerDefs) {
    const bBase = ensureBone(`${def.prefix}Base`, wristRoot);
    const bMid = ensureBone(`${def.prefix}Mid`, bBase);
    const bTip = ensureBone(`${def.prefix}Tip`, bMid);

    // Posiziona i 3 giunti esattamente sull'asse anatomico della mano aperta con orientamento identità in `handRoot`
    bBase.position.copy(def.joints[0]).applyMatrix4(wristRootInHandInv);
    bBase.quaternion.copy(wristRootInHandQuatInv);
    bBase.scale.set(1, 1, 1);

    bMid.position.subVectors(def.joints[1], def.joints[0]);
    bMid.quaternion.identity();
    bMid.scale.set(1, 1, 1);

    bTip.position.subVectors(def.joints[2], def.joints[1]);
    bTip.quaternion.identity();
    bTip.scale.set(1, 1, 1);

    const idx0 = skeletonBones.length;
    skeletonBones.push(bBase, bMid, bTip);
    chainBoneIndices.set(def.label, [idx0, idx0 + 1, idx0 + 2]);
  }

  handRoot.updateMatrixWorld(true);
  const ownedGeos = [];

  if (!skinnedMesh) {
    return { ownedGeos };
  }

  // Clona la geometria prima di aggiornare `skinIndex` / `skinWeight` per non mutare il template condiviso
  const geo = skinnedMesh.geometry.clone();
  ownedGeos.push(geo);

  const posAttr = geo.getAttribute('position');
  const idxAttr = geo.getIndex();
  const origJointAttr = geo.getAttribute('skinIndex');
  const origWeightAttr = geo.getAttribute('skinWeight');
  const origBones = skinnedMesh.skeleton?.bones || [];
  const origCuffIdx = origBones.findIndex((b) => String(b?.name || '').toLowerCase().includes('wristcuff'));

  const nV = posAttr.count;
  const posArr = posAttr.array;

  // Segmentazione topologica (position-welded) delle 5 dita: zero bleeding tra dita adiacenti!
  const weldMap = new Map();
  const weldId = new Int32Array(nV);
  let nW = 0;
  for (let i = 0; i < nV; i++) {
    const kx = Math.round(posArr[i * 3] * 2000);
    const ky = Math.round(posArr[i * 3 + 1] * 2000);
    const kz = Math.round(posArr[i * 3 + 2] * 2000);
    const key = `${kx},${ky},${kz}`;
    let wid = weldMap.get(key);
    if (wid === undefined) {
      wid = nW++;
      weldMap.set(key, wid);
    }
    weldId[i] = wid;
  }

  const wPos = new Float32Array(nW * 3);
  for (let i = 0; i < nV; i++) {
    const w = weldId[i];
    wPos[w * 3] = posArr[i * 3];
    wPos[w * 3 + 1] = posArr[i * 3 + 1];
    wPos[w * 3 + 2] = posArr[i * 3 + 2];
  }

  const wAdj = Array.from({ length: nW }, () => new Set());
  if (idxAttr) {
    const idxArr = idxAttr.array;
    for (let i = 0; i < idxArr.length; i += 3) {
      const a = weldId[idxArr[i]];
      const b = weldId[idxArr[i + 1]];
      const c = weldId[idxArr[i + 2]];
      wAdj[a].add(b);
      wAdj[a].add(c);
      wAdj[b].add(a);
      wAdj[b].add(c);
      wAdj[c].add(a);
      wAdj[c].add(b);
    }
  } else {
    for (let i = 0; i < nV; i += 3) {
      const a = weldId[i];
      const b = weldId[i + 1];
      const c = weldId[i + 2];
      wAdj[a].add(b);
      wAdj[a].add(c);
      wAdj[b].add(a);
      wAdj[b].add(c);
      wAdj[c].add(a);
      wAdj[c].add(b);
    }
  }

  // -1 = palmo/polsino, 0 = pollice, 1 = indice, 2 = medio, 3 = anulare, 4 = mignolo
  const wLabel = new Int8Array(nW).fill(-1);
  const vis = new Uint8Array(nW);
  const fourComps = [];

  for (let w = 0; w < nW; w++) {
    if (vis[w] || wPos[w * 3 + 2] <= 0.036) continue;
    const queue = [w];
    vis[w] = 1;
    const verts = [];
    let sumY = 0;
    while (queue.length > 0) {
      const u = queue.pop();
      verts.push(u);
      sumY += wPos[u * 3 + 1];
      for (const nb of wAdj[u]) {
        if (!vis[nb] && wPos[nb * 3 + 2] > 0.036) {
          vis[nb] = 1;
          queue.push(nb);
        }
      }
    }
    if (verts.length >= 12) {
      fourComps.push({ verts, avgY: sumY / verts.length });
    }
  }

  fourComps.sort((a, b) => b.avgY - a.avgY);
  for (let fi = 0; fi < Math.min(4, fourComps.length); fi++) {
    for (const u of fourComps[fi].verts) {
      wLabel[u] = fi + 1;
    }
  }

  // Espande morbidamente le 4 dita indietro fino alla linea nocche (z > 0.020)
  let frontier = [];
  for (let w = 0; w < nW; w++) {
    if (wLabel[w] >= 1) frontier.push(w);
  }
  for (let pass = 0; pass < 3; pass++) {
    const next = [];
    for (const u of frontier) {
      const lbl = wLabel[u];
      for (const nb of wAdj[u]) {
        if (wLabel[nb] === -1 && wPos[nb * 3 + 2] > 0.020) {
          wLabel[nb] = lbl;
          next.push(nb);
        }
      }
    }
    frontier = next;
  }

  // Segmenta il pollice (y > 0.035 && z < 0.018) e lo espande verso la base metacarpale
  vis.fill(0);
  for (let w = 0; w < nW; w++) {
    if (vis[w] || wLabel[w] !== -1 || !(wPos[w * 3 + 1] > 0.035 && wPos[w * 3 + 2] < 0.018)) continue;
    const queue = [w];
    vis[w] = 1;
    const verts = [];
    while (queue.length > 0) {
      const u = queue.pop();
      verts.push(u);
      for (const nb of wAdj[u]) {
        if (!vis[nb] && wLabel[nb] === -1 && wPos[nb * 3 + 1] > 0.035 && wPos[nb * 3 + 2] < 0.018) {
          vis[nb] = 1;
          queue.push(nb);
        }
      }
    }
    if (verts.length >= 16) {
      for (const u of verts) wLabel[u] = 0;
    }
  }
  frontier = [];
  for (let w = 0; w < nW; w++) {
    if (wLabel[w] === 0) frontier.push(w);
  }
  for (let pass = 0; pass < 2; pass++) {
    const next = [];
    for (const u of frontier) {
      for (const nb of wAdj[u]) {
        if (
          wLabel[nb] === -1 &&
          wPos[nb * 3 + 1] > 0.022 &&
          wPos[nb * 3 + 2] < 0.014 &&
          wPos[nb * 3 + 2] > -0.045
        ) {
          wLabel[nb] = 0;
          next.push(nb);
        }
      }
    }
    frontier = next;
  }

  const newSkinIndices = new Uint16Array(nV * 4);
  const newSkinWeights = new Float32Array(nV * 4);
  const vTmp = new THREE.Vector3();
  const segDir = new THREE.Vector3();
  const relVec = new THREE.Vector3();
  const fingerMeta = fingerDefs.map((def) => {
    const dir = new THREE.Vector3().subVectors(def.joints[3], def.joints[0]);
    const lenSq = Math.max(1e-6, dir.lengthSq());
    const t1 = new THREE.Vector3().subVectors(def.joints[1], def.joints[0]).dot(dir) / lenSq;
    const t2 = new THREE.Vector3().subVectors(def.joints[2], def.joints[0]).dot(dir) / lenSq;
    return { def, dir, lenSq, t1, t2, bones: chainBoneIndices.get(def.label) };
  });

  for (let i = 0; i < nV; i++) {
    const lbl = wLabel[weldId[i]];
    if (lbl < 0) {
      // Preserva esattamente i pesi originali `WristRoot` / `WristCuff` su palmo, dorso e polsino
      let cuffW = 0;
      if (origJointAttr && origWeightAttr && origCuffIdx >= 0 && cuffBoneIndex >= 0) {
        for (let k = 0; k < 4; k++) {
          if (origJointAttr.getComponent(i, k) === origCuffIdx) {
            cuffW += origWeightAttr.getComponent(i, k);
          }
        }
      }
      cuffW = clamp(cuffW, 0, 1);
      if (cuffW > 1e-4 && cuffBoneIndex >= 0) {
        newSkinIndices[i * 4] = 0;
        newSkinIndices[i * 4 + 1] = cuffBoneIndex;
        newSkinWeights[i * 4] = 1 - cuffW;
        newSkinWeights[i * 4 + 1] = cuffW;
      } else {
        newSkinIndices[i * 4] = 0;
        newSkinWeights[i * 4] = 1;
      }
      continue;
    }

    const fm = fingerMeta[lbl];
    const [b0, b1, b2] = fm.bones;
    vTmp.set(posArr[i * 3], posArr[i * 3 + 1], posArr[i * 3 + 2]);
    relVec.subVectors(vTmp, fm.def.joints[0]);
    segDir.copy(fm.dir);
    const u = relVec.dot(segDir) / fm.lenSq;
    const band = 0.14;
    let jA = 0;
    let jB = 0;
    let wB = 0;
    if (u <= 0) {
      jA = 0;
      jB = b0;
      wB = smoothstep(-0.14, 0.06, u);
    } else if (u < fm.t1 - band * 0.5) {
      jA = 0;
      jB = b0;
      wB = smoothstep(-0.08, 0.10, u);
    } else if (u < fm.t1 + band * 0.5) {
      jA = b0;
      jB = b1;
      wB = smoothstep(fm.t1 - band * 0.5, fm.t1 + band * 0.5, u);
    } else if (u < fm.t2 - band * 0.5) {
      jA = b1;
      jB = b1;
      wB = 0;
    } else if (u < fm.t2 + band * 0.5) {
      jA = b1;
      jB = b2;
      wB = smoothstep(fm.t2 - band * 0.5, fm.t2 + band * 0.5, u);
    } else {
      jA = b2;
      jB = b2;
      wB = 0;
    }
    newSkinIndices[i * 4] = jA;
    newSkinIndices[i * 4 + 1] = jB;
    newSkinWeights[i * 4] = 1 - wB;
    newSkinWeights[i * 4 + 1] = wB;
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(newSkinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(newSkinWeights, 4));
  skinnedMesh.geometry = geo;

  const newSkeleton = new THREE.Skeleton(skeletonBones);
  handRoot.updateMatrixWorld(true);
  skinnedMesh.bind(newSkeleton, skinnedMesh.matrixWorld.clone());
  return { ownedGeos };
}

/**
 * Monta un guanto organico riggato `SkinnedMesh` dal template `.glb` esportato da Blender 5.3,
 * estende il controllo ossa a tutte e 5 le dita (pollice, indice, medio, anulare, mignolo)
 * e applica la posa statica di presa chiusa a ore 9 e 3.
 */
function mountRiggedGloveFromTemplate(template, side, materials, handRoot) {
  const cloned = SkeletonUtils.clone(template);
  cloned.name = side > 0 ? 'F1GloveLeft_RiggedGLB' : 'F1GloveRight_RiggedGLB';
  cloned.position.set(0, 0, 0);
  cloned.rotation.set(0, 0, 0);
  cloned.scale.set(1, 1, 1);

  const boneByName = new Map();
  let skinnedCount = 0;

  cloned.traverse((obj) => {
    if (obj.isBone) {
      boneByName.set(obj.name, obj);
    }
    if (obj.isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      if (obj.isSkinnedMesh) skinnedCount++;

      const assignMat = (srcMat) => {
        const mName = String(srcMat?.name || '').toLowerCase();
        if (mName.includes('palm') || mName.includes('suede')) {
          return materials.palmMat;
        }
        return materials.dorsalMat;
      };

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map(assignMat);
      } else {
        obj.material = assignMat(obj.material);
      }
    }
  });

  handRoot.add(cloned);
  handRoot.updateMatrixWorld(true);

  const { ownedGeos } = rebindGloveMeshWithFiveFingers(cloned, side, handRoot, boneByName);

  const findBone = (baseName) => {
    if (boneByName.has(baseName)) return boneByName.get(baseName);
    const low = baseName.toLowerCase();
    for (const [k, b] of boneByName.entries()) {
      if (k.toLowerCase().includes(low)) return b;
    }
    return null;
  };

  const controls = {
    wristCuff: createBoneControl(findBone('WristCuff'), handRoot),
    thumbBase: createBoneControl(findBone('ThumbBase'), handRoot),
    thumbMid: createBoneControl(findBone('ThumbMid'), handRoot),
    thumbTip: createBoneControl(findBone('ThumbTip'), handRoot),
    indexBase: createBoneControl(findBone('IndexBase'), handRoot),
    indexMid: createBoneControl(findBone('IndexMid'), handRoot),
    indexTip: createBoneControl(findBone('IndexTip'), handRoot),
    middleBase: createBoneControl(findBone('MiddleBase'), handRoot),
    middleMid: createBoneControl(findBone('MiddleMid'), handRoot),
    middleTip: createBoneControl(findBone('MiddleTip'), handRoot),
    ringBase: createBoneControl(findBone('RingBase'), handRoot),
    ringMid: createBoneControl(findBone('RingMid'), handRoot),
    ringTip: createBoneControl(findBone('RingTip'), handRoot),
    pinkyBase: createBoneControl(findBone('PinkyBase'), handRoot),
    pinkyMid: createBoneControl(findBone('PinkyMid'), handRoot),
    pinkyTip: createBoneControl(findBone('PinkyTip'), handRoot),
  };

  // Applica immediatamente la presa statica chiusa su tutte e 5 le dita (ore 9 e 3)
  applyStaticClosedGripPose(controls, side);
  handRoot.updateMatrixWorld(true);

  return {
    visualGroup: cloned,
    isBlenderGlb: true,
    skinnedCount,
    controls,
    cuffRestProxDir: new THREE.Vector3(side * 0.2301, -0.3090, -0.9228).normalize(),
    dispose() {
      handRoot.remove(cloned);
      for (const g of ownedGeos) g.dispose();
    },
  };
}

/**
 * Fallback organico continuo procedurale (senza sfere o box ai giunti) attivo in Node headless
 * o durante il breve caricamento asincrono di `f1_racing_gloves.glb`.
 */
function buildProceduralOrganicGlove(side, materials, handRoot) {
  const sx = side;
  const visualGroup = new THREE.Group();
  visualGroup.name = side > 0 ? 'F1GloveLeft_OrganicFallback' : 'F1GloveRight_OrganicFallback';
  const ownedGeos = [];
  const track = (g) => {
    ownedGeos.push(g);
    return g;
  };

  // 1. Corpo continuo polsino -> polso -> dorso imbottito (loft anatomico morbido)
  const handGeo = track(
    buildOrganicLoftedGeometry(
      [
        { center: new THREE.Vector3(sx * 0.026, -0.046, -0.072), rx: 0.029, ry: 0.031 },
        { center: new THREE.Vector3(sx * 0.024, -0.034, -0.052), rx: 0.028, ry: 0.028 },
        { center: new THREE.Vector3(sx * 0.022, -0.016, -0.024), rx: 0.036, ry: 0.024 },
        { center: new THREE.Vector3(sx * 0.021, 0.0, -0.002), rx: 0.041, ry: 0.022 },
        { center: new THREE.Vector3(sx * 0.019, 0.004, 0.018), rx: 0.038, ry: 0.017 },
      ],
      18,
      true
    )
  );
  const handMesh = new THREE.Mesh(handGeo, materials.dorsalMat);
  handMesh.castShadow = false;
  handMesh.receiveShadow = true;
  visualGroup.add(handMesh);

  // 2. Palmo interno scamosciato aderente al grip
  const palmGeo = track(
    buildOrganicLoftedGeometry(
      [
        { center: new THREE.Vector3(sx * 0.008, -0.014, -0.024), rx: 0.031, ry: 0.014 },
        { center: new THREE.Vector3(-sx * 0.010, -0.007, -0.008), rx: 0.033, ry: 0.012 },
        { center: new THREE.Vector3(-sx * 0.012, -0.006, 0.012), rx: 0.030, ry: 0.011 },
      ],
      14,
      true
    )
  );
  const palmMesh = new THREE.Mesh(palmGeo, materials.palmMat);
  palmMesh.receiveShadow = true;
  visualGroup.add(palmMesh);

  // 3. Pollice continuo loftato articolato a 3 segmenti (curva "C" sull'incavo)
  const thumbBase = new THREE.Group();
  thumbBase.name = 'ThumbBase';
  thumbBase.position.set(sx * 0.012, 0.010, -0.027);
  visualGroup.add(thumbBase);

  const tbGeo = track(
    buildOrganicLoftedGeometry(
      [
        { center: new THREE.Vector3(0, 0, 0), rx: 0.014, ry: 0.014 },
        { center: new THREE.Vector3(-sx * 0.019, 0.014, -0.003), rx: 0.0115, ry: 0.0115 },
      ],
      12,
      true
    )
  );
  thumbBase.add(new THREE.Mesh(tbGeo, materials.dorsalMat));

  const thumbMid = new THREE.Group();
  thumbMid.name = 'ThumbMid';
  thumbMid.position.set(-sx * 0.019, 0.014, -0.003);
  thumbBase.add(thumbMid);

  const tmGeo = track(
    buildOrganicLoftedGeometry(
      [
        { center: new THREE.Vector3(0, 0, 0), rx: 0.0112, ry: 0.0112 },
        { center: new THREE.Vector3(-sx * 0.019, 0.004, 0.005), rx: 0.0098, ry: 0.0098 },
      ],
      12,
      true
    )
  );
  thumbMid.add(new THREE.Mesh(tmGeo, materials.dorsalMat));

  const thumbTip = new THREE.Group();
  thumbTip.name = 'ThumbTip';
  thumbTip.position.set(-sx * 0.019, 0.004, 0.005);
  thumbMid.add(thumbTip);

  const ttGeo = track(
    buildOrganicLoftedGeometry(
      [
        { center: new THREE.Vector3(0, 0, 0), rx: 0.0096, ry: 0.0096 },
        { center: new THREE.Vector3(-sx * 0.020, -0.003, 0.008), rx: 0.0065, ry: 0.0065 },
      ],
      12,
      true
    )
  );
  thumbTip.add(new THREE.Mesh(ttGeo, materials.dorsalMat));

  // 4. Quattro dita organiche continue avvolte dietro l'impugnatura
  const makeWrappedFinger = (name, yb, rb, rz, cx) => {
    const base = new THREE.Group();
    base.name = `${name}Base`;
    base.position.set(sx * 0.021, yb, 0.014);
    visualGroup.add(base);

    const fGeo = track(
      buildOrganicLoftedGeometry(
        [
          { center: new THREE.Vector3(0, 0, 0), rx: rb, ry: rb },
          { center: new THREE.Vector3(-sx * 0.004, 0, rz - 0.014), rx: rb * 0.92, ry: rb * 0.90 },
          { center: new THREE.Vector3(-sx * 0.023, 0, rz - 0.011), rx: rb * 0.84, ry: rb * 0.82 },
          { center: new THREE.Vector3(sx * (cx - 0.021), 0, 0.007), rx: rb * 0.68, ry: rb * 0.66 },
        ],
        12,
        true
      )
    );
    base.add(new THREE.Mesh(fGeo, materials.dorsalMat));
    return base;
  };

  const indexBase = makeWrappedFinger('Index', 0.024, 0.0102, 0.039, -0.019);
  const middleBase = makeWrappedFinger('Middle', 0.006, 0.0106, 0.042, -0.022);
  const ringBase = makeWrappedFinger('Ring', -0.011, 0.0098, 0.040, -0.020);
  const pinkyBase = makeWrappedFinger('Pinky', -0.027, 0.0088, 0.034, -0.015);

  handRoot.add(visualGroup);
  handRoot.updateMatrixWorld(true);

  return {
    visualGroup,
    isBlenderGlb: false,
    skinnedCount: 0,
    controls: {
      wristCuff: null,
      thumbBase: createBoneControl(thumbBase, handRoot),
      thumbMid: createBoneControl(thumbMid, handRoot),
      thumbTip: createBoneControl(thumbTip, handRoot),
      indexBase: createBoneControl(indexBase, handRoot),
      indexMid: null,
      indexTip: null,
      middleBase: createBoneControl(middleBase, handRoot),
      middleMid: null,
      middleTip: null,
      ringBase: createBoneControl(ringBase, handRoot),
      ringMid: null,
      ringTip: null,
      pinkyBase: createBoneControl(pinkyBase, handRoot),
      pinkyMid: null,
      pinkyTip: null,
    },
    dispose() {
      handRoot.remove(visualGroup);
      for (const g of ownedGeos) g.dispose();
    },
  };
}

/**
 * Crea i due guanti F1 organici ancorati 1:1 a `steeringWheelGroup` (esclusivamente per il giocatore)
 * con supporto ibrido `.glb` Blender riggato + fallback organico continuo, 11 livree Nomex PBR,
 * e animazioni fluide pollici (pulsanti/selettori) e dita posteriori (palette cambio).
 */
export function createSteeringWheelHandsAssembly(options = {}) {
  let gripHalfX = clamp(Number(options.gripHalfX) || 0.116, 0.104, 0.132);
  let gripY = Number.isFinite(options.gripY) ? options.gripY : -0.014;
  let gripZ = Number.isFinite(options.gripZ) ? options.gripZ : -0.011;

  const group = new THREE.Group();
  group.name = 'PlayerSteeringWheelHands';

  let currentLivery = resolveTeamGloveLivery(
    options.teamId,
    options.primaryColor || '#dc0000',
    options.wingColor || '#f8fafc'
  );
  const texBundle = getGloveTextureBundle(currentLivery);

  // Materiale tessuto ignifugo Nomex opaco (zero effetto plastica/vinile sotto il sole)
  const dorsalMat = new THREE.MeshStandardMaterial({
    color: texBundle ? 0xffffff : new THREE.Color(currentLivery.gloveBase),
    map: texBundle?.map || null,
    bumpMap: texBundle?.bumpMap || null,
    bumpScale: 0.0026,
    roughnessMap: texBundle?.roughnessMap || null,
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.24,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
  });

  // Materiale palmo scamosciato scuro opaco
  const palmMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(currentLivery.palmHex),
    bumpMap: texBundle?.bumpMap || null,
    bumpScale: 0.0022,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.22,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
  });

  const materials = { dorsalMat, palmMat };

  const leftRoot = new THREE.Group();
  leftRoot.name = 'PlayerLeftRacingHand';
  leftRoot.position.set(gripHalfX, gripY - 0.010, gripZ);

  const rightRoot = new THREE.Group();
  rightRoot.name = 'PlayerRightRacingHand';
  rightRoot.position.set(-gripHalfX, gripY - 0.010, gripZ);

  group.add(leftRoot, rightRoot);

  const leftHand = { root: leftRoot, side: 1, rig: null };
  const rightHand = { root: rightRoot, side: -1, rig: null };
  let activeGloveBundle = cachedGlovesBundle || null;

  const syncGloveMaterial = () => {
    palmMat.color.set(currentLivery.palmHex);
    palmMat.roughness = 0.92;
    palmMat.metalness = 0.0;
    palmMat.envMapIntensity = 0.22;
    palmMat.emissive.setHex(0x000000);
    palmMat.emissiveIntensity = 0.0;

    const studioMap = activeGloveBundle?.gloveSourceMap
      ? getStudioTintedGloveTexture(currentLivery, activeGloveBundle.gloveSourceMap)
      : null;

    if (studioMap) {
      dorsalMat.color.setHex(0xffffff);
      dorsalMat.map = studioMap;
      dorsalMat.emissive.setHex(0x000000);
      dorsalMat.emissiveMap = null;
      dorsalMat.emissiveIntensity = 0.0;
      dorsalMat.normalMap = activeGloveBundle.gloveNormalMap || null;
      if (dorsalMat.normalScale) dorsalMat.normalScale.set(1.30, 1.30);
      dorsalMat.bumpMap = null;
      dorsalMat.roughnessMap = null;
      dorsalMat.roughness = 0.90;
      dorsalMat.metalness = 0.0;
      dorsalMat.envMapIntensity = 0.24;
      dorsalMat.needsUpdate = true;
      return;
    }

    dorsalMat.emissive.setHex(0x000000);
    dorsalMat.emissiveMap = null;
    dorsalMat.emissiveIntensity = 0.0;
    dorsalMat.roughness = 0.90;
    dorsalMat.metalness = 0.0;
    dorsalMat.envMapIntensity = 0.24;

    const nextBundle = getGloveTextureBundle(currentLivery);
    if (nextBundle?.map) {
      dorsalMat.color.setHex(0xffffff);
      dorsalMat.map = nextBundle.map;
      dorsalMat.normalMap = null;
      dorsalMat.bumpMap = nextBundle.bumpMap;
      dorsalMat.roughnessMap = nextBundle.roughnessMap;
      palmMat.bumpMap = nextBundle.bumpMap;
      dorsalMat.needsUpdate = true;
      palmMat.needsUpdate = true;
    } else {
      dorsalMat.color.set(currentLivery.gloveBase);
    }
  };

  const mountHandRig = (handObj, template = null) => {
    handObj.rig?.dispose?.();
    if (template) {
      handObj.rig = mountRiggedGloveFromTemplate(template, handObj.side, materials, handObj.root);
    } else {
      handObj.rig = buildProceduralOrganicGlove(handObj.side, materials, handObj.root);
    }
  };

  // Montaggio iniziale: GLB AAA se già in cache, altrimenti fallback organico immediato + hot-swap asincrono
  if (cachedGlovesBundle) {
    syncGloveMaterial();
    mountHandRig(leftHand, cachedGlovesBundle.leftTemplate);
    mountHandRig(rightHand, cachedGlovesBundle.rightTemplate);
  } else {
    mountHandRig(leftHand, null);
    mountHandRig(rightHand, null);
  }

  let disposed = false;
  let lastWristFlexArgs = null;
  let syncWristFlexFn = null;
  const onGlovesLoaded = (bundle) => {
    if (disposed || !bundle) return;
    activeGloveBundle = bundle;
    syncGloveMaterial();
    mountHandRig(leftHand, bundle.leftTemplate);
    mountHandRig(rightHand, bundle.rightTemplate);
    if (lastWristFlexArgs && syncWristFlexFn) {
      syncWristFlexFn(...lastWristFlexArgs);
    }
  };
  GLOVES_BUNDLE_LISTENERS.add(onGlovesLoaded);
  if (!cachedGlovesBundle) {
    loadSharedGlovesBundle();
  }

  // Helper senza allocazioni per mantenere il polsino (`WristCuff`) rigido e ben sagomato attorno
  // alla manopola anche a 90°-100° (micro-adattamento smorzato <= ~12.6°, zero effetto "tubo di gomma")
  const _cuffWheelEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  const _cuffWheelQuatInv = new THREE.Quaternion();
  const _cuffTargetLocal = new THREE.Vector3();
  const _cuffDeltaHandQuat = new THREE.Quaternion();
  const _cuffDeltaParentQuat = new THREE.Quaternion();
  const _cuffIdentityQuat = new THREE.Quaternion();
  const MAX_CUFF_FLEX_RAD = 0.22; // ~12.6° micro-flessibilità rigida sul polsino (pronazione assorbita dall'avambraccio)
  const CUFF_FLEX_COMPLIANCE = 0.32;

  const applyCuffFlexForHand = (handObj, foreDirBody) => {
    const ctrl = handObj.rig?.controls?.wristCuff;
    const restDir = handObj.rig?.cuffRestProxDir;
    if (!ctrl?.bone || !restDir || !foreDirBody) return;
    // Direzione prossimale dell'avambraccio (-foreDirBody) trasformata nel frame locale del volante/mano
    _cuffTargetLocal.copy(foreDirBody).negate().applyQuaternion(_cuffWheelQuatInv);
    if (_cuffTargetLocal.lengthSq() < 1e-6) {
      resetBoneControl(ctrl);
      return;
    }
    _cuffTargetLocal.normalize();
    const dot = clamp(restDir.dot(_cuffTargetLocal), -1, 1);
    const angle = Math.acos(dot);
    if (angle < 1e-4) {
      resetBoneControl(ctrl);
      return;
    }
    _cuffDeltaHandQuat.setFromUnitVectors(restDir, _cuffTargetLocal);
    const dampedAngle = Math.min(MAX_CUFF_FLEX_RAD, angle * CUFF_FLEX_COMPLIANCE);
    const flexFactor = clamp(dampedAngle / angle, 0, 1);
    if (flexFactor < 0.999) {
      _cuffDeltaHandQuat.slerp(_cuffIdentityQuat, 1.0 - flexFactor);
    }
    _cuffDeltaParentQuat
      .copy(ctrl.parentInHandQuatInv)
      .multiply(_cuffDeltaHandQuat)
      .multiply(ctrl.parentInHandQuat);
    ctrl.bone.quaternion.copy(_cuffDeltaParentQuat).multiply(ctrl.restQuat);
  };

  syncWristFlexFn = (leftForeDirBody, rightForeDirBody, wheelRotZ = 0, wheelRotX = 0) => {
    lastWristFlexArgs = [leftForeDirBody, rightForeDirBody, wheelRotZ, wheelRotX];
    _cuffWheelEuler.set(wheelRotX || 0, 0, wheelRotZ || 0, 'XYZ');
    _cuffWheelQuatInv.setFromEuler(_cuffWheelEuler).invert();
    applyCuffFlexForHand(leftHand, leftForeDirBody);
    applyCuffFlexForHand(rightHand, rightForeDirBody);
  };

  return {
    group,
    leftHand,
    rightHand,
    syncWristFlex(leftForeDirBody, rightForeDirBody, wheelRotZ = 0, wheelRotX = 0) {
      syncWristFlexFn(leftForeDirBody, rightForeDirBody, wheelRotZ, wheelRotX);
    },
    getGripMetrics() {
      return { gripHalfX, gripY, gripZ };
    },
    setGripMetrics({ gripHalfX: nextHalfX, gripY: nextY, gripZ: nextZ } = {}) {
      gripHalfX = clamp(Number(nextHalfX) || gripHalfX, 0.104, 0.132);
      gripY = Number.isFinite(nextY) ? nextY : gripY;
      gripZ = Number.isFinite(nextZ) ? nextZ : gripZ;
      leftHand.root.position.set(gripHalfX, gripY - 0.010, gripZ);
      rightHand.root.position.set(-gripHalfX, gripY - 0.010, gripZ);
    },
    updateAppearance(opts = {}) {
      currentLivery = resolveTeamGloveLivery(
        opts.teamId,
        opts.primaryColor || '#dc0000',
        opts.wingColor || '#f8fafc'
      );
      syncGloveMaterial();
    },
    triggerAction(_actionId) {
      // Dita ferme in presa statica sul volante: nessuna animazione di pressione pulsanti o cambiate
      return false;
    },
    triggerButtonPress(_side, _buttonType = 'top') {
      return false;
    },
    update(_dt = 1 / 60) {
      // Presa statica: nessun aggiornamento per-frame sulle falangi (60 FPS stabili, dita sempre salde sul grip)
    },
    getAnimationState() {
      return {
        left: null,
        right: null,
      };
    },
    getMetadata() {
      const leftCtrl = leftHand.rig?.controls || {};
      const rightCtrl = rightHand.rig?.controls || {};
      const mappedFingers = ['thumb', 'index', 'middle', 'ring', 'pinky'].filter(
        (f) => Boolean(leftCtrl[`${f}Base`] && rightCtrl[`${f}Base`])
      );
      return {
        usingBlenderGlb: Boolean(leftHand.rig?.isBlenderGlb && rightHand.rig?.isBlenderGlb),
        staticClosedGrip: true,
        mappedFingers,
        liveryTeamKey: currentLivery.teamKey,
        gripMetrics: { gripHalfX, gripY, gripZ },
        materialMetrics: {
          dorsal: {
            roughness: dorsalMat.roughness,
            metalness: dorsalMat.metalness,
            envMapIntensity: dorsalMat.envMapIntensity,
            emissiveIntensity: dorsalMat.emissiveIntensity,
          },
          palm: {
            roughness: palmMat.roughness,
            metalness: palmMat.metalness,
            envMapIntensity: palmMat.envMapIntensity,
            emissiveIntensity: palmMat.emissiveIntensity,
          },
        },
      };
    },
    dispose() {
      disposed = true;
      GLOVES_BUNDLE_LISTENERS.delete(onGlovesLoaded);
      leftHand.rig?.dispose?.();
      rightHand.rig?.dispose?.();
      dorsalMat.dispose();
      palmMat.dispose();
    },
  };
}

/**
 * Crea una singola manica/braccio continuo `SkinnedMesh` a 5 ossa piatte
 * (`Shoulder -> Elbow -> Forearm1 -> Forearm2 -> Wrist`) per IK analitica a 2 segmenti
 * con distribuzione fluida della pronazione/supinazione fino al polsino del guanto.
 */
function buildSingleIKArmSkinnedMesh(side, sleeveMat) {
  const L1 = DRIVER_COCKPIT_RIG.upperArmLenM;
  const L2 = DRIVER_COCKPIT_RIG.forearmLenM;
  const boneZ = [0, L1, L1 + L2 * 0.32, L1 + L2 * 0.66, L1 + L2];

  // Profilo anatomico continuo tuta F1 (+26% spessore su bicipite/gomito/avambraccio visibile, +12% al polsino dentro il guanto)
  const ringSpecs = [
    // Spalla arrotondata chiusa dentro il pozzetto scuro
    { z: 0.000, rx: 0.050, ry: 0.055 },
    { z: 0.025, rx: 0.063, ry: 0.068 },
    { z: 0.080, rx: 0.064, ry: 0.065 },
    { z: 0.145, rx: 0.060, ry: 0.062 },
    { z: 0.215, rx: 0.055, ry: 0.055 },
    // Gomito con morbida piega tessile
    { z: L1 - 0.022, rx: 0.053, ry: 0.053 },
    { z: L1,         rx: 0.052, ry: 0.053 },
    { z: L1 + 0.024, rx: 0.054, ry: 0.054 },
    // Ventre muscolare avambraccio (+26% pieno fino alla zona polso visibile in cockpit)
    { z: L1 + L2 * 0.22, rx: 0.054, ry: 0.053 },
    { z: L1 + L2 * 0.36, rx: 0.050, ry: 0.049 },
    { z: L1 + L2 * 0.52, rx: 0.0465, ry: 0.0455 },
    { z: L1 + L2 * 0.68, rx: 0.0435, ry: 0.0422 },
    { z: L1 + L2 * 0.84, rx: 0.039, ry: 0.038 },
    // Polsino manica sostenuto che entra dentro il polsino del guanto
    { z: L1 + L2 - 0.010, rx: 0.032, ry: 0.031 },
    { z: L1 + L2 + 0.022, rx: 0.0285, ry: 0.0275 },
  ];

  const radialSegs = 16;
  const cols = radialSegs + 1;
  const ringCount = ringSpecs.length;
  const positions = [];
  const uvs = [];
  const skinIndices = [];
  const skinWeights = [];
  const indices = [];

  const elbowHalfBand = 0.050;
  // Fascia distale rigida del polso: la transizione Forearm2 -> Wrist si chiude prima del polsino
  const wristRigidStart = boneZ[3] + (boneZ[4] - boneZ[3]) * 0.62;
  for (let i = 0; i < ringCount; i++) {
    const spec = ringSpecs[i];
    const z = spec.z;
    const vCoord = clamp(z / (L1 + L2), 0, 1);

    // Pesi skinning anatomici: bicipite rigido fino a L1-5cm, twist distribuito su gomito/avambraccio prossimale, polso rigido
    let b0 = 0;
    let b1 = 0;
    let w1 = 0;
    if (z <= L1 - elbowHalfBand) {
      b0 = 0; b1 = 0; w1 = 0;
    } else if (z < L1) {
      b0 = 0; b1 = 1; w1 = smoothstep(L1 - elbowHalfBand, L1, z);
    } else if (z < L1 + elbowHalfBand) {
      b0 = 1; b1 = 2; w1 = smoothstep(L1, L1 + elbowHalfBand, z);
    } else if (z <= boneZ[2]) {
      b0 = 2; b1 = 2; w1 = 0;
    } else if (z < boneZ[3]) {
      b0 = 2; b1 = 3; w1 = smoothstep(boneZ[2], boneZ[3], z);
    } else if (z < wristRigidStart) {
      b0 = 3; b1 = 4; w1 = smoothstep(boneZ[3], wristRigidStart, z);
    } else {
      b0 = 4; b1 = 4; w1 = 0;
    }
    const w0 = 1.0 - w1;

    for (let s = 0; s <= radialSegs; s++) {
      const uFrac = s / radialSegs;
      const ang = uFrac * Math.PI * 2;
      // +X = lato esterno (+side), +Y = lato dorsale/superiore
      positions.push(Math.cos(ang) * spec.rx, Math.sin(ang) * spec.ry, z);
      uvs.push(uFrac, vCoord);
      skinIndices.push(b0, b1, 0, 0);
      skinWeights.push(w0, w1, 0, 0);
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    const row0 = i * cols;
    const row1 = (i + 1) * cols;
    for (let s = 0; s < radialSegs; s++) {
      const a = row0 + s;
      const b = row0 + s + 1;
      const c = row1 + s + 1;
      const d = row1 + s;
      indices.push(a, d, b, b, d, c);
    }
  }

  // Cap prossimale chiuso (spalla dentro pozzetto)
  const capIdx = positions.length / 3;
  positions.push(0, 0, -0.012);
  uvs.push(0.5, 0);
  skinIndices.push(0, 0, 0, 0);
  skinWeights.push(1, 0, 0, 0);
  for (let s = 0; s < radialSegs; s++) {
    indices.push(capIdx, s, s + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // 5 ossa piatte per posizionamento/orientamento/twist esatto in `bodyGroup` space
  const armGroup = new THREE.Group();
  armGroup.name = side > 0 ? 'PlayerLeftIKArm' : 'PlayerRightIKArm';

  const boneNames = ['Shoulder', 'Elbow', 'Forearm1', 'Forearm2', 'Wrist'];
  const bones = boneNames.map((bn, idx) => {
    const bone = new THREE.Bone();
    bone.name = `${side > 0 ? 'Left' : 'Right'}_${bn}`;
    bone.position.set(0, 0, boneZ[idx]);
    armGroup.add(bone);
    return bone;
  });

  const skeleton = new THREE.Skeleton(bones);
  const skinnedMesh = new THREE.SkinnedMesh(geo, sleeveMat);
  skinnedMesh.name = side > 0 ? 'PlayerLeftIKArmMesh' : 'PlayerRightIKArmMesh';
  skinnedMesh.castShadow = false;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  armGroup.add(skinnedMesh);

  armGroup.updateMatrixWorld(true);
  skinnedMesh.bind(skeleton);

  return {
    side,
    group: armGroup,
    mesh: skinnedMesh,
    geometry: geo,
    bones,
    skeleton,
    lastShoulder: new THREE.Vector3(),
    lastElbow: new THREE.Vector3(),
    lastWrist: new THREE.Vector3(),
    lastForeDir: new THREE.Vector3(0, 0, 1),
    elbowAngleDeg: 100,
    minAdjacentBoneDot: 1.0,
  };
}

// Oggetti temporanei pre-allocati per solver IK 2-segmenti (zero allocazioni per frame!)
const _ikWheelEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _ikWheelQuat = new THREE.Quaternion();
const _ikShoulder = new THREE.Vector3();
const _ikWrist = new THREE.Vector3();
const _ikElbow = new THREE.Vector3();
const _ikDir = new THREE.Vector3();
const _ikPole = new THREE.Vector3();
const _ikBendPerp = new THREE.Vector3();
const _ikUpperDir = new THREE.Vector3();
const _ikForeDir = new THREE.Vector3();
const _ikBisector = new THREE.Vector3();
const _ikHingeN = new THREE.Vector3();
const _ikUpUpper = new THREE.Vector3();
const _ikUpElbow = new THREE.Vector3();
const _ikUpForeBase = new THREE.Vector3();
const _ikUpTwisted = new THREE.Vector3();
const _ikTwistQuat = new THREE.Quaternion();
const _ikRightAxis = new THREE.Vector3();
const _ikOrthoUp = new THREE.Vector3();
const _ikBasisMat = new THREE.Matrix4();
const _ikBoneQuat = new THREE.Quaternion();
const _ikPrevRight = new THREE.Vector3();

function setBoneOrientationFromForwardUp(bone, forwardDir, upHint, restQuat = null, outRightAxis = null) {
  _ikRightAxis.crossVectors(upHint, forwardDir);
  if (_ikRightAxis.lengthSq() < 1e-6) {
    _ikRightAxis.set(0, 1, 0).cross(forwardDir);
    if (_ikRightAxis.lengthSq() < 1e-6) {
      _ikRightAxis.set(1, 0, 0);
    }
  }
  _ikRightAxis.normalize();
  if (outRightAxis) outRightAxis.copy(_ikRightAxis);
  _ikOrthoUp.crossVectors(forwardDir, _ikRightAxis).normalize();
  _ikBasisMat.makeBasis(_ikRightAxis, _ikOrthoUp, forwardDir);
  _ikBoneQuat.setFromRotationMatrix(_ikBasisMat);
  if (restQuat) {
    // Le ossa esportate da Blender glTF hanno asse lungo +Y locale mappato su +Z da restQuat:
    // Q_bone = Q_world * R_rest preserva esattamente orientamento e roll anatomico!
    bone.quaternion.copy(_ikBoneQuat).multiply(restQuat);
  } else {
    bone.quaternion.copy(_ikBoneQuat);
  }
}

/**
 * Monta un braccio/manica scolpito AAA (`F1ArmLeft_Armature` / `F1ArmRight_Armature`) da `f1_racing_gloves.glb`
 * con le 5 ossa piatte IK (`Shoulder`, `Elbow`, `Forearm1`, `Forearm2`, `Wrist`).
 */
function mountRiggedArmFromTemplate(template, side, sleeveMat) {
  const cloned = SkeletonUtils.clone(template);
  cloned.name = side > 0 ? 'PlayerLeftIKArm_AAA' : 'PlayerRightIKArm_AAA';
  cloned.position.set(0, 0, 0);
  cloned.rotation.set(0, 0, 0);
  cloned.scale.set(1, 1, 1);

  const boneByName = new Map();
  const ownedGeos = [];
  cloned.traverse((obj) => {
    if (obj.isBone) {
      boneByName.set(obj.name, obj);
    }
    if (obj.isMesh) {
      obj.material = sleeveMat;
      obj.castShadow = false;
      obj.receiveShadow = true;
      obj.frustumCulled = false;

      // Aumenta lo spessore radiale (+26%) lungo tutto il braccio e l'avambraccio visibile in cockpit,
      // rastremando a 1.12 solo negli ultimi 3 cm dentro il polsino del guanto (maxR 0.0357 < 0.057 cuff)
      const posAttr = obj.geometry?.getAttribute?.('position');
      if (posAttr) {
        const thickenedGeo = obj.geometry.clone();
        ownedGeos.push(thickenedGeo);
        const p = thickenedGeo.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          const z = p.getZ(i);
          const radialMult = 1.26 - 0.14 * smoothstep(0.515, 0.557, z);
          p.setX(i, p.getX(i) * radialMult);
          p.setY(i, p.getY(i) * radialMult);
        }
        p.needsUpdate = true;
        thickenedGeo.computeVertexNormals();
        obj.geometry = thickenedGeo;
      }
    }
  });

  const requiredNames = ['Shoulder', 'Elbow', 'Forearm1', 'Forearm2', 'Wrist'];
  const bones = [];
  for (const req of requiredNames) {
    let found = boneByName.get(req) || null;
    if (!found) {
      const low = req.toLowerCase();
      for (const [k, b] of boneByName.entries()) {
        if (k.toLowerCase().includes(low)) {
          found = b;
          break;
        }
      }
    }
    if (!found) return null;
    bones.push(found);
  }

  const boneRestQuats = bones.map((b) => b.quaternion.clone());

  return {
    side,
    isBlenderGlb: true,
    group: cloned,
    geometry: null,
    bones,
    boneRestQuats,
    lastShoulder: new THREE.Vector3(),
    lastElbow: new THREE.Vector3(),
    lastWrist: new THREE.Vector3(),
    lastForeDir: new THREE.Vector3(0, 0, 1),
    elbowAngleDeg: 100,
    minAdjacentBoneDot: 1.0,
    dispose() {
      cloned.parent?.remove?.(cloned);
      for (const g of ownedGeos) g.dispose();
    },
  };
}

/**
 * Crea l'assembly IK delle due braccia/avambracci del giocatore nel frame fisso della scocca (`bodyGroup`).
 * Usa i bracci/maniche tuta scolpiti AAA da `f1_racing_gloves.glb` (con pieghe 3D reali e normal map 1024×1024)
 * e fallback procedurale continuo `SkinnedMesh` in Node headless, mantenendo `bodyGroup` vuoto/nascosto.
 */
function createIKArmsAssembly(options = {}) {
  const group = new THREE.Group();
  group.name = 'PlayerDriverIKArms';

  const cockpitOffsetY = Number.isFinite(options.cockpitOffsetY) ? options.cockpitOffsetY : 0;
  const cockpitOffsetZ = Number.isFinite(options.cockpitOffsetZ) ? options.cockpitOffsetZ : 0;

  let currentLivery = resolveTeamGloveLivery(
    options.teamId,
    options.primaryColor || '#dc0000',
    options.wingColor || '#f8fafc'
  );
  const sleeveTex = getSleeveTextureBundle(currentLivery);

  const sleeveMat = new THREE.MeshStandardMaterial({
    color: sleeveTex ? 0xffffff : new THREE.Color(currentLivery.sleeveBase),
    map: sleeveTex?.map || null,
    bumpMap: sleeveTex?.bumpMap || null,
    bumpScale: 0.0024,
    roughnessMap: sleeveTex?.roughnessMap || null,
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.24,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
  });

  let activeBundle = cachedGlovesBundle || null;
  let leftArm = null;
  let rightArm = null;
  let lastSyncArgs = null;

  const syncSleeveMaterial = () => {
    const studioMap = activeBundle?.suitSourceMap
      ? getStudioTintedSleeveTexture(currentLivery, activeBundle.suitSourceMap)
      : null;

    if (studioMap) {
      sleeveMat.color.setHex(0xffffff);
      sleeveMat.map = studioMap;
      sleeveMat.emissive.setHex(0x000000);
      sleeveMat.emissiveMap = null;
      sleeveMat.emissiveIntensity = 0.0;
      sleeveMat.normalMap = activeBundle.suitNormalMap || null;
      if (sleeveMat.normalScale) sleeveMat.normalScale.set(1.30, 1.30);
      sleeveMat.bumpMap = null;
      sleeveMat.roughnessMap = null;
      sleeveMat.roughness = 0.90;
      sleeveMat.metalness = 0.0;
      sleeveMat.envMapIntensity = 0.24;
      sleeveMat.needsUpdate = true;
      return;
    }

    sleeveMat.emissive.setHex(0x000000);
    sleeveMat.emissiveMap = null;
    sleeveMat.emissiveIntensity = 0.0;
    sleeveMat.roughness = 0.90;
    sleeveMat.metalness = 0.0;
    sleeveMat.envMapIntensity = 0.24;

    const nextTex = getSleeveTextureBundle(currentLivery);
    if (nextTex?.map) {
      sleeveMat.color.setHex(0xffffff);
      sleeveMat.map = nextTex.map;
      sleeveMat.normalMap = null;
      sleeveMat.bumpMap = nextTex.bumpMap;
      sleeveMat.roughnessMap = nextTex.roughnessMap;
      sleeveMat.needsUpdate = true;
    } else {
      sleeveMat.color.set(currentLivery.sleeveBase);
    }
  };

  const mountArms = (bundle = null) => {
    if (leftArm) {
      group.remove(leftArm.group);
      leftArm.dispose?.();
      leftArm.geometry?.dispose?.();
    }
    if (rightArm) {
      group.remove(rightArm.group);
      rightArm.dispose?.();
      rightArm.geometry?.dispose?.();
    }

    const nextLeft = bundle?.leftArmTemplate
      ? mountRiggedArmFromTemplate(bundle.leftArmTemplate, 1, sleeveMat)
      : null;
    const nextRight = bundle?.rightArmTemplate
      ? mountRiggedArmFromTemplate(bundle.rightArmTemplate, -1, sleeveMat)
      : null;

    leftArm = nextLeft || buildSingleIKArmSkinnedMesh(1, sleeveMat);
    rightArm = nextRight || buildSingleIKArmSkinnedMesh(-1, sleeveMat);
    group.add(leftArm.group, rightArm.group);
  };

  if (cachedGlovesBundle?.leftArmTemplate && cachedGlovesBundle?.rightArmTemplate) {
    syncSleeveMaterial();
    mountArms(cachedGlovesBundle);
  } else {
    mountArms(null);
  }

  const solveSingleArm = (arm, wheelPivot, wheelRotZ, wheelRotX, gripMetrics) => {
    if (!arm) return;
    const s = arm.side;
    const L1 = DRIVER_COCKPIT_RIG.upperArmLenM;
    const L2 = DRIVER_COCKPIT_RIG.forearmLenM;

    // 1. Polso target convertito da locale volante -> coordinate scocca (`bodyGroup`)
    const wx0 = Array.isArray(wheelPivot) ? wheelPivot[0] : 0;
    const wy0 = Array.isArray(wheelPivot) ? wheelPivot[1] : 0.67;
    const wz0 = Array.isArray(wheelPivot) ? wheelPivot[2] : 0.326;

    const gHalfX = clamp(Number(gripMetrics?.gripHalfX) || 0.116, 0.104, 0.132);
    const gY = Number.isFinite(gripMetrics?.gripY) ? gripMetrics.gripY : -0.014;
    const gZ = Number.isFinite(gripMetrics?.gripZ) ? gripMetrics.gripZ : -0.011;

    _ikWheelEuler.set(wheelRotX || 0, 0, wheelRotZ || 0, 'XYZ');
    _ikWheelQuat.setFromEuler(_ikWheelEuler);

    // Punto d'innesto polso centrato esattamente nel polsino rifinito del guanto AAA
    _ikWrist.set(
      s * (gHalfX + DRIVER_COCKPIT_RIG.wristLocalOffsetX),
      gY + DRIVER_COCKPIT_RIG.wristLocalOffsetY,
      gZ + DRIVER_COCKPIT_RIG.wristLocalOffsetZ
    );
    _ikWrist.applyQuaternion(_ikWheelQuat);
    _ikWrist.x += wx0;
    _ikWrist.y += wy0;
    _ikWrist.z += wz0;

    // Flessione dinamica e asimmetrica in base alla sterzata reale:
    // - Braccio esterno alla curva (`pushUp`): spalla protrae dolcemente (+Z) e rientra leggermente (-X),
    //   gomito distende in modo fluido restando sotto il bordo scocca.
    // - Braccio interno alla curva (`pullDown`): spalla/busto asseconda la sterzata e il gomito piega
    //   maggiormente arretrando e scendendo lungo il fianco interno senza urtare la paratia del telaio.
    const neutralWristY = wy0 + gY + DRIVER_COCKPIT_RIG.wristLocalOffsetY;
    const pushUp = clamp((_ikWrist.y - neutralWristY) / 0.19, 0, 1);
    const pullDown = clamp((neutralWristY - _ikWrist.y) / 0.10, 0, 1);

    const adaptiveShoulderZ = clamp(
      wz0 - 0.485 - pushUp * 0.010 + pullDown * 0.050,
      -0.205 + cockpitOffsetZ,
      0.085 + cockpitOffsetZ
    );
    const adaptiveShoulderX = s * (DRIVER_COCKPIT_RIG.shoulderX - pushUp * 0.010 - pullDown * 0.042);
    const adaptiveShoulderY = DRIVER_COCKPIT_RIG.shoulderY + cockpitOffsetY - pullDown * 0.030;
    _ikShoulder.set(adaptiveShoulderX, adaptiveShoulderY, adaptiveShoulderZ);

    // 2. Legge dei coseni IK analitica 2-segmenti (Spalla -> Gomito -> Polso)
    _ikDir.subVectors(_ikWrist, _ikShoulder);
    const rawDist = _ikDir.length();
    const maxReach = L1 + L2 - 0.008;
    const dist = clamp(rawDist, 0.12, maxReach);
    if (rawDist > 1e-6) {
      _ikDir.multiplyScalar(1 / rawDist);
    } else {
      _ikDir.set(0, 0, 1);
    }

    const cosAlpha = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
    const along = L1 * cosAlpha;
    const perpLen = Math.sqrt(Math.max(0, L1 * L1 - along * along));

    // Pole vector dinamico asimmetrico:
    // gomiti raccolti entro X <= 0.195 m (superficie esterna < 0.258 m -> zero collisioni col telaio!)
    _ikPole
      .set(
        s * (0.20 + pushUp * 0.26 - pullDown * 0.06),
        -0.78 - pushUp * 0.52 - pullDown * 0.32,
        -0.30 - pullDown * 0.30 - pushUp * 0.30
      )
      .normalize();
    _ikBendPerp.copy(_ikPole).addScaledVector(_ikDir, -_ikPole.dot(_ikDir));
    if (_ikBendPerp.lengthSq() < 1e-5) {
      _ikBendPerp.set(0, -1, 0);
    } else {
      _ikBendPerp.normalize();
    }

    _ikElbow
      .copy(_ikShoulder)
      .addScaledVector(_ikDir, along)
      .addScaledVector(_ikBendPerp, perpLen);

    // Vincolo morbido del gomito nell'inviluppo interno del cockpit (zero compenetrazione telaio / Halo / specchietti)
    const dynElbowMaxZ = Math.max(DRIVER_COCKPIT_RIG.elbowMaxZ + cockpitOffsetZ, wz0 - 0.075);
    _ikElbow.x = clamp(_ikElbow.x, -DRIVER_COCKPIT_RIG.elbowMaxAbsX, DRIVER_COCKPIT_RIG.elbowMaxAbsX);
    _ikElbow.y = clamp(
      _ikElbow.y,
      DRIVER_COCKPIT_RIG.elbowMinY + cockpitOffsetY,
      DRIVER_COCKPIT_RIG.elbowMaxY + cockpitOffsetY
    );
    _ikElbow.z = clamp(_ikElbow.z, DRIVER_COCKPIT_RIG.elbowMinZ + cockpitOffsetZ, dynElbowMaxZ);

    // 3. Direzioni segmenti e Parallel Transport privo di singolarità (ZERO gimbal lock / ZERO twist 180°!)
    _ikUpperDir.subVectors(_ikElbow, _ikShoulder);
    const upperDist = Math.max(0.06, _ikUpperDir.length());
    _ikUpperDir.multiplyScalar(1 / upperDist);

    _ikForeDir.subVectors(_ikWrist, _ikElbow);
    const foreDist = Math.max(0.06, _ikForeDir.length());
    _ikForeDir.multiplyScalar(1 / foreDist);

    _ikBisector.addVectors(_ikUpperDir, _ikForeDir);
    if (_ikBisector.lengthSq() < 1e-5) {
      _ikBisector.copy(_ikForeDir);
    } else {
      _ikBisector.normalize();
    }

    // Normale asse cerniera del piano IK (sempre unitaria e ortogonale sia al braccio sia all'avambraccio!)
    _ikHingeN.crossVectors(_ikBendPerp, _ikDir);
    if (_ikHingeN.lengthSq() < 1e-6) {
      _ikHingeN.set(1, 0, 0);
    } else {
      _ikHingeN.normalize();
    }

    // Vettori "up" trasportati in parallelo con 0.0° di salto sul gomito
    _ikUpUpper.crossVectors(_ikHingeN, _ikUpperDir).normalize();
    _ikUpElbow.crossVectors(_ikHingeN, _ikBisector).normalize();
    _ikUpForeBase.crossVectors(_ikHingeN, _ikForeDir).normalize();

    const [bShoulder, bElbow, bFore1, bFore2, bWrist] = arm.bones;
    const rq = arm.boneRestQuats || null;
    const isGlb = Boolean(arm.isBlenderGlb);
    // Il mesh braccio scolpito GLB ha lunghezza rest fissa 0.270 m (omero) + 0.265 m (avambraccio)
    const restUpperLen = isGlb ? 0.270 : L1;
    const restForeLen = isGlb ? 0.265 : L2;
    const upperScale = clamp(upperDist / restUpperLen, 0.72, 1.25);
    const foreScale = clamp(foreDist / restForeLen, 0.72, 1.25);
    const setBoneAxialScale = (bone, sc) => {
      if (isGlb) {
        bone.scale.set(1, sc, 1); // Blender bone +Y è l'asse longitudinale del braccio
      } else {
        bone.scale.set(1, 1, sc);
      }
    };

    let minAdjDot = 1.0;

    // Pronazione/supinazione anatomica distribuita prossimalmente verso gomito e avambraccio
    // (solo 10% di delta sul tratto distale Forearm2 -> Wrist: zero torsione a "tubo di gomma" sul polso!)
    const totalTwistRad = clamp((wheelRotZ || 0) * 0.40, -0.72, 0.72);

    // Bone 0: Spalla (bicipite rigido, 0% torsione)
    bShoulder.position.copy(_ikShoulder);
    setBoneOrientationFromForwardUp(bShoulder, _ikUpperDir, _ikUpUpper, rq ? rq[0] : null, _ikPrevRight);
    setBoneAxialScale(bShoulder, upperScale);

    // Bone 1: Gomito (bisettrice pulita nel piano IK + 12% avvio pronazione radio-ulnare prossimale)
    bElbow.position.copy(_ikElbow);
    _ikTwistQuat.setFromAxisAngle(_ikBisector, totalTwistRad * 0.12);
    _ikUpTwisted.copy(_ikUpElbow).applyQuaternion(_ikTwistQuat);
    setBoneOrientationFromForwardUp(bElbow, _ikBisector, _ikUpTwisted, rq ? rq[1] : null);
    minAdjDot = Math.min(minAdjDot, _ikPrevRight.dot(_ikRightAxis));
    _ikPrevRight.copy(_ikRightAxis);
    bElbow.scale.set(1, 1, 1);

    // Bone 2: Avambraccio prossimale (z = L1 + 0.32*L2, 54% twist — zona principale di pronazione)
    bFore1.position.lerpVectors(_ikElbow, _ikWrist, 0.32);
    _ikTwistQuat.setFromAxisAngle(_ikForeDir, totalTwistRad * 0.54);
    _ikUpTwisted.copy(_ikUpForeBase).applyQuaternion(_ikTwistQuat);
    setBoneOrientationFromForwardUp(bFore1, _ikForeDir, _ikUpTwisted, rq ? rq[2] : null);
    minAdjDot = Math.min(minAdjDot, _ikPrevRight.dot(_ikRightAxis));
    _ikPrevRight.copy(_ikRightAxis);
    setBoneAxialScale(bFore1, foreScale);

    // Bone 3: Avambraccio distale (z = L1 + 0.66*L2, 90% twist — torsione quasi completata prima del polso)
    bFore2.position.lerpVectors(_ikElbow, _ikWrist, 0.66);
    _ikTwistQuat.setFromAxisAngle(_ikForeDir, totalTwistRad * 0.90);
    _ikUpTwisted.copy(_ikUpForeBase).applyQuaternion(_ikTwistQuat);
    setBoneOrientationFromForwardUp(bFore2, _ikForeDir, _ikUpTwisted, rq ? rq[3] : null);
    minAdjDot = Math.min(minAdjDot, _ikPrevRight.dot(_ikRightAxis));
    _ikPrevRight.copy(_ikRightAxis);
    setBoneAxialScale(bFore2, foreScale);

    // Bone 4: Polso rigido e sagomato (z = L1 + L2, 100% twist, delta <= 4°, scala 1:1 senza schiacciamenti)
    bWrist.position.copy(_ikWrist);
    _ikTwistQuat.setFromAxisAngle(_ikForeDir, totalTwistRad);
    _ikUpTwisted.copy(_ikUpForeBase).applyQuaternion(_ikTwistQuat);
    setBoneOrientationFromForwardUp(bWrist, _ikForeDir, _ikUpTwisted, rq ? rq[4] : null);
    minAdjDot = Math.min(minAdjDot, _ikPrevRight.dot(_ikRightAxis));
    bWrist.scale.set(1, 1, 1);

    arm.lastShoulder.copy(_ikShoulder);
    arm.lastElbow.copy(_ikElbow);
    arm.lastWrist.copy(_ikWrist);
    arm.lastForeDir.copy(_ikForeDir);
    arm.elbowAngleDeg = Math.round(
      (Math.acos(clamp(-_ikUpperDir.dot(_ikForeDir), -1, 1)) * 180) / Math.PI
    );
    arm.minAdjacentBoneDot = minAdjDot;
  };

  let disposed = false;
  const onBundleLoaded = (bundle) => {
    if (disposed || !bundle?.leftArmTemplate || !bundle?.rightArmTemplate) return;
    activeBundle = bundle;
    syncSleeveMaterial();
    mountArms(bundle);
    if (lastSyncArgs) {
      solveSingleArm(leftArm, ...lastSyncArgs);
      solveSingleArm(rightArm, ...lastSyncArgs);
    }
  };
  GLOVES_BUNDLE_LISTENERS.add(onBundleLoaded);
  if (!cachedGlovesBundle) {
    loadSharedGlovesBundle();
  }

  return {
    group,
    get leftArm() {
      return leftArm;
    },
    get rightArm() {
      return rightArm;
    },
    sync(wheelPivot, wheelRotZ = 0, wheelRotX = 0, gripMetrics = null) {
      lastSyncArgs = [wheelPivot, wheelRotZ, wheelRotX, gripMetrics];
      solveSingleArm(leftArm, wheelPivot, wheelRotZ, wheelRotX, gripMetrics);
      solveSingleArm(rightArm, wheelPivot, wheelRotZ, wheelRotX, gripMetrics);
    },
    updateAppearance(opts = {}) {
      currentLivery = resolveTeamGloveLivery(
        opts.teamId,
        opts.primaryColor || '#dc0000',
        opts.wingColor || '#f8fafc'
      );
      syncSleeveMaterial();
    },
    getTelemetry() {
      return {
        usingSculptedGlbArms: Boolean(leftArm?.isBlenderGlb && rightArm?.isBlenderGlb),
        sleeveMaterial: {
          roughness: sleeveMat.roughness,
          metalness: sleeveMat.metalness,
          envMapIntensity: sleeveMat.envMapIntensity,
          emissiveIntensity: sleeveMat.emissiveIntensity,
        },
        left: {
          shoulder: leftArm.lastShoulder.toArray(),
          elbow: leftArm.lastElbow.toArray(),
          wrist: leftArm.lastWrist.toArray(),
          foreDir: leftArm.lastForeDir.toArray(),
          elbowAngleDeg: leftArm.elbowAngleDeg,
          minAdjacentBoneDot: leftArm.minAdjacentBoneDot,
        },
        right: {
          shoulder: rightArm.lastShoulder.toArray(),
          elbow: rightArm.lastElbow.toArray(),
          wrist: rightArm.lastWrist.toArray(),
          foreDir: rightArm.lastForeDir.toArray(),
          elbowAngleDeg: rightArm.elbowAngleDeg,
          minAdjacentBoneDot: rightArm.minAdjacentBoneDot,
        },
      };
    },
    dispose() {
      disposed = true;
      GLOVES_BUNDLE_LISTENERS.delete(onBundleLoaded);
      leftArm?.dispose?.();
      leftArm?.geometry?.dispose?.();
      rightArm?.dispose?.();
      rightArm?.geometry?.dispose?.();
      sleeveMat.dispose();
    },
  };
}

/**
 * Crea l'assembly animato universale di mani, guanti, polsini e braccia (`f1_racing_gloves.glb`):
 * - Derivato dallo sculpt anatomico `Arm_format1.blend` (40 ossa con doppio ForearmTwist + 5 dita L/R)
 * - Texture PBR 2K/1K baked in Cycles (Albedo + Tangent Normal + ORM AO/Roughness), zero texture procedurali JS
 * - Movimento guidato frame-exact da `THREE.AnimationMixer` su tutta la sterzata `-170° .. +170°`
 * - Ancorato nello spazio non-rotante del pivot volante con micro-calibrazione automatica per tutte le 11 auto.
 */
export function createAnimatedDriverArmsAssembly(initialOptions = {}) {
  const mountGroup = new THREE.Group();
  mountGroup.name = 'F1UniversalAnimatedDriverArms';

  const calibrationGroup = new THREE.Group();
  calibrationGroup.name = 'F1ArmsGripCalibration';
  mountGroup.add(calibrationGroup);

  let rigRoot = null;
  let mixer = null;
  let steerAction = null;
  let steerClip = null;
  let mountedBundle = null;
  let hasDedicatedTeamClip = false;
  let activeClipName = null;
  let maxAnimRad = UNIVERSAL_STEER_ANIM_MAX_RAD;
  let mountedMaterials = [];
  let gloveLMaterials = [];
  let gloveRMaterials = [];
  let sleeveMaterials = [];
  let appliedLiveryTeamId = null;
  let liveryRequestSeq = 0;
  let boneMap = new Map();
  let skinnedMeshes = [];
  let disposed = false;

  const normalizeTeamClipKey = (tid) =>
    String(tid || '')
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');

  let currentTeamId = normalizeTeamClipKey(initialOptions.teamId);

  let lastWheelPivot = [0, 0.670, 0.326];
  let lastWheelRotZ = 0;
  let hasEvaluatedSteer = false;
  let lastWheelRotX = 0;
  let lastCalibration = { scaleXY: 1.0, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.0, pitchDeltaX: 0.0 };
  let customCalibration = null;
  let lastGripMetrics = {
    gripHalfX: clamp(Number(initialOptions.steeringGripHalfX) || REF_WHEEL_GRIP_HALF_X, 0.100, 0.168),
    gripY: Number.isFinite(initialOptions.steeringGripY) ? initialOptions.steeringGripY : REF_WHEEL_GRIP_Y,
    gripZ: Number.isFinite(initialOptions.steeringGripZ) ? initialOptions.steeringGripZ : REF_WHEEL_GRIP_Z,
    wheelPitchRad: Number.isFinite(initialOptions.steeringWheelPitchRad)
      ? initialOptions.steeringWheelPitchRad
      : REF_WHEEL_PITCH_RAD,
  };

  const applyCalibration = (metrics) => {
    if (metrics) {
      const gx = clamp(Number(metrics.gripHalfX) || REF_WHEEL_GRIP_HALF_X, 0.100, 0.168);
      const gy = Number.isFinite(metrics.gripY) ? metrics.gripY : REF_WHEEL_GRIP_Y;
      const gz = Number.isFinite(metrics.gripZ) ? metrics.gripZ : REF_WHEEL_GRIP_Z;
      const wp = Number.isFinite(metrics.wheelPitchRad) ? metrics.wheelPitchRad : REF_WHEEL_PITCH_RAD;
      lastGripMetrics = { gripHalfX: gx, gripY: gy, gripZ: gz, wheelPitchRad: wp };
      if (metrics.customCalibration && typeof metrics.customCalibration === 'object') {
        customCalibration = metrics.customCalibration;
      }
    }

    // Calibrazione esplicita per modelli storici / WEC che riusano le livree guanti 2026
    if (customCalibration) {
      const s = Number.isFinite(customCalibration.scaleXY) ? customCalibration.scaleXY : 1.0;
      const ox = Number.isFinite(customCalibration.offsetX) ? customCalibration.offsetX : 0.0;
      const oy = Number.isFinite(customCalibration.offsetY) ? customCalibration.offsetY : 0.0;
      const oz = Number.isFinite(customCalibration.offsetZ) ? customCalibration.offsetZ : 0.0;
      const px = Number.isFinite(customCalibration.pitchDeltaX) ? customCalibration.pitchDeltaX : 0.0;
      lastCalibration = { scaleXY: s, offsetX: ox, offsetY: oy, offsetZ: oz, pitchDeltaX: px };
      calibrationGroup.scale.set(s, s, 1.0);
      calibrationGroup.position.set(ox, oy, oz);
      calibrationGroup.rotation.set(px, 0, 0);
      return;
    }

    // Quando la scuderia usa la propria clip dedicata (`steer_<teamId>`) calibrata 1:1 in Blender
    // sulla mesh reale di quel volante, NON applichiamo nessuno stretching o offset artificiale!
    if (hasDedicatedTeamClip) {
      lastCalibration = { scaleXY: 1.0, offsetX: 0.0, offsetY: 0.0, offsetZ: 0.0, pitchDeltaX: 0.0 };
      calibrationGroup.scale.set(1.0, 1.0, 1.0);
      calibrationGroup.position.set(0, 0, 0);
      calibrationGroup.rotation.set(0, 0, 0);
      return;
    }

    // Fallback parametrico solo per eventuali scuderie personalizzate prive di clip dedicata
    const scaleXY = clamp(lastGripMetrics.gripHalfX / REF_WHEEL_GRIP_HALF_X, 0.91, 1.08);
    const offsetZ = clamp(lastGripMetrics.gripZ - REF_WHEEL_GRIP_Z, -0.008, 0.008);
    const pitchDeltaX = clamp((lastGripMetrics.wheelPitchRad - REF_WHEEL_PITCH_RAD) * 0.18, -0.0785, 0.0785);
    lastCalibration = { scaleXY, offsetX: 0.0, offsetY: 0.0, offsetZ, pitchDeltaX };

    calibrationGroup.scale.set(scaleXY, scaleXY, 1.0);
    calibrationGroup.position.set(0, 0, offsetZ);
    calibrationGroup.rotation.set(pitchDeltaX, 0, 0);
  };

  const applyTeamLiveryTextures = (teamKey) => {
    const key = normalizeTeamClipKey(teamKey);
    if (!key || !rigRoot || disposed) return;
    if (!KNOWN_GLOVE_LIVERY_TEAMS.has(key)) return;
    const reqId = ++liveryRequestSeq;
    loadTeamGloveLiveryMaps(key).then((maps) => {
      if (disposed || reqId !== liveryRequestSeq || !maps) return;
      if (maps.gloveL) {
        for (const m of gloveLMaterials) {
          m.map = maps.gloveL;
          m.needsUpdate = true;
        }
      }
      if (maps.gloveR) {
        for (const m of gloveRMaterials) {
          m.map = maps.gloveR;
          m.needsUpdate = true;
        }
      }
      if (maps.sleeve) {
        for (const m of sleeveMaterials) {
          m.map = maps.sleeve;
          m.needsUpdate = true;
        }
      }
      appliedLiveryTeamId = key;
    });
  };

  const activateClipForCurrentTeam = () => {
    if (!mountedBundle || !rigRoot) return;
    const dedicated =
      currentTeamId && mountedBundle.steerClipsByTeam instanceof Map
        ? mountedBundle.steerClipsByTeam.get(currentTeamId) || null
        : null;
    const nextClip = dedicated || mountedBundle.steerClip || null;
    hasDedicatedTeamClip = Boolean(dedicated);
    activeClipName = nextClip?.name || null;

    if (nextClip && nextClip !== steerClip) {
      if (mixer) {
        mixer.stopAllAction();
      } else {
        mixer = new THREE.AnimationMixer(rigRoot);
      }
      steerClip = nextClip;
      steerAction = mixer.clipAction(steerClip);
      steerAction.enabled = true;
      steerAction.setEffectiveWeight(1.0);
      steerAction.setLoop(THREE.LoopOnce, 1);
      steerAction.clampWhenFinished = true;
      steerAction.play();
      const initNorm = clamp((lastWheelRotZ + maxAnimRad) / (2 * maxAnimRad), 0, 1);
      mixer.setTime(initNorm * steerClip.duration);
      steerAction.paused = true;
    } else if (nextClip && !steerAction) {
      mixer = mixer || new THREE.AnimationMixer(rigRoot);
      steerClip = nextClip;
      steerAction = mixer.clipAction(steerClip);
      steerAction.enabled = true;
      steerAction.setEffectiveWeight(1.0);
      steerAction.setLoop(THREE.LoopOnce, 1);
      steerAction.clampWhenFinished = true;
      steerAction.play();
      const initNorm = clamp((lastWheelRotZ + maxAnimRad) / (2 * maxAnimRad), 0, 1);
      mixer.setTime(initNorm * steerClip.duration);
      steerAction.paused = true;
    }
    applyCalibration(null);
    applyTeamLiveryTextures(currentTeamId);
  };

  const evaluateSteerPose = (wheelRotZ, force = false) => {
    const nextRotZ = Number.isFinite(wheelRotZ) ? wheelRotZ : 0;
    if (!force && hasEvaluatedSteer && Math.abs(nextRotZ - lastWheelRotZ) < 1e-4) return;
    lastWheelRotZ = nextRotZ;
    if (!mixer || !steerAction || !steerClip || !rigRoot) return;
    hasEvaluatedSteer = true;
    const norm = clamp((lastWheelRotZ + maxAnimRad) / (2 * maxAnimRad), 0, 1);
    const targetTime = norm * steerClip.duration;
    steerAction.paused = false;
    steerAction.enabled = true;
    steerAction.setEffectiveWeight(1.0);
    mixer.setTime(targetTime);
    steerAction.paused = true;
    rigRoot.updateMatrixWorld(true);
  };

  const mountFromBundle = (bundle) => {
    if (disposed || !bundle?.isUnifiedAnimatedRig || !bundle.sceneTemplate) return;

    // Pulizia eventuale istanza precedente
    if (rigRoot) {
      mixer?.stopAllAction?.();
      calibrationGroup.remove(rigRoot);
      for (const m of mountedMaterials) m.dispose?.();
      mountedMaterials = [];
      gloveLMaterials = [];
      gloveRMaterials = [];
      sleeveMaterials = [];
      appliedLiveryTeamId = null;
      boneMap.clear();
      skinnedMeshes = [];
      rigRoot = null;
      mixer = null;
      steerAction = null;
      steerClip = null;
    }

    mountedBundle = bundle;
    rigRoot = SkeletonUtils.clone(bundle.sceneTemplate);
    rigRoot.name = 'F1UniversalDriverArmsRig';

    rigRoot.traverse((obj) => {
      if (obj.isBone) {
        boneMap.set(obj.name, obj);
      }
      if (obj.isMesh || obj.isSkinnedMesh) {
        obj.frustumCulled = false;
        obj.castShadow = false;
        obj.receiveShadow = true;
        if (obj.isSkinnedMesh) {
          skinnedMeshes.push(obj);
        }
        const objNameStr = String(obj.name || '');
        const isGloveMesh = /glove/i.test(objNameStr);
        const isRightSide = /(_r\b|\.r\b|right)/i.test(objNameStr);
        if (obj.material) {
          const cloneOne = (srcMat) => {
            const isGloveMat = isGloveMesh || /glove/i.test(String(srcMat?.name || ''));
            let m;
            if (isGloveMat) {
              // Materiale fisico tessuto per la maglia Nomex 3D stile `guanti belli.jpg` (opaco con sheen morbido!)
              m = new THREE.MeshPhysicalMaterial({
                name: srcMat.name || 'F1Glove_PBR',
                color: srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
                map: srcMat.map || null,
                normalMap: srcMat.normalMap || null,
                normalScale: new THREE.Vector2(1.18, 1.18),
                roughnessMap: srcMat.roughnessMap || null,
                aoMap: srcMat.aoMap || null,
                aoMapIntensity: 0.90,
                roughness: srcMat.roughnessMap ? 1.0 : Math.max(0.90, Number(srcMat.roughness) || 0.92),
                metalness: 0.0,
                envMapIntensity: 0.30,
                sheen: 0.22,
                sheenRoughness: 0.88,
                sheenColor: new THREE.Color(0x9098a4),
                side: THREE.FrontSide,
              });
              if (isRightSide) {
                gloveRMaterials.push(m);
              } else {
                gloveLMaterials.push(m);
              }
            } else {
              m = srcMat.clone();
              m.metalness = 0.0;
              if (m.roughnessMap) {
                m.roughness = 1.0;
              } else {
                m.roughness = Math.max(0.92, Number(m.roughness) || 0.94);
              }
              m.envMapIntensity = 0.26;
              if (m.aoMap) {
                m.aoMapIntensity = 0.85;
              }
              if (m.emissiveIntensity !== undefined) {
                m.emissiveIntensity = 0.0;
              }
              m.side = THREE.FrontSide;
              sleeveMaterials.push(m);
            }
            m.needsUpdate = true;
            mountedMaterials.push(m);
            return m;
          };
          obj.material = Array.isArray(obj.material)
            ? obj.material.map(cloneOne)
            : cloneOne(obj.material);
        }
      }
    });

    calibrationGroup.add(rigRoot);

    maxAnimRad = Number(bundle.maxSteerAnimRad) || UNIVERSAL_STEER_ANIM_MAX_RAD;
    activateClipForCurrentTeam();
    mountGroup.position.set(lastWheelPivot[0], lastWheelPivot[1], lastWheelPivot[2]);
    mountGroup.rotation.set(lastWheelRotX, 0, 0);
    hasEvaluatedSteer = false;
    evaluateSteerPose(lastWheelRotZ, true);
  };

  applyCalibration(lastGripMetrics);

  const onBundleReady = (bundle) => {
    if (!disposed && bundle?.isUnifiedAnimatedRig) {
      mountFromBundle(bundle);
    }
  };
  GLOVES_BUNDLE_LISTENERS.add(onBundleReady);

  if (cachedGlovesBundle?.isUnifiedAnimatedRig) {
    mountFromBundle(cachedGlovesBundle);
  } else {
    loadSharedGlovesBundle();
  }

  return {
    group: mountGroup,
    isReady() {
      return Boolean(rigRoot && steerAction);
    },
    setTeamId(teamId) {
      const next = normalizeTeamClipKey(teamId);
      if (next && next !== currentTeamId) {
        currentTeamId = next;
        activateClipForCurrentTeam();
        evaluateSteerPose(lastWheelRotZ, true);
      }
    },
    setGripMetrics(metrics) {
      if (metrics?.teamId) {
        const next = normalizeTeamClipKey(metrics.teamId);
        if (next && next !== currentTeamId) {
          currentTeamId = next;
          activateClipForCurrentTeam();
        }
      }
      applyCalibration(metrics);
    },
    sync(wheelPivot, wheelRotZ = 0, wheelRotX = 0, gripMetrics = null) {
      if (disposed) return;
      if (Array.isArray(wheelPivot) && wheelPivot.length >= 3) {
        lastWheelPivot = [wheelPivot[0], wheelPivot[1], wheelPivot[2]];
        mountGroup.position.set(wheelPivot[0], wheelPivot[1], wheelPivot[2]);
      }
      lastWheelRotX = Number.isFinite(wheelRotX) ? wheelRotX : 0;
      mountGroup.rotation.set(lastWheelRotX, 0, 0);
      if (gripMetrics) {
        if (gripMetrics.teamId) {
          const next = normalizeTeamClipKey(gripMetrics.teamId);
          if (next && next !== currentTeamId) {
            currentTeamId = next;
            activateClipForCurrentTeam();
          }
        }
        applyCalibration(gripMetrics);
      }
      evaluateSteerPose(wheelRotZ);
    },
    getMetadata() {
      const getBone = (name) => boneMap.get(name) || boneMap.get(name.replace(/\./g, ''));
      const worldPosOf = (name) => {
        const b = getBone(name);
        return b ? b.getWorldPosition(new THREE.Vector3()) : null;
      };
      const computeElbowAngleDeg = (shoulderV, elbowV, wristV) => {
        if (!shoulderV || !elbowV || !wristV) return null;
        const es = shoulderV.clone().sub(elbowV);
        const ew = wristV.clone().sub(elbowV);
        if (es.lengthSq() < 1e-8 || ew.lengthSq() < 1e-8) return null;
        es.normalize();
        ew.normalize();
        return (Math.acos(clamp(es.dot(ew), -1, 1)) * 180) / Math.PI;
      };
      const computeWristBendDeg = (elbowV, wristV, knuckV) => {
        if (!elbowV || !wristV || !knuckV) return null;
        const fa = wristV.clone().sub(elbowV);
        const hd = knuckV.clone().sub(wristV);
        if (fa.lengthSq() < 1e-8 || hd.lengthSq() < 1e-8) return null;
        fa.normalize();
        hd.normalize();
        return (Math.acos(clamp(fa.dot(hd), -1, 1)) * 180) / Math.PI;
      };
      const computeThumbTip = (t2V, t3V) => {
        if (!t2V || !t3V) return null;
        const dir = t3V.clone().sub(t2V);
        if (dir.lengthSq() < 1e-8) return t3V.toArray();
        dir.normalize().multiplyScalar(0.018 * lastCalibration.scaleXY);
        return t3V.clone().add(dir).toArray();
      };

      const shL = worldPosOf('UpperArm.L');
      const shR = worldPosOf('UpperArm.R');
      const elL = worldPosOf('Forearm.L');
      const elR = worldPosOf('Forearm.R');
      const haL = worldPosOf('Hand.L');
      const haR = worldPosOf('Hand.R');
      const m1L = worldPosOf('Middle1.L');
      const m1R = worldPosOf('Middle1.R');
      const t2L = worldPosOf('Thumb2.L');
      const t3L = worldPosOf('Thumb3.L');
      const t2R = worldPosOf('Thumb2.R');
      const t3R = worldPosOf('Thumb3.R');

      return {
        isUnifiedAnimatedRig: true,
        ready: Boolean(rigRoot && steerAction),
        teamId: currentTeamId || null,
        activeClipName,
        hasDedicatedTeamClip,
        appliedLiveryTeamId,
        hasKnownTeamLivery: KNOWN_GLOVE_LIVERY_TEAMS.has(currentTeamId),
        availableTeamClips:
          mountedBundle?.steerClipsByTeam instanceof Map
            ? Array.from(mountedBundle.steerClipsByTeam.keys())
            : [],
        skinnedMeshCount: skinnedMeshes.length,
        boneCount: boneMap.size,
        clipDurationSec: steerClip?.duration || 0,
        maxSteerAnimRad: maxAnimRad,
        lastWheelRotZ,
        calibration: { ...lastCalibration },
        gripMetrics: { ...lastGripMetrics },
        shoulderLWorld: shL ? shL.toArray() : null,
        shoulderRWorld: shR ? shR.toArray() : null,
        elbowLWorld: elL ? elL.toArray() : null,
        elbowRWorld: elR ? elR.toArray() : null,
        elbowAngleDegL: computeElbowAngleDeg(shL, elL, haL),
        elbowAngleDegR: computeElbowAngleDeg(shR, elR, haR),
        wristBendDegL: computeWristBendDeg(elL, haL, m1L),
        wristBendDegR: computeWristBendDeg(elR, haR, m1R),
        handLWorld: haL ? haL.toArray() : null,
        handRWorld: haR ? haR.toArray() : null,
        gripKnuckleLWorld: m1L ? m1L.toArray() : null,
        gripKnuckleRWorld: m1R ? m1R.toArray() : null,
        thumbJointLWorld: t3L ? t3L.toArray() : null,
        thumbJointRWorld: t3R ? t3R.toArray() : null,
        thumbTipLWorld: computeThumbTip(t2L, t3L),
        thumbTipRWorld: computeThumbTip(t2R, t3R),
        materialCount: mountedMaterials.length,
        materials: mountedMaterials.map((m) => ({
          name: m.name,
          roughness: m.roughness,
          metalness: m.metalness,
          envMapIntensity: m.envMapIntensity,
          hasMap: Boolean(m.map),
          hasNormalMap: Boolean(m.normalMap),
          hasRoughnessMap: Boolean(m.roughnessMap),
          hasAoMap: Boolean(m.aoMap),
        })),
      };
    },
    dispose() {
      disposed = true;
      GLOVES_BUNDLE_LISTENERS.delete(onBundleReady);
      mixer?.stopAllAction?.();
      if (rigRoot) {
        calibrationGroup.remove(rigRoot);
      }
      for (const m of mountedMaterials) m.dispose?.();
      mountedMaterials = [];
      gloveLMaterials = [];
      gloveRMaterials = [];
      sleeveMaterials = [];
      appliedLiveryTeamId = null;
      boneMap.clear();
      skinnedMeshes = [];
      rigRoot = null;
      mixer = null;
      steerAction = null;
    },
  };
}

/**
 * Crea l'assembly abitacolo del pilota:
 * - Nessun busto/spalle/gambe (`bodyGroup` vuoto e sempre nascosto in pista).
 * - Casco F1 standard neutro (`headGroup`) + raccordo scuro interno sotto il casco (`neckCollarGroup`)
 *   visibili solo dalle camere esterne / T-Cam e nascosti in `Prima persona`.
 * - Mani, guanti FIA, polsini e braccia Nomex universali derivati da `Arm_format1.blend` (solo vettura giocatore):
 *   rig completo da 40 ossa con texture PBR 2K/1K baked in Cycles e animazione `steer_cycle` (`-170° .. +170°`)
 *   riprodotta frame-exact via `THREE.AnimationMixer`.
 */
export function createCockpitDriverAssembly(initialOptions = {}) {
  const detailedCar = initialOptions.detailedCar !== false;

  const root = new THREE.Group();
  root.name = 'F1CockpitDriverAssembly';

  // Mantenuto come gruppo vuoto nascosto per compatibilità API (corpo pilota rimosso in pista)
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'F1DriverBodyRemoved';
  bodyGroup.visible = false;
  root.add(bodyGroup);

  const cockpitOffsetY = Number.isFinite(initialOptions.cockpitOffsetY) ? initialOptions.cockpitOffsetY : 0;
  const cockpitOffsetZ = Number.isFinite(initialOptions.cockpitOffsetZ) ? initialOptions.cockpitOffsetZ : 0;

  // Raccordo scuro interno sotto il casco (visibile solo in T-Cam / viste esterne)
  const neckConnector = buildHelmetNeckConnector();
  neckConnector.group.position.set(0, cockpitOffsetY, cockpitOffsetZ);
  root.add(neckConnector.group);

  // Gruppo testa/casco standard neutro (calibrato sull'abitacolo della specifica monoposto)
  const headGroup = new THREE.Group();
  headGroup.name = 'F1DriverHead';
  headGroup.position.set(
    DRIVER_COCKPIT_RIG.helmetTargetX,
    DRIVER_COCKPIT_RIG.helmetTargetY + cockpitOffsetY,
    DRIVER_COCKPIT_RIG.helmetTargetZ + cockpitOffsetZ
  );
  root.add(headGroup);

  const helmetAssembly = createDriverHelmetAssembly({
    ...initialOptions,
    detailed: detailedCar,
    forPedestal: false,
  });
  headGroup.add(helmetAssembly.group);

  let currentProfile = resolveDriverVisualProfile(initialOptions);
  let driverVisible = true;
  let isCockpitFirstPerson = false;
  let isLodDetailed = detailedCar;
  let animatedArmsAssembly = null;
  let currentGripMetrics = {
    gripHalfX: clamp(Number(initialOptions.steeringGripHalfX) || REF_WHEEL_GRIP_HALF_X, 0.100, 0.168),
    gripY: Number.isFinite(initialOptions.steeringGripY) ? initialOptions.steeringGripY : REF_WHEEL_GRIP_Y,
    gripZ: Number.isFinite(initialOptions.steeringGripZ) ? initialOptions.steeringGripZ : REF_WHEEL_GRIP_Z,
    wheelPitchRad: Number.isFinite(initialOptions.steeringWheelPitchRad)
      ? initialOptions.steeringWheelPitchRad
      : REF_WHEEL_PITCH_RAD,
  };

  if (detailedCar) {
    animatedArmsAssembly = createAnimatedDriverArmsAssembly({
      teamId: initialOptions.teamId || currentProfile?.teamId || '',
      steeringGripHalfX: currentGripMetrics.gripHalfX,
      steeringGripY: currentGripMetrics.gripY,
      steeringGripZ: currentGripMetrics.gripZ,
      steeringWheelPitchRad: currentGripMetrics.wheelPitchRad,
      customCalibration: initialOptions.handCalibration || null,
    });
    root.add(animatedArmsAssembly.group);
  }

  const syncVisibility = () => {
    root.visible = driverVisible;
    bodyGroup.visible = false;
    if (animatedArmsAssembly) {
      animatedArmsAssembly.group.visible = driverVisible;
    }
    if (!driverVisible) return;
    headGroup.visible = !isCockpitFirstPerson;
    neckConnector.group.visible = !isCockpitFirstPerson;
  };

  syncVisibility();

  return {
    root,
    torsoGroup: bodyGroup,
    neckCollarGroup: neckConnector.group,
    headGroup,
    armsGroup: animatedArmsAssembly ? animatedArmsAssembly.group : null,
    animatedArmsAssembly,
    steeringHandsAssembly: null,
    ikArmsAssembly: null,
    helmetAssembly,
    attachToSteeringWheel(steeringWheelGroup, metrics = null) {
      if (!animatedArmsAssembly || !steeringWheelGroup) return;
      if (metrics) {
        currentGripMetrics = {
          teamId: metrics.teamId || currentGripMetrics.teamId || '',
          gripHalfX: clamp(Number(metrics.gripHalfX) || currentGripMetrics.gripHalfX, 0.106, 0.134),
          gripY: Number.isFinite(metrics.gripY) ? metrics.gripY : currentGripMetrics.gripY,
          gripZ: Number.isFinite(metrics.gripZ) ? metrics.gripZ : currentGripMetrics.gripZ,
          wheelPitchRad: Number.isFinite(metrics.wheelPitchRad)
            ? metrics.wheelPitchRad
            : currentGripMetrics.wheelPitchRad,
          customCalibration: metrics.customCalibration || currentGripMetrics.customCalibration || null,
        };
        animatedArmsAssembly.setGripMetrics(currentGripMetrics);
      }
      animatedArmsAssembly.group.visible = driverVisible;
      animatedArmsAssembly.sync(
        [steeringWheelGroup.position.x, steeringWheelGroup.position.y, steeringWheelGroup.position.z],
        steeringWheelGroup.rotation.z,
        steeringWheelGroup.rotation.x,
        currentGripMetrics
      );
    },
    triggerSteeringAction(_actionId) {
      return false;
    },
    triggerButtonPress(_side, _buttonType = 'top') {
      return false;
    },
    updateAnimations(_dt = 1 / 60) {
      // Animazione guidata frame-exact dall'angolo sterzo in `syncSteering`
    },
    setVisible(visible) {
      driverVisible = Boolean(visible);
      syncVisibility();
    },
    setCockpitView(isCockpit) {
      isCockpitFirstPerson = Boolean(isCockpit);
      syncVisibility();
    },
    setLodDetailed(isClose) {
      isLodDetailed = Boolean(isClose);
      syncVisibility();
    },
    updateAppearance(opts = {}) {
      currentProfile = resolveDriverVisualProfile(opts);
      helmetAssembly.update(opts);
      if (animatedArmsAssembly && opts?.teamId) {
        animatedArmsAssembly.setTeamId(opts.teamId);
      }
    },
    syncSteering(wheelPivot, wheelRotZ = 0, wheelRotX = 0, visualWheelSteer = 0) {
      if (!driverVisible) return;
      // Leggera rotazione del casco verso l'interno curva
      headGroup.rotation.y = clamp(
        visualWheelSteer * 0.42,
        -DRIVER_COCKPIT_RIG.maxHeadYawRad,
        DRIVER_COCKPIT_RIG.maxHeadYawRad
      );
      if (animatedArmsAssembly) {
        animatedArmsAssembly.sync(wheelPivot, wheelRotZ, wheelRotX, currentGripMetrics);
      }
    },
    getMetadata() {
      const armsMeta = animatedArmsAssembly?.getMetadata?.() || null;
      return {
        driverVisible,
        isCockpitFirstPerson,
        isLodDetailed,
        bodyRemoved: true,
        bodyMeshCount: bodyGroup.children.length,
        neckConnectorVisible: neckConnector.group.visible,
        hasPlayerSteeringHands: Boolean(animatedArmsAssembly),
        handsParentName: animatedArmsAssembly?.group?.parent?.name || null,
        handsVisible: Boolean(animatedArmsAssembly?.group?.visible),
        hasAnimatedDriverArms: Boolean(animatedArmsAssembly),
        animatedArmsReady: Boolean(animatedArmsAssembly?.isReady?.()),
        armsDetail: armsMeta,
        hasIKArms: Boolean(animatedArmsAssembly),
        ikArmsVisible: Boolean(animatedArmsAssembly?.group?.visible),
        profile: currentProfile,
        helmet: helmetAssembly.getMetadata(),
        headVisible: headGroup.visible,
      };
    },
    dispose() {
      helmetAssembly.dispose();
      neckConnector.dispose();
      if (animatedArmsAssembly) {
        animatedArmsAssembly.group.parent?.remove?.(animatedArmsAssembly.group);
        animatedArmsAssembly.dispose();
        animatedArmsAssembly = null;
      }
    },
  };
}

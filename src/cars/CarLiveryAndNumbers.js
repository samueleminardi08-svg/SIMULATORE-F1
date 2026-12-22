/**
 * Modulo livree pulite delle 11 scuderie F1 2026 e decal 3D numeri pilota (#1..#87).
 *
 * Funzionalità principali (Step 4 — PIANO A):
 * 1. Profili PBR e palette ufficiali per tutte le 11 scuderie 2026 (finiture gloss/matte/metallic).
 * 2. Soppressione pulita delle decal Ferrari (`sf25_decals`, `sf25_decals2`, `numbers`) quando una
 *    scuderia non-Ferrari utilizza la scocca F1 2026 di fallback.
 * 3. Generatore ad alta risoluzione `CanvasTexture` per i numeri pilota (`#1..#87`) su muso e
 *    pinna/cofano motore (con cache globale per 60 FPS su 22 vetture) + atlante dinamico dedicato
 *    alla Ferrari SF-26 (es. #16 Charles Leclerc e #44 Lewis Hamilton).
 * 4. Estrattore di geometrie decal conformali direttamente dal mesh `numbers` del GLB SF-26/Tyler_Dave
 *    con UV normalizzate `[0..1]`, più fallback universale su ancoraggi bounding-box per qualsiasi
 *    GLB drop-in di terze parti o scocca procedurale.
 */

import * as THREE from 'three';
import { F1_2026_DRIVERS, F1_2026_TEAMS } from '../config/f1_2026_data.js';
import { CLASSIC_TEAMS } from '../config/classic_cars_data.js';

export const FERRARI_SPONSOR_MATERIALS = new Set(['sf25_decals', 'sf25_decals2']);
export const FERRARI_NUMBER_MATERIALS = new Set(['numbers']);

const TEMP_COLOR = new THREE.Color();

export const TEAM_LIVERY_PROFILES = {
  mclaren: {
    id: 'mclaren',
    shortCode: 'MCL',
    wordmark: 'McLAREN',
    primaryColor: '#ff8000',
    secondaryColor: '#181b20',
    wingColor: '#ff8000',
    accentStripeColor: '#111318',
    numberFill: '#0b0e14',
    numberStroke: '#ffffff',
    finNumberFill: '#ffffff',
    finNumberStroke: '#111318',
    roughness: 0.24,
    metalness: 0.16,
    clearcoat: 0.90,
    clearcoatRoughness: 0.09,
    italicSkew: -0.18,
  },
  ferrari: {
    id: 'ferrari',
    shortCode: 'FER',
    wordmark: 'FERRARI',
    primaryColor: '#dc0000',
    secondaryColor: '#111318',
    wingColor: '#f8fafc',
    accentStripeColor: '#facc15',
    numberFill: '#f8fafc',
    numberStroke: '#111318',
    finNumberFill: '#f8fafc',
    finNumberStroke: '#111318',
    roughness: 0.26,
    metalness: 0.14,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    italicSkew: -0.22,
  },
  red_bull: {
    id: 'red_bull',
    shortCode: 'RBR',
    wordmark: 'RED BULL',
    primaryColor: '#1b2b5e',
    secondaryColor: '#dc2626',
    wingColor: '#eab308',
    accentStripeColor: '#ef4444',
    numberFill: '#facc15',
    numberStroke: '#090d1a',
    finNumberFill: '#f8fafc',
    finNumberStroke: '#dc2626',
    roughness: 0.50,
    metalness: 0.12,
    clearcoat: 0.22,
    clearcoatRoughness: 0.42,
    italicSkew: -0.20,
  },
  mercedes: {
    id: 'mercedes',
    shortCode: 'MER',
    wordmark: 'MERCEDES',
    primaryColor: '#9aa7b8',
    secondaryColor: '#0f172a',
    wingColor: '#00d2be',
    accentStripeColor: '#00d2be',
    numberFill: '#00e5cf',
    numberStroke: '#090d16',
    finNumberFill: '#00e5cf',
    finNumberStroke: '#090d16',
    roughness: 0.22,
    metalness: 0.54,
    clearcoat: 0.86,
    clearcoatRoughness: 0.10,
    italicSkew: -0.16,
  },
  aston_martin: {
    id: 'aston_martin',
    shortCode: 'AMR',
    wordmark: 'ASTON MARTIN',
    primaryColor: '#006f62',
    secondaryColor: '#0a2e28',
    wingColor: '#bef264',
    accentStripeColor: '#bef264',
    numberFill: '#bef264',
    numberStroke: '#06201c',
    finNumberFill: '#ffffff',
    finNumberStroke: '#06201c',
    roughness: 0.24,
    metalness: 0.42,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    italicSkew: -0.16,
  },
  williams: {
    id: 'williams',
    shortCode: 'WIL',
    wordmark: 'WILLIAMS',
    primaryColor: '#005aff',
    secondaryColor: '#0f172a',
    wingColor: '#38bdf8',
    accentStripeColor: '#38bdf8',
    numberFill: '#ffffff',
    numberStroke: '#071430',
    finNumberFill: '#ffffff',
    finNumberStroke: '#071430',
    roughness: 0.25,
    metalness: 0.30,
    clearcoat: 0.88,
    clearcoatRoughness: 0.10,
    italicSkew: -0.18,
  },
  alpine: {
    id: 'alpine',
    shortCode: 'ALP',
    wordmark: 'ALPINE',
    primaryColor: '#0090ff',
    secondaryColor: '#1e293b',
    wingColor: '#ec4899',
    accentStripeColor: '#ec4899',
    numberFill: '#ffffff',
    numberStroke: '#0c162b',
    finNumberFill: '#ff66b2',
    finNumberStroke: '#0c162b',
    roughness: 0.26,
    metalness: 0.34,
    clearcoat: 0.86,
    clearcoatRoughness: 0.10,
    italicSkew: -0.20,
  },
  racing_bulls: {
    id: 'racing_bulls',
    shortCode: 'VCARB',
    wordmark: 'RACING BULLS',
    primaryColor: '#2563eb',
    secondaryColor: '#0f172a',
    wingColor: '#f8fafc',
    accentStripeColor: '#ef4444',
    numberFill: '#ffffff',
    numberStroke: '#0b1530',
    finNumberFill: '#ffffff',
    finNumberStroke: '#0b1530',
    roughness: 0.24,
    metalness: 0.28,
    clearcoat: 0.90,
    clearcoatRoughness: 0.08,
    italicSkew: -0.19,
  },
  haas: {
    id: 'haas',
    shortCode: 'HAAS',
    wordmark: 'HAAS',
    primaryColor: '#f1f5f9',
    secondaryColor: '#18181b',
    wingColor: '#dc2626',
    accentStripeColor: '#dc2626',
    numberFill: '#dc2626',
    numberStroke: '#0f172a',
    finNumberFill: '#dc2626',
    finNumberStroke: '#0f172a',
    roughness: 0.26,
    metalness: 0.10,
    clearcoat: 0.85,
    clearcoatRoughness: 0.11,
    italicSkew: -0.17,
  },
  audi: {
    id: 'audi',
    shortCode: 'AUDI',
    wordmark: 'AUDI',
    primaryColor: '#e11d48',
    secondaryColor: '#18181b',
    wingColor: '#cbd5e1',
    accentStripeColor: '#f8fafc',
    numberFill: '#f8fafc',
    numberStroke: '#111318',
    finNumberFill: '#f8fafc',
    finNumberStroke: '#111318',
    roughness: 0.30,
    metalness: 0.40,
    clearcoat: 0.78,
    clearcoatRoughness: 0.14,
    italicSkew: -0.15,
  },
  cadillac: {
    id: 'cadillac',
    shortCode: 'CAD',
    wordmark: 'CADILLAC',
    primaryColor: '#eab308',
    secondaryColor: '#1e293b',
    wingColor: '#f8fafc',
    accentStripeColor: '#0f172a',
    numberFill: '#0f172a',
    numberStroke: '#ffffff',
    finNumberFill: '#ffffff',
    finNumberStroke: '#0f172a',
    roughness: 0.25,
    metalness: 0.44,
    clearcoat: 0.90,
    clearcoatRoughness: 0.09,
    italicSkew: -0.16,
  },
};

function normalizeHex(color, fallback = '#dc0000') {
  if (color === undefined || color === null) return fallback;
  try {
    TEMP_COLOR.set(color);
    return `#${TEMP_COLOR.getHexString()}`;
  } catch {
    return fallback;
  }
}

function getRelativeLuminance(color) {
  try {
    TEMP_COLOR.set(color);
    return 0.2126 * TEMP_COLOR.r + 0.7152 * TEMP_COLOR.g + 0.0722 * TEMP_COLOR.b;
  } catch {
    return 0.3;
  }
}

export function isFerrariRedColor(color) {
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
 * Risolve il `teamId` canonico (uno degli 11 in `F1_2026_TEAMS`) da `teamId` esplicito,
 * numero pilota o colore primario legacy.
 */
export function resolveCanonicalTeamId({ teamId, primaryColor, driverNumber } = {}) {
  if (typeof teamId === 'string') {
    const clean = teamId.trim().toLowerCase();
    if (F1_2026_TEAMS[clean] || CLASSIC_TEAMS[clean]) return clean;
  }

  if (driverNumber !== undefined && driverNumber !== null && String(driverNumber).trim() !== '') {
    const num = Number(driverNumber);
    if (Number.isFinite(num)) {
      const driver = F1_2026_DRIVERS.find((d) => d.number === num);
      if (driver && F1_2026_TEAMS[driver.teamId]) {
        return driver.teamId;
      }
    }
  }

  if (primaryColor !== undefined && primaryColor !== null) {
    const hex = normalizeHex(primaryColor, '');
    if (hex) {
      for (const team of Object.values(F1_2026_TEAMS)) {
        if (normalizeHex(team.primaryColor, '') === hex) {
          return team.id;
        }
      }
      if (isFerrariRedColor(hex)) return 'ferrari';
    }
  }

  return 'ferrari';
}

/**
 * Restituisce il profilo livrea completo per una scuderia F1 2026.
 */
export function getTeamLiveryProfile(teamId, overrides = {}) {
  const canonicalId = resolveCanonicalTeamId({
    teamId,
    primaryColor: overrides.primaryColor,
    driverNumber: overrides.driverNumber,
  });
  const baseTeam = F1_2026_TEAMS[canonicalId] || CLASSIC_TEAMS[canonicalId] || F1_2026_TEAMS.ferrari;
  const profile =
    TEAM_LIVERY_PROFILES[canonicalId] ||
    (CLASSIC_TEAMS[canonicalId] ? {
      primaryColor: CLASSIC_TEAMS[canonicalId].primaryColor,
      secondaryColor: CLASSIC_TEAMS[canonicalId].secondaryColor,
      wingColor: CLASSIC_TEAMS[canonicalId].wingColor,
      roughness: 0.24,
      metalness: 0.14,
      clearcoat: 0.90,
      clearcoatRoughness: 0.08,
    } : TEAM_LIVERY_PROFILES.ferrari);

  return {
    ...profile,
    id: canonicalId,
    name: baseTeam.name,
    primaryColor: overrides.primaryColor ?? baseTeam.primaryColor ?? profile.primaryColor,
    secondaryColor: overrides.secondaryColor ?? baseTeam.secondaryColor ?? profile.secondaryColor,
    wingColor: overrides.wingColor ?? baseTeam.wingColor ?? profile.wingColor,
  };
}

/**
 * Determina se le decal originali Ferrari (`sf25_decals`, `sf25_decals2`, `numbers`)
 * devono essere nascoste sulla scocca base SF-26.
 */
export function shouldHideFerrariFallbackDecals({
  teamId,
  primaryColor,
  isDedicatedTeamModel = false,
} = {}) {
  const canonicalId = resolveCanonicalTeamId({ teamId, primaryColor });
  if (canonicalId === 'ferrari') {
    if (primaryColor !== undefined && primaryColor !== null && !isFerrariRedColor(primaryColor)) {
      return true;
    }
    return false;
  }
  return !isDedicatedTeamModel;
}

/**
 * Formatta e normalizza il numero pilota ufficiale (`#1..#87`, stringa pulita).
 */
export function normalizeDriverNumber(driverNumber, teamId = 'ferrari') {
  if (driverNumber !== undefined && driverNumber !== null && String(driverNumber).trim() !== '') {
    const clean = String(driverNumber).replace(/[^0-9A-Za-z]/g, '').slice(0, 3);
    if (clean) return clean;
  }
  const rep = F1_2026_DRIVERS.find((d) => d.teamId === teamId);
  return rep ? String(rep.number) : '16';
}

export function resolveDriverInfo({ driverNumber, driverName, driverCode, teamId } = {}) {
  const numStr = normalizeDriverNumber(driverNumber, teamId);
  const numVal = Number(numStr);
  const matched = Number.isFinite(numVal)
    ? F1_2026_DRIVERS.find((d) => d.number === numVal)
    : null;
  const cleanCode = String(driverCode || matched?.code || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 3);
  const cleanName = String(driverName || matched?.name || '').trim();
  return {
    number: numStr,
    code: cleanCode,
    name: cleanName,
    driverRecord: matched || null,
  };
}

const NUMBER_DECAL_TEX_CACHE = new Map();
const NUMBER_DECAL_MAT_CACHE = new Map();
const FERRARI_ATLAS_TEX_CACHE = new Map();

function trimCache(map, maxEntries) {
  while (map.size >= maxEntries) {
    const firstKey = map.keys().next().value;
    const item = map.get(firstKey);
    item?.dispose?.();
    map.delete(firstKey);
  }
}

/**
 * Genera (e memorizza in cache) una `CanvasTexture` ad alta risoluzione per il numero pilota
 * (`#1..#87`) applicato su muso (`nose`) o pinna/cofano motore (`fin`).
 * Restituisce `null` in ambiente headless Node senza DOM.
 */
export function getDriverNumberDecalTexture({
  driverNumber,
  driverCode = '',
  teamId = 'ferrari',
  primaryColor,
  wingColor,
  placement = 'nose', // 'nose' | 'fin'
} = {}) {
  if (typeof document === 'undefined') return null;

  const profile = getTeamLiveryProfile(teamId, { primaryColor, wingColor, driverNumber });
  const driver = resolveDriverInfo({ driverNumber, driverCode, teamId: profile.id });
  const effectivePrimaryHex = normalizeHex(primaryColor ?? profile.primaryColor, profile.primaryColor);
  const effectiveWingHex = normalizeHex(wingColor ?? profile.wingColor, profile.wingColor);
  const lum = getRelativeLuminance(effectivePrimaryHex);

  const isFin = placement === 'fin';
  // Se l'utente ha personalizzato la vernice con un colore molto chiaro/scuro, garantisce contrasto elevato
  const isCustomPaint =
    normalizeHex(effectivePrimaryHex) !== normalizeHex(profile.primaryColor);
  let fillHex = isFin ? profile.finNumberFill : profile.numberFill;
  let strokeHex = isFin ? profile.finNumberStroke : profile.numberStroke;
  if (isCustomPaint) {
    fillHex = lum > 0.52 ? '#0b0f18' : '#ffffff';
    strokeHex = lum > 0.52 ? '#ffffff' : '#0b0f18';
  }

  const cacheKey = `${placement}|${profile.id}|${driver.number}|${driver.code}|${fillHex}|${strokeHex}|${effectiveWingHex}`;
  if (NUMBER_DECAL_TEX_CACHE.has(cacheKey)) {
    return NUMBER_DECAL_TEX_CACHE.get(cacheKey);
  }

  const width = 512;
  const height = isFin ? 256 : 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, width, height);

  const digits = driver.number;
  const isSingleDigit = digits.length === 1;

  if (!isFin) {
    // --- DECAL MUSO (512×512) ---
    // Sottile barra superiore col colore ala/accento team
    ctx.save();
    ctx.fillStyle = effectiveWingHex;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.moveTo(96, 54);
    ctx.lineTo(416, 54);
    ctx.lineTo(400, 74);
    ctx.lineTo(80, 74);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Numero ufficiale pilota F1 bold italico ad alto contrasto
    ctx.save();
    ctx.translate(width * 0.5, height * 0.56);
    ctx.transform(1, 0, profile.italicSkew ?? -0.18, 1, 0, 0);
    const fontSize = isSingleDigit ? 316 : digits.length === 2 ? 268 : 204;
    ctx.font = `900 ${fontSize}px "Arial Black", "Impact", "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    // Ombra grafica netta stile F1
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.fillText(digits, 8, 10);

    // Contorno esterno contrastato
    ctx.lineWidth = 22;
    ctx.strokeStyle = strokeHex;
    ctx.strokeText(digits, 0, 0);

    // Riempimento numero principale
    ctx.fillStyle = fillHex;
    ctx.fillText(digits, 0, 0);

    // Sottile accento interno superiore per profondità racing
    ctx.lineWidth = 4;
    ctx.strokeStyle = effectiveWingHex;
    ctx.globalAlpha = 0.65;
    ctx.strokeText(digits, 0, 0);
    ctx.restore();

    // Micro sigla scuderia pulita sotto il numero (es. MCL / RBR / MER)
    ctx.save();
    ctx.font = '800 34px "Segoe UI", "Arial", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = strokeHex;
    ctx.strokeText(profile.shortCode, width * 0.5, height * 0.90);
    ctx.fillStyle = fillHex;
    ctx.fillText(profile.shortCode, width * 0.5, height * 0.90);
    ctx.restore();
  } else {
    // --- DECAL PINNA / COFANO MOTORE (512×256) ---
    // Fascia diagonale dinamica col colore ala del team dietro al numero
    ctx.save();
    ctx.fillStyle = effectiveWingHex;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.moveTo(26, 212);
    ctx.lineTo(486, 212);
    ctx.lineTo(474, 232);
    ctx.lineTo(14, 232);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Numero pilota grande e leggibilissimo di lato (spaziatura calibrata per 1 e 2 cifre)
    ctx.save();
    const hasCode = Boolean(driver.code);
    const numCenterX = hasCode ? (isSingleDigit ? width * 0.36 : width * 0.34) : width * 0.50;
    ctx.translate(numCenterX, height * 0.47);
    ctx.transform(1, 0, profile.italicSkew ?? -0.18, 1, 0, 0);
    const fontSize = isSingleDigit ? 190 : digits.length === 2 ? 152 : 124;
    ctx.font = `900 ${fontSize}px "Arial Black", "Impact", "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.fillText(digits, 6, 8);

    ctx.lineWidth = 15;
    ctx.strokeStyle = strokeHex;
    ctx.strokeText(digits, 0, 0);

    ctx.fillStyle = fillHex;
    ctx.fillText(digits, 0, 0);
    ctx.restore();

    // Codice FIA a 3 lettere (es. NOR, VER, RUS) ben spaziato e con contrasto garantito
    if (hasCode) {
      const codeFillHex =
        effectiveWingHex.toLowerCase() === effectivePrimaryHex.toLowerCase()
          ? fillHex
          : effectiveWingHex;
      ctx.save();
      ctx.translate(width * 0.81, height * 0.48);
      ctx.transform(1, 0, -0.14, 1, 0, 0);
      ctx.font = '900 46px "Arial Black", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 9;
      ctx.strokeStyle = strokeHex;
      ctx.strokeText(driver.code, 0, 0);
      ctx.fillStyle = codeFillHex;
      ctx.fillText(driver.code, 0, 0);
      ctx.restore();
    }
  }

  trimCache(NUMBER_DECAL_TEX_CACHE, 96);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  NUMBER_DECAL_TEX_CACHE.set(cacheKey, tex);
  return tex;
}

/**
 * Genera l'atlante `numbers` 1024×1024 compatibile con la mappatura UV originale del modello
 * Ferrari SF-26 (`flipY = false`) così che anche Charles Leclerc (#16) — o qualsiasi altro numero
 * su Ferrari — abbia il numero esatto su muso, pinna, cruscotto e nome sulle fiancate abitacolo.
 */
export function getFerrariNumbersAtlasTexture({
  driverNumber = '16',
  driverName = 'Charles Leclerc',
  originalNumbersMap = null,
} = {}) {
  if (typeof document === 'undefined') return null;

  const info = resolveDriverInfo({ driverNumber, driverName, teamId: 'ferrari' });
  const numStr = info.number;
  const fullName = (info.name || 'CHARLES LECLERC').toUpperCase();
  const hasOriginalShield = Boolean(originalNumbersMap?.image?.width > 0);
  const cacheKey = `${numStr}|${fullName}|${hasOriginalShield ? 'shield' : 'proc'}`;
  if (FERRARI_ATLAS_TEX_CACHE.has(cacheKey)) {
    return FERRARI_ATLAS_TEX_CACHE.get(cacheKey);
  }

  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);

  // 1. T-Cam colore pilota (in alto a sinistra: nero carbonio per #16 Leclerc, giallo fluorescente per #44 Hamilton)
  const isYellowTCam = numStr === '44';
  ctx.fillStyle = isYellowTCam ? '#e4ff47' : '#161920';
  ctx.fillRect(0, 0, 150, 108);

  // 2. Scudetto Ferrari in alto al centro (copiato fedelmente dall'originale SF-26 quando disponibile)
  if (hasOriginalShield) {
    try {
      const img = originalNumbersMap.image;
      const sx = Math.round(img.width * 0.46);
      const sy = 0;
      const sw = Math.round(img.width * 0.16);
      const sh = Math.round(img.height * 0.16);
      ctx.drawImage(img, sx, sy, sw, sh, 470, 0, 164, 164);
    } catch {
      // ignore cross-origin/headless errors
    }
  }

  // 3. Mini numero sul cruscotto abitacolo (top-right U:[0.74..0.92], Y:[25..165])
  ctx.save();
  ctx.translate(835, 96);
  ctx.transform(1, 0, -0.24, 1, 0, 0);
  ctx.font = '900 108px "Arial Black", "Impact", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e5ece8';
  ctx.fillText(numStr, 0, 0);
  ctx.restore();

  // 4. Nome pilota sui due lati dell'abitacolo (banda Y:[120..300], metà sinistra e metà destra)
  const nameParts = fullName.split(/\s+/).filter(Boolean);
  const line1 = nameParts.length > 1 ? nameParts[0] : '';
  const line2 = nameParts.length > 1 ? nameParts.slice(1).join(' ') : fullName;

  for (const centerX of [255, 755]) {
    ctx.save();
    ctx.translate(centerX, 224);
    ctx.transform(1, 0, -0.20, 1, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#30343a';
    ctx.fillStyle = '#e6ece9';
    if (line1) {
      ctx.font = '900 48px "Arial Black", "Segoe UI", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeText(line1, 30, -28);
      ctx.fillText(line1, 30, -28);
      ctx.font = '900 54px "Arial Black", "Segoe UI", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeText(line2, 0, 26);
      ctx.fillText(line2, 0, 26);
    } else {
      ctx.font = '900 58px "Arial Black", "Segoe UI", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeText(line2, 0, 0);
      ctx.fillText(line2, 0, 0);
    }
    ctx.restore();
  }

  // 5. Numero gigante sul muso e sulla pinna motore (Y:[370..940], X:[40..980])
  ctx.save();
  ctx.translate(512, 678);
  ctx.transform(1, 0, -0.28, 1, 0, 0);
  const giantSize = numStr.length === 1 ? 520 : numStr.length === 2 ? 450 : 340;
  ctx.font = `900 ${giantSize}px "Arial Black", "Impact", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(22, 24, 28, 0.38)';
  ctx.strokeText(numStr, 0, 0);
  ctx.fillStyle = '#e8efeb';
  ctx.fillText(numStr, 0, 0);
  ctx.restore();

  trimCache(FERRARI_ATLAS_TEX_CACHE, 24);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  FERRARI_ATLAS_TEX_CACHE.set(cacheKey, tex);
  return tex;
}

function getCachedDriverDecalMaterial({
  driverNumber,
  driverCode,
  teamId,
  primaryColor,
  wingColor,
  placement,
}) {
  const profile = getTeamLiveryProfile(teamId, { primaryColor, wingColor, driverNumber });
  const driver = resolveDriverInfo({ driverNumber, driverCode, teamId: profile.id });
  const pHex = normalizeHex(primaryColor ?? profile.primaryColor, profile.primaryColor);
  const wHex = normalizeHex(wingColor ?? profile.wingColor, profile.wingColor);
  const key = `${placement}|${profile.id}|${driver.number}|${driver.code}|${pHex}|${wHex}`;

  if (NUMBER_DECAL_MAT_CACHE.has(key)) {
    return NUMBER_DECAL_MAT_CACHE.get(key);
  }

  const map = getDriverNumberDecalTexture({
    driverNumber: driver.number,
    driverCode: driver.code,
    teamId: profile.id,
    primaryColor: pHex,
    wingColor: wHex,
    placement,
  });

  const mat = new THREE.MeshPhysicalMaterial({
    color: map ? 0xffffff : new THREE.Color(placement === 'fin' ? profile.finNumberFill : profile.numberFill),
    map: map || null,
    transparent: true,
    alphaTest: 0.05,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 0.28,
    metalness: 0.06,
    clearcoat: 0.72,
    clearcoatRoughness: 0.12,
    envMapIntensity: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  mat.name = `driver_number_decal_${placement}`;

  trimCache(NUMBER_DECAL_MAT_CACHE, 128);
  NUMBER_DECAL_MAT_CACHE.set(key, mat);
  return mat;
}

/**
 * Estrae le tre isole principali (muso, pinna sinistra `+X`, pinna destra `-X`) dalla geometria
 * `numbers` di un GLB nello spazio vettura (`+Z` avanti, `+Y` alto, `+X` sinistra) e ricalcola
 * le coordinate UV in `[0..1] × [0..1]` per ospitare la `CanvasTexture` universale del numero pilota.
 *
 * @param {THREE.BufferGeometry} carSpaceNumbersGeo
 * @returns {{ nose: THREE.BufferGeometry | null, finLeft: THREE.BufferGeometry | null, finRight: THREE.BufferGeometry | null } | null}
 */
export function extractConformalNumberGeometries(carSpaceNumbersGeo) {
  const posAttr = carSpaceNumbersGeo?.getAttribute?.('position');
  if (!posAttr || posAttr.count < 6) return null;

  const indexAttr = carSpaceNumbersGeo.getIndex();
  const triCount = indexAttr
    ? Math.floor(indexAttr.count / 3)
    : Math.floor(posAttr.count / 3);
  if (triCount <= 0) return null;

  const vertCount = posAttr.count;
  const parent = new Int32Array(vertCount);
  for (let i = 0; i < vertCount; i++) parent[i] = i;

  const find = (i) => {
    let r = i;
    while (parent[r] !== r) r = parent[r];
    let cur = i;
    while (parent[cur] !== r) {
      const next = parent[cur];
      parent[cur] = r;
      cur = next;
    }
    return r;
  };
  const unite = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    unite(i0, i1);
    unite(i1, i2);
  }

  const islandTris = new Map();
  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    const rootId = find(i0);
    if (!islandTris.has(rootId)) islandTris.set(rootId, []);
    islandTris.get(rootId).push(i0, i1, i2);
  }

  const buildSubGeo = (indices, mode) => {
    const remap = new Int32Array(vertCount).fill(-1);
    const usedVerts = [];
    const newIndices = new Array(indices.length);

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < indices.length; i++) {
      const oldIdx = indices[i];
      let mapped = remap[oldIdx];
      if (mapped === -1) {
        mapped = usedVerts.length;
        remap[oldIdx] = mapped;
        usedVerts.push(oldIdx);
        const vx = posAttr.getX(oldIdx);
        const vy = posAttr.getY(oldIdx);
        const vz = posAttr.getZ(oldIdx);
        if (vx < minX) minX = vx;
        if (vx > maxX) maxX = vx;
        if (vy < minY) minY = vy;
        if (vy > maxY) maxY = vy;
        if (vz < minZ) minZ = vz;
        if (vz > maxZ) maxZ = vz;
      }
      newIndices[i] = mapped;
    }

    const posArray = new Float32Array(usedVerts.length * 3);
    const uvArray = new Float32Array(usedVerts.length * 2);
    const spanX = Math.max(1e-4, maxX - minX);
    const spanY = Math.max(1e-4, maxY - minY);
    const spanZ = Math.max(1e-4, maxZ - minZ);

    for (let k = 0; k < usedVerts.length; k++) {
      const oldIdx = usedVerts[k];
      let vx = posAttr.getX(oldIdx);
      let vy = posAttr.getY(oldIdx);
      const vz = posAttr.getZ(oldIdx);

      // Leggero offset fuori dalla scocca (+1.8 mm) per zero Z-fighting anche da lontano
      if (mode === 'nose') {
        vy += 0.0018;
      } else if (mode === 'finLeft') {
        vx += 0.0018;
      } else if (mode === 'finRight') {
        vx -= 0.0018;
      }

      posArray[k * 3] = vx;
      posArray[k * 3 + 1] = vy;
      posArray[k * 3 + 2] = vz;

      let u = 0.5;
      let v = 0.5;
      if (mode === 'nose') {
        // Osservando da davanti verso la vettura: -X a sinistra (u=0), +X a destra (u=1),
        // minZ verso abitacolo in alto (v=1), maxZ verso punta muso in basso (v=0).
        u = (vx - minX) / spanX;
        v = (maxZ - vz) / spanZ;
      } else if (mode === 'finLeft') {
        // Lato +X: avanti (+Z) è a sinistra dell'osservatore (u=0), dietro (-Z) è a destra (u=1)
        u = (maxZ - vz) / spanZ;
        v = (vy - minY) / spanY;
      } else if (mode === 'finRight') {
        // Lato -X: dietro (-Z) è a sinistra dell'osservatore (u=0), avanti (+Z) è a destra (u=1)
        u = (vz - minZ) / spanZ;
        v = (vy - minY) / spanY;
      }
      uvArray[k * 2] = u;
      uvArray[k * 2 + 1] = v;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
    const indexArray =
      usedVerts.length > 65535
        ? new Uint32Array(newIndices)
        : new Uint16Array(newIndices);
    geo.setIndex(new THREE.BufferAttribute(indexArray, 1));
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  };

  let noseIndices = null;
  let noseScore = -Infinity;
  let finLeftIndices = null;
  let finLeftScore = -Infinity;
  let finRightIndices = null;
  let finRightScore = -Infinity;

  for (const indices of islandTris.values()) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < indices.length; i++) {
      const idx = indices[i];
      const vx = posAttr.getX(idx);
      const vy = posAttr.getY(idx);
      const vz = posAttr.getZ(idx);
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      if (vy < minY) minY = vy;
      if (vy > maxY) maxY = vy;
      if (vz < minZ) minZ = vz;
      if (vz > maxZ) maxZ = vz;
    }

    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const spanZ = maxZ - minZ;

    // Isola muso: centrata in X, davanti al cockpit (Z > 0.75), estesa in X e Z
    if (cz > 0.75 && Math.abs(cx) < 0.08 && spanX > 0.14 && spanZ > 0.12) {
      const score = spanX * spanZ;
      if (score > noseScore) {
        noseScore = score;
        noseIndices = indices;
      }
      continue;
    }

    // Isole pinna / cofano motore: dietro l'abitacolo (Z < -0.55), estese in Y e Z
    if (cz < -0.55 && spanY > 0.12 && spanZ > 0.16) {
      const score = spanY * spanZ;
      if (cx > 0.0005 && score > finLeftScore) {
        finLeftScore = score;
        finLeftIndices = indices;
      } else if (cx < -0.0005 && score > finRightScore) {
        finRightScore = score;
        finRightIndices = indices;
      }
    }
  }

  const nose = noseIndices ? buildSubGeo(noseIndices, 'nose') : null;
  const finLeft = finLeftIndices ? buildSubGeo(finLeftIndices, 'finLeft') : null;
  const finRight = finRightIndices ? buildSubGeo(finRightIndices, 'finRight') : null;

  if (!nose && !finLeft && !finRight) return null;
  return { nose, finLeft, finRight };
}

let sharedFallbackNoseGeo = null;
let sharedFallbackFinGeo = null;

function getSharedFallbackDecalGeometries() {
  if (!sharedFallbackNoseGeo) {
    // Piano leggermente arcuato trasversalmente per aderire al muso F1 senza spigoli
    const geo = new THREE.PlaneGeometry(0.27, 0.23, 8, 2);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const normX = x / 0.135;
      const archZ = -0.016 * normX * normX;
      pos.setXYZ(i, x, y, archZ);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    sharedFallbackNoseGeo = geo;
  }
  if (!sharedFallbackFinGeo) {
    sharedFallbackFinGeo = new THREE.PlaneGeometry(0.35, 0.20);
  }
  return {
    noseGeo: sharedFallbackNoseGeo,
    finGeo: sharedFallbackFinGeo,
  };
}

/**
 * Crea il gruppo 3D decal numeri pilota (muso + pinna sinistra + pinna destra)
 * utilizzabile sia sulle geometrie conformali estratte dal GLB sia su ancoraggi universali
 * (per GLB drop-in di terze parti o scocca procedurale).
 */
export function createDriverNumberDecalsAssembly({
  conformalGeometries = null,
  anchors = null,
  isProcedural = false,
  conformalOnly = false,
} = {}) {
  const group = new THREE.Group();
  group.name = 'F1DriverNumberDecals';

  const fallbackGeos = getSharedFallbackDecalGeometries();
  const placeholderMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });

  // 1. Decal Muso
  let noseMesh = null;
  if (conformalGeometries?.nose) {
    noseMesh = new THREE.Mesh(conformalGeometries.nose, placeholderMat);
  } else if (!conformalOnly) {
    noseMesh = new THREE.Mesh(fallbackGeos.noseGeo, placeholderMat);
    if (isProcedural) {
      noseMesh.position.set(0, 0.428, 1.56);
      noseMesh.rotation.set(-Math.PI / 2 + 0.09, 0, 0);
    } else {
      const noseAnchor = anchors?.nose || { y: 0.688, z: 1.40, pitch: -Math.PI / 2 + 0.19 };
      noseMesh.position.set(0, noseAnchor.y, noseAnchor.z);
      noseMesh.rotation.set(noseAnchor.pitch, 0, 0);
    }
  }
  if (noseMesh) {
    noseMesh.name = 'DriverNumberNoseDecal';
    noseMesh.renderOrder = 4;
    noseMesh.castShadow = false;
    noseMesh.receiveShadow = false;
    group.add(noseMesh);
  }

  // 2. Decal Pinna Sinistra (+X)
  let finLeftMesh = null;
  if (conformalGeometries?.finLeft) {
    finLeftMesh = new THREE.Mesh(conformalGeometries.finLeft, placeholderMat);
  } else if (!conformalOnly) {
    finLeftMesh = new THREE.Mesh(fallbackGeos.finGeo, placeholderMat);
    if (isProcedural) {
      finLeftMesh.position.set(0.029, 0.84, -1.24);
      finLeftMesh.rotation.y = Math.PI / 2;
    } else {
      const finAnchor = anchors?.fin || { x: 0.022, y: 0.74, z: -1.48 };
      finLeftMesh.position.set(Math.abs(finAnchor.x), finAnchor.y, finAnchor.z);
      finLeftMesh.rotation.y = Math.PI / 2;
    }
  }
  if (finLeftMesh) {
    finLeftMesh.name = 'DriverNumberFinLeftDecal';
    finLeftMesh.renderOrder = 4;
    finLeftMesh.castShadow = false;
    finLeftMesh.receiveShadow = false;
    group.add(finLeftMesh);
  }

  // 3. Decal Pinna Destra (-X)
  let finRightMesh = null;
  if (conformalGeometries?.finRight) {
    finRightMesh = new THREE.Mesh(conformalGeometries.finRight, placeholderMat);
  } else if (!conformalOnly) {
    finRightMesh = new THREE.Mesh(fallbackGeos.finGeo, placeholderMat);
    if (isProcedural) {
      finRightMesh.position.set(-0.029, 0.84, -1.24);
      finRightMesh.rotation.y = -Math.PI / 2;
    } else {
      const finAnchor = anchors?.fin || { x: 0.022, y: 0.74, z: -1.48 };
      finRightMesh.position.set(-Math.abs(finAnchor.x), finAnchor.y, finAnchor.z);
      finRightMesh.rotation.y = -Math.PI / 2;
    }
  }
  if (finRightMesh) {
    finRightMesh.name = 'DriverNumberFinRightDecal';
    finRightMesh.renderOrder = 4;
    finRightMesh.castShadow = false;
    finRightMesh.receiveShadow = false;
    group.add(finRightMesh);
  }

  let lastStateKey = '';

  const update = ({
    teamId = 'ferrari',
    driverNumber,
    driverCode = '',
    primaryColor,
    wingColor,
    visible = true,
  } = {}) => {
    group.visible = Boolean(visible) && group.children.length > 0;
    if (!group.visible) return;

    const canonicalId = resolveCanonicalTeamId({ teamId, primaryColor, driverNumber });
    const info = resolveDriverInfo({ driverNumber, driverCode, teamId: canonicalId });
    const pHex = normalizeHex(primaryColor ?? F1_2026_TEAMS[canonicalId]?.primaryColor, '#dc0000');
    const wHex = normalizeHex(wingColor ?? F1_2026_TEAMS[canonicalId]?.wingColor, '#f8fafc');
    const stateKey = `${canonicalId}|${info.number}|${info.code}|${pHex}|${wHex}`;
    if (stateKey === lastStateKey) return;
    lastStateKey = stateKey;

    if (noseMesh) {
      noseMesh.material = getCachedDriverDecalMaterial({
        driverNumber: info.number,
        driverCode: info.code,
        teamId: canonicalId,
        primaryColor: pHex,
        wingColor: wHex,
        placement: 'nose',
      });
    }
    if (finLeftMesh || finRightMesh) {
      const finMat = getCachedDriverDecalMaterial({
        driverNumber: info.number,
        driverCode: info.code,
        teamId: canonicalId,
        primaryColor: pHex,
        wingColor: wHex,
        placement: 'fin',
      });
      if (finLeftMesh) finLeftMesh.material = finMat;
      if (finRightMesh) finRightMesh.material = finMat;
    }
  };

  return {
    group,
    noseMesh,
    finLeftMesh,
    finRightMesh,
    usesConformalGeometry: Boolean(
      conformalGeometries?.nose || conformalGeometries?.finLeft || conformalGeometries?.finRight
    ),
    update,
  };
}

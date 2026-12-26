#!/usr/bin/env node
/**
 * Genera le grafiche dedicate per TUTTE le 11 scuderie F1 2026 sui guanti FIA in maglia Nomex 3D
 * e sulle maniche tuta coordinate:
 *  - Usa le mappe 3D-su-UV (`glove_objpos.png`, `glove_objnorm.png`, `sleeve_objpos.png`) e i landmark
 *    esportati da Blender per pattern 3D 100% continui senza cuciture UV.
 *  - Preserva integralmente la trama a maglia Nomex 3D e il palmo nero in suede + micro-grip in silicone.
 *  - Sublima i loghi ufficiali di `src/assets/logos/` sul dorso della mano (con versione DX pre-specchiata
 *    sull'asse X così su `F1Glove_R` il logo appare 100% dritto e mai rovesciato!).
 *
 * Output:
 *  - `public/assets/3d/drivers/liveries/<team>_glove_l.webp` (2048x2048)
 *  - `public/assets/3d/drivers/liveries/<team>_glove_r.webp` (2048x2048)
 *  - `public/assets/3d/drivers/liveries/<team>_sleeve.webp` (1024x1024)
 *  - Aggiorna `public/assets/3d/manifest.json` (`drivers.f1_glove_liveries`)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const DEFAULT_SCRATCH = 'C:\\Users\\utente\\.gemini\\antigravity\\brain\\8bd51a64-f8ce-4f58-bd6f-f5e543ad133e\\scratch';
const SCRATCH_DIR = process.env.F1_ARMS_SCRATCH_DIR || DEFAULT_SCRATCH;
const TEX_DIR = path.join(SCRATCH_DIR, 'tex');
const LOGOS_DIR = path.join(PROJECT_ROOT, 'src', 'assets', 'logos');
const OUT_DIR = path.join(PROJECT_ROOT, 'public', 'assets', '3d', 'drivers', 'liveries');
const MANIFEST_PATH = path.join(PROJECT_ROOT, 'public', 'assets', '3d', 'manifest.json');

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(e0, e1, x) {
  if (e0 === e1) return x >= e1 ? 1 : 0;
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mixRgb(a, b, t) {
  const k = clamp(t, 0, 1);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

/** Razor-sharp tailored racing band (crisp ~1.1 mm sartorial edge, zero blurry airbrush!) */
function crispBand(val, center, halfWidth, feather = 0.0011) {
  const d = Math.abs(val - center);
  return 1 - smoothstep(halfWidth - feather, halfWidth + feather, d);
}

/**
 * Definizione artistica unica per ciascuna delle 11 scuderie F1 2026:
 * - base, secondary, accent1, accent2, cuffBase, sleeveBase, sleeveAccent
 * - patternFn(x, y, z, nx, ny, nz, pal) -> [r, g, b] in spazio 3D (senza cuciture UV!)
 * - logo: path file + dimensione in cm + opzionale recolor SVG / badge backing per contrasto perfetto
 */
const TEAM_DESIGNS = {
  ferrari: {
    base: hexToRgb('#d61720'),        // Rosso Corsa
    secondary: hexToRgb('#1a1d24'),   // Nero carbonio tecnico
    accent1: hexToRgb('#ffd11a'),     // Giallo Modena
    accent2: hexToRgb('#f4f6f9'),     // Bianco racing
    cuffBase: hexToRgb('#c4121b'),
    sleeveBase: hexToRgb('#cf171f'),
    sleeveAccent: hexToRgb('#f4f6f9'),
    sleeveAccent2: hexToRgb('#ffd11a'),
    logoFile: 'ferrari.svg',
    logoCm: 3.1,
    cockpitLogoCm: 2.35,
    cuffLogoCm: 2.0,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffT = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffT);
      // Doppia fascia sartoriale nitida Bianco + Giallo Modena al polso (stile Ferrari SF-26)
      const wBand = crispBand(z, -0.145, 0.0038);
      const yBand = crispBand(z, -0.136, 0.0036);
      col = mixRgb(col, p.accent2, wBand * 0.96);
      col = mixRgb(col, p.accent1, yBand * 0.98);
      // Bordo nero-carbonio esterno mignolo
      const ulnarEdge = smoothstep(0.036, 0.044, x) * smoothstep(-0.165, -0.175, z) * (1 - smoothstep(-0.32, -0.34, z));
      col = mixRgb(col, p.secondary, ulnarEdge * 0.85);
      // Sottile filetto giallo lungo il bordo dorsale del pollice
      const thumbStripe = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.005) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.270, -0.280, z));
      col = mixRgb(col, p.accent1, thumbStripe * 0.90);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent1, topTrim * 0.95);
      return col;
    },
  },

  mercedes: {
    base: hexToRgb('#1d222a'),        // Obsidian Black AMG
    secondary: hexToRgb('#adb8c4'),   // Silver Arrows
    accent1: hexToRgb('#00d4be'),     // Petronas Teal
    accent2: hexToRgb('#eef3f8'),     // Crisp Silver-White
    cuffBase: hexToRgb('#171b22'),
    sleeveBase: hexToRgb('#1a1f27'),
    sleeveAccent: hexToRgb('#00d4be'),
    sleeveAccent2: hexToRgb('#c8d3de'),
    logoFile: 'mercedes.svg',
    logoCm: 3.1,
    cockpitLogoCm: 2.35,
    cuffLogoCm: 2.0,
    logoTint: '#eef4fa',
    cockpitLogoTint: '#eef4fa',
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      // Sfumatura nitida Silver Arrows sulle nocche/dita superiori
      const fingerSilver = smoothstep(-0.272, -0.286, z);
      col = mixRgb(col, p.secondary, fingerSilver * 0.82);
      // Doppia fascia nitida Petronas Teal + Bianco al polso & polsino
      const tealWrist = crispBand(z + 0.30 * x, -0.155, 0.0044);
      const whiteWrist = crispBand(z + 0.30 * x, -0.145, 0.0022);
      col = mixRgb(col, p.accent1, tealWrist * 0.98);
      col = mixRgb(col, p.accent2, whiteWrist * 0.95);
      // Filetto Petronas Teal pulito sul bordo esterno del pollice
      const thumbTeal = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.005) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbTeal * 0.96);
      const cuffBand = crispBand(z, -0.095, 0.0038);
      col = mixRgb(col, p.accent1, cuffBand * 0.96);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.secondary, topTrim * 0.90);
      return col;
    },
  },

  mclaren: {
    base: hexToRgb('#ff7b00'),        // Papaya Orange
    secondary: hexToRgb('#1a1e26'),   // Anthracite Carbon
    accent1: hexToRgb('#f8fafc'),     // Bianco
    accent2: hexToRgb('#ff9e2c'),
    cuffBase: hexToRgb('#1a1e26'),
    sleeveBase: hexToRgb('#f07200'),
    sleeveAccent: hexToRgb('#1a1e26'),
    sleeveAccent2: hexToRgb('#f8fafc'),
    logoFile: 'mclaren.svg',
    logoCm: 3.4,
    cockpitLogoCm: 3.0,
    cuffLogoCm: 2.3,
    logoTint: '#161a22',              // Swoosh Anthracite nitidissimo sulla maglia Papaya!
    cockpitLogoTint: '#161a22',
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      // Polsino Anthracite con fascia nitida Papaya Orange + filetto bianco
      const cuffZone = smoothstep(-0.156, -0.151, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.98);
      const cuffPapaya = crispBand(z, -0.108, 0.0075);
      const wristWhite = crispBand(z, -0.155, 0.0024);
      col = mixRgb(col, p.base, cuffPapaya * 0.98);
      col = mixRgb(col, p.accent1, wristWhite * 0.94);
      // Bordo esterno Anthracite Carbon elegante lungo il lato mignolo (+X)
      const ulnarEdge = smoothstep(0.036, 0.044, x) * smoothstep(-0.165, -0.175, z) * (1 - smoothstep(-0.32, -0.34, z));
      col = mixRgb(col, p.secondary, ulnarEdge * 0.92);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.base, topTrim * 0.95);
      return col;
    },
  },

  red_bull: {
    base: hexToRgb('#1a3375'),        // Midnight Navy RBR
    secondary: hexToRgb('#122250'),
    accent1: hexToRgb('#e51e2a'),     // Red Bull Racing Red
    accent2: hexToRgb('#facc15'),     // Solar Yellow
    cuffBase: hexToRgb('#14275c'),
    sleeveBase: hexToRgb('#18306e'),
    sleeveAccent: hexToRgb('#e51e2a'),
    sleeveAccent2: hexToRgb('#facc15'),
    logoFile: 'red_bull.svg',
    logoCm: 3.9,
    cockpitLogoCm: 2.85,
    cuffLogoCm: 2.4,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone);
      // Chevron sartoriale nitido Rosso + Giallo su polso
      const chevWrist = z + 0.25 * Math.abs(x - 0.003);
      const redBand = crispBand(chevWrist, -0.150, 0.0052);
      const yelBand = crispBand(chevWrist, -0.139, 0.0032);
      col = mixRgb(col, p.accent1, redBand * 0.98);
      col = mixRgb(col, p.accent2, yelBand * 0.98);
      // Fascia rossa sulle punte/nocche superiori
      const knuckleRed = crispBand(z, -0.285, 0.0050) * smoothstep(0.05, -0.25, ny);
      col = mixRgb(col, p.accent1, knuckleRed * 0.92);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent2, topTrim * 0.96);
      return col;
    },
  },

  aston_martin: {
    base: hexToRgb('#006b5d'),        // British Racing Emerald Green
    secondary: hexToRgb('#063f38'),
    accent1: hexToRgb('#c8f53b'),     // Lime Essence
    accent2: hexToRgb('#f1f5f9'),
    cuffBase: hexToRgb('#054840'),
    sleeveBase: hexToRgb('#006255'),
    sleeveAccent: hexToRgb('#c8f53b'),
    sleeveAccent2: hexToRgb('#f1f5f9'),
    logoFile: 'aston_martin.svg',
    logoCm: 4.1,
    cockpitLogoCm: 2.9,
    cuffLogoCm: 2.4,
    logoTint: '#f4f8f7',
    cockpitLogoTint: '#f4f8f7',
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.90);
      const wristLime = crispBand(z, -0.150, 0.0036);
      const cuffLime = crispBand(z, -0.094, 0.0032);
      const knuckleLime = crispBand(z, -0.278, 0.0032) * smoothstep(0.05, -0.25, ny);
      col = mixRgb(col, p.accent1, clamp(wristLime + cuffLime + knuckleLime, 0, 1) * 0.98);
      const thumbLime = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.0045) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbLime * 0.98);
      return col;
    },
  },

  williams: {
    base: hexToRgb('#0052d9'),        // Royal Williams Blue
    secondary: hexToRgb('#0a1f52'),
    accent1: hexToRgb('#38bdf8'),     // Electric Cyan
    accent2: hexToRgb('#f8fafc'),
    cuffBase: hexToRgb('#0c255e'),
    sleeveBase: hexToRgb('#0048c2'),
    sleeveAccent: hexToRgb('#38bdf8'),
    sleeveAccent2: hexToRgb('#f8fafc'),
    logoFile: 'williams.png',
    logoCm: 3.1,
    cockpitLogoCm: 2.25,
    cuffLogoCm: 1.9,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.95);
      const chevron = z - 0.22 * Math.abs(x - 0.003);
      const cyanBand = crispBand(chevron, -0.152, 0.0045);
      const whiteBand = crispBand(chevron, -0.143, 0.0024);
      col = mixRgb(col, p.accent1, cyanBand * 0.98);
      col = mixRgb(col, p.accent2, whiteBand * 0.96);
      const thumbCyan = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.0048) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbCyan * 0.95);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent1, topTrim * 0.95);
      return col;
    },
  },

  alpine: {
    base: hexToRgb('#0084e8'),        // Alpine Electric Blue
    secondary: hexToRgb('#122447'),
    accent1: hexToRgb('#f44aa0'),     // BWT Hot Pink
    accent2: hexToRgb('#f8fafc'),
    cuffBase: hexToRgb('#102345'),
    sleeveBase: hexToRgb('#0078d4'),
    sleeveAccent: hexToRgb('#f44aa0'),
    sleeveAccent2: hexToRgb('#f8fafc'),
    logoFile: 'alpine.svg',
    logoCm: 3.6,
    cockpitLogoCm: 2.65,
    cuffLogoCm: 2.2,
    logoTint: '#ffffff',
    cockpitLogoTint: '#ffffff',
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.95);
      const slash = z - 0.38 * x;
      const pinkBand = crispBand(slash, -0.150, 0.0062);
      const whitePin = crispBand(slash, -0.140, 0.0024);
      col = mixRgb(col, p.accent1, pinkBand * 0.98);
      col = mixRgb(col, p.accent2, whitePin * 0.96);
      const thumbPink = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.0052) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbPink * 0.96);
      const cuffPink = crispBand(z, -0.095, 0.0042);
      col = mixRgb(col, p.accent1, cuffPink * 0.96);
      return col;
    },
  },

  racing_bulls: {
    base: hexToRgb('#e8edf4'),        // Glacier White
    secondary: hexToRgb('#1e5ae8'),   // Electric Cobalt Blue
    accent1: hexToRgb('#e52232'),     // Racing Red
    accent2: hexToRgb('#162344'),
    cuffBase: hexToRgb('#1e5ae8'),
    sleeveBase: hexToRgb('#e4e9f2'),
    sleeveAccent: hexToRgb('#1e5ae8'),
    sleeveAccent2: hexToRgb('#e52232'),
    logoFile: 'racing_bulls.svg',
    logoCm: 3.1,
    cockpitLogoCm: 2.3,
    cuffLogoCm: 1.9,
    logoTint: '#162c66',
    cockpitLogoTint: '#162c66',
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.98);
      const redWrist = crispBand(z, -0.154, 0.0036);
      col = mixRgb(col, p.accent1, redWrist * 0.98);
      const fingerBlue = smoothstep(-0.284, -0.292, z);
      col = mixRgb(col, p.secondary, fingerBlue * 0.95);
      const thumbStripe = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.005) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.secondary, thumbStripe * 0.95);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent1, topTrim * 0.95);
      return col;
    },
  },

  haas: {
    base: hexToRgb('#e6eaef'),        // Pearl White
    secondary: hexToRgb('#1a1d24'),   // Obsidian Black
    accent1: hexToRgb('#e01b24'),     // Haas Red
    accent2: hexToRgb('#323742'),
    cuffBase: hexToRgb('#1a1d24'),
    sleeveBase: hexToRgb('#e2e6ec'),
    sleeveAccent: hexToRgb('#e01b24'),
    sleeveAccent2: hexToRgb('#1a1d24'),
    logoFile: 'haas.svg',
    logoCm: 3.2,
    cockpitLogoCm: 2.35,
    cuffLogoCm: 2.0,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.98);
      const redWrist = crispBand(z, -0.154, 0.0042);
      const redCuff = crispBand(z, -0.098, 0.0038);
      col = mixRgb(col, p.accent1, clamp(redWrist + redCuff, 0, 1) * 0.98);
      const fingerDark = smoothstep(-0.286, -0.294, z);
      col = mixRgb(col, p.secondary, fingerDark * 0.92);
      const thumbRed = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.005) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbRed * 0.96);
      return col;
    },
  },

  audi: {
    base: hexToRgb('#c2cbd6'),        // Titanium Silver
    secondary: hexToRgb('#1a1d24'),   // Carbon Black
    accent1: hexToRgb('#e61938'),     // Audi Lava Red
    accent2: hexToRgb('#f4f7fa'),
    cuffBase: hexToRgb('#1a1d24'),
    sleeveBase: hexToRgb('#b8c2ce'),
    sleeveAccent: hexToRgb('#e61938'),
    sleeveAccent2: hexToRgb('#1a1d24'),
    logoFile: 'audi.svg',
    logoCm: 4.0,
    cockpitLogoCm: 2.95,
    cuffLogoCm: 2.4,
    logoTint: '#161920',
    cockpitLogoTint: '#161920',
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.98);
      const diag = z + 0.30 * x;
      const lavaSlash = crispBand(diag, -0.152, 0.0052);
      col = mixRgb(col, p.accent1, lavaSlash * 0.98);
      const thumbRed = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.0052) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbRed * 0.96);
      const fingerBlack = smoothstep(-0.288, -0.296, z);
      col = mixRgb(col, p.secondary, fingerBlack * 0.88);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent1, topTrim * 0.98);
      return col;
    },
  },

  cadillac: {
    base: hexToRgb('#222733'),        // Obsidian Slate-Black
    secondary: hexToRgb('#14171f'),
    accent1: hexToRgb('#eab308'),     // Championship Gold
    accent2: hexToRgb('#f4f6fa'),     // Platinum White
    cuffBase: hexToRgb('#181c26'),
    sleeveBase: hexToRgb('#202530'),
    sleeveAccent: hexToRgb('#eab308'),
    sleeveAccent2: hexToRgb('#f4f6fa'),
    logoFile: 'cadillac.svg',
    logoCm: 3.7,
    cockpitLogoCm: 2.7,
    cuffLogoCm: 2.2,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.95);
      const chev = z + 0.22 * Math.abs(x - 0.002);
      const goldBand = crispBand(chev, -0.150, 0.0046);
      const whitePin = crispBand(chev, -0.141, 0.0024);
      col = mixRgb(col, p.accent1, goldBand * 0.98);
      col = mixRgb(col, p.accent2, whitePin * 0.95);
      const thumbGold = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.005) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbGold * 0.96);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent1, topTrim * 0.96);
      return col;
    },
  },

  renault: {
    base: hexToRgb('#f5c400'),        // Renault Championship Yellow 2005
    secondary: hexToRgb('#102347'),   // Deep Navy
    accent1: hexToRgb('#1898e0'),     // Mild Seven Sky Blue
    accent2: hexToRgb('#f8fafc'),     // White
    cuffBase: hexToRgb('#1898e0'),
    sleeveBase: hexToRgb('#e8b800'),
    sleeveAccent: hexToRgb('#1898e0'),
    sleeveAccent2: hexToRgb('#102347'),
    logoFile: 'renault.svg',
    logoCm: 3.1,
    cockpitLogoCm: 2.35,
    cuffLogoCm: 2.0,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.96);
      const blueWrist = crispBand(z, -0.150, 0.0048);
      const navyPin = crispBand(z, -0.141, 0.0024);
      col = mixRgb(col, p.accent1, blueWrist * 0.98);
      col = mixRgb(col, p.secondary, navyPin * 0.94);
      const thumbBlue = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.005) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbBlue * 0.95);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.base, topTrim * 0.95);
      return col;
    },
  },

  alfa_romeo: {
    base: hexToRgb('#a6101c'),        // Rosso Competizione Alfa Romeo
    secondary: hexToRgb('#181c22'),   // Carbon Black
    accent1: hexToRgb('#15803d'),     // Quadrifoglio Green
    accent2: hexToRgb('#f8fafc'),     // White
    cuffBase: hexToRgb('#181c22'),
    sleeveBase: hexToRgb('#99101a'),
    sleeveAccent: hexToRgb('#f8fafc'),
    sleeveAccent2: hexToRgb('#15803d'),
    logoFile: 'alfa_romeo.svg',
    logoCm: 3.1,
    cockpitLogoCm: 2.4,
    cuffLogoCm: 2.0,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.96);
      // Fascia tricolore italiano al polso
      const gBand = crispBand(z, -0.152, 0.0030);
      const wBand = crispBand(z, -0.145, 0.0030);
      const rBand = crispBand(z, -0.138, 0.0030);
      col = mixRgb(col, p.accent1, gBand * 0.98);
      col = mixRgb(col, p.accent2, wBand * 0.98);
      col = mixRgb(col, hexToRgb('#dc2626'), rBand * 0.98);
      const thumbStripe = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.005) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent2, thumbStripe * 0.90);
      return col;
    },
  },

  bugatti: {
    base: hexToRgb('#0a66c2'),        // Bugatti French Racing Blue
    secondary: hexToRgb('#0e1e42'),   // Deep Midnight Blue
    accent1: hexToRgb('#d91620'),     // Bugatti Oval Red
    accent2: hexToRgb('#f8fafc'),     // Pearl White
    cuffBase: hexToRgb('#0e1e42'),
    sleeveBase: hexToRgb('#095cb0'),
    sleeveAccent: hexToRgb('#f8fafc'),
    sleeveAccent2: hexToRgb('#d91620'),
    logoFile: 'bugatti.svg',
    logoCm: 3.5,
    cockpitLogoCm: 2.75,
    cuffLogoCm: 2.2,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.96);
      const wBand = crispBand(z, -0.151, 0.0034);
      const rBand = crispBand(z, -0.143, 0.0034);
      col = mixRgb(col, p.accent2, wBand * 0.96);
      col = mixRgb(col, p.accent1, rBand * 0.96);
      const thumbStripe = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.005) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent2, thumbStripe * 0.92);
      return col;
    },
  },

  lamborghini: {
    base: hexToRgb('#181c22'),        // Nero Carbonio Squadra Corse
    secondary: hexToRgb('#101318'),
    accent1: hexToRgb('#6cc417'),     // Verde Mantis Lamborghini
    accent2: hexToRgb('#f0c84b'),     // Oro Toro
    cuffBase: hexToRgb('#12151b'),
    sleeveBase: hexToRgb('#161a20'),
    sleeveAccent: hexToRgb('#6cc417'),
    sleeveAccent2: hexToRgb('#f0c84b'),
    logoFile: 'lamborghini.svg',
    logoCm: 3.2,
    cockpitLogoCm: 2.5,
    cuffLogoCm: 2.0,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.95);
      // Chevron affilato stile Y-Lamborghini Verde Mantis + filetto Oro
      const chev = z + 0.34 * Math.abs(x - 0.002);
      const greenBand = crispBand(chev, -0.150, 0.0055);
      const goldPin = crispBand(chev, -0.139, 0.0024);
      col = mixRgb(col, p.accent1, greenBand * 0.98);
      col = mixRgb(col, p.accent2, goldPin * 0.96);
      const knuckleGreen = crispBand(z, -0.282, 0.0045) * smoothstep(0.05, -0.25, ny);
      col = mixRgb(col, p.accent1, knuckleGreen * 0.96);
      const thumbGreen = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.0052) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbGreen * 0.98);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent1, topTrim * 0.96);
      return col;
    },
  },

  mercedes_amg: {
    base: hexToRgb('#1a1f28'),        // Obsidian Black AMG GT3
    secondary: hexToRgb('#b8c3ce'),   // AMG Silver
    accent1: hexToRgb('#e11d48'),     // AMG Performance Red
    accent2: hexToRgb('#00d4be'),     // Petronas Accent
    cuffBase: hexToRgb('#141820'),
    sleeveBase: hexToRgb('#181d25'),
    sleeveAccent: hexToRgb('#e11d48'),
    sleeveAccent2: hexToRgb('#c8d3de'),
    logoFile: 'mercedes.svg',
    logoCm: 3.1,
    cockpitLogoCm: 2.4,
    cuffLogoCm: 2.0,
    logoTint: '#eef4fa',
    cockpitLogoTint: '#eef4fa',
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const fingerSilver = smoothstep(-0.274, -0.288, z);
      col = mixRgb(col, p.secondary, fingerSilver * 0.80);
      const slash = z + 0.28 * x;
      const redBand = crispBand(slash, -0.152, 0.0046);
      const silverPin = crispBand(slash, -0.143, 0.0024);
      col = mixRgb(col, p.accent1, redBand * 0.98);
      col = mixRgb(col, p.secondary, silverPin * 0.95);
      const thumbRed = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.005) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbRed * 0.95);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent1, topTrim * 0.94);
      return col;
    },
  },

  bmw: {
    base: hexToRgb('#edf1f7'),        // BMW Motorsport White
    secondary: hexToRgb('#0f1f48'),   // M Dark Navy
    accent1: hexToRgb('#009ada'),     // M Light Blue
    accent2: hexToRgb('#e21a2c'),     // M Crimson Red
    cuffBase: hexToRgb('#0f1f48'),
    sleeveBase: hexToRgb('#e5eaf2'),
    sleeveAccent: hexToRgb('#009ada'),
    sleeveAccent2: hexToRgb('#e21a2c'),
    logoFile: 'bmw.svg',
    logoCm: 3.1,
    cockpitLogoCm: 2.4,
    cuffLogoCm: 2.0,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.98);
      // Iconiche 3 strisce diagonali BMW M (Azzurro + Blu Navy + Rosso)
      const diag = z - 0.36 * x;
      const s1 = crispBand(diag, -0.156, 0.0032);
      const s2 = crispBand(diag, -0.148, 0.0032);
      const s3 = crispBand(diag, -0.140, 0.0032);
      col = mixRgb(col, p.accent1, s1 * 0.98);
      col = mixRgb(col, p.secondary, s2 * 0.98);
      col = mixRgb(col, p.accent2, s3 * 0.98);
      const thumbM = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.0052) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbM * 0.96);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent2, topTrim * 0.95);
      return col;
    },
  },

  lotus: {
    base: hexToRgb('#0a523e'),        // Classic Team Lotus Racing Green
    secondary: hexToRgb('#182430'),   // Dark Slate
    accent1: hexToRgb('#f5c518'),     // Lotus Heritage Gold
    accent2: hexToRgb('#e2e8f0'),     // Classic Silver
    cuffBase: hexToRgb('#182430'),
    sleeveBase: hexToRgb('#094a38'),
    sleeveAccent: hexToRgb('#f5c518'),
    sleeveAccent2: hexToRgb('#e2e8f0'),
    logoFile: 'lotus.svg',
    logoCm: 3.1,
    cockpitLogoCm: 2.4,
    cuffLogoCm: 2.0,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.95);
      const goldBand = crispBand(z, -0.149, 0.0044);
      const silverPin = crispBand(z, -0.140, 0.0022);
      col = mixRgb(col, p.accent1, goldBand * 0.98);
      col = mixRgb(col, p.accent2, silverPin * 0.94);
      const thumbGold = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.005) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbGold * 0.95);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent1, topTrim * 0.95);
      return col;
    },
  },

  porsche: {
    base: hexToRgb('#eceff4'),        // Porsche Motorsport White
    secondary: hexToRgb('#181b22'),   // Carbon Black
    accent1: hexToRgb('#d61720'),     // Guards Red
    accent2: hexToRgb('#d4a72c'),     // Porsche Crest Gold
    cuffBase: hexToRgb('#181b22'),
    sleeveBase: hexToRgb('#e5e9f0'),
    sleeveAccent: hexToRgb('#d61720'),
    sleeveAccent2: hexToRgb('#181b22'),
    logoFile: 'porsche.svg',
    logoCm: 3.1,
    cockpitLogoCm: 2.4,
    cuffLogoCm: 2.0,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.98);
      // Doppia fascia Rosso Guards + Nero Motorsport
      const redBand = crispBand(z, -0.151, 0.0048);
      const blkBand = crispBand(z, -0.141, 0.0028);
      col = mixRgb(col, p.accent1, redBand * 0.98);
      col = mixRgb(col, p.secondary, blkBand * 0.96);
      const fingerBlack = smoothstep(-0.284, -0.292, z);
      col = mixRgb(col, p.secondary, fingerBlack * 0.90);
      const thumbRed = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.0052) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbRed * 0.96);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent1, topTrim * 0.96);
      return col;
    },
  },

  mazda: {
    base: hexToRgb('#f05a14'),        // Mazdaspeed 787B Renown Orange
    secondary: hexToRgb('#146b3a'),   // Renown Racing Green
    accent1: hexToRgb('#f8fafc'),     // Renown White Stitches
    accent2: hexToRgb('#146b3a'),
    cuffBase: hexToRgb('#146b3a'),
    sleeveBase: hexToRgb('#e6520f'),
    sleeveAccent: hexToRgb('#146b3a'),
    sleeveAccent2: hexToRgb('#f8fafc'),
    logoFile: 'mazda.svg',
    logoCm: 3.4,
    cockpitLogoCm: 2.65,
    cuffLogoCm: 2.1,
    logoTint: '#ffffff',
    cockpitLogoTint: '#ffffff',
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      // Blocco verde Renown su polsino e lato mignolo + filetto bianco
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.98);
      const greenSlash = smoothstep(0.018, 0.026, x) * smoothstep(-0.160, -0.172, z);
      col = mixRgb(col, p.secondary, greenSlash * 0.94);
      const whiteWrist = crispBand(z, -0.154, 0.0032);
      const whiteEdge = crispBand(x, 0.022, 0.0022) * smoothstep(-0.160, -0.170, z);
      col = mixRgb(col, p.accent1, clamp(whiteWrist + whiteEdge, 0, 1) * 0.96);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent1, topTrim * 0.95);
      return col;
    },
  },

  peugeot: {
    base: hexToRgb('#242933'),        // Peugeot 9X8 Selenium Grey / Carbon
    secondary: hexToRgb('#141820'),   // Obsidian Black
    accent1: hexToRgb('#b6f224'),     // Kryptonite Acid Lime-Yellow
    accent2: hexToRgb('#f8fafc'),     // Crisp White
    cuffBase: hexToRgb('#141820'),
    sleeveBase: hexToRgb('#20252e'),
    sleeveAccent: hexToRgb('#b6f224'),
    sleeveAccent2: hexToRgb('#f8fafc'),
    logoFile: 'peugeot.svg',
    logoCm: 3.1,
    cockpitLogoCm: 2.4,
    cuffLogoCm: 2.0,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.96);
      // 3 artigli diagonali Kryptonite Lime Peugeot Sport
      const claw = z - 0.42 * x;
      const c1 = crispBand(claw, -0.158, 0.0024);
      const c2 = crispBand(claw, -0.150, 0.0024);
      const c3 = crispBand(claw, -0.142, 0.0024);
      col = mixRgb(col, p.accent1, clamp(c1 + c2 + c3, 0, 1) * 0.98);
      const thumbLime = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.0052) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.accent1, thumbLime * 0.98);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.accent1, topTrim * 0.96);
      return col;
    },
  },

  corvette: {
    base: hexToRgb('#f0c419'),        // Corvette Racing Accelerate Yellow
    secondary: hexToRgb('#14171e'),   // Carbon Black TF Sport
    accent1: hexToRgb('#d41b24'),     // Corvette Racing Red
    accent2: hexToRgb('#f8fafc'),     // Crisp White
    cuffBase: hexToRgb('#14171e'),
    sleeveBase: hexToRgb('#181c24'),
    sleeveAccent: hexToRgb('#f0c419'),
    sleeveAccent2: hexToRgb('#d41b24'),
    logoFile: 'corvette.svg',
    logoCm: 3.4,
    cockpitLogoCm: 2.6,
    cuffLogoCm: 2.1,
    logoTint: null,
    cockpitLogoTint: null,
    pattern(x, y, z, nx, ny, nz, p) {
      let col = p.base;
      const cuffZone = smoothstep(-0.156, -0.152, z);
      col = mixRgb(col, p.cuffBase, cuffZone * 0.98);
      // Bordo carbonio esterno lato mignolo + doppia fascia racing rossa/bianca al polsino
      const ulnarEdge = smoothstep(0.030, 0.038, x) * smoothstep(-0.160, -0.172, z);
      col = mixRgb(col, p.secondary, ulnarEdge * 0.92);
      const rBand = crispBand(z, -0.150, 0.0036);
      const wBand = crispBand(z, -0.143, 0.0022);
      col = mixRgb(col, p.accent1, rBand * 0.98);
      col = mixRgb(col, p.accent2, wBand * 0.92);
      const thumbBlack = smoothstep(-0.044, -0.050, x) * crispBand(y, 0.004, 0.0052) * smoothstep(-0.205, -0.215, z) * (1 - smoothstep(-0.275, -0.285, z));
      col = mixRgb(col, p.secondary, thumbBlack * 0.90);
      const topTrim = smoothstep(-0.079, -0.076, z);
      col = mixRgb(col, p.base, topTrim * 0.96);
      return col;
    },
  },
};

function recolorSvgString(svgText, tintHex) {
  if (!tintHex) return svgText;
  // Sostituisce fill espliciti (eccetto none) o forza fill sull'elemento radice SVG
  let out = svgText.replace(/fill\s*:\s*(?!none)[#a-zA-Z0-9(),.\s]+/gi, `fill: ${tintHex}`);
  out = out.replace(/fill="(?!none)[^"]*"/gi, `fill="${tintHex}"`);
  out = out.replace(/stroke="(?!none)[^"]*"/gi, `stroke="${tintHex}"`);
  if (!out.includes(tintHex)) {
    out = out.replace(/<svg\b([^>]*)>/i, `<svg$1 fill="${tintHex}">`);
  }
  return out;
}

async function prepareLogoOverlayBuffer(design, targetWidthPx, rotCwDeg, mirrorHorizontal, tintOverride = undefined) {
  const logoPath = path.join(LOGOS_DIR, design.logoFile);
  const effectiveTint = tintOverride !== undefined ? tintOverride : design.logoTint;
  let inputBuf;
  if (design.logoFile.endsWith('.svg')) {
    let svgTxt = fs.readFileSync(logoPath, 'utf8');
    if (effectiveTint) {
      svgTxt = recolorSvgString(svgTxt, effectiveTint);
    }
    inputBuf = Buffer.from(svgTxt, 'utf8');
  } else {
    inputBuf = fs.readFileSync(logoPath);
  }

  // Renderizza nitidissimo a ~2x poi ridimensiona con Lanczos, eventuale mirror per mano DX e rotazione UV esatta!
  let pipe = sharp(inputBuf, { density: 420 })
    .trim({ threshold: 10 })
    .resize({ width: Math.round(targetWidthPx), height: Math.round(targetWidthPx), fit: 'inside', withoutEnlargement: false })
    .ensureAlpha();

  if (mirrorHorizontal) {
    pipe = pipe.flop();
  }

  // Ruota nell'orientamento esatto dell'isola UV dorsale (background trasparente)
  const { data, info } = await pipe
    .rotate(rotCwDeg, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .raw()
    .toBuffer({ resolveWithObject: true });

  return { data, width: info.width, height: info.height };
}

/**
 * Composita un logo RGBA sul buffer RGB 2048x2048 applicando la modulazione della trama a maglia Nomex
 * così il logo risulti realmente sublimato/stampato DENTRO il tessuto (non un adesivo lucido!).
 */
function blendLogoSublimated(rgbBuf, knitMulArr, canvasW, canvasH, logo, cx, cy) {
  const x0 = Math.round(cx - logo.width * 0.5);
  const y0 = Math.round(cy - logo.height * 0.5);

  for (let ly = 0; ly < logo.height; ly++) {
    const py = y0 + ly;
    if (py < 0 || py >= canvasH) continue;
    for (let lx = 0; lx < logo.width; lx++) {
      const px = x0 + lx;
      if (px < 0 || px >= canvasW) continue;
      const lIdx = (ly * logo.width + lx) * 4;
      const a = logo.data[lIdx + 3] / 255.0;
      if (a < 0.01) continue;

      const pIdx = py * canvasW + px;
      const cIdx = pIdx * 3;
      // Modulazione fibra maglia sul logo (mantiene leggibilità cromatica + porosità reale del tessuto!)
      const km = 0.72 + 0.28 * knitMulArr[pIdx];
      const lr = clamp(logo.data[lIdx] * km, 0, 255);
      const lg = clamp(logo.data[lIdx + 1] * km, 0, 255);
      const lb = clamp(logo.data[lIdx + 2] * km, 0, 255);

      const effA = a * 0.94;
      rgbBuf[cIdx]     = Math.round(rgbBuf[cIdx] * (1 - effA) + lr * effA);
      rgbBuf[cIdx + 1] = Math.round(rgbBuf[cIdx + 1] * (1 - effA) + lg * effA);
      rgbBuf[cIdx + 2] = Math.round(rgbBuf[cIdx + 2] * (1 - effA) + lb * effA);
    }
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const landmarks = JSON.parse(fs.readFileSync(path.join(SCRATCH_DIR, 'glove_uv_landmarks.json'), 'utf8'));
  const gRange = landmarks.pos_ranges.glove;
  const sRange = landmarks.pos_ranges.sleeve;

  // Carica tutte le mappe base baked da Cycles in raw RGB
  const [gAlbRaw, gPosRaw, gNrmRaw, sAlbRaw, sPosRaw] = await Promise.all([
    sharp(path.join(TEX_DIR, 'glove_albedo.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(path.join(TEX_DIR, 'glove_objpos.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(path.join(TEX_DIR, 'glove_objnorm.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(path.join(TEX_DIR, 'sleeve_albedo.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(path.join(TEX_DIR, 'sleeve_objpos.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);

  const GW = gAlbRaw.info.width;
  const GH = gAlbRaw.info.height;
  const SW = sAlbRaw.info.width;
  const SH = sAlbRaw.info.height;
  const gPixels = GW * GH;
  const sPixels = SW * SH;

  // Pre-estrae la modulazione pura della trama a maglia Nomex (`knitMul`) dal bake neutro (`glove_albedo.png`)
  // e la maschera esatta del palmo nero in suede (`palmMask`) dalle coordinate 3D!
  const knitMul = new Float32Array(gPixels);
  const palmMask = new Float32Array(gPixels);
  const posX = new Float32Array(gPixels);
  const posY = new Float32Array(gPixels);
  const posZ = new Float32Array(gPixels);
  const nrmX = new Float32Array(gPixels);
  const nrmY = new Float32Array(gPixels);
  const nrmZ = new Float32Array(gPixels);

  for (let i = 0; i < gPixels; i++) {
    const i3 = i * 3;
    const ar = gAlbRaw.data[i3] / 255;
    const ag = gAlbRaw.data[i3 + 1] / 255;
    const ab = gAlbRaw.data[i3 + 2] / 255;
    const lum = 0.2126 * ar + 0.7152 * ag + 0.0722 * ab;

    // Nel bake neutro: creste maglia ~0.415 sRGB, pori ~0.205 sRGB -> normalizza intorno a 0.365 (media tessuto)
    knitMul[i] = clamp(lum / 0.365, 0.42, 1.24);

    const x = gRange.x[0] + (gPosRaw.data[i3] / 255) * (gRange.x[1] - gRange.x[0]);
    const y = gRange.y[0] + (gPosRaw.data[i3 + 1] / 255) * (gRange.y[1] - gRange.y[0]);
    const z = gRange.z[0] + (gPosRaw.data[i3 + 2] / 255) * (gRange.z[1] - gRange.z[0]);
    posX[i] = x;
    posY[i] = y;
    posZ[i] = z;

    const nx = (gNrmRaw.data[i3] / 255) * 2 - 1;
    const ny = (gNrmRaw.data[i3 + 1] / 255) * 2 - 1;
    const nz = (gNrmRaw.data[i3 + 2] / 255) * 2 - 1;
    nrmX[i] = nx;
    nrmY[i] = ny;
    nrmZ[i] = nz;

    // Stessa maschera palmo di Stage 2: palmo interno & cuscinetti presa rimangono 100% suede nero opaco!
    palmMask[i] = smoothstep(0.32, 0.54, ny) * smoothstep(-0.200, -0.222, z);
  }

  // Pre-estrae modulazione trama tessuto Nomex della manica tuta
  const sWeaveMul = new Float32Array(sPixels);
  const sPosX = new Float32Array(sPixels);
  const sPosY = new Float32Array(sPixels);
  const sPosZ = new Float32Array(sPixels);
  for (let i = 0; i < sPixels; i++) {
    const i3 = i * 3;
    const lum = (0.2126 * sAlbRaw.data[i3] + 0.7152 * sAlbRaw.data[i3 + 1] + 0.0722 * sAlbRaw.data[i3 + 2]) / 255;
    sWeaveMul[i] = clamp(lum / 0.235, 0.65, 1.20);
    sPosX[i] = sRange.x[0] + (sPosRaw.data[i3] / 255) * (sRange.x[1] - sRange.x[0]);
    sPosY[i] = sRange.y[0] + (sPosRaw.data[i3 + 1] / 255) * (sRange.y[1] - sRange.y[0]);
    sPosZ[i] = sRange.z[0] + (sPosRaw.data[i3 + 2] / 255) * (sRange.z[1] - sRange.z[0]);
  }

  const crestLm = landmarks.dorsal_crest;
  const cockpitHandLm = landmarks.cockpit_hand_crest;
  const cockpitCuffLm = landmarks.cockpit_cuff_crest;
  const manifestLiveries = {};
  const existingManifest = fs.existsSync(MANIFEST_PATH) ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) : null;
  if (existingManifest?.drivers?.f1_glove_liveries) {
    Object.assign(manifestLiveries, existingManifest.drivers.f1_glove_liveries);
  }
  const onlySet = new Set(process.argv.slice(2).map((s) => String(s).trim().toLowerCase()).filter(Boolean));

  console.log(`[Build Liveries] Generazione grafiche 2K guanti (SX + DX) e maniche (${onlySet.size ? [...onlySet].join(', ') : 'tutte le scuderie'})...\n`);

  for (const [teamId, design] of Object.entries(TEAM_DESIGNS)) {
    if (onlySet.size > 0 && !onlySet.has(teamId.toLowerCase())) continue;
    const baseBuf = Buffer.alloc(gPixels * 3);

    for (let i = 0; i < gPixels; i++) {
      const i3 = i * 3;
      const pm = palmMask[i];
      if (pm > 0.995) {
        // Palmo nero-carbone suede + micro-grip silicone preservato al 100% dal bake originale!
        baseBuf[i3] = gAlbRaw.data[i3];
        baseBuf[i3 + 1] = gAlbRaw.data[i3 + 1];
        baseBuf[i3 + 2] = gAlbRaw.data[i3 + 2];
        continue;
      }

      const rgb = design.pattern(posX[i], posY[i], posZ[i], nrmX[i], nrmY[i], nrmZ[i], design);
      const km = knitMul[i];

      // Riduce leggermente la profondità del poro sui bianchi molto chiari per evitare effetto grigio sporco,
      // mantenendo piena tridimensionalità della maglia su tutti i colori!
      const colLum = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
      const effKm = colLum > 0.72 ? (0.24 + 0.76 * km) : km;

      let r = clamp(rgb[0] * effKm, 0, 255);
      let g = clamp(rgb[1] * effKm, 0, 255);
      let b = clamp(rgb[2] * effKm, 0, 255);

      if (pm > 0.005) {
        r = r * (1 - pm) + gAlbRaw.data[i3] * pm;
        g = g * (1 - pm) + gAlbRaw.data[i3 + 1] * pm;
        b = b * (1 - pm) + gAlbRaw.data[i3 + 2] * pm;
      }

      baseBuf[i3] = Math.round(r);
      baseBuf[i3 + 1] = Math.round(g);
      baseBuf[i3 + 2] = Math.round(b);
    }

    // Duplica per Mano SX e Mano DX e sublima UN UNICO STEMMA PROTAGONISTA PER MANO
    // centrato esattamente sul punto dolce dorso-radiale della presa pronata (100% visibile a 0° e in curva, zero doppi loghi!)
    const bufL = Buffer.from(baseBuf);
    const bufR = Buffer.from(baseBuf);

    // Posizionamento esatto sul punto piano frontale abitacolo (`cockpit_hand_crest` — zero schiacciamento prospettico, logo singolo pulito!)
    const heroCx = cockpitHandLm.px_2048[0];
    const heroCy = cockpitHandLm.px_2048[1];
    const heroRot = cockpitHandLm.rot_cw_deg;
    const heroPxPerCm = cockpitHandLm.px_per_cm_x;
    const heroLogoPx = (design.cockpitLogoCm || design.logoCm * 0.78) * 1.05 * heroPxPerCm;
    const heroTint = design.cockpitLogoTint !== undefined ? design.cockpitLogoTint : design.logoTint;

    const [heroL, heroR] = await Promise.all([
      prepareLogoOverlayBuffer(design, heroLogoPx, heroRot, false, heroTint),
      prepareLogoOverlayBuffer(design, heroLogoPx, heroRot, true, heroTint),
    ]);

    blendLogoSublimated(bufL, knitMul, GW, GH, heroL, heroCx, heroCy);
    blendLogoSublimated(bufR, knitMul, GW, GH, heroR, heroCx, heroCy);

    // Costruisce anche la manica tuta Nomex coordinata 1024x1024
    const sleeveBuf = Buffer.alloc(sPixels * 3);
    for (let i = 0; i < sPixels; i++) {
      const i3 = i * 3;
      const x = sPosX[i];
      const y = sPosY[i];
      const z = sPosZ[i];
      let sc = design.sleeveBase;
      // Sottile banda racing longitudinale sul lato dorsale-esterno dell'avambraccio
      const stripe = Math.exp(-(((x - (-0.018)) / 0.010) ** 2)) * smoothstep(0.01, -0.02, y) * smoothstep(-0.08, -0.04, z);
      const pin = Math.exp(-(((x - (-0.003)) / 0.004) ** 2)) * smoothstep(0.01, -0.02, y) * smoothstep(-0.08, -0.04, z);
      sc = mixRgb(sc, design.sleeveAccent, stripe * 0.88);
      sc = mixRgb(sc, design.sleeveAccent2, pin * 0.82);

      const wm = sWeaveMul[i];
      sleeveBuf[i3] = Math.round(clamp(sc[0] * wm, 0, 255));
      sleeveBuf[i3 + 1] = Math.round(clamp(sc[1] * wm, 0, 255));
      sleeveBuf[i3 + 2] = Math.round(clamp(sc[2] * wm, 0, 255));
    }

    const outL = path.join(OUT_DIR, `${teamId}_glove_l.webp`);
    const outR = path.join(OUT_DIR, `${teamId}_glove_r.webp`);
    const outS = path.join(OUT_DIR, `${teamId}_sleeve.webp`);

    await Promise.all([
      sharp(bufL, { raw: { width: GW, height: GH, channels: 3 } }).webp({ quality: 90 }).toFile(outL),
      sharp(bufR, { raw: { width: GW, height: GH, channels: 3 } }).webp({ quality: 90 }).toFile(outR),
      sharp(sleeveBuf, { raw: { width: SW, height: SH, channels: 3 } }).webp({ quality: 88 }).toFile(outS),
    ]);

    const szL = (fs.statSync(outL).size / 1024).toFixed(0);
    const szS = (fs.statSync(outS).size / 1024).toFixed(0);
    console.log(`  [OK] ${teamId.padEnd(13)} | glove_l/r=${szL} KB (2048x2048 WebP, logo=${design.logoFile}) | sleeve=${szS} KB`);

    manifestLiveries[teamId] = {
      gloveL: `assets/3d/drivers/liveries/${teamId}_glove_l.webp`,
      gloveR: `assets/3d/drivers/liveries/${teamId}_glove_r.webp`,
      sleeve: `assets/3d/drivers/liveries/${teamId}_sleeve.webp`,
    };
  }

  // Aggiorna `public/assets/3d/manifest.json`
  if (fs.existsSync(MANIFEST_PATH)) {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    manifest.drivers = manifest.drivers || {};
    manifest.drivers.f1_glove_liveries = manifestLiveries;
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log(`\n[Manifest] Registrati tutti gli 11 set livrea in ${MANIFEST_PATH}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

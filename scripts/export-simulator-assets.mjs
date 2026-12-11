#!/usr/bin/env node
/**
 * Genera le texture architettoniche PBR 512x512 / 1024x1024 tramite sharp,
 * esegue `scripts/blender/build_simulator_assets.py` in Blender 5.3 headless,
 * e comprime tutti gli asset in Draco + WebP dentro `public/assets/3d/models/`,
 * aggiornando `public/assets/3d/manifest.json` e `CREDITS_ASSETS.md`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, draco, textureCompress } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import { rebuildManifestAndCredits } from './asset-catalog.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BLENDER_EXE = 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe';
const BLENDER_SCRIPT = path.join(ROOT, 'scripts', 'blender', 'build_simulator_assets.py');
const TMP_TEX_DIR = path.join(ROOT, 'scripts', 'blender', '_tmp_sim_tex');
const TMP_RAW_DIR = path.join(ROOT, 'scripts', 'blender', '_tmp_sim_raw');
const OUT_NATURE_DIR = path.join(ROOT, 'public', 'assets', '3d', 'models', 'nature');
const OUT_BLD_DIR = path.join(ROOT, 'public', 'assets', '3d', 'models', 'buildings');
const OUT_TRACK_DIR = path.join(ROOT, 'public', 'assets', '3d', 'models', 'track');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function generateFacadeTexture({ outColor, outEmissive, wallHex, trimHex, winDarkHex, winLitHex, cols = 6, rows = 10, seed = 101, glassMode = false }) {
  const w = 512;
  const h = 512;
  const rand = mulberry32(seed);
  const colorRects = [];
  const emRects = [];
  const cw = w / cols;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    // Cornice marcapiano sottile
    colorRects.push(`<rect x="0" y="${(r * rh).toFixed(1)}" width="${w}" height="3" fill="${trimHex}" opacity="0.6"/>`);
    for (let c = 0; c < cols; c++) {
      const wx = c * cw + cw * 0.16;
      const wy = r * rh + rh * 0.18;
      const ww = cw * (glassMode ? 0.80 : 0.68);
      const wh = rh * (glassMode ? 0.72 : 0.62);
      const isLit = rand() < (glassMode ? 0.48 : 0.36);
      const paneColor = glassMode
        ? isLit ? '#49688a' : '#24364d'
        : isLit ? '#50647a' : winDarkHex;
      colorRects.push(`<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="${ww.toFixed(1)}" height="${wh.toFixed(1)}" rx="2" fill="${paneColor}" stroke="${trimHex}" stroke-width="2"/>`);
      if (!glassMode) {
        // Scurino/persiana o traversa finestra
        colorRects.push(`<line x1="${(wx + ww * 0.5).toFixed(1)}" y1="${wy.toFixed(1)}" x2="${(wx + ww * 0.5).toFixed(1)}" y2="${(wy + wh).toFixed(1)}" stroke="${trimHex}" stroke-width="1.5"/>`);
      }
      if (isLit && outEmissive) {
        emRects.push(`<rect x="${(wx + 2).toFixed(1)}" y="${(wy + 2).toFixed(1)}" width="${(ww - 4).toFixed(1)}" height="${(wh - 4).toFixed(1)}" fill="${winLitHex}"/>`);
      }
    }
  }

  const colorSvg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${w}" height="${h}" fill="${wallHex}"/>
    ${colorRects.join('\n')}
  </svg>`;
  await sharp(Buffer.from(colorSvg)).png().toFile(outColor);

  if (outEmissive) {
    const emSvg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${w}" height="${h}" fill="#000000"/>
      ${emRects.join('\n')}
    </svg>`;
    await sharp(Buffer.from(emSvg)).png().toFile(outEmissive);
  }
}

async function generateMaterialTile(outPath, baseRgb, accentRgb, mode = 'stone', seed = 42) {
  const w = 256;
  const h = 256;
  const buf = Buffer.alloc(w * h * 4);
  const rand = mulberry32(seed);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let k = 0.88 + rand() * 0.24;
      if (mode === 'terracotta') {
        const wave = Math.sin((x / 16) * Math.PI * 2) * 0.14;
        const rowShadow = (y % 24) < 3 ? -0.18 : 0.0;
        k += wave + rowShadow;
      } else if (mode === 'stone') {
        const row = Math.floor(y / 32);
        const shift = (row % 2) * 32;
        const mortar = (y % 32) < 2 || ((x + shift) % 64) < 2;
        if (mortar) k *= 0.72;
      } else if (mode === 'slate') {
        const row = Math.floor(y / 20);
        const shift = (row % 2) * 18;
        if ((y % 20) < 2 || ((x + shift) % 36) < 2) k *= 0.75;
      }
      const mix = rand() * 0.2;
      const r = Math.min(255, Math.max(0, Math.round((baseRgb[0] * (1 - mix) + accentRgb[0] * mix) * k)));
      const g = Math.min(255, Math.max(0, Math.round((baseRgb[1] * (1 - mix) + accentRgb[1] * mix) * k)));
      const b = Math.min(255, Math.max(0, Math.round((baseRgb[2] * (1 - mix) + accentRgb[2] * mix) * k)));
      const idx = (y * w + x) * 4;
      buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b; buf[idx + 3] = 255;
    }
  }
  await sharp(buf, { raw: { width: w, height: h, channels: 4 } }).png().toFile(outPath);
}

async function generateAllTextures() {
  fs.mkdirSync(TMP_TEX_DIR, { recursive: true });
  await generateFacadeTexture({
    outColor: path.join(TMP_TEX_DIR, 'riviera_facade_0.png'),
    outEmissive: path.join(TMP_TEX_DIR, 'riviera_em_0.png'),
    wallHex: '#e6d3b3', trimHex: '#f5efe6', winDarkHex: '#2c3540', winLitHex: '#fde68a',
    cols: 5, rows: 7, seed: 11,
  });
  await generateFacadeTexture({
    outColor: path.join(TMP_TEX_DIR, 'riviera_facade_1.png'),
    outEmissive: path.join(TMP_TEX_DIR, 'riviera_em_1.png'),
    wallHex: '#d99a74', trimHex: '#f2e8dc', winDarkHex: '#27313d', winLitHex: '#fed7aa',
    cols: 6, rows: 8, seed: 22,
  });
  await generateFacadeTexture({
    outColor: path.join(TMP_TEX_DIR, 'modern_curtain_0.png'),
    outEmissive: path.join(TMP_TEX_DIR, 'modern_em_0.png'),
    wallHex: '#52657a', trimHex: '#94a3b8', winDarkHex: '#1e293b', winLitHex: '#e0f2fe',
    cols: 8, rows: 14, seed: 33, glassMode: true,
  });
  await generateFacadeTexture({
    outColor: path.join(TMP_TEX_DIR, 'modern_curtain_1.png'),
    outEmissive: path.join(TMP_TEX_DIR, 'modern_em_1.png'),
    wallHex: '#3f5166', trimHex: '#cbd5e1', winDarkHex: '#0f172a', winLitHex: '#fef3c7',
    cols: 10, rows: 16, seed: 44, glassMode: true,
  });
  await generateFacadeTexture({
    outColor: path.join(TMP_TEX_DIR, 'historic_euro.png'),
    wallHex: '#cbbba0', trimHex: '#8d7f6a', winDarkHex: '#222831', winLitHex: '#fde68a',
    cols: 6, rows: 6, seed: 55,
  });
  await generateFacadeTexture({
    outColor: path.join(TMP_TEX_DIR, 'chalet_facade.png'),
    wallHex: '#8c623d', trimHex: '#e8dfd1', winDarkHex: '#1f242c', winLitHex: '#fde68a',
    cols: 4, rows: 4, seed: 66,
  });
  await generateFacadeTexture({
    outColor: path.join(TMP_TEX_DIR, 'vegas_facade.png'),
    outEmissive: path.join(TMP_TEX_DIR, 'vegas_em.png'),
    wallHex: '#b89f78', trimHex: '#f5d061', winDarkHex: '#1e293b', winLitHex: '#fde047',
    cols: 10, rows: 14, seed: 77, glassMode: true,
  });
  await generateFacadeTexture({
    outColor: path.join(TMP_TEX_DIR, 'paddock_hosp.png'),
    outEmissive: path.join(TMP_TEX_DIR, 'paddock_em.png'),
    wallHex: '#e2e8f0', trimHex: '#0f172a', winDarkHex: '#1e293b', winLitHex: '#f8fafc',
    cols: 6, rows: 2, seed: 88, glassMode: true,
  });
  await generateFacadeTexture({
    outColor: path.join(TMP_TEX_DIR, 'media_facade.png'),
    outEmissive: path.join(TMP_TEX_DIR, 'media_em.png'),
    wallHex: '#2f3d4f', trimHex: '#d8e2ec', winDarkHex: '#141e2e', winLitHex: '#bae6fd',
    cols: 12, rows: 6, seed: 95, glassMode: true,
  });
  await generateFacadeTexture({
    outColor: path.join(TMP_TEX_DIR, 'campus_facade.png'),
    outEmissive: path.join(TMP_TEX_DIR, 'campus_em.png'),
    wallHex: '#46586b', trimHex: '#e2e8f0', winDarkHex: '#172334', winLitHex: '#e0f2fe',
    cols: 10, rows: 8, seed: 96, glassMode: true,
  });

  await generateMaterialTile(path.join(TMP_TEX_DIR, 'terracotta_roof.png'), [168, 88, 58], [135, 65, 42], 'terracotta', 91);
  await generateMaterialTile(path.join(TMP_TEX_DIR, 'slate_roof.png'), [64, 72, 84], [48, 55, 66], 'slate', 92);
  await generateMaterialTile(path.join(TMP_TEX_DIR, 'stone_base.png'), [162, 152, 136], [132, 124, 110], 'stone', 93);
  await generateMaterialTile(path.join(TMP_TEX_DIR, 'concrete_podium.png'), [110, 118, 128], [92, 98, 108], 'stone', 94);
}

async function main() {
  await generateAllTextures();
  fs.mkdirSync(OUT_NATURE_DIR, { recursive: true });
  fs.mkdirSync(OUT_BLD_DIR, { recursive: true });
  fs.mkdirSync(OUT_TRACK_DIR, { recursive: true });

  console.log('[export-simulator-assets] Running Blender 5.3 headless build...');
  execFileSync(BLENDER_EXE, ['--background', '--python', BLENDER_SCRIPT], {
    cwd: ROOT,
    stdio: 'inherit',
  });

  const [decoder, encoder] = await Promise.all([
    draco3d.createDecoderModule(),
    draco3d.createEncoderModule(),
  ]);
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'draco3d.decoder': decoder,
      'draco3d.encoder': encoder,
    });

  const outputs = [
    [OUT_NATURE_DIR, 'fir_tree_lod1.glb'],
    [OUT_NATURE_DIR, 'pine_tree_lod1.glb'],
    [OUT_NATURE_DIR, 'deciduous_tree_lod1.glb'],
    [OUT_NATURE_DIR, 'mediterranean_cypress.glb'],
    [OUT_NATURE_DIR, 'palm_tree_lod1.glb'],
    [OUT_BLD_DIR, 'bld_riviera_a.glb'],
    [OUT_BLD_DIR, 'bld_riviera_b.glb'],
    [OUT_BLD_DIR, 'bld_modern_tower_a.glb'],
    [OUT_BLD_DIR, 'bld_modern_tower_b.glb'],
    [OUT_BLD_DIR, 'bld_historic_euro.glb'],
    [OUT_BLD_DIR, 'bld_chalet_alpine.glb'],
    [OUT_BLD_DIR, 'bld_vegas_resort.glb'],
    [OUT_BLD_DIR, 'paddock_hospitality.glb'],
    [OUT_BLD_DIR, 'bld_media_center.glb'],
    [OUT_BLD_DIR, 'bld_paddock_club.glb'],
    [OUT_BLD_DIR, 'bld_skyline_campus.glb'],
    [OUT_TRACK_DIR, 'tecpro_barrier.glb'],
    [OUT_TRACK_DIR, 'tire_barrier.glb'],
    [OUT_TRACK_DIR, 'marshal_post.glb'],
    [OUT_TRACK_DIR, 'tv_camera_tower.glb'],
    [OUT_TRACK_DIR, 'yacht_luxury.glb'],
    [OUT_TRACK_DIR, 'footbridge_arch.glb'],
  ];

  for (const [destDir, fileName] of outputs) {
    const rawPath = path.join(TMP_RAW_DIR, fileName);
    const outPath = path.join(destDir, fileName);
    const doc = await io.read(rawPath);
    await doc.transform(
      dedup(),
      prune(),
      textureCompress({
        encoder: sharp,
        targetFormat: 'webp',
        resize: [512, 512],
      }),
      draco({
        method: 'edgebreaker',
        encodeSpeed: 5,
        decodeSpeed: 5,
      })
    );
    await io.write(outPath, doc);
    const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
    console.log(`[export-simulator-assets] Wrote ${path.relative(ROOT, outPath)} (${kb} KB)`);
  }

  fs.rmSync(TMP_TEX_DIR, { recursive: true, force: true });
  fs.rmSync(TMP_RAW_DIR, { recursive: true, force: true });

  rebuildManifestAndCredits(ROOT);
  console.log('[export-simulator-assets] Updated manifest.json & CREDITS_ASSETS.md');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

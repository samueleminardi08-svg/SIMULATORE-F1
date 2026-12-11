#!/usr/bin/env node
/**
 * Genera le texture procedurali ad alta densita (folla spettatori + fasce sponsor + ponte Pirelli),
 * esegue `scripts/blender/build_imposing_grandstands.py` in Blender e comprime in Draco + WebP
 * i 3 moduli GLB:
 * - public/assets/3d/models/track/grandstand_main.glb
 * - public/assets/3d/models/track/grandstand_open.glb
 * - public/assets/3d/models/track/sponsor_bridge.glb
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
const BLENDER_SCRIPT = path.join(ROOT, 'scripts', 'blender', 'build_imposing_grandstands.py');
const TMP_TEX_DIR = path.join(ROOT, 'scripts', 'blender', '_tmp_tex');
const TMP_RAW_DIR = path.join(ROOT, 'scripts', 'blender', '_tmp_structures');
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

async function generateCrowdTexture(outPath) {
  const w = 512;
  const h = 512;
  const buf = Buffer.alloc(w * h * 4);
  const rand = mulberry32(202609);

  // Sfondo gradoni in cemento scuro
  for (let y = 0; y < h; y++) {
    const rowPhase = (y % 32) / 32;
    const isStepShadow = rowPhase < 0.28;
    const base = isStepShadow ? 34 : 58;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      buf[idx] = base;
      buf[idx + 1] = base + 3;
      buf[idx + 2] = base + 8;
      buf[idx + 3] = 255;
    }
  }

  // Colori spettatori F1 realistici (prevalenza bianco/rosso/blu/scuro + giubbotti accesi)
  const palette = [
    [220, 32, 32],   // rosso tifosi
    [215, 38, 38],
    [242, 244, 248], // bianco
    [34, 46, 68],    // blu scuro
    [235, 128, 24],  // arancione papaya/verstappen
    [245, 200, 35],  // giallo
    [18, 130, 195],  // azzurro
    [45, 48, 54],    // nero/grigio
  ];

  const rows = 16;
  const rowH = h / rows;
  const seatsPerRow = 48;
  const seatW = w / seatsPerRow;

  for (let r = 0; r < rows; r++) {
    const baseY = Math.floor(r * rowH + rowH * 0.34);
    for (let c = 0; c < seatsPerRow; c++) {
      // Corridoi verticali di scale ogni 16 posti
      if (c % 16 === 0) continue;
      if (rand() < 0.05) continue; // pochissimi posti vuoti
      const col = palette[Math.floor(rand() * palette.length)];
      const shade = 0.82 + rand() * 0.32;
      const sr = Math.min(255, Math.round(col[0] * shade));
      const sg = Math.min(255, Math.round(col[1] * shade));
      const sb = Math.min(255, Math.round(col[2] * shade));

      const cx = Math.floor((c + 0.5) * seatW + (rand() - 0.5) * 2);
      // Busto spettatore
      for (let dy = 0; dy < 14; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const px = (cx + dx + w) % w;
          const py = Math.min(h - 1, Math.max(0, baseY + dy));
          const idx = (py * w + px) * 4;
          buf[idx] = sr;
          buf[idx + 1] = sg;
          buf[idx + 2] = sb;
        }
      }
      // Testa / cappellino
      const cap = rand() < 0.4 ? col : [216, 178, 148];
      for (let dy = -6; dy < 0; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const px = (cx + dx + w) % w;
          const py = Math.min(h - 1, Math.max(0, baseY + dy));
          const idx = (py * w + px) * 4;
          buf[idx] = Math.min(255, Math.round(cap[0] * shade));
          buf[idx + 1] = Math.min(255, Math.round(cap[1] * shade));
          buf[idx + 2] = Math.min(255, Math.round(cap[2] * shade));
        }
      }
    }
  }

  await sharp(buf, { raw: { width: w, height: h, channels: 4 } })
    .png()
    .toFile(outPath);
}

async function generateSvgPng(svg, outPath, w, h) {
  await sharp(Buffer.from(svg)).resize(w, h).png().toFile(outPath);
}

async function main() {
  fs.mkdirSync(TMP_TEX_DIR, { recursive: true });
  fs.mkdirSync(OUT_TRACK_DIR, { recursive: true });

  await generateCrowdTexture(path.join(TMP_TEX_DIR, 'crowd_packed.png'));

  await generateSvgPng(
    `<svg width="1024" height="128" xmlns="http://www.w3.org/2000/svg">
      <rect width="1024" height="128" fill="#0d1520"/>
      <rect y="0" width="1024" height="12" fill="#dc2626"/>
      <rect y="116" width="1024" height="12" fill="#dc2626"/>
      <rect x="40" y="24" width="220" height="80" rx="6" fill="#064e3b"/>
      <text x="150" y="76" font-family="Arial Black, sans-serif" font-size="38" fill="#fbbf24" text-anchor="middle">ROLEX</text>
      <text x="512" y="78" font-family="Arial Black, sans-serif" font-size="44" fill="#f8fafc" text-anchor="middle">FORMULA 1 • 2026</text>
      <rect x="764" y="24" width="220" height="80" rx="6" fill="#facc15"/>
      <text x="874" y="76" font-family="Arial Black, sans-serif" font-size="38" fill="#b91c1c" text-anchor="middle">PIRELLI</text>
    </svg>`,
    path.join(TMP_TEX_DIR, 'sponsor_fascia.png'),
    1024,
    128
  );

  await generateSvgPng(
    `<svg width="1024" height="256" xmlns="http://www.w3.org/2000/svg">
      <rect width="1024" height="256" fill="#facc15"/>
      <rect y="0" width="1024" height="20" fill="#111827"/>
      <rect y="236" width="1024" height="20" fill="#111827"/>
      <rect x="260" y="42" width="504" height="172" rx="12" fill="#dc2626"/>
      <text x="512" y="154" font-family="Arial Black, sans-serif" font-size="96" font-weight="900" fill="#fde047" text-anchor="middle" letter-spacing="6">PIRELLI</text>
    </svg>`,
    path.join(TMP_TEX_DIR, 'bridge_pirelli.png'),
    1024,
    256
  );

  console.log('[export-track-structures] Running Blender build...');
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

  const targets = [
    ['grandstand_main_raw.glb', 'grandstand_main.glb'],
    ['grandstand_open_raw.glb', 'grandstand_open.glb'],
    ['grandstand_street_raw.glb', 'grandstand_street.glb'],
    ['sponsor_bridge_raw.glb', 'sponsor_bridge.glb'],
  ];

  for (const [rawName, outName] of targets) {
    const rawPath = path.join(TMP_RAW_DIR, rawName);
    const outPath = path.join(OUT_TRACK_DIR, outName);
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
    console.log(`[export-track-structures] Wrote ${outName} (${kb} KB)`);
  }

  fs.rmSync(TMP_TEX_DIR, { recursive: true, force: true });
  fs.rmSync(TMP_RAW_DIR, { recursive: true, force: true });

  rebuildManifestAndCredits(ROOT);
  console.log('[export-track-structures] Updated manifest.json & CREDITS_ASSETS.md');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

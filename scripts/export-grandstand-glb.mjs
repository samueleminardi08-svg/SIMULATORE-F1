#!/usr/bin/env node
/**
 * Converte SPALTI/Free+Grandstand.fbx in public/assets/3d/models/track/grandstand_bay.glb
 * con Blender headless + Draco + WebP 512x512, e aggiorna manifest.json & CREDITS_ASSETS.md.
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
const PROJECT_ROOT = path.resolve(__dirname, '..');
const BLENDER_EXE = 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe';
const BLENDER_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'blender', 'export_grandstand_glb.py');
const RAW_GLB = path.join(PROJECT_ROOT, 'scripts', 'blender', '_tmp_grandstand_raw.glb');
const OUT_GLB = path.join(PROJECT_ROOT, 'public', 'assets', '3d', 'models', 'track', 'grandstand_bay.glb');

async function main() {
  if (!fs.existsSync(BLENDER_EXE)) {
    throw new Error(`Blender non trovato: ${BLENDER_EXE}`);
  }

  console.log('[export-grandstand] Running Blender export...');
  execFileSync(BLENDER_EXE, ['--background', '--python', BLENDER_SCRIPT], {
    cwd: PROJECT_ROOT,
    stdio: 'inherit',
  });

  if (!fs.existsSync(RAW_GLB)) {
    throw new Error(`Raw GLB non generato: ${RAW_GLB}`);
  }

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

  const doc = await io.read(RAW_GLB);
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

  fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
  await io.write(OUT_GLB, doc);
  fs.rmSync(RAW_GLB, { force: true });

  const sizeKb = (fs.statSync(OUT_GLB).size / 1024).toFixed(1);
  console.log(`[export-grandstand] Wrote ${OUT_GLB} (${sizeKb} KB)`);

  rebuildManifestAndCredits(PROJECT_ROOT);
  console.log('[export-grandstand] Updated manifest.json & CREDITS_ASSETS.md');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

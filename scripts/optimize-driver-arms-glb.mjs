#!/usr/bin/env node
/**
 * Optimizes `f1_universal_arms_raw.glb` into `public/assets/3d/drivers/f1_racing_gloves.glb`
 * using @gltf-transform/core + sharp (high-quality 2K WebP PBR textures) + Draco mesh compression,
 * preserving all 40 bones, skins, weights, tangents, PBR maps, and ALL 11 per-team steering animation clips
 * (`steer_<team>` + `steer_cycle` fallback), and updates `public/assets/3d/manifest.json`.
 */

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { draco, textureCompress } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';

const DEFAULT_SCRATCH = 'C:\\Users\\utente\\.gemini\\antigravity\\brain\\8bd51a64-f8ce-4f58-bd6f-f5e543ad133e\\scratch';

function resolveInputGlb() {
  const idx = process.argv.indexOf('--in');
  if (idx >= 0 && process.argv[idx + 1]) {
    return path.resolve(process.argv[idx + 1]);
  }
  const scratchDir = process.env.F1_ARMS_SCRATCH_DIR || DEFAULT_SCRATCH;
  return path.join(scratchDir, 'f1_universal_arms_raw.glb');
}

const RAW_GLB = resolveInputGlb();
const OUT_GLB = path.resolve('public/assets/3d/drivers/f1_racing_gloves.glb');
const MANIFEST_PATH = path.resolve('public/assets/3d/manifest.json');

async function main() {
  const encoder = await draco3d.createEncoderModule();
  const decoder = await draco3d.createDecoderModule();
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'draco3d.encoder': encoder,
      'draco3d.decoder': decoder,
    });

  const rawBytes = fs.statSync(RAW_GLB).size;
  const doc = await io.read(RAW_GLB);
  const root = doc.getRoot();

  const inputAnims = root.listAnimations().map((a) => a.getName());
  console.log(`[Optimize] Loaded raw GLB: ${RAW_GLB} (${(rawBytes / 1024 / 1024).toFixed(2)} MB)`);
  console.log(
    `  Skins: ${root.listSkins().length} | Meshes: ${root.listMeshes().length} | Textures: ${root.listTextures().length} | Animations (${inputAnims.length}): ${inputAnims.join(', ')}`
  );

  // Compress textures cleanly to high-quality WebP (keep sharp 2048x2048 detail for first-person knitted Nomex!)
  await doc.transform(
    textureCompress({
      encoder: sharp,
      targetFormat: 'webp',
      quality: 92,
      resize: [2048, 2048],
    }),
    draco({
      method: 'edgebreaker',
      quantizePosition: 14,
      quantizeNormal: 10,
      quantizeTexcoord: 12,
      quantizeGeneric: 12,
    })
  );

  await io.write(OUT_GLB, doc);
  const outBytes = fs.statSync(OUT_GLB).size;
  console.log(`[Optimize] Wrote Draco+WebP multi-clip GLB: ${OUT_GLB} (${(outBytes / 1024).toFixed(1)} KB / ${(outBytes / 1024 / 1024).toFixed(2)} MB)`);

  // Verify round-trip decode!
  const checkDoc = await io.read(OUT_GLB);
  const cRoot = checkDoc.getRoot();
  const anims = cRoot.listAnimations();
  const skins = cRoot.listSkins();
  const meshes = cRoot.listMeshes();
  let totalTris = 0;
  for (const m of meshes) {
    for (const p of m.listPrimitives()) {
      const idx = p.getIndices();
      totalTris += idx ? Math.floor(idx.getCount() / 3) : Math.floor((p.getAttribute('POSITION')?.getCount() || 0) / 3);
    }
  }
  console.log(
    `[Verify] Decoded OK -> Skins=${skins.length} (joints=${skins.map((s) => s.listJoints().length).join(',')}), ` +
    `Meshes=${meshes.length}, Tris=${totalTris}, Textures=${cRoot.listTextures().length}, ` +
    `Anims=${anims.length} [${anims.map((a) => `${a.getName()}(ch=${a.listChannels().length})`).join(', ')}]`
  );

  // Update manifest.json entry cleanly
  if (fs.existsSync(MANIFEST_PATH)) {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    manifest.drivers = manifest.drivers || {};
    manifest.drivers.f1_racing_gloves = {
      ...(manifest.drivers.f1_racing_gloves || {}),
      path: 'assets/3d/drivers/f1_racing_gloves.glb',
      sizeBytes: outBytes,
      triangles: totalTris,
      textures: cRoot.listTextures().length,
      skins: skins.length,
      animations: anims.map((a) => a.getName()),
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log(`[Manifest] Updated drivers.f1_racing_gloves in ${MANIFEST_PATH}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

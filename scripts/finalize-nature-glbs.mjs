#!/usr/bin/env node
/**
 * Post-processa i GLB leggeri degli alberi esportati da Blender (`scripts/blender/_tmp_trees/*_raw.glb`):
 * - Imposta `alphaMode: MASK`, `alphaCutoff: 0.42`, `doubleSided: true` sul materiale chioma
 * - Comprime texture in WebP 512x512 e geometria con Draco edgebreaker
 * - Scrive i file finali in `public/assets/3d/models/nature/<id>.glb`
 * - Rimuove la cartella pesante `pine_tree_01/` (948 MB .bin) e rigenera `manifest.json` + `CREDITS_ASSETS.md`
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, draco, textureCompress } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import { inspectGltfMetadata, rebuildManifestAndCredits } from './asset-catalog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const TMP_DIR = path.join(PROJECT_ROOT, 'scripts', 'blender', '_tmp_trees');
const NATURE_DIR = path.join(PROJECT_ROOT, 'public', 'assets', '3d', 'models', 'nature');

const TREE_IDS = ['fir_tree_01', 'pine_tree_01', 'tree_small_02', 'island_tree_01'];

async function main() {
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

  for (const id of TREE_IDS) {
    const rawPath = path.join(TMP_DIR, `${id}_raw.glb`);
    const outPath = path.join(NATURE_DIR, `${id}.glb`);
    if (!fs.existsSync(rawPath)) {
      console.warn(`[finalize-nature] Mancante ${rawPath}, salto.`);
      continue;
    }

    const doc = await io.read(rawPath);
    for (const mat of doc.getRoot().listMaterials()) {
      const mname = (mat.getName() || '').toLowerCase();
      if (mname.includes('canopy') || mname.includes('twig') || mname.includes('leaves')) {
        const tex = mat.getBaseColorTexture();
        if (tex && tex.getImage()) {
          const { data, info } = await sharp(Buffer.from(tex.getImage()))
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
          let rSum = 0;
          let gSum = 0;
          let bSum = 0;
          let cnt = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] > 100) {
              rSum += data[i];
              gSum += data[i + 1];
              bSum += data[i + 2];
              cnt++;
            }
          }
          const avgLum = cnt > 0 ? (rSum + gSum + bSum) / (3 * cnt) : 255;
          if (avgLum < 38) {
            // Ripristina il verde aghiforme naturale Poly Haven (`fir_tree_01_twig_diff` ~[88,93,53])
            // preservando al 100% la silhouette alpha e aggiungendo sfumatura radiale chioma/rametti
            const w = info.width;
            const h = info.height;
            const baseR = id === 'pine_tree_01' ? 76 : 86;
            const baseG = id === 'pine_tree_01' ? 98 : 96;
            const baseB = id === 'pine_tree_01' ? 48 : 53;
            for (let y = 0; y < h; y++) {
              const dy = (y / h - 0.5) * 2.0;
              for (let x = 0; x < w; x++) {
                const dx = (x / w - 0.5) * 2.0;
                const idx = (y * w + x) * 4;
                if (data[idx + 3] === 0) continue;
                const radial = Math.min(1.0, Math.hypot(dx, dy));
                const tipBoost = 0.78 + 0.42 * radial + ((x * 37 + y * 17) % 13) * 0.014;
                data[idx] = Math.min(255, Math.round(baseR * tipBoost));
                data[idx + 1] = Math.min(255, Math.round(baseG * tipBoost));
                data[idx + 2] = Math.min(255, Math.round(baseB * tipBoost));
              }
            }
            const fixedPng = await sharp(data, {
              raw: { width: w, height: h, channels: 4 },
            })
              .png()
              .toBuffer();
            tex.setImage(fixedPng);
            tex.setMimeType('image/png');
          }
        }
        mat.setAlphaMode('MASK');
        mat.setAlphaCutoff(0.42);
        mat.setDoubleSided(true);
        mat.setRoughnessFactor(Math.max(mat.getRoughnessFactor() ?? 0.88, 0.86));
      } else {
        mat.setAlphaMode('OPAQUE');
        mat.setDoubleSided(false);
        mat.setRoughnessFactor(Math.max(mat.getRoughnessFactor() ?? 0.9, 0.88));
      }
    }

    await doc.transform(
      dedup(),
      prune({ keepAttributes: true, keepLeaves: true }),
      textureCompress({
        encoder: sharp,
        targetFormat: 'webp',
        resize: [512, 512],
        quality: 82,
      }),
      draco({ method: 'edgebreaker' })
    );

    await io.write(outPath, doc);

    let tris = 0;
    for (const m of doc.getRoot().listMeshes()) {
      for (const pr of m.listPrimitives()) {
        const idx = pr.getIndices();
        const pos = pr.getAttribute('POSITION');
        tris += idx ? idx.getCount() / 3 : pos ? pos.getCount() / 3 : 0;
      }
    }
    const stat = fs.statSync(outPath);
    const meta = inspectGltfMetadata(outPath);
    console.log(
      `[+] ${id}.glb: ${(stat.size / 1024).toFixed(0)} KB, tris=${Math.round(tris)}, draco=${meta.draco}, webp=${meta.webp}`
    );
  }

  // Rimuove eventuale cartella raw `pine_tree_01/` (948 MB .bin) ora che `pine_tree_01.glb` è pronto
  const pineDir = path.join(NATURE_DIR, 'pine_tree_01');
  if (fs.existsSync(path.join(NATURE_DIR, 'pine_tree_01.glb')) && fs.existsSync(pineDir)) {
    fs.rmSync(pineDir, { recursive: true, force: true });
    console.log('[finalize-nature] Rimossa cartella pesante pine_tree_01/ (.bin 948 MB)');
  }

  if (fs.existsSync(TMP_DIR)) {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  }

  const { manifestPath } = rebuildManifestAndCredits(PROJECT_ROOT);
  console.log(`[finalize-nature] Manifest e crediti aggiornati: ${manifestPath}`);
}

main().catch((err) => {
  console.error('[finalize-nature] Errore:', err);
  process.exit(1);
});

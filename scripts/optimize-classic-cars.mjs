#!/usr/bin/env node
/**
 * Ottimizza i 5 modelli `.glb` presenti in `VETTURE .glb/` verso `public/assets/3d/cars/`
 * con compressione Draco (`quantizeTexcoord: 0` per preservare UV nitide), texture WebP
 * (livree principali preservate ad alta risoluzione) e aggiornamento del manifest.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, draco, textureCompress, weld, simplify } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { rebuildManifestAndCredits } from './asset-catalog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(PROJECT_ROOT, 'VETTURE .glb');
const OUT_DIR = path.join(PROJECT_ROOT, 'public', 'assets', '3d', 'cars');

const CARS = [
  {
    src: '2005_renault_r25.glb',
    dest: 'renault_r25.glb',
    maxTris: 300000,
    preserveMats: ['WCCARBODY.003', 'WCEXTRA0.003', 'WCEXTRA1.003', 'RENAULTSWHL', 'RENAULTBUTTONS'],
  },
  {
    src: '2018_ferrari_sf71h.glb',
    dest: 'ferrari_sf71h.glb',
    maxTris: 305000,
    preserveMats: ['Body.001', 'Front_Wing.001', 'Rear_Wing.001', 'Sides.001', 'EXT_Decals.001', 'stikers.001', 'INT_Steer_Decals.001'],
  },
  {
    src: '2021_redbull_rb16b.glb',
    dest: 'red_bull_rb16b.glb',
    maxTris: 300000,
    preserveMats: ['rb_paint', 'redbull_paint', 'redbull_number_33', 'driver_number', 'rb_number', 'sw_decals.002'],
  },
  {
    src: '2024_ferrari_499p.glb',
    dest: 'ferrari_499p.glb',
    maxTris: 260000,
    preserveMats: ['Body', 'main', 'logo_cos', 'sw_buttons_names', 'Body-lights'],
  },
  {
    src: 'ferrari_f2001.glb',
    dest: 'ferrari_f2001.glb',
    maxTris: 300000,
    preserveMats: ['EXT_BODY_MAIN.001', 'EXT_BODY_NOSE_CONE.001', 'EXT_WINGS.001', 'EXT_DECALS.001', 'STEER_WHEEL_DECALS.001'],
  },
];

function countTris(doc) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      tris += idx ? idx.getCount() / 3 : pos ? pos.getCount() / 3 : 0;
    }
  }
  return Math.round(tris);
}

function stripDeadAttributes(doc) {
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      const usedUVs = new Set([0]);
      let hasNormalMap = false;
      if (mat) {
        for (const info of [
          mat.getBaseColorTextureInfo(),
          mat.getMetallicRoughnessTextureInfo(),
          mat.getNormalTextureInfo(),
          mat.getOcclusionTextureInfo(),
          mat.getEmissiveTextureInfo(),
        ]) {
          if (info) usedUVs.add(info.getTexCoord());
        }
        hasNormalMap = Boolean(mat.getNormalTexture());
      }
      for (const sem of prim.listSemantics()) {
        if (sem.startsWith('TEXCOORD_')) {
          const idx = Number(sem.slice(9));
          if (!usedUVs.has(idx)) prim.setAttribute(sem, null);
        } else if (sem === 'TANGENT' && !hasNormalMap) {
          prim.setAttribute(sem, null);
        }
      }
    }
  }
}

async function main() {
  await MeshoptSimplifier.ready;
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

  fs.mkdirSync(OUT_DIR, { recursive: true });

  for (const spec of CARS) {
    const srcPath = path.join(SRC_DIR, spec.src);
    const destPath = path.join(OUT_DIR, spec.dest);
    if (!fs.existsSync(srcPath)) {
      console.warn(`[skip] Non trovato: ${srcPath}`);
      continue;
    }
    const srcStat = fs.statSync(srcPath);
    const doc = await io.read(srcPath);
    const origTris = countTris(doc);
    stripDeadAttributes(doc);

    // Save high-res livery textures before generic 1024 resize
    const savedTextures = new Map();
    const preserveSet = new Set(spec.preserveMats);
    for (const mat of doc.getRoot().listMaterials()) {
      if (!preserveSet.has(mat.getName())) continue;
      const tex = mat.getBaseColorTexture?.();
      const rawImg = tex?.getImage?.();
      if (tex && rawImg) {
        savedTextures.set(mat.getName(), {
          bytes: Buffer.from(rawImg),
        });
      }
    }

    const transforms = [
      dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE] }),
      prune({ keepAttributes: true, keepLeaves: true }),
      textureCompress({
        encoder: sharp,
        targetFormat: 'webp',
        resize: [1024, 1024],
        quality: 84,
      }),
    ];

    if (origTris > spec.maxTris) {
      const ratio = Math.max(0.45, Math.min(0.88, spec.maxTris / Math.max(1, origTris)));
      transforms.push(
        weld(),
        simplify({
          simplifier: MeshoptSimplifier,
          ratio,
          error: 0.0025,
          lockBorder: true,
        })
      );
    }

    transforms.push(draco({ method: 'edgebreaker', quantizeTexcoord: 0 }));

    await doc.transform(...transforms);

    // Re-apply preserved livery textures at crisp resolution (max 2048px, WebP q92)
    for (const [matName, info] of savedTextures.entries()) {
      const mat = doc.getRoot().listMaterials().find((m) => m.getName() === matName);
      const tex = mat?.getBaseColorTexture?.();
      if (!tex) continue;
      const meta = await sharp(info.bytes).metadata();
      let pipeline = sharp(info.bytes);
      if ((meta.width || 0) > 2048 || (meta.height || 0) > 2048) {
        pipeline = pipeline.resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true });
      }
      const hasAlpha = Boolean(meta.hasAlpha);
      const crispWebp = await pipeline
        .webp(hasAlpha ? { quality: 94, alphaQuality: 100, effort: 4 } : { quality: 92, effort: 4 })
        .toBuffer();
      tex.setImage(new Uint8Array(crispWebp));
      tex.setMimeType('image/webp');
    }

    await io.write(destPath, doc);
    const destStat = fs.statSync(destPath);
    const newTris = countTris(doc);
    const beforeMB = (srcStat.size / 1048576).toFixed(2);
    const afterMB = (destStat.size / 1048576).toFixed(2);
    const savedPct = (((srcStat.size - destStat.size) / srcStat.size) * 100).toFixed(1);
    console.log(`[+] ${spec.dest}: ${beforeMB} MB -> ${afterMB} MB (-${savedPct}%), tris: ${origTris} -> ${newTris}, preserved: ${savedTextures.size}`);
  }

  const { manifestPath } = rebuildManifestAndCredits(PROJECT_ROOT);
  console.log(`[manifest] Aggiornato: ${manifestPath}`);
}

main().catch((err) => {
  console.error('[optimize-classic-cars] Errore:', err);
  process.exit(1);
});

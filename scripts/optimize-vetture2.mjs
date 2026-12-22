#!/usr/bin/env node
/**
 * Optimizes the 8 new `.glb` vehicles in `VETTURE .glb/vetture 2/` into `public/assets/3d/cars/`
 * with Draco compression (`quantizeTexcoord: 0` to preserve sharp UVs), WebP textures
 * (preserving main liveries & steering displays at crisp resolution), and updates `manifest.json`.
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
const SRC_DIR = path.join(PROJECT_ROOT, 'VETTURE .glb', 'vetture 2');
const OUT_DIR = path.join(PROJECT_ROOT, 'public', 'assets', '3d', 'cars');

const CARS = [
  {
    src: '1968_alfa_romeo_t332_long_tail.glb',
    dest: 'alfa_romeo_t33_2.glb',
    maxTris: 220000,
    preserveMats: ['WCCARBODY.009', 'ALFA_T33-2_LINES.005', 'INT_Steer_Badge.003', 'gauge_emissive.003'],
  },
  {
    src: '1994_bugatti_eb110_lm.glb',
    dest: 'bugatti_eb110_lm.glb',
    maxTris: 240000,
    preserveMats: [],
  },
  {
    src: '2009_pagani_zonda_cinque.glb',
    dest: 'pagani_zonda_cinque.glb',
    maxTris: 220000,
    preserveMats: ['body.001', 'body_2.001', 'degital_guages.001', 'gauge_emissive.001', 'badge.001'],
  },
  {
    src: '2018_alfa_romeo_4c_type_960.glb',
    dest: 'alfa_romeo_4c.glb',
    maxTris: 180000,
    preserveMats: ['cVehicle_Exterior_mm_ext1', 'cVehicle_Exterior_mm_badges1', 'int_emiss'],
  },
  {
    src: '2021_alfa_romeo_giulia_gtam.glb',
    dest: 'alfa_romeo_giulia_gtam.glb',
    maxTris: 180000,
    preserveMats: ['uv1MAT_GiuliaGTAm_Base1', 'uv1MAT_GiuliaGTAm_02_Base1', 'uv1MAT_Details_INT1'],
  },
  {
    src: '2026_bmw_m3_touring_24h_shell_helix.glb',
    dest: 'bmw_m3_touring_24h.glb',
    maxTris: 280000,
    preserveMats: ['Paint', 'EXT_Carpaint_Inst', 'EXT_Decals', 'DISPLAY', 'LCDSteer', 'bmwlogo'],
  },
  {
    src: 'lamborghini_huracan_gt3.glb',
    dest: 'lamborghini_huracan_gt3.glb',
    maxTris: 260000,
    preserveMats: ['EXT_Carpaint_Inst', 'DISPLAY', 'INT_DECALS', 'INT_Steer', 'EXT_Banner'],
  },
  {
    src: 'mercedes-amg_gt3_red_bull_racing.glb',
    dest: 'mercedes_amg_gt3.glb',
    maxTris: 280000,
    preserveMats: [
      'MI_Mercedes_AMG_GT3_Evo_Livery',
      'MI_Mercedes_AMG_GT3_Evo_Cockpit_Screen',
      'MI_Mercedes_AMG_GT3_Evo_Steering_Wheel_Inst',
      'MI_Mercedes_AMG_GT3_Evo_Interior_Stickers',
    ],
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

    for (const [matName, info] of savedTextures.entries()) {
      const mat = doc.getRoot().listMaterials().find((m) => m.getName() === matName);
      const tex = mat?.getBaseColorTexture?.();
      if (!tex) continue;
      try {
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
      } catch (err) {
        console.warn(`[warn] Impossibile riapplicare texture ${matName} su ${spec.dest}:`, err.message);
      }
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
  console.error('[optimize-vetture2] Errore:', err);
  process.exit(1);
});

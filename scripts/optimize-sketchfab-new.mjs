#!/usr/bin/env node
/**
 * Optimizes all 15 new `.glb` vehicles in `VETTURE .glb/sketchfab_new/{f1,wec,gt3}/`
 * into `public/assets/3d/cars/` with Draco compression (`quantizeTexcoord: 0` to preserve sharp UVs),
 * WebP textures (preserving main liveries & steering displays at crisp up to 2048px resolution),
 * and updates `manifest.json`.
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
const SRC_ROOT = path.join(PROJECT_ROOT, 'VETTURE .glb', 'sketchfab_new');
const OUT_DIR = path.join(PROJECT_ROOT, 'public', 'assets', '3d', 'cars');

const CARS = [
  // F1 (5)
  {
    src: 'f1/ferrari_312t_1976.glb',
    dest: 'ferrari_312t_1976.glb',
    maxTris: 260000,
    preserveMats: [],
  },
  {
    src: 'f1/ferrari_f2004.glb',
    dest: 'ferrari_f2004.glb',
    maxTris: 280000,
    preserveMats: [],
  },
  {
    src: 'f1/lotus_72d_1972.glb',
    dest: 'lotus_72d_1972.glb',
    maxTris: 260000,
    preserveMats: ['paint__paint', 'dashboard__dashboard', 'dashboard_nonm__dashboard', 'steeringwheel_2__steeringwheel'],
  },
  {
    src: 'f1/mclaren_mp44_1988.glb',
    dest: 'mclaren_mp44_1988.glb',
    maxTris: 280000,
    error: 0.015,
    lockBorder: false,
    preserveMats: [],
  },
  {
    src: 'f1/mclaren_mp423_2008.glb',
    dest: 'mclaren_mp423_2008.glb',
    maxTris: 260000,
    preserveMats: ['steeringwheel', 'steeringwheel_0'],
  },
  // WEC
  {
    src: 'wec/mazda_787b_1991.glb',
    dest: 'mazda_787b_1991.glb',
    maxTris: 260000,
    preserveMats: ['dashboard', 'steerrim'],
  },
  {
    src: 'wec/peugeot_9x8_evo_2024.glb',
    dest: 'peugeot_9x8_evo_2024.glb',
    maxTris: 260000,
    preserveMats: ['EXT_CARPAINT', 'INT_DECALS', 'DISPLAY'],
  },
  {
    src: 'wec/cadillac_v_series_r_2023.glb',
    dest: 'cadillac_v_series_r_2023.glb',
    maxTris: 260000,
    preserveMats: ['CARPAINT', 'EXT_DECALS', 'STEER_DISPLAY', 'STEER_DECALS'],
  },
  // GT3 (5)
  {
    src: 'gt3/ferrari_296_gt3.glb',
    dest: 'ferrari_296_gt3.glb',
    maxTris: 260000,
    preserveMats: [],
  },
  {
    src: 'gt3/porsche_992_gt3_r_2024.glb',
    dest: 'porsche_992_gt3_r_2024.glb',
    maxTris: 270000,
    preserveMats: ['DISPLAY', 'DISPLAY_SAS', 'INT_Steer', 'INT_DASH_PANEL'],
  },
  {
    src: 'gt3/bmw_m4_gt3_2022.glb',
    dest: 'bmw_m4_gt3_2022.glb',
    maxTris: 270000,
    preserveMats: ['BMW_M4GT3_2022Paint_Material', 'BMW_M4GT3_2022BadgeA_Material', 'BMW_M4GT3_2022InteriorA_Material'],
  },
  {
    src: 'gt3/audi_r8_lms_gt3_2019.glb',
    dest: 'audi_r8_lms_gt3_2019.glb',
    maxTris: 260000,
    preserveMats: ['rAudi_R8LMSGT3_2019Paint_Material1', 'rAudi_R8LMSGT3_2019BadgeA_Material1', 'rAudi_R8LMSGT3_2019InteriorA_Material1'],
  },
  {
    src: 'gt3/mclaren_720s_gt3_2020.glb',
    dest: 'mclaren_720s_gt3_2020.glb',
    maxTris: 270000,
    preserveMats: ['EXT_Carpaint_Inst', 'EXT_Decals', 'Dash', 'INT_Steer', 'INT_Steer_decals'],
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
  const onlySet = new Set(process.argv.slice(2));

  for (const spec of CARS) {
    if (onlySet.size > 0 && !onlySet.has(spec.dest) && !onlySet.has(spec.dest.replace(/\.glb$/, ''))) continue;
    const srcPath = path.join(SRC_ROOT, spec.src);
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
        savedTextures.set(mat.getName(), { bytes: Buffer.from(rawImg) });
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
      const ratio = Math.max(0.18, Math.min(0.88, spec.maxTris / Math.max(1, origTris)));
      transforms.push(
        weld(),
        simplify({
          simplifier: MeshoptSimplifier,
          ratio,
          error: spec.error ?? 0.0025,
          lockBorder: spec.lockBorder ?? true,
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
        console.warn(`[warn] Texture ${matName} su ${spec.dest}:`, err.message);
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
  console.error('[optimize-sketchfab-new] Errore:', err);
  process.exit(1);
});

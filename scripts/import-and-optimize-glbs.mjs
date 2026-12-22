#!/usr/bin/env node
/**
 * Ottimizza e comprime con Draco + resize/WebP texture i modelli `.glb`:
 * 1) Monoposto Ferrari locale `2026_ferrari_sf-26.glb` -> `public/assets/3d/cars/ferrari.glb`
 *    (salvo override esplicito in `assets_import/sketchfab/ferrari.glb`)
 * 2) Qualsiasi `.glb` depositato dall'utente in `assets_import/sketchfab/` secondo gli slot del catalogo.
 *
 * Uso: node scripts/import-and-optimize-glbs.mjs [--force]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, draco, textureCompress, weld, simplify } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';
import {
  SKETCHFAB_BY_FILENAME,
  inspectGltfMetadata,
  rebuildManifestAndCredits,
} from './asset-catalog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const IMPORT_DIR = path.join(PROJECT_ROOT, 'assets_import', 'sketchfab');
const ASSETS_ROOT = path.join(PROJECT_ROOT, 'public', 'assets', '3d');
const FORCE = process.argv.includes('--force');
const ALL_CARS = process.argv.includes('--all-cars');
const GENERATE_LOD1 = process.argv.includes('--lod1') || ALL_CARS;

const LOD0_MAX_TRIS = 300000;
const LOD1_TARGET_TRIS = 40000;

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

function countDocumentTriangles(doc) {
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

const CRITICAL_FERRARI_MATERIALS = [
  'tyre_sides',
  'discs.008',
  'sf25_decals',
  'numbers',
  'sf25_sw',
];

async function createOptimizerContext() {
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

  let sharp = null;
  try {
    sharp = (await import('sharp')).default;
  } catch {
    console.warn('[import-glb] Modulo "sharp" non disponibile: eseguo solo ottimizzazione Draco senza resize/WebP texture.');
  }

  return { io, sharp };
}

async function optimizeGlbFile({ srcPath, destPath, label, verifyFerrariMaterials = false }, ctx) {
  const srcStat = fs.statSync(srcPath);
  if (!FORCE && fs.existsSync(destPath)) {
    const destStat = fs.statSync(destPath);
    if (destStat.size > 0 && destStat.mtimeMs >= srcStat.mtimeMs) {
      console.log(`  [=] ${label}: invariato (${(destStat.size / (1024 * 1024)).toFixed(2)} MB)`);
      return {
        label,
        status: 'skipped',
        beforeBytes: srcStat.size,
        afterBytes: destStat.size,
      };
    }
  }

  const doc = await ctx.io.read(srcPath);
  const origTris = countDocumentTriangles(doc);
  stripDeadAttributes(doc);

  const transforms = [
    // Esclude MATERIAL da dedup per preservare esattamente i material.name usati da CarModel3D.js
    dedup({
      propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE],
    }),
    prune({
      keepAttributes: true,
      keepLeaves: true,
    }),
  ];

  // Preserve high-res crisp livery paint texture (e.g. Ferrari sf25_paints thin white/red double stripe)
  let savedPaintTex = null;
  if (verifyFerrariMaterials && ctx.sharp) {
    const paintMat = doc.getRoot().listMaterials().find((m) => m.getName() === 'sf25_paints');
    const paintTex = paintMat?.getBaseColorTexture?.();
    const rawImg = paintTex?.getImage?.();
    if (paintTex && rawImg) {
      savedPaintTex = {
        matName: 'sf25_paints',
        bytes: Buffer.from(rawImg),
      };
    }
  }

  if (ctx.sharp) {
    transforms.push(
      textureCompress({
        encoder: ctx.sharp,
        targetFormat: 'webp',
        resize: [1024, 1024],
        quality: 82,
      })
    );
  }

  if (origTris > LOD0_MAX_TRIS) {
    const ratio = Math.min(0.85, 250000 / Math.max(1, origTris));
    transforms.push(
      weld(),
      simplify({
        simplifier: MeshoptSimplifier,
        ratio,
        error: 0.002,
        lockBorder: true,
      })
    );
  }

  // Keep unquantized float32 UVs (quantizeTexcoord: 0) so tiled UV ranges (e.g. Ferrari sf25_paints
  // spanning [-21.79, 48.07]) do not snap onto a coarse pixel grid during Draco compression.
  transforms.push(draco({ method: 'edgebreaker', quantizeTexcoord: 0 }));

  await doc.transform(...transforms);

  if (savedPaintTex && ctx.sharp) {
    const paintMat = doc.getRoot().listMaterials().find((m) => m.getName() === savedPaintTex.matName);
    const paintTex = paintMat?.getBaseColorTexture?.();
    if (paintTex) {
      const crispWebp = await ctx.sharp(savedPaintTex.bytes)
        .webp({ lossless: true, effort: 4 })
        .toBuffer();
      paintTex.setImage(new Uint8Array(crispWebp));
      paintTex.setMimeType('image/webp');
    }
  }

  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  await ctx.io.write(destPath, doc);

  const afterStat = fs.statSync(destPath);
  const meta = inspectGltfMetadata(destPath);

  if (!meta.draco) {
    throw new Error(`Compressione Draco non rilevata nel file output ${destPath}`);
  }

  if (verifyFerrariMaterials) {
    const missing = CRITICAL_FERRARI_MATERIALS.filter((name) => !meta.materialNames.includes(name));
    if (missing.length > 0) {
      throw new Error(
        `Materiali critici mancanti dopo ottimizzazione di ${label}: ${missing.join(', ')}`
      );
    }
  }

  const beforeMB = (srcStat.size / (1024 * 1024)).toFixed(2);
  const afterMB = (afterStat.size / (1024 * 1024)).toFixed(2);
  const savedPct = (((srcStat.size - afterStat.size) / srcStat.size) * 100).toFixed(1);
  console.log(`  [+] ${label}: ${beforeMB} MB -> ${afterMB} MB (-${savedPct}%, Draco+WebP=${meta.webp})`);

  return {
    label,
    status: 'optimized',
    beforeBytes: srcStat.size,
    afterBytes: afterStat.size,
  };
}

async function main() {
  console.log(`[import-glb] Avvio ottimizzazione GLB (force=${FORCE})`);
  fs.mkdirSync(IMPORT_DIR, { recursive: true });

  const ctx = await createOptimizerContext();
  const jobs = [];

  // 1. Check override ferrari.glb nella cartella drop-in vs modello locale alla radice
  const ferrariImportPath = path.join(IMPORT_DIR, 'ferrari.glb');
  const rootFerrariPath = path.join(PROJECT_ROOT, '2026_ferrari_sf-26.glb');
  if (fs.existsSync(ferrariImportPath)) {
    jobs.push({
      srcPath: ferrariImportPath,
      destPath: path.join(ASSETS_ROOT, 'cars', 'ferrari.glb'),
      label: 'cars/ferrari.glb (override)',
      verifyFerrariMaterials: true,
    });
  } else if (fs.existsSync(rootFerrariPath)) {
    jobs.push({
      srcPath: rootFerrariPath,
      destPath: path.join(ASSETS_ROOT, 'cars', 'ferrari.glb'),
      label: 'cars/ferrari.glb (da 2026_ferrari_sf-26.glb)',
      verifyFerrariMaterials: true,
    });
  }

  // 2. Scansiona tutti gli altri .glb presenti in assets_import/sketchfab/
  const importEntries = fs.readdirSync(IMPORT_DIR, { withFileTypes: true });
  for (const entry of importEntries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.glb')) continue;
    if (entry.name.toLowerCase() === 'ferrari.glb') continue;

    const slotMeta = SKETCHFAB_BY_FILENAME.get(entry.name.toLowerCase());
    if (!slotMeta) {
      console.warn(`  [?] File sconosciuto in assets_import/sketchfab/: ${entry.name} (verrà comunque ottimizzato in models/optional/)`);
      jobs.push({
        srcPath: path.join(IMPORT_DIR, entry.name),
        destPath: path.join(ASSETS_ROOT, 'models', 'optional', entry.name),
        label: `models/optional/${entry.name}`,
        verifyFerrariMaterials: false,
      });
      continue;
    }

    const destSubdir = slotMeta.bucket === 'models/optional'
      ? path.join('models', 'optional')
      : slotMeta.bucket;
    const destFilename = slotMeta.bucket === 'helmets'
      ? `${slotMeta.slot}.glb`
      : slotMeta.filename;
    jobs.push({
      srcPath: path.join(IMPORT_DIR, entry.name),
      destPath: path.join(ASSETS_ROOT, destSubdir, destFilename),
      label: `${destSubdir}/${destFilename}`,
      verifyFerrariMaterials: false,
    });
  }

  // 3. Scansiona eventuale sottocartella dedicata `assets_import/sketchfab/helmets/<driverId>.glb`
  const helmetsImportDir = path.join(IMPORT_DIR, 'helmets');
  if (fs.existsSync(helmetsImportDir)) {
    const helmetEntries = fs.readdirSync(helmetsImportDir, { withFileTypes: true });
    for (const entry of helmetEntries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.glb')) continue;
      const baseId = path.basename(entry.name, '.glb').toLowerCase().replace(/^helmet_/, '');
      const destFilename = `${baseId}.glb`;
      jobs.push({
        srcPath: path.join(helmetsImportDir, entry.name),
        destPath: path.join(ASSETS_ROOT, 'helmets', destFilename),
        label: `helmets/${destFilename}`,
        verifyFerrariMaterials: false,
      });
    }
  }

  for (const job of jobs) {
    await optimizeGlbFile(job, ctx);
  }

  if (ALL_CARS) {
    const carsDir = path.join(ASSETS_ROOT, 'cars');
    const carsLod1Dir = path.join(ASSETS_ROOT, 'cars_lod1');
    fs.mkdirSync(carsLod1Dir, { recursive: true });
    const carEntries = fs.readdirSync(carsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.glb'))
      .sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of carEntries) {
      const carPath = path.join(carsDir, entry.name);
      const teamId = path.basename(entry.name, '.glb');
      const tmpOut = path.join(carsDir, `.${teamId}.tmp.glb`);
      await optimizeGlbFile({
        srcPath: carPath,
        destPath: tmpOut,
        label: `cars/${entry.name} (in-place)`,
        verifyFerrariMaterials: teamId === 'ferrari',
      }, ctx);
      fs.renameSync(tmpOut, carPath);

      if (GENERATE_LOD1) {
        const docLod1 = await ctx.io.read(carPath);
        const lod0Tris = countDocumentTriangles(docLod1);
        const ratio = Math.min(0.22, Math.max(0.06, LOD1_TARGET_TRIS / Math.max(1, lod0Tris)));
        const lod1Transforms = [
          weld(),
          simplify({
            simplifier: MeshoptSimplifier,
            ratio,
            error: 0.025,
            lockBorder: false,
          }),
        ];
        if (ctx.sharp) {
          lod1Transforms.push(
            textureCompress({
              encoder: ctx.sharp,
              targetFormat: 'webp',
              resize: [256, 256],
              quality: 74,
            })
          );
        }
        lod1Transforms.push(draco({ method: 'edgebreaker' }));
        await docLod1.transform(...lod1Transforms);
        const lod1Path = path.join(carsLod1Dir, entry.name);
        await ctx.io.write(lod1Path, docLod1);
        const lod1Stat = fs.statSync(lod1Path);
        console.log(`  [LOD1] cars_lod1/${entry.name}: ${lod0Tris} -> ${countDocumentTriangles(docLod1)} tris (${(lod1Stat.size / 1048576).toFixed(2)} MB)`);
      }
    }
  }

  const { manifestPath } = rebuildManifestAndCredits(PROJECT_ROOT);
  console.log(`[import-glb] Manifest e crediti aggiornati: ${manifestPath}`);
}

main().catch((err) => {
  console.error('[import-glb] Errore fatale:', err);
  process.exit(1);
});

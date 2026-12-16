#!/usr/bin/env node
/**
 * Pipeline Batch 1 Hyper3D Rodin GLB Optimizer & Manifest Updater (Fase 6).
 *
 * Prende eventuali `.glb` generati in `assets_import/rodin/<slot>.glb` (o dal percorso
 * passato con `--input`), li verifica/decima rispetto al poly-budget (5k-20k landmark,
 * 1.5k-5k edifici regionali, <=8k meccanico), comprime texture WebP (1024/2048),
 * applica Draco e aggiorna automaticamente `public/assets/3d/manifest.json`.
 *
 * Uso:
 *   node scripts/import-rodin-glbs.mjs --list
 *   node scripts/import-rodin-glbs.mjs [--force] [--dry-run] [--input dir]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, draco, textureCompress, weld, simplify } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';
import { rebuildManifestAndCredits } from './asset-catalog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DEFAULT_IMPORT_DIR = path.join(PROJECT_ROOT, 'assets_import', 'rodin');
const ASSETS_ROOT = path.join(PROJECT_ROOT, 'public', 'assets', '3d');

export const RODIN_BATCH1_CATALOG = Object.freeze([
  // 11 Iconic Landmarks (5k-20k tris budget)
  {
    slot: 'w_abudhabi_hotel',
    bucket: 'models/landmarks',
    filename: 'w_abudhabi_hotel.glb',
    trackIds: ['yas_marina_2026'],
    targetHeightM: 26,
    bboxCondition: [4.2, 1.8, 1.4],
    maxTris: 35000,
    targetTris: 30000,
    maxTex: 2048,
    foundationDepthM: 0,
    emissiveWindows: true,
    prompt: 'Yas Viceroy W Abu Dhabi hotel twin glass towers with flowing white parametric gridshell steel canopy bridge, architectural PBR',
  },
  {
    slot: 'las_vegas_sphere',
    bucket: 'models/landmarks',
    filename: 'las_vegas_sphere.glb',
    trackIds: ['las_vegas_2026'],
    targetHeightM: 58,
    bboxCondition: [1.2, 1.2, 1.0],
    maxTris: 18000,
    targetTris: 12000,
    maxTex: 2048,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'MSG Sphere Las Vegas iconic spherical geodesic LED screen arena on dark concrete podium, detailed PBR',
  },
  {
    slot: 'marina_bay_sands',
    bucket: 'models/landmarks',
    filename: 'marina_bay_sands.glb',
    trackIds: ['singapore_2026'],
    targetHeightM: 96,
    bboxCondition: [3.2, 1.0, 2.8],
    maxTris: 20000,
    targetTris: 15000,
    maxTex: 2048,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Marina Bay Sands Singapore three curved modern glass hotel towers topped by cantilevered boat-shaped SkyPark deck, architectural PBR',
  },
  {
    slot: 'singapore_flyer',
    bucket: 'models/landmarks',
    filename: 'singapore_flyer.glb',
    trackIds: ['singapore_2026'],
    targetHeightM: 76,
    bboxCondition: [1.8, 0.8, 2.0],
    maxTris: 16000,
    targetTris: 11000,
    maxTex: 1024,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Giant observation Ferris wheel with thin tension spokes, capsules and steel A-frame support base, clean architectural PBR',
  },
  {
    slot: 'silverstone_wing',
    bucket: 'models/landmarks',
    filename: 'silverstone_wing.glb',
    trackIds: ['silverstone_2026'],
    targetHeightM: 22,
    bboxCondition: [3.8, 1.2, 0.9],
    maxTris: 16000,
    targetTris: 12000,
    maxTex: 2048,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Silverstone Wing Formula 1 pit complex modern sweeping silver steel roof over glazed paddock hospitality suites, architectural PBR',
  },
  {
    slot: 'cota_tower',
    bucket: 'models/landmarks',
    filename: 'cota_tower.glb',
    trackIds: ['austin_2026'],
    targetHeightM: 68,
    bboxCondition: [1.0, 1.0, 3.0],
    maxTris: 14000,
    targetTris: 9500,
    maxTex: 1024,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Circuit of the Americas observation tower with red curved steel lattice ribs embracing glass elevator core and sky deck, PBR',
  },
  {
    slot: 'suzuka_ferris_wheel',
    bucket: 'models/landmarks',
    filename: 'suzuka_ferris_wheel.glb',
    trackIds: ['suzuka_2026'],
    targetHeightM: 58,
    bboxCondition: [1.6, 0.7, 1.8],
    maxTris: 14000,
    targetTris: 10000,
    maxTex: 1024,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Suzuka amusement park Ferris wheel with red and white steel truss rim and passenger gondolas, architectural PBR',
  },
  {
    slot: 'montreal_biosphere',
    bucket: 'models/landmarks',
    filename: 'montreal_biosphere.glb',
    trackIds: ['montreal_2026'],
    targetHeightM: 52,
    bboxCondition: [1.1, 1.1, 1.0],
    maxTris: 16000,
    targetTris: 11000,
    maxTex: 1024,
    foundationDepthM: 12,
    emissiveWindows: false,
    prompt: 'Montreal Biosphere geodesic dome lattice steel sphere museum pavilion on dark concrete base, architectural PBR',
  },
  {
    slot: 'baku_flame_towers',
    bucket: 'models/landmarks',
    filename: 'baku_flame_towers.glb',
    trackIds: ['baku_2026'],
    targetHeightM: 88,
    bboxCondition: [2.2, 1.4, 3.2],
    maxTris: 18000,
    targetTris: 13000,
    maxTex: 2048,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Baku Flame Towers trio of curved flame-shaped glass skyscrapers on tiered stone podium, architectural PBR',
  },
  {
    slot: 'hard_rock_stadium',
    bucket: 'models/landmarks',
    filename: 'hard_rock_stadium.glb',
    trackIds: ['miami_2026'],
    targetHeightM: 38,
    bboxCondition: [2.8, 2.2, 1.0],
    maxTris: 20000,
    targetTris: 14500,
    maxTex: 2048,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Hard Rock Stadium Miami modern rectangular bowl arena with four tall white corner cable-stayed roof spires and suspended canopy',
  },
  {
    slot: 'foro_sol_stadium',
    bucket: 'models/landmarks',
    filename: 'foro_sol_stadium.glb',
    trackIds: ['mexico_2026'],
    targetHeightM: 24,
    bboxCondition: [2.6, 1.8, 0.8],
    maxTris: 16000,
    targetTris: 11500,
    maxTex: 1024,
    foundationDepthM: 12,
    emissiveWindows: false,
    prompt: 'Foro Sol Mexico baseball amphitheater horseshoe concrete grandstand stadium with cantilevered sun shade roof',
  },
  // 1 Articulated Pit Mechanic
  {
    slot: 'f1_mechanic',
    bucket: 'models/garage',
    filename: 'f1_mechanic.glb',
    trackIds: ['all'],
    targetHeightM: 1.78,
    bboxCondition: [0.6, 0.4, 1.8],
    maxTris: 8000,
    targetTris: 6000,
    maxTex: 1024,
    foundationDepthM: 0,
    emissiveWindows: false,
    prompt: 'Formula 1 pit crew mechanic in fireproof racing suit and full-face pit helmet with visor and kneepads in ready A-pose, clean PBR',
  },
  // 6 Extra Regional Buildings (1.5k-5k tris budget)
  {
    slot: 'bld_riviera_a',
    bucket: 'models/buildings',
    filename: 'bld_riviera_a.glb',
    trackIds: ['monaco_2026'],
    targetHeightM: 28,
    bboxCondition: [1.4, 1.0, 2.0],
    maxTris: 5000,
    targetTris: 3500,
    maxTex: 1024,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Monte Carlo Riviera Belle Epoque Mediterranean apartment facade with cream stone balconies, shutters and terracotta roof, game-ready low-poly PBR',
  },
  {
    slot: 'bld_riviera_b',
    bucket: 'models/buildings',
    filename: 'bld_riviera_b.glb',
    trackIds: ['monaco_2026'],
    targetHeightM: 36,
    bboxCondition: [1.2, 1.0, 2.6],
    maxTris: 5000,
    targetTris: 3500,
    maxTex: 1024,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Monaco waterfront terraced luxury high-rise apartment building with wide concrete balconies and glass railings, game-ready PBR',
  },
  {
    slot: 'bld_historic_euro',
    bucket: 'models/buildings',
    filename: 'bld_historic_euro.glb',
    trackIds: ['monza_2026', 'imola', 'baku_2026', 'barcelona_2026'],
    targetHeightM: 22,
    bboxCondition: [1.6, 1.0, 1.6],
    maxTris: 5000,
    targetTris: 3500,
    maxTex: 1024,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Classic Northern Italian neoclassical Lombardy villa brick and stucco building with arched windows and pitched tiled roof, game-ready PBR',
  },
  {
    slot: 'bld_modern_tower_a',
    bucket: 'models/buildings',
    filename: 'bld_modern_tower_a.glb',
    trackIds: ['singapore_2026', 'las_vegas_2026', 'miami_2026'],
    targetHeightM: 64,
    bboxCondition: [1.0, 1.0, 3.2],
    maxTris: 5000,
    targetTris: 3500,
    maxTex: 1024,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Modern illuminated night glass commercial skyscraper tower with dark steel mullions and warm interior window glow, game-ready PBR',
  },
  {
    slot: 'bld_chalet_alpine',
    bucket: 'models/buildings',
    filename: 'bld_chalet_alpine.glb',
    trackIds: ['spielberg_2026', 'spa_2026'],
    targetHeightM: 14,
    bboxCondition: [1.8, 1.2, 1.0],
    maxTris: 5000,
    targetTris: 3500,
    maxTex: 1024,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Styrian Alpine wooden chalet motorsport hospitality lodge with overhanging timber gable roof and stone base, game-ready PBR',
  },
  {
    slot: 'bld_arabic_paddock',
    bucket: 'models/buildings',
    filename: 'bld_arabic_paddock.glb',
    trackIds: ['bahrain_2026', 'qatar_2026', 'jeddah_2026', 'yas_marina_2026'],
    targetHeightM: 18,
    bboxCondition: [2.2, 1.2, 1.2],
    maxTris: 5000,
    targetTris: 3800,
    maxTex: 1024,
    foundationDepthM: 12,
    emissiveWindows: true,
    prompt: 'Middle Eastern modern luxury motorsport paddock hospitality pavilion with white concrete mashrabiya lattice shades and dark tinted glass, PBR',
  },
]);

function countTriangles(doc) {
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

function getInputDir(argv) {
  const idx = argv.indexOf('--input');
  if (idx >= 0 && argv[idx + 1]) {
    return path.resolve(argv[idx + 1]);
  }
  return DEFAULT_IMPORT_DIR;
}

function printList(importDir) {
  console.log('\n=== HYPER3D RODIN BATCH 1 CATALOG (18 SLOT) ===');
  console.log(`Directory drop-in input: ${path.relative(PROJECT_ROOT, importDir)}\n`);
  for (const entry of RODIN_BATCH1_CATALOG) {
    const srcExists = fs.existsSync(path.join(importDir, entry.filename));
    const destExists = fs.existsSync(path.join(ASSETS_ROOT, entry.bucket, entry.filename));
    const state = destExists ? 'ATTIVO (public)' : srcExists ? 'PRONTO IN INPUT' : 'In attesa GLB';
    console.log(
      `  - ${entry.slot.padEnd(22)} | ${entry.bucket.padEnd(17)} | max ${String(entry.maxTris).padStart(5)} tris | tex ${entry.maxTex}px | ${state}`
    );
  }
  console.log('');
}

async function runImport() {
  const argv = process.argv.slice(2);
  const LIST_ONLY = argv.includes('--list');
  const FORCE = argv.includes('--force');
  const DRY_RUN = argv.includes('--dry-run');
  const importDir = getInputDir(argv);

  if (LIST_ONLY) {
    printList(importDir);
    return;
  }

  fs.mkdirSync(importDir, { recursive: true });
  const candidates = RODIN_BATCH1_CATALOG.filter((item) =>
    fs.existsSync(path.join(importDir, item.filename))
  );

  if (candidates.length === 0) {
    console.log(
      `[import-rodin-glbs] Nessun .glb trovato in ${path.relative(PROJECT_ROOT, importDir)}.`
    );
    console.log('Usa `node scripts/import-rodin-glbs.mjs --list` per vedere i 18 nomi file attesi.');
    if (!DRY_RUN) {
      rebuildManifestAndCredits(PROJECT_ROOT);
    }
    return;
  }

  await MeshoptSimplifier.ready;
  const [decoder, encoder] = await Promise.all([
    draco3d.createDecoderModule(),
    draco3d.createEncoderModule(),
  ]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': decoder,
    'draco3d.encoder': encoder,
  });

  let sharp = null;
  try {
    sharp = (await import('sharp')).default;
  } catch {
    console.warn('[import-rodin-glbs] sharp non disponibile: skip resize/WebP texture.');
  }

  let processed = 0;
  for (const item of candidates) {
    const srcPath = path.join(importDir, item.filename);
    const destPath = path.join(ASSETS_ROOT, item.bucket, item.filename);
    const srcStat = fs.statSync(srcPath);
    if (!FORCE && fs.existsSync(destPath)) {
      const destStat = fs.statSync(destPath);
      if (destStat.size > 0 && destStat.mtimeMs >= srcStat.mtimeMs) {
        console.log(`  [=] ${item.slot}: già aggiornato`);
        continue;
      }
    }

    if (DRY_RUN) {
      console.log(`  [dry-run] Elaborerei ${item.filename} -> ${item.bucket}/${item.filename}`);
      processed++;
      continue;
    }

    const doc = await io.read(srcPath);
    const origTris = countTriangles(doc);
    const transforms = [
      dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE] }),
      prune({ keepAttributes: true, keepLeaves: true }),
    ];
    if (sharp) {
      transforms.push(
        textureCompress({
          encoder: sharp,
          targetFormat: 'webp',
          resize: [item.maxTex, item.maxTex],
          quality: 90,
        })
      );
    }
    if (origTris > item.maxTris) {
      const ratio = Math.max(0.05, Math.min(0.95, item.targetTris / Math.max(1, origTris)));
      transforms.push(
        weld(),
        simplify({
          simplifier: MeshoptSimplifier,
          ratio,
          error: 0.004,
          lockBorder: true,
        })
      );
    }
    transforms.push(draco({ method: 'edgebreaker' }));
    await doc.transform(...transforms);

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    await io.write(destPath, doc);
    const finalTris = countTriangles(await io.read(destPath));
    console.log(
      `  [+] ${item.slot} -> ${item.bucket}/${item.filename} (${origTris} -> ${finalTris} tris, ${(fs.statSync(destPath).size / 1024).toFixed(0)} KB)`
    );
    processed++;
  }

  if (!DRY_RUN) {
    rebuildManifestAndCredits(PROJECT_ROOT);
    console.log(`[import-rodin-glbs] Completato (${processed} asset elaborati). Manifest aggiornato.`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  runImport().catch((err) => {
    console.error('[import-rodin-glbs] Errore:', err);
    process.exit(1);
  });
}

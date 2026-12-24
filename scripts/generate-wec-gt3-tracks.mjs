#!/usr/bin/env node
/**
 * Genera i 10 moduli ES dei nuovi circuiti WEC & GT3 in `src/tracks/wec_gt3/`
 * partendo dai dataset verificati in `data/track_coordinates/*.json`.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const IN_DIR = path.join(ROOT, 'data', 'track_coordinates');
const OUT_DIR = path.join(ROOT, 'src', 'tracks', 'wec_gt3');

const SPECS = [
  {
    srcId: 'imola',
    id: 'imola_wec',
    varName: 'IMOLA_TRACK_DATA',
    file: 'imola.js',
    gpName: '6 Ore di Imola • GP Emilia-Romagna',
    kerbStyle: 'italian',
    kerbWidth: 1.5,
    kerbProfile: 'imola_fia',
    kerbConfig: { directional: true, maxRadiusM: 220, apexLeadM: 14, apexTrailM: 15, exitLeadM: 4, exitTrailM: 38, entryMaxRadiusM: 85 },
    runoffWidth: 7.0,
    mainStraightWidth: 14.0,
    sectorSplits: [0.32, 0.65, 1],
    corners: 19,
  },
  {
    srcId: 'nurburgring_gp',
    id: 'nurburgring_gp',
    varName: 'NURBURGRING_GP_TRACK_DATA',
    file: 'nurburgring_gp.js',
    gpName: 'GT World Challenge • Nürburgring GP',
    kerbStyle: 'standard',
    kerbWidth: 1.45,
    kerbProfile: 'fia_standard',
    kerbConfig: { directional: true, maxRadiusM: 220, apexLeadM: 14, apexTrailM: 14, exitLeadM: 4, exitTrailM: 38, entryMaxRadiusM: 85 },
    runoffWidth: 7.5,
    mainStraightWidth: 15.0,
    sectorSplits: [0.33, 0.66, 1],
    corners: 15,
  },
  {
    srcId: 'nurburgring_nordschleife',
    id: 'nurburgring_nordschleife',
    varName: 'NORDSCHLEIFE_TRACK_DATA',
    file: 'nurburgring_nordschleife.js',
    gpName: '24 Ore del Nürburgring • Inferno Verde',
    kerbStyle: 'nordschleife_historic',
    kerbWidth: 0.95,
    kerbProfile: 'nordschleife_low',
    kerbConfig: { directional: true, maxRadiusM: 155, apexLeadM: 10, apexTrailM: 10, exitLeadM: 3, exitTrailM: 24, entryMaxRadiusM: 65 },
    runoffWidth: 3.5,
    mainStraightWidth: 12.0,
    sectorSplits: [0.33, 0.67, 1],
    corners: 73,
  },
  {
    srcId: 'le_mans_sarthe',
    id: 'le_mans_sarthe',
    varName: 'LE_MANS_TRACK_DATA',
    file: 'le_mans.js',
    gpName: '24 Heures du Mans • WEC',
    kerbStyle: 'le_mans_aco',
    kerbWidth: 1.6,
    kerbProfile: 'le_mans_wide',
    kerbConfig: { directional: true, maxRadiusM: 185, apexLeadM: 16, apexTrailM: 16, exitLeadM: 4, exitTrailM: 42, entryMaxRadiusM: 90 },
    runoffWidth: 6.0,
    mainStraightWidth: 14.0,
    sectorSplits: [0.31, 0.64, 1],
    corners: 38,
  },
  {
    srcId: 'bathurst_mount_panorama',
    id: 'bathurst_mount_panorama',
    varName: 'BATHURST_TRACK_DATA',
    file: 'bathurst.js',
    gpName: 'Bathurst 12 Hour • GT3',
    kerbStyle: 'bathurst_concrete',
    kerbWidth: 1.15,
    kerbProfile: 'bathurst_steep',
    kerbConfig: { directional: true, maxRadiusM: 190, apexLeadM: 12, apexTrailM: 12, exitLeadM: 3, exitTrailM: 28, entryMaxRadiusM: 70 },
    runoffWidth: 3.0,
    mainStraightWidth: 13.0,
    sectorSplits: [0.34, 0.68, 1],
    corners: 23,
  },
  {
    srcId: 'laguna_seca',
    id: 'laguna_seca',
    varName: 'LAGUNA_SECA_TRACK_DATA',
    file: 'laguna_seca.js',
    gpName: 'Monterey SportsCar Championship • Corkscrew',
    kerbStyle: 'laguna_michelin',
    kerbWidth: 1.35,
    kerbProfile: 'flat_ripple',
    kerbConfig: { directional: true, maxRadiusM: 195, apexLeadM: 13, apexTrailM: 14, exitLeadM: 4, exitTrailM: 34, entryMaxRadiusM: 80 },
    runoffWidth: 6.5,
    mainStraightWidth: 13.5,
    sectorSplits: [0.34, 0.67, 1],
    corners: 11,
  },
  {
    srcId: 'daytona_road_course',
    id: 'daytona_road_course',
    varName: 'DAYTONA_TRACK_DATA',
    file: 'daytona.js',
    gpName: 'Rolex 24 at Daytona • IMSA / GT3',
    kerbStyle: 'standard',
    kerbWidth: 1.4,
    kerbProfile: 'flat_ripple',
    kerbConfig: { directional: true, maxRadiusM: 190, apexLeadM: 14, apexTrailM: 14, exitLeadM: 4, exitTrailM: 36, entryMaxRadiusM: 85, excludeRanges: [[0.50, 0.64], [0.80, 0.995]] },
    runoffWidth: 7.5,
    mainStraightWidth: 16.0,
    sectorSplits: [0.32, 0.66, 1],
    corners: 12,
  },
  {
    srcId: 'sebring_wec',
    id: 'sebring_wec',
    varName: 'SEBRING_TRACK_DATA',
    file: 'sebring.js',
    gpName: '12 Hours of Sebring • WEC / IMSA',
    kerbStyle: 'sebring_endurance',
    kerbWidth: 1.45,
    kerbProfile: 'flat_concrete',
    kerbConfig: { directional: true, maxRadiusM: 190, apexLeadM: 14, apexTrailM: 14, exitLeadM: 4, exitTrailM: 36, entryMaxRadiusM: 80 },
    runoffWidth: 7.5,
    mainStraightWidth: 16.0,
    sectorSplits: [0.33, 0.66, 1],
    corners: 17,
  },
  {
    srcId: 'fuji_speedway',
    id: 'fuji_speedway',
    varName: 'FUJI_TRACK_DATA',
    file: 'fuji.js',
    gpName: '6 Hours of Fuji • WEC',
    kerbStyle: 'japanese',
    kerbWidth: 1.5,
    kerbProfile: 'fia_wide_smooth',
    kerbConfig: { directional: true, maxRadiusM: 225, apexLeadM: 15, apexTrailM: 15, exitLeadM: 4, exitTrailM: 40, entryMaxRadiusM: 90 },
    runoffWidth: 8.0,
    mainStraightWidth: 16.5,
    sectorSplits: [0.31, 0.63, 1],
    corners: 16,
  },
  {
    srcId: 'mugello',
    id: 'mugello',
    varName: 'MUGELLO_TRACK_DATA',
    file: 'mugello.js',
    gpName: 'Gran Premio del Mugello • GT3 / Endurance',
    kerbStyle: 'italian',
    kerbWidth: 1.55,
    kerbProfile: 'fia_wide_smooth',
    kerbConfig: { directional: true, maxRadiusM: 230, apexLeadM: 15, apexTrailM: 15, exitLeadM: 4, exitTrailM: 42, entryMaxRadiusM: 90 },
    runoffWidth: 7.5,
    mainStraightWidth: 15.0,
    sectorSplits: [0.33, 0.66, 1],
    corners: 15,
  },
];

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  let roundCounter = 1;

  for (const spec of SPECS) {
    const raw = JSON.parse(await fs.readFile(path.join(IN_DIR, `${spec.srcId}.json`), 'utf8'));
    const width = Number(raw.width || 13.5);
    const barrierOffset = Number((width * 0.5 + spec.kerbWidth + spec.runoffWidth).toFixed(1));
    const ptsLines = raw.controlPoints.map((pt) => `    [${pt[0]}, ${pt[1]}, ${pt[2]}],`).join('\n');

    const content = `/**
 * Circuito WEC / GT3 #${roundCounter}: ${raw.name} (${raw.city}, ${raw.country}).
 * Coordinate metriche reali in scala 1:1 (${raw.source.label} + ${raw.elevationSource}).
 * Lunghezza ufficiale: ${raw.officialLength} m | Dislivello ΔY: ${raw.stats.elevationDelta_m} m.
 */

export const ${spec.varName} = {
  id: '${spec.id}',
  round: ${roundCounter},
  trackSeries: 'wec_gt3',
  categories: ${JSON.stringify(raw.categories)},
  gpName: ${JSON.stringify(spec.gpName)},
  name: ${JSON.stringify(raw.name)},
  shortName: ${JSON.stringify(raw.shortName)},
  country: ${JSON.stringify(raw.country)},
  city: ${JSON.stringify(raw.city)},
  officialLength: ${raw.officialLength},
  cornersCount: ${spec.corners},
  width: ${width},
  trackWidth: ${width},
  mainStraightWidth: ${spec.mainStraightWidth},
  isStreet: false,
  kerbWidth: ${spec.kerbWidth},
  runoffWidth: ${spec.runoffWidth},
  barrierOffset: ${barrierOffset},
  kerbStyle: '${spec.kerbStyle}',
  kerbProfile: '${spec.kerbProfile}',
  kerbConfig: ${JSON.stringify(spec.kerbConfig)},
  sectorSplits: [${spec.sectorSplits.join(', ')}],
  startTransform: {
    x: 0,
    y: 0,
    z: 0,
    heading: ${raw.startTransform.heading},
  },
  controlPoints: [
${ptsLines}
  ],
};
`;

    await fs.writeFile(path.join(OUT_DIR, spec.file), content, 'utf8');
    console.log(`✓ Wrote src/tracks/wec_gt3/${spec.file} (${raw.controlPoints.length} pts, ${raw.officialLength} m)`);
    roundCounter += 1;
  }

  const imports = SPECS.map((s) => `import { ${s.varName} } from './${s.file}';`).join('\n');
  const list = SPECS.map((s) => `  ${s.varName},`).join('\n');
  const indexContent = `/**
 * Registro dei 10 circuiti iconici WEC & GT3 in scala metrica 1:1.
 */

${imports}

export const EXTRA_WEC_GT3_TRACKS = [
${list}
];
`;
  await fs.writeFile(path.join(OUT_DIR, 'index.js'), indexContent, 'utf8');
  console.log('✓ Wrote src/tracks/wec_gt3/index.js');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

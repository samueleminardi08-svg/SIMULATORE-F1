/**
 * Schede scenografiche curate 1:1 per tutti i 24 circuiti del Calendario F1 2026.
 *
 * Definisce in modo deterministico e headless-safe per ogni circuito:
 * - Categoria reale (`forest_hills`, `parkland`, `coastal_dunes`, `open_modern`, `desert_night`, `street_historic`, `street_modern`)
 * - Stile architettonico regionale (zero case europee nel deserto o chalet nei boschi di Kemmel)
 * - `buildingPolicy`: controllo zone edificio ammesse, clearance minima dall'asfalto e blocchi anti-arteffatti
 * - `vegetationPolicy`: specie botaniche corrette per bioma (zero palme a Zandvoort/Austin/Europa), densità corridoi e quinte collinari
 * - `curatedGrandstands`: tribune reali nei settori chiave di ciascun GP
 * - `sponsorBridges` & `barrierSponsors`: branding F1 2026 autentico e coerente per singolo GP
 */

export const F1_SPONSOR_PALETTE = Object.freeze({
  ROLEX: { label: 'ROLEX', bg: '#064e3b', fg: '#f8fafc', accent: '#eab308' },
  MSC_CRUISES: { label: 'MSC CRUISES', bg: '#0b1e3f', fg: '#f8fafc', accent: '#38bdf8' },
  LOUIS_VUITTON: { label: 'LOUIS VUITTON', bg: '#0f172a', fg: '#f5e6c8', accent: '#c9a66b' },
  ARAMCO: { label: 'ARAMCO', bg: '#0b4f3a', fg: '#f8fafc', accent: '#22c55e' },
  PIRELLI: { label: 'PIRELLI', bg: '#111827', fg: '#facc15', accent: '#dc2626' },
  DHL: { label: 'DHL', bg: '#facc15', fg: '#b91c1c', accent: '#b91c1c' },
  QATAR_AIRWAYS: { label: 'QATAR AIRWAYS', bg: '#5c0632', fg: '#f8fafc', accent: '#e2e8f0' },
  CRYPTO_COM: { label: 'CRYPTO.COM', bg: '#091a3c', fg: '#f8fafc', accent: '#0ea5e9' },
  AWS: { label: 'AWS', bg: '#131921', fg: '#f8fafc', accent: '#f97316' },
  LENOVO: { label: 'LENOVO', bg: '#18181b', fg: '#f8fafc', accent: '#dc2626' },
  AMEX: { label: 'AMERICAN EXPRESS', bg: '#006fcf', fg: '#f8fafc', accent: '#bae6fd' },
  HEINEKEN: { label: 'HEINEKEN 0.0', bg: '#064e3b', fg: '#f8fafc', accent: '#38bdf8' },
  TAG_HEUER: { label: 'TAG HEUER', bg: '#0f172a', fg: '#f8fafc', accent: '#dc2626' },
  SANTANDER: { label: 'SANTANDER', bg: '#991b1b', fg: '#f8fafc', accent: '#f8fafc' },
  ETIHAD: { label: 'ETIHAD AIRWAYS', bg: '#1c1917', fg: '#f5d08a', accent: '#d97706' },
  GULF_AIR: { label: 'GULF AIR', bg: '#450a0a', fg: '#f5d08a', accent: '#eab308' },
  SINGAPORE_AIR: { label: 'SINGAPORE AIRLINES', bg: '#0f1c3f', fg: '#fbbf24', accent: '#f59e0b' },
});

function bridge(frac, sponsorKey, gpTag = null) {
  const s = F1_SPONSOR_PALETTE[sponsorKey] || F1_SPONSOR_PALETTE.PIRELLI;
  return {
    frac,
    brand: gpTag ? `${s.label}  •  ${gpTag}` : s.label,
    sponsorKey,
    bgHex: s.bg,
    textHex: s.fg,
    accentHex: s.accent,
  };
}

function gs(frac, side, bays, style, name) {
  return { frac, side, bays, style, name };
}

/**
 * Risolve il lato laterale reale (`+1` o `-1`) di una tribuna curata o landmark
 * rispetto alla pista: `'opposite_pit'`, `'pit'`, `'outer'` (esterno circuito/curva), `'inner'`.
 */
export function resolveTrackSideSign(trackSurface, sample, sideSpec) {
  if (sideSpec === 1 || sideSpec === -1) return sideSpec;
  const pitSide = trackSurface?.pitLane?.sideSign ?? 1;
  if (sideSpec === 'opposite_pit') return -pitSide;
  if (sideSpec === 'pit') return pitSide;
  if ((sideSpec === 'outer' || sideSpec === 'inner') && sample && trackSurface?.samples?.length) {
    let cx = 0;
    let cz = 0;
    const samples = trackSurface.samples;
    const n = samples.length;
    for (let i = 0; i < n; i++) {
      cx += samples[i].x;
      cz += samples[i].z;
    }
    cx /= n;
    cz /= n;
    const vx = sample.x - cx;
    const vz = sample.z - cz;
    const dot = vx * sample.nx + vz * sample.nz;
    const outerSign = dot >= 0 ? 1 : -1;
    return sideSpec === 'outer' ? outerSign : -outerSign;
  }
  return -pitSide;
}

function normalizeFrac(f) {
  return ((f % 1) + 1) % 1;
}

/**
 * Verifica se una frazione normalizzata `[0..1)` ricade in almeno un intervallo `[start, end]`,
 * supportando anche intervalli che attraversano il traguardo (`start > end`, es. `[0.93, 0.14]`).
 * @param {number} frac
 * @param {Array<[number, number]> | null | undefined} ranges
 */
export function isFractionInRanges(frac, ranges) {
  if (!Array.isArray(ranges) || ranges.length === 0) return true;
  const f = normalizeFrac(frac);
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (!Array.isArray(r) || r.length < 2) continue;
    const start = normalizeFrac(r[0]);
    const end = normalizeFrac(r[1]);
    if (start <= end) {
      if (f >= start && f <= end) return true;
    } else if (f >= start || f <= end) {
      return true;
    }
  }
  return false;
}

/**
 * Verifica se una frazione + lato (`+1` sinistro, `-1` destro) corrisponde a una zona aperta senza bosco fittissimo a bordo pista.
 */
export function isOpenCorridorAt(profile, frac, side) {
  const zones = profile?.vegetationPolicy?.openCorridorZones;
  if (!Array.isArray(zones) || zones.length === 0) return false;
  const f = normalizeFrac(frac);
  for (let i = 0; i < zones.length; i++) {
    const [rawStart, rawEnd, zoneSide = 0] = zones[i];
    if (zoneSide !== 0 && zoneSide !== side) continue;
    const start = normalizeFrac(rawStart);
    const end = normalizeFrac(rawEnd);
    const inRange = start <= end ? f >= start && f <= end : f >= start || f <= end;
    if (inRange) return true;
  }
  return false;
}

export const TRACK_SCENERY_PROFILES = Object.freeze({
  spa_2026: {
    trackId: 'spa_2026',
    category: 'forest_hills',
    architectureStyle: 'alpine',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 16,
      minTrackClearanceM: 58,
      allowedBuildingZones: [[0.94, 0.145]],
      paddockZoneFracs: [0.97, 0.015],
      allowedStyles: ['alpine', 'paddock_club', 'media_center'],
    },
    vegetationPolicy: {
      profile: 'conifer_forest',
      speciesNear: ['fir_tree_01', 'pine_tree_01', 'fir_tree_01', 'tree_small_02'],
      speciesFar: ['fir_tree_lod1', 'pine_tree_lod1'],
      targetTreeCount: 3300,
      corridorSpacingM: 5.5,
      nearDepthMaxM: 28,
      midDepthMaxM: 112,
      ridgeDepthMaxM: 245,
      allowFerns: true,
      fernMax: 280,
      rockMax: 72,
      forestFloorTint: 0x35502b,
      hillTint: 0x2f4826,
      openCorridorZones: [
        [0.955, 0.045, 0],
        [0.055, 0.135, -1],
      ],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 7, 'main', 'Tribune Gold 1 Pit Straight'),
      gs(0.025, 'outer', 5, 'main', 'Tribune La Source'),
      gs(0.068, 'pit', 6, 'main', 'Grandstand Silver 1'),
      gs(0.112, 'opposite_pit', 7, 'open', 'Tribune Gold 3 Eau Rouge'),
      gs(0.145, 'pit', 5, 'open', 'Tribune Raidillon'),
      gs(0.560, 'outer', 4, 'open', 'Tribune Pouhon'),
      gs(0.938, 'outer', 5, 'main', 'Tribune Bus Stop Chicane'),
    ],
    sponsorBridges: [
      bridge(0.082, 'MSC_CRUISES', 'EAU ROUGE'),
      bridge(0.215, 'LOUIS_VUITTON', '#BELGIANGP'),
      bridge(0.760, 'ROLEX', 'BLANCHIMONT'),
    ],
    barrierSponsors: ['ROLEX', 'MSC_CRUISES', 'LOUIS_VUITTON', 'ARAMCO', 'PIRELLI'],
  },

  monza_2026: {
    trackId: 'monza_2026',
    category: 'forest_hills',
    architectureStyle: 'paddock_club',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 16,
      minTrackClearanceM: 56,
      allowedBuildingZones: [[0.94, 0.06]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['paddock_club', 'media_center', 'historic_euro'],
    },
    vegetationPolicy: {
      profile: 'park_forest',
      speciesNear: ['tree_small_02', 'pine_tree_01', 'fir_tree_01', 'mediterranean_cypress'],
      speciesFar: ['deciduous_tree_lod1', 'pine_tree_lod1'],
      targetTreeCount: 2800,
      corridorSpacingM: 6.0,
      nearDepthMaxM: 28,
      midDepthMaxM: 110,
      ridgeDepthMaxM: 230,
      allowFerns: true,
      fernMax: 240,
      rockMax: 44,
      forestFloorTint: 0x3b592c,
      hillTint: 0x344f27,
      openCorridorZones: [[0.955, 0.055, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 8, 'main', 'Tribuna Centrale Monza'),
      gs(0.042, 'outer', 5, 'main', 'Tribuna Prima Variante'),
      gs(0.560, 'inner', 5, 'open', 'Tribuna Ascari'),
      gs(0.845, 'outer', 6, 'main', 'Tribuna Parabolica Alboreto'),
    ],
    sponsorBridges: [
      bridge(0.165, 'PIRELLI', '#ITALIANGP'),
      bridge(0.495, 'ARAMCO', 'MONZA'),
      bridge(0.755, 'MSC_CRUISES', 'RETTIFILO'),
    ],
    barrierSponsors: ['PIRELLI', 'MSC_CRUISES', 'ARAMCO', 'DHL', 'LENOVO'],
  },

  red_bull_ring_2026: {
    trackId: 'red_bull_ring_2026',
    category: 'forest_hills',
    architectureStyle: 'alpine',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 16,
      minTrackClearanceM: 56,
      allowedBuildingZones: [[0.94, 0.06], [0.38, 0.44]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['alpine', 'paddock_club', 'media_center'],
    },
    vegetationPolicy: {
      profile: 'conifer_forest',
      speciesNear: ['fir_tree_01', 'pine_tree_01', 'fir_tree_01', 'tree_small_02'],
      speciesFar: ['fir_tree_lod1', 'pine_tree_lod1'],
      targetTreeCount: 2500,
      corridorSpacingM: 6.0,
      nearDepthMaxM: 28,
      midDepthMaxM: 115,
      ridgeDepthMaxM: 245,
      allowFerns: true,
      fernMax: 240,
      rockMax: 68,
      forestFloorTint: 0x39562c,
      hillTint: 0x334d28,
      openCorridorZones: [[0.94, 0.05, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 7, 'main', 'Start-Ziel Grandstand'),
      gs(0.085, 'outer', 6, 'open', 'Nord Tribune Steiermark'),
      gs(0.240, 'outer', 5, 'open', 'Remus Curve Stand'),
      gs(0.680, 'outer', 6, 'main', 'Red Bull Tribüne Mitte'),
      gs(0.875, 'outer', 5, 'open', 'Rindt Stand'),
    ],
    sponsorBridges: [
      bridge(0.145, 'ROLEX', '#AUSTRIANGP'),
      bridge(0.625, 'DHL', 'SPIELBERG'),
      bridge(0.840, 'HEINEKEN', 'RED BULL RING'),
    ],
    barrierSponsors: ['ROLEX', 'DHL', 'HEINEKEN', 'ARAMCO', 'PIRELLI'],
  },

  suzuka_2026: {
    trackId: 'suzuka_2026',
    category: 'forest_hills',
    architectureStyle: 'skyline_campus',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 22,
      minTrackClearanceM: 54,
      allowedBuildingZones: [[0.92, 0.06], [0.74, 0.82]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['paddock_club', 'media_center', 'modern_glass', 'skyline_campus'],
    },
    vegetationPolicy: {
      profile: 'park_forest',
      speciesNear: ['pine_tree_01', 'tree_small_02', 'fir_tree_01'],
      speciesFar: ['pine_tree_lod1', 'deciduous_tree_lod1'],
      targetTreeCount: 2700,
      corridorSpacingM: 6.2,
      nearDepthMaxM: 26,
      midDepthMaxM: 105,
      ridgeDepthMaxM: 220,
      allowFerns: true,
      fernMax: 220,
      rockMax: 52,
      forestFloorTint: 0x3b582e,
      hillTint: 0x36502b,
      openCorridorZones: [[0.95, 0.04, 0], [0.76, 0.83, -1]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 8, 'main', 'Main Grandstand V1/V2'),
      gs(0.055, 'outer', 5, 'open', 'First Corner Grandstand B1'),
      gs(0.885, 'outer', 6, 'main', 'Casio Triangle Stand Q'),
    ],
    sponsorBridges: [
      bridge(0.125, 'LENOVO', '#JAPANESEGP'),
      bridge(0.465, 'ARAMCO', 'SUZUKA'),
      bridge(0.765, 'PIRELLI', '130R'),
    ],
    barrierSponsors: ['LENOVO', 'PIRELLI', 'ARAMCO', 'DHL', 'AWS'],
  },

  interlagos_2026: {
    trackId: 'interlagos_2026',
    category: 'forest_hills',
    architectureStyle: 'skyline_campus',
    buildingPolicy: {
      allowProceduralPerimeter: true,
      maxOsmBuildings: 55,
      minTrackClearanceM: 58,
      allowedBuildingZones: null,
      paddockZoneFracs: [0.96, 0.02],
      allowedStyles: ['modern_glass', 'skyline_campus', 'paddock_club'],
      urbanMinDistM: 110,
    },
    vegetationPolicy: {
      profile: 'park_forest',
      speciesNear: ['tree_small_02', 'pine_tree_01', 'island_tree_01'],
      speciesFar: ['deciduous_tree_lod1', 'pine_tree_lod1'],
      targetTreeCount: 2200,
      corridorSpacingM: 6.5,
      nearDepthMaxM: 26,
      midDepthMaxM: 98,
      ridgeDepthMaxM: 195,
      allowFerns: true,
      fernMax: 180,
      rockMax: 40,
      forestFloorTint: 0x3c5b2f,
      hillTint: 0x355029,
      openCorridorZones: [[0.94, 0.05, 0], [0.06, 0.14, 1]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 8, 'main', 'Arquibancada A Main Straight'),
      gs(0.045, 'outer', 6, 'open', 'Setor M Senna S'),
      gs(0.120, 'outer', 5, 'open', 'Curva do Sol Stand'),
      gs(0.260, 'outer', 5, 'open', 'Arquibancada R Reta Oposta'),
      gs(0.865, 'outer', 6, 'main', 'Setor B Subida dos Boxes'),
    ],
    sponsorBridges: [
      bridge(0.205, 'LENOVO', '#SAOPAULOGP'),
      bridge(0.560, 'ROLEX', 'INTERLAGOS'),
      bridge(0.835, 'MSC_CRUISES', 'JUNCAO'),
    ],
    barrierSponsors: ['LENOVO', 'MSC_CRUISES', 'ROLEX', 'PIRELLI', 'DHL'],
  },

  hungaroring_2026: {
    trackId: 'hungaroring_2026',
    category: 'forest_hills',
    architectureStyle: 'paddock_club',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 16,
      minTrackClearanceM: 58,
      allowedBuildingZones: [[0.94, 0.05]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['paddock_club', 'media_center', 'modern_glass'],
    },
    vegetationPolicy: {
      profile: 'park_forest',
      speciesNear: ['tree_small_02', 'pine_tree_01', 'fir_tree_01'],
      speciesFar: ['deciduous_tree_lod1', 'pine_tree_lod1'],
      targetTreeCount: 2400,
      corridorSpacingM: 6.2,
      nearDepthMaxM: 28,
      midDepthMaxM: 112,
      ridgeDepthMaxM: 230,
      allowFerns: true,
      fernMax: 220,
      rockMax: 44,
      forestFloorTint: 0x3f5b2d,
      hillTint: 0x395228,
      openCorridorZones: [[0.95, 0.04, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 8, 'main', 'Super Gold Grandstand'),
      gs(0.055, 'outer', 5, 'open', 'Bronze / Silver T1'),
      gs(0.905, 'outer', 5, 'main', 'Apex / Last Corner Stand'),
    ],
    sponsorBridges: [
      bridge(0.180, 'DHL', '#HUNGARIANGP'),
      bridge(0.540, 'ARAMCO', 'BUDAPEST'),
      bridge(0.860, 'PIRELLI', 'HUNGARORING'),
    ],
    barrierSponsors: ['DHL', 'PIRELLI', 'ARAMCO', 'ROLEX', 'HEINEKEN'],
  },

  silverstone_2026: {
    trackId: 'silverstone_2026',
    category: 'parkland',
    architectureStyle: 'paddock_club',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 24,
      minTrackClearanceM: 58,
      allowedBuildingZones: [[0.92, 0.07], [0.68, 0.78]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['paddock_club', 'media_center', 'modern_glass'],
    },
    vegetationPolicy: {
      profile: 'park_groves',
      speciesNear: ['tree_small_02', 'pine_tree_01'],
      speciesFar: ['deciduous_tree_lod1', 'pine_tree_lod1'],
      targetTreeCount: 1900,
      corridorSpacingM: 7.5,
      nearDepthMaxM: 28,
      midDepthMaxM: 105,
      ridgeDepthMaxM: 210,
      allowFerns: true,
      fernMax: 160,
      rockMax: 30,
      forestFloorTint: 0x3f5e2e,
      hillTint: 0x3a562a,
      openCorridorZones: [[0.93, 0.06, 0], [0.46, 0.56, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 8, 'main', 'Hamilton Straight Grandstand'),
      gs(0.885, 'outer', 7, 'main', 'Club Corner Grandstand'),
    ],
    sponsorBridges: [
      bridge(0.115, 'ARAMCO', '#BRITISHGP'),
      bridge(0.515, 'PIRELLI', 'HANGAR STRAIGHT'),
      bridge(0.840, 'ROLEX', 'SILVERSTONE'),
    ],
    barrierSponsors: ['ARAMCO', 'PIRELLI', 'ROLEX', 'DHL', 'AWS'],
  },

  barcelona_2026: {
    trackId: 'barcelona_2026',
    category: 'parkland',
    architectureStyle: 'paddock_club',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 20,
      minTrackClearanceM: 58,
      allowedBuildingZones: [[0.92, 0.06]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['paddock_club', 'media_center', 'modern_glass'],
    },
    vegetationPolicy: {
      profile: 'mediterranean_park',
      speciesNear: ['mediterranean_cypress', 'pine_tree_01', 'tree_small_02'],
      speciesFar: ['pine_tree_lod1', 'deciduous_tree_lod1'],
      targetTreeCount: 1950,
      corridorSpacingM: 7.2,
      nearDepthMaxM: 28,
      midDepthMaxM: 108,
      ridgeDepthMaxM: 220,
      allowFerns: true,
      fernMax: 150,
      rockMax: 45,
      forestFloorTint: 0x4b6232,
      hillTint: 0x455a2e,
      openCorridorZones: [[0.94, 0.05, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 8, 'main', 'Tribuna Principal'),
      gs(0.825, 'outer', 6, 'open', 'Tribuna Estadio'),
    ],
    sponsorBridges: [
      bridge(0.155, 'ARAMCO', '#SPANISHGP'),
      bridge(0.545, 'PIRELLI', 'CATALUNYA'),
      bridge(0.875, 'SANTANDER', 'MONTMELO'),
    ],
    barrierSponsors: ['ARAMCO', 'SANTANDER', 'PIRELLI', 'MSC_CRUISES', 'DHL'],
  },

  montreal_2026: {
    trackId: 'montreal_2026',
    category: 'parkland',
    architectureStyle: 'modern_glass',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 18,
      minTrackClearanceM: 56,
      allowedBuildingZones: [[0.93, 0.05]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['paddock_club', 'media_center', 'modern_glass'],
    },
    vegetationPolicy: {
      profile: 'park_forest',
      speciesNear: ['tree_small_02', 'pine_tree_01', 'fir_tree_01'],
      speciesFar: ['deciduous_tree_lod1', 'pine_tree_lod1'],
      targetTreeCount: 2100,
      corridorSpacingM: 6.5,
      nearDepthMaxM: 26,
      midDepthMaxM: 96,
      ridgeDepthMaxM: 185,
      allowFerns: true,
      fernMax: 190,
      rockMax: 34,
      forestFloorTint: 0x3b582c,
      hillTint: 0x355028,
      openCorridorZones: [[0.94, 0.05, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 7, 'main', 'Grandstand 1 Start/Finish'),
      gs(0.065, 'outer', 5, 'open', 'Senna Corner Stand 11/12'),
      gs(0.560, 'outer', 6, 'main', 'Epingle Hairpin Grandstands'),
      gs(0.895, 'outer', 6, 'main', 'Wall of Champions Stand'),
    ],
    sponsorBridges: [
      bridge(0.240, 'AWS', '#CANADIANGP'),
      bridge(0.680, 'PIRELLI', 'NOTRE-DAME'),
      bridge(0.835, 'HEINEKEN', 'MONTREAL'),
    ],
    barrierSponsors: ['AWS', 'HEINEKEN', 'PIRELLI', 'ROLEX', 'DHL'],
  },

  albert_park_2026: {
    trackId: 'albert_park_2026',
    category: 'parkland',
    architectureStyle: 'skyline_campus',
    buildingPolicy: {
      allowProceduralPerimeter: true,
      maxOsmBuildings: 58,
      minTrackClearanceM: 64,
      allowedBuildingZones: null,
      paddockZoneFracs: [0.96, 0.02],
      allowedStyles: ['modern_glass', 'skyline_campus', 'paddock_club'],
      urbanMinDistM: 120,
    },
    vegetationPolicy: {
      profile: 'park_groves',
      speciesNear: ['tree_small_02', 'island_tree_01', 'pine_tree_01'],
      speciesFar: ['deciduous_tree_lod1', 'pine_tree_lod1'],
      targetTreeCount: 2200,
      corridorSpacingM: 6.6,
      nearDepthMaxM: 28,
      midDepthMaxM: 105,
      ridgeDepthMaxM: 205,
      allowFerns: true,
      fernMax: 180,
      rockMax: 30,
      forestFloorTint: 0x3c5b2f,
      hillTint: 0x36522b,
      openCorridorZones: [[0.95, 0.04, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 8, 'main', 'Fangio Grandstand'),
      gs(0.055, 'outer', 5, 'open', 'Brabham & Jones T1'),
      gs(0.390, 'outer', 5, 'open', 'Clark & Waite Lakeside'),
      gs(0.625, 'outer', 5, 'main', 'Ascari Chicane Stand'),
      gs(0.865, 'outer', 6, 'main', 'Prost & Schumacher Stand'),
    ],
    sponsorBridges: [
      bridge(0.165, 'ROLEX', '#AUSGP'),
      bridge(0.470, 'QATAR_AIRWAYS', 'MELBOURNE'),
      bridge(0.785, 'PIRELLI', 'ALBERT PARK'),
    ],
    barrierSponsors: ['ROLEX', 'QATAR_AIRWAYS', 'PIRELLI', 'HEINEKEN', 'DHL'],
  },

  austin_2026: {
    trackId: 'austin_2026',
    category: 'parkland',
    architectureStyle: 'modern_glass',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 22,
      minTrackClearanceM: 58,
      allowedBuildingZones: [[0.93, 0.06], [0.48, 0.56]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['paddock_club', 'media_center', 'modern_glass'],
    },
    vegetationPolicy: {
      profile: 'texas_scrub',
      speciesNear: ['tree_small_02', 'island_tree_01'],
      speciesFar: ['deciduous_tree_lod1'],
      targetTreeCount: 820,
      corridorSpacingM: 11.0,
      nearDepthMaxM: 28,
      midDepthMaxM: 96,
      ridgeDepthMaxM: 190,
      allowFerns: true,
      fernMax: 110,
      rockMax: 52,
      forestFloorTint: 0x5c6639,
      hillTint: 0x555e35,
      openCorridorZones: [[0.94, 0.08, 0], [0.46, 0.60, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 8, 'main', 'Main Grandstand COTA'),
      gs(0.065, 'outer', 6, 'main', 'Turn 1 Big Red Hill'),
      gs(0.245, 'outer', 5, 'open', 'Turn 6/9 S-Curves'),
      gs(0.515, 'outer', 6, 'main', 'Turn 12 Braking Zone'),
      gs(0.680, 'outer', 5, 'open', 'Turn 15 Stadium Complex'),
    ],
    sponsorBridges: [
      bridge(0.115, 'PIRELLI', '#USGP'),
      bridge(0.455, 'MSC_CRUISES', 'COTA BACKSTRAIGHT'),
      bridge(0.840, 'AMEX', 'AUSTIN'),
    ],
    barrierSponsors: ['PIRELLI', 'AMEX', 'MSC_CRUISES', 'ARAMCO', 'AWS'],
  },

  zandvoort_2026: {
    trackId: 'zandvoort_2026',
    category: 'coastal_dunes',
    architectureStyle: 'paddock_club',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 24,
      minTrackClearanceM: 54,
      allowedBuildingZones: [[0.93, 0.06]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['paddock_club', 'media_center'],
    },
    vegetationPolicy: {
      profile: 'coastal_dunes',
      speciesNear: ['tree_small_02'],
      speciesFar: ['deciduous_tree_lod1'],
      targetTreeCount: 280,
      corridorSpacingM: 18.0,
      nearDepthMaxM: 32,
      midDepthMaxM: 110,
      ridgeDepthMaxM: 210,
      allowFerns: true,
      fernMax: 140,
      rockMax: 32,
      forestFloorTint: 0x9e9268,
      hillTint: 0xb7a77b,
      openCorridorZones: [[0.92, 0.10, 0], [0.78, 0.90, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 7, 'main', 'Main Grandstand Pit'),
      gs(0.075, 'outer', 6, 'main', 'Tarzanbocht East Stand'),
      gs(0.295, 'outer', 5, 'open', 'Hugenholtz / Scheivlak Stand'),
      gs(0.695, 'outer', 7, 'main', 'Arena Orange Bowl Stand'),
      gs(0.895, 'outer', 5, 'open', 'Arie Luyendyk Banking'),
    ],
    sponsorBridges: [
      bridge(0.150, 'HEINEKEN', '#DUTCHGP'),
      bridge(0.560, 'ARAMCO', 'ZANDVOORT'),
    ],
    barrierSponsors: ['HEINEKEN', 'ARAMCO', 'PIRELLI', 'ROLEX', 'DHL'],
  },

  miami_2026: {
    trackId: 'miami_2026',
    category: 'open_modern',
    architectureStyle: 'modern_glass',
    buildingPolicy: {
      allowProceduralPerimeter: true,
      maxOsmBuildings: 48,
      minTrackClearanceM: 50,
      allowedBuildingZones: [[0.92, 0.14], [0.42, 0.62]],
      paddockZoneFracs: [0.96, 0.02],
      allowedStyles: ['modern_glass', 'skyline_campus', 'paddock_club'],
      urbanMinDistM: 76,
    },
    vegetationPolicy: {
      profile: 'coastal_palm',
      speciesNear: ['palm_tree', 'island_tree_01', 'tree_small_02'],
      speciesFar: ['palm_tree_lod1', 'deciduous_tree_lod1'],
      targetTreeCount: 680,
      corridorSpacingM: 10.5,
      nearDepthMaxM: 28,
      midDepthMaxM: 92,
      ridgeDepthMaxM: 170,
      allowFerns: true,
      fernMax: 120,
      rockMax: 12,
      forestFloorTint: 0x4b7438,
      hillTint: 0x456934,
      openCorridorZones: [[0.94, 0.06, 0], [0.22, 0.34, 1]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 7, 'main', 'Start/Finish Grandstand'),
      gs(0.065, 'outer', 6, 'main', 'Turn 1 North Grandstand'),
      gs(0.285, 'inner', 6, 'open', 'MIA Marina Club Stand'),
      gs(0.640, 'outer', 6, 'main', 'Turn 18 South Campus Stand'),
      gs(0.840, 'outer', 5, 'open', 'Beach / Hard Rock Stand'),
    ],
    sponsorBridges: [
      bridge(0.145, 'CRYPTO_COM', 'MIAMI GP'),
      bridge(0.555, 'MSC_CRUISES', 'HARD ROCK STADIUM'),
      bridge(0.790, 'AMEX', 'MIAMI'),
    ],
    barrierSponsors: ['CRYPTO_COM', 'AMEX', 'MSC_CRUISES', 'PIRELLI', 'AWS'],
  },

  shanghai_2026: {
    trackId: 'shanghai_2026',
    category: 'open_modern',
    architectureStyle: 'skyline_campus',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 28,
      minTrackClearanceM: 54,
      allowedBuildingZones: [[0.93, 0.07], [0.68, 0.80]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['modern_glass', 'skyline_campus', 'paddock_club'],
    },
    vegetationPolicy: {
      profile: 'park_groves',
      speciesNear: ['tree_small_02', 'pine_tree_01'],
      speciesFar: ['deciduous_tree_lod1', 'pine_tree_lod1'],
      targetTreeCount: 820,
      corridorSpacingM: 10.5,
      nearDepthMaxM: 28,
      midDepthMaxM: 96,
      ridgeDepthMaxM: 185,
      allowFerns: true,
      fernMax: 110,
      rockMax: 24,
      forestFloorTint: 0x456235,
      hillTint: 0x3f5931,
      openCorridorZones: [[0.94, 0.06, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 9, 'main', 'Main Grandstand Shanghai'),
      gs(0.085, 'outer', 5, 'open', 'Turn 1 Snail Complex'),
      gs(0.735, 'outer', 6, 'main', 'Turn 14 Hairpin Stand'),
    ],
    sponsorBridges: [
      bridge(0.160, 'LENOVO', '#CHINESEGP'),
      bridge(0.675, 'PIRELLI', 'SHANGHAI'),
      bridge(0.880, 'DHL', 'SAIC'),
    ],
    barrierSponsors: ['LENOVO', 'PIRELLI', 'DHL', 'ARAMCO', 'ROLEX'],
  },

  mexico_2026: {
    trackId: 'mexico_2026',
    category: 'open_modern',
    architectureStyle: 'skyline_campus',
    buildingPolicy: {
      allowProceduralPerimeter: true,
      maxOsmBuildings: 56,
      minTrackClearanceM: 54,
      allowedBuildingZones: null,
      paddockZoneFracs: [0.96, 0.02],
      allowedStyles: ['skyline_campus', 'modern_glass', 'paddock_club'],
      urbanMinDistM: 105,
    },
    vegetationPolicy: {
      profile: 'park_groves',
      speciesNear: ['tree_small_02', 'pine_tree_01', 'mediterranean_cypress'],
      speciesFar: ['deciduous_tree_lod1', 'pine_tree_lod1'],
      targetTreeCount: 980,
      corridorSpacingM: 9.0,
      nearDepthMaxM: 28,
      midDepthMaxM: 96,
      ridgeDepthMaxM: 175,
      allowFerns: true,
      fernMax: 120,
      rockMax: 18,
      forestFloorTint: 0x455f32,
      hillTint: 0x40582f,
      openCorridorZones: [[0.94, 0.05, 0], [0.76, 0.87, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 8, 'main', 'Main Grandstand Pit'),
      gs(0.085, 'outer', 6, 'main', 'Gradas Zona Azul T1'),
      gs(0.805, 'outer', 7, 'main', 'Foro Sol Estadio GNP'),
      gs(0.835, 'inner', 7, 'main', 'Foro Sol Sul'),
    ],
    sponsorBridges: [
      bridge(0.180, 'HEINEKEN', '#MEXICOGP'),
      bridge(0.560, 'PIRELLI', 'HERMANOS RODRIGUEZ'),
      bridge(0.885, 'AMEX', 'FORO SOL'),
    ],
    barrierSponsors: ['HEINEKEN', 'AMEX', 'PIRELLI', 'ARAMCO', 'DHL'],
  },

  monaco_2026: {
    trackId: 'monaco_2026',
    category: 'street_historic',
    architectureStyle: 'riviera',
    buildingPolicy: {
      allowProceduralPerimeter: true,
      maxOsmBuildings: 175,
      minTrackClearanceM: 18,
      allowedBuildingZones: null,
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['riviera', 'paddock_club'],
      urbanMinDistM: 22,
    },
    vegetationPolicy: {
      profile: 'mediterranean_street',
      speciesNear: ['palm_tree', 'mediterranean_cypress', 'tree_small_02'],
      speciesFar: ['palm_tree_lod1', 'mediterranean_cypress', 'deciduous_tree_lod1'],
      targetTreeCount: 220,
      corridorSpacingM: 15.0,
      nearDepthMaxM: 24,
      midDepthMaxM: 70,
      ridgeDepthMaxM: 140,
      allowFerns: false,
      fernMax: 0,
      rockMax: 16,
      forestFloorTint: 0x5c6858,
      hillTint: 0x6f7368,
      openCorridorZones: [[0.50, 0.60, 0], [0.64, 0.88, -1]],
    },
    curatedGrandstands: [
      gs(0.055, 'outer', 4, 'street', 'Tribune Sainte Devote A'),
      gs(0.240, 'outer', 4, 'street', 'Tribune Casino B'),
      gs(0.715, 'outer', 5, 'street', 'Tribune Piscine L/O'),
      gs(0.825, 'outer', 5, 'street', 'Tribune Rascasse T/K'),
    ],
    sponsorBridges: [
      bridge(0.115, 'TAG_HEUER', 'MONACO GP'),
      bridge(0.680, 'LOUIS_VUITTON', 'MONTE CARLO'),
      bridge(0.895, 'ROLEX', 'RASTEAU'),
    ],
    barrierSponsors: ['TAG_HEUER', 'LOUIS_VUITTON', 'ROLEX', 'MSC_CRUISES', 'ARAMCO'],
  },

  baku_2026: {
    trackId: 'baku_2026',
    category: 'street_historic',
    architectureStyle: 'baku_mix',
    buildingPolicy: {
      allowProceduralPerimeter: true,
      maxOsmBuildings: 135,
      minTrackClearanceM: 20,
      allowedBuildingZones: null,
      paddockZoneFracs: [0.96, 0.02],
      allowedStyles: ['baku_mix', 'historic_euro', 'modern_glass', 'skyline_campus'],
      urbanMinDistM: 24,
    },
    vegetationPolicy: {
      profile: 'urban_boulevard',
      speciesNear: ['mediterranean_cypress', 'tree_small_02', 'palm_tree'],
      speciesFar: ['deciduous_tree_lod1', 'palm_tree_lod1'],
      targetTreeCount: 220,
      corridorSpacingM: 16.0,
      nearDepthMaxM: 26,
      midDepthMaxM: 75,
      ridgeDepthMaxM: 140,
      allowFerns: false,
      fernMax: 0,
      rockMax: 10,
      forestFloorTint: 0x5d645d,
      hillTint: 0x6a6e66,
      openCorridorZones: [[0.94, 0.05, 0], [0.46, 0.56, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 6, 'street', 'Absheron Main Grandstand'),
      gs(0.065, 'outer', 5, 'street', 'Azneft / T1 Grandstand'),
      gs(0.510, 'outer', 4, 'street', 'Philharmonia / Castle Stand'),
      gs(0.890, 'outer', 5, 'street', 'Giz Galasi Seafront Stand'),
    ],
    sponsorBridges: [
      bridge(0.140, 'QATAR_AIRWAYS', '#AZERBAIJANGP'),
      bridge(0.775, 'ARAMCO', 'BAKU BOULEVARD'),
      bridge(0.920, 'PIRELLI', 'BAKU'),
    ],
    barrierSponsors: ['QATAR_AIRWAYS', 'ARAMCO', 'PIRELLI', 'DHL', 'CRYPTO_COM'],
  },

  singapore_2026: {
    trackId: 'singapore_2026',
    category: 'street_modern',
    architectureStyle: 'modern_glass',
    buildingPolicy: {
      allowProceduralPerimeter: true,
      maxOsmBuildings: 140,
      minTrackClearanceM: 22,
      allowedBuildingZones: null,
      paddockZoneFracs: [0.96, 0.02],
      allowedStyles: ['modern_glass', 'skyline_campus', 'paddock_club'],
      urbanMinDistM: 26,
    },
    vegetationPolicy: {
      profile: 'coastal_palm',
      speciesNear: ['palm_tree', 'island_tree_01', 'tree_small_02'],
      speciesFar: ['palm_tree_lod1', 'deciduous_tree_lod1'],
      targetTreeCount: 280,
      corridorSpacingM: 13.0,
      nearDepthMaxM: 26,
      midDepthMaxM: 72,
      ridgeDepthMaxM: 130,
      allowFerns: false,
      fernMax: 0,
      rockMax: 0,
      forestFloorTint: 0x3b4f42,
      hillTint: 0x34463b,
      openCorridorZones: [[0.94, 0.05, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 7, 'street', 'Pit Grandstand Marina'),
      gs(0.165, 'outer', 5, 'street', 'Stamford & Padang Stand'),
      gs(0.560, 'outer', 6, 'street', 'Connaught / Esplanade Stand'),
      gs(0.765, 'outer', 6, 'street', 'Bayfront Grandstand'),
    ],
    sponsorBridges: [
      bridge(0.145, 'SINGAPORE_AIR', 'MARINA BAY'),
      bridge(0.610, 'HEINEKEN', '#SINGAPOREGP'),
      bridge(0.840, 'CRYPTO_COM', 'NIGHT RACE'),
    ],
    barrierSponsors: ['SINGAPORE_AIR', 'HEINEKEN', 'CRYPTO_COM', 'ROLEX', 'DHL'],
  },

  las_vegas_2026: {
    trackId: 'las_vegas_2026',
    category: 'street_modern',
    architectureStyle: 'vegas_resort',
    buildingPolicy: {
      allowProceduralPerimeter: true,
      maxOsmBuildings: 165,
      minTrackClearanceM: 22,
      allowedBuildingZones: null,
      paddockZoneFracs: [0.96, 0.02],
      allowedStyles: ['vegas_resort', 'modern_glass', 'skyline_campus'],
      urbanMinDistM: 28,
    },
    vegetationPolicy: {
      profile: 'urban_boulevard',
      speciesNear: ['palm_tree'],
      speciesFar: ['palm_tree_lod1'],
      targetTreeCount: 140,
      corridorSpacingM: 22.0,
      nearDepthMaxM: 28,
      midDepthMaxM: 68,
      ridgeDepthMaxM: 120,
      allowFerns: false,
      fernMax: 0,
      rockMax: 0,
      forestFloorTint: 0x414854,
      hillTint: 0x3c414b,
      openCorridorZones: [[0.94, 0.05, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 7, 'street', 'East Harmon Pit Stand'),
      gs(0.240, 'outer', 5, 'street', 'MSG Sphere Zone Stand'),
      gs(0.540, 'outer', 6, 'street', 'Las Vegas Strip Bellagio Stand'),
      gs(0.835, 'outer', 5, 'street', 'South Koval Stand'),
    ],
    sponsorBridges: [
      bridge(0.195, 'HEINEKEN', 'LAS VEGAS GP'),
      bridge(0.520, 'AMEX', 'THE STRIP'),
      bridge(0.810, 'PIRELLI', 'LAS VEGAS'),
    ],
    barrierSponsors: ['HEINEKEN', 'AMEX', 'PIRELLI', 'CRYPTO_COM', 'LENOVO'],
  },

  jeddah_2026: {
    trackId: 'jeddah_2026',
    category: 'street_modern',
    architectureStyle: 'modern_glass',
    buildingPolicy: {
      allowProceduralPerimeter: true,
      maxOsmBuildings: 115,
      minTrackClearanceM: 24,
      allowedBuildingZones: null,
      paddockZoneFracs: [0.96, 0.02],
      allowedStyles: ['modern_glass', 'skyline_campus', 'arabic_paddock'],
      urbanMinDistM: 32,
    },
    vegetationPolicy: {
      profile: 'coastal_palm',
      speciesNear: ['palm_tree', 'island_tree_01'],
      speciesFar: ['palm_tree_lod1'],
      targetTreeCount: 190,
      corridorSpacingM: 18.0,
      nearDepthMaxM: 28,
      midDepthMaxM: 76,
      ridgeDepthMaxM: 140,
      allowFerns: false,
      fernMax: 0,
      rockMax: 12,
      forestFloorTint: 0x5c5b4f,
      hillTint: 0x535248,
      openCorridorZones: [[0.94, 0.05, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 7, 'street', 'Main Grandstand Corniche'),
      gs(0.065, 'outer', 5, 'street', 'Central Grandstand T1/T2'),
      gs(0.455, 'outer', 5, 'street', 'Turn 13 Hairpin Stand'),
      gs(0.895, 'outer', 5, 'street', 'Final Hairpin T27 Stand'),
    ],
    sponsorBridges: [
      bridge(0.180, 'ARAMCO', '#SAUDIARABIANGP'),
      bridge(0.560, 'ROLEX', 'JEDDAH CORNICHE'),
      bridge(0.835, 'PIRELLI', 'RED SEA'),
    ],
    barrierSponsors: ['ARAMCO', 'ROLEX', 'PIRELLI', 'DHL', 'MSC_CRUISES'],
  },

  madrid_2026: {
    trackId: 'madrid_2026',
    category: 'street_modern',
    architectureStyle: 'modern_glass',
    buildingPolicy: {
      allowProceduralPerimeter: true,
      maxOsmBuildings: 130,
      minTrackClearanceM: 22,
      allowedBuildingZones: null,
      paddockZoneFracs: [0.96, 0.02],
      allowedStyles: ['modern_glass', 'skyline_campus', 'paddock_club'],
      urbanMinDistM: 28,
    },
    vegetationPolicy: {
      profile: 'urban_boulevard',
      speciesNear: ['tree_small_02', 'mediterranean_cypress'],
      speciesFar: ['deciduous_tree_lod1'],
      targetTreeCount: 240,
      corridorSpacingM: 15.0,
      nearDepthMaxM: 26,
      midDepthMaxM: 76,
      ridgeDepthMaxM: 150,
      allowFerns: false,
      fernMax: 0,
      rockMax: 10,
      forestFloorTint: 0x5e664b,
      hillTint: 0x595e48,
      openCorridorZones: [[0.94, 0.05, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 7, 'street', 'Tribuna Principal IFEMA'),
      gs(0.215, 'outer', 5, 'street', 'Valdebebas Fast Section'),
      gs(0.545, 'outer', 6, 'street', 'La Monumental Banked Bowl'),
      gs(0.840, 'outer', 5, 'street', 'IFEMA Pavilions Stand'),
    ],
    sponsorBridges: [
      bridge(0.145, 'SANTANDER', 'MADRID GP'),
      bridge(0.495, 'ARAMCO', 'LA MONUMENTAL'),
      bridge(0.790, 'PIRELLI', 'IFEMA MADRID'),
    ],
    barrierSponsors: ['SANTANDER', 'PIRELLI', 'ARAMCO', 'AWS', 'DHL'],
  },

  bahrain_2026: {
    trackId: 'bahrain_2026',
    category: 'desert_night',
    architectureStyle: 'arabic_paddock',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 24,
      minTrackClearanceM: 54,
      allowedBuildingZones: [[0.93, 0.07], [0.42, 0.50]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['arabic_paddock', 'paddock_club', 'media_center'],
    },
    vegetationPolicy: {
      profile: 'desert_oasis',
      speciesNear: ['palm_tree', 'island_tree_01'],
      speciesFar: ['palm_tree_lod1'],
      targetTreeCount: 95,
      corridorSpacingM: 24.0,
      nearDepthMaxM: 32,
      midDepthMaxM: 84,
      ridgeDepthMaxM: 140,
      allowFerns: false,
      fernMax: 0,
      rockMax: 58,
      forestFloorTint: 0x8f7c5c,
      hillTint: 0x806e50,
      openCorridorZones: [[0.10, 0.90, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 8, 'main', 'Main Grandstand Sakhir'),
      gs(0.085, 'outer', 6, 'main', 'Turn 1 Grandstand'),
      gs(0.445, 'inner', 5, 'open', 'Oasis Grandstand'),
      gs(0.895, 'outer', 5, 'open', 'Victory Stand'),
    ],
    sponsorBridges: [
      bridge(0.140, 'GULF_AIR', 'BAHRAIN GP'),
      bridge(0.560, 'ARAMCO', 'SAKHIR'),
      bridge(0.835, 'PIRELLI', 'BAHRAIN'),
    ],
    barrierSponsors: ['GULF_AIR', 'ARAMCO', 'PIRELLI', 'ROLEX', 'DHL'],
  },

  qatar_2026: {
    trackId: 'qatar_2026',
    category: 'desert_night',
    architectureStyle: 'arabic_paddock',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 22,
      minTrackClearanceM: 56,
      allowedBuildingZones: [[0.93, 0.07]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['arabic_paddock', 'paddock_club', 'modern_glass'],
    },
    vegetationPolicy: {
      profile: 'desert_oasis',
      speciesNear: ['palm_tree', 'island_tree_01'],
      speciesFar: ['palm_tree_lod1'],
      targetTreeCount: 80,
      corridorSpacingM: 26.0,
      nearDepthMaxM: 30,
      midDepthMaxM: 80,
      ridgeDepthMaxM: 140,
      allowFerns: false,
      fernMax: 0,
      rockMax: 52,
      forestFloorTint: 0x948060,
      hillTint: 0x857255,
      openCorridorZones: [[0.10, 0.90, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 8, 'main', 'Lusail Main Grandstand'),
      gs(0.065, 'outer', 6, 'main', 'North Turn 1 Grandstand'),
      gs(0.460, 'outer', 5, 'open', 'Lusail Hills T10 Stand'),
      gs(0.915, 'outer', 5, 'main', 'Turn 16 Grandstand'),
    ],
    sponsorBridges: [
      bridge(0.135, 'QATAR_AIRWAYS', '#QATARGP'),
      bridge(0.560, 'ARAMCO', 'LUSAIL'),
      bridge(0.865, 'PIRELLI', 'LUSAIL NIGHT'),
    ],
    barrierSponsors: ['QATAR_AIRWAYS', 'PIRELLI', 'ARAMCO', 'ROLEX', 'LENOVO'],
  },

  yas_marina_2026: {
    trackId: 'yas_marina_2026',
    category: 'desert_night',
    architectureStyle: 'arabic_paddock',
    buildingPolicy: {
      allowProceduralPerimeter: false,
      maxOsmBuildings: 28,
      minTrackClearanceM: 52,
      allowedBuildingZones: [[0.93, 0.06], [0.64, 0.84]],
      paddockZoneFracs: [0.97, 0.02],
      allowedStyles: ['arabic_paddock', 'modern_glass', 'paddock_club'],
    },
    vegetationPolicy: {
      profile: 'desert_oasis',
      speciesNear: ['palm_tree', 'island_tree_01'],
      speciesFar: ['palm_tree_lod1'],
      targetTreeCount: 110,
      corridorSpacingM: 20.0,
      nearDepthMaxM: 30,
      midDepthMaxM: 85,
      ridgeDepthMaxM: 145,
      allowFerns: false,
      fernMax: 0,
      rockMax: 34,
      forestFloorTint: 0x8d7b5d,
      hillTint: 0x7c6c52,
      openCorridorZones: [[0.08, 0.62, 0]],
    },
    curatedGrandstands: [
      gs(0.985, 'opposite_pit', 8, 'main', 'Main Grandstand Yas Marina'),
      gs(0.245, 'outer', 6, 'main', 'North Grandstand Hairpin'),
      gs(0.395, 'outer', 6, 'main', 'West Grandstand Marsa'),
      gs(0.845, 'outer', 5, 'open', 'Marina Sunset Stand'),
    ],
    sponsorBridges: [
      bridge(0.310, 'ETIHAD', 'ABU DHABI GP'),
      bridge(0.510, 'PIRELLI', 'YAS MARINA'),
      bridge(0.860, 'ROLEX', 'YAS ISLAND'),
    ],
    barrierSponsors: ['ETIHAD', 'PIRELLI', 'ROLEX', 'ARAMCO', 'MSC_CRUISES'],
  },
});

/**
 * Restituisce la scheda scenografica curata per un circuito (oggetto track o trackId).
 * @param {string | { id?: string, isStreet?: boolean }} trackOrId
 */
export function getTrackSceneryProfile(trackOrId) {
  const id = typeof trackOrId === 'string' ? trackOrId : trackOrId?.id;
  if (id && TRACK_SCENERY_PROFILES[id]) {
    return TRACK_SCENERY_PROFILES[id];
  }
  const isStreet = typeof trackOrId === 'object' && Boolean(trackOrId?.isStreet);
  return isStreet ? TRACK_SCENERY_PROFILES.madrid_2026 : TRACK_SCENERY_PROFILES.silverstone_2026;
}

/**
 * Stili visuali dedicati per ciascuno dei 24 circuiti F1 2026:
 * - Tipo e colori delle vie di fuga esterne (asfalto striato tipo Spa/Austin/Miami, ghiaia PBR, grembiuli Italia)
 * - Branding sponsor per i muretti/barriere bordo pista
 * - Tinta folla tribune (Tifosi rossi a Monza, Orange Army a Spa/Zandvoort/Austria, ecc.)
 */

import { F1_SPONSOR_PALETTE, TRACK_SCENERY_PROFILES } from './TrackSceneryProfiles.js';

export const TRACK_VISUAL_STYLES = {
  spa_2026: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#2c313a',
    runoffStripes: ['#b91c1c', '#eab308', '#18181b'],
    barrierBrand: 'ROLEX  •  #BELGIANGP',
    barrierAccent: '#065f46',
    crowdTintHex: 0xffe4d0,
    kerbOverride: ['#eab308', '#b91c1c', '#18181b'],
    retainingWallStyle: 'rock_embankment',
    architectureStyle: 'alpine',
  },
  monza_2026: {
    runoffMode: 'italian_apron_gravel',
    runoffBase: '#4b5058',
    runoffStripes: ['#15803d', '#e5e7eb', '#b91c1c'],
    barrierBrand: '#ITALIANGP  •  PIRELLI',
    barrierAccent: '#111827',
    crowdTintHex: 0xffc8c8,
  },
  silverstone_2026: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#333942',
    runoffStripes: ['#1d4ed8', '#e5e7eb', '#dc2626'],
    barrierBrand: 'ARAMCO  •  #BRITISHGP',
    barrierAccent: '#0f172a',
    crowdTintHex: 0xf8fafc,
  },
  red_bull_ring_2026: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#343a44',
    runoffStripes: ['#dc2626', '#f8fafc'],
    barrierBrand: 'ROLEX  •  #AUSTRIANGP',
    barrierAccent: '#1e293b',
    crowdTintHex: 0xffe0b8,
  },
  zandvoort_2026: {
    runoffMode: 'gravel',
    runoffBase: '#8f8474',
    runoffStripes: ['#ea580c', '#f8fafc'],
    barrierBrand: 'HEINEKEN  •  #DUTCHGP',
    barrierAccent: '#064e3b',
    crowdTintHex: 0xffcba4,
  },
  miami_2026: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#1b6e8c',
    runoffStripes: ['#0ea5e9', '#ec4899', '#f8fafc'],
    barrierBrand: 'CRYPTO.COM  •  MIAMI GP',
    barrierAccent: '#0c4a6e',
    crowdTintHex: 0xfef3c7,
  },
  austin_2026: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#2f3540',
    runoffStripes: ['#dc2626', '#f8fafc', '#1d4ed8'],
    barrierBrand: 'PIRELLI  •  #USGP',
    barrierAccent: '#1e293b',
    crowdTintHex: 0xf8fafc,
  },
  yas_marina_2026: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#1e3a5f',
    runoffStripes: ['#0284c7', '#e2e8f0'],
    barrierBrand: 'ETIHAD  •  ABU DHABI GP',
    barrierAccent: '#0f172a',
    crowdTintHex: 0xf1f5f9,
  },
  bahrain_2026: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#333942',
    runoffStripes: ['#b91c1c', '#f1f5f9'],
    barrierBrand: 'GULF AIR  •  BAHRAIN GP',
    barrierAccent: '#7f1d1d',
    crowdTintHex: 0xf8fafc,
  },
  qatar_2026: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#343a44',
    runoffStripes: ['#881337', '#f1f5f9'],
    barrierBrand: 'QATAR AIRWAYS  •  LUSAIL',
    barrierAccent: '#4c0519',
    crowdTintHex: 0xf8fafc,
  },
  suzuka_2026: {
    runoffMode: 'gravel',
    runoffBase: '#7d7870',
    runoffStripes: ['#dc2626', '#f8fafc'],
    barrierBrand: 'LENOVO  •  #JAPANESEGP',
    barrierAccent: '#111827',
    crowdTintHex: 0xf8fafc,
  },
  albert_park_2026: {
    runoffMode: 'gravel',
    runoffBase: '#6b6d6e',
    runoffStripes: ['#15803d', '#eab308'],
    barrierBrand: 'ROLEX  •  #AUSGP',
    barrierAccent: '#064e3b',
    crowdTintHex: 0xf8fafc,
  },
  barcelona_2026: {
    runoffMode: 'gravel',
    runoffBase: '#7a7267',
    runoffStripes: ['#dc2626', '#eab308'],
    barrierBrand: 'ARAMCO  •  #SPANISHGP',
    barrierAccent: '#1e293b',
    crowdTintHex: 0xfef2f2,
  },
  hungaroring_2026: {
    runoffMode: 'gravel',
    runoffBase: '#6f6c66',
    runoffStripes: ['#16a34a', '#f8fafc', '#dc2626'],
    barrierBrand: 'DHL  •  #HUNGARIANGP',
    barrierAccent: '#111827',
    crowdTintHex: 0xf8fafc,
  },
  interlagos_2026: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#333942',
    runoffStripes: ['#16a34a', '#facc15', '#f8fafc'],
    barrierBrand: 'LENOVO  •  #SAOPAULOGP',
    barrierAccent: '#14532d',
    crowdTintHex: 0xfef9c3,
  },
  montreal_2026: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#333942',
    runoffStripes: ['#dc2626', '#f8fafc'],
    barrierBrand: 'AWS  •  #CANADIANGP',
    barrierAccent: '#111827',
    crowdTintHex: 0xf8fafc,
  },
  shanghai_2026: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#333942',
    runoffStripes: ['#dc2626', '#eab308'],
    barrierBrand: 'LENOVO  •  #CHINESEGP',
    barrierAccent: '#7f1d1d',
    crowdTintHex: 0xf8fafc,
  },
  mexico_2026: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#333942',
    runoffStripes: ['#16a34a', '#f8fafc', '#dc2626'],
    barrierBrand: 'HEINEKEN  •  #MEXICOGP',
    barrierAccent: '#14532d',
    crowdTintHex: 0xfef9c3,
  },
  monaco_2026: {
    runoffMode: 'street',
    runoffBase: '#2b303a',
    runoffStripes: ['#dc2626', '#f8fafc'],
    barrierBrand: 'TAG HEUER  •  MONACO GP',
    barrierAccent: '#0f172a',
    crowdTintHex: 0xf8fafc,
  },
  baku_2026: {
    runoffMode: 'street',
    runoffBase: '#2d333d',
    runoffStripes: ['#0284c7', '#dc2626', '#16a34a'],
    barrierBrand: 'QATAR AIRWAYS  •  BAKU',
    barrierAccent: '#0c4a6e',
    crowdTintHex: 0xf8fafc,
  },
  singapore_2026: {
    runoffMode: 'street',
    runoffBase: '#2a303a',
    runoffStripes: ['#dc2626', '#f8fafc'],
    barrierBrand: 'SINGAPORE AIRLINES  •  F1',
    barrierAccent: '#1e293b',
    crowdTintHex: 0xf8fafc,
  },
  las_vegas_2026: {
    runoffMode: 'street',
    runoffBase: '#262b34',
    runoffStripes: ['#dc2626', '#e2e8f0'],
    barrierBrand: 'HEINEKEN  •  LAS VEGAS GP',
    barrierAccent: '#090d16',
    crowdTintHex: 0xf8fafc,
  },
  jeddah_2026: {
    runoffMode: 'street',
    runoffBase: '#2b313c',
    runoffStripes: ['#15803d', '#f8fafc'],
    barrierBrand: 'ARAMCO  •  JEDDAH CORNICHE',
    barrierAccent: '#064e3b',
    crowdTintHex: 0xf8fafc,
  },
  madrid_2026: {
    runoffMode: 'street',
    runoffBase: '#2f3540',
    runoffStripes: ['#dc2626', '#facc15'],
    barrierBrand: 'SANTANDER  •  MADRID GP',
    barrierAccent: '#7f1d1d',
    crowdTintHex: 0xf8fafc,
  },

  // === 10 Circuiti Iconici WEC & GT3 ===
  imola_wec: {
    runoffMode: 'italian_apron_gravel',
    runoffBase: '#4c5158',
    runoffStripes: ['#15803d', '#e5e7eb', '#b91c1c'],
    barrierBrand: 'IMOLA  •  6H WEC',
    barrierAccent: '#111827',
    crowdTintHex: 0xffd0d0,
    kerbOverride: ['#1a7440', '#e5e7eb', '#c41e2a'],
  },
  nurburgring_gp: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#333942',
    runoffStripes: ['#dc2626', '#f8fafc'],
    barrierBrand: 'NÜRBURGRING  •  GT3',
    barrierAccent: '#0f172a',
    crowdTintHex: 0xf8fafc,
  },
  nurburgring_nordschleife: {
    runoffMode: 'gravel',
    runoffBase: '#5d5f60',
    runoffStripes: ['#b62b26', '#e2e8f0'],
    barrierBrand: 'ADAC 24H  •  NORDSCHLEIFE',
    barrierAccent: '#111827',
    crowdTintHex: 0xf8fafc,
    kerbOverride: ['#b62b26', '#d6dae0'],
  },
  le_mans_sarthe: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#2d3340',
    runoffStripes: ['#1b4f9c', '#e5b818', '#f8fafc'],
    barrierBrand: '24 HEURES DU MANS  •  ACO',
    barrierAccent: '#0b1e3f',
    crowdTintHex: 0xfef9c3,
    kerbOverride: ['#1b4f9c', '#e5b818'],
  },
  bathurst_mount_panorama: {
    runoffMode: 'street',
    runoffBase: '#343a44',
    runoffStripes: ['#c41e2a', '#f8fafc'],
    barrierBrand: 'BATHURST 12H  •  REPCO',
    barrierAccent: '#18181b',
    crowdTintHex: 0xf8fafc,
    kerbOverride: ['#c41e2a', '#e4e7ec'],
  },
  laguna_seca: {
    runoffMode: 'gravel',
    runoffBase: '#9d9078',
    runoffStripes: ['#1d5fa7', '#e5b818'],
    barrierBrand: 'WEATHERTECH  •  LAGUNA SECA',
    barrierAccent: '#0f172a',
    crowdTintHex: 0xfef3c7,
    kerbOverride: ['#1d5fa7', '#e5b818'],
  },
  daytona_road_course: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#2d3440',
    runoffStripes: ['#dc2626', '#f8fafc', '#1d4ed8'],
    barrierBrand: 'ROLEX 24  •  DAYTONA',
    barrierAccent: '#064e3b',
    crowdTintHex: 0xf8fafc,
  },
  sebring_wec: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#636569',
    runoffStripes: ['#b92b27', '#e2e8f0', '#1d4ed8'],
    barrierBrand: 'MOBIL 1  •  12H SEBRING',
    barrierAccent: '#1e293b',
    crowdTintHex: 0xf8fafc,
    kerbOverride: ['#b92b27', '#d8dce2', '#1d4ed8', '#d8dce2'],
  },
  fuji_speedway: {
    runoffMode: 'striped_asphalt',
    runoffBase: '#323842',
    runoffStripes: ['#dc2626', '#f8fafc'],
    barrierBrand: 'FUJI SPEEDWAY  •  6H WEC',
    barrierAccent: '#111827',
    crowdTintHex: 0xf8fafc,
  },
  mugello: {
    runoffMode: 'italian_apron_gravel',
    runoffBase: '#50545a',
    runoffStripes: ['#1a7440', '#f8fafc', '#c41e2a'],
    barrierBrand: 'MUGELLO  •  GT3',
    barrierAccent: '#7f1d1d',
    crowdTintHex: 0xffd2d2,
    kerbOverride: ['#1a7440', '#e5e7eb', '#c41e2a'],
  },
};

function enrichVisualStyle(id, baseStyle) {
  const profile = TRACK_SCENERY_PROFILES[id];
  const sponsorKeys = profile?.barrierSponsors || ['PIRELLI', 'ARAMCO', 'ROLEX', 'DHL'];
  const barrierSponsors = sponsorKeys.map(
    (k) => F1_SPONSOR_PALETTE[k] || F1_SPONSOR_PALETTE.PIRELLI
  );
  return {
    ...baseStyle,
    barrierSponsors,
    bridgeSponsors: profile?.sponsorBridges || [],
  };
}

export function getTrackVisualStyle(trackData, biome = null) {
  const id = trackData?.id || '';
  if (TRACK_VISUAL_STYLES[id]) {
    return enrichVisualStyle(id, TRACK_VISUAL_STYLES[id]);
  }
  const isStreet = Boolean(trackData?.isStreet || biome?.biomeId === 'urban_street');
  return enrichVisualStyle(id, {
    runoffMode: isStreet ? 'street' : 'gravel',
    runoffBase: isStreet ? '#2e343e' : '#6f6c66',
    runoffStripes: ['#dc2626', '#f8fafc'],
    barrierBrand: 'FORMULA 1  •  2026',
    barrierAccent: '#111827',
    crowdTintHex: 0xf8fafc,
  });
}

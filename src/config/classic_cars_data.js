/**
 * Catalogo centralizzato scuderie e vetture storiche / WEC / GT3 selezionabili
 * nel GARAGE senza inquinare `F1_2026_TEAMS` / `F1_2026_DRIVERS` (che governano Carriera 2026,
 * Classifica Ufficiale, 11 box pit-lane e griglia bot).
 */
import { F1_2026_DRIVERS, F1_2026_TEAMS } from './f1_2026_data.js';

export const TEAM_MODELS_STORAGE_KEY = 'gioco_f1_team_models_v1';
export const FERRARI_MODEL_KEY_STORAGE = 'gioco_f1_ferrari_model_v1';

/**
 * Categorie principali del GARAGE.
 */
export const GARAGE_CATEGORIES = Object.freeze([
  Object.freeze({
    id: 'f1',
    label: 'FORMULA 1',
    shortLabel: 'F1',
    badge: '2026 + CLASSIC',
    subtitle: '11 scuderie ufficiali 2026 e monoposto storiche F1.',
    accent: '#e10600',
  }),
  Object.freeze({
    id: 'wec',
    label: 'WEC',
    shortLabel: 'WEC',
    badge: 'ENDURANCE • LE MANS',
    subtitle: 'Hypercar e prototipi endurance da 24 Ore.',
    accent: '#f59e0b',
  }),
  Object.freeze({
    id: 'gt3',
    label: 'GT3',
    shortLabel: 'GT3',
    badge: 'GT3 & TOURING 24H',
    subtitle: 'Gran Turismo da competizione e vetture 24 Ore.',
    accent: '#38bdf8',
  }),
]);

/**
 * Scuderie e costruttori aggiuntivi visibili nelle rispettive categorie del GARAGE.
 */
export const CLASSIC_TEAMS = Object.freeze({
  renault: Object.freeze({
    id: 'renault',
    name: 'Renault F1 Team',
    primaryColor: '#facc15',
    secondaryColor: '#0ea5e9',
    wingColor: '#0284c7',
    pace: 0.990,
    isClassic: true,
    defaultModel: 'r25',
    badgeLabel: '2005',
    driverGloveTeamId: 'renault',
  }),
  alfa_romeo: Object.freeze({
    id: 'alfa_romeo',
    name: 'Alfa Romeo',
    primaryColor: '#b91c1c',
    secondaryColor: '#166534',
    wingColor: '#f8fafc',
    pace: 0.960,
    isClassic: true,
    defaultModel: 't33_2',
    badgeLabel: 'ITALIA',
    driverGloveTeamId: 'alfa_romeo',
  }),
  bugatti: Object.freeze({
    id: 'bugatti',
    name: 'Bugatti',
    primaryColor: '#0284c7',
    secondaryColor: '#1e3a8a',
    wingColor: '#f8fafc',
    pace: 0.970,
    isClassic: true,
    defaultModel: 'eb110_lm',
    badgeLabel: 'LE MANS',
    driverGloveTeamId: 'bugatti',
  }),
  lamborghini: Object.freeze({
    id: 'lamborghini',
    name: 'Lamborghini',
    primaryColor: '#65a30d',
    secondaryColor: '#0f172a',
    wingColor: '#facc15',
    pace: 0.972,
    isClassic: true,
    defaultModel: 'huracan_gt3',
    badgeLabel: 'GT3',
    driverGloveTeamId: 'lamborghini',
  }),
  mercedes_amg: Object.freeze({
    id: 'mercedes_amg',
    name: 'Mercedes-AMG GT3',
    primaryColor: '#0f172a',
    secondaryColor: '#e11d48',
    wingColor: '#facc15',
    pace: 0.974,
    isClassic: true,
    defaultModel: 'amg_gt3',
    badgeLabel: 'GT3 EVO',
    driverGloveTeamId: 'mercedes_amg',
  }),
  bmw: Object.freeze({
    id: 'bmw',
    name: 'BMW M Motorsport',
    primaryColor: '#0284c7',
    secondaryColor: '#eab308',
    wingColor: '#dc2626',
    pace: 0.968,
    isClassic: true,
    defaultModel: 'm3_touring_24h',
    badgeLabel: '24H',
    driverGloveTeamId: 'bmw',
  }),
  lotus: Object.freeze({
    id: 'lotus',
    name: 'Team Lotus',
    primaryColor: '#64748b',
    secondaryColor: '#0284c7',
    wingColor: '#facc15',
    pace: 0.985,
    isClassic: true,
    defaultModel: 'lotus_72d',
    badgeLabel: '1972',
    driverGloveTeamId: 'lotus',
  }),
  porsche: Object.freeze({
    id: 'porsche',
    name: 'Porsche Motorsport',
    primaryColor: '#f8fafc',
    secondaryColor: '#dc2626',
    wingColor: '#0f172a',
    pace: 0.978,
    isClassic: true,
    defaultModel: '992_gt3_r',
    badgeLabel: 'GT3',
    driverGloveTeamId: 'porsche',
  }),
  mazda: Object.freeze({
    id: 'mazda',
    name: 'Mazdaspeed',
    primaryColor: '#f97316',
    secondaryColor: '#15803d',
    wingColor: '#f8fafc',
    pace: 0.974,
    isClassic: true,
    defaultModel: '787b',
    badgeLabel: 'LE MANS',
    driverGloveTeamId: 'mazda',
  }),
  peugeot: Object.freeze({
    id: 'peugeot',
    name: 'Peugeot Sport',
    primaryColor: '#1e293b',
    secondaryColor: '#84cc16',
    wingColor: '#f8fafc',
    pace: 0.976,
    isClassic: true,
    defaultModel: '9x8_evo',
    badgeLabel: 'HYPERCAR',
    driverGloveTeamId: 'peugeot',
  }),
  corvette: Object.freeze({
    id: 'corvette',
    name: 'Corvette Racing',
    primaryColor: '#facc15',
    secondaryColor: '#0f172a',
    wingColor: '#dc2626',
    pace: 0.976,
    isClassic: true,
    defaultModel: 'c8r_gt3',
    badgeLabel: 'GT3',
    driverGloveTeamId: 'corvette',
  }),
});

export const ALL_SELECTABLE_TEAMS = Object.freeze({
  ...F1_2026_TEAMS,
  ...CLASSIC_TEAMS,
});

/**
 * Modelli selezionabili per ogni marca, ciascuno assegnato alla propria categoria (`f1`, `wec`, `gt3`).
 */
export const CAR_MODELS_BY_TEAM = Object.freeze({
  ferrari: Object.freeze([
    Object.freeze({
      id: 'sf26',
      label: 'SF-26 (2026)',
      shortLabel: 'SF-26',
      year: 2026,
      category: 'f1',
      templateKey: 'ferrari',
      is2026Default: true,
      paceLabel: 'PASSO TELAIO 2026: 99.5%',
      driverTeamId: 'ferrari',
    }),
    Object.freeze({
      id: 'sf71h',
      label: 'SF71H (2018)',
      shortLabel: 'SF71H',
      year: 2018,
      category: 'f1',
      templateKey: 'ferrari_sf71h',
      is2026Default: false,
      paceLabel: 'F1 CLASSIC • STAGIONE 2018',
      driverTeamId: 'ferrari',
    }),
    Object.freeze({
      id: 'f60',
      label: 'F60 (2009)',
      shortLabel: 'F60',
      year: 2009,
      category: 'f1',
      templateKey: 'ferrari_f60',
      is2026Default: false,
      paceLabel: 'F1 CLASSIC • STAGIONE 2009',
      driverTeamId: 'ferrari',
    }),
    Object.freeze({
      id: 'f2001',
      label: 'F2001 (2001)',
      shortLabel: 'F2001',
      year: 2001,
      category: 'f1',
      templateKey: 'ferrari_f2001',
      is2026Default: false,
      paceLabel: 'F1 CLASSIC • CAMPIONE 2001',
      driverTeamId: 'ferrari',
    }),
    Object.freeze({
      id: 'f2004',
      label: 'F2004 (2004)',
      shortLabel: 'F2004',
      year: 2004,
      category: 'f1',
      templateKey: 'ferrari_f2004',
      is2026Default: false,
      paceLabel: 'F1 CLASSIC • CAMPIONE 2004 V10',
      driverTeamId: 'ferrari',
    }),
    Object.freeze({
      id: '312t',
      label: '312T (1976)',
      shortLabel: '312T',
      year: 1976,
      category: 'f1',
      templateKey: 'ferrari_312t_1976',
      is2026Default: false,
      paceLabel: 'F1 CLASSIC • STAGIONE 1976 FLAT-12',
      driverTeamId: 'ferrari',
    }),
    Object.freeze({
      id: '499p',
      label: '499P (2024)',
      shortLabel: '499P',
      year: 2024,
      category: 'wec',
      templateKey: 'ferrari_499p',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'WEC HYPERCAR #50 • LE MANS 2024',
      driverTeamId: 'ferrari',
    }),
    Object.freeze({
      id: '296_gt3',
      label: '296 GT3 (2024)',
      shortLabel: '296 GT3',
      year: 2024,
      category: 'gt3',
      templateKey: 'ferrari_296_gt3',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'GT3 • COMPETIZIONI GT V6 BITURBO',
      driverTeamId: 'ferrari',
    }),
  ]),
  mclaren: Object.freeze([
    Object.freeze({
      id: 'mcl40',
      label: 'MCL40 (2026)',
      shortLabel: 'MCL40',
      year: 2026,
      category: 'f1',
      templateKey: 'mclaren',
      is2026Default: true,
      paceLabel: 'PASSO TELAIO 2026: 99.6%',
      driverTeamId: 'mclaren',
    }),
    Object.freeze({
      id: 'mp4_23',
      label: 'MP4/23 (2008)',
      shortLabel: 'MP4/23',
      year: 2008,
      category: 'f1',
      templateKey: 'mclaren_mp423_2008',
      is2026Default: false,
      paceLabel: 'F1 CLASSIC • CAMPIONE 2008 V8',
      driverTeamId: 'mclaren',
    }),
    Object.freeze({
      id: 'mp4_4',
      label: 'MP4/4 (1988)',
      shortLabel: 'MP4/4',
      year: 1988,
      category: 'f1',
      templateKey: 'mclaren_mp44_1988',
      is2026Default: false,
      paceLabel: 'F1 CLASSIC • SENNA / PROST 1988',
      driverTeamId: 'mclaren',
    }),
    Object.freeze({
      id: '720s_gt3',
      label: '720S GT3 (2020)',
      shortLabel: '720S GT3',
      year: 2020,
      category: 'gt3',
      templateKey: 'mclaren_720s_gt3_2020',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'GT3 • V8 BITURBO',
      driverTeamId: 'mclaren',
    }),
  ]),
  audi: Object.freeze([
    Object.freeze({
      id: 'r26',
      label: 'R26 (2026)',
      shortLabel: 'R26',
      year: 2026,
      category: 'f1',
      templateKey: 'audi',
      is2026Default: true,
      paceLabel: 'PASSO TELAIO 2026: 97.6%',
      driverTeamId: 'audi',
    }),
    Object.freeze({
      id: 'r8_lms_gt3',
      label: 'R8 LMS GT3 (2019)',
      shortLabel: 'R8 GT3',
      year: 2019,
      category: 'gt3',
      templateKey: 'audi_r8_lms_gt3_2019',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'GT3 • V10 5.2 ASPIRATO',
      driverTeamId: 'audi',
    }),
  ]),
  cadillac: Object.freeze([
    Object.freeze({
      id: 'mac26',
      label: 'MAC-26 (2026)',
      shortLabel: 'MAC-26',
      year: 2026,
      category: 'f1',
      templateKey: 'cadillac',
      is2026Default: true,
      paceLabel: 'PASSO TELAIO 2026: 97.1%',
      driverTeamId: 'cadillac',
    }),
    Object.freeze({
      id: 'v_series_r',
      label: 'V-Series.R (2023)',
      shortLabel: 'V-Series.R',
      year: 2023,
      category: 'wec',
      templateKey: 'cadillac_v_series_r_2023',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'WEC LMDH • V8 ASPIRATO 5.5',
      driverTeamId: 'cadillac',
    }),
  ]),
  red_bull: Object.freeze([
    Object.freeze({
      id: 'rb22',
      label: 'RB22 (2026)',
      shortLabel: 'RB22',
      year: 2026,
      category: 'f1',
      templateKey: 'red_bull',
      is2026Default: true,
      paceLabel: 'PASSO TELAIO 2026: 99.2%',
      driverTeamId: 'red_bull',
    }),
    Object.freeze({
      id: 'rb16b',
      label: 'RB16B (2021)',
      shortLabel: 'RB16B',
      year: 2021,
      category: 'f1',
      templateKey: 'red_bull_rb16b',
      is2026Default: false,
      paceLabel: 'F1 CLASSIC • CAMPIONE 2021',
      driverTeamId: 'red_bull',
    }),
  ]),
  renault: Object.freeze([
    Object.freeze({
      id: 'r25',
      label: 'R25 (2005)',
      shortLabel: 'R25',
      year: 2005,
      category: 'f1',
      templateKey: 'renault_r25',
      is2026Default: false,
      paceLabel: 'F1 CLASSIC • CAMPIONE 2005',
      driverTeamId: 'renault',
    }),
  ]),
  alfa_romeo: Object.freeze([
    Object.freeze({
      id: 't33_2',
      label: 'T33/2 Long Tail (1968)',
      shortLabel: 'T33/2',
      year: 1968,
      category: 'wec',
      templateKey: 'alfa_romeo_t33_2',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'WEC PROTOTIPO • LE MANS 1968',
      driverTeamId: 'alfa_romeo',
    }),
  ]),
  bugatti: Object.freeze([
    Object.freeze({
      id: 'eb110_lm',
      label: 'EB110 LM (1994)',
      shortLabel: 'EB110 LM',
      year: 1994,
      category: 'wec',
      templateKey: 'bugatti_eb110_lm',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'WEC GT1 • 24H LE MANS 1994',
      driverTeamId: 'bugatti',
    }),
  ]),
  lamborghini: Object.freeze([
    Object.freeze({
      id: 'huracan_gt3',
      label: 'Huracán GT3',
      shortLabel: 'GT3',
      year: 2024,
      category: 'gt3',
      templateKey: 'lamborghini_huracan_gt3',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'GT3 • SQUADRA CORSE V10',
      driverTeamId: 'lamborghini',
    }),
  ]),
  mercedes_amg: Object.freeze([
    Object.freeze({
      id: 'amg_gt3',
      label: 'AMG GT3 Evo',
      shortLabel: 'AMG GT3',
      year: 2024,
      category: 'gt3',
      templateKey: 'mercedes_amg_gt3',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'GT3 EVO • MERCEDES-AMG V8',
      driverTeamId: 'mercedes_amg',
    }),
  ]),
  bmw: Object.freeze([
    Object.freeze({
      id: 'm3_touring_24h',
      label: 'M3 Touring 24H',
      shortLabel: 'M3 24H',
      year: 2026,
      category: 'gt3',
      templateKey: 'bmw_m3_touring_24h',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'GT / TOURING 24H • SHELL HELIX',
      driverTeamId: 'bmw',
    }),
    Object.freeze({
      id: 'm4_gt3',
      label: 'M4 GT3 (2022)',
      shortLabel: 'M4 GT3',
      year: 2022,
      category: 'gt3',
      templateKey: 'bmw_m4_gt3_2022',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'GT3 • P58 3.0 BITURBO',
      driverTeamId: 'bmw',
    }),
    Object.freeze({
      id: 'm4_gt3_carbon',
      label: 'M4 GT3 Full Carbon (2022)',
      shortLabel: 'M4 CARBON',
      year: 2022,
      category: 'gt3',
      templateKey: 'bmw_m4_gt3_carbon_2022',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'GT3 • G82 FULL CARBON P58',
      driverTeamId: 'bmw',
    }),
  ]),
  lotus: Object.freeze([
    Object.freeze({
      id: 'lotus_72d',
      label: '72D (1972)',
      shortLabel: '72D',
      year: 1972,
      category: 'f1',
      templateKey: 'lotus_72d_1972',
      is2026Default: false,
      paceLabel: 'F1 CLASSIC • CLASSIC TEAM LOTUS #5 (1972)',
      driverTeamId: 'lotus',
    }),
  ]),
  porsche: Object.freeze([
    Object.freeze({
      id: '992_gt3_r',
      label: '911 (992) GT3 R (2024)',
      shortLabel: '992 GT3 R',
      year: 2024,
      category: 'gt3',
      templateKey: 'porsche_992_gt3_r_2024',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'GT3 • FLAT-6 4.2 ASPIRATO',
      driverTeamId: 'porsche',
    }),
  ]),
  mazda: Object.freeze([
    Object.freeze({
      id: '787b',
      label: '787B (1991)',
      shortLabel: '787B',
      year: 1991,
      category: 'wec',
      templateKey: 'mazda_787b_1991',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'WEC GRUPPO C • LE MANS 1991 ROTARY',
      driverTeamId: 'mazda',
    }),
  ]),
  peugeot: Object.freeze([
    Object.freeze({
      id: '9x8_evo',
      label: '9X8 EVO (2024)',
      shortLabel: '9X8 EVO',
      year: 2024,
      category: 'wec',
      templateKey: 'peugeot_9x8_evo_2024',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'WEC HYPERCAR • LE MANS 2024',
      driverTeamId: 'peugeot',
    }),
  ]),
  corvette: Object.freeze([
    Object.freeze({
      id: 'c8r_gt3',
      label: 'C8.R GT3 TF Sport',
      shortLabel: 'C8.R GT3',
      year: 2024,
      category: 'gt3',
      templateKey: 'corvette_c8r_gt3_tf_sport',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'GT3 • V8 5.5 TF SPORT',
      driverTeamId: 'corvette',
    }),
  ]),
});

/**
 * Piloti ufficiali storici / endurance / GT3 associati a ciascun modello non-2026.
 * `photoId` punta a `public/assets/drivers/<photoId>.webp` (con fallback SVG nitido).
 */
export const CLASSIC_DRIVERS_BY_TEMPLATE = Object.freeze({
  ferrari_499p: Object.freeze([
    Object.freeze({ id: 'fuoco', photoId: 'fuoco', name: 'Antonio Fuoco', code: 'FUO', number: 50, teamId: 'ferrari', helmetColor: '#facc15', skill: 0.985, roleLabel: 'AF Corse #50' }),
    Object.freeze({ id: 'molina', photoId: 'molina', name: 'Miguel Molina', code: 'MOL', number: 50, teamId: 'ferrari', helmetColor: '#dc2626', skill: 0.980, roleLabel: 'AF Corse #50' }),
    Object.freeze({ id: 'nielsen', photoId: 'nielsen', name: 'Nicklas Nielsen', code: 'NIE', number: 50, teamId: 'ferrari', helmetColor: '#f8fafc', skill: 0.982, roleLabel: 'AF Corse #50' }),
  ]),
  ferrari_sf71h: Object.freeze([
    Object.freeze({ id: 'vettel', photoId: 'vettel', name: 'Sebastian Vettel', code: 'VET', number: 5, teamId: 'ferrari', helmetColor: '#f8fafc', skill: 0.992, roleLabel: 'Scuderia Ferrari 2018' }),
    Object.freeze({ id: 'raikkonen_sf71h', photoId: 'raikkonen', name: 'Kimi Räikkönen', code: 'RAI', number: 7, teamId: 'ferrari', helmetColor: '#dc2626', skill: 0.985, roleLabel: 'Scuderia Ferrari 2018' }),
  ]),
  ferrari_f60: Object.freeze([
    Object.freeze({ id: 'massa', photoId: 'massa', name: 'Felipe Massa', code: 'MAS', number: 3, teamId: 'ferrari', helmetColor: '#facc15', skill: 0.984, roleLabel: 'Scuderia Ferrari 2009' }),
    Object.freeze({ id: 'raikkonen_f60', photoId: 'raikkonen', name: 'Kimi Räikkönen', code: 'RAI', number: 4, teamId: 'ferrari', helmetColor: '#ef4444', skill: 0.988, roleLabel: 'Scuderia Ferrari 2009' }),
  ]),
  ferrari_f2001: Object.freeze([
    Object.freeze({ id: 'schumacher', photoId: 'schumacher', name: 'Michael Schumacher', code: 'MSC', number: 1, teamId: 'ferrari', helmetColor: '#dc2626', skill: 0.999, roleLabel: 'Scuderia Ferrari 2001' }),
    Object.freeze({ id: 'barrichello', photoId: 'barrichello', name: 'Rubens Barrichello', code: 'BAR', number: 2, teamId: 'ferrari', helmetColor: '#f8fafc', skill: 0.982, roleLabel: 'Scuderia Ferrari 2001' }),
  ]),
  red_bull_rb16b: Object.freeze([
    Object.freeze({ id: 'verstappen_2021', photoId: 'verstappen', name: 'Max Verstappen', code: 'VER', number: 33, teamId: 'red_bull', helmetColor: '#facc15', skill: 0.997, roleLabel: 'Red Bull Racing 2021' }),
    Object.freeze({ id: 'perez_2021', photoId: 'perez', name: 'Sergio Pérez', code: 'PER', number: 11, teamId: 'red_bull', helmetColor: '#38bdf8', skill: 0.978, roleLabel: 'Red Bull Racing 2021' }),
  ]),
  renault_r25: Object.freeze([
    Object.freeze({ id: 'alonso_2005', photoId: 'alonso', name: 'Fernando Alonso', code: 'ALO', number: 5, teamId: 'renault', helmetColor: '#38bdf8', skill: 0.996, roleLabel: 'Renault F1 Team 2005' }),
    Object.freeze({ id: 'fisichella', photoId: 'fisichella', name: 'Giancarlo Fisichella', code: 'FIS', number: 6, teamId: 'renault', helmetColor: '#facc15', skill: 0.975, roleLabel: 'Renault F1 Team 2005' }),
  ]),
  alfa_romeo_t33_2: Object.freeze([
    Object.freeze({ id: 'galli_1968', name: 'Nanni Galli', code: 'GAL', number: 39, teamId: 'alfa_romeo', helmetColor: '#dc2626', skill: 0.972, roleLabel: 'Autodelta 1968' }),
    Object.freeze({ id: 'giunti_1968', name: 'Ignazio Giunti', code: 'GIU', number: 39, teamId: 'alfa_romeo', helmetColor: '#f8fafc', skill: 0.974, roleLabel: 'Autodelta 1968' }),
  ]),
  bugatti_eb110_lm: Object.freeze([
    Object.freeze({ id: 'stéphane_1994', name: 'Alain Cudini', code: 'CUD', number: 34, teamId: 'bugatti', helmetColor: '#0284c7', skill: 0.970, roleLabel: 'Le Mans 1994' }),
    Object.freeze({ id: 'helary_1994', name: 'Éric Hélary', code: 'HEL', number: 34, teamId: 'bugatti', helmetColor: '#f8fafc', skill: 0.972, roleLabel: 'Le Mans 1994' }),
  ]),
  lamborghini_huracan_gt3: Object.freeze([
    Object.freeze({ id: 'bortolotti_gt3', name: 'Mirko Bortolotti', code: 'BOR', number: 63, teamId: 'lamborghini', helmetColor: '#65a30d', skill: 0.985, roleLabel: 'Squadra Corse #63' }),
    Object.freeze({ id: 'caldarelli_gt3', name: 'Andrea Caldarelli', code: 'CAL', number: 63, teamId: 'lamborghini', helmetColor: '#facc15', skill: 0.980, roleLabel: 'Squadra Corse #63' }),
  ]),
  mercedes_amg_gt3: Object.freeze([
    Object.freeze({ id: 'engel_gt3', name: 'Maro Engel', code: 'ENG', number: 4, teamId: 'mercedes_amg', helmetColor: '#38bdf8', skill: 0.984, roleLabel: 'AMG GT3 Evo' }),
    Object.freeze({ id: 'gounon_gt3', name: 'Jules Gounon', code: 'GOU', number: 4, teamId: 'mercedes_amg', helmetColor: '#e11d48', skill: 0.982, roleLabel: 'AMG GT3 Evo' }),
  ]),
  bmw_m3_touring_24h: Object.freeze([
    Object.freeze({ id: 'farfus_24h', name: 'Augusto Farfus', code: 'FAR', number: 98, teamId: 'bmw', helmetColor: '#eab308', skill: 0.980, roleLabel: 'BMW 24H Shell Helix' }),
    Object.freeze({ id: 'harper_24h', name: 'Dan Harper', code: 'HAR', number: 98, teamId: 'bmw', helmetColor: '#0284c7', skill: 0.978, roleLabel: 'BMW 24H Shell Helix' }),
  ]),
  ferrari_f2004: Object.freeze([
    Object.freeze({ id: 'schumacher_2004', photoId: 'schumacher', name: 'Michael Schumacher', code: 'MSC', number: 1, teamId: 'ferrari', helmetColor: '#dc2626', skill: 0.999, roleLabel: 'Scuderia Ferrari 2004' }),
    Object.freeze({ id: 'barrichello_2004', photoId: 'barrichello', name: 'Rubens Barrichello', code: 'BAR', number: 2, teamId: 'ferrari', helmetColor: '#f8fafc', skill: 0.984, roleLabel: 'Scuderia Ferrari 2004' }),
  ]),
  ferrari_312t_1976: Object.freeze([
    Object.freeze({ id: 'lauda_1976', name: 'Niki Lauda', code: 'LAU', number: 1, teamId: 'ferrari', helmetColor: '#dc2626', skill: 0.996, roleLabel: 'Scuderia Ferrari 1976' }),
    Object.freeze({ id: 'regazzoni_1976', name: 'Clay Regazzoni', code: 'REG', number: 2, teamId: 'ferrari', helmetColor: '#f8fafc', skill: 0.980, roleLabel: 'Scuderia Ferrari 1976' }),
  ]),
  mclaren_mp44_1988: Object.freeze([
    Object.freeze({ id: 'senna_1988', name: 'Ayrton Senna', code: 'SEN', number: 12, teamId: 'mclaren', helmetColor: '#facc15', skill: 0.999, roleLabel: 'McLaren Honda 1988' }),
    Object.freeze({ id: 'prost_1988', name: 'Alain Prost', code: 'PRO', number: 11, teamId: 'mclaren', helmetColor: '#f8fafc', skill: 0.996, roleLabel: 'McLaren Honda 1988' }),
  ]),
  mclaren_mp423_2008: Object.freeze([
    Object.freeze({ id: 'hamilton_2008', photoId: 'hamilton', name: 'Lewis Hamilton', code: 'HAM', number: 22, teamId: 'mclaren', helmetColor: '#facc15', skill: 0.996, roleLabel: 'McLaren Mercedes 2008' }),
    Object.freeze({ id: 'kovalainen_2008', name: 'Heikki Kovalainen', code: 'KOV', number: 23, teamId: 'mclaren', helmetColor: '#94a3b8', skill: 0.974, roleLabel: 'McLaren Mercedes 2008' }),
  ]),
  lotus_72d_1972: Object.freeze([
    Object.freeze({ id: 'fittipaldi_1972', name: 'Emerson Fittipaldi', code: 'FIT', number: 8, teamId: 'lotus', helmetColor: '#facc15', skill: 0.992, roleLabel: 'JPS Team Lotus 1972' }),
    Object.freeze({ id: 'walker_1972', name: 'Dave Walker', code: 'WAL', number: 9, teamId: 'lotus', helmetColor: '#0f172a', skill: 0.968, roleLabel: 'JPS Team Lotus 1972' }),
  ]),
  mazda_787b_1991: Object.freeze([
    Object.freeze({ id: 'herbert_787b', name: 'Johnny Herbert', code: 'HER', number: 55, teamId: 'mazda', helmetColor: '#f97316', skill: 0.985, roleLabel: 'Mazdaspeed #55' }),
    Object.freeze({ id: 'weidler_787b', name: 'Volker Weidler', code: 'WEI', number: 55, teamId: 'mazda', helmetColor: '#15803d', skill: 0.982, roleLabel: 'Mazdaspeed #55' }),
    Object.freeze({ id: 'gachot_787b', name: 'Bertrand Gachot', code: 'GAC', number: 55, teamId: 'mazda', helmetColor: '#f8fafc', skill: 0.981, roleLabel: 'Mazdaspeed #55' }),
  ]),
  peugeot_9x8_evo_2024: Object.freeze([
    Object.freeze({ id: 'vergne_9x8', name: 'Jean-Éric Vergne', code: 'VER', number: 93, teamId: 'peugeot', helmetColor: '#84cc16', skill: 0.984, roleLabel: 'Peugeot Total #93' }),
    Object.freeze({ id: 'jensen_9x8', name: 'Mikkel Jensen', code: 'JEN', number: 93, teamId: 'peugeot', helmetColor: '#f8fafc', skill: 0.981, roleLabel: 'Peugeot Total #93' }),
    Object.freeze({ id: 'muller_9x8', name: 'Nico Müller', code: 'MUL', number: 93, teamId: 'peugeot', helmetColor: '#38bdf8', skill: 0.980, roleLabel: 'Peugeot Total #93' }),
  ]),
  cadillac_v_series_r_2023: Object.freeze([
    Object.freeze({ id: 'bourdais_cad', name: 'Sébastien Bourdais', code: 'BOU', number: 1, teamId: 'cadillac', helmetColor: '#facc15', skill: 0.985, roleLabel: 'Cadillac Racing #01' }),
    Object.freeze({ id: 'bamber_cad', name: 'Earl Bamber', code: 'BAM', number: 2, teamId: 'cadillac', helmetColor: '#0284c7', skill: 0.982, roleLabel: 'Cadillac Racing #2' }),
    Object.freeze({ id: 'lynn_cad', name: 'Alex Lynn', code: 'LYN', number: 2, teamId: 'cadillac', helmetColor: '#f8fafc', skill: 0.981, roleLabel: 'Cadillac Racing #2' }),
  ]),
  ferrari_296_gt3: Object.freeze([
    Object.freeze({ id: 'rigon_296', name: 'Davide Rigon', code: 'RIG', number: 54, teamId: 'ferrari', helmetColor: '#dc2626', skill: 0.984, roleLabel: 'AF Corse Vista #54' }),
    Object.freeze({ id: 'flohr_296', name: 'Thomas Flohr', code: 'FLO', number: 54, teamId: 'ferrari', helmetColor: '#f8fafc', skill: 0.978, roleLabel: 'AF Corse Vista #54' }),
    Object.freeze({ id: 'castellacci_296', name: 'Francesco Castellacci', code: 'CAS', number: 54, teamId: 'ferrari', helmetColor: '#facc15', skill: 0.980, roleLabel: 'AF Corse Vista #54' }),
  ]),
  porsche_992_gt3_r_2024: Object.freeze([
    Object.freeze({ id: 'estre_992', name: 'Kévin Estre', code: 'EST', number: 911, teamId: 'porsche', helmetColor: '#dc2626', skill: 0.986, roleLabel: 'Manthey EMA #911' }),
    Object.freeze({ id: 'vanthoor_992', name: 'Laurens Vanthoor', code: 'VAN', number: 911, teamId: 'porsche', helmetColor: '#f8fafc', skill: 0.984, roleLabel: 'Manthey EMA #911' }),
  ]),
  bmw_m4_gt3_2022: Object.freeze([
    Object.freeze({ id: 'vdl_m4', name: 'Sheldon van der Linde', code: 'VDL', number: 31, teamId: 'bmw', helmetColor: '#0284c7', skill: 0.984, roleLabel: 'BMW M Team WRT' }),
    Object.freeze({ id: 'dvanthoor_m4', name: 'Dries Vanthoor', code: 'VAN', number: 32, teamId: 'bmw', helmetColor: '#f8fafc', skill: 0.983, roleLabel: 'BMW M Team WRT' }),
  ]),
  bmw_m4_gt3_carbon_2022: Object.freeze([
    Object.freeze({ id: 'eng_m4c', name: 'Philipp Eng', code: 'ENG', number: 1, teamId: 'bmw', helmetColor: '#0f172a', skill: 0.984, roleLabel: 'BMW M4 GT3 Carbon' }),
    Object.freeze({ id: 'klingmann_m4c', name: 'Jens Klingmann', code: 'KLI', number: 20, teamId: 'bmw', helmetColor: '#0284c7', skill: 0.982, roleLabel: 'BMW M4 GT3 Carbon' }),
  ]),
  corvette_c8r_gt3_tf_sport: Object.freeze([
    Object.freeze({ id: 'juncadella_c8r', name: 'Daniel Juncadella', code: 'JUN', number: 82, teamId: 'corvette', helmetColor: '#facc15', skill: 0.985, roleLabel: 'TF Sport #82' }),
    Object.freeze({ id: 'eastwood_c8r', name: 'Charlie Eastwood', code: 'EAS', number: 81, teamId: 'corvette', helmetColor: '#dc2626', skill: 0.983, roleLabel: 'TF Sport #81' }),
    Object.freeze({ id: 'andrade_c8r', name: 'Rui Andrade', code: 'AND', number: 81, teamId: 'corvette', helmetColor: '#f8fafc', skill: 0.980, roleLabel: 'TF Sport #81' }),
  ]),
  audi_r8_lms_gt3_2019: Object.freeze([
    Object.freeze({ id: 'mies_r8', name: 'Christopher Mies', code: 'MIE', number: 29, teamId: 'audi', helmetColor: '#dc2626', skill: 0.983, roleLabel: 'Audi Sport Land' }),
    Object.freeze({ id: 'kvdl_r8', name: 'Kelvin van der Linde', code: 'VDL', number: 31, teamId: 'audi', helmetColor: '#f8fafc', skill: 0.984, roleLabel: 'Audi Sport Land' }),
  ]),
  mclaren_720s_gt3_2020: Object.freeze([
    Object.freeze({ id: 'kirchhofer_720s', name: 'Marvin Kirchhöfer', code: 'KIR', number: 7, teamId: 'mclaren', helmetColor: '#f97316', skill: 0.984, roleLabel: 'Inception #7 GT3' }),
    Object.freeze({ id: 'bell_720s', name: 'Rob Bell', code: 'BEL', number: 59, teamId: 'mclaren', helmetColor: '#f8fafc', skill: 0.981, roleLabel: 'McLaren Factory' }),
  ]),
});

const CLASSIC_TEMPLATE_SET = new Set(Object.keys(CLASSIC_DRIVERS_BY_TEMPLATE));
const ALL_CLASSIC_DRIVERS = Object.freeze(Object.values(CLASSIC_DRIVERS_BY_TEMPLATE).flat());

export const TEMPLATE_TO_DRIVER_TEAM_ID = Object.freeze({
  ferrari_f60: 'ferrari',
  ferrari_sf71h: 'ferrari',
  ferrari_f2001: 'ferrari',
  ferrari_499p: 'ferrari',
  red_bull_rb16b: 'red_bull',
  renault_r25: 'renault',
  renault: 'renault',
  alfa_romeo_t33_2: 'alfa_romeo',
  alfa_romeo: 'alfa_romeo',
  bugatti_eb110_lm: 'bugatti',
  bugatti: 'bugatti',
  lamborghini_huracan_gt3: 'lamborghini',
  lamborghini: 'lamborghini',
  mercedes_amg_gt3: 'mercedes_amg',
  mercedes_amg: 'mercedes_amg',
  bmw_m3_touring_24h: 'bmw',
  bmw_m4_gt3_2022: 'bmw',
  bmw_m4_gt3_carbon_2022: 'bmw',
  bmw: 'bmw',
  corvette_c8r_gt3_tf_sport: 'corvette',
  corvette: 'corvette',
  ferrari_f2004: 'ferrari',
  ferrari_312t_1976: 'ferrari',
  ferrari_296_gt3: 'ferrari',
  mclaren_mp44_1988: 'mclaren',
  mclaren_mp423_2008: 'mclaren',
  mclaren_720s_gt3_2020: 'mclaren',
  lotus_72d_1972: 'lotus',
  lotus: 'lotus',
  porsche_992_gt3_r_2024: 'porsche',
  porsche: 'porsche',
  mazda_787b_1991: 'mazda',
  mazda: 'mazda',
  peugeot_9x8_evo_2024: 'peugeot',
  peugeot: 'peugeot',
  cadillac_v_series_r_2023: 'cadillac',
  audi_r8_lms_gt3_2019: 'audi',
});

export const TEMPLATE_META_BY_KEY = Object.freeze(
  Object.values(CAR_MODELS_BY_TEAM)
    .flat()
    .reduce((acc, m) => {
      acc[m.templateKey] = m;
      return acc;
    }, {})
);

export function isClassicTemplateKey(templateKey) {
  return CLASSIC_TEMPLATE_SET.has(String(templateKey || '').toLowerCase());
}

export function isNonF1TemplateKey(templateKey) {
  const meta = TEMPLATE_META_BY_KEY[String(templateKey || '').toLowerCase()];
  return Boolean(meta?.isNonF1);
}

export function getCategoryForTemplateKey(templateKey) {
  const meta = TEMPLATE_META_BY_KEY[String(templateKey || '').toLowerCase()];
  return meta?.category || 'f1';
}

export function getTeamMetaAny(teamId) {
  const key = String(teamId || '').trim().toLowerCase();
  return ALL_SELECTABLE_TEAMS[key] || null;
}

export function getSelectableTeamIds() {
  return Object.keys(ALL_SELECTABLE_TEAMS);
}

export function getTeamModels(teamId, categoryFilter = null) {
  const key = String(teamId || '').trim().toLowerCase();
  const list = CAR_MODELS_BY_TEAM[key] || [];
  if (!categoryFilter) return list;
  return list.filter((m) => (m.category || 'f1') === categoryFilter);
}

/**
 * Restituisce tutte le marche presenti in una categoria del GARAGE (`f1`, `wec`, `gt3`, `street`).
 */
export function getGarageBrandsForCategory(categoryId) {
  const cat = String(categoryId || 'f1').trim().toLowerCase();
  if (cat === 'f1') {
    return [...Object.values(F1_2026_TEAMS), CLASSIC_TEAMS.renault, CLASSIC_TEAMS.lotus];
  }
  const seen = new Set();
  const brands = [];
  for (const [brandId, models] of Object.entries(CAR_MODELS_BY_TEAM)) {
    if (models.some((m) => (m.category || 'f1') === cat)) {
      const meta = ALL_SELECTABLE_TEAMS[brandId];
      if (meta && !seen.has(brandId)) {
        seen.add(brandId);
        brands.push(meta);
      }
    }
  }
  return brands;
}

export function getGarageCategoryCounts(categoryId) {
  const cat = String(categoryId || 'f1').trim().toLowerCase();
  const brands = getGarageBrandsForCategory(cat);
  let cars = 0;
  if (cat === 'f1') {
    for (const b of brands) {
      const f1Models = getTeamModels(b.id, 'f1');
      cars += f1Models.length > 0 ? f1Models.length : 1;
    }
  } else {
    for (const b of brands) {
      cars += getTeamModels(b.id, cat).length;
    }
  }
  return { brands: brands.length, cars };
}

/**
 * Restituisce i modelli unici (teamId + modelVariant + templateKey) di una categoria.
 */
export function getCategoryModelSpecs(categoryId) {
  const cat = String(categoryId || 'f1').trim().toLowerCase();
  const specs = [];
  for (const [brandId, models] of Object.entries(CAR_MODELS_BY_TEAM)) {
    for (const m of models) {
      if ((m.category || 'f1') === cat) {
        specs.push({
          teamId: brandId,
          modelVariant: m.id,
          templateKey: m.templateKey,
          year: m.year,
          label: m.label,
        });
      }
    }
  }
  return specs;
}

/**
 * Restituisce la griglia reale completa di una categoria (`wec`: 16 piloti / 6 modelli, `gt3`: 17 piloti / 8 modelli).
 * Per `f1` restituisce `null` perché la griglia ufficiale resta governata da `F1_2026_DRIVERS` (22 vetture).
 */
export function getCategoryGridRoster(categoryId) {
  const cat = String(categoryId || 'f1').trim().toLowerCase();
  if (cat !== 'wec' && cat !== 'gt3') return null;

  const roster = [];
  for (const [brandId, models] of Object.entries(CAR_MODELS_BY_TEAM)) {
    for (const m of models) {
      if ((m.category || 'f1') !== cat) continue;
      const teamMeta = ALL_SELECTABLE_TEAMS[brandId] || null;
      const drivers = CLASSIC_DRIVERS_BY_TEMPLATE[m.templateKey] || [];
      for (const d of drivers) {
        roster.push({
          id: d.id,
          photoId: d.photoId || null,
          name: d.name,
          code: d.code,
          number: d.number,
          teamId: brandId,
          modelVariant: m.id,
          templateKey: m.templateKey,
          category: cat,
          year: m.year,
          helmetColor: d.helmetColor || '#f8fafc',
          skill: d.skill ?? 0.98,
          pace: teamMeta?.pace ?? 0.97,
          roleLabel: d.roleLabel || m.label,
        });
      }
    }
  }
  return roster;
}

export function getDefaultModelForTeam(teamId, categoryFilter = null) {
  const models = getTeamModels(teamId, categoryFilter);
  return models[0]?.id || getTeamModels(teamId)[0]?.id || null;
}

export function normalizeTeamModelVariant(teamId, variant) {
  const models = getTeamModels(teamId);
  if (!models.length) return null;
  const clean = String(variant || '').trim().toLowerCase();
  const matched = models.find((m) => m.id === clean);
  return matched ? matched.id : models[0].id;
}

export function getModelMeta(teamId, variant) {
  const models = getTeamModels(teamId);
  if (!models.length) return null;
  const norm = normalizeTeamModelVariant(teamId, variant);
  return models.find((m) => m.id === norm) || models[0];
}

export function getTemplateKeyForTeamAndVariant(teamId, variant = null) {
  const key = String(teamId || '').trim().toLowerCase();
  const meta = getModelMeta(key, variant);
  if (meta?.templateKey) return meta.templateKey;
  if (key === 'renault') return 'renault_r25';
  return key;
}

export function getDriversForTeamAndModel(teamId, variant = null) {
  const templateKey = getTemplateKeyForTeamAndVariant(teamId, variant);
  if (CLASSIC_DRIVERS_BY_TEMPLATE[templateKey]) {
    return CLASSIC_DRIVERS_BY_TEMPLATE[templateKey];
  }
  return F1_2026_DRIVERS.filter((d) => d.teamId === String(teamId || '').trim().toLowerCase());
}

export function findAnyDriverById(driverId) {
  if (!driverId) return null;
  const clean = String(driverId).trim().toLowerCase();
  return (
    F1_2026_DRIVERS.find((d) => d.id === clean) ||
    ALL_CLASSIC_DRIVERS.find((d) => d.id === clean) ||
    null
  );
}

export function loadSavedTeamModelVariants() {
  const defaults = {
    ferrari: 'sf26',
    red_bull: 'rb22',
    renault: 'r25',
    alfa_romeo: 't33_2',
    bugatti: 'eb110_lm',
    lamborghini: 'huracan_gt3',
    mercedes_amg: 'amg_gt3',
    bmw: 'm3_touring_24h',
    mclaren: 'mcl40',
    audi: 'r26',
    cadillac: 'mac26',
    lotus: 'lotus_72d',
    porsche: '992_gt3_r',
    mazda: '787b',
    peugeot: '9x8_evo',
    corvette: 'c8r_gt3',
  };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return defaults;
    const raw = window.localStorage.getItem(TEAM_MODELS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const teamId of Object.keys(CAR_MODELS_BY_TEAM)) {
          defaults[teamId] = normalizeTeamModelVariant(teamId, parsed[teamId]);
        }
      }
    } else {
      const legacyFerrari = window.localStorage.getItem(FERRARI_MODEL_KEY_STORAGE);
      if (legacyFerrari) {
        defaults.ferrari = normalizeTeamModelVariant('ferrari', legacyFerrari);
      }
    }
  } catch {
    // ignore storage errors
  }
  return defaults;
}

export function saveTeamModelVariant(teamId, variant) {
  const normTeam = String(teamId || '').trim().toLowerCase();
  const normVariant = normalizeTeamModelVariant(normTeam, variant);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const current = loadSavedTeamModelVariants();
      current[normTeam] = normVariant;
      window.localStorage.setItem(TEAM_MODELS_STORAGE_KEY, JSON.stringify(current));
      if (normTeam === 'ferrari') {
        window.localStorage.setItem(FERRARI_MODEL_KEY_STORAGE, normVariant);
      }
    }
  } catch {
    // ignore storage errors
  }
  return normVariant;
}

/**
 * Catalogo centralizzato scuderie e vetture storiche / WEC / GT3 / Stradali selezionabili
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
  Object.freeze({
    id: 'street',
    label: 'AUTO COMUNI',
    shortLabel: 'STRADALI',
    badge: 'STRADALI & HYPERCAR',
    subtitle: 'Sportive stradali, berline ad alte prestazioni e hypercar.',
    accent: '#10b981',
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
    driverGloveTeamId: 'alpine',
  }),
  alfa_romeo: Object.freeze({
    id: 'alfa_romeo',
    name: 'Alfa Romeo',
    primaryColor: '#b91c1c',
    secondaryColor: '#166534',
    wingColor: '#f8fafc',
    pace: 0.960,
    isClassic: true,
    defaultModel: 'giulia_gtam',
    badgeLabel: 'ITALIA',
    driverGloveTeamId: 'ferrari',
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
    driverGloveTeamId: 'alpine',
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
    driverGloveTeamId: 'aston_martin',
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
    driverGloveTeamId: 'red_bull',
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
    driverGloveTeamId: 'williams',
  }),
  pagani: Object.freeze({
    id: 'pagani',
    name: 'Pagani',
    primaryColor: '#e2e8f0',
    secondaryColor: '#18181b',
    wingColor: '#dc2626',
    pace: 0.965,
    isClassic: true,
    defaultModel: 'zonda_cinque',
    badgeLabel: 'HYPERCAR',
    driverGloveTeamId: 'mercedes',
  }),
});

export const ALL_SELECTABLE_TEAMS = Object.freeze({
  ...F1_2026_TEAMS,
  ...CLASSIC_TEAMS,
});

/**
 * Modelli selezionabili per ogni marca, ciascuno assegnato alla propria categoria (`f1`, `wec`, `gt3`, `street`).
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
      driverTeamId: 'alpine',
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
      driverTeamId: 'ferrari',
    }),
    Object.freeze({
      id: 'giulia_gtam',
      label: 'Giulia GTAm (2021)',
      shortLabel: 'GTAm',
      year: 2021,
      category: 'street',
      templateKey: 'alfa_romeo_giulia_gtam',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'STRADALE SPORT • 2.9 V6 BITURBO 540 CV',
      driverTeamId: 'ferrari',
    }),
    Object.freeze({
      id: '4c',
      label: '4C Type 960 (2018)',
      shortLabel: '4C',
      year: 2018,
      category: 'street',
      templateKey: 'alfa_romeo_4c',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'STRADALE SPORT • MONOSCOCCA CARBONIO',
      driverTeamId: 'ferrari',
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
      driverTeamId: 'alpine',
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
      driverTeamId: 'aston_martin',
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
      paceLabel: 'GT3 EVO • RED BULL RACING V8',
      driverTeamId: 'red_bull',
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
      driverTeamId: 'williams',
    }),
  ]),
  pagani: Object.freeze([
    Object.freeze({
      id: 'zonda_cinque',
      label: 'Zonda Cinque (2009)',
      shortLabel: 'Cinque',
      year: 2009,
      category: 'street',
      templateKey: 'pagani_zonda_cinque',
      is2026Default: false,
      isClosedCockpit: true,
      isNonF1: true,
      paceLabel: 'HYPERCAR STRADALE • V12 AMG 678 CV',
      driverTeamId: 'mercedes',
    }),
  ]),
});

/**
 * Piloti ufficiali storici / endurance / GT3 / stradali associati a ciascun modello non-2026.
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
  alfa_romeo_giulia_gtam: Object.freeze([
    Object.freeze({ id: 'test_alfa_gtam', name: 'Collaudatore Alfa', code: 'ALF', number: 10, teamId: 'alfa_romeo', helmetColor: '#b91c1c', skill: 0.960, roleLabel: 'Alfa Romeo Stradale' }),
  ]),
  alfa_romeo_4c: Object.freeze([
    Object.freeze({ id: 'test_alfa_4c', name: 'Collaudatore Alfa', code: 'ALF', number: 4, teamId: 'alfa_romeo', helmetColor: '#b91c1c', skill: 0.955, roleLabel: 'Alfa Romeo Stradale' }),
  ]),
  pagani_zonda_cinque: Object.freeze([
    Object.freeze({ id: 'test_pagani', name: 'Collaudatore Pagani', code: 'PAG', number: 5, teamId: 'pagani', helmetColor: '#e2e8f0', skill: 0.970, roleLabel: 'Pagani Automobili' }),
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
  renault_r25: 'alpine',
  renault: 'alpine',
  alfa_romeo_t33_2: 'ferrari',
  alfa_romeo_giulia_gtam: 'ferrari',
  alfa_romeo_4c: 'ferrari',
  alfa_romeo: 'ferrari',
  bugatti_eb110_lm: 'alpine',
  bugatti: 'alpine',
  lamborghini_huracan_gt3: 'aston_martin',
  lamborghini: 'aston_martin',
  mercedes_amg_gt3: 'red_bull',
  mercedes_amg: 'red_bull',
  bmw_m3_touring_24h: 'williams',
  bmw: 'williams',
  pagani_zonda_cinque: 'mercedes',
  pagani: 'mercedes',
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
    return [...Object.values(F1_2026_TEAMS), CLASSIC_TEAMS.renault];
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
    alfa_romeo: 'giulia_gtam',
    bugatti: 'eb110_lm',
    lamborghini: 'huracan_gt3',
    mercedes_amg: 'amg_gt3',
    bmw: 'm3_touring_24h',
    pagani: 'zonda_cinque',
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

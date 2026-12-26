/**
 * Configurazione Canonica HUD Personalizzabile & Profili Multipli (Schema v1).
 * Node.js headless safe: accessi window/localStorage protetti da guard.
 */

import { getScopedStorageKey } from '../career/AccountStorage.js';

export const CUSTOM_HUD_STORAGE_KEY = 'f1_game_custom_hud_profiles_v1';
export const CUSTOM_HUD_FORMAT_ID = 'f1-2026-custom-hud';
export const CUSTOM_HUD_SCHEMA_VERSION = 1;
export const CUSTOM_HUD_MAX_PROFILES = 12;

export const WIDGET_ANCHORS = Object.freeze([
  { id: 'tl', label: 'Alto SX' },
  { id: 'tc', label: 'Alto C' },
  { id: 'tr', label: 'Alto DX' },
  { id: 'cc', label: 'Centro' },
  { id: 'bl', label: 'Basso SX' },
  { id: 'bc', label: 'Basso C' },
  { id: 'br', label: 'Basso DX' },
]);

export const WIDGET_BG_STYLES = Object.freeze([
  { id: 'solid', label: 'Solido' },
  { id: 'glass', label: 'Vetro' },
  { id: 'transparent', label: 'Trasparente' },
]);

export const WIDGET_CAMERA_RULES = Object.freeze([
  { id: 'all', label: 'Tutte le visuali' },
  { id: 'hide_cockpit', label: 'Nascondi in Abitacolo' },
  { id: 'tcam_only', label: 'Solo in T-Cam' },
]);

/**
 * 22+ metriche singole selezionabili e riordinabili nel widget libero `custom_metrics`.
 */
export const CUSTOM_METRIC_DEFS = Object.freeze([
  { id: 'speedKmh', label: 'Velocità (km/h)', short: 'KM/H', group: 'Motore' },
  { id: 'speedMph', label: 'Velocità (mph)', short: 'MPH', group: 'Motore' },
  { id: 'gear', label: 'Marcia', short: 'MARCIA', group: 'Motore' },
  { id: 'rpm', label: 'Giri Motore (RPM)', short: 'RPM', group: 'Motore' },
  { id: 'throttlePct', label: 'Gas (%)', short: 'GAS', group: 'Input' },
  { id: 'brakePct', label: 'Freno (%)', short: 'FRENO', group: 'Input' },
  { id: 'steerPct', label: 'Sterzo (%)', short: 'STERZO', group: 'Input' },
  { id: 'latG', label: 'G Laterale', short: 'LAT G', group: 'Fisica' },
  { id: 'longG', label: 'G Longitudinale', short: 'LON G', group: 'Fisica' },
  { id: 'downforceKg', label: 'Downforce (kg)', short: 'CARICO', group: 'Fisica' },
  { id: 'delta', label: 'Delta Live', short: 'DELTA', group: 'Tempi' },
  { id: 'currentLap', label: 'Giro Corrente', short: 'GIRO', group: 'Tempi' },
  { id: 'lastLap', label: 'Ultimo Giro', short: 'ULTIMO', group: 'Tempi' },
  { id: 'bestLap', label: 'Miglior Giro', short: 'BEST', group: 'Tempi' },
  { id: 's1', label: 'Settore 1', short: 'S1', group: 'Tempi' },
  { id: 's2', label: 'Settore 2', short: 'S2', group: 'Tempi' },
  { id: 's3', label: 'Settore 3', short: 'S3', group: 'Tempi' },
  { id: 'position', label: 'Posizione', short: 'POS', group: 'Gara' },
  { id: 'tireTempAvg', label: 'Temp. Gomme Media', short: 'GOM °C', group: 'Gomme' },
  { id: 'tireHealthMin', label: 'Usura Gomma Min', short: 'VITA %', group: 'Gomme' },
  { id: 'grainingPct', label: 'Graining (%)', short: 'GRAIN', group: 'Gomme' },
  { id: 'blisteringPct', label: 'Blistering (%)', short: 'BLIST', group: 'Gomme' },
  { id: 'surface', label: 'Superficie', short: 'PISTA', group: 'Ambiente' },
  { id: 'trackLimits', label: 'Track Limits', short: 'TL', group: 'Gara' },
  { id: 'weather', label: 'Meteo', short: 'METEO', group: 'Ambiente' },
  { id: 'windKmh', label: 'Vento (km/h)', short: 'VENTO', group: 'Ambiente' },
  { id: 'absState', label: 'Stato ABS', short: 'ABS', group: 'Elettronica' },
  { id: 'tcState', label: 'Stato TC', short: 'TC', group: 'Elettronica' },
  { id: 'physicsClass', label: 'Classe Vettura', short: 'CLASSE', group: 'Gara' },
]);

const CUSTOM_METRIC_ID_SET = new Set(CUSTOM_METRIC_DEFS.map((m) => m.id));

/**
 * Catalogo completo dei 19 tipi di widget (10 esistenti + 8 modulari + 1 scheda libera multi-istanza).
 */
export const WIDGET_CATALOG = Object.freeze({
  // === A. PANNELLI ESISTENTI (10) ===
  timing_tower: {
    type: 'timing_tower',
    category: 'existing',
    label: 'Torre Tempi Piloti',
    description: 'Classifica live, tempi Best/Last e settori a sinistra.',
    domId: 'f1-left-delta-panel',
    multiInstance: false,
    defaultPlacement: { xPct: 0.8, yPct: 1.5, anchor: 'tl', scale: 1.0, opacity: 1.0, bgStyle: 'solid', cameraRule: 'all' },
    defaultOptions: {
      showHeader: true,
      showLapTimes: true,
      showSectors: true,
      showTower: true,
      maxRows: 22,
      showCompound: true,
      showLogos: true,
    },
    optionDefs: [
      { key: 'showHeader', type: 'bool', label: 'Intestazione giro / sessione' },
      { key: 'showLapTimes', type: 'bool', label: 'Tempi Best / Last' },
      { key: 'showSectors', type: 'bool', label: 'Settori S1 / S2 / S3' },
      { key: 'showTower', type: 'bool', label: 'Lista piloti' },
      { key: 'maxRows', type: 'select', label: 'Numero piloti visibili', choices: [5, 10, 16, 22] },
      { key: 'showCompound', type: 'bool', label: 'Mescola gomme' },
      { key: 'showLogos', type: 'bool', label: 'Loghi scuderia' },
    ],
  },
  minimal_pill: {
    type: 'minimal_pill',
    category: 'existing',
    label: 'Pillola Compatta',
    description: 'Riquadro sintetico posizione, giro e delta.',
    domId: 'hud-minimal-pill',
    multiInstance: false,
    defaultPlacement: { xPct: 1.2, yPct: 1.8, anchor: 'tl', scale: 1.0, opacity: 1.0, bgStyle: 'glass', cameraRule: 'all' },
    defaultOptions: {
      showPosition: true,
      showLap: true,
      showDelta: true,
    },
    optionDefs: [
      { key: 'showPosition', type: 'bool', label: 'Posizione' },
      { key: 'showLap', type: 'bool', label: 'Giro corrente' },
      { key: 'showDelta', type: 'bool', label: 'Delta' },
    ],
  },
  track_map: {
    type: 'track_map',
    category: 'existing',
    label: 'Minimappa Circuito',
    description: 'Mappa del tracciato con settori e posizione vetture.',
    domId: 'track-map-container',
    multiInstance: false,
    defaultPlacement: { xPct: 99.0, yPct: 1.6, anchor: 'tr', scale: 1.0, opacity: 1.0, bgStyle: 'solid', cameraRule: 'all' },
    defaultOptions: {
      showHeader: true,
      showWindButton: true,
    },
    optionDefs: [
      { key: 'showHeader', type: 'bool', label: 'Intestazione mappa' },
      { key: 'showWindButton', type: 'bool', label: 'Pulsante Vento [V]' },
    ],
  },
  wind_map: {
    type: 'wind_map',
    category: 'existing',
    label: 'Mappa del Vento',
    description: 'Pannello vento con direzione e intensità sul circuito.',
    domId: 'wind-map-container',
    multiInstance: false,
    defaultPlacement: { xPct: 99.0, yPct: 26.5, anchor: 'tr', scale: 0.95, opacity: 1.0, bgStyle: 'solid', cameraRule: 'all' },
    defaultOptions: {
      alwaysShow: true,
    },
    optionDefs: [
      { key: 'alwaysShow', type: 'bool', label: 'Mostra sempre (senza premere V)' },
    ],
  },
  pit_map: {
    type: 'pit_map',
    category: 'existing',
    label: 'Mappa Pit Lane',
    description: 'Mappa dettagliata della corsia box.',
    domId: 'pit-map-container',
    multiInstance: false,
    defaultPlacement: { xPct: 84.0, yPct: 1.6, anchor: 'tr', scale: 1.0, opacity: 1.0, bgStyle: 'solid', cameraRule: 'all' },
    defaultOptions: {
      contextualOnly: true,
    },
    optionDefs: [
      { key: 'contextualOnly', type: 'bool', label: 'Solo quando sei in pit / box' },
    ],
  },
  tyre_perf: {
    type: 'tyre_perf',
    category: 'existing',
    label: 'Stato Gomme 4 Ruote',
    description: 'Temperature, percentuale vita e mescola per ruota.',
    domId: 'hud-tyre-perf-card',
    multiInstance: false,
    defaultPlacement: { xPct: 99.0, yPct: 90.0, anchor: 'br', scale: 1.0, opacity: 1.0, bgStyle: 'solid', cameraRule: 'all' },
    defaultOptions: {
      showCompound: true,
      showPerfBar: true,
    },
    optionDefs: [
      { key: 'showCompound', type: 'bool', label: 'Mescola e giri' },
      { key: 'showPerfBar', type: 'bool', label: 'Barra performance' },
    ],
  },
  input_trace: {
    type: 'input_trace',
    category: 'existing',
    label: 'Grafico Input Live',
    description: 'Trace scorrevole ACC / FRE / STE stile simulatore.',
    domId: 'hud-input-trace-card',
    multiInstance: false,
    defaultPlacement: { xPct: 99.0, yPct: 97.5, anchor: 'br', scale: 1.0, opacity: 1.0, bgStyle: 'glass', cameraRule: 'all' },
    defaultOptions: {
      showNumbers: true,
    },
    optionDefs: [
      { key: 'showNumbers', type: 'bool', label: 'Valori numerici' },
    ],
  },
  bottom_bar: {
    type: 'bottom_bar',
    category: 'existing',
    label: 'Barra Telemetria Lineare',
    description: 'Barra inferiore classica con settori, tempo, marcia, km/h e RPM.',
    domId: 'f1-bottom-center',
    multiInstance: false,
    defaultPlacement: { xPct: 50.0, yPct: 98.0, anchor: 'bc', scale: 1.0, opacity: 1.0, bgStyle: 'solid', cameraRule: 'all' },
    defaultOptions: {
      showSectors: true,
      showPhysicsStatus: true,
      showBadges: true,
    },
    optionDefs: [
      { key: 'showSectors', type: 'bool', label: 'Settori S1 / S2 / S3' },
      { key: 'showPhysicsStatus', type: 'bool', label: 'Riga stato fisica' },
      { key: 'showBadges', type: 'bool', label: 'Badge mescola / meteo' },
    ],
  },
  halo_hud: {
    type: 'halo_hud',
    category: 'existing',
    label: 'Arco Halo Broadcast',
    description: 'Telemetria onboard F1 2026 ad arco (adattata per F1/WEC/GT3/Classic).',
    domId: 'f1-halo-hud',
    multiInstance: false,
    defaultPlacement: { xPct: 50.0, yPct: 96.5, anchor: 'bc', scale: 0.92, opacity: 1.0, bgStyle: 'transparent', cameraRule: 'hide_cockpit' },
    defaultOptions: {
      showSideWings: true,
    },
    optionDefs: [
      { key: 'showSideWings', type: 'bool', label: 'Ali laterali (rivale / TL / marce)' },
    ],
  },
  timing_cards: {
    type: 'timing_cards',
    category: 'existing',
    label: 'Card Tempi Broadcast',
    description: 'Card tempi inferiori usate in qualifica, libere e multiplayer.',
    domId: 'f1-timing-cards-dock',
    multiInstance: false,
    defaultPlacement: { xPct: 50.0, yPct: 82.0, anchor: 'bc', scale: 0.95, opacity: 1.0, bgStyle: 'transparent', cameraRule: 'all' },
    defaultOptions: {
      alwaysShow: false,
    },
    optionDefs: [
      { key: 'alwaysShow', type: 'bool', label: 'Mostra anche in Gara single-player' },
    ],
  },
  pit_strategy: {
    type: 'pit_strategy',
    category: 'existing',
    label: 'Scelta Gomme & Box',
    description: 'Pulsante BOX e selezione prossima mescola pit stop (S/M/H/W).',
    domId: 'hud-race-pit-widget',
    multiInstance: false,
    defaultPlacement: { xPct: 99.0, yPct: 97.5, anchor: 'br', scale: 1.0, opacity: 1.0, bgStyle: 'solid', cameraRule: 'all' },
    defaultOptions: {
      showBoxButton: true,
      showCompounds: true,
    },
    optionDefs: [
      { key: 'showBoxButton', type: 'bool', label: 'Pulsante BOX [P]' },
      { key: 'showCompounds', type: 'bool', label: 'Scelta mescola (S/M/H/W)' },
    ],
  },

  // === B. NUOVI WIDGET MODULARI TELEMETRICI (8) ===
  speed_gear: {
    type: 'speed_gear',
    category: 'modular',
    label: 'Tachimetro & Marcia',
    description: 'Velocità digitale grande, marcia centrale e barra LED RPM.',
    multiInstance: false,
    defaultPlacement: { xPct: 50.0, yPct: 96.5, anchor: 'bc', scale: 1.0, opacity: 0.96, bgStyle: 'glass', cameraRule: 'all' },
    defaultOptions: {
      unit: 'kmh',
      showGear: true,
      showRpmBar: true,
      showClassBadge: true,
      showShiftFlash: true,
    },
    optionDefs: [
      { key: 'unit', type: 'select', label: 'Unità velocità', choices: ['kmh', 'mph', 'both'] },
      { key: 'showGear', type: 'bool', label: 'Mostra marcia' },
      { key: 'showRpmBar', type: 'bool', label: 'Barra LED RPM' },
      { key: 'showClassBadge', type: 'bool', label: 'Badge classe (GT3/WEC/CLASSIC)' },
      { key: 'showShiftFlash', type: 'bool', label: 'Lampeggio cambiata' },
    ],
  },
  g_force: {
    type: 'g_force',
    category: 'modular',
    label: 'G-Force Ball',
    description: 'Cerchio d’aderenza live con G laterali, longitudinali e picchi.',
    multiInstance: false,
    defaultPlacement: { xPct: 84.0, yPct: 78.0, anchor: 'br', scale: 1.0, opacity: 0.96, bgStyle: 'glass', cameraRule: 'all' },
    defaultOptions: {
      maxG: 5.0,
      showNumeric: true,
      showTrail: true,
      autoClassScale: true,
    },
    optionDefs: [
      { key: 'autoClassScale', type: 'bool', label: 'Scala automatica per classe' },
      { key: 'maxG', type: 'select', label: 'Scala massima (G)', choices: [2.5, 4.0, 5.0, 6.5] },
      { key: 'showNumeric', type: 'bool', label: 'Valori numerici Lat / Lon' },
      { key: 'showTrail', type: 'bool', label: 'Picco massimo G' },
    ],
  },
  pedals_live: {
    type: 'pedals_live',
    category: 'modular',
    label: 'Pedali Live',
    description: 'Barre reattive Gas / Freno / Sterzo con spie clip ABS/TC.',
    multiInstance: false,
    defaultPlacement: { xPct: 33.0, yPct: 96.5, anchor: 'bc', scale: 1.0, opacity: 0.96, bgStyle: 'glass', cameraRule: 'all' },
    defaultOptions: {
      showThrottle: true,
      showBrake: true,
      showSteer: true,
      showValues: true,
      orientation: 'vertical',
    },
    optionDefs: [
      { key: 'orientation', type: 'select', label: 'Orientamento', choices: ['vertical', 'horizontal'] },
      { key: 'showThrottle', type: 'bool', label: 'Barra Gas' },
      { key: 'showBrake', type: 'bool', label: 'Barra Freno' },
      { key: 'showSteer', type: 'bool', label: 'Indicatore Sterzo' },
      { key: 'showValues', type: 'bool', label: 'Percentuali numeriche' },
    ],
  },
  lap_delta: {
    type: 'lap_delta',
    category: 'modular',
    label: 'Delta & Tempo Giro',
    description: 'Cronometro giro live, ultimo/miglior giro e barra delta verde/rossa.',
    multiInstance: false,
    defaultPlacement: { xPct: 50.0, yPct: 3.0, anchor: 'tc', scale: 1.0, opacity: 0.96, bgStyle: 'glass', cameraRule: 'all' },
    defaultOptions: {
      referenceMode: 'personal',
      showCurrent: true,
      showLast: true,
      showBest: true,
      showDeltaBar: true,
      showSpeedTrend: true,
    },
    optionDefs: [
      {
        key: 'referenceMode',
        type: 'select',
        label: 'Riferimento Delta',
        choices: [
          { value: 'personal', label: 'Personale di sempre' },
          { value: 'global', label: 'Record Globale' },
          { value: 'session', label: 'Sessione attuale' },
        ],
      },
      { key: 'showCurrent', type: 'bool', label: 'Tempo giro corrente' },
      { key: 'showLast', type: 'bool', label: 'Ultimo giro' },
      { key: 'showBest', type: 'bool', label: 'Miglior giro' },
      { key: 'showDeltaBar', type: 'bool', label: 'Barra delta visiva' },
      { key: 'showSpeedTrend', type: 'bool', label: 'Trend velocità vs ghost' },
    ],
  },
  sectors_strip: {
    type: 'sectors_strip',
    category: 'modular',
    label: 'Settori S1 / S2 / S3',
    description: 'Striscia compatta dei 3 settori con colori viola, verde, giallo e micro-settori.',
    multiInstance: false,
    defaultPlacement: { xPct: 50.0, yPct: 14.5, anchor: 'tc', scale: 1.0, opacity: 0.96, bgStyle: 'glass', cameraRule: 'all' },
    defaultOptions: {
      showTimes: true,
      showLabels: true,
      showMicroSectors: true,
      compact: false,
    },
    optionDefs: [
      { key: 'showTimes', type: 'bool', label: 'Mostra tempi numerici' },
      { key: 'showLabels', type: 'bool', label: 'Mostra etichette S1/S2/S3' },
      { key: 'showMicroSectors', type: 'bool', label: 'Micro-settori sotto ogni settore' },
      { key: 'compact', type: 'bool', label: 'Modalità compatta' },
    ],
  },
  micro_sectors: {
    type: 'micro_sectors',
    category: 'modular',
    label: 'Micro-Settori Live',
    description: 'Barra dedicata dei mini-settori (~220m ciascuno) stile F1: viola, verde e giallo.',
    multiInstance: false,
    defaultPlacement: { xPct: 50.0, yPct: 21.5, anchor: 'tc', scale: 1.0, opacity: 0.96, bgStyle: 'glass', cameraRule: 'all' },
    defaultOptions: {
      showSectorLabels: true,
      showLegend: true,
    },
    optionDefs: [
      { key: 'showSectorLabels', type: 'bool', label: 'Etichette S1 / S2 / S3' },
      { key: 'showLegend', type: 'bool', label: 'Legenda colori Viola/Verde/Giallo' },
    ],
  },
  electronics_status: {
    type: 'electronics_status',
    category: 'modular',
    label: 'Elettronica & Carico',
    description: 'Spie ABS, TC, LOCKUP, ERS/BOOST, Downforce, superficie e Track Limits.',
    multiInstance: false,
    defaultPlacement: { xPct: 68.0, yPct: 96.5, anchor: 'bc', scale: 1.0, opacity: 0.96, bgStyle: 'glass', cameraRule: 'all' },
    defaultOptions: {
      showAbs: true,
      showTc: true,
      showLockup: true,
      showDownforce: true,
      showSurface: true,
      showTrackLimits: true,
    },
    optionDefs: [
      { key: 'showAbs', type: 'bool', label: 'Spia ABS' },
      { key: 'showTc', type: 'bool', label: 'Spia TC' },
      { key: 'showLockup', type: 'bool', label: 'Spia LOCKUP' },
      { key: 'showDownforce', type: 'bool', label: 'Downforce (kg)' },
      { key: 'showSurface', type: 'bool', label: 'Superficie attuale' },
      { key: 'showTrackLimits', type: 'bool', label: 'Contatore Track Limits' },
    ],
  },
  position_lap: {
    type: 'position_lap',
    category: 'modular',
    label: 'Posizione & Giro',
    description: 'Badge gara P#/Tot, giro corrente, giri rimanenti e classe.',
    multiInstance: false,
    defaultPlacement: { xPct: 2.0, yPct: 2.0, anchor: 'tl', scale: 1.0, opacity: 0.96, bgStyle: 'glass', cameraRule: 'all' },
    defaultOptions: {
      showTotalCars: true,
      showRemaining: true,
      showClassBadge: true,
    },
    optionDefs: [
      { key: 'showTotalCars', type: 'bool', label: 'Totale vetture in pista' },
      { key: 'showRemaining', type: 'bool', label: 'Giri rimanenti' },
      { key: 'showClassBadge', type: 'bool', label: 'Badge classe' },
    ],
  },
  wind_compact: {
    type: 'wind_compact',
    category: 'modular',
    label: 'Bussola Vento Compatta',
    description: 'Freccia direzione vento relativa alla vettura e intensità in km/h.',
    multiInstance: false,
    defaultPlacement: { xPct: 98.5, yPct: 30.0, anchor: 'tr', scale: 1.0, opacity: 0.96, bgStyle: 'glass', cameraRule: 'all' },
    defaultOptions: {
      showDirectionText: true,
      showSpeed: true,
      showRelativeArrow: true,
    },
    optionDefs: [
      { key: 'showDirectionText', type: 'bool', label: 'Sigla cardinale (N/NE/...)' },
      { key: 'showSpeed', type: 'bool', label: 'Velocità km/h' },
      { key: 'showRelativeArrow', type: 'bool', label: 'Freccia direzione' },
    ],
  },

  // === C. WIDGET SCHEDA DATI LIBERA MULTI-ISTANZA (1) ===
  custom_metrics: {
    type: 'custom_metrics',
    category: 'custom',
    label: 'Scheda Dati Libera',
    description: 'Scegli liberamente quali e quante metriche mostrare (anche più schede diverse!).',
    multiInstance: true,
    defaultPlacement: { xPct: 2.0, yPct: 72.0, anchor: 'bl', scale: 1.0, opacity: 0.96, bgStyle: 'glass', cameraRule: 'all' },
    defaultOptions: {
      title: 'DATI LIVE',
      columns: 2,
      showLabels: true,
      metrics: ['speedKmh', 'gear', 'rpm', 'downforceKg', 'tireTempAvg', 'delta'],
    },
    optionDefs: [
      { key: 'title', type: 'text', label: 'Titolo scheda' },
      { key: 'columns', type: 'select', label: 'Colonne', choices: [1, 2, 3] },
      { key: 'showLabels', type: 'bool', label: 'Mostra etichette' },
      { key: 'metrics', type: 'metrics', label: 'Metriche visualizzate' },
    ],
  },
});

export const WIDGET_CATALOG_LIST = Object.freeze(Object.values(WIDGET_CATALOG));

const ANCHOR_ID_SET = new Set(WIDGET_ANCHORS.map((a) => a.id));
const BG_STYLE_SET = new Set(WIDGET_BG_STYLES.map((b) => b.id));
const CAMERA_RULE_SET = new Set(WIDGET_CAMERA_RULES.map((r) => r.id));

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function makeId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createWidgetInstance(type, overrides = {}) {
  const def = WIDGET_CATALOG[type];
  if (!def) return null;
  const placement = def.defaultPlacement;
  const defaultOpts = def.defaultOptions || {};
  const mergedOpts = { ...defaultOpts };
  if (overrides.options && typeof overrides.options === 'object') {
    for (const [k, v] of Object.entries(overrides.options)) {
      if (k === 'metrics' && Array.isArray(v)) {
        mergedOpts.metrics = v.filter((m) => CUSTOM_METRIC_ID_SET.has(m));
      } else {
        mergedOpts[k] = v;
      }
    }
  }
  if (type === 'custom_metrics') {
    if (!Array.isArray(mergedOpts.metrics) || mergedOpts.metrics.length === 0) {
      mergedOpts.metrics = [...defaultOpts.metrics];
    }
  }

  const anchor = ANCHOR_ID_SET.has(overrides.anchor) ? overrides.anchor : placement.anchor;
  const bgStyle = BG_STYLE_SET.has(overrides.bgStyle) ? overrides.bgStyle : placement.bgStyle;
  const cameraRule = CAMERA_RULE_SET.has(overrides.cameraRule)
    ? overrides.cameraRule
    : placement.cameraRule;

  return {
    instanceId:
      typeof overrides.instanceId === 'string' && overrides.instanceId.trim()
        ? overrides.instanceId.trim().slice(0, 48)
        : def.multiInstance
          ? makeId(`w_${type}`)
          : `w_${type}`,
    type,
    enabled: overrides.enabled !== undefined ? Boolean(overrides.enabled) : true,
    xPct: clamp(Number.isFinite(Number(overrides.xPct)) ? Number(overrides.xPct) : placement.xPct, 0, 100),
    yPct: clamp(Number.isFinite(Number(overrides.yPct)) ? Number(overrides.yPct) : placement.yPct, 0, 100),
    anchor,
    scale: clamp(Number.isFinite(Number(overrides.scale)) ? Number(overrides.scale) : placement.scale, 0.5, 1.6),
    opacity: clamp(Number.isFinite(Number(overrides.opacity)) ? Number(overrides.opacity) : placement.opacity, 0.25, 1.0),
    bgStyle,
    cameraRule,
    options: mergedOpts,
  };
}

/**
 * Converte uno dei 4 preset HUD esistenti (`broadcast`, `lama`, `f1_arc`, `minimal`)
 * in un profilo `custom` completamente editabile.
 */
export function buildCustomProfileFromPreset(presetId = 'broadcast', customName = null, profileId = null) {
  const pid = String(presetId || 'broadcast').trim();
  const makeW = (type, overrides) => createWidgetInstance(type, overrides);

  let defaultName = 'Da F1 Broadcast';
  let widgets = [];

  if (pid === 'lama') {
    defaultName = 'Da Lama Telemetry';
    widgets = [
      makeW('timing_tower', {
        xPct: 0.8, yPct: 1.5, anchor: 'tl', scale: 0.96,
        options: { showHeader: true, showLapTimes: false, showSectors: false, showTower: false, maxRows: 5, showCompound: false, showLogos: false },
      }),
      makeW('track_map', { xPct: 99.0, yPct: 1.6, anchor: 'tr', scale: 1.0 }),
      makeW('bottom_bar', { xPct: 50.0, yPct: 98.0, anchor: 'bc', scale: 1.0 }),
      makeW('input_trace', { xPct: 99.0, yPct: 90.0, anchor: 'br', scale: 0.96 }),
      makeW('g_force', { xPct: 1.2, yPct: 97.5, anchor: 'bl', scale: 0.95 }),
      makeW('pit_strategy', { xPct: 99.0, yPct: 97.5, anchor: 'br', scale: 1.0 }),
    ];
  } else if (pid === 'f1_arc') {
    defaultName = 'Da F1-Like Compatto';
    widgets = [
      makeW('timing_tower', {
        xPct: 0.8, yPct: 1.5, anchor: 'tl', scale: 0.95,
        options: { showHeader: true, showLapTimes: true, showSectors: true, showTower: false, maxRows: 5, showCompound: true, showLogos: true },
      }),
      makeW('track_map', { xPct: 1.0, yPct: 98.0, anchor: 'bl', scale: 0.95 }),
      makeW('halo_hud', { xPct: 50.0, yPct: 97.0, anchor: 'bc', scale: 0.92, cameraRule: 'hide_cockpit' }),
      makeW('tyre_perf', { xPct: 99.0, yPct: 92.0, anchor: 'br', scale: 0.96 }),
      makeW('pit_strategy', { xPct: 99.0, yPct: 97.5, anchor: 'br', scale: 1.0 }),
      makeW('speed_gear', { xPct: 50.0, yPct: 96.5, anchor: 'bc', scale: 0.95, cameraRule: 'all', enabled: false }),
    ];
  } else if (pid === 'minimal') {
    defaultName = 'Da Minimale';
    widgets = [
      makeW('minimal_pill', { xPct: 1.2, yPct: 1.8, anchor: 'tl', scale: 1.0 }),
      makeW('bottom_bar', {
        xPct: 50.0, yPct: 98.0, anchor: 'bc', scale: 0.95,
        options: { showSectors: true, showPhysicsStatus: false, showBadges: false },
      }),
      makeW('lap_delta', { xPct: 50.0, yPct: 2.2, anchor: 'tc', scale: 0.92 }),
      makeW('pit_strategy', { xPct: 99.0, yPct: 97.5, anchor: 'br', scale: 1.0 }),
    ];
  } else {
    // 'broadcast' default
    defaultName = 'Il mio HUD';
    widgets = [
      makeW('timing_tower', { xPct: 0.8, yPct: 1.5, anchor: 'tl', scale: 1.0 }),
      makeW('track_map', { xPct: 99.0, yPct: 1.6, anchor: 'tr', scale: 1.0 }),
      makeW('halo_hud', { xPct: 50.0, yPct: 97.0, anchor: 'bc', scale: 0.94, cameraRule: 'hide_cockpit' }),
      makeW('tyre_perf', { xPct: 99.0, yPct: 91.0, anchor: 'br', scale: 1.0 }),
      makeW('pit_strategy', { xPct: 99.0, yPct: 97.5, anchor: 'br', scale: 1.0 }),
      makeW('timing_cards', { xPct: 50.0, yPct: 80.0, anchor: 'bc', scale: 0.95 }),
      makeW('speed_gear', { xPct: 50.0, yPct: 96.0, anchor: 'bc', scale: 0.92, enabled: false }),
      makeW('g_force', { xPct: 84.0, yPct: 96.5, anchor: 'br', scale: 0.9, enabled: false }),
      makeW('pedals_live', { xPct: 20.0, yPct: 96.5, anchor: 'bl', scale: 0.95, enabled: false }),
    ];
  }

  return {
    id: profileId || makeId('hudprof'),
    name: String(customName || defaultName).trim().slice(0, 32) || 'Il mio HUD',
    updatedAt: new Date().toISOString(),
    widgets: widgets.filter(Boolean),
  };
}

export function normalizeCustomHudProfile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 48)
      : makeId('hudprof');
  const name =
    typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.trim().slice(0, 32)
      : 'Profilo HUD';
  const rawWidgets = Array.isArray(raw.widgets) ? raw.widgets : [];
  const seenIds = new Set();
  const seenSingletonTypes = new Set();
  const widgets = [];

  for (const rw of rawWidgets) {
    if (!rw || typeof rw !== 'object') continue;
    const def = WIDGET_CATALOG[rw.type];
    if (!def) continue;
    if (!def.multiInstance && seenSingletonTypes.has(def.type)) continue;
    const inst = createWidgetInstance(def.type, rw);
    if (!inst) continue;
    if (seenIds.has(inst.instanceId)) {
      inst.instanceId = makeId(`w_${def.type}`);
    }
    seenIds.add(inst.instanceId);
    if (!def.multiInstance) seenSingletonTypes.add(def.type);
    widgets.push(inst);
  }

  if (widgets.length === 0) {
    return buildCustomProfileFromPreset('broadcast', name, id);
  }

  return {
    id,
    name,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString(),
    widgets,
  };
}

export function createDefaultCustomHudState() {
  const defaultProf = buildCustomProfileFromPreset('broadcast', 'Il mio HUD', 'prof_default');
  const telemetryProf = buildCustomProfileFromPreset('lama', 'Sim Telemetry', 'prof_sim');
  telemetryProf.widgets.push(
    createWidgetInstance('speed_gear', { xPct: 50.0, yPct: 97.5, anchor: 'bc', scale: 0.96, enabled: true }),
    createWidgetInstance('pedals_live', { xPct: 31.0, yPct: 97.5, anchor: 'bc', scale: 0.95, enabled: true }),
    createWidgetInstance('electronics_status', { xPct: 69.0, yPct: 97.5, anchor: 'bc', scale: 0.95, enabled: true })
  );
  // Disattiva bottom_bar in Sim Telemetry per lasciare pulita la combo speed_gear + pedals + electronics
  const bb = telemetryProf.widgets.find((w) => w.type === 'bottom_bar');
  if (bb) bb.enabled = false;

  return {
    version: CUSTOM_HUD_SCHEMA_VERSION,
    activeProfileId: defaultProf.id,
    profiles: [defaultProf, telemetryProf],
  };
}

export function normalizeCustomHudStore(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.profiles) || raw.profiles.length === 0) {
    return createDefaultCustomHudState();
  }
  const seenProfIds = new Set();
  const profiles = [];
  for (const rp of raw.profiles) {
    if (profiles.length >= CUSTOM_HUD_MAX_PROFILES) break;
    const prof = normalizeCustomHudProfile(rp);
    if (!prof) continue;
    if (seenProfIds.has(prof.id)) prof.id = makeId('hudprof');
    seenProfIds.add(prof.id);
    profiles.push(prof);
  }
  if (profiles.length === 0) {
    return createDefaultCustomHudState();
  }
  const activeProfileId = profiles.some((p) => p.id === raw.activeProfileId)
    ? raw.activeProfileId
    : profiles[0].id;
  return {
    version: CUSTOM_HUD_SCHEMA_VERSION,
    activeProfileId,
    profiles,
  };
}

export function getActiveCustomHudProfile(store) {
  const safeStore = normalizeCustomHudStore(store);
  return safeStore.profiles.find((p) => p.id === safeStore.activeProfileId) || safeStore.profiles[0];
}

export function loadCustomHudStore() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultCustomHudState();
  }
  try {
    const raw = window.localStorage.getItem(getScopedStorageKey(CUSTOM_HUD_STORAGE_KEY));
    if (!raw) return createDefaultCustomHudState();
    return normalizeCustomHudStore(JSON.parse(raw));
  } catch {
    return createDefaultCustomHudState();
  }
}

export function saveCustomHudStore(store) {
  const normalized = normalizeCustomHudStore(store);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(
        getScopedStorageKey(CUSTOM_HUD_STORAGE_KEY),
        JSON.stringify(normalized)
      );
    } catch {
      // ignore quota errors
    }
  }
  return normalized;
}

export function cloneCustomHudProfile(profile) {
  return JSON.parse(JSON.stringify(profile));
}

export function createCustomHudProfile(store, name = 'Nuovo HUD', presetId = 'broadcast') {
  const next = normalizeCustomHudStore(store);
  if (next.profiles.length >= CUSTOM_HUD_MAX_PROFILES) {
    return { store: next, profile: getActiveCustomHudProfile(next), error: `Limite massimo (${CUSTOM_HUD_MAX_PROFILES}) profili raggiunto.` };
  }
  const profile = buildCustomProfileFromPreset(presetId, name);
  next.profiles.push(profile);
  next.activeProfileId = profile.id;
  return { store: next, profile, error: null };
}

export function duplicateCustomHudProfile(store, profileId) {
  const next = normalizeCustomHudStore(store);
  if (next.profiles.length >= CUSTOM_HUD_MAX_PROFILES) {
    return { store: next, profile: getActiveCustomHudProfile(next), error: `Limite massimo (${CUSTOM_HUD_MAX_PROFILES}) profili raggiunto.` };
  }
  const src = next.profiles.find((p) => p.id === profileId) || next.profiles[0];
  const copy = normalizeCustomHudProfile({
    ...cloneCustomHudProfile(src),
    id: makeId('hudprof'),
    name: `${src.name} (Copia)`.slice(0, 32),
    updatedAt: new Date().toISOString(),
  });
  next.profiles.push(copy);
  next.activeProfileId = copy.id;
  return { store: next, profile: copy, error: null };
}

export function renameCustomHudProfile(store, profileId, newName) {
  const next = normalizeCustomHudStore(store);
  const target = next.profiles.find((p) => p.id === profileId);
  if (target) {
    const clean = String(newName || '').trim().slice(0, 32);
    if (clean) {
      target.name = clean;
      target.updatedAt = new Date().toISOString();
    }
  }
  return next;
}

export function deleteCustomHudProfile(store, profileId) {
  const next = normalizeCustomHudStore(store);
  if (next.profiles.length <= 1) {
    return { store: next, deleted: false, error: 'Deve rimanere almeno un profilo personalizzato.' };
  }
  const idx = next.profiles.findIndex((p) => p.id === profileId);
  if (idx < 0) return { store: next, deleted: false, error: null };
  next.profiles.splice(idx, 1);
  if (!next.profiles.some((p) => p.id === next.activeProfileId)) {
    next.activeProfileId = next.profiles[0].id;
  }
  return { store: next, deleted: true, error: null };
}

export function upsertCustomHudProfile(store, profile) {
  const next = normalizeCustomHudStore(store);
  const norm = normalizeCustomHudProfile(profile);
  if (!norm) return next;
  norm.updatedAt = new Date().toISOString();
  const idx = next.profiles.findIndex((p) => p.id === norm.id);
  if (idx >= 0) {
    next.profiles[idx] = norm;
  } else if (next.profiles.length < CUSTOM_HUD_MAX_PROFILES) {
    next.profiles.push(norm);
  }
  next.activeProfileId = norm.id;
  return next;
}

export function exportCustomHudProfileJson(profile) {
  const norm = normalizeCustomHudProfile(profile);
  if (!norm) throw new Error('Profilo HUD non valido.');
  return JSON.stringify(
    {
      format: CUSTOM_HUD_FORMAT_ID,
      version: CUSTOM_HUD_SCHEMA_VERSION,
      profile: norm,
    },
    null,
    2
  );
}

export function importCustomHudProfileJson(rawText) {
  try {
    const parsed = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Il file non contiene un JSON valido.' };
    }
    const rawProfile = parsed.profile && typeof parsed.profile === 'object' ? parsed.profile : parsed;
    if (!Array.isArray(rawProfile.widgets) || rawProfile.widgets.length === 0) {
      return { ok: false, error: 'Il profilo JSON non contiene widget validi.' };
    }
    const profile = normalizeCustomHudProfile({
      ...rawProfile,
      id: makeId('hudprof'),
      updatedAt: new Date().toISOString(),
    });
    if (!profile) {
      return { ok: false, error: 'Impossibile validare i widget del profilo.' };
    }
    return { ok: true, profile };
  } catch (err) {
    return { ok: false, error: err?.message || 'Errore parsing JSON.' };
  }
}

/**
 * Determina se un widget è visibile per la telecamera attiva (`tcam` | `cockpit` | `bonnet`).
 */
export function getEffectiveWidgetVisibility(widget, cameraModeId = 'tcam') {
  if (!widget || !widget.enabled) return false;
  const rule = widget.cameraRule || 'all';
  if (rule === 'hide_cockpit' && cameraModeId === 'cockpit') return false;
  if (rule === 'tcam_only' && cameraModeId !== 'tcam') return false;
  return true;
}

/**
 * Calcola il transform CSS corrispondente all'anchor e scala del widget.
 */
export function getAnchorTranslateCss(anchor = 'tl') {
  switch (anchor) {
    case 'tr': return 'translate(-100%, 0%)';
    case 'bl': return 'translate(0%, -100%)';
    case 'br': return 'translate(-100%, -100%)';
    case 'tc': return 'translate(-50%, 0%)';
    case 'bc': return 'translate(-50%, -100%)';
    case 'cc': return 'translate(-50%, -50%)';
    case 'tl':
    default:
      return 'translate(0%, 0%)';
  }
}

/**
 * Applica posizionamento, scala, opacità e stile sfondo a un elemento DOM di un widget.
 */
export function applyWidgetPlacementToElement(el, widgetCfg) {
  if (!el || !widgetCfg) return;
  el.style.position = 'fixed';
  el.style.left = `${widgetCfg.xPct.toFixed(2)}%`;
  el.style.top = `${widgetCfg.yPct.toFixed(2)}%`;
  el.style.right = 'auto';
  el.style.bottom = 'auto';
  el.style.margin = '0';
  el.style.transformOrigin =
    widgetCfg.anchor === 'tr' ? 'top right'
    : widgetCfg.anchor === 'bl' ? 'bottom left'
    : widgetCfg.anchor === 'br' ? 'bottom right'
    : widgetCfg.anchor === 'tc' ? 'top center'
    : widgetCfg.anchor === 'bc' ? 'bottom center'
    : widgetCfg.anchor === 'cc' ? 'center center'
    : 'top left';
  el.style.transform = `${getAnchorTranslateCss(widgetCfg.anchor)} scale(${widgetCfg.scale.toFixed(2)})`;
  el.style.opacity = String(widgetCfg.opacity.toFixed(2));
  el.dataset.widgetBg = widgetCfg.bgStyle || 'solid';
  el.dataset.widgetInstance = widgetCfg.instanceId || widgetCfg.type || '';
}

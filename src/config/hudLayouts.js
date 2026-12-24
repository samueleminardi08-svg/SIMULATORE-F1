/**
 * Configurazione dei 4 layout HUD selezionabili in pista e nelle Impostazioni.
 * Node.js headless safe: accessi DOM / localStorage protetti da guard.
 */

import { getScopedStorageKey } from '../career/AccountStorage.js';

export const HUD_LAYOUT_STORAGE_KEY = 'f1_game_hud_layout_v1';
export const DEFAULT_HUD_LAYOUT_ID = 'broadcast';

export const HUD_LAYOUTS = Object.freeze([
  {
    id: 'broadcast',
    label: 'F1 Broadcast',
    shortLabel: 'F1',
    description:
      'Interfaccia ufficiale F1 TV 2026 completa: torre piloti a sinistra, Halo Telemetry in T-Cam, stato gomme 4 ruote e minimappa in alto a destra.',
  },
  {
    id: 'lama',
    label: 'Lama Telemetry',
    shortLabel: 'LAMA',
    description:
      'Stile simulatore compatto con barra inferiore lineare (anche in T-Cam), minimappa in alto a destra e grafico live ACC / FRE / STE in basso a destra.',
  },
  {
    id: 'f1_arc',
    label: 'F1-Like Compatto',
    shortLabel: 'COMP',
    description:
      'Visuale pista libera con mini box tempi in alto a sinistra, minimappa spostata in basso a sinistra, Halo / barra centrale e widget gomme a destra.',
  },
  {
    id: 'minimal',
    label: 'Minimale',
    shortLabel: 'MIN',
    description:
      'Solo l’essenziale per la guida pura: pillola giro/posizione in alto a sinistra e striscia compatta settori, marcia, velocità e RPM in basso.',
  },
  {
    id: 'custom',
    label: 'Personalizzato',
    shortLabel: 'CUSTOM',
    description:
      'Interfaccia creata da te: aggiungi, sposta, ridimensiona e configura ogni widget direttamente sopra la pista [U].',
  },
]);

const LAYOUT_MAP = new Map(HUD_LAYOUTS.map((l) => [l.id, l]));

export function normalizeHudLayoutId(rawId) {
  const key = String(rawId || '').trim();
  return LAYOUT_MAP.has(key) ? key : DEFAULT_HUD_LAYOUT_ID;
}

export function getHudLayoutConfig(layoutId) {
  return LAYOUT_MAP.get(normalizeHudLayoutId(layoutId)) || HUD_LAYOUTS[0];
}

export function cycleHudLayoutId(currentId) {
  const normalized = normalizeHudLayoutId(currentId);
  const idx = HUD_LAYOUTS.findIndex((l) => l.id === normalized);
  const nextIdx = idx >= 0 ? (idx + 1) % HUD_LAYOUTS.length : 0;
  return HUD_LAYOUTS[nextIdx].id;
}

export function loadSavedHudLayout() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return DEFAULT_HUD_LAYOUT_ID;
  }
  try {
    return normalizeHudLayoutId(
      window.localStorage.getItem(getScopedStorageKey(HUD_LAYOUT_STORAGE_KEY))
    );
  } catch {
    return DEFAULT_HUD_LAYOUT_ID;
  }
}

export function saveHudLayout(layoutId) {
  const normalized = normalizeHudLayoutId(layoutId);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(getScopedStorageKey(HUD_LAYOUT_STORAGE_KEY), normalized);
    } catch {
      // ignore quota / storage errors
    }
  }
  return normalized;
}

export function applyHudLayoutToBody(layoutId) {
  const normalized = normalizeHudLayoutId(layoutId);
  if (typeof document !== 'undefined' && document.body) {
    document.body.dataset.hudLayout = normalized;
  }
  return normalized;
}

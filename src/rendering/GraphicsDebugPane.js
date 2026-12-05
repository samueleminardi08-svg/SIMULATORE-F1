/**
 * Pannello Debug Grafico live basato su Tweakpane (lazy-loaded):
 * - Zero impatto sul bundle e sui 60 FPS durante il gioco normale: `tweakpane` viene importato
 *   dinamicamente SOLO quando l'URL contiene `?debug=1` oppure premendo `F8`.
 * - Consente di tarare in tempo reale post-processing (`pmndrs/postprocessing`: Bloom, SMAA,
 *   Vignette, Tone Mapping), Esposizione, intensità HDRI, luci e densità nebbia.
 */

import { ToneMappingMode } from 'postprocessing';
import { SCENE_VISUAL_CONFIG } from './SceneManager.js';

const TONE_MAPPING_OPTIONS = {
  'ACES Filmic': ToneMappingMode.ACES_FILMIC,
  AgX: ToneMappingMode.AGX,
  Neutral: ToneMappingMode.NEUTRAL,
  Reinhard2: ToneMappingMode.REINHARD2,
  Uncharted2: ToneMappingMode.UNCHARTED2,
};

export function initGraphicsDebugPane(sceneManager) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !sceneManager) {
    return { toggle: () => {}, dispose: () => {} };
  }

  let pane = null;
  let containerEl = null;
  let isVisible = false;
  let isLoading = false;

  const params = {
    postEnabled: true,
    toneMappingMode: ToneMappingMode.ACES_FILMIC,
    exposure: 1.0,
    bloomIntensity: 0.20,
    bloomThreshold: 1.12,
    bloomRadius: 0.5,
    vignetteDarkness: 0.14,
    smaaEnabled: true,
    envIntensity: 1.0,
    sunIntensity: 1.0,
    hemiIntensity: 1.0,
    fogDensity: 0.002,
  };

  const syncFromScene = () => {
    const st = sceneManager.getPostProcessingState?.();
    if (!st) return;
    params.postEnabled = Boolean(st.enabled);
    params.toneMappingMode = st.toneMappingMode;
    params.exposure = Number(st.exposure.toFixed(3));
    params.bloomIntensity = Number(st.bloomIntensity.toFixed(3));
    params.bloomThreshold = Number(st.bloomThreshold.toFixed(3));
    params.bloomRadius = Number(st.bloomRadius.toFixed(3));
    params.vignetteDarkness = Number(st.vignetteDarkness.toFixed(3));
    params.smaaEnabled = Boolean(st.smaaEnabled);
    params.envIntensity = Number(st.envIntensity.toFixed(3));
    params.sunIntensity = Number(st.sunIntensity.toFixed(3));
    params.hemiIntensity = Number(st.hemiIntensity.toFixed(3));
    params.fogDensity = Number(st.fogDensity.toFixed(5));
    pane?.refresh();
  };

  const applyPostOverrides = () => {
    SCENE_VISUAL_CONFIG.postProcessing.enabled = Boolean(params.postEnabled);
    sceneManager.setPostDebugOverrides({
      bloomIntensity: params.bloomIntensity,
      bloomThreshold: params.bloomThreshold,
      bloomRadius: params.bloomRadius,
      vignetteDarkness: params.vignetteDarkness,
      smaaEnabled: params.smaaEnabled,
      toneMappingMode: params.toneMappingMode,
    });
  };

  const applyLighting = () => {
    if (sceneManager.renderer) {
      sceneManager.renderer.toneMappingExposure = params.exposure;
    }
    if (sceneManager.scene) {
      sceneManager.scene.environmentIntensity = params.envIntensity;
      if (sceneManager.scene.fog && 'density' in sceneManager.scene.fog) {
        sceneManager.scene.fog.density = params.fogDensity;
      }
    }
    if (sceneManager.sunLight) {
      sceneManager.sunLight.intensity = params.sunIntensity;
    }
    if (sceneManager.hemiLight) {
      sceneManager.hemiLight.intensity = params.hemiIntensity;
    }
  };

  const ensurePane = async () => {
    if (pane) return pane;
    if (isLoading) return null;
    isLoading = true;
    try {
      const { Pane } = await import('tweakpane');
      containerEl = document.createElement('div');
      containerEl.id = 'f1-tweakpane-debug';
      containerEl.style.cssText =
        'position:fixed;top:64px;right:14px;z-index:9999;width:280px;max-height:calc(100vh - 96px);overflow-y:auto;box-shadow:0 16px 36px rgba(0,0,0,0.55);border-radius:8px;';
      document.body.appendChild(containerEl);

      syncFromScene();

      pane = new Pane({
        title: 'F1 Grafica & Post-FX [F8]',
        container: containerEl,
      });

      const postFolder = pane.addFolder({ title: 'Post-Processing (pmndrs)', expanded: true });
      postFolder.addBinding(params, 'postEnabled', { label: 'Attivo' }).on('change', applyPostOverrides);
      postFolder
        .addBinding(params, 'toneMappingMode', { label: 'Tone Map', options: TONE_MAPPING_OPTIONS })
        .on('change', applyPostOverrides);
      postFolder
        .addBinding(params, 'exposure', { label: 'Esposizione', min: 0.4, max: 1.8, step: 0.01 })
        .on('change', applyLighting);
      postFolder
        .addBinding(params, 'bloomIntensity', { label: 'Bloom', min: 0, max: 1.5, step: 0.01 })
        .on('change', applyPostOverrides);
      postFolder
        .addBinding(params, 'bloomThreshold', { label: 'Soglia', min: 0.4, max: 2.0, step: 0.01 })
        .on('change', applyPostOverrides);
      postFolder
        .addBinding(params, 'bloomRadius', { label: 'Raggio', min: 0.1, max: 0.95, step: 0.01 })
        .on('change', applyPostOverrides);
      postFolder
        .addBinding(params, 'vignetteDarkness', { label: 'Vignette', min: 0, max: 0.65, step: 0.01 })
        .on('change', applyPostOverrides);
      postFolder.addBinding(params, 'smaaEnabled', { label: 'SMAA AA' }).on('change', applyPostOverrides);

      const lightFolder = pane.addFolder({ title: 'Luci & Atmosfera', expanded: true });
      lightFolder
        .addBinding(params, 'envIntensity', { label: 'HDRI Env', min: 0, max: 2.5, step: 0.02 })
        .on('change', applyLighting);
      lightFolder
        .addBinding(params, 'sunIntensity', { label: 'Sole / Key', min: 0, max: 3.0, step: 0.02 })
        .on('change', applyLighting);
      lightFolder
        .addBinding(params, 'hemiIntensity', { label: 'Emisferica', min: 0, max: 2.5, step: 0.02 })
        .on('change', applyLighting);
      lightFolder
        .addBinding(params, 'fogDensity', { label: 'Nebbia', min: 0, max: 0.03, step: 0.0002 })
        .on('change', applyLighting);

      const actionsFolder = pane.addFolder({ title: 'Azioni', expanded: true });
      actionsFolder.addButton({ title: 'Leggi Valori Scena' }).on('click', () => {
        syncFromScene();
      });
      actionsFolder.addButton({ title: 'Ripristina Default' }).on('click', () => {
        SCENE_VISUAL_CONFIG.postProcessing.enabled = true;
        sceneManager.setPostDebugOverrides(null);
        syncFromScene();
      });
      actionsFolder.addButton({ title: 'Copia JSON' }).on('click', () => {
        const txt = JSON.stringify(params, null, 2);
        navigator.clipboard?.writeText?.(txt).catch(() => {});
        console.info('[Tweakpane F1 Graphics]', txt);
      });

      return pane;
    } finally {
      isLoading = false;
    }
  };

  const setVisible = async (next) => {
    isVisible = Boolean(next);
    if (isVisible) {
      await ensurePane();
      syncFromScene();
    }
    if (containerEl) {
      containerEl.style.display = isVisible ? 'block' : 'none';
    }
  };

  const toggle = () => {
    setVisible(!isVisible);
  };

  const onKeyDown = (e) => {
    if (e.code === 'F8' && !e.repeat) {
      e.preventDefault();
      toggle();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const searchParams = new URLSearchParams(window.location.search);
  if (searchParams.get('debug') === '1') {
    setVisible(true);
  }

  return {
    toggle,
    setVisible,
    syncFromScene,
    dispose: () => {
      window.removeEventListener('keydown', onKeyDown);
      pane?.dispose?.();
      containerEl?.remove?.();
      pane = null;
      containerEl = null;
    },
  };
}

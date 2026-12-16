/**
 * Pannello Debug Grafico live basato su Tweakpane (lazy-loaded):
 * - Zero impatto sul bundle e sui 60 FPS durante il gioco normale: `tweakpane` viene importato
 *   dinamicamente SOLO quando l'URL contiene `?debug=1` oppure premendo `F8`.
 * - Consente di tarare in tempo reale post-processing (`pmndrs/postprocessing`: Bloom, SMAA,
 *   Vignette, Tone Mapping), Esposizione, intensità HDRI, luci e densità nebbia.
 */

import { ToneMappingMode } from 'postprocessing';
import { SCENE_VISUAL_CONFIG } from './SceneManager.js';
import { GT7_TONE_MAPPING_MODE } from './Gt7ToneMapping.js';

const TONE_MAPPING_OPTIONS = {
  'GT7 (Color Volume)': GT7_TONE_MAPPING_MODE,
  'ACES Filmic': ToneMappingMode.ACES_FILMIC,
  AgX: ToneMappingMode.AGX,
  Neutral: ToneMappingMode.NEUTRAL,
  Reinhard2: ToneMappingMode.REINHARD2,
  Uncharted2: ToneMappingMode.UNCHARTED2,
};

const GRAPHICS_QUALITY_OPTIONS = {
  Bassa: 'low',
  Media: 'medium',
  Alta: 'high',
  Ultra: 'ultra',
};

export function initGraphicsDebugPane(sceneManager) {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !sceneManager) {
    return { toggle: () => {}, dispose: () => {} };
  }

  let pane = null;
  let containerEl = null;
  let isVisible = false;
  let isLoading = false;

  const blurPaneFocus = () => {
    if (
      containerEl &&
      typeof document !== 'undefined' &&
      containerEl.contains(document.activeElement)
    ) {
      document.activeElement?.blur?.();
    }
  };

  const params = {
    graphicsQuality: 'high',
    postEnabled: true,
    toneMappingMode: GT7_TONE_MAPPING_MODE,
    exposure: 1.0,
    bloomIntensity: 0.20,
    bloomThreshold: 1.12,
    bloomRadius: 0.5,
    vignetteDarkness: 0.14,
    smaaEnabled: true,
    aoEnabled: true,
    aoDebug: false,
    softShadowsEnabled: true,
    surfaceDetail: true,
    motionBlurDetail: true,
    wetPuddles: true,
    wetnessOverride: -0.05,
    structureDetail: true,
    envIntensity: 1.0,
    sunIntensity: 1.0,
    hemiIntensity: 1.0,
    fogDensity: 0.002,
  };

  const syncFromScene = () => {
    const st = sceneManager.getPostProcessingState?.();
    if (!st) return;
    params.graphicsQuality = st.graphicsQuality || 'high';
    params.postEnabled = Boolean(st.enabled);
    params.toneMappingMode = st.toneMappingMode;
    params.exposure = Number(st.exposure.toFixed(3));
    params.bloomIntensity = Number(st.bloomIntensity.toFixed(3));
    params.bloomThreshold = Number(st.bloomThreshold.toFixed(3));
    params.bloomRadius = Number(st.bloomRadius.toFixed(3));
    params.vignetteDarkness = Number(st.vignetteDarkness.toFixed(3));
    params.smaaEnabled = Boolean(st.smaaEnabled);
    params.aoEnabled = Boolean(st.aoEnabled);
    params.aoDebug = Boolean(st.aoDebug);
    params.softShadowsEnabled = Boolean(st.softShadowsEnabled);
    params.surfaceDetail = Boolean(st.surfaceDetail);
    params.motionBlurDetail = Boolean(st.motionBlurDetail);
    params.wetPuddles = Boolean(st.wetPuddles);
    params.wetnessOverride = Number((st.wetnessOverride ?? -0.05).toFixed(2));
    params.structureDetail = Boolean(st.structureDetail ?? true);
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
      aoEnabled: params.aoEnabled,
      aoDebug: params.aoDebug,
      softShadowsEnabled: params.softShadowsEnabled,
      surfaceDetail: params.surfaceDetail,
      motionBlurDetail: params.motionBlurDetail,
      wetPuddles: params.wetPuddles,
      wetnessOverride: params.wetnessOverride,
      structureDetail: params.structureDetail,
    });
    blurPaneFocus();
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
    blurPaneFocus();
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
      containerEl.addEventListener('keydown', (ev) => {
        if (ev.code === 'Escape') {
          blurPaneFocus();
        }
      });
      document.body.appendChild(containerEl);

      syncFromScene();

      pane = new Pane({
        title: 'F1 Grafica & Post-FX [F8]',
        container: containerEl,
      });

      const qualityFolder = pane.addFolder({ title: 'Qualità & Ombre / AO', expanded: true });
      qualityFolder
        .addBinding(params, 'graphicsQuality', {
          label: 'Preset',
          options: GRAPHICS_QUALITY_OPTIONS,
        })
        .on('change', () => {
          sceneManager.setGraphicsQuality?.(params.graphicsQuality);
          syncFromScene();
          blurPaneFocus();
        });
      qualityFolder.addBinding(params, 'softShadowsEnabled', { label: 'Ombre Morbide' }).on('change', applyPostOverrides);
      qualityFolder.addBinding(params, 'aoEnabled', { label: 'SAO Half-Res' }).on('change', applyPostOverrides);
      qualityFolder.addBinding(params, 'aoDebug', { label: 'AO Debug' }).on('change', applyPostOverrides);
      qualityFolder.addBinding(params, 'surfaceDetail', { label: 'Asfalto Stocastico' }).on('change', applyPostOverrides);
      qualityFolder.addBinding(params, 'motionBlurDetail', { label: 'Motion Blur Suolo' }).on('change', applyPostOverrides);
      qualityFolder.addBinding(params, 'wetPuddles', { label: 'Pozzanghere 2D' }).on('change', applyPostOverrides);
      qualityFolder.addBinding(params, 'structureDetail', { label: 'Dettagli Strutture' }).on('change', applyPostOverrides);
      qualityFolder
        .addBinding(params, 'wetnessOverride', {
          label: 'Test Bagnato',
          min: -0.05,
          max: 1.0,
          step: 0.05,
        })
        .on('change', applyPostOverrides);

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
    } else {
      blurPaneFocus();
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
  const gameCanvasEl = document.getElementById('game-canvas');
  const onCanvasPointerDown = () => {
    blurPaneFocus();
  };
  window.addEventListener('keydown', onKeyDown);
  gameCanvasEl?.addEventListener('pointerdown', onCanvasPointerDown);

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
      gameCanvasEl?.removeEventListener('pointerdown', onCanvasPointerDown);
      pane?.dispose?.();
      containerEl?.remove?.();
      pane = null;
      containerEl = null;
    },
  };
}

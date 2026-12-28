/**
 * Gestore del Rendering 3D (Presentation Layer — Step 5).
 * Legge lo stato da WorldState senza mai modificarlo e aggiorna le mesh Three.js,
 * gli effetti atmosferici (pioggia + asfalto bagnato) e il fumo/spray gomme.
 */

import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import { buildTrackMeshGroup, buildTrackPreviewMeshGroup } from '../tracks/TrackBuilder.js';
import { getTrackBiomeConfig } from '../tracks/TrackBiomes.js';
import { TrackFloodlights } from '../tracks/TrackFloodlights.js';
import { createF1CarMesh } from '../cars/CarModel3D.js';
import { getDefaultModelForTeam, loadSavedTeamModelVariants } from '../config/classic_cars_data.js';
import { assetManager3D } from './AssetManager3D.js';
import {
  CameraController,
  loadHaloColumnMode,
  normalizeHaloColumnMode,
} from './CameraController.js';
import { GarageScene3D } from './GarageScene3D.js';
import { TrophyMuseumScene3D } from './TrophyMuseumScene3D.js';
import { DaySkyDome } from './DaySkyDome.js';
import { NightSky } from './NightSky.js';
import { PitGuideOverlay3D } from './PitGuideOverlay3D.js';
import { DynamicRacingLine, loadDynamicRacingLineMode } from './DynamicRacingLine.js';
import { PitStopAnimator3D } from './PitStopAnimator3D.js';
import { WeatherAndTireFx } from './WeatherAndTireFx.js';
import {
  DEFAULT_NIGHT_QUALITY,
  NIGHT_SKY_PARAMS,
  getNightCircuitProfile,
  getNightQualityConfig,
} from './NightLightingConfig.js';
import {
  getGraphicsQualityConfig,
  loadSavedGraphicsQuality,
  resolveEffectiveQualityConfig,
} from './GraphicsQualityConfig.js';
import {
  GT7_TONE_MAPPING_MODE,
  Gt7ToneMappingEffect,
  installGt7ThreeToneMapping,
} from './Gt7ToneMapping.js';
import {
  applySunShadowQuality,
  createSunLight,
  installSoftSunShadows,
  updateSunLightDirection,
} from './SoftSunShadow.js';
import { ScreenAoPass } from './ScreenAoPass.js';
import {
  setStructureDetailQuality,
  setStructureNightFactor,
  setTracksideWetness,
} from './StructureDetailShader.js';
import {
  setSurfaceDetailQuality,
  setSurfaceMotion,
} from './SurfaceDetailShader.js';
import {
  WetReflectionProbe,
  WET_LAMP_SLOTS,
  WET_WAKE_SLOTS,
  advanceAsphaltWetTime,
  setAsphaltWetFloodlights,
  setAsphaltWetQuality,
  setAsphaltWetState,
  setAsphaltWetWakes,
  standingWaterLevel,
} from './AsphaltSheenAndWet.js';
import {
  DEFAULT_SKY_PRESET_OPTION,
  PURE_SKY_HDR_SUN_HEADING_RAD,
  SKY_PRESETS,
  getSkyPresetById,
  loadSavedSkyPresetOption,
  resolveSkyPreset,
} from './SkyPresets.js';

/**
 * Parametri centralizzati di coesione visiva e fotorealismo (esposti per fine-tuning):
 * ombre dinamiche strette, bilanciamento PBR, nebbia atmosferica, bloom leggero e ACES exposure.
 */
export const SCENE_VISUAL_CONFIG = {
  shadow: {
    frustumHalfSize: 35,     // ±35m stretto attorno alla monoposto del giocatore
    overviewFrustumSize: 165,// frustum più ampio solo nella panoramica Track Select
    mapSize: 2048,           // 2048×2048 nitido con PCFSoftShadowMap
    bias: -0.00035,
    normalBias: 0.018,
    lightDistance: 120,
    near: 10,
    far: 320,
  },
  pbrEnvIntensity: {
    car: 0.78,
    trackHard: 0.16,         // asfalto / cordoli / barriere opachi e realistici
    nature: 0.22,            // terreno / alberi / natura
  },
  fog: {
    dryDensity: 0.00038,
    rainDensity: 0.00090,
    nightDensity: 0.00058,
    nightRainDensity: 0.00116,
  },
  postProcessing: {
    enabled: true,
    maxPixelRatio: 1.65,
    dayBloom: {
      threshold: 1.18,
      strength: 0.16,
      radius: 0.28,
      resolutionScale: 0.5,
    },
    exposureDry: 1.14,
    exposureWarm: 1.08,
    exposureRain: 1.02,
    exposureNight: 1.04,
    vignetteOpacity: 0.10,
  },
};

export class SceneManager {
  constructor(canvas, trackData, options = {}) {
    this.canvas = canvas;
    this.trackData = trackData;
    /** @type {Map<string, ReturnType<typeof createF1CarMesh>>} */
    this.carMeshes = new Map();
    this._currentWeather = null;
    this._previewWeather = null;
    this._envRequestId = 0;
    this._activeEnvKey = null;
    this._lastHdriEnvMap = null;
    this._presetBaseFogDensity = 0.0004;
    this.isGarageMode = true;
    this._garageViewMode = 'home';
    this._trackOrbitAngle = 0.45;
    this._trackCamPos = new THREE.Vector3(240, 140, 240);
    this._trackCamLook = new THREE.Vector3(0, 0, 0);
    this._tmpTrackTargetPos = new THREE.Vector3();
    this._tmpTrackTargetLook = new THREE.Vector3();
    this._lastRenderMs = performance.now();

    // Unified WebGL2 graphics quality preset (`low` | `medium` | `high` | `ultra`)
    const initialGraphicsCfg = getGraphicsQualityConfig(
      options.graphicsQuality || options.nightQuality || loadSavedGraphicsQuality()
    );
    this.graphicsQuality = initialGraphicsCfg.id;
    this.nightQuality = initialGraphicsCfg.nightQuality || DEFAULT_NIGHT_QUALITY;
    this._requestedSkyPreset =
      options.skyPreset || loadSavedSkyPresetOption() || DEFAULT_SKY_PRESET_OPTION;
    this._activeSkyPreset = SKY_PRESETS.clear_day;
    this._sunDir = new THREE.Vector3(0.45, 0.72, 0.52).normalize();
    this._skyRotationY = 0;
    this._isNightActive = false;
    this._nightElapsedSec = 0;
    this._nightComposer = null;
    this.composer = null;
    this._nightComposerLoading = false;
    this._nightRenderTarget = null;
    this._nightRenderPass = null;
    this._screenAoPass = null;
    this._aoCompositeEffect = null;
    this._gt7ToneMappingEffect = null;
    this._effectPass = null;
    this._bloomEffect = null;
    this._smaaEffect = null;
    this._vignetteEffect = null;
    this._toneMappingEffect = null;
    this._activeToneMappingMode = GT7_TONE_MAPPING_MODE;
    this._effectPassChainKey = '';
    this._lastUsedPostProcessing = false;
    this._contextLost = false;
    this._debugPostOverrides = null;
    this._activePostMode = 'garage';
    this._floodlightFocusVec = new THREE.Vector3();
    this._tmpMoonDir = new THREE.Vector3();
    this._interpPoseScratch = { x: 0, y: 0, z: 0, heading: 0 };
    this._activeInterpPose = { x: 0, y: 0, z: 0, heading: 0 };
    this._carSyncOptionsScratch = { trackSurface: null, dt: 1 / 60, x: 0, y: 0, z: 0, heading: 0 };
    this._lastShadowStateKey = '';
    this._isRainActive = false;
    this._prevCamWorldX = 0;
    this._prevCamWorldZ = 0;
    this._hasPrevCamPos = false;
    this._tunnelExposureBlend = 0;
    this._appliedTunnelExposureScale = 1.0;
    this._wetWakeRing = Array.from({ length: WET_WAKE_SLOTS }, () => ({
      active: false,
      x: 0,
      z: 0,
      radius: 3.4,
      strength: 0,
      life: 0,
    }));
    this._wetWakeWriteIdx = 0;
    this._wetWakeSampleAccum = 0;
    this._wetWakeScratch = [];
    this._wetLampScratch = Array.from({ length: WET_LAMP_SLOTS }, () => ({
      x: 0,
      y: 0,
      z: 0,
      radius: 2.2,
      r: 1,
      g: 1,
      b: 1,
    }));
    this._wetLampActiveList = [];
    this._probeHideList = [];
    this._probeFocusVec = new THREE.Vector3();
    this._wetReflectionProbe = new WetReflectionProbe();

    // Install Three.js r187 shader patches once before lit materials compile
    installGt7ThreeToneMapping();
    installSoftSunShadows();

    // 1. Renderer WebGL2 snello (GT7 Color Volume Tone Mapping + SRGBColorSpace + PCFShadowMap)
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this._onContextLost = (event) => {
      event?.preventDefault?.();
      this._contextLost = true;
    };
    this._onContextRestored = () => {
      this._contextLost = false;
      this._disposePostComposer();
      this._effectPassChainKey = '';
      this._lastShadowStateKey = '';
      this._currentWeather = null;
      this._activeEnvKey = null;
      this._applyRendererPixelRatio();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.nightSky?.setPixelRatio(this.renderer.getPixelRatio());
      const isTrackPreview = this.isGarageMode && this._garageViewMode === 'track';
      const isTrophies = this.isGarageMode && this._garageViewMode === 'trophies';
      if (this.isGarageMode && !isTrackPreview && !isTrophies) {
        this._applyStudioEnvironment();
      } else if (isTrophies) {
        this._applyTrophyMuseumEnvironment();
      } else {
        this._updateWeatherVisuals(
          isTrackPreview
            ? this._previewWeather || this._lastRenderedWeather || 'dry'
            : this._lastRenderedWeather || 'dry'
        );
      }
    };
    this.canvas?.addEventListener?.('webglcontextlost', this._onContextLost, false);
    this.canvas?.addEventListener?.('webglcontextrestored', this._onContextRestored, false);
    this._applyRendererPixelRatio();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = SCENE_VISUAL_CONFIG.postProcessing.exposureDry;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this._maxAnisotropy = Math.min(
      16,
      this.renderer.capabilities?.getMaxAnisotropy?.() || 16
    );
    assetManager3D.setMaxAnisotropy(this._maxAnisotropy);

    // 2. Scena 3D, cielo e nebbia atmosferica
    this.scene = new THREE.Scene();
    this._bgColor = new THREE.Color(0x07090e);
    this.scene.background = this._bgColor;
    this.scene.fog = new THREE.FogExp2(0x07090e, 0.022);

    // 3. Camera pista (2 visuali: Onboard T-Cam e Prima Persona Abitacolo) e camera menù isolata
    this.camera = new THREE.PerspectiveCamera(
      62,
      window.innerWidth / window.innerHeight,
      0.035,
      6500
    );
    this.menuCamera = new THREE.PerspectiveCamera(
      58,
      window.innerWidth / window.innerHeight,
      0.1,
      6500
    );
    this.cameraController = new CameraController(this.camera, options.defaultCameraMode || null);

    // 4. Illuminazione & Cupole Celesti (Diurna HDRI 2K con grading + Notturna procedurale)
    this._setupLights();
    this.daySkyDome = new DaySkyDome();
    this.daySkyDome.group.visible = false;
    this.scene.add(this.daySkyDome.group);
    this.nightSky = new NightSky();
    this.nightSky.group.visible = false;
    this.nightSky.setPixelRatio(this.renderer.getPixelRatio());
    this.scene.add(this.nightSky.group);

    // 5. Costruzione pista 3D (con PBR 2K per bioma e anisotropia massima) + torri faro notturne FIA
    const builtTrack = buildTrackMeshGroup(this.trackData, {
      maxAnisotropy: this._maxAnisotropy,
    });
    this.trackGroup = builtTrack.group;
    this.trackSurface = builtTrack.trackSurface;
    this.asphaltMaterial = builtTrack.asphaltMaterial;
    this.pitAsphaltMaterial = builtTrack.pitAsphaltMaterial || null;
    this.kerbMaterial = builtTrack.kerbMaterial || null;
    this.edgeLineMaterial = builtTrack.edgeLineMaterial || null;
    this.biomeConfig = builtTrack.biome || getTrackBiomeConfig(this.trackData);
    this._disposeTrackPbr = builtTrack.disposePbr || null;
    this._refreshAsphaltMask = builtTrack.refreshAsphaltMask || null;
    this._syncSurfaceDetailAndWetQuality();
    this.scene.add(this.trackGroup);

    this.pitGuide = new PitGuideOverlay3D();
    this.pitGuide.setTrackSurface(this.trackSurface);
    this.scene.add(this.pitGuide.group);

    this.dynamicRacingLine = new DynamicRacingLine(
      options.racingLineMode || loadDynamicRacingLineMode()
    );
    this.dynamicRacingLine.setTrackSurface(this.trackSurface);
    this.scene.add(this.dynamicRacingLine.group);

    this.haloColumnMode = normalizeHaloColumnMode(
      options.haloColumnMode || loadHaloColumnMode()
    );

    this.pitStopAnimator = new PitStopAnimator3D();
    this.scene.add(this.pitStopAnimator.group);

    this.floodlights = null;
    this._syncTrackFloodlights();

    // 6. Effetti atmosferici & Showroom Garage 3D
    this.weatherFx = new WeatherAndTireFx();
    this.weatherFx.setVisible(false);
    this.scene.add(this.weatherFx.group);
    this.garageScene = new GarageScene3D();
    this.garageScene.setQuality(this._getEffectiveQualityConfig());
    this.scene.add(this.garageScene.group);
    this.trophyMuseumScene = new TrophyMuseumScene3D();
    this.scene.add(this.trophyMuseumScene.group);
    this._recoveryMarker = this._createRecoveryLandingMarker();
    this.scene.add(this._recoveryMarker.group);
    this._applyStudioEnvironment();

    // 7. Gestione resize finestra (aggiorna pixelRatio scalato per preset, camere, renderer e EffectComposer)
    this._onResize = () => {
      const aspect = window.innerWidth / window.innerHeight;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.menuCamera.aspect = aspect;
      this.menuCamera.updateProjectionMatrix();
      this._applyRendererPixelRatio();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.nightSky?.setPixelRatio(this.renderer.getPixelRatio());
      this._resizeNightComposer();
    };
    window.addEventListener('resize', this._onResize);
  }

  _createRecoveryLandingMarker() {
    const group = new THREE.Group();
    group.visible = false;

    const ringGeo = new THREE.RingGeometry(1.75, 2.15, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    group.add(ringMesh);

    const innerGeo = new THREE.RingGeometry(0.95, 1.15, 36);
    innerGeo.rotateX(-Math.PI / 2);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    innerMesh.position.y = 0.01;
    group.add(innerMesh);

    // Due chevron direzionali orientati lungo +Z locale (= heading della pista)
    const chevShape = new THREE.Shape();
    chevShape.moveTo(0, 0.52);
    chevShape.lineTo(0.62, -0.22);
    chevShape.lineTo(0.40, -0.22);
    chevShape.lineTo(0, 0.24);
    chevShape.lineTo(-0.40, -0.22);
    chevShape.lineTo(-0.62, -0.22);
    chevShape.closePath();
    const chevGeo = new THREE.ShapeGeometry(chevShape);
    chevGeo.rotateX(-Math.PI / 2);
    const chevMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const chevFront = new THREE.Mesh(chevGeo, chevMat);
    chevFront.position.set(0, 0.02, 1.35);
    const chevRear = new THREE.Mesh(chevGeo, chevMat);
    chevRear.position.set(0, 0.02, 0.35);
    group.add(chevFront, chevRear);

    return {
      group,
      ringGeo,
      innerGeo,
      chevGeo,
      ringMat,
      innerMat,
      chevMat,
      innerMesh,
    };
  }

  _updateRecoveryMarker(activeCar) {
    const marker = this._recoveryMarker;
    if (!marker) return;
    const anim = activeCar?.trackRecoveryAnim || null;
    if (!anim) {
      marker.group.visible = false;
      return;
    }
    const u = Math.max(0, Math.min(1, anim.progress ?? 0));
    const pulse = Math.sin(Math.PI * u);
    marker.group.visible = true;
    marker.group.position.set(anim.targetX, (anim.targetY ?? 0) + 0.05, anim.targetZ);
    marker.group.rotation.y = anim.targetHeading ?? 0;
    const scale = 1.24 - 0.30 * u;
    marker.group.scale.set(scale, 1, scale);
    marker.innerMesh.rotation.y = u * Math.PI * 1.5;
    marker.ringMat.opacity = 0.85 * pulse;
    marker.innerMat.opacity = 0.65 * pulse;
    marker.chevMat.opacity = 0.90 * pulse;
  }

  _getEffectiveQualityConfig() {
    return resolveEffectiveQualityConfig(this.graphicsQuality);
  }

  _getEffectiveNightQualityId() {
    const baseCfg = this._getEffectiveQualityConfig();
    return baseCfg.nightQuality || this.nightQuality || DEFAULT_NIGHT_QUALITY;
  }

  _applyRendererPixelRatio() {
    if (!this.renderer) return;
    const cfg = this._getEffectiveQualityConfig();
    const dpr = window.devicePixelRatio || 1;
    const scale = cfg.pixelRatioScale ?? 1.0;
    const cap = cfg.maxPixelRatio || SCENE_VISUAL_CONFIG.postProcessing.maxPixelRatio;
    const effectiveRatio = Math.max(0.65, Math.min(cap, dpr * scale));
    this.renderer.setPixelRatio(effectiveRatio);
  }

  _syncSunShadowProfile({ isGarage = false, isOverview = false, isNight = false, isRain = false } = {}) {
    if (!this.sunLight) return;
    const cfg = this._getEffectiveQualityConfig();
    const debugSoft = this._debugPostOverrides?.softShadowsEnabled;
    const softOverride = typeof debugSoft === 'boolean' ? debugSoft : null;
    const key = `${this.graphicsQuality}:${isGarage}:${isOverview}:${isNight}:${isRain}:${softOverride}`;
    if (key === this._lastShadowStateKey) return;
    this._lastShadowStateKey = key;
    applySunShadowQuality(this.sunLight, cfg, {
      isGarage,
      isOverview,
      isNight,
      isRain,
      softOverride,
    });
  }

  _setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3f6212, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = createSunLight(0xfffbeb, 1.85, this._getEffectiveQualityConfig());
    this.sunLight.position.set(80, 110, 60);
    this.scene.add(this.sunLight);

    // Luce lunare direzionale morbida (attiva solo sui circuiti notturni, zero shadow map)
    this.moonLight = new THREE.DirectionalLight(
      NIGHT_SKY_PARAMS.moonLightColor,
      NIGHT_SKY_PARAMS.moonLightIntensity
    );
    this.moonLight.castShadow = false;
    this.moonLight.visible = false;
    this.scene.add(this.moonLight);
    this.scene.add(this.moonLight.target);
  }

  _syncTrackFloodlights() {
    if (this.floodlights) {
      this.scene.remove(this.floodlights.group);
      this.floodlights.dispose();
      this.floodlights = null;
    }

    if (this.biomeConfig?.isNight && this.trackSurface) {
      this.floodlights = new TrackFloodlights(
        this.trackSurface,
        this.trackData?.id,
        this._getEffectiveNightQualityId()
      );
      const isTrackPreview = this.isGarageMode && this._garageViewMode === 'track';
      this.floodlights.group.visible = !this.isGarageMode || isTrackPreview;
      this.scene.add(this.floodlights.group);
    }
  }

  _disposePostComposer() {
    this._nightComposer?.dispose?.();
    this._screenAoPass = null;
    this._aoCompositeEffect = null;
    this._bloomEffect = null;
    this._smaaEffect = null;
    this._vignetteEffect = null;
    this._gt7ToneMappingEffect = null;
    this._toneMappingEffect = null;
    this._effectPass = null;
    this._nightRenderPass = null;
    this._nightComposer = null;
    this.composer = null;
    this._effectPassChainKey = '';
  }

  _ensurePostChain(activeCamera = this.camera, postMode = 'track') {
    const cam = activeCamera || this.camera;
    const effCfg = this._getEffectiveQualityConfig();
    const ov = this._debugPostOverrides;
    const isTrackPass = postMode === 'track';

    const wantAo =
      isTrackPass &&
      (typeof ov?.aoEnabled === 'boolean' ? ov.aoEnabled : Boolean(effCfg.ao?.enabled));
    const aoHigh = (effCfg.ao?.samples || 8) >= 12;
    const wantBloom =
      typeof ov?.bloomIntensity === 'number'
        ? ov.bloomIntensity > 0.001
        : Boolean(effCfg.bloom?.enabled);
    const wantSmaa =
      typeof ov?.smaaEnabled === 'boolean' ? ov.smaaEnabled : Boolean(effCfg.smaa?.enabled);
    const smaaPresetName = effCfg.smaa?.preset || 'MEDIUM';
    const resolvedTmMode =
      ov?.toneMappingMode !== undefined ? ov.toneMappingMode : this._activeToneMappingMode;
    const isGt7 = (resolvedTmMode ?? GT7_TONE_MAPPING_MODE) === GT7_TONE_MAPPING_MODE;
    const chainKey = `${wantAo}:${wantBloom}:${wantSmaa}:${smaaPresetName}:${isGt7}`;

    if (this._nightComposer && chainKey === this._effectPassChainKey) {
      return this._nightComposer;
    }

    if (this._nightComposer) {
      this._disposePostComposer();
    }

    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dayBloom = SCENE_VISUAL_CONFIG.postProcessing.dayBloom;

    const composer = new EffectComposer(this.renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: 0,
    });
    composer.setSize(width, height, false);

    this._nightRenderPass = new RenderPass(this.scene, cam);
    composer.addPass(this._nightRenderPass);

    const effects = [];
    if (wantAo) {
      this._screenAoPass = new ScreenAoPass(
        cam,
        Boolean(this.renderer.capabilities?.reversedDepthBuffer)
      );
      this._screenAoPass.setMode(true, aoHigh, Boolean(ov?.aoDebug));
      this._aoCompositeEffect = this._screenAoPass.createComposite();
      composer.addPass(this._screenAoPass);
      effects.push(this._aoCompositeEffect);
    }

    if (wantBloom) {
      this._bloomEffect = new BloomEffect({
        blendFunction: BlendFunction.ADD,
        mipmapBlur: true,
        luminanceThreshold: dayBloom.threshold,
        luminanceSmoothing: 0.10,
        intensity: dayBloom.strength,
        radius: Math.max(0.25, Math.min(0.85, dayBloom.radius * 1.55)),
      });
      effects.push(this._bloomEffect);
    }

    if (wantSmaa) {
      const smaaPreset =
        smaaPresetName === 'HIGH'
          ? SMAAPreset.HIGH
          : smaaPresetName === 'LOW'
            ? SMAAPreset.LOW
            : SMAAPreset.MEDIUM;
      this._smaaEffect = new SMAAEffect({ preset: smaaPreset });
      effects.push(this._smaaEffect);
    }

    this._vignetteEffect = new VignetteEffect({
      eskil: false,
      offset: 0.24,
      darkness: SCENE_VISUAL_CONFIG.postProcessing.vignetteOpacity ?? 0.12,
    });
    effects.push(this._vignetteEffect);

    if (isGt7) {
      this._gt7ToneMappingEffect = new Gt7ToneMappingEffect(this.renderer.toneMappingExposure);
      this._activeToneMappingMode = GT7_TONE_MAPPING_MODE;
      effects.push(this._gt7ToneMappingEffect);
    } else {
      this._toneMappingEffect = new ToneMappingEffect({
        mode: Number.isFinite(resolvedTmMode) ? resolvedTmMode : ToneMappingMode.ACES_FILMIC,
      });
      this._activeToneMappingMode = resolvedTmMode;
      effects.push(this._toneMappingEffect);
    }

    this._effectPass = new EffectPass(cam, ...effects);
    composer.addPass(this._effectPass);

    this._nightComposer = composer;
    this.composer = composer;
    this._effectPassChainKey = chainKey;
    this._applyBloomQualitySettings(postMode);
    return composer;
  }

  _ensurePostComposer() {
    return this._ensureNightComposer();
  }

  _ensureNightComposer() {
    return this._ensurePostChain(this.camera, this._activePostMode || 'track');
  }

  _resizeNightComposer() {
    if (!this._nightComposer) return;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    this._nightComposer.setSize(width, height, false);
  }

  _setToneMappingMode(nextMode) {
    const resolved = nextMode ?? GT7_TONE_MAPPING_MODE;
    if (this._activeToneMappingMode === resolved) return;
    this._activeToneMappingMode = resolved;
    this._effectPassChainKey = '';
  }

  _applyBloomQualitySettings(modeOverride = null) {
    if (modeOverride) {
      this._activePostMode = modeOverride;
    }

    const effCfg = this._getEffectiveQualityConfig();
    const mode = this._activePostMode;
    const isTrackPass = mode === 'track';

    if (this._debugPostOverrides) {
      const ov = this._debugPostOverrides;
      if (this._bloomEffect) {
        this._bloomEffect.intensity = ov.bloomIntensity;
        this._bloomEffect.luminanceMaterial.threshold = ov.bloomThreshold;
        this._bloomEffect.mipmapBlurPass.radius = ov.bloomRadius;
      }
      if (this._vignetteEffect) {
        this._vignetteEffect.darkness = ov.vignetteDarkness;
      }
      if (ov.toneMappingMode !== undefined) {
        this._setToneMappingMode(ov.toneMappingMode);
      }
      if (this._screenAoPass) {
        const aoDesired =
          isTrackPass &&
          (typeof ov.aoEnabled === 'boolean' ? ov.aoEnabled : Boolean(effCfg.ao?.enabled));
        this._screenAoPass.setMode(aoDesired, (effCfg.ao?.samples || 8) >= 12, Boolean(ov.aoDebug));
      }
      return;
    }

    this._setToneMappingMode(GT7_TONE_MAPPING_MODE);

    if (this._screenAoPass) {
      const wantAo = isTrackPass && Boolean(effCfg.ao?.enabled);
      this._screenAoPass.setMode(wantAo, (effCfg.ao?.samples || 8) >= 12, false);
      const vis = effCfg.visual || {};
      this._screenAoPass.setQualityParams({
        intensity: vis.aoIntensity ?? 2.4,
        radius: vis.aoRadius ?? 1.12,
        nearFloor: vis.aoNearFloor ?? 0.44,
        fadeStart: vis.aoFadeStart ?? 45,
        fadeEnd: vis.aoFadeEnd ?? 120,
      });
    }

    const vis = effCfg.visual || {};
    const bloomScale = vis.bloomScale ?? 1.0;
    const bloomThrOff = vis.bloomThresholdOffset ?? 0.0;

    if (this._bloomEffect) {
      if (mode === 'museum') {
        this._bloomEffect.intensity = effCfg.bloom?.enabled ? 0.14 * bloomScale : 0;
        this._bloomEffect.luminanceMaterial.threshold = 1.14 + bloomThrOff * 0.5;
        this._bloomEffect.mipmapBlurPass.radius = 0.44;
      } else if (mode === 'garage') {
        this._bloomEffect.intensity = effCfg.bloom?.enabled ? 0.22 * bloomScale : 0;
        this._bloomEffect.luminanceMaterial.threshold = 1.12 + bloomThrOff * 0.5;
        this._bloomEffect.mipmapBlurPass.radius = 0.48;
      } else if (this._isNightActive) {
        const qCfg = getNightQualityConfig(this._getEffectiveNightQualityId());
        this._bloomEffect.intensity =
          qCfg.bloomEnabled && effCfg.bloom?.enabled ? qCfg.bloomStrength * bloomScale : 0;
        this._bloomEffect.luminanceMaterial.threshold = Math.max(1.02, qCfg.bloomThreshold + bloomThrOff * 0.4);
        this._bloomEffect.mipmapBlurPass.radius = Math.max(
          0.25,
          Math.min(0.85, qCfg.bloomRadius * 1.45)
        );
      } else {
        const dayBloom = SCENE_VISUAL_CONFIG.postProcessing.dayBloom;
        const allowDayBloom =
          SCENE_VISUAL_CONFIG.postProcessing.enabled && Boolean(effCfg.bloom?.enabled) && bloomScale > 0.01;
        this._bloomEffect.intensity = allowDayBloom ? dayBloom.strength * bloomScale : 0;
        this._bloomEffect.luminanceMaterial.threshold = Math.max(0.95, dayBloom.threshold + bloomThrOff);
        this._bloomEffect.mipmapBlurPass.radius = Math.max(
          0.25,
          Math.min(0.85, dayBloom.radius * (bloomScale > 1.3 ? 1.85 : 1.55))
        );
      }
    }

    if (this._vignetteEffect) {
      if (mode === 'museum') this._vignetteEffect.darkness = 0.06;
      else if (mode === 'garage') this._vignetteEffect.darkness = Math.max(0.08, (vis.vignetteDarkness ?? 0.11) + 0.03);
      else if (this._isNightActive) this._vignetteEffect.darkness = Math.max(0.12, (vis.vignetteDarkness ?? 0.14) + 0.04);
      else this._vignetteEffect.darkness = vis.vignetteDarkness ?? SCENE_VISUAL_CONFIG.postProcessing.vignetteOpacity ?? 0.10;
    }
  }

  setPostDebugOverrides(overrides) {
    this._debugPostOverrides = overrides ? { ...overrides } : null;
    this._lastShadowStateKey = '';
    this._effectPassChainKey = '';
    this._currentWeather = null;
    this._syncSurfaceDetailAndWetQuality();
    const effCfg = this._getEffectiveQualityConfig();
    if (
      effCfg.postProcessing ||
      this._debugPostOverrides?.aoEnabled ||
      this._debugPostOverrides?.smaaEnabled ||
      (this._debugPostOverrides?.bloomIntensity ?? 0) > 0.001
    ) {
      this._ensurePostChain(this.camera, this._activePostMode);
    }
    const isTrackPreview = this.isGarageMode && this._garageViewMode === 'track';
    if (!this.isGarageMode || isTrackPreview) {
      const weatherId = isTrackPreview
        ? this._previewWeather || this._lastRenderedWeather || 'dry'
        : this._lastRenderedWeather || 'dry';
      this._updateWeatherVisuals(weatherId);
      if (isTrackPreview) this.weatherFx?.setVisible(false);
    }
  }

  getPostProcessingState() {
    const effCfg = this._getEffectiveQualityConfig();
    const ov = this._debugPostOverrides;
    const isTrack = this._activePostMode === 'track';
    const wantPost = Boolean(
      effCfg.postProcessing ||
        ov?.aoEnabled ||
        ov?.smaaEnabled ||
        (typeof ov?.bloomIntensity === 'number' && ov.bloomIntensity > 0.001)
    );
    return {
      enabled: Boolean(SCENE_VISUAL_CONFIG.postProcessing.enabled && wantPost),
      activeMode: this._activePostMode,
      graphicsQuality: this.graphicsQuality,
      exposure: this.renderer.toneMappingExposure,
      bloomIntensity: this._bloomEffect?.intensity ?? (effCfg.bloom?.enabled ? 0.16 : 0),
      bloomThreshold:
        this._bloomEffect?.luminanceMaterial?.threshold ??
        SCENE_VISUAL_CONFIG.postProcessing.dayBloom.threshold,
      bloomRadius: this._bloomEffect?.mipmapBlurPass?.radius ?? 0.44,
      vignetteDarkness: this._vignetteEffect?.darkness ?? 0.10,
      smaaEnabled:
        typeof ov?.smaaEnabled === 'boolean'
          ? ov.smaaEnabled
          : Boolean(effCfg.smaa?.enabled && wantPost),
      toneMappingMode: this._activeToneMappingMode ?? GT7_TONE_MAPPING_MODE,
      aoEnabled:
        isTrack &&
        (typeof ov?.aoEnabled === 'boolean' ? ov.aoEnabled : Boolean(effCfg.ao?.enabled)),
      aoDebug: Boolean(ov?.aoDebug),
      softShadowsEnabled:
        typeof ov?.softShadowsEnabled === 'boolean'
          ? ov.softShadowsEnabled
          : Boolean(effCfg.shadows?.softShadows),
      surfaceDetail:
        typeof ov?.surfaceDetail === 'boolean' ? ov.surfaceDetail : Boolean(effCfg.surfaceDetail),
      motionBlurDetail:
        typeof ov?.motionBlurDetail === 'boolean'
          ? ov.motionBlurDetail
          : Boolean(effCfg.motionBlurDetail),
      wetPuddles:
        typeof ov?.wetPuddles === 'boolean' ? ov.wetPuddles : Boolean(effCfg.wetPuddles),
      wetnessOverride:
        typeof ov?.wetnessOverride === 'number' ? ov.wetnessOverride : -0.05,
      structureDetail:
        typeof ov?.structureDetail === 'boolean'
          ? ov.structureDetail
          : Boolean(effCfg.structureDetail),
      envIntensity: this.scene.environmentIntensity ?? 1.0,
      sunIntensity: this.sunLight?.intensity ?? 1.0,
      hemiIntensity: this.hemiLight?.intensity ?? 1.0,
      fogDensity: this.scene.fog?.density ?? 0.0005,
    };
  }

  _syncSurfaceDetailAndWetQuality() {
    const effCfg = this._getEffectiveQualityConfig();
    const ov = this._debugPostOverrides;
    const wantSurfaceDetail =
      typeof ov?.surfaceDetail === 'boolean' ? ov.surfaceDetail : Boolean(effCfg.surfaceDetail);
    const wantWetPuddles =
      typeof ov?.wetPuddles === 'boolean' ? ov.wetPuddles : Boolean(effCfg.wetPuddles);
    const wantStructureDetail =
      typeof ov?.structureDetail === 'boolean'
        ? ov.structureDetail
        : Boolean(effCfg.structureDetail);

    setSurfaceDetailQuality(wantSurfaceDetail);
    setStructureDetailQuality(wantStructureDetail ? effCfg.id : 'low');
    setAsphaltWetQuality(wantWetPuddles ? this.graphicsQuality : 'low');
    this.trackGroup?.userData?.setTrackPropsQuality?.(
      effCfg.id,
      effCfg.vegetationDensity ?? 1.0,
      effCfg.cullDistanceScale ?? 1.0
    );
    this.garageScene?.setQuality?.(effCfg);
    if (effCfg.reflectionProbe) {
      this._wetReflectionProbe?.configure(
        effCfg.reflectionProbeSize || 64,
        effCfg.reflectionProbeInterval || 4
      );
    } else {
      this._wetReflectionProbe?.disable();
    }
  }

  _clearWetWakes() {
    for (let i = 0; i < this._wetWakeRing.length; i++) {
      this._wetWakeRing[i].active = false;
      this._wetWakeRing[i].life = 0;
    }
    this._wetWakeSampleAccum = 0;
    setAsphaltWetWakes(null);
  }

  _updateWetRoadDynamicEffects(renderDt, worldState, activeCar) {
    advanceAsphaltWetTime(renderDt);

    // 1. Night floodlight specular streaks on wet asphalt
    if (this._isNightActive && this.floodlights?._poolLights?.length) {
      this._wetLampActiveList.length = 0;
      const pool = this.floodlights._poolLights;
      for (let i = 0; i < pool.length && this._wetLampActiveList.length < WET_LAMP_SLOTS; i++) {
        const l = pool[i];
        if (!l || !l.visible) continue;
        const slot = this._wetLampScratch[this._wetLampActiveList.length];
        slot.x = l.position.x;
        slot.y = l.position.y;
        slot.z = l.position.z;
        slot.radius = 2.4;
        const gain = 2.2;
        slot.r = l.color.r * gain;
        slot.g = l.color.g * gain;
        slot.b = l.color.b * gain;
        this._wetLampActiveList.push(slot);
      }
      setAsphaltWetFloodlights(this._wetLampActiveList);
    } else {
      setAsphaltWetFloodlights(null);
    }

    // 2. Transient car wake drying strips behind fast-moving F1 cars
    const lifeMax = 3.5;
    for (let i = 0; i < this._wetWakeRing.length; i++) {
      const w = this._wetWakeRing[i];
      if (!w.active) continue;
      w.life -= renderDt;
      if (w.life <= 0) {
        w.active = false;
        w.strength = 0;
      } else {
        w.strength = Math.max(0, Math.min(1, w.life / lifeMax));
      }
    }

    this._wetWakeSampleAccum += renderDt;
    if (this._wetWakeSampleAccum >= 0.14 && activeCar) {
      this._wetWakeSampleAccum = 0;
      const pushWake = (car) => {
        if (!car || car.speed < 18) return;
        const slot = this._wetWakeRing[this._wetWakeWriteIdx];
        this._wetWakeWriteIdx = (this._wetWakeWriteIdx + 1) % this._wetWakeRing.length;
        const h = car.heading || 0;
        slot.active = true;
        slot.x = car.x - Math.sin(h) * 2.2;
        slot.z = car.z - Math.cos(h) * 2.2;
        slot.radius = 3.6;
        slot.life = lifeMax;
        slot.strength = 1.0;
      };
      pushWake(activeCar);
      const carsMap = worldState?.cars;
      if (carsMap) {
        for (const id in carsMap) {
          const c = carsMap[id];
          if (!c || c === activeCar) continue;
          const dx = c.x - activeCar.x;
          const dz = c.z - activeCar.z;
          if (dx * dx + dz * dz < 6400) {
            pushWake(c);
          }
        }
      }
    }

    this._wetWakeScratch.length = 0;
    for (let i = 0; i < this._wetWakeRing.length; i++) {
      if (this._wetWakeRing[i].active) {
        this._wetWakeScratch.push(this._wetWakeRing[i]);
      }
    }
    setAsphaltWetWakes(this._wetWakeScratch);

    // 3. Cubic reflection probe around the player car (skipped cleanly when off or Low)
    const effCfg = this._getEffectiveQualityConfig();
    if (effCfg.reflectionProbe && activeCar && this.trackGroup?.visible) {
      this._probeHideList.length = 0;
      for (const cm of this.carMeshes.values()) {
        if (cm?.root) this._probeHideList.push(cm.root);
      }
      if (this.weatherFx?.group) this._probeHideList.push(this.weatherFx.group);
      if (this.pitGuide?.group) this._probeHideList.push(this.pitGuide.group);
      if (this.dynamicRacingLine?.group) this._probeHideList.push(this.dynamicRacingLine.group);
      if (this._recoveryMarker?.group) this._probeHideList.push(this._recoveryMarker.group);

      this._probeFocusVec.set(activeCar.x, activeCar.y ?? 0, activeCar.z);
      this._wetReflectionProbe.update(this.renderer, this.scene, this._probeFocusVec, {
        hideObjects: this._probeHideList,
        intensity: this.scene.environmentIntensity ?? 0.65,
      });
    } else {
      this._wetReflectionProbe?.disable();
    }
  }

  _resetNightFallbackTimer() {
    // Disabilitato: i preset scelti dall'utente restano invariati senza auto-downgrade
  }

  setGraphicsQuality(qualityId) {
    const cfg = getGraphicsQualityConfig(qualityId);
    this.graphicsQuality = cfg.id;
    const effCfg = this._getEffectiveQualityConfig();
    this.nightQuality = effCfg.nightQuality || cfg.nightQuality || DEFAULT_NIGHT_QUALITY;
    this._lastShadowStateKey = '';
    this._effectPassChainKey = '';

    this._applyRendererPixelRatio();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this._resizeNightComposer();
    this.nightSky?.setPixelRatio(this.renderer.getPixelRatio());
    this._syncSurfaceDetailAndWetQuality();

    const activeNightId = this._getEffectiveNightQualityId();
    if (this.floodlights) {
      this.floodlights.setQuality(activeNightId);
    }

    const isTrackPreview = this.isGarageMode && this._garageViewMode === 'track';
    const isTrophiesMode = this.isGarageMode && this._garageViewMode === 'trophies';
    if (this.isGarageMode && !isTrackPreview && !isTrophiesMode) {
      this._applyStudioEnvironment();
      this._syncSunShadowProfile({ isGarage: true });
    } else if (!this.isGarageMode || isTrackPreview) {
      this._currentWeather = null;
      const weatherId = isTrackPreview
        ? this._previewWeather || this._lastRenderedWeather || 'dry'
        : this._lastRenderedWeather || 'dry';
      this._updateWeatherVisuals(weatherId);
      if (isTrackPreview) this.weatherFx?.setVisible(false);
    }

    if (effCfg.postProcessing && SCENE_VISUAL_CONFIG.postProcessing.enabled) {
      const mode = isTrackPreview ? 'track' : isTrophiesMode ? 'museum' : this.isGarageMode ? 'garage' : 'track';
      this._ensurePostChain(mode === 'track' && !this.isGarageMode ? this.camera : this.menuCamera, mode);
      this._applyBloomQualitySettings();
    } else if (!this._debugPostOverrides?.aoEnabled && !this._debugPostOverrides?.smaaEnabled) {
      this._disposePostComposer();
    }

    if (this._isNightActive && this.nightSky) {
      const isRain = (this._lastRenderedWeather || this._previewWeather) === 'rain';
      this.nightSky.configure({
        trackId: this.biomeConfig?.trackId || this.trackData?.id,
        qualityId: activeNightId,
        isRain,
      });
    }

    return this.graphicsQuality;
  }

  getGraphicsQuality() {
    return this.graphicsQuality;
  }

  setNightQuality(qualityId) {
    this.setGraphicsQuality(qualityId);
    return this._getEffectiveNightQualityId();
  }

  getNightQuality() {
    return this._getEffectiveNightQualityId();
  }

  _resetTunnelExposure() {
    if (this._appliedTunnelExposureScale !== 1.0 && this.renderer) {
      this.renderer.toneMappingExposure /= this._appliedTunnelExposureScale;
      this._appliedTunnelExposureScale = 1.0;
    }
  }

  _updateTunnelExposure(targetFactor = 0, dt = 1 / 60) {
    const clampedTarget = Math.max(0, Math.min(1, Number(targetFactor) || 0));
    const alpha = 1 - Math.exp(-Math.max(0.001, dt) * 4.5);
    this._tunnelExposureBlend += (clampedTarget - this._tunnelExposureBlend) * alpha;
    if (this._tunnelExposureBlend < 1e-4 && clampedTarget === 0) {
      this._tunnelExposureBlend = 0;
    }
    const targetScale = 1 + 0.14 * this._tunnelExposureBlend;
    if (this.renderer && Math.abs(targetScale - this._appliedTunnelExposureScale) > 1e-5) {
      this.renderer.toneMappingExposure =
        (this.renderer.toneMappingExposure / this._appliedTunnelExposureScale) * targetScale;
      this._appliedTunnelExposureScale = targetScale;
    }
  }

  _renderFrame(activeCamera, usePostProcessing, postMode = 'track', renderDt = 1 / 60) {
    if (this._contextLost) return;
    const postActive = Boolean(usePostProcessing && SCENE_VISUAL_CONFIG.postProcessing.enabled);
    this._lastUsedPostProcessing = postActive;

    if (postActive) {
      const composer = this._ensurePostChain(activeCamera, postMode);
      if (composer) {
        this._screenAoPass?.setViewCamera(activeCamera);
        this._applyBloomQualitySettings(postMode);
        composer.setMainCamera(activeCamera);
        this.renderer.toneMapping = THREE.NoToneMapping;
        composer.render(renderDt);
        this.renderer.toneMapping =
          this._activeToneMappingMode === GT7_TONE_MAPPING_MODE
            ? THREE.CustomToneMapping
            : THREE.ACESFilmicToneMapping;
        return;
      }
    }
    this.renderer.toneMapping =
      this._activeToneMappingMode === GT7_TONE_MAPPING_MODE
        ? THREE.CustomToneMapping
        : THREE.ACESFilmicToneMapping;
    this.renderer.render(this.scene, activeCamera);
  }

  _applyStudioEnvironment() {
    const reqId = ++this._envRequestId;
    this._isNightActive = false;
    if (this.daySkyDome) this.daySkyDome.group.visible = false;
    if (this.nightSky) this.nightSky.group.visible = false;
    if (this.moonLight) this.moonLight.visible = false;
    if (this.floodlights) this.floodlights.group.visible = false;
    this.weatherFx?.setVisible(false);

    this._bgColor.setHex(0x07090e);
    this._tunnelExposureBlend = 0;
    this._appliedTunnelExposureScale = 1.0;
    this.scene.background = this._bgColor;
    this.scene.backgroundBlurriness = 0;
    this.scene.backgroundIntensity = 1.0;
    this.scene.backgroundRotation.set(0, 0, 0);
    this.scene.environmentRotation.set(0, 0, 0);
    this.scene.fog.color.setHex(0x07090e);
    this.scene.fog.density = 0.013;
    const studioEffCfg = this._getEffectiveQualityConfig();
    const studioVis = studioEffCfg.visual || {};
    this.sunLight.position.set(80, 110, 60);
    this.sunLight.color.setHex(0xfffbeb);
    this.sunLight.intensity = 0.55 * (studioVis.sunScale ?? 1.0);
    this._lastShadowStateKey = '';
    this._syncSunShadowProfile({ isGarage: true });
    this.hemiLight.color.setHex(0xdbeafe);
    this.hemiLight.groundColor.setHex(0x1e293b);
    this.hemiLight.intensity = 0.68 * (0.85 + 0.15 * (studioVis.envScale ?? 1.0));
    this.renderer.toneMappingExposure = 1.08 * (studioVis.exposureScale ?? 1.0);

    assetManager3D.loadHDRI('studio', this.renderer).then((envMap) => {
      if (reqId !== this._envRequestId || !envMap) return;
      const liveVis = this._getEffectiveQualityConfig().visual || {};
      this.scene.environment = envMap;
      this.scene.environmentIntensity = 0.78 * (liveVis.envScale ?? 1.0);
      this._activeEnvKey = 'studio';
    });
  }

  _applyTrophyMuseumEnvironment() {
    const reqId = ++this._envRequestId;
    this._isNightActive = false;
    if (this.daySkyDome) this.daySkyDome.group.visible = false;
    if (this.nightSky) this.nightSky.group.visible = false;
    if (this.moonLight) this.moonLight.visible = false;
    if (this.floodlights) this.floodlights.group.visible = false;
    this.weatherFx?.setVisible(false);

    // Ambiente showroom museo luminoso (stile bianco perla / lucernari / pavimento riflettente)
    this._bgColor.setHex(0xdce2ea);
    this.scene.background = this._bgColor;
    this.scene.backgroundBlurriness = 0;
    this.scene.backgroundIntensity = 1.0;
    this.scene.backgroundRotation.set(0, 0, 0);
    this.scene.environmentRotation.set(0, 0, 0);
    this.scene.fog.color.setHex(0xdce2ea);
    this.scene.fog.density = 0.0022;
    this.sunLight.castShadow = false;
    this._lastShadowStateKey = '';
    this.sunLight.color.setHex(0xffffff);
    this.sunLight.intensity = 1.05;
    this.hemiLight.color.setHex(0xffffff);
    this.hemiLight.groundColor.setHex(0xbac4d4);
    this.hemiLight.intensity = 1.08;
    this.renderer.toneMappingExposure = 1.06;

    assetManager3D.loadHDRI('studio', this.renderer).then((envMap) => {
      if (reqId !== this._envRequestId || !envMap) return;
      this.scene.environment = envMap;
      this.scene.environmentIntensity = 1.18;
      this._activeEnvKey = 'studio_museum';
    });
  }

  _resolveEffectiveSkyPreset(weatherId, biome, explicitSkyPresetId = null) {
    const isRain = weatherId === 'rain';
    const isNightTrack = Boolean(biome?.isNight);
    const isTrackPreview = this.isGarageMode && this._garageViewMode === 'track';

    if (explicitSkyPresetId && SKY_PRESETS[explicitSkyPresetId]) {
      const explicit = SKY_PRESETS[explicitSkyPresetId];
      if (isRain && explicit.physicsWeather !== 'rain') {
        return SKY_PRESETS.rain;
      }
      if (!isRain && explicit.physicsWeather === 'rain') {
        return isNightTrack ? SKY_PRESETS.night_clear : SKY_PRESETS.clear_day;
      }
      return explicit;
    }

    const req = this._requestedSkyPreset || DEFAULT_SKY_PRESET_OPTION;

    if (isTrackPreview) {
      if (req === 'random') {
        const trackKey = biome?.trackId || this.trackData?.id || 'default';
        if (!this._randomSkyCache || this._randomSkyCache.trackKey !== trackKey) {
          this._randomSkyCache = {
            trackKey,
            preset: resolveSkyPreset('random', biome),
          };
        }
        return this._randomSkyCache.preset;
      }
      if (req === 'auto') {
        if (isRain) return SKY_PRESETS.rain;
        return isNightTrack ? SKY_PRESETS.night_clear : SKY_PRESETS.clear_day;
      }
      return getSkyPresetById(req);
    }

    if (isRain) {
      if (req === 'heavy_rain') return SKY_PRESETS.heavy_rain;
      return SKY_PRESETS.rain;
    }

    if (req === 'auto') {
      // Sui 6 GP notturni mantiene il cielo stellato; sui 18 diurni garantisce illuminazione simulatore nitida diurna
      return isNightTrack ? SKY_PRESETS.night_clear : SKY_PRESETS.clear_day;
    }

    if (req === 'random') {
      const trackKey = biome?.trackId || this.trackData?.id || 'default';
      if (!this._randomSkyCache || this._randomSkyCache.trackKey !== trackKey) {
        this._randomSkyCache = {
          trackKey,
          preset: resolveSkyPreset('random', biome),
        };
      }
      const chosen = this._randomSkyCache.preset;
      if (chosen.physicsWeather === 'rain') {
        return isNightTrack ? SKY_PRESETS.night_clear : SKY_PRESETS.clear_day;
      }
      return chosen;
    }

    const explicit = getSkyPresetById(req);
    if (explicit.physicsWeather === 'rain') {
      return isNightTrack ? SKY_PRESETS.night_clear : SKY_PRESETS.clear_day;
    }
    return explicit;
  }

  _updateSunAndHorizonAlignment(preset) {
    const s0 = this.trackSurface?.samples?.[0];
    const startHeading = s0 ? Math.atan2(s0.tx, s0.tz) : 0;

    let sunHeading;
    if (preset.alignSunForward) {
      sunHeading = startHeading + (preset.sunForwardOffsetRad ?? -0.14);
      const peakU = preset.hdrSunU ?? 0.60;
      const hdrSunHeading = (0.25 - (peakU - 0.5)) * Math.PI * 2;
      this._skyRotationY = sunHeading - hdrSunHeading;
    } else {
      const azDeg = preset.sunAzimuthDeg ?? 38;
      sunHeading = startHeading + (azDeg * Math.PI) / 180;
      const hdrSunHeading = PURE_SKY_HDR_SUN_HEADING_RAD;
      this._skyRotationY = sunHeading - hdrSunHeading;
    }

    const elRad = ((preset.sunElevationDeg ?? 35) * Math.PI) / 180;
    const cosEl = Math.cos(elRad);
    this._sunDir
      .set(cosEl * Math.sin(sunHeading), Math.sin(elRad), cosEl * Math.cos(sunHeading))
      .normalize();

    this.scene.backgroundRotation.set(0, this._skyRotationY, 0);
    this.scene.environmentRotation.set(0, this._skyRotationY, 0);
  }

  setSkyPreset(skyId) {
    this._requestedSkyPreset = skyId || DEFAULT_SKY_PRESET_OPTION;
    if (this._requestedSkyPreset === 'random') {
      this._randomSkyCache = null;
    }
    this._currentWeather = null;
    const isTrackPreview = this.isGarageMode && this._garageViewMode === 'track';
    if (!this.isGarageMode || isTrackPreview) {
      const weatherId = isTrackPreview
        ? this._previewWeather || this._lastRenderedWeather || 'dry'
        : this._lastRenderedWeather || 'dry';
      this._updateWeatherVisuals(weatherId);
      if (isTrackPreview) this.weatherFx?.setVisible(false);
    }
    return this.getResolvedSkyPreset();
  }

  getResolvedSkyPreset(worldState = null) {
    const biome = this.biomeConfig || getTrackBiomeConfig(this.trackData);
    const isTrackPreview = this.isGarageMode && this._garageViewMode === 'track';
    const weatherId = isTrackPreview
      ? this._previewWeather || this._lastRenderedWeather || 'dry'
      : worldState?.weather || this._lastRenderedWeather || 'dry';
    const explicitId = !this.isGarageMode ? worldState?.skyPresetId || null : null;
    return this._resolveEffectiveSkyPreset(weatherId, biome, explicitId);
  }

  _applyAsphaltSurfaceVisuals({
    roughness,
    metalness,
    envMapIntensity,
    specularIntensity = 0.24,
    colorScale = 1.0,
  }) {
    if (this.asphaltMaterial) {
      this.asphaltMaterial.roughness = roughness;
      this.asphaltMaterial.metalness = metalness;
      this.asphaltMaterial.envMapIntensity = envMapIntensity;
      if ('specularIntensity' in this.asphaltMaterial) {
        this.asphaltMaterial.specularIntensity = specularIntensity;
      }
      this.asphaltMaterial.userData.colorScale = colorScale;
      const baseTintHex =
        this.asphaltMaterial.userData?.baseTintHex ??
        this.biomeConfig?.asphaltTint ??
        0xa4aab4;
      this.asphaltMaterial.color.setHex(baseTintHex).multiplyScalar(colorScale);
      this.asphaltMaterial.needsUpdate = true;
    }
    if (this.pitAsphaltMaterial) {
      this.pitAsphaltMaterial.roughness = Math.max(0.45, roughness - 0.04);
      this.pitAsphaltMaterial.metalness = metalness;
      this.pitAsphaltMaterial.envMapIntensity = envMapIntensity;
      if ('specularIntensity' in this.pitAsphaltMaterial) {
        this.pitAsphaltMaterial.specularIntensity = specularIntensity;
      }
      this.pitAsphaltMaterial.userData.colorScale = Math.min(1.0, colorScale * 1.05);
      const pitBaseTint = this.pitAsphaltMaterial.userData?.baseTintHex ?? 0x8f97a3;
      this.pitAsphaltMaterial.color
        .setHex(pitBaseTint)
        .multiplyScalar(this.pitAsphaltMaterial.userData.colorScale);
      this.pitAsphaltMaterial.needsUpdate = true;
    }
  }

  _updateWeatherVisuals(weatherId, explicitSkyPresetId = null) {
    const biome = this.biomeConfig || getTrackBiomeConfig(this.trackData);
    const preset = this._resolveEffectiveSkyPreset(weatherId, biome, explicitSkyPresetId);
    const isTrackPreview = this.isGarageMode && this._garageViewMode === 'track';
    const isRain = explicitSkyPresetId
      ? preset.physicsWeather === 'rain'
      : isTrackPreview
        ? preset.physicsWeather === 'rain'
        : weatherId === 'rain' || preset.physicsWeather === 'rain';
    const isNight = Boolean(preset.isNight);
    const hdriKey = preset.hdriKey || (isNight ? 'night_clear' : (isRain ? biome.hdriRain : biome.hdriDry));

    const activeNightId = this._getEffectiveNightQualityId();
    const debugWetOverride = this._debugPostOverrides?.wetnessOverride;
    const debugCloudOverride = this._debugPostOverrides?.cloudCoverageOverride;
    const hasWetOverride = typeof debugWetOverride === 'number' && debugWetOverride >= 0;
    const hasCloudOverride = typeof debugCloudOverride === 'number' && debugCloudOverride >= 0;
    const effectiveWet = isRain || hasWetOverride;
    const stateKey = `${biome.trackId}:${weatherId}:${preset.id}:${explicitSkyPresetId || ''}:${this._requestedSkyPreset}:${this.graphicsQuality}:${activeNightId}:${hasWetOverride ? debugWetOverride.toFixed(2) : 'auto'}:${hasCloudOverride ? debugCloudOverride.toFixed(2) : 'auto'}`;
    if (stateKey === this._currentWeather) return;
    this._currentWeather = stateKey;
    this._activeSkyPreset = preset;
    this._isNightActive = isNight;
    this._isRainActive = effectiveWet;

    const syncWetShaderState = () => {
      if (!effectiveWet) {
        setAsphaltWetState({
          wetness: 0,
          lineWetness: 0,
          waterLevel: 0,
          lineWaterLevel: 0,
          rainIntensity: 0,
        });
        setTracksideWetness(0);
        setAsphaltWetFloodlights(null);
        this._clearWetWakes();
        this._wetReflectionProbe?.disable();
        return;
      }
      if (hasWetOverride) {
        const w = Math.max(0, Math.min(1, debugWetOverride));
        const waterMm = w * 2.4;
        setAsphaltWetState({
          wetness: w,
          lineWetness: w * 0.85,
          waterLevel: standingWaterLevel(waterMm),
          lineWaterLevel: standingWaterLevel(waterMm * 0.68),
          rainIntensity: w > 0.25 ? w * 0.85 : 0,
        });
        setTracksideWetness(w);
        return;
      }
      const isHeavy = preset.id === 'heavy_rain';
      const rainAmt = preset.rainIntensity || (isHeavy ? 1.0 : 0.78);
      const offLineMm = isHeavy ? 2.35 : 1.45;
      const onLineMm = isHeavy ? 1.65 : 0.85;
      const offLineWet = isHeavy ? 1.0 : 0.88;
      setAsphaltWetState({
        wetness: offLineWet,
        lineWetness: isHeavy ? 0.92 : 0.74,
        waterLevel: standingWaterLevel(offLineMm),
        lineWaterLevel: standingWaterLevel(onLineMm),
        rainIntensity: rainAmt,
      });
      setTracksideWetness(offLineWet);
    };
    syncWetShaderState();
    setStructureNightFactor(isNight ? 1.0 : 0.0);

    if (isNight) {
      const profile = getNightCircuitProfile(biome.trackId);
      const qCfg = getNightQualityConfig(activeNightId);
      if (this.daySkyDome) this.daySkyDome.group.visible = false;
      this.scene.backgroundRotation.set(0, 0, 0);
      this.scene.environmentRotation.set(0, 0, 0);

      if (this.nightSky) {
        this.nightSky.configure({
          trackId: biome.trackId,
          qualityId: activeNightId,
          isRain,
        });
        this.nightSky.group.visible = true;
      }

      if (this.moonLight) {
        const moonDir = this.nightSky
          ? this.nightSky.getMoonDirection()
          : new THREE.Vector3(0.4, 0.5, 0.7).normalize();
        this.moonLight.position.copy(moonDir).multiplyScalar(220);
        this.moonLight.target.position.set(0, 0, 0);
        this.moonLight.color.setHex(NIGHT_SKY_PARAMS.moonLightColor);
        this.moonLight.intensity = qCfg.showMoon
          ? (isRain
              ? NIGHT_SKY_PARAMS.moonLightIntensity * 0.45
              : NIGHT_SKY_PARAMS.moonLightIntensity)
          : 0.18;
        this.moonLight.visible = true;
      }

      if (this.floodlights) {
        this.floodlights.setQuality(activeNightId);
        this.floodlights.group.visible = true;
      }

      this._bgColor.setHex(profile.fogColor);
      this.scene.background = this._bgColor;
      this.scene.backgroundBlurriness = 0;
      this.scene.backgroundIntensity = 1.0;

      this.scene.fog.color.setHex(profile.fogColor);
      this.scene.fog.density = isRain
        ? Math.max(SCENE_VISUAL_CONFIG.fog.nightRainDensity, profile.fogDensity * 2.15)
        : Math.max(SCENE_VISUAL_CONFIG.fog.nightDensity, profile.fogDensity);

      // Luce direzionale di riempimento controllata così i fari FIA scolpiscono luce/ombra
      this.sunLight.castShadow = false;
    this._lastShadowStateKey = '';
      this.sunLight.color.setHex(isRain ? 0xbcd0f0 : 0xddeaff);
      this.sunLight.intensity = isRain
        ? profile.sunFillIntensity * 0.72
        : profile.sunFillIntensity;
      this.hemiLight.color.setHex(isRain ? 0x3b4d70 : 0x4b6396);
      this.hemiLight.groundColor.setHex(0x161c28);
      this.hemiLight.intensity = isRain
        ? profile.hemiIntensity * 0.85
        : profile.hemiIntensity;
      const effNightCfg = this._getEffectiveQualityConfig();
      const nightVis = effNightCfg.visual || {};
      const nightEnvScale = nightVis.envScale ?? 1.0;
      const dryNightEnvComp = 1.0 / Math.max(1.0, nightEnvScale);
      this._appliedTunnelExposureScale = 1.0;
      this.renderer.toneMappingExposure =
        (isRain
          ? Math.max(0.96, Math.min(1.04, profile.exposure * 1.02))
          : Math.max(1.00, Math.min(1.08, profile.exposure * 1.04))) *
        (nightVis.exposureScale ?? 1.0);

      this._applyAsphaltSurfaceVisuals({
        roughness: effectiveWet ? 0.86 : (profile.asphaltNightRoughness ?? 0.88),
        metalness: 0.0,
        envMapIntensity: effectiveWet ? 0.82 : (profile.asphaltNightEnvIntensity ?? 0.20) * dryNightEnvComp,
        specularIntensity: effectiveWet ? 0.74 : 0.20 * dryNightEnvComp,
        colorScale: effectiveWet ? 0.58 : 0.44,
      });
      if (this.kerbMaterial) {
        this.kerbMaterial.roughness = isRain ? 0.54 : 0.92;
        this.kerbMaterial.envMapIntensity = isRain ? 0.30 : 0.18 * dryNightEnvComp;
        this.kerbMaterial.needsUpdate = true;
      }

      this.weatherFx?.configure({
        isRain: isRain && !this.isGarageMode && !isTrackPreview,
        rainIntensity: isRain ? (preset.rainIntensity || 1.0) : 0,
        isNight: true,
        fogColor: this.scene.fog?.color,
        fogDensity: this.scene.fog?.density ?? 0.0005,
      });

      if (effNightCfg.postProcessing && SCENE_VISUAL_CONFIG.postProcessing.enabled) {
        this._ensurePostChain(this.camera, 'track');
      }
      this._applyBloomQualitySettings('track');

      // Carica solo la PMREM envMap per i riflessi PBR su carrozzerie e asfalto bagnato
      const reqId = ++this._envRequestId;
      assetManager3D.loadHDRIBundle(hdriKey, this.renderer).then((bundle) => {
        if (reqId !== this._envRequestId || !bundle?.envMap) return;
        const liveVis = this._getEffectiveQualityConfig().visual || {};
        this._lastHdriEnvMap = bundle.envMap;
        this.scene.environment = bundle.envMap;
        this.scene.environmentIntensity =
          (isRain ? 0.72 : (preset.envMapIntensity ?? 0.68)) * (liveVis.envScale ?? 1.0);
        this._activeEnvKey = hdriKey;
      });
      return;
    }

    // Circuiti diurni / tramonto / alba / nuvoloso / pioggia: cupola HDRI 2K + cielo atmosferico nitido
    const effDayCfg = this._getEffectiveQualityConfig();
    const dayVis = effDayCfg.visual || {};
    if (this.nightSky) this.nightSky.group.visible = false;
    if (this.moonLight) this.moonLight.visible = false;
    if (this.floodlights) this.floodlights.group.visible = false;
    this.sunLight.castShadow = Boolean(effDayCfg.shadows?.enabled) && !isRain;
    this._lastShadowStateKey = '';

    this._updateSunAndHorizonAlignment(preset);

    this._bgColor.setHex(preset.skyFallbackColor ?? (isRain ? biome.skyRainColor : biome.skyDryColor));
    this.scene.background = this._bgColor;
    this.scene.fog.color.setHex(preset.fogColor ?? (isRain ? biome.fogRainColor : biome.fogDryColor));
    const baseFogDensity =
      preset.fogDensity ?? (isRain ? biome.fogRainDensity : biome.fogDryDensity);
    this._presetBaseFogDensity = baseFogDensity;
    this.scene.fog.density = baseFogDensity;

    if (this.daySkyDome) {
      this.daySkyDome.configure({
        rotationY: this._skyRotationY,
        sunDir: this._sunDir,
        exposure: preset.skyExposure ?? (isRain ? 0.85 : 1.02),
        saturation: (preset.skySaturation ?? (isRain ? 0.98 : 1.14)) * (dayVis.skySaturationBoost ?? 1.0),
        contrast: (preset.skyContrast ?? 1.08) * (dayVis.skyContrastBoost ?? 1.0),
        warmTint: preset.skyWarmTint ?? 0xffffff,
        warmStrength: preset.skyWarmStrength ?? 0.0,
        zenithTint: preset.skyZenithTint ?? 0xdbeafe,
        zenithStrength: preset.skyZenithStrength ?? 0.14,
        sunGlowColor: preset.skySunGlowColor ?? 0xfff0d4,
        sunGlowStrength: (preset.skySunGlowStrength ?? 0.24) * (dayVis.skyGlowScale ?? 1.0),
        fallbackColor: preset.skyFallbackColor ?? 0x87b8e8,
      });
      this.daySkyDome.group.visible = true;
    }

    const envScale = dayVis.envScale ?? 1.0;
    const sunScale = dayVis.sunScale ?? 1.0;
    this.sunLight.color.setHex(preset.sunColor ?? (isRain ? biome.sunRainColor : biome.sunDryColor));
    this.sunLight.intensity = (preset.sunIntensity ?? (isRain ? biome.sunRainIntensity : biome.sunDryIntensity)) * sunScale;
    this.hemiLight.color.setHex(preset.hemiSkyColor ?? (isRain ? biome.hemiRainSky : biome.hemiDrySky));
    this.hemiLight.groundColor.setHex(preset.hemiGroundColor ?? (isRain ? biome.hemiRainGround : biome.hemiDryGround));
    this.hemiLight.intensity = (preset.hemiIntensity ?? (isRain ? biome.hemiRainIntensity : biome.hemiDryIntensity)) * (0.90 + 0.10 * envScale);
    this._appliedTunnelExposureScale = 1.0;
    this.renderer.toneMappingExposure =
      (preset.toneMappingExposure ??
        (isRain ? biome.toneMappingExposureRain : biome.toneMappingExposureDry)) *
      (dayVis.exposureScale ?? 1.0);

    // Mantiene l'asfalto asciutto opaco/satinato come su LibreCorsa su tutti i preset (senza aumentare glare su Ultra)
    const dryEnvComp = 1.0 / Math.max(1.0, envScale);
    const drySpecComp = 1.0 / Math.max(1.0, sunScale);
    this._applyAsphaltSurfaceVisuals({
      roughness: effectiveWet ? 0.86 : (preset.asphaltRoughness ?? 0.88),
      metalness: preset.asphaltMetalness ?? 0.0,
      envMapIntensity:
        effectiveWet
          ? 0.92
          : (preset.asphaltEnvIntensity ?? 0.16) * dryEnvComp,
      specularIntensity: effectiveWet ? 0.76 : (preset.asphaltSpecularIntensity ?? 0.16) * drySpecComp,
      colorScale: effectiveWet ? 0.82 : (preset.asphaltColorScale ?? 0.90),
    });
    if (this.kerbMaterial) {
      this.kerbMaterial.roughness = isRain ? 0.56 : 0.92;
      this.kerbMaterial.envMapIntensity = isRain ? 0.32 : 0.18 * dryEnvComp;
      this.kerbMaterial.needsUpdate = true;
    }

    this.weatherFx?.configure({
      isRain: isRain && !this.isGarageMode && !isTrackPreview,
      rainIntensity: isRain ? (preset.rainIntensity || 1.0) : 0,
      isNight: false,
      fogColor: this.scene.fog?.color,
      fogDensity: this.scene.fog?.density ?? 0.0005,
    });

    if (effDayCfg.postProcessing && SCENE_VISUAL_CONFIG.postProcessing.enabled) {
      this._ensurePostChain(this.camera, 'track');
    }
    this._applyBloomQualitySettings('track');

    const reqId = ++this._envRequestId;
    assetManager3D.loadHDRIBundle(hdriKey, this.renderer).then((bundle) => {
      if (reqId !== this._envRequestId || !bundle?.envMap) return;
      const liveVis = this._getEffectiveQualityConfig().visual || {};
      this._lastHdriEnvMap = bundle.envMap;
      if (this.daySkyDome && bundle.backgroundMap) {
        this.daySkyDome.setTexture(bundle.backgroundMap);
      }
      this.scene.environment = bundle.envMap;
      this.scene.environmentIntensity = (preset.envMapIntensity ?? 0.90) * (liveVis.envScale ?? 1.0);
      this.scene.environmentRotation.set(0, this._skyRotationY, 0);
      if (this.daySkyDome) {
        this.daySkyDome.setVisible(true);
      } else {
        this.scene.background = bundle.backgroundMap || bundle.envMap;
      }
      this._activeEnvKey = hdriKey;
    });
  }

  cycleCameraMode() {
    return this.cameraController.cycleMode();
  }

  setCameraMode(modeId) {
    return this.cameraController.setModeById(modeId);
  }

  getCameraMode() {
    return this.cameraController.getCurrentMode();
  }

  setRacingLineMode(modeId) {
    return this.dynamicRacingLine?.setMode(modeId) || 'off';
  }

  /**
   * Pre-compila tutti i programmi shader WebGL (pista, monoposto, edifici, cielo)
   * durante la schermata di caricamento per eliminare micro-scatti al primo frame.
   */
  async compileSceneShaders(cameraOverride = null) {
    if (!this.renderer || !this.scene) return;
    const cam = cameraOverride || this.camera;
    try {
      if (typeof this.renderer.compileAsync === 'function') {
        await this.renderer.compileAsync(this.scene, cam);
      } else if (typeof this.renderer.compile === 'function') {
        this.renderer.compile(this.scene, cam);
      }
    } catch {
      // Fallback silenzioso se il driver WebGL non supporta KHR_parallel_shader_compile
    }
  }

  getRacingLineMode() {
    return this.dynamicRacingLine?.getMode() || 'off';
  }

  setHaloColumnMode(modeId) {
    this.haloColumnMode = normalizeHaloColumnMode(modeId);
    const isTransparent = this.haloColumnMode === 'transparent';
    for (const carModel of this.carMeshes.values()) {
      if (carModel?._isPlayerCar) {
        carModel.setHaloColumnTransparent?.(isTransparent);
      }
    }
    return this.haloColumnMode;
  }

  getHaloColumnMode() {
    return this.haloColumnMode;
  }

  /**
   * Innesca un'animazione dita/pollici sul volante della monoposto del giocatore
   * (`pit_request`, `pit_compound`, `gear_up`, `gear_down` o hook generici).
   */
  triggerPlayerSteeringAction(carId, actionId) {
    if (!carId || !actionId) return false;
    const carModel = this.carMeshes.get(carId);
    if (!carModel || !carModel._isPlayerCar) return false;
    return Boolean(carModel.triggerSteeringAction?.(actionId));
  }

  setGarageMode(isOpen, appearance = null, viewMode = 'home') {
    this.isGarageMode = Boolean(isOpen);
    this._garageViewMode = viewMode || 'home';
    const isTrackPreview = this.isGarageMode && this._garageViewMode === 'track';
    const isTrophiesMode = this.isGarageMode && this._garageViewMode === 'trophies';

    this.garageScene.group.visible = this.isGarageMode && !isTrackPreview && !isTrophiesMode;
    this.trophyMuseumScene.group.visible = isTrophiesMode;
    this.trackGroup.visible = !this.isGarageMode;

    if (appearance) {
      this.garageScene.updateAppearance(appearance);
    }
    if (viewMode && !isTrophiesMode) {
      this.garageScene.setViewMode(this._garageViewMode);
    }

    if (isTrackPreview) {
      this.renderer.shadowMap.autoUpdate = true;
      this._currentWeather = null;
      this.weatherFx?.reset();
      this.weatherFx?.setVisible(false);
      this._updateWeatherVisuals(this._previewWeather || this._lastRenderedWeather || 'dry');
      for (const carModel of this.carMeshes.values()) {
        carModel.root.visible = false;
      }
    } else if (isTrophiesMode) {
      this.renderer.shadowMap.autoUpdate = true;
      this._currentWeather = null;
      this.weatherFx?.reset();
      this.weatherFx?.setVisible(false);
      this._applyTrophyMuseumEnvironment();
      for (const carModel of this.carMeshes.values()) {
        carModel.root.visible = false;
      }
    } else if (this.isGarageMode) {
      this.garageScene?.requestShadowRefresh?.(4);
      this._currentWeather = null;
      this.weatherFx?.reset();
      this.weatherFx?.setVisible(false);
      this._applyStudioEnvironment();
      for (const carModel of this.carMeshes.values()) {
        carModel.root.visible = false;
      }
    } else {
      this.renderer.shadowMap.autoUpdate = true;
      this._resetNightFallbackTimer();
      this._currentWeather = null;
      this.weatherFx?.setVisible(true);
      this._updateWeatherVisuals(this._lastRenderedWeather || 'dry');
      for (const carModel of this.carMeshes.values()) {
        carModel.root.visible = true;
      }
    }
  }

  setTrophyMuseumCareerData(careerState) {
    this.trophyMuseumScene.setCareerData(careerState);
  }

  getTrophyMuseumState() {
    return this.trophyMuseumScene.getState();
  }

  cycleTrophyMuseumPedestal(delta = 1) {
    this.trophyMuseumScene.cyclePedestal(delta);
    return this.trophyMuseumScene.getState();
  }

  enterTrophyMuseumWall(careerId = null) {
    this.trophyMuseumScene.enterWallRoom(careerId);
    return this.trophyMuseumScene.getState();
  }

  returnTrophyMuseumCorridor() {
    this.trophyMuseumScene.returnToCorridor();
    return this.trophyMuseumScene.getState();
  }

  setTrophyMuseumShelfPreset(preset = 'all') {
    this.trophyMuseumScene.setWallShelfPreset(preset);
    return this.trophyMuseumScene.getState();
  }

  inspectTrophyMuseumGpSlot(roundIndex) {
    this.trophyMuseumScene.inspectGpSlot(roundIndex);
    return this.trophyMuseumScene.getState();
  }

  clearTrophyMuseumGpInspection() {
    this.trophyMuseumScene.clearGpInspection();
    return this.trophyMuseumScene.getState();
  }

  selectTrophyMuseumCareer(careerId, openWall = false) {
    this.trophyMuseumScene.selectCareerInMuseum(careerId, openWall);
    return this.trophyMuseumScene.getState();
  }

  rotateTrophyMuseumOrbit(deltaYaw = 0, deltaPitch = 0) {
    this.trophyMuseumScene.rotateOrbit(deltaYaw, deltaPitch);
  }

  zoomTrophyMuseumOrbit(deltaZoom = 0) {
    this.trophyMuseumScene.zoomOrbit(deltaZoom);
  }

  hoverTrophyMuseumPointer(ndcX, ndcY) {
    return this.trophyMuseumScene.handlePointerHover(ndcX, ndcY, this.menuCamera);
  }

  clickTrophyMuseumPointer(ndcX, ndcY) {
    return this.trophyMuseumScene.handlePointerClick(ndcX, ndcY, this.menuCamera);
  }

  rotateGarageOrbit(deltaYaw = 0, deltaPitch = 0) {
    this.garageScene.rotateOrbit(deltaYaw, deltaPitch);
  }

  zoomGarageOrbit(deltaZoom = 0) {
    this.garageScene.zoomOrbit(deltaZoom);
  }

  setWeatherPreview(weatherId = 'dry') {
    this._previewWeather = weatherId === 'rain' ? 'rain' : 'dry';
    if (this.isGarageMode && this._garageViewMode === 'track') {
      this._currentWeather = null;
      this._updateWeatherVisuals(this._previewWeather);
      this.weatherFx?.setVisible(false);
    }
  }

  toggleGarageCameraRotate() {
    return this.garageScene.toggleAutoRotate();
  }

  resetGarageOrbit() {
    this.garageScene.resetOrbit();
  }

  _disposeTrackGroupResources(groupToDispose) {
    if (!groupToDispose) return;
    const disposed = new Set();
    groupToDispose.traverse((obj) => {
      if (obj.geometry && !disposed.has(obj.geometry)) {
        disposed.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material)
        ? obj.material
        : obj.material
          ? [obj.material]
          : [];
      for (const mat of mats) {
        for (const texKey of ['map', 'normalMap', 'roughnessMap', 'alphaMap', 'emissiveMap']) {
          if (mat[texKey] && !mat[texKey].userData?.sharedCache && !disposed.has(mat[texKey])) {
            disposed.add(mat[texKey]);
            mat[texKey].dispose();
          }
        }
        if (!disposed.has(mat)) {
          disposed.add(mat);
          mat.dispose();
        }
      }
    });
  }

  /**
   * Anteprima 3D istantanea (<25 ms, <1 ms da cache LRU) per lo scorrimento in Track Select.
   * Non costruisce alberi, edifici, tribune o texture PBR pesanti finché non si avvia la sessione.
   */
  setTrackPreview(trackData, options = {}) {
    if (!trackData) return;
    if (this.trackData?.id === trackData.id && this.trackGroup) {
      return;
    }

    if (!this._trackPreviewCache) {
      this._trackPreviewCache = new Map();
    }

    if (this.trackGroup) {
      if (this._isTrackPreview) {
        this.scene.remove(this.trackGroup);
      } else {
        this._disposeTrackPbr?.();
        this._disposeTrackPbr = null;
        this.scene.remove(this.trackGroup);
        this._disposeTrackGroupResources(this.trackGroup);
      }
    }

    let builtPreview = this._trackPreviewCache.get(trackData.id);
    if (builtPreview) {
      // Aggiorna ordine LRU
      this._trackPreviewCache.delete(trackData.id);
      this._trackPreviewCache.set(trackData.id, builtPreview);
    } else {
      builtPreview = buildTrackPreviewMeshGroup(trackData, {
        trackSurface: options?.trackSurface || null,
      });
      this._trackPreviewCache.set(trackData.id, builtPreview);
      if (this._trackPreviewCache.size > 12) {
        const oldestKey = this._trackPreviewCache.keys().next().value;
        const oldestBuilt = this._trackPreviewCache.get(oldestKey);
        this._trackPreviewCache.delete(oldestKey);
        if (oldestBuilt?.group && oldestBuilt.group !== this.trackGroup) {
          this._disposeTrackGroupResources(oldestBuilt.group);
        }
      }
    }

    this.trackData = trackData;
    this.trackGroup = builtPreview.group;
    this.trackSurface = builtPreview.trackSurface;
    this.asphaltMaterial = builtPreview.asphaltMaterial;
    this.pitAsphaltMaterial = null;
    this.kerbMaterial = builtPreview.kerbMaterial || null;
    this.edgeLineMaterial = builtPreview.edgeLineMaterial || null;
    this.biomeConfig = builtPreview.biome || getTrackBiomeConfig(this.trackData);
    this._disposeTrackPbr = null;
    this._refreshAsphaltMask = null;
    this._isTrackPreview = true;
    this._hasPrevCamPos = false;

    const isTrackPreview = this.isGarageMode && this._garageViewMode === 'track';
    this.trackGroup.visible = !this.isGarageMode || isTrackPreview;
    this.scene.add(this.trackGroup);
    if (isTrackPreview) {
      this._currentWeather = null;
      this._updateWeatherVisuals(this._previewWeather || this._lastRenderedWeather || 'dry');
      this.weatherFx?.setVisible(false);
    }
  }

  setTrack(trackData, options = {}) {
    if (!trackData || (this.trackData?.id === trackData.id && this.trackGroup && !this._isTrackPreview)) {
      return;
    }

    if (this.trackGroup) {
      if (this._isTrackPreview) {
        this.scene.remove(this.trackGroup);
      } else {
        this._disposeTrackPbr?.();
        this._disposeTrackPbr = null;
        this.scene.remove(this.trackGroup);
        this._disposeTrackGroupResources(this.trackGroup);
      }
    }

    this._isTrackPreview = false;
    this.trackData = trackData;
    const builtTrack = buildTrackMeshGroup(this.trackData, {
      maxAnisotropy: this._maxAnisotropy,
      trackSurface: options?.trackSurface || null,
    });
    this.trackGroup = builtTrack.group;
    this.trackSurface = builtTrack.trackSurface;
    this.asphaltMaterial = builtTrack.asphaltMaterial;
    this.pitAsphaltMaterial = builtTrack.pitAsphaltMaterial || null;
    this.kerbMaterial = builtTrack.kerbMaterial || null;
    this.edgeLineMaterial = builtTrack.edgeLineMaterial || null;
    this.biomeConfig = builtTrack.biome || getTrackBiomeConfig(this.trackData);
    this._disposeTrackPbr = builtTrack.disposePbr || null;
    this._refreshAsphaltMask = builtTrack.refreshAsphaltMask || null;
    this._syncSurfaceDetailAndWetQuality();
    this._hasPrevCamPos = false;
    this._tunnelExposureBlend = 0;
    this._resetTunnelExposure();
    this._clearWetWakes();
    this._wetReflectionProbe?.disable();
    const isTrackPreview = this.isGarageMode && this._garageViewMode === 'track';
    this.trackGroup.visible = !this.isGarageMode || isTrackPreview;
    this.scene.add(this.trackGroup);
    this.pitGuide?.setTrackSurface(this.trackSurface);
    this.dynamicRacingLine?.setTrackSurface(this.trackSurface);
    if (this.isGarageMode) {
      setSurfaceMotion(0, 0);
      this._hasPrevCamPos = false;
      this._tunnelExposureBlend = 0;
      this._resetTunnelExposure();
      this._wetReflectionProbe?.disable();
      this.pitStopAnimator?.setVisible(false);
      this.pitGuide?.setVisible(false);
      this.dynamicRacingLine?.setVisible(false);
    }

    this._syncTrackFloodlights();
    this._resetNightFallbackTimer();
    this.weatherFx?.reset();
    this._randomSkyCache = null;
    this._currentWeather = null;
    this._activeEnvKey = null;
    if (!this.isGarageMode || isTrackPreview) {
      this._updateWeatherVisuals(
        isTrackPreview
          ? this._previewWeather || this._lastRenderedWeather || 'dry'
          : this._lastRenderedWeather || 'dry'
      );
      if (isTrackPreview) this.weatherFx?.setVisible(false);
    }
  }

  /**
   * Aggiorna la DynamicRacingLine quando la raceline reale JSON viene caricata in modo asincrono.
   */
  refreshTrackRacingLine(trackId) {
    if (!this.trackSurface || (trackId && this.trackData?.id !== trackId)) return;
    this.dynamicRacingLine?.setTrackSurface(this.trackSurface);
    this._refreshAsphaltMask?.();
  }

  /**
   * Sincronizza tutte le vetture presenti in WorldState, meteo, particelle e camera.
   * @param {import('../core/WorldState.js').WorldState} worldState
   * @param {string} followedCarId
   */
  render(worldState, followedCarId, interpolationAlpha = 1) {
    if (this._contextLost) return;
    const nowMs = performance.now();
    const renderDt = Math.min(0.05, Math.max(0.001, (nowMs - this._lastRenderMs) / 1000));
    this._lastRenderMs = nowMs;
    this._nightElapsedSec += renderDt;
    if (!this.isGarageMode) {
      this._lastRenderedWeather = worldState.weather || 'dry';
    }

    const effRenderCfg = this._getEffectiveQualityConfig();
    const dbgOv = this._debugPostOverrides;
    const debugWantsPost = Boolean(
      dbgOv?.aoEnabled ||
        dbgOv?.smaaEnabled ||
        (typeof dbgOv?.bloomIntensity === 'number' && dbgOv.bloomIntensity > 0.001)
    );
    const usePresetPost = Boolean(
      (effRenderCfg.postProcessing || debugWantsPost) &&
        SCENE_VISUAL_CONFIG.postProcessing.enabled
    );

    if (this.isGarageMode) {
      setSurfaceMotion(0, 0);
      this._hasPrevCamPos = false;
      this._tunnelExposureBlend = 0;
      this._resetTunnelExposure();
      this._wetReflectionProbe?.disable();
      this.pitStopAnimator?.setVisible(false);
      this.pitGuide?.setVisible(false);
      this.dynamicRacingLine?.setVisible(false);
      if (this._garageViewMode === 'track') {
        // Track Select uses full-screen in-game photo slideshow instead of rotating 3D track.
        this.garageScene.group.visible = false;
        this.trackGroup.visible = false;
        return;
      }

      if (this._garageViewMode === 'trophies') {
        this.garageScene.group.visible = false;
        this.trackGroup.visible = false;
        this.trophyMuseumScene.group.visible = true;
        this.trophyMuseumScene.update(renderDt);
        this.trophyMuseumScene.updateCamera(this.menuCamera, renderDt);
        this._renderFrame(
          this.menuCamera,
          usePresetPost,
          'museum',
          renderDt
        );
        return;
      }

      this.trophyMuseumScene.group.visible = false;
      this.garageScene.group.visible = true;
      this.trackGroup.visible = false;
      const garageMeta = this.garageScene.mainCar?.getLiveryMetadata?.();
      const garageTplKey = garageMeta
        ? `${garageMeta.teamId}:${garageMeta.templateSourceTeamId}:${garageMeta.usesGlbTemplate}:${this.graphicsQuality}`
        : '';
      if (garageTplKey && garageTplKey !== this._garageLastShadowKey) {
        this._garageLastShadowKey = garageTplKey;
        this.garageScene.requestShadowRefresh(4);
      }
      if (this.garageScene.shadowRefreshFrames > 0) {
        this.renderer.shadowMap.autoUpdate = true;
        this.renderer.shadowMap.needsUpdate = true;
        this.garageScene.shadowRefreshFrames--;
      } else {
        this.renderer.shadowMap.autoUpdate = false;
      }
      const useGaragePost =
        usePresetPost && (this.graphicsQuality === 'high' || this.graphicsQuality === 'ultra');
      this.garageScene.updateCamera(this.menuCamera, renderDt);
      this._renderFrame(
        this.menuCamera,
        useGaragePost,
        'garage',
        renderDt
      );
      return;
    }

    if (!this.renderer.shadowMap.autoUpdate) {
      this.renderer.shadowMap.autoUpdate = true;
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.trophyMuseumScene.group.visible = false;
    this.garageScene.group.visible = false;
    this.trackGroup.visible = true;
    const weatherId = worldState.weather || 'dry';
    const isRain = weatherId === 'rain';
    this._updateWeatherVisuals(weatherId, worldState.skyPresetId || null);

    const activeCar = worldState.getCar(followedCarId);
    const focusX = activeCar ? activeCar.x : 0;
    const focusZ = activeCar ? activeCar.z : 0;
    const alpha = Math.max(0, Math.min(1, Number.isFinite(interpolationAlpha) ? interpolationAlpha : 1));
    const computeInterpolatedPose = (carState, out) => {
      const px = carState.prevX;
      const pz = carState.prevZ;
      if (alpha < 0.999 && Number.isFinite(px) && Number.isFinite(pz)) {
        const dx = carState.x - px;
        const dz = carState.z - pz;
        if (dx * dx + dz * dz < 36) {
          out.x = px + dx * alpha;
          out.y = (carState.prevY ?? carState.y) + (carState.y - (carState.prevY ?? carState.y)) * alpha;
          out.z = pz + dz * alpha;
          const prevH = carState.prevHeading ?? carState.heading;
          const dH = Math.atan2(Math.sin(carState.heading - prevH), Math.cos(carState.heading - prevH));
          out.heading = prevH + dH * alpha;
          return out;
        }
      }
      out.x = carState.x;
      out.y = carState.y;
      out.z = carState.z;
      out.heading = carState.heading;
      return out;
    };

    const carsMap = worldState.cars;
    const aiCullDistM = effRenderCfg.aiCarCullDistM ?? 700;
    const aiCullSq = aiCullDistM * aiCullDistM;
    const aiLod0DistM = effRenderCfg.aiLod0DistM ?? 22;
    const aiLod1DistM = effRenderCfg.aiLod1DistM ?? 68;
    const aiShadowDistM = effRenderCfg.aiShadowDistM ?? 40;
    const aiLod0Sq = aiLod0DistM > 0 ? aiLod0DistM * aiLod0DistM : 0;
    const aiLod1Sq = aiLod1DistM > 0 ? aiLod1DistM * aiLod1DistM : 0;
    const aiShadowSq = aiShadowDistM * aiShadowDistM;
    if (!this._aiFrustum) {
      this._aiFrustum = new THREE.Frustum();
      this._aiProjScreenMat = new THREE.Matrix4();
      this._aiBoundSphere = new THREE.Sphere(new THREE.Vector3(), 6.8);
    }
    this.camera.updateMatrixWorld();
    this._aiProjScreenMat.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse
    );
    this._aiFrustum.setFromProjectionMatrix(this._aiProjScreenMat);
    for (const carId in carsMap) {
      const carState = carsMap[carId];
      const isPlayerCar = carId === followedCarId;
      let carModel = this.carMeshes.get(carId);
      const desiredModelVariant =
        carState.modelVariant ||
        (isPlayerCar && getDefaultModelForTeam(carState.teamId)
          ? loadSavedTeamModelVariants()[carState.teamId]
          : null);
      if (
        carModel &&
        (carModel._teamId !== carState.teamId ||
          carModel._primaryColor !== carState.color ||
          carModel._isPlayerCar !== isPlayerCar ||
          carModel._modelVariant !== desiredModelVariant)
      ) {
        carModel.dispose?.();
        this.scene.remove(carModel.root);
        this.carMeshes.delete(carId);
        carModel = null;
      }
      if (!carModel) {
        carModel = createF1CarMesh({
          teamId: carState.teamId,
          modelVariant: desiredModelVariant,
          primaryColor: carState.color,
          accentColor: carState.secondaryColor,
          wingColor: carState.wingColor,
          driverNumber: carState.driverNumber,
          driverName: carState.driverName,
          driverCode: carState.code,
          isPlayerCar,
          haloColumnTransparent: isPlayerCar && this.haloColumnMode === 'transparent',
        });
        carModel._teamId = carState.teamId;
        carModel._modelVariant = desiredModelVariant;
        carModel._primaryColor = carState.color;
        carModel._driverNumber = carState.driverNumber;
        carModel._driverName = carState.driverName;
        carModel._driverCode = carState.code;
        carModel._isPlayerCar = isPlayerCar;
        carModel._lastRoughness = null;
        carModel._lastMetalness = null;
        this.carMeshes.set(carId, carModel);
        this.scene.add(carModel.root);
      }

      let aiDistSq = 0;
      if (!isPlayerCar) {
        const dx = carState.x - focusX;
        const dz = carState.z - focusZ;
        aiDistSq = dx * dx + dz * dz;
        if (aiDistSq > aiCullSq) {
          carModel.root.visible = false;
          continue;
        }
        // Frustum culling per bot oltre 42m fuori dall'inquadratura camera (evita animazioni e draw-call inutili)
        if (aiDistSq > 1764) {
          this._aiBoundSphere.center.set(carState.x, (carState.y ?? 0) + 0.8, carState.z);
          if (!this._aiFrustum.intersectsSphere(this._aiBoundSphere)) {
            carModel.root.visible = false;
            continue;
          }
        }
      }
      carModel.root.visible = true;
      carModel.setNightMode?.(this._isNightActive, isRain);

      if (
        carModel._driverNumber !== carState.driverNumber ||
        carModel._driverName !== carState.driverName ||
        carModel._driverCode !== carState.code
      ) {
        carModel._driverNumber = carState.driverNumber;
        carModel._driverName = carState.driverName;
        carModel._driverCode = carState.code;
        carModel.setAppearance({
          teamId: carState.teamId,
          driverNumber: carState.driverNumber,
          driverName: carState.driverName,
          driverCode: carState.code,
        });
      }

      // Applica override roughness/metalness solo se personalizzati rispetto al default (0.25 / 0.35),
      // preservando così le finiture PBR autentiche (matte/gloss/metallic) di ciascuna delle 11 scuderie.
      const hasCustomFinish =
        (typeof carState.paintRoughness === 'number' && Math.abs(carState.paintRoughness - 0.25) > 1e-3) ||
        (typeof carState.paintMetalness === 'number' && Math.abs(carState.paintMetalness - 0.35) > 1e-3);
      const nextRoughness = hasCustomFinish ? carState.paintRoughness : null;
      const nextMetalness = hasCustomFinish ? carState.paintMetalness : null;
      if (
        carModel._lastRoughness !== nextRoughness ||
        carModel._lastMetalness !== nextMetalness
      ) {
        carModel._lastRoughness = nextRoughness;
        carModel._lastMetalness = nextMetalness;
        if (hasCustomFinish) {
          carModel.setAppearance({
            roughness: nextRoughness,
            metalness: nextMetalness,
          });
        }
      }

      if (carModel.setLodState) {
        if (isPlayerCar) {
          carModel.setLodState(true, true, false);
        } else {
          const useLod0 = aiLod0Sq > 0 && aiDistSq < aiLod0Sq;
          const useFarLod2 = !useLod0 && aiLod1Sq > 0 && aiDistSq >= aiLod1Sq;
          carModel.setLodState(useLod0, !useFarLod2 && aiDistSq < aiShadowSq, useFarLod2);
        }
      }

      const pose = computeInterpolatedPose(carState, this._interpPoseScratch);
      this._carSyncOptionsScratch.trackSurface = this.trackSurface;
      this._carSyncOptionsScratch.dt = renderDt;
      this._carSyncOptionsScratch.x = pose.x;
      this._carSyncOptionsScratch.y = pose.y;
      this._carSyncOptionsScratch.z = pose.z;
      this._carSyncOptionsScratch.heading = pose.heading;
      carModel.syncFromState(carState, this._carSyncOptionsScratch);
    }

    // Rimuove eventuali mesh di vetture non più presenti in WorldState
    for (const [carId, carModel] of this.carMeshes.entries()) {
      if (!worldState.cars[carId]) {
        carModel.dispose?.();
        this.scene.remove(carModel.root);
        this.carMeshes.delete(carId);
      }
    }

    if (activeCar) {
      this.trackGroup?.userData?.updatePropsVisibility?.(activeCar.x, activeCar.z);
      this.trackGroup?.userData?.updateWater?.(renderDt);
      const activePose = computeInterpolatedPose(activeCar, this._activeInterpPose);
      this._syncSunShadowProfile({
        isNight: this._isNightActive,
        isRain,
      });
      updateSunLightDirection(this.sunLight, this._sunDir, 240);
      this.cameraController.update(
        activeCar,
        this.carMeshes.get(followedCarId),
        renderDt,
        this.trackSurface,
        activePose
      );
    }

    if (this._isNightActive) {
      this.nightSky?.update(this.camera, this._nightElapsedSec);
      if (activeCar) {
        if (this.moonLight && this.nightSky) {
          const moonDir = this.nightSky.getMoonDirection(this._tmpMoonDir);
          this.moonLight.position.set(
            activeCar.x + moonDir.x * 220,
            activeCar.y + moonDir.y * 220,
            activeCar.z + moonDir.z * 220
          );
          this.moonLight.target.position.set(activeCar.x, activeCar.y, activeCar.z);
          this.moonLight.target.updateMatrixWorld();
        }
        this._floodlightFocusVec.set(activeCar.x, activeCar.y, activeCar.z);
        this.floodlights?.update(this._floodlightFocusVec, activeCar.heading || 0, isRain);
      }
    } else {
      this.daySkyDome?.update(this.camera);
    }

    const activeRainIntensity = isRain ? (this._activeSkyPreset?.rainIntensity || 1.0) : 0;
    this.weatherFx?.update({
      worldState,
      followedCarId,
      activeCar,
      carMeshes: this.carMeshes,
      camera: this.camera,
      weatherId,
      rainIntensity: activeRainIntensity,
      isNight: this._isNightActive,
      fogColor: this.scene.fog?.color,
      fogDensity: this.scene.fog?.density ?? 0.0005,
      windState: worldState.windState,
      dt: renderDt,
    });

    this.pitGuide?.update({
      worldState,
      activeCar,
      dt: renderDt,
    });

    this.dynamicRacingLine?.update({
      worldState,
      activeCar,
      isGarageMode: this.isGarageMode,
      dt: renderDt,
    });

    this.pitStopAnimator?.update(worldState, this.carMeshes, followedCarId, renderDt);
    this._updateRecoveryMarker(activeCar);
    const pitArchState = this.trackGroup?.userData?.updatePitArchitecture?.(renderDt, {
      worldState,
      activeCar,
      camera: this.camera,
      isNight: this._isNightActive,
    });
    this._updateTunnelExposure(pitArchState?.tunnelFactor ?? 0, renderDt);

    const effTrackCfg = this._getEffectiveQualityConfig();
    const ov = this._debugPostOverrides;
    const wantMotionBlur =
      typeof ov?.motionBlurDetail === 'boolean'
        ? ov.motionBlurDetail
        : Boolean(effTrackCfg.motionBlurDetail);
    if (wantMotionBlur && this._hasPrevCamPos) {
      setSurfaceMotion(
        this.camera.position.x - this._prevCamWorldX,
        this.camera.position.z - this._prevCamWorldZ
      );
    } else {
      setSurfaceMotion(0, 0);
    }
    this._prevCamWorldX = this.camera.position.x;
    this._prevCamWorldZ = this.camera.position.z;
    this._hasPrevCamPos = true;

    if (this._isRainActive) {
      this._updateWetRoadDynamicEffects(renderDt, worldState, activeCar);
    }

    this._renderFrame(this.camera, usePresetPost, 'track', renderDt);
  }

  dispose() {
    this._disposed = true;
    window.removeEventListener('resize', this._onResize);
    this.canvas?.removeEventListener?.('webglcontextlost', this._onContextLost, false);
    this.canvas?.removeEventListener?.('webglcontextrestored', this._onContextRestored, false);
    this.daySkyDome?.dispose();
    this.nightSky?.dispose();
    this.floodlights?.dispose();
    this.weatherFx?.dispose();
    this.pitGuide?.dispose();
    this.dynamicRacingLine?.dispose();
    this.pitStopAnimator?.dispose();
    if (this._recoveryMarker) {
      this.scene.remove(this._recoveryMarker.group);
      this._recoveryMarker.ringGeo.dispose();
      this._recoveryMarker.innerGeo.dispose();
      this._recoveryMarker.chevGeo.dispose();
      this._recoveryMarker.ringMat.dispose();
      this._recoveryMarker.innerMat.dispose();
      this._recoveryMarker.chevMat.dispose();
      this._recoveryMarker = null;
    }
    this._wetReflectionProbe?.dispose?.();
    this._wetReflectionProbe = null;
    this._disposePostComposer();
    this._lastHdriEnvMap = null;
    this._disposeTrackPbr?.();
    this._disposeTrackPbr = null;
    this.garageScene?.dispose?.();
    this.trophyMuseumScene?.dispose?.();
    for (const carModel of this.carMeshes.values()) {
      carModel?.dispose?.();
    }
    this.carMeshes.clear();
    this.garageScene?.mainCar?.dispose?.();
    assetManager3D.dispose();
    this.renderer.dispose();
  }
}

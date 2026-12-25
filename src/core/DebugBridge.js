/**
 * Strumentazione di debug (`window.__F1_DEBUG__` in DEV) e logger telemetria frame (`?perf=1`).
 */
import { F1_2026_DRIVERS, F1_2026_TEAMS } from '../config/f1_2026_data.js';
import { getDriversForTeamAndModel, getTeamMetaAny } from '../config/classic_cars_data.js';
import { resolveVehicleClassId } from '../config/vehiclePhysicsProfiles.js';
import { preloadTeamCarModel } from '../cars/CarModel3D.js';
import { isInsidePitFootprint } from '../tracks/PitLaneGeometry.js';
import { loadRealEnvironmentData } from '../tracks/RealEnvironmentLoader.js';
import { normalizeSectorSplits, queryTrackSurface } from '../tracks/TrackSurface.js';

export function installDebugBridge({
  worldState,
  sceneManager,
  roomManager,
  menuManager,
  modalManager,
  hudOverlay,
  gameLoop,
  startConfiguredSession,
  getActiveTrack,
}) {
  const perfLogEnabled =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('perf') === '1';
  let perfLastTs = 0;
  let perfWindowStart = 0;
  let perfSamples = [];
  let perfBadgeEl = null;
  if (perfLogEnabled && typeof document !== 'undefined') {
    perfBadgeEl = document.createElement('div');
    perfBadgeEl.id = 'f1-perf-badge';
    perfBadgeEl.style.cssText =
      'position:fixed;top:10px;right:12px;z-index:9999;padding:5px 10px;border-radius:8px;background:rgba(10,14,22,0.82);border:1px solid rgba(255,255,255,0.16);color:#e2e8f0;font:700 12px/1.3 monospace;pointer-events:none;letter-spacing:0.3px;';
    perfBadgeEl.textContent = 'FPS -- | Calls --';
    document.body?.appendChild(perfBadgeEl);
  }

  const debugTelemetryEnabled =
    Boolean(typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV) &&
    typeof window !== 'undefined';
  let debugFpsFrames = 0;
  let debugFpsWindowStart = 0;
  let savedSatelliteState = null;
  let savedHudStyles = null;

  const countTrackTreeNodes = (group) => {
    if (!group) return 0;
    let count = 0;
    group.traverse(() => {
      count += 1;
    });
    return count;
  };

  if (debugTelemetryEnabled) {
    window.__F1_DEBUG__ = {
      fps: 0,
      botCollisions: 0,
      botOffTrack: 0,
      activeOvertakes: 0,
      avgLateralSpread: 0,
      listTeams: () => Object.keys(F1_2026_TEAMS),
      startPractice: async (teamId = 'mclaren', trackId = 'baku', modelVariant = null) => {
        const team = getTeamMetaAny(teamId) || F1_2026_TEAMS.mclaren;
        const safeTeamId = team.id;
        const drivers = getDriversForTeamAndModel(safeTeamId, modelVariant);
        const driver = drivers[0] || F1_2026_DRIVERS[0];
        if (menuManager?.isOpen) {
          menuManager.close({ instant: true });
        }
        startConfiguredSession({
          mode: 'practice',
          trackId,
          playerDriverId: driver.id,
          playerTeamId: safeTeamId,
          playerModelVariant: modelVariant,
          teamId: safeTeamId,
          weather: 'dry',
          skyPresetId: 'clear_day',
          difficultyId: 'realistic',
          physicsSettings: {
            aerodynamics: true,
            tireDegradation: true,
            wheelLockup: true,
            tractionControlOff: false,
            offTrackPenalties: true,
            rainPhysics: true,
            highSpeedBrakeInstability: true,
            botAiLevel: 100,
          },
          compound: 'M',
        });
        modalManager.syncVisibility('pit-compound-select-modal', false);
        await preloadTeamCarModel(safeTeamId, modelVariant);
        const carId = roomManager.getLocalCarId();
        const car = worldState.getCar(carId);
        if (car && team) {
          car.teamId = safeTeamId;
          car.modelVariant = modelVariant;
          car.physicsClassId = resolveVehicleClassId(safeTeamId, modelVariant);
          car.teamName = team.name;
          car.color = team.primaryColor;
          car.secondaryColor = team.secondaryColor;
          car.wingColor = team.wingColor;
          car.driverId = driver.id;
          car.driverName = driver.name;
          car.code = driver.code;
          car.driverNumber = driver.number;
        }
        sceneManager.render(worldState, carId);
        return {
          teamId: safeTeamId,
          modelVariant,
          physicsClassId: car?.physicsClassId ?? resolveVehicleClassId(safeTeamId, modelVariant),
          driverCode: driver.code,
          trackId,
        };
      },
      setTeam: async (teamId, modelVariant = null) => {
        const team = getTeamMetaAny(teamId) || F1_2026_TEAMS.ferrari;
        const safeTeamId = team.id;
        const drivers = getDriversForTeamAndModel(safeTeamId, modelVariant);
        const driver = drivers[0] || F1_2026_DRIVERS[0];
        await preloadTeamCarModel(safeTeamId, modelVariant);
        const carId = roomManager.getLocalCarId();
        const car = worldState.getCar(carId);
        if (car && team) {
          car.teamId = safeTeamId;
          car.modelVariant = modelVariant;
          car.physicsClassId = resolveVehicleClassId(safeTeamId, modelVariant);
          car.teamName = team.name;
          car.color = team.primaryColor;
          car.secondaryColor = team.secondaryColor;
          car.wingColor = team.wingColor;
          car.driverId = driver.id;
          car.driverName = driver.name;
          car.code = driver.code;
          car.driverNumber = driver.number;
          const mesh = sceneManager.carMeshes.get(carId);
          mesh?.setAppearance?.({
            teamId: safeTeamId,
            modelVariant,
            primaryColor: team.primaryColor,
            secondaryColor: team.secondaryColor,
            wingColor: team.wingColor,
            driverNumber: driver.number,
            driverName: driver.name,
            driverCode: driver.code,
          });
        }
        sceneManager.render(worldState, carId);
        const mesh = sceneManager.carMeshes.get(carId);
        return {
          teamId: safeTeamId,
          livery: mesh?.getLiveryMetadata?.() || null,
          anchors: mesh?.getCameraAnchors?.() || null,
        };
      },
      setCameraMode: (modeId) => {
        const mode = sceneManager.setCameraMode(modeId);
        hudOverlay.setCameraMode(mode);
        const carId = roomManager.getLocalCarId();
        sceneManager.render(worldState, carId);
        return mode;
      },
      setPaused: (paused) => {
        if (paused) gameLoop.stop();
        else gameLoop.start();
        return { paused: Boolean(paused) };
      },
      runLockupDemo: async ({ speedKmh = 235, steer = 0.65, brake = 0.96, frames = 30 } = {}) => {
        const carId = roomManager.getLocalCarId();
        const car = worldState.getCar(carId);
        if (!car) return null;
        gameLoop.stop();
        const samples = worldState.trackSurface?.samples || [];
        const baseSample = samples[2] || samples[0];
        if (baseSample) {
          car.x = baseSample.x;
          car.y = baseSample.y ?? 0;
          car.z = baseSample.z;
          car.heading = Math.atan2(baseSample.tx, baseSample.tz);
          car.trackSampleIndex = 2;
        }
        const spdMs = speedKmh / 3.6;
        car.vx = Math.sin(car.heading) * spdMs;
        car.vz = Math.cos(car.heading) * spdMs;
        car.forwardSpeed = spdMs;
        car.lateralSpeed = 0;
        car.speed = spdMs;
        car.yawRate = 0;
        car.steerAngle = 0;
        car.pitState = 'ON_TRACK';
        car.pitLimiterActive = false;
        car.pitControlsLocked = false;
        worldState.fitCarFreshTires(carId, 'M');
        sceneManager.weatherFx?.reset?.();
        sceneManager.weatherFx?.setVisible?.(true);
        const dt = 1 / 60;
        const input = {
          forward: false,
          backward: true,
          left: steer > 0,
          right: steer < 0,
          analogBrake: brake,
          analogSteer: steer,
        };
        const carModel = sceneManager.carMeshes.get(carId);
        let flRotAtLock = null;
        let frRotAtLock = null;
        for (let i = 0; i < frames; i++) {
          worldState.step({ [carId]: input }, dt, carId);
          sceneManager.render(worldState, carId);
          hudOverlay.render(worldState, carId);
          if (flRotAtLock === null && car.aeroTire?.wheelLocked?.fl && carModel) {
            flRotAtLock = carModel.wheels.fl.spinGroup.rotation.x;
            frRotAtLock = carModel.wheels.fr.spinGroup.rotation.x;
          }
          await new Promise((r) => requestAnimationFrame(r));
        }
        const flRotEnd = carModel?.wheels?.fl?.spinGroup?.rotation?.x ?? null;
        const frRotEnd = carModel?.wheels?.fr?.spinGroup?.rotation?.x ?? null;
        return {
          speedKmh: Number(((car.forwardSpeed || 0) * 3.6).toFixed(1)),
          wheelLocked: { ...(car.aeroTire?.wheelLocked || {}) },
          wheelSlipRatio: { ...(car.aeroTire?.wheelSlipRatio || {}) },
          wheelLoadN: { ...(car.aeroTire?.wheelLoadN || {}) },
          wheelTempC: { ...(car.aeroTire?.wheelTempC || {}) },
          lockupIntensity: Number((car.aeroTire?.lockupIntensity ?? 0).toFixed(3)),
          flSpinDeltaWhileLocked:
            flRotAtLock !== null && flRotEnd !== null ? Number((flRotEnd - flRotAtLock).toFixed(4)) : null,
          frSpinDeltaWhileLocked:
            frRotAtLock !== null && frRotEnd !== null ? Number((frRotEnd - frRotAtLock).toFixed(4)) : null,
          weatherFx: sceneManager.weatherFx?.getDebugStats?.() || null,
        };
      },
      inspectSmoke: () => {
        const carId = roomManager.getLocalCarId();
        const car = worldState.getCar(carId);
        const fx = sceneManager.weatherFx;
        const pool = fx?._smokePool;
        const cam = sceneManager.camera;
        const sinH = Math.sin(car?.heading || 0);
        const cosH = Math.cos(car?.heading || 0);
        const leftX = cosH;
        const leftZ = -sinH;
        const sampleParticles = [];
        if (pool && car) {
          for (let i = 0; i < pool.particles.length && sampleParticles.length < 8; i++) {
            const p = pool.particles[i];
            if (!p.active) continue;
            const dx = p.x - car.x;
            const dy = p.y - (car.y || 0);
            const dz = p.z - car.z;
            const localX = dx * leftX + dz * leftZ;
            const localZ = dx * sinH + dz * cosH;
            sampleParticles.push({
              age: Number(p.age.toFixed(3)),
              maxLife: Number(p.maxLife.toFixed(2)),
              localX: Number(localX.toFixed(2)),
              localY: Number(dy.toFixed(2)),
              localZ: Number(localZ.toFixed(2)),
              peakAlpha: Number(p.peakAlpha.toFixed(2)),
              startSize: Number(p.startSize.toFixed(2)),
            });
          }
        }
        return {
          groupVisible: Boolean(fx?.group?.visible),
          smokeMeshVisible: Boolean(pool?.mesh?.visible),
          instanceCount: pool?.geo?.instanceCount ?? -1,
          activeCount: pool?.activeCount ?? -1,
          inScene: Boolean(fx?.group?.parent),
          camPos: cam
            ? [
                Number(cam.position.x.toFixed(2)),
                Number(cam.position.y.toFixed(2)),
                Number(cam.position.z.toFixed(2)),
              ]
            : null,
          carPos: car
            ? [
                Number(car.x.toFixed(2)),
                Number((car.y || 0).toFixed(2)),
                Number(car.z.toFixed(2)),
              ]
            : null,
          sampleParticles,
        };
      },
      renderOnce: () => {
        const carId = roomManager.getLocalCarId();
        sceneManager.render(worldState, carId);
      },
      teleportToSample: (sampleIdx = 0, lateralOffset = 0, cameraMode = null) => {
        const carId = roomManager.getLocalCarId();
        const car = worldState.getCar(carId);
        const ts = worldState.trackSurface;
        const samples = ts?.samples || [];
        if (!car || samples.length === 0) return null;
        gameLoop.stop();
        const idx = ((Math.round(sampleIdx) % samples.length) + samples.length) % samples.length;
        const s = samples[idx];
        car.x = s.x + s.nx * lateralOffset;
        car.y = s.y ?? 0;
        car.z = s.z + s.nz * lateralOffset;
        car.prevX = car.x;
        car.prevY = car.y;
        car.prevZ = car.z;
        car.heading = Math.atan2(s.tx, s.tz);
        car.prevHeading = car.heading;
        car.trackSampleIndex = idx;
        car.forwardSpeed = 0;
        car.speed = 0;
        car.vx = 0;
        car.vz = 0;
        car.pitState = 'ON_TRACK';
        car.pitControlsLocked = false;
        if (cameraMode) {
          const mode = sceneManager.setCameraMode(cameraMode);
          hudOverlay.setCameraMode(mode);
        }
        sceneManager.render(worldState, carId);
        hudOverlay.render(worldState, carId);
        return { idx, x: car.x, y: car.y, z: car.z, heading: car.heading, sampleCount: samples.length };
      },
      getState: () => {
        const carId = roomManager.getLocalCarId();
        const car = worldState.getCar(carId);
        const mesh = sceneManager.carMeshes.get(carId);
        return {
          fps: window.__F1_DEBUG__.fps,
          cameraMode: sceneManager.getCameraMode(),
          teamId: car?.teamId || null,
          speedKmh: car ? Number(((car.forwardSpeed || 0) * 3.6).toFixed(1)) : 0,
          anchors: mesh?.getCameraAnchors?.() || null,
          livery: mesh?.getLiveryMetadata?.() || null,
          weatherFx: sceneManager.weatherFx?.getDebugStats?.() || null,
        };
      },
      setGraphicsQuality: (qualityId) => {
        const applied = sceneManager.setGraphicsQuality(qualityId);
        const carId = roomManager.getLocalCarId();
        sceneManager.render(worldState, carId);
        return {
          requested: qualityId,
          applied,
          rendererBackend: 'webgl2',
          pixelRatio: Number((sceneManager.renderer?.getPixelRatio?.() || 1).toFixed(3)),
          drawingBuffer: [sceneManager.canvas?.width ?? 0, sceneManager.canvas?.height ?? 0],
          postProcessing: Boolean(sceneManager._lastUsedPostProcessing),
          aoEnabled: Boolean(sceneManager._screenAoPass?.enabled),
          smaaActive: Boolean(sceneManager._smaaEffect),
          shadowMapSize: sceneManager.sunLight?.shadow?.mapSize?.x ?? 0,
          shadowFar: sceneManager.sunLight?.shadow?.camera?.far ?? 0,
        };
      },
      setWeather: (weatherId = 'dry') => {
        worldState.weather = weatherId;
        if (worldState.sessionConfig) {
          worldState.sessionConfig.weather = weatherId;
        }
        sceneManager._currentWeather = null;
        const carId = roomManager.getLocalCarId();
        sceneManager.render(worldState, carId);
        return { weather: worldState.weather, isRain: Boolean(sceneManager._isRainActive) };
      },
      setSkyPreset: (skyPresetId = 'auto') => {
        worldState.skyPresetId = skyPresetId === 'auto' ? null : skyPresetId;
        if (worldState.sessionConfig) {
          worldState.sessionConfig.skyPresetId = skyPresetId;
        }
        const preset = sceneManager.setSkyPreset(skyPresetId);
        const carId = roomManager.getLocalCarId();
        sceneManager.render(worldState, carId);
        return { requested: skyPresetId, presetId: preset?.id || null };
      },
      teleportToPit: (frac = 0.5, cameraMode = 'chase') => {
        const carId = roomManager.getLocalCarId();
        const car = worldState.getCar(carId);
        const pitSamples = worldState.trackSurface?.pitLane?.samples || [];
        if (!car || pitSamples.length === 0) return null;
        gameLoop.stop();
        const clamped = Math.max(0, Math.min(1, Number(frac) || 0));
        const idx = Math.min(pitSamples.length - 1, Math.round(clamped * (pitSamples.length - 1)));
        const ps = pitSamples[idx];
        car.x = ps.x;
        car.y = ps.y ?? 0;
        car.z = ps.z;
        car.prevX = car.x;
        car.prevY = car.y;
        car.prevZ = car.z;
        car.heading = Math.atan2(ps.tx, ps.tz);
        car.prevHeading = car.heading;
        car.trackSampleIndex = ps.trackSampleIndex ?? 0;
        car.forwardSpeed = 0;
        car.speed = 0;
        car.vx = 0;
        car.vz = 0;
        car.pitState = 'IN_PIT';
        car.pitControlsLocked = false;
        if (cameraMode) {
          const mode = sceneManager.setCameraMode(cameraMode);
          hudOverlay.setCameraMode(mode);
        }
        sceneManager.render(worldState, carId);
        hudOverlay.render(worldState, carId);
        return {
          idx,
          totalPitSamples: pitSamples.length,
          zone: ps.zone,
          inTunnel: Boolean(ps.inTunnel),
          tunnelDepth: ps.tunnelDepth || 0,
          x: car.x,
          y: car.y,
          z: car.z,
        };
      },
      lookAtPoint: (camPos, targetPos, fov = 58) => {
        gameLoop.stop();
        const cam = sceneManager.camera;
        if (!cam || !Array.isArray(camPos) || !Array.isArray(targetPos)) return null;
        cam.position.set(camPos[0], camPos[1], camPos[2]);
        cam.lookAt(targetPos[0], targetPos[1], targetPos[2]);
        if (fov && cam.fov !== fov) {
          cam.fov = fov;
          cam.updateProjectionMatrix();
        }
        cam.updateMatrixWorld(true);
        sceneManager.trackGroup?.userData?.updatePropsVisibility?.(targetPos[0], targetPos[2]);
        const carId = roomManager.getLocalCarId();
        const activeCar = worldState.getCar(carId);
        const pitArchState = sceneManager.trackGroup?.userData?.updatePitArchitecture?.(1 / 60, {
          worldState,
          activeCar,
          camera: cam,
          isNight: sceneManager._isNightActive,
        });
        sceneManager._updateTunnelExposure?.(pitArchState?.tunnelFactor ?? 0, 1 / 60);
        sceneManager._renderFrame(cam, true, 'track', 1 / 60);
        return {
          camPos: cam.position.toArray(),
          targetPos,
          tunnelFactor: pitArchState?.tunnelFactor ?? 0,
        };
      },
      getSceneAudit: () => {
        const carId = roomManager.getLocalCarId();
        const car = worldState.getCar(carId);
        const rodinLandmarks = [];
        let pitTunnelGroupCount = 0;
        sceneManager.trackGroup?.traverse?.((obj) => {
          if (obj.userData?.rodinLandmarkId) {
            rodinLandmarks.push({
              id: obj.userData.rodinLandmarkId,
              name: obj.name,
              glbActive: Boolean(obj.userData.rodinGlbActive),
              pos: obj.position.toArray().map((v) => Number(v.toFixed(2))),
              rotY: Number(obj.rotation.y.toFixed(3)),
            });
          }
          if (obj.name && obj.name.toLowerCase().includes('tunnel')) {
            pitTunnelGroupCount++;
          }
        });
        const info = sceneManager.renderer?.info?.render;
        return {
          trackId: getActiveTrack?.()?.id || sceneManager.trackData?.id || null,
          isGarageMode: Boolean(sceneManager.isGarageMode),
          graphicsQuality: sceneManager.getGraphicsQuality?.() || null,
          rendererBackend: 'webgl2',
          pixelRatio: Number((sceneManager.renderer?.getPixelRatio?.() || 1).toFixed(3)),
          drawingBuffer: [sceneManager.canvas?.width ?? 0, sceneManager.canvas?.height ?? 0],
          postProcessing: Boolean(sceneManager._lastUsedPostProcessing),
          aoEnabled: Boolean(sceneManager._screenAoPass?.enabled),
          smaaActive: Boolean(sceneManager._smaaEffect),
          shadowMapSize: sceneManager.sunLight?.shadow?.mapSize?.x ?? 0,
          shadowFar: sceneManager.sunLight?.shadow?.camera?.far ?? 0,
          isNight: Boolean(sceneManager._isNightActive),
          isRain: Boolean(sceneManager._isRainActive),
          skyPresetId: sceneManager._activeSkyPreset?.id || null,
          drawCalls: info?.calls ?? 0,
          triangles: info?.triangles ?? 0,
          rodinLandmarks,
          pitTunnelGroupCount,
          pitArchitectureMeta: sceneManager.trackGroup?.userData?.pitArchitectureMeta || null,
          pitSampleCount: worldState.trackSurface?.pitLane?.samples?.length ?? 0,
          trackSampleCount: worldState.trackSurface?.sampleCount ?? 0,
          carPos: car ? [Number(car.x.toFixed(2)), Number((car.y || 0).toFixed(2)), Number(car.z.toFixed(2))] : null,
        };
      },
      openMenuTab: (tabId = 'home') => {
        if (!menuManager?.isOpen) menuManager?.open?.();
        menuManager?.setActiveTab?.(tabId);
        return { isOpen: Boolean(menuManager?.isOpen), activeTab: menuManager?.activeTab || null };
      },
      setHudVisible: (visible = true) => {
        if (typeof document === 'undefined') return { visible: Boolean(visible) };
        const show = Boolean(visible);
        if (!show) {
          if (!savedHudStyles) {
            savedHudStyles = [];
            for (const el of Array.from(document.body.children)) {
              const tag = el.tagName;
              if (
                el === sceneManager?.canvas ||
                el.id === 'f1-perf-badge' ||
                tag === 'SCRIPT' ||
                tag === 'STYLE' ||
                tag === 'LINK'
              ) {
                continue;
              }
              savedHudStyles.push([
                el,
                el.style.getPropertyValue('display'),
                el.style.getPropertyPriority('display'),
              ]);
              el.style.setProperty('display', 'none', 'important');
            }
          } else {
            for (const [el] of savedHudStyles) {
              el.style.setProperty('display', 'none', 'important');
            }
          }
        } else if (savedHudStyles) {
          for (const [el, prevVal, prevPrio] of savedHudStyles) {
            if (prevVal) {
              el.style.setProperty('display', prevVal, prevPrio || '');
            } else {
              el.style.removeProperty('display');
            }
          }
          savedHudStyles = null;
        }
        return { visible: show };
      },
      waitForTrackAssetsReady: async (timeoutMs = 7000) => {
        const trackId = getActiveTrack?.()?.id || sceneManager.trackData?.id || null;
        const startMs = performance.now();
        if (trackId) {
          await Promise.race([
            loadRealEnvironmentData(trackId),
            new Promise((r) => setTimeout(r, Math.min(3500, timeoutMs))),
          ]);
        }
        let lastCount = -1;
        let stableMs = 0;
        let lastCheck = performance.now();
        while (performance.now() - startMs < timeoutMs) {
          await new Promise((r) => requestAnimationFrame(r));
          const now = performance.now();
          const curCount = countTrackTreeNodes(sceneManager.trackGroup);
          if (curCount === lastCount) {
            stableMs += now - lastCheck;
          } else {
            lastCount = curCount;
            stableMs = 0;
          }
          lastCheck = now;
          if (stableMs >= 420 && now - startMs >= 650) {
            break;
          }
        }
        let rodinGlbActiveCount = 0;
        sceneManager.trackGroup?.traverse?.((obj) => {
          if (obj.userData?.rodinGlbActive) rodinGlbActiveCount += 1;
        });
        const carId = roomManager.getLocalCarId();
        sceneManager.render(worldState, carId);
        return {
          ready: true,
          trackId,
          elapsedMs: Math.round(performance.now() - startMs),
          nodeCount: countTrackTreeNodes(sceneManager.trackGroup),
          rodinGlbActiveCount,
        };
      },
      getTrackMappingPlan: () => {
        const ts = worldState.trackSurface;
        const samples = ts?.samples || [];
        if (samples.length === 0) return null;
        const pitSamples = ts?.pitLane?.samples || [];
        const allPts = pitSamples.length > 0 ? [...samples, ...pitSamples] : samples;
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const p of allPts) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.z < minZ) minZ = p.z;
          if (p.z > maxZ) maxZ = p.z;
          const py = p.y ?? 0;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
        const width = Math.max(100, maxX - minX);
        const depth = Math.max(100, maxZ - minZ);
        const aspect = Math.max(0.5, sceneManager.camera?.aspect || 16 / 10);
        const overviewSpan = Math.max(depth * 1.28, (width / aspect) * 1.28);
        const bounds = {
          minX: Number(minX.toFixed(1)),
          maxX: Number(maxX.toFixed(1)),
          minZ: Number(minZ.toFixed(1)),
          maxZ: Number(maxZ.toFixed(1)),
          minY: Number(minY.toFixed(1)),
          maxY: Number(maxY.toFixed(1)),
          width: Number(width.toFixed(1)),
          depth: Number(depth.toFixed(1)),
          centerX: Number(((minX + maxX) * 0.5).toFixed(1)),
          centerZ: Number(((minZ + maxZ) * 0.5).toFixed(1)),
          centerY: Number(((minY + maxY) * 0.5).toFixed(1)),
        };

        const computeWindowTile = (id, label, pts, minSpan = 260, maxSpan = 420) => {
          if (!pts || pts.length === 0) return null;
          let tMinX = Infinity;
          let tMaxX = -Infinity;
          let tMinZ = Infinity;
          let tMaxZ = -Infinity;
          let ySum = 0;
          for (const p of pts) {
            if (p.x < tMinX) tMinX = p.x;
            if (p.x > tMaxX) tMaxX = p.x;
            if (p.z < tMinZ) tMinZ = p.z;
            if (p.z > tMaxZ) tMaxZ = p.z;
            ySum += p.y ?? 0;
          }
          const span = Math.max(
            minSpan,
            Math.min(maxSpan, Math.max(tMaxZ - tMinZ, (tMaxX - tMinX) / aspect) * 1.32)
          );
          return {
            id,
            label,
            centerX: Number(((tMinX + tMaxX) * 0.5).toFixed(1)),
            centerZ: Number(((tMinZ + tMaxZ) * 0.5).toFixed(1)),
            centerY: Number((ySum / pts.length).toFixed(1)),
            spanMeters: Number(span.toFixed(1)),
          };
        };

        const startIdx = ts.startIdx ?? 0;
        const n = samples.length;
        const sampleAtFrac = (frac) => {
          const offset = Math.round(((frac % 1) + 1) % 1 * n);
          return (startIdx + offset) % n;
        };
        const collectWindow = (centerIdx, radiusCount) => {
          const out = [];
          for (let k = -radiusCount; k <= radiusCount; k++) {
            out.push(samples[(((centerIdx + k) % n) + n) % n]);
          }
          return out;
        };

        // Trova l'indice a massima curvatura all'interno di un intervallo di frazione giro [fStart, fEnd]
        const findPeakCurvatureIdx = (fStart, fEnd) => {
          const stepStart = Math.max(1, Math.round(fStart * n));
          const stepEnd = Math.min(n - 2, Math.round(fEnd * n));
          let bestIdx = sampleAtFrac((fStart + fEnd) * 0.5);
          let bestScore = -1;
          for (let offset = stepStart; offset <= stepEnd; offset++) {
            const idx = (startIdx + offset) % n;
            const prev = samples[(idx - 3 + n) % n];
            const next = samples[(idx + 3) % n];
            const dot = Math.max(-1, Math.min(1, prev.tx * next.tx + prev.tz * next.tz));
            const turnAngle = Math.acos(dot);
            if (turnAngle > bestScore) {
              bestScore = turnAngle;
              bestIdx = idx;
            }
          }
          return bestIdx;
        };

        const splits = normalizeSectorSplits(ts.sectorSplits);
        const s1End = splits[0];
        const s2End = splits[1];

        const sfPts = pitSamples.length > 0 ? [...pitSamples, ...collectWindow(startIdx, 18)] : collectWindow(startIdx, 30);
        const s1CenterIdx = findPeakCurvatureIdx(0.04, Math.max(0.08, s1End - 0.03));
        const s2CenterIdx = findPeakCurvatureIdx(s1End + 0.03, Math.max(s1End + 0.08, s2End - 0.03));
        const s3CenterIdx = findPeakCurvatureIdx(s2End + 0.03, 0.96);

        // Tile 05 speciale: sottopasso/tunnel/overpass, massimo dislivello o area opposta non ancora coperta
        let specialPts = null;
        let specialLabel = 'Area Speciale / Dettagli';
        const tunnelPitPts = pitSamples.filter((p) => p.inTunnel || p.zone === 'exit');
        if (ts.overpass && Array.isArray(ts.overpass.segments) && ts.overpass.segments.length > 0) {
          const seg = ts.overpass.segments[0];
          const midIdx = seg.midIndex ?? sampleAtFrac(0.5);
          specialPts = collectWindow(midIdx, 22);
          specialLabel = 'Overpass / Ponte';
        } else if (tunnelPitPts.length > 0 && tunnelPitPts.some((p) => p.inTunnel)) {
          specialPts = tunnelPitPts.filter((p) => p.inTunnel);
          specialLabel = 'Pit Exit Tunnel / Underpass';
        } else {
          // Cerca il punto più distante dai centri già scelti per garantire massima copertura della mappa
          const existingCenters = [
            computeWindowTile('01', '', sfPts),
            computeWindowTile('02', '', collectWindow(s1CenterIdx, 20)),
            computeWindowTile('03', '', collectWindow(s2CenterIdx, 20)),
            computeWindowTile('04', '', collectWindow(s3CenterIdx, 20)),
          ].filter(Boolean);
          let bestIdx = sampleAtFrac(0.5);
          let bestMinDist = -1;
          for (let i = 0; i < n; i++) {
            const p = samples[i];
            let minD = Infinity;
            for (const c of existingCenters) {
              const d = Math.hypot(p.x - c.centerX, p.z - c.centerZ);
              if (d < minD) minD = d;
            }
            if (minD > bestMinDist) {
              bestMinDist = minD;
              bestIdx = i;
            }
          }
          specialPts = collectWindow(bestIdx, 22);
          specialLabel = 'Settore Remoto / Tornante';
        }

        const tiles = [
          computeWindowTile('01_pit_sf', 'Start/Finish & Pit Lane', sfPts, 240, 440),
          computeWindowTile('02_s1', 'Settore 1 (Curva chiave)', collectWindow(s1CenterIdx, 22), 260, 360),
          computeWindowTile('03_s2', 'Settore 2 (Complesso centrale)', collectWindow(s2CenterIdx, 22), 260, 360),
          computeWindowTile('04_s3', 'Settore 3 (Ultime curve)', collectWindow(s3CenterIdx, 22), 260, 360),
          computeWindowTile('05_special', specialLabel, specialPts, 240, 380),
        ].filter(Boolean);

        return {
          trackId: getActiveTrack?.()?.id || sceneManager.trackData?.id || null,
          trackName: getActiveTrack?.()?.name || sceneManager.trackData?.name || null,
          bounds,
          overviewSpan: Number(overviewSpan.toFixed(1)),
          sectorSplits: splits,
          tiles,
        };
      },
      setSatelliteView: ({
        centerX = 0,
        centerZ = 0,
        spanMeters = 800,
        centerY = 0,
        fov = 32,
        disableFog = true,
        forceAllProps = true,
        hideCars = false,
      } = {}) => {
        gameLoop.stop();
        const cam = sceneManager.camera;
        if (!cam) return null;
        if (!savedSatelliteState) {
          savedSatelliteState = {
            near: cam.near,
            far: cam.far,
            fov: cam.fov,
            up: cam.up.toArray(),
            pos: cam.position.toArray(),
            quat: cam.quaternion.toArray(),
            fog: sceneManager.scene?.fog ?? null,
            hiddenCars: [],
          };
        }
        const halfVertRad = ((fov || 32) * Math.PI) / 360;
        const height = Math.max(40, (Math.max(60, spanMeters) * 0.5) / Math.tan(halfVertRad));
        cam.fov = fov;
        cam.near = Math.max(1.5, height * 0.04);
        cam.far = Math.max(18000, height * 3.5);
        cam.updateProjectionMatrix();
        cam.up.set(0, 0, -1);
        cam.position.set(centerX, centerY + height, centerZ);
        cam.lookAt(centerX, centerY, centerZ);
        cam.updateMatrixWorld(true);

        if (disableFog && sceneManager.scene) {
          sceneManager.scene.fog = null;
        } else if (!disableFog && sceneManager.scene && savedSatelliteState.fog) {
          sceneManager.scene.fog = savedSatelliteState.fog;
        }

        if (hideCars && savedSatelliteState.hiddenCars.length === 0) {
          for (const [, carMesh] of sceneManager.carMeshes) {
            if (carMesh?.root && carMesh.root.visible) {
              carMesh.root.visible = false;
              savedSatelliteState.hiddenCars.push(carMesh.root);
            }
          }
        }

        sceneManager.trackGroup?.userData?.updatePropsVisibility?.(centerX, centerZ, Boolean(forceAllProps));
        sceneManager.trackGroup?.userData?.updateWater?.(1 / 60);
        const carId = roomManager.getLocalCarId();
        const activeCar = worldState.getCar(carId);
        sceneManager.trackGroup?.userData?.updatePitArchitecture?.(1 / 60, {
          worldState,
          activeCar,
          camera: cam,
          isNight: sceneManager._isNightActive,
        });
        sceneManager._resetTunnelExposure?.();
        if (sceneManager._isNightActive) {
          sceneManager.nightSky?.update(cam, sceneManager._nightElapsedSec);
        } else {
          sceneManager.daySkyDome?.update(cam);
        }
        sceneManager._syncSunShadowProfile?.({
          isOverview: true,
          isNight: sceneManager._isNightActive,
          isRain: sceneManager._isRainActive,
        });
        sceneManager._renderFrame(cam, true, 'track', 1 / 60);
        return {
          centerX,
          centerZ,
          centerY,
          height: Number(height.toFixed(1)),
          spanMeters,
          fov,
          far: cam.far,
          drawCalls: sceneManager.renderer?.info?.render?.calls ?? 0,
          triangles: sceneManager.renderer?.info?.render?.triangles ?? 0,
        };
      },
      exitSatelliteView: () => {
        const cam = sceneManager.camera;
        if (savedSatelliteState && cam) {
          cam.near = savedSatelliteState.near ?? 0.035;
          cam.far = savedSatelliteState.far;
          cam.fov = savedSatelliteState.fov;
          cam.up.fromArray(savedSatelliteState.up);
          cam.position.fromArray(savedSatelliteState.pos);
          cam.quaternion.fromArray(savedSatelliteState.quat);
          cam.updateProjectionMatrix();
          cam.updateMatrixWorld(true);
          if (sceneManager.scene) {
            sceneManager.scene.fog = savedSatelliteState.fog;
          }
          for (const root of savedSatelliteState.hiddenCars) {
            root.visible = true;
          }
          savedSatelliteState = null;
        }
        const carId = roomManager.getLocalCarId();
        const car = worldState.getCar(carId);
        if (car) {
          sceneManager.trackGroup?.userData?.updatePropsVisibility?.(car.x, car.z, false);
        }
        sceneManager.render(worldState, carId);
        return { restored: true };
      },
      runTrackRuntimeProbe: () => {
        const carId = roomManager.getLocalCarId();
        const car = worldState.getCar(carId);
        const ts = worldState.trackSurface;
        if (!car || !ts) return { ok: false, reason: 'missing_car_or_track_surface' };
        const q0 = queryTrackSurface(ts, car.x, car.z, car.trackSampleIndex, car.y);
        const inPitAtSpawn = isInsidePitFootprint(ts, car.x, car.z, car.y);
        const splits = normalizeSectorSplits(ts.sectorSplits);
        const snapshot = {
          x: car.x,
          y: car.y,
          z: car.z,
          prevX: car.prevX,
          prevY: car.prevY,
          prevZ: car.prevZ,
          heading: car.heading,
          prevHeading: car.prevHeading,
          vx: car.vx,
          vz: car.vz,
          speed: car.speed,
          forwardSpeed: car.forwardSpeed,
          lateralSpeed: car.lateralSpeed,
          yawRate: car.yawRate,
          steerAngle: car.steerAngle,
          trackSampleIndex: car.trackSampleIndex,
          pitState: car.pitState,
          pitLimiterActive: car.pitLimiterActive,
          pitControlsLocked: car.pitControlsLocked,
        };
        const savedTiming = car.timing ? JSON.parse(JSON.stringify(car.timing)) : null;
        const input = { forward: true, backward: false, left: false, right: false };
        let nanFound = false;
        let maxHeightDiff = Math.abs((car.y ?? 0) - (q0?.elevation ?? 0));
        for (let i = 0; i < 18; i++) {
          worldState.step({ [carId]: input }, 1 / 60, carId);
          if (!Number.isFinite(car.x) || !Number.isFinite(car.y) || !Number.isFinite(car.z)) {
            nanFound = true;
            break;
          }
          const qt = queryTrackSurface(ts, car.x, car.z, car.trackSampleIndex, car.y);
          const diff = Math.abs((car.y ?? 0) - (qt?.elevation ?? 0));
          if (diff > maxHeightDiff) maxHeightDiff = diff;
        }
        const postStepSpeedKmh = Number(((car.forwardSpeed || 0) * 3.6).toFixed(1));
        const postStepPitState = car.pitState;
        const postStepInPit = isInsidePitFootprint(ts, car.x, car.z, car.y);
        Object.assign(car, snapshot);
        if (savedTiming) {
          car.timing = savedTiming;
        }
        sceneManager.render(worldState, carId);
        const info = sceneManager.renderer?.info?.render;
        return {
          ok: !nanFound && q0 !== null && !inPitAtSpawn && postStepSpeedKmh > 3 && !postStepInPit,
          trackId: getActiveTrack?.()?.id || sceneManager.trackData?.id || null,
          spawnPos: [Number(snapshot.x.toFixed(2)), Number((snapshot.y || 0).toFixed(2)), Number(snapshot.z.toFixed(2))],
          spawnPitState: snapshot.pitState,
          inPitAtSpawn,
          postStepInPit,
          postStepPitState,
          postStepSpeedKmh,
          nanFound,
          maxHeightDiff: Number(maxHeightDiff.toFixed(3)),
          sectorSplits: splits,
          sectorsValid: splits[0] > 0.05 && splits[1] > splits[0] + 0.05 && splits[1] < 0.95,
          trackSampleCount: ts.sampleCount,
          pitSampleCount: ts.pitLane?.samples?.length ?? 0,
          drawCalls: info?.calls ?? 0,
          triangles: info?.triangles ?? 0,
        };
      },
    };

    // DEV-ONLY Track Inspector Drone (tree-shaken in produzione: `import.meta.env.DEV === false`)
    let dronePromise = null;
    const getDrone = () => {
      if (!dronePromise) {
        dronePromise = import('../dev/TrackInspectorDrone.js').then(({ createTrackInspectorDrone }) =>
          createTrackInspectorDrone({
            worldState,
            sceneManager,
            roomManager,
            menuManager,
            gameLoop,
            startPractice: window.__F1_DEBUG__.startPractice,
            getActiveTrack,
          })
        );
      }
      return dronePromise;
    };
    window.__F1_DEBUG__.startDrone = async (opts = {}) => (await getDrone()).start(opts);
    window.__F1_DEBUG__.setDroneProgress = async (frac = 0, opts = {}) =>
      (await getDrone()).setProgress(frac, opts);
    window.__F1_DEBUG__.stopDrone = async () => (await getDrone()).stop();
    window.__F1_DEBUG__.getDroneState = async () => (await getDrone()).getState();

    // Attiva subito il listener Shift+D (e `?drone=1` opzionale) solo in DEV
    getDrone().then((drone) => {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get('drone') === '1') {
        const trackId = qs.get('droneTrack') || undefined;
        const mode = qs.get('droneMode') || 'follow';
        const progress = qs.has('droneProgress') ? Number(qs.get('droneProgress')) : 0;
        const paused = qs.get('dronePaused') === '1';
        setTimeout(() => {
          drone.start({ trackId, mode, progress, paused });
        }, 350);
      }
    });
  }

  return function sampleFrameMetrics() {
    if (debugTelemetryEnabled && window.__F1_DEBUG__) {
      const now = performance.now();
      if (debugFpsWindowStart === 0) {
        debugFpsWindowStart = now;
      }
      debugFpsFrames += 1;
      const elapsedMs = now - debugFpsWindowStart;
      if (elapsedMs >= 500) {
        window.__F1_DEBUG__.fps = Number(((debugFpsFrames * 1000) / elapsedMs).toFixed(1));
        debugFpsFrames = 0;
        debugFpsWindowStart = now;
      }
      const bt = worldState.botTelemetry;
      if (bt) {
        window.__F1_DEBUG__.botCollisions = bt.botCollisions;
        window.__F1_DEBUG__.botOffTrack = bt.botOffTrack;
        window.__F1_DEBUG__.activeOvertakes = bt.activeOvertakes;
        window.__F1_DEBUG__.avgLateralSpread = bt.avgLateralSpread;
      }
    }

    if (perfLogEnabled) {
      const now = performance.now();
      if (perfLastTs > 0) {
        perfSamples.push(now - perfLastTs);
      }
      perfLastTs = now;
      if (perfWindowStart === 0) {
        perfWindowStart = now;
      }
      const elapsedMs = now - perfWindowStart;
      if (elapsedMs >= 1000 && perfSamples.length > 0) {
        const sorted = [...perfSamples].sort((a, b) => a - b);
        const sum = sorted.reduce((acc, v) => acc + v, 0);
        const avgMs = sum / sorted.length;
        const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
        const maxMs = sorted[sorted.length - 1];
        const fps = (sorted.length * 1000) / elapsedMs;
        const modeTag = menuManager.isOpen
          ? `menu:${menuManager.activeTab}`
          : worldState.sessionConfig?.mode || 'track';
        const infoRender = sceneManager?.renderer?.info?.render;
        const calls = infoRender?.calls ?? 0;
        const tris = infoRender?.triangles ?? 0;
        if (perfBadgeEl) {
          perfBadgeEl.textContent = `${fps.toFixed(0)} FPS | avg ${avgMs.toFixed(1)}ms | p95 ${p95Ms.toFixed(1)}ms`;
        }
        console.info(
          `[F1-PERF] mode=${modeTag} track=${getActiveTrack?.()?.id || 'unknown'} gfxQ=${sceneManager.getGraphicsQuality?.() || sceneManager.getNightQuality()} fps=${fps.toFixed(1)} calls=${calls} tris=${tris} frames=${sorted.length} avg=${avgMs.toFixed(2)}ms p95=${p95Ms.toFixed(2)}ms max=${maxMs.toFixed(2)}ms`
        );
        perfWindowStart = now;
        perfSamples = [];
      }
    }
  };
}

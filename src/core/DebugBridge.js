/**
 * Strumentazione di debug (`window.__F1_DEBUG__` in DEV) e logger telemetria frame (`?perf=1`).
 */
import { F1_2026_DRIVERS, F1_2026_TEAMS } from '../config/f1_2026_data.js';
import { preloadTeamCarModel } from '../cars/CarModel3D.js';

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

  const debugTelemetryEnabled = Boolean(import.meta.env?.DEV) && typeof window !== 'undefined';
  let debugFpsFrames = 0;
  let debugFpsWindowStart = 0;

  if (debugTelemetryEnabled) {
    window.__F1_DEBUG__ = {
      fps: 0,
      botCollisions: 0,
      botOffTrack: 0,
      activeOvertakes: 0,
      avgLateralSpread: 0,
      listTeams: () => Object.keys(F1_2026_TEAMS),
      startPractice: async (teamId = 'mclaren', trackId = 'baku') => {
        const safeTeamId = F1_2026_TEAMS[teamId] ? teamId : 'mclaren';
        const team = F1_2026_TEAMS[safeTeamId];
        const driver = F1_2026_DRIVERS.find((d) => d.teamId === safeTeamId) || F1_2026_DRIVERS[0];
        if (menuManager?.isOpen) {
          menuManager.close({ instant: true });
        }
        startConfiguredSession({
          mode: 'practice',
          trackId,
          playerDriverId: driver.id,
          teamId: safeTeamId,
          weather: 'dry',
          skyPresetId: 'clear_day',
          difficultyId: 'realistic',
          physicsSettings: {
            aerodynamics: true,
            tireDegradation: true,
            wheelLockup: true,
            tractionControlOff: true,
            offTrackPenalties: true,
            rainPhysics: true,
            highSpeedBrakeInstability: true,
            botAiLevel: 100,
          },
          compound: 'M',
        });
        modalManager.syncVisibility('pit-compound-select-modal', false);
        await preloadTeamCarModel(safeTeamId);
        const carId = roomManager.getLocalCarId();
        const car = worldState.getCar(carId);
        if (car && team) {
          car.teamId = safeTeamId;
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
        return { teamId: safeTeamId, driverCode: driver.code, trackId };
      },
      setTeam: async (teamId) => {
        const safeTeamId = F1_2026_TEAMS[teamId] ? teamId : 'ferrari';
        const team = F1_2026_TEAMS[safeTeamId];
        const driver = F1_2026_DRIVERS.find((d) => d.teamId === safeTeamId) || F1_2026_DRIVERS[0];
        await preloadTeamCarModel(safeTeamId);
        const carId = roomManager.getLocalCarId();
        const car = worldState.getCar(carId);
        if (car && team) {
          car.teamId = safeTeamId;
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
        menuManager?.open?.(tabId);
        return { isOpen: Boolean(menuManager?.isOpen), activeTab: menuManager?.activeTab || null };
      },
    };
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

/**
 * DEV-ONLY Track Inspector Drone.
 * Viene importato dinamicamente SOLO quando `import.meta.env.DEV === true`
 * (completamente escluso dal bundle di produzione / GitHub Pages).
 *
 * Controlli in sviluppo:
 * - `Shift + D`: attiva / disattiva il drone sopra la pista attiva
 * - `Spazio`: pausa / riprendi volo
 * - Slider velocità, quota, progresso giro e selettore pista nel pannellino flottante
 * - API: `window.__F1_DEBUG__.startDrone(...)`, `setDroneProgress(frac)`, `stopDrone()`, `getDroneState()`
 */

import { ALL_TRACKS } from '../tracks/calendar2026/index.js';

const PRESETS = {
  follow: { label: 'Follow', heightM: 14, backM: 26, lookAheadM: 48, fov: 62 },
  high: { label: 'Alto', heightM: 48, backM: 44, lookAheadM: 95, fov: 58 },
  low: { label: 'Raso', heightM: 4.8, backM: 12, lookAheadM: 34, fov: 68 },
};

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function sampleAtDistance(trackSurface, distMeters) {
  const samples = trackSurface?.samples;
  const n = samples?.length || 0;
  const totalLen = Math.max(1, Number(trackSurface?.totalLength) || 1);
  if (n < 2) return null;

  const wrapped = ((distMeters % totalLen) + totalLen) % totalLen;
  const fIdx = (wrapped / totalLen) * n;
  const i0 = Math.floor(fIdx) % n;
  const i1 = (i0 + 1) % n;
  const alpha = fIdx - Math.floor(fIdx);

  const a = samples[i0];
  const b = samples[i1];
  const tx = lerp(a.tx, b.tx, alpha);
  const ty = lerp(a.ty ?? 0, b.ty ?? 0, alpha);
  const tz = lerp(a.tz, b.tz, alpha);
  const tLen = Math.hypot(tx, ty, tz) || 1;
  return {
    x: lerp(a.x, b.x, alpha),
    y: lerp(a.y ?? 0, b.y ?? 0, alpha),
    z: lerp(a.z, b.z, alpha),
    tx: tx / tLen,
    ty: ty / tLen,
    tz: tz / tLen,
    nx: lerp(a.nx ?? 0, b.nx ?? 0, alpha),
    nz: lerp(a.nz ?? 0, b.nz ?? 0, alpha),
    dist: wrapped,
    frac: wrapped / totalLen,
    totalLen,
  };
}

export function createTrackInspectorDrone({
  worldState,
  sceneManager,
  roomManager,
  menuManager,
  gameLoop,
  startPractice,
  getActiveTrack,
}) {
  let active = false;
  let paused = false;
  let mode = 'follow';
  let speedMps = 95;
  let heightM = PRESETS.follow.heightM;
  let distMeters = 0;
  let rafId = 0;
  let lastTs = 0;
  let savedHudDisplay = null;
  let savedCamFov = null;
  let panelEl = null;
  let uiRefs = null;

  const setHudHidden = (hide) => {
    window.__F1_DEBUG__?.setHudVisible?.(!hide);
  };

  const renderDroneFrame = () => {
    const ts = worldState.trackSurface;
    const cam = sceneManager?.camera;
    if (!ts || !cam) return null;

    const preset = PRESETS[mode] || PRESETS.follow;
    const cur = sampleAtDistance(ts, distMeters);
    const back = sampleAtDistance(ts, distMeters - preset.backM);
    const ahead = sampleAtDistance(ts, distMeters + preset.lookAheadM);
    if (!cur || !back || !ahead) return null;

    const camX = back.x;
    const camY = Math.max(back.y, cur.y) + heightM;
    const camZ = back.z;
    const lookX = ahead.x;
    const lookY = ahead.y + Math.min(3.0, heightM * 0.14);
    const lookZ = ahead.z;

    cam.position.set(camX, camY, camZ);
    cam.lookAt(lookX, lookY, lookZ);
    if (cam.fov !== preset.fov) {
      cam.fov = preset.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld(true);

    sceneManager.trackGroup?.userData?.updatePropsVisibility?.(cur.x, cur.z);
    const carId = roomManager?.getLocalCarId?.();
    const activeCar = carId ? worldState.getCar(carId) : null;
    sceneManager.trackGroup?.userData?.updatePitArchitecture?.(1 / 60, {
      worldState,
      activeCar,
      camera: cam,
      isNight: sceneManager._isNightActive,
    });
    sceneManager._renderFrame(cam, true, 'track', 1 / 60);

    const slopeBack = sampleAtDistance(ts, distMeters - 10);
    const slopeAhead = sampleAtDistance(ts, distMeters + 10);
    const slopePct =
      slopeBack && slopeAhead ? ((slopeAhead.y - slopeBack.y) / 20) * 100 : 0;
    if (uiRefs) {
      const trackName = getActiveTrack?.()?.name || sceneManager.trackData?.name || 'Track';
      uiRefs.title.textContent = `DEV DRONE • ${trackName}`;
      uiRefs.meta.textContent = `${(cur.frac * 100).toFixed(1)}% • ${Math.round(cur.dist)}/${Math.round(cur.totalLen)} m • Y=${cur.y.toFixed(1)} m • Pendenza ${slopePct.toFixed(1)}%`;
      uiRefs.scrub.value = String(Math.round(cur.frac * 1000));
      uiRefs.speedVal.textContent = `${Math.round(speedMps)} m/s`;
      uiRefs.heightVal.textContent = `${heightM.toFixed(1)} m`;
      uiRefs.pauseBtn.textContent = paused ? '▶ Riprendi' : '⏸ Pausa';
      uiRefs.modeBtns.forEach((b) => {
        const isSel = b.dataset.droneMode === mode;
        b.style.background = isSel ? '#e10600' : 'rgba(255,255,255,0.08)';
        b.style.color = '#f8fafc';
      });
    }

    return {
      active,
      paused,
      mode,
      trackId: getActiveTrack?.()?.id || sceneManager.trackData?.id || null,
      frac: Number(cur.frac.toFixed(4)),
      distMeters: Number(cur.dist.toFixed(1)),
      totalLength: Number(cur.totalLen.toFixed(1)),
      trackPos: [Number(cur.x.toFixed(2)), Number(cur.y.toFixed(2)), Number(cur.z.toFixed(2))],
      camPos: [Number(camX.toFixed(2)), Number(camY.toFixed(2)), Number(camZ.toFixed(2))],
      slopePct: Number(slopePct.toFixed(1)),
      fps: window.__F1_DEBUG__?.fps ?? 0,
    };
  };

  const ensurePanel = () => {
    if (panelEl || typeof document === 'undefined') return;
    panelEl = document.createElement('div');
    panelEl.id = 'f1-dev-drone-panel';
    panelEl.style.cssText = [
      'position:fixed',
      'top:12px',
      'left:12px',
      'z-index:10050',
      'width:330px',
      'padding:10px 12px',
      'border-radius:10px',
      'background:rgba(10,14,22,0.88)',
      'border:1px solid rgba(255,255,255,0.18)',
      'color:#f1f5f9',
      'font:600 12px/1.35 system-ui,-apple-system,sans-serif',
      'backdrop-filter:blur(8px)',
      'box-shadow:0 8px 24px rgba(0,0,0,0.45)',
    ].join(';');

    const trackOpts = ALL_TRACKS.map((t) => {
      const tag = t.trackSeries === 'wec_gt3' ? '[WEC/GT3]' : `[F1 R${String(t.round).padStart(2, '0')}]`;
      return `<option value="${t.id}">${tag} ${t.shortName || t.name}</option>`;
    }).join('');

    panelEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
        <span data-role="title" style="font-weight:800;font-size:12px;color:#fbbf24;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">DEV DRONE</span>
        <button type="button" data-role="close" style="background:#334155;color:#fff;border:0;border-radius:6px;padding:3px 8px;cursor:pointer;font-weight:700;font-size:11px;">Esci (Shift+D)</button>
      </div>
      <div data-role="meta" style="font-family:monospace;font-size:11px;color:#cbd5e1;margin-bottom:8px;">--</div>
      <div style="display:flex;gap:6px;margin-bottom:8px;">
        <button type="button" data-role="pause" style="flex:1;background:#0ea5e9;color:#fff;border:0;border-radius:6px;padding:5px 8px;cursor:pointer;font-weight:700;">⏸ Pausa</button>
        <button type="button" data-drone-mode="follow" style="border:0;border-radius:6px;padding:5px 8px;cursor:pointer;font-weight:700;">Follow</button>
        <button type="button" data-drone-mode="high" style="border:0;border-radius:6px;padding:5px 8px;cursor:pointer;font-weight:700;">Alto</button>
        <button type="button" data-drone-mode="low" style="border:0;border-radius:6px;padding:5px 8px;cursor:pointer;font-weight:700;">Raso</button>
      </div>
      <label style="display:block;font-size:11px;color:#94a3b8;margin-bottom:6px;">
        Posizione giro
        <input data-role="scrub" type="range" min="0" max="1000" value="0" style="width:100%;margin-top:2px;" />
      </label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
        <label style="font-size:11px;color:#94a3b8;">
          Velocità: <strong data-role="speed-val" style="color:#f8fafc;">95 m/s</strong>
          <input data-role="speed" type="range" min="15" max="380" value="95" style="width:100%;" />
        </label>
        <label style="font-size:11px;color:#94a3b8;">
          Quota: <strong data-role="height-val" style="color:#f8fafc;">14.0 m</strong>
          <input data-role="height" type="range" min="3" max="80" step="0.5" value="14" style="width:100%;" />
        </label>
      </div>
      <select data-role="track" style="width:100%;background:#0f172a;color:#f8fafc;border:1px solid rgba(255,255,255,0.2);border-radius:6px;padding:5px 8px;font-size:12px;">
        ${trackOpts}
      </select>
    `;
    document.body.appendChild(panelEl);

    uiRefs = {
      title: panelEl.querySelector('[data-role="title"]'),
      meta: panelEl.querySelector('[data-role="meta"]'),
      pauseBtn: panelEl.querySelector('[data-role="pause"]'),
      closeBtn: panelEl.querySelector('[data-role="close"]'),
      scrub: panelEl.querySelector('[data-role="scrub"]'),
      speed: panelEl.querySelector('[data-role="speed"]'),
      speedVal: panelEl.querySelector('[data-role="speed-val"]'),
      height: panelEl.querySelector('[data-role="height"]'),
      heightVal: panelEl.querySelector('[data-role="height-val"]'),
      trackSelect: panelEl.querySelector('[data-role="track"]'),
      modeBtns: [...panelEl.querySelectorAll('[data-drone-mode]')],
    };

    uiRefs.pauseBtn.addEventListener('click', () => {
      paused = !paused;
      renderDroneFrame();
    });
    uiRefs.closeBtn.addEventListener('click', () => stop());
    uiRefs.scrub.addEventListener('input', () => {
      const totalLen = Math.max(1, worldState.trackSurface?.totalLength || 1);
      distMeters = (Number(uiRefs.scrub.value) / 1000) * totalLen;
      renderDroneFrame();
    });
    uiRefs.speed.addEventListener('input', () => {
      speedMps = Number(uiRefs.speed.value) || 95;
      uiRefs.speedVal.textContent = `${Math.round(speedMps)} m/s`;
    });
    uiRefs.height.addEventListener('input', () => {
      heightM = Number(uiRefs.height.value) || 14;
      renderDroneFrame();
    });
    uiRefs.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.droneMode || 'follow';
        heightM = (PRESETS[mode] || PRESETS.follow).heightM;
        uiRefs.height.value = String(heightM);
        renderDroneFrame();
      });
    });
    uiRefs.trackSelect.addEventListener('change', async () => {
      const nextId = uiRefs.trackSelect.value;
      if (!nextId) return;
      await start({ trackId: nextId, mode, speedMps, heightM, progress: 0 });
    });
  };

  const tick = (ts) => {
    if (!active) return;
    const dt = lastTs > 0 ? Math.min(0.08, (ts - lastTs) / 1000) : 0;
    lastTs = ts;
    if (!paused && worldState.trackSurface) {
      const totalLen = Math.max(1, worldState.trackSurface.totalLength || 1);
      distMeters = (distMeters + speedMps * dt) % totalLen;
    }
    renderDroneFrame();
    rafId = requestAnimationFrame(tick);
  };

  const start = async (opts = {}) => {
    const requestedTrackId = opts.trackId || null;
    if (requestedTrackId && getActiveTrack?.()?.id !== requestedTrackId) {
      await startPractice('ferrari', requestedTrackId);
    } else if (menuManager?.isOpen) {
      await startPractice('ferrari', getActiveTrack?.()?.id || 'imola_wec');
    }

    gameLoop.stop();
    if (savedCamFov === null && sceneManager?.camera) {
      savedCamFov = sceneManager.camera.fov;
    }
    mode = PRESETS[opts.mode] ? opts.mode : mode;
    speedMps = Number.isFinite(opts.speedMps) ? opts.speedMps : speedMps;
    heightM = Number.isFinite(opts.heightM) ? opts.heightM : (PRESETS[mode] || PRESETS.follow).heightM;
    paused = Boolean(opts.paused);

    const totalLen = Math.max(1, worldState.trackSurface?.totalLength || 1);
    distMeters = Number.isFinite(opts.progress)
      ? (((opts.progress % 1) + 1) % 1) * totalLen
      : 0;

    setHudHidden(opts.hideHud !== false);
    ensurePanel();
    if (panelEl) {
      panelEl.style.display = opts.hideOverlay ? 'none' : 'block';
    }
    if (uiRefs) {
      uiRefs.speed.value = String(Math.round(speedMps));
      uiRefs.height.value = String(heightM);
      const activeId = getActiveTrack?.()?.id || sceneManager.trackData?.id;
      if (activeId) uiRefs.trackSelect.value = activeId;
    }

    active = true;
    lastTs = 0;
    if (rafId) cancelAnimationFrame(rafId);
    const snap = renderDroneFrame();
    rafId = requestAnimationFrame(tick);
    return snap;
  };

  const setProgress = (frac = 0, opts = {}) => {
    if (!active) return null;
    if (opts.mode && PRESETS[opts.mode]) {
      mode = opts.mode;
      heightM = Number.isFinite(opts.heightM) ? opts.heightM : PRESETS[mode].heightM;
    } else if (Number.isFinite(opts.heightM)) {
      heightM = opts.heightM;
    }
    if (typeof opts.paused === 'boolean') paused = opts.paused;
    if (panelEl && typeof opts.hideOverlay === 'boolean') {
      panelEl.style.display = opts.hideOverlay ? 'none' : 'block';
    }
    const totalLen = Math.max(1, worldState.trackSurface?.totalLength || 1);
    distMeters = (((Number(frac) || 0) % 1) + 1) * totalLen;
    return renderDroneFrame();
  };

  const stop = () => {
    if (!active) return { active: false };
    active = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (panelEl) panelEl.style.display = 'none';
    setHudHidden(false);
    if (savedCamFov !== null && sceneManager?.camera) {
      sceneManager.camera.fov = savedCamFov;
      sceneManager.camera.updateProjectionMatrix();
      savedCamFov = null;
    }
    if (!menuManager?.isOpen) {
      gameLoop.start();
    }
    return { active: false };
  };

  // Hotkey DEV: Shift+D per attivare/disattivare, Spazio per pausa
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.shiftKey && e.code === 'KeyD') {
        e.preventDefault();
        if (active) stop();
        else start({ mode: 'follow' });
      } else if (active && e.code === 'Space') {
        e.preventDefault();
        paused = !paused;
        renderDroneFrame();
      }
    });
  }

  return {
    start,
    setProgress,
    stop,
    getState: () => ({
      active,
      paused,
      mode,
      speedMps,
      heightM,
      trackId: getActiveTrack?.()?.id || null,
      frac: worldState.trackSurface
        ? Number((distMeters / Math.max(1, worldState.trackSurface.totalLength)).toFixed(4))
        : 0,
    }),
  };
}

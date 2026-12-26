/**
 * Motore di rendering per i nuovi Widget HUD Modulari (8) + Scheda Dati Libera multi-istanza.
 * - Attivo solo quando il layout HUD è 'custom' o durante l'anteprima dell'editor.
 * - Zero `innerHTML` nei tick 60 Hz: cache DOM + dirty-checking per ogni campo.
 * - Include `buildMockHudSnapshot(timeSec)` per mostrare dati live realistici anche dal menu.
 */

import {
  CUSTOM_METRIC_DEFS,
  WIDGET_CATALOG,
  applyWidgetPlacementToElement,
  getEffectiveWidgetVisibility,
} from '../config/customHudConfig.js';
import { SURFACE_PHYSICS } from '../config/constants.js';
import { getVehiclePhysicsProfile } from '../config/vehiclePhysicsProfiles.js';
import { formatDeltaTime, formatLapTime, formatSectorTime } from '../race/TimingSystem.js';
import { formatWindCardinal } from '../physics/WindSystem.js';
import {
  LiveMicroSectorTracker,
  MICRO_SECTOR_COLORS,
} from '../race/MicroSectors.js';

const _liveMicroSectorTracker = new LiveMicroSectorTracker();

const METRIC_DEF_MAP = new Map(CUSTOM_METRIC_DEFS.map((m) => [m.id, m]));

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function getRpmColor(ratio) {
  if (ratio >= 0.90) return '#a855f7';
  if (ratio >= 0.78) return '#ef4444';
  if (ratio >= 0.62) return '#f59e0b';
  return '#22c55e';
}

function getSectorColor(status) {
  if (status === 'purple') return '#c084fc';
  if (status === 'green') return '#4ade80';
  if (status === 'yellow') return '#facc15';
  return '#94a3b8';
}

/**
 * Costruisce uno snapshot unificato dai dati reali del `worldState`/`playerCar`.
 */
export function buildLiveHudSnapshot(worldState, playerCar) {
  if (!playerCar) return null;
  const profile = getVehiclePhysicsProfile(playerCar);
  const vCfg = profile.car;
  const aero = playerCar.aeroTire;
  const speedMs = Math.hypot(playerCar.vx || 0, playerCar.vz || 0);
  const speedKmh = Math.round(speedMs * 3.6);
  const speedMph = Math.round(speedKmh * 0.621371);
  const gearLabel = String(playerCar.gearLabel || 'N');
  const rpm = Math.round(playerCar.rpm || 0);
  const maxRpm = vCfg?.maxRpm || 15000;
  const idleRpm = vCfg?.idleRpm || 4000;
  const rpmRatio = clamp((rpm - idleRpm) / Math.max(1, maxRpm - idleRpm), 0, 1);

  const latG = (playerCar.lastLatAccel || 0) / 9.81;
  const longG = (playerCar.lastLongAccel || 0) / 9.81;
  const throttle = clamp(playerCar.throttleInput || 0, 0, 1);
  const brake = clamp(playerCar.brakeInput || 0, 0, 1);
  const steer = clamp((playerCar.steerAngle || 0) / Math.max(0.05, vCfg?.maxSteerAngle || 0.42), -1, 1);

  const t = playerCar.timing || {};
  const deltaSec = typeof t.liveDelta === 'number' && Number.isFinite(t.liveDelta) ? t.liveDelta : null;
  const deltaSpeedKmh =
    typeof t.liveDeltaSpeedKmh === 'number' && Number.isFinite(t.liveDeltaSpeedKmh)
      ? t.liveDeltaSpeedKmh
      : null;
  const deltaTrend = t.liveDeltaTrend || 'none';
  const deltaSource = t.liveDeltaSource || 'none';
  const deltaStatus = t.liveDeltaStatus || 'waiting';
  const deltaRefLapTime =
    typeof t.liveDeltaRefLapTime === 'number' && Number.isFinite(t.liveDeltaRefLapTime)
      ? t.liveDeltaRefLapTime
      : null;
  const surfaceProps = SURFACE_PHYSICS[playerCar.surface || 'asphalt'] || SURFACE_PHYSICS.asphalt;
  const shortSurface = String(surfaceProps.label || 'ASFALTO').split(' ')[0].toUpperCase();

  const wheelTemps = aero?.wheelTemps || null;
  let tireTempAvg = 0;
  if (wheelTemps) {
    tireTempAvg = Math.round(
      ((wheelTemps.fl ?? 85) + (wheelTemps.fr ?? 85) + (wheelTemps.rl ?? 85) + (wheelTemps.rr ?? 85)) * 0.25
    );
  } else {
    tireTempAvg = Math.round(aero?.tireTempC ?? 85);
  }
  const tireHealthMin = Math.round(clamp(aero?.tireHealth ?? 1, 0, 1) * 100);
  const grainingPct = Math.round(clamp(aero?.graining ?? 0, 0, 1) * 100);
  const blisteringPct = Math.round(clamp(aero?.blistering ?? 0, 0, 1) * 100);

  const wind = worldState?.currentWind || null;
  const windMs = wind?.speedMs ?? 0;
  const windKmh = Math.round(windMs * 3.6);
  const windDirDeg = wind?.directionDeg ?? 0;
  const windCardinal = windMs > 0.2 ? formatWindCardinal(windDirDeg) : 'CALMO';
  const headingDeg = ((playerCar.heading || 0) * 180) / Math.PI;
  const windRelDeg = ((windDirDeg - headingDeg) % 360 + 360) % 360;

  const race = worldState?.raceState || {};
  const totalCars = Object.keys(worldState?.cars || {}).length || 1;
  const currentLap = Math.max(1, (t.completedLaps || 0) + 1);
  const totalLaps = race.totalLaps || null;
  const lapsRemaining = totalLaps ? Math.max(0, totalLaps - (t.completedLaps || 0)) : null;

  const sectors = [0, 1, 2].map((idx) => {
    const val = t.currentLapSectorTimes?.[idx] ?? t.lastLapSectorTimes?.[idx] ?? null;
    const status = t.sectorStatuses?.[idx] || 'none';
    return { time: val, status };
  });

  const microSectors = _liveMicroSectorTracker.update(
    worldState?.trackData || null,
    t.completedLaps || 0,
    playerCar.trackProgress ?? t.lapProgress ?? 0,
    t.currentLapTime ?? 0
  );

  return {
    isMock: false,
    physicsClassId: profile.id,
    classBadge: profile.hud?.badge || 'F1',
    gearCount: vCfg?.gearCount ?? 8,
    speedKmh,
    speedMph,
    gearLabel,
    rpm,
    maxRpm,
    rpmRatio,
    throttle,
    brake,
    steer,
    latG,
    longG,
    downforceKg: Math.round(aero?.downforceKg || 0),
    absActive: Boolean(playerCar.absActive || aero?.absActive),
    tcActive: Boolean(playerCar.tcActive),
    wheelLockup: Boolean(aero?.wheelLockup),
    hasAbs: Boolean(profile.electronics?.defaultAbs),
    hasTc: Boolean(profile.electronics?.defaultTc),
    isF1Modern: profile.id === 'f1_modern',
    surfaceLabel: playerCar.collidingWithBarrier ? 'URTO!' : shortSurface,
    trackLimitsCount: t.trackLimitsCount || 0,
    penaltySeconds: t.penaltySeconds || 0,
    weatherLabel: worldState?.weather === 'rain' ? 'PIOGGIA' : 'ASCIUTTO',
    position: playerCar.racePosition || 1,
    totalCars,
    currentLap,
    totalLaps,
    lapsRemaining,
    currentLapTime: t.currentLapTime ?? 0,
    lastLapTime: t.lastLapTime ?? null,
    bestLapTime: t.bestLapTime ?? null,
    deltaSec,
    deltaSpeedKmh,
    deltaTrend,
    deltaSource,
    deltaStatus,
    deltaRefLapTime,
    sectors,
    microSectors,
    tireTempAvg,
    tireHealthMin,
    grainingPct,
    blisteringPct,
    windKmh,
    windCardinal,
    windRelDeg,
  };
}

/**
 * Snapshot simulato animato per l'anteprima dell'editor quando aperto dal menu principale.
 */
export function buildMockHudSnapshot(timeSec = 0) {
  const wave = Math.sin(timeSec * 0.9);
  const fastWave = Math.sin(timeSec * 2.1);
  const speedKmh = Math.round(228 + wave * 68);
  const speedMph = Math.round(speedKmh * 0.621371);
  const gearNum = clamp(Math.floor((speedKmh - 40) / 42) + 1, 2, 8);
  const rpmRatio = clamp(((speedKmh - 40) % 42) / 42 * 0.45 + 0.52, 0.25, 0.96);
  const rpm = Math.round(4500 + rpmRatio * 10200);
  const braking = wave < -0.55;
  const brake = braking ? clamp((-wave - 0.55) * 2.1, 0, 0.95) : 0;
  const throttle = braking ? 0 : clamp(0.65 + wave * 0.35, 0.1, 1.0);
  const steer = fastWave * 0.48;
  const latG = fastWave * 2.9;
  const longG = braking ? -3.4 : throttle * 1.45;

  return {
    isMock: true,
    physicsClassId: 'f1_modern',
    classBadge: 'F1',
    gearCount: 8,
    speedKmh,
    speedMph,
    gearLabel: String(gearNum),
    rpm,
    maxRpm: 15000,
    rpmRatio,
    throttle,
    brake,
    steer,
    latG,
    longG,
    downforceKg: Math.round(speedKmh * speedKmh * 0.011),
    absActive: braking && Math.sin(timeSec * 9) > 0.2,
    tcActive: !braking && Math.abs(steer) > 0.35,
    wheelLockup: false,
    hasAbs: true,
    hasTc: true,
    isF1Modern: true,
    surfaceLabel: 'ASFALTO',
    trackLimitsCount: 0,
    penaltySeconds: 0,
    weatherLabel: 'ASCIUTTO',
    position: 3,
    totalCars: 22,
    currentLap: 4,
    totalLaps: 10,
    lapsRemaining: 6,
    currentLapTime: 42.18 + (timeSec % 40),
    lastLapTime: 82.416,
    bestLapTime: 81.904,
    deltaSec: -0.342 + Math.sin(timeSec * 0.7) * 0.25,
    deltaSpeedKmh: Math.round(wave * 11),
    deltaTrend: wave > 0.2 ? 'gaining' : wave < -0.2 ? 'losing' : 'steady',
    deltaSource: 'personal',
    deltaStatus: 'active',
    deltaRefLapTime: 81.904,
    sectors: [
      { time: 26.812, status: 'purple' },
      { time: 29.405, status: 'green' },
      { time: 25.687, status: 'yellow' },
    ],
    microSectors: {
      total: 24,
      perSector: [8, 8, 8],
      sectorBounds: [[0, 7], [8, 15], [16, 23]],
      activeIdx: Math.floor((timeSec * 2.2) % 24),
      statuses: Array.from({ length: 24 }, (_, i) => {
        const active = Math.floor((timeSec * 2.2) % 24);
        if (i >= active) return 'pending';
        if (i % 5 === 1) return 'purple';
        if (i % 3 === 0) return 'yellow';
        return 'green';
      }),
    },
    tireTempAvg: 91,
    tireHealthMin: 84,
    grainingPct: 4,
    blisteringPct: 1,
    windKmh: 18,
    windCardinal: 'NO',
    windRelDeg: (42 + timeSec * 8) % 360,
  };
}

function formatMetricValue(metricId, s) {
  switch (metricId) {
    case 'speedKmh': return `${s.speedKmh}`;
    case 'speedMph': return `${s.speedMph}`;
    case 'gear': return s.gearLabel;
    case 'rpm': return s.rpm.toLocaleString('it-IT');
    case 'throttlePct': return `${Math.round(s.throttle * 100)}%`;
    case 'brakePct': return `${Math.round(s.brake * 100)}%`;
    case 'steerPct': return `${Math.round(s.steer * 100)}%`;
    case 'latG': return `${s.latG >= 0 ? '+' : ''}${s.latG.toFixed(1)}G`;
    case 'longG': return `${s.longG >= 0 ? '+' : ''}${s.longG.toFixed(1)}G`;
    case 'downforceKg': return `${s.downforceKg} kg`;
    case 'delta': return s.deltaSec !== null ? formatDeltaTime(s.deltaSec) : '---';
    case 'currentLap': return formatLapTime(s.currentLapTime);
    case 'lastLap': return s.lastLapTime ? formatLapTime(s.lastLapTime) : '--:--.---';
    case 'bestLap': return s.bestLapTime ? formatLapTime(s.bestLapTime) : '--:--.---';
    case 's1': return s.sectors[0]?.time ? formatSectorTime(s.sectors[0].time) : '--.---';
    case 's2': return s.sectors[1]?.time ? formatSectorTime(s.sectors[1].time) : '--.---';
    case 's3': return s.sectors[2]?.time ? formatSectorTime(s.sectors[2].time) : '--.---';
    case 'position': return `P${s.position}/${s.totalCars}`;
    case 'tireTempAvg': return `${s.tireTempAvg}°C`;
    case 'tireHealthMin': return `${s.tireHealthMin}%`;
    case 'grainingPct': return `${s.grainingPct}%`;
    case 'blisteringPct': return `${s.blisteringPct}%`;
    case 'surface': return s.surfaceLabel;
    case 'trackLimits': return `${s.trackLimitsCount}/3`;
    case 'weather': return s.weatherLabel;
    case 'windKmh': return s.windKmh > 0 ? `${s.windKmh} ${s.windCardinal}` : 'CALMO';
    case 'absState': return s.absActive ? 'ATTIVO' : s.hasAbs ? 'OK' : 'OFF';
    case 'tcState': return s.tcActive ? 'ATTIVO' : s.hasTc ? 'OK' : 'OFF';
    case 'physicsClass': return s.classBadge;
    default: return '--';
  }
}

export class CustomHudWidgets {
  constructor(containerEl = null) {
    this.containerEl =
      containerEl || (typeof document !== 'undefined' ? document.getElementById('custom-hud-layer') : null);
    /** @type {Map<string, { root: HTMLElement, type: string, signature: string, refs: object, peakG: number }>} */
    this._instances = new Map();
    this._textCache = new WeakMap();
    this._styleCache = new WeakMap();
  }

  _setText(el, val) {
    if (!el) return;
    if (this._textCache.get(el) !== val) {
      this._textCache.set(el, val);
      el.textContent = val;
    }
  }

  _setDisplay(el, val) {
    if (!el) return;
    const prev = this._styleCache.get(el);
    if (prev !== val) {
      this._styleCache.set(el, val);
      el.style.display = val;
    }
  }

  setVisible(visible) {
    if (!this.containerEl) return;
    this.containerEl.style.display = visible ? 'block' : 'none';
  }

  getWidgetElement(instanceId) {
    return this._instances.get(instanceId)?.root || null;
  }

  getAllElements() {
    const out = new Map();
    for (const [id, entry] of this._instances.entries()) {
      out.set(id, entry.root);
    }
    return out;
  }

  _optionsSignature(wCfg) {
    if (wCfg.type === 'custom_metrics') {
      return `${wCfg.options?.title || ''}|${wCfg.options?.columns || 2}|${wCfg.options?.showLabels !== false}|${(wCfg.options?.metrics || []).join(',')}`;
    }
    return JSON.stringify(wCfg.options || {});
  }

  _buildWidgetNode(wCfg) {
    const root = document.createElement('div');
    root.className = `chw-widget chw-${wCfg.type}`;
    root.dataset.widgetType = wCfg.type;
    root.dataset.widgetInstance = wCfg.instanceId;
    const refs = {};
    const opts = wCfg.options || {};

    if (wCfg.type === 'speed_gear') {
      const badge = document.createElement('div');
      badge.className = 'chw-class-badge';
      refs.badge = badge;

      const rpmBar = document.createElement('div');
      rpmBar.className = 'chw-rpm-leds';
      refs.rpmLeds = [];
      for (let i = 0; i < 12; i++) {
        const led = document.createElement('span');
        led.className = 'chw-rpm-led';
        rpmBar.appendChild(led);
        refs.rpmLeds.push(led);
      }
      refs.rpmBar = rpmBar;

      const main = document.createElement('div');
      main.className = 'chw-sg-main';
      const gearBox = document.createElement('div');
      gearBox.className = 'chw-sg-gear';
      gearBox.textContent = 'N';
      refs.gear = gearBox;

      const speedCol = document.createElement('div');
      speedCol.className = 'chw-sg-speed-col';
      const speedVal = document.createElement('div');
      speedVal.className = 'chw-sg-speed';
      speedVal.textContent = '0';
      const speedSub = document.createElement('div');
      speedSub.className = 'chw-sg-unit';
      speedSub.textContent = 'KM/H';
      speedCol.append(speedVal, speedSub);
      refs.speed = speedVal;
      refs.unit = speedSub;

      main.append(gearBox, speedCol);
      root.append(badge, rpmBar, main);
    } else if (wCfg.type === 'g_force') {
      const title = document.createElement('div');
      title.className = 'chw-title';
      title.textContent = 'G-FORCE';
      const circle = document.createElement('div');
      circle.className = 'chw-g-circle';
      circle.innerHTML =
        '<div class="chw-g-ring chw-g-ring-inner"></div><div class="chw-g-cross-h"></div><div class="chw-g-cross-v"></div>';
      const dot = document.createElement('div');
      dot.className = 'chw-g-dot';
      circle.appendChild(dot);
      refs.dot = dot;
      const meta = document.createElement('div');
      meta.className = 'chw-g-meta';
      const lat = document.createElement('span');
      const lon = document.createElement('span');
      const peak = document.createElement('span');
      peak.className = 'chw-g-peak';
      meta.append(lat, lon, peak);
      refs.meta = meta;
      refs.lat = lat;
      refs.lon = lon;
      refs.peak = peak;
      root.append(title, circle, meta);
    } else if (wCfg.type === 'pedals_live') {
      const orient = opts.orientation === 'horizontal' ? 'is-horizontal' : 'is-vertical';
      root.classList.add(orient);
      const makeBar = (cls, label) => {
        const wrap = document.createElement('div');
        wrap.className = `chw-pedal-col ${cls}`;
        const track = document.createElement('div');
        track.className = 'chw-pedal-track';
        const fill = document.createElement('div');
        fill.className = 'chw-pedal-fill';
        track.appendChild(fill);
        const val = document.createElement('span');
        val.className = 'chw-pedal-val';
        const lbl = document.createElement('span');
        lbl.className = 'chw-pedal-lbl';
        lbl.textContent = label;
        wrap.append(val, track, lbl);
        return { wrap, fill, val };
      };
      refs.brake = makeBar('is-brake', 'FRE');
      refs.throttle = makeBar('is-throttle', 'GAS');
      const steerWrap = document.createElement('div');
      steerWrap.className = 'chw-steer-wrap';
      const steerTrack = document.createElement('div');
      steerTrack.className = 'chw-steer-track';
      const steerDot = document.createElement('div');
      steerDot.className = 'chw-steer-dot';
      steerTrack.appendChild(steerDot);
      const steerLbl = document.createElement('span');
      steerLbl.className = 'chw-pedal-lbl';
      steerLbl.textContent = 'STR';
      steerWrap.append(steerTrack, steerLbl);
      refs.steerWrap = steerWrap;
      refs.steerDot = steerDot;
      const row = document.createElement('div');
      row.className = 'chw-pedals-row';
      row.append(refs.brake.wrap, refs.throttle.wrap);
      root.append(row, steerWrap);
    } else if (wCfg.type === 'lap_delta') {
      const top = document.createElement('div');
      top.className = 'chw-ld-top';
      const cur = document.createElement('div');
      cur.className = 'chw-ld-cur';
      cur.textContent = '0:00.000';
      const deltaWrap = document.createElement('div');
      deltaWrap.className = 'chw-ld-delta-wrap';
      const delta = document.createElement('div');
      delta.className = 'chw-ld-delta';
      delta.textContent = 'N/D';
      const trend = document.createElement('div');
      trend.className = 'chw-ld-trend';
      trend.textContent = '';
      deltaWrap.append(delta, trend);
      top.append(cur, deltaWrap);
      const barWrap = document.createElement('div');
      barWrap.className = 'chw-ld-bar-wrap';
      const barCenter = document.createElement('div');
      barCenter.className = 'chw-ld-bar-center';
      const barFill = document.createElement('div');
      barFill.className = 'chw-ld-bar-fill';
      barWrap.append(barCenter, barFill);
      const sub = document.createElement('div');
      sub.className = 'chw-ld-sub';
      const lastEl = document.createElement('span');
      const bestEl = document.createElement('span');
      sub.append(lastEl, bestEl);
      refs.cur = cur;
      refs.delta = delta;
      refs.trend = trend;
      refs.barWrap = barWrap;
      refs.barFill = barFill;
      refs.last = lastEl;
      refs.best = bestEl;
      root.append(top, barWrap, sub);
    } else if (wCfg.type === 'sectors_strip') {
      root.classList.toggle('is-compact', Boolean(opts.compact));
      refs.cells = [];
      for (let i = 0; i < 3; i++) {
        const cell = document.createElement('div');
        cell.className = 'chw-sec-cell';
        const lbl = document.createElement('span');
        lbl.className = 'chw-sec-lbl';
        lbl.textContent = `S${i + 1}`;
        const val = document.createElement('span');
        val.className = 'chw-sec-val';
        val.textContent = '--.---';
        const msBar = document.createElement('div');
        msBar.className = 'chw-sec-ms-bar';
        cell.append(lbl, val, msBar);
        root.appendChild(cell);
        refs.cells.push({ cell, lbl, val, msBar, msSegs: [] });
      }
    } else if (wCfg.type === 'micro_sectors') {
      const groups = document.createElement('div');
      groups.className = 'chw-ms-groups';
      refs.groups = [];
      for (let sIdx = 0; sIdx < 3; sIdx++) {
        const grp = document.createElement('div');
        grp.className = 'chw-ms-group';
        const lbl = document.createElement('span');
        lbl.className = 'chw-ms-lbl';
        lbl.textContent = `S${sIdx + 1}`;
        const segWrap = document.createElement('div');
        segWrap.className = 'chw-ms-segs';
        grp.append(lbl, segWrap);
        groups.appendChild(grp);
        refs.groups.push({ grp, lbl, segWrap, segs: [] });
      }
      const legend = document.createElement('div');
      legend.className = 'chw-ms-legend';
      legend.innerHTML =
        '<span><i style="background:#a855f7"></i>ASSOLUTO</span>' +
        '<span><i style="background:#22c55e"></i>PB</span>' +
        '<span><i style="background:#facc15"></i>LENTO</span>';
      refs.legend = legend;
      root.append(groups, legend);
    } else if (wCfg.type === 'electronics_status') {
      const makePill = (label, cls) => {
        const el = document.createElement('span');
        el.className = `chw-elec-pill ${cls}`;
        el.textContent = label;
        return el;
      };
      refs.abs = makePill('ABS', 'is-abs');
      refs.tc = makePill('TC', 'is-tc');
      refs.lock = makePill('LOCKUP', 'is-lock');
      refs.df = makePill('0 KG', 'is-df');
      refs.surf = makePill('ASFALTO', 'is-surf');
      refs.tl = makePill('TL 0/3', 'is-tl');
      root.append(refs.abs, refs.tc, refs.lock, refs.df, refs.surf, refs.tl);
    } else if (wCfg.type === 'position_lap') {
      const posWrap = document.createElement('div');
      posWrap.className = 'chw-pl-pos';
      const posVal = document.createElement('span');
      posVal.className = 'chw-pl-pos-val';
      const posTot = document.createElement('span');
      posTot.className = 'chw-pl-pos-tot';
      posWrap.append(posVal, posTot);
      const lapWrap = document.createElement('div');
      lapWrap.className = 'chw-pl-lap';
      const lapVal = document.createElement('span');
      lapVal.className = 'chw-pl-lap-val';
      const lapRem = document.createElement('span');
      lapRem.className = 'chw-pl-lap-rem';
      lapWrap.append(lapVal, lapRem);
      const badge = document.createElement('span');
      badge.className = 'chw-class-badge';
      refs.posVal = posVal;
      refs.posTot = posTot;
      refs.lapVal = lapVal;
      refs.lapRem = lapRem;
      refs.badge = badge;
      root.append(posWrap, lapWrap, badge);
    } else if (wCfg.type === 'wind_compact') {
      const arrowWrap = document.createElement('div');
      arrowWrap.className = 'chw-wind-arrow-wrap';
      const arrow = document.createElement('div');
      arrow.className = 'chw-wind-arrow';
      arrow.textContent = '▲';
      arrowWrap.appendChild(arrow);
      const info = document.createElement('div');
      info.className = 'chw-wind-info';
      const spd = document.createElement('span');
      spd.className = 'chw-wind-spd';
      const dir = document.createElement('span');
      dir.className = 'chw-wind-dir';
      info.append(spd, dir);
      refs.arrowWrap = arrowWrap;
      refs.arrow = arrow;
      refs.spd = spd;
      refs.dir = dir;
      root.append(arrowWrap, info);
    } else if (wCfg.type === 'custom_metrics') {
      const title = document.createElement('div');
      title.className = 'chw-title';
      title.textContent = opts.title || 'DATI LIVE';
      const grid = document.createElement('div');
      grid.className = 'chw-cm-grid';
      const cols = Math.max(1, Math.min(3, Number(opts.columns) || 2));
      grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      refs.cells = [];
      const metrics = Array.isArray(opts.metrics) ? opts.metrics : [];
      for (const mId of metrics) {
        const def = METRIC_DEF_MAP.get(mId);
        if (!def) continue;
        const cell = document.createElement('div');
        cell.className = 'chw-cm-cell';
        const lbl = document.createElement('span');
        lbl.className = 'chw-cm-lbl';
        lbl.textContent = def.short;
        lbl.style.display = opts.showLabels !== false ? '' : 'none';
        const val = document.createElement('span');
        val.className = 'chw-cm-val';
        val.textContent = '--';
        cell.append(lbl, val);
        grid.appendChild(cell);
        refs.cells.push({ id: mId, val });
      }
      root.append(title, grid);
    }

    return {
      root,
      type: wCfg.type,
      signature: this._optionsSignature(wCfg),
      refs,
      peakG: 0,
    };
  }

  /**
   * Sincronizza struttura, posizionamento e valori live dei widget modulari.
   */
  syncAndUpdate(profile, snapshot, { cameraModeId = 'tcam', editorMode = false } = {}) {
    if (!this.containerEl || !profile || !Array.isArray(profile.widgets)) return;

    const wantedIds = new Set();
    for (const wCfg of profile.widgets) {
      const def = WIDGET_CATALOG[wCfg.type];
      if (!def || def.category === 'existing') continue;

      const visible = editorMode
        ? Boolean(wCfg.enabled)
        : getEffectiveWidgetVisibility(wCfg, cameraModeId);
      if (!visible) continue;

      wantedIds.add(wCfg.instanceId);
      let entry = this._instances.get(wCfg.instanceId);
      const sig = this._optionsSignature(wCfg);
      if (!entry || entry.signature !== sig || entry.type !== wCfg.type) {
        if (entry?.root?.parentNode) entry.root.remove();
        entry = this._buildWidgetNode(wCfg);
        this.containerEl.appendChild(entry.root);
        this._instances.set(wCfg.instanceId, entry);
      }

      applyWidgetPlacementToElement(entry.root, wCfg);
      if (editorMode) {
        const matchesCam = getEffectiveWidgetVisibility(wCfg, cameraModeId);
        entry.root.classList.toggle('is-editor-cam-hidden', !matchesCam);
      } else {
        entry.root.classList.remove('is-editor-cam-hidden');
      }

      if (snapshot) {
        this._updateWidgetValues(entry, wCfg, snapshot);
      }
    }

    for (const [id, entry] of this._instances.entries()) {
      if (!wantedIds.has(id)) {
        entry.root?.remove();
        this._instances.delete(id);
      }
    }
  }

  _updateWidgetValues(entry, wCfg, s) {
    const r = entry.refs;
    const opts = wCfg.options || {};

    if (entry.type === 'speed_gear') {
      const showBadge = opts.showClassBadge !== false && !s.isF1Modern;
      this._setDisplay(r.badge, showBadge ? 'inline-flex' : 'none');
      if (showBadge) {
        this._setText(r.badge, s.classBadge);
        r.badge.dataset.classId = s.physicsClassId;
      }
      this._setDisplay(r.gear, opts.showGear !== false ? 'flex' : 'none');
      this._setText(r.gear, s.gearLabel);
      r.gear.classList.toggle('is-reverse', s.gearLabel === 'R');
      const unit = opts.unit || 'kmh';
      if (unit === 'mph') {
        this._setText(r.speed, String(s.speedMph));
        this._setText(r.unit, 'MPH');
      } else if (unit === 'both') {
        this._setText(r.speed, String(s.speedKmh));
        this._setText(r.unit, `KM/H • ${s.speedMph} MPH`);
      } else {
        this._setText(r.speed, String(s.speedKmh));
        this._setText(r.unit, 'KM/H');
      }
      this._setDisplay(r.rpmBar, opts.showRpmBar !== false ? 'flex' : 'none');
      if (opts.showRpmBar !== false) {
        const lit = Math.round(s.rpmRatio * r.rpmLeds.length);
        for (let i = 0; i < r.rpmLeds.length; i++) {
          const on = i < lit;
          const led = r.rpmLeds[i];
          led.style.opacity = on ? '1' : '0.18';
          led.style.background = on ? getRpmColor(i / r.rpmLeds.length) : '#334155';
        }
      }
      const shiftFlash = Boolean(opts.showShiftFlash !== false && s.rpmRatio >= 0.92 && s.gearLabel !== 'N');
      entry.root.classList.toggle('is-shift-flash', shiftFlash);
    } else if (entry.type === 'g_force') {
      const maxG = opts.autoClassScale
        ? s.physicsClassId === 'gt3'
          ? 2.8
          : s.physicsClassId === 'wec_hypercar'
            ? 4.0
            : s.physicsClassId === 'f1_modern'
              ? 5.5
              : 3.5
        : Number(opts.maxG) || 5.0;
      const gTot = Math.hypot(s.latG, s.longG);
      entry.peakG = Math.max(gTot, entry.peakG * 0.996);
      const dx = clamp(s.latG / maxG, -1, 1) * 44;
      const dy = clamp(-s.longG / maxG, -1, 1) * 44;
      r.dot.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}%), calc(-50% + ${dy.toFixed(1)}%))`;
      this._setDisplay(r.meta, opts.showNumeric !== false ? 'flex' : 'none');
      if (opts.showNumeric !== false) {
        this._setText(r.lat, `LAT ${Math.abs(s.latG).toFixed(1)}`);
        this._setText(r.lon, `LON ${Math.abs(s.longG).toFixed(1)}`);
        this._setDisplay(r.peak, opts.showTrail !== false ? '' : 'none');
        this._setText(r.peak, `MAX ${entry.peakG.toFixed(1)}G`);
      }
    } else if (entry.type === 'pedals_live') {
      const horiz = opts.orientation === 'horizontal';
      const showB = opts.showBrake !== false;
      const showT = opts.showThrottle !== false;
      const showS = opts.showSteer !== false;
      const showV = opts.showValues !== false;
      this._setDisplay(r.brake.wrap, showB ? 'flex' : 'none');
      this._setDisplay(r.throttle.wrap, showT ? 'flex' : 'none');
      this._setDisplay(r.steerWrap, showS ? 'flex' : 'none');
      this._setDisplay(r.brake.val, showV ? '' : 'none');
      this._setDisplay(r.throttle.val, showV ? '' : 'none');
      const bPct = Math.round(s.brake * 100);
      const tPct = Math.round(s.throttle * 100);
      if (horiz) {
        r.brake.fill.style.width = `${bPct}%`;
        r.brake.fill.style.height = '100%';
        r.throttle.fill.style.width = `${tPct}%`;
        r.throttle.fill.style.height = '100%';
      } else {
        r.brake.fill.style.height = `${bPct}%`;
        r.brake.fill.style.width = '100%';
        r.throttle.fill.style.height = `${tPct}%`;
        r.throttle.fill.style.width = '100%';
      }
      r.brake.fill.classList.toggle('is-clip', s.absActive);
      r.throttle.fill.classList.toggle('is-clip', s.tcActive);
      this._setText(r.brake.val, `${bPct}`);
      this._setText(r.throttle.val, `${tPct}`);
      r.steerDot.style.left = `${(50 + s.steer * 46).toFixed(1)}%`;
    } else if (entry.type === 'lap_delta') {
      this._setDisplay(r.cur, opts.showCurrent !== false ? '' : 'none');
      this._setText(r.cur, formatLapTime(s.currentLapTime));
      const hasDelta = s.deltaSec !== null && Number.isFinite(s.deltaSec);
      const dStr = hasDelta ? formatDeltaTime(s.deltaSec) : 'N/D';
      this._setText(r.delta, dStr);
      const ahead = (s.deltaSec ?? 0) <= 0;
      r.delta.style.color = !hasDelta ? '#94a3b8' : ahead ? '#4ade80' : '#f87171';

      const showTrend = opts.showSpeedTrend !== false && hasDelta && s.deltaSpeedKmh !== null;
      this._setDisplay(r.trend, showTrend ? '' : 'none');
      if (showTrend) {
        const dv = Math.round(s.deltaSpeedKmh);
        const arrow = s.deltaTrend === 'gaining' ? '▲' : s.deltaTrend === 'losing' ? '▼' : '•';
        const sign = dv > 0 ? '+' : '';
        this._setText(r.trend, `${arrow} ${sign}${dv} km/h`);
        r.trend.style.color =
          s.deltaTrend === 'gaining'
            ? '#4ade80'
            : s.deltaTrend === 'losing'
              ? '#f87171'
              : '#94a3b8';
      }

      this._setDisplay(r.barWrap, opts.showDeltaBar !== false ? 'block' : 'none');
      if (opts.showDeltaBar !== false) {
        if (!hasDelta) {
          r.barFill.style.width = '0%';
          r.barFill.style.left = '50%';
        } else {
          const mag = clamp(Math.abs(s.deltaSec) / 1.5, 0, 1) * 50;
          r.barFill.style.width = `${mag.toFixed(1)}%`;
          r.barFill.style.left = ahead ? `${(50 - mag).toFixed(1)}%` : '50%';
          r.barFill.style.background =
            s.deltaTrend === 'gaining'
              ? '#22c55e'
              : s.deltaTrend === 'losing'
                ? '#ef4444'
                : ahead
                  ? '#22c55e'
                  : '#ef4444';
        }
      }
      this._setDisplay(r.last, opts.showLast !== false ? '' : 'none');
      this._setDisplay(r.best, opts.showBest !== false ? '' : 'none');
      this._setText(r.last, `ULT ${s.lastLapTime ? formatLapTime(s.lastLapTime) : '--:--.---'}`);
      const bestToShow = s.deltaRefLapTime ?? s.bestLapTime;
      const refTag =
        s.deltaSource === 'global'
          ? 'WR'
          : s.deltaSource === 'personal'
            ? 'PB'
            : 'BEST';
      this._setText(r.best, `${refTag} ${bestToShow ? formatLapTime(bestToShow) : '--:--.---'}`);
    } else if (entry.type === 'sectors_strip') {
      const ms = s.microSectors;
      const showMs = opts.showMicroSectors !== false && Boolean(ms);
      for (let i = 0; i < 3; i++) {
        const c = r.cells[i];
        const sec = s.sectors[i];
        this._setDisplay(c.lbl, opts.showLabels !== false ? '' : 'none');
        this._setDisplay(c.val, opts.showTimes !== false ? '' : 'none');
        this._setText(c.val, sec?.time ? formatSectorTime(sec.time) : '--.---');
        c.cell.style.borderBottomColor = getSectorColor(sec?.status);
        c.val.style.color = getSectorColor(sec?.status);
        if (c.msBar) {
          this._setDisplay(c.msBar, showMs ? 'flex' : 'none');
          if (showMs) {
            const [startIdx, endIdx] = ms.sectorBounds[i] || [0, -1];
            const count = Math.max(0, endIdx - startIdx + 1);
            if (c.msSegs.length !== count) {
              c.msBar.innerHTML = '';
              c.msSegs = [];
              for (let k = 0; k < count; k++) {
                const seg = document.createElement('span');
                seg.className = 'chw-sec-ms-seg';
                c.msBar.appendChild(seg);
                c.msSegs.push(seg);
              }
            }
            for (let k = 0; k < count; k++) {
              const gIdx = startIdx + k;
              const st = ms.statuses?.[gIdx] || 'pending';
              const isActive = gIdx === ms.activeIdx;
              const seg = c.msSegs[k];
              seg.style.background = isActive ? '#38bdf8' : (MICRO_SECTOR_COLORS[st] || '#334155');
            }
          }
        }
      }
    } else if (entry.type === 'micro_sectors') {
      const ms = s.microSectors;
      if (ms) {
        this._setDisplay(r.legend, opts.showLegend !== false ? 'flex' : 'none');
        for (let i = 0; i < 3; i++) {
          const g = r.groups[i];
          this._setDisplay(g.lbl, opts.showSectorLabels !== false ? '' : 'none');
          const [startIdx, endIdx] = ms.sectorBounds[i] || [0, -1];
          const count = Math.max(0, endIdx - startIdx + 1);
          if (g.segs.length !== count) {
            g.segWrap.innerHTML = '';
            g.segs = [];
            for (let k = 0; k < count; k++) {
              const seg = document.createElement('span');
              seg.className = 'chw-ms-seg';
              g.segWrap.appendChild(seg);
              g.segs.push(seg);
            }
          }
          for (let k = 0; k < count; k++) {
            const gIdx = startIdx + k;
            const st = ms.statuses?.[gIdx] || 'pending';
            const isActive = gIdx === ms.activeIdx;
            const seg = g.segs[k];
            seg.style.background = isActive ? '#38bdf8' : (MICRO_SECTOR_COLORS[st] || '#334155');
            seg.classList.toggle('is-active', isActive);
          }
        }
      }
    } else if (entry.type === 'electronics_status') {
      this._setDisplay(r.abs, opts.showAbs !== false ? 'inline-flex' : 'none');
      r.abs.classList.toggle('is-active', s.absActive);
      this._setText(r.abs, s.absActive ? 'ABS!' : s.hasAbs ? 'ABS' : 'ABS OFF');

      this._setDisplay(r.tc, opts.showTc !== false ? 'inline-flex' : 'none');
      r.tc.classList.toggle('is-active', s.tcActive);
      this._setText(r.tc, s.tcActive ? 'TC!' : s.hasTc ? 'TC' : 'TC OFF');

      this._setDisplay(r.lock, opts.showLockup !== false ? 'inline-flex' : 'none');
      r.lock.classList.toggle('is-active', s.wheelLockup);

      this._setDisplay(r.df, opts.showDownforce !== false ? 'inline-flex' : 'none');
      this._setText(r.df, `${s.downforceKg} KG`);

      this._setDisplay(r.surf, opts.showSurface !== false ? 'inline-flex' : 'none');
      this._setText(r.surf, s.surfaceLabel);
      r.surf.classList.toggle('is-warn', s.surfaceLabel !== 'ASFALTO' && s.surfaceLabel !== 'CORDOLO');

      this._setDisplay(r.tl, opts.showTrackLimits !== false ? 'inline-flex' : 'none');
      this._setText(r.tl, s.penaltySeconds > 0 ? `PEN +${s.penaltySeconds}S` : `TL ${s.trackLimitsCount}/3`);
      r.tl.classList.toggle('is-warn', s.trackLimitsCount >= 2 || s.penaltySeconds > 0);
    } else if (entry.type === 'position_lap') {
      this._setText(r.posVal, `P${s.position}`);
      this._setDisplay(r.posTot, opts.showTotalCars !== false ? '' : 'none');
      this._setText(r.posTot, `/${s.totalCars}`);
      this._setText(r.lapVal, s.totalLaps ? `GIRO ${s.currentLap}/${s.totalLaps}` : `GIRO ${s.currentLap}`);
      const showRem = Boolean(opts.showRemaining !== false && s.lapsRemaining !== null);
      this._setDisplay(r.lapRem, showRem ? '' : 'none');
      if (showRem) this._setText(r.lapRem, `-${s.lapsRemaining}G`);
      const showBadge = opts.showClassBadge !== false && !s.isF1Modern;
      this._setDisplay(r.badge, showBadge ? 'inline-flex' : 'none');
      if (showBadge) {
        this._setText(r.badge, s.classBadge);
        r.badge.dataset.classId = s.physicsClassId;
      }
    } else if (entry.type === 'wind_compact') {
      this._setDisplay(r.arrowWrap, opts.showRelativeArrow !== false ? 'flex' : 'none');
      r.arrow.style.transform = `rotate(${Math.round(s.windRelDeg)}deg)`;
      this._setDisplay(r.spd, opts.showSpeed !== false ? '' : 'none');
      this._setText(r.spd, s.windKmh > 0 ? `${s.windKmh} KM/H` : 'CALMO');
      this._setDisplay(r.dir, opts.showDirectionText !== false ? '' : 'none');
      this._setText(r.dir, s.windCardinal);
    } else if (entry.type === 'custom_metrics') {
      for (let i = 0; i < r.cells.length; i++) {
        const c = r.cells[i];
        this._setText(c.val, formatMetricValue(c.id, s));
      }
    }
  }

  dispose() {
    for (const entry of this._instances.values()) {
      entry.root?.remove();
    }
    this._instances.clear();
  }
}

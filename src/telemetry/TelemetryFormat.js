/**
 * Formato Canonico Telemetria Giri F1 2026 (`.f1tel.json` & `.csv`) + Analisi Matematica:
 * - Struttura colonnare compatta (~15–22 KB/giro a ~20 Hz) serializzabile in JSON/Supabase/localStorage.
 * - Interpolazione lineare binaria a qualsiasi progresso normalizzato d ∈ [0, 1].
 * - Calcolo Delta Tempo continuo tra qualsiasi coppia di giri (t_target(d) - t_ref(d)).
 * - Esportazione CSV compatibile Excel e download file lato browser.
 */

export const TELEMETRY_FORMAT_ID = 'f1-2026-telemetry';
export const TELEMETRY_FORMAT_VERSION = 1;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function round1(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

function round3(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
}

function round4(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
}

export function generateTelemetryId(prefix = 'tel') {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${ts}_${rand}`;
}

export function createEmptySampleColumns() {
  return {
    d: [],
    t: [],
    v: [],
    th: [],
    br: [],
    st: [],
    g: [],
    rpm: [],
    x: [],
    z: [],
  };
}

export function normalizeSampleColumns(rawSamples) {
  const out = createEmptySampleColumns();
  if (!rawSamples || typeof rawSamples !== 'object') return out;

  const dArr = Array.isArray(rawSamples.d) ? rawSamples.d : [];
  const tArr = Array.isArray(rawSamples.t) ? rawSamples.t : [];
  const vArr = Array.isArray(rawSamples.v) ? rawSamples.v : [];
  const thArr = Array.isArray(rawSamples.th) ? rawSamples.th : [];
  const brArr = Array.isArray(rawSamples.br) ? rawSamples.br : [];
  const stArr = Array.isArray(rawSamples.st) ? rawSamples.st : [];
  const gArr = Array.isArray(rawSamples.g) ? rawSamples.g : [];
  const rpmArr = Array.isArray(rawSamples.rpm) ? rawSamples.rpm : [];
  const xArr = Array.isArray(rawSamples.x) ? rawSamples.x : [];
  const zArr = Array.isArray(rawSamples.z) ? rawSamples.z : [];

  const len = Math.min(dArr.length, tArr.length, vArr.length, thArr.length, brArr.length);
  if (len <= 0) return out;

  const points = [];
  for (let i = 0; i < len; i++) {
    const d = Number(dArr[i]);
    const t = Number(tArr[i]);
    if (!Number.isFinite(d) || !Number.isFinite(t)) continue;
    points.push({
      d: clamp(round4(d), 0, 1),
      t: Math.max(0, round3(t)),
      v: Math.max(0, round1(vArr[i] ?? 0)),
      th: clamp(round1(thArr[i] ?? 0), 0, 100),
      br: clamp(round1(brArr[i] ?? 0), 0, 100),
      st: clamp(round1(stArr[i] ?? 0), -100, 100),
      g: Math.max(-1, Math.min(8, Math.round(Number(gArr[i]) || 0))),
      rpm: Math.max(0, Math.round(Number(rpmArr[i]) || 0)),
      x: round1(xArr[i] ?? 0),
      z: round1(zArr[i] ?? 0),
    });
  }

  points.sort((a, b) => a.d - b.d || a.t - b.t);

  let lastD = -1;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.d <= lastD && i < points.length - 1) continue;
    if (p.d === lastD && out.d.length > 0) {
      const idx = out.d.length - 1;
      out.t[idx] = p.t;
      out.v[idx] = p.v;
      out.th[idx] = p.th;
      out.br[idx] = p.br;
      out.st[idx] = p.st;
      out.g[idx] = p.g;
      out.rpm[idx] = p.rpm;
      out.x[idx] = p.x;
      out.z[idx] = p.z;
      continue;
    }
    lastD = p.d;
    out.d.push(p.d);
    out.t.push(p.t);
    out.v.push(p.v);
    out.th.push(p.th);
    out.br.push(p.br);
    out.st.push(p.st);
    out.g.push(p.g);
    out.rpm.push(p.rpm);
    out.x.push(p.x);
    out.z.push(p.z);
  }
  return out;
}

export function normalizeTelemetryLap(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const lapTimeSec = Number(raw.lapTimeSec ?? raw.lap_time_sec);
  if (!Number.isFinite(lapTimeSec) || lapTimeSec <= 0) return null;

  const samples = normalizeSampleColumns(raw.samples ?? raw.telemetry_samples);
  const rawSectors = Array.isArray(raw.sectors) ? raw.sectors : [null, null, null];
  const sectors = [0, 1, 2].map((i) => {
    const s = Number(rawSectors[i]);
    return Number.isFinite(s) && s > 0 ? round3(s) : null;
  });

  const rawSplits = Array.isArray(raw.sectorSplits ?? raw.sector_splits)
    ? raw.sectorSplits ?? raw.sector_splits
    : [0.3333, 0.6666, 1.0];
  const sectorSplits =
    rawSplits.length === 3 &&
    Number(rawSplits[0]) > 0 &&
    Number(rawSplits[0]) < Number(rawSplits[1]) &&
    Number(rawSplits[1]) < 1
      ? [Number(rawSplits[0]), Number(rawSplits[1]), 1]
      : [0.3333, 0.6666, 1];

  const modeRaw = raw.sessionMode ?? raw.session_mode ?? 'practice';
  const sessionMode =
    modeRaw === 'qualifying' || modeRaw === 'race' || modeRaw === 'practice'
      ? modeRaw
      : 'practice';
  const weather = (raw.weather ?? 'dry') === 'rain' ? 'rain' : 'dry';
  const compoundRaw = String(raw.compound || 'M').toUpperCase();
  const compound = ['S', 'M', 'H', 'W'].includes(compoundRaw) ? compoundRaw : 'M';

  const trackLengthM = Number(raw.trackLengthM ?? raw.track_length_m);

  return {
    format: TELEMETRY_FORMAT_ID,
    version: TELEMETRY_FORMAT_VERSION,
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : generateTelemetryId('tel'),
    trackId: String(raw.trackId ?? raw.track_id ?? 'albert_park_2026').trim(),
    trackName: String(raw.trackName ?? raw.track_name ?? raw.trackId ?? 'Circuito F1').trim(),
    trackLengthM: Number.isFinite(trackLengthM) && trackLengthM > 500 ? Math.round(trackLengthM) : 5000,
    sectorSplits,
    lapNumber: Math.max(1, Math.floor(Number(raw.lapNumber ?? raw.lap_number) || 1)),
    lapTimeSec: round3(lapTimeSec),
    valid: raw.valid !== false,
    sessionMode,
    qualifyingStage: raw.qualifyingStage ?? raw.qualifying_stage ?? null,
    weather,
    compound,
    driverName: String(raw.driverName ?? raw.driver_name ?? 'Pilota F1').trim().slice(0, 32),
    driverCode: String(raw.driverCode ?? raw.driver_code ?? 'PIL').trim().toUpperCase().slice(0, 4),
    username: typeof raw.username === 'string' ? raw.username.trim().slice(0, 24) : '',
    teamId: String(raw.teamId ?? raw.team_id ?? 'ferrari').trim(),
    carName: String(raw.carName ?? raw.car_name ?? 'F1 2026').trim().slice(0, 48),
    physicsClassId: String(raw.physicsClassId ?? raw.physics_class_id ?? 'f1_modern').trim().slice(0, 24),
    physicsActiveCount: Math.max(
      0,
      Math.min(7, Math.floor(Number(raw.physicsActiveCount ?? raw.physics_active_count ?? 7)))
    ),
    physicsLabel: String(raw.physicsLabel ?? raw.physics_label ?? 'Fisica 7/7').trim().slice(0, 36),
    sectors,
    recordedAt:
      typeof (raw.recordedAt ?? raw.recorded_at) === 'string' && (raw.recordedAt ?? raw.recorded_at)
        ? raw.recordedAt ?? raw.recorded_at
        : new Date().toISOString(),
    source: typeof raw.source === 'string' ? raw.source : 'local',
    samples,
  };
}

export function serializeTelemetryJson(lap) {
  const normalized = normalizeTelemetryLap(lap);
  if (!normalized) {
    throw new Error('Dati telemetria non validi per la serializzazione.');
  }
  return JSON.stringify(normalized);
}

export function parseTelemetryJson(rawText) {
  try {
    const parsed = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Il file non contiene un oggetto JSON valido.' };
    }
    const lap = normalizeTelemetryLap(parsed);
    if (!lap) {
      return { ok: false, error: 'Tempo giro o metadati telemetria mancanti.' };
    }
    if (!lap.samples || lap.samples.d.length < 2) {
      return { ok: false, error: 'La telemetria non contiene abbastanza campioni.' };
    }
    return { ok: true, lap };
  } catch (err) {
    return {
      ok: false,
      error: `Errore lettura file telemetria: ${err?.message || 'JSON non valido'}`,
    };
  }
}

export function formatLapTimeForFilename(lapTimeSec) {
  if (!Number.isFinite(lapTimeSec) || lapTimeSec <= 0) return '0m00s000';
  const totalMs = Math.round(lapTimeSec * 1000);
  const mins = Math.floor(totalMs / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${mins}m${String(secs).padStart(2, '0')}s${String(ms).padStart(3, '0')}`;
}

export function buildTelemetryFilename(lap, ext = 'f1tel.json') {
  const trackSlug = String(lap?.trackId || 'track')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  const code = String(lap?.driverCode || 'PIL')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const timeTag = formatLapTimeForFilename(lap?.lapTimeSec);
  const lapTag = `L${lap?.lapNumber || 1}`;
  return `${trackSlug}_${timeTag}_${lapTag}_${code}.${ext}`;
}

export function exportTelemetryCsv(lap) {
  const norm = normalizeTelemetryLap(lap);
  if (!norm) return '';
  const s = norm.samples;
  const len = s.d.length;
  const trackLen = norm.trackLengthM || 5000;
  const lines = [
    `# F1 2026 Telemetry CSV | Track: ${norm.trackName} (${norm.trackId}) | Driver: ${norm.driverName} (${norm.driverCode}) | Car: ${norm.carName} | LapTime: ${norm.lapTimeSec.toFixed(3)}s | Valid: ${norm.valid ? 'YES' : 'NO'}`,
    'Progress_Pct,Distance_m,LapTime_s,Speed_kmh,Throttle_pct,Brake_pct,Steer_pct,Gear,RPM,PosX_m,PosZ_m',
  ];
  for (let i = 0; i < len; i++) {
    lines.push(
      [
        (s.d[i] * 100).toFixed(2),
        (s.d[i] * trackLen).toFixed(1),
        s.t[i].toFixed(3),
        s.v[i].toFixed(1),
        s.th[i].toFixed(1),
        s.br[i].toFixed(1),
        s.st[i].toFixed(1),
        s.g[i],
        s.rpm[i],
        s.x[i].toFixed(1),
        s.z[i].toFixed(1),
      ].join(',')
    );
  }
  return lines.join('\n');
}

export function triggerFileDownload(filename, content, mimeType = 'application/json') {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return false;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 300);
  return true;
}

export function downloadTelemetryLap(lap, format = 'json') {
  const norm = normalizeTelemetryLap(lap);
  if (!norm) return false;
  if (format === 'csv') {
    const csv = exportTelemetryCsv(norm);
    return triggerFileDownload(buildTelemetryFilename(norm, 'csv'), csv, 'text/csv;charset=utf-8');
  }
  const json = serializeTelemetryJson(norm);
  return triggerFileDownload(
    buildTelemetryFilename(norm, 'f1tel.json'),
    json,
    'application/json;charset=utf-8'
  );
}

/**
 * Interpola tutti i canali telemetrici di un giro a un istante temporale `timeSec` ∈ [0, lapTimeSec].
 * Usata dal Replay dall'Alto in modalità "Tempo Reale" per mostrare i distacchi fisici reali tra auto.
 */
export function interpolateSampleAtTime(lap, timeSec) {
  const s = lap?.samples;
  if (!s || !Array.isArray(s.t) || s.t.length === 0) return null;
  const len = s.t.length;
  const target = Math.max(0, Number(timeSec) || 0);

  if (len === 1 || target <= s.t[0]) {
    return {
      d: s.d?.[0] ?? 0,
      t: s.t[0],
      v: s.v?.[0] ?? 0,
      th: s.th?.[0] ?? 0,
      br: s.br?.[0] ?? 0,
      st: s.st?.[0] ?? 0,
      g: s.g?.[0] ?? 0,
      rpm: s.rpm?.[0] ?? 0,
      x: s.x?.[0] ?? 0,
      z: s.z?.[0] ?? 0,
      finished: false,
    };
  }
  const last = len - 1;
  if (target >= s.t[last]) {
    return {
      d: s.d?.[last] ?? 1,
      t: s.t[last],
      v: s.v?.[last] ?? 0,
      th: s.th?.[last] ?? 0,
      br: s.br?.[last] ?? 0,
      st: s.st?.[last] ?? 0,
      g: s.g?.[last] ?? 0,
      rpm: s.rpm?.[last] ?? 0,
      x: s.x?.[last] ?? 0,
      z: s.z?.[last] ?? 0,
      finished: true,
    };
  }

  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s.t[mid] <= target) lo = mid;
    else hi = mid;
  }
  const t0 = s.t[lo];
  const t1 = s.t[hi];
  const alpha = t1 > t0 + 1e-6 ? clamp((target - t0) / (t1 - t0), 0, 1) : 0;
  const lerp = (arr) => {
    if (!Array.isArray(arr)) return 0;
    const a = Number(arr[lo]) || 0;
    const b = Number(arr[hi]) || 0;
    return a + (b - a) * alpha;
  };

  return {
    d: lerp(s.d),
    t: target,
    v: lerp(s.v),
    th: lerp(s.th),
    br: lerp(s.br),
    st: lerp(s.st),
    g: Math.round(lerp(s.g)),
    rpm: Math.round(lerp(s.rpm)),
    x: lerp(s.x),
    z: lerp(s.z),
    finished: false,
  };
}

/**
 * Interpola tutti i canali telemetrici di un giro a una distanza normalizzata `progress01` ∈ [0, 1].
 */
export function interpolateSampleAtProgress(lap, progress01) {
  const s = lap?.samples;
  if (!s || !Array.isArray(s.d) || s.d.length === 0) return null;
  const len = s.d.length;
  const target = clamp(Number(progress01) || 0, 0, 1);

  if (len === 1 || target <= s.d[0]) {
    return {
      d: s.d[0],
      t: s.t[0],
      v: s.v[0],
      th: s.th?.[0] ?? 0,
      br: s.br?.[0] ?? 0,
      st: s.st?.[0] ?? 0,
      g: s.g?.[0] ?? 0,
      rpm: s.rpm?.[0] ?? 0,
      x: s.x?.[0] ?? 0,
      z: s.z?.[0] ?? 0,
    };
  }
  if (target >= s.d[len - 1]) {
    const last = len - 1;
    return {
      d: s.d[last],
      t: s.t[last],
      v: s.v[last],
      th: s.th?.[last] ?? 0,
      br: s.br?.[last] ?? 0,
      st: s.st?.[last] ?? 0,
      g: s.g?.[last] ?? 0,
      rpm: s.rpm?.[last] ?? 0,
      x: s.x?.[last] ?? 0,
      z: s.z?.[last] ?? 0,
    };
  }

  // Binary search for largest index lo such that s.d[lo] <= target
  let lo = 0;
  let hi = len - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s.d[mid] <= target) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const d0 = s.d[lo];
  const d1 = s.d[hi];
  const alpha = d1 > d0 ? (target - d0) / (d1 - d0) : 0;
  const lerp = (a, b) => a + (b - a) * alpha;

  return {
    d: target,
    t: lerp(s.t[lo], s.t[hi]),
    v: lerp(s.v[lo], s.v[hi]),
    th: s.th ? lerp(s.th[lo] ?? 0, s.th[hi] ?? 0) : 0,
    br: s.br ? lerp(s.br[lo] ?? 0, s.br[hi] ?? 0) : 0,
    st: s.st ? lerp(s.st[lo] ?? 0, s.st[hi] ?? 0) : 0,
    g: s.g ? (alpha < 0.5 ? s.g[lo] ?? 0 : s.g[hi] ?? 0) : 0,
    rpm: s.rpm ? Math.round(lerp(s.rpm[lo] ?? 0, s.rpm[hi] ?? 0)) : 0,
    x: s.x ? lerp(s.x[lo] ?? 0, s.x[hi] ?? 0) : 0,
    z: s.z ? lerp(s.z[lo] ?? 0, s.z[hi] ?? 0) : 0,
  };
}

/**
 * Calcola la curva Delta Tempo (compareTime - refTime) in secondi lungo il giro [0..1].
 * Valore negativo = giro confrontato più veloce del riferimento.
 */
export function computeDeltaSeries(refLap, compareLap, pointCount = 240) {
  if (!refLap || !compareLap) return { d: [], delta: [] };
  const n = Math.max(10, Math.floor(pointCount));
  const d = [];
  const delta = [];
  for (let i = 0; i <= n; i++) {
    const p = i / n;
    const sRef = interpolateSampleAtProgress(refLap, p);
    const sCmp = interpolateSampleAtProgress(compareLap, p);
    if (!sRef || !sCmp) continue;
    d.push(p);
    delta.push(round3(sCmp.t - sRef.t));
  }
  return { d, delta };
}

/**
 * Calcola statistiche riepilogative di un giro (velocità max/min/media, % gas pieno, % frenata).
 */
export function computeLapSummaryStats(lap) {
  const s = lap?.samples;
  if (!s || !Array.isArray(s.v) || s.v.length === 0) {
    return {
      maxSpeedKmh: 0,
      minSpeedKmh: 0,
      avgSpeedKmh: 0,
      fullThrottlePct: 0,
      brakingPct: 0,
      coastPct: 0,
      sampleCount: 0,
    };
  }
  const n = s.v.length;
  let maxV = 0;
  let minV = Infinity;
  let sumV = 0;
  let fullTh = 0;
  let braking = 0;
  let coast = 0;

  for (let i = 0; i < n; i++) {
    const v = s.v[i] || 0;
    const th = s.th[i] || 0;
    const br = s.br[i] || 0;
    if (v > maxV) maxV = v;
    if (v < minV) minV = v;
    sumV += v;
    if (th >= 95) fullTh++;
    if (br >= 5) braking++;
    if (th < 5 && br < 5) coast++;
  }

  return {
    maxSpeedKmh: round1(maxV),
    minSpeedKmh: Number.isFinite(minV) ? round1(minV) : 0,
    avgSpeedKmh: round1(sumV / n),
    fullThrottlePct: round1((fullTh / n) * 100),
    brakingPct: round1((braking / n) * 100),
    coastPct: round1((coast / n) * 100),
    sampleCount: n,
  };
}

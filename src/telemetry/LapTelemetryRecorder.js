/**
 * Registratore Telemetria Giri ad Alta Risoluzione (~20 Hz, zero impatto su 60 Hz physics):
 * - Campiona il giro del giocatore locale ad ogni tick di simulazione (1 campione ogni 3 tick = 20 Hz).
 * - Rileva in modo robusto out-lap, flying-lap teleport, passaggi box, restart e cambio fase Q1/Q2/Q3.
 * - Conserva tutti i giri completati della sessione (sia validi che annullati per Track Limits)
 *   per la consultazione immediata nel menu Pausa e nelle schermate Fine Sessione.
 */

import { getModelMeta, getTeamMetaAny } from '../config/classic_cars_data.js';
import { PHYSICS_TOGGLE_DEFS, normalizePhysicsSettings } from '../config/physicsSettings.js';
import {
  createEmptySampleColumns,
  generateTelemetryId,
  normalizeTelemetryLap,
} from './TelemetryFormat.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

function round3(v) {
  return Math.round((Number(v) || 0) * 1000) / 1000;
}

function round4(v) {
  return Math.round((Number(v) || 0) * 10000) / 10000;
}

export function resolveCarDisplayName(car, sessionConfig = null) {
  const teamId = car?.teamId || sessionConfig?.teamId || 'ferrari';
  const variant = car?.modelVariant || sessionConfig?.modelVariant || null;
  const modelMeta = getModelMeta(teamId, variant);
  const teamMeta = getTeamMetaAny(teamId);
  if (modelMeta?.label) {
    const teamShort = teamMeta?.name ? teamMeta.name.replace(/\s+F1\s+Team$/i, '') : '';
    const lbl = modelMeta.label;
    if (teamShort && !lbl.toLowerCase().includes(teamShort.toLowerCase().split(' ')[0])) {
      return `${teamShort} ${lbl}`.trim();
    }
    return lbl;
  }
  return teamMeta?.name || 'F1 2026';
}

export class LapTelemetryRecorder {
  constructor(options = {}) {
    this.sampleEveryTicks = Math.max(1, Math.floor(options.sampleEveryTicks || 3)); // 60Hz / 3 = 20Hz
    this.onLapRecorded = typeof options.onLapRecorded === 'function' ? options.onLapRecorded : null;

    /** @type {Array<object>} */
    this.sessionLaps = [];
    this._buffer = createEmptySampleColumns();
    this._tickCounter = 0;
    this._lastLapCompletionSeq = 0;
    this._lastLapTime = -1;
    this._lastProgress = -1;
    this._lapCounter = 0;
    this._sessionMeta = {
      trackId: '',
      trackName: '',
      trackLengthM: 5000,
      sectorSplits: [0.3333, 0.6666, 1],
      driverName: 'Pilota F1',
      driverCode: 'PIL',
      username: '',
    };
  }

  resetSession(meta = {}) {
    this.sessionLaps = [];
    this._clearBuffer();
    this._tickCounter = 0;
    this._lastLapCompletionSeq = 0;
    this._lastLapTime = -1;
    this._lastProgress = -1;
    this._lapCounter = 0;
    this._sessionMeta = {
      ...this._sessionMeta,
      ...meta,
    };
  }

  updatePlayerIdentity({ driverName, driverCode, username } = {}) {
    if (typeof driverName === 'string' && driverName.trim()) {
      this._sessionMeta.driverName = driverName.trim();
    }
    if (typeof driverCode === 'string' && driverCode.trim()) {
      this._sessionMeta.driverCode = driverCode.trim().toUpperCase().slice(0, 4);
    }
    if (typeof username === 'string') {
      this._sessionMeta.username = username.trim();
    }
  }

  _clearBuffer() {
    this._buffer = createEmptySampleColumns();
  }

  _pushSample(car, progress, lapTimeSec) {
    const speedKmh = Math.abs(car.forwardSpeed ?? car.speed ?? 0) * 3.6;
    const throttlePct = clamp((car.throttleInput ?? 0) * 100, 0, 100);
    const brakePct = clamp((car.brakeInput ?? 0) * 100, 0, 100);
    // steerInput ∈ [-1, 1]; fallback to steerAngle normalized by 0.48 rad
    const rawSteer =
      typeof car.steerInput === 'number' && Number.isFinite(car.steerInput)
        ? car.steerInput
        : (car.steerAngle ?? 0) / 0.48;
    const steerPct = clamp(rawSteer * 100, -100, 100);
    const gear = Number.isFinite(car.gear) ? Math.round(car.gear) : 0;
    const rpm = Math.max(0, Math.round(car.rpm ?? 0));

    this._buffer.d.push(clamp(round4(progress), 0, 1));
    this._buffer.t.push(Math.max(0, round3(lapTimeSec)));
    this._buffer.v.push(Math.max(0, round1(speedKmh)));
    this._buffer.th.push(round1(throttlePct));
    this._buffer.br.push(round1(brakePct));
    this._buffer.st.push(round1(steerPct));
    this._buffer.g.push(clamp(gear, -1, 8));
    this._buffer.rpm.push(rpm);
    this._buffer.x.push(round1(car.x ?? 0));
    this._buffer.z.push(round1(car.z ?? 0));
  }

  /**
   * Chiamato ad ogni step di simulazione (60 Hz) dopo `worldState.step(...)`.
   */
  sampleFromWorldState(worldState, playerCarId) {
    if (!worldState || !playerCarId) return null;
    const car = typeof worldState.getCar === 'function' ? worldState.getCar(playerCarId) : worldState.cars?.[playerCarId];
    if (!car || !car.timing) return null;

    const timing = car.timing;
    const raceStatus = worldState.raceState?.status || 'racing';

    // Sync track metadata dynamically in case setTrack/startSession ran before reset
    if (worldState.trackData?.id) {
      this._sessionMeta.trackId = worldState.trackData.id;
      this._sessionMeta.trackName = worldState.trackData.name || worldState.trackData.id;
      this._sessionMeta.trackLengthM =
        Math.round(worldState.trackSurface?.totalLength || worldState.trackData.officialLength || 5000);
      if (Array.isArray(worldState.sessionTiming?.sectorSplits)) {
        this._sessionMeta.sectorSplits = [...worldState.sessionTiming.sectorSplits];
      }
    }

    // 1. Verifica completamento di un giro!
    const lastLap = timing.lastCompletedLap;
    let recordedLap = null;
    if (
      lastLap &&
      lastLap.seq > 0 &&
      lastLap.seq !== this._lastLapCompletionSeq
    ) {
      this._lastLapCompletionSeq = lastLap.seq;
      if (this._buffer.d.length >= 6 && Number.isFinite(lastLap.lapTime) && lastLap.lapTime > 1.0) {
        // Ancora il punto iniziale a d=0 se mancante
        if (this._buffer.d[0] > 0.005) {
          this._buffer.d.unshift(0);
          this._buffer.t.unshift(0);
          this._buffer.v.unshift(this._buffer.v[0]);
          this._buffer.th.unshift(this._buffer.th[0]);
          this._buffer.br.unshift(this._buffer.br[0]);
          this._buffer.st.unshift(this._buffer.st[0]);
          this._buffer.g.unshift(this._buffer.g[0]);
          this._buffer.rpm.unshift(this._buffer.rpm[0]);
          this._buffer.x.unshift(this._buffer.x[0]);
          this._buffer.z.unshift(this._buffer.z[0]);
        }
        // Chiude il giro esattamente a d=1.0 con il tempo ufficiale cronometrato
        this._pushSample(car, 1.0, lastLap.lapTime);

        this._lapCounter += 1;
        const ps = normalizePhysicsSettings(worldState.physicsSettings);
        const activePhysicsCount = PHYSICS_TOGGLE_DEFS.filter((d) => Boolean(ps[d.key])).length;
        const sessionMode =
          lastLap.sessionMode || worldState.raceState?.mode || worldState.sessionConfig?.mode || 'practice';
        const qStage =
          sessionMode === 'qualifying'
            ? worldState.qualifyingState?.stage || worldState.qualifyingState?.currentStage || null
            : null;
        const driverName =
          this._sessionMeta.driverName || car.driverName || worldState.sessionConfig?.playerName || 'Pilota F1';
        const driverCode =
          this._sessionMeta.driverCode ||
          String(car.driverCode || 'PIL').replace(/\*$/, '').toUpperCase().slice(0, 4);

        const sectors = Array.isArray(timing.lastLapSectorTimes)
          ? timing.lastLapSectorTimes.slice(0, 3)
          : [null, null, null];

        recordedLap = normalizeTelemetryLap({
          id: generateTelemetryId('lap'),
          trackId: this._sessionMeta.trackId || 'albert_park_2026',
          trackName: this._sessionMeta.trackName || this._sessionMeta.trackId || 'Circuito F1',
          trackLengthM: this._sessionMeta.trackLengthM || 5000,
          sectorSplits: this._sessionMeta.sectorSplits,
          lapNumber: this._lapCounter,
          lapTimeSec: lastLap.lapTime,
          valid: Boolean(lastLap.valid),
          sessionMode,
          qualifyingStage: qStage,
          weather: worldState.weather === 'rain' ? 'rain' : 'dry',
          compound: car.aeroTire?.compound || 'M',
          driverName,
          driverCode,
          username: this._sessionMeta.username || '',
          teamId: car.teamId || worldState.sessionConfig?.teamId || 'ferrari',
          carName: resolveCarDisplayName(car, worldState.sessionConfig),
          physicsClassId: car.physicsClassId || 'f1_modern',
          physicsActiveCount: activePhysicsCount,
          physicsLabel: `Fisica ${activePhysicsCount}/7 • IA ${ps.botAiLevel}%`,
          sectors,
          recordedAt: new Date().toISOString(),
          source: 'session',
          samples: this._buffer,
        });

        if (recordedLap) {
          this.sessionLaps.push(recordedLap);
          if (this.onLapRecorded) {
            try {
              this.onLapRecorded(recordedLap);
            } catch {
              // Never break simulation loop on telemetry callback error
            }
          }
        }
      }
      this._clearBuffer();
      this._lastLapTime = 0;
      this._lastProgress = 0;
      this._tickCounter = 0;
      // Ancora immediatamente l'inizio del giro successivo
      if (!timing.isOutLap && timing.lapStarted) {
        this._pushSample(car, 0, 0);
      }
      return recordedLap;
    }

    // 2. Non registrare durante countdown, griglia, out-lap, fine gara o garage
    if (
      raceStatus === 'countdown' ||
      raceStatus === 'grid_wait' ||
      raceStatus === 'finished' ||
      car.raceFinished ||
      !timing.lapStarted ||
      timing.isOutLap
    ) {
      if (timing.isOutLap && this._buffer.d.length > 0) {
        this._clearBuffer();
      }
      this._lastLapTime = timing.currentLapTime ?? 0;
      return null;
    }

    // 3. Rileva reset giro improvviso (es. Flying Lap teleport o cambio fase Q1->Q2)
    const curLapTime = timing.currentLapTime ?? 0;
    const curProg = clamp(timing.lapProgress ?? 0, 0, 0.9999);
    if (
      (this._lastLapTime > 0.5 && curLapTime < this._lastLapTime - 0.25) ||
      (this._lastProgress > 0.35 && curProg < this._lastProgress - 0.25)
    ) {
      this._clearBuffer();
      this._tickCounter = 0;
    }
    this._lastLapTime = curLapTime;
    this._lastProgress = curProg;

    // 4. Campionamento a ~20 Hz (e primo punto del giro)
    this._tickCounter += 1;
    const shouldSample =
      this._buffer.d.length === 0 || this._tickCounter % this.sampleEveryTicks === 0;
    if (!shouldSample) return null;

    // Evita di accumulare punti con progresso identico o leggermente arretrato
    const lastBufferedD = this._buffer.d.length > 0 ? this._buffer.d[this._buffer.d.length - 1] : -1;
    if (curProg > lastBufferedD + 0.0002 || this._buffer.d.length === 0) {
      this._pushSample(car, curProg, curLapTime);
    }

    // Cap difensivo (es. giro lunghissimo da 10 minuti)
    if (this._buffer.d.length > 3600) {
      this._clearBuffer();
    }

    return null;
  }

  getSessionLaps() {
    return [...this.sessionLaps];
  }

  getLapById(id) {
    return this.sessionLaps.find((l) => l.id === id) || null;
  }

  getBestValidLap() {
    let best = null;
    for (const lap of this.sessionLaps) {
      if (!lap.valid) continue;
      if (!best || lap.lapTimeSec < best.lapTimeSec) {
        best = lap;
      }
    }
    return best;
  }
}

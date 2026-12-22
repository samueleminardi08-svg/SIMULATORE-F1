/**
 * Mappa del Vento interattiva ad alta definizione (2D Canvas, DPR-aware).
 * Riutilizzabile sia in Lobby/Personalizzazione (anteprima live) sia in Pista (pannello HUD toggleabile).
 * Mostra:
 * - Tracciato colorato per esposizione/rischio reale (Verde=riparato, Giallo=aero front/coda, Rosso=laterale critico)
 * - Scie e frecce animate del vento orientate lungo la direzione live (0-360°)
 * - Bussola direzionale N/E/S/O + velocità e raffiche live
 * - Posizione della monoposto in pista e avviso zona critica vicina
 */

import {
  buildTrackWindExposureProfile,
  evaluateWindAtTime,
  formatWindCardinal,
  normalizeWindAngleDeg,
} from '../physics/WindSystem.js';

const RISK_COLORS = {
  0: '#22c55e', // Riparato / basso impatto
  1: '#facc15', // Impatto aerodinamico (frontale / coda)
  2: '#ef4444', // Vento laterale critico / uscita riparo
};

const STREAMLINE_COUNT = 26;

export class WindMapHud {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ width?: number, height?: number, padding?: number, compact?: boolean }} [options]
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.width = options.width ?? 232;
    this.height = options.height ?? 196;
    this.padding = options.padding ?? 22;
    this.compact = Boolean(options.compact);
    this.dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

    if (this.canvas) {
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
    }

    this.trackSurface = null;
    this._scale = 1;
    this._offsetX = 0;
    this._offsetY = 0;
    this._minX = 0;
    this._minZ = 0;
    this._mappedPts = [];

    this._staticLayer = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (this._staticLayer) {
      this._staticLayer.width = Math.round(this.width * this.dpr);
      this._staticLayer.height = Math.round(this.height * this.dpr);
    }
    this._lastStaticSig = '';
    this._lastProfile = null;
    this._animPhase = 0;
    this._lastRenderTs = 0;

    // Semi deterministici per le scie di vento
    this._streams = Array.from({ length: STREAMLINE_COUNT }, (_, i) => ({
      u: ((i * 0.381966) % 1),
      v: (((i * 0.618033) + 0.17) % 1),
      len: 16 + (i % 5) * 5,
      speedMult: 0.78 + (i % 4) * 0.14,
    }));
  }

  setTrackSurface(trackSurface) {
    if (!trackSurface || trackSurface === this.trackSurface) return;
    this.trackSurface = trackSurface;
    const b = trackSurface.bounds || { minX: -400, maxX: 400, minZ: -400, maxZ: 400 };
    this._minX = b.minX;
    this._minZ = b.minZ;
    const spanX = Math.max(1, b.maxX - b.minX);
    const spanZ = Math.max(1, b.maxZ - b.minZ);
    const drawW = this.width - this.padding * 2;
    const drawH = this.height - this.padding * 2;
    this._scale = Math.min(drawW / spanX, drawH / spanZ);
    this._offsetX = (this.width - spanX * this._scale) * 0.5;
    this._offsetY = (this.height - spanZ * this._scale) * 0.5;

    const samples = trackSurface.samples || [];
    this._mappedPts = new Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      this._mappedPts[i] = {
        x: this._offsetX + (samples[i].x - this._minX) * this._scale,
        y: this._offsetY + (samples[i].z - this._minZ) * this._scale,
      };
    }
    this._lastStaticSig = '';
  }

  _worldToMap(x, z) {
    return {
      x: this._offsetX + (x - this._minX) * this._scale,
      y: this._offsetY + (z - this._minZ) * this._scale,
    };
  }

  _rebuildStaticLayer(windState) {
    if (!this._staticLayer || !this.trackSurface) return;
    const profile = buildTrackWindExposureProfile(this.trackSurface, windState);
    this._lastProfile = profile;
    const sCtx = this._staticLayer.getContext('2d');
    if (!sCtx) return;

    sCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    sCtx.clearRect(0, 0, this.width, this.height);

    // Griglia radar circolare leggera + punti cardinali N/E/S/O
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const maxR = Math.min(cx, cy) - 10;
    sCtx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    sCtx.lineWidth = 1;
    for (const frac of [0.38, 0.72, 1.0]) {
      sCtx.beginPath();
      sCtx.arc(cx, cy, maxR * frac, 0, Math.PI * 2);
      sCtx.stroke();
    }
    sCtx.beginPath();
    sCtx.moveTo(cx - maxR, cy);
    sCtx.lineTo(cx + maxR, cy);
    sCtx.moveTo(cx, cy - maxR);
    sCtx.lineTo(cx, cy + maxR);
    sCtx.stroke();

    sCtx.font = '700 9px "Chakra Petch", sans-serif';
    sCtx.fillStyle = 'rgba(203, 213, 225, 0.65)';
    sCtx.textAlign = 'center';
    sCtx.textBaseline = 'middle';
    sCtx.fillText('N', cx, 8);
    sCtx.fillText('S', cx, this.height - 8);
    sCtx.fillText('E', this.width - 8, cy);
    sCtx.fillText('O', 8, cy);

    const pts = this._mappedPts;
    const N = pts.length;
    if (N < 3) return;

    // Base scura spessa sotto il tracciato
    sCtx.lineJoin = 'round';
    sCtx.lineCap = 'round';
    sCtx.beginPath();
    for (let i = 0; i < N; i++) {
      if (i === 0) sCtx.moveTo(pts[i].x, pts[i].y);
      else sCtx.lineTo(pts[i].x, pts[i].y);
    }
    sCtx.closePath();
    sCtx.strokeStyle = 'rgba(6, 10, 18, 0.92)';
    sCtx.lineWidth = 8.2;
    sCtx.stroke();

    // Segmenti colorati per rischio / esposizione vento (raggruppati per batch di colore)
    const stride = Math.max(1, Math.floor(N / 240));
    const active = Boolean(windState?.active && (windState.speedKmh || 0) > 0.5);

    if (!active || !profile) {
      sCtx.beginPath();
      for (let i = 0; i < N; i += stride) {
        if (i === 0) sCtx.moveTo(pts[i].x, pts[i].y);
        else sCtx.lineTo(pts[i].x, pts[i].y);
      }
      sCtx.closePath();
      sCtx.strokeStyle = '#64748b';
      sCtx.lineWidth = 4.2;
      sCtx.stroke();
    } else {
      for (let i = 0; i < N; i += stride) {
        const nextIdx = (i + stride) % N;
        const p0 = pts[i];
        const p1 = pts[nextIdx];
        const isTun = Boolean(profile.isTunnel[i]);
        const lvl = profile.riskLevel[i];
        sCtx.beginPath();
        sCtx.moveTo(p0.x, p0.y);
        sCtx.lineTo(p1.x, p1.y);
        sCtx.strokeStyle = isTun ? '#38bdf8' : (RISK_COLORS[lvl] || '#22c55e');
        sCtx.lineWidth = lvl === 2 ? 5.2 : 4.2;
        sCtx.stroke();
      }
    }

    // Linea traguardo bianca/rossa
    const s0 = this.trackSurface.samples[0];
    const pStart = pts[0];
    if (s0 && pStart) {
      const nLen = Math.max(1e-6, Math.hypot(s0.nx, s0.nz));
      const nx = (s0.nx / nLen) * 6.5;
      const ny = (s0.nz / nLen) * 6.5;
      sCtx.beginPath();
      sCtx.moveTo(pStart.x - nx, pStart.y - ny);
      sCtx.lineTo(pStart.x + nx, pStart.y + ny);
      sCtx.strokeStyle = '#ffffff';
      sCtx.lineWidth = 2.6;
      sCtx.stroke();
    }
  }

  _drawAnimatedWindStreams(ctx, windState, dt) {
    if (!windState?.active || (windState.speedKmh || 0) <= 0.5) return;

    const fx = windState.flowDirX || 0;
    const fz = windState.flowDirZ || 1;
    const px = -fz;
    const pz = fx;
    const speedNorm = Math.min(1.6, (windState.speedKmh || 0) / 45);
    this._animPhase = (this._animPhase + dt * (0.28 + speedNorm * 0.55)) % 1000;

    const diag = Math.hypot(this.width, this.height);
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const isStrong = (windState.speedKmh || 0) >= 42;
    const strokeRgba = isStrong ? 'rgba(248, 113, 113, 0.58)' : 'rgba(56, 189, 248, 0.52)';

    ctx.save();
    ctx.strokeStyle = strokeRgba;
    ctx.fillStyle = strokeRgba;
    ctx.lineWidth = isStrong ? 1.65 : 1.3;
    ctx.lineCap = 'round';

    for (let i = 0; i < this._streams.length; i++) {
      const st = this._streams[i];
      const travel = ((st.u + this._animPhase * st.speedMult) % 1) - 0.5;
      const lateral = st.v - 0.5;
      const x1 = cx + fx * (travel * diag) + px * (lateral * diag);
      const y1 = cy + fz * (travel * diag) + pz * (lateral * diag);
      const len = st.len * (0.75 + speedNorm * 0.45);
      const x0 = x1 - fx * len;
      const y0 = y1 - fz * len;

      // Salto veloce se fuori canvas
      if (
        (x1 < -10 && x0 < -10) ||
        (x1 > this.width + 10 && x0 > this.width + 10) ||
        (y1 < -10 && y0 < -10) ||
        (y1 > this.height + 10 && y0 > this.height + 10)
      ) {
        continue;
      }

      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      // Punta freccia compatta
      const head = 4.2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - fx * head + px * (head * 0.55), y1 - fz * head + pz * (head * 0.55));
      ctx.lineTo(x1 - fx * head - px * (head * 0.55), y1 - fz * head - pz * (head * 0.55));
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawCompassBadge(ctx, windState) {
    const r = this.compact ? 14 : 17;
    const cx = this.width - r - 8;
    const cy = r + 8;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8, 12, 22, 0.88)';
    ctx.fill();
    ctx.strokeStyle = windState?.active ? 'rgba(56, 189, 248, 0.72)' : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    if (windState?.active && (windState.speedKmh || 0) > 0.5) {
      const fx = windState.flowDirX || 0;
      const fz = windState.flowDirZ || 1;
      const angle = Math.atan2(fz, fx);
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      const len = r - 4;
      ctx.beginPath();
      ctx.moveTo(-len * 0.65, 0);
      ctx.lineTo(len * 0.75, 0);
      ctx.strokeStyle = (windState.speedKmh || 0) >= 42 ? '#f87171' : '#38bdf8';
      ctx.lineWidth = 2.0;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(len * 0.88, 0);
      ctx.lineTo(len * 0.25, -4.2);
      ctx.lineTo(len * 0.25, 4.2);
      ctx.closePath();
      ctx.fillStyle = (windState.speedKmh || 0) >= 42 ? '#f87171' : '#38bdf8';
      ctx.fill();
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 8px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('CALM', cx, cy);
    }
    ctx.restore();
  }

  _drawCarMarker(ctx, carState) {
    if (!carState || !Number.isFinite(carState.x) || !Number.isFinite(carState.z)) return;
    const pt = this._worldToMap(carState.x, carState.z);
    const dirX = Math.sin(carState.heading || 0);
    const dirY = Math.cos(carState.heading || 0);
    const angle = Math.atan2(dirY, dirX);

    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(angle);

    ctx.beginPath();
    ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(8.5, 0);
    ctx.lineTo(-4.0, -4.2);
    ctx.lineTo(-2.0, 0);
    ctx.lineTo(-4.0, 4.2);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Disegna un frame della Mappa del Vento.
   * @param {object} windStateOrConfig
   * @param {object | null} [carState=null]
   * @param {number | null} [nowMs=null]
   */
  render(windStateOrConfig, carState = null, nowMs = null) {
    if (!this.ctx || !this.trackSurface) return null;

    const windState =
      windStateOrConfig && typeof windStateOrConfig.speedMs === 'number'
        ? windStateOrConfig
        : evaluateWindAtTime(windStateOrConfig, 0, this.trackSurface.id);

    const ts = typeof nowMs === 'number' ? nowMs : (typeof performance !== 'undefined' ? performance.now() : 0);
    const dt = this._lastRenderTs > 0 ? Math.min(0.05, Math.max(0.008, (ts - this._lastRenderTs) / 1000)) : 1 / 60;
    this._lastRenderTs = ts;

    const qDeg = Math.round(normalizeWindAngleDeg(windState.directionDeg) / 2) * 2;
    const qSpd = Math.round((windState.speedKmh || 0) * 0.5) * 2;
    const sig = `${this.trackSurface.id}:${qDeg}:${qSpd}:${windState.active ? 1 : 0}`;
    if (sig !== this._lastStaticSig) {
      this._lastStaticSig = sig;
      this._rebuildStaticLayer(windState);
    }

    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Scie animate del vento sotto il tracciato
    this._drawAnimatedWindStreams(ctx, windState, dt);

    // 2. Layer statico tracciato colorato per esposizione/rischio
    if (this._staticLayer) {
      ctx.drawImage(this._staticLayer, 0, 0, this.width, this.height);
    }

    // 3. Bussola direzionale in alto a destra
    this._drawCompassBadge(ctx, windState);

    // 4. Vettura giocatore (in pista)
    if (carState) {
      this._drawCarMarker(ctx, carState);
    }

    return {
      stats: this._lastProfile?.stats || null,
      cardinal: formatWindCardinal(windState.directionDeg),
      directionDeg: Math.round(normalizeWindAngleDeg(windState.directionDeg)),
      speedKmh: Math.round(windState.speedKmh || 0),
      gustKmh: Math.round(windState.gustKmh || 0),
      active: Boolean(windState.active),
    };
  }
}

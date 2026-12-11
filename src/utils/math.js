/**
 * Utility matematiche e di interpolazione pit/curva condivise fra fisica, IA e pit lane.
 */

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function wrapAngleRad(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function lerpAngleRad(from, to, t) {
  return from + wrapAngleRad(to - from) * clamp(t, 0, 1);
}

export function smoothstep01(t) {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

export function evalCubicBezier(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return mt2 * mt * p0 + 3 * mt2 * t * p1 + 3 * mt * t2 * p2 + t2 * t * p3;
}

export function evalCubicBezierDeriv(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  return 3 * mt * mt * (p1 - p0) + 6 * mt * t * (p2 - p1) + 3 * t * t * (p3 - p2);
}

/**
 * Ricerca locale O(1) del campione pit lane più vicino alla coordinata longitudinale `targetS`.
 */
export function findPitSampleAtS(pitLane, targetS) {
  const samples = pitLane?.samples;
  if (!samples?.length) return null;
  const clamped = clamp(targetS, pitLane.entryStartM, pitLane.exitEndM);
  const span = Math.max(1e-3, pitLane.exitEndM - pitLane.entryStartM);
  const approxIdx = clamp(
    Math.round(((clamped - pitLane.entryStartM) / span) * (samples.length - 1)),
    0,
    samples.length - 1
  );
  let best = samples[approxIdx];
  let bestD = Math.abs(best.sMeters - clamped);
  for (let delta = -4; delta <= 4; delta++) {
    const idx = approxIdx + delta;
    if (idx < 0 || idx >= samples.length) continue;
    const d = Math.abs(samples[idx].sMeters - clamped);
    if (d < bestD) {
      bestD = d;
      best = samples[idx];
    }
  }
  return best;
}

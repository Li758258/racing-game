// The track: a closed Catmull-Rom spline through the control points, sampled
// into evenly spaced points with cumulative length, curvature and tangent.
// Everything else — physics, AI, lap counting, rendering — asks this module
// where the road is and which way it runs.
import { TRACK_HALF_WIDTH } from './config.js';

const SAMPLE_SPACING = 8;

/** Catmull-Rom interpolation of four control points at t in [0, 1). */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack(points) {
  const n = points.length;
  const raw = [];
  // Sample each spline segment densely, then resample to even spacing.
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let k = 0; k < 16; k += 1) raw.push(catmullRom(p0, p1, p2, p3, k / 16));
  }
  const samples = [];
  let acc = 0;
  let prev = raw[0];
  samples.push({ x: prev[0], y: prev[1], dist: 0 });
  for (let i = 1; i < raw.length; i += 1) {
    const d = Math.hypot(raw[i][0] - prev[0], raw[i][1] - prev[1]);
    acc += d;
    if (acc >= SAMPLE_SPACING) {
      samples.push({ x: raw[i][0], y: raw[i][1], dist: 0 });
      acc = 0;
    }
    prev = raw[i];
  }
  // Cumulative distance and heading per sample.
  let total = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    a.dist = total;
    a.len = d;
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
    total += d;
  }
  // Curvature per sample: how sharply the road bends here, as 1 / radius.
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[(i - 3 + samples.length) % samples.length];
    const b = samples[(i + 3) % samples.length];
    let turn = b.angle - a.angle;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    samples[i].curve = turn / Math.max(1, b.dist - a.dist + (b.dist < a.dist ? total : 0));
  }
  return { samples, length: total, halfWidth: TRACK_HALF_WIDTH, count: samples.length };
}

/** Wrap a distance along the track into [0, length). */
export function wrapDistance(track, d) {
  let v = d % track.length;
  if (v < 0) v += track.length;
  return v;
}

/** The sample nearest a point, searching around a hint index (cheap, local). */
export function nearestSample(track, x, y, hint) {
  const { samples, count } = track;
  let best = hint;
  let bestD = Infinity;
  for (let o = -48; o <= 48; o += 1) {
    const i = (((hint + o) % count) + count) % count;
    const s = samples[i];
    const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  // If the hint was stale (teleport, reset), fall back to a full scan.
  if (bestD > 120 * 120) {
    for (let i = 0; i < count; i += 1) {
      const s = samples[i];
      const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

/** Centreline point, angle and curvature at a distance along the track. */
export function pointAt(track, distance) {
  const d = wrapDistance(track, distance);
  const { samples, count } = track;
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].dist <= d) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % count];
  const span = a.len || 1;
  const t = Math.min(1, Math.max(0, (d - a.dist) / span));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle,
    curve: a.curve,
  };
}

/** Signed lateral offset of a point from the centreline (positive = left). */
export function lateralOffset(track, x, y, hint) {
  const near = nearestSample(track, x, y, hint);
  const s = track.samples[near.index];
  const dx = x - s.x;
  const dy = y - s.y;
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return { offset: dx * nx + dy * ny, index: near.index, dist: near.dist, sample: s };
}

/** Is a point on the asphalt (inside the road's half width)? */
export function onTrack(track, x, y, hint) {
  return lateralOffset(track, x, y, hint).dist <= track.halfWidth;
}

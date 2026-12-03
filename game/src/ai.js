// The AI driver: every rival follows a racing line — the centreline with its
// own lateral offset — and brakes for the corner ahead. A little rubber
// banding keeps the field close for a whole race: a car far behind the
// player gets a touch more pace, a car far ahead a touch less.
import { pointAt } from './track.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? v : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Speed the car can carry through the bend at `distance` ahead. */
function cornerSpeed(track, spec, distance) {
  const p = pointAt(track, distance);
  const curve = Math.abs(p.curve);
  if (curve < 0.0004) return spec.topSpeed;
  // v = sqrt(lateral grip / curvature), capped by the car's top speed.
  return Math.min(spec.topSpeed, Math.sqrt(43000 / Math.max(curve, 0.0004)) * 0.9);
}

/**
 * Drive one AI car for a step. `playerProgress` is the player's
 * totalProgress, for the rubber band; `jitter` is this car's seeded offset
 * so rivals do not all take the same line.
 */
export function driveAI(car, track, dt, playerProgress, jitter) {
  const spec = car.spec;
  const speed = Math.hypot(car.vx, car.vy);
  const lookAhead = 60 + speed * 0.55;
  const target = pointAt(track, car.progress + lookAhead);
  // Each car holds its own line: offset across the road, easing through corners.
  const lane = Math.sin(car.progress / 260 + jitter * 6.28) * 22 + jitter * 14;
  const nx = -Math.sin(target.angle);
  const ny = Math.cos(target.angle);
  const tx = target.x + nx * lane;
  const ty = target.y + ny * lane;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const steer = clamp(angleDiff(wantAngle, car.angle) * 2.4, -1, 1);

  let targetSpeed = cornerSpeed(track, spec, car.progress + lookAhead * 1.6);
  // Rubber band: keep the pack within a few seconds of the player.
  const gap = playerProgress - car.totalProgress;
  if (gap > 500) targetSpeed *= 1.07;
  else if (gap < -500) targetSpeed *= 0.94;
  targetSpeed = Math.min(targetSpeed, spec.topSpeed);

  let throttle = 0;
  let brake = 0;
  if (speed < targetSpeed) throttle = 1;
  else if (speed > targetSpeed * 1.12) brake = 1;
  return { steer, throttle, brake };
}

/**
 * The autopilot that drives the player's car for screenshots and for the
 * unattended playthrough test. Same racing line, no rubber band.
 */
export function driveAutopilot(car, track) {
  return driveAI(car, track, 0, car.totalProgress, 0.31);
}

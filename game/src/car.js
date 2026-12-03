// Car physics: one arcade model shared by the player and the AI.
// A car has a heading and a velocity vector; the velocity is pulled toward
// the heading by grip, so hard steering at speed makes the tail step out
// and the car drifts, leaving smoke and skid marks. Off the asphalt the car
// drags hard; the walls bounce it back with a spark and a speed penalty.
import { lateralOffset, nearestSample, pointAt, wrapDistance } from './track.js';

export const CAR_LENGTH = 34;
export const CAR_WIDTH = 18;

/** Create a car at a grid slot behind the start line. */
export function createCar(spec, color, number, name, isPlayer) {
  return {
    spec,
    color,
    number,
    name,
    isPlayer: !!isPlayer,
    x: 0,
    y: 0,
    angle: 0,
    vx: 0,
    vy: 0,
    speed: 0,
    lateral: 0,
    steer: 0,
    throttle: 0,
    brake: 0,
    drifting: false,
    offTrack: false,
    scraping: false,
    sampleIndex: 0,
    progress: 0,
    lap: 0,
    totalProgress: 0,
    lastLapMs: null,
    bestLapMs: null,
    lapStartMs: 0,
    finished: false,
    finishMs: null,
    wrongWay: false,
  };
}

/** Place a car on the grid: row behind the line, column across the road. */
export function placeOnGrid(car, track, slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2 === 0 ? -1 : 1;
  const back = 26 + row * 44;
  const across = col * 26;
  const p = pointAt(track, -back);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  car.x = p.x + nx * across;
  car.y = p.y + ny * across;
  car.angle = p.angle;
  car.vx = 0;
  car.vy = 0;
  car.speed = 0;
  car.sampleIndex = 0;
  car.progress = wrapDistance(track, -back);
  car.totalProgress = car.progress - track.length;
  car.lap = 0;
  car.finished = false;
  car.finishMs = null;
}

/** Forward speed along the car's heading. */
export function forwardSpeed(car) {
  return car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? v : v;
}

/**
 * One physics step. `drive` is { steer: -1..1, throttle: 0..1, brake: 0..1 }.
 * Returns events for sound and particles: { skid, scrape, bump }.
 */
export function stepCar(car, drive, track, dt, events) {
  const spec = car.spec;
  const fwd = forwardSpeed(car);
  car.steer = drive.steer;
  car.throttle = drive.throttle;
  car.brake = drive.brake;

  // Engine and brakes work along the heading.
  if (drive.throttle > 0 && fwd < spec.topSpeed) {
    const push = spec.accel * drive.throttle * (1 - Math.max(0, fwd) / (spec.topSpeed * 1.15));
    car.vx += Math.cos(car.angle) * push * dt;
    car.vy += Math.sin(car.angle) * push * dt;
  }
  if (drive.brake > 0) {
    if (fwd > 8) {
      const slow = spec.brake * drive.brake * dt;
      const ns = Math.max(0, fwd - slow);
      const ratio = fwd > 0.01 ? ns / fwd : 0;
      car.vx *= ratio;
      car.vy *= ratio;
    } else {
      // Reversing out of trouble, capped low.
      car.vx -= Math.cos(car.angle) * 190 * drive.brake * dt;
      car.vy -= Math.sin(car.angle) * 190 * drive.brake * dt;
      const rev = forwardSpeed(car);
      if (rev < -130) {
        car.vx *= -130 / rev;
        car.vy *= -130 / rev;
      }
    }
  }
  // Rolling drag, and heavy drag off the asphalt.
  const near = lateralOffset(track, car.x, car.y, car.sampleIndex);
  car.offTrack = near.dist > track.halfWidth - 4;
  const drag = car.offTrack ? 1.15 : 0.12;
  const dragK = Math.exp(-drag * dt);
  car.vx *= dragK;
  car.vy *= dragK;
  if (car.offTrack) {
    const cap = 170;
    const sp = Math.hypot(car.vx, car.vy);
    if (sp > cap) {
      car.vx *= cap / sp;
      car.vy *= cap / sp;
    }
  }

  // Steering: turn rate grows with speed, then falls off at the top end.
  const spd = Math.hypot(car.vx, car.vy);
  const speedFactor = clamp(spd / 130, 0, 1) * (1 - clamp(spd / (spec.topSpeed * 2.4), 0, 0.55));
  car.angle += drive.steer * spec.turn * speedFactor * dt * (fwd < -5 ? -1 : 1);
  car.angle = Math.atan2(Math.sin(car.angle), Math.cos(car.angle));

  // Grip pulls the velocity toward the heading; loose grip = drift.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const fSpeed = car.vx * fx + car.vy * fy;
  const lx = car.vx - fx * fSpeed;
  const ly = car.vy - fy * fSpeed;
  const sliding = Math.abs(drive.steer) > 0.65 && spd > 230;
  const grip = sliding ? spec.grip * 0.45 : spec.grip;
  const keep = Math.exp(-grip * dt);
  car.vx = fx * fSpeed + lx * keep;
  car.vy = fy * fSpeed + ly * keep;
  car.lateral = Math.hypot(lx, ly) * (1 - keep);
  car.drifting = sliding && Math.hypot(lx, ly) > 55;
  if (car.drifting && events) events.skid = true;

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // Walls: the road edge pushes the car back in, costing speed.
  const after = lateralOffset(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = after.index;
  const limit = track.halfWidth - 10;
  if (after.dist > limit) {
    const s = after.sample;
    const over = after.dist - limit;
    const nx = -Math.sin(s.angle);
    const ny = Math.cos(s.angle);
    const side = after.offset >= 0 ? 1 : -1;
    car.x -= nx * side * over;
    car.y -= ny * side * over;
    // Kill the velocity component pointing into the wall, but keep the
    // tangential speed so the car slides along the wall instead of
    // stopping dead; a hard hit costs a little speed and sparks.
    const into = car.vx * nx * side + car.vy * ny * side;
    if (into > 0) {
      car.vx -= nx * side * into;
      car.vy -= ny * side * into;
      if (into > 150) {
        car.vx *= 0.9;
        car.vy *= 0.9;
        if (events) events.scrape = true;
      }
    }
    car.scraping = into > 60;
  } else {
    car.scraping = false;
  }

  // Track progress: nearest sample distance, unwrapped across the line.
  const ns = nearestSample(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = ns.index;
  const sampleDist = track.samples[ns.index].dist;
  let delta = sampleDist - car.progress;
  if (delta > track.length / 2) delta -= track.length;
  if (delta < -track.length / 2) delta += track.length;
  car.progress = wrapDistance(track, sampleDist);
  car.totalProgress += delta;
  car.wrongWay = delta < -0.5 && car.speed > 60;
  return car;
}

/** Push two overlapping cars apart and trade a little speed. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 30;
  if (d >= min || d < 0.01) return false;
  const nx = dx / d;
  const ny = dy / d;
  const push = (min - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const imp = -rel * 0.45;
    a.vx -= nx * imp;
    a.vy -= ny * imp;
    b.vx += nx * imp;
    b.vy += ny * imp;
    return true;
  }
  return false;
}

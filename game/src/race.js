// Race state: laps, positions, lap times and the finish order.
// The physics lives in car.js; this module only reads totalProgress and
// the clock, so lap counting stays in one place.
import { RACE_LAPS } from './config.js';

export function createRace(cars, track) {
  return {
    cars,
    track,
    laps: RACE_LAPS,
    startedAtMs: 0,
    elapsedMs: 0,
    finished: false,
    positions: cars.map((c, i) => ({ car: c, pos: i + 1 })),
    results: [],
    finalLapAnnounced: false,
    lapMarks: new Map(),
  };
}

/** Lap number from totalProgress (1-based; 0 while still behind the line). */
export function lapOf(car, track) {
  return Math.max(1, Math.floor(car.totalProgress / track.length) + 1);
}

/** Positions sorted by totalProgress, best first. */
export function computePositions(race) {
  const sorted = [...race.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  race.positions = sorted.map((car, i) => ({ car, pos: i + 1 }));
  return race.positions;
}

export function positionOf(race, car) {
  const found = race.positions.find((p) => p.car === car);
  return found ? found.pos : race.cars.length;
}

/** Gap in seconds behind the car ahead, from totalProgress and speeds. */
export function gapToAhead(race, car) {
  const sorted = [...race.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  const idx = sorted.indexOf(car);
  if (idx <= 0) return null;
  const ahead = sorted[idx - 1];
  const dist = ahead.totalProgress - car.totalProgress;
  const speed = Math.max(120, Math.hypot(car.vx, car.vy));
  return dist / speed;
}

/**
 * Advance lap bookkeeping. `nowMs` is the race clock. Returns an event:
 * 'lap' when any car crosses the line, 'finish' when a car ends the race,
 * 'final-lap' when the player starts their last lap, else null.
 */
export function updateRace(race, nowMs) {
  race.elapsedMs = nowMs - race.startedAtMs;
  let event = null;
  for (const car of race.cars) {
    const lap = lapOf(car, race.track);
    const prevMark = race.lapMarks.get(car) ?? -1;
    // A lap line crossing: totalProgress passed another whole lap.
    const crossed = Math.floor(car.totalProgress / race.track.length);
    if (crossed > prevMark) {
      race.lapMarks.set(car, crossed);
      const lapMs = nowMs - car.lapStartMs;
      car.lapStartMs = nowMs;
      if (crossed >= 1) {
        car.lastLapMs = lapMs;
        if (car.bestLapMs === null || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      }
      if (crossed >= race.laps && !car.finished) {
        car.finished = true;
        car.finishMs = race.elapsedMs;
        race.results.push(car);
        event = 'finish';
        race.lastEventCar = car;
      } else if (crossed >= 1) {
        event = event ?? 'lap';
        race.lastEventCar = car;
      }
      if (car.isPlayer && crossed === race.laps - 1 && !race.finalLapAnnounced) {
        race.finalLapAnnounced = true;
        event = 'final-lap';
      }
    }
    car.lap = Math.min(lap, race.laps);
  }
  if (race.results.length === race.cars.length) race.finished = true;
  computePositions(race);
  return event;
}

/** Format milliseconds as m:ss.mmm. */
export function formatTime(ms) {
  if (ms === null || ms === undefined) return '--:--.---';
  const total = Math.max(0, Math.floor(ms));
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const mm = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(mm).padStart(3, '0')}`;
}

/** Format a gap in seconds as +s.sss. */
export function formatGap(seconds) {
  if (seconds === null || seconds === undefined) return '';
  return `+${seconds.toFixed(1)}s`;
}

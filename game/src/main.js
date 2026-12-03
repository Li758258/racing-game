// Sunset Coast GP: boot, game loop and screen state machine.
// Screens: menu → countdown → racing → results (plus pause). The game also
// answers ?shot=<scene> for deterministic maker screenshots and ?auto=full
// for an unattended autopilot playthrough.
import { CARS, RIVALS, TRACKS, TRACK_DECOR, TRACK_POINTS, VIEW, WORLD } from './config.js';
import { buildTrack } from './track.js';
import { collideCars, createCar, placeOnGrid, stepCar } from './car.js';
import { driveAI, driveAutopilot } from './ai.js';
import { createRace, formatTime, lapOf, updateRace } from './race.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { makeRandom } from './random.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();
const params = new URLSearchParams(window.location.search);
const seedParam = Number(params.get('seed') || '1');

// ---- game state ------------------------------------------------------------
const game = {
  screen: 'menu',
  trackIndex: 0,
  carIndex: 0,
  track: null,
  trackDef: null,
  decor: null,
  cars: [],
  player: null,
  race: null,
  clockMs: 0,
  countdownT: 0,
  countdownStep: 3,
  autopilot: false,
  timeScale: 1,
  paused: false,
  message: null,
  messageUntil: 0,
  particles: [],
  skidMarks: [],
  resultsAt: 0,
  bestTimes: {},
  rng: makeRandom(seedParam),
  lastWheelL: null,
  lastWheelR: null,
};

function buildTrackFor(index) {
  const def = TRACKS[index];
  game.trackDef = def;
  game.decor = TRACK_DECOR[def.id];
  game.track = buildTrack(TRACK_POINTS[def.id]);
}

function showMessage(text, seconds = 2.5) {
  game.message = text;
  game.messageUntil = game.clockMs + seconds * 1000;
}

function messageAlpha() {
  if (!game.message) return 0;
  const left = game.messageUntil - game.clockMs;
  if (left <= 0) return 0;
  return Math.min(1, left / 500);
}

/** Set up a fresh race on the chosen track with the chosen car. */
game.newRace = function newRace(trackIndex, carIndex, opts = {}) {
  game.trackIndex = trackIndex;
  game.carIndex = carIndex;
  buildTrackFor(trackIndex);
  game.rng = makeRandom(opts.seed ?? seedParam);
  const playerSpec = CARS[carIndex];
  const cars = [];
  const player = createCar(playerSpec, playerSpec.color, 1, 'You', true);
  cars.push(player);
  RIVALS.forEach((rival, i) => {
    const spec = CARS.find((c) => c.id === rival.car);
    cars.push(createCar(spec, rival.color, i + 2, rival.name, false));
  });
  cars.forEach((car, i) => placeOnGrid(car, game.track, i));
  cars.forEach((car) => {
    car.lapStartMs = 0;
  });
  game.cars = cars;
  game.player = player;
  game.race = createRace(cars, game.track);
  game.race.startedAtMs = 0;
  game.clockMs = 0;
  game.particles = [];
  game.skidMarks = [];
  game.autopilot = !!opts.autopilot;
  game.screen = 'countdown';
  game.countdownT = 0;
  game.countdownStep = 3;
  game.resultsAt = 0;
  game.message = null;
  window.__gameState = 'countdown';
};

/** Back to the title menu. */
game.toMenu = function toMenu() {
  if (!game.track) buildTrackFor(game.trackIndex);
  game.screen = 'menu';
  window.__gameState = 'menu';
};

/** Show the results table for the race just run. */
game.toResults = function toResults() {
  game.screen = 'results';
  window.__gameState = 'results';
  const best = game.player.bestLapMs;
  if (best !== null) {
    const key = game.trackDef.id;
    const prev = game.bestTimes[key];
    if (!prev || best < prev.ms) game.bestTimes[key] = { ms: best, text: formatTime(best) };
  }
};

/** One fixed physics step of the race (dt in seconds). */
function stepGame(dt) {
  const race = game.race;
  const player = game.player;
  const events = {};
  game.cars.forEach((car, i) => {
    const drive = car.isPlayer
      ? game.autopilot
        ? driveAutopilot(car, game.track)
        : input.readDrive()
      : driveAI(car, game.track, dt, player.totalProgress, 0.13 * i + 0.07);
    stepCar(car, drive, game.track, dt, events);
  });
  // Car-to-car collisions.
  for (let i = 0; i < game.cars.length; i += 1) {
    for (let j = i + 1; j < game.cars.length; j += 1) {
      if (collideCars(game.cars[i], game.cars[j])) events.bump = true;
    }
  }
  // Race bookkeeping: laps, finish, messages.
  const ev = updateRace(race, game.clockMs);
  if (ev === 'lap' && race.lastEventCar === player && player.lastLapMs !== null) {
    audio.lapChime();
    if (player.lap === race.laps) showMessage(`LAP ${player.lap}/${race.laps}`, 1.6);
  }
  if (ev === 'final-lap') showMessage('FINAL LAP!', 2.5);
  if (ev === 'finish') {
    if (player.finished) {
      audio.fanfare();
      showMessage('FINISH!', 3);
      game.resultsAt = game.clockMs + 3500;
    } else {
      showMessage(`${race.results[race.results.length - 1].name} finishes P${race.results.length}`, 2);
    }
  }
  // Particles: smoke from drifting rear wheels, sparks from wall scrapes.
  for (const car of game.cars) {
    if (car.drifting) {
      const bx = car.x - Math.cos(car.angle) * 14;
      const by = car.y - Math.sin(car.angle) * 14;
      game.particles.push({
        kind: 'smoke',
        x: bx + (game.rng() - 0.5) * 8,
        y: by + (game.rng() - 0.5) * 8,
        r: 5 + game.rng() * 4,
        alpha: 0.55,
        life: 0.7,
      });
      game.skidMarks.push({
        x1: bx - Math.sin(car.angle) * 7,
        y1: by + Math.cos(car.angle) * 7,
        x2: bx - Math.sin(car.angle) * 7 - car.vx * dt,
        y2: by + Math.cos(car.angle) * 7 - car.vy * dt,
        alpha: 0.6,
      });
      game.skidMarks.push({
        x1: bx + Math.sin(car.angle) * 7,
        y1: by - Math.cos(car.angle) * 7,
        x2: bx + Math.sin(car.angle) * 7 - car.vx * dt,
        y2: by - Math.cos(car.angle) * 7 - car.vy * dt,
        alpha: 0.6,
      });
    }
    if (car.scraping && game.rng() < 0.5) {
      game.particles.push({
        kind: 'spark',
        x: car.x,
        y: car.y,
        vx: (game.rng() - 0.5) * 260,
        vy: (game.rng() - 0.5) * 260,
        alpha: 1,
        life: 0.3,
      });
    }
  }
  if (events.scrape) audio.thud();
  // Age particles and skid marks.
  for (const p of game.particles) {
    p.life -= dt;
    if (p.kind === 'smoke') {
      p.r += dt * 14;
      p.alpha = Math.max(0, p.life / 0.7) * 0.5;
    } else {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha = Math.max(0, p.life / 0.3);
    }
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  if (game.particles.length > 240) game.particles.splice(0, game.particles.length - 240);
  for (const m of game.skidMarks) m.alpha -= dt * 0.12;
  game.skidMarks = game.skidMarks.filter((m) => m.alpha > 0.03);
  if (game.skidMarks.length > 500) game.skidMarks.splice(0, game.skidMarks.length - 500);

  // Sound follows the player.
  const ratio = Math.min(1, Math.abs(player.speed) / player.spec.topSpeed);
  audio.engine(ratio, player.throttle, game.screen === 'racing');
  audio.skid(player.drifting || player.scraping);

  // Results once the player finished (and the moment has sunk in).
  if (player.finished && game.resultsAt > 0 && game.clockMs >= game.resultsAt) {
    game.resultsAt = 0;
    game.toResults();
  }
  window.__race = {
    state: game.screen,
    lap: player.lap,
    position: race.positions.find((p) => p.car === player)?.pos ?? null,
    elapsedMs: race.elapsedMs,
    speedKmh: Math.round(Math.abs(player.speed) * 0.55),
    angle: player.angle,
    x: Math.round(player.x),
    y: Math.round(player.y),
    finished: player.finished,
  };
};

/** Run the simulation forward `seconds` at fixed steps (shots, tests). */
game.simulate = function simulate(seconds) {
  const steps = Math.round(seconds / (1 / 60));
  for (let i = 0; i < steps; i += 1) {
    game.clockMs += 1000 / 60;
    stepGame(1 / 60);
    if (game.screen === 'results') break;
  }
};

/** Simulate until the player finishes, or the time cap (seconds). */
game.simulateUntilFinished = function simulateUntilFinished(capSeconds) {
  const steps = Math.round(capSeconds / (1 / 60));
  for (let i = 0; i < steps; i += 1) {
    game.clockMs += 1000 / 60;
    stepGame(1 / 60);
    if (game.player.finished) break;
  }
};

// ---- drawing ---------------------------------------------------------------
function draw() {
  const ctx = renderer.ctx;
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  if (game.screen === 'menu') {
    if (!game.track) buildTrackFor(game.trackIndex);
    // The menu shows the track with the cars on the grid behind it.
    const menuCars = [];
    const playerSpec = CARS[game.carIndex];
    const player = createCar(playerSpec, playerSpec.color, 1, 'You', true);
    menuCars.push(player);
    RIVALS.forEach((rival, i) => {
      const spec = CARS.find((c) => c.id === rival.car);
      menuCars.push(createCar(spec, rival.color, i + 2, rival.name, false));
    });
    menuCars.forEach((car, i) => placeOnGrid(car, game.track, i));
    renderer.drawWorld(game.track, game.trackDef, game.decor, []);
    renderer.drawCars(menuCars, player, []);
    renderer.drawMenu(
      TRACKS.map((t) => ({ def: t, track: buildTrack(TRACK_POINTS[t.id]) })),
      game.trackIndex,
      CARS,
      game.carIndex,
      Object.fromEntries(Object.entries(game.bestTimes).map(([k, v]) => [k, v.text])),
    );
    return;
  }
  renderer.drawWorld(game.track, game.trackDef, game.decor, game.skidMarks);
  renderer.drawCars(game.cars, game.player, game.particles);
  if (game.screen === 'countdown') {
    renderer.drawHUD(game.race, game.player, game.track, null, 0);
    renderer.drawCountdown(game.countdownStep);
  } else if (game.screen === 'racing') {
    renderer.drawHUD(game.race, game.player, game.track, game.message, messageAlpha());
  } else if (game.screen === 'results') {
    // No HUD behind the results: the standings tower would collide
    // with the results table.
    renderer.drawResults(game.race, game.player, game.trackDef.name);
  }
  if (game.paused && game.screen === 'racing') renderer.drawPause();
}

// ---- menu clicks -----------------------------------------------------------
input.onCanvasClick((x, y) => {
  audio.ensure();
  for (const b of renderer.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      if (b.id === 'start') {
        game.newRace(game.trackIndex, game.carIndex, {});
        audio.countdown();
      } else if (b.id.startsWith('track-')) {
        game.trackIndex = Number(b.id.slice(6));
        buildTrackFor(game.trackIndex);
      } else if (b.id.startsWith('car-')) {
        game.carIndex = Number(b.id.slice(4));
      } else if (b.id === 'again') {
        game.newRace(game.trackIndex, game.carIndex, {});
        audio.countdown();
      } else if (b.id === 'change') {
        game.toMenu();
      } else if (b.id === 'next') {
        game.trackIndex = (game.trackIndex + 1) % TRACKS.length;
        game.newRace(game.trackIndex, game.carIndex, {});
        audio.countdown();
      }
      break;
    }
  }
});

// ---- main loop -------------------------------------------------------------
let lastT = 0;
function frame(t) {
  requestAnimationFrame(frame);
  if (!lastT) lastT = t;
  let dt = Math.min(0.05, (t - lastT) / 1000);
  lastT = t;

  // Global keys.
  if (input.pressed('mute')) {
    const muted = audio.toggleMute();
    showMessage(muted ? 'SOUND OFF' : 'SOUND ON', 1.2);
  }
  if (input.pressed('enter') && game.screen === 'menu') {
    audio.ensure();
    game.newRace(game.trackIndex, game.carIndex, {});
    audio.countdown();
  }
  if (input.pressed('enter') && game.screen === 'results') {
    game.newRace(game.trackIndex, game.carIndex, {});
    audio.countdown();
  }
  if ((input.pressed('pause') || input.pressed('escape')) && (game.screen === 'racing' || game.screen === 'countdown')) {
    game.paused = !game.paused;
    window.__gameState = game.paused ? 'paused' : game.screen;
  }
  if (input.pressed('restart') && (game.screen === 'racing' || game.screen === 'results' || game.screen === 'countdown')) {
    game.newRace(game.trackIndex, game.carIndex, {});
    audio.countdown();
  }

  if (game.paused) {
    draw();
    return;
  }
  dt *= game.timeScale;
  if (game.screen === 'countdown') {
    game.countdownT += dt;
    game.clockMs += dt * 1000;
    const step = game.countdownT < 0.75 ? 3 : game.countdownT < 1.5 ? 2 : game.countdownT < 2.25 ? 1 : 0;
    game.countdownStep = step;
    if (game.countdownT >= 2.4) {
      game.screen = 'racing';
      game.race.startedAtMs = game.clockMs;
      game.cars.forEach((c) => {
        c.lapStartMs = game.clockMs;
      });
      window.__gameState = 'racing';
      showMessage('GO!', 1);
    }
  } else if (game.screen === 'racing') {
    game.clockMs += dt * 1000;
    stepGame(dt);
  }
  draw();
}

// ---- boot ------------------------------------------------------------------
buildTrackFor(game.trackIndex);
window.__gameState = 'menu';
window.__race = null;
window.__shotReady = false;
window.__input = input;

const shot = params.get('shot');
if (shot) {
  // Deterministic maker screenshot: stage the scene, draw once, signal ready.
  game.screen = stageShot(shot, game);
  if (game.screen === 'racing') window.__gameState = 'racing';
  if (game.screen === 'results') window.__gameState = 'results';
  draw();
  window.__shotReady = true;
} else if (params.get('auto') === 'full') {
  game.timeScale = Number(params.get('fast') || '4');
  game.newRace(0, 0, { autopilot: true, seed: 5 });
  // Skip the countdown in unattended mode.
  game.screen = 'racing';
  game.race.startedAtMs = 0;
  game.cars.forEach((c) => {
    c.lapStartMs = 0;
  });
  window.__gameState = 'racing';
  requestAnimationFrame(frame);
} else {
  requestAnimationFrame(frame);
}

// Keep the status line honest for screen readers.
const status = document.getElementById('status');
if (status) status.textContent = 'Sunset Coast GP: a six-car, three-lap top-down racing game.';

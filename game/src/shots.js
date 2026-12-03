// Deterministic screenshot scenes behind ?shot=title|race|drift|results.
// Each one plays the real game forward from a fresh race with the autopilot
// driving every car, so the frame is what a short game really looks like
// and the same seed always gives the same frame.
import { driveAutopilot } from './ai.js';

const STEP = 1 / 60;

/**
 * Stage `game` to the named scene and return the screen to draw.
 * `game` is the controller main.js builds (see its newRace/simulate API).
 */
export function stageShot(name, game) {
  if (name === 'title') {
    game.toMenu();
    return 'menu';
  }
  if (name === 'drift') {
    // Ember Ridge, a twisty track: step forward until the autopilot is
    // actually drifting through a corner, so the frame shows smoke.
    game.newRace(1, 0, { autopilot: true, seed: 7 });
    for (let i = 0; i < 80; i += 1) {
      game.simulate(0.5);
      if (game.player.drifting) {
        game.simulate(0.25);
        break;
      }
    }
    return 'racing';
  }
  if (name === 'results') {
    game.newRace(0, 0, { autopilot: true, seed: 3 });
    game.simulateUntilFinished(240);
    // Let the rest of the field cross the line too, then show the table.
    game.simulate(4);
    game.toResults();
    return 'results';
  }
  // Default: 'race', the cover — Sunset Coast, mid-race, the pack bunched.
  game.newRace(0, 0, { autopilot: true, seed: 1 });
  game.simulate(30);
  return 'racing';
}

export { driveAutopilot, STEP };

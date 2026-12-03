// Shared constants, car models and track data for Sunset Coast GP.
// One file, one job: every number the rest of the game tunes lives here,
// so a track or a car is data, not code.

export const WORLD = { width: 1600, height: 900 };

export const VIEW = { width: 1280, height: 720 };

export const TRACK_HALF_WIDTH = 52;

export const RACE_LAPS = 5;

export const CAR_COUNT = 6;

// Display speed: world pixels per second * this = km/h on the HUD.
export const KMH = 0.55;

/** The three cars the player can pick. AI drivers use the same models. */
export const CARS = [
  {
    id: 'comet',
    name: 'Comet GT',
    blurb: 'Balanced — quick everywhere',
    color: '#ffcf3f',
    dark: '#b98a12',
    topSpeed: 430,
    accel: 285,
    brake: 560,
    grip: 6.5,
    turn: 2.9,
  },
  {
    id: 'falcon',
    name: 'Falcon S',
    blurb: 'Top speed — loose in corners',
    color: '#e5484d',
    dark: '#8f1d20',
    topSpeed: 468,
    accel: 245,
    brake: 520,
    grip: 5.1,
    turn: 2.7,
  },
  {
    id: 'badger',
    name: 'Badger R',
    blurb: 'Grip and launch — lower top end',
    color: '#3fa7ff',
    dark: '#14568f',
    topSpeed: 402,
    accel: 335,
    brake: 600,
    grip: 8.2,
    turn: 3.1,
  },
];

/** AI opponents: name, car model and colour. Silhouettes differ by model. */
export const RIVALS = [
  { name: 'Vex', car: 'falcon', color: '#e5484d' },
  { name: 'Mara', car: 'badger', color: '#3fa7ff' },
  { name: 'Juno', car: 'comet', color: '#7ee081' },
  { name: 'Pip', car: 'falcon', color: '#c77dff' },
  { name: 'Rook', car: 'badger', color: '#ff8a3d' },
];

/**
 * A track is a closed loop of control points. The engine turns them into a
 * smooth centreline, so a new track is just a new list of points.
 * Points run clockwise; the start/finish line sits at the first point.
 */
export const TRACKS = [
  {
    id: 'sunset-coast',
    name: 'Sunset Coast',
    blurb: 'Fast and flowing — hairpin, S-curves, one long straight',
    sky: ['#ff9a3d', '#ff5e62'],
    grass: '#3e7a4c',
    grassDark: '#356b42',
    sand: '#e8c98a',
    water: '#2b6cb0',
    asphalt: '#33373f',
    asphaltDark: '#2b2f36',
  },
  {
    id: 'ember-ridge',
    name: 'Ember Ridge',
    blurb: 'Twisty and technical — brake early or else',
    sky: ['#7b5cff', '#ff5e8a'],
    grass: '#4a3f6b',
    grassDark: '#413761',
    sand: '#c9a86a',
    water: '#3d4a8f',
    asphalt: '#35363f',
    asphaltDark: '#2d2e36',
  },
];

/** Control points per track id, in world coordinates, clockwise. */
export const TRACK_POINTS = {
  'sunset-coast': [
    [330, 690], [240, 480], [280, 240], [520, 150], [820, 150], [1100, 190],
    [1300, 280], [1390, 450], [1330, 620], [1140, 660], [1010, 730], [780, 740], [540, 720],
  ],
  'ember-ridge': [
    [300, 620], [250, 380], [400, 200], [660, 170], [830, 300], [1010, 240],
    [1200, 330], [1120, 500], [1300, 560], [1400, 670], [1050, 775], [900, 660],
    [800, 760], [560, 740],
  ],
};

/** Decorations are placed by hand per track, in world coordinates. */
export const TRACK_DECOR = {
  'sunset-coast': {
    trees: [
      [120, 120], [170, 320], [150, 560], [420, 90], [700, 90], [1010, 95], [1250, 130],
      [1470, 240], [1470, 620], [120, 760], [420, 820], [900, 830], [1330, 800], [60, 300],
    ],
    stands: [{ x: 560, y: 810, w: 320, h: 34 }],
    // A strip of sea along the right edge, with a beach between it and the track.
    sea: { x: 1440, y: 0, w: 160, h: 900 },
  },
  'ember-ridge': {
    trees: [
      [110, 130], [160, 300], [130, 640], [420, 90], [760, 90], [1080, 110], [1470, 250],
      [1480, 620], [130, 800], [480, 830], [980, 830], [1420, 800], [60, 500], [880, 90],
    ],
    stands: [{ x: 560, y: 810, w: 320, h: 34 }],
    sea: null,
  },
};

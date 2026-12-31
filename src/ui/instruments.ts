/**
 * What the game sounds like, as data: one scale, a few small instruments, and every sound made
 * out of them (docs/game-design-faz-12.md §7). How they are played, and what gives way to what
 * when many sound together, is in sound.ts.
 */

export type SoundName =
  | 'alarm' | 'hurry' | 'correct' | 'wrong' | 'timeout' | 'rest' | 'hour' | 'chain' | 'chainSolved' | 'win' | 'lose'
  | 'didRestart' | 'didRollback' | 'didScale' | 'didIgnore' | 'didGull'
  | 'foghorn' | 'radio'
  | 'lightOn' | 'intro' | 'press' | 'pause' | 'resume' | 'tick'
  | 'meow' | 'purr' | 'toot' | 'lamp' | 'squeak' | 'plop'
  | 'taken' | 'fitted' | 'lost' | 'passed' | 'streak' | 'streakOut' | 'owl' | 'bump' | 'thrownOut'
  | 'doors' | 'rideUp' | 'rideDown' | 'arrived' | 'phone' | 'ding' | 'bell' | 'grumble' | 'beep'
  | 'showsStopped' | 'showsNew' | 'showsMuch' | 'showsNothing';

export interface Note {
  readonly freq: number;
  /** Seconds after the start of the sound. */
  readonly at: number;
  readonly length: number;
  /** 'noise' is hiss around `freq` instead of a tone. Nothing sharper than a triangle: a bare square is a beep. */
  readonly wave?: 'sine' | 'triangle' | 'noise';
  readonly volume?: number;
  /** Frequency to slide to. */
  readonly to?: number;
  /** Seconds to full volume. Low notes need more, or they thump. */
  readonly attack?: number;
  /** Holds its volume and lets go over this many seconds. Without it a note rings out like a bell. */
  readonly release?: number;
}

// --- The scale -----------------------------------------------------------------------

/** C major pentatonic has no semitone and no tritone in it: any two of its notes may meet. */
const SEMITONES = { C: 0, D: 2, E: 4, G: 7, A: 9 } as const;
type Degree = keyof typeof SEMITONES;
/** Only notes of the scale can be written down. */
export type Pitch = `${Degree}${2 | 3 | 4 | 5 | 6}`;

const LADDER = [2, 3, 4, 5, 6].flatMap((octave) => (Object.keys(SEMITONES) as Degree[]).map((degree) => `${degree}${octave}` as Pitch));

export const hz = (pitch: Pitch): number => 440 * 2 ** ((SEMITONES[pitch[0] as Degree] - SEMITONES.A) / 12 + Number(pitch[1]) - 4);
/** So many steps of the scale higher. */
const up = (pitch: Pitch, steps: number): Pitch => LADDER[Math.min(LADDER.length - 1, LADDER.indexOf(pitch) + steps)]!;

// --- The instruments -----------------------------------------------------------------

interface Stroke {
  readonly volume?: number;
  readonly length?: number;
}

/** Marimba low, kalimba high: a pure tone, a little of its octave and of its fourth partial, both gone first, and the felt of the mallet. */
const bar = (pitch: Pitch, at: number, { volume = 1, length = 0.45 }: Stroke = {}): Note[] => {
  const freq = hz(pitch);
  return [
    { freq, at, length, volume, attack: 0.009 },
    { freq: freq * 2, at, length: length * 0.5, volume: volume * 0.16, attack: 0.008 },
    { freq: freq * 4, at, length: length * 0.2, volume: volume * 0.05, attack: 0.007 },
    { freq: 1100, at, length: 0.01, wave: 'noise', volume: volume * 0.45, attack: 0.004 },
  ];
};

/** The same bar under a hand: no mallet, a slow start. For what is over, not for what has begun. */
const hush = (pitch: Pitch, at: number, { volume = 1, length = 0.7 }: Stroke = {}): Note[] => [
  { freq: hz(pitch), at, length, volume, attack: 0.035 },
  { freq: hz(pitch) * 2, at, length: length * 0.4, volume: volume * 0.14, attack: 0.03 },
];

/** A wood block: hardly rings, and is more knock than note. */
const tok = (pitch: Pitch, at: number, volume = 1): Note[] => [
  { freq: hz(pitch), at, length: 0.12, volume, attack: 0.006 },
  { freq: hz(pitch) * 3, at, length: 0.045, volume: volume * 0.2, attack: 0.005 },
  { freq: 900, at, length: 0.014, wave: 'noise', volume: volume * 0.6, attack: 0.004 },
];

/** A glass touched, not struck: two tones a hair apart, so that it shimmers while it rings. */
const glass = (pitch: Pitch, at: number, { volume = 1, length = 1.1 }: Stroke = {}): Note[] => {
  const freq = hz(pitch);
  return [
    { freq, at, length, volume: volume * 0.72, attack: 0.014 },
    { freq: freq * 1.0025, at, length, volume: volume * 0.36, attack: 0.018 },
    { freq: freq * 2, at, length: length * 0.35, volume: volume * 0.1, attack: 0.012 },
  ];
};

/** One stroke after the other. */
const run = (stroke: (pitch: Pitch, at: number, how?: Stroke) => Note[], pitches: readonly Pitch[], gap: number, how?: Stroke, from = 0): Note[] =>
  pitches.flatMap((pitch, i) => stroke(pitch, from + i * gap, how));

/** Something heavy that is carried slowly, for as long as a cabin travels: one low breath goes over into the next. */
const hum = (pitches: readonly Pitch[]): Note[] => [
  ...pitches.flatMap((pitch, i): Note[] => [
    { freq: hz(pitch), at: i * 0.36, length: 0.62, volume: 1, attack: 0.2, release: 0.3 },
    { freq: hz(pitch) * 2, at: i * 0.36, length: 0.62, volume: 0.35, attack: 0.22, release: 0.3 },
  ]),
  { freq: 420, at: 0, length: 1.3, wave: 'noise', volume: 0.25, attack: 0.3, release: 0.4 },
];

/** A short breath out. */
const puff = (higher = 0): Note[] => [
  { freq: 1000 + 60 * higher, at: 0, length: 0.2, wave: 'noise', volume: 1.1, attack: 0.03, release: 0.15 },
  { freq: 560 + 40 * higher, at: 0.05, length: 0.24, wave: 'noise', volume: 1, attack: 0.06, release: 0.16 },
];

// --- The stations --------------------------------------------------------------------

/**
 * Two notes for each station, always the same two, so that it can be told by ear who is calling.
 * Within a place no two of them make the same step. The office answers on a kalimba, the island an
 * octave lower and slower, like a buoy.
 */
export const SIGNATURES: Readonly<Record<string, readonly [Pitch, Pitch]>> = {
  // Office. The entrance has the doorbell
  odeme: ['E5', 'A5'], giris: ['G5', 'E5'], 'ana-sayfa': ['C5', 'G5'], arama: ['D5', 'E5'], uygulama: ['A5', 'D5'], bildirim: ['G5', 'D5'],
  // Lighthouse. The horn sinks, the pump goes down, the radio reaches out
  fener: ['G4', 'C5'], duduk: ['E4', 'C4'], jenerator: ['E4', 'G4'], pompa: ['G4', 'D4'], telsiz: ['A4', 'E5'], iskele: ['A4', 'G4'],
};
const ISLAND: readonly string[] = ['fener', 'duduk', 'jenerator', 'pompa', 'telsiz', 'iskele'];
/** An alarm that belongs to no station. */
const ANYWHERE = ['A4', 'D5'] as const;

// --- The sounds ----------------------------------------------------------------------

/** Seconds the foghorn waits, so that it does not cover the sound of the action that set it right. */
const HORN_AFTER = 0.42;
/** Above this combo a right answer climbs no further, or it turns shrill. */
const TOP_COMBO = 5;

export interface Ask {
  /** 1..5: lifts a right answer up the scale, one step each. */
  readonly combo: number;
  /** Whose alarm it is. */
  readonly station?: string | undefined;
  /** How many times this sound has been heard before: the small ones take turns between a few shapes. */
  readonly nth: number;
}

const inTurn = <T>(shapes: readonly [T, ...T[]], nth: number): T => shapes[nth % shapes.length]!;

const stepsOf = ({ combo }: Ask): number => Math.min(TOP_COMBO, Math.max(1, combo)) - 1;

/** Every sound is a handful of notes. */
export const SOUNDS: Readonly<Record<SoundName, (ask: Ask) => readonly Note[]>> = {
  alarm: ({ station = '' }) => {
    const signature = Object.hasOwn(SIGNATURES, station) ? SIGNATURES[station]! : ANYWHERE;
    return ISLAND.includes(station) ? run(bar, signature, 0.17, { length: 0.75, volume: 0.85 }) : run(bar, signature, 0.11);
  },
  // Time is running out where the player stands
  hurry: ({ nth }) => {
    const pitch = inTurn<Pitch>(['G4', 'E4', 'D4'], nth);
    return [...tok(pitch, 0), ...tok(pitch, 0.14, 0.7)];
  },
  correct: (ask) => {
    const [low, high] = [up('C5', stepsOf(ask)), up('E5', stepsOf(ask))];
    return [...bar(low, 0), ...bar(high, 0.08), ...glass(high, 0.08, { volume: 0.4, length: 0.7 })];
  },
  wrong: () => [...tok('D4', 0), ...tok('A3', 0.13)],
  timeout: () => run(hush, ['A4', 'D4'], 0.2),
  rest: () => run(bar, ['D4', 'E4', 'G4', 'A4'], 0.08, { length: 0.4 }),
  hour: () => run(glass, ['G5', 'C5'], 0.26),
  // Three stations at once: one roll over three bars, and the same again from further away
  chain: () => [...run(bar, ['E4', 'A4', 'E5'], 0.075), ...run(bar, ['E4', 'A4', 'E5'], 0.075, { volume: 0.55 }, 0.44)],
  chainSolved: () => [...run(bar, ['C5', 'E5', 'G5'], 0.09), ...glass('C6', 0.27)],
  // Wanders up, leans on D, and comes home
  win: () => [
    ...run(bar, ['G4', 'A4', 'C5', 'E5'], 0.14), ...bar('D5', 0.6, { length: 0.6 }),
    ...bar('C4', 0.84, { volume: 0.7, length: 1 }), ...bar('G4', 0.84, { volume: 0.5, length: 0.9 }), ...glass('C5', 0.84, { length: 1.3 }),
  ],
  // Down the stairs, and home all the same
  lose: () => run(hush, ['G4', 'E4', 'D4', 'C4'], 0.26, { length: 0.85 }),

  // What the four actions did. Four shapes, not four pitches: a gap and a rise, a run back and
  // home, two knocks, a breath. The scene moves in step with them (see scene/feel.ts).
  // Off, nothing for a beat, and one light after another comes back
  didRestart: (ask) => [
    ...tok('C4', 0, 0.8),
    ...run(bar, (['G4', 'C5', 'E5'] as const).map((p) => up(p, stepsOf(ask))), 0.11, undefined, 0.24),
  ],
  // Quickly back down the way it came, until it is where it was when all was well
  didRollback: (ask) => {
    const from = (pitch: Pitch): Pitch => up(pitch, stepsOf(ask));
    return [
      ...run(bar, [from('G5'), from('E5'), from('D5'), from('C5')], 0.065, { volume: 0.5, length: 0.13 }),
      { freq: 900, at: 0, length: 0.34, wave: 'noise', volume: 0.3, attack: 0.2, release: 0.08 },
      ...bar(from('A4'), 0.28, { volume: 0.8 }), ...bar(from('E5'), 0.4),
    ];
  },
  // Ka-chunk: it arrives, it drops into place, and there is one more of it
  didScale: (ask) => {
    const from = (pitch: Pitch): Pitch => up(pitch, stepsOf(ask));
    return [
      ...tok(from('G4'), 0.04, 0.7),
      ...tok('C4', 0.18, 0.8), ...bar(from('C4'), 0.18, { volume: 0.8 }), ...bar(from('G4'), 0.18, { volume: 0.7 }), ...bar(from('C5'), 0.18, { volume: 0.7 }),
    ];
  },
  didIgnore: (ask) => [...puff(stepsOf(ask)), ...run(bar, [up('A4', stepsOf(ask)), up('D5', stepsOf(ask))], 0.1, { volume: 0.3, length: 0.35 }, 0.08)],
  // The same breath, and somebody with wings has the last word
  didGull: (ask) => [
    ...puff(),
    ...([['E5', 0.14, 0.1], ['G5', 0.215, 0.12], ['E5', 0.3, 0.26]] as const).map(([pitch, at, length]): Note =>
      ({ freq: hz(up(pitch, stepsOf(ask))), at, length, wave: 'triangle', volume: 0.6, attack: 0.02, release: length * 0.6 })),
  ],

  // Two low reeds, not quite in tune, their overtones, and the air that goes through them. It is
  // blown, so it swells and holds; struck and ringing out, the same notes are a bang. It sags as
  // its breath runs out, which no other pitch here may do.
  foghorn: () => [
    { freq: 98, to: 93, at: HORN_AFTER + 0.05, length: 2, volume: 0.5, attack: 0.22, release: 0.7 },
    { freq: 98.9, to: 93.6, at: HORN_AFTER + 0.05, length: 2, volume: 0.25, attack: 0.25, release: 0.7 },
    { freq: 196, to: 186, at: HORN_AFTER + 0.08, length: 1.95, wave: 'triangle', volume: 0.6, attack: 0.25, release: 0.8 },
    { freq: 294, to: 279, at: HORN_AFTER + 0.08, length: 1.9, volume: 0.22, attack: 0.3, release: 0.8 },
    { freq: 392, to: 372, at: HORN_AFTER + 0.1, length: 1.8, volume: 0.12, attack: 0.3, release: 0.8 },
    { freq: 420, at: HORN_AFTER, length: 2, wave: 'noise', volume: 0.25, attack: 0.15, release: 0.9 },
  ],
  // The key goes down, somebody breathes, static, and the key comes up
  radio: () => [
    ...tok('C5', 0, 0.35),
    { freq: 1300, at: 0.05, length: 0.5, wave: 'noise', attack: 0.04, release: 0.3 },
    { freq: 1700, at: 0.42, length: 0.34, wave: 'noise', volume: 0.55, attack: 0.07, release: 0.2 },
    ...tok('G4', 0.8, 0.35),
  ],

  // The phone on the wall of the waiting room: a little hammer between two bowls, twice
  phone: () => [0, 0.5].flatMap((from) => [0, 1, 2, 3, 4, 5].flatMap((i) => bar(i % 2 ? 'E5' : 'C5', from + i * 0.06, { volume: 0.8, length: 0.13 }))),

  // The bell on the reception: a finger on the button, one small bowl, and its overtone gone first
  ding: () => [
    { freq: hz('A6'), at: 0, length: 0.95, volume: 0.8, attack: 0.007 },
    { freq: hz('A6') * 1.002, at: 0, length: 0.8, volume: 0.35, attack: 0.009 },
    { freq: hz('E6') * 2, at: 0, length: 0.22, volume: 0.12, attack: 0.006 },
    { freq: 1500, at: 0, length: 0.012, wave: 'noise', volume: 0.5, attack: 0.004 },
  ],
  // The clock tower over the town: one large bell, struck three times, and the hum of it stays
  bell: () => [0, 0.95, 1.9].flatMap((at, i): Note[] => [
    { freq: hz('C4'), at, length: 1.7, volume: 0.5, attack: 0.008 },
    { freq: hz('C5') * 1.003, at, length: 1.3, volume: 0.5, attack: 0.006 },
    { freq: hz('E5'), at, length: 0.9, volume: 0.32, attack: 0.006 },
    { freq: hz('C6') * 1.003, at, length: 0.5, volume: 0.22 - i * 0.03, attack: 0.005 },
    { freq: 1100, at, length: 0.02, wave: 'noise', volume: 0.4, attack: 0.004 },
  ]),
  // The cat that sleeps behind it, with its mouth shut
  grumble: () => Array.from({ length: 8 }, (_, i): Note => (
    { freq: 178 - i * 5, to: 168 - i * 5, at: i * 0.052, length: 0.06, wave: 'triangle', volume: 0.5 + 0.5 * Math.sin(((i + 0.5) / 8) * Math.PI), attack: 0.02, release: 0.035 }
  )),

  // The vacuum cleaner says no: two small notes down, of a creature with a very small loudspeaker
  beep: () => [
    { freq: hz('E5'), at: 0, length: 0.075, wave: 'triangle', volume: 0.8, attack: 0.006, release: 0.03 },
    { freq: hz('A4'), at: 0.115, length: 0.13, wave: 'triangle', volume: 0.7, attack: 0.006, release: 0.06 },
  ],

  // The switch goes over (snap, then the thock of the box behind it), and a lamp warms up
  lightOn: () => [
    { freq: 1700, at: 0, length: 0.022, wave: 'noise', volume: 1.3, attack: 0.003 },
    ...tok('E4', 0.004, 0.8),
    { freq: hz('G3'), at: 0.08, length: 0.95, volume: 0.5, attack: 0.28, release: 0.6 },
    { freq: hz('D4'), at: 0.12, length: 0.9, volume: 0.42, attack: 0.3, release: 0.55 },
    { freq: hz('G4'), at: 0.18, length: 0.85, volume: 0.34, attack: 0.3, release: 0.5 },
  ],
  // Ends on the two notes of the hour the other way round: the clock comes down, the light goes up
  intro: () => run(glass, ['G4', 'D5', 'C5', 'G5'], 0.2),
  press: ({ nth }) => [
    { freq: hz(inTurn(['G4', 'A4', 'E4'], nth)), at: 0, length: 0.06, attack: 0.005 },
    { freq: 800, at: 0, length: 0.012, wave: 'noise', volume: 0.5, attack: 0.004 },
  ],
  pause: () => run(bar, ['G4', 'D4'], 0.12),
  resume: () => run(bar, ['D4', 'G4'], 0.12),
  tick: () => tok('C5', 0),

  // The four of the home screen. "Mi", up and wide open, "yav", down and closing again: a cat keeps to no scale
  meow: ({ nth }) => {
    const [from, open, to] = inTurn<readonly [number, number, number]>([[520, 780, 440], [470, 690, 520], [560, 860, 400]], nth);
    const mi = { at: 0, length: 0.17, attack: 0.05, release: 0.06 }, yav = { at: 0.12, length: 0.36, attack: 0.06, release: 0.24 };
    return [
      { freq: from, to: open, wave: 'triangle', ...mi }, { freq: from * 2, to: open * 2, volume: 0.2, ...mi },
      { freq: open, to, wave: 'triangle', ...yav }, { freq: open * 2, to: to * 2, volume: 0.18, ...yav },
    ];
  },
  // Breath in, breath out: a low flutter, a little deeper on the way out
  purr: () => Array.from({ length: 14 }, (_, i): Note => {
    const out = i >= 7;
    return { freq: out ? 172 : 196, to: out ? 150 : 176, at: i * 0.062 + (out ? 0.09 : 0), length: 0.056, wave: 'triangle', volume: 0.55 + 0.45 * Math.sin((((i % 7) + 0.5) / 7) * Math.PI), attack: 0.018, release: 0.03 };
  }),
  // The foghorn's little sister, on the boat: short, higher, and twice
  toot: () => [0, 0.34].flatMap((at, i): Note[] => {
    const held = { at, length: i ? 0.5 : 0.24, attack: 0.05, release: 0.14 };
    return [{ freq: hz('A3'), wave: 'triangle', volume: 0.7, ...held }, { freq: hz('E4'), volume: 0.6, ...held }];
  }),
  // The rubber duck at home: squeezed, let go, and the air that does it. Never pressed twice in the same way
  squeak: ({ nth }) => {
    const f = 760 * inTurn([1, 1.07, 0.93, 1.03, 0.89, 1.1], nth);
    const squeezed = { at: 0, length: 0.075, attack: 0.014, release: 0.035 }, freed = { at: 0.062, length: 0.15, attack: 0.016, release: 0.1 };
    return [
      { freq: f, to: f * 1.5, wave: 'triangle', ...squeezed },
      { freq: f * 1.46, to: f * 0.88, wave: 'triangle', volume: 0.85, ...freed },
      { freq: f * 2.9, to: f * 1.8, volume: 0.13, ...freed },
      { freq: 2300, at: 0, length: 0.17, wave: 'noise', volume: 0.3, attack: 0.02, release: 0.1 },
    ];
  },
  // A small fish falls back into the sea: the water closes over it, with a bubble that comes up after
  plop: ({ nth }) => {
    const f = 430 * inTurn([1, 1.12, 0.9, 1.06], nth);
    return [
      { freq: f, to: f * 0.46, at: 0, length: 0.11, attack: 0.012, release: 0.07 },
      { freq: f * 0.8, to: f * 1.5, at: 0.085, length: 0.075, volume: 0.42, attack: 0.018, release: 0.045 },
      { freq: 950, at: 0, length: 0.17, wave: 'noise', volume: 0.45, attack: 0.02, release: 0.13 },
    ];
  },
  // What a lantern finds out about a machine: four ways to move again, as in the picture. One dead
  // knock, and nothing comes back
  showsStopped: () => [...tok('C4', 0), ...tok('A3', 0.24, 0.45)],
  // Something shiny that does not belong there, and what comes out of it
  showsNew: () => [...run(glass, ['A5', 'E5'], 0.09, { volume: 0.7, length: 0.32 }), { freq: 1200, at: 0.06, length: 0.3, wave: 'noise', volume: 0.5, attack: 0.04, release: 0.2 }],
  // Too quick, and it does not get anywhere
  showsMuch: () => run(bar, ['D4', 'G4', 'D4', 'G4', 'D4', 'A4'], 0.075, { length: 0.14, volume: 0.8 }),
  // All as it should be
  showsNothing: () => run(hush, ['E4', 'C5'], 0.16, { length: 0.6 }),
  // A team's floor. Something is lifted off its shelf: wood lets go of wood, and it is lighter than it looked
  taken: ({ nth }) => [...tok(inTurn<Pitch>(['E4', 'G4', 'D4'], nth), 0, 0.8), ...hush(inTurn<Pitch>(['A4', 'C5', 'G4'], nth), 0.05, { volume: 0.4, length: 0.3 })],
  // A part goes home: it slides, and clicks in
  fitted: () => [{ freq: 700, at: 0, length: 0.16, wave: 'noise', volume: 0.7, attack: 0.05, release: 0.06 }, ...tok('C4', 0.16), ...bar('G4', 0.17, { volume: 0.7, length: 0.35 }), ...bar('C5', 0.26, { volume: 0.7, length: 0.4 })],
  // A small weight on a string: down it goes, and swings
  lost: () => [...tok('E4', 0, 0.7), ...run(hush, ['D4', 'A3'], 0.12, { length: 0.4 }, 0.04)],
  // It leaves two hands, is in the air, and lands in two others: the one bright note is where it lands
  passed: () => [
    { freq: 900, at: 0, length: 0.4, wave: 'noise', volume: 1.6, attack: 0.12, release: 0.14 },
    ...tok('G4', 0.4, 0.5), ...bar('C5', 0.4, { volume: 0.5, length: 0.3 }), ...glass('G5', 0.4, { volume: 0.9, length: 0.9 }),
  ],
  // Another lamp of the streak: every one a step higher than the last
  streak: (ask) => [...tok('C4', 0, 0.4), ...glass(up('C5', stepsOf(ask)), 0.03, { length: 0.8 })],
  // All of them go, one after the other, and nobody is told off
  streakOut: () => run(hush, ['A4', 'E4', 'D4'], 0.09, { length: 0.4 }),
  // Hu, huu: breath over the neck of a bottle
  owl: () => ([['E4', 0, 0.17, 1], ['D4', 0.26, 0.5, 0.9]] as const).flatMap(([pitch, at, length, volume]): Note[] => [
    { freq: hz(pitch), at, length, volume, attack: 0.06, release: length * 0.55 },
    { freq: hz(pitch) * 2, at, length: length * 0.8, volume: volume * 0.12, attack: 0.07, release: length * 0.4 },
    { freq: 620, at, length, wave: 'noise', volume: volume * 0.16, attack: 0.06, release: length * 0.5 },
  ]),
  // Wheels, wall, and the chair that goes on turning
  bump: () => [...tok('C4', 0, 0.8), { freq: 420, at: 0, length: 0.2, wave: 'noise', volume: 1.2, attack: 0.008 }, ...run(bar, ['A4', 'E4', 'C4'], 0.09, { volume: 0.6, length: 0.22 }, 0.1)],
  // Nothing while the stamp hangs in the air; it comes down; and somebody slides over the carpet to the lift
  thrownOut: () => [
    ...tok('G3', 0.24, 0.8), ...bar('C4', 0.24, { volume: 0.7, length: 0.5 }), ...bar('G4', 0.24, { volume: 0.4, length: 0.4 }), { freq: 420, at: 0.24, length: 0.07, wave: 'noise', volume: 1, attack: 0.006 },
    { freq: 760, at: 0.42, length: 0.6, wave: 'noise', volume: 1.1, attack: 0.14, release: 0.3 }, ...tok('D4', 1.1, 0.5),
  ],
  // Two leaves of steel on felt, and they touch
  doors: () => [{ freq: 640, at: 0, length: 0.26, wave: 'noise', volume: 1, attack: 0.07, release: 0.1 }, ...tok('D4', 0.27, 0.7)],
  // A motor far below the floor, which one feels more than hears: it goes the way we go
  rideUp: () => hum(['C3', 'E3', 'G3']),
  rideDown: () => hum(['G3', 'E3', 'C3']),
  // Here: one soft bar, and the doors
  arrived: () => [...bar('G4', 0, { volume: 0.6, length: 0.5 }), ...glass('C5', 0.1, { volume: 0.7, length: 0.8 }), { freq: 640, at: 0.12, length: 0.24, wave: 'noise', volume: 0.6, attack: 0.07, release: 0.1 }],
  // A small switch somewhere behind glass
  lamp: ({ nth }) => {
    const pitch = inTurn<Pitch>(['E5', 'G5', 'D5', 'A5', 'C5'], nth);
    return [...tok(pitch, 0, 0.8), ...glass(pitch, 0.02, { volume: 0.25, length: 0.4 })];
  },
};

/**
 * What each sound is for. A signal is one without which nobody can play in time: something waits for an answer, or it
 * begins, or it is over. Everything else is colour. In a meeting only signals are heard (sound.ts). A moment that
 * borrows a sound for something else says so itself (`About.signal`).
 */
export const PURPOSE: Readonly<Record<SoundName, 'signal' | 'colour'>> = {
  // Somebody waits for an answer
  alarm: 'signal', radio: 'signal', chain: 'signal',
  // It is over
  win: 'signal', lose: 'signal',
  // What became of it; the picture says so as well
  hurry: 'colour', correct: 'colour', wrong: 'colour', timeout: 'colour', chainSolved: 'colour',
  didRestart: 'colour', didRollback: 'colour', didScale: 'colour', didIgnore: 'colour', didGull: 'colour',
  rest: 'colour', hour: 'colour', foghorn: 'colour', lightOn: 'colour', intro: 'colour', press: 'colour', pause: 'colour', resume: 'colour', tick: 'colour',
  meow: 'colour', purr: 'colour', toot: 'colour', lamp: 'colour', squeak: 'colour', plop: 'colour',
  taken: 'colour', fitted: 'colour', lost: 'colour', passed: 'colour', streak: 'colour', streakOut: 'colour', owl: 'colour', bump: 'colour', thrownOut: 'colour',
  doors: 'colour', rideUp: 'colour', rideDown: 'colour', arrived: 'colour', phone: 'colour', ding: 'colour', bell: 'colour', grumble: 'colour', beep: 'colour',
  showsStopped: 'colour', showsNew: 'colour', showsMuch: 'colour', showsNothing: 'colour',
};

/** In a meeting: nothing begins after this, and nothing sounds after that, in seconds. */
const BRIEF = { starts: 0.5, ends: 0.85 } as const;
/** The beginning of a sound, by which it is known, and each of its notes cut to two thirds. */
export const brief = (notes: readonly Note[]): readonly Note[] => notes.filter(({ at }) => at <= BRIEF.starts).map((note) => {
  const length = Math.min(note.length, Math.max(0.09, note.length * 0.65), BRIEF.ends - note.at);
  const { attack = 0.008, release } = note;
  return { ...note, length, attack: Math.min(attack, length * 0.4), ...(release === undefined ? {} : { release: Math.min(release, length * 0.5) }) };
});

/**
 * How loud each sound is. Nobody set these by ear: `scripts/measure-sound.ts` says what they
 * give. Measure again after touching a sound.
 */
export const LEVEL: Readonly<Record<SoundName, number>> = {
  alarm: 0.113, hurry: 0.106, correct: 0.09, wrong: 0.191, timeout: 0.092, rest: 0.096, hour: 0.09, chain: 0.098, chainSolved: 0.097,
  win: 0.084, lose: 0.104, foghorn: 0.083, radio: 0.285, didRestart: 0.127, didRollback: 0.128, didScale: 0.084, didIgnore: 0.328, didGull: 0.159,
  lightOn: 0.115, intro: 0.098, press: 0.073, pause: 0.093, resume: 0.092, tick: 0.059,
  // Quieter than what matters: nobody is waiting for these
  meow: 0.042, purr: 0.06, toot: 0.039, lamp: 0.053, squeak: 0.026, plop: 0.025,
  taken: 0.075, fitted: 0.12, lost: 0.09, passed: 0.12, streak: 0.05, streakOut: 0.087, owl: 0.076, bump: 0.14, thrownOut: 0.165,
  doors: 0.09, rideUp: 0.03, rideDown: 0.03, arrived: 0.09, phone: 0.05, ding: 0.024, bell: 0.085, grumble: 0.042, beep: 0.051,
  showsStopped: 0.09, showsNew: 0.05, showsMuch: 0.05, showsNothing: 0.05,
};

// --- The ground under it all ---------------------------------------------------------

/** Hiss with the top taken off, which comes and goes. */
export interface Layer {
  /** Nothing is left above this. */
  readonly below: number;
  readonly level: number;
  /** How often it swells, in Hz, and by how much of its level. Two that do not fit together never repeat. */
  readonly swells: readonly (readonly [rate: number, depth: number])[];
}

/** The night around each place, by the id of its setting. Much quieter than any sound; measured as well. */
export const BEDS: Readonly<Record<string, readonly Layer[]>> = {
  // A city far below, and the ventilation, which never quite stays the same
  office: [
    { below: 240, level: 0.07, swells: [[0.043, 0.3]] },
    { below: 520, level: 0.022, swells: [[0.071, 0.2]] },
  ],
  // Waves, and the foam that runs up after them
  lighthouse: [
    { below: 380, level: 0.066, swells: [[0.125, 0.4], [0.077, 0.2]] },
    { below: 900, level: 0.012, swells: [[0.125, 0.75]] },
  ],
};

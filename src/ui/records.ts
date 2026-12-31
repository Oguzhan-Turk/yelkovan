import type { RecordId } from '../meta/record';
import type { Layer, Note } from './instruments';

export type { RecordId };

/**
 * What lies on the record player at home, as data: like the game's own sounds, it is made of
 * notes and never of a file. How it is played is in sound.ts. A second record is one more entry, and its name in meta/record.ts.
 */
export interface Disc {
  /** The colour of the paper in the middle. */
  readonly label: string;
  /** One time round, seconds. What still rings then rings on into the next. */
  readonly seconds: number;
  /** Everything of it, against a sound that is played once. */
  readonly level: number;
  /** The needle on the vinyl, for as long as it is down. */
  readonly surface: Layer;
  /** `nth`: how many times it has been round before. */
  readonly notes: (nth: number) => readonly Note[];
}

// --- The night shift -----------------------------------------------------------------

/** The game's scale (instruments.ts) with F and B added: they only ever sound inside the chords, or pass by. */
const SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as const;
type Pitch = `${keyof typeof SEMITONES}${2 | 3 | 4 | 5}`;
const hz = (pitch: Pitch): number => 440 * 2 ** ((SEMITONES[pitch[0] as keyof typeof SEMITONES] - 9 + 12 * (Number(pitch[1]) - 4)) / 12);

/** As slow as somebody breathing who is nearly asleep. */
const BEAT = 60 / 56;
const BAR = 4 * BEAT;

/** An old electric piano behind a closed door: a round tone, and an octave above it that is gone sooner. */
const key = (pitch: Pitch, at: number, length: number, volume: number): Note[] => [
  { freq: hz(pitch), at, length, volume, attack: 0.018 },
  { freq: hz(pitch) * 2, at, length: length * 0.45, volume: volume * 0.2, attack: 0.012 },
];
/** A bass that is stroked, not struck; the octave is for speakers that have no low notes. */
const low = (pitch: Pitch, at: number, length: number, volume: number): Note[] => [
  { freq: hz(pitch), at, length, volume, attack: 0.05 },
  { freq: hz(pitch) * 2, at, length: length * 0.7, volume: volume * 0.3, attack: 0.05 },
];
/** What is left in the room of a chord once the hand is off it: it comes slowly, and goes over into the next. */
const air = (pitch: Pitch, at: number, volume: number): Note => ({ freq: hz(pitch), at: at + 0.1, length: BAR + 0.9, volume, attack: 1.4, release: 1.3 });
/** Somebody turns over in bed: the only drum there is. */
const brush = (at: number, volume: number): Note => ({ freq: 820, at, length: 0.26, wave: 'noise', volume, attack: 0.05, release: 0.18 });

/** Bass and chord of each bar. The last bass is half a step under the first: it leans over the end into the beginning. */
const BARS: readonly { readonly bass: Pitch; readonly chord: readonly Pitch[] }[] = [
  { bass: 'F2', chord: ['A3', 'C4', 'E4', 'G4'] },
  { bass: 'E2', chord: ['G3', 'B3', 'D4', 'G4'] },
  { bass: 'D3', chord: ['F3', 'A3', 'C4', 'E4'] },
  { bass: 'C3', chord: ['G3', 'B3', 'E4'] },
  { bass: 'F2', chord: ['A3', 'C4', 'E4', 'G4'] },
  { bass: 'G2', chord: ['F3', 'A3', 'C4', 'E4'] },
  { bass: 'A2', chord: ['G3', 'C4', 'E4'] },
  { bass: 'E2', chord: ['G3', 'C4', 'D4'] },
];

type Tune = readonly (readonly [bar: number, beat: number, pitch: Pitch, beats: number])[];
/** It asks, and lets the question hang. */
const ASKS: Tune = [
  [0, 1, 'C5', 1.5], [0, 2, 'E5', 3], [1, 1.5, 'D5', 1], [1, 2, 'B4', 3],
  [2, 1, 'A4', 1], [2, 1.5, 'C5', 1.5], [2, 2.5, 'E5', 2.5], [3, 1, 'D5', 1.5], [3, 2, 'G4', 3.5],
];
/** The same steps a little higher, and home without saying the last word. */
const ANSWERS: Tune = [
  [4, 1, 'C5', 1.5], [4, 2, 'E5', 1.5], [4, 3, 'G5', 3], [5, 1.5, 'E5', 1.5], [5, 2.5, 'D5', 2.5],
  [6, 1, 'C5', 1.5], [6, 2, 'A4', 3.5], [7, 2, 'G4', 4],
];
/** Every other time round nobody asks: a few notes from far off, and room to think. */
const RESTS: Tune = [[1, 2, 'G4', 3], [3, 2, 'E4', 3]];

/** Dust and one or two scratches. Spread without a pattern, but the same every time round: it is the same record. */
const crackle = (seconds: number): Note[] => Array.from({ length: Math.round(seconds * 1.1) }, (_, i) => ({
  freq: 1500 + 900 * ((i * 0.7549) % 1), at: ((i + 0.5 + ((i * 0.6180) % 1) * 0.9) / Math.round(seconds * 1.1)) * (seconds - 1),
  length: 0.014, wave: 'noise', volume: 0.35 + 0.65 * ((i * 0.4142 + 0.3) % 1) ** 3, attack: 0.004, release: 0.007,
}));

function nightShift(nth: number): readonly Note[] {
  const at = (bar: number, beat: number): number => bar * BAR + beat * BEAT;
  return [
    ...BARS.flatMap(({ bass, chord }, bar) => [
      ...low(bass, at(bar, 0), 3.4 * BEAT, 0.5), ...low(bass, at(bar, 2.5), 2 * BEAT, 0.34),
      // Rolled from below, as a hand does it that is in no hurry, and touched once more
      ...chord.flatMap((pitch, i) => key(pitch, at(bar, 0) + 0.045 * i, 5 * BEAT, 0.22)),
      ...chord.slice(0, 3).map((pitch) => air(pitch, at(bar, 0), 0.075)),
      ...chord.slice(-2).flatMap((pitch, i) => key(pitch, at(bar, 2.5) + 0.03 * i, 2.5 * BEAT, 0.13)),
      brush(at(bar, 1), 0.16), brush(at(bar, 3), 0.2),
    ]),
    ...[...(nth % 2 === 0 ? ASKS : RESTS), ...ANSWERS].flatMap(([bar, beat, pitch, beats]) => key(pitch, at(bar, beat), (beats + 1) * BEAT, 0.36)),
    ...crackle(BARS.length * BAR),
  ];
}

export const RECORDS = {
  nightShift: { label: '#e2655a', seconds: BARS.length * BAR, level: 0.066, surface: { below: 1400, level: 0.13, swells: [[0.55, 0.12]] }, notes: nightShift },
} as const satisfies Readonly<Record<RecordId, Disc>>;

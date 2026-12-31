import { hexToRgb, mix, type Rgb } from './scene/paint';

/**
 * The sky over the town goes by the clock on the wall. It is never day: during working hours
 * there is a long dusk, in the evening the blue hour, and then the night the town was painted
 * for. Pure: a time in, colours out.
 *
 * The four decisions of docs/yonetmen.md:
 *  - motion: none that could be seen, it takes an hour from one to the next;
 *  - light: the sun has gone down behind the hills and burns on along the horizon. What stands
 *    in front of it is dark against it, so the town keeps its own colours; lamps say less while
 *    there is light, and the lighthouse too;
 *  - camera: none;
 *  - sound: none.
 */
export interface Sky {
  /** From above down to the horizon, at STOPS. */
  readonly air: readonly Rgb[];
  /** Where the sun went down: how much of that is left, 0..1, and its colour. */
  readonly afterglow: number;
  readonly ember: Rgb;
  /** The same on the water. */
  readonly blaze: Rgb;
  /** Long clouds, 0..1: what they are made of, and where the light from below catches them. */
  readonly clouds: number;
  readonly cloud: Rgb;
  readonly lining: Rgb;
  /** How many stars have come out, and how much the moon has to say, 0..1. */
  readonly stars: number;
  readonly moon: number;
  /** The far hills and the near ones, the land behind the quay from the hills to us, and the rows of houses, the farthest first: wall and window. */
  readonly hills: readonly Rgb[];
  readonly land: readonly Rgb[];
  readonly walls: readonly Rgb[];
  readonly panes: readonly Rgb[];
  /** From the horizon to our feet, at WATER; the mist at its end, and how thick; what glints on it. */
  readonly sea: readonly Rgb[];
  readonly mist: Rgb;
  readonly haze: number;
  readonly glint: Rgb;
  /** How far lamps shine beyond themselves, and how much of the beam of the lighthouse is seen, 0..1. */
  readonly lamps: number;
  readonly beam: number;
}

export const STOPS = [0, 0.45, 0.8, 0.93, 1] as const;
export const WATER = [0, 0.12, 0.42, 1] as const;

const all = (...hex: readonly string[]): readonly Rgb[] => hex.map(hexToRgb);

export const NIGHT: Sky = {
  air: all('#060917', '#0e1636', '#1d2b5c', '#303b6e', '#3a4378'),
  afterglow: 0, ember: hexToRgb('#ffb070'), blaze: hexToRgb('#ff8a5c'),
  clouds: 0, cloud: hexToRgb('#2a3466'), lining: hexToRgb('#46548c'),
  stars: 1, moon: 1,
  hills: all('#2b3668', '#202b59'),
  land: all('#202b59', '#151d3c'),
  walls: all('#1a2650', '#141d40', '#0e1531'),
  panes: all('#22305f', '#1f2b56', '#1a2549'),
  sea: all('#2b4a80', '#1f4075', '#12305a', '#081730'),
  mist: [120, 138, 204], haze: 0.26, glint: [142, 184, 224],
  lamps: 1, beam: 1,
};

/** Between dog and wolf: everything is blue, and the last of the day lies on the hills. */
export const BLUE: Sky = {
  air: all('#0e1a4c', '#21408a', '#4a6fb8', '#8794c8', '#c8a3b8'),
  afterglow: 0.42, ember: hexToRgb('#f0a58e'), blaze: hexToRgb('#d88a9a'),
  clouds: 0.55, cloud: hexToRgb('#33498c'), lining: hexToRgb('#8f86b8'),
  stars: 0.5, moon: 0.9,
  hills: all('#46568f', '#2f3f78'),
  land: all('#2c3a71', '#1a2448'),
  walls: all('#243467', '#1b2852', '#131c3e'),
  panes: all('#2d4079', '#263667', '#202d57'),
  sea: all('#6f86bd', '#4668a8', '#234a86', '#0d2148'),
  mist: [160, 160, 214], haze: 0.3, glint: [170, 198, 236],
  lamps: 0.92, beam: 0.85,
};

/** The long dusk of the working day. */
export const DUSK: Sky = {
  air: all('#1d2a63', '#4a5199', '#a3719f', '#e8917c', '#ffc387'),
  afterglow: 1, ember: hexToRgb('#ffcf86'), blaze: hexToRgb('#ff8456'),
  clouds: 1, cloud: hexToRgb('#84619c'), lining: hexToRgb('#ffb38a'),
  stars: 0.2, moon: 0.85,
  hills: all('#8a5f8c', '#5a4a80'),
  land: all('#534678', '#29284f'),
  walls: all('#4a4178', '#322f60', '#1f2148'),
  panes: all('#5a4c84', '#3f3a6e', '#2b2b57'),
  sea: all('#eaa084', '#a8769c', '#4a5591', '#17255a'),
  mist: [255, 190, 150], haze: 0.34, glint: [246, 190, 176],
  lamps: 0.72, beam: 0.55,
};

export const mixRgb = (a: Rgb, b: Rgb, k: number): Rgb => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

/** Every colour and every measure on its way from one sky to another. */
export function mixSky(from: Sky, to: Sky, k: number): Sky {
  if (k <= 0) return from;
  if (k >= 1) return to;
  const entries = (Object.keys(from) as (keyof Sky)[]).map((name) => {
    const [a, b] = [from[name], to[name]];
    if (typeof a === 'number') return [name, mix(a, b as number, k)];
    if (typeof a[0] === 'number') return [name, mixRgb(a as Rgb, b as Rgb, k)];
    return [name, (a as readonly Rgb[]).map((c, i) => mixRgb(c, (b as readonly Rgb[])[i]!, k))];
  });
  return Object.fromEntries(entries) as unknown as Sky;
}

/** By which hour the sky has become what; in between it is on its way. */
const DAY: readonly (readonly [hour: number, sky: Sky])[] = [
  [0, NIGHT], [6, NIGHT], [7, BLUE], [8.5, DUSK], [17.5, DUSK], [19, BLUE], [20.5, BLUE], [22, NIGHT], [24, NIGHT],
];

/** The minute of the day by the clock of whoever looks. Nobody sees what changes within one, and what stands still can stay painted. */
export const skyStep = (date: Date): number => date.getHours() * 60 + date.getMinutes();

export function skyAt(date: Date): Sky {
  const hour = skyStep(date) / 60;
  const next = DAY.findIndex(([h]) => h > hour);
  const [[from, before], [to, after]] = [DAY[next - 1]!, DAY[next]!];
  if (before === after) return after;
  const k = (hour - from) / (to - from);
  return mixSky(before, after, k * k * (3 - 2 * k));
}

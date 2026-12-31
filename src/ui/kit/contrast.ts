import { hexToRgb, type Rgb } from '../scene/paint';
import { flush, tone } from './light';

/**
 * Hair and a beard have to be told from the skin they lie on, whoever chooses what in the mirror, also on a head of twenty
 * pixels. Where the two are too near each other the hair moves away from the skin, darker or lighter but in its own hue,
 * and where that is not enough there is an edge between them: a gleam between dark and darker, else a shadow.
 */

/** Lightness and the two axes of colour, in which equal steps look equal (Oklab). */
type Lab = readonly [l: number, a: number, b: number];
const linear = (v: number): number => (v <= 10.31 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const encoded = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
function labOf(color: string): Lab {
  const [r, g, b] = hexToRgb(color).map(linear) as unknown as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function hexOf([L, A, B]: Lab): string {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return `#${rgb.map((v) => encoded(v).toString(16).padStart(2, '0')).join('')}`;
}

/** How far apart two colours look: 0 for the same, 1 from black to white. */
export function apart(one: string, other: string): number {
  const [a, b] = [labOf(one), labOf(other)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** So far apart they are two things without any help: in the light less is enough. */
export const clearOn = (skin: string): number => (labOf(skin)[0] > 0.7 ? 0.14 : 0.2);
/** Hair goes no further than this from what was chosen, or it would be another colour. */
const MOST = 0.11;
/** On skin darker than this the edge of still darker hair is the gleam. */
const DARK = 0.55;

export interface HairOnSkin {
  readonly color: string;
  /** Of the line where they meet; null: they need none. */
  readonly edge: string | null;
}
const known = new Map<string, HairOnSkin>();

export function hairOn(skin: string, hair: string): HairOnSkin {
  const key = `${skin}${hair}`;
  let made = known.get(key);
  if (!made) known.set(key, (made = meet(skin, hair)));
  return made;
}
function meet(skin: string, hair: string): HairOnSkin {
  const [near, clear] = [apart(skin, hair), clearOn(skin)];
  if (near >= clear) return { color: hair, edge: null };
  const [[under], [l, a, b]] = [labOf(skin), labOf(hair)];
  const away = l < under ? -1 : 1;
  const to = Math.min(0.96, Math.max(0.2, l + away * Math.min(MOST, clear - near + 0.02)));
  // The lighter, the more colour: brown would turn into skin otherwise
  const more = Math.max(1, to / l);
  const color = hexOf([to, a * more, b * more]);
  if (apart(skin, color) >= clear) return { color, edge: null };
  return { color, edge: under < DARK ? tone(skin, away > 0 ? -0.42 : 0.2) : flush(skin, 0.36) };
}

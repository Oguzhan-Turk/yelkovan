/**
 * Badge emblems: enamel pins drawn as inline SVG.
 *
 * Everything up to `createBadgeArt` is a pure description (plain objects), so it can be tested without a DOM.
 * To add a badge, add one entry to EMBLEMS. Glyphs are drawn on a 100×100 grid around (50, 50);
 * what lies within 38 units of the centre is visible on every shape. Backdrops should fill the grid.
 */

export interface BadgeArtOptions {
  /** Same silhouette in dark metal; the glyph is not in the markup at all. */
  readonly locked?: boolean;
  /** Just earned: adds `badge-art--fresh` and a `<g class="badge-art__shine">` light band to animate from CSS. */
  readonly fresh?: boolean;
  /** Width and height in pixels. */
  readonly size?: number;
  /** Accessible name. Without it the emblem is decorative and hidden from assistive technology. */
  readonly title?: string;
  /** Goes into the gradient ids. Only needed when the same badge in the same state is on the page twice. */
  readonly key?: string;
}

export interface ArtNode {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, string | number>>;
  readonly children?: readonly ArtNode[];
  readonly text?: string;
}

type Attrs = ArtNode['attrs'];
type Art = readonly ArtNode[];
type Pair = readonly [top: string, bottom: string];

// --- Palette ----------------------------------------------------------------

const INK = '#141a2c';
const CREAM = '#fff3d9';
const AMBER = '#ffc548';
const HONEY = '#d98f1f';
const RED = '#f4574e';
const GREEN = '#2fae78';
const BLUE = '#57b8ff';
const WHITE = '#ffffff';

interface Metal {
  /** Rim gradient from the lit corner to the far one. */
  readonly rim: readonly string[];
  readonly light: string;
  readonly edge: string;
}

const METALS = {
  bronze: { rim: ['#ffd9b5', '#cf8a52', '#8a4f28', '#c98550'], light: '#ffdcbc', edge: '#48250f' },
  silver: { rim: ['#ffffff', '#c3cddd', '#75839b', '#ccd6e6'], light: '#ffffff', edge: '#333d51' },
  gold: { rim: ['#fff6cf', '#fbc64f', '#b87413', '#f7c457'], light: '#fff3bf', edge: '#5a3505' },
  /** The step after gold: northern lights caught in metal. */
  aurora: { rim: ['#d9fff4', '#6fe3d0', '#8d7bff', '#ff9fd0'], light: '#f4ffff', edge: '#2a2162' },
  iron: { rim: ['#4b576d', '#323c50', '#212a3b', '#353f54'], light: '#5d6a82', edge: '#0d121d' },
} satisfies Record<string, Metal>;

const ENAMELS = {
  night: ['#35488a', '#161f45'],
  dawn: ['#3b3f8f', '#ff9a5a'],
  violet: ['#8f6be0', '#472c8c'],
  plum: ['#a04f8e', '#4f1f52'],
  teal: ['#27a59b', '#0d4f5c'],
  sea: ['#2b7fb8', '#123a6b'],
  green: ['#43b57c', '#14583f'],
  red: ['#dd4f4b', '#7a1a2c'],
  coffee: ['#a9683f', '#4f2817'],
  ice: ['#8fd6f2', '#2c78b0'],
  fog: ['#6d8798', '#2f4357'],
  storm: ['#48587f', '#1b2445'],
  locked: ['#1e2738', '#141b29'],
} satisfies Record<string, Pair>;

// --- Drawing helpers --------------------------------------------------------

const n = (value: number): number => Math.round(value * 10) / 10;
const el = (tag: string, attrs: Attrs, children?: Art): ArtNode => (children ? { tag, attrs, children } : { tag, attrs });
const group = (attrs: Attrs, children: Art): ArtNode => el('g', attrs, children);
const turn = (degrees: number, children: Art): ArtNode => group({ transform: `rotate(${degrees} 50 50)` }, children);

const p = (d: string, fill: string, more: Attrs = {}): ArtNode => el('path', { d, fill, ...more });
const c = (cx: number, cy: number, r: number, fill: string, more: Attrs = {}): ArtNode => el('circle', { cx, cy, r, fill, ...more });
const r = (x: number, y: number, width: number, height: number, rx: number, fill: string): ArtNode =>
  el('rect', { x, y, width, height, rx, fill });
const line = (d: string, stroke: string, width: number, more: Attrs = {}): ArtNode =>
  el('path', { d, fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': 'round', ...more });
/** A line with the dark contour the filled parts get from their group. */
const cord = (d: string, stroke: string, width: number): Art => [line(d, INK, width + 5), line(d, stroke, width)];
/** No contour: for details inside a part. */
const FLAT: Attrs = { stroke: 'none' };

const at = (cx: number, cy: number, radius: number, degrees: number): string => {
  const a = ((degrees - 90) * Math.PI) / 180;
  return `${n(cx + radius * Math.cos(a))} ${n(cy + radius * Math.sin(a))}`;
};
const starPath = (cx: number, cy: number, points: number, outer: number, inner: number): string =>
  `M${Array.from({ length: points * 2 }, (_, i) => at(cx, cy, i % 2 ? inner : outer, (180 / points) * i)).join('L')}Z`;
const star = (cx: number, cy: number, radius: number, fill: string): ArtNode => p(starPath(cx, cy, 5, radius, radius * 0.48), fill);
const spark = (cx: number, cy: number, s: number, fill = WHITE): ArtNode => p(starPath(cx, cy, 4, s, s * 0.34), fill);
/** Short strokes pointing away from a centre; 0° is up. */
const rays = (cx: number, cy: number, from: number, to: number, angles: readonly number[], stroke: string, width: number): ArtNode =>
  line(angles.map((a) => `M${at(cx, cy, from, a)}L${at(cx, cy, to, a)}`).join(''), stroke, width);

/** Numerals as strokes on a 12×20 grid, so they look the same on every device. */
const NUMERALS: Readonly<Record<string, string>> = {
  0: 'M0 6a6 6 0 0 1 12 0v8a6 6 0 0 1-12 0z',
  1: 'M2 4.5L8 0V20',
  2: 'M0 5.5A6 5.6 0 0 1 12 6C12 11 3 14 0 20H12',
  3: 'M1 0H11L5.5 7.6A6.3 6.3 0 1 1 0 16.8',
  7: 'M0 0H12L4.5 20',
};
function numeral(value: string, cx: number, cy: number, height: number, fill: string): ArtNode {
  const k = height / 20;
  const digits = [...value].map((digit, i) => el('path', { d: NUMERALS[digit] ?? '', ...(i ? { transform: `translate(${i * 19} 0)` } : {}) }));
  const width = value.length * 19 - 7;
  return group(
    { transform: `translate(${n(cx - (width * k) / 2)} ${n(cy - height / 2)}) scale(${k})`, fill: 'none', 'stroke-linecap': 'round' },
    [group({ stroke: INK, 'stroke-width': 10.5 }, digits), group({ stroke: fill, 'stroke-width': 5.4 }, digits)],
  );
}

// --- Shapes -----------------------------------------------------------------

interface Shape {
  /** Outline of the metal body, the enamel field and the line halfway between them. All start at the top, clockwise. */
  readonly body: string;
  readonly face: string;
  readonly ring: string;
  /** Moves the 100×100 glyph grid onto the enamel. */
  readonly fit?: string;
  /** Dash pattern of dots on the rim, for shapes that always have them. */
  readonly rivets?: string;
  /** Drawn behind the body: ribbon, hanger, sun burst. Part of the silhouette. */
  readonly back?: (metal: Metal, rim: string, cloth: Pair, grand: boolean) => Art;
}

const disc = (radius: number, cy = 50): string =>
  `M50 ${n(cy - radius)}a${radius} ${radius} 0 1 1 0 ${radius * 2} ${radius} ${radius} 0 0 1 0-${radius * 2}z`;
/** Scales a path that uses absolute commands only. */
const scaled = (d: string, k: number, cx: number, cy: number): string =>
  d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x: string, y: string) => `${n(cx + (Number(x) - cx) * k)} ${n(cy + (Number(y) - cy) * k)}`);
const nested = (body: string, k: number, cy: number): Pick<Shape, 'body' | 'face' | 'ring'> =>
  ({ body, face: scaled(body, k, 50, cy), ring: scaled(body, (1 + k) / 2, 50, cy) });

const HEXAGON = 'M50 2Q53 2 56 3.7L87 21.6Q92 24.5 92 30.3L92 69.7Q92 75.5 87 78.4L56 96.3Q50 99.7 44 96.3L13 78.4Q8 75.5 8 69.7L8 30.3Q8 24.5 13 21.6L44 3.7Q47 2 50 2Z';
const SHIELD = 'M50 3Q66 13 87 12Q91 12 91 16L91 46C91 70 74 88 50 97C26 88 9 70 9 46L9 16Q9 12 13 12Q34 13 50 3Z';
const PENNANT = 'M50 9L84 9L84 90Q84 95 79 92.5L50 80L21 92.5Q16 95 16 90L16 9Z';
const SCALLOPS = `M${at(50, 50, 43, 0)}${Array.from({ length: 14 }, (_, i) => `A10.5 10.5 0 0 1 ${at(50, 50, 43, ((i + 1) * 360) / 14)}`).join('')}Z`;

const SHAPES = {
  circle: { body: disc(46), face: disc(37.5), ring: disc(42), fit: 'translate(4.5 4.5) scale(.91)' },
  /** A ship's window. */
  porthole: { body: disc(47), face: disc(36), ring: disc(41.5), fit: 'translate(6 6) scale(.88)', rivets: '0 12.5' },
  hexagon: { ...nested(HEXAGON, 0.82, 50), fit: 'translate(5.5 5.5) scale(.89)' },
  shield: { ...nested(SHIELD, 0.82, 49), fit: 'translate(5 2) scale(.9)' },
  rosette: { body: SCALLOPS, face: disc(35), ring: disc(39.5), fit: 'translate(6.5 6.5) scale(.87)' },
  medal: {
    body: disc(34.5, 60), face: disc(28.4, 60), ring: disc(31.5, 60), fit: 'translate(13 23) scale(.74)',
    back: (metal, rim, [light, dark], grand) => [
      p('M25 5H75L64 36H36Z', dark),
      p('M35 5H65L58 36H42Z', light),
      p('M46 5H54L52 36H48Z', metal.light, { opacity: 0.75 }),
      el('rect', { x: 21, y: 1.5, width: 58, height: 8, rx: 3, fill: rim, stroke: metal.edge, 'stroke-width': 1.5 }),
      ...(grand ? [p(starPath(50, 60, 18, 39.4, 32), rim, { stroke: metal.edge, 'stroke-width': 1.2 })] : []),
    ],
  },
  pennant: {
    ...nested(PENNANT, 0.83, 47), fit: 'translate(11.5 7) scale(.77)',
    back: (metal, rim) => [
      el('rect', { x: 7, y: 4, width: 86, height: 9, rx: 4.5, fill: rim, stroke: metal.edge, 'stroke-width': 1.5 }),
    ],
  },
} satisfies Record<string, Shape>;

// --- Glyph parts shared by several emblems ----------------------------------

const crescent = (fill: string): ArtNode => p('M50 14A33 33 0 1 0 82 60A27 27 0 1 1 50 14Z', fill);
const nightSky: Art = [c(72, 26, 2.2, CREAM), c(84, 44, 1.6, CREAM), c(17, 34, 1.8, CREAM), c(82, 72, 2, CREAM)];
const flame = (outer: string, inner: string): Art => [
  p('M53 10C56 26 78 36 78 59A28 28 0 0 1 22 59C22 46 30 39 34 29C38 35 41 38 45 39C42 29 45 18 53 10Z', outer),
  p('M51 38C55 46 67 50 67 63A17 17 0 0 1 33 63C33 54 45 50 51 38Z', inner, FLAT),
];
const calendar: Art = [
  p('M20 32a7 7 0 0 1 7-7h46a7 7 0 0 1 7 7v42a7 7 0 0 1-7 7H27a7 7 0 0 1-7-7z', CREAM),
  p('M20 41v-9a7 7 0 0 1 7-7h46a7 7 0 0 1 7 7v9z', RED),
  ...cord('M36 19V30M64 19V30', CREAM, 5),
];
const lighthouse = (lamp: string): Art => [
  p('M42 41H58L64 84H36Z', CREAM),
  p('M41 49H59L60.5 59H39.6Z', RED, FLAT),
  p('M38.2 69H61.9L63 78H36.9Z', RED, FLAT),
  r(43, 23, 14, 14, 1, lamp),
  p('M39 25L50 13 61 25Z', RED),
  r(37, 35, 26, 7, 2.5, CREAM),
];
/** The building of the team nights, `lit` windows from the top left on. */
const house = (lit: number): Art => [
  line('M66 14V26', CREAM, 4), r(30, 16, 13, 10, 2, '#8f9fd0'),
  r(23, 25, 54, 62, 3, '#5a6ba6'), r(19, 21, 62, 8, 2.5, CREAM),
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => el('rect', { x: 29 + (i % 3) * 15, y: 34 + Math.floor(i / 3) * 14, width: 11, height: 9, rx: 1.5, fill: i < lit ? AMBER : '#2b3766', stroke: 'none' })),
  r(43, 75, 14, 12, 1.5, CREAM),
];
const wave = (y: number, fill: string): ArtNode => p(`M0 ${y}q8.5-7 17 0t17 0 17 0 17 0 17 0 17 0V100H0Z`, fill);
const cloud = (x: number, y: number, fill: string, more: Attrs = {}): ArtNode =>
  p(`M${x} ${y}a9 9 0 0 1 2-17 13 13 0 0 1 24-3 10 10 0 0 1 10 20z`, fill, more);
const wrench = (fill: string): ArtNode =>
  p('M44 37A14 14 0 0 1 41 12V24L50 30 59 24V12A14 14 0 0 1 56 37V82A6 6 0 0 1 44 82Z', fill);

// --- The cabinet ------------------------------------------------------------

interface Emblem {
  readonly shape: keyof typeof SHAPES;
  readonly metal: Exclude<keyof typeof METALS, 'iron'>;
  readonly enamel: Exclude<keyof typeof ENAMELS, 'locked'>;
  /** Backdrop on the enamel, without contours. */
  readonly scene?: Art;
  readonly glyph: Art;
}

const EMBLEMS: Readonly<Record<string, Emblem>> = {
  // Nights in a row: ribbon medals, bronze to aurora
  'uc-gece': { shape: 'medal', metal: 'bronze', enamel: 'night', scene: nightSky, glyph: [crescent('#f0c6a0'), numeral('3', 60, 43, 31, CREAM)] },
  'yedi-gece': { shape: 'medal', metal: 'silver', enamel: 'teal', scene: nightSky, glyph: [crescent('#dfe8f5'), numeral('7', 60, 43, 31, WHITE)] },
  'on-gece': { shape: 'medal', metal: 'gold', enamel: 'red', scene: nightSky, glyph: [crescent(AMBER), numeral('10', 59, 43, 26, CREAM)] },
  'on-bes-gece': {
    shape: 'medal', metal: 'aurora', enamel: 'night',
    scene: [c(50, 46, 36, AMBER), c(38, 24, 5, HONEY, { opacity: 0.5 })],
    glyph: [
      p('M25 22L42 30H58L75 22V60A25 25 0 0 1 25 60Z', '#8a72e8'),
      p('M37 62Q50 54 63 62V74Q50 88 37 74Z', '#c9bcff', FLAT),
      c(38, 45, 11.5, CREAM), c(62, 45, 11.5, CREAM), c(40, 45, 6, INK, FLAT), c(60, 45, 6, INK, FLAT),
      c(42, 43, 2, WHITE, FLAT), c(62, 43, 2, WHITE, FLAT),
      p('M44 52H56L50 63Z', AMBER),
    ],
  },

  // Daily shift: pennants, bronze to aurora
  yoklama: { shape: 'pennant', metal: 'bronze', enamel: 'sea', glyph: [...calendar, line('M36 60L46 70 65 50', GREEN, 9)] },
  'gunun-sabahi': {
    shape: 'pennant', metal: 'silver', enamel: 'violet',
    glyph: [...calendar, p('M35 74a15 15 0 0 1 30 0z', AMBER, FLAT), rays(50, 74, 20, 25, [-72, -36, 0, 36, 72], HONEY, 5)],
  },
  aliskanlik: { shape: 'pennant', metal: 'gold', enamel: 'coffee', glyph: [...flame('#ff7a35', AMBER), numeral('3', 50, 63, 28, WHITE)] },
  'yedi-yirmidort': {
    shape: 'pennant', metal: 'aurora', enamel: 'night',
    scene: [c(50, 50, 41, '#4c63b5'), rays(50, 50, 36, 41, [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330], AMBER, 4)],
    glyph: [...flame('#4fb4ff', '#c8f1ff'), numeral('7', 50, 62, 30, WHITE)],
  },

  // Challenges and rank: shields
  davet: {
    shape: 'shield', metal: 'bronze', enamel: 'violet',
    glyph: [
      p('M18 33a5 5 0 0 1 5-5h54a5 5 0 0 1 5 5v36a5 5 0 0 1-5 5H23a5 5 0 0 1-5-5z', CREAM),
      line('M22 71L40 53M78 71L60 53', '#d9bd8a', 4),
      p('M20 29H80L55 55Q50 60 45 55Z', '#ffe0a6'),
      c(50, 55, 10, RED), star(50, 55, 5.5, CREAM),
    ],
  },
  kapisma: {
    shape: 'shield', metal: 'silver', enamel: 'red',
    glyph: [turn(-42, [wrench(AMBER)]), turn(42, [wrench('#e8eef8')]), c(50, 50, 3.5, INK, FLAT), spark(50, 17, 9)],
  },
  'seri-kapisma': {
    shape: 'shield', metal: 'gold', enamel: 'plum',
    scene: [rays(50, 54, 34, 60, [-75, -50, -25, 0, 25, 50, 75], '#d27cc0', 6)],
    glyph: [
      p('M25 62L18 33 35 45 50 22 65 45 82 33 75 62Z', AMBER), r(24, 62, 52, 12, 4, AMBER),
      c(18, 31, 5, CREAM), c(50, 20, 5.5, CREAM), c(82, 31, 5, CREAM),
      c(50, 52, 5.5, RED), c(36, 68, 3, BLUE, FLAT), c(50, 68, 3, WHITE, FLAT), c(64, 68, 3, BLUE, FLAT),
    ],
  },
  kidemli: {
    shape: 'shield', metal: 'gold', enamel: 'sea',
    glyph: [
      star(50, 24, 15, CREAM),
      ...[42, 55, 68].map((y) => p(`M24 ${y + 9}L50 ${y - 5} 76 ${y + 9}V${y + 17}L50 ${y + 3} 24 ${y + 17}Z`, AMBER)),
    ],
  },

  // Feats of skill: hexagons
  'temiz-saat': {
    shape: 'hexagon', metal: 'silver', enamel: 'green',
    glyph: [
      c(48, 52, 31, CREAM), rays(48, 52, 23, 25.5, [0, 90, 180, 270], INK, 4.5),
      line('M36 52L46 62 63 40', GREEN, 9), spark(77, 26, 14),
    ],
  },
  yirmilik: {
    shape: 'hexagon', metal: 'gold', enamel: 'violet',
    scene: [p(starPath(50, 50, 12, 56, 32), '#b79af5')],
    glyph: [numeral('20', 50, 50, 38, AMBER)],
  },
  domino: {
    shape: 'hexagon', metal: 'silver', enamel: 'sea',
    glyph: [turn(-40, [
      ...cord('M37 37H27A13 13 0 0 0 27 63H37', CREAM, 9), ...cord('M63 37H73A13 13 0 0 1 73 63H63', CREAM, 9),
      ...cord('M50 21V33M50 67V79M37 23L41 31M63 77L59 69', AMBER, 5),
    ])],
  },
  'son-salise': {
    shape: 'hexagon', metal: 'gold', enamel: 'red',
    glyph: [
      r(43, 11, 14, 14, 3, AMBER), ...cord('M73 32L78 27', AMBER, 7), c(50, 54, 32, AMBER), c(50, 54, 24, CREAM),
      p('M50 54L31.4 41A23 23 0 0 1 50 31Z', RED, FLAT), line('M50 54L35 43.5', INK, 5), c(50, 54, 4.5, INK, FLAT),
    ],
  },

  // The desk: round pins
  'ilk-sabah': {
    shape: 'circle', metal: 'bronze', enamel: 'dawn',
    scene: [rays(50, 60, 27, 60, [-75, -45, -15, 15, 45, 75], '#ffd9a0', 7)],
    glyph: [
      c(50, 60, 21, AMBER), p('M0 62H24V54H36V62H64V50H78V62H100V100H0Z', '#24305f'),
      line('M40 71H60M44 79H56', AMBER, 4), r(28, 60, 4, 5, 1, AMBER), r(69, 56, 4, 5, 1, AMBER),
    ],
  },
  barista: {
    shape: 'circle', metal: 'bronze', enamel: 'coffee',
    glyph: [
      ...cord('M66 49H70A8.5 8.5 0 0 1 70 66H64', CREAM, 6),
      p('M22 42H68V63A16 16 0 0 1 52 79H38A16 16 0 0 1 22 63Z', CREAM),
      p('M45 71C33 63 34 53 40 53Q44 53 45 57Q46 53 50 53C56 53 57 63 45 71Z', RED, FLAT),
      line('M28 34q-4-5 0-9t0-9M39.5 34q-4-5 0-9t0-9M51 34q-4-5 0-9t0-9M62.5 34q-4-5 0-9t0-9', CREAM, 5),
    ],
  },
  kafeinsiz: {
    shape: 'circle', metal: 'silver', enamel: 'sea',
    glyph: [
      c(69, 24, 14, AMBER), c(69, 24, 9, '#fff0b8', FLAT),
      p('M22 24H74L65 79A6 6 0 0 1 59 84H37A6 6 0 0 1 31 79Z', '#e6f6ff'),
      p('M28.5 45Q38 39 48 45T67.5 45L62 77A3 3 0 0 1 59 79.5H37A3 3 0 0 1 34 77Z', '#45b0ff', FLAT),
      line('M38 54L40.5 69', WHITE, 5), c(54, 57, 4, WHITE, FLAT), c(50, 70, 3, WHITE, FLAT),
    ],
  },
  koleksiyon: {
    shape: 'circle', metal: 'silver', enamel: 'plum',
    glyph: [
      p('M23 13L41 25H59L77 13V42A29 26 0 0 1 21 42Z', '#f6a955'),
      line('M50 27V33M42 28V32M58 28V32', '#b96a22', 4), c(39, 43, 8, CREAM), c(61, 43, 8, CREAM),
      c(41, 46, 4.5, INK, FLAT), c(59, 46, 4.5, INK, FLAT), p('M46 52H54L50 57Z', RED, FLAT),
      c(50, 73, 17, '#57c7e8'), line('M10 44L18 46M10 55L19 53M90 44L82 46M90 55L81 53', CREAM, 3.5), line('M36 70Q50 60 64 70M35 78Q50 68 66 77M44 87Q52 78 61 84', '#d6f5ff', 3.5),
      c(31, 70, 7, '#f6a955'), c(69, 70, 7, '#f6a955'),
    ],
  },
  'ince-buz': {
    shape: 'circle', metal: 'silver', enamel: 'ice',
    scene: [wave(76, '#1c5c94')],
    glyph: [
      p('M12 76L28 68H74L88 77 76 86H26Z', WHITE), line('M55 70L49 76 56 80 51 85', '#2c78b0', 4),
      turn(10, [
        ...cord('M31 47L22 36M69 47L78 36', INK, 7),
        p('M50 14C64 14 70 28 70 46C70 62 62 70 50 70C38 70 30 62 30 46C30 28 36 14 50 14Z', '#26345f'),
        p('M50 34C60 26 64 38 64 48C64 60 58 66 50 66C42 66 36 60 36 48C36 38 40 26 50 34Z', CREAM, FLAT),
        c(42, 31, 6, WHITE, FLAT), c(58, 31, 6, WHITE, FLAT), c(43, 32, 3.2, INK, FLAT), c(57, 32, 3.2, INK, FLAT), p('M44 38H56L50 46Z', AMBER), r(35, 66, 13, 6, 3, AMBER), r(52, 66, 13, 6, 3, AMBER),
      ]),
    ],
  },

  // Finds and heights: rosettes
  'ilk-surpriz': {
    shape: 'rosette', metal: 'bronze', enamel: 'teal',
    glyph: [
      p('M50 40C28 40 24 18 37 18Q47 18 50 40C53 18 63 18 63 18C76 18 72 40 50 40Z', AMBER),
      r(26, 48, 48, 32, 3, RED), r(21, 38, 58, 14, 4, '#ff7d70'), r(44, 38, 12, 42, 1, AMBER), spark(24, 27, 8), spark(77, 26, 6),
    ],
  },
  'hepsini-gordum': {
    shape: 'rosette', metal: 'gold', enamel: 'violet',
    glyph: [
      rays(50, 60, 34, 41, [-50, -25, 0, 25, 50], AMBER, 6),
      p('M15 55Q50 14 85 55Q50 92 15 55Z', CREAM), c(50, 54, 18, '#27a59b'), c(50, 54, 12, INK, FLAT), star(50, 54, 9.5, AMBER),
    ],
  },
  audit: {
    shape: 'rosette', metal: 'gold', enamel: 'night',
    glyph: [
      turn(35, [
        r(45.5, 8, 9, 42, 4, '#c98550'), p('M37 57H63L72 86H28Z', AMBER),
        line('M44 66L41 80M50 66V80M56 66L59 80', HONEY, 3.5), r(36, 47, 28, 12, 4, RED),
      ]),
      spark(33, 28, 14), spark(74, 67, 11), spark(56, 83, 6),
    ],
  },
  'yuz-bin': {
    shape: 'rosette', metal: 'silver', enamel: 'dawn',
    scene: [p('M40 100L72 46 110 100Z', '#5b4a86')],
    glyph: [
      ...cord('M46 34V13', CREAM, 4), p('M47 12L68 19 47 27Z', RED),
      p('M4 92L46 32 88 92Z', '#3d4f8f'), p('M46 32L60 52 52 50 46 57 39 50 32 52Z', WHITE),
    ],
  },
  'iki-yuz-bin': {
    shape: 'rosette', metal: 'aurora', enamel: 'night',
    scene: [c(24, 34, 2.4, CREAM), c(76, 28, 2.4, CREAM), c(80, 48, 1.8, CREAM)],
    glyph: [
      p('M42 58H58L50 82Z', AMBER), p('M38 38L26 52V63L40 56ZM62 38L74 52V63L60 56Z', RED),
      p('M50 10C63 22 65 40 60 60H40C35 40 37 22 50 10Z', CREAM), c(50, 35, 7, BLUE),
      cloud(14, 90, '#c5d3f5'), cloud(58, 92, '#c5d3f5'), cloud(33, 97, WHITE),
    ],
  },

  // Team nights: the building, its elevator, its basement
  'ekip-ilk': { shape: 'circle', metal: 'bronze', enamel: 'night', scene: nightSky, glyph: house(4) },
  'ekip-tam': {
    shape: 'rosette', metal: 'gold', enamel: 'dawn',
    scene: [rays(50, 60, 30, 60, [-80, -60, -40, -20, 0, 20, 40, 60, 80], '#ffd98a', 5)], glyph: house(9),
  },
  'ekip-uc-tam': {
    shape: 'medal', metal: 'aurora', enamel: 'dawn',
    scene: [rays(50, 60, 30, 60, [-80, -55, -30, 0, 30, 55, 80], '#ffd98a', 5)],
    glyph: [r(14, 52, 20, 34, 2, '#5a6ba6'), r(66, 52, 20, 34, 2, '#5a6ba6'), r(36, 40, 28, 46, 2, '#6f81c0'), numeral('3', 50, 24, 24, CREAM),
      ...[[19, 58], [19, 70], [71, 58], [71, 70], [43, 48], [43, 60], [43, 72]].map(([x, y]) => r(x!, y!, x === 43 ? 14 : 10, 7, 1.5, AMBER))],
  },
  'ekip-bodrum': {
    shape: 'hexagon', metal: 'silver', enamel: 'storm',
    scene: [c(50, 50, 38, '#7a2636', { opacity: 0.6 })],
    glyph: [r(28, 20, 44, 60, 5, '#c3cddd'), r(35, 27, 30, 46, 3, '#1b2445'), r(46, 32, 8, 36, 4, '#6d7f9f'), r(33, 32, 34, 12, 5, RED), p('M53 48L41 63H49L46 76 60 58H51L55 48Z', AMBER)],
  },
  'ekip-konuk-zincir': {
    shape: 'shield', metal: 'gold', enamel: 'violet',
    glyph: [
      r(26, 42, 48, 34, 5, '#c98550'), ...cord('M40 42V33a4 4 0 0 1 4-4H56a4 4 0 0 1 4 4V42', CREAM, 5), r(26, 54, 48, 6, 0, '#8a4f28'),
      p('M30 24a9 9 0 0 1 9-9h7v7h-7a2 2 0 0 0 0 4h7v7h-7a9 9 0 0 1-9-9zM70 24a9 9 0 0 0-9-9h-7v7h7a2 2 0 0 1 0 4h-7v7h7a9 9 0 0 0 9-9z', AMBER), spark(50, 66, 10, CREAM),
    ],
  },
  'ekip-kedi': {
    shape: 'circle', metal: 'silver', enamel: 'violet',
    scene: [c(50, 46, 34, '#ffd98a', { opacity: 0.35 })],
    glyph: [
      p('M24 24L42 34H58L76 24V56A26 26 0 0 1 24 56Z', '#8f9bb0'), p('M37 62Q50 53 63 62Q60 76 50 76Q40 76 37 62Z', '#d5dce8', FLAT),
      c(39, 50, 6, '#f6d860'), c(61, 50, 6, '#f6d860'), c(39, 50, 2.6, INK, FLAT), c(61, 50, 2.6, INK, FLAT), p('M46 60H54L50 65Z', RED, FLAT),
      line('M30 62L16 59M30 68L17 71M70 62L84 59M70 68L83 71', CREAM, 3),
    ],
  },
  'ekip-dort-hafta': {
    shape: 'pennant', metal: 'gold', enamel: 'teal',
    glyph: [...calendar, ...[[30, 48], [52, 48], [30, 63], [52, 63]].map(([x, y]) => r(x!, y!, 17, 11, 2.5, GREEN))],
  },

  // The home screen: a finger on the glass, and what lay under the last stone
  'ev-uc': {
    shape: 'circle', metal: 'bronze', enamel: 'teal',
    scene: [rays(45, 32, 20, 29, [-90, -55, 55, 90, 0], '#ffe9b0', 5)],
    glyph: [
      p('M39 34a6.5 6.5 0 0 1 13 0V54L69 58Q77 60 76 68L72 90H42L25 70Q21 64 27 61T39 65Z', CREAM),
      line('M52 54V66M61 57V68', '#b98d5a', 3.5), c(45.5, 32, 3.4, RED, FLAT),
    ],
  },
  'ev-hepsi': {
    shape: 'rosette', metal: 'gold', enamel: 'night',
    scene: [c(24, 30, 2.2, CREAM), c(78, 26, 2.2, CREAM), c(70, 42, 1.6, CREAM)],
    glyph: [
      p('M18 78Q16 58 34 54L58 50Q78 50 84 78Z', '#5f6d8c'), p('M30 60L56 55 68 62 40 68Z', '#8b9abb', FLAT),
      p('M31 54Q29 40 36 27L43 36H53L60 27Q67 40 65 54Z', '#f0a14a'), c(42, 45, 3, INK, FLAT), c(54, 45, 3, INK, FLAT), p('M46 50H50L48 53Z', RED, FLAT),
      spark(76, 60, 10, AMBER), spark(20, 58, 7),
    ],
  },

  // Yelkovan lighthouse: chapters are portholes, bronze to gold; the ending is a rosette
  'fener-devir': {
    shape: 'porthole', metal: 'bronze', enamel: 'sea',
    glyph: [
      p('M15 33H85V77H15Z', '#8a4f28'),
      p('M50 35Q36 24 19 28V71Q36 67 50 77Z', CREAM), p('M50 35Q64 24 81 28V71Q64 67 50 77Z', '#ffe6b8'),
      line('M27 39Q35 38 42 42M27 49Q35 48 42 52M27 59Q35 58 42 62M58 42Q65 38 73 39', '#a98352', 4),
      p('M61 50L74 46V74L67.5 68 61 78Z', RED),
    ],
  },
  'fener-sis': {
    shape: 'porthole', metal: 'silver', enamel: 'fog',
    // No beam, and the tower is gone from the waist down: what you see is the fog
    scene: [c(50, 30, 15, '#ffe9b0', { opacity: 0.35 }), line('M8 22H30M66 14H92', '#8fa6b4', 5)],
    glyph: [
      ...lighthouse('#c9b98a'),
      cloud(6, 63, '#b9cad4'), cloud(56, 60, '#b9cad4'), cloud(30, 72, '#dfe9ee'),
      p('M-4 66H104V104H-4Z', '#dfe9ee', FLAT), line('M14 78H44M56 74H86M30 89H74', '#a9bdc9', 5),
    ],
  },
  'fener-poyraz': {
    shape: 'porthole', metal: 'gold', enamel: 'storm',
    scene: [line('M10 26H34a6 6 0 1 0-6-6M12 38H26', '#93a6cf', 5)],
    glyph: [
      ...cord('M57 52V28', CREAM, 5),
      line('M67 34a14 14 0 0 0 0-17M76 40a26 26 0 0 0 0-29', AMBER, 5), c(57, 25, 6.5, AMBER),
      turn(-7, [r(35, 42, 24, 20, 3, CREAM), r(41, 47, 10, 8, 1.5, AMBER), p('M18 58H84L73 82H30Z', RED), line('M25 65H78', CREAM, 4)]),
      wave(76, '#3f8fd0'), wave(86, '#1f5a94'),
    ],
  },
  'fener-yandi': {
    shape: 'rosette', metal: 'aurora', enamel: 'night',
    scene: [p('M50 30L-4 12V44ZM50 30L104 12V44Z', '#ffe08a'), c(50, 30, 19, '#fff0b8'), c(22, 60, 2.2, CREAM), c(80, 56, 2.2, CREAM), c(27, 9, 2, CREAM), c(74, 7, 2, CREAM), wave(82, '#2b7fb8')],
    glyph: lighthouse(AMBER),
  },
  'fener-temiz': {
    shape: 'hexagon', metal: 'gold', enamel: 'teal',
    scene: [c(50, 54, 38, '#7fd8c4', { opacity: 0.45 })],
    glyph: [
      ...cord('M37 27A13.5 13.5 0 0 1 63 27', AMBER, 5), p('M36 25H64L71 36H29Z', AMBER), r(32, 36, 36, 36, 3, '#fff0b8'),
      p('M50 39C52 48 61 51 61 60A11 11 0 0 1 39 60C39 54 47 50 50 39Z', '#ff7a35', FLAT), p('M50 54C51 58 55 59 55 63A5 5 0 0 1 45 63C45 60 49 58 50 54Z', AMBER, FLAT),
      r(27, 71, 46, 11, 3, AMBER), spark(80, 30, 9),
    ],
  },
  'fener-devraldi': {
    shape: 'shield', metal: 'silver', enamel: 'sea',
    glyph: [turn(40, [
      ...cord('M50 45V84M50 68H62M50 81H64', AMBER, 8),
      p('M50 8a19 19 0 1 1 0 38 19 19 0 0 1 0-38zM50 19a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', AMBER), r(42, 43, 16, 7, 2, CREAM),
    ])],
  },
  'fener-devretti': {
    shape: 'shield', metal: 'gold', enamel: 'teal',
    scene: [wave(56, '#1d7f8f')],
    glyph: [
      turn(28, [
        r(44.5, 6, 11, 11, 2, '#c98550'),
        p('M43 15H57V31C57 37 67 39 67 48V80A6 6 0 0 1 61 86H39A6 6 0 0 1 33 80V48C33 39 43 37 43 31Z', '#c4f2e4'),
        r(41, 46, 18, 34, 3, CREAM), r(40, 59, 20, 7, 1, RED), line('M39 42V50', WHITE, 4),
      ]),
      wave(78, '#0f5a70'),
    ],
  },
};

/** For ids without an entry of their own: the pager bell, in a body and colours picked by the id. */
function genericEmblem(id: string): Emblem {
  let hash = 7;
  for (const char of id) hash = (hash * 31 + char.codePointAt(0)!) % 9973;
  const pick = <T>(list: readonly T[], by: number): T => list[Math.floor(hash / by) % list.length]!;
  return {
    shape: pick(['circle', 'hexagon', 'shield', 'rosette'], 1),
    metal: pick(['bronze', 'silver', 'gold'], 4),
    enamel: pick(['night', 'violet', 'teal', 'sea', 'green', 'red', 'plum'], 12),
    glyph: [
      c(50, 77, 8, CREAM), p('M50 17A8 8 0 0 1 57 24C68 28 72 38 72 50Q72 62 80 71H20Q28 62 28 50C28 38 32 28 43 24A8 8 0 0 1 50 17Z', AMBER),
      line('M38 49Q38 39 45 34', CREAM, 5),
    ],
  };
}

const LOCK: Art = [
  line('M40 49V40a10 10 0 0 1 20 0V49', '#4b576d', 6),
  r(33, 46, 34, 27, 6, '#4b576d'),
  p('M50 53a4.5 4.5 0 0 1 2.5 8.200L54 67H46L47.5 61.200A4.5 4.5 0 0 1 50 53Z', '#141b29'),
];

// --- Assembly ---------------------------------------------------------------

/** Ids that have a hand-made emblem. */
export const BADGE_ART_IDS: readonly string[] = Object.keys(EMBLEMS);

/** Any string as part of an XML id; different strings stay different. */
const idPart = (text: string): string => text.replace(/[^a-zA-Z0-9-]/gu, (char) => `_${char.codePointAt(0)!.toString(16)}_`);

/** Whole emblem as plain data. Unknown ids get a generic emblem. */
export function describeBadgeArt(id: string, options: BadgeArtOptions = {}): ArtNode {
  const { locked = false, fresh = false, size = 72, title, key = '' } = options;
  const lively = fresh && !locked;
  const emblem = Object.hasOwn(EMBLEMS, id) ? EMBLEMS[id]! : genericEmblem(id);
  const shape: Shape = SHAPES[emblem.shape];
  const metal: Metal = METALS[locked ? 'iron' : emblem.metal];
  const enamel: Pair = ENAMELS[locked ? 'locked' : emblem.enamel];
  const precious = !locked && (emblem.metal === 'gold' || emblem.metal === 'aurora');
  const { body, face, ring } = shape;

  const prefix = `badge.${idPart(id)}.${locked ? 'off' : 'on'}.${idPart(key)}`;
  const url = (name: string): string => `url(#${prefix}.${name})`;
  const gradient = (name: string, end: Attrs, colors: readonly string[]): ArtNode =>
    el('linearGradient', { id: `${prefix}.${name}`, x1: 0, y1: 0, ...end }, colors.map((color, i) =>
      el('stop', { offset: n(i / (colors.length - 1)), 'stop-color': color })));
  const dots = shape.rivets ?? (precious ? '0 3.125' : null);
  const clipped = (children: Art): ArtNode => group({ 'clip-path': url('face') }, children);

  return {
    tag: 'svg',
    attrs: {
      viewBox: '0 0 100 100', width: size, height: size,
      class: ['badge-art', locked && 'badge-art--locked', lively && 'badge-art--fresh'].filter(Boolean).join(' '),
      ...(title ? { role: 'img' } : { 'aria-hidden': 'true' }),
    },
    children: [
      ...(title ? [{ tag: 'title', attrs: {}, text: title }] : []),
      el('defs', {}, [
        gradient('rim', { x2: 1, y2: 1 }, metal.rim),
        gradient('enamel', { x2: 0, y2: 1 }, enamel),
        el('clipPath', { id: `${prefix}.face` }, [el('path', { d: face })]),
      ]),
      ...(shape.back?.(metal, url('rim'), enamel, emblem.metal === 'aurora') ?? []),
      // Metal body, with light on its upper left shoulder
      p(body, url('rim'), { stroke: metal.edge, 'stroke-width': 1.6 }),
      line(ring, metal.light, 2, { pathLength: 100, 'stroke-dasharray': '24 76', 'stroke-dashoffset': 25, opacity: locked ? 0.35 : 0.9 }),
      ...(dots ? [
        line(ring, metal.edge, shape.rivets ? 5.5 : 3.6, { pathLength: 100, 'stroke-dasharray': dots }),
        line(ring, metal.light, shape.rivets ? 3.4 : 2, { pathLength: 100, 'stroke-dasharray': dots }),
      ] : []),
      // Enamel, sunk into the metal
      p(face, url('enamel'), { stroke: metal.edge, 'stroke-width': 2.6 }),
      clipped([
        group({ ...(shape.fit ? { transform: shape.fit } : {}) }, locked ? LOCK : [
          ...(emblem.scene ?? []),
          group({ stroke: INK, 'stroke-width': 4.4, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }, emblem.glyph),
        ]),
        // Shadow of the rim, then the gloss of the glaze
        el('path', { d: face, fill: 'none', stroke: '#05080f', 'stroke-width': 6, opacity: 0.3, transform: 'translate(0 1.6)' }),
        p('M0 0H100V20Q48 24 14 62L0 60Z', WHITE, { opacity: locked ? 0.03 : 0.13 }),
        ...(lively ? [group({ class: 'badge-art__shine' }, [p('M58-5H76L42 105H24Z', WHITE, { opacity: 0.22 })])] : []),
      ]),
    ],
  };
}

const SVG = 'http://www.w3.org/2000/svg';

function build(doc: Document, node: ArtNode): SVGElement {
  const element = doc.createElementNS(SVG, node.tag) as SVGElement;
  for (const [name, value] of Object.entries(node.attrs)) element.setAttribute(name, String(value));
  if (node.text !== undefined) element.textContent = node.text;
  for (const child of node.children ?? []) element.append(build(doc, child));
  return element;
}

/** Returns an <svg> element for the badge. Unknown ids get a deterministic generic emblem, never an error. */
export function createBadgeArt(doc: Document, id: string, options?: BadgeArtOptions): SVGSVGElement {
  return build(doc, describeBadgeArt(id, options)) as SVGSVGElement;
}

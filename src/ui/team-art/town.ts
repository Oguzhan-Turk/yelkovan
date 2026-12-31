import { box, clamp01, disc, mixRgb, noise, rgba, type Ctx, type Rgb } from '../scene/paint';

/**
 * The street our building stands in: neighbours, trees, a lot with cars. It fills what a large window has
 * room for beside the house. In the units of the building (0..100 across, the pavement at 0, up is
 * negative), and dim: the light of the street is laid over it afterwards, and only few windows are awake.
 */

/** Our own walls; the town begins outside of them. */
const [WEST, EAST] = [-3, 103];

type Kind = 'block' | 'brick' | 'house' | 'tower' | 'lot' | 'garden' | 'alley';
interface Lot {
  readonly kind: Kind;
  readonly x: number;
  readonly w: number;
  readonly h: number;
  readonly seed: number;
}

/** From our wall outwards. Next to us nothing is as high as we are; the towers stand further away. */
const LEFT: readonly (readonly [Kind, number, number])[] = [['alley', 7, 0], ['brick', 36, 58], ['garden', 15, 0], ['house', 25, 27], ['block', 32, 74], ['lot', 30, 0], ['tower', 27, 96]];
const RIGHT: readonly (readonly [Kind, number, number])[] = [['alley', 6, 0], ['block', 38, 82], ['lot', 27, 0], ['brick', 33, 49], ['garden', 14, 0], ['tower', 28, 102], ['house', 24, 30]];

/** The lots on both sides until `side` units from the middle are full. The same window gets the same town every night. */
export function lotsOf(side: number): readonly Lot[] {
  const lots: Lot[] = [];
  for (const [row, from, dir] of [[LEFT, WEST, -1], [RIGHT, EAST, 1]] as const) {
    let x = from;
    for (let i = 0; Math.abs(x - 50) < side + 2; i++) {
      const [kind, w, h] = row[i % row.length]!;
      const grown = i < row.length ? 1 : 0.8 + noise(i, 7) * 0.4;
      lots.push({ kind, x: dir < 0 ? x - w : x, w, h: h * grown, seed: (dir < 0 ? 100 : 200) + i });
      x += dir * (w + 1.2);
    }
  }
  return lots;
}

export interface Pane {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly seed: number;
}

const FLOOR = 9.4;
/** Where the windows of a house are; the ground floor has a shop or a door instead. */
export function panesIn({ kind, x, w, h, seed }: Lot): readonly Pane[] {
  if (h === 0) return [];
  const [across, tall] = kind === 'tower' ? [4.4, 5.6] : kind === 'house' ? [6.4, 5] : [5.2, 5.4];
  const columns = Math.max(2, Math.floor((w - 3) / (across + 2.6)));
  const step = (w - 3) / columns;
  const rows = Math.floor((h - (kind === 'house' ? 9 : 13)) / FLOOR);
  return Array.from({ length: columns * rows }, (_, i) => {
    const [column, row] = [i % columns, Math.floor(i / columns)];
    return { x: x + 1.5 + step * column + (step - across) / 2, y: -h + 4.4 + row * FLOOR, w: across, h: tall, seed: seed * 41 + i };
  });
}

const WALLS: Readonly<Record<'block' | 'brick' | 'house' | 'tower', readonly Rgb[]>> = {
  block: [[74, 88, 128], [86, 82, 118]], brick: [[112, 74, 82], [98, 78, 100]], house: [[92, 104, 118], [104, 92, 104]], tower: [[62, 76, 116], [70, 70, 112]],
};

/** What never moves. `night` 0..1 as for the sky. */
export function drawTown(ctx: Ctx, side: number, night: number): void {
  skyline(ctx, side, night);
  const lots = lotsOf(side);
  for (const lot of lots) if (lot.h > 0) house(ctx, lot, night);
  for (const lot of lots) if (lot.h === 0) between(ctx, lot);
  // The pavement in front of all of them, and the kerb
  ctx.fillStyle = '#4a567d';
  ctx.fillRect(50 - side, -0.5, side * 2, 0.9);
  for (const lot of lots) if (lot.kind === 'brick' || lot.kind === 'block') {
    if (noise(lot.seed, 3) > 0.35) car(ctx, lot.x + lot.w * (0.3 + 0.25 * noise(lot.seed, 4)), 0.4, lot.seed);
  }
}

const BLOCKS = 23;
/** Taller ones, a few streets away: in a high window the sky over the neighbours is theirs. Only their edges and a light here and there. */
function skyline(ctx: Ctx, side: number, night: number): void {
  for (let i = Math.floor((50 - side) / BLOCKS) - 1; i * BLOCKS < 50 + side; i++) {
    const w = BLOCKS * (0.62 + noise(i, 51) * 0.3);
    const x = i * BLOCKS + noise(i, 52) * (BLOCKS - w);
    // Nothing looks over our own roof
    if (x < EAST + 4 && x + w > WEST - 4) continue;
    const h = 62 + noise(i, 53) * 62;
    const wall = mixRgb([32, 42, 82], [120, 96, 134], clamp01(night * 1.2 - 0.2));
    const g = ctx.createLinearGradient(0, -h, 0, 0);
    g.addColorStop(0, rgba(wall, 0.95));
    g.addColorStop(1, rgba(wall, 0.35));
    ctx.fillStyle = g;
    ctx.fillRect(x, -h, w, h);
    const crown = noise(i, 54);
    if (crown > 0.6) {
      ctx.fillStyle = rgba(wall, 0.95);
      ctx.fillRect(x + w * 0.2, -h - 6, w * 0.6, 6);
      ctx.fillRect(x + w * 0.5 - 0.3, -h - 17, 0.6, 11);
    } else if (crown > 0.3) {
      ctx.fillStyle = rgba(wall, 0.95);
      ctx.beginPath();
      ctx.moveTo(x, -h);
      ctx.lineTo(x + w, -h - 9);
      ctx.lineTo(x + w, -h);
      ctx.fill();
    }
    const columns = Math.floor(w / 3.4);
    for (let y = -h + 3; y < -8; y += 4.6) for (let k = 0; k < columns; k++) {
      const awake = noise(i * 31 + k, Math.round(y) + 9) > 0.955;
      ctx.fillStyle = awake ? 'rgba(232, 180, 108, 0.62)' : 'rgba(160, 180, 230, 0.07)';
      ctx.fillRect(x + 1.1 + (k * (w - 1.6)) / columns, y, 1.5, 2.3);
    }
  }
}

function house(ctx: Ctx, lot: Lot, night: number): void {
  const { kind, x, w, h, seed } = lot;
  const wall = WALLS[kind as 'block'][Math.floor(noise(seed, 1) * 2)]!;
  const [lit, dark] = [mixRgb(wall, [150, 128, 140], clamp01(night) * 0.35), mixRgb(wall, [12, 16, 34], 0.45)];
  // Lighter towards our side: the windows of the house shine on it
  const inwards = x > 50;
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(inwards ? 0 : 1, rgba(lit));
  g.addColorStop(inwards ? 1 : 0, rgba(dark));
  ctx.fillStyle = g;
  if (kind === 'house') {
    ctx.beginPath();
    ctx.moveTo(x - 1.4, -h + 3.2);
    ctx.lineTo(x + w * 0.5, -h - 6.5);
    ctx.lineTo(x + w + 1.4, -h + 3.2);
    ctx.fill();
  }
  ctx.fillRect(x, -h, w, h);
  if (kind === 'brick') {
    ctx.fillStyle = 'rgba(12, 14, 30, 0.16)';
    for (let i = 0; i < (h * w) / 26; i++) ctx.fillRect(x + noise(i, seed) * (w - 3), -h + 2 + noise(i, seed + 1) * (h - 12), 2.4, 0.8);
  }
  // Cornice, and something on the roof
  if (kind !== 'house') {
    box(ctx, x - 0.9, -h - 1, w + 1.8, 2.2, 0.4, rgba(mixRgb(lit, [255, 255, 255], 0.12)));
    const top = -h - 1;
    if (kind === 'tower') {
      box(ctx, x + w * 0.3, top - 5, w * 0.4, 5, 0.4, rgba(dark));
      box(ctx, x + w * 0.5 - 0.25, top - 14, 0.5, 9.4, 0, '#5b6a96');
      disc(ctx, x + w * 0.5, top - 14.2, 0.55, 0.55, '#c9525a');
    } else if (noise(seed, 5) > 0.45) {
      // Washing that somebody has forgotten
      for (const at of [0.2, 0.72]) box(ctx, x + w * at, top - 6, 0.5, 6, 0, '#5b6a96');
      ctx.fillStyle = '#5b6a96';
      ctx.fillRect(x + w * 0.2, top - 5.6, w * 0.52, 0.25);
      ['#7f8db0', '#a06a78', '#8f9a78', '#7f8db0'].forEach((c, i) => box(ctx, x + w * (0.25 + i * 0.115), top - 5.4, w * 0.075, 2.6 + noise(i, seed) * 1.2, 0.3, c));
    } else {
      for (const at of [0.16, 0.6]) {
        box(ctx, x + w * at, top - 3.4, 5.4, 3.4, 0.5, '#56648c');
        disc(ctx, x + w * at + 2.7, top - 1.7, 1.2, 1.2, '#3a466a');
      }
    }
  } else {
    box(ctx, x + w * 0.68, -h - 7, 2.6, 7, 0.3, rgba(dark));
    box(ctx, x + w * 0.68 - 0.4, -h - 7.6, 3.4, 1, 0.3, '#56648c');
  }
  const sill = rgba(mixRgb(lit, [255, 255, 255], 0.14));
  for (const p of panesIn(lot)) {
    box(ctx, p.x - 0.4, p.y - 0.4, p.w + 0.8, p.h + 0.8, 0.3, rgba(dark));
    box(ctx, p.x, p.y, p.w, p.h, 0.2, '#1d2746');
    ctx.fillStyle = 'rgba(150, 170, 220, 0.13)';
    ctx.beginPath();
    ctx.moveTo(p.x + p.w * 0.55, p.y);
    ctx.lineTo(p.x + p.w * 0.85, p.y);
    ctx.lineTo(p.x + p.w * 0.4, p.y + p.h);
    ctx.lineTo(p.x + p.w * 0.1, p.y + p.h);
    ctx.fill();
    box(ctx, p.x - 0.7, p.y + p.h + 0.2, p.w + 1.4, 0.7, 0.2, sill);
    const what = noise(p.seed, 12);
    // A balcony here, a box of flowers there, a cooler that drips
    if (kind === 'block' && what > 0.72) {
      box(ctx, p.x - 1.1, p.y + p.h - 1.4, p.w + 2.2, 2.6, 0.3, rgba(mixRgb(dark, [120, 136, 180], 0.3)));
    } else if (what < 0.12) {
      for (let i = 0; i < 4; i++) disc(ctx, p.x + 0.8 + i * (p.w / 4), p.y + p.h - 0.1, 0.9, 0.8, i % 2 ? '#4f7a60' : '#7d5a70');
    } else if (what < 0.2) box(ctx, p.x + p.w * 0.45, p.y + p.h + 0.9, 3, 1.9, 0.3, '#7c89ad');
  }
  if (kind === 'brick' || kind === 'block') shop(ctx, lot, dark);
  else {
    box(ctx, x + w * 0.42, -7.4, 4.6, 7.4, 0.5, '#151b33');
    box(ctx, x + w * 0.42 + 0.6, -6.8, 3.4, 6.8, 0.4, '#5d4650');
    disc(ctx, x + w * 0.42 + 3.3, -3.2, 0.3, 0.3, '#c9a45a');
  }
}

/** Closed for the night: a shutter, an awning, and a sign that needs no letters. */
function shop(ctx: Ctx, { x, w, seed }: Lot, dark: Rgb): void {
  const wide = w * 0.56;
  const from = x + w * 0.08;
  box(ctx, from, -8.6, wide, 8.6, 0.4, rgba(dark));
  box(ctx, from + 0.8, -6.6, wide - 1.6, 6.6, 0.2, '#4b587c');
  ctx.fillStyle = 'rgba(10, 14, 30, 0.35)';
  for (let y = -6; y < -0.4; y += 1.1) ctx.fillRect(from + 0.8, y, wide - 1.6, 0.35);
  const stripes = noise(seed, 20) > 0.5 ? ['#8a4f58', '#a99a94'] : ['#4c7468', '#a3a596'];
  const n = Math.round(wide / 2.6);
  for (let i = 0; i < n; i++) box(ctx, from - 0.6 + (i * (wide + 1.2)) / n, -9.8, (wide + 1.2) / n + 0.05, 2.7, 0.5, stripes[i % 2]!);
  // A loaf, or a key
  const at = { x: from + wide + w * 0.13, y: -11 };
  box(ctx, at.x - 2.3, at.y - 2.3, 4.6, 4.6, 0.8, '#1a213c');
  if (noise(seed, 21) > 0.5) {
    disc(ctx, at.x, at.y + 0.2, 1.7, 1, '#b98a55');
    for (const d of [-0.7, 0, 0.7]) box(ctx, at.x + d - 0.12, at.y - 0.4, 0.24, 1, 0, '#7c5836');
  } else {
    disc(ctx, at.x - 0.8, at.y, 0.95, 0.95, '#c0a566');
    disc(ctx, at.x - 0.8, at.y, 0.4, 0.4, '#1a213c');
    box(ctx, at.x, at.y - 0.25, 2, 0.5, 0, '#c0a566');
    box(ctx, at.x + 1.3, at.y, 0.45, 0.9, 0, '#c0a566');
  }
  box(ctx, x + w * 0.76, -7.6, w * 0.15, 7.6, 0.5, '#151b33');
  box(ctx, x + w * 0.76 + 0.6, -7, w * 0.15 - 1.2, 7, 0.3, '#574657');
}

function between(ctx: Ctx, { kind, x, w, seed }: Lot): void {
  if (kind === 'alley') {
    // Bins, and whoever goes through them at night
    for (const [at, c] of [[0.12, '#4d6b60'], [0.52, '#56648c']] as const) {
      box(ctx, x + w * at, -4.2, w * 0.36, 4.2, 0.5, c);
      box(ctx, x + w * at - 0.3, -4.9, w * 0.36 + 0.6, 1.1, 0.5, '#6d7ca6');
    }
    return;
  }
  if (kind === 'garden') {
    for (const [at, size] of [[0.3, 1], [0.76, 0.74]] as const) tree(ctx, x + w * at, size, seed);
    box(ctx, x + w * 0.42, -2.6, 5, 0.7, 0.3, '#7c5f56');
    box(ctx, x + w * 0.42, -4.3, 5, 0.8, 0.3, '#7c5f56');
    for (const d of [0.5, 4]) box(ctx, x + w * 0.42 + d, -2.4, 0.5, 2.4, 0, '#39435f');
    return;
  }
  // The lot: a fence, a lamp that has given up, and the cars of those who are upstairs
  ctx.strokeStyle = 'rgba(124, 140, 184, 0.5)';
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  for (let at = 0; at < w; at += 1.7) {
    ctx.moveTo(x + at, -8.4);
    ctx.lineTo(x + Math.min(w, at + 1.7), -6.7);
    ctx.moveTo(x + Math.min(w, at + 1.7), -8.4);
    ctx.lineTo(x + at, -6.7);
  }
  ctx.stroke();
  for (let at = 0; at <= w; at += w / 4) box(ctx, x + at - 0.25, -9, 0.5, 9, 0, '#5b6a96');
  box(ctx, x, -9, w, 0.4, 0, '#5b6a96');
  car(ctx, x + w * 0.27, -0.2, seed);
  car(ctx, x + w * 0.75, -0.2, seed + 9);
}

function tree(ctx: Ctx, x: number, size: number, seed: number): void {
  box(ctx, x - 0.6 * size, -9 * size, 1.2 * size, 9 * size, 0.3, '#4e4048');
  for (const [dx, dy, r, c] of [[-2.6, -11, 4, '#33584f'], [2.4, -11.6, 4.2, '#2f5049'], [0, -15, 4.6, '#3d665a']] as const) disc(ctx, x + (dx + noise(seed, 6) - 0.5) * size, dy * size, r * size, r * 0.86 * size, c);
}

function car(ctx: Ctx, x: number, y: number, seed: number): void {
  const color = ['#7a5560', '#56709a', '#8a8a96', '#5f7f70'][Math.floor(noise(seed, 30) * 4)]!;
  disc(ctx, x, y, 7.4, 0.8, 'rgba(5, 8, 18, 0.45)');
  box(ctx, x - 7, y - 3.8, 14, 3, 1.1, color);
  box(ctx, x - 4, y - 6.2, 8, 3, 1.5, color);
  box(ctx, x - 3.4, y - 5.7, 3, 2.1, 0.7, '#1d2746');
  box(ctx, x + 0.4, y - 5.7, 3, 2.1, 0.7, '#1d2746');
  for (const d of [-4.2, 4.2]) {
    disc(ctx, x + d, y - 0.9, 1.35, 1.35, '#10152a');
    disc(ctx, x + d, y - 0.9, 0.6, 0.6, '#7f8db0');
  }
  box(ctx, x + 6.2, y - 3.2, 0.9, 0.8, 0.3, '#c9b98a');
}

/** How long somebody is up before they go to bed, or the other way round. */
const AWAKE_S = 26;
/** Of all windows out there so many are lit: enough to live in, too few to look at. */
const AWAKE = 0.13;

/** Over the light of the street: windows of people who are not asleep either. They come and go. */
export function shineTown(ctx: Ctx, side: number, night: number, dim: number, time: number, calm: boolean): void {
  const strength = (1 - clamp01((night - 0.45) / 0.4)) * dim;
  if (strength <= 0.02) return;
  for (const lot of lotsOf(side)) for (const p of panesIn(lot)) {
    const turn = calm ? 0 : Math.floor(time / AWAKE_S + noise(p.seed, 40));
    if (noise(p.seed, 41 + turn) > AWAKE) continue;
    const c: Rgb = noise(p.seed, 42) > 0.25 ? [214, 158, 88] : [112, 140, 196];
    ctx.fillStyle = rgba(c, 0.5 * strength);
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.fillStyle = rgba([255, 214, 150], 0.12 * strength);
    ctx.fillRect(p.x - 0.6, p.y + p.h, p.w + 1.2, 1.4);
    // Curtains, a plant, or somebody's shoulder
    ctx.fillStyle = 'rgba(16, 18, 40, 0.5)';
    if (noise(p.seed, 43) > 0.5) ctx.fillRect(p.x, p.y, p.w * 0.24, p.h);
    else disc(ctx, p.x + p.w * 0.62, p.y + p.h - 0.6, 0.9, 1.7, 'rgba(16, 18, 40, 0.55)');
  }
}

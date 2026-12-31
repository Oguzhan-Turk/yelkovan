import type { Point } from '../engine';
import { isSea, shoreAt, sizeAt, type Composition } from './panorama';
import { clamp01, disc, mix, rgba, type Ctx, type Rgb } from './scene/paint';
import { POSTS, jettyOf, rowboatAt } from './town';

/**
 * What the water of the bay does when it is touched (docs/game-design-faz-9.md §9): rings, and
 * now and then somebody who lives there. First where everything goes, which knows no canvas,
 * then how it looks. Everything is in pixels of the picture, unless it says otherwise.
 *
 * The four decisions of docs/yonetmen.md:
 *  - motion: the ring comes first and tells where to look; the fish is thrown, so it is slow at
 *    the top and quick at the water, and the water goes on moving after it;
 *  - light: rings shine like the ripples do, the fish is a little brighter for as long as it is up;
 *  - camera: none, but the cat turns its head;
 *  - sound: only the fall back into the water, together with the splash.
 */

/** How long a ring is seen, and how much of that each of its waves lives; they start one after the other. */
export const RING_MS = 1100;
const WAVES = 3;
const WAVE_LIVES = 0.62;
/** After the press: until the fish is there, how long it is up, and when it jumps for the boat: up, in there, and out again. */
export const LEAP = { wait: 250, up: 750, over: 900, aboard: 2500, out: 850 } as const;

/** Units of the building: how high it jumps and how far, and how much higher when it wants to go somewhere. */
const HIGH = 9;
const FAR = 7;
const HIGHER = 15;
/** Units it is long, and what it needs at least to be a fish and not a dot, in pixels. */
const LONG = 5.4;
const LEAST = 11;
/** So much further than from the water to the water it goes: it comes out from below, and it goes down there. */
const BELOW = 0.09;

/** On a phone the water comes further towards us than the town: this much larger is what lies at our feet. */
const CLOSE = 1.5;

/** Pixels per unit of the building on the water at `y`; below the town as much larger as the island has it. */
export function unitAt(c: Composition, y: number): number {
  const { house: { y: foot, u }, tower } = c;
  const nearer = tower && tower.y > foot && y > foot ? Math.min(CLOSE, mix(1, tower.u / u, (y - foot) / (tower.y - foot))) : 1;
  return u * sizeAt(c, y) * nearer;
}

export interface Leap {
  readonly from: Point;
  readonly to: Point;
  /** How far it rises over the line between the two. */
  readonly high: number;
  /** How long the fish is at the one end and at the other: out there it is smaller. */
  readonly long: readonly [number, number];
}

/** From where the water was touched to where it falls back, `dir` first; always onto water. */
export function leapFrom(c: Composition, from: Point, dir: 1 | -1): Leap {
  const unit = unitAt(c, from.y);
  const to = [dir, -dir, dir * 0.5, -dir * 0.5].map((d) => ({ x: from.x + d * FAR * unit, y: from.y })).find(({ x, y }) => isSea(c, x, y)) ?? from;
  const long = longAt(c, from.y);
  return { from, to, high: HIGH * unit, long: [long, long] };
}

const longAt = (c: Composition, y: number): number => Math.max(LEAST * mix(0.6, 1, sizeAt(c, y)), LONG * unitAt(c, y));

/** Where the rowing boat is. */
export function rowboatIn({ house: { x, y, u }, quay }: Composition): Point {
  const at = rowboatAt(quay / u);
  return { x: x + at.x * u, y: y + at.y * u };
}

/** How far it is to the rowing boat, in units of the building. */
export function toRowboat(c: Composition, { x, y }: Point): number {
  const boat = rowboatIn(c);
  return Math.hypot(x - boat.x, y - boat.y) / c.house.u;
}

/** Where a fish lies in the boat, in its units. */
const LIES: Point = { x: -0.2, y: -2.5 };

/** From where the water was touched into the rowing boat, and out again: back to the side it came from, if there is water. */
export function leapsAboard(c: Composition, from: Point): { readonly into: Leap; readonly out: Leap } {
  const { u } = c.house;
  const boat = rowboatIn(c);
  const lies = { x: boat.x + LIES.x * u, y: boat.y + LIES.y * u };
  const [there, here] = [longAt(c, from.y), longAt(c, boat.y)];
  const back = from.x < boat.x ? -1 : 1;
  const to = [[13, 3], [10, 6], [-13, 3], [0, 8]].map(([x, y]) => ({ x: boat.x + x! * back * u, y: boat.y + y! * u })).find(({ x, y }) => isSea(c, x, y)) ?? from;
  return { into: { from, to: lies, high: HIGHER * u, long: [there, here] }, out: { from: lies, to, high: HIGH * u, long: [here, longAt(c, to.y)] } };
}

export interface Swimmer extends Point {
  readonly dir: 1 | -1;
  /** Up is negative, in radians: its nose follows its way. */
  readonly turn: number;
}

/** Where it is on its way, 0..1; a little before and after that it is under water. */
export function swimmerAt({ from, to, high }: Leap, k: number): Swimmer {
  const across = to.x - from.x;
  // Straight up and down it would turn over in no time
  const [dx, dy] = [Math.max(Math.abs(across) * 1.5, high * 0.7), to.y - from.y - 4 * high * (1 - 2 * k)];
  return { x: mix(from.x, to.x, k), y: mix(from.y, to.y, k) - 4 * high * k * (1 - k), dir: across < 0 ? -1 : 1, turn: Math.atan2(dy, dx) };
}

/** Half the width of a ring at its widest: less and less towards the horizon. */
export const ringAt = (c: Composition, y: number): number => Math.max(7, 6.4 * unitAt(c, y));

/** In the boat: how often it throws itself up, and what the boat makes of that. `t` goes through the whole stay. */
const FLIPS = 5;
export const flipRock = (t: number): number => (t <= 0 || t >= 1 ? 0 : Math.sin(t * FLIPS * Math.PI) * 0.1);

// --- How it looks ----------------------------------------------------------------

/** Only on the water: not on the wall of the quay, nor on the land, nor on the posts of the jetty that stand before it. */
export function onTheWater(ctx: Ctx, c: Composition, paint: () => void): void {
  const { house: { x, y, u }, quay, w, h, horizon } = c;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-1, h + 1);
  for (let i = 0; i <= 48; i++) {
    const at = (w * i) / 48;
    ctx.lineTo(at, Math.max(horizon, shoreAt(c, at) + 1.2 * u * sizeAt(c, shoreAt(c, at))));
  }
  ctx.lineTo(w + 1, h + 1);
  ctx.clip();
  ctx.beginPath();
  ctx.rect(-1, -1, w + 2, h + 2);
  for (const at of POSTS.at) ctx.rect(x + at * u, y + jettyOf(quay / u).deck * u, POSTS.w * u, POSTS.tall * u);
  ctx.clip('evenodd');
  paint();
  ctx.restore();
}

/** Flat waves going out one after the other, brightest where they turn towards us, like the ripples of the bay. `strength` 0..1. */
export function drawRing(ctx: Ctx, c: Composition, { x, y }: Point, t: number, glint: Rgb, calm: boolean, strength = 1): void {
  const [wide, near] = [ringAt(c, y), sizeAt(c, y)];
  const wave = (k: number, alpha: number): void => {
    const [rx, ry] = [wide * k, wide * k * 0.27];
    for (const [from, to, share] of [[0, Math.PI * 2, 0.45], [0.14 * Math.PI, 0.86 * Math.PI, 1], [1.2 * Math.PI, 1.8 * Math.PI, 0.5]] as const) {
      ctx.strokeStyle = rgba(glint, alpha * share * strength);
      ctx.lineWidth = mix(0.8, 1.7, near) * (share === 1 ? 1.25 : 1);
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, from, to);
      ctx.stroke();
    }
  };
  ctx.lineCap = 'round';
  if (calm) return wave(0.6, 0.5);
  for (let i = 0; i < WAVES; i++) {
    const k = (t - (i * (1 - WAVE_LIVES)) / (WAVES - 1)) / WAVE_LIVES;
    if (k <= 0 || k >= 1) continue;
    // Quick at first, then it has nowhere to be
    wave(mix(0.1, 1 - i * 0.16, 1 - (1 - k) ** 2), 0.62 * Math.min(1, k * 8) * (1 - k) ** 1.2);
  }
}

/** Drops thrown up at (x, y), and down again. */
export function drawSplash(ctx: Ctx, c: Composition, { x, y }: Point, t: number, glint: Rgb, many: number): void {
  const k = t * 2.3;
  if (k <= 0 || k >= 1) return;
  const unit = unitAt(c, y);
  for (let i = 0; i < many; i++) {
    const side = many === 1 ? 0 : (i / (many - 1) - 0.5) * 2;
    const up = (1 - side * side * 0.55) * (i % 2 ? 3.1 : 4.4);
    const r = Math.max(0.7, unit * (i % 2 ? 0.26 : 0.36) * (1 - k * 0.5));
    disc(ctx, x + side * 3.4 * unit * k, y - 4 * up * unit * k * (1 - k), r, r, rgba(glint, 0.95));
  }
}

const BACK = '#5f8fb8';
const SIDE = '#a5cbe6';
const BELLY = '#e6f3fb';
const EYE = '#18233c';

/** `long` from nose to tail, its middle at the origin, its head to the right. `beat` -1..1 is where its tail is. */
function drawSilverfish(ctx: Ctx, long: number, beat: number): void {
  ctx.save();
  ctx.scale(long / 10, long / 10);
  // The tail, which does the work
  ctx.save();
  ctx.translate(-2.6, 0);
  ctx.rotate(beat * 0.55);
  ctx.fillStyle = BACK;
  ctx.beginPath();
  ctx.moveTo(0.6, -0.5);
  ctx.lineTo(-2.7, -2.3);
  ctx.quadraticCurveTo(-1.7, 0, -2.7, 2.3);
  ctx.lineTo(0.6, 0.5);
  ctx.fill();
  ctx.restore();
  const body = (top: number, low: number, fill: string): void => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(5, 0.1);
    ctx.bezierCurveTo(3.2, -top * 1.3, -0.6, -top * 1.2, -3, -0.35);
    ctx.lineTo(-3, 0.35);
    ctx.bezierCurveTo(-0.6, low * 1.3, 3.2, low * 1.35, 5, 0.1);
    ctx.fill();
  };
  // A fin on its back
  ctx.fillStyle = BACK;
  ctx.beginPath();
  ctx.moveTo(1.9, -1.4);
  ctx.quadraticCurveTo(0.4, -3.3, -1.2, -2.7);
  ctx.lineTo(-0.9, -1.1);
  ctx.fill();
  body(1.75, 1.75, BACK);
  body(0.95, 1.75, SIDE);
  body(-0.45, 1.75, BELLY);
  disc(ctx, 3.1, -0.35, 0.5, 0.52, EYE);
  ctx.restore();
}

/** The fish on its way through the air. `k` 0..1 from water to water; what is still below the line is not seen. */
export function drawLeaper(ctx: Ctx, leap: Leap, t: number, wet: { readonly out: boolean; readonly in: boolean }, time: number, calm: boolean): void {
  const k = mix(wet.out ? -BELOW : 0, wet.in ? 1 + BELOW : 1, clamp01(t));
  const { x, y, dir, turn } = swimmerAt(leap, k);
  const { from, to, high } = leap;
  const long = mix(...leap.long, clamp01(k));
  ctx.save();
  const line = k < 0.5 ? (wet.out ? from.y : null) : wet.in ? to.y : null;
  if (line !== null) {
    ctx.beginPath();
    ctx.rect(x - long * 2, line - high * 3, long * 4, high * 3);
    ctx.clip();
  }
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.rotate(turn);
  drawSilverfish(ctx, long, calm ? 0.5 : Math.sin(time * 34));
  ctx.restore();
}

/** The same one in the rowing boat, in units of the boat: it had not thought of that. */
export function drawCaught(ctx: Ctx, c: Composition, { from, to }: Leap, t: number, time: number, calm: boolean): void {
  // Every time it throws itself round, and is no better off. It comes down as it came, and leaves the other way
  const [half, up] = calm ? [0, 0.3] : [clamp01(t) * FLIPS * Math.PI, Math.abs(Math.sin(clamp01(t) * FLIPS * Math.PI))];
  const round = Math.cos(half) * (to.x < from.x ? -1 : 1);
  ctx.save();
  ctx.translate(LIES.x + Math.sin(half / 2) * 0.6, LIES.y - up * 2.4);
  ctx.scale(Math.sign(round || 1) * Math.max(0.4, Math.abs(round)), 1);
  ctx.rotate(0.3 * (up - 0.7));
  drawSilverfish(ctx, longAt(c, rowboatIn(c).y) / c.house.u, calm ? 0.6 : Math.sin(time * 38));
  ctx.restore();
}

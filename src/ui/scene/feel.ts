import type { Action, Point, Station } from '../../engine';
import { box, clamp01, darkness, disc, fade, halo, hexToRgb, mix, noise, type Ctx, type Rgb } from './paint';

/**
 * What each of the four actions looks like when it was the right one. Four motions, each
 * drawn once here; a place only says where its lights are, what its second one of
 * everything looks like, and who is shooed away.
 */

/** A lamp, a screen, a dial: something on a station that goes out and comes back. */
export interface Light {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly color: string;
}

/** The main part of a station, to be drawn a second time. */
export interface Part {
  /** Draws it where it stands. No words in it: it fades. */
  draw(ctx: Ctx): void;
  /** Where the second one comes to rest, seen from the first. */
  readonly to: Point;
  /** Where it comes in from, seen from there. */
  readonly from: Point;
  readonly scale: number;
  /** The point it stands on. */
  readonly foot: Point;
  readonly width: number;
}

/** What a place brings to the four motions. */
export interface FeelArt {
  /** In the order they come back. */
  lights(station: Station): readonly Light[];
  part(station: Station): Part | null;
  /** Whoever was behind the false alarm leaves. `t` 0..1. */
  shoo(ctx: Ctx, station: Station, t: number): void;
}

/** Seconds each motion takes. */
export const FEEL_SECONDS: Readonly<Record<Action, number>> = { restart: 0.8, rollback: 0.7, scale: 0.95, ignore: 0.9 };

/** Restart: dark until here, and from here on one light after another. */
const DARK_UNTIL = 0.24;
const ALL_LIT = 0.6;
/** Scale: "ka", "chunk", and then it stays. In step with the sound. */
const KA = 0.09;
const HOLD = 0.15;
const CHUNK = 0.21;
const STAY = 0.7;
const ICE = '#a9ecff';
const TAU = Math.PI * 2;
/** Without motion the station only changes colour. */
const TINTS: Readonly<Record<Action, Rgb>> = { restart: [255, 244, 190], rollback: [120, 214, 255], scale: [150, 240, 150], ignore: [214, 206, 240] };

const easeOut = (t: number): number => 1 - (1 - clamp01(t)) ** 3;
const smooth = (t: number): number => clamp01(t) ** 2 * (3 - 2 * clamp01(t));

/** How much of its light a restarted station gives after `age` seconds, 0..1. */
export const litAt = (age: number): number => (age >= FEEL_SECONDS.restart ? 1 : smooth((age - DARK_UNTIL) / (ALL_LIT - DARK_UNTIL)));
/** How far a hand jumps back while something is rolled back: out fast, home slowly. 0..1 */
export const backAt = (age: number): number =>
  age >= FEEL_SECONDS.rollback ? 0 : age < 0.22 ? smooth(age / 0.22) : 1 - smooth((age - 0.22) / (FEEL_SECONDS.rollback - 0.22));

/** The part that belongs to the station itself, behind the people. */
export function drawFeelBehind(ctx: Ctx, art: FeelArt, action: Action, station: Station, age: number): void {
  if (action !== 'restart') return;
  const { x, y, w, h } = station.box;
  // One gulp of darkness, which thins out as the lights return
  const night = Math.min(clamp01(age / 0.04), 1 - smooth((age - ALL_LIT + 0.12) / (FEEL_SECONDS.restart - ALL_LIT + 0.12)));
  darkness(ctx, x + w / 2, y + h / 2, w * 0.86, h * 0.8, [4, 6, 14], night * 0.96);
  drawLights(ctx, art, station, age, false);
}

/** Whoever stands at a station of the back wall hides what is lower than this above their feet. */
const HEAD = 18.5;

/** The lights come back one after another: the ones people stand in front of behind them, the others over the night. */
function drawLights(ctx: Ctx, art: FeelArt, station: Station, age: number, over: boolean): void {
  const lights = art.lights(station);
  const gap = (ALL_LIT - DARK_UNTIL) / lights.length;
  const leave = 1 - clamp01((age - ALL_LIT - 0.06) / (FEEL_SECONDS.restart - ALL_LIT - 0.06));
  for (let i = 0; i < lights.length; i++) {
    const since = age - DARK_UNTIL - i * gap;
    if (since < 0) break;
    const light = lights[i]!;
    const free = station.wall !== 'top' || light.y + light.h < station.front.y - HEAD;
    if (free !== over) continue;
    const flash = 1 - clamp01(since / 0.14);
    const r = Math.min(light.w, light.h) / 2;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    halo(ctx, light.x + light.w / 2, light.y + light.h / 2, 7, hexToRgb(light.color), (0.45 + flash * 0.5) * leave);
    ctx.restore();
    fade(ctx, leave);
    box(ctx, light.x, light.y, light.w, light.h, Math.min(r, 0.6), light.color);
    if (flash > 0) {
      fade(ctx, flash * leave);
      box(ctx, light.x - 0.3, light.y - 0.3, light.w + 0.6, light.h + 0.6, Math.min(r, 0.6), '#ffffff');
    }
    ctx.globalAlpha = 1;
  }
}

/** The part that happens around the station, in front of the people and under the bubbles. */
export function drawFeelOver(ctx: Ctx, art: FeelArt, action: Action, station: Station, age: number): void {
  if (action === 'restart') drawLights(ctx, art, station, age, true);
  if (action === 'rollback') drawTrail(ctx, station, age);
  if (action === 'scale') drawSecond(ctx, art, station, age);
  if (action === 'ignore') art.shoo(ctx, station, clamp01(age / FEEL_SECONDS.ignore));
}

export function drawFeelStill(ctx: Ctx, action: Action, { box: b }: Station, age: number): void {
  const left = 1 - clamp01(age / FEEL_SECONDS[action]);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  halo(ctx, b.x + b.w / 2, b.y + b.h / 2, 16, TINTS[action], left);
  ctx.restore();
}

/** Time runs backwards around the station: a tail with an arrow at its head. */
function drawTrail(ctx: Ctx, { box: b, color }: Station, age: number): void {
  const t = clamp01(age / FEEL_SECONDS.rollback);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  // Stations by the wall leave less room than they need.
  const rx = Math.min(b.w / 2 + 3.2, cx - 1.2, 98.8 - cx);
  const ry = Math.min(b.h / 2 + 2.4, cy - 1.2);
  const head = -Math.PI / 2 + 0.6 - easeOut(t / 0.85) * TAU * 1.3;
  // The tail grows, and is pulled in again at the end
  const length = TAU * 0.8 * Math.min(clamp01(t / 0.4), 1 - smooth((t - 0.72) / 0.28));
  const pieces = 14;
  ctx.save();
  // Pieces that overlap would show as beads
  ctx.lineCap = 'butt';
  for (const [stroke, wide] of [['#0c111c', 1.1], [color, 0.5], [ICE, 0]] as const) {
    ctx.strokeStyle = stroke;
    for (let i = 0; i < pieces; i++) {
      const near = 1 - i / pieces;
      const from = head + (i / pieces) * length;
      fade(ctx, near * (wide > 1 ? 0.5 : 1));
      ctx.lineWidth = 0.35 + near * 1.3 + wide;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, from, from + length / pieces);
      ctx.stroke();
    }
  }
  fade(ctx, (1 - t) * 6);
  ctx.translate(cx + Math.cos(head) * rx, cy + Math.sin(head) * ry);
  ctx.rotate(Math.atan2(-Math.cos(head) * ry, Math.sin(head) * rx));
  for (const [size, fill] of [[1.35, '#0c111c'], [1, ICE]] as const) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(3.4 * size, 0);
    ctx.lineTo(-1.6 * size, -2.6 * size);
    ctx.lineTo(-0.7 * size, 0);
    ctx.lineTo(-1.6 * size, 2.6 * size);
    ctx.fill();
  }
  ctx.restore();
}

/** One more of the same: it slides in, stops short, drops into place, and joins the first. */
function drawSecond(ctx: Ctx, art: FeelArt, station: Station, age: number): void {
  const part = art.part(station);
  if (!part) return;
  const { to, from, foot, width, scale } = part;
  const away = age < KA ? mix(1, 0.24, easeOut(age / KA)) : age < HOLD ? 0.24 : 0.24 * (1 - easeOut((age - HOLD) / (CHUNK - HOLD)));
  const join = smooth((age - STAY) / (FEEL_SECONDS.scale - STAY));
  const landed = clamp01((age - CHUNK) / 0.25);
  // It gives a little under its own weight
  const squash = age < CHUNK ? 0 : Math.sin(landed * Math.PI) * 0.09 * (1 - landed);
  const x = foot.x + to.x * (1 - join * 0.8) + from.x * away;
  const y = foot.y + to.y * (1 - join * 0.8) + from.y * away;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  halo(ctx, x, y - 6 * scale, 15, hexToRgb(station.color), 0.6 * (1 - join) * clamp01(age / KA));
  ctx.restore();
  ctx.save();
  fade(ctx, 1 - join);
  ctx.translate(x, y);
  ctx.scale(scale * (1 + squash), scale * (1 - squash));
  ctx.translate(-foot.x, -foot.y);
  part.draw(ctx);
  ctx.restore();
  if (age < CHUNK || landed >= 1) return;
  // Dust from both sides
  for (let i = 0; i < 8; i++) {
    const side = i % 2 ? 1 : -1;
    const reach = (width / 2) * scale + easeOut(landed) * (2 + noise(i, 5) * 4);
    const r = (1 - landed) * (0.7 + noise(i, 6) * 0.8);
    disc(ctx, x + side * reach, y - noise(i, 7) * 2.4 - landed * 1.4, r, r, '#f4f1e6');
  }
}

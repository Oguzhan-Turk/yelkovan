import { INK } from '../ornek-salon/hall';
import { box, type Ctx } from '../ui/scene/paint';
import { SANS, write } from '../ui/team-art/text';
/** The paper somebody of the other team draws for whoever has opened a wrong card alone: one pen of one thickness, evened out. */
export type P = readonly [number, number];
export type Stroke = readonly P[];
/** Paper is 100 x 76 of its own units. */
export const PAPER = { w: 100, h: 76, pen: 4.6 } as const;
/** Each team draws with its own. */
export const PEN = { blue: '#1f62cf', red: '#d23a2a' } as const;
/**
 * A turn of more than 60 degrees, made within `arm` units, is a corner the hand meant; less is a curve, or a tremble.
 * It must be there within `short` units too, by `cosShort`: a small circle turns as far, but bit by bit.
 * `passes`: how hard the way between corners is evened; `space`: how far apart the kept points are; `near`: a kept
 * point closer than this to a corner is in its way.
 */
const CORNER = { cos: Math.cos(Math.PI / 3), arm: 5, short: 3, cosShort: Math.cos(Math.PI / 4), passes: 24, space: 3.4, near: 2 } as const;
const apart = (a: P, b: P): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** The cosine of the turn made at `b`. */
function bend(a: P, b: P, c: P): number {
  const d = apart(a, b) * apart(b, c);
  return d ? ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / d : 1;
}
/** The same way in steps of one unit, however fast the hand was. */
function steps(s: Stroke): P[] {
  const out: P[] = [s[0]!];
  let carry = 0;
  for (let i = 1; i < s.length; i++) {
    const [a, b] = [s[i - 1]!, s[i]!];
    const d = apart(a, b);
    for (let t = 1 - carry; t <= d; t += 1) out.push([a[0] + ((b[0] - a[0]) * t) / d, a[1] + ((b[1] - a[1]) * t) / d]);
    carry = (carry + d) % 1;
  }
  if (apart(out.at(-1)!, s.at(-1)!) > 1e-6) out.push(s.at(-1)!);
  return out;
}
/** Every point towards its neighbours, the two ends staying where they are. */
function even(s: readonly P[], passes: number): P[] {
  let q = [...s];
  for (let k = 0; k < passes; k++) q = q.map((p, i) => (i === 0 || i === q.length - 1 ? p : [(q[i - 1]![0] + 2 * p[0] + q[i + 1]![0]) / 4, (q[i - 1]![1] + 2 * p[1] + q[i + 1]![1]) / 4] as P));
  return q;
}
/** Where the hand really turns. */
function corners(p: readonly P[]): number[] {
  const soft = even(p, 2);
  const last = soft.length - 1;
  const { arm, short } = CORNER;
  // The very ends are where a hand hooks without meaning to
  const turn = soft.map((q, i) => (i < 3 || i > last - 3 ? 1 : bend(soft[Math.max(0, i - arm)]!, q, soft[Math.min(last, i + arm)]!)));
  const out: number[] = [];
  for (let i = 3; i <= last - 3; i++) {
    if (turn[i]! >= CORNER.cos || turn.slice(Math.max(0, i - arm), i + arm + 1).some((t, k) => t < turn[i]! || (t === turn[i] && k < Math.min(arm, i)))) continue;
    if (![i - 1, i, i + 1].some((j) => bend(soft[Math.max(0, j - short)]!, soft[j]!, soft[Math.min(last, j + short)]!) < CORNER.cosShort)) continue;
    // The tip of it: the point that stands farthest off
    const [a, b] = [p[Math.max(0, i - arm)]!, p[Math.min(last, i + arm)]!];
    const middle: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let tip = i;
    for (let j = i - 2; j <= i + 2; j++) if (j > 0 && j < last && apart(p[j]!, middle) > apart(p[tip]!, middle)) tip = j;
    out.push(tip);
  }
  return out;
}
/** What is kept of it: evened out between its corners, and few points. */
export function smooth(s: Stroke, space: number = CORNER.space): Stroke {
  const p = steps(s);
  const ends = [0, ...corners(p), p.length - 1];
  const out: P[] = [p[0]!];
  let sharp = true;
  for (let n = 1; n < ends.length; n++) {
    const side = even(p.slice(ends[n - 1], ends[n]! + 1), CORNER.passes);
    for (const q of side.slice(1, -1)) if (apart(q, out.at(-1)!) >= space) { out.push(q); sharp = false; }
    const corner = n < ends.length - 1;
    if (corner && !sharp && apart(side.at(-1)!, out.at(-1)!) < CORNER.near) out.pop();
    out.push(side.at(-1)!);
    sharp = corner;
  }
  return out;
}
/**
 * A line as it goes to the room, and so as everybody sees it: evened out, in whole numbers on the sheet, and in no more
 * than `most` points.
 */
export function fit(raw: Stroke, most: number): Stroke {
  let line = raw.length < 2 ? raw : smooth(raw);
  // Too long for the room: farther apart, the corners staying
  for (let space = CORNER.space * 1.15; line.length > most && space < 20; space *= 1.15) line = smooth(raw, space);
  const thin = line.length <= most ? line : Array.from({ length: most }, (_, i) => line[Math.round((i * (line.length - 1)) / (most - 1))]!);
  const on = (v: number, far: number): number => Math.max(0, Math.min(far, Math.round(v)));
  return thin.map(([x, y]) => [on(x, PAPER.w), on(y, PAPER.h)] as P).filter((p, i, all) => i === 0 || p[0] !== all[i - 1]![0] || p[1] !== all[i - 1]![1]);
}
/** `sharp`: a kept corner stays one. A line still under the pencil is drawn soft. */
export function ink(ctx: Ctx, s: Stroke, color: string, w: number = PAPER.pen, sharp = true): void {
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(...(s[0] as [number, number]));
  for (let i = 1; i < s.length - 1; i++) {
    if (sharp && bend(s[i - 1]!, s[i]!, s[i + 1]!) < CORNER.cos) ctx.lineTo(s[i]![0], s[i]![1]);
    else ctx.quadraticCurveTo(s[i]![0], s[i]![1], (s[i]![0] + s[i + 1]![0]) / 2, (s[i]![1] + s[i + 1]![1]) / 2);
  }
  const e = s.at(-1)!;
  ctx.lineTo(e[0] + 0.01, e[1]);
  ctx.stroke();
}
/** (x, y) its middle; one unit is `k` pixels. `tape`: how it holds. */
export function paper(ctx: Ctx, x: number, y: number, k: number, turn: number, strokes: readonly Stroke[], color: string, { tape = true, pen = 1, fold = true } = {}): void {
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.scale(k, k);
  const [w, h] = [PAPER.w, PAPER.h]; const e = Math.min(3, 1.6 / k);
  box(ctx, -w / 2 + 2, -h / 2 + 4, w, h, 3, 'rgba(0, 0, 0, 0.35)');
  const cut = fold ? 13 : 0;
  const sheet = (g: number): void => { ctx.beginPath(); ctx.moveTo(-w / 2 - g, -h / 2 - g); ctx.lineTo(w / 2 + g, -h / 2 - g); ctx.lineTo(w / 2 + g, h / 2 - cut); ctx.lineTo(w / 2 - cut + g * 0.4, h / 2 + g); ctx.lineTo(-w / 2 - g, h / 2 + g); ctx.closePath(); };
  sheet(e); ctx.fillStyle = INK; ctx.fill();
  sheet(0); const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2); g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#efe2c4'); ctx.fillStyle = g; ctx.fill();
  ctx.save(); sheet(0); ctx.clip(); ctx.translate(-w / 2, -h / 2); for (const s of strokes) ink(ctx, s, color, PAPER.pen * pen); ctx.restore();
  if (fold) { ctx.beginPath(); ctx.moveTo(w / 2, h / 2 - 13); ctx.lineTo(w / 2 - 12, h / 2 - 11); ctx.lineTo(w / 2 - 13, h / 2); ctx.closePath(); ctx.fillStyle = '#d3c19a'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = e * 0.7; ctx.stroke(); }
  if (tape) { ctx.save(); ctx.translate(0, -h / 2 + 1); ctx.rotate(-0.05); box(ctx, -15, -6, 30, 12, 1, 'rgba(255, 224, 138, 0.88)'); box(ctx, -15, -6, 30, 3, 1, 'rgba(255, 255, 255, 0.35)'); ctx.restore(); }
  ctx.restore();
}
/** The ready one, for when nobody has drawn: the same paper and tape, with what was always written on it. */
export function ready(ctx: Ctx, x: number, y: number, k: number, turn: number): void {
  paper(ctx, x, y, k, turn, [], PEN.red);
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.scale(k, k);
  write(ctx, 'BEN', 0, -9, { size: 27, fill: INK, align: 'center', weight: 800, family: SANS });
  write(ctx, 'BASTIM', -1, 18, { size: 22, fill: '#c0322a', align: 'center', weight: 800, family: SANS, maxWidth: 96 });
  ctx.restore();
}
/** A pencil with its point at (x, y), leaning `turn` to the right. */
export function pencil(ctx: Ctx, x: number, y: number, turn: number, color: string): void {
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.scale(0.95, 0.95);
  const body = (g: number): void => { ctx.beginPath(); ctx.moveTo(0, g * 1.6); ctx.lineTo(-6 - g, -14); ctx.lineTo(-6 - g, -62 - g); ctx.lineTo(6 + g, -62 - g); ctx.lineTo(6 + g, -14); ctx.closePath(); };
  body(2); ctx.fillStyle = INK; ctx.fill();
  body(0); ctx.fillStyle = '#e9d6ae'; ctx.fill();
  box(ctx, -6, -54, 12, 40, 0, color);
  box(ctx, -6, -54, 4, 40, 0, 'rgba(255, 255, 255, 0.3)');
  box(ctx, -6, -62, 12, 9, 2, '#f0a3a8');
  box(ctx, -6, -55, 12, 4, 0, '#c79a4b');
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-2.4, -5.6); ctx.lineTo(2.4, -5.6); ctx.fillStyle = color; ctx.fill();
  ctx.restore();
}

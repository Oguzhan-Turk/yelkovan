import type { Point } from '../engine';
import { softGlow } from '../ui/team-art/light';
import { drawSpectatorOwl, plumageOf } from '../ui/team-art/owl';
import { drawBust } from '../ui/team-art/people';
import { SANS, write } from '../ui/team-art/text';
import { FONT, box, disc, hexToRgb, noise, roundedPath, shade, type Ctx } from '../ui/scene/paint';
import { NUMBER, TINT, playerOf, type Name, type Player, type Side, type Who } from '../ornek-salon/data';
import { INK, drawPlayer, type Figure } from '../ornek-salon/hall';
import { BODY } from '../ornek-salon/plan';
import { COATS, carried, dressed, heap, kitty, type Fill } from './fills';
import { CARD, GOLD, drawCard, onTile, wall, type CardLook, type State } from './tile';

/** How the quiz show looks: the board, the darts, the desks, the booth, the audience. The sketch and the trial both draw with this. */
export const [W, H] = [1173, 781];
export { GOLD };
export const BRASS = '#c79a52';
export type Q = readonly [number, number];
export const line = (ctx: Ctx, ink: string, width: number, ...q: readonly Q[]): void => { ctx.strokeStyle = ink; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
export function person(ctx: Ctx, who: Who, x: number, y: number, k: number, pose: Figure['pose'] = {}): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  drawPlayer(ctx, playerOf(who), { x: 0, y: 0 }, pose);
  ctx.restore();
}

export { CARD, drawCard, onTile, type CardLook, type State };
/** The middle of the upper edge of a card. */
export const cardAt = (i: number): Point => ({ x: W / 2 + ((i % 5) - 2) * 139, y: 178 + Math.floor(i / 5) * 93 });
/**
 * Whose dart it is: their face in their own hoodie's colour. `dressed`: with what they have on, so that two faces are
 * two people. `own`: ours, with a white ring around it.
 */
export function face(ctx: Ctx, who: Who, x: number, y: number, r: number, { dressed = false, own = false } = {}): void {
  const { hoodie, wear, features, extra, color } = playerOf(who);
  if (own) { disc(ctx, x, y, r + 4.4, r + 4.4, INK); disc(ctx, x, y, r + 3.4, r + 3.4, '#ffffff'); }
  disc(ctx, x, y, r + 1.6, r + 1.6, INK);
  disc(ctx, x, y, r, r, shade(hoodie, 0.25));
  ctx.save();
  ctx.beginPath();
  // A hat goes over the edge of the disc, the shoulders do not
  if (dressed) ctx.rect(x - r * 1.6, y - r * 2.4, r * 3.2, r * 2.4);
  ctx.arc(x, y, r - 0.4, 0, Math.PI * 2);
  ctx.clip();
  drawBust(ctx, { hoodie, ...(wear && { wear }), ...(features && { features }), ...(dressed && { extra: { kind: extra, color } }) }, x, y - r * 0.05, r * 0.66);
  ctx.restore();
}
export const cup = (ctx: Ctx, k: number): void => { ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(-2.4 * k, 0); ctx.quadraticCurveTo(-3 * k, 4 * k, -7.4 * k, 7.6 * k); ctx.lineTo(7.4 * k, 7.6 * k); ctx.quadraticCurveTo(3 * k, 4 * k, 2.4 * k, 0); ctx.fill(); ctx.fillStyle = '#e2453a'; ctx.beginPath(); ctx.moveTo(-1.2 * k, 0.8 * k); ctx.quadraticCurveTo(-1.6 * k, 4 * k, -5.2 * k, 6.5 * k); ctx.lineTo(5.2 * k, 6.5 * k); ctx.quadraticCurveTo(1.6 * k, 4 * k, 1.2 * k, 0.8 * k); ctx.fill(); };
/** One of `n` on the upper edge of a card, never on the word. `sway` is in radians: it has only just landed. */
export const pinAt = (card: Point, k: number, n: number): Point => ({ x: card.x + (k - (n - 1) / 2) * Math.min(24, 118 / n), y: card.y - 1 });
export function pin(ctx: Ctx, who: Who, { x, y }: Point, sway = 0, alpha = 1, own = false): void {
  const { name } = playerOf(who);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate((noise(name.length, name.charCodeAt(0)) - 0.5) * 0.3 + sway);
  line(ctx, INK, 5, [0, -2], [0, -12]);
  line(ctx, '#e9d6ae', 2.6, [0, -2], [0, -12]);
  ctx.translate(0, -3);
  cup(ctx, 0.95);
  face(ctx, who, 0, own ? -15.5 : -14, own ? 11.5 : 10, { dressed: true, own });
  ctx.restore();
}
export const stuck = (ctx: Ctx, names: readonly Who[], x: number, y: number): void => names.forEach((name, i) => pin(ctx, name, pinAt({ x, y }, i, names.length)));
/** Its way through the air: from, over, to. */
export type Arc = readonly [Point, Point, Point];
export const onArc = ([a, b, c]: Arc, s: number): Point => { const u = 1 - s; return { x: u * u * a.x + 2 * u * s * b.x + s * s * c.x, y: u * u * a.y + 2 * u * s * b.y + s * s * c.y }; };
/** Any other way: 0..1 of it, and a little beyond. */
export type Way = (s: number) => Point;
/** Straight from point to point with the corners rounded off, easing out and in. Beyond 1 it goes straight on. */
export function way(points: readonly Point[], round = 14): Way {
  const line: Point[] = [points[0]!];
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const [from, to] = [Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(c.x - b.x, c.y - b.y)];
    const r = Math.min(round, from / 2, to / 2);
    if (r < 0.5) { line.push(b); continue; }
    const turn: Arc = [{ x: b.x + ((a.x - b.x) * r) / from, y: b.y + ((a.y - b.y) * r) / from }, b, { x: b.x + ((c.x - b.x) * r) / to, y: b.y + ((c.y - b.y) * r) / to }];
    for (let k = 0; k <= 6; k++) line.push(onArc(turn, k / 6));
  }
  line.push(points[points.length - 1]!);
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y));
  const all = at[at.length - 1]!;
  return (s) => {
    const far = (s < 1 ? s * 0.5 + s * s * (3 - 2 * s) * 0.5 : s) * all;
    let i = 1;
    while (i < line.length - 1 && (at[i]! < far || at[i] === at[i - 1])) i++;
    const [a, b] = [line[i - 1]!, line[i]!];
    const k = (far - at[i - 1]!) / (at[i]! - at[i - 1]! || 1);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  };
}
/**
 * From a hand beside the board to the upper edge of a card: in at the side, along the gap above the card's row, and
 * down. It never crosses a word.
 */
export function toCard(from: Point, card: Point, to: Point): readonly Point[] {
  const x = from.x < W / 2 ? cardAt(0).x - CARD.w / 2 - 14 : cardAt(4).x + CARD.w / 2 + 14;
  const y = card.y - 12;
  return [from, { x, y }, { x: to.x, y }, to];
}
/** `who` null: nobody threw it, the head is a blank of the `tint` of the chair it came from. */
export function dart(ctx: Ctx, who: Who | null, path: Arc | Way, t: number, own = false, tint: string = GOLD): void {
  const on: Way = typeof path === 'function' ? path : (s) => onArc(path, s);
  for (let k = 0; k < 12; k++) { const s = t - 0.3 + (k / 12) * 0.22; if (s < 0) continue; const [a, b] = [on(s), on(s + 0.014)]; line(ctx, `rgba(255, 255, 255, ${(k / 12) * 0.7})`, 1.5 + (k / 12) * 2.4, [a.x, a.y], [b.x, b.y]); }
  const [a, b] = [on(t), on(Math.min(1.02, t + 0.02))];
  const turn = Math.atan2(b.y - a.y, b.x - a.x) - Math.PI / 2;
  // Among the words the stick is shorter, so that the face stays in the gap
  const back = typeof path === 'function' ? 23 : 28;
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(turn);
  line(ctx, INK, 6.5, [0, 2 - back], [0, 0]);
  line(ctx, '#e9d6ae', 3.6, [0, 2 - back], [0, 0]);
  ctx.save(); ctx.translate(0, -5); cup(ctx, 1.5); ctx.restore();
  ctx.translate(0, -back);
  ctx.rotate(-turn);
  if (who !== null) face(ctx, who, 0, 0, own ? 14 : 12.5, { dressed: true, own });
  else { disc(ctx, 0, 0, 14.1, 14.1, INK); disc(ctx, 0, 0, 12.5, 12.5, tint); write(ctx, '?', 0, 1, { size: 18, fill: INK, align: 'center', weight: 800, family: SANS }); }
  ctx.restore();
}

/** The glass booth: nobody hears them. `shut`: the blind is down while anybody still guesses. */
export type Mood = 'happy' | 'bangs' | 'hides' | 'prays' | 'says' | 'calm';
/** Water between the glass and the blind, so everybody sees it at any time. `pours`: it is still coming in. */
function water(ctx: Ctx, x: number, y: number, w: number, h: number, level: number, time: number, pours: boolean): void {
  const top = y + h * (1 - level);
  const wave = (px: number): number => top + Math.sin(px * 0.07 + time * 3.2) * 1.8 + Math.sin(px * 0.031 - time * 2.1) * 1.6;
  const [l, r] = [x - w / 2, x + w / 2];
  if (pours) {
    const px = r - 24;
    line(ctx, 'rgba(120, 205, 255, 0.85)', 11, [px, y + 12], [px + Math.sin(time * 21) * 1.2, top + 3]);
    line(ctx, 'rgba(255, 255, 255, 0.7)', 3, [px - 2, y + 12], [px - 2, top]);
    for (let q = 0; q < 5; q++) { const a = (time * 2.6 + q / 5) % 1; disc(ctx, px + (q - 2) * 9 * a, top - Math.sin(a * Math.PI) * 13, 2.6, 2.6, '#dff3ff'); }
    box(ctx, px - 10, y + 6, 20, 9, 3, INK);
    box(ctx, px - 8, y + 6, 16, 7, 2, BRASS);
  }
  ctx.beginPath();
  ctx.moveTo(l, y + h);
  for (let px = l; px <= r + 6; px += 6) ctx.lineTo(px, wave(px));
  ctx.lineTo(r, y + h);
  ctx.closePath();
  ctx.fillStyle = 'rgba(48, 150, 226, 0.52)';
  ctx.fill();
  ctx.beginPath();
  for (let px = l; px <= r + 6; px += 6) if (px === l) ctx.moveTo(px, wave(px)); else ctx.lineTo(px, wave(px));
  ctx.strokeStyle = '#d6f1ff'; ctx.lineWidth = 2.6; ctx.stroke();
  for (let q = 0; q < 4; q++) { const a = (time * 0.32 + q * 0.27) % 1; const by = y + h - a * h * level; if (by > top + 6) disc(ctx, l + 22 + q * w * 0.24 + Math.sin(time * 2 + q) * 3, by, 2.2 + (q % 2), 2.2 + (q % 2), 'rgba(230, 247, 255, 0.75)'); }
  if (level > 0.3) {
    // Somebody has moved in
    const s = Math.sin(time * 0.55);
    const d = Math.cos(time * 0.55) >= 0 ? 1 : -1;
    ctx.save();
    ctx.translate(x + s * w * 0.36, y + h - h * level * 0.4 + Math.sin(time * 1.7) * 3);
    ctx.scale(d, 1);
    ctx.fillStyle = '#ff8a2e';
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-17, -7 + Math.sin(time * 9) * 2); ctx.lineTo(-17, 7 + Math.sin(time * 9) * 2); ctx.fill();
    disc(ctx, 0, 0, 11, 7, '#ff9d3c'); disc(ctx, 0, -1, 2.4, 6, '#ffd9a8'); disc(ctx, 6.5, -1.6, 2.2, 2.2, INK);
    ctx.restore();
  }
  if (level > 0.48) {
    const dx = l + 30 + Math.sin(time * 0.8) * 6;
    ctx.save();
    ctx.translate(dx, wave(dx) - 3);
    ctx.rotate(Math.sin(time * 2.3) * 0.12);
    ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(0, 1, 17.5, 11, 0, 0, Math.PI * 2); ctx.fill(); disc(ctx, 9, -12, 11, 11, INK);
    ctx.fillStyle = '#ffd83d'; ctx.beginPath(); ctx.ellipse(0, 1, 15.5, 9, 0, 0, Math.PI * 2); ctx.fill(); disc(ctx, 9, -12, 9, 9, '#ffd83d');
    disc(ctx, 12, -14, 1.9, 2.2, INK); box(ctx, 16, -12, 9, 5, 2.4, '#ff7a2e'); disc(ctx, -4, 0, 7, 4.4, '#f2bd22');
    ctx.restore();
  }
}
/**
 * Whoever sits behind the blind, as a shadow on it. It lives by the clock and by nothing else: what they think of the
 * darts must never show here.
 */
function shadow(ctx: Ctx, x: number, y: number, w: number, h: number, level: number, fill: Fill, time: number): void {
  const k = h / 92;
  const beat = (time * 0.11) % 1;
  const px = x + Math.sin(time * 0.42) * w * 0.14;
  const feet = y + h + 15 * k - carried(fill, level, h, time) * 0.75 + Math.sin(time * 2.1) * 1.4;
  softGlow(ctx, x, y + h * 0.45, w * 0.62, [255, 214, 130], 0.55);
  ctx.save();
  ctx.translate(px, feet);
  ctx.scale(k, k);
  ctx.rotate(Math.sin(time * 0.9) * 0.03);
  const ink = '#75617a';
  disc(ctx, 0, -52, 20, 19.5, ink);
  for (const d of [-1, 1]) box(ctx, d * 21 - 4.5, -58, 9, 15, 4, ink);
  ctx.strokeStyle = ink; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, -53, 21, Math.PI, 0); ctx.stroke();
  // The one tuft everybody starts with, whoever it is
  ctx.beginPath(); ctx.moveTo(-2, -68); ctx.quadraticCurveTo(-3, -80, 8, -82); ctx.stroke();
  box(ctx, -19, -34, 38, 40, 13, ink);
  // A cup, now and then; or a scratch behind the ear
  const raise = (from: number, to: number): number => Math.sin(Math.PI * Math.min(1, Math.max(0, (beat - from) / (to - from))));
  const [sip, itch] = [raise(0.15, 0.4), raise(0.6, 0.85)];
  const [cx, cy] = [33 - 15 * sip, -14 - 25 * sip];
  line(ctx, ink, 9, [15, -24], [31, -12 - 6 * sip], [cx, cy]);
  box(ctx, cx - 6, cy - 11, 13, 13, 2, ink);
  line(ctx, ink, 9, [-15, -24], [-30, -16 - 14 * itch], [-31 + 6 * itch, -8 - 46 * itch + (itch > 0.8 ? Math.sin(time * 22) * 2 : 0)]);
  if (level > 0.3) {
    if (fill === 'water') line(ctx, ink, 6, [20, -44], [27, -86]);
    else if (fill === 'popcorn') { ctx.fillStyle = ink; ctx.beginPath(); ctx.moveTo(-17, -92); ctx.lineTo(8, -96); ctx.lineTo(17, -70); ctx.lineTo(-20, -64); ctx.fill(); }
    else if (fill === 'snow') { ctx.fillStyle = ink; ctx.beginPath(); ctx.ellipse(0, -63, 22, 20, 0, Math.PI, 0); ctx.fill(); disc(ctx, 0, -85, 6, 6, ink); }
  }
  ctx.restore();
}
/** A mask, and a pipe that ends well over the water. */
function snorkel(ctx: Ctx, x: number, feet: number, k: number): void {
  const cy = feet - 51 * k;
  line(ctx, INK, 8 * k, [x + 22 * k, cy + 6 * k], [x + 27 * k, cy - 34 * k]);
  line(ctx, '#ff5a45', 4.6 * k, [x + 22 * k, cy + 6 * k], [x + 27 * k, cy - 34 * k]);
  line(ctx, '#ffffff', 4.6 * k, [x + 26.3 * k, cy - 28 * k], [x + 27 * k, cy - 34 * k]);
  line(ctx, INK, 3.4 * k, [x - 21 * k, cy], [x + 21 * k, cy]);
  ctx.strokeStyle = INK; ctx.lineWidth = 6 * k; ctx.beginPath(); ctx.roundRect(x - 16 * k, cy - 9 * k, 32 * k, 17 * k, 7 * k); ctx.stroke();
  ctx.fillStyle = 'rgba(150, 220, 255, 0.42)'; ctx.fill();
  ctx.strokeStyle = '#ffd763'; ctx.lineWidth = 3 * k; ctx.stroke();
}
const hatless = (who: Player): Player => ({ ...who, extra: 'none', ...(who.wear && { wear: { ...who.wear, head: 'bare' } }) });
/**
 * `lift`: how far the blind is up, 0..1. `tape`: what is shown has been recorded a moment ago. `calm`: nobody breathes or pounds. Nobody in it: `who` is
 * null, and `of` says whose booth it is and what its plate says.
 */
export function booth(ctx: Ctx, who: Who | null, x: number, y: number, w: number, h: number, mood: Mood, { lift = 0, time = 0, tape = false, level = 0, pours = false, fill = 'water' as Fill, arrived = 1, calm = false, of = { side: 'up' as Side, name: '' } } = {}): void {
  const { side, name } = who === null ? of : playerOf(who);
  const color = TINT[side];
  box(ctx, x - w / 2 - 7, y - 7, w + 14, h + 38, 9, '#0c0b16');
  box(ctx, x - w / 2 - 4, y - 4, w + 8, h + 32, 7, shade(color, -0.45));
  ctx.save();
  roundedPath(ctx, x - w / 2, y, w, h, 5);
  ctx.clip();
  // Foam on the walls, and one lamp
  ctx.fillStyle = '#2c2742';
  ctx.fillRect(x - w / 2, y, w, h);
  for (let r = 0; r * 17 < h; r++) for (let c = 0; c * 17 < w; c++) box(ctx, x - w / 2 + c * 17 + 1, y + r * 17 + 1, 15, 15, 2, (r + c) % 2 ? '#3a3358' : '#332d4e');
  softGlow(ctx, x, y + 8, w * 0.75, [255, 226, 170], 0.75);
  if (lift > 0 && who !== null) {
    const k = h / 92;
    const beat = Math.sin(time * 16);
    const hop = mood === 'happy' ? 1.2 + Math.abs(Math.sin(time * 9)) * 2.4 : 0;
    // Whoever sits in it floats
    const floats = carried(fill, level, h, time);
    const feet = y + h + 26 * k - floats;
    const pose: NonNullable<Figure['pose']> = mood === 'happy' ? { cheer: 'both', hop, mood: 'pleased' }
      : mood === 'says' ? { cheer: side === 'up' ? 'right' : 'left', facing: { x: side === 'up' ? 0.45 : -0.45, y: 0.9 }, talk: 0.35 + 0.65 * Math.abs(Math.sin(time * 11)) }
      : { facing: { x: 0, y: 1 }, ...(mood === 'bangs' ? { gesture: 'pounds', mood: 'cross' } : mood === 'hides' ? { gesture: 'hides', mood: 'caught' } : mood === 'prays' && { gesture: 'prays' }) };
    // What the filling put on their head takes the place of what they came with
    const hatted = level > 0.3 && (fill === 'popcorn' || fill === 'snow');
    person(ctx, hatted ? hatless(playerOf(who)) : who, x + (mood === 'bangs' ? beat * 1.5 : 0), feet, k, { ...pose, ...(!calm && { time }) });
    if (mood === 'bangs') {
      for (const d of [-1, 1]) if (d * beat > -0.3) for (let r = 0; r < 5; r++) { const a = (r / 5) * Math.PI * 2 + 0.4; line(ctx, '#ffffff', 2, [x + d * 34 * k + Math.cos(a) * 13 * k, feet - 54 * k + Math.sin(a) * 13 * k], [x + d * 34 * k + Math.cos(a) * 19 * k, feet - 54 * k + Math.sin(a) * 19 * k]); }
    }
    // Hands before the face push the mask up on the forehead
    if (level > 0.3 && fill === 'water') snorkel(ctx, x, feet - hop * BODY * k * 0.8 - (mood === 'hides' ? 17 * k : 0), k);
    dressed(ctx, fill, level, x, feet - hop * BODY * k * 0.8 - 51 * k, k, time);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)'; ctx.beginPath(); ctx.moveTo(x - w * 0.36, y); ctx.lineTo(x - w * 0.16, y); ctx.lineTo(x - w * 0.42, y + h); ctx.lineTo(x - w * 0.62, y + h); ctx.fill();
    if (tape) {
      ctx.fillStyle = 'rgba(90, 110, 210, 0.16)'; ctx.fillRect(x - w / 2, y, w, h);
      for (let q = 0; q < h; q += 4) { ctx.fillStyle = 'rgba(0, 0, 0, 0.12)'; ctx.fillRect(x - w / 2, y + q, w, 1.4); }
      const band = ((time * 0.9) % 1) * h;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)'; ctx.fillRect(x - w / 2, y + band, w, 5);
      box(ctx, x - w / 2 + 8, y + 9, 58, 17, 4, '#d8322a');
      write(ctx, 'TEKRAR', x - w / 2 + 37, y + 18.5, { size: 11.5, fill: '#ffffff', align: 'center', weight: 800, family: SANS });
    }
  }
  if (lift < 1) {
    const slat = 9.5;
    ctx.save();
    ctx.translate(0, -h * lift);
    for (let k = 0; k * slat < h; k++) { box(ctx, x - w / 2, y + k * slat, w, slat - 1.4, 1, k % 2 ? '#e6dcc4' : '#efe6d0'); }
    // The lamp in there throws them on the blind
    shadow(ctx, x, y, w, h, level, fill, time + name.length * 7);
    for (let k = 1; k * slat < h; k++) box(ctx, x - w / 2, y + k * slat - 1.6, w, 1.8, 0, 'rgba(48, 34, 44, 0.5)');
    for (const d of [-0.34, 0.34]) box(ctx, x + d * w - 0.8, y, 1.6, h, 0, 'rgba(60, 40, 30, 0.45)');
    ctx.restore();
  }
  if (level > 0.004) {
    if (fill === 'water') water(ctx, x, y, w, h, level, time, pours);
    else if (fill === 'cats') {
      // One more every time, and the third one knows the best seat
      const n = Math.min(3, Math.ceil(level / 0.21));
      const spots = [[-0.33, 1.0, 1], [0.33, 1.0, -1], [0, 0.49, 1]] as const;
      for (let q = 0; q < n; q++) {
        const [dx, dy, flip] = spots[q]!;
        // The newest one is still on its way in from its own side of the booth
        const left = q === n - 1 ? 1 - arrived : 0;
        kitty(ctx, COATS[q % COATS.length]!, x + dx * w - flip * left * left * w * 0.7, y + dy * h - Math.abs(Math.sin(left * Math.PI * 4)) * 5 * left, q === 2 ? 4.6 : 6.4, time + q, q === 2 ? 'loaf' : 'sit', flip);
      }
    } else heap(ctx, fill, x, y, w, h, level, time, pours);
  }
  box(ctx, x - w / 2, y, w, 7, 1, '#efe6d0');
  ctx.restore();
  box(ctx, x - w / 2, y + h + 5, w, 19, 4, INK);
  write(ctx, name, x, y + h + 15, { size: 14, fill: shade(color, 0.3), align: 'center', weight: 700, maxWidth: w - 12 });
}

export const DESK = { w: 200, k: 1.12 } as const;
/** What somebody wears because of what they did. */
export interface Fame { readonly shades?: boolean; readonly notes?: number }
export function sunglasses(ctx: Ctx, x: number, feet: number, k: number, turn: number): void {
  const [cx, cy] = [x + turn * 8 * k, feet - 52 * k];
  line(ctx, INK, 3 * k, [cx - 17 * k, cy - 2 * k], [cx + 17 * k, cy - 2 * k]);
  for (const d of [-1, 1]) { box(ctx, cx + d * 8.5 * k - 7.5 * k, cy - 4.5 * k, 15 * k, 10.5 * k, 4 * k, INK); box(ctx, cx + d * 8.5 * k - 5 * k, cy - 2.6 * k, 4.5 * k, 2 * k, 1, 'rgba(255, 255, 255, 0.6)'); }
}
const SPOTS = [[-11, -31, -0.16], [11, -26, 0.14], [-3, -15, -0.05]] as const;
/** What the others think of it: a paper for each time. `size` of the last one, while it is being slapped on. */
export function notes(ctx: Ctx, x: number, feet: number, k: number, n: number, size = 1): void {
  for (let i = 0; i < n; i++) {
    const [dx, dy, a] = SPOTS[i % 3]!;
    ctx.save();
    ctx.translate(x + dx * k, feet + dy * k);
    ctx.rotate(a);
    const s = k * (i === n - 1 ? size : 1) * 0.92;
    ctx.scale(s, s);
    box(ctx, -19, -8, 40, 18, 1, 'rgba(0, 0, 0, 0.35)');
    box(ctx, -20, -9, 40, 18, 1, i % 2 ? '#ffe48a' : '#fff8e6');
    write(ctx, 'BEN', 0, -3.6, { size: 7.5, fill: INK, align: 'center', weight: 800, family: SANS });
    write(ctx, 'BASTIM', 0, 4.4, { size: 8.4, fill: '#c0322a', align: 'center', weight: 800, family: SANS });
    ctx.restore();
  }
}
/** A row of contestants behind their desk, their names on it. */
export function row(ctx: Ctx, side: Side, names: readonly Name[], x: number, feet: number, pose: Partial<Record<Name, Figure['pose']>>, { gone = [], sinks = {}, fame = {} }: { gone?: readonly Name[]; sinks?: Partial<Record<Name, number>>; fame?: Partial<Record<Name, Fame>> } = {}): void {
  const { w, k } = DESK;
  const n = names.length;
  const across = (i: number): number => x + (i - (n - 1) / 2) * (n > 2 ? 65 : 84);
  names.forEach((name, i) => {
    if (gone.includes(name)) return;
    const px = across(i);
    const y = feet - (name === 'Can' ? 10 : 0) + (sinks[name] ?? 0) * 78;
    const worn = fame[name];
    if (name === 'Can') softGlow(ctx, px, feet - 60, 74, [255, 232, 170], 0.7);
    // Its edge shows behind the shoulder of whoever sits
    if (worn?.notes) for (let q = 0; q < Math.min(3, worn.notes); q++) { ctx.save(); ctx.translate(px - 25 * k - q * 2, y - (30 + q * 7) * k); ctx.rotate(-0.25 - q * 0.2); box(ctx, -12, -8, 24, 17, 1, q % 2 ? '#ffe48a' : '#fff8e6'); box(ctx, -9, -3, 14, 2, 0, '#c0322a'); box(ctx, -9, 2, 10, 2, 0, '#c0322a'); ctx.restore(); }
    person(ctx, name, px, y, k, pose[name]);
    if (worn?.shades) sunglasses(ctx, px, y - (pose[name]?.hop ?? 0) * BODY * k, k, pose[name]?.facing?.x ?? 0);
  });
  const top = feet - 27;
  box(ctx, x - w / 2 - 5, top, w + 10, 9, 4, '#f0dcb4');
  box(ctx, x - w / 2, top + 7, w, 44, 4, shade(TINT[side], -0.42));
  box(ctx, x - w / 2, top + 7, w, 4, 0, 'rgba(0, 0, 0, 0.35)');
  names.forEach((name, i) => {
    const px = across(i);
    const own = name === 'Can';
    box(ctx, px - 31, top + 18, 62, 22, 4, own ? '#ffffff' : INK);
    write(ctx, name, px, top + 29.5, { size: 14, fill: own ? INK : shade(TINT[side], 0.35), align: 'center', weight: 700 });
  });
}
export function bell(ctx: Ctx, x: number, y: number, dull = false): void {
  box(ctx, x - 15, y - 4, 30, 5, 2, INK);
  ctx.fillStyle = dull ? '#5b5673' : BRASS;
  ctx.beginPath(); ctx.arc(x, y - 4, 12.5, Math.PI, 0); ctx.fill();
  disc(ctx, x, y - 17.5, 3, 2.8, dull ? '#6f6a89' : '#f3dca4');
  disc(ctx, x - 5, y - 10, 2.8, 2, dull ? '#6f6a89' : '#f6e7bd');
}
export function score(ctx: Ctx, side: Side, x: number, y: number, found: number, all: number): void {
  box(ctx, x - 107, y, 214, 74, 8, INK);
  box(ctx, x - 103, y + 4, 206, 66, 6, '#1c1830');
  box(ctx, x - 97, y + 10, 44, 54, 5, TINT[side]);
  write(ctx, NUMBER[side], x - 75, y + 39, { size: 40, fill: INK, align: 'center', weight: 800, family: FONT });
  for (let i = 0; i < all; i++) {
    const [lx, ly] = [x - 34 + (i % 5) * 29, y + 24 + Math.floor(i / 5) * 29];
    if (i < found) softGlow(ctx, lx, ly, 20, hexToRgb(TINT[side]), 0.9);
    disc(ctx, lx, ly, 10.5, 10.5, shade(TINT[side], i < found ? 0.4 : -0.4));
    disc(ctx, lx, ly, 8, 8, i < found ? TINT[side] : '#0d0b16');
  }
}
export function applause(ctx: Ctx, x: number, y: number, k: number, on: boolean): void {
  const [w, h] = [128 * k, 32 * k];
  if (on) softGlow(ctx, x, y + h / 2, 84 * k, [255, 120, 80], 0.8);
  box(ctx, x - w / 2 - 4, y - 4, w + 8, h + 8, 7, INK);
  box(ctx, x - w / 2, y, w, h, 5, on ? '#ff5a45' : '#3c2431');
  write(ctx, 'ALKIŞ', x, y + h / 2 + 1, { size: 21 * k, fill: on ? '#fff8e6' : '#7d5561', align: 'center', weight: 800, family: SANS });
}
/** `hop`: 0..1, how far one of them is off its perch because somebody has poked it. */
export function owls(ctx: Ctx, xs: readonly number[], y: number, k: number, glad: boolean, look: (x: number) => number, time = 0, awake = 1.05, hop: (i: number) => number = () => 0): void {
  xs.forEach((x, i) => { ctx.save(); ctx.translate(x, y - hop(i) * 16); ctx.scale(k, k); drawSpectatorOwl(ctx, { id: `${i}`, name: '', plumage: plumageOf(i), at: { x: 0, y: 0 }, lift: glad ? Math.max(0, Math.sin(time * 9 + i * 1.7)) * 1.6 + (i % 2 && !time ? 1.4 : 0) : 0, pose: { turn: look(x), awake, wings: glad ? 0.75 + 0.25 * Math.sin(time * 14 + i) : 0 } }); ctx.restore(); });
}
export function curtain(ctx: Ctx, w: number, h: number): void {
  for (let x = 0; x < w; x += 34) { const g = ctx.createLinearGradient(x, 0, x + 34, 0); g.addColorStop(0, '#231a45'); g.addColorStop(0.5, '#3a2c6b'); g.addColorStop(1, '#1f173d'); ctx.fillStyle = g; ctx.fillRect(x, 0, 34.5, h); }
}

export function room(ctx: Ctx): void {
  curtain(ctx, W, 664);
  const f = ctx.createLinearGradient(0, 640, 0, H);
  f.addColorStop(0, '#4b3a63');
  f.addColorStop(1, '#2a2140');
  ctx.fillStyle = f;
  ctx.fillRect(0, 656, W, H - 656);
  box(ctx, 0, 652, W, 5, 0, '#8b6bb8');
}
/** `chase`: seconds; the bulbs run while something goes well. */
export function frame(ctx: Ctx, chase = 0, wood = '#a3352f'): void {
  // The board, with bulbs around it
  const step = Math.floor(chase * 7);
  const [bx, by, bw, bh] = [W / 2 - 360, 138, 720, 502];
  box(ctx, bx - 14, by - 14, bw + 28, bh + 28, 18, INK);
  box(ctx, bx - 11, by - 11, bw + 22, bh + 22, 16, wood);
  const lamp = (x: number, y: number, on: boolean): void => { if (on) softGlow(ctx, x, y, 11, [255, 220, 140], 0.8); disc(ctx, x, y, 3.6, 3.6, on ? '#fff0c0' : '#e0a048'); };
  for (let i = 0; i <= 30; i++) for (const y of [by - 5, by + bh + 5]) lamp(bx + (i / 30) * bw, y, (i + step) % 2 === 0);
  for (let i = 1; i < 21; i++) for (const x of [bx - 5, bx + bw + 5]) lamp(x, by + (i / 21) * bh, (i + step) % 2 === 1);
  wall(ctx, bx, by, bw, bh, Array.from({ length: 25 }, (_, i) => cardAt(i)));
}
/** `turn` 0..1: the letters are still turning; at 0 there is nothing on it yet. `used`: lamps that have gone out; the small one is the one more. */
export function clueBoard(ctx: Ctx, side: Side, word: string, number: number, used: number, { turn = 1, extra = 0 } = {}): void {
  const color = TINT[side];
  box(ctx, W / 2 - 216, 8, 432, 104, 12, INK);
  box(ctx, W / 2 - 212, 12, 424, 96, 10, color);
  box(ctx, W / 2 - 206, 18, 412, 84, 7, '#100e1c');
  const shown = turn >= 1 ? word : turn <= 0 ? '' : [...word].map((c, i) => (turn > (i + 1) / (word.length + 1) ? c : 'AEKRNOŞÇÜ'[Math.floor(noise(i, Math.floor(turn * 24)) * 9)]!)).join('');
  const size = Math.min(50, 400 / word.length);
  write(ctx, shown, W / 2 - 46, 51, { size, fill: turn >= 1 ? '#fff6dc' : '#a79f8a', align: 'center', weight: 800, family: SANS });
  box(ctx, W / 2 + 122, 26, 66, 66, 8, color);
  if (turn >= 1) write(ctx, String(number), W / 2 + 155, 61, { size: 52, fill: INK, align: 'center', weight: 800, family: SANS });
  if (turn >= 1) for (let i = 0; i <= number; i++) {
    const x = W / 2 - 46 + (i - number / 2) * 32;
    const last = i === number;
    const r = (last ? 5.5 : 8) + (last ? extra * 3 : 0);
    if (i >= used) softGlow(ctx, x, 88, 19 + (last ? extra * 16 : 0), [255, 214, 130], 0.8);
    disc(ctx, x, 88, r + 2, r + 2, BRASS);
    disc(ctx, x, 88, r, r, i >= used ? '#ffd98a' : '#0d1017');
  }
}
/** The same board after a wrong word: who it was, if it was somebody alone, and what the announcer has to say. `s`: 0..1, how far it has come. */
export function verdict(ctx: Ctx, side: Side, who: Who | null, text: string, s: number): void {
  const color = TINT[side];
  box(ctx, W / 2 - 216, 8, 432, 104, 12, INK);
  box(ctx, W / 2 - 212, 12, 424, 96, 10, color);
  box(ctx, W / 2 - 206, 18, 412, 84, 7, '#100e1c');
  ctx.save();
  ctx.beginPath(); ctx.rect(W / 2 - 206, 18, 412, 84); ctx.clip();
  ctx.translate(0, (1 - s) * 84);
  const name = who === null ? null : playerOf(who).name;
  if (who !== null) {
    softGlow(ctx, W / 2 - 160, 60, 62, hexToRgb(color), 0.5);
    face(ctx, who, W / 2 - 160, 60, 31, { dressed: true });
    write(ctx, name!, W / 2 - 112, 44, { size: 32, fill: color, align: 'left', weight: 800, family: SANS, maxWidth: 284 });
  }
  // It never runs to the edge of the sign
  const room = name ? 284 : 364;
  ctx.font = `700 24px ${SANS}`;
  const size = Math.min(24, (24 * room) / ctx.measureText(text).width);
  write(ctx, text, name ? W / 2 - 112 : W / 2, name ? 78 : 61, { size, fill: '#fff6dc', align: name ? 'left' : 'center', weight: 700, family: SANS });
  ctx.restore();
}
/** How it ended, where the clue has been all along; without a side, in the gold of the studio. */
export function headline(ctx: Ctx, side: Side | null, text: string, s: number, under = ''): void {
  const color = side ? TINT[side] : GOLD;
  box(ctx, W / 2 - 216, 8, 432, 104, 12, INK);
  box(ctx, W / 2 - 212, 12, 424, 96, 10, color);
  box(ctx, W / 2 - 206, 18, 412, 84, 7, '#100e1c');
  ctx.save();
  ctx.beginPath(); ctx.rect(W / 2 - 206, 18, 412, 84); ctx.clip();
  ctx.translate(0, (1 - s) * 84);
  const line = (words: string, y: number, most: number): void => {
    ctx.font = `800 ${most}px ${SANS}`;
    write(ctx, words, W / 2, y, { size: Math.min(most, (most * 364) / ctx.measureText(words).width), fill: '#fff6dc', align: 'center', weight: 800, family: SANS });
  };
  if (under) { line(text, 45, 30); line(under, 80, 26); }
  else line(text, 61, 36);
  ctx.restore();
}
export function testCard(ctx: Ctx, w: number, h: number): void {
  ['#d9d9d9', '#d8c84a', '#54c4cf', '#5cb85a', '#c458b8', '#d0453e', '#3f55c4'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(i * (w / 7), 0, w / 7 + 1, h); });
  for (let y = 0; y < h; y += 4) { ctx.fillStyle = 'rgba(0, 0, 0, 0.1)'; ctx.fillRect(0, y, w, 1.6); }
}

import type { Point } from '../engine';
import { plant } from '../ui/team-art/decor';
import { softGlow } from '../ui/team-art/light';
import { write } from '../ui/team-art/text';
import { FONT, box, disc, fade, hexToRgb, noise, roundedPath, shade, type Ctx } from '../ui/scene/paint';
import { AMBER, NUMBER, TINT, WORDS, lampsOf, ownerOf, type Side, type Word } from './data';
import { deskAt } from './desk';
import { INK, type Hall } from './hall';
import { glassAt, tileAt, type Plan } from './plan';

/**
 * What the hall stands on. `two` is the floor of the second round; A the switchboard, B lit glass, C a carpet,
 * and D the glass of B with the lines of A in its frame. `tel` has no tiles at all: see telephones.ts.
 */
export type Floor = 'two' | 'A' | 'B' | 'C' | 'D' | 'tel';
let style: Floor = 'two';
export const setFloor = (next: Floor): void => { style = next; };
export const floorNow = (): Floor => style;
/**
 * How a word that has been opened looks. 0: as in the third round. 1: its lamps change colour, the glass stays.
 * 2: that, softer, and the lines in the frame carry it. 3: it steps back into dusk with only its lamps lit, and
 * its label is a plate of enamel, so that what is still amber is what is still to be played.
 */
export type Take = 0 | 1 | 2 | 3;
let take: Take = 0;
export const setTake = (next: Take): void => { take = next; };
export const takeNow = (): Take => (style === 'D' ? take : 0);
const wired = (): boolean => style === 'A' || style === 'D';
const glass = (): boolean => style === 'B' || style === 'D';

const isSide = (state: Side | 'dull' | undefined): state is Side => state === 'up' || state === 'down';
const BRASS = '#c79a52';
/** Half of the seam between two tiles. */
const seam = (): number => (style === 'C' ? 0 : wired() ? 5 : 3.5);

export function drawGround(ctx: Ctx, p: Plan, s: Hall): void {
  const h = p.h - p.top;
  // Boards, all the way to the walls
  ctx.fillStyle = '#2e2019';
  ctx.fillRect(0, p.top, p.w, h);
  for (const x0 of [0, p.w - p.left]) for (let i = 0; i * 21 < p.left; i++) {
    const w = Math.min(21, p.left - i * 21);
    box(ctx, x0 + i * 21, p.top, w - 1, h, 0, shade('#4a3324', noise(i, x0 ? 9 : 5) * 0.09 - 0.05));
    for (let k = 0; k < 4; k++) box(ctx, x0 + i * 21, p.top + ((k + noise(i, k + 20)) * h) / 4, w - 1, 1.4, 0, 'rgba(16, 9, 6, 0.55)');
  }
  for (const side of ['up', 'down'] as const) runner(ctx, p, side, s.turn === side);
  const [x, w] = [p.left, p.tile.w * 5];
  if (style === 'C') carpet(ctx, p);
  else {
    // The frame that holds the tiles; under A and D it is a duct with room for the lines
    box(ctx, x - 5, p.top - 1, w + 10, h + 9, 3, style === 'A' ? '#0f0b09' : '#0b0e14');
    ctx.fillStyle = style === 'A' ? 'rgba(199, 154, 82, 0.5)' : style === 'D' ? 'rgba(199, 154, 82, 0.34)' : 'rgba(150, 170, 200, 0.2)';
    for (let i = 0; i <= 5; i++) for (const d of [-1, 1]) {
      ctx.fillRect(x + i * p.tile.w + d * (seam() - 0.6) - 0.5, p.top, 1, h);
      if (i > 0) ctx.fillRect(x, p.top + i * p.tile.h + d * (seam() - 0.6) - 0.5, w, 1);
    }
  }
  corners(ctx, p, s);
}

/** From the lift along the bench, in the colour of its floor. */
export function runner(ctx: Ctx, p: Plan, side: Side, plays: boolean): void {
  const x = side === 'up' ? 0 : p.w - p.left;
  const [l, w, y, h] = [x + 11, p.left - 24, p.top + 5, p.h - p.top - 14];
  const color = shade(TINT[side], plays ? -0.42 : -0.72);
  box(ctx, l + 2, y + 3, w, h, 3, 'rgba(0, 0, 0, 0.4)');
  box(ctx, l, y, w, h, 3, color);
  for (let k = 0; k < h; k += 3) box(ctx, l, y + k, w, 1, 0, 'rgba(0, 0, 0, 0.07)');
  for (const d of [6, w - 9]) box(ctx, l + d, y + 5, 3, h - 10, 1, plays ? TINT[side] : shade(TINT[side], -0.5));
  for (let i = 0; i * 6 < w - 4; i++) box(ctx, l + 3 + i * 6, y + h, 1.6, 6, 0, '#d9c49a');
}

function corners(ctx: Ctx, p: Plan, s: Hall): void {
  const at = (x: number, y: number, k: number, draw: () => void): void => { ctx.save(); ctx.translate(x, y); ctx.scale(k, k); draw(); ctx.restore(); };
  const [play, wait] = s.turn === 'up' ? [0, p.w] : [p.w, 0];
  const glassY = glassAt(p, s.turn === 'up' ? 'down' : 'up').y;
  at(wait === 0 ? 20 : p.w - 20, glassY + 4, 3.6, () => plant(ctx, 0, 0, 1));
  const [x, y] = [play === 0 ? 34 : p.w - 34, p.h - 20];
  if (wired()) {
    // What is left of the cable, still on its drum
    disc(ctx, x, y + 6, 30, 7, 'rgba(0, 0, 0, 0.5)');
    for (const d of [-1, 1]) { disc(ctx, x + d * 15, y - 19, 8, 25, d < 0 ? '#5e4029' : '#8a6040'); disc(ctx, x + d * 15, y - 19, 5.5, 21, d < 0 ? '#4d3421' : '#a37550'); }
    for (let i = 0; i < 5; i++) box(ctx, x - 13 + i * 5, y - 34, 4.4, 31, 2, i % 2 ? TINT.up : TINT.down);
    disc(ctx, x + 15, y - 19, 7.6, 24.5, '#8a6040');
    disc(ctx, x + 15, y - 19, 5.4, 20, '#a37550');
    disc(ctx, x + 15, y - 19, 2, 5, '#2b1c12');
  } else if (style === 'B') at(x, y + 6, 6.4, () => plant(ctx, 0, 0, 1));
  else {
    // A pouf, for whoever cannot wait standing
    disc(ctx, x, y + 6, 31, 8, 'rgba(0, 0, 0, 0.5)');
    box(ctx, x - 27, y - 22, 54, 28, 12, '#8a4a34');
    for (let i = 0; i < 5; i++) box(ctx, x - 20 + i * 9, y - 14, 2, 18, 1, '#d59a4e');
    disc(ctx, x, y - 20, 27, 8.5, '#b4694a');
    disc(ctx, x, y - 21, 3, 1.4, '#f0c26c');
  }
}

/** One piece, with a border: the fields are drawn on it by `drawField`. */
function carpet(ctx: Ctx, p: Plan): void {
  const [x, y, w, h] = [p.left - 9, p.top, p.tile.w * 5 + 18, p.h - p.top];
  box(ctx, x + 3, y + 3, w, h, 2, 'rgba(0, 0, 0, 0.5)');
  for (let i = 0; i * 6 < h; i++) for (const fx of [x - 6, x + w - 1]) box(ctx, fx, y + 2 + i * 6, 7, 1.6, 0, '#d9c49a');
  box(ctx, x, y, w, h, 2, '#5c2a24');
  for (let i = 0; i * 14 < h; i++) for (const fx of [x + 4, x + w - 4]) diamond(ctx, fx, y + 8 + i * 14, 3, 5, i % 2 ? '#e0b060' : '#efe0bc');
}
function diamond(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x, y - ry); ctx.lineTo(x + rx, y); ctx.lineTo(x, y + ry); ctx.lineTo(x - rx, y);
  ctx.fill();
}

export function drawField(ctx: Ctx, p: Plan, s: Hall, word: Word, i: number): void {
  const at = tileAt(p, i);
  const g = seam();
  const { up = 0, edge = 0, drains = false } = s.raised?.[word] ?? {};
  const state = s.open?.[word];
  const [x, y, w, h] = [at.x + g, at.y + g - up, p.tile.w - g * 2, p.tile.h - g * 2];
  if (up > 0) {
    // Light, or the dark of the underlay, comes out from under what has risen
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(x - 3, y + h, w + 6, up + 7);
    if (glass()) { ctx.save(); ctx.globalCompositeOperation = 'screen'; softGlow(ctx, x + w / 2, y + h + up, w * 0.55, [255, 190, 100], 0.8); ctx.restore(); }
    else box(ctx, x, y + h - 2, w, up + 2, 1, style === 'C' ? '#3d1c18' : '#22150e');
  }
  ctx.save();
  roundedPath(ctx, x, y, w, h, style === 'C' ? 0 : 3);
  ctx.clip();
  const box4 = { x, y, w, h };
  if (style === 'A') panel(ctx, box4, i, state);
  else if (takeNow() > 0) lightBox(ctx, box4, i, s, word, up > 0);
  else if (glass()) pane(ctx, box4, i, state, up > 0);
  else woven(ctx, box4, i, state);
  if (isSide(state) && takeNow() === 0) {
    fade(ctx, 0.3);
    write(ctx, NUMBER[state], at.x + p.tile.w / 2, y + h * 0.65, { size: 62, fill: INK, align: 'center', weight: 800, family: FONT });
    ctx.globalAlpha = 1;
  }
  const owner = ownerOf(word);
  if (s.key && !state && owner !== 'none' && takeNow() === 0) { fade(ctx, owner === 'cat' ? 0.85 : 0.5); ctx.fillStyle = owner === 'cat' ? '#000000' : shade(TINT[owner], -0.4); ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1; }
  ctx.restore();
  const ey = y + h - 5;
  if (up > 0 || edge > 0) {
    box(ctx, x, ey - 1.5, w, 8, 2, '#0a0705');
    if (drains) box(ctx, x + 1, ey, (w - 2) * Math.min(1, edge + 0.42), 5, 2, 'rgba(255, 207, 107, 0.28)');
    if (edge > 0) { softGlow(ctx, x + (w - 2) * edge, ey + 2, 32, [255, 207, 107], 0.9); box(ctx, x + 1, ey, (w - 2) * edge, 5, 2, '#ffd470'); }
  }
}
interface Area { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** A: walnut under varnish, screwed down, with a socket for a line. */
function panel(ctx: Ctx, { x, y, w, h }: Area, i: number, state: Side | 'dull' | undefined): void {
  const wood = state === 'dull' ? '#211915' : shade((i + Math.floor(i / 5)) % 2 ? '#6b4429' : '#7a4f30', noise(i, 77) * 0.06 - 0.03);
  ctx.fillStyle = wood;
  ctx.fillRect(x, y, w, h);
  ctx.lineWidth = 1;
  for (let k = 0; k < 9; k++) {
    const gy = y + 6 + k * (h / 9) + noise(i, k) * 5;
    ctx.strokeStyle = `rgba(30, 15, 7, ${0.14 + noise(i, k + 30) * 0.16})`;
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.bezierCurveTo(x + w * 0.3, gy - 5 + noise(k, i) * 9, x + w * 0.6, gy + 6 - noise(k, i + 4) * 11, x + w, gy + 1);
    ctx.stroke();
  }
  if (state !== 'dull') {
    const sheen = ctx.createLinearGradient(x, y, x + w * 0.7, y + h);
    sheen.addColorStop(0.15, 'rgba(255, 220, 160, 0)');
    sheen.addColorStop(0.45, 'rgba(255, 220, 160, 0.13)');
    sheen.addColorStop(0.7, 'rgba(255, 220, 160, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(x, y, w, h);
  }
  if (isSide(state)) {
    fade(ctx, 0.5);
    ctx.fillStyle = TINT[state];
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    softGlow(ctx, x + w / 2, y + h * 0.65, w * 0.6, hexToRgb(TINT[state]), 0.75);
  }
  ctx.strokeStyle = 'rgba(20, 10, 5, 0.5)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x + 5, y + 33, w - 10, h - 40);
  for (const [sx, sy] of [[x + w - 12, y + 40], [x + 12, y + h - 13], [x + w - 12, y + h - 13]] as const) { disc(ctx, sx, sy, 3.2, 3.2, state === 'dull' ? '#4d3d28' : BRASS); box(ctx, sx - 2.2, sy - 0.5, 4.4, 1, 0, '#4a3212'); }
  const [jx, jy] = [x + 15, y + 44];
  disc(ctx, jx, jy, 9.5, 9.5, state === 'dull' ? '#4d3d28' : '#efcf90');
  disc(ctx, jx, jy, 7.5, 7.5, state === 'dull' ? '#30261a' : BRASS);
  disc(ctx, jx, jy, 4.4, 4.4, '#090605');
}

/** B and D: a box of light in a metal frame. */
function pane(ctx: Ctx, { x, y, w, h }: Area, i: number, state: Side | 'dull' | undefined, risen: boolean): void {
  const warm = 0.86 + noise(i, 61) * 0.2;
  ctx.fillStyle = isSide(state) ? shade(TINT[state], -0.18) : state === 'dull' ? '#0e1117' : '#3f2612';
  ctx.fillRect(x, y, w, h);
  if (isSide(state)) softGlow(ctx, x + w / 2, y + h * 0.62, w * 0.62, hexToRgb(TINT[state]), 1);
  else if (state !== 'dull') {
    softGlow(ctx, x + w / 2, y + h * 0.72, w * 0.66, [232, 138, 48], (risen ? 1 : 0.72) * warm);
    // The lamps behind the milky glass
    for (let k = 0; k < 8; k++) {
      const [bx, by] = [x + w * (0.14 + (k % 4) * 0.24), y + h * (k < 4 ? 0.5 : 0.8)];
      softGlow(ctx, bx, by, 21, [255, 208, 130], (risen ? 0.95 : 0.5) * warm);
      disc(ctx, bx, by, 2.6, 2.6, `rgba(255, 236, 190, ${risen ? 0.8 : 0.3})`);
    }
  }
  // Thick at the rim, and somebody else's lamp in it
  const rim = isSide(state) ? 'rgba(255, 255, 255, 0.45)' : state === 'dull' ? 'rgba(150, 165, 190, 0.16)' : 'rgba(255, 224, 170, 0.34)';
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.4;
  roundedPath(ctx, x + 2.4, y + 2.4, w - 4.8, h - 4.8, 2);
  ctx.stroke();
  ctx.fillStyle = `rgba(255, 255, 255, ${state === 'dull' ? 0.03 : 0.07})`;
  for (const [a, b] of [[0.62, 0.13], [0.8, 0.045]] as const) {
    ctx.beginPath();
    ctx.moveTo(x + w * a, y); ctx.lineTo(x + w * (a + b), y); ctx.lineTo(x + w * (a + b) - 46, y + h); ctx.lineTo(x + w * a - 46, y + h);
    ctx.fill();
  }
  if (state === 'dull') crack(ctx, { x, y, w, h });
}
function crack(ctx: Ctx, { x, y, w, h }: Area): void {
  ctx.strokeStyle = 'rgba(190, 200, 220, 0.2)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (const [a, b, c, d] of [[0.2, 0.32, 0.34, 0.6], [0.34, 0.6, 0.26, 1], [0.34, 0.6, 0.62, 0.72], [0.62, 0.72, 0.7, 1], [0.62, 0.72, 0.96, 0.6]] as const) { ctx.moveTo(x + w * a, y + h * b); ctx.lineTo(x + w * c, y + h * d); }
  ctx.stroke();
}

/** One and the same box for every state: only what its lamps do is different. */
function lightBox(ctx: Ctx, { x, y, w, h }: Area, i: number, s: Hall, word: Word, risen: boolean): void {
  const state = s.open?.[word];
  const owner = ownerOf(word);
  // Once everything is known, a word that nobody found has its owner's light as well, at half its strength
  const found = isSide(state);
  const side = found ? state : s.key && !state && (owner === 'up' || owner === 'down') ? owner : null;
  const out = !side && (state === 'dull' || (s.key === true && !state));
  const dusk = takeNow() === 3 && side !== null;
  const lamps = side ? lampsOf(side) : AMBER;
  const warm = 0.86 + noise(i, 61) * 0.2;
  const full = side ? (found ? (takeNow() === 2 ? 0.62 : dusk ? 0.46 : 1) : 0.34) : risen ? 1.39 : 1;
  ctx.fillStyle = out ? '#17130f' : dusk ? shade(lamps.base, -0.3) : lamps.base;
  ctx.fillRect(x, y, w, h);
  if (!out) {
    const low = dusk ? 0.98 : 0.72;
    softGlow(ctx, x + w / 2, y + h * low, w * 0.66, lamps.glow, Math.min(1, 0.72 * full * warm * (side ? 1.15 : 1)));
  }
  for (let k = 0; k < 8; k++) {
    const [bx, by] = [x + w * (0.14 + (k % 4) * 0.24), y + h * (k < 4 ? 0.5 : 0.8)];
    if (out) { disc(ctx, bx, by, 3, 3, '#2b241c'); disc(ctx, bx - 0.8, by - 0.9, 0.9, 0.8, 'rgba(255, 240, 210, 0.16)'); continue; }
    softGlow(ctx, bx, by, dusk ? 17 : 21, lamps.lamp, Math.min(0.95, (dusk && found ? 0.8 : 0.5 * full) * warm));
    fade(ctx, risen ? 0.8 : side && found ? (dusk ? 1 : 0.62) : 0.3);
    disc(ctx, bx, by, dusk ? 3 : 2.6, dusk ? 3 : 2.6, `rgb(${lamps.lamp.join()})`);
    ctx.globalAlpha = 1;
  }
  if (out && s.key && owner === 'cat') {
    // Its lamps are out, and somebody looks back
    softGlow(ctx, x + w / 2, y + h * 0.64, 58, [255, 190, 90], 0.4);
    for (const d of [-1, 1]) { disc(ctx, x + w / 2 + d * 17, y + h * 0.64, 11, 9.5, '#ffcf6b'); disc(ctx, x + w / 2 + d * 17, y + h * 0.64, 3, 8.6, '#120d08'); disc(ctx, x + w / 2 + d * 17 - 3, y + h * 0.58, 1.7, 1.7, '#fff6dc'); }
  }
  ctx.strokeStyle = out ? 'rgba(190, 170, 140, 0.13)' : `rgba(${lamps.lamp.join()}, ${side ? 0.36 : 0.34})`;
  ctx.lineWidth = 1.4;
  roundedPath(ctx, x + 2.4, y + 2.4, w - 4.8, h - 4.8, 2);
  ctx.stroke();
  ctx.fillStyle = `rgba(255, 255, 255, ${out ? 0.035 : 0.07})`;
  for (const [a, b] of [[0.62, 0.13], [0.8, 0.045]] as const) {
    ctx.beginPath();
    ctx.moveTo(x + w * a, y); ctx.lineTo(x + w * (a + b), y); ctx.lineTo(x + w * (a + b) - 46, y + h); ctx.lineTo(x + w * a - 46, y + h);
    ctx.fill();
  }
  if (dusk && found) {
    // Let down by a finger's breadth: the edge of the frame throws its shadow in
    const sunk = ctx.createLinearGradient(0, y, 0, y + 16);
    sunk.addColorStop(0, 'rgba(0, 0, 0, 0.7)');
    sunk.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sunk;
    ctx.fillRect(x, y, w, 16);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(x, y, 3.5, h);
  }
}

/** C: a field of the carpet. The pattern keeps to the part below the name. */
function woven(ctx: Ctx, { x, y, w, h }: Area, i: number, state: Side | 'dull' | undefined): void {
  const odd = (i + Math.floor(i / 5)) % 2 === 1;
  const [ground, thread, light] = isSide(state) ? [shade(TINT[state], -0.3), shade(TINT[state], 0), shade(TINT[state], 0.35)]
    : state === 'dull' ? ['#3a322d', '#443b35', '#4b423b'] : odd ? ['#8a4a34', '#9b5a3f', '#b97a4c'] : ['#7a3a30', '#8c4a3a', '#ad6b47'];
  ctx.fillStyle = ground;
  ctx.fillRect(x, y, w, h);
  const [cx, cy] = [x + w / 2, y + 32 + (h - 34) / 2];
  // A stepped diamond, as looms make them
  for (const [n, fill] of [[6, thread], [4, ground], [2.6, light], [1.4, ground]] as const) for (let k = -Math.floor(n); k <= n; k++) box(ctx, cx - (n + 0.6 - Math.abs(k)) * 11, cy + k * 6 - 3, (n + 0.6 - Math.abs(k)) * 22, 6.2, 0, fill);
  for (const dx of [-1, 1]) for (const k of [-1, 0, 1]) box(ctx, cx + dx * (w / 2 - 14) - (k === 0 ? 7 : 3.5), cy + k * 7 - 3.5, k === 0 ? 14 : 7, 7, 0, thread);
  ctx.strokeStyle = light;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(x + 3, y + 1.5, w - 6, h - 4);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(20, 8, 6, 0.1)';
  for (let k = 0; k < h; k += 3) ctx.fillRect(x, y + k, w, 1);
  if (isSide(state)) softGlow(ctx, cx, cy, w * 0.5, hexToRgb(TINT[state]), 0.35);
}

/** The lines of light in the seams, from a floor's desk to every word it has. */
export function drawLines(ctx: Ctx, p: Plan, s: Hall): void {
  if (!wired()) return;
  const y0 = p.top - 6;
  box(ctx, p.left - 5, y0 - 5, p.tile.w * 5 + 10, 11, 2, '#0d0a09');
  box(ctx, p.left - 5, y0 - 5, p.tile.w * 5 + 10, 1.2, 0, BRASS);
  // First what both throw around them, then the lines: neither may wash the other out
  for (const pass of ['glow', 'line'] as const) for (const side of ['up', 'down'] as const) {
    const lane = side === 'up' ? -2.6 : 2.6;
    const from = deskAt(p, side).x;
    const paths = WORDS.flatMap((word, i) => {
      if (s.open?.[word] !== side) return [];
      const at = tileAt(p, i);
      const ends = style === 'A' ? { x: at.x + 20, y: at.y + 49 } : { x: at.x + 12, y: at.y + 17 };
      return [{ word, points: [{ x: from, y: p.top - 15 }, { x: from, y: y0 + lane }, { x: at.x + lane, y: y0 + lane }, { x: at.x + lane, y: ends.y }, ends] satisfies Point[] }];
    });
    const strong = takeNow() === 2;
    const color = takeNow() > 0 ? lampsOf(side).line : TINT[side];
    if (takeNow() >= 2 && pass === 'line') for (const { word } of paths) {
      // The frame of the tile belongs to the line
      const at = tileAt(p, WORDS.indexOf(word));
      for (const [width, ink, a] of strong ? [[13, color, 0.24], [4, color, 1], [1.3, shade(color, 0.7), 1]] as const : [[2, color, 0.75]] as const) {
        ctx.save();
        fade(ctx, a);
        ctx.strokeStyle = ink;
        ctx.lineWidth = width;
        roundedPath(ctx, at.x + 5, at.y + 5, p.tile.w - 10, p.tile.h - 10, 4);
        ctx.stroke();
        ctx.restore();
      }
    }
    const trace = (all: typeof paths, width: number, ink: string): void => {
      ctx.strokeStyle = ink;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const { points } of all) points.forEach((q, k) => (k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      ctx.stroke();
    };
    if (pass === 'glow') {
      ctx.save();
      fade(ctx, strong ? 0.34 : 0.28);
      trace(paths, strong ? 15 : 11, color);
      ctx.restore();
      continue;
    }
    trace(paths, strong ? 4.2 : 3.4, color);
    trace(paths, strong ? 1.6 : 1.1, shade(color, strong ? 0.85 : 0.75));
    const now = paths.filter(({ word }) => word === s.burst);
    if (now.length > 0) {
      trace(now, 5, shade(TINT[side], 0.5));
      trace(now, 2.4, '#ffffff');
      for (const q of now[0]!.points.slice(1)) softGlow(ctx, q.x, q.y, 26, [255, 255, 255], 0.75);
    }
    for (const { points } of paths) { const end = points.at(-1)!; disc(ctx, end.x, end.y, 5, 5, shade(color, 0.2)); disc(ctx, end.x, end.y, 2.4, 2.4, '#ffffff'); }
  }
  if (style === 'A') WORDS.forEach((word, i) => { if (s.open?.[word] === 'dull') { const at = tileAt(p, i); ctx.strokeStyle = '#5b554d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(at.x + 20, at.y + 49); ctx.quadraticCurveTo(at.x + 26, at.y + 66, at.x + 36, at.y + 64); ctx.stroke(); } });
}

/** At the right end of a label: dark until the word has been opened by somebody. */
export function drawSignal(ctx: Ctx, x: number, y: number, state: Side | 'dull' | undefined): void {
  if (style !== 'A') return;
  if (isSide(state)) softGlow(ctx, x, y, 18, hexToRgb(TINT[state]), 1);
  disc(ctx, x, y, 5.6, 5.6, state === 'dull' ? '#1c1815' : '#6b4d22');
  disc(ctx, x, y, 4, 4, isSide(state) ? '#ffffff' : state === 'dull' ? '#0c0a09' : '#c98f3a');
  if (!state) disc(ctx, x - 1.2, y - 1.4, 1.2, 1, '#ffe6ae');
}

/** The holder of a label: brass, or on the carpet a tape that has been sewn on. */
export function drawTape(ctx: Ctx, x: number, y: number, w: number, h: number, card: string): void {
  box(ctx, x + 1.5, y + 2.5, w, h, 1, 'rgba(0, 0, 0, 0.35)');
  box(ctx, x, y, w, h, 1, card);
  ctx.strokeStyle = 'rgba(90, 50, 30, 0.6)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(x + 2.2, y + 2.2, w - 4.4, h - 4.4);
  ctx.setLineDash([]);
}

/** Under the feet: a soft shadow that falls away from the light, which is on the side of whoever plays. */
export function drawShade(ctx: Ctx, at: Point, turn: Side): void {
  const d = turn === 'up' ? 1 : -1;
  ctx.save();
  ctx.translate(at.x + d * 11, at.y - 3);
  ctx.scale(1, 0.3);
  softGlow(ctx, 0, 0, 44, [0, 0, 0], 0.95);
  ctx.restore();
}

/** Light on the floor around those who are making up their minds; on glass it comes from below, onto them too. */
export function drawPool(ctx: Ctx, p: Plan, s: Hall): void {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const [word, { up }] of Object.entries(s.raised ?? {}) as [Word, { up: number }][]) {
    const at = tileAt(p, WORDS.indexOf(word));
    ctx.save();
    ctx.translate(at.x + p.tile.w / 2, at.y + p.tile.h * 0.72);
    ctx.scale(1, 0.62);
    softGlow(ctx, 0, 0, 90 + up * 7, [255, 200, 120], 0.2 + up * 0.028);
    ctx.restore();
  }
  ctx.restore();
}
export function drawUnderlight(ctx: Ctx, p: Plan, s: Hall): void {
  if (!glass()) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const { at } of s.people) {
    const i = WORDS.findIndex((_, k) => { const t = tileAt(p, k); return at.x > t.x && at.x < t.x + p.tile.w && at.y > t.y && at.y < t.y + p.tile.h; });
    if (i < 0) continue;
    const state = s.open?.[WORDS[i]!];
    if (state !== 'dull') softGlow(ctx, at.x, at.y - 8, 36, isSide(state) ? (takeNow() > 0 ? lampsOf(state).glow : hexToRgb(TINT[state])) : [255, 190, 110], 0.42);
  }
  ctx.restore();
}

import type { Point } from '../engine';
import { softGlow } from '../ui/team-art/light';
import { SANS, write } from '../ui/team-art/text';
import { box, disc, hexToRgb, noise, shade, wrap, type Ctx } from '../ui/scene/paint';
import { DESK, EACH, NUMBER, TINT, other, type Side } from './data';
import { INK, drawFigure, type Hall } from './hall';
import { type Plan } from './plan';

/** The switchboard: whoever gives the clues, their desk, the board that everybody reads, and what the operator says. */

/** `poker` while anybody still decides: nothing may show. The others come only after a tile has opened. */
export type Mood = 'ready' | 'poker' | 'fist' | 'under' | 'eyes';
export const deskAt = (p: Plan, side: Side): Point => ({ x: side === 'up' ? p.w / 2 - 356 : p.w / 2 + 356, y: p.top - 65 });
const SKIN = '#f0c39b';
const WOOD = { dark: '#33231a', mid: '#4d3527', top: '#b98d5c', lit: '#e3bb86' } as const;
const BRASS = '#d0a458';

export const foundOf = (s: Pick<Hall, 'open'>, side: Side): number => Object.values(s.open ?? {}).filter((o) => o === side).length;

export function drawDesk(ctx: Ctx, p: Plan, s: Hall, side: Side): void {
  const { x, y } = deskAt(p, side);
  const mine = s.turn === side;
  const color = TINT[side];
  const name = DESK[side];
  const mood = s.moods?.[side] ?? 'ready';
  if (mine) softGlow(ctx, x - 20, y - 20, 150, [255, 214, 140], 0.85);
  // The rack behind the seat, with the holes the operator speaks out of
  box(ctx, x - 114, y - 52, 62, 64, 4, WOOD.dark);
  box(ctx, x - 111, y - 49, 56, 58, 3, '#1c2436');
  for (let i = 0; i < 12; i++) disc(ctx, x - 102 + (i % 4) * 13, y - 34 + Math.floor(i / 4) * 13, 3.2, 3.2, BRASS);
  for (let i = 0; i < 12; i++) disc(ctx, x - 102 + (i % 4) * 13, y - 34 + Math.floor(i / 4) * 13, 2, 2, '#0a0e18');
  const facing = { x: side === 'up' ? 0.08 : -0.08, y: 1 };
  const sinks = mood === 'under' ? 27 : 0;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 60, y - 120, 130, 128);
  ctx.clip();
  drawFigure(ctx, { name, at: { x, y: y + 34 + sinks }, pose: { facing, extra: { kind: 'none', color }, hop: mood === 'fist' ? 2.5 : 0, ...(mood === 'fist' ? { cheer: 'right', mood: 'pleased' } : mood === 'eyes' && { gesture: 'hides', mood: 'startled' }) } });
  ctx.restore();

  box(ctx, x - 126, y + 10, 252, 40, 5, WOOD.dark);
  box(ctx, x - 122, y + 13, 244, 34, 3, WOOD.mid);
  box(ctx, x - 130, y + 5, 260, 9, 4, mine ? WOOD.lit : WOOD.top);
  // One lamp for each word this floor has to light
  const [found, all] = [foundOf(s, side), EACH[side]];
  for (let i = 0; i < all; i++) {
    const lx = x + (i - (all - 1) / 2) * 26.5;
    const lit = i < found;
    if (lit) softGlow(ctx, lx, y + 32, 20, hexToRgb(color), 0.9);
    disc(ctx, lx, y + 32, 10.5, 10.5, shade(color, lit ? 0.4 : -0.3));
    disc(ctx, lx, y + 32, 8, 8, lit ? color : '#100d12');
    if (lit) disc(ctx, lx - 2.5, y + 29, 2.6, 2.2, '#ffffff');
  }
  // The lamp on the desk says whose turn it is
  const lamp = x + 106;
  box(ctx, lamp - 1.5, y - 25, 3, 30, 1, BRASS);
  box(ctx, lamp - 9, y + 2, 18, 4, 2, BRASS);
  if (mine) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    softGlow(ctx, lamp, y - 14, 62, [255, 214, 130], 1);
    ctx.restore();
  }
  ctx.fillStyle = mine ? '#ffe7a8' : '#51604f';
  ctx.beginPath();
  ctx.moveTo(lamp - 9, y - 36);
  ctx.lineTo(lamp + 9, y - 36);
  ctx.lineTo(lamp + 17, y - 21);
  ctx.lineTo(lamp - 17, y - 21);
  ctx.fill();

  if (mood === 'under') for (const d of [-1, 1]) { box(ctx, x + d * 24 - 6, y - 1, 12, 9, 4, SKIN); for (const f of [-4, 0, 4]) box(ctx, x + d * 24 + f - 1.6, y + 1, 3.2, 9, 1.5, shade(SKIN, -0.06)); }
  else if (mood === 'poker') {
    winding(ctx, x - 6, y, color);
    teaGlass(ctx, x + 38, y + 5);
  } else if (mood === 'ready') for (const d of [-1, 1]) disc(ctx, x + d * 19, y + 5, 5.4, 4.6, SKIN);
  else if (mood === 'fist') disc(ctx, x - 19, y + 5, 5.4, 4.6, SKIN);

  if (!mine) drawBell(ctx, x + 72, y + 5);
  if (s.calling && mine) {
    softGlow(ctx, x + 62, y - 4, 54, [255, 207, 107], 0.9);
    ctx.strokeStyle = '#ffcf6b';
    ctx.lineWidth = 3;
    for (const r of [17, 24]) for (const d of [0, Math.PI]) { ctx.beginPath(); ctx.arc(x + 62, y - 4, r, d - 0.5, d + 0.5); ctx.stroke(); }
    disc(ctx, x + 62, y - 3, 9, 9, '#ffcf6b');
    disc(ctx, x + 59, y - 6, 3.4, 2.6, '#ffffff');
  }
  const size = 11;
  ctx.font = `700 ${size}px ${SANS}`;
  const w = ctx.measureText(name).width + 10;
  const own = s.viewer === name;
  box(ctx, x - w / 2 - 46, y - 13, w, 15, 7, own ? '#ffffff' : 'rgba(12, 14, 20, 0.85)');
  write(ctx, name, x - 46, y - 5.5, { size, fill: own ? '#0c111c' : shade(color, 0.45), align: 'center' });
}

function winding(ctx: Ctx, x: number, y: number, color: string): void {
  for (const [lw, ink] of [[6.5, '#120d12'], [3.6, color]] as const) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 20, y + 3);
    ctx.bezierCurveTo(x - 10, y - 12, x - 4, y + 14, x + 1, y);
    ctx.bezierCurveTo(x + 7, y - 13, x + 11, y + 13, x + 20, y + 3);
    ctx.stroke();
  }
  for (const d of [-1, 1]) disc(ctx, x + d * 21, y + 3, 5.8, 5.2, SKIN);
}

/** Slim in the middle, on its saucer. */
function teaGlass(ctx: Ctx, x: number, y: number): void {
  disc(ctx, x, y, 9, 2.6, '#f3ead6');
  ctx.beginPath();
  ctx.moveTo(x - 5, y - 17);
  ctx.quadraticCurveTo(x - 2.4, y - 9, x - 5, y - 2);
  ctx.lineTo(x + 5, y - 2);
  ctx.quadraticCurveTo(x + 2.4, y - 9, x + 5, y - 17);
  ctx.closePath();
  ctx.fillStyle = '#b8431f';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.85)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  for (const d of [-2, 2]) { ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'; ctx.beginPath(); ctx.moveTo(x + d, y - 20); ctx.quadraticCurveTo(x + d + 4, y - 25, x + d, y - 30); ctx.stroke(); }
}

/** Whoever waits may object. */
function drawBell(ctx: Ctx, x: number, y: number): void {
  box(ctx, x - 12, y - 3, 24, 4, 2, '#1c2436');
  ctx.fillStyle = BRASS;
  ctx.beginPath();
  ctx.arc(x, y - 3, 10, Math.PI, 0);
  ctx.fill();
  disc(ctx, x, y - 14, 2.4, 2.2, '#f3dca4');
  disc(ctx, x - 4, y - 8, 2.2, 1.6, '#f6e7bd');
}

const CELL = { w: 37, h: 52 };
export function drawBoard(ctx: Ctx, p: Plan, s: Hall): void {
  const { word = '', number, used = 0, typing, turning } = s.board;
  const color = TINT[s.turn];
  const x = p.w / 2;
  const top = p.top - 169;
  const [bw, bh] = [446, 128];
  const live = word !== '' && !typing;
  const desk = deskAt(p, s.turn);
  const d = s.turn === 'up' ? 1 : -1;
  const end = { x: x - d * (bw / 2 + 2), y: top + 34 };
  // The cord comes from the desk of whose turn it is
  for (const [width, ink] of [[8, '#0f0c10'], [5, color]] as const) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(desk.x + d * 118, desk.y + 6);
    if (typing || s.calling) ctx.bezierCurveTo(desk.x + d * 120, desk.y - 70, desk.x + d * 74, desk.y - 74, desk.x + d * 74, desk.y - 40);
    else ctx.bezierCurveTo(desk.x + d * 126, desk.y - 30, end.x - d * 26, end.y + 40, end.x, end.y);
    ctx.stroke();
  }
  if (live) softGlow(ctx, x, top + bh / 2, 320, [255, 226, 170], 0.35);
  box(ctx, x - bw / 2 - 6, top - 6, bw + 12, bh + 12, 9, live || typing ? color : BRASS);
  box(ctx, x - bw / 2, top, bw, bh, 6, '#12161f');
  for (const dx of [-180, 180]) box(ctx, x + dx - 3, 0, 6, top - 5, 0, '#15110e');
  const cells = 9;
  const letters = [...word];
  const numbered = live && number !== undefined;
  const left = x - bw / 2 + 14;
  const lead = Math.floor((cells - letters.length) / 2);
  for (let i = 0; i < cells; i++) {
    const cx = left + i * (CELL.w + 1);
    const glyph = letters[i - lead];
    box(ctx, cx, top + 12, CELL.w - 2, CELL.h, 4, live ? '#05070c' : '#232a38');
    if (turning) for (let k = 0; k < 3; k++) box(ctx, cx + 3, top + 17 + k * 15 + noise(i, k) * 6, CELL.w - 8, 5, 1, k % 2 ? '#9c9484' : '#4c5366');
    if (glyph) write(ctx, glyph, cx + CELL.w / 2 - 1, top + 12 + CELL.h / 2 + 2, { size: 40, fill: live ? '#fff6dc' : '#ffd98a', align: 'center', weight: 800 });
    ctx.fillStyle = 'rgba(4, 5, 9, 0.6)';
    ctx.fillRect(cx, top + 12 + CELL.h / 2 - 0.7, CELL.w - 2, 1.4);
  }
  if (typing && typing.plug === null) box(ctx, left + (lead + letters.length) * (CELL.w + 1) + 5, top + 18, 4, 40, 1, '#ffcf6b');
  const nx = x + bw / 2 - 74;
  box(ctx, nx, top + 12, 60, CELL.h, 5, numbered ? color : '#232a38');
  if (numbered) write(ctx, String(number), nx + 30, top + 12 + CELL.h / 2 + 2, { size: 44, fill: INK, align: 'center', weight: 800 });
  const row = top + 96;
  if (typing) for (let i = 1; i <= 9; i++) {
    // Nine sockets, and the plug in the hand: the number is a place, not a field
    const sx = x + (i - 5) * 46;
    const on = typing.plug === i;
    disc(ctx, sx, row, 16, 16, on ? color : BRASS);
    disc(ctx, sx, row, 12.5, 12.5, on ? shade(color, -0.3) : '#0b0e15');
    write(ctx, String(i), sx, row + 1, { size: 16, fill: on ? '#ffffff' : '#f0e6cf', align: 'center', weight: 800 });
    if (!on) continue;
    for (const [lw, ink] of [[13, '#0f0c10'], [9, color]] as const) { ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(sx + 9, row + 13); ctx.lineTo(sx + 24, row + 36); ctx.stroke(); }
    disc(ctx, sx + 26, row + 38, 9, 8, SKIN);
  } else if (numbered) for (let i = 0; i <= number; i++) {
    // Guesses that are left; the small one is the one more that everybody has
    const lx = x + (i - number / 2) * 40;
    const r = i === number ? 8 : 12;
    if (i >= used) softGlow(ctx, lx, row, 28, [255, 214, 130], 0.8);
    disc(ctx, lx, row, r + 2.5, r + 2.5, BRASS);
    disc(ctx, lx, row, r, r, i < used ? '#0d1017' : '#ffd98a');
  }
}

/** What has been said before: each floor's on its own side, over its desk. */
export function drawPast(ctx: Ctx, p: Plan, s: Hall): void {
  for (const side of ['up', 'down'] as const) {
    const clues = s.past?.[side] ?? [];
    const x = deskAt(p, side).x - 125;
    const y = p.top - 181;
    box(ctx, x - 2, y - 2, 254, 56, 5, BRASS);
    box(ctx, x, y, 250, 52, 4, '#171b25');
    box(ctx, x, y, 22, 52, 4, shade(TINT[side], s.turn === side ? 0 : -0.35));
    write(ctx, NUMBER[side], x + 11, y + 27, { size: 19, fill: INK, align: 'center', weight: 800 });
    for (let i = 0; i < 6; i++) {
      const [cx, cy] = [x + 27 + (i % 2) * 111, y + 3 + Math.floor(i / 2) * 16];
      box(ctx, cx, cy, 108, 14, 2, '#0b0e15');
      const clue = clues[i];
      if (!clue) continue;
      write(ctx, clue.word, cx + 6, cy + 7.8, { size: 13, fill: '#f0e6cf', weight: 700 });
      write(ctx, String(clue.number), cx + 101, cy + 7.8, { size: 13, fill: TINT[side], align: 'right', weight: 800 });
    }
  }
}

/** Out of the holes of a switchboard. `at` is where its tail ends. */
export function drawOperator(ctx: Ctx, p: Plan, text: string, at: Point, below: boolean): void {
  const size = 16;
  ctx.font = `700 ${size}px ${SANS}`;
  const lines = wrap(ctx, text, 210);
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 26;
  const h = lines.length * 20 + 14;
  const x = Math.min(p.w - w - 6, Math.max(6, at.x - w * 0.3));
  const y = below ? at.y + 12 : at.y - h - 12;
  box(ctx, x + 3, y + 4, w, h, 9, 'rgba(0, 0, 0, 0.45)');
  ctx.fillStyle = '#fff8e6';
  ctx.beginPath();
  ctx.moveTo(at.x - 8, below ? y + 3 : y + h - 3);
  ctx.lineTo(at.x, at.y);
  ctx.lineTo(at.x + 10, below ? y + 3 : y + h - 3);
  ctx.fill();
  box(ctx, x, y, w, h, 9, '#fff8e6');
  lines.forEach((line, i) => write(ctx, line, x + 13, y + 17.5 + i * 20, { size, fill: '#2a2018', weight: 700 }));
}
export const holesOf = (p: Plan, side: Side): Point => { const { x, y } = deskAt(p, side); return { x: x - 82, y: y + 2 }; };
export { other };

import type { Point } from '../engine';
import { TINT, type Side } from '../ornek-salon/data';
import { INK } from '../ornek-salon/hall';
import { box, disc, type Ctx } from '../ui/scene/paint';
import { softGlow } from '../ui/team-art/light';
import { SANS, write } from '../ui/team-art/text';
import { BRASS, CARD, GOLD, drawCard, line, type CardLook, type State } from '../yarisma/art';
import { easeOut, smooth } from '../yarisma/pieces';
import { DESK_TOP, TIERS, TOWER, near, tierOf } from '../yarisma/seats';
import { twoLines } from '../yarisma/tile';
import type { Spot } from './mixing';

/** What stands on the stage only between two games: the lever, the clapperboard, the die, the bars of the towers. */

/** Where the lever stands: the place of the bell. */
export const LEVER: Point = { x: 62, y: 726 };
const ARM = 64;
/** The ball of the lever. `down`: 0 up, 1 pulled. */
export function ballAt(down: number): Point {
  const a = 0.12 + down * 1.75;
  return { x: LEVER.x + 7, y: LEVER.y - 6 - Math.cos(a) * ARM };
}
/** `usable`: its lamp is lit. `calls` 0..1: it asks to be pulled. */
export function lever(ctx: Ctx, { down, usable, over, calls, time }: { down: number; usable: boolean; over: boolean; calls: number; time: number }): void {
  const { x, y } = LEVER;
  const ball = ballAt(down);
  // Towards us it grows
  const r = 13.5 + Math.max(0, Math.sin(Math.min(1, Math.max(0, down)) * Math.PI)) * 4 + (over && usable ? 1.5 : 0);
  if (calls > 0) softGlow(ctx, x, y - 26, 84, [255, 214, 130], 0.85 * calls);
  disc(ctx, x, y + 24, 44, 9, 'rgba(6, 3, 14, 0.55)');
  box(ctx, x - 37, y - 8, 74, 34, 9, INK);
  box(ctx, x - 34, y - 5, 68, 28, 7, usable ? BRASS : '#5c5478');
  box(ctx, x - 34, y - 5, 68, 8, 4, usable ? '#efcf90' : '#746b92');
  box(ctx, x - 5, y - 12, 24, 14, 5, INK);
  line(ctx, INK, 13, [x + 7, y - 6], [ball.x, ball.y]);
  line(ctx, '#c9c4da', 7.5, [x + 7, y - 6], [ball.x, ball.y]);
  line(ctx, '#ffffff', 2, [x + 5, y - 7], [ball.x - 2, ball.y]);
  if (over && usable) softGlow(ctx, ball.x, ball.y, 40, [255, 224, 150], 0.8);
  disc(ctx, ball.x, ball.y, r + 3, r + 3, INK);
  disc(ctx, ball.x, ball.y, r, r, usable ? '#e2453a' : '#8a6a74');
  disc(ctx, ball.x - r * 0.35, ball.y - r * 0.4, r * 0.3, r * 0.24, 'rgba(255, 255, 255, 0.75)');
  const lamp = { x: x - 20, y: y + 11 };
  if (usable) softGlow(ctx, lamp.x, lamp.y, 22, [140, 255, 170], 0.65 + 0.25 * Math.sin(time * 3));
  disc(ctx, lamp.x, lamp.y, 6.4, 6.4, INK);
  disc(ctx, lamp.x, lamp.y, 4.6, 4.6, usable ? '#9df5b0' : '#2a2140');
}

/** The clapperboard of whoever starts; `jump` 0..1. */
export function clapper(ctx: Ctx, at: Point, jump: number): void {
  ctx.save();
  ctx.translate(at.x, at.y - jump * 14);
  if (jump > 0) softGlow(ctx, 0, 0, 40, [255, 224, 150], 0.9 * jump);
  ctx.scale(0.85 + jump * 0.5, 0.85 + jump * 0.5);
  box(ctx, -13, -7.5, 26, 19, 4, INK);
  box(ctx, -11, -4, 22, 13.5, 2, '#fff8e6');
  box(ctx, -8, 1, 16, 1.8, 0.8, '#8b83a6');
  box(ctx, -8, 4.6, 11, 1.8, 0.8, '#8b83a6');
  ctx.translate(-11, -5.5);
  ctx.rotate(-0.24 - jump * 0.4);
  box(ctx, -1.6, -7, 26, 8, 2.5, INK);
  box(ctx, 0, -5.6, 22.6, 5.2, 1.4, '#fff8e6');
  for (let i = 0; i < 3; i++) { ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(3 + i * 7, -0.4); ctx.lineTo(6 + i * 7, -5.6); ctx.lineTo(9 + i * 7, -5.6); ctx.lineTo(6 + i * 7, -0.4); ctx.fill(); }
  ctx.restore();
}

/** A die that shows five. */
export function die(ctx: Ctx, x: number, y: number, over: boolean, hop = 0): void {
  const up = (over ? 2 : 0) + hop * 16;
  softGlow(ctx, x, y, 30 + hop * 12, [255, 224, 150], over ? 0.9 : Math.max(0.4, hop));
  box(ctx, x - 15, y - 13 - (hop ? up : 0), 30, 30, 8, INK);
  box(ctx, x - 13, y - 13 - up, 26, 26, 6, '#fff8e6');
  for (const [dx, dy] of [[-6, -6], [6, -6], [0, 0], [-6, 6], [6, 6]] as const) disc(ctx, x + dx, y + dy - up, 2.4, 2.4, INK);
}

/** A card anywhere and of any size: `turned` 0..1 to the colour it is on the other side. */
export function cardAround(ctx: Ctx, name: string, { x, y, k }: Spot, side: State, turned: number, look: CardLook = {}): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  if (turned > 0 && turned < 1) softGlow(ctx, 0, 0, 110, [255, 240, 200], 0.8 * Math.sin(Math.PI * turned));
  const open = turned > 0 && turned < 1 ? Math.max(0.05, Math.abs(Math.cos(Math.PI * smooth(turned)))) : 1;
  // Turned, it points to the tower it is going to; in the air it lies in no bay
  drawCard(ctx, name, 0, -CARD.h / 2, turned >= 0.5 ? side : undefined, { ...look, open, press: 0 });
  ctx.restore();
}

/**
 * A name off the board, as a small tile: our own comes towards us, a pale one is nobody's yet, and `held` is how far the
 * gold has gone round it while the button stays down.
 */
export function namePlate(ctx: Ctx, name: string, x: number, y: number, w: number, h: number, look: { readonly own?: boolean; readonly pale?: boolean; readonly up?: number; readonly held?: number; readonly call?: number } = {}): void {
  const { own = false, pale = false, up = 0, held = 0, call = 0 } = look;
  const top = y - h / 2 - 3 * up - 6 * call;
  const thick = Math.max(3, h * 0.13);
  if (call > 0 || own) softGlow(ctx, x, top + h / 2, Math.max(w, h) * 0.8, [255, 232, 170], call > 0 ? 0.9 * call : 0.45);
  box(ctx, x - w / 2 + 1, top + 4, w - 2, h, 6, 'rgba(3, 4, 16, 0.45)');
  box(ctx, x - w / 2, top, w, h, 6, INK);
  box(ctx, x - w / 2 + 1.6, top + 1.6, w - 3.2, h - 3.2, 4.6, pale ? '#6f688c' : '#b78a47');
  box(ctx, x - w / 2 + 1.6, top + 1.6, w - 3.2, h - 3.2 - thick, 4.6, pale ? '#b9b4cc' : '#f9efd6');
  const ink = pale ? '#3a3456' : INK;
  const size = h > 26 ? 15 : 11;
  const caps = name.toLocaleUpperCase('tr');
  // A long name is drawn narrower before anything of it is cut
  const put = (text: string, at: number, s: number): void => {
    ctx.save();
    ctx.font = `800 ${s}px ${SANS}`;
    const squeeze = Math.max(0.58, Math.min(1, (w - 7) / ctx.measureText(text).width));
    ctx.translate(x, at);
    ctx.scale(squeeze, 1);
    write(ctx, text, 0, 0, { size: s, fill: ink, align: 'center', weight: 800, family: SANS, maxWidth: (w - 7) / squeeze });
    ctx.restore();
  };
  const middle = top + (h - thick) / 2 + 0.5;
  // Two words that do not fit in one line lie in two
  ctx.save();
  ctx.font = `800 ${size}px ${SANS}`;
  const parts = h > 26 && ctx.measureText(caps).width > w - 8 ? twoLines(caps) : null;
  ctx.restore();
  if (parts) { put(parts[0], middle - 6.5, 12.5); put(parts[1], middle + 6.5, 12.5); }
  else {
    // In a crowd the plate is one low line: rather than cut into a long name of several words, its first is kept
    ctx.save();
    ctx.font = `800 ${size}px ${SANS}`;
    const long = h <= 26 && ctx.measureText(caps).width * 0.58 > w - 7;
    ctx.restore();
    put(long ? caps.split(' ')[0]! : caps, middle, size);
  }
  if (held > 0) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.roundRect(x - w / 2 - 3, top - 3, w + 6, h + 6, 8);
    ctx.strokeStyle = 'rgba(10, 8, 20, 0.85)'; ctx.lineWidth = 6; ctx.stroke();
    ctx.setLineDash([2 * (w + h + 12) * 0.97 * held, 999]);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.restore();
  }
}

/** A small round key on the corner of a card: back to who we were. */
export function arrowBack(ctx: Ctx, x: number, y: number, over: boolean): void {
  const r = over ? 14 : 12;
  if (over) softGlow(ctx, x, y, 30, [255, 240, 200], 0.8);
  disc(ctx, x, y, r + 2.4, r + 2.4, INK);
  disc(ctx, x, y, r, r, '#fff8e6');
  // Out to the right, round, and back to the left with its head
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = INK; ctx.lineWidth = 2.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(-4.5, 5); ctx.lineTo(2, 5); ctx.arc(2, 0.5, 4.5, Math.PI / 2, -Math.PI / 2, true); ctx.lineTo(-5, -4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-1.5, -7.5); ctx.lineTo(-5.5, -4); ctx.lineTo(-1.5, -0.5); ctx.stroke();
  ctx.restore();
}

/** The bars that kept everybody in their seats lift. The four decisions of docs/yonetmen.md:
 *  movement: pressed down a little first, then up and over, slower towards the end; light: the brass catches it once, and
 *  the booths open; camera: still; sound: one clack, with the first movement. */
export const BARS_LAST = 0.75;
export function bars(ctx: Ctx, side: Side, rows: number, t: number): void {
  if (t >= BARS_LAST) return;
  const s = t < 0.12 ? -0.06 * Math.sin((Math.PI * t) / 0.24) : -0.06 + 1.06 * easeOut((t - 0.12) / (BARS_LAST - 0.12));
  const x = TOWER.x[side];
  ctx.save();
  ctx.globalAlpha *= 1 - smooth((t - 0.45) / (BARS_LAST - 0.45));
  for (let row = 0; row < rows; row++) {
    const { half, feet } = TIERS[tierOf(rows, row)]!;
    const y = feet - DESK_TOP - 10 - s * 62;
    const path = (ink: string, width: number): void => {
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) { const u = i / 6 - 1; const [px, py] = [x + u * (half - 4), y + near(u)]; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.strokeStyle = ink; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.stroke();
    };
    for (const d of [-1, 1]) { const ex = x + d * (half - 4); line(ctx, INK, 9, [ex, feet - DESK_TOP], [ex, y]); line(ctx, BRASS, 5, [ex, feet - DESK_TOP], [ex, y]); }
    path(INK, 12); path(TINT[side], 8); path('rgba(255, 246, 214, 0.85)', 2.4);
  }
  ctx.restore();
}

/** A spotlight from the ceiling to somebody's place. `strength` 0..1. */
export function spotlight(ctx: Ctx, to: Point, strength: number, time: number): void {
  if (strength <= 0) return;
  const breath = strength * (0.8 + 0.2 * Math.sin(time * 1.8));
  const from = { x: to.x < 586 ? 330 : 843, y: -30 };
  ctx.save();
  const g = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
  g.addColorStop(0, `rgba(255, 240, 200, ${0.05 * breath})`);
  g.addColorStop(1, `rgba(255, 240, 200, ${0.34 * breath})`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(from.x - 8, from.y); ctx.lineTo(from.x + 8, from.y); ctx.lineTo(to.x + 40, to.y + 8); ctx.quadraticCurveTo(to.x, to.y + 30, to.x - 40, to.y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  softGlow(ctx, to.x, to.y - 10, 74, [255, 236, 180], 0.85 * breath);
}

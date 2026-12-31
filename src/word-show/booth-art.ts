import type { Point } from '../engine';
import { TINT, type Who } from '../ornek-salon/data';
import { INK } from '../ornek-salon/hall';
import { box, type Ctx } from '../ui/scene/paint';
import { softGlow } from '../ui/team-art/light';
import { SANS, write } from '../ui/team-art/text';
import { CARD, GOLD, H, W, booth, drawCard, line, onTile, type CardLook, type Mood, type State } from '../yarisma/art';
import { goldButton, type Rect } from '../yarisma/pieces';
import type { Owner } from '../word-game/rules';
import { sideOf } from './cast';
import { mike } from './stage';

/** How the narrator's own screen differs from everybody's: the key on the cards, the stars, the lane and the postures. It paints and decides nothing. */

/** The lane where a clue is made, on the floor in front of the owls; its frame ends inside the picture. */
export const DESK: Rect = { x: W / 2 - 330, y: 731, w: 660, h: H - 731 - 4 };
export const FIELD: Rect = { x: DESK.x + 12, y: DESK.y + 6, w: 346, h: 36 };
export const LESS: Rect = { x: DESK.x + 372, y: DESK.y + 7, w: 34, h: 34 };
export const NUMBER: Rect = { x: DESK.x + 410, y: DESK.y + 5, w: 44, h: 37 };
export const MORE: Rect = { x: DESK.x + 458, y: DESK.y + 7, w: 34, h: 34 };
export const TELL: Rect = { x: DESK.x + 510, y: DESK.y + 6, w: 138, h: 34 };
/** One of the four small windows under the booth whose upper edge is at `top`. */
export const poseTile = (top: Point, i: number): Rect => ({ x: top.x - 88 + i * 45, y: top.y + 130, w: 41, h: 38 });

export function star(ctx: Ctx, x: number, y: number, r: number, alpha = 1): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2; const d = i % 2 ? r * 0.48 : r; ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
  ctx.fillStyle = GOLD; ctx.fill();
  ctx.restore();
}
/** A closed card with its owner on it. `shown`: how much of the colour has come up; `marked`: how much of the star. */
export function keyCard(ctx: Ctx, word: string, at: Point, owner: Owner | null, look: CardLook, { shown = 1, marked = 0, ghost = 0 } = {}): void {
  const key: State = owner === 'blue' || owner === 'red' ? sideOf(owner) : owner === 'cat' ? 'cat' : undefined;
  const all = { ...look, ...(key && { key, shown }) };
  drawCard(ctx, word, at.x, at.y, undefined, all);
  if (marked <= 0 && ghost <= 0) return;
  // Over the corner, and off the word
  onTile(ctx, at.x, at.y, all, () => {
    const [x, y] = [at.x + CARD.w / 2 - 6, at.y + CARD.h - 5];
    if (marked > 0) star(ctx, x, y, 10.5 * marked);
    else star(ctx, x, y, 10.5, 0.55 * ghost);
  });
}

export interface Lane {
  /** Whose lane it is. */
  readonly tint: string;
  readonly number: number | null;
  /** The number is only shown to us, not ours. */
  readonly ghost: boolean;
  /** It is our turn; 1 while the light has just come. */
  readonly awake: boolean;
  readonly flash: number;
  /** Everything is there: it asks to be pressed. */
  readonly ready: boolean;
  /** The number plate is what is missing: it jumps and glows. */
  readonly calls: boolean;
  readonly time: number;
  readonly over: 'less' | 'more' | 'tell' | null;
  /** 0..1 of the sand that is left for the word; null when no glass runs for us. */
  readonly sand: number | null;
  /** Shaking their heads: pixels. */
  readonly shakes: { readonly field: number; readonly number: number; readonly tell: number };
}
const stepper = (ctx: Ctx, { x, y, w, h }: Rect, plus: boolean, over: boolean): void => {
  box(ctx, x, y, w, h, 8, over ? '#5c5478' : '#3c3550');
  const [cx, cy] = [x + w / 2, y + h / 2];
  box(ctx, cx - 7, cy - 1.8, 14, 3.6, 1.8, '#fff8e6');
  if (plus) box(ctx, cx - 1.8, cy - 7, 3.6, 14, 1.8, '#fff8e6');
};
function panel(ctx: Ctx, tint: string): void {
  box(ctx, DESK.x - 4, DESK.y - 4, DESK.w + 8, DESK.h + 8, 14, INK);
  box(ctx, DESK.x, DESK.y, DESK.w, DESK.h, 11, tint);
  box(ctx, DESK.x + 3, DESK.y + 3, DESK.w - 6, DESK.h - 5, 9, '#171327');
}
export function lane(ctx: Ctx, l: Lane): void {
  if (l.awake) softGlow(ctx, W / 2, DESK.y + 20, 380, [255, 224, 150], 0.22 + 0.5 * l.flash);
  panel(ctx, l.awake ? l.tint : '#4a4263');
  if (l.sand !== null) sandEdge(ctx, l.tint, l.sand);
  ctx.save();
  ctx.translate(l.shakes.field, 0);
  box(ctx, FIELD.x - 2, FIELD.y - 2, FIELD.w + 4, FIELD.h + 4, 9, l.shakes.field ? GOLD : INK);
  box(ctx, FIELD.x, FIELD.y, FIELD.w, FIELD.h, 7, l.awake ? '#fff8e6' : '#cfc7da');
  ctx.restore();
  stepper(ctx, LESS, false, l.over === 'less');
  stepper(ctx, MORE, true, l.over === 'more');
  ctx.save();
  // Movement: it hops where it is; light: it glows; camera and sound: still, the bump has been heard
  const hop = l.calls ? Math.abs(Math.sin(l.time * 5.5)) : 0;
  ctx.translate(l.shakes.number, -7 * hop);
  if (l.calls) softGlow(ctx, NUMBER.x + NUMBER.w / 2, NUMBER.y + NUMBER.h / 2, 46, [255, 224, 150], 0.65 + 0.35 * hop);
  if (l.calls) box(ctx, NUMBER.x - 5, NUMBER.y - 5, NUMBER.w + 10, NUMBER.h + 10, 11, GOLD);
  box(ctx, NUMBER.x - 2, NUMBER.y - 2, NUMBER.w + 4, NUMBER.h + 4, 9, INK);
  box(ctx, NUMBER.x, NUMBER.y, NUMBER.w, NUMBER.h, 7, l.tint);
  // Empty, it asks: a pale question mark where the number goes
  ctx.globalAlpha = l.number === null ? (l.calls ? 0.8 : 0.4) : l.ghost ? 0.5 : 1;
  write(ctx, l.number === null ? '?' : String(l.number), NUMBER.x + NUMBER.w / 2, NUMBER.y + NUMBER.h / 2 + 1.5, { size: 31, fill: INK, align: 'center', weight: 800, family: SANS });
  ctx.restore();
  ctx.save();
  ctx.translate(l.shakes.tell, 0);
  const pulse = l.ready && l.awake ? 0.55 + 0.35 * Math.sin(l.time * 4) : 0;
  goldButton(ctx, TELL, '', l.over === 'tell', { glow: Math.max(pulse, l.awake ? 0.7 * l.flash : 0), dull: !l.awake });
  if (!l.awake) ctx.globalAlpha = 0.55;
  mike(ctx, TELL.x + TELL.w / 2, TELL.y + TELL.h / 2 + 1 - (l.over === 'tell' && l.awake ? 2 : 0), 0.72);
  ctx.restore();
}

/** The glass is far from where one types: the upper edge of the lane runs down with it. */
function sandEdge(ctx: Ctx, tint: string, left: number): void {
  const [x, y, w] = [DESK.x + 14, DESK.y - 3, DESK.w - 28];
  box(ctx, x - 2, y - 1, w + 4, 8, 4, INK);
  if (left <= 0.004) return;
  box(ctx, x, y + 1, Math.max(4, w * left), 4, 2, tint);
  box(ctx, x, y + 1, Math.max(4, w * left), 1.4, 0.7, 'rgba(255, 255, 255, 0.6)');
}
/** Our colours on a screen that others look at, crossed out. */
function shared(ctx: Ctx, x: number, y: number): void {
  box(ctx, x - 27, y - 18, 54, 34, 5, '#fff8e6');
  box(ctx, x - 24, y - 15, 48, 28, 3, '#1a2348');
  box(ctx, x - 9, y + 16, 18, 4, 1, '#fff8e6');
  const tints = [TINT.up, TINT.down, '#f8edd2', TINT.down, TINT.up, TINT.up];
  tints.forEach((t, i) => box(ctx, x - 20 + (i % 3) * 14, y - 11 + Math.floor(i / 3) * 11, 12, 9, 2, t));
  for (const [ink, width] of [[INK, 10], ['#ff5a45', 5.5]] as const) line(ctx, ink, width, [x - 26, y + 17], [x + 26, y - 18]);
}
export const WARNING = 'Renkleri yalnızca sen görüyorsun. Ekranını paylaşıyorsan kapat.';
/** The free strip inside the frame of the board, above its first row of cards. */
export const STRIP: Rect = { x: W / 2 - 290, y: 142, w: 580, h: 29 };
export function warning(ctx: Ctx): void {
  const { x, y, w, h } = STRIP;
  softGlow(ctx, W / 2, y + h / 2, 330, [255, 224, 150], 0.3);
  box(ctx, x - 3, y - 3, w + 6, h + 6, 10, INK);
  box(ctx, x, y, w, h, 8, GOLD);
  box(ctx, x + 2, y + 2, w - 4, h - 4, 6, '#171327');
  ctx.save();
  ctx.translate(x + 30, y + h / 2);
  ctx.scale(0.6, 0.6);
  shared(ctx, 0, 0);
  ctx.restore();
  write(ctx, WARNING, x + 58, y + h / 2 + 1, { size: 16, fill: '#fff8e6', weight: 700, family: SANS, maxWidth: w - 68 });
}

/** The four ways to stand, small: the same drawing as in the booth, and the chosen one in gold. */
export function postures(ctx: Ctx, who: Who, top: Point, moods: readonly Mood[], chosen: number, over: number | null, lift: number): void {
  if (lift <= 0) return;
  ctx.save();
  ctx.globalAlpha = lift;
  box(ctx, top.x - 95, top.y + 126, 190, 46, 8, INK);
  moods.forEach((mood, i) => {
    const { x, y, w, h } = poseTile(top, i);
    box(ctx, x, y, w, h, 6, i === chosen ? GOLD : i === over ? '#8d84ab' : '#4a4263');
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x + 2.5, y + 2.5, w - 5, h - 5, 4); ctx.clip();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(0.37, 0.37);
    // Around the face, whose middle is a little under that of the window
    booth(ctx, who, 0, -86, 178, 126, mood, { lift: 1, time: 0.1 });
    ctx.restore();
  });
  ctx.restore();
}
export const floorOf = (rise: number): number => (1 - rise) * (H - DESK.y + 8);

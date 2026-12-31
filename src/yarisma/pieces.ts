import type { Point } from '../engine';
import { TINT, type Side, type Who } from '../ornek-salon/data';
import { INK, type Figure } from '../ornek-salon/hall';
import { BODY } from '../ornek-salon/plan';
import { box, disc, type Ctx } from '../ui/scene/paint';
import { drawCatFigure } from '../ui/team-art/cats';
import { drawVeil } from '../ui/team-art/layer';
import { softGlow } from '../ui/team-art/light';
import { SANS, write } from '../ui/team-art/text';
import { CARD, GOLD, H, W, bell, cardAt, drawCard, line, notes, onTile, person, pin, pinAt, room, sunglasses, testCard, type Mood } from './art';
import { catTile } from './tile';
import { SHOW } from './config';
import { STAGE, TOWER, lowered } from './seats';

/**
 * The parts of the show that move or answer a hand: the trial on one device and the real game both draw with these.
 * Nothing here remembers anything; whoever calls says how far things have got.
 */
export const easeOut = (x: number): number => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
export const smooth = (x: number): number => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

/** A lamp of the ceiling on each tower that is low enough, down to the roof of its booth: brighter on whose turn it is. */
export function beams(ctx: Ctx, floors: Readonly<Record<Side, number>>, bright: Readonly<Record<Side, number>>): void {
  for (const side of ['up', 'down'] as const) {
    const y = 6 + lowered(floors[side]);
    if (y < 40) continue;
    const x = TOWER.x[side];
    const alpha = bright[side];
    const g = ctx.createLinearGradient(0, 0, 0, y + 20);
    g.addColorStop(0, `rgba(255, 236, 190, ${alpha})`);
    g.addColorStop(1, `rgba(255, 236, 190, ${alpha * 0.25})`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(x - 20, 0); ctx.lineTo(x + 20, 0); ctx.lineTo(x + 92, y); ctx.lineTo(x - 92, y); ctx.fill();
  }
}
/** A white glove that shows what a hand can do here; pressed it is a little lower. */
export function glove(ctx: Ctx, x: number, y: number, pressed: number, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y + 10 - pressed * 7);
  ctx.scale(1 - pressed * 0.08, 1 - pressed * 0.08);
  for (const [g, ink] of [[2.6, INK], [0, '#ffffff']] as const) { box(ctx, -5 - g, -4 - g, 10 + g * 2, 28 + g * 2, 5 + g, ink); box(ctx, -10 - g, 14 - g, 30 + g * 2, 23 + g * 2, 8 + g, ink); }
  for (const k of [0, 1]) box(ctx, 6 + k * 6.5, 17, 1.5, 9, 0.7, '#a7a3b5');
  ctx.restore();
}
/** A mouse whose button is down while `on`. */
export function mouse(ctx: Ctx, x: number, y: number, on: boolean, right = false): void {
  box(ctx, x - 13, y - 18, 26, 36, 12, INK);
  box(ctx, x - 11, y - 16, 22, 32, 10, '#ffffff');
  ctx.save();
  ctx.beginPath(); ctx.rect(right ? x + 1 : x - 11, y - 16, 10, 13); ctx.clip();
  box(ctx, x - 11, y - 16, 22, 32, 10, on ? '#ff5a45' : '#d8d4e4');
  ctx.restore();
  line(ctx, INK, 1.6, [x, y - 16], [x, y - 3], [x - 11, y - 3]);
  line(ctx, INK, 1.6, [x, y - 3], [x + 11, y - 3]);
}
/** A mouse that clicks by itself. `real`: seconds of watching. */
export const clicking = (ctx: Ctx, x: number, y: number, real: number, right = false): void => mouse(ctx, x, y, (real * 3) % 1 < 0.5, right);
/** The button goes down, and so does a small somebody, under what is coming. */
export function lesson(ctx: Ctx, x: number, y: number, real: number, who: Who): void {
  const down = (real * 1.5) % 1 > 0.45;
  box(ctx, x - 22, y - 33, 92, 66, 14, INK);
  box(ctx, x - 19, y - 30, 86, 60, 12, '#fff8e6');
  mouse(ctx, x, y, down);
  ctx.save();
  ctx.translate(x + 41, y + 25);
  ctx.scale(down ? 1.14 : 1, down ? 0.56 : 1);
  person(ctx, who, 0, 0, 0.56, { facing: { x: 0, y: 1 } });
  ctx.restore();
  const dx = down ? ((real * 1.5) % 1 - 0.45) / 0.55 : 0;
  line(ctx, '#d8322a', 3, [x + 20 + dx * 22, y - 17], [x + 40 + dx * 22, y - 17]);
  line(ctx, '#d8322a', 3, [x + 35 + dx * 22, y - 22], [x + 40 + dx * 22, y - 17], [x + 35 + dx * 22, y - 12]);
}
/** The bell that ends a turn, on its post. */
export function bellStand(ctx: Ctx, x: number, y: number, dull = false): void {
  bell(ctx, x, y, dull);
  box(ctx, x - 30, y, 60, 9, 4, dull ? '#7d7894' : '#f0dcb4');
  box(ctx, x - 21, y + 9, 42, 50, 3, dull ? '#433b63' : '#6a5a9c');
}
export function bellRing(ctx: Ctx, x: number, y: number, level: number, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = 'rgba(10, 8, 20, 0.85)'; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(x, y - 9, 25, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 5.5; ctx.beginPath(); ctx.arc(x, y - 9, 25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * level); ctx.stroke();
  ctx.restore();
}

export interface Walker {
  readonly who: Who;
  readonly x: number;
  readonly lane: number;
  /** `waits`: at the board, while the card is about to say. */
  readonly stage: 'walk' | 'pole' | 'waits' | 'dizzy' | 'home';
  /** Which way they are going. */
  readonly dir: 1 | -1;
  /** They have come from the right: everything at the board is the other way round. */
  readonly mirror?: boolean;
  readonly stride: number;
  /** Seconds they have been in this stage. */
  readonly t: number;
  readonly time: number;
  /** Seconds they still reel from a dart, and do not walk. */
  readonly reel?: number;
  /** 0..1: how far their head is down. */
  readonly low: number;
  /** The cone of an earlier wrong one, if they have to go around it. */
  readonly cone?: number | null;
  /** The card at the end of their pole. */
  readonly card: Point;
  /** Everything holds its breath. */
  readonly hushed: boolean;
  /** The card has said: right, or wrong. Null before that. */
  readonly right: boolean | null;
  /** Papers on their back, and the size of the last one while it is slapped on; 0 for none yet. */
  readonly wrongs: number;
  readonly slap: number;
  readonly shades: boolean;
  readonly hits: readonly { readonly who: Who; readonly own: boolean }[];
}
/** Somebody alone on the way to the board, or there, or on the way back. */
export function walker(ctx: Ctx, w: Walker): void {
  const k = STAGE.walker;
  const lane = w.lane;
  const m = w.mirror ? -1 : 1;
  if (w.cone != null) {
    const x = w.cone;
    box(ctx, x - 15, lane - 4, 30, 6, 2, '#c8501e');
    ctx.fillStyle = '#ff7a2e'; ctx.beginPath(); ctx.moveTo(x - 10, lane - 4); ctx.lineTo(x - 2.5, lane - 36); ctx.lineTo(x + 2.5, lane - 36); ctx.lineTo(x + 10, lane - 4); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(x - 7.4, lane - 15); ctx.lineTo(x - 5.2, lane - 24); ctx.lineTo(x + 5.2, lane - 24); ctx.lineTo(x + 7.4, lane - 15); ctx.fill();
  }
  const reel = w.reel ?? 0;
  const moves = (w.stage === 'walk' || w.stage === 'home') && reel <= 0;
  const shame = w.slap > 0 && w.stage === 'waits';
  const proud = w.stage === 'waits' && w.right === true;
  const tilt = w.stage === 'dizzy' ? Math.sin(w.t * 13) * 0.16 : reel > 0 ? Math.sin(reel * 17) * 0.13 : 0;
  const facing = shame ? { x: 0, y: -1 } : w.stage === 'pole' || (w.stage === 'waits' && w.hushed) ? { x: 0.45 * m, y: -0.4 } : moves ? { x: w.dir * 0.95, y: 0.3 } : { x: 0, y: 1 };
  const hop = proud ? Math.max(0, Math.sin(w.time * 10)) * 2.4 : 0;
  const pose: Figure['pose'] = { facing, stride: w.stride, gait: moves ? 1 : 0, ...(proud && { cheer: 'both' as const, hop }), ...((w.stage === 'dizzy' || (w.stage === 'waits' && w.right === false)) && { dismay: 1 }), ...((w.stage === 'pole' || (w.stage === 'waits' && w.hushed)) && { cheer: w.mirror ? 'left' as const : 'right' as const }) };
  softGlow(ctx, w.x, lane - 40, 96, [255, 236, 190], 0.75);
  disc(ctx, w.x, lane, 24, 5.5, 'rgba(8, 5, 16, 0.5)');
  // A long pole with a cup on it, at the edge of the words in between
  if (w.stage === 'pole' || (w.stage === 'waits' && !proud && !shame)) {
    const s = w.stage === 'pole' ? smooth(w.t / SHOW.walk.pole) : 1;
    const [from, to]: [Point, Point] = [{ x: w.x + 27 * m, y: lane - 62 }, { x: w.card.x + 52 * m, y: w.card.y + CARD.h + 3 }];
    const tip = { x: from.x + (to.x - from.x) * s, y: from.y + (to.y - from.y) * s };
    line(ctx, INK, 7.5, [from.x, from.y + 26], [tip.x, tip.y]);
    line(ctx, '#ffd763', 4.4, [from.x, from.y + 26], [tip.x, tip.y]);
    disc(ctx, tip.x, tip.y, 8, 5, INK);
    disc(ctx, tip.x, tip.y, 6, 3.4, '#e2453a');
  }
  ctx.save();
  ctx.translate(w.x, lane);
  ctx.rotate(tilt);
  ctx.scale(1 + w.low * 0.12, 1 - w.low * 0.42);
  person(ctx, w.who, 0, 0, k, pose);
  const back = facing.y < -0.45;
  if (back && w.wrongs) notes(ctx, 0, 0, k, w.wrongs, shame ? w.slap : 1);
  else if (w.wrongs && moves) for (let q = 0; q < Math.min(3, w.wrongs); q++) { ctx.save(); ctx.translate(-w.dir * (20 + q * 2), -30 - q * 9); ctx.rotate(-w.dir * (0.3 + 0.12 * Math.sin(w.stride + q))); box(ctx, -11, -8, 22, 16, 1, q % 2 ? '#ffe48a' : '#fff8e6'); box(ctx, -8, -3, 13, 2, 0, '#c0322a'); box(ctx, -8, 2, 9, 2, 0, '#c0322a'); ctx.restore(); }
  if (w.shades && !back) sunglasses(ctx, 0, -hop * BODY * k, k, facing.x * 0.8);
  w.hits.forEach(({ who, own }, i) => { ctx.save(); ctx.translate((i % 2 ? 13 : -9) + facing.x * 5, -76 + (i % 2) * 5); ctx.rotate(i % 2 ? 0.75 : -0.35); pin(ctx, who, { x: 0, y: 0 }, moves ? Math.sin(w.stride * 1.4 + i) * 0.12 : 0, 1, own); ctx.restore(); });
  ctx.restore();
  if (w.stage === 'dizzy') for (let q = 0; q < 4; q++) { const a = w.time * 6 + (q / 4) * Math.PI * 2; write(ctx, '★', w.x + Math.cos(a) * 30, lane - 104 + Math.sin(a) * 8, { size: 16, fill: GOLD, align: 'center' }); }
}

/** How somebody at a desk stands. */
export interface Doing {
  /** A number of their own, so that nobody moves in step. */
  readonly k: number;
  readonly time: number;
  /** Seconds of watching; waving goes on when the game slows. */
  readonly real: number;
  readonly wave?: boolean;
  readonly glad?: boolean;
  readonly sad?: boolean;
  /** It was their own doing: they look at nobody. */
  readonly alone?: boolean;
  readonly hush?: boolean;
  /** One of theirs is on the stage. */
  readonly walking?: boolean;
  readonly throws?: boolean;
}
export function deskPose(side: Side, { k, time, real, wave, glad, sad, alone, hush, walking, throws }: Doing): NonNullable<Figure['pose']> {
  const d = side === 'up' ? 1 : -1;
  const arm = d > 0 ? 'right' as const : 'left' as const;
  if (wave) return { cheer: arm, hop: Math.abs(Math.sin(real * 11)) * 1.4, facing: { x: 0, y: 1 } };
  if (glad) return { cheer: 'both', hop: Math.max(0, Math.sin(time * 10 + k)) * 2.2, facing: { x: 0.35 * d, y: 0.9 } };
  if (sad) return { dismay: 1, facing: { x: (alone ? 0 : 0.5) * d, y: 0.8 } };
  if (hush) return { facing: { x: 0.85 * d, y: 0.5 } };
  if (walking) return { facing: { x: 0.3 * d, y: 0.95 }, ...(throws && { cheer: arm }) };
  if (throws) return { cheer: arm, facing: { x: 0.8 * d, y: 0.6 } };
  return { facing: { x: (0.6 + 0.2 * Math.sin(time * 0.7 + k)) * d, y: 0.75 } };
}

/** The clue leaves the booth: how far the blind is up, where the word is on its way, and how far the letters have turned. */
export const TELLS = { up: 0.3, leaves: 0.45, lands: 1.05, turned: 1.6 } as const;
export const tellLift = (t: number): number => easeOut(t / TELLS.up) * (1 - smooth((t - TELLS.turned) / (SHOW.clue - TELLS.turned)));
/** What the booth shows again: the blind goes up, a moment of tape, then how they take it. */
export interface Reel { readonly tape: readonly Mood[]; readonly live: Mood }
export const TAPE_EACH = 0.42;
export const reelLength = (r: Reel): number => 0.7 + r.tape.length * TAPE_EACH + (r.live === 'bangs' ? 2.1 : 1.5);
export const reelLift = (age: number, length: number): number => easeOut((age - 0.25) / 0.3) * (1 - smooth((age - length + 0.3) / 0.3));
/** What is on the tape at this age, or null once it is over. Before anything is on it they just sit. */
export const reelTape = (r: Reel, age: number): Mood | null => (age - 0.6 < r.tape.length * TAPE_EACH ? r.tape[Math.max(0, Math.floor((age - 0.6) / TAPE_EACH))] ?? 'calm' : null);

/** The word on its way from the booth to the board, `t` seconds after the narrator has said it. */
export function clueFlight(ctx: Ctx, side: Side, word: string, number: number, boothY: number, t: number): void {
  if (t < TELLS.leaves || t > TELLS.lands) return;
  const s = smooth((t - TELLS.leaves) / (TELLS.lands - TELLS.leaves));
  const at = { x: TOWER.x[side] + (side === 'up' ? 60 : -60), y: boothY + 90 };
  const p = { x: at.x + (W / 2 - at.x) * s, y: at.y + (60 - at.y) * s + Math.sin(s * Math.PI) * 60 };
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(0.45 + 0.55 * s, 0.45 + 0.55 * s);
  ctx.font = `800 44px ${SANS}`;
  const w = Math.min(520, ctx.measureText(word).width + 96);
  box(ctx, -w / 2 - 4, -36, w + 8, 72, 14, INK);
  box(ctx, -w / 2, -32, w, 64, 11, TINT[side]);
  write(ctx, word, -26, 2, { size: 44, fill: INK, align: 'center', weight: 800, family: SANS, maxWidth: w - 96 });
  write(ctx, String(number), w / 2 - 28, 2, { size: 44, fill: '#ffffff', align: 'center', weight: 800, family: SANS });
  ctx.restore();
}

export interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export const inside = ({ x, y, w, h }: Rect, at: Point): boolean => at.x > x && at.x < x + w && at.y > y && at.y < y + h;
/** A golden button of the studio. `glow`: it asks to be pressed; `dull`: it would do nothing now. */
export function goldButton(ctx: Ctx, { x, y, w, h }: Rect, text: string, on: boolean, { glow = 0.6, size = 23, dull = false } = {}): void {
  const up = on && !dull ? 2 : 0;
  if (glow > 0) softGlow(ctx, x + w / 2, y + h / 2, 130, [255, 207, 107], glow);
  box(ctx, x - 4, y - 4 - up, w + 8, h + 10, 13, INK);
  box(ctx, x, y + 4, w, h, 11, dull ? '#3c3550' : '#a8741f');
  box(ctx, x, y - up, w, h, 11, dull ? '#5c5478' : GOLD);
  write(ctx, text, x + w / 2, y + h / 2 + 1 - up, { size, fill: dull ? '#b4adcc' : INK, align: 'center', weight: 800, family: SANS, maxWidth: w - 16 });
}
/** A dark plate in the middle of the picture with a line on it. */
export function plate(ctx: Ctx, text: string, y: number, size: number): void {
  ctx.font = `800 ${size}px ${SANS}`;
  const w = Math.min(W - 40, ctx.measureText(text).width + 60);
  box(ctx, W / 2 - w / 2, y, w, size * 1.8, 10, INK);
  write(ctx, text, W / 2, y + size * 0.93, { size, fill: '#fff8e6', align: 'center', weight: 800, family: SANS, maxWidth: w - 20 });
}
export const SPEAKER: Point = { x: W - 34, y: H - 30 };
export function speaker(ctx: Ctx, muted: boolean, over: boolean): void {
  const s = SPEAKER;
  ctx.globalAlpha = over ? 1 : 0.6;
  box(ctx, s.x - 10, s.y - 5, 8, 10, 1, '#efe6d0');
  ctx.fillStyle = '#efe6d0'; ctx.beginPath(); ctx.moveTo(s.x - 4, s.y - 5); ctx.lineTo(s.x + 4, s.y - 12); ctx.lineTo(s.x + 4, s.y + 12); ctx.lineTo(s.x - 4, s.y + 5); ctx.fill();
  if (muted) line(ctx, '#ff5a45', 3, [s.x - 12, s.y + 12], [s.x + 12, s.y - 12]);
  else { ctx.strokeStyle = '#efe6d0'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(s.x + 5, s.y, 7, -0.9, 0.9); ctx.stroke(); }
  ctx.globalAlpha = 1;
}
/** The place of a word that has not turned up yet; `open` as for a card. */
export function place(ctx: Ctx, i: number, open: number): void {
  const { x, y } = cardAt(i);
  ctx.save();
  ctx.translate(x, 0);
  ctx.scale(open, 1);
  box(ctx, -CARD.w / 2, y, CARD.w, CARD.h, 6, '#141b3c');
  box(ctx, -CARD.w / 2 + 2, y + 2, CARD.w - 4, CARD.h - 4, 5, '#222b57');
  ctx.restore();
}
/** What never moves: the curtain, however wide the window is, the shelf of the owls, and for a page that is always on air its sign. */
export function liveSet(ctx: Ctx, air = true): void {
  for (const side of [-1, 0, 1]) { ctx.save(); ctx.translate(side * W, 0); room(ctx); ctx.restore(); }
  if (air) onAir(ctx, true);
  owlShelf(ctx);
}
/** The sign by the clue board that says we are on the air; `lit` false: the lamp has gone out. */
export function onAir(ctx: Ctx, lit: boolean): void {
  if (lit) softGlow(ctx, W / 2 + 290, 32, 74, [216, 50, 42], 0.35);
  box(ctx, W / 2 + 246, 18, 88, 28, 6, INK);
  box(ctx, W / 2 + 249, 21, 82, 22, 4, lit ? '#d8322a' : '#3b2540');
  disc(ctx, W / 2 + 264, 32, 4.5, 4.5, lit ? '#ffffff' : '#6c5a70');
  write(ctx, 'CANLI', W / 2 + 300, 33, { size: 15, fill: lit ? '#ffffff' : '#7d6a80', align: 'center', weight: 800, family: SANS });
}
/** The plank the owls sit on. */
export function owlShelf(ctx: Ctx): void {
  box(ctx, W / 2 - STAGE.shelf.half, STAGE.shelf.y, STAGE.shelf.half * 2, 26, 6, '#6d4a30');
  box(ctx, W / 2 - STAGE.shelf.half, STAGE.shelf.y, STAGE.shelf.half * 2, 6, 3, '#b98455');
}
/** The wrong card was opened: the broadcast is off, and a cat has found the chair. */
export function catScreen(ctx: Ctx, time: number, text: string): void {
  testCard(ctx, W, H);
  disc(ctx, W / 2, 520, 190, 22, 'rgba(0, 0, 0, 0.35)');
  ctx.save(); ctx.translate(W / 2 - 8, 520); ctx.scale(42, 42); drawCatFigure(ctx, 'smokin', 'sit', time, {}); ctx.restore();
  plate(ctx, text, 30, 44);
}
/** Everything goes dark but that one card, and nobody breathes. `deep` 0..1; `beside`: somebody who stands at the board. */
export function hushVeil(ctx: Ctx, at: Point, deep: number, beside: Point | null): void {
  ctx.save();
  ctx.scale(W / 100, H / 100);
  drawVeil(ctx, `rgba(6, 4, 16, ${0.72 * deep})`, [{ x: (at.x / W) * 100, y: ((at.y + 20) / H) * 100, r: 15, strength: 1 }, ...(beside ? [{ x: (beside.x / W) * 100, y: ((beside.y - 40) / H) * 100, r: 9, strength: 0.7 }] : [])]);
  ctx.restore();
}
/** The glove holds a card down until its ring is full. `beat`: 0..1 through that. */
export function holdingHint(ctx: Ctx, word: string, at: Point, beat: number, pins: readonly { readonly who: Who; readonly own: boolean }[]): void {
  const down = beat > 0.2 && beat < 0.8;
  const look = { held: down ? Math.min(1, (beat - 0.2) / 0.55) : 0, ready: 0.6 };
  drawCard(ctx, word, at.x, at.y, undefined, look);
  // Faces and hand sit on the tile, which has come loose
  onTile(ctx, at.x, at.y, look, () => {
    pins.forEach(({ who, own }, k) => pin(ctx, who, pinAt(at, k, pins.length), 0, 1, own));
    glove(ctx, at.x + 44, at.y + 30, down ? 1 : 0, 0.95);
  });
}
/** The same hand at the bell: it stays until the ring is full. */
export function holdingBell(ctx: Ctx, x: number, y: number, beat: number): void {
  const down = beat > 0.2 && beat < 0.8;
  if (down) bellRing(ctx, x, y, Math.min(1, (beat - 0.2) / 0.55), 1);
  glove(ctx, x + 22, y - 4, down ? 1 : 0, 0.95);
}
/** The cat's card on an empty board, larger than a card and with no word; `shut`: in the middle of a blink. */
export function catCard(ctx: Ctx, x: number, y: number, size: number, shut: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  softGlow(ctx, 0, 0, 120, [255, 207, 107], 0.45);
  catTile(ctx, shut);
  ctx.restore();
}

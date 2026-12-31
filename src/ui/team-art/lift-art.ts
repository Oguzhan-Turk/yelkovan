import type { Box, Point } from '../../engine';
import { FLAG_WORDS } from '../../content/flag';
import { GUIDE } from '../../content/team-guide';
import { FLAG } from '../../team/config';
import type { LiftGame, Studio } from '../../team/lift';
import { LOBBY_OBJECTS, within } from '../../team/lobby-objects';
import type { Dress } from '../scene/wardrobe';
import { FONT, box, disc, fade, roundedPath, type Ctx } from '../scene/paint';
import { drawFlag } from '../scene/flag';
import { softGlow } from './light';
import { drawBust } from './people';
import { write } from './text';

/**
 * The lintel over the lifts of the waiting room: a key with a sign for every game, a display, and the one button
 * that calls. It is as wide with one door as with four.
 * Everything it has to say it says with lamps, heads and figures.
 */
export interface LiftLook {
  readonly game: LiftGame;
  readonly nights: number;
  /** Seconds until it leaves; null while nobody has called it. */
  readonly left: number | null;
  /** 0..1: enough are here. */
  readonly ready: number;
  /** The doors are open: it has done what it was asked for, and asks nothing. */
  readonly isGone?: boolean;
  /** The one who looks may press the button. */
  readonly mine: boolean;
  /** The others are up in the studio, and the button takes one after them. */
  readonly follows: boolean;
  /** The one who looks may choose. */
  readonly chooses: boolean;
  /** It has been a long sitting: the button only says that they go on. */
  readonly rests: boolean;
  /** Who would come along, and how many it takes. */
  readonly heads: readonly Dress[];
  readonly least: number;
  /** Seconds since the dark button was pressed. */
  readonly short: number;
  /** Whoever chooses has kept everybody waiting: the button has just become ours, too, `age` seconds ago. */
  readonly handed: { readonly name: string; readonly age: number } | null;
  /** Who has the button, `age` seconds after somebody else has pressed something. */
  readonly holder: { readonly name: string; readonly dress: Dress; readonly age: number } | null;
  /** null: there is no studio in this house. */
  readonly studio: Studio | null;
  /** The way up to the roof: a lamp for each game since the last vote about the flag; all of them, and it can be chosen. `asked`: seconds since it was pressed too early. `flag`: whoever has it now. */
  readonly roof: { readonly games: number; readonly due: boolean; readonly asked: number; readonly flag: Dress | null };
}

export type LiftPart = 'night' | 'words' | 'roof' | 'less' | 'more' | 'call' | 'lintel';

const LINTEL: Box = LOBBY_OBJECTS.lift.tap;
const KEY = { y: 6.4, w: 5.5, h: 5 } as const;
const CALL = { x: 71.9, y: 8.9, r: 2.55 } as const;
/** How long the answer to a press that led nowhere stays. */
export const SAYS_S = 2.6;

const keyBox = (nth: number): Box => ({ x: LINTEL.x + 0.7 + nth * (KEY.w + 0.5), y: KEY.y, w: KEY.w, h: KEY.h });
export const displayBox = (keys: number): Box => {
  const x = LINTEL.x + 0.8 + keys * (KEY.w + 0.5);
  return { x, y: KEY.y, w: CALL.x - CALL.r - 1 - x, h: KEY.h };
};
const DIAL_W = 3.3;
/** Seconds. Called while the lever is still at work, it first lets that end. */
const COUNTS_FROM = 3;

/** Where each of its parts is; the dial is only there for a game that has one. */
export function liftParts(hasStudio: boolean, game: LiftGame): Partial<Record<LiftPart, Box>> {
  const keys = hasStudio ? 2 : 1;
  const display = displayBox(keys + 1);
  return {
    night: keyBox(0),
    ...(hasStudio ? { words: keyBox(1) } : {}),
    roof: keyBox(keys),
    ...(game === 'night' ? { less: { ...display, w: DIAL_W }, more: { ...display, x: display.x + display.w - DIAL_W, w: DIAL_W } } : {}),
    call: { x: CALL.x - 3.2, y: LINTEL.y, w: 6.6, h: LINTEL.h },
  };
}

/** What a finger there means. The whole of the lift is the button, but for what has a meaning of its own. */
export function liftPartAt(point: Point, hasStudio: boolean, game: LiftGame): LiftPart | null {
  if (!within(point, LINTEL)) return null;
  const parts = Object.entries(liftParts(hasStudio, game)) as [LiftPart, Box][];
  return parts.find(([, b]) => within(point, b))?.[0] ?? 'lintel';
}

const AMBER = '#ffcf6b';
const DARK = '#0b1020';

export function drawLintel(ctx: Ctx, look: LiftLook, time: number, calm: boolean): void {
  const { game, left, ready, mine, studio } = look;
  const { x, y, w, h } = LINTEL;
  const beat = calm ? 0.85 : 0.6 + 0.4 * Math.sin(time * 3.4);
  const counts = left !== null;
  box(ctx, x - 0.5, y - 0.3, w + 1, h + 0.9, 1.2, 'rgba(5, 8, 18, 0.45)');
  box(ctx, x - 0.4, y - 0.4, w + 0.8, h + 0.6, 1.1, '#6d5a3c');
  box(ctx, x, y, w, h - 0.2, 0.9, '#b89a64');
  box(ctx, x, y, w, 0.5, 0.3, '#e6cf9a');
  box(ctx, x + 0.35, y + 0.35, w - 0.7, h - 0.9, 0.7, '#2a2540');

  gameKey(ctx, keyBox(0), game === 'night', counts, (c) => nightSign(c));
  if (studio) {
    const at = keyBox(1);
    gameKey(ctx, at, game === 'words', counts, (c) => wordSign(c));
    if (studio.n > 0) {
      visitors(ctx, at, studio, time, calm);
      // Where the others are is the way to go
      if (!counts) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        softGlow(ctx, at.x + at.w / 2, at.y + at.h / 2, 7, [255, 150, 110], 0.6 * beat);
        ctx.restore();
      }
    }
  }
  roofKey(ctx, keyBox(studio ? 2 : 1), look, beat, time, calm);
  drawDisplay(ctx, displayBox(studio ? 3 : 2), look, time, calm);
  callButton(ctx, look, beat);
  if (ready > 0.02 && mine && !counts && !look.isGone) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    softGlow(ctx, CALL.x, CALL.y, 9, [255, 190, 90], 0.75 * ready * beat);
    ctx.restore();
  }
}

function gameKey(ctx: Ctx, { x, y, w, h }: Box, isLit: boolean, isQuiet: boolean, sign: (ctx: Ctx) => void): void {
  box(ctx, x - 0.15, y - 0.1, w + 0.3, h + 0.4, 0.9, '#0a0d1a');
  box(ctx, x, y + (isLit ? 0.25 : 0), w, h - (isLit ? 0.25 : 0.4), 0.8, isLit ? AMBER : '#46507a');
  box(ctx, x + 0.4, y + (isLit ? 0.65 : 0.35), w - 0.8, h - (isLit ? 1.05 : 1.15), 0.55, isLit ? '#26305a' : '#323a5e');
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2 + (isLit ? 0.1 : -0.1));
  ctx.scale(0.92, 0.92);
  if (!isLit) fade(ctx, isQuiet ? 0.35 : 0.72);
  sign(ctx);
  ctx.restore();
  if (!isLit) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, x + w / 2, y + h / 2, w * 0.8, [255, 200, 110], 0.4);
  ctx.restore();
}

/**
 * The roof is no game: the flag of the tower hangs there without a wind, over a lamp for every game it takes. With all
 * of them lit the wind comes up and the key calls.
 */
function roofKey(ctx: Ctx, at: Box, { game, left, roof: { games, due, asked, flag } }: LiftLook, beat: number, time: number, calm: boolean): void {
  const isLit = game === 'roof';
  const calls = due && !isLit && left === null;
  const { x, y, w, h } = at;
  gameKey(ctx, at, isLit, false, () => {});
  if (calls) {
    ctx.save();
    fade(ctx, 0.35 + 0.65 * beat);
    box(ctx, x, y, w, h - 0.4, 0.8, AMBER);
    ctx.restore();
    box(ctx, x + 0.4, y + 0.35, w - 0.8, h - 1.15, 0.55, '#3b3a6a');
    // Behind the flag: its colours stay what they are
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    softGlow(ctx, x + w / 2, y + h / 2, 8.5, [255, 196, 104], 0.85 * beat);
    ctx.restore();
  }
  ctx.save();
  // Pressed too early, it shakes its head
  ctx.translate(x + w / 2 + (!calm && asked < 0.5 ? Math.sin(asked * 38) * 0.5 * (1 - asked / 0.5) : 0), y + 2.45 + (isLit ? 0.2 : 0));
  if (left !== null && !isLit) fade(ctx, 0.5);
  flagSign(ctx, flag, time, calm || !(due || isLit), due || isLit ? 0 : 0.18);
  ctx.restore();
  for (let i = 0; i < FLAG.games; i++) {
    const [lx, ly] = [x + w / 2 + 0.35 + (i - (FLAG.games - 1) / 2) * 1.36, y + 3.66 + (isLit ? 0.2 : 0)];
    // The missing ones ask for themselves
    lamp(ctx, lx, ly, i < games ? 'lit' : asked < SAYS_S && (calm || Math.sin(asked * 13) > -0.2) ? 'asks' : 'dark');
  }
}
/** A bulb in its socket: one that is out is a hole with a rim, so that nobody takes it for a small light. */
function lamp(ctx: Ctx, x: number, y: number, is: 'lit' | 'dark' | 'asks'): void {
  if (is === 'dark') {
    disc(ctx, x, y, 0.54, 0.54, '#8b97c6');
    return disc(ctx, x, y, 0.37, 0.37, '#141a34');
  }
  const asks = is === 'asks';
  disc(ctx, x, y, 0.6, 0.6, asks ? '#5e2118' : '#6b4310');
  disc(ctx, x, y, 0.48, 0.48, asks ? '#ff6f50' : '#ffc84f');
  disc(ctx, x - 0.12, y - 0.14, 0.2, 0.18, asks ? '#ffd2c4' : '#fff6d8');
  softGlow(ctx, x, y, 1.7, asks ? [255, 110, 80] : [255, 205, 100], 0.75);
}

/** What flies on the clock tower: the flag with the face of whoever has it, and before the first vote the plain pennant. Around its middle, 4.3 wide and 3.9 high. */
export function flagSign(ctx: Ctx, dress: Dress | null, time = 0, calm = true, slack = 0): void {
  box(ctx, -2.12, -1.9, 0.36, 3.8, 0.12, '#c9b070');
  disc(ctx, -1.94, -1.95, 0.4, 0.4, '#ffe3a0');
  ctx.save();
  ctx.translate(-1.76, -1.72);
  if (dress) drawFlag(ctx, dress, { long: 3.95, high: 2.42, time, calm, slack });
  else pennant(ctx, 4.1, 2.5, calm ? 1.2 : time);
  ctx.restore();
}

function pennant(ctx: Ctx, long: number, high: number, time: number): void {
  const wave = (k: number): number => Math.sin(time * 3.1 - k * 4) * 0.28 * k;
  const steps = [0, 0.25, 0.5, 0.75, 1];
  ctx.beginPath();
  for (const k of steps) ctx.lineTo(k * long, (k * high) / 2 + wave(k));
  for (const k of [...steps].reverse()) ctx.lineTo(k * long, high - (k * high) / 2 + wave(k));
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(20, 16, 38, 0.75)';
  ctx.lineWidth = 0.24;
  ctx.stroke();
  ctx.fillStyle = '#f0877c';
  ctx.fill();
}

/** Ekip Gecesi: a house by night in which some are awake. Around its middle, 5 wide and 4 high. */
export function nightSign(ctx: Ctx): void {
  disc(ctx, 1.75, -1.15, 0.85, 0.85, '#fff1c4');
  disc(ctx, 2.15, -1.35, 0.72, 0.72, '#26305a');
  box(ctx, -2.2, -1.75, 3.2, 3.6, 0.25, '#8fa3dc');
  for (let i = 0; i < 6; i++) box(ctx, -1.8 + (i % 2) * 1.35, -1.35 + Math.floor(i / 2) * 1.05, 1, 0.7, 0.1, i === 1 || i === 4 ? AMBER : '#3b4777');
  box(ctx, 1.4, 0.45, 1.1, 1.4, 0.2, '#6d80bb');
}

/** Gizli Özne: a microphone. */
export function wordSign(ctx: Ctx): void {
  box(ctx, -0.85, -1.95, 1.7, 2.35, 0.85, '#ff8a7a');
  for (const dy of [-1.3, -0.75, -0.2]) box(ctx, -0.6, dy, 1.2, 0.16, 0, '#a8413c');
  ctx.strokeStyle = '#dfe6f7';
  ctx.lineWidth = 0.34;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -0.35, 1.45, 0.15, Math.PI - 0.15);
  ctx.moveTo(0, 1.1);
  ctx.lineTo(0, 1.75);
  ctx.moveTo(-0.9, 1.8);
  ctx.lineTo(0.9, 1.8);
  ctx.stroke();
}

/** On the key of the studio: how many are up there, and a red lamp while they are on the air. */
function visitors(ctx: Ctx, { x, y, w }: Box, { n, live }: Studio, time: number, calm: boolean): void {
  const right = x + w;
  box(ctx, right - 3.7, y + 2.5, 4.1, 2.9, 0.9, DARK);
  box(ctx, right - 3.5, y + 2.7, 3.7, 2.5, 0.75, '#fff1c4');
  disc(ctx, right - 2.65, y + 3.45, 0.5, 0.5, '#26305a');
  box(ctx, right - 3.25, y + 4.05, 1.2, 0.8, 0.4, '#26305a');
  write(ctx, String(n), right - 0.95, y + 4.05, { size: 2.2, fill: '#26305a', align: 'center', weight: 800, family: FONT, maxWidth: 2 });
  if (!live) return;
  const on = calm ? 1 : 0.72 + 0.28 * Math.sin(time * 2.6);
  disc(ctx, x + 1.1, y + 1.15, 0.72, 0.72, DARK);
  disc(ctx, x + 1.1, y + 1.15, 0.5, 0.5, '#ff4b42');
  softGlow(ctx, x + 1.1, y + 1.15, 3, [255, 80, 70], 0.9 * on);
}

function drawDisplay(ctx: Ctx, area: Box, look: LiftLook, time: number, calm: boolean): void {
  const { x, y, w, h } = area;
  const { game, nights, left, chooses, holder } = look;
  box(ctx, x, y, w, h, 0.5, DARK);
  ctx.save();
  roundedPath(ctx, x, y, w, h, 0.5);
  ctx.clip();
  const middle = x + w / 2;
  if (look.isGone) {
    // Up they go
    const rises = calm ? 0 : (time * 1.6) % 1;
    for (const i of [0, 1, 2]) {
      const at = middle + (i - 1) * 3.4;
      ctx.fillStyle = AMBER;
      ctx.beginPath();
      for (const [dx, dy] of [[0, -1.5], [1.4, 0.1], [0.5, 0.1], [0.5, 1.5], [-0.5, 1.5], [-0.5, 0.1], [-1.4, 0.1]] as const) ctx.lineTo(at + dx, y + h / 2 + 0.5 - rises + dy);
      ctx.fill();
    }
  } else if (left !== null && left <= COUNTS_FROM) {
    // The light runs out on both sides of the figure
    const part = Math.min(1, Math.max(0, left / 3));
    for (const side of [-1, 1]) box(ctx, side < 0 ? middle - 2.4 - (w / 2 - 3) * part : middle + 2.4, y + h / 2 - 0.5, (w / 2 - 3) * part, 1, 0.3, '#ff9d4d');
    write(ctx, String(Math.max(1, Math.ceil(left))), middle, y + h / 2 + 0.2, { size: 5, fill: '#ffe2a0', align: 'center', weight: 800, family: FONT });
  } else if (holder && holder.age < SAYS_S) {
    // It is theirs to press: their face, and their name
    const nods = calm ? 0 : Math.abs(Math.sin(holder.age * 7)) * 0.35 * Math.max(0, 1 - holder.age);
    drawBust(ctx, holder.dress, x + 2.6, y + h / 2 - 0.2 - nods, 1.55);
    write(ctx, holder.name, x + 5.2, y + h / 2 + 0.1, { size: 2.3, fill: '#ffe2a0', weight: 800, maxWidth: w - 5.8 });
  } else if (look.rests && game !== 'roof') {
    write(ctx, GUIDE.rest.ask, middle, y + h / 2 + 0.1, { size: 2.1, fill: '#ffe2a0', align: 'center', weight: 800, maxWidth: w - 1.2 });
  } else if (look.roof.asked < SAYS_S) {
    // As many as there are dark lamps next to it. With none of them dark it is the evening that is missing
    const missing = FLAG.games - look.roof.games;
    write(ctx, missing > 0 ? FLAG_WORDS.missing.replace('{n}', String(missing)) : FLAG_WORDS.later, middle, y + h / 2 + 0.1, { size: 2.1, fill: '#ffd98a', align: 'center', weight: 800, maxWidth: w - 1.2 });
  } else {
    const dial = game === 'night' && chooses;
    if (dial) {
      for (const [sign, at] of [['−', x + DIAL_W / 2], ['+', x + w - DIAL_W / 2]] as const) {
        const spent = sign === '−' ? nights <= 2 : false;
        box(ctx, at - 1.45, y + 0.75, 2.9, h - 1.5, 0.6, '#3a4470');
        box(ctx, at - 1.45, y + 0.75, 2.9, 0.45, 0.3, '#5c69a0');
        write(ctx, sign, at, y + h / 2 + 0.05, { size: 3, fill: spent ? '#7a86b4' : '#ffffff', align: 'center', weight: 800, family: FONT });
      }
    }
    write(ctx, game === 'night' ? `${nights} gece` : game === 'roof' ? FLAG_WORDS.roof : 'Gizli Özne', middle, y + 1.45, { size: 2.1, fill: '#ffd98a', align: 'center', weight: 800, maxWidth: w - (dial ? 2 * DIAL_W + 0.4 : 1.2) });
    const { studio } = look;
    if (look.follows && studio) drawUpstairs(ctx, middle, y + h - 1.35, Math.floor((w - 3) / 1.6), studio.n, time, calm);
    else drawHeads(ctx, { x: x + (dial ? DIAL_W + 0.2 : 0.5), w: w - (dial ? 2 * DIAL_W + 0.4 : 1), y: y + h - 1.35 }, look, time, calm);
  }
  // Glass
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.beginPath();
  for (const [px, py] of [[x + w * 0.55, y], [x + w * 0.8, y], [x + w * 0.62, y + h], [x + w * 0.37, y + h]] as const) ctx.lineTo(px, py);
  ctx.fill();
  ctx.restore();
}

/** They are not missing, they are upstairs: an arrow, and a figure for each. */
function drawUpstairs(ctx: Ctx, middle: number, y: number, fits: number, n: number, time: number, calm: boolean): void {
  const shown = Math.min(n, fits);
  const from = middle - (shown * 1.6) / 2;
  const lift = calm ? 0 : Math.abs(Math.sin(time * 2.6)) * 0.35;
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  for (const [dx, dy] of [[0, -1], [0.95, 0.05], [0.35, 0.05], [0.35, 1], [-0.35, 1], [-0.35, 0.05], [-0.95, 0.05]] as const) ctx.lineTo(from + dx, y - lift + 0.1 + dy);
  ctx.fill();
  for (let i = 0; i < shown; i++) {
    const x = from + 1.75 + i * 1.6;
    disc(ctx, x, y - 0.4, 0.55, 0.55, '#fff1c4');
    box(ctx, x - 0.65, y + 0.25, 1.3, 1.2, 0.5, '#fff1c4');
  }
}

/** Who is here, and an empty place for each that is missing. */
function drawHeads(ctx: Ctx, { x, w, y }: { readonly x: number; readonly w: number; readonly y: number }, { heads, least, short }: LiftLook, time: number, calm: boolean): void {
  const step = 1.95;
  const fits = Math.max(1, Math.floor(w / step));
  const shown = heads.length > fits ? heads.slice(0, fits - 1) : heads;
  const missing = Math.max(0, least - heads.length);
  const places = shown.length + missing + (shown.length < heads.length ? 1 : 0);
  const from = x + w / 2 - ((places - 1) * step) / 2;
  shown.forEach((dress, i) => drawBust(ctx, dress, from + i * step, y, 0.84));
  if (shown.length < heads.length) write(ctx, `+${heads.length - shown.length}`, from + shown.length * step, y + 0.1, { size: 1.5, fill: '#dfe6f7', align: 'center', weight: 800, family: FONT });
  for (let i = 0; i < missing; i++) {
    const at = from + (shown.length + i) * step;
    const asked = short < SAYS_S;
    const on = calm ? 1 : asked ? (Math.sin(short * 13) > -0.2 ? 1 : 0.15) : 0.55 + 0.35 * Math.sin(time * 2.4);
    ctx.save();
    fade(ctx, on);
    ctx.strokeStyle = asked ? '#ff8a6a' : '#ffcf6b';
    ctx.lineWidth = asked ? 0.36 : 0.28;
    ctx.setLineDash([0.55, 0.3]);
    ctx.beginPath();
    ctx.arc(at, y, 0.72, 0, Math.PI * 2);
    ctx.moveTo(at - 0.8, y + 1.6);
    ctx.quadraticCurveTo(at, y + 0.1, at + 0.8, y + 1.6);
    ctx.stroke();
    ctx.restore();
  }
}

function callButton(ctx: Ctx, { left, ready: could, mine, isGone }: LiftLook, beat: number): void {
  const { x, y, r } = CALL;
  const ready = isGone ? 0 : could;
  // While it counts it is a button only for whoever can stop it
  const lit = left !== null ? Number(mine) : ready * (mine ? 1 : 0.35);
  disc(ctx, x, y + 0.15, r + 0.25, r + 0.25, '#0a0d1a');
  disc(ctx, x, y, r, r, lit > 0.4 ? '#fff1c4' : '#77819f');
  disc(ctx, x, y, r - 0.42, r - 0.42, left !== null && mine ? '#d8493f' : lit > 0.4 ? '#f0a02e' : '#39435f');
  if (lit > 0.4 && left === null) {
    ctx.save();
    fade(ctx, lit * beat);
    disc(ctx, x, y, r - 0.42, r - 0.42, '#ffc861');
    ctx.restore();
  }
  // Up; or, for whoever may stop it once it counts, stop
  ctx.fillStyle = lit > 0.4 ? '#2c1a08' : '#8f9ab8';
  if (left !== null && mine) return box(ctx, x - 0.85, y - 0.85, 1.7, 1.7, 0.2, '#fff4e4');
  ctx.beginPath();
  for (const [dx, dy] of [[0, -1.35], [1.3, 0.1], [0.5, 0.1], [0.5, 1.25], [-0.5, 1.25], [-0.5, 0.1], [-1.3, 0.1]] as const) ctx.lineTo(x + dx, y + dy);
  ctx.fill();
}

/** Before the doors, as large as life: the outline of somebody who is not here yet. `short`: seconds since they were missed. */
export function drawMissing(ctx: Ctx, { x, y }: Point, short: number, calm: boolean): void {
  if (short >= SAYS_S) return;
  const on = calm || Math.sin(short * 13) > -0.2 ? 1 : 0.2;
  ctx.save();
  fade(ctx, on * Math.min(1, (SAYS_S - short) * 3));
  softGlow(ctx, x, y - 5, 8, [255, 150, 110], 0.35);
  // Head, hood and two legs, as everybody here has them
  ctx.fillStyle = 'rgba(255, 214, 170, 0.22)';
  ctx.strokeStyle = '#ffd9b0';
  ctx.lineWidth = 0.42;
  ctx.setLineDash([0.95, 0.5]);
  ctx.beginPath();
  ctx.moveTo(x - 1.7, y);
  for (const [dx, dy] of [[-1.7, -1.9], [-3.1, -1.9], [-2.3, -5.6], [2.3, -5.6], [3.1, -1.9], [1.7, -1.9], [1.7, 0], [0.35, 0], [0.35, -1.5], [-0.35, -1.5], [-0.35, 0]] as const) ctx.lineTo(x + dx, y + dy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y - 8.7, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  write(ctx, '?', x, y - 8.6, { size: 3.6, fill: '#ffe9c8', align: 'center', weight: 800, family: FONT });
  ctx.restore();
}

/** Light behind doors that are still shut: it wants to go. `mine`: and it is up to whoever looks. */
export function drawDoorGlow(ctx: Ctx, { x, y }: Point, { w, h }: { readonly w: number; readonly h: number }, strength: number, mine: boolean, time: number, calm: boolean): void {
  const beat = !mine ? 0.5 : calm ? 0.85 : 0.62 + 0.38 * Math.sin(time * 3.4);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, x, y - h / 2, w * 0.95, [255, 196, 104], 0.62 * strength * beat);
  fade(ctx, strength * beat);
  box(ctx, x - 0.22, y - h, 0.44, h, 0, '#ffe9b0');
  box(ctx, x - w / 2, y - 0.35, w, 0.35, 0, '#ffd98a');
  ctx.restore();
}

/** Three, two, one, thrown on the runner before the doors, under everybody's feet: over the doors hangs who goes where. */
export function drawCount(ctx: Ctx, left: number, calm: boolean): void {
  if (left > COUNTS_FROM) return;
  const n = Math.max(1, Math.ceil(left));
  const age = n - left;
  ctx.save();
  ctx.translate(LINTEL.x + LINTEL.w / 2, 34.4);
  const size = calm ? 1 : 1 + 0.35 * Math.max(0, 1 - age * 5);
  // It lies on the floor
  ctx.scale(size * 1.25, size * 0.82);
  softGlow(ctx, 0, 0, 13, [255, 176, 80], 0.6);
  write(ctx, String(n), 0.3, 0.8, { size: 12.5, fill: '#5a3312', align: 'center', weight: 800, family: FONT });
  write(ctx, String(n), 0, 0.4, { size: 12.5, fill: '#fff1c4', align: 'center', weight: 800, family: FONT });
  ctx.restore();
}

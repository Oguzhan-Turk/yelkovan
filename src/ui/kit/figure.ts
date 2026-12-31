import type { Point } from '../../engine';
import type { PartOf } from '../../meta/wardrobe';
import { PLAIN } from '../scene/features';
import { clamp01, fade, label, type Ctx } from '../scene/paint';
import { isPalBehind, palSpot, type Dress } from '../scene/wardrobe';
import {
  BODY, armOf, armShadow, armTo, blendArms, drawArm, drawCoat, drawHoodDown, drawFloorLegs, drawLegs, drawNote, drawScarf, drawSeatedLegs, drawSillLegs, drawTrunk, SEATS, shoulderOf,
  type Arm, type Cast, type Sitting, type View,
} from './body';
import { CALM_FACE, type Expression, type Mood } from './face';
import { drawHead, mouthOf, type HeadLook, type HeadPose } from './head';
import { RAINCOAT } from './hats';
import { drawHeld, drawSteam, type Held } from './hold';
import { fill, ground, lamps, light, limb, line, lit, tone, within, type Pen, type Side } from './light';
import { drawCompanion, momentOf, reachOf, type PalMoment } from './pals';
import { box, ease, ell, lerp, once, type At } from './path';
import { PER_UNIT, SWITCH, TINY, penFor, screenRatio, type Manner } from './pen';
import { layers, moment, stepped, type Extent, type Put } from './sprites';

/**
 * The game's person, in every pose. `drawFigure` takes the measures of the game's drawings, of which
 * about 17.4 reach from the feet to the top of the head, and whatever `drawCharacter` takes, so that it
 * can stand in for it. Nothing in here knows what time it is or throws dice. Up to `LIVE_FROM` a figure is laid
 * together from pictures that were drawn before; see `sprites.ts`.
 */

export { PER_UNIT, SWITCH, TINY, inKit, isPlain } from './pen';
export { sprites } from './sprites';

export const GESTURES = ['prays', 'hides', 'bangs', 'shrugs', 'pounds'] as const;
/** What both hands do for a moment: `bangs` is on a table, `pounds` on a pane before them. */
export type Gesture = (typeof GESTURES)[number];

export interface Figure extends Dress, Manner {
  /** Feet position. */
  readonly at: Point;
  /** Unit-ish vector; blended by the caller so turning looks smooth. Seen from behind below y -0.45. */
  readonly facing?: Point;
  /** Walk cycle angle. */
  readonly stride?: number;
  /** 0 standing, 1 walking; blended by the caller. */
  readonly gait?: number;
  /** 1 fresh .. 0: below 0.4 somebody gets tired, or cold in the raincoat. */
  readonly energy?: number;
  /** Seconds, for breathing, blinking, waving and dozing. */
  readonly time?: number;
  /** Height off the ground. */
  readonly hop?: number;
  /** Holding a fresh coffee, unless something else is always in that hand. */
  readonly mug?: boolean;
  /** The hand that holds things: 1 is the right one of the picture. Left out, it is the one in front that is free. */
  readonly holds?: 1 | -1;
  /** Typing at a station. */
  readonly working?: boolean;
  /** 1 right after a mistake, fading to 0. */
  readonly dismay?: number;
  /** 0..1 through waving something off; 0 is not at all. */
  readonly wave?: number;
  readonly waveArm?: 1 | -1;
  /** An arm that is somewhere else than at the side, in front of the face; see `CharacterPose.reach`. */
  readonly reach?: { readonly side: 1 | -1; readonly turn: number; readonly long: number; readonly holds?: PartOf<'hand'> | null } | null;
  /** 0..1 through a yawn that is as wide as it gets at 1. */
  readonly yawn?: number;
  /** Turns idle motion off. */
  readonly calm?: boolean;

  /** What the face says; left out, `dismay` and nothing else decides. */
  readonly mood?: Mood;
  /** 0..1: how wide the mouth is open right now. */
  readonly talk?: number;
  /** Which arm is up. */
  readonly cheer?: 'left' | 'right' | 'both';
  readonly gesture?: Gesture;
  /**
   * On a seat that the caller draws: from the `front`, or from the `back`, where the seat hides all that is below the
   * hoodie; both stand at the floor before it. Where there is none: on the `floor`, or on a `sill`, a wall or the edge
   * of a roof, whose edge is at `at`, with the legs hanging down before it.
   */
  readonly sitting?: Sitting;
  /** Asleep on a cushion under a blanket: `plaid` is its colour. */
  readonly nap?: { readonly plaid: string };
  /** Of their own hoodie: how far up it is, 0..1; over 1 it is being pulled off upwards. */
  readonly hood?: number;
  /** In the raincoat of the island, its hood up. `hoodie` is the colour of the scarf. */
  readonly coat?: boolean;
  /** A lantern in the free hand. */
  readonly lantern?: boolean;
  /** Something in both hands. It is drawn by the caller, in the units of the game, its middle at the origin. */
  readonly carry?: { readonly paint: (ctx: Ctx) => void; readonly off?: Point };
  /**
   * Something worn over the hoodie and under the arms, drawn by the caller in the units of the game with the feet at the
   * origin: a bib, a badge. `key` says all that `paint` looks at, except the way they are turned.
   */
  readonly bib?: { readonly key: string; readonly paint: (ctx: Ctx, turn: number, back: boolean) => void };
  /** Colour of the can in the hand. */
  readonly snack?: string | undefined;
  /** A slice in the hand, being eaten. */
  readonly slice?: boolean;
  /** Without the dark under the feet. */
  readonly afloat?: boolean;
}

/** How the arm of somebody who waves something off is turned: up and out, there and back twice. */
export const waveTurn = (wave: number): number => Math.min(1, Math.sin(wave * Math.PI) * 1.8) * (2.15 + Math.sin(wave * Math.PI * 4) * 0.5);

const AHEAD: Point = { x: 0, y: 1 };
let scratch: HTMLCanvasElement | null = null;
/**
 * Draws a half transparent figure as one thing: what it is made of lies over each other, and every
 * piece would show through the next one. `reach`: all of it, in the current units.
 */
function asOne(ctx: Ctx, [left, top, right, bottom]: readonly [number, number, number, number], draw: (ctx: Ctx) => void): void {
  const alpha = ctx.globalAlpha;
  if (alpha > 0.995 || typeof document === 'undefined') {
    draw(ctx);
    return;
  }
  const m = ctx.getTransform();
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x, y] of [[left, top], [right, top], [left, bottom], [right, bottom]] as const) {
    xs.push(m.a * x + m.c * y + m.e);
    ys.push(m.b * x + m.d * y + m.f);
  }
  const [x0, y0] = [Math.floor(Math.max(0, Math.min(...xs))), Math.floor(Math.max(0, Math.min(...ys)))];
  const [w, h] = [Math.ceil(Math.min(ctx.canvas.width, Math.max(...xs))) - x0, Math.ceil(Math.min(ctx.canvas.height, Math.max(...ys))) - y0];
  if (w <= 0 || h <= 0) return;
  scratch ??= document.createElement('canvas');
  if (scratch.width < w) scratch.width = w;
  if (scratch.height < h) scratch.height = h;
  const c = scratch.getContext('2d')!;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.clearRect(0, 0, scratch.width, scratch.height);
  c.setTransform(m.a, m.b, m.c, m.d, m.e - x0, m.f - y0);
  draw(c);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(scratch, 0, 0, w, h, x0, y0, w, h);
  ctx.restore();
}

/** Blood leaves a face in the cold. */
const chilled = (skin: string, cold: number): string => (cold < 0.1 ? skin : tone(skin, -Math.round(cold * 5) * 0.017));
/** Of the scarf: one that comes with the name, or the one from the wardrobe. */
const scarfOf = ({ extra, wear }: Dress): string | null => (wear?.back === 'scarf' ? '#d9534a' : extra?.kind === 'scarf' ? extra.color : null);
const headLook = ({ hoodie, wear, features = PLAIN, extra }: Dress, coat = false, cold = 0): HeadLook => ({
  ...features, skin: chilled(features.skin, cold), hoodie, hat: wear?.head ?? (coat ? 'bare' : 'headphones'), face: wear?.face ?? 'none', extra: extra && extra.kind !== 'none' ? extra : null,
});

/** Everything about a figure that is worked out once. */
interface Stance {
  readonly view: View;
  readonly swing: number;
  readonly pass: number;
  readonly gait: number;
  readonly breath: number;
  readonly tired: number;
  readonly cold: number;
  readonly mood: Mood;
  readonly dismay: number;
  readonly time: number;
  readonly calm: boolean;
  /** Where in its round every motion is that goes round, as an angle: hands that type, wave, bang, eat, and a lantern that swings. */
  readonly beat: number;
  readonly flick: number;
  readonly blink: boolean;
  /** Somebody who walks leans into it. */
  readonly lean: number;
  /** The side that things are held on, and what is held there. */
  readonly holds: 1 | -1;
  readonly held: Held | null;
}

/**
 * How finely the moments of a figure are told apart when pictures of them are kept: few enough that a room full of
 * people comes back to the same ones, and so many that no step is wider than about a pixel.
 */
interface Grain {
  readonly turn: number;
  readonly stride: number;
  readonly breath: number;
  readonly beat: number;
}
const COARSE: Grain = { turn: 0.25, stride: 12, breath: 0.35, beat: 6 };
const FINE: Grain = { turn: 0.125, stride: 12, breath: 0.175, beat: 8 };

/** The same figure at the nearest of those moments. What it does by itself as time passes is worked out in its stance. */
function settled(f: Figure, grain: Grain): Figure {
  const { facing = AHEAD, stride = 0, gait = 0, dismay = 0, wave = 0, yawn = 0, talk = 0, hood = 0, reach, carry } = f;
  const g = stepped(gait, 1 / 3);
  return {
    ...f, facing: { x: stepped(Math.max(-1, Math.min(1, facing.x)), grain.turn), y: facing.y }, gait: g, stride: g ? moment(stride, grain.stride) : 0,
    dismay: stepped(dismay, 0.2), wave: stepped(wave, 1 / 24), yawn: stepped(yawn, 0.2), talk: stepped(talk, 0.25), hood: stepped(hood, 0.05),
    ...(reach && { reach: { ...reach, turn: stepped(reach.turn, 0.08), long: stepped(reach.long, 0.2) } }),
    ...(carry?.off && { carry: { ...carry, off: { x: stepped(carry.off.x, 0.1), y: stepped(carry.off.y, 0.1) } } }),
  };
}

/** How fast each of them goes round, in radians a second. */
const paceOf = ({ working, cheer, gesture, slice, lantern, sitting }: Figure): number => (cheer ? 7 : gesture === 'bangs' ? 9 : gesture === 'pounds' ? 16 : working ? 26 : slice ? 3.4 : lantern ? 3 : sitting === 'sill' ? 1.7 : 0);

function stanceOf(f: Figure, grain: Grain | null): Stance {
  const { facing = AHEAD, stride = 0, gait = 0, energy = 1, time = 0, calm = false, dismay = 0, coat = false, cheer, wear } = f;
  const t = Math.max(-1, Math.min(1, facing.x));
  const slow = grain ? 0.1 : 0;
  const held: Held | null = f.snack ? 'can' : f.slice ? 'slice' : wear?.hand ?? (f.mug ? 'mug' : null);
  // A little to the left is not yet a turn: things do not change hands for that
  const front = t >= -0.3 ? 1 : -1;
  const holds = f.holds ?? (cheer === 'right' ? -1 : cheer === 'left' ? 1 : f.lantern && !f.working ? (-front as 1 | -1) : front);
  const cold = stepped(coat ? clamp01((0.42 - energy) / 0.32) : 0, slow);
  return {
    view: { t, s: Math.abs(t), back: facing.y < -0.45 }, swing: Math.sin(stride) * gait, pass: Math.cos(stride), gait,
    breath: calm ? 0 : stepped(Math.sin(time * 2.2) * 0.7 * (1 - gait), grain?.breath ?? 0),
    tired: stepped(coat ? 0 : clamp01((0.4 - energy) / 0.3), slow), cold,
    beat: calm ? 0 : moment(time * paceOf(f), grain?.beat ?? 0), blink: !calm && time % 3.7 < 0.13,
    flick: stepped((Math.sin(stride * 2) * 0.35 * gait + (calm ? 0 : Math.sin(time * 1.7) * 0.12)) * 2.4, grain ? 0.28 : 0),
    lean: t * (gait * 0.07 + cold * 0.05),
    mood: f.mood ?? (dismay > 0.1 ? 'caught' : 'idle'), dismay: f.mood === 'caught' ? Math.max(dismay, 1) : f.mood ? 0 : dismay, time, calm, holds, held,
  };
}

/** Where an arm is against the rest: behind the body, in front of it, behind the head, or in front of the face. */
type Depth = 'rear' | 'front' | 'high' | 'face';
interface Placed {
  readonly arm: Arm;
  readonly depth: Depth;
  readonly side: 1 | -1;
  readonly thing: Held | null;
  /** Where the middle of the thing is. */
  readonly cup: At;
  readonly thumb: 1 | -1 | 0;
  readonly swish?: number;
  /** Which way the fingers point, where that is not the way of the arm. */
  readonly palm?: number;
}

/** At the side, swinging against the leg of its side. */
function hanging(d: 1 | -1, { view, swing, breath, tired }: Stance): Arm {
  const { t, s } = view;
  const [x0, sy] = shoulderOf(d, view, breath);
  // The far shoulder goes back with its arm, behind the chest
  const sx = x0 - (d * t > 0 ? t * s * Math.max(0, swing) * 7 : 0);
  // Along the way somebody goes from the side; towards us and back seen from the front
  const along = -swing * d * t * 0.72;
  const ahead = Math.max(0, -swing * d) * (1 - s);
  const out = 1 - s * 0.9;
  const turn = (x: number, y: number, a: number): At => [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a)];
  const [ex, ey] = turn(d * 1.9 * out, 7.6, along);
  // The elbow bends only forwards
  const [wx, wy] = turn(-d * (0.5 + ahead * 0.9) * out, 7.4 - ahead * 2.6 + tired * 0.6, along + Math.max(0, along * Math.sign(t)) * Math.sign(t) * 0.7);
  return armOf([sx, sy], [sx + ex, sy + ey], [sx + ex + wx, sy + ey + wy]);
}

/** What reaches so high that it would stand before the chin. */
const TALL: ReadonlySet<Held> = new Set<Held>(['flask', 'cactus', 'can']);
/** A hand beside the chest with something in it, and the middle of that. */
function holding(d: 1 | -1, stance: Stance, kind: Held): { readonly arm: Arm; readonly cup: At } {
  const { view: { t, s, back }, breath, swing, mood, gait } = stance;
  const shoulder = shoulderOf(d, stance.view, breath);
  const lead = (back ? -t : t) * d >= 0;
  const sway = swing * -d * t * 1.6;
  const rise = -breath * 0.7 - Math.abs(swing) * 0.8;
  if (kind === 'lantern') {
    const x = lead ? d * lerp(27, 26, s) : lerp(d * 27, t * 3, s);
    const hand: At = [x + sway, -36 + rise];
    return { arm: armTo(shoulder, hand, d), cup: hand };
  }
  const high = mood === 'pleased' && !back && gait < 0.4 && !TALL.has(kind);
  if (TALL.has(kind)) {
    // It would cover the face beside the chest: it hangs a little lower and further out
    const cup: At = [(lead ? d * lerp(23.4, 28, s) : lerp(d * 23.4, t * 9, s)) + (back ? d * 3 : 0) + sway, -39.6 + rise];
    return { arm: armTo(shoulder, [cup[0] + d * 4.4 * (1 - s * 0.7), cup[1] + 1.6], d), cup };
  }
  // A torch points ahead
  const low = kind === 'torch' ? 3 : 0;
  const cup: At = high ? [d * 32 + t * 2, -59.4 + rise]
    : [(lead ? d * lerp(18, 28, s) : lerp(d * 18, t * 10, s)) + (back ? d * 7 : 0) + sway, -46.8 + low + rise];
  const from = lead && !high ? s : 0;
  const wrist: At = [cup[0] + d * (high ? -2.4 : lerp(5.8, -2.6, from)), cup[1] + (high ? 6 : lerp(2.4, 4.4, from))];
  const elbow: At = high ? [shoulder[0] + d * 6, -43]
    : lead ? [d * lerp(25.6, 15.4, s) + (back ? d * 2 : 0), -38.6 + rise * 0.4 + s] : [lerp(d * 25.6, -t * 8.6, s), -38 + rise * 0.4];
  return { arm: { shoulder, elbow, wrist, hand: cup }, cup };
}

/** Where a hand is, seen from the shoulder: `turn` 0 is down, π is up, below 0 goes across the body. In units of the game, as `CharacterPose.reach` has it. */
const polar = (d: 1 | -1, turn: number, long: number, t: number): At => {
  // Arms of the kit are a little shorter than today's where they reach away from the body
  const far = long * PER_UNIT * (turn > 0 ? 0.88 : 1);
  return [d * (20.7 - Math.abs(t) * 3) + d * Math.sin(turn) * far, -48 + Math.cos(turn) * far];
};

function placeArm(d: 1 | -1, f: Figure, stance: Stance): Placed {
  const { view, swing, breath, beat: round, calm, held, holds, dismay } = stance;
  // What they were given is in the hand they hold things with; their own is still in the other one
  const own = f.lantern ? null : f.snack && f.slice ? 'slice' : f.snack || f.slice ? f.wear?.hand ?? null : null;
  const { t, s, back } = view;
  const shoulder = shoulderOf(d, view, breath);
  const thumb: Placed['thumb'] = back ? 0 : (-d as 1 | -1);
  const lead = (back ? -t : t) * d > 0;
  /** Beside the body it is behind it on the far side, and what is done in front is hidden by a back. */
  const beside: Depth = s > 0.55 && lead ? 'rear' : 'front';
  const before: Depth = back ? 'rear' : beside;
  const mine = d === holds ? held : own;
  const empty = { side: d, thing: null, cup: [0, 0] as At, thumb };
  const [mx] = mouthOf(t);

  if (f.carry) {
    const off = f.carry.off ?? { x: 0, y: 0 };
    const hand: At = [d * (21.4 - s * 5) + t * 13 + off.x * PER_UNIT, -27 - Math.abs(swing) * 0.6 + off.y * PER_UNIT];
    return { ...empty, arm: armTo(shoulder, hand, d), depth: back ? 'rear' : 'front' };
  }
  if (f.cheer === 'both' || (f.cheer === 'left' && d < 0) || (f.cheer === 'right' && d > 0)) {
    const sway = calm ? 0 : Math.sin(round) * 4.4;
    const hand: At = [d * 35 + sway, -79 + Math.abs(sway) * 0.2];
    return { ...empty, arm: armTo(shoulder, hand, d), depth: 'high', thing: f.cheer === 'both' ? mine : null, cup: [hand[0], hand[1] - 3], thumb: 0 };
  }
  if (f.reach && f.reach.side === d) {
    const { turn, long, holds: away } = f.reach;
    const hand = polar(d, turn, long, t);
    const thing: Held | null = away === undefined ? mine : away;
    if (thing && turn < 0 && !back) {
      // On its way across the body it goes to the mouth: the rim just covers it
      const k = ease(-turn, 0.3, 1.8);
      const cup: At = [lerp(hand[0], mx * BODY.head + d * 2.4, k), lerp(hand[1], -53.6, k)];
      return { ...empty, arm: armTo(shoulder, [cup[0] + d * 5.4, cup[1] + 1.4], d), depth: 'face', thing, cup };
    }
    return { ...empty, arm: armTo(shoulder, hand, d), depth: 'face', thing, cup: [hand[0] - (thing === 'mug' ? d * 4.6 : 0), hand[1]] };
  }
  const { wave = 0 } = f;
  // Never with the lantern
  const waveArm = f.lantern ? holds : f.waveArm ?? 1;
  if (wave > 0 && d === waveArm) {
    const hand = polar(d, waveTurn(wave), lerp(4.6, 6.2, ease(wave, 0, 0.2) * ease(1 - wave, 0, 0.2)), t);
    return { ...empty, arm: armTo(shoulder, hand, d), depth: 'high', thing: mine, cup: [hand[0], hand[1] - 2], thumb: 0, swish: Math.min(1, Math.sin(wave * Math.PI) * 1.8) };
  }
  if (f.gesture) {
    const beat = calm ? 0 : Math.abs(Math.sin(round + (d > 0 ? 0 : 0.5)));
    const at: Record<Gesture, At> = {
      prays: [d * 2.7 + t * 8, -44.6], hides: [d * 9 + mx * 0.84, -69], bangs: [d * 16 + t * 6, -37 - beat * 14], shrugs: [d * 37 + t * 3, -49],
      pounds: [d * 33 + t * 3, -66 - (calm ? 0 : Math.sin(round) * d * 6)],
    };
    return { ...empty, arm: armTo(shoulder, at[f.gesture], d), depth: back ? 'rear' : f.gesture === 'hides' ? 'face' : 'front', thumb: f.gesture === 'shrugs' ? d : f.gesture === 'prays' ? 0 : thumb, ...(f.gesture === 'prays' && { palm: Math.PI - d * 0.12 }) };
  }
  if (f.working) {
    const jitter = calm ? 0 : Math.sin(round + d * 2) * 1.8;
    // From behind only the elbows are seen: the hands are at work on the other side
    if (back) return { ...empty, arm: armOf(shoulder, [shoulder[0] + d * (3.6 - s * 2) + t * 4, -42.4 + jitter * 0.4], [shoulder[0] - d * 3 + t * 13, -45.6 + jitter]), depth: lead ? 'front' : 'rear' };
    const hand: At = [d * (10.5 - s * 4) + t * 21, -42.5 + jitter];
    return { ...empty, arm: armTo(shoulder, hand, d), depth: before };
  }
  if (f.lantern && d !== holds) {
    const { arm, cup } = holding(d, stance, 'lantern');
    return { ...empty, arm, cup, depth: before, thing: 'lantern' };
  }
  if (mine) {
    if (mine === 'slice' && !back) {
      // Up to the mouth, a bite, and down again
      const bite = calm ? 0 : Math.max(0, Math.sin(round));
      const low = holding(d, stance, mine);
      const cup: At = [lerp(low.cup[0], mx * 0.84 + d * 7.6, bite), lerp(low.cup[1], -57, bite)];
      return { ...empty, arm: armTo(shoulder, [cup[0] + d * 5, cup[1] - 2], d), depth: bite > 0.1 ? 'face' : before, thing: mine, cup };
    }
    const { arm, cup } = holding(d, stance, mine);
    return { ...empty, arm, cup, depth: before, thing: mine };
  }
  // On the thighs, on the knees, or beside them on the edge
  const side = back || !f.sitting || f.sitting === 'back' ? hanging(d, stance)
    : f.sitting === 'front' ? armTo(shoulder, [d * lerp(12.4, 6, s) + t * 15, -32.4], d)
      : f.sitting === 'floor' ? armTo(shoulder, [lerp(d * 21 + t * 6, t * (lead ? 20 : 15), clamp01((s - 0.45) / 0.35)), lerp(-30.6, -41, clamp01((s - 0.45) / 0.35))], d)
        : armTo(shoulder, [d * lerp(23.6, 10, s) - t * 3, -25.6], d);
  // Arms around oneself against the cold
  const rest = stance.cold > 0.05 && !back ? blendArms(side, armTo(shoulder, [d * 5 + t * 5, -41 - (d > 0 ? 2.4 : 0)], d), stance.cold * 0.95) : side;
  // Somebody who was caught scratches the back of their head, if that hand is free and they are not on their way
  const scratch = dismay * (1 - clamp01(stance.gait * 2.5));
  if (scratch > 0.02 && !back && (held ? d !== holds : d < 0)) {
    const k = ease(scratch, 0, 0.7);
    const up = armOf(shoulder, [shoulder[0] + d * 12.6, -60], [shoulder[0] + d * 6, -76]);
    return { ...empty, arm: blendArms(rest, up, k), depth: k > 0.45 ? 'high' : beside, thumb: 0 };
  }
  return { ...empty, arm: rest, depth: beside };
}

const averts = ({ gesture, facing = AHEAD }: Figure, { tiny }: Pen): boolean => tiny && gesture === 'hides' && facing.y >= -0.45;
/** One hand held out against it, the other one before the face. */
function averting(d: 1 | -1, f: Figure, stance: Stance): Placed {
  const shoulder = shoulderOf(d, stance.view, stance.breath);
  const arm = armTo(shoulder, d > 0 ? [39, -62] : [-23, -62], d);
  return { ...placeArm(d, f, stance), arm, depth: d > 0 ? 'front' : 'face', ...(d > 0 && { palm: Math.PI }) };
}

function drawPlaced(pen: Pen, f: Figure, stance: Stance, placed: Placed, cast: Cast | null): void {
  const { arm, side, thing, cup, thumb, depth } = placed;
  const { s } = stance.view;
  const skin = chilled((f.features ?? PLAIN).skin, stance.cold);
  const lamp: Side = s > 0.55 && depth !== 'high' ? 'both' : side > 0 ? 'warm' : 'cool';
  if (cast && !stance.view.back) cast(armShadow(arm));
  // A hand before the face is a hand and not a part of it
  if (depth === 'face' && f.gesture === 'hides' && !thing) fill(pen, ell(arm.hand[0] - 0.9, arm.hand[1] + 1.3, 6, 7), tone(skin, -0.3), 0.6);
  drawArm(pen, arm, { color: f.coat ? RAINCOAT : f.hoodie, skin, side: lamp, thumb, full: thing !== null, cold: stance.cold * (thing ? 0 : 1), ...(placed.palm !== undefined && { palm: placed.palm }), dusk: f.coat ?? false });
  if (thing) drawHeld(pen, thing, cup, { side, skin, accent: f.hoodie, time: null, ...(f.snack && { can: f.snack }), ahead: depth === 'rear' && !stance.view.back ? s : 0, sway: thing === 'lantern' ? (stance.calm ? 0 : Math.sin(stance.beat) * 0.4 - stance.swing * 0.5) : 0 });
}

/** The air a waving hand stirs. */
function drawSwish(pen: Pen, { arm, swish = 0 }: Placed): void {
  const a = Math.atan2(arm.hand[1] - arm.shoulder[1], arm.hand[0] - arm.shoulder[0]);
  for (const far of [11, 18]) {
    const path = new Path2D();
    path.arc(arm.shoulder[0], arm.shoulder[1], Math.hypot(arm.hand[0] - arm.shoulder[0], arm.hand[1] - arm.shoulder[1]) + far, a - 0.24, a + 0.24);
    line(pen, path, '#ffffff', 2.4, 0.75 * swish);
  }
}

/** How far a thing reaches from the hand around it, outwards, upwards and downwards. */
const EXTENT: Readonly<Record<Held, readonly [out: number, up: number, down: number]>> = {
  mug: [10, 10, 9], flask: [9, 22, 13], tea: [13, 13, 13], cactus: [13, 27, 11], torch: [50, 25, 15], can: [9, 12, 12], slice: [14, 14, 14], lantern: [43, 24, 54],
};
/** What the arms of a figure need, and the hands around the things in them; `top` is what the body itself needs. */
function extentOf(arms: readonly Placed[], stance: Stance, base: Extent, up: number): Extent {
  let { left, top, right, bottom } = base;
  for (const { arm, thing, cup, side } of arms) {
    for (const [x, y] of [arm.shoulder, arm.elbow, arm.wrist, arm.hand]) {
      left = Math.min(left, x - 9);
      right = Math.max(right, x + 9);
      top = Math.min(top, y - 9);
      bottom = Math.max(bottom, y + 9);
    }
    if (!thing) continue;
    const [out, up, down] = EXTENT[thing];
    left = Math.min(left, cup[0] - (side < 0 ? out : Math.min(out, 38)));
    right = Math.max(right, cup[0] + (side > 0 ? out : Math.min(out, 38)));
    top = Math.min(top, cup[1] - up);
    bottom = Math.max(bottom, cup[1] + down);
  }
  // Leaning moves what is high up sideways, and what is far out up and down
  const tilt = Math.abs(stance.lean);
  return { left: left - tilt * -top, right: right + tilt * -top, top: top - tilt * 40 + Math.min(0, up) - 1, bottom: bottom + tilt * 40 + Math.max(0, up) };
}

const expressionOf = ({ yawn = 0, talk = 0 }: Figure, { mood, tired, cold, blink }: Stance): Expression => ({ mood, tired, cold, talk, yawn, blink });

/** Taller than this many pixels of the page a figure is alone, and looked at: it is drawn anew in every frame. */
export const LIVE_FROM = 200;

const seatedLow = (sitting: Sitting | undefined): boolean => sitting === 'floor' || sitting === 'sill';

/** A person, wherever and however they are. */
export function drawFigure(ctx: Ctx, figure: Figure): void {
  const { at, hop = 0 } = figure;
  // With a pal beside them, a hat, a hop and arms in the air
  asOne(ctx, [at.x - 16, at.y - 28 - hop, at.x + 16, at.y + 5], (c) => {
    const pen = penFor(c, PER_UNIT, figure);
    c.save();
    c.translate(at.x, at.y);
    c.scale(1 / PER_UNIT, 1 / PER_UNIT);
    const kept = pen.tall < LIVE_FROM ? layers(c, 1) : null;
    const grain = kept ? (pen.plain ? COARSE : FINE) : null;
    const put = kept ?? drawnAnew(c, pen.px);
    if (figure.nap) drawNap(pen, figure, figure.nap.plaid, put, grain);
    else drawWhole(pen, grain ? settled(figure, grain) : figure, stanceOf(grain ? settled(figure, grain) : figure, grain), put, grain);
    c.restore();
  });
}
/** Lays a layer down by drawing it. */
const drawnAnew = (c: Ctx, px: number): Put => (_key, x, y, _extent, paint) => {
  c.save();
  c.translate(x, y);
  paint(c, px);
  c.restore();
};

/** The two ways to draw a small thing: they are part of its key, since a size alone does not say which screen it is for. */
const manner = ({ plain, tiny }: Pen): string => (plain ? (tiny ? 'tiny' : 'plain') : 'full');

function putCompany(pen: Pen, put: Put, kind: PartOf<'pal'>, heading: 1 | -1, x: number, y: number, moment: PalMoment): void {
  put(() => `pal|${manner(pen)}|${kind}|${heading}|${Object.values(moment).join('|')}`, x, y, () => reachOf(kind), (c, px) => drawCompanion({ ...pen, c, px }, kind, heading, moment));
}

/**
 * A figure in layers, from the ground up: its shadow, the body with whatever its hands hold, the head, and what comes
 * before the face. Each of them is a picture of its own, so that a blink does not need another body, nor a step another
 * head. Whatever a layer looks at has to be in its key.
 */
function drawWhole(pen: Pen, f: Figure, stance: Stance, put: Put, grain: Grain | null): void {
  const { c, plain } = pen;
  const { view, swing, pass, gait, breath, tired, cold, time, calm, lean } = stance;
  const { t, s, back } = view;
  const { coat = false, sitting, hop = 0, wear, hoodie, extra, carry, hood = 0 } = f;
  const { skin } = f.features ?? PLAIN;
  const how = manner(pen);
  const pal = wear?.pal ?? 'none';
  const shiver = calm ? 0 : Math.sin(time * 38) * 0.9 * cold;
  const lift = stepped(clamp01(hop / 5), grain ? 1 / 6 : 0);
  // The lamp stands to the right: what somebody keeps from it lies to the left
  if (!f.afloat && sitting !== 'back') {
    const [wide, high] = sitting === 'floor' ? [36, 6.8] : sitting === 'sill' ? [23, 2.6] : [sitting ? 24 : 28.4, 6.2];
    const [rx, ry] = [wide * (1 - lift * 0.32), high * (1 - lift * 0.32)];
    put(() => `ground|${how}|${rx}|${lift}`, shiver + (sitting === 'floor' ? t * 7 : -3), 0, () => ({ left: -rx, top: -ry, right: rx, bottom: ry }), (own, px) => ground({ ...pen, c: own, px }, 0, 0, rx, ry, 0.5 - lift * 0.2));
  }
  const company = (): void => {
    if (pal === 'none' || sitting === 'back') return;
    const spot = sitting ? { x: -5.6, y: 1.6 } : palSpot({ x: t, y: view.back ? -1 : 1 });
    putCompany(pen, put, pal, !sitting && t < -0.35 ? -1 : 1, spot.x * PER_UNIT, spot.y * PER_UNIT, momentOf(pal, { stride: f.stride ?? 0, gait, time, calm }, grain !== null));
  };
  // On the ground, whatever its person jumps for
  const palBehind = !sitting && isPalBehind({ x: t, y: 0 });
  if (palBehind) company();

  let placed: readonly Placed[] | null = null;
  const arms = (): readonly Placed[] => (placed ??= averts(f, pen) ? [-1 as const, 1 as const].map((d) => averting(d, f, stance)) : [placeArm(-1, f, stance), placeArm(1, f, stance)]);
  const [x0, y0] = [shiver, -hop * PER_UNIT];
  // A raincoat is longer: it lies on the ground before a hoodie would. Behind an edge the hem is out of sight
  const seat = sitting ? SEATS[sitting] - (coat && seatedLow(sitting) ? 6 : 0) + (sitting === 'sill' && back ? 4 : 0) : 0;
  /** How far the trunk and what sits on it are lifted. */
  const up = -Math.abs(pass) * 3.4 * gait + seat;
  const onTrunk = (own: Ctx, draw: () => void): void => {
    own.save();
    own.translate(0, up);
    // A slight lean into the walk, and a bent back in the cold
    own.rotate(lean);
    draw();
    own.restore();
  };
  /** Drawn in every frame, whatever is a picture: what the caller draws, steam, and the air a hand stirs. */
  const alive = (draw: () => void): void => {
    c.save();
    c.translate(x0, y0);
    onTrunk(c, draw);
    c.restore();
  };
  const emblem = wear?.back ?? 'none';
  const scarf = scarfOf(f);
  const bare = hood > 0.3;
  /** Long hair falls over the hood that hangs down the back; from all others the nape lies in it. */
  const down = back && !coat && !bare;
  const over = f.features?.hair === 'long';

  const body = (part: 'all' | 'under' | 'over') => (own: Ctx, px: number): void => {
    const at = { ...pen, c: own, px };
    const draw = (depth: Depth, cast: Cast | null = null): void => {
      for (const arm of arms()) if (arm.depth === depth) drawPlaced(at, f, stance, arm, cast);
    };
    if (part === 'over') return onTrunk(own, () => draw('front'));
    // A raincoat falls over the knees, a hoodie ends behind them
    const seated = (): void => {
      if (sitting === 'front') drawSeatedLegs(at, view, hoodie, coat);
      else if (sitting === 'floor') drawFloorLegs(at, view, hoodie, coat);
      // Whoever is seen from behind has them on the other side of the wall
      else if (sitting === 'sill' && !back) drawSillLegs(at, view, hoodie, coat, calm ? 0 : Math.sin(stance.beat));
    };
    const first = sitting === 'front' ? coat : back;
    if (sitting && sitting !== 'back') {
      if (first) seated();
    } else if (sitting === 'back') lit(at, box(-17, -30, 34, 16, 7), '#46598a', limb(34));
    else drawLegs(at, view, { hoodie, coat, swing, gait, pass });
    onTrunk(own, () => {
      draw('high');
      draw('rear');
      const cast = coat ? drawCoat(at, view, { emblem, breath, color: RAINCOAT, cold }) : drawTrunk(at, view, { hoodie, emblem, breath, bare });
      if (f.bib) {
        own.save();
        own.scale(PER_UNIT, PER_UNIT);
        f.bib.paint(own, t, back);
        own.restore();
      }
      if (extra?.kind === 'note' && !back) drawNote(at, view, breath);
      if (coat) drawScarf(at, view, hoodie, breath - cold * 1.4, true);
      else if (scarf) drawScarf(at, view, scarf, breath);
      if (sitting && !first) {
        own.save();
        own.translate(0, -seat);
        seated();
        own.restore();
      }
      if (part === 'all') draw('front', cast);
      if (down && over) drawHoodDown(at, view, hoodie, breath);
    });
  };
  /** What arms look at, and with them every layer that has some. */
  const arming = (): string => {
    const { reach, wave = 0, waveArm = 1 } = f;
    return [
      how, t, back, coat, sitting, gait, f.stride ?? 0, breath, tired, cold, stance.holds, stance.held, stance.dismay, stance.mood === 'pleased', stance.beat, hoodie, skin,
      f.cheer, f.gesture, f.working, f.lantern, f.snack, f.slice, wear?.hand, calm, wave && `${wave}/${waveArm}`,
      reach && `${reach.side}/${reach.turn}/${reach.long}/${reach.holds}`, carry && `${carry.off?.x}/${carry.off?.y}`,
    ].join('|');
  };
  const putBody = (part: 'all' | 'under' | 'over'): void => put(
    () => `body|${part}|${arming()}|${emblem}|${bare}|${over}|${extra?.kind === 'note'}|${scarf}|${f.bib?.key}`, x0, y0,
    () => extentOf(arms(), stance, { left: sitting ? -45 : -28, top: -65, right: sitting ? 45 : 28, bottom: sitting === 'sill' ? 22 : 4 }, up), body(part),
  );
  const things = (): void => alive(() => {
    const { paint, off = { x: 0, y: 0 } } = carry!;
    c.translate(t * 13, -17 - Math.abs(swing) * 0.6);
    c.scale(PER_UNIT, PER_UNIT);
    c.translate(off.x, off.y);
    c.rotate(swing * 0.07);
    paint(c);
  });
  if (!carry) putBody('all');
  else if (back) {
    things();
    putBody('all');
  } else {
    putBody('under');
    things();
    putBody('over');
  }
  const steaming = !plain && !carry && (stance.held === 'mug' || stance.held === 'tea' || f.reach?.holds === 'mug' || f.reach?.holds === 'tea');
  const steam = (face: boolean): void => {
    if (!steaming) return;
    const cup = arms().find(({ thing, depth }) => (thing === 'mug' || thing === 'tea') && (depth === 'face') === face);
    if (cup && !(back && cup.depth === 'rear')) alive(() => drawSteam(pen, cup.cup[0], cup.cup[1] - (cup.thing === 'mug' ? 9 : 13.5), calm ? 0 : time));
  };
  steam(false);
  if (f.wave && !calm) for (const arm of arms()) if ((arm.swish ?? 0) > 0.05) alive(() => drawSwish(pen, arm));

  // Two hands over the eyes are four pixels of skin on skin when somebody is that small: they turn their head away instead
  const averted = averts(f, pen);
  const expression = averted ? { ...expressionOf(f, stance), mood: 'asleep' as const } : expressionOf(f, stance);
  const pose = {
    t: averted ? -1 : t, back, expression, flick: stance.flick,
    tilt: averted ? -0.2 : stance.mood === 'caught' ? 0.07 * Math.min(1, stance.dismay) : stance.mood === 'pleased' ? -0.05 : tired * 0.05 + t * 0.02,
    hood: coat ? { color: RAINCOAT, up: 1, hats: true } : hood ? { color: hoodie, up: hood, hats: false } : null,
    sweat: back ? 0 : stance.mood === 'caught' ? clamp01(stance.dismay * 1.4) : 0,
  };
  const [hx, hy] = [t * 2.6, BODY.headY - breath + tired * 2.4 + cold * 4];
  putHead(pen, put, headLook(f, coat, cold), pose, lean, x0 + hx * Math.cos(lean) - hy * Math.sin(lean), y0 + up + hx * Math.sin(lean) + hy * Math.cos(lean));

  // Long hair hangs down as far as the hand that holds something before the chest
  const under = over && !back && s < 0.5;
  const raised = f.reach || f.gesture || f.slice || under ? arms().filter(({ depth, thing }) => depth === 'face' || (under && depth === 'front' && thing)) : [];
  if ((down && !over) || raised.length) {
    put(() => `before|${raised.length ? arming() : `${how}|${t}|${breath}|${lean}|${up}|${hoodie}`}|${down && !over}`, x0, y0, () => extentOf(raised, stance, { left: -20, top: -64, right: 20, bottom: -40 }, up), (own, px) => onTrunk(own, () => {
      const at = { ...pen, c: own, px };
      if (down && !over) drawHoodDown(at, view, hoodie, breath);
      for (const arm of raised) drawPlaced(at, f, stance, arm, null);
    }));
    steam(true);
  }
  if (!palBehind) company();
  c.save();
  c.translate(x0, y0);
  if (tired > 0.6 && !calm) drawZs(pen, time, 2);
  if (cold > 0.35 && !calm && !back) drawBreath(pen, time, cold, s > 0.45 ? Math.sign(t) : 0.9);
  c.restore();
}

/** A head with its hair, from its middle, and one with a hat that stands up from it, wide ears or a drop beside it. */
const HEAD: Extent = { left: -36, top: -47, right: 36, bottom: 34 };
const HATTED: Extent = { left: -44, top: -66, right: 44, bottom: 40 };
const roomFor = ({ hat, extra }: HeadLook, { hood, sweat }: HeadPose): Extent => (hood || sweat || extra || !(hat === 'bare' || hat === 'headphones' || hat === 'beanie' || hat === 'cap') ? HATTED : HEAD);

function putHead(pen: Pen, put: Put, look: HeadLook, pose: HeadPose, lean: number, x: number, y: number): void {
  const { expression: e, hood } = pose;
  put(
    () => [
      'head', manner(pen), pose.t, pose.back, lean, pose.tilt, pose.flick, pose.sweat, e.mood, e.tired, e.cold, e.talk, e.yawn, e.blink, hood && `${hood.color}/${hood.up}/${hood.hats}`,
      look.hair, look.hairColor, look.skin, look.beard, look.hoodie, look.hat, look.face, look.extra && `${look.extra.kind}/${look.extra.color}`,
    ].join('|'), x, y, () => roomFor(look, pose),
    (c, px) => {
      c.save();
      c.rotate(lean);
      c.scale(BODY.head, BODY.head);
      drawHead({ ...pen, c, px: px * BODY.head }, look, pose);
      c.restore();
    },
  );
}

/** What hangs over somebody who is about to fall asleep, or has. */
function drawZs({ c }: Pen, time: number, many: number, low = 0): void {
  const alpha = c.globalAlpha;
  for (let i = 0; i < many; i++) {
    const t = (time * 0.5 + i / many) % 1;
    fade(c, Math.sin(t * Math.PI) * 0.9);
    label(c, 'z', 30 + t * 17, -98 + low - t * 29, 13.8 + t * 8, '#dfe7ff');
  }
  c.globalAlpha = alpha;
}

/** Breath in the cold. */
function drawBreath(pen: Pen, time: number, cold: number, dir: number): void {
  const t = (time * 0.55) % 1;
  fill(pen, ell(dir * (25 + t * 23), -58 - t * 9, 4 + t * 8.6, 2.9 + t * 6.3), '#ebf3ff', (1 - t) * 0.5 * cold);
}

/** Connection lost: asleep on a cushion, wrapped in a blanket, the cup still upright. */
function drawNap(pen: Pen, f: Figure, plaid: string, put: Put, grain: Grain | null): void {
  const { time = 0, calm = false, wear } = f;
  const breath = calm ? 0 : stepped(Math.sin(time * 1.4) * 0.9, grain ? 0.3 : 0);
  const look = headLook(f);
  put(
    () => ['nap', manner(pen), breath, plaid, look.hair, look.hairColor, look.skin, look.beard, look.hoodie, look.hat, look.face, look.extra && `${look.extra.kind}/${look.extra.color}`, scarfOf(f)].join('|'), 0, 0,
    () => ({ left: -46, top: -108, right: 46, bottom: 14 }), (c, px) => drawSleeper({ ...pen, c, px }, f, look, plaid, breath),
  );
  drawSteam({ ...pen, plain: false }, 0, -33.4, calm ? 0 : time);
  if (wear?.pal && wear.pal !== 'none') putCompany(pen, put, wear.pal, 1, -45, 3, momentOf(wear.pal, { stride: 0, gait: 0, time, calm, naps: true }, grain !== null));
  drawZs(pen, calm ? 0.6 : time * 0.64, 3, 22);
}

function drawSleeper(pen: Pen, f: Figure, look: HeadLook, plaid: string, breath: number): void {
  const { c, plain } = pen;
  const { hoodie, features = PLAIN } = f;
  const scarf = scarfOf(f);
  const view: View = { t: 0.12, s: 0.12, back: false };
  ground(pen, 0, 1, 40, 10.4, 0.45);
  lit(pen, ell(0, -4, 34, 9.8), '#5a4b86', lamps(66));
  lit(pen, ell(0, -7, 31.6, 8), '#7462a8', lamps(60));
  c.save();
  c.translate(0, 17.6);
  c.rotate(0.03);
  drawTrunk(pen, view, { hoodie, emblem: 'none', breath, bare: false });
  if (scarf) drawScarf(pen, view, scarf, breath);
  for (const d of [-1, 1] as const) drawArm(pen, armTo(shoulderOf(d, view, breath), [d * 6, -40], d), { color: hoodie, skin: features.skin, side: d > 0 ? 'warm' : 'cool', thumb: 0, full: true });
  c.save();
  c.translate(1.4, BODY.headY - breath * 0.7 + 2.6);
  c.scale(BODY.head, BODY.head);
  drawHead({ ...pen, px: pen.px * BODY.head }, look, { t: 0.12, back: false, expression: { ...CALM_FACE, mood: 'asleep' }, tilt: 0.12, flick: 0, hood: null, sweat: 0 });
  c.restore();
  c.restore();
  // The blanket over the lap
  const blanket = once(`M -24 -25 Q 0 ${-31 - breath} 24 -25 Q 37 -10 32.6 -3.4 Q 0 5 -32.6 -3.4 Q -37 -10 -24 -25 Z`);
  fill(pen, blanket, tone(plaid, -0.26));
  within(pen, blanket, () => {
    for (const x of [-24, -8, 8, 24]) line(pen, once(`M ${x * 0.8} -32 Q ${x} -14 ${x * 1.2} 4`), '#ffffff', plain ? 4.4 : 3.6, 0.17);
    for (const y of [-19.6, -8.4]) line(pen, once(`M -40 ${y + 3} Q 0 ${y - 1} 40 ${y + 3}`), '#ffffff', plain ? 4.4 : 3.6, 0.17);
  });
  light(pen, [blanket], { ...lamps(48), shade: 0 });
  // The cup, with both hands around it
  drawHeld(pen, 'mug', [0, -24.4], { side: 1, skin: features.skin, accent: hoodie, time: null, lying: true });
  for (const d of [-1, 1]) lit(pen, box(d * 7 - 4, -28.4, 8, 8.4, 3.6), features.skin, lamps(8, d > 0 ? 'warm' : 'cool'));
}

/** What somebody looks like in a small round or square frame: the head on its shoulders, all of it within `r` of the origin. */
export interface Bust extends Dress {
  readonly mood?: Mood;
  readonly energy?: number;
  readonly talk?: number;
  readonly time?: number;
  readonly facing?: Point;
  readonly hood?: number;
  readonly detail?: 'full' | 'plain';
  readonly ratio?: number;
}

/** In units of the head: how much of it is in the frame, and where its middle is. */
const FRAME = { k: 1.38 / 50, y: 6.6 } as const;

/** A face, for a dart, a list or a card. The caller clips it to its frame. */
export function drawBust(ctx: Ctx, bust: Bust, r: number): void {
  // The hoodie goes on below the frame, for whoever does not clip it
  asOne(ctx, [-r * 1.2, -r * 1.3, r * 1.2, r * 2], (c) => {
    const { hoodie, mood = 'idle', talk = 0, energy = 1, time, facing = AHEAD, hood = 0 } = bust;
    const k = r * FRAME.k;
    const { a, b } = c.getTransform();
    const px = Math.hypot(a, b) * k;
    // Against the size of the whole person that this head would belong to
    const tall = (px * 100) / 0.84 / (bust.ratio ?? screenRatio());
    const pen: Pen = { c, px, plain: bust.detail ? bust.detail === 'plain' : tall < SWITCH, tiny: tall < TINY };
    c.save();
    c.scale(k, k);
    const kept = tall < LIVE_FROM ? layers(c, 1) : null;
    const grain = kept ? (pen.plain ? COARSE : FINE) : null;
    const t = stepped(Math.max(-1, Math.min(1, facing.x)), grain?.turn ?? 0);
    const look = headLook(bust);
    const scarf = scarfOf(bust);
    const pose: HeadPose = {
      t, back: false, tilt: 0, flick: 0, hood: hood ? { color: hoodie, up: stepped(hood, grain ? 0.05 : 0), hats: false } : null, sweat: mood === 'caught' ? 1 : 0,
      expression: { ...CALM_FACE, mood, talk: stepped(talk, grain ? 0.25 : 0), tired: stepped(clamp01((0.4 - energy) / 0.3), grain ? 0.1 : 0), blink: time !== undefined && time % 3.7 < 0.13 },
    };
    const { expression: e } = pose;
    (kept ?? drawnAnew(c, px))(
      () => [
        'bust', manner(pen), t, pose.hood?.up, e.mood, e.talk, e.tired, e.blink, look.hair, look.hairColor, look.skin, look.beard, look.hoodie, look.hat, look.face, look.extra && `${look.extra.kind}/${look.extra.color}`, scarf,
      ].join('|'), 0, 0, () => ({ left: -48, top: -66, right: 48, bottom: 78 }),
      (own, size) => {
        const at: Pen = { ...pen, c: own, px: size };
        own.save();
        own.translate(0, FRAME.y);
        // Shoulders and collar, in the measures of the head
        own.save();
        own.translate(-t * 3, 0);
        own.scale(1 / BODY.head, 1 / BODY.head);
        own.translate(0, -BODY.headY);
        const view: View = { t, s: Math.abs(t), back: false };
        drawTrunk(at, view, { hoodie, emblem: 'none', breath: 0, bare: hood > 0.3 });
        if (scarf) drawScarf(at, view, scarf, 0);
        own.restore();
        drawHead(at, look, pose);
        own.restore();
      },
    );
    c.restore();
  });
}

/** Where things are on a figure, in the units of the game, from its feet: for whatever is drawn over it. */
export function marksOf({ facing = AHEAD, sitting }: Pick<Figure, 'facing' | 'sitting'>): { readonly head: Point; readonly mouth: Point; readonly eyes: Point; readonly crown: Point; readonly chest: Point } {
  const t = Math.max(-1, Math.min(1, facing.x));
  const up = sitting ? -SEATS[sitting] : 0;
  const [mx, my] = mouthOf(t);
  const on = (x: number, y: number): Point => ({ x: (t * 2.6 + x * BODY.head) / PER_UNIT, y: (BODY.headY + y * BODY.head - up) / PER_UNIT });
  return { head: on(0, 0), mouth: on(mx, my), eyes: on(mx, 7), crown: on(0, -28), chest: { x: (t * 7) / PER_UNIT, y: (-44 - up) / PER_UNIT } };
}

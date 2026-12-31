import { GUIDE } from '../../content/team-guide';
import type { Point } from '../../engine';
import { box, disc, fade, noise, type Ctx } from '../scene/paint';
import type { Wish } from './tags';
import { SANS, fit, write } from './text';

/** Those who only watch: every one of them has feathers of its own. */
export interface Plumage {
  readonly feather: string;
  readonly dark: string;
  readonly chest: string;
  readonly face: string;
  readonly eye: string;
}
export const PLUMAGE = [
  { feather: '#9a7a5a', dark: '#5f4634', chest: '#d9bd94', face: '#f1e2c6', eye: '#ffc24a' },
  { feather: '#8f9bb0', dark: '#535f78', chest: '#d5dce8', face: '#f3f6fb', eye: '#ffd860' },
  { feather: '#f0ebe0', dark: '#a9a294', chest: '#ffffff', face: '#ffffff', eye: '#ffb23c' },
  { feather: '#b5694a', dark: '#6e3a2a', chest: '#f0c39b', face: '#fbe6c8', eye: '#c6e06a' },
  { feather: '#5b6484', dark: '#30374f', chest: '#9aa6c6', face: '#dfe5f4', eye: '#7fe0ff' },
  { feather: '#7d8a5a', dark: '#46502f', chest: '#cdd3a4', face: '#eef0d6', eye: '#ff9f5a' },
] as const satisfies readonly Plumage[];
const RIM = '#d8c8a8';
const BEAK = '#e8a23a';

export interface OwlPose {
  /** -1 far to the left .. 1 far to the right: the body stays where it is, which is what makes it an owl. */
  readonly turn: number;
  /** 0 asleep .. 1 wide open; more when it has heard something. */
  readonly awake: number;
  /** 0 folded .. 1 spread: on its way. */
  readonly wings: number;
}

/** Feet at the origin, about eight and a half tall. */
export function drawOwl(ctx: Ctx, { feather, dark, chest, face, eye }: Plumage, { turn, awake, wings }: OwlPose): void {
  disc(ctx, 0, 0.1, 2.6, 0.5, 'rgba(4, 6, 14, 0.45)');
  if (wings > 0.02) for (const d of [-1, 1]) {
    ctx.save();
    ctx.translate(d * 1.8, -4.2);
    ctx.rotate(d * (-0.5 - wings * 0.7));
    disc(ctx, d * 3.2 * wings, 0, 3.6 * wings + 0.6, 1.5, dark);
    disc(ctx, d * 3 * wings, -0.2, 3 * wings + 0.4, 1.05, feather);
    ctx.restore();
  }
  // A rim of light, or a brown bird is lost in front of the night
  disc(ctx, 0, -2.9, 2.95, 3.3, RIM);
  disc(ctx, 0, -2.8, 2.7, 3.05, feather);
  disc(ctx, turn * 0.3, -2.4, 1.7, 2.3, chest);
  for (const [x, y] of [[-0.6, -3], [0.5, -3], [0, -2.2], [-0.7, -1.4], [0.6, -1.4]] as const) box(ctx, x - 0.25 + turn * 0.3, y, 0.5, 0.42, 0.2, dark);
  for (const d of [-1, 1]) {
    if (wings <= 0.4) {
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.ellipse(d * 2.35, -2.7, 0.85, 2.2, d * -0.12, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const x of [-0.35, 0.2]) box(ctx, d * 0.9 + x, -0.35, 0.3, 0.7, 0.15, BEAK);
  }
  ctx.save();
  ctx.translate(turn * 0.35, -6.1);
  for (const d of [-1, 1]) {
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(d * 0.9, -1.4);
    ctx.lineTo(d * 2.5, -3.1);
    ctx.lineTo(d * 2.35, -0.3);
    ctx.fill();
  }
  disc(ctx, 0, 0, 2.75, 2.2, RIM);
  disc(ctx, 0, 0, 2.55, 2, feather);
  // The face slides around the head
  const gap = 1.12 - Math.abs(turn) * 0.25;
  const wide = Math.min(1.18, awake);
  for (const d of [-1, 1]) {
    const x = turn * 1.15 + d * gap;
    disc(ctx, x, 0.1, 1.15, 1.25, face);
    if (awake > 0.3) {
      disc(ctx, x + turn * 0.12, 0.1, 0.78 * Math.max(1, wide), 0.82 * wide, eye);
      disc(ctx, x + turn * 0.34, 0.1, 0.4, 0.46 * wide, '#1a1420');
      disc(ctx, x + turn * 0.34 + 0.14, -0.08, 0.12, 0.13, '#ffffff');
    } else box(ctx, x - 0.6, 0.2, 1.2, 0.25, 0.1, dark);
  }
  ctx.fillStyle = BEAK;
  ctx.beginPath();
  ctx.moveTo(turn * 1.35 - 0.35, 0.5);
  ctx.lineTo(turn * 1.35 + 0.35, 0.5);
  ctx.lineTo(turn * 1.5, 1.35);
  ctx.fill();
  ctx.restore();
}

export const plumageOf = (id: number): Plumage => PLUMAGE[id % PLUMAGE.length]!;

export interface SpectatorOwl {
  readonly id: string;
  readonly name: string;
  /** Tells two of the same name apart. */
  readonly key?: number;
  readonly plumage: Plumage;
  /** Its shadow on the floor, or what it sits on. */
  readonly at: Point;
  /** How far above that it is. */
  readonly lift?: number;
  readonly pose?: Partial<OwlPose>;
  /** Seconds since it hooted; no bubble when missing. */
  readonly hoot?: number;
  /** The viewer's own. */
  readonly own?: boolean;
}

export const SITTING: OwlPose = { turn: 0, awake: 1, wings: 0 };

/** Where its head goes when nothing is going on: a while here, a while there, and quickly in between. */
export function glance(seed: number, time: number, calm: boolean): Pick<OwlPose, 'turn' | 'awake'> {
  if (calm) return { turn: ((seed % 3) - 1) * 0.5, awake: 1 };
  const beat = time / 2.6 + (seed % 7) * 0.37;
  const at = (n: number): number => noise(n, seed % 101) * 1.7 - 0.85;
  const share = Math.min(1, (beat % 1) / 0.11);
  const turned = share * share * (3 - 2 * share);
  return { turn: at(Math.floor(beat) - 1) + (at(Math.floor(beat)) - at(Math.floor(beat) - 1)) * turned, awake: (beat * 2.6) % 4.3 < 0.14 ? 0 : 1 };
}

const TALL = 9.4;

/** An owl among the players: `scale` as for them. */
export function drawSpectatorOwl(ctx: Ctx, owl: SpectatorOwl, scale = 1): void {
  const { at, lift = 0 } = owl;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(scale, scale);
  if (lift > 0.3) disc(ctx, 0, 0, 2.6 - Math.min(1.2, lift * 0.08), 0.8, 'rgba(4, 6, 14, 0.35)');
  if (owl.own) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.ellipse(0, 0, 4.4, 1.6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.translate(0, -lift);
  drawOwl(ctx, owl.plumage, { ...SITTING, ...owl.pose });
  ctx.restore();
}

/** A name over somebody's head, ready to be moved out of the way of others. */
export interface Tag {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const tagFont = (size: number) => `700 ${size}px ${SANS}`;

/** The name of an owl, for the layout of all of them. Owls are real people: theirs is there like any other. */
export function owlWish(ctx: Ctx, owl: SpectatorOwl, letters: number, scale = 1): Wish {
  const size = letters * 0.95;
  const { x } = owl.at;
  const y = owl.at.y - (owl.lift ?? 0) * scale;
  return {
    id: String(owl.key ?? `owl:${owl.id}`), y: owl.at.y, first: owl.own ? 2 : 0, over: y - TALL * scale, w: fit(ctx, owl.name, tagFont(size), size * 7).width + size * 2.3, h: size * 1.4,
    head: { x: x - 2.8 * scale, y: y - (TALL - 0.6) * scale, w: 5.6 * scale, h: 5 * scale },
  };
}

/** Name of an owl, with its eyes in front of it: a spectator, not a player. */
export function drawOwlTag(ctx: Ctx, owl: SpectatorOwl, { x, y, w, h }: Tag): void {
  const size = h / 1.4;
  box(ctx, x, y, w, h, h / 2, owl.own ? '#ffffff' : 'rgba(12, 17, 28, 0.78)');
  eyes(ctx, x + size * 1.05, y + h / 2, size * 0.36, owl.plumage);
  write(ctx, owl.name, x + size * 1.9, y + h * 0.53, { size, fill: owl.own ? '#0c111c' : '#fbe6c8', weight: 700, maxWidth: size * 7 });
}

/** Two round eyes and nothing else: enough to know who is looking. */
export function eyes(ctx: Ctx, x: number, y: number, r: number, { feather, eye }: Plumage): void {
  for (const d of [-1, 1]) {
    disc(ctx, x + d * r * 0.95, y, r, r, feather);
    disc(ctx, x + d * r * 0.95, y, r * 0.68, r * 0.68, eye);
    disc(ctx, x + d * r * 0.95, y, r * 0.32, r * 0.32, '#1a1420');
  }
}

const HOOT_SECONDS = 1.8;

/** `y` is where the tail of the bubble ends. */
export function drawHoot(ctx: Ctx, { hoot, at }: SpectatorOwl, y: number, scale = 1): void {
  if (hoot === undefined || hoot < 0 || hoot > HOOT_SECONDS) return;
  const grow = Math.min(1, hoot / 0.14) * (1 + 0.18 * Math.max(0, 1 - Math.abs(hoot - 0.18) / 0.12));
  ctx.save();
  fade(ctx, (HOOT_SECONDS - hoot) / 0.3);
  const s = Math.max(scale, 0.85);
  ctx.translate(at.x, y - 1.8);
  ctx.scale(grow * s, grow * s);
  ctx.fillStyle = '#fff6e6';
  ctx.beginPath();
  ctx.moveTo(-1.8, -1.6);
  ctx.lineTo(0, 1.8);
  ctx.lineTo(1.8, -1.6);
  ctx.fill();
  box(ctx, -6.4, -6.6, 12.8, 5.6, 2.6, '#fff6e6');
  write(ctx, GUIDE.owl.hoot, 0, -3.7, { size: 3.3, fill: '#5f4634', align: 'center', weight: 800 });
  ctx.restore();
}

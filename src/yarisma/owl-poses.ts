import { TINT } from '../ornek-salon/data';
import { INK } from '../ornek-salon/hall';
import { box, disc, shade, type Ctx } from '../ui/scene/paint';
import { PLUMAGE } from '../ui/team-art/owl';
import { SANS, write } from '../ui/team-art/text';
import { BEAT_MS, sideOfOwl, type OwlNow } from '../word-show/owls';
import { STAGE } from './seats';

/**
 * The six owls of the studio in every pose of docs/kelime-oyunu.md §14. The same birds as those of the other games, drawn
 * here so that their heads and wings can move. The three on the left wear a scarf of the blue tower, the three on the right
 * a bow tie of the red one: two shapes, so that it is told without the colours. `word-show/owls.ts` says what each does.
 */
const RIM = '#d8c8a8';
const BEAK = '#e8a23a';
/** As long as a hop lasts, a fall behind the shelf takes, a head goes all the way round, a feather is in the air. */
const HOP = 600, DUCK = 140, RISE = 180, ROUND = 520, FEATHER = 1300, THROW = 450;
const LOUD = 1.18;
/** How far a crouching owl is let down behind its shelf, in pixels of the stage: the eyes stay over the edge. */
const CROUCH = 26;

type Paint = (typeof PLUMAGE)[number];
const clamp = (v: number): number => Math.max(0, Math.min(1, v));

function oval(ctx: Ctx, x: number, y: number, rx: number, ry: number, turn: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  ctx.fill();
}
/** A wing that is off the body: the dark of it, and feathers on top. */
function wing(ctx: Ctx, p: Paint, x: number, y: number, turn: number, long = 2.2, wide = 0.95): void {
  oval(ctx, x, y, wide + 0.18, long + 0.18, turn, RIM);
  oval(ctx, x, y, wide, long, turn, p.dark);
  oval(ctx, x + Math.sin(turn) * 0.4, y - Math.cos(turn) * 0.4, wide * 0.6, long * 0.7, turn, p.feather);
}
function body(ctx: Ctx, p: Paint, turn: number): void {
  disc(ctx, 0, -2.9, 2.95, 3.3, RIM);
  disc(ctx, 0, -2.8, 2.7, 3.05, p.feather);
  disc(ctx, turn * 0.3, -2.4, 1.7, 2.3, p.chest);
  for (const [x, y] of [[-0.6, -3], [0.5, -3], [0, -2.2], [-0.7, -1.4], [0.6, -1.4]] as const) box(ctx, x - 0.25 + turn * 0.3, y, 0.5, 0.42, 0.2, p.dark);
  for (const d of [-1, 1]) for (const x of [-0.35, 0.2]) box(ctx, d * 0.9 + x, -0.35, 0.3, 0.7, 0.15, BEAK);
}
/** `angle`: how far round the face has come, in radians; past a quarter turn it is the back of the head that is seen. */
function head(ctx: Ctx, p: Paint, angle: number, awake: number): void {
  for (const d of [-1, 1]) {
    ctx.fillStyle = p.dark;
    ctx.beginPath();
    ctx.moveTo(d * 0.9, -1.4);
    ctx.lineTo(d * 2.5, -3.1);
    ctx.lineTo(d * 2.35, -0.3);
    ctx.fill();
  }
  disc(ctx, 0, 0, 2.75, 2.2, RIM);
  disc(ctx, 0, 0, 2.55, 2, p.feather);
  const front = Math.cos(angle);
  if (front < 0.25) {
    for (const [x, y] of [[-0.8, -0.5], [0.8, -0.5], [0, 0.4]] as const) box(ctx, x - 0.35, y, 0.7, 0.4, 0.2, p.dark);
    return;
  }
  // The face slides around the head, and narrows as it goes behind
  const turn = Math.sin(angle);
  const gap = (1.12 - Math.abs(turn) * 0.25) * front;
  const wide = Math.min(1.18, awake);
  for (const d of [-1, 1]) {
    const x = turn * 1.15 + d * gap;
    disc(ctx, x, 0.1, 1.15 * front, 1.25, p.face);
    if (awake > 0.3) {
      disc(ctx, x + turn * 0.12, 0.1, 0.78 * Math.max(1, wide) * front, 0.82 * wide, p.eye);
      disc(ctx, x + turn * 0.34, 0.1, 0.4 * front, 0.46 * wide, '#1a1420');
      disc(ctx, x + turn * 0.34 + 0.14, -0.08, 0.12, 0.13, '#ffffff');
    } else box(ctx, x - 0.6, 0.25, 1.2, 0.28, 0.12, p.dark);
  }
  ctx.fillStyle = BEAK;
  ctx.beginPath();
  ctx.moveTo(turn * 1.35 - 0.35, 0.5);
  ctx.lineTo(turn * 1.35 + 0.35, 0.5);
  ctx.lineTo(turn * 1.5, 1.35);
  ctx.fill();
}
/** The scarf of the blue tower, its end hanging outward; the bow tie of the red one. */
function worn(ctx: Ctx, owl: number): void {
  const side = sideOfOwl(owl) === 'blue' ? 'up' : 'down';
  const tint = TINT[side];
  if (side === 'up') {
    const d = -1;
    box(ctx, d * 2 - 0.85, -4.1, 1.7, 3, 0.5, INK);
    box(ctx, d * 2 - 0.6, -4.1, 1.2, 2.7, 0.35, tint);
    for (const x of [-0.45, 0, 0.45]) box(ctx, d * 2 + x - 0.14, -1.45, 0.28, 0.55, 0.12, tint);
    box(ctx, -2.75, -4.45, 5.5, 1.3, 0.65, INK);
    box(ctx, -2.55, -4.28, 5.1, 0.96, 0.48, tint);
    box(ctx, -2.2, -4.2, 4.4, 0.28, 0.14, shade(tint, 0.35));
  } else {
    const flap = (d: number, more: number, fill: string): void => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(0, -3.65);
      ctx.lineTo(d * (1.9 + more), -4.6 - more);
      ctx.lineTo(d * (1.9 + more), -2.7 + more);
      ctx.closePath();
      ctx.fill();
    };
    for (const d of [-1, 1]) flap(d, 0.3, INK);
    for (const d of [-1, 1]) flap(d, 0, tint);
    box(ctx, -0.6, -4.2, 1.2, 1.1, 0.4, INK);
    box(ctx, -0.4, -4.05, 0.8, 0.8, 0.3, shade(tint, 0.3));
  }
}
function feather(ctx: Ctx, p: Paint, x: number, y: number, turn: number): void {
  oval(ctx, x, y, 0.42, 1.25, turn, p.chest);
  ctx.strokeStyle = p.dark;
  ctx.lineWidth = 0.18;
  ctx.beginPath();
  ctx.moveTo(x - Math.sin(-turn) * 1.3, y - Math.cos(turn) * 1.3);
  ctx.lineTo(x + Math.sin(-turn) * 1.3, y + Math.cos(turn) * 1.3);
  ctx.stroke();
}

export interface OwlLooks {
  /** -1 far to the left .. 1 far to the right: where the show has them look, unless the pose says otherwise. */
  readonly turn: number;
  /** Something is being opened: the eyes are wide. */
  readonly wide?: boolean;
  /** Pixels off its perch, for the chooser before the game. */
  readonly hop?: number;
}
/** Owl `owl` (0-5) with its feet at (x, y), `k` pixels to a unit of an owl. */
export function drawOwlNow(ctx: Ctx, owl: number, x: number, y: number, k: number, now: OwlNow, { turn: free, wide = false, hop = 0 }: OwlLooks): void {
  const p = PLUMAGE[owl % PLUMAGE.length]!;
  const { pose, age, moves } = now;
  const turn = now.look === 'you' ? 0 : now.look === 'next' ? 0.85 * (now.side ?? 1) : free;
  const awake = pose === 'sleep' ? 0 : now.look === 'you' || pose === 'crouch' || wide || now.leans ? LOUD : 1.05;

  // Where the whole of it is
  const jump = pose === 'hop' ? (moves ? Math.sin(Math.PI * clamp(age / HOP)) : 0.45) * 2.7 : 0;
  const down = pose === 'crouch' ? (moves ? clamp(age / DUCK) * clamp((now.lasts - age) / RISE) : 1) * CROUCH : 0;
  const tall = pose === 'clap' && now.tall ? 1.16 : 1;
  const low = now.leans ? 0.7 : 0;
  // A push to the neighbour: over and back
  const push = pose === 'tilt' && now.side && now.cause === 'clue' ? now.side * (moves ? Math.sin(Math.PI * clamp(age / now.lasts)) : 1) : 0;

  ctx.save();
  ctx.translate(x, y - hop);
  if (down > 0) {
    ctx.beginPath();
    ctx.rect(-40, -90, 80, 90 - (y - hop - STAGE.shelf.y));
    ctx.clip();
    ctx.translate(0, down);
  }
  ctx.scale(k, k);
  if (!down) disc(ctx, 0, 0.1, 2.6 - jump * 0.25, 0.5, 'rgba(4, 6, 14, 0.45)');
  ctx.translate(push * 1.1, -jump);
  ctx.rotate(push * 0.24);

  ctx.save();
  ctx.scale(1, tall * (now.leans ? 0.93 : 1));
  body(ctx, p, turn);
  const clapping = pose === 'clap';
  const throwing = !!now.sand && age < THROW;
  for (const d of [-1, 1]) {
    // Folded at its side, unless a wing has something to do
    if (clapping || pose === 'hide' || pose === 'hop' || (throwing && d === -1)) continue;
    oval(ctx, d * 2.35, -2.7, 0.85, 2.2, d * -0.12, p.dark);
  }
  ctx.restore();

  // The head
  const headY = -6.1 * tall + low + (pose === 'sleep' ? 0.55 + (moves ? Math.sin(age / 520) * 0.18 : 0) : 0);
  const round = now.round && moves && age < ROUND ? (turn < 0 ? -1 : 1) * clamp(age / ROUND) * Math.PI * 2 : 0;
  const cock = pose === 'tilt' && !push ? (owl % 2 ? 0.33 : -0.33) * (moves ? clamp(age / 160) : 1) : pose === 'sleep' ? 0.18 : 0;
  ctx.save();
  ctx.translate(turn * 0.35, -4.2 + (headY + 4.2));
  ctx.rotate(cock);
  if (now.leans) ctx.scale(1.07, 1.07);
  head(ctx, p, Math.asin(Math.max(-1, Math.min(1, turn * 0.85))) + round, awake);
  ctx.restore();

  if (!down) {
    ctx.save();
    ctx.translate(0, low * 0.4 - (tall - 1) * 3.6);
    worn(ctx, owl);
    ctx.restore();
  }

  if (clapping) {
    // 1: the wings have met in front of it
    const beat = moves ? (age % BEAT_MS) / BEAT_MS : 0.5;
    const near = 0.5 - 0.5 * Math.cos(beat * Math.PI * 2);
    for (const d of [-1, 1]) wing(ctx, p, d * (3.4 - 2.6 * near), -3.1 * tall - 0.2 * near, d * (0.85 - 1.25 * near), 1.9, 0.85);
    if (near > 0.85) {
      ctx.strokeStyle = 'rgba(255, 248, 230, 0.9)';
      ctx.lineWidth = 0.32;
      ctx.lineCap = 'round';
      for (const a of [-2.3, -1.57, -0.84]) {
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 1.5, -5 * tall + 1.2 + Math.sin(a) * 1.5);
        ctx.lineTo(Math.cos(a) * 2.4, -5 * tall + 1.2 + Math.sin(a) * 2.4);
        ctx.stroke();
      }
    }
  } else if (pose === 'hide') {
    for (const d of [-1, 1]) wing(ctx, p, d * 1.15, headY + 0.3, d * -0.45, 2.4, 1.2);
  } else if (pose === 'hop') {
    for (const d of [-1, 1]) wing(ctx, p, d * 3.2, -3.6 - jump * 0.3, d * (0.9 + jump * 0.2), 1.8, 0.8);
  } else if (throwing) wing(ctx, p, -3.3, -5.2, -0.9, 2, 0.85);

  if (pose === 'sleep') {
    for (const q of [0, 1]) {
      const at = moves ? (age / 1500 + q * 0.5) % 1 : 0.3 + q * 0.4;
      ctx.save();
      ctx.globalAlpha = Math.sin(Math.PI * at);
      write(ctx, 'z', 2.6 + at * 1.8, -8.4 - at * 3.2, { size: 2.2 + at * 1.2, fill: '#fff8e6', align: 'center', weight: 800, family: SANS });
      ctx.restore();
    }
  }
  if (now.feathers && moves && age < FEATHER) {
    const t = age / FEATHER;
    ctx.save();
    ctx.globalAlpha = 1 - t * t;
    for (const d of [-1, 1]) if (d < 0 || owl % 2) feather(ctx, p, d * (3 + t * 1.4) + Math.sin(t * 9 + d) * 0.7, -9 - Math.sin(Math.PI * Math.min(1, t * 2)) * 2 + t * 5 + down / k * -1, d * 0.6 + Math.sin(t * 8) * 0.7);
    ctx.restore();
  }
  ctx.restore();
}

/** An owl that does nothing in particular: the shelf before the game. */
export const PERCHED: OwlNow = { pose: 'stand', look: 'free', lasts: Infinity, cause: 'idle', age: 0, leans: false, moves: true };

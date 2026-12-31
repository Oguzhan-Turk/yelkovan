import type { Point, Station } from '../../engine';
import { SOCKET } from '../../team/building';
import { NOTHING_CHOSEN } from '../../meta/wardrobe';
import { sittingCat } from '../scene/cat';
import { OFFICE_ART } from '../scene/office';
import { box, clamp01, disc, halo, noise, shade, type Ctx } from '../scene/paint';
import { drawPerson, type Prop, type TeamPerson } from './people';

/** "Kedi kim?": the lamp everybody has, what a prank leaves behind, and the cat without its hood. */

/** It wears the coat of the cat that lives in the office. */
const { fur: FUR, stripe: STRIPE, cream: CREAM } = OFFICE_ART.cat.coat;
const LAMP = SOCKET.lamp;
const BULB: Point = { x: LAMP.x, y: LAMP.y - 13 };

export interface LampState {
  /** Somebody has been at the socket: it flickers for the rest of the night. */
  readonly tampered: boolean;
  /** Out for the moment. */
  readonly out: boolean;
  readonly time: number;
  readonly calm: boolean;
}

/** How bright it is, 0..1. It falters now and then, never faster than three changes a second. */
function brightness({ tampered, out, time, calm }: LampState): number {
  if (out) return 0;
  if (!tampered) return 1;
  if (calm) return 0.5;
  const step = time * 2.4;
  const at = (n: number): number => (noise(n, 77) < 0.42 ? 0.12 : 0.55 + noise(n, 78) * 0.4);
  const t = step - Math.floor(step);
  return at(Math.floor(step)) * (1 - t) + at(Math.floor(step) + 1) * t;
}

/** The socket on the back wall and the lamp in it. Behind the people, for nobody can walk there. */
export function drawLamp(ctx: Ctx, state: LampState): void {
  const { x, y } = LAMP;
  const light = brightness(state);
  // The cable, out of the socket and along the foot of the wall; pulled halfway out once somebody was at it
  const loose = state.tampered ? 1.1 : 0;
  ctx.strokeStyle = '#0c111c';
  ctx.lineWidth = 0.55;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(SOCKET.x + 0.2 + loose, SOCKET.y + 0.4 + loose * 0.6);
  ctx.bezierCurveTo(SOCKET.x + 0.4, SOCKET.y + 8, x - 4, y - 5, x - 1, y - 0.3);
  ctx.stroke();
  box(ctx, SOCKET.x - 1.7, SOCKET.y - 1.7, 3.4, 3.4, 0.7, '#0c111c');
  box(ctx, SOCKET.x - 1.4, SOCKET.y - 1.4, 2.8, 2.8, 0.5, '#eef2fa');
  disc(ctx, SOCKET.x, SOCKET.y, 0.95, 0.95, '#b9c4d8');
  box(ctx, SOCKET.x - 0.6 + loose, SOCKET.y - 0.6 + loose * 0.6, 1.3, 1.3, 0.4, state.tampered ? '#e2655a' : '#39435c');

  disc(ctx, x, y + 0.2, 3.4, 1.2, 'rgba(5, 8, 18, 0.5)');
  box(ctx, x - 2.4, y - 0.9, 4.8, 1.3, 0.6, '#5b6a8f');
  box(ctx, x - 0.35, y - 13, 0.7, 12.6, 0.3, '#93a2c6');
  if (light > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    halo(ctx, BULB.x, BULB.y + 1, 14, [255, 206, 130], 0.5 * light);
    halo(ctx, x - 2, y + 4, 13, [255, 206, 130], 0.28 * light, 0.4);
    ctx.restore();
  }
  // The shade; knocked askew
  ctx.save();
  ctx.translate(BULB.x, BULB.y);
  if (state.tampered) ctx.rotate(0.2);
  ctx.fillStyle = shade('#ffcf8a', light * 0.75 - 0.6);
  ctx.beginPath();
  ctx.moveTo(-2.3, -2.6);
  ctx.lineTo(2.3, -2.6);
  ctx.lineTo(4, 2.2);
  ctx.lineTo(-4, 2.2);
  ctx.closePath();
  ctx.fill();
  box(ctx, -4, 1.7, 8, 0.8, 0.3, shade('#c98f45', light * 0.5 - 0.4));
  ctx.restore();
}

/** Where the mug comes to rest, next to the coffee machine and out of the way of the queue. */
const MUG_REST: Point = { x: 38, y: 82.6 };
const ROLL_SECONDS = 2.2;

/** The mug from the counter: rolls out, rocks to and fro while the machine drips, and lies there all night. */
export function mugProp(since: number, wet: boolean, time: number, calm: boolean): Prop {
  const t = calm ? 1 : clamp01(since / ROLL_SECONDS);
  const eased = 1 - (1 - t) ** 3;
  const rock = calm || !wet ? 0 : Math.sin(time * 3.2) * 0.8 * t;
  const x = 48 + (MUG_REST.x - 48) * eased + rock;
  const y = MUG_REST.y;
  return {
    y, covers: { x: x - 5, y: y - 5, w: 12, h: 7 },
    draw(ctx) {
      // What was in it
      disc(ctx, MUG_REST.x + 4.6, y + 0.4, 3.6 * eased, 1.1 * eased, 'rgba(94, 56, 32, 0.85)');
      disc(ctx, MUG_REST.x + 7.4, y + 1, 1.2 * eased, 0.45 * eased, 'rgba(94, 56, 32, 0.85)');
      disc(ctx, x, y + 0.2, 3, 0.8, 'rgba(5, 8, 18, 0.45)');
      ctx.save();
      ctx.translate(x, y - 1.7);
      ctx.rotate(-Math.PI / 2 + (x - MUG_REST.x) * 0.5);
      mug(ctx);
      ctx.restore();
    },
  };
}

/** Upright around the origin. */
function mug(ctx: Ctx): void {
  ctx.strokeStyle = '#f8f4ea';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(1.9, 0, 1.05, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  box(ctx, -2.1, -2.2, 4.2, 4.4, 0.7, '#0c111c');
  box(ctx, -1.8, -1.9, 3.6, 3.8, 0.6, '#f8f4ea');
  box(ctx, -1.4, -1.9, 2.8, 0.9, 0.4, '#6d4327');
}

/** The cat that lives in the office next to what it has done, feet at the origin. */
export function drawResident(ctx: Ctx, did: 'cup' | 'fur', time: number, calm: boolean): void {
  sittingCat(ctx, OFFICE_ART.cat.coat, time, calm);
  ctx.save();
  if (did === 'cup') {
    disc(ctx, 7.6, 0.1, 2.6, 0.7, 'rgba(94, 56, 32, 0.9)');
    ctx.translate(5.6, -1.1);
    ctx.scale(0.62, 0.62);
    ctx.rotate(-Math.PI / 2);
    mug(ctx);
  } else {
    ctx.translate(5.6, -1.6);
    ctx.scale(0.6, 0.6);
    tuft(ctx);
  }
  ctx.restore();
}

/** Fur, and plenty of it: a ball on the edge of a station, and a few hairs that got away. */
export function drawTuft(ctx: Ctx, { box: b, wall }: Station): void {
  const at = wall === 'right' ? { x: b.x + 3.2, y: b.y + b.h - 7 } : { x: b.x + b.w - 3.2, y: b.y + b.h - 7 };
  ctx.save();
  ctx.translate(at.x, at.y);
  tuft(ctx);
  ctx.restore();
}

/** Around the origin, about nine wide. */
function tuft(ctx: Ctx): void {
  disc(ctx, 0, 2.6, 4.4, 1, 'rgba(5, 8, 18, 0.45)');
  const puffs = Array.from({ length: 11 }, (_, i) => {
    const a = (i / 11) * Math.PI * 2;
    const r = 2.1 + noise(i, 6) * 0.6;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.72, r: 1.25 + noise(i, 7) * 0.45 };
  });
  for (const p of puffs) disc(ctx, p.x, p.y, p.r + 0.5, p.r + 0.4, '#0c111c');
  puffs.forEach((p, i) => disc(ctx, p.x, p.y, p.r, p.r * 0.92, i % 4 === 1 ? STRIPE : FUR));
  disc(ctx, 0, 0, 2.7, 2.1, FUR);
  disc(ctx, -0.7, -0.8, 1.5, 1, CREAM);
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.42;
  // Curled up inside, and hairs in the air
  for (const [color, x, y, r, from, to] of [
    [STRIPE, 0.5, 0.4, 1.5, 0.2, 2.6], [CREAM, 0.2, 0.1, 2.3, 3.5, 5.2], [STRIPE, 0.4, 0.2, 0.7, 2, 5.4],
    [CREAM, 4.4, -2.6, 1.3, 2.4, 4.4], [FUR, -4.6, -2.2, 1.4, 4.9, 6.9], [CREAM, -4.2, 1.4, 1.1, 0.4, 2.2],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, from, to);
    ctx.stroke();
  }
}

/** Under the feet of the cat, on its own screen only: how long it still has to stand. */
export function drawHold(ctx: Ctx, at: Point, share: number, isLeft = false): void {
  const [rx, ry] = [8.4, 3.7];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(12, 17, 28, 0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(at.x, at.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Somebody has left it too early: it runs empty
  ctx.strokeStyle = isLeft ? '#ff8a7a' : '#ffb347';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(at.x, at.y, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01(share));
  ctx.stroke();
  ctx.restore();
}

// --- The morning ------------------------------------------------------------------------

/** Seconds until the hood starts to fall, and until the ears are up. */
export const UNMASK = { falls: 0.55, up: 1.5 } as const;

const HEAD_Y = -12.9;
const BARE = { kind: 'none', color: '#ffffff' } as const;

/**
 * Whoever was the cat, feet at the origin: the hood is up at first, falls, and there they are, two ears.
 * `t`: seconds since the curtain; anything large shows the end.
 */
export function drawUnmasking(ctx: Ctx, person: Omit<TeamPerson, 'at'>, t: number, time: number, calm: boolean): void {
  const fall = calm ? 1 : clamp01((t - UNMASK.falls) / 0.35);
  const out = calm ? 1 : clamp01((t - UNMASK.falls - 0.2) / (UNMASK.up - UNMASK.falls - 0.2));
  // A little too far, and back
  const ears = out * (1 + 0.35 * Math.sin(out * Math.PI));
  const hop = calm ? 0 : Math.sin(clamp01((t - UNMASK.falls) / 0.45) * Math.PI) * 2.2;
  const wag = calm ? 0 : Math.sin(time * 4) * 1.6;
  ctx.save();
  if (ears > 0) {
    ctx.lineCap = 'round';
    for (const [width, color] of [[2.6, '#0c111c'], [1.9, FUR]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(2.5, -3 - hop);
      ctx.quadraticCurveTo(2.5 + 6.5 * ears, -2 - hop, 2.5 + 5.4 * ears + wag * 0.4, -3 - 6.5 * ears - hop);
      ctx.stroke();
    }
  }
  // Nothing may hide what was under the hood, which is their own and falls like everybody's
  const wear = { ...NOTHING_CHOSEN, ...person.wear, head: 'bare' } as const;
  drawPerson(ctx, { ...person, extra: BARE, at: { x: 0, y: 0 }, hop, wear, hood: 1 - fall }, time, calm);
  ctx.translate(0, HEAD_Y - hop);
  if (ears > 0) {
    for (const d of [-1, 1]) {
      ctx.save();
      ctx.translate(d * 2.7, -2.9);
      ctx.scale(ears, ears);
      for (const [grow, color] of [[0.5, '#0c111c'], [0, FUR], [-0.75, '#ff9fb4']] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(-2 - grow, 1 + grow * 0.5);
        ctx.lineTo(d * 0.9, -4.6 - grow * 1.7);
        ctx.lineTo(2 + grow, 1 + grow * 0.5);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.strokeStyle = '#fff6e6';
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    for (const d of [-1, 1]) for (const y of [1.6, 2.5]) {
      ctx.moveTo(d * 2.4, y);
      ctx.lineTo(d * (2.4 + 3.6 * out), y + (y - 2) * 0.9);
    }
    ctx.stroke();
    disc(ctx, 0, 1.9, 0.75 * out, 0.55 * out, '#e8707c');
  }
  ctx.restore();
}

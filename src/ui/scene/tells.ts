import type { Action } from '../../engine';
import { disc, roundedPath, type Ctx } from './paint';

/** Who is behind most of the false alarms of a place. */
export type Culprit = 'paw' | 'gull';

/** What the badge shows. */
export type Tell = 'snowflake' | 'tag' | 'queue' | 'mumble' | Culprit;

/** What a station says is wrong, true or not; null: its words tell nothing. */
export function tellOf(sounds: Action | null, culprit: Culprit): Tell {
  if (sounds === null) return 'mumble';
  return sounds === 'ignore' ? culprit : ({ restart: 'snowflake', rollback: 'tag', scale: 'queue' } as const)[sounds];
}

/** Half the width and half the height of the badge, without its rim. */
const HALF = { w: 4.2, h: 3.5 };
const RIM = 0.6;
/** The same with it: what somebody sees, and presses. */
export const TELL_HALF = { w: HALF.w + RIM, h: HALF.h + RIM } as const;
const INK = '#0c111c';
const PAPER = '#fff6e2';

/**
 * A badge around (x, y): a speech bubble, because this is what the station says and no more.
 * `towards`: the side its speaker is on. It stands still, and has no words in it.
 */
export function drawTell(ctx: Ctx, tell: Tell, x: number, y: number, towards: 1 | -1): void {
  ctx.save();
  ctx.translate(x, y);
  for (const [grow, color] of [[RIM, INK], [0, PAPER]] as const) {
    ctx.fillStyle = color;
    roundedPath(ctx, -HALF.w - grow, -HALF.h - grow, 2 * (HALF.w + grow), 2 * (HALF.h + grow), 2.4 + grow);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(towards * (0.4 - grow), HALF.h - 0.4);
    ctx.lineTo(towards * (4 + grow * 1.4), HALF.h + 2 + grow * 1.2);
    ctx.lineTo(towards * (3.2 + grow), HALF.h - 1.2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  DRAWINGS[tell](ctx);
  ctx.restore();
}

const DRAWINGS: Readonly<Record<Tell, (ctx: Ctx) => void>> = {
  snowflake(ctx) {
    ctx.strokeStyle = '#1f78c8';
    ctx.lineWidth = 0.62;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const [dx, dy] = [Math.cos(a), Math.sin(a)];
      ctx.moveTo(0, 0);
      ctx.lineTo(dx * 2.8, dy * 2.8);
      // A barb to either side of each arm
      for (const turn of [-0.42, 0.42]) {
        ctx.moveTo(dx * 1.6, dy * 1.6);
        ctx.lineTo(Math.cos(a + turn) * 2.6, Math.sin(a + turn) * 2.6);
      }
    }
    ctx.stroke();
  },

  tag(ctx) {
    ctx.save();
    ctx.translate(-0.5, 0.6);
    ctx.rotate(-0.62);
    ctx.fillStyle = '#8a4fd0';
    ctx.beginPath();
    ctx.moveTo(-2.6, 0);
    ctx.lineTo(-1.2, -1.5);
    ctx.lineTo(2.2, -1.5);
    ctx.lineTo(2.2, 1.5);
    ctx.lineTo(-1.2, 1.5);
    ctx.closePath();
    ctx.fill();
    disc(ctx, -1.2, 0, 0.5, 0.5, PAPER);
    ctx.restore();
    // Straight from the shop: it sparkles
    ctx.fillStyle = '#e08a00';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 ? 0.45 : 1.45;
      ctx.lineTo(1.75 + Math.cos(a) * r, -1.7 + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  },

  /** People, one behind the other: too many for one. */
  queue(ctx) {
    for (const [x, color] of [[2.35, '#7f8fb8'], [0, '#46588a'], [-2.35, '#1b2a4a']] as const) {
      disc(ctx, x, -1.15, 0.92, 0.98, color);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x - 1.35, 2.2);
      ctx.quadraticCurveTo(x - 1.35, 0.1, x, 0.1);
      ctx.quadraticCurveTo(x + 1.35, 0.1, x + 1.35, 2.2);
      ctx.closePath();
      ctx.fill();
    }
  },

  /** It talks, or sulks, and nobody is any wiser. */
  mumble(ctx) {
    for (const x of [-1.7, 0, 1.7]) disc(ctx, x, 0.9, 0.52, 0.52, '#5d6780');
  },

  paw(ctx) {
    const fur = '#7a4a2b';
    disc(ctx, 0, 1.05, 1.6, 1.25, fur);
    for (const [x, y] of [[-2.05, -0.35], [-0.78, -1.6], [0.78, -1.6], [2.05, -0.35]] as const) disc(ctx, x, y, 0.62, 0.8, fur);
  },

  /** Standing, seen from the side: all beak and belly. */
  gull(ctx) {
    ctx.strokeStyle = '#e08a00';
    ctx.lineWidth = 0.42;
    ctx.beginPath();
    ctx.moveTo(-0.1, 1.5);
    ctx.lineTo(-0.1, 2.75);
    ctx.moveTo(0.75, 1.5);
    ctx.lineTo(0.75, 2.75);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#33415e';
    ctx.lineWidth = 0.36;
    ctx.beginPath();
    ctx.moveTo(2.1, -1.5);
    ctx.quadraticCurveTo(1.9, -2.7, 0.9, -2.5);
    ctx.quadraticCurveTo(-0.1, -2.3, 0, -1);
    ctx.quadraticCurveTo(-1.2, -0.7, -2.9, 0.9);
    ctx.quadraticCurveTo(-0.6, 2.3, 1, 1.5);
    ctx.quadraticCurveTo(2.4, 0.6, 2.1, -1.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6c7c9c';
    ctx.beginPath();
    ctx.moveTo(0.9, -0.2);
    ctx.quadraticCurveTo(-1, -0.5, -2.9, 0.9);
    ctx.quadraticCurveTo(-0.2, 1.7, 0.9, -0.2);
    ctx.fill();
    ctx.fillStyle = '#e08a00';
    ctx.beginPath();
    ctx.moveTo(1.95, -2.1);
    ctx.lineTo(3.3, -1.45);
    ctx.lineTo(2.05, -1.2);
    ctx.closePath();
    ctx.fill();
    disc(ctx, 1.2, -1.75, 0.27, 0.27, INK);
  },
};

import type { Box, Point } from '../../engine';
import { doorSize, lobbyDoors } from '../../team/building';
import type { Dress } from '../scene/wardrobe';
import { FONT, box, disc, fade, roundedPath, shade, type Ctx } from '../scene/paint';
import { drawPortrait } from '../scene/bust';
import { softGlow } from './light';
import { write } from './text';

/**
 * The rack over every lift of the waiting room: a bar with hooks, a tag with the face of everybody who plays on that
 * floor, and an empty tag for everybody who still belongs there.
 * Where a tag is while it flies says `ui/team/tags-show.ts`; here is where it hangs, and how it looks.
 */
export const TAG = { w: 3.2, h: 3.9 } as const;
const BAR_Y = 13.7;
const ROW = 4.15;

export interface Rack {
  readonly door: number;
  readonly bar: Box;
  /** Middle of every tag that hangs there or could. */
  readonly hooks: readonly Point[];
}

/** `hooks`: so many on each. Up to a row of four, or of three where the doors are narrow; more hang in two. */
export function racksOf(hooks: readonly number[]): readonly Rack[] {
  const doors = lobbyDoors(hooks.length);
  const { step } = doorSize(hooks.length);
  const most = hooks.length > 3 ? 3 : 4;
  const w = Math.min(step - 0.5, most * TAG.w + 0.5);
  const apart = w / most;
  return hooks.map((n, door) => {
    const { x } = doors[door]!;
    const first = n <= most ? n : Math.ceil(n / 2);
    return {
      door, bar: { x: x - w / 2, y: BAR_Y, w, h: 0.75 },
      hooks: Array.from({ length: n }, (_, i) => {
        const row = i < first ? 0 : 1;
        const [nth, all] = row === 0 ? [i, first] : [i - first, n - first];
        return { x: x + (nth - (all - 1) / 2) * apart, y: BAR_Y + 0.95 + TAG.h / 2 + row * ROW };
      }),
    };
  });
}

/** What of the wall a name must not cover: the bar and all of its tags. */
export const rackBox = ({ bar, hooks }: Rack): Box => ({ ...bar, h: Math.max(...hooks.map((p) => p.y), bar.y) + TAG.h / 2 - bar.y });

/** The number on the door, below everything that hangs. */
const SIGN = { y: lobbyDoors(4)[0]!.y - 2.35, r: 1.75 } as const;
export const signBox = ({ bar }: Rack): Box => ({ x: bar.x + bar.w / 2 - SIGN.r, y: SIGN.y - SIGN.r, w: 2 * SIGN.r, h: 2 * SIGN.r });

/** `open` 0..1: how far its door is; who is in there is more than its number. */
export function drawRack(ctx: Ctx, { bar, door }: Rack, color: string, open = 0): void {
  const { x, y, w, h } = bar;
  box(ctx, x - 0.35, y - 0.1, w + 0.7, h + 0.45, 0.5, 'rgba(5, 8, 18, 0.55)');
  box(ctx, x - 0.3, y - 0.25, w + 0.6, h + 0.3, 0.45, shade(color, -0.45));
  box(ctx, x - 0.1, y - 0.1, w + 0.2, h - 0.1, 0.3, color);
  if (open > 0.05) return;
  const sign = SIGN.y;
  disc(ctx, x + w / 2, sign, SIGN.r, SIGN.r, '#10152a');
  disc(ctx, x + w / 2, sign, 1.45, 1.45, color);
  write(ctx, String(door + 1), x + w / 2, sign + 0.12, { size: 2.5, fill: '#10152a', align: 'center', weight: 800, family: FONT });
}

const frame = (ctx: Ctx, grow = 0): void => roundedPath(ctx, -TAG.w / 2 - grow, -TAG.h / 2 - grow, TAG.w + 2 * grow, TAG.h + 2 * grow, 0.6 + grow);

/** `calls` 0..1: it wants to be taken. `mine`: whoever looks can take it. */
export function drawFreeHook(ctx: Ctx, { x, y }: Point, { calls, mine }: { readonly calls: number; readonly mine: boolean }): void {
  ctx.save();
  ctx.translate(x, y);
  if (calls > 0) softGlow(ctx, 0, 0, 4.4, [255, 206, 120], 0.85 * calls);
  frame(ctx, -0.15);
  ctx.fillStyle = 'rgba(14, 18, 38, 0.72)';
  ctx.fill();
  ctx.strokeStyle = calls > 0 ? '#ffe2a0' : mine ? '#dfe6f7' : '#8b97c6';
  ctx.lineWidth = 0.26;
  ctx.setLineDash([0.62, 0.4]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (mine) {
    const plus = calls > 0 ? '#ffe2a0' : '#ffffff';
    box(ctx, -0.95, -0.22, 1.9, 0.44, 0.1, plus);
    box(ctx, -0.22, -0.95, 0.44, 1.9, 0.1, plus);
  }
  ctx.restore();
}

export interface TagLook {
  readonly dress: Dress;
  /** Colour of the floor; null for a grey one. */
  readonly color: string | null;
  readonly own: boolean;
  /** On a coffee break: it hangs dim, and falls when they do not come back. */
  readonly away: boolean;
  readonly bot: boolean;
}
export const GREY = '#8d93a8';

/** `k`: how large. `back` 0..1: turned over, so that nobody can see whose it is. */
export function drawTag(ctx: Ctx, { dress, color, own, away, bot }: TagLook, { x, y }: Point, { k = 1, tilt = 0, back = 0, string = true }: { readonly k?: number; readonly tilt?: number; readonly back?: number; readonly string?: boolean } = {}): void {
  const tint = color ?? GREY;
  ctx.save();
  if (away) fade(ctx, 0.42);
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.rotate(tilt);
  if (string) {
    ctx.strokeStyle = tint;
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    ctx.moveTo(-0.55, -TAG.h / 2);
    ctx.lineTo(0, -TAG.h / 2 - 0.85);
    ctx.lineTo(0.55, -TAG.h / 2);
    ctx.stroke();
  }
  // It turns around its middle
  ctx.scale(Math.max(0.06, Math.abs(1 - 2 * back)), 1);
  if (own) {
    softGlow(ctx, 0, 0, 4.4, [255, 246, 214], 0.95);
    frame(ctx, 0.42);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }
  frame(ctx, 0.1);
  ctx.fillStyle = '#10152a';
  ctx.fill();
  frame(ctx);
  ctx.fillStyle = tint;
  ctx.fill();
  if (back > 0.5) {
    box(ctx, -TAG.w / 2 + 0.35, -TAG.h / 2 + 0.35, TAG.w - 0.7, TAG.h - 0.7, 0.4, shade(tint, -0.4));
    disc(ctx, 0, 0, 0.8, 0.8, tint);
  } else {
    box(ctx, -TAG.w / 2 + 0.25, -TAG.h / 2 + 0.6, TAG.w - 0.5, TAG.h - 0.85, 0.4, color ? '#eef1fb' : '#d5d9e4');
    ctx.translate(0, 0.35);
    drawPortrait(ctx, dress, 1.42);
    if (bot) gearMark(ctx, TAG.w / 2 - 0.75, TAG.h / 2 - 1);
  }
  ctx.restore();
}
/** The mark of a co-worker, as everywhere next to their name. */
function gearMark(ctx: Ctx, x: number, y: number): void {
  disc(ctx, x, y, 0.72, 0.72, '#10152a');
  for (let i = 0; i < 6; i++) disc(ctx, x + Math.cos(i * 1.047) * 0.44, y + Math.sin(i * 1.047) * 0.44, 0.16, 0.16, '#ffcf6b');
  disc(ctx, x, y, 0.4, 0.4, '#ffcf6b');
  disc(ctx, x, y, 0.16, 0.16, '#10152a');
}

// --- The lever at the end of the lintel ---------------------------------------------------

const INK = '#191318';
const BRASS = '#c79a52';
/** Where a finger finds it; it stands on a bracket between the last door and the support line. */
export const LEVER: Box = { x: 75.7, y: 4.4, w: 3.9, h: 12.6 };
const PIVOT: Point = { x: 77.35, y: 13.2 };
const ARM = 7;
const ballAt = (down: number): Point => {
  const a = -0.1 + down * 1.9;
  return { x: PIVOT.x + Math.sin(a) * ARM * 0.18, y: PIVOT.y - Math.cos(a) * ARM };
};

/** The one of the word game (`word-show/waiting-art.ts`), from the front and on a wall. `down`: 0 up .. 1 pulled. `calls`: it asks to be. `held`: 0..1 of the time it takes. */
export function drawLever(ctx: Ctx, { down, usable, calls, held }: { readonly down: number; readonly usable: boolean; readonly calls: number; readonly held: number }): void {
  const { x, y } = PIVOT;
  const ball = ballAt(down);
  if (calls > 0) softGlow(ctx, x, y - 4, 7.5, [255, 214, 130], 0.9 * calls);
  box(ctx, x - 1.75, y - 1.55, 3.5, 4.7, 0.6, INK);
  box(ctx, x - 1.5, y - 1.3, 3, 4.2, 0.45, usable ? BRASS : '#5c5478');
  box(ctx, x - 1.5, y - 1.3, 3, 0.8, 0.3, usable ? '#efcf90' : '#746b92');
  box(ctx, x - 0.5, y - 0.9, 1, 2.2, 0.4, INK);
  const line = (color: string, w: number): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ball.x, ball.y);
    ctx.stroke();
  };
  line(INK, 1.15);
  line('#c9c4da', 0.65);
  // Towards us it grows
  const r = 1.3 + Math.max(0, Math.sin(Math.min(1, Math.max(0, down)) * Math.PI)) * 0.4;
  if (held > 0) {
    ctx.strokeStyle = '#ffe2a0';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, r + 0.75, -Math.PI / 2, -Math.PI / 2 + held * Math.PI * 2);
    ctx.stroke();
  }
  disc(ctx, ball.x, ball.y, r + 0.28, r + 0.28, INK);
  disc(ctx, ball.x, ball.y, r, r, usable ? '#e2453a' : '#8a6a74');
  disc(ctx, ball.x - r * 0.35, ball.y - r * 0.4, r * 0.3, r * 0.24, 'rgba(255, 255, 255, 0.75)');
  const lamp = { x, y: y + 2.15 };
  if (usable) softGlow(ctx, lamp.x, lamp.y, 1.9, [140, 255, 170], 0.75);
  disc(ctx, lamp.x, lamp.y, 0.55, 0.55, INK);
  disc(ctx, lamp.x, lamp.y, 0.38, 0.38, usable ? '#9df5b0' : '#2a2140');
}

/** Worn around the neck in the waiting room: a ribbon and a card in the colour of the floor, or grey. In the units of the game, feet at the origin. */
export const lanyard = (color: string | null): { readonly key: string; readonly paint: (ctx: Ctx, turn: number, back: boolean) => void } => {
  const tint = color ?? GREY;
  return {
    key: `lanyard-${tint}`,
    paint: (ctx, turn, back) => {
      if (back) return;
      const x = turn * 1.1;
      ctx.lineCap = 'round';
      for (const [stroke, w] of [['rgba(16, 21, 42, 0.8)', 0.95], [tint, 0.55]] as const) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x - 1.45, -9);
        ctx.lineTo(x, -6.3);
        ctx.lineTo(x + 1.45, -9);
        ctx.stroke();
      }
      box(ctx, x - 1.15, -6.5, 2.3, 2.7, 0.35, 'rgba(16, 21, 42, 0.85)');
      box(ctx, x - 0.95, -6.3, 1.9, 2.3, 0.25, tint);
      box(ctx, x - 0.65, -5.6, 1.3, 1.25, 0.15, '#f4f6fc');
    },
  };
};

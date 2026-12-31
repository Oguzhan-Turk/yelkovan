import type { Point } from '../../engine';
import type { Loot, Supply, Thing, Tool } from '../../team/things';
import { FONT, box, clamp01, disc, fade, shade, sprite, type Ctx } from '../scene/paint';
import { softGlow } from './light';
import { bolt } from './building';
import { write } from './text';

/**
 * Everything that can be carried on a floor (docs/game-design-faz-12.md §4, §8, §9): each a shape of its own,
 * so that a holder with an empty outline says what belongs into it. Drawn standing on the origin, about
 * eight units tall next to a figure of seventeen.
 */

const INK = '#0c111c';
/** Colours no station has: what lies about is not mistaken for what rings. */
export const SUPPLY_COLOR: Readonly<Record<Supply, string>> = { spare: '#5fd3e6', toner: '#ff8fb8', cable: '#ffb648' };

type Draw = (ctx: Ctx, time: number) => void;

const DRAWINGS: Readonly<Record<Thing, Draw>> = {
  // A blade for a rack: flat, wide, with a handle at either end
  spare(ctx) {
    box(ctx, -5, -4.6, 10, 4.6, 0.8, INK);
    box(ctx, -4.6, -4.2, 9.2, 3.8, 0.6, SUPPLY_COLOR.spare);
    box(ctx, -4.6, -4.2, 9.2, 1.1, 0.5, '#b8f0f8');
    for (const x of [-3.6, -2.2, -0.8]) box(ctx, x, -2.4, 0.9, 1.3, 0.2, '#1b5563');
    disc(ctx, 2.6, -1.8, 0.6, 0.6, '#ffffff');
    for (const d of [-1, 1]) box(ctx, d * 5.2 - 0.6, -3.6, 1.2, 2.6, 0.5, '#e4eaf5');
  },
  // A cartridge: tall, with a shoulder and a strip to pull
  toner(ctx) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    for (const [x, y] of [[-3.6, 0], [-3.6, -5.4], [-1.9, -7.6], [3.6, -7.6], [3.6, 0]] as const) ctx.lineTo(x, y);
    ctx.fill();
    ctx.fillStyle = SUPPLY_COLOR.toner;
    ctx.beginPath();
    for (const [x, y] of [[-3.1, -0.5], [-3.1, -5.2], [-1.6, -7.1], [3.1, -7.1], [3.1, -0.5]] as const) ctx.lineTo(x, y);
    ctx.fill();
    box(ctx, -2.2, -4.4, 4.6, 2.6, 0.4, '#fff1f6');
    disc(ctx, 0.1, -3.1, 0.8, 0.9, '#c93f76');
    box(ctx, 2.4, -7.9, 2.4, 1.2, 0.5, '#ffffff');
  },
  // A coil with its plug hanging out
  cable(ctx) {
    for (const [w, c] of [[2.5, INK], [1.7, SUPPLY_COLOR.cable]] as const) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(-0.6, -3.7, 3.4, 3, 0, 0, Math.PI * 2);
      ctx.moveTo(2.4, -2.4);
      ctx.quadraticCurveTo(4.6, -1, 4.2, -4.8);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(122, 70, 10, 0.6)';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.ellipse(-0.6, -3.7, 2.8, 2.4, 0, 0.4, 3.6);
    ctx.stroke();
    box(ctx, 3, -7.4, 2.6, 2.8, 0.6, INK);
    box(ctx, 3.3, -7.1, 2, 2.2, 0.4, '#f3f5fa');
    for (const x of [3.6, 4.6]) box(ctx, x, -8.4, 0.5, 1.4, 0.1, '#c3ccdb');
  },
  coffee(ctx, time) {
    mug(ctx, '#f8f4ea');
    box(ctx, -1.9, -4.6, 3.8, 1, 0.4, '#6d4327');
    steam(ctx, -5.4, time);
  },
  cup(ctx) {
    mug(ctx, '#6fb7ff');
    for (const d of [-0.7, 0.7]) disc(ctx, d, -2.5, 0.3, 0.42, INK);
  },
  file(ctx) {
    box(ctx, -3.4, -7.8, 7.2, 7.8, 0.6, INK);
    box(ctx, -3, -7.4, 6.4, 7, 0.4, '#e08a6d');
    box(ctx, -2.2, -7.9, 4.6, 6.6, 0.2, '#fdf6e4');
    for (const y of [-6.4, -5, -3.6]) box(ctx, -1.5, y, 3.2, 0.5, 0.2, '#b9a98c');
    box(ctx, -3, -4.2, 6.4, 3.8, 0.4, '#e08a6d');
  },
  flower(ctx, time) {
    const sway = Math.sin(time * 1.4) * 0.3;
    ctx.strokeStyle = '#3f8a68';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.quadraticCurveTo(0.4, -5, sway, -6.6);
    ctx.stroke();
    disc(ctx, 1.4, -4.6, 1.3, 0.6, '#4b9c74');
    for (let i = 0; i < 6; i++) disc(ctx, sway + Math.cos(i * 1.047) * 1.6, -7.6 + Math.sin(i * 1.047) * 1.5, 1.15, 1.15, i % 2 ? '#ffd1e0' : '#ff9fc6');
    disc(ctx, sway, -7.6, 1, 1, '#ffc94d');
    box(ctx, -2.3, -3.4, 4.6, 3.4, 0.7, INK);
    box(ctx, -2, -3.1, 4, 2.8, 0.6, '#b5694a');
    box(ctx, -2.4, -3.6, 4.8, 1.1, 0.4, '#cf8160');
  },
  lamp(ctx) {
    disc(ctx, 0, -0.4, 2.8, 0.8, '#39435c');
    box(ctx, -0.35, -5, 0.7, 4.8, 0.2, '#93a2c6');
    ctx.fillStyle = INK;
    ctx.beginPath();
    for (const [x, y] of [[-3.6, -4.4], [-1.9, -8.6], [1.9, -8.6], [3.6, -4.4]] as const) ctx.lineTo(x, y);
    ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    for (const [x, y] of [[-3, -4.8], [-1.6, -8.2], [1.6, -8.2], [3, -4.8]] as const) ctx.lineTo(x, y);
    ctx.fill();
  },
  megaphone(ctx) {
    ctx.save();
    ctx.translate(0, -4.4);
    ctx.rotate(-0.16);
    ctx.fillStyle = INK;
    ctx.beginPath();
    for (const [x, y] of [[-3.4, -1.7], [3.4, -4.2], [3.4, 4.2], [-3.4, 1.7]] as const) ctx.lineTo(x, y);
    ctx.fill();
    ctx.fillStyle = '#e8483f';
    ctx.beginPath();
    for (const [x, y] of [[-3, -1.3], [2.9, -3.4], [2.9, 3.4], [-3, 1.3]] as const) ctx.lineTo(x, y);
    ctx.fill();
    disc(ctx, 3.2, 0, 1.2, 4, '#fff1d6');
    disc(ctx, 3.3, 0, 0.6, 2.4, '#7a2f33');
    box(ctx, -4.8, -1.2, 2, 2.4, 0.6, '#e4eaf5');
    box(ctx, -1.6, 1.2, 1.3, 3.2, 0.5, '#39435c');
    ctx.restore();
  },
  fuse(ctx) {
    box(ctx, -2, -8.4, 4, 8.4, 1.2, INK);
    box(ctx, -1.6, -8, 3.2, 1.9, 0.5, '#c59a72');
    box(ctx, -1.6, -2.3, 3.2, 1.9, 0.5, '#c59a72');
    box(ctx, -1.4, -6.1, 2.8, 3.8, 0.3, '#fff6dc');
    bolt(ctx, 0, -4.2, 1.7, '#f5a623');
  },
  thermos(ctx) {
    box(ctx, -2.1, -8.8, 4.2, 8.8, 1.1, INK);
    box(ctx, -1.7, -6.6, 3.4, 6.2, 0.8, '#2e8a6a');
    box(ctx, -1.2, -6, 0.8, 4.8, 0.3, '#7fdcb8');
    box(ctx, -1.6, -8.4, 3.2, 2.2, 0.6, '#e9eef6');
    box(ctx, -1.7, -1.6, 3.4, 1.2, 0.5, '#c3ccdb');
  },
  lock(ctx) {
    padlock(ctx, 1);
  },
  chair(ctx) {
    drawChair(ctx);
  },
  // Two bells and a lot of iron
  clock(ctx) {
    for (const d of [-1, 1]) {
      disc(ctx, d * 2.7, -8.2, 1.8, 1.5, INK);
      disc(ctx, d * 2.7, -8.2, 1.4, 1.1, '#f5b83d');
      box(ctx, d * 2.6 - 0.6, -1.2, 1.2, 1.4, 0.4, '#39435c');
    }
    disc(ctx, 0, -4.4, 4.4, 4.4, INK);
    disc(ctx, 0, -4.4, 3.9, 3.9, '#c98f45');
    disc(ctx, 0, -4.4, 3, 3, '#fffaf0');
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -6.4);
    ctx.lineTo(0, -4.4);
    ctx.lineTo(1.5, -3.6);
    ctx.stroke();
  },
};

function mug(ctx: Ctx, color: string): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(2.6, -2.6, 1.3, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  box(ctx, -2.7, -5, 5.4, 5, 0.9, INK);
  box(ctx, -2.3, -4.6, 4.6, 4.2, 0.7, color);
}

/** A full cup that somebody has put down: `warmth` 1 just made .. 0 cold, and then it is gone. */
export function drawCup(ctx: Ctx, at: Point, scale: number, warmth: number, time: number): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(scale, scale);
  fade(ctx, clamp01(warmth / 0.08));
  mug(ctx, shade('#f8f4ea', -0.22 * (1 - warmth)));
  box(ctx, -1.9, -4.6, 3.8, 1, 0.4, warmth > 0.4 ? '#6d4327' : '#4c3a33');
  // Thinner and thinner: the last quarter has none
  const warm = clamp01((warmth - 0.25) / 0.6);
  if (warm > 0) {
    ctx.translate(0, -5.2);
    ctx.scale(1.7, 1.5 + 0.5 * warm);
    steam(ctx, 0, time, 0.6 + 1.1 * warm);
  }
  ctx.restore();
}

/** Warm, and lighter than the air: what is in there has just been made. */
export function steam(ctx: Ctx, y: number, time: number, strength = 1): void {
  for (let i = 0; i < 3; i++) {
    const t = (time * 0.6 + i / 3) % 1;
    const r = 0.5 + t * 0.8;
    disc(ctx, (i - 1) * 0.9 + Math.sin(time * 2.2 + i * 2 + t * 4) * 0.6, y - t * 4, r, r, `rgba(240, 244, 255, ${(1 - t) * 0.5 * strength})`);
  }
}

export function padlock(ctx: Ctx, scale: number): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.arc(0, -5, 2, Math.PI, 0);
  ctx.stroke();
  ctx.strokeStyle = '#d3ddf0';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  box(ctx, -3.4, -5.2, 6.8, 5.2, 1, INK);
  box(ctx, -3, -4.8, 6, 4.4, 0.8, '#f5b83d');
  disc(ctx, 0, -3, 0.8, 0.8, INK);
  box(ctx, -0.35, -3, 0.7, 1.6, 0.2, INK);
  ctx.restore();
}

/** An office chair on five wheels, seen from the front. */
function drawChair(ctx: Ctx): void {
  ctx.strokeStyle = '#39435c';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (const x of [-3, 0, 3]) {
    ctx.moveTo(0, -2);
    ctx.lineTo(x, -0.6);
  }
  ctx.stroke();
  for (const x of [-3, 0, 3]) disc(ctx, x, -0.5, 0.7, 0.6, INK);
  box(ctx, -0.5, -4, 1, 2.4, 0.2, '#93a2c6');
  box(ctx, -3.5, -10.4, 7, 6, 1.6, INK);
  box(ctx, -3.1, -10, 6.2, 5.2, 1.3, '#4a62c8');
  box(ctx, -3.9, -5.2, 7.8, 2.4, 1.1, INK);
  box(ctx, -3.5, -4.9, 7, 1.7, 0.8, '#6f86e6');
}

/** A thing, standing on the point. */
export function drawThing(ctx: Ctx, thing: Thing, at: Point, scale: number, time: number): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(scale, scale);
  DRAWINGS[thing](ctx, time);
  ctx.restore();
}

/** Units across and down that hold every thing, with the origin at the lower middle. */
const FRAME = { w: 14, h: 13, up: 12 } as const;

/** Only the shape of it, in one colour: what is missing, or what is wanted. */
export function drawShape(ctx: Ctx, thing: Thing, at: Point, scale: number, color: string, alpha: number): void {
  const { a, b } = ctx.getTransform();
  const dots = Math.max(1, Math.round(Math.hypot(a, b) * scale * 4) / 4);
  const picture = sprite(`shape ${thing} ${color} ${dots}`, Math.ceil(FRAME.w * dots), Math.ceil(FRAME.h * dots), (c) => {
    c.scale(dots, dots);
    c.translate(FRAME.w / 2, FRAME.up);
    DRAWINGS[thing](c, 0);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  });
  ctx.save();
  fade(ctx, ctx.globalAlpha * alpha);
  ctx.drawImage(picture, at.x - (FRAME.w / 2) * scale, at.y - FRAME.up * scale, FRAME.w * scale, FRAME.h * scale);
  ctx.restore();
}

/** Something that wants to be picked up: light runs over it, and it stands in a little of its own. */
export function drawGlint(ctx: Ctx, at: Point, size: number, time: number, strength: number): void {
  if (strength <= 0) return;
  const beat = 0.6 + 0.4 * Math.sin(time * 3.2);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, at.x, at.y - size * 0.45, size * 1.5, [255, 226, 160], 0.55 * strength * beat);
  ctx.restore();
  const turn = (time * 0.7) % 1;
  const r = size * 0.24 * Math.sin(turn * Math.PI) * strength;
  if (r > 0.05) star(ctx, at.x + size * 0.38, at.y - size * 0.85, r, '#ffffff');
}

export function star(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const d = i % 2 ? r * 0.26 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.fill();
}

export interface HolderLook {
  readonly thing: Supply;
  /** Somebody stands there with it. */
  readonly filled: boolean;
  /** Somebody props the station up meanwhile. */
  readonly held: boolean;
  /** 0..1: how much it asks for it: more while nobody has learnt what it is for. */
  readonly wants: number;
  /** It was asked to do without. Seconds since; it shakes its head. */
  readonly refused: number;
  readonly calm: boolean;
}

/** The empty place at a station, in the shape of what it needs. `at`: its lower middle. */
export function drawHolder(ctx: Ctx, at: Point, scale: number, { thing, filled, held, wants, refused, calm }: HolderLook, time: number): void {
  const color = SUPPLY_COLOR[thing];
  const beat = calm ? 0.7 : 0.5 + 0.5 * Math.sin(time * 4);
  const shake = calm || refused > 0.5 ? 0 : Math.sin(refused * 44) * (0.5 - refused) * 2.4;
  ctx.save();
  ctx.translate(at.x + shake, at.y);
  ctx.scale(scale, scale);
  if (!filled) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    softGlow(ctx, 0, -5.4, 11, [255, 226, 170], (0.2 + 0.35 * beat) * wants);
    ctx.restore();
  }
  // Two hands of metal that hold nothing yet
  box(ctx, -7.2, -11.6, 14.4, 12.2, 2, INK);
  box(ctx, -6.6, -11, 13.2, 11, 1.6, '#1a2338');
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.7;
  if (!filled) ctx.setLineDash([1.9, 1.3]);
  ctx.lineDashOffset = calm ? 0 : -time * 3;
  ctx.strokeRect(-5.8, -10.2, 11.6, 9.4);
  ctx.setLineDash([]);
  if (filled) DRAWINGS[thing](ctx, time);
  else {
    drawShape(ctx, thing, { x: 0, y: -1.1 }, 1, color, 0.45 + 0.4 * beat);
  }
  if (held && !filled) {
    // Time runs slowly here: sand that hardly falls
    const y = 1.6;
    box(ctx, -3.4, y, 6.8, 1.2, 0.6, INK);
    box(ctx, -3, y + 0.25, 6 * (calm ? 0.5 : 0.35 + 0.3 * Math.abs(Math.sin(time * 0.8))), 0.7, 0.35, '#9fe8c8');
  }
  ctx.restore();
}

/** The crate a supply comes out of, its lower middle at `at`. There are always some more in it. */
export function drawCrate(ctx: Ctx, thing: Supply, at: Point, scale: number, time: number): void {
  const color = SUPPLY_COLOR[thing];
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(scale, scale);
  disc(ctx, 0, 0.2, 7.4, 1.6, 'rgba(5, 8, 18, 0.45)');
  box(ctx, -6.4, -6.6, 12.8, 6.6, 0.8, INK);
  box(ctx, -5.9, -6.2, 11.8, 2.6, 0.6, '#1b2338');
  for (const [x, y, turn] of [[-2.6, -3.4, -0.12], [2.7, -3.2, 0.14]] as const) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(0.74, 0.74);
    DRAWINGS[thing](ctx, time);
    ctx.restore();
  }
  box(ctx, -5.9, -4, 11.8, 3.6, 0.6, shade(color, -0.42));
  box(ctx, -5.9, -4, 11.8, 0.8, 0.4, shade(color, -0.12));
  drawShape(ctx, thing, { x: 0, y: -0.5 }, 0.36, '#ffffff', 0.9);
  ctx.restore();
}

const TOOL_MAT: Readonly<Partial<Record<Tool, string>>> = { megaphone: '#7a2f33', thermos: '#1f5b47', lock: '#6b4a14', chair: '#2c3a78', clock: '#6a4a22' };

/** The place a tool belongs to, with or without it. */
export function drawToolPlace(ctx: Ctx, tool: Tool, at: Point, scale: number, look: { readonly here: boolean; readonly cups?: number | undefined; readonly used?: boolean }, time: number): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(scale, scale);
  disc(ctx, 0, 0.3, 6.2, 2.2, INK);
  disc(ctx, 0, 0, 5.8, 1.9, TOOL_MAT[tool] ?? '#39435c');
  if (!look.here) drawShape(ctx, tool, { x: 0, y: 0 }, 1, '#8d9cc0', 0.35);
  else {
    if (tool === 'megaphone') {
      box(ctx, -0.6, -6, 1.2, 6, 0.3, '#93a2c6');
      ctx.translate(0, -4.4);
    }
    DRAWINGS[tool](ctx, time);
    if (tool === 'thermos' && look.cups !== undefined) for (let i = 0; i < 2; i++) disc(ctx, 3.8, -5 + i * 2.2, 0.8, 0.8, i < 2 - look.cups ? '#39435c' : '#ffd98a');
  }
  ctx.restore();
}

/** The little cupboard with the spare fuse next to the lift. `pulled` 0..1 of the time it takes. */
export function drawFuseBox(ctx: Ctx, at: Point, scale: number, { used, needed, pulled }: { readonly used: boolean; readonly needed: boolean; readonly pulled: number }, time: number): void {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(scale, scale);
  if (needed) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    softGlow(ctx, 0, -6, 13, [255, 214, 130], 0.5 + 0.3 * Math.sin(time * 4));
    ctx.restore();
  }
  box(ctx, -3.8, -11.6, 7.6, 11.6, 1, INK);
  box(ctx, -3.3, -11.1, 6.6, 10.6, 0.7, '#a63a35');
  box(ctx, -2.7, -10.4, 5.4, 9.2, 0.5, '#2a1418');
  if (used) drawShape(ctx, 'fuse', { x: 0, y: -1.5 }, 0.9, '#6b4a4e', 0.7);
  else {
    ctx.save();
    ctx.translate(clamp01(pulled) * 3, -1.5 - clamp01(pulled) * 1.2);
    ctx.scale(0.9, 0.9);
    DRAWINGS.fuse(ctx, time);
    ctx.restore();
  }
  ctx.restore();
}

/** Around the clock on the wall while the heavy one hangs there: how much longer it runs. */
export function drawHungClock(ctx: Ctx, at: Point, share: number, time: number, calm: boolean): void {
  const tick = calm ? 0 : Math.sin(time * 6) * 0.05;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(tick);
  for (const d of [-1, 1]) {
    disc(ctx, d * 3.6, -4, 1.7, 1.5, INK);
    disc(ctx, d * 3.6, -4, 1.3, 1.1, '#f5b83d');
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 4.7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#7a5a2a';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.strokeStyle = share < 0.3 ? '#ff8a5c' : '#ffd98a';
  ctx.beginPath();
  ctx.arc(0, 0, 4.7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp01(share));
  ctx.stroke();
  ctx.restore();
}

/** What is gone and has left its place: a chalk line, as after a crime. */
export function drawMissing(ctx: Ctx, thing: Loot | Tool, at: Point, scale: number): void {
  ctx.save();
  disc(ctx, at.x, at.y + 0.1, 4 * scale, 1.3 * scale, 'rgba(238, 242, 250, 0.16)');
  drawShape(ctx, thing, at, scale, '#eef2fa', 0.42);
  drawShape(ctx, thing, { x: at.x, y: at.y - 0.25 * scale }, scale * 0.86, '#1b2338', 0.9);
  ctx.restore();
}

/** Letters pressed onto the scene. `age` in seconds; it hangs in the air for a moment before it comes down. */
export function drawStamp(ctx: Ctx, text: string, at: Point, age: number, tone: 'good' | 'bad', unit: number, calm: boolean): void {
  const down = calm ? 1 : clamp01((age - 0.12) / 0.14);
  const size = Math.max(4.4, 15 / unit) * (1 + (1 - down) ** 2 * 1.3);
  const color = tone === 'good' ? '#45d69a' : '#ff8a5c';
  ctx.save();
  // Nothing of it runs over the wall
  const half = text.length * size * 0.36;
  ctx.translate(Math.min(98 - half, Math.max(2 + half, at.x)), at.y);
  ctx.rotate(-0.1);
  fade(ctx, Math.min(clamp01(age / 0.1), clamp01((2.1 - age) / 0.35)));
  box(ctx, -half - 1.2, -size * 0.82, half * 2 + 2.4, size * 1.6, size * 0.22, INK);
  box(ctx, -half - 0.6, -size * 0.72, half * 2 + 1.2, size * 1.4, size * 0.18, color);
  box(ctx, -half, -size * 0.6, half * 2, size * 1.16, size * 0.12, INK);
  write(ctx, text, 0, 0.1, { size, fill: color, align: 'center', weight: 800, family: FONT });
  ctx.restore();
}

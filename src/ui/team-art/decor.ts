import { FONT, box, disc, noise, shade, type Ctx } from '../scene/paint';
import { softGlow } from './light';
import type { Box } from './tags';
import { write } from './text';

const SHADOW = 'rgba(5, 8, 18, 0.45)';

export function plant(ctx: Ctx, x: number, y: number, s: number): void {
  disc(ctx, x, y, 3.6 * s, 1.2 * s, SHADOW);
  for (let i = 0; i < 9; i++) {
    ctx.save();
    ctx.translate(x, y - 3.4 * s);
    ctx.rotate(-Math.PI / 2 + (i - 4) * 0.34);
    disc(ctx, (3.2 + (i % 2) * 1.4) * s, 0, 3.1 * s, 0.95 * s, ['#2f6f58', '#3f8a68', '#4b9c74'][i % 3]!);
    ctx.restore();
  }
  box(ctx, x - 2.3 * s, y - 4 * s, 4.6 * s, 4 * s, 0.9 * s, '#b5694a');
  box(ctx, x - 2.7 * s, y - 4.4 * s, 5.4 * s, 1.3 * s, 0.5 * s, '#cf8160');
}

export function pizzaBox(ctx: Ctx, x: number, y: number, s: number, turn = -0.2): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(s, s);
  box(ctx, -4.2, -2.4, 8.4, 5.6, 0.5, 'rgba(5, 8, 18, 0.35)');
  box(ctx, -4, -3, 8, 6, 0.5, '#c9a67a');
  box(ctx, -3.4, -2.4, 6.8, 4.8, 0.3, '#e6caa1');
  ctx.fillStyle = '#f0a43c';
  ctx.beginPath();
  ctx.moveTo(-1.8, 1.8);
  ctx.lineTo(2.2, 1.2);
  ctx.lineTo(-0.4, -1.8);
  ctx.fill();
  disc(ctx, 0, 0.5, 0.5, 0.5, '#c94f3d');
  disc(ctx, 1, 0.9, 0.35, 0.35, '#c94f3d');
  ctx.restore();
}

export function umbrella(ctx: Ctx, x: number, y: number, s: number, turn: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(s, s);
  ctx.strokeStyle = '#e9d6b4';
  ctx.lineWidth = 0.7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(0, -10.4);
  ctx.quadraticCurveTo(0, -12, 1.3, -12);
  ctx.quadraticCurveTo(2.3, -11.8, 2.1, -10.8);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-1.9, -4, -1, -8.2);
  ctx.lineTo(1, -8.2);
  ctx.quadraticCurveTo(1.9, -4, 0, 0);
  ctx.fill();
  box(ctx, -0.2, -7.8, 0.4, 7, 0.2, shade(color, -0.25));
  box(ctx, -1.5, -5, 3, 0.8, 0.3, shade(color, 0.4));
  ctx.restore();
}

export interface DoorLook {
  /** Number or letter over the door. */
  readonly label: string;
  readonly color: string;
  /** 0 shut .. 1 wide open. */
  readonly open: number;
  readonly motion?: 'up' | 'down' | 'closing' | undefined;
  /** Draws whoever is in the cabin, clipped to the opening. Origin is the middle of the sill. */
  readonly inside?: (ctx: Ctx) => void;
}

/** The plate over its door. */
export function doorPlate(x: number, y: number, w: number, h: number): Box {
  const [wide, high] = [Math.max(6.4, w * 0.66), 4];
  return { x: x - wide / 2, y: y - h - 1.4 - high, w: wide, h: high };
}

/** An elevator with its frame. (x, y) is the middle of the sill, w and h the opening. */
export function elevator(ctx: Ctx, x: number, y: number, w: number, h: number, { label, color, open, motion, inside }: DoorLook): void {
  const left = x - w / 2;
  const top = y - h;
  // Frame in the colour of the floor
  box(ctx, left - 1.5, top - 1.5, w + 3, h + 1.5, 0.9, shade(color, -0.55));
  box(ctx, left - 1, top - 1, w + 2, h + 1, 0.7, color);
  box(ctx, left - 0.35, top - 0.35, w + 0.7, h + 0.35, 0.4, '#0b1020');
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, w, h);
  ctx.clip();
  if (open > 0.01) {
    const light = ctx.createLinearGradient(0, top, 0, y);
    light.addColorStop(0, '#fff1c4');
    light.addColorStop(0.75, '#e9b266');
    light.addColorStop(0.76, '#8a6242');
    light.addColorStop(1, '#6b4a34');
    ctx.fillStyle = light;
    ctx.fillRect(left, top, w, h);
    // Mirror and handrail
    box(ctx, left + w * 0.24, top + h * 0.16, w * 0.52, h * 0.4, 0.3, 'rgba(255, 255, 255, 0.4)');
    box(ctx, left, top + h * 0.62, w, 0.45, 0, '#8a6242');
    if (inside) {
      ctx.save();
      ctx.translate(x, y);
      inside(ctx);
      ctx.restore();
    }
  }
  const leaf = (w / 2) * (1 - open);
  for (const side of [-1, 1]) {
    const from = side < 0 ? left - (w / 2 - leaf) : x + (w / 2 - leaf);
    const steel = ctx.createLinearGradient(from, 0, from + w / 2, 0);
    steel.addColorStop(0, '#76849f');
    steel.addColorStop(0.45, '#b4c0d6');
    steel.addColorStop(1, '#8492ad');
    ctx.fillStyle = steel;
    ctx.fillRect(from, top, w / 2, h);
    box(ctx, side < 0 ? from + w / 2 - 0.25 : from, top, 0.25, h, 0, '#3c4a66');
    box(ctx, from + w * 0.1, top + h * 0.12, w * 0.3, h * 0.76, 0.3, 'rgba(255, 255, 255, 0.1)');
  }
  ctx.restore();
  box(ctx, left - 1, y - 0.3, w + 2, 0.9, 0.2, '#d9dfec');
  // Plate over the door: number, direction, places taken. Where the lift has a display of its own there is none
  if (label === '') return;
  const { y: py, w: plateW, h: plateH } = doorPlate(x, y, w, h);
  box(ctx, x - plateW / 2, py, plateW, plateH, 0.8, '#0b1020');
  const line = py + 2.15;
  write(ctx, label, motion ? x - plateW * 0.2 : x, line, { size: 3.4, fill: color, align: 'center', weight: 800, family: FONT });
  if (motion) arrows(ctx, x + plateW * 0.24, line - 0.1, motion);
}

function arrows(ctx: Ctx, x: number, y: number, motion: 'up' | 'down' | 'closing'): void {
  ctx.fillStyle = '#ffb84d';
  ctx.beginPath();
  if (motion === 'closing') {
    for (const d of [-1, 1]) {
      ctx.moveTo(x + d * 0.15, y);
      ctx.lineTo(x + d * 1.15, y - 0.8);
      ctx.lineTo(x + d * 1.15, y + 0.8);
    }
  } else {
    const d = motion === 'up' ? -1 : 1;
    ctx.moveTo(x, y + d * 0.9);
    ctx.lineTo(x + 1.05, y - d * 0.7);
    ctx.lineTo(x - 1.05, y - d * 0.7);
  }
  ctx.fill();
}

/** Light a lamp or an open door throws on the floor. */
export function floorLight(ctx: Ctx, x: number, y: number, r: number, strength: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.translate(x, y);
  ctx.scale(1, 0.55);
  softGlow(ctx, 0, 0, r, [255, 196, 110], strength);
  ctx.restore();
}

/** Fine grain that keeps a large floor from looking like plastic. */
export function speckle(ctx: Ctx, x: number, y: number, w: number, h: number, count: number, colors: readonly string[]): void {
  for (let i = 0; i < count; i++) {
    const r = 0.12 + noise(i, 141) * 0.3;
    disc(ctx, x + noise(i, 142) * w, y + noise(i, 143) * h, r, r * 0.7, colors[i % colors.length]!);
  }
}

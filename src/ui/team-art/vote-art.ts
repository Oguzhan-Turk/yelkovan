import type { Point } from '../../engine';
import type { Tool } from '../../team/things';
import { box, clamp01, disc, fade, shade, type Ctx } from '../scene/paint';
import { softGlow } from './light';
import { drawThing } from './things-art';

/** Votes that are taken on foot (docs/game-design-faz-12.md §2b): who stands where is the whole ballot. */

export interface Voter {
  readonly at: Point;
  readonly color: string;
}

/**
 * A ring on the floor made of one arc for each who stands there, in the colour they wear, and a thin line
 * from each to the middle: how many they are is seen, not counted. Without anybody it is a faint outline.
 */
export function drawRing(ctx: Ctx, at: Point, rx: number, ry: number, voters: readonly Voter[], strength: number, time: number, pending = 0): void {
  const n = voters.length;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.lineCap = 'round';
  if (pending > 0) {
    // Somebody is making up their mind: it closes as long as they stay
    ctx.strokeStyle = `rgba(255, 207, 107, ${0.9 * strength})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx + 1.5, ry + 0.8, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pending);
    ctx.stroke();
  }
  if (n === 0) {
    ctx.strokeStyle = `rgba(255, 236, 200, ${(0.26 + 0.12 * Math.sin(time * 2.4)) * strength})`;
    ctx.lineWidth = 0.6;
    ctx.setLineDash([1.6, 1.8]);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.fillStyle = `rgba(255, 226, 160, ${0.06 * n * strength})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  // Arcs share the ring in the order in which people stand around it
  const half = Math.PI / n - (n > 1 ? 0.12 : 0.02);
  const turns = voters.map((v) => ({ v, turn: Math.atan2((v.at.y - at.y) / ry, (v.at.x - at.x) / rx) })).sort((a, b) => a.turn - b.turn);
  const first = turns[0]!.turn;
  turns.forEach(({ v, turn }, i) => {
    const a = n === 1 ? turn : first + (i * Math.PI * 2) / n;
    for (const [width, ink] of [[1.2 + n * 0.22, 'rgba(12, 17, 28, 0.6)'], [0.6 + n * 0.2, shade(v.color, 0.35)]] as const) {
      ctx.save();
      fade(ctx, clamp01(strength));
      ctx.strokeStyle = ink;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, a - half, a + half);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    fade(ctx, 0.6 * clamp01(strength));
    ctx.strokeStyle = shade(v.color, 0.35);
    // A leash: it stays on whoever was meant, wherever either of them goes
    const [dx, dy] = [v.at.x - at.x, v.at.y - at.y];
    const out = Math.hypot(dx / rx, dy / ry);
    ctx.lineWidth = out > 1 ? 0.9 : 0.5;
    ctx.beginPath();
    ctx.moveTo(dx * (out > 1 ? 1 : 0.8), dy * (out > 1 ? 1 : 0.8));
    if (out > 1) ctx.quadraticCurveTo(dx * 0.55, dy * 0.55 + 2.4, dx / out, dy / out);
    else ctx.lineTo(dx * 0.35, dy * 0.35);
    ctx.stroke();
    if (out > 1) disc(ctx, dx, dy, 1.3, 0.6, shade(v.color, 0.35));
    ctx.restore();
  });
  ctx.restore();
}

const SLANT = -0.42;
/** The morning comes in through the windows and lies on the floor up to `edge`: when it reaches the wall, time is up. */
export function drawSunlight(ctx: Ctx, edge: number, strength: number): void {
  const [top, bottom] = [28.5, 98.8];
  ctx.save();
  ctx.beginPath();
  ctx.rect(1, top, 98, bottom - top);
  ctx.clip();
  ctx.globalCompositeOperation = 'screen';
  // Sheared once, so that everything in it is upright and lies the way the sun does
  ctx.transform(1, 0, SLANT, 1, edge - 100 - 17 * SLANT, 0);
  for (let i = 0; i < 8; i++) {
    const g = ctx.createLinearGradient(-40, 0, 100, 0);
    g.addColorStop(0, `rgba(255, 170, 100, ${0.2 * strength})`);
    g.addColorStop(0.85, `rgba(255, 184, 104, ${0.3 * strength})`);
    g.addColorStop(1, `rgba(255, 200, 116, ${0.52 * strength})`);
    ctx.fillStyle = g;
    ctx.fillRect(100 - (i + 1) * 17, top, 15.8, bottom - top);
  }
  const rim = ctx.createLinearGradient(100, 0, 103, 0);
  rim.addColorStop(0, `rgba(255, 200, 116, ${0.4 * strength})`);
  rim.addColorStop(1, 'rgba(255, 190, 110, 0)');
  ctx.fillStyle = rim;
  ctx.fillRect(99, top, 4, bottom - top);
  ctx.restore();
}

const HEAD_Y = -12.9;
/**
 * The hood of somebody's own hoodie, up, with their face in it; feet at the origin, drawn over them.
 * `fallen` 0..1; a little below 0 it is lifted first.
 */
export function drawHood(ctx: Ctx, hoodie: string, fallen: number): void {
  if (fallen >= 1) return;
  const down = Math.max(0, fallen);
  ctx.save();
  ctx.translate(0, HEAD_Y + down * 5.4 + Math.min(0, fallen) * 3);
  ctx.scale(1 + down * 0.08, 1 - down * 0.62);
  const shape = (grow: number): void => {
    ctx.beginPath();
    ctx.moveTo(-5 - grow, 4.7 + grow * 0.5);
    ctx.quadraticCurveTo(-6.5 - grow, -3.2, -1.7, -5.7 - grow);
    ctx.quadraticCurveTo(0.4, -6.9 - grow, 2.2, -5.5 - grow);
    ctx.quadraticCurveTo(6.5 + grow, -3.2, 5 + grow, 4.7 + grow * 0.5);
    ctx.quadraticCurveTo(0, 6.4 + grow, -5 - grow, 4.7 + grow * 0.5);
    ctx.closePath();
  };
  // Open in front: the face stays free
  for (const [grow, color, rx, ry] of [[0, shade(hoodie, -0.28), 3.75, 3.7], [-0.45, shade(hoodie, 0.06), 4.25, 4.2]] as const) {
    ctx.fillStyle = color;
    shape(grow);
    ctx.moveTo(rx, 1.2);
    ctx.ellipse(0, 1.2, rx, ry * (1 - down * 0.5), 0, 0, Math.PI * 2);
    ctx.fill('evenodd');
  }
  ctx.restore();
}

/** One of the three things of the morning on its stand. `won`: 0..1 while it is lifted, null while nothing is decided. */
export function drawOffer(ctx: Ctx, tool: Tool, at: Point, { risen, won }: { /** 0..1 of coming up out of the floor, and of going back down for those nobody wanted. */ readonly risen: number; readonly won: number | null }, time: number): void {
  if (risen <= 0) return;
  const lift = won === null ? 0 : won * 5;
  ctx.save();
  ctx.translate(at.x, at.y - 2);
  disc(ctx, 0, 0.6, 5.6, 1.9, 'rgba(5, 8, 18, 0.4)');
  ctx.beginPath();
  ctx.rect(-14, -40, 28, 41.4);
  ctx.clip();
  ctx.translate(0, (1 - risen) * 17);
  box(ctx, -4.6, -4.4, 9.2, 5.6, 0.8, '#0c111c');
  box(ctx, -4.2, -4, 8.4, 5, 0.6, '#6b4f8a');
  box(ctx, -5.2, -5.6, 10.4, 2, 0.7, '#0c111c');
  box(ctx, -4.9, -5.3, 9.8, 1.4, 0.5, '#a386c9');
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  softGlow(ctx, 0, -10 - lift, 11 + lift, [255, 214, 140], 0.4 + 0.6 * (won ?? 0));
  ctx.restore();
  drawThing(ctx, tool, { x: 0, y: -5 - lift }, 0.95, time);
  ctx.restore();
}

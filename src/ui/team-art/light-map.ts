import type { Point } from '../../engine';
import { clamp01, rgba, type Ctx, type Rgb } from '../scene/paint';

/**
 * How much light falls where, painted over a finished picture by multiplying: nothing gets brighter than
 * it was drawn, and where no lamp is all of it goes dark together. It is what keeps the brightest place a
 * single one (docs/yonetmen.md §2). Light is soft, so a picture of it needs few pixels.
 */
export class LightMap {
  private readonly canvas = document.createElement('canvas');
  private readonly own = this.canvas.getContext('2d');

  /** `scale`, `x`, `y`: as the target has them, in its pixels; `coarse`: of those for one of ours. */
  begin(width: number, height: number, scale: number, x: number, y: number, ambient: Rgb, coarse: number): void {
    const { own, canvas } = this;
    if (!own) return;
    const [w, h] = [Math.max(1, Math.ceil(width / coarse)), Math.max(1, Math.ceil(height / coarse))];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    own.setTransform(1, 0, 0, 1, 0, 0);
    own.globalCompositeOperation = 'source-over';
    own.fillStyle = rgba(ambient);
    own.fillRect(0, 0, w, h);
    own.setTransform(scale / coarse, 0, 0, scale / coarse, x / coarse, y / coarse);
  }

  /** Exactly this much in a rectangle, whatever was there. */
  set(x: number, y: number, w: number, h: number, color: Rgb): void {
    const { own } = this;
    if (!own) return;
    own.globalCompositeOperation = 'source-over';
    own.fillStyle = rgba(color);
    own.fillRect(x, y, w, h);
  }

  /** A lamp: what is there already gets lighter. */
  pool(x: number, y: number, rx: number, ry: number, color: Rgb, strength: number): void {
    const { own } = this;
    if (!own || strength <= 0) return;
    own.save();
    own.globalCompositeOperation = 'lighter';
    own.translate(x, y);
    own.scale(rx, ry);
    const g = own.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [at, share] of [[0, 1], [0.35, 0.72], [0.7, 0.24], [1, 0]] as const) g.addColorStop(at, rgba(color, clamp01(strength) * share));
    own.fillStyle = g;
    own.fillRect(-1, -1, 2, 2);
    own.restore();
  }

  /** Light through an opening, strongest at `from` and gone at `to`. */
  shaft(points: readonly (readonly [number, number])[], from: Point, to: Point, color: Rgb, strength: number): void {
    const { own } = this;
    if (!own || strength <= 0) return;
    const g = own.createLinearGradient(from.x, from.y, to.x, to.y);
    for (const [at, share] of [[0, 1], [0.5, 0.5], [1, 0]] as const) g.addColorStop(at, rgba(color, clamp01(strength) * share));
    own.globalCompositeOperation = 'lighter';
    own.fillStyle = g;
    own.beginPath();
    for (const [x, y] of points) own.lineTo(x, y);
    own.fill();
  }

  fall(target: Ctx): void {
    target.save();
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.globalCompositeOperation = 'multiply';
    target.imageSmoothingEnabled = true;
    target.drawImage(this.canvas, 0, 0, target.canvas.width, target.canvas.height);
    target.restore();
  }
}

/** 0..1 between two moments, slow at both ends. */
export const ease = (t: number, from: number, to: number): number => {
  const s = clamp01((t - from) / (to - from));
  return s * s * (3 - 2 * s);
};

/** Reads a list of [moment, value], smooth in between. */
export function along(keys: readonly (readonly [number, number])[], t: number): number {
  const next = keys.findIndex(([at]) => at > t);
  if (next === 0) return keys[0]![1];
  if (next < 0) return keys.at(-1)![1];
  const [a, b] = [keys[next - 1]!, keys[next]!];
  return a[1] + (b[1] - a[1]) * ease(t, a[0], b[0]);
}

import type { Ctx } from '../scene/paint';

/** Enough for one scene and its neighbours; the oldest makes room for a new one. */
const LIMIT = 24;
const layers = new Map<string, HTMLCanvasElement>();

/**
 * Draws something that never moves once, into an offscreen canvas as dense as the target, and
 * copies it from then on. `key` must name everything the drawing depends on.
 */
export function layer(ctx: Ctx, key: string, x: number, y: number, w: number, h: number, draw: (ctx: Ctx) => void): void {
  const { a, b } = ctx.getTransform();
  const scale = Math.hypot(a, b);
  const id = `${key}|${x},${y},${w},${h}@${scale.toFixed(4)}`;
  // On whole pixels, or copying it would soften every edge.
  const [left, top] = [Math.floor(x * scale) / scale, Math.floor(y * scale) / scale];
  let canvas = layers.get(id);
  if (canvas) {
    layers.delete(id);
  } else {
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(w * scale) + 1);
    canvas.height = Math.max(1, Math.ceil(h * scale) + 1);
    const own = canvas.getContext('2d')!;
    own.scale(scale, scale);
    own.translate(-left, -top);
    draw(own);
    const oldest = layers.keys().next().value;
    if (layers.size >= LIMIT && oldest !== undefined) layers.delete(oldest);
  }
  layers.set(id, canvas);
  ctx.drawImage(canvas, left, top, canvas.width / scale, canvas.height / scale);
}

/** Forgets every cached picture, for when the mode is left. */
export function dropLayers(): void {
  layers.clear();
}

let veil: HTMLCanvasElement | null = null;

/** Pixels per side of the darkness: it is all soft edges, so a coarse one looks the same. */
const VEIL_SIDE = 160;

export interface LightPool {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  /** 0..1, how much of the dark it takes away. */
  readonly strength: number;
}

/** Darkness over a 100×100 room with holes where there is light. */
export function drawVeil(ctx: Ctx, color: string, pools: readonly LightPool[]): void {
  veil ??= document.createElement('canvas');
  if (veil.width !== VEIL_SIDE) veil.width = veil.height = VEIL_SIDE;
  const own = veil.getContext('2d')!;
  own.setTransform(VEIL_SIDE / 100, 0, 0, VEIL_SIDE / 100, 0, 0);
  own.globalCompositeOperation = 'copy';
  own.fillStyle = color;
  own.fillRect(0, 0, 100, 100);
  own.globalCompositeOperation = 'destination-out';
  for (const { x, y, r, strength } of pools) {
    const hole = own.createRadialGradient(x, y, r * 0.15, x, y, r);
    hole.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
    hole.addColorStop(0.55, `rgba(0, 0, 0, ${strength * 0.6})`);
    hole.addColorStop(1, 'rgba(0, 0, 0, 0)');
    own.fillStyle = hole;
    own.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(veil, 0, 0, 100, 100);
  ctx.restore();
}

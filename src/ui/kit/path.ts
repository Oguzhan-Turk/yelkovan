/** Shapes of the character kit, in its own units: a hundred of them reach from the feet to the top of the head. */

export type At = readonly [x: number, y: number];
export type Warp = (x: number, y: number) => At;

type Step = readonly [command: string, numbers: readonly number[]];
const parsed = new Map<string, readonly Step[]>();

/** Only what the kit writes: M, L, Q, C and Z, all of them absolute, so that every pair of numbers is a point. */
function stepsOf(d: string): readonly Step[] {
  let steps = parsed.get(d);
  if (!steps) {
    steps = [...d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)].map(([, command, rest]): Step => [command!, (rest!.match(/-?\d*\.?\d+/g) ?? []).map(Number)]);
    // What is written anew in every frame must not pile up
    if (parsed.size > 600) parsed.clear();
    parsed.set(d, steps);
  }
  return steps;
}

const drawn = new Map<string, Path2D>();

/** A shape that is always the same. */
export function shape(d: string): Path2D {
  let path = drawn.get(d);
  if (!path) drawn.set(d, (path = new Path2D(d)));
  return path;
}

/** A shape written on the spot, for what moves. */
export const once = (d: string): Path2D => new Path2D(d);

/** Goes on with a path, every point of it put somewhere else. */
export function follow(path: Path2D, d: string, warp: Warp): Path2D {
  for (const [command, n] of stepsOf(d)) {
    const p: number[] = [];
    for (let i = 0; i + 1 < n.length; i += 2) p.push(...warp(n[i]!, n[i + 1]!));
    if (command === 'M') path.moveTo(p[0]!, p[1]!);
    else if (command === 'L') for (let i = 0; i < p.length; i += 2) path.lineTo(p[i]!, p[i + 1]!);
    else if (command === 'Q') for (let i = 0; i < p.length; i += 4) path.quadraticCurveTo(p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!);
    else if (command === 'C') for (let i = 0; i < p.length; i += 6) path.bezierCurveTo(p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!, p[i + 4]!, p[i + 5]!);
    else path.closePath();
  }
  return path;
}

/** A shape with every one of its points put somewhere else: around a head that has turned, or along an arm. */
export const warped = (d: string, warp: Warp): Path2D => follow(new Path2D(), d, warp);

/** Moved to (x, y), turned, and as many times as large; `sx` below 0 mirrors it. */
export function placed(x: number, y: number, turn = 0, sx = 1, sy = Math.abs(sx)): Warp {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return (px, py) => [x + px * sx * cos - py * sy * sin, y + px * sx * sin + py * sy * cos];
}

export function ell(x: number, y: number, rx: number, ry: number, turn = 0): Path2D {
  const path = new Path2D();
  path.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), turn, 0, Math.PI * 2);
  return path;
}

/** A box with round corners; one radius for each, from the upper left on, where they differ. */
export function box(x: number, y: number, w: number, h: number, r: number | readonly [number, number, number, number]): Path2D {
  const most = Math.min(w, h) / 2;
  const [a, b, c, d] = (typeof r === 'number' ? [r, r, r, r] : r).map((v) => Math.min(v, most)) as [number, number, number, number];
  const path = new Path2D();
  path.moveTo(x + a, y);
  path.arcTo(x + w, y, x + w, y + h, b);
  path.arcTo(x + w, y + h, x, y + h, c);
  path.arcTo(x, y + h, x, y, d);
  path.arcTo(x, y, x + w, y, a);
  path.closePath();
  return path;
}

/** From one joint to the next, as thick as `r1` there and `r2` here. */
export function capsule([x1, y1]: At, [x2, y2]: At, r1: number, r2 = r1): Path2D {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const path = new Path2D();
  path.arc(x1, y1, r1, a + Math.PI / 2, a - Math.PI / 2);
  path.arc(x2, y2, r2, a - Math.PI / 2, a + Math.PI / 2);
  path.closePath();
  return path;
}

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const between = (a: At, b: At, t: number): At => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** Slow, quick, slow: 0..1 while `t` goes from `from` to `to`. */
export const ease = (t: number, from = 0, to = 1): number => {
  const k = clamp01((t - from) / (to - from));
  return k * k * (3 - 2 * k);
};

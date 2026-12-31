import { clampToBox, distance, type Box, type Point } from '../engine';

/**
 * Ways around furniture. The server knows of none: each client keeps its own character out of it,
 * and so do the co-workers (colleague.ts), who walk like anybody else.
 */
export interface Area {
  readonly box: Box;
  readonly obstacles: readonly Box[];
}

export const isInside = ({ x, y }: Point, { x: left, y: top, w, h }: Box): boolean => x > left && x < left + w && y > top && y < top + h;

/** Whether the straight way between two points leads through a box. */
export function crosses(from: Point, to: Point, { x, y, w, h }: Box): boolean {
  let [enter, leave] = [0, 1];
  for (const [start, delta, low, high] of [[from.x, to.x - from.x, x, x + w], [from.y, to.y - from.y, y, y + h]] as const) {
    if (Math.abs(delta) < 1e-9) {
      if (start <= low || start >= high) return false;
      continue;
    }
    const [a, b] = [(low - start) / delta, (high - start) / delta];
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return leave - enter > 1e-6;
}

const MARGIN = 0.6;

/** The shortest way around the furniture: corners to walk to, the goal last. */
export function routeTo(from: Point, goal: Point, { box, obstacles }: Area): Point[] {
  const free = (a: Point, b: Point): boolean => !obstacles.some((o) => !isInside(a, o) && crosses(a, b, o));
  const target = outside(goal, obstacles, box);
  if (free(from, target)) return [target];
  const corners = obstacles
    .flatMap(({ x, y, w, h }) => [x - MARGIN, x + w + MARGIN].flatMap((cx) => [y - MARGIN, y + h + MARGIN].map((cy) => ({ x: cx, y: cy }))))
    .filter((p) => p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h && !obstacles.some((o) => isInside(p, o)));
  const nodes = [from, ...corners, target];
  const cost = nodes.map((_, i) => (i === 0 ? 0 : Infinity));
  const before = nodes.map(() => -1);
  const open = new Set(nodes.keys());
  while (open.size > 0) {
    const i = [...open].reduce((a, b) => (cost[b]! < cost[a]! ? b : a));
    open.delete(i);
    if (cost[i] === Infinity || i === nodes.length - 1) break;
    for (const j of open) {
      const via = cost[i]! + distance(nodes[i]!, nodes[j]!);
      if (via < cost[j]! && free(nodes[i]!, nodes[j]!)) {
        cost[j] = via;
        before[j] = i;
      }
    }
  }
  if (cost.at(-1) === Infinity) return [target];
  const route: Point[] = [];
  for (let i = nodes.length - 1; i > 0; i = before[i]!) route.unshift(nodes[i]!);
  return route;
}

/**
 * The nearest spot next to the furniture for a point inside it: for whoever taps on the sofa,
 * and for whoever the server, which knows of no furniture, has put there.
 */
export function outside(point: Point, obstacles: readonly Box[], room: Box): Point {
  if (!obstacles.some((o) => isInside(point, o))) return point;
  const { x, y } = clampToBox(point, room);
  // Pieces may touch each other: next to one can be inside another, and then a corner is closest.
  const edges = obstacles.flatMap((o) => [{ x: o.x - MARGIN, y }, { x: o.x + o.w + MARGIN, y }, { x, y: o.y - MARGIN }, { x, y: o.y + o.h + MARGIN }]);
  let best: Point | null = null;
  for (const p of [{ x, y }, ...edges, ...cornersOf(obstacles)]) {
    if (best && distance(p, point) >= distance(best, point)) continue;
    if (isIn(p, room) && !obstacles.some((o) => isInside(p, o))) best = p;
  }
  return best ?? { x, y };
}

const isIn = ({ x, y }: Point, room: Box): boolean => x >= room.x && x <= room.x + room.w && y >= room.y && y <= room.y + room.h;

/** Where the edges of all pieces cross. */
function cornersOf(obstacles: readonly Box[]): readonly Point[] {
  let corners = crossings.get(obstacles);
  if (!corners) {
    const xs = obstacles.flatMap((o) => [o.x - MARGIN, o.x + o.w + MARGIN]);
    const ys = obstacles.flatMap((o) => [o.y - MARGIN, o.y + o.h + MARGIN]);
    corners = xs.flatMap((x) => ys.map((y) => ({ x, y })));
    crossings.set(obstacles, corners);
  }
  return corners;
}
const crossings = new WeakMap<readonly Box[], readonly Point[]>();

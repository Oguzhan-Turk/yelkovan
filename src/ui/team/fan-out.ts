import type { Point } from '../../engine';

/** Whoever has just arrived stands apart for this long, then goes where they really are. */
const APART_SECONDS = 1;
const RETURN_SECONDS = 0.5;
const ROUNDS = 12;
const STILL: Point = { x: 0, y: 0 };

/** How much of the way aside somebody still stands, `age` seconds after they appeared. */
export const apart = (age: number): number => Math.min(1, Math.max(0, 1 - (age - APART_SECONDS) / RETURN_SECONDS));

/** Whoever has stood for this long, in seconds, is not only passing. */
const STANDS_SECONDS = 0.35;
const EASE = 6;
/** Standing behind somebody hides nearly as much as standing where they are: only aside helps. */
const BEHIND = 0.55;

/**
 * Those who stand on one another's feet stay apart in the picture for as long as they stand there, and glide back to
 * where they really are when they go. Whoever is new is in their place at once. `fixed`: as in `fanOut`.
 */
export class Spread {
  private readonly known = new Map<number, { spot: Point; stood: number; off: Point }>();

  clear(): void {
    this.known.clear();
  }

  follow(spots: ReadonlyMap<number, Point>, fixed: ReadonlySet<number>, gap: number, dt: number, calm = false): ReadonlyMap<number, Point> {
    const { known } = this;
    const fresh = new Set<number>();
    for (const id of known.keys()) if (!spots.has(id)) known.delete(id);
    for (const [id, spot] of spots) {
      const was = known.get(id);
      if (!was) {
        known.set(id, { spot, stood: Infinity, off: STILL });
        fresh.add(id);
      } else {
        was.stood = Math.hypot(spot.x - was.spot.x, spot.y - was.spot.y) > 0.02 ? 0 : was.stood + dt;
        was.spot = spot;
      }
    }
    const standing = new Map([...spots].filter(([id]) => known.get(id)!.stood >= STANDS_SECONDS));
    const goals = fanOut(standing, fixed, gap, BEHIND);
    const ease = 1 - Math.exp(-dt * EASE);
    for (const [id, one] of known) {
      const goal = goals.get(id) ?? STILL;
      const part = calm || fresh.has(id) ? 1 : ease;
      const [x, y] = [one.off.x + (goal.x - one.off.x) * part, one.off.y + (goal.y - one.off.y) * part];
      one.off = Math.hypot(x, y) < 0.01 ? STILL : { x, y };
    }
    return new Map([...known].flatMap(([id, { off }]) => (off === STILL ? [] : [[id, off] as const])));
  }
}

/**
 * How far to move people aside in the picture so that none hides another. Those in
 * `fixed` stay exactly where they are: a player must never be shown somewhere they cannot act
 * from, and whoever sits does not float off the sofa.
 */
export function fanOut(spots: ReadonlyMap<number, Point>, fixed: ReadonlySet<number>, gap: number, behind = 0.8): ReadonlyMap<number, Point> {
  const all = [...spots].map(([id, { x, y }]) => ({ id, x, y }));
  for (let round = 0; round < ROUNDS; round++) {
    let moved = false;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const [a, b] = [all[i]!, all[j]!];
        if (fixed.has(a.id) && fixed.has(b.id)) continue;
        // People are taller than wide, so the one behind is hidden already at a small distance.
        let [dx, dy] = [b.x - a.x, (b.y - a.y) * behind];
        const off = Math.hypot(dx, dy);
        if (off >= gap) continue;
        if (off < 0.01) [dx, dy] = [Math.cos(j * 2.4), Math.sin(j * 2.4)];
        const length = Math.hypot(dx, dy);
        const push = (gap - off) / length;
        const share = fixed.has(a.id) ? 0 : fixed.has(b.id) ? 1 : 0.5;
        a.x -= dx * push * share;
        a.y -= dy * push * share;
        b.x += dx * push * (1 - share);
        b.y += dy * push * (1 - share);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return new Map(all.map(({ id, x, y }) => {
    const from = spots.get(id)!;
    return [id, fixed.has(id) ? STILL : { x: x - from.x, y: y - from.y }];
  }));
}

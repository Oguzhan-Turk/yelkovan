import { distance, type Point } from '../../engine';

/**
 * Which co-workers have their name over their head. Most of the time none: a gear says that they are
 * not real, and the room stays a room. A name comes when somebody asks for it, or when it matters.
 */
export interface Colleague {
  readonly id: number;
  readonly at: Point;
  /** Has something to do with the viewer: the phone, a dance, a verdict. */
  readonly involved: boolean;
  /** On the way to the lift, for good. */
  readonly leaving: boolean;
}

/** `first`: before the names of others, because the viewer has asked for this one. */
export type Callout = 'name' | 'badge' | 'first';

/** From the viewer's own feet, for a figure of full size: closer than `near` the name comes, further than `far` it goes. */
const REACH = { near: 12.5, far: 16 } as const;
/** So many of those who are near, the nearest: in the middle of a chase it would be everybody. */
const AT_ONCE = 3;
const SECONDS = {
  /** Whoever comes or goes is introduced for this long. */
  greeting: 2.5,
  /** Nobody comes in during the first moments of a room: they were here before us. */
  settling: 1,
  /** A name that has nothing to say any more stays a little, so that none flickers. */
  lingers: 0.5,
  tapped: 3,
} as const;

export class Callouts {
  private readonly met = new Map<number, { readonly came: number; left: number; until: number; near: boolean }>();
  private openedAt: number | null = null;
  private tapped: { readonly id: number; readonly until: number } | null = null;

  /** Another room: everybody in it is old news. */
  clear(): void {
    this.met.clear();
    this.openedAt = null;
    this.tapped = null;
  }
  tap(id: number, now: number): void {
    this.tapped = { id, until: now + SECONDS.tapped };
  }

  /** `now` in seconds; `own`: the viewer's own figure, if there is one; `scale`: of the figures in this room. */
  follow(colleagues: readonly Colleague[], { now, own, scale, hovered }: { readonly now: number; readonly own: Point | null; readonly scale: number; readonly hovered: number | null }): ReadonlyMap<number, Callout> {
    this.openedAt ??= now;
    const there = new Set(colleagues.map(({ id }) => id));
    for (const id of this.met.keys()) if (!there.has(id)) this.met.delete(id);
    // Whoever is near already stays it for a little longer than the distance alone would say
    const away = (c: Colleague): number => (own === null ? Infinity : distance(c.at, own) / scale - (this.met.get(c.id)?.near ? REACH.far - REACH.near : 0));
    const near = new Set(colleagues.map((c) => ({ id: c.id, away: away(c) })).filter((c) => c.away <= REACH.near).sort((a, b) => a.away - b.away || a.id - b.id).slice(0, AT_ONCE).map(({ id }) => id));
    return new Map(colleagues.map(({ id, involved, leaving }) => {
      let known = this.met.get(id);
      if (!known) this.met.set(id, (known = { came: now - this.openedAt! < SECONDS.settling ? -Infinity : now, left: Infinity, until: -Infinity, near: false }));
      if (leaving && known.left === Infinity) known.left = now;
      known.near = near.has(id);
      const asked = hovered === id || (this.tapped?.id === id && now < this.tapped.until);
      const greets = now - known.came < SECONDS.greeting || (now >= known.left && now - known.left < SECONDS.greeting);
      if (asked || involved || known.near || greets) known.until = now + SECONDS.lingers;
      return [id, asked ? 'first' : now < known.until ? 'name' : 'badge'];
    }));
  }
}

/**
 * The places of the menu come on one after the other, once: the first time the home is seen
 * after a night has been played (docs/game-design-faz-9.md §10b).
 */

/** A place with a light of its own that has not been on yet, in the order they come on. */
const ORDER = ['lighthouse', 'daily', 'team', 'bottle'] as const;
export type Light = (typeof ORDER)[number];

/** From the page being there to the first light, from one light to the next, and how long one takes to come up. */
const WAIT_MS = 600;
const GAP_MS = 500;
const RISE_MS = 360;

export class Waking {
  private readonly starts: ReadonlyMap<Light, number>;

  /** `there`: which of them there are. `from`: when the page is there, in the time of performance.now(), like every `at`. */
  constructor(there: (light: Light) => boolean, from: number) {
    this.starts = new Map(ORDER.filter(there).map((light, i) => [light, from + WAIT_MS + i * GAP_MS]));
  }

  /** How brightly a place is lit, 0..1. */
  lightOf(light: Light, at: number): number {
    return Math.min(1, Math.max(0, (at - (this.starts.get(light) ?? -Infinity)) / RISE_MS));
  }

  /** Those that are still to come on, and in how many milliseconds. */
  ahead(at: number): (readonly [light: Light, inMs: number])[] {
    return [...this.starts].filter(([, start]) => start > at).map(([light, start]) => [light, start - at]);
  }
}

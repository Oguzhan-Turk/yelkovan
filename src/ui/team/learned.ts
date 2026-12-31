import { ACTIONS, type Action } from '../../engine';

/**
 * What this player knows by now: a key explains itself until it has been right so many times. Kept on the device,
 * beside the profile: it is about the hands in front of it, and no message carries it.
 */
export const TIMES = 2;
const NAME = 'nobetci.tuslar';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export class Learned {
  private readonly times = new Map<Action, number>();

  /** Without a place to keep it, or one that refuses, it is known for as long as the page is open. */
  constructor(private readonly store: () => Store) {
    try {
      const known: unknown = JSON.parse(this.store().getItem(NAME) ?? '{}');
      if (typeof known === 'object' && known !== null) for (const a of ACTIONS) {
        const n = (known as Record<string, unknown>)[a];
        if (typeof n === 'number' && Number.isInteger(n) && n > 0) this.times.set(a, Math.min(TIMES, n));
      }
    } catch {
      // Unreadable is the same as new
    }
  }

  knows(action: Action): boolean {
    return (this.times.get(action) ?? 0) >= TIMES;
  }

  /** It was the right one. */
  right(action: Action): void {
    if (this.knows(action)) return;
    this.times.set(action, (this.times.get(action) ?? 0) + 1);
    try {
      this.store().setItem(NAME, JSON.stringify(Object.fromEntries(this.times)));
    } catch {
      // A private window: next time it explains itself once more
    }
  }
}

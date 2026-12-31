import type { FlagSign } from '../team/flag';
import { readFlagOf } from '../team/glance';

/** The part of a BroadcastChannel that is needed here. */
export interface Wire {
  postMessage(value: unknown): void;
  addEventListener(type: 'message', hear: (event: MessageEvent<unknown>) => void): void;
}

/**
 * The flags of the buildings, as this browser heard of them last. One tab plays and another has the town open: what the one has
 * seen on the roof the other knows at once, and nobody asks the server for it.
 */
export class FlagNews {
  private readonly flags = new Map<string, FlagSign | null>();

  /** `onNews`: another tab has told us something we did not know. */
  constructor(private readonly wire: Wire | null, onNews: () => void) {
    wire?.addEventListener('message', ({ data }) => {
      const { building } = (typeof data === 'object' && data !== null ? data : {}) as { building?: unknown };
      const flag = readFlagOf(data);
      if (typeof building === 'string' && flag && this.keep(building, flag)) onNews();
    });
  }

  of(building: string): FlagSign | null {
    return this.flags.get(building) ?? null;
  }
  /** Heard from the server about a building one is not in. Whether it is news. */
  keep(building: string, said: FlagSign | null): boolean {
    // In one order, whoever has said it
    const flag = readFlagOf({ flag: said });
    if (JSON.stringify(this.of(building)) === JSON.stringify(flag)) return false;
    this.flags.set(building, flag);
    return true;
  }
  /** Seen in the building itself: the other tabs hear of it. */
  tell(building: string, flag: FlagSign): void {
    if (this.keep(building, flag)) this.wire?.postMessage({ building, flag });
  }
  forget(building: string): void {
    this.flags.delete(building);
  }
}

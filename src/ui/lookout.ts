import type { Glance } from '../team/glance';
import { GLANCE } from '../team/config';

/** What came of a question: null when nobody is there, 'gone' when there is no such building. Whoever cannot be reached throws. */
export type Seen = Glance | null | 'gone';

export interface LookoutOptions {
  readonly ask: (building: string) => Promise<Seen>;
  readonly now: () => number;
  readonly later: (act: () => void, ms: number) => unknown;
  readonly cancel: (timer: unknown) => void;
  /** Whether the page is seen. */
  readonly isSeen: () => boolean;
  readonly onChange: () => void;
}

/**
 * Looks out for the others while the town or the flat is on the screen: who is in the building right now. It knows the
 * rhythm (`GLANCE`), and nothing of pictures. What it does not know any more it does not say: a building one has stopped
 * asking about looks as if nobody were there.
 */
export class Lookout {
  private building: string | null = null;
  private glance: Glance | null = null;
  private heardAt = -Infinity;
  private askedAt = -Infinity;
  private stirredAt = -Infinity;
  /** No question before this. */
  private holdsUntil = -Infinity;
  private timer: unknown = null;
  /** The question that is on its way; an answer to an older one is not listened to. */
  private asking = 0;
  private isAsking = false;
  /** Buildings that are no more. They are not asked about again. */
  private readonly gone = new Set<string>();

  constructor(private readonly o: LookoutOptions) {}

  /** Who is there, as far as is known. */
  get now(): Glance | null {
    return this.glance;
  }

  /** One of the two places is on the screen, and this is the building across from it; null: another screen, or no building. */
  follow(building: string | null): void {
    if (building === this.building) return;
    // Out of another screen one comes back to the same building
    if (building !== null && building !== this.last) {
      this.forget();
      this.askedAt = -Infinity;
      this.asking += 1;
      this.isAsking = false;
    }
    this.building = building;
    if (building !== null) this.last = building;
    // From the town into the flat is no reason to ask again within the minute
    this.comeBack(GLANCE.everyMs);
  }
  private last: string | null = null;

  /** The player comes out of the building just now. The server may still take them for somebody in there. */
  left(): void {
    this.holdsUntil = this.o.now() + GLANCE.leftMs;
    // What was known is given up, so it is asked anew as soon as that is over
    this.askedAt = -Infinity;
    this.forget();
  }

  /** The page is seen again, or no longer. */
  looked(): void {
    this.comeBack(GLANCE.againMs);
  }

  /** A finger, a key, the mouse. */
  stirred(): void {
    const { now } = this.o;
    const wasIdle = now() - this.stirredAt >= GLANCE.idleMs;
    this.stirredAt = now();
    if (wasIdle) this.plan(GLANCE.everyMs);
  }

  /** Somebody looks at it anew: that is as good as a finger. */
  private comeBack(apart: number): void {
    if (this.isLooking) this.stirredAt = this.o.now();
    this.plan(apart);
  }

  private get isLooking(): boolean {
    return this.building !== null && !this.gone.has(this.building) && this.o.isSeen();
  }

  /** `apart`: how long after the last question the next one may come. */
  private plan(apart: number): void {
    if (this.timer !== null) this.o.cancel(this.timer);
    this.timer = null;
    if (!this.isLooking) return;
    const now = this.o.now();
    if (now - this.heardAt > GLANCE.freshMs) this.forget();
    if (this.isAsking) return;
    const wait = Math.max(this.askedAt + apart, this.holdsUntil) - now;
    if (wait > 0) this.timer = this.o.later(() => this.due(), wait);
    else this.due();
  }

  private due(): void {
    this.timer = null;
    if (!this.isLooking) return;
    // Nobody has been here for long. The next finger asks again
    if (this.o.now() - this.stirredAt >= GLANCE.idleMs) return this.forget();
    void this.question(this.building!);
  }

  private async question(building: string): Promise<void> {
    const mine = ++this.asking;
    this.askedAt = this.o.now();
    this.isAsking = true;
    let seen: Seen = null;
    try {
      seen = await this.o.ask(building);
    } catch {
      // Not reached: nothing is known, and nothing said about it
    }
    if (mine !== this.asking) return;
    this.isAsking = false;
    if (seen === 'gone') this.gone.add(building);
    this.hear(seen === 'gone' ? null : seen);
    this.plan(GLANCE.everyMs);
  }

  private hear(glance: Glance | null): void {
    this.heardAt = this.o.now();
    if (JSON.stringify(glance) === JSON.stringify(this.glance)) return;
    this.glance = glance;
    this.o.onChange();
  }
  private forget(): void {
    if (this.glance === null) return;
    this.glance = null;
    this.o.onChange();
  }
}

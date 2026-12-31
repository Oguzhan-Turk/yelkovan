/**
 * The support line on the wall of the waiting room, as it looks and sounds. Whoever is alone there
 * cannot start anything, and the way out of that is this phone: so it rings by itself, a few times
 * and further and further apart. Then it leaves it to its lamp. Seconds in, seconds out.
 */
export const LINE = {
  /** Alone for so long, then it rings for the first time. */
  first: 2.5,
  /** So long after each ring, the next one. After the last of them it has said what it had to say. */
  pauses: [20, 50],
  /** One ringing: two trills, and the little waves around the box. */
  rings: 1.3,
  /** While somebody holds it and nobody has picked up. */
  again: 1.5,
} as const;

export interface LineNow {
  /** There are too few of us to start. */
  readonly isAlone: boolean;
  /** Somebody holds it, and nobody has picked up yet. */
  readonly isHeld: boolean;
  /** We have used it before: once is enough. */
  readonly isKnown: boolean;
}

/** One visit, from coming into the building to leaving it: company that comes and goes does not wind it up again. */
export class SupportLine {
  private aloneSince: number | null = null;
  private heldSince: number | null = null;
  private times = 0;
  private lastAt = -Infinity;
  private askedAt = -Infinity;
  /** Seconds since it last began to ring, on the wall or in the ear of whoever holds it. Infinity: it is silent. */
  bell = Infinity;

  get isHeld(): boolean {
    return this.heldSince !== null;
  }

  /** Somebody has pressed a button that needs company: it rings now, whatever it has said before. */
  ring(time: number): void {
    if (this.heldSince === null) this.askedAt = time;
  }

  /** `time`: of a clock that may begin at 0. True when it begins to ring. */
  follow(time: number, { isAlone, isHeld, isKnown }: LineNow): boolean {
    const before = this.bell;
    this.aloneSince = isAlone && !isHeld ? (this.aloneSince ?? time) : null;
    this.heldSince = isHeld ? (this.heldSince ?? time) : null;
    if (this.heldSince !== null) {
      this.bell = (time - this.heldSince) % LINE.again;
      return this.bell < before;
    }
    this.bell = Infinity;
    if (this.aloneSince === null) return false;
    const most = isKnown ? 1 : 1 + LINE.pauses.length;
    const due = Math.max(this.aloneSince + LINE.first, this.lastAt + (LINE.pauses[this.times - 1] ?? 0));
    const isAsked = this.askedAt > this.lastAt;
    const begins = isAsked || (this.times < most && time >= due);
    if (begins) {
      if (!isAsked) this.times += 1;
      this.lastAt = time;
    }
    if (time - this.lastAt < LINE.rings) this.bell = time - this.lastAt;
    return begins;
  }
}

const NAME = 'nobetci.destek';

/** Whether this player has ever called somebody with it. Kept on the device, like what the keys do (learned.ts). By another name it is about another thing. */
export class LineUse {
  private isUsed = false;

  /** Without a place to keep it, or one that refuses, it is known for as long as the page is open. */
  constructor(private readonly store: () => Pick<Storage, 'getItem' | 'setItem'>, private readonly name = NAME) {
    try {
      this.isUsed = this.store().getItem(this.name) === '1';
    } catch {
      // Unreadable is the same as never
    }
  }

  get isKnown(): boolean {
    return this.isUsed;
  }

  /** A colleague has picked up. */
  answered(): void {
    if (this.isUsed) return;
    this.isUsed = true;
    try {
      this.store().setItem(this.name, '1');
    } catch {
      // A private window: next time it rings three times again
    }
  }
}

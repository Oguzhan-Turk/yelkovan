import { TEAM } from './config';

/** A bucket of tokens that fills up with time. */
export class Bucket {
  private tokens: number;
  constructor(
    private readonly perSecond: number,
    private readonly burst: number,
    private at: number,
  ) {
    this.tokens = burst;
  }

  /** Whether there is something to take, without taking it. */
  has(now: number): boolean {
    return Math.min(this.burst, this.tokens + (Math.max(0, now - this.at) / 1000) * this.perSecond) >= 1;
  }

  take(now: number): boolean {
    this.tokens = Math.min(this.burst, this.tokens + (Math.max(0, now - this.at) / 1000) * this.perSecond);
    this.at = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/** Decides for one connection how much is listened to. */
export class Gate {
  private readonly messages: Bucket;
  private readonly moves: Bucket;
  private bad = 0;

  constructor(now: number) {
    const { messages, moves } = TEAM.limits;
    this.messages = new Bucket(messages.perSecond, messages.burst, now);
    this.moves = new Bucket(moves.perSecond, moves.burst, now);
  }

  /** Before reading a message: whether there is room for one more. */
  admit(now: number): boolean {
    return this.messages.take(now) || this.reject();
  }
  /** Moves have a tighter limit of their own. */
  admitMove(now: number): boolean {
    return this.moves.take(now) || this.reject();
  }
  /** Notes a message that was dropped. Always false. */
  reject(): false {
    this.bad += 1;
    return false;
  }
  /** Notes a good message, which makes up for a bad one. */
  accept(): void {
    this.bad = Math.max(0, this.bad - 1);
  }
  /** Forgets what was dropped so far. */
  forgive(): void {
    this.bad = 0;
  }
  /** Too much rubbish: this is not one of our clients. */
  get exhausted(): boolean {
    return this.bad > TEAM.limits.patience;
  }
}

import type { Point } from '../../engine';
import type { Thing } from '../../team/things';

/**
 * Standing somewhere until something comes of it. Whoever leaves too early sees what they have left: the ring runs
 * empty where they stood, and the thing settles back. Pure: seconds in, a picture out.
 */

export interface Wait {
  /** 0..1 of the time it takes. */
  readonly share: number;
  /** What it is for, where that is a thing. */
  readonly thing: Thing | null;
}
interface Left extends Wait {
  readonly spot: Point;
  readonly at: number;
}

/** Less than this was only a stop on the way. */
const NOTICED = 0.12;
export const DRAIN_S = 0.55;

export class Waiting {
  private last: (Wait & { readonly spot: Point; readonly hands: Thing | null }) | null = null;
  private left: Left | null = null;

  clear(): void {
    this.last = this.left = null;
  }

  /** True in the moment in which somebody walks away from a ring that was not full. */
  follow(now: Wait | null, { spot, walking, hands }: { readonly spot: Point; readonly walking: boolean; readonly hands: Thing | null }, time: number): boolean {
    const { last } = this;
    // It has come after all, or was there already when they went
    if (this.left && hands !== null && hands === this.left.thing) this.left = null;
    this.last = now && { ...now, spot, hands };
    if (now !== null) {
      this.left = null;
      return false;
    }
    if (!last || !walking || last.share < NOTICED || last.hands !== hands) return false;
    this.left = { share: last.share, thing: last.thing, spot: last.spot, at: time };
    return true;
  }

  /** The ring that runs empty, and where; null when there is none. */
  drain(time: number): Left | null {
    const { left } = this;
    if (!left || time - left.at >= DRAIN_S) return null;
    return { ...left, share: left.share * (1 - (time - left.at) / DRAIN_S) };
  }

  /** 0..1: how far a thing has come out of its place. */
  risen(thing: Thing, time: number): number {
    if (this.last?.thing === thing) return this.last.share;
    const left = this.drain(time);
    return left?.thing === thing ? left.share : 0;
  }
}

import type { Loss } from '../../team/protocol';

/**
 * What a loss was, as a picture, and which of them are worth a number. A floor loses a little all the time:
 * each of those is seen where it happens, without a number, and the sum is shown once it is as much as one
 * alarm that nobody has answered.
 */
export type Cause = Loss['why'] | 'missed' | 'wrong';

/** Thousandths of a percent of the light. Below this a loss is only counted. */
export const SMALL = 60;
/** And so much has to come together until it is said. */
export const HEAP = 100;

export class Heap {
  private n = 0;
  private readonly causes = new Set<Cause>();

  clear(): void {
    this.n = 0;
    this.causes.clear();
  }

  /** Adds something small; the whole heap when it is large enough by now, and then there is a new one. */
  add(cause: Cause, n: number): { readonly n: number; readonly causes: readonly Cause[] } | null {
    this.n += n;
    this.causes.add(cause);
    if (this.n < HEAP) return null;
    const heap = { n: this.n, causes: [...this.causes] };
    this.clear();
    return heap;
  }
}

/** Only light is gathered, and never what we have done ourselves, nor an alarm that nobody came for: everybody has seen it burn down. */
export const isSmall = (cause: Cause, of: Loss['of'], n: number, own: boolean): boolean => of === 'meter' && !own && cause !== 'missed' && n < SMALL;

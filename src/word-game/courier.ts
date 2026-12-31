import type { Answer, Errand } from '../team/studio';

/** After so long a game is handed in once more, and again; then with the next errand, or when somebody calls `nudge`. */
export const RETRY_MS = [5_000, 30_000] as const;
/** Games that wait for a building that cannot be reached: more than an evening has. */
export const MOST = 60;

/** What must arrive: games, and the latest of `drawn`. */
export type Kept = Extract<Errand, { t: 'game' | 'drawn' }>;

export interface CourierOptions {
  /** Null: there is no such building any more. Throws when it cannot be reached. */
  readonly ask: (errand: Errand) => Promise<Answer | null>;
  /** Null when nothing came of it. */
  readonly tell: (errand: Errand, answer: Answer | null) => void;
  readonly later: (act: () => void, ms: number) => void;
  /** Writes down what still has to arrive, whenever that has changed. */
  readonly store: (kept: readonly Kept[]) => void;
}

/**
 * Carries what the studio has for its building, one thing after the other. The game never waits for it. A game that does not
 * arrive is tried again, and those after it stay behind it, for runs depend on the order; the building counts each only once,
 * so it does no harm when only its answer was lost. So is how far the words have come, of which the latest is enough.
 */
export class Courier {
  private readonly errands: Errand[] = [];
  private kept: readonly Kept[] = [];
  private tries = 0;
  private waits = false;
  private busy = false;
  private running: Promise<void> = Promise.resolve();
  constructor(private readonly options: CourierOptions) {}

  send(errand: Errand): void {
    if (errand.t === 'game' || errand.t === 'drawn') {
      this.keep([...(errand.t === 'drawn' ? this.kept.filter((e) => e.t !== 'drawn') : this.kept), errand]);
      this.again();
    } else if (errand.t !== 'look' || this.errands.at(-1)?.t !== 'look') this.errands.push(errand);
    void this.run();
  }
  /** What an earlier life of this studio could not deliver, from its store. */
  restore(kept: readonly Kept[]): void {
    this.kept = [...kept, ...this.kept];
    void this.run();
  }
  /** Tries at once whatever waits. Resolves when it has arrived, or has to wait again. */
  nudge(): Promise<void> {
    this.again();
    return this.run();
  }

  private keep(kept: readonly Kept[]): void {
    this.kept = kept.slice(-(MOST + 1));
    this.options.store(this.kept);
  }
  private run(): Promise<void> {
    if (!this.busy) {
      this.busy = true;
      this.running = this.carry();
    }
    return this.running;
  }
  private async carry(): Promise<void> {
    for (;;) {
      const held = this.waits ? undefined : this.kept[0];
      const errand = held ?? this.errands.shift();
      if (!errand) break;
      let answer: Answer | null = null;
      try {
        answer = await this.options.ask(errand);
        // The building is there: whatever waits for it may try at once
        this.again();
      } catch {
        if (held) {
          this.retry();
          continue;
        }
      }
      if (held) this.keep(this.kept.filter((e) => e !== held));
      this.options.tell(errand, answer);
    }
    this.busy = false;
  }
  private again(): void {
    this.tries = 0;
    this.waits = false;
  }
  private retry(): void {
    const ms = RETRY_MS[this.tries++];
    this.waits = true;
    if (ms !== undefined) this.options.later(() => { this.waits = false; void this.run(); }, ms);
  }
}

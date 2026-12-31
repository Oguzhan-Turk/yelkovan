import { HOME_SECRETS } from '../content/home-secrets';
import { HOME_OBJECTS, RARE_CHANCE, secretId, type HomeObject, type HomeObjectId } from '../meta/home-secrets';

/**
 * Which answer a poke gets, so that the picture behind the menu does not wear out
 * (docs/game-design-faz-9.md §9): decks, an order to begin with, something rare, and an end to
 * patience. Nothing here draws or knows the time by itself; the dice are thrown by the caller.
 */

/** 0..1, like Math.random. */
export type Dice = () => number;

export type Answer =
  | { readonly kind: 'reaction'; readonly id: string }
  /** It has had enough. */
  | { readonly kind: 'bored' };

/** Pokes further apart than this are not "in a row". */
const ROW_GAP_MS = 12_000;

interface Deck {
  /** Dealt since it was last shuffled. */
  readonly dealt: Set<string>;
  last: string | null;
  pokes: number;
}

export class Decks {
  private readonly decks = new Map<HomeObjectId, Deck>();
  /** What was poked last, how often without a break, and when. */
  private row = { on: '', count: 0, at: -Infinity };

  constructor(private readonly dice: Dice, private readonly found: () => readonly string[]) {}

  /**
   * `part`: which one of several, like the windows of the building; patience is counted for
   * each. `can`: whether a reaction is possible at this moment; one that is not stays in the deck.
   */
  poke(object: HomeObjectId, now: number, { part = '', can = () => true }: { part?: string; can?: (id: string) => boolean } = {}): Answer {
    const { patience, rare }: HomeObject = HOME_OBJECTS[object];
    if (this.push(`${object} ${part}`, now) > patience) {
      this.row.count = 0;
      return { kind: 'bored' };
    }
    const deck = this.deckOf(object);
    const id = rare && deck.pokes > 0 && deck.last !== rare && can(rare) && this.dice() < RARE_CHANCE ? rare : this.deal(object, deck, can);
    deck.last = id;
    deck.pokes += 1;
    return { kind: 'reaction', id };
  }

  /** Counts a poke that needs no answer from the deck, like the one that wakes a sleeping cat. */
  push(on: string, now: number): number {
    const again = this.row.on === on && now - this.row.at <= ROW_GAP_MS;
    this.row = { on, count: again ? this.row.count + 1 : 1, at: now };
    return this.row.count;
  }

  private deckOf(object: HomeObjectId): Deck {
    let deck = this.decks.get(object);
    if (!deck) {
      // Whoever has been here before does not begin at the beginning
      const pokes = this.found().filter((id) => id.startsWith(`${object}.`)).length;
      this.decks.set(object, (deck = { dealt: new Set(), last: null, pokes }));
    }
    return deck;
  }

  private deal(object: HomeObjectId, deck: Deck, can: (id: string) => boolean): string {
    const { reactions }: HomeObject = HOME_OBJECTS[object];
    const found = this.found();
    const open = reactions.filter(({ id, after, made }) => !made && (deck.pokes >= after || found.includes(secretId(object, id))) && can(id)).map((r) => r.id);
    let left = open.filter((id) => !deck.dealt.has(id));
    if (left.length === 0) {
      deck.dealt.clear();
      left = open;
    }
    // Not the same one twice, also where one deck ends and the next begins
    const other = left.filter((id) => id !== deck.last);
    if (other.length > 0) left = other;
    // The first card is always possible; without any other it has to do
    const id = left[pick(this.dice, left.length)] ?? reactions[0]!.id;
    deck.dealt.add(id);
    return id;
  }
}

const pick = (dice: Dice, count: number): number => Math.min(count - 1, Math.floor(dice() * count));

/** How likely the sea answers with a fish: more with every touch that brought none, and the last one is certain. */
const FISHES = [0.1, 0.2, 0.32, 0.48, 0.66, 0.8, 0.9, 1] as const;

/** Whether somebody jumps out of the water: one touch in three or four, and nobody can tell which. */
export class Leaps {
  private without = 0;

  constructor(private readonly dice: Dice) {}

  next(): boolean {
    const leaps = this.dice() < FISHES[this.without]!;
    this.without = leaps ? 0 : this.without + 1;
    return leaps;
  }

  /** One has jumped for another reason. */
  seen(): void {
    this.without = 0;
  }
}

export type Speaker = 'officeCat' | 'islandCat' | 'keeper';

/** Who says something, and what: one reaction in three or four, never the same line twice in a row. */
export class Chatter {
  private readonly heard = new Map<Speaker, { quiet: number; last: string | null }>();

  constructor(private readonly dice: Dice, private readonly found: () => readonly string[]) {}

  /** The line that goes with the next reaction, or null. `mute`: this one cannot be spoken over; what is due waits. */
  line(who: Speaker, mute = false): string | null {
    let state = this.heard.get(who);
    if (!state) {
      const isNew = !this.found().some((id) => id.startsWith(`${who}.`));
      this.heard.set(who, (state = { quiet: isNew ? 0 : pick(this.dice, 4), last: null }));
      // The very first thing it says is the simplest
      if (isNew && !mute) return this.say(state, HOME_SECRETS[who][0]);
    }
    if (state.quiet > 0) state.quiet -= 1;
    else if (!mute) {
      if (who === 'officeCat' && state.last !== HOME_SECRETS.officeCatRare && this.dice() < RARE_CHANCE) return this.say(state, HOME_SECRETS.officeCatRare);
      const { last } = state;
      const lines = HOME_SECRETS[who].filter((line) => line !== last);
      return this.say(state, lines[pick(this.dice, lines.length)]!);
    }
    return null;
  }

  private say(state: { quiet: number; last: string | null }, line: string): string {
    state.last = line;
    // Two or three without a word in between
    state.quiet = 2 + pick(this.dice, 2);
    return line;
  }
}

import { WORD_GAME, type Pace } from './config';
import { advance, left, narrator, other, type Game, type Id, type Team } from './rules';

/**
 * What a game leaves behind for the season's wall (docs/kelime-oyunu.md §11.1 and the end of §11.3): who told what number, who
 * opened what kind of card, whose darts pointed where at that moment. Pure, and read off the steps of a game: `follow` gets
 * the game before and after each. No word, no place of a card and nothing of the key is in it.
 */
export const KINDS = ['own', 'rival', 'none', 'cat'] as const;
export type Kind = (typeof KINDS)[number];

export interface TalliedClue {
  readonly by: Id;
  readonly number: number;
  /** How long they thought, while they were connected. */
  readonly ms: number;
  /** Guessers whose first dart after it was on a word of their own team. */
  readonly firsts: readonly Id[];
}
export interface TalliedCard {
  /** Which of the clues it came after. */
  readonly clue: number;
  readonly by: Id;
  readonly kind: Kind;
  readonly alone: boolean;
  /** A wrong one: who had pointed at a word of their own team instead. */
  readonly others: readonly Id[];
  /** A wrong one: whose dart was there first, when others had followed it. */
  readonly guide: Id | null;
}
export interface TalliedPerson {
  readonly id: Id;
  readonly team: Team;
  /** Darts taken back and thrown at another word. */
  readonly moved: number;
  /** Walkers they have sent back. */
  readonly stops: number;
  /** In a game with a glass: right words they opened with the last of the sand, and turns that ran out before they had said a clue. Missing: none. */
  readonly rush?: number;
  readonly eaten?: number;
}
/**
 * Turns whose length is kept, and clues: what a tally has and what a building reads. A clock can end turns without a card, so a
 * game has no longest; whoever played this one has forgotten how it began.
 */
export const MOST_TURNS = 60;
export interface Tally {
  readonly winner: Team;
  readonly why: 'words' | 'cat';
  /** The losers had a single word left. */
  readonly near: boolean;
  readonly people: readonly TalliedPerson[];
  readonly clues: readonly TalliedClue[];
  readonly cards: readonly TalliedCard[];
  /** The glass it was played with, for setting the numbers of `WORD_GAME.timer` by real evenings; so are the lengths. Missing in what was counted before there was one. */
  readonly pace?: Pace | null;
  readonly seconds?: number;
  /** Seconds of every turn, the change before it included: until the clue, and from there to its end. */
  readonly turns?: readonly (readonly [clue: number, guess: number])[];
}

/** What is gathered while the game runs. */
export interface Notes {
  /** The moment of the last step. */
  readonly at: number;
  /** Who has thought for how long about the clue that is due. */
  readonly thought: Readonly<Record<Id, number>>;
  readonly clues: readonly TalliedClue[];
  readonly cards: readonly TalliedCard[];
  readonly moved: Readonly<Record<Id, number>>;
  /** With this clue: who has thrown a dart at a word, and the words somebody has taken theirs back from. */
  readonly thrown: readonly Id[];
  readonly lifted: Readonly<Record<Id, readonly number[]>>;
  /** Who has done anything at all. */
  readonly active: readonly Id[];
  /** Who sat at a desk when the game began. */
  readonly from: readonly Id[];
  readonly rush: Readonly<Record<Id, number>>;
  readonly eaten: Readonly<Record<Id, number>>;
  readonly began: number;
  /** When the part that runs began, how long the clue of this turn took, and the turns before it: in milliseconds. */
  readonly since: number;
  readonly told: number;
  readonly turns: readonly (readonly [clue: number, guess: number])[];
}
export const newNotes = (now: number, g: Game): Notes => ({
  at: now, thought: {}, clues: [], cards: [], moved: {}, thrown: [], lifted: {}, active: [], from: Object.keys(g.people).map(Number).filter((id) => g.people[id]!.role === 'guesser'),
  rush: {}, eaten: {}, began: now, since: now, told: 0, turns: [],
});

const plus = (all: Readonly<Record<Id, number>>, id: Id, n: number): Readonly<Record<Id, number>> => ({ ...all, [id]: (all[id] ?? 0) + n });

/** One step of the game. Whoever was due to arrive before it comes first, so at most one card opens at a time. */
export function follow(notes: Notes, a: Game, b: Game, now: number): Notes {
  const due = advance(a, now);
  return due === a ? step(notes, a, b, now) : step(step(notes, a, due, now), due, b, now);
}
function step(notes: Notes, a: Game, b: Game, now: number): Notes {
  let { thought, clues, cards, moved, thrown, lifted, rush, eaten, since, told, turns } = notes;
  const active = new Set(notes.active);
  // A narrator whose line is gone holds the microphone no longer, so this counts nobody who is away
  const teller = a.phase === 'clue' ? narrator(a, a.turn) : null;
  if (teller !== null) thought = plus(thought, teller, Math.max(0, now - notes.at));

  if (b.clues.length > a.clues.length && teller !== null) {
    if (clues.length < MOST_TURNS) clues = [...clues, { by: teller, number: b.clues.at(-1)!.number, ms: Math.round(thought[teller]!), firsts: [] }];
    [thought, thrown, lifted] = [{}, [], {}];
    active.add(teller);
  }
  const ends = (a.phase === 'clue' || a.phase === 'guess') && (b.turn !== a.turn || b.phase === 'rival' || b.phase === 'over');
  if (b.clues.length > a.clues.length) [told, since] = [now - since, now];
  else if (ends) {
    if (turns.length < MOST_TURNS) turns = [...turns, a.phase === 'clue' ? [now - since, 0] : [told, now - since]];
    [told, since] = [0, now];
    if (a.phase === 'clue' && b.rung > a.rung && teller !== null) {
      eaten = plus(eaten, teller, 1);
      // What they thought about has never been a clue
      thought = {};
      active.add(teller);
    }
  }

  /** The clue this is about, by its place; past what is kept there is none. */
  const about = a.clues.length - 1;
  const opened = b.opens.length > a.opens.length ? b.opens.at(-1)! : null;
  const owns = (on: number | 'bell'): boolean => on !== 'bell' && a.key[on] === a.turn;
  if (a.phase === 'guess' && !opened && b.clue === a.clue) {
    for (const d of a.darts) {
      const stays = b.darts.some((x) => x.by === d.by && x.on === d.on);
      // Whoever goes to the owls or loses the line has not changed their mind about a word
      const p = b.people[d.by];
      if (!stays && d.on !== 'bell' && p?.here && p.role === 'guesser') lifted = { ...lifted, [d.by]: [...(lifted[d.by] ?? []), d.on] };
    }
    for (const d of b.darts) {
      if (a.darts.some((x) => x.by === d.by && x.on === d.on)) continue;
      active.add(d.by);
      if (d.on === 'bell') continue;
      const had = lifted[d.by] ?? [];
      if (had.length && !had.includes(d.on)) moved = plus(moved, d.by, 1);
      if (had.length) lifted = { ...lifted, [d.by]: had.includes(d.on) ? had.filter((on) => on !== d.on) : had.slice(1) };
      if (thrown.includes(d.by)) continue;
      thrown = [...thrown, d.by];
      if (owns(d.on)) clues = clues.map((c, i) => (i === about ? { ...c, firsts: [...c.firsts, d.by] } : c));
    }
  }
  if (b.walk && b.walk !== a.walk) active.add(b.walk.by);
  for (const { by } of b.jabs) active.add(by);
  for (const team of ['blue', 'red'] as const) for (const [id, fill] of Object.entries(b.booths[team].votes)) if (a.booths[team].votes[Number(id)] !== fill) active.add(Number(id));
  for (const hits of b.stops.slice(a.stops.length)) for (const id of hits) active.add(id);

  if (opened && opened.team !== a.rival) {
    const owner = a.key[opened.card]!;
    const kind: Kind = owner === opened.team ? 'own' : owner === 'none' || owner === 'cat' ? owner : 'rival';
    const on = a.darts.filter((d) => d.on === opened.card).map((d) => d.by);
    const others = kind === 'own' ? [] : [...new Set(a.darts.filter((d) => owns(d.on)).map((d) => d.by))].filter((id) => id !== opened.by && !on.includes(id));
    if (about < clues.length) cards = [...cards, { clue: about, by: opened.by, kind, alone: opened.alone, others, guide: kind !== 'own' && on.length > 1 ? on[0]! : null }];
    active.add(opened.by);
    const at = opened.alone ? a.walk!.arrives : now;
    if (kind === 'own' && a.clock && a.clock.ends - Math.max(at, a.clock.still) <= WORD_GAME.timer.lastMs) rush = plus(rush, opened.by, 1);
  }
  return { ...notes, at: now, thought, clues, cards, moved, thrown, lifted, active: [...active], rush, eaten, since, told, turns };
}

/** Null for a game that counts for nothing: broken off, or against the imaginary rival. */
export function tallyOf(notes: Notes, g: Game): Tally | null {
  if (!g.over?.winner || g.over.why === 'broken' || g.rival) return null;
  const { winner, why } = g.over;
  const people = Object.entries(g.people).flatMap(([key, p]): TalliedPerson[] => {
    const id = Number(key);
    // Whoever did nothing was never in it, unless they have sat there from the first minute to the last: the game may have been
    // over before it was their turn. Who tells has taken the microphone
    const stayed = notes.from.includes(id) && p.role === 'guesser' && p.here;
    if (!p.team || (p.role !== 'narrator' && !stayed && !notes.active.includes(id))) return [];
    return [{ id, team: p.team, moved: notes.moved[id] ?? 0, stops: g.stops.filter((hits) => hits.includes(id)).length, rush: notes.rush[id] ?? 0, eaten: notes.eaten[id] ?? 0 }];
  });
  const seconds = (ms: number): number => Math.round(ms / 1000);
  return {
    winner, why, near: left(g, other(winner)) === 1, people, clues: notes.clues, cards: notes.cards,
    pace: g.pace, seconds: seconds(notes.at - notes.began), turns: notes.turns.map(([clue, guess]) => [seconds(clue), seconds(guess)] as const),
  };
}

import { describe, expect, it } from 'vitest';
import { WORD_GAME, type Pace } from './config';
import { act, advance, due, join, leave, other, type Action, type Game, type Id } from './rules';
import { bookWords, newRecord, readRecord, writeRecord } from '../team/record';
import { testId } from '../team/testing';
import { follow, MOST_TURNS, newNotes, tallyOf, type Notes } from './tally';
import { card, randomGame, table } from './testing';

/** Plays and takes notes at every step. Blue: narrator 1, guessers 2-4. Red: narrator 11, guessers 12-14. */
class Match {
  g: Game;
  notes: Notes;
  now = 0;
  constructor(guessers = 3, pace: Pace | null = null) { this.g = table(guessers, { pace, now: 0 }); this.notes = newNotes(0, this.g); }
  private to(next: Game): this {
    if (next !== this.g) { this.notes = follow(this.notes, this.g, next, this.now); this.g = next; }
    return this;
  }
  wait(ms: number): this { this.now += ms; return this.to(advance(this.g, this.now)); }
  do(id: Id, type: Action['type'], more: object = {}): this { return this.to(act(this.g, id, { type, ...more } as Action, this.now)); }
  leave(id: Id): this { return this.to(leave(this.g, id, this.now)); }
  join(id: Id): this { return this.to(join(this.g, id, this.now)); }
  /** Of the team whose turn it is; 0 is the narrator. */
  id(n: number): Id { return (this.g.turn === 'blue' ? 1 : 11) + n; }
  clue(number = 1): this { return this.do(this.id(0), 'clue', { word: 'ZZZ', number }); }
  dart(n: number, on: number): this { return this.do(this.id(n), 'dart', { on }); }
  open(at: number, ...by: number[]): this { for (const n of by) this.dart(n, at); return this.do(this.id(by[0]!), 'open', { card: at }); }
  own(skip = 0): number { return card(this.g, this.g.turn, skip); }
}

describe('what a game leaves behind', () => {
  it('a clue: its number, how long it took, and whose first dart was right', () => {
    const m = new Match();
    const [teller, a, b, c] = [0, 1, 2, 3].map((n) => m.id(n)) as [Id, Id, Id, Id];
    m.wait(4000).clue(3);
    m.dart(1, m.own()).dart(2, card(m.g, 'none')).dart(2, m.own()).dart(3, m.own(1)).dart(3, card(m.g, 'none'));
    expect(m.notes.clues).toEqual([{ by: teller, number: 3, ms: 4000, firsts: [a, c] }]);
    expect(m.notes.active).toEqual([teller, a, b, c]);
  });
  it('does not count the time in which the narrator was away, nor that of another one', () => {
    const m = new Match();
    const teller = m.id(0);
    m.wait(3000).leave(teller).wait(60_000).join(teller).wait(500).do(teller, 'mic', { team: m.g.turn }).wait(2000).clue();
    expect(m.notes.clues[0]!.ms).toBe(5000);
    const n = new Match();
    const [first, second] = [n.id(0), n.id(1)];
    n.wait(9000).leave(first).do(second, 'mic', { team: n.g.turn }).wait(1500).do(second, 'clue', { word: 'ZZZ', number: 1 });
    expect(n.notes.clues[0]).toMatchObject({ by: second, ms: 1500 });
  });
  it('a card: who opened what, who had pointed elsewhere, and whom they followed', () => {
    const m = new Match();
    const [, a, b, c] = [0, 1, 2, 3].map((n) => m.id(n)) as [Id, Id, Id, Id];
    m.clue(2).open(m.own(), 1, 2);
    const rival = card(m.g, other(m.g.turn));
    m.dart(3, m.own()).dart(2, rival).dart(1, rival).dart(1, m.own()).open(rival, 1);
    expect(m.notes.cards).toEqual([
      { clue: 0, by: a, kind: 'own', alone: false, others: [], guide: null },
      // The one who opened it had a dart on a right word too, and has nothing to say
      { clue: 0, by: a, kind: 'rival', alone: false, others: [c], guide: b },
    ]);
  });
  it('somebody alone at the board, and those who send a walker back', () => {
    const m = new Match();
    const [, a, b, c] = [0, 1, 2, 3].map((n) => m.id(n)) as [Id, Id, Id, Id];
    m.clue().do(a, 'walk', { card: card(m.g, 'none') }).do(b, 'jab').do(c, 'jab').wait(WORD_GAME.jab.flyMs);
    expect([m.g.walk, m.g.stops]).toEqual([null, [[b, c]]]);
    // Coming back by oneself is no stop
    m.do(a, 'walk', { card: card(m.g, 'none') }).do(a, 'recall');
    m.do(a, 'walk', { card: card(m.g, 'none') }).wait(WORD_GAME.walk.ms);
    expect(m.g.stops).toHaveLength(1);
    expect(m.notes.cards).toEqual([{ clue: 0, by: a, kind: 'none', alone: true, others: [], guide: null }]);
  });
  it('a dart that moves is one taken back and thrown at another word', () => {
    const m = new Match();
    const a = m.id(1);
    const [x, y, z] = [m.own(0), m.own(1), m.own(2)] as [number, number, number];
    m.clue(3).dart(1, x).do(a, 'undart', { on: x }).dart(1, x);
    expect(m.notes.moved).toEqual({});
    m.do(a, 'undart', { on: x }).dart(1, y).dart(1, z);
    expect(m.notes.moved).toEqual({ [a]: 1 });
    // Darts that a card takes with it have not been taken back
    m.open(y, 1, 2).dart(1, x);
    expect(m.notes.moved).toEqual({ [a]: 1 });
  });
  it('is there when a game has a winner, with everybody who did something in it', () => {
    const m = new Match();
    const loser = m.g.turn;
    const [teller, a, b, c] = [0, 1, 2, 3].map((n) => m.id(n)) as [Id, Id, Id, Id];
    const others = (loser === 'blue' ? 11 : 1);
    // One of the others leaves without having done anything; 30 is an owl, 31 comes late and only watches
    m.leave(others + 1).join(31).clue(2);
    m.dart(3, m.own()).leave(c);
    expect(tallyOf(m.notes, m.g)).toBeNull();
    m.open(card(m.g, 'cat'), 1, 2);
    const tally = tallyOf(m.notes, m.g)!;
    expect(tally).toMatchObject({ winner: other(loser), why: 'cat', near: false, cards: [{ by: a, kind: 'cat' }] });
    // Of the others the one who tells and the two who stayed, though their turn never came
    expect(tally.people.map((p) => p.id).sort((x, y) => x - y)).toEqual([teller, a, b, c, others, others + 2, others + 3].sort((x, y) => x - y));
  });
  it('knows the last word, and a defeat by one', () => {
    const m = new Match();
    const team = m.g.turn;
    for (let n = 0; !m.g.over && n < 60; n++) {
      if (m.g.phase === 'clue') m.clue(9);
      // The others open every word of theirs but one
      const rest = m.g.key.filter((o, i) => o === m.g.turn && !m.g.opens.some((x) => x.card === i)).length;
      m.open(m.g.turn === team || rest > 1 ? m.own() : card(m.g, 'none'), 1, 2);
      if (m.g.phase === 'guess' && n % 5 === 4) m.open(card(m.g, 'none'), 1, 2);
    }
    const tally = tallyOf(m.notes, m.g)!;
    expect([tally.why, tally.cards.at(-1)!.kind]).toEqual(['words', 'own']);
    expect(tally.near).toBe(m.g.key.filter((o, i) => o === other(tally.winner) && !m.g.opens.some((x) => x.card === i)).length === 1);
  });
  it('is nothing after a game against nobody, and says neither a word nor where a card lies', () => {
    let counted = 0;
    for (let seed = 1; seed <= 60; seed++) {
      let notes: Notes | null = null;
      let before: Game | null = null;
      const end = randomGame(seed, (g, now) => { notes = before && notes ? follow(notes, before, g, now) : newNotes(0, g); before = g; });
      const tally = tallyOf(notes!, end);
      if (end.rival || !end.over) { expect(tally).toBeNull(); continue; }
      counted++;
      expect(tally!.cards).toHaveLength(end.opens.length);
      expect(tally!.clues).toHaveLength(end.clues.length);
      expect(tally!.cards.map((c) => c.by)).toEqual(end.opens.map((o) => o.by));
      const text = JSON.stringify(tally);
      for (const word of end.words) expect(text).not.toContain(word);
      for (const field of ['card"', 'key', 'words"', 'word"']) expect(text.replaceAll('"why":"words"', '')).not.toContain(`"${field}`);
    }
    expect(counted).toBeGreaterThan(20);
  });
});

describe('with a sand glass', () => {
  const T = WORD_GAME.timer;
  const person = (m: Match, id: Id) => { m.g.phase === 'over' || m.clue(1).open(card(m.g, 'cat'), 1, 2); return tallyOf(m.notes, m.g)!.people.find((p) => p.id === id)!; };
  it('a right word with the last of the sand counts for whoever opened it, also after zero', () => {
    const m = new Match(3, 'fast');
    const [a, b] = [m.id(1), m.id(2)];
    m.wait(T.stands.opening).clue(9);
    m.wait(m.g.clock!.ends - m.now - T.lastMs - 1).open(m.own(), 1, 2);
    expect(m.notes.rush).toEqual({});
    m.wait(m.g.clock!.ends - m.now - T.lastMs).open(m.own(), 1, 2);
    expect(m.notes.rush).toEqual({ [a]: 1 });
    const on = m.own();
    m.wait(m.g.clock!.ends - m.now - 10).dart(1, on).dart(2, on).do(b, 'hold', { on }).wait(500).do(b, 'open', { card: on });
    expect([m.notes.rush, m.g.rung]).toEqual([{ [a]: 1, [b]: 1 }, 1]);
    // A wrong one is no feat
    expect(person(m, a)).toMatchObject({ rush: 1, eaten: 0 });
  });
  it('a turn that runs out before a clue counts for whoever holds the microphone, and for nobody when it hangs', () => {
    const m = new Match(3, 'fast');
    const [first, second] = [m.id(0), m.id(0) === 1 ? 11 : 1];
    m.wait(due(m.g)! - m.now);
    expect(m.notes.eaten).toEqual({ [first]: 1 });
    m.leave(second).wait(due(m.g)! - m.now);
    expect(m.notes.eaten).toEqual({ [first]: 1 });
    // With a clue it was not the narrator who was slow; and the time before is not part of the next clue
    m.wait(T.stands.turn + 2000).clue(1);
    expect(m.notes.clues.at(-1)).toMatchObject({ by: first, ms: T.stands.turn + 2000 });
    m.wait(due(m.g)! - m.now);
    expect(m.notes.eaten).toEqual({ [first]: 1 });
  });
  it('keeps the glass, the length and the turns, also of a game without one', () => {
    for (const pace of [null, 'fast'] as const) {
      const m = new Match(3, pace);
      m.wait(20_000).clue(1).wait(10_000).open(card(m.g, 'none'), 1, 2);
      m.wait(5000).clue(1).wait(7000).open(card(m.g, 'cat'), 1, 2);
      expect(tallyOf(m.notes, m.g)).toMatchObject({ pace, seconds: 42, turns: [[20, 10], [5, 7]] });
    }
    const m = new Match(3, 'fast');
    m.wait(due(m.g)!).wait(9000).clue(1).open(card(m.g, 'cat'), 1, 2);
    expect(tallyOf(m.notes, m.g)!.turns).toEqual([[Math.round((T.stands.opening + 90_000 + T.graceMs) / 1000), 0], [9, 0]]);
  });
});

describe('a game without end', () => {
  it('keeps as many clues as a building reads, and no card that belongs to a later one', () => {
    const m = new Match(3, 'fast');
    for (let i = 0; i < MOST_TURNS + 3; i++) {
      m.wait(4000).clue(1).dart(1, m.own());
      // One card within what is kept, one long after it; all other turns run out
      if (i === 5 || i === MOST_TURNS + 1) m.open(card(m.g, 'none'), 2, 3);
      else m.wait(due(m.g)! - m.now);
    }
    m.clue(1).open(card(m.g, 'cat'), 1, 2);
    const tally = tallyOf(m.notes, m.g)!;
    expect([m.g.clues.length, tally.clues.length, tally.turns!.length, tally.cards.map((c) => c.clue)]).toEqual([MOST_TURNS + 4, MOST_TURNS, MOST_TURNS, [5]]);
    // Nor is a dart of a later clue booked for the last one that is kept
    expect(tally.clues.at(-1)!.firsts).toHaveLength(1);
    const { record } = bookWords(newRecord({ dice: 3, owner: testId(1), day: 1 }), { id: 'long', tally, people: tally.people.map((p) => ({ id: p.id, who: testId(p.id), name: `Kişi ${p.id}` })) }, 1);
    expect(readRecord(writeRecord(record), { dice: 1, day: 1 })).toEqual({ record, damaged: false });
  });
  it('looked at late, each step still has one end of a turn in it', () => {
    const m = new Match(3, 'fast');
    m.wait(5000).clue(2);
    const [first, second] = [m.id(0), m.id(0) === 1 ? 11 : 1];
    m.do(m.id(1), 'walk', { card: card(m.g, 'none') }).wait(200_000);
    expect([m.g.turn === 'blue' ? 1 : 11, m.notes.turns.length, m.notes.eaten]).toEqual([second, 1, {}]);
    m.wait(due(m.g)! - m.now);
    expect([m.notes.turns.length, m.notes.eaten, first]).toEqual([2, { [second]: 1 }, m.id(0)]);
  });
});

describe('who was in a game', () => {
  it('whoever sat there from beginning to end, also when it never was their turn', () => {
    const m = new Match();
    m.clue(1).dart(1, m.own()).open(card(m.g, 'cat'), 2, 3);
    expect(m.g.over).not.toBeNull();
    expect(tallyOf(m.notes, m.g)!.people.map((p) => p.id).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 11, 12, 13, 14]);
  });
  it('not whoever left or sat down late and did nothing; the one who tells always', () => {
    const m = new Match();
    const waiting = m.g.turn === 'blue' ? 11 : 1;
    m.join(30).do(30, 'sit', { to: m.g.turn }).leave(waiting + 1).do(waiting + 2, 'sit', { to: 'owl' });
    m.clue(1).dart(1, m.own()).open(card(m.g, 'cat'), 2, 3);
    const ids = tallyOf(m.notes, m.g)!.people.map((p) => p.id);
    expect(ids).toContain(waiting);
    expect(ids).toContain(waiting + 3);
    for (const id of [30, waiting + 1, waiting + 2]) expect(ids).not.toContain(id);
  });
});

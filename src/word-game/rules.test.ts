import { describe, expect, it } from 'vitest';
import { WORDS } from '../content/word-list';
import { WORD_GAME } from './config';
import { fits, abandon, act, advance, barred, dartsOn, guessers, isOpen, join, leave, left, narrator, needed, newGame, other, quiver, type Game, type Id } from './rules';
import { card, clue, open, randomGame, seats, table } from './testing';

const { walk: WALK, jab: JAB, duck: DUCK } = WORD_GAME;
/** A game after its first clue, and who is who in the team that guesses. */
const guessing = (number = 2, guessers = 3) => {
  const g = clue(table(guessers), number);
  const [a, b, c] = seats(g).guessers as [Id, Id, Id];
  return { g, a, b, c, ours: g.turn, theirs: other(g.turn) };
};

describe('the table', () => {
  it('needs one to eight guessers a team, or one small team alone', () => {
    const words = WORDS.slice(0, 25);
    const seeds = { words: 1, key: [2] };
    const blue = (n: number) => ({ narrator: 1, guessers: Array.from({ length: n }, (_, i) => i + 2) });
    const red = { narrator: 20, guessers: [21] };
    expect([0, 1, 8, 9].map((n) => newGame({ words, seeds, teams: { blue: blue(n), red } }) !== null)).toEqual([false, true, true, false]);
    expect([1, 2, 3].map((n) => newGame({ words, seeds, teams: { blue: blue(n) } }) !== null)).toEqual([true, true, false]);
    expect(newGame({ words, seeds, teams: { blue: blue(2), red: { narrator: 2, guessers: [21] } } })).toBeNull();
    expect(newGame({ words, seeds, teams: {} })).toBeNull();
  });
  it('refuses as a clue the word on a card, and either of the two on a card that has two', () => {
    const words = ['NASREDDİN HOCA', 'AY', ...WORDS.filter((w) => w !== 'NASREDDİN HOCA' && w !== 'AY').slice(0, 23)];
    const g = newGame({ words, seeds: { words: 1, key: [2] }, teams: { blue: { narrator: 1, guessers: [2, 3] } } })!;
    expect(['ay', 'AY', 'hoca', 'Nasreddin', words[5]!.toLocaleLowerCase('tr')].map((said) => fits(g, said, 1))).toEqual([false, false, false, false, false]);
    // Holding a word of the board, or lying within one, is for the teams to argue about
    expect(['HAYVAN', 'HOCAM', 'A', 'HOC'].map((said) => fits(g, said, 1))).toEqual([true, true, true, true]);
  });
  it('the team with nine words begins', () => {
    const g = table();
    expect([g.turn, left(g, g.turn), left(g, other(g.turn)), g.phase, g.rival]).toEqual([g.first, 9, 8, 'clue', null]);
  });
});

describe('the clue', () => {
  it('is one word with a number from one to nine, from the narrator whose turn it is', () => {
    const g = table();
    const say = (word: unknown, number: unknown, id = seats(g).narrator) => act(g, id, { type: 'clue', word, number } as never, 0);
    const onBoard = g.words[3]!.toLocaleLowerCase('tr');
    for (const word of ['iki söz', 'bir\tiki', 'B12', '7', '', onBoard, g.words[0], 5, null]) expect(say(word, 2), String(word)).toBe(g);
    for (const number of [0, 10, 1.5, Number.NaN, '2']) expect(say('ZZZ', number), String(number)).toBe(g);
    expect(say('ZZZ', 2, seats(g, other(g.turn)).narrator)).toBe(g);
    expect(say('ZZZ', 2, seats(g).guessers[0])).toBe(g);
    // Part of a word on the board is nobody's business
    expect(say(`${g.words[0]}LIK`, 9).clue).toEqual({ word: `${g.words[0]}LIK`, number: 9 });
    const said = say('ZZZ', 2);
    expect(act(said, seats(g).narrator, { type: 'clue', word: 'YYY', number: 1 }, 0)).toBe(said);
  });
});

describe('darts', () => {
  it('the number and one more, never more than four', () => {
    expect([1, 2, 3, 9].map((n) => quiver(guessing(n).g, 2 + (guessing(n).ours === 'red' ? 10 : 0)))).toEqual([2, 3, 4, 4]);
  });
  it('go back when their card opens, and all when the turn ends', () => {
    let { g, a, b, ours } = guessing(9);
    const [x, y] = [card(g, ours), card(g, ours, 1)];
    for (const on of [x, y]) g = act(act(g, a, { type: 'dart', on }, 0), b, { type: 'dart', on }, 0);
    expect([quiver(g, a), quiver(g, b)]).toEqual([2, 2]);
    g = open(g, x);
    expect([quiver(g, a), quiver(g, b), dartsOn(g, y).length]).toEqual([3, 3, 2]);
    g = open(g, card(g, 'none'));
    expect([g.darts, g.clue]).toEqual([[], null]);
  });
  it('can be taken back, not thrown twice, and are not for open cards', () => {
    let { g, a, ours } = guessing();
    const x = card(g, ours);
    g = act(g, a, { type: 'dart', on: x }, 0);
    expect(act(g, a, { type: 'dart', on: x }, 0)).toBe(g);
    expect(act(g, a, { type: 'undart', on: x }, 0).darts).toEqual([]);
    const opened = open(g, x);
    expect(act(opened, a, { type: 'dart', on: x }, 0)).toBe(opened);
  });
  it('are only for the guessers whose turn it is', () => {
    const { g, theirs, ours } = guessing();
    for (const id of [seats(g, theirs).guessers[0]!, seats(g).narrator, 30, 99]) expect(act(g, id, { type: 'dart', on: card(g, ours) }, 0)).toBe(g);
  });
});

describe('opening from the desk', () => {
  it('takes two, three from six guessers, never more than are connected', () => {
    expect([1, 2, 5, 6, 8].map((n) => needed(table(n), 'blue'))).toEqual([1, 2, 2, 3, 3]);
    let { g, a, b, c, ours } = guessing(2, 3);
    const x = card(g, ours);
    g = act(g, a, { type: 'dart', on: x }, 0);
    expect(act(g, a, { type: 'open', card: x }, 0)).toBe(g);
    const alone = leave(leave(g, b, 0), c, 0);
    expect(needed(alone, ours)).toBe(1);
    expect(isOpen(act(alone, a, { type: 'open', card: x }, 0), x)).toBe(true);
    // Somebody with no dart on it may open it as well
    expect(isOpen(act(act(g, b, { type: 'dart', on: x }, 0), c, { type: 'open', card: x }, 0), x)).toBe(true);
  });
  it('only the first of two counts when it ends the turn', () => {
    const { g, a, b, c, ours } = guessing(9);
    const [x, y] = [card(g, 'none'), card(g, ours)];
    let next = g;
    for (const on of [x, y]) for (const id of [a, b]) next = act(next, id, { type: 'dart', on }, 0);
    next = act(act(next, c, { type: 'open', card: x }, 5), c, { type: 'open', card: y }, 5);
    expect([isOpen(next, x), isOpen(next, y), next.turn]).toEqual([true, false, other(ours)]);
  });
});

describe('the four results and the end', () => {
  it('after a "2" the third right word ends the turn by itself', () => {
    let { g, ours, theirs } = guessing(2);
    g = open(open(g, card(g, ours)), card(g, ours, 1));
    expect([g.turn, g.used]).toEqual([ours, 2]);
    g = open(g, card(g, ours, 2));
    expect([g.turn, g.phase, g.clue, left(g, ours)]).toEqual([theirs, 'clue', null, 6]);
  });
  it("nobody's ends the turn, and the other team's counts for them", () => {
    const { g, theirs } = guessing();
    expect([open(g, card(g, 'none')).turn, open(g, card(g, theirs)).turn]).toEqual([theirs, theirs]);
    expect(left(open(g, card(g, theirs)), theirs)).toBe(7);
  });
  it('the cat loses, even on the very first guess', () => {
    const { g, theirs } = guessing();
    const over = open(g, card(g, 'cat'));
    expect([over.over, over.phase]).toEqual([{ winner: theirs, why: 'cat' }, 'over']);
    expect(clue(open(g, card(g, 'cat')), 1)).toEqual(over);
  });
  it('the last word of one\'s own wins', () => {
    let g = table();
    const ours = g.turn;
    for (let turn = 0; !g.over; turn++) {
      if (g.turn !== ours) { g = open(clue(g, 1), card(g, 'none')); continue; }
      g = clue(g, 9);
      while (!g.over) g = open(g, card(g, ours));
    }
    expect(g.over).toEqual({ winner: ours, why: 'words' });
  });
  it('whoever opens the last word of the other team loses', () => {
    let g = table();
    const [first, second] = [g.turn, other(g.turn)];
    g = clue(g, 9);
    g = open(g, card(g, 'none'));
    g = clue(g, 9);
    for (let i = 0; i < 7; i++) g = open(g, card(g, second));
    expect(left(g, second)).toBe(1);
    g = open(g, card(g, 'none'));
    g = open(clue(g, 9), card(g, second));
    expect([g.turn, g.over]).toEqual([first, { winner: second, why: 'words' }]);
  });
});

describe('passing', () => {
  const bell = (g: Game, id: Id) => act(g, id, { type: 'dart', on: 'bell' }, 0);
  it('not before a guess, and not by one person for the team', () => {
    let { g, a, b, c, ours, theirs } = guessing();
    expect(bell(g, a)).toBe(g);
    expect(act(g, a, { type: 'pass' }, 0)).toBe(g);
    g = bell(open(g, card(g, ours)), a);
    expect(act(g, a, { type: 'pass' }, 0)).toBe(g);
    expect(act(bell(g, b), c, { type: 'pass' }, 0).turn).toBe(theirs);
  });
});

describe('walking to the board alone', () => {
  const walkTo = (g: Game, id: Id, at: number, now = 0) => act(g, id, { type: 'walk', card: at }, now);
  it('opens without a dart, and not before the time is up', () => {
    const { g, a, ours } = guessing();
    const x = card(g, ours);
    const going = walkTo(g, a, x, 100);
    expect(advance(going, 100 + WALK.ms - 1)).toBe(going);
    const there = advance(going, 100 + WALK.ms);
    expect([there.walk, there.opens]).toEqual([null, [{ card: x, team: ours, by: a, alone: true }]]);
  });
  it('one at a time, and nothing opens from the desk meanwhile', () => {
    let { g, a, b, c, ours } = guessing();
    const [x, y] = [card(g, ours), card(g, ours, 1)];
    g = walkTo(act(act(g, b, { type: 'dart', on: y }, 0), c, { type: 'dart', on: y }, 0), a, x);
    for (const action of [{ type: 'walk', card: y }, { type: 'open', card: y }, { type: 'pass' }] as const) expect(act(g, b, action, 1)).toBe(g);
    expect(act(g, a, { type: 'dart', on: y }, 1)).toBe(g);
  });
  it('can be called back, by the walker and until they arrive', () => {
    const { g, a, b, ours } = guessing();
    const going = walkTo(g, a, card(g, ours));
    expect(act(going, b, { type: 'recall' }, 1)).toBe(going);
    expect(act(going, a, { type: 'recall' }, 1).walk).toBeNull();
    expect(act(going, a, { type: 'recall' }, WALK.ms).opens).toHaveLength(1);
  });
  it('is stopped by two darts, not by one', () => {
    const { g, a, b, c, ours } = guessing();
    const going = act(walkTo(g, a, card(g, ours)), b, { type: 'jab' }, 0);
    expect(advance(going, WALK.ms).opens).toHaveLength(1);
    const two = advance(act(going, c, { type: 'jab' }, 10), 10 + JAB.flyMs);
    expect([two.walk, two.opens, two.turn]).toEqual([null, [], ours]);
    expect(act(going, a, { type: 'jab' }, 1)).toBe(going);
  });
  it('the same hand throws again only after a moment, and a late dart misses', () => {
    const { g, a, b, ours } = guessing();
    const going = act(walkTo(g, a, card(g, ours)), b, { type: 'jab' }, 0);
    expect(act(going, b, { type: 'jab' }, JAB.everyMs - 1).jabs).toHaveLength(0);
    expect(advance(act(going, b, { type: 'jab' }, JAB.everyMs), WALK.ms).walk).toBeNull();
    const late = act(going, b, { type: 'jab' }, WALK.ms - JAB.flyMs + 1);
    expect(advance(late, 2 * WALK.ms).opens).toHaveLength(1);
  });
  it('a head that is down is not hit, and cannot stay down', () => {
    const { g, a, b, c, ours } = guessing();
    let going = act(walkTo(g, a, card(g, ours)), b, { type: 'jab' }, 0);
    going = act(going, c, { type: 'jab' }, 0);
    going = act(going, a, { type: 'duck' }, JAB.flyMs - 100);
    expect(advance(going, JAB.flyMs).walk?.hits).toEqual([]);
    expect(act(going, a, { type: 'duck' }, JAB.flyMs - 100 + DUCK.ms + DUCK.restMs - 1).walk?.lowUntil).toBe(going.walk!.lowUntil);
  });
  it('every wrong one of one\'s own makes the next walk longer', () => {
    let { g, a, theirs, ours } = guessing();
    const times: number[] = [];
    for (let i = 0, now = 0; i < 5; i++, now += 60_000) {
      // Theirs opens a word of ours, which ends their turn and spares the few that are nobody's
      if (g.turn === theirs) g = open(clue(g, 1), card(g, ours));
      if (!g.clue) g = clue(g, 1);
      g = walkTo(g, a, card(g, 'none'), now);
      times.push(g.walk!.arrives - now);
      g = advance(g, g.walk!.arrives);
    }
    expect([g.wrongs[a], g.turn === ours]).toEqual([5, false]);
    expect(times).toEqual([0, 1, 2, 3, 3].map((laps) => WALK.ms + laps * WALK.lapMs));
  });
});

describe('the shelf and the blind', () => {
  it('only the waiting team wishes, for the booth of the other, until its first wrong word', () => {
    let { g, a, ours, theirs } = guessing();
    const [e, f] = seats(g, theirs).guessers as [Id, Id];
    expect(act(g, a, { type: 'wish', fill: 'snow' }, 0)).toBe(g);
    expect(act(g, seats(g, theirs).narrator, { type: 'wish', fill: 'snow' }, 0)).toBe(g);
    g = act(act(g, e, { type: 'wish', fill: 'snow' }, 0), f, { type: 'wish', fill: 'snow' }, 0);
    expect(g.booths[ours].votes).toEqual({ [e]: 'snow', [f]: 'snow' });
    expect(act(g, f, { type: 'unwish' }, 0).booths[ours].votes).toEqual({ [e]: 'snow' });
    expect(open(g, card(g, ours)).booths[ours].fill).toBeNull();
    g = open(g, card(g, 'none'));
    expect(g.booths[ours].fill).toBe('snow');
    // The other booth cannot have it any more
    expect(barred(g, theirs)).toEqual(['snow']);
    expect(act(clue(g), a, { type: 'wish', fill: 'snow' }, 0).booths[theirs].votes).toEqual({});
  });
  it('wishes for what the first booth got are given back', () => {
    let { g, a, theirs } = guessing();
    g = open(g, card(g, theirs));
    g = act(clue(g), a, { type: 'wish', fill: 'cats' }, 0);
    expect(g.booths[theirs].votes).toEqual({ [a]: 'cats' });
    const before = { blue: 'cats', red: 'cats' } as const;
    const again = clue(table(3, { before }));
    const waiting = seats(again, other(again.turn)).guessers[0]!;
    expect(act(again, waiting, { type: 'wish', fill: 'cats' }, 0)).toBe(again);
    for (let n = 0; n < 30; n++) {
      const t = clue(table(3, { seeds: { words: n, key: [n] }, before }));
      const one = open(t, card(t, 'none'));
      const both = open(clue(one), card(one, 'none'));
      expect(new Set([both.booths.blue.fill, both.booths.red.fill, 'cats', null]).size).toBe(4);
    }
  });
  it('an opened card shows how the narrator of that team stood just then', () => {
    let { g, ours, theirs } = guessing();
    g = act(act(g, seats(g).narrator, { type: 'pose', pose: 3 }, 0), seats(g, theirs).narrator, { type: 'pose', pose: 1 }, 0);
    const x = card(g, ours);
    g = open(g, x);
    expect(g.shown).toEqual({ card: x, team: ours, pose: 3 });
    expect(act(g, seats(g, ours).narrator, { type: 'pose', pose: 2 }, 0).shown!.pose).toBe(3);
    expect(act(g, seats(g, ours).narrator, { type: 'pose', pose: 4 }, 0)).toBe(g);
  });
});

describe('coming and going', () => {
  it('a lost narrator is replaced by a guesser, who never guesses again, and the game goes on', () => {
    const t = table();
    const { narrator: n, guessers: [a, b, c] } = seats(t) as { narrator: Id; guessers: Id[] };
    let g = leave(t, n, 0);
    expect([narrator(g, g.turn), g.people[n]!.role, clue(g.people[n] ? t : g).phase]).toEqual([null, 'owl', 'guess']);
    g = act(g, a!, { type: 'mic', team: g.turn }, 0);
    expect(narrator(g, g.turn)).toBe(a);
    g = clue(g);
    expect(act(g, a!, { type: 'dart', on: 0 }, 0)).toBe(g);
    g = join(g, n, 0);
    expect(g.people[n]).toEqual({ role: 'owl', team: g.turn, here: true, knows: true });
    expect(act(g, n, { type: 'dart', on: 0 }, 0)).toBe(g);
    expect(open(g, card(g, g.turn)).opens).toHaveLength(1);
    expect([b, c].map((id) => g.people[id!]!.role)).toEqual(['guesser', 'guesser']);
  });
  it('the microphone goes to nobody of the other team, not to the last guesser, and only while it hangs', () => {
    const t = table();
    const [a] = seats(t).guessers as [Id];
    expect(act(t, a, { type: 'mic', team: t.turn }, 0)).toBe(t);
    const g = leave(t, seats(t).narrator, 0);
    expect(act(g, seats(g, other(g.turn)).guessers[0]!, { type: 'mic', team: g.turn }, 0)).toBe(g);
    expect(narrator(act(g, 30, { type: 'mic', team: g.turn }, 0), g.turn)).toBe(30);
    const one = leave(table(1), 1, 0);
    expect(act(one, 2, { type: 'mic', team: 'blue' }, 0)).toBe(one);
  });
  it('a lost guesser leaves the threshold, darts and all, and returns to the seat', () => {
    let { g, a, b, c, ours } = guessing(2, 6);
    const x = card(g, ours);
    g = act(g, a, { type: 'dart', on: x }, 0);
    g = leave(g, a, 0);
    expect([needed(g, ours), dartsOn(g, x)]).toEqual([2, []]);
    g = join(g, a, 0);
    expect([needed(g, ours), g.people[a]!.role]).toEqual([3, 'guesser']);
    const walking = act(act(g, b, { type: 'walk', card: x }, 0), c, { type: 'jab' }, 0);
    expect(leave(walking, b, 0).walk).toBeNull();
  });
  it('whoever comes late watches', () => {
    let { g, ours } = guessing();
    g = join(g, 77, 0);
    expect(g.people[77]).toEqual({ role: 'owl', team: null, here: true });
    for (const action of [{ type: 'dart', on: card(g, ours) }, { type: 'walk', card: card(g, ours) }, { type: 'wish', fill: 'snow' }] as const) expect(act(g, 77, action, 0)).toBe(g);
  });
  it('whoever has only watched takes a chair with the shorter team, or either when they are even', () => {
    let g = table(2);
    const sit = (id: Id, to: 'blue' | 'red' | 'owl') => act(g, id, { type: 'sit', to }, 0);
    expect((['blue', 'red'] as const).map((t) => sit(30, t).people[30])).toEqual([{ role: 'guesser', team: 'blue', here: true }, { role: 'guesser', team: 'red', here: true }]);
    g = sit(30, 'blue');
    expect([needed(g, 'blue'), sit(30, 'red') === g, sit(30, 'blue') === g]).toEqual([2, true, true]);
    g = join(g, 31, 0);
    expect(sit(31, 'blue')).toBe(g);
    g = sit(31, 'red');
    expect(seats(g, 'red').guessers).toContain(31);
    // Nobody who tells, who is away or who is not there; and no nonsense
    g = join(g, 32, 0);
    expect([1, 99].every((id) => sit(id, 'owl') === g && sit(id, 'blue') === g) && sit(32, 'green' as 'red') === g).toBe(true);
    const away = leave(g, 32, 0);
    expect(act(away, 32, { type: 'sit', to: 'red' }, 0)).toBe(away);
    // Nine is one too many
    let full = join(table(8), 40, 0);
    expect(act(full, 40, { type: 'sit', to: 'red' }, 0)).toBe(full);
    full = act(leave(full, 12, 0), 40, { type: 'sit', to: 'red' }, 0);
    expect(full.people[40]!.role).toBe('guesser');
    // Whose chair is taken meanwhile watches, and may come back to it
    full = join(full, 12, 0);
    expect(full.people[12]).toEqual({ role: 'owl', team: 'red', here: true });
    expect(act(leave(full, 40, 0), 12, { type: 'sit', to: 'red' }, 0).people[12]!.role).toBe('guesser');
  });
  it('a guesser may go to the owls, with darts, walk and wishes, and back to their own team alone', () => {
    // A third stays at our desks: the last one does not get up
    let { g, a, b, c, ours, theirs } = guessing(2, 3);
    const x = card(g, ours);
    g = act(act(g, a, { type: 'dart', on: x }, 0), b, { type: 'walk', card: x }, 0);
    const [e] = seats(g, theirs).guessers as [Id];
    g = act(g, e, { type: 'wish', fill: 'snow' }, 0);
    for (const id of [a, b, e]) g = act(g, id, { type: 'sit', to: 'owl' }, 0);
    expect([g.darts, g.walk, g.booths[ours].votes, needed(g, ours)]).toEqual([[], null, {}, 1]);
    expect(g.people[a]).toEqual({ role: 'owl', team: ours, here: true });
    expect(act(g, a, { type: 'dart', on: x }, 0)).toBe(g);
    expect(act(g, c, { type: 'sit', to: 'owl' }, 0)).toBe(g);
    // The other team is the shorter one now or not: it is not theirs
    expect(act(g, a, { type: 'sit', to: theirs }, 0)).toBe(g);
    expect(act(g, a, { type: 'sit', to: ours }, 0).people[a]).toEqual({ role: 'guesser', team: ours, here: true });
  });
  it('whoever has told never guesses in this game, however they come back', () => {
    let g = table();
    const { narrator: n } = seats(g);
    for (let i = 0; i < 2; i++) {
      g = join(leave(g, n, 0), n, 0);
      for (const to of ['blue', 'red', 'owl'] as const) expect(act(g, n, { type: 'sit', to }, 0)).toBe(g);
      // Telling again is what they may do
      g = act(g, n, { type: 'mic', team: g.turn }, 0);
      expect(g.people[n]!.role).toBe('narrator');
    }
  });
  it('against an imaginary rival there are two chairs, all with us', () => {
    const g = join(table(1, { teams: { red: { narrator: 11, guessers: [12] } } }), 40, 0);
    expect(act(g, 40, { type: 'sit', to: 'blue' }, 0)).toBe(g);
    const two = join(act(g, 40, { type: 'sit', to: 'red' }, 0), 41, 0);
    expect(two.people[40]!.role).toBe('guesser');
    expect(act(two, 41, { type: 'sit', to: 'red' }, 0)).toBe(two);
  });
  it('the room can break a game off', () => {
    const g = abandon(guessing().g);
    expect([g.over, g.phase, abandon(g) === g]).toEqual([{ winner: null, why: 'broken' }, 'over', true]);
  });
});

describe('against an imaginary rival', () => {
  const solo = () => table(2, { teams: { red: { narrator: 11, guessers: [12, 13] } } });
  it('we begin with nine, and the narrator opens one of theirs after each of our turns', () => {
    let g = solo();
    expect([g.rival, g.turn, g.first, left(g, 'red'), left(g, 'blue')]).toEqual(['blue', 'red', 'red', 9, 8]);
    g = open(clue(g), card(g, 'none'));
    expect([g.phase, g.turn, clue(g) === g]).toEqual(['rival', 'red', true]);
    expect(act(g, 11, { type: 'rival', card: card(g, 'red') }, 0)).toBe(g);
    expect(act(g, 12, { type: 'rival', card: card(g, 'blue') }, 0)).toBe(g);
    g = act(g, 11, { type: 'rival', card: card(g, 'blue') }, 0);
    expect([g.phase, left(g, 'blue')]).toEqual(['clue', 7]);
  });
  it('we lose when all of theirs are open, or to the cat, and there is no shelf', () => {
    let g = solo();
    for (let turn = 0; turn < 7; turn++) g = act(open(clue(g), card(g, 'none')), 11, { type: 'rival', card: card(g, 'blue') }, 0);
    // Seven of theirs are open. A right word of ours and the bell end the turn, and they open the eighth
    g = open(clue(g), card(g, 'red'));
    g = act(act(g, 12, { type: 'dart', on: 'bell' }, 0), 13, { type: 'dart', on: 'bell' }, 0);
    g = act(g, 12, { type: 'pass' }, 0);
    g = act(g, 11, { type: 'rival', card: card(g, 'blue') }, 0);
    expect(g.over).toEqual({ winner: 'blue', why: 'words' });
    const t = clue(solo());
    expect(open(t, card(t, 'cat')).over).toEqual({ winner: 'blue', why: 'cat' });
    expect(act(t, 12, { type: 'wish', fill: 'snow' }, 0)).toBe(t);
  });
});

describe('a few hundred games of dice', () => {
  it('always end and never break a rule', () => {
    const endings = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) {
      const told = new Set<Id>();
      const sat = new Map<Id, string>();
      const last = randomGame(seed, (g) => {
        const broken: string[] = [];
        const check = (ok: boolean, what: string) => { if (!ok) broken.push(what); };
        check(new Set(g.opens.map((o) => o.card)).size === g.opens.length, 'a card opened twice');
        check((g.phase === 'guess') === (g.clue !== null), 'a clue only while guessing');
        check((g.phase === 'over') === (g.over !== null), 'over');
        check(g.used <= (g.clue?.number ?? 0), 'too many guesses');
        check(g.phase === 'guess' || (!g.darts.length && !g.walk && !g.jabs.length), 'something left on the board');
        const mine = (id: Id) => { const p = g.people[id]; return !!p && p.here && p.role === 'guesser' && p.team === g.turn; };
        for (const d of g.darts) check(mine(d.by) && (d.on === 'bell' || !isOpen(g, d.on)) && quiver(g, d.by) >= 0, 'a dart');
        check(!g.walk || (mine(g.walk.by) && !isOpen(g, g.walk.card) && g.walk.hits.length < JAB.hits), 'the walker');
        for (const team of ['blue', 'red'] as const) check(Object.values(g.people).filter((p) => p.role === 'narrator' && p.team === team).length <= 1, 'two narrators');
        for (const [id, p] of Object.entries(g.people)) { if (p.role === 'narrator') told.add(Number(id)); else if (p.role === 'guesser') check(!told.has(Number(id)), 'a narrator guesses'); }
        for (const team of ['blue', 'red'] as const) check(guessers(g, team).length <= (g.rival ? WORD_GAME.team.alone : WORD_GAME.team.most), 'too many chairs');
        for (const [id, p] of Object.entries(g.people)) {
          if (p.role !== 'owl') { check((sat.get(Number(id)) ?? p.team) === p.team, 'in both teams'); sat.set(Number(id), p.team!); }
          check((p.role === 'owl' && told.has(Number(id))) === (p.knows === true), 'who knows the key');
        }
        if (!g.over) check(left(g, 'blue') > 0 && left(g, 'red') > 0 && !g.opens.some((o) => g.key[o.card] === 'cat'), 'should be over');
        const { blue, red } = g.booths;
        check(!blue.fill || blue.fill !== red.fill, 'twice the same filling');
        if (broken.length) throw new Error(`seed ${seed}: ${broken.join(', ')}`);
      });
      expect(last.over, `seed ${seed}`).not.toBeNull();
      endings.add(`${last.over!.why} ${last.rival ? 'alone' : 'two'}`);
    }
    expect([...endings].sort()).toEqual(['cat alone', 'cat two', 'words alone', 'words two']);
  });
});

describe('whoever only watched', () => {
  it('leaves no trace when they go', () => {
    let g = table();
    for (let i = 0; i < 100; i++) g = leave(join(g, 500 + i, 0), 500 + i, 0);
    expect(Object.keys(g.people)).toHaveLength(Object.keys(table().people).length);
  });
});

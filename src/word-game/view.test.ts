import { describe, expect, it } from 'vitest';
import { act, leave, other, join, type Game, type Id } from './rules';
import { card, clue, open, randomGame, scrambledFor, seats, table } from './testing';
import { view } from './view';

/** Everything changed that this person must not learn. */
const scrambled = scrambledFor;
const sent = (g: Game, id: Id): string => JSON.stringify(view(g, id));

describe('what somebody may know', () => {
  it('nothing secret reaches a guesser or an owl, all through whole games of dice', () => {
    let looked = 0;
    let caught = 0;
    /** Looks at owls who have guessed, at guessers who have watched, and at owls who have told. */
    const seen = { out: 0, late: 0, former: 0 };
    for (let seed = 1; seed <= 15; seed++) {
      const watched = new Set<Id>();
      randomGame(seed, (g) => {
        if (g.phase === 'over') return;
        const cat = g.opens.some((o) => g.key[o.card] === 'cat');
        for (const id of [...Object.keys(g.people).map(Number), 999_999]) {
          const text = sent(g, id);
          if (g.people[id]?.role === 'narrator') { if (text !== sent(scrambled(g, id), id)) caught++; continue; }
          looked++;
          const p = g.people[id];
          if (p?.role === 'owl') watched.add(id);
          if (p?.knows) seen.former++;
          else if (p?.role === 'owl' && p.team) seen.out++;
          else if (p?.role === 'guesser' && watched.has(id)) seen.late++;
          if (text !== sent(scrambled(g, id), id)) throw new Error(`seed ${seed}: ${id} learns something`);
          if (!cat && text.includes('"cat"')) throw new Error(`seed ${seed}: ${id} sees the cat`);
        }
      }, 4);
    }
    expect(looked).toBeGreaterThan(3000);
    // And the test can tell: whoever does know sees the change
    expect(caught).toBeGreaterThan(300);
    for (const [who, times] of Object.entries(seen)) expect(times, who).toBeGreaterThan(200);
  });
  it('the key is for narrators, whole; for the others only what is open', () => {
    let g = clue(table());
    const x = card(g, g.turn);
    g = open(g, x);
    const { narrator, guessers: [a] } = seats(g) as { narrator: Id; guessers: Id[] };
    expect(view(g, narrator).cards).toEqual(g.key);
    for (const id of [a!, 30]) expect(view(g, id).cards).toEqual(g.key.map((o, i) => (i === x ? o : null)));
  });
  it('a narrator who comes back sees no more than an owl', () => {
    const g = clue(table());
    const { narrator } = seats(g);
    const back = join(leave(g, narrator, 0), narrator, 0);
    expect(view(back, narrator).cards.filter(Boolean)).toEqual([]);
    expect(view(back, narrator).pose).toBeNull();
  });
  it('everybody sees the whole key once the game is over', () => {
    const g = clue(table());
    const over = open(g, card(g, 'cat'));
    for (const id of [1, 2, 11, 12, 30]) expect(view(over, id).cards).toEqual(g.key);
  });
  it('the wishes are for the team that makes them', () => {
    let g = clue(table());
    const [e] = seats(g, other(g.turn)).guessers as [Id];
    g = act(g, e, { type: 'wish', fill: 'balloons' }, 0);
    expect(view(g, e).shelf[g.turn].votes).toEqual({ [e]: 'balloons' });
    for (const id of [seats(g).guessers[0]!, seats(g).narrator, 30]) expect(sent(g, id)).not.toContain('balloons');
  });
});

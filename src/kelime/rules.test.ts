import { describe, expect, it } from 'vitest';
import { BOARDS } from './boards';
import { canPull, give, heavy, light, pass, plug, plugs, rival, start, unplug, type Game, type Owner } from './rules';

const owners = (board = BOARDS[0]!): Record<string, Owner> => Object.fromEntries((Object.keys(board.words) as Owner[]).flatMap((o) => board.words[o].map((w) => [w, o] as const)));
const fresh = (number = 2): Game => give(start(owners()), { word: 'UÇAK', number });
const all = (g: Game, ...words: string[]): Game => words.reduce(plug, g);
const run = (g: Game): Game => (g.cords.length ? run(light(g)) : g);

describe('the boards', () => {
  it.each(BOARDS.map((b, i) => [i, b] as const))('%i has 9, 8, 7 and 1, no word twice, and clues for all nine', (_, b) => {
    expect([b.words.ours, b.words.theirs, b.words.none, b.words.cat].map((w) => w.length)).toEqual([9, 8, 7, 1]);
    expect(Object.keys(owners(b))).toHaveLength(25);
    expect(b.hints.flatMap((h) => h.means).sort()).toEqual([...b.words.ours].sort());
    for (const h of b.hints) for (const w of h.tempts) expect(['none', 'theirs']).toContain(owners(b)[w]);
    for (const h of b.hints) expect(Object.keys(owners(b))).not.toContain(h.word.toLocaleLowerCase('tr'));
  });
});

describe('a turn', () => {
  it('has one plug more than the number', () => {
    const g = all(fresh(2), 'pilot', 'kanat', 'bulut', 'bilet');
    expect(g.cords).toEqual(['pilot', 'kanat', 'bulut']);
    expect(plugs(g)).toBe(0);
  });
  it('gives a plug back that is pulled out, and keeps the order of the others', () => expect(unplug(all(fresh(), 'pilot', 'kanat', 'bulut'), 'kanat').cords).toEqual(['pilot', 'bulut']));
  it('takes no word twice, none that is open and none that is not there', () => {
    expect(all(fresh(), 'pilot', 'pilot', 'yok').cords).toEqual(['pilot']);
    expect(plug(light(plug(fresh(), 'pilot')), 'pilot').cords).toEqual([]);
  });
  it('goes on after right words while there is a plug left', () => {
    const g = run(all(fresh(2), 'pilot', 'kanat'));
    expect(g.clue).not.toBeNull();
    expect(plugs(g)).toBe(1);
  });
  it('ends by itself after the third right word of a clue for two', () => expect(run(all(fresh(2), 'pilot', 'kanat', 'bulut')).clue).toBeNull());
  it.each([['ayna', 'none'], ['tuz', 'theirs']] as const)('ends at %s, and what was plugged in behind it stays closed', (wrong, whose) => {
    const g = light(light(all(fresh(2), 'pilot', wrong, 'kanat')));
    expect(g.open).toEqual({ pilot: 'ours', [wrong]: whose });
    expect([g.clue, g.cords, g.over]).toEqual([null, [], null]);
  });
  it('cannot be passed before anything was tried', () => {
    expect(canPull(fresh())).toBe(false);
    expect(pass(fresh()).clue).not.toBeNull();
    expect(pass(light(plug(fresh(), 'pilot'))).clue).toBeNull();
  });
  it('needs more than half of them on the lever', () => expect([1, 2, 3, 4, 5, 6, 7].map(heavy)).toEqual([1, 2, 2, 3, 3, 4, 4]));
});

describe('the end', () => {
  it('comes with the cat, even at the very first word', () => expect(light(plug(fresh(), 'gölge')).over).toBe('cat'));
  it('is won with our last word', () => {
    const g = give({ ...start(owners()), open: Object.fromEntries(BOARDS[0]!.words.ours.slice(1).map((w) => [w, 'ours' as const])) }, { word: 'UÇAK', number: 1 });
    expect(light(plug(g, 'pilot')).over).toBe('won');
  });
  it('is lost when the last word of the rival opens, whoever opens it', () => {
    const open = Object.fromEntries(BOARDS[0]!.words.theirs.slice(1).map((w) => [w, 'theirs' as const]));
    expect(rival({ ...start(owners()), open }, 'dalga').over).toBe('lost');
    expect(light(plug(give({ ...start(owners()), open }, { word: 'X', number: 1 }), 'dalga')).over).toBe('lost');
  });
  it('lets nobody play on', () => {
    const g = light(plug(fresh(), 'gölge'));
    expect([give(g, { word: 'X', number: 1 }), plug(g, 'pilot'), rival(g, 'tuz')]).toEqual([g, g, g]);
  });
});

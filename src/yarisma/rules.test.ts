import { describe, expect, it } from 'vitest';
import { BOARDS, RIVALS, nextHint, nextRival } from './clues';
import { SHOW } from './config';
import { MOST_DARTS, agreed, canPass, give, laps, needed, on, open, soak, pass, quiver, rival, start, stopped, takeBack, toss, type Game, type Owner } from './rules';

const owners = (board = BOARDS[0]!): Record<string, Owner> => Object.fromEntries((Object.keys(board.words) as Owner[]).flatMap((o) => board.words[o].map((w) => [w, o] as const)));
const fresh = (number = 3): Game => give(start(owners()), { word: 'UÇAK', number });
const both = (g: Game, word: string): Game => toss(toss(g, 'Can', word), 'Ada', word);

describe('darts', () => {
  it('everybody has one more than the number, one for a word, and gets them back', () => {
    let g = fresh(1);
    expect(quiver(g, 'Can')).toBe(2);
    g = toss(toss(g, 'Can', 'pilot'), 'Can', 'pilot');
    expect(on(g, 'pilot')).toEqual(['Can']);
    g = toss(toss(g, 'Can', 'kanat'), 'Can', 'bulut');
    expect(on(g, 'bulut')).toEqual([]);
    expect(quiver(g, 'Ada')).toBe(2);
    g = takeBack(g, 'Can', 'pilot');
    expect(on(toss(g, 'Can', 'bulut'), 'bulut')).toEqual(['Can']);
  });
  it('are never more than four, however large the number', () => {
    let g = fresh(9);
    expect([MOST_DARTS, quiver(g, 'Can')]).toEqual([4, 4]);
    for (const word of ['pilot', 'kanat', 'bulut', 'tren', 'bilet']) g = toss(g, 'Can', word);
    expect([quiver(g, 'Can'), on(g, 'bilet')]).toEqual([0, []]);
    expect(quiver(fresh(2), 'Can')).toBe(3);
  });
  it('go back to their owners when the word opens, and all of them when the turn ends', () => {
    const g = toss(both(both(fresh(9), 'pilot'), 'kanat'), 'Ada', 'ayna');
    expect([quiver(g, 'Can'), quiver(g, 'Ada')]).toEqual([2, 1]);
    const right = open(g, 'pilot');
    expect([quiver(right, 'Can'), quiver(right, 'Ada')]).toEqual([3, 2]);
    for (const ended of [open(right, 'ayna', 'Mert'), pass(right)]) {
      expect([ended.clue, ended.darts]).toEqual([null, {}]);
      const next = give(ended, { word: 'X', number: 9 });
      expect([quiver(next, 'Can'), quiver(next, 'Ada')]).toEqual([4, 4]);
    }
  });
  it('say what somebody thinks and open nothing', () => {
    const g = both(fresh(), 'pilot');
    expect(agreed(g, 'pilot')).toBe(true);
    expect(g.open).toEqual({});
  });
  it('are only for words that are still closed', () => {
    const g = open(both(fresh(), 'pilot'), 'pilot');
    expect(toss(g, 'Can', 'pilot')).toBe(g);
    expect(toss(g, 'Can', 'nothing')).toBe(g);
  });
});

describe('opening', () => {
  it('from the desk only what enough darts are on', () => {
    const g = toss(fresh(), 'Can', 'pilot');
    expect(open(g, 'pilot')).toBe(g);
    expect(open(toss(g, 'Ada', 'pilot'), 'pilot').open).toEqual({ pilot: 'ours' });
  });
  it('the booth fills with wrong words, and is never full to the brim', () => {
    const after = (...words: boolean[]): number => words.reduce(soak, 0);
    expect(after(true)).toBe(0);
    expect(after(false)).toBeGreaterThan(after(false, true));
    expect(after(...Array.from({ length: 9 }, () => false))).toBe(SHOW.water.most);
    expect(SHOW.water.most).toBeLessThan(0.7);
  });
  it('a large team needs one more', () => {
    const g = give(start(owners(), 8), { word: 'UÇAK', number: 3 });
    expect([agreed(both(g, 'pilot'), 'pilot'), agreed(toss(both(g, 'pilot'), 'Ece', 'pilot'), 'pilot')]).toEqual([false, true]);
  });
  it('never needs more darts than there are guessers', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(needed)).toEqual([1, 2, 2, 2, 2, 3, 3, 3]);
  });
  it('one alone at the desks opens with their one dart', () => {
    const g = give(start(owners(), 1), { word: 'UÇAK', number: 3 });
    expect(open(g, 'pilot')).toBe(g);
    expect(open(toss(g, 'Can', 'pilot'), 'pilot').open).toEqual({ pilot: 'ours' });
  });
  it('a right word gives its darts back and leaves the others', () => {
    const g = open(both(both(fresh(), 'pilot'), 'kanat'), 'pilot');
    expect([on(g, 'pilot').length, on(g, 'kanat').length, quiver(g, 'Can'), g.used]).toEqual([0, 2, 3, 1]);
  });
  it.each(['ayna', 'tuz'])('a wrong one (%s) ends the turn and clears the board', (word) => {
    const g = open(both(both(fresh(), word), 'kanat'), word);
    expect([g.clue, g.darts, g.over]).toEqual([null, {}, null]);
    expect(g.wrongs).toEqual({});
  });
  it('the number and one more, and then the turn is over', () => {
    let g = fresh(1);
    g = open(both(g, 'pilot'), 'pilot');
    expect(g.clue).not.toBeNull();
    g = open(both(g, 'kanat'), 'kanat');
    expect(g.clue).toBeNull();
  });
  it('the cat ends everything, whoever woke it', () => {
    expect(open(both(fresh(), 'gölge'), 'gölge').over).toBe('cat');
    expect(open(fresh(), 'gölge', 'Mert')).toMatchObject({ over: 'cat', wrongs: { Mert: 1 } });
  });
  it('all nine win, all eight of theirs lose, also when we find the last one for them', () => {
    const nine = BOARDS[0]!.words.ours.reduce((g, w) => open(g.clue ? g : give(g, { word: 'X', number: 1 }), w, 'Can'), fresh(1));
    expect(nine.over).toBe('won');
    const seven = BOARDS[0]!.words.theirs.slice(1).reduce(rival, start(owners()));
    expect(seven.over).toBeNull();
    expect(open(give(seven, { word: 'X', number: 1 }), 'dalga', 'Mert').over).toBe('lost');
  });
});

describe('going alone', () => {
  it('needs no darts, and counts for whoever went', () => {
    const g = open(fresh(), 'pilot', 'Can');
    expect([g.open['pilot'], g.dared, g.wrongs]).toEqual(['ours', { Can: 1 }, {}]);
  });
  it('never runs out, and starts farther back with every wrong one', () => {
    let g = fresh();
    expect(laps(g, 'Mert')).toBe(0);
    for (const word of ['ayna', 'masa', 'zil', 'kalem']) g = open(give(g, { word: 'X', number: 1 }), word, 'Mert');
    expect(g.wrongs).toEqual({ Mert: 4 });
    expect(laps(g, 'Mert')).toBe(SHOW.walk.laps);
    expect(open(give(g, { word: 'X', number: 1 }), 'pilot', 'Mert').open['pilot']).toBe('ours');
  });
  it('is stopped by two darts, not by one', () => expect([0, 1, 2, 3].map(stopped)).toEqual([false, false, true, true]));
});

describe('the end of a turn', () => {
  it('nobody passes before a word has been tried', () => {
    const g = fresh();
    expect([canPass(g), pass(g)]).toEqual([false, g]);
    expect(pass(open(both(g, 'pilot'), 'pilot')).clue).toBeNull();
  });
  it('the rival opens its own words, and only between our turns', () => {
    const g = fresh();
    expect(rival(g, 'dalga')).toBe(g);
    for (const word of ['pilot', 'gölge']) expect(rival(start(owners()), word).open).toEqual({});
    expect(rival(start(owners()), 'ayna').open).toEqual({ ayna: 'none' });
  });
});

describe('the clues of the trial', () => {
  it.each(BOARDS.map((b, i) => [i, b] as const))('board %i: those of the rival name all eight of its words once', (i, b) => {
    expect(RIVALS[i]!.flatMap((c) => c.means).sort()).toEqual([...b.words.theirs].sort());
    for (const c of RIVALS[i]!) expect(Object.keys(owners(b))).not.toContain(c.word.toLocaleLowerCase('tr'));
  });
  it('come once each, then again for what was missed, and never for nothing', () => {
    const b = BOARDS[0]!;
    expect(nextHint(b, { open: {} }, [])).toMatchObject({ word: 'UÇAK', number: 3 });
    expect(nextHint(b, { open: { pilot: 'ours', kanat: 'ours' } }, ['UÇAK'])).toMatchObject({ word: 'YOLCULUK' });
    expect(nextHint(b, { open: { pilot: 'ours', kanat: 'ours' } }, b.hints.map((h) => h.word))).toMatchObject({ word: 'UÇAK', number: 1, means: ['bulut'] });
    expect(nextHint(b, { open: Object.fromEntries(b.words.ours.map((w) => [w, 'ours'])) as Game['open'] }, [])).toBeNull();
    expect(nextRival(0, { open: { dalga: 'theirs' } }, [])).toMatchObject({ word: 'DENİZ', number: 1 });
  });
});

import { describe, expect, it } from 'vitest';
import { alone, aloneLines, asked, atDesk, click, darts, desk, hold, jab, mayTake, quiver, receive, teller, streakOf } from './model';
import { game, type Seat } from './testing';
import { LINES } from '../yarisma/lines';

describe('what the messages add up to', () => {
  it('knows who sits where, and that a game has begun', () => {
    const { on, off, owl } = game();
    const v = on.desks[0]!.client.view!;
    expect(on.desks[0]!.happened).toContainEqual({ t: 'game', fresh: true });
    expect(desk(v, v.turn)).toHaveLength(2);
    expect(teller(v, v.turn)).toBe(on.teller.client.me);
    expect(v.cards.every((c) => c === null)).toBe(true);
    expect(atDesk(on.desks[0]!.client)).toBe(false);
    expect(click(on.desks[0]!.client, 3)).toEqual({ why: 'turn' });
    expect(click(off.desks[0]!.client, 3)).toEqual({ why: 'turn' });
    expect(click(owl.client, 3)).toEqual({ why: 'watching' });
  });

  it('knows when the microphone of a narrator who has left is ours to take', () => {
    const { host, now, on, off, owl } = game();
    const team = on.desks[0]!.client.view!.turn;
    expect(mayTake(on.desks[0]!.client, team)).toBe(false);
    host.close(on.teller, now());
    expect(teller(on.desks[0]!.client.view!, team)).toBeNull();
    expect(mayTake(on.desks[0]!.client, team)).toBe(true);
    expect(mayTake(off.desks[0]!.client, team)).toBe(false);
    expect(mayTake(owl.client, team)).toBe(true);
  });

  it('tells a clue, a dart, its opening, and the pass', () => {
    const { on, say, ask, card } = game();
    const [one, two] = on.desks as [Seat, Seat];
    for (const s of on.desks) s.take();
    say(on.teller, { t: 'clue', word: 'KIŞ', number: 2 });
    expect(one.take()).toContainEqual({ t: 'clue', team: one.client.view!.turn, word: 'KIŞ', number: 2 });
    expect(atDesk(one.client)).toBe(true);
    expect(quiver(one.client)).toBe(3);
    const right = card(one.client.view!.turn);

    // The bell is closed before the first word
    expect(click(one.client, 'bell')).toEqual({ why: 'bell' });
    expect(hold(one.client, 'bell')).toEqual({ why: 'bell' });
    // One dart is not enough: held, it walks
    expect(click(one.client, right)).toEqual({ send: { t: 'dart', on: right } });
    ask(one, { t: 'dart', on: right });
    expect(quiver(one.client)).toBe(2);
    expect(hold(one.client, right)).toEqual({ send: { t: 'walk', card: right } });
    expect(two.take()).toContainEqual({ t: 'dart', by: one.client.me, on: right });
    ask(two, { t: 'dart', on: right });
    expect(hold(one.client, right)).toEqual({ send: { t: 'open', card: right } });

    one.take();
    two.take();
    ask(one, { t: 'open', card: right });
    const [opened] = one.take();
    expect(opened).toMatchObject({ t: 'open', card: right, by: one.client.me, alone: false, owner: one.client.view!.turn, darts: [one.client.me, two.client.me] });
    // Their darts are back: that is no news of its own
    expect(two.take().filter((h) => h.t === 'undart')).toEqual([]);
    expect(quiver(one.client)).toBe(3);

    expect(click(one.client, 'bell')).toEqual({ send: { t: 'dart', on: 'bell' } });
    ask(one, { t: 'dart', on: 'bell' });
    expect(hold(one.client, 'bell')).toBeNull();
    ask(two, { t: 'dart', on: 'bell' });
    expect(hold(one.client, 'bell')).toEqual({ send: { t: 'pass' } });
    const team = one.client.view!.turn;
    one.take();
    ask(one, { t: 'pass' });
    expect(one.take()).toEqual([{ t: 'pass', team }]);
    expect(one.client.sent).toEqual([]);
  });

  it('shows our own dart at once and takes it back when the server says no', () => {
    const { on, say, card, now } = game();
    const one = on.desks[0]!;
    say(on.teller, { t: 'clue', word: 'KIŞ', number: 1 });
    const right = card(one.client.view!.turn);
    one.holding = true;
    // Three darts while the line is slow; the server will refuse the third
    const target = [right, card('none'), card('none', 1)];
    for (const on_ of target) {
      const [client, happened] = asked(one.client, { t: 'dart', on: on_ }, now());
      one.client = client;
      expect(happened).toEqual([{ t: 'dart', by: one.client.me, on: on_ }]);
      say(one, { t: 'dart', on: on_ }, 100);
    }
    expect(darts(one.client).map((d) => d.on)).toEqual(target);
    one.take();
    one.release();
    expect(darts(one.client).map((d) => d.on)).toEqual(target.slice(0, 2));
    expect(one.take()).toContainEqual({ t: 'refused', message: { t: 'dart', on: target[2] } });
    expect(one.client.sent).toEqual([]);
  });

  it('waits for no answer to a line, and lets the no for a lost pencil find the pencil', () => {
    const { on, now } = game();
    let c = on.desks[0]!.client;
    const pad = { opening: 0, by: null, ends: null, strokes: [] };
    [c] = receive(c, { t: 'g', now: now(), set: { pad } }, now());
    for (const m of [{ t: 'stroke', points: [[1, 1]] }, { t: 'drawn' }] as const) expect(asked(c, m, now())[0].sent).toEqual([]);
    [c] = asked(c, { t: 'pencil' }, now());
    // Another was quicker: what they did arrives before the no to us does
    [c] = receive(c, { t: 'g', now: now(), set: { pad: { ...pad, by: c.me + 1 } } }, now());
    [c] = asked(c, { t: 'clap' }, now());
    expect(receive(c, { t: 'no' }, now())[1]).toContainEqual({ t: 'refused', message: { t: 'pencil' } });
  });

  it('is done with a pencil when it is ours, and with a tear when the paper is down', () => {
    const { on, now } = game();
    let c = on.desks[0]!.client;
    const drawn = [{ opening: 0, by: 2, strokes: [[[1, 1]] as const] }];
    [c] = receive(c, { t: 'g', now: now(), set: { papers: drawn } }, now());
    [c] = asked(c, { t: 'tear', opening: 0 }, now());
    [c] = asked(c, { t: 'pencil' }, now());
    [c] = receive(c, { t: 'g', now: now(), set: {} }, now());
    expect(c.sent).toHaveLength(2);
    [c] = receive(c, { t: 'g', now: now(), set: { papers: [{ opening: 0, by: null, strokes: null }], pad: { opening: 1, by: c.me, ends: 1, strokes: [] } } }, now());
    expect(c.sent).toEqual([]);
  });

  it('follows a walk: the duck, a dart at them, and the arrival', () => {
    const { on, say, ask, wait, card } = game();
    const [one, two] = on.desks as [Seat, Seat];
    say(on.teller, { t: 'clue', word: 'KIŞ', number: 1 });
    const none = card('none');
    two.take();
    ask(one, { t: 'walk', card: none });
    expect(two.take()).toContainEqual({ t: 'walk', by: one.client.me, card: none });
    expect(click(one.client, 3)).toEqual({ why: 'away' });
    expect(alone(one.client, null)).toEqual({ send: { t: 'recall' } });
    expect(jab(one.client)).toBeNull();
    expect(jab(two.client)).toEqual({ send: { t: 'jab' } });
    say(one, { t: 'duck' }, 100);
    expect(two.take()).toEqual([{ t: 'duck', by: one.client.me }]);
    say(two, { t: 'jab' }, 100);
    expect(two.take()).toContainEqual({ t: 'jab', by: two.client.me });
    wait(4000);
    const happened = two.take();
    expect(happened).toContainEqual(expect.objectContaining({ t: 'open', card: none, alone: true, by: one.client.me, owner: 'none' }));
    expect(happened.some((h) => h.t === 'home')).toBe(false);
  });

  it('tells a walker who turns back from one who is stopped', () => {
    const { on, say, ask, wait, card } = game();
    const [one, two] = on.desks as [Seat, Seat];
    say(on.teller, { t: 'clue', word: 'KIŞ', number: 1 });
    const none = card('none');
    ask(one, { t: 'walk', card: none });
    two.take();
    ask(one, { t: 'recall' });
    expect(two.take()).toContainEqual({ t: 'home', by: one.client.me, card: none, stopped: false });
    ask(one, { t: 'walk', card: none });
    say(two, { t: 'jab' }, 100);
    say(two, { t: 'jab' }, 850);
    wait(700);
    const happened = two.take();
    expect(happened).toContainEqual({ t: 'hit', by: two.client.me });
    expect(happened).toContainEqual({ t: 'home', by: one.client.me, card: none, stopped: true });
  });

  it('knows how it ends, and the next game is a new one', () => {
    const { on, off, owl, seats, say, card } = game();
    say(on.teller, { t: 'clue', word: 'KIŞ', number: 1 });
    const cat = card('cat');
    for (const s of on.desks) say(s, { t: 'dart', on: cat });
    owl.take();
    say(on.desks[0]!, { t: 'open', card: cat });
    expect(owl.take()).toContainEqual({ t: 'over', winner: off.teller.client.view!.you.team, why: 'cat' });
    expect(owl.client.view!.cards.every((c) => c !== null)).toBe(true);
    expect(owl.client.room!.phase).toBe('end');
    // Both microphones have to be held again, and it is the room's owner who starts
    for (const s of [off.teller, on.teller]) say(s, { t: 'mic', team: s.client.view!.you.team! });
    say(seats[0]!, { t: 'start' });
    expect(owl.take().filter((h) => h.t === 'game')).toEqual([{ t: 'game', fresh: true }]);
    expect(owl.client.view!.opens).toEqual([]);
  });
});

describe('a streak that shows', () => {
  it('is three games in a row, won or lost', () => {
    const c = game().on.teller.client;
    const of = (games: number) => streakOf({ ...c, room: { ...c.room!, streaks: { 1: games } } }, 1);
    expect([of(2), of(3), of(7), of(-2), of(-3), of(0)]).toEqual([null, 'flame', 'flame', null, 'cloud', null]);
    expect(streakOf(c, 2)).toBeNull();
  });
});

describe('what is said about a wrong card opened alone', () => {
  const warned = (guessers: number, mine: boolean): boolean => aloneLines({ guessers, mine }).includes(LINES.warned);

  it('claims a warning only where there was somebody else to warn, and never to the one who did it', () => {
    expect(warned(2, false)).toBe(true);
    expect(warned(1, false)).toBe(false);
    expect(warned(3, true)).toBe(false);
    expect(aloneLines({ guessers: 1, mine: true }).length).toBeGreaterThan(0);
  });
});

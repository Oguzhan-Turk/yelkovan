import { describe, expect, it } from 'vitest';
import { WORDS } from '../content/word-list';
import { createRng } from '../engine/rng';
import { WORD_GAME, WORD_ROOM } from './config';
import { WORD_PROTOCOL, cleanClue, decodeClient, encodeClient, type ClientMessage, type Hello } from './protocol';
import { WordRoom } from './room';
import { guessers, narrator, other, type Id, type Team } from './rules';
import { card } from './testing';

const hello = (name: string, key: string | null = null): Hello => ({ t: 'hello', v: WORD_PROTOCOL, name, look: 'blue', key });
function room(people: number, seed = 1): WordRoom {
  let n = seed;
  const r = new WordRoom(WORDS, { roll: createRng(seed), seeds: () => ({ words: ++n, key: [n, 2] }) });
  for (let i = 1; i <= people; i++) r.join(hello(`K${i}`), `key-number-${i}`, 0);
  return r;
}
const say = (r: WordRoom, id: Id, message: Exclude<ClientMessage, Hello>, now = 0): boolean => r.handle(id, message, now);
const seat = (r: WordRoom, blue: readonly Id[], red: readonly Id[] = []): WordRoom => {
  for (const id of blue) say(r, id, { t: 'seat', to: 'blue' });
  for (const id of red) say(r, id, { t: 'seat', to: 'red' });
  return r;
};
/** Somebody of every team that has people takes the microphone, by the die if nobody is named. */
const mics = (r: WordRoom, ...ids: readonly Id[]): WordRoom => {
  for (const id of ids) say(r, id, { t: 'mic', team: r.info().people.find((p) => p.id === id)!.seat as Team });
  for (const team of ['blue', 'red'] as const) { const p = r.info().people.find((q) => q.here && q.seat === team); if (p) say(r, p.id, { t: 'die' }); }
  return r;
};
/** Blue has 1 and 2 (and 5), red 3 and 4; it has begun, with 1 and 3 telling. */
function begun(people = 4): WordRoom {
  const r = seat(room(people), [1, 2, 5].slice(0, people - 2), [3, 4]);
  for (const [id, team] of [[1, 'blue'], [3, 'red']] as const) say(r, id, { t: 'mic', team });
  expect(say(r, 1, { t: 'start' })).toBe(true);
  return r;
}

describe('what a client may send', () => {
  const read = (m: unknown) => { const d = decodeClient(typeof m === 'string' ? m : JSON.stringify(m)); return d.ok ? d.message : d.why; };
  it('a clue is one word of Latin letters, in capitals', () => {
    expect(['kitaplık', 'KAR-TOPU', 'ru\u0308zga^r', 'hâlâ', 'a'].map(cleanClue)).toEqual(['KİTAPLIK', 'KAR-TOPU', 'RÜZGÂR', 'HÂLÂ', 'A']);
    for (const bad of ['', 'iki söz', 'B12', '-kar', 'kar-', 'k--r', '^', 'k^k^', 'КАЛЕ', '😀', 'a'.repeat(25), 'a\nb', 7, null]) expect(cleanClue(bad), String(bad)).toBeNull();
    expect(cleanClue('a'.repeat(24))).toHaveLength(24);
  });
  it('unknown fields are left out, and nonsense is nothing', () => {
    expect(read({ t: 'open', card: 3, owner: 'blue', by: 9 })).toEqual({ t: 'open', card: 3 });
    expect(read({ ...hello('Ada'), wear: '8455588' })).toEqual({ ...hello('Ada'), wear: '8455588' });
    expect(read({ ...hello(' a\u200bli '), who: 'F'.repeat(32), former: ['a'.repeat(32)], bot: 'yes', wear: 'x' })).toEqual(hello('ali'));
    const who = 'f'.repeat(32);
    const former = Array.from({ length: 8 }, (_, i) => String(i).repeat(32));
    expect(read({ ...hello('ali'), who, former: [...former, 5, who], bot: true })).toEqual({ ...hello('ali'), who, former, bot: true });
    expect(encodeClient({ ...hello('👩‍🚀'.repeat(12)), key: 'k'.repeat(64), look: 'turquoise', wear: '8455588', who, former, bot: true }).length).toBeLessThan(WORD_ROOM.messageLength);
    expect([read({ t: 'claim', n: 3 }), read({ t: 'claim', n: 0 }), read({ t: 'unclaim', n: 1 }), read({ t: 'split' })]).toEqual([{ t: 'claim', n: 3 }, 'broken', { t: 'unclaim' }, 'broken']);
    expect([{ t: 'pace', pace: 'slow' }, { t: 'pace', pace: null }, { t: 'pace' }, { t: 'pace', pace: 'later' }, { t: 'hold', on: 'bell', at: 5 }, { t: 'hold', on: 25 }, { t: 'unhold' }, { t: 'clap' }].map(read)).toEqual([{ t: 'pace', pace: 'slow' }, { t: 'pace', pace: null }, 'broken', 'broken', { t: 'hold', on: 'bell' }, 'broken', { t: 'unhold' }, { t: 'clap' }]);
    for (const bad of [{ t: 'open', card: 25 }, { t: 'open', card: '3' }, { t: 'dart', on: -1 }, { t: 'clue', word: 'KAR', number: 10 }, { t: 'mic', team: 'none' }, { t: 'pose', pose: 1.5 }, { t: 'wish', fill: 'lava' },
      { t: 'constructor' }, { t: '__proto__' }, {}, [], null, 'p{', '"x"', `{"t":"pass","x":"${'x'.repeat(1100)}"}`, { ...hello('a'), look: 'red' }, { ...hello('a'), key: 'x' }, { t: 'seat', to: null }]) expect(read(bad), JSON.stringify(bad)).toBe('broken');
    expect(read({ ...hello('a'), v: 0 })).toBe('version');
    expect(decodeClient(new ArrayBuffer(4)).ok).toBe(false);
  });
});

describe('before a game', () => {
  it('starts with a narrator and a guesser on both sides, or two or three people on one', () => {
    const ready = (blue: number, red: number): boolean => mics(seat(room(12), [1, 2, 3, 4].slice(0, blue), [5, 6, 7, 8].slice(0, red))).info().ready;
    expect([ready(2, 2), ready(4, 2), ready(2, 0), ready(0, 3), ready(1, 0), ready(4, 0), ready(3, 1), ready(0, 0)]).toEqual([true, true, true, true, false, false, false, false]);
    const alone = mics(seat(room(2), [], [1, 2]));
    say(alone, 1, { t: 'start' });
    expect(alone.game!.rival).toBe('blue');
  });
  it('never with a microphone that hangs: who tells is for the team to decide', () => {
    const r = seat(room(6), [1, 2], [3, 4]);
    say(r, 6, { t: 'seat', to: 'owl' });
    const start = (): boolean => say(r, 1, { t: 'start' });
    expect([r.info().ready, start()]).toEqual([false, false]);
    say(r, 2, { t: 'mic', team: 'blue' });
    expect([r.info().ready, start(), r.info().mics]).toEqual([false, false, { blue: 2, red: null }]);
    say(r, 3, { t: 'mic', team: 'red' });
    expect([r.info().ready, start()]).toEqual([true, true]);
    expect([narrator(r.game!, 'blue'), narrator(r.game!, 'red')]).toEqual([2, 3]);
    expect([5, 6].map((id) => r.game!.people[id]!.role)).toEqual(['owl', 'owl']);
    expect(start()).toBe(false);
  });
  it('whoever came first pulls and starts, and the next one as soon as they are gone', () => {
    const r = mics(seat(room(4), [1, 2], [3, 4]), 2);
    expect([r.info().host, r.info().open]).toEqual([1, false]);
    for (const id of [2, 3, 4]) expect([say(r, id, { t: 'start' }), say(r, id, { t: 'mix' })]).toEqual([false, false]);
    r.drop(1, 0);
    expect(r.info().host).toBe(2);
    r.join(hello('K1', 'key-number-1'), 'x', 0);
    expect(r.info().host).toBe(1);
    // Also from the shelf of the owls
    say(r, 1, { t: 'seat', to: 'owl' });
    expect(say(r, 1, { t: 'mix' })).toBe(true);
  });
  it('after thirty seconds in which a game could start, everybody who sits may', () => {
    const r = seat(room(5), [1, 2], [3, 4]);
    say(r, 5, { t: 'seat', to: 'owl' });
    expect(r.due).toBeNull();
    mics(r, 1, 3);
    expect(r.due).toBe(WORD_ROOM.openMs);
    r.advance(WORD_ROOM.openMs - 1);
    expect([r.info().open, say(r, 4, { t: 'start' }, WORD_ROOM.openMs - 1)]).toEqual([false, false]);
    // Whatever makes it impossible for a moment begins the wait again
    say(r, 1, { t: 'hand', to: 0 }, 20_000);
    expect(r.due).toBeNull();
    say(r, 1, { t: 'mic', team: 'blue' }, 25_000);
    expect(r.due).toBe(25_000 + WORD_ROOM.openMs);
    r.advance(25_000 + WORD_ROOM.openMs);
    expect([r.info().open, r.due]).toEqual([true, null]);
    expect(say(r, 5, { t: 'start' }, 56_000)).toBe(false);
    expect(say(r, 4, { t: 'start' }, 56_000)).toBe(true);
    expect(r.info().open).toBe(false);
  });
  it('a team has nine places', () => {
    const r = seat(room(10), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(say(r, 10, { t: 'seat', to: 'blue' })).toBe(false);
    // Away does not hold a place, and is not pushed out by coming back
    r.drop(1, 0);
    expect(say(r, 10, { t: 'seat', to: 'blue' })).toBe(true);
    r.join(hello('K1', 'key-number-1'), 'x', 0);
    expect(r.info().people.map((p) => p.seat).filter((s) => s === 'blue')).toHaveLength(9);
  });
  it('the microphone is taken, handed over, hung up, or given by the die', () => {
    const r = seat(room(4), [1, 2], [3, 4]);
    const mic = () => r.info().mics.blue;
    expect([say(r, 3, { t: 'mic', team: 'blue' }), say(r, 1, { t: 'mic', team: 'blue' }), say(r, 2, { t: 'mic', team: 'blue' }), say(r, 2, { t: 'die' }), mic()]).toEqual([false, true, false, false, 1]);
    expect([say(r, 2, { t: 'hand', to: 2 }), say(r, 1, { t: 'hand', to: 3 }), say(r, 1, { t: 'hand', to: 2 }), mic()]).toEqual([false, false, true, 2]);
    expect([say(r, 2, { t: 'hand', to: 0 }), mic(), say(r, 1, { t: 'die' }), mic() !== null]).toEqual([true, null, true, true]);
    say(r, mic()!, { t: 'seat', to: 'owl' });
    expect(mic()).toBeNull();
    say(r, 3, { t: 'mic', team: 'red' });
    r.drop(3, 0);
    expect(r.info().mics.red).toBeNull();
  });
  it('the die spares newcomers and favours whoever has not told for longest', () => {
    const told = new Map<Id, number>();
    for (let seed = 1; seed <= 200; seed++) {
      const r = seat(room(4, seed), [1, 2], [3, 4]);
      mics(r, 1);
      say(r, 1, { t: 'start' });
      r.drop(3, 0); r.drop(4, 0);
      r.advance(WORD_ROOM.stuckMs);
      r.join(hello('neu'), 'key-number-5', WORD_ROOM.stuckMs);
      say(r, 5, { t: 'seat', to: 'blue' }, WORD_ROOM.stuckMs);
      say(r, 5, { t: 'die' }, WORD_ROOM.stuckMs);
      const who = r.info().mics.blue!;
      told.set(who, (told.get(who) ?? 0) + 1);
    }
    expect(told.has(5)).toBe(false);
    expect(told.get(2)!).toBeGreaterThan(2 * told.get(1)!);
    expect(told.get(1)!).toBeGreaterThan(5);
  });
  it('the lever deals everybody but the owls, hangs the microphones up and tells who pulled', () => {
    const count = (n: number): number[] => {
      const r = room(n + 1);
      say(r, n + 1, { t: 'seat', to: 'owl' });
      expect(say(r, 1, { t: 'mix' })).toBe(n >= 2);
      expect(r.info().mix).toEqual(n >= 2 ? { by: 1, count: 1 } : null);
      const [blue, red, owls] = (['blue', 'red', 'owl'] as const).map((s) => r.info().people.filter((p) => p.seat === s).length) as [number, number, number];
      // Which of the two has one more is for the dice
      return [Math.max(blue, red), Math.min(blue, red), owls];
    };
    expect([2, 3, 4, 7, 18, 20].map(count)).toEqual([[2, 0, 1], [3, 0, 1], [2, 2, 1], [4, 3, 1], [9, 9, 1], [9, 9, 1]]);
    expect(count(1)).toEqual([0, 0, 1]);
    const r = mics(seat(room(4), [1, 2], [3, 4]));
    expect([say(r, 1, { t: 'mix' }), r.info().mics, r.info().mix]).toEqual([true, { blue: null, red: null }, { by: 1, count: 1 }]);
  });
  it('the lever empties the board, for whoever comes in later too', () => {
    const r = begun();
    r.drop(4, 0);
    r.advance(WORD_ROOM.stuckMs);
    const at = WORD_ROOM.stuckMs;
    r.join(hello('K4', 'key-number-4'), 'x', at);
    expect(r.info().phase).toBe('end');
    say(r, 1, { t: 'mix' }, at);
    expect([r.info().phase, r.info().played.length]).toEqual(['waiting', 1]);
    say(mics(r), 1, { t: 'start' }, at);
    expect(r.info().phase).toBe('game');
  });
  it('the lever remembers the games of the evening, also who came to a chair in the middle', () => {
    const r = room(5);
    say(r, 5, { t: 'seat', to: 'owl' });
    seat(r, [1, 2], [3, 4]);
    let now = 0;
    const together = (): string => { const s = r.info().people.filter((p) => p.id < 5).map((p) => p.seat); return s.map((x) => (x === s[0] ? 1 : 0)).join(''); };
    const seen = [together()];
    for (let i = 0; i < 2; i++) {
      say(mics(r), 1, { t: 'start' }, now);
      // Everybody but two is gone for a minute: broken off
      for (const id of [3, 4]) r.drop(id, now);
      for (const id of [1, 2]) r.drop(id, now);
      now += WORD_ROOM.stuckMs;
      r.advance(now);
      for (const id of [1, 2, 3, 4]) r.join(hello('', `key-number-${id}`), 'x', now);
      expect(say(r, 1, { t: 'mix' }, now)).toBe(true);
      seen.push(together());
    }
    expect(new Set(seen).size).toBe(3);
  });
});

describe('the sand glass on the stage', () => {
  it('is put there and taken away by whoever may start, seen by everybody, and the game is played with it', () => {
    const r = mics(seat(room(5), [1, 2], [3, 4]));
    expect([r.info().pace, say(r, 2, { t: 'pace', pace: 'slow' }), say(r, 5, { t: 'pace', pace: 'slow' }), say(r, 1, { t: 'pace', pace: null })]).toEqual([null, false, false, false]);
    expect([say(r, 1, { t: 'pace', pace: 'slow' }), r.info().pace, say(r, 1, { t: 'pace', pace: null }), r.info().pace]).toEqual([true, 'slow', true, null]);
    // Whoever sits may as well, once a start has been left to wait
    r.advance(WORD_ROOM.openMs);
    expect([say(r, 4, { t: 'pace', pace: 'normal' }, WORD_ROOM.openMs), say(r, 5, { t: 'pace', pace: 'fast' }, WORD_ROOM.openMs)]).toEqual([true, false]);
    say(r, 1, { t: 'start' }, 40_000);
    expect(r.game).toMatchObject({ pace: 'normal', clock: { part: 'clue', still: 40_000 + WORD_GAME.timer.stands.opening } });
    expect(say(r, 1, { t: 'pace', pace: null }, 41_000)).toBe(false);
    expect(r.info().pace).toBe('normal');
  });
  it('a team that nobody tells for loses its time, and the game goes on', () => {
    const s = mics(seat(room(6), [1, 2, 5], [3, 4, 6]), 1, 3);
    say(s, 1, { t: 'pace', pace: 'fast' });
    say(s, 1, { t: 'start' });
    const first = s.game!.turn;
    s.drop(narrator(s.game!, first)!, 1000);
    expect(s.due).toBe(s.game!.clock!.ends + WORD_GAME.timer.graceMs);
    s.advance(s.due!);
    expect([s.running, s.game!.turn, narrator(s.game!, first)]).toEqual([true, other(first), null]);
  });
});
describe('applause', () => {
  it('is for whoever only watches, once in a while for the whole room, and seen by everybody', () => {
    const r = begun(5);
    r.join(hello('Baykuş'), 'key-number-6', 0);
    r.join(hello('Baykuş 2'), 'key-number-7', 0);
    expect([1, 2, 3, 5].map((id) => say(r, id, { t: 'clap' }))).toEqual([false, false, false, false]);
    expect([say(r, 6, { t: 'clap' }, 100), r.info().clap]).toEqual([true, { by: 6, count: 1 }]);
    expect([say(r, 7, { t: 'clap' }, 100 + WORD_ROOM.clapMs - 1), say(r, 7, { t: 'clap' }, 100 + WORD_ROOM.clapMs), r.info().clap]).toEqual([false, true, { by: 7, count: 2 }]);
  });
  it('is not for an owl who sat with a team or has seen the key: it could mean something', () => {
    const r = begun(5);
    r.join(hello('Biri'), 'key-number-6', 0);
    say(r, 6, { t: 'sit', to: 'red' });
    say(r, 6, { t: 'sit', to: 'owl' });
    r.drop(1, 0);
    r.join(hello('K1', 'key-number-1'), 'x', 0);
    expect([r.game!.people[6]!.role, r.game!.people[1]!.role, say(r, 6, { t: 'clap' }), say(r, 1, { t: 'clap' })]).toEqual(['owl', 'owl', false, false]);
  });
  it('between two games it is for whoever sits nowhere', () => {
    const r = seat(room(3), [1]);
    say(r, 2, { t: 'seat', to: 'owl' });
    expect([say(r, 1, { t: 'clap' }), say(r, 2, { t: 'clap' }), say(r, 3, { t: 'clap' }, WORD_ROOM.clapMs)]).toEqual([false, true, true]);
  });
});

describe('a game and the next one', () => {
  it('one press starts the next: same teams, microphones hang, new words, other fillings', () => {
    const r = begun();
    const first = r.game!;
    const teller = narrator(first, first.turn)!;
    expect(say(r, 2, { t: 'seat', to: 'red' })).toBe(false);
    say(r, teller, { t: 'clue', word: 'ZZZ', number: 1 }, 1000);
    const [a] = guessers(first, first.turn) as [Id];
    say(r, a, { t: 'dart', on: card(first, 'cat') }, 2000);
    expect(say(r, a, { t: 'open', card: card(first, 'cat') }, 95_000)).toBe(true);
    const { phase, played, mics, people } = r.info();
    expect([phase, played, mics]).toEqual(['end', [{ winner: other(first.turn), why: 'cat', rival: null, ms: 95_000 }], { blue: null, red: null }]);
    expect(people.map((p) => p.seat)).toEqual(['blue', 'blue', 'red', 'red']);
    expect(people.map((p) => p.told)).toEqual([true, false, true, false]);
    // The microphones are for the next one, at once
    expect([say(r, 1, { t: 'start' }, 95_500), say(r, 2, { t: 'mic', team: 'blue' }, 95_500), say(r, 3, { t: 'die' }, 95_500)]).toEqual([false, true, true]);
    expect(say(r, 1, { t: 'start' }, 96_000)).toBe(true);
    expect(r.game!.words).not.toEqual(first.words);
    expect(r.game!.before[first.turn]).not.toBeNull();
    expect(r.info().played).toHaveLength(1);
  });
  it('a walk that arrives while nobody presses anything', () => {
    const r = begun(5);
    const g = r.game!;
    const [a] = guessers(g, g.turn) as [Id];
    say(r, narrator(g, g.turn)!, { t: 'clue', word: 'ZZZ', number: 1 }, 0);
    say(r, a, { t: 'walk', card: card(g, 'none') }, 100);
    expect(r.due).toBe(100 + WORD_GAME.walk.ms);
    r.advance(r.due! - 1);
    expect(r.game!.opens).toHaveLength(0);
    r.advance(r.due!);
    expect(r.game!.opens).toHaveLength(1);
  });
  it('is broken off when a team cannot go on for a minute, and not before', () => {
    const r = begun();
    r.drop(4, 5000);
    expect(r.due).toBe(5000 + WORD_ROOM.stuckMs);
    r.join(hello('K4', 'key-number-4'), 'x', 50_000);
    expect([r.due, r.game!.people[4]!.role]).toEqual([null, 'guesser']);
    // The narrator is gone, and the only guesser cannot tell as well
    r.drop(3, 60_000);
    r.advance(60_000 + WORD_ROOM.stuckMs - 1);
    expect(r.running).toBe(true);
    r.advance(60_000 + WORD_ROOM.stuckMs);
    expect(r.info().played).toEqual([{ winner: null, why: 'broken', rival: null, ms: 60_000 + WORD_ROOM.stuckMs }]);
  });
  it('goes on when somebody takes the microphone, or its narrator comes back as an owl and does', () => {
    const r = begun();
    r.drop(3, 0);
    r.join(hello('K3', 'key-number-3'), 'x', 1000);
    expect([r.game!.people[3]!.role, r.due]).toEqual(['owl', null]);
    expect(say(r, 3, { t: 'mic', team: 'red' }, 2000)).toBe(true);
    expect(narrator(r.game!, 'red')).toBe(3);
  });
  it('late people watch, and sit down for the next one', () => {
    const r = begun();
    const { id } = r.join(hello('Geç'), 'key-number-9', 10)!;
    expect(r.game!.people[id]).toEqual({ role: 'owl', team: null, here: true });
    expect(say(r, id, { t: 'seat', to: 'blue' }, 20)).toBe(false);
  });
  it('a chair in a running game is one in the next as well', () => {
    const r = begun();
    const seatOf = (id: Id) => r.info().people.find((p) => p.id === id)!.seat;
    const { id } = r.join(hello('Geç'), 'key-number-9', 10)!;
    expect([say(r, id, { t: 'sit', to: 'red' }, 20), r.game!.people[id]!.role, seatOf(id)]).toEqual([true, 'guesser', 'red']);
    expect([say(r, id, { t: 'sit', to: 'owl' }, 30), seatOf(id), say(r, id, { t: 'sit', to: 'blue' }, 40), seatOf(id)]).toEqual([true, 'owl', false, 'owl']);
    // An owl who tells for a team belongs to it
    r.drop(3, 50);
    expect([say(r, id, { t: 'mic', team: 'red' }, 60), seatOf(id), narrator(r.game!, 'red')]).toEqual([true, 'red', id]);
    r.join(hello('K3', 'key-number-3'), 'x', 70);
    for (const to of ['red', 'blue'] as const) expect(say(r, 3, { t: 'sit', to }, 80)).toBe(false);
    // Between two games it is `seat` that moves people
    const fresh = room(2);
    expect(say(fresh, 1, { t: 'sit', to: 'blue' })).toBe(false);
  });
});

describe('whoever comes in the middle of a game', () => {
  const late = (r: WordRoom, n: number, more: Partial<Hello> = {}): Id => r.join({ ...hello(`G${n}`), ...more }, `late-key-${n}`, 0)!.id;
  const who = (c: string): string => c.repeat(32);
  const roleOf = (r: WordRoom, id: Id) => { const p = r.game!.people[id]; return p && (p.role === 'guesser' ? p.team : p.role); };
  const seatOf = (r: WordRoom, id: Id) => r.info().people.find((p) => p.id === id)?.seat;
  /** The team whose turn it is opens a word of nobody. */
  function turn(r: WordRoom): Team {
    const g = r.game!;
    const at = card(g, 'none');
    say(r, narrator(g, g.turn)!, { t: 'clue', word: 'ZZZ', number: 1 });
    for (const id of guessers(g, g.turn)) say(r, id, { t: 'dart', on: at });
    expect(say(r, guessers(g, g.turn)[0]!, { t: 'open', card: at })).toBe(true);
    expect(r.game!.turn).toBe(other(g.turn));
    return g.turn;
  }

  it('watches until the turn changes, and then has a chair: a tie is for the side whose turn it is not', () => {
    const r = begun();
    const [a, b, c] = [late(r, 1), late(r, 2), late(r, 3)];
    expect([a, b, c].map((id) => [roleOf(r, id), seatOf(r, id)])).toEqual([['owl', null], ['owl', null], ['owl', null]]);
    const rested = turn(r);
    expect([a, b, c].map((id) => roleOf(r, id))).toEqual([rested, other(rested), rested]);
    expect([a, b, c].map((id) => seatOf(r, id))).toEqual([rested, other(rested), rested]);
    // Like everybody who sits: also in the game after this one, and the lever knows whom they played with
    r.drop(3, 0); r.drop(4, 0);
    expect(seatOf(r, a)).toBe(rested);
  });
  it('sits with the shorter side', () => {
    const r = begun(5);
    const id = late(r, 1);
    turn(r);
    expect(roleOf(r, id)).toBe('red');
  });
  it('stays an owl when they have said so: before the start, on the way in, or by leaving a chair', () => {
    const r = seat(room(6), [1, 2], [3, 4]);
    say(r, 5, { t: 'seat', to: 'owl' });
    for (const [id, team] of [[1, 'blue'], [3, 'red']] as const) say(r, id, { t: 'mic', team });
    say(r, 1, { t: 'start' });
    const [watches, leaves] = [late(r, 1), late(r, 2)];
    expect([say(r, watches, { t: 'sit', to: 'owl' }), seatOf(r, watches), say(r, watches, { t: 'sit', to: 'owl' })]).toEqual([true, 'owl', false]);
    turn(r);
    expect(roleOf(r, leaves)).not.toBe('owl');
    expect(say(r, leaves, { t: 'sit', to: 'owl' })).toBe(true);
    turn(r); turn(r);
    // 6 was there before the start and sat nowhere: nobody decides for them
    expect([5, 6, watches, leaves].map((id) => roleOf(r, id))).toEqual(['owl', 'owl', 'owl', 'owl']);
  });
  it('a lost line changes nothing: who has a chair to come, and who has not', () => {
    const r = seat(room(7), [1, 2], [3, 4]);
    say(r, 5, { t: 'seat', to: 'owl' });
    // Neither the owl nor 7 is there when it starts; 6 is, and has said nothing
    r.drop(5, 0); r.drop(7, 0);
    for (const [id, team] of [[1, 'blue'], [3, 'red']] as const) say(r, id, { t: 'mic', team });
    say(r, 1, { t: 'start' });
    const id = late(r, 1);
    r.drop(6, 0); r.drop(id, 0);
    for (const n of [5, 6, 7]) r.join(hello(`K${n}`, `key-number-${n}`), 'x', 0);
    turn(r);
    expect(roleOf(r, id)).toBeUndefined();
    expect([5, 6].map((n) => roleOf(r, n))).toEqual(['owl', 'owl']);
    expect([roleOf(r, 7), seatOf(r, 5)]).toEqual([expect.stringMatching(/blue|red/), 'owl']);
    r.join(hello('G1', 'late-key-1'), 'x', 0);
    expect(roleOf(r, id)).toBe('owl');
    turn(r);
    expect(roleOf(r, id)).toMatch(/blue|red/);
  });
  it('one person with two pages has one chair at most, the page that came last', () => {
    const r = begun();
    const [first, second] = [late(r, 1, { who: who('a') }), late(r, 2, { who: who('b'), former: [who('a')] })];
    turn(r); turn(r);
    expect([roleOf(r, first), roleOf(r, second)]).toEqual(['owl', expect.stringMatching(/blue|red/)]);
    // What one page has said goes for the other
    say(r, second, { t: 'sit', to: 'owl' });
    turn(r); turn(r);
    expect([roleOf(r, first), roleOf(r, second)]).toEqual(['owl', 'owl']);
  });
  it('no other page of somebody who plays, watches or has seen the key', () => {
    let n = 0;
    const r = new WordRoom(WORDS, { roll: createRng(1), seeds: () => ({ words: ++n, key: [n, 2] }) });
    for (let i = 1; i <= 5; i++) r.join({ ...hello(`K${i}`), who: who(String(i)) }, `key-number-${i}`, 0);
    seat(r, [1, 2], [3, 4]);
    say(r, 5, { t: 'seat', to: 'owl' });
    for (const [id, team] of [[1, 'blue'], [3, 'red']] as const) say(r, id, { t: 'mic', team });
    say(r, 1, { t: 'start' });
    const pages = [1, 2, 5].map((i) => late(r, i, { who: who(String(i)) }));
    turn(r); turn(r);
    expect(pages.map((id) => roleOf(r, id))).toEqual(['owl', 'owl', 'owl']);
    // Has told since, and lost the line
    const teller = late(r, 9, { who: who('9') });
    r.drop(3, 0);
    expect(say(r, teller, { t: 'mic', team: 'red' })).toBe(true);
    r.drop(teller, 0);
    const again = late(r, 10, { who: who('9') });
    say(r, 4, { t: 'mic', team: 'red' });
    r.join(hello('K3', 'key-number-3'), 'x', 0);
    expect([roleOf(r, again), r.game!.people[again]!.knows]).toEqual(['owl', true]);
  });
  it('against the imaginary rival there is one chair for them, and nobody is pushed off', () => {
    const r = mics(seat(room(2), [1, 2]), 1);
    say(r, 1, { t: 'start' });
    const [a, b] = [late(r, 1), late(r, 2)];
    const g = r.game!;
    say(r, 1, { t: 'clue', word: 'ZZZ', number: 1 });
    const at = card(g, 'none');
    say(r, 2, { t: 'dart', on: at });
    expect([roleOf(r, a), say(r, 2, { t: 'open', card: at }), r.game!.phase]).toEqual(['owl', true, 'rival']);
    expect([roleOf(r, a), roleOf(r, b)]).toEqual(['blue', 'owl']);
  });
  it('whoever guesses without a seat for the next game may still leave the desk', () => {
    const r = begun(5);
    (r as unknown as { people: Map<Id, { seat: string | null }> }).people.get(5)!.seat = null;
    expect([say(r, 5, { t: 'sit', to: 'owl' }), roleOf(r, 5), seatOf(r, 5)]).toEqual([true, 'owl', 'owl']);
  });
  it('not a tenth at a table for nine', () => {
    const r = seat(room(18), [1, 2, 3, 4, 5, 6, 7, 8, 9], [10, 11, 12, 13, 14, 15, 16, 17, 18]);
    for (const [id, team] of [[1, 'blue'], [10, 'red']] as const) say(r, id, { t: 'mic', team });
    say(r, 1, { t: 'start' });
    const id = late(r, 1);
    turn(r); turn(r);
    expect(roleOf(r, id)).toBe('owl');
  });
});

describe('who starts', () => {
  const as = (r: WordRoom, n: string): Id => r.join({ ...hello(n), who: n.repeat(32) }, `key-of-${n}`, 0)!.id;
  const back = (r: WordRoom, n: string): unknown => r.join({ ...hello(n, `key-of-${n}`), who: n.repeat(32) }, 'x', 0);
  it('whoever called the lift, as soon as they are there; until then, and while they are gone, whoever came first', () => {
    const r = room(0);
    const kaan = as(r, 'b');
    r.setCaller('a'.repeat(32));
    expect(r.info().host).toBe(kaan);
    const other1 = as(r, 'c');
    const ece = as(r, 'a');
    expect(r.info().host).toBe(ece);
    expect([say(r, kaan, { t: 'mix' }), say(r, ece, { t: 'mix' })]).toEqual([false, true]);
    r.drop(ece, 0);
    expect(r.info().host).toBe(kaan);
    r.drop(kaan, 0);
    expect(r.info().host).toBe(other1);
    back(r, 'a');
    expect(r.info().host).toBe(ece);
  });
  it('never a bot while a person is there, whoever came first; among bots alone the first of them', () => {
    const r = room(0);
    const bots = [1, 2].map((n) => r.join({ ...hello(`B${n}`), bot: true }, `bot-${n}`, 0)!.id);
    expect(r.info().host).toBe(bots[0]);
    const ali = r.join(hello('Ali'), 'key-of-ali', 0)!.id;
    const ece = r.join(hello('Ece'), 'key-of-ece', 0)!.id;
    expect(r.info().host).toBe(ali);
    expect([say(r, bots[0]!, { t: 'mix' }), say(r, ali, { t: 'mix' })]).toEqual([false, true]);
    r.drop(ali, 0);
    expect(r.info().host).toBe(ece);
    r.drop(ece, 0);
    expect(r.info().host).toBe(bots[0]);
    // Back by the key, which does not say it again
    r.drop(bots[0]!, 0);
    r.join(hello('B1', 'bot-1'), 'x', 0);
    r.join(hello('Ali', 'key-of-ali'), 'x', 0);
    expect(r.info().host).toBe(ali);
  });
  it('by whichever of their profiles, and with two pages it is the newer one', () => {
    const r = room(1);
    r.setCaller('a'.repeat(32));
    const first = as(r, 'a');
    const second = r.join({ ...hello('A'), who: 'd'.repeat(32), former: ['a'.repeat(32)] }, 'key-of-d', 0)!.id;
    expect(r.info().host).toBe(second);
    r.drop(second, 0);
    expect(r.info().host).toBe(first);
  });
  it('nobody is replaced in the middle of a game; a call for the next one counts once it is over', () => {
    const r = room(0);
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((n) => as(r, n)) as [Id, Id, Id, Id];
    r.setCaller('b'.repeat(32));
    seat(r, [a, b], [c, d]);
    mics(r, a, c);
    expect([say(r, a, { t: 'start' }), say(r, b, { t: 'start' })]).toEqual([false, true]);
    r.setCaller('d'.repeat(32));
    expect(r.info().host).toBe(b);
    // Gone: the usual hand-over, and theirs again when they are back
    r.drop(b, 0);
    expect(r.info().host).toBe(d);
    back(r, 'b');
    expect(r.info().host).toBe(b);
    r.drop(c, 0); r.drop(d, 0);
    r.advance(WORD_ROOM.stuckMs);
    expect([r.running, r.info().host]).toEqual([false, a]);
    back(r, 'd');
    expect(r.info().host).toBe(d);
  });
});

describe('coming in', () => {
  it('has an end, and remembers no more people than it says', () => {
    const r = room(WORD_ROOM.people);
    expect(r.join(hello('x'), 'key-number-99', 0)).toBeNull();
    expect(r.join(hello('K1', 'key-number-1'), 'x', 0)).toMatchObject({ id: 1, back: true });
    for (let i = 100; i < 200; i++) { r.drop(i === 100 ? 1 : r.info().people.at(-1)!.id, i); r.join(hello('y'), `key-number-${i}`, i); }
    expect(r.join(hello('K1', 'key-number-1'), 'key-number-500', 300)).toBeNull();
    expect(r.connected).toBe(WORD_ROOM.people);
  });
  it('an unknown key is somebody new, with a key of their own', () => {
    const r = room(1);
    expect(r.join(hello('', 'stolen-or-old-key'), 'fresh-key-1', 0)).toEqual({ id: 2, key: 'fresh-key-1', back: false });
    expect(r.info().people[1]!.name).toBe('Misafir 2');
    expect(JSON.stringify(r.info())).not.toContain('key');
  });
});

describe('one person, one role', () => {
  const ann = 'a'.repeat(32);
  const other32 = 'c'.repeat(32);
  const as = (name: string, key: string | null, who: string, former?: readonly string[]): Hello => ({ ...hello(name, key), who, ...(former ? { former } : {}) });
  /** Blue 1 (who tells, the profile `ann`) and 2 (and 5), red 3 and 4, who tells first; nothing has been pressed yet. */
  function table(guessers = 1): WordRoom {
    let n = 1;
    const r = new WordRoom(WORDS, { roll: createRng(1), seeds: () => ({ words: ++n, key: [n, 2] }) });
    r.join(as('Ann', null, ann), 'key-number-1', 0);
    for (let i = 2; i <= 3 + guessers; i++) r.join(as(`K${i}`, null, String(i).repeat(32)), `key-number-${i}`, 0);
    seat(r, [1, 2, 5].slice(0, 1 + guessers), [3, 4]);
    say(r, 1, { t: 'mic', team: 'blue' });
    say(r, 3, { t: 'mic', team: 'red' });
    return r;
  }
  const started = (guessers = 1): WordRoom => { const r = table(guessers); expect(say(r, 1, { t: 'start' })).toBe(true); return r; };
  const tab = (r: WordRoom, who: string, key: string, former?: readonly string[]): Id => r.join(as('Tab', null, who, former), key, 0)!.id;
  const roleOf = (r: WordRoom, id: Id) => r.game!.people[id]!.role;

  it('whoever plays or has told does not clap by another line either, whichever of their profiles it goes by', () => {
    for (const id of [ann, '2'.repeat(32), '4'.repeat(32)]) {
      const r = started();
      expect(say(r, tab(r, id, 'key-number-8'), { t: 'clap' })).toBe(false);
      expect(say(r, tab(r, other32, 'key-number-9', [id]), { t: 'clap' })).toBe(false);
      expect(say(r, tab(r, 'd'.repeat(32), 'key-number-7'), { t: 'clap' })).toBe(true);
    }
    // Between two games there is nothing to say by it
    const r = table();
    expect(say(r, tab(r, ann, 'key-number-8'), { t: 'clap' })).toBe(true);
  });
  it('whoever tells never sits at a desk in that game, by whatever line', () => {
    for (const second of [(r: WordRoom) => tab(r, ann, 'key-number-9'), (r: WordRoom) => tab(r, other32, 'key-number-9', [ann])]) {
      const r = started();
      const id = second(r);
      expect([say(r, id, { t: 'sit', to: 'blue' }), say(r, id, { t: 'sit', to: 'red' }), roleOf(r, id), r.game!.people[id]!.knows]).toEqual([false, false, 'owl', true]);
    }
    // Gone and back without the key: the same person still
    const r = started();
    r.drop(1, 0);
    const again = tab(r, ann, 'key-number-9');
    expect([say(r, again, { t: 'sit', to: 'blue' }), roleOf(r, again)]).toEqual([false, 'owl']);
    // Somebody else is not touched
    const fresh = tab(r, other32, 'key-number-8');
    expect(say(r, fresh, { t: 'sit', to: 'red' })).toBe(true);
  });
  it('who sits at a desk takes no microphone by another line, nor a second chair', () => {
    const r = started(2);
    const id = tab(r, '2'.repeat(32), 'key-number-9');
    expect([say(r, id, { t: 'sit', to: 'blue' }), say(r, id, { t: 'sit', to: 'red' })]).toEqual([false, false]);
    r.drop(3, 0);
    expect([say(r, id, { t: 'mic', team: 'red' }), roleOf(r, id)]).toEqual([false, 'owl']);
    r.drop(1, 0);
    expect(say(r, id, { t: 'mic', team: 'blue' })).toBe(false);
  });
  it('a chair that was left may be taken by another line, and then it is that one alone', () => {
    const r = started(2);
    r.drop(2, 0);
    const id = tab(r, '2'.repeat(32), 'key-number-9');
    expect(say(r, id, { t: 'sit', to: 'blue' })).toBe(true);
    r.join(as('K2', 'key-number-2', '2'.repeat(32)), 'x', 0);
    expect([roleOf(r, 2), roleOf(r, id), say(r, 2, { t: 'sit', to: 'blue' })]).toEqual(['owl', 'guesser', false]);
  });
  it('one chair a person at the start; the microphone goes before a desk, and whoever else it is only watches', () => {
    const r = table(2);
    const [second, third] = [tab(r, ann, 'key-number-9'), tab(r, '2'.repeat(32), 'key-number-8')];
    say(r, second, { t: 'seat', to: 'red' });
    say(r, third, { t: 'seat', to: 'red' });
    expect(say(r, 1, { t: 'start' })).toBe(true);
    expect([roleOf(r, 1), roleOf(r, second), r.game!.people[second]!.knows]).toEqual(['narrator', 'owl', true]);
    expect([roleOf(r, 2), roleOf(r, third)].sort()).toEqual(['guesser', 'owl']);
    // Two lines at a desk: the newer one plays. Whoever only watches does so from the shelf
    expect([roleOf(r, third), r.info().people.filter((p) => p.seat === 'owl').map((p) => p.id).sort()]).toEqual(['guesser', [2, second]]);
  });
  it('no start when a side would be left without a guesser', () => {
    const r = table();
    const id = tab(r, ann, 'key-number-9');
    r.drop(2, 0);
    say(r, id, { t: 'seat', to: 'blue' });
    expect([r.info().ready, say(r, 1, { t: 'start' })]).toEqual([false, false]);
  });
  it('a return with the key takes another profile only if it holds the old one, and what was sat in is booked under what it was then', () => {
    const r = started(2);
    r.drop(2, 0);
    r.join(as('K2', 'key-number-2', other32), 'x', 0);
    expect(r.visitors().find((v) => v.id === 2)!.who).toBe('2'.repeat(32));
    r.drop(2, 0);
    r.join(as('K2', 'key-number-2', other32, ['2'.repeat(32)]), 'x', 0);
    expect(r.visitors().find((v) => v.id === 2)!.who).toBe(other32);
    const g = r.game!;
    const teller = g.turn === 'blue' ? 1 : 3;
    const guesser = g.turn === 'blue' ? 5 : 4;
    say(r, teller, { t: 'clue', word: 'ZZZ', number: 1 });
    const cat = g.key.indexOf('cat');
    say(r, guesser, { t: 'dart', on: cat });
    expect(say(r, 2, g.turn === 'blue' ? { t: 'dart', on: cat } : { t: 'wish', fill: 'water' })).toBe(true);
    say(r, guesser, { t: 'open', card: cat });
    expect(r.game!.over).not.toBeNull();
    expect(r.takeFinished()[0]!.people.find((p) => p.id === 2)!.who).toBe('2'.repeat(32));
  });
  it('the last guesser of a side stays at the desk while the game runs; the line may still go', () => {
    const r = started(2);
    expect(say(r, 2, { t: 'sit', to: 'owl' })).toBe(true);
    expect([say(r, 5, { t: 'sit', to: 'owl' }), say(r, 4, { t: 'sit', to: 'owl' }), roleOf(r, 5)]).toEqual([false, false, 'guesser']);
    r.drop(5, 0);
    expect(r.game!.people[5]!.here).toBe(false);
  });
});

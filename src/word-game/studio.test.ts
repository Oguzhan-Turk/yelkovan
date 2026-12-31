import { describe, expect, it } from 'vitest';
import { WORDS } from '../content/word-list';
import { createRng } from '../engine/rng';
import { newRecord, owns, readRecord, seasonOf, writeRecord, type BuildingRecord } from '../team/record';
import { answer, type Errand } from '../team/studio';
import { testId } from '../team/testing';
import { TEAM } from '../team/config';
import { boards } from './boards';
import { WORD_ROOM } from './config';
import { Courier, RETRY_MS } from './courier';
import { WordHost, type Connection } from './host';
import { WORD_PROTOCOL, decodeServer, type ServerMessage } from './protocol';
import type { WordRoom } from './room';
import { card } from './testing';

class Line implements Connection {
  readonly heard: string[] = [];
  id = 0;
  send(text: string): void {
    this.heard.push(text);
    const m = decodeServer(text);
    if (m?.t === 'welcome') this.id = m.id;
  }
  close(): void {}
  last<T extends ServerMessage['t']>(t: T): Extract<ServerMessage, { t: T }> | undefined {
    return this.heard.flatMap((x) => decodeServer(x) ?? []).filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t).at(-1);
  }
}

/** A studio and its building; what it has to say arrives when `post` is called. */
class Evening {
  record: BuildingRecord = newRecord({ dice: 3, owner: testId(1), day: 5 });
  day = 5;
  reachable = true;
  downstairs: string[] = [];
  /** Who has called the lift for the word game. */
  caller: string | null = null;
  /** What the lamp downstairs shows. */
  lamp = false;
  readonly errands: Errand[] = [];
  readonly lines: Line[] = [];
  private keys = 0;
  /** The building's clock: games here are an hour apart, so that how many may be written is another test's matter. */
  private at = 0;
  between = 3_600_000;
  /** The studio's, for the tests in which it matters. */
  now = 0;
  private readonly dice: () => number;
  readonly host: WordHost<Line>;
  constructor(local = false, seed = 4) {
    this.dice = createRng(seed);
    this.host = new WordHost<Line>({
      list: WORDS, roll: createRng(2), seeds: () => ({ words: Math.floor(this.dice() * 1e9), key: [1, 2, 3, 4].map(() => Math.floor(this.dice() * 1e9)) }),
      newKey: () => `secret-key-${++this.keys}`, building: (e) => this.errands.push(e), local,
    }, 0);
  }
  get room(): WordRoom { return (this.host as unknown as { room: WordRoom }).room; }
  come(n: number, more: object = {}): Line {
    const line = new Line();
    this.lines.push(line);
    this.host.open(line, 0);
    this.say(line, { t: 'hello', v: WORD_PROTOCOL, name: `Kişi ${n}`, look: 'blue', key: null, who: testId(n), ...more });
    this.post();
    return line;
  }
  say(line: Line, message: object): void {
    this.host.message(line, JSON.stringify(message), 0);
  }
  post(): void {
    for (let e = this.errands.shift(); e; e = this.errands.shift()) {
      if (!this.reachable) { this.host.hear(e, null, this.now); continue; }
      const next = answer(this.record, { errand: e, people: this.host.visitors, evening: this.host.evening }, this.day, this.downstairs, (this.at += this.between), this.caller);
      this.lamp = this.host.isPlaying;
      this.record = next.record;
      this.host.hear(e, next.answer, this.now);
    }
  }
  /** Two against two, over at once: whoever guesses first wakes the cat, and the others win. */
  play(): { readonly loser: 'blue' | 'red' } {
    const [a, b, c, d] = this.lines as [Line, Line, Line, Line];
    this.say(a, { t: 'mix' });
    for (const [l, to] of [[a, 'blue'], [b, 'blue'], [c, 'red'], [d, 'red']] as const) this.say(l, { t: 'seat', to });
    this.say(a, { t: 'mic', team: 'blue' });
    this.say(c, { t: 'mic', team: 'red' });
    this.say(a, { t: 'start' });
    const game = this.room.game!;
    const loser = game.turn;
    this.say(loser === 'blue' ? a : c, { t: 'clue', word: 'ZZZ', number: 1 });
    // The side that waits does something too, or its guesser would not be written down
    this.say(loser === 'blue' ? d : b, { t: 'wish', fill: 'snow' });
    this.say(loser === 'blue' ? b : d, { t: 'open', card: card(game, 'cat') });
    if (!this.room.game!.over) {
      this.say(loser === 'blue' ? b : d, { t: 'dart', on: card(game, 'cat') });
      this.say(loser === 'blue' ? b : d, { t: 'open', card: card(game, 'cat') });
    }
    expect(this.room.game!.over).toMatchObject({ why: 'cat' });
    return { loser };
  }
}

describe('the studio of a building', () => {
  it('hands in every game once, and everybody sees how many they have won in a row', () => {
    const e = new Evening();
    for (let n = 1; n <= 4; n++) e.come(n);
    const { loser } = e.play();
    expect(e.errands.filter((x) => x.t === 'game')).toHaveLength(1);
    e.post();
    const won = loser === 'blue' ? [3, 4] : [1, 2];
    expect(e.record.wall).toMatchObject({ count: 1 });
    expect(e.lines[0]!.last('room')!.streaks).toEqual(Object.fromEntries([1, 2, 3, 4].map((n) => [e.lines[n - 1]!.id, won.includes(n) ? 1 : -1])));
    expect(e.errands).toEqual([]);
    e.host.tick(1000);
    expect(e.errands).toEqual([]);
  });
  it('holds the faces of everybody who is there from the first game on, and shows the one that is held', () => {
    const e = new Evening();
    e.between = 1000;
    e.record = { ...e.record, mirror: { faces: [[testId(2), '0000033', 0]] } };
    for (let n = 1; n <= 4; n++) e.come(n, { wear: '4000010' });
    const worn = (n: number): string | undefined => e.lines[0]!.last('room')!.people.find((p) => p.id === e.lines[n - 1]!.id)!.wear;
    expect([1, 2].map(worn)).toEqual(['4000010', '4000033']);
    expect(e.record.mirror!.faces).toHaveLength(1);
    e.play();
    e.post();
    const at = e.record.mirror!.faces[0]![2];
    expect(at).toBeGreaterThan(0);
    expect(e.record.mirror!.faces).toEqual([1, 2, 3, 4].map((n) => [testId(n), n === 2 ? '0000033' : '0000010', at]));
    // Another page, and another face from home
    const again = e.come(1, { wear: '000000044' });
    expect(e.lines[0]!.last('room')!.people.find((p) => p.id === again.id)!.wear).toBe('0000010');
    expect(JSON.stringify(e.lines.map((l) => l.heard))).not.toContain(testId(2));
  });
  it('sees what somebody has put on since they were here last, and holds that', () => {
    const e = new Evening();
    e.between = 1000;
    for (let n = 1; n <= 4; n++) e.come(n, { wear: '0000010' });
    const one = e.lines[0]!;
    const { key } = one.last('welcome')! as unknown as { key: string };
    e.host.close(one, 0);
    e.lines.shift();
    e.lines.unshift(e.come(1, { wear: '0000044', key }));
    e.lines.pop();
    expect(e.lines[1]!.last('room')!.people.map((p) => p.wear)).toContain('0000044');
    e.play();
    e.post();
    expect(e.record.mirror!.faces.find(([who]) => who === testId(1))![1]).toBe('0000044');
  });
  it('the sign has one line about it, until the next game has begun', () => {
    const e = new Evening();
    for (let n = 1; n <= 4; n++) e.come(n);
    for (let i = 0; i < 9; i++) {
      e.play();
      const said = e.lines[3]!.heard.length;
      e.post();
      const { line } = e.room.game!.over!;
      if (!line) continue;
      expect(e.lines[3]!.heard.slice(said).join('\n')).toContain(JSON.stringify(line));
      e.play();
      expect(e.room.game!.over).not.toHaveProperty('line');
      return;
    }
    throw new Error('nothing was ever said');
  });
  it('takes its words from the building, which keeps only what they are mixed by and how far it has come', () => {
    const e = new Evening();
    for (let n = 1; n <= 4; n++) e.come(n);
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      e.play();
      seen.push(...e.room.game!.words);
      e.post();
    }
    expect(new Set(seen).size).toBe(75);
    expect(e.record.draw).toMatchObject({ game: 3, list: e.room.wordList });
    expect(Object.keys(e.record.draw!).sort()).toEqual(['base', 'game', 'list']);
    for (const word of seen) expect(writeRecord(e.record)).not.toContain(`"${word}"`);
    expect(readRecord(writeRecord(e.record), { dice: 1, day: 5 }).record.draw).toEqual(e.record.draw);

    // The studio is new, as after a quiet night: it goes on where the building says
    const next = new Evening();
    next.record = e.record;
    for (let n = 1; n <= 4; n++) next.come(n);
    next.play();
    expect(next.room.game!.words.filter((w) => seen.includes(w))).toEqual([]);
    expect(next.room.game!.words).toEqual(boards(WORDS, e.record.draw!.base, 3));
    next.post();
    expect(next.record.draw).toEqual({ ...e.record.draw, game: 4 });
    // A word list that has changed begins anew
    next.record = { ...next.record, draw: { ...next.record.draw!, list: 'another' } };
    const third = new Evening();
    third.record = next.record;
    for (let n = 1; n <= 4; n++) third.come(n);
    third.play();
    third.post();
    expect(third.record.draw).toMatchObject({ game: 1, list: third.room.wordList });
  });
  it('mixes for itself while the building is away, and the building keeps what it began with', () => {
    const e = new Evening();
    for (let n = 1; n <= 4; n++) e.come(n);
    e.play();
    e.post();
    const kept = e.record.draw!;
    const next = new Evening(false, 9);
    next.record = e.record;
    next.reachable = false;
    for (let n = 1; n <= 4; n++) next.come(n);
    next.play();
    next.play();
    next.reachable = true;
    next.post();
    expect(next.record.draw).toEqual(kept);
  });
  it('puts the glass of the last game on the stage again, also in another evening; the first game of a building has none', () => {
    const e = new Evening();
    for (let n = 1; n <= 4; n++) e.come(n);
    expect(e.lines[0]!.last('room')!.pace).toBeNull();
    e.play();
    e.post();
    expect(e.record.pace).toBeUndefined();
    e.say(e.lines[0]!, { t: 'pace', pace: 'slow' });
    // Not before it was played with
    e.post();
    expect(e.record.pace).toBeUndefined();
    e.play();
    e.post();
    expect(e.record.pace).toBe('slow');
    const later = new Evening();
    later.record = readRecord(writeRecord(e.record), { dice: 1, day: 6 }).record;
    for (let n = 1; n <= 4; n++) later.come(n);
    expect(later.lines[3]!.last('room')!.pace).toBe('slow');
    // Taken away: that is remembered as well, and no answer of the building puts it back
    later.say(later.lines[0]!, { t: 'pace', pace: null });
    later.come(5);
    expect(later.lines[0]!.last('room')!.pace).toBeNull();
    later.play();
    later.post();
    expect(later.record.pace).toBeUndefined();
  });
  it('a building that was away keeps its glass, unless somebody has chosen another, or none', () => {
    const slow = { ...newRecord({ dice: 3, owner: testId(1), day: 5 }), pace: 'slow' as const };
    const evening = (choose: (e: Evening) => void): Evening => {
      const e = new Evening();
      e.record = slow;
      e.reachable = false;
      for (let n = 1; n <= 4; n++) e.come(n);
      expect(e.lines[0]!.last('room')!.pace).toBeNull();
      choose(e);
      e.play();
      // Back while they play
      e.reachable = true;
      e.post();
      return e;
    };
    const quiet = evening(() => {});
    expect(quiet.record.pace).toBe('slow');
    // And from then on it is on the stage
    expect(quiet.lines[0]!.last('room')!.pace).toBe('slow');
    expect(evening((e) => e.say(e.lines[0]!, { t: 'pace', pace: 'fast' })).record.pace).toBe('fast');
    const none = evening((e) => { for (const pace of ['fast', null]) e.say(e.lines[0]!, { t: 'pace', pace }); });
    expect([none.record.pace, none.lines[0]!.last('room')!.pace]).toEqual([undefined, null]);
  });
  it('what the building says during a game is for the next one', () => {
    const e = new Evening();
    e.record = { ...e.record, pace: 'slow' };
    e.reachable = false;
    for (let n = 1; n <= 4; n++) e.come(n);
    for (const [n, to] of [[0, 'blue'], [1, 'blue'], [2, 'red'], [3, 'red']] as const) e.say(e.lines[n]!, { t: 'seat', to });
    e.say(e.lines[0]!, { t: 'mic', team: 'blue' });
    e.say(e.lines[2]!, { t: 'mic', team: 'red' });
    e.say(e.lines[0]!, { t: 'start' });
    e.reachable = true;
    e.come(5);
    expect([e.room.running, e.room.info().pace, e.record.pace]).toEqual([true, null, 'slow']);
  });
  it('goes on when the building is away', () => {
    const e = new Evening();
    e.reachable = false;
    for (let n = 1; n <= 4; n++) e.come(n);
    e.play();
    e.post();
    e.play();
    expect(e.lines[0]!.last('room')!.played).toHaveLength(2);
    expect(e.lines[0]!.last('room')!.streaks).toEqual({});
  });
  it('a script counts for nothing on our own machine, and is believed nowhere else', () => {
    for (const local of [true, false]) {
      const e = new Evening(local);
      e.come(1);
      e.come(2);
      e.come(3, { bot: true });
      e.come(4, { who: undefined });
      e.play();
      e.post();
      expect(e.record.people.map((m) => m.name)).toEqual(local ? ['Kişi 1', 'Kişi 2'] : ['Kişi 1', 'Kişi 2', 'Kişi 3']);
    }
  });
});

describe('who somebody is', () => {
  const known = (): Evening => {
    const e = new Evening();
    for (let n = 1; n <= 4; n++) e.come(n);
    e.play();
    e.post();
    return e;
  };
  it('only somebody new is asked, and only for those who are not here', () => {
    const e = known();
    expect(e.lines.every((l) => !l.last('names'))).toBe(true);
    e.host.close(e.lines[3]!, 0);
    e.downstairs = [testId(3)];
    const late = e.come(50);
    expect(late.last('names')).toEqual({ t: 'names', rows: [[4, 'Kişi 4', 5]] });
    expect(e.lines.slice(0, 3).every((l) => !l.last('names'))).toBe(true);
    // The name of somebody who is here is not to be had, whoever says it
    e.say(late, { t: 'claim', n: 3 });
    e.post();
    expect(late.heard.at(-1)).toBe('{"t":"no"}');
    e.say(e.lines[0]!, { t: 'claim', n: 4 });
    e.post();
    expect(e.lines[0]!.heard.at(-1)).toBe('{"t":"no"}');
  });
  it('they get the name and the numbers, not the building, and may take it back', () => {
    const e = known();
    e.host.close(e.lines[0]!, 0);
    const late = e.come(50);
    e.say(late, { t: 'claim', n: 1 });
    e.post();
    const room = e.lines[1]!.last('room')!;
    expect(room.came).toEqual({ id: late.id, name: 'Kişi 1', count: 1 });
    expect(room.people.find((p) => p.id === late.id)!.name).toBe('Kişi 1');
    expect(room.streaks[late.id]).toBe(seasonOf(e.record, testId(1)).table!.find((r) => r[0] === 1)![4]);
    expect(late.last('names')).toEqual({ t: 'names', rows: [], claimed: 1 });
    expect([owns(e.record, testId(50)), owns(e.record, testId(1))]).toEqual([false, true]);
    e.say(late, { t: 'unclaim' });
    e.post();
    expect(e.lines[1]!.last('room')!.people.find((p) => p.id === late.id)!.name).toBe('Kişi 50');
    expect(late.last('names')).toMatchObject({ rows: [[1, 'Kişi 1', 5]] });
    // One at a time: a second one waits for the answer to the first
    e.say(late, { t: 'claim', n: 1 });
    e.say(late, { t: 'claim', n: 1 });
    expect(late.heard.at(-1)).toBe('{"t":"no"}');
  });
  it('one line cannot make the building work without end by taking a name and giving it back', () => {
    const e = known();
    e.host.close(e.lines[0]!, 0);
    const late = e.come(50);
    let asked = 0;
    for (let i = 0; i < 40; i++) {
      e.say(late, i % 2 ? { t: 'unclaim' } : { t: 'claim', n: 1 });
      asked += e.errands.filter((x) => x.t === 'claim' || x.t === 'unclaim').length;
      e.post();
    }
    expect(asked).toBe(TEAM.limits.picks.burst);
    expect(late.heard.at(-1)).toBe('{"t":"no"}');
  });
  it('nobody hears an id, a key or the number of a game', () => {
    const e = known();
    e.host.close(e.lines[0]!, 0);
    const late = e.come(50, { former: [testId(51)] });
    e.say(late, { t: 'claim', n: 1 });
    e.post();
    e.play();
    e.post();
    for (const line of e.lines) {
      const own = line.last('welcome')!.key;
      const all = line.heard.join('\n');
      for (const n of [1, 2, 3, 4, 50, 51]) expect(all).not.toContain(testId(n));
      expect(all.replaceAll(own, '')).not.toContain('secret-key-');
    }
  });
});

describe('the lamp downstairs', () => {
  const start = (e: Evening, seats: readonly (readonly [n: number, to: 'blue' | 'red'])[]): void => {
    for (const [n, to] of seats) e.say(e.lines[n]!, { t: 'seat', to });
    for (const team of ['blue', 'red'] as const) { const s = seats.find(([, to]) => to === team); if (s) e.say(e.lines[s[0]]!, { t: 'mic', team }); }
    e.say(e.lines[0]!, { t: 'start' });
    expect(e.room.running).toBe(true);
    e.post();
  };
  it('goes on with a game and out with it, and the building hears of each once', () => {
    const e = new Evening();
    for (let n = 1; n <= 4; n++) e.come(n);
    expect([e.lamp, e.host.isPlaying]).toEqual([false, false]);
    start(e, [[0, 'blue'], [1, 'blue'], [2, 'red'], [3, 'red']]);
    expect(e.lamp).toBe(true);
    const f = new Evening();
    for (let n = 1; n <= 4; n++) f.come(n);
    f.play();
    expect(f.errands.map((x) => x.t)).toEqual(['drawn', 'look', 'game', 'look']);
    f.post();
    expect(f.lamp).toBe(false);
  });
  it('goes out after a game that is broken off, though nobody comes or goes', () => {
    const e = new Evening();
    for (let n = 1; n <= 5; n++) e.come(n);
    start(e, [[0, 'blue'], [1, 'blue'], [2, 'red'], [3, 'red']]);
    e.host.close(e.lines[2]!, 1000);
    e.host.close(e.lines[3]!, 1000);
    e.post();
    expect([e.lamp, e.errands]).toEqual([true, []]);
    // It ends by itself, a minute later
    e.host.tick(1000 + WORD_ROOM.stuckMs);
    expect([e.room.running, e.errands.map((x) => x.t)]).toEqual([false, ['look']]);
    e.post();
    expect(e.lamp).toBe(false);
  });
  it('is right again when the building is back, though nothing happens; it is asked no more often than a game is handed in', () => {
    const e = new Evening();
    for (let n = 1; n <= 4; n++) e.come(n);
    e.reachable = false;
    start(e, [[0, 'blue'], [1, 'blue'], [2, 'red'], [3, 'red']]);
    expect([e.lamp, e.errands]).toEqual([false, []]);
    let asked = 0;
    const pass = (ms: number): void => {
      for (const end = e.now + ms; e.now < end;) {
        e.now = Math.min(end, e.now + Math.max(1, e.host.wait));
        for (const l of e.lines) e.host.message(l, 'p', e.now);
        e.host.tick(e.now);
        asked += e.errands.length;
        e.post();
      }
    };
    pass(RETRY_MS[0] - 1);
    expect(asked).toBe(0);
    pass(1);
    expect(asked).toBe(1);
    pass(10 * RETRY_MS[1]);
    expect(asked).toBe(11);
    e.reachable = true;
    pass(RETRY_MS[1]);
    expect([e.lamp, asked]).toEqual([true, 12]);
    // And then there is nothing more to say
    pass(10 * RETRY_MS[1]);
    expect(asked).toBe(12);
  });
  it('also when it is the start of a game that the courier could not deliver', async () => {
    let reachable = true;
    let lamp = false;
    let now = 0;
    const laters: { readonly at: number; readonly act: () => void }[] = [];
    const lines: Line[] = [];
    const settled = (): Promise<void> => new Promise((done) => setTimeout(done));
    const courier = new Courier({
      ask: async (errand) => {
        if (!reachable) throw new Error('away');
        lamp = host.isPlaying;
        return answer(newRecord({ dice: 3, owner: null, day: 5 }), { errand, people: host.visitors, evening: host.evening }, 5, [], now).answer;
      },
      tell: (errand, said) => host.hear(errand, said, now), later: (act, ms) => laters.push({ at: now + ms, act }), store: () => {},
    });
    const host: WordHost<Line> = new WordHost<Line>({ list: WORDS, roll: createRng(2), seeds: () => ({ words: 1, key: [1, 2, 3, 4] }), newKey: () => 'secret-key-1', building: (e) => courier.send(e) }, 0);
    const say = (n: number, message: object): void => host.message(lines[n]!, JSON.stringify(message), now);
    for (const n of [0, 1]) {
      lines.push(new Line());
      host.open(lines[n]!, 0);
      say(n, { t: 'hello', v: WORD_PROTOCOL, name: 'Ece', look: 'blue', key: null, who: testId(n + 1) });
      say(n, { t: 'seat', to: 'blue' });
    }
    await settled();
    reachable = false;
    say(0, { t: 'mic', team: 'blue' });
    say(0, { t: 'start' });
    await settled();
    // Longer than the courier tries by itself
    for (; now < 70_000; now += 1000) {
      for (const l of laters.splice(0)) if (l.at <= now) l.act(); else laters.push(l);
      for (const l of lines) host.message(l, 'p', now);
      host.tick(now);
      await settled();
      if (now === 36_000) { expect([host.isPlaying, lamp]).toEqual([true, false]); reachable = true; }
    }
    expect(lamp).toBe(true);
  });
  it('and after one against the imaginary rival, which nobody writes down', () => {
    const e = new Evening();
    for (let n = 1; n <= 2; n++) e.come(n);
    start(e, [[0, 'blue'], [1, 'blue']]);
    expect(e.lamp).toBe(true);
    const cat = card(e.room.game!, 'cat');
    e.say(e.lines[0]!, { t: 'clue', word: 'ZZZ', number: 1 });
    e.say(e.lines[1]!, { t: 'dart', on: cat });
    e.say(e.lines[1]!, { t: 'open', card: cat });
    e.post();
    expect([e.room.running, e.lamp]).toEqual([false, false]);
  });
});

describe('whoever called the lift', () => {
  it('starts in the studio, though somebody else was there first, and no id leaves for it', () => {
    const e = new Evening();
    e.caller = testId(2);
    const kaan = e.come(1);
    expect(kaan.last('room')!.host).toBe(kaan.id);
    const ece = e.come(2);
    expect([kaan, ece].map((l) => l.last('room')!.host)).toEqual([ece.id, ece.id]);
    // Somebody else calls the next one, and comes up
    e.caller = testId(3);
    const third = e.come(3);
    expect(ece.last('room')!.host).toBe(third.id);
    for (const line of e.lines) for (const text of line.heard) for (let n = 1; n <= 3; n++) expect(text).not.toContain(testId(n));
  });
  it('a building that cannot be reached, or does not know any more, changes nothing', () => {
    const e = new Evening();
    e.caller = testId(2);
    e.reachable = false;
    const [kaan, ece] = [e.come(1), e.come(2)];
    expect(ece.last('room')!.host).toBe(kaan.id);
    e.reachable = true;
    e.come(3);
    expect(ece.last('room')!.host).toBe(ece.id);
    e.caller = null;
    e.come(4);
    expect(ece.last('room')!.host).toBe(ece.id);
  });
});

it('in a room without a building nobody can be anybody', () => {
  const host = new WordHost<Line>({ list: WORDS, roll: () => 0.5, seeds: () => ({ words: 1, key: [1, 2, 3, 4] }), newKey: () => 'key-of-one' }, 0);
  const line = new Line();
  host.open(line, 0);
  host.message(line, JSON.stringify({ t: 'hello', v: WORD_PROTOCOL, name: 'Ece', look: 'blue', key: null, who: testId(1) }), 0);
  host.message(line, '{"t":"claim","n":1}', 0);
  expect(line.heard.at(-1)).toBe('{"t":"no"}');
  expect(line.last('names')).toBeUndefined();
  host.tick(WORD_ROOM.silentMs - 1);
});

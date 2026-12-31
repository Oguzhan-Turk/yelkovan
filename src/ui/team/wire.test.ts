import { NEW_LIFT } from '../../team/lift';
import { describe, expect, it } from 'vitest';
import { decodeServer, type ServerMessage } from '../../team/protocol';
import { bookWords, claim, closeSeason, guestBookOf, houseOf, seasonOf, newRecord } from '../../team/record';
import { testId, Party } from '../../team/testing';
import { readServer } from './wire';

/** Everything one client hears in a whole game, blackout and end included. */
function hearGame(helpers = 0): ServerMessage[] {
  const party = new Party(7, helpers ? 1 : 6, 1);
  const heard: ServerMessage[] = [];
  for (const t of party.transports) {
    const { onMessage } = t;
    t.onMessage = (m) => {
      heard.push(m);
      onMessage(m);
    };
  }
  if (helpers) party.call(helpers);
  party.play(3);
  return heard;
}

/** The views still know the owls' hooting by the name it had when they were cats. */
const asShown = (m: ServerMessage): unknown => JSON.parse(JSON.stringify(m).replaceAll('"k":"hoot"', '"k":"meow"'));

describe('reading the server', () => {
  it('takes every message of a real game as it is', () => {
    const heard = hearGame();
    const kinds = new Set(heard.map((m) => m.t));
    for (const kind of ['draw', 'night', 'place', 's', 'morning', 'votes', 'end', 'own', 'people', 'ballot', 'pranks', 'verdict'] as const) expect(kinds, kind).toContain(kind);
    expect(heard.some((m) => m.t === 's' && m.x)).toBe(true);
    for (const m of heard) expect(readServer(JSON.parse(JSON.stringify(m)))).toEqual(asShown(m));
  });

  it('also of one among co-workers', () => {
    const heard = hearGame(8);
    for (const m of heard) expect(readServer(JSON.parse(JSON.stringify(m)))).toEqual(asShown(m));
    const text = JSON.stringify(heard);
    for (const word of ['"bot":true', '"leaving":true', '"solo":true', '"crew":8']) expect(text.includes(word), word).toBe(word !== '"leaving":true');
    const person = { id: 3, name: 'Gececi', look: 'blue', watch: false, home: null, here: true };
    const read = (over: object): unknown => { const m = readServer({ t: 'people', host: 1, people: [{ ...person, ...over }] }); return m?.t === 'people' ? m.people[0] : null; };
    expect(read({ bot: true, leaving: true })).toEqual({ ...person, bot: true, leaving: true });
    expect(read({ bot: 'yes' })).toEqual(person);
    // Only co-workers are ever on their way out
    expect(read({ leaving: true })).toEqual(person);
  });

  it('survives everything else, and lets nothing through that is not in the protocol', () => {
    const junk: unknown[] = [null, 5, 'x', [], {}, { t: 5 }, { t: 'constructor' }, { t: '__proto__' }, { t: 'toString' }, { t: 'welcome' }, { t: 's' }, { t: 's', now: 'x', at: 0 }, { t: 'place', at: 99, now: 1, x: 0, y: 0, opens: 0 }];
    for (const j of junk) expect(readServer(j), JSON.stringify(j)).toBeNull();
    const read = readServer({ t: 'lobby', now: 5, building: 'Sis Han', cats: true, extra: '<img>' });
    expect(read).toEqual({ t: 'lobby', now: 5, building: 'Sis Han', cats: true, loot: true, lift: NEW_LIFT, doors: 1 });
    expect(readServer({ t: 'lobby', now: 5, building: 'Han', cats: true, doors: 3, mix: { n: 2, at: 4, by: 7, x: 1 }, stale: 'yes' })).toMatchObject({ doors: 3, mix: { n: 2, at: 4, by: 7 } });
    expect(readServer({ t: 'lobby', now: 5, building: 'Han', cats: true, doors: 99, mix: { n: 0 } })).toMatchObject({ doors: 1 });
    const lift = (value: unknown) => { const m = readServer({ t: 'lobby', now: 5, building: 'Han', cats: true, lift: value }); return m?.t === 'lobby' && m.lift; };
    expect(lift({ game: 'words', nights: 4, leaves: 99, by: 2, open: true, studio: { n: 3, live: true }, more: 1 })).toEqual({ game: 'words', nights: 4, leaves: 99, by: 2, open: true, studio: { n: 3, live: true } });
    expect(lift({ game: 'chess', nights: 4, leaves: 'soon', open: 1, studio: { n: -2 } })).toEqual(NEW_LIFT);
  });

  it('never throws, whatever the fields are', () => {
    const values: unknown[] = [null, undefined, -1, 1e300, NaN, Infinity, 'x'.repeat(100_000), {}, [], [[]], [null], true, { length: 1e9 }, '__proto__'];
    for (const m of hearGame().filter((_, i) => i % 40 === 0)) {
      for (const key of Object.keys(m)) for (const value of values) expect(() => readServer({ ...m, [key]: value })).not.toThrow();
      for (const key of Object.keys(m)) {
        const old = (m as unknown as Record<string, unknown>)[key];
        if (Array.isArray(old)) for (const value of values) expect(() => readServer({ ...m, [key]: [value, ...old, value] })).not.toThrow();
      }
    }
  });

  it('cleans names, keeps markup as plain text, and cuts what is too long', () => {
    const hostile = { id: 1, name: `<img src=x onerror=alert(1)>\u202E${'x'.repeat(5000)}`, look: 'blue', watch: false, home: 0, here: true };
    const read = readServer({ t: 'people', host: 1, people: [hostile, { ...hostile, id: 2, name: '\u200B' }, { ...hostile, id: 'x' }, { ...hostile, id: 4, look: 'neon' }, null] });
    expect(read?.t === 'people' && read.people.map((p) => p.id)).toEqual([1, 2, 4]);
    // A hoodie of a later version: better in the wrong colour than not there
    expect(read?.t === 'people' && read.people[2]).toMatchObject({ look: 'blue' });
    if (read?.t !== 'people') throw new Error();
    expect(read.people[0]!.name.length).toBeLessThanOrEqual(30);
    expect(read.people[0]!.name).not.toMatch(/[\u202e\n]/);
    expect(read.people[1]!.name).toBe('Misafir 2');
    expect(readServer({ t: 'lobby', now: 1, building: '\u200B  <b>Han</b>\n' })).toMatchObject({ building: '<b>Han</b>' });
    expect(readServer({ t: 'lobby', now: 1, building: 'Yelkovan İş Merkezi '.repeat(900) })).toMatchObject({ building: 'Yelkovan İş Merkezi Yelk' });
    expect(readServer({ t: 'lobby', now: 1, building: 7 })).toMatchObject({ building: 'Fener Apartmanı' });
    const crowd = readServer({ t: 'people', host: 1, people: Array.from({ length: 5000 }, (_, i) => ({ ...hostile, id: i })) });
    expect(crowd?.t === 'people' && crowd.people.length).toBeLessThanOrEqual(60);
  });

  it('reads the name of the building on arrival like any other text of a stranger', () => {
    const hello = { t: 'welcome', v: 1, now: 5, id: 3, key: 'secret-key-1', back: true };
    expect(readServer(hello)).toEqual(hello);
    expect(readServer({ ...hello, building: '\u200B  <b>Han</b>\n' })).toEqual({ ...hello, building: '<b>Han</b>' });
    expect(readServer({ ...hello, building: 7 })).toMatchObject({ building: 'Fener Apartmanı' });
  });

  it('reads a result with everybody\'s numbers, and one from before there were any', () => {
    const numbers = { solved: 3, wrong: 1, asGuest: 0, rides: 2, coffees: 1, chains: 0, basement: 1, lastMoment: 0, emotes: 9, walked: 800, paws: 1, caught: 0, detective: 2, slandered: 0, loots: 0, grabs: 0, shamed: 0, brought: 0, bumps: 0 };
    const person = { id: 1, name: 'Ece', look: 'blue', home: 0, title: 'hero' };
    const old = { t: 'end', building: 'Sis Han', full: true, asleep: false, bonus: 0, floors: [], people: [person] };
    expect(readServer(old)).toEqual(old);
    const now = { ...old, round: 2, lit: true, last: ['wrong', 'paws'], people: [{ ...person, numbers }, { ...person, id: 2, home: null, title: 'owl' }] };
    expect(readServer(now)).toEqual(now);
    // Whoever watched was a cat once
    expect(readServer(JSON.parse(JSON.stringify(now).replace('"owl"', '"cat"')))).toEqual(now);
    expect(readServer({ ...now, last: ['wrong', '<b>', 5, 'toString'] })).toMatchObject({ last: ['wrong'] });
    expect(readServer({ ...now, last: 'wrong' })).toMatchObject({ last: [] });
    // Half of them could only be guessed at
    const { emotes: _, ...some } = numbers;
    for (const broken of [some, { ...numbers, wrong: -1 }, { ...numbers, walked: '5' }, null, 5, []]) {
      expect(readServer({ ...old, round: 'x', people: [{ ...person, numbers: broken }] })).toEqual(old);
    }
  });

  it('reads what everybody wears and what stands on their card, and people from before either', () => {
    const old = { id: 1, name: 'Ece', look: 'blue', watch: false, home: 0, here: true };
    const read = (p: object) => {
      const m = readServer({ t: 'people', host: 1, people: [p] });
      return m?.t === 'people' ? m.people[0] : null;
    };
    expect(read(old)).toEqual(old);
    const now = { ...old, look: 'pink', wear: '31020', card: { games: 7, full: 2, badges: 12 }, title: 'hero' };
    expect(read(now)).toEqual(now);
    for (const odd of [{ wear: '99999' }, { wear: 5 }, { card: { games: 1, full: 2, badges: 0 } }, { card: { games: -1 } }, { card: '<b>' }, { title: '__proto__' }]) expect(read({ ...old, ...odd })).toEqual(old);
    const end = { t: 'end', building: 'Sis Han', full: true, asleep: false, bonus: 0, floors: [], people: [{ id: 1, name: 'Ece', look: 'sand', wear: '80000', home: 0, title: 'hero' }] };
    expect(readServer(end)).toEqual(end);
  });

  it('reads what a hidden cat leaves behind, and none of it at places that do not exist', () => {
    const traces = (all: unknown[]) => {
      const m = readServer({ t: 'place', now: 0, at: 0, x: 50, y: 50, to: null, opens: 0, rules: null, perks: [], alarms: [], traces: all });
      return m?.t === 'place' ? m.traces : null;
    };
    const good = [{ k: 'cup', station: null, until: 5000 }, { k: 'fur', station: 'odeme', until: 0 }];
    expect(traces(good)).toEqual(good);
    expect(traces([{ k: 'fur', station: 'mutfak', until: 0 }, { k: 'fur', station: null, until: 0 }, { k: 'cup', station: 'odeme', until: 0 }, { k: 'bite', station: null, until: 0 }, { k: 'light', station: null, until: 'x' }, null])).toEqual([]);
    expect(readServer({ t: 'verdict', k: 'constructor', accused: null, cat: null, counts: [], worth: 0 })).toBeNull();
    expect(readServer({ t: 'verdict', k: 'caught', accused: { id: 1, name: '<b>\u202E', look: 'neon' }, cat: 5, counts: [[1, 2], [1], 'x'], worth: 'x' }))
      .toEqual({ t: 'verdict', k: 'caught', accused: { id: 1, name: '<b>', look: 'blue' }, cat: null, counts: [[1, 2]], worth: 0, points: 0, resident: null });
  });

  it('drops alarms at places that do not exist, and clues outside their text', () => {
    const alarm = { id: 1, station: 'odeme', say: 'Battık!', sounds: 'restart', text: 'Ödeme dondu.', clue: [6, 11], chain: false, ends: 1000, lasts: 1000 };
    const place = (alarms: unknown[]) => {
      const m = readServer({ t: 'place', now: 0, at: 0, x: 50, y: 50, to: null, opens: 0, rules: null, perks: [], alarms });
      return m?.t === 'place' ? m.alarms : null;
    };
    expect(place([alarm])).toEqual([alarm]);
    expect(place([{ ...alarm, station: 'mutfak' }, { ...alarm, lasts: 0 }, { ...alarm, ends: 'x' }])).toEqual([]);
    for (const clue of [[5, 500], [-1, 3], [4, 4], [8, 2], 'x', [1]]) expect(place([{ ...alarm, clue }])![0]!.clue, String(clue)).toBeNull();
  });

  it('takes the past of a building as it is, and only what makes sense of it', () => {
    const party = new Party(7, 6, 1);
    party.play(2);
    const record = closeSeason(party.host.record);
    for (const m of [{ t: 'house', house: houseOf(party.host.record, testId(1), 'cat') }, { t: 'house', house: houseOf(record, null, 'cat') }, seasonOf(party.host.record, testId(2)), seasonOf(record, null), guestBookOf(record)] as const) {
      expect(readServer(JSON.parse(JSON.stringify(m)))).toEqual(m);
    }
    expect(readServer({ t: 'house' })).toBeNull();
    expect(readServer({ t: 'house', house: { photos: [{ round: 1 }], plaques: 5, twist: 'party', season: -4, top: [['<b>', 1], 'x'] } }))
      .toEqual({ t: 'house', house: { mine: false, season: 1, top: [['<b>', 1]], rounds: 0, full: 0, weeks: 0, plaques: [], photos: [], twist: 'plain' } });
    expect(readServer({ t: 'season', n: 2, rows: [[1, 'Ada', 1, 2], ['x'], [1, 'Ada', 1, 0, 1, 1, 1, 1, 1, 1, -1]], past: [5] })).toEqual({ t: 'season', n: 2, rows: [], me: null, past: [] });
    expect(readServer({ t: 'book', rows: [[1, 'Ada', 2], [1], 5] })).toEqual({ t: 'book', rows: [[1, 'Ada', 2]] });
  });

  it('takes the wall of the word game as it is, and nothing more', () => {
    const ids = [1, 2, 3, 4];
    const record = ['a', 'b', 'c'].reduce((all, game) => bookWords(all, {
      id: game, people: ids.map((n) => ({ id: n, who: testId(n), name: `Kişi ${n}` })),
      tally: { winner: 'blue', why: 'words', near: false, people: ids.map((id, i) => ({ id, team: i < 2 ? 'blue' : 'red', moved: 7, stops: 0 })), clues: [{ by: 1, number: 2, ms: 1000, firsts: [2] }], cards: [] },
    }, 4).record, newRecord({ dice: 3, owner: testId(1), day: 4 }));
    const closed = closeSeason(record);
    const reader = { who: testId(50), evening: 4, here: [testId(2)] };
    const known = claim(record, reader, 1, 4, [])!;
    for (const m of [seasonOf(record, testId(1)), seasonOf(closed, null), guestBookOf(record, reader), guestBookOf(known, reader), { t: 'house', house: houseOf(record, testId(50), 'plain') }, { t: 'people', host: 1, came: { name: 'Kişi 1', count: 2 }, people: [] }] as const) {
      expect(readServer(JSON.parse(JSON.stringify(m)))).toEqual(m);
    }
    const bad = readServer({ t: 'season', n: 1, rows: [], past: [], games: 'x', table: [[1, 'Ada', 1, 0, -1, '12', 0], [1, 'Ada', 1, 0, 1, '1', 0, 9], [1, 'Ada', 1]], titles: [{ title: 'nonsense', who: [[1, 'Ada']], n: 1, line: 'x', game: 1 }, { title: 'scorer', who: [], n: 1, line: 'x', game: 1 }] });
    expect(bad).toEqual({ t: 'season', n: 1, rows: [], me: null, past: [], table: [[1, 'Ada', 1, 0, 1, '1', 0]], titles: [] });
    expect(readServer({ t: 'book', rows: [], names: [[1, 'Ada', 1], [2]], claimed: 'x' })).toEqual({ t: 'book', rows: [], names: [[1, 'Ada', 1]] });
    expect(readServer({ t: 'people', host: 1, people: [], came: { name: '', count: 1 } })).toEqual({ t: 'people', host: 1, people: [] });
  });

  it('hears of an early answer only with a right one', () => {
    expect(readServer({ t: 'answer', id: 1, r: 'right', points: 160, blind: true })).toEqual({ t: 'answer', id: 1, r: 'right', points: 160, blind: true });
    expect(readServer({ t: 'answer', id: 1, r: 'wrong', cost: 5, blind: true })).toEqual({ t: 'answer', id: 1, r: 'wrong', cost: 5 });
    expect(readServer({ t: 'answer', id: 1, r: 'right', points: 1, blind: 'yes' })).not.toHaveProperty('blind');
    // A server from before they were counted
    expect(readServer({ t: 'own', numbers: { solved: 3 } })).toMatchObject({ numbers: { solved: 3, blind: 0 } });
  });

  it('goes through the text of the wire as well', () => {
    expect(readServer(decodeServer('{"t":"bye","why":"nonsense"}'))).toEqual({ t: 'bye', why: 'ended' });
    expect(readServer(decodeServer('{"t":"bye","why":"version"}'))).toEqual({ t: 'bye', why: 'version' });
  });
});

describe('the vacuum cleaner', () => {
  const read = (robot: unknown) => readServer({ t: 'fun', now: 9, pager: null, slices: 8, eating: [], bell: 0, robot });
  it('is told as it is, and one that makes no sense is on its rounds', () => {
    for (const robot of [null, { by: 3, since: 5, from: { x: 40.2, y: 86 } }, { by: null, since: 5, from: { x: 40.2, y: 86 } }]) expect(read(robot)).toMatchObject({ robot });
    for (const robot of [7, 'x', [], {}, { by: 3 }, { by: 3, since: 5, from: { x: 'a', y: 1 } }, { by: 3, since: 5, from: { x: 4000, y: 1 } }]) expect(read(robot)).toMatchObject({ robot: null });
  });
  it('is not made up where the room does not speak of it', () => {
    expect(read(undefined)).not.toHaveProperty('robot');
  });
});

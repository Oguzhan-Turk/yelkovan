import { describe, expect, it } from 'vitest';
import { createRng } from '../engine';
import { BUILDING } from '../content/building';
import { TEAM } from './config';
import { cleanName } from '../meta/challenge';
import { cleanBuilding, type FinalPerson, type NightNumbers, type Row, type ServerMessage } from './protocol';
import {
  bookRound, claim, closeSeason, countsOf, enter, guestBookOf, handOver, houseOf, isForsaken, mergePeople, newRecord, ranked, readRecord, rename, scoreOf, seasonOf, writeRecord, type BuildingRecord,
} from './record';
import { BY_SCORE, cellsOf, seasonText, sorted } from './season-text';
import { testId } from './testing';

type End = Extract<ServerMessage, { t: 'end' }>;
const ZERO: NightNumbers = { solved: 0, wrong: 0, asGuest: 0, rides: 0, coffees: 0, chains: 0, basement: 0, lastMoment: 0, emotes: 0, walked: 0, paws: 0, caught: 0, detective: 0, slandered: 0, loots: 0, grabs: 0, shamed: 0, brought: 0, bumps: 0 };
const player = (id: number, over: Partial<NightNumbers> = {}, name = `Kişi ${id}`): FinalPerson =>
  ({ id, name, look: 'blue', home: 0, title: 'steady', numbers: { ...ZERO, solved: 5, ...over } });
const watcher = (id: number): FinalPerson => ({ id, name: `Kedi ${id}`, look: 'pink', home: null, title: 'owl' });
const endOf = (people: readonly FinalPerson[], over: Partial<End> = {}): End =>
  ({ t: 'end', building: 'Sis Han', round: 1, full: false, asleep: false, bonus: 0, floors: [{ rank: 1, nights: 3, slept: 0, score: 900, meter: 99_500, alive: true }], people, ...over });
const START = newRecord({ dice: 5, owner: testId(1), day: 10 });
/** Everybody's secret id is made from their number in the room. */
const book = (record: BuildingRecord, end: End, day = 10, evening = day, ids = new Map(end.people.map((p) => [p.id, testId(p.id)]))): BuildingRecord =>
  bookRound(record, { end, ids, day, week: Math.floor((day - 1) / 7), evening });
const row = (record: BuildingRecord, name: string): Row => seasonOf(record, null).rows.find((r) => r[1] === name)!;
const DICE = { dice: 3, day: 50 };
const stored = (record: BuildingRecord): BuildingRecord => readRecord(writeRecord(record), DICE).record;

describe('a round in the book', () => {
  it('counts what somebody did, and scores what was agreed', () => {
    const record = book(book(START, endOf([player(1, { wrong: 2, coffees: 3, paws: 1, detective: 2, slandered: 1, loots: 0, grabs: 0, shamed: 0, brought: 0, bumps: 0 }), player(2, { caught: 1 })], { full: true })), endOf([player(1)]));
    expect(countsOf(row(record, 'Kişi 1'))).toEqual({ rounds: 2, full: 1, solved: 10, wrong: 2, coffees: 3, paws: 1, caught: 0, detective: 2, slandered: 1, short: 0, loots: 0, grabs: 0 });
    // 2 rounds, a full house, one escape, two right guesses
    expect(scoreOf(countsOf(row(record, 'Kişi 1')))).toBe(2 + 2 + 2 + 2);
    expect(scoreOf(countsOf(row(record, 'Kişi 2')))).toBe(1 + 2);
    expect(record).toMatchObject({ rounds: 2, full: 1, weeks: 1, playedOn: 10 });
  });

  it('keeps somebody by their id, whatever they call themselves', () => {
    const record = book(book(START, endOf([player(1, {}, 'Ada')])), endOf([player(1, {}, 'Ada Hanım')]));
    expect(record.people).toHaveLength(1);
    expect(record.people[0]).toMatchObject({ name: 'Ada Hanım', visits: 1 });
    // And two of the same name apart
    expect(book(START, endOf([player(1, {}, 'Can'), player(2, {}, 'Can')])).people).toHaveLength(2);
  });

  it('counts evenings as visits, also for those who watch, who are in no table', () => {
    let record = book(START, endOf([player(1), watcher(2)]), 10);
    record = book(record, endOf([player(1), watcher(2)]), 11, 10);
    record = book(record, endOf([player(1)]), 17);
    expect(guestBookOf(record).rows).toEqual([[1, 'Kişi 1', 2], [2, 'Kedi 2', 1]]);
    expect(seasonOf(record, null).rows.map((r) => r[1])).toEqual(['Kişi 1']);
  });

  it('writes the owner of a name, and not whoever has only picked it, in whatever order they come', () => {
    const before = claim(book(START, endOf([player(1, {}, 'Ece'), player(2)]), 10), { who: testId(9) }, 1, 11, [])!;
    const picked = player(3, { solved: 90 }, 'Can');
    const ids = new Map([[3, testId(9)], [4, testId(1)]]);
    for (const people of [[picked, player(4, {}, 'Ece')], [player(4, {}, 'Ece'), picked], [picked, { ...watcher(4), name: 'Ece' }]]) {
      const own = people.some((p) => p.id === 4 && p.home !== null);
      const record = book(before, endOf(people), 11, 11, ids);
      expect(record.people.map((m) => m.name)).toEqual(['Ece', 'Kişi 2']);
      expect(record.people[0]).toMatchObject({ visits: 2, counts: { rounds: own ? 2 : 1, solved: own ? 10 : 5 } });
    }
    // Alone it is them
    expect(book(before, endOf([player(3, {}, 'Ece')]), 11, 11, ids).people[0]).toMatchObject({ counts: { rounds: 2 } });
  });

  it('does not count somebody twice who is there in two tabs, nor anybody without an id', () => {
    const ids = new Map([[1, testId(7)], [2, testId(7)], [3, testId(7)]]);
    const record = book(START, endOf([watcher(1), player(2), player(3, { solved: 90 }), player(4)]), 10, 10, ids);
    expect(record.people).toHaveLength(1);
    expect(countsOf(row(record, 'Kişi 2'))).toMatchObject({ rounds: 1, solved: 5 });
  });

  it('is nothing when everybody left it standing, and nobody gets a point for sleeping', () => {
    const idle = endOf([player(1, { solved: 0 }), player(2, { solved: 0 })], { asleep: true });
    expect(book(START, idle, 90)).toEqual({ ...START, rounds: 1 });
    const half = book(START, endOf([player(1), player(2, { solved: 0 })], { asleep: true }));
    expect(half.people.map((m) => m.counts.rounds)).toEqual([1, 0]);
  });

  it('lets the plant grow with every week played, and never wither', () => {
    let record = START;
    const evenings = [1, 1, 2, 9].reduce((r, day) => book(r, endOf([player(1)]), day), START);
    expect([evenings.evenings, evenings.lastEvening]).toEqual([3, 9]);
    // From before evenings were counted, and with nonsense in the lift
    const { evenings: _, lastEvening: __, ...old } = JSON.parse(writeRecord({ ...evenings, weeks: 5 })) as Record<string, unknown>;
    const read = readRecord(JSON.stringify({ ...old, lift: { game: 'chess', nights: 3, choose: false } }), DICE);
    expect(read).toMatchObject({ damaged: false, record: { evenings: 5, lastEvening: null } });
    expect(read.record).not.toHaveProperty('lift');
    expect(stored({ ...evenings, lift: { game: 'words', nights: 4, choose: true } as never }).lift).toEqual({ game: 'words', nights: 4 });
    const weeks = [1, 1, 8, 29, 22, 30].map((day) => (record = book(record, endOf([player(1)]), day)).weeks);
    expect(weeks).toEqual([1, 1, 2, 3, 3, 3]);
  });

  it('keeps the photos of the last three, with nobody\'s numbers', () => {
    let record = START;
    for (let i = 1; i <= 5; i++) record = book(record, endOf([player(1), watcher(2)]), 10 + i);
    expect(record.photos.map((p) => [p.round, p.day])).toEqual([[5, 15], [4, 14], [3, 13]]);
    expect(JSON.stringify(record.photos)).not.toContain('solved');
  });
});

describe('a season', () => {
  const played = book(book(START, endOf([player(1), player(2, { paws: 1 }), player(3, { detective: 1 }), player(4)])), endOf([player(2)]));

  it('closes with its first three, and starts again from nothing', () => {
    const closed = closeSeason(played);
    expect(closed.season).toBe(2);
    expect(closed.past[0]!.top).toEqual([['Kişi 2', 4], ['Kişi 3', 2], ['Kişi 1', 1]]);
    expect(seasonOf(closed, null)).toMatchObject({ n: 2, rows: [], past: [{ n: 1 }] });
    expect(seasonOf(closed, null).past[0]!.rows).toEqual(seasonOf(played, null).rows);
    // Who has been here, the photos and the plant are the building's, not the season's
    expect(guestBookOf(closed)).toEqual(guestBookOf(played));
    expect(closed).toMatchObject({ rounds: 2, weeks: 1, photos: played.photos });
    expect(row(book(closed, endOf([player(2)])), 'Kişi 2')[0]).toBe(row(played, 'Kişi 2')[0]);
  });

  it('is not closed without a round, so nobody can push out the past', () => {
    expect(closeSeason(START)).toBe(START);
    const closed = closeSeason(played);
    expect(closeSeason(closed)).toBe(closed);
  });

  it('keeps the last five, with a plaque each; level first ones share it', () => {
    let record = START;
    for (let i = 0; i < 7; i++) record = closeSeason(book(record, endOf([player(1, {}, 'Ada'), player(2, {}, 'Can'), player(3, { solved: 0, detective: -0 }, 'Efe')], { asleep: true })));
    const { plaques } = houseOf(record, null, 'cat');
    expect(plaques.map((p) => p.n)).toEqual([3, 4, 5, 6, 7]);
    expect(plaques[0]!.names).toEqual(['Ada', 'Can']);
    expect(seasonOf(record, null).past.map((p) => p.n)).toEqual([7, 6, 5, 4, 3]);
  });

  it('ranks by the score, then by what was harder', () => {
    const rows: Row[] = [[1, 'a', 4, 0, 99, 0, 0, 0, 0, 0, 0, 0, 0], [2, 'b', 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0], [3, 'c', 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]];
    expect(ranked(rows).map((r) => r[1])).toEqual(['c', 'b', 'a']);
  });
});

describe('the table', () => {
  const rows: Row[] = [[1, 'Şule', 2, 1, 40, 3, 5, 1, 0, 1, 0, 0, 0], [2, 'Çağla', 3, 0, 41, 9, 0, 0, 1, 2, 2, 0, 0], [3, '=Can\t"', 1, 0, 7, 0, 1, 0, 0, 0, 0, 0, 0]];
  it('has a number under every heading', () => {
    expect(BUILDING.season.columns).toHaveLength(cellsOf(rows[0]!).length);
    expect(cellsOf(rows[0]!)).toEqual(['Şule', 7, 2, 1, 40, 3, 5, 1, 0, 1, 0, 0, 0]);
  });
  it('can be sorted by each of them, both ways', () => {
    for (let column = 0; column < BUILDING.season.columns.length; column++) {
      const values = (down: boolean) => sorted(rows, { column, down }).map((r) => cellsOf(r)[column]!);
      const up = values(false);
      expect(column === 0 ? up : [...up].sort((a, b) => Number(a) - Number(b))).toEqual(up);
      expect(values(true)[0]).toBe(up.at(-1));
    }
    expect(sorted(rows, { column: 0, down: false }).map((r) => r[1]).slice(1)).toEqual(['Çağla', 'Şule']);
  });
  it('pastes into one cell: tabs and lines, and no name that becomes a formula', () => {
    const lines = seasonText(sorted(rows, BY_SCORE), 'Sis Han', 3, '5 Ocak 2027').split('\n').map((l) => l.split('\t'));
    expect(lines[0]).toEqual([...BUILDING.season.columns]);
    expect(lines.slice(1, 4).map((l) => l.length)).toEqual([13, 13, 13]);
    expect(lines[3]![0]).toBe('Can "');
    expect(lines.at(-1)).toEqual(['Sis Han', 'Sezon 3', '5 Ocak 2027']);
  });
});

describe('two entries of one person', () => {
  const before = closeSeason(book(START, endOf([player(1, {}, 'Ada'), player(2, {}, 'Can')])));
  // Ada has lost her browser and comes back as somebody new
  const after = book(before, endOf([player(2, {}, 'Can'), player(5, { paws: 1 }, 'Ada 2')]), 20);
  const [ada, can, again] = ['Ada', 'Can', 'Ada 2'].map((name) => after.people.find((m) => m.name === name)!.n) as [number, number, number];

  it('become one, now and in the seasons before, and stay one', () => {
    const one = mergePeople(after, again, ada);
    expect(one.people.map((m) => m.name)).toEqual(['Ada 2', 'Can']);
    expect(one.people[0]).toMatchObject({ n: ada, visits: 2, ids: [testId(1), testId(5)] });
    expect(countsOf(row(one, 'Ada 2'))).toMatchObject({ rounds: 1, paws: 1 });
    expect(one.past[0]!.rows.find((r) => r[0] === ada)![1]).toBe('Ada 2');
    // Under either id
    const next = book(book(one, endOf([player(1, {}, 'Ada')]), 21), endOf([player(5, {}, 'Ada')]), 22);
    expect(next.people).toHaveLength(2);
    expect(countsOf(row(next, 'Ada'))).toMatchObject({ rounds: 3 });
  });
  it('lose nothing on the way', () => {
    const sum = (r: BuildingRecord): number => r.people.reduce((n, m) => n + scoreOf(m.counts), 0) + r.past.flatMap((p) => p.rows).reduce((n, x) => n + scoreOf(countsOf(x)), 0);
    expect(sum(mergePeople(after, ada, can))).toBe(sum(after));
  });
  it('were here once on an evening they both were', () => {
    const can2 = mergePeople(after, can, again);
    expect(can2.people.find((m) => m.n === can)!.visits).toBe(2);
  });
  it('only when there are two', () => {
    expect(mergePeople(after, ada, ada)).toBe(after);
    expect(mergePeople(after, ada, 999)).toBe(after);
  });
  it('remember a bounded number of ids', () => {
    let record = START;
    for (let i = 1; i <= 12; i++) record = book(record, endOf([player(i)]));
    while (record.people.length > 1) record = mergePeople(record, record.people[0]!.n, record.people[1]!.n);
    expect(record.people[0]!.ids).toHaveLength(TEAM.building.idsEach);
  });
});

describe('a Tam Bina', () => {
  const after = (nights: number) => book(START, endOf([player(1)], { full: true, floors: [{ rank: 1, nights, slept: 0, score: 900, meter: 99_500, alive: true }] }));
  it('is worth two points from three nights on, and one after two', () => {
    expect([2, 3, 4, 5].map((nights) => scoreOf(countsOf(row(after(nights), 'Kişi 1'))))).toEqual([2, 3, 3, 3]);
    // It is one all the same: in its column, and for the cups
    expect(cellsOf(row(after(2), 'Kişi 1')).slice(0, 4)).toEqual(['Kişi 1', 2, 1, 1]);
    expect(after(2).full).toBe(1);
    expect(cellsOf(row(after(2), 'Kişi 1'))).toHaveLength(BUILDING.season.columns.length);
  });
  it('from before they were told apart counts as it did then', () => {
    const old = JSON.parse(writeRecord(closeSeason(book(after(3), endOf([player(1), player(2)], { full: true }))))) as { people: { counts: number[] }[]; past: { rows: unknown[][] }[] };
    for (const m of old.people) m.counts.pop();
    for (const p of old.past) for (const r of p.rows) r.pop();
    const { record, damaged } = readRecord(JSON.stringify(old), DICE);
    expect(damaged).toBe(false);
    expect(record.past[0]!.rows.map((r) => scoreOf(countsOf(r)))).toEqual([6, 3]);
  });
});

describe('whose it is', () => {
  it('belongs to whoever opened it, or to the first who comes in', () => {
    expect(enter(START, testId(2)).owner).toBe(testId(1));
    const nobodys = newRecord({ dice: 1, owner: null, day: 1 });
    expect(enter(nobodys, null)).toMatchObject({ owner: null, entered: true });
    expect(enter(enter(nobodys, testId(2)), testId(3)).owner).toBe(testId(2));
    expect(houseOf(START, testId(1), 'cat').mine).toBe(true);
    for (const other of [testId(2), null]) expect(houseOf(START, other, 'cat').mine).toBe(false);
    expect(houseOf(handOver(START, testId(2)), testId(1), 'cat').mine).toBe(false);
  });
  it('stays theirs when their profile has another id now, and is written under that one', () => {
    const [old, id] = [testId(1), testId(50)];
    expect(houseOf(START, id, 'cat').mine).toBe(false);
    expect(houseOf(START, id, 'cat', [testId(49), old]).mine).toBe(true);
    expect(enter(START, id, [testId(49), old]).owner).toBe(id);
    expect(enter(START, id, [testId(49)]).owner).toBe(old);
    // And what they have played goes on under the new one
    const played = enter(book(START, endOf([player(1), player(2)])), id, [old]);
    expect(played.people.map((m) => m.ids)).toEqual([[old, id], [testId(2)]]);
    expect(seasonOf(played, id).me).toBe(1);
    expect(enter(played, id, [old])).toBe(played);
  });
  it('goes along when the owner is found twice in the guest book, whichever of the two they are', () => {
    const record = enter(book(START, endOf([player(1), player(2), player(3)])), testId(1));
    for (const [a, b] of [[1, 2], [2, 1]] as const) {
      const one = mergePeople(record, a, b);
      expect([1, 2, 3].map((n) => houseOf(one, testId(n), 'cat').mine)).toEqual([true, true, false]);
      expect(enter(one, testId(2)).owner).toBe(testId(2));
      expect(houseOf(enter(one, testId(2)), testId(1), 'cat').mine).toBe(true);
    }
    // Two others are none of its business
    expect([1, 2, 3].map((n) => houseOf(mergePeople(record, 2, 3), testId(n), 'cat').mine)).toEqual([true, false, false]);
    expect(houseOf(stored(mergePeople(record, 1, 2)), testId(2), 'cat').mine).toBe(true);
  });
  it('is not lost among too many ids of one person', () => {
    let record = enter(START, testId(1));
    for (let i = 1; i <= 12; i++) record = book(record, endOf([player(i)]), 10 + i);
    while (record.people.length > 1) record = mergePeople(record, record.people[0]!.n, record.people[1]!.n);
    expect(record.people[0]!.ids).toContain(testId(1));
    expect(houseOf(record, testId(12), 'cat').mine).toBe(true);
  });
  it('gets its first name back for an empty one', () => {
    expect(rename(rename(START, 'Bizim Han'), '').name).toBe(START.name);
  });
  it('is given up after half a year, or soon when nobody ever came', () => {
    const entered = enter(START, testId(1));
    expect(isForsaken(entered, 10 + 179)).toBe(false);
    expect(isForsaken(entered, 10 + 180)).toBe(true);
    expect(isForsaken(book(entered, endOf([player(1)]), 100), 10 + 180)).toBe(false);
    expect([10, 11, 12].map((day) => isForsaken(START, day))).toEqual([false, false, true]);
  });
});

describe('a long life', () => {
  /** A year and more of rounds by a team, with strangers who drop in. Everything a client could get is collected. */
  const live = (rounds: number, strangers: number) => {
    const rng = createRng(8);
    let record = enter(START, testId(1));
    let someone = 1000;
    let expected = 0;
    for (let i = 0; i < rounds; i++) {
      const day = 10 + Math.floor(i / 3) * 7;
      const people = [
        ...Array.from({ length: 15 }, (_, k) => player(k + 1, { solved: Math.floor(rng() * 40), wrong: 1, paws: Number(rng() < 0.1), detective: Number(rng() < 0.4) }, `Oyuncu ${k + 1}`)),
        ...Array.from({ length: strangers }, () => player(someone++, {}, 'Yabancı Biri')),
      ];
      record = book(record, endOf(people, { full: rng() < 0.4 }), day);
      expected += people.length;
      if (i % 40 === 39) record = closeSeason(record);
    }
    return { record, expected };
  };

  it('adds up over whole seasons', () => {
    const { record, expected } = live(150, 0);
    const rounds = [...record.past.flatMap((p) => p.rows), ...seasonOf(record, null).rows].reduce((n, r) => n + countsOf(r).rounds, 0);
    expect(rounds).toBe(expected);
    expect(record).toMatchObject({ rounds: 150, season: 4, weeks: 50 });
    expect(record.people).toHaveLength(15);
  });

  it('stays small, and strangers never push out the regulars', () => {
    const { record } = live(300, 5);
    expect(record.people).toHaveLength(TEAM.building.people);
    for (let k = 1; k <= 15; k++) expect(record.people.some((m) => m.ids[0] === testId(k)), String(k)).toBe(true);
    const size = writeRecord(record).length;
    expect(size).toBeLessThan(110_000);
    // What is sent on request, and to everybody who comes in
    expect(JSON.stringify(seasonOf(record, null)).length).toBeLessThan(80_000);
    expect(JSON.stringify(houseOf(record, null, 'cat')).length).toBeLessThan(9_000);
  });

  it('is the same after it has been stored', () => {
    const { record } = live(130, 2);
    expect(readRecord(writeRecord(record), DICE)).toEqual({ record, damaged: false });
    expect(stored(START)).toEqual(START);
    // The longest names there can be
    const wide = book(rename(START, cleanBuilding('👩‍🚀'.repeat(40))), { ...endOf([player(1, {}, cleanName('👩‍🚀'.repeat(20)))]), building: cleanBuilding('👩‍🚀'.repeat(40)) });
    expect(readRecord(writeRecord(wide), DICE)).toEqual({ record: wide, damaged: false });
  });
});

describe('a record that cannot be read', () => {
  const record = closeSeason(book(book(enter(START, testId(1)), endOf([player(1), player(2)])), endOf([player(1)]), 20));
  const spoil = (change: Record<string, unknown>) => readRecord(JSON.stringify({ ...(JSON.parse(writeRecord(record)) as object), ...change }), DICE);

  it('is a fresh building rather than none', () => {
    for (const text of [undefined, null, 5, '', '{', '[]', 'null', writeRecord(record).slice(0, 90)]) {
      const { record: fresh, damaged } = readRecord(text, DICE);
      expect(damaged).toBe(true);
      expect(fresh).toMatchObject({ rounds: 0, people: [], season: 1, playedOn: 50, owner: null });
      // And goes on working
      expect(book(fresh, endOf([player(1)]), 51).people).toHaveLength(1);
    }
  });
  it('still belongs to its owner under its name when a later version wrote it', () => {
    const { record: fresh, damaged } = spoil({ v: 2, people: 'elsewhere', name: 'Bizim Han' });
    expect(damaged).toBe(true);
    expect(fresh).toMatchObject({ owner: testId(1), name: 'Bizim Han', people: [] });
  });
  it('loses only the part that is broken', () => {
    const { people } = JSON.parse(writeRecord(record)) as { people: Record<string, unknown>[] };
    const { record: rest, damaged } = spoil({ people: [people[0], { ...people[1], counts: [1, 2] }, 'x', null] });
    expect(damaged).toBe(true);
    expect(rest).toEqual({ ...record, people: [record.people[0]] });
    expect(spoil({ photos: [{ round: 1 }], past: 7, rounds: -4 }).record).toMatchObject({ photos: [], past: [], rounds: 0, people: record.people });
    // A number is never given out again
    expect(spoil({ next: 1 }).record.next).toBe(3);
  });
});

it('nothing that is sent has an id in it', () => {
  const record = closeSeason(book(book(START, endOf([player(1), player(2), watcher(3)])), endOf([player(1)])));
  const open = book(record, endOf([player(1), player(2)]));
  for (const who of [testId(1), testId(2), null]) {
    const sent = JSON.stringify([houseOf(open, who, 'cat'), seasonOf(open, who), guestBookOf(open)]);
    for (const id of [1, 2, 3]) expect(sent).not.toContain(testId(id));
  }
});

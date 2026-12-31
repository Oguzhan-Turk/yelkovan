import { describe, expect, it } from 'vitest';
import { TEAM } from './config';
import { RoomHost } from './host';
import { bookWords, newRecord, owns, readRecord, seasonOf, writeRecord, type BuildingRecord } from './record';
import { PROTOCOL, type ClientMessage, type House, type ServerMessage } from './protocol';
import { COUNT_MS, Party, testId } from './testing';
import type { MemoryTransport } from './transport';
import { twistOf, type Twist } from './week';

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;

/** A party whose members are watched: everything anybody hears is written down. */
class Building extends Party {
  readonly heard: ServerMessage[][] = [];
  constructor({ players = 4, cats = 0, day = 1, record = newRecord({ dice: 3, owner: testId(1), day }), seed = 6 }: { players?: number; cats?: number; day?: number; record?: BuildingRecord; seed?: number } = {}) {
    super(seed, 0, 0, undefined, { record, today: () => day });
    const connect = this.network.connect.bind(this.network);
    this.network.connect = () => this.listenTo(connect());
    for (let i = 0; i < players + cats; i++) this.enter(i >= players);
  }
  enter(watch = false): void {
    this.add(watch);
  }
  private listenTo(transport: MemoryTransport): MemoryTransport {
    let { onMessage } = transport;
    const mine: ServerMessage[] = [];
    this.heard.push(mine);
    return Object.defineProperty(transport, 'onMessage', {
      get: () => onMessage,
      set: (then: typeof onMessage) => {
        onMessage = (m) => {
          mine.push(m);
          then(m);
        };
      },
    });
  }
  /** By number, from 1. */
  do(who: number, message: ClientMessage): void {
    this.transports[who - 1]!.send(message);
  }
  last<T extends ServerMessage['t']>(who: number, t: T): Of<T> | undefined {
    return this.heard[who - 1]!.filter((m): m is Of<T> => m.t === t).at(-1);
  }
  wait(ms: number): void {
    this.network.advance(ms);
  }
  round(nights = 2): void {
    if (this.host.phase === 'end') this.bots[0]!.again();
    this.play(nights);
  }
}
/** As if enough had been played for the season to be closed. */
const ripen = (b: Building): void => b.host.adopt({ ...b.host.record, ripening: { rounds: 30, since: -40 } }, 0);
/** Whether there was something to write, which counts as written. */
const took = (host: RoomHost): boolean => {
  let had = false;
  host.persist(() => { had = true; });
  return had;
};
/** A building that has played just so many evenings that this is on tonight. */
const onTonight = (twist: Twist): BuildingRecord => ({ ...newRecord({ dice: 3, owner: testId(1), day: 1 }), evenings: [...Array(40).keys()].find((n) => twistOf(n) === twist)! });

describe('a round in a building', () => {
  it('goes into its record, and everybody sees it on the wall', () => {
    const b = new Building({ players: 4, cats: 1 });
    expect(took(b.host)).toBe(true);
    expect(took(b.host)).toBe(false);
    b.round();
    expect(took(b.host)).toBe(true);
    const { record } = b.host;
    expect(record).toMatchObject({ rounds: 1, weeks: 1, entered: true });
    const end = b.last(1, 'end')!;
    for (const p of end.people.filter((x) => x.numbers)) {
      const row = seasonOf(record, null).rows.find((r) => r[1] === p.name)!;
      const { solved, wrong, coffees, paws, caught, detective, slandered, loots, grabs } = p.numbers!;
      expect(row.slice(2)).toEqual([1, Number(end.full), solved, wrong, coffees, paws, caught, detective, slandered, Number(end.full), loots, grabs]);
    }
    for (let i = 1; i <= 5; i++) {
      const { house } = b.last(i, 'house')!;
      expect(house.photos[0]!.people.map((p) => p.name)).toEqual(end.people.map((p) => p.name));
      expect(house).toMatchObject({ rounds: 1, weeks: 1, mine: i === 1 });
    }
    // It arrives after the result, which it is about
    const kinds = b.heard[2]!.map((m) => m.t);
    expect(kinds.lastIndexOf('house')).toBeGreaterThan(kinds.lastIndexOf('end'));
  });

  it('counts on through evenings, and so does the gazette', () => {
    const first = new Building();
    first.round();
    first.round();
    expect(first.last(1, 'end')!.round).toBe(2);
    const stored = readRecord(writeRecord(first.host.record), { dice: 1, day: 1 }).record;
    const second = new Building({ record: stored, day: 9, seed: 77 });
    expect(second.last(2, 'welcome')!.house!.photos).toHaveLength(2);
    second.round();
    expect(second.last(1, 'end')!.round).toBe(3);
    expect(second.host.record).toMatchObject({ rounds: 3, weeks: 2, name: first.host.record.name });
    expect(second.host.record.people.map((m) => [m.visits, m.counts.rounds])).toEqual([[2, 3], [2, 3], [2, 3], [2, 3]]);
  });

  it('is not lost when the room sleeps, and the record is not carried by the lines', () => {
    const b = new Building({ players: 3 });
    b.round();
    const seats = b.host.save()!;
    for (const seat of seats.values()) {
      expect(JSON.stringify(seat)).not.toContain('photos');
      expect(JSON.stringify(seat).length).toBeLessThan(8000);
    }
    const woken = RoomHost.restore({ seed: 1, newKey: () => 'test-key-x', record: b.host.record, today: () => 1 }, seats, 1e6);
    expect(woken.record.rounds).toBe(1);
    expect(took(woken)).toBe(false);
  });

  it('nobody ever hears the id of anybody, not even their own', () => {
    const b = new Building({ players: 6, cats: 1 });
    b.round();
    for (let i = 1; i <= 7; i++) for (const t of ['season', 'book'] as const) b.do(i, { t });
    ripen(b);
    b.do(1, { t: 'close', n: 1 });
    b.do(1, { t: 'pass', id: 2 });
    const all = JSON.stringify(b.heard);
    expect(all).toContain('"season"');
    for (let i = 1; i <= 7; i++) expect(all).not.toContain(testId(i));
  });
});

describe('the long lists', () => {
  it('come to whoever asks, with their own number, and not too often', () => {
    const b = new Building({ players: 3 });
    b.round();
    for (let i = 0; i < 30; i++) b.do(2, { t: 'season' });
    expect(b.heard[1]!.filter((m) => m.t === 'season')).toHaveLength(TEAM.limits.asks.burst);
    expect(b.heard[0]!.some((m) => m.t === 'season')).toBe(false);
    const { me, rows, n } = b.last(2, 'season')!;
    expect(n).toBe(1);
    expect(rows.find((r) => r[0] === me)![1]).toBe('Oyuncu 2');
    b.wait(2000);
    b.do(2, { t: 'book' });
    expect(b.last(2, 'book')!.rows).toHaveLength(3);
  });
  it('do not come in the middle of a round', () => {
    const b = new Building();
    b.bots[0]!.start(2);
    b.wait(COUNT_MS);
    b.do(2, { t: 'season' });
    expect(b.last(2, 'season')).toBeUndefined();
  });
});

describe('only the owner', () => {
  const RULES: readonly ClientMessage[] = [{ t: 'building', name: 'Ele Geçti' }, { t: 'close', n: 1 }, { t: 'pass', id: 2 }, { t: 'merge', a: 1, b: 2 }, { t: 'raze' }];

  it('changes anything: what others ask for is not even answered', () => {
    const b = new Building();
    b.round();
    b.bots[0]!.again();
    const { record } = b.host;
    const before = b.heard.map((h) => h.length);
    for (const who of [2, 3, 4]) for (const message of RULES) {
      b.do(who, message);
      b.wait(TEAM.limits.changeMs);
    }
    expect(b.host.record).toBe(record);
    expect(b.host.closed).toBe(false);
    expect(b.heard.map((h) => h.filter((m) => m.t !== 's').length)).toEqual(b.heard.map((h, i) => h.slice(0, before[i]).filter((m) => m.t !== 's').length));
  });

  it('is told apart by the id, so whoever has the lever tonight is not one', () => {
    const record = newRecord({ dice: 3, owner: testId(9), day: 1 });
    const b = new Building({ record });
    expect(b.bots[0]!.host).toBe(1);
    for (const message of RULES) b.do(1, message);
    expect(b.host.record).toMatchObject({ name: record.name, owner: testId(9) });
    expect(b.host.closed).toBe(false);
  });

  it('cannot do it in the middle of a round', () => {
    const b = new Building();
    b.bots[0]!.start(2);
    b.wait(COUNT_MS);
    const { record } = b.host;
    for (const message of RULES) b.do(1, message);
    expect(b.host.record).toBe(record);
    expect(b.host.closed).toBe(false);
  });

  it('closes a season once, however often the button is pressed, and not before it is ripe', () => {
    const b = new Building();
    b.round();
    b.do(1, { t: 'close', n: 1 });
    expect(b.host.record).toMatchObject({ season: 1, ripening: { rounds: 1 } });
    expect(b.last(1, 'house')!.house).not.toHaveProperty('ripe');
    ripen(b);
    expect(b.last(3, 'house')!.house).toMatchObject({ ripe: true });
    took(b.host);
    b.do(1, { t: 'close', n: 1 });
    b.do(1, { t: 'close', n: 1 });
    b.do(1, { t: 'close', n: 2 });
    expect(b.host.record).toMatchObject({ season: 2, past: [{ n: 1 }] });
    expect(took(b.host)).toBe(true);
    expect(b.last(3, 'house')!.house).toMatchObject({ season: 2, top: [], plaques: [{ n: 1 }] });
  });

  it('hands it on to somebody who is there, and has nothing more to say then', () => {
    const b = new Building();
    b.do(1, { t: 'pass', id: 99 });
    b.do(1, { t: 'pass', id: 1 });
    expect(b.host.record.owner).toBe(testId(1));
    b.do(1, { t: 'pass', id: 3 });
    b.wait(TEAM.stepMs);
    expect(b.host.record.owner).toBe(testId(3));
    expect([1, 3].map((i) => b.last(i, 'house')!.house.mine)).toEqual([false, true]);
    expect(b.last(1, 'people')!.people.filter((p) => p.owner).map((p) => p.id)).toEqual([3]);
    // The lever goes with it
    expect(b.bots[0]!.host).toBe(3);
    b.do(1, { t: 'raze' });
    expect(b.host.closed).toBe(false);
  });

  it('cannot hand it to somebody who is away', () => {
    const b = new Building();
    b.transports[2]!.close();
    b.wait(TEAM.stepMs);
    expect(b.last(1, 'people')!.people.find((p) => p.id === 3)!.here).toBe(false);
    b.do(1, { t: 'pass', id: 3 });
    expect(b.host.record.owner).toBe(testId(1));
  });

  it('is still known after two profiles became one, and nobody hears of it', () => {
    const b = new Building({ players: 2 });
    const [old, id] = [testId(1), testId(77)];
    b.transports[0]!.close();
    const line = b.network.connect();
    b.heard.length = 0;
    const mine: ServerMessage[] = [];
    line.onMessage = (m) => mine.push(m);
    line.send({ t: 'hello', v: PROTOCOL, name: 'Ada', look: 'blue', watch: false, key: null, who: id, former: [testId(76), old] });
    b.wait(TEAM.stepMs);
    expect(b.host.record.owner).toBe(id);
    expect(mine.find((m) => m.t === 'welcome')).toMatchObject({ house: { mine: true } });
    line.send({ t: 'building', name: 'Bizim Han' });
    expect(b.host.record.name).toBe('Bizim Han');
    for (const secret of [old, id, testId(76)]) expect(JSON.stringify(mine)).not.toContain(secret);
    // Also through a sleep
    const woken = RoomHost.restore({ seed: 1, newKey: () => 'test-key-x', record: newRecord({ dice: 3, owner: old, day: 1 }), today: () => 1 }, b.host.save()!, 1e6);
    expect([...woken.save()!.values()].some((seat) => seat.person.former?.includes(old))).toBe(true);
  });

  it('makes one of two entries', () => {
    const b = new Building();
    b.round();
    b.do(1, { t: 'merge', a: 2, b: 4 });
    b.do(1, { t: 'book' });
    expect(b.last(1, 'book')!.rows.map(([n]) => n)).toEqual([1, 2, 3]);
    b.do(1, { t: 'merge', a: 2, b: 4 });
    expect(b.host.record.people).toHaveLength(3);
  });

  it('deletes it, and everybody is told why the door is shut', () => {
    const b = new Building();
    const why: (string | null)[] = [];
    for (const t of b.transports) t.onClose = (w) => void why.push(w);
    b.do(1, { t: 'raze' });
    expect(b.host).toMatchObject({ closed: true, razed: true });
    expect(why).toEqual(['gone', 'gone', 'gone', 'gone']);
  });

  it('cannot be sent out of it by whoever came first, and has the lever as soon as they are there', () => {
    const b = new Building({ players: 0, record: newRecord({ dice: 3, owner: testId(3), day: 1 }) });
    b.enter();
    b.enter();
    expect(b.bots[1]!.host).toBe(1);
    b.enter(true);
    // Watching, they leave it to the others
    b.wait(TEAM.stepMs);
    expect(b.bots[1]!.host).toBe(1);
    b.do(1, { t: 'kick', id: 3 });
    b.wait(TEAM.stepMs);
    expect(b.last(2, 'people')!.people).toHaveLength(3);
    b.do(3, { t: 'role', watch: false });
    b.wait(TEAM.stepMs);
    expect(b.bots[1]!.host).toBe(3);
  });
});

describe('a client that wants to write the table', () => {
  it('finds no message for it', () => {
    const b = new Building();
    b.round();
    const { record } = b.host;
    const forged: unknown[] = [
      { t: 'end', building: 'x', full: true, floors: [], people: [] }, { t: 'house', house: { rounds: 99 } }, { t: 'season', rows: [[1, 'Ben', 99]], n: 1 }, { t: 'book', rows: [] },
      { t: 'own', numbers: { solved: 999 } }, { t: 'record', record: {} }, { t: 'close', n: 1, rows: [] }, { t: 'merge', a: 1, b: 2, counts: { rounds: 9 } },
      { t: 'hello', v: PROTOCOL, name: 'Ben', look: 'blue', watch: false, key: null, who: testId(1) }, { t: 'look', look: 'blue', card: { games: 99, full: 99, badges: 9 } },
    ];
    for (const message of forged) b.transports[2]!.sendRaw(JSON.stringify(message));
    expect(b.host.record).toBe(record);
    expect(b.host.record.owner).toBe(testId(1));
  });

  it('is only one person, however many lines it opens', () => {
    const b = new Building({ players: 3 });
    const twin = b.network.connect();
    twin.send({ t: 'hello', v: PROTOCOL, name: 'İkiz', look: 'blue', watch: false, key: null, who: testId(2) });
    b.round();
    expect(b.host.record.people).toHaveLength(3);
    expect(b.host.record.people.find((m) => m.ids.includes(testId(2)))!.counts.rounds).toBe(1);
  });

  it('plays without an id, and leaves nothing behind', () => {
    const b = new Building({ players: 3 });
    b.network.connect().send({ t: 'hello', v: PROTOCOL, name: 'Gizemli', look: 'blue', watch: false, key: null });
    b.round();
    expect(b.last(1, 'end')!.people).toHaveLength(4);
    expect(b.host.record.people).toHaveLength(3);
  });
});

describe('the twist of an evening, in a round', () => {
  /** Two rounds of three nights by six people. */
  const underTwist = (twist: Twist, players = 6) => {
    const nights: Of<'night'>[] = [];
    let [cats, dark, floors] = [0, 0, 0];
    let house: House | undefined;
    for (const seed of [3, 4]) {
      const b = new Building({ players, record: onTonight(twist), seed });
      house = b.last(1, 'welcome')!.house;
      expect(b.last(1, 'lobby')!.twist).toBe(twist);
      b.round(3);
      const mine = b.heard[0]!.filter((m): m is Of<'night'> => m.t === 'night');
      nights.push(...mine);
      cats += b.heard.flat().filter((m) => m.t === 'night' && m.pranks).length;
      floors += mine.reduce((n, m) => n + m.floors, 0);
      // The fuse is heard by everybody; one of them is enough
      dark += b.heard[0]!.flatMap((m) => (m.t === 's' ? (m.ev ?? []) : [])).filter((e) => e.e === 'blackout' && e.is === 'on').length;
    }
    expect(house!.twist).toBe(twist);
    return { surprises: nights.map((n) => n.surprise), nights: nights.length, cats, dark, floors };
  };

  it('cat: one on every floor, every night', () => {
    const { cats, nights } = underTwist('cat');
    // Two floors of three; nobody has gone under with these seeds
    expect(cats).toBe(nights * 2);
    expect(underTwist('plain').cats).toBeLessThan(nights * 2);
  });
  it('blackout: the fuse goes every night, and once a round otherwise', () => {
    const { dark, nights } = underTwist('blackout');
    expect(dark).toBe(nights);
    expect(underTwist('plain').dark).toBe(2);
  });
  it('crowd and quiet: the same surprise every night, from the first on', () => {
    for (const [twist, kind] of [['crowd', 'mix-scale'], ['quiet', 'sparse-costly']] as const) {
      const { surprises, nights } = underTwist(twist);
      expect(surprises).toEqual(Array<string>(nights).fill(kind));
    }
  });
  it('plain: everything as it was', () => {
    const { surprises } = underTwist('plain');
    expect(surprises[0]).toBeNull();
    expect(new Set(surprises).size).toBeGreaterThan(1);
  });
  it('stays the same past midnight, however many rounds: only another evening brings another', () => {
    let day = 7;
    const b = new Party(5, 4, 0, undefined, { record: onTonight('crowd'), today: () => day });
    const kinds: unknown[] = [];
    const { onMessage } = b.transports[0]!;
    b.transports[0]!.onMessage = (m) => {
      if (m.t === 'night') kinds.push(m.surprise);
      if (m.t === 'lobby') kinds.push(m.twist);
      onMessage(m);
      if (m.t === 'night') day = 8;
    };
    b.play(3);
    b.bots[0]!.again();
    expect(kinds).toEqual(['crowd', 'mix-scale', 'mix-scale', 'mix-scale', 'crowd']);
    const { evenings, lastEvening } = b.host.record;
    expect([evenings, lastEvening]).toEqual([2, 7]);
    const next = new Building({ record: b.host.record, day: 8 });
    expect(next.last(1, 'lobby')!.twist).toBe('quiet');
  });
});

describe('somebody who has been sent out', () => {
  const knock = (b: Building, who: string | null, former: readonly string[] = [], key: string | null = null): readonly string[] => {
    const line = b.network.connect();
    const heard: string[] = [];
    line.onMessage = (m) => { if (m.t !== 'bye') heard.push(m.t); };
    line.onClose = (why) => void heard.push(`bye ${why}`);
    line.send({ t: 'hello', v: PROTOCOL, name: 'Yine Ben', look: 'blue', watch: false, key, ...(who ? { who } : {}), ...(former.length ? { former } : {}) });
    b.wait(TEAM.stepMs);
    return heard;
  };

  it('is not let in again this evening: not in a new tab, not under an id from before or after', () => {
    const b = new Building();
    b.do(1, { t: 'kick', id: 3 });
    expect(knock(b, testId(3))).toEqual(['bye kicked']);
    expect(knock(b, testId(60), [testId(3)])).toEqual(['bye kicked']);
    expect(knock(b, testId(3), [testId(61)], 'some-other-key')).toEqual(['bye kicked']);
    // Everybody else is
    expect(knock(b, testId(9))).toContain('welcome');
    expect(b.last(1, 'people')!.people.map((p) => p.id)).toEqual([1, 2, 4, 5]);
  });

  it('nor after the room has slept, but the next evening', () => {
    const b = new Building();
    b.do(1, { t: 'kick', id: 3 });
    b.wait(1_000);
    const seats = b.host.save()!;
    expect([...seats.values()][0]!.room.bannedIds).toEqual([testId(3)]);
    const other = new Building({ record: b.host.record });
    expect(other.last(3, 'welcome')).toBeDefined();
    b.host = RoomHost.restore({ seed: 1, newKey: () => 'test-key-x', record: b.host.record, today: () => 1 }, seats, b.network.now) as never;
    expect(knock(b, testId(3))).toEqual(['bye kicked']);
  });

  it('takes the other tabs of the same profile along', () => {
    const b = new Building();
    expect(knock(b, testId(3))).toContain('welcome');
    b.do(1, { t: 'kick', id: 3 });
    b.wait(TEAM.stepMs);
    expect(b.last(1, 'people')!.people.map((p) => p.id)).toEqual([1, 2, 4]);
  });

  it('is never the owner, whoever has the lever, and a second tab of the host keeps nobody out', () => {
    const b = new Building({ players: 2, record: newRecord({ dice: 3, owner: testId(9), day: 1 }) });
    // The first one here has two tabs and closes one of them the hard way
    knock(b, testId(1));
    b.do(1, { t: 'kick', id: 3 });
    expect(knock(b, testId(1))).toContain('welcome');
    // The owner's old self is sent out while nobody knows whose it is
    knock(b, testId(8));
    const { id } = b.last(1, 'people')!.people.at(-1)!;
    b.do(1, { t: 'kick', id });
    expect(knock(b, testId(8))).toEqual(['bye kicked']);
    expect(knock(b, testId(9), [testId(8)])).toContain('welcome');
  });
});

describe('the wall and the names in the waiting room', () => {
  const ids = [31, 32, 33, 34];
  const wall = (): BuildingRecord => ['a', 'b', 'c'].reduce((record, id) => bookWords(record, {
    id: `game-${id}`, people: ids.map((n) => ({ id: n, who: testId(n), name: `Kişi ${n}` })),
    tally: { winner: 'blue', why: 'words', near: false, people: ids.map((id, i) => ({ id, team: i < 2 ? 'blue' : 'red', moved: 9, stops: 0, rush: 0, eaten: 0 })), clues: [{ by: 31, number: 2, ms: 9000, firsts: [32] }], cards: [], pace: null, seconds: 600, turns: [] },
  }, 1).record, newRecord({ dice: 3, owner: testId(31), day: 1 }));

  it('the wall hangs in the season, for everybody', () => {
    const b = new Building({ players: 2, record: wall() });
    b.do(1, { t: 'season' });
    const season = b.last(1, 'season')!;
    expect(season).toMatchObject({ games: 3, me: null });
    expect(season.table![0]).toEqual([1, 'Kişi 31', 3, 0, 3, '111', 0]);
    expect(season.titles!.map((t) => t.title)).toContain('golden');
  });
  it('somebody new picks who they are; it is theirs by name, and never the building', () => {
    const b = new Building({ players: 3, record: wall() });
    expect(b.last(1, 'house')?.house.stranger ?? b.last(1, 'welcome')!.house!.stranger).toBe(true);
    b.do(1, { t: 'book' });
    expect(b.last(1, 'book')!.names).toEqual(ids.map((n, i) => [i + 1, `Kişi ${n}`, 1]));
    b.host.upstairs = [testId(32)];
    b.do(1, { t: 'book' });
    expect(b.last(1, 'book')!.names![1]).toEqual([2, 'Kişi 32', 1, true]);
    b.do(1, { t: 'claim', n: 2 });
    b.wait(500);
    expect(b.last(2, 'people')?.came).toBeUndefined();
    // Whoever pressed hears that it could not be, with the list as it is
    expect(b.last(1, 'book')).toMatchObject({ refused: true, names: b.last(1, 'book')!.names });
    expect(b.last(2, 'book')).toBeUndefined();
    b.do(1, { t: 'claim', n: 1 });
    b.wait(500);
    expect(b.last(2, 'people')).toMatchObject({ came: { name: 'Kişi 31', count: 1 } });
    expect(b.last(2, 'people')!.people.some((p) => p.name === 'Kişi 31')).toBe(true);
    expect(b.last(1, 'house')!.house).toMatchObject({ mine: false });
    expect(b.last(1, 'house')!.house).not.toHaveProperty('stranger');
    expect([owns(b.host.record, testId(1)), owns(b.host.record, testId(31)), took(b.host)]).toEqual([false, true, true]);
    // The name is taken by now, and nobody is two people
    b.do(2, { t: 'claim', n: 1 });
    b.do(1, { t: 'claim', n: 3 });
    b.wait(500);
    expect(b.last(2, 'people')!.came!.count).toBe(1);
    b.wait(TEAM.limits.helloMs);
    b.do(1, { t: 'unclaim' });
    b.wait(500);
    expect(b.last(2, 'people')!.people.some((p) => p.name === 'Kişi 31')).toBe(false);
    for (const heard of b.heard) for (const n of [1, 2, 3, ...ids]) expect(JSON.stringify(heard)).not.toContain(testId(n));
    for (const heard of b.heard) for (const secret of ['game-', 'firsts', 'booked']) expect(JSON.stringify(heard)).not.toContain(secret);
  });
  it('one line cannot make the building write without end by taking a name and giving it back', () => {
    const b = new Building({ players: 3, record: wall() });
    let written = 0;
    for (let i = 0; i < 40; i++) {
      b.wait(TEAM.limits.changeMs + 100);
      b.do(1, i % 2 ? { t: 'unclaim' } : { t: 'claim', n: 1 });
      b.wait(100);
      b.host.persist(() => written++);
    }
    const { perSecond, burst } = TEAM.limits.picks;
    expect(written).toBeGreaterThan(1);
    expect(written).toBeLessThanOrEqual(burst + Math.ceil((40 * (TEAM.limits.changeMs + 200) * perSecond) / 1000) + 1);
  });
  it('knows a claim or a look into the book by what it reads as, and says so only while the line has something left', () => {
    const b = new Building({ players: 2, record: wall() });
    const line = b.host.connections[0]!;
    const needs = (data: string): boolean => b.host.needsUpstairs(line, data, b.network.now);
    expect(needs('{"t":"cl\\u0061im","n":1}')).toBe(true);
    expect(needs('{"t":"book"}')).toBe(true);
    expect([needs('{"t":"season"}'), needs('{"t":"claim","n":"1"}'), needs('nonsense "claim"')]).toEqual([false, false, false]);
    for (let i = 0; i < 2 * TEAM.limits.picks.burst; i++) b.do(1, { t: 'claim', n: 99 });
    expect(needs('{"t":"claim","n":1}')).toBe(false);
  });
  it('keeps the record to be written until the writing has worked', () => {
    const b = new Building({ players: 1 });
    b.host.persist(() => undefined);
    b.host.adopt(wall(), 0);
    expect(() => b.host.persist(() => { throw new Error('the disk'); })).toThrow('the disk');
    let written = 0;
    b.host.persist(() => written++);
    b.host.persist(() => written++);
    expect(written).toBe(1);
  });
  it('what the studio writes down reaches those who wait here', () => {
    const b = new Building({ players: 2 });
    took(b.host);
    b.host.adopt(wall(), 0);
    expect(took(b.host)).toBe(true);
    b.do(2, { t: 'season' });
    expect(b.last(2, 'season')!.games).toBe(3);
  });
});

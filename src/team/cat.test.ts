import { describe, expect, it } from 'vitest';
import { stationOf, type Point } from '../engine';
import { OFFICE } from '../settings/office';
import { PEOPLE } from './bot';
import { OFFICE_ELEVATOR, SOCKET } from './building';
import { mostSuspected, NOBODY, pickCat, pickStray, prankSpot, verdictOn, type PrankKind } from './cat';
import { TEAM } from './config';
import { PROTOCOL, type ClientMessage, type Dot, type RoomEvent, type ServerMessage } from './protocol';
import { Room } from './room';
import { Party } from './testing';
import { COUNT_MS, calling } from './testing';

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;
const { cat: CAT, stepMs: STEP } = TEAM;
const LEVEL = 99_500;

/** People who do nothing but what a test tells them. Everybody hears what the room sends to them, in order. */
class Rig {
  room: Room;
  readonly inbox = new Map<number, ServerMessage[]>();
  readonly keys = new Map<number, string>();
  constructor(seed: number, players: number, private readonly shy: readonly number[] = []) {
    this.room = new Room(seed);
    for (let i = 0; i < players; i++) this.join();
  }
  join(watch = false, key: string | null = null): number {
    const fresh = `secret-${this.keys.size + 1}`;
    const n = this.keys.size + 1;
    const joined = this.room.join({ t: 'hello', v: PROTOCOL, name: `Kişi ${n}`, look: 'blue', watch, key, ...(this.shy.includes(n) ? { shy: true } : {}) }, fresh);
    if (!('id' in joined)) throw new Error(joined.refused);
    if (key === null) this.keys.set(joined.id, fresh);
    this.collect();
    return joined.id;
  }
  do(id: number, ...messages: ClientMessage[]): void {
    for (const m of messages) this.room.handle(id, m);
    this.collect();
  }
  wait(ms: number): void {
    for (let i = 0; i < ms; i += STEP) {
      // Nobody answers any alarms here, and it must cost nothing: only the cats touch this meter
      for (const { game } of (this.room as unknown as { floors: { game: object | null }[] }).floors) if (game) Object.assign(game, { _meter: LEVEL });
      this.room.advance(STEP);
      this.collect();
    }
  }
  until(done: () => boolean, each: () => void = () => {}): void {
    for (let i = 0; !done(); i++) {
      if (i > 20_000) throw new Error(`Waited in vain, in ${this.room.phase}`);
      each();
      this.wait(STEP);
    }
  }
  all<T extends ServerMessage['t']>(id: number, t: T): Of<T>[] {
    return (this.inbox.get(id) ?? []).filter((m): m is Of<T> => m.t === t);
  }
  last<T extends ServerMessage['t']>(id: number, t: T): Of<T> | undefined {
    return this.all(id, t).at(-1);
  }
  events(id: number): RoomEvent[] {
    return this.all(id, 's').flatMap((m) => m.ev ?? []);
  }
  traces(id: number): string[] {
    return this.events(id).flatMap((e) => (e.e === 'trace' ? [e.trace.k] : []));
  }
  crew(floor: number): number[] {
    return this.last(1, 'people')!.people.filter((p) => p.home === floor).map((p) => p.id);
  }
  dot(id: number): Dot {
    return this.all(id, 's').flatMap((m) => m.p ?? []).filter((d) => d[0] === id).at(-1)!;
  }
  /** In honest steps, and stops there. */
  walk(id: number, goal: Point): void {
    for (let i = 0; i < 80; i++) {
      const [, x, y] = this.dot(id);
      const left = Math.hypot(goal.x - x, goal.y - y);
      const share = Math.min(1, 4 / Math.max(left, 0.01));
      this.do(id, { t: 'move', x: x + (goal.x - x) * share, y: y + (goal.y - y) * share, w: left > 4 });
      this.wait(STEP);
      if (left < 0.5) return;
    }
  }
  /** Whoever has been told that they are the cat of this night. */
  get cats(): number[] {
    return [...this.keys.keys()].filter((id) => this.last(id, 'night')?.pranks !== undefined);
  }
  meter(floor = 0): number {
    return this.all(1, 's').filter((m) => m.b !== undefined).at(-1)!.b![floor]!.meter;
  }
  start(nights = 3): void {
    for (const m of calling(nights)) this.do(1, m);
    this.wait(COUNT_MS);
    this.until(() => this.room.phase === 'night');
  }
  private person(id: number): { x: number; y: number } {
    return (this.room as unknown as { people: Map<number, { x: number; y: number }> }).people.get(id)!;
  }
  stir(): void {
    const { x, y } = this.person(1);
    this.do(1, { t: 'move', x, y, w: false });
  }
  /** Is standing next to whoever they mean, or at the coffee machine for nobody. How one gets there: things.test.ts. */
  accuse(id: number, who: number): void {
    const machine = OFFICE.room.rest.front;
    const { x, y } = who === NOBODY ? machine : this.person(who);
    const far = who === NOBODY ? 2 : 5;
    const others = this.last(1, 'people')!.people.filter((p) => p.id !== id && p.id !== who).map((p) => this.person(p.id));
    // On a side where nobody else is meant
    const side = Array.from({ length: 16 }, (_, i) => id + i * 0.4).find((a) => {
      const [px, py] = [x + Math.cos(a) * far, y + Math.sin(a) * far];
      return who === NOBODY || (Math.hypot(px - machine.x, py - machine.y) > 4 && others.every((o) => Math.hypot(px - o.x, py - o.y) > far));
    })!;
    Object.assign(this.person(id), { x: x + Math.cos(side) * far, y: y + Math.sin(side) * far, walking: false, fresh: false, hadSay: false, eyes: null, stillSince: this.room.now });
    this.wait(TEAM.vote.holdMs + STEP);
  }
  /** Somebody else on the floor does something now and then, or everybody would nod off. */
  toMorning(): void {
    this.until(() => this.room.phase !== 'night', () => this.do(1, { t: 'purr', on: false }));
  }
  prank(id: number, k: PrankKind, station: string | null = k === 'fur' ? 'arama' : null): void {
    this.do(id, { t: 'prank', k, station });
  }
  private collect(): void {
    for (const { to, message } of this.room.takeOutbox()) {
      // Over the wire, so that nothing in it can be changed later
      for (const id of to) this.inbox.set(id, [...(this.inbox.get(id) ?? []), JSON.parse(JSON.stringify(message)) as ServerMessage]);
    }
  }
}
const spot = (k: PrankKind, station: string | null = k === 'fur' ? 'arama' : null): Point => prankSpot(OFFICE, k, station)!;

/** One floor of `players`, in its first night, with a cat (or, on request, without one). */
function night(players = 4, { withCat = true, nights = 3, shy = [] as number[] } = {}) {
  for (let seed = 1; seed < 200; seed++) {
    const rig = new Rig(seed, players, shy);
    rig.start(nights);
    const [cat] = rig.cats;
    if ((cat !== undefined) === withCat) return { rig, cat: cat ?? 0, others: [...rig.keys.keys()].filter((id) => id !== cat) };
  }
  throw new Error('No such night');
}
/** Walks there, stands still, says so. */
function doPrank(rig: Rig, cat: number, k: PrankKind): void {
  rig.walk(cat, spot(k));
  rig.wait(CAT.holdMs[k]);
  rig.prank(cat, k);
}

describe('who is the cat', () => {
  const crew = (n: number, over: Partial<{ shy: boolean; wasCat: boolean }> = {}) => Array.from({ length: n }, (_, i) => ({ id: i + 1, shy: false, wasCat: false, ...over }));

  it('is nobody in one night out of four, and everybody equally often otherwise', () => {
    const count = new Map<number | null, number>();
    for (let seed = 0; seed < 4000; seed++) {
      const id = pickCat(crew(4), seed, 1, 0, 'keys');
      count.set(id, (count.get(id) ?? 0) + 1);
    }
    expect(count.get(null)! / 4000).toBeCloseTo(0.25, 1);
    for (const id of [1, 2, 3, 4]) expect(count.get(id)! / 4000).toBeCloseTo(0.1875, 1);
  });

  it('is nobody where there are fewer than three, or where nobody wants to be', () => {
    for (let seed = 0; seed < 200; seed++) {
      expect(pickCat(crew(2), seed, 1, 0, 'k')).toBeNull();
      expect(pickCat(crew(5, { shy: true }), seed, 1, 0, 'k')).toBeNull();
      expect(pickCat([...crew(3, { shy: true }), { id: 9, shy: false, wasCat: true }], seed, 1, 0, 'k') ?? 9).toBe(9);
    }
  });

  it('is somebody new for as long as there is somebody, and then anybody', () => {
    const people = crew(3, { wasCat: true });
    for (let seed = 0; seed < 100; seed++) expect(pickCat([{ ...people[0]!, wasCat: false }, people[1]!, people[2]!], seed, 2, 0, 'k') ?? 1).toBe(1);
    expect(new Set(Array.from({ length: 200 }, (_, seed) => pickCat(people, seed, 3, 0, 'k'))).size).toBe(4);
  });

  it('cannot be worked out from the seed alone', () => {
    const of = (salt: string) => Array.from({ length: 60 }, (_, seed) => pickCat(crew(5), seed, 1, 0, salt));
    expect(of('one')).toEqual(of('one'));
    expect(of('one')).not.toEqual(of('two'));
  });

  it('is told to that person only, and changes from night to night', () => {
    const { rig, cat } = night();
    const seen: number[] = [cat];
    for (const n of [2, 3]) {
      rig.toMorning();
      rig.until(() => rig.room.phase === 'night');
      expect(rig.last(1, 'night')!.night).toBe(n);
      expect(rig.cats.length).toBeLessThanOrEqual(1);
      seen.push(...rig.cats);
    }
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('may be nobody at all for a floor of the shy, who are asked in the morning all the same', () => {
    const { rig } = night(3, { withCat: false, shy: [1, 2, 3] });
    expect(rig.last(2, 'night')!.cats).toBe(true);
    rig.toMorning();
    expect(rig.last(2, 'ballot')!.suspects).toEqual([1, 2, 3]);
  });

  it('is never one who has ticked the box, also when they did it in the lobby', () => {
    for (let seed = 1; seed < 30; seed++) {
      const rig = new Rig(seed, 3, [1]);
      rig.do(2, { t: 'shy', on: true });
      rig.start();
      expect(rig.cats.filter((id) => id !== 3)).toEqual([]);
      // Nobody else hears of it: it would clear them of all suspicion
      expect(JSON.stringify([...rig.inbox.values()])).not.toContain('shy');
    }
  });
});

describe('the host’s switch', () => {
  it('turns all of it off for the round, and only the host can, only in the lobby', () => {
    const rig = new Rig(3, 4);
    expect(rig.last(2, 'lobby')!.cats).toBe(true);
    rig.do(2, { t: 'cats', on: false });
    expect(rig.last(2, 'lobby')!.cats).toBe(true);
    rig.do(1, { t: 'cats', on: false });
    expect(rig.last(2, 'lobby')!.cats).toBe(false);
    rig.start(2);
    rig.do(1, { t: 'cats', on: true });
    expect(rig.last(1, 'night')).toMatchObject({ cats: false });
    expect(rig.cats).toEqual([]);
    rig.toMorning();
    const morning = rig.last(1, 'morning')!;
    expect(morning).not.toHaveProperty('trial');
    expect([morning.voteEnds - morning.now, morning.next - morning.now]).toEqual([TEAM.tools.chooseMs, TEAM.tools.chooseMs + TEAM.countdownMs]);
    rig.until(() => rig.room.phase === 'night');
    rig.toMorning();
    expect(rig.room.phase).toBe('end');
    for (const kind of ['ballot', 'verdict', 'pranks'] as const) expect(rig.all(1, kind)).toEqual([]);
  });

  it('does nothing to a round that is under way', () => {
    const { rig, cat } = night();
    rig.do(1, { t: 'cats', on: false });
    doPrank(rig, cat, 'cup');
    expect(rig.last(cat, 'pranks')!.done).toEqual(['cup']);
    rig.toMorning();
    expect(rig.last(1, 'ballot')).toBeDefined();
  });

  it('is remembered with the room, like the wish not to be one, and is on in rooms from before', () => {
    const rig = new Rig(3, 3, [2]);
    rig.do(1, { t: 'cats', on: false });
    const saved = rig.room.save()!;
    const again = Room.restore(saved.room, [...saved.people.values()], 0).save()!;
    expect(again.room.cats).toBe(false);
    expect([...again.people.values()].map((p) => p.shy)).toEqual([undefined, true, undefined]);
    const { cats: _, ...older } = saved.room;
    expect(Room.restore(older, [...saved.people.values()], 0).save()!.room.cats).toBe(true);
  });

  it('makes no difference to two people', () => {
    const rig = new Rig(3, 2);
    rig.start(2);
    expect(rig.last(1, 'night')).toMatchObject({ cats: false });
    rig.toMorning();
    expect(rig.last(1, 'morning')).toBeDefined();
    expect(rig.last(1, 'morning')).not.toHaveProperty('trial');
  });
});

describe('a prank', () => {
  it('shows three seconds later, to everybody, stays, and takes its share', () => {
    const { rig, cat, others } = night();
    rig.wait(TEAM.briefMs + STEP);
    const before = rig.meter();
    doPrank(rig, cat, 'cup');
    expect(rig.last(cat, 'pranks')!.done).toEqual(['cup']);
    rig.wait(CAT.delayMs - STEP);
    expect(rig.traces(others[0]!)).toEqual([]);
    expect(rig.meter()).toBe(before);
    rig.wait(STEP);
    for (const id of [cat, ...others]) expect(rig.traces(id)).toEqual(['cup']);
    // The meters are told a few times a second
    rig.wait(TEAM.briefMs);
    expect(rig.meter()).toBe(before - CAT.share);
    const late = rig.join(true);
    expect(rig.last(late, 'place')!.traces.map((t) => t.k)).toEqual(['cup']);
  });

  it('keeps everybody from coffee for eight seconds', () => {
    const { rig, cat, others } = night();
    const [thirsty] = others as [number];
    rig.wait(12_000);
    doPrank(rig, cat, 'cup');
    rig.walk(cat, { x: 24, y: 60 });
    rig.walk(thirsty, spot('cup'));
    rig.until(() => rig.traces(thirsty).length === 1);
    rig.wait(CAT.spillMs - 2 * STEP);
    const coffee = (): number => rig.events(thirsty).filter((e) => e.e === 'rested' && e.by === thirsty).length;
    const had = coffee();
    rig.wait(STEP);
    expect(coffee()).toBe(had);
    rig.wait(4000);
    expect(coffee()).toBeGreaterThan(had);
  });

  it('with fur makes the next alarm of the station a quarter shorter, and only that one', () => {
    const { rig, cat, others } = night();
    const [seer] = others as [number];
    const quiet = (station: string): boolean => {
      const open = new Set<string>();
      for (const e of rig.events(seer)) {
        if (e.e === 'open') open.add(e.alarm.station);
        if (e.e === 'close') open.delete(e.station);
      }
      return !open.has(station);
    };
    rig.walk(cat, spot('fur'));
    let told = 0;
    rig.until(() => rig.last(cat, 'pranks') !== undefined, () => {
      // It may well ring before anybody sees the fur
      told = rig.all(seer, 's').length;
      if (quiet('arama')) rig.prank(cat, 'fur');
    });
    rig.wait(CAT.delayMs);
    expect(rig.traces(seer)).toEqual(['fur']);
    const alarms = () => rig.all(seer, 's').slice(told).flatMap((m) => (m.ev ?? []).flatMap((e) => (e.e === 'open' && e.alarm.station === 'arama' && !e.alarm.chain ? [(e.alarm.ends - m.now) / e.alarm.lasts] : [])));
    rig.until(() => alarms().length === 2 || rig.room.phase !== 'night', () => rig.stir());
    expect(alarms()[0]).toBeCloseTo(1 - CAT.furHaste, 1);
    if (alarms().length > 1) expect(alarms()[1]).toBeCloseTo(1, 1);
  });

  it('is nothing without being the cat, in reach, still, at home, in time, or for the second time', () => {
    const { rig, cat, others } = night();
    const nothing = (id = cat): void => {
      rig.wait(CAT.delayMs + 2 * STEP);
      expect(rig.all(id, 'pranks')).toEqual([]);
      expect(rig.traces(others[0]!)).toEqual([]);
    };
    // Somebody who is not the cat
    rig.walk(others[0]!, spot('light'));
    rig.wait(CAT.holdMs.light);
    const words = rig.inbox.get(others[0]!)!.length;
    rig.prank(others[0]!, 'light');
    expect(rig.inbox.get(others[0]!)!.length).toBe(words);
    nothing(others[0]!);
    // Across the room
    rig.prank(cat, 'cup');
    nothing();
    // On the way, and too early
    rig.walk(cat, spot('light'));
    rig.prank(cat, 'light');
    nothing();
    // Walking about on the spot
    for (let i = 0; i < 24; i++) {
      rig.do(cat, { t: 'move', x: SOCKET.front.x - 1 + (i % 2), y: SOCKET.front.y, w: false });
      rig.wait(STEP);
      rig.prank(cat, 'light');
    }
    nothing();
    // A station that does not exist, one out of reach, and one with an alarm
    rig.prank(cat, 'fur', 'nope');
    rig.prank(cat, 'fur', 'odeme');
    nothing();
    // And then as it should be, once
    rig.wait(CAT.holdMs.light);
    rig.prank(cat, 'light');
    rig.prank(cat, 'light');
    rig.wait(CAT.delayMs);
    rig.prank(cat, 'light');
    expect(rig.all(cat, 'pranks')).toHaveLength(1);
    rig.wait(CAT.delayMs);
    expect(rig.traces(cat)).toEqual(['light']);
  });

  it('is no fur on a station that rings', () => {
    const { rig, cat } = night();
    const ringing = (): string | undefined => {
      const open = new Map<number, string>();
      for (const e of rig.events(cat)) {
        if (e.e === 'open') open.set(e.alarm.id, e.alarm.station);
        if (e.e === 'close') open.delete(e.id);
      }
      return [...open.values()][0];
    };
    rig.until(() => ringing() !== undefined);
    const station = ringing()!;
    rig.walk(cat, stationOf(OFFICE, station).front);
    rig.wait(CAT.holdMs.light);
    if (ringing() === station) rig.prank(cat, 'fur', station);
    expect(rig.all(cat, 'pranks')).toEqual([]);
  });

  it('is not there for a client that says again and again where it already is', () => {
    const { rig, cat } = night();
    rig.walk(cat, spot('light'));
    const [, x, y] = rig.dot(cat);
    for (let i = 0; i * STEP < CAT.holdMs.light; i++) {
      rig.do(cat, { t: 'move', x, y, w: false });
      rig.wait(STEP);
    }
    rig.prank(cat, 'light');
    expect(rig.last(cat, 'pranks')!.done).toEqual(['light']);
  });

  it('comes to three at most, and none so late that nobody would see it', () => {
    const { rig, cat } = night();
    doPrank(rig, cat, 'light');
    doPrank(rig, cat, 'cup');
    rig.walk(cat, spot('fur'));
    rig.until(() => rig.last(cat, 'pranks')!.done.length === 3, () => rig.prank(cat, 'fur'));
    for (const k of ['cup', 'fur', 'light'] as const) doPrank(rig, cat, k);
    rig.wait(CAT.delayMs);
    expect([...rig.traces(cat)].sort()).toEqual(['cup', 'fur', 'light']);

    const lazy = night();
    lazy.rig.walk(lazy.cat, spot('light'));
    const { ends } = lazy.rig.last(1, 'night')!;
    lazy.rig.until(() => lazy.rig.room.now >= ends - CAT.delayMs, () => lazy.rig.stir());
    lazy.rig.prank(lazy.cat, 'light');
    expect(lazy.rig.all(lazy.cat, 'pranks')).toEqual([]);
  });

  it('is not for a cat on another floor, which is no suspect there either', () => {
    const rig = (() => {
      for (let seed = 1; ; seed++) {
        const r = new Rig(seed, 8);
        r.start();
        if (r.cats.length === 1) return r;
      }
    })();
    const [cat] = rig.cats as [number];
    const home = rig.last(1, 'people')!.people.find((p) => p.id === cat)!.home!;
    const [host] = rig.crew(1 - home) as [number];
    rig.walk(cat, OFFICE_ELEVATOR);
    rig.do(cat, { t: 'ride', to: 1 - home });
    rig.wait(TEAM.ride.ms + STEP);
    expect(rig.last(cat, 'place')!.at).toBe(1 - home);
    doPrank(rig, cat, 'light');
    rig.wait(CAT.delayMs);
    expect(rig.all(cat, 'pranks')).toEqual([]);
    expect(rig.traces(host)).toEqual([]);
    rig.toMorning();
    expect(rig.last(host, 'ballot')!.suspects).toEqual(rig.crew(1 - home));
    rig.accuse(host, cat);
    // Perhaps somebody else, who stands where the cat would be
    expect(rig.last(host, 'ballot')!.mine).not.toBe(cat);
  });

  it('is nothing for those who watch', () => {
    const { rig } = night();
    const watcher = rig.join(true);
    rig.do(watcher, { t: 'prank', k: 'cup', station: null });
    expect(rig.last(watcher, 'night')).toMatchObject({ cats: false });
    expect(rig.last(watcher, 'night')).not.toHaveProperty('pranks');
    rig.toMorning();
    for (const kind of ['ballot', 'verdict', 'pranks'] as const) expect(rig.all(watcher, kind)).toEqual([]);
    expect(rig.last(watcher, 'morning')).not.toHaveProperty('trial');
  });
});

describe('the vote', () => {
  it('is for the most named, and for nobody when two are level', () => {
    expect(mostSuspected([])).toBeNull();
    expect(mostSuspected([3, 3, 4])).toBe(3);
    expect(mostSuspected([3, 4])).toBeNull();
    expect(mostSuspected([NOBODY, NOBODY, 4])).toBe(NOBODY);
  });

  it('counts one ballot each, changed until time is up, and none before the morning', () => {
    const { rig, others } = night();
    const [a, b, c] = others as [number, number, number];
    rig.accuse(a, b);
    rig.toMorning();
    expect(rig.last(a, 'ballot')).toMatchObject({ suspects: [1, 2, 3, 4], cast: 0, mine: null });
    rig.accuse(a, b);
    rig.accuse(a, c);
    expect(rig.last(a, 'ballot')).toMatchObject({ cast: 1, mine: c, stands: [[a, c]] });
    expect(rig.last(b, 'ballot')).toMatchObject({ cast: 1, mine: null });
    rig.until(() => rig.last(1, 'verdict') !== undefined);
    expect(rig.last(1, 'verdict')!.counts).toEqual([[c, 1]]);
    rig.accuse(b, a);
    expect(rig.all(1, 'verdict')).toHaveLength(1);
  });

  it('comes before the one about the tool, which opens after the verdict', () => {
    const { rig } = night();
    rig.toMorning();
    const at = (rig as unknown as { person(id: number): object }).person(1);
    const stand = (): void => {
      Object.assign(at, { x: 50, y: 58, walking: false, fresh: false, stillSince: rig.room.now });
      rig.wait(STEP);
    };
    stand();
    expect(rig.last(1, 'votes')?.counts.every((n) => n === 0) ?? true).toBe(true);
    rig.until(() => rig.last(1, 'verdict') !== undefined);
    const { trial, voteEnds, next } = rig.last(1, 'clock')!;
    expect(voteEnds - trial!.shows).toBe(TEAM.tools.chooseMs);
    rig.until(() => rig.room.now >= trial!.shows);
    stand();
    expect(rig.last(1, 'votes')!.counts[1]).toBe(1);
    rig.until(() => rig.room.phase === 'night');
    expect(rig.room.now).toBeLessThanOrEqual(next);
  });

  it('keeps a floor that has nothing to ask waiting, after a vote like any other', () => {
    const rig = new Rig(4, 7);
    rig.start();
    // Somebody is sent out of the floor of three before the night: two are left, and nobody to suspect
    const small = [0, 1].find((f) => rig.crew(f).length === 3)!;
    const gone = rig.crew(small).find((id) => id !== 1)!;
    rig.toMorning();
    rig.do(1, { t: 'kick', id: gone });
    rig.until(() => rig.room.phase === 'night');
    rig.toMorning();
    const member = rig.crew(small)[0]!;
    const morning = rig.last(member, 'morning')!;
    expect(morning).not.toHaveProperty('trial');
    expect(morning.voteEnds - morning.now).toBe(TEAM.tools.chooseMs);
    const other = rig.last(rig.crew(1 - small)[0]!, 'morning')!;
    expect(other.trial).toBeDefined();
    expect(other.next).toBe(morning.next);
  });
});

describe('the verdict', () => {
  const table = [
    ['caught', true, 2, 'cat'], ['wrong', true, 2, 'other'], ['missed', true, 2, 'nobody'], ['missed', true, 2, 'tie'],
    ['lazy', true, 1, 'nobody'], ['lazy', true, 1, 'other'], ['caught', true, 0, 'cat'],
    ['noCatAccused', false, 0, 'other'], ['noCatRight', false, 0, 'nobody'], ['noCatUndecided', false, 0, 'tie'],
  ] as const;

  it('follows the table', () => {
    const who = { cat: 5, other: 6, nobody: NOBODY, tie: null } as const;
    for (const [kind, withCat, pranks, accused] of table) expect(verdictOn(withCat ? 5 : null, pranks, who[accused])).toBe(kind);
  });

  it('says so to the floor, with the meter and everybody’s numbers to match', () => {
    for (const [kind, withCat, pranks, accused] of table) {
      const { rig, cat, others } = night(4, { withCat, nights: 2 });
      const [a, b] = others as [number, number];
      if (pranks > 0) doPrank(rig, cat, 'light');
      if (pranks > 1) doPrank(rig, cat, 'cup');
      rig.toMorning();
      const before = rig.last(1, 'morning')!.floors[0]!.next;
      const votes: readonly (readonly [number, number])[] = {
        cat: [[a, cat], [b, cat]], other: [[a, b], [cat || others[2]!, b]], nobody: [[a, NOBODY], [b, NOBODY]], tie: [[a, NOBODY], [b, a]],
      }[accused] as never;
      for (const [from, who] of votes) rig.accuse(from, who);
      rig.until(() => rig.last(1, 'verdict') !== undefined);
      const verdict = rig.last(1, 'verdict')!;
      const name = `${kind} ${pranks} ${accused}`;
      expect(verdict.k, name).toBe(kind);
      expect(verdict.cat?.id ?? 0, name).toBe(cat);
      expect(verdict.accused?.id ?? 0, name).toBe(accused === 'cat' ? cat : accused === 'other' ? b : 0);
      const worth = { caught: pranks * CAT.share + CAT.bounty, wrong: -CAT.slander, noCatRight: CAT.right }[kind as string] ?? 0;
      expect(verdict.points, name).toBe(kind === 'caught' ? CAT.catchScore : 0);
      expect(verdict.worth, name).toBe(Math.min(worth, 100_000 - before));
      rig.wait(STEP);
      expect(rig.meter(), name).toBe(before + verdict.worth);
      // The last night brings nothing new to those who have found out
      rig.until(() => rig.room.phase === 'end', () => rig.stir());
      const numbers = (id: number) => rig.last(1, 'end')!.people.find((p) => p.id === id)!.numbers!;
      if (cat) expect([numbers(cat).paws, numbers(cat).caught], name).toEqual([Number(kind === 'wrong' || kind === 'missed'), Number(kind === 'caught')]);
      if (accused === 'other') expect(numbers(b).slandered, name).toBe(1);
      expect(numbers(a).detective, name).toBe(Number(accused === 'cat' || (!withCat && accused !== 'other')));
    }
  });

  it('puts out no lights, and brings nobody above a full meter', () => {
    const { rig, others, cat } = night(4, { nights: 2 });
    doPrank(rig, cat, 'light');
    doPrank(rig, cat, 'cup');
    rig.toMorning();
    const floor = (rig.room as unknown as { floors: { meter: number; settle(k: string): number }[] }).floors[0]!;
    floor.meter = 99_010;
    rig.accuse(others[0]!, others[1]!);
    rig.until(() => rig.last(1, 'verdict') !== undefined);
    expect(rig.last(1, 'verdict')).toMatchObject({ k: 'wrong', worth: -10 });
    expect(floor.meter).toBe(99_000);
  });

  it('comes after the last night too, before the roof', () => {
    const { rig, cat, others } = night(4, { nights: 2 });
    rig.toMorning();
    rig.until(() => rig.room.phase === 'night');
    rig.toMorning();
    expect(rig.room.phase).toBe('morning');
    const morning = rig.last(1, 'morning')!;
    expect(morning).toMatchObject({ last: true, offer: [], night: 2 });
    expect(morning.next).toBe(morning.trial!.shows);
    // Nothing comes back for a night that does not follow
    expect(morning.floors[0]!.next).toBe(morning.floors[0]!.meter);
    rig.until(() => rig.room.phase !== 'morning');
    expect(rig.room.phase).toBe('end');
    expect(rig.all(others[0]!, 'verdict')).toHaveLength(2);
    expect(cat).toBeGreaterThan(0);
  });

  it('is only read out to a floor that has fallen: no ballots, no numbers, and the roof when it was the last one', () => {
    const { rig, cat } = night();
    doPrank(rig, cat, 'light');
    const floors = (rig.room as unknown as { floors: { debt: number }[] }).floors;
    floors[0]!.debt = 5000;
    rig.wait(2 * STEP);
    expect(rig.room.phase).toBe('morning');
    expect(rig.last(1, 'verdict')).toMatchObject({ k: 'lazy', accused: null, cat: { id: cat }, worth: 0 });
    expect(rig.last(1, 'ballot')).toBeUndefined();
    rig.accuse(1, 2);
    expect(rig.last(1, 'ballot')).toBeUndefined();
    rig.until(() => rig.room.phase !== 'morning');
    expect(rig.room.phase).toBe('end');
    const end = rig.last(1, 'end')!;
    expect(end.people.every((p) => p.numbers!.paws + p.numbers!.caught + p.numbers!.detective + p.numbers!.slandered === 0)).toBe(true);
  });
});

describe('the cat that lives in the office', () => {
  /** A night without a hidden cat in which the office's own one has something in mind. */
  function strayNight(k: 'cup' | 'fur') {
    for (let seed = 1; seed < 400; seed++) {
      const rig = new Rig(seed, 4);
      rig.start(2);
      const { idea } = (rig.room as unknown as { floors: { cats: { idea: { k: string; from: number } | null } }[] }).floors[0]!.cats;
      if (idea?.k === k) return { rig, from: rig.last(1, 'night')!.starts + idea.from };
    }
    throw new Error('No such night');
  }
  const stay = (rig: Rig): void => rig.stir();

  it('has an idea in half of the nights without another, in their middle, and never about the lamp', () => {
    const ideas = Array.from({ length: 4000 }, (_, seed) => pickStray(seed, 1, 0, 'keys', 120_000));
    const had = ideas.filter((i) => i !== null);
    expect(had.length / ideas.length).toBeCloseTo(CAT.stray.chance, 1);
    expect(new Set(had.map((i) => i.k))).toEqual(new Set(['cup', 'fur']));
    expect(Math.min(...had.map((i) => i.from))).toBeGreaterThanOrEqual(CAT.stray.from * 120_000);
    expect(Math.max(...had.map((i) => i.from))).toBeLessThanOrEqual(CAT.stray.to * 120_000);
    // Not the same dice as those for the cat: having none must say nothing about this
    const nights = Array.from({ length: 4000 }, (_, seed) => [pickCat([1, 2, 3, 4].map((id) => ({ id, shy: false, wasCat: false })), seed, 1, 0, 'keys'), ideas[seed]] as const).filter(([cat]) => cat === null);
    expect(nights.filter(([, idea]) => idea).length / nights.length).toBeCloseTo(CAT.stray.chance, 1);
  });

  it('is up to nothing on a night with a cat', () => {
    for (let i = 0; i < 5; i++) {
      const { rig } = night();
      expect((rig.room as unknown as { floors: { cats: { idea: unknown } }[] }).floors[0]!.cats.idea).toBeNull();
    }
  });

  /** Everything a floor hears from the moment somebody stops at a spot until the trace has shown, without the times and places of people. */
  function heard(rig: Rig, id: number, from: number) {
    const start = rig.inbox.get(id)!.slice(from);
    return start.map((m) => (m.t !== 's' ? m.t : [Object.keys(m), (m.ev ?? []).map((e) => (e.e === 'trace' ? [e, m.now] : e.e)), m.b?.map((b) => b.meter - LEVEL)]));
  }

  it('leaves the same trace as a player: same message, same delay after somebody has stood there, same step of the meter', () => {
    const { rig, from } = strayNight('cup');
    rig.until(() => rig.room.now >= from, () => stay(rig));
    const at = rig.inbox.get(2)!.length;
    expect(rig.traces(2)).toEqual([]);
    rig.walk(3, spot('cup'));
    const stopped = rig.room.now;
    rig.until(() => rig.traces(2).length > 0);
    const took = rig.room.now - stopped;

    const other = night();
    const { rig: with_, cat, others } = other;
    with_.until(() => with_.room.now - with_.last(1, 'night')!.starts >= from - rig.last(1, 'night')!.starts, () => stay(with_));
    const start = with_.inbox.get(others[0]!)!.length;
    with_.walk(cat, spot('cup'));
    const halted = with_.room.now;
    with_.wait(CAT.holdMs.cup - (with_.room.now - halted));
    with_.prank(cat, 'cup');
    with_.until(() => with_.traces(others[0]!).length > 0);
    // Standing still is counted from the last step, so both may be off by the last one
    expect(Math.abs(took - (with_.room.now - halted))).toBeLessThanOrEqual(2 * STEP);

    const [a, b] = [heard(rig, 2, at), heard(with_, others[0]!, start)];
    const last = (all: typeof a) => {
      const [keys, ev, meters] = all.at(-1) as [string[], unknown[], number[]];
      const [trace, when] = ev.find((e) => Array.isArray(e)) as [{ trace: { k: string; station: null; until: number } }, number];
      return { keys: keys.filter((k) => k !== 'p'), trace: { ...trace, trace: { ...trace.trace, until: trace.trace.until - when } }, meters };
    };
    expect(last(a)).toEqual(last(b));
    expect(last(a).meters).toEqual([-CAT.share]);
    // Nobody is told anything on the side
    for (const id of [1, 2, 3, 4]) for (const kind of ['pranks', 'verdict'] as const) expect(rig.all(id, kind)).toEqual([]);
    expect(JSON.stringify(rig.inbox.get(2))).not.toMatch(/stray|resident|idea/);
  });

  it('waits until somebody has just stood there for as long as it takes, and lets it be when nobody does', () => {
    const { rig, from } = strayNight('fur');
    // Everybody stands in the middle of the room, all night
    rig.toMorning();
    expect(rig.room.now).toBeGreaterThan(from);
    expect(rig.traces(1)).toEqual([]);
    expect(rig.last(1, 'morning')!.trial).toBeDefined();
  });

  it('does not take whoever has been standing there for longer than a cat would have needed', () => {
    const { rig, from } = strayNight('cup');
    rig.walk(3, spot('cup'));
    rig.until(() => rig.room.now >= from + CAT.stray.picky - 1000, () => stay(rig));
    expect(rig.traces(2)).toEqual([]);
  });

  it('never picks a guest: they could not have done it, and everybody knows', () => {
    for (let seed = 1, tried = 0; tried < 3; seed++) {
      const rig = new Rig(seed, 8);
      rig.start(2);
      const floors = (rig.room as unknown as { floors: { cats: { idea: { k: string; from: number } | null } | null }[] }).floors;
      const f = floors.findIndex((x) => x.cats?.idea?.k === 'cup');
      if (f < 0) continue;
      tried += 1;
      const [guest] = rig.crew(1 - f) as [number];
      const [host] = rig.crew(f) as [number];
      rig.walk(guest, OFFICE_ELEVATOR);
      rig.do(guest, { t: 'ride', to: f });
      rig.until(() => rig.room.now - rig.last(1, 'night')!.starts >= floors[f]!.cats!.idea!.from, () => stay(rig));
      rig.walk(guest, spot('cup'));
      rig.wait(CAT.holdMs.cup + CAT.delayMs + 1000);
      expect(rig.traces(host)).toEqual([]);
    }
  });

  it('is owned up to in the morning, and what it took comes back whatever was voted', () => {
    for (const vote of ['none', 'nobody', 'somebody'] as const) {
      const { rig, from } = strayNight('cup');
      rig.until(() => rig.room.now >= from, () => stay(rig));
      rig.walk(3, spot('cup'));
      rig.toMorning();
      const { next } = rig.last(1, 'morning')!.floors[0]!;
      if (vote !== 'none') for (const id of [1, 2]) rig.accuse(id, vote === 'nobody' ? NOBODY : 3);
      rig.until(() => rig.last(1, 'verdict') !== undefined);
      expect(rig.last(1, 'verdict')).toMatchObject({ resident: 'cup', cat: null, worth: CAT.share + (vote === 'nobody' ? CAT.right : 0), points: 0 });
      rig.wait(STEP);
      expect(rig.meter()).toBe(next + rig.last(1, 'verdict')!.worth);
    }
  });

  it('never puts out the lights', () => {
    const { rig, from } = strayNight('cup');
    rig.until(() => rig.room.now >= from, () => stay(rig));
    const floor = (rig.room as unknown as { floors: { debt: number; alive: boolean; game: { tick: () => unknown[] } }[] }).floors[0]!;
    // No alarm may be the last straw either
    floor.game.tick = () => [];
    floor.debt = LEVEL - 99_000 - CAT.share + 1;
    rig.walk(3, spot('cup'));
    rig.wait(CAT.holdMs.cup + CAT.delayMs + 1000);
    expect(floor.alive).toBe(true);
    expect(rig.traces(2)).toEqual([]);
  });

  it('is where a player could have been, in whole evenings of bots, and often enough to make a doubt', () => {
    let nights = 0;
    let strays = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const party = new Party(seed, 9, 0, PEOPLE.usual);
      type Inner = { floors: { index: number; cats: { cat: object | null; strayed: string | null } | null }[]; people: Map<number, { home: number; at: number; here: boolean }> };
      const { room } = party.host as unknown as { room: Inner };
      party.bots[0]!.start(3);
      let before = '';
      party.until(() => party.host.phase === 'end', () => {
        const { phase } = party.host;
        if (before === 'night' && phase !== 'night') return void (before = phase);
        before = phase;
        for (const f of phase === 'night' ? room.floors : []) if (f.cats && !f.cats.cat && !('counted' in f.cats)) {
          Object.assign(f.cats, { counted: true });
          nights += 1;
        }
      });
      strays += party.bots.filter((b, i, all) => all.findIndex((c) => c.me?.home === b.me?.home) === i).flatMap((b) => b.verdicts).filter((v) => v.cat === null && v.resident).length;
    }
    expect(nights).toBeGreaterThan(30);
    // The chance, less the nights on which nobody stood in the right place
    expect(strays / nights).toBeGreaterThan(0.25);
    expect(strays / nights).toBeLessThan(0.65);
  });
});

describe('people come and go', () => {
  it('the cat loses the connection: its trace still comes, it stays a suspect, and can be caught', () => {
    const { rig, cat, others } = night();
    doPrank(rig, cat, 'light');
    rig.room.drop(cat);
    rig.wait(CAT.delayMs);
    expect(rig.traces(others[0]!)).toEqual(['light']);
    rig.toMorning();
    expect(rig.last(others[0]!, 'ballot')!.suspects).toContain(cat);
    for (const id of others) rig.accuse(id, cat);
    rig.until(() => rig.last(others[0]!, 'verdict') !== undefined);
    expect(rig.last(others[0]!, 'verdict')!.k).toBe('caught');
  });

  it('whoever comes back is told again what they knew, and nothing else', () => {
    const { rig, cat, others } = night();
    doPrank(rig, cat, 'light');
    for (const id of [cat, others[0]!]) {
      rig.room.drop(id);
      rig.inbox.set(id, []);
      expect(rig.join(false, rig.keys.get(id)!)).toBe(id);
    }
    expect(rig.last(cat, 'night')).toMatchObject({ cats: true, pranks: ['light'] });
    expect(rig.last(others[0]!, 'night')).toMatchObject({ cats: true });
    expect(rig.last(others[0]!, 'night')).not.toHaveProperty('pranks');
    rig.wait(STEP);
    doPrank(rig, cat, 'cup');
    expect(rig.last(cat, 'pranks')!.done).toEqual(['light', 'cup']);

    rig.toMorning();
    rig.accuse(cat, others[0]!);
    rig.room.drop(cat);
    rig.join(false, rig.keys.get(cat)!);
    expect(rig.last(cat, 'morning')).toHaveProperty('trial');
    expect(rig.last(cat, 'ballot')!.mine).toBe(others[0]);
    rig.until(() => rig.last(cat, 'verdict') !== undefined);
    rig.room.drop(cat);
    rig.inbox.set(cat, []);
    rig.join(false, rig.keys.get(cat)!);
    expect(rig.all(cat, 'verdict')).toHaveLength(1);
  });

  it('the cat is sent out: its floor hears who it was, and is asked nothing', () => {
    const rig = (() => {
      for (let seed = 1; ; seed++) {
        const r = new Rig(seed, 4);
        r.start();
        if (r.cats[0]! > 1) return r;
      }
    })();
    const [cat] = rig.cats as [number];
    doPrank(rig, cat, 'light');
    rig.do(1, { t: 'kick', id: cat });
    rig.wait(CAT.delayMs);
    expect(rig.traces(1)).toEqual(['light']);
    rig.toMorning();
    expect(rig.last(1, 'ballot')).toBeUndefined();
    expect(rig.last(1, 'verdict')).toMatchObject({ k: 'lazy', cat: { id: cat, name: `Kişi ${cat}` }, worth: 0 });
    rig.until(() => rig.room.phase === 'night');
  });

  it('a suspect is sent out in the middle of the vote: their ballots are free again', () => {
    const { rig } = night(4, { withCat: false });
    rig.toMorning();
    rig.accuse(1, 2);
    rig.accuse(3, 2);
    rig.do(1, { t: 'kick', id: 2 });
    expect(rig.last(1, 'ballot')).toEqual({ t: 'ballot', suspects: [1, 3, 4], stands: [], cast: 0, mine: null });
    rig.until(() => rig.last(1, 'verdict') !== undefined);
    expect(rig.last(1, 'verdict')!.k).toBe('noCatUndecided');
  });

  it('a floor that shrinks below three because people were sent out hears the answer without the question', () => {
    const { rig } = night(3, { withCat: false });
    rig.do(1, { t: 'kick', id: 2 });
    rig.toMorning();
    expect(rig.last(1, 'ballot')).toBeUndefined();
    expect(rig.last(1, 'verdict')!.k).toBe('noCatUndecided');
    // Those who only lost the connection still count
    const other = night(3, { withCat: false }).rig;
    other.room.drop(2);
    other.toMorning();
    expect(other.last(1, 'ballot')!.suspects).toEqual([1, 2, 3]);
  });

  it('the cat wants to watch from now on: it does so from the next round', () => {
    const { rig, cat } = night();
    rig.do(cat, { t: 'role', watch: true });
    doPrank(rig, cat, 'light');
    expect(rig.last(cat, 'pranks')!.done).toEqual(['light']);
    rig.toMorning();
    expect(rig.last(1, 'ballot')!.suspects).toContain(cat);
  });

  it('nobody is left when the night ends, or nobody has done anything', () => {
    const { rig } = night();
    rig.until(() => rig.room.phase !== 'night' && rig.room.phase !== 'morning' && !(rig.room.phase === 'draw'));
    // Everybody has nodded off: straight to the roof
    expect(rig.room.phase).toBe('end');
  });
});

describe('what the others can find out', () => {
  it('is nothing in the three seconds after a prank: message for message the same as without one', () => {
    const [done, notDone] = [true, false].map((pranks) => {
      const { rig, cat, others } = night();
      rig.walk(cat, spot('light'));
      rig.wait(CAT.holdMs.light);
      const from = rig.inbox.get(others[0]!)!.length;
      if (pranks) rig.prank(cat, 'light');
      rig.wait(CAT.delayMs - STEP);
      return others.map((id) => JSON.stringify(rig.inbox.get(id)!.slice(from)));
    });
    expect(done).toEqual(notDone);
  });

  it('is only who stood where: before the verdict no message to them names the cat or differs from one to the other', () => {
    const { rig, cat, others } = night();
    doPrank(rig, cat, 'light');
    doPrank(rig, cat, 'cup');
    const watcher = rig.join(true);
    rig.toMorning();
    rig.accuse(cat, others[0]!);
    rig.wait(TEAM.vote.stillMs);
    for (const id of [...others, watcher]) {
      const heard = rig.inbox.get(id)!;
      for (const m of heard) {
        expect(m).not.toHaveProperty('pranks');
        expect(['pranks', 'verdict']).not.toContain(m.t);
        // A trace says what and where, never who
        if (m.t === 's') for (const e of m.ev ?? []) if (e.e === 'trace') expect(Object.keys(e.trace).sort()).toEqual(['k', 'station', 'until']);
      }
    }
    // Everybody but the cat gets the same words in the same order
    const nights = others.map((id) => JSON.stringify(rig.all(id, 'night')));
    expect(new Set(nights).size).toBe(1);
    const mornings = others.map((id) => JSON.stringify([...rig.all(id, 'morning'), ...rig.all(id, 'ballot')]));
    expect(new Set(mornings).size).toBe(1);
    // Who stands with whom is there for everybody to see, the same on every screen
    expect(rig.last(others[1]!, 'ballot')).toEqual({ t: 'ballot', suspects: [1, 2, 3, 4], stands: [[cat, others[0]]], cast: 1, mine: null });
  });

  it('is nothing at all on the other floors, before and after', () => {
    const rig = new Rig(2, 8);
    rig.start();
    const watcher = rig.join(true);
    rig.toMorning();
    rig.until(() => rig.room.phase === 'night');
    for (const id of rig.crew(0)) for (const v of rig.all(id, 'verdict')) if (v.cat) expect(rig.crew(0)).toContain(v.cat.id);
    expect(rig.all(watcher, 'verdict')).toEqual([]);
  });
});

describe('whole evenings with hidden cats', () => {
  it('are the same again with the same seed', () => {
    const evening = (): string => {
      const party = new Party(21, 9, 1);
      const heard: string[] = [];
      for (const t of party.transports) {
        const { onMessage } = t;
        t.onMessage = (m) => {
          heard.push(JSON.stringify(m));
          onMessage(m);
        };
      }
      party.play(3);
      return heard.join('\n');
    };
    const once = evening();
    expect(evening()).toBe(once);
    expect(once).toContain('"t":"verdict"');
  });

  it('are neither all won by the cats nor all lost', () => {
    const sum = { paws: 0, caught: 0, detective: 0, slandered: 0, loots: 0, grabs: 0, shamed: 0, brought: 0, bumps: 0 };
    let nights = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const party = new Party(seed + 50, 12, 0, PEOPLE.usual);
      party.play(3);
      for (const { numbers } of party.bots[0]!.end!.people) for (const key of Object.keys(sum) as (keyof typeof sum)[]) sum[key] += numbers![key];
      nights += 9;
    }
    expect((sum.paws + sum.caught) / nights).toBeGreaterThan(0.55);
    expect((sum.paws + sum.caught) / nights).toBeLessThan(0.9);
    expect(sum.paws).toBeGreaterThan(sum.caught * 0.4);
    expect(sum.caught).toBeGreaterThan(sum.paws * 0.4);
    expect(sum.slandered).toBeGreaterThan(0);
    expect(sum.detective).toBeGreaterThan(nights);
  });
});

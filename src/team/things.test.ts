import { describe, expect, it } from 'vitest';
import { CONFIG, stationOf, type Action, type Point } from '../engine';
import { OFFICE } from '../settings/office';
import { BASEMENT_ROOM, OFFICE_ELEVATOR } from './building';
import { NOBODY } from './cat';
import { TEAM } from './config';
import { Goods } from './goods';
import { needAt } from './jobs';
import { offerTools } from './night';
import { decodeClient, DOT, handsOf, PROTOCOL, type AlarmInfo, type ClientMessage, type Dot, type RoomEvent, type ServerMessage } from './protocol';
import type { Person } from './person';
import { LOBBY_OBJECTS } from './lobby-objects';
import { Room } from './room';
import { PEOPLE } from './bot';
import { Party } from './testing';
import { chairPace, CLOCK_HOOK, LOOT, LOOT_SPOTS, NEEDS, OFFER_SPOTS, paceWith, roll, SHELVES, STANDING, SUPPLIES, THINGS, TOOL_SPOTS, TOOLS, type Loot, type Thing, type Tool } from './things';
import { COUNT_MS, calling } from './testing';

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;
const { stepMs: STEP } = TEAM;
const FREE: Point = { x: 50, y: 50 };

interface FloorInside { score: number; alive: boolean; goods: Goods; needs: Map<number, string>; game: { incidents: { id: number; station: string; answer: Action; duration: number; remaining: number }[]; _meter: number } | null; debt: number; streak: number; currentMeter: number }

/** People who do nothing but what a test tells them, on floors where nothing costs anything unless it is asked for. */
class Rig {
  readonly room: Room;
  readonly inbox = new Map<number, ServerMessage[]>();
  readonly dots = new Map<number, Dot>();
  calm = true;
  constructor(seed: number, players: number, owls = 0, { cats = false, loot = true } = {}) {
    this.room = new Room(seed);
    Object.assign(this.room, { cats });
    for (let i = 0; i < players + owls; i++) this.room.join({ t: 'hello', v: PROTOCOL, name: `Kişi ${i + 1}`, look: 'blue', watch: i >= players, key: null }, `secret-${i}`);
    this.collect();
    if (!loot) this.do(1, { t: 'loot', on: false });
  }
  get floors(): readonly FloorInside[] {
    return (this.room as unknown as { floors: FloorInside[] }).floors;
  }
  person(id: number): Person {
    return (this.room as unknown as { people: Map<number, Person> }).people.get(id)!;
  }
  do(id: number, message: ClientMessage): void {
    this.room.handle(id, message);
    this.collect();
  }
  wait(ms: number): void {
    for (let i = 0; i < ms; i += STEP) {
      if (this.calm) for (const { game } of this.floors) if (game) game._meter = 100_000;
      Object.assign(this.room, { lastInput: this.room.now });
      this.room.advance(STEP);
      this.collect();
    }
  }
  until(done: () => boolean, seconds = 900): void {
    for (let ms = 0; !done(); ms += STEP) {
      if (ms > seconds * 1000) throw new Error(`Waited in vain, in ${this.room.phase}`);
      this.wait(STEP);
    }
  }
  start(nights = 3): void {
    for (const m of calling(nights)) this.do(1, m);
    this.wait(COUNT_MS);
    this.until(() => this.room.phase === 'night');
  }
  /** Puts somebody there as if they had just walked up and stopped. */
  put(id: number, at: Point): void {
    Object.assign(this.person(id), { x: at.x, y: at.y, walking: false, fresh: false, stillSince: this.room.now, movedAt: this.room.now, allowance: 0 });
  }
  /** Presses somebody: goes to them, and means it. */
  meet(id: number, other: number, at: Point): void {
    this.do(id, { t: 'meet', id: other });
    this.put(id, at);
  }
  hands(id: number): string | null {
    return handsOf(this.dots.get(id)?.[4] ?? 0);
  }
  all<T extends ServerMessage['t']>(id: number, t: T): Of<T>[] {
    return (this.inbox.get(id) ?? []).filter((m): m is Of<T> => m.t === t);
  }
  last<T extends ServerMessage['t']>(id: number, t: T): Of<T> | undefined {
    return this.all(id, t).at(-1);
  }
  events<E extends RoomEvent['e']>(id: number, e: E): Extract<RoomEvent, { e: E }>[] {
    return this.all(id, 's').flatMap((m) => m.ev ?? []).filter((x): x is Extract<RoomEvent, { e: E }> => x.e === e);
  }
  alarms(floor: number): FloorInside['game'] extends null ? never : NonNullable<FloorInside['game']>['incidents'] {
    return this.floors[floor]!.game?.incidents ?? [];
  }
  crew(floor: number): number[] {
    return this.last(1, 'people')!.people.filter((p) => p.home === floor).map((p) => p.id);
  }
  /** An open alarm of this floor that asks for this: a thing, or nothing. */
  ring(floor: number, wants: 'thing' | 'nothing'): { id: number; station: string; needs: string | null; answer: Action } {
    const found = (): NonNullable<FloorInside['game']>['incidents'][number] | undefined => this.alarms(floor).find((i) => this.floors[floor]!.needs.has(i.id) === (wants === 'thing') && !this.isChain(i.id, floor));
    this.until(() => found() !== undefined);
    const i = found()!;
    // It has all the time a test needs
    Object.assign(i, { duration: 600, remaining: 600 });
    return { id: i.id, station: i.station, needs: this.floors[floor]!.needs.get(i.id) ?? null, answer: i.answer };
  }
  private isChain(id: number, floor: number): boolean {
    return (this.alarms(floor).find((i) => i.id === id) as unknown as { chain: boolean }).chain;
  }
  visit(guest: number, floor: number): void {
    this.put(guest, OFFICE_ELEVATOR);
    this.do(guest, { t: 'ride', to: floor });
    this.wait(TEAM.ride.ms + 2 * STEP);
  }
  toMorning(): void {
    this.until(() => this.room.phase === 'morning');
  }
  private collect(): void {
    for (const { to, message } of this.room.takeOutbox()) {
      const copy = JSON.parse(JSON.stringify(message)) as ServerMessage;
      for (const id of to) this.inbox.set(id, [...(this.inbox.get(id) ?? []), copy]);
      if (message.t === 's') for (const dot of message.p ?? []) this.dots.set(dot[0], dot);
    }
  }
}
const front = (station: string): Point => stationOf(OFFICE, station).front;
/** The second night of somebody's round: there things have to be fetched. */
function second(rig: Rig): Rig {
  rig.start();
  rig.until(() => rig.last(1, 'night')!.night === 2 && rig.room.phase === 'night');
  return rig;
}

describe('the plan of a floor', () => {
  it('has every spot where nobody stands for anything else', () => {
    const spots: [string, Point, number][] = [
      ...SUPPLIES.map((s): [string, Point, number] => [s, SHELVES[s], TEAM.things.reach]), ...LOOT.map((l): [string, Point, number] => [l, LOOT_SPOTS[l], TEAM.guest.reach]),
      ...TOOLS.map((t): [string, Point, number] => [t, TOOL_SPOTS[t], TEAM.things.reach]), ['hook', CLOCK_HOOK, TEAM.things.reach],
    ];
    // The coffee machine serves whoever stands within ten of it, and two more for the network
    const machine = CONFIG.energy.restReach + TEAM.walk.slack;
    for (const [name, at] of spots) expect(Math.hypot(at.x - OFFICE.room.rest.front.x, at.y - OFFICE.room.rest.front.y), name).toBeGreaterThan(machine);
    const { floor, stations } = OFFICE.room;
    for (const [name, at, reach] of spots) {
      expect(at.x >= floor.x && at.x <= floor.x + floor.w && at.y >= floor.y && at.y <= floor.y + floor.h, name).toBe(true);
      for (const s of stations) expect(Math.hypot(at.x - s.front.x, at.y - s.front.y), `${name} and ${s.id}`).toBeGreaterThan(reach + 3);
      for (const [other, there, far] of spots) if (other !== name) expect(Math.hypot(at.x - there.x, at.y - there.y), `${name} and ${other}`).toBeGreaterThan(Math.max(reach, far));
    }
    // What a station needs is never next to it
    for (const s of stations) expect(Math.hypot(SHELVES[NEEDS[s.id] as 'spare'].x - s.front.x, SHELVES[NEEDS[s.id] as 'spare'].y - s.front.y)).toBeGreaterThan(45);
  });
});

describe('what has to be fetched', () => {
  const share = (night: number, people: number, over: number): number => {
    let needy = 0;
    for (let i = 0; i < 2000; i++) if (needAt({ seed: 9, night, people, share: over, station: 'odeme', moment: i / 3 })) needy += 1;
    return needy / 2000;
  };
  it('is nothing as the first night begins, and about two in five later on, less for a small crew', () => {
    expect(share(1, 4, 0)).toBe(0);
    expect(share(1, 4, 1)).toBeCloseTo(0.2, 1);
    expect(share(3, 4, 1)).toBeCloseTo(0.42, 1);
    expect(share(3, 3, 1)).toBeLessThan(share(3, 4, 1) * 0.75);
  });
  it('is different every night: over ten of them no two have the same order', () => {
    const order = (seed: number, night: number): string => Array.from({ length: 40 }, (_, i) => (needAt({ seed, night, people: 4, share: 0.5, station: OFFICE.room.stations[i % 6]!.id, moment: i * 2.5 }) ? 'x' : '.')).join('');
    const nights = Array.from({ length: 10 }, (_, i) => order(100 + Math.floor(i / 5), 1 + (i % 5)));
    expect(new Set(nights).size).toBe(10);
  });

  it('is told with the alarm, and fixes nothing with empty hands, nor with the wrong thing', () => {
    const rig = second(new Rig(5, 4));
    const { id, station, needs, answer } = rig.ring(0, 'thing');
    const told = [...rig.events(1, 'open')].map((e) => e.alarm).find((a) => a.id === id && a.station === station);
    expect(told!.needs).toBe(needs);
    expect(needs).toBe(NEEDS[station]);
    rig.put(1, front(station));
    rig.do(1, { t: 'act', id, a: answer });
    expect(rig.last(1, 'answer')).toEqual({ t: 'answer', id, r: 'needs' });
    const wrong = SUPPLIES.find((s) => s !== needs)!;
    Object.assign(rig.person(1), { hands: wrong });
    rig.do(1, { t: 'act', id, a: answer });
    expect(rig.last(1, 'answer')!.r).toBe('needs');
    expect(rig.alarms(0).some((i) => i.id === id)).toBe(true);
  });

  it('is taken by standing at its shelf, slows whoever carries it, and goes into the station by itself', () => {
    const rig = second(new Rig(5, 4));
    const { id, station, needs, answer } = rig.ring(0, 'thing');
    rig.put(1, SHELVES[needs as 'spare']);
    rig.wait(TEAM.things.takeMs - STEP);
    expect(rig.person(1).hands).toBeNull();
    rig.wait(3 * STEP);
    expect(rig.hands(1)).toBe(needs);
    // As far as legs with a load carry somebody, whatever their client says
    const pace = (hands: string | null): number => {
      Object.assign(rig.person(2), { hands, energy: 1, allowance: 0 });
      rig.put(2, { x: 25, y: 56 });
      for (let i = 0; i < 6; i++) {
        rig.wait(STEP);
        rig.do(2, { t: 'move', x: 75, y: 56, w: true });
      }
      return rig.person(2).x - 25;
    };
    const free = pace(null);
    expect(pace('spare') / free).toBeCloseTo(TEAM.things.pace.usual, 1);
    // The wrong thing stays where it is
    Object.assign(rig.person(3), { hands: SUPPLIES.find((x) => x !== needs)! });
    rig.put(3, front(station));
    rig.wait(500);
    expect(rig.events(4, 'fit')).toEqual([]);
    // Running past is not arriving
    Object.assign(rig.person(1), { ...front(station), walking: true, movedAt: rig.room.now });
    rig.wait(STEP);
    expect(rig.person(1).hands).toBe(needs);
    rig.put(1, front(station));
    rig.wait(STEP);
    expect(rig.events(4, 'fit')).toEqual([{ e: 'fit', id, station, thing: needs, by: 1 }]);
    expect(rig.person(1).hands).toBeNull();
    // From here on an alarm like any other, for anybody
    rig.put(2, front(station));
    rig.do(2, { t: 'act', id, a: answer });
    expect(rig.last(2, 'answer')!.r).toBe('right');
  });

  it('changes hands when its holder was sent to somebody, or somebody with empty hands to its holder', () => {
    for (const byHolder of [true, false]) {
      const rig = second(new Rig(5, 4));
      Object.assign(rig.person(1), { hands: 'spare' });
      rig.put(byHolder ? 2 : 1, FREE);
      rig.wait(1_000);
      rig.meet(byHolder ? 1 : 2, byHolder ? 2 : 1, { x: 54, y: 50 });
      rig.wait(TEAM.things.passMs + 2 * STEP);
      expect([rig.hands(1), rig.hands(2)]).toEqual([null, 'spare']);
      expect(rig.events(3, 'pass')).toEqual([{ e: 'pass', by: 1, to: 2, thing: 'spare' }]);
      // And stays there
      rig.wait(3_000);
      expect(rig.hands(2)).toBe('spare');
    }
  });
  it('never by accident: not in passing, not next to each other, not at the same station, not once they mean something else', () => {
    const rig = second(new Rig(5, 4));
    const { station } = rig.ring(0, 'nothing');
    Object.assign(rig.person(1), { hands: 'spare' });
    rig.put(1, FREE);
    rig.put(2, { x: 53, y: 50 });
    rig.wait(5_000);
    // Brushes past the other two, who stand about
    for (let x = 30; x < 70; x += 4) {
      Object.assign(rig.person(1), { x, y: 51, walking: true, movedAt: rig.room.now });
      rig.wait(STEP);
    }
    for (const id of [1, 2, 3]) rig.put(id, { x: front(station).x + id, y: front(station).y });
    rig.wait(5_000);
    // Was sent there, and then somewhere else
    rig.meet(1, 2, { x: 70, y: 57 });
    rig.do(1, { t: 'meet', id: 0 });
    rig.put(2, { x: 72, y: 57 });
    rig.wait(2_000);
    expect(rig.events(4, 'pass')).toEqual([]);
    expect(rig.hands(1)).toBe('spare');
  });

  it('gives whoever takes it over a swing, so that a chain of hands is faster than one runner', () => {
    const { relay } = TEAM.things;
    expect(paceWith('spare', 0)).toBe(relay.pace);
    expect(paceWith('spare', relay.ms)).toBe(TEAM.things.pace.usual);
    expect(paceWith('spare')).toBe(TEAM.things.pace.usual);
    const far = (gotFrom: number | null): number => {
      const rig = second(new Rig(5, 4));
      Object.assign(rig.person(1), { x: 25, y: 56, hands: 'spare', gotFrom, handsSince: rig.room.now, energy: 1, allowance: 0 });
      for (let i = 0; i < 6; i++) {
        rig.wait(STEP);
        rig.do(1, { t: 'move', x: 78, y: 56, w: true });
      }
      return rig.person(1).x - 25;
    };
    expect(far(2)).toBeGreaterThan(1.4 * far(null));
  });

  it('is put down where one stands, and lies there for whoever comes: a part, a tool, the chair, and a cup until it is cold', () => {
    for (const thing of ['spare', 'coffee', 'thermos', 'chair'] as const) {
      const rig = second(new Rig(5, 4));
      const goods = rig.floors[0]!.goods;
      if (thing === 'thermos' || thing === 'chair') {
        goods.keep(thing);
        rig.put(1, TOOL_SPOTS[thing]);
        rig.wait(TEAM.tools.useMs + 2 * STEP);
      } else Object.assign(rig.person(1), { hands: thing });
      const has = (id: number): boolean => (thing === 'chair' ? rig.person(id).rides : rig.person(id).hands === thing);
      expect(has(1), thing).toBe(true);
      rig.put(1, { x: 50, y: 46 });
      rig.do(1, { t: 'put' });
      rig.wait(2_000);
      // Whoever has just let go of it does not pick it up again by standing there
      expect(has(1), thing).toBe(false);
      const lies = () => rig.all(3, 's').flatMap((m) => (m.g ? [m.g] : [])).at(-1)!.loose;
      expect(lies()).toMatchObject([{ thing, x: 50, y: 46 }]);
      Object.assign(rig.person(2), { energy: 1 });
      rig.put(2, { x: 51, y: 46 });
      rig.wait(TEAM.things.takeMs + 2 * STEP);
      expect(has(2), thing).toBe(true);
      expect(lies()).toEqual([]);
      if (thing !== 'coffee') continue;
      rig.do(2, { t: 'put' });
      rig.wait(500);
      // Somebody tired drinks it on the spot
      Object.assign(rig.person(3), { energy: 0.3 });
      rig.put(3, { x: 50, y: 46 });
      rig.wait(TEAM.things.takeMs + 2 * STEP);
      expect(rig.person(3)).toMatchObject({ hands: null });
      expect(rig.person(3).energy).toBeGreaterThan(0.9);
      Object.assign(rig.person(2), { hands: 'coffee' });
      rig.do(2, { t: 'put' });
      rig.wait(TEAM.things.warmMs + STEP);
      expect(lies()).toEqual([]);
    }
  });
  it('is not put down when it is somebody else’s: whoever has taken it has to get away with it', () => {
    const rig = second(new Rig(5, 8));
    const [guest] = rig.crew(1) as [number];
    rig.visit(guest, 0);
    rig.put(guest, LOOT_SPOTS.flower);
    rig.wait(TEAM.guest.lootMs + 2 * STEP);
    expect(rig.hands(guest)).toBe('flower');
    rig.do(guest, { t: 'put' });
    rig.wait(500);
    expect(rig.hands(guest)).toBe('flower');
  });

  it('falls where somebody leaves the floor, and lies there for the next one', () => {
    const rig = second(new Rig(5, 8));
    const [a, b] = rig.crew(0) as [number, number];
    Object.assign(rig.person(a), { hands: 'toner' });
    rig.put(a, OFFICE_ELEVATOR);
    rig.do(a, { t: 'ride', to: 1 });
    rig.wait(2 * STEP);
    expect(rig.last(b, 's')!.g?.loose ?? rig.all(b, 's').flatMap((m) => (m.g ? [m.g] : [])).at(-1)!.loose).toMatchObject([{ thing: 'toner', x: 50, y: 33 }]);
    rig.put(b, OFFICE_ELEVATOR);
    rig.wait(1000);
    expect(rig.hands(b)).toBe('toner');
  });

  it('can wait longer while somebody props the station up, but not for ever', () => {
    const left = (propped: boolean): number => {
      const rig = second(new Rig(5, 4));
      const { id, station } = rig.ring(0, 'thing');
      const incident = rig.alarms(0).find((i) => i.id === id)!;
      Object.assign(incident, { duration: 20, remaining: 20 });
      for (const n of [1, 2, 3, 4]) rig.put(n, FREE);
      if (propped) rig.put(1, front(station));
      let seconds = 0;
      while (rig.alarms(0).some((i) => i.id === id)) {
        rig.wait(STEP);
        seconds += STEP / 1000;
      }
      if (propped) expect(rig.events(2, 'ease').filter((e) => e.id === id).map((e) => e.held).slice(0, 1)).toEqual([true]);
      return seconds;
    };
    expect(left(false)).toBeCloseTo(20, 0);
    expect(left(true)).toBeCloseTo(20 * (1 + TEAM.jobs.fetch.most), 0);
  });
});

describe('co-workers and the tools of the floor', () => {
  it('hand one over to a real person who comes up to them with empty hands, the chair as well', () => {
    for (const tool of ['thermos', 'clock', 'chair'] as const) {
      const rig = new Rig(5, 4);
      rig.start();
      const goods = rig.floors[0]!.goods;
      goods.keep(tool);
      Object.assign(rig.person(2), { bot: 1 });
      rig.put(2, TOOL_SPOTS[tool]);
      rig.wait(TEAM.tools.useMs + 2 * STEP);
      const has = (id: number): boolean => (tool === 'chair' ? rig.person(id).rides : rig.person(id).hands === tool);
      expect(has(2), tool).toBe(true);
      rig.put(2, FREE);
      rig.meet(1, 2, { x: 54, y: 50 });
      rig.wait(TEAM.things.passMs + 2 * STEP);
      expect([has(1), has(2)], tool).toEqual([true, false]);
      expect(rig.events(3, 'pass')).toEqual([{ e: 'pass', by: 2, to: 1, thing: tool }]);
      // Nobody takes it by standing next to them
      rig.put(3, { x: 57, y: 50 });
      rig.wait(1_000);
      expect(has(1), tool).toBe(true);
    }
  });
  it('are left alone by them for the first part of a night, and while somebody real stands nearer', () => {
    let taken = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const party = new Party(seed + 40, 1, 0, { ...PEOPLE.usual, handy: 0, wanders: 0 });
      party.call(4);
      const room = (party.host as unknown as { room: { people: Map<number, Person>; floors: { goods: Goods }[]; time: number; nightStart: number } }).room;
      party.bots[0]!.start(2);
      let kept = false;
      party.until(() => party.host.phase !== 'draw' && party.host.phase !== 'night' && kept, () => {
        if (party.host.phase !== 'night') return;
        if (!kept) for (const tool of ['thermos', 'chair', 'lock', 'clock'] as const) room.floors[0]!.goods.keep(tool);
        kept = true;
        for (const p of room.people.values()) {
          if (p.bot === null || p.at !== p.home || !(p.rides || TOOLS.some((t) => t === p.hands))) continue;
          taken += 1;
          expect(room.time - room.nightStart).toBeGreaterThanOrEqual(TEAM.bots.tools.waitMs);
        }
      });
    }
    // Later on they do see to them
    expect(taken).toBeGreaterThan(0);
  });
  /** When co-workers take their first tool on the floor of a real player, or on another one, in ms of the first night. */
  const firstTake = (seed: number, floor: 'own' | 'other', realHasOne: boolean): number => {
    const party = new Party(seed + 40, 1, 0, { ...PEOPLE.usual, handy: 0, wanders: 0 });
    party.call(8);
    const room = (party.host as unknown as { room: { people: Map<number, Person>; floors: { goods: Goods }[]; time: number; nightStart: number } }).room;
    const [me] = party.bots;
    me!.start(2);
    let at = Infinity;
    let begun = false;
    party.until(() => party.host.phase === 'morning' || party.host.phase === 'end' || at < Infinity, () => {
      if (party.host.phase !== 'night') return;
      const real = room.people.get(me!.id)!;
      if (!begun) for (const f of room.floors) for (const tool of ['thermos', 'chair', 'lock', 'clock'] as const) f.goods.keep(tool);
      if (!begun && realHasOne) Object.assign(real, { hands: 'thermos' });
      begun = true;
      for (const p of room.people.values()) if (p.bot !== null && p.at === p.home && (p.home === real.home) === (floor === 'own') && (p.rides || TOOLS.some((t) => t === p.hands))) at = Math.min(at, room.time - room.nightStart);
    });
    return at;
  };
  it('are taken at once where nobody real is, and as soon as somebody real has had one', () => {
    const { waitMs } = TEAM.bots.tools;
    const seeds = [1, 2, 3, 4, 5, 6];
    expect(Math.min(...seeds.map((s) => firstTake(s, 'other', false)))).toBeLessThan(waitMs);
    expect(Math.min(...seeds.map((s) => firstTake(s, 'own', true)))).toBeLessThan(waitMs);
    expect(Math.min(...seeds.map((s) => firstTake(s, 'own', false)))).toBeGreaterThanOrEqual(waitMs);
  });
});

describe('what co-workers bring to a real person', () => {
  /** One real player who goes to the nearest alarm and waits there with empty hands, among three co-workers, for one night. */
  const night = (seed: number, change: (me: Person, room: { floors: FloorInside[]; time: number }) => void = () => {}) => {
    const party = new Party(seed + 1000, 1, 0, { ...PEOPLE.weak, teamwork: 0, handy: 0, wanders: 0 });
    const me = party.bots[0]!;
    // Has not found out about the crates yet
    const nearest = (me as unknown as { nearest(r: unknown): { do: string } | null }).nearest.bind(me);
    Object.assign(me, { nearest: (r: unknown) => { const t = nearest(r); return t?.do === 'fetch' ? { ...t, do: 'wait' } : t; } });
    const heard: RoomEvent[] = [];
    const hear = me.hear.bind(me);
    me.hear = (m) => {
      hear(m);
      if (m.t === 's') heard.push(...(m.ev ?? []));
    };
    party.call(4);
    me.start(2);
    const room = (party.host as unknown as { room: { floors: FloorInside[]; people: Map<number, Person>; time: number } }).room;
    party.until(() => party.host.phase === 'morning' || party.host.phase === 'end', () => { if (party.host.phase === 'night') change(room.people.get(me.id)!, room); });
    const passed = heard.flatMap((e) => (e.e === 'pass' && e.to === me.id && (SUPPLIES as readonly string[]).includes(e.thing) ? [e] : []));
    return { me: me.id, heard, passed };
  };
  const seeds = Array.from({ length: 16 }, (_, i) => i + 1);

  it('is what the station lacks, into their hands, and it goes in because they are there', () => {
    const nights = seeds.map((s) => night(s));
    expect(nights.filter((n) => n.passed.length > 0).length).toBeGreaterThan(3);
    for (const { me, heard, passed } of nights) for (const pass of passed) {
      const after = heard.slice(heard.indexOf(pass));
      expect(after.find((e) => e.e === 'fit')).toMatchObject({ by: me, thing: pass.thing });
    }
  });
  it('goes straight into the station when there is no time for that', () => {
    const nights = seeds.map((s) => night(s, (_, { floors }) => {
      for (const i of floors[0]!.game?.incidents ?? []) if (floors[0]!.needs.has(i.id)) i.remaining = Math.min(i.remaining, TEAM.bots.hands.leastMs / 1000);
    }));
    expect(nights.flatMap((n) => n.passed)).toEqual([]);
    expect(nights.some((n) => n.heard.some((e) => e.e === 'fit' && e.by !== n.me))).toBe(true);
  });
  it('is nothing for a guest who has been seen with what is not theirs', () => {
    const party = new Party(1003, 1);
    party.call(4);
    party.bots[0]!.start(2);
    party.until(() => party.host.phase === 'night');
    const mind = [...(party.host as unknown as { room: { minds: Map<number, unknown> } }).room.minds.values()][0] as { colleagues: Map<number, object>; dots: Dot[]; people: object[]; thieves: Set<number>; receiver(a: object): Dot | null; watchFeet(): void; position: Point };
    const [station] = OFFICE.room.stations;
    const alarm = { id: 77, station: station!.id };
    mind.people.push({ id: 9, home: 1, here: true, watch: false });
    mind.colleagues.set(9, { id: 9, at: station!.front, claim: 77, stands: 0 });
    mind.position = { x: 50, y: 80 };
    const stands = (thing: Thing | null): Dot => [9, station!.front.x, station!.front.y, 100, THINGS.indexOf(thing) << 10];
    mind.dots = [stands(null)];
    expect(mind.receiver(alarm)?.[0]).toBe(9);
    mind.dots = [stands('flower')];
    mind.watchFeet();
    mind.dots = [stands(null)];
    expect(mind.receiver(alarm)).toBeNull();
  });
});

describe('somebody on the way to somebody', () => {
  it('is known to the whole floor, with what they bring, from the first moment to the last', () => {
    const rig = second(new Rig(5, 8));
    const [a, b, c] = rig.crew(0) as [number, number, number];
    const [away] = rig.crew(1) as [number];
    Object.assign(rig.person(a), { hands: 'spare' });
    rig.put(a, FREE);
    rig.put(b, { x: 70, y: 50 });
    rig.do(a, { t: 'meet', id: b });
    rig.wait(2 * STEP);
    expect(rig.events(c, 'coming')).toEqual([{ e: 'coming', by: a, to: b, thing: 'spare' }]);
    expect(rig.events(away, 'coming')).toEqual([]);
    rig.do(a, { t: 'meet', id: 0 });
    rig.wait(2 * STEP);
    expect(rig.events(c, 'coming').at(-1)).toEqual({ e: 'coming', by: a, to: null, thing: 'spare' });
    rig.meet(a, b, { x: 66, y: 50 });
    rig.wait(1_000);
    expect(rig.hands(b)).toBe('spare');
    expect(rig.events(c, 'coming').map((e) => e.to)).toEqual([b, null, b, null]);
  });
  it('is nobody’s business with empty hands, or with what a guest has pocketed', () => {
    const rig = second(new Rig(5, 8));
    const [a, b] = rig.crew(0) as [number, number];
    const [guest] = rig.crew(1) as [number];
    rig.do(a, { t: 'meet', id: b });
    rig.visit(guest, 0);
    rig.put(guest, LOOT_SPOTS.flower);
    rig.wait(TEAM.guest.lootMs + 2 * STEP);
    rig.do(guest, { t: 'meet', id: b });
    rig.wait(1_000);
    expect(rig.person(guest).hands).toBe('flower');
    expect(rig.events(b, 'coming')).toEqual([]);
  });

  /** A real player with a part, far from a co-worker with free hands, among co-workers; `ring`: what rings meanwhile. */
  const waiting = (seed: number) => {
    const party = new Party(seed + 2000, 1);
    party.call(4);
    const me = party.bots[0]!;
    me.idle = true;
    me.start(2);
    const room = (party.host as unknown as { room: { people: Map<number, Person>; floors: FloorInside[]; time: number; phase: string } }).room;
    const real = () => room.people.get(me.id)!;
    party.until(() => room.phase === 'night' && room.time > 0 && room.floors[0]!.game!.incidents.length > 0);
    const step = (ms: number, each: () => void = () => {}): void => {
      const until = room.time + ms;
      party.until(() => room.time >= until, each);
    };
    return { party, me, room, real, step };
  };
  it('is waited for by a co-worker, who stays where they are until it is there', () => {
    let waited = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { party, me, room, real, step } = waiting(seed);
      const to = [...room.people.values()].find((p) => p.bot !== null && p.hands === null)!;
      Object.assign(real(), { hands: 'toner', x: to.x > 50 ? 24 : 76, y: 56 });
      party.transports[0]!.send({ t: 'meet', id: to.id });
      // It may finish the answer it is at, and leave for an alarm that nobody else would reach
      step(1_500);
      const from = { x: to.x, y: to.y };
      step(1_500);
      if (Math.hypot(to.x - from.x, to.y - from.y) < 0.5) waited += 1;
      expect(me.id).not.toBe(to.id);
    }
    expect(waited).toBeGreaterThanOrEqual(9);
  });
  it('but not for ever', () => {
    let left = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { party, room, real, step } = waiting(seed);
      const to = [...room.people.values()].find((p) => p.bot !== null && p.hands === null)!;
      Object.assign(real(), { hands: 'toner', x: to.x > 50 ? 24 : 76, y: 56 });
      party.transports[0]!.send({ t: 'meet', id: to.id });
      step(3_000);
      const from = { x: to.x, y: to.y };
      // As soon as there is something to do again
      let far = 0;
      step(15_000, () => { far = Math.max(far, Math.hypot(to.x - from.x, to.y - from.y)); });
      if (far > 2) left += 1;
    }
    expect(left).toBeGreaterThan(8);
  });
});

describe('energy and coffee', () => {
  it('goes with walking and answering, hardly with standing about', () => {
    const rig = new Rig(5, 4);
    rig.start();
    const { id, station, answer } = rig.ring(0, 'nothing');
    for (const n of [1, 2, 3]) Object.assign(rig.person(n), { energy: 1 });
    rig.put(1, front(station));
    rig.do(1, { t: 'act', id, a: answer });
    expect(rig.person(1).energy).toBeCloseTo(1 - TEAM.energy.answer, 3);
    rig.put(2, { x: 25, y: 60 });
    for (let i = 0; i < 24; i++) {
      rig.do(2, { t: 'move', x: 25 + (i < 12 ? i * 4 : (24 - i) * 4), y: 60, w: true });
      rig.wait(STEP);
    }
    expect(rig.person(2).energy).toBeLessThan(rig.person(3).energy - 0.04);
  });

  it('is brought to a colleague by standing next to them, by whoever stays at the machine for a second cup', () => {
    const rig = new Rig(5, 4);
    rig.start();
    rig.wait(500);
    Object.assign(rig.person(1), { energy: 0.3 });
    rig.put(1, OFFICE.room.rest.front);
    rig.wait(TEAM.energy.brewMs + 2 * STEP);
    expect(rig.person(1)).toMatchObject({ hands: null });
    expect(rig.person(1).energy).toBeGreaterThan(0.95);
    rig.wait(TEAM.energy.brewMs + 2 * STEP);
    expect(rig.hands(1)).toBe('coffee');
    Object.assign(rig.person(2), { energy: 0.2 });
    Object.assign(rig.person(3), { energy: 0.9 });
    rig.put(2, FREE);
    rig.put(3, { x: 52, y: 54 });
    rig.wait(500);
    rig.meet(1, 2, { x: 53, y: 50 });
    rig.wait(TEAM.things.passMs + 2 * STEP);
    expect(rig.events(4, 'pass')).toEqual([{ e: 'pass', by: 1, to: 2, thing: 'coffee' }]);
    expect(rig.person(2).energy).toBeGreaterThan(0.95);
    expect(rig.hands(1)).toBeNull();
    expect(rig.person(1).stats.brought).toBe(1);
  });
});

describe('the streak', () => {
  /** Presses on the next plain alarm of the first floor. */
  const press = (rig: Rig, id: number, right: boolean): void => {
    const alarm = rig.ring(0, 'nothing');
    rig.put(id, front(alarm.station));
    rig.do(id, { t: 'act', id: alarm.id, a: right ? alarm.answer : (['restart', 'ignore'] as const).find((a) => a !== alarm.answer)! });
    rig.wait(STEP);
  };
  it('lights up to five lamps, and everybody sees who has put them out', () => {
    const rig = new Rig(5, 4);
    rig.start();
    for (let i = 0; i < TEAM.streak.every * TEAM.streak.lamps + 2; i++) press(rig, 1, true);
    expect(rig.events(2, 'lamps').map((e) => [e.n, e.by])).toEqual([1, 2, 3, 4, 5].map((n) => [n, undefined]));
    rig.wait(500);
    expect(rig.all(2, 's').flatMap((m) => m.b ?? []).at(-1)!.lamps).toBe(5);
    press(rig, 3, false);
    expect(rig.events(2, 'lamps').at(-1)).toEqual({ e: 'lamps', n: 0, by: 3 });
  });
  it('makes the next alarms wait longer, three in a hundred for every lamp', () => {
    const lasts = (streak: number): number => {
      const rig = new Rig(5, 4);
      rig.start();
      rig.floors[0]!.streak = streak;
      rig.until(() => rig.alarms(0).length > 0);
      return rig.alarms(0)[0]!.duration;
    };
    expect(lasts(TEAM.streak.every * 5) / lasts(0)).toBeCloseTo(1 + 5 * TEAM.streak.patience, 5);
  });
  it('is not put out by a guest', () => {
    const rig = new Rig(5, 8, 0, { loot: false });
    rig.start();
    const guest = rig.crew(1)[0]!;
    rig.visit(guest, 0);
    rig.floors[0]!.streak = 6;
    press(rig, guest, false);
    expect(rig.floors[0]!.streak).toBe(6);
  });
});

describe('tools', () => {
  const withTool = (tool: Tool, players = 4): Rig => {
    const rig = new Rig(5, players);
    rig.start();
    rig.floors[0]!.goods.keep(tool);
    return rig;
  };

  it('come three at a time, never one that the floor has', () => {
    for (let night = 2; night < 6; night++) {
      const offer = offerTools(77, night, ['clock', 'lock']);
      expect(new Set(offer).size).toBe(3);
      expect(offer).not.toContain('clock');
    }
    expect(offerTools(1, 2, TOOLS.slice(0, 5))).toHaveLength(1);
  });

  it('do nothing for a floor that leaves them where they are', () => {
    for (const tool of TOOLS) {
      const rig = withTool(tool);
      for (const id of [1, 2, 3, 4]) rig.put(id, FREE);
      rig.wait(5_000);
      const goods = rig.all(1, 's').flatMap((m) => (m.g ? [m.g] : [])).at(-1)!;
      expect(goods.tools.map((t) => [t.tool, t.at, t.used])).toEqual([[tool, 'home', undefined]]);
      expect(goods).toMatchObject({ locked: null, hung: 0 });
      expect(rig.floors[0]!.goods.patienceOf('odeme', rig.room.now)).toBe(1);
    }
  });

  it('the megaphone answers from its place, for one person, and nothing that needs a thing', () => {
    const rig = withTool('megaphone');
    const alarm = rig.ring(0, 'nothing');
    rig.put(1, TOOL_SPOTS.megaphone);
    rig.wait(STEP);
    rig.put(2, { x: TOOL_SPOTS.megaphone.x + 1, y: TOOL_SPOTS.megaphone.y });
    rig.wait(STEP);
    rig.do(2, { t: 'act', id: alarm.id, a: alarm.answer });
    expect(rig.last(2, 'answer')).toBeUndefined();
    expect(rig.dots.get(1)![4] & DOT.speaking).toBeTruthy();
    rig.do(1, { t: 'act', id: alarm.id, a: alarm.answer });
    expect(rig.last(1, 'answer')).toMatchObject({ id: alarm.id, r: 'right' });
    rig.floors[0]!.needs.set(rig.ring(0, 'nothing').id, 'spare');
    const [id] = [...rig.floors[0]!.needs.keys()].slice(-1);
    rig.do(1, { t: 'act', id: id!, a: 'restart' });
    expect(rig.all(1, 'answer')).toHaveLength(1);
  });

  it('the spare fuse brings the light back for everybody, once a night', () => {
    const rig = new Rig(5, 8);
    rig.start();
    rig.until(() => (rig.last(1, 's')?.x ?? null) !== null || rig.events(1, 'blackout').some((e) => e.is === 'on'));
    rig.floors[0]!.goods.keep('fuse');
    const [a] = rig.crew(0) as [number];
    rig.put(a, TOOL_SPOTS.fuse);
    rig.wait(TEAM.tools.fuse.holdMs - 2 * STEP);
    expect(rig.events(1, 'blackout').filter((e) => e.is === 'solved')).toEqual([]);
    rig.wait(4 * STEP);
    expect(rig.events(1, 'blackout').at(-1)).toMatchObject({ is: 'solved', cost: 0, floor: 0 });
    expect(rig.floors[0]!.goods.pullFuse([rig.person(a)], rig.room.now + 9_000)).toBe(false);
  });

  it('the thermos fills up whoever its carrier passes, and has to be filled itself', () => {
    const rig = withTool('thermos');
    rig.put(1, TOOL_SPOTS.thermos);
    rig.wait(TEAM.tools.useMs + 2 * STEP);
    expect(rig.hands(1)).toBe('thermos');
    for (const id of [2, 3, 4]) {
      Object.assign(rig.person(id), { energy: 0.2 });
      rig.put(id, { x: 30 + id * 8, y: 50 });
    }
    // On the way, without stopping
    for (let x = 34; x <= 74; x += 4) {
      Object.assign(rig.person(1), { x, y: 52, walking: true });
      rig.wait(STEP);
    }
    expect([2, 3, 4].filter((id) => rig.person(id).energy > 0.9)).toHaveLength(TEAM.tools.thermos.cups);
    rig.put(1, OFFICE.room.rest.front);
    rig.wait(TEAM.tools.thermos.fillMs + 2 * STEP);
    expect(rig.all(1, 's').flatMap((m) => (m.g ? [m.g] : [])).at(-1)!.tools[0]).toMatchObject({ tool: 'thermos', cups: TEAM.tools.thermos.cups, by: 1 });
  });

  it('the lock keeps one thing from guests, whatever they do', () => {
    const rig = withTool('lock', 8);
    const [a] = rig.crew(0) as [number];
    const [guest] = rig.crew(1) as [number];
    rig.put(a, TOOL_SPOTS.lock);
    rig.wait(TEAM.tools.useMs + 2 * STEP);
    expect(rig.hands(a)).toBe('lock');
    rig.put(a, LOOT_SPOTS.file);
    rig.wait(TEAM.tools.useMs + 2 * STEP);
    expect(rig.floors[0]!.goods.locked).toBe('file');
    rig.visit(guest, 0);
    rig.put(guest, LOOT_SPOTS.file);
    rig.wait(5_000);
    expect(rig.person(guest).loot).toBeNull();
    rig.put(guest, LOOT_SPOTS.flower);
    rig.wait(3_000);
    expect(rig.person(guest).loot).toEqual({ thing: 'flower', from: 0 });
  });

  it('the chair is fast straight on, loses its swing in a turn, and stops at a wall', () => {
    const { chair } = TEAM.tools;
    const box = OFFICE.room.floor;
    // Along a wall is no way into it
    const swing = { ...STANDING, dir: { x: 1, y: 0 } };
    expect(roll(swing, { x: 40, y: box.y }, { x: 44, y: box.y }, box, 1000).bumps).toBe(0);
    let state = roll(STANDING, { x: 30, y: 50 }, { x: 34, y: 50 }, box, 1000);
    expect(chairPace(state, 1000)).toBe(1);
    state = roll(state, { x: 34, y: 50 }, { x: 38, y: 50 }, box, 1000 + chair.windUpMs);
    expect(chairPace(state, 1000 + chair.windUpMs)).toBe(chair.speed);
    const turned = roll(state, { x: 38, y: 50 }, { x: 38, y: 54 }, box, 1500);
    expect(chairPace(turned, 1500)).toBe(1);
    const hit = roll(state, { x: 74, y: 50 }, { x: box.x + box.w, y: 50 }, box, 1600);
    expect(hit.bumps).toBe(1);
    expect(chairPace(hit, 1700)).toBe(0);
    expect(chairPace(hit, 1600 + chair.stunMs)).toBe(1);

    const rig = withTool('chair');
    rig.put(1, TOOL_SPOTS.chair);
    rig.wait(TEAM.tools.useMs + 2 * STEP);
    expect(rig.dots.get(1)![4] & DOT.riding).toBeTruthy();
    // Hands are free on it
    Object.assign(rig.person(1), { hands: 'spare' });
    const from = { x: 25, y: 56 };
    Object.assign(rig.person(1), { ...from, allowance: 0, energy: 1 });
    Object.assign(rig.person(2), { ...from, allowance: 0, energy: 1, hands: 'spare' });
    for (let i = 0; i < 8; i++) {
      rig.wait(STEP);
      for (const id of [1, 2]) rig.do(id, { t: 'move', x: 200, y: 56, w: true });
    }
    expect(rig.person(1).x - from.x).toBeGreaterThan(1.4 * (rig.person(2).x - from.x));
  });

  it('the heavy clock gives every alarm more time while it runs, and has to be wound up', () => {
    const rig = withTool('clock');
    rig.put(1, TOOL_SPOTS.clock);
    rig.wait(TEAM.tools.useMs + 2 * STEP);
    rig.put(1, CLOCK_HOOK);
    rig.wait(TEAM.tools.useMs + 2 * STEP);
    const { goods } = rig.floors[0]!;
    expect(rig.person(1).hands).toBeNull();
    expect(goods.patienceOf('odeme', rig.room.now)).toBe(TEAM.tools.clock.patience);
    rig.put(1, FREE);
    rig.wait(TEAM.tools.clock.runsMs);
    expect(goods.patienceOf('odeme', rig.room.now)).toBe(1);
    rig.put(1, CLOCK_HOOK);
    rig.wait(TEAM.tools.useMs + 2 * STEP);
    expect(goods.patienceOf('odeme', rig.room.now)).toBe(TEAM.tools.clock.patience);
  });
});

describe('guests', () => {
  /** Two floors of four, with a guest from the second one on the first. */
  const visit = (seed = 5, options = {}) => {
    const rig = new Rig(seed, 8, 0, options);
    rig.start();
    const hosts = rig.crew(0);
    const [guest] = rig.crew(1) as [number];
    rig.visit(guest, 0);
    for (const h of hosts) rig.put(h, { x: 30, y: 52 });
    rig.wait(500);
    return { rig, hosts, guest };
  };
  const loot = (rig: Rig, guest: number, thing: Loot = 'cup'): void => {
    rig.put(guest, LOOT_SPOTS[thing]);
    rig.wait(TEAM.guest.lootMs + 2 * STEP);
  };

  it('are paid for by their own floor when they are wrong, and bring it a little when they are right', () => {
    const { rig, guest } = visit();
    const press = (right: boolean) => {
      const alarm = rig.ring(0, 'nothing');
      rig.put(guest, front(alarm.station));
      rig.calm = false;
      const before = rig.floors.map((f) => [f.currentMeter, f.score]);
      rig.do(guest, { t: 'act', id: alarm.id, a: right ? alarm.answer : (['restart', 'ignore'] as const).find((a) => a !== alarm.answer)! });
      rig.calm = true;
      return rig.floors.map((f, i) => [f.currentMeter - before[i]![0]!, f.score - before[i]![1]!]);
    };
    const wrong = press(false);
    expect(wrong[0]![0]).toBe(0);
    expect(wrong[1]![0]).toBe(-rig.last(guest, 'answer')!.cost!);
    expect(rig.last(guest, 'answer')!.cost).toBeGreaterThan(0);
    const right = press(true);
    expect(right[0]![0]).toBe(0);
    expect(right[1]![1]).toBeGreaterThan(0);
    rig.toMorning();
    expect(rig.last(1, 'morning')!.visits).toContainEqual({ who: guest, to: 0, helped: 1 });
  });

  it('take something by standing at it for two seconds, and it is noticed three seconds later, but not whose work it was', () => {
    const { rig, hosts, guest } = visit();
    rig.put(guest, LOOT_SPOTS.cup);
    rig.wait(TEAM.guest.lootMs - 2 * STEP);
    expect(rig.hands(guest)).toBeNull();
    rig.wait(4 * STEP);
    expect(rig.hands(guest)).toBe('cup');
    expect(rig.events(hosts[0]!, 'gone')).toEqual([]);
    rig.wait(TEAM.guest.delayMs);
    expect(rig.events(hosts[0]!, 'gone')).toEqual([{ e: 'gone', thing: 'cup' }]);
    // No coffee, until another cup is found
    Object.assign(rig.person(hosts[0]!), { energy: 0.2 });
    rig.put(hosts[0]!, OFFICE.room.rest.front);
    rig.wait(TEAM.energy.brewMs + 1000);
    expect(rig.person(hosts[0]!).energy).toBeLessThan(0.3);
    rig.wait(TEAM.guest.goneMs.cup);
    expect(rig.person(hosts[0]!).energy).toBeGreaterThan(0.9);
  });

  it('get away with it only by the lift, whose doors take their time, and in the morning the points have moved', () => {
    const { rig, guest } = visit();
    loot(rig, guest, 'flower');
    rig.put(guest, OFFICE_ELEVATOR);
    rig.do(guest, { t: 'ride', to: 0 });
    rig.do(guest, { t: 'ride', to: 1 });
    rig.wait(STEP);
    expect(rig.last(guest, 'place')!.at).toBe(0);
    rig.wait(TEAM.guest.doorsMs + STEP);
    expect(rig.last(guest, 'place')).toMatchObject({ at: -3, to: 1 });
    rig.wait(TEAM.ride.ms + STEP);
    expect(rig.person(guest)).toMatchObject({ hands: null, loot: null, at: 1 });
    // One try a night
    rig.visit(guest, 0);
    loot(rig, guest, 'file');
    expect(rig.person(guest).loot).toBeNull();
    rig.floors[0]!.score = 10_000;
    rig.floors[1]!.score = 0;
    rig.toMorning();
    const [from, to] = rig.floors.map((f) => f.score) as [number, number];
    expect(to).toBeGreaterThan(0);
    expect(from).toBeLessThan(10_000 + 100_000);
    expect(rig.person(guest).stats.loots).toBe(1);
    expect(rig.last(1, 'morning')!.visits).toContainEqual({ who: guest, to: 0, helped: 0, loot: 'flower' });
  });

  it('are caught by whoever stands next to them for a second: the thing is back, and their floor pays', () => {
    const { rig, hosts, guest } = visit();
    loot(rig, guest);
    rig.floors[0]!.score = 10_000;
    const before = rig.floors.map((f) => f.score);
    rig.put(hosts[0]!, { x: LOOT_SPOTS.cup.x - 4, y: LOOT_SPOTS.cup.y - 1 });
    rig.wait(TEAM.guest.grabMs + 2 * STEP);
    expect(rig.events(hosts[1]!, 'out')).toEqual([{ e: 'out', who: guest, by: hosts[0], is: 'caught', thing: 'cup' }]);
    expect(rig.last(guest, 'place')).toMatchObject({ at: -3, to: 1 });
    expect(rig.person(guest).hands).toBeNull();
    expect(rig.floors[0]!.score).toBeGreaterThan(before[0]!);
    expect(rig.floors[1]!.score).toBeLessThan(before[1]!);
    expect(rig.floors[0]!.goods.isMissing('cup', rig.room.now)).toBe(false);
    expect(rig.person(hosts[0]!).stats.grabs).toBe(1);
    // The meter has nothing to do with it, and the door stays shut tonight
    rig.wait(TEAM.ride.ms + STEP);
    rig.put(guest, OFFICE_ELEVATOR);
    rig.do(guest, { t: 'ride', to: 0 });
    expect(rig.person(guest).at).toBe(1);
  });

  it('can be caught on the run, and thrown out for nothing, which costs those who did it', () => {
    const { rig, hosts, guest } = visit();
    rig.floors[0]!.score = 10_000;
    rig.put(guest, { x: 60, y: 60 });
    rig.wait(1_000);
    rig.put(hosts[0]!, { x: 64, y: 60 });
    rig.wait(TEAM.guest.grabMs + 2 * STEP);
    expect(rig.events(hosts[1]!, 'out')).toEqual([{ e: 'out', who: guest, by: hosts[0], is: 'rude' }]);
    expect(rig.floors[0]!.score).toBe(10_000 - 10_000 * TEAM.guest.rude);
    expect(rig.person(guest).stats.shamed).toBe(1);

    const other = visit(6);
    loot(other.rig, other.guest);
    for (let i = 0; i < 12; i++) {
      Object.assign(other.rig.person(other.guest), { x: 50 + i, y: 60 - i, walking: true });
      Object.assign(other.rig.person(other.hosts[0]!), { x: 48 + i, y: 62 - i, walking: true });
      other.rig.wait(STEP);
    }
    expect(other.rig.events(other.guest, 'out').concat(other.rig.events(other.hosts[1]!, 'out')).at(-1)).toMatchObject({ is: 'caught' });
  });

  /** A host with something in their hands comes to stand next to a guest with none, or the other way round. */
  const handOver = (byHost: boolean) => {
    const v = visit();
    const { rig, hosts, guest } = v;
    rig.put(guest, { x: 60, y: 60 });
    rig.wait(1_000);
    Object.assign(rig.person(byHost ? hosts[0]! : guest), { hands: 'spare', handsSince: rig.room.now });
    rig.meet(hosts[0]!, guest, { x: 64, y: 60 });
    return v;
  };
  it('are not shown the door by whoever hands them something, however long they stay', () => {
    for (const byHost of [true, false]) {
      const { rig, hosts, guest } = handOver(byHost);
      rig.wait(TEAM.things.passMs + 2 * STEP);
      expect(rig.hands(byHost ? guest : hosts[0]!)).toBe('spare');
      rig.wait(TEAM.guest.friendlyMs + 4_000);
      // Nor does it go to and fro between them
      expect(rig.events(hosts[1]!, 'pass')).toHaveLength(1);
      expect(rig.events(hosts[1]!, 'out')).toEqual([]);
      expect(rig.person(guest).at).toBe(0);
    }
  });
  it('are safe from them for a few seconds more, and then it can be meant again', () => {
    const { rig, hosts, guest } = handOver(true);
    rig.wait(TEAM.things.passMs + 2 * STEP);
    Object.assign(rig.person(guest), { hands: null });
    // Leaves and comes again at once, with empty hands
    rig.put(hosts[0]!, { x: 64, y: 61 });
    rig.wait(2_500);
    expect(rig.events(hosts[1]!, 'out')).toEqual([]);
    rig.wait(TEAM.guest.friendlyMs);
    rig.put(hosts[0]!, { x: 64, y: 60 });
    rig.wait(TEAM.guest.grabMs + 2 * STEP);
    expect(rig.events(hosts[1]!, 'out')).toHaveLength(1);
  });
  it('are not shown the door with full hands either, when nothing can be handed over', () => {
    const { rig, hosts, guest } = visit();
    rig.put(guest, { x: 60, y: 60 });
    Object.assign(rig.person(guest), { hands: 'toner' });
    Object.assign(rig.person(hosts[0]!), { hands: 'spare' });
    rig.wait(1_000);
    rig.put(hosts[0]!, { x: 64, y: 60 });
    rig.wait(3_000);
    expect(rig.events(hosts[1]!, 'out')).toEqual([]);
  });
  it('hear themselves that they are shown out, once, before they are in the lift, and nothing that the floor does not hear', () => {
    const { rig, hosts, guest } = visit();
    rig.put(guest, { x: 60, y: 60 });
    rig.wait(1_000);
    rig.put(hosts[0]!, { x: 64, y: 60 });
    rig.wait(TEAM.guest.grabMs + 1_000);
    expect(rig.events(guest, 'out')).toEqual([{ e: 'out', who: guest, by: hosts[0], is: 'rude' }]);
    expect(rig.events(guest, 'out')).toEqual(rig.events(hosts[1]!, 'out'));
    const heard = rig.inbox.get(guest)!;
    const told = heard.findIndex((m) => m.t === 's' && m.ev?.some((e) => e.e === 'out'));
    expect(heard[told]).toMatchObject({ at: 0 });
    expect(heard.slice(told).find((m) => m.t === 'place')).toMatchObject({ at: -3, to: 1 });
  });

  it('are left in peace by somebody who has only come for the same alarm', () => {
    const { rig, hosts, guest } = visit();
    const alarm = rig.ring(0, 'nothing');
    rig.put(guest, front(alarm.station));
    rig.wait(500);
    rig.put(hosts[0]!, { x: front(alarm.station).x + 2, y: front(alarm.station).y });
    rig.wait(4_000);
    expect(rig.events(hosts[1]!, 'out')).toEqual([]);
  });

  it('take nothing from a floor that is about to go dark, nor from their own, nor when the host has said so', () => {
    const danger = visit();
    danger.rig.calm = false;
    danger.rig.floors[0]!.game!._meter = TEAM.guest.safeAbove - 10;
    for (const f of danger.rig.floors) for (const i of f.game!.incidents) Object.assign(i, { remaining: 600, duration: 600 });
    loot(danger.rig, danger.guest);
    expect(danger.rig.person(danger.guest).loot).toBeNull();
    expect(danger.rig.all(1, 's').flatMap((m) => (m.b ? [m.b] : [])).at(-1)![0]!.danger).toBe(true);
    const { rig, hosts } = visit();
    loot(rig, hosts[0]!);
    expect(rig.person(hosts[0]!).hands).toBeNull();
    const kind = visit(5, { loot: false });
    loot(kind.rig, kind.guest);
    expect(kind.rig.person(kind.guest).loot).toBeNull();
  });

  it('carry off a tool, which works for them until the morning', () => {
    const { rig, hosts, guest } = visit();
    rig.floors[0]!.goods.keep('clock');
    rig.put(guest, TOOL_SPOTS.clock);
    rig.wait(TEAM.guest.lootMs + 2 * STEP);
    // Whoever looks still sees it there for a moment
    const seen = (): string => rig.all(hosts[0]!, 's').flatMap((m) => (m.g ? [m.g] : [])).at(-1)!.tools[0]!.at;
    expect(seen()).toBe('home');
    rig.wait(TEAM.guest.delayMs);
    expect(seen()).toBe('away');
    rig.put(guest, OFFICE_ELEVATOR);
    rig.do(guest, { t: 'ride', to: 1 });
    rig.wait(TEAM.guest.doorsMs + TEAM.ride.ms + 3 * STEP);
    expect(rig.floors[1]!.goods.has('clock')).toBe(true);
    rig.until(() => rig.last(1, 'night')!.night === 2);
    expect(rig.floors.map((f) => f.goods.has('clock'))).toEqual([true, false]);
  });

  it('can be blamed by the hidden cat, who leaves just what a thief would leave', () => {
    for (let seed = 1; seed < 60; seed++) {
      const rig = new Rig(seed, 8, 0, { cats: true });
      rig.start();
      const cat = rig.crew(0).find((id) => rig.last(id, 'night')!.pranks !== undefined);
      if (cat === undefined) continue;
      const others = rig.crew(0).filter((id) => id !== cat);
      const hide = (): void => {
        rig.put(cat, LOOT_SPOTS.file);
        rig.wait(TEAM.guest.lootMs + STEP);
        rig.do(cat, { t: 'hide', thing: 'file' });
      };
      // Nobody to blame: nothing happens
      hide();
      expect(rig.last(cat, 'pranks')).toBeUndefined();
      const [guest] = rig.crew(1) as [number];
      rig.visit(guest, 0);
      // Whoever is not the cat cannot do it, whatever they send
      rig.put(others[0]!, LOOT_SPOTS.file);
      rig.wait(3_000);
      rig.do(others[0]!, { t: 'hide', thing: 'file' });
      expect(rig.floors[0]!.goods.isMissing('file', rig.room.now)).toBe(false);
      hide();
      expect(rig.last(cat, 'pranks')!.done).toHaveLength(1);
      rig.wait(TEAM.guest.delayMs + STEP);
      for (const id of [...others, guest]) {
        expect(rig.events(id, 'gone')).toEqual([{ e: 'gone', thing: 'file' }]);
        expect(rig.last(id, 'pranks')).toBeUndefined();
      }
      return;
    }
    throw new Error('No cat');
  });
});

describe('a vote on foot', () => {
  const morning = (cats: boolean, seed = 5, players = 4) => {
    const rig = new Rig(seed, players, 0, { cats });
    rig.start();
    rig.toMorning();
    return rig;
  };
  /** In honest steps, all at once. */
  const walk = (rig: Rig, goals: Readonly<Record<number, Point>>): void => {
    for (let i = 0; i < 60; i++) {
      let there = true;
      for (const [who, goal] of Object.entries(goals)) {
        const { x, y } = rig.person(Number(who));
        const left = Math.hypot(goal.x - x, goal.y - y);
        if (left < 0.2) continue;
        there = false;
        const share = Math.min(1, 4 / left);
        rig.do(Number(who), { t: 'move', x: x + (goal.x - x) * share, y: y + (goal.y - y) * share, w: left > 4 });
      }
      rig.wait(STEP);
      if (there) return;
    }
  };

  it('is for the one somebody walks up to and stays with, or at the coffee machine for nobody; and stays on them wherever either walks', () => {
    const rig = morning(true);
    const at = (id: number): Point => ({ x: rig.person(id).x, y: rig.person(id).y });
    const four = at(4);
    const settle = (): void => rig.wait(TEAM.walk.staleMs + TEAM.vote.holdMs + 2 * STEP);
    walk(rig, { 1: { x: four.x + 4, y: four.y - 2 } });
    expect(rig.last(1, 'ballot')!.stands).toEqual([]);
    settle();
    expect(rig.last(1, 'ballot')).toMatchObject({ stands: [[1, 4]], cast: 1, mine: 4 });
    // The accused leaves, the accuser goes for a walk and stops where nobody is: it is still on them
    walk(rig, { 4: { x: 28, y: 60 } });
    walk(rig, { 1: { x: 74, y: 45 } });
    settle();
    expect(rig.last(2, 'ballot')!.stands).toEqual([[1, 4]]);
    // Only staying with somebody else moves it
    walk(rig, { 1: { x: at(3).x + 3, y: at(3).y - 3 } });
    settle();
    expect(rig.last(2, 'ballot')!.stands).toEqual([[1, 3]]);
  });
  it('is for whoever was pressed, however many others stand nearer', () => {
    const rig = morning(true);
    walk(rig, { 2: { x: 50, y: 50 } });
    walk(rig, { 3: { x: 53, y: 50 } });
    rig.wait(2_000);
    rig.do(1, { t: 'meet', id: 2 });
    walk(rig, { 1: { x: 56, y: 50 } });
    rig.wait(TEAM.walk.staleMs + TEAM.vote.holdMs + 2 * STEP);
    expect(rig.last(1, 'ballot')!.mine).toBe(2);
  });

  it('reaches somebody who hides at the coffee machine: next to them, not at the machine', () => {
    const rig = morning(true);
    const { x, y } = OFFICE.room.rest.front;
    walk(rig, { 4: { x, y } });
    walk(rig, { 1: { x: x - 5.5, y } });
    walk(rig, { 2: { x: x + 1, y: y - 1 } });
    rig.wait(TEAM.walk.staleMs + TEAM.vote.holdMs + 2 * STEP);
    expect(rig.last(1, 'ballot')!.stands).toEqual([[1, 4], [2, NOBODY], [4, NOBODY]]);
  });

  it('counts everybody who joins the people around somebody for the one in the middle', () => {
    const rig = morning(true);
    walk(rig, { 4: { x: 40, y: 50 } });
    walk(rig, { 1: { x: 45, y: 50 } });
    // Nearer to the first accuser than to the accused
    walk(rig, { 2: { x: 44, y: 54 } });
    rig.wait(TEAM.walk.staleMs + TEAM.vote.holdMs + 2 * STEP);
    expect(rig.last(1, 'ballot')!.stands).toEqual([[1, 4], [2, 4]]);
  });

  it('is over once everybody has walked and stood still for two seconds, and the rest of the morning moves up', () => {
    const rig = morning(true);
    const { trial, voteEnds } = rig.last(1, 'morning')!;
    walk(rig, { 1: { x: 30, y: 50 }, 2: { x: 40, y: 50 }, 3: { x: 60, y: 50 }, 4: { x: 70, y: 50 } });
    expect(rig.last(1, 'verdict')).toBeUndefined();
    rig.wait(TEAM.vote.stillMs + 2 * STEP);
    expect(rig.last(1, 'verdict')).toBeDefined();
    expect(rig.room.now).toBeLessThan(trial!.ends - 5_000);
    const clock = rig.last(1, 'clock')!;
    expect(clock.trial!.shows - clock.trial!.ends).toBe(TEAM.cat.verdictMs);
    expect(clock.voteEnds).toBeLessThan(voteEnds);
  });

  it('waits only so long for somebody who does not move at all', () => {
    const rig = morning(true);
    const opened = rig.room.now;
    rig.until(() => rig.last(1, 'verdict') !== undefined);
    expect(rig.room.now - opened).toBeGreaterThanOrEqual(TEAM.vote.sleepyMs);
    expect(rig.room.now - opened).toBeLessThan(TEAM.vote.sleepyMs + 1000);
    expect(rig.last(1, 'verdict')!.counts).toEqual([]);
  });

  it('about the tools goes to the one most of them stand around, and to none when nobody comes', () => {
    const rig = morning(false);
    const { tools } = rig.last(1, 'morning')!;
    expect(tools).toHaveLength(3);
    walk(rig, { 1: { x: OFFER_SPOTS[2]!.x + 2, y: OFFER_SPOTS[2]!.y }, 2: { x: OFFER_SPOTS[2]!.x - 2, y: OFFER_SPOTS[2]!.y + 2 }, 3: OFFER_SPOTS[0]!, 4: { x: 50, y: 40 } });
    expect(rig.last(4, 'votes')).toEqual({ t: 'votes', counts: [1, 0, 2], won: null });
    rig.wait(TEAM.vote.stillMs + 2 * STEP);
    expect(rig.last(4, 'votes')!.won).toBe(2);
    rig.until(() => rig.room.phase === 'night');
    expect(rig.last(1, 'place')!.goods!.tools).toMatchObject([{ tool: tools[2], at: 'home' }]);
    // It stays, and is not offered again
    rig.toMorning();
    expect(rig.last(1, 'morning')!.tools).not.toContain(tools[2]);
    rig.until(() => rig.room.phase === 'night');
    expect(rig.last(1, 'place')!.goods!.tools).toHaveLength(1);
  });

  it('cannot be cast from afar: a client that says it is somewhere is only as far as its legs', () => {
    const rig = morning(false);
    const { x, y } = rig.person(1);
    rig.do(1, { t: 'move', x: OFFER_SPOTS[0]!.x, y: OFFER_SPOTS[0]!.y, w: false });
    expect(Math.hypot(rig.person(1).x - x, rig.person(1).y - y)).toBeLessThanOrEqual((CONFIG.walk.speed * TEAM.walk.tolerance * TEAM.walk.savedMs) / 1000 + 0.01);
  });
});

describe('an owl', () => {
  it('gives the station it watches a longer wait, and only that one', () => {
    const waits = (owls: number): Map<string, number> => {
      const rig = new Rig(5, 4, owls);
      rig.start();
      const { stations } = OFFICE.room;
      if (owls) rig.put(5, stations[0]!.front);
      const first = new Map<string, number>();
      const mean: number[] = [];
      rig.until(() => {
        for (const i of rig.alarms(0)) if (!first.has(`${i.id}`)) {
          first.set(`${i.id}`, i.duration);
          if (i.station === stations[0]!.id) mean.push(i.duration);
        }
        return rig.room.phase !== 'night';
      });
      return new Map([['watched', mean[0]!], ['all', [...first.values()].length]]);
    };
    expect(waits(1).get('watched')! / waits(0).get('watched')!).toBeCloseTo(TEAM.owl.patience, 5);
  });
});

describe('every loss says why, and where', () => {
  const losses = (rig: Rig, id: number) => rig.events(id, 'loss');
  const pair = (seed = 5) => {
    const rig = new Rig(seed, 8);
    rig.start();
    const hosts = rig.crew(0) as [number, number, number, number];
    const [guest, mate] = rig.crew(1) as [number, number];
    rig.visit(guest, 0);
    rig.floors[0]!.score = rig.floors[1]!.score = 10_000;
    return { rig, hosts, guest, mate };
  };
  it('of points: somebody innocent at the door, one of ours caught, and what was carried off in the night', () => {
    const { rig, hosts, guest } = pair();
    rig.put(guest, { x: 60, y: 60 });
    rig.wait(1_000);
    rig.put(hosts[0], { x: 64, y: 60 });
    rig.wait(TEAM.guest.grabMs + 2 * STEP);
    expect(losses(rig, hosts[1])).toEqual([{ e: 'loss', of: 'score', n: 200, why: 'rude', x: 60, y: 60 }]);

    const other = pair(6);
    other.rig.put(other.guest, LOOT_SPOTS.flower);
    other.rig.wait(TEAM.guest.lootMs + 2 * STEP);
    other.rig.put(other.hosts[0], { x: LOOT_SPOTS.flower.x - 3, y: LOOT_SPOTS.flower.y - 2 });
    other.rig.wait(TEAM.guest.grabMs + 2 * STEP);
    expect(losses(other.rig, other.mate)).toEqual([{ e: 'loss', of: 'score', n: 900, why: 'caught', x: OFFICE_ELEVATOR.x, y: OFFICE_ELEVATOR.y, floor: 0, thing: 'flower' }]);

    const third = pair(7);
    third.rig.put(third.guest, LOOT_SPOTS.file);
    third.rig.wait(TEAM.guest.lootMs + 2 * STEP);
    third.rig.put(third.guest, OFFICE_ELEVATOR);
    third.rig.do(third.guest, { t: 'ride', to: 1 });
    third.rig.toMorning();
    third.rig.wait(2 * STEP);
    expect(losses(third.rig, third.hosts[0]).at(-1)).toMatchObject({ of: 'score', why: 'theft', thing: 'file', x: LOOT_SPOTS.file.x, y: LOOT_SPOTS.file.y });
  });
  it('of light: a mistake of ours elsewhere, without saying whose, and the dark', () => {
    const { rig, guest, mate } = pair();
    const alarm = rig.ring(0, 'nothing');
    rig.put(guest, front(alarm.station));
    rig.do(guest, { t: 'act', id: alarm.id, a: (['restart', 'ignore'] as const).find((a) => a !== alarm.answer)! });
    rig.wait(2 * STEP);
    const [loss] = losses(rig, mate);
    expect(loss).toEqual({ e: 'loss', of: 'meter', n: rig.last(guest, 'answer')!.cost, why: 'guest', x: OFFICE_ELEVATOR.x, y: OFFICE_ELEVATOR.y, floor: 0 });
    rig.until(() => rig.events(1, 'blackout').some((e) => e.is === 'missed'));
    rig.wait(STEP);
    expect(losses(rig, mate).at(-1)).toMatchObject({ of: 'meter', n: TEAM.blackout.cost, why: 'blackout' });
  });
  it('and nothing else ever takes points: what a floor loses is what it has been told, over whole evenings', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const party = new Party(seed + 70, 8, 0, { ...PEOPLE.usual, wanders: 0.9, loots: 0.6 });
      const room = (party.host as unknown as { room: { floors: { currentScore: number; currentMeter: number; alive: boolean }[] } }).room;
      const told = [0, 0];
      for (const f of [0, 1]) for (const b of party.bots) {
        const hear = b.hear.bind(b);
        b.hear = (m) => {
          hear(m);
          // One of them on each floor counts for all
          if (m.t === 's' && m.at === f && b === party.bots.find((x) => x.at === f)) for (const e of m.ev ?? []) if (e.e === 'loss' && e.of === 'score') told[f]! += e.n;
        };
      }
      party.bots[0]!.start(2);
      let before = [0, 0];
      let fell = 0;
      party.until(() => party.host.phase === 'end', () => {
        const scores = room.floors.map((f) => f.currentScore);
        if (scores.length === 2) for (const f of [0, 1]) fell += Math.max(0, (before[f] ?? 0) - scores[f]!);
        before = scores.length === 2 ? scores : before;
      });
      // A step may bring some and take some, so it falls by no more than was said
      expect(fell).toBeLessThanOrEqual(told[0]! + told[1]!);
    }
  });
});

describe('tools and guests', () => {
  const visit = (tool: Tool, loot: boolean) => {
    const rig = new Rig(5, 8, 0, { loot });
    rig.start();
    const [guest] = rig.crew(1) as [number];
    rig.visit(guest, 0);
    rig.floors[0]!.goods.keep(tool);
    return { rig, guest, host: rig.crew(0)[0]! };
  };
  it('those that are carried are not for them, and they are told, once for every time they stop there', () => {
    for (const tool of ['thermos', 'lock', 'chair', 'clock'] as const) {
      const { rig, guest, host } = visit(tool, false);
      rig.put(guest, TOOL_SPOTS[tool]);
      rig.wait(3_000);
      expect(rig.events(guest, 'shut'), tool).toEqual([{ e: 'shut', thing: tool, why: 'guest' }]);
      expect(rig.events(host, 'shut')).toEqual([]);
      expect(rig.person(guest)).toMatchObject({ hands: null, rides: false });
      // Where it may be taken away instead, that is what happens
      const thief = visit(tool, true);
      thief.rig.put(thief.guest, TOOL_SPOTS[tool]);
      thief.rig.wait(TEAM.guest.lootMs + 2 * STEP);
      expect(thief.rig.events(thief.guest, 'shut')).toEqual([]);
      expect(thief.rig.person(thief.guest).hands).toBe(tool);
    }
  });
  it('the megaphone and the spare fuse help whoever needs help, a guest as well', () => {
    const { rig, guest } = visit('megaphone', true);
    const alarm = rig.ring(0, 'nothing');
    rig.put(guest, TOOL_SPOTS.megaphone);
    rig.wait(TEAM.guest.lootMs + 1_000);
    // They have come to help, not to take it
    expect(rig.person(guest).hands).toBeNull();
    rig.do(guest, { t: 'act', id: alarm.id, a: alarm.answer });
    expect(rig.last(guest, 'answer')).toMatchObject({ id: alarm.id, r: 'right' });

    const dark = new Rig(5, 8);
    dark.start();
    dark.until(() => dark.events(1, 'blackout').some((e) => e.is === 'on'));
    const [other] = dark.crew(1) as [number];
    dark.visit(other, 0);
    dark.floors[0]!.goods.keep('fuse');
    dark.put(other, TOOL_SPOTS.fuse);
    dark.wait(TEAM.tools.fuse.holdMs + 2 * STEP);
    expect(dark.events(1, 'blackout').at(-1)).toMatchObject({ is: 'solved' });
  });
  it('a cup for somebody who is not tired comes back with a word, and stays in the hands', () => {
    const { rig, host } = visit('lock', false);
    const mate = rig.crew(0)[1]!;
    Object.assign(rig.person(host), { hands: 'coffee' });
    Object.assign(rig.person(mate), { energy: 1 });
    rig.put(mate, FREE);
    rig.meet(host, mate, { x: 54, y: 50 });
    rig.wait(1_000);
    expect(rig.events(host, 'shut')).toEqual([{ e: 'shut', thing: 'coffee', why: 'full' }]);
    expect(rig.hands(host)).toBe('coffee');
  });
});

describe('the mugs of a floor', () => {
  it('are all good for the prank: the counter, the blue one, and one that somebody has put down', () => {
    const { x, y } = OFFICE.room.rest.front;
    for (const spot of [{ x, y }, LOOT_SPOTS.cup, { x: 50, y: 48 }]) for (let seed = 1; ; seed++) {
      const rig = new Rig(seed, 4, 0, { cats: true });
      rig.start();
      const cat = rig.crew(0).find((id) => rig.last(id, 'night')!.pranks !== undefined);
      if (cat === undefined) continue;
      const other = rig.crew(0).find((id) => id !== cat)!;
      const prank = (): number => {
        // Right at one that has been put down one would pick it up
        rig.put(cat, spot.y === 48 ? { x: spot.x + 3.5, y: spot.y } : spot);
        rig.wait(TEAM.cat.holdMs.cup);
        rig.do(cat, { t: 'prank', k: 'cup', station: null });
        return rig.last(cat, 'pranks')?.done.length ?? 0;
      };
      if (spot.y === 48) {
        // Nothing stands there yet
        expect(prank()).toBe(0);
        Object.assign(rig.person(other), { hands: 'coffee' });
        rig.put(other, spot);
        rig.do(other, { t: 'put' });
        rig.put(other, { x: 70, y: 56 });
        rig.wait(STEP);
      }
      expect(prank()).toBe(1);
      break;
    }
  });
});

describe('the intercom of the lobby', () => {
  const { zone } = LOBBY_OBJECTS.intercom;
  const spot: Point = { x: zone.x + zone.w / 2, y: zone.y + zone.h / 2 };
  const RING = TEAM.bots.line.ringMs;
  const people = (rig: Rig): number => rig.last(1, 'people')!.people.filter((p) => !p.leaving).length;
  const go = (rig: Rig, id: number, to: Point = spot): void => {
    rig.put(id, to);
    rig.do(id, { t: 'move', x: to.x, y: to.y, w: false });
    rig.wait(100);
  };
  const all = RING + TEAM.bots.line.nextMs * 4;

  it('rings first, and then they come one by one until there is a floor full of people', () => {
    const rig = new Rig(5, 2);
    go(rig, 1);
    expect(rig.last(2, 'lobby')!.ringing).toBe(true);
    rig.wait(RING - 400);
    expect(people(rig)).toBe(2);
    rig.wait(500);
    expect(people(rig)).toBe(3);
    expect(rig.last(2, 'lobby')!.ringing).toBeUndefined();
    // Picked up is picked up: whoever walks away now still gets the rest
    go(rig, 1, { x: 50, y: 60 });
    rig.wait(TEAM.bots.line.nextMs);
    expect(people(rig)).toBe(4);
    rig.wait(all);
    expect(people(rig)).toBe(4);
  });
  it('brings nobody when it is hung up before that: by a press, or by walking away', () => {
    for (const hangUp of [(rig: Rig) => rig.do(1, { t: 'buzz' }), (rig: Rig) => go(rig, 1, { x: 50, y: 60 })]) {
      const rig = new Rig(5, 2);
      go(rig, 1);
      rig.wait(RING / 2);
      hangUp(rig);
      expect(rig.last(2, 'lobby')!.ringing).toBeUndefined();
      rig.wait(all);
      expect(people(rig)).toBe(2);
    }
  });
  it('sends them home with the next press, but never just because somebody stands there', () => {
    const rig = new Rig(5, 2);
    go(rig, 1);
    rig.wait(all);
    expect(people(rig)).toBe(4);
    go(rig, 1, { x: 50, y: 60 });
    go(rig, 1);
    rig.wait(all);
    expect(people(rig)).toBe(4);
    rig.do(1, { t: 'buzz' });
    rig.wait(100);
    expect(people(rig)).toBe(2);
    expect(rig.last(2, 'lobby')!.crew).toBe(0);
    // And it can be lifted again
    rig.do(1, { t: 'buzz' });
    expect(rig.last(2, 'lobby')!.ringing).toBe(true);
  });
  it('is for whoever may start, and only from there', () => {
    const rig = new Rig(5, 2);
    go(rig, 2);
    rig.do(2, { t: 'buzz' });
    rig.do(1, { t: 'buzz' });
    rig.wait(all);
    expect(people(rig)).toBe(2);
  });
  it('is hung up when the lifts come', () => {
    const rig = new Rig(5, 2);
    for (const m of calling(2)) rig.do(1, m);
    rig.wait(COUNT_MS / 2);
    go(rig, 1);
    rig.wait(COUNT_MS / 2);
    expect(rig.room.phase).not.toBe('lobby');
    rig.wait(all);
    expect(rig.last(1, 'people')!.people.length).toBe(2);
  });
});

describe('ending it early', () => {
  it('is for whoever called the lifts, at any moment, and brings everybody to the roof without a Tam Bina', () => {
    for (const phase of ['draw', 'night', 'morning'] as const) {
      const rig = new Rig(5, 6);
      for (const m of calling(2)) rig.do(1, m);
    rig.wait(COUNT_MS);
      rig.until(() => rig.room.phase === phase);
      rig.do(2, { t: 'finish' });
      expect(rig.room.phase).toBe(phase);
      rig.do(1, { t: 'finish' });
      expect(rig.room.phase).toBe('end');
      expect(rig.last(4, 'end')).toMatchObject({ full: false, bonus: 0, cut: { by: 'Kişi 1' } });
      rig.do(1, { t: 'again' });
      expect(rig.room.phase).toBe('lobby');
    }
  });
});

describe('who may end a round', () => {
  it('is known to everybody: whoever started it, the host only while they are away, and nobody without a round', () => {
    const rig = new Rig(5, 6);
    expect(rig.last(2, 'people')).not.toHaveProperty('ender');
    rig.start();
    expect(rig.last(2, 'people')!.ender).toBe(1);
    const ender = (): number => rig.last(2, 'people')!.ender!;
    rig.room.drop(1);
    rig.wait(1_000);
    expect(ender()).toBe(rig.last(2, 'people')!.host);
    expect(ender()).not.toBe(1);
    // Somebody else has the room now, but the round is still theirs
    rig.room.join({ t: 'hello', v: PROTOCOL, name: 'Kişi 1', look: 'blue', watch: false, key: 'secret-0' }, 'x');
    rig.wait(1_000);
    expect(ender()).toBe(1);
    // As if somebody else had started it, who is not the host now
    Object.assign(rig.room, { starter: 3 });
    rig.room.drop(5);
    rig.wait(1_000);
    expect(rig.last(2, 'people')).toMatchObject({ host: 1, ender: 3 });
    rig.do(1, { t: 'finish' });
    expect(rig.room.phase).toBe('night');
    rig.do(3, { t: 'finish' });
    expect(rig.room.phase).toBe('end');
  });
});

describe('the building as everybody sees it', () => {
  it('tells of every floor who is there, what rings and how it stands, a few times a second at most', () => {
    const rig = new Rig(5, 8, 2);
    rig.start();
    const [guest] = rig.crew(1) as [number];
    rig.visit(guest, 0);
    rig.until(() => rig.alarms(0).length > 1);
    rig.wait(1000);
    const [first] = rig.all(1, 's').flatMap((m) => (m.b ? [m.b] : [])).slice(-1);
    const ids = (floor: number): number[] => first![floor]!.who.map(([id]) => id);
    expect(ids(0)).toContain(guest);
    expect(ids(1)).not.toContain(guest);
    expect(first![0]!.rings.map(([station]) => OFFICE.room.stations[station]!.id)).toEqual(rig.alarms(0).map((i) => i.station));
    for (const [, x] of first!.flatMap((f) => f.who)) expect(x % TEAM.briefStep).toBe(0);
    // Whatever happens, what is not urgent does not come more often than that
    const beats = rig.all(1, 's').filter((m) => m.b).map((m) => [m.now, JSON.stringify(m.b!.map((f) => [f.alive, f.help, f.chain, f.danger, f.who.map(([id]) => id)]))] as const);
    for (let i = 1; i < beats.length; i++) if (beats[i]![1] === beats[i - 1]![1]) expect(beats[i]![0] - beats[i - 1]![0]).toBeGreaterThanOrEqual(TEAM.briefMs);
  });
});

describe('what other floors see of a hidden cat', () => {
  it('is somebody who stands about: working is only who stands at a station that rings, and no hands', () => {
    const rig = new Rig(5, 8);
    rig.start();
    const [a, b, c] = rig.crew(0) as [number, number, number];
    const alarm = rig.ring(0, 'nothing');
    const quiet = OFFICE.room.stations.find((s) => !rig.alarms(0).some((i) => i.station === s.id))!;
    rig.put(a, front(alarm.station));
    // Where fur is left behind
    rig.put(b, quiet.front);
    rig.put(c, FREE);
    Object.assign(rig.person(c), { hands: 'spare' });
    rig.wait(TEAM.briefMs + STEP);
    const brief = rig.all(rig.crew(1)[0]!, 's').flatMap((m) => (m.b ? [m.b] : [])).at(-1)![0]!;
    const seen = (id: number) => brief.who.find((w) => w[0] === id)!;
    expect(seen(a)[2]).toBe(1);
    if (!rig.alarms(0).some((i) => i.station === quiet.id)) expect(seen(b)[2]).toBe(0);
    expect(seen(c)).toEqual([c, 52, 0]);
    expect(JSON.stringify(brief)).not.toMatch(/spare|hands/);
  });
  it('and in the basement who is there, and whose switch they hold', () => {
    const rig = new Rig(5, 8);
    rig.start();
    rig.until(() => rig.events(1, 'blackout').some((e) => e.is === 'on'));
    const [a, b] = rig.crew(0) as [number, number];
    for (const id of [a, b]) {
      rig.put(id, OFFICE_ELEVATOR);
      rig.do(id, { t: 'ride', to: -2 });
    }
    rig.wait(TEAM.ride.ms + 2 * STEP);
    rig.put(a, BASEMENT_ROOM.switches[0]!);
    rig.wait(TEAM.briefMs + STEP);
    const dark = rig.all(rig.crew(1)[0]!, 's').flatMap((m) => (m.x ? [m.x] : [])).at(-1)!;
    expect(dark.held).toEqual([true, false]);
    expect(dark.down.map(([id, , floor]) => [id, floor]).sort()).toEqual([[a, 0], [b, -1]].sort());
  });
});

describe('the switch for looting', () => {
  it('is the host\'s, in the lobby, and kept with the room', () => {
    const rig = new Rig(5, 3);
    rig.do(2, { t: 'loot', on: false });
    expect(rig.last(1, 'lobby')!.loot).toBe(true);
    rig.do(1, { t: 'loot', on: false });
    expect(rig.last(2, 'lobby')!.loot).toBe(false);
    expect(rig.room.save()!.room.loot).toBe(false);
    rig.start();
    rig.do(1, { t: 'loot', on: true });
    expect((rig.room as unknown as { loot: boolean }).loot).toBe(false);
  });
});

describe('nothing a client sends', () => {
  it('casts a vote, purrs, or names a thing that does not exist', () => {
    for (const m of [{ t: 'vote', n: 1 }, { t: 'accuse', who: 2 }, { t: 'purr', on: true }]) expect(decodeClient(JSON.stringify(m))).toEqual({ ok: false, why: 'retired' });
    for (const m of [{ t: 'hide', thing: 'megaphone' }, { t: 'hide' }, { t: 'loot', on: 1 }, { t: 'emote', k: 'meow' }]) {
      expect(decodeClient(JSON.stringify(m)), JSON.stringify(m)).toEqual({ ok: false, why: 'broken' });
    }
    expect(decodeClient(JSON.stringify({ t: 'hide', thing: 'cup', station: 'x' }))).toEqual({ ok: true, message: { t: 'hide', thing: 'cup' } });
    expect(decodeClient(JSON.stringify({ t: 'finish', now: true }))).toEqual({ ok: true, message: { t: 'finish' } });
  });
  it('decides a loot, a catch or a tool: only where they stand and for how long', () => {
    const rig = new Rig(5, 8);
    rig.start();
    const [guest] = rig.crew(1) as [number];
    rig.visit(guest, 0);
    rig.put(guest, { x: 40, y: 60 });
    // Says over and over that it is at the cup, as fast as it can, and is walked there no faster than anybody
    let steps = 0;
    while (rig.person(guest).loot === null && steps < 200) {
      rig.do(guest, { t: 'move', ...LOOT_SPOTS.cup, w: false });
      rig.do(guest, { t: 'hide', thing: 'cup' });
      rig.wait(STEP);
      steps += 1;
    }
    expect(steps * STEP).toBeGreaterThan(TEAM.guest.lootMs + 500);
    rig.do(guest, { t: 'ride', to: 1 });
    expect(rig.person(guest).leaving).toBeNull();
  });
  it('and every thing has its number', () => {
    expect(new Set(THINGS).size).toBe(THINGS.length);
    THINGS.forEach((thing, i) => expect(handsOf((i << 10) | DOT.walking | DOT.riding)).toBe(thing));
  });
});
export type { AlarmInfo };

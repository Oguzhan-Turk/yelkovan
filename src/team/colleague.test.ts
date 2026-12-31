import { describe, expect, it } from 'vitest';
import { TEAM_BOTS } from '../content/team-bots';
import { distance, type Point } from '../engine';
import { cleanName } from '../meta/challenge';
import { decodeWear, openParts } from '../meta/wardrobe';
import { lobbyLife, type Guest, type LobbyLife } from '../ui/team-art/lobby-life';
import { COWORKERS, PEOPLE } from './bot';
import { LOBBY_DOOR } from './building';
import { clothesOf, nameOf, skillOf } from './colleague';
import { floorsFor, TEAM } from './config';
import { buildGazette, tableText } from './gazette';
import { RoomHost, type SavedSeat } from './host';
import { NEW_FUN, stepFun, untilFun } from './lobby-fun';
import { LOBBY_OBJECTS, LOBBY_OBSTACLES, within } from './lobby-objects';
import { DOT, decodeClient, encodeClient, encodeServer, PROTOCOL, type PersonInfo, type ServerMessage } from './protocol';
import { readRecord, seasonOf, writeRecord } from './record';
import { isInside } from './route';
import { COUNT_MS, Party } from './testing';
import type { MemoryTransport } from './transport';

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;

/** A party in which everything the real people hear is written down. */
class Evening extends Party {
  readonly heard: ServerMessage[][] = [];
  constructor(seed: number, players: number, cats = 0, options: ConstructorParameters<typeof Party>[4] = {}) {
    super(seed, 0, 0, PEOPLE.usual, options);
    const connect = this.network.connect.bind(this.network);
    this.network.connect = () => {
      const transport = connect();
      let { onMessage } = transport;
      const mine: ServerMessage[] = [];
      this.heard.push(mine);
      return Object.defineProperty(transport, 'onMessage', { get: () => onMessage, set: (then: typeof onMessage) => { onMessage = (m) => { mine.push(structuredClone(m)); then(m); }; } }) as MemoryTransport;
    };
    for (let i = 0; i < players + cats; i++) this.add(i >= players);
  }
  all<T extends ServerMessage['t']>(who: number, t: T): Of<T>[] {
    return this.heard[who]!.filter((m): m is Of<T> => m.t === t);
  }
  last<T extends ServerMessage['t']>(who: number, t: T): Of<T> | undefined {
    return this.all(who, t).at(-1);
  }
  /** As the first one sees it. */
  get people(): readonly PersonInfo[] {
    return this.last(0, 'people')!.people;
  }
  get mates(): readonly PersonInfo[] {
    return this.people.filter((p) => p.bot && !p.leaving);
  }
  wait(ms: number): void {
    for (let i = 0; i < ms; i += TEAM.stepMs) this.network.advance(TEAM.stepMs);
  }
}
const today = { today: () => 8 };

describe('calling co-workers', () => {
  it('fills the building up to a number of people, and they come in the order of the list', () => {
    const e = new Evening(1, 1);
    e.call(4);
    e.wait(200);
    expect(e.mates.map((p) => p.name)).toEqual(TEAM_BOTS.names.slice(0, 3));
    expect(e.last(0, 'lobby')!.crew).toBe(4);
    e.call(12);
    e.wait(200);
    expect(e.mates).toHaveLength(11);
    e.call(0);
    e.wait(200);
    expect(e.mates).toEqual([]);
    e.wait(12_000);
    expect(e.people).toHaveLength(1);
  });

  it('gives every floor four people at most', () => {
    for (const size of TEAM.bots.sizes) expect(size / floorsFor(size)).toBeLessThanOrEqual(4);
    expect(Math.max(...TEAM.bots.sizes)).toBeLessThanOrEqual(TEAM.maxPlayers);
  });

  it('makes room for real people: the last one who came leaves by the lift, and comes back when they go', () => {
    const e = new Evening(1, 1);
    e.call(4);
    e.wait(6_000);
    e.add();
    e.wait(200);
    const leaving = e.people.find((p) => p.leaving)!;
    expect(leaving.name).toBe(TEAM_BOTS.names[2]);
    expect(e.mates).toHaveLength(2);
    e.wait(10_000);
    expect(e.people).toHaveLength(4);
    expect(e.people.some((p) => p.leaving)).toBe(false);
    // More real people than asked for need no co-workers, and nobody is turned away
    for (let i = 0; i < 4; i++) e.add();
    e.wait(10_000);
    expect(e.people.map((p) => p.bot === true)).toEqual(Array(6).fill(false));
    e.transports.slice(2).forEach((t) => t.close());
    e.wait(TEAM.awayMs + 1000);
    expect(e.people).toHaveLength(4);
    expect(e.mates.map((p) => p.name)).toEqual(TEAM_BOTS.names.slice(0, 2));
  });

  it('never keeps a real person out, also in a building full of them', () => {
    const e = new Evening(2, 1);
    e.call(16);
    for (let i = 1; i < TEAM.maxPlayers; i++) e.add();
    e.wait(12_000);
    expect(e.people).toHaveLength(TEAM.maxPlayers);
    expect(e.people.some((p) => p.watch || p.bot)).toBe(false);
  });

  it('is for the host, between two rounds, and only so often', () => {
    const e = new Evening(1, 2);
    e.transports[1]!.send({ t: 'crew', n: 8 });
    e.wait(200);
    expect(e.mates).toEqual([]);
    const { burst } = TEAM.bots.calls;
    const said: (number | undefined)[] = [];
    for (let i = 0; i < burst + 6; i++) {
      e.call(i % 2 ? 4 : 8);
      said.push(e.last(0, 'lobby')!.crew);
    }
    // Whoever is refused hears how it is, and nothing has changed
    expect(new Set(said.slice(0, burst)).size).toBe(2);
    expect(new Set(said.slice(burst - 1)).size).toBe(1);
    expect(e.people.length).toBeLessThan(20);
    e.play(2);
    const { length } = e.all(0, 'lobby');
    e.wait(20_000);
    e.call(12);
    expect(e.all(0, 'lobby')).toHaveLength(length);
  });

  it('takes no other number than those on the board', () => {
    const read = (n: unknown): boolean => decodeClient(JSON.stringify({ t: 'crew', n })).ok;
    for (const n of [0, ...TEAM.bots.sizes]) expect(read(n), String(n)).toBe(true);
    for (const n of [1, 5, 13, 20, 400, -4, 4.5, '4', null, undefined]) expect(read(n), String(n)).toBe(false);
  });

  it('nobody can be sent out or given the building who is not real', () => {
    const e = new Evening(1, 1, 0, today);
    e.call(4);
    e.wait(200);
    const { id } = e.mates[0]!;
    e.transports[0]!.send({ t: 'kick', id });
    e.transports[0]!.send({ t: 'pass', id });
    e.wait(500);
    expect(e.mates).toHaveLength(3);
    expect(e.last(0, 'people')!.people[0]!.owner).toBe(true);
    expect(e.last(0, 'people')!.host).toBe(e.bots[0]!.id);
  });
});

describe('who they are', () => {
  it('names fit where names go, and go on with a number', () => {
    for (const name of TEAM_BOTS.names) expect(cleanName(name)).toBe(name);
    expect(nameOf(0)).toBe('Gececi');
    expect(nameOf(TEAM_BOTS.names.length + 1)).toBe('Stajyer 2');
    const all = Array.from({ length: Math.max(...TEAM.bots.sizes) - 1 }, (_, n) => nameOf(n));
    expect(new Set(all).size).toBe(all.length);
    for (const name of all) expect(cleanName(name)).toBe(name);
  });

  it('wear what everybody has, always the same, and not all the same', () => {
    const looks = TEAM_BOTS.names.map(clothesOf);
    expect(TEAM_BOTS.names.map(clothesOf)).toEqual(looks);
    for (const { look, wear } of looks) {
      expect(openParts('look', []).map((p) => p.id)).toContain(look);
      const { head, ...rest } = decodeWear(wear);
      expect([null, ...openParts('head', []).map((p) => p.id)]).toContain(head);
      expect(Object.values(rest).every((part) => part === null)).toBe(true);
    }
    expect(new Set(looks.map((l) => JSON.stringify(l))).size).toBeGreaterThan(4);
  });

  it('come as one of each kind in every four, in another order from evening to evening', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const four = [0, 1, 2, 3].map((n) => COWORKERS.indexOf(skillOf(seed, n)));
      expect([...four].sort()).toEqual([0, 1, 2, 3]);
      expect(four).toEqual([0, 1, 2, 3].map((n) => COWORKERS.indexOf(skillOf(seed, n))));
      orders.add(four.join());
    }
    expect(orders.size).toBeGreaterThan(8);
  });
});

describe('in the lobby', () => {
  it('they come in by the door to the town, walk around the furniture, and use it', () => {
    expect(distance(LOBBY_DOOR, LOBBY_OBJECTS.wayOut.front())).toBeLessThan(1);
    const e = new Evening(5, 1);
    e.call(8);
    const used = new Set<string>();
    let walks = 0;
    for (let i = 0; i < 80 * 8; i++) {
      e.wait(TEAM.stepMs);
      const mates = new Set(e.mates.map((p) => p.id));
      for (const [id, x, y, , flags] of e.last(0, 's')?.p ?? []) {
        if (!mates.has(id)) continue;
        walks += flags & 1;
        expect(LOBBY_OBSTACLES.some((o) => isInside({ x, y }, { x: o.x + 0.2, y: o.y + 0.2, w: o.w - 0.4, h: o.h - 0.4 })), `${x} ${y}`).toBe(false);
        if (flags & 1) continue;
        for (const thing of ['sofa', 'secondSofa', 'vending', 'bell'] as const) if (within({ x, y }, LOBBY_OBJECTS[thing].zone)) used.add(thing);
      }
    }
    expect(walks).toBeGreaterThan(100);
    expect(used.size).toBeGreaterThanOrEqual(3);
  });

  it('they settle down when nobody real does anything, so the room can sleep, and get up again', () => {
    const e = new Evening(5, 1);
    e.call(8);
    e.wait(5_000);
    expect(e.host.wait).not.toBeNull();
    e.wait(TEAM.bots.lobbyMs + 15_000);
    expect(e.host.wait).toBeNull();
    const { ticks } = e.network.traffic;
    e.wait(600_000);
    expect(e.network.traffic.ticks).toBe(ticks);
    e.transports[0]!.send({ t: 'move', x: 50, y: 60, w: false });
    expect(e.host.wait).not.toBeNull();
    const before = e.all(0, 's').length;
    e.wait(20_000);
    expect(e.all(0, 's').length).toBeGreaterThan(before + 20);
  });

  it('never keep a building awake that somebody only pokes now and then, and go home when their day is over', () => {
    const awakeWith = (crew: number): { hours: number; crews: number[]; e: Evening } => {
      const e = new Evening(5, 1, 0, today);
      if (crew > 0) e.call(crew);
      let [awake, busyUntil] = [0, 10_000];
      const crews: number[] = [];
      // Eighty minutes, less than an evening lasts; the object sleeps ten seconds after the last event without a timer
      for (let ms = 0; ms < 80 * 60_000; ms += TEAM.stepMs) {
        if (ms % 40_000 === 0) {
          e.transports[0]!.send({ t: 'emote', k: 'ok' });
          busyUntil = ms + 10_000;
        }
        if (e.host.wait !== null || ms < busyUntil) awake += TEAM.stepMs;
        e.network.advance(TEAM.stepMs);
        crews.push(e.last(0, 'lobby')!.crew ?? 0);
      }
      return { hours: awake / 3_600_000, crews, e };
    };
    const [alone, together] = [awakeWith(0), awakeWith(4)];
    expect(together.hours - alone.hours).toBeLessThan((TEAM.bots.alone.minutes + 2) / 60);
    expect(together.crews.at(-1)).toBe(0);
    const { e } = together;
    expect(e.mates).toEqual([]);
    // Not again today, whatever is pressed; the building remembers it beyond this evening
    e.call(8);
    e.wait(500);
    expect(e.mates).toEqual([]);
    expect(e.last(0, 'lobby')!.crew).toBe(0);
    const { record, damaged } = readRecord(writeRecord(e.host.record), { dice: 1, day: 8 });
    expect(damaged).toBe(false);
    for (const [day, mates] of [[8, 0], [9, 3]] as const) {
      const next = new Evening(6, 1, 0, { record, today: () => day });
      next.call(4);
      next.wait(500);
      expect(next.mates).toHaveLength(mates);
    }
  });

  it('do not lose their day to somebody who plays', () => {
    const e = new Evening(5, 1, 0, today);
    e.call(4);
    for (let round = 0; round < 4; round++) {
      for (let i = 0; i < 60; i++) {
        e.transports[0]!.send({ t: 'move', x: 30 + (i % 20), y: 60, w: false });
        e.wait(1_000);
      }
      e.play(2);
      e.bots[0]!.again();
    }
    expect(e.host.record.alone?.minutes ?? 0).toBeLessThan(2);
  });

  it('survive a sleep where they were, and carry little', () => {
    const e = new Evening(5, 2);
    e.call(16);
    e.wait(TEAM.bots.lobbyMs + 15_000);
    const seats = e.host.save()!;
    const [seat] = [...seats.values()];
    expect(JSON.stringify(seat).length).toBeLessThan(3_000);
    const woken = RoomHost.restore({ seed: 99, newKey: () => 'test-key-new' }, new Map<never, SavedSeat>([...seats] as never), 5e6);
    expect((woken.save()!.values().next().value as SavedSeat).room.bots).toEqual(seat!.room.bots);
    expect(seat!.room.bots).toHaveLength(14);
    expect(seat!.room.crew).toBe(16);
  });

  it('are gone with the last real person, like an evening without them', () => {
    const e = new Evening(5, 1);
    e.call(8);
    e.wait(3_000);
    e.transports[0]!.close();
    e.wait(TEAM.emptyGraceMs + 1000);
    expect(e.host.closed).toBe(true);
    expect(e.host.wait).toBeNull();
  });
});

/** An evening in the lobby, seen the way a screen sees it. */
class Lobby extends Evening {
  private readonly steps = new Map<number, { at: string; since: number }>();
  life!: LobbyLife;
  constructor(seed: number, size: number, private readonly spot: Point, players = 1) {
    super(seed, players);
    this.call(size);
  }
  get now(): number {
    return this.last(0, 's')!.now;
  }
  get dots(): Of<'s'>['p'] {
    return this.last(0, 's') && this.heard[0]!.filter((m): m is Of<'s'> => m.t === 's' && m.p !== undefined).at(-1)?.p;
  }
  at(id: number): Point {
    const dot = this.dots!.find((d) => d[0] === id)!;
    return { x: dot[1], y: dot[2] };
  }
  get pager(): Of<'fun'>['pager'] {
    return this.last(0, 'fun')!.pager;
  }
  /** The first one walks there by the shortest way, or stays; the others live their lives. */
  go(goal: Point, who = 0): void {
    const id = this.bots[who]!.id;
    const from = this.at(id);
    const away = distance(from, goal);
    const share = Math.min(1, (TEAM.lobby.speed * TEAM.stepMs) / 1000 / Math.max(away, 0.001));
    this.transports[who]!.send({ t: 'move', x: from.x + (goal.x - from.x) * share, y: from.y + (goal.y - from.y) * share, w: away > 0.3 });
  }
  /** `each` returns true to stop. */
  live(seconds: number, each: () => boolean | void = () => {}): number {
    for (let ms = 0; ms < seconds * 1000; ms += TEAM.stepMs) {
      // Somebody who looks on, without doing anything
      if (ms % 5_000 === 0) this.transports[0]!.send({ t: 'shy', on: false });
      this.wait(TEAM.stepMs);
      if (!this.last(0, 's')) continue;
      const guests = this.dots!.map(([id, x, y, , flags]): Guest => {
        const at = `${x} ${y}`;
        if (this.steps.get(id)?.at !== at) this.steps.set(id, { at, since: this.now });
        const info = this.people.find((p) => p.id === id);
        return { id, name: info?.name ?? '', at: { x, y }, still: flags & (DOT.fresh | DOT.walking) ? 0 : (this.network.now - this.steps.get(id)!.since) / 1000, ...(info?.bot ? { bot: true } : {}) };
      });
      this.life = lobbyLife(guests, { fun: this.last(0, 'fun') ?? null, present: this.people.filter((p) => !p.bot).length, now: this.network.now });
      if (each()) return ms / 1000;
    }
    return seconds;
  }
  settle(): void {
    this.live(1);
    this.live(6, () => this.go(this.spot));
  }
}
const FAR: Point = { x: 57, y: 80 };
const DESK = LOBBY_OBJECTS.pager.front();

describe('the phone of the watch among co-workers', () => {
  /** The real player walks to the reception and picks it up. */
  const armed = (seed: number, size = 4): Lobby => {
    const l = new Lobby(seed, size, { x: 45, y: 48 });
    l.settle();
    expect(l.live(20, () => { l.go(DESK); return l.pager !== null; })).toBeLessThan(20);
    expect(l.pager!.by).toBe(l.bots[0]!.id);
    return l;
  };
  /** After the nearest of them, until it is theirs. */
  const chase = (l: Lobby): number => l.live(60, () => {
    const me = l.at(l.bots[0]!.id);
    const [near] = l.mates.map((p) => l.at(p.id)).sort((a, b) => distance(a, me) - distance(b, me));
    l.go(near!);
    return l.pager?.by !== l.bots[0]!.id;
  });

  it('is never picked up by one of them, wherever they stand', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const l = new Lobby(seed, 12, FAR);
      l.live(180, () => { expect(l.pager).toBeNull(); });
    }
    const stands = { id: 7, at: DESK, walking: false, still: 0, fresh: false, bot: true };
    expect(stepFun(NEW_FUN, [stands], 60_000).pager).toBeNull();
    expect(untilFun(NEW_FUN, [stands], 0)).toBeNull();
  });

  it('can be handed to one of them, although they get out of the way', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const l = armed(seed);
      expect(chase(l)).toBeLessThan(25);
      expect(l.mates.map((p) => p.id)).toContain(l.pager!.by);
    }
    // One that stands in reach does not wait for it
    const l = armed(6, 8);
    const before = l.mates.map((p) => l.at(p.id));
    l.live(6, () => { l.go({ x: 50, y: 60 }); });
    expect(l.mates.filter((p, i) => distance(l.at(p.id), before[i]!) > 3).length).toBeGreaterThan(0);
  });

  it('comes back to the only real person, who is worth more than somebody near', () => {
    let back = 0;
    let direct = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const l = armed(seed, 4);
      chase(l);
      const me = l.bots[0]!.id;
      const first = l.pager!.by;
      const hands = [first];
      // Stands there and waits
      l.live(40, () => {
        if (l.pager && l.pager.by !== hands.at(-1)) hands.push(l.pager.by);
        return l.pager?.by === me;
      });
      if (hands.at(-1) !== me) continue;
      back += 1;
      if (hands.length === 2) direct += 1;
    }
    expect(back).toBeGreaterThanOrEqual(5);
    // Whoever got it from them runs after somebody else, and at most into them on the way
    expect(direct).toBeLessThanOrEqual(2);
  });

  it('is put back when it has only gone round among themselves, and when nobody is looking', () => {
    const l = armed(3, 8);
    chase(l);
    // Away for a coffee: nobody real is left to run after
    l.add();
    l.transports[0]!.close();
    let handed = 0;
    let last = -1;
    const told = (): Of<'fun'> => l.last(1, 'fun')!;
    for (let i = 0; i < 90 * 8 && told().pager; i++) {
      l.wait(TEAM.stepMs);
      if (i % 40 === 0) l.transports[1]!.send({ t: 'role', watch: true });
      if (told().pager && told().pager!.since !== last) [handed, last] = [handed + 1, told().pager!.since];
    }
    expect(told().pager).toBeNull();
    expect(handed).toBeLessThanOrEqual(TEAM.bots.pager.passes + 3);

    const quiet = armed(4);
    chase(quiet);
    quiet.wait(TEAM.bots.lobbyMs + TEAM.lobby.pager.idleMs + 60_000);
    expect(quiet.pager).toBeNull();
    expect(quiet.host.wait).toBeNull();
  });

  it('in the hand of one of them when the lifts come is no news', () => {
    const l = armed(2);
    chase(l);
    expect(l.mates.map((p) => p.id)).toContain(l.pager!.by);
    l.play(2);
    for (const m of l.heard[0]!) if (m.t === 'night' || m.t === 'end') expect(m).not.toHaveProperty('pager');
    const own = armed(2);
    own.play(2);
    expect(own.last(0, 'end')!.pager).toBe(own.bots[0]!.id);
  });
});

describe('the things in the lobby', () => {
  it('keep a room of co-workers calm: no word twice, no dance, no commotion, and slices left', () => {
    for (const [seed, size] of [[1, 16], [2, 12], [3, 8], [4, 16]] as const) {
      const l = new Lobby(seed, size, FAR);
      l.settle();
      const said: string[] = [];
      let before: readonly string[] = [];
      l.live(420, () => {
        const { life } = l;
        const now = [...life.doing.values()].flatMap((d) => d.says?.text ?? []).concat(life.fish.says?.text ?? [], life.board?.text ?? []);
        said.push(...now.filter((t) => !before.includes(t)));
        before = now;
        expect(life.emblem.party).toBeNull();
        expect(life.vending.stuck ?? life.vending.spill).toBeNull();
        expect(life.bell.gone).toBe(false);
      });
      expect(new Set(said).size, said.join()).toBe(said.length);
      expect(l.last(0, 'fun')!.slices).toBeGreaterThanOrEqual(TEAM.lobby.slices - 1);
    }
  });

  it('are used, also those that are new', () => {
    const l = new Lobby(3, 16, FAR);
    l.settle();
    const used = new Set<string>();
    l.live(420, () => {
      const { life } = l;
      for (const d of life.doing.values()) for (const what of ['sitting', 'snack', 'slice', 'umbrella'] as const) if (d[what]) used.add(what);
      if (life.fish.mood !== 'free') used.add('fish');
    });
    expect([...used].sort()).toEqual(['fish', 'sitting', 'slice', 'snack', 'umbrella']);
  });

  it('are no fun alone: somebody real gets company on the emblem, and the party is about them', () => {
    let danced = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const l = new Lobby(seed, 4, { x: 49, y: 65 });
      l.settle();
      const seconds = l.live(60, () => l.life.emblem.party !== null);
      if (seconds === 60) continue;
      danced += 1;
      expect(l.life.emblem.everyone).toBe(true);
    }
    expect(danced).toBeGreaterThanOrEqual(5);
  });

  it('and under the umbrella, and at the fish', () => {
    const umbrella = new Lobby(2, 8, LOBBY_OBJECTS.umbrellas.front());
    umbrella.settle();
    expect(umbrella.live(90, () => [...umbrella.life.doing.values()].some((d) => d.umbrella === 'shared'))).toBeLessThan(90);
    const fish = new Lobby(3, 8, { x: 73, y: 85 });
    // Around the plant by the door
    fish.live(1);
    fish.live(4, () => fish.go({ x: 72, y: 78 }));
    fish.live(3, () => fish.go({ x: 73, y: 85 }));
    expect(fish.live(90, () => fish.life.fish.mood === 'shuttle')).toBeLessThan(90);
  });

  it('do not take a co-worker for everybody, or for a missing one', () => {
    const on = (id: number, x: number, bot = false): Guest => ({ id, name: 'x', at: { x, y: 65 }, still: 3, ...(bot ? { bot } : {}) });
    const party = (...guests: Guest[]) => lobbyLife(guests, { fun: null, present: 2, now: 0 }).emblem;
    expect(party(on(1, 45), on(2, 49, true), on(3, 53, true))).toMatchObject({ everyone: false, count: 3 });
    expect(party(on(1, 45), on(2, 49), on(3, 53, true))).toMatchObject({ everyone: true });
  });
});

describe('a round with one real player', () => {
  it('starts only with co-workers', () => {
    const e = new Evening(3, 1);
    e.bots[0]!.start(2);
    expect(e.host.phase).toBe('lobby');
    expect(e.last(0, 'note')!.k).toBe('too-few');
    e.call(4);
    e.bots[0]!.start(2);
    e.wait(COUNT_MS + TEAM.stepMs);
    expect(e.host.phase).toBe('draw');
  });

  it('does not start for somebody who only wants to watch', () => {
    const e = new Evening(3, 0, 1);
    e.call(4);
    e.wait(200);
    expect(e.mates).toHaveLength(4);
    e.bots[0]!.start(2);
    expect(e.host.phase).toBe('lobby');
  });

  it('fills the places of those who are away when the lifts come', () => {
    const e = new Evening(3, 2);
    e.call(4);
    e.transports[1]!.close();
    e.bots[0]!.start(2);
    e.wait(COUNT_MS + TEAM.stepMs);
    expect(e.people.filter((p) => p.bot)).toHaveLength(3);
    expect(e.people.filter((p) => p.home !== null)).toHaveLength(4);
  });

  it('is the same again with the same seed', () => {
    const play = (): string => {
      const e = new Evening(11, 1, 0, today);
      e.call(8);
      e.wait(4_000);
      e.play(2);
      return JSON.stringify(e.heard);
    };
    expect(play()).toBe(play());
  });

  it('stops when the real player does nothing, however busy the others are', () => {
    const e = new Evening(3, 1);
    e.call(4);
    e.bots[0]!.start(3);
    e.bots[0]!.idle = true;
    e.until(() => e.host.phase === 'end', () => {}, TEAM.noddedOffMs / 1000 + 30);
    expect(e.bots[0]!.end!.asleep).toBe(true);
    expect(e.host.wait).toBeNull();
  });

  it('stands still when they are gone, and ends', () => {
    const e = new Evening(3, 1);
    e.call(8);
    e.bots[0]!.start(3);
    e.until(() => e.host.phase === 'night');
    e.wait(5_000);
    e.transports[0]!.close();
    const { ticks } = e.network.traffic;
    e.wait(TEAM.emptyGraceMs + 1000);
    expect(e.network.traffic.ticks - ticks).toBeLessThanOrEqual(2);
    expect(e.host.closed).toBe(true);
  });

  it('gives no points for the season and no cup, but a photo, a visit and an issue of the paper', () => {
    const e = new Evening(4, 1, 0, today);
    e.call(4);
    e.play(2);
    const end = e.last(0, 'end')!;
    expect(end.solo).toBe(true);
    const { record } = e.host;
    expect(record).toMatchObject({ rounds: 1, full: 0, weeks: 1 });
    expect(seasonOf(record, null).rows).toEqual([]);
    expect(record.people.map((p) => [p.name, p.visits])).toEqual([['Oyuncu 1', 1]]);
    expect(record.photos[0]).toMatchObject({ solo: true });
    expect(record.photos[0]!.people.filter((p) => p.bot)).toHaveLength(3);
    // And so it is read again
    expect(readRecord(writeRecord(record), { dice: 1, day: 8 })).toEqual({ record, damaged: false });
    // Their own numbers they get all the same
    expect(e.last(0, 'own')!.numbers.solved).toBeGreaterThan(0);
  });
});

describe('a round with two real players and co-workers', () => {
  it('counts for the two, and for nobody else', () => {
    const e = new Evening(4, 2, 0, today);
    e.call(4);
    e.play(2);
    expect(e.last(0, 'end')!.solo).toBeUndefined();
    const { rows } = seasonOf(e.host.record, null);
    expect(rows.map((r) => r[1]).sort()).toEqual(['Oyuncu 1', 'Oyuncu 2']);
    expect(rows.every((r) => r[2] === 1)).toBe(true);
    expect(e.host.record.people).toHaveLength(2);
  });

  it('is still one person alone when both are the same', () => {
    const e = new Evening(4, 1, 0, today);
    const [who] = [e.host.record.owner!];
    const second = e.network.connect();
    second.send({ t: 'hello', v: PROTOCOL, name: 'Yine Ben', look: 'blue', watch: false, key: null, who });
    e.call(4);
    e.play(2);
    expect(e.last(0, 'end')!.solo).toBe(true);
    expect(seasonOf(e.host.record, null).rows).toEqual([]);
  });
});

describe('the gazette', () => {
  const ends = Array.from({ length: 6 }, (_, i) => {
    const e = new Evening(30 + i, i % 2 ? 3 : 1, 0, today);
    e.call(8);
    e.play(2);
    return e.last(0, 'end')!;
  });

  it('has no story about a co-worker, only one about all of them', () => {
    let stories = 0;
    for (const end of ends) {
      const page = buildGazette(end)!;
      const real = end.people.filter((p) => !p.bot).map((p) => p.id);
      for (const s of page.stories) expect(real).toContain(s.id);
      stories += page.stories.length;
      const bots = end.people.length - real.length;
      expect(page.mates!.head).toBe(TEAM_BOTS.gazette.filler.head);
      expect(page.mates!.sub).toContain(`${bots} mesai arkadaşı`);
    }
    expect(stories).toBeGreaterThan(3);
  });

  it('never says of somebody that they did the most when a co-worker did', () => {
    for (const end of ends) for (const s of buildGazette(end)!.stories) {
      if (s.stat === 'idle') continue;
      const { stat } = s;
      const own = end.people.find((p) => p.id === s.id)!.numbers![stat];
      expect(Math.max(...end.people.map((p) => p.numbers![stat]))).toBe(own);
    }
  });

  it('marks them in the roll, also in the one for a spreadsheet', () => {
    const page = buildGazette(ends[0]!)!;
    expect(page.table.filter((r) => r.bot)).toHaveLength(7);
    expect(tableText(page, 'x', 'y').split(`(${TEAM_BOTS.mark})`)).toHaveLength(8);
  });
});

describe('the seed of the room', () => {
  interface Inside {
    room: { newKey: () => string; minds: Map<number, { prowls: unknown; skill: unknown; whims: () => number; rng: () => number }> };
  }
  /** What co-workers do in an evening with this seed, while the room's secret is another one. */
  function evening(seed: number, secret: string) {
    const e = new Evening(seed, 1);
    const { room } = e.host as unknown as Inside;
    room.newKey = () => secret;
    e.call(8);
    const spots: string[] = [];
    for (let i = 0; i < 20 * 8; i++) {
      e.wait(TEAM.stepMs);
      const mates = new Set(e.mates.map((p) => p.id));
      for (const [id, x, y, , flags] of e.last(0, 's')?.p ?? []) if (mates.has(id) && !(flags & 1) && i > 60) spots.push(`${id} ${x} ${y}`);
    }
    e.bots[0]!.start(2);
    e.wait(COUNT_MS + TEAM.stepMs);
    const minds = [...room.minds.values()].map((m) => ({ skill: m.skill, whims: [m.whims(), m.whims()], work: [m.rng(), m.rng()] }));
    return { spots: [...new Set(spots)], minds };
  }

  it('tells nobody where they sit, how good they are or what they are up to: every die has the secret in it', () => {
    const [one, other, again] = [evening(7, 'one-secret'), evening(7, 'another-secret'), evening(7, 'one-secret')];
    expect(again).toEqual(one);
    expect(one.spots.length).toBeGreaterThan(4);
    expect(one.spots.filter((s) => other.spots.includes(s))).toEqual([]);
    for (const [i, mind] of one.minds.entries()) for (const kind of ['whims', 'work'] as const) expect(mind[kind]).not.toEqual(other.minds[i]![kind]);
    expect(one.minds.map((m) => m.skill)).not.toEqual(other.minds.map((m) => m.skill));
  });

  it('nor does one die give away another', () => {
    for (const { whims, work } of evening(7, 'one-secret').minds) expect(whims).not.toEqual(work);
  });

  it('and nobody is ever told the secret', () => {
    const e = new Evening(7, 1);
    (e.host as unknown as Inside).room.newKey = () => 'the-secret-of-the-room';
    e.call(4);
    e.play(2);
    expect(JSON.stringify(e.heard)).not.toContain('the-secret');
  });
});

describe('the hidden cat among them', () => {
  /** Rounds of two real people and two co-workers. */
  const evenings = Array.from({ length: 14 }, (_, i) => {
    const e = new Evening(200 + i, 2);
    e.call(4);
    e.play(3);
    return e;
  });
  const verdicts = evenings.flatMap((e) => e.all(0, 'verdict'));

  it('can be one of them or one of the real people, and the co-workers vote', () => {
    expect(verdicts.filter((v) => v.cat?.bot).length).toBeGreaterThan(4);
    expect(verdicts.filter((v) => v.cat && !v.cat.bot).length).toBeGreaterThan(4);
    // Whoever stands apart when time is up has said nothing; most of them get to somebody
    const cast = verdicts.filter((v) => v.counts.length > 0).map((v) => v.counts.reduce((sum, [, n]) => sum + n, 0));
    expect(Math.max(...cast)).toBeLessThanOrEqual(4);
    expect(cast.reduce((a, b) => a + b, 0) / cast.length).toBeGreaterThan(3.2);
    // Some get away with it, some do not
    expect(verdicts.some((v) => v.k === 'caught' && v.cat!.bot)).toBe(true);
    expect(verdicts.some((v) => ['missed', 'wrong'].includes(v.k) && v.cat!.bot)).toBe(true);
  });

  it('is as hidden as a real one: until the verdict two people hear the same, whoever it is, unless they are it', () => {
    let nights = 0;
    for (const e of evenings) {
      const [a, b] = [0, 1].map((i) => e.heard[i]!.filter((m) => ['night', 'morning', 'verdict', 'ballot'].includes(m.t)));
      const [mineA, mineB] = [a!, b!].map((all) => all.filter((m) => m.t === 'night'));
      expect(mineA!.length).toBe(mineB!.length);
      const told = [0, 1].map((i) => e.all(i, 'verdict'));
      mineA!.forEach((night, n) => {
        const other = mineB![n] as Of<'night'>;
        const cat = told[0]![n]?.cat;
        const own = [e.bots[0]!.id, e.bots[1]!.id];
        // Only the cat itself has a list of pranks, and that is never news to anybody else
        expect('pranks' in night).toBe(cat?.id === own[0]);
        expect('pranks' in other).toBe(cat?.id === own[1]);
        if (cat?.bot) {
          expect(night).toEqual(other);
          nights += 1;
        }
      });
    }
    expect(nights).toBeGreaterThan(4);
  });

  it('no message before the verdict tells which co-worker it is, or that it is one', () => {
    for (const e of evenings) {
      const own = e.bots[0]!.id;
      let isCat = false;
      let isNight = false;
      for (const m of e.heard[0]!) {
        if (m.t === 'night') isNight = true;
        if (m.t === 'lobby') isNight = false;
        if (m.t === 'night') isCat = m.pranks !== undefined;
        if (m.t === 'pranks') expect(isCat).toBe(true);
        // What is said about people is the same for every co-worker
        if (m.t === 'people') for (const p of m.people) if (p.bot) expect(Object.keys(p).filter((k) => !['id', 'name', 'look', 'wear', 'watch', 'home', 'here', 'title', 'bot', 'leaving', 'seat'].includes(k))).toEqual([]);
        // Nor does the hook they hang on say more than the floor they are on
        if (m.t === 'people' && isNight) for (const p of m.people) if (p.home !== null && !p.watch) expect(p.seat).toBe(p.home);
        if (m.t === 'ballot') expect(Object.keys(m).sort()).toEqual(['cast', 'mine', 'stands', 'suspects', 't']);
        if (m.t === 's') for (const ev of m.ev ?? []) if (ev.e === 'trace') expect(Object.keys(ev.trace).sort()).toEqual(['k', 'station', 'until']);
      }
      expect(own).toBeGreaterThan(0);
    }
  });

  it('cannot be worked out by the only real person on the floor, whose key is the only one', () => {
    const cats = (secret: string): string => {
      const made: string[] = [];
      for (let seed = 1; seed <= 6; seed++) {
        const e = new Evening(seed, 1);
        // The same evening, the same own key, another secret of the room
        (e.host as unknown as { room: { newKey: () => string } }).room.newKey = () => secret;
        e.call(4);
        e.play(2);
        made.push(...e.all(0, 'verdict').map((v) => String(v.cat?.id)));
      }
      return made.join();
    };
    expect(cats('one-secret')).not.toBe(cats('another-secret'));
  });
});

it('co-workers leave the choice of a tool to the real people on their floor, and join them', () => {
  const e = new Evening(7, 1);
  e.call(4);
  const [me] = e.bots;
  me!.start(2);
  e.until(() => e.host.phase === 'morning');
  e.until(() => e.last(0, 'votes')?.won != null);
  // Nobody stands at a tool that the real player does not stand at
  const { counts, won } = e.last(0, 'votes')!;
  expect(counts.filter((n) => n > 0)).toHaveLength(1);
  expect(counts[won!]).toBeGreaterThan(0);
});

it('the numbers of a full building of co-workers travel in messages that are not much longer', () => {
  const e = new Evening(9, 1);
  e.call(16);
  e.play(2);
  expect(encodeServer(e.last(0, 'end')!).length).toBeLessThan(7_000);
  expect(encodeClient({ t: 'crew', n: 16 }).length).toBeLessThan(30);
});

describe('an evening of one real player among co-workers', () => {
  /** Share of three-night rounds in which the whole building is saved. */
  const saved = (size: number, skill: (typeof PEOPLE)[keyof typeof PEOPLE], games = 40): number => {
    let full = 0;
    for (let seed = 1; seed <= games; seed++) {
      const party = new Party(seed + 9000, 1, 0, skill);
      party.call(size);
      party.play(3);
      if (party.bots[0]!.end!.full) full += 1;
    }
    return full / games;
  };

  // With 180 games each: 0.57, 0.54, 0.62 and 0.50 for an ordinary player with 4, 8, 12 and 16 people
  it('ends well about every other time, however large the building is', () => {
    const shares = TEAM.bots.sizes.map((size) => saved(size, PEOPLE.usual, 80));
    for (const share of shares) {
      expect(share).toBeGreaterThan(0.25);
      expect(share).toBeLessThan(0.78);
    }
    expect(shares.reduce((a, b) => a + b, 0) / shares.length).toBeGreaterThan(0.38);
    expect(shares.reduce((a, b) => a + b, 0) / shares.length).toBeLessThan(0.65);
  });

  // With 100 games each: 2 to 14 of a hundred for somebody who does nothing, 37 to 44 for a weak player and 59 to 74 for a strong one
  it('is decided by what the real player does', () => {
    for (const size of [4, 16]) {
      const [usual, strong, weak] = [PEOPLE.usual, PEOPLE.strong, PEOPLE.weak].map((skill) => saved(size, skill, 80));
      let idle = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const party = new Party(seed + 9000, 1);
        party.call(size);
        party.bots[0]!.idle = true;
        party.bots[0]!.start(3);
        let steps = 0;
        // Only so that nobody takes them for asleep
        party.until(() => party.host.phase === 'end', () => { if (++steps % 80 === 0) party.transports[0]!.send({ t: 'emote', k: 'ok' }); });
        if (party.bots[0]!.end!.full) idle += 1;
      }
      expect(idle / 40, `${size}`).toBeLessThanOrEqual(usual! / 2);
      expect(strong!, `${size}`).toBeGreaterThan(weak! + 0.1);
    }
    // Two hundred and forty games: on a slow machine beside other work this takes more than the usual three minutes.
  }, 600_000);

  // A third was the aim before alarms asked for things: fetching is work as well, and shows in no answer. Four share a floor
  it('leaves work for them: more than an equal share of the answers for a quick reader, a fifth of them for a newcomer, who is not too late for the first alarm', () => {
    const people = {
      quick: { ...PEOPLE.usual, readSeconds: 2, noticeSeconds: 0.7, teamwork: 0 },
      newcomer: { ...PEOPLE.weak, readSeconds: 3.5, noticeSeconds: 1.5, teamwork: 0 },
    };
    for (const size of TEAM.bots.sizes) for (const [name, skill] of Object.entries(people)) {
      let [mine, all] = [0, 0];
      const waits: number[] = [];
      for (let seed = 1; seed <= 12; seed++) {
        const party = new Party(seed + 700, 1, 0, skill);
        const [me] = party.bots;
        const hear = me!.hear.bind(me);
        let [first, answered] = [0, false];
        me!.hear = (m) => {
          hear(m);
          if (m.t === 's' && m.at === me!.me?.home) for (const ev of m.ev ?? []) {
            if (ev.e === 'close') all += 1;
            if (ev.e === 'open') first ||= m.now;
          }
          if (m.t !== 'answer' || (m.r !== 'right' && m.r !== 'wrong')) return;
          mine += 1;
          if (!answered) waits.push(party.network.now - first);
          answered = true;
        };
        party.call(size);
        party.play(3);
      }
      expect(mine / all, `${name}, ${size}`).toBeGreaterThan(name === 'quick' ? 0.25 : 0.18);
      expect(waits.sort((a, b) => a - b)[waits.length >> 1]!, `${name}, ${size}`).toBeLessThan(10_000);
    }
  });

  it('is not won by the co-workers alone', () => {
    // Walks from alarm to alarm and never presses anything: 23 of a hundred with 150 games, because holding a station and carrying are of use
    expect(saved(4, { ...PEOPLE.usual, readSeconds: Infinity } as never)).toBeLessThan(0.3);
  });
});

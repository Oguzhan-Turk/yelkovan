import { describe, expect, it } from 'vitest';
import type { Point } from '../engine';
import { createRng } from '../engine/rng';
import { TEAM } from './config';
import { LOBBY_OBJECTS } from './lobby-objects';
import { NEW_LIFT } from './lift';
import { PROTOCOL, type ClientMessage, type PersonInfo, type ServerMessage } from './protocol';
import { Room } from './room';
import { testId } from './testing';

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;
const CALL = { t: 'call', on: true } as const;
const MIX = { t: 'mix' } as const;
const AT_DOORS = LOBBY_OBJECTS.lift.front();

/** Tags over the doors of the waiting room, as everybody there hears of them. */
class Lobby {
  readonly heard = new Map<number, ServerMessage[]>();
  constructor(people: number, public room = new Room(7)) {
    Object.assign(room, { cats: false });
    for (let i = 1; i <= people; i++) this.join(i);
    this.wait(TEAM.stepMs);
  }
  join(i: number, watch = false): number {
    const joined = this.room.join({ t: 'hello', v: PROTOCOL, name: `Kişi ${i}`, look: 'blue', watch, key: `secret-key-${i}`, who: testId(i) }, `secret-key-${i}`);
    if (!('id' in joined)) throw new Error('full');
    if (!this.heard.has(joined.id)) this.heard.set(joined.id, []);
    this.collect();
    return joined.id;
  }
  do(id: number, ...messages: ClientMessage[]): void {
    for (const m of messages) this.room.handle(id, m);
    this.wait(TEAM.stepMs);
  }
  wait(ms: number): void {
    for (let i = 0; i < ms; i += TEAM.stepMs) this.room.advance(TEAM.stepMs);
    this.collect();
  }
  put(id: number, at: Point): void {
    Object.assign((this.room as unknown as { people: Map<number, object> }).people.get(id)!, { ...at, allowance: 0 });
    this.do(id, { t: 'move', ...at, w: false });
  }
  /** A whole round, and down again. */
  play(): void {
    this.do(1, CALL);
    this.until('night');
    this.do(1, { t: 'finish' });
    this.until('end');
    this.do(1, { t: 'again' });
    this.wait(TEAM.stepMs);
  }
  until(phase: Room['phase']): void {
    for (let i = 0; this.room.phase !== phase; i++) {
      if (i > 5000) throw new Error(`Still in ${this.room.phase}`);
      this.wait(TEAM.stepMs);
    }
  }
  private collect(): void {
    for (const { to, message } of this.room.takeOutbox()) for (const id of to) this.heard.get(id)?.push(message);
  }
  all<T extends ServerMessage['t']>(t: T, id = 1): Of<T>[] {
    return this.heard.get(id)!.filter((m): m is Of<T> => m.t === t);
  }
  lobby(id = 1): Of<'lobby'> {
    return this.all('lobby', id).at(-1)!;
  }
  people(id = 1): readonly PersonInfo[] {
    return this.all('people', id).at(-1)!.people;
  }
  seats(id = 1): (number | null)[] {
    return this.people(id).map((p) => p.seat ?? null);
  }
  sizes(): number[] {
    return Array.from({ length: this.lobby().doors }, (_, d) => this.seats().filter((s) => s === d).length).sort();
  }
}

describe('the doors of the waiting room', () => {
  it('are as many as the head count gives, from the first second; behind a single one there is nothing to choose', () => {
    const l = new Lobby(4);
    expect([l.lobby().doors, l.seats()]).toEqual([1, [0, 0, 0, 0]]);
    l.do(1, MIX);
    expect(l.lobby().mix).toBeUndefined();
    l.join(5);
    l.wait(TEAM.stepMs);
    expect([l.lobby().doors, l.seats()]).toEqual([2, [null, null, null, null, null]]);
    l.join(6, true);
    l.wait(TEAM.stepMs);
    expect([l.lobby().doors, l.seats().at(-1)]).toEqual([2, null]);
  });
  it('change only once somebody has really gone: until then their tag hangs, and then all come down', () => {
    const l = new Lobby(5);
    for (const [id, to] of [[1, 0], [2, 0], [5, 1]] as const) l.do(id, { t: 'seat', to });
    l.room.drop(5);
    l.wait(TEAM.awayMs - 1000);
    expect([l.lobby().doors, l.seats()]).toEqual([2, [0, 0, null, null, 1]]);
    expect(l.people().at(-1)).toMatchObject({ here: false, seat: 1 });
    l.wait(2000);
    expect([l.lobby().doors, l.seats()]).toEqual([1, [0, 0, 0, 0]]);
  });
  it('keep a tag for whoever only blinks', () => {
    const l = new Lobby(5);
    l.do(2, { t: 'seat', to: 1 });
    l.room.drop(2);
    l.wait(5000);
    expect(l.join(2)).toBe(2);
    l.wait(TEAM.stepMs);
    expect(l.seats(2)[1]).toBe(1);
  });
});

describe('choosing', () => {
  it('moves oneself and nobody else, from wherever one stands; standing at a door chooses nothing', () => {
    const l = new Lobby(5);
    l.put(3, AT_DOORS);
    l.wait(2000);
    expect(l.seats()).toEqual([null, null, null, null, null]);
    l.do(2, { t: 'seat', to: 1 });
    l.do(2, { t: 'seat', to: 7 });
    expect(l.seats()).toEqual([null, 1, null, null, null]);
    l.do(2, { t: 'seat', to: 0 });
    expect(l.seats(4)).toEqual([null, 0, null, null, null]);
  });
  it('is not for owls, and whoever becomes one gives the hook back', () => {
    const l = new Lobby(6);
    const owl = l.join(7, true);
    l.do(owl, { t: 'seat', to: 1 });
    l.do(2, { t: 'seat', to: 1 });
    l.wait(TEAM.limits.changeMs);
    l.do(2, { t: 'role', watch: true });
    expect(l.seats()).toEqual(Array(7).fill(null));
  });
  it('makes a co-worker give way', () => {
    const l = new Lobby(2);
    l.do(1, { t: 'crew', n: 8 });
    l.wait(8000);
    l.do(1, MIX);
    const mine = l.seats()[0]!;
    // The two of them were dealt out together; one goes over, and a co-worker comes for it
    expect(l.seats()[1]).toBe(mine);
    l.do(1, { t: 'seat', to: 1 - mine });
    expect(l.seats()[0]).toBe(1 - mine);
    expect(l.sizes()).toEqual([4, 4]);
  });
});

describe('the lever', () => {
  it('gives everybody but the owls a floor, evenly, and all hear when it was pulled', () => {
    const l = new Lobby(13);
    const owl = l.join(14, true);
    l.do(1, MIX);
    expect(l.sizes()).toEqual([4, 4, 5]);
    expect(l.seats().at(-1)).toBeNull();
    expect(l.lobby(owl).mix).toMatchObject({ n: 1, by: 1 });
    const before = l.seats();
    // Not in the middle of its own show
    l.do(1, MIX);
    expect(l.lobby().mix!.n).toBe(1);
    l.wait(TEAM.mix.showMs);
    l.do(1, MIX);
    expect(l.lobby().mix!.n).toBe(2);
    expect(l.seats()).not.toEqual(before);
  });
  it('is for whoever may call, and after twenty seconds for whoever stands at the doors', () => {
    const l = new Lobby(5);
    l.do(2, MIX);
    expect(l.lobby().mix).toBeUndefined();
    for (const id of [2, 3, 4]) l.put(id, AT_DOORS);
    l.wait(TEAM.lift.standIn.afterMs + 1000);
    l.do(5, MIX);
    expect(l.lobby().mix).toBeUndefined();
    l.do(2, MIX);
    expect(l.lobby().mix).toMatchObject({ by: 2 });
  });
  it('does not move while the lift counts, and the lift counts only after its show', () => {
    const l = new Lobby(5);
    l.do(1, MIX);
    const pulled = l.lobby().mix!.at;
    l.do(1, CALL);
    expect(l.lobby().lift.leaves).toBe(pulled + TEAM.mix.showMs + TEAM.lift.countMs);
    const seats = l.seats();
    l.wait(TEAM.mix.showMs);
    l.do(1, MIX);
    expect(l.seats()).toEqual(seats);
  });
  it('tells nobody beforehand: another evening of the same room deals otherwise', () => {
    const deal = (key: string): string => {
      const room = new Room(7);
      room.newKey = () => key;
      const l = new Lobby(8, room);
      l.do(1, MIX);
      return l.seats().join();
    };
    expect(deal('a')).toBe(deal('a'));
    expect(new Set(['a', 'b', 'c', 'd', 'e', 'f'].map(deal)).size).toBeGreaterThan(3);
  });
});

describe('the call', () => {
  it('is all that the first game of a day takes: whoever is grey is dealt to the emptiest hooks', () => {
    const l = new Lobby(6);
    l.do(2, { t: 'seat', to: 1 });
    l.do(1, CALL);
    expect(l.seats()[1]).toBe(1);
    expect(l.sizes()).toEqual([3, 3]);
    expect(l.lobby().mix).toBeUndefined();
    const seats = l.seats();
    l.until('draw');
    expect(l.people().map((p) => p.home)).toEqual(seats);
    expect(l.all('draw').at(-1)).toMatchObject({ floors: 2 });
  });
  it('can be taken back: the tags stay', () => {
    const l = new Lobby(5);
    l.do(1, CALL);
    const seats = l.seats();
    l.do(1, { t: 'call', on: false });
    l.wait(10_000);
    expect([l.room.phase, l.seats()]).toEqual(['lobby', seats]);
  });
  it('deals nobody for the word game', () => {
    const l = new Lobby(5);
    l.do(1, { t: 'dial', ...NEW_LIFT, game: 'words' }, CALL);
    expect(l.seats()).toEqual(Array(5).fill(null));
  });
  it('takes in whoever comes while it counts', () => {
    const l = new Lobby(5);
    l.do(1, CALL);
    l.join(6);
    l.until('night');
    expect(l.people().at(-1)!.home).not.toBeNull();
  });
  it('leaves nobody alone on a floor because the others are away', () => {
    const l = new Lobby(5);
    for (const [id, to] of [[1, 0], [2, 0], [3, 0], [4, 1], [5, 1]] as const) l.do(id, { t: 'seat', to });
    l.room.drop(4);
    l.do(1, CALL);
    l.until('night');
    expect(l.all('night').at(-1)!.floors).toBe(1);
  });
});

describe('after a round', () => {
  it('the tags still hang where they were, and calling means the same floors', () => {
    const l = new Lobby(9);
    l.do(1, MIX);
    const seats = l.seats();
    l.play();
    expect([l.room.phase, l.seats(), l.people().map((p) => p.home)]).toEqual(['lobby', seats, Array(9).fill(null)]);
    expect(l.lobby().doors).toBe(3);
    l.do(1, CALL);
    l.until('night');
    expect(l.people().map((p) => p.home)).toEqual(seats);
  });
  it('and after two of them on the same floors the lever says so, until somebody moves', () => {
    const l = new Lobby(6);
    l.do(1, MIX);
    l.play();
    expect(l.lobby().stale).toBeUndefined();
    l.play();
    expect(l.lobby().stale).toBe(true);
    const mine = l.seats()[0]!;
    l.do(1, { t: 'seat', to: 1 - mine });
    expect(l.lobby().stale).toBeUndefined();
  });
  it('whoever watched is grey, and so is everybody when there are more doors now', () => {
    const l = new Lobby(8);
    l.do(1, MIX);
    l.do(1, CALL);
    l.until('night');
    l.join(9);
    l.do(1, { t: 'finish' });
    l.until('end');
    l.do(1, { t: 'again' });
    expect([l.lobby().doors, l.seats()]).toEqual([3, Array(9).fill(null)]);
  });
});

describe('a sleep', () => {
  it('leaves the tags, the doors and the evening as they were', () => {
    const l = new Lobby(6);
    l.do(1, MIX);
    l.play();
    l.play();
    const seats = l.seats();
    const { room, people } = l.room.save()!;
    const woken = Room.restore(JSON.parse(JSON.stringify(room)), JSON.parse(JSON.stringify([...people.values()])), l.room.now + 60_000);
    l.room = woken;
    l.do(1, { t: 'emote', k: 'coffee' });
    l.do(1, { t: 'dial', ...NEW_LIFT, nights: 5 });
    expect([l.lobby().doors, l.lobby().stale, l.seats()]).toEqual([2, true, seats]);
    l.do(1, MIX);
    expect(l.lobby().mix!.n).toBe(2);
    expect(l.seats()).not.toEqual(seats);
  });
});

describe('what the review found', () => {
  type Inside = { doors: number; people: Map<number, { seat: number | null; past: string; here: boolean }> };
  const inside = (lobby: Lobby): Inside => lobby.room as unknown as Inside;
  const sitDown = (lobby: Lobby, seats: readonly number[]): void => {
    lobby.do(1, CALL, { t: 'call', on: false });
    seats.forEach((seat, i) => (inside(lobby).people.get(i + 1)!.seat = seat));
  };

  it('nobody keeps a tag at a door that has gone while they were away', () => {
    const lobby = new Lobby(9);
    sitDown(lobby, [0, 0, 0, 1, 1, 1, 2, 2, 2]);
    lobby.room.drop(8);
    lobby.room.drop(9);
    lobby.do(1, CALL);
    lobby.until('night');
    lobby.join(8);
    lobby.wait(TEAM.awayMs + 1000);
    lobby.do(1, { t: 'finish' });
    lobby.until('end');
    lobby.do(1, { t: 'again' });
    expect(lobby.seats().every((seat) => seat === null || seat < lobby.lobby().doors)).toBe(true);
    lobby.do(8, { t: 'seat', to: 0 }, { t: 'seat', to: 1 });
    lobby.play();
    expect(lobby.room.phase).toBe('lobby');
  });

  it('while it counts the tags hang, although a ninth one comes: they get a floor at once', () => {
    const lobby = new Lobby(8);
    lobby.do(1, CALL);
    const before = lobby.seats();
    lobby.join(9);
    lobby.wait(TEAM.stepMs * 4);
    expect(lobby.lobby().doors).toBe(2);
    expect(lobby.seats().slice(0, 8)).toEqual(before);
    expect(lobby.seats()[8]).not.toBeNull();
    lobby.do(1, { t: 'call', on: false });
    expect(lobby.lobby().doors).toBe(3);
  });

  it('co-workers who fill up after a round keep the doors as they were', () => {
    const lobby = new Lobby(4);
    lobby.do(1, { t: 'crew', n: 4 }, { t: 'crew', n: 8 });
    lobby.wait(12_000);
    const doors = lobby.lobby().doors;
    lobby.do(1, CALL);
    lobby.until('night');
    lobby.room.drop(4);
    const homes = new Map(lobby.people().map((p) => [p.id, p.seat]));
    lobby.wait(TEAM.awayMs + 1000);
    lobby.do(1, { t: 'finish' });
    lobby.until('end');
    lobby.do(1, { t: 'again' });
    expect(lobby.lobby().doors).toBe(doors);
    for (const id of [1, 2, 3]) expect(lobby.people().find((p) => p.id === id)!.seat).toBe(homes.get(id));
  });

  it('to come out of the lift is not to wait in front of it', () => {
    const lobby = new Lobby(6);
    lobby.play();
    lobby.wait(TEAM.lift.standIn.afterMs + 6000);
    expect(lobby.lobby().lift.open).toBeUndefined();
    // On their own feet
    for (const id of [2, 3, 4]) lobby.put(id, { x: AT_DOORS.x, y: AT_DOORS.y + 20 });
    for (let i = 0; i < 40; i++) for (const id of [2, 3, 4]) lobby.do(id, { t: 'move', ...AT_DOORS, w: false });
    lobby.wait(TEAM.lift.standIn.afterMs + 1000);
    expect(lobby.lobby().lift.open).toBe(true);
  });

  it('somebody who flips between two doors all the time is not told to everybody every time', () => {
    const lobby = new Lobby(9);
    const before = lobby.all('people', 2).length;
    for (let i = 0; i < 100; i++) lobby.do(1, { t: 'seat', to: i % 3 });
    expect(lobby.all('people', 2).length - before).toBeLessThan((100 * TEAM.stepMs * TEAM.limits.seats.perSecond) / 1000 + TEAM.limits.seats.burst + 2);
  });

  it('who has been up in the studio is still known to the lever', () => {
    const lobby = new Lobby(6);
    lobby.play();
    const before = inside(lobby).people.get(2)!.past;
    expect(before).not.toBe('');
    lobby.do(1, { t: 'dial', game: 'words', nights: NEW_LIFT.nights }, CALL);
    lobby.wait(TEAM.lift.countMs + 500);
    lobby.room.drop(2);
    lobby.wait(TEAM.awayMs + 1000);
    const id = lobby.join(2);
    expect(inside(lobby).people.get(id)!.past).toBe(before);
  });

  it('holds whatever happens: no floor without a person, nobody without a floor, no tag at no door', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const roll = createRng(seed);
      const any = (n: number): number => Math.floor(roll() * n);
      const lobby = new Lobby(4 + any(12), new Room(seed));
      for (let step = 0; step < 220; step++) {
        const ids = [...inside(lobby).people.keys()];
        const id = ids[any(ids.length)] ?? 1;
        const does = any(12);
        if (does === 0) lobby.join(1 + any(20));
        else if (does === 1) lobby.room.drop(id);
        else if (does === 2) lobby.do(lobby.room.host, CALL);
        else if (does === 3) lobby.do(lobby.room.host, MIX);
        else if (does === 4) lobby.do(lobby.room.host, { t: 'crew', n: ([0, 4, 8, 12, 16] as const)[any(5)]! });
        else if (does === 5) lobby.do(id, { t: 'role', watch: roll() < 0.4 });
        else if (does === 6) lobby.do(lobby.room.host, { t: 'finish' }, { t: 'again' });
        else if (does === 7) lobby.wait([100, 1000, 4000, 20_000][any(4)]!);
        else lobby.do(id, { t: 'seat', to: any(4) });
        const { doors, people } = inside(lobby);
        const note = `seed ${seed}, step ${step}, ${lobby.room.phase}`;
        if (lobby.room.phase === 'lobby') for (const p of people.values()) expect((p.seat ?? 0) < doors, note).toBe(true);
        if (lobby.room.phase !== 'draw') continue;
        const homes = [...lobby.room.takeOutbox().flatMap(({ message }) => (message.t === 'people' ? [message.people] : [])), lobby.people(ids.find((i) => people.get(i)?.here && lobby.heard.get(i)!.some((m) => m.t === 'people')) ?? 1)].at(-1)!.filter((p) => p.home !== null).map((p) => p.home!);
        expect(homes.every((home) => home < doors), note).toBe(true);
      }
    }
  });
});

import { describe, expect, it } from 'vitest';
import type { Point } from '../engine';
import { LOBBY_ROOM } from './building';
import { TEAM } from './config';
import { hasteOf, NEW_FUN, stepFun, untilFun, type FunState, type Walker } from './lobby-fun';
import { LOBBY_OBJECTS } from './lobby-objects';
import { buildGazette } from './gazette';
import { encodeClient, PROTOCOL, type ClientMessage, type ServerMessage } from './protocol';
import { Room } from './room';
import { RoomHost } from './host';
import { testId } from './testing';
import { COUNT_MS, calling } from './testing';

const P = TEAM.lobby.pager;
const DESK = LOBBY_OBJECTS.pager.front();
const BELL = LOBBY_OBJECTS.bell.front();
const BOX = LOBBY_OBJECTS.table.front();
const FAR: Point = { x: 60, y: 80 };
const stands = (id: number, at: Point, still = 0, more: Partial<Walker> = {}): Walker => ({ id, at, still, walking: false, fresh: false, ...more });
const walks = (id: number, at: Point, now: number): Walker => stands(id, at, now, { walking: true });

describe('the phone', () => {
  const held = (by = 1, since = 10_000, from: number | null = null): FunState => ({ ...NEW_FUN, pager: { by, since, from } });

  it('is taken by whoever stands there for a second, and by nobody who walks past or was put there', () => {
    expect(stepFun(NEW_FUN, [stands(1, DESK, 1000)], 1000 + P.takeMs - 1)).toBe(NEW_FUN);
    expect(stepFun(NEW_FUN, [stands(1, DESK, 1000)], 1000 + P.takeMs).pager).toEqual({ by: 1, since: 2000, from: null });
    expect(stepFun(NEW_FUN, [stands(1, DESK, 0, { walking: true })], 9000).pager).toBeNull();
    expect(stepFun(NEW_FUN, [stands(1, DESK, 0, { fresh: true })], 9000).pager).toBeNull();
    // Of two, the one who came first
    expect(stepFun(NEW_FUN, [stands(1, DESK, 300), stands(2, DESK, 200)], 5000).pager!.by).toBe(2);
  });

  it('goes to whom its holder walks into, and only then', () => {
    const near = { x: FAR.x + P.reach - 0.1, y: FAR.y };
    const now = 10_000 + P.graceMs;
    expect(stepFun(held(), [walks(1, FAR, now), stands(2, near)], now).pager).toEqual({ by: 2, since: now, from: 1 });
    expect(stepFun(held(), [walks(1, FAR, now), stands(2, { ...near, x: near.x + 0.2 })], now).pager!.by).toBe(1);
    // Two who stand next to each other are left alone, and so is everybody in the first moment
    expect(stepFun(held(), [stands(1, FAR, 9000), stands(2, near)], now).pager!.by).toBe(1);
    expect(stepFun(held(), [walks(1, FAR, now), stands(2, near)], now - 1).pager!.by).toBe(1);
    // The closest
    expect(stepFun(held(), [walks(1, FAR, now), stands(2, near), stands(3, { x: FAR.x + 1, y: FAR.y })], now).pager!.by).toBe(3);
  });

  it('cannot go straight back, but on to a third', () => {
    const [one, two, three] = [FAR, { x: FAR.x + 2, y: FAR.y }, { x: FAR.x + 4, y: FAR.y }];
    const state = held(2, 10_000, 1);
    expect(stepFun(state, [stands(1, one), walks(2, two, 11_000)], 11_000).pager!.by).toBe(2);
    expect(stepFun(state, [stands(1, one), walks(2, two, 11_000), stands(3, three)], 11_000).pager!.by).toBe(3);
    const later = 10_000 + P.noReturnMs;
    expect(stepFun(state, [stands(1, one), walks(2, two, later)], later).pager!.by).toBe(1);
  });

  it('makes its holder a little faster, and more so after a while', () => {
    expect(hasteOf(held(), 2, 10_000)).toBe(1);
    expect(hasteOf(held(), 1, 10_000)).toBe(P.haste);
    expect(hasteOf(held(), 1, 10_000 + P.lateMs)).toBe(P.lateHaste);
  });

  it('is put back by coming back and standing still, not by staying where it was taken', () => {
    // Took it at 10 s, has stood there since 9 s
    expect(stepFun(held(), [stands(1, DESK, 9_000)], 13_000).pager).not.toBeNull();
    const back = stepFun(held(), [stands(1, DESK, 14_000)], 14_000 + P.backMs);
    expect(back).toMatchObject({ pager: null, backAt: 16_000 });
    // And does not jump into the same hand again
    expect(stepFun(back, [stands(1, DESK, 14_000)], 30_000).pager).toBeNull();
    expect(stepFun(back, [stands(1, DESK, 31_000)], 32_000).pager!.by).toBe(1);
  });

  it('goes home when its holder has left, or has forgotten about it', () => {
    expect(stepFun(held(), [stands(2, FAR)], 10_100).pager).toBeNull();
    expect(stepFun(held(), [stands(1, FAR, 12_000)], 12_000 + P.idleMs - 1).pager).not.toBeNull();
    expect(stepFun(held(), [stands(1, FAR, 12_000)], 12_000 + P.idleMs).pager).toBeNull();
  });

  it('knows when to look again, and only then', () => {
    expect(untilFun(NEW_FUN, [stands(1, FAR)], 0)).toBeNull();
    expect(untilFun(NEW_FUN, [stands(1, DESK, 500)], 600)).toBe(P.takeMs - 100);
    expect(untilFun(held(), [stands(1, FAR, 10_000)], 10_000)).toBe(P.idleMs);
    expect(untilFun(held(), [stands(1, DESK, 11_000)], 11_000)).toBe(P.backMs);
    expect(untilFun({ ...NEW_FUN, bell: 70_000 }, [], 10_000)).toBe(60_000);
  });
});

describe('what is counted', () => {
  it('the cat takes the bell from three different people within four seconds, and brings it back', () => {
    const ring = (ids: readonly number[], times: readonly number[]): FunState => {
      let state: FunState = NEW_FUN;
      ids.forEach((id, i) => {
        state = stepFun(state, [stands(id, BELL, times[i]!)], times[i]!);
        state = stepFun(state, [walks(id, FAR, times[i]! + 1)], times[i]! + 1);
      });
      return state;
    };
    expect(ring([1, 2, 3], [0, 1500, 3000]).bell).toBe(3000 + TEAM.lobby.bell.goneMs);
    expect(ring([1, 2, 1], [0, 1500, 3000]).bell).toBe(0);
    expect(ring([1, 2, 3], [0, 3000, 6000]).bell).toBe(0);
    const gone = ring([1, 2, 3], [0, 1, 2]);
    expect(stepFun(gone, [], gone.bell - 1).bell).toBe(gone.bell);
    expect(stepFun(gone, [], gone.bell).bell).toBe(0);
    // One who stays there has rung once
    let state = NEW_FUN;
    for (let now = 0; now < 4000; now += 100) state = stepFun(state, [stands(1, BELL, 0)], now);
    expect(state.rings.length).toBeLessThanOrEqual(1);
  });

  it('there are eight slices, one for every stop', () => {
    let state: FunState = NEW_FUN;
    for (let i = 1; i <= 10; i++) {
      state = stepFun(state, [stands(i, BOX, i)], i);
      expect(state.eating).toEqual(i <= 8 ? [i] : []);
      expect(stepFun(state, [stands(i, BOX, i)], i + 0.5)).toBe(state);
      state = stepFun(state, [], i);
    }
    expect(state.slices).toBe(0);
    // Shuffling about in front of the box brings no more
    let greedy = stepFun(NEW_FUN, [stands(1, BOX, 0)], 0);
    for (let i = 1; i < 20; i++) greedy = stepFun(greedy, [i % 2 ? walks(1, BOX, i) : stands(1, BOX, i)], i);
    expect(greedy).toMatchObject({ slices: 7, eating: [1] });
    expect(stepFun({ ...NEW_FUN, slices: 1 }, [stands(4, BOX, 2), stands(9, BOX, 1)], 3)).toMatchObject({ slices: 0, eating: [9] });
  });
});

// --- In a room -------------------------------------------------------------------------------

type Fun = Extract<ServerMessage, { t: 'fun' }>;
/** Hands and feet for a room. */
class Rig {
  readonly room = new Room(5);
  readonly heard = new Map<number, ServerMessage[]>();
  constructor(players = 4, cats = 0) {
    for (let i = 1; i <= players + cats; i++) this.room.join({ t: 'hello', v: PROTOCOL, name: `Kişi ${i}`, look: 'blue', watch: i > players, key: null, who: testId(i) }, `secret-${i}`);
    this.collect();
  }
  do(id: number, message: ClientMessage): void {
    this.room.handle(id, message);
    this.collect();
  }
  wait(ms: number): void {
    for (let i = 0; i < ms; i += TEAM.stepMs) this.room.advance(TEAM.stepMs);
    this.collect();
  }
  spot(id: number): Point {
    return (this.room as unknown as { people: Map<number, Point> }).people.get(id)!;
  }
  /** Tries to go straight there, `speed` units a second, and tells how far it got in a second at most. */
  walk(id: number, to: Point, speed = 34, seconds = 6): void {
    let at = { ...this.spot(id) };
    for (let t = 0; t < seconds; t += 0.125) {
      const left = Math.hypot(to.x - at.x, to.y - at.y);
      if (left < 0.01) break;
      const share = Math.min(1, (speed * 0.125) / left);
      at = { x: at.x + (to.x - at.x) * share, y: at.y + (to.y - at.y) * share };
      this.do(id, { t: 'move', ...at, w: true });
      this.wait(125);
    }
    this.do(id, { t: 'move', ...at, w: false });
  }
  get fun(): Fun {
    return this.heard.get(1)!.filter((m): m is Fun => m.t === 'fun').at(-1)!;
  }
  private collect(): void {
    for (const { to, message } of this.room.takeOutbox()) for (const id of to) this.heard.set(id, [...(this.heard.get(id) ?? []), message]);
  }
}
const take = (rig: Rig, id = 1): void => {
  rig.walk(id, DESK);
  rig.wait(P.takeMs + 125);
};

describe('the phone in a room', () => {
  it('is told to everybody, also to whoever comes later', () => {
    const rig = new Rig(3, 1);
    expect(rig.fun).toMatchObject({ pager: null, slices: 8, eating: [], bell: 0 });
    take(rig, 2);
    for (const id of [1, 2, 3, 4]) expect(rig.heard.get(id)!.filter((m) => m.t === 'fun').at(-1)).toMatchObject({ pager: { by: 2, from: null } });
    rig.room.join({ t: 'hello', v: PROTOCOL, name: 'Geç', look: 'blue', watch: false, key: null }, 'secret-9');
    rig.wait(125);
    expect(rig.heard.get(5)!.find((m) => m.t === 'fun')).toMatchObject({ pager: { by: 2 } });
  });

  it('nobody can claim it, or wish it on somebody', () => {
    const lines: string[] = [];
    const host = new RoomHost({ seed: 1, newKey: () => `test-key-${lines.length}` }, 0);
    const line = { send: (text: string) => void lines.push(text), close: () => {} };
    host.open(line, 0);
    host.message(line, encodeClient({ t: 'hello', v: PROTOCOL, name: 'Ada', look: 'blue', watch: false, key: null }), 0);
    const before = lines.length;
    for (const forged of [{ t: 'fun', pager: { by: 1, since: 0, from: null } }, { t: 'pager', by: 1 }, { t: 'pass', id: 1 }, { t: 'move', x: 50, y: 64, w: false, pager: 1, fresh: false }, { t: 'fun', slices: 99 }]) host.message(line, JSON.stringify(forged), 10);
    host.tick(3000);
    expect(lines.slice(before).some((l) => l.includes('"fun"'))).toBe(false);
  });

  it('cats neither take it nor get it', () => {
    const rig = new Rig(2, 1);
    take(rig, 3);
    expect(rig.fun.pager).toBeNull();
    take(rig, 1);
    rig.walk(3, { x: 50, y: 50 });
    rig.wait(P.graceMs);
    rig.walk(1, { x: 50, y: 50 });
    expect(rig.fun.pager!.by).toBe(1);
    // Whoever becomes a cat has to leave it here
    rig.do(1, { t: 'role', watch: true });
    expect(rig.fun.pager).toBeNull();
  });

  it('comes back from whoever leaves, loses the line or is sent out', () => {
    for (const go of [(r: Rig) => r.room.drop(2), (r: Rig) => r.do(1, { t: 'kick', id: 2 })]) {
      const rig = new Rig(3);
      take(rig, 2);
      expect(rig.fun.pager!.by).toBe(2);
      go(rig);
      rig.wait(125);
      expect(rig.fun.pager).toBeNull();
    }
  });

  it('is passed on in a chase, and the room says who has it', () => {
    const rig = new Rig(3);
    rig.walk(2, { x: 60, y: 60 });
    take(rig, 1);
    rig.wait(P.graceMs);
    rig.walk(1, { x: 60, y: 60 }, 34 * P.haste);
    expect(rig.fun.pager).toMatchObject({ by: 2, from: 1 });
  });

  /** How far a client gets in two seconds that claims to be anywhere. */
  const reach = (rig: Rig, id: number, claimed: number): number => {
    rig.walk(id, { x: 10, y: 80 });
    rig.wait(2000);
    const from = { ...rig.spot(id) };
    rig.walk(id, { x: 90, y: 80 }, claimed, 2);
    return Math.abs(rig.spot(id).x - from.x);
  };
  it('its haste is given by the room: nobody else gets any, whatever they claim', () => {
    const { tolerance, savedMs } = TEAM.walk;
    const most = (haste: number): number => TEAM.lobby.speed * haste * tolerance * (2 + savedMs / 1000 + 0.13);
    const honest = reach(new Rig(2), 1, 34);
    const greedy = reach(new Rig(2), 1, 500);
    expect(honest).toBeCloseTo(68, 0);
    expect(greedy).toBeLessThanOrEqual(most(1));
    const rig = new Rig(2);
    rig.walk(2, { x: 80, y: 40 });
    take(rig, 1);
    const holder = reach(rig, 1, TEAM.lobby.speed * P.haste);
    expect(holder).toBeCloseTo(68 * P.haste, 0);
  });

  it('stays with whoever has it when the lifts close: for the round, on every floor, and in the paper', () => {
    const rig = new Rig(3, 1);
    take(rig, 2);
    for (const m of calling(2)) rig.do(1, m);
    rig.wait(COUNT_MS);
    for (let i = 0; rig.room.phase !== 'end' && i < 9000; i++) {
      if (i % 200 === 0) rig.do(1, { t: 'emote', k: 'ok' });
      rig.wait(TEAM.stepMs);
    }
    for (const id of [1, 2, 3, 4]) {
      const nights = rig.heard.get(id)!.flatMap((m) => (m.t === 'night' ? [m.pager] : []));
      expect(nights.length).toBeGreaterThan(0);
      expect(new Set(nights)).toEqual(new Set([2]));
    }
    const end = rig.heard.get(1)!.find((m) => m.t === 'end') as Extract<ServerMessage, { t: 'end' }>;
    expect(end.pager).toBe(2);
    expect(buildGazette(end)!.fillers[0]).toContain('Kişi 2 tura nöbet telefonuyla girdi.');
    expect(buildGazette({ ...end, pager: undefined } as never)!.fillers.join()).not.toContain('telefon');
    rig.do(1, { t: 'again' });
    expect(rig.fun).toMatchObject({ pager: null, slices: 8 });
    for (const m of calling(2)) rig.do(1, m);
    rig.wait(COUNT_MS);
    rig.wait(TEAM.drawMs + 500);
    expect(rig.heard.get(1)!.filter((m) => m.t === 'night').at(-1)).not.toHaveProperty('pager');
  });

  it('is still in the same hand after the room has slept, and nobody is left standing in a pastime by being put somewhere', () => {
    const rig = new Rig(3);
    take(rig, 2);
    const saved = JSON.parse(JSON.stringify({ ...rig.room.save()!, people: [...rig.room.save()!.people.values()] }));
    const woken = Room.restore(saved.room, saved.people, rig.room.now);
    expect((woken.save()!.room as { fun: FunState }).fun.pager!.by).toBe(2);
    expect(saved.people.map((p: { fresh?: boolean }) => p.fresh === true)).toEqual([true, false, true]);
    expect(LOBBY_ROOM.start).toBeDefined();
  });

  it('costs nothing while nobody plays', () => {
    const rig = new Rig(3);
    rig.wait(1000);
    expect(rig.room.untilFun).toBeNull();
    take(rig, 2);
    expect(rig.room.untilFun).toBeGreaterThan(0);
    rig.wait(P.idleMs + 1000);
    expect(rig.fun.pager).toBeNull();
    expect(rig.room.untilFun).toBeNull();
  });
});

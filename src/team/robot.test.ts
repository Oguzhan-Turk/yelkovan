import { describe, expect, it } from 'vitest';
import { distance, type Point } from '../engine';
import { LOBBY_ROOM } from './building';
import { TEAM } from './config';
import { hasteOf, hopOff, hopOn, NEW_FUN, stepFun, toldOf, untilFun, type FunState, type Walker } from './lobby-fun';
import { LOBBY_OBJECTS, LOBBY_OBSTACLES } from './lobby-objects';
import { decodeClient, PROTOCOL, type ClientMessage, type Robot, type ServerMessage } from './protocol';
import { robotAt, roundsAt } from './robot';
import { isInside } from './route';
import { Room } from './room';
import { calling, testId } from './testing';

const R = TEAM.lobby.robot;
const stands = (id: number, at: Point, since = 0): Walker => ({ id, at, walking: false, still: since, fresh: false });
const walks = (id: number, at: Point, now = 0): Walker => ({ id, at, walking: true, still: now, fresh: false });
const isFree = (p: Point): boolean => !LOBBY_OBSTACLES.some((o) => isInside(p, o));

describe('where it is', () => {
  it('follows from the clock, in nobody’s way: never in the furniture, and never near the lifts', () => {
    for (let now = 0; now < R.lapMs; now += 200) {
      const at = roundsAt(now);
      expect(isFree(at), JSON.stringify(at)).toBe(true);
      expect(at.y).toBeGreaterThan(80);
      expect(distance(roundsAt(now + R.lapMs), at)).toBeLessThan(1e-6);
      expect(robotAt(null, now)).toEqual(at);
    }
  });

  it('left anywhere, it stands for a moment, goes home around the furniture and is on its rounds again, without a jump', () => {
    const { x: left, y: top, w, h } = LOBBY_ROOM.floor;
    for (let x = left; x <= left + w; x += 7) for (let y = top; y <= top + h; y += 7) {
      const from = { x, y };
      if (!isFree(from)) continue;
      const robot: Robot = { by: null, since: 1_000, from };
      expect(distance(robotAt(robot, 1_000 + R.restMs), from)).toBeLessThan(0.01);
      let last = robotAt(robot, 1_000);
      for (let now = 1_000; now < 30_000; now += 50) {
        const at = robotAt(robot, now);
        expect(isFree(at), `${x} ${y} ${now}`).toBe(true);
        expect(distance(at, last), `${x} ${y} ${now}`).toBeLessThanOrEqual(R.homeSpeed * 0.05 + 0.35);
        last = at;
      }
      expect(last).toEqual(roundsAt(29_950));
    }
  });
});

describe('who sits on it', () => {
  const near = roundsAt(5_000);
  const riding = (): FunState => hopOn(NEW_FUN, { id: 1, at: near }, 5_000);

  it('whoever is next to it, and only one', () => {
    expect(hopOn(NEW_FUN, { id: 1, at: { x: near.x, y: near.y - R.reach - 1 } }, 5_000)).toBe(NEW_FUN);
    const state = riding();
    expect(state.robot).toMatchObject({ by: 1, since: 5_000 });
    expect(hopOn(state, { id: 2, at: near }, 5_100)).toBe(state);
  });

  it('is as slow as it is, also with the phone in the hand', () => {
    expect(hasteOf(riding(), 1, 6_000)).toBe(R.pace);
    expect(hasteOf({ ...riding(), pager: { by: 1, since: 0, from: null } }, 1, 6_000)).toBe(R.pace);
    expect(hasteOf(riding(), 2, 6_000)).toBe(1);
  });

  it('stays where they get down, and lets nobody on at once', () => {
    const there = { x: 50, y: 45 };
    const state = hopOff(stepFun(riding(), [walks(1, there, 7_000)], 7_000), 7_100);
    expect(state.robot).toEqual({ by: null, since: 7_100, from: there });
    expect(hopOff(state, 8_000)).toBe(state);
    expect(hopOn(state, { id: 2, at: there }, 7_100 + R.restMs - 1)).toBe(state);
    expect(hopOn(state, { id: 2, at: there }, 7_100 + R.restMs).robot!.by).toBe(2);
  });

  it('is let go by whoever is gone, or has fallen asleep on it', () => {
    expect(stepFun(riding(), [], 5_200).robot).toEqual({ by: null, since: 5_200, from: riding().under });
    const asleep = [stands(1, near, 6_000)];
    expect(untilFun(riding(), asleep, 6_000)).toBe(R.idleMs);
    expect(stepFun(riding(), asleep, 6_000 + R.idleMs - 1).robot!.by).toBe(1);
    expect(stepFun(riding(), asleep, 6_000 + R.idleMs).robot!.by).toBeNull();
    // Whoever stood there long before has only just sat down
    expect(stepFun(riding(), [stands(1, near, -90_000)], 5_100).robot!.by).toBe(1);
  });

  it('uses nothing that it stands next to', () => {
    const at = (box: { x: number; y: number; w: number; h: number }): Point => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
    const pizza = stepFun(riding(), [stands(1, at(LOBBY_OBJECTS.table.zone), 6_000)], 7_000);
    expect(pizza).toMatchObject({ slices: TEAM.lobby.slices, eating: [] });
    const desk = stepFun(riding(), [stands(1, at(LOBBY_OBJECTS.pager.zone), 6_000)], 6_000 + TEAM.lobby.pager.takeMs + 1);
    expect(desk.pager).toBeNull();
    expect(stepFun(riding(), [stands(1, at(LOBBY_OBJECTS.bell.zone), 6_000)], 7_000).rings).toEqual([]);
  });

  it('gives nobody at once what they would have had to stand there for', () => {
    const { x, y, w, h } = LOBBY_OBJECTS.pager.zone;
    const there = [stands(1, { x: x + w / 2, y: y + h / 2 }, 6_000)];
    const down = hopOff(stepFun(riding(), there, 9_000), 11_000);
    const { takeMs } = TEAM.lobby.pager;
    expect(untilFun(down, there, 11_000)).toBe(takeMs);
    expect(stepFun(down, there, 11_000 + takeMs - 1).pager).toBeNull();
    expect(stepFun(down, there, 11_000 + takeMs).pager!.by).toBe(1);
  });

  it('is told with everything else, and nothing of it that is only for the room', () => {
    expect(Object.keys(toldOf(NEW_FUN)).sort()).toEqual(['bell', 'eating', 'pager', 'robot', 'slices']);
    expect(toldOf(NEW_FUN).robot).toBeNull();
  });
});

describe('the message', () => {
  it('says yes or no and nothing else', () => {
    expect(decodeClient('{"t":"hop","on":true}')).toEqual({ ok: true, message: { t: 'hop', on: true } });
    for (const on of ['"yes"', '1', 'null', '{}']) expect(decodeClient(`{"t":"hop","on":${on}}`)).toMatchObject({ ok: false });
  });
});

// --- In a room -------------------------------------------------------------------------------

/** Hands and feet for a room. */
class Rig {
  readonly room = new Room(5);
  readonly heard = new Map<number, ServerMessage[]>();
  constructor(players = 3, cats = 0) {
    for (let i = 1; i <= players + cats; i++) this.room.join({ t: 'hello', v: PROTOCOL, name: `Kişi ${i}`, look: 'blue', watch: i > players, key: null, who: testId(i) }, `secret-${i}`);
    this.wait(0);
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
    const { x, y } = (this.room as unknown as { people: Map<number, Point> }).people.get(id)!;
    return { x, y };
  }
  get now(): number {
    return (this.room as unknown as { time: number }).time;
  }
  /** Tries to be there after so many seconds at the most. */
  walk(id: number, to: () => Point, seconds = 6, speed: number = TEAM.lobby.speed): void {
    for (let t = 0; t < seconds; t += 0.125) {
      const at = this.spot(id);
      const left = distance(at, to());
      if (left < 0.3) break;
      const share = Math.min(1, (speed * 0.125) / left);
      this.do(id, { t: 'move', x: at.x + (to().x - at.x) * share, y: at.y + (to().y - at.y) * share, w: true });
      this.wait(125);
    }
    this.do(id, { t: 'move', ...this.spot(id), w: false });
  }
  get robot(): Robot | null | undefined {
    return this.heard.get(1)!.flatMap((m) => (m.t === 'fun' ? [m] : [])).at(-1)!.robot;
  }
  mount(id: number): void {
    this.walk(id, () => robotAt(this.robot ?? null, this.now));
    this.do(id, { t: 'hop', on: true });
  }
  private collect(): void {
    for (const { to, message } of this.room.takeOutbox()) for (const id of to) this.heard.set(id, [...(this.heard.get(id) ?? []), message]);
  }
}

describe('in a room', () => {
  it('is boarded next to it, by one at a time, and everybody hears of it', () => {
    const rig = new Rig(3, 1);
    expect(rig.robot).toBeNull();
    rig.do(1, { t: 'hop', on: true });
    expect(rig.robot).toBeNull();
    rig.mount(1);
    for (const id of [1, 2, 3, 4]) expect(rig.heard.get(id)!.filter((m) => m.t === 'fun').at(-1)).toMatchObject({ robot: { by: 1 } });
    rig.walk(2, () => rig.spot(1));
    rig.do(2, { t: 'hop', on: true });
    expect(rig.robot!.by).toBe(1);
    // Nor can anybody else send them down
    rig.do(2, { t: 'hop', on: false });
    expect(rig.robot!.by).toBe(1);
    rig.do(1, { t: 'hop', on: false });
    expect(rig.robot).toMatchObject({ by: null, from: { x: expect.closeTo(rig.spot(1).x, 0), y: expect.closeTo(rig.spot(1).y, 0) } });
  });

  it('carries nobody faster than it goes, whatever they claim, and is under them all the way', () => {
    const rig = new Rig();
    rig.mount(1);
    rig.wait(2_000);
    const from = rig.spot(1);
    rig.walk(1, () => ({ x: 50, y: 40 }), 2, 90);
    const { tolerance, savedMs } = TEAM.walk;
    expect(distance(from, rig.spot(1))).toBeLessThanOrEqual(TEAM.lobby.speed * R.pace * tolerance * (2 + savedMs / 1000 + 0.13));
    expect(distance(from, rig.spot(1))).toBeGreaterThan(10);
  });

  it('is not for owls, and whoever becomes one leaves it', () => {
    const rig = new Rig(2, 1);
    rig.mount(3);
    expect(rig.robot).toBeNull();
    rig.mount(1);
    expect(rig.robot!.by).toBe(1);
    rig.do(1, { t: 'role', watch: true });
    rig.wait(125);
    expect(rig.robot!.by).toBeNull();
  });

  it('is free again when its rider leaves, is shown out, or loses the line', () => {
    for (const go of [(r: Rig) => r.room.drop(2), (r: Rig) => r.do(1, { t: 'kick', id: 2 })]) {
      const rig = new Rig();
      rig.mount(2);
      expect(rig.robot!.by).toBe(2);
      go(rig);
      rig.wait(125);
      expect(rig.robot!.by).toBeNull();
    }
  });

  it('lets its rider down when the lift is called, who keeps their tag and goes up with the others', () => {
    const rig = new Rig();
    rig.mount(2);
    const seatOf = () => rig.heard.get(1)!.flatMap((m) => (m.t === 'people' ? [m.people.find((p) => p.id === 2)?.seat] : [])).at(-1);
    const seat = seatOf();
    for (const message of calling(1)) rig.do(1, message);
    expect(rig.robot!.by).toBeNull();
    // While it counts nobody gets on again
    rig.wait(TEAM.lobby.robot.restMs + 125);
    rig.mount(2);
    expect(rig.robot!.by).toBeNull();
    expect(seatOf()).toBe(seat);
    rig.wait(TEAM.lift.countMs + 1_000);
    expect(rig.heard.get(2)!.some((m) => m.t === 'draw' || m.t === 'place' && m.at >= 0)).toBe(true);
  });

  it('the phone rings on it as anywhere, and is handed over to it', () => {
    const rig = new Rig();
    rig.walk(1, () => ({ x: LOBBY_OBJECTS.pager.zone.x + 2, y: 57 }));
    rig.wait(TEAM.lobby.pager.takeMs + 125);
    rig.mount(2);
    expect(rig.robot!.by).toBe(2);
    rig.wait(TEAM.lobby.pager.graceMs);
    rig.walk(1, () => rig.spot(2));
    const fun = rig.heard.get(1)!.flatMap((m) => (m.t === 'fun' ? [m] : [])).at(-1)!;
    expect(fun).toMatchObject({ pager: { by: 2, from: 1 }, robot: { by: 2 } });
  });

  it('sleeps and wakes with its rider on it, and costs no new room for every step', () => {
    const rig = new Rig();
    rig.mount(2);
    const before = JSON.stringify(rig.room.save()!.room.fun);
    rig.walk(2, () => ({ x: 50, y: 70 }), 1);
    const saved = rig.room.save()!;
    expect(JSON.stringify(saved.room.fun)).toBe(before);
    const woken = Room.restore(JSON.parse(JSON.stringify(saved.room)), [...saved.people.values()], rig.now + 60_000);
    woken.handle(2, { t: 'hop', on: false });
    const { x, y } = rig.spot(2);
    expect(woken.takeOutbox().flatMap(({ message: m }) => (m.t === 'fun' ? [m.robot] : [])).at(-1)).toMatchObject({ by: null, from: { x: expect.closeTo(x, 0), y: expect.closeTo(y, 0) } });
  });

  it('can be ridden in a room that was put to sleep before there were rides', () => {
    const saved = new Rig().room.save()!;
    const { robot: _, under: __, rode: ___, ...old } = saved.room.fun!;
    const woken = Room.restore({ ...saved.room, fun: old as FunState }, [...saved.people.values()], 0);
    woken.join({ t: 'hello', v: PROTOCOL, name: 'Geç', look: 'blue', watch: false, key: null }, 'secret-9');
    woken.advance(TEAM.stepMs);
    expect(woken.takeOutbox().flatMap(({ message: m }) => (m.t === 'fun' ? [m.robot] : []))[0]).toBeNull();
  });

  it('after a round it is on its rounds', () => {
    const rig = new Rig();
    rig.mount(1);
    for (const message of calling(1)) rig.do(1, message);
    rig.wait(TEAM.lift.countMs + 1_000);
    rig.do(1, { t: 'hop', on: true });
    expect(rig.heard.get(1)!.flatMap((m) => (m.t === 'fun' ? [m] : [])).every((m) => m.robot !== undefined)).toBe(true);
  });
});

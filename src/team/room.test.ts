import { describe, expect, it } from 'vitest';
import { CONFIG, stationOf, type Point } from '../engine';
import { OFFICE } from '../settings/office';
import { answersOf } from './bot';
import { BASEMENT, BASEMENT_ROOM, OFFICE_ELEVATOR, RIDING } from './building';
import { TEAM } from './config';
import { OFFER_SPOTS } from './things';
import { DOT, PROTOCOL, type AlarmInfo, type ClientMessage, type Dot, type RoomEvent, type ServerMessage } from './protocol';
import { printedStats } from './gazette';
import type { Stats } from './person';
import { Room } from './room';
import { testId } from './testing';
import { BUILDING_NAMES } from './words';
import { COUNT_MS, calling } from './testing';

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;
const ANSWERS = answersOf(OFFICE);

/** A room driven by hand: people do exactly what a test tells them. */
class Rig {
  readonly room: Room;
  readonly inbox = new Map<number, ServerMessage[]>();
  readonly events: { at: number; event: RoomEvent }[] = [];
  readonly dots = new Map<number, Dot>();

  constructor(seed = 5, players = 0, cats = 0) {
    this.room = new Room(seed);
    // The hidden cats have tests of their own (cat.test.ts); the rest of the rules goes without them.
    Object.assign(this.room, { cats: false });
    for (let i = 0; i < players + cats; i++) this.join(i >= players);
  }

  join(watch = false, key: string | null = null, hasId = true): number {
    const n = this.inbox.size + 1;
    const joined = this.room.join({ t: 'hello', v: PROTOCOL, name: `Kişi ${n}`, look: 'blue', watch, key, ...(hasId ? { who: testId(n) } : {}) }, `secret-${n}`);
    this.collect();
    return 'id' in joined ? joined.id : 0;
  }
  do(id: number, message: ClientMessage): void {
    this.room.handle(id, message);
    this.collect();
  }
  wait(ms: number): void {
    for (let i = 0; i < ms; i += TEAM.stepMs) {
      this.room.advance(TEAM.stepMs);
      this.collect();
    }
  }
  /** Walks in honest steps. */
  walk(id: number, goal: Point): void {
    for (let i = 0; i < 60; i++) {
      const [, x, y] = this.dots.get(id)!;
      const left = Math.hypot(goal.x - x, goal.y - y);
      const share = Math.min(1, 4 / Math.max(left, 0.01));
      this.do(id, { t: 'move', x: x + (goal.x - x) * share, y: y + (goal.y - y) * share, w: left > 4 });
      this.wait(TEAM.stepMs);
      if (left < 1) return;
    }
  }
  last<T extends ServerMessage['t']>(id: number, t: T): Of<T> | undefined {
    return (this.inbox.get(id) ?? []).filter((m): m is Of<T> => m.t === t).at(-1);
  }
  notes(id: number): string[] {
    return (this.inbox.get(id) ?? []).flatMap((m) => (m.t === 'note' ? [m.k] : []));
  }
  start(nights = 3): void {
    for (const m of calling(nights)) this.do(1, m);
    this.wait(COUNT_MS);
  }
  toNight(): void {
    this.start();
    this.until(() => this.room.phase === 'night');
  }
  until(done: () => boolean, seconds = 900): void {
    for (let ms = 0; !done(); ms += TEAM.stepMs) {
      if (ms > seconds * 1000) throw new Error('Waited in vain');
      this.wait(TEAM.stepMs);
    }
  }
  home(id: number): number | null {
    return this.last(1, 'people')!.people.find((p) => p.id === id)!.home;
  }
  crew(floor: number): number[] {
    return this.last(1, 'people')!.people.filter((p) => p.home === floor).map((p) => p.id);
  }
  place(id: number): number {
    return this.last(id, 'place')!.at;
  }
  /** Alarms open on a floor, put together from what somebody there was told. */
  alarms(id: number): AlarmInfo[] {
    const open = new Map<number, AlarmInfo>();
    for (const m of this.inbox.get(id)!) {
      if (m.t === 'place') {
        open.clear();
        for (const a of m.alarms) open.set(a.id, a);
      }
      if (m.t !== 's') continue;
      for (const e of m.ev ?? []) {
        if (e.e === 'open') open.set(e.alarm.id, e.alarm);
        if (e.e === 'close') open.delete(e.id);
      }
    }
    return [...open.values()];
  }

  private collect(): void {
    for (const { to, message } of this.room.takeOutbox()) {
      for (const id of to) this.inbox.set(id, [...(this.inbox.get(id) ?? []), message]);
      if (message.t !== 's') continue;
      for (const event of message.ev ?? []) this.events.push({ at: message.at, event });
      for (const dot of message.p ?? []) this.dots.set(dot[0], dot);
    }
  }
}

const front = (station: string): Point => stationOf(OFFICE, station).front;
const nightOf = (rig: Rig): number => rig.last(1, 'night')?.night ?? 0;

describe('the lobby', () => {
  it('takes twenty players, refuses the next one, and still lets them watch', () => {
    const rig = new Rig(1, TEAM.maxPlayers);
    const hello = { t: 'hello', v: PROTOCOL, name: 'Geç', look: 'blue', watch: false, key: null } as const;
    expect(rig.room.join(hello, 'secret-late')).toEqual({ refused: 'full' });
    expect(rig.room.join({ ...hello, watch: true }, 'secret-cat')).toHaveProperty('id');
    for (let i = 1; i < TEAM.maxWatchers; i++) rig.join(true);
    expect(rig.room.join({ ...hello, watch: true }, 'secret-more')).toEqual({ refused: 'full' });
  });

  it('gives a name to whoever has none, and only the host can start', () => {
    const rig = new Rig(1, 2);
    rig.room.join({ t: 'hello', v: PROTOCOL, name: '', look: 'green', watch: false, key: null }, 'secret-9');
    rig.wait(TEAM.stepMs);
    expect(rig.last(1, 'people')!.people[2]!.name).toBe('Misafir 3');
    for (const m of calling(3)) rig.do(2, m);
    rig.wait(COUNT_MS);
    expect(rig.room.phase).toBe('lobby');
    rig.start();
    expect(rig.room.phase).toBe('draw');
  });

  it('needs two players', () => {
    const rig = new Rig(1, 1, 1);
    rig.start();
    expect(rig.room.phase).toBe('lobby');
    expect(rig.notes(1)).toEqual(['too-few']);
  });

  it('hands the host role on when the host leaves', () => {
    const rig = new Rig(1, 3);
    rig.room.drop(1);
    for (const m of calling(2)) rig.do(2, m);
    rig.wait(COUNT_MS);
    expect(rig.room.phase).toBe('draw');
  });

  it('never sends anybody the key of somebody else', () => {
    const rig = new Rig(1, 3);
    rig.toNight();
    for (const [id, messages] of rig.inbox) {
      const text = JSON.stringify(messages);
      for (const other of [1, 2, 3]) expect(text.includes(`secret-${other}`)).toBe(other === id);
    }
  });
});

describe('the draw', () => {
  it('spreads people evenly and at random', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const rig = new Rig(seed, 14);
      rig.start();
      const sizes = [0, 1, 2].map((f) => rig.crew(f).length);
      expect([...sizes].sort()).toEqual([4, 5, 5]);
      seen.add(rig.crew(0).join());
    }
    expect(seen.size).toBeGreaterThan(8);
  });
});

describe('walking', () => {
  it('follows the client only as fast as legs go, and never through walls', () => {
    const rig = new Rig(1, 2);
    rig.toNight();
    rig.wait(1000);
    const [, x, y] = rig.dots.get(1)!;
    rig.do(1, { t: 'move', x: 1000, y, w: true });
    rig.wait(TEAM.stepMs);
    const jumped = rig.dots.get(1)![1] - x;
    expect(jumped).toBeGreaterThan(5);
    expect(jumped).toBeLessThan(38);
    for (let i = 0; i < 40; i++) {
      rig.do(1, { t: 'move', x: 1000, y: -1000, w: true });
      rig.wait(TEAM.stepMs);
    }
    const { floor } = OFFICE.room;
    expect(rig.dots.get(1)!.slice(1, 3)).toEqual([floor.x + floor.w, floor.y]);
  });

  it('gains nothing from sending more often', () => {
    const cover = (perStep: number): number => {
      const rig = new Rig(1, 2);
      rig.toNight();
      rig.wait(1000);
      const from = rig.dots.get(1)!;
      for (let i = 0; i < 4; i++) {
        for (let k = 0; k < perStep; k++) rig.do(1, { t: 'move', x: from[1], y: 1000, w: true });
        rig.wait(TEAM.stepMs);
      }
      return rig.dots.get(1)![2] - from[2];
    };
    expect(cover(20)).toBeCloseTo(cover(1), 1);
  });
});

describe('alarms', () => {
  const withAlarm = (): { rig: Rig; alarm: AlarmInfo } => {
    const rig = new Rig(5, 2);
    rig.toNight();
    rig.until(() => rig.alarms(1).length > 0);
    return { rig, alarm: rig.alarms(1)[0]! };
  };

  it('never tells a client the answer', () => {
    const { rig } = withAlarm();
    rig.wait(20_000);
    expect(JSON.stringify([...rig.inbox.values()])).not.toContain('"answer"');
  });

  it('cannot be answered from across the room', () => {
    const { rig, alarm } = withAlarm();
    rig.walk(1, OFFICE.room.rest.front);
    rig.do(1, { t: 'act', id: alarm.id, a: ANSWERS.get(alarm.text)! });
    expect(rig.alarms(1).map((a) => a.id)).toContain(alarm.id);
  });

  it('belongs to whoever presses first; the second only hears about it', () => {
    const { rig, alarm } = withAlarm();
    for (const id of [1, 2]) rig.walk(id, front(alarm.station));
    const answer = ANSWERS.get(alarm.text)!;
    rig.do(1, { t: 'act', id: alarm.id, a: answer });
    rig.do(2, { t: 'act', id: alarm.id, a: answer === 'ignore' ? 'scale' : 'ignore' });
    rig.wait(TEAM.stepMs);
    const closed = rig.events.flatMap(({ event }) => (event.e === 'close' && event.id === alarm.id ? [event] : []));
    expect(new Set(closed.map((c) => JSON.stringify(c))).size).toBe(1);
    expect(closed[0]).toMatchObject({ how: 'correct', by: 1, cost: 0 });
    expect(rig.notes(2)).toEqual(['late']);
    expect(rig.last(1, 's')!.b?.[0]?.meter ?? 100_000).toBe(100_000);
  });

  it('tell what the station says and what there is to see, and keep what it is up to for themselves', () => {
    const { rig } = withAlarm();
    rig.until(() => rig.events.some(({ event }) => event.e === 'close' && event.how === 'timeout'));
    const lines = Object.values(OFFICE.voices).flatMap((v) => Object.values(v.lines).flat());
    const alarms = rig.events.flatMap(({ event }) => (event.e === 'open' ? [event.alarm] : []));
    expect(alarms.length).toBeGreaterThan(3);
    for (const a of alarms) {
      const line = lines.find((l) => l.alarm.text === a.text)!;
      expect(a).toMatchObject({ say: line.say, sounds: line.sounds });
      expect(Object.keys(a).sort()).toEqual(['chain', 'clue', 'ends', 'id', 'lasts', 'say', 'sounds', 'station', 'text']);
      expect(JSON.stringify(a)).not.toContain(line.after);
    }
    const late = rig.events.flatMap(({ event }) => (event.e === 'close' && event.how === 'timeout' ? [event] : []));
    expect(late.length).toBeGreaterThan(0);
    for (const c of late) expect(OFFICE.voices[c.station]!.late).toContain(c.says);
  });

  it('do not say who got one wrong', () => {
    const { rig, alarm } = withAlarm();
    rig.walk(1, front(alarm.station));
    rig.do(1, { t: 'act', id: alarm.id, a: ANSWERS.get(alarm.text) === 'scale' ? 'restart' : 'scale' });
    rig.wait(TEAM.stepMs);
    const closed = rig.events.find(({ event }) => event.e === 'close' && event.id === alarm.id)!.event;
    expect(closed).toMatchObject({ by: null });
    expect(closed).not.toMatchObject({ how: 'correct' });
  });
});

/** Plays until the chain opens on the only floor, with everybody else's alarms left alone. */
function chainOf(players: number, seed = 5): { rig: Rig; parts: AlarmInfo[] } {
  const rig = new Rig(seed, players);
  rig.toNight();
  // Losing the first night to nobody answering would end the game: keep the meter up.
  rig.until(() => {
    for (const a of rig.alarms(1)) keep(rig, a);
    return rig.alarms(1).some((a) => a.chain);
  });
  return { rig, parts: rig.alarms(1).filter((a) => a.chain) };
}
/** Everybody is put where they are needed; only the rules around the chain matter here. */
function keep(rig: Rig, alarm: AlarmInfo): void {
  if (alarm.chain) return;
  const person = teleport(rig, 1);
  Object.assign(person, front(alarm.station));
  rig.do(1, { t: 'act', id: alarm.id, a: ANSWERS.get(alarm.text)! });
}
/** The person behind an id; a test may move furniture that a client may not. */
function teleport(rig: Rig, id: number): { x: number; y: number; energy: number; here: boolean } {
  return (rig.room as unknown as { people: Map<number, { x: number; y: number; energy: number; here: boolean }> }).people.get(id)!;
}

/** Walks there and stops, as somebody does who has a say. */
const stand = (rig: Rig, id: number, spot: Point): void => rig.walk(id, spot);

describe('the chain', () => {
  const press = (rig: Rig, id: number, part: AlarmInfo): void => {
    Object.assign(teleport(rig, id), front(part.station));
    rig.do(id, { t: 'act', id: part.id, a: ANSWERS.get(part.text)! });
  };
  const outcome = (rig: Rig): string | undefined =>
    rig.events.flatMap(({ event }) => (event.e === 'chain' && event.is !== 'open' ? [event.is] : []))[0];

  it('needs three people at three stations at the same moment', () => {
    const { rig, parts } = chainOf(3);
    expect(parts).toHaveLength(3);
    press(rig, 1, parts[0]!);
    press(rig, 2, parts[1]!);
    rig.wait(500);
    expect(outcome(rig)).toBeUndefined();
    expect(rig.dots.get(1)![4] & DOT.holding).toBeTruthy();
    press(rig, 3, parts[2]!);
    rig.wait(TEAM.stepMs);
    expect(outcome(rig)).toBe('solved');
  });

  it('is not solved by one person running from station to station', () => {
    const { rig, parts } = chainOf(3);
    for (const part of parts) {
      press(rig, 1, part);
      rig.wait(TEAM.stepMs);
    }
    expect(outcome(rig)).toBeUndefined();
    expect(rig.alarms(1).filter((a) => a.chain)).toHaveLength(3);
  });

  it('lets go when somebody walks away too early', () => {
    const { rig, parts } = chainOf(3);
    press(rig, 1, parts[0]!);
    Object.assign(teleport(rig, 1), OFFICE.room.rest.front);
    rig.wait(TEAM.stepMs);
    press(rig, 2, parts[1]!);
    press(rig, 3, parts[2]!);
    rig.wait(500);
    expect(outcome(rig)).toBeUndefined();
  });

  it('breaks on a wrong answer', () => {
    const { rig, parts } = chainOf(3);
    Object.assign(teleport(rig, 1), front(parts[0]!.station));
    rig.do(1, { t: 'act', id: parts[0]!.id, a: ANSWERS.get(parts[0]!.text) === 'scale' ? 'restart' : 'scale' });
    rig.wait(TEAM.stepMs);
    expect(outcome(rig)).toBe('failed');
  });

  it('asks a floor of two for two people, and a crew that shrank for as many as are left', () => {
    const { rig, parts } = chainOf(2);
    expect(parts).toHaveLength(2);
    press(rig, 1, parts[0]!);
    rig.wait(TEAM.stepMs);
    expect(outcome(rig)).toBeUndefined();
    press(rig, 2, parts[1]!);
    rig.wait(TEAM.stepMs);
    expect(outcome(rig)).toBe('solved');

    const less = chainOf(3);
    less.rig.room.drop(3);
    less.rig.wait(TEAM.absentMs);
    press(less.rig, 1, less.parts[0]!);
    less.rig.wait(TEAM.stepMs);
    expect(less.rig.alarms(1).filter((a) => a.chain)).toHaveLength(3);
    press(less.rig, 2, less.parts[1]!);
    press(less.rig, 2, less.parts[2]!);
    less.rig.wait(TEAM.stepMs);
    expect(outcome(less.rig)).toBe('solved');
  });
});

describe('coffee', () => {
  it('is brewed for one person at a time, first come first served', () => {
    const rig = new Rig(5, 2);
    rig.toNight();
    for (const id of [1, 2]) Object.assign(teleport(rig, id), OFFICE.room.rest.front, { energy: 0.2, fresh: false });
    rig.wait(TEAM.stepMs);
    expect(rig.dots.get(1)![4] & DOT.brewing).toBeTruthy();
    expect(rig.dots.get(2)![4] & DOT.waiting).toBeTruthy();
    rig.wait(TEAM.energy.brewMs);
    expect(rig.dots.get(1)![3]).toBeGreaterThan(95);
    expect(rig.dots.get(2)![3]).toBeLessThan(25);
    rig.wait(TEAM.energy.brewMs);
    expect(rig.dots.get(2)![3]).toBeGreaterThan(95);
  });
});

describe('the elevator', () => {
  const ride = (rig: Rig, id: number, to: number): void => {
    Object.assign(teleport(rig, id), OFFICE_ELEVATOR);
    rig.do(id, { t: 'ride', to });
  };

  it('takes three seconds, and two guests at most', () => {
    const rig = new Rig(5, 12);
    rig.toNight();
    const [a, b, c] = rig.crew(0) as [number, number, number];
    rig.do(a, { t: 'ride', to: 1 });
    Object.assign(teleport(rig, a), OFFICE.room.rest.front);
    rig.do(a, { t: 'ride', to: 1 });
    expect(rig.place(a)).toBe(0);
    ride(rig, a, 1);
    ride(rig, b, 1);
    ride(rig, c, 1);
    expect(rig.notes(c)).toEqual(['guests-full']);
    expect([a, b, c].map((id) => rig.place(id))).toEqual([RIDING, RIDING, 0]);
    rig.wait(TEAM.ride.ms - TEAM.stepMs);
    expect(rig.place(a)).toBe(RIDING);
    rig.wait(TEAM.stepMs);
    expect(rig.place(a)).toBe(1);
    // One goes back, another may come.
    ride(rig, a, 0);
    ride(rig, c, 1);
    expect(rig.place(c)).toBe(RIDING);
  });

  it('brings guests home in the morning', () => {
    const rig = new Rig(5, 6);
    rig.toNight();
    const guest = rig.crew(0)[0]!;
    ride(rig, guest, 1);
    rig.until(() => rig.room.phase !== 'night');
    if (rig.room.phase === 'morning') {
      rig.until(() => rig.room.phase === 'night');
      expect(rig.place(guest)).toBe(0);
    }
  });

  it('goes to the basement only while the lights are out', () => {
    const rig = new Rig(5, 2);
    rig.toNight();
    ride(rig, 1, BASEMENT);
    expect(rig.notes(1)).toEqual(['basement-closed']);
  });
});

/** Somebody shows that they are awake, without doing anything that matters. */
const stir = (rig: Rig): void => rig.do(rig.last(1, 'people')!.people.find((p) => p.here && !p.watch)!.id, { t: 'vote', n: 9 });

/** Keeps every floor from falling although nobody answers any alarm. */
function refill(rig: Rig): void {
  const { floors } = rig.room as unknown as { floors: { game: { _meter: number } | null }[] };
  for (const { game } of floors) if (game) game._meter = 100_000;
}

/** Waits without anybody falling or falling asleep. */
function calm(rig: Rig, ms: number): void {
  for (let i = 0; i < ms; i += TEAM.stepMs) {
    refill(rig);
    stir(rig);
    rig.wait(TEAM.stepMs);
  }
}

/** Runs into the night of the blackout. */
function blackoutOf(players: number): Rig {
  const rig = new Rig(8, players);
  rig.toNight();
  rig.until(() => {
    refill(rig);
    stir(rig);
    return rig.events.some(({ event }) => event.e === 'blackout');
  });
  return rig;
}

describe('the blackout', () => {
  const stand = (rig: Rig, id: number, floor: number): void => {
    Object.assign(teleport(rig, id), OFFICE_ELEVATOR);
    rig.do(id, { t: 'ride', to: BASEMENT });
    calm(rig, TEAM.ride.ms);
    expect(rig.place(id)).toBe(BASEMENT);
    Object.assign(teleport(rig, id), BASEMENT_ROOM.switches[floor]);
  };

  it('ends when one person from every floor holds its switch for three seconds', () => {
    const rig = blackoutOf(6);
    expect([2, 3]).toContain(nightOf(rig));
    const [a, b] = [rig.crew(0)[0]!, rig.crew(1)[0]!];
    stand(rig, a, 0);
    // Neither the wrong switch counts, nor the right one held by somebody from another floor.
    stand(rig, b, 0);
    stand(rig, rig.crew(0)[1]!, 1);
    calm(rig, 4000);
    expect(rig.last(a, 's')).toBeDefined();
    expect(rig.events.some(({ event }) => event.e === 'blackout' && event.is === 'solved')).toBe(false);
    Object.assign(teleport(rig, b), BASEMENT_ROOM.switches[1]);
    calm(rig, TEAM.blackout.holdMs);
    expect(rig.events.some(({ event }) => event.e === 'blackout' && event.is === 'solved')).toBe(false);
    calm(rig, 2 * TEAM.stepMs);
    expect(rig.events.some(({ event }) => event.e === 'blackout' && event.is === 'solved')).toBe(true);
    // And everybody is on the way back up.
    expect([rig.place(a), rig.place(b)]).toEqual([RIDING, RIDING]);
    calm(rig, TEAM.ride.ms);
    expect([rig.place(a), rig.place(b)]).toEqual([0, 1]);
    // The gazette hears of it
    rig.until(() => rig.room.phase === 'end');
    expect(rig.last(a, 'end')!.lit).toBe(true);
  });

  it('costs every floor when nobody goes down in 45 seconds', () => {
    const rig = blackoutOf(6);
    const { ends } = rig.last(1, 's')!.x!;
    const missed = (): RoomEvent[] => rig.events.map(({ event }) => event).filter((e) => e.e === 'blackout' && e.is === 'missed');
    rig.until(() => {
      refill(rig);
      stir(rig);
      return rig.room.now >= ends - TEAM.stepMs;
    });
    expect(missed()).toEqual([]);
    calm(rig, TEAM.stepMs);
    expect(missed()[0]).toMatchObject({ cost: TEAM.blackout.cost });
    for (const floor of rig.last(1, 's')!.b!) expect(floor.meter).toBeLessThanOrEqual(100_000 - TEAM.blackout.cost);
  });

  it('starts counting again when somebody lets go too early', () => {
    const rig = blackoutOf(6);
    const [a, b] = [rig.crew(0)[0]!, rig.crew(1)[0]!];
    stand(rig, a, 0);
    stand(rig, b, 1);
    calm(rig, TEAM.blackout.holdMs - 500);
    Object.assign(teleport(rig, a), BASEMENT_ROOM.start);
    calm(rig, 250);
    Object.assign(teleport(rig, a), BASEMENT_ROOM.switches[0]);
    calm(rig, TEAM.blackout.holdMs - 250);
    expect(rig.events.some(({ event }) => event.e === 'blackout' && event.is === 'solved')).toBe(false);
    calm(rig, 750);
    expect(rig.events.some(({ event }) => event.e === 'blackout' && event.is === 'solved')).toBe(true);
  });

  it('does not wait for a floor whose crew has lost the connection', () => {
    const rig = blackoutOf(6);
    const [a, away] = [rig.crew(1)[0]!, rig.crew(0)];
    for (const id of away) rig.room.drop(id);
    stand(rig, a, 1);
    // Reloading the page is not enough to be excused.
    calm(rig, TEAM.blackout.holdMs + 1000);
    expect(rig.events.some(({ event }) => event.e === 'blackout' && event.is === 'solved')).toBe(false);
    calm(rig, TEAM.absentMs);
    expect(rig.events.some(({ event }) => event.e === 'blackout' && event.is === 'solved')).toBe(true);
  });
});

describe('a fallen floor', () => {
  it('turns its people into rovers without a guest limit', () => {
    const rig = new Rig(5, 12);
    rig.toNight();
    const { floors } = rig.room as unknown as { floors: { debt: number }[] };
    floors[0]!.debt = 1000;
    rig.wait(30_000);
    expect(rig.last(1, 'people')).toBeDefined();
    const crew = rig.crew(0);
    expect(rig.notes(crew[0]!)).toContain('roving');
    for (const id of crew) {
      Object.assign(teleport(rig, id), OFFICE_ELEVATOR);
      rig.do(id, { t: 'ride', to: 1 });
    }
    rig.wait(TEAM.ride.ms);
    expect(crew.map((id) => rig.place(id))).toEqual(crew.map(() => 1));
    // And the way back leads nowhere for others.
    const other = rig.crew(1)[0]!;
    Object.assign(teleport(rig, other), OFFICE_ELEVATOR);
    rig.do(other, { t: 'ride', to: 0 });
    expect(rig.notes(other)).toEqual(['floor-dark']);
  });
});

describe('owls', () => {
  it('go anywhere at once, hoot, and leave alarms alone', () => {
    const rig = new Rig(5, 6, 1);
    const owl = 7;
    rig.toNight();
    rig.do(owl, { t: 'ride', to: 1 });
    expect(rig.place(owl)).toBe(1);
    const friend = rig.crew(1)[0]!;
    rig.do(owl, { t: 'emote', k: 'hoot' });
    rig.do(friend, { t: 'emote', k: 'hoot' });
    rig.wait(TEAM.stepMs);
    expect(rig.events.filter(({ event }) => event.e === 'emote').map(({ event }) => event)).toEqual([{ e: 'emote', by: owl, k: 'hoot' }]);

    rig.until(() => rig.alarms(owl).length > 0);
    const alarm = rig.alarms(owl)[0]!;
    Object.assign(teleport(rig, owl), front(alarm.station));
    rig.do(owl, { t: 'act', id: alarm.id, a: ANSWERS.get(alarm.text)! });
    rig.wait(TEAM.stepMs);
    expect(rig.alarms(owl).map((a) => a.id)).toContain(alarm.id);
  });

  it('leave the coffee machine to the people, and refill nobody', () => {
    const rig = new Rig(5, 2, 1);
    rig.toNight();
    for (const id of [3, 1]) Object.assign(teleport(rig, id), OFFICE.room.rest.front, { energy: 0.2, fresh: false });
    rig.wait(500);
    expect(rig.dots.get(3)![4] & (DOT.brewing | DOT.waiting)).toBe(0);
    expect(rig.dots.get(1)![4] & DOT.brewing).toBeTruthy();
    Object.assign(teleport(rig, 2), { x: 40, y: 60, energy: 0.3 });
    Object.assign(teleport(rig, 3), { x: 42, y: 60 });
    rig.wait(5000);
    expect(rig.dots.get(2)![3]).toBeLessThanOrEqual(30);
  });

  it('turn their heads to a station before it rings, two of them at a time, and only once they have settled', () => {
    const rig = new Rig(5, 4, 4);
    rig.toNight();
    const stations = OFFICE.room.stations.slice(0, 4);
    [5, 6, 7, 8].forEach((id, i) => Object.assign(teleport(rig, id), stations[i]!.front, { fresh: false }));
    rig.wait(30_000);
    const told = rig.events.flatMap(({ event }) => (event.e === 'owl' ? [event] : []));
    expect(told.length).toBeGreaterThan(2);
    // The first two of them that sit anywhere, however many there are
    expect(new Set(told.map((e) => e.station))).toEqual(new Set(stations.slice(0, 2).map((s) => s.id)));
    const opened = rig.inbox.get(1)!.flatMap((m) => (m.t === 's' ? (m.ev ?? []).flatMap((e) => (e.e === 'open' ? [{ station: e.alarm.station, at: m.now }] : [])) : []));
    for (const { station, at } of told) {
      const rings = opened.find((o) => o.station === station && Math.abs(o.at - at) <= 2 * TEAM.stepMs);
      if (at < rig.room.now - 1000) expect(rings, station).toBeDefined();
    }
    expect(rig.dots.get(5)![4] & DOT.perched).toBeTruthy();
    // In flight nobody sees anything
    const before = told.length;
    for (let i = 0; i < 80; i++) {
      for (const id of [5, 6, 7, 8]) rig.do(id, { t: 'move', x: 40 + (i % 2) * 3, y: 60, w: true });
      rig.wait(TEAM.stepMs);
    }
    expect(rig.events.filter(({ event }) => event.e === 'owl').length - before).toBeLessThanOrEqual(1);
  });

  it('is what latecomers are until the next game', () => {
    const rig = new Rig(5, 4);
    rig.toNight();
    const late = rig.join();
    rig.wait(TEAM.stepMs);
    expect(rig.last(1, 'people')!.people.find((p) => p.id === late)).toMatchObject({ watch: true, home: null });
    rig.until(() => rig.room.phase === 'end');
    expect(rig.last(1, 'end')!.people.find((p) => p.id === late)!.title).toBe('owl');
    rig.do(1, { t: 'again' });
    expect(rig.last(1, 'people')!.people.find((p) => p.id === late)!.watch).toBe(false);
    rig.start();
    expect(rig.home(late)).not.toBeNull();
  });
});

describe('signals', () => {
  it('for help light up the floor in everybody’s strip', () => {
    const rig = new Rig(5, 6);
    rig.toNight();
    const caller = rig.crew(1)[0]!;
    rig.do(caller, { t: 'emote', k: 'help' });
    rig.do(caller, { t: 'emote', k: 'ok' });
    rig.wait(TEAM.stepMs);
    const other = rig.crew(0)[0]!;
    expect(rig.last(other, 's')!.b![1]!.help).toBeGreaterThan(rig.room.now);
    // The other floor sees the light, not the balloon; and one signal at a time.
    expect(rig.events.map(({ event }) => event).filter((e) => e.e === 'emote')).toEqual([{ e: 'emote', by: caller, k: 'help' }]);
    expect(rig.last(other, 's')!.ev ?? []).toEqual([]);
  });
});

describe('losing the connection', () => {
  it('keeps the place of a player, who comes back as the same person', () => {
    const rig = new Rig(5, 4);
    rig.toNight();
    rig.walk(2, { x: 30, y: 70 });
    const before = rig.dots.get(2)!;
    rig.room.drop(2);
    rig.wait(5000);
    expect(rig.dots.get(2)![4] & DOT.away).toBeTruthy();
    expect(rig.last(1, 'people')!.people.find((p) => p.id === 2)!.here).toBe(false);
    expect(rig.join(false, 'secret-2')).toBe(2);
    expect(rig.last(2, 'welcome')!.back).toBe(true);
    expect(rig.last(2, 'place')).toMatchObject({ at: 0, x: before[1], y: before[2] });
    expect(rig.last(2, 'place')!.rules).not.toBeNull();
  });

  it('gives nobody somebody else’s place for a wrong key', () => {
    const rig = new Rig(5, 4);
    rig.toNight();
    rig.room.drop(2);
    expect(rig.join(false, 'secret-x')).toBe(5);
  });
});

describe('sleeping', () => {
  it('keeps an idle room as plain data, and refuses during a game', () => {
    const rig = new Rig(5, 3, 1);
    rig.do(1, { t: 'move', x: 40, y: 60, w: false });
    const saved = JSON.parse(JSON.stringify({ room: rig.room.save()!.room, people: [...rig.room.save()!.people.values()] }));
    const woken = Room.restore(saved.room, saved.people, 99_000);
    expect(woken.save()).toEqual(rig.room.save());
    for (const m of calling(2)) woken.handle(1, m);
    woken.advance(COUNT_MS);
    expect(woken.phase).toBe('draw');
    expect(woken.save()).toBeNull();
  });
});

/** The room's insides, for results that would take an evening to play for. */
interface Inside {
  floors: { alive: boolean; nights: number; slept: number; score: number; meter: number; game: { plan: { script: { chain: { story: { parts: unknown[] } } | null }; config: { hours: { spawnInterval: number }[] } } } | null }[];
}
const inside = (rig: Rig): Inside => rig.room as unknown as Inside;

describe('the host', () => {
  it('is stood in for while away, by a player rather than a cat, and takes over again', () => {
    const rig = new Rig(5, 0);
    for (const watch of [false, true, false]) rig.join(watch);
    const host = (): number => rig.last(3, 'people')!.host;
    rig.wait(TEAM.stepMs);
    expect(host()).toBe(1);
    rig.room.drop(1);
    rig.wait(TEAM.stepMs);
    expect(host()).toBe(3);
    rig.join(false, 'secret-1');
    rig.wait(TEAM.stepMs);
    expect(host()).toBe(1);
    // Away for good: the stand-in keeps the role.
    rig.room.drop(1);
    rig.wait(TEAM.awayMs + TEAM.stepMs);
    expect(rig.last(3, 'people')!.people.map((p) => p.id)).toEqual([2, 3]);
    expect(rig.join(false, 'secret-1')).toBe(4);
    rig.wait(TEAM.stepMs);
    expect(host()).toBe(3);
  });

  it('is the only one who can call everybody back down', () => {
    const rig = new Rig(5, 2);
    rig.toNight();
    rig.until(() => rig.room.phase === 'end');
    rig.do(2, { t: 'again' });
    expect(rig.room.phase).toBe('end');
    rig.do(1, { t: 'again' });
    expect(rig.room.phase).toBe('lobby');
  });

  it('can send somebody out, whose key is worth nothing after that', () => {
    const rig = new Rig(5, 3);
    rig.do(2, { t: 'kick', id: 3 });
    rig.do(1, { t: 'kick', id: 1 });
    expect(rig.room.takeDismissed()).toEqual([]);
    rig.do(1, { t: 'kick', id: 3 });
    expect(rig.room.takeDismissed()).toEqual([{ id: 3, why: 'kicked' }]);
    rig.wait(TEAM.stepMs);
    expect(rig.last(1, 'people')!.people.map((p) => p.id)).toEqual([1, 2]);
    expect(rig.join(false, 'secret-3')).toBe(0);
    // Also in the middle of a game.
    rig.toNight();
    rig.do(1, { t: 'kick', id: 2 });
    rig.wait(1000);
    expect(rig.last(1, 'people')!.people.map((p) => p.id)).toEqual([1]);
  });
});

describe('the building', () => {
  it('has a name from the seed, which only the owner can change, and only in the lobby', () => {
    const rig = new Rig(5, 2);
    const usual = rig.last(1, 'lobby')!.building;
    expect(BUILDING_NAMES).toContain(usual);
    expect(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((seed) => new Rig(seed, 1).last(1, 'lobby')!.building)).size).toBeGreaterThan(3);
    rig.do(2, { t: 'building', name: 'Benim Han' });
    expect(rig.last(1, 'lobby')!.building).toBe(usual);
    rig.do(1, { t: 'building', name: 'Bizim Han' });
    expect(rig.last(2, 'lobby')!.building).toBe('Bizim Han');
    rig.wait(TEAM.limits.changeMs);
    rig.do(1, { t: 'building', name: '' });
    expect(rig.last(2, 'lobby')!.building).toBe(usual);
    rig.wait(TEAM.limits.changeMs);
    rig.do(1, { t: 'building', name: 'Bizim Han' });
    rig.toNight();
    rig.do(1, { t: 'building', name: 'Geç Han' });
    rig.until(() => rig.room.phase === 'end');
    expect(rig.last(2, 'end')!.building).toBe('Bizim Han');
  });
});

describe('somebody who changes their looks all the time', () => {
  it('is heard once a second, and everybody else gets one list per step', () => {
    const rig = new Rig(5, 6);
    rig.wait(TEAM.stepMs);
    const lists = (): number => rig.inbox.get(2)!.filter((m) => m.t === 'people').length;
    const before = lists();
    for (let i = 0; i < 80; i++) {
      for (let id = 1; id <= 6; id++) {
        rig.do(id, { t: 'look', look: i % 2 === 0 ? 'green' : 'blue' });
        rig.do(id, { t: 'role', watch: i % 2 === 0 });
      }
      rig.wait(TEAM.stepMs);
    }
    expect(lists() - before).toBeGreaterThan(5);
    expect(lists() - before).toBeLessThanOrEqual(11);
  });
});

describe('what somebody wears, and the card behind their name', () => {
  const card = { games: 4, full: 1, badges: 9 };
  const seen = (rig: Rig, id: number) => rig.last(1, 'people')!.people.find((p) => p.id === id)!;

  it('goes to everybody as it came, and changes in the lobby', () => {
    const rig = new Rig(5, 2);
    rig.wait(TEAM.stepMs);
    expect(seen(rig, 2)).toEqual({ id: 2, name: 'Kişi 2', look: 'blue', watch: false, home: null, seat: 0, here: true });
    rig.do(2, { t: 'look', look: 'blue', wear: '30000', card });
    rig.wait(TEAM.limits.changeMs);
    rig.do(1, { t: 'look', look: 'green' });
    expect(seen(rig, 2)).toMatchObject({ look: 'blue', wear: '30000', card });
    // What is left out is off again
    rig.wait(TEAM.limits.changeMs);
    rig.do(2, { t: 'look', look: 'pink' });
    rig.wait(TEAM.limits.changeMs);
    expect(seen(rig, 2)).toEqual({ id: 2, name: 'Kişi 2', look: 'pink', watch: false, home: null, seat: 0, here: true });
  });

  it('is on the roof as well, and the title of the round stays with them downstairs and through a sleep', () => {
    const rig = new Rig(5, 3);
    rig.do(2, { t: 'look', look: 'sand', wear: '04000', card });
    rig.toNight();
    rig.do(2, { t: 'look', look: 'blue' });
    rig.until(() => rig.room.phase === 'end');
    const { title } = rig.last(1, 'end')!.people.find((p) => p.id === 2)!;
    expect(rig.last(1, 'end')!.people.find((p) => p.id === 2)).toMatchObject({ look: 'sand', wear: '04000' });
    rig.do(2, { t: 'look', look: 'sand', wear: '04000', card: { ...card, games: 5 } });
    rig.do(1, { t: 'again' });
    expect(seen(rig, 2)).toMatchObject({ look: 'sand', wear: '04000', card: { ...card, games: 5 }, title });
    const { room, people } = rig.room.save()!;
    const heard = (saved: Parameters<typeof Room.restore>[1]) => {
      const woken = Room.restore(room, saved, 5e6);
      woken.join({ t: 'hello', v: PROTOCOL, name: 'Yeni', look: 'blue', watch: true, key: null }, 'secret-new');
      const told = woken.takeOutbox().map((o) => o.message).find((m) => m.t === 'people');
      return told?.t === 'people' ? told.people.find((p) => p.id === 2) : null;
    };
    expect(heard([...people.values()])).toMatchObject({ wear: '04000', card: { games: 5 }, title });
    // A room that fell asleep before there was a wardrobe
    expect(heard([...people.values()].map(({ wear: _w, card: _c, title: _t, ...old }) => old))).toEqual({ id: 2, name: 'Kişi 2', look: 'sand', watch: false, home: null, seat: 0, here: true });
  });
});

describe('coming back', () => {
  it('keeps a player in the draw who blinks before the doors shut', () => {
    const rig = new Rig(3, 5);
    rig.start(3);
    rig.room.drop(2);
    rig.wait(2000);
    expect(rig.join(false, 'secret-2')).toBe(2);
    rig.until(() => rig.room.phase === 'night');
    expect(rig.last(1, 'people')!.people.find((p) => p.id === 2)).toMatchObject({ watch: false });
    expect(rig.home(2)).not.toBeNull();
  });

  it('sends the numbers of every player to everybody, with the number of the round, and none for cats', () => {
    const rig = new Rig(5, 3);
    const watcher = rig.join(true, 'secret-cat')!;
    for (const round of [1, 2]) {
      rig.toNight();
      rig.until(() => rig.room.phase === 'end');
      const { people, round: played } = rig.last(watcher, 'end')!;
      expect(played).toBe(round);
      expect(rig.last(1, 'end')!.people).toEqual(people);
      const mine = people.find((p) => p.id === 1)!.numbers!;
      // Whoever answers early hears of it, nobody else
      const { blind, ...own } = rig.last(1, 'own')!.numbers;
      expect(Number.isInteger(blind)).toBe(true);
      expect(mine).toMatchObject(own);
      expect(Object.values(mine).every((n) => Number.isInteger(n))).toBe(true);
      expect(Object.keys(mine).sort()).toEqual(['asGuest', 'basement', 'brought', 'bumps', 'caught', 'chains', 'coffees', 'detective', 'emotes', 'grabs', 'lastMoment', 'loots', 'paws', 'rides', 'shamed', 'slandered', 'solved', 'walked', 'wrong']);
      expect(people.find((p) => p.id === watcher)).not.toHaveProperty('numbers');
      rig.do(1, { t: 'again' });
    }
  });

  it('tells what the last issue of the gazette was about, also after a sleep, and whether the light came back', () => {
    const rig = new Rig(5, 4);
    const play = (r: Rig): Of<'end'> => {
      r.toNight();
      r.until(() => r.room.phase === 'end');
      return r.last(1, 'end')!;
    };
    const first = play(rig);
    expect(first).toMatchObject({ last: [], lit: false });
    // No clock, no date
    expect(first).not.toHaveProperty('day');
    rig.room.today = () => 12;
    const saved = rig.room.save()!;
    expect(saved.room.printed).toEqual(printedStats(first));
    const { printed: _, ...older } = saved.room;
    expect(Room.restore(older, [...saved.people.values()], 0).save()!.room.printed).toEqual([]);
    expect(Room.restore(saved.room, [...saved.people.values()], 0).save()!.room.printed).toEqual(saved.room.printed);
    rig.do(1, { t: 'again' });
    const second = play(rig);
    expect(second.last).toEqual(printedStats(first));
    expect(second.day).toBe(12);
    // The day it ended on, however late somebody asks
    rig.room.today = () => 13;
    expect(rig.room.save()!.room.result!.day).toBe(12);
  });

  it('shows the result and the own numbers again on the roof', () => {
    const rig = new Rig(5, 3);
    rig.toNight();
    rig.until(() => rig.room.phase === 'end');
    rig.room.drop(2);
    rig.wait(30_000);
    const seen = (t: 'end' | 'own'): number => rig.inbox.get(2)!.filter((m) => m.t === t).length;
    expect([seen('end'), seen('own')]).toEqual([1, 1]);
    expect(rig.join(false, 'secret-2')).toBe(2);
    expect([seen('end'), seen('own')]).toEqual([2, 2]);
    expect(rig.last(2, 'end')!.people.map((p) => p.id)).toContain(2);
  });

  it('is too late for the draw while away in the lobby, but still the same person', () => {
    const rig = new Rig(5, 4);
    rig.room.drop(4);
    rig.toNight();
    expect(rig.crew(0)).toEqual([1, 2, 3]);
    expect(rig.join(false, 'secret-4')).toBe(4);
    rig.wait(TEAM.stepMs);
    expect(rig.last(1, 'people')!.people.find((p) => p.id === 4)).toMatchObject({ watch: true, home: null });
  });

  it('counts only players who are there for the start', () => {
    const rig = new Rig(5, 2);
    rig.room.drop(2);
    rig.start();
    expect(rig.room.phase).toBe('lobby');
    expect(rig.notes(1)).toEqual(['too-few']);
  });
});

describe('whoever comes in the middle', () => {
  /** What the room says to somebody from the moment they connect to the next snapshot. */
  const arrival = (rig: Rig, watch: boolean, key: string | null): ServerMessage[] => {
    const before = key === null ? 0 : rig.inbox.get(2)!.length;
    const id = rig.join(watch, key);
    rig.wait(TEAM.stepMs);
    return rig.inbox.get(id)!.slice(before);
  };
  const named = (): Rig => {
    const rig = new Rig(5, 6);
    rig.do(1, { t: 'building', name: 'Bizim Han' });
    return rig;
  };
  const kinds = (messages: readonly ServerMessage[]): string[] => messages.map((m) => m.t);

  it('hears the name of the building and everything about a night', () => {
    for (const key of ['secret-2', null]) {
      const rig = named();
      rig.toNight();
      rig.until(() => rig.alarms(1).length > 0);
      rig.room.drop(2);
      const heard = arrival(rig, key === null, key);
      expect(kinds(heard).slice(0, 4)).toEqual(['welcome', 'people', 'night', 'place']);
      expect(heard[0]).toMatchObject({ building: 'Bizim Han' });
      expect(heard.find((m) => m.t === 's' && m.p && m.b && m.x !== undefined)).toBeDefined();
    }
  });

  it('and about a morning, with the vote as it stands or as it went', () => {
    const rig = named();
    rig.toNight();
    rig.until(() => {
      if (rig.room.phase === 'night') calm(rig, TEAM.stepMs);
      return rig.room.phase === 'morning';
    });
    const mates = rig.crew(rig.home(2)!).filter((id) => id !== 2);
    for (const id of mates) stand(rig, id, OFFER_SPOTS[1]!);
    rig.wait(TEAM.stepMs);
    rig.room.drop(2);
    const open = arrival(rig, false, 'secret-2');
    expect(kinds(open).slice(0, 4)).toEqual(['welcome', 'people', 'morning', 'votes']);
    expect(open[0]).toMatchObject({ building: 'Bizim Han' });
    expect(open[3]).toEqual({ t: 'votes', counts: [0, mates.length, 0], won: null });
    // One of them stands where they were put, and is waited for only so long
    rig.wait(TEAM.vote.sleepyMs);
    rig.room.drop(2);
    const closed = arrival(rig, false, 'secret-2');
    expect(closed[3]).toEqual({ t: 'votes', counts: [0, mates.length, 0], won: 1 });
  });

  it('and about the end', () => {
    const rig = named();
    rig.toNight();
    rig.until(() => rig.room.phase === 'end');
    rig.room.drop(2);
    const back = arrival(rig, false, 'secret-2');
    expect(kinds(back).slice(0, 4)).toEqual(['welcome', 'people', 'end', 'own']);
    expect(back[0]).toMatchObject({ building: 'Bizim Han' });
    expect(arrival(rig, true, null)[0]).toMatchObject({ building: 'Bizim Han' });
  });
});

describe('losing the connection on purpose', () => {
  const allReload = (rig: Rig, ids: readonly number[]): void => {
    for (const id of ids) rig.room.drop(id);
    rig.until(() => rig.room.phase === 'night');
    for (const id of ids) rig.join(false, `secret-${id}`);
  };

  it('does not save the building: slept nights are no nights', () => {
    const rig = new Rig(5, 6);
    rig.start(2);
    const crew = rig.crew(1);
    allReload(rig, crew);
    expect(inside(rig).floors[1]).toMatchObject({ alive: true, slept: 1, game: null });
    rig.until(() => {
      calm(rig, TEAM.stepMs);
      return rig.room.phase === 'end';
    });
    const end = rig.last(1, 'end')!;
    expect(end.floors.every((f) => f.alive)).toBe(true);
    expect(end.floors.map((f) => [f.nights, f.slept])).toEqual([[2, 0], [1, 1]]);
    expect(end).toMatchObject({ full: false, bonus: 0 });
    expect(end.floors.map((f) => f.rank)).toEqual([1, 2]);
  });

  it('does not start a night that nobody is there for', () => {
    const rig = new Rig(5, 8, 1);
    rig.start(2);
    for (let id = 1; id <= 8; id++) rig.room.drop(id);
    rig.wait(TEAM.drawMs + 5000);
    expect(rig.room.phase).toBe('draw');
    rig.join(false, 'secret-3');
    rig.wait(TEAM.stepMs);
    expect(rig.room.phase).toBe('night');
  });

  it('does not buy a gentler night: a crew shrinks only after thirty seconds', () => {
    const pace = (awayMs: number): number => {
      const rig = new Rig(5, 4);
      rig.toNight();
      rig.until(() => {
        calm(rig, TEAM.stepMs);
        return rig.room.phase === 'morning';
      });
      const left = rig.last(1, 'morning')!.next - rig.room.now;
      // Somebody paces up and down, so that nothing is over early
      for (let ms = 0; ms < left - awayMs; ms += TEAM.stepMs) {
        rig.do(1, { t: 'move', x: 40 + (ms % 1000) / 100, y: 74, w: true });
        rig.wait(TEAM.stepMs);
      }
      for (const id of [2, 3, 4]) rig.room.drop(id);
      rig.until(() => rig.room.phase === 'night');
      return inside(rig).floors[0]!.game!.plan.config.hours[0]!.spawnInterval;
    };
    const four = pace(1000);
    expect(pace(15_000)).toBeCloseTo(four, 9);
    const rig = new Rig(5, 4);
    rig.toNight();
    for (const id of [2, 3, 4]) rig.room.drop(id);
    rig.until(() => {
      calm(rig, TEAM.stepMs);
      return nightOf(rig) === 2;
    });
    expect(inside(rig).floors[0]!.game!.plan.config.hours[0]!.spawnInterval).toBeGreaterThan(four * 2);
  });

  it('does not open the chain for one: absence counts after ten seconds', () => {
    const { rig, parts } = chainOf(4);
    for (const id of [2, 3, 4]) rig.room.drop(id);
    Object.assign(teleport(rig, 1), front(parts[0]!.station));
    rig.do(1, { t: 'act', id: parts[0]!.id, a: ANSWERS.get(parts[0]!.text)! });
    rig.wait(TEAM.absentMs - 2 * TEAM.stepMs);
    expect(rig.alarms(1).filter((a) => a.chain)).toHaveLength(3);
    rig.wait(3 * TEAM.stepMs);
    expect(rig.alarms(1).filter((a) => a.chain)).toHaveLength(2);
  });

  it('does not keep the place of a guest', () => {
    const rig = new Rig(5, 12);
    rig.toNight();
    const [a, b, c] = rig.crew(0) as [number, number, number];
    const ride = (id: number): void => {
      Object.assign(teleport(rig, id), OFFICE_ELEVATOR);
      rig.do(id, { t: 'ride', to: 1 });
    };
    ride(a);
    ride(b);
    rig.wait(TEAM.ride.ms);
    rig.room.drop(a);
    ride(c);
    expect(rig.place(c)).toBe(RIDING);
    rig.wait(TEAM.ride.ms);
    // Back too late: the place is taken, so it is time to go home.
    rig.join(false, `secret-${a}`);
    expect(rig.notes(a)).toEqual(['guests-full']);
    rig.wait(TEAM.ride.ms);
    expect([rig.place(a), rig.place(b), rig.place(c)]).toEqual([0, 1, 1]);
  });
});

describe('a night without anybody at the keys', () => {
  it('ends three minutes after the last word, on the clock of the room', () => {
    const rig = new Rig(5, 6);
    const start = rig.room.now;
    rig.toNight();
    rig.until(() => {
      refill(rig);
      return rig.room.phase === 'end';
    });
    expect(rig.room.now - start).toBe(TEAM.noddedOffMs);
    expect(rig.notes(1)).toContain('asleep');
    expect(rig.last(1, 'end')).toMatchObject({ asleep: true, full: false, bonus: 0 });
    expect(rig.last(1, 'end')!.floors.map((f) => f.nights)).toEqual([1, 1]);
    expect(rig.room.running).toBe(false);
  });
  it('is announced for its last half minute, and anything that anybody real does wakes the building', () => {
    const rig = new Rig(5, 6);
    rig.toNight();
    const drowsy = (): number[] => rig.inbox.get(2)!.flatMap((m) => (m.t === 's' ? (m.ev ?? []).flatMap((e) => (e.e === 'drowsy' ? [e.ends] : [])) : []));
    rig.until(() => {
      refill(rig);
      return drowsy().length > 0;
    });
    expect(drowsy()).toEqual([rig.room.now + TEAM.drowsyMs]);
    rig.wait(TEAM.drowsyMs / 2);
    rig.do(4, { t: 'emote', k: 'ok' });
    rig.wait(TEAM.stepMs);
    expect(drowsy().at(-1)).toBe(0);
    for (let ms = 0; ms < TEAM.drowsyMs; ms += TEAM.stepMs) {
      refill(rig);
      rig.wait(TEAM.stepMs);
    }
    expect(rig.room.phase).not.toBe('end');
  });
});

describe('a long sitting', () => {
  const play = (rig: Rig, by = 1): void => {
    rig.toNight();
    rig.until(() => {
      if (rig.room.phase === 'night') calm(rig, TEAM.stepMs);
      return rig.room.phase === 'end';
    });
    rig.do(by, { t: 'again' });
  };
  const rests = (rig: Rig): boolean => rig.last(1, 'lobby')!.lift.rest === true;
  /** Not before the question has been seen. */
  const call = (rig: Rig, id = 1): void => {
    rig.wait(TEAM.sitting.askMs + TEAM.stepMs);
    rig.do(id, { t: 'call', on: true });
  };

  it('is counted from its first game: a room that has been open since the morning plays like a fresh one', () => {
    const rig = new Rig(5, 2);
    // Somebody is about all the time, so it never counts as empty
    for (let i = 0; i < 40; i++) {
      rig.room.advance(10 * 60_000);
      rig.do(1, { t: 'emote', k: 'coffee' });
    }
    expect([rig.room.phase, rests(rig)]).toEqual(['lobby', false]);
    play(rig);
    expect([rig.room.phase, rests(rig)]).toEqual(['lobby', false]);
  });

  it('never closes over anybody: the result stays, the way down leads down, and there the lift asks once', () => {
    const rig = new Rig(5, 2);
    play(rig);
    rig.room.advance(TEAM.sitting.pauseMs - 60_000);
    rig.do(2, { t: 'emote', k: 'coffee' });
    rig.room.advance(TEAM.sitting.pauseMs - 60_000);
    rig.do(2, { t: 'emote', k: 'coffee' });
    rig.toNight();
    rig.room.advance(0);
    Object.assign(rig.room, { sitting: { since: rig.room.now - TEAM.sitting.maxAgeMs, before: 0 } });
    rig.until(() => {
      if (rig.room.phase === 'night') calm(rig, TEAM.stepMs);
      return rig.room.phase === 'end';
    });
    // What every page does at the end of a round
    rig.do(1, { t: 'look', look: 'sand' });
    rig.do(2, { t: 'season' });
    expect(rig.room.phase).toBe('end');
    rig.do(1, { t: 'again' });
    expect([rig.room.phase, rests(rig)]).toEqual(['lobby', true]);
    // Walking about is no answer, and shuts nothing
    rig.do(2, { t: 'emote', k: 'coffee' });
    expect(rests(rig)).toBe(true);
    call(rig);
    expect(rests(rig)).toBe(false);
    // One press for both: it says yes, and the lift comes
    expect(rig.last(1, 'lobby')!.lift.leaves).toBeDefined();
  });

  it('asks after so many games as well, and then not before as many again', () => {
    const rig = new Rig(5, 2);
    for (let game = 1; game <= TEAM.sitting.maxGames; game++) {
      expect(rests(rig), `${game}`).toBe(false);
      play(rig);
    }
    expect(rests(rig)).toBe(true);
    call(rig);
    play(rig);
    expect(rests(rig)).toBe(false);
  });

  it('is over after a silence: then a new one begins, on another day a new evening, and whoever was sent out may come again', () => {
    const rig = new Rig(5, 3);
    let day = 9;
    rig.room.today = () => day;
    const evening = (): unknown => rig.room.save()!.room.evening;
    rig.do(1, { t: 'emote', k: 'coffee' });
    Object.assign(rig.room, { evening: 9 });
    rig.do(1, { t: 'kick', id: 3 });
    play(rig);
    Object.assign(rig.room, { sitting: { since: rig.room.now - TEAM.sitting.maxAgeMs, before: 0 } });
    day = 10;
    rig.room.advance(TEAM.sitting.pauseMs - 60_000);
    rig.do(1, { t: 'emote', k: 'coffee' });
    expect([evening(), rests(rig)]).toEqual([9, true]);
    expect(rig.room.join({ t: 'hello', v: PROTOCOL, name: 'x', look: 'blue', watch: false, key: 'secret-3' }, 'secret-z')).toEqual({ refused: 'kicked' });
    // Also when the room has slept meanwhile
    const { room, people } = rig.room.save()!;
    const woken = Room.restore(room, [...people.values()], rig.room.now + TEAM.sitting.pauseMs + 60_000, OFFICE, rig.room.record);
    woken.today = () => day;
    expect(woken.join({ t: 'hello', v: PROTOCOL, name: 'x', look: 'blue', watch: false, key: 'secret-3' }, 'secret-z')).toHaveProperty('id');
    expect(woken.save()!.room).toMatchObject({ evening: 10, sitting: { since: null } });
  });
});

describe('the way down from the roof', () => {
  const onRoof = (): Rig => {
    const rig = new Rig(5, 3);
    rig.toNight();
    rig.until(() => rig.room.phase === 'end');
    return rig;
  };

  it('is for the host at once, and for anybody once the host has not moved for a while', () => {
    const rig = onRoof();
    expect(rig.last(2, 'end')!.opens).toBe(rig.room.now + TEAM.downAfterMs);
    rig.wait(TEAM.downAfterMs - 1000);
    rig.do(2, { t: 'again' });
    expect(rig.room.phase).toBe('end');
    rig.wait(1000);
    rig.do(2, { t: 'again' });
    expect(rig.room.phase).toBe('lobby');
    // Who presses second is no news: they are down already
    rig.do(1, { t: 'again' });
    expect(rig.room.phase).toBe('lobby');
  });
});

describe('the result', () => {
  /** Ends the running game with floors that look like this. */
  const endWith = (floors: readonly { nights: number; score: number; slept?: number; alive?: boolean }[]): Of<'end'> => {
    const rig = new Rig(5, floors.length === 2 ? 6 : 9);
    rig.start(2);
    rig.until(() => rig.room.phase === 'night');
    inside(rig).floors.forEach((f, i) => Object.assign(f, { alive: true, slept: 0, meter: 99_500 }, floors[i], { game: null }));
    (rig.room as unknown as { finish(): void }).finish();
    rig.wait(TEAM.stepMs);
    return rig.last(1, 'end')!;
  };

  it('is a full building only with every night of every floor, and then pays everybody', () => {
    const full = endWith([{ nights: 2, score: 100 }, { nights: 2, score: 300 }]);
    expect(full).toMatchObject({ full: true, bonus: TEAM.fullHouseBonus });
    expect(full.floors.map((f) => f.score)).toEqual([100 + TEAM.fullHouseBonus, 300 + TEAM.fullHouseBonus]);
    expect(endWith([{ nights: 2, score: 100 }, { nights: 1, score: 300, alive: false }])).toMatchObject({ full: false, bonus: 0 });
    expect(endWith([{ nights: 2, score: 100 }, { nights: 1, slept: 1, score: 300 }])).toMatchObject({ full: false, bonus: 0 });
  });

  it('ranks by nights before points, shares ranks, and puts sleepers behind everybody who played', () => {
    const ranks = (...floors: Parameters<typeof endWith>[0]): number[] => endWith(floors).floors.map((f) => f.rank);
    expect(ranks({ nights: 2, score: 100 }, { nights: 1, score: 900, alive: false }, { nights: 2, score: 200 })).toEqual([2, 3, 1]);
    expect(ranks({ nights: 2, score: 100 }, { nights: 2, score: 100 }, { nights: 0, score: 50, alive: false })).toEqual([1, 1, 3]);
    expect(ranks({ nights: 1, slept: 1, score: 900 }, { nights: 0, score: 10, alive: false }, { nights: 1, score: 20, alive: false })).toEqual([3, 2, 1]);
  });
});

describe('mistakes', () => {
  it('cost the same on every floor, less after a night that went badly', () => {
    const costs = (loss: number): number[] => {
      const rig = new Rig(5, 6);
      rig.toNight();
      rig.until(() => {
        if (rig.room.phase === 'night') calm(rig, TEAM.stepMs);
        // The first night is written off as this one.
        const { floors } = rig.room as unknown as { floors: { loss: number | null }[] };
        if (rig.room.phase === 'morning') for (const floor of floors) floor.loss = loss;
        return nightOf(rig) === 2;
      });
      return (rig.room as unknown as { floors: { game: { config: { meter: { cost: { wrong: number } } } } }[] }).floors.map((f) => f.game.config.meter.cost.wrong);
    };
    const [good, bad] = [costs(50), costs(900)];
    expect(new Set(good).size).toBe(1);
    expect(new Set(bad).size).toBe(1);
    expect(bad[0]!).toBeLessThan(good[0]! / 2);
  });
});

describe('guests', () => {
  it('can hold a part of the chain', () => {
    const rig = new Rig(5, 6);
    rig.toNight();
    const guest = rig.crew(0)[0]!;
    const hosts = rig.crew(1);
    const chain = (): AlarmInfo[] => rig.alarms(hosts[0]!).filter((a) => a.chain);
    rig.until(() => {
      calm(rig, TEAM.stepMs);
      return nightOf(rig) === 2;
    });
    Object.assign(teleport(rig, guest), OFFICE_ELEVATOR);
    rig.do(guest, { t: 'ride', to: 1 });
    rig.until(() => {
      calm(rig, TEAM.stepMs);
      return chain().length > 0;
    });
    const parts = chain();
    [guest, hosts[0]!, hosts[1]!].forEach((id, i) => {
      Object.assign(teleport(rig, id), front(parts[i]!.station));
      rig.do(id, { t: 'act', id: parts[i]!.id, a: ANSWERS.get(parts[i]!.text)! });
    });
    rig.wait(TEAM.stepMs);
    const solved = rig.events.filter(({ at, event }) => at === 1 && event.e === 'chain' && event.is === 'solved');
    expect(solved).toHaveLength(1);
  });
});

it('a room woken up still knows its host, its name, its result and whom it sent out', () => {
  const rig = new Rig(5, 3, 1);
  rig.do(1, { t: 'kick', id: 2 });
  rig.do(1, { t: 'building', name: 'Bizim Han' });
  rig.room.drop(1);
  rig.join(false, 'secret-1');
  rig.toNight();
  rig.until(() => rig.room.phase === 'end');
  const { room, people } = rig.room.save()!;
  // Whoever connected first need not come first.
  const woken = Room.restore(room, [...people.values()].reverse(), 5e6, OFFICE, rig.room.record);
  const again = (id: number): void => woken.handle(id, { t: 'again' });
  expect(woken.phase).toBe('end');
  const joined = woken.join({ t: 'hello', v: PROTOCOL, name: 'Yeni', look: 'blue', watch: true, key: null }, 'secret-new');
  const told = woken.takeOutbox().filter((o) => 'id' in joined && o.to.includes(joined.id)).map((o) => o.message);
  expect(told.find((m) => m.t === 'end')).toEqual(rig.last(1, 'end'));
  expect(woken.join({ t: 'hello', v: PROTOCOL, name: 'x', look: 'blue', watch: false, key: 'secret-2' }, 'secret-z')).toEqual({ refused: 'kicked' });
  expect(woken.host).toBe(1);
  again(1);
  expect(woken.phase).toBe('lobby');
  expect(woken.takeOutbox().map((o) => o.message).find((m) => m.t === 'lobby')).toMatchObject({ building: 'Bizim Han' });
});

describe('a broken chain', () => {
  const wrongFor = (alarm: AlarmInfo) => (ANSWERS.get(alarm.text) === 'scale' ? 'restart' : 'scale') as 'scale' | 'restart';
  const answers = (rig: Rig, id: number): Of<'answer'>[] => (rig.inbox.get(id) ?? []).filter((m): m is Of<'answer'> => m.t === 'answer');
  const at = (rig: Rig, id: number, part: AlarmInfo): void => void Object.assign(teleport(rig, id), front(part.station));

  /** One holds the first part, another gets the second one wrong. */
  const broken = (): { rig: Rig; parts: AlarmInfo[] } => {
    const { rig, parts } = chainOf(3);
    at(rig, 1, parts[0]!);
    rig.do(1, { t: 'act', id: parts[0]!.id, a: ANSWERS.get(parts[0]!.text)! });
    rig.wait(TEAM.stepMs);
    expect(rig.dots.get(1)![4] & DOT.holding).toBeTruthy();
    at(rig, 2, parts[1]!);
    rig.do(2, { t: 'act', id: parts[1]!.id, a: wrongFor(parts[1]!) });
    rig.wait(TEAM.stepMs);
    return { rig, parts };
  };

  it('lets go of everybody who held a part, and leaves ordinary alarms', () => {
    const { rig, parts } = broken();
    expect(rig.dots.get(1)![4] & DOT.holding).toBe(0);
    // The one who held a part answers it now, somebody else could have as well.
    rig.do(1, { t: 'act', id: parts[0]!.id, a: ANSWERS.get(parts[0]!.text)! });
    at(rig, 3, parts[2]!);
    rig.do(3, { t: 'act', id: parts[2]!.id, a: ANSWERS.get(parts[2]!.text)! });
    expect(answers(rig, 1).at(-1)).toMatchObject({ t: 'answer', id: parts[0]!.id, r: 'right' });
    expect(answers(rig, 3).at(-1)).toMatchObject({ t: 'answer', id: parts[2]!.id, r: 'right' });
    rig.wait(TEAM.stepMs);
    expect(rig.alarms(1).filter((a) => a.chain)).toEqual([]);
  });

  it('lets somebody else answer the part that was held', () => {
    const { rig, parts } = broken();
    at(rig, 3, parts[0]!);
    rig.do(3, { t: 'act', id: parts[0]!.id, a: ANSWERS.get(parts[0]!.text)! });
    expect(answers(rig, 3).at(-1)).toMatchObject({ t: 'answer', id: parts[0]!.id, r: 'right' });
  });

  it('also when it broke because time ran out', () => {
    const { rig, parts } = chainOf(3);
    at(rig, 1, parts[0]!);
    rig.do(1, { t: 'act', id: parts[0]!.id, a: ANSWERS.get(parts[0]!.text)! });
    rig.until(() => {
      calm(rig, TEAM.stepMs);
      return rig.events.some(({ event }) => event.e === 'chain' && event.is === 'failed');
    });
    expect(rig.dots.get(1)![4] & DOT.holding).toBe(0);
  });

  it('does not keep anybody from the elevator or the basement', () => {
    const { rig } = broken();
    Object.assign(teleport(rig, 1), OFFICE_ELEVATOR);
    Object.assign((rig.room as unknown as { blackout: object }).blackout, { night: nightOf(rig), at: 0, ends: null, over: false });
    rig.wait(2 * TEAM.stepMs);
    rig.do(1, { t: 'ride', to: BASEMENT });
    calm(rig, TEAM.ride.ms);
    expect(rig.place(1)).toBe(BASEMENT);
    Object.assign(teleport(rig, 1), BASEMENT_ROOM.switches[0]);
    calm(rig, TEAM.stepMs);
    expect(rig.dots.get(1)![4] & DOT.holding).toBeTruthy();
  });
});

describe('a station that bluffs', () => {
  /** In the second night, in front of one: everybody before it is answered right. */
  const bluffed = (): { rig: Rig; alarm: AlarmInfo } => {
    const rig = new Rig(5, 3);
    rig.toNight();
    const isBluff = (a: AlarmInfo): boolean => !a.chain && a.sounds !== null && a.sounds !== ANSWERS.get(a.text);
    rig.until(() => {
      expect(nightOf(rig) === 1 && rig.alarms(1).some(isBluff)).toBe(false);
      for (const a of rig.alarms(1)) if (!isBluff(a)) keep(rig, a);
      return rig.alarms(1).some(isBluff);
    });
    expect(nightOf(rig)).toBe(2);
    const alarm = rig.alarms(1).find(isBluff)!;
    Object.assign(teleport(rig, 2), front(alarm.station));
    return { rig, alarm };
  };
  const answer = (rig: Rig): ServerMessage => (rig.inbox.get(2) ?? []).filter((m) => m.t === 'answer').at(-1)!;

  it('says so to whoever believed it, and to nobody else', () => {
    const { rig, alarm } = bluffed();
    rig.do(2, { t: 'act', id: alarm.id, a: alarm.sounds! });
    expect(answer(rig)).toMatchObject({ r: 'wrong', bluff: true, answer: ANSWERS.get(alarm.text), cost: expect.any(Number) });
    expect(OFFICE.voices[alarm.station]!.wrong).toContain((answer(rig) as Of<'answer'>).says);
    rig.wait(TEAM.stepMs);
    const closed = rig.events.find(({ event }) => event.e === 'close' && event.id === alarm.id)!.event;
    expect(Object.keys(closed)).not.toContain('bluff');
  });

  it('admires whoever did not, and says its line', () => {
    const { rig, alarm } = bluffed();
    rig.do(2, { t: 'act', id: alarm.id, a: ANSWERS.get(alarm.text)! });
    const line = OFFICE.voices[alarm.station]!.lines[ANSWERS.get(alarm.text)!].find((l) => l.alarm.text === alarm.text)!;
    expect(answer(rig)).toMatchObject({ r: 'right', bluff: true, says: line.after, points: expect.any(Number) });
  });

  const statsOf = (rig: Rig, id: number): Stats => (rig.room as unknown as { people: ReadonlyMap<number, { stats: Stats }> }).people.get(id)!.stats;

  it('pays more for the courage not to look, and an early mistake is a mistake', () => {
    const points = [false, true].map((early) => {
      const { rig, alarm } = bluffed();
      const { solved } = statsOf(rig, 2);
      rig.do(2, { t: 'act', id: alarm.id, a: ANSWERS.get(alarm.text)!, ...(early ? { early } : {}) });
      expect((answer(rig) as Of<'answer'>).blind).toBe(early || undefined);
      expect(statsOf(rig, 2)).toMatchObject({ solved: solved + 1, blind: early ? 1 : 0 });
      return (answer(rig) as Of<'answer'>).points!;
    });
    expect(points[1]! / points[0]!).toBeCloseTo((1 + CONFIG.bluff.bonus + CONFIG.bluff.blindBonus) / (1 + CONFIG.bluff.bonus), 1);
    const wrong = [false, true].map((early) => {
      const { rig, alarm } = bluffed();
      rig.do(2, { t: 'act', id: alarm.id, a: alarm.sounds!, ...(early ? { early } : {}) });
      return answer(rig);
    });
    expect(wrong[1]).toEqual(wrong[0]);
  });

  it('has not fooled anybody who pressed something else altogether', () => {
    const { rig, alarm } = bluffed();
    const other = (['restart', 'rollback', 'scale', 'ignore'] as const).find((a) => a !== alarm.sounds && a !== ANSWERS.get(alarm.text))!;
    rig.do(2, { t: 'act', id: alarm.id, a: other });
    expect(answer(rig)).not.toHaveProperty('bluff');
  });
});

describe('the answer to a press', () => {
  const answersTo = (rig: Rig, id: number): ServerMessage[] => (rig.inbox.get(id) ?? []).filter((m) => m.t === 'answer');
  const twoAt = (): { rig: Rig; alarm: AlarmInfo; right: 'restart'; wrong: 'scale' | 'restart' } => {
    const rig = new Rig(5, 3);
    rig.toNight();
    rig.until(() => rig.alarms(1).length > 0);
    const alarm = rig.alarms(1)[0]!;
    for (const id of [1, 2]) Object.assign(teleport(rig, id), front(alarm.station));
    const right = ANSWERS.get(alarm.text)!;
    return { rig, alarm, right: right as 'restart', wrong: right === 'scale' ? 'restart' : 'scale' };
  };

  it('blames only the one who was wrong when two press within one step', () => {
    const { rig, alarm, right, wrong } = twoAt();
    rig.do(1, { t: 'act', id: alarm.id, a: wrong });
    rig.do(2, { t: 'act', id: alarm.id, a: right });
    rig.wait(TEAM.stepMs);
    const closed = rig.events.find(({ event }) => event.e === 'close')!.event as Extract<RoomEvent, { e: 'close' }>;
    expect(closed.cost).toBeGreaterThan(0);
    expect(closed.by).toBeNull();
    expect(answersTo(rig, 1)).toEqual([{ t: 'answer', id: alarm.id, r: 'wrong', cost: closed.cost, answer: right, says: expect.any(String) }]);
    expect(answersTo(rig, 2)).toEqual([{ t: 'answer', id: alarm.id, r: 'late' }]);
    expect(answersTo(rig, 3)).toEqual([]);
  });

  it('and in the other order blames nobody', () => {
    const { rig, alarm, right, wrong } = twoAt();
    rig.do(1, { t: 'act', id: alarm.id, a: right });
    rig.do(2, { t: 'act', id: alarm.id, a: wrong });
    rig.wait(TEAM.stepMs);
    expect(answersTo(rig, 1)).toEqual([{ t: 'answer', id: alarm.id, r: 'right', points: expect.any(Number), says: expect.any(String) }]);
    expect(answersTo(rig, 2)).toEqual([{ t: 'answer', id: alarm.id, r: 'late' }]);
    expect(answersTo(rig, 3)).toEqual([]);
  });

  it('is not given out of reach, for nothing, or twice for the same press', () => {
    const { rig, alarm, right } = twoAt();
    Object.assign(teleport(rig, 3), OFFICE.room.rest.front);
    rig.do(3, { t: 'act', id: alarm.id, a: right });
    rig.do(1, { t: 'act', id: 9999, a: right });
    rig.do(1, { t: 'act', id: alarm.id, a: right });
    rig.do(1, { t: 'act', id: alarm.id, a: right });
    rig.do(3, { t: 'act', id: alarm.id, a: right });
    expect(answersTo(rig, 1)).toEqual([{ t: 'answer', id: alarm.id, r: 'right', points: expect.any(Number), says: expect.any(String) }]);
    expect(answersTo(rig, 3)).toEqual([]);
  });

  it('says who holds a part of the chain, and spares whoever comes second there', () => {
    const { rig, parts } = chainOf(3);
    const press = (id: number, part: AlarmInfo, right = true): ServerMessage => {
      Object.assign(teleport(rig, id), front(part.station));
      const answer = ANSWERS.get(part.text)!;
      rig.do(id, { t: 'act', id: part.id, a: right ? answer : answer === 'scale' ? 'restart' : 'scale' });
      return answersTo(rig, id).at(-1)!;
    };
    expect(press(1, parts[0]!)).toMatchObject({ r: 'hold' });
    expect(press(2, parts[0]!)).toMatchObject({ r: 'late' });
    expect(press(2, parts[0]!, false)).toMatchObject({ r: 'late' });
    expect(press(2, parts[1]!)).toMatchObject({ r: 'hold' });
    // The last one closes it.
    expect(press(3, parts[2]!)).toMatchObject({ r: 'right' });
  });
});

describe('a cat who was here first', () => {
  it('hands the room to the first player who arrives, for good', () => {
    const rig = new Rig(5, 0);
    for (const watch of [true, true, false, false]) rig.join(watch, null, false);
    const host = (): number => {
      rig.wait(TEAM.stepMs);
      return rig.last(1, 'people')!.host;
    };
    expect(host()).toBe(3);
    rig.do(1, { t: 'role', watch: false });
    expect(host()).toBe(3);
  });

  it('gets it back as a player when the building is theirs', () => {
    const rig = new Rig(5, 0);
    for (const watch of [true, false]) rig.join(watch);
    rig.wait(TEAM.stepMs);
    expect(rig.last(1, 'people')!.host).toBe(2);
    rig.do(1, { t: 'role', watch: false });
    rig.wait(TEAM.stepMs);
    expect(rig.last(1, 'people')!.host).toBe(1);
  });

  it('runs the room only while no player is there', () => {
    const rig = new Rig(5, 1, 1);
    const host = (): number => {
      rig.wait(TEAM.stepMs);
      return rig.last(2, 'people')!.host;
    };
    expect(host()).toBe(1);
    rig.room.drop(1);
    expect(host()).toBe(2);
    rig.join(false, 'secret-1');
    expect(host()).toBe(1);
  });

  it('gets the role back after trying on the cat, if they opened the room', () => {
    const rig = new Rig(5, 2);
    const host = (): number => {
      rig.wait(TEAM.limits.changeMs);
      return rig.last(1, 'people')!.host;
    };
    rig.do(1, { t: 'role', watch: true });
    expect(host()).toBe(2);
    rig.do(1, { t: 'role', watch: false });
    expect(host()).toBe(1);
  });
});

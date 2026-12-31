import { describe, expect, it } from 'vitest';
import type { Point } from '../engine';
import { TEAM } from './config';
import { LOBBY_OBJECTS } from './lobby-objects';
import { NEW_LIFT, canLeave, readLift, type LiftNow } from './lift';
import { PROTOCOL, type ClientMessage, type ServerMessage } from './protocol';
import { newRecord } from './record';
import { Room } from './room';
import { testId } from './testing';

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;
const { countMs, standIn } = TEAM.lift;

class Lobby {
  readonly heard = new Map<number, ServerMessage[]>();
  constructor(people: number, readonly room = new Room(7, 0, undefined, newRecord({ dice: 1, owner: null, day: 1 }))) {
    for (let i = 1; i <= people; i++) this.join(i);
  }
  join(i: number, watch = false): number {
    const joined = this.room.join({ t: 'hello', v: PROTOCOL, name: `Kişi ${i}`, look: 'blue', watch, key: null, who: testId(i) }, `test-key-${i}`);
    if (!('id' in joined)) throw new Error('full');
    this.heard.set(joined.id, []);
    this.collect();
    return joined.id;
  }
  do(id: number, ...messages: ClientMessage[]): void {
    for (const m of messages) this.room.handle(id, m);
    this.collect();
  }
  wait(ms: number): void {
    for (let i = 0; i < ms; i += TEAM.stepMs) this.room.advance(TEAM.stepMs);
    this.collect();
  }
  put(id: number, at: Point): void {
    const person = (this.room as unknown as { people: Map<number, object> }).people.get(id)!;
    Object.assign(person, { x: at.x, y: at.y, allowance: 0 });
    this.do(id, { t: 'move', ...at, w: false });
  }
  private collect(): void {
    for (const { to, message } of this.room.takeOutbox()) for (const id of to) this.heard.get(id)?.push(message);
  }
  all<T extends ServerMessage['t']>(id: number, t: T): Of<T>[] {
    return this.heard.get(id)!.filter((m): m is Of<T> => m.t === t);
  }
  lift(id = 1): LiftNow {
    return this.all(id, 'lobby').at(-1)!.lift;
  }
}
const dial = (over: Partial<typeof NEW_LIFT> = {}): ClientMessage => ({ t: 'dial', ...NEW_LIFT, ...over });
const AT_DOORS = LOBBY_OBJECTS.lift.front();
const CALL = { t: 'call', on: true } as const;
const OFF = { t: 'call', on: false } as const;
const AWAY = { x: 20, y: 40 };

describe('the lift', () => {
  it('is set by whoever may start, and everybody sees to what', () => {
    const l = new Lobby(3);
    l.do(2, dial({ nights: 5 }));
    expect(l.lift(3)).toMatchObject(NEW_LIFT);
    l.do(1, dial({ nights: 5 }));
    for (const id of [1, 2, 3]) expect(l.lift(id)).toEqual({ game: 'night', nights: 5, roof: { games: 0, due: false } });
  });

  it('counts three seconds, and goes then with everybody and with what it was set to', () => {
    const l = new Lobby(2);
    l.do(1, dial({ nights: 4 }), CALL);
    expect(l.lift(2).leaves).toBe(countMs);
    l.wait(countMs - TEAM.stepMs);
    expect(l.room.phase).toBe('lobby');
    l.wait(TEAM.stepMs);
    expect(l.room.phase).toBe('draw');
    l.wait(TEAM.drawMs);
    expect(l.all(2, 'night')[0]!.of).toBe(4);
  });

  it('stands still again when the button is pressed once more, when it is set to something else, and when nobody is left to go with', () => {
    for (const off of [(l: Lobby) => l.do(1, OFF), (l: Lobby) => l.do(1, dial({ nights: 2 })), (l: Lobby) => l.room.drop(2)]) {
      const l = new Lobby(2);
      l.do(1, CALL);
      l.wait(1000);
      off(l);
      l.wait(countMs * 2);
      expect(l.room.phase).toBe('lobby');
      expect(l.lift().leaves).toBeUndefined();
    }
  });

  it('does what was wanted, however many want it at once: two presses do not undo each other, nor does a late one', () => {
    const l = new Lobby(2);
    l.do(1, CALL, CALL);
    expect(l.lift().leaves).toBe(countMs);
    l.do(1, OFF, OFF);
    expect(l.lift().leaves).toBeUndefined();
    l.do(1, CALL);
    l.wait(countMs);
    l.do(1, OFF);
    expect(l.room.phase).toBe('draw');
  });

  it('goes on counting when whoever called it loses the line, as long as there are enough', () => {
    const l = new Lobby(3);
    l.do(1, CALL);
    l.room.drop(1);
    l.wait(countMs);
    expect(l.room.phase).toBe('draw');
  });

  it('goes nowhere with one alone, but with a colleague', () => {
    const l = new Lobby(1);
    l.do(1, CALL);
    expect(l.lift().leaves).toBeUndefined();
    expect(l.all(1, 'note').map((n) => n.k)).toEqual(['too-few']);
    l.do(1, { t: 'crew', n: 4 }, CALL);
    l.wait(countMs);
    expect(l.room.phase).toBe('draw');
  });

  it('is not to be played with all day long: too much of it is answered and not done', () => {
    const l = new Lobby(2);
    for (let i = 0; i < 60; i++) l.do(1, dial({ nights: 2 + (i % 2) }));
    expect(l.all(2, 'lobby').length).toBeLessThan(TEAM.limits.dials.burst + 3);
    expect(l.lift(1).nights).toBe(l.lift(2).nights);
  });
});

describe('when whoever may start does nothing', () => {
  it('opens to the others after twenty seconds with most of them at the doors, and only to those there', () => {
    const l = new Lobby(4);
    l.put(2, AT_DOORS);
    l.put(4, AWAY);
    l.put(3, AWAY);
    l.wait(standIn.afterMs + 1000);
    // One of three is not most of them
    expect(l.lift().open).toBeUndefined();
    l.put(3, { x: AT_DOORS.x - 6, y: AT_DOORS.y });
    l.wait(standIn.afterMs - 1000);
    expect(l.lift().open).toBeUndefined();
    l.do(2, CALL);
    expect(l.lift().leaves).toBeUndefined();
    l.wait(1000);
    expect(l.lift(4).open).toBe(true);
    l.do(4, CALL);
    expect(l.lift().leaves).toBeUndefined();
    l.do(2, CALL);
    expect(l.lift().leaves).toBeDefined();
    // Whoever has pressed it may think better of it, and so may the host
    expect(l.lift().by).toBe(2);
    l.do(2, OFF);
    expect(l.lift().leaves).toBeUndefined();
    // Only the button is theirs: the game is still chosen by somebody else
    l.do(2, dial({ nights: 5 }));
    expect(l.lift().nights).toBe(NEW_LIFT.nights);
  });

  it('has not to be waited for anew when the room has slept', () => {
    const l = new Lobby(2);
    l.put(2, AT_DOORS);
    l.wait(standIn.afterMs);
    expect(l.lift().open).toBe(true);
    const saved = l.room.save()!;
    const at = standIn.afterMs + 60_000;
    const woken = Room.restore(JSON.parse(JSON.stringify(saved.room)), JSON.parse(JSON.stringify([...saved.people.values()])), at);
    const awake = new Lobby(0, woken);
    awake.heard.set(1, []).set(2, []);
    awake.do(2, CALL);
    expect(awake.lift(2).leaves).toBe(at + countMs);
  });

  it('a count that was cut off starts nothing later on, and everybody hears that it is over', () => {
    const l = new Lobby(2);
    l.do(1, CALL);
    const saved = l.room.save()!;
    const woken = Room.restore(JSON.parse(JSON.stringify(saved.room)), JSON.parse(JSON.stringify([...saved.people.values()])), 10 * 60_000);
    expect(woken.takeOutbox().flatMap((o) => (o.message.t === 'lobby' ? [o.message.lift.leaves] : []))).toEqual([undefined]);
    woken.handle(2, { t: 'buzz' });
    woken.advance(1000);
    expect(woken.phase).toBe('lobby');
  });

  it('and to owls, when the game is one for owls too', () => {
    const l = new Lobby(1);
    const owls = [l.join(2, true), l.join(3, true)];
    for (const id of owls) l.put(id, AT_DOORS);
    l.do(1, dial({ game: 'words' }));
    l.wait(standIn.afterMs);
    expect(l.lift(owls[0]).open).toBe(true);
    l.do(owls[0]!, CALL);
    expect(l.lift().leaves).toBeDefined();
  });

  it('knows by itself when that is: nothing has to happen for it', () => {
    const l = new Lobby(2);
    l.put(2, AT_DOORS);
    const { untilFun } = l.room;
    expect(untilFun).toBe(standIn.afterMs);
    l.room.advance(untilFun!);
    expect(l.room.untilFun).toBeNull();
  });
});

describe('what it remembers', () => {
  it('the same game again takes one press, also on another evening', () => {
    const l = new Lobby(2);
    l.do(1, dial({ nights: 5 }));
    expect(l.room.record.lift).toBeUndefined();
    l.do(1, CALL);
    l.wait(countMs);
    expect(l.room.record.lift).toEqual({ game: 'night', nights: 5 });
    expect(new Lobby(2, new Room(9, 0, undefined, l.room.record)).lift()).toMatchObject({ game: 'night', nights: 5 });
  });
  it('and through a sleep, with who is in the studio', () => {
    const l = new Lobby(2);
    l.do(1, dial({ game: 'words' }));
    l.room.seeStudio({ n: 3, live: true });
    const saved = l.room.save()!;
    const woken = Room.restore(JSON.parse(JSON.stringify(saved.room)), [...saved.people.values()], 1e6);
    woken.join({ t: 'hello', v: PROTOCOL, name: 'Geç', look: 'blue', watch: false, key: null }, 'test-key-9');
    const lobby = woken.takeOutbox().map((o) => o.message).filter((m): m is Of<'lobby'> => m.t === 'lobby').at(-1)!;
    expect(lobby.lift).toMatchObject({ ...NEW_LIFT, game: 'words', studio: { n: 3, live: true } });
  });
  it('nothing that is no setting', () => {
    for (const odd of [null, 3, {}, { ...NEW_LIFT, game: 'chess' }, { ...NEW_LIFT, nights: 99 }, { ...NEW_LIFT, nights: 2.5 }]) expect(readLift(odd)).toBeNull();
    expect(readLift({ ...NEW_LIFT, more: 1 })).toEqual(NEW_LIFT);
  });
});

describe('up to the studio', () => {
  it('takes everybody along, owls as well, and keeps no place for anybody who has gone', () => {
    const l = new Lobby(3);
    const owl = l.join(4, true);
    l.do(1, dial({ game: 'words' }), CALL);
    l.wait(countMs);
    expect(l.room.phase).toBe('lobby');
    for (const id of [1, 2, 3, owl]) expect(l.all(id, 'up')).toHaveLength(1);
    // Their pages go on to the studio, and the lines break
    for (const id of [2, 3, owl]) l.room.drop(id);
    l.wait(TEAM.stepMs);
    expect(l.all(1, 'people').at(-1)!.people.map((p) => p.id)).toEqual([1]);
    // Whoever is still here after a while has not gone, and is on a coffee break like anybody else
    l.wait(TEAM.lift.upMs);
    l.room.drop(1);
    expect(l.room.untilExpiry).toBe(TEAM.awayMs);
  });
  it('takes up whoever comes later by themselves, and disturbs nobody', () => {
    const l = new Lobby(2);
    // Nobody is there: nowhere to go
    l.do(2, { t: 'up' });
    expect(l.all(2, 'up')).toEqual([]);
    l.room.seeStudio({ n: 3, live: true });
    l.do(2, { t: 'up' });
    expect([l.all(1, 'up').length, l.all(2, 'up').length]).toEqual([0, 1]);
    l.room.drop(2);
    expect(l.all(1, 'people').at(-1)?.people.map((p) => p.id) ?? [1]).toEqual([1]);
  });
  it('and no night takes them along that begins before their line has broken', () => {
    const l = new Lobby(3);
    l.room.seeStudio({ n: 3, live: true });
    l.do(1, CALL);
    l.wait(countMs - 1000);
    l.do(3, { t: 'up' });
    l.wait(1000);
    expect(l.room.phase).toBe('draw');
    expect(l.all(1, 'people').at(-1)!.people.map((p) => p.id)).toEqual([1, 2]);
  });
  it('knows who has called it, for the studio alone, and through a sleep', () => {
    const l = new Lobby(3);
    expect(l.room.caller).toBeNull();
    l.do(1, dial({ game: 'words' }), CALL);
    // Not before it goes
    expect(l.room.caller).toBeNull();
    l.wait(countMs);
    expect(l.room.caller).toBe(testId(1));
    const { room, people } = l.room.save()!;
    const woken = Room.restore(room, [...people.values()], 0);
    expect(woken.caller).toBe(testId(1));
    for (const id of [1, 2, 3]) expect(JSON.stringify(l.heard.get(id))).not.toContain(testId(1));
    // The next one is called by somebody else; one that nobody goes with changes nothing
    l.wait(TEAM.lift.upMs);
    l.room.drop(1);
    l.wait(TEAM.awayMs);
    l.do(2, CALL, OFF);
    expect(l.room.caller).toBe(testId(1));
    l.do(2, CALL);
    l.wait(countMs);
    expect(l.room.caller).toBe(testId(2));
  });
  it('is for real people: colleagues play no word game', () => {
    const [real, bot, owl] = [{ bot: false, watch: false }, { bot: true, watch: false }, { bot: false, watch: true }];
    expect(canLeave('words', [real, bot, bot])).toBe(false);
    expect(canLeave('words', [real, owl])).toBe(true);
    expect(canLeave('night', [real, owl])).toBe(false);
    expect(canLeave('night', [real, bot])).toBe(true);
    expect(canLeave('night', [bot, bot])).toBe(false);
  });
  it('shows downstairs who is there, and tells it only when it changes', () => {
    const l = new Lobby(2);
    const told = l.all(1, 'lobby').length;
    l.room.seeStudio({ n: 4, live: true });
    l.room.seeStudio({ n: 4, live: true });
    l.wait(TEAM.stepMs);
    expect(l.lift().studio).toEqual({ n: 4, live: true });
    expect(l.all(1, 'lobby').length).toBe(told + 1);
    l.room.seeStudio({ n: 0, live: false });
    l.wait(TEAM.stepMs);
    expect(l.lift().studio).toBeUndefined();
  });
});

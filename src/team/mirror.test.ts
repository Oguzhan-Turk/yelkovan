import { describe, expect, it } from 'vitest';
import { LOBBY } from './building';
import { TEAM } from './config';
import { NEW_LIFT } from './lift';
import { heldFace, holding, readMirror, reflected } from './mirror';
import { PROTOCOL, type ClientMessage, type PersonInfo, type ServerMessage } from './protocol';
import { newRecord, readRecord, writeRecord, type BuildingRecord } from './record';
import { Room } from './room';
import { COUNT_MS, calling, testId } from './testing';

const NIGHTS = calling(3);
const HOUR = 60 * 60_000;
const WORDS: readonly ClientMessage[] = [{ t: 'dial', ...NEW_LIFT, game: 'words' }, { t: 'call', on: true }];

/** A building on one day; people come by the number of their profile. */
class House {
  room: Room;
  private readonly heard = new Map<number, ServerMessage[]>();
  private keys = 0;
  /** The hour of the building's first evening, and the day by the calendar. */
  constructor(public now = 20 * HOUR, public day = 100, record: BuildingRecord = newRecord({ dice: 1, owner: null, day })) {
    this.room = this.opened(record);
  }
  private opened(record: BuildingRecord): Room {
    const room = new Room(5, this.now, undefined, record);
    Object.assign(room, { cats: false });
    room.today = () => this.day;
    room.wall = () => this.now;
    return room;
  }
  /** Everybody has gone, and so many hours later somebody opens it again. */
  reopen(hours = 0): void {
    this.now += hours * HOUR;
    this.day = 100 + Math.floor(this.now / (24 * HOUR));
    const { day } = this;
    this.heard.clear();
    this.room = this.opened(readRecord(writeRecord(this.room.record), { dice: 1, day }).record);
  }
  join(n: number, wear?: string, key: string | null = null, former: readonly string[] = []): number {
    const joined = this.room.join({ t: 'hello', v: PROTOCOL, name: `Kişi ${n}`, look: 'blue', watch: false, key, who: testId(n), former, ...(wear ? { wear } : {}) }, `secret-${++this.keys}`);
    this.wait(TEAM.limits.changeMs);
    return 'id' in joined ? joined.id : 0;
  }
  do(id: number, ...messages: readonly ClientMessage[]): void {
    for (const m of messages) this.room.handle(id, m);
    this.wait(TEAM.limits.changeMs);
  }
  wait(ms: number): void {
    for (let t = 0; t < ms; t += TEAM.stepMs) this.room.advance(TEAM.stepMs);
    this.now += ms;
    for (const { to, message } of this.room.takeOutbox()) for (const id of to) this.heard.set(id, [...(this.heard.get(id) ?? []), message]);
  }
  seen(id: number, by = id): PersonInfo {
    return (this.heard.get(by) ?? []).filter((m) => m.t === 'people').at(-1)!.people.find((p) => p.id === id)!;
  }
  play(messages = NIGHTS): void {
    this.do(1, ...messages);
    this.wait(COUNT_MS);
  }
  toLobby(): void {
    for (let s = 0; this.room.phase !== 'end'; s++) {
      if (s > 900) throw new Error('Waited in vain');
      this.wait(1000);
    }
    this.do(1, { t: 'again' });
    expect(this.room.phase).toBe('lobby');
  }
}

describe('the mirror in a building', () => {
  it('is open until a game starts, and holds the face from then on; clothes stay free', () => {
    const house = new House();
    const [a, b] = [house.join(1), house.join(2, '0000022')];
    house.do(b, { t: 'look', look: 'blue', wear: '000004042' });
    expect(house.seen(b)).toMatchObject({ wear: '000004042' });
    expect(house.seen(b).held).toBeUndefined();
    house.play();
    expect(house.seen(a).held && house.seen(b).held).toBe(true);
    house.toLobby();
    // Another face, another hat, another colour: only the last two
    house.do(b, { t: 'look', look: 'pink', wear: '300001111' });
    expect(house.seen(b)).toMatchObject({ look: 'pink', wear: '300004042', held: true });
    // Whoever has never looked into it keeps the face of the game
    house.do(a, { t: 'look', look: 'blue', wear: '030001111' });
    expect(house.seen(a)).toMatchObject({ wear: '03000' });
    house.do(a, { t: 'look', look: 'blue', wear: '0000055' });
    expect(house.seen(a).wear).toBeUndefined();
  });

  it('holds it for whoever goes out and comes back, by whatever door, until the next evening', () => {
    const house = new House();
    house.join(1);
    const b = house.join(2, '0000030');
    house.play();
    house.toLobby();
    // The same page, another page, and a profile that has become one with another
    for (const [key, n, former] of [['secret-2', 2, []], [null, 2, []], [null, 9, [testId(2)]]] as const) {
      if (key) house.room.drop(b);
      expect(house.seen(house.join(n, '400005500', key, former))).toMatchObject({ wear: '4000030', held: true });
    }
    house.reopen(3);
    expect(house.seen(house.join(2, '0000055'))).toMatchObject({ wear: '0000030', held: true });
    house.reopen(9);
    const now = house.seen(house.join(2, '0000055'));
    expect(now).toMatchObject({ wear: '0000055' });
    expect(now.held).toBeUndefined();
  });

  it('does not open at midnight, and what is played after it does not reach into the next evening', () => {
    const house = new House(23.5 * HOUR);
    house.join(1);
    house.join(2, '0000030');
    house.play();
    house.reopen(0.75);
    expect(house.day).toBe(101);
    house.join(1);
    expect(house.seen(house.join(2, '0000055'))).toMatchObject({ wear: '0000030', held: true });
    // They are still at it: the hours are counted from this one
    house.play();
    house.reopen(5.5);
    expect(house.seen(house.join(2, '0000055'))).toMatchObject({ wear: '0000030', held: true });
    house.reopen(1);
    expect(house.day).toBe(101);
    const now = house.seen(house.join(2, '0000055'));
    expect(now).toMatchObject({ wear: '0000055' });
    expect(now.held).toBeUndefined();
  });

  it('opens for whoever has not played, however long the others go on', () => {
    const house = new House();
    house.join(1);
    const b = house.join(2, '0000030');
    house.play();
    house.toLobby();
    house.room.drop(b);
    for (let i = 0; i < 2; i++) {
      house.reopen(4);
      house.join(1);
      house.join(3);
      house.play();
    }
    house.reopen();
    expect(house.seen(house.join(1, '0000055'))).toMatchObject({ held: true });
    expect(house.seen(house.join(2, '0000055')).held).toBeUndefined();
  });

  it('holds every device of somebody, whichever of them has played', () => {
    const house = new House();
    house.join(1);
    // The laptop has taken over the profile of the phone
    const phone = house.join(2, '0000030');
    const laptop = house.join(9, '0000010', null, [testId(2)]);
    house.play();
    expect([house.seen(phone), house.seen(laptop)]).toMatchObject([{ wear: '0000030', held: true }, { wear: '0000030', held: true }]);
    house.toLobby();
    house.room.drop(phone);
    house.reopen(4);
    house.join(1);
    house.join(9, undefined, null, [testId(2)]);
    house.play();
    house.reopen(4);
    expect(house.seen(house.join(2, '0000055'))).toMatchObject({ wear: '0000030', held: true });
  });

  it('says that it is open again also when nobody has been silent for long', () => {
    const house = new House();
    const [a] = [house.join(1, '0000030'), house.join(2)];
    house.play();
    house.toLobby();
    for (let i = 0; i < 40 && house.seen(a).held; i++) {
      house.now += 10 * 60_000;
      house.do(a, { t: 'move', x: 60, y: 60, fx: 0, fy: 1, w: false } as never);
    }
    expect(house.seen(a).held).toBeUndefined();
  });

  it('says that it is open again in a room that has stood there with somebody in it', () => {
    const house = new House();
    const [a] = [house.join(1, '0000030'), house.join(2)];
    house.play();
    house.toLobby();
    house.wait(TEAM.sitting.pauseMs);
    expect(house.seen(a).held).toBe(true);
    house.now += 9 * HOUR;
    house.do(a, { t: 'look', look: 'blue', wear: '0000055' });
    expect(house.seen(a).wear).toBe('0000055');
    expect(house.seen(a).held).toBeUndefined();
  });

  it('holds nobody who comes later until a game starts with them', () => {
    const house = new House();
    house.join(1);
    house.join(2);
    house.play();
    house.toLobby();
    const c = house.join(3, '0000010');
    house.do(c, { t: 'look', look: 'blue', wear: '0000020' });
    expect(house.seen(c)).toMatchObject({ wear: '0000020' });
    expect(house.seen(c).held).toBeUndefined();
  });

  it('gives two tabs of one profile one face when the game starts', () => {
    const house = new House();
    const [a, , b] = [house.join(1, '0000010'), house.join(2), house.join(1, '300000022')];
    house.play();
    expect([house.seen(a).wear, house.seen(b).wear]).toEqual(['0000010', '3000010']);
  });

  it('is not held by the way up to the studio: only by a game there', () => {
    const house = new House();
    for (const n of [1, 2, 3, 4]) house.join(n, '0000010');
    house.play(WORDS);
    expect(house.room.record.mirror).toBeUndefined();
  });

  it('tells nobody an id or a face that is held', () => {
    const house = new House();
    const a = house.join(1, '000001000');
    house.join(2);
    house.play();
    expect(JSON.stringify(house.seen(a))).not.toContain(testId(1));
    expect(house.seen(a).home).not.toBe(LOBBY);
  });
});

describe('what is kept of it', () => {
  const people = [{ ids: [testId(1)], wear: '34500' }, { ids: [], wear: '0000011' }, { ids: [testId(2), testId(3)], wear: '000000001' }];

  const LONG = TEAM.mirror.heldMs;

  it('is one face for everybody with a profile, the first one of the evening, and when they played last', () => {
    const mirror = holding(undefined, 7, people)!;
    expect(mirror).toEqual({ faces: [[testId(1), '00000', 7], [testId(2), '000000001', 7], [testId(3), '000000001', 7]] });
    // Another face under another of their ids: the first one stays, for as long again
    const later = holding(mirror, 1000, [{ ids: [testId(3), testId(2)], wear: '0000011' }])!;
    expect(later).toEqual({ faces: [[testId(1), '00000', 7], [testId(3), '000000001', 1000], [testId(2), '000000001', 1000]] });
    expect(heldFace(later, 7 + LONG - 1, [testId(1)])).toBe('00000');
    expect(heldFace(later, 7 + LONG, [testId(1)])).toBeNull();
    expect(heldFace(later, 7 + LONG, [testId(2), testId(3)])).toBe('000000001');
    // A new evening, a new face; what is over is not kept
    expect(holding(later, 1000 + LONG, [{ ids: [testId(3)], wear: '0000011' }])).toEqual({ faces: [[testId(3), '0000011', 1000 + LONG]] });
    expect(holding(later, 1000 + LONG, [])).toBeUndefined();
    expect(holding(undefined, 7, [])).toBeUndefined();
    expect(reflected(mirror, 7, [testId(1)], { look: 'blue', wear: '0000011' })).toEqual({ look: 'blue' });
  });

  it('does not hold anybody for years because a clock was wrong', () => {
    expect(heldFace(holding(undefined, 1e15, people), 7, [testId(1)])).toBeNull();
  });

  it('keeps those who have played last when there are too many', () => {
    const many = Array.from({ length: TEAM.building.people }, (_, i) => ({ ids: [testId(i + 10)], wear: undefined }));
    const full = holding(holding(undefined, 7, many), 8, [many[0]!, { ids: [testId(1)], wear: undefined }])!;
    expect(full.faces).toHaveLength(TEAM.building.people);
    expect([testId(10), testId(11), testId(1)].map((id) => heldFace(full, 9, [id]) !== null)).toEqual([true, false, true]);
  });

  it('never breaks what it is read from', () => {
    const mirror = holding(undefined, 7, people)!;
    expect(readMirror(JSON.parse(JSON.stringify(mirror)))).toEqual(mirror);
    expect(readMirror({ faces: [[testId(1), '99999', 7], ['x', '00000', 7], 5, [testId(3), '00000', 'x'], [testId(2), '00000', 7]] })).toEqual({ faces: [[testId(2), '00000', 7]] });
    // The last: as it was written while the calendar told the evenings
    for (const odd of [undefined, null, 5, [], {}, { faces: 'x' }, { evening: 100, faces: [[testId(1), '00000']] }]) expect(readMirror(odd)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { FLAG, TEAM } from './config';
import { handedTo, isDue, oneMoreGame, readFlag, readSign, signOf, type Carrier, type Flag, type FlagSign } from './flag';
import { NEW_LIFT } from './lift';
import { decodeClient, encodeClient, PROTOCOL, type ClientMessage, type ServerMessage } from './protocol';
import { bookRound, bookWords, houseOf, isHolderAmong, mergePeople, newRecord, readRecord, writeRecord, type BuildingRecord, type FinishedGame, type Member } from './record';
import { Room } from './room';
import { RoofVote, type Standing } from './roof';
import { testId } from './testing';

const stand = (id: number, more: Partial<Standing> = {}): Standing => ({ id, here: true, holds: false, known: true, ...more });
const FOUR = [stand(1, { holds: true }), stand(2), stand(3), stand(4)];

describe('the darts', () => {
  it('make whoever has most of them the holder, once all are thrown and nobody has changed their mind', () => {
    const v = new RoofVote(0);
    for (const [by, at] of [[1, 2], [2, 3], [3, 2]] as const) expect(v.throwAt(by, at, 100, FOUR)).toBe(true);
    expect(v.ends).toBe(FLAG.throwMs);
    v.throwAt(4, 2, 200, FOUR);
    expect(v.ends).toBe(200 + FLAG.settleMs);
    v.step(v.ends - 1, FOUR);
    expect(v.stage).toBe('throw');
    v.step(v.ends, FOUR);
    expect(v).toMatchObject({ stage: 'done', winner: 2 });
    expect(v.dartsOn(2)).toBe(3);
  });
  it('fly on to somebody else while it lasts, one for each, and never past the end', () => {
    const v = new RoofVote(0);
    v.throwAt(1, 2, 0, FOUR);
    expect(v.throwAt(1, 3, 10, FOUR)).toBe(false);
    v.throwAt(1, 3, FLAG.apartMs, FOUR);
    expect(v.darts).toEqual([{ by: 1, at: 3 }]);
    for (const [by, at] of [[2, 3], [3, 4], [4, 3]] as const) v.throwAt(by, at, FLAG.throwMs - 1000, FOUR);
    expect(v.ends).toBe(FLAG.throwMs);
    expect(v.throwAt(1, 4, FLAG.throwMs, FOUR)).toBe(false);
  });
  it('do not fly at whoever has it, at oneself, at a new face, at nobody, nor from nobody', () => {
    const v = new RoofVote(0);
    const folk = [...FOUR, stand(5, { known: false })];
    for (const [by, at] of [[2, 1], [2, 2], [2, 5], [2, 9], [9, 2]] as const) expect(v.throwAt(by, at, 0, folk)).toBe(false);
    // But whoever is new throws like anybody
    expect(v.throwAt(5, 2, 0, folk)).toBe(true);
  });
  it('leave a tie to whoever had the flag', () => {
    const v = new RoofVote(0);
    for (const [by, at] of [[1, 2], [2, 3], [3, 2], [4, 3]] as const) v.throwAt(by, at, 0, FOUR);
    v.step(v.ends, FOUR);
    expect(v).toMatchObject({ stage: 'tie', judge: 1, tied: [2, 3] });
    expect(v.throwAt(2, 3, 9000, FOUR)).toBe(false);
    expect(v.throwAt(1, 4, 9000, FOUR)).toBe(false);
    expect(v.throwAt(1, 3, 9000, FOUR)).toBe(true);
    expect(v).toMatchObject({ stage: 'done', winner: 3 });
  });
  it('without one who decides, or without a decision, it is whoever had theirs first', () => {
    const throwAll = (folk: readonly Standing[]): RoofVote => {
      const v = new RoofVote(0);
      for (const [by, at] of [[1, 3], [2, 3], [3, 2], [4, 2]] as const) v.throwAt(by, at, 0, folk);
      v.step(v.ends, folk);
      return v;
    };
    expect(throwAll([stand(1), ...FOUR.slice(1)])).toMatchObject({ stage: 'done', winner: 3 });
    const away = throwAll([...FOUR.slice(1), stand(1, { holds: true })]);
    away.step(away.ends, FOUR);
    expect(away).toMatchObject({ stage: 'done', winner: 3 });
    const gone = throwAll(FOUR);
    gone.step(5000, [stand(1, { holds: true, here: false }), ...FOUR.slice(1)]);
    expect(gone).toMatchObject({ stage: 'done', winner: 3 });
  });
  it('come to nothing when nobody throws, or too few are left', () => {
    const idle = new RoofVote(0);
    idle.step(FLAG.throwMs, FOUR);
    expect(idle).toMatchObject({ stage: 'off', winner: null });
    const few = new RoofVote(0);
    few.throwAt(2, 3, 0, FOUR);
    few.step(1, FOUR.slice(0, 2));
    expect(few.stage).toBe('off');
  });
  it('go with whoever leaves, and those at them are free again', () => {
    const v = new RoofVote(0);
    const folk = [...FOUR, stand(5)];
    for (const [by, at] of [[1, 5], [2, 5], [5, 2], [3, 2]] as const) v.throwAt(by, at, 0, folk);
    v.step(10, FOUR);
    expect(v.darts).toEqual([{ by: 3, at: 2 }]);
    expect(v.stage).toBe('throw');
  });
});

const NOTHING = { rounds: 0, full: 0, solved: 0, wrong: 0, coffees: 0, paws: 0, caught: 0, detective: 0, slandered: 0, short: 0, loots: 0, grabs: 0 };
const member = (n: number): Member => ({ n, ids: [testId(n)], name: `Kişi ${n}`, visits: 1, evening: 1, counts: NOTHING });
const carrier = (n: number, from: number): Carrier => ({ n, name: `Kişi ${n}`, look: 'blue', from, darts: 2 });
const DAY = 100;
/** Four members, and enough was played. */
const ready = (flag: Flag = { games: FLAG.games, carriers: [] }, members = 4): BuildingRecord =>
  ({ ...newRecord({ dice: 1, owner: testId(1), day: DAY }), entered: true, next: members + 1, people: Array.from({ length: members }, (_, i) => member(i + 1)), flag });

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;
class House {
  readonly heard = new Map<number, ServerMessage[]>();
  readonly room: Room;
  constructor(people: number, record = ready(), day = DAY) {
    this.room = new Room(7, 0, undefined, record);
    this.room.today = () => day;
    for (let i = 1; i <= people; i++) this.join(i);
  }
  join(i: number, more: { readonly watch?: boolean; readonly who?: string } = {}): number {
    const joined = this.room.join({ t: 'hello', v: PROTOCOL, name: `Kişi ${i}`, look: 'blue', watch: false, key: null, who: testId(i), ...more }, `test-key-${this.heard.size + 1}`);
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
  up(): void {
    this.do(1, { t: 'dial', ...NEW_LIFT, game: 'roof' }, { t: 'call', on: true });
    this.wait(TEAM.lift.countMs);
  }
  throws(...darts: readonly (readonly [by: number, at: number])[]): void {
    for (const [by, at] of darts) this.do(by, { t: 'throw', at });
  }
  collect(): void {
    for (const { to, message } of this.room.takeOutbox()) for (const id of to) this.heard.get(id)?.push(message);
  }
  last<T extends ServerMessage['t']>(id: number, t: T): Of<T> | undefined {
    return this.heard.get(id)!.filter((m): m is Of<T> => m.t === t).at(-1);
  }
}

describe('the lift to the roof', () => {
  it('lights up after three games, once an evening, and not before', () => {
    for (const [flag, due] of [[{ games: 2, carriers: [] }, false], [{ games: 3, carriers: [] }, true], [{ games: 3, carriers: [carrier(2, DAY)] }, false], [{ games: 3, carriers: [carrier(2, DAY - 1)] }, true]] as const) {
      const h = new House(4, ready(flag));
      expect(h.last(2, 'lobby')!.lift.roof).toEqual({ games: flag.games, due });
      h.up();
      expect(h.room.phase === 'roof').toBe(due);
    }
  });
  it('lights up at once when the third game comes in from the studio', () => {
    const h = new House(3, ready({ games: 2, carriers: [] }));
    h.room.adopt(ready());
    h.wait(TEAM.stepMs);
    expect(h.last(3, 'lobby')!.lift.roof).toEqual({ games: 3, due: true });
  });
  it('does not go for two, nor for a third who is one of them with another tab, nor with colleagues', () => {
    const two = new House(2);
    two.join(2);
    two.up();
    expect(two.room.phase).toBe('lobby');
    const crew = new House(2);
    crew.do(1, { t: 'crew', n: 4 });
    crew.up();
    expect(crew.room.phase).toBe('lobby');
  });
  it('is dark when all but one of those here are new: there would be nobody to throw at', () => {
    const h = new House(1);
    h.join(21);
    h.join(22);
    h.wait(TEAM.stepMs);
    expect(h.last(1, 'lobby')!.lift.roof!.due).toBe(false);
  });
  it('takes the owls along, keeps to who may call, and is set to the usual game afterwards', () => {
    const h = new House(2);
    h.join(3, { watch: true });
    h.do(2, { t: 'dial', ...NEW_LIFT, game: 'roof' });
    expect(h.last(2, 'lobby')!.lift.game).toBe('night');
    h.up();
    expect(h.last(3, 'roof')!.stand).toEqual([[1, 1], [2, 1], [3, 1]]);
    h.throws([1, 2], [2, 1], [3, 2]);
    h.wait(FLAG.settleMs + FLAG.showMs + TEAM.stepMs * 2);
    expect(h.room.phase).toBe('lobby');
    expect(h.last(3, 'lobby')!.lift).toMatchObject({ game: 'night', roof: { games: 0, due: false } });
    expect(h.room.record.lift).toBeUndefined();
  });
});

describe('the roof', () => {
  it('gives the flag, writes it down, and everybody sees whose it is', () => {
    const h = new House(4, ready({ games: 3, carriers: [carrier(3, DAY - 4)] }));
    h.up();
    expect(h.last(1, 'roof')).toMatchObject({ stage: 'throw', me: 1, stand: [[1, 1], [2, 1], [3, 2], [4, 1]] });
    h.throws([1, 2], [2, 4], [3, 2], [4, 2]);
    expect(h.last(4, 'roof')!.darts).toEqual([[1, 2], [2, 4], [3, 2], [4, 2]]);
    h.wait(FLAG.settleMs + TEAM.stepMs);
    const flag: FlagSign = { name: 'Kişi 2', look: 'blue', since: DAY, darts: 3, past: [['Kişi 3', 4]] };
    expect(h.last(4, 'roof')).toMatchObject({ stage: 'done', winner: 2, flag, stand: [[1, 1], [2, 1], [3, 2], [4, 1]] });
    expect(h.last(1, 'house')!.house.flag).toEqual(flag);
    expect(h.last(1, 'people')!.people.filter((p) => p.flag).map((p) => p.id)).toEqual([2]);
    let written: BuildingRecord | null = null;
    h.room.persist((r) => { written = r; });
    expect(readRecord(writeRecord(written!), { dice: 1, day: DAY })).toMatchObject({ damaged: false, record: { flag: { games: 0, carriers: [{ n: 3 }, { n: 2, from: DAY, darts: 3 }] } } });
    // The same evening again: no
    h.wait(FLAG.showMs);
    h.room.adopt({ ...h.room.record, flag: { ...h.room.record.flag!, games: 3 } });
    h.up();
    expect(h.room.phase).not.toBe('roof');
  });
  it('writes the freshest title of the wall next to it, with its number', () => {
    const wall = { count: 5, games: [], scores: [], booked: [], titles: [{ title: 'catFriend', who: [2], value: 4, no: 2 }, { title: 'golden', who: [2, 3], value: 4, more: 6, no: 5 }, { title: 'coffee', who: [1], value: 9, no: 5 }] } as const;
    const h = new House(3, { ...ready(), wall });
    h.up();
    h.throws([1, 2], [2, 1], [3, 2]);
    h.wait(FLAG.settleMs + TEAM.stepMs);
    expect(h.last(1, 'roof')!.flag!.why).toEqual({ title: 'Altın İkili', line: 'Birlikte 6 oyunda 4 galibiyet.' });
  });
  it('comes right after the last night of Ekip Gecesi, without a ride, as long as there are enough', () => {
    const h = new House(3, ready({ games: 2, carriers: [] }));
    h.do(1, { t: 'dial', ...NEW_LIFT, nights: 2 }, { t: 'call', on: true });
    h.wait(TEAM.lift.countMs + TEAM.drawMs + 1000);
    expect(h.room.phase).toBe('night');
    h.do(1, { t: 'roof' });
    expect(h.room.phase).toBe('night');
    for (let i = 0; i < 60 && h.room.phase !== 'end'; i++) h.wait(20_000);
    expect(h.room.phase).toBe('end');
    // Whether the round counts for the flag is the record's business (below)
    h.room.adopt({ ...h.room.record, flag: { games: 3, carriers: [] } });
    h.collect();
    expect(h.last(2, 'house')!.house.vote).toBe(true);
    h.room.drop(3);
    h.wait(TEAM.stepMs);
    expect(h.last(2, 'house')!.house.vote).toBeUndefined();
    h.do(1, { t: 'roof' });
    expect(h.room.phase).toBe('end');
    h.join(4);
    h.wait(TEAM.stepMs);
    expect(h.last(2, 'house')!.house.vote).toBe(true);
    h.do(2, { t: 'roof' });
    expect(h.room.phase).toBe('end');
    h.do(1, { t: 'roof' });
    expect(h.room.phase).toBe('roof');
  });
  it('is no place for two of the same: both tabs throw one dart, and either may', () => {
    const h = new House(3);
    const second = h.join(1);
    h.up();
    expect(h.last(second, 'roof')).toMatchObject({ me: 1, stand: [[1, 1], [2, 1], [3, 1]] });
    h.throws([second, 2]);
    expect(h.last(2, 'roof')!.darts).toEqual([[1, 2]]);
    h.wait(FLAG.apartMs + TEAM.stepMs);
    h.throws([1, 3]);
    expect(h.last(2, 'roof')!.darts).toEqual([[1, 3]]);
  });
  it('says who has no tab open, and nobody is asleep whose first one is long closed', () => {
    const h = new House(4);
    h.room.drop(1);
    const again = h.join(1);
    h.do(again, { t: 'dial', ...NEW_LIFT, game: 'roof' }, { t: 'call', on: true });
    h.wait(TEAM.lift.countMs);
    expect(h.last(2, 'roof')!.away).toBeUndefined();
    h.room.drop(3);
    h.collect();
    expect(h.last(2, 'roof')!.away).toEqual([3]);
  });
  it('waits for whoever reloads, and lets in whoever comes late', () => {
    const h = new House(4);
    h.up();
    h.throws([2, 3]);
    h.room.drop(2);
    h.wait(1000);
    expect(h.last(1, 'roof')!.darts).toEqual([[2, 3]]);
    const late = h.join(30);
    expect(h.last(late, 'roof')!.stand.at(-1)).toEqual([late, 0]);
    expect(h.last(1, 'roof')!.stand).toHaveLength(5);
    h.throws([late, 3]);
    expect(h.last(1, 'roof')!.darts).toHaveLength(2);
  });
  it('is not left because of a tab that somebody has closed before it: the darts at them stay', () => {
    const h = new House(4);
    h.room.drop(2);
    const again = h.join(2);
    h.wait(TEAM.awayMs - 15_000);
    h.up();
    h.throws([1, 2], [3, 2], [again, 3]);
    h.wait(20_000);
    expect(h.last(1, 'roof')!.darts).toEqual([[1, 2], [3, 2], [2, 3]]);
  });
  it('lasts on when somebody comes back with theirs still in the hand', () => {
    const h = new House(4);
    h.up();
    const { ends } = h.last(1, 'roof')!;
    h.room.drop(4);
    h.throws([1, 2], [2, 3], [3, 2]);
    const short = h.last(1, 'roof')!;
    expect(short.ends - short.now).toBeLessThanOrEqual(FLAG.settleMs);
    h.join(4);
    h.wait(FLAG.settleMs + 1000);
    expect(h.last(1, 'roof')).toMatchObject({ stage: 'throw', ends });
  });
  it('gives nothing away for one or two who are left alone up there', () => {
    const h = new House(3);
    h.up();
    h.room.drop(2);
    h.room.drop(3);
    h.throws([1, 2]);
    h.wait(FLAG.settleMs + TEAM.stepMs);
    expect(h.room.phase).toBe('lobby');
    expect(h.room.record.flag).toEqual({ games: 3, carriers: [] });
  });
  it('lets nobody become somebody else while the darts fly', () => {
    const h = new House(3);
    const stranger = h.join(30);
    h.up();
    h.room.drop(3);
    expect(h.room.listens(stranger, 'claim')).toBe(false);
    h.do(stranger, { t: 'claim', n: 3 });
    expect(h.room.record.people.find((m) => m.n === 3)!.claimed).toBeUndefined();
    expect(h.last(stranger, 'roof')!.me).toBe(stranger);
  });
  it('is finished also when the evening gets too long meanwhile', () => {
    const h = new House(3);
    h.wait(TEAM.sitting.maxAgeMs - 5000);
    h.up();
    h.wait(4000);
    h.throws([1, 2], [2, 1], [3, 2]);
    h.wait(FLAG.settleMs + TEAM.stepMs);
    expect(h.last(1, 'roof')).toMatchObject({ stage: 'done', winner: 2 });
  });
  it('does not start another game when one of the last three goes while the lift counts', () => {
    const h = new House(3, ready({ games: 3, carriers: [carrier(3, DAY - 1)] }));
    h.join(30);
    h.do(1, { t: 'dial', ...NEW_LIFT, game: 'roof' }, { t: 'call', on: true });
    h.wait(1000);
    h.room.drop(2);
    h.wait(TEAM.lift.countMs * 2);
    expect(h.room.phase).toBe('lobby');
    expect(h.last(1, 'lobby')!.lift).toMatchObject({ game: 'night' });
    expect(h.last(1, 'lobby')!.lift.leaves).toBeUndefined();
  });
  it('is empty again without a new holder when nobody throws, and the vote is still due', () => {
    const h = new House(3);
    h.up();
    h.wait(FLAG.throwMs + TEAM.stepMs);
    expect(h.room.phase).toBe('lobby');
    expect(h.room.record.flag).toEqual({ games: 3, carriers: [] });
  });
  it('asks to be called by nobody else, and does not sleep', () => {
    const h = new House(3);
    h.up();
    expect(h.room.save()).toBeNull();
    expect(h.room.untilFun).toBe(FLAG.throwMs);
    h.throws([1, 2], [2, 1], [3, 2]);
    h.room.advance(FLAG.settleMs);
    expect(h.room.untilFun).toBe(FLAG.showMs);
    h.room.advance(FLAG.showMs);
    expect(h.room.phase).toBe('lobby');
    expect(h.room.save()).not.toBeNull();
  });
  it('tells nobody an id, nor what number anybody has in the guest book', () => {
    const h = new House(4, ready({ games: 3, carriers: [carrier(3, DAY - 4)] }));
    h.up();
    h.throws([1, 2], [2, 4], [3, 2], [4, 2]);
    h.wait(FLAG.settleMs + FLAG.showMs + 1000);
    const all = JSON.stringify([...h.heard.values()]);
    for (let i = 1; i <= 4; i++) expect(all).not.toContain(testId(i));
    expect(Object.keys(h.last(1, 'house')!.house.flag!).sort()).toEqual(['darts', 'look', 'name', 'past', 'since']);
  });
  it('has its own two words on the line, and reads nothing else from them', () => {
    for (const m of [{ t: 'roof' }, { t: 'throw', at: 4 }] as const) expect(decodeClient(encodeClient(m))).toEqual({ ok: true, message: m });
    for (const at of [0, -1, 1.5, '4', null]) expect(decodeClient(JSON.stringify({ t: 'throw', at })).ok).toBe(false);
  });
});

describe('what the building keeps of it', () => {
  const words = (id: string, blue: readonly number[], red: readonly number[]): FinishedGame => ({
    id, people: [...blue, ...red].map((n) => ({ id: n, who: testId(n), name: `Kişi ${n}` })),
    tally: { winner: 'blue', why: 'words', near: false, clues: [], cards: [], people: [...blue.map((n) => ({ id: n, team: 'blue' as const, moved: 0, stops: 0 })), ...red.map((n) => ({ id: n, team: 'red' as const, moved: 0, stops: 0 }))] },
  });
  it('counts the games of both kinds, each once, and not those that count for nothing', () => {
    const start = newRecord({ dice: 1, owner: null, day: DAY });
    expect(start.flag).toBeUndefined();
    const one = bookWords(start, words('a', [1, 2], [3, 4]), DAY).record;
    expect(one.flag).toEqual({ games: 1, carriers: [] });
    expect(bookWords(one, words('a', [1, 2], [3, 4]), DAY).record.flag!.games).toBe(1);
    const numbers = { solved: 2, wrong: 0, coffees: 0, paws: 0, caught: 0, detective: 0, slandered: 0, loots: 0, grabs: 0 };
    const end = { t: 'end', building: 'x', full: false, asleep: false, bonus: 0, floors: [{ rank: 1, nights: 1, slept: 0, score: 1, meter: 1, alive: true }], people: [1, 2].map((id) => ({ id, name: `Kişi ${id}`, look: 'blue', home: 0, title: 'owl', numbers })) } as unknown as Of<'end'>;
    const round = { end, ids: new Map([[1, testId(1)], [2, testId(2)]]), day: DAY, week: 1, evening: DAY };
    expect(bookRound(one, round).flag!.games).toBe(2);
    expect(bookRound(one, { ...round, end: { ...end, solo: true } }).flag!.games).toBe(1);
    expect(bookRound(one, { ...round, end: { ...end, cut: { by: 'x' } } }).flag!.games).toBe(1);
    expect(oneMoreGame(oneMoreGame({ games: 2, carriers: [] })).games).toBe(FLAG.games);
  });
  it('knows its carriers after two entries became one, and by any of their ids', () => {
    const record = ready({ games: 1, carriers: [carrier(4, 1), carrier(2, 5)] });
    const one = mergePeople(record, 4, 3);
    expect(one.flag!.carriers.map((c) => c.n)).toEqual([3, 2]);
    expect(isHolderAmong(record, [testId(1), testId(2)])).toBe(true);
    expect(isHolderAmong(mergePeople(record, 1, 2), [testId(1)])).toBe(true);
    expect(isHolderAmong(record, [testId(1)])).toBe(false);
  });
  it('is bounded, and tells for how long each has had it', () => {
    const flag = Array.from({ length: 20 }, (_, i) => carrier(i, i * 2)).reduce<Flag | undefined>(handedTo, undefined)!;
    expect(flag.carriers).toHaveLength(FLAG.carriers);
    expect(signOf(flag)!.past.slice(0, 2)).toEqual([['Kişi 18', 2], ['Kişi 17', 2]]);
    expect(isDue({ ...flag, games: 3 }, 38)).toBe(false);
    expect(isDue({ ...flag, games: 3 }, 39)).toBe(true);
    expect(houseOf(ready(), null, 'plain')).not.toHaveProperty('flag');
  });
  it('survives whatever else is in there, and leaves the rest of the record alone', () => {
    for (const junk of [null, 7, 'x', [], { games: -1, carriers: [{ n: 1 }, null, { ...carrier(1, 1), look: 'no' }] }]) {
      const flag = readFlag(junk);
      expect(flag === undefined || (flag.games === 0 && flag.carriers.length === 0)).toBe(true);
      const text = JSON.stringify({ ...JSON.parse(writeRecord(ready())), flag: junk });
      expect(readRecord(text, { dice: 1, day: DAY }).record.people).toHaveLength(4);
      expect(readSign(junk)).toBeNull();
    }
    const sign = signOf(ready({ games: 0, carriers: [{ ...carrier(1, 3), why: { title: 'Garantici', line: '4 kez "1" dedi.' } }, carrier(2, 5)] }).flag, true)!;
    expect(readSign(JSON.parse(JSON.stringify(sign)))).toEqual(sign);
  });
});

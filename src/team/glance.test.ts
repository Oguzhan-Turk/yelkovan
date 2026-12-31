import { describe, expect, it } from 'vitest';
import { GLANCE, TEAM } from './config';
import { glanceOf, readGlance } from './glance';
import { PROTOCOL } from './protocol';
import { nameOfReader, newRecord } from './record';
import { Room } from './room';
import { calling, testId } from './testing';

const NOBODY = { down: { n: 0, names: [] }, floors: 0, up: { n: 0, names: [] }, live: false };
const roomOf = (people: number, watch = false): { readonly room: Room; readonly ids: readonly number[] } => {
  const room = new Room(7, 0, undefined, newRecord({ dice: 1, owner: null, day: 1 }));
  const ids = Array.from({ length: people }, (_, i) => {
    const joined = room.join({ t: 'hello', v: PROTOCOL, name: `Kişi ${i + 1}`, look: 'blue', watch, key: null, who: testId(i + 1) }, `test-key-${i + 1}`);
    if (!('id' in joined)) throw new Error('full');
    return joined.id;
  });
  return { room, ids };
};
const seen = (room: Room): ReturnType<typeof glanceOf> => glanceOf(room.onShow().names, room.onShow().floors, [], false);

describe('who is seen from the street', () => {
  it('the people in the room, by the names they go by, in the order they have come', () => {
    const { room } = roomOf(2);
    expect(seen(room)).toEqual({ ...NOBODY, down: { n: 2, names: ['Kişi 1', 'Kişi 2'] } });
    expect(seen(roomOf(9).room).down).toEqual({ n: 9, names: ['Kişi 1', 'Kişi 2', 'Kişi 3'] });
  });

  it('somebody who has left is not there, though the room keeps their place', () => {
    const { room, ids } = roomOf(2);
    room.drop(ids[0]!);
    expect(seen(room).down).toEqual({ n: 1, names: ['Kişi 2'] });
  });

  it('somebody with two devices is one', () => {
    const { room } = roomOf(2);
    room.join({ t: 'hello', v: PROTOCOL, name: 'Kişi 1', look: 'blue', watch: false, key: null, who: testId(1) }, 'test-key-9');
    expect(seen(room).down).toEqual({ n: 2, names: ['Kişi 1', 'Kişi 2'] });
  });

  it('co-workers are nobody, also on a floor', () => {
    const { room, ids } = roomOf(2);
    room.handle(ids[0]!, { t: 'crew', n: TEAM.bots.sizes[0]! });
    expect(seen(room).down.n).toBe(2);
    for (const message of calling(1)) room.handle(ids[0]!, message);
    for (let i = 0; i < 1200 && room.onShow().floors === 0; i++) room.advance(100);
    const { down, floors } = seen(room);
    expect(floors).toBeGreaterThan(0);
    expect(down).toEqual({ n: 2, names: ['Kişi 1', 'Kişi 2'] });
  });

  it('nothing in it could be used to be somebody else', () => {
    const { room } = roomOf(4);
    const text = JSON.stringify(glanceOf(room.onShow().names, 0, [nameOfReader(newRecord({ dice: 1, owner: null, day: 1 }), { who: testId(5) })], true));
    for (let i = 1; i <= 5; i++) for (const secret of [testId(i), `test-key-${i}`]) expect(text).not.toContain(secret);
  });

  it('a stranger in the studio counts and has no name', () => {
    expect(glanceOf([], 0, ['', 'Ada', ''], true)).toEqual({ ...NOBODY, up: { n: 3, names: ['Ada'] }, live: true });
    expect(glanceOf([], 2, [], true)).toEqual(NOBODY);
  });
});

describe('reading the answer', () => {
  it('is what was said', () => {
    const said = glanceOf(['Ada', 'Can', 'Ece', 'Naz'], 2, ['Mert'], true);
    expect(readGlance(JSON.parse(JSON.stringify(said)))).toEqual(said);
  });
  it('nobody is nothing, and so is nonsense', () => {
    for (const value of [NOBODY, null, 4, 'a', [], {}, { down: 3 }, { down: { n: -2, names: ['Ada'] } }, { down: { n: 1.5 } }]) expect(readGlance(value)).toBeNull();
  });
  it('has no more names than people or room for them, and none without end', () => {
    expect(readGlance({ down: { n: 1, names: ['A', 'B'] } })?.down.names).toEqual(['A']);
    const { down, floors } = readGlance({ down: { n: 1e9, names: [7, '', ...Array(9).fill('x'.repeat(5000))] }, floors: 1e9 })!;
    expect(down.names).toHaveLength(GLANCE.names);
    expect(down.names[0]!.length).toBeLessThan(30);
    expect(down.n).toBeLessThan(1000);
    expect(floors).toBeLessThan(100);
  });
});

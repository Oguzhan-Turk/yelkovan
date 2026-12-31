import { describe, expect, it } from 'vitest';
import { createRng } from '../../engine';
import { LOBBY_OBJECTS } from '../../team/lobby-objects';
import { usingAt } from './lobby';
import { drawTags, type TeamPerson } from './people';
import { TagMemory, layoutTags, letterSize, overlaps, type Box, type Placed, type Slot, type Wish } from './tags';

const SCALE = 0.62;
const LETTERS = 1.4;

/** Somebody in the lobby with a name of so many letters. */
function somebody(id: string, x: number, y: number, { first = 0, long = 8, using }: { first?: Wish['first']; long?: number; using?: Box | undefined } = {}): Wish {
  return { id, y, first, over: y - 20.2 * SCALE, w: LETTERS * (0.9 + long * 0.6), h: LETTERS * 1.4, using, head: { x: x - 4.6 * SCALE, y: y - 19.2 * SCALE, w: 9.2 * SCALE, h: 9.6 * SCALE } };
}
/** The counters over four lifts. */
const PLATES: readonly Box[] = [0, 1, 2, 3].map((i) => ({ x: 27 + i * 14.1, y: 5.4, w: 13, h: 5.2 }));

function crowd(seed: number, n: number): Wish[] {
  const rng = createRng(seed);
  return Array.from({ length: n }, (_, i) => {
    const at = { x: 5 + rng() * 90, y: 31 + rng() * 63 };
    return somebody(`p${i}`, at.x, at.y, { first: i === 0 ? 2 : 0, long: 2 + Math.floor(rng() * 11), using: usingAt(at) });
  });
}
const shown = (placed: ReadonlyMap<string, Placed>): [string, Box][] => [...placed].map(([id, { box }]) => [id, box]);
const slotsOf = (placed: ReadonlyMap<string, Placed>): Map<string, Slot> => new Map([...placed].map(([id, { slot }]) => [id, slot]));
const spotsOf = (placed: ReadonlyMap<string, Placed>, wishes: readonly Wish[]): ReadonlyMap<string, { x: number; y: number }> => {
  const memory = new TagMemory();
  memory.keep(placed, wishes);
  return memory.spots;
};

describe('names in a crowd', () => {
  it('never overlap, and never cover the counters of the lifts or what their owner is busy with', () => {
    for (let n = 4; n <= 20; n++) for (let seed = 1; seed <= 60; seed++) {
      const wishes = crowd(seed * 100 + n, n);
      const placed = layoutTags(wishes, PLATES);
      const tags = shown(placed);
      expect(placed.size).toBe(n);
      tags.forEach(([id, box], i) => {
        for (const [, other] of tags.slice(i + 1)) expect(overlaps(box, other)).toBe(false);
        const { first, using } = wishes.find((w) => w.id === id)!;
        // The own name gives way as long as there is anywhere to go
        if (first === 2) return;
        for (const plate of PLATES) expect(overlaps(box, plate)).toBe(false);
        if (using) expect(overlaps(box, using)).toBe(false);
        expect(box.x).toBeGreaterThan(0);
        expect(box.x + box.w).toBeLessThan(100);
      });
    }
  });

  it('never hang next to their owner on the head of a neighbour, whose name it would seem to be', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const wishes = crowd(seed, 14);
      for (const [id, { slot, box }] of layoutTags(wishes, PLATES)) {
        if (slot !== 'left' && slot !== 'right') continue;
        for (const other of wishes) if (other.id !== id) expect(overlaps(box, other.head)).toBe(false);
      }
    }
  });

  it('stay where they are while everybody stands still, picture after picture', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const wishes = crowd(seed, 4 + (seed % 17));
      let before = layoutTags(wishes, PLATES);
      for (let i = 0; i < 8; i++) {
        const next = layoutTags(wishes, PLATES, slotsOf(before), undefined, spotsOf(before, wishes));
        for (const [id, { slot, box }] of next) {
          // Kept as seen from the head: the last digit may differ
          expect(slot, `${seed} ${id}`).toBe(before.get(id)!.slot);
          expect(Math.hypot(box.x - before.get(id)!.box.x, box.y - before.get(id)!.box.y), `${seed} ${id}`).toBeLessThan(1e-6);
        }
        before = next;
      }
    }
  });

  it('do not flicker when two who stand next to each other sway a little', () => {
    for (let gap = 0; gap < 9; gap += 0.05) {
      let before = new Map<string, Slot>();
      let changes = 0;
      for (let i = 0; i < 60; i++) {
        const sway = Math.sin(i * 1.7) * 0.08;
        const now = slotsOf(layoutTags([somebody('a', 50, 60), somebody('b', 50 + gap + sway, 59 - sway)], [], before));
        if (i > 0 && [...now].some(([id, slot]) => before.get(id) !== slot)) changes += 1;
        before = now;
      }
      expect(changes, `${gap}`).toBeLessThanOrEqual(1);
    }
  });

  it('are won by whoever stands further in front, whatever order they come in', () => {
    const [front, back] = [somebody('front', 50, 60), somebody('back', 52, 58)];
    for (const wishes of [[front, back], [back, front]]) {
      const placed = layoutTags(wishes);
      expect(placed.get('front')!.slot).toBe('over');
      expect(placed.get('back')!.slot).not.toBe('over');
    }
    // Unless the viewer asks for the other one, or is the other one
    for (const first of [1, 2] as const) expect(layoutTags([front, { ...back, first }]).get('back')!.slot).toBe('over');
  });

  it('go to the side of the machine, the reception and the pizza', () => {
    for (const thing of ['vending', 'bell', 'pager', 'table', 'directory'] as const) {
      const zone = LOBBY_OBJECTS[thing].zone;
      const at = { x: zone.x + zone.w / 2, y: zone.y + zone.h / 2 };
      const using = usingAt(at);
      expect(using, thing).toBeDefined();
      const { box } = layoutTags([somebody('me', at.x, at.y, { first: 2, using })], PLATES).get('me')!;
      expect(overlaps(box, using!), thing).toBe(false);
    }
    // Those on the poufs and the bench are drawn on their seats, and keep their names off the game
    for (const at of [{ x: 41.4, y: 82.4 }, { x: 55.6, y: 82.4 }, { x: 48, y: 93 }]) expect(usingAt(at)).toBeDefined();
    expect(usingAt({ x: 50, y: 60 })).toBeUndefined();
  });

  it('make room for what is said', () => {
    const wish = somebody('a', 50, 60);
    const paper = { x: 40, y: wish.over - 6, w: 20, h: 5.5 };
    expect(overlaps(layoutTags([wish], [paper]).get('a')!.box, paper)).toBe(false);
  });
});

describe('the letters', () => {
  const at = (unit: number, heads: number) => letterSize({ scale: SCALE, heads, unit });
  it('are a third smaller than they were, and smaller still in a full room', () => {
    // 2.376 units before
    expect(at(7.1, 4)).toBeLessThanOrEqual(2.376 * 0.68);
    expect(at(7.1, 16)).toBeLessThan(at(7.1, 8));
  });
  it('can be read on a phone, and are never larger than they were', () => {
    for (const heads of [4, 20]) {
      expect(at(3.55, heads) * 3.55).toBeGreaterThan(7.5);
      expect(at(3.55, heads)).toBeLessThanOrEqual(2.4);
    }
  });
});

describe('a name that moves', () => {
  it('glides there and arrives; without motion it is there at once', () => {
    const memory = new TagMemory();
    memory.begin(0, false);
    expect(memory.glide('a', 0, 0)).toEqual({ x: 0, y: 0 });
    memory.begin(0.016, false);
    const { y } = memory.glide('a', 0, -4);
    expect(y).toBeLessThan(0);
    expect(y).toBeGreaterThan(-2);
    for (let t = 1; t < 60; t++) {
      memory.begin(0.016 + t / 60, false);
      memory.glide('a', 0, -4);
    }
    expect(memory.glide('a', 0, -4)).toEqual({ x: 0, y: -4 });
    memory.begin(3, true);
    expect(memory.glide('a', 5, 0)).toEqual({ x: 5, y: 0 });
  });
});

describe('what is written over the heads', () => {
  const written = (people: readonly Partial<TeamPerson>[]): string[] => {
    const texts: string[] = [];
    const own: Record<string, unknown> = { measureText: (t: string) => ({ width: t.length }), fillText: (t: string) => void texts.push(t) };
    const ctx = new Proxy(own, { get: (to, key: string) => to[key] ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
    drawTags(ctx, people.map((p, i): TeamPerson => ({ id: `${i}`, name: `Ad ${i}`, hoodie: '#6fb7ff', at: { x: 15 + i * 25, y: 60 }, ...p })), [], { scale: SCALE });
    return texts;
  };
  it('is the name of everybody real, and only a gear for a co-worker who has not been asked for', () => {
    expect(written([{}, { bot: true }, { bot: true, tag: 'badge' }]).sort()).toEqual(['Ad 0']);
    expect(written([{ own: true }, { bot: true, tag: 'name' }, { bot: true, tag: 'first' }]).sort()).toEqual(['Ad 0', 'Ad 1', 'Ad 2']);
  });
});

describe('nobody is ever without a name', () => {
  /** Before the doors, whose racks and numbers no name may cover. */
  const WALL: readonly Box[] = [{ x: 33, y: 4, w: 44, h: 8 }, ...[0, 1, 2].flatMap((d) => [{ x: 34.5 + d * 13.7, y: 13, w: 13, h: 10 }, { x: 39.5 + d * 13.7, y: 23, w: 3.5, h: 3.5 }])];
  const isWhole = (wishes: readonly Wish[], placed: ReadonlyMap<string, Placed>, note: string): void => {
    expect(placed.size, note).toBe(wishes.length);
    const all = [...placed];
    all.forEach(([id, { box, slot }], i) => {
      expect(box.x >= 0 && box.y >= 0 && box.x + box.w <= 100 && box.y + box.h <= 100, `${note} ${id}`).toBe(true);
      // Our own name stays over our own head, whatever is there
      if (wishes.find((w) => w.id === id)!.first !== 2) for (const plate of WALL) expect(overlaps(box, plate), `${note} ${id}`).toBe(false);
      for (const [other, its] of all.slice(i + 1)) expect(overlaps(box, its.box), `${note} ${id} ${other} ${slot}`).toBe(false);
    });
  };
  it('not with the whole company on one spot, wherever that is', () => {
    for (const x of [6, 34, 48, 55, 68, 94]) for (const y of [28, 34, 40, 60, 96]) {
      const wishes = Array.from({ length: 24 }, (_, i) => somebody(`p${i}`, x, y + i * 0.01, { first: i === 0 ? 2 : 0, long: 2 + (i % 11) }));
      isWhole(wishes, layoutTags(wishes, WALL), `${x} ${y}`);
    }
  });
  it('not in a queue before the doors, and there nothing flickers', () => {
    let free = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const rng = createRng(seed);
      const wishes = Array.from({ length: 14 }, (_, i) => somebody(`p${i}`, 36 + rng() * 38, 34 + rng() * 18, { first: i === 0 ? 2 : 0, long: 2 + Math.floor(rng() * 9) }));
      let last = layoutTags(wishes, WALL);
      isWhole(wishes, last, `${seed}`);
      free += [...last.values()].filter(({ slot }) => slot === 'free').length;
      for (let frame = 0; frame < 4; frame++) last = layoutTags(wishes, WALL, slotsOf(last), undefined, spotsOf(last, wishes));
      isWhole(wishes, last, `${seed} later`);
      expect(layoutTags(wishes, WALL, slotsOf(last), undefined, spotsOf(last, wishes)), `${seed}`).toEqual(last);
    }
    expect(free).toBeGreaterThan(50);
  });
  it('not while they walk through each other, and a free spot goes along instead of jumping about', () => {
    const memory = new TagMemory();
    let [jumps, frames] = [0, 0];
    let before: ReadonlyMap<string, Placed> = new Map();
    let were: readonly Wish[] = [];
    for (let t = 0; t < 12; t += 1 / 30) {
      const wishes = Array.from({ length: 13 }, (_, i) => somebody(`p${i}`, 55 + Math.cos(t * 0.5 + i) * 14, 42 + Math.sin(t * 0.7 + i * 1.7) * 7, { first: i === 0 ? 2 : 0, long: 3 + (i % 7) }));
      const placed = layoutTags(wishes, WALL, memory.slots, undefined, memory.spots);
      isWhole(wishes, placed, `${t}`);
      memory.keep(placed, wishes);
      for (const [i, { id, head }] of wishes.entries()) {
        const [now, was] = [placed.get(id)!, before.get(id)];
        if (!was) continue;
        frames++;
        if (Math.hypot(now.box.x - head.x - was.box.x + were[i]!.head.x, now.box.y - head.y - was.box.y + were[i]!.head.y) > 2) jumps++;
      }
      [before, were] = [placed, wishes];
    }
    expect(jumps / frames).toBeLessThan(0.09);
  });
});

it('names on their way to a new place never lie on each other', () => {
  const memory = new TagMemory();
  const tag = (x: number): Placed => ({ slot: 'over', box: { x, y: 10, w: 6, h: 2 } });
  const placed = new Map([['a', tag(10)], ['b', tag(20)], ['c', tag(60)]]);
  for (const id of placed.keys()) memory.glide(id, 0, 0);
  // Changing places, they meet in the middle; the third is on its way as well
  const boxes = new Map<string, Box>([['a', { x: 16, y: 10, w: 6, h: 2 }], ['b', { x: 14, y: 10, w: 6, h: 2 }], ['c', { x: 50, y: 10, w: 6, h: 2 }]]);
  memory.part(boxes, placed);
  expect([...boxes.values()].map(({ x }) => x)).toEqual([10, 20, 50]);
});

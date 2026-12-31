import { describe, expect, it } from 'vitest';
import { distance } from '../../engine';
import type { Goods } from '../../team/protocol';
import { LOOT, LOOT_SPOTS, SHELVES, SUPPLIES, TOOLS, TOOL_SPOTS } from '../../team/things';
import { crateOf, glintOf, placeOf, spotAt } from './floor-things';

const goods = (over: Partial<Goods> = {}): Goods => ({ loose: [], tools: TOOLS.map((tool) => ({ tool, at: 'home' as const })), gone: [], locked: null, hung: 0, dry: 0, ...over });
const press = (seen: { x: number; y: number }, over: Partial<Goods> = {}, more: { hands?: 'lock' | 'clock' | null; tempted?: boolean } = {}) =>
  spotAt({ x: seen.x, y: seen.y - 3 }, { goods: goods(over), hands: more.hands ?? null, tempted: more.tempted ?? false, now: 100 });

describe('a finger on a thing', () => {
  it('means that thing, and leads to where the room lets it be taken', () => {
    for (const kind of SUPPLIES) expect(press(crateOf(kind))).toEqual({ thing: kind, front: SHELVES[kind] });
    for (const tool of TOOLS) expect(press(placeOf(tool))).toEqual({ thing: tool, front: TOOL_SPOTS[tool] });
    expect(press({ x: 60, y: 52 }, { loose: [{ id: 3, thing: 'toner', x: 60, y: 52 }] })).toEqual({ thing: 'toner', front: { x: 60, y: 52 } });
  });

  it('means nothing where there is nothing to do: what belongs here is no use to those who live here', () => {
    for (const thing of LOOT) {
      expect(press(placeOf(thing))?.thing).not.toBe(thing);
      expect(press(placeOf(thing), {}, { tempted: true })).toEqual({ thing, front: LOOT_SPOTS[thing] });
      expect(press(placeOf(thing), {}, { hands: 'lock' })).toEqual({ thing, front: LOOT_SPOTS[thing] });
      expect(press(placeOf(thing), { gone: [thing] }, { tempted: true })?.thing).not.toBe(thing);
    }
    // On a thing, or on the wall: there is nothing to take where they stood
    expect(press(placeOf('lock'), { locked: 'cup' })).toBeNull();
    expect(press(placeOf('clock'), { hung: 200 })).toBeNull();
    expect(press(placeOf('clock'), { hung: 50 })?.thing).toBe('clock');
    expect(press(placeOf('chair'), { tools: [{ tool: 'chair', at: 'away' }] })).toBeNull();
    expect(spotAt({ x: 50, y: 50 }, { goods: null, hands: null, tempted: true, now: 100 })).toBeNull();
  });

  it('finds each thing within a step of where one stands for it', () => {
    for (const thing of [...LOOT, ...TOOLS] as const) expect(distance(placeOf(thing), (LOOT_SPOTS as Record<string, { x: number; y: number }>)[thing] ?? (TOOL_SPOTS as Record<string, { x: number; y: number }>)[thing]!), thing).toBeLessThan(9);
  });
});

it('a crate asks to be opened when something rings for it, more so in front of the alarm, and not with full hands', () => {
  const ask = { asked: new Set(['toner'] as const), missing: null, hands: null, fresh: 1 };
  expect(glintOf('spare', ask)).toBe(0);
  expect(glintOf('toner', ask)).toBeGreaterThan(0.5);
  expect(glintOf('toner', { ...ask, fresh: 0.25 })).toBeLessThan(glintOf('toner', ask));
  expect(glintOf('toner', { ...ask, missing: 'toner' })).toBe(1);
  expect(glintOf('toner', { ...ask, hands: 'toner' })).toBe(0);
  // Holding the wrong one: they can be swapped
  expect(glintOf('toner', { ...ask, missing: 'toner', hands: 'cable' })).toBe(1);
});

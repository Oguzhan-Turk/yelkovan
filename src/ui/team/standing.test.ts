import { describe, expect, it } from 'vitest';
import { OFFICE } from '../../settings/office';
import { TEAM } from '../../team/config';
import type { Goods } from '../../team/protocol';
import { CLOCK_HOOK, SHELVES, TOOL_SPOTS, spotOf } from '../../team/things';
import { inTheWay, pickingUp, whereIsPart, whyNotOut, type Floor, type Own } from './standing';

const goods = (more: Partial<Goods> = {}): Goods => ({ loose: [], tools: [], gone: [], locked: null, hung: 0, dry: 0, ...more });
const own = (more: Partial<Own> = {}): Own => ({ at: { x: 50, y: 50 }, still: 1_000, hands: null, riding: false, energy: 1, athome: true, ...more });
const floor = (more: Partial<Floor> = {}): Floor => ({ goods: goods(), asked: new Set(), now: 1_000, dark: false, brews: true, cameFor: () => true, busy: false, ...more });

describe('what we are about to pick up', () => {
  it('fills while we stand at a box', () => {
    expect(pickingUp(own({ at: SHELVES.toner, still: TEAM.things.takeMs / 2 }), floor())).toEqual({ thing: 'toner', share: 0.5 });
    expect(pickingUp(own({ at: SHELVES.toner, hands: 'toner' }), floor())).toBeNull();
    // Another part is swapped
    expect(pickingUp(own({ at: SHELVES.toner, hands: 'cable' }), floor())?.thing).toBe('toner');
  });

  it('is not what we have just put down ourselves', () => {
    const f = floor({ goods: goods({ loose: [{ id: 3, thing: 'cable', x: 50, y: 50 }] }), cameFor: () => false });
    expect(pickingUp(own(), f)).toBeNull();
    expect(pickingUp(own(), { ...f, cameFor: () => true })?.thing).toBe('cable');
  });

  it('is a tool where it stands, for those who live here, and the hook for the clock', () => {
    const f = floor({ goods: goods({ tools: [{ tool: 'lock', at: 'home' }, { tool: 'clock', at: 'carried', by: 1 }] }) });
    expect(pickingUp(own({ at: TOOL_SPOTS.lock, still: TEAM.tools.useMs }), f)).toEqual({ thing: 'lock', share: 1 });
    expect(pickingUp(own({ at: TOOL_SPOTS.lock, athome: false }), f)).toBeNull();
    expect(pickingUp(own({ at: CLOCK_HOOK, hands: 'clock' }), f)?.thing).toBe('clock');
    expect(pickingUp(own({ at: spotOf('flower'), hands: 'lock' }), f)?.thing).toBe('lock');
  });
});

describe('why nothing happens', () => {
  const machine = OFFICE.room.rest.front;

  it('full hands at the coffee machine, unless we are tired: then we drink all the same', () => {
    expect(inTheWay(own({ at: machine, hands: 'cable' }), floor())).toEqual({ k: 'full', wants: 'coffee' });
    expect(inTheWay(own({ at: machine, hands: 'cable', energy: 0.3 }), floor())).toBeNull();
    expect(inTheWay(own({ at: machine }), floor())).toBeNull();
    expect(inTheWay(own({ at: machine, hands: 'cable' }), floor({ brews: false }))).toBeNull();
  });

  it('a tool or a stolen thing in the hands at a box', () => {
    expect(inTheWay(own({ at: SHELVES.cable, hands: 'lock' }), floor())).toEqual({ k: 'full', wants: 'cable' });
    expect(inTheWay(own({ at: SHELVES.cable, hands: 'file' }), floor())).toEqual({ k: 'full', wants: 'cable' });
  });

  it('an empty place says who has the tool, or where it is at work', () => {
    expect(inTheWay(own({ at: TOOL_SPOTS.lock }), floor({ goods: goods({ tools: [{ tool: 'lock', at: 'carried', by: 7 }] }) }))).toEqual({ k: 'taken', tool: 'lock', by: 7, to: null });
    expect(inTheWay(own({ at: TOOL_SPOTS.lock }), floor({ goods: goods({ tools: [{ tool: 'lock', at: 'home' }], locked: 'flower' }) }))).toMatchObject({ k: 'taken', to: spotOf('flower') });
    expect(inTheWay(own({ at: TOOL_SPOTS.clock }), floor({ goods: goods({ tools: [{ tool: 'clock', at: 'home' }], hung: 9_000 }) }))).toMatchObject({ k: 'taken', to: CLOCK_HOOK });
  });

  it('the fuse box has nothing for us while the lights are on', () => {
    const f = floor({ goods: goods({ tools: [{ tool: 'fuse', at: 'home' }] }) });
    expect(inTheWay(own({ at: TOOL_SPOTS.fuse }), f)).toEqual({ k: 'idle', tool: 'fuse' });
    expect(inTheWay(own({ at: TOOL_SPOTS.fuse, athome: false }), f)).toEqual({ k: 'idle', tool: 'fuse' });
    expect(inTheWay(own({ at: TOOL_SPOTS.fuse }), { ...f, dark: true })).toBeNull();
  });

  it('a few steps short of a box that something rings for; nothing for whoever only passes, or stands at an alarm', () => {
    const at = { x: SHELVES.toner.x - 7, y: SHELVES.toner.y };
    const f = floor({ asked: new Set(['toner'] as const) });
    expect(inTheWay(own({ at }), f)).toMatchObject({ k: 'short', thing: 'toner' });
    expect(inTheWay(own({ at, still: 100 }), f)).toBeNull();
    expect(inTheWay(own({ at }), { ...f, busy: true })).toBeNull();
    expect(inTheWay(own({ at }), floor())).toBeNull();
  });
});

describe('where a part is', () => {
  it('is the nearest of hands, floor and box', () => {
    const from = { x: 20, y: 40 };
    expect(whereIsPart('toner', from, goods(), [])).toEqual({ crate: 'toner' });
    expect(whereIsPart('toner', from, goods({ loose: [{ id: 1, thing: 'toner', x: 40, y: 50 }] }), [])).toEqual({ loose: { x: 40, y: 50 } });
    expect(whereIsPart('toner', from, goods(), [{ id: 4, at: { x: 30, y: 44 }, hands: 'toner' }, { id: 5, at: { x: 22, y: 41 }, hands: 'cable' }])).toEqual({ who: 4 });
  });
});

describe('why somebody does not go', () => {
  const all = { guest: true, hands: null, rings: false, friends: false, cameFirst: true } as const;
  it('names the first thing in the way, and nothing when they do', () => {
    expect(whyNotOut(all)).toBeNull();
    expect(whyNotOut({ ...all, guest: false, hands: 'cable' })).toBe('ours');
    expect(whyNotOut({ ...all, hands: 'cable', rings: true })).toBe('full');
    expect(whyNotOut({ ...all, rings: true })).toBe('rings');
    expect(whyNotOut({ ...all, friends: true })).toBe('friends');
    expect(whyNotOut({ ...all, cameFirst: false })).toBe('step');
  });
});

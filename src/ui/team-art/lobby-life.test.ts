import { describe, expect, it } from 'vitest';
import { LOBBY_FUN } from '../../content/lobby-fun';
import type { LobbyFun } from '../../team/protocol';
import type { Point } from '../../engine';
import { LOBBY_OBJECTS, frontOf, onEmblem } from '../../team/lobby-objects';
import { LobbyMotion } from './lobby-fun-art';
import { Chorus, lobbyLife, type Guest, type LobbyLife } from './lobby-life';

const FUN: LobbyFun = { pager: null, slices: 8, eating: [], bell: 0 };
type Spot = readonly [x: number, y: number, still: number];
const guest = ([x, y, still]: Spot, i: number): Guest => ({ id: i + 1, name: `Kişi ${i + 1}`, at: { x, y }, still });
const life = (spots: readonly Spot[], fun: Partial<LobbyFun> = {}, { present = 15, now = 1e6 } = {}): LobbyLife => lobbyLife(spots.map(guest), { fun: { ...FUN, ...fun }, present, now });
const said = (l: LobbyLife): string[] => [...[...l.doing.values()].map((d) => d.says), l.board, l.fish.says].flatMap((s) => (s ? [s.text] : []));

const FISH: readonly [number, number] = [83, 80.6];
const [ENDS_L, ENDS_R] = [[73, 85], [90.5, 85]] as const;

describe('the fish', () => {
  it('come to whoever is there, also while they walk, and swim along', () => {
    const at = (x: number) => life([[x, 80, 0]]).fish;
    expect(at(79)).toMatchObject({ mood: 'follow', fed: null, says: null });
    expect(at(79).at[0]!).toBeLessThan(at(86).at[0]!);
    expect(life([]).fish.mood).toBe('free');
    expect(life([[50, 80, 9]]).fish.mood).toBe('free');
  });
  it('are fed after two seconds, and have had enough after eight', () => {
    const [x, y] = FISH;
    expect(life([[x, y, 1.9]]).fish.fed).toBeNull();
    expect(life([[x, y, 3]]).fish.fed).toBeCloseTo(1);
    expect(life([[x, y, 9]]).fish).toMatchObject({ mood: 'full', fed: null, says: { text: 'Doyduk.' } });
    expect(life([[x, y, 30]]).fish.says).toBeNull();
    // For whoever has just come in, somebody has stood there for ever
    expect(life([[x, y, Infinity]]).fish).toMatchObject({ mood: 'follow', fed: null, says: null });
  });
  it('go to and fro between two at the ends, faster than any fish should', () => {
    const at = (now: number) => life([[...ENDS_L, 1], [...ENDS_R, 1]], {}, { now }).fish;
    expect(at(0).mood).toBe('shuttle');
    expect(at(0).at[1]).toBeLessThan(0.1);
    expect(at(1100).at[1]).toBeGreaterThan(0.9);
    // Two at the same end share them
    expect(life([[72, 84, 1], [74, 86, 1]]).fish.mood).toBe('follow');
  });
  it('hide from three', () => {
    expect(life([[80, 80, 1], [83, 80, 1], [86, 80, 1]]).fish).toMatchObject({ mood: 'hide', says: { text: '…' } });
    expect(life([[80, 80, 1], [83, 80, 1], [86, 80, 0]]).fish.mood).toBe('follow');
  });
});

describe('the directory', () => {
  it('greets one by name and then goes back to its work', () => {
    expect(life([[10, 33.4, 1]]).board?.text).toBe('HOŞ GELDİN Kişi 1');
    expect(life([[10, 33.4, 9]]).board).toBeNull();
    expect(life([[10, 33.4, 0]]).board).toBeNull();
  });
  it('asks two to queue', () => {
    expect(life([[9, 33.4, 9], [13, 33.4, 1]]).board?.text).toBe('SIRAYLA LÜTFEN');
  });
});

describe('the machine', () => {
  const [a, b, c] = [[9, 85], [12, 86], [15, 85]] as const;
  it('gives one a can', () => {
    expect(life([[...a, 1]]).vending.cans).toHaveLength(1);
    expect(life([[...a, 3]]).doing.get(1)!.snack).toBeDefined();
  });
  it('jams for two at once, but not for the one who comes after', () => {
    const both = life([[...a, 1.6], [...b, 0.6]]);
    expect(both.vending).toMatchObject({ cans: [], stuck: 0.6 });
    expect([...both.doing.values()].some((d) => d.snack)).toBe(false);
    const later = life([[...a, 4], [...b, 0.6]]);
    expect(later.vending).toMatchObject({ stuck: null, cans: [{ age: 0.6 }] });
    expect(later.doing.get(1)!.snack).toBeDefined();
    // It stays the same two all along
    expect(life([[...a, 5], [...b, 4]]).vending.stuck).toBe(4);
  });
  it('gives everybody one when a third turns up', () => {
    const three = (still: number) => life([[...a, still + 5], [...b, still + 4], [...c, still]]);
    expect(three(0.5).vending).toMatchObject({ spill: 0.5, stuck: null, cans: [] });
    expect([...three(2).doing.values()].map((d) => typeof d.snack)).toEqual(['string', 'string', 'string']);
  });
});

describe('the bell', () => {
  it('is quiet while the cat has it, and says so to whoever comes', () => {
    const now = 1e6;
    const gone = { bell: now + 30_000 };
    expect(life([[25, 65, 1]], gone, { now }).bell).toMatchObject({ rung: Infinity, gone: true });
    expect(said(life([[25, 65, 1]], gone, { now }))).toEqual([LOBBY_FUN.bell.gone]);
    expect(life([], { bell: now + 59_000 }, { now }).bell.stolen).toBeCloseTo(1);
    expect(life([], { bell: now - 1 }, { now }).bell.gone).toBe(false);
  });
});

describe('the sofas', () => {
  it('creak when they are full, and throw up whoever sat down last', () => {
    const three = life([[74, 52, 9], [80, 52, 5], [86, 52, 0.5]]);
    expect(three.creaks).toHaveLength(1);
    expect(three.doing.get(3)!.bounce).toBeCloseTo(0.2);
    expect(three.doing.get(1)!.bounce).toBeUndefined();
    expect(life([[74, 52, 9], [80, 52, 0.5]]).creaks).toEqual([]);
    expect(life([[74, 52, 9], [80, 52, 9], [86, 52, 9]]).creaks).toEqual([]);
  });
});

describe('the emblem', () => {
  const on = (n: number, still = 2): Spot[] => Array.from({ length: n }, (_, i) => [45 + i * 2, 65, still + i]);
  it('is lit by one, and danced on by three', () => {
    expect(life(on(1)).emblem).toEqual({ count: 1, party: null, everyone: false });
    expect(life(on(2)).emblem.party).toBeNull();
    const party = life(on(3));
    expect(party.emblem).toMatchObject({ count: 3, everyone: false });
    expect(party.emblem.party).toBeCloseTo(1.6);
    expect([1, 2, 3].every((id) => party.doing.get(id)!.dances)).toBe(true);
  });
  it('knows when everybody is there, which takes three', () => {
    expect(life(on(4), {}, { present: 4 }).emblem.everyone).toBe(true);
    expect(life(on(2), {}, { present: 2 }).emblem.everyone).toBe(false);
  });
  it('is round', () => {
    expect(life([[37.5, 57, 5]]).emblem.count).toBe(0);
  });
  it('minds nobody who crosses it or has only just been put there', () => {
    expect(life(on(5).map(([x, y]) => [x, y, 0])).emblem).toEqual({ count: 0, party: null, everyone: false });
  });
});

describe('wet steps', () => {
  it('come from the puddle by the umbrellas, dry soon, and never lie on the emblem', () => {
    const motion = new LobbyMotion();
    const seen: Point[] = [];
    const step = (x: number, y: number): void => { motion.follow(0.1, life([[x, y, 0]]), [{ id: 1, at: { x, y } }], false); seen.push(...motion.prints); };
    for (let i = 0; i <= 20; i++) step(31 + i * 0.5, 87 - i * 0.8);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.some((p) => onEmblem(p))).toBe(false);
    for (let i = 0; i < 52; i++) step(41, 71);
    expect(motion.prints).toEqual([]);
  });
});

describe('the poufs', () => {
  it('are a game for two, thrown while both of them are taken', () => {
    const [left, right] = [LOBBY_OBJECTS.poufLeft.front(), LOBBY_OBJECTS.poufRight.front()];
    expect(life([[left.x, left.y, 4]]).tavla).toBeNull();
    const both = life([[left.x, left.y, 4], [right.x, right.y, 2]]);
    expect(both.tavla).toBeCloseTo(1.7);
    // They look at each other over the board
    expect([both.doing.get(1)!.look!.x > 0, both.doing.get(2)!.look!.x < 0]).toEqual([true, true]);
    expect([both.doing.get(1)!.sitting, both.doing.get(2)!.sitting]).toEqual(['front', 'front']);
  });
});

describe('umbrellas, pizza and plants', () => {
  it('open over one, and over two who move together', () => {
    expect(life([[31.4, 87.4, 1]]).doing.get(1)).toEqual({ umbrella: 'alone' });
    expect(said(life([[31.4, 87.4, 5]]))).toEqual([LOBBY_FUN.umbrella.inside]);
    const { doing } = life([[25, 84, 2], [32, 86, 1]]);
    expect(doing.get(1)!.umbrella).toBe('shared');
    expect(doing.get(2)!.umbrella).toBeUndefined();
    expect(Math.abs(doing.get(1)!.seat!.x - doing.get(2)!.seat!.x)).toBeCloseTo(3.8);
    expect(life([[25, 84, 3], [32, 86, 2], [27, 84, 1]]).doing.get(3)!.umbrella).toBe('alone');
  });
  it('are for whoever stands at the stand, not for the floor around it or for somebody on their way past', () => {
    const { front, tap, footprint } = LOBBY_OBJECTS.umbrellas;
    // Two who both tap it end up on the same spot, and under the same umbrella
    const { x, y } = frontOf({ x: tap.x + tap.w / 2, y: tap.y + tap.h / 2 });
    const both = life([[x, y, 4], [x, y, 1]]).doing;
    expect([both.get(1)!.umbrella, both.get(2)!.seat]).toEqual(['shared', { x: expect.closeTo(x + 1.9), y: expect.closeTo(y - 0.05) }]);
    // Next to somebody who has one already
    for (const [aside, up] of [[3, 0], [-2, -3], [-6, -3]] as const) expect(life([[x, y, 4], [x + aside, y + up, 1]]).doing.get(1)!.umbrella).toBe('shared');
    // At its side, on the same floor as its foot, with no floor between them but a shoulder's width
    expect(front().x - (footprint.x + footprint.w)).toBeLessThan(3);
    expect(front().y).toBeGreaterThan(footprint.y);
    for (const still of [0, 0.25]) expect(life([[x, y, still]]).doing.size).toBe(0);
    for (const [away, down] of [[-6, 0], [6, 0], [0, -4], [-8, 4], [9, 4]] as const) expect(life([[x + away, y + down, 5]]).doing.size, `${away} ${down}`).toBe(0);
  });
  it('a slice is for whoever the room says has one', () => {
    expect(life([[70, 57.6, 1]], { eating: [1] }).doing.get(1)!.slice).toBe(true);
    expect(said(life([[70, 57.6, 2.5]], { eating: [1] }))).toEqual([LOBBY_FUN.pizza.cold]);
    expect(said(life([[70, 57.6, 1]], { slices: 0 }))).toEqual([LOBBY_FUN.pizza.gone]);
    expect(life([[70, 57.6, 1]], { slices: 0 }).doing.get(1)!.slice).toBe(false);
    // One of several says it
    expect(said(life([[70, 57.6, 1.2], [68, 57, 1]], { slices: 0 }))).toHaveLength(1);
  });
  it('plants rustle, and complain after three seconds', () => {
    expect(life([[86.9, 33.6, 1]]).plants).toEqual({ window: 1, door: null });
    expect(said(life([[61, 87, 3.5]]))).toEqual([LOBBY_FUN.plant.dry]);
  });
});

describe('the room as a whole', () => {
  const everywhere: Spot[] = Object.values(LOBBY_OBJECTS).flatMap((o) => ('zone' in o ? [[o.zone.x + o.zone.w / 2, o.zone.y + o.zone.h / 2, 0] as const] : []));

  it('lets everybody walk through anything', () => {
    const { doing, board, vending, bell, creaks, emblem, plants, fish } = life(everywhere, { slices: 0, bell: 2e6 });
    expect([...doing]).toEqual([]);
    expect({ board, creaks, plants, emblem }).toEqual({ board: null, creaks: [], plants: { window: null, door: null }, emblem: { count: 0, party: null, everyone: false } });
    expect(vending).toEqual({ cans: [], stuck: null, spill: null });
    expect(bell.rung).toBe(Infinity);
    expect([fish.fed, fish.says]).toEqual([null, null]);
  });

  it('says everything once a stay, and has long been quiet for whoever just stands there', () => {
    for (const still of [15, 100, Infinity]) for (const spot of everywhere) expect(said(life([[spot[0], spot[1], still]], { slices: 0, bell: 2e6 })), String(spot)).toEqual([]);
  });

  it('is the same on two screens, which know their own player better than a tenth, and everybody in another order', () => {
    const at = everywhere.flatMap(([x, y], i): Spot[] => [[x + 0.04, y - 0.03, (i * 1.7) % 9], [x - 0.6, y + 0.02, (i * 2.3) % 5]]);
    const all = at.map(guest);
    const rounded = (g: Guest): Guest => ({ ...g, at: { x: Math.round(g.at.x * 10) / 10, y: Math.round(g.at.y * 10) / 10 } });
    const screen = (own: number): LobbyLife => lobbyLife(all.map((g) => (g.id === own ? g : rounded(g))).sort((a, b) => ((a.id * 7 + own) % 11) - ((b.id * 7 + own) % 11)), { fun: { ...FUN, eating: [3], bell: 1.01e6 }, present: 40, now: 1e6 });
    for (const own of [2, 9, 20]) {
      expect({ ...screen(own), doing: [...screen(own).doing].sort((a, b) => a[0] - b[0]) }).toEqual({ ...screen(1), doing: [...screen(1).doing].sort((a, b) => a[0] - b[0]) });
    }
  });
});

describe('saying the same together', () => {
  it('takes half of the room, at least two, within two seconds, and is large once', () => {
    const c = new Chorus<'ok' | 'laugh'>();
    expect(c.hear('ok', 1, 0, 6)).toBe(false);
    expect(c.hear('ok', 1, 900, 6)).toBe(false);
    expect(c.hear('laugh', 2, 1000, 6)).toBe(false);
    expect(c.hear('ok', 2, 1100, 6)).toBe(false);
    expect(c.hear('ok', 3, 1900, 6)).toBe(true);
    expect(c.hear('ok', 4, 2000, 6)).toBe(false);
    expect(c.hear('ok', 5, 9000, 2)).toBe(false);
    expect(c.hear('ok', 4, 11_500, 2)).toBe(false);
    expect(c.hear('ok', 5, 12_000, 2)).toBe(true);
    expect(new Chorus<'ok'>().hear('ok', 1, 0, 1)).toBe(false);
  });
});

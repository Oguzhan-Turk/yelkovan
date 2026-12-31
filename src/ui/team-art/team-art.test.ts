import { doorSize } from '../../team/building';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFIG } from '../../engine';
import { basementMarks, lightsBack } from './basement';
import { QUEUE_SLOTS, choiceBoxes } from './floor';
import { LOBBY_FUN } from '../../content/lobby-fun';
import { LOBBY_OBJECTS, frontOf } from '../../team/lobby-objects';
import { SAYS_S, drawLintel, type LiftLook } from './lift-art';
import { INTERCOM, LOBBY_FLOOR, drawLobby, lobbyDoorAt, lobbyDoors, type LobbyState } from './lobby';
import { dropLayers } from './layer';
import { LobbyMotion } from './lobby-fun-art';
import { lobbyLife, type LobbyLife } from './lobby-life';
import { accessoryOf, drawBodies, hash, spreadTags, type Prop, type TeamPerson } from './people';
import { BODY, LIGHTHOUSE_X, PRINT, RAIL_CAT, layoutRoof, overlap, type Box, type RoofLayout, type RoofSpot } from './roof-layout';
import { drawRooftop, lighthouseLight } from './rooftop';
import { layoutSheet, renderGazette, wrapText, type Sheet, type SheetItem } from './gazette';
import { buildGazette } from '../../team/gazette';
import { FLOOR_COLORS, STATUS_LOOK, floorHealth, floorStatus, type FloorStatus } from './status';
import { cleanText, fitText } from './text';
import { TOOLS } from '../../team/things';
import { LOSS_S, drawLoss } from './loss-art';
import { drawCause } from './hints-art';
import { drawToolLoop } from './tool-loops';

/** Every letter is one wide. */
const letters = (text: string): number => [...text].length;

/** Ways of blending asked for, on any canvas: some are kept from one picture to the next. */
const blended: unknown[] = [];

/** A canvas that notes what is written and at which opacity, and hands out others like it. */
function easel() {
  blended.length = 0;
  const written: [text: string, alpha: number][] = [];
  const pad = (): CanvasRenderingContext2D => {
    const saved: unknown[] = [];
    const own: Record<string, unknown> = { globalAlpha: 1 };
    Object.assign(own, {
      save: () => void saved.push(own.globalAlpha), restore: () => void (own.globalAlpha = saved.pop() ?? 1),
      getTransform: () => ({ a: 8, b: 0, c: 0, d: 8, e: 0, f: 0 }), measureText: (text: string) => ({ width: letters(text) }),
      fillText: (text: string) => void written.push([text, own.globalAlpha as number]),
      createLinearGradient: () => ({ addColorStop: () => {} }), createRadialGradient: () => ({ addColorStop: () => {} }),
    });
    return new Proxy(own, {
      get: (target, name: string) => target[name] ?? (() => {}),
      set: (target, name: string, value) => {
        target[name] = value;
        if (name === 'globalCompositeOperation') blended.push(value);
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
  };
  vi.stubGlobal('document', { createElement: () => { const ctx = pad(); return { getContext: () => ctx }; } });
  return { ctx: pad(), written };
}

describe('who hides whom', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Draws and tells the order on the room's own canvas, then whether an outline followed. */
  function order(people: readonly (readonly [name: string, y: number, own?: boolean])[], furniture: readonly (readonly [name: string, y: number, x?: number])[]) {
    const { ctx } = easel();
    const seen: string[] = [];
    const original = ctx.translate;
    Object.assign(ctx, {
      translate: (x: number, y: number) => {
        const person = people.find((p) => x === 50 && p[1] === y);
        if (person && seen.at(-1) !== person[0]) seen.push(person[0]);
        original?.call(ctx, x, y);
      },
    });
    const props = furniture.map(([name, y, x = 40]): Prop => ({
      y, covers: { x, y: y - 14, w: 20, h: 14 }, draw: (target) => void (target === ctx && seen.push(name)),
    }));
    drawBodies(ctx, people.map(([name, y, own = false]) => ({ id: name, name, hoodie: '#5b8cff', at: { x: 50, y }, own })), props, 0, 1, true);
    // The outline is cut to the shape of what hides it.
    return { seen, outlined: blended.includes('destination-in') };
  }

  it('the own figure is over everybody next to it, but never over furniture it stands behind', () => {
    expect(order([['near', 60], ['me', 55, true], ['far', 35]], [['sofa', 70]]).seen).toEqual(['far', 'near', 'me', 'sofa']);
    expect(order([['near', 80], ['me', 65, true]], [['sofa', 72], ['desk', 50]]).seen).toEqual(['desk', 'me', 'sofa', 'near']);
    expect(order([['me', 73, true]], [['sofa', 72]]).seen).toEqual(['sofa', 'me']);
    // A piece far to the side does not count
    expect(order([['near', 80], ['me', 65, true]], [['sofa', 72, 80]]).seen).toEqual(['sofa', 'near', 'me']);
  });

  it('shows the own figure through what hides it, and only then', () => {
    expect(order([['me', 65, true]], [['sofa', 72]]).outlined).toBe(true);
    expect(order([['me', 65, true]], [['sofa', 72, 80]]).outlined).toBe(false);
    expect(order([['me', 73, true]], [['sofa', 72]]).outlined).toBe(false);
    expect(order([['other', 65]], [['sofa', 72]]).outlined).toBe(false);
  });
});

describe('using the furniture of the lobby', () => {
  type Standing = { readonly id: number; readonly at: { readonly x: number; readonly y: number }; readonly still: number };
  const lifeOf = (people: readonly Standing[]): LobbyLife => lobbyLife(people.map((p) => ({ name: 'x', ...p })), { fun: null, present: people.length, now: 0 });
  const pastimes = (people: readonly Standing[]) => lifeOf(people).doing;
  const doing = (x: number, y: number, still = 2) => pastimes([{ id: 3, at: { x, y }, still }]).get(3);

  it('seats whoever stops in front of a sofa, and nobody who walks past', () => {
    expect(doing(80, 52)).toMatchObject({ sitting: 'front', look: { x: 0, y: 1 } });
    expect(doing(80, 63)).toMatchObject({ sitting: 'back', look: { x: 0, y: -1 } });
    expect(doing(80, 63, 0)).toBeUndefined();
    expect(doing(80, 63, 1e9)).toMatchObject({ sitting: 'back' });
    for (const [x, y] of [[50, 64], [80, 74.6], [60, 52], [80, 34]] as const) expect(doing(x, y)).toBeUndefined();
  });

  it('puts any number side by side on the same seats, whatever order the screen knows them in', () => {
    for (const y of [52, 63]) {
      for (let n = 1; n <= 20; n++) {
        const people = Array.from({ length: n }, (_, i) => ({ id: i + 1, at: { x: 72 + ((i * 7) % 19), y }, still: 5 }));
        const seats = pastimes(people);
        const again = pastimes([...people].reverse());
        const xs = people.map(({ id }) => seats.get(id)!.seat!.x).sort((a, b) => a - b);
        for (const { id } of people) expect(again.get(id)).toEqual(seats.get(id));
        expect(xs[0]).toBeGreaterThanOrEqual(73.1);
        expect(xs.at(-1)).toBeLessThanOrEqual(89);
        xs.slice(1).forEach((x, i) => expect(x - xs[i]!).toBeGreaterThan(n <= 3 ? 5 : 0.6));
      }
    }
  });

  it('has a seat for each of fourteen', () => {
    const rows = [[51, 6, 73], [62, 6, 73], [86.6, 4, 41]] as const;
    const crowd = rows.flatMap(([y, n, from]) => Array.from({ length: n }, (_, i): { x: number; y: number } => ({ x: from + i * 3, y }))).concat([{ x: 36.4, y: 81 }, { x: 60.6, y: 81 }]);
    const seats = pastimes(crowd.map((at, i) => ({ id: i + 1, at, still: 3 })));
    expect(crowd.length).toBeGreaterThanOrEqual(14);
    crowd.forEach((_, i) => expect(seats.get(i + 1)?.sitting, String(i)).toBeDefined());
    // A pouf is for one
    expect([...pastimes([1, 2].map((id) => ({ id, at: { x: 36.4, y: 81 }, still: id }))).values()].filter((d) => d.sitting)).toHaveLength(1);
  });

  it('seats two people the same on both of their screens, though each knows only itself exactly', () => {
    const [a, b] = [{ id: 3, x: 80.04 }, { id: 5, x: 80.02 }];
    const tenth = (x: number): number => Math.round(x * 10) / 10;
    const seen = (by: number) => pastimes([a, b].map(({ id, x }) => ({ id, at: { x: id === by ? x : tenth(x), y: 54.6 }, still: 3 })));
    for (const id of [3, 5]) expect(seen(3).get(id)).toEqual(seen(5).get(id));
    // On the very edge of the place in front of the sofa as well
    const edge = (y: number) => pastimes([{ id: 1, at: { x: 80, y }, still: 3 }]).size;
    expect(edge(54.64)).toBe(edge(54.6));
  });

  it('hands out one can per stop, the same on every screen', () => {
    expect(doing(11, 84.6, 0)).toBeUndefined();
    const before = doing(11, 84.6, 1)!;
    const after = doing(11, 84.6, 3)!;
    expect(before.snack).toBeUndefined();
    expect(lifeOf([{ id: 3, at: { x: 11, y: 84.6 }, still: 1 }]).vending.cans).toEqual([{ age: 1, color: after.snack }]);
    expect(doing(11, 84.6, 30)).toBeUndefined();
    // Whoever was there before we came
    expect(doing(11, 84.6, Infinity)).toBeUndefined();
  });

  it('rings once per stop at the bell', () => {
    expect(lifeOf([{ id: 3, at: { x: 25, y: 65 }, still: 1 }]).bell).toMatchObject({ rung: 1, gone: false });
    expect(doing(25, 65, 10)).toBeUndefined();
    expect(lifeOf([{ id: 3, at: { x: 25, y: 70 }, still: 1 }]).bell.rung).toBe(Infinity);
  });

  it('leads from a tap on a thing to the place where it can be used', () => {
    for (const [tap, still, key] of [[{ x: 80, y: 45 }, 1, 'sitting'], [{ x: 80, y: 68 }, 1, 'sitting'], [{ x: 6, y: 70 }, 2, 'snack'], [{ x: 21, y: 50 }, 1, 'look'], [{ x: 48, y: 92 }, 1, 'sitting'], [{ x: 41, y: 80 }, 1, 'sitting'], [{ x: 56, y: 80 }, 1, 'sitting'], [{ x: 79, y: 54 }, 1, 'slice'], [{ x: 26, y: 88 }, 1, 'umbrella']] as const) {
      const { x, y } = frontOf(tap);
      expect(doing(x, y, still), JSON.stringify(tap)).toHaveProperty(key);
    }
    expect(frontOf({ x: 50, y: 60 })).toEqual({ x: 50, y: 60 });
  });

  it('says over the lifts how many games the flag still takes, for as long as it was asked', () => {
    const told = (games: number, asked: number): string[] => {
      const { ctx, written } = easel();
      const look: LiftLook = { game: 'night', nights: 3, left: null, ready: 1, mine: true, follows: false, rests: false, chooses: true, heads: [], least: 2, short: Infinity, handed: null, holder: null, studio: null, roof: { games, due: false, asked, flag: null } };
      drawLintel(ctx, look, 1, false);
      return written.map(([text]) => text);
    };
    expect(told(1, 0.3)).toContain('2 oyun kaldı');
    expect(told(2, 0.3)).toContain('1 oyun kaldı');
    // Enough has been played, but there was a vote on this evening already
    expect(told(3, 0.3)).toContain('Yarın akşam');
    expect(told(1, SAYS_S)).toContain('3 gece');
    vi.unstubAllGlobals();
  });

  it('never writes anything unseen, whatever goes on in there', () => {
    const spots = [[25, 65], [24, 65], [11, 84.6], [12, 84.8], [80, 52], [82, 52], [85, 52], [49, 65], [47, 63], [52, 66], [84, 80], [80, 80], [78, 80], [10, 33.4], [31.4, 87.4], [70, 57.6], [86.9, 33.6], [61, 87.4], [68, 57.2]] as const;
    for (const calm of [false, true]) {
      dropLayers();
      const { ctx, written } = easel();
      const motion = new LobbyMotion();
      for (let age = 0; age < 13; age += 0.05) {
        const guests = spots.map(([x, y], i) => ({ id: i + 1, name: `Kişi ${i}`, at: { x, y }, still: Math.max(0, age - (i % 4) * 0.3) }));
        const life = lobbyLife(guests, { fun: { pager: { by: 1, since: 0, from: 2 }, slices: 0, eating: age < 5 ? [16] : [], bell: age > 6 ? 66_000 : 0 }, present: 3, now: age * 1000 });
        motion.follow(0.05, life, guests, calm);
        const people = guests.map((g): TeamPerson => {
          const { sitting, snack, slice, says } = life.doing.get(g.id) ?? {};
          return { id: g.name, name: g.name, hoodie: '#5b8cff', at: g.at, own: g.id === 1, ...(sitting && { sitting }), snack, ...(slice && { slice }), says, ...(g.id === 1 && { pager: { time: age, late: age > 5 } }) };
        });
        const state: LobbyState = { name: 'Han', elevators: [], owls: [], calm, people, life, motion, now: age * 1000, phone: age > 3, chorus: { kind: 'laugh', age }, umbrellas: [{ at: { x: 31.4, y: 87.4 }, wide: true, age }] };
        drawLobby(ctx, state, age);
      }
      const texts = written.map(([text]) => text);
      const said = [LOBBY_FUN.fish.crowd, LOBBY_FUN.bell.gone, LOBBY_FUN.sofa.creak, LOBBY_FUN.floor.everyone, LOBBY_FUN.umbrella.inside, LOBBY_FUN.pizza.cold, LOBBY_FUN.pizza.gone, LOBBY_FUN.plant.dry, LOBBY_FUN.vending.stuck, 'almayın'];
      for (const text of ['çın!', 'Yazıyordu ama.', 'Kişi 3', ...said]) expect(texts.some((t) => t === text), text).toBe(true);
      expect(Math.min(...written.map(([, alpha]) => alpha))).toBeGreaterThan(0.99);
    }
    vi.unstubAllGlobals();
  });
});

describe('in a browser without a segmenter', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  it('the file still loads, and shortens names letter by letter', async () => {
    vi.resetModules();
    vi.stubGlobal('Intl', Object.create(Intl, { Segmenter: { value: undefined } }));
    const old = await import('./text');
    expect(old.fitText(letters, 'Kahve Sırası Bekçisi', 9)).toBe('Kahve Sı…');
    expect(old.fitText(letters, 'Ece', 9)).toBe('Ece');
  });
});

describe('the gazette', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** About as wide as the real thing, and a W wider than an i. */
  const measure = (text: string, font: string): number => {
    const size = Number(/([\d.]+)px/.exec(font)![1]);
    return [...text].reduce((sum, c) => sum + (c === 'W' ? 1.05 : /[ilı'.,: ]/.test(c) ? 0.3 : 0.58), 0) * size * (font.includes('700') ? 1.08 : 1);
  };
  const round = (players: number, floors: number, cats: number, name: (i: number) => string, much: number, building = 'Kısmet İş Hanı') => ({
    t: 'end' as const, building, round: 3, full: false, asleep: false, bonus: 0,
    floors: Array.from({ length: floors }, (_, i) => ({ rank: i + 1, nights: 3, slept: 0, score: 1, meter: 99_000, alive: i === 0 })),
    people: [
      ...Array.from({ length: players }, (_, i) => ({
        id: i + 1, name: name(i), look: 'blue' as const, home: i % floors, title: 'coffee' as const,
        numbers: { solved: much * i, wrong: (much * i * 7) % 11, asGuest: 0, rides: (much * i * 3) % 7, coffees: (much * i * 5) % 13, chains: 1, basement: 0, lastMoment: 0, emotes: 0, walked: 10, paws: 0, caught: 0, detective: 0, slandered: 0, loots: 0, grabs: 0, shamed: 0, brought: 0, bumps: 0 },
      })),
      ...Array.from({ length: cats }, (_, i) => ({ id: 50 + i, name: name(i), look: 'blue' as const, home: null, title: 'owl' as const })),
    ],
  });
  const boxOf = (item: SheetItem): Box => {
    if (item.is === 'gear') return { x: item.x - item.r, y: item.y - item.r, w: item.r * 2, h: item.r * 2 };
    if (item.is !== 'text') return item.at;
    const { x, y, w, align, style, upright } = item;
    const h = style.size * 0.9;
    if (upright) return { x: x - h / 2, y: y - w, w: h, h: w };
    return { x: align === 'left' ? x : align === 'right' ? x - w : x - w / 2, y: y - h / 2, w, h };
  };

  it('puts everything inside the page and nothing on top of a text, for any crowd and any name', () => {
    const names = [(i: number) => `Oyuncu ${i}`, () => 'WWWWWWWWWWWW', () => 'i'];
    for (const [players, floors] of [[1, 1], [2, 1], [5, 2], [12, 3], [13, 3], [20, 4]] as const) for (const cats of [0, 1, 10]) for (const name of names) for (const much of [0, 1]) {
      const page = buildGazette(round(players, floors, cats, name, much, name === names[1] ? 'W'.repeat(24) : undefined))!;
      const sheet: Sheet = layoutSheet(page, '29 Aralık 2026', measure);
      expect(sheet.height).toBeGreaterThan(1000);
      expect(sheet.height).toBeLessThan(2300);
      const written = sheet.items.filter((item) => item.is === 'text');
      const texts = written.map(boxOf);
      const outside = sheet.items.filter((item) => {
        const b = boxOf(item);
        return b.x < 50 || b.x + b.w > 1150 || b.y < 30 || b.y + b.h > sheet.height - 20;
      });
      expect(outside).toEqual([]);
      const covered = texts.flatMap((a, i) => texts.flatMap((b, k) => (k > i && overlap(a, b) ? [`${written[i]!.text} and ${written[k]!.text}`] : [])));
      expect(covered).toEqual([]);
      // Everybody is in the table
      if (name === names[0]) for (let i = 0; i < players; i++) expect(written.some((t) => t.text === `Oyuncu ${i}`)).toBe(true);
    }
  });

  it('names the number of the issue behind any building, shortened if it has to be', () => {
    for (const [building, shown] of [['Han', 'Han · Sayı 3'], ['Kısmet İş Hanı', 'Kısmet İş Hanı · Sayı 3'], ['W'.repeat(24), /^W{8,}… · Sayı 3$/]] as const) {
      const { items } = layoutSheet(buildGazette(round(4, 1, 0, (i) => `Oyuncu ${i}`, 1, building))!, '29 Aralık 2026', measure);
      const issue = items.find((item) => item.is === 'text' && item.text.endsWith('Sayı 3')) as { text: string; w: number };
      if (typeof shown === 'string') expect(issue.text).toBe(shown);
      else expect(issue.text).toMatch(shown);
      expect(issue.w).toBeLessThanOrEqual(390);
    }
  });

  it('breaks lines between words and shortens only what cannot fit', () => {
    expect(wrapText(letters, 'Naz kahve makinesiyle nişanlandı', 14, 3)).toEqual(['Naz kahve', 'makinesiyle', 'nişanlandı']);
    expect(wrapText(letters, 'Naz kahve makinesiyle nişanlandı', 14, 2)).toEqual(['Naz kahve', 'makinesiyle n…']);
    expect(wrapText(letters, 'Afyonkarahisar', 5, 2)).toEqual(['Afyo…']);
  });

  it('writes in full ink only: WebKit would never show again what was once drawn without any', () => {
    const { ctx, written } = easel();
    const measured = Object.assign(ctx, { measureText: (text: string) => ({ width: measure(text, ctx.font) }) });
    const page = buildGazette(round(4, 1, 1, (i) => `Oyuncu ${i}`, 1))!;
    renderGazette({ getContext: () => measured } as unknown as HTMLCanvasElement, page, { people: [], waving: [], owls: [], building: 'Han', date: '29 Aralık', result: 'x' });
    const all = written.map(([text]) => text);
    for (const text of ['Nöbet Postası', '29 Aralık', page.stories[0]!.award, 'Oyuncu 3', 'Çözülen']) expect(all).toContain(text);
    expect(Math.min(...written.map(([, alpha]) => alpha))).toBe(1);
  });
});

it('the team photo measures names without drawing them: WebKit would never show them again', () => {
  const drawn: [string, number][] = [];
  const target: Record<string, unknown> = { globalAlpha: 1 };
  const saved: unknown[] = [];
  Object.assign(target, { save: () => void saved.push(target.globalAlpha), restore: () => void (target.globalAlpha = saved.pop() ?? 1) });
  const ctx: CanvasRenderingContext2D = new Proxy(target, {
    get: (own, name: string) => own[name] ?? (name === 'measureText' ? (text: string) => ({ width: letters(text) })
      : name === 'getTransform' ? () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
        : name === 'fillText' ? (text: string) => void drawn.push([text, own.globalAlpha as number]) : () => ctx),
    set: (own, name: string, value) => {
      own[name] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  const person = { id: 'Ece', name: 'Ece', title: 'Demli', hoodie: '#5b8cff', home: '#6fb7ff' };
  drawRooftop(ctx, { people: [person], waving: [{ ...person, id: 'Can', name: 'Can' }], owls: [], building: 'Han', date: '1', result: 'Tam Bina', calm: true }, 1);
  vi.unstubAllGlobals();
  for (const text of ['Ece', 'Can', 'Demli']) {
    const alphas = drawn.filter(([t]) => t === text).map(([, alpha]) => alpha);
    expect(alphas.length, text).toBeGreaterThan(0);
    expect(Math.min(...alphas), text).toBeGreaterThan(0.5);
  }
});

describe('names and titles from other players', () => {
  it('leaves a text alone that fits', () => {
    expect(fitText(letters, 'Zeynep Naz', 10)).toBe('Zeynep Naz');
  });

  it('shortens to the measured width, ellipsis included', () => {
    expect(fitText(letters, 'Kahve Sırası Bekçisi', 9)).toBe('Kahve Sı…');
    for (let max = 1; max < 24; max++) expect(letters(fitText(letters, 'Kahve Sırası Bekçisi', max))).toBeLessThanOrEqual(max);
  });

  it('does not leave a space in front of the ellipsis', () => {
    expect(fitText(letters, 'Kahve Sırası', 7)).toBe('Kahve…');
  });

  it('never cuts a letter in half', () => {
    expect(fitText(letters, '👩‍🚀👩‍🚀👩‍🚀👩‍🚀', 7)).toBe('👩‍🚀👩‍🚀…');
  });

  it('gives up when not even the ellipsis fits', () => {
    expect(fitText(letters, 'Ece', 0.5)).toBe('');
  });

  it('removes line breaks, direction marks and stacked accents', () => {
    expect(cleanText('  Ece\n\tNur ')).toBe('Ece Nur');
    expect(cleanText('\u202eecE\u2066')).toBe('ecE');
    expect(cleanText(`a${'\u0301'.repeat(40)}`).length).toBeLessThanOrEqual(3);
    expect(cleanText('Çağrı Işık')).toBe('Çağrı Işık');
  });
});

describe('light of a floor', () => {
  const { max, floor } = CONFIG.meter;
  const at = (share: number): FloorStatus => floorStatus(floor + (max - floor) * share);

  it('goes from steady to flickering to red to dark', () => {
    expect([at(1), at(0.6), at(0.5), at(0.3), at(0.2), at(0)]).toEqual(['healthy', 'healthy', 'troubled', 'troubled', 'critical', 'critical']);
    expect(floorStatus(floor - 1)).toBe('fallen');
    expect(floorStatus(max, true)).toBe('fallen');
  });

  it('measures health between the line and a full meter', () => {
    expect(floorHealth(max)).toBe(1);
    expect(floorHealth(floor)).toBe(0);
    expect(floorHealth(0)).toBe(0);
  });

  it('gives every status its own colours', () => {
    expect(new Set(Object.values(STATUS_LOOK).map((l) => l.ink)).size).toBe(4);
    expect(new Set(Object.values(STATUS_LOOK).map((l) => l.top.join())).size).toBe(4);
  });

  it('has a colour for each of the four floors', () => {
    expect(new Set(FLOOR_COLORS).size).toBe(4);
  });
});

const face = ({ x, y }: RoofSpot, scale: number): Box => ({ x: x - 4.8 * scale, y: y - 17.4 * scale, w: 9.6 * scale, h: (17.4 - BODY.chin) * scale });
const inside = (a: Box): boolean => a.x >= PRINT.x && a.y >= PRINT.y && a.x + a.w <= PRINT.x + PRINT.w && a.y + a.h <= PRINT.y + PRINT.h;

/** Everything that must hold for a photo, whoever is in it. */
function checkPhoto({ spots, windows, scale, far, near, rail, horizon }: RoofLayout): void {
  for (const [i, a] of spots.entries()) {
    expect(inside(a.label)).toBe(true);
    expect(a.y).toBeLessThan(near);
    expect(a.y).toBeGreaterThan(far);
    expect(a.x - BODY.half * scale).toBeGreaterThan(PRINT.x);
    expect(a.x + BODY.half * scale).toBeLessThan(PRINT.x + PRINT.w);
    for (const b of spots.slice(i + 1)) {
      expect(overlap(a.label, b.label)).toBe(false);
      expect(overlap(a.label, face(b, scale))).toBe(false);
      expect(overlap(b.label, face(a, scale))).toBe(false);
      expect(overlap(face(a, scale), face(b, scale))).toBe(false);
      if (a.row === b.row) expect(Math.abs(a.x - b.x)).toBeGreaterThan(BODY.half * 2 * scale);
    }
  }
  const glass = windows.flatMap((w) => [w.pane, w.label]);
  glass.forEach((a, i) => {
    expect(inside(a)).toBe(true);
    expect(a.y).toBeGreaterThan(near);
    for (const b of glass.slice(i + 1)) expect(overlap(a, b)).toBe(false);
  });
  for (const x of rail) for (const { label } of spots) {
    expect(overlap({ x: x - RAIL_CAT.half, y: far - RAIL_CAT.up, w: RAIL_CAT.half * 2, h: RAIL_CAT.up - RAIL_CAT.down }, label)).toBe(false);
  }
  // The light far out is above the railing and in front of nobody
  expect(horizon).toBeLessThan(far - 57);
  const light: Box = { x: LIGHTHOUSE_X - 6, y: horizon - 26, w: 12, h: 18 };
  for (const spot of spots) {
    expect(overlap(light, spot.label)).toBe(false);
    expect(overlap(light, face(spot, scale))).toBe(false);
  }
}

describe('group photo', () => {
  const some = (count: number): boolean[] => Array.from({ length: count }, (_, i) => i % 3 === 0);

  for (let count = 2; count <= 20; count++) {
    it(`finds room for ${count} people, whatever they wear`, () => {
      for (const hats of [some(count), Array<boolean>(count).fill(true), Array<boolean>(count).fill(false)]) {
        const layout = layoutRoof(hats, 0);
        expect(layout.spots).toHaveLength(count);
        checkPhoto(layout);
      }
    });
  }

  it('leaves room for the windows of fallen floors in every split of twenty', () => {
    for (let count = 0; count <= 20; count++) {
      for (let waving = 1; waving <= 20 - count; waving++) checkPhoto(layoutRoof(some(count), waving));
    }
  });

  it('has large windows for our own floor when it is among the fallen, in every split', () => {
    for (let count = 0; count <= 15; count++) for (let ours = 1; ours <= 5; ours++) for (let more = 0; more <= Math.min(10, 20 - count - ours); more++) {
      const layout = layoutRoof(some(count), ours + more, ours);
      expect(layout.windows).toHaveLength(ours + more);
      checkPhoto(layout);
      // In the photo of somebody who waves nobody is larger than they are
      const own = Math.min(layout.windows[0]!.pane.h / 17.8, layout.windows[0]!.pane.w / 13);
      expect(own).toBeGreaterThan(count > 0 ? layout.scale : 4.4);
    }
  });

  it('has a place on the railing for at least two cats', () => {
    for (let count = 0; count <= 20; count++) expect(layoutRoof(some(count), 0).rail.length).toBeGreaterThanOrEqual(2);
  });

  it('blinks slowly on the horizon', () => {
    const lit = Array.from({ length: 600 }, (_, i) => lighthouseLight(i / 100)).filter((v) => v > 0).length / 600;
    expect(lit).toBeGreaterThan(0.15);
    expect(lit).toBeLessThan(0.35);
    expect(lighthouseLight(7.35)).toBeCloseTo(1);
  });
});

describe('name tags in a crowd', () => {
  const tag = (x: number, y: number) => ({ x, y, w: 14, h: 4 });

  it('moves the one behind up and leaves the nearer one alone', () => {
    const [front, back] = spreadTags([tag(0, 50), tag(3, 48)]);
    expect(front).toEqual(tag(0, 50));
    expect(back!.y).toBeCloseTo(46);
  });

  it('separates a whole pile', () => {
    const placed = spreadTags(Array.from({ length: 20 }, (_, i) => tag((i * 3) % 7, 60 - i * 0.6)));
    placed.forEach((a, i) => {
      for (const b of placed.slice(i + 1)) expect(Math.min(a.y, b.y) + 4 - Math.max(a.y, b.y)).toBeLessThan(0.01);
    });
  });

  it('does not touch tags that have room', () => {
    const tags = [tag(0, 50), tag(20, 50), tag(0, 40)];
    expect(spreadTags(tags)).toEqual(tags);
  });
});

describe('places to stand and to tap', () => {
  it('gives everybody the same accessory every time, and not all the same one', () => {
    const ids = Array.from({ length: 40 }, (_, i) => `p${i}`);
    expect(ids.map(accessoryOf)).toEqual(ids.map(accessoryOf));
    expect(new Set(ids.map(accessoryOf)).size).toBeGreaterThan(6);
    expect(hash('Şule')).toBeGreaterThanOrEqual(0);
  });

  it('keeps doors, marks and buttons inside the room and apart', () => {
    for (let n = 1; n <= 5; n++) {
      const boxes = choiceBoxes(n);
      expect(boxes[0]!.x).toBeGreaterThan(2);
      expect(boxes.at(-1)!.x + boxes.at(-1)!.w).toBeLessThan(98);
      boxes.slice(1).forEach((b, i) => expect(b.x).toBeGreaterThan(boxes[i]!.x + boxes[i]!.w));
    }
    for (let n = 1; n <= 4; n++) {
      for (const [points, room] of [[lobbyDoors(n), doorSize(n).w + 2.99], [basementMarks(n), 17.6]] as const) {
        points.forEach((p, i) => {
          expect(p.x - room / 2).toBeGreaterThan(0);
          expect(p.x + room / 2).toBeLessThan(100);
          if (i > 0) expect(p.x - points[i - 1]!.x).toBeGreaterThanOrEqual(room);
        });
      }
    }
    expect(LOBBY_FLOOR.y).toBeGreaterThan(lobbyDoors(1)[0]!.y);
  });

  it('knows which door is meant, and leaves the support line on the wall free of all four', () => {
    for (let n = 1; n <= 4; n++) {
      const doors = lobbyDoors(n);
      doors.forEach(({ x }, i) => [-5, 0, 5].forEach((aside) => expect(lobbyDoorAt(n, x + aside), `${n} ${i} ${aside}`).toBe(i)));
      const { tap } = LOBBY_OBJECTS.intercom;
      expect(doors.at(-1)!.x + 4.8).toBeLessThan(tap.x);
      expect(INTERCOM.x - 2.1).toBeGreaterThan(doors.at(-1)!.x + 5.8);
      expect(INTERCOM.x + 2.1).toBeLessThan(LOBBY_OBJECTS.photos.tap.x);
    }
    expect(lobbyDoorAt(1, 20)).toBe(-1);
  });

  it('starts the queue at the machine and keeps its places apart', () => {
    expect(QUEUE_SLOTS[0]).toEqual({ x: 50, y: 84 });
    QUEUE_SLOTS.forEach((a, i) => {
      for (const b of QUEUE_SLOTS.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(9.9);
    });
  });

  it('brings the light back for good', () => {
    expect(lightsBack(0)).toBeLessThan(1);
    expect(lightsBack(0.3)).toBeLessThan(lightsBack(0.1));
    expect(lightsBack(1.6)).toBe(1);
  });
});

describe('what is shown without a word', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('every tool plays its little scene from beginning to end, and writes nothing', () => {
    const { ctx, written } = easel();
    for (const tool of TOOLS) for (let t = 0; t <= 1; t += 0.04) for (const calm of [false, true]) drawToolLoop(ctx, tool, { x: 50, y: 40 }, 0.8, t, { alive: 1, time: t * 3, calm });
    expect(written).toEqual([]);
    expect(ctx.globalAlpha).toBe(1);
  });

  it('a loss says how much, and of another floor which one, for as long as it hangs there', () => {
    const { ctx, written } = easel();
    drawLoss(ctx, { text: '−1.416', causes: ['rude'], at: { x: 97, y: 40 }, age: 0.6, nth: 0 }, 7, false);
    drawLoss(ctx, { text: '−0.050', causes: ['guest'], floor: 2, at: { x: 50, y: 15 }, age: 0.6, nth: 1 }, 7, false);
    expect(written.map(([text]) => text)).toEqual(['−1.416', '3', '−0.050']);
    written.length = 0;
    drawLoss(ctx, { text: '−1.416', causes: ['rude'], at: { x: 97, y: 40 }, age: LOSS_S + 0.1, nth: 0 }, 7, false);
    expect(written).toEqual([]);
  });

  it('what is too little for a number still says what it was', () => {
    const { ctx, written } = easel();
    drawLoss(ctx, { text: null, causes: ['prank'], at: { x: 50, y: 40 }, age: 0.6, nth: 0 }, 7, false);
    expect(written).toEqual([]);
    for (const cause of ['missed', 'wrong', 'prank', 'theft', 'caught', 'rude', 'guest', 'blackout'] as const) drawCause(ctx, cause, { x: 0, y: 0 }, 2);
  });

  it('the intercom has its name on it', () => {
    const { ctx, written } = easel();
    drawLobby(ctx, { name: 'Han', elevators: [], owls: [], calm: true, people: [], intercom: { calling: 1, bell: 0.3, isHeld: false, rung: Infinity, unit: 7 } } as unknown as LobbyState, 1);
    expect(written.map(([text]) => text).join(' ')).toContain('DESTEK HATTI');
  });
});

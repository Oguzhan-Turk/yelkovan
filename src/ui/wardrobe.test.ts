import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BADGES } from '../meta/badges';
import { NEW_PROFILE, type Profile } from '../meta/profile';
import { MIRROR, SLOTS, WARDROBE, putOn, type Outfit } from '../meta/wardrobe';
import { newBadgeRow } from './badge-case';
import { drawShareCard } from './share-card';
import { dress } from './looks';
import { SCENE_ART } from './scene';
import type { Ctx } from './scene/paint';
import { palSpot } from './scene/wardrobe';
import { fakeCanvas, type Call } from './scene/testing';
import { drawLobby, drawPerson, drawRooftop, type Cheer, type TeamPerson } from './team-art';
import { fakeCloset } from './testing-closet';
import { fakePage, type FakeElement, type FakePage } from './testing-dom';
import { sprites } from './kit/figure';
import { wardrobeDoor, wardrobePane } from './wardrobe';

const ALL = BADGES.map((b) => b.id);
/** Every part of every slot, on its own. */
const OUTFITS: readonly Outfit[] = SLOTS.flatMap((slot) => WARDROBE[slot].parts.map(({ id }) => putOn({ look: 'blue' }, slot, id, ALL)));
const EVERYTHING: Outfit = { look: 'pink', wear: { head: 'party', face: 'mask', hand: 'torch', pal: 'kitten', back: 'paw', hair: 'curls', hairColor: 'pink', skin: 'brown', beard: 'full' } };

let page: FakePage;
beforeEach(() => {
  page = fakePage();
  // What is drawn is looked at here, not a picture of it
  sprites.on = false;
});
afterEach(() => vi.unstubAllGlobals());

const tab = (el: FakeElement, name: string): void => el.byClass('seg__opt').find((b) => b.textContent === name)!.click();
const cards = (el: FakeElement): FakeElement[] => el.byClass('part');
const cardOf = (el: FakeElement, name: string): FakeElement => cards(el).find((c) => c.byClass('pick__name')[0]!.textContent === name)!;
const pick = (el: FakeElement, name: string, type = 'change'): void => void cardOf(el, name).byTag('input')[0]!.dispatchEvent(new Event(type));
const checked = (el: FakeElement): string[] => cards(el).filter((c) => c.byTag('input')[0]!.checked).map((c) => c.byClass('pick__name')[0]!.textContent);

/** The window over a page, with the slot of the last test closed again. */
function open(profile: Profile, withTeam = true) {
  const log: string[] = [];
  const closet = { ...fakeCloset(profile, log), withTeam };
  const pane = wardrobePane(closet);
  const el = pane.body[0] as unknown as FakeElement;
  tab(el, 'Renk');
  return { el, log, pane };
}

describe('the wardrobe window', () => {
  it('shows the mirror and six drawers, what is worn, and how to get the rest', () => {
    const { el, pane } = open({ ...NEW_PROFILE, look: 'violet', badges: ['ilk-sabah'] });
    expect(pane.title).toBe('Dolap');
    expect(el.byClass('seg__opt').map((b) => b.textContent)).toEqual(['Ayna', 'Renk', 'Baş', 'Yüz', 'El', 'Yoldaş', 'Sırt']);
    expect(checked(el)).toEqual(['Mor']);
    tab(el, 'Baş');
    expect(checked(el)).toEqual(['Kulaklık']);
    expect(cardOf(el, 'Bere').byClass('part__lock')).toHaveLength(0);
    expect(cardOf(el, 'Taç').textContent).toBe("Kilitli: TaçUzun Nöbet'te 15 gece dayan.");
    // The end of the story is not given away
    tab(el, 'El');
    expect(cardOf(el, 'El Feneri').textContent).toContain('Hikâyenin sonunda.');
  });

  it('leaves out what only the team nights bring where there are none', () => {
    const { el } = open(NEW_PROFILE, false);
    tab(el, 'Yoldaş');
    expect(cards(el).map((c) => c.byClass('pick__name')[0]!.textContent)).toEqual(['Yok', 'Yavru Kedi', 'Martı']);
    const earned = open({ ...NEW_PROFILE, badges: ['ekip-tam'] }, false).el;
    tab(earned, 'Yoldaş');
    expect(cards(earned)).toHaveLength(4);
  });

  it('cannot put on what is locked, however hard it is pressed', () => {
    const { el, log } = open(NEW_PROFILE);
    for (const slot of SLOTS.filter((s) => !MIRROR.some((m) => m === s))) {
      tab(el, WARDROBE[slot].name);
      for (const card of cards(el).filter((c) => c.classes.includes('is-locked'))) {
        const [input] = card.byTag('input');
        expect(input!.disabled).toBe(true);
        for (const type of ['change', 'click']) input!.dispatchEvent(new Event(type));
        card.click();
      }
    }
    expect(log).toEqual([]);
  });

  it('keeps a choice at once, also one of what is on already', () => {
    const { el, log } = open({ ...NEW_PROFILE, badges: ['ilk-sabah'] });
    pick(el, 'Yeşil');
    tab(el, 'Baş');
    pick(el, 'Bere');
    pick(el, 'Bere', 'click');
    tab(el, 'El');
    // Nobody has chosen the cup yet: pressing it means it is carried from now on
    pick(el, 'Beyaz Kupa', 'click');
    expect(log).toEqual(['wear green', 'wear green beanie', 'wear green beanie,mug']);
  });

  const rows = (el: FakeElement): FakeElement[] => [...el.byClass('wardrobe__colors'), ...el.byClass('wardrobe__faces')];
  const drops = (el: FakeElement, row: 0 | 1): FakeElement[] => rows(el)[row]!.byClass('wardrobe__dye');
  const chosen = (all: FakeElement[]): string[] => all.filter((d) => d.byTag('input')[0]!.checked).map((d) => d.textContent);

  it('has who somebody is in the mirror, in four rows', () => {
    const { el, log } = open({ ...NEW_PROFILE, wear: { ...NEW_PROFILE.wear, head: 'crown' }, badges: ['on-bes-gece'] });
    expect(rows(el)).toHaveLength(0);
    tab(el, 'Ayna');
    expect(rows(el)).toHaveLength(4);
    expect(drops(el, 0)).toHaveLength(6);
    expect(drops(el, 1).map((d) => d.textContent)).toEqual(['Kestane', 'Siyah', 'Kumral', 'Sarı', 'Kızıl', 'Kır', 'Mavi', 'Pembe']);
    // The face of the game, for whoever has never looked into it
    expect([chosen(drops(el, 0)), chosen(drops(el, 1)), checked(el)]).toEqual([['2 / 6'], ['Kestane'], ['Yastık İzi', 'Yok']]);
    pick(el, 'Kirpi');
    drops(el, 1)[7]!.byTag('input')[0]!.dispatchEvent(new Event('change'));
    drops(el, 0)[5]!.byTag('input')[0]!.dispatchEvent(new Event('change'));
    pick(el, 'Bıyık');
    // The hat is only off while one looks: it stays chosen
    expect(log.at(-1)).toBe('wear blue crown,spikes,pink,deep,moustache');
    tab(el, 'Baş');
    expect(rows(el)).toHaveLength(0);
    expect(checked(el)).toEqual(['Taç']);
    tab(el, 'Ayna');
    expect([chosen(drops(el, 0)), chosen(drops(el, 1)), checked(el)]).toEqual([['6 / 6'], ['Pembe'], ['Kirpi', 'Bıyık']]);
  });

  it('shows the mirror locked while a building holds the face, and everything else open', () => {
    const log: string[] = [];
    const el = wardrobePane({ ...fakeCloset({ ...NEW_PROFILE, wear: { ...NEW_PROFILE.wear, hair: 'bun' } }, log), isHeld: () => true }).body[0] as unknown as FakeElement;
    tab(el, 'Ayna');
    expect(el.byClass('wardrobe__held')[0]!.textContent).toBe('Bu akşam böylesin. Ayna yarın açılır.');
    expect(checked(el)).toEqual(['Topuz', 'Yok']);
    for (const input of el.byTag('input').filter((i) => rows(el).some((row) => row.byTag('input').includes(i)))) {
      expect(input.disabled).toBe(true);
      input.dispatchEvent(new Event('change'));
    }
    expect(log).toEqual([]);
    tab(el, 'Sırt');
    pick(el, 'Atkı');
    expect(log).toEqual(['wear blue scarf,bun']);
  });

  it('has a way of its own to the mirror for whoever is about to be seen for the first time', () => {
    const door = wardrobeDoor(fakeCloset(), { withMirror: true });
    page.root.append(door.el as unknown as FakeElement);
    const pressed = (): string[] => page.body.byTag('dialog')[0]!.byClass('seg__opt').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
    page.press('Dolap');
    expect(pressed()).toEqual(['Renk']);
    door.close();
    page.press('Ayna');
    expect(pressed()).toEqual(['Ayna']);
    door.close();
  });

  it('copies the link for another device', async () => {
    const copied: string[] = [];
    vi.stubGlobal('navigator', { clipboard: { writeText: async (text: string) => void copied.push(text) } });
    const { el } = open(NEW_PROFILE);
    el.byTag('button').find((b) => b.textContent === 'Başka cihaza taşı')!.click();
    await new Promise((done) => setTimeout(done));
    expect(copied).toEqual(['https://game.test/#tasi1.x.y']);
    expect(el.byClass('wardrobe__status')[0]!.textContent).toBe('Link kopyalandı. Öbür cihazda aç.');
  });

  it('opens from its door on another page, and changes the picture there', () => {
    const log: string[] = [];
    const shown: string[] = [];
    const door = wardrobeDoor(fakeCloset(NEW_PROFILE, log), { picture: ({ look }) => (shown.push(look), document.createElement('i')) });
    page.root.append(door.el as unknown as FakeElement);
    page.press('Dolap');
    const [dialog] = page.body.byTag('dialog');
    tab(dialog!, 'Renk');
    pick(dialog!, 'Yeşil');
    expect(shown).toEqual(['blue', 'green']);
    expect(log).toEqual(['open', 'wear green']);
    door.close();
    expect(page.body.byTag('dialog')).toHaveLength(0);
  });
});

it('says what a new badge brings to wear', () => {
  const row = (ids: readonly string[]): string => newBadgeRow(BADGES.filter((b) => ids.includes(b.id))).map((e) => (e as unknown as FakeElement).byClass('new-badges__part').map((p) => p.textContent).join()).join();
  expect(row(['ilk-sabah', 'domino'])).toBe('Dolabına yeni parça: Bere');
  expect(row(['ilk-sabah', 'temiz-saat'])).toBe('Dolabına yeni parça: Bere, Gözlük');
  expect(row(['domino'])).toBe('');
  expect(row([])).toBe('');
});

describe('every part on every figure', () => {
  const FACINGS = [{ x: 0, y: 1 }, { x: 0, y: -1 }, { x: 1, y: 0 }, { x: -1, y: 0 }, { x: -0.2, y: 1 }] as const;
  /** Draws with a canvas that remembers, and checks what WebKit would never show again. */
  function drawn(draw: (ctx: Ctx) => void): readonly Call[] {
    const calls: Call[] = [];
    const canvas = fakeCanvas(calls);
    const create = document.createElement;
    Object.assign(document, { createElement: (tag: string) => (tag === 'canvas' ? canvas : create(tag as 'i')) });
    let open = 0;
    const steps: Readonly<Record<string, number>> = { save: 1, restore: -1 };
    draw(new Proxy(canvas.getContext('2d')!, {
      get: (ctx, name: string) => {
        open += steps[name] ?? 0;
        return ctx[name as keyof Ctx];
      },
    }));
    Object.assign(document, { createElement: create });
    // Whatever is moved for a part is moved back
    expect(open).toBe(0);
    expect(calls.filter(([name, , alpha]) => (name === 'fillText' || name === 'strokeText') && !(alpha > 0))).toEqual([]);
    return calls;
  }
  const sound = (calls: readonly Call[]): boolean => calls.length > 20 && calls.every(([, args]) => args.every((a) => typeof a !== 'number' || Number.isFinite(a)));
  const same = (a: readonly Call[], b: readonly Call[]): boolean => JSON.stringify(a) === JSON.stringify(b);

  it('is drawn in both places, however somebody moves', () => {
    for (const art of [SCENE_ART.office, SCENE_ART.lighthouse]) {
      for (const outfit of [...OUTFITS, EVERYTHING]) for (const facing of FACINGS) for (const pose of [
        {}, { gait: 1, stride: 2 }, { wave: 0.4 }, { wave: 0.4, waveArm: -1 }, { working: true, dismay: 1 }, { energy: 0.1, mug: true }, { hop: 4 }, { calm: true },
      ] as const) {
        const ok = sound(drawn((ctx) => art.drawCharacter(ctx, {
          at: { x: 5, y: 5 }, facing, stride: 0, gait: 0, energy: 1, time: 1.4, hop: 0, mug: false, working: false, dismay: 0, calm: false, ...dress(outfit), ...pose,
        })));
        if (!ok) expect.fail(JSON.stringify([outfit, facing, pose]));
      }
    }
  }, 30_000);

  it('keeps a pal close to the feet, and out from between them for whoever only glances aside', () => {
    for (let a = 0; a < 6.3; a += 0.05) {
      const { x, y } = palSpot({ x: Math.sin(a), y: Math.cos(a) });
      expect(Math.hypot(x, y)).toBeLessThan(7);
      if (Math.abs(x) < 4.9) expect(y).toBeLessThan(0.7);
    }
    for (const x of [-0.3, 0, 0.3, 1]) expect(palSpot({ x, y: 1 }).x).toBeLessThan(-6);
    expect(palSpot({ x: -1, y: 0 }).x).toBeGreaterThan(6);
  });

  it('stands still without motion', () => {
    for (const art of [SCENE_ART.office, SCENE_ART.lighthouse]) for (const outfit of [...OUTFITS, EVERYTHING]) {
      const at = (time: number) => drawn((ctx) => art.drawCharacter(ctx, {
        at: { x: 0, y: 0 }, facing: { x: 0, y: 1 }, stride: 0, gait: 0, energy: 1, time, hop: 0, mug: false, working: false, dismay: 0, calm: true, ...dress(outfit),
      }));
      expect(same(at(0.5), at(3.9)), JSON.stringify(outfit)).toBe(true);
    }
  });

  it('is worn in the team, sitting, away, with a can, and cheering', () => {
    const poses: readonly Partial<TeamPerson>[] = [
      {}, { sitting: 'front' }, { sitting: 'back' }, { away: true }, { away: true, sitting: 'front' }, { snack: '#e2655a' }, { sitting: 'front', snack: '#e2655a' },
      ...(['left', 'right', 'both'] as const satisfies readonly Cheer[]).map((cheer) => ({ cheer })), { gait: 1, stride: 1, own: true }, { mug: true, wave: 0.5 },
    ];
    for (const outfit of [...OUTFITS, EVERYTHING]) for (const pose of poses) {
      const ok = sound(drawn((ctx) => drawPerson(ctx, { id: 'Ece', name: 'Ece', at: { x: 0, y: 0 }, ...dress(outfit), ...pose }, 1.2)));
      if (!ok) expect.fail(JSON.stringify([outfit, pose]));
    }
    drawn((ctx) => drawLobby(ctx, {
      name: 'Han', people: OUTFITS.map((outfit, i) => ({ id: `P${i}`, name: `P${i}`, at: { x: 10 + i * 2, y: 60 }, own: i === 0, ...dress(outfit) })), owls: [],
      elevators: [{ name: '1. kat', color: '#6fb7ff', open: 1, inside: OUTFITS.slice(7, 12).map(dress), state: 'open' }],
    }, 1));
    const guest = (outfit: Outfit, i: number) => ({ id: `P${i}`, name: `P${i}`, title: 'Demli', home: '#6fb7ff', ...dress(outfit) });
    drawn((ctx) => drawRooftop(ctx, { people: OUTFITS.slice(0, 20).map(guest), waving: OUTFITS.slice(20).map(guest), owls: [], building: 'Han', date: '1 Ocak', result: 'Sabah' }, 2));
  });

  it('leaves what the name picks to whoever has chosen nothing for their head or face', () => {
    const as = (wear: Outfit['wear'], id: string) => drawn((ctx) => drawPerson(ctx, { id, name: id, at: { x: 0, y: 0 }, hoodie: '#6fb7ff', ...(wear && { wear }) }, 0, true));
    const names = Array.from({ length: 40 }, (_, i) => `Ad ${i}`);
    const nothing = putOn({ look: 'blue' }, 'pal', 'none', ALL).wear;
    const chosen = putOn({ look: 'blue' }, 'head', 'beanie', ALL).wear;
    const plain = putOn({ look: 'blue' }, 'face', 'none', ALL).wear;
    const kinds = (wear: Outfit['wear']): number => new Set(names.map((id) => JSON.stringify(as(wear, id)))).size;
    expect(kinds(undefined)).toBeGreaterThan(5);
    expect(kinds(nothing)).toBe(kinds(undefined));
    expect(kinds(chosen)).toBe(1);
    expect(kinds(plain)).toBe(1);
  });

  it('is on the card to share, and in the pictures on top of the pages', () => {
    const title = { id: 'gurultu', name: 'Gürültü', line: 'x' } as never;
    for (const place of ['office', 'lighthouse'] as const) for (const outfit of [...OUTFITS, EVERYTHING]) {
      drawn((ctx) => {
        SCENE_ART[place].drawVignette(ctx, 27, 0.2, dress(outfit));
        drawShareCard(ctx.canvas, { kind: 'series', place, title, badges: [], info: { mode: 'Uzun Nöbet', survived: 8, fellIn: 9, score: 900 }, ...outfit });
      });
    }
  });
});

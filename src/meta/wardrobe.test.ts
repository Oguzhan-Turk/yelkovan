import { describe, expect, it } from 'vitest';
import { BADGES } from './badges';
import { LOOKS } from './look';
import {
  NOTHING_CHOSEN, SLOTS, WARDROBE, decodeWear, encodeWear, isWearCode, openParts, parseWear, partsFrom, putOn, wornIn, type Slot, type Wear,
} from './wardrobe';
import { HAIR_COLORS, dress } from '../ui/looks';
import { HAIRS, PLAIN } from '../ui/scene/features';

/** The design notes are not in every copy of the repository; without them there is no table to hold the wardrobe against. */
const NOTES = import.meta.glob<string>('../../docs/*.md', { query: '?raw', import: 'default', eager: true });
const design = NOTES['../../docs/game-design-faz-9.md'] ?? '';

const ALL = BADGES.map((b) => b.id);
const names = (slot: Slot, badges: readonly string[]): string[] => openParts(slot, badges).map((p) => p.name);
const badgeName = (id: string | null): string => BADGES.find((b) => b.id === id)!.name;

describe('what is in the wardrobe', () => {
  it.skipIf(Object.keys(NOTES).length === 0)('is what the design says: the parts and the badge behind each', () => {
    const [, table = ''] = design.split('| Parça | Rozet |');
    const rows = [...table.split('\n\n')[0]!.matchAll(/^\| ([^|]+) \| ([^|]+) \|$/gm)].map(([, part, badge]) => [part!.trim(), badge!.replace(/\(.*\)/, '').trim()]);
    expect(rows).toHaveLength(25);
    const locked = SLOTS.flatMap((slot) => WARDROBE[slot].parts.filter((p) => p.badge !== null).map((p) => [p.name, badgeName(p.badge)]));
    expect(locked).toEqual(rows);
  });

  it('has its ten slots', () => {
    expect(SLOTS.map((slot) => WARDROBE[slot].name)).toEqual(['Renk', 'Ten', 'Saç', 'Saç rengi', 'Sakal', 'Baş', 'Yüz', 'El', 'Yoldaş', 'Sırt']);
  });

  it('starts with what everybody has', () => {
    expect(SLOTS.map((slot) => names(slot, []))).toEqual([
      ['Mavi', 'Mor', 'Yeşil'], ['1 / 6', '2 / 6', '3 / 6', '4 / 6', '5 / 6', '6 / 6'], ['Yastık İzi', 'Üç Numara', 'Tepesi Açık', 'Kıvırcık', 'Uzun', 'Topuz', 'Kirpi', 'Yandan Ayrık'],
      ['Kestane', 'Siyah', 'Kumral', 'Sarı', 'Kızıl', 'Kır', 'Mavi', 'Pembe'], ['Yok', 'Bıyık', 'Tam'], ['Kulaklık', 'Başı açık', 'Saç Bandı'], ['Yok'], ['Beyaz Kupa'], ['Yok'], ['Yok', 'Atkı']]);
    expect(SLOTS.flatMap((slot) => names(slot, ['hayali']))).toHaveLength(36);
  });

  it('opens one part per badge, and everything with all of them', () => {
    expect(names('head', ['ilk-sabah'])).toEqual(['Kulaklık', 'Başı açık', 'Saç Bandı', 'Bere']);
    expect(partsFrom(['ilk-sabah', 'domino', 'barista']).map((p) => p.name)).toEqual(['Bere', 'Termos']);
    expect(partsFrom(ALL)).toHaveLength(25);
    for (const slot of SLOTS) expect(openParts(slot, ALL)).toEqual(WARDROBE[slot].parts);
  });

  it('has every part under the id that is stored and sent', () => {
    expect(WARDROBE.look.parts.map((p) => p.id)).toEqual([...LOOKS]);
    for (const slot of SLOTS) for (const { id } of WARDROBE[slot].parts) expect(wornIn(putOn({ look: 'blue' }, slot, id, ALL), slot), id).toBe(id);
  });
});

describe('putting something on', () => {
  it('changes one slot and leaves the others', () => {
    const first = putOn({ look: 'green' }, 'head', 'beanie', ['ilk-sabah']);
    expect(first).toEqual({ look: 'green', wear: { ...NOTHING_CHOSEN, head: 'beanie' } });
    expect(putOn(first, 'look', 'violet', [])).toEqual({ look: 'violet', wear: first.wear });
  });

  it('cannot be done with what is locked or unknown', () => {
    const before = { look: 'green', wear: NOTHING_CHOSEN } as const;
    for (const [slot, id] of [['head', 'crown'], ['look', 'pink'], ['pal', 'dragon'], ['head', '__proto__']] as const) expect(putOn(before, slot, id, ['ilk-sabah'])).toEqual(before);
  });

  it('shows the first part of a slot as worn before anything is chosen', () => {
    expect(SLOTS.map((slot) => wornIn({ look: 'violet' }, slot))).toEqual(['violet', 'fair', 'tuft', 'chestnut', 'none', 'headphones', 'none', 'mug', 'none', 'none']);
  });
});

describe('hair', () => {
  it('is drawn in every style there is, and in a colour for each', () => {
    expect(WARDROBE.hair.parts.map((p) => p.id)).toEqual([...HAIRS]);
    expect(Object.keys(HAIR_COLORS)).toEqual(WARDROBE.hairColor.parts.map((p) => p.id));
    // One digit each in the code
    for (const slot of ['hair', 'hairColor'] as const) expect(WARDROBE[slot].parts.length).toBeLessThan(10);
  });

  it('is drawn as it always was for whoever has not chosen any', () => {
    expect(dress({ look: 'blue', wear: { ...NOTHING_CHOSEN, head: 'beanie' } }).features).toBeUndefined();
    const chosen = putOn(putOn({ look: 'blue' }, 'hair', 'tuft', []), 'hairColor', 'chestnut', []);
    expect(dress(chosen).features).toEqual(PLAIN);
    expect(dress(putOn({ look: 'blue' }, 'hair', 'bun', [])).features).toEqual({ ...PLAIN, hair: 'bun' });
  });
});

describe('what is stored', () => {
  it('counts as never chosen where it is unknown or not earned', () => {
    const stored = { head: 'crown', face: 'glasses', hand: 7, pal: 'dragon', back: 'none', tail: 'long' };
    expect(parseWear(stored, ['temiz-saat'])).toEqual({ ...NOTHING_CHOSEN, face: 'glasses', back: 'none' });
    for (const odd of [undefined, null, 5, 'x', []]) expect(parseWear(odd, ALL)).toEqual(NOTHING_CHOSEN);
  });
});

describe('the code', () => {
  const full: Wear = { head: 'ears', face: 'mask', hand: 'torch', pal: 'plant', back: 'bolt', hair: null, hairColor: null, skin: null, beard: null };

  it('is short, and comes back as it went', () => {
    expect(encodeWear(full)).toBe('84555');
    expect(encodeWear()).toBe('00000');
    // Hair makes it longer, and only for whoever has chosen some
    expect(encodeWear({ ...full, hair: 'parted', hairColor: 'pink' })).toBe('8455588');
    expect(encodeWear({ ...NOTHING_CHOSEN, hairColor: 'black' })).toBe('0000002');
    // And skin or a beard longer once more
    expect(encodeWear({ ...NOTHING_CHOSEN, beard: 'full' })).toBe('000000003');
    expect(encodeWear({ ...NOTHING_CHOSEN, head: 'headband', back: 'scarf' })).toBe('90006');
    for (const wear of [full, NOTHING_CHOSEN, { ...full, hair: 'tuft' } as Wear, { ...NOTHING_CHOSEN, hair: 'parted', hairColor: 'pink' } as Wear, { ...NOTHING_CHOSEN, pal: 'none' } as Wear, { ...full, skin: 'fair' } as Wear, { ...NOTHING_CHOSEN, skin: 'deep', beard: 'moustache' } as Wear]) expect(decodeWear(encodeWear(wear))).toEqual(wear);
  });

  it('never fails on anything else', () => {
    for (const odd of [undefined, null, 5, '', '1234', '123456', '12345678', '1111111111', 'abcde', '-1000', '1 000', {}, ['1']]) {
      expect(isWearCode(odd), String(odd)).toBe(false);
      expect(decodeWear(odd)).toEqual(NOTHING_CHOSEN);
    }
    // A part from a later version is missed on its own
    expect(isWearCode('90007')).toBe(false);
    expect(decodeWear('00702')).toEqual({ ...NOTHING_CHOSEN, back: 'window' });
    expect(isWearCode('8455588')).toBe(true);
    expect(isWearCode('8455589')).toBe(false);
    expect(decodeWear('8455589')).toEqual({ ...full, hair: 'parted' });
    expect(isWearCode('84555')).toBe(true);
    expect(isWearCode('000000063')).toBe(true);
    expect(isWearCode('000000070')).toBe(false);
  });
});

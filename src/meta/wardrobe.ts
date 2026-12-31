import { LOOKS, type Look } from './look';
import { isObject } from './saved';

/**
 * What the character can wear. The hoodie is the `Look`; more places take one part each.
 * Parts are never sold: a locked one belongs to a badge, and whoever has that badge has the part.
 * What the mirror shows (`MIRROR`) is not earned: it is who somebody is, so all of it is there from the first day.
 */

/** The order is part of the code that travels to the team and in links: new ones go to the end. */
const PARTS = {
  head: ['headphones', 'bare', 'beanie', 'cap', 'party', 'bucket', 'crown', 'ears', 'headband'],
  face: ['none', 'glasses', 'shades', 'mask'],
  hand: ['mug', 'flask', 'tea', 'cactus', 'torch'],
  pal: ['none', 'kitten', 'gull', 'robot', 'plant'],
  back: ['none', 'window', 'lighthouse', 'paw', 'bolt', 'scarf'],
  hair: ['tuft', 'buzz', 'bald', 'curls', 'long', 'bun', 'spikes', 'parted'],
  hairColor: ['chestnut', 'black', 'brown', 'blond', 'red', 'grey', 'blue', 'pink'],
  skin: ['fair', 'pale', 'tan', 'brown', 'dark', 'deep'],
  beard: ['none', 'moustache', 'full'],
} as const;

export type WearSlot = keyof typeof PARTS;
export type PartOf<S extends WearSlot> = (typeof PARTS)[S][number];
const WEAR_SLOTS = Object.keys(PARTS) as readonly WearSlot[];

/** null: never chosen, so everybody is drawn the way they always were. */
export type Wear = { readonly [S in WearSlot]: PartOf<S> | null };
export const NOTHING_CHOSEN: Wear = { head: null, face: null, hand: null, pal: null, back: null, hair: null, hairColor: null, skin: null, beard: null };

/** Who somebody is, as against what they have on: the rows of the mirror, in their order. */
export const MIRROR = ['skin', 'hair', 'hairColor', 'beard'] as const satisfies readonly WearSlot[];
/** These clothes on the person that `face` shows. */
export const withFace = (wear: Wear, face: Wear): Wear => ({ ...wear, ...Object.fromEntries(MIRROR.map((slot) => [slot, face[slot]])) });

/** Everything a character has on. A profile is one, and so is the sender of a link. */
export interface Outfit {
  readonly look: Look;
  readonly wear?: Wear;
}

export type Slot = 'look' | WearSlot;

export interface Part {
  readonly id: string;
  readonly name: string;
  /** Id of the badge that brings it; null for what everybody has. */
  readonly badge: string | null;
}

const part = (id: string, name: string, badge: string | null = null): Part => ({ id, name, badge });

/** docs/game-design-faz-9.md §6. In the order of the wardrobe; the first of each slot is what is worn unless something is chosen. */
export const WARDROBE: Readonly<Record<Slot, { readonly name: string; readonly parts: readonly Part[] }>> = {
  look: {
    name: 'Renk',
    parts: [
      part('blue', 'Mavi'), part('violet', 'Mor'), part('green', 'Yeşil'),
      part('turquoise', 'Turkuaz', 'uc-gece'), part('sand', 'Kum', 'yoklama'), part('midnight', 'Gece Mavisi', 'on-gece'), part('pink', 'Pembe', 'ekip-ilk'),
    ],
  },
  // Colours have no names: a screen reader says which of the row it is
  skin: {
    name: 'Ten',
    parts: (['pale', 'fair', 'tan', 'brown', 'dark', 'deep'] as const).map((id, i, all) => part(id, `${i + 1} / ${all.length}`)),
  },
  hair: {
    name: 'Saç',
    parts: [
      part('tuft', 'Yastık İzi'), part('buzz', 'Üç Numara'), part('bald', 'Tepesi Açık'), part('curls', 'Kıvırcık'),
      part('long', 'Uzun'), part('bun', 'Topuz'), part('spikes', 'Kirpi'), part('parted', 'Yandan Ayrık'),
    ],
  },
  hairColor: {
    name: 'Saç rengi',
    parts: [
      part('chestnut', 'Kestane'), part('black', 'Siyah'), part('brown', 'Kumral'), part('blond', 'Sarı'),
      part('red', 'Kızıl'), part('grey', 'Kır'), part('blue', 'Mavi'), part('pink', 'Pembe'),
    ],
  },
  beard: { name: 'Sakal', parts: [part('none', 'Yok'), part('moustache', 'Bıyık'), part('full', 'Tam')] },
  head: {
    name: 'Baş',
    parts: [
      part('headphones', 'Kulaklık'), part('bare', 'Başı açık'), part('headband', 'Saç Bandı'),
      part('beanie', 'Bere', 'ilk-sabah'), part('cap', 'Kasket', 'yedi-gece'), part('party', 'Parti Külahı', 'kapisma'),
      part('bucket', 'Balıkçı Şapkası', 'fener-devir'), part('crown', 'Taç', 'on-bes-gece'), part('ears', 'Kedi Kulakları', 'ekip-kedi'),
    ],
  },
  face: {
    name: 'Yüz',
    parts: [part('none', 'Yok'), part('glasses', 'Gözlük', 'temiz-saat'), part('shades', 'Güneş Gözlüğü', 'audit'), part('mask', 'Uyku Maskesi', 'kafeinsiz')],
  },
  hand: {
    name: 'El',
    parts: [
      part('mug', 'Beyaz Kupa'), part('flask', 'Termos', 'barista'), part('tea', 'Çay Bardağı', 'fener-sis'),
      part('cactus', 'Kaktüs', 'aliskanlik'), part('torch', 'El Feneri', 'fener-yandi'),
    ],
  },
  pal: {
    name: 'Yoldaş',
    parts: [
      part('none', 'Yok'), part('kitten', 'Yavru Kedi', 'ilk-surpriz'), part('gull', 'Martı', 'fener-poyraz'),
      part('robot', 'Robot Süpürge', 'ekip-tam'), part('plant', 'Saksı', 'ekip-dort-hafta'),
    ],
  },
  back: {
    name: 'Sırt',
    parts: [
      part('none', 'Yok'), part('scarf', 'Atkı'), part('window', 'Tek Pencere', 'gunun-sabahi'), part('lighthouse', 'Fener', 'fener-devretti'),
      part('paw', 'Pati', 'ekip-bodrum'), part('bolt', 'Şimşek', 'yirmilik'),
    ],
  },
};

export const SLOTS = Object.keys(WARDROBE) as readonly Slot[];

/** The parts of a slot that somebody with these badges may wear. The one place that decides it. */
export const openParts = (slot: Slot, badges: readonly string[]): readonly Part[] =>
  WARDROBE[slot].parts.filter(({ badge }) => badge === null || badges.includes(badge));

const mayWear = (slot: Slot, id: string, badges: readonly string[]): boolean => openParts(slot, badges).some((p) => p.id === id);

/** What these badges bring, over all slots. */
export const partsFrom = (badges: readonly string[]): readonly Part[] =>
  SLOTS.flatMap((slot) => WARDROBE[slot].parts.filter(({ badge }) => badge !== null && badges.includes(badge)));

/** What is worn in a slot, chosen or not. */
export const wornIn = ({ look, wear = NOTHING_CHOSEN }: Outfit, slot: Slot): string => (slot === 'look' ? look : (wear[slot] ?? PARTS[slot][0]));

/** Puts a part on. One that is locked, or that does not exist, changes nothing. */
export function putOn(outfit: Outfit, slot: Slot, id: string, badges: readonly string[]): Required<Outfit> {
  const { look, wear = NOTHING_CHOSEN } = outfit;
  if (!mayWear(slot, id, badges)) return { look, wear };
  return slot === 'look' ? { look: LOOKS.find((l) => l === id)!, wear } : { look, wear: { ...wear, [slot]: id } };
}

const wearOf = (value: (slot: WearSlot) => string | null): Wear => Object.fromEntries(WEAR_SLOTS.map((slot) => [slot, value(slot)])) as unknown as Wear;

/** Reads what is stored: whatever is unknown, or not earned, counts as never chosen. */
export function parseWear(value: unknown, badges: readonly string[]): Wear {
  if (!isObject(value)) return NOTHING_CHOSEN;
  return wearOf((slot) => openParts(slot, badges).find(({ id }) => id === value[slot])?.id ?? null);
}

export const ownLook = (look: Look | null, badges: readonly string[]): Look | null => (look && mayWear('look', look, badges) ? look : null);

// --- The code ------------------------------------------------------------------------

/**
 * The slots there were at first, with hair, and with skin and beard: a code may end at each of these places, and ends at
 * the first one behind which nothing has been chosen. A server from before the longer one throws such a code away whole.
 */
const ENDS = [5, 7, WEAR_SLOTS.length] as const;

/** One digit per slot: 0 for nothing chosen, otherwise the place of the part in its list, from 1. */
export function encodeWear(wear: Wear = NOTHING_CHOSEN): string {
  const code = WEAR_SLOTS.map((slot) => String((PARTS[slot] as readonly (string | null)[]).indexOf(wear[slot]) + 1)).join('');
  return code.slice(0, ENDS.find((end) => /^0*$/.test(code.slice(end))));
}

export const isCode = (value: unknown): value is string => typeof value === 'string' && /^\d+$/.test(value) && ENDS.some((end) => value.length === end);

/** Whether it is a code at all, and one whose parts exist. Says nothing about who has earned them. */
export const isWearCode = (value: unknown): value is string =>
  isCode(value) && WEAR_SLOTS.every((slot, i) => Number(value[i] ?? 0) <= PARTS[slot].length);

/** Whatever cannot be read counts as nothing chosen, slot by slot. */
export function decodeWear(code: unknown): Wear {
  if (!isCode(code)) return NOTHING_CHOSEN;
  return wearOf((slot) => PARTS[slot][Number(code[WEAR_SLOTS.indexOf(slot)] ?? 0) - 1] ?? null);
}

import type { Features } from '../ui/scene/features';
import type { Wear } from '../meta/wardrobe';
import type { Accessory } from '../ui/scene/wardrobe';
import { FLOOR_COLORS } from '../ui/team-art/status';

/** What the mock-up of the word hall shows (docs/game-design-faz-13.md §2). Names are invented. */
export type Side = 'up' | 'down';
export type Owner = Side | 'none' | 'cat';
const tints: Record<Side, string> = { up: FLOOR_COLORS[1], down: FLOOR_COLORS[2] };
export const TINT: Readonly<Record<Side, string>> = tints;

type Light = readonly [number, number, number];
/** A colour as light behind glass: the glass itself, the glow in it, its lamps, a line of it, and an enamel plate. */
export interface Lamps { readonly base: string; readonly glow: Light; readonly lamp: Light; readonly line: string; readonly plate: string }
export const AMBER: Lamps = { base: '#3f2612', glow: [232, 138, 48], lamp: [255, 208, 130], line: '#ffcf6b', plate: '#6b4416' };
const PAIRS = {
  /** The building's violet and green, as light and not as paint. */
  bina: { tint: { up: FLOOR_COLORS[1], down: FLOOR_COLORS[2] }, light: {
    up: { base: '#1d1040', glow: [128, 74, 255], lamp: [212, 190, 255], line: '#9a6bff', plate: '#45279a' },
    down: { base: '#0f2a0e', glow: [72, 190, 56], lamp: [206, 255, 160], line: '#6fe04a', plate: '#2b5f16' },
  } },
  /** Blue and raspberry: green light is taken for amber by some eyes, neither of these is. */
  mavi: { tint: { up: '#7dbbff', down: '#ff7f9d' }, light: {
    up: { base: '#0b1f42', glow: [44, 132, 255], lamp: [186, 222, 255], line: '#4aa5ff', plate: '#14508c' },
    down: { base: '#3a0b1c', glow: [255, 52, 100], lamp: [255, 194, 206], line: '#ff5c82', plate: '#9a1f45' },
  } },
  /** Blue and a warm red, for the quiz show. */
  kirmizi: { tint: { up: '#62adff', down: '#ff6f61' }, light: {
    up: { base: '#0b1f42', glow: [44, 132, 255], lamp: [186, 222, 255], line: '#4aa5ff', plate: '#14508c' },
    down: { base: '#3a0f0b', glow: [255, 74, 52], lamp: [255, 200, 190], line: '#ff6a55', plate: '#9a2a1c' },
  } },
} as const satisfies Record<string, { tint: Record<Side, string>; light: Record<Side, Lamps> }>;
export type Pair = keyof typeof PAIRS;
let pair: Pair = 'bina';
export function setPair(next: Pair): void { pair = next; Object.assign(tints, PAIRS[next].tint); }
export const lampsOf = (side: Side): Lamps => PAIRS[pair].light[side];

export const WORDS = [
  'köprü', 'bal', 'pilot', 'kale', 'yüzük',
  'bulut', 'anahtar', 'fener', 'çay', 'perde',
  'kanat', 'dalga', 'masa', 'tuz', 'ayna',
  'gökkuşağı', 'zil', 'yaprak', 'gölge', 'tren',
  'kalem', 'pasta', 'yıldız', 'kuyu', 'bilet',
] as const;
export type Word = (typeof WORDS)[number];

const KEY: Readonly<Record<Side, readonly Word[]>> = {
  up: ['pilot', 'kanat', 'bulut', 'yıldız', 'bilet', 'tren', 'köprü', 'anahtar', 'kale'],
  down: ['dalga', 'fener', 'tuz', 'kuyu', 'çay', 'bal', 'pasta', 'yaprak'],
};
export const ownerOf = (word: Word): Owner => (KEY.up.includes(word) ? 'up' : KEY.down.includes(word) ? 'down' : word === 'gölge' ? 'cat' : 'none');
/** Nine for the floor that starts, eight for the other. */
export const EACH: Readonly<Record<Side, number>> = { up: KEY.up.length, down: KEY.down.length };
/** What stands over their lift, on their bibs and on their tiles. */
export const NUMBER: Readonly<Record<Side, string>> = { up: '2', down: '1' };
export const other = (side: Side): Side => (side === 'up' ? 'down' : 'up');
/** From the building's own dictionary; stands where "masa" was. */
export const OURS = 'mangal';

/** Hoodies are everybody's own choice, out of the game's seven: two of them are the colours of these very floors. */
export const HOODIES = { blue: '#6fb7ff', violet: '#b9a2ff', green: '#c3dc6a', turquoise: '#3fcfc0', sand: '#e3cfa6', midnight: '#4a62c8', pink: '#ff9fc6' } as const;
export interface Player {
  readonly name: string;
  readonly side: Side;
  readonly hoodie: string;
  readonly extra: Accessory;
  readonly color: string;
  /** What they picked themselves: the real game, not the sketches. */
  readonly wear?: Wear;
  /** The hair they chose. */
  readonly features?: Features;
  /** Tells two of the same name apart, where there is more than a name to go by. */
  readonly id?: string;
}
const player = (name: string, side: Side, hoodie: keyof typeof HOODIES, extra: Player['extra'], color = '#e2655a'): Player => ({ name, side, hoodie: HOODIES[hoodie], extra, color });
export const PLAYERS = {
  Deniz: player('Deniz', 'up', 'blue', 'beanie'), Ada: player('Ada', 'up', 'green', 'bow'), Mert: player('Mert', 'up', 'sand', 'glasses'),
  Ece: player('Ece', 'up', 'pink', 'sprout'), Can: player('Can', 'up', 'midnight', 'headband', '#f5b83d'), Naz: player('Naz', 'up', 'turquoise', 'none'),
  Defne: player('Defne', 'up', 'violet', 'scarf', '#f5b83d'), Kaan: player('Kaan', 'up', 'turquoise', 'beanie', '#5fd3e6'), Baran: player('Baran', 'up', 'sand', 'none'),
  Bora: player('Bora', 'down', 'violet', 'none'), Elif: player('Elif', 'down', 'blue', 'scarf', '#f5b83d'), Umut: player('Umut', 'down', 'sand', 'beanie', '#5fd3e6'),
  Derin: player('Derin', 'down', 'pink', 'glasses'), Ozan: player('Ozan', 'down', 'midnight', 'party'), Selin: player('Selin', 'down', 'blue', 'bow', '#ff9fc6'),
  Melis: player('Melis', 'down', 'turquoise', 'bow'), Tuna: player('Tuna', 'down', 'green', 'headband'), Yaren: player('Yaren', 'down', 'violet', 'beanie', '#f5b83d'),
} as const satisfies Readonly<Record<string, Player>>;
export type Name = keyof typeof PLAYERS;
/** Somebody of the sketches by name, or anybody at all. */
export type Who = Name | Player;
export const playerOf = (who: Who): Player => (typeof who === 'string' ? PLAYERS[who] : who);
export const TEAM: Readonly<Record<Side, readonly Name[]>> = { up: ['Deniz', 'Ada', 'Mert', 'Ece', 'Can'], down: ['Bora', 'Elif', 'Umut', 'Derin', 'Ozan'] };
export const DESK: Readonly<Record<Side, Name>> = { up: 'Naz', down: 'Selin' };
/** What the operator says when a word turns out to be a wrong number: after the deed, never before. */
export const LINES = {
  none: ['Aradığınız kelimeye şu an ulaşılamıyor.', 'Yanlış numara.', 'Bu hat kullanılmıyor.', 'Hat düştü. Yine deneyin, ama şimdi değil.'],
  other: ['Karşı kata bağlandınız.', 'Teşekkür ederiz, biz alalım.'],
  cat: ['Miyav.'],
} as const;
/** Whose screen it is, unless a state says otherwise. */
export const VIEWER: Name = 'Can';

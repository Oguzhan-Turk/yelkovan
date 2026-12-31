import { ACCESSORIES, type Accessory, type Dress } from './wardrobe';

/** The small thing to wear that comes with a name, on every picture of somebody: their figure, their dart, their flag. */
export interface Worn extends Partial<Dress> {
  /** The name, or whatever else always stands for the same person. */
  readonly id: string;
}

export const ACCENTS = ['#e2655a', '#f5b83d', '#5fd3e6', '#fff1d6', '#8a6fd6', '#3f8a68', '#ff9fc6'] as const;

/** FNV-1a: the same id gets the same hat on every screen. */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  // Ids tend to differ in the last letter only; stir until that reaches the low bits.
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

/** Everybody has the same face, so a small thing to wear makes them easier to find. */
export const accessoryOf = (id: string): Accessory => ACCESSORIES[hash(id) % ACCESSORIES.length]!;

/** Whoever has picked something for their head or face, or their hair, wears that, and nothing that was picked for them. */
export const picked = ({ wear: w }: Partial<Dress>): boolean => Boolean(w?.head || w?.face || w?.hair || w?.hairColor);
export const extraOf = (person: Worn): Accessory => person.extra?.kind ?? (picked(person) ? 'none' : accessoryOf(person.id));
export const accentOf = ({ id, extra }: Worn): string => extra?.color ?? ACCENTS[(hash(id) >>> 8) % ACCENTS.length]!;
/** With the small thing that comes with this name put into it, for pictures that do not know the name. */
export const dressedAs = (id: string, dress: Dress): Dress => ({ ...dress, extra: { kind: extraOf({ id, ...dress }), color: accentOf({ id, ...dress }) } });

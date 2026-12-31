import type { Look } from '../meta/look';
import { MIRROR, decodeWear, type Outfit, type PartOf } from '../meta/wardrobe';
import { dressedAs } from './scene/extras';
import { PLAIN, type Features } from './scene/features';
import type { Dress } from './scene/wardrobe';

/** Hoodie colours, kept clear of the amber/red/green status colours. */
export const LOOK_INFO: Readonly<Record<Look, { readonly color: string }>> = {
  blue: { color: '#6fb7ff' },
  violet: { color: '#b9a2ff' },
  green: { color: '#c3dc6a' },
  turquoise: { color: '#3fcfc0' },
  sand: { color: '#e3cfa6' },
  midnight: { color: '#4a62c8' },
  pink: { color: '#ff9fc6' },
};

/** Six that grow, and two out of a bottle. */
export const HAIR_COLORS: Readonly<Record<PartOf<'hairColor'>, string>> = {
  chestnut: PLAIN.hairColor, black: '#23202c', brown: '#8f5f3a', blond: '#e3a92f', red: '#c4512a', grey: '#a9b0c0', blue: '#4778d9', pink: '#ee76ae',
};

export const SKINS: Readonly<Record<PartOf<'skin'>, string>> = { fair: PLAIN.skin, pale: '#f8dcc4', tan: '#d9a272', brown: '#a9724a', dark: '#7c5036', deep: '#5a3828' };

/** Who somebody is in the mirror; null for whoever has never looked into it: they have the face of the game. */
function featuresOf({ wear }: Outfit): Features | null {
  if (!wear || MIRROR.every((slot) => wear[slot] === null)) return null;
  const { hair, hairColor, skin, beard } = wear;
  return { hair: hair ?? PLAIN.hair, hairColor: HAIR_COLORS[hairColor ?? 'chestnut'], skin: SKINS[skin ?? 'fair'], ...(beard && beard !== 'none' && { beard }) };
}

/** What somebody has on, for the drawings. */
export function dress(outfit: Outfit): Dress {
  const { look, wear } = outfit;
  const features = featuresOf(outfit);
  return { hoodie: LOOK_INFO[look].color, ...(wear && { wear }), ...(features && { features }) };
}
/** The same for whoever has the flag: they come over the line, with their things as a code. */
export const dressOfSign = ({ name, look, wear }: { readonly name: string; readonly look: Look; readonly wear?: string }): Dress =>
  dressedAs(name, dress(wear === undefined ? { look } : { look, wear: decodeWear(wear) }));

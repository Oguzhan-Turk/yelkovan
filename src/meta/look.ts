/** The order is part of every link that was ever sent: new ones go to the end. */
export const LOOKS = ['blue', 'violet', 'green', 'turquoise', 'sand', 'midnight', 'pink'] as const;
/** Colour of the character's hoodie. Purely cosmetic. */
export type Look = (typeof LOOKS)[number];

export const toLook = (value: unknown): Look | null => LOOKS.find((l) => l === value) ?? null;

/**
 * What somebody looks like under what they wear. Players have the face of the game until they choose
 * another one in the mirror (ui/looks.ts); co-workers have one each (ui/team/colleague-looks.ts).
 */
export interface Features {
  readonly hair: Hair;
  readonly hairColor: string;
  readonly skin: string;
  readonly beard?: 'full' | 'moustache';
}

/** Big shapes only: a head is often no more than twenty pixels wide. */
export const HAIRS = ['tuft', 'buzz', 'bald', 'curls', 'long', 'bun', 'spikes', 'parted'] as const;
export type Hair = (typeof HAIRS)[number];

export const PLAIN: Features = { hair: 'tuft', hairColor: '#4a3030', skin: '#f0c39b' };

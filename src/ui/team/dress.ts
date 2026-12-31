import type { Look } from '../../meta/look';
import type { Profile } from '../../meta/profile';
import { NOTHING_CHOSEN, decodeWear, encodeWear } from '../../meta/wardrobe';
import type { Appearance } from '../../team/protocol';
import { LOOK_INFO, dress } from '../looks';
import type { Dress } from '../scene/wardrobe';
import { colleagueLook } from './colleague-looks';

interface Worn {
  readonly look: Look;
  readonly wear?: string;
  readonly name: string;
  readonly bot?: true;
}

/** What somebody in the room has on. It comes as a code; nobody knows, or asks, whether they have earned it. A co-worker has a face as well. */
export const dressOf = ({ look, wear, name, bot }: Worn): Dress =>
  bot ? colleagueLook(name, LOOK_INFO[look].color) : dress(wear === undefined ? { look } : { look, wear: decodeWear(wear) });

const NOTHING = encodeWear(NOTHING_CHOSEN);

/** What the others get to see of a player: their clothes, and the numbers for their card. */
export function appearanceOf({ look, wear, badges, team }: Pick<Profile, 'look' | 'wear' | 'badges' | 'team'>): Appearance {
  const code = encodeWear(wear);
  return { look, ...(code === NOTHING ? {} : { wear: code }), card: { games: team.games, full: team.full, badges: badges.length } };
}

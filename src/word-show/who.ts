import { isPlayerId } from '../meta/buildings';
import type { Hello } from '../word-game/protocol';
import type { Shelf } from './keys';

/**
 * Whose numbers these are: the secret id of the profile, which goes into our own hello and nowhere else. For trying out,
 * every name of the address has an id of its own in this browser, so that two tabs are two people who both count.
 */
export type Whose = Pick<Hello, 'who' | 'former'>;

export const newPlayerId = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export const whoseOf = ({ playerId, formerIds }: { readonly playerId: string | null; readonly formerIds: readonly string[] }): Whose =>
  (playerId ? { who: playerId, ...(formerIds.length > 0 ? { former: formerIds } : {}) } : {});

const NAME = 'nobetci.word.trial';
export function whoseTrial(name: string, shelf: () => Shelf, fresh: () => string = newPlayerId): Whose {
  try {
    const key = `${NAME}.${name}`;
    const kept = shelf().getItem(key);
    if (isPlayerId(kept)) return { who: kept };
    const who = fresh();
    shelf().setItem(key, who);
    return { who };
  } catch {
    // Without storage they are somebody new every time
    return { who: fresh() };
  }
}

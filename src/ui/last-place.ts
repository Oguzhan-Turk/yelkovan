import type { Profile } from '../meta/profile';
import { toSettingId, type SettingId } from '../settings';

const PLACE_KEY = 'nobetci.place';

/** Remembers where somebody went to play: on the home screen that place stands a little forward. */
export function rememberPlace(storage: () => Pick<Storage, 'setItem'>, place: SettingId): void {
  try {
    storage().setItem(PLACE_KEY, place);
  } catch {
    // Then the profile has to do.
  }
}

/** The place played last; where nobody wrote it down, the only one ever played, or else the office. */
export function lastPlace(storage: () => Pick<Storage, 'getItem'>, { places, story, daily }: Pick<Profile, 'places' | 'story' | 'daily'>): SettingId {
  try {
    const known = toSettingId(storage().getItem(PLACE_KEY));
    if (known) return known;
  } catch {
    // Not remembered.
  }
  const { office } = places;
  return story.opened && daily === null && office.saved === null && office.finished === 0 ? 'lighthouse' : 'office';
}

import { SETTING_IDS, type SettingId } from '../settings';

/** The part of the browser's lock manager that is needed here. */
export type Locks = Pick<LockManager, 'request' | 'query'>;

/**
 * What only one tab may play at a time: a series per place, and the daily shift, whatever its day.
 * The story and the team are only marked, so that nothing happens to the record behind their backs.
 */
export type NightKind = SettingId | 'daily' | 'story' | 'team';
export const NIGHT_KINDS: readonly NightKind[] = [...SETTING_IDS, 'daily', 'story', 'team'];

export interface NightLock {
  /** Whether some tab is playing a night there right now; null where the browser cannot tell. */
  isHeld(place: NightKind): Promise<boolean | null>;
  /**
   * Claims a place for as long as a night is played. Returns what gives it back, or null
   * when another tab has it. Closing or crashing the tab gives it back as well. Without
   * lock support every claim succeeds.
   */
  claim(place: NightKind): Promise<(() => void) | null>;
}

const nameOf = (place: NightKind): string => `nobetci.night.${place}`;

/** One night per place at a time, across all tabs of this browser. */
export function createNightLock(locks: Locks | undefined): NightLock {
  /** Given back by this tab, but the browser needs a moment. Until then it would count as somebody playing. */
  const leaving = new Map<NightKind, Promise<void>>();
  return {
    async isHeld(place) {
      try {
        if (!locks) return null;
        await leaving.get(place);
        const { held = [] } = await locks.query();
        return held.some((lock) => lock.name === nameOf(place));
      } catch {
        return null;
      }
    },
    async claim(place) {
      const free = (): void => {};
      if (!locks) return free;
      await leaving.get(place);
      return new Promise((decided) => {
        const gone: Promise<void> = locks
          .request(nameOf(place), { ifAvailable: true }, (lock) => {
            if (!lock) return decided(null);
            // The lock lasts until this promise is resolved.
            return new Promise<void>((release) => decided(() => {
              leaving.set(place, gone);
              release();
            }));
          })
          // Not allowed here, as in some embedded pages: play without it.
          .catch(() => decided(free))
          .then(() => void leaving.delete(place));
      });
    },
  };
}

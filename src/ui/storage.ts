import { isFromNewerVersion, parseProfile, serializeProfile, type Profile } from '../meta/profile';

const PROFILE_KEY = 'nobetci.v4';
/** Phase 3 wrote here, and a cached tab of it still may. Read once to carry over, never written. */
const OLD_KEY = 'nobetci.profile';

export interface ProfileStore {
  /** The profile as it is right now, including what other tabs have written. */
  load(): Profile;
  /** Changes the current profile, never an older copy, so tabs cannot undo each other. */
  update(change: (current: Profile) => Profile): void;
  /** A later version of the game has written here. From then on this tab saves nothing. */
  readonly outdated: boolean;
}

/**
 * Storage can be blocked or full (private mode, embedded page). From the first failure
 * on the profile lives in memory only, and the game works without being remembered. The
 * same goes for a page that is older than what is stored: it must not write over it.
 */
export function createProfileStore(storage: () => Pick<Storage, 'getItem' | 'setItem'>): ProfileStore {
  let inMemory: Profile | null = null;
  let outdated = false;

  function load(): Profile {
    if (inMemory) return inMemory;
    try {
      const store = storage();
      const raw = store.getItem(PROFILE_KEY);
      if (isFromNewerVersion(raw)) {
        outdated = true;
        return (inMemory = parseProfile(raw));
      }
      return parseProfile(raw ?? store.getItem(OLD_KEY));
    } catch {
      return (inMemory = parseProfile(null));
    }
  }

  return {
    load,
    update(change) {
      const next = change(load());
      try {
        if (!inMemory) storage().setItem(PROFILE_KEY, serializeProfile(next));
      } catch {
        inMemory = next;
      }
      if (inMemory) inMemory = next;
    },
    get outdated() {
      return outdated;
    },
  };
}

/** Whether a storage event from another tab concerns the profile. A null key means everything was cleared. */
export function touchesProfile(event: StorageEvent): boolean {
  return event.key === PROFILE_KEY || event.key === null;
}

/** `host` has to be the open dialog, if there is one: nothing outside it can be selected. */
export async function copyText(text: string, host: HTMLElement = document.body): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No permission or not a secure context: fall back to the old copy command.
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.readOnly = true;
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  host.append(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

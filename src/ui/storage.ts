import { parseProfile, serializeProfile, type Profile } from '../meta/profile';

const PROFILE_KEY = 'nobetci.profile';
/** Phase 2 keys. Left in place, so going back to the older version loses nothing. */
const PHASE2 = { best: 'nobetci.ofis.best', role: 'nobetci.ofis.role' } as const;

/** Storage can be blocked (private mode, embedded page); the game works without it. */
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function loadProfile(): Profile {
  return parseProfile(read(PROFILE_KEY), { best: read(PHASE2.best), role: read(PHASE2.role) });
}

export function saveProfile(profile: Profile): void {
  try {
    localStorage.setItem(PROFILE_KEY, serializeProfile(profile));
  } catch {
    // Nothing to do: it is just not remembered.
  }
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

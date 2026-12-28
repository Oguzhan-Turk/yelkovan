import { TEAMS, type Team } from '../engine';

/** Phase 1 scores used other rules, so phase 2 keeps its own record. */
const BEST_KEY = 'nobetci.ofis.best';
const ROLE_KEY = 'nobetci.ofis.role';

/** Storage can be blocked (private mode, embedded page); the game works without it. */
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Nothing to do: it is just not remembered.
  }
}

export function loadBest(): number {
  const value = Number(read(BEST_KEY));
  return Number.isFinite(value) ? value : 0;
}

export function saveBest(score: number): void {
  write(BEST_KEY, String(score));
}

export function loadRole(): Team {
  const saved = read(ROLE_KEY);
  return TEAMS.find((t) => t === saved) ?? 'backend';
}

export function saveRole(role: Team): void {
  write(ROLE_KEY, role);
}

export async function copyText(text: string): Promise<boolean> {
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
  document.body.append(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

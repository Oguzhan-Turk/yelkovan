/**
 * Who this tab was in a room, kept so that it can be them again: after a reload, and after it has been closed and the
 * address opened once more. Two tabs are two people: a key that a living tab holds is taken by nobody else, which the
 * browser's locks see to; they go with the tab, however it ends. Without locks only a reload brings one back.
 *
 * The key is a secret. It is never drawn, never in the address and never in a message but our own hello.
 */
export interface Shelf {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
/** The part of `navigator.locks` that is needed. */
export interface Locks {
  request(name: string, options: { ifAvailable?: boolean; signal?: AbortSignal }, hold: (lock: unknown) => Promise<void> | void): Promise<unknown>;
}
export interface KeyRing {
  readonly room: string;
  /** The name of the address, for trying out; empty for the profile's own. A key belongs to one or the other. */
  readonly trial: string;
  /** Of this tab, and of this browser. Reading them may throw where storage is forbidden. */
  readonly tab: () => Shelf;
  readonly browser: () => Shelf;
  readonly locks: Locks | undefined;
  /** A signal that gives up after so long. */
  readonly within?: (ms: number) => AbortSignal;
}
export interface Keys {
  get(): string | null;
  set(key: string): void;
}
interface Kept { readonly room: string; readonly trial: string; readonly key: string }

const NAME = 'nobetci.word.keys';
/** Keys that are remembered, over all rooms, the latest last. */
const MOST = 40;
/** A page that is just being reloaded lets go of its key a moment after the next one asks. */
export const RELOAD_MS = 1500;

function read(shelf: () => Shelf): readonly Kept[] {
  try {
    const all: unknown = JSON.parse(shelf().getItem(NAME) ?? '[]');
    return Array.isArray(all) ? all.filter((k): k is Kept => !!k && typeof k === 'object' && ['room', 'trial', 'key'].every((f) => typeof (k as Record<string, unknown>)[f] === 'string')) : [];
  } catch {
    return [];
  }
}
function write(shelf: () => Shelf, kept: readonly Kept[]): void {
  // Without storage a break makes a new person of us
  try { shelf().setItem(NAME, JSON.stringify(kept.slice(-MOST))); } catch { /* nothing to be done */ }
}

/** Finds the key to come back with, if there is one that nobody holds, and holds it for as long as this tab lives. */
export async function findKeys({ room, trial, tab, browser, locks, within = (ms) => AbortSignal.timeout(ms) }: KeyRing): Promise<Keys> {
  const ours = (k: Kept): boolean => k.room === room && k.trial === trial;
  const hold = (key: string, patient: boolean): Promise<boolean> => new Promise((done) => {
    if (!locks) { done(patient); return; }
    locks.request(`nobetci.word.${key}`, patient ? { signal: within(RELOAD_MS) } : { ifAvailable: true }, (lock) => {
      done(lock !== null);
      // Never let go of: the browser does, with the tab
      return lock === null ? undefined : new Promise<void>(() => {});
    }).catch(() => done(false));
  });

  const own = read(tab).filter(ours).at(-1)?.key ?? null;
  let key: string | null = null;
  // A tab that was duplicated has the key of the first one too, and will not get it
  if (own !== null && (await hold(own, true))) key = own;
  else for (const k of [...read(browser)].reverse()) if (ours(k) && k.key !== own && (await hold(k.key, false))) { key = k.key; break; }
  return {
    get: () => key,
    set(next) {
      const old = key;
      if (next !== old) void hold(next, false);
      key = next;
      const entry: Kept = { room, trial, key: next };
      write(tab, [entry]);
      // One that the room no longer knows is of no use to anybody
      write(browser, [...read(browser).filter((k) => k.key !== next && k.key !== old), entry]);
    },
  };
}

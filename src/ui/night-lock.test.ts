import { describe, expect, it } from 'vitest';
import { createNightLock, type Locks } from './night-lock';

/** One browser's locks, shared by any number of tabs. */
function fakeLocks(): Locks {
  const held = new Set<string>();
  return {
    query: async () => ({ held: [...held].map((name) => ({ name, mode: 'exclusive' as const })), pending: [] }),
    request: (async (name: string, _options: LockOptions, use: (lock: Lock | null) => unknown) => {
      await Promise.resolve();
      if (held.has(name)) return use(null);
      held.add(name);
      try {
        return await use({ name, mode: 'exclusive' });
      } finally {
        held.delete(name);
      }
    }) as LockManager['request'],
  };
}
const settle = () => new Promise((done) => setTimeout(done, 0));

describe('night lock', () => {
  it('lets one tab play and tells the others, until it is given back', async () => {
    const locks = fakeLocks();
    const [a, b] = [createNightLock(locks), createNightLock(locks)];
    expect(await b.isHeld('office')).toBe(false);
    const release = await a.claim('office');
    expect(release).not.toBeNull();
    expect(await b.isHeld('office')).toBe(true);
    expect(await b.claim('office')).toBeNull();
    release!();
    release!();
    await settle();
    expect(await b.isHeld('office')).toBe(false);
    expect(await b.claim('office')).not.toBeNull();
  });

  it('is given back at once for whoever asks from the tab that gives it back', async () => {
    const lock = createNightLock(fakeLocks());
    for (let night = 0; night < 3; night++) {
      const release = await lock.claim('daily');
      expect(await lock.isHeld('daily')).toBe(true);
      release!();
      // Nobody has waited a moment in between
      expect(await lock.isHeld('daily')).toBe(false);
      const again = await lock.claim('daily');
      expect(again).not.toBeNull();
      again!();
      const third = await lock.claim('daily');
      expect(third).not.toBeNull();
      third!();
    }
  });

  it('never stands in the way where the browser has no locks, or refuses them', async () => {
    const refusing = {
      query: () => Promise.reject(new Error('SecurityError')),
      request: (() => Promise.reject(new Error('SecurityError'))) as LockManager['request'],
    };
    for (const locks of [undefined, refusing]) {
      const lock = createNightLock(locks);
      expect(await lock.isHeld('office')).toBeNull();
      expect(await lock.claim('office')).toBeTypeOf('function');
    }
  });
});

import { describe, expect, it } from 'vitest';
import { NEW_PROFILE, type Profile } from '../meta/profile';
import { createProfileStore, touchesProfile } from './storage';

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const count = (p: Profile): number => p.daily?.score ?? 0;
const addOne = (p: Profile): Profile => ({ ...p, daily: { day: 1, streak: 1, score: count(p) + 1 } });

describe('versions of the game on one address', () => {
  const v3 = JSON.stringify({ version: 3, role: 'mobile', nickname: 'Ayşe', badges: ['domino'] });

  it('carries phase 3 over once, and never writes to its key', () => {
    const storage = fakeStorage();
    storage.setItem('nobetci.profile', v3);
    const store = createProfileStore(() => storage);
    expect(store.load()).toMatchObject({ nickname: 'Ayşe', look: 'green', badges: ['domino'] });
    store.update((p) => ({ ...p, nickname: 'Ada' }));
    expect(storage.data.get('nobetci.profile')).toBe(v3);
    // A cached phase 3 tab goes on writing. It reaches nobody.
    storage.setItem('nobetci.profile', JSON.stringify({ version: 3, nickname: 'Eski' }));
    expect(createProfileStore(() => storage).load().nickname).toBe('Ada');
  });

  it('writes nothing over a later version, and says so', () => {
    const storage = fakeStorage();
    const store = createProfileStore(() => storage);
    store.update((p) => ({ ...p, nickname: 'Ada' }));
    expect(store.outdated).toBe(false);
    const later = JSON.stringify({ version: 5, nickname: 'Yarın', story: { night: 9 } });
    storage.setItem('nobetci.v4', later);
    store.update((p) => ({ ...p, sound: { home: 'off', team: 'off' } }));
    expect(storage.data.get('nobetci.v4')).toBe(later);
    expect(store.outdated).toBe(true);
    // The tab itself goes on, for as long as it is open.
    expect(store.load()).toMatchObject({ nickname: 'Yarın', sound: { home: 'off', team: 'off' } });
  });

  it('listens to its own key only', () => {
    const event = (key: string | null) => ({ key }) as StorageEvent;
    expect([event('nobetci.v4'), event(null), event('nobetci.profile'), event('x')].map(touchesProfile)).toEqual([true, true, false, false]);
  });
});

describe('profile store', () => {
  it('never writes an old copy over what another tab saved', () => {
    const shared = fakeStorage();
    const tabA = createProfileStore(() => shared);
    const tabB = createProfileStore(() => shared);
    expect(tabA.load()).toEqual(NEW_PROFILE);

    const daily = { day: 3, streak: 2, score: 900 };
    tabB.update((p) => ({ ...p, badges: ['yoklama'], daily }));
    tabA.update((p) => ({ ...p, look: 'green' }));
    for (const tab of [tabA, tabB]) {
      expect(tab.load()).toEqual({ ...NEW_PROFILE, badges: ['yoklama'], daily, look: 'green' });
    }
  });

  it('remembers in memory when storage is blocked', () => {
    const store = createProfileStore(() => { throw new Error('blocked'); });
    store.update(addOne);
    store.update(addOne);
    expect(count(store.load())).toBe(2);
  });

  it('keeps going from the last state when storage fills up', () => {
    const storage = fakeStorage();
    const store = createProfileStore(() => storage);
    store.update((p) => ({ ...p, daily: { day: 1, streak: 1, score: 5 } }));
    storage.setItem = () => { throw new Error('quota'); };
    store.update(addOne);
    store.update(addOne);
    expect(count(store.load())).toBe(7);
  });
});

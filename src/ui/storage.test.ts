import { describe, expect, it } from 'vitest';
import { NEW_PROFILE } from '../meta/profile';
import { createProfileStore } from './storage';

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe('profile store', () => {
  it('never writes an old copy over what another tab saved', () => {
    const shared = fakeStorage();
    const tabA = createProfileStore(() => shared);
    const tabB = createProfileStore(() => shared);
    expect(tabA.load()).toEqual(NEW_PROFILE);

    const daily = { day: 3, streak: 2, score: 900 };
    tabB.update((p) => ({ ...p, runs: 1, badges: ['yoklama'], daily }));
    tabA.update((p) => ({ ...p, role: 'mobile' }));
    for (const tab of [tabA, tabB]) {
      expect(tab.load()).toEqual({ ...NEW_PROFILE, runs: 1, badges: ['yoklama'], daily, role: 'mobile' });
    }
  });

  it('remembers in memory when storage is blocked', () => {
    const store = createProfileStore(() => { throw new Error('blocked'); });
    store.update((p) => ({ ...p, runs: p.runs + 1 }));
    store.update((p) => ({ ...p, runs: p.runs + 1 }));
    expect(store.load().runs).toBe(2);
  });

  it('keeps going from the last state when storage fills up', () => {
    const storage = fakeStorage();
    const store = createProfileStore(() => storage);
    store.update((p) => ({ ...p, runs: 5 }));
    storage.setItem = () => { throw new Error('quota'); };
    store.update((p) => ({ ...p, runs: p.runs + 1 }));
    store.update((p) => ({ ...p, runs: p.runs + 1 }));
    expect(store.load().runs).toBe(7);
  });
});

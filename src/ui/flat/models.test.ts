import { afterEach, expect, it, vi } from 'vitest';
import { fakeCanvas, type Call } from '../scene/testing';
import { dailyModel, type Day } from './models';

afterEach(() => vi.unstubAllGlobals());

it('tells an open shift, a played one and one walked out of apart', () => {
  vi.stubGlobal('document', { createElement: () => fakeCanvas([]) });
  const painted = (state: Day['state']): string => {
    const calls: Call[] = [];
    const ctx = fakeCanvas(calls).getContext('2d')!;
    dailyModel(ctx, { day: { sign: ['M0 0'], state }, date: 31, now: new Date(2026, 0, 1, 3, 10), windows: [], dress: { look: 'blue' } as never });
    return JSON.stringify(calls);
  };
  expect(new Set([painted('open'), painted('played'), painted('abandoned')]).size).toBe(3);
});

import { describe, expect, it } from 'vitest';
import { ACTIONS, ALARMS, MISLEADING_DETAILS, SERVICES } from './index';
import { createBag, createRng } from './rng';

describe('alarm catalogue', () => {
  it.each(ACTIONS)('%s has at least 12 distinct lines', (action) => {
    expect(new Set(ALARMS[action].map((a) => a.text)).size).toBeGreaterThanOrEqual(12);
  });

  it('has no line shared between categories', () => {
    const all = ACTIONS.flatMap((a) => ALARMS[a].map((t) => t.text));
    expect(new Set(all).size).toBe(all.length);
  });

  it('keeps lines short enough for a card on a phone', () => {
    for (const action of ACTIONS) {
      for (const { text } of ALARMS[action]) expect(text.length, text).toBeLessThanOrEqual(64);
      for (const text of MISLEADING_DETAILS[action]) expect(text.length, text).toBeLessThanOrEqual(36);
    }
  });

  it('uses every service in every category', () => {
    for (const action of ACTIONS) {
      expect(new Set(ALARMS[action].map((a) => a.service)).size).toBe(SERVICES.length);
    }
  });

  it.each(['CPU', 'heap'])('never pairs a misleading %s remark with a line quoting that metric', (metric) => {
    const mentions = (text: string) => text.toLowerCase().includes(metric.toLowerCase());
    for (const hint of ACTIONS) {
      if (!MISLEADING_DETAILS[hint].some(mentions)) continue;
      for (const action of ACTIONS.filter((a) => a !== hint)) {
        expect(ALARMS[action].map((a) => a.text).filter(mentions)).toEqual([]);
      }
    }
  });
});

describe('bag', () => {
  it('uses every item before repeating and never repeats back to back', () => {
    const draw = createBag(createRng(4), [1, 2, 3, 4]);
    const drawn = Array.from({ length: 400 }, draw);
    for (let i = 0; i < 400; i += 4) expect(new Set(drawn.slice(i, i + 4)).size).toBe(4);
    for (let i = 1; i < 400; i++) expect(drawn[i]).not.toBe(drawn[i - 1]);
  });
});

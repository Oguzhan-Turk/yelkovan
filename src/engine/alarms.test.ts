import { describe, expect, it } from 'vitest';
import { parseAlarm } from './alarms';
import { ACTIONS, ALARMS, MISLEADING_DETAILS, TEAMS, type Action } from './index';
import { createBag, createRng } from './rng';

const alarmsFor = (action: Action) => TEAMS.flatMap((team) => ALARMS[team][action]);
const all = ACTIONS.flatMap(alarmsFor);

describe('alarm catalogue', () => {
  it.each(TEAMS.flatMap((team) => ACTIONS.map((action) => ({ team, action }))))(
    '$team/$action has at least 8 distinct lines',
    ({ team, action }) => {
      expect(new Set(ALARMS[team][action].map((a) => a.text)).size).toBeGreaterThanOrEqual(8);
    },
  );

  it('has at least 96 lines, none of them twice', () => {
    expect(all.length).toBeGreaterThanOrEqual(96);
    expect(new Set(all.map((a) => a.text)).size).toBe(all.length);
  });

  it('marks a clue in every line, but never the whole line', () => {
    for (const { text, clue: [start, end] } of all) {
      const clue = text.slice(start, end);
      expect(clue.trim(), text).toBe(clue);
      expect(clue.length, text).toBeGreaterThanOrEqual(5);
      expect(clue.length, text).toBeLessThan(text.length);
    }
  });

  it('parses the marked clue out of a line', () => {
    expect(parseAlarm('web | Sayfa [dondu], yine.')).toEqual({ source: 'web', text: 'Sayfa dondu, yine.', clue: [6, 11] });
    expect(() => parseAlarm('web | Clue yok.')).toThrow();
  });

  it('keeps lines short enough for the panel on a phone', () => {
    for (const { text } of all) expect(text.length, text).toBeLessThanOrEqual(66);
    for (const text of Object.values(MISLEADING_DETAILS).flat()) expect(text.length, text).toBeLessThanOrEqual(38);
  });

  // Why these rules: see MISLEADING_DETAILS. Together they rule out contradictions for every pairing.
  describe('misleading details', () => {
    const otherTime = /^(geçen hafta|geçen ay|haftaya)(?=\s)/i;
    const also = /\s(da|de)(?=[\s.,]|$)/i;
    const isSafe = (detail: string) => otherTime.test(detail) && !also.test(detail);

    it.each(ACTIONS)('hinting at %s: only talk about another time, unrelated to the incident', (hint) => {
      expect(MISLEADING_DETAILS[hint].length).toBeGreaterThan(0);
      expect(MISLEADING_DETAILS[hint].filter((d) => !isSafe(d))).toEqual([]);
    });

    it('share no time with any alarm line', () => {
      const times = /geçen hafta|geçen ay|haftaya/i;
      expect(all.map((a) => a.text).filter((t) => times.test(t))).toEqual([]);
    });

    it('the rule rejects remarks that did contradict or outweigh a clue', () => {
      for (const bad of ['CPU da biraz yüksek.', 'Dün de bir test alarmı ötmüştü.', 'Geçen hafta da release çıkmıştı.']) {
        expect(isSafe(bad), bad).toBe(false);
      }
    });
  });

  it('only talks about new releases when the answer is rollback', () => {
    const release = /release|deploy|yeni sürüm|güncelleme|v\d+\.\d+/i;
    for (const action of ACTIONS.filter((a) => a !== 'rollback')) {
      expect(alarmsFor(action).map((a) => a.text).filter((t) => release.test(t))).toEqual([]);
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

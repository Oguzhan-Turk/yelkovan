import { describe, expect, it } from 'vitest';
import { TEMPER_PULL, type StationVoice, type VoiceAction, type VoiceLine } from '../content/voice';
import { ISLAND_VOICES } from '../content/voice-island';
import { OFFICE_VOICES } from '../content/voice-office';
import { ACTIONS } from '../engine';
import { BY_DAY, CHANGE, KASA, LATELY, SINCE, TEST, jargonIn } from './line-rules';
import { settingById, type SettingId } from './index';

/** The rules in the header of content/voice.ts, as far as they can be checked. */
const PLACES: readonly (readonly [SettingId, Readonly<Record<string, StationVoice>>])[] = [
  ['office', OFFICE_VOICES as Readonly<Record<string, StationVoice>>],
  ['lighthouse', ISLAND_VOICES as Readonly<Record<string, StationVoice>>],
];

/** Words on the keys: in an alarm they would send the hand there. */
const ON_KEYS: Readonly<Record<SettingId, Partial<Record<VoiceAction, RegExp>>>> = {
  office: { scale: KASA, rollback: /(?<!\p{L})(dün(?!ya)|düne)/iu },
  lighthouse: { scale: /yedek/iu, rollback: /(?<!\p{L})eski/iu, ignore: /martı/iu },
};

const plain = (fact: string): string => fact.replace(/[[\]]/g, '');
const clueOf = (fact: string): string => /\[([^\]]*)\]/.exec(fact)?.[1] ?? '';
const small = (text: string): string => text.toLocaleLowerCase('tr').replace(/[.!?…,]/g, '').trim();

describe.each(PLACES)('the voices of %s', (place, voices) => {
  const setting = settingById(place);
  const stations = Object.entries(voices);
  const cells = stations.flatMap(([station, voice]) => ACTIONS.map((action) => ({ name: `${station}/${action}`, voice, action, lines: voice.lines[action] })));
  const all: readonly VoiceLine[] = cells.flatMap((c) => c.lines);
  const facts = (action: VoiceAction) => cells.filter((c) => c.action === action).flatMap((c) => c.lines.map((l) => plain(l.fact)));

  it('are one for every station, with the six tempers dealt out', () => {
    expect(Object.keys(voices).sort()).toEqual(setting.room.stations.map((s) => s.id).sort());
    expect(stations.map(([, v]) => v.temper).sort()).toEqual(Object.keys(TEMPER_PULL).sort());
    for (const { id, name } of setting.room.stations) for (const action of ACTIONS) {
      expect(setting.voices[id]!.lines[action].map((l) => l.alarm.source)).toEqual(voices[id]!.lines[action].map(() => name));
    }
  });

  it('keep to the lengths that fit the device', () => {
    const tooLong = (texts: readonly string[], most: number) => texts.filter((t) => t.length > most);
    expect(tooLong(all.map((l) => l.say), 30)).toEqual([]);
    expect(tooLong(all.map((l) => plain(l.fact)), 60)).toEqual([]);
    expect(tooLong(all.map((l) => l.after), 32)).toEqual([]);
    // Not in the rules, but they are shown in the same place as `after`
    expect(tooLong(stations.flatMap(([, v]) => [...v.wrong, ...v.late]), 32)).toEqual([]);
  });

  it('mark one clue in every fact, never all of it, and say no fact twice', () => {
    for (const { fact } of all) {
      expect(fact, fact).toMatch(/^[^[\]|]*\[[^[\]|]+\][^[\]|]*$/);
      const clue = clueOf(fact);
      expect(clue.trim(), fact).toBe(clue);
      expect(clue.length, fact).toBeGreaterThanOrEqual(4);
      expect(clue.length, fact).toBeLessThan(plain(fact).length);
    }
    expect(new Set(all.map((l) => plain(l.fact))).size).toBe(all.length);
  });

  it('have five lines for each answer: two straight and three in the temper of the station', () => {
    for (const { name, voice, action, lines } of cells) {
      expect(lines, name).toHaveLength(5);
      const sounds = lines.map((l) => l.sounds);
      const pull = TEMPER_PULL[voice.temper];
      if (voice.temper === 'useless') expect(sounds, name).toEqual([null, null, null, null, null]);
      else if (pull === action) expect(sounds, name).toEqual([action, action, action, action, action]);
      else {
        expect(sounds.filter((s) => s === action), name).toHaveLength(2);
        const others = sounds.filter((s) => s !== action).sort();
        expect(others, name).toEqual(voice.temper === 'random' ? ACTIONS.filter((a) => a !== action).sort() : [pull, pull, pull]);
      }
    }
  });

  it('have three words for a wrong answer and two for nobody at all', () => {
    for (const [station, { wrong, late }] of stations) {
      expect(new Set(wrong).size, station).toBe(3);
      expect(new Set(late).size, station).toBe(2);
    }
  });

  it('bring no quotation marks of their own, and do not repeat what gives the fact away', () => {
    const said = [...all.flatMap((l) => [l.say, l.after]), ...stations.flatMap(([, v]) => [...v.wrong, ...v.late])];
    expect(said.filter((t) => /[«»"“”]/.test(t) || t.trim() !== t || t === '')).toEqual([]);
    expect(all.filter((l) => small(l.say).includes(small(clueOf(l.fact)))).map((l) => l.say)).toEqual([]);
  });

  it('talk of something new, or of the day, only where taking it back is right, and of tests only where nothing is wrong', () => {
    const byDay = place === 'lighthouse' ? BY_DAY : null;
    for (const action of ACTIONS) {
      if (action !== 'rollback') expect(facts(action).filter((t) => CHANGE.test(t) || SINCE.test(t) || BY_DAY.test(t)), action).toEqual([]);
      if (action !== 'ignore') expect(facts(action).filter((t) => TEST.test(t)), action).toEqual([]);
    }
    expect(facts('rollback').filter((t) => !LATELY.test(t) && !byDay?.test(t))).toEqual([]);
  });

  it('use the words on the keys only in facts of that key', () => {
    for (const [owner, word] of Object.entries(ON_KEYS[place])) {
      for (const action of ACTIONS) if (action !== owner) expect(facts(action).filter((t) => word.test(t)), `${word} in ${action}`).toEqual([]);
    }
  });

  it('use no banned word', () => {
    expect(jargonIn([...all.flatMap((l) => [l.say, plain(l.fact), l.after]), ...stations.flatMap(([, v]) => [...v.wrong, ...v.late])])).toEqual([]);
    expect(all.map((l) => plain(l.fact)).filter((t) => /servis|eşitleme/i.test(t))).toEqual([]);
  });
});

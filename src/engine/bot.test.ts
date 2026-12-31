import { describe, expect, it } from 'vitest';
import { LIGHTHOUSE } from '../settings/lighthouse';
import { OFFICE } from '../settings/office';
import { REFERENCE_BOT, SLOW_BOT, TRUSTING_BOT, hearingTime, playNight, readingTime, trusts, type BotSkill } from './bot';
import { CONFIG, planNight, temperOf, type Incident, type Setting, type World } from './index';
import { endless } from './testing';

const { lookSeconds } = CONFIG.bluff;

describe('the tempers of the stations', () => {
  it('are fixed for four in each place; the other two say this and that, or nothing', () => {
    const tempers = (setting: Setting) => Object.fromEntries(Object.entries(setting.voices).map(([id, voice]) => [id, temperOf(voice)]));
    expect(tempers(OFFICE)).toEqual({ odeme: 'restart', uygulama: 'rollback', giris: 'scale', 'ana-sayfa': 'ignore', bildirim: null, arama: null });
    expect(tempers(LIGHTHOUSE)).toEqual({ pompa: 'restart', jenerator: 'rollback', iskele: 'scale', fener: 'ignore', duduk: null, telsiz: null });
  });

  it('make a promise: whatever such a station claims against its temper is true', () => {
    for (const setting of [OFFICE, LIGHTHOUSE]) for (const voice of Object.values(setting.voices)) {
      const temper = temperOf(voice);
      if (temper === null) continue;
      for (const [answer, lines] of Object.entries(voice.lines)) for (const { sounds } of lines) if (sounds !== null && sounds !== temper) expect(sounds).toBe(answer);
    }
  });
});

describe('a bot in front of an alarm', () => {
  /** A whole night, and for each answer how far the bot had looked by then. */
  function watch(skill: BotSkill) {
    const p = planNight(OFFICE, { seed: 5, night: 9, tier: 9 });
    const answers: { incident: Incident; looked: number }[] = [];
    playNight(OFFICE, { ...p, config: { ...p.config, ...endless(p.config) } }, { ...skill, errorRate: 0 }, undefined, 0, (world: World) => {
      const act = world.act.bind(world);
      world.act = (action) => {
        answers.push({ incident: world.selected!, looked: world.lookProgress(world.selected!) });
        return act(action);
      };
    });
    return answers;
  }

  it('waits for the fact when it does not know the tempers', () => {
    const answers = watch(SLOW_BOT);
    expect(answers.length).toBeGreaterThan(10);
    for (const { looked } of answers) expect(looked).toBe(1);
  });

  it('that knows them answers at once when a station says something else than it always does, and only then', () => {
    const early = watch(REFERENCE_BOT).filter((a) => a.looked < 1);
    expect(early.length).toBeGreaterThan(3);
    for (const { incident: { station, answer, speech } } of early) {
      expect(speech).toMatchObject({ bluff: false, sounds: answer });
      expect(speech!.sounds).not.toBe(temperOf(OFFICE.voices[station]!));
    }
    expect(trusts('known', 'restart', 'restart')).toBe(false);
    expect(trusts('known', 'scale', null)).toBe(false);
    expect(trusts('known', null, 'restart')).toBe(false);
  });

  it('that trusts everybody never looks where there is something to believe', () => {
    for (const { incident: { speech }, looked } of watch(TRUSTING_BOT)) if (speech && speech.sounds !== null) expect(looked).toBeLessThan(1);
  });

  it('reads the words while it waits, and the fact only when that is there', () => {
    const [say, fact] = ['x'.repeat(20), 'y'.repeat(40)];
    expect(readingTime(0, say, fact, lookSeconds)).toBe(lookSeconds);
    // Whoever reads slowly has not finished with the words by then, and loses nothing
    expect(readingTime(6, say, fact, lookSeconds)).toBeCloseTo(readingTime(6, say, fact, 0));
    expect(readingTime(1.2, null, fact, lookSeconds)).toBe(readingTime(1.2, null, fact, 0));
    expect(hearingTime(1.2, say)).toBeLessThan(readingTime(1.2, say, fact, lookSeconds) / 2);
  });
});

import { describe, expect, it } from 'vitest';
import { FENER_STORY, type StoryNight } from '../content/fener-story';
import { CONFIG, EMPTY_TALLY, Game, parseAlarm, summarizeNight, type GameEvent, type NightRun } from '../engine';
import { IDLE_BOT, REFERENCE_BOT, SLOW_BOT, playNight, playSeries, type BotSkill } from '../engine/bot';
import { nightsSurvived, surprisesFor } from '../engine';
import { LIGHTHOUSE } from '../settings/lighthouse';
import { OFFICE } from '../settings/office';
import { decodeChallenge, encodeChallenge, type Handover } from './challenge';
import {
  NEW_PROFILE, arrivalOf, calmSea, endStory, failStoryNight, finishStoryNight, handOver, handoverOf, isNewcomer, keeperOf, openStory,
  parseProfile, readInherited, readMorning, receiveHandover, unreadMorning, serializeProfile, writeLastLine, type Profile,
} from './profile';
import { MAX_LOG_LENGTH, MAX_RECEIVED, calmOf, offersCalm, storyStep } from './story-state';
import { LAST_NIGHT, STORY_NIGHTS, boatIn, fill, ownLogLine, planStoryNight, storyEntry, storyLabel } from './story';

const run = (over: Partial<NightRun> = {}): NightRun => ({
  seed: 1, night: 1, conditions: [], won: true, elapsed: 120, nightSeconds: 120, clockMinutes: 360, meter: 99_600, score: 5000, bonus: 0,
  bestStreak: 9, rests: 1, chain: 'none', cleanHour: false, closest: null, hourlyScores: [1, 2, 3, 4, 5, 5000], tally: EMPTY_TALLY, calls: [true], ...over,
});
const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

describe('the nights of the story', () => {
  it('are fifteen, in three chapters, numbered through', () => {
    expect(LAST_NIGHT).toBe(15);
    expect(STORY_NIGHTS.map((e) => e.n)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    expect(storyLabel(storyEntry(7))).toBe('Sis · 7. gece');
    expect(STORY_NIGHTS.filter((e) => e.letter).map((e) => e.n)).toEqual([5, 10, 15]);
  });

  it.each(STORY_NIGHTS.map((e) => [e.n, e.night] as const))('night %i opens its calls at the written minute and station, whatever the player does', (n, night: StoryNight) => {
    const plan = planStoryNight(n);
    expect(planStoryNight(n)).toEqual(plan);
    expect(plan.startMeter).toBe(100_000);
    expect(plan.perks).toEqual([]);
    expect(plan.config.highlight.hours).toBe({ 'all-night': 6, 'first-two-hours': 2, none: 0 }[night.underline]);
    expect(plan.conditions).toHaveLength(night.weather.length);
    for (const play of ['idle', 'perfect', 'wrong'] as const) {
      const game = new Game({ ...plan, config: { ...plan.config, meter: { ...plan.config.meter, floor: -1e9 } } });
      const seen: { at: number; event: Extract<GameEvent, { type: 'spawn' }> }[] = [];
      const cost = new Map<string, number>();
      while (game.status === 'playing') {
        const events = game.tick(0.05);
        if (play !== 'idle') for (const i of [...game.incidents]) events.push(...game.act(i.id, play === 'perfect' ? i.answer : i.answer === 'restart' ? 'ignore' : 'restart'));
        for (const e of events) {
          if (e.type === 'spawn' && e.incident.call) seen.push({ at: game.elapsed, event: e });
          if (e.type === 'resolve' && e.incident.call) cost.set(e.incident.alarm.text, e.cost);
        }
      }
      expect(seen.map((s) => [s.event.incident.station, s.event.incident.alarm])).toEqual(night.calls.map((c) => [c.station, parseAlarm(c.line)]));
      seen.forEach((s, i) => expect(Math.abs(s.at - minutes(night.calls[i]!.clock) / 3)).toBeLessThan(0.11));
      for (const c of night.calls) if (c.free || play === 'perfect') expect(cost.get(parseAlarm(c.line).text)).toBe(0);
      for (const c of night.calls) if (!c.free && play !== 'perfect') expect(cost.get(parseAlarm(c.line).text)).toBeGreaterThan(0);
    }
  });

  it('are honest for three nights, and then less so with every chapter', () => {
    const rates = STORY_NIGHTS.map(({ n }) => planStoryNight(n).config.bluff.rate);
    expect(rates.map((r) => r.toFixed(2)).join(' ')).toBe('0.00 0.00 0.00 0.33 0.33 0.50 0.50 0.50 0.50 0.50 0.67 0.67 0.67 0.67 0.67');
    for (const { n } of STORY_NIGHTS) expect(planStoryNight(n).script.entries.some((e) => e.speech.bluff), `night ${n}`).toBe(n >= 4);
  });

  it('teach all four actions by the second night', () => {
    expect(planStoryNight(1).config.hours[0]!.unlocks).toEqual(['restart', 'ignore']);
    expect(planStoryNight(2).config.hours[0]!.unlocks).toHaveLength(4);
    expect(planStoryNight(2).script.entries.some((e) => e.answer === 'rollback')).toBe(true);
  });

  it('a calmer sea leaves more time at first, and then costs less with every failure; the script stays', () => {
    const [plain, gentle] = [planStoryNight(14), planStoryNight(14, 0)];
    expect(gentle.script).toEqual(plain.script);
    expect(gentle.config.hours[2]!.incidentDuration / plain.config.hours[2]!.incidentDuration).toBeCloseTo(1.2);
    expect(gentle.config.meter).toEqual(plain.config.meter);
    const third = planStoryNight(14, 3);
    expect(third.script).toEqual(plain.script);
    expect(third.config.hours).toEqual(gentle.config.hours);
    expect(third.config.meter.cost).toEqual({ wrong: 6, needless: 4, timeout: 9 });
  });

  it('show Poyraz when it passes, not when it does not, and in trouble on the last night', () => {
    expect(STORY_NIGHTS.map((e) => boatIn(e.n))).toEqual([
      'passes', 'passes', 'passes', 'passes', 'passes', 'passes', 'passes', 'absent', 'passes', 'passes', 'passes', 'passes', 'passes', 'passes', 'adrift',
    ]);
  });
});

describe('the player’s own line', () => {
  const { ownLog } = FENER_STORY;
  const usual = storyEntry(1).night.calls[0]!.log;

  it('begins with the night and its weather, then what the call came to', () => {
    expect(ownLogLine(1, run(), 0)).toBe(`1. gece. Açık. Işık yandı. ${usual.right}`);
    expect(ownLogLine(1, run({ calls: [false] }), 0)).toBe(`1. gece. Açık. Işık yandı. ${usual.other}`);
    expect(ownLogLine(10, run(), 0)).toMatch(/^10\. gece\. Sis ve fırtına\. Işık yandı\. 03:17, beş tekne ışığa baktı\. Işık yetti\.$/);
    expect(ownLogLine(7, run(), 0)).toMatch(/^7\. gece\. Sis, deniz kalabalık\./);
  });

  it('has a phrase for the weather of every night', () => {
    for (const { n, night } of STORY_NIGHTS) {
      expect(Object.keys(ownLog.weather)).toContain(night.weather.join('+') || 'clear');
      expect(ownLogLine(n, run({ calls: night.calls.map(() => true) }), 0)).not.toMatch(/[{}]/);
    }
  });

  it('tells all five calls of the last night, each by how it went', () => {
    const { calls } = storyEntry(15).night;
    const line = ownLogLine(15, run({ calls: [true, false, true, false, true] }), 0);
    expect(line).toBe(['15. gece. Sis ve fırtına. Işık yandı.', ...calls.map((c, i) => (i % 2 ? c.log.other : c.log.right))].join(' '));
  });

  it('ends with at most one detail, the first that fits', () => {
    const end = (over: Partial<NightRun>, failed = 0) => ownLogLine(1, run(over), failed).split(usual.right)[1]!.trim();
    const missed = { ...EMPTY_TALLY, missedAt: { pompa: 4, fener: 1 } };
    expect(end({ meter: 100_000 }, 2)).toBe('Bu geceyi 3. kez yaşadım gibi geldi.');
    expect(end({ meter: 100_000 }, 1)).toBe(ownLog.details.flawless);
    expect(end({ meter: 99_199, tally: missed })).toBe(ownLog.details.close);
    expect(end({ meter: 99_200, tally: missed, rests: 5 })).toBe('Pompa 4 kez canımı sıktı.');
    expect(end({ tally: { ...EMPTY_TALLY, missedAt: { duduk: 2 } }, rests: 3 })).toBe('3 çay.');
    expect(end({ rests: 2 })).toBe('');
  });

  it('is written from a night that was really played', () => {
    const world = playNight(LIGHTHOUSE, planStoryNight(1), { ...REFERENCE_BOT, errorRate: 0 });
    const summary = summarizeNight(world);
    expect(summary.calls).toEqual([true]);
    expect(ownLogLine(1, summary, 0)).toContain(usual.right);
  });

  it('counts leaving a call alone as listening, where that is what the note says', () => {
    for (const { n, night } of STORY_NIGHTS) {
      const { calls } = summarizeNight(playNight(LIGHTHOUSE, { ...planStoryNight(n), config: { ...planStoryNight(n).config, meter: { ...planStoryNight(n).config.meter, floor: -1e9 } } }, IDLE_BOT));
      expect(calls, `night ${n}`).toEqual(night.calls.map((c) => c.free && c.answer === 'ignore'));
    }
    expect(ownLogLine(1, summarizeNight(playNight(LIGHTHOUSE, planStoryNight(1), IDLE_BOT)), 0)).toContain(usual.right);
    // Answering it with anything else is not listening
    const plan = planStoryNight(1);
    const world = playNight(LIGHTHOUSE, { ...plan, config: { ...plan.config, meter: { ...plan.config.meter, floor: -1e9 } } }, { ...REFERENCE_BOT, errorRate: 1 });
    expect(summarizeNight(world).calls).toEqual([false]);
    expect(ownLogLine(1, summarizeNight(world), 0)).toContain(usual.other);
  });

  it('fills placeholders once, never those inside a value', () => {
    expect(fill('{a} {b} {c}', { a: '{b}', b: '$& $1' })).toBe('{b} $& $1 {c}');
  });
});

describe('the story in the profile', () => {
  const link: Handover = { kind: 'handover', line: 'Çay demliğin altında.', name: 'Ada', n: 4 };
  const calls = (n: number) => storyEntry(n).night.calls.map(() => true);
  /** Lives through the nights up to and including `n`. */
  const until = (n: number, start: Profile = openStory(NEW_PROFILE)): Profile => {
    let profile = start;
    for (let i = profile.story.night; i <= n; i++) profile = finishStoryNight(profile, i, run({ calls: calls(i) }))!.profile;
    return profile;
  };

  it('moves on night by night, writes the logbook and survives being stored', () => {
    expect(isNewcomer(openStory(NEW_PROFILE))).toBe(false);
    const profile = until(3);
    expect(profile.story).toMatchObject({ night: 4, fails: 0 });
    expect(profile.story.logs).toHaveLength(3);
    expect(parseProfile(serializeProfile(profile))).toEqual(profile);
    expect(JSON.parse(serializeProfile(profile)).places.lighthouse.story.night).toBe(4);
  });

  it('loses nothing when the light goes out', () => {
    const before = until(3);
    let profile = before;
    for (let i = 0; i < 3; i++) profile = failStoryNight(profile, 4);
    expect(profile.story).toEqual({ ...before.story, fails: 3 });
    const { profile: after, line } = finishStoryNight(profile, 4, run())!;
    expect(line).toContain('Bu geceyi 4. kez yaşadım gibi geldi.');
    expect(after.story).toMatchObject({ night: 5, fails: 0 });
    expect(finishStoryNight(profile, 4, run({ won: false }))).toBeNull();
  });

  it('offers the calmer sea after the second failure and every one after, and keeps it until the night is passed', () => {
    let profile = until(3);
    const offered: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      expect(calmSea(profile, 4) === profile).toBe(!offersCalm(profile.story));
      profile = failStoryNight(profile, 4);
      offered.push(offersCalm(profile.story));
    }
    expect(offered).toEqual([false, true, true, true]);
    expect(calmOf(profile.story)).toBeNull();
    profile = parseProfile(serializeProfile(calmSea(profile, 4)));
    expect(calmOf(profile.story)).toBe(0);
    expect(offersCalm(profile.story)).toBe(false);
    profile = parseProfile(serializeProfile(failStoryNight(failStoryNight(profile, 4), 4)));
    expect(calmOf(profile.story)).toBe(2);
    // Another tab is at a later night: nothing to accept here any more
    expect(calmSea(failStoryNight(failStoryNight(until(4), 5), 5), 4).story.calmFrom).toBeNull();
    const { story } = finishStoryNight(profile, 4, run())!.profile;
    expect(story).toMatchObject({ night: 5, fails: 0, calmFrom: null });
  });

  it('keeps a morning until it has been read, with its line, its letter and its badges', () => {
    const { profile, line, earned } = finishStoryNight(until(4), 5, run())!;
    expect(earned.map((b) => b.id)).toContain('fener-devir');
    const stored = parseProfile(serializeProfile(profile));
    expect(storyStep(stored.story)).toBe('morning');
    expect(unreadMorning(stored)).toMatchObject({ n: 5, line });
    expect(unreadMorning(stored)!.earned.map((b) => b.id)).toEqual(earned.map((b) => b.id));
    expect(readMorning(stored, 4)).toBe(stored);
    const read = readMorning(stored, 5);
    expect(unreadMorning(read)).toBeNull();
    expect(storyStep(read.story)).toBe('evening');
  });

  it('knows what comes next: morning, then a waiting note, then the ending', () => {
    let profile = receiveHandover(until(15), link);
    const steps: string[] = [];
    const next = (change: (p: Profile) => Profile) => { steps.push(storyStep(profile.story)); profile = change(profile); };
    next((p) => readMorning(p, 15));
    next(readInherited);
    next((p) => endStory(p).profile);
    next((p) => p);
    expect(steps).toEqual(['morning', 'note', 'ending', 'logbook']);
    expect(storyStep(NEW_PROFILE.story)).toBe('opening');
  });

  it('never replaces the last line with nothing', () => {
    const { placeholder } = FENER_STORY.ending.lastLine;
    const due = until(15);
    expect(writeLastLine(due, ' \u200B ').story.lastLine).toBe(placeholder);
    const own = writeLastLine(due, 'Benim satırım.');
    for (const nothing of ['', '   ', '\u200B\u2060', '\n']) expect(writeLastLine(own, nothing).story.lastLine).toBe('Benim satırım.');
    expect(writeLastLine(own, 'Yenisi.').story.lastLine).toBe('Yenisi.');
  });

  it('is safe with two tabs: a night is written down once', () => {
    const profile = until(4);
    expect(finishStoryNight(profile, 4, run())).toBeNull();
    expect(failStoryNight(profile, 4)).toBe(profile);
  });

  it('gives a badge per chapter, one for a night without a loss, and one for the end', () => {
    const earned = (p: Profile) => p.badges.filter((b) => b.startsWith('fener-'));
    expect(earned(until(4))).toEqual([]);
    expect(earned(until(5))).toEqual(['fener-devir']);
    expect(earned(until(15))).toEqual(['fener-devir', 'fener-sis', 'fener-poyraz']);
    expect(finishStoryNight(openStory(NEW_PROFILE), 1, run({ meter: 100_000 }))!.earned.map((b) => b.id)).toContain('fener-temiz');
    // What the weather brings is no surprise here
    expect(until(15).surprisesSeen).toEqual([]);
  });

  it('ends only after the last night, once, and can then be handed over', () => {
    expect(endStory(until(14)).profile.story.ended).toBe(false);
    const due = until(15);
    expect(storyStep(readMorning(due, 15).story)).toBe('ending');
    expect(handoverOf(writeLastLine(due, 'Erken.'), 'Ada')).toBeNull();
    const { profile, earned } = endStory(writeLastLine(due, '  Işık sönmesin.\n '));
    expect(earned.map((b) => b.id)).toEqual(['fener-yandi']);
    expect(endStory(profile).earned).toEqual([]);
    expect(parseProfile(serializeProfile(profile))).toEqual(profile);
    const link = handoverOf(profile, 'Ada')!;
    expect(link).toEqual({ kind: 'handover', line: 'Işık sönmesin.', name: 'Ada', n: 1 });
    const over = handOver(profile, link);
    expect(over.earned.map((b) => b.id)).toEqual(['fener-devretti']);
    // The player's own link does nothing to them
    expect(receiveHandover(over.profile, link)).toBe(over.profile);
    expect(handoverOf(writeLastLine(profile, 'Yeni satır.'), '')!.line).toBe('Yeni satır.');
  });

  it('passes from keeper to keeper by link', () => {
    const decoded = decodeChallenge(encodeChallenge(link));
    const profile = receiveHandover(NEW_PROFILE, decoded.status === 'ok' && decoded.challenge.kind === 'handover' ? decoded.challenge : link);
    expect(profile.story).toMatchObject({ inherited: { line: link.line, name: 'Ada', n: 4 }, inheritedRead: false });
    expect(keeperOf(profile.story)).toBe(5);
    expect(keeperOf(NEW_PROFILE.story)).toBe(1);
    expect(keeperOf({ ...profile.story, inherited: { ...link, n: 9999 } })).toBe(9999);
    const lived = finishStoryNight(readInherited(openStory(profile)), 1, run())!;
    expect(lived.earned.map((b) => b.id)).toContain('fener-devraldi');
    const done = endStory(writeLastLine(until(15, lived.profile), 'Sıra sende.')).profile;
    expect(handoverOf(done, '')).toMatchObject({ n: 5, name: '' });
  });

  it('keeps later links as notes without changing who came before', () => {
    const first = receiveHandover(NEW_PROFILE, link);
    expect(receiveHandover(first, link)).toBe(first);
    const second = receiveHandover(first, { ...link, line: 'Başka biri.', n: 9 });
    expect(second.story.inherited!.n).toBe(4);
    expect(second.story.received.map((r) => r.line)).toEqual(['Başka biri.']);
    const finished = endStory(until(15)).profile;
    const noted = receiveHandover(receiveHandover(finished, link), link);
    expect(noted.story).toMatchObject({ inherited: null, received: [{ line: link.line, name: 'Ada', n: 4 }] });
    expect(keeperOf(noted.story)).toBe(1);
  });

  it('says what opening a link came to', () => {
    const open = (p: Profile, l = link) => arrivalOf(p, receiveHandover(p, l));
    expect(open(NEW_PROFILE)).toBe('waiting');
    const waiting = receiveHandover(NEW_PROFILE, link);
    expect(isNewcomer(waiting)).toBe(false);
    expect(open(waiting)).toBe('waiting');
    expect(open(readInherited(openStory(waiting)))).toBe('known');
    const other = { ...link, line: 'Başka biri.' };
    expect(open(waiting, other)).toBe('added');
    expect(open(receiveHandover(waiting, other), other)).toBe('waiting');
    const finished = endStory(until(15)).profile;
    expect(open(finished)).toBe('added');
    expect(open(receiveHandover(finished, link))).toBe('known');
  });

  it('keeps no more than the latest notes, and reads none that was tampered with as it is', () => {
    let profile = endStory(until(15)).profile;
    for (let n = 1; n <= MAX_RECEIVED + 5; n++) profile = receiveHandover(profile, { ...link, n });
    expect(profile.story.received.map((r) => r.n)).toEqual(Array.from({ length: MAX_RECEIVED }, (_, i) => i + 6));
    const { story } = parseProfile(JSON.stringify({
      version: 4,
      places: { lighthouse: { story: {
        logs: ['x'.repeat(5000)], lastLine: ` a\n${'b'.repeat(200)}`,
        inherited: { line: 'Bir\niki \u202Eüç', name: ' Ada\u200B ', n: -4 },
        received: Array.from({ length: 200 }, (_, i) => ({ line: 'y'.repeat(300), name: 'n'.repeat(300), n: i + 1 })),
      } } },
    }));
    expect(story.logs[0]).toHaveLength(MAX_LOG_LENGTH);
    expect(story.lastLine).toHaveLength(80);
    expect(story.lastLine).not.toContain('\n');
    expect(story.inherited).toEqual({ line: 'Bir iki üç', name: 'Ada', n: 1 });
    expect(story.received).toHaveLength(MAX_RECEIVED);
    expect(story.received[0]!.line).toHaveLength(80);
    expect(story.received[0]!.name.length).toBeLessThan(30);
  });

  it('repairs a damaged story without inventing progress', () => {
    const read = (story: unknown) => parseProfile(JSON.stringify({ version: 4, places: { lighthouse: { story } } })).story;
    for (const bad of [null, 5, 'x', [], { logs: 'x' }, { ended: true, night: 16 }]) expect(read(bad)).toEqual(NEW_PROFILE.story);
    expect(read({ night: 12, logs: ['bir', 5, 'iki'], fails: -3, lastLine: 7, inherited: { line: 3 }, received: [null, { line: 'x', n: 'a' }] })).toEqual({
      ...NEW_PROFILE.story, opened: true, night: 3, logs: ['bir', 'iki'], received: [{ line: 'x', name: '', n: 1 }],
    });
    expect(read({ logs: Array(40).fill('x') }).night).toBe(16);
    const two = { logs: ['bir', 'iki'], fails: 3 };
    for (const calmFrom of [0, 1, 4, -2, 'x', 2.5, null]) expect(read({ ...two, calmFrom }).calmFrom, String(calmFrom)).toBeNull();
    expect(read({ ...two, calmFrom: 2 }).calmFrom).toBe(2);
    for (const morning of [5, {}, { n: 1, badges: [] }, { n: 3, badges: [] }, { n: '2' }]) expect(read({ ...two, morning }).morning).toBeNull();
    expect(read({ ...two, morning: { n: 2, badges: ['a', 5] } }).morning).toEqual({ n: 2, badges: ['a'] });
  });
});

/** Guards the targets in docs/game-design-faz-5.md against careless balance changes. */
describe('balance', () => {
  const wins = (n: number, skill: BotSkill, tries = 60) => {
    const plan = planStoryNight(n);
    let won = 0;
    for (let i = 0; i < tries; i++) if (playNight(LIGHTHOUSE, plan, skill, 0.05, i + 1).game.status === 'won') won += 1;
    return won / tries;
  };

  it('a slow reader needs three tries at most on average, and none extra in the first chapter', () => {
    for (const { n } of STORY_NIGHTS) expect(1 / wins(n, SLOW_BOT), `night ${n}`).toBeLessThanOrEqual(n <= 5 ? 1.06 : 3);
  }, 60_000);

  it('nobody is stuck: with the calmer sea every night is passed within six tries, even with folded arms', () => {
    const readers: BotSkill[] = [...[0, 2.5, 4, 6].map((readSeconds) => ({ ...REFERENCE_BOT, readSeconds })), { ...REFERENCE_BOT, errorRate: 1 }, IDLE_BOT];
    for (const skill of readers) {
      for (const { n } of STORY_NIGHTS) {
        for (let luck = 0; luck < 2; luck++) {
          let tries = 1;
          // Declined nothing: two plain tries, then the calmer sea
          while (tries < 7 && playNight(LIGHTHOUSE, planStoryNight(n, tries <= 2 ? null : tries - 3), skill, 0.05, luck * 10 + tries).game.status !== 'won') tries += 1;
          expect(tries, `night ${n}, ${skill.readSeconds} s, errors ${skill.errorRate}`).toBeLessThanOrEqual(6);
        }
      }
    }
  }, 60_000);

  it('a quick reader gets through almost every night at once', () => {
    for (const { n } of STORY_NIGHTS) expect(wins(n, REFERENCE_BOT, 30), `night ${n}`).toBeGreaterThanOrEqual(0.9);
  }, 60_000);

  it('the endless winter is as hard as the office', () => {
    const median = (skill: BotSkill) => {
      const nights = Array.from({ length: 120 }, (_, i) => nightsSurvived(playSeries(LIGHTHOUSE, i * 7919 + 1, skill))).sort((a, b) => a - b);
      return nights[60]!;
    };
    expect(median(REFERENCE_BOT)).toBeGreaterThanOrEqual(8);
    expect(median(REFERENCE_BOT)).toBeLessThanOrEqual(10);
    expect(median(SLOW_BOT)).toBeGreaterThanOrEqual(4);
    expect(median(SLOW_BOT)).toBeLessThanOrEqual(5);
  }, 120_000);
});

it('two conditions come together on the island, late enough and only as pairs that fit', () => {
  const pairs = new Set<string>();
  let single = 0;
  for (let seed = 0; seed < 300; seed++) {
    for (let night = 1; night <= 20; night++) {
      const kinds = surprisesFor(LIGHTHOUSE, seed, night);
      if (kinds.length === 1) single += 1;
      if (kinds.length === 2) {
        expect(night).toBeGreaterThanOrEqual(CONFIG.surprises.pairsFromNight);
        pairs.add([...kinds].sort().join('+'));
      }
      expect(surprisesFor(OFFICE, seed, night).length).toBeLessThanOrEqual(1);
    }
  }
  expect([...pairs].sort()).toEqual(['dark+mix-scale', 'dark+storm']);
  expect(single).toBeGreaterThan(0);
});

import { describe, expect, it } from 'vitest';
import { EMPTY_TALLY, createRng, currentOffer, type NightRun } from '../engine';
import { pick, type Rng } from '../engine/rng';
import { settingById, type SettingId } from '../settings';
import { BADGES } from './badges';
import { MAX_BUILDINGS, MAX_LEFT, type KnownBuilding } from './buildings';
import type { DailyChallenge } from './challenge';
import { dailyStatus } from './daily';
import { HOME_SECRET_IDS } from './home-secrets';
import { mergeProfiles } from './merge';
import {
  NEW_PROFILE, beginDaily, bookNight, endStory, enterNight, failStoryNight, findSecret, forgetBuilding, receiveChallenge, settleBadges, finishDaily, finishStoryNight, finishTeamGame, openSeries, openStory, parseProfile,
  readMorning, receiveHandover, rememberLink, rememberBuilding, saveMeter, serializeProfile, settleAbandoned, withPlayerId, writeLastLine, type Profile, type SavedSeries,
} from './profile';
import { LAST_NIGHT, storyEntry } from './story';
import { NEW_STORY } from './story-state';
import { NOTHING_CHOSEN } from './wardrobe';

const TODAY = 40;
const merge = (own: Profile, incoming: Profile, today = TODAY): Profile => mergeProfiles(own, incoming, today);
/** As it comes back from the storage, which puts badges in their own order. */
const stored = (profile: Profile): Profile => parseProfile(serializeProfile(profile));
const at = (place: SettingId, change: Partial<Profile['places'][SettingId]>, profile = NEW_PROFILE): Profile =>
  ({ ...profile, places: { ...profile.places, [place]: { ...profile.places[place], ...change } } });
const run = (over: Partial<NightRun> = {}): NightRun => ({
  seed: 1, night: 1, conditions: [], won: true, elapsed: 120, nightSeconds: 120, clockMinutes: 360, meter: 99_600, score: 5000, bonus: 0, bestStreak: 9, rests: 1,
  chain: 'none', cleanHour: false, closest: null, hourlyScores: [1, 2, 3, 4, 5, 5000], tally: EMPTY_TALLY, calls: [], ...over,
});
const running = (seed: number, night: number, phase: 'morning' | 'night' = 'morning'): SavedSeries => ({
  series: {
    ...openSeries(NEW_PROFILE, 'office', seed).places.office.saved!.series, night, phase,
    nights: Array.from({ length: night - 1 }, () => ({ score: 1, meter: 99_500, solved: 1, missed: 0, clockMinutes: 360, abandoned: false })),
  },
  rival: null, earned: [],
});

describe('a player who goes on after having made a link', () => {
  /** Something that can happen to a player, on this day. Everything goes through the rules of the game. */
  function live(profile: Profile, day: number, rng: Rng): Profile {
    const place = pick(rng, ['office', 'lighthouse'] as const);
    const won = rng() < 0.7;
    const { saved } = profile.places[place];
    const { story } = profile;
    switch (Math.floor(rng() * 10)) {
      case 0: {
        const { profile: begun, shift } = beginDaily(profile, { day, today: day, rival: null });
        return rng() < 0.7 ? finishDaily(begun, run({ won, score: Math.floor(rng() * 9000) }), shift).profile : begun;
      }
      case 1:
        return saved ? profile : openSeries(profile, place, Math.floor(rng() * 4));
      case 2:
      case 3: {
        if (!saved) return profile;
        if (saved.series.phase === 'night') return settleAbandoned(profile, place)!.profile;
        const [perk] = currentOffer(settingById(place), saved.series);
        const { profile: playing, series } = enterNight(profile, place, saved.series, perk ?? null)!;
        if (rng() < 0.3) return saveMeter(playing, place, series, 99_400);
        return bookNight(playing, place, series, run({ won, meter: won ? 99_700 : 98_900, night: series.night }))!.profile;
      }
      case 4:
      case 5: {
        if (story.ended) return profile;
        if (!story.opened) return openStory(profile);
        if (story.morning) return readMorning(profile, story.morning.n);
        if (story.night > LAST_NIGHT) return endStory(writeLastLine(profile, 'Çay demliğin altında.')).profile;
        const n = story.night;
        return won ? finishStoryNight(profile, n, run({ calls: storyEntry(n).night.calls.map(() => rng() < 0.5) }))!.profile : failStoryNight(profile, n);
      }
      case 6:
        return finishTeamGame(profile, { fingerprint: `g${Math.floor(rng() * 40)}`, day, full: won, solo: day % 3 === 0, watched: false, played: true, wentDown: false, guestChain: false }).profile;
      case 9: {
        const building = { id: String(Math.floor(rng() * 10)).repeat(64), name: 'Sis Han' };
        if (rng() < 0.2) return forgetBuilding(profile, building.id, day);
        return rememberBuilding(withPlayerId(profile, Math.floor(rng() * 1e9).toString(16).padStart(32, '0')), rng() < 0.6 ? { ...building, day } : building, day);
      }
      case 7:
        return receiveHandover(profile, { kind: 'handover', line: `satır ${Math.floor(rng() * 30)}`, name: '', n: 2 });
      default:
        if (rng() < 0.3) return receiveChallenge(profile, { kind: 'daily', day: 1 + Math.floor(rng() * 5), name: 'Ada', look: 'pink', score: 5 } as DailyChallenge, day);
        return rememberLink(profile, { kind: 'handover', line: `benim ${Math.floor(rng() * 60)}`, name: '', n: 1 });
    }
  }
  /** A whole life, moment by moment. */
  function lifeOf(seed: number, from = NEW_PROFILE, steps = 160): { readonly day: number; readonly profile: Profile }[] {
    const rng = createRng(seed);
    let profile = from;
    return Array.from({ length: steps }, (_, i) => {
      const day = 1 + Math.floor(i / 5);
      profile = live(profile, day, rng);
      return { day, profile: stored(profile) };
    });
  }
  /** The link may still know when a building was played in that was taken off the list and entered again since. */
  const weekless = (profile: Profile): Profile => ({ ...profile, buildings: profile.buildings.map((b) => ({ ...b, week: null })) });
  const LIVES = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => lifeOf(seed));

  it('really lives through everything there is', () => {
    const ends = LIVES.map((l) => l.at(-1)!.profile);
    expect(ends.some((p) => p.story.ended)).toBe(true);
    expect(ends.every((p) => p.daily !== null && p.team.games > 0)).toBe(true);
    expect(ends.some((p) => p.places.office.finished > 2)).toBe(true);
    expect(LIVES.flat().some(({ profile: p }) => p.places.office.saved?.series.phase === 'night')).toBe(true);
  });

  it('loses nothing and gets nothing back by opening any earlier link', () => {
    for (const life of LIVES) for (let now = 0; now < life.length; now += 7) for (let then = now % 5; then <= now; then += 5) {
      const { profile, day } = life[now]!;
      const after = stored(merge(profile, life[then]!.profile, day));
      expect(weekless(after), `${then} into ${now}`).toEqual(weekless(profile));
    }
  });

  it('catches up on a device left behind at any point', () => {
    for (const life of LIVES) for (let now = 6; now < life.length; now += 13) {
      const { profile, day } = life[now]!;
      const caughtUp = stored(merge(life[Math.floor(now / 3)]!.profile, profile, day));
      expect(caughtUp.story).toEqual(profile.story);
      expect(caughtUp.badges).toEqual(profile.badges);
      expect(caughtUp.daily).toEqual(profile.daily);
      const plain = ({ team, places: { office } }: Profile) => [{ ...team, counted: [...team.counted].sort() }, { ...office, ended: [...office.ended].sort(), saved: null }];
      expect(plain(caughtUp)).toEqual(plain(profile));
      for (const key of ['sentLinks', 'sentAt', 'buildings', 'leftBuildings', 'challenge', 'playerId'] as const) expect(weekless(caughtUp)[key], key).toEqual(weekless(profile)[key]);
    }
  });

  it('comes to the same from both sides, and is no further by doing it twice, after two lives on two devices', () => {
    for (const [i, life] of LIVES.entries()) {
      const { profile: a, day } = lifeOf(100 + i, life[30]!.profile, 60).at(-1)!;
      const { profile: b } = lifeOf(200 + i, life[30]!.profile, 60).at(-1)!;
      const [ab, ba] = [stored(merge(a, b, day)), stored(merge(b, a, day))];
      expect(stored(merge(ab, b, day))).toEqual(ab);
      expect(stored(merge(ab, a, day))).toEqual(ab);
      for (const p of [a, b]) for (const m of [ab, ba]) {
        expect(m.badges).toEqual(expect.arrayContaining([...p.badges]));
        expect(m.surprisesSeen).toEqual(expect.arrayContaining([...p.surprisesSeen]));
        expect(m.story.night).toBeGreaterThanOrEqual(p.story.night);
        expect(m.story.logs.length).toBe(m.story.night - 1);
        if (p.story.ended) expect(m.story.ended).toBe(true);
        for (const id of ['office', 'lighthouse'] as const) for (const key of ['bestNights', 'bestScore', 'finished'] as const) expect(m.places[id][key]).toBeGreaterThanOrEqual(p.places[id][key]);
        for (const key of ['games', 'full', 'watched'] as const) expect(m.team[key]).toBeGreaterThanOrEqual(p.team[key]);
        if (dailyStatus(p.daily, day) !== 'open') expect(dailyStatus(m.daily, day)).not.toBe('open');
      }
      expect(ab.badges).toEqual(ba.badges);
      expect(ab.daily).toEqual(ba.daily);
      expect(ab.story.logs.length).toBe(ba.story.logs.length);
    }
  });
});

describe('two records of one player', () => {
  it('that are the same come to the same', () => {
    const odd: Profile = {
      ...at('office', { saved: running(5, 3), bestNights: 4, ended: [5, 5, 9], endedAt: [0, 1, 2] }), nickname: '', look: 'sand', badges: BADGES.map((b) => b.id), sentLinks: ['aaaaaaa'], sentAt: [4],
      unknown: { ...NEW_PROFILE.unknown, fields: { later: 1 }, badges: ['sonraki'], placeFields: { office: { x: 1 } } },
    };
    for (const profile of [NEW_PROFILE, odd]) expect(merge(profile, profile)).toEqual(profile);
  });

  it('bring a whole record to a new device', () => {
    const old: Profile = {
      ...at('office', { saved: running(5, 3), bestNights: 4, finished: 2, ended: [1, 2], endedAt: [0, 1] }), nickname: 'Ayşe', look: 'pink', wear: { ...NOTHING_CHOSEN, head: 'crown' },
      badges: ['ekip-ilk', 'on-bes-gece'], daily: { day: TODAY, streak: 4, score: null }, partsSeen: 2, bluffsTold: true,
      story: { ...NEW_STORY, opened: true, night: 3, logs: ['bir', 'iki'], inherited: { line: 'x', name: 'Ada', n: 3 } },
    };
    expect(merge(NEW_PROFILE, old)).toEqual(old);
  });

  it('have the places of the home lit when either of them has', () => {
    for (const [own, incoming] of [[true, false], [false, true], [true, true], [false, false]] as const) {
      expect(merge({ ...NEW_PROFILE, placesLit: own }, { ...NEW_PROFILE, placesLit: incoming }).placesLit).toBe(own || incoming);
    }
  });

  it('keep the name and the clothes of this device, and take only what was never chosen here', () => {
    const own: Profile = { ...NEW_PROFILE, nickname: 'Umut', look: 'green', wear: { ...NOTHING_CHOSEN, head: 'bare' }, sound: { home: 'meeting', team: 'on' }, volume: 'low' };
    const incoming: Profile = { ...NEW_PROFILE, nickname: 'Ada', look: 'violet', wear: { ...NOTHING_CHOSEN, head: 'headphones', hand: 'mug' } };
    expect(merge(own, incoming)).toEqual({ ...own, wear: { ...NOTHING_CHOSEN, head: 'bare', hand: 'mug' } });
    expect(merge({ ...own, nickname: '' }, incoming).nickname).toBe('Ada');
    expect(merge({ ...own, nickname: '' }, NEW_PROFILE).nickname).toBe('');
  });

  it('keep the record that is on, or none, as it is on this device', () => {
    for (const [own, incoming] of [['nightShift', null], [null, 'nightShift']] as const) {
      expect(merge({ ...NEW_PROFILE, record: own }, { ...NEW_PROFILE, record: incoming }).record).toBe(own);
    }
  });

  describe('have one daily shift', () => {
    const daily = (own: Profile['daily'], incoming: Profile['daily']) => merge({ ...NEW_PROFILE, daily: own }, { ...NEW_PROFILE, daily: incoming }).daily;
    it('on the same day it has been used if either has used it, and scored if either has', () => {
      const [given, scored] = [{ day: TODAY, streak: 2, score: null }, { day: TODAY, streak: 1, score: 1200 }];
      expect(daily(given, null)).toEqual(given);
      expect(daily(null, given)).toEqual(given);
      for (const [a, b] of [[given, scored], [scored, given]] as const) expect(daily(a, b)).toEqual({ day: TODAY, streak: 2, score: 1200 });
      expect(daily({ ...scored, score: 900 }, scored)!.score).toBe(1200);
    });
    it('the later day stays, and days that touch are one row', () => {
      expect(daily({ day: 39, streak: 5, score: 1 }, { day: 40, streak: 1, score: 2 })).toEqual({ day: 40, streak: 6, score: 2 });
      expect(daily({ day: 40, streak: 1, score: 2 }, { day: 37, streak: 9, score: 1 })).toEqual({ day: 40, streak: 1, score: 2 });
      expect(daily({ day: 40, streak: 8, score: 2 }, { day: 38, streak: 1, score: 1 })).toEqual({ day: 40, streak: 8, score: 2 });
    });
    it('and a day that has not come yet does not open today again', () => {
      const [real, ahead] = [{ day: TODAY, streak: 1, score: null }, { day: TODAY + 1, streak: 1, score: 5 }];
      expect(daily(real, ahead)).toEqual(real);
      expect(daily(ahead, real)).toEqual(real);
    });
  });

  describe('have one running series per place', () => {
    const saved = (own: Partial<Profile['places']['office']>, incoming: Partial<Profile['places']['office']>) =>
      merge(at('office', own), at('office', incoming)).places.office.saved?.series;
    it('the further one of the same seed, otherwise the one of this device', () => {
      expect(saved({ saved: running(5, 3) }, { saved: running(5, 6) })).toMatchObject({ seed: 5, night: 6 });
      expect(saved({ saved: running(5, 6) }, { saved: running(5, 3) })).toMatchObject({ seed: 5, night: 6 });
      expect(saved({ saved: running(5, 3, 'night') }, { saved: running(5, 3) })).toMatchObject({ night: 3, phase: 'night' });
      expect(saved({ saved: running(5, 3) }, { saved: running(5, 3, 'night') })).toMatchObject({ night: 3, phase: 'night' });
      expect(saved({ saved: running(5, 2) }, { saved: running(8, 9) })).toMatchObject({ seed: 5, night: 2 });
    });
    it('and never one that has come to its end here since', () => {
      expect(saved({ ended: [5] }, { saved: running(5, 3) })).toBeUndefined();
      expect(saved({ ended: [8] }, { saved: running(5, 3) })).toMatchObject({ seed: 5 });
      // A friend's seed may be tried again: the second try is not the first one
      expect(saved({ ended: [5], saved: running(5, 2) }, { saved: running(5, 7) })).toMatchObject({ night: 2 });
      expect(saved({ ended: [5] }, { ended: [5], saved: running(5, 2) })).toMatchObject({ night: 2 });
    });
  });

  describe('are one person to the buildings of the team', () => {
    const [mine, theirs] = ['a'.repeat(32), 'b'.repeat(32)];
    const as = (playerId: string, games = 0): Profile => ({ ...NEW_PROFILE, playerId, team: { ...NEW_PROFILE.team, games } });
    const id = (own: Profile, incoming: Profile): string => merge(own, incoming).playerId;
    it('a new device takes over the id, and an old one keeps its own when the link has none', () => {
      expect(id(as(''), as(theirs, 3))).toBe(theirs);
      expect(id(as(mine), as(''))).toBe(mine);
      expect(id(as(''), as(''))).toBe('');
    });
    it('of two ids the one with more evenings stays, from both sides, and again', () => {
      expect(id(as(mine, 2), as(theirs, 9))).toBe(theirs);
      expect(id(as(theirs, 9), as(mine, 2))).toBe(theirs);
      // As many on both: the smaller one, whoever asks
      expect(id(as(mine, 2), as(theirs, 2))).toBe(mine);
      expect(id(as(theirs, 2), as(mine, 2))).toBe(mine);
      const once = merge(as(mine, 2), as(theirs, 9));
      expect(id(once, as(theirs, 9))).toBe(theirs);
      expect(id(once, as(mine, 2))).toBe(theirs);
    });
    it('the id that has lost is not forgotten, on either side, nor are those from before', () => {
      const [first, last] = ['1'.repeat(32), '2'.repeat(32)];
      const [a, b] = [{ ...as(mine, 2), formerIds: [first] }, { ...as(theirs, 9), formerIds: [last] }];
      const former = (own: Profile, incoming: Profile): readonly string[] => merge(own, incoming).formerIds;
      expect(former(a, b)).toEqual([first, last, mine]);
      expect(former(b, a)).toEqual([first, last, mine]);
      // An old link again, and one that knows the id by its former place
      expect(former(merge(a, b), a)).toEqual([first, last, mine]);
      expect(former(merge(a, b), b)).toContain(mine);
      expect(former({ ...as(mine, 9), formerIds: [theirs] }, as(theirs, 2))).toEqual([theirs]);
      expect(former(as(''), b)).toEqual([last]);
      expect(former(as(mine), as(mine))).toEqual([]);
    });
    it('and there are never too many of them; both sides drop the same', () => {
      const ids = (from: number): string[] => Array.from({ length: 8 }, (_, i) => (from + i).toString(16).padStart(32, '0'));
      const [a, b] = [{ ...as(mine, 2), formerIds: ids(1) }, { ...as(theirs, 9), formerIds: ids(20) }];
      expect(merge(a, b).formerIds).toHaveLength(8);
      expect(merge(a, b).formerIds.at(-1)).toBe(mine);
      expect(merge(b, a).formerIds).toEqual(merge(a, b).formerIds);
    });
    it('and know the buildings of both, each with the later week and the name it had then', () => {
      const at = (n: number, name: string, week: number | null) => ({ id: String(n).repeat(64), name, week });
      const both = (own: Profile['buildings'], incoming: Profile['buildings']) => merge({ ...NEW_PROFILE, buildings: own }, { ...NEW_PROFILE, buildings: incoming }).buildings;
      expect(both([at(1, 'Sis Han', 4)], [at(1, 'Yeni Han', 6), at(2, 'Han', null)])).toEqual([at(2, 'Han', null), at(1, 'Yeni Han', 6)]);
      expect(both([at(2, 'Han', null), at(1, 'Yeni Han', 6)], [at(1, 'Sis Han', 4)])).toEqual([at(2, 'Han', null), at(1, 'Yeni Han', 6)]);
      const [many, more] = [[1, 2, 3, 4, 5], [5, 6, 7, 8, 9]].map((all) => all.map((n) => at(n, `Han ${n}`, n)));
      expect(both(many!, more!)).toHaveLength(8);
      expect(both(many!, more!).map((b) => b.week)).toContain(9);
    });
  });

  it('have the story of the one who is further, whole, and the letters of both', () => {
    const note = (line: string) => ({ line, name: '', n: 2 });
    const [short, long] = [
      { ...NEW_STORY, opened: true, night: 2, logs: ['kısa'], fails: 9, inherited: note('a'), inheritedRead: true, received: [note('b')] },
      { ...NEW_STORY, opened: true, night: 4, logs: ['bir', 'iki', 'üç'], fails: 1, received: [note('c')] },
    ];
    for (const [own, incoming] of [[short, long], [long, short]] as const) {
      const { story } = merge({ ...NEW_PROFILE, story: own }, { ...NEW_PROFILE, story: incoming });
      expect(story).toMatchObject({ night: 4, logs: long.logs, fails: 1, inherited: note('a'), inheritedRead: true });
      expect(new Set(story.received.map((n) => n.line))).toEqual(new Set(['b', 'c']));
    }
    const over = { ...long, night: 16, ended: true, lastLine: 'son' };
    const { story } = merge({ ...NEW_PROFILE, story: short }, { ...NEW_PROFILE, story: over });
    expect(story).toMatchObject({ ended: true, lastLine: 'son', inherited: null });
    expect(new Set(story.received.map((n) => n.line))).toEqual(new Set(['a', 'b', 'c']));
  });
});

describe('any two or three records, whatever is in them', () => {
  const idOf = (n: number): string => n.toString(16).repeat(64).slice(0, 64);
  const some = <T>(rng: Rng, all: readonly T[], most: number): T[] => {
    const left = [...all];
    return Array.from({ length: Math.floor(rng() * (most + 1)) }, () => left.splice(Math.floor(rng() * left.length), 1)[0]!);
  };
  const count = (rng: Rng, below: number): number => Math.floor(rng() * below);
  /** Numbers that go up, with gaps; or, one time in five, none, as in older records. */
  const numbers = (rng: Rng, { length }: readonly unknown[]): number[] => {
    if (rng() < 0.2) return [];
    let at = count(rng, 30);
    return Array.from({ length }, () => (at += 1 + count(rng, 3)));
  };
  const digits = (n: number): string => String(1_000_000 + n);
  const SURPRISES = settingById('office').surprises.map((x) => x.kind);
  function anyone(rng: Rng): Profile {
    const [sentLinks, counted] = [some(rng, Array.from({ length: 50 }, (_, i) => digits(i)), 30), some(rng, Array.from({ length: 14 }, (_, i) => `g${i}`), 8)];
    const place = (): Profile['places']['office'] => {
      const ended = Array.from({ length: count(rng, 31) }, () => count(rng, 9));
      return { saved: null, bestNights: count(rng, 20), bestScore: count(rng, 9000), finished: count(rng, 12), ended, endedAt: numbers(rng, ended) };
    };
    const received = some(rng, Array.from({ length: 24 }, (_, i) => ({ line: `satır ${i}`, name: '', n: 2 })), 20);
    const night = 1 + count(rng, 4);
    const full = count(rng, 4);
    const inherited = rng() < 0.5 ? null : { line: `devir ${count(rng, 3)}`, name: '', n: 3 };
    return stored({
      ...NEW_PROFILE,
      badges: some(rng, BADGES.map((b) => b.id), 9), partsSeen: count(rng, 9), bluffsTold: rng() < 0.5, placesLit: rng() < 0.5,
      surprisesSeen: some(rng, SURPRISES, 3), homeSecrets: some(rng, HOME_SECRET_IDS, 39),
      daily: rng() < 0.2 ? null : { day: 30 + count(rng, 12), streak: 1 + count(rng, 5), score: rng() < 0.3 ? null : count(rng, 900) },
      sentLinks, sentAt: numbers(rng, sentLinks),
      challenge: rng() < 0.3 ? null : { rival: { kind: 'daily', day: 1 + count(rng, 3), name: 'Ada', look: 'pink', score: 5 } as DailyChallenge, day: 30 + count(rng, 3), verdict: pick(rng, [null, 'win', 'loss'] as const), turn: 1 + count(rng, 3) },
      places: { office: place(), lighthouse: place() },
      team: { ...NEW_PROFILE.team, games: 4 + count(rng, 4), full, fullAlone: count(rng, full + 1), watched: count(rng, 3), weeks: some(rng, Array.from({ length: 16 }, (_, i) => i), 12), counted, countedAt: numbers(rng, counted) },
      playerId: rng() < 0.2 ? '' : count(rng, 5).toString(16).repeat(32),
      ...buildingsOf(rng),
      story: {
        ...NEW_STORY, opened: true, night, logs: Array.from({ length: night - 1 }, () => pick(rng, ['sakin', 'fırtına'])), fails: count(rng, 4),
        inherited, inheritedRead: inherited !== null && rng() < 0.5, received, receivedAt: numbers(rng, received),
      },
    });
  }
  function buildingsOf(rng: Rng): Pick<Profile, 'buildings' | 'leftBuildings'> {
    const ids = some(rng, Array.from({ length: 14 }, (_, i) => idOf(i + 1)), 14);
    const known = ids.slice(0, count(rng, MAX_BUILDINGS + 1));
    return {
      buildings: known.map((id): KnownBuilding => ({ id, name: `Han ${count(rng, 3)}`, week: rng() < 0.2 ? null : count(rng, 20), ...(rng() < 0.5 ? { seen: count(rng, 140) * 10_000 } : {}) })),
      leftBuildings: ids.slice(known.length, known.length + 4).map((id) => ({ id, at: count(rng, 140) * 10_000 })),
    };
  }
  const when = ({ week, seen = 0 }: KnownBuilding): number => Math.max(seen, week === null ? 0 : (week * 7 + 1) * 10_000);
  /** What is meant to depend on the side (look, name, sound, the last line, a running series) is the same in all of them. */
  const PAIRS = 2000;
  const TRIPLES = 1000;

  it(`come to the same from both sides, and are no further by doing it again (${PAIRS} pairs)`, () => {
    const rng = createRng(77);
    for (let i = 0; i < PAIRS; i++) {
      const [a, b] = [anyone(rng), anyone(rng)];
      const [ab, ba] = [stored(merge(a, b)), stored(merge(b, a))];
      expect(ab).toEqual(ba);
      for (const again of [merge(ab, a), merge(ab, b), merge(a, ab), merge(ab, ba), merge(ab, ab)]) expect(stored(again)).toEqual(ab);
    }
  });

  it(`have the same lists in whatever order three of them meet (${TRIPLES} triples)`, () => {
    const rng = createRng(78);
    const lists = ({ sentLinks, badges, homeSecrets, surprisesSeen, places, team, bluffsTold, placesLit, partsSeen }: Profile) =>
      ({ sentLinks, badges, homeSecrets, surprisesSeen, places, team, bluffsTold, placesLit, partsSeen });
    for (let i = 0; i < TRIPLES; i++) {
      // Numbers are read once, so what has none gets some the first time it meets another
      const [a, b, c] = [anyone(rng), anyone(rng), anyone(rng)].map((p) => stored(merge(p, p))) as [Profile, Profile, Profile];
      const [left, right] = [stored(merge(merge(a, b), c)), stored(merge(a, merge(b, c)))];
      expect(lists(left)).toEqual(lists(right));
      const alone = (p: Profile): Profile => ({ ...p, leftBuildings: [] });
      const [l, r] = [merge(merge(alone(a), alone(b)), alone(c)), merge(alone(a), merge(alone(b), alone(c)))];
      const plain = (p: Profile): unknown => p.buildings.map((one) => [one.id, one.name, when(one)]);
      expect(plain(l)).toEqual(plain(r));
    }
  });

  it(`keep the newest of every bounded list, and nothing older in its place (${PAIRS} pairs)`, () => {
    const rng = createRng(79);
    for (let i = 0; i < PAIRS; i++) {
      const [a, b] = [anyone(rng), anyone(rng)].map((p) => stored(merge(p, p))) as [Profile, Profile];
      const m = merge(a, b);
      const check = (list: readonly string[], at: readonly number[], most: number, ...from: (readonly [readonly string[], readonly number[]])[]): void => {
        const newest = new Map<string, number>();
        for (const [ids, when] of from) ids.forEach((id, k) => newest.set(id, Math.max(when[k]!, newest.get(id) ?? -Infinity)));
        expect(list).toHaveLength(Math.min(most, newest.size));
        const oldestKept = Math.min(...at);
        for (const [id, when] of newest) if (!list.includes(id)) expect(when).toBeLessThanOrEqual(oldestKept);
      };
      check(m.sentLinks, m.sentAt, 30, [a.sentLinks, a.sentAt], [b.sentLinks, b.sentAt]);
      check(m.team.counted, m.team.countedAt, 8, [a.team.counted, a.team.countedAt], [b.team.counted, b.team.countedAt]);
      const all = [...a.buildings, ...b.buildings];
      const kept = m.buildings.map((one) => one.id);
      const gone = new Set(m.leftBuildings.map((one) => one.id));
      for (const one of all) {
        const known = m.buildings.find((x) => x.id === one.id);
        if (known) {
          expect(when(known)).toBeGreaterThanOrEqual(when(one));
          expect(known.week ?? -1).toBeGreaterThanOrEqual(one.week ?? -1);
        } else if (!gone.has(one.id)) {
          expect(m.buildings).toHaveLength(MAX_BUILDINGS);
          expect(when(one)).toBeLessThanOrEqual(Math.min(...m.buildings.map(when)));
        }
      }
      expect(new Set(kept).size).toBe(kept.length);
      expect(kept.some((id) => gone.has(id))).toBe(false);
    }
  });

  it('two devices agree on one player after opening one link each, at once or one after the other', () => {
    const rng = createRng(80);
    for (let i = 0; i < PAIRS; i++) {
      const [a, b] = [anyone(rng), anyone(rng)];
      expect(merge(a, b).playerId).toBe(merge(b, a).playerId);
      const first = stored(merge(a, b));
      expect(merge(b, first).playerId).toBe(first.playerId);
    }
  });
});

describe('the buildings on the list', () => {
  const visit = (profile: Profile, n: number, day: number): Profile => rememberBuilding(profile, { id: n.toString(16).repeat(64), name: `Bina ${n}`, day }, day);
  const names = (profile: Profile): string[] => profile.buildings.map((b) => b.name.slice(5));

  it('played lately are not lost to an old link of the same device', () => {
    let own = NEW_PROFILE;
    for (let n = 1; n <= 8; n++) own = visit(own, n, n * 7);
    const link = stored(own);
    for (let n = 9; n <= 12; n++) own = visit(own, n, n * 7);
    own = visit(own, 1, 13 * 7);
    for (const n of [2, 3, 4]) own = visit(own, n, (14 + n) * 7);
    expect(names(own)).toEqual(['9', '10', '11', '12', '1', '2', '3', '4']);
    expect(stored(merge(own, link)).buildings).toEqual(own.buildings);
    expect(stored(merge(link, own)).buildings).toEqual(own.buildings);
    // The same with records from before moments were written down
    const old = (p: Profile): Profile => ({ ...p, buildings: p.buildings.map(({ id, name, week }) => ({ id, name, week })) });
    expect(names(merge(old(own), old(link)))).toEqual(names(own));
  });

  it('stay off it once they are taken off, until the player goes there again', () => {
    const before = visit(visit(NEW_PROFILE, 1, 9), 2, 9);
    const id = '1'.repeat(64);
    // On the very same day, too
    const own = stored(forgetBuilding(before, id, 9));
    expect(names(merge(own, before))).toEqual(['2']);
    expect(names(merge(before, own))).toEqual(['2']);
    const back = stored(rememberBuilding(own, { id, name: 'Bina 1' }, 9));
    expect(names(back)).toEqual(['2', '1']);
    expect(back.leftBuildings).toEqual([]);
    expect(names(merge(back, own))).toEqual(['2', '1']);
    expect(names(merge(own, back))).toEqual(['2', '1']);
  });

  it('are remembered as taken off sixteen at most, the latest', () => {
    let own = NEW_PROFILE;
    for (let n = 0; n < 20; n++) {
      const id = n.toString(16).padStart(64, '0');
      own = forgetBuilding(rememberBuilding(own, { id, name: 'Han' }, n + 1), id, n + 1);
    }
    expect(own.leftBuildings).toHaveLength(MAX_LEFT);
    expect(own.leftBuildings.at(-1)!.id).toMatch(/13$/);
    expect(stored(own)).toEqual(own);
    const hostile = { ...(JSON.parse(serializeProfile(NEW_PROFILE)) as object), leftBuildings: [null, 5, { id: 'x', at: 1 }, { id: 'a'.repeat(64), at: 1e300 }, { id: 'b'.repeat(64), at: -1 }, { id: 'c'.repeat(64), at: 7, more: '<b>' }] };
    expect(parseProfile(JSON.stringify(hostile)).leftBuildings).toEqual([{ id: 'c'.repeat(64), at: 7 }]);
  });
});

describe('badges that only the two records together have earned', () => {
  it('are given after the merge: all secrets, found half here and half there', () => {
    const find = (ids: readonly string[]): Profile => ids.reduce((p, id) => findSecret(p, id).profile, NEW_PROFILE);
    const both = merge(find(HOME_SECRET_IDS.slice(0, 20)), find(HOME_SECRET_IDS.slice(20)));
    expect(both.badges).toEqual(['ev-uc']);
    const { profile, earned } = settleBadges(both);
    expect(earned.map((b) => b.id)).toEqual(['ev-hepsi']);
    expect(profile.badges).toEqual(['ev-uc', 'ev-hepsi']);
    expect(settleBadges(profile)).toEqual({ profile, earned: [] });
  });

  it('are the ones whose numbers are kept, and a life that was played has them already', () => {
    expect(BADGES.filter((b) => b.stands).map((b) => b.id)).toEqual([
      'uc-gece', 'yedi-gece', 'on-gece', 'on-bes-gece', 'ilk-surpriz', 'hepsini-gordum', 'yoklama', 'aliskanlik', 'yedi-yirmidort', 'davet', 'kapisma', 'seri-kapisma',
      'yuz-bin', 'iki-yuz-bin', 'kidemli', 'fener-devir', 'fener-sis', 'fener-poyraz', 'fener-yandi', 'ekip-ilk', 'ekip-tam', 'ekip-uc-tam', 'ekip-kedi', 'ekip-dort-hafta', 'ev-uc', 'ev-hepsi',
    ]);
    expect(settleBadges(NEW_PROFILE).earned).toEqual([]);
    const weeks = (list: number[]): Profile => ({ ...NEW_PROFILE, badges: ['ekip-ilk'], team: { ...NEW_PROFILE.team, games: 2, weeks: list } });
    expect(settleBadges(merge(weeks([1, 3]), weeks([2, 4]))).earned.map((b) => b.id)).toEqual(['ekip-dort-hafta']);
    const record = at('office', { bestNights: 10, bestScore: 120_000, finished: 6 }, at('lighthouse', { finished: 4 }));
    expect(settleBadges(record).earned.map((b) => b.id)).toEqual(['uc-gece', 'yedi-gece', 'on-gece', 'yuz-bin', 'kidemli']);
    // Begun, but not brought to an end: the third day does not count yet
    const begun = (score: number | null): Profile => ({ ...NEW_PROFILE, badges: ['yoklama'], daily: { day: 9, streak: 3, score } });
    expect(settleBadges(begun(null)).earned).toEqual([]);
    expect(settleBadges(begun(5)).earned.map((b) => b.id)).toEqual(['aliskanlik']);
  });
});

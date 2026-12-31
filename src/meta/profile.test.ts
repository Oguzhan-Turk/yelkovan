import { describe, expect, it } from 'vitest';
import { EMPTY_TALLY, currentOffer, nightsSurvived, planSeriesNight, summarizeNight, type NightRun, type Series } from '../engine';
import { SLOW_BOT, playNight } from '../engine/bot';
import { OFFICE } from '../settings/office';
import { challengeId, decodeChallenge, encodeChallenge, type DailyChallenge, type SeriesChallenge } from './challenge';
import { dailyStatus } from './daily';
import { HOME_SECRET_IDS } from './home-secrets';
import { NOTHING_CHOSEN } from './wardrobe';
import {
  NEW_PROFILE, beginDaily, bookNight, enterNight, finishDaily, findSecret, isFromNewerVersion, isNewcomer, isOwnLink, openSeries, parseProfile,
  dressed, hasNewParts, openedWardrobe, receiveChallenge, forgetBuilding, rememberBuilding, rememberLink, saveMeter, withPlayerId,
  serializeProfile, settleAbandoned, type Profile, type SeriesResult,
} from './profile';

const run = (over: Partial<NightRun> = {}): NightRun => ({
  seed: 1, night: 1, conditions: [], won: true, elapsed: 120, nightSeconds: 120, clockMinutes: 360, meter: 99_600, score: 5000, bonus: 0,
  bestStreak: 9, rests: 1, chain: 'none', cleanHour: false, closest: null, hourlyScores: [1, 2, 3, 4, 5, 5000], tally: EMPTY_TALLY, calls: [], ...over,
});
const lostRun = run({ won: false, meter: 98_960, score: 700, clockMinutes: 90 });
const rival: SeriesChallenge = { kind: 'series', setting: 'office', seed: 99, survived: 1, nightScores: [4000, 300], abandoned: [], name: 'Ada', look: 'green', title: null };
const saved = (p: Profile): Series => p.places.office.saved!.series;

/** A perk that pays nothing on the spot, so the numbers stay easy to follow. */
const plainPerk = (series: Series) => currentOffer(OFFICE, series).find((p) => p.id !== 'fuse' && p.id !== 'bonus') ?? null;

/** Plays one night of the saved series with a given result. */
function night(profile: Profile, result: NightRun): SeriesResult {
  const series = saved(profile);
  const entered = enterNight(profile, 'office', series, plainPerk(series))!;
  return bookNight(entered.profile, 'office', entered.series, result)!;
}

describe('stored profile', () => {
  const inSeries = night(night(openSeries({
    ...NEW_PROFILE, look: 'green', nickname: 'Ayşe', sound: { home: 'off', team: 'off' }, daily: { day: 4, streak: 2, score: 900 },
    sentLinks: ['0tjgbhd'], sentAt: [3], surprisesSeen: ['mix-scale'],
  }, 'office', 7, rival), run()).profile, run()).profile;

  it('survives being stored, series and rival included', () => {
    expect(saved(inSeries)).toMatchObject({ night: 3, phase: 'morning' });
    expect(parseProfile(serializeProfile(inSeries))).toEqual(inSeries);
    expect(parseProfile(serializeProfile(NEW_PROFILE))).toEqual(NEW_PROFILE);
  });

  it('keeps a series whose meter stands above full, as a spare fuse leaves it', () => {
    const series: Series = { ...saved(inSeries), meter: 100_400 };
    const stored: Profile = { ...inSeries, places: { ...inSeries.places, office: { ...inSeries.places.office, saved: { ...inSeries.places.office.saved!, series } } } };
    expect(saved(parseProfile(serializeProfile(stored))).meter).toBe(100_400);
  });

  it('keeps an abandoned night abandoned', () => {
    const start = openSeries(NEW_PROFILE, 'office', 7);
    const settled = settleAbandoned(enterNight(start, 'office', saved(start), null)!.profile, 'office')!;
    const again = parseProfile(serializeProfile(settled.profile));
    expect(again).toEqual(settled.profile);
    expect(saved(again).nights[0]!.abandoned).toBe(true);
    expect(nightsSurvived(saved(again))).toBe(0);
  });

  it('reads a night whose meter has just gone under, and settles it as lost', () => {
    const start = openSeries(NEW_PROFILE, 'office', 7);
    const entered = enterNight(start, 'office', saved(start), null)!;
    const under = parseProfile(serializeProfile(saveMeter(entered.profile, 'office', entered.series, 98_960)));
    expect(saved(under)).toMatchObject({ phase: 'night', meter: 98_960 });
    expect(settleAbandoned(under, 'office')!.end).not.toBeNull();
  });

  it('does not touch what a later version has stored next to it', () => {
    const raw = JSON.parse(serializeProfile(inSeries));
    raw.seenPoster = { yes: [1] };
    raw.badges.push('rozet-yarinin');
    raw.surprisesSeen.push('kar');
    raw.places.building = { saved: { floor: 2 }, notebook: ['bir satır'] };
    raw.places.lighthouse.weathercock = 'N';
    raw.places.lighthouse.story.pins = [3];
    raw.places.office.postcard = true;
    const profile = parseProfile(JSON.stringify(raw));
    expect(profile.badges).not.toContain('rozet-yarinin');
    const written = JSON.parse(serializeProfile(night(profile, run()).profile));
    expect(written).toMatchObject({ seenPoster: { yes: [1] }, places: { building: raw.places.building, office: { postcard: true }, lighthouse: { weathercock: 'N', story: { pins: [3], night: 1 } } } });
    expect(written.badges).toContain('rozet-yarinin');
    expect(written.surprisesSeen).toContain('kar');
    expect(saved(parseProfile(JSON.stringify(written))).night).toBe(4);
  });

  it('knows a profile from a later version', () => {
    const at = (version: unknown) => isFromNewerVersion(JSON.stringify({ version }));
    expect([at(5), at(40), at(4), at(3), at('5'), at(undefined)]).toEqual([true, true, false, false, false, false]);
    for (const raw of [null, '', '{', '[]']) expect(isFromNewerVersion(raw)).toBe(false);
  });

  it('survives with everything a real series collects', () => {
    let profile = openSeries(NEW_PROFILE, 'office', 12);
    for (let i = 0; i < 12; i++) {
      const series = saved(profile);
      const offer = currentOffer(OFFICE, series);
      const entered = enterNight(profile, 'office', series, offer.find((p) => p.id === 'glasses') ?? offer[0] ?? null)!;
      const result = bookNight(entered.profile, 'office', entered.series, summarizeNight(playNight(OFFICE, planSeriesNight(OFFICE, entered.series), SLOW_BOT)))!;
      const again = parseProfile(serializeProfile(result.profile));
      expect(serializeProfile(again).length).toBe(serializeProfile(result.profile).length);
      if (result.end) break;
      // The next night is planned from what was stored, and has to be the same one.
      expect(planSeriesNight(OFFICE, saved(again)).script).toEqual(planSeriesNight(OFFICE, result.series).script);
      expect(planSeriesNight(OFFICE, saved(again)).startMeter).toBe(result.series.meter);
      profile = again;
    }
  });

  it('carries a phase 3 profile over: name, sound, daily record and the badges that still exist', () => {
    const v3 = {
      version: 3, role: 'frontend', nickname: 'Ayşe', muted: true, runs: 12, records: { backend: 1, frontend: 2, mobile: 3 },
      wonRoles: ['mobile'], badges: ['ilk-sabah', 'uc-sapka', 'yirmi-bin', 'domino'], daily: { day: 2, streak: 2, score: 900 }, sentLinks: ['0tjgbhd'],
    };
    const profile = parseProfile(JSON.stringify(v3));
    expect(profile).toEqual({
      ...NEW_PROFILE, look: 'violet', nickname: 'Ayşe', sound: { home: 'off', team: 'off' }, badges: ['ilk-sabah', 'domino'],
      daily: { day: 2, streak: 2, score: 900 }, sentLinks: ['0tjgbhd'], placesLit: true,
    });
    expect(dailyStatus(profile.daily, 2)).toBe('played');
    expect(JSON.parse(serializeProfile(profile))).toMatchObject({ version: 4 });
    expect(serializeProfile(profile)).not.toMatch(/role|records|wonRoles/);
  });

  it('loads a profile from before the wardrobe as it was', () => {
    const { wear: _wear, partsSeen: _seen, ...before } = JSON.parse(serializeProfile(inSeries));
    const profile = parseProfile(JSON.stringify(before));
    expect(profile).toEqual(inSeries);
    expect(profile.wear).toEqual(NOTHING_CHOSEN);
    // What was earned before there was a wardrobe is news in there
    expect(hasNewParts(profile)).toBe(profile.badges.length > 0);
    expect(hasNewParts(openedWardrobe(profile))).toBe(false);
    expect(hasNewParts({ ...openedWardrobe(profile), badges: [...profile.badges, 'barista'] })).toBe(true);
    expect(hasNewParts({ ...openedWardrobe(profile), badges: [...profile.badges, 'domino'] })).toBe(false);
  });

  it('loads a profile from before there was hair to choose as it was, and keeps the hair from then on', () => {
    const worn = dressed({ ...inSeries, badges: ['ilk-sabah'] }, { look: 'green', wear: { ...NOTHING_CHOSEN, head: 'beanie', hand: 'mug' } });
    const stored = JSON.parse(serializeProfile(worn)) as { wear: Record<string, unknown> };
    const { hair: _hair, hairColor: _color, ...before } = stored.wear;
    expect(parseProfile(JSON.stringify({ ...stored, wear: before }))).toEqual(worn);
    const dyed = dressed(worn, { look: 'green', wear: { ...worn.wear, hair: 'curls', hairColor: 'pink' } });
    expect(parseProfile(serializeProfile(dyed))).toEqual(dyed);
    expect(parseProfile(JSON.stringify({ ...stored, wear: { ...before, hair: 'mohawk', hairColor: 9 } }))).toEqual(worn);
  });

  it('keeps what is worn, and ignores what is locked, unknown or damaged', () => {
    const worn = dressed({ ...NEW_PROFILE, badges: ['ilk-sabah', 'uc-gece'] }, { look: 'turquoise', wear: { ...NOTHING_CHOSEN, head: 'beanie', face: 'none' } });
    expect(parseProfile(serializeProfile(worn))).toEqual(worn);
    const byHand = (fields: object) => parseProfile(JSON.stringify({ version: 4, badges: ['ilk-sabah'], ...fields }));
    expect(byHand({ look: 'pink', wear: { head: 'crown', pal: 'gull', back: 'paw' } })).toMatchObject({ look: 'blue', wear: NOTHING_CHOSEN });
    expect(byHand({ look: 'neon', wear: { head: 'beanie', face: '__proto__', hand: 3 }, partsSeen: 'x' })).toMatchObject({ look: 'blue', wear: { ...NOTHING_CHOSEN, head: 'beanie' }, partsSeen: 0 });
    for (const wear of [null, 5, 'x', [], [['head']]]) expect(byHand({ wear }).wear).toEqual(NOTHING_CHOSEN);
  });

  it('lights the places of the home for nobody who has seen them lit all along, and for everybody who starts now', () => {
    const stored = (profile: Profile) => JSON.parse(serializeProfile(profile)) as Record<string, unknown>;
    const { placesLit: _, ...veteran } = stored({ ...NEW_PROFILE, badges: ['ilk-sabah'] });
    expect(parseProfile(JSON.stringify(veteran)).placesLit).toBe(true);
    const { placesLit: __, ...newcomer } = stored({ ...NEW_PROFILE, look: 'green' });
    expect(parseProfile(JSON.stringify(newcomer)).placesLit).toBe(false);
    // Once it is written down, that is what counts
    for (const placesLit of [true, false]) expect(parseProfile(serializeProfile({ ...NEW_PROFILE, badges: ['ilk-sabah'], placesLit })).placesLit).toBe(placesLit);
  });

  it('keeps the record that was left on, and none that there is not', () => {
    const on: Profile = { ...NEW_PROFILE, record: 'nightShift' };
    expect(parseProfile(serializeProfile(on))).toEqual(on);
    expect(parseProfile(serializeProfile(NEW_PROFILE)).record).toBeNull();
    for (const record of [undefined, null, 'yok', 'toString', 5, ['nightShift'], {}]) expect(parseProfile(JSON.stringify({ version: 4, record })).record).toBeNull();
  });

  it('starts fresh from unreadable data', () => {
    for (const raw of [null, '', '{', 'null', '[]', '42', '"x"', '\u0000']) expect(parseProfile(raw)).toEqual(NEW_PROFILE);
  });

  it('repairs damaged fields one by one', () => {
    const damaged = {
      version: 4, look: 7, role: '__proto__', nickname: { a: 1 }, muted: 'yes', badges: ['ilk-sabah', 'hayali', 5, 'ilk-sabah'], daily: { day: 'dün' },
      surprisesSeen: ['dark', 'yok'], sentLinks: ['0tjgbhd', 5, '<b>', 'UPPERCA'], places: { office: { saved: 5, bestNights: -3, bestScore: 1e400, finished: 2 } },
    };
    expect(parseProfile(JSON.stringify(damaged))).toEqual({
      ...NEW_PROFILE, badges: ['ilk-sabah'], surprisesSeen: ['dark'], sentLinks: ['0tjgbhd'], placesLit: true,
      places: { ...NEW_PROFILE.places, office: { saved: null, bestNights: 0, bestScore: 0, finished: 2, ended: [], endedAt: [] } },
      // Names this version does not know may belong to a later one
      unknown: { ...NEW_PROFILE.unknown, fields: { role: '__proto__' }, badges: ['hayali'], surprises: ['yok'] },
    });
  });

  it('drops a series that no longer adds up, and only that', () => {
    const with_ = (change: object, rivalLink: unknown = null) => {
      const raw = JSON.parse(serializeProfile(inSeries));
      Object.assign(raw.places.office.saved.series, change);
      if (rivalLink) raw.places.office.saved.rival = rivalLink;
      return parseProfile(JSON.stringify(raw));
    };
    for (const broken of [
      { seed: -1 }, { phase: 'over' }, { phase: 5 }, { night: 0 }, { night: 9 }, { meter: 98_000 }, { meter: 200_000 }, { meter: 'x' },
      { nights: [1, 2] }, { perks: [{ id: 'yok', stations: [] }] }, { perks: Array(2).fill({ id: 'cool-head', stations: [] }) }, { perks: [null] },
      // More perks than mornings, however harmless each of them is
      { perks: Array(3).fill({ id: 'fuse', stations: [] }) }, { perks: Array(40_000).fill({ id: 'fuse', stations: [] }) },
    ]) {
      const profile = with_(broken);
      expect(profile.places.office.saved, JSON.stringify(broken)).toBeNull();
      expect(profile.nickname).toBe('Ayşe');
    }
    expect(with_({ tally: 'x', rests: -1 }).places.office.saved!.series).toMatchObject({ tally: EMPTY_TALLY, rests: 0 });
    // Begun before stations bluffed: goes on as if they had fooled nobody so far
    const { fooledAt: _, blind: __, ...before } = { ...EMPTY_TALLY, missedAt: { odeme: 2 } };
    expect(with_({ tally: before }).places.office.saved!.series.tally).toEqual({ ...before, blind: 0, fooledAt: {} });
    expect(with_({ tally: { ...before, fooledAt: { odeme: 3, pompa: 9, arama: -1 } } }).places.office.saved!.series.tally.fooledAt).toEqual({ odeme: 3 });
    expect(with_({}, '<b>').places.office.saved).toMatchObject({ rival: null });
  });
});

describe('a series in the profile', () => {
  it('is booked night by night and closes with a title, records and badges', () => {
    const start = openSeries(NEW_PROFILE, 'office', 7);
    expect(isNewcomer(NEW_PROFILE)).toBe(true);
    expect(isNewcomer(start)).toBe(false);
    expect(isNewcomer({ ...NEW_PROFILE, badges: ['domino'] })).toBe(false);
    const first = night(start, run());
    expect(first).toMatchObject({ end: null, series: { night: 2, phase: 'morning' } });
    expect(first.earned.map((b) => b.id)).toEqual(['ilk-sabah']);
    const last = night(first.profile, lostRun);
    expect(last.earnedInSeries).toEqual(['ilk-sabah']);
    expect(last.end).toMatchObject({ isRecord: true, previousNights: 0, verdict: null });
    expect(last.profile.places.office).toEqual({ saved: null, bestNights: 1, bestScore: 5700, finished: 1, ended: [7], endedAt: [0] });

    const worse = night(openSeries(last.profile, 'office', 8), lostRun);
    expect(worse.end).toMatchObject({ isRecord: false, previousNights: 1, previousScore: 5700 });
    expect(worse.profile.places.office).toMatchObject({ bestNights: 1, bestScore: 5700, finished: 2 });
  });

  it('that is replaced by a new one ends with its result on record', () => {
    let profile = openSeries(NEW_PROFILE, 'office', 7);
    for (let i = 0; i < 3; i++) profile = night(profile, run()).profile;
    const { score } = saved(profile);
    const replaced = openSeries(profile, 'office', 8);
    expect(replaced.places.office).toMatchObject({ bestNights: 3, bestScore: score, finished: 1 });
    expect(saved(replaced)).toMatchObject({ seed: 8, night: 1 });
    // A worse one does not lower the record; one that never started does not count at all.
    const worse = openSeries(night(replaced, run({ score: 10 })).profile, 'office', 9);
    expect(worse.places.office).toMatchObject({ bestNights: 3, bestScore: score, finished: 2 });
    expect(openSeries(worse, 'office', 10).places.office.finished).toBe(2);
    // A night given up in the middle is not one held out
    const entered = enterNight(profile, 'office', saved(profile), null)!.profile;
    expect(openSeries(entered, 'office', 8, rival).places.office).toMatchObject({ bestNights: 3, finished: 1 });
  });

  it('is charged for walking out from where the meter stood', () => {
    const start = openSeries(NEW_PROFILE, 'office', 7);
    const entered = enterNight(start, 'office', saved(start), null)!;
    const reload = (meter: number) =>
      settleAbandoned(parseProfile(serializeProfile(saveMeter(entered.profile, 'office', entered.series, meter))), 'office')!;
    expect(settleAbandoned(entered.profile, 'office')!.series).toMatchObject({ phase: 'morning', meter: 99_700 });
    expect(reload(99_500).series).toMatchObject({ phase: 'morning', meter: 99_200 });
    expect(reload(99_120).series.phase).toBe('over');
  });

  it('remembers the surprises that were survived', () => {
    const won = night(openSeries(NEW_PROFILE, 'office', 7), run({ conditions: ['dark'] }));
    expect(won.profile.surprisesSeen).toEqual(['dark']);
    expect(won.earned.map((b) => b.id)).toContain('ilk-surpriz');
    const lost = night(openSeries(NEW_PROFILE, 'office', 7), { ...lostRun, conditions: ['dark'] });
    expect(lost.profile.surprisesSeen).toEqual([]);
  });

  it('punishes a night that was walked out of, once', () => {
    const start = night(openSeries(NEW_PROFILE, 'office', 7), run()).profile;
    expect(settleAbandoned(start, 'office')).toBeNull();
    const entered = enterNight(start, 'office', saved(start), plainPerk(saved(start)))!;
    // The tab is closed here; whatever opens the game next finds this.
    const reopened = parseProfile(serializeProfile(entered.profile));
    expect(saved(reopened).phase).toBe('night');
    const settled = settleAbandoned(reopened, 'office')!;
    expect(settled.series).toMatchObject({ phase: 'morning', night: 3, meter: entered.series.meter - 300 });
    expect(settled.series.nights.at(-1)).toMatchObject({ abandoned: true, score: 0 });
    expect(settleAbandoned(settled.profile, 'office')).toBeNull();
  });

  it('ends when walking out was one time too many', () => {
    let profile = openSeries(NEW_PROFILE, 'office', 7);
    let result: SeriesResult | null = null;
    for (let i = 0; i < 4; i++) {
      const series = saved(profile);
      result = settleAbandoned(enterNight(profile, 'office', series, plainPerk(series))!.profile, 'office')!;
      profile = result.profile;
    }
    expect(result!.end).toMatchObject({ verdict: null });
    expect(result!.series.phase).toBe('over');
    expect(profile.places.office).toMatchObject({ saved: null, bestNights: 0, finished: 1 });
  });

  it('is safe with two tabs: the one that is behind changes nothing', () => {
    const start = openSeries(NEW_PROFILE, 'office', 7);
    const tabA = enterNight(start, 'office', saved(start), null)!;
    // Tab B still shows the morning; the night has started already.
    expect(enterNight(tabA.profile, 'office', saved(start), null)).toBeNull();
    // Tab B gives the running night up and moves on. Tab A finishes too late.
    const tabB = settleAbandoned(tabA.profile, 'office')!;
    expect(bookNight(tabB.profile, 'office', tabA.series, run())).toBeNull();
    // Tab B starts a new series altogether.
    expect(bookNight(openSeries(tabB.profile, 'office', 8), 'office', tabA.series, run())).toBeNull();
    // Tab B is in the first night of another series: same night, same phase, other seed.
    const other = openSeries(NEW_PROFILE, 'office', 8);
    const otherNight = enterNight(other, 'office', saved(other), null)!.profile;
    expect(saved(otherNight)).toMatchObject({ night: tabA.series.night, phase: tabA.series.phase });
    expect(bookNight(otherNight, 'office', tabA.series, run())).toBeNull();
    expect(saveMeter(otherNight, 'office', tabA.series, 99_100)).toBe(otherNight);
    expect(enterNight(other, 'office', saved(start), null)).toBeNull();
    expect(bookNight(tabA.profile, 'office', tabA.series, run())).not.toBeNull();
  });

  it('against a rival tells the home screen how it went, also after a reload', () => {
    const opened = receiveChallenge(NEW_PROFILE, rival, 3);
    const first = night(openSeries(opened, 'office', 7, rival), run());
    expect(first.profile.challenge).toMatchObject({ rival, day: 3, verdict: null });
    const end = parseProfile(serializeProfile(night(first.profile, lostRun).profile));
    expect(end.challenge).toMatchObject({ rival, day: 3, verdict: 'win' });
    for (const bad of ['x', { rival: '<b>', day: 3 }, { rival: 5, day: 3 }, { rival: encodeChallenge(rival), day: 'dün' }]) {
      expect(parseProfile(JSON.stringify({ version: 4, challenge: bad })).challenge).toBeNull();
    }
  });

  it('against a rival plays their seed and compares nights, then points', () => {
    const start = openSeries(NEW_PROFILE, 'office', 7, rival);
    expect(saved(start).seed).toBe(99);
    const first = night(start, run());
    expect(first.earned.map((b) => b.id)).not.toContain('davet');
    const end = night(first.profile, lostRun);
    expect(end.end!.verdict).toBe('win');
    expect(end.earned.map((b) => b.id)).toEqual(expect.arrayContaining(['davet', 'kapisma', 'seri-kapisma']));
    const own = night(night(openSeries(rememberLink(NEW_PROFILE, rival), 'office', 7, rival), run()).profile, lostRun);
    expect(own.end!.verdict).toBe('win');
    expect(own.earnedInSeries).not.toContain('kapisma');
  });
});

describe('a daily shift from start to finish', () => {
  const rivalOn = (day: number, name = ''): DailyChallenge => ({
    kind: 'daily', day, name, look: 'blue', title: null, score: 4000, clockMinutes: 200, meter: 98_960, hourlyScores: Array<number>(6).fill(4000),
  });
  const play = (profile: Profile, day: number, today: number, against: DailyChallenge | null = null, result = run()) => {
    const begun = beginDaily(profile, { day, today, rival: against });
    return { official: begun.shift.official, ...finishDaily(begun.profile, result, begun.shift) };
  };

  it('makes the first attempt official and the next ones practice', () => {
    const first = play(NEW_PROFILE, 3, 3);
    expect(first).toMatchObject({ official: true, profile: { daily: { day: 3, streak: 1, score: 5000 } } });
    const second = play(first.profile, 3, 3, null, run({ score: 9000 }));
    expect(second).toMatchObject({ official: false, profile: { daily: { day: 3, streak: 1, score: 5000 } } });
    expect(play(second.profile, 4, 4).profile.daily).toEqual({ day: 4, streak: 2, score: 5000 });
  });

  it('leaves an abandoned daily behind when the page is closed in the middle', () => {
    const { profile } = beginDaily(NEW_PROFILE, { day: 3, today: 3, rival: null });
    expect(dailyStatus(profile.daily, 3)).toBe('abandoned');
    const again = play(profile, 3, 3);
    expect(again.official).toBe(false);
    expect(dailyStatus(again.profile.daily, 3)).toBe('abandoned');
    expect(play(again.profile, 4, 4).profile.daily!.streak).toBe(2);
  });

  it('does not touch a newer day when it ends after midnight, nor a saved series', () => {
    const start = openSeries(NEW_PROFILE, 'office', 7);
    const { profile, shift } = beginDaily(start, { day: 3, today: 3, rival: null });
    const nextDay = beginDaily(profile, { day: 4, today: 4, rival: null }).profile;
    const done = finishDaily(nextDay, run(), shift).profile;
    expect(done.daily).toEqual({ day: 4, streak: 2, score: null });
    expect(done.places).toEqual(start.places);
  });

  it('counts today’s night as the daily through a link too, but not an old one', () => {
    expect(play(NEW_PROFILE, 3, 3, rivalOn(3))).toMatchObject({ official: true, verdict: 'win' });
    expect(play(NEW_PROFILE, 2, 3, rivalOn(2)).official).toBe(false);
  });

  it('remembers the latest 30 links and recognises them after decoding', () => {
    let profile = NEW_PROFILE;
    for (let i = 0; i < 40; i++) profile = rememberLink(profile, rivalOn(i));
    profile = rememberLink(profile, rivalOn(39));
    expect(profile.sentLinks).toHaveLength(30);
    expect(isOwnLink(profile, rivalOn(0))).toBe(false);
    const decoded = decodeChallenge(encodeChallenge(rivalOn(39)));
    expect(decoded.status === 'ok' && isOwnLink(profile, decoded.challenge)).toBe(true);
    expect(challengeId(rivalOn(39))).toMatch(/^[0-9a-z]{7}$/);
    expect(play(profile, 39, 40, rivalOn(39)).earned.map((b) => b.id)).not.toContain('kapisma');
  });
});

describe('the buildings of the team', () => {
  const building = (n: number, name = `Han ${n}`) => ({ id: n.toString(16).padStart(64, '0'), name });

  it('are not there in a profile from before, which reads as it always did', () => {
    const { playerId: _, buildings: __, ...before } = JSON.parse(serializeProfile({ ...NEW_PROFILE, nickname: 'Ada' })) as Record<string, unknown>;
    expect(parseProfile(JSON.stringify(before))).toEqual({ ...NEW_PROFILE, nickname: 'Ada' });
  });

  it('come back with the id as they went, and without what is none', () => {
    const own = rememberBuilding(rememberBuilding(withPlayerId(NEW_PROFILE, 'c'.repeat(32)), { ...building(1), day: 9 }), building(2));
    expect(own.buildings).toMatchObject([{ ...building(1), week: 1 }, { ...building(2), week: null }]);
    expect(parseProfile(serializeProfile(own))).toEqual(own);
    const damaged = { ...(JSON.parse(serializeProfile(own)) as object), playerId: 'C'.repeat(32), buildings: [null, { id: 'x', name: 'y' }, { ...building(3), name: '\u202e \n' }, { ...building(4), week: 'x' }] };
    expect(parseProfile(JSON.stringify(damaged))).toMatchObject({ playerId: '', buildings: [{ ...building(4), week: null }] });
    const ids = Array.from({ length: 12 }, (_, i) => String(i).padStart(32, '0'));
    const former = (formerIds: unknown) => parseProfile(JSON.stringify({ ...(JSON.parse(serializeProfile(own)) as object), playerId: ids[11], formerIds })).formerIds;
    expect(former(undefined)).toEqual([]);
    expect(former('x')).toEqual([]);
    expect(former([null, ids[0], 'nope', ids[0], ids[11], ids[1]])).toEqual([ids[0], ids[1]]);
    expect(former(ids)).toEqual(ids.slice(3, 11));
  });

  it('the id is made once', () => {
    const own = withPlayerId(NEW_PROFILE, 'c'.repeat(32));
    expect(withPlayerId(own, 'd'.repeat(32))).toBe(own);
  });

  it('are eight at most, the latest last; one can be crossed out', () => {
    let own = NEW_PROFILE;
    for (let n = 1; n <= 10; n++) own = rememberBuilding(own, building(n));
    own = rememberBuilding(own, { ...building(5, 'Yeni Adı'), day: 15 });
    expect(own.buildings).toHaveLength(8);
    expect(own.buildings.at(-1)).toMatchObject({ ...building(5, 'Yeni Adı'), week: 2 });
    // Coming in again another week does not undo that it was played
    expect(rememberBuilding(own, building(5, 'Yeni Adı'))).toBe(own);
    expect(forgetBuilding(own, building(5).id).buildings).toHaveLength(7);
  });
});

describe('what was found on the home screen', () => {
  it('is empty in a profile from before, which reads as it always did', () => {
    const { homeSecrets: _, ...before } = JSON.parse(serializeProfile({ ...NEW_PROFILE, nickname: 'Ada', badges: ['domino'] })) as Record<string, unknown>;
    expect(parseProfile(JSON.stringify(before))).toEqual({ ...NEW_PROFILE, nickname: 'Ada', badges: ['domino'] });
  });

  it('comes back as it went, without what is unknown; that is kept for the version that knows it', () => {
    const found = findSecret(findSecret(NEW_PROFILE, 'sky.star').profile, 'officeCat.meow').profile;
    const stored = JSON.parse(serializeProfile(found)) as { homeSecrets: unknown[] };
    stored.homeSecrets.push('moon.cheese', 7, 'sky.star');
    const read = parseProfile(JSON.stringify(stored));
    expect([...read.homeSecrets].sort()).toEqual(['officeCat.meow', 'sky.star']);
    expect(JSON.parse(serializeProfile(read)).homeSecrets).toContain('moon.cheese');
    expect(parseProfile(JSON.stringify({ ...stored, homeSecrets: 'all' })).homeSecrets).toEqual([]);
  });

  it('brings badges but nothing to wear, and does not make a player of somebody who has only looked around', () => {
    const all = HOME_SECRET_IDS.reduce((profile, id) => findSecret(profile, id).profile, NEW_PROFILE);
    expect(all.badges).toHaveLength(2);
    expect(hasNewParts(all)).toBe(false);
    expect(isNewcomer(all)).toBe(true);
    expect(isNewcomer({ ...all, badges: [...all.badges, 'domino'] })).toBe(false);
  });
});

describe('what is heard', () => {
  const read = (data: object) => parseProfile(JSON.stringify({ version: 4, ...data })).sound;

  it('is everything at home and the signals alone in the plaza, until somebody chooses', () => {
    expect(NEW_PROFILE.sound).toEqual({ home: 'on', team: 'meeting' });
    expect(read({ muted: false, volume: 'low' })).toEqual({ home: 'on', team: 'meeting' });
  });

  it('is nothing anywhere for whoever had switched it off before there were three states', () => {
    expect(read({ muted: true })).toEqual({ home: 'off', team: 'off' });
  });

  it('is remembered for the two kinds of place apart, and nonsense is not', () => {
    expect(read({ sound: { home: 'meeting', team: 'on' } })).toEqual({ home: 'meeting', team: 'on' });
    expect(read({ sound: { home: 'loud', team: 'off' } })).toEqual({ home: 'on', team: 'off' });
    expect(read({ sound: 7 })).toEqual({ home: 'on', team: 'meeting' });
  });
});

import { describe, expect, it } from 'vitest';
import { TEAMS, World, summarizeRun, type Action, type Outcome, type Result, type Run, type Team } from '../engine';
import { playBot, REFERENCE_BOT } from '../engine/bot';
import { BADGES, newBadges, type BadgeContext } from './badges';
import {
  challengeFrom, cleanName, compareRuns, decodeChallenge, encodeChallenge, rivalScoreAt, type Challenge,
} from './challenge';
import { currentStreak, dailySeed, dayNumber, hash32, recordDaily } from './daily';
import { NEW_PROFILE, challengeSetup, dailySetup, finishShift, parseProfile, serializeProfile, type Profile } from './profile';
import { TITLES, titleById, titleFor, type TitleId } from './titles';

const at = (iso: string) => dayNumber(Date.parse(iso));
const noPhase2 = { best: null, role: null };

/** One closed incident; everything about it can be overridden. */
interface Spec {
  answer?: Action; action?: Action | null; team?: Team; left?: number; duration?: number; at?: number;
}
function result({ answer = 'restart', action = answer, team = 'backend', left = 5, duration = 10, at: when = 100 }: Spec): Result {
  const outcome: Outcome = action === null ? 'timeout' : action === answer ? 'correct' : answer === 'ignore' ? 'needless' : 'wrong';
  return {
    outcome, action, left, at: when, points: 0,
    incident: {
      id: 1, team, station: '', answer, duration, remaining: left, detail: null, chain: false, hour: 0,
      alarm: { source: '', text: '', clue: [0, 0] },
    },
  };
}
const times = (n: number, spec: Spec): Result[] => Array.from({ length: n }, () => result(spec));
const makeRun = (over: Partial<Run>): Run => ({
  seed: 1, role: 'backend', won: false, elapsed: 160, shiftSeconds: 240, clockMinutes: 320, uptime: 98_960, score: 9000,
  resolved: 0, bestStreak: 0, coffees: 2, chain: 'none', hourlyScores: [1, 2, 3, 4, 5, 9000, 9000, 9000], results: [],
  worstTeam: null, worstAction: null, ...over,
});

describe('daily shift', () => {
  it('starts with #1 on 29 December 2026 and turns at midnight in Türkiye', () => {
    expect(at('2026-12-28T20:59:59Z')).toBe(0);
    expect(at('2026-12-28T21:00:00Z')).toBe(1);
    expect(at('2026-12-29T20:59:59Z')).toBe(1);
    expect(at('2026-12-29T21:00:00Z')).toBe(2);
    expect(at('2027-01-09T09:00:00Z')).toBe(12);
  });

  it('has its own fixed seed per day', () => {
    const seeds = Array.from({ length: 1000 }, (_, i) => dailySeed(i));
    expect(new Set(seeds).size).toBe(1000);
    // Pinned: a change here would give two versions of the game different nights on the same day.
    expect(dailySeed(1)).toBe(hash32('nobetci-gunluk-1'));
    expect(dailySeed(1)).toBe(3259014788);
  });

  it('keeps the first result of a day and counts the streak', () => {
    const one = recordDaily(null, 5, 100)!;
    expect(one).toEqual({ day: 5, streak: 1, score: 100 });
    expect(recordDaily(one, 5, 999)).toBeNull();
    expect(recordDaily(one, 4, 999)).toBeNull();
    const two = recordDaily(one, 6, 50)!;
    expect(two.streak).toBe(2);
    expect(recordDaily(two, 8, 50)!.streak).toBe(1);
  });

  it('shows a streak until a whole day is missed', () => {
    const last = { day: 6, streak: 4, score: 1 };
    expect([6, 7, 8].map((today) => currentStreak(last, today))).toEqual([4, 4, 0]);
    expect(currentStreak(null, 6)).toBe(0);
  });
});

describe('challenge link', () => {
  const challenge: Challenge = {
    seed: dailySeed(12), day: 12, role: 'mobile', name: 'Ayşe', score: 18_450, clockMinutes: 312, uptime: 98_960,
    hourlyScores: [1500, 4200, 7600, 11_000, 15_900, 18_450, 18_450, 18_450], title: 'staging',
  };
  /** Builds a link with a valid checksum around any payload, like a tampering sender could. */
  const forge = (payload: unknown, version = 1) => {
    const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    return `#m${version}.${b64}.${hash32(b64).toString(36).padStart(7, '0')}`;
  };
  const fields = (over: Record<number, unknown> = {}) => {
    const list: unknown[] = [challenge.seed, 12, 2, 'Ayşe', 18_450, 312, 98_960, [...challenge.hourlyScores], 'staging'];
    for (const [i, value] of Object.entries(over)) list[Number(i)] = value;
    return list;
  };

  it('survives the round trip, with and without #', () => {
    const link = encodeChallenge(challenge);
    expect(link).toMatch(/^[\w.-]+$/);
    expect(link.length).toBeLessThan(250);
    expect(decodeChallenge(link)).toEqual({ status: 'ok', challenge });
    expect(decodeChallenge(`#${link}`)).toEqual({ status: 'ok', challenge });
    expect(decodeChallenge(forge(fields()))).toEqual({ status: 'ok', challenge });
  });

  it('works for real runs', () => {
    for (const seed of [1, 2, 3]) {
      const run = summarizeRun(playBot(seed, REFERENCE_BOT, { role: 'frontend' }));
      const sent = challengeFrom(run, titleFor(run).id, '', null);
      expect(decodeChallenge(encodeChallenge(sent))).toEqual({ status: 'ok', challenge: sent });
    }
  });

  it('ignores punctuation glued to the end by a chat app', () => {
    for (const tail of ['.', ')', '...', '?utm_source=x']) {
      expect(decodeChallenge(encodeChallenge(challenge) + tail).status).toBe('ok');
    }
  });

  it('tells foreign fragments and other versions apart', () => {
    for (const none of ['', '#', '#hakkinda', '#m', '#mx.a.b', '#1.2.3']) expect(decodeChallenge(none)).toEqual({ status: 'none' });
    expect(decodeChallenge(forge(fields(), 2))).toEqual({ status: 'version' });
    expect(decodeChallenge('#m0.eski.link')).toEqual({ status: 'version' });
  });

  it('rejects every truncation and every single-character change', () => {
    const link = encodeChallenge(challenge);
    for (let i = 3; i < link.length; i++) expect(decodeChallenge(link.slice(0, i)).status).toBe('broken');
    for (let i = 3; i < link.length; i++) {
      const swapped = link[i] === 'A' ? 'B' : 'A';
      expect(decodeChallenge(link.slice(0, i) + swapped + link.slice(i + 1)).status, `at ${i}`).toBe('broken');
    }
  });

  it('rejects crafted payloads with a valid checksum', () => {
    const hostile: unknown[] = [
      'not json', '', '[', 'null', '{}', '[]', '"text"', [], [1, 2, 3], [...fields(), 'extra'], { length: 9 },
      fields({ 0: -1 }), fields({ 0: 2 ** 32 }), fields({ 0: 1.5 }), fields({ 0: '5' }), fields({ 0: null }),
      fields({ 2: 3 }), fields({ 2: '__proto__' }), fields({ 3: { toString: 'x' } }), fields({ 3: null }),
      fields({ 4: -5 }), fields({ 4: 1e99 }), fields({ 4: 5_000_000 }), fields({ 5: 481 }), fields({ 5: -1 }),
      fields({ 6: 100_001 }), fields({ 6: 0 }), fields({ 7: 'abc' }), fields({ 7: [1, 2, 3] }),
      fields({ 7: [9, 8, 7, 6, 5, 4, 3, 18_450] }), fields({ 7: [0, 0, 0, 0, 0, 0, 0, 1] }),
      fields({ 7: [null, 0, 0, 0, 0, 0, 0, 18_450] }), 'x'.repeat(5000),
    ];
    for (const payload of hostile) expect(decodeChallenge(forge(payload)).status, JSON.stringify(payload)?.slice(0, 60)).toBe('broken');
    // Bytes that are not UTF-8, and characters outside the alphabet
    const raw = btoa('\xff\xfe\xfa').replace(/=+$/, '').replaceAll('/', '_').replaceAll('+', '-');
    expect(decodeChallenge(`#m1.${raw}.${hash32(raw).toString(36).padStart(7, '0')}`).status).toBe('broken');
    expect(decodeChallenge('#m1.%F0%9F%9A%A8.0000000').status).toBe('broken');
  });

  it('drops an unknown title or a day that does not fit the seed, and keeps the rest', () => {
    const decoded = decodeChallenge(forge(fields({ 1: 13, 8: '<b>Kral</b>' })));
    expect(decoded).toEqual({ status: 'ok', challenge: { ...challenge, day: null, title: null } });
  });

  it('cleans names: 12 characters, one line, nothing invisible', () => {
    expect(cleanName('  Ayşe   Nur \n Uzunisimli ')).toBe('Ayşe Nur Uzu');
    expect(cleanName('\u202Eevil\u0000\u200B')).toBe('evil');
    expect(cleanName('Z\u0351\u0352\u0353algo')).toBe('Zalgo');
    expect([...cleanName('🚨'.repeat(20))]).toHaveLength(12);
    expect(cleanName(' \t ')).toBe('');
    // Markup is left as it is: it is shown as text, never parsed.
    expect(cleanName('<img src=x>')).toBe('<img src=x>');
    const forged = decodeChallenge(forge(fields({ 3: 'x'.repeat(300) })));
    expect(forged.status === 'ok' && forged.challenge.name).toBe('x'.repeat(12));
  });

  it('replays the rival along the clock', () => {
    const score = (seconds: number) => rivalScoreAt(challenge, seconds);
    expect(score(0)).toBe(0);
    expect(score(15)).toBe(750);
    expect(score(30)).toBe(1500);
    expect(score(60)).toBe(4200);
    // Fired at 05:12, so everything is in by then and nothing comes after.
    expect(score((312 / 60) * 30)).toBe(18_450);
    expect(score(240)).toBe(18_450);
    let last = 0;
    for (let s = 0; s <= 240; s++) {
      expect(score(s)).toBeGreaterThanOrEqual(last);
      last = score(s);
    }
    const early = { ...challenge, clockMinutes: 0, score: 0, hourlyScores: Array<number>(8).fill(0) };
    expect(rivalScoreAt(early, 100)).toBe(0);
  });

  it('compares scores', () => {
    expect([compareRuns(2, 1), compareRuns(1, 2), compareRuns(1, 1)]).toEqual(['win', 'loss', 'tie']);
  });
});

describe('titles', () => {
  it('has at least 12, with unique ids and names short enough for a headline', () => {
    expect(TITLES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(TITLES.map((t) => t.id)).size).toBe(TITLES.length);
    expect(new Set(TITLES.map((t) => t.name)).size).toBe(TITLES.length);
    for (const { name } of TITLES) expect(name.length, name).toBeLessThanOrEqual(26);
  });

  const good = (team: Team, n: number, spec: Spec = {}) => times(n, { team, ...spec });
  const cases: Record<TitleId, Partial<Run>> = {
    sessizde: { results: times(9, { action: null }) },
    kusursuz: { won: true, results: times(30, {}) },
    kafeinsiz: { won: true, coffees: 0, results: [...times(30, {}), result({ action: null })] },
    kahve: { coffees: 8, results: [...times(5, {}), result({ action: null })] },
    cambaz: { won: true, uptime: 99_040, results: [...times(30, {}), ...times(9, { action: null })] },
    safak: { clockMinutes: 470, results: [...times(30, {}), ...times(9, { action: null })] },
    'panik-restart': { results: [...times(5, {}), ...times(4, { answer: 'scale', action: 'restart' }), result({ action: 'ignore' })] },
    'geri-sarici': { results: [...times(5, {}), ...times(4, { action: 'rollback' })] },
    fatura: { results: [...times(5, {}), ...times(4, { action: 'scale' })] },
    gormezden: { results: [...times(5, {}), ...times(4, { action: 'ignore' })] },
    mahalle: { results: [...good('backend', 8), ...good('mobile', 6), ...times(5, { team: 'frontend', action: null })] },
    'son-dakika': { results: [...times(10, { left: 1.5 }), ...times(5, { action: null })] },
    'rollback-refleksi': { results: [...times(7, { answer: 'rollback', left: 8 }), ...times(5, { action: null })] },
    simsek: { results: [...times(30, { left: 9 }), ...times(5, { action: null })] },
    'full-stack': { results: [...TEAMS.flatMap((team) => good(team, 13)), result({ action: null })] },
    staging: { results: [...times(7, { answer: 'ignore' }), ...times(5, { action: null })] },
    domino: { chain: 'solved', results: [...times(7, {}), ...times(5, { action: null })] },
    deneme: { clockMinutes: 100, results: [...times(3, {}), ...times(8, { action: null })] },
    yabanci: { role: 'mobile', results: [...times(20, {}), ...times(8, { team: 'mobile', action: null })] },
    css: { results: [...times(8, {}), result({ action: null }), ...times(6, { team: 'frontend', action: null })] },
    emulator: { results: [...times(8, {}), result({ action: null }), ...times(6, { team: 'mobile', action: null })] },
    'sunucu-odasi': { role: 'mobile', results: [...times(20, {}), ...times(6, { action: null })] },
    'domino-tasi': { chain: 'failed', results: [...times(8, {}), ...TEAMS.flatMap((team) => times(3, { team, action: null }))] },
    toplanti: { results: [...times(8, {}), ...TEAMS.flatMap((team) => times(3, { team, action: null }))] },
    sabah: { won: true, uptime: 99_500, results: [...times(8, {}), ...TEAMS.flatMap((team) => times(2, { team, action: null }))] },
    nobetci: { results: [...times(8, {}), result({ action: 'scale' }), result({ action: 'ignore' })] },
  };

  it.each(Object.entries(cases) as [TitleId, Partial<Run>][])('%s can be earned', (id, over) => {
    expect(titleFor(makeRun(over)).id).toBe(id);
    expect(titleById(id).line.length).toBeLessThanOrEqual(72);
  });

  it('always gives exactly one, also for a shift where nothing happened', () => {
    expect(titleFor(makeRun({ results: [] })).name).toBeTruthy();
  });

  it('rarely falls back to the generic one, for fast and slow players alike', () => {
    for (const readSeconds of [1.2, 1.8, 2.5]) {
      const ids = Array.from({ length: 60 }, (_, s) => titleFor(summarizeRun(playBot(s, { ...REFERENCE_BOT, readSeconds }))).id);
      expect(ids.filter((id) => id === 'nobetci').length).toBeLessThan(12);
      expect(new Set(ids).size).toBeGreaterThanOrEqual(6);
    }
  });
});

describe('badges', () => {
  const context = (over: Partial<BadgeContext>, run: Partial<Run> = {}): BadgeContext => ({
    run: makeRun(run), runs: 1, wonRoles: [], streak: 0, official: false, verdict: null, ...over,
  });
  const cleanHour = Array.from({ length: 6 }, (_, i) => result({ at: 31 + i * 4 }));
  const cases: Record<string, BadgeContext> = {
    'ilk-sabah': context({}, { won: true }),
    'uc-sapka': context({ wonRoles: TEAMS }),
    yoklama: context({ official: true }),
    aliskanlik: context({ streak: 3 }),
    'yedi-yirmidort': context({ streak: 7 }),
    davet: context({ verdict: 'loss' }),
    kapisma: context({ verdict: 'win' }),
    'temiz-saat': context({}, { results: [result({ at: 5, action: null }), ...cleanHour] }),
    yirmilik: context({}, { bestStreak: 20 }),
    audit: context({}, { won: true, results: cleanHour }),
    domino: context({}, { chain: 'solved' }),
    kafeinsiz: context({}, { won: true, coffees: 0 }),
    barista: context({}, { coffees: 8 }),
    'yirmi-bin': context({}, { score: 20_000 }),
    'kirk-bin': context({}, { score: 40_000 }),
    'son-salise': context({}, { results: [result({ left: 0.4 })] }),
    'ince-buz': context({}, { won: true, uptime: 99_050 }),
    kidemli: context({ runs: 10 }),
  };

  it('has at least 16, each with a name and a hint', () => {
    expect(BADGES.length).toBeGreaterThanOrEqual(16);
    expect(Object.keys(cases).sort()).toEqual(BADGES.map((b) => b.id).sort());
    for (const b of BADGES) expect(b.name && b.hint).toBeTruthy();
  });

  it.each(Object.entries(cases))('%s: earned when due, once, and not by an ordinary shift', (id, ctx) => {
    expect(newBadges([], ctx).map((b) => b.id)).toContain(id);
    expect(newBadges([id], ctx).map((b) => b.id)).not.toContain(id);
    expect(newBadges([], context({})).map((b) => b.id)).not.toContain(id);
  });

  it('a clean hour must be played to its end', () => {
    const ids = (elapsed: number) => newBadges([], context({}, { results: cleanHour, elapsed })).map((b) => b.id);
    expect(ids(55)).not.toContain('temiz-saat');
    expect(ids(60)).toContain('temiz-saat');
  });
});

describe('profile', () => {
  const used: Profile = {
    role: 'mobile', nickname: 'Ayşe', muted: true, runs: 12, records: { backend: 1, frontend: 2, mobile: 3 },
    wonRoles: ['mobile'], badges: ['ilk-sabah'], daily: { day: 4, streak: 2, score: 900 },
  };

  it('survives being stored', () => {
    expect(parseProfile(serializeProfile(used), noPhase2)).toEqual(used);
    expect(parseProfile(serializeProfile(NEW_PROFILE), noPhase2)).toEqual(NEW_PROFILE);
  });

  it('carries phase 2 data over', () => {
    const profile = parseProfile(null, { best: '40157', role: 'mobile' });
    expect(profile).toEqual({ ...NEW_PROFILE, role: 'mobile', runs: 1, records: { backend: 0, frontend: 0, mobile: 40_157 } });
    expect(parseProfile(null, { best: 'NaN', role: 'yönetici' })).toEqual(NEW_PROFILE);
  });

  it('starts fresh from unreadable data', () => {
    for (const raw of ['', '{', 'null', '[]', '42', '"x"', '\u0000']) expect(parseProfile(raw, noPhase2)).toEqual(NEW_PROFILE);
  });

  it('repairs damaged fields one by one', () => {
    const damaged = {
      version: 3, role: 7, nickname: { a: 1 }, muted: 'yes', runs: -4, records: { backend: 'x', frontend: 500, mobile: 1e400 },
      wonRoles: 'mobile', badges: ['ilk-sabah', 'hayali', 5, 'ilk-sabah'], daily: { day: 'dün' },
    };
    expect(parseProfile(JSON.stringify(damaged), noPhase2)).toEqual({
      ...NEW_PROFILE, records: { backend: 0, frontend: 500, mobile: 0 }, badges: ['ilk-sabah'],
    });
  });
});

describe('finishing a shift', () => {
  const run = makeRun({ role: 'mobile', score: 5000, won: true, results: times(5, {}) });

  it('makes the first daily attempt official and the next ones practice', () => {
    const first = finishShift(NEW_PROFILE, run, dailySetup(3));
    expect(first.official).toBe(true);
    expect(first.profile.daily).toEqual({ day: 3, streak: 1, score: 5000 });
    const second = finishShift(first.profile, { ...run, score: 9000 }, dailySetup(3));
    expect(second.official).toBe(false);
    expect(second.profile.daily).toEqual(first.profile.daily);
    expect(second.profile.records.mobile).toBe(9000);
    expect(finishShift(second.profile, run, dailySetup(4)).profile.daily!.streak).toBe(2);
  });

  it('counts today’s night as the daily through a link too, but not an old one', () => {
    const rival = (day: number): Challenge => ({
      seed: dailySeed(day), day, role: 'backend', name: '', score: 4000, clockMinutes: 200, uptime: 98_960,
      hourlyScores: Array<number>(8).fill(4000), title: null,
    });
    const today = finishShift(NEW_PROFILE, run, challengeSetup(rival(3), 3));
    expect(today).toMatchObject({ official: true, verdict: 'win' });
    expect(finishShift(NEW_PROFILE, run, challengeSetup(rival(2), 3)).official).toBe(false);
  });

  it('keeps records per role and reports the one before', () => {
    const free = { seed: 1, day: null, today: 3, rival: null };
    const first = finishShift(NEW_PROFILE, run, free);
    expect(first).toMatchObject({ isRecord: true, previousRecord: 0, official: false, verdict: null });
    expect(first.profile.records).toEqual({ backend: 0, frontend: 0, mobile: 5000 });
    const worse = finishShift(first.profile, { ...run, score: 4000 }, free);
    expect(worse).toMatchObject({ isRecord: false, previousRecord: 5000 });
    expect(worse.profile.records.mobile).toBe(5000);
    expect(worse.profile.runs).toBe(2);
    expect(worse.newBadges).toEqual([]);
  });
});

it('a daily shift is the same night for two worlds and two roles', () => {
  const script = (role: Team) => new World(dailySeed(1), role).game.script;
  expect(script('backend')).toEqual(script('mobile'));
});

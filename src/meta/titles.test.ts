import { describe, expect, it } from 'vitest';
import { CONFIG, EMPTY_TALLY, byAction, summarizeNight, type Action, type NightRun, type Tally } from '../engine';
import { REFERENCE_BOT, playNight, playSeries } from '../engine/bot';
import { OFFICE } from '../settings/office';
import { BADGES, newBadges, type BadgeContext } from './badges';
import { planDaily } from './daily';
import { NEW_TEAM_RECORD, type TeamGame, type TeamRecord } from './team-record';
import { TITLES, storyOfNight, storyOfSeries, titleById, titleFor, type Story, type TitleId } from './titles';

const counts = (over: Partial<Record<Action, number>>) => byAction((a) => over[a] ?? 0);
const tally = ({ solved = {}, missed = {}, misused = {}, ...rest }: {
  solved?: Partial<Record<Action, number>>; missed?: Partial<Record<Action, number>>; misused?: Partial<Record<Action, number>>;
} & Partial<Omit<Tally, 'solved' | 'missed' | 'misused'>>): Tally => ({
  ...EMPTY_TALLY, solved: counts(solved), missed: counts(missed), misused: counts(misused), ...rest,
});
/** Four mixed misses that point nowhere in particular. */
const messy = { solved: { restart: 9, scale: 9 }, missed: { rollback: 2, ignore: 2 }, misused: { restart: 1, scale: 1 }, unanswered: 2 };
const story = (over: Partial<Story>): Story => ({
  place: 'office',
  kind: 'series', survived: 4, nightsPlayed: 5, won: false, clockMinutes: 200, meter: 98_950, tally: tally(messy),
  rests: 6, chainsSolved: 1, chainsFailed: 1, ...over,
});
const day = (over: Partial<Story>): Story => story({ kind: 'daily', survived: over.won ? 1 : 0, nightsPlayed: 1, rests: 1, ...over });

describe('titles', () => {
  it('has at least 22, six of them about nights, with unique ids and names short enough for a headline', () => {
    expect(TITLES.length).toBeGreaterThanOrEqual(22);
    expect(new Set(TITLES.map((t) => t.id)).size).toBe(TITLES.length);
    expect(new Set(TITLES.map((t) => t.name)).size).toBe(TITLES.length);
    for (const { name, line } of TITLES) {
      expect(name.length, name).toBeLessThanOrEqual(26);
      expect(line.length, line).toBeLessThanOrEqual(72);
    }
    const byNights = [0, 3, 5, 7, 9, 10, 15, 20].map((survived) => titleFor(story({ survived, nightsPlayed: survived + 1, rests: survived })).id);
    expect(new Set(byNights).size).toBe(8);
  });

  const at = (station: string) => tally({ ...messy, missedAt: { [station]: 3, x: 1 } });
  const cases: Record<TitleId, Story> = {
    sessizde: day({ tally: tally({ missed: { restart: 9 }, unanswered: 9 }) }),
    kusursuz: day({ won: true, tally: tally({ solved: { restart: 30 } }) }),
    takvim: story({ survived: 21 }),
    demirbas: story({ survived: 16 }),
    kafeinsiz: day({ won: true, rests: 0 }),
    kahve: story({ rests: 14 }),
    cambaz: day({ won: true, meter: 99_100 }),
    'kapat-acci': story({ tally: tally({ ...messy, misused: { restart: 4, scale: 1 } }) }),
    'geri-sarici': story({ tally: tally({ ...messy, misused: { rollback: 4 } }) }),
    takviye: story({ tally: tally({ ...messy, misused: { scale: 4 } }) }),
    gormezden: story({ tally: tally({ ...messy, misused: { ignore: 4 } }) }),
    'cift-hane': story({ survived: 11, nightsPlayed: 12, rests: 12 }),
    ramak: story({ survived: 9, nightsPlayed: 10 }),
    hafta: story({ survived: 7, nightsPlayed: 8 }),
    'ilk-gece': story({ survived: 0, nightsPlayed: 1, rests: 1 }),
    'son-dakika': story({ tally: tally({ ...messy, lastMoment: 8 }) }),
    simsek: story({ tally: tally({ ...messy, solved: { restart: 30 }, quick: 25 }) }),
    safak: day({ clockMinutes: 345 }),
    kasa: story({ tally: at('odeme') }),
    kapi: story({ tally: at('giris') }),
    vitrin: story({ tally: at('ana-sayfa') }),
    aranan: story({ tally: at('arama') }),
    ekran: story({ tally: at('uygulama') }),
    zil: story({ tally: at('bildirim') }),
    'ada-fener': story({ place: 'lighthouse', tally: at('fener') }),
    'ada-duduk': story({ place: 'lighthouse', tally: at('duduk') }),
    'ada-jenerator': story({ place: 'lighthouse', tally: at('jenerator') }),
    'ada-pompa': story({ place: 'lighthouse', tally: at('pompa') }),
    'ada-telsiz': story({ place: 'lighthouse', tally: at('telsiz') }),
    'ada-iskele': story({ place: 'lighthouse', tally: at('iskele') }),
    refleks: story({ tally: tally({ solved: { rollback: 7 }, missed: { ignore: 2 } }) }),
    gurultu: story({ tally: tally({ solved: { ignore: 7 }, missed: { restart: 2 } }) }),
    domino: story({ chainsFailed: 0 }),
    'domino-tasi': story({ chainsSolved: 0 }),
    toplanti: story({ tally: tally({ ...messy, unanswered: 3 }) }),
    sabah: day({ won: true, meter: 99_600 }),
    'hafta-ici': story({ survived: 5, nightsPlayed: 6 }),
    isinan: story({ survived: 3 }),
    nobetci: day({}),
  };

  it.each(Object.entries(cases) as [TitleId, Story][])('%s can be earned', (id, over) => {
    expect(titleFor(over).id).toBe(id);
    expect(titleById(id).id).toBe(id);
  });

  it('talk about the island on the island', () => {
    const coffee = story({ rests: 14 });
    expect(titleFor(coffee).name).toBe('Kahve Bağımlısı');
    expect(titleFor({ ...coffee, place: 'lighthouse' })).toMatchObject({ id: 'kahve', name: 'Demlik Dostu' });
    const habits = ['kapat-acci', 'geri-sarici', 'takviye', 'gormezden'] as const;
    expect(habits.map((id) => titleById(id, 'lighthouse').name)).toEqual(['Söndür-yakçı', 'Eski Usulcü', 'Yedek Kaptan', 'Martıcı']);
    for (const { id } of TITLES) {
      const { name, line } = titleById(id, 'lighthouse');
      expect(name.length, name).toBeLessThanOrEqual(26);
      expect(line.length, line).toBeLessThanOrEqual(72);
      if (!['kusursuz', 'cambaz', 'sabah', 'kasa', 'kapi', 'vitrin', 'aranan', 'ekran', 'zil'].includes(id)) expect(`${name} ${line}`).not.toMatch(/kahve|ofis|telefon/i);
    }
  });

  // Thousands of simulated nights: a few seconds alone, more while the machine runs browsers beside it.
  it('gives simulated players a good spread, and rarely the generic one', { timeout: 30_000 }, () => {
    for (const readSeconds of [1.2, 1.8, 2.5]) {
      const skill = { ...REFERENCE_BOT, readSeconds };
      const seeds = Array.from({ length: 40 }, (_, s) => s);
      const series = seeds.map((s) => titleFor(storyOfSeries(playSeries(OFFICE, s, skill), 'office')).id);
      const daily = seeds.map((s) => titleFor(storyOfNight(summarizeNight(playNight(OFFICE, planDaily(s + 1), skill)))).id);
      for (const ids of [series, daily]) {
        expect(ids.filter((id) => id === 'nobetci').length).toBeLessThan(10);
        // A quick reader's runs now end around the tenth night, where the titles about nights take over
        expect(new Set(ids).size, ids.join()).toBeGreaterThanOrEqual(ids === series ? 4 : 5);
      }
    }
  });
});

describe('badges', () => {
  const run = (over: Partial<NightRun> = {}): NightRun => ({
    seed: 1, night: 1, conditions: [], won: false, elapsed: 60, nightSeconds: 120, clockMinutes: 180, meter: 98_960, score: 900, bonus: 0,
    bestStreak: 3, rests: 1, chain: 'none', cleanHour: false, closest: 3, hourlyScores: [], tally: tally(messy), calls: [], ...over,
  });
  const context = (over: Partial<BadgeContext> = {}): BadgeContext => ({
    run: run(), series: { survived: 0, score: 900, perks: [] }, finished: 0, streak: 0, official: false, verdict: null,
    surprisesSeen: [], surprisesThere: ['dark', 'mix-scale'], story: null, storyFinished: false, handedOver: false, team: null, home: null, ...over,
  });
  const team = (record: Partial<TeamRecord>, game: Partial<TeamGame> = {}) => context({
    run: null, series: null,
    team: { record: { ...NEW_TEAM_RECORD, ...record }, game: { fingerprint: 'a', day: 1, full: false, watched: false, played: true, wentDown: false, guestChain: false, ...game } },
  });
  const nights = (survived: number) => context({ series: { survived, score: 0, perks: [] } });
  const tale = (over: Partial<NonNullable<BadgeContext['story']>>, night: Partial<NightRun> = {}) =>
    context({ series: null, story: { chapterDone: null, inherited: false, ...over }, run: run({ won: true, meter: 99_500, ...night }) });
  const max = CONFIG.perks.thermos.max;
  const cases: Record<string, BadgeContext> = {
    'ilk-sabah': context({ run: run({ won: true }) }),
    'uc-gece': nights(3), 'yedi-gece': nights(7), 'on-gece': nights(10), 'on-bes-gece': nights(15),
    'ilk-surpriz': context({ surprisesSeen: ['dark'] }),
    'hepsini-gordum': context({ surprisesSeen: ['dark', 'mix-scale'] }),
    koleksiyon: context({ series: { survived: 0, score: 0, perks: Array.from({ length: max }, () => ({ id: 'thermos', stations: [] })) } }),
    yoklama: context({ official: true }),
    'gunun-sabahi': context({ official: true, run: run({ won: true }) }),
    aliskanlik: context({ streak: 3 }), 'yedi-yirmidort': context({ streak: 7 }),
    davet: context({ verdict: 'loss' }), kapisma: context({ verdict: 'win', series: null }), 'seri-kapisma': context({ verdict: 'win' }),
    'temiz-saat': context({ run: run({ cleanHour: true }) }),
    yirmilik: context({ run: run({ bestStreak: 20 }) }),
    audit: context({ run: run({ won: true, night: 5, tally: EMPTY_TALLY }) }),
    domino: context({ run: run({ chain: 'solved' }) }),
    kafeinsiz: context({ run: run({ won: true, night: 6, rests: 0 }) }),
    barista: context({ run: run({ rests: 4 }) }),
    'yuz-bin': context({ series: { survived: 0, score: 100_000, perks: [] } }),
    'iki-yuz-bin': context({ series: { survived: 0, score: 200_000, perks: [] } }),
    'son-salise': context({ run: run({ closest: 0.4 }) }),
    'ince-buz': context({ run: run({ won: true, meter: 99_050 }) }),
    kidemli: context({ finished: 10 }),
    'fener-devir': tale({ chapterDone: 1 }), 'fener-sis': tale({ chapterDone: 2 }), 'fener-poyraz': tale({ chapterDone: 3 }),
    'fener-yandi': context({ run: null, series: null, storyFinished: true }),
    'fener-temiz': tale({}, { won: true, meter: 100_000, tally: EMPTY_TALLY }),
    'fener-devraldi': tale({ inherited: true }),
    'ekip-ilk': team({ games: 1 }), 'ekip-tam': team({ games: 1, full: 1 }), 'ekip-uc-tam': team({ games: 3, full: 3 }),
    'ekip-bodrum': team({}, { wentDown: true }), 'ekip-konuk-zincir': team({}, { guestChain: true }), 'ekip-kedi': team({ watched: 1 }),
    'ekip-dort-hafta': team({ weeks: [1, 2, 4, 9] }),
    'fener-devretti': context({ run: null, series: null, handedOver: true }),
    'ev-uc': context({ run: null, series: null, home: { found: 3, all: 30 } }), 'ev-hepsi': context({ run: null, series: null, home: { found: 30, all: 30 } }),
  };

  it('has at least 20, each with a name and a hint', () => {
    expect(BADGES.length).toBeGreaterThanOrEqual(20);
    expect(Object.keys(cases).sort()).toEqual(BADGES.map((b) => b.id).sort());
    for (const b of BADGES) expect(b.name && b.hint).toBeTruthy();
  });

  it.each(Object.entries(cases))('%s: earned when due, once, and not by an ordinary night', (id, ctx) => {
    expect(newBadges([], ctx).map((b) => b.id)).toContain(id);
    expect(newBadges([id], ctx).map((b) => b.id)).not.toContain(id);
    expect(newBadges([], context()).map((b) => b.id)).not.toContain(id);
  });

  it('gives nothing away for the gentle first nights, or for a single perk', () => {
    const early = context({ run: run({ won: true, night: 1, rests: 0, tally: EMPTY_TALLY }) });
    const ids = newBadges([], early).map((b) => b.id);
    expect(ids).not.toContain('audit');
    expect(ids).not.toContain('kafeinsiz');
    // The first nights of the story are just as gentle
    const told = newBadges([], tale({}, { night: 1, rests: 0, tally: EMPTY_TALLY })).map((b) => b.id);
    expect(told).not.toContain('audit');
    expect(told).not.toContain('kafeinsiz');
    const longArm = context({ series: { survived: 0, score: 0, perks: [{ id: 'long-arm', stations: [] }] } });
    expect(newBadges([], longArm).map((b) => b.id)).not.toContain('koleksiyon');
  });
});

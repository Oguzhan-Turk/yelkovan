import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCloset } from './testing-closet';
import { CONFIG, EMPTY_TALLY, newSeries, type NightRecord, type NightRun, type Perk, type Series, type Tally } from '../engine';
import type { DailyChallenge, SeriesChallenge } from '../meta/challenge';
import { badgesById } from '../meta/badges';
import { NEW_PROFILE } from '../meta/profile';
import { settingById } from '../settings';
import { showDailyEnd, showSeriesEnd, type EndActions } from './end';
import { showMorning } from './morning';
import { SCENE_ART } from './scene';
import { showArrival, showWelcome } from './start';
import { fakeFrames, fakePage, type FakeElement, type FakePage } from './testing-dom';

/** The screens around a night: the morning, the results, and what a link opens. */

let page: FakePage;
const root = (): HTMLElement => page.root as unknown as HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  page = fakePage();
  fakeFrames();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const buttons = (): FakeElement[] => page.root.byTag('button');
const text = (name: string): string | undefined => page.root.byClass(name)[0]?.textContent;

function isOfTheKit(): void {
  expect(page.root.byClass('btn')).toEqual([]);
  expect(buttons().length).toBeGreaterThan(0);
  for (const button of buttons()) expect(button.classes, button.textContent).toContain('gbtn');
}

const NIGHT: NightRecord = { score: 1000, meter: 99_500, solved: 12, missed: 3, clockMinutes: 360, abandoned: false };
const RIVAL: SeriesChallenge = { kind: 'series', setting: 'office', seed: 3, look: 'green', name: 'Umut', title: null, survived: 5, nightScores: [1, 2, 3, 4, 5, 6], abandoned: [] };
const OFFER: readonly Perk[] = [{ id: 'shoes', stations: [] }, { id: 'fuse', stations: [] }, { id: 'long-arm', stations: [] }];

function morning(change: Partial<Series> = {}, { offer = OFFER, rival = null as SeriesChallenge | null, place = 'office' as const as 'office' | 'lighthouse', isBack = false } = {}) {
  const log: string[] = [];
  const series: Series = { ...newSeries(5), night: 3, meter: 99_750, score: 2000, nights: [NIGHT, NIGHT], ...change };
  const stop = showMorning(
    root(),
    { setting: settingById(place), art: SCENE_ART[place], look: 'blue', series, offer, surprises: [], rival, earned: [], isBack },
    { onPick: () => log.push('pick'), onStart: (perk) => log.push(`start ${perk?.id}`), onLater: () => log.push('later') },
  );
  return { log, stop };
}

describe('the morning', () => {
  it('is made of the kit, in the skin of its place', () => {
    for (const place of ['office', 'lighthouse'] as const) {
      morning({}, { place });
      isOfTheKit();
      expect(page.root.byTag('main')[0]!.getAttribute('data-place')).toBe(place);
      expect(page.root.byClass('pick')).toHaveLength(3);
    }
  });

  it('packs with the keys 1 to 3 and starts with Enter', () => {
    const { log } = morning();
    page.key('2');
    page.key('Enter');
    expect(log).toEqual([]);
    vi.advanceTimersByTime(800);
    page.key('Enter');
    expect(log).toEqual([]);
    expect(buttons()[0]!.disabled).toBe(true);
    page.key('2');
    expect(text('gauge__gain')).toBe('+0.650');
    expect(buttons()[0]!.textContent).toContain('3. gece');
    page.key('Enter');
    expect(log).toEqual(['pick', 'start fuse']);
  });

  it('Enter takes the thing that has the focus, and goes on once it has been taken', () => {
    const { log } = morning();
    vi.advanceTimersByTime(800);
    page.root.byTag('input')[1]!.focus();
    page.key('Enter');
    expect(log).toEqual(['pick']);
    expect(buttons()[0]!.disabled).toBe(false);
    page.key('Enter');
    expect(log).toEqual(['pick', 'start fuse']);
  });

  it('is headed by the night that was, or by the one that comes for whoever comes back from the home', () => {
    const lost: NightRecord = { ...NIGHT, abandoned: true };
    const heading = (): string => page.root.byTag('h1')[0]!.textContent;
    morning({ nights: [NIGHT, lost] });
    expect(heading()).toBe('2. gece yarıda kaldı');
    morning({ nights: [NIGHT, lost] }, { isBack: true });
    expect(heading()).toBe('3. gece');
    expect(page.root.textContent).toContain('2. gece yarıda kaldı, sayılmadı.');
  });

  it('says that the morning has brought something back only when it has', () => {
    const said = (): string => page.root.byClass('gauge__note')[0]!.textContent;
    morning({ nights: [{ ...NIGHT, meter: CONFIG.meter.max - 200, missed: 1 }] });
    expect(said()).toContain('sabah biraz toparlandı');
    for (const meter of [CONFIG.meter.max, CONFIG.meter.max + 100]) {
      morning({ nights: [{ ...NIGHT, meter, missed: 1 }], meter });
      expect(said()).toMatch(/gösterge hâlâ dolu\.$/);
    }
    morning({ nights: [{ ...NIGHT, meter: CONFIG.meter.max, missed: 0 }] });
    expect(said()).toBe('Bütün gece kılı kıpırdamadı.');
  });

  it('shows as dots how many of a kind there are, and nothing where there is no end to them', () => {
    morning({ perks: [{ id: 'shoes', stations: [] }] });
    const [shoes, fuse, arm] = page.root.byClass('pick');
    expect(shoes!.byClass('pips')[0]!.byTag('i').map((i) => i.getAttribute('class'))).toEqual(['is-full', 'is-next', '']);
    expect(shoes!.byClass('pick__note')[0]!.textContent).toBe('2/3');
    expect(fuse!.byClass('pips')).toEqual([]);
    expect(arm!.byClass('pick__note')[0]!.textContent).toBe('tek sefer');
  });

  it('brings nothing back after half a night', () => {
    morning({ meter: 99_200, nights: [NIGHT, { ...NIGHT, meter: 99_200, abandoned: true }] }, { rival: RIVAL });
    expect(text('gauge__gain')).toBe('');
    expect(page.root.byClass('counters')).toEqual([]);
    expect(page.root.byClass('gauge__rival')).toEqual([]);
    expect(text('gauge__note')).toContain('toparlanma yok');
  });

  it('tells where the rival stood', () => {
    morning({}, { rival: RIVAL });
    expect(text('gauge__rival')).toBe('Umut bu sabaha 3 puanla çıkmıştı.');
  });

  it('can start when there is nothing left to choose', () => {
    const { log } = morning({}, { offer: [] });
    vi.advanceTimersByTime(800);
    expect(page.root.byClass('bag')).toEqual([]);
    page.key('Enter');
    expect(log).toEqual(['start undefined']);
  });
});

const RUN: NightRun = {
  seed: 1, night: 1, conditions: [], won: false, elapsed: 60, nightSeconds: 90, clockMinutes: 240, meter: 98_900, score: 900, bonus: 0, bestStreak: 5, rests: 1,
  chain: 'none', cleanHour: false, closest: null, hourlyScores: [100, 200, 300, 900, 900, 900], tally: EMPTY_TALLY, calls: [],
};
const TITLE = { id: 'kahve', name: 'Unvan', line: 'Cümlesi.' } as const;

function endActions(): { log: string[]; actions: EndActions } {
  const log: string[] = [];
  return { log, actions: { onRestart: () => log.push('again'), onHome: () => log.push('home'), onNickname: () => {}, onLink: () => {} } };
}

describe('the results', () => {
  it('of a series are made of the kit, won or lost against a friend or alone', () => {
    const series: Series = { ...newSeries(5), phase: 'over', night: 3, nights: [NIGHT, NIGHT, NIGHT], score: 3000, perks: OFFER };
    for (const verdict of [null, 'win', 'loss', 'tie'] as const) {
      const { log, actions } = endActions();
      const stop = showSeriesEnd(root(), {
        place: 'lighthouse', run: RUN, end: { title: TITLE, previousNights: 1, previousScore: 10, isRecord: true, verdict },
        result: { profile: NEW_PROFILE, series, rival: verdict && { ...RIVAL, setting: 'lighthouse' }, earned: [], earnedInSeries: ['uc-gece'], end: null },
      }, actions);
      isOfTheKit();
      expect(text('plaque')).toBe('UnvanCümlesi.');
      expect(page.root.byClass('duel')).toHaveLength(verdict ? 1 : 0);
      expect(page.root.byClass('counters')).toHaveLength(verdict ? 0 : 1);
      expect(page.root.byClass('new-badges')).toHaveLength(1);
      expect(page.root.byClass('nightline')[0]!.children).toHaveLength(3);
      page.key('Enter');
      vi.advanceTimersByTime(800);
      page.key('Enter');
      page.press('Ana ekran');
      expect(log).toEqual(['again', 'home']);
      stop();
    }
  });

  it('of the daily shift are made of the kit', () => {
    const rival: DailyChallenge = { kind: 'daily', day: 4, score: 950, clockMinutes: 300, meter: 99_100, hourlyScores: [1, 2, 3, 4, 5, 950], name: '', look: 'blue', title: null };
    for (const official of [true, false]) {
      const { actions } = endActions();
      showDailyEnd(root(), { run: { ...RUN, won: official }, shift: { day: 4, today: 4, official, rival: official ? null : rival }, result: { profile: NEW_PROFILE, title: TITLE, earned: badgesById(['yoklama']), verdict: official ? null : 'loss' } }, actions)();
      isOfTheKit();
      expect(page.root.byClass('end__outcome')[0]!.classes).toContain(official ? 'is-won' : 'is-lost');
    }
  });
});

describe('whose words the player believed', () => {
  const lines = () => page.root.byClass('report__worst').map((p) => p.textContent);
  const tally = { ...EMPTY_TALLY, missed: { ...EMPTY_TALLY.missed, restart: 5 }, missedAt: { arama: 5 }, fooledAt: { odeme: 1, bildirim: 3 } };

  it('is said once a series, a daily night or a night of the story is over, and only when somebody was', () => {
    const series: Series = { ...newSeries(5), phase: 'over', night: 1, nights: [NIGHT] };
    const daily = (over: Partial<NightRun>) =>
      showDailyEnd(root(), { run: { ...RUN, ...over }, shift: { day: 4, today: 4, official: true, rival: null }, result: { profile: NEW_PROFILE, title: TITLE, earned: [], verdict: null } }, endActions().actions)();
    const long = (own: Series) => showSeriesEnd(root(), {
      place: 'office', run: RUN, end: { title: TITLE, previousNights: 1, previousScore: 10, isRecord: false, verdict: null }, result: { profile: NEW_PROFILE, series: own, rival: null, earned: [], earnedInSeries: [], end: null },
    }, endActions().actions)();
    for (const show of [() => daily({ tally }), () => long({ ...series, tally })]) {
      show();
      expect(lines()).toEqual(['En çok Arama alarmları kaçtı. En çok atlanan cevap: Kapat-aç.', "En çok Bildirim'e kandın (3 kez)."]);
    }
    for (const show of [() => daily({}), () => long(series)]) {
      show();
      expect(lines()).toEqual([]);
    }
  });
});

describe('answers before there was a fact to see', () => {
  it('are counted at the end of a series, a daily night and a night of the story, when there were any', () => {
    const series: Series = { ...newSeries(5), phase: 'over', night: 1, nights: [NIGHT] };
    const daily = (tally: Tally) =>
      showDailyEnd(root(), { run: { ...RUN, tally }, shift: { day: 4, today: 4, official: true, rival: null }, result: { profile: NEW_PROFILE, title: TITLE, earned: [], verdict: null } }, endActions().actions)();
    const long = (tally: Tally) => showSeriesEnd(root(), {
      place: 'office', run: RUN, end: { title: TITLE, previousNights: 1, previousScore: 10, isRecord: false, verdict: null }, result: { profile: NEW_PROFILE, series: { ...series, tally }, rival: null, earned: [], earnedInSeries: [], end: null },
    }, endActions().actions)();
    for (const show of [daily, long]) {
      show({ ...EMPTY_TALLY, blind: 7 });
      expect(page.root.byClass('report__worst').map((p) => p.textContent)).toEqual(['Gözü kapalı: 7 doğru']);
      show(EMPTY_TALLY);
      expect(page.root.textContent).not.toContain('Gözü kapalı');
    }
  });
});

describe('what a link opens', () => {
  it('is made of the kit', () => {
    const log: string[] = [];
    showArrival(root(), { look: 'blue' }, { onStory: () => log.push('story'), onHome: () => log.push('home') });
    isOfTheKit();
    buttons().forEach((b) => b.click());
    showWelcome(root(), { rival: RIVAL, profile: NEW_PROFILE, today: 9 }, { onAccept: () => log.push('accept'), onHome: () => log.push('home'), closet: fakeCloset() });
    isOfTheKit();
    expect(page.root.byClass('guide')).toHaveLength(1);
    buttons().forEach((b) => b.click());
    // One of them is the door to the wardrobe
    expect(page.body.byClass('wardrobe')).toHaveLength(1);
    expect(log).toEqual(['story', 'home', 'accept', 'home']);
  });
});

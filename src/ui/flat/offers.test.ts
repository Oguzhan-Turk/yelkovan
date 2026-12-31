import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newSeries, startNight, type Series } from '../../engine';
import type { Challenge, SeriesChallenge } from '../../meta/challenge';
import { beginDaily, NEW_PROFILE, type PlaceRecord, type Profile, type SavedSeries } from '../../meta/profile';
import { LAST_NIGHT } from '../../meta/story';
import { NEW_STORY, type StoryState } from '../../meta/story-state';
import type { SettingId } from '../../settings';
import type { StartInfo } from '../start';
import { fakeCloset } from '../testing-closet';
import { fakePage, type FakeElement, type FakePage } from '../testing-dom';
import type { FlatActions, showFlat as ShowFlat } from './flat';
import type { GameId } from './games';

/** What the games of one offer, and the windows of the flat: all of it was on the signs of the town before. */

let page: FakePage;
let showFlat: typeof ShowFlat;
beforeEach(async () => {
  page = fakePage();
  vi.resetModules();
  ({ showFlat } = await import('./flat'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const TODAY = 9;
const NO_PLACE: PlaceRecord = { saved: null, bestNights: 0, bestScore: 0, finished: 0, ended: [], endedAt: [] };
const VETERAN: Profile = { ...NEW_PROFILE, badges: ['domino'], placesLit: true };
const RIVAL: SeriesChallenge = { kind: 'series', setting: 'office', seed: 3, look: 'green', name: 'Umut', title: null, survived: 5, nightScores: [1, 2, 3, 4, 5, 6], abandoned: [] };

const at = (place: SettingId, record: Partial<PlaceRecord>, profile = VETERAN): Profile =>
  ({ ...profile, places: { ...profile.places, [place]: { ...NO_PLACE, ...record } } });
const tale = (story: Partial<StoryState>, profile = VETERAN): Profile => ({ ...profile, story: { ...NEW_STORY, ...story } });
const saved = (series: Series, rival: SeriesChallenge | null = null): SavedSeries => ({ series, rival, earned: [] });
const morning = (): Series => ({ ...newSeries(5), night: 4, score: 3210, phase: 'morning' });
const midnight = (meter?: number): Series => {
  const series = startNight({ ...newSeries(5), night: 4 }, null);
  return meter === undefined ? series : { ...series, meter };
};

/** Somebody comes home. `isCurrent`: what the app does when it is asked whether the page still holds. */
function show(profile: Profile, { team = false, isCurrent = () => true, ...info }: Partial<StartInfo> & { team?: boolean; isCurrent?: () => boolean } = {}) {
  const log: string[] = [];
  const note = (name: string) => (...args: unknown[]): void => void log.push([name, ...args.map(String)].join(' '));
  const actions: FlatActions = {
    isCurrent, closet: fakeCloset(profile, log), onPlacesLit: note('lit'), onDaily: note('daily'), onContinue: note('continue'), onNewSeries: note('new'), onSound: note('sound'), onChallenge: note('challenge'),
    onStory: note('story'), onLogbook: note('logbook'), onHandover: note('handover'), onTeam: team ? note('team') : null, onForgetBuilding: note('forget'), onTown: note('town'),
    records: { playing: () => null, put: note('record'), isThere: () => {} }, secrets: { found: () => profile.homeSecrets, onFound: () => [], play: note('play') },
  };
  const draw = (p: Profile, more: Partial<StartInfo> = {}): void =>
    showFlat(page.root as unknown as HTMLElement, { profile: p, today: TODAY, notice: '', held: {}, lastPlace: 'office', isScreenOn: true, ...info, ...more }, actions);
  page.root.replaceChildren();
  draw(profile);
  return { log, draw };
}

const one = (name: string): FakeElement => page.root.byClass(name)[0]!;
const model = (id: GameId): FakeElement => page.root.byClass('flat__model').find((b) => b.getAttribute('data-game') === id)!;
const name = (): string => one('flat__name').textContent;
const line = (): string => one('flat__line').textContent;
const labels = (el = one('flat__menu')): string[] => el.byTag('button').map((b) => b.textContent);
const openWindow = (): FakeElement | undefined => page.body.byTag('dialog')[0];
const pressIn = (el: FakeElement, label: string): void => el.byTag('button').find((b) => b.textContent === label)!.click();
const press = (label: string): void => pressIn(one('flat__menu'), label);
/** At the hoodies. */
const openWardrobe = (): void => {
  one('flat__wardrobe').click();
  pressIn(openWindow()!, 'Renk');
};
/** Puts the daily shift on the screen, and opens what it brings tonight. */
const about = (): void => {
  model('daily').click();
  press('Bu gece ne var?');
};

describe('the office', () => {
  it('starts a new series, or tells the record', () => {
    const { log } = show(VETERAN);
    expect(line()).toBe('Henüz bir rekorun yok.');
    press("Uzun Nöbet'e başla");
    expect(log).toEqual(['new office']);
    show(at('office', { finished: 2, bestNights: 7, bestScore: 900 }));
    expect([name(), line()]).toEqual(['Uzun Nöbet', 'Rekor: 7 gece']);
  });

  it('goes on in the morning, and can start over', () => {
    const { log } = show(at('office', { saved: saved(morning()), finished: 1, bestNights: 7 }));
    expect(line()).toBe('3.210 puan · Rekor: 7 gece');
    press('Devam et: 4. gece');
    press('Yeni Uzun Nöbet');
    expect(log).toEqual(['continue office', 'new office']);
    show(at('office', { saved: saved(morning(), RIVAL) }));
    expect(line()).toBe('Umut ile kapışma · 3.210 puan');
  });

  it('tells what a night that was walked out of costs, as far as it is known', () => {
    const profile = at('office', { saved: saved(midnight()) });
    show(profile, { held: { office: false } });
    // A button is something to do, and what it says is what comes: that night is lost
    expect(labels()[0]).toBe('5. geceye geç');
    expect(line()).toBe('4. gece yarıda kaldı, sayılmadı: Uptime −0.300.');
    show(profile, { held: { office: null } });
    expect(line()).toBe('4. gece yarıda kaldı. Başka sekmede oynamıyorsan sayılmaz: Uptime −0.300.');
    show(at('office', { saved: saved(midnight(99_100)) }), { held: { office: false } });
    expect(line()).toBe('4. gece yarıda kaldı, sayılmadı: nöbet biter.');
    expect(labels()[0]).toBe('Sonucu gör');
  });

  it('knows a night that is being played in another tab', () => {
    show(at('office', { saved: saved(midnight()) }), { held: { office: true } });
    expect(labels()).toEqual(['Yeni Uzun Nöbet']);
    expect(line()).toBe('4. gece başka bir sekmede oynanıyor.');
  });
});

describe('the lighthouse', () => {
  const island = (profile: Profile) => {
    const shown = show(profile);
    model('lighthouse').click();
    return shown;
  };
  const NOTE = { line: 'x', name: 'Umut', n: 2 };
  const WAITING = 'İskelede seni bekleyen bir not var.';

  it('begins the story, and goes on with it', () => {
    const { log } = island(VETERAN);
    expect([name(), line(), labels()]).toEqual(['Yelkovan Feneri', 'Bir ada, bir ışık, on beş gece.', ['Başla']]);
    press('Başla');
    expect(log).toEqual(['story']);
    island(tale({ opened: true, night: 2 }));
    expect([line(), labels()]).toEqual(['Devir · 2. gece', ['Devam', 'Defter']]);
    island(tale({ opened: true, night: 3, morning: { n: 2, badges: [] } }));
    expect(line()).toBe('Devir · 2. gece sabahı');
    island(tale({ opened: true, night: LAST_NIGHT + 1, morning: { n: LAST_NIGHT, badges: [] } }));
    expect(line()).toMatch(/ · Sabah$/);
  });

  it('opens the endless mode after the ending, with the logbook and the hand-over beside it', () => {
    const { log } = island(tale({ opened: true, ended: true, lastLine: 'Işık sönmesin.', night: LAST_NIGHT + 1 }));
    expect(labels()).toEqual(["Sonsuz Kış'a başla", 'Defter', 'Nöbeti devret']);
    press('Nöbeti devret');
    press("Sonsuz Kış'a başla");
    expect(log).toEqual(['handover', 'new lighthouse']);
  });

  it('is on the screen first while a note waits there, wherever the player was last; and not after it was read', () => {
    show(tale({ inherited: NOTE }), { lastPlace: 'office' });
    expect([name(), line()]).toEqual(['Yelkovan Feneri', WAITING]);
    show(tale({ inherited: NOTE, inheritedRead: true }), { lastPlace: 'office' });
    expect(name()).toBe('Uzun Nöbet');
  });

  it('says that a note is waiting even while an endless run is saved, and still tells how that stands', () => {
    show(at('lighthouse', { saved: saved(morning(), { ...RIVAL, setting: 'lighthouse' }) }, tale({ inherited: NOTE })));
    expect(line()).toBe(`${WAITING} Umut ile kapışma · 3.210 puan`);
    island(at('lighthouse', { saved: saved(morning()) }, tale({ inherited: NOTE, inheritedRead: true })));
    expect(line()).toBe('3.210 puan');
  });

  it("a friend's link can start the endless mode before the story is over; both can go on", () => {
    const { log } = island(at('lighthouse', { saved: saved(morning(), { ...RIVAL, setting: 'lighthouse' }) }, tale({ opened: true, night: 2 })));
    expect(labels()).toEqual(['Devam et: 4. gece', 'DevamDevir · 2. gece', 'Yeni Sonsuz Kış', 'Defter']);
    press('DevamDevir · 2. gece');
    expect(log).toEqual(['story']);
  });
});

describe('the daily shift', () => {
  it('says what it is on the screen and in its window, and starts from both', () => {
    const { log } = show(VETERAN);
    model('daily').click();
    expect(name()).toBe('GÜNÜN NÖBETİ');
    expect(line()).toMatch(/ · tek hakkın var$/);
    about();
    expect(log).toEqual([]);
    expect(openWindow()!.textContent).toContain('Günün Nöbeti #9');
    expect(openWindow()!.textContent).toContain('Herkese aynı gece, tek resmi hak. Hatalar burada daha pahalı.');
    pressIn(openWindow()!, 'Geceye başla');
    press('Geceye başla');
    expect(log).toEqual([`daily ${TODAY}`, `daily ${TODAY}`]);
  });

  it('nothing starts from the screen while another tab is playing the shift', () => {
    show(VETERAN, { held: { daily: true } });
    model('daily').click();
    expect(line()).toMatch(/başka sekmede oynanıyor$/);
    expect(labels()).toEqual(['Bu gece ne var?']);
  });

  it('after midnight says what is on now, and starts nothing else', () => {
    const played: Profile = { ...VETERAN, daily: { day: TODAY, streak: 1, score: 4321 } };
    let day = TODAY;
    let shown = TODAY;
    const { log, draw } = show(played, {
      isCurrent: () => {
        if (shown === day) return true;
        draw(played, { today: (shown = day) });
        return false;
      },
    });
    about();
    expect(openWindow()!.textContent).toContain('Artık antrenman.');
    day += 1;
    pressIn(openWindow()!, 'Antrenman yap');
    expect(log).toEqual([]);
    expect(openWindow()!.textContent).toMatch(/Günün Nöbeti #10.*Herkese aynı gece, tek resmi hak/);
    pressIn(openWindow()!, 'Geceye başla');
    expect(log).toEqual([`daily ${TODAY + 1}`]);
    // Nor does the window open with what was on yesterday
    day += 1;
    about();
    expect(openWindow()!.textContent).toContain(`Günün Nöbeti #${TODAY + 2}`);
    openWindow()!.close();
    // Nor does a night begin that is over; the screen stays with the game that was picked
    day += 1;
    log.length = 0;
    press('Geceye başla');
    expect(log).toEqual([]);
    expect(name()).toBe('GÜNÜN NÖBETİ');
    press('Geceye başla');
    expect(log).toEqual([`daily ${TODAY + 3}`]);
  });

  it('knows a shift that was played or walked out of, and the streak', () => {
    show(beginDaily({ ...VETERAN, daily: { day: TODAY - 1, streak: 2, score: 5 } }, { day: TODAY, today: TODAY, rival: null }).profile);
    about();
    expect(line()).toMatch(/yarıda kaldı, hakkın bitti$/);
    expect(labels()[0]).toBe('Antrenman yap');
    expect(openWindow()!.textContent).toContain('Resmi nöbet yarıda kaldı. Artık antrenman.Üst üste 3 gün.');
    openWindow()!.close();
    show({ ...VETERAN, daily: { day: TODAY, streak: 1, score: 4321 } });
    about();
    expect(line()).toContain('4.321 puan');
    expect(openWindow()!.textContent).toContain('Resmi skorun 4.321. Artık antrenman.');
    openWindow()!.close();
    show({ ...VETERAN, daily: { day: TODAY - 1, streak: 2, score: 5 } });
    about();
    expect(openWindow()!.textContent).toContain('Üst üste 2 gün. Bugün de oynarsan sürer.');
  });
});

describe('the screen', () => {
  it('everything on it can be done with the keyboard alone', () => {
    const letter: Profile = { ...at('office', { saved: saved(morning()) }, tale({ opened: true, night: 2 })), challenge: { rival: RIVAL as Challenge, day: TODAY, verdict: null } };
    const seen: string[] = [];
    for (const id of ['office', 'daily', 'lighthouse'] as const) for (const nth of [0, 1]) {
      const { log } = show(letter);
      model(id).focus();
      page.activeElement!.click();
      one('flat__menu').byTag('button')[nth]!.focus();
      const button = page.activeElement!;
      button.click();
      const opened = openWindow();
      seen.push(`${id}: ${button.textContent} > ${log.join() || opened!.byTag('h2')[0]!.textContent}`);
      opened?.close();
    }
    expect(seen).toEqual([
      'office: Devam et: 4. gece > continue office', 'office: Yeni Uzun Nöbet > new office',
      `daily: Geceye başla > daily ${TODAY}`, `daily: Bu gece ne var? > Günün Nöbeti #${TODAY}`, 'lighthouse: Devam > story', 'lighthouse: Defter > logbook',
    ]);
  });

  it('holds the game that was picked while the page is drawn again, and forgets it when somebody comes back', () => {
    const { draw } = show(VETERAN);
    model('daily').click();
    draw({ ...VETERAN, nickname: 'Ada' });
    expect(name()).toBe('GÜNÜN NÖBETİ');
    page.root.replaceChildren();
    draw(VETERAN);
    expect(name()).toBe('Uzun Nöbet');
  });
});

it('the flat has no word of the team where there is none', () => {
  show(VETERAN);
  expect(page.root.textContent).not.toMatch(/ekip/i);
  one('flat__badges').click();
  expect(openWindow()!.textContent).not.toMatch(/ekip/i);
});

describe('the windows', () => {
  const tab = (label: string): void => page.root.byClass('dock')[0]!.byTag('button').find((b) => b.textContent.startsWith(label))!.click();

  it('explain the game that is on the screen, in the words of its own place', () => {
    show(VETERAN, { lastPlace: 'lighthouse' });
    one('flat__rules').click();
    expect(openWindow()!.textContent).toContain('Yelkovan Feneri');
    expect(openWindow()!.textContent).toContain('Söndür-yak');
    openWindow()!.close();
    show(VETERAN, { lastPlace: 'office' });
    one('flat__rules').click();
    expect(openWindow()!.textContent).toContain('deneme, gerçek sorun yok');
    expect(openWindow()!.textContent).not.toContain('Sonsuz Kış');
    expect(openWindow()!.byClass('rules')[0]!.byTag('li').at(-1)!.textContent).toBe("06:00'ya çıkarsan sabah olur: gösterge biraz toparlanır, bir güçlendirme seçersin.");
    const keys = openWindow()!.byClass('keys-only').find((e) => e.textContent.includes('mola'));
    expect(keys!.textContent).toBe('Gecede iki mola hakkın var: Esc ya da P.');
    expect(openWindow()!.textContent).toContain('sana bir link veririz');
  });

  it('are not offered to somebody new, who is to press the one button', () => {
    show(NEW_PROFILE);
    expect(one('flat__rules').hidden).toBe(true);
  });

  it('hold the badges and the hoodies', () => {
    const { log } = show(VETERAN);
    one('flat__badges').click();
    expect(openWindow()!.byClass('case__pin').length).toBeGreaterThan(10);
    openWardrobe();
    openWindow()!.byTag('input').find((i) => i.value === 'green')!.dispatchEvent(new Event('change'));
    expect(log).toEqual(['open', 'wear green']);
  });

  const checked = (): string => openWindow()!.byTag('input').find((i) => i.checked)!.value;
  it('change the page that is there now, also when it has been drawn again meanwhile', () => {
    const { log, draw } = show(VETERAN);
    openWardrobe();
    draw({ ...VETERAN, nickname: 'Ada' });
    openWindow()!.byTag('input').find((i) => i.value === 'green')!.dispatchEvent(new Event('change'));
    openWardrobe();
    expect(checked()).toBe('green');
    expect(log).toEqual(['open', 'wear green', 'open']);
  });

  it('follow a choice made in another tab', () => {
    const { draw } = show(VETERAN);
    openWardrobe();
    draw({ ...VETERAN, look: 'green' });
    expect(checked()).toBe('green');
  });

  it('tell by a dot that something new hangs in the wardrobe, until it is opened', () => {
    const dot = (): boolean => !one('dock__news').hidden;
    const { draw } = show(VETERAN);
    expect(dot()).toBe(false);
    draw({ ...VETERAN, badges: ['ilk-sabah'] });
    expect(dot()).toBe(true);
    one('flat__wardrobe').click();
    expect(dot()).toBe(false);
    draw({ ...VETERAN, badges: ['ilk-sabah'], partsSeen: 1 });
    expect(dot()).toBe(false);
  });

  it('stay open when the page behind them is drawn again, and follow what has changed', () => {
    const { draw } = show(VETERAN);
    about();
    draw(VETERAN, { today: TODAY + 1 });
    expect(openWindow()!.textContent).toContain(`#${TODAY + 1}`);
    tab('Ne nerede?');
    const before = openWindow()!.children;
    draw(VETERAN);
    expect(openWindow()!.children).toBe(before);
    openWindow()!.close();
    expect(page.activeElement?.textContent).toBe('Ne nerede?');
    // From the screen: to its button, or to the model once another game is there
    about();
    openWindow()!.close();
    expect(page.activeElement?.textContent).toBe('Bu gece ne var?');
    about();
    model('office').click();
    openWindow()!.close();
    expect(page.activeElement).toBe(model('daily'));
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newSeries, type Series } from '../engine';
import type { Challenge, SeriesChallenge } from '../meta/challenge';
import { NEW_PROFILE, type PlaceRecord, type Profile, type SavedSeries } from '../meta/profile';
import { weekOf } from '../meta/team-record';
import { NEW_STORY, type StoryState } from '../meta/story-state';
import type { SettingId } from '../settings';
import type { FlagSign } from '../team/flag';
import css from './home.css?raw';
import { Panorama, compose, isSky, type Composition } from './panorama';
import { lastPlace, rememberPlace } from './last-place';
import { Places, sillOf, type Place, type PlaceId } from './places';
import { Signboards, hangAt, invitation } from './signboards';
import { heldAs, lookUp, showStart, type StartInfo, type TownActions } from './start';
import { fakeCloset } from './testing-closet';
import { fakeFrames, fakePage, type FakeElement, type FakePage } from './testing-dom';

let page: FakePage;
beforeEach(() => (page = fakePage()));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const TODAY = 9;
const NO_PLACE: PlaceRecord = { saved: null, bestNights: 0, bestScore: 0, finished: 0, ended: [], endedAt: [] };
const VETERAN: Profile = { ...NEW_PROFILE, badges: ['domino'], placesLit: true };
const RIVAL: SeriesChallenge = { kind: 'series', setting: 'office', seed: 3, look: 'green', name: 'Umut', title: null, survived: 5, nightScores: [1, 2, 3, 4, 5, 6], abandoned: [] };
/** Somebody whose friend waits for an answer. */
const LETTER: Profile = { ...VETERAN, challenge: { rival: RIVAL as Challenge, day: TODAY, verdict: null } };

const at = (place: SettingId, record: Partial<PlaceRecord>, profile = VETERAN): Profile =>
  ({ ...profile, places: { ...profile.places, [place]: { ...NO_PLACE, ...record } } });
const tale = (story: Partial<StoryState>, profile = VETERAN): Profile => ({ ...profile, story: { ...NEW_STORY, ...story } });
const saved = (series: Series, rival: SeriesChallenge | null = null): SavedSeries => ({ series, rival, earned: [] });
const morning = (): Series => ({ ...newSeries(5), night: 4, score: 3210, phase: 'morning' });
/** `isCurrent`: what the app does when it is asked whether the page still holds. */
function show(profile: Profile, { team = false, isCurrent = () => true, ...info }: Partial<StartInfo> & { team?: boolean; isCurrent?: () => boolean } = {}) {
  const log: string[] = [];
  const note = (name: string) => (...args: unknown[]): void => void log.push([name, ...args.map((a) => (typeof a === 'object' && a ? 'rival' : String(a)))].join(' '));
  const actions: TownActions = {
    isCurrent, closet: fakeCloset(profile, log), onPlacesLit: note('lit'), onDaily: note('daily'), onContinue: note('continue'), onNewSeries: note('new'), onSound: note('sound'), onChallenge: note('challenge'),
    onStory: note('story'), onLogbook: note('logbook'), onHandover: note('handover'), onTeam: team ? note('team') : null, onForgetBuilding: note('forget'), onHome: () => void log.push('home'),
    secrets: { found: () => profile.homeSecrets, onFound: () => [], play: note('play') },
  };
  const draw = (p: Profile, more: Partial<StartInfo> = {}): void =>
    showStart(page.root as unknown as HTMLElement, { profile: p, today: TODAY, notice: '', held: {}, lastPlace: 'office', ...info, ...more }, actions);
  draw(profile);
  return { log, draw };
}

/** The signboard of a place. */
const board = (id: PlaceId): FakeElement => page.root.byClass(`signboard--${id}`)[0]!;
/** The real button that stands for the place itself. */
const door = (id: PlaceId): FakeElement => page.root.byTag('button').find((b) => b.getAttribute('data-door') === id)!;
const heading = (id: PlaceId): string => board(id).byClass('signboard__name')[0]!.textContent;
const plaque = (id: PlaceId): FakeElement | undefined => page.root.byClass(`place-name--${id}`)[0];
/** Which places have come forward. */
const chosen = (): string[] => page.root.byClass('is-chosen').map((b) => b.getAttribute('data-place')!);
const labels = (el: FakeElement): string[] => el.byTag('button').filter((b) => !b.hidden).map((b) => b.textContent);
const line = (id: PlaceId): string => board(id).byClass('signboard__line')[0]!.textContent;
const openWindow = (): FakeElement | undefined => page.body.byTag('dialog')[0];
const pressIn = (el: FakeElement, label: string): void => el.byTag('button').find((b) => b.textContent === label)!.click();

describe('what there is in the town', () => {
  it('has the plaza, the way home, the lot and the letter, and in the corner only help and sound', () => {
    show(LETTER, { team: true, notice: 'Merhaba.' });
    expect(page.root.byClass('home__notice')[0]!.textContent).toBe('Merhaba.');
    expect(page.root.byClass('signboard').map((b) => b.getAttribute('data-place'))).toEqual(['team', 'bottle']);
    expect(page.root.byClass('place-name').map((e) => e.textContent)).toEqual(['HUZUR APT.', 'Umut']);
    expect(labels(page.root.byClass('dock')[0]!)).toEqual(['Ne nerede?', 'Ses: Açık']);
    // The games of one are at home
    expect(page.root.textContent).not.toMatch(/günün nöbeti|uzun nöbet|fener|rozet|dolap/i);
  });

  describe('the flag on the clock tower', () => {
    const FLAG: FlagSign = { name: 'Ada', look: 'violet', since: TODAY - 3, darts: 4, why: { title: 'Kedinin Gözdesi', line: 'Kediyi 4 kez uyandırdı.' }, past: [['Can', 12], ['Naz', 1]] };
    const tower = (): FakeElement => page.root.byTag('button').find((b) => b.textContent === 'Saat kulesi')!;

    it('has a door once somebody has the flag: who, since when, why, and whoever had it before', () => {
      show(VETERAN, { team: true, flag: FLAG });
      tower().click();
      const text = openWindow()!.textContent;
      for (const part of ['Ada', '3 gündür onda', 'Kedinin Gözdesi', 'Kediyi 4 kez uyandırdı.', 'Can, 12 gün', 'Naz, 1 gün']) expect(text).toContain(part);
      expect(text).not.toContain('yarıda');
    });
    it('shrugs where there is no title, and says when it hangs at half mast', () => {
      const { why: _, ...plain } = FLAG;
      show(VETERAN, { team: true, flag: { ...plain, darts: 1, since: TODAY + 1, past: [], low: true } });
      tower().click();
      const text = openWindow()!.textContent;
      for (const part of ['Bugün aldı', 'Tek okla aldı.', 'Sebebi çatıda kaldı.', 'yarıda']) expect(text).toContain(part);
      expect(openWindow()!.byTag('ol')).toHaveLength(0);
    });
    it('has its bell where nobody has one, or where there is no team', () => {
      const status = (): string => page.root.all().filter((e) => e.getAttribute('role') === 'status').map((e) => e.textContent).join('');
      let clock = 1_000_000;
      vi.spyOn(performance, 'now').mockImplementation(() => clock);
      for (const info of [{ team: true }, { flag: FLAG }, {}]) {
        clock += 10_000;
        const { log } = show(VETERAN, info);
        tower().click();
        expect(openWindow()).toBeUndefined();
        expect(status()).toBe('Dan.');
        // It swings already
        tower().click();
        expect(log).toEqual(['play bell']);
      }
    });
    it('hears of a flag while it is on the screen, and of the next one with its door open', () => {
      show(VETERAN, { team: true });
      lookUp(VETERAN, TODAY, null, FLAG);
      tower().click();
      lookUp(VETERAN, TODAY, null, { ...FLAG, name: 'Naz', since: TODAY });
      expect(openWindow()!.textContent).toContain('Naz');
      lookUp(VETERAN, TODAY, null, null);
      expect(openWindow()).toBeUndefined();
      expect(tower().getAttribute('aria-haspopup')).toBeNull();
    });
  });

  it('has no word of the team where there is none, and everything else', () => {
    show(LETTER);
    expect(labels(page.root)).toEqual(['Eve gir', 'Saat kulesi', 'Yakında', expect.stringMatching(/^Meydan okuma/), 'Linki aç', 'Ne nerede?', 'Ses: Açık']);
    expect(page.root.textContent).not.toMatch(/ekip/i);
    expect(page.root.byClass('signboard--team')).toEqual([]);
  });

  it('is the same for somebody who has not played yet, and says nothing of a first night', () => {
    show(NEW_PROFILE, { team: true });
    expect(page.root.byClass('place-name').map((e) => e.textContent)).toEqual(['HUZUR APT.']);
    expect(labels(board('team'))).toEqual(['Bina aç', 'Linkle katıl']);
    expect(page.root.textContent).not.toContain('İlk gecene');
  });
});

describe('the way home', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is a real button, which leads there once, however often it is pressed', () => {
    const { log } = show(VETERAN);
    page.press('Eve gir');
    page.press('Eve gir');
    vi.advanceTimersByTime(2000);
    expect(log).toEqual(['play lamp', 'home']);
  });

  it('puts an open window away', () => {
    const { log } = show(VETERAN, { team: true });
    more('team');
    page.press('Eve gir');
    vi.advanceTimersByTime(2000);
    expect([openWindow(), log]).toEqual([undefined, ['play lamp', 'home']]);
  });

  it('is taken by nobody who has left for somewhere else meanwhile', () => {
    const { log, draw } = show(VETERAN);
    page.press('Eve gir');
    page.root.replaceChildren();
    draw(VETERAN);
    vi.advanceTimersByTime(2000);
    expect(log).toEqual(['play lamp']);
  });
});

describe('choosing a place', () => {
  it('nothing is chosen, nor can a board be reached, until somebody does', () => {
    show(LETTER, { team: true });
    expect(chosen()).toEqual([]);
    expect(page.root.byClass('signboard').map((b) => b.inert)).toEqual([true, true]);
    door('team').click();
    expect(chosen()).toEqual(['team']);
    expect(page.root.byClass('signboard').filter((b) => !b.inert)).toEqual([board('team')]);
    expect((['team', 'bottle'] as const).map((id) => door(id).getAttribute('aria-expanded'))).toEqual(['true', 'false']);
    // The focus is on what the next press does, and Escape goes back to the place
    expect(page.activeElement?.textContent).toBe('Bina aç');
    board('team').dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' }));
    expect([chosen(), page.activeElement]).toEqual([[], door('team')]);
  });

  it('everything on every board can be done with the keyboard alone', () => {
    /** What Enter does to whatever has the focus, and where the Tab key goes from there. */
    const enter = (): void => page.activeElement!.click();
    const reachable = (): FakeElement[] => page.root.byTag('button').filter((b) => !b.hidden && !b.parentElement!.parentElement!.inert && !b.parentElement!.inert);
    const tab = (): void => reachable()[reachable().indexOf(page.activeElement!) + 1]!.focus();
    const seen: string[] = [];
    for (const id of ['team', 'bottle'] as const) for (const nth of [0, 1]) {
      const { log } = show(LETTER, { team: true });
      door(id).focus();
      enter();
      expect(chosen()).toEqual([id]);
      for (let i = 0; i < nth; i++) tab();
      const button = page.activeElement!;
      // The letter has one thing to do
      if (!board(id).byTag('button').includes(button)) continue;
      wait();
      enter();
      const opened = openWindow();
      expect(log.length > 0 || opened !== undefined, `${id}: ${button.textContent}`).toBe(true);
      seen.push(`${id}: ${button.textContent} > ${log.join() || opened!.byTag('h2')[0]!.textContent}`);
      opened?.close();
    }
    expect(seen).toEqual([
      'team: Bina aç > team null', 'team: Linkle katıl > Ekip Gecesi', 'bottle: Linki aç > challenge rival',
    ]);
  });

  it('holds while the page is drawn again, and is over when somebody comes back', () => {
    const { draw } = show(VETERAN, { team: true });
    door('team').click();
    draw({ ...VETERAN, nickname: 'Ada' });
    expect(chosen()).toEqual(['team']);
    page.root.replaceChildren();
    draw(VETERAN);
    expect(chosen()).toEqual([]);
  });

  it('no board has more than two things to do, and none lies over the picture before', () => {
    show({ ...LETTER, buildings: [{ id: 'a'.repeat(64), name: 'Pusula Plaza', week: null }] }, { team: true });
    expect(page.root.byClass('signboard')).toHaveLength(2);
    for (const b of page.root.byClass('signboard')) {
      expect(b.byTag('button').length).toBeLessThanOrEqual(2);
      expect(b.classes).not.toContain('is-seen');
    }
    expect(css).toMatch(/\.signboard \{[^}]*visibility: hidden;/);
  });
});

describe('out of the opening', () => {
  const at = (x: number, y: number, u: number): Composition => {
    const c = compose(1173, 781, { x: 60, y: 40, w: 520, h: 400 }, null);
    return { ...c, house: { ...c.house, x, y, u } };
  };

  it('the house stands at first where it stood, and as large', () => {
    const [before, now] = [at(586, 640, 6), at(450, 630, 4)];
    const { x, y, s } = heldAs(before, now);
    expect(s).toBe(1.5);
    expect([x + 450 * s, y + 630 * s]).toEqual([586, 640]);
  });

  it('and never past an edge of the picture', () => {
    for (const now of [at(40, 200, 4), at(1160, 780, 4), at(586, 640, 9)]) {
      const { x, y, s } = heldAs(at(586, 640, 6), now);
      expect(s).toBeGreaterThanOrEqual(1);
      for (const [from, whole] of [[x, 1173], [y, 781]] as const) {
        expect(from).toBeLessThanOrEqual(0);
        expect(from + whole * s).toBeGreaterThanOrEqual(whole - 0.001);
      }
    }
  });
});

describe('the doors ask somebody in who has never played', () => {
  it('once all the lights are on, one after the other, and again', () => {
    const both = (ms: number): number[] => [invitation(ms, 0, 2), invitation(ms, 1, 2)].map((v) => Math.round(v * 10) / 10);
    expect(both(2000)).toEqual([0, 0]);
    expect(both(2800 + 1100)).toEqual([1, 0]);
    expect(both(2800 + 3300)).toEqual([0, 1]);
    expect(both(2800 + 5500)).toEqual([1, 0]);
  });
});

describe('the first time in the town', () => {
  const moving = (): void => void vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {} }));
  const asleep = (): string[] => page.root.byClass('is-asleep').map((e) => e.textContent);
  const PLAYED: Profile = { ...at('office', { finished: 1 }, { ...NEW_PROFILE, badges: ['ilk-sabah'] }), challenge: LETTER.challenge };
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('lights the places one after the other, each with its sound, and writes that down at once', () => {
    moving();
    const { log } = show(PLAYED, { team: true });
    expect(log).toEqual(['lit']);
    // Of the lights only the letter brings a name along; the building of the player has always been awake
    expect(asleep()).toEqual(['Umut']);
    const seen: string[] = [];
    for (let ms = 0; ms < 4000; ms += 100) {
      vi.advanceTimersByTime(100);
      if (log.length - 1 > seen.length) seen.push(`${ms + 100} ${asleep().length}`);
    }
    expect(seen).toEqual(['600 1', '1100 1', '1600 1', '2100 0']);
    expect(log.slice(1)).toEqual(['play lightOn', 'play lightOn', 'play lightOn', 'play lightOn']);
  });

  it('goes on where it was when the page is drawn again, and never starts over', () => {
    moving();
    const { log, draw } = show(PLAYED);
    vi.advanceTimersByTime(700);
    page.root.replaceChildren();
    draw({ ...PLAYED, placesLit: true });
    expect(asleep()).toEqual(['Umut']);
    vi.advanceTimersByTime(5000);
    expect(asleep()).toEqual([]);
    log.length = 0;
    draw({ ...PLAYED, placesLit: true });
    vi.advanceTimersByTime(5000);
    expect([log, asleep()]).toEqual([[], []]);
  });

  it('has them all at once and without a sound where nothing is to move', () => {
    const { log } = show(PLAYED);
    expect([log, asleep()]).toEqual([['lit'], []]);
    vi.advanceTimersByTime(5000);
    expect(log).toEqual(['lit']);
  });

  it('is for whoever is here for the first time, also before they have played', () => {
    moving();
    const { log } = show(NEW_PROFILE);
    vi.advanceTimersByTime(5000);
    expect(log[0]).toBe('lit');
    expect(log.slice(1).every((l) => l === 'play lightOn')).toBe(true);
    expect(log.length).toBeGreaterThan(1);
  });
});

/** Long enough for a board to be taken seriously. */
const wait = (): void => {
  const now = performance.now() + 500;
  vi.spyOn(performance, 'now').mockReturnValue(now);
};
/** The small button of a board, which opens a window there. */
const more = (id: PlaceId): void => {
  door(id).click();
  wait();
  board(id).byTag('button').at(-1)!.click();
};

describe('the other places', () => {
  it('the team opens a building, or takes the link of one', () => {
    const { log } = show(VETERAN, { team: true });
    expect([heading('team'), labels(board('team'))]).toEqual(['Ekip Gecesi', ['Bina aç', 'Linkle katıl']]);
    pressIn(board('team'), 'Bina aç');
    more('team');
    pressIn(openWindow()!, 'Bina aç');
    expect(log).toEqual(['team null', 'team null']);
    more('team');
    const [form] = openWindow()!.byTag('form');
    form!.requestSubmit();
    expect(openWindow()!.textContent).toContain('Önce linki yapıştır.');
    openWindow()!.byTag('input')[0]!.value = 'merhaba';
    form!.requestSubmit();
    expect(openWindow()!.textContent).toContain('Bu bir oda linkine benzemiyor.');
  });

  describe('the buildings of the team', () => {
    const [ONE, TWO] = ['a'.repeat(64), 'b'.repeat(64)];
    const week = weekOf(TODAY);
    const known = (...buildings: Profile['buildings']): Profile => ({ ...VETERAN, buildings });

    it('has the latest one on its sign, and whether it was played this week', () => {
      show(known({ id: TWO, name: 'Sis Han', week }, { id: ONE, name: 'Pusula Plaza', week: week - 1 }), { team: true });
      expect(line('team')).toContain('Pusula Plaza · bu hafta oynanmadı');
      show(known({ id: ONE, name: 'Pusula Plaza', week }), { team: true });
      expect(line('team')).toContain('Pusula Plaza · bu hafta oynandı');
      // And the board still says what it is
      expect([heading('team'), labels(board('team'))]).toEqual(['Ekip Gecesi', ['Binaya gir', 'Başka bina']]);
    });

    it('lets one in, forgets one, opens a new one, and takes a link', () => {
      const { log } = show(known({ id: TWO, name: 'Sis Han', week: null }, { id: ONE, name: 'Pusula Plaza', week }), { team: true });
      const press = (label: string, nth = 0): void => {
        more('team');
        openWindow()!.byTag('button').filter((b) => b.textContent === label)[nth]!.click();
      };
      more('team');
      expect(openWindow()!.textContent).toContain('Binaların');
      expect(openWindow()!.byTag('li').map((li) => li.byTag('p')[0]!.textContent)).toEqual(['Pusula Plaza · bu hafta oynandı', 'Sis Han · bu hafta oynanmadı']);
      pressIn(board('team'), 'Binaya gir');
      press('Gir');
      press('Gir', 1);
      press('Listeden çıkar', 1);
      press('Yeni bina aç');
      expect(log).toEqual([`team ${ONE}`, `team ${ONE}`, `team ${TWO}`, `forget ${TWO}`, 'team null']);
    });
  });

  it('a challenge shows up while there is something to say about it', () => {
    const received = (verdict: 'win' | null, day = TODAY): Profile => ({ ...VETERAN, challenge: { rival: RIVAL as Challenge, day, verdict } });
    show(VETERAN);
    expect(page.root.byClass('signboard--bottle')).toEqual([]);
    const { log } = show(received(null));
    expect(line('bottle')).toBe('Umut sıranı bekliyor: 5 gece dayandı.');
    expect(plaque('bottle')!.textContent).toBe('Umut');
    pressIn(board('bottle'), 'Linki aç');
    expect(log).toEqual(['challenge rival']);
    show(received('win'));
    expect([line('bottle'), labels(board('bottle'))]).toEqual(['Umut ile kapıştın, kazandın.', ['Bir daha kapış']]);
    show(at('office', { saved: saved(morning(), RIVAL) }, received(null)));
    expect(line('bottle')).toContain('Umut ile kapışman sürüyor');
    // Nothing to press while it is being played
    expect(labels(board('bottle'))).toEqual([]);
    show(received(null, TODAY - 8));
    expect(page.root.byClass('signboard--bottle')).toEqual([]);
  });
});

describe('the windows', () => {
  const tab = (name: string): void => page.root.byClass('dock')[0]!.byTag('button').find((b) => b.textContent.startsWith(name))!.click();

  it('say which places there are, and nothing of a plaza that nobody can go to', () => {
    show(VETERAN, { team: true });
    tab('Ne nerede?');
    expect(openWindow()!.byTag('h3').map((e) => e.textContent)).toEqual(['Ev', 'Plaza', 'Kasaba']);
    openWindow()!.close();
    show(VETERAN);
    tab('Ne nerede?');
    expect(openWindow()!.byTag('h3').map((e) => e.textContent)).toEqual(['Ev', 'Kasaba']);
    expect(openWindow()!.textContent).not.toMatch(/ekip/i);
  });

  it('leave the sound to one button, which goes round its three states and says which', () => {
    const { log, draw } = show(VETERAN);
    const speaker = () => page.root.byClass('dock__tab')[1]!;
    const picture = (): string => speaker().byTag('path').map((p) => p.attrs.get('d')).join();
    const seen = [picture()];
    for (const word of ['Toplantı', 'Kapalı', 'Açık']) {
      speaker().click();
      expect(speaker().textContent).toBe(`Ses: ${word}`);
      seen.push(picture());
    }
    expect(new Set(seen).size).toBe(3);
    expect(seen[3]).toBe(seen[0]);
    expect(log).toEqual(['sound meeting', 'sound off', 'sound on']);
    expect(page.body.byTag('dialog')).toHaveLength(0);
    // Chosen in another tab
    draw({ ...VETERAN, sound: { home: 'off', team: 'on' } });
    expect(speaker().textContent).toBe('Ses: Kapalı');
  });

  it('stay open when the page behind them is drawn again, and follow what has changed', () => {
    const built: Profile = { ...VETERAN, buildings: [{ id: 'a'.repeat(64), name: 'Pusula Plaza', week: null }] };
    const { draw } = show(VETERAN, { team: true });
    more('team');
    draw(built);
    expect(openWindow()!.textContent).toContain('Pusula Plaza');
    tab('Ne nerede?');
    const before = openWindow()!.children;
    draw(VETERAN);
    expect(openWindow()!.children).toBe(before);
    openWindow()!.close();
    expect(page.activeElement?.textContent).toBe('Ne nerede?');
    // From a board: to its button, or to the place once the board is away
    more('team');
    openWindow()!.close();
    expect(page.activeElement?.textContent).toBe('Linkle katıl');
    more('team');
    board('team').dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' }));
    openWindow()!.close();
    expect(page.activeElement).toBe(door('team'));
  });
});

it('remembers the place played last, and guesses when nothing was written down', () => {
  const data = new Map<string, string>();
  const storage = () => ({ getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) });
  expect(lastPlace(storage, VETERAN)).toBe('office');
  expect(lastPlace(storage, tale({ opened: true }))).toBe('lighthouse');
  rememberPlace(storage, 'lighthouse');
  expect(lastPlace(storage, VETERAN)).toBe('lighthouse');
});

/** What home.css says of `selector` on a page of this size, the last word first; only plain conditions on width and height. */
function said(selector: string, property: string, w: number, h: number): string | null {
  const holds = (condition: string): boolean => condition.split(',').some((one) => [...one.matchAll(/\(([\w-]+): ([\d./]+)(?:px)?\)/g)].every(([, what, value]) => {
    const [a, b = '1'] = value!.split('/');
    const limit = Number(a) / Number(b);
    const mine = what!.endsWith('width') ? w : what!.endsWith('height') ? h : what!.endsWith('aspect-ratio') ? w / h : NaN;
    return what!.startsWith('min') ? mine >= limit : mine <= limit;
  }));
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const blocks = [plain.replace(/@media [^{]+\{(?:[^{}]*\{[^}]*\})*\s*\}/g, ''), ...[...plain.matchAll(/@media ([^{]+)\{((?:[^{}]*\{[^}]*\})*)\s*\}/g)].filter(([, c]) => !c!.includes('prefers') && holds(c!)).map(([, , body]) => body!)];
  let found: string | null = null;
  for (const block of blocks) for (const [, list, body] of block.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (!list!.split(',').some((one) => one.trim() === selector)) continue;
    for (const [, value] of body!.matchAll(new RegExp(`(?:^|[;\\s])${property}: ([^;]+);`, 'g'))) found = value!;
  }
  return found;
}

/** Pages people have, and how much of each the sign of the game takes where it stands above the bay, as measured. */
const PAGES = [[1994, 1244, 0], [1280, 800, 0], [1000, 560, 0], [812, 375, 48], [768, 1024, 130], [375, 812, 92], [320, 568, 74]] as const;
/** The picture on each of them, with the bay as home.css lays it out. */
const SCREENS = PAGES.map(([w, h, sign]) => {
  const tall = h - sign;
  const spot = (name: string): { x: number; y: number; w: number; h: number } => {
    const share = (property: string): number | null => (/%$/.test(said(name, property, w, h) ?? '') ? parseFloat(said(name, property, w, h)!) / 100 : null);
    const [top, wide] = [share('top')!, share('width')!];
    return { x: share('left') === null && said(name, 'right', w, h) === '0' ? w * (1 - wide) : w * (share('left') ?? 0), y: sign + tall * top, w: w * wide, h: tall * (share('height') ?? 1 - top - share('bottom')!) };
  };
  return compose(w, h, spot('.bay__town'), spot('.bay__island'));
});

type Rect = readonly [x: number, y: number, w: number, h: number];
const overlap = (a: Rect, b: Rect): boolean => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
const isPhone = (w: number, h: number): boolean => w <= 599 || h <= 599;
/** The largest boards there are, as measured, and the row of windows. */
const boardOn = (id: PlaceId, w: number, h: number): { w: number; h: number } => {
  const k = Math.max(1, Math.min(w / 1280, h / 800));
  const wide = { team: 306, office: 0, tower: 0, bottle: 287, lot: 0 }[id] * k;
  return isPhone(w, h) ? { w: Math.min(w - 20, wide * 0.83), h: w < 360 ? 93 : 100 } : { w: wide, h: 128 * k };
};
const dockOn = (w: number, h: number): Rect => {
  const k = Math.max(1, Math.min(w / 1280, h / 800));
  const [wide, tall] = [(2 * 46 + (said('.dock', 'bottom', w, h) ? 6 : 8)) * k, 46 * k];
  return said('.dock', 'bottom', w, h) ? [w <= 599 ? 12 : 16, h - 12 - tall, wide, tall] : [w - 16 * k - wide, 14 * k, wide, tall];
};
/** Where a place is seen once it has been chosen. */
const heldFor = (id: PlaceId, c: (typeof SCREENS)[number]) => {
  const boards: Signboards = new Signboards([{ id, heading: '', line: '', main: null }], () => places, { calm: () => true, last: 'office', wake: () => {} });
  const places = new Places([{ id, button: boards.doorOf(id) }]);
  const { bottle } = places.arrange(c);
  boards.choose(id);
  const look = boards.look(c, performance.now());
  const sill = sillOf(id, c, bottle ?? null);
  const on = (x: number, y: number) => ({ x: look.x + x * look.s, y: look.y + y * look.s });
  return { look, on, sill: { ...on(sill.x, sill.y), ...(sill.above === undefined ? {} : { above: on(0, sill.above).y }) } };
};

describe('nothing lies on anything else', () => {
  const each = (check: (c: (typeof SCREENS)[number], name: string) => void): void => SCREENS.forEach((c) => check(c, `${c.w} by ${c.h}`));

  it('no signboard on the row of windows, on its own door, or beyond the page', () => {
    each((c, name) => {
      for (const id of ['team', 'bottle'] as const) {
        const { sill } = heldFor(id, c);
        const size = boardOn(id, c.w, c.h);
        const { left, top } = hangAt(sill, size, c, dockOn(c.w, c.h));
        const at: Rect = [left, top, size.w, size.h];
        expect(overlap(at, dockOn(c.w, c.h)), `${id} on the dock, ${name}`).toBe(false);
        expect(left >= 10 && top >= 10 && left + size.w <= c.w - 9 && top + size.h <= c.h - 9, `${id} on the page, ${name}`).toBe(true);
        // A phone held sideways is so low that the foot of a house may go under
        if (id !== 'bottle' && c.h > 479) expect(sill.y - top, `${id} over its place, ${name}`).toBeLessThan(9);
      }
    });
  });

  it('a badge hangs in the open sky, clear of places and boards', () => {
    each((c, name) => {
      const { w, h, house: { x, y, u }, tower } = c;
      const px = (property: string): number | null => {
        const value = said('.secret-badge', property, w, h);
        if (value === null || value === 'auto') return null;
        const n = parseFloat(value.replace('calc(', ''));
        return value.includes('%') ? (n / 100) * (property === 'left' ? w : h) : n * Math.max(1, Math.min(w / 1280, h / 800));
      };
      const k = Math.max(1, Math.min(w / 1280, h / 800));
      const size = isPhone(w, h) ? [160, 62] as const : [175 * k, 82 * k] as const;
      expect(px('top'), name).not.toBeNull();
      const badge: Rect = [px('left') ?? w - px('right')! - size[0], px('top')!, ...size];
      const block = (at: number, half: number, high: number): Rect => [x + (at - half) * u, y - high * u, half * 2 * u, high * u];
      const things: readonly (readonly [string, Rect])[] = [
        ['team', block(-50, 14, 95)], ['office', block(0, 22, 58)], ['keeper', block(-8, 6, 78)], ['tower', block(43, 7, 58)], ['pennant', block(49, 6.5, 66)],
        ['lighthouse', [tower!.x - 6 * tower!.u, tower!.y - 30 * tower!.u, 12 * tower!.u, 30 * tower!.u]], ['dock', dockOn(w, h)],
      ];
      for (const [what, rect] of things) expect(overlap(badge, rect), `${what}, ${name}`).toBe(false);
    });
  });

  it('the moon stands in the sky, and not behind a house where a press would still find it', () => {
    each((c, name) => expect(isSky(c, c.moon.x, c.moon.y), name).toBe(true));
  });

  it('the name of the office leaves its door free', () => {
    each((c, name) => {
      const k = Math.max(1, Math.min(c.w / 1280, c.h / 800));
      const tall = isPhone(c.w, c.h) ? 14 : 24 * k;
      // From 19.4 above the street down; the door begins at 14 and ends at 5
      expect(tall / c.house.u - 5.4, name).toBeLessThan(4.6);
    });
  });
});

describe('the picture behind the menu', () => {
  let frames: ReturnType<typeof fakeFrames>;
  let paints: number;
  let picture: Panorama;
  beforeEach(() => {
    vi.useFakeTimers();
    frames = fakeFrames();
    paints = 0;
    vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), { matches: false, query }));
    picture = new Panorama();
    Object.assign(picture.canvas, { offsetWidth: 100, offsetHeight: 100, getContext: () => { paints++; return null; } });
  });
  afterEach(() => vi.useRealTimers());
  const start = (): void => {
    const spot = (): HTMLElement => document.createElement('div');
    picture.show(page.root as unknown as HTMLElement, { office: spot(), light: spot() });
  };

  it('is composed for the page, not for how large it looks while it draws back out of the opening', () => {
    Object.assign(picture.canvas, { getBoundingClientRect: () => ({ left: -60, top: -80, width: 180, height: 180 }) });
    start();
    expect([picture.composition!.w, picture.composition!.h]).toEqual([100, 100]);
  });

  it('rests under an open window, and goes on when it closes', () => {
    start();
    frames.run(1);
    expect(paints).toBeGreaterThan(10);
    Object.assign(document, { querySelector: (s: string) => (s === 'dialog[open]' ? page.body : null) });
    frames.run(0.1);
    paints = 0;
    frames.run(2);
    expect(paints).toBe(0);
    // What is chosen in the window still shows
    picture.setDress({ hoodie: '#ffffff' });
    expect(paints).toBe(1);
    Object.assign(document, { querySelector: () => null });
    document.dispatchEvent(new Event('close'));
    frames.run(1);
    expect(paints).toBeGreaterThan(10);
  });

  it('gets sharper on a screen with more pixels, as often as that changes', () => {
    const asked: (EventTarget & { query: string })[] = [];
    vi.stubGlobal('matchMedia', (query: string) => {
      const list = Object.assign(new EventTarget(), { matches: false, query });
      if (query.includes('resolution')) asked.push(list);
      return list;
    });
    start();
    expect(picture.canvas.width).toBe(100);
    for (const [ratio, width] of [[2, 200], [1, 100]] as const) {
      Object.assign(window, { devicePixelRatio: ratio });
      asked.at(-1)!.dispatchEvent(new Event('change'));
      expect(picture.canvas.width).toBe(width);
      expect(asked.at(-1)!.query).toBe(`(resolution: ${ratio}dppx)`);
    }
    // Also where nobody says so
    Object.assign(window, { devicePixelRatio: 2 });
    frames.run(0.1);
    expect(picture.canvas.width).toBe(200);
  });
});

it('the picture is composed around the two places, side by side or one above the other', () => {
  const wide = compose(1280, 800, { x: 60, y: 40, w: 520, h: 400 }, { x: 700, y: 40, w: 520, h: 400 });
  expect(wide.tower!.x).toBeGreaterThan(wide.house.x);
  const tall = compose(375, 1000, { x: 12, y: 90, w: 350, h: 176 }, { x: 12, y: 450, w: 350, h: 200 });
  expect(tall.tower!.y).toBeGreaterThan(tall.house.y);
  // One horizon, behind the town, whichever way they stand
  for (const c of [wide, tall]) expect((c.house.y - c.horizon) / c.house.u).toBeCloseTo(21);
  // A wider window makes nothing larger and leaves the town where it was: there is only more water
  const wider = compose(1500, 800, { x: 60, y: 40, w: 520, h: 400 }, { x: 920, y: 40, w: 520, h: 400 });
  expect(wider.house).toEqual(wide.house);
  expect(wider.tower!.u).toBe(wide.tower!.u);
});

describe('the letter in the bottle', () => {
  it('floats in open water, clear of the houses and of the island, on every kind of screen', () => {
    const label = () => Object.assign(document.createElement('span'), { offsetWidth: 84, offsetHeight: 20 });
    for (const c of SCREENS) {
      const places = new Places([{ id: 'bottle', button: null, plaque: label() }]);
      const { bottle } = places.arrange(c);
      const { house: { x, y, u }, tower, quay } = c;
      expect(bottle!.y, `${c.w}`).toBeGreaterThan(y + quay + 6);
      expect(bottle!.y + 40, `${c.w}`).toBeLessThan(c.h);
      const onTower = Math.abs(bottle!.x - tower!.x) < 7 * tower!.u + 12 && bottle!.y > tower!.y - 34 * tower!.u && bottle!.y < tower!.y + 3 * tower!.u;
      expect(onTower, `${c.w} by ${c.h}`).toBe(false);
      // Nor under the rowing boat
      expect(Math.hypot(bottle!.x - (x + 58 * u), bottle!.y - (y + quay + 4 * u)), `${c.w}`).toBeGreaterThan(6 * u);
    }
  });
});

describe('the stylesheet of the home', () => {
  const rulesOf = (condition: string): string => css.split('@media ').filter((part) => part.startsWith(`${condition} {`)).join('');

  it('puts the town above the island on phones and in every window that is much taller than wide, and nowhere else', () => {
    expect(rulesOf('(max-width: 559px), (max-aspect-ratio: 4/5)')).toMatch(/\.bay__town \{[^}]*bottom: auto;/);
    // Whatever hangs the sign between them has to leave the tall ones alone
    for (const [, condition, first] of css.matchAll(/@media ([^{]+) \{\s*([.\w-]+)/g)) {
      if (condition!.includes('min-width') && ['.sign', '.home__notice', '.bay__town'].includes(first!)) expect(condition).toContain('(min-aspect-ratio: 801/1000)');
    }
  });
});

describe('places are the menu', () => {
  /** What Places needs to know about the screen: a wide one, with the two plates side by side. */
  const wide = compose(1280, 800, { x: 20, y: 34, w: 700, h: 520 }, { x: 780, y: 34, w: 480, h: 520 });
  const buttonOf = (label: string): HTMLButtonElement => {
    const button = document.createElement('button');
    button.append(label);
    return button;
  };
  const all = (): { places: Places; log: string[] } => {
    const log: string[] = [];
    const make = (id: PlaceId, button: HTMLButtonElement | null = buttonOf(id)): Place => {
      button?.addEventListener('click', () => log.push(id));
      return { id, button };
    };
    const places = new Places([make('team'), make('office'), make('lot', null)]);
    places.arrange(wide);
    return { places, log };
  };
  const { house: { x, y, u }, tower } = wide;

  it('the clock tower can be pressed as long as its button is not hidden', () => {
    const button = buttonOf('tower');
    const places = new Places([{ id: 'office', button: buttonOf('office') }, { id: 'tower', button }]);
    places.arrange(wide);
    expect(places.at(x + 43 * u, y - 30 * u)?.id).toBe('tower');
    button.hidden = true;
    expect(places.at(x + 43 * u, y - 30 * u)).toBeNull();
    expect(places.at(x, y - 20 * u)?.id).toBe('office');
  });

  it('whoever presses a building gets what is in it, and between them there is nothing', () => {
    const { places } = all();
    const at = (px: number, py: number): string | null => places.at(px, py)?.id ?? null;
    expect(at(x, y - 20 * u)).toBe('office');
    expect(at(x - 50 * u, y - 40 * u)).toBe('team');
    // The clock tower and the lighthouse are only to be looked at, and so is the pennant
    for (const [px, py] of [[x + 43 * u, y - 30 * u], [x + 51 * u, y - 62 * u], [tower!.x, tower!.y - 10 * tower!.u]] as const) expect(at(px, py), `${px},${py}`).toBeNull();
    // The sky, the sea, the hills, and whoever stands on the roof
    for (const [px, py] of [[640, 12], [660, y + 200], [x + 100 * u, wide.horizon - 5], [x - 8 * u, y - 70 * u]] as const) expect(at(px, py), `${px},${py}`).toBeNull();
  });

  it('go from left to right, and then along the dock', () => {
    show(LETTER, { team: true });
    // What a board has to do comes right after its place, and only once it is chosen
    const names = page.root.byTag('button').filter((b) => !b.hidden && !b.parentElement!.parentElement!.inert && !b.parentElement!.inert).map((b) => b.textContent.split('.')[0]);
    expect(names).toEqual(['Ekip Gecesi', 'Eve gir', 'Saat kulesi', 'Yakında', 'Meydan okuma', 'Ne nerede?', 'Ses: Açık']);
  });

  it('have a frame while they have the focus of a keyboard, and only then', () => {
    const { places } = all();
    const [team] = places.frames as unknown as FakeElement[];
    const button = places.at(x - 50 * u, y - 40 * u)!.button as unknown as FakeElement;
    button.dispatchEvent(new Event('focus'));
    expect(team!.classes).not.toContain('is-on');
    button.focusRing = true;
    button.dispatchEvent(new Event('focus'));
    expect(team!.classes).toContain('is-on');
    button.dispatchEvent(new Event('blur'));
    expect(team!.classes).not.toContain('is-on');
  });

  it('what has been put up at a place belongs to it: the sign on the roof', () => {
    const { places } = all();
    const at = (px: number, py: number): string | null => places.at(px, py)?.id ?? null;
    expect(at(x - 50 * u, y - 88 * u)).toBe('team');
  });
});

describe('what the windows say', () => {
  it('brings what is wrong with a link into view: a low window ends above it', () => {
    show(VETERAN, { team: true });
    more('team');
    openWindow()!.byTag('form')[0]!.requestSubmit();
    expect(page.scrolledTo?.textContent).toBe('Önce linki yapıştır.');
  });
});

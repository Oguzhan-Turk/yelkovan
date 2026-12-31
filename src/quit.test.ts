import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIG, newSeries, type NightRun } from './engine';
import { BADGES } from './meta/badges';
import { dailyChallenge, encodeChallenge } from './meta/challenge';
import { dayNumber } from './meta/daily';
import { HOME_SECRET_IDS } from './meta/home-secrets';
import { decodeTransfer, encodeTransfer } from './meta/transfer';
import { NEW_PROFILE, parseProfile, serializeProfile, type Profile } from './meta/profile';
import type { SettingId } from './settings';
import type { FlatActions } from './ui/flat/flat';
import type { StartActions, StartInfo, TownActions } from './ui/start';
import { fakeFrames, fakePage, type FakePage } from './ui/testing-dom';

/**
 * The rule of docs/game-design-faz-7.md §2, on the whole app: quitting from the menu comes
 * to exactly the same as closing the page at that moment and opening it again.
 */

/** The clock on the wall, for what no fake one can hurry. */
const later = globalThis.setTimeout;

let page: FakePage;
let frames: ReturnType<typeof fakeFrames>;
let stored: Map<string, string>;
let held: Set<string>;
let start: StartActions;
/** What the home screen has been told about nights that some tab is playing, each time it was drawn. */
let toldHeld: StartInfo['held'][];
/** The day the home screen shows. */
let shownDay: number;
let accept: () => void;
/** The doors between the flat and the town. */
let onTown: FlatActions['onTown'];
let onHome: TownActions['onHome'];
/** What the flat was told about its big screen, the last time. */
let atHome: Pick<StartInfo, 'isScreenOn' | 'played'>;
/** The record player of the flat, and what was on it when the flat was last drawn. */
let records: FlatActions['records'];
let found: ReturnType<typeof records.playing>;
/** What the sound has been told about the record since the page was opened. */
let told: string[] = [];

vi.mock('./ui/scene/scene', () => ({
  Scene: class {
    announce(): void {}
    resize(): void {}
    react(): void {}
    draw(): void {}
    pointAt(): void {}
    pinNote(): void {}
  },
}));
// Audio there is none, but what the sound is told about the record player is written down.
vi.mock('./ui/sound', async (original) => {
  const real = await original<typeof import('./ui/sound')>();
  return {
    ...real,
    createSound: (...how: Parameters<typeof real.createSound>) => {
      const sound = real.createSound(...how);
      return {
        ...sound,
        setRecord: (...what: Parameters<typeof sound.setRecord>) => {
          told.push(['put', ...what].join(' '));
          sound.setRecord(...what);
        },
        hearRecord: (isHere: boolean) => {
          told.push(isHere ? 'heard' : 'unheard');
          sound.hearRecord(isHere);
        },
      };
    },
  };
});
// The menus are not what this is about: they only say which one is up, and hand over their buttons.
vi.mock('./ui/flat/flat', () => ({
  showFlat(root: HTMLElement, state: StartInfo, actions: FlatActions) {
    atHome = { isScreenOn: state.isScreenOn, played: state.played };
    shownDay = state.today;
    toldHeld.push(state.held);
    root.replaceChildren(`home ${state.notice}`);
    start = actions;
    onTown = actions.onTown;
    records = actions.records;
    found = records.playing();
  },
}));
vi.mock('./ui/start', () => ({
  showStart(root: HTMLElement, state: Pick<StartInfo, 'notice'>, actions: TownActions) {
    root.replaceChildren(`town ${state.notice}`);
    onHome = actions.onHome;
  },
  showWelcome(root: HTMLElement, _: unknown, actions: { onAccept: () => void }) {
    root.replaceChildren('welcome');
    accept = actions.onAccept;
  },
  showArrival() {},
}));

// Nor is the opening: in these tests the light is already on.
vi.mock('./ui/intro', () => ({ isDarkFor: () => false, showOpening: () => () => {} }));

const settle = () => vi.advanceTimersByTimeAsync(0);
const profile = (): Profile => parseProfile(stored.get('nobetci.v4') ?? null);
const save = (next: Profile): void => void stored.set('nobetci.v4', serializeProfile(next));
/** What is on the screen, once everything that moves has settled. */
function screen(): string {
  frames.run(3);
  return page.root.textContent;
}

/**
 * Opens the page as a browser would after it was closed: nothing is left but the storage and the
 * address. A plain visit begins in the town; most of what is tested here goes on in the flat.
 */
async function open({ goesIn = true } = {}): Promise<void> {
  vi.unstubAllGlobals();
  vi.resetModules();
  held = new Set();
  toldHeld = [];
  told = [];
  page = fakePage();
  frames = fakeFrames();
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) });
  vi.stubGlobal('GainNode', class {});
  vi.stubGlobal('location', address);
  vi.stubGlobal('history', { replaceState: () => { address.hash = ''; } });
  vi.stubGlobal('navigator', {
    locks: {
      query: async () => ({ held: [...held].map((name) => ({ name })) }),
      request: async (name: string, _: unknown, use: (lock: unknown) => Promise<void> | undefined) => {
        if (held.has(name)) return use(null);
        held.add(name);
        await use({ name });
        held.delete(name);
      },
    },
  });
  Object.assign(document, { querySelector: (selector: string) => (selector === '#app' ? page.root : null) });
  await import('./main');
  await settle();
  if (goesIn && page.root.textContent === 'town ') onHome([]);
}
let address = { hash: '', pathname: '/', search: '', href: 'https://game.test/' };

function quit(warning: string): void {
  page.key('p');
  page.press('Nöbeti bırak');
  const dialog = page.body.byTag('dialog')[0]!;
  expect(dialog.byTag('p')[0]!.textContent).toBe(warning);
  dialog.byTag('button').find((b) => b.textContent === 'Bırak')!.click();
}

/** Lives the same night twice up to the same moment, then leaves by either way. */
async function bothWays({ before, hash = '', begin, seconds, warning, goOn = () => {}, heading = ['', ''] }: {
  readonly before: Profile;
  readonly hash?: string;
  readonly begin: () => void;
  readonly seconds: number;
  readonly warning: string;
  /** What the player does on return, so the app settles the night. */
  readonly goOn?: () => void;
  /** The same page is headed by the night that was, and for whoever comes back to it by the one that comes. */
  readonly heading?: readonly [quitted: string, closed: string];
}) {
  const results = [];
  for (const way of ['quit', 'close'] as const) {
    vi.setSystemTime(Date.UTC(2027, 0, 5, 12));
    stored = new Map();
    address = { ...address, hash };
    save(before);
    await open();
    begin();
    await settle();
    expect(page.root.byClass('play')).toHaveLength(1);
    frames.run(seconds);
    const during = profile();
    if (way === 'quit') {
      quit(warning);
      await settle();
      expect(held.size).toBe(0);
    } else {
      await open();
      goOn();
      await settle();
    }
    expect(page.root.byClass('play')).toHaveLength(0);
    results.push({ during, after: profile(), raw: stored.get('nobetci.v4'), screen: screen(), hash: address.hash });
  }
  const [quitted, closed] = results as [(typeof results)[0], (typeof results)[0]];
  expect(quitted.during).toEqual(closed.during);
  expect(quitted.after).toEqual(closed.after);
  expect(quitted.raw).toBe(closed.raw);
  expect(closed.screen).toContain(heading[1]);
  expect(quitted.screen).toBe(closed.screen.replace(heading[1], heading[0]));
  expect(quitted.hash).toBe(closed.hash);
  return quitted;
}

beforeEach(() => {
  vi.useFakeTimers();
  address = { hash: '', pathname: '/', search: '', href: 'https://game.test/' };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const inSeries = (place: SettingId, meter: number): Profile => ({
  ...NEW_PROFILE,
  story: { ...NEW_PROFILE.story, opened: true },
  places: { ...NEW_PROFILE.places, [place]: { ...NEW_PROFILE.places[place], saved: { series: { ...newSeries(7), meter }, rival: null, earned: [] } } },
});

describe('quitting is closing the page', () => {
  for (const [place, name] of [['office', 'uptime'], ['lighthouse', 'ışık']] as const) {
    it(`in a series that goes on (${place})`, async () => {
      const { during, after, screen } = await bothWays({
        before: inSeries(place, CONFIG.meter.max), seconds: 40,
        begin: () => start.onContinue(place), goOn: () => start.onContinue(place),
        warning: `Bu geceyi yarıda bırakırsan ${name} 0.300 düşer ve gece sayılmaz. Nöbet 2. geceyle sürer.`,
        heading: ['1. gece yarıda kaldıYarım gece sayılmaz. Sırada 2. gece var.', '2. gece1. gece yarıda kaldı, sayılmadı.'],
      });
      const paid = during.places[place].saved!.series;
      expect(paid.meter).toBeLessThan(CONFIG.meter.max);
      const { series } = after.places[place].saved!;
      expect(series).toMatchObject({ phase: 'morning', night: 2, meter: paid.meter - CONFIG.meter.abandoned });
      expect(screen).toContain('1. gece yarıda kaldı');
    });

    it(`in a series that ends with it (${place})`, async () => {
      const { after, screen } = await bothWays({
        before: inSeries(place, CONFIG.meter.floor + CONFIG.meter.abandoned), seconds: 25,
        begin: () => start.onContinue(place), goOn: () => start.onContinue(place),
        warning: `Bu geceyi yarıda bırakırsan ${name} %99.000'un altına iner: nöbet burada biter.`,
      });
      expect(after.places[place]).toMatchObject({ saved: null, finished: 1 });
      expect(screen).toContain('yarıda bırakıp düştün');
    });
  }

  it('in the official daily shift: the attempt is gone', async () => {
    const { after, screen } = await bothWays({
      before: NEW_PROFILE, seconds: 20, begin: () => start.onDaily(shownDay),
      warning: 'Bu geceyi yarıda bırakırsan bugünkü resmi hakkın yanar, puanın yazılmaz. Sonrası antrenman.',
    });
    expect(after.daily).toEqual({ day: dayNumber(Date.UTC(2027, 0, 5, 12)), score: null, streak: 1 });
    expect(screen).toBe('home ');
  });

  it('in a daily shift that is practice: nothing happens', async () => {
    const before = { ...NEW_PROFILE, badges: ['yoklama', 'aliskanlik'], daily: { day: dayNumber(Date.UTC(2027, 0, 5, 12)), score: 1200, streak: 3 } };
    const { after } = await bothWays({
      before, seconds: 20, begin: () => start.onDaily(shownDay),
      warning: 'Bu gece antrenman. Yarıda bırakırsan hiçbir şey yazılmaz.',
    });
    // But for what the night has said at its start
    expect(after).toEqual({ ...before, bluffsTold: true });
  });

  it("in a daily shift from a friend's link: back at the link", async () => {
    const day = dayNumber(Date.UTC(2027, 0, 5, 12));
    const run = { score: 900, clockMinutes: 200, meter: 99_500, hourlyScores: [300, 600, 800, 900, 900, 900] } as unknown as NightRun;
    const { screen, after } = await bothWays({
      before: NEW_PROFILE, seconds: 20, begin: () => accept(),
      hash: encodeChallenge(dailyChallenge(run, day, { name: 'Ada', look: 'blue', title: null })),
      warning: 'Bu geceyi yarıda bırakırsan bugünkü resmi hakkın yanar, puanın yazılmaz. Sonrası antrenman.',
    });
    expect(screen).toBe('welcome');
    expect(after.challenge?.verdict).toBeNull();
  });

  it('in a story night: the night is still there, untouched', async () => {
    const story = { ...NEW_PROFILE.story, opened: true, fails: 1 };
    const { after, screen } = await bothWays({
      before: { ...NEW_PROFILE, story }, seconds: 40,
      begin: () => {
        start.onStory();
        page.press('Nöbete başla');
      },
      warning: 'Bu geceyi yarıda bırakırsan gece sayılmaz. Döndüğünde aynı gece baştan başlar.',
    });
    expect(after.story).toEqual(story);
    expect(screen).toBe('home ');
  });
});

describe('the daily night is played in one tab at a time', () => {
  const NAME = 'nobetci.night.daily';
  const today = dayNumber(Date.UTC(2027, 0, 5, 12));
  const run = { score: 900, clockMinutes: 200, meter: 99_500, hourlyScores: [300, 600, 800, 900, 900, 900] } as unknown as NightRun;
  const link = encodeChallenge(dailyChallenge(run, today, { name: 'Ada', look: 'blue', title: null }));
  const practice: Profile = { ...NEW_PROFILE, daily: { day: today, score: null, streak: 1 } };
  const ways = {
    official: { before: NEW_PROFILE, hash: '', begin: () => start.onDaily(today) },
    practice: { before: practice, hash: '', begin: () => start.onDaily(today) },
    linked: { before: NEW_PROFILE, hash: link, begin: () => accept() },
  };
  for (const [name, { before, hash, begin }] of Object.entries(ways)) {
    const load = async (): Promise<void> => {
      vi.setSystemTime(Date.UTC(2027, 0, 5, 12));
      stored = new Map();
      address = { ...address, hash };
      save(before);
      await open();
    };

    it(`${name}: a second tab is sent home and nothing is spent`, async () => {
      await load();
      held.add(NAME);
      const { daily } = profile();
      begin();
      await settle();
      expect(page.root.byClass('play')).toHaveLength(0);
      expect(screen()).toBe('home Bu gece başka bir sekmede oynanıyor.');
      expect(profile().daily).toEqual(daily);
      // Once the other one is through, it can be played here
      held.delete(NAME);
      begin();
      await settle();
      expect(page.root.byClass('play')).toHaveLength(1);
    });

    it(`${name}: the night is free again once it is decided, and once it is left`, async () => {
      await load();
      begin();
      begin();
      await settle();
      expect([...held]).toEqual([NAME]);
      page.key('p');
      expect([...held]).toEqual([NAME]);
      page.key('p');
      while (page.root.byClass('hud__clock').length > 0 && held.size > 0) {
        frames.run(1);
        await settle();
      }
      expect(held.size).toBe(0);
      await load();
      begin();
      await settle();
      window.dispatchEvent(new Event('hashchange'));
      await settle();
      expect(page.root.byClass('play')).toHaveLength(0);
      expect(held.size).toBe(0);
    });
  }
});

describe('the menu knows who is playing', () => {
  const NAME = 'nobetci.night.daily';
  const ANY = ['daily', 'office', 'lighthouse'] as const;
  const start_ = {
    daily: () => start.onDaily(shownDay),
    office: () => start.onContinue('office'),
    lighthouse: () => start.onContinue('lighthouse'),
  };
  const load = async (): Promise<void> => {
    vi.setSystemTime(Date.UTC(2027, 0, 5, 12));
    stored = new Map();
    const { places } = inSeries('office', CONFIG.meter.max);
    save({ ...inSeries('lighthouse', CONFIG.meter.max), places: { ...inSeries('lighthouse', CONFIG.meter.max).places, office: places.office } });
    await open();
  };
  const home = async (): Promise<void> => {
    if (!page.root.textContent.startsWith('home')) window.dispatchEvent(new Event('hashchange'));
    await settle();
    expect(page.root.textContent).toBe('home ');
  };

  for (const kind of ANY) {
    it(`${kind}: nobody any more, however the night here has ended`, async () => {
      const ends = {
        quit: () => {
          page.key('p');
          page.press('Nöbeti bırak');
          page.body.byTag('dialog')[0]!.byTag('button').find((b) => b.textContent === 'Bırak')!.click();
        },
        decided: async () => {
          while (held.size > 0) {
            frames.run(1);
            await settle();
          }
          frames.run(3);
        },
        left: () => {},
      };
      for (const [way, end] of Object.entries(ends)) {
        await load();
        start_[kind]();
        await settle();
        expect(held.size, way).toBe(1);
        frames.run(3);
        // A look at the page in the middle of the night
        document.dispatchEvent(new Event('visibilitychange'));
        await settle();
        toldHeld = [];
        await end();
        await home();
        expect(held.size, way).toBe(0);
        expect(toldHeld.length, way).toBeGreaterThan(0);
        // Not even for a moment
        for (const told of toldHeld) expect(told[kind], way).not.toBe(true);
      }
    });
  }

  it('notices by itself when the tab that was playing is gone', async () => {
    await load();
    held.add(NAME);
    window.dispatchEvent(Object.assign(new Event('storage'), { key: null }));
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(toldHeld.at(-1)!.daily).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(toldHeld.at(-1)!.daily).toBe(true);
    held.delete(NAME);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(toldHeld.at(-1)!.daily).toBe(false);
    // And does not keep asking
    const query = vi.spyOn(navigator.locks, 'query');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(query).not.toHaveBeenCalled();
  });
});

it('the stored choice counts from the start, and a choice in a break is stored', async () => {
  stored = new Map();
  save({ ...inSeries('office', CONFIG.meter.max), volume: 'low', sound: { home: 'off', team: 'on' } });
  await open();
  start.onContinue('office');
  await settle();
  frames.run(1);
  page.key('p');
  const chosen = page.root.byClass('seg__opt').find((b) => b.attrs.get('aria-pressed') === 'true');
  expect(chosen?.textContent).toBe('Kapalı');
  page.press('Toplantı');
  // The plaza has a choice of its own; and quieter than quiet there is only the meeting
  expect(profile()).toMatchObject({ sound: { home: 'meeting', team: 'on' }, volume: 'full' });
});

it('a visit begins in the town; the lit window leads home, with the badge that the way in has brought, and the balcony door out again', async () => {
  stored = new Map();
  save(NEW_PROFILE);
  await open({ goesIn: false });
  expect(page.root.textContent).toBe('town ');
  onHome([BADGES[0]!]);
  expect(page.root.textContent).toBe('home ');
  await vi.advanceTimersByTimeAsync(1);
  expect(page.body.byClass('secret-badge')).toHaveLength(1);
  onTown();
  onHome([]);
  await vi.advanceTimersByTimeAsync(1);
  // Told once
  expect(page.body.byClass('secret-badge')).toHaveLength(1);
});

it('the big screen at home is off out of the town, and on with the game after a game', async () => {
  stored = new Map();
  save(NEW_PROFILE);
  await open();
  expect(atHome).toEqual({ isScreenOn: false, played: null });
  start.onNewSeries('office');
  await settle();
  frames.run(1);
  page.key('p');
  page.press('Nöbeti bırak');
  page.body.byTag('dialog')[0]!.byTag('button').find((b) => b.textContent === 'Bırak')!.click();
  await settle();
  page.press('Sonra devam ederim');
  expect(page.root.textContent).toBe('home ');
  expect(atHome).toEqual({ isScreenOn: true, played: 'office' });
  onTown();
  onHome([]);
  expect(atHome).toEqual({ isScreenOn: false, played: 'office' });
});

describe('the record at home', () => {
  /** Out of the night that is on, back to the flat. */
  const comeBack = async (): Promise<void> => {
    frames.run(1);
    page.key('p');
    page.press('Nöbeti bırak');
    page.body.byTag('dialog')[0]!.byTag('button').find((b) => b.textContent === 'Bırak')!.click();
    await settle();
    page.press('Sonra devam ederim');
    await settle();
    expect(page.root.textContent).toBe('home ');
  };
  beforeEach(() => {
    stored = new Map();
    save(NEW_PROFILE);
  });

  it('stays on through a night and the town, and is only heard in the flat', async () => {
    await open();
    expect(found).toBeNull();
    records.put('nightShift');
    expect(profile().record).toBe('nightShift');
    told = [];
    start.onNewSeries('office');
    await settle();
    expect(page.root.byClass('play')).toHaveLength(1);
    expect(told).toEqual(['unheard']);
    await comeBack();
    expect(told).toEqual(['unheard', 'heard']);
    expect(found).toBe('nightShift');
    onTown();
    await settle();
    expect(told.at(-1)).toBe('unheard');
    onHome([]);
    await settle();
    expect(told.at(-1)).toBe('heard');
    expect(found).toBe('nightShift');
    // It was never put on anew
    expect(told.filter((t) => t.startsWith('put'))).toEqual([]);
  });

  it('is found as it was left when the game is opened again, on or off', async () => {
    await open();
    records.put('nightShift');
    await open({ goesIn: false });
    // Not in the town
    expect(told).toEqual([]);
    onHome([]);
    expect(told).toEqual(['put nightShift leftOn', 'heard']);
    expect(found).toBe('nightShift');
    records.put(null);
    expect(profile().record).toBeNull();
    onTown();
    onHome([]);
    expect(found).toBeNull();
    await open();
    expect(found).toBeNull();
  });

  it('does not stop when home leads to home', async () => {
    await open();
    records.put('nightShift');
    held.add('nobetci.night.daily');
    told = [];
    start.onDaily(shownDay);
    await settle();
    expect(page.root.textContent).toBe('home Bu gece başka bir sekmede oynanıyor.');
    expect(told).not.toContain('unheard');
    expect(found).toBe('nightShift');
    // And is still noticed to be out of hearing after that
    onTown();
    await settle();
    expect(told.at(-1)).toBe('unheard');
  });

  it('does not draw the page anew when it goes on or off', async () => {
    await open();
    const drawings = toldHeld.length;
    records.put('nightShift');
    expect(start.isCurrent()).toBe(true);
    records.put(null);
    expect(start.isCurrent()).toBe(true);
    expect(toldHeld).toHaveLength(drawings);
  });
});

it('a page left open past midnight says so before anything starts', async () => {
  vi.setSystemTime(Date.UTC(2027, 0, 5, 12));
  const day = dayNumber(Date.now());
  stored = new Map();
  save({ ...NEW_PROFILE, daily: { day, score: 1200, streak: 3 } });
  await open();
  expect(start.isCurrent()).toBe(true);
  vi.setSystemTime(Date.UTC(2027, 0, 6, 12));
  expect(start.isCurrent()).toBe(false);
  expect(shownDay).toBe(day + 1);
  expect(start.isCurrent()).toBe(true);
  // Whatever happens, the day that is played is the one that was shown
  start.onDaily(day);
  // The night waits for its lock before it comes up
  await settle();
  expect(page.root.textContent).toContain(`Nöbet #${day}`);
  expect(profile().daily).toEqual({ day, score: 1200, streak: 3 });
});

it("a friend's daily shift does not start on a promise from yesterday", async () => {
  vi.setSystemTime(Date.UTC(2027, 0, 5, 12));
  const day = dayNumber(Date.now());
  const run = { score: 900, clockMinutes: 200, meter: 99_500, hourlyScores: [300, 600, 800, 900, 900, 900] } as unknown as NightRun;
  address = { ...address, hash: encodeChallenge(dailyChallenge(run, day, { name: 'Ada', look: 'blue', title: null })) };
  stored = new Map();
  save(NEW_PROFILE);
  await open();
  vi.setSystemTime(Date.UTC(2027, 0, 6, 12));
  accept();
  await settle();
  expect(page.root.byClass('play')).toHaveLength(0);
  accept();
  await settle();
  expect(page.root.byClass('play')).toHaveLength(1);
});

describe('a record from another device', () => {
  const incoming: Profile = { ...NEW_PROFILE, nickname: 'Ada', look: 'sand', badges: ['yoklama', 'ilk-sabah'].sort(), partsSeen: 1 };
  const here: Profile = { ...NEW_PROFILE, nickname: 'Umut', badges: ['domino'] };
  const dialog = () => page.body.byTag('dialog')[0];
  const press = (label: string): void => dialog()!.byTag('button').find((b) => b.textContent === label)!.click();
  const midday = Date.UTC(2027, 0, 5, 12);
  /** Reading a link takes the browser a moment of real time. */
  const read = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) {
      await new Promise((done) => later(done, 5));
      await settle();
    }
  };
  async function follow(hash: string, before = here): Promise<void> {
    vi.setSystemTime(midday);
    stored = new Map();
    save(before);
    address = { ...address, hash };
    await open();
    await read();
  }

  it('says what it brings and what is here, and stays outside after a no, which is the default', async () => {
    await follow(`#${await encodeTransfer(incoming)}`);
    expect(dialog()!.byTag('h2')[0]!.textContent).toBe('Bu cihazdaki kayıtla birleştirilsin mi?');
    expect(dialog()!.byTag('p')[0]!.textContent).toBe('Gelen: 2 rozet. Bu cihazda: 1 rozet. İkisinden ilerisi kalır; hiçbir şey silinmez.');
    expect(page.activeElement?.textContent).toBe('Vazgeç');
    expect(address.hash).toBe('');
    press('Vazgeç');
    expect(profile()).toEqual(here);
    expect(dialog()).toBeUndefined();
  });

  it('becomes one with the one here after a yes', async () => {
    await follow(`#${await encodeTransfer(incoming)}`);
    press('Birleştir');
    await read();
    expect(new Set(profile().badges)).toEqual(new Set(['yoklama', 'ilk-sabah', 'domino']));
    expect(profile()).toMatchObject({ nickname: 'Umut', look: 'sand' });
    expect(page.root.textContent).toBe('town Birleştirildi.');
  });

  it('gives a badge that only both together have earned', async () => {
    const team = (weeks: number[]): Profile => ({ ...here, badges: ['ekip-ilk'], team: { ...NEW_PROFILE.team, games: 2, weeks } });
    await follow(`#${await encodeTransfer(team([1, 3]))}`, team([2, 4]));
    press('Birleştir');
    await read();
    expect(profile().badges).toEqual(['ekip-ilk', 'ekip-dort-hafta']);
  });

  it('is given badges when the page opens, if the numbers in it already prove them', async () => {
    await follow('', { ...here, homeSecrets: [...HOME_SECRET_IDS] });
    expect(profile().badges).toEqual(['domino', 'ev-uc', 'ev-hepsi']);
    // One note for all of them, which survives that the page is drawn again
    const notes = page.body.byClass('secret-badge');
    expect(notes).toHaveLength(1);
    expect(notes[0]!.textContent).toContain('Her Taşın Altı');
  });

  it('does not bring back what has been used up since: the official shift, or a series that was lost', async () => {
    const series = { ...newSeries(7), night: 2, nights: [{ score: 1, meter: 99_500, solved: 1, missed: 0, clockMinutes: 360, abandoned: false }] };
    const old: Profile = { ...here, places: { ...here.places, office: { ...here.places.office, saved: { series, rival: null, earned: [] } } } };
    const link = await encodeTransfer(old);
    await follow('', old);
    start.onDaily(dayNumber(midday));
    await settle();
    expect(profile().daily).toMatchObject({ day: dayNumber(midday), score: null });
    const used = profile();
    const lost: Profile = { ...used, places: { ...used.places, office: { ...used.places.office, saved: null, finished: 1, ended: [7], endedAt: [0] } } };
    await follow(`#${link}`, lost);
    press('Birleştir');
    await read();
    expect(profile()).toEqual(lost);
  });

  it('waits outside while a night is being played in another tab, also when it began under the question', async () => {
    const link = await encodeTransfer(incoming);
    const FIRST = 'town Önce süren geceyi bitir, sonra linki yeniden aç.';
    for (const kind of ['office', 'lighthouse', 'daily', 'story', 'team']) {
      await follow('');
      held.add(`nobetci.night.${kind}`);
      address.hash = `#${link}`;
      page.send(new Event('hashchange'));
      await read();
      expect(page.root.textContent, kind).toBe(FIRST);
      expect(dialog()).toBeUndefined();
    }
    await follow(`#${link}`);
    held.add('nobetci.night.story');
    press('Birleştir');
    await read();
    expect(page.root.textContent).toBe(FIRST);
    expect(profile()).toEqual(here);
  });

  it('leaves the night on this very screen alone', async () => {
    await follow('', { ...here, story: { ...here.story, opened: true } });
    start.onStory();
    page.press('Nöbete başla');
    await settle();
    expect(page.root.byClass('play')).toHaveLength(1);
    expect(held).toContain('nobetci.night.story');
    address.hash = `#${await encodeTransfer(incoming)}`;
    page.send(new Event('hashchange'));
    await read();
    expect(page.root.byClass('play')).toHaveLength(1);
    expect(page.body.byClass('halt')[0]!.textContent).toBe('Önce süren geceyi bitir, sonra linki yeniden aç.');
    expect(address.hash).toBe('');
    vi.advanceTimersByTime(6000);
    expect(page.body.byClass('halt')).toHaveLength(0);
  });

  it('is refused from a newer game, or when it is damaged', async () => {
    const link = await encodeTransfer(incoming);
    const CUT = 'Link yolda kesilmiş olabilir. Öbür cihazda yeniden kopyala; olmazsa başka bir uygulamayla gönder.';
    for (const [hash, notice] of [[link.replace('tasi2', 'tasi3'), 'daha yeni bir sürümünden'], [link.slice(0, -4), CUT]] as const) {
      await follow(`#${hash}`);
      expect(page.root.textContent).toContain(notice);
      expect(dialog()).toBeUndefined();
      expect(profile()).toEqual(here);
    }
  });

  it('leaves through the wardrobe as a link', async () => {
    await follow('');
    vi.stubGlobal('URL', class { hash = ''; constructor(readonly base: string) {} get href() { return `${this.base}#${this.hash}`; } });
    expect(await decodeTransfer((await start.closet.transferLink()).split('#')[1]!)).toEqual({ status: 'ok', profile: here });
    start.closet.onWear({ look: 'green' });
    expect(profile()).toEqual({ ...here, look: 'green' });
  });
});

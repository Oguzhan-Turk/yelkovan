import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dayNumber } from '../../meta/daily';
import { STATES, type State } from '../../ornek-ev/states';
import { fakeCloset } from '../testing-closet';
import { fakePage, type FakeElement, type FakePage } from '../testing-dom';
import { DUCK_LINES, isMoving, motionAt, quack } from './answers';
import styles from './flat.css?raw';
import type { GameId } from './games';
import { NEEDLE_DOWN } from '../sound';
import { AT_REST } from './paint';
import { REFUSAL, STANDING, isTurning, poseOf, switched } from './player';
import type { RecordId } from '../records';
import type { FlatActions, showFlat as ShowFlat } from './flat';
import { layoutOf, reach, type Box, type Layout } from './layout';

let page: FakePage;
let showFlat: typeof ShowFlat;
const TODAY = dayNumber(Date.UTC(2027, 0, 5));

beforeEach(async () => {
  page = fakePage();
  // What the page remembers between two drawings is forgotten between two tests
  vi.resetModules();
  ({ showFlat } = await import('./flat'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** What is on the record player; the sound outlives a page. */
let on: RecordId | null = null;
let hasPlayer = false;
beforeEach(() => void (on = null));

function show(state: State, { lastPlace = state.lastPlace ?? 'office', notice = '', isScreenOn = true, played = null as GameId | null } = {}) {
  const log: string[] = [];
  const note = (name: string) => (...args: unknown[]): void => void log.push([name, ...args.map(String)].join(' '));
  const actions: FlatActions = {
    isCurrent: () => true, closet: fakeCloset(state.profile, log), onPlacesLit: note('lit'), onDaily: note('daily'), onContinue: note('continue'), onNewSeries: note('new'), onSound: note('sound'),
    onChallenge: note('challenge'), onStory: note('story'), onLogbook: note('logbook'), onHandover: note('handover'), onTeam: state.hasNoServer ? null : note('team'), onForgetBuilding: note('forget'),
    records: { playing: () => on, put: (id) => void (log.push(`record ${id}`), on = id), isThere: (isThere) => void (hasPlayer = isThere) },
    onTown: note('town'), trial: './trial-night', secrets: { found: () => [], onFound: () => [], play: note('play') },
  };
  showFlat(page.root as unknown as HTMLElement, { profile: state.profile, today: TODAY, notice, held: state.held ?? {}, lastPlace, isScreenOn, played }, actions);
  return log;
}

const one = (name: string): FakeElement => page.root.byClass(name)[0]!;
const model = (id: string): FakeElement => page.root.byTag('button').find((b) => b.getAttribute('data-game') === id)!;
/** What the screen offers, as it reads. */
const offered = (): string[] => one('flat__menu').children.map((c) => (typeof c === 'string' ? c : c.textContent));
const status = (): string => one('flat__line').textContent;
const press = (label: string): void => {
  const button = one('flat__menu').byTag('button').find((b) => b.textContent.startsWith(label));
  if (!button) throw new Error(`No "${label}" among ${offered().join(' | ')}`);
  button.click();
};
const window_ = (): FakeElement => page.body.byTag('dialog')[0]!;
const calls = (log: string[]): string[] => log.filter((l) => !l.startsWith('play'));

describe('what was done on the signs of the town is done in the flat', () => {
  it('a saved series: continue and a new one, from the office', () => {
    const log = show(STATES.kayitli!);
    expect(one('flat__name').textContent).toBe('Uzun Nöbet');
    expect(status()).toBe('3.210 puan · Rekor: 6 gece');
    expect(offered()).toEqual(['Devam et: 3. gece', 'Yeni Uzun Nöbet']);
    press('Devam et');
    press('Yeni');
    expect(log).toEqual(['continue office', 'new office']);
  });

  it('nothing saved: the one button starts', () => {
    const log = show(STATES.bos!);
    expect(offered()).toEqual(["Uzun Nöbet'e başla"]);
    press('Uzun');
    expect(log).toEqual(['new office']);
  });

  it('the story, its logbook, and the lighthouse as the one played last', () => {
    const log = show(STATES.fener!);
    expect(one('flat__name').textContent).toBe('Yelkovan Feneri');
    for (const label of offered()) press(label);
    expect(calls(log)).toEqual(['story', 'logbook']);
  });

  it('after the story: endless mode, a new run, the logbook and the hand-over, all on the screen', () => {
    const log = show(STATES.fenerson!);
    expect(offered()).toEqual(['Devam et: 3. gece', 'Yeni Sonsuz Kış', 'Defter', 'Nöbeti devret']);
    for (const label of offered()) press(label);
    expect(calls(log)).toEqual(['continue lighthouse', 'new lighthouse', 'logbook', 'handover']);
  });

  it('says why somebody was brought here', () => {
    show(STATES.kayitli!, { notice: 'Merhaba.' });
    expect(one('home__notice').textContent).toBe('Merhaba.');
  });

  it('a note that waits is said first', () => {
    show(STATES.not!);
    expect(status()).toBe('İskelede seni bekleyen bir not var.');
  });

  it('the daily night from the clock tower, and what it brings in its window', () => {
    const log = show(STATES.kayitli!);
    model('daily').click();
    expect(calls(log)).toEqual([]);
    expect(offered()).toEqual(['Geceye başla', 'Bu gece ne var?']);
    press('Geceye');
    expect(log).toEqual([`daily ${TODAY}`]);
    press('Bu gece');
    expect(window_().textContent).toContain(`Günün Nöbeti #${TODAY}`);
    window_().byTag('button').find((b) => b.textContent === 'Geceye başla')!.click();
    expect(log).toEqual([`daily ${TODAY}`, `daily ${TODAY}`]);
  });

  it('after the official night only practice is left', () => {
    show({ profile: { ...STATES.kayitli!.profile, daily: { day: TODAY, streak: 2, score: 100 } } });
    model('daily').click();
    expect(offered()).toEqual(['Antrenman yap', 'Bu gece ne var?']);
  });

  it('while another tab is playing: its words and no main button', () => {
    const log = show(STATES.tutulan!);
    expect(status()).toBe('3. gece başka bir sekmede oynanıyor.');
    expect(offered()).toEqual(['Yeni Uzun Nöbet']);
    expect(page.root.byClass('gbtn--primary')).toEqual([]);
    model('daily').click();
    expect(status()).toContain('başka sekmede oynanıyor');
    expect(offered()).toEqual(['Bu gece ne var?']);
    press('Bu gece');
    expect(window_().byClass('gbtn--primary')).toEqual([]);
    expect(calls(log)).toEqual([]);
  });

  it('no press on a model starts anything', () => {
    for (const state of Object.values(STATES)) {
      const log = show(state);
      for (const button of page.root.byClass('flat__model')) button.click();
      expect(calls(log)).toEqual([]);
    }
  });

  it('the door goes to the town, the board opens the badges, the rail the wardrobe', () => {
    const log = show(STATES.rozetli!);
    one('flat__door').click();
    expect(calls(log)).toEqual(['town']);
    expect(one('flat__badges').getAttribute('aria-haspopup')).toBe('dialog');
    one('flat__badges').click();
    expect(window_().textContent).toContain('Rozetler');
    const news = one('flat__wardrobe').byClass('dock__news')[0]!;
    expect(news.hidden).toBe(false);
    one('flat__wardrobe').click();
    expect(news.hidden).toBe(true);
    expect(calls(log)).toEqual(['town', 'open']);
  });

  it('the places and the sound, from the corner', () => {
    show(STATES.kayitli!);
    const [how] = page.root.byClass('dock__tab');
    how!.click();
    expect(window_().textContent).toContain('Ne nerede?');
    expect(window_().textContent).toContain('Kasaba');
    window_().byClass('window__close')[0]!.click();
    const log = show(STATES.kayitli!);
    page.root.byClass('dock__tab')[1]!.click();
    expect(log).toEqual(['sound meeting']);
  });
});

describe('somebody who has never played', () => {
  const comeIn = (): string[] => show(STATES.yeni!, { lastPlace: 'lighthouse', isScreenOn: false });

  it('finds the room that everybody finds: the screen off, and nothing that calls', () => {
    comeIn();
    expect([one('flat__screen').hidden, one('flat__power').hidden]).toEqual([true, false]);
    expect(one('flat__power').classes).not.toContain('is-waiting');
    const room = one('flat').getAttribute('class');
    page.root.replaceChildren();
    show(STATES.bos!, { isScreenOn: false });
    expect(one('flat').getAttribute('class')).toBe(room);
  });

  it('switches the screen on, and finds the first night with nothing to choose before it', () => {
    const log = comeIn();
    one('flat__power').click();
    expect(one('flat__name').textContent).toBe('Uzun Nöbet');
    expect(offered()).toEqual(['İlk gecene başla2 dakika']);
    expect(one('flat__rules').hidden).toBe(true);
    press('İlk gecene');
    expect(log).toEqual(['new office']);
    // A press on the picture begins nothing: it shows the button
    one('flat__screen').click();
    expect(log).toEqual(['new office']);
    expect(one('flat__menu').classes).toContain('is-wanted');
  });

  it('looks around by pressing a model, and comes back to the first night by the model of the office', () => {
    const log = comeIn();
    model('lighthouse').click();
    expect(offered()).toEqual(['Başla']);
    expect(one('flat__rules').hidden).toBe(false);
    one('flat__screen').click();
    expect(calls(log)).toEqual([]);
    model('office').click();
    expect(offered()).toEqual(['İlk gecene başla2 dakika']);
  });
});

describe('what answers a press', () => {
  it('the duck says something, never the same twice in a row', () => {
    show(STATES.kayitli!);
    const said: string[] = [];
    for (let i = 0; i < 40; i++) {
      one('flat__duck').click();
      said.push(one('flat__bubble').textContent);
    }
    expect(one('flat__bubble').hidden).toBe(false);
    expect(said.every((line, i) => (DUCK_LINES as readonly string[]).includes(line) && line !== said[i - 1])).toBe(true);
  });

  it('the duck squeaks, but quick presses are one squeak and not a rattle', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const log = show(STATES.kayitli!);
    const duck = one('flat__duck');
    // Instead of the click of a button, not on top of it
    expect(duck.attrs.has('data-own-sound')).toBe(true);
    for (const at of [1000, 1100, 1250, 1319, 1320]) {
      clock.mockReturnValue(at);
      duck.click();
    }
    expect(log).toEqual(['play squeak', 'play squeak']);
  });

  it('its words fade before they are gone, and a new press brings them back', () => {
    vi.useFakeTimers();
    try {
      show(STATES.kayitli!);
      const bubble = one('flat__bubble');
      const state = () => [bubble.hidden, bubble.classes.includes('is-going')];
      one('flat__duck').click();
      expect(state()).toEqual([false, false]);
      vi.advanceTimersByTime(2700);
      expect(state()).toEqual([false, true]);
      one('flat__duck').click();
      expect(state()).toEqual([false, false]);
      vi.advanceTimersByTime(2700);
      vi.advanceTimersByTime(300);
      expect(state()[0]).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('picks from all the other lines, whatever the dice say', () => {
    for (const last of DUCK_LINES) {
      const all = Array.from({ length: 100 }, (_, i) => quack(last, i / 100));
      expect(new Set(all)).toEqual(new Set(DUCK_LINES.filter((l) => l !== last)));
      expect(quack(last, 0.999999)).not.toBe(last);
    }
  });

  it('the lamp switches off and on, and the cat is heard', () => {
    const log = show(STATES.kayitli!);
    one('flat__switch').click();
    expect(one('flat').classes).toContain('is-lamp-off');
    expect(one('flat').textContent).toContain('Herkes uyurken… biri de uyudu.');
    one('flat__switch').click();
    expect(one('flat').classes).not.toContain('is-lamp-off');
    one('flat__cat').click();
    expect(log).toEqual(['play lamp', 'play lamp', 'play meow']);
  });
});

describe('the big screen', () => {
  const power = (): FakeElement => one('flat__power');
  const shown = (): string | null => (one('flat__screen').hidden ? null : one('flat__name').textContent);
  /** Comes in from the town, or back from a game. */
  const comeIn = (state: State, how: Parameters<typeof show>[1] = {}): string[] => {
    page.root.replaceChildren();
    return show(state, { isScreenOn: false, ...how });
  };
  const waiting = (): boolean => power().classes.includes('is-waiting');
  const calm: State = { profile: { ...STATES.bos!.profile } };

  it('is off when somebody comes in, and a press brings up what was played last, ready to start', () => {
    const log = comeIn(calm);
    expect([shown(), power().hidden, power().textContent]).toEqual([null, false, 'Ekranı aç']);
    expect(page.root.byClass('flat__model').every((m) => m.getAttribute('aria-pressed') === 'false')).toBe(true);
    power().click();
    expect([shown(), power().hidden]).toEqual(['Uzun Nöbet', true]);
    press('Uzun');
    expect(log).toEqual(['new office']);
  });

  it('comes on with the game whose model is pressed: one press, not two', () => {
    comeIn(calm);
    model('lighthouse').click();
    expect(shown()).toBe('Yelkovan Feneri');
  });

  it('is on, with that game, for whoever comes back from one, and off again out of the town', () => {
    comeIn(calm, { isScreenOn: true, played: 'daily' });
    expect(shown()).toBe('GÜNÜN NÖBETİ');
    comeIn(calm, { played: 'daily' });
    expect(shown()).toBeNull();
    power().click();
    expect(shown()).toBe('GÜNÜN NÖBETİ');
  });

  it('stays as it is while the page is drawn again', () => {
    comeIn(calm);
    show(calm, { isScreenOn: false });
    expect(shown()).toBeNull();
    model('daily').click();
    show(calm, { isScreenOn: false });
    expect(shown()).toBe('GÜNÜN NÖBETİ');
  });

  it('blinks while something waits in one of the games, and then shows that one', () => {
    comeIn(calm);
    expect(waiting()).toBe(false);
    comeIn({ profile: { ...calm.profile, places: STATES.fenerson!.profile.places } });
    expect(waiting()).toBe(true);
    power().click();
    expect(shown()).toBe('Yelkovan Feneri');
    // Two wait: the one played last
    comeIn(STATES.fener!);
    power().click();
    expect(shown()).toBe('Yelkovan Feneri');
    comeIn(STATES.kayitli!);
    power().click();
    expect(shown()).toBe('Uzun Nöbet');
  });

  it('is off for everybody who comes in, whoever they are', () => {
    for (const state of Object.values(STATES)) {
      comeIn(state);
      expect(shown()).toBeNull();
    }
  });
});

describe('the record player', () => {
  it('says whether it is in the room: on a phone it is not, and nothing could be taken off', () => {
    const wide = { innerWidth: 1173, innerHeight: 781 };
    for (const [size, is] of [[wide, true], [{ innerWidth: 375, innerHeight: 812 }, false]] as const) {
      Object.assign(window, size);
      page.root.replaceChildren();
      show(STATES.bos!);
      expect(hasPlayer).toBe(is);
    }
    Object.assign(window, wide);
  });

  const player = (): FakeElement => one('flat__player');

  it('plays when it is pressed, stops when it is pressed again, and never begins by itself', () => {
    const log = show(STATES.kayitli!);
    expect(log).toEqual([]);
    expect(player().getAttribute('aria-pressed')).toBe('false');
    player().click();
    expect(player().getAttribute('aria-pressed')).toBe('true');
    player().click();
    expect(player().getAttribute('aria-pressed')).toBe('false');
    expect(log).toEqual(['record nightShift', 'record null']);
  });

  it('plays on while the page is drawn again', () => {
    show(STATES.kayitli!);
    player().click();
    const log = show(STATES.kayitli!);
    expect(player().getAttribute('aria-pressed')).toBe('true');
    expect(log).toEqual([]);
  });

  it('is left alone by every other press in the room', () => {
    show(STATES.kayitli!);
    player().click();
    const log = show(STATES.kayitli!);
    for (const button of page.root.byTag('button')) if (button !== player()) button.click();
    expect(player().getAttribute('aria-pressed')).toBe('true');
    expect(log.length).toBeGreaterThan(5);
    expect(log.filter((l) => l.startsWith('record'))).toEqual([]);
  });

  it('stays on while the sound is off, says why nothing is heard, and can be taken off', () => {
    on = 'nightShift';
    const state = STATES.kayitli!;
    const log = show({ ...state, profile: { ...state.profile, sound: { home: 'off', team: 'off' } } });
    expect(player().getAttribute('aria-pressed')).toBe('true');
    expect(player().textContent).toBe('Pikap (ses kapalı)');
    player().click();
    expect(player().getAttribute('aria-pressed')).toBe('false');
    expect(log).toEqual(['record null']);
    // And is not put on again
    player().click();
    expect(log).toEqual(['record null']);
    const playing = switched(STANDING, true, 0);
    expect(poseOf(playing, 5000, true)).toEqual({ ...poseOf(playing, 5000, false), light: 'mute' });
    expect(poseOf(playing, 5000, false).light).toBe('on');
  });

  it('cannot play without sound, and says so', () => {
    const state = STATES.kayitli!;
    const log = show({ ...state, profile: { ...state.profile, sound: { home: 'off', team: 'off' } } });
    expect(player().textContent).toBe('Pikap (ses kapalı)');
    player().click();
    expect(player().getAttribute('aria-pressed')).toBe('false');
    expect(log).toEqual([]);
  });

  it('has no place on the shelf of a narrow screen', () => {
    expect(layoutOf(1173, 781, 3).player).not.toBeNull();
    expect(layoutOf(375, 812, 3).player).toBeNull();
  });

  it('swings its arm in, turns, and comes to rest from wherever it was', () => {
    expect(poseOf(STANDING, 0, false)).toEqual({ turned: STANDING.turned, arm: 0, light: 'ready', sign: 0 });
    const on = switched(STANDING, true, 1000);
    expect(poseOf(on, 1000, false).arm).toBe(0);
    expect(poseOf(on, 1000 + 1000 * NEEDLE_DOWN, false).arm).toBe(1);
    // One turn in 1.8 seconds, once it is up to speed
    expect(poseOf(on, 11_800, false).turned - poseOf(on, 10_000, false).turned).toBeCloseTo(2 * Math.PI, 3);
    const off = switched(on, false, 12_000);
    expect(poseOf(off, 12_000, false).turned).toBeCloseTo(poseOf(on, 12_000, false).turned % (2 * Math.PI), 6);
    expect(poseOf(off, 12_700, false).arm).toBe(0);
    expect([isTurning(on, 9e6), isTurning(off, 12_100), isTurning(off, 16_000), isTurning(STANDING, 5)]).toEqual([true, true, false, false]);
  });

  it('pressed in vain the arm sets out, turns back, and a sign says why; standing still, the sign alone', () => {
    const asked = { ...STANDING, refused: 1000 };
    expect(poseOf(asked, 1300, true).arm).toBeGreaterThan(0.2);
    expect(poseOf(asked, 1900, true)).toMatchObject({ arm: 0, sign: 1, light: 'mute' });
    expect(poseOf(asked, 1000 + REFUSAL, true).sign).toBe(0);
    expect(poseOf(asked, 1300, true, true)).toMatchObject({ arm: 0, sign: 1 });
  });
});

describe('what notices a pointer', () => {
  const over = (el: FakeElement, pointerType = 'mouse'): void => void el.dispatchEvent(Object.assign(new Event('pointerenter'), { pointerType }));
  const away = (el: FakeElement): void => void el.dispatchEvent(new Event('pointerleave'));
  /** Which thing is lit up now, if any. */
  const lit = (): string | null => (one('flat__glow').classes.includes('is-on') ? one('flat__glow').getAttribute('data-over') : null);
  const things = (): [string, FakeElement][] => [
    ['door', one('flat__door')], ['office', model('office')], ['lighthouse', model('lighthouse')], ['badges', one('flat__badges')],
    ['wardrobe', one('flat__wardrobe')], ['lamp', one('flat__switch')], ['duck', one('flat__duck')], ['cat', one('flat__cat')], ['robot', one('flat__robot')], ['player', one('flat__player')],
  ];

  it('the thing itself lights up, and goes dark when the pointer leaves: never a box around it', () => {
    show(STATES.kayitli!);
    for (const [name, button] of things()) {
      over(button);
      expect(lit()).toBe(name);
      away(button);
      expect(lit()).toBeNull();
    }
    expect(styles).not.toMatch(/\.flat__hit:hover/);
  });

  it('a finger leaves nothing lit', () => {
    show(STATES.kayitli!);
    over(one('flat__door'), 'touch');
    expect(lit()).toBeNull();
  });

  it('the keyboard gets the same answer, and a press with the mouse does not hold it', () => {
    show(STATES.kayitli!);
    const door = one('flat__door');
    door.dispatchEvent(new Event('focus'));
    expect(lit()).toBeNull();
    door.focusRing = true;
    door.dispatchEvent(new Event('focus'));
    expect(lit()).toBe('door');
    door.dispatchEvent(new Event('blur'));
    expect(lit()).toBeNull();
  });

  it('with movement on, the living things move instead of lighting up', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {} }));
    show(STATES.kayitli!);
    over(one('flat__cat'));
    expect(lit()).toBeNull();
    over(one('flat__door'));
    expect(lit()).toBe('door');
  });

  it('the duck tilts, the cat lifts its head, the vacuum blinks once; then they settle', () => {
    const noticed = { duck: { at: 1000, on: true }, cat: { at: 1000, on: true }, robot: { at: 1000, on: true } };
    expect(motionAt({}, 1000, noticed).duck.tilt).toBeCloseTo(0);
    expect(motionAt({}, 1300, noticed).duck.tilt).toBeLessThan(-0.1);
    expect(motionAt({}, 1300, noticed).cat.lift).toBe(1);
    expect(motionAt({}, 1120, noticed).robot.shut).toBeGreaterThan(0.5);
    expect(motionAt({}, 1500, noticed).robot.shut).toBe(0);
    expect(isMoving({}, 1100, noticed)).toBe(true);
    expect(isMoving({}, 1500, noticed)).toBe(false);
    const left = { duck: { at: 2000, on: false }, cat: { at: 2000, on: false } };
    expect(motionAt({}, 2400, left).duck).toEqual(AT_REST.duck);
    expect(motionAt({}, 2400, left).cat.lift).toBe(0);
  });
});

it('everything pressable is a button or a link with a name, in reading order', () => {
  show(STATES.kayitli!);
  const all = page.root.byTag('button').filter((b) => !b.hidden);
  expect(all.every((b) => b.textContent.trim().length > 0 || (b.getAttribute('title') ?? '').length > 0)).toBe(true);
  const order = all.map((b) => b.classes.find((c) => c.startsWith('flat__') && c !== 'flat__hit') ?? (b.classes.includes('dock__tab') ? 'corner' : 'screen'));
  expect([...new Set(order)]).toEqual(['flat__door', 'screen', 'flat__rules', 'flat__model', 'flat__badges', 'flat__wardrobe', 'flat__duck', 'flat__cat', 'flat__switch', 'flat__robot', 'flat__player', 'corner']);
});

it('the trial night is there only while the game is being worked on', () => {
  show(STATES.kayitli!);
  expect(page.root.byClass('flat__model').map((m) => m.getAttribute('data-game'))).toEqual(['office', 'daily', 'lighthouse', 'trial']);
  model('trial').click();
  expect(one('flat__menu').byTag('a').map((a) => a.getAttribute('href'))).toEqual(['./trial-night']);
  vi.stubEnv('DEV', false);
  page.root.replaceChildren();
  show(STATES.kayitli!);
  expect(page.root.byClass('flat__model').map((m) => m.getAttribute('data-game'))).toEqual(['office', 'daily', 'lighthouse']);
  expect(page.root.byTag('a')).toEqual([]);
});

const SIZES = [[1173, 781], [1280, 800], [1994, 1244], [1024, 768], [768, 1024], [375, 812], [320, 568]] as const;
const pressable = (l: Layout): Box[] => [l.door, ...l.models, l.badges, l.rail, l.duck, l.cat, ...(l.lamp ? [l.lamp] : []), ...(l.robot ? [l.robot] : [])].map((b) => reach(b)).concat(l.screen);
const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

describe.each(SIZES)('at %i by %i', (w, h) => {
  it.each([3, 4])('with %i games: every press has 44 pixels, and no two lie on each other', (games) => {
    const layout = layoutOf(w, h, games);
    const boxes = pressable(layout);
    for (const b of boxes) {
      expect(Math.min(b.w, b.h)).toBeGreaterThanOrEqual(43.5);
      expect(b.x).toBeGreaterThanOrEqual(-1);
      expect(b.x + b.w).toBeLessThanOrEqual(w + 1);
      expect(b.y + b.h).toBeLessThanOrEqual(h + 1);
    }
    expect(boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => overlaps(a, b)).map((b) => [a, b]))).toEqual([]);
  });
});

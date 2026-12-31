import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACTIONS, CONFIG, World, newSeries, planNight, planSeriesNight, summarizeNight, totalOf, type Action, type NightPlan, type Setting, type Speech,
} from '../engine';
import { OFFICE } from '../settings/office';
import { LIGHTHOUSE } from '../settings/lighthouse';
import { WALKING, mountPlay, type PlayOptions } from './play';
import { planStoryNight } from '../meta/story';
import type { SceneArt } from './scene/art';
import { fakeFrames, fakePage, type FakeElement, type FakePage } from './testing-dom';

const scene = vi.hoisted(() => ({ pointed: [] as (string | null)[], reacted: [] as string[], pinned: [] as string[], announced: [] as { heading: string; seconds?: number; untilAlarm?: boolean }[] }));
vi.mock('./scene/scene', () => ({
  Scene: class {
    announce(banner: { heading: string }): void { scene.announced.push(banner); }
    resize(): void {}
    react(event: { type: string }): void { scene.reacted.push(event.type); }
    draw(): void {}
    pointAt(station: string | null): void { scene.pointed.push(station); }
    pinNote(_: string, text: string): void { scene.pinned.push(text); }
    hit = () => ({ type: 'floor', point: { x: 0, y: 0 } });
  },
}));

const COUNT = CONFIG.pause.countdownSeconds;
let page: FakePage;
let frames: ReturnType<typeof fakeFrames>;
let world: World;
let wall: number;
let sounds: string[];
let warnings: number;
let stop: () => void;
const on = {
  onSoundMode: vi.fn(), onQuit: vi.fn(), onMeter: vi.fn(), onDecided: vi.fn(), onEnd: vi.fn(),
};

const plan = (): NightPlan => planSeriesNight(OFFICE, newSeries(7));

function mount(over: NightPlan = plan(), setting: Setting = OFFICE, more: Partial<PlayOptions> = {}): void {
  world = new World(setting, over);
  const options: PlayOptions = {
    art: {} as SceneArt, dress: { hoodie: '#000' }, keepsakes: { postcard: false }, boat: 'passes', label: '1. gece', scoreBefore: 0, rival: null, standing: null,
    sound: { play: (name) => sounds.push(name), setMuted() {}, setMode() {}, setVolume() {}, setAmbience() {}, setRecord() {}, hearRecord() {}, record: () => null },
    soundMode: 'on', now: () => wall,
    quitWarning: (meter) => { warnings += 1; return `gösterge ${meter}`; },
    ...on, ...more,
  };
  stop = mountPlay(page.root as unknown as HTMLElement, world, options);
}

beforeEach(() => {
  vi.useFakeTimers();
  page = fakePage();
  frames = fakeFrames();
  wall = 1_000_000;
  sounds = [];
  warnings = 0;
  scene.pointed.length = scene.reacted.length = scene.pinned.length = scene.announced.length = 0;
  for (const spy of Object.values(on)) spy.mockClear();
  mount();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const cover = (): FakeElement | undefined => page.root.byClass('break')[0];
const menu = (): FakeElement | undefined => page.root.byClass('night-menu')[0];
const dialog = (): FakeElement | undefined => page.body.byTag('dialog')[0];
const log = () => page.root.byClass('device__message')[0]!.textContent;
const away = (el: FakeElement | null): boolean => el !== null && ((el.inert && el.classes.includes('is-away')) || away(el.parent));
/** Text somebody can get at, with their eyes or with a screen reader. */
const readable = (el: FakeElement = page.root): string =>
  el.hidden || el.inert || el.classes.includes('is-away') ? '' : el.children.map((c) => (typeof c === 'string' ? c : readable(c))).join(' ');
const answer = (label: string): void => dialog()!.byTag('button').find((b) => b.textContent === label)!.click();

/** Walks to the first alarm. Tells what there is to see, which is not on the screen yet. */
function walkToAlarm(): string {
  while (!world.selected) {
    frames.run(0.1);
    const [incident] = world.game.incidents;
    if (incident) world.walkToStation(incident.station);
  }
  frames.run(0.1);
  return world.selected.alarm.text;
}
/** ...and looks until it is. */
function reachAlarm(): string {
  const text = walkToAlarm();
  frames.run(CONFIG.bluff.lookSeconds);
  return text;
}
function takeBreaks(count = CONFIG.pause.perNight): void {
  for (let i = 0; i < count; i++) {
    page.key('p');
    expect(cover()).toBeDefined();
    page.press('Devam et');
    frames.run(COUNT + 0.1);
    expect(cover()).toBeUndefined();
  }
}
function hideFor(seconds: number): void {
  page.setVisible(false);
  wall += seconds * 1000;
  frames.run(1);
  page.setVisible(true);
}

describe('a break', () => {
  it('stops the world for as long as it lasts, and time does not jump afterwards', () => {
    frames.run(3);
    page.key('Escape');
    const { elapsed } = world.game;
    frames.run(600);
    page.key('Escape');
    frames.run(COUNT - 0.1);
    expect(world.game.elapsed).toBe(elapsed);
    frames.run(0.3);
    expect(cover()).toBeUndefined();
    expect(world.game.elapsed).toBeGreaterThan(elapsed);
    expect(world.game.elapsed).toBeLessThan(elapsed + 0.35);
  });

  it('hides everything of the night, the alarm above all', () => {
    const text = reachAlarm();
    expect(readable()).toContain(text.slice(0, 5));
    page.root.byClass('hud__pause')[0]!.click();
    expect(readable()).not.toContain(text.slice(0, 5));
    expect(readable()).not.toContain(page.root.byClass('hud__clock')[0]!.textContent);
    for (const name of ['room', 'console', 'hud']) expect(away(page.root.byClass(name)[0]!), name).toBe(true);
    expect(readable()).toContain('Mola');
    // Somebody sits there, above the word, and says nothing
    const [sits, word] = page.root.byClass('break__body')[0]!.children as FakeElement[];
    expect([sits!.classes, sits!.textContent, sits!.getAttribute('aria-hidden')]).toEqual([['break__scene'], '', 'true']);
    expect(word!.textContent).toBe('Mola');
    // Nor while it counts
    page.press('Devam et');
    frames.run(COUNT - 0.1);
    expect(readable().trim()).toBe('1');
    frames.run(0.2);
    expect(readable()).toContain(text.slice(0, 5));
    expect(away(page.root.byClass('room')[0]!)).toBe(false);
  });

  it('does not help with looking: what there is to see comes no sooner for it', () => {
    const text = walkToAlarm();
    const words = (): string => page.root.byClass('alarm__words')[0]!.textContent;
    expect(words()).toContain(world.selected!.speech!.say);
    expect(words()).toContain('Bakıyorsun…');
    expect(page.root.textContent).not.toContain(text);
    page.key('Escape');
    frames.run(60);
    page.key('Escape');
    frames.run(COUNT + 0.1);
    expect(cover()).toBeUndefined();
    expect(page.root.textContent).not.toContain(text);
    frames.run(CONFIG.bluff.lookSeconds);
    expect(words()).toContain(text);
    expect(readable()).not.toContain('Bakıyorsun…');
  });

  it('counts down before the cover lifts, and nothing pressed meanwhile reaches the night', () => {
    reachAlarm();
    const act = vi.spyOn(world, 'act');
    const steer = vi.spyOn(world, 'steer');
    page.key('p');
    steer.mockClear();
    page.press('Devam et');
    for (let i = 0; i < COUNT * 2; i++) {
      for (const key of ['1', '2', '3', '4', 'Escape', 'p', 'Enter']) page.key(key);
      page.key('w', 'KeyW');
      expect(cover()).toBeDefined();
      frames.run(0.49);
    }
    frames.run(0.1);
    expect(cover()).toBeUndefined();
    // Meant for the count, a moment too late
    page.key('1');
    expect(act).not.toHaveBeenCalled();
    expect(steer).not.toHaveBeenCalled();
    expect(sounds.filter((s) => ['pause', 'tick', 'resume'].includes(s))).toEqual(['pause', ...Array<string>(COUNT).fill('tick'), 'resume']);
    frames.run(0.4);
    page.key('1');
    expect(act).toHaveBeenCalledOnce();
  });

  it('lets go of the walking keys', () => {
    page.key('w', 'KeyW');
    frames.run(0.2);
    expect(world.moving).toBe(true);
    page.key('p');
    page.key('p');
    frames.run(COUNT + 0.5);
    expect(world.moving).toBe(false);
  });

  it('comes twice a night; the third time a menu opens that stops nothing', () => {
    page.key('p');
    expect(cover()!.textContent).toContain('Bu gece 1 mola hakkın kaldı.');
    page.key('p');
    frames.run(COUNT + 0.1);
    page.key('p');
    expect(cover()!.textContent).toContain('başka mola hakkın kalmadı');
    page.key('p');
    frames.run(COUNT + 0.1);
    page.key('p');
    expect(cover()).toBeUndefined();
    expect(menu()!.textContent).toContain('Mola hakkın bitti; gece işliyor.');
    // Over the scene: the lamps and the keys are needed, the clock is running
    expect(menu()!.parent!.classes).toContain('room');
    const { elapsed } = world.game;
    frames.run(2);
    expect(world.game.elapsed).toBeCloseTo(elapsed + 2, 1);
    // The night can still be played beside it
    page.key('d', 'KeyD');
    frames.run(0.1);
    expect(world.moving).toBe(true);
    page.press('Kapat');
    expect(menu()).toBeUndefined();
  });

  it('leaves the focus on the play screen, not on the button that would spend the next break', () => {
    const button = page.root.byClass('hud__pause')[0]!;
    button.focus();
    button.click();
    page.press('Devam et');
    // Nor on the number: a screen reader would say it twice
    expect(page.activeElement).toBe(cover());
    frames.run(COUNT + 0.1);
    expect(page.activeElement).toBe(page.root.byClass('play')[0]);
    expect(page.activeElement!.getAttribute('tabindex')).toBe('-1');
  });

  it('has the sound switch, in step with the button of the night', () => {
    page.key('p');
    page.press('Toplantı');
    expect(on.onSoundMode).toHaveBeenLastCalledWith('meeting');
    page.key('m', 'KeyM');
    expect(on.onSoundMode).toHaveBeenLastCalledWith('off');
    const chosen = () => cover()!.byClass('seg__opt').filter((b) => b.attrs.get('aria-pressed') === 'true').map((b) => b.textContent);
    // The page leaves the click to them: they answer in the volume just chosen
    expect(cover()!.byClass('seg__opt').every((b) => b.attrs.has('data-own-sound'))).toBe(true);
    expect(chosen()).toEqual(['Kapalı']);
    page.key('m', 'KeyM');
    expect(chosen()).toEqual(['Açık']);
  });
});

describe('a page out of sight', () => {
  it('uses up a break and waits under the cover', () => {
    frames.run(1);
    const { elapsed } = world.game;
    hideFor(300);
    expect(cover()!.textContent).toContain('Bu gece 1 mola hakkın kaldı.');
    frames.run(5);
    expect(world.game.elapsed).toBe(elapsed);
    // Hidden once more under the same cover: the same break
    hideFor(300);
    expect(cover()!.textContent).toContain('Bu gece 1 mola hakkın kaldı.');
  });

  it('stops the count without using another break', () => {
    page.key('p');
    page.key('p');
    frames.run(1);
    hideFor(20);
    frames.run(10);
    expect(cover()!.textContent).toContain('Devam et');
    expect(cover()!.textContent).toContain('Bu gece 1 mola hakkın kaldı.');
    expect(world.game.elapsed).toBe(0);
  });

  it('does not take a break when only the window loses the focus', () => {
    window.dispatchEvent?.(new Event('blur'));
    frames.run(1);
    expect(cover()).toBeUndefined();
  });

  it('goes on by the wall clock when no break is left, and says what was missed, once and quietly', () => {
    takeBreaks();
    const { elapsed } = world.game;
    sounds = [];
    hideFor(30);
    expect(cover()).toBeUndefined();
    expect(world.game.elapsed).toBeCloseTo(elapsed + 30, 1);
    const missed = totalOf(summarizeNight(world).tally.missed);
    expect(missed).toBeGreaterThan(0);
    expect(log()).toBe(`Yokken ${missed} alarm cevapsız kaldı.`);
    expect(sounds).toEqual([]);
    // Charged at once, so closing the page now is no way around it
    expect(on.onMeter).toHaveBeenLastCalledWith(world.game.meter);
    frames.run(1);
    expect(world.game.elapsed).toBeCloseTo(elapsed + 31, 1);
  });

  it('has gone on looking as well: the watchkeeper stood there all the time', () => {
    takeBreaks();
    const text = walkToAlarm();
    expect(page.root.textContent).not.toContain(text);
    hideFor(CONFIG.bluff.lookSeconds + 0.1);
    frames.run(0.05);
    expect(page.root.byClass('alarm__text')[0]!.textContent).toBe(text);
  });

  it('says so when nothing was missed, and a clock that was set back changes nothing', () => {
    takeBreaks();
    const { elapsed } = world.game;
    hideFor(-50);
    expect(world.game.elapsed).toBe(elapsed);
    expect(log()).toContain('cevapsız alarm yok');
  });

  it('can end the night, once, and not run past it', () => {
    takeBreaks();
    hideFor(24 * 3600);
    expect(world.game.status).not.toBe('playing');
    expect(world.game.elapsed).toBeLessThanOrEqual(world.game.nightSeconds + 0.01);
    expect(on.onDecided).toHaveBeenCalledOnce();
    expect(sounds.at(-1)).toMatch(/win|lose/);
    frames.run(2);
    expect(on.onEnd).toHaveBeenCalledOnce();
  });
});

describe('a page that stands still without a word', () => {
  const { awaySeconds } = CONFIG.pause;
  /** Neither frames nor events, only the clock on the wall: a sleeping machine, a print dialog. */
  const freeze = (seconds: number): void => {
    wall += seconds * 1000;
    frames.run(0.02);
  };

  it('uses up a break and waits under the cover, and the gap costs nothing', () => {
    frames.run(1);
    page.key('w', 'KeyW');
    const { elapsed } = world.game;
    freeze(awaySeconds + 0.1);
    expect(cover()!.textContent).toContain('Ekrandan ayrıldın');
    expect(cover()!.textContent).toContain('Bu gece 1 mola hakkın kaldı.');
    frames.run(5);
    expect(world.game.elapsed).toBe(elapsed);
    // However long the break is, it is not a gap itself
    wall += 600_000;
    page.press('Devam et');
    frames.run(COUNT + 0.5);
    expect(cover()).toBeUndefined();
    expect(world.moving).toBe(false);
  });

  it('is not taken for one by a slow frame, nor twice after the page was hidden', () => {
    freeze(awaySeconds);
    expect(cover()).toBeUndefined();
    hideFor(300);
    expect(cover()!.textContent).toContain('Bu gece 1 mola hakkın kaldı.');
    page.press('Devam et');
    frames.run(COUNT + 0.5);
    expect(cover()).toBeUndefined();
    takeBreaks(1);
    const { elapsed } = world.game;
    hideFor(10);
    expect(world.game.elapsed).toBeCloseTo(elapsed + 10, 1);
    frames.run(1);
    expect(world.game.elapsed).toBeCloseTo(elapsed + 11, 1);
  });

  it('goes on by the wall clock when no break is left', () => {
    takeBreaks();
    const { elapsed } = world.game;
    freeze(30);
    expect(cover()).toBeUndefined();
    expect(world.game.elapsed).toBeCloseTo(elapsed + 30, 1);
    expect(log()).toMatch(/^Yokken /);
    frames.run(1);
    expect(world.game.elapsed).toBeCloseTo(elapsed + 31, 1);
  });

  it('counts the whole gap when the browser says only on waking that the page was hidden', () => {
    takeBreaks();
    const { elapsed } = world.game;
    wall += 20_000;
    hideFor(10);
    expect(world.game.elapsed).toBeCloseTo(elapsed + 30, 1);
  });

  it('answers no alarm before that has been settled', () => {
    reachAlarm();
    frames.run(0.4);
    const act = vi.spyOn(world, 'act');
    wall += 60_000;
    page.key('1');
    expect(act).not.toHaveBeenCalled();
    expect(cover()).toBeDefined();
  });

  it('can end the night', () => {
    takeBreaks();
    freeze(24 * 3600);
    expect(on.onDecided).toHaveBeenCalledOnce();
    freeze(60);
    frames.run(2);
    expect(on.onEnd).toHaveBeenCalledOnce();
  });
});

describe('coming back with no break left', () => {
  it('neither pins the notes of the first night nor plays the events again, and keeps the notes', () => {
    stop();
    const note = { restart: 'not', rollback: 'not', scale: 'not', ignore: 'not' };
    mount(planStoryNight(1), LIGHTHOUSE, { notes: { byAction: note } });
    takeBreaks();
    scene.reacted.length = scene.pinned.length = 0;
    hideFor(40);
    expect(totalOf(summarizeNight(world).tally.missed)).toBeGreaterThan(1);
    expect(scene).toMatchObject({ reacted: [], pinned: [] });
    expect(log()).toMatch(/^Yokken \d+ alarm cevapsız kaldı\.$/);
    // The next alarm that somebody sees come in still has its note
    while (!scene.reacted.includes('spawn')) frames.run(0.1);
    expect(scene.pinned).toEqual(['not']);
  });

  it('still opens the keys whose hour has come', () => {
    takeBreaks();
    const locked = () => page.root.byClass('action').filter((k) => k.classes.includes('is-locked')).length;
    const before = locked();
    expect(before).toBeGreaterThan(0);
    hideFor(world.game.config.secondsPerHour * 3);
    expect(locked()).toBeLessThan(before);
  });
});

describe('quitting', () => {
  it('asks first, and can be taken back', () => {
    page.key('p');
    page.press('Nöbeti bırak');
    expect(dialog()!.textContent).toContain('Nöbeti bırakıyor musun?');
    expect(dialog()!.textContent).toContain(`gösterge ${world.game.meter}`);
    // Escape belongs to the question now, not to the break
    page.key('Escape');
    expect(cover()!.textContent).toContain('Devam et');
    dialog()!.close();
    expect(dialog()).toBeUndefined();
    page.press('Nöbeti bırak');
    answer('Nöbete dön');
    frames.run(COUNT + 0.1);
    expect(cover()).toBeUndefined();
    expect(on.onQuit).not.toHaveBeenCalled();
  });

  it('stops the night for good', () => {
    page.key('p');
    page.press('Nöbeti bırak');
    answer('Bırak');
    expect(on.onQuit).toHaveBeenCalledOnce();
    const { elapsed } = world.game;
    frames.run(5);
    hideFor(50);
    expect(world.game.elapsed).toBe(elapsed);
    expect(on.onDecided).not.toHaveBeenCalled();
  });

  it('keeps the price right while the night runs on under the question, and goes when the night ends', () => {
    takeBreaks();
    page.key('p');
    page.press('Nöbeti bırak');
    const start = world.game.meter;
    while (world.game.meter === start) frames.run(1);
    expect(dialog()!.textContent).toContain(`gösterge ${world.game.meter}`);
    while (world.game.status === 'playing') frames.run(1);
    expect(dialog()).toBeUndefined();
    expect(menu()).toBeUndefined();
    page.root.byClass('hud__pause')[0]!.click();
    page.key('p');
    expect(cover() ?? menu()).toBeUndefined();
    frames.run(2);
    expect(on.onEnd).toHaveBeenCalledOnce();
    expect(warnings).toBeGreaterThan(1);
  });
});

describe('what the night says', () => {
  const stamp = () => page.root.byClass('device__stamp')[0]!.textContent;
  const label = () => page.root.byClass('action__label')[3]!.textContent;
  /** Lets a night run to its call, answering nothing, and goes to stand in front of it. */
  function reachCall(night: NightPlan): void {
    stop();
    // Nobody answers on the way there, so the light must not go out
    mount({ ...night, config: { ...night.config, meter: { ...night.config.meter, floor: -1e9 } } }, LIGHTHOUSE);
    while (!world.game.incidents.some((i) => i.call)) frames.run(0.1);
    world.walkToStation(world.game.incidents.find((i) => i.call)!.station);
    while (!world.selected?.call) frames.run(0.1);
    frames.run(0.5);
  }

  it('that a call was listened to, not that it was a gull', () => {
    for (const n of [1, 8]) {
      reachCall(planStoryNight(n));
      expect(label()).toBe('Dinle');
      page.key('4');
      expect(log()).toMatch(/^Dinledin, \+\d+$/);
      expect(stamp()).toMatch(/^DİNLEDİN \+\d+$/);
      frames.run(0.8);
      expect(label()).toBe('Martıdır');
    }
  });

  it('nothing at all when somebody who only wanted to be heard got an answer', () => {
    reachCall(planStoryNight(1));
    const before = log();
    sounds = [];
    page.key('1');
    expect(world.game.results.at(-1)).toMatchObject({ outcome: 'needless', incident: { call: { free: true } } });
    expect(log()).toBe(before);
    expect(stamp()).toBe('');
    expect(sounds).not.toContain('wrong');
  });

  it('that listening was the answer, for a call that is no gift', () => {
    const night = planStoryNight(1);
    reachCall({ ...night, script: { ...night.script, calls: night.script.calls.map((c) => ({ ...c, call: { ...c.call, free: false } })) } });
    page.key('1');
    expect(log()).toMatch(/^Doğrusu Dinle\. Boşuna müdahale/);
    expect(stamp()).toBe('DOĞRUSU DİNLE');
  });

  /** A night of the third difficulty in front of the first station that bluffs, or that does not. */
  function reachStation(bluffs: boolean, looks: number = CONFIG.bluff.lookSeconds): Speech & { answer: Action } {
    stop();
    const night = planNight(OFFICE, { seed: 7, night: 3, tier: 3, bluff: bluffs ? 1 : 0 });
    mount({ ...night, config: { ...night.config, meter: { ...night.config.meter, floor: -1e9 } }, script: { ...night.script, chain: null } });
    while (!world.selected || world.selected.speech?.bluff !== bluffs) {
      const next = world.game.incidents.find((i) => i.speech?.bluff === bluffs);
      if (next) world.walkToStation(next.station);
      frames.run(0.1);
    }
    // Past the guard against a key meant for something else
    frames.run(Math.max(0.35, looks));
    return { ...world.selected.speech!, answer: world.selected.answer };
  }
  const press = (action: Action) => {
    page.key(String(ACTIONS.indexOf(action) + 1));
    frames.run(0.02);
  };
  const reply = () => page.root.byClass('device__reply')[0]!.textContent;

  it('who has fooled whom, and what the station has to say to it', () => {
    let said = reachStation(true);
    expect(page.root.byClass('alarm__say')[0]!.textContent).toBe(`«${said.say}»`);
    press(said.answer);
    expect(stamp()).toMatch(/^BLÖFÜ GÖRDÜN \+\d+$/);
    expect(log()).toMatch(/^Blöfü gördün: .+, \+\d+$/);
    vi.advanceTimersByTime(700);
    expect(reply()).toMatch(new RegExp(`: «${said.after.replace(/[.?]/g, '\\$&')}»$`));

    said = reachStation(true);
    press(said.sounds!);
    expect(stamp()).toBe('LAFA KANDIN');
    expect(log()).toMatch(/^Doğrusu .+\. Lafa kandın, −0\.0(50|35)$/);
    vi.advanceTimersByTime(700);
    expect(reply()).toContain(`«${said.wrong}»`);

    said = reachStation(true);
    press(ACTIONS.find((a) => a !== said.answer && a !== said.sounds)!);
    expect(stamp()).toMatch(/^DOĞRUSU ./);
  });

  it('the plain verdict where nobody bluffed', () => {
    const said = reachStation(false);
    press(said.answer);
    expect(stamp()).toMatch(/^TUTTU \+\d+$/);
    expect(log()).toMatch(/^Tuttu: /);
    reachStation(false);
    press(ACTIONS.find((a) => a !== world.selected!.answer)!);
    expect(stamp()).toMatch(/^DOĞRUSU ./);
  });

  it('who did not wait for the fact, bluff or no bluff, and only when they were right', () => {
    for (const bluffs of [true, false]) {
      const said = reachStation(bluffs, 0);
      expect(page.root.byClass('alarm__looking')[0]!.isHidden).toBe(false);
      press(said.answer);
      expect(stamp()).toMatch(/^GÖZÜ KAPALI \+\d+$/);
      expect(stamp()).toContain(`+${world.game.results.at(-1)!.points}`);
      expect(log()).toMatch(/^Gözü kapalı: .+, \+\d+$/);
    }
    const said = reachStation(true, 0);
    press(said.sounds!);
    expect(stamp()).toBe('LAFA KANDIN');
  });

  /** Runs on frame by frame, and tells whether there was one with somebody still looking. */
  function everLooking(until: () => boolean): boolean {
    let seen = false;
    for (let i = 0; i < 20_000 && !until(); i++) {
      frames.run(1 / 60);
      seen ||= !page.root.byClass('alarm__looking')[0]!.isHidden;
    }
    expect(until()).toBe(true);
    return seen;
  }

  it('nothing of looking in front of a call or a chain, not for a frame', () => {
    const only = (night: NightPlan, keep: Partial<NightPlan['script']>): NightPlan =>
      ({ ...night, config: { ...night.config, meter: { ...night.config.meter, floor: -1e9 } }, script: { entries: [], chain: null, calls: [], ...keep } });
    const story = planStoryNight(1);
    const chained = planNight(OFFICE, { seed: 7, night: 4, tier: 4 });
    const island = planNight(LIGHTHOUSE, { seed: 7, night: 4, tier: 4 });
    for (const [night, setting] of [[only(story, { calls: story.script.calls }), LIGHTHOUSE], [only(chained, { chain: chained.script.chain }), OFFICE], [only(island, { chain: island.script.chain }), LIGHTHOUSE]] as const) {
      stop();
      mount(night, setting);
      expect(everLooking(() => world.game.incidents.length > 0)).toBe(false);
      for (const { id, station } of [...world.game.incidents]) {
        world.walkToStation(station);
        expect(everLooking(() => world.selected?.id === id)).toBe(false);
        frames.run(1 / 60);
        expect(page.root.byClass('alarm__text')[0]!.textContent).toBe(world.selected!.alarm.text);
        let frame = 0;
        expect(everLooking(() => frame++ > 60)).toBe(false);
      }
    }
  });

  it('the station that nobody came to, after the news of it', () => {
    stop();
    mount({ ...plan(), config: { ...plan().config, meter: { ...plan().config.meter, floor: -1e9 } } });
    while (!world.game.results.length) frames.run(0.05);
    expect(log()).toMatch(/Cevapsız kaldı/);
    expect(reply()).toBe('');
    vi.advanceTimersByTime(1200);
    expect(reply()).toContain(`«${world.game.results[0]!.incident.speech!.late}»`);
  });

  it('that stations bluff from now on, once', () => {
    const headings = (over: Partial<PlayOptions>) => {
      stop();
      scene.announced.length = 0;
      mount({ ...plan(), tier: 3 }, OFFICE, over);
      return scene.announced;
    };
    expect(headings({ newBluffs: true })).toEqual([expect.objectContaining({
      heading: 'LAFA GÜVENME', line: 'İstasyonlar lafı dolandırmaya başladı. Tırnak içine güvenme.', untilAlarm: true,
    })]);
    expect(headings({})).toEqual([]);
    // Behind another one it would never come up: the first alarm sends it away
    stop();
    scene.announced.length = 0;
    mount(planNight(OFFICE, { seed: 7, night: 8, tier: 8, conditions: ['dark'] }), OFFICE, { newBluffs: true });
    expect(scene.announced.map((b) => b.heading)).toEqual(['LAFA GÜVENME']);
  });

  it("in İlyas's hand what to think of a station, the first time its words are worth nothing", () => {
    stop();
    const night = planStoryNight(5);
    mount({ ...night, config: { ...night.config, meter: { ...night.config.meter, floor: -1e9 } } }, LIGHTHOUSE, { notes: { byStation: { pompa: 'POMPA', duduk: 'DÜDÜK', telsiz: 'TELSİZ' } } });
    const due: string[] = [];
    const seen = new Set<number>();
    while (world.game.status === 'playing') {
      frames.run(0.05);
      for (const { id, station, speech } of world.game.incidents) {
        if (seen.has(id)) continue;
        seen.add(id);
        const name = { pompa: 'POMPA', duduk: 'DÜDÜK', telsiz: 'TELSİZ' }[station];
        if (name && speech && (speech.bluff || speech.sounds === null) && !due.includes(name)) due.push(name);
      }
    }
    expect(due.length).toBeGreaterThan(1);
    expect(scene.pinned).toEqual(due);
  });

  it('in one short sentence that a key is locked', () => {
    page.key('2');
    expect(log()).toBe('Düne dön tuşu daha açılmadı.');
  });

  it('which key an hour brings, and which keys', () => {
    const news = (): string[] => {
      const said: string[] = [];
      while (world.game.hour < 5) {
        frames.run(0.5);
        if (/yeni/.test(log()) && said.at(-1) !== log()) said.push(log());
      }
      return said;
    };
    const night = plan();
    const hours = (unlocks: readonly (readonly ('scale' | 'rollback')[])[]) => ({
      ...night, config: { ...night.config, meter: { ...night.config.meter, floor: -1e9 }, hours: night.config.hours.map((h, i) => ({ ...h, unlocks: unlocks[i] ?? (i === 0 ? h.unlocks : []) })) },
    });
    stop();
    mount(hours([, [], [], ['scale']] as never));
    expect(news()).toEqual(['03:00 yeni tuş: Kasa aç']);
    stop();
    mount(hours([, ['rollback', 'scale']] as never));
    expect(news()[0]).toMatch(/^01:00 yeni tuşlar: Düne dön, Kasa aç/);
  });

  it('what to do on the first night only until there is something to do', () => {
    expect(scene.announced).toEqual([expect.objectContaining({ heading: 'ALARM ÇALAN YERE KOŞ', untilAlarm: true, seconds: 2.2 })]);
  });

  it('two surprises in less time each than one', () => {
    const seconds = (conditions: NightPlan['conditions']) => {
      stop();
      scene.announced.length = 0;
      mount({ ...plan(), tier: 3, conditions }, LIGHTHOUSE);
      return scene.announced.map((b) => b.seconds);
    };
    expect(seconds(['dark', 'storm'])).toEqual([2.4, 2.4]);
    expect(seconds(['storm'])).toEqual([3.6]);
  });
});

describe('somebody who has never been in this place', () => {
  const first = (setting: Setting = OFFICE): void => {
    stop();
    mount(setting === OFFICE ? plan() : planStoryNight(1), setting, { firstHere: true });
    while (world.game.incidents.length === 0) frames.run(0.02);
    frames.run(0.02);
  };

  it('is told how to walk while the first alarm waits, with an arrow over it, until the first step', () => {
    for (const setting of [OFFICE, LIGHTHOUSE]) {
      scene.pointed.length = 0;
      first(setting);
      expect(log()).toBe('Çalan istasyona tıkla. Klavyeyle de yürürsün: WASD ya da ok tuşları.');
      expect(scene.pointed).toEqual([world.game.incidents[0]!.station]);
      // Any key at all gets an answer, and then the words come back
      page.key('1');
      expect(log()).toBe('Önce alarm veren bir istasyona git.');
      frames.run(3);
      expect(log()).toBe(WALKING.mouse);
      world.walkToStation(world.game.incidents[0]!.station);
      frames.run(0.1);
      expect(log()).toBe('İlk alarm geldi. İstasyona koş!');
      expect(scene.pointed.at(-1)).toBeNull();
      frames.run(4);
      expect(log()).not.toBe(WALKING.mouse);
    }
  });

  it('can really walk with every key that is named', () => {
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) {
      first();
      expect(world.walked).toBe(0);
      page.key('', code);
      frames.run(0.2);
      expect(world.walked, code).toBeGreaterThan(0);
      expect(scene.pointed.at(-1)).toBeNull();
    }
  });

  it('is told in the words of a finger on a touch screen', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(hover: none)', addEventListener: () => {} }));
    first();
    expect(log()).toBe('Çalan istasyona dokun.');
  });

  it('is not told again once the alarm is gone, nor when they walk already, nor on any later night', () => {
    first();
    frames.run(world.game.incidents[0]!.remaining + 0.1);
    expect(scene.pointed.at(-1)).toBeNull();
    frames.run(3);
    expect(log()).not.toBe(WALKING.mouse);
    scene.pointed.length = 0;
    stop();
    mount(plan(), OFFICE, { firstHere: true });
    page.key('', 'KeyD');
    while (world.game.incidents.length === 0) frames.run(0.02);
    expect(log()).toBe('İlk alarm geldi. İstasyona koş!');
    stop();
    mount();
    while (world.game.incidents.length === 0) frames.run(0.02);
    expect(log()).toBe('İlk alarm geldi. İstasyona koş!');
    expect(scene.pointed).toEqual([]);
  });
});

it('every key says when to use it on the first two nights, on however small a screen', () => {
  const hints = (night: number): boolean => {
    stop();
    mount({ ...plan(), night });
    return page.root.byClass('device')[0]!.classes.includes('has-hints');
  };
  expect([1, 2, 3, 9].map(hints)).toEqual([true, true, false, false]);
});

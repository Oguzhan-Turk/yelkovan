import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_PROFILE } from '../meta/profile';
import { LIT_PANE } from './home-art';
import { OPENING, isDarkFor, openingMood, showOpening, untilRunning } from './intro';
import { panorama, type Composition } from './panorama';
import { fakePage, type FakePage } from './testing-dom';

const asElement = (root: unknown): HTMLElement => root as HTMLElement;

let page: FakePage;
beforeEach(() => {
  vi.useFakeTimers();
  page = fakePage();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function start({ calm = false, state = 'running' as AudioContextState | null } = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: calm }));
  const audio = { state };
  const log: string[] = [];
  const stop = showOpening(asElement(page.root), {
    sound: { play: (name) => void log.push(name) },
    audioState: () => audio.state,
    onDone: (glide, isAtWindow) => void log.push(`home ${glide}${isAtWindow ? ' at the window' : ''}`),
  });
  return { log, stop, audio };
}

describe('the opening', () => {
  it('waits in the dark, then plays the switch, the tune and the menu in that order', async () => {
    const { log } = start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(log).toEqual([]);
    page.key('x');
    page.release('x');
    await vi.advanceTimersByTimeAsync(10);
    expect(log).toEqual(['lightOn']);
    await vi.advanceTimersByTimeAsync(5000);
    expect(log).toEqual(['lightOn', 'intro', `home ${OPENING.glide}`]);
    expect(OPENING.leave + OPENING.glide).toBeLessThanOrEqual(2500);
  });

  it('keeps the switch for the moment the audio device has woken up', async () => {
    const { log, audio } = start({ state: null });
    page.key('Enter');
    audio.state = 'suspended';
    await vi.advanceTimersByTimeAsync(100);
    expect(log).toEqual([]);
    audio.state = 'running';
    await vi.advanceTimersByTimeAsync(20);
    expect(log).toEqual(['lightOn']);
  });

  it('goes on in silence when there is no sound at all', async () => {
    const { log } = start({ state: null });
    page.key('Enter');
    await vi.advanceTimersByTimeAsync(5000);
    expect(log).toEqual([`home ${OPENING.glide}`]);
  });

  it('a second press on the lit window is told apart: it is meant for the window', () => {
    const c = { house: { x: 500, y: 600, u: 5 } };
    vi.spyOn(panorama(), 'composition', 'get').mockReturnValue(c as Composition);
    for (const [x, y, said] of [[500 + LIT_PANE.x * 5, 600 + (LIT_PANE.y + 4) * 5, 'home 0 at the window'], [40, 40, 'home 0']] as const) {
      page.root.replaceChildren();
      const { log } = start();
      const press = (clientX: number, clientY: number) => window.dispatchEvent(Object.assign(new Event('click'), { detail: 1, clientX, clientY }));
      press(10, 10);
      press(x, y);
      expect(log.at(-1)).toBe(said);
    }
    vi.restoreAllMocks();
  });

  it('a second press skips the rest, a held key does not', async () => {
    const { log } = start();
    page.key(' ');
    page.release(' ');
    await vi.advanceTimersByTimeAsync(200);
    page.key('x');
    await vi.advanceTimersByTimeAsync(5000);
    expect(log).toEqual(['lightOn', 'home 0']);
  });

  it('leaves the keys of the browser alone', async () => {
    const { log } = start();
    for (const key of ['Tab', 'Shift', 'Meta', 'F5', 'F11', 'F12', 'PrintScreen', 'MediaPlayPause', 'Dead', 'Home']) expect(page.key(key), key).toBe(false);
    for (const held of ['ctrlKey', 'metaKey', 'altKey'] as const) {
      const e = Object.assign(new Event('keydown', { cancelable: true }), { key: 'r', [held]: true });
      page.send(e);
      expect(e.defaultPrevented, held).toBe(false);
    }
    await vi.advanceTimersByTimeAsync(100);
    expect(log).toEqual([]);
  });

  it.each(['a', 'ş', '1', ' ', 'Enter', 'Escape', 'ArrowLeft'])('takes "%s" for a press', (key) => {
    start();
    expect(page.key(key)).toBe(true);
    expect(page.root.byClass('opening')[0]!.classes).toContain('is-lit');
  });

  it('plays only the tune when the audio device wakes up late, and nothing once the opening is over', async () => {
    const late = start({ state: 'suspended' });
    page.key(' ');
    await vi.advanceTimersByTimeAsync(900);
    late.audio.state = 'running';
    await vi.advanceTimersByTimeAsync(5000);
    expect(late.log).toEqual(['intro', `home ${OPENING.glide}`]);
    const never = start({ state: 'suspended' });
    page.key(' ');
    await vi.advanceTimersByTimeAsync(OPENING.leave + 20);
    never.audio.state = 'running';
    await vi.advanceTimersByTimeAsync(5000);
    expect(never.log).toEqual([`home ${OPENING.glide}`]);
  });

  it('without motion only the light goes on before the menu', async () => {
    const { log } = start({ calm: true });
    page.key('Enter');
    await vi.advanceTimersByTimeAsync(5000);
    expect(log).toEqual(['lightOn', 'intro', `home ${OPENING.fade}`]);
  });

  it('stops for good when another screen takes over', async () => {
    const { log, stop } = start();
    page.key('Enter');
    stop();
    await vi.advanceTimersByTimeAsync(5000);
    page.key('Enter');
    expect(log).toEqual([]);
  });
});

it('the light comes on at once and settles, the stars later', () => {
  expect(openingMood(null)).toMatchObject({ lit: 0, stars: 0 });
  expect(openingMood(0).lit).toBeGreaterThan(0.5);
  expect(openingMood(0).stars).toBe(0);
  expect(openingMood(OPENING.leave)).toEqual({ lit: 1, stars: 1, dark: 0 });
});

it('gives up on a device that never wakes', async () => {
  let over = false;
  const done = untilRunning(() => 'suspended', () => over);
  await vi.advanceTimersByTimeAsync(200);
  over = true;
  await vi.advanceTimersByTimeAsync(20);
  expect(await done).toBe(false);
});

it('only the very first visit begins in the dark', () => {
  expect(isDarkFor(NEW_PROFILE)).toBe(true);
  // The lights have come on, and nothing was played: they were here
  expect(isDarkFor({ ...NEW_PROFILE, placesLit: true })).toBe(false);
  // Somebody who has played already, and never seen the town: they came by a link
  expect(isDarkFor({ ...NEW_PROFILE, daily: { day: 1, streak: 1, score: 5 } })).toBe(false);
});

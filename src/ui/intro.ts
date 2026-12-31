import { isNewcomer, type Profile } from '../meta/profile';
import { h } from './dom';
import { wordmark } from './identity';
import { isLitWindow } from './home-art';
import { panorama, type Mood } from './panorama';
import type { Sound } from './sound';
import './intro.css';

/**
 * The opening. Browsers play no sound before somebody has touched the page, so that touch
 * is made the first move of the game: in the dark, switch the light on.
 */

/**
 * Only somebody who has never been here finds the town dark. The town writes down that its lights
 * have come on (Profile.placesLit); from then on it is lit whenever the page is opened.
 */
export const isDarkFor = (profile: Profile): boolean => isNewcomer(profile) && !profile.placesLit;

/** Milliseconds after the light goes on. */
export const OPENING = {
  dot: 380,
  tune: 640,
  stars: [640, 1300],
  leave: 1500,
  /** How long the way back takes, from the one window to the whole town. */
  glide: 950,
  /** Without motion there is only the light, a moment to see it, and the menu. */
  leaveCalm: 900,
  fade: 400,
} as const;

const between = (at: number, from: number, to: number): number => Math.min(1, Math.max(0, (at - from) / (to - from)));

/** What the light has reached `ms` after it was switched on; null: not yet. */
export function openingMood(ms: number | null, calm = false): Mood {
  if (ms === null) return { lit: 0, stars: 0, dark: 0.52 };
  if (calm) return { lit: 1, stars: 1, dark: 0 };
  // At once a little too bright, then it settles
  const bloom = ms < 260 ? 0.75 + 0.7 * (ms / 260) : 1.45 - 0.45 * between(ms, 260, 800) ** 0.7;
  return { lit: bloom, stars: between(ms, ...OPENING.stars), dark: 0.52 * (1 - between(ms, 0, 520)) };
}

/** Keys that write something, and the few others a game answers to. All the rest belongs to the browser. */
const isPress = ({ key, ctrlKey, metaKey, altKey }: KeyboardEvent): boolean =>
  !ctrlKey && !metaKey && !altKey && ([...key].length === 1 || ['Enter', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key));

/** Later than this the switch would be heard long after the light. */
const SWITCH_LATEST_MS = 700;

/**
 * Resolves once the audio device runs, which is a moment after the first gesture has asked
 * for it: until then every sound would be dropped. Slow machines take a second and more.
 * False when there is nothing left to wait for.
 */
export async function untilRunning(state: () => AudioContextState | null, givenUp: () => boolean): Promise<boolean> {
  while (state() !== 'running') {
    if (givenUp()) return false;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  return true;
}

export interface OpeningActions {
  readonly sound: Pick<Sound, 'play'>;
  /** Whether the audio device is running yet; null as long as there is none. */
  readonly audioState: () => AudioContextState | null;
  /** To the town. `glideMs`: how long the picture may take to draw back from the one window; 0 when the opening was skipped. */
  /** `isAtWindow`: the press that ended it was on the lit window already. */
  readonly onDone: (glideMs: number, isAtWindow: boolean) => void;
}

/** Shows the dark building and waits. Returns what stops it. */
export function showOpening(root: HTMLElement, { sound, audioState, onDone }: OpeningActions): () => void {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const listeners = new AbortController();
  const timers: ReturnType<typeof setTimeout>[] = [];
  const office = h('div', { class: 'opening__view' });
  const name = wordmark();
  name.classList.add('is-dark');
  const button = h('button', { type: 'button', class: 'gbtn gbtn--big opening__switch' }, 'Işığı yak');
  const page = h('main', { class: 'opening' }, h('header', { class: 'opening__name' }, name), office, button);

  let litAt: number | null = null;
  let over = false;
  const later = (ms: number, act: () => void): void => void timers.push(setTimeout(act, ms));

  function stop(): void {
    over = true;
    listeners.abort();
    timers.forEach(clearTimeout);
  }
  function finish(glideMs: number, isAtWindow = false): void {
    if (over) return;
    stop();
    onDone(glideMs, isAtWindow);
  }

  /** The switch, the window, and the tune once the switch has been heard. Only the tune when the device wakes up late. */
  async function play(): Promise<void> {
    const began = performance.now();
    if (!(await untilRunning(audioState, () => over)) || over) return;
    const late = performance.now() - began;
    if (late > SWITCH_LATEST_MS) return sound.play('intro');
    sound.play('lightOn');
    later(Math.max(calm ? 0 : 160, OPENING.tune - late), () => sound.play('intro'));
  }

  const isOnWindow = ({ clientX, clientY }: { readonly clientX: number; readonly clientY: number }): boolean => {
    const c = panorama().composition;
    return c !== null && isLitWindow(c, clientX, clientY);
  };

  function press(at: { readonly clientX: number; readonly clientY: number } | null): void {
    if (litAt !== null) return finish(0, at !== null && isOnWindow(at));
    litAt = performance.now();
    page.classList.add('is-lit');
    void play();
    if (calm) {
      name.classList.remove('is-dark');
      return later(OPENING.leaveCalm, () => finish(OPENING.fade));
    }
    later(OPENING.dot, () => name.classList.remove('is-dark'));
    later(OPENING.leave, () => finish(OPENING.glide));
  }

  // One gesture counts once: holding a key repeats it, and on a button it ends in a click.
  let keyDown = false;
  const { signal } = listeners;
  window.addEventListener('keydown', (e) => {
    if (e.repeat || !isPress(e)) return;
    keyDown = true;
    e.preventDefault();
    press(null);
  }, { signal });
  window.addEventListener('keyup', () => setTimeout(() => (keyDown = false), 0), { signal });
  window.addEventListener('click', (e) => {
    if (e.detail === 0 && keyDown) return;
    press(e);
  }, { signal });

  root.replaceChildren(page);
  panorama().show(page, { office, light: null });
  panorama().setMood((at) => openingMood(litAt === null ? null : at - litAt, calm));
  return stop;
}

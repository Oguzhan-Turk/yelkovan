import type { Profile, SoundMode, SoundPlace } from '../meta/profile';
import { h } from './dom';
import type { Sound } from './sound';

/**
 * One switch for everything one hears, with three states: on; meeting, in which only the signals are left
 *; and off. It is remembered for home and for the team's places apart.
 */
export type { SoundMode, SoundPlace };

/**
 * Applied after the limiter. The sound pass evened the sounds out at the level of the loudest;
 * 0.7 (-3 dB) brings "full" back to where the usual sounds were before it. "low" is 9 dB under
 * that: whoever chose it before there was a meeting mode keeps it until they press the switch.
 */
export const VOLUME_LEVEL: Readonly<Record<Profile['volume'], number>> = { low: 0.25, full: 0.7 };

/** Every press makes it quieter, and after silence it all comes back. */
const NEXT: Readonly<Record<SoundMode, SoundMode>> = { on: 'meeting', meeting: 'off', off: 'on' };
export const nextSound = (mode: SoundMode): SoundMode => NEXT[mode];

export const SOUND_WORDS: Readonly<Record<SoundMode, string>> = { on: 'Açık', meeting: 'Toplantı', off: 'Kapalı' };

type SoundPrefs = Pick<Profile, 'sound' | 'volume'>;

export const withSoundMode = <P extends SoundPrefs>(profile: P, place: SoundPlace, mode: SoundMode): P =>
  ({ ...profile, volume: 'full', sound: { ...profile.sound, [place]: mode } });

export function applySound(sound: Pick<Sound, 'setMode' | 'setVolume'>, { sound: modes, volume }: SoundPrefs, place: SoundPlace): void {
  sound.setVolume(VOLUME_LEVEL[volume]);
  sound.setMode(modes[place]);
}

/** A loudspeaker, and what comes out of it: waves; a speech bubble; nothing. */
export const SOUND_ICON: Readonly<Record<SoundMode, readonly string[]>> = {
  on: ['M4 9v6h4l5 4V5L8 9z', 'M17 9a4 4 0 0 1 0 6', 'M19.5 6.5a8 8 0 0 1 0 11'],
  meeting: ['M2 11v4.6h3l4 3.2V7.8L5 11z', 'M13.5 3.5h7A1.5 1.5 0 0 1 22 5v5.5a1.5 1.5 0 0 1-1.5 1.5H17l-2.8 2.7V12h-.7A1.5 1.5 0 0 1 12 10.5V5a1.5 1.5 0 0 1 1.5-1.5z'],
  off: ['M4 9v6h4l5 4V5L8 9z', 'm17 9 5 6', 'm22 9-5 6'],
};
export function soundIcon(mode: SoundMode): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of SOUND_ICON[mode]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** How long the button says in a word what it has been switched to. */
const TOLD_MS = 1400;

export interface SoundButton {
  readonly el: HTMLButtonElement;
  /** Pressed, by whatever means. */
  turn(): void;
  /** Chosen somewhere else. */
  show(mode: SoundMode): void;
}

/** The switch itself. `onTurn` stores the choice and applies it. */
export function createSoundButton(className: string, mode: SoundMode, onTurn: (mode: SoundMode) => void): SoundButton {
  const el = h('button', { type: 'button', class: `${className} sound-key`, 'data-own-sound': '' });
  let shown = mode;
  let telling = 0;
  const show = (next: SoundMode): void => {
    shown = next;
    el.title = `Ses: ${SOUND_WORDS[next]}`;
    el.dataset.says = SOUND_WORDS[next];
    el.replaceChildren(soundIcon(next), h('span', { class: 'visually-hidden' }, el.title));
  };
  const turn = (): void => {
    show(nextSound(shown));
    el.classList.add('is-telling');
    clearTimeout(telling);
    telling = Number(setTimeout(() => el.classList.remove('is-telling'), TOLD_MS));
    onTurn(shown);
  };
  el.addEventListener('click', (e) => {
    // Pressed by hand it does not keep the focus, or the next step would put a ring around it.
    if (e.detail !== 0) el.blur();
    turn();
  });
  show(mode);
  return { el, turn, show };
}

/** The same three side by side, where there is room for words. The caller stores the choice and applies it. */
export function soundSwitch(current: SoundMode, onChoose: (mode: SoundMode) => void): HTMLElement {
  const buttons = (['off', 'meeting', 'on'] as const).map((id) => {
    const button = h('button', { type: 'button', class: 'seg__opt', 'data-own-sound': true, 'aria-pressed': String(id === current) }, SOUND_WORDS[id]);
    button.addEventListener('click', () => {
      for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
      onChoose(id);
    });
    return button;
  });
  return h('div', { class: 'seg', role: 'group', 'aria-label': 'Ses' }, ...buttons);
}

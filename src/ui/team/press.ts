import { onPress } from '../dom';
import type { Sound } from '../sound';

/** Buttons that speak for themselves: the keys and lamps of the device, whatever `tap` made, and the sound switch. */
const OWN_VOICE = '.device button, [data-tap], .mute';

/**
 * Every button and switch of the mode clicks when it is pressed, also in the windows over it. One
 * listener for all of them, so that no new button can be forgotten.
 */
export function clickSounds(sound: Sound, signal: AbortSignal): void {
  window.addEventListener('click', (e) => {
    const button = (e.target as Element | null)?.closest?.('button');
    if (button && !button.matches(OWN_VOICE)) sound.play('press');
  }, { capture: true, signal });
  // A switch is thrown with a finger, a key or its words; however it was, it clicks once.
  window.addEventListener('change', (e) => {
    if ((e.target as Element | null)?.matches?.('.switch__box')) sound.play('press');
  }, { capture: true, signal });
}

/** Acts, and sounds, as soon as a finger is down: for what is pressed while another finger holds the floor. */
export function tap(el: HTMLElement, sound: Sound, action: () => void): void {
  el.dataset.tap = '';
  onPress(el, () => {
    sound.play('press');
    action();
  });
}

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NEW_PROFILE } from '../meta/profile';
import { fakePage } from './testing-dom';
import { SOUND_ICON, applySound, createSoundButton, nextSound, withSoundMode, type SoundMode } from './volume';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('goes round in three presses, quieter each time', () => {
  expect(nextSound('on')).toBe('meeting');
  expect(nextSound('meeting')).toBe('off');
  expect(nextSound('off')).toBe('on');
  expect(new Set(Object.values(SOUND_ICON).map(String)).size).toBe(3);
});

it('is remembered for home and for the plaza apart, and an old "low" ends with the first press', () => {
  const quiet = { ...NEW_PROFILE, volume: 'low' as const };
  const chosen = withSoundMode(quiet, 'team', 'on');
  expect(chosen.sound).toEqual({ home: 'on', team: 'on' });
  expect(chosen.volume).toBe('full');
  expect(withSoundMode(chosen, 'home', 'off').sound).toEqual({ home: 'off', team: 'on' });
});

it('applies what belongs to the place', () => {
  const setMode = vi.fn();
  const setVolume = vi.fn();
  applySound({ setMode, setVolume }, NEW_PROFILE, 'home');
  applySound({ setMode, setVolume }, NEW_PROFILE, 'team');
  expect(setMode.mock.calls).toEqual([['on'], ['meeting']]);
});

it('says in a word what it has become, for a moment', () => {
  fakePage();
  const turned: SoundMode[] = [];
  const { el, turn, show } = createSoundButton('mute', 'meeting', (mode) => turned.push(mode));
  expect(el.classList.contains('is-telling')).toBe(false);
  turn();
  expect(turned).toEqual(['off']);
  expect(el.classList.contains('is-telling')).toBe(true);
  vi.advanceTimersByTime(2000);
  expect(el.classList.contains('is-telling')).toBe(false);
  show('on');
  expect(el.textContent).toBe('Ses: Açık');
  expect(turned).toEqual(['off']);
});

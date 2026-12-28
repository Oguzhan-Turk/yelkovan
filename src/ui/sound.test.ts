import { describe, expect, it, vi } from 'vitest';
import { createSound, type SoundName } from './sound';

const ALL: SoundName[] = ['alarm', 'correct', 'wrong', 'timeout', 'coffee', 'hour', 'chain', 'chainSolved', 'win', 'lose'];

function fakeContext(state: AudioContextState = 'running') {
  const started: number[] = [];
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
  const node = () => ({ connect: (target: unknown) => target });
  const context = {
    state, currentTime: 0, destination: node(),
    resume: vi.fn(() => { context.state = 'running'; return Promise.resolve(); }),
    createGain: () => ({ ...node(), gain: param() }),
    createOscillator: () => ({ ...node(), type: 'sine', frequency: param(), start: (at: number) => started.push(at), stop: vi.fn() }),
  };
  return { context: context as unknown as AudioContext, raw: context, started };
}

describe('sound', () => {
  it('creates no audio context before the first gesture', () => {
    const create = vi.fn(() => fakeContext().context);
    const gestures = new EventTarget();
    const sound = createSound(gestures, new EventTarget(), create, false);
    for (const name of ALL) sound.play(name);
    expect(create).not.toHaveBeenCalled();
    gestures.dispatchEvent(new Event('keydown'));
    gestures.dispatchEvent(new Event('pointerdown'));
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('plays every sound once unlocked, and nothing while muted', () => {
    const { context, started } = fakeContext('suspended');
    const gestures = new EventTarget();
    const sound = createSound(gestures, new EventTarget(), () => context, true);
    gestures.dispatchEvent(new Event('pointerdown'));
    sound.play('correct');
    expect(started).toHaveLength(0);
    sound.setMuted(false);
    for (const name of ALL) {
      const before = started.length;
      sound.play(name, 5);
      expect(started.length, name).toBeGreaterThan(before);
    }
  });

  it('wakes up again after the system paused it, on return and on the next tap', () => {
    const { context, raw, started } = fakeContext();
    const gestures = new EventTarget();
    const page = new EventTarget();
    const sound = createSound(gestures, page, () => context, false);
    page.dispatchEvent(new Event('visibilitychange'));
    expect(raw.resume).not.toHaveBeenCalled();
    gestures.dispatchEvent(new Event('pointerdown'));

    for (const wakeUp of [() => page.dispatchEvent(new Event('visibilitychange')), () => gestures.dispatchEvent(new Event('pointerup'))]) {
      raw.state = 'interrupted' as AudioContextState;
      const before = started.length;
      sound.play('correct');
      expect(started.length).toBe(before);
      wakeUp();
      sound.play('correct');
      expect(started.length).toBeGreaterThan(before);
    }
  });

  describe.each(['missing', 'blocked', 'breaking'] as const)('with audio %s', (problem) => {
    it('schedules nothing and never throws', () => {
      const { context, raw, started } = fakeContext(problem === 'blocked' ? 'suspended' : 'running');
      if (problem === 'blocked') raw.resume = vi.fn(() => Promise.reject(new Error('blocked')));
      if (problem === 'breaking') raw.createOscillator = () => { throw new Error('device lost'); };
      const create = vi.fn(() => {
        if (problem === 'missing') throw new TypeError('AudioContext is not a constructor');
        return context;
      });
      const gestures = new EventTarget();
      const sound = createSound(gestures, new EventTarget(), create, false);
      expect(() => {
        gestures.dispatchEvent(new Event('pointerdown'));
        gestures.dispatchEvent(new Event('pointerdown'));
        for (const name of ALL) sound.play(name);
      }).not.toThrow();
      expect(started).toEqual([]);
      expect(create).toHaveBeenCalledTimes(1);
    });
  });
});

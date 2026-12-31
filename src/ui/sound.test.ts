import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIONS } from '../engine';
import { actionSound } from './place-sounds';
import { LIGHTHOUSE } from '../settings/lighthouse';
import { OFFICE } from '../settings/office';
import { hz, PURPOSE, SIGNATURES, SOUNDS, brief, type SoundName } from './instruments';
import { nearestStation } from './last-seconds';
import { RECORDS } from './records';
import { NEEDLE_DOWN, createSound, limitCurve } from './sound';

const ALL = Object.keys(SOUNDS) as SoundName[];

function fakeContext(state: AudioContextState = 'running') {
  const started: number[] = [];
  /** Where in the hiss each piece of it begins. */
  const offsets: number[] = [];
  const stopped: number[] = [];
  const param = () => ({
    value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), setTargetAtTime: vi.fn(),
  });
  const gains: ReturnType<typeof param>[] = [];
  /** The frequency of every tone and of every band of hiss. */
  const pitches: ReturnType<typeof param>[] = [];
  const pitch = () => { const p = param(); pitches.push(p); return p; };
  /** Notes that sound at some moment: [from, to]. */
  const tones: [from: number, to: number][] = [];
  const node = () => ({ connect: (target: unknown) => target, disconnect: () => {} });
  const context = {
    state, currentTime: 0, destination: node(),
    resume: vi.fn(() => { context.state = 'running'; return Promise.resolve(); }),
    createDelay: () => ({ ...node(), delayTime: param() }),
    createGain: () => { const gain = { ...param(), value: 1 }; gains.push(gain); return { ...node(), gain }; },
    createWaveShaper: () => ({ ...node(), curve: null }),
    sampleRate: 100,
    createBuffer: (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    createBiquadFilter: () => ({ ...node(), type: '', frequency: pitch(), Q: param() }),
    createBufferSource: () => ({ ...node(), buffer: null, loop: false, start: (at: number, offset: number) => { started.push(at ?? 0); offsets.push(offset); }, stop: vi.fn(() => { stopped.push(1); }) }),
    createOscillator: () => {
      const tone: [number, number] = [Infinity, Infinity];
      tones.push(tone);
      return { ...node(), type: 'sine', frequency: pitch(), start: (at: number) => { started.push(at); tone[0] = at; }, stop: (at: number) => { tone[1] = at; } };
    },
  };
  return { context: context as unknown as AudioContext, raw: context, started, stopped, gains, tones, pitches, offsets };
}

function unlocked(fake = fakeContext()) {
  const gestures = new EventTarget();
  const sound = createSound(gestures, new EventTarget(), () => fake.context, false);
  gestures.dispatchEvent(new Event('pointerdown'));
  return { ...fake, gestures, sound };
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
    const { context, raw, started } = fakeContext('suspended');
    const gestures = new EventTarget();
    const sound = createSound(gestures, new EventTarget(), () => context, true);
    gestures.dispatchEvent(new Event('pointerdown'));
    sound.play('correct');
    expect(started).toHaveLength(0);
    sound.setMuted(false);
    for (const name of ALL) {
      const before = started.length;
      raw.currentTime += 5;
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
      raw.currentTime += 1;
      const before = started.length;
      sound.play('correct');
      expect(started.length).toBe(before);
      wakeUp();
      sound.play('correct');
      expect(started.length).toBeGreaterThan(before);
    }
  });

  describe('a record', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    const { seconds, notes } = RECORDS.nightShift;
    /** Seconds until the music begins, when the needle has to be put down first. */
    const LEAD_IN = 1.7;

    /** Somebody in the flat; `isAwake`: the audio may run already. */
    function atHome({ isAwake = true } = {}) {
      const fake = fakeContext();
      const [gestures, page] = [new EventTarget(), Object.assign(new EventTarget(), { hidden: false })];
      const sound = createSound(gestures, page, () => fake.context, false);
      const press = () => void gestures.dispatchEvent(new Event('pointerdown'));
      if (isAwake) press();
      sound.hearRecord(true);
      const { raw, tones, gains } = fake;
      return {
        ...fake, sound, press,
        see(isSeen: boolean): void {
          page.hidden = !isSeen;
          page.dispatchEvent(new Event('visibilitychange'));
        },
        /** Both clocks go on. */
        pass(time: number): void {
          for (let left = time; left > 1e-9; left -= 1) {
            raw.currentTime += Math.min(1, left);
            vi.advanceTimersByTime(1000 * Math.min(1, left));
          }
        },
        /** How many of them turn and are not over in `within` seconds. What turns starts at no particular time, unlike a note. */
        decks: (within = Infinity): number => tones.filter(([from, to]) => from === undefined && (to === Infinity || to > raw.currentTime + within)).length / 2,
        /** When the notes from the `first` tone on begin, from now. */
        starts: (first = 0): number[] => tones.slice(first).flatMap(([from]) => (from === undefined ? [] : [from - raw.currentTime])).sort((x, y) => x - y),
        /** The same as they should be, `played` seconds into a round. */
        due: (round: number, played: number): number[] => notes(round).flatMap(({ at, wave }) => (wave === 'noise' || at < played ? [] : [at - played])).sort((x, y) => x - y),
        /** How the one that was just put on comes in: with the needle, or as if it had been on all along. `first`: the gains there were before. */
        comesIn(first = 0): 'needle' | 'fade' | null {
          const { currentTime: now } = raw;
          const made = gains.slice(first).map(({ setValueAtTime, linearRampToValueAtTime }) => [setValueAtTime.mock.calls, linearRampToValueAtTime.mock.calls] as const);
          if (made.some(([sets]) => sets.some(([value, at]) => value === 0 && at === now + NEEDLE_DOWN))) return 'needle';
          return made.some(([sets, ramps]) => sets.length === 1 && sets[0]![0] === 0 && sets[0]![1] === now && ramps[0]![0] === 1 && ramps[0]![1] === now + 1.2) ? 'fade' : null;
        },
        endsWithin(time: number): void {
          for (const [, to] of tones) expect(to).toBeLessThan(raw.currentTime + time);
        },
      };
    }

    function expectNotes(got: readonly number[], due: readonly number[]): void {
      expect(got).toHaveLength(due.length);
      got.forEach((at, i) => expect(Math.abs(at - due[i]!)).toBeLessThan(0.04));
    }

    /** No gain is ever set above where it has got to: that would be a click. */
    function expectNoJumps(gains: ReturnType<typeof fakeContext>['gains']): void {
      for (const gain of gains) {
        const { setValueAtTime, linearRampToValueAtTime, exponentialRampToValueAtTime } = gain;
        const steps = [setValueAtTime, linearRampToValueAtTime, exponentialRampToValueAtTime]
          .flatMap(({ mock }, how) => mock.calls.map(([value], i) => ({ value: value as number, isSet: how === 0, order: mock.invocationCallOrder[i]! })))
          .sort((x, y) => x.order - y.order);
        let level = gain.value;
        for (const { value, isSet } of steps) {
          if (isSet) expect(value).toBeLessThanOrEqual(level);
          level = value;
        }
      }
    }

    it('is on until it is taken off, round after round', () => {
      const { sound, raw, tones, stopped, endsWithin } = atHome();
      expect(sound.record()).toBeNull();
      expect(tones).toHaveLength(0);
      sound.setRecord('nightShift');
      expect(sound.record()).toBe('nightShift');
      const first = tones.length;
      expect(first).toBeGreaterThan(50);
      // Nothing more is planned until the first round is nearly over
      vi.advanceTimersByTime(5000);
      expect(tones).toHaveLength(first);
      raw.currentTime = seconds;
      vi.advanceTimersByTime(1000);
      expect(tones.length).toBeGreaterThan(first + 50);
      const planned = tones.length;
      sound.setRecord(null);
      expect(sound.record()).toBeNull();
      // All of it, also what was still to come, is over soon
      expect(stopped.length).toBeGreaterThan(0);
      endsWithin(1.5);
      raw.currentTime += 100;
      vi.advanceTimersByTime(5000);
      expect(tones).toHaveLength(planned);
    });

    it('plays on through presses, other sounds, and being put on again', () => {
      const { sound, press, pass, tones, decks } = atHome();
      sound.setRecord('nightShift');
      pass(10);
      const planned = tones.length;
      press();
      sound.setRecord('nightShift');
      sound.setRecord('nightShift', 'leftOn');
      sound.hearRecord(true);
      sound.setMuted(false);
      sound.setVolume(0.25);
      expect(tones).toHaveLength(planned);
      for (let i = 0; i < 6; i++) sound.play('press');
      expect(decks()).toBe(1);
    });

    it('plays on while nobody sees the page, round after round', () => {
      const { sound, see, pass, tones, decks, starts } = atHome();
      sound.setRecord('nightShift');
      const first = tones.length;
      see(false);
      expect(decks()).toBe(1);
      pass(LEAD_IN + seconds - 2);
      expect(tones.length).toBeGreaterThan(first + 50);
      // The next round, where it belongs
      expect(starts(first)[0]).toBeCloseTo(2, 1);
      const planned = tones.length;
      see(true);
      expect(tones).toHaveLength(planned);
      expect(decks()).toBe(1);
    });

    it('is only heard at home, where it is found as far as it would be by now', () => {
      const { sound, pass, tones, gains, decks, starts, due, endsWithin, comesIn } = atHome();
      sound.hearRecord(false);
      sound.setRecord('nightShift');
      expect(tones).toHaveLength(0);
      sound.hearRecord(true);
      // Nobody had heard it: this is its beginning
      expectNotes(starts(), due(0, 0).map((at) => at + LEAD_IN));
      expect(comesIn()).toBe('needle');
      pass(10);
      sound.hearRecord(false);
      expect(sound.record()).toBe('nightShift');
      expect(decks()).toBe(0);
      endsWithin(1.3);
      // Out in the middle of the first round, back in the second, whose melody rests
      expect(due(1, 0)).not.toHaveLength(due(0, 0).length);
      for (const [away, round, played] of [[LEAD_IN + seconds + 5 - 10, 1, 5], [2 * seconds + 7.3, 3, 12.3]] as const) {
        const planned = tones.length;
        const before = gains.length;
        pass(away);
        expect(tones).toHaveLength(planned);
        sound.hearRecord(true);
        expectNotes(starts(planned), due(round, played));
        expect(comesIn(before)).toBe('fade');
        sound.hearRecord(false);
      }
      expectNoJumps(gains);
    });

    it('taken off by hand, at home or not, begins from its beginning the next time', () => {
      const { sound, pass, tones, gains, starts, due, comesIn } = atHome();
      sound.setRecord('nightShift');
      pass(20);
      sound.setRecord(null);
      sound.hearRecord(false);
      pass(5);
      sound.hearRecord(true);
      expect(sound.record()).toBeNull();
      const [planned, before] = [tones.length, gains.length];
      pass(5);
      expect(tones).toHaveLength(planned);
      sound.setRecord('nightShift');
      expectNotes(starts(planned), due(0, 0).map((at) => at + LEAD_IN));
      expect(comesIn(before)).toBe('needle');
    });

    it('left on another day waits for the first press, and is found playing, from its beginning', () => {
      const { sound, press, pass, tones, starts, due, comesIn } = atHome({ isAwake: false });
      sound.setRecord('nightShift', 'leftOn');
      pass(20);
      expect(sound.record()).toBe('nightShift');
      expect(tones).toHaveLength(0);
      press();
      expectNotes(starts(), due(0, 0));
      expect(comesIn()).toBe('fade');
    });

    it('put on before the audio is awake begins when it is, with the needle', async () => {
      const { context, raw, tones } = fakeContext('suspended');
      raw.resume = vi.fn(async () => { await Promise.resolve(); raw.state = 'running'; });
      const gestures = new EventTarget();
      const sound = createSound(gestures, new EventTarget(), () => context, false);
      sound.hearRecord(true);
      gestures.dispatchEvent(new Event('pointerdown'));
      sound.setRecord('nightShift');
      expect(tones).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(0);
      expect(Math.min(...tones.flatMap(([from]) => from ?? []))).toBeCloseTo(LEAD_IN, 1);
    });

    it('stays on while the sound is off, and is heard again with it, as far as it would be by now', () => {
      const { sound, pass, tones, gains, decks, starts, due, endsWithin } = atHome();
      sound.setRecord('nightShift');
      pass(LEAD_IN + 3);
      sound.setMuted(true);
      expect(sound.record()).toBe('nightShift');
      expect(decks()).toBe(0);
      endsWithin(0.3);
      const planned = tones.length;
      pass(6);
      sound.setMuted(true);
      expect(tones).toHaveLength(planned);
      sound.setMuted(false);
      expectNotes(starts(planned), due(0, 9));
      // Taken off in silence it stays off
      sound.setMuted(true);
      sound.setRecord(null);
      const all = tones.length;
      sound.setMuted(false);
      expect(tones).toHaveLength(all);
      expectNoJumps(gains);
    });

    it('is silent at once when the sound goes off while it fades', () => {
      const { sound, pass, gains, endsWithin } = atHome();
      sound.setRecord('nightShift');
      pass(5);
      sound.setRecord(null);
      sound.setMuted(true);
      endsWithin(0.2);
      expectNoJumps(gains);
    });

    it('never piles up, however quickly it is put on and taken off or somebody goes in and out', () => {
      const { sound, pass, gains, decks } = atHome();
      const ways = [(isOn: boolean) => sound.setRecord(isOn ? 'nightShift' : null), (isOn: boolean) => sound.hearRecord(isOn)];
      for (const way of ways) {
        for (let i = 0; i < 9; i++) {
          way(i % 2 === 0);
          expect(decks(0.2)).toBe(1);
          pass(0.1);
        }
        expect(decks()).toBe(1);
      }
      expectNoJumps(gains);
    });

    it('stays between 30 and 45 seconds, inside its own length, and is not the same twice running', () => {
      for (const { seconds, notes } of Object.values(RECORDS)) {
        expect(seconds).toBeGreaterThan(30);
        expect(seconds).toBeLessThan(45);
        for (const nth of [0, 1]) for (const { at } of notes(nth)) {
          expect(at).toBeGreaterThanOrEqual(0);
          expect(at).toBeLessThan(seconds);
        }
        expect(notes(1)).not.toEqual(notes(0));
        expect(notes(2)).toEqual(notes(0));
      }
    });
  });

  it('keeps the night around a place going while it is wanted, and only then', () => {
    const { context, started, stopped, offsets } = fakeContext();
    const gestures = new EventTarget();
    const page = Object.assign(new EventTarget(), { hidden: false });
    const sound = createSound(gestures, page, () => context, false);
    sound.setAmbience(true);
    expect(started).toHaveLength(0);
    gestures.dispatchEvent(new Event('pointerdown'));
    // Two layers of hiss, each from another place in it; what swells them starts with them
    expect(offsets).toHaveLength(2);
    expect(offsets[0]).not.toBe(offsets[1]);
    sound.setMuted(true);
    expect(stopped).toHaveLength(2);
    sound.setMuted(false);
    expect(offsets).toHaveLength(4);
    // Nobody wants to hear waves from a tab in the background
    page.hidden = true;
    page.dispatchEvent(new Event('visibilitychange'));
    expect(stopped).toHaveLength(4);
    page.hidden = false;
    page.dispatchEvent(new Event('visibilitychange'));
    expect(offsets).toHaveLength(6);
    // Asked again, it goes on; asked for another place, it changes over
    sound.setAmbience(true, 'lighthouse');
    expect(offsets).toHaveLength(6);
    sound.setAmbience(true, 'office');
    expect(offsets).toHaveLength(8);
    expect(stopped).toHaveLength(6);
    sound.setAmbience(false, 'office');
    expect(stopped).toHaveLength(8);
    sound.setAmbience(true, 'nowhere');
    expect(offsets).toHaveLength(8);
  });

  it('plays what the very first tap asked for, once the audio is awake', async () => {
    const fake = fakeContext('suspended');
    // A real one wakes only after the tap has been handled.
    fake.raw.resume = vi.fn(() => Promise.resolve().then(() => { fake.raw.state = 'running'; }));
    const { sound, started } = unlocked(fake);
    sound.play('lightOn');
    expect(started).toHaveLength(0);
    await vi.waitFor(() => expect(started.length).toBeGreaterThan(0));
  });

  it('forgets a sound that would come far too late', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1_000);
    const fake = fakeContext('suspended');
    let wake = (): void => {};
    fake.raw.resume = vi.fn(() => new Promise<void>((done) => { wake = () => { fake.raw.state = 'running'; done(); }; }));
    const { sound, started } = unlocked(fake);
    sound.play('alarm');
    clock.mockReturnValue(3_000);
    wake();
    await Promise.resolve();
    await Promise.resolve();
    expect(started).toHaveLength(0);
    clock.mockRestore();
  });

  it('does not pile the same sound on top of itself', () => {
    const { sound, raw, started } = unlocked();
    sound.play('alarm');
    const once = started.length;
    sound.play('alarm');
    raw.currentTime = 0.03;
    sound.play('alarm');
    expect(started).toHaveLength(once);
    // Another one is welcome, and so is the same one a moment later
    sound.play('wrong');
    expect(started.length).toBeGreaterThan(once);
    // Another station is another alarm
    const two = started.length;
    sound.play('alarm', 1, { station: 'odeme' });
    expect(started).toHaveLength(two + once);
    const both = started.length;
    raw.currentTime = 0.05;
    sound.play('alarm');
    expect(started).toHaveLength(both + once);
  });

  it('has a sound of its own for each of the four actions, in every place', () => {
    for (const place of ['office', 'lighthouse']) {
      const names = ACTIONS.map((action) => actionSound(place, action));
      expect(new Set(names).size).toBe(4);
      for (const plain of ['correct', 'wrong', 'timeout'] as const) expect(names).not.toContain(plain);
    }
    expect(actionSound('office', 'ignore')).toBe('didIgnore');
    expect(actionSound('lighthouse', 'ignore')).toBe('didGull');
  });

  it('lifts what an action did up the scale with the combo, and never makes it shrill', () => {
    const tones = (name: SoundName, combo: number): number[] => SOUNDS[name]({ combo, nth: 0 }).filter((n) => n.wave !== 'noise' && (n.volume ?? 1) >= 0.25).map((n) => n.freq);
    for (const name of ['correct', 'didRestart', 'didRollback', 'didScale', 'didIgnore', 'didGull'] as const) {
      const steps = [1, 2, 3, 4, 5].map((combo) => Math.max(...tones(name, combo)));
      for (let i = 1; i < 5; i++) expect(steps[i]!, name).toBeGreaterThan(steps[i - 1]!);
      expect(tones(name, 40), name).toEqual(tones(name, 5));
      expect(steps[4]!, name).toBeLessThanOrEqual(hz('A6'));
    }
  });

  it('strikes the partials of a note together, though the clock moves on while they are planned', () => {
    const fake = fakeContext();
    let time = 0;
    Object.defineProperty(fake.raw, 'currentTime', { get: () => (time += 0.001) });
    const { sound, started } = unlocked(fake);
    sound.play('alarm');
    expect(started).toHaveLength(8);
    expect(new Set(started).size).toBe(2);
  });

  it('lets the action be heard before the foghorn answers', () => {
    const first = (name: SoundName): number => {
      const { sound, started } = unlocked();
      sound.play(name);
      return Math.min(...started);
    };
    expect(first('foghorn')).toBeGreaterThan(first('didRestart') + 0.4);
  });

  it('plans every note a little ahead of the clock', () => {
    const { sound, raw, started } = unlocked();
    raw.currentTime = 5;
    for (const name of ALL) sound.play(name);
    expect(Math.min(...started)).toBeGreaterThan(5.005);
    expect(Math.min(...started)).toBeLessThan(5.03);
  });

  describe('in a crowd', () => {
    /** Plays something, and says whether it was let in. */
    const enters = ({ sound, started }: ReturnType<typeof unlocked>, ...what: Parameters<typeof sound.play>): boolean => {
      const before = started.length;
      sound.play(...what);
      return started.length > before;
    };
    const others = (station: string) => ['alarm', 1, { station, whose: 'others' }] as const;

    it('never lets more than four sounds into the air', () => {
      const fake = unlocked();
      const { raw, tones } = fake;
      /** One list of notes for each sound. */
      const sounds: (typeof tones)[] = [];
      const names = ALL.filter((name) => name !== 'purr');
      for (let i = 0; i < 300; i++) {
        raw.currentTime = i * 0.03;
        const before = tones.length;
        if (enters(fake, names[(i * 7) % names.length]!, 1, { whose: i % 3 ? 'others' : 'own' })) sounds.push(tones.slice(before));
      }
      expect(sounds.length).toBeGreaterThan(20);
      // What is closed takes a moment to fade
      for (let at = 0; at < 9; at += 0.05) {
        expect(sounds.filter((notes) => notes.some(([from]) => from <= at) && notes.some(([, to]) => at < to - 0.1)).length).toBeLessThanOrEqual(4);
      }
    });

    it('turns away what matters less, and lets what the player does take its place', () => {
      const fake = unlocked();
      for (const station of ['odeme', 'giris', 'arama', 'bildirim']) expect(enters(fake, ...others(station))).toBe(true);
      const first = [...fake.tones];
      expect(enters(fake, ...others('uygulama'))).toBe(false);
      expect(first.every(([, to]) => to > 0.1)).toBe(true);
      expect(enters(fake, 'didScale')).toBe(true);
      expect(first.filter(([, to]) => to < 0.1)).not.toHaveLength(0);
      // Their results before their alarms, our station before both
      expect(enters(fake, 'timeout', 1, { whose: 'others' })).toBe(true);
      expect(enters(fake, 'alarm', 1, { station: 'ana-sayfa' })).toBe(true);
      expect(enters(fake, 'correct')).toBe(true);
      expect(enters(fake, ...others('uygulama'))).toBe(false);
      expect(enters(fake, 'timeout', 1, { whose: 'others' })).toBe(false);
    });

    it('plays others more quietly, and each one more quietly the more there are', () => {
      const level = (before: number, ...what: Parameters<ReturnType<typeof unlocked>['sound']['play']>): number => {
        const { sound, gains } = unlocked();
        for (let i = 0; i < before; i++) sound.play('alarm', 1, { station: OFFICE.room.stations[i]!.id });
        const from = gains.length;
        sound.play(...what);
        return gains[from]!.value;
      };
      expect(level(0, ...others('odeme'))).toBeLessThan(level(0, 'alarm', 1, { station: 'odeme' }) * 0.7);
      expect(level(2, 'timeout')).toBeLessThan(level(0, 'timeout'));
      expect(level(3, 'timeout')).toBeLessThan(level(2, 'timeout'));
      // What the player has done is hardly held back; the rest gives way to it
      expect(level(3, 'didScale') / level(0, 'didScale')).toBeGreaterThan(0.75);
      const { sound, gains } = unlocked();
      sound.play('alarm');
      const alarm = gains.find((g) => g.value > 0 && g.value < 0.3)!;
      sound.play('didScale');
      expect(alarm.setTargetAtTime.mock.calls[0]![0]).toBeLessThan(alarm.value);
    });
  });

  it('plays nothing twice in exactly the same way, and every evening alike', () => {
    const evening = () => {
      const { sound, raw, pitches, started } = unlocked();
      return Array.from({ length: 30 }, (_, i) => {
        raw.currentTime = i * 10;
        const [p, s] = [pitches.length, started.length];
        sound.play('alarm', 1, { station: 'odeme' });
        return { pitch: pitches[p]!.setValueAtTime.mock.calls[0]![0] as number, late: started[s]! - raw.currentTime };
      });
    };
    const played = evening();
    const cents = (a: number, b: number): number => 1200 * Math.log2(a / b);
    for (const [i, { pitch, late }] of played.entries()) {
      // A hair out of tune, never enough to hear it as another note
      expect(Math.abs(cents(pitch, hz('E5')))).toBeLessThan(8);
      expect(late).toBeGreaterThan(0.019);
      expect(late).toBeLessThan(0.027);
      if (i) expect(Math.abs(cents(pitch, played[i - 1]!.pitch))).toBeGreaterThan(3);
      if (i) expect(late).not.toBeCloseTo(played[i - 1]!.late, 4);
    }
    expect(evening()).toEqual(played);
  });

  it('glides to a new volume, keeps it within bounds, and starts with the last one chosen', () => {
    const fake = fakeContext();
    const gestures = new EventTarget();
    const sound = createSound(gestures, new EventTarget(), () => fake.context, false);
    expect(() => sound.setVolume(0.45)).not.toThrow();
    gestures.dispatchEvent(new Event('pointerdown'));
    const volume = fake.gains.find((gain) => gain.value === 0.45)!;
    expect(volume).toBeDefined();
    for (const [asked, got] of [[1, 1], [7, 1], [-1, 0]] as const) {
      sound.setVolume(asked);
      expect(volume.setTargetAtTime).toHaveBeenLastCalledWith(got, 0, expect.any(Number));
      // Setting the value itself would be a jump, and a jump is a click.
      expect(volume.value).toBe(0.45);
    }
  });

  it('cuts off what is still ringing when it is muted', () => {
    const { sound, raw, tones } = unlocked();
    sound.play('win');
    raw.currentTime = 0.1;
    sound.setMuted(true);
    expect(tones.length).toBeGreaterThan(0);
    for (const [, to] of tones) expect(to).toBeLessThan(0.3);
  });

  describe('in a meeting', () => {
    const signals = ALL.filter((name) => PURPOSE[name] === 'signal');
    const inMeeting = () => {
      const all = unlocked();
      all.sound.setMode('meeting');
      return all;
    };

    it('plays the signals and nothing else', () => {
      const { sound, raw, started } = inMeeting();
      const heard = ALL.filter((name) => {
        const before = started.length;
        raw.currentTime += 5;
        sound.play(name);
        return started.length > before;
      });
      expect(heard).toEqual(signals);
      expect([...signals].sort()).toEqual(['alarm', 'chain', 'lose', 'radio', 'win']);
    });

    it('lets a moment say itself what it is; and nothing of somebody else is a signal', () => {
      const { sound, raw, started } = inMeeting();
      const plays = (name: SoundName, about: object): boolean => {
        const before = started.length;
        raw.currentTime += 5;
        sound.play(name, 1, about);
        return started.length > before;
      };
      expect(plays('hour', { signal: true })).toBe(true);
      expect(plays('alarm', { signal: false })).toBe(false);
      expect(plays('alarm', { whose: 'others' })).toBe(false);
      expect(plays('alarm', { whose: 'own', station: 'odeme' })).toBe(true);
      // The one whom the alarm falls to may stand nearer to another station
      expect(plays('alarm', { whose: 'others', signal: true })).toBe(true);
    });

    it('is over within a second, whatever is played', () => {
      for (const name of ALL) for (const station of [undefined, ...Object.keys(SIGNATURES)]) for (const combo of [1, 5]) {
        const notes = SOUNDS[name]({ combo, station, nth: 0 });
        const short = brief(notes);
        expect(short.length, name).toBeGreaterThan(0);
        for (const { at, length, attack = 0, release = 0 } of short) {
          expect(length, name).toBeGreaterThan(0);
          expect(at + length, name).toBeLessThanOrEqual(0.851);
          expect(attack + release, name).toBeLessThanOrEqual(length);
        }
      }
      const { sound, tones, raw } = inMeeting();
      for (const name of signals) {
        const before = tones.length;
        raw.currentTime += 5;
        sound.play(name);
        for (const [, to] of tones.slice(before)) expect(to - raw.currentTime, name).toBeLessThan(1);
      }
    });

    it('cuts off what was still ringing, has no bed, and gives both back afterwards', () => {
      const { sound, raw, tones, started } = unlocked();
      sound.setAmbience(true, 'office');
      sound.play('win');
      raw.currentTime = 0.1;
      const before = started.length;
      sound.setMode('meeting');
      for (const [, to] of tones) expect(to).toBeLessThan(0.4);
      sound.setAmbience(false);
      sound.setAmbience(true, 'office');
      expect(started).toHaveLength(before);
      sound.setMode('on');
      expect(started.length).toBeGreaterThan(before);
    });

    it('leaves the record alone: somebody has put it on', () => {
      const { sound, tones } = inMeeting();
      sound.hearRecord(true);
      sound.setRecord('nightShift');
      expect(tones.length).toBeGreaterThan(0);
    });
  });

  describe('the scale', () => {
    /** Neither the horn, whose breath runs out, nor a cat, a duck or water keeps to it; hiss has no pitch. */
    const FREE: readonly SoundName[] = ['foghorn', 'meow', 'purr', 'grumble', 'squeak', 'plop'];
    /** Semitones above C, as they fall. */
    const above = (freq: number): number => (((12 * Math.log2(freq / hz('C4'))) % 12) + 12) % 12;
    /** The third partial of a wood block is a fifth above its note; everything else is a note of its own. */
    const isPartial = (freq: number, notes: readonly number[]): boolean => notes.some((n) => Math.abs(freq / n - 3) < 0.001);

    it('gives every sound its notes, at every combo and for every station', () => {
      for (const name of ALL) {
        if (FREE.includes(name)) continue;
        for (const station of [undefined, ...Object.keys(SIGNATURES)]) for (const combo of [1, 2, 3, 4, 5]) for (const nth of [0, 1, 2, 3, 4]) {
          const notes = SOUNDS[name]({ combo, station, nth }).filter((n) => n.wave !== 'noise');
          const freqs = notes.map((n) => n.freq);
          for (const { freq, to } of notes) {
            expect(to, `${name} slides`).toBeUndefined();
            if (isPartial(freq, freqs)) continue;
            const off = Math.min(...[0, 2, 4, 7, 9, 12].map((step) => Math.abs(above(freq) - step)));
            expect(off, `${name}: ${freq.toFixed(1)} Hz`).toBeLessThan(0.06);
          }
        }
      }
    });

    it('holds no two notes that grate on each other', () => {
      const steps = [0, 2, 4, 7, 9];
      for (const a of steps) for (const b of steps) expect([1, 6, 11]).not.toContain(Math.abs(a - b));
    });

    it('gives each station two notes nobody else has, and no two of a place the same step', () => {
      const signatures = [OFFICE, LIGHTHOUSE].map(({ room }) => room.stations.map(({ id }) => SIGNATURES[id]!));
      expect(new Set(signatures.flat().map(String)).size).toBe(12);
      expect(Object.keys(SIGNATURES)).toHaveLength(12);
      for (const place of signatures) expect(new Set(place.map(([a, b]) => Math.round(12 * Math.log2(hz(b) / hz(a))))).size).toBe(6);
    });
  });

  it('knows which station somebody stands at, or is nearest to', () => {
    const { stations } = OFFICE.room;
    const { front } = stations[0]!;
    expect(nearestStation(stations, { x: front.x + 5, y: front.y + 5 })).toBe('odeme');
  });

  it('leaves normal levels alone and never lets anything past the ceiling', () => {
    const curve = limitCurve();
    const middle = (curve.length - 1) / 2;
    expect(curve[middle]).toBe(0);
    expect(curve[middle + middle / 8]).toBeCloseTo(0.25, 6);
    for (let i = 1; i < curve.length; i++) expect(curve[i]!).toBeGreaterThanOrEqual(curve[i - 1]!);
    expect(Math.max(...curve)).toBeLessThanOrEqual(0.8501);
    expect(Math.min(...curve)).toBeGreaterThanOrEqual(-0.8501);
  });

  describe.each(['missing', 'blocked', 'breaking'] as const)('with audio %s', (problem) => {
    it('schedules nothing and never throws', () => {
      const { context, raw, started } = fakeContext(problem === 'blocked' ? 'suspended' : 'running');
      if (problem === 'blocked') raw.resume = vi.fn(() => Promise.reject(new Error('blocked')));
      if (problem === 'breaking') raw.createOscillator = () => { throw new Error('device lost'); }, raw.createBufferSource = () => { throw new Error('device lost'); };
      const create = vi.fn(() => {
        if (problem === 'missing') throw new TypeError('AudioContext is not a constructor');
        return context;
      });
      const gestures = new EventTarget();
      const sound = createSound(gestures, new EventTarget(), create, false);
      expect(() => {
        gestures.dispatchEvent(new Event('pointerdown'));
        gestures.dispatchEvent(new Event('pointerdown'));
        sound.setAmbience(true);
        for (const name of ALL) sound.play(name);
      }).not.toThrow();
      expect(started).toEqual([]);
      expect(create).toHaveBeenCalledTimes(1);
    });
  });
});

export type SoundName =
  | 'alarm' | 'correct' | 'wrong' | 'timeout' | 'coffee' | 'hour' | 'chain' | 'chainSolved' | 'win' | 'lose';

export interface Sound {
  play(name: SoundName, combo?: number): void;
  setMuted(muted: boolean): void;
}

interface Note {
  readonly freq: number;
  /** Seconds after the start of the sound. */
  readonly at: number;
  readonly length: number;
  readonly wave?: OscillatorType;
  readonly volume?: number;
  /** Frequency to slide to. */
  readonly to?: number;
}

const melody = (freqs: readonly number[], gap: number, rest: Omit<Note, 'freq' | 'at'>): Note[] =>
  freqs.map((freq, i) => ({ freq, at: i * gap, ...rest }));

/** Every sound is a handful of notes. `combo` (1..5) lifts the pitch of a correct answer. */
const SOUNDS: Readonly<Record<SoundName, (combo: number) => readonly Note[]>> = {
  alarm: () => melody([784, 622], 0.11, { length: 0.09, wave: 'square', volume: 0.22 }),
  correct: (combo) => {
    const root = 523 * 2 ** ((combo - 1) / 6);
    return melody([root, root * 1.5], 0.07, { length: 0.14, wave: 'triangle', volume: 0.7 });
  },
  wrong: () => [{ freq: 210, to: 130, at: 0, length: 0.24, wave: 'sawtooth', volume: 0.35 }],
  timeout: () => [
    { freq: 330, to: 98, at: 0, length: 0.5, wave: 'sawtooth', volume: 0.28 },
    { freq: 311, to: 92, at: 0, length: 0.5, wave: 'square', volume: 0.12 },
  ],
  coffee: () => melody([294, 330, 392, 494], 0.08, { length: 0.16, wave: 'sine', volume: 0.7 }),
  hour: () => melody([988, 784], 0.18, { length: 0.5, wave: 'sine', volume: 0.35 }),
  chain: () => melody([466, 622, 466, 622, 466, 622], 0.16, { length: 0.15, wave: 'square', volume: 0.3 }),
  chainSolved: () => melody([523, 659, 784, 1047, 1319], 0.08, { length: 0.3, wave: 'triangle', volume: 0.7 }),
  win: () => melody([392, 523, 659, 784, 1047], 0.13, { length: 0.45, wave: 'triangle', volume: 0.7 }),
  lose: () => melody([392, 349, 311, 233], 0.2, { length: 0.4, wave: 'triangle', volume: 0.7 }),
};

const MASTER_VOLUME = 0.16;

/**
 * Synthesised sound. The audio context is only created inside a user gesture, as
 * browsers demand, and every step may fail: then the game is simply silent. Phones pause
 * audio for calls and the lock screen, so it is woken up again on return and on any tap.
 */
export function createSound(
  gestures: Pick<EventTarget, 'addEventListener'>,
  page: Pick<EventTarget, 'addEventListener'>,
  createContext: () => AudioContext,
  startMuted: boolean,
): Sound {
  let muted = startMuted;
  let context: AudioContext | null = null;
  let output: AudioNode | null = null;
  let broken = false;

  function unlock(): void {
    if (broken) return;
    try {
      if (!context) {
        context = createContext();
        const master = context.createGain();
        master.gain.value = MASTER_VOLUME;
        master.connect(context.destination);
        output = master;
      }
      wake();
    } catch {
      broken = true;
    }
  }

  function wake(): void {
    // Refused without a gesture on some browsers; the next tap tries again.
    if (context && context.state !== 'running') context.resume().catch(() => {});
  }

  // Some browsers accept only the end of a tap as a gesture, hence both.
  for (const type of ['pointerdown', 'pointerup', 'keydown']) gestures.addEventListener(type, unlock, true);
  page.addEventListener('visibilitychange', wake);

  function playNote(audio: AudioContext, target: AudioNode, note: Note): void {
    const { freq, to = freq, at, length, wave = 'sine', volume = 1 } = note;
    const start = audio.currentTime + at;
    const end = start + length;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(freq, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, end);
    // Short ramps on both sides, otherwise every note clicks.
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(gain).connect(target);
    oscillator.start(start);
    oscillator.stop(end + 0.02);
  }

  return {
    play(name, combo = 1) {
      if (muted || !context || !output || context.state !== 'running') return;
      try {
        for (const note of SOUNDS[name](combo)) playNote(context, output, note);
      } catch {
        // A lost audio device is no reason to stop the shift.
      }
    },
    setMuted(value) {
      muted = value;
    },
  };
}

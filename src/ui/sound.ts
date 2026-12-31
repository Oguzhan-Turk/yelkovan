import type { SoundMode } from '../meta/profile';
import { BEDS, LEVEL, PURPOSE, SOUNDS, brief, type Layer, type Note, type SoundName } from './instruments';
import { RECORDS, type Disc, type RecordId } from './records';

export type { SoundName };

/** More about a sound than its name. All of it may be left out. */
export interface About {
  /** The station that calls: each has two notes of its own. */
  readonly station?: string;
  /** 'others' for what somebody else did, or what calls somebody else: quieter, and the first to give way. */
  readonly whose?: 'own' | 'others';
  /** Whether this is something one has to hear, also in a meeting. Left out, the sound itself says so (PURPOSE), and what is of others is not. */
  readonly signal?: boolean;
}

export interface Sound {
  play(name: SoundName, combo?: number, about?: About): void;
  setMuted(muted: boolean): void;
  /** 'meeting': signals alone, short and low, and no ambience. The record is not touched by it: somebody has put it on. */
  setMode(mode: SoundMode): void;
  /** 0..1, on top of the built-in master level. */
  setVolume(level: number): void;
  /** The night around a place, by the id of its setting, for as long as it is on. */
  setAmbience(on: boolean, place?: string): void;
  /**
   * Puts a record on, until it is taken off (null); one that is on already goes on. By hand it
   * begins with the needle; one that was left on is found playing. It stays on while it cannot
   * be heard, muted or with nobody at home, and is then where it would have come to by now.
   */
  setRecord(id: RecordId | null, how?: 'byHand' | 'leftOn'): void;
  /** Whether the player is in the flat, the only place where the record is heard. */
  hearRecord(isHere: boolean): void;
  /** The record that is on, heard or not. */
  record(): RecordId | null;
}

/** Deeper than this a small speaker only rattles. */
const DEEPEST_HZ = 75;
/** The limiter leaves everything below this alone and bends what is above; nothing gets past the ceiling. */
const LIMIT_FROM = 0.5;
const CEILING = 0.85;
/** The loudest sum the limiter still bends softly. */
const LIMIT_SPAN = 2;

/** The page's clock runs a little behind the audio; notes planned for "now" would lose their attack. */
const AHEAD = 0.02;
/** The same sound again this soon only makes it louder. */
const REPEAT_GAP = 0.04;
/** More sounds than this at once are a crowd, and nobody listens to a crowd. */
const MAX_SOUNDS = 4;
/** What a new sound keeps of its level with so many others in the air: what the player has just done, and everything else. */
const CROWDED = { own: [1, 0.92, 0.84, 0.78], rest: [1, 0.8, 0.65, 0.55] } as const;
/** What the others keep once the player has done something. */
const GIVE_WAY = 0.55;
/** How much of its level is left of what is somebody else's. */
const OTHERS = 0.6;
/** And of a signal in a meeting: 6 dB less. */
const MEETING = 0.5;
/** Two of equal weight: the older one makes room, unless it has only just begun. */
const HEARD_AFTER = 0.25;
/** Seconds to close a sound that is cut short. */
const FADE = 0.04;
const AMBIENCE_IN = 2.5;
const AMBIENCE_OUT = 1.2;
/** When the sound is switched off, or the page is gone, nobody wants to wait. */
const AMBIENCE_CUT = 0.25;
/** No sound comes twice in exactly the same way: it strays by up to so much, in cents and in seconds. */
const STRAY_CENTS = 7;
const STRAY_SECONDS = 0.006;
const HISS_SECONDS = 5;
/** Seconds until the arm of the record player is over the record, and until the music begins. */
export const NEEDLE_DOWN = 0.9;
const LEAD_IN = 1.7;
/** Somebody comes in to a record that is on, or goes out, or lifts it off: all of it gently. */
const RECORD_IN = 1.2;
const RECORD_OUT = 1.2;
/** Still fading when the next one goes on, it is out of the way in so many seconds. */
const RECORD_CUT = 0.15;
/** The next time round is planned this many seconds before it is due; how often that is looked at, in milliseconds. */
const PLAN_AHEAD = 4;
const PLAN_MS = 1000;
/** Nothing on a record is sharper than this. */
const WARM_BELOW = 2400;
/** A hole that is not quite in the middle: the pitch leans by 5 cents, once in every turn at 33 a minute. */
const WOW = { rate: 0.55, delay: 0.004, depth: 0.0008 } as const;
/** A sound asked for while the audio is still waking up is played if that takes no longer than this. */
const WAKE_MS = 500;

/**
 * Who gives way to whom: what the player does, then the alarms that are theirs to answer, then
 * what became of the others' alarms, then the small sounds nobody waits for, and last the alarms
 * of others.
 */
const SMALL: readonly SoundName[] = ['press', 'tick', 'lamp', 'phone', 'ding', 'grumble', 'meow', 'purr', 'toot', 'squeak', 'plop', 'taken', 'streak', 'showsStopped', 'showsNew', 'showsMuch', 'showsNothing'];
const CALLS: readonly SoundName[] = ['alarm', 'hurry', 'radio'];
const WHAT_WE_DO = 4;
function weightOf(name: SoundName, own: boolean): number {
  if (CALLS.includes(name)) return own ? 3 : 0;
  if (SMALL.includes(name)) return 1;
  return own ? WHAT_WE_DO : 2;
}

const isSignal = (name: SoundName, { signal, whose }: About): boolean => signal ?? (PURPOSE[name] === 'signal' && whose !== 'others');

/** Evenly spread over 0..1, and never near where it was the time before. */
const stray = (n: number, from = 0): number => (n * 0.618034 + from) % 1;

/** Exported for the test. The middle of the curve is the input 0, its ends are ±LIMIT_SPAN. */
export function limitCurve(): Float32Array<ArrayBuffer> {
  const half = 4096;
  const room = CEILING - LIMIT_FROM;
  return Float32Array.from({ length: 2 * half + 1 }, (_, i) => {
    const input = ((i - half) / half) * LIMIT_SPAN;
    const over = Math.abs(input) - LIMIT_FROM;
    return over <= 0 ? input : Math.sign(input) * (LIMIT_FROM + room * Math.tanh(over / room));
  });
}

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
  /** Not muted, but only signals. */
  let inMeeting = false;
  let volume = 1;
  let context: AudioContext | null = null;
  let output: AudioNode | null = null;
  let loudness: GainNode | null = null;
  let broken = false;
  let hiss: AudioBuffer | null = null;
  let ambience: string | null = null;
  let hidden = false;
  let bed: { readonly place: string; readonly door: GainNode; readonly sources: readonly AudioScheduledSourceNode[] } | null = null;
  let record: RecordId | null = null;
  let isByHand = false;
  let isHome = false;
  /** When its music began, on the clock of the page, which goes on without the audio. Null: nobody has heard it yet. */
  let began: number | null = null;
  let deck: Deck | null = null;
  /** Those that were stopped since the last one was put on, and may still be fading. */
  const fading: Deck[] = [];
  /** How many sounds there have been: what makes each a little different from the last. */
  let count = 0;
  let playing: Playing[] = [];
  let waiting: { readonly name: SoundName; readonly combo: number; readonly about: About; readonly at: number }[] = [];
  const lastPlayed = new Map<string, number>();
  const timesPlayed = new Map<SoundName, number>();

  function unlock(): void {
    if (broken) return;
    try {
      if (!context) {
        context = createContext();
        output = masterChain(context);
      }
      wake();
      updateBed();
      updateDeck();
    } catch {
      broken = true;
    }
  }

  /** Everything goes through here: no sub-bass, a limiter, and last the volume the player chose. */
  function masterChain(audio: AudioContext): AudioNode {
    const [first, second] = [0.54, 1.31].map((q) => {
      const filter = audio.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = DEEPEST_HZ;
      filter.Q.value = 20 * Math.log10(q);
      return filter;
    }) as [BiquadFilterNode, BiquadFilterNode];
    // Not a DynamicsCompressor: in Firefox that one swallows the first sound after it is made.
    const into = audio.createGain();
    into.gain.value = 1 / LIMIT_SPAN;
    const limiter = audio.createWaveShaper();
    limiter.curve = limitCurve();
    loudness = audio.createGain();
    loudness.gain.value = volume;
    first.connect(second).connect(into).connect(limiter).connect(loudness).connect(audio.destination);
    return first;
  }

  function wake(): void {
    // Refused without a gesture on some browsers; the next tap tries again.
    if (context && context.state !== 'running') context.resume().then(awake, () => {});
  }

  /** The first tap both wakes the audio and asks for a sound; the sound must not be lost. */
  function awake(): void {
    updateBed();
    updateDeck();
    const late = waiting;
    waiting = [];
    for (const { name, combo, about, at } of late) if (performance.now() - at < WAKE_MS) play(name, combo, about);
  }

  // Some browsers accept only the end of a tap as a gesture, hence both.
  for (const type of ['pointerdown', 'pointerup', 'keydown']) gestures.addEventListener(type, unlock, true);
  page.addEventListener('visibilitychange', () => {
    hidden = (page as Partial<Document>).hidden === true;
    if (!hidden) wake();
    updateBed();
    updateDeck();
  });

  /** A few seconds of hiss, made once and looped. The same hiss every time: nobody can tell, and it can be measured. */
  function noise(audio: AudioContext): AudioBuffer {
    if (hiss) return hiss;
    hiss = audio.createBuffer(1, audio.sampleRate * HISS_SECONDS, audio.sampleRate);
    const data = hiss.getChannelData(0);
    let seed = 7;
    for (let i = 0; i < data.length; i++) data[i] = ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
    return hiss;
  }

  function updateBed(): void {
    const wanted = muted || inMeeting || hidden ? null : ambience;
    if (!context || !output || broken || wanted === (bed?.place ?? null)) return;
    try {
      if (bed) {
        const old = bed;
        bed = null;
        close(context, old, muted || inMeeting || hidden ? AMBIENCE_CUT : AMBIENCE_OUT);
      }
      if (wanted !== null && context.state === 'running') {
        const now = context.currentTime;
        const door = context.createGain();
        const level = context.createGain();
        level.gain.setValueAtTime(0, now);
        level.gain.linearRampToValueAtTime(1, now + AMBIENCE_IN);
        level.connect(door).connect(output);
        const audio = context;
        bed = { place: wanted, door, sources: BEDS[wanted]!.flatMap((layer, i) => playLayer(audio, level, layer, i)) };
      }
    } catch {
      bed = null;
    }
  }

  function playLayer(audio: AudioContext, target: AudioNode, { below, level, swells }: Layer, index: number): AudioScheduledSourceNode[] {
    const source = audio.createBufferSource();
    source.buffer = noise(audio);
    source.loop = true;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = below;
    filter.Q.value = 0;
    const tide = audio.createGain();
    tide.gain.value = level;
    source.connect(filter).connect(tide).connect(target);
    const swelling = swells.map(([rate, part]) => {
      const swell = audio.createOscillator();
      swell.frequency.value = rate;
      const depth = audio.createGain();
      depth.gain.value = level * part;
      swell.connect(depth).connect(tide.gain);
      swell.start();
      return swell;
    });
    // Each layer from another place in the hiss, or they would breathe as one
    source.start(0, index * 1.7);
    return [source, ...swelling];
  }

  /** What plays a record. Three gains, one for each thing that may happen to it while another still does: they never jump. */
  interface Deck {
    readonly id: RecordId;
    /** Shut when it is stopped. */
    readonly door: GainNode;
    /** Shut when it is still fading and has to make way. */
    readonly cut: GainNode;
    sources: AudioScheduledSourceNode[];
    readonly timer: ReturnType<typeof setInterval>;
  }

  /** Unlike the ambience it plays on while nobody sees the page: somebody has put it on to listen to. */
  function updateDeck(): void {
    if (!context || !output || broken) return;
    const wanted = muted || !isHome ? null : record;
    try {
      if (muted) cutShort(context);
      if (wanted === (deck?.id ?? null)) return;
      if (deck) {
        const old = deck;
        deck = null;
        clearInterval(old.timer);
        fading.push(old);
        close(context, old, muted ? AMBIENCE_CUT : RECORD_OUT);
      }
      if (wanted !== null && context.state === 'running') {
        cutShort(context);
        const withNeedle = began === null && isByHand;
        const now = performance.now();
        const from = began ?? now + (withNeedle ? LEAD_IN * 1000 : 0);
        deck = putOn(context, output, wanted, (now - from) / 1000, withNeedle);
        began = from;
      }
    } catch {
      deck = null;
    }
  }

  function cutShort(audio: AudioContext): void {
    for (const { cut, sources } of fading.splice(0)) close(audio, { door: cut, sources }, RECORD_CUT);
  }

  /** `played`: seconds since its music began; less than none if that is still to come. */
  function putOn(audio: AudioContext, target: AudioNode, id: RecordId, played: number, withNeedle: boolean): Deck {
    const disc: Disc = RECORDS[id];
    const now = audio.currentTime;
    const cut = audio.createGain();
    cut.connect(target);
    const door = audio.createGain();
    door.connect(cut);
    const rise = audio.createGain();
    rise.connect(door);
    // All of it a little dull, and never quite in tune with itself
    const warm = audio.createBiquadFilter();
    warm.type = 'lowpass';
    warm.frequency.value = WARM_BELOW;
    warm.Q.value = 0;
    const wow = audio.createDelay(0.05);
    wow.delayTime.value = WOW.delay;
    const turn = audio.createOscillator();
    turn.frequency.value = WOW.rate;
    const lean = audio.createGain();
    lean.gain.value = WOW.depth;
    turn.connect(lean).connect(wow.delayTime);
    turn.start();
    const music = audio.createGain();
    music.gain.value = disc.level;
    music.connect(wow).connect(warm).connect(rise);
    const needle = audio.createGain();
    needle.connect(music);
    if (withNeedle) {
      needle.gain.setValueAtTime(0, now);
      needle.gain.setValueAtTime(0, now + NEEDLE_DOWN);
      needle.gain.linearRampToValueAtTime(1, now + NEEDLE_DOWN + 0.3);
    } else {
      rise.gain.setValueAtTime(0, now);
      rise.gain.linearRampToValueAtTime(1, now + RECORD_IN);
    }
    const lasting = [turn, ...playLayer(audio, needle, disc.surface, 0)];

    let round = Math.max(0, Math.floor(played / disc.seconds));
    let due = now - played + round * disc.seconds;
    let latest: AudioScheduledSourceNode[] = [];
    /** Every round that is due at `time`, without the notes it is too late for. The last one still rings; what was before it is over. */
    const plan = (sources: AudioScheduledSourceNode[], time: number): AudioScheduledSourceNode[] => {
      while (time >= due - PLAN_AHEAD) {
        const [from, nth, before] = [due, round, latest];
        latest = disc.notes(nth).filter(({ at }) => from + at >= time)
          .map((note) => playNote(audio, music, note, from, 7 * nth + Math.round(note.at * 20)).source);
        due += disc.seconds;
        round++;
        sources = [...lasting, ...before, ...latest];
      }
      return sources;
    };
    const timer = setInterval(() => {
      if (deck !== mine) return;
      try {
        mine.sources = plan(mine.sources, audio.currentTime);
      } catch {
        // It runs out, then.
      }
    }, PLAN_MS);
    const mine: Deck = { id, door, cut, sources: plan(lasting, now), timer };
    return mine;
  }

  /** Something that sounds, with a door of its own to shut it without a click. */
  interface Playing {
    readonly door: GainNode;
    readonly sources: readonly AudioScheduledSourceNode[];
    readonly weight: number;
    readonly began: number;
    /** When the last of its notes is over. */
    readonly ends: number;
    readonly level: GainNode;
    readonly volume: number;
  }

  function close(audio: AudioContext, { door, sources }: Pick<Playing, 'door' | 'sources'>, seconds: number): void {
    const from = audio.currentTime + AHEAD;
    door.gain.setValueAtTime(1, from);
    door.gain.linearRampToValueAtTime(0, from + seconds);
    for (const source of sources) source.stop(from + seconds + 0.02);
  }

  /** Makes room for one more sound of this weight. False: there is none, everything in the air matters more. */
  function makeRoom(audio: AudioContext, weight: number): boolean {
    const now = audio.currentTime;
    playing = playing.filter(({ ends }) => ends > now);
    if (playing.length < MAX_SOUNDS) return true;
    const least = playing.reduce((a, b) => (b.weight < a.weight ? b : a));
    if (least.weight > weight || (least.weight === weight && now - least.began < HEARD_AFTER)) return false;
    playing.splice(playing.indexOf(least), 1);
    close(audio, least, FADE);
    return true;
  }

  /** `now`: read once for the whole sound, because the clock moves on while its notes are being planned. `nth`: which sound of the evening it is. */
  function playNote(audio: AudioContext, target: AudioNode, note: Note, now: number, nth: number): { source: AudioScheduledSourceNode; end: number } {
    const { freq, to = freq, at, length, wave = 'sine', volume = 1, attack = 0.008, release } = note;
    const bent = 2 ** (((stray(nth) * 2 - 1) * STRAY_CENTS) / 1200);
    // What is struck together stays together
    const start = now + AHEAD + at + stray(nth, at * 7.3) * STRAY_SECONDS;
    const end = start + length;
    const { source, out } = wave === 'noise' ? hissAt(audio, freq * bent) : toneAt(audio, wave, freq * bent, to * bent, start, end);
    const gain = audio.createGain();
    // From nothing and back to nothing, otherwise every note clicks.
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + attack);
    if (release === undefined) gain.gain.exponentialRampToValueAtTime(volume * 0.002, end - 0.002);
    else gain.gain.setValueAtTime(volume, end - release);
    gain.gain.linearRampToValueAtTime(0, end);
    out.connect(gain).connect(target);
    if (wave === 'noise') (source as AudioBufferSourceNode).start(start, stray(nth, at) * (HISS_SECONDS - 1));
    else source.start(start);
    source.stop(end + 0.01);
    return { source, end };
  }

  interface Voice {
    readonly source: AudioScheduledSourceNode;
    readonly out: AudioNode;
  }

  function toneAt(audio: AudioContext, wave: OscillatorType, freq: number, to: number, start: number, end: number): Voice {
    const source = audio.createOscillator();
    source.type = wave;
    source.frequency.setValueAtTime(freq, start);
    if (to !== freq) source.frequency.exponentialRampToValueAtTime(to, end);
    return { source, out: source };
  }

  function hissAt(audio: AudioContext, freq: number): Voice {
    const source = audio.createBufferSource();
    source.buffer = noise(audio);
    source.loop = true;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    // Narrow enough to stay air; wider, it is a hissing tap.
    filter.Q.value = 1.8;
    // The band lets go only slowly; what is far above it is what makes hiss sharp
    const top = audio.createBiquadFilter();
    top.type = 'lowpass';
    top.frequency.value = freq * 1.6;
    return { source, out: source.connect(filter).connect(top) };
  }

  function play(name: SoundName, combo = 1, about: About = {}): void {
    if (muted || !context || !output || (inMeeting && !isSignal(name, about))) return;
    if (context.state !== 'running') {
      waiting = [...waiting.slice(-3), { name, combo, about, at: performance.now() }];
      return;
    }
    try {
      const { station, whose = 'own' } = about;
      const now = context.currentTime;
      const what = station === undefined ? name : `${name} ${station}`;
      if (now - (lastPlayed.get(what) ?? -Infinity) < REPEAT_GAP) return;
      const weight = weightOf(name, whose === 'own');
      if (!makeRoom(context, weight)) return;
      lastPlayed.set(what, now);
      const audio = context;
      const mine = weight === WHAT_WE_DO;
      const volume = LEVEL[name] * (whose === 'own' ? 1 : OTHERS) * CROWDED[mine ? 'own' : 'rest'][playing.length]! * (inMeeting ? MEETING : 1);
      if (mine) {
        for (const other of playing) if (other.weight < weight) other.level.gain.setTargetAtTime(other.volume * GIVE_WAY, now + AHEAD, 0.03);
      }
      const level = audio.createGain();
      level.gain.value = volume;
      const door = audio.createGain();
      level.connect(door).connect(output);
      const nth = ++count;
      const times = timesPlayed.get(name) ?? 0;
      timesPlayed.set(name, times + 1);
      const notes = SOUNDS[name]({ combo, station, nth: times });
      const voices = (inMeeting ? brief(notes) : notes).map((note) => playNote(audio, level, note, now, nth));
      playing.push({ door, level, volume, weight, began: now, sources: voices.map(({ source }) => source), ends: Math.max(...voices.map(({ end }) => end)) });
    } catch {
      // A lost audio device is no reason to stop the shift.
    }
  }

  function setMode(mode: SoundMode): void {
    const before = muted || inMeeting;
    muted = mode === 'off';
    inMeeting = mode === 'meeting';
    updateBed();
    updateDeck();
    // Whatever still rings belongs to the louder state
    if (!muted && !(inMeeting && !before)) return;
    waiting = [];
    if (!context) return;
    try {
      for (const sound of playing.splice(0)) close(context, sound, FADE);
    } catch {
      // Nothing left to silence.
    }
  }

  return {
    play, setMode,
    setMuted: (value) => setMode(value ? 'off' : 'on'),
    setVolume(level) {
      volume = Math.min(1, Math.max(0, level));
      try {
        // Glides from wherever it is, however often this is called.
        if (context) loudness?.gain.setTargetAtTime(volume, context.currentTime, 0.03);
      } catch {
        // The old volume, then.
      }
    },
    setAmbience(on, place = 'lighthouse') {
      ambience = on && Object.hasOwn(BEDS, place) ? place : null;
      updateBed();
    },
    setRecord(id, how = 'byHand') {
      if (id === record) return;
      record = id;
      isByHand = how === 'byHand';
      began = null;
      updateDeck();
    },
    hearRecord(isHere) {
      isHome = isHere;
      updateDeck();
    },
    record: () => record,
  };
}

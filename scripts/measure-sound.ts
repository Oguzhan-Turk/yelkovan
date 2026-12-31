/**
 * Renders the game's real synthesis code offline and prints what comes out, in numbers.
 *
 * How to run (Playwright is not a dependency; install it anywhere, with its own Chromium):
 *   PLAYWRIGHT_DIR=/some/dir/with/node_modules node scripts/measure-sound.ts [path/to/sound.ts] [volume]
 *     [--against path/to/older/sound.ts]  the same table for another version, and both side by side
 *     [--scenes]                          whole scenes as well (see sound-scenes.ts); not in Firefox
 *     [--only part-of-a-name]             these sounds alone; what is compared between sounds is then not checked
 *     [--wav some/dir]                    writes the scenes, and every sound once, as WAV files
 * ENGINE=webkit or ENGINE=firefox measures in another engine. Exits with 1 if a limit is broken.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { build, runnerImport } from 'vite';
import type { Timeline } from './sound-scenes.ts';

type About = { readonly station?: string; readonly whose?: 'own' | 'others'; readonly signal?: boolean };
type Cue = readonly [at: number, name: string, combo?: number, about?: About];
interface Scene {
  readonly name: string;
  readonly kind: 'shot' | 'quiet' | 'tick' | 'sea' | 'record' | 'mix' | 'meeting';
  readonly seconds: number;
  readonly cues: readonly Cue[];
  /** The place whose night is heard from the start. */
  readonly bed?: string;
  /** What the clock of the page lags behind the audio, seconds. */
  readonly lag?: number;
}

const SHOTS = ['fitted', 'lost', 'passed', 'thrownOut', 'bump', 'streakOut', 'owl', 'alarm', 'correct', 'wrong', 'timeout', 'rest', 'hour', 'chain', 'chainSolved', 'win', 'lose', 'foghorn', 'radio', 'lightOn', 'intro', 'pause', 'resume'];
/** What a right answer sounds like, by action; each is measured at the highest combo as well. */
const ACTIONS = ['didRestart', 'didRollback', 'didScale', 'didIgnore', 'didGull'];
const STATIONS = ['odeme', 'giris', 'ana-sayfa', 'arama', 'uygulama', 'bildirim', 'fener', 'duduk', 'jenerator', 'pompa', 'telsiz', 'iskele'];
const TICKS = ['press', 'tick', 'hurry'];
/** What the picture behind the menu answers with. Nobody waits for these, so they stay below everything that matters. */
const QUIET = ['doors', 'rideUp', 'rideDown', 'arrived', 'phone', 'ding', 'bell', 'grumble', 'beep', 'taken', 'streak', 'meow', 'purr', 'toot', 'lamp', 'squeak', 'plop'];
/** What the lantern finds, on the trial night (src/proto). As quiet as those. */
const SHOWS = ['showsStopped', 'showsNew', 'showsMuch', 'showsNothing'];
/** Shorter than this, in milliseconds, a beginning is a prick. */
const SHORTEST_ATTACK = 3;
/** What is left in a meeting: the signals, and what a moment of Ekip Gecesi borrows for one (src/ui/team/cues.ts). */
const MEETING = ['radio', 'chain', 'win', 'lose', 'hour', 'fitted', 'timeout', 'arrived', 'chainSolved'];
/** The longest one of them may last, in seconds. */
const BRIEF = 1;
const START = 0.2;
/** By now the sea is at its loudest. */
const HIGH_TIDE = 2.6;

const shot = (name: string, kind: Scene['kind'], combo = 1, label = name, about: About = {}): Scene => ({ name: label, kind, seconds: 3, cues: [[START, name, combo, about]] });
const briefly = (name: string, label: string, about: About = {}): Scene => ({ name: `meeting ${label}`, kind: 'meeting', seconds: 3, cues: [[0.05, 'mode:meeting'], [START, name, 1, { ...about, signal: true }]] });
const SCENES: readonly Scene[] = [
  ...SHOTS.map((name) => shot(name, 'shot')),
  ...STATIONS.map((station) => shot('alarm', 'shot', 1, `alarm ${station}`, { station })),
  shot('correct', 'shot', 5, 'correct x5'),
  ...ACTIONS.flatMap((name) => [shot(name, 'shot'), shot(name, 'shot', 5, `${name} x5`)]),
  ...[...QUIET, ...SHOWS].map((name) => shot(name, 'quiet')),
  ...['alarm', ...MEETING].map((name) => briefly(name, name)),
  ...STATIONS.map((station) => briefly('alarm', `alarm ${station}`, { station })),
  { name: 'all the quiet ones', kind: 'mix', seconds: 3, cues: QUIET.map((name): Cue => [START, name]) },
  ...TICKS.map((name) => shot(name, 'tick')),
  { name: 'sea', kind: 'sea', seconds: 11, cues: [], bed: 'lighthouse' },
  { name: 'office', kind: 'sea', seconds: 11, cues: [], bed: 'office' },
  // Twice round and into the third, with the seams; then off
  { name: 'the record at home', kind: 'record', seconds: 76, cues: [[START, 'record:on'], ...Array.from({ length: 70 }, (_, i): Cue => [i + 1, 'record:look']), [72, 'record:off']] },
  { name: 'sea, then office', kind: 'mix', seconds: 8, cues: [[3.04, 'office:on']], bed: 'lighthouse' },
  { name: 'sea on, off, on', kind: 'mix', seconds: 8, cues: [[3.04, 'sea:off'], [4, 'sea:on'], [6.97, 'sea:off']], bed: 'lighthouse' },
  { name: 'volume 1 > 0.45 > 1', kind: 'mix', seconds: 3, cues: [[START, 'foghorn'], [0.9, 'volume:0.45'], [1.5, 'volume:1']] },
  { name: 'foghorn+sea+alarm+timeout+wrong', kind: 'mix', seconds: 6, cues: [[HIGH_TIDE, 'foghorn'], [HIGH_TIDE + 0.1, 'alarm'], [HIGH_TIDE + 0.1, 'timeout'], [HIGH_TIDE + 0.1, 'wrong']], bed: 'lighthouse' },
  { name: 'foghorn+sea+correct x5', kind: 'mix', seconds: 6, cues: [[HIGH_TIDE, 'correct', 5], [HIGH_TIDE, 'foghorn']], bed: 'lighthouse' },
  ...ACTIONS.map((name): Scene => ({ name: `${name} x5+foghorn+sea`, kind: 'mix', seconds: 6, cues: [[HIGH_TIDE, name, 5], [HIGH_TIDE, 'foghorn']], bed: 'lighthouse' })),
  ...ACTIONS.map((name): Scene => ({ name: `${name} x5+chainSolved+alarm`, kind: 'mix', seconds: 3, cues: [[START, name, 5], [START, 'chainSolved'], [START, 'alarm']] })),
  { name: 'chain+3 alarms+correct x5', kind: 'mix', seconds: 3, cues: [[START, 'chain'], [START, 'alarm'], [START, 'alarm'], [START, 'alarm'], [START, 'correct', 5]] },
  { name: 'chain+3 alarms 60ms apart', kind: 'mix', seconds: 3, cues: [[START, 'chain'], [START, 'alarm'], [START + 0.06, 'alarm'], [START + 0.12, 'alarm'], [START + 0.12, 'correct', 5]] },
  { name: 'radio+sea+alarm', kind: 'mix', seconds: 5, cues: [[HIGH_TIDE, 'radio'], [HIGH_TIDE + 0.1, 'alarm']], bed: 'lighthouse' },
  { name: 'timeout x4+lose', kind: 'mix', seconds: 3, cues: [...Array.from({ length: 4 }, (): Cue => [START, 'timeout']), [START, 'lose']] },
  { name: 'everything at once', kind: 'mix', seconds: 6, cues: [...SHOTS, ...ACTIONS].map((name): Cue => [HIGH_TIDE, name, 5]), bed: 'lighthouse' },
  { name: 'press x20, 60ms apart', kind: 'mix', seconds: 3, cues: Array.from({ length: 20 }, (_, i): Cue => [START + i * 0.06, 'press']) },
  { name: 'six stations at once', kind: 'mix', seconds: 3, cues: STATIONS.slice(0, 6).map((station): Cue => [START, 'alarm', 1, { station }]) },
  { name: 'a floor, 80ms apart', kind: 'mix', seconds: 5, cues: Array.from({ length: 30 }, (_, i): Cue => [START + i * 0.08, i % 5 ? 'alarm' : 'didScale', 1, { station: STATIONS[i % 6]!, whose: i % 5 ? 'others' : 'own' }]) },
  ...['alarm', 'foghorn', 'lose'].map((name): Scene => ({ name: `${name}, clock 10ms late`, kind: 'mix', seconds: 3, cues: [[START, name]], lag: 0.01 })),
];

/** Runs in the page. Plays the scene through createSound and returns raw samples and note edges. */
async function render({ code, scene, volume }: { code: string; scene: Scene; volume: number }) {
  const { createSound } = await import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
  // The old version made its hiss with this: the same one every time
  let seed = 7;
  Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const rate = 48_000;
  const audio = new OfflineAudioContext(1, rate * scene.seconds, rate);
  const wakeUp = audio.resume.bind(audio);
  let elapsed = 0;
  Object.defineProperty(audio, 'state', { get: () => 'running' });
  Object.defineProperty(audio, 'currentTime', { get: () => Math.max(0, elapsed - (scene.lag ?? 0)) });
  const edges: number[] = [];
  /** From when to when each sound was in the air. */
  const sounds: { name: string; asked: number; from: number; to: number; cut?: number }[] = [];
  let current: (typeof sounds)[number] | null = null;
  for (const maker of ['createOscillator', 'createBufferSource'] as const) {
    const make = audio[maker].bind(audio) as () => AudioScheduledSourceNode;
    (audio as unknown as Record<string, unknown>)[maker] = () => {
      const source = make();
      const { start, stop } = source;
      const mine = current;
      let from = 0;
      source.start = (at = elapsed, ...rest: number[]) => {
        edges.push(at);
        from = at;
        if (mine) mine.from = Math.min(mine.from, at);
        (start as (...how: number[]) => void).call(source, at, ...rest);
      };
      source.stop = (at = elapsed) => {
        edges.push(at);
        if (mine) {
          // Cut short, every note is told so; otherwise the last one decides
          if (current !== mine) mine.cut = Math.max(at, from);
          else mine.to = Math.max(mine.to, at);
        }
        stop.call(source, at);
      };
      return source;
    };
  }
  // The clock of the page has nothing to do with that of a rendering
  let look = (): void => {};
  globalThis.setInterval = ((act: () => void) => { look = act; return 0; }) as unknown as typeof setInterval;
  const gestures = new EventTarget();
  const sound = createSound(gestures, new EventTarget(), () => audio, false);
  gestures.dispatchEvent(new Event('pointerdown'));
  sound.setVolume(volume);
  // Not in older versions, which --against may ask for
  sound.hearRecord?.(true);
  if (scene.bed) sound.setAmbience(true, scene.bed);
  const act = ([, name, combo, about]: Cue): void => {
    const [what, value] = name.split(':');
    if (what === 'sea' || what === 'office') sound.setAmbience(value === 'on', what === 'sea' ? 'lighthouse' : what);
    else if (what === 'record') value === 'look' ? look() : sound.setRecord(value === 'on' ? 'nightShift' : null);
    else if (what === 'mode') sound.setMode(value);
    else if (what === 'volume') { edges.push(elapsed); sound.setVolume(Number(value) * volume); }
    else {
      const mine = { name, asked: elapsed, from: Infinity, to: 0 };
      current = mine;
      sound.play(name, combo, about);
      current = null;
      if (mine.to > 0) sounds.push(mine);
    }
  };
  // A rendering can be paused only between two blocks of 128 samples, and only once at each
  const blockOf = (time: number): number => Math.ceil((time * rate) / 128);
  for (const block of new Set(scene.cues.map(([time]) => blockOf(time)))) {
    const due = scene.cues.filter(([time]) => blockOf(time) === block);
    const at = due[0]![0];
    // Firefox cannot pause an offline rendering; there everything is planned from the start.
    if (!audio.suspend) {
      elapsed = at;
      due.forEach(act);
    } else {
      void audio.suspend((block * 128 - 64) / rate).then(() => {
        elapsed = (block * 128) / rate;
        due.forEach(act);
        return wakeUp();
      });
    }
  }
  const bytes = new Uint8Array((await audio.startRendering()).getChannelData(0).slice().buffer);
  // As text, because a list of eight million numbers would never arrive
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { bytes: btoa(text), edges, rate, sounds: sounds.map(({ name, asked, from, to, cut }) => ({ name, asked, from, to: Math.min(to, cut ?? to) })) };
}

const db = (x: number): number => 20 * Math.log10(Math.max(x, 1e-9));
const rmsOf = (x: ArrayLike<number>, from = 0, to = x.length): number => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += x[i]! ** 2;
  return Math.sqrt(sum / Math.max(1, to - from));
};

function biquad(x: ArrayLike<number>, [b0, b1, b2, a1, a2]: readonly number[]): Float64Array {
  const y = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) {
    y[i] = b0! * x[i]! + b1! * (x[i - 1] ?? 0) + b2! * (x[i - 2] ?? 0) - a1! * (y[i - 1] ?? 0) - a2! * (y[i - 2] ?? 0);
  }
  return y;
}
/** The ear's weighting from ITU-R BS.1770, for 48 kHz. */
const earWeighted = (x: ArrayLike<number>): Float64Array =>
  biquad(biquad(x, [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]), [1, -2, 1, -1.99004745483398, 0.99007225036621]);

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j]!, re[i]!]; [im[i], im[j]] = [im[j]!, im[i]!]; }
  }
  for (let size = 2; size <= n; size *= 2) {
    for (let k = 0; k < size / 2; k++) {
      const c = Math.cos((-2 * Math.PI * k) / size), s = Math.sin((-2 * Math.PI * k) / size);
      for (let i = k; i < n; i += size) {
        const j = i + size / 2;
        const r = re[j]! * c - im[j]! * s, m = re[j]! * s + im[j]! * c;
        re[j] = re[i]! - r; im[j] = im[i]! - m; re[i]! += r; im[i]! += m;
      }
    }
  }
}

function shares(x: ArrayLike<number>, rate: number): { below80: number; above4k: number; centroid: number } {
  const n = 2 ** Math.ceil(Math.log2(x.length));
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < x.length; i++) re[i] = x[i]!;
  fft(re, im);
  let all = 0, low = 0, high = 0, weight = 0, moment = 0;
  for (let i = 1; i < n / 2; i++) {
    const power = re[i]! ** 2 + im[i]! ** 2, freq = (i * rate) / n;
    all += power;
    weight += Math.sqrt(power);
    moment += freq * Math.sqrt(power);
    if (freq < 80) low += power;
    if (freq > 4000) high += power;
  }
  return { below80: (100 * low) / all, above4k: (100 * high) / all, centroid: moment / weight };
}

/**
 * A click is a jump between two samples at the edge of a note that the wave around it does
 * not make by itself. Returns the worst such jump and how many times its surroundings it is.
 */
function worstEdge(x: ArrayLike<number>, edges: readonly number[], rate: number): { step: number; ratio: number } {
  const steepest = (from: number, to: number): number => {
    let most = 0;
    for (let i = Math.max(1, Math.round(from * rate)); i < Math.min(x.length, to * rate); i++) most = Math.max(most, Math.abs(x[i]! - x[i - 1]!));
    return most;
  };
  let worst = { step: 0, ratio: 0 };
  for (const at of edges) {
    // Filters may bring an edge out a little later than planned.
    const step = steepest(at - 0.001, at + 0.008);
    const around = Math.max(steepest(at - 0.014, at - 0.001), steepest(at + 0.008, at + 0.021), 1e-4);
    if (step > 0.002 && step / around > worst.ratio) worst = { step, ratio: step / around };
  }
  return worst;
}

/** Milliseconds from a tenth to nine tenths of the loudest point of the first stroke. */
function attackOf(x: Float32Array, rate: number): number {
  const window = Math.round(rate * 0.002);
  const envelope = new Float32Array(x.length);
  for (let i = window; i < x.length; i++) {
    let most = 0;
    for (let j = i - window; j <= i; j++) most = Math.max(most, Math.abs(x[j]!));
    envelope[i] = most;
  }
  const loudest = envelope.reduce((a, b) => Math.max(a, b), 0);
  const from = envelope.findIndex((e) => e > loudest / 10);
  const first = envelope.subarray(from, from + Math.round(rate * 0.06)).reduce((a, b) => Math.max(a, b), 0);
  const begin = envelope.findIndex((e) => e > first / 10);
  return ((envelope.findIndex((e) => e > first * 0.9) - begin) / rate) * 1000;
}

function measure(samples: Float32Array, edges: readonly number[], rate: number) {
  const block = rate / 100;
  const blocks = Array.from({ length: Math.floor(samples.length / block) }, (_, i) => rmsOf(samples, i * block, (i + 1) * block));
  const gate = Math.max(...blocks) / 30;
  // Only while it sounds, or a short sound would count as a quiet one.
  const active = Math.sqrt(blocks.filter((b) => b > gate).reduce((sum, b) => sum + b * b, 0) / blocks.filter((b) => b > gate).length);
  const heard = earWeighted(samples);
  let loud = 0;
  for (let i = 0; i + 10 * block <= heard.length; i += block) loud = Math.max(loud, rmsOf(heard, i, i + 10 * block));
  const peak = samples.reduce((most, s) => Math.max(most, Math.abs(s)), 0);
  const seconds = (blocks.filter((b) => b > gate).length * block) / rate;
  return { peak, rms: db(active), loud: db(loud), crest: db(peak) - db(active), seconds, attack: attackOf(samples, rate), ...shares(samples, rate), edge: worstEdge(samples, edges, rate) };
}

// --- Whole scenes --------------------------------------------------------------------

/** Loudness of stretches of this many seconds, in LUFS (ITU-R BS.1770, one channel). */
function loudnessOf(heard: Float64Array, rate: number, seconds: number, step: number): number[] {
  const out: number[] = [];
  for (let i = 0; i + seconds * rate <= heard.length; i += step * rate) out.push(-0.691 + db(rmsOf(heard, Math.round(i), Math.round(i + seconds * rate))));
  return out;
}
const mean = (list: readonly number[]): number => -0.691 + 10 * Math.log10(list.reduce((sum, l) => sum + 10 ** ((l + 0.691) / 10), 0) / list.length);
function gated(list: readonly number[], below: number): number[] {
  const loud = list.filter((l) => l > -70);
  const gate = mean(loud) - below;
  return loud.filter((l) => l > gate);
}

const BANDS = 72;
/** What the first third of a second of a sound is made of, in semitones from 100 Hz. */
function printOf(x: Float32Array, from: number, rate: number): number[] {
  const n = 16_384, length = Math.round(rate * 0.3);
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < length; i++) re[i] = (x[from + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length));
  fft(re, im);
  const bands = new Array<number>(BANDS).fill(0);
  for (let i = 1; i < n / 2; i++) {
    const band = Math.round(12 * Math.log2((i * rate) / n / 100));
    if (band >= 0 && band < BANDS) bands[band]! += re[i]! ** 2 + im[i]! ** 2;
  }
  const size = Math.hypot(...bands.map(Math.sqrt)) || 1;
  return bands.map((b) => Math.sqrt(b) / size);
}

type Rendered = Awaited<ReturnType<typeof hearIt>>;
function measureScene(full: Rendered, dry: Rendered, seconds: number) {
  const { samples, rate } = full;
  const heard = earWeighted(samples);
  const momentary = gated(loudnessOf(heard, rate, 0.4, 0.1), 10);
  const short = gated(loudnessOf(heard, rate, 3, 1), 20).sort((a, b) => a - b);
  const peak = samples.reduce((most, s) => Math.max(most, Math.abs(s)), 0);
  const overlap = Math.max(...dry.sounds.map(({ from }) => dry.sounds.filter((s) => s.from <= from && from < s.to).length));
  const block = rate / 20;
  let sounding = 0, blocks = 0;
  for (let i = 0; i + block <= dry.samples.length; i += block, blocks++) if (db(rmsOf(dry.samples, i, i + block)) > -60) sounding++;
  const prints = dry.sounds.map(({ from, name }) => ({ from, name, print: printOf(dry.samples, Math.round(from * rate), rate) }));
  const again = prints.filter((one) => prints.some((other) => other.from < one.from - 0.05 && other.from > one.from - 10 && one.print.reduce((sum, p, i) => sum + p * other.print[i]!, 0) > 0.95));
  const alarms = (list: typeof prints): number => list.filter(({ name }) => name === 'alarm').length;
  return {
    'peak': peak.toFixed(2),
    'integrated loudness, LUFS': mean(momentary).toFixed(1),
    'loudness range, LU (3 s, 10th to 95th percentile)': (short[Math.floor(short.length * 0.95)]! - short[Math.floor(short.length * 0.1)]!).toFixed(1),
    'crest, dB': (db(peak) - db(rmsOf(samples))).toFixed(1),
    'spectral centroid, Hz (without the ambience)': shares(dry.samples, rate).centroid.toFixed(0),
    'sounds played': String(dry.sounds.length),
    'sounds in the air at the worst moment': String(overlap),
    'share of the time with a sound (above -60 dBFS)': `${((100 * sounding) / blocks).toFixed(0)}%`,
    'repetition: heard already in the last 10 s': `${((100 * again.length) / prints.length).toFixed(0)}%`,
    '  of the alarms alone': alarms(prints) ? `${((100 * alarms(again)) / alarms(prints)).toFixed(0)}%` : '-',
    'repeats per minute': ((60 * again.length) / seconds).toFixed(1),
  };
}

/** 16 bits, one channel. */
function wav(samples: Float32Array, rate: number): Buffer {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + samples.length * 2, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2));
  return out;
}

// --- Running it ----------------------------------------------------------------------

/** A version of the sound with all it imports, as one module. */
async function bundle(file: string): Promise<string> {
  const made = await build({ configFile: false, logLevel: 'error', build: { write: false, minify: false, lib: { entry: resolve(file), formats: ['es'], fileName: 'sound' } } });
  const [first] = Array.isArray(made) ? made : [made];
  if (!first || !('output' in first)) throw new Error(`Nothing came of ${file}`);
  return first.output[0].code;
}

const { values: options, positionals } = parseArgs({ allowPositionals: true, options: { against: { type: 'string' }, only: { type: 'string' }, scenes: { type: 'boolean' }, wav: { type: 'string' } } });
const [file = join(import.meta.dirname, '../src/ui/sound.ts'), volume = '1'] = positionals;
/** What a player who has changed nothing hears: VOLUME_LEVEL.full in src/ui/volume.ts. */
const USUAL_VOLUME = 0.7;
const engine = process.env.ENGINE ?? 'chromium';
const playwright = createRequire(join(resolve(process.env.PLAYWRIGHT_DIR ?? '.'), 'x.js'))('playwright');
const code = await bundle(file);
const oldCode = options.against ? await bundle(options.against) : null;
// Nothing is played on the machine, but a browser that could would keep its audio service busy
const quiet = { chromium: { args: ['--mute-audio'] }, firefox: { firefoxUserPrefs: { 'media.volume_scale': '0.0' } } }[engine] ?? {};
const browser = await playwright[engine].launch(quiet);

async function hearIt(version: string, scene: Pick<Scene, 'seconds' | 'cues'> & Partial<Scene>, level = Number(volume)) {
  const page = await browser.newPage();
  try {
    const { bytes, ...rest } = await page.evaluate(render, { code: version, scene: { name: '', kind: 'mix' as const, ...scene }, volume: level }) as Awaited<ReturnType<typeof render>>;
    const raw = Buffer.from(bytes, 'base64');
    return { samples: new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), ...rest };
  } finally {
    await page.close();
  }
}

const broken: string[] = [];

/** One line for each sound; with limits only for the version that is to keep them. */
async function table(version: string, limits: boolean): Promise<Map<string, ReturnType<typeof measure>>> {
  const found = new Map<string, ReturnType<typeof measure>>();
  const loudness: number[] = [];
  console.log('| sound | peak | >1.0 | RMS dBFS | crest dB | loudest 100 ms, ear-weighted | below 80 Hz | above 4 kHz | centroid Hz | attack ms | length s | worst edge (x surroundings) |');
  console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const scene of SCENES) {
    if (options.only && !scene.name.includes(options.only)) continue;
    // Not in the older version
    if (!limits && (scene.name === 'hurry' || scene.name.startsWith('alarm ') || scene.kind === 'meeting' || scene.name.includes('office'))) continue;
    const { samples, edges, rate } = await hearIt(version, scene);
    const m = measure(samples, edges, rate);
    if (options.only && options.wav) writeFileSync(join(options.wav, `${scene.name.replaceAll(' ', '-')}.wav`), wav(samples, rate));
    found.set(scene.name, m);
    console.log(`| ${[scene.name, m.peak.toFixed(3), m.peak > 1 ? 'YES' : 'no', m.rms.toFixed(1), m.crest.toFixed(1), m.loud.toFixed(1), `${m.below80.toFixed(1)}%`, `${m.above4k.toFixed(1)}%`, m.centroid.toFixed(0), m.attack.toFixed(1), m.seconds.toFixed(2), m.edge.step ? `${m.edge.step.toFixed(3)} (${m.edge.ratio.toFixed(1)}x)` : 'none'].join(' | ')} |`);
    if (!limits) continue;
    if (m.peak > 0.9) broken.push(`${scene.name}: peak ${m.peak.toFixed(2)}`);
    // A light switch is supposed to click.
    if (m.edge.ratio > 3 && scene.name !== 'lightOn') broken.push(`${scene.name}: click`);
    if (m.below80 > 5) broken.push(`${scene.name}: sub-bass ${m.below80.toFixed(0)}%`);
    if (!['sea', 'record', 'mix'].includes(scene.kind) && m.attack < SHORTEST_ATTACK && scene.name !== 'lightOn') broken.push(`${scene.name}: hard onset, ${m.attack.toFixed(1)} ms`);
    if (scene.kind === 'shot') loudness.push(m.rms);
    if (scene.kind === 'meeting') {
      const usual = found.get(scene.name.slice('meeting '.length));
      if (m.seconds > BRIEF) broken.push(`${scene.name}: ${m.seconds.toFixed(2)} s`);
      if (usual && m.loud > usual.loud - 4) broken.push(`${scene.name}: only ${(usual.loud - m.loud).toFixed(1)} dB quieter than usual`);
      // Not against its usual level: a long chord loses more of itself than a ping. What counts is that none goes under
      const alarm = found.get('meeting alarm');
      if (alarm && m.loud < alarm.loud - 5) broken.push(`${scene.name}: ${(alarm.loud - m.loud).toFixed(1)} dB below the alarm of a meeting`);
    }
    if (scene.kind === 'quiet' && m.rms > Math.min(...loudness) - 1) broken.push(`${scene.name}: not quieter than the sounds of the game`);
    if (scene.kind === 'quiet' && m.rms < Math.min(...loudness) - 14) broken.push(`${scene.name}: too quiet to be heard`);
    if (scene.kind === 'record') {
      console.log(`| (${scene.name}: ${mean(gated(loudnessOf(earWeighted(samples), rate, 0.4, 0.1), 10)).toFixed(1)} LUFS, loudest 100 ms ${m.loud.toFixed(1)}) |`);
      if (m.rms > Math.min(...loudness) - 6) broken.push(`${scene.name}: less than 6 dB below the quietest sound of the game`);
    }
    if (scene.kind === 'sea' && m.rms > Math.min(...loudness) - 10) broken.push(`${scene.name}: less than 10 dB below the quietest sound`);
  }
  const spread = Math.max(...loudness) - Math.min(...loudness);
  if (limits && !options.only) {
    console.log(`\nOne-shot sounds span ${spread.toFixed(1)} dB RMS (limit 6).`);
    if (spread > 6) broken.push('one-shot sounds differ too much');
  }
  return found;
}

async function scenes(): Promise<void> {
  const { module } = await runnerImport<{ timelines(): Timeline[] }>(join(import.meta.dirname, 'sound-scenes.ts'), { configFile: false, logLevel: 'error' });
  const versions = [...(oldCode ? [['old', oldCode] as const] : []), ['new', code] as const];
  if (options.wav) mkdirSync(options.wav, { recursive: true });
  const save = (name: string, { samples, rate }: Rendered): void => { if (options.wav) writeFileSync(join(options.wav, name), wav(samples, rate)); };
  for (const { name, seconds, cues, bed } of module.timelines()) {
    const columns: Record<string, string>[] = [];
    for (const [age, version] of versions) {
      // The older version had no last seconds, and only one place with a sound of its own
      const own = cues.filter((c) => age === 'new' || c.name !== 'hurry').map((c): Cue => [c.at, c.name, c.combo, c.about ?? {}]);
      const ground = age === 'new' || bed === 'lighthouse' ? bed : undefined;
      const dry = await hearIt(version, { seconds, cues: own }, USUAL_VOLUME);
      const full = ground ? await hearIt(version, { seconds, cues: own, bed: ground }, USUAL_VOLUME) : dry;
      save(`${age}-${name}.wav`, full);
      const m = measureScene(full, dry, seconds);
      columns.push(m);
      if (age === 'new' && Number(m.peak) > 0.9) broken.push(`${name}: peak ${m.peak}`);
      if (age === 'new' && Number(m['sounds in the air at the worst moment']) > 4) broken.push(`${name}: a crowd`);
    }
    console.log(`\n| ${name}, ${seconds.toFixed(0)} s | ${versions.map(([age]) => age).join(' | ')} |\n|---|${versions.map(() => '---|').join('')}`);
    for (const row of Object.keys(columns[0]!)) console.log(`| ${row} | ${columns.map((c) => c[row]).join(' | ')} |`);
  }
  if (options.wav) save('new-record.wav', await hearIt(code, SCENES.find(({ kind }) => kind === 'record')!, USUAL_VOLUME));
  let at = 0.5;
  const all = SCENES.filter(({ kind }) => kind !== 'sea' && kind !== 'mix' && kind !== 'meeting').map(({ cues: [cue] }): Cue => {
    const [, name, combo, about] = cue!;
    const now = at;
    at += lengths.get(name)! + 1;
    return [now, name, combo, about];
  });
  if (options.wav) save('new-all.wav', await hearIt(code, { seconds: at, cues: all }, USUAL_VOLUME));
}

const lengths = new Map<string, number>();
try {
  const now = await table(code, true);
  for (const [name, { seconds }] of now) lengths.set(name.split(' ')[0]!, Math.max(seconds + (name === 'foghorn' ? 0.5 : 0), lengths.get(name.split(' ')[0]!) ?? 0));
  if (oldCode) {
    console.log(`\nThe older version, ${options.against}:\n`);
    const before = await table(oldCode, false);
    const both = [...before.keys()].filter((name) => SCENES.some((s) => s.name === name && s.kind !== 'mix' && s.kind !== 'sea' && s.kind !== 'meeting'));
    const average = (of: Map<string, ReturnType<typeof measure>>, what: 'centroid' | 'attack' | 'above4k'): string => (both.reduce((sum, name) => sum + of.get(name)![what], 0) / both.length).toFixed(1);
    console.log(`\nOver ${both.length} sounds, old and new: centroid ${average(before, 'centroid')} and ${average(now, 'centroid')} Hz, above 4 kHz ${average(before, 'above4k')} and ${average(now, 'above4k')}%, attack ${average(before, 'attack')} and ${average(now, 'attack')} ms.`);
  }
  if ((options.scenes || options.wav) && !options.only) await scenes();
} finally {
  await browser.close();
}
console.log(broken.length ? `\nBroken limits:\n- ${broken.join('\n- ')}` : '\nAll limits hold.');
process.exitCode = broken.length ? 1 : 0;

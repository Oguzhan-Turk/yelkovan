import { CONFIG, nightsSurvived, type NightRun, type Series } from '../engine';
import { SETTING_IDS, type SettingId } from '../settings';
import { dailySeed, hash32 } from './daily';
import { LOOKS, type Look } from './look';
import { isTitleId, type TitleId } from './titles';
import { decodeWear, encodeWear, isCode, type Wear } from './wardrobe';

/** Whoever made the link. Nothing in a link is verified: links are for friends. */
interface Sender {
  /** Already cleaned; may be empty. Still text from a stranger: never render it as HTML. */
  readonly name: string;
  readonly look: Look;
  /** What else they had on; missing in links from before the wardrobe, and when nothing was chosen. */
  readonly wear?: Wear;
  readonly title: TitleId | null;
}

/** One night: a daily shift. */
export interface DailyChallenge extends Sender {
  readonly kind: 'daily';
  readonly day: number;
  readonly score: number;
  readonly clockMinutes: number;
  /** Thousandths of a percent. */
  readonly meter: number;
  /** Points at the end of each hour, without a surprise bonus. */
  readonly hourlyScores: readonly number[];
}

/** A whole run of nights. */
export interface SeriesChallenge extends Sender {
  readonly kind: 'series';
  readonly setting: SettingId;
  readonly seed: number;
  /** Nights seen through to the morning. */
  readonly survived: number;
  /** Points of each night; the last one is where they fell. */
  readonly nightScores: readonly number[];
  /** Numbers of the nights they walked out of, in order. */
  readonly abandoned: readonly number[];
}

export type Challenge = DailyChallenge | SeriesChallenge;

/** The lighthouse, passed on by somebody who has finished its story. */
export interface Handover {
  readonly kind: 'handover';
  /** Their last line in the logbook. Cleaned, but text from a stranger: never render it as HTML. */
  readonly line: string;
  /** May be empty. */
  readonly name: string;
  /** Which keeper they were, from 1. */
  readonly n: number;
}

/** Everything a link can carry. */
export type Link = Challenge | Handover;

export type Decoded =
  | { readonly status: 'ok'; readonly challenge: Link }
  /** No fragment at all. */
  | { readonly status: 'none' }
  /** Made by another version of the game. */
  | { readonly status: 'version' }
  | { readonly status: 'broken' };

const VERSION = 2;
export const MAX_NAME_LENGTH = 12;
export const MAX_LINE_LENGTH = 80;
export const MAX_KEEPERS = 9999;
const MAX_FRAGMENT_LENGTH = 6000;
const MAX_NIGHT_SCORE = 1_000_000;
const MAX_NIGHTS = 400;

/** Makes a stranger's text safe to show: one line, no invisible or direction-changing characters. */
function cleanText(raw: string, maxLength: number): string {
  // U+2800 is an empty braille cell: officially a symbol, visibly nothing.
  const visible = raw
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(/[\p{C}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/gu, '')
    .replace(/ +/g, ' ')
    .trim();
  // By code point, so an emoji is never cut in half.
  return [...visible].slice(0, maxLength).join('').trim();
}

export const cleanName = (raw: string): string => cleanText(raw, MAX_NAME_LENGTH);
export const cleanLine = (raw: string): string => cleanText(raw, MAX_LINE_LENGTH);
/** Anything that cannot be the number of a keeper counts as the first. */
export const keeperNumber = (value: unknown): number => (isInt(value, 1, MAX_KEEPERS) ? value : 1);

// --- Fields ------------------------------------------------------------------

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

const NOTHING_WORN = encodeWear();

/** The number of the hoodie; with anything else on, a text that begins with it. */
function packOutfit({ look, wear }: Sender): number | string {
  const code = encodeWear(wear);
  return code === NOTHING_WORN ? LOOKS.indexOf(look) : `${LOOKS.indexOf(look)}${code}`;
}

/** A hoodie of a later version becomes the usual one. */
function unpackOutfit(packed: unknown): Pick<Sender, 'look' | 'wear'> | null {
  if (isInt(packed, 0, 99)) return { look: LOOKS[packed] ?? LOOKS[0] };
  const [, look, code] = (typeof packed === 'string' && /^(\d)(\d+)$/.exec(packed)) || [];
  return !isCode(code) ? null : { look: LOOKS[Number(look)] ?? LOOKS[0], wear: decodeWear(code) };
}

const packSender = (sender: Sender): unknown[] => [cleanName(sender.name), packOutfit(sender), sender.title];

function unpackSender([name, packed, title]: readonly unknown[]): Sender | null {
  const outfit = unpackOutfit(packed);
  if (typeof name !== 'string' || !outfit) return null;
  return { name: cleanName(name), ...outfit, title: isTitleId(title) ? title : null };
}

/** Reads and writes one kind of link. `unpack` gets fields from anyone, so it checks every one. */
interface Kind<C extends Link> {
  readonly pack: (challenge: C) => readonly unknown[];
  /** null: damaged. 'version': made by a game that knows more than this one. */
  readonly unpack: (fields: readonly unknown[]) => C | null | 'version';
}

const daily: Kind<DailyChallenge> = {
  pack: (c) => [c.day, c.score, c.clockMinutes, c.meter, c.hourlyScores, ...packSender(c)],
  unpack: (fields) => {
    const [day, score, clockMinutes, meter, hourly, ...rest] = fields;
    const { max, floor } = CONFIG.meter;
    const sender = unpackSender(rest);
    if (!sender || fields.length !== 8) return null;
    if (!isInt(day, -100_000, 100_000) || !isInt(score, 0, MAX_NIGHT_SCORE)) return null;
    if (!isInt(clockMinutes, 0, CONFIG.hoursPerNight * 60) || !isInt(meter, floor - 2000, max)) return null;
    if (!Array.isArray(hourly) || hourly.length !== CONFIG.hoursPerNight) return null;
    const hourlyScores: number[] = [];
    for (const value of hourly as unknown[]) {
      if (!isInt(value, hourlyScores.at(-1) ?? 0, score)) return null;
      hourlyScores.push(value);
    }
    // The score may be higher than the last hour by a surprise bonus, and no more.
    if (score > Math.round(hourlyScores.at(-1)! * (1 + CONFIG.score.surpriseBonus)) + 1) return null;
    return { kind: 'daily', day, score, clockMinutes, meter, hourlyScores, ...sender };
  },
};

/** The last night is the one they fell in, unless they walked out of that one too. */
const countSurvived = (nightScores: readonly number[], abandoned: readonly number[]): number =>
  nightScores.length - abandoned.length - (abandoned.includes(nightScores.length) ? 0 : 1);

const series: Kind<SeriesChallenge> = {
  pack: (c) => [c.setting, c.seed, c.nightScores, c.abandoned, ...packSender(c)],
  unpack: (fields) => {
    const [setting, seed, scores, walkedOut, ...rest] = fields;
    const sender = unpackSender(rest);
    if (!sender || fields.length !== 7 || typeof setting !== 'string') return null;
    const place = SETTING_IDS.find((id) => id === setting);
    if (!place) return 'version';
    if (!isInt(seed, 0, 0xffffffff)) return null;
    if (!Array.isArray(scores) || scores.length < 1 || scores.length > MAX_NIGHTS) return null;
    if (!(scores as unknown[]).every((s) => isInt(s, 0, MAX_NIGHT_SCORE))) return null;
    if (!Array.isArray(walkedOut) || walkedOut.length > scores.length) return null;
    const abandoned: number[] = [];
    for (const night of walkedOut as unknown[]) {
      if (!isInt(night, (abandoned.at(-1) ?? 0) + 1, scores.length)) return null;
      abandoned.push(night);
    }
    const nightScores = scores as number[];
    return { kind: 'series', setting: place, seed, survived: countSurvived(nightScores, abandoned), nightScores, abandoned, ...sender };
  },
};

const handover: Kind<Handover> = {
  pack: (c) => [cleanLine(c.line), cleanName(c.name), keeperNumber(c.n)],
  unpack: (fields) => {
    const [line, name, n] = fields;
    if (fields.length !== 3 || typeof line !== 'string' || typeof name !== 'string') return null;
    const cleaned = cleanLine(line);
    // Without a line there is nothing to hand over
    return cleaned === '' ? null : { kind: 'handover', line: cleaned, name: cleanName(name), n: keeperNumber(n) };
  },
};

/** Add a kind of link here. Older games answer an unknown kind with 'version'. */
const KINDS = { daily, series, handover } as const;

// --- Link --------------------------------------------------------------------

export const checksum = (text: string): string => hash32(text).toString(36).padStart(7, '0');

export const toBase64Url = (text: string): string => bytesToBase64Url(new TextEncoder().encode(text));

export function bytesToBase64Url(bytes: Uint8Array): string {
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export const fromBase64Url = (text: string): string => new TextDecoder('utf-8', { fatal: true }).decode(base64UrlToBytes(text));

export const base64UrlToBytes = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/** Fragment without the leading '#': `m<version>.<payload>.<checksum>`. */
export function encodeChallenge(challenge: Link): string {
  const { pack } = KINDS[challenge.kind] as Kind<Link>;
  const payload = toBase64Url(JSON.stringify([challenge.kind, ...pack(challenge)]));
  return `m${VERSION}.${payload}.${checksum(payload)}`;
}

/** Identifies one exact link, to recognise it later. */
export function challengeId(challenge: Link): string {
  return encodeChallenge(challenge).split('.')[2]!;
}

/**
 * Reads a URL fragment, with or without '#'. Never throws, whatever is in there. The game
 * uses fragments for nothing else, so one it cannot read is a damaged link.
 */
export function decodeChallenge(fragment: string): Decoded {
  const text = fragment.replace(/^#/, '');
  if (text === '') return { status: 'none' };
  const version = /^m(\d{1,4})\./.exec(text);
  if (!version) return { status: 'broken' };
  if (Number(version[1]) !== VERSION) return { status: 'version' };
  if (text.length > MAX_FRAGMENT_LENGTH) return { status: 'broken' };
  // Whatever a chat app glued to the end of the link, like a full stop, is ignored.
  const match = /^m\d+\.([\w-]+)\.([0-9a-z]{7})(?![0-9a-z])/.exec(text);
  if (!match || checksum(match[1]!) !== match[2]) return { status: 'broken' };
  try {
    // The checksum only catches accidents; anyone can craft a valid one.
    const data: unknown = JSON.parse(fromBase64Url(match[1]!));
    if (!Array.isArray(data) || typeof data[0] !== 'string') return { status: 'broken' };
    const [kind, ...fields] = data as [string, ...unknown[]];
    if (!Object.hasOwn(KINDS, kind)) return { status: 'version' };
    const challenge = KINDS[kind as keyof typeof KINDS].unpack(fields);
    if (challenge === 'version') return { status: 'version' };
    return challenge ? { status: 'ok', challenge } : { status: 'broken' };
  } catch {
    return { status: 'broken' };
  }
}

// --- Making and comparing ------------------------------------------------------

export function dailyChallenge(run: NightRun, day: number, sender: Sender): DailyChallenge {
  const { score, clockMinutes, meter, hourlyScores } = run;
  return { kind: 'daily', day, score, clockMinutes, meter, hourlyScores, ...sender, name: cleanName(sender.name) };
}

/** Only for a series that is over. */
export function seriesChallenge(setting: SettingId, series: Series, sender: Sender): SeriesChallenge {
  return {
    kind: 'series', setting, seed: series.seed, survived: nightsSurvived(series),
    nightScores: series.nights.map((n) => n.score),
    abandoned: series.nights.flatMap((n, i) => (n.abandoned ? [i + 1] : [])), ...sender, name: cleanName(sender.name),
  };
}

export const seedOf = (challenge: Challenge): number =>
  challenge.kind === 'daily' ? dailySeed(challenge.day) : challenge.seed;

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

export function totalScore(challenge: Challenge): number {
  return challenge.kind === 'daily' ? challenge.score : sum(challenge.nightScores);
}

/** The rival's score at a moment of a daily shift, assuming they earned evenly within an hour. */
export function rivalScoreAt(
  { hourlyScores, clockMinutes }: DailyChallenge,
  elapsedSeconds: number,
  secondsPerHour = CONFIG.secondsPerHour,
): number {
  // They stopped scoring when they fell, so squeeze their last hour into the time they had.
  const lastedHours = Math.max(clockMinutes / 60, 1 / 60);
  const at = Math.min(elapsedSeconds / secondsPerHour, lastedHours);
  const hour = Math.min(hourlyScores.length - 1, Math.floor(at));
  const from = hour === 0 ? 0 : hourlyScores[hour - 1]!;
  const to = hourlyScores[hour]!;
  const span = Math.min(1, lastedHours - hour);
  return Math.round(from + (to - from) * (span > 0 ? Math.min(1, (at - hour) / span) : 1));
}

/**
 * How a player stands against a series rival during a night. Everything counts nights held
 * out, never night numbers, because that is what decides the series.
 */
export interface Standing {
  /**
   *   chasing:  the rival held out longer than this so far; tonight cannot settle it
   *   decisive: level on nights, so seeing the morning means passing them
   *   passed:   already ahead, whatever happens
   */
  readonly state: 'chasing' | 'decisive' | 'passed';
  /** Chasing: the rival's points at the morning this night leads to. Otherwise all their points. */
  readonly total: number;
}

/** `survived`: nights the player has held out before tonight. */
export function standingAgainst(rival: SeriesChallenge, survived: number): Standing {
  if (survived > rival.survived) return { state: 'passed', total: totalScore(rival) };
  if (survived === rival.survived) return { state: 'decisive', total: totalScore(rival) };
  return { state: 'chasing', total: totalAtMorning(rival, survived + 1) };
}

/** The rival's points on the morning after the given number of nights held out. */
export function totalAtMorning({ nightScores, abandoned }: SeriesChallenge, held: number): number {
  let total = 0;
  let left = held;
  for (const [i, score] of nightScores.entries()) {
    if (left === 0) break;
    total += score;
    if (!abandoned.includes(i + 1)) left -= 1;
  }
  return total;
}

export type Verdict = 'win' | 'loss' | 'tie';

export function compareRuns(mine: number, theirs: number): Verdict {
  return mine > theirs ? 'win' : mine < theirs ? 'loss' : 'tie';
}

/** Nights decide a series; points only when those are equal. */
export function compareSeries(mine: Pick<SeriesChallenge, 'survived' | 'nightScores'>, theirs: SeriesChallenge): Verdict {
  if (mine.survived !== theirs.survived) return compareRuns(mine.survived, theirs.survived);
  return compareRuns(sum(mine.nightScores), sum(theirs.nightScores));
}

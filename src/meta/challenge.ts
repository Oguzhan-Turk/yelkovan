import { CONFIG, TEAMS, type Run, type Team } from '../engine';
import { dailySeed, hash32 } from './daily';
import { isTitleId, type TitleId } from './titles';

/** A finished shift, as carried by a challenge link. Not verified: links are for friends. */
export interface Challenge {
  readonly seed: number;
  /** Number of the daily shift it was played on, if it was one. */
  readonly day: number | null;
  readonly role: Team;
  /** Already cleaned; may be empty. Still text from a stranger: never render it as HTML. */
  readonly name: string;
  readonly score: number;
  readonly clockMinutes: number;
  /** Thousandths of a percent. */
  readonly uptime: number;
  /** Cumulative score at the end of each hour. */
  readonly hourlyScores: readonly number[];
  readonly title: TitleId | null;
}

export type Decoded =
  | { readonly status: 'ok'; readonly challenge: Challenge }
  /** No challenge in the link at all. */
  | { readonly status: 'none' }
  /** Made by another version of the game. */
  | { readonly status: 'version' }
  | { readonly status: 'broken' };

const VERSION = 1;
export const MAX_NAME_LENGTH = 12;
const MAX_FRAGMENT_LENGTH = 1000;
const MAX_SCORE = 1_000_000;

/** Makes a nickname safe to show: one line, no invisible or direction-changing characters. */
export function cleanName(raw: string): string {
  const visible = raw.normalize('NFC').replace(/\s+/g, ' ').replace(/[\p{C}\p{M}]/gu, '').trim();
  // By code point, so an emoji is never cut in half.
  return [...visible].slice(0, MAX_NAME_LENGTH).join('').trim();
}

const checksum = (text: string): string => hash32(text).toString(36).padStart(7, '0');

function toBase64Url(text: string): string {
  const binary = String.fromCharCode(...new TextEncoder().encode(text));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): string {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/** Fragment without the leading '#': `m<version>.<payload>.<checksum>`. */
export function encodeChallenge(c: Challenge): string {
  const payload = toBase64Url(
    JSON.stringify([
      c.seed, c.day, TEAMS.indexOf(c.role), cleanName(c.name), c.score, c.clockMinutes, c.uptime, c.hourlyScores, c.title,
    ]),
  );
  return `m${VERSION}.${payload}.${checksum(payload)}`;
}

/** Reads a URL fragment, with or without '#'. Never throws, whatever is in there. */
export function decodeChallenge(fragment: string): Decoded {
  const text = fragment.replace(/^#/, '');
  const version = /^m(\d{1,4})\./.exec(text);
  if (!version) return { status: 'none' };
  if (Number(version[1]) !== VERSION) return { status: 'version' };
  if (text.length > MAX_FRAGMENT_LENGTH) return { status: 'broken' };
  // Whatever a chat app glued to the end of the link, like a full stop, is ignored.
  const match = /^m\d+\.([\w-]+)\.([0-9a-z]{7})(?![0-9a-z])/.exec(text);
  if (!match || checksum(match[1]!) !== match[2]) return { status: 'broken' };
  try {
    const challenge = validate(JSON.parse(fromBase64Url(match[1]!)));
    return challenge ? { status: 'ok', challenge } : { status: 'broken' };
  } catch {
    return { status: 'broken' };
  }
}

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** The checksum only catches accidents; anyone can craft a valid one, so every field is checked. */
function validate(data: unknown): Challenge | null {
  if (!Array.isArray(data) || data.length !== 9) return null;
  const [seed, day, roleIndex, name, score, clockMinutes, uptime, hourly, title] = data as unknown[];
  const { hours, uptime: limits } = CONFIG;
  if (!isInt(seed, 0, 0xffffffff) || !isInt(roleIndex, 0, TEAMS.length - 1)) return null;
  if (typeof name !== 'string' || !isInt(score, 0, MAX_SCORE)) return null;
  if (!isInt(clockMinutes, 0, hours.length * 60)) return null;
  if (!isInt(uptime, limits.sla - Math.max(...Object.values(limits.cost)), limits.start)) return null;
  if (!Array.isArray(hourly) || hourly.length !== hours.length) return null;
  const hourlyScores: number[] = [];
  for (const value of hourly as unknown[]) {
    if (!isInt(value, hourlyScores.at(-1) ?? 0, score)) return null;
    hourlyScores.push(value);
  }
  if (hourlyScores.at(-1) !== score) return null;
  return {
    seed, score, clockMinutes, uptime, hourlyScores,
    day: isInt(day, -100_000, 100_000) && dailySeed(day) === seed ? day : null,
    role: TEAMS[roleIndex]!,
    name: cleanName(name),
    title: isTitleId(title) ? title : null,
  };
}

export function challengeFrom(run: Run, title: TitleId, name: string, day: number | null): Challenge {
  const { seed, role, score, clockMinutes, uptime, hourlyScores } = run;
  return { seed, day, role, name: cleanName(name), score, clockMinutes, uptime, hourlyScores, title };
}

/** The rival's score at a moment of the shift, assuming they earned evenly within an hour. */
export function rivalScoreAt(rival: Challenge, elapsedSeconds: number, secondsPerHour = CONFIG.secondsPerHour): number {
  const { hourlyScores } = rival;
  // They stopped scoring when they were fired, so squeeze their last hour into the time they had.
  const lastedHours = Math.max(rival.clockMinutes / 60, 1 / 60);
  const at = Math.min(elapsedSeconds / secondsPerHour, lastedHours);
  const hour = Math.min(hourlyScores.length - 1, Math.floor(at));
  const from = hour === 0 ? 0 : hourlyScores[hour - 1]!;
  const to = hourlyScores[hour]!;
  const span = Math.min(1, lastedHours - hour);
  return Math.round(from + (to - from) * (span > 0 ? Math.min(1, (at - hour) / span) : 1));
}

export type Verdict = 'win' | 'loss' | 'tie';

export function compareRuns(mine: number, theirs: number): Verdict {
  return mine > theirs ? 'win' : mine < theirs ? 'loss' : 'tie';
}

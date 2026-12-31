import { append, parseNumbers } from './recent';
import { isObject, toCount, toList } from './saved';

/** What the profile keeps of the evenings with the team. */
export interface TeamRecord {
  /** Games played to their end. */
  readonly games: number;
  /** Of those, how often the whole building saw the last morning. */
  readonly full: number;
  /** Of those, the ones with nobody but co-workers around. The badges for a Tam Bina are for a team. */
  readonly fullAlone: number;
  /** Games watched as a cat. */
  readonly watched: number;
  /** Numbers of the calendar weeks a game was played in, in their order. */
  readonly weeks: readonly number[];
  /** Fingerprints of the latest games, so none counts twice after a reload. */
  readonly counted: readonly string[];
  /** Their numbers, see recent.ts. */
  readonly countedAt: readonly number[];
}

export const NEW_TEAM_RECORD: TeamRecord = { games: 0, full: 0, fullAlone: 0, watched: 0, weeks: [], counted: [], countedAt: [] };

/** One finished game, as the client of one person saw it. */
export interface TeamGame {
  readonly fingerprint: string;
  /** Number of the day, as everywhere in the game. */
  readonly day: number;
  readonly full: boolean;
  /** Nobody else real played. */
  readonly solo?: boolean;
  /** Watched from the first night or almost, and did not play. */
  readonly watched: boolean;
  /** Played, at least at the end. */
  readonly played: boolean;
  readonly wentDown: boolean;
  readonly guestChain: boolean;
}

export const MAX_WEEKS = 12;
export const MAX_COUNTED = 8;

/** Each week once, in their order, and only the last ones. */
export const latestWeeks = (weeks: readonly number[]): readonly number[] => [...new Set(weeks)].sort((a, b) => a - b).slice(-MAX_WEEKS);

/** Weeks begin on Monday; day 1 of the game was one. */
export const weekOf = (day: number): number => Math.floor((day - 1) / 7);

export const isCounted = (record: TeamRecord, { fingerprint }: TeamGame): boolean => record.counted.includes(fingerprint);

export function countGame(record: TeamRecord, game: TeamGame): TeamRecord {
  if (isCounted(record, game) || (!game.played && !game.watched)) return record;
  const week = weekOf(game.day);
  const { list: counted, at: countedAt } = append({ list: record.counted, at: record.countedAt }, game.fingerprint, MAX_COUNTED);
  return {
    games: record.games + Number(game.played),
    full: record.full + Number(game.played && game.full),
    fullAlone: record.fullAlone + Number(game.played && game.full && game.solo === true),
    watched: record.watched + Number(game.watched),
    weeks: game.played ? latestWeeks([...record.weeks, week]) : record.weeks,
    counted, countedAt,
  };
}

/** Times the whole building saw the last morning with at least one other real person in it. */
export const fullTogether = ({ full, fullAlone }: TeamRecord): number => full - fullAlone;

export function parseTeamRecord(value: unknown, fromLink = false): TeamRecord {
  if (!isObject(value)) return NEW_TEAM_RECORD;
  const games = toCount(value.games);
  const full = Math.min(games, toCount(value.full));
  const counted = toList(value.counted).filter((c): c is string => typeof c === 'string' && /^[0-9a-z]{1,24}$/.test(c)).slice(-MAX_COUNTED);
  return {
    games, full, fullAlone: Math.min(full, toCount(value.fullAlone)), watched: toCount(value.watched),
    weeks: latestWeeks(toList(value.weeks).filter((w): w is number => Number.isSafeInteger(w))),
    counted, countedAt: parseNumbers(value.countedAt, counted, fromLink),
  };
}

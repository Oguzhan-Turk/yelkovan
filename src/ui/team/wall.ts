import { WORD_TITLES } from '../../content/word-wall';
import type { ServerMessage, WallRow, WallTitle } from '../../team/protocol';
import { TEAM } from '../../team/config';

/**
 * What the season's wall shows (docs/kelime-oyunu.md §11), worked out from the `season` message alone: the board in the
 * waiting room and the window behind it. Draws nothing.
 */
export type Season = Extract<ServerMessage, { t: 'season' }>;

/** The word game has been played this season, or somebody has a title: there is a wall to show. */
export const hasWall = (season: Season): boolean => (season.games ?? 0) > 0 || (season.titles?.length ?? 0) > 0;
/** The table of the word game takes the place of the night's as soon as a game of it is over. */
export const hasWords = (season: Season): boolean => (season.games ?? 0) > 0 && season.table !== undefined;

/** Wins among one's own last ten games, the number the table is ordered by. */
export const formOf = ([, , , , , last]: WallRow): number => last.split('1').length - 1;
const games = ([, , wins, losses]: WallRow): number => wins + losses;
/**
 * Fewer games than this and a line is pale: its numbers do not say much yet. Not before somebody has as many, or on the
 * first evening everybody would be.
 */
export const isPale = (row: WallRow, table: readonly WallRow[]): boolean => games(row) < TEAM.wall.floor && table.some((r) => games(r) >= TEAM.wall.floor);

export interface Sheet {
  /** The freshest title, its holder or holders, and whether it has changed since the last visit. */
  readonly title: string;
  readonly who: string;
  readonly isNew: boolean;
}
export interface Board {
  /** The first three and the number beside them: wins, or the night's points where no word game has been played. */
  readonly top: readonly (readonly [name: string, score: number])[];
  readonly sheet: Sheet | null;
}

export const holders = ({ who }: WallTitle): string => who.map(([, name]) => name).join(' ile ');
/** Titles come with the latest change first. */
export const freshest = (season: Season): WallTitle | null => season.titles?.[0] ?? null;

export function boardOf(season: Season, night: readonly (readonly [name: string, score: number])[], seen: number): Board {
  const latest = freshest(season);
  const sheet = latest ? { title: WORD_TITLES[latest.title].name, who: holders(latest), isNew: latest.game > seen } : null;
  return { top: hasWords(season) ? season.table!.slice(0, 3).map((row) => [row[1], formOf(row)] as const) : night, sheet };
}

/** Twelve on the first sheet, the rest on the one pinned behind it. */
export const SHEET_SIZE = 12;
export const sheets = <T>(titles: readonly T[]): readonly (readonly T[])[] =>
  (titles.length <= SHEET_SIZE ? [titles] : [titles.slice(0, SHEET_SIZE), titles.slice(SHEET_SIZE)]);

/** Flame for wins in a row, cloud for defeats, as on the towers of the studio: nothing before it is a streak. */
export const runOf = (streak: number): 'flame' | 'cloud' | null => (Math.abs(streak) < TEAM.wall.streak ? null : streak > 0 ? 'flame' : 'cloud');

/** The wall's table as text, for a spreadsheet, with as many columns as it is given names for. */
export function wallText(rows: readonly WallRow[], columns: readonly string[], heading: string): string {
  const lines = rows.map((row) => {
    const [, name, wins, losses, streak, last, score] = row;
    return [name, `${formOf(row)} ${last.replace(/1/g, '●').replace(/0/g, '○')}`, wins, losses, streak, score].slice(0, columns.length).join('\t');
  });
  return [heading, columns.join('\t'), ...lines].join('\n');
}

// --- What has been seen -----------------------------------------------------------------

export interface Shelf {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
/**
 * Which change of a title this browser has seen, per building and season, as the number of the game it happened in. What was
 * seen before this visit stays the measure for all of it, so a new pin stays new until the next visit.
 */
export function createSeen(storage: () => Shelf, building: string) {
  const key = `nobetci.wall.${building}`;
  const before = new Map<number, number>();
  const stored = (season: number): number => {
    try {
      const [of, game] = JSON.parse(storage().getItem(key) ?? '') as [number, number];
      return of === season && typeof game === 'number' ? game : 0;
    } catch {
      return 0;
    }
  };
  return {
    since(season: number): number {
      if (!before.has(season)) before.set(season, stored(season));
      return before.get(season)!;
    },
    /** True once for the seal of a season: the first time this browser sees it. */
    seal(season: number): boolean {
      try {
        if (storage().getItem(`${key}.seal`) === String(season)) return false;
        storage().setItem(`${key}.seal`, String(season));
      } catch { /* it glints again next time */ }
      return true;
    },
    keep(season: number, game: number): void {
      this.since(season);
      if (game <= stored(season)) return;
      try { storage().setItem(key, JSON.stringify([season, game])); } catch { /* it glints again next time */ }
    },
  };
}
export type Seen = ReturnType<typeof createSeen>;

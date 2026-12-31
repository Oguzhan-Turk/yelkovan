import { BUILDING } from '../content/building';
import { cell } from './gazette';
import type { Row } from './protocol';
import { countsOf, scoreOf } from './record';

/** One line under `BUILDING.season.columns`: the name, the score, and everything that was counted. */
const COLUMNS = ['rounds', 'full', 'solved', 'wrong', 'coffees', 'paws', 'caught', 'detective', 'slandered', 'loots', 'grabs'] as const;
export function cellsOf(row: Row): readonly (string | number)[] {
  const counts = countsOf(row);
  return [row[1], scoreOf(counts), ...COLUMNS.map((key) => counts[key])];
}

/** In which order the table stands: by one of its columns, up or down. */
export interface Sorting {
  readonly column: number;
  readonly down: boolean;
}
export const BY_SCORE: Sorting = { column: 1, down: true };

/** Rows that are level stay as they came: the best first. */
export function sorted(rows: readonly Row[], { column, down }: Sorting): readonly Row[] {
  const names = new Intl.Collator('tr', { numeric: true });
  const compare = (a: Row, b: Row): number => {
    const [x, y] = [cellsOf(a)[column]!, cellsOf(b)[column]!];
    return typeof x === 'number' && typeof y === 'number' ? x - y : names.compare(String(x), String(y));
  };
  return [...rows].sort((a, b) => (down ? compare(b, a) : compare(a, b)));
}

/** The table for the clipboard, in the order it stands on the screen. */
export function seasonText(rows: readonly Row[], building: string, season: number, date: string): string {
  const lines = [BUILDING.season.columns, ...rows.map(cellsOf), [], [building, BUILDING.season.title.replace('{n}', String(season)), date]];
  return lines.map((cells) => cells.map((text) => cell(String(text))).join('\t')).join('\n');
}

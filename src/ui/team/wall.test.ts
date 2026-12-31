import { describe, expect, it } from 'vitest';
import type { WallTitle } from '../../team/protocol';
import { boardOf, createSeen, hasWall, hasWords, isPale, runOf, sheets, wallText, type Season } from './wall';

const season = (more: Partial<Season> = {}): Season => ({ t: 'season', n: 2, rows: [], me: 1, past: [], ...more });
const title = (game: number, who: WallTitle['who'] = [[1, 'Ece']], name: WallTitle['title'] = 'catFriend'): WallTitle => ({ title: name, who, n: 2, line: 'x', game });
const table: NonNullable<Season['table']> = [[1, 'Ece', 5, 1, 2, '11', 7], [2, 'Can', 4, 0, 4, '1111', 0], [3, 'Ali', 1, 1, -1, '10', 3], [4, 'Gül', 0, 2, -2, '00', 0]];

describe('the season on the wall', () => {
  it('is there as soon as a word game is played, or anybody has a title', () => {
    expect([hasWall(season()), hasWall(season({ games: 1, table })), hasWall(season({ titles: [title(1)] }))]).toEqual([false, true, true]);
    expect([hasWords(season({ titles: [title(1)], table: [], games: 0 })), hasWords(season({ games: 1, table }))]).toEqual([false, true]);
  });
  it('shows three with their wins of the last ten and the freshest title, or the night as before', () => {
    const night = [['Kedi', 9]] as const;
    expect(boardOf(season(), night, 0)).toEqual({ top: night, sheet: null });
    const two: WallTitle[] = [title(7, [[1, 'Ece'], [2, 'Can']], 'golden'), title(3)];
    expect(boardOf(season({ games: 7, table, titles: two }), night, 6)).toEqual({ top: [['Ece', 2], ['Can', 4], ['Ali', 1]], sheet: { title: 'Altın İkili', who: 'Ece ile Can', isNew: true } });
    expect(boardOf(season({ games: 7, table, titles: two }), night, 7).sheet!.isNew).toBe(false);
  });
  it('is pale for fewer than three games, and has flame or cloud', () => {
    expect(table.map((row) => isPale(row, table))).toEqual([false, false, true, true]);
    // On the first evening nobody is: there is nothing to be pale next to
    const first = table.slice(2);
    expect(first.map((row) => isPale(row, first))).toEqual([false, false]);
    expect([3, -4, 2, -1, 0].map(runOf)).toEqual(['flame', 'cloud', null, null, null]);
  });
  it('pins twelve titles, and the rest behind', () => {
    expect(sheets([]).map((x) => x.length)).toEqual([0]);
    expect(sheets(Array.from({ length: 12 }, (_, i) => i)).map((x) => x.length)).toEqual([12]);
    expect(sheets(Array.from({ length: 28 }, (_, i) => i)).map((x) => x.length)).toEqual([12, 16]);
  });
  it('copies as text', () => {
    const columns = ['Ad', 'Son on', 'G', 'M', 'Üst üste', 'Nöbet'];
    expect(wallText([table[0]!], columns, 'Tablo')).toBe(`Tablo\n${columns.join('\t')}\nEce\t2 ●●\t5\t1\t2\t7`);
    // Without a night there is no column for it
    expect(wallText([table[0]!], columns.slice(0, 5), 'Tablo').split('\n')[2]).toBe('Ece\t2 ●●\t5\t1\t2');
  });
  it('measures by what was seen before the visit, per season, and survives no storage', () => {
    const kept = new Map<string, string>();
    const shelf = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    const first = createSeen(shelf, 'b');
    expect(first.since(1)).toBe(0);
    first.keep(1, 4);
    first.keep(1, 2);
    expect(first.since(1)).toBe(0);
    const next = createSeen(shelf, 'b');
    expect([next.since(1), next.since(2)]).toEqual([4, 0]);
    next.keep(2, 1);
    expect(createSeen(shelf, 'b').since(2)).toBe(1);
    const none = createSeen(() => { throw new Error('blocked'); }, 'b');
    none.keep(1, 4);
    expect(none.since(1)).toBe(0);
  });
  it('shows the seal of a ripe season as new once in a browser', () => {
    const kept = new Map<string, string>();
    const shelf = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    expect([createSeen(shelf, 'b').seal(2), createSeen(shelf, 'b').seal(2), createSeen(shelf, 'b').seal(3), createSeen(shelf, 'c').seal(3)]).toEqual([true, false, true, true]);
  });
});

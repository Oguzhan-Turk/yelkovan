import { PACES } from '../word-game/config';
import { KINDS, MOST_TURNS, type TalliedCard, type TalliedClue, type TalliedPerson, type Tally } from '../word-game/tally';
import { TEAM } from './config';
import { OWN, ownOf, TITLE_IDS, titles, won, type Counted, type Held, type Own, type WallGame } from './word-titles';

/**
 * The season's wall: what a building keeps of the word game (docs/kelime-oyunu.md §11). Pure, like the record it is part of.
 * A game comes in as the studio's tally, with the numbers of members in place of the people; `src/team/record.ts` knows who
 * they are. No word is in here, no place of a card and no id of a profile.
 */
export interface Score {
  readonly n: number;
  readonly wins: number;
  readonly losses: number;
  /** Wins in a row, or defeats below zero. */
  readonly streak: number;
  /** Their own last games, the latest last. */
  readonly recent: readonly Own[];
}
export interface Wall {
  /** Games of this season. */
  readonly count: number;
  /** The last of them, the latest last. */
  readonly games: readonly WallGame[];
  readonly scores: readonly Score[];
  readonly titles: readonly Held[];
  /** Ids of the last games that came in, also from the season before: none counts twice. */
  readonly booked: readonly string[];
}
export const NEW_WALL: Wall = { count: 0, games: [], scores: [], titles: [], booked: [] };

const { wall: WALL } = TEAM;
const scoreOf = ({ scores }: Wall, n: number): Score => scores.find((s) => s.n === n) ?? { n, wins: 0, losses: 0, streak: 0, recent: [] };
export const recentOf = (wall: Wall | undefined, n: number): readonly Own[] => (wall ? scoreOf(wall, n).recent : []);
export const streakOf = (wall: Wall | undefined, n: number): number => (wall ? scoreOf(wall, n).streak : 0);

/** What there is to say about a game, and only this one thing. */
export type WallNews =
  | { readonly t: 'ended'; readonly n: number; readonly streak: number }
  | { readonly t: 'reached'; readonly n: number; readonly streak: number }
  | { readonly t: 'title'; readonly held: Held };

/** Somebody who is in there twice is one: with what both did, on the side of the first. */
function joined(people: readonly TalliedPerson[]): readonly TalliedPerson[] {
  const found = new Map<number, TalliedPerson>();
  for (const p of people) {
    const same = found.get(p.id);
    const [rush, eaten] = [(same?.rush ?? 0) + (p.rush ?? 0), (same?.eaten ?? 0) + (p.eaten ?? 0)];
    found.set(p.id, same ? { ...same, moved: same.moved + p.moved, stops: same.stops + p.stops, rush, eaten } : { ...p, rush, eaten });
  }
  return [...found.values()];
}
/** The same tally with other numbers for its people. Whoever has none becomes 0, and is not among the people any more. */
export function renumber<T extends Tally>(tally: T, to: (id: number) => number): T {
  const all = (ids: readonly number[]): readonly number[] => [...new Set(ids.map(to))].filter((n) => n > 0);
  return {
    ...tally,
    people: joined(tally.people.map((p) => ({ ...p, id: to(p.id) })).filter((p) => p.id > 0)),
    clues: tally.clues.map((c) => ({ ...c, by: to(c.by), firsts: all(c.firsts) })),
    cards: tally.cards.map((c) => ({ ...c, by: to(c.by), others: all(c.others), guide: c.guide === null ? null : to(c.guide) || null })),
  };
}

const UNTIMED: Pick<Tally, 'pace' | 'seconds' | 'turns'> = { pace: null, seconds: 0, turns: [] };
/** Books a game whose people are members already. `members`: everybody, with what the night's titles need. */
export function addGame(before: Wall, id: string, tally: Tally, counted: (wall: Wall) => readonly Counted[]): { readonly wall: Wall; readonly news: WallNews | null } {
  if (before.booked.includes(id)) return { wall: before, news: null };
  const no = before.count + 1;
  const theirs = tally.people.map(({ id: n, team }) => {
    const old = scoreOf(before, n);
    const isWin = team === tally.winner;
    return { old, now: { n, wins: old.wins + Number(isWin), losses: old.losses + Number(!isWin), streak: isWin ? Math.max(0, old.streak) + 1 : Math.min(0, old.streak) - 1, recent: old.recent } };
  });
  const ended = theirs.filter(({ old, now }) => old.streak >= WALL.streak && now.streak < 0).sort((a, b) => b.old.streak - a.old.streak || a.now.n - b.now.n)[0]?.old;
  // Whoever told last for the winners
  const teller = tally.clues.filter((c) => tally.people.some((p) => p.id === c.by && p.team === tally.winner)).at(-1)?.by;
  // What an older studio still had to hand in says nothing about a glass
  const game: WallGame = { ...UNTIMED, ...tally, no, ...(ended && teller ? { broke: { by: teller, whose: ended.n, streak: ended.streak } } : {}) };
  const wall: Wall = {
    ...before, count: no, games: [...before.games, game].slice(-WALL.games), booked: [...before.booked, id].slice(-WALL.booked),
    scores: [...before.scores.filter((s) => !theirs.some(({ now }) => now.n === s.n)), ...theirs.map(({ now }) => ({ ...now, recent: [...now.recent, ownOf(game, now.n)].slice(-WALL.last) }))].sort((a, b) => a.n - b.n),
  };
  const next = { ...wall, titles: titles(before.titles, wall.games, counted(wall)) };
  return { wall: next, news: newsOf(before, next, ended, theirs.map(({ now }) => now), teller) };
}

function newsOf(before: Wall, after: Wall, ended: Score | undefined, now: readonly Score[], teller: number | undefined): WallNews | null {
  if (ended) return { t: 'ended', n: ended.n, streak: ended.streak };
  for (const streak of WALL.reached) {
    // A whole team can get there at once: whoever told has the line
    const those = now.filter((s) => s.streak === streak);
    const who = those.find((s) => s.n === teller) ?? those[0];
    if (who) return { t: 'reached', n: who.n, streak };
  }
  // In the order of the titles: the most embarrassing first
  const held = after.titles.find((h) => !before.titles.some((x) => x.title === h.title && x.who.join() === h.who.join()));
  return held ? { t: 'title', held } : null;
}

/** The titles again, after something besides a game has changed. */
export const retitled = (wall: Wall, members: readonly Counted[]): Wall => ({ ...wall, titles: titles(wall.titles, wall.games, members) });
/** A new season: nothing is left but the ids of games, so that a late one is not counted again. */
export const emptied = (wall: Wall): Wall => ({ ...NEW_WALL, booked: wall.booked });
/** Without whoever is not in the guest book any more. */
export const without = (wall: Wall, isMember: (n: number) => boolean): Wall => ({ ...wall, scores: wall.scores.filter((s) => isMember(s.n)), titles: wall.titles.filter((t) => t.who.every(isMember)) });

/** The results of somebody's last games, the latest last: 1 for a win, 0 for a defeat. */
export const lastOf = (wall: Wall | undefined, n: number): string => recentOf(wall, n).map((g) => (g.won ? '1' : '0')).join('');

/** Two members are one, `n`. A game they were both in counts once, on the side of the one with the smaller number. */
export function mergeInWall(wall: Wall, a: number, b: number, n: number): Wall {
  const [first, second] = [scoreOf(wall, Math.min(a, b)), scoreOf(wall, Math.max(a, b))];
  const to = (id: number): number => (id === a || id === b ? n : id);
  // Whether the other one won each of the games both were in: by the games that are kept, and by their own
  const twice = new Map<number, boolean>(wall.games.filter((g) => [a, b].every((id) => g.people.some((p) => p.id === id))).map((g) => [g.no, won(g, second.n)]));
  for (const g of second.recent) if (first.recent.some((x) => x.no === g.no)) twice.set(g.no, g.won === 1);
  const games = wall.games.map((g) => {
    const people = [...g.people].sort((x, y) => Number(y.id === first.n) - Number(x.id === first.n));
    const { broke, ...rest } = renumber({ ...g, people }, to);
    return { ...rest, ...(broke ? { broke: { ...broke, by: to(broke.by), whose: to(broke.whose) } } : {}) };
  });
  // The latest of both, a game of both once and counted anew while the building still has it
  const own = new Map<number, Own>([...second.recent, ...first.recent].map((g) => [g.no, g]));
  const recent = [...own.values()].sort((x, y) => x.no - y.no).slice(-WALL.last).map((mine) => {
    const kept = games.find((g) => g.no === mine.no);
    return kept ? ownOf(kept, n) : { ...mine, whose: mine.whose ? to(mine.whose) : 0 };
  });
  const lost = [...twice.values()].filter((isWin) => !isWin).length;
  const score: Score = {
    n, wins: first.wins + second.wins - (twice.size - lost), losses: first.losses + second.losses - lost, streak: runOf(games, recent, n, [first.streak, second.streak]), recent,
  };
  const renamedOwn = (s: Score): Score => ({ ...s, recent: s.recent.map((g) => (g.whose ? { ...g, whose: to(g.whose) } : g)) });
  const others = wall.scores.filter((s) => s.n !== a && s.n !== b).map(renamedOwn);
  const renamed = wall.titles.map((t) => ({ ...t, who: t.who.map(to), ...(t.title === 'streakKiller' ? { more: to(t.more ?? 0) } : {}) }));
  return {
    ...wall, games,
    scores: score.wins + score.losses > 0 ? [...others, score].sort((x, y) => x.n - y.n) : others,
    // Nobody is a pair with themselves
    titles: renamed.filter((t) => new Set(t.who).size === t.who.length),
  };
}
/** The run somebody is on by the games that are kept, theirs or the building's. When it fills all of these it may be older than they are. */
function runOf(games: readonly WallGame[], recent: readonly Own[], n: number, known: readonly number[]): number {
  const theirs = games.filter((g) => g.people.some((p) => p.id === n)).map((g) => won(g, n));
  const results = (theirs.length >= recent.length ? theirs : recent.map((g) => g.won === 1)).reverse();
  if (results.length === 0) return known.reduce((x, y) => (Math.abs(y) > Math.abs(x) ? y : x), 0);
  const other = results.findIndex((r) => r !== results[0]);
  const sign = results[0] ? 1 : -1;
  return sign * (other >= 0 ? other : Math.max(results.length, ...known.map((s) => s * sign)));
}

// --- Keeping it: lists of numbers, for there are up to forty games in one value

export const writeWall = ({ games, scores, titles: held, ...rest }: Wall): unknown => ({
  ...rest,
  games: games.map((g) => [
    g.no, g.winner, g.why, Number(g.near), g.people.map((p) => [p.id, p.team, p.moved, p.stops, ...(p.rush || p.eaten ? [p.rush ?? 0, p.eaten ?? 0] : [])]), g.clues.map((c) => [c.by, c.number, c.ms, c.firsts]),
    g.cards.map((c) => [c.clue, c.by, KINDS.indexOf(c.kind), Number(c.alone), c.others, c.guide ?? 0]), g.broke ? [g.broke.by, g.broke.whose, g.broke.streak] : [],
    [g.pace ? PACES.indexOf(g.pace) + 1 : 0, g.seconds ?? 0, ...(g.turns ?? []).flat()],
  ]),
  scores: scores.map((s) => [s.n, s.wins, s.losses, s.streak, s.recent.map((g) => OWN.map((key) => g[key]))]),
  titles: held.map((t) => [t.title, t.who, t.value, t.no, ...(t.more === undefined ? [] : [t.more])]),
});

/** As in record.ts: notes what has to be left out. */
interface Reader {
  damaged: boolean;
  list<T>(value: unknown, most: number, read: (item: unknown) => T | null): T[];
  or<T>(value: unknown, is: (v: unknown) => v is T, fallback: T): T;
}
const isInt = (v: unknown, least = 0): v is number => Number.isSafeInteger(v) && Number(v) >= least;
const isCount = (v: unknown): v is number => isInt(v);
const isTeam = (v: unknown): v is 'blue' | 'red' => v === 'blue' || v === 'red';
const isCounts = (v: unknown): v is readonly number[] => Array.isArray(v) && v.length <= 40 && v.every(isCount);
/** All or nothing: cards point at clues by their place. */
function every<T>(value: unknown, most: number, read: (item: unknown) => T | null): readonly T[] | null {
  if (!Array.isArray(value) || value.length > most) return null;
  const found = value.map(read);
  return found.includes(null) ? null : (found as T[]);
}
const readPerson = (v: unknown): TalliedPerson | null =>
  (Array.isArray(v) && isInt(v[0], 1) && isTeam(v[1]) && isCount(v[2]) && isCount(v[3]) ? { id: v[0], team: v[1], moved: v[2], stops: v[3], rush: isCount(v[4]) ? v[4] : 0, eaten: isCount(v[5]) ? v[5] : 0 } : null);
const readClue = (v: unknown): TalliedClue | null =>
  (Array.isArray(v) && isCount(v[0]) && isInt(v[1], 1) && isCount(v[2]) && isCounts(v[3]) ? { by: v[0], number: v[1], ms: v[2], firsts: v[3] } : null);
function readCard(v: unknown): TalliedCard | null {
  if (!Array.isArray(v) || ![v[0], v[1], v[2], v[3], v[5]].every(isCount) || !isCounts(v[4])) return null;
  const kind = KINDS[v[2] as number];
  return kind ? { clue: v[0] as number, by: v[1] as number, kind, alone: v[3] === 1, others: v[4], guide: (v[5] as number) || null } : null;
}
/** Which glass, how long, and the turns two by two. A game from before there was one says nothing of it. */
function readTimes(v: unknown): Pick<WallGame, 'pace' | 'seconds' | 'turns'> {
  const [pace = 0, seconds = 0, ...flat] = Array.isArray(v) && v.length <= 2 + 2 * MOST_TURNS && v.every(isCount) ? v : [];
  return { pace: PACES[pace - 1] ?? null, seconds, turns: Array.from({ length: Math.floor(flat.length / 2) }, (_, i) => [flat[2 * i]!, flat[2 * i + 1]!] as const) };
}
function readGame(v: unknown): WallGame | null {
  if (!Array.isArray(v)) return null;
  const [no, winner, why, near, folk, said, shown, end, times] = v as unknown[];
  const [people, clues, cards] = [every(folk, 60, readPerson), every(said, MOST_TURNS, readClue), every(shown, 60, readCard)];
  if (!isInt(no, 1) || !isTeam(winner) || (why !== 'words' && why !== 'cat') || !people || !clues || !cards) return null;
  const broke = isCounts(end) && end.length === 3 ? { broke: { by: end[0]!, whose: end[1]!, streak: end[2]! } } : {};
  return { no, winner, why, near: near === 1, people, clues, cards, ...readTimes(times), ...broke };
}
/** Numbers that are added later are nothing in what was written before. */
const readOwn = (v: unknown): Own | null =>
  (isCounts(v) && v.length >= 3 && v.length <= OWN.length ? (Object.fromEntries(OWN.map((key, i) => [key, v[i] ?? 0])) as Own) : null);
/** A score from the first days of the wall has no games of its own: the building's games still have them. */
function readScore(v: unknown, games: readonly WallGame[]): Score | null {
  if (!Array.isArray(v) || !isInt(v[0], 1) || !isCount(v[1]) || !isCount(v[2]) || !Number.isSafeInteger(v[3])) return null;
  const n = v[0];
  const recent = v[4] === undefined ? games.filter((g) => g.people.some((p) => p.id === n)).map((g) => ownOf(g, n)) : every(v[4], WALL.last, readOwn);
  return recent && { n, wins: v[1], losses: v[2], streak: v[3] as number, recent: recent.slice(-WALL.last) };
}
function readHeld(v: unknown): Held | null {
  if (!Array.isArray(v)) return null;
  const [name, who, value, no, more] = v as unknown[];
  const title = TITLE_IDS.find((t) => t === name);
  if (!title || !isCounts(who) || who.length < 1 || who.length > 2 || typeof value !== 'number' || !Number.isFinite(value) || !isCount(no)) return null;
  return { title, who, value, no, ...(isCount(more) ? { more } : {}) };
}

export function readWall(value: unknown, reader: Reader): Wall {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    reader.damaged = true;
    return NEW_WALL;
  }
  const { count, games, scores, titles: held, booked } = value as Readonly<Record<string, unknown>>;
  const read = reader.list(games, WALL.games, readGame);
  return {
    count: Math.max(reader.or(count, isCount, 0), ...read.map((g) => g.no)), games: read,
    scores: reader.list(scores, TEAM.building.people, (v) => readScore(v, read)),
    titles: reader.list(held, TITLE_IDS.length, readHeld),
    booked: reader.list(booked, WALL.booked, (id) => (typeof id === 'string' && id !== '' && id.length <= 64 ? id : null)),
  };
}

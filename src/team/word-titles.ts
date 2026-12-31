import { MOST_TURNS, type TalliedCard, type Tally } from '../word-game/tally';
import { TEAM } from './config';

/**
 * The titles of the season's wall (docs/kelime-oyunu.md §11.3): one table of rules, one function. A title has one holder, who
 * keeps it until somebody has a higher number, or until their own falls below the least: whoever plays well gets rid of it.
 */
export type TitleId = keyof typeof TEAM.wall.least;

/** A game as the building keeps it: people are members by their number, 0 is somebody it does not count. */
export interface WallGame extends Tally {
  /** Number of the game in its season. */
  readonly no: number;
  /** The longest run of wins that ended with it, and who told for the winners. */
  readonly broke?: { readonly by: number; readonly whose: number; readonly streak: number };
}
export interface Held {
  readonly title: TitleId;
  /** One, or two. Where one of the two told, that is the first. */
  readonly who: readonly number[];
  readonly value: number;
  /** A second number of the line: games together, or whose run it was. */
  readonly more?: number;
  /** The game it changed hands in. */
  readonly no: number;
}
/**
 * What one game was for one person, in numbers: the last of them stay on their own row, so that a title of a person does not
 * go with a game the building has forgotten. `no` is that of the game, `won` and `told` are 0 or 1, `longest` is the time of
 * their longest clue in milliseconds (none in a game with a glass: there the sand ends the thinking), `broke` the run of wins
 * their clue ended and `whose` it was.
 */
export const OWN = [
  'no', 'won', 'told', 'catGuide', 'catFriend', 'unheard', 'ally', 'soSure', 'misguide', 'almost', 'tourist', 'moved', 'longest',
  'safe', 'clues', 'numbers', 'toldYou', 'stops', 'stillRight', 'exact', 'scorer', 'broke', 'whose', 'rush', 'eaten',
] as const;
export type Own = Readonly<Record<(typeof OWN)[number], number>>;

/** What the rules ask of somebody, besides the games of two. */
export interface Counted {
  readonly n: number;
  /** Their last games, the latest last. */
  readonly recent: readonly Own[];
  /** Wins in a row, or defeats below zero. */
  readonly streak: number;
  /** Ekip Gecesi, this season. */
  readonly rounds: number;
  readonly coffees: number;
  readonly slandered: number;
}

type Count = { readonly value: number; readonly more?: number } | null;
type Rule =
  /** Over the last games of one person. */
  | { readonly of: 'one'; readonly count: (games: readonly Own[]) => Count }
  /** From what is kept of them besides. */
  | { readonly of: 'member'; readonly count: (m: Counted) => Count }
  /** Over the games in which two were on the same side. `told`: the order of the two matters, the first one tells. */
  | { readonly of: 'pair'; readonly told?: true; readonly count: (games: readonly WallGame[], a: number, b: number) => Count };

const { wall: WALL } = TEAM;
const sum = <T>(all: readonly T[], of: (one: T) => number): number => all.reduce((n, one) => n + of(one), 0);
const teamIn = (g: WallGame, n: number): string | undefined => g.people.find((p) => p.id === n)?.team;
export const won = (g: WallGame, n: number): boolean => teamIn(g, n) === g.winner;
const told = (g: WallGame, n: number): boolean => g.clues.some((c) => c.by === n);

const one = (key: keyof Own): Rule => ({ of: 'one', count: (games) => ({ value: sum(games, (g) => g[key]) }) });
/** Clues of theirs, each with how many of its words were found. `last`: the game was won with it, and nothing was left to find. */
const clues = (g: WallGame, n: number): readonly { readonly number: number; readonly found: number; readonly ms: number; readonly last: boolean }[] =>
  g.clues.flatMap(({ by, number, ms }, i) => (by !== n ? [] : [{
    number, ms, found: g.cards.filter((c) => c.clue === i && c.kind === 'own').length, last: i === g.clues.length - 1 && g.why === 'words' && g.cards.at(-1)?.kind === 'own',
  }]));

/** What game `g` was for `n`, who was in it. */
export function ownOf(g: WallGame, n: number): Own {
  const theirs = clues(g, n);
  const cards = (is: (c: TalliedCard) => boolean): number => g.cards.filter(is).length;
  const last = g.cards.at(-1);
  const person = g.people.find((p) => p.id === n);
  return {
    no: g.no, won: Number(won(g, n)), told: Number(told(g, n)),
    catGuide: cards((c) => c.kind === 'cat' && g.clues[c.clue]?.by === n),
    catFriend: cards((c) => c.by === n && c.kind === 'cat'),
    unheard: sum(theirs, (c) => (c.last ? 0 : Math.max(0, c.number - c.found))),
    ally: cards((c) => c.by === n && c.kind === 'rival'),
    soSure: cards((c) => c.by === n && c.alone && c.kind !== 'own'),
    misguide: cards((c) => c.guide === n),
    almost: Number(g.near && !won(g, n)),
    tourist: cards((c) => c.by === n && c.kind === 'none'),
    moved: person?.moved ?? 0,
    longest: g.pace ? 0 : Math.max(0, ...theirs.map((c) => c.ms)),
    safe: theirs.filter((c) => c.number === 1).length,
    clues: theirs.length,
    numbers: sum(theirs, (c) => c.number),
    toldYou: cards((c) => c.others.includes(n)),
    stops: person?.stops ?? 0,
    stillRight: cards((c) => c.by === n && c.alone && c.kind === 'own'),
    exact: theirs.filter((c) => c.number >= 2 && c.found >= c.number).length,
    // In a game that was too long to keep whole, the last card that was kept is not the one that ended it
    scorer: Number(g.why === 'words' && g.clues.length < MOST_TURNS && last?.by === n && last.kind === 'own'),
    broke: g.broke?.by === n ? g.broke.streak : 0,
    whose: g.broke?.by === n ? g.broke.whose : 0,
    rush: g.pace ? (person?.rush ?? 0) : 0,
    eaten: g.pace ? (person?.eaten ?? 0) : 0,
  };
}

/** The most embarrassing first: that is the order in which a sign that says only one line chooses. */
const RULES: Readonly<Record<TitleId, Rule>> = {
  catGuide: one('catGuide'),
  catFriend: one('catFriend'),
  unheard: one('unheard'),
  cursed: { of: 'one', count: (games) => { const theirs = games.filter((g) => g.told); return theirs.some((g) => g.won) ? null : { value: theirs.length }; } },
  ally: one('ally'),
  translator: { of: 'pair', told: true, count: (games, a, b) => ({ value: sum(games, (g) => g.cards.filter((c) => c.kind === 'rival' && c.by === b && g.clues[c.clue]?.by === a).length) }) },
  soSure: one('soSure'),
  apart: { of: 'pair', count: (games, a) => (games.some((g) => won(g, a)) ? null : { value: games.length }) },
  misguide: one('misguide'),
  badWeather: { of: 'member', count: ({ streak }) => ({ value: -streak }) },
  almost: one('almost'),
  tourist: one('tourist'),
  eaten: one('eaten'),
  restless: one('moved'),
  thinker: { of: 'one', count: (games) => ({ value: Math.floor(Math.max(0, ...games.map((g) => g.longest)) / 1000) }) },
  safe: one('safe'),
  gossip: { of: 'member', count: ({ rounds, slandered }) => (rounds < WALL.floor ? null : { value: slandered }) },
  lofty: {
    of: 'one',
    count: (games) => {
      const all = sum(games, (g) => g.clues);
      // As it is written on the wall, or a title would go to somebody with the same number
      return all < WALL.clues ? null : { value: Math.round((sum(games, (g) => g.numbers) / all) * 10) / 10 };
    },
  },
  micLover: one('told'),
  toldYou: one('toldYou'),
  streakKiller: {
    of: 'one',
    count: (games) => {
      const best = games.filter((g) => g.broke > 0).sort((a, b) => b.broke - a.broke)[0];
      return best ? { value: best.broke, more: best.whose } : null;
    },
  },
  traffic: one('stops'),
  coffee: { of: 'member', count: ({ rounds, coffees }) => (rounds < WALL.floor ? null : { value: coffees }) },
  stillRight: one('stillRight'),
  exact: one('exact'),
  scorer: one('scorer'),
  lastSecond: one('rush'),
  telepathy: { of: 'pair', told: true, count: (games, a, b) => ({ value: sum(games, (g) => g.clues.filter((c) => c.by === a && c.firsts.includes(b)).length) }) },
  unbeaten: { of: 'member', count: ({ streak }) => ({ value: streak }) },
  golden: { of: 'pair', count: (games, a) => ({ value: games.filter((g) => won(g, a)).length, more: games.length }) },
};
export const TITLE_IDS = Object.keys(RULES) as readonly TitleId[];

type Candidate = Pick<Held, 'who' | 'value' | 'more'>;
const sameWho = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((n, i) => n === b[i]);
const enough = (title: TitleId, count: Count): count is NonNullable<Count> => count !== null && count.value >= WALL.least[title];

/** Everybody who has what the title takes. */
function candidates(title: TitleId, games: readonly WallGame[], members: readonly Counted[]): readonly Candidate[] {
  const rule = RULES[title];
  const counted = (who: readonly number[], count: Count): Candidate[] => (enough(title, count) ? [{ who, ...count }] : []);
  if (rule.of === 'member') return members.flatMap((m) => counted([m.n], rule.count(m)));
  if (rule.of === 'one') return members.flatMap(({ n, recent }) => (recent.length < WALL.floor ? [] : counted([n], rule.count(recent))));
  return members.flatMap(({ n: a }) => {
    const theirs = games.filter((g) => teamIn(g, a));
    return theirs.length < WALL.floor ? [] : members.flatMap(({ n: b }) => {
      if (a === b || (!rule.told && a > b)) return [];
      const together = theirs.filter((g) => teamIn(g, b) === teamIn(g, a));
      return together.length < WALL.floor ? [] : counted([a, b], rule.count(together, a, b));
    });
  });
}

/**
 * Who has which title now. `before`: who had it. `games`: those that are kept, the latest last; only the pairs are counted in
 * them, and `no` of the latest is written next to whatever changes hands.
 */
export function titles(before: readonly Held[], games: readonly WallGame[], members: readonly Counted[]): readonly Held[] {
  const no = games.at(-1)?.no ?? 0;
  const here = new Set(members.map((m) => m.n));
  const kept = new Map<TitleId, Held>();
  const free: { readonly title: TitleId; readonly best: readonly Candidate[] }[] = [];
  for (const title of TITLE_IDS) {
    const all = candidates(title, games, members);
    const had = before.find((h) => h.title === title && h.who.every((n) => here.has(n)));
    const own = had && all.find((c) => sameWho(c.who, had.who));
    const top = Math.max(-Infinity, ...all.map((c) => c.value));
    if (had && own && own.value >= top) kept.set(title, { ...own, title, no: had.no });
    else if (all.length > 0) free.push({ title, best: all.filter((c) => c.value === top) });
  }
  // Between two with the same number, whoever has fewer titles, then whoever has been in the building longer
  const load = new Map<number, number>();
  const carry = (who: readonly number[]): void => { for (const n of who) load.set(n, (load.get(n) ?? 0) + 1); };
  for (const held of kept.values()) carry(held.who);
  for (const { title, best } of free) {
    const weight = ({ who }: Candidate): number => sum(who, (n) => load.get(n) ?? 0);
    const next = [...best].sort((a, b) => weight(a) - weight(b) || a.who[0]! - b.who[0]! || a.who.at(-1)! - b.who.at(-1)!)[0]!;
    kept.set(title, { ...next, title, no });
    carry(next.who);
  }
  return TITLE_IDS.flatMap((title) => kept.get(title) ?? []);
}

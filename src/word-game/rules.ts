import { deriveSeed, createRng } from '../engine/rng';
import { WORD_GAME, type Fill, type Pace } from './config';
import { CARDS, deal, other, type Owner, type Seeds, type Team } from './deal';

export { CARDS, other };
export type { Fill, Owner, Pace, Seeds, Team };

/**
 * The word game between two teams, or one team against an imaginary rival. Pure: the time comes from outside, as milliseconds.
 * A `Game` holds the key and is never sent to anybody: that is what `view.ts` is for. Every function gives back the very
 * same game when there is nothing to do, so a refused action is one that changes nothing.
 */
export type Id = number;
export type Target = number | 'bell';
export type Role = 'narrator' | 'guesser' | 'owl';
export interface Person {
  readonly role: Role;
  /** An owl without one has only watched so far; one with a team has sat in it, and sits in no other during this game. */
  readonly team: Team | null;
  readonly here: boolean;
  /** An owl who has told in this game and knows the key: they never guess in it. */
  readonly knows?: true;
}
export interface Clue { readonly word: string; readonly number: number }
export interface Walk {
  readonly by: Id;
  readonly card: number;
  readonly since: number;
  /** Not there before this. */
  readonly arrives: number;
  readonly laps: number;
  /** Who has stuck a dart on them. */
  readonly hits: readonly Id[];
  /** Head down until then. */
  readonly lowUntil: number;
}
export interface Opening {
  readonly card: number;
  /** The team that opened it. */
  readonly team: Team;
  readonly by: Id;
  readonly alone: boolean;
}
export interface Booth { readonly fill: Fill | null; readonly votes: Readonly<Record<Id, Fill>> }
/** One line of a drawing, from where the button was pressed to where it was let go. A dot has one point. */
export type Stroke = readonly (readonly [x: number, y: number])[];
/** Lies open for the team whose narrator is telling. A secret of theirs until it is a paper. */
export interface Pad {
  /** For whoever has opened this, by its place in `opens`. */
  readonly opening: number;
  readonly team: Team;
  /** Who has the pen, and until when. Null: nobody yet. */
  readonly by: Id | null;
  readonly ends: number | null;
  readonly strokes: readonly Stroke[];
}
export interface Paper {
  readonly opening: number;
  /** Both null: the ready one, for nobody has drawn anything, or it was taken down. */
  readonly by: Id | null;
  readonly strokes: readonly Stroke[] | null;
}
export type Phase = 'clue' | 'guess' | 'rival' | 'over';
/** The sand of the part that runs. What is left at a moment: `ends - Math.max(now, still)`, and never below nothing. */
export interface Clock {
  readonly part: 'clue' | 'guess';
  /** When it runs out, with everything it stands still for by now. */
  readonly ends: number;
  /** It stands still until then. */
  readonly still: number;
  /** A full glass of this part. */
  readonly full: number;
  /** Who had the microphone last in this part, and whether it has changed hands for time already. */
  readonly teller: Id | null;
  readonly topped: boolean;
}
export interface Game {
  readonly words: readonly string[];
  readonly key: readonly Owner[];
  /** For what a die decides in the middle of the game. A secret like the seeds. */
  readonly die: number;
  readonly first: Team;
  /** The imaginary one: null when two teams play. */
  readonly rival: Team | null;
  readonly people: Readonly<Record<Id, Person>>;
  readonly turn: Team;
  readonly phase: Phase;
  readonly clue: Clue | null;
  /** Right words with this clue. */
  readonly used: number;
  /** In the order they were thrown. */
  readonly darts: readonly { readonly by: Id; readonly on: Target }[];
  readonly walk: Walk | null;
  /** Darts in the air towards the walker. */
  readonly jabs: readonly { readonly by: Id; readonly lands: number }[];
  readonly jabbed: Readonly<Record<Id, number>>;
  /** Wrong words each has opened alone. */
  readonly wrongs: Readonly<Record<Id, number>>;
  readonly opens: readonly Opening[];
  readonly clues: readonly (Clue & { readonly team: Team })[];
  readonly pad: Pad | null;
  /** Finished ones, in the order of their openings: one for everybody who has walked to a wrong word, unless that ended the game. */
  readonly papers: readonly Paper[];
  /** By the team that sits in the booth. */
  readonly booths: Readonly<Record<Team, Booth>>;
  /** What the booths had in the game before. */
  readonly before: Readonly<Record<Team, Fill | null>>;
  readonly poses: Readonly<Record<Team, number>>;
  /** What the raised blind shows: how a narrator stood when the last card opened. */
  readonly shown: { readonly card: number; readonly team: Team; readonly pose: number } | null;
  /** `line`: what the building has to say about it (src/team/wall.ts), a moment later. */
  readonly over: { readonly winner: Team | null; readonly why: 'words' | 'cat' | 'broken'; readonly line?: string } | null;
  /** For every walker who was sent back: whose darts did it. */
  readonly stops: readonly (readonly Id[])[];
  /** Null: a game without a timer, whose clock is always null. Never changes during a game. */
  readonly pace: Pace | null;
  /** Null as well while the imaginary rival plays, and once the game is over. */
  readonly clock: Clock | null;
  /** Who is holding what, and since when: of this turn, and before its time was up. */
  readonly holds: Readonly<Record<Id, { readonly on: Target; readonly at: number }>>;
  /** Turns that would have gone on, had there been any time left. */
  readonly rung: number;
}

export interface Table { readonly narrator: Id; readonly guessers: readonly Id[] }
export interface Setup {
  /** The words of this board, as `boards.ts` has them. */
  readonly words: readonly string[];
  readonly seeds: Seeds;
  /** Both, or one that plays an imaginary rival. */
  readonly teams: Partial<Readonly<Record<Team, Table>>>;
  readonly owls?: readonly Id[];
  readonly before?: Readonly<Record<Team, Fill | null>>;
  /** A game with a timer needs the moment it starts as well. */
  readonly pace?: Pace | null;
  readonly now?: number;
}

const { clue: CLUE, open: OPEN, team: TEAM_SIZE, walk: WALK, jab: JAB, duck: DUCK, timer: TIMER, paper: PAPER } = WORD_GAME;
const TEAMS: readonly Team[] = ['blue', 'red'];

// --- The sand glass

/** A full one whose sand starts at `from`. Null in a game without a timer. */
function glass(pace: Pace | null, part: Clock['part'], from: number, teller: Id | null = null, more = 0): Clock | null {
  if (!pace) return null;
  const full = TIMER.paces[pace][part] + more;
  return { part, ends: from + full, still: from, full, teller, topped: false };
}
const rest = (clock: Clock, now: number): number => clock.ends - Math.max(now, clock.still);
/** It stands still while a card that opened `at` turns, which is seen `now`; a right one puts sand in, and what does not fit is lost. */
function turning(clock: Clock | null, right: boolean, at: number, now: number): Clock | null {
  if (!clock) return null;
  const still = Math.max(clock.still, now + TIMER.stands.card);
  return { ...clock, still, ends: still + (right ? Math.min(clock.full, rest(clock, at) + TIMER.rightMs) : rest(clock, at)) };
}
/** The microphone has gone to somebody else while the sand ran for them. */
function handed(clock: Clock | null, to: Id, now: number): Clock | null {
  if (clock?.part !== 'clue' || clock.teller === to || now >= clock.ends) return clock;
  const tops = !clock.topped && rest(clock, now) < TIMER.micMs;
  return { ...clock, teller: to, ...(tops ? { topped: true, ends: Math.max(now, clock.still) + TIMER.micMs } : {}) };
}
const holdEnds = (at: number): number => at + TIMER.holdMs + TIMER.graceMs;
/** Before zero, or within the hold of the very same card or bell that began before it. */
const inTime = (g: Game, id: Id, on: Target, now: number): boolean => !g.clock || now < g.clock.ends || (g.holds[id]?.on === on && now < holdEnds(g.holds[id].at));

/** Null for a table that nobody can play at. */
export function newGame({ words: on, seeds, teams, owls = [], before = { blue: null, red: null }, pace = null, now = 0 }: Setup): Game | null {
  const playing = TEAMS.filter((t) => teams[t]);
  const most = playing.length === 2 ? TEAM_SIZE.most : TEAM_SIZE.alone;
  const ids = [...playing.flatMap((t) => [teams[t]!.narrator, ...teams[t]!.guessers]), ...owls];
  if (!playing.length || new Set(ids).size !== ids.length) return null;
  if (playing.some((t) => teams[t]!.guessers.length < TEAM_SIZE.least || teams[t]!.guessers.length > most)) return null;
  const rival = playing.length === 2 ? null : other(playing[0]!);
  const { words, key, first } = deal(on, seeds, rival ? playing[0] : undefined);
  const people: Record<Id, Person> = {};
  for (const team of playing) {
    people[teams[team]!.narrator] = { role: 'narrator', team, here: true };
    for (const id of teams[team]!.guessers) people[id] = { role: 'guesser', team, here: true };
  }
  for (const id of owls) people[id] = { role: 'owl', team: null, here: true };
  return {
    words, key, die: deriveSeed(0, ...seeds.key), first, rival, people, turn: first, phase: 'clue', clue: null, used: 0, darts: [], walk: null, jabs: [], jabbed: {}, wrongs: {}, opens: [], clues: [], pad: null, papers: [],
    booths: { blue: { fill: null, votes: {} }, red: { fill: null, votes: {} } }, before, poses: { blue: 0, red: 0 }, shown: null, over: null, stops: [],
    pace, clock: glass(pace, 'clue', now + TIMER.stands.opening, teams[first]?.narrator ?? null, pace ? TIMER.paces[pace].first : 0), holds: {}, rung: 0,
  };
}

// --- What can be asked about a game

const who = (g: Game, test: (p: Person) => boolean): readonly Id[] => Object.entries(g.people).filter(([, p]) => test(p)).map(([id]) => Number(id));
/** Those who are connected. */
export const guessers = (g: Game, team: Team): readonly Id[] => who(g, (p) => p.here && p.role === 'guesser' && p.team === team);
/** Null while the microphone hangs. */
export const narrator = (g: Game, team: Team): Id | null => who(g, (p) => p.role === 'narrator' && p.team === team)[0] ?? null;
/** Darts that open a word from the desk, or ring the bell. */
export const needed = (g: Game, team: Team): number => {
  const n = guessers(g, team).length;
  return Math.max(1, Math.min(n, OPEN.need + (n >= OPEN.many ? 1 : 0)));
};
export const dartsOn = (g: Game, on: Target): readonly Id[] => g.darts.filter((d) => d.on === on).map((d) => d.by);
/** Darts still in somebody's hand. */
export const quiver = (g: Game, id: Id): number => (g.clue ? Math.min(WORD_GAME.darts, g.clue.number + 1) - g.darts.filter((d) => d.by === id).length : 0);
export const isOpen = (g: Game, card: number): boolean => g.opens.some((o) => o.card === card);
/** Words of a team that are still closed. */
export const left = (g: Game, team: Team): number => g.key.filter((owner, card) => owner === team && !isOpen(g, card)).length;
export const barred = (g: Game, booth: Team): readonly Fill[] => WORD_GAME.fills.filter((f) => f === g.before[booth] || f === g.booths[other(booth)].fill);

/** The microphone goes to nobody of the other team, and never to the last pair of hands at the desks. */
export function mayTell(g: Game, id: Id, team: Team): boolean {
  const p = g.people[id];
  if (!p?.here || team === g.rival || narrator(g, team) !== null) return false;
  return p.role === 'guesser' ? p.team === team && guessers(g, team).length > 1 : p.role === 'owl' && (p.team === null || p.team === team);
}
const most = (g: Game): number => (g.rival ? TEAM_SIZE.alone : TEAM_SIZE.most);
/** A chair at the desks for an owl who does not know the key: with the team they sat in before, or else with the shorter one. */
export function maySit(g: Game, id: Id, team: Team): boolean {
  const p = g.people[id];
  if (!p?.here || p.role !== 'owl' || p.knows || team === g.rival || guessers(g, team).length >= most(g)) return false;
  return p.team ? p.team === team : g.rival !== null || guessers(g, team).length <= guessers(g, other(team)).length;
}
/** Whether those who are connected can go on: somebody guesses, and somebody tells or could. */
export const canGoOn = (g: Game, team: Team): boolean =>
  team === g.rival || (guessers(g, team).length > 0 && (narrator(g, team) !== null || Object.keys(g.people).some((id) => mayTell(g, Number(id), team))));

const isCard = (card: unknown): card is number => Number.isInteger(card) && (card as number) >= 0 && (card as number) < CARDS;
const closed = (g: Game, card: unknown): card is number => isCard(card) && !isOpen(g, card);
/** A connected guesser of the team whose turn it is, after its clue, and not on the way to the board. */
const atDesk = (g: Game, id: Id): boolean => {
  const p = g.people[id];
  return g.phase === 'guess' && !!p && p.here && p.role === 'guesser' && p.team === g.turn && g.walk?.by !== id;
};
/**
 * One word, a number from one to nine, and not a word that lies on the board, nor one of the two of a card that has two.
 * A word that holds one of them, or lies within it, is for the teams to argue about.
 */
export function fits(g: Game, word: unknown, number: unknown): boolean {
  if (typeof word !== 'string' || !word || /[\s\d]/u.test(word)) return false;
  if (!Number.isInteger(number) || (number as number) < CLUE.least || (number as number) > CLUE.most) return false;
  const said = word.toLocaleUpperCase('tr');
  return !g.words.some((w) => [w, ...w.split(' ')].some((part) => part.toLocaleUpperCase('tr') === said));
}

const inside = (v: unknown, most: number): boolean => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= most;
/** Whole numbers on the sheet, and not too many of them. */
export const isStroke = (points: unknown): points is Stroke =>
  Array.isArray(points) && points.length > 0 && points.length <= PAPER.points && points.every((p) => Array.isArray(p) && p.length === 2 && inside(p[0], PAPER.w) && inside(p[1], PAPER.h));

/** The points of a drawing. */
export const inkOf = (strokes: readonly Stroke[]): number => strokes.reduce((n, s) => n + s.length, 0);

// --- How it changes

/** What is on the pad counts, and with nothing on it the ready paper is there. */
function closePad(g: Game): Game {
  if (!g.pad) return g;
  const { opening, by, strokes } = g.pad;
  return { ...g, pad: null, papers: [...g.papers, strokes.length ? { opening, by, strokes } : { opening, by: null, strokes: null }] };
}
/** For the last opening. The imaginary rival does not draw. */
const openPad = (g: Game): Game => {
  const pad: Pad = { opening: g.opens.length - 1, team: g.turn, by: null, ends: null, strokes: [] };
  return g.rival ? closePad({ ...g, pad }) : { ...g, pad };
};
/** `from`: when everybody has seen it, and the next glass runs. */
const endTurn = (g: Game, from: number): Game => ({
  ...closePad(g), clue: null, used: 0, darts: [], walk: null, jabs: [], holds: {},
  ...(g.rival ? { phase: 'rival' as const, clock: null } : { turn: other(g.turn), phase: 'clue' as const, clock: glass(g.pace, 'clue', from, narrator(g, other(g.turn))) }),
});
const finish = (g: Game, winner: Team | null, why: 'words' | 'cat' | 'broken'): Game => ({ ...closePad(g), phase: 'over', over: { winner, why }, clue: null, used: 0, darts: [], walk: null, jabs: [], clock: null, holds: {} });

/** The first wrong word of a booth settles what is in it. */
function fillBooth(g: Game, team: Team): Game {
  const booth = g.booths[team];
  if (booth.fill) return g;
  const off = barred(g, team);
  const free = WORD_GAME.fills.filter((f) => !off.includes(f));
  const count = (f: Fill): number => Object.values(booth.votes).filter((v) => v === f).length;
  const most = Math.max(...free.map(count));
  const tied = free.filter((f) => count(f) === most);
  const fill = tied[Math.floor(createRng(deriveSeed(g.die, team === 'blue' ? 1 : 2))() * tied.length)]!;
  const others = g.booths[other(team)];
  // The other booth cannot have the same any more: whoever wished it there has their dart back
  const votes = others.fill ? others.votes : Object.fromEntries(Object.entries(others.votes).filter(([, v]) => v !== fill));
  const booths = { ...g.booths, [team]: { ...booth, fill }, [other(team)]: { ...others, votes } };
  return { ...g, booths };
}

/** `at`: when it opened, which says whether it was in time. `now`: when the room sees it, and nobody before; no glass starts earlier. */
function openCard(g: Game, card: number, by: Id, alone: boolean, now: number, at = now): Game {
  const owner = g.key[card]!;
  const team = g.turn;
  const right = owner === team;
  let next: Game = {
    ...g, opens: [...g.opens, { card, team, by, alone }], darts: g.darts.filter((d) => d.on !== card), walk: null, jabs: [],
    shown: { card, team, pose: g.poses[team] }, clock: turning(g.clock, right, at, now),
    ...(alone && !right ? { wrongs: { ...g.wrongs, [by]: (g.wrongs[by] ?? 0) + 1 } } : {}),
  };
  if (!right) next = fillBooth(next, team);
  if (owner === 'cat') return finish(next, other(team), 'cat');
  if (owner !== 'none' && left(next, owner) === 0) return finish(next, owner, 'words');
  const seen = now + TIMER.stands.card;
  // The number and one more
  if (!right || g.used >= g.clue!.number) {
    const ended = endTurn(next, seen + TIMER.stands.turn);
    return alone && !right ? openPad(ended) : ended;
  }
  // After zero it was the last one
  return g.clock && at >= g.clock.ends ? endTurn({ ...next, rung: g.rung + 1 }, seen + TIMER.stands.rung) : { ...next, used: g.used + 1 };
}

const padEnds = (g: Game): number => (g.pad && g.pad.ends !== null ? g.pad.ends + PAPER.graceMs : Infinity);
/** What was sent in time may still be on its way, and so may the end of a hold that has begun. */
const clockEnds = (g: Game): number => (g.clock ? Math.max(g.clock.ends + TIMER.graceMs, ...Object.values(g.holds).map((h) => holdEnds(h.at))) : Infinity);
/** The next moment at which `advance` has something to do; null when only people can change anything. */
export function due(g: Game): number | null {
  if (g.walk) return Math.min(g.walk.arrives, ...g.jabs.map((j) => j.lands));
  const next = Math.min(padEnds(g), clockEnds(g));
  return next === Infinity ? null : next;
}
/** Everything that is due: darts that land, whoever has arrived, and a turn whose time is up. In the order it happens, and never the end of more than one turn. */
export function advance(g: Game, now: number): Game {
  const walk = g.walk;
  if (!walk) {
    if (now >= padEnds(g)) return advance(closePad(g), now);
    // The next turn begins now and not when this one should have ended: nobody loses time to a room that was asleep
    return now >= clockEnds(g) ? endTurn({ ...g, rung: g.rung + 1 }, now + TIMER.stands.rung) : g;
  }
  const jab = [...g.jabs].sort((a, b) => a.lands - b.lands)[0];
  if (jab && jab.lands <= Math.min(now, walk.arrives)) {
    const jabs = g.jabs.filter((j) => j !== jab);
    if (jab.lands < walk.lowUntil) return advance({ ...g, jabs }, now);
    const hits = [...walk.hits, jab.by];
    return advance(hits.length >= JAB.hits ? { ...g, walk: null, jabs: [], stops: [...g.stops, [...new Set(hits)]] } : { ...g, walk: { ...walk, hits }, jabs }, now);
  }
  return walk.arrives <= now ? openCard(g, walk.card, walk.by, true, now, walk.arrives) : g;
}

export type Action =
  | { readonly type: 'clue'; readonly word: string; readonly number: number }
  | { readonly type: 'dart'; readonly on: Target }
  | { readonly type: 'undart'; readonly on: Target }
  /** From the desk. */
  | { readonly type: 'open'; readonly card: number }
  | { readonly type: 'pass' }
  | { readonly type: 'walk'; readonly card: number }
  | { readonly type: 'recall' }
  | { readonly type: 'duck' }
  | { readonly type: 'jab' }
  /** The narrator opens one of the imaginary rival's words. */
  | { readonly type: 'rival'; readonly card: number }
  | { readonly type: 'mic'; readonly team: Team }
  /** From the owls to the desks, or from there to the owls. */
  | { readonly type: 'sit'; readonly to: Team | 'owl' }
  | { readonly type: 'pose'; readonly pose: number }
  | { readonly type: 'wish'; readonly fill: Fill }
  | { readonly type: 'unwish' }
  /** Takes the pen of the pad that lies open for their team. */
  | { readonly type: 'pencil' }
  /** A line, when it is finished. */
  | { readonly type: 'stroke'; readonly points: Stroke }
  /** That is all: the paper is finished. */
  | { readonly type: 'drawn' }
  /** Has begun to hold a card that can be opened from the desk, or the bell; and has let go again. */
  | { readonly type: 'hold'; readonly on: Target }
  | { readonly type: 'unhold' };

function apply(g: Game, id: Id, a: Action, now: number): Game {
  const p = g.people[id];
  if (!p || !p.here || g.phase === 'over') return g;
  switch (a.type) {
    case 'clue': {
      if (g.phase !== 'clue' || p.role !== 'narrator' || p.team !== g.turn || !fits(g, a.word, a.number)) return g;
      const clue = { word: a.word, number: a.number };
      return { ...closePad(g), phase: 'guess', clue, used: 0, darts: [], clues: [...g.clues, { ...clue, team: g.turn }], clock: glass(g.pace, 'guess', now) };
    }
    case 'dart': {
      if (!atDesk(g, id) || (g.clock && now >= g.clock.ends) || quiver(g, id) <= 0 || g.darts.some((d) => d.by === id && d.on === a.on)) return g;
      // The bell, like passing, only after a guess
      if (a.on === 'bell' ? g.used === 0 : !closed(g, a.on)) return g;
      return { ...g, darts: [...g.darts, { by: id, on: a.on }] };
    }
    case 'undart': {
      const darts = g.darts.filter((d) => d.by !== id || d.on !== a.on);
      return atDesk(g, id) && !(g.clock && now >= g.clock.ends) && darts.length < g.darts.length ? { ...g, darts } : g;
    }
    case 'open':
      return atDesk(g, id) && !g.walk && closed(g, a.card) && inTime(g, id, a.card, now) && dartsOn(g, a.card).length >= needed(g, g.turn) ? openCard(g, a.card, id, false, now) : g;
    case 'pass':
      return atDesk(g, id) && !g.walk && g.used > 0 && inTime(g, id, 'bell', now) && dartsOn(g, 'bell').length >= needed(g, g.turn) ? endTurn(g, now + TIMER.stands.turn) : g;
    case 'walk': {
      // Nobody walks after zero, but what they sent before it may come a little later
      if (!atDesk(g, id) || g.walk || !closed(g, a.card) || !(!g.clock || now < g.clock.ends + TIMER.graceMs || inTime(g, id, a.card, now))) return g;
      const laps = Math.min(WALK.laps, g.wrongs[id] ?? 0);
      return { ...g, jabs: [], walk: { by: id, card: a.card, since: now, arrives: now + WALK.ms + laps * WALK.lapMs, laps, hits: [], lowUntil: 0 } };
    }
    case 'recall':
      return g.walk?.by === id ? { ...g, walk: null, jabs: [] } : g;
    case 'duck':
      return g.walk?.by === id && (g.walk.lowUntil === 0 || now >= g.walk.lowUntil + DUCK.restMs) ? { ...g, walk: { ...g.walk, lowUntil: now + DUCK.ms } } : g;
    case 'jab': {
      if (!g.walk || !atDesk(g, id) || now < (g.jabbed[id] ?? -Infinity) + JAB.everyMs) return g;
      return { ...g, jabs: [...g.jabs, { by: id, lands: now + JAB.flyMs }], jabbed: { ...g.jabbed, [id]: now } };
    }
    case 'rival':
      return g.phase === 'rival' && p.role === 'narrator' && closed(g, a.card) && g.key[a.card] === g.rival ? rivalOpens(g, a.card, id, now) : g;
    case 'mic': {
      if (!TEAMS.includes(a.team) || !mayTell(g, id, a.team)) return g;
      const without = letGoOfPen(dropDarts(g, id), id);
      return { ...without, people: { ...g.people, [id]: { role: 'narrator', team: a.team, here: true } }, clock: a.team === g.turn ? handed(g.clock, id, now) : g.clock };
    }
    case 'sit': {
      // Not the last pair of hands: a game that cannot go on is broken off and counts for nothing, so nobody gets to choose that
      if (a.to === 'owl') return p.role === 'guesser' && guessers(g, p.team!).length > 1 ? watching(g, id, false) : g;
      return TEAMS.includes(a.to) && maySit(g, id, a.to) ? { ...g, people: { ...g.people, [id]: { role: 'guesser', team: a.to, here: true } } } : g;
    }
    case 'pose':
      return p.role === 'narrator' && Number.isInteger(a.pose) && a.pose >= 0 && a.pose < WORD_GAME.poses && g.poses[p.team!] !== a.pose ? { ...g, poses: { ...g.poses, [p.team!]: a.pose } } : g;
    case 'wish':
    case 'unwish': {
      // Only the team that waits, and for the booth of the other
      if (g.rival || p.role !== 'guesser' || p.team === g.turn) return g;
      const team = other(p.team!);
      const booth = g.booths[team];
      if (booth.fill) return g;
      if (a.type === 'unwish') return unwished(g, id);
      if (!WORD_GAME.fills.includes(a.fill) || barred(g, team).includes(a.fill) || booth.votes[id] === a.fill) return g;
      return { ...g, booths: { ...g.booths, [team]: { ...booth, votes: { ...booth.votes, [id]: a.fill } } } };
    }
    case 'hold': {
      // Only before zero: whatever is remembered here has begun in time. A dart that is missing or somebody at the board may be
      // settled before it is over, and whether it opens anything is for `open` and `pass` to say
      if (!g.clock || now >= g.clock.ends || !atDesk(g, id) || !(a.on === 'bell' || closed(g, a.on))) return g;
      return { ...g, holds: { ...g.holds, [id]: { on: a.on, at: now } } };
    }
    case 'unhold':
      return letGo(g, id);
    case 'pencil':
      return g.pad && g.pad.by === null && p.role === 'guesser' && p.team === g.pad.team ? { ...g, pad: { ...g.pad, by: id, ends: now + PAPER.ms } } : g;
    case 'stroke': {
      if (g.pad?.by !== id || !isStroke(a.points)) return g;
      // The last line ends where the ink does. There is always some left: a pad without any has been closed
      const ink = PAPER.ink - inkOf(g.pad.strokes);
      const next = { ...g, pad: { ...g.pad, strokes: [...g.pad.strokes, a.points.slice(0, ink)] } };
      return next.pad.strokes.length >= PAPER.strokes || a.points.length >= ink ? closePad(next) : next;
    }
    case 'drawn':
      return letGoOfPen(g, id);
    default:
      return g;
  }
}
/** Nobody else gets it. A broken line is no reason: whoever is back in time goes on. */
const letGoOfPen = (g: Game, id: Id): Game => (g.pad?.by === id ? closePad(g) : g);
function letGo(g: Game, id: Id): Game {
  if (!g.holds[id]) return g;
  const { [id]: _, ...holds } = g.holds;
  return { ...g, holds };
}
function rivalOpens(g: Game, card: number, by: Id, now: number): Game {
  const next: Game = {
    ...g, opens: [...g.opens, { card, team: g.rival!, by, alone: false }], shown: null, phase: 'clue', clock: glass(g.pace, 'clue', now + TIMER.stands.card + TIMER.stands.turn, by),
  };
  return left(next, g.rival!) === 0 ? finish(next, g.rival, 'words') : next;
}

/** What a person asks for. `id` is what the server knows of the sender; nothing else of theirs is believed. */
export function act(g: Game, id: Id, action: Action, now: number): Game {
  const due = advance(g, now);
  return typeof action === 'object' && action !== null ? apply(due, id, action, now) : due;
}

function dropDarts(from: Game, id: Id): Game {
  const g = letGo(from, id);
  const walks = g.walk?.by === id;
  if (!walks && !g.darts.some((d) => d.by === id)) return g;
  return { ...g, darts: g.darts.filter((d) => d.by !== id), ...(walks ? { walk: null, jabs: [] } : {}) };
}
/** Takes back what somebody wished for a booth that is still empty. */
function unwished(g: Game, id: Id): Game {
  const team = TEAMS.find((t) => !g.booths[t].fill && g.booths[t].votes[id] !== undefined);
  if (!team) return g;
  const { [id]: _, ...votes } = g.booths[team].votes;
  return { ...g, booths: { ...g.booths, [team]: { ...g.booths[team], votes } } };
}
/** The connection is gone. A narrator's place is free at once; a guesser's is kept, and no longer counts. */
export function leave(g: Game, id: Id, now: number): Game {
  const due = advance(g, now);
  const p = due.people[id];
  if (!p?.here) return due;
  // Whoever has only watched is not kept: nothing of theirs is here, and every line that looks in once would stay for good
  if (p.role === 'owl' && p.team === null) {
    const { [id]: _, ...people } = due.people;
    return { ...due, people };
  }
  const away: Person = p.role === 'narrator' ? { role: 'owl', team: p.team, here: false, knows: true } : { ...p, here: false };
  return { ...dropDarts(due, id), people: { ...due.people, [id]: away } };
}
/** Back again, or new: whoever is new watches at first, as does a guesser whose chair has been taken. */
export function join(g: Game, id: Id, now: number): Game {
  const due = advance(g, now);
  const p = due.people[id];
  if (p?.here) return due;
  const back: Person = !p ? { role: 'owl', team: null, here: true } : p.role === 'guesser' && guessers(due, p.team!).length >= most(due) ? { ...p, role: 'owl', here: true } : { ...p, here: true };
  return { ...(back.role === 'owl' ? letGoOfPen(due, id) : due), people: { ...due.people, [id]: back } };
}
/** Who may not guess any more, on whatever line: they watch, and `knows` says that they have seen the key. */
export function watching(g: Game, id: Id, knows: boolean): Game {
  const p = g.people[id];
  if (!p || p.role === 'narrator' || (p.role === 'owl' && (p.knows || !knows))) return g;
  return { ...letGoOfPen(unwished(dropDarts(g, id), id), id), people: { ...g.people, [id]: { ...p, role: 'owl', ...(knows ? { knows } : {}) } } };
}
/** Broken off by the room: nobody has won. */
export const abandon = (g: Game): Game => (g.over ? g : finish(g, null, 'broken'));
/** Takes a finished paper down: the ready one is there instead. Also when the game is over. */
export const tear = (g: Game, opening: number): Game =>
  g.papers.some((p) => p.opening === opening && p.strokes) ? { ...g, papers: g.papers.map((p) => (p.opening === opening ? { opening, by: null, strokes: null } : p)) } : g;

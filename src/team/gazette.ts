import { CAT_STORY, FILLERS, LEADS, MASTHEAD, ONE_CAT_STORY, STORIES, TABLE_COLUMNS, type GazetteStat } from '../content/gazette';
import { CAT_STORIES } from '../content/cat-game';
import { LOBBY_FUN } from '../content/lobby-fun';
import { TEAM_BOTS } from '../content/team-bots';
import { GUIDE } from '../content/team-guide';
import { TEAM_TOOLS } from '../content/team-tools';
import { createRng, shuffled } from '../engine';
import { deriveSeed } from '../engine/rng';
import type { FinalFloor, FinalPerson, NightNumbers, ServerMessage } from './protocol';
import { isLoot, type Thing } from './things';
import { TEAM_TITLES } from './words';

type End = Extract<ServerMessage, { t: 'end' }>;

export interface Headline {
  readonly head: string;
  readonly sub: string;
}

/** A story about one person, and the award they get for the same thing. */
export interface GazetteStory extends Headline {
  readonly stat: GazetteStat;
  readonly id: number;
  readonly name: string;
  readonly award: string;
}

export interface GazetteRow {
  readonly id: number;
  /** null for a cat. */
  readonly home: number | null;
  /** One text per column of `TABLE_COLUMNS`. */
  readonly cells: readonly string[];
  /** A co-worker: whoever prints the row marks the name. */
  readonly bot?: true;
}

/** The front page. Every client builds the same one from the same `end` message. */
export interface Gazette {
  readonly name: string;
  readonly motto: string;
  /** The building and the number of the issue. */
  readonly issue: string;
  readonly building: string;
  readonly lead: Headline;
  readonly stories: readonly GazetteStory[];
  readonly cats: Headline | null;
  /** The co-workers, who only appear as a group. */
  readonly mates: Headline | null;
  readonly fillers: readonly string[];
  readonly table: readonly GazetteRow[];
}

/** The place in this list goes into the choice of the wording: new ones go to the end. */
export const ALL_STORIES: typeof STORIES = [
  ...STORIES.map((s) => (s.stat === 'asGuest' ? { ...s, lines: [...s.lines, { head: 'Komşu hakkı', sub: GUIDE.guest.morning.helped }] } : s)), ...CAT_STORIES,
  { stat: 'loots', from: 1, award: GUIDE.guest.stamps.gotAway, lines: [{ head: 'Gecenin yağması', sub: GUIDE.guest.morning.looted }] },
  { stat: 'shamed', from: 1, award: GUIDE.guest.stamps.rude, lines: [{ head: 'Kapı dışarı edilen masum', sub: GUIDE.guest.morning.rude }] },
  { stat: 'bumps', from: 3, award: TEAM_TOOLS.chair.name, lines: [{ head: TEAM_TOOLS.gazette.chair.head, sub: TEAM_TOOLS.gazette.chair.text }] },
];
export const nameOfThing = (thing: Thing): string => (isLoot(thing) ? GUIDE.guest.things[thing] : TEAM_TOOLS[thing].name);

interface Player {
  readonly id: number;
  readonly name: string;
  readonly home: number;
  readonly numbers: NightNumbers;
  readonly bot: boolean;
}

const MAX_STORIES = 3;
const COLUMNS = 3;
/** A first place shared by more than this part of the crew is nobody's story. */
const SHARED_BY = 1 / 4;
/** The floor's best has to have given this many times the answers of somebody who was not seen all night. */
const IDLE_FACTOR = 4;
const OWL = GUIDE.owl.mark;

const SALT = { stories: 1, lead: 2, fillers: 3, cats: 4 } as const;

/** One number out of texts and numbers. */
function seedOf(parts: readonly (string | number)[]): number {
  return deriveSeed(0x6a2e, ...parts.flatMap((part) => (typeof part === 'number' ? [part] : [...part].map((c) => c.codePointAt(0)!))));
}

function filled({ head, sub }: Headline, values: Readonly<Record<string, string | number>>): Headline {
  const fill = (text: string): string => text.replace(/\{([^}]+)\}/g, (_, key: string) => String(values[key] ?? ''));
  return { head: fill(head), sub: fill(sub) };
}

/**
 * The page about one round; null when the server has sent no numbers to write about.
 *
 * What changes from one issue to the next is a turn, not a throw of dice: the wording of a
 * story, the lead and the small print move on by one with every round of the same people.
 */
export function buildGazette(end: End): Gazette | null {
  const { building, round, people } = end;
  const everybody = playersOf(people);
  const players = everybody.filter((p) => !p.bot);
  if (round === undefined || players.length === 0) return null;
  const cats = people.filter((p) => p.home === null);
  const bots = everybody.length - players.length;
  const seed = seedOf([building, ...[...people].sort((a, b) => a.id - b.id).flatMap((p) => [p.id, p.name])]);
  /** One of several texts for the same thing. */
  const turn = <T>(all: readonly T[], ...salt: number[]): T => all[(deriveSeed(seed, ...salt) % all.length + round) % all.length]!;

  const stories = pickStories(end).map((pick) => tell(pick, (stat, lines) => turn(lines, SALT.stories, ALL_STORIES.findIndex((s) => s.stat === stat)), end.news?.looted ? nameOfThing(end.news.looted.thing) : ''));
  const fillers = shuffled(createRng(deriveSeed(seed, SALT.fillers)), FILLERS);
  // A first issue has nothing to put right in the one before it
  const print: string[] = fillers.map((_, i) => fillers[(i + round * 2) % fillers.length]!).filter((text) => round > 1 || !text.startsWith('DÜZELTME'));
  // Whoever took the phone of the waiting room along is worth a line of the small print
  const keeper = end.pager === undefined ? undefined : players.find((p) => p.id === end.pager);
  const { chosen, stolen } = end.news ?? {};
  if (chosen) print.unshift(`${TEAM_TOOLS.gazette.chosen.head}. ${filled({ head: '', sub: TEAM_TOOLS.gazette.chosen.text }, { n: chosen.floor + 1, alet: nameOfThing(chosen.tool) }).sub}`);
  if (stolen) print.unshift(`${TEAM_TOOLS.gazette.stolen.head}. ${filled({ head: '', sub: TEAM_TOOLS.gazette.stolen.text }, { alet: nameOfThing(stolen) }).sub}`);
  if (keeper) print.unshift(LOBBY_FUN.pager.story.head + '. ' + filled({ head: '', sub: LOBBY_FUN.pager.story.text }, { ad: keeper.name }).sub);
  return {
    name: MASTHEAD.name, motto: MASTHEAD.motto, building,
    issue: filled({ head: MASTHEAD.issue, sub: '' }, { bina: building, n: round }).head,
    lead: pickLead(end, players.length, (all) => turn(all, SALT.lead)),
    stories,
    cats: cats.length === 0 ? null : filled(turn<Headline>(cats.length === 1 ? ONE_CAT_STORY : CAT_STORY, SALT.cats), { n: cats.length }),
    mates: bots === 0 ? null : filled({ head: TEAM_BOTS.gazette.filler.head, sub: TEAM_BOTS.gazette.filler.text }, { n: bots }),
    // The small print has two places, and what finds no column above comes first
    fillers: print.slice(0, 2 - Math.max(0, stories.length + Number(cats.length > 0) + Number(bots > 0) - COLUMNS)),
    table: tableOf(people),
  };
}

/** Whom there is a column for, next to the stories; the others go into the small print. */
export function besides({ stories, cats, mates }: Gazette): { readonly beside: readonly Headline[]; readonly below: readonly Headline[] } {
  const groups = [cats, mates].filter((g) => g !== null);
  const free = COLUMNS - stories.length;
  return { beside: [...stories, ...groups.slice(0, free)], below: groups.slice(free) };
}

// --- The lead -------------------------------------------------------------------------

function pickLead({ building, floors, full, asleep }: End, count: number, turn: (all: readonly Headline[]) => Headline): Headline {
  const values = { bina: building.toLocaleUpperCase('tr'), kisi: count, katlar: floors.length };
  // "Bütün katlar" says nothing about a building with a single one
  if (full) return filled(floors.length === 1 ? LEADS.full[0] : turn(LEADS.full), values);
  if (asleep) return filled(turn(LEADS.asleep), values);
  const worst = (of: (f: FinalFloor) => boolean): number =>
    floors.reduce((at, f, i) => (of(f) && (at < 0 || f.rank > floors[at]!.rank) ? i : at), -1);
  if (floors.some((f) => f.alive)) {
    const fallen = worst((f) => !f.alive);
    if (fallen >= 0) return filled(turn(LEADS.fell), { ...values, kat: fallen + 1 });
    // Everybody is standing and it still was no full house: a floor slept through a night,
    // because nobody of its crew was connected. It stayed dark, but no lights went out.
    if (floors.length > 1) return filled(LEADS.fell[0], { ...values, kat: worst((f) => f.slept > 0) + 1 || 1 });
    return filled(LEADS.asleep[0], values);
  }
  return filled(turn(LEADS.allFell), values);
}

// --- The stories ----------------------------------------------------------------------

/** What somebody may be written about, and how much they stood out by it. */
interface Contest {
  readonly story: (typeof STORIES)[number];
  /** Everybody who shares the first place. */
  readonly leaders: readonly Player[];
  readonly standsOut: number;
}

interface Pick {
  readonly story: Contest['story'];
  readonly who: Player;
}

const playersOf = (people: readonly FinalPerson[]): readonly Player[] =>
  people.flatMap(({ id, name, home, numbers, bot }) => (home !== null && numbers ? [{ id, name, home, numbers, bot: bot === true }] : []));

/** Right or wrong: whoever pressed fourteen wrong keys was certainly seen. */
const answersOf = ({ numbers: { solved, wrong } }: Player): number => solved + wrong;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length === 0 ? 0 : sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * How far one number is from those of the others, in steps that mean the same for every number.
 * A count is measured by its `from`, for ten signals are nothing next to ten wrong keys. Then it
 * is compared with a place halfway between the runner-up and the ordinary player: somebody hard on
 * the leader's heels takes away from the story, but not all of it. The root is what a count wavers
 * by on its own, so that neither four rides against one nor 58 alarms against 50 look like a feat.
 */
function distance(value: number, others: readonly number[], closest: number, unit: number): number {
  const usual = (closest + median(others)) / 2 / unit;
  return Math.abs(value / unit - usual) / Math.sqrt(usual + 1);
}

function contestOf(story: Contest['story'], players: readonly Player[], { floors, lit, news }: End): Contest | null {
  const { stat, from } = story;
  if (stat === 'idle') {
    const best = floors.map((_, i) => Math.max(0, ...players.filter((p) => p.home === i).map(answersOf)));
    // Next to somebody who did nearly nothing either, nobody is missed
    const missed = players.filter((p) => (best[p.home] ?? 0) >= IDLE_FACTOR * Math.max(1, answersOf(p)));
    const fewest = Math.min(...missed.map(answersOf));
    const leaders = missed.filter((p) => answersOf(p) === fewest);
    if (leaders.length === 0) return null;
    const others = players.filter((p) => p !== leaders[0]).map(answersOf);
    return { story, leaders, standsOut: distance(fewest, others, Math.min(...others), ALL_STORIES.find((s) => s.stat === 'solved')!.from) };
  }
  const most = Math.max(...players.map((p) => p.numbers[stat]));
  const leaders = players.filter((p) => p.numbers[stat] === most);
  if (most < from) return null;
  // It is about the one thing that is known by name
  if (stat === 'loots' && !leaders.some((p) => p.id === news?.looted?.by)) return null;
  if (leaders.length > Math.max(1, players.length * SHARED_BY)) return null;
  // Every floor sends somebody down: it is a story only when one did it alone, and the light came back
  if (stat === 'basement' && (!lit || leaders.length > 1)) return null;
  const others = players.filter((p) => p !== leaders[0]).map((p) => p.numbers[stat]);
  return { story, leaders, standsOut: distance(most, others, Math.max(0, ...others), from) };
}

/**
 * At most three, those who stand out most. What the last issue has printed steps back one place
 * behind what it has not, so the page changes from round to round even when the people do not.
 * Only whoever leads a number gets its story, and nobody gets two: what the same person leads as
 * well is left out, and does not go to the second best, whom the table would prove wrong.
 *
 * Co-workers are what the others are measured by, but there is no story about one of them: what one
 * of them leads is not news.
 */
function pickStories(end: End): readonly Pick[] {
  const players = playersOf(end.people);
  if (players.length === 0) return [];
  // The order in the content decides between two that are level
  const contests = ALL_STORIES.flatMap((story) => contestOf(story, players, end) ?? [])
    .map((c) => ({ ...c, leaders: c.leaders.filter((p) => !p.bot) })).filter((c) => c.leaders.length > 0).sort((a, b) => b.standsOut - a.standsOut);
  const order = [...contests];
  const isOld = ({ story }: Contest): boolean => end.last?.includes(story.stat) === true;
  for (let i = order.length - 2; i >= 0; i--) {
    if (isOld(order[i]!) && !isOld(order[i + 1]!)) [order[i], order[i + 1]] = [order[i + 1]!, order[i]!];
  }
  const chances = (p: Player): number => contests.filter((c) => c.leaders.includes(p)).length;
  const picks: (Pick & { readonly at: number })[] = [];
  for (const contest of order) {
    if (picks.length === MAX_STORIES) break;
    // Of several who are level, the one with the fewest other ways into the paper
    const who = contest.leaders.filter((p) => !picks.some((s) => s.who === p)).sort((a, b) => chances(a) - chances(b) || a.id - b.id)[0];
    if (who) picks.push({ story: contest.story, who, at: contests.indexOf(contest) });
  }
  // On the page the strongest comes first all the same
  return picks.sort((a, b) => a.at - b.at);
}

/** What the page about this round prints, for the `last` of the next one. */
export const printedStats = (end: End): readonly GazetteStat[] => pickStories(end).map(({ story }) => story.stat);

/** Whether a line is true of these numbers; most say nothing that could be wrong. */
function holds(line: Headline, stat: GazetteStat, { solved, coffees, wrong, caught }: NightNumbers): boolean {
  if (stat === 'idle') return solved === 0 || !line.sub.startsWith('Alarm çözmedi');
  if (stat === 'coffees') return coffees * 2 >= solved || !line.sub.includes('alarm sayısına yaklaştı');
  if (stat === 'slandered') return wrong > 0 || !line.sub.includes('yanlış basıyordu');
  // As the cat of two nights, caught in one of them, nobody got away every time
  if (stat === 'paws') return caught === 0 || !line.sub.includes('yakayı kurtardı');
  return true;
}

function tell({ story: { stat, award, lines }, who }: Pick, turn: (stat: GazetteStat, lines: readonly Headline[]) => Headline, thing: string): GazetteStory {
  const line = turn(stat, lines.filter((l) => holds(l, stat, who.numbers)));
  return { stat, id: who.id, name: who.name, award, ...filled(line, { ad: who.name, n: stat === 'idle' ? who.numbers.solved : who.numbers[stat], şey: thing }) };
}

// --- The table ------------------------------------------------------------------------

/** By floor, then by name; the cats at the end. */
function tableOf(people: readonly FinalPerson[]): readonly GazetteRow[] {
  const names = new Intl.Collator('tr', { numeric: true });
  const floor = (p: FinalPerson): number => p.home ?? Infinity;
  return [...people]
    .sort((a, b) => (floor(a) === floor(b) ? 0 : floor(a) - floor(b)) || names.compare(a.name, b.name) || a.id - b.id)
    .map(({ id, name, home, title, numbers: n, bot }) => ({
      id, home, ...(bot ? { bot } : {}),
      cells: [
        name, home === null ? '' : String(home + 1),
        ...[n?.solved, n?.wrong, n?.coffees, n?.rides, n?.chains].map((v) => (v === undefined || home === null ? '' : String(v))),
        home === null ? OWL : TEAM_TITLES[title].name,
      ],
    }));
}

/**
 * A cell for a spreadsheet: a tab or a line break would start another cell, a quotation mark in
 * front would swallow the ones that follow, and the other signs would make a formula of a name.
 */
export const cell = (text: string): string => text.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').replace(/^["'=+\-@\s]+/, '').trim();

/** The table for the clipboard. The date and the result come from the screen, which knows the calendar. */
export function tableText({ building, table }: Gazette, date: string, result: string): string {
  const rows = [TABLE_COLUMNS, ...table.map(({ cells: [name, ...rest], bot }) => [bot ? `${name} (${TEAM_BOTS.mark})` : name!, ...rest]), [], [building, date, result]];
  return rows.map((cells) => cells.map(cell).join('\t')).join('\n');
}

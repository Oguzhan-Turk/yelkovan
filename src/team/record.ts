import { isPlayerId } from '../meta/buildings';
import { newsLine, titleLine, WORD_TITLES } from '../content/word-wall';
import { toLook } from '../meta/look';
import { isWearCode } from '../meta/wardrobe';
import { TEAM } from './config';
import { cleanBuilding, type FinalFloor, type FinalPerson, type House, type PastWords, type Photo, type Row, type SeasonTable, type ServerMessage, type WallRow, type WallTitle } from './protocol';
import type { Draw } from '../word-game/boards';
import { PACES, type Pace } from '../word-game/config';
import type { Tally } from '../word-game/tally';
import { weekOf } from '../meta/team-record';
import { addGame, emptied, lastOf, mergeInWall, NEW_WALL, readWall, recentOf, renumber, retitled, streakOf, without, writeWall, type Wall } from './wall';
import type { Counted, Held, TitleId } from './word-titles';
import { holderOf, oneMoreGame, readFlag, renumbered, signOf, type Carrier, type Flag } from './flag';
import { readMirror, type Mirror } from './mirror';
import { readLift, type LiftSetting } from './lift';
import type { Twist } from './week';
import { BUILDING_NAMES, TEAM_TITLES, type TeamTitle } from './words';

/**
 * What a building remembers (docs/game-design-faz-9.md §8). Pure: the result of a round and the
 * number of the day go in, the next record comes out. Who has a clock and a place to keep it is
 * the server's business. Everything in it is bounded, so that nobody with the link can fill it up.
 */

type End = Extract<ServerMessage, { t: 'end' }>;

/** What is counted per person and season, in the order it is written down and sent. `short`: those of `full` that came after too few nights to be worth two points. */
export const COUNTS = ['rounds', 'full', 'solved', 'wrong', 'coffees', 'paws', 'caught', 'detective', 'slandered', 'short', 'loots', 'grabs'] as const;
export type Counts = Readonly<Record<(typeof COUNTS)[number], number>>;
const NOTHING = Object.fromEntries(COUNTS.map((key) => [key, 0])) as unknown as Counts;

/** Deliberately simple: being quick brings nothing, or the same person would win every time. */
export const scoreOf = ({ rounds, full, short, paws, detective }: Counts): number => rounds + 2 * full - short + 2 * paws + detective;

const add = (a: Counts, b: Counts): Counts => Object.fromEntries(COUNTS.map((key) => [key, a[key] + b[key]])) as unknown as Counts;

/** Somebody who has been here for a round. */
export interface Member {
  /** What the others may call them by: a number that means nothing anywhere else. */
  readonly n: number;
  /** Secret ids from their profiles, the latest last. More than one after two entries became one. */
  readonly ids: readonly string[];
  /** Ids of whoever has pressed this name in the list, and on which evening: good for the name and the numbers, and for nothing else. */
  readonly claimed?: readonly (readonly [id: string, evening: number])[];
  /** As they called themselves last. */
  readonly name: string;
  /** Evenings they were here, playing or watching. */
  readonly visits: number;
  /** The last of those evenings, by the number of the day it began. */
  readonly evening: number;
  /** This season. */
  readonly counts: Counts;
}

export interface PastSeason extends SeasonTable {
  /** The first three when it was closed, and what they had. */
  readonly top: readonly (readonly [name: string, score: number])[];
  /** When the word game was played in it: the first three of the wall, and who had which title that day. */
  readonly words?: PastWords;
}

/** What this season has to show for itself: rounds that counted (word games are counted by the wall), and the day it began. */
export interface Ripening {
  readonly rounds: number;
  readonly since: number;
}
const green = (since: number): Ripening => ({ rounds: 0, since });
/** Enough has been played, and long enough ago, for the season to be closed; nothing closes it by itself. */
export const isRipe = ({ ripening, wall }: BuildingRecord, day: number): boolean =>
  ripening.rounds + (wall?.count ?? 0) >= TEAM.building.ripe.games && day - ripening.since >= TEAM.building.ripe.days;

export interface BuildingRecord {
  readonly name: string;
  /** The one it came with; an empty name brings it back. */
  readonly first: string;
  /** Secret id of whoever it belongs to; null: whoever comes in first. */
  readonly owner: string | null;
  /** Somebody has been in. */
  readonly entered: boolean;
  /** Rounds over its whole life: the number of the gazette's issue. */
  readonly rounds: number;
  /** Of those, how many the whole building saw through. */
  readonly full: number;
  /** Different weeks somebody played in, and the last of them. */
  readonly weeks: number;
  readonly lastWeek: number | null;
  /** Different evenings on which a night was played, and the last of them: what is on tonight follows from it (week.ts). */
  readonly evenings: number;
  readonly lastEvening: number | null;
  /** What the lift was set to when it was called last. */
  readonly lift?: LiftSetting;
  /** As `season` needs it. */
  readonly ripening: Ripening;
  /** Number of the day it was last played in, or opened on. */
  readonly playedOn: number;
  /** Number of the running season. */
  readonly season: number;
  /** Number of the next person who is new here. */
  readonly next: number;
  readonly people: readonly Member[];
  /** Of the last rounds, the latest first. */
  readonly photos: readonly Photo[];
  /** Closed seasons, the latest last. */
  readonly past: readonly PastSeason[];
  /** Minutes in which nobody but co-workers kept the building awake, and the day they were counted on. */
  readonly alone?: { readonly day: number; readonly minutes: number };
  /** This season's word games (wall.ts); a building where nobody has played any has none. */
  readonly wall?: Wall;
  /** When the last games of the word game were written, in milliseconds: no more than `TEAM.building.counted` in a while. */
  readonly lately?: readonly number[];
  /** Where the word game's words stand (word-game/boards.ts): no word, only what they are mixed by. */
  readonly draw?: Draw;
  /** The flag on the clock tower (flag.ts): none before the first game. */
  readonly flag?: Flag;
  /** Whose face the mirror holds (mirror.ts); left out when nobody's has been. */
  readonly mirror?: Mirror;
  /** The glass the last word game was played with; a building without one plays without a timer. */
  readonly pace?: Pace;
}

/** Of `TEAM.bots.alone`, on this day. */
export const minutesAlone = ({ alone }: BuildingRecord, day: number): number => (alone?.day === day ? alone.minutes : 0);
export const oneMoreAlone = (record: BuildingRecord, day: number): BuildingRecord => ({ ...record, alone: { day, minutes: minutesAlone(record, day) + 1 } });

/** `dice`: any number, picks the name over the door. */
export function newRecord({ dice, owner, day }: { readonly dice: number; readonly owner: string | null; readonly day: number }): BuildingRecord {
  const name = BUILDING_NAMES[dice % BUILDING_NAMES.length]!;
  return {
    name, first: name, owner, entered: false, rounds: 0, full: 0, weeks: 0, lastWeek: null, evenings: 0, lastEvening: null, ripening: green(day), playedOn: day, season: 1, next: 1, people: [], photos: [], past: [],
  };
}

const isClaimedBy = ({ claimed }: Member, who: string): boolean => claimed?.some(([id]) => id === who) ?? false;
const knows = (m: Member, who: string): boolean => m.ids.includes(who) || isClaimedBy(m, who);
/** Whether this is somebody who has only picked their name from the list: it is its owner's before it is theirs. */
const isBorrowed = ({ people }: BuildingRecord, who: string): boolean => !people.some((m) => m.ids.includes(who)) && people.some((m) => isClaimedBy(m, who));
/** Their own entry first: an id that has pressed a name may be somebody's by now. */
const memberOf = ({ people }: BuildingRecord, who: string | null): Member | undefined => (who === null ? undefined : (people.find((m) => m.ids.includes(who)) ?? people.find((m) => isClaimedBy(m, who))));

/**
 * Whether somebody owns the building: by the id they have, by one they had before (`former`), or because
 * the guest book says that they and the owner are one person. A name that was only pressed says nothing: anybody can press any.
 */
export function owns({ owner, people }: BuildingRecord, who: string | null, former: readonly string[] = []): boolean {
  if (owner === null || who === null) return false;
  const mine = [who, ...former];
  return mine.includes(owner) || people.some(({ ids }) => ids.includes(owner) && ids.some((id) => mine.includes(id)));
}

/**
 * Somebody turns up under another id than the building knows them by, because two records of theirs have
 * become one: what is written under the old one is theirs from now on under the new one.
 */
function recognise(record: BuildingRecord, who: string, former: readonly string[]): BuildingRecord {
  const owner = owns(record, who, former) ? who : record.owner;
  const known = memberOf(record, who) ? undefined : (record.people.find(({ ids }) => ids.some((id) => former.includes(id))) ?? record.people.find((m) => former.some((id) => isClaimedBy(m, id))));
  if (owner === record.owner && !known) return record;
  // Whoever had only pressed the name has no more than that under the new id either
  const learn = (m: Member): Member => (m.ids.some((id) => former.includes(id)) ? { ...m, ids: [...m.ids, who].slice(-TEAM.building.idsEach) } : withClaim(m, who, m.claimed!.find(([id]) => former.includes(id))![1]));
  return { ...record, owner, people: known ? record.people.map((m) => (m === known ? learn(m) : m)) : record.people };
}

/** The same for somebody who only comes to the studio: that opens no building. */
export const recognised = (record: BuildingRecord, who: string, former: readonly string[]): BuildingRecord => (former.length > 0 ? recognise(record, who, former) : record);

/** Somebody comes in. Whoever finds a building that belongs to nobody has just opened it. */
export function enter(before: BuildingRecord, who: string | null, former: readonly string[] = []): BuildingRecord {
  const record = who === null ? before : recognise(before, who, former);
  if (record.entered && (record.owner !== null || who === null)) return record;
  return { ...record, entered: true, owner: record.owner ?? who };
}

// --- Somebody picks their own name from the list ------------------------------------------

/** A name keeps so many claims. A new one pushes out those of the same evening first: a crowd cannot push out an earlier one. */
function withClaim(m: Member, who: string, evening: number): Member {
  const claimed = [...(m.claimed ?? []), [who, evening] as const];
  while (claimed.length > TEAM.building.idsEach) claimed.splice(Math.max(0, claimed.findIndex(([, on], at) => on === evening && at < claimed.length - 1)), 1);
  return { ...m, claimed };
}

/** Whoever comes by another browser. `here`: ids of those who are in the building now. */
export interface Reader {
  readonly who: string | null;
  readonly former?: readonly string[];
}
const isKnown = (record: BuildingRecord, { who, former = [] }: Reader): boolean => [who, ...former].some((id) => memberOf(record, id) !== undefined);
/** Somebody with an id whom the building does not know: only they are shown the list. */
export const isStranger = (record: BuildingRecord, reader: Reader): boolean => reader.who !== null && record.people.length > 0 && !isKnown(record, reader);

/** They are member `n` from now on, by name and numbers. Null when that is not to be had: the member is here, or they are somebody already. */
export function claim(record: BuildingRecord, reader: Reader, n: number, evening: number, here: readonly string[]): BuildingRecord | null {
  const member = record.people.find((m) => m.n === n);
  if (reader.who === null || !member || isKnown(record, reader) || here.some((id) => knows(member, id))) return null;
  const now = withClaim(member, reader.who, evening);
  return { ...record, people: record.people.map((m) => (m === member ? now : m)) };
}
/** The member whose name somebody has pressed this evening, and can still give back. */
export const claimedTonight = (record: BuildingRecord, { who }: Reader, evening: number): Member | null =>
  record.people.find((m) => m.claimed?.some(([id, on]) => id === who && on === evening)) ?? null;
/** That was not them. What was counted in between stays with the name. */
export function unclaim(record: BuildingRecord, reader: Reader, evening: number): BuildingRecord | null {
  const member = claimedTonight(record, reader, evening);
  if (!member) return null;
  const { claimed = [], ...rest } = member;
  const left = claimed.filter(([id]) => id !== reader.who);
  return { ...record, people: record.people.map((m) => (m === member ? { ...rest, ...(left.length > 0 ? { claimed: left } : {}) } : m)) };
}
/** Who could be meant: everybody who is not here, whoever was here last first. */
export const namesFor = (record: BuildingRecord, here: readonly string[]): readonly (readonly [n: number, name: string, evening: number])[] =>
  bookNames(record, here).flatMap(([n, name, evening, isHere]) => (isHere ? [] : [[n, name, evening] as const]));
/** Everybody, whoever was here last first. Whoever is here now is marked, and cannot be picked. */
const bookNames = ({ people }: BuildingRecord, here: readonly string[]): readonly (readonly [n: number, name: string, evening: number, here?: true])[] =>
  [...people].sort((a, b) => b.evening - a.evening || a.n - b.n)
    .map((m) => (here.some((id) => knows(m, id)) ? ([m.n, m.name, m.evening, true] as const) : ([m.n, m.name, m.evening] as const)));
/** What the building calls somebody; empty for a stranger. */
export const nameOfReader = (record: BuildingRecord, { who, former = [] }: Reader): string => [who, ...former].map((id) => memberOf(record, id)?.name).find(Boolean) ?? '';
/** Their number in the guest book; null for somebody it does not know. */
export const numberOf = (record: BuildingRecord, { who, former = [] }: Reader): number | null => [who, ...former].map((id) => memberOf(record, id)?.n).find((n) => n !== undefined) ?? null;
/** Whether whoever has the flag is among these ids. */
export const isHolderAmong = (record: BuildingRecord, ids: readonly string[]): boolean => { const holder = holderOf(record.flag); return holder !== null && ids.some((id) => memberOf(record, id)?.n === holder.n); };
export const nameOfMember = ({ people }: BuildingRecord, n: number): string => people.find((m) => m.n === n)?.name ?? '';

// --- A round --------------------------------------------------------------------------

export interface FinishedRound {
  readonly end: End;
  /** The secret ids behind the people in it, by their number in the room. */
  readonly ids: ReadonlyMap<number, string>;
  readonly day: number;
  readonly week: number;
  /** Number of the day this evening began: going out and coming back is not another visit. */
  readonly evening: number;
}

const answered = ({ numbers }: FinalPerson): boolean => numbers !== undefined && numbers.solved + numbers.wrong > 0;
const played = (p: FinalPerson): boolean => p.home !== null && p.numbers !== undefined;

export function bookRound(record: BuildingRecord, { end, ids, day, week, evening }: FinishedRound): BuildingRecord {
  const rounds = record.rounds + 1;
  // Everybody went to the lobby and forgot about it: that is no round
  if (!end.people.some((p) => !p.bot && answered(p))) return { ...record, rounds };

  let { next, people } = record;
  const booked = new Set<number>();
  // Whether it is one of the rounds that count: somebody's numbers went up by it
  let counted = false;
  const short = end.full && end.floors.every((f) => f.nights < TEAM.building.wholeNights);
  // Somebody with two tabs is in there twice; the one who plays counts, and only once. Whoever has only picked a name comes
  // after its owner, and is not written when the owner is there
  const borrowed = (p: FinalPerson): number => Number(isBorrowed(record, ids.get(p.id) ?? ''));
  for (const p of [...end.people].sort((a, b) => borrowed(a) - borrowed(b) || Number(played(b)) - Number(played(a)))) {
    const who = ids.get(p.id);
    if (who === undefined) continue;
    const known = memberOf({ ...record, people }, who);
    if (known && booked.has(known.n)) continue;
    const old: Member = known ?? { n: next++, ids: [who], name: p.name, visits: 0, evening: -Infinity, counts: NOTHING };
    const { numbers: did } = p;
    const counts = !did || !played(p) || (end.asleep && !answered(p)) || end.solo || end.cut ? old.counts : add(old.counts, {
      rounds: 1, full: Number(end.full), short: Number(short), solved: did.solved, wrong: did.wrong, coffees: did.coffees, paws: did.paws, caught: did.caught, detective: did.detective, slandered: did.slandered, loots: did.loots, grabs: did.grabs,
    });
    const now: Member = { ...old, name: p.name, visits: old.visits + Number(old.evening !== evening), evening, counts };
    counted ||= counts !== old.counts;
    booked.add(now.n);
    people = known ? people.map((m) => (m === known ? now : m)) : [...people, now];
  }
  return retold({
    ...record, rounds, next, playedOn: day,
    people: withinBounds(people, booked, record),
    // The cups on the shelf are for a team, like the table; that somebody was here, the plant and the wall do remember
    full: record.full + Number(end.full && !end.solo),
    ...weekPlayed(record, week),
    evenings: eveningsBefore(record, evening) + 1, lastEvening: evening,
    ...(counted ? { ripening: { ...record.ripening, rounds: record.ripening.rounds + 1 }, flag: oneMoreGame(record.flag) } : {}),
    photos: [photoOf(end, rounds, day), ...record.photos].slice(0, TEAM.building.photos),
  });
}

/** The lift remembers what it was called for: the same game again takes one press. */
export const liftCalled = (record: BuildingRecord, lift: LiftSetting): BuildingRecord =>
  (JSON.stringify(record.lift) === JSON.stringify(lift) ? record : { ...record, lift });

/** The evenings before this one on which a night was played here: another round, or midnight, does not make it another evening. */
export const eveningsBefore = ({ evenings, lastEvening }: BuildingRecord, evening: number): number => evenings - Number(lastEvening !== null && evening <= lastEvening);

/** Somebody played this week: the plant by the door counts it. */
const weekPlayed = ({ weeks, lastWeek }: BuildingRecord, week: number): Pick<BuildingRecord, 'weeks' | 'lastWeek'> =>
  ({ weeks: weeks + Number(lastWeek === null || week > lastWeek), lastWeek: Math.max(week, lastWeek ?? week) });

/** When there are too many, whoever came on the fewest evenings goes first: a crowd of one evening cannot push out the regulars. */
function withinBounds(people: readonly Member[], here: ReadonlySet<number>, { owner, wall }: BuildingRecord): readonly Member[] {
  const games = (m: Member): number => m.counts.rounds + gamesOf(wall, m.n);
  const over = people.length - TEAM.building.people;
  if (over <= 0) return people;
  const gone = people
    .filter((m) => !here.has(m.n) && !(owner !== null && knows(m, owner)))
    .sort((a, b) => a.visits - b.visits || games(a) - games(b) || a.evening - b.evening || a.n - b.n)
    .slice(0, over);
  return people.filter((m) => !gone.includes(m));
}

const photoOf = ({ building, floors, full, asleep, solo, bonus, people }: End, round: number, day: number): Photo => ({
  round, day, building, floors, full, asleep, bonus, ...(solo ? { solo } : {}),
  people: people.map(({ id, name, look, wear, home, title, bot }) => ({ id, name, look, ...(wear ? { wear } : {}), home, title, ...(bot ? { bot } : {}) })),
});

// --- The word game, and its wall -----------------------------------------------------------

const gamesOf = (wall: Wall | undefined, n: number): number => { const s = wall?.scores.find((x) => x.n === n); return s ? s.wins + s.losses : 0; };
const countedIn = (people: readonly Member[]) => (wall: Wall): readonly Counted[] =>
  people.map(({ n, counts }) => ({ n, recent: recentOf(wall, n), streak: streakOf(wall, n), rounds: counts.rounds, coffees: counts.coffees, slandered: counts.slandered }));

/** The wall after the guest book has changed. A building without a title and without a game stays without a wall. */
function retold(record: BuildingRecord): BuildingRecord {
  const isMember = (n: number): boolean => record.people.some((m) => m.n === n);
  const wall = retitled(without(record.wall ?? NEW_WALL, isMember), countedIn(record.people)(record.wall ?? NEW_WALL));
  return record.wall || wall.titles.length > 0 ? { ...record, wall } : record;
}

export interface FinishedGame {
  /** Given by the studio. However often the game is handed in, it counts once. */
  readonly id: string;
  /** With the numbers people had in the studio. */
  readonly tally: Tally;
  /** The profiles behind those. Whoever is not among them, like a bot, counts for nothing. */
  readonly people: readonly { readonly id: number; readonly who: string; readonly name: string }[];
}
/** A game of the studio is over. `line` is what its sign says: one thing, or nothing. `at`: the moment, in milliseconds. */
export function bookWords(record: BuildingRecord, { id, tally, people: folk }: FinishedGame, day: number, evening = day, at?: number): { readonly record: BuildingRecord; readonly line: string | null } {
  if (record.wall?.booked.includes(id)) return { record, line: null };
  const { games, withinMs } = TEAM.building.counted;
  const lately = at === undefined ? [] : (record.lately ?? []).filter((t) => at - t < withinMs);
  if (lately.length >= games) return { record, line: null };
  let { next, people } = record;
  const numbers = new Map<number, number>();
  const taken = new Set<number>();
  for (const { id: seat, who, name } of [...folk].sort((a, b) => Number(isBorrowed(record, a.who)) - Number(isBorrowed(record, b.who)))) {
    if (!tally.people.some((p) => p.id === seat)) continue;
    const known = memberOf({ ...record, people }, who);
    // Its owner plays too: whoever has only picked the name is not written
    if (known && taken.has(known.n) && isBorrowed(record, who)) continue;
    const old: Member = known ?? { n: next++, ids: [who], name, visits: 0, evening: -Infinity, counts: NOTHING };
    // They may have been here since: then this evening has long been counted
    const now: Member = { ...old, name, visits: old.visits + Number(evening > old.evening), evening: Math.max(evening, old.evening) };
    people = known ? people.map((m) => (m === known ? now : m)) : [...people, now];
    numbers.set(seat, now.n);
    taken.add(now.n);
  }
  if (numbers.size === 0) return { record, line: null };
  const { wall, news } = addGame(record.wall ?? NEW_WALL, id, renumber(tally, (seat) => numbers.get(seat) ?? 0), countedIn(people));
  const booked = {
    ...record, ...weekPlayed(record, weekOf(day)), entered: true, next, playedOn: Math.max(day, record.playedOn),
    people: withinBounds(people, new Set(numbers.values()), { ...record, wall }), wall,
    ...(at === undefined ? {} : { lately: [...lately, at] }), flag: oneMoreGame(record.flag),
  };
  return { record: booked.people.length < people.length ? retold(booked) : booked, line: news && newsLine(news, (n) => nameOfMember({ ...record, people }, n)) };
}

/** A game of the studio has started. What the building began with stays: a studio that could not reach it mixed for itself. */
export function drew(record: BuildingRecord, draw: Draw): BuildingRecord {
  const { draw: old } = record;
  if (old && old.list === draw.list && (old.base !== draw.base || old.game >= draw.game)) return record;
  return { ...record, draw };
}
/** The same record when nothing changes. Null: none. */
export function paced(record: BuildingRecord, pace: Pace | null): BuildingRecord {
  if ((record.pace ?? null) === pace) return record;
  const { pace: _, ...rest } = record;
  return pace ? { ...rest, pace } : rest;
}

const winsIn = (last: string): number => last.split('1').length - 1;
/** One table for both games: by the wins among one's own last games, then by all wins, then by the score of the nights. */
export function wallRows({ people, wall }: BuildingRecord): readonly WallRow[] {
  const rows = ranked(people.filter((m) => m.counts.rounds > 0 || gamesOf(wall, m.n) > 0).map(rowOf)).map((row): WallRow => {
    const { wins, losses, streak } = wall?.scores.find((s) => s.n === row[0]) ?? { wins: 0, losses: 0, streak: 0 };
    return [row[0], row[1], wins, losses, streak, lastOf(wall, row[0]), scoreOf(countsOf(row))];
  });
  return rows.map((row, i) => ({ row, i })).sort((a, b) => winsIn(b.row[5]) - winsIn(a.row[5]) || b.row[2] - a.row[2] || a.i - b.i).map(({ row }) => row);
}
function wallTitles(record: BuildingRecord): readonly WallTitle[] {
  const name = (n: number): string => nameOfMember(record, n);
  const asSent = (held: Held): WallTitle => ({ title: held.title, who: held.who.map((n) => [n, name(n)] as const), n: held.value, line: titleLine(held, name), game: held.no });
  return [...(record.wall?.titles ?? [])].sort((a, b) => b.no - a.no).map(asSent);
}
/** What the flag says of whoever gets it: the last title that has come to them. */
export function freshestTitle(record: BuildingRecord, n: number): Carrier['why'] {
  const held = (record.wall?.titles ?? []).filter((t) => t.who.includes(n)).reduce<Held | null>((a, b) => (a && a.no >= b.no ? a : b), null);
  return held ? { title: WORD_TITLES[held.title].name, line: titleLine(held, (m) => nameOfMember(record, m)) } : undefined;
}
/** Everybody's run, by the id of their profile: for the studio, and for nobody else. */
export const streakFor = (record: BuildingRecord, who: string): number => { const m = memberOf(record, who); return m ? streakOf(record.wall, m.n) : 0; };

// --- Seasons --------------------------------------------------------------------------

const rowOf = ({ n, name, counts }: Pick<Member, 'n' | 'name' | 'counts'>): Row => [n, name, ...COUNTS.map((key) => counts[key])] as unknown as Row;
export const countsOf = ([, , ...values]: Row): Counts => Object.fromEntries(COUNTS.map((key, i) => [key, values[i] ?? 0])) as unknown as Counts;

/** The best first. Between two with the same score, whoever got it the harder way, then whoever has been here longer. */
export function ranked(rows: readonly Row[]): readonly Row[] {
  const order = (row: Row): readonly number[] => {
    const counts = countsOf(row);
    return [scoreOf(counts), counts.full, counts.paws, counts.detective, -row[0]];
  };
  return rows.map((row) => ({ row, by: order(row) }))
    .sort((a, b) => a.by.reduce((found, x, i) => found || b.by[i]! - x, 0))
    .map(({ row }) => row);
}

/** Those who have played this season. */
const rowsNow = ({ people }: BuildingRecord): readonly Row[] => ranked(people.filter((m) => m.counts.rounds > 0).map(rowOf));
const topOf = (rows: readonly Row[]): PastSeason['top'] => rows.slice(0, 3).map((row) => [row[1], scoreOf(countsOf(row))]);

/** The first three get their plaque and everybody starts again. A season without a round stays open. */
export function closeSeason(record: BuildingRecord, day = record.playedOn): BuildingRecord {
  const rows = rowsNow(record);
  const { wall } = record;
  const words = wall && wall.count > 0 ? {
    top: wallRows(record).slice(0, 3).map((row) => [row[1], row[2], row[6], winsIn(row[5])] as const), titles: wall.titles.map((t) => [t.title, t.who.map((n) => nameOfMember(record, n))] as const),
  } : null;
  if (rows.length === 0 && !words) return record;
  return {
    ...record,
    season: record.season + 1,
    people: record.people.map((m) => ({ ...m, counts: NOTHING })),
    past: [...record.past, { n: record.season, rows, top: topOf(rows), ...(words ? { words } : {}) }].slice(-TEAM.building.seasons),
    ripening: green(day),
    ...(wall ? { wall: emptied(wall) } : {}),
  };
}

// --- The owner ------------------------------------------------------------------------

export const rename = (record: BuildingRecord, name: string): BuildingRecord => ({ ...record, name: name || record.first });
export const handOver = (record: BuildingRecord, who: string): BuildingRecord => ({ ...record, owner: who });

/** Two entries turn out to be the same person: their numbers add up, and from now on both ids lead to one. If one of the two owns the building, so does that one. */
export function mergePeople(record: BuildingRecord, a: number, b: number): BuildingRecord {
  const [first, second] = [a, b].map((n) => record.people.find((m) => m.n === n));
  if (!first || !second || first === second) return record;
  const [older, later] = first.evening > second.evening ? [second, first] : [first, second];
  const n = Math.min(a, b);
  // An evening they were both here is only one; of those before nobody knows
  const ids = [...older.ids, ...later.ids];
  const kept = ids.slice(-TEAM.building.idsEach);
  const { owner, wall } = record;
  const claimed = [...(older.claimed ?? []), ...(later.claimed ?? [])].slice(-TEAM.building.idsEach);
  const one: Member = {
    n, name: later.name, evening: later.evening, visits: older.visits + later.visits - Number(older.evening === later.evening), counts: add(older.counts, later.counts),
    // The owner's is never the one that has to go
    ids: owner !== null && ids.includes(owner) && !kept.includes(owner) ? [owner, ...kept.slice(1)] : kept,
    ...(claimed.length > 0 ? { claimed } : {}),
  };
  return retold({
    ...record,
    people: [...record.people.filter((m) => m !== first && m !== second), one].sort((x, y) => x.n - y.n),
    past: record.past.map((season) => {
      const theirs = season.rows.filter((row) => row[0] === a || row[0] === b);
      if (theirs.length === 0) return season;
      const row = rowOf({ n, name: one.name, counts: theirs.map(countsOf).reduce(add) });
      return { ...season, rows: ranked([...season.rows.filter((r) => !theirs.includes(r)), row]) };
    }),
    ...(wall ? { wall: mergeInWall(wall, a, b, n) } : {}), ...(record.flag ? { flag: renumbered(record.flag, (id) => (id === a || id === b ? n : id)) } : {}),
  });
}

// --- What clients get to see: never an id ----------------------------------------------------

export function houseOf(record: BuildingRecord, who: string | null, twist: Twist, former: readonly string[] = [], day = record.playedOn): House {
  const { season, rounds, full, weeks, past, photos } = record;
  const flag = signOf(record.flag);
  return {
    ...(flag ? { flag } : {}),
    mine: owns(record, who, former), ...(isStranger(record, { who, former }) ? { stranger: true as const } : {}), ...(isRipe(record, day) ? { ripe: true as const } : {}), season, rounds, full, weeks, twist, photos,
    top: topOf(rowsNow(record)),
    // Whoever is level on top shares the plaque. With the word game in it, the season was won on the wall
    plaques: past.map(({ n, top, words }) => ({ n, names: (words?.top ?? top).filter((t, _, all) => t.slice(1).join() === all[0]!.slice(1).join()).map(([name]) => name) })),
  };
}

export const seasonOf = (record: BuildingRecord, who: string | null): Extract<ServerMessage, { t: 'season' }> => ({
  t: 'season', n: record.season, rows: rowsNow(record), me: memberOf(record, who)?.n ?? null, past: record.past.map(({ n, rows, words }) => ({ n, rows, ...(words ? { words } : {}) })).reverse(),
  ...(record.wall && (record.wall.count > 0 || record.wall.titles.length > 0) ? { games: record.wall.count, table: wallRows(record), titles: wallTitles(record) } : {}),
});

/** `reader`: whoever the building does not know can find themselves in it, and somebody who has done so this evening can take it back. */
export function guestBookOf(record: BuildingRecord, reader?: Reader & { readonly evening: number; readonly here: readonly string[] }): Extract<ServerMessage, { t: 'book' }> {
  const claimed = reader && claimedTonight(record, reader, reader.evening);
  return {
    t: 'book', rows: [...record.people].sort((a, b) => b.visits - a.visits || a.n - b.n).map(({ n, name, visits }) => [n, name, visits] as const),
    ...(reader && isStranger(record, reader) ? { names: bookNames(record, reader.here) } : {}), ...(claimed ? { claimed: claimed.n } : {}),
  };
}

/** Nobody has played here for so long, or nobody has ever come in, that it need not be kept. */
export function isForsaken({ playedOn, entered }: BuildingRecord, day: number): boolean {
  return day - playedOn >= (entered ? TEAM.building.emptyDays : TEAM.building.unusedDays);
}

// --- Keeping it -----------------------------------------------------------------------

const VERSION = 1;

export const writeRecord = ({ people, wall, ...record }: BuildingRecord): string =>
  JSON.stringify({ v: VERSION, ...record, ...(wall ? { wall: writeWall(wall) } : {}), people: people.map(({ counts, ...m }) => ({ ...m, counts: COUNTS.map((key) => counts[key]) })) });

type Fields = Readonly<Record<string, unknown>>;
const isFields = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
const isDay = (v: unknown): v is number => Number.isSafeInteger(v);
/** Names are limited in letters; an emoji takes several of these units each. */
const isName = (v: unknown): v is string => typeof v === 'string' && v !== '' && v.length <= 200;

/** Notes everything it has to leave out, so that the original can be kept. */
class Scan {
  damaged = false;
  /** Those that can be read. */
  list<T>(value: unknown, most: number, read: (item: unknown) => T | null): T[] {
    const items = Array.isArray(value) ? value : [];
    const found = items.map(read).filter((item) => item !== null);
    if (!Array.isArray(value) || found.length !== items.length || found.length > most) this.damaged = true;
    return found.slice(0, most);
  }
  or<T>(value: unknown, is: (v: unknown) => v is T, fallback: T): T {
    if (is(value)) return value;
    this.damaged = true;
    return fallback;
  }
}

/** Counts per row in the first buildings. */
const OLDEST = 9;
function readRow(value: unknown): Row | null {
  // Shorter from before short rounds (nine counts) or guests (ten) were counted: what is missing was nothing
  if (!Array.isArray(value) || value.length < OLDEST + 2 || value.length > COUNTS.length + 2) return null;
  const [n, name, ...counts] = value as unknown[];
  if (!isCount(n) || !isName(name) || !counts.every(isCount)) return null;
  return [...(value as unknown[]), ...COUNTS.slice(counts.length).map(() => 0)] as unknown as Row;
}

function readMember(value: unknown): Member | null {
  if (!isFields(value)) return null;
  const { n, ids, name, visits, evening, counts } = value;
  if (!isCount(n) || !isName(name) || !isCount(visits) || !isDay(evening) || !Array.isArray(ids) || ids.length === 0 || !ids.every(isPlayerId)) return null;
  const row = readRow([n, name, ...(Array.isArray(counts) ? counts : [])]);
  const claimed = (Array.isArray(value.claimed) ? value.claimed : []).filter((c): c is [string, number] => Array.isArray(c) && c.length === 2 && isPlayerId(c[0]) && isDay(c[1])).slice(-TEAM.building.idsEach);
  return row && { n, ids, ...(claimed.length > 0 ? { claimed } : {}), name, visits, evening, counts: countsOf(row) };
}

function readPast(value: unknown): PastSeason | null {
  if (!isFields(value) || !isCount(value.n) || !Array.isArray(value.rows)) return null;
  const rows = value.rows.map(readRow).filter((row) => row !== null);
  const top = (Array.isArray(value.top) ? value.top : []).filter((t): t is [string, number] => Array.isArray(t) && t.length === 2 && isName(t[0]) && isCount(t[1]));
  const words = value.words === undefined ? null : readPastWords(value.words);
  return rows.length !== value.rows.length || (top.length === 0 && !words) ? null : { n: value.n, rows, top, ...(words ? { words } : {}) };
}
function readPastWords(value: unknown): NonNullable<PastSeason['words']> | null {
  if (!isFields(value)) return null;
  const top = (Array.isArray(value.top) ? value.top : []).filter((t): t is [string, number, number, number?] => Array.isArray(t) && (t.length === 3 || (t.length === 4 && isCount(t[3]))) && isName(t[0]) && isCount(t[1]) && isCount(t[2])).slice(0, 3);
  const titles = (Array.isArray(value.titles) ? value.titles : []).filter((t): t is [TitleId, string[]] => Array.isArray(t) && t.length === 2 && Object.hasOwn(TEAM.wall.least, String(t[0])) && Array.isArray(t[1]) && t[1].length > 0 && t[1].length <= 2 && t[1].every(isName));
  return top.length > 0 ? { top, titles } : null;
}

const readLately = (value: unknown): readonly number[] => (Array.isArray(value) ? value.filter(isCount).slice(-TEAM.building.counted.games) : []);
function readDraw(value: unknown): Draw | null {
  if (!isFields(value) || !isCount(value.base) || !isCount(value.game) || typeof value.list !== 'string' || value.list.length > 40) return null;
  return { base: value.base, game: value.game, list: value.list };
}

/**
 * A record from before this was kept has no day of its own: the earliest one of the first season that can still be read
 * off its photos and its people, else today. Its rounds are what its people tell of the running season.
 */
function readRipening(value: unknown, { people, photos, season }: Pick<BuildingRecord, 'people' | 'photos' | 'season'>, today: number): Ripening {
  const kept = isFields(value) ? value : {};
  const rounds = isCount(kept.rounds) ? kept.rounds : Math.max(0, ...people.map((m) => m.counts.rounds));
  if (isDay(kept.since)) return { rounds, since: kept.since };
  const days = season === 1 ? [...photos.map((p) => p.day), ...people.map((m) => m.evening)].filter(isDay) : [];
  return { rounds, since: Math.min(today, ...days) };
}

function readPhoto(value: unknown): Photo | null {
  if (!isFields(value) || !isCount(value.round) || !isDay(value.day) || !isName(value.building) || !Array.isArray(value.floors) || !Array.isArray(value.people)) return null;
  const floors = value.floors.filter((f): f is FinalFloor => isFields(f) && [f.rank, f.nights, f.slept].every(isCount) && Number.isFinite(f.score) && Number.isFinite(f.meter) && typeof f.alive === 'boolean');
  const people = value.people.flatMap((p: unknown): FinalPerson[] => {
    if (!isFields(p) || !isCount(p.id) || !isName(p.name) || typeof p.title !== 'string') return [];
    // Whoever watched was a cat once
    const title = p.title === 'cat' ? 'owl' : p.title;
    if (!Object.hasOwn(TEAM_TITLES, title)) return [];
    const look = toLook(p.look);
    if (!look || !(p.home === null || (isCount(p.home) && p.home < floors.length))) return [];
    return [{ id: p.id, name: p.name, look, ...(isWearCode(p.wear) ? { wear: p.wear } : {}), home: p.home, title: title as TeamTitle, ...(p.bot === true ? { bot: true as const } : {}) }];
  });
  if (floors.length === 0 || floors.length !== value.floors.length || people.length !== value.people.length) return null;
  return { round: value.round, day: value.day, building: value.building, floors, people, full: value.full === true, asleep: value.asleep === true, bonus: Number(value.bonus) || 0, ...(value.solo === true ? { solo: true as const } : {}) };
}

/**
 * Reads what `writeRecord` has written. Never throws, and never takes the building down: what
 * makes no sense is left out, down to a fresh record. `damaged` tells the server to put the
 * original aside. `dice` and `day` are for whatever has to be made up.
 */
export function readRecord(text: unknown, { dice, day }: { readonly dice: number; readonly day: number }): { readonly record: BuildingRecord; readonly damaged: boolean } {
  let data: unknown = null;
  try {
    data = typeof text === 'string' ? JSON.parse(text) : null;
  } catch {
    // Nothing can be saved then
  }
  const fresh = { ...newRecord({ dice, owner: null, day }), entered: true };
  if (!isFields(data)) return { record: fresh, damaged: true };
  // Whatever happened to the rest, it still belongs to the same person and has its name
  const owner = isPlayerId(data.owner) ? data.owner : null;
  const name = (typeof data.name === 'string' && cleanBuilding(data.name)) || fresh.name;
  if (data.v !== VERSION) return { record: { ...fresh, owner, name }, damaged: true };

  const reader = new Scan();
  const { building: most } = TEAM;
  const people = reader.list(data.people, most.people, readMember);
  const flag = readFlag(data.flag);
  const record: BuildingRecord = {
    name, owner,
    first: (typeof data.first === 'string' && cleanBuilding(data.first)) || name,
    entered: data.entered === true,
    rounds: reader.or(data.rounds, isCount, 0),
    full: reader.or(data.full, isCount, 0),
    weeks: reader.or(data.weeks, isCount, 0),
    lastWeek: isDay(data.lastWeek) ? data.lastWeek : null,
    // One from before evenings were counted goes on from its weeks
    evenings: data.evenings === undefined ? (isCount(data.weeks) ? data.weeks : 0) : reader.or(data.evenings, isCount, 0),
    lastEvening: isDay(data.lastEvening) ? data.lastEvening : null,
    ...(readLift(data.lift) ? { lift: readLift(data.lift)! } : {}),
    playedOn: reader.or(data.playedOn, isDay, day),
    season: Math.max(1, reader.or(data.season, isCount, 1)),
    // A number is never given out twice, or two people would share their past
    next: Math.max(reader.or(data.next, isCount, 1), ...people.map((m) => m.n + 1), 1),
    people,
    photos: reader.list(data.photos, most.photos, readPhoto),
    past: reader.list(data.past, most.seasons, readPast),
    ...(isFields(data.alone) && isDay(data.alone.day) && isCount(data.alone.minutes) ? { alone: { day: data.alone.day, minutes: data.alone.minutes } } : {}),
    ripening: green(day),
    // One from before the word game was counted has none
    ...(data.wall === undefined ? {} : { wall: without(readWall(data.wall, reader), (n) => people.some((m) => m.n === n)) }),
    // Lost, the words are mixed anew: no harm
    ...(readDraw(data.draw) ? { draw: readDraw(data.draw)! } : {}),
    ...(flag ? { flag } : {}),
    ...(readMirror(data.mirror) ? { mirror: readMirror(data.mirror)! } : {}),
    ...(PACES.some((p) => p === data.pace) ? { pace: data.pace as Pace } : {}),
    ...(readLately(data.lately).length > 0 ? { lately: readLately(data.lately) } : {}),
  };
  return { record: { ...record, ripening: readRipening(data.ripening, record, day) }, damaged: reader.damaged || (data.flag !== undefined && !flag) };
}

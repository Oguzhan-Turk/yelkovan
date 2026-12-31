import { MAX_FORMER_IDS, mergeBuildings } from './buildings';
import { encodeChallenge } from './challenge';
import type { DailyRecord } from './daily';
import { MAX_ENDED, MAX_SENT_LINKS, NEW_PROFILE, type PlaceRecord, type Profile, type ReceivedChallenge, type SavedSeries } from './profile';
import { mergeRecent } from './recent';
import { SETTING_IDS, type SettingId } from '../settings';
import { MAX_RECEIVED, sameNote, type KeeperNote, type StoryState } from './story-state';
import { MAX_COUNTED, fullTogether, latestWeeks, type TeamRecord } from './team-record';

/**
 * Two records of the same player become one (docs/game-design-faz-10.md §13): of everything the
 * one that is further along stays, and nothing goes backwards. So an old link can be opened
 * again at any time without a loss, and without getting back what has been used up since.
 *
 * It comes to the same on both devices, except for what belongs to a device or a person's taste:
 * look, clothes, name, sound, the record that is on, the last line, and which of two different series goes on. There
 * `own`, the record of this device, decides. `today` tells a
 * daily record from a clock that was ahead, which must not push aside the one of today.
 */
export function mergeProfiles(own: Profile, incoming: Profile, today: number): Profile {
  const { look, wear } = NEW_PROFILE;
  const sent = mergeRecent({ list: own.sentLinks, at: own.sentAt }, { list: incoming.sentLinks, at: incoming.sentAt }, MAX_SENT_LINKS, (id) => id);
  return {
    ...own,
    look: own.look === look ? incoming.look : own.look,
    wear: Object.fromEntries(Object.keys(wear).map((slot) => [slot, own.wear[slot as keyof typeof wear] ?? incoming.wear[slot as keyof typeof wear]])) as unknown as Profile['wear'],
    partsSeen: Math.max(own.partsSeen, incoming.partsSeen),
    nickname: own.nickname || (incoming.nickname ?? own.nickname),
    bluffsTold: own.bluffsTold || incoming.bluffsTold,
    badges: union(own.badges, incoming.badges),
    daily: mergeDaily(own.daily, incoming.daily, today),
    surprisesSeen: union(own.surprisesSeen, incoming.surprisesSeen),
    // Lit once, lit for good
    placesLit: own.placesLit || incoming.placesLit,
    // What was poked on one device stays found on both
    homeSecrets: union(own.homeSecrets, incoming.homeSecrets),
    sentLinks: sent.list, sentAt: sent.at,
    challenge: mergeChallenge(own.challenge, incoming.challenge),
    places: Object.fromEntries(SETTING_IDS.map((id) => [id, mergePlace(own.places[id], incoming.places[id])])) as Record<SettingId, PlaceRecord>,
    team: mergeTeam(own.team, incoming.team),
    // Buildings know a player by one id only: the one with more evenings behind it
    playerId: idOf(own, incoming),
    formerIds: mergeFormerIds(own, incoming, idOf(own, incoming)),
    ...mergeBuildings(own, incoming),
    story: mergeStory(own.story, incoming.story),
    unknown: mergeUnknown(own.unknown, incoming.unknown),
  };
}

/** Everything of the first, in its order, and then what only the second has. */
const union = <T>(first: readonly T[], second: readonly T[]): readonly T[] => [...first, ...second.filter((x) => !first.includes(x))];

/**
 * The later day, with its attempt used. When the days of one record touch those of the other they
 * are one row, whichever device they were played on.
 */
function mergeDaily(own: DailyRecord | null, incoming: DailyRecord | null, today: number): DailyRecord | null {
  if (!own || !incoming) return own ?? incoming;
  const isVoid = (r: DailyRecord): boolean => r.day > today;
  if (isVoid(own) !== isVoid(incoming)) return isVoid(own) ? incoming : own;
  const [later, earlier] = own.day >= incoming.day ? [own, incoming] : [incoming, own];
  const from = (r: DailyRecord): number => r.day - r.streak + 1;
  const touches = earlier.day >= from(later) - 1;
  return {
    day: later.day,
    streak: touches ? later.day - Math.min(from(later), from(earlier)) + 1 : later.streak,
    // Played on both: one of them was given up, or both came to an end
    score: earlier.day === later.day && earlier.score !== null ? Math.max(earlier.score, later.score ?? 0) : later.score,
  };
}

/** The one that was opened last, with its result. The same link on both: a result that only one of them has counts. */
function mergeChallenge(own: ReceivedChallenge | null, incoming: ReceivedChallenge | null): ReceivedChallenge | null {
  if (!own || !incoming) return own ?? incoming;
  const nameOf = ({ rival, verdict }: ReceivedChallenge): string => `${encodeChallenge(rival)} ${verdict ?? ''}`;
  const apart = own.day - incoming.day || (own.turn ?? 0) - (incoming.turn ?? 0) || (nameOf(own) >= nameOf(incoming) ? 1 : -1);
  const [later, earlier] = apart > 0 ? [own, incoming] : [incoming, own];
  return encodeChallenge(later.rival) === encodeChallenge(earlier.rival) ? { ...later, verdict: later.verdict ?? earlier.verdict } : later;
}

const times = (seeds: readonly number[], seed: number): number => seeds.filter((s) => s === seed).length;

function mergePlace(own: PlaceRecord, incoming: PlaceRecord): PlaceRecord {
  const ended = mergeRecent({ list: own.ended, at: own.endedAt }, { list: incoming.ended, at: incoming.endedAt }, MAX_ENDED, String);
  return {
    saved: mergeSeries(own, incoming),
    bestNights: Math.max(own.bestNights, incoming.bestNights),
    bestScore: Math.max(own.bestScore, incoming.bestScore),
    finished: Math.max(own.finished, incoming.finished),
    ended: ended.list, endedAt: ended.at,
  };
}

function mergeSeries({ saved: mine, ended }: PlaceRecord, { saved: theirs, ended: endedThere }: PlaceRecord): SavedSeries | null {
  if (!theirs) return mine;
  const { seed } = theirs.series;
  // The link was made before this very series came to its end here: it stays lost.
  if (times(ended, seed) > times(endedThere, seed)) return mine;
  if (!mine) return theirs;
  if (mine.series.seed !== seed || times(ended, seed) !== times(endedThere, seed)) return mine;
  return isFurther(theirs, mine) ? theirs : mine;
}

/** In the middle of a night is further than on the morning before it. */
const isFurther = ({ series: a }: SavedSeries, { series: b }: SavedSeries): boolean =>
  a.night !== b.night ? a.night > b.night : a.phase === 'night' && (b.phase === 'morning' || a.meter < b.meter);

/** The one that has lived through more, whole: its logbook, its morning, its failures. Letters from others are kept from both. */
function mergeStory(own: StoryState, incoming: StoryState): StoryState {
  const [ahead, behind] = aheadOf(incoming, own) ? [incoming, own] : [own, incoming];
  const adopts = ahead.inherited === null && behind.inherited !== null && !ahead.ended;
  const inherited = adopts ? behind.inherited : ahead.inherited;
  // One can only take the lighthouse over from one keeper; the other's line is a letter then, and an older one than all that came later
  const letter = behind.inherited !== null && (inherited === null || !sameNote(inherited, behind.inherited)) ? [behind.inherited] : [];
  const lettersOf = ({ received, receivedAt }: StoryState) => ({ list: received, at: receivedAt });
  const both = mergeRecent(lettersOf(own), lettersOf(incoming), MAX_RECEIVED, nameOfNote);
  const all = letter.length > 0 ? mergeRecent(both, { list: letter, at: [-1] }, MAX_RECEIVED, nameOfNote) : both;
  const kept = all.list.map((note, i) => ({ note, at: all.at[i]! })).filter(({ note }) => inherited === null || !sameNote(note, inherited));
  return {
    ...ahead,
    lastLine: ahead.lastLine ?? behind.lastLine,
    inherited,
    inheritedRead: adopts ? behind.inheritedRead
      : ahead.inheritedRead || (behind.inheritedRead && ahead.inherited !== null && behind.inherited !== null && sameNote(ahead.inherited, behind.inherited)),
    received: kept.map((k) => k.note), receivedAt: kept.map((k) => k.at),
  };
}

/**
 * Every id either of them has ever had, without the one that stays: sorted, so that both devices
 * keep the same when there are too many, and so that merging twice changes nothing.
 */
function mergeFormerIds(own: Profile, incoming: Profile, kept: string): readonly string[] {
  const all = new Set([...own.formerIds, ...incoming.formerIds, own.playerId, incoming.playerId]);
  return [...all].filter((id) => id !== '' && id !== kept).sort().slice(-MAX_FORMER_IDS);
}

const nameOfNote = ({ line, name, n }: KeeperNote): string => JSON.stringify([line, name, n]);

/** Whether `a` is further in the story. Two lives that are equally far have to be told apart somehow, and the same way on both devices. */
function aheadOf(a: StoryState, b: StoryState): boolean {
  const rank = ({ ended, night, opened, morning, fails, calmFrom }: StoryState): number[] =>
    [Number(ended), night, Number(opened), Number(morning === null), fails, Number(calmFrom !== null)];
  const [mine, theirs] = [rank(a), rank(b)];
  const at = mine.findIndex((x, i) => x !== theirs[i]);
  if (at >= 0) return mine[at]! > theirs[at]!;
  const [life, other] = [a, b].map(({ calmFrom, logs }) => JSON.stringify([calmFrom, logs])) as [string, string];
  if (life !== other) return life > other;
  return a.inherited !== null && b.inherited !== null && nameOfNote(a.inherited) > nameOfNote(b.inherited);
}

const eveningsOf = ({ team: { games, watched } }: Profile): number => games + watched;

/** Which of two ids the player goes on with: the one with more evenings, and of two with as many the smaller one, so that both devices agree. */
function idOf(a: Profile, b: Profile): string {
  if (!a.playerId || !b.playerId) return a.playerId || b.playerId;
  const more = eveningsOf(a) - eveningsOf(b);
  return more > 0 || (more === 0 && a.playerId < b.playerId) ? a.playerId : b.playerId;
}

function mergeTeam(own: TeamRecord, incoming: TeamRecord): TeamRecord {
  const counted = mergeRecent({ list: own.counted, at: own.countedAt }, { list: incoming.counted, at: incoming.countedAt }, MAX_COUNTED, (game) => game);
  const full = Math.max(own.full, incoming.full);
  return {
    games: Math.max(own.games, incoming.games),
    full,
    // Nothing goes backwards: as many of them together as on the device that is ahead in that
    fullAlone: full - Math.max(fullTogether(own), fullTogether(incoming)),
    watched: Math.max(own.watched, incoming.watched),
    weeks: latestWeeks([...own.weeks, ...incoming.weeks]),
    counted: counted.list, countedAt: counted.at,
  };
}

function mergeUnknown(own: Profile['unknown'], incoming: Profile['unknown']): Profile['unknown'] {
  const ids = Object.keys({ ...incoming.placeFields, ...own.placeFields });
  return {
    fields: { ...incoming.fields, ...own.fields },
    places: { ...incoming.places, ...own.places },
    placeFields: Object.fromEntries(ids.map((id) => [id, { ...incoming.placeFields[id], ...own.placeFields[id] }])),
    badges: union(own.badges, incoming.badges),
    surprises: union(own.surprises, incoming.surprises),
    homeSecrets: union(own.homeSecrets, incoming.homeSecrets),
    story: { ...incoming.story, ...own.story },
  };
}

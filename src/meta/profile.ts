import { FENER_STORY } from '../content/fener-story';
import {
  abandonNight, finishNight, newSeries, nightsSurvived, startNight, trackMeter,
  type ConditionKind, type NightRun, type Perk, type Series,
} from '../engine';
import { SETTING_IDS, settingById, type SettingId } from '../settings';
import { BADGES, badgesById, dueBadges, isHomeBadge, newBadges, type BadgeContext, type EarnedBadge } from './badges';
import {
  challengeId, cleanLine, cleanName, compareRuns, compareSeries, decodeChallenge, encodeChallenge, MAX_KEEPERS,
  type Challenge, type DailyChallenge, type Handover, type Link, type SeriesChallenge, type Verdict,
} from './challenge';
import { isPlayerId, MAX_FORMER_IDS, parseBuildings, withBuilding, withoutBuilding, type KnownBuilding, type LeftBuilding } from './buildings';
import { currentStreak, dailyStatus, startDaily, type DailyRecord } from './daily';
import { HOME_SECRET_IDS, parseSecrets } from './home-secrets';
import { toLook, type Look } from './look';
import { append, parseNumbers } from './recent';
import { toRecord, type RecordId } from './record';
import { isObject, parseSeries, toCount, toList } from './saved';
import { LAST_NIGHT, STORY_NIGHTS, ownLogLine, storyEntry } from './story';
import { NEW_STORY, addNote, offersCalm, parseStory, sameNote, type StoryState } from './story-state';
import { NEW_TEAM_RECORD, countGame, isCounted, parseTeamRecord, type TeamGame, type TeamRecord } from './team-record';
import { storyOfNight, storyOfSeries, titleFor, type Title } from './titles';
import { NOTHING_CHOSEN, ownLook, parseWear, partsFrom, type Outfit, type Wear } from './wardrobe';

/** A series between two nights, or in the middle of one. */
export interface SavedSeries {
  readonly series: Series;
  readonly rival: SeriesChallenge | null;
  /** Badges earned in it so far, to show them all at the end. */
  readonly earned: readonly string[];
}

/** What is remembered per place. */
export interface PlaceRecord {
  readonly saved: SavedSeries | null;
  readonly bestNights: number;
  readonly bestScore: number;
  /** Series played to their end. */
  readonly finished: number;
  /**
   * Seeds of the latest of them, one entry each time. A record from another device may still have
   * such a series running, from before it ended here (merge.ts).
   */
  readonly ended: readonly number[];
  /** Their numbers, see recent.ts. */
  readonly endedAt: readonly number[];
}

/** What is heard: everything; the signals alone, short and low, for whoever sits in a meeting; nothing. */
export type SoundMode = 'on' | 'meeting' | 'off';
/** The flat, the town and the nights one plays alone; and the plaza, where others may be on the line. */
export type SoundPlace = 'home' | 'team';

/** Everything remembered in the browser. */
export interface Profile {
  /** Colour of the hoodie. */
  readonly look: Look;
  /** Everything else that was chosen in the wardrobe. */
  readonly wear: Wear;
  /** How many earned parts there were when the wardrobe was last opened. */
  readonly partsSeen: number;
  /** null: never asked. Empty: asked, left blank. */
  readonly nickname: string | null;
  /** For each kind of place, because nobody remembers to switch. */
  readonly sound: Readonly<Record<SoundPlace, SoundMode>>;
  /** How loud. "low" can no longer be chosen; whoever had it keeps it until they press the switch. */
  readonly volume: 'low' | 'full';
  /** The record that was left on at home. null: the player there stands still. */
  readonly record: RecordId | null;
  /** Has been told that stations bluff. Not so for whoever played before they did. */
  readonly bluffsTold: boolean;
  readonly badges: readonly string[];
  readonly daily: DailyRecord | null;
  /** Kinds of surprise nights ever made it through. */
  readonly surprisesSeen: readonly ConditionKind[];
  /** Ids of the latest challenge links made here, to recognise the player's own. */
  readonly sentLinks: readonly string[];
  /** Their numbers, see recent.ts. */
  readonly sentAt: readonly number[];
  /** The latest link somebody else sent, and how it went. */
  readonly challenge: ReceivedChallenge | null;
  readonly places: Readonly<Record<SettingId, PlaceRecord>>;
  /** The evenings with the team. */
  readonly team: TeamRecord;
  /**
   * Random, made when the player first goes to the team, and the same from then on: buildings keep
   * their numbers by it. Secret, for whoever has it is this player there. Empty until then.
   */
  readonly playerId: string;
  /** Ids it had before two records became one, the latest last: whatever was opened or played under them is still the player's. As secret as the one above. */
  readonly formerIds: readonly string[];
  /** Buildings of the team the player has been in, the latest last. */
  readonly buildings: readonly KnownBuilding[];
  /** Those that were taken off that list. */
  readonly leftBuildings: readonly LeftBuilding[];
  /** The lighthouse story. Stored with its place. */
  readonly story: StoryState;
  /** The places on the home screen have come on one after the other, which happens once, after the first night. */
  readonly placesLit: boolean;
  /** What has been found in the picture of the home screen, see home-secrets.ts. */
  readonly homeSecrets: readonly string[];
  /** Stored by a version that knows more than this one. Kept and written back untouched. */
  readonly unknown: Unknown;
}

export interface ReceivedChallenge {
  readonly rival: Challenge;
  /** Number of the day it was last opened. */
  readonly day: number;
  /** null until it has been played to the end. */
  readonly verdict: Verdict | null;
  /** Goes up whenever something about it changes: which of two on the same day is the later one. */
  readonly turn?: number;
}

interface Unknown {
  readonly fields: Readonly<Record<string, unknown>>;
  readonly places: Readonly<Record<string, unknown>>;
  /** Fields of places this version does know, by place. */
  readonly placeFields: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly badges: readonly string[];
  readonly surprises: readonly string[];
  readonly homeSecrets: readonly string[];
  /** Fields of the story. */
  readonly story: Readonly<Record<string, unknown>>;
}

const PROFILE_VERSION = 4;
/** Where the story is stored. */
const STORY_PLACE: SettingId = 'lighthouse';
export const MAX_SENT_LINKS = 30;
export const MAX_ENDED = 30;

const NEW_PLACE: PlaceRecord = { saved: null, bestNights: 0, bestScore: 0, finished: 0, ended: [], endedAt: [] };

const forEachPlace = (value: (id: SettingId) => PlaceRecord): Record<SettingId, PlaceRecord> =>
  Object.fromEntries(SETTING_IDS.map((id) => [id, value(id)])) as Record<SettingId, PlaceRecord>;

export const NEW_PROFILE: Profile = {
  look: 'blue',
  wear: NOTHING_CHOSEN,
  partsSeen: 0,
  nickname: null,
  sound: { home: 'on', team: 'meeting' },
  volume: 'full',
  record: null,
  bluffsTold: false,
  badges: [],
  daily: null,
  surprisesSeen: [],
  sentLinks: [],
  sentAt: [],
  challenge: null,
  places: forEachPlace(() => NEW_PLACE),
  team: NEW_TEAM_RECORD,
  playerId: '',
  formerIds: [],
  buildings: [],
  leftBuildings: [],
  story: NEW_STORY,
  placesLit: false,
  homeSecrets: [],
  unknown: { fields: {}, places: {}, placeFields: {}, badges: [], surprises: [], homeSecrets: [], story: {} },
};

/** Nobody who has ever played, or was sent to the lighthouse, needs the instructions opened for them. */
export const isNewcomer = ({ daily, badges, places, story, team }: Profile): boolean =>
  daily === null && team.counted.length === 0 && !story.opened && story.inherited === null && badges.every(isHomeBadge) && Object.values(places).every((p) => p.finished === 0 && p.saved === null);

// --- Storage -----------------------------------------------------------------

export function serializeProfile({ unknown, story, ...profile }: Profile): string {
  const places = Object.fromEntries(
    Object.entries(profile.places).map(([id, { saved, ...record }]) => [
      id,
      {
        ...unknown.placeFields[id], ...record,
        saved: saved && { ...saved, rival: saved.rival && encodeChallenge(saved.rival) },
        ...(id === STORY_PLACE ? { story: { ...unknown.story, ...story } } : {}),
      },
    ]),
  );
  return JSON.stringify({
    ...unknown.fields, ...profile,
    challenge: profile.challenge && { ...profile.challenge, rival: encodeChallenge(profile.challenge.rival) },
    version: PROFILE_VERSION,
    badges: [...profile.badges, ...unknown.badges],
    surprisesSeen: [...profile.surprisesSeen, ...unknown.surprises],
    homeSecrets: [...profile.homeSecrets, ...unknown.homeSecrets],
    places: { ...unknown.places, ...places },
  });
}

/** Whether a stored profile was written by a later version. This one must not write over it. */
export function isFromNewerVersion(raw: string | null): boolean {
  try {
    const data: unknown = raw === null ? null : JSON.parse(raw);
    return isObject(data) && typeof data.version === 'number' && data.version > PROFILE_VERSION;
  } catch {
    return false;
  }
}

const without = (data: Record<string, unknown>, known: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(Object.entries(data).filter(([key]) => !known.includes(key)));
const strangers = (value: unknown, known: readonly string[]): string[] =>
  toList(value).filter((v): v is string => typeof v === 'string' && !known.includes(v));

const storedStory = (places: unknown): Record<string, unknown> => {
  const place = isObject(places) ? places[STORY_PLACE] : null;
  return isObject(place) && isObject(place.story) ? place.story : {};
};

/** What is in there that this version has no name for. Older versions leave only leftovers, which are dropped. */
function parseUnknown(data: Record<string, unknown>): Unknown {
  if (typeof data.version !== 'number' || data.version < PROFILE_VERSION) return NEW_PROFILE.unknown;
  const places = isObject(data.places) ? data.places : {};
  return {
    fields: without(data, ['version', 'muted', ...Object.keys(NEW_PROFILE)]),
    places: without(places, SETTING_IDS),
    placeFields: Object.fromEntries(
      SETTING_IDS.flatMap((id) => {
        const place = places[id];
        const fields = isObject(place) ? without(place, [...Object.keys(NEW_PLACE), ...(id === STORY_PLACE ? ['story'] : [])]) : {};
        return Object.keys(fields).length > 0 ? [[id, fields]] : [];
      }),
    ),
    badges: strangers(data.badges, BADGES.map((b) => b.id)),
    surprises: strangers(data.surprisesSeen, ALL_CONDITIONS),
    homeSecrets: strangers(data.homeSecrets, HOME_SECRET_IDS),
    story: without(storedStory(places), Object.keys(NEW_STORY)),
  };
}

const ALL_CONDITIONS = [...new Set(SETTING_IDS.flatMap((id) => settingById(id).surprises.map((s) => s.kind)))];
/** Phase 3 had roles; each had one of the colours. */
const ROLE_LOOKS: Readonly<Record<string, Look>> = { backend: 'blue', frontend: 'violet', mobile: 'green' };

function parseSaved(value: unknown, setting: SettingId): SavedSeries | null {
  const series = isObject(value) ? parseSeries(value.series, setting) : null;
  if (!isObject(value) || !series) return null;
  const decoded = typeof value.rival === 'string' ? decodeChallenge(value.rival) : null;
  const rival = decoded?.status === 'ok' && decoded.challenge.kind === 'series' ? decoded.challenge : null;
  return { series, rival, earned: knownBadges(value.earned) };
}

const VERDICTS: readonly Verdict[] = ['win', 'loss', 'tie'];

function parseReceived(value: unknown): ReceivedChallenge | null {
  if (!isObject(value) || typeof value.rival !== 'string' || !Number.isSafeInteger(value.day)) return null;
  const decoded = decodeChallenge(value.rival);
  if (decoded.status !== 'ok' || decoded.challenge.kind === 'handover') return null;
  const turn = Math.min(toCount(value.turn), 1e9);
  return { rival: decoded.challenge, day: Number(value.day), verdict: VERDICTS.find((v) => v === value.verdict) ?? null, ...(turn > 0 ? { turn } : {}) };
}

function parsePlace(value: unknown, setting: SettingId, fromLink: boolean): PlaceRecord {
  if (!isObject(value)) return NEW_PLACE;
  const ended = toList(value.ended).filter((seed): seed is number => Number.isSafeInteger(seed)).slice(-MAX_ENDED);
  return {
    saved: parseSaved(value.saved, setting),
    bestNights: toCount(value.bestNights), bestScore: toCount(value.bestScore), finished: toCount(value.finished),
    ended, endedAt: parseNumbers(value.endedAt, ended, fromLink),
  };
}

const SOUND_MODES: readonly unknown[] = ['on', 'meeting', 'off'] satisfies readonly SoundMode[];
/** `muted`: from before there were three states. Whoever wanted silence gets it everywhere. */
function parseSound(value: unknown, muted: boolean): Profile['sound'] {
  const of = (place: SoundPlace): SoundMode => {
    const mode = isObject(value) ? value[place] : undefined;
    return SOUND_MODES.includes(mode) ? (mode as SoundMode) : muted ? 'off' : NEW_PROFILE.sound[place];
  };
  return { home: of('home'), team: of('team') };
}

const knownBadges = (value: unknown): string[] => BADGES.map((b) => b.id).filter((id) => toList(value).includes(id));

/**
 * Reads a stored profile, also one from phase 3. Every field is checked on its own, so
 * damage to one does not cost the player the rest. `fromLink`: it came from another device.
 */
export function parseProfile(raw: string | null, fromLink = false): Profile {
  let data: unknown = null;
  try {
    data = raw === null ? null : JSON.parse(raw);
  } catch {
    // Unreadable: treated like no profile at all.
  }
  if (!isObject(data)) return NEW_PROFILE;
  const { daily, role, places } = data;
  const badges = knownBadges(data.badges);
  const roleLook = typeof role === 'string' && Object.hasOwn(ROLE_LOOKS, role) ? ROLE_LOOKS[role]! : null;
  const sentLinks = toList(data.sentLinks)
    .filter((id): id is string => typeof id === 'string' && /^[0-9a-z]{7}$/.test(id))
    .slice(-MAX_SENT_LINKS);
  const profile: Profile = {
    look: ownLook(toLook(data.look), badges) ?? roleLook ?? NEW_PROFILE.look,
    wear: parseWear(data.wear, badges),
    partsSeen: toCount(data.partsSeen),
    nickname: typeof data.nickname === 'string' ? cleanName(data.nickname) : null,
    sound: parseSound(data.sound, data.muted === true),
    volume: data.volume === 'low' ? 'low' : 'full',
    record: toRecord(data.record),
    bluffsTold: data.bluffsTold === true,
    badges,
    daily:
      isObject(daily) && Number.isSafeInteger(daily.day)
        ? { day: Number(daily.day), streak: Math.max(1, toCount(daily.streak)), score: daily.score === null ? null : toCount(daily.score) }
        : null,
    surprisesSeen: ALL_CONDITIONS.filter((kind) => toList(data.surprisesSeen).includes(kind)),
    sentLinks, sentAt: parseNumbers(data.sentAt, sentLinks, fromLink),
    challenge: parseReceived(data.challenge),
    places: forEachPlace((id) => parsePlace(isObject(places) ? places[id] : null, id, fromLink)),
    team: parseTeamRecord(data.team, fromLink),
    playerId: isPlayerId(data.playerId) ? data.playerId : '',
    formerIds: [...new Set(toList(data.formerIds))].filter((id): id is string => isPlayerId(id) && id !== data.playerId).slice(-MAX_FORMER_IDS),
    ...parseBuildings(data.buildings, data.leftBuildings),
    story: parseStory(storedStory(places), fromLink),
    placesLit: data.placesLit === true,
    homeSecrets: parseSecrets(data.homeSecrets),
    unknown: parseUnknown(data),
  };
  // Whoever played before this was written down has only ever seen them lit
  return data.placesLit === undefined && !isNewcomer(profile) ? { ...profile, placesLit: true } : profile;
}

// --- Wardrobe ----------------------------------------------------------------

export const dressed = (profile: Profile, { look, wear = NOTHING_CHOSEN }: Outfit): Profile => ({ ...profile, look, wear });

/** Something has been earned since the wardrobe was last opened. */
export const hasNewParts = ({ badges, partsSeen }: Profile): boolean => partsFrom(badges).length > partsSeen;

export function openedWardrobe(profile: Profile): Profile {
  const partsSeen = partsFrom(profile.badges).length;
  return partsSeen === profile.partsSeen ? profile : { ...profile, partsSeen };
}

// --- Links -------------------------------------------------------------------

export function rememberLink(profile: Profile, challenge: Link): Profile {
  const id = challengeId(challenge);
  // Sent again: it is the latest once more
  const others = profile.sentLinks.map((link, i) => ({ link, at: profile.sentAt[i] })).filter(({ link }) => link !== id);
  const at = profile.sentAt.length === profile.sentLinks.length ? others.map((o) => o.at!) : [];
  const { list: sentLinks, at: sentAt } = append({ list: others.map((o) => o.link), at }, id, MAX_SENT_LINKS);
  return { ...profile, sentLinks, sentAt };
}

export function isOwnLink(profile: Profile, challenge: Link): boolean {
  return profile.sentLinks.includes(challengeId(challenge));
}

const sameLink = (a: Challenge, b: Challenge): boolean => challengeId(a) === challengeId(b);

/** Keeps a link that was opened, so it can be found again on the home screen. The player's own do not count. */
export function receiveChallenge(profile: Profile, rival: Challenge, today: number): Profile {
  if (isOwnLink(profile, rival)) return profile;
  const { challenge } = profile;
  return { ...profile, challenge: { rival, day: today, verdict: challenge && sameLink(challenge.rival, rival) ? challenge.verdict : null, turn: (challenge?.turn ?? 0) + 1 } };
}

// --- What every finished night has in common ------------------------------------

function award(
  profile: Profile,
  place: SettingId,
  run: NightRun | null,
  rival: Challenge | null,
  context: Partial<Pick<BadgeContext, 'series' | 'official' | 'streak' | 'verdict' | 'story' | 'handedOver' | 'team' | 'home'>>,
): { profile: Profile; earned: readonly EarnedBadge[] } {
  const surprisesSeen = ALL_CONDITIONS.filter(
    (kind) => profile.surprisesSeen.includes(kind) || (run?.won === true && !context.story && run.conditions.includes(kind)),
  );
  const { verdict = null } = context;
  const earned = newBadges(profile.badges, {
    series: null, official: false, streak: 0, story: null, handedOver: false, team: null, home: null,
    ...context,
    finished: finishedSeries(profile),
    storyFinished: profile.story.ended,
    run, surprisesSeen,
    surprisesThere: settingById(place).surprises.map((s) => s.kind),
    // Nobody earns a badge for beating themselves.
    verdict: rival && isOwnLink(profile, rival) ? null : verdict,
  });
  const { challenge } = profile;
  const settled = challenge && rival && context.verdict && sameLink(challenge.rival, rival) ? { ...challenge, verdict: context.verdict, turn: (challenge.turn ?? 0) + 1 } : challenge;
  return { profile: { ...profile, surprisesSeen, challenge: settled, badges: [...profile.badges, ...earned.map((b) => b.id)] }, earned };
}

const finishedSeries = ({ places }: Pick<Profile, 'places'>): number => Object.values(places).reduce((sum, p) => sum + p.finished, 0);

/**
 * Gives every badge that the profile's own numbers already prove. A badge is given at the moment
 * it is earned; but two devices may have earned one only together, and a badge may be younger
 * than what it is for. The caller says so to the player, all at once.
 */
export function settleBadges(profile: Profile): { profile: Profile; earned: readonly EarnedBadge[] } {
  const { places, daily, challenge, story, surprisesSeen, team, homeSecrets } = profile;
  const verdict = challenge && !isOwnLink(profile, challenge.rival) ? challenge.verdict : null;
  const earned = dueBadges(profile.badges, {
    bestNights: Math.max(...Object.values(places).map((p) => p.bestNights)),
    bestScore: Math.max(...Object.values(places).map((p) => p.bestScore)),
    finished: finishedSeries(profile),
    daysInRow: daily && daily.score !== null ? daily.streak : 0,
    verdict, isSeriesDuel: challenge?.rival.kind === 'series',
    surprisesSeen, surprisesByPlace: SETTING_IDS.map((id) => settingById(id).surprises.map((s) => s.kind)),
    chaptersDone: STORY_NIGHTS.filter(({ n, letter }) => letter !== null && n <= story.logs.length).length,
    storyFinished: story.ended,
    team, home: { found: homeSecrets.length, all: HOME_SECRET_IDS.length },
  });
  return earned.length > 0 ? { profile: { ...profile, badges: [...profile.badges, ...earned.map((b) => b.id)] }, earned } : { profile, earned };
}

// --- Daily shift ---------------------------------------------------------------

/** A daily shift in progress. `official` was settled the moment it started. */
export interface DailyShift {
  readonly day: number;
  /** Today's number when it started; one that runs past midnight still counts for its day. */
  readonly today: number;
  readonly rival: DailyChallenge | null;
  readonly official: boolean;
}

/**
 * Books the start of a daily shift. Starting today's, also through a friend's link, uses
 * up the official attempt right away: a reload must not buy a second look at it.
 */
export function beginDaily(
  profile: Profile,
  setup: Omit<DailyShift, 'official'>,
): { profile: Profile; shift: DailyShift } {
  const official = setup.day === setup.today && dailyStatus(profile.daily, setup.today) === 'open';
  return {
    profile: { ...profile, daily: official ? startDaily(profile.daily, setup.today) : profile.daily },
    shift: { ...setup, official },
  };
}

export interface DailyResult {
  readonly profile: Profile;
  readonly title: Title;
  readonly earned: readonly EarnedBadge[];
  readonly verdict: Verdict | null;
}

/** Books a finished daily shift into the profile. */
export function finishDaily(profile: Profile, run: NightRun, shift: DailyShift): DailyResult {
  const { daily: last } = profile;
  // Fills in the attempt booked at the start, unless another tab is already a day further.
  const daily = shift.official && last?.day === shift.day ? { ...last, score: last.score ?? run.score } : last;
  const verdict = shift.rival && compareRuns(run.score, shift.rival.score);
  const awarded = award({ ...profile, daily }, 'office', run, shift.rival, {
    series: null, verdict,
    official: shift.official,
    streak: currentStreak(daily, shift.today),
  });
  return { ...awarded, verdict, title: titleFor(storyOfNight(run)) };
}

// --- Series --------------------------------------------------------------------

const withPlace = (profile: Profile, id: SettingId, change: Partial<PlaceRecord>): Profile => ({
  ...profile,
  places: { ...profile.places, [id]: { ...profile.places[id], ...change } },
});

/** Counts a series that has come to its end, by falling or by being replaced. */
function record({ bestNights, bestScore, finished, ended, endedAt }: PlaceRecord, series: Series): Omit<PlaceRecord, 'saved'> {
  const now = append({ list: ended, at: endedAt }, series.seed, MAX_ENDED);
  return {
    bestNights: Math.max(bestNights, nightsSurvived(series)),
    bestScore: Math.max(bestScore, series.score),
    finished: finished + 1,
    ended: now.list, endedAt: now.at,
  };
}

/** Starts over in a place. A series that was still going there ends now, with its result on record. */
export function openSeries(profile: Profile, id: SettingId, seed: number, rival: SeriesChallenge | null = null): Profile {
  const place = profile.places[id];
  const old = place.saved?.series;
  const played = old !== undefined && (old.nights.length > 0 || old.phase === 'night');
  return withPlace(profile, id, {
    ...(played ? record(place, old) : {}),
    saved: { series: newSeries(rival?.seed ?? seed), rival, earned: [] },
  });
}

/** Whether the stored series is still where this tab believes it is. */
function savedAt(profile: Profile, id: SettingId, { seed, night, phase }: Series): SavedSeries | null {
  const { saved } = profile.places[id];
  const same = saved && saved.series.seed === seed && saved.series.night === night && saved.series.phase === phase;
  return same ? saved : null;
}

/** Keeps the stored meter where the running night has it. Does nothing if another tab has moved on. */
export function saveMeter(profile: Profile, id: SettingId, night: Series, meter: number): Profile {
  const saved = savedAt(profile, id, night);
  return saved ? withPlace(profile, id, { saved: { ...saved, series: trackMeter(saved.series, meter) } }) : profile;
}

/** Marks the night as started before its first second. null: another tab has moved the series on. */
export function enterNight(profile: Profile, id: SettingId, morning: Series, perk: Perk | null): { profile: Profile; series: Series } | null {
  const saved = savedAt(profile, id, morning);
  if (!saved || morning.phase !== 'morning') return null;
  const series = startNight(saved.series, perk);
  return { series, profile: withPlace(profile, id, { saved: { ...saved, series } }) };
}

export interface SeriesResult {
  readonly profile: Profile;
  /** The series with the night counted in: at its next morning, or over. */
  readonly series: Series;
  readonly rival: SeriesChallenge | null;
  /** Badges of this night, and of the whole series. */
  readonly earned: readonly EarnedBadge[];
  readonly earnedInSeries: readonly string[];
  /** Set once the series is over. */
  readonly end: SeriesEnd | null;
}

export interface SeriesEnd {
  readonly title: Title;
  readonly previousNights: number;
  readonly previousScore: number;
  /** Beat the best series of this place. */
  readonly isRecord: boolean;
  readonly verdict: Verdict | null;
}

function book(profile: Profile, id: SettingId, saved: SavedSeries, series: Series, run: NightRun | null): SeriesResult {
  const place = profile.places[id];
  const { rival } = saved;
  const over = series.phase === 'over';
  const survived = nightsSurvived(series);
  const verdict = over && rival ? compareSeries({ survived, nightScores: series.nights.map((n) => n.score) }, rival) : null;
  const counted = over
    ? withPlace(profile, id, { saved: null, ...record(place, series) })
    : profile;
  const { profile: awarded, earned } = award(counted, id, run, rival, {
    series: { survived, score: series.score, perks: series.perks },
    verdict,
  });
  const earnedInSeries = [...saved.earned, ...earned.map((b) => b.id)];
  return {
    profile: over ? awarded : withPlace(awarded, id, { saved: { series, rival, earned: earnedInSeries } }),
    series, rival, earned, earnedInSeries,
    end: over
      ? {
          title: titleFor(storyOfSeries(series, id)),
          previousNights: place.bestNights,
          previousScore: place.bestScore,
          isRecord: survived > place.bestNights || (survived === place.bestNights && series.score > place.bestScore),
          verdict,
        }
      : null,
  };
}

/** Books a finished night of a series. null: another tab has moved the series on. */
export function bookNight(profile: Profile, id: SettingId, night: Series, run: NightRun): SeriesResult | null {
  const saved = savedAt(profile, id, night);
  return saved && night.phase === 'night' ? book(profile, id, saved, finishNight(saved.series, run), run) : null;
}

/** Settles a night somebody walked out of. null: there is none. */
export function settleAbandoned(profile: Profile, id: SettingId): SeriesResult | null {
  const { saved } = profile.places[id];
  return saved?.series.phase === 'night' ? book(profile, id, saved, abandonNight(saved.series), null) : null;
}

/**
 * Quitting from the menu. The same as closing the page and settling on return, which is
 * the whole rule: no cheaper way out. null: another tab has moved the series on.
 */
export const quitNight = (profile: Profile, id: SettingId, night: Series): SeriesResult | null =>
  savedAt(profile, id, night) ? settleAbandoned(profile, id) : null;

// --- The lighthouse story ----------------------------------------------------------

const withStory = (profile: Profile, change: Partial<StoryState>): Profile => ({ ...profile, story: { ...profile.story, ...change } });

/** The opening has been read. */
export const openStory = (profile: Profile): Profile => withStory(profile, { opened: true });

export interface StoryMorning {
  readonly profile: Profile;
  /** The night that was seen through. */
  readonly n: number;
  /** What the player's logbook says about it. */
  readonly line: string;
  readonly earned: readonly EarnedBadge[];
}

/** Books a story night that was seen through. null: another tab is already past it. */
export function finishStoryNight(profile: Profile, n: number, run: NightRun): StoryMorning | null {
  const { story } = profile;
  if (!run.won || story.night !== n) return null;
  const line = ownLogLine(n, run, story.fails);
  const entry = storyEntry(n);
  const booked = withStory(profile, { night: n + 1, fails: 0, calmFrom: null, logs: [...story.logs, line] });
  const { profile: awarded, earned } = award(booked, STORY_PLACE, run, null, {
    story: { chapterDone: entry.letter ? entry.chapterNumber : null, inherited: story.inherited !== null },
  });
  return { profile: withStory(awarded, { morning: { n, badges: earned.map((b) => b.id) } }), n, line, earned };
}

/** The morning that is still to be read, as `finishStoryNight` gave it. */
export function unreadMorning({ story }: Profile): Omit<StoryMorning, 'profile'> | null {
  const { morning, logs } = story;
  return morning && { n: morning.n, line: logs[morning.n - 1]!, earned: badgesById(morning.badges) };
}

/** The morning after night `n` has been read to the end. */
export const readMorning = (profile: Profile, n: number): Profile =>
  profile.story.morning?.n === n ? withStory(profile, { morning: null }) : profile;

/** The player lets the sea be calmer in night `n`, until it is passed. Only counts where it is on offer. */
export const calmSea = (profile: Profile, n: number): Profile =>
  profile.story.night === n && offersCalm(profile.story) ? withStory(profile, { calmFrom: profile.story.fails }) : profile;

/** The light went out. The night is still there; only the count of failures goes up. */
export const failStoryNight = (profile: Profile, n: number): Profile =>
  profile.story.night === n ? withStory(profile, { fails: profile.story.fails + 1 }) : profile;

/**
 * Writes the player's own last line, for the first time or anew. Leaving it empty keeps the
 * one there is; without any, the words that were said to the player are passed on.
 */
export const writeLastLine = (profile: Profile, line: string): Profile =>
  withStory(profile, { lastLine: cleanLine(line) || profile.story.lastLine || cleanLine(FENER_STORY.ending.lastLine.placeholder) });

/** The ending has been read to its last word. */
export function endStory(profile: Profile): { profile: Profile; earned: readonly EarnedBadge[] } {
  if (profile.story.night <= LAST_NIGHT) return { profile, earned: [] };
  return award(withStory(profile, { ended: true, morning: null }), STORY_PLACE, null, null, {});
}

/** Which keeper of the lighthouse the player is. */
export const keeperOf = ({ inherited }: StoryState): number => Math.min(MAX_KEEPERS, (inherited?.n ?? 0) + 1);

/** What the player passes on; null as long as there is no line. */
export function handoverOf({ story }: Profile, name: string): Handover | null {
  return story.ended && story.lastLine ? { kind: 'handover', line: story.lastLine, name: cleanName(name), n: keeperOf(story) } : null;
}

/** Books that a hand-over link was made. */
export function handOver(profile: Profile, link: Handover): { profile: Profile; earned: readonly EarnedBadge[] } {
  return award(rememberLink(profile, link), STORY_PLACE, null, null, { handedOver: true });
}

/**
 * Takes in a hand-over link. The first one makes the player the next keeper, as long as the
 * story is not over; any other is kept as a note in the logbook. The player's own are ignored.
 */
export function receiveHandover(profile: Profile, link: Handover): Profile {
  const { story } = profile;
  const note = { line: link.line, name: link.name, n: link.n };
  if (isOwnLink(profile, link) || (story.inherited && sameNote(story.inherited, note))) return profile;
  if (!story.inherited && !story.ended) return withStory(profile, { inherited: note, inheritedRead: false });
  const { list: received, at: receivedAt } = addNote({ list: story.received, at: story.receivedAt }, note);
  return received === story.received ? profile : withStory(profile, { received, receivedAt });
}

/** What opening a hand-over link came to: the lighthouse is waiting, a note was added, or there was nothing new in it. */
export function arrivalOf(before: Profile, after: Profile): 'waiting' | 'added' | 'known' {
  if (before.story.received !== after.story.received) return 'added';
  const { inherited, inheritedRead, ended } = after.story;
  return inherited && !inheritedRead && !ended ? 'waiting' : 'known';
}

export const readInherited = (profile: Profile): Profile =>
  profile.story.inheritedRead ? profile : withStory(profile, { inheritedRead: true });

// --- The team --------------------------------------------------------------------------

/** Books a finished game with the team. The same one again, after a reload, changes nothing. */
export function finishTeamGame(profile: Profile, game: TeamGame): { profile: Profile; earned: readonly EarnedBadge[] } {
  if (isCounted(profile.team, game) || (!game.played && !game.watched)) return { profile, earned: [] };
  const team = countGame(profile.team, game);
  return award({ ...profile, team }, 'office', null, null, { team: { record: team, game } });
}

/** `fresh`: 32 random hex digits, used only by a player who has no id yet. */
export const withPlayerId = (profile: Profile, fresh: string): Profile => (profile.playerId ? profile : { ...profile, playerId: fresh });

/** The player is in a building, or, with a `day`, a round has ended there. Also one that had been taken off the list. */
export function rememberBuilding(profile: Profile, building: { readonly id: string; readonly name: string; readonly day?: number }, today?: number): Profile {
  const next = withBuilding(profile, building, today);
  return next.buildings === profile.buildings ? profile : { ...profile, ...next };
}

/** Takes a building off the list for good: a link from before that does not bring it back. */
export const forgetBuilding = (profile: Profile, id: string, today?: number): Profile => ({ ...profile, ...withoutBuilding(profile, id, today) });

// --- The home screen --------------------------------------------------------------------

/** Remembers something that was found in the picture behind the menu. The same again changes nothing. */
export function findSecret(profile: Profile, id: string): { profile: Profile; earned: readonly EarnedBadge[] } {
  if (profile.homeSecrets.includes(id) || !HOME_SECRET_IDS.includes(id)) return { profile, earned: [] };
  const homeSecrets = [...profile.homeSecrets, id];
  return award({ ...profile, homeSecrets }, 'office', null, null, { home: { found: homeSecrets.length, all: HOME_SECRET_IDS.length } });
}

import { TEAMS, type Run, type Team } from '../engine';
import { BADGES, newBadges, type BadgeContext } from './badges';
import { cleanName, compareRuns, type Challenge, type Verdict } from './challenge';
import { currentStreak, dailySeed, recordDaily, type DailyRecord } from './daily';
import { titleFor, type Title } from './titles';

/** Everything remembered in the browser between shifts. */
export interface Profile {
  readonly role: Team;
  /** null: never asked. Empty: asked, left blank. */
  readonly nickname: string | null;
  readonly muted: boolean;
  readonly runs: number;
  readonly records: Readonly<Record<Team, number>>;
  readonly wonRoles: readonly Team[];
  readonly badges: readonly string[];
  readonly daily: DailyRecord | null;
}

const PROFILE_VERSION = 3;

export const NEW_PROFILE: Profile = {
  role: 'backend',
  nickname: null,
  muted: false,
  runs: 0,
  records: { backend: 0, frontend: 0, mobile: 0 },
  wonRoles: [],
  badges: [],
  daily: null,
};

/** What phase 2 stored: one best score and the last role, as plain strings. */
export interface Phase2Data {
  readonly best: string | null;
  readonly role: string | null;
}

export function serializeProfile(profile: Profile): string {
  return JSON.stringify({ version: PROFILE_VERSION, ...profile });
}

const toTeam = (value: unknown): Team | null => TEAMS.find((t) => t === value) ?? null;
const toCount = (value: unknown): number => (Number.isSafeInteger(value) && Number(value) > 0 ? Number(value) : 0);
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Reads a stored profile. Every field is checked on its own, so damage to one does not
 * cost the player the rest. Without a phase 3 profile, phase 2 data is carried over.
 */
export function parseProfile(raw: string | null, phase2: Phase2Data): Profile {
  let data: unknown = null;
  try {
    data = raw === null ? null : JSON.parse(raw);
  } catch {
    // Unreadable: treated like no profile at all.
  }
  if (!isObject(data)) {
    const role = toTeam(phase2.role) ?? NEW_PROFILE.role;
    const best = toCount(Number(phase2.best));
    // Phase 2 did not say which role the record belongs to; the last one is the best guess.
    return { ...NEW_PROFILE, role, runs: best > 0 ? 1 : 0, records: { ...NEW_PROFILE.records, [role]: best } };
  }

  const records = isObject(data.records) ? data.records : {};
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const daily = isObject(data.daily) ? data.daily : null;
  return {
    role: toTeam(data.role) ?? NEW_PROFILE.role,
    nickname: typeof data.nickname === 'string' ? cleanName(data.nickname) : null,
    muted: data.muted === true,
    runs: toCount(data.runs),
    records: { backend: toCount(records.backend), frontend: toCount(records.frontend), mobile: toCount(records.mobile) },
    wonRoles: TEAMS.filter((t) => list(data.wonRoles).includes(t)),
    badges: BADGES.map((b) => b.id).filter((id) => list(data.badges).includes(id)),
    daily:
      daily && Number.isSafeInteger(daily.day)
        ? { day: Number(daily.day), streak: Math.max(1, toCount(daily.streak)), score: toCount(daily.score) }
        : null,
  };
}

/** How a shift was started. */
export interface ShiftSetup {
  readonly seed: number;
  /** Number of the daily shift this seed belongs to, if any. */
  readonly day: number | null;
  /** Today's number when the shift started; one that runs past midnight still counts for its day. */
  readonly today: number;
  readonly rival: Challenge | null;
}

export function dailySetup(today: number): ShiftSetup {
  return { seed: dailySeed(today), day: today, today, rival: null };
}

export function challengeSetup(rival: Challenge, today: number): ShiftSetup {
  return { seed: rival.seed, day: rival.day, today, rival };
}

export interface ShiftResult {
  readonly profile: Profile;
  readonly title: Title;
  readonly official: boolean;
  /** Record of this role before the shift. */
  readonly previousRecord: number;
  readonly isRecord: boolean;
  readonly newBadges: readonly { readonly id: string; readonly name: string }[];
  readonly verdict: Verdict | null;
}

/** Books a finished shift into the profile. */
export function finishShift(profile: Profile, run: Run, setup: ShiftSetup): ShiftResult {
  // Today's night counts as the daily however it was opened, also through a friend's link.
  const recorded = setup.day !== null && setup.day === setup.today ? recordDaily(profile.daily, setup.day, run.score) : null;
  const daily = recorded ?? profile.daily;
  const previousRecord = profile.records[run.role];
  const wonRoles = TEAMS.filter((t) => profile.wonRoles.includes(t) || (run.won && t === run.role));
  const verdict = setup.rival && compareRuns(run.score, setup.rival.score);
  const context: BadgeContext = {
    run, wonRoles, verdict,
    runs: profile.runs + 1,
    streak: currentStreak(daily, setup.today),
    official: recorded !== null,
  };
  const earned = newBadges(profile.badges, context);
  return {
    profile: {
      ...profile,
      role: run.role,
      runs: context.runs,
      records: { ...profile.records, [run.role]: Math.max(previousRecord, run.score) },
      wonRoles, daily,
      badges: [...profile.badges, ...earned.map((b) => b.id)],
    },
    title: titleFor(run),
    official: context.official,
    previousRecord,
    isRecord: run.score > previousRecord,
    newBadges: earned,
    verdict,
  };
}

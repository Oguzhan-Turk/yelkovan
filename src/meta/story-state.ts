import { cleanLine, cleanName, keeperNumber } from './challenge';
import { append, parseNumbers, type Recent } from './recent';
import { isObject, toCount, toList } from './saved';
import { LAST_NIGHT } from './story';

/** A line somebody left for whoever comes next. */
export interface KeeperNote {
  readonly line: string;
  /** May be empty. */
  readonly name: string;
  /** Which keeper they were. */
  readonly n: number;
}

/** What is still to be shown about a night: its page, its letter, and the badges it brought. */
export interface UnreadMorning {
  readonly n: number;
  readonly badges: readonly string[];
}

/** How far the player has come in the lighthouse story. */
export interface StoryState {
  /** The opening has been read. */
  readonly opened: boolean;
  /** The night to live next, from 1; one past the last when all are lived. */
  readonly night: number;
  /** How often the light has gone out in that night, in a row. */
  readonly fails: number;
  /** The value of `fails` when the calmer sea was accepted for that night; null: it was not. */
  readonly calmFrom: number | null;
  /** The last night seen through, until its morning has been read. */
  readonly morning: UnreadMorning | null;
  /** The player's logbook: one line per night that was seen through. */
  readonly logs: readonly string[];
  /** The ending has been read to its last word. */
  readonly ended: boolean;
  /** The line the player leaves behind. */
  readonly lastLine: string | null;
  /** Whom the player took the lighthouse over from. */
  readonly inherited: KeeperNote | null;
  readonly inheritedRead: boolean;
  /** Lines of other keepers that came later. */
  readonly received: readonly KeeperNote[];
  /** Their numbers, see recent.ts. */
  readonly receivedAt: readonly number[];
}

export const NEW_STORY: StoryState = {
  opened: false, night: 1, fails: 0, calmFrom: null, morning: null, logs: [], ended: false, lastLine: null, inherited: null, inheritedRead: false, received: [], receivedAt: [],
};

export const MAX_RECEIVED = 20;
export const MAX_LOG_LENGTH = 600;
/** Failures in a row before the calmer sea is offered. */
export const FAILS_BEFORE_CALM = 2;

export const sameNote = (a: KeeperNote, b: KeeperNote): boolean => a.line === b.line && a.name === b.name && a.n === b.n;

/** Newest last. A note that is there already changes nothing. */
export const addNote = (notes: Recent<KeeperNote>, note: KeeperNote): Recent<KeeperNote> =>
  notes.list.some((n) => sameNote(n, note)) ? notes : append(notes, note, MAX_RECEIVED);

/** What comes next in the story, wherever it was left. */
export type StoryStep = 'opening' | 'morning' | 'note' | 'evening' | 'ending' | 'logbook';

export function storyStep({ opened, night, ended, morning, inherited, inheritedRead }: StoryState): StoryStep {
  if (ended) return 'logbook';
  if (!opened) return 'opening';
  if (morning) return 'morning';
  if (inherited && !inheritedRead) return 'note';
  return night > LAST_NIGHT ? 'ending' : 'evening';
}

/** How often the light went out since the calmer sea was accepted; null: it was not. */
export const calmOf = ({ fails, calmFrom }: StoryState): number | null => (calmFrom === null ? null : fails - calmFrom);

/** Whether to ask if the sea should calm down: after every failure from the second on, until it is accepted. */
export const offersCalm = ({ fails, calmFrom }: StoryState): boolean => fails >= FAILS_BEFORE_CALM && calmFrom === null;

/** Only the night before the coming one can still have an unread morning. */
function toMorning(value: unknown, lived: number): UnreadMorning | null {
  if (!isObject(value) || lived === 0 || value.n !== lived) return null;
  return { n: lived, badges: toList(value.badges).filter((b): b is string => typeof b === 'string') };
}

function toNote(value: unknown): KeeperNote | null {
  if (!isObject(value) || typeof value.line !== 'string') return null;
  const line = cleanLine(value.line);
  return line === '' ? null : { line, name: typeof value.name === 'string' ? cleanName(value.name) : '', n: keeperNumber(value.n) };
}

/** Reads the stored story. The logbook decides how far it has come: one line per night. */
export function parseStory(data: Readonly<Record<string, unknown>>, fromLink = false): StoryState {
  const logs = toList(data.logs).filter((l): l is string => typeof l === 'string').slice(0, LAST_NIGHT).map((l) => l.slice(0, MAX_LOG_LENGTH));
  const night = logs.length + 1;
  const fails = Math.min(toCount(data.fails), 999);
  const calmFrom = toCount(data.calmFrom);
  const line = typeof data.lastLine === 'string' ? cleanLine(data.lastLine) : '';
  const received = toList(data.received).slice(-MAX_RECEIVED).flatMap((n) => toNote(n) ?? []);
  return {
    opened: data.opened === true || logs.length > 0,
    night, logs,
    fails,
    calmFrom: calmFrom >= FAILS_BEFORE_CALM && calmFrom <= fails ? calmFrom : null,
    morning: toMorning(data.morning, logs.length),
    ended: data.ended === true && night > LAST_NIGHT,
    lastLine: line || null,
    inherited: toNote(data.inherited),
    inheritedRead: data.inheritedRead === true,
    received, receivedAt: parseNumbers(data.receivedAt, received, fromLink),
  };
}

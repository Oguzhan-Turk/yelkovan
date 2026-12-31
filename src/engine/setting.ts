import type { ConditionKind, PerkId } from './config';
import { ACTIONS, type Action, type Alarm, type Point, type Speech } from './types';

/** Every room is 100×100 units. All furniture hugs the walls, so the walkable floor is one rectangle. */
export const ROOM_SIZE = 100;

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Station {
  readonly id: string;
  /** Also the source of its alarm lines. May contain spaces. */
  readonly name: string;
  readonly box: Box;
  /** Where the character stops; interaction range is measured from here. */
  readonly front: Point;
  /** The side of the room it stands against: where the character looks, and where its bubble goes. */
  readonly wall: 'top' | 'left' | 'right';
  /** Which drawing it gets; the setting's scene module knows the names. */
  readonly look: string;
  /** Helps finding the way, nothing else. Kept clear of the amber/red/green status colours. */
  readonly color: string;
  /** Where the bubble floats, for stations whose top must stay in sight. */
  readonly bubble?: Point;
}

export interface Room {
  /** Where the character's feet can be. Convex, so walking in a straight line always works. */
  readonly floor: Box;
  readonly start: Point;
  readonly stations: readonly Station[];
  /** Where energy is refilled. */
  readonly rest: { readonly box: Box; readonly front: Point };
}

/** One failure told from three stations. Each line still carries its own everyday clue. */
export interface ChainStory {
  readonly title: string;
  readonly parts: readonly { readonly station: string; readonly answer: Action; readonly alarm: Alarm }[];
}

/** One alarm in two parts: what there is to see, and what the station says about it. */
export interface VoicedLine extends Pick<Speech, 'say' | 'sounds' | 'after'> {
  readonly alarm: Alarm;
}

/** Everything a station has to say, by the right answer. */
export interface Voice {
  readonly lines: Readonly<Record<Action, readonly VoicedLine[]>>;
  readonly wrong: readonly string[];
  readonly late: readonly string[];
}

/**
 * The action a station's words push towards whenever they are not true; null if they push here and
 * there, or nowhere. A station with such a temper that claims anything else is telling the truth.
 */
export function temperOf({ lines }: Voice): Action | null {
  const claims = new Set(ACTIONS.flatMap((answer) => lines[answer].flatMap(({ sounds }) => (sounds === null || sounds === answer ? [] : [sounds]))));
  return claims.size === 1 ? [...claims][0]! : null;
}

/** What a place calls a kind of surprise night. */
export interface Surprise {
  readonly kind: ConditionKind;
  readonly name: string;
  /** One line that tells the player what to expect. */
  readonly announcement: string;
}

/** Everything the interface says that depends on the place. */
export interface Words {
  readonly meter: string;
  readonly energy: string;
  /** Shown instead of the energy value when it runs low. */
  readonly tired: string;
  readonly rested: string;
  readonly restBroken: string;
  readonly restFixed: string;
  /** Describes the picture to a screen reader. */
  readonly scene: string;
  readonly nightStart: string;
  readonly calmNight: string;
  readonly morning: string;
  readonly lost: string;
  readonly won: string;
  /** What the meter is, for somebody who has never heard the word. */
  readonly meterRule: string;
  /** How energy works, for the instructions. */
  readonly restRule: string;
  /** What this place calls each action: short enough for a key, and used inside sentences. */
  readonly actions: Readonly<Record<Action, string>>;
  /** When to use each action, in a few words of this place. Shown under the action's name. */
  readonly hints: Readonly<Record<Action, string>>;
  /** What `ignore` is called while somebody is calling: that is no false alarm, and nobody waits for an answer. */
  readonly listen: string;
  readonly listenHint: string;
  /** What a survived night brings, for the instructions. */
  readonly wonRule: string;
  /** Shown instead of the station list when only the surroundings can be seen. */
  readonly blind: { readonly heading: string; readonly line: string };
  /** The night-by-night mode as this place calls it. */
  readonly run: {
    readonly name: string;
    readonly start: string;
    readonly again: string;
    readonly replace: string;
  };
}

/**
 * A place to keep watch in: its layout, its words and its alarms. Engine and interface
 * take all of this from here and know no place by name.
 */
export interface Setting {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly room: Room;
  readonly words: Words;
  /** By station id. */
  readonly voices: Readonly<Record<string, Voice>>;
  readonly chains: readonly ChainStory[];
  /** The surprises that can happen here. The order is part of what a seed means. */
  readonly surprises: readonly Surprise[];
  /** Surprises that can come together, later in a run. */
  readonly pairs?: readonly (readonly [ConditionKind, ConditionKind])[];
  readonly perks: Readonly<Record<PerkId, { readonly name: string; readonly effect: string }>>;
}

export function stationOf(setting: Setting, id: string): Station {
  const station = setting.room.stations.find((s) => s.id === id);
  if (!station) throw new Error(`No station "${id}" in ${setting.id}`);
  return station;
}

/** Reads `source | text with [the clue]`. The source is a station name and may contain spaces. */
export function parseAlarm(line: string): Alarm {
  const match = /^([^|[\]]*[^|[\]\s]) \| ([^[\]]*)\[([^[\]]+)\]([^[\]]*)$/.exec(line);
  if (!match) throw new Error(`Alarm line needs "source | text [clue]": ${line}`);
  const [, source, before, clue, after] = match as unknown as [string, string, string, string, string];
  return { source, text: before + clue + after, clue: [before.length, before.length + clue.length] };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clampToBox({ x, y }: Point, box: Box): Point {
  return {
    x: Math.min(box.x + box.w, Math.max(box.x, x)),
    y: Math.min(box.y + box.h, Math.max(box.y, y)),
  };
}

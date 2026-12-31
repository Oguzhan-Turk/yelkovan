import { isPlayerId } from '../meta/buildings';
import { decodeWear, encodeWear, isWearCode, withFace } from '../meta/wardrobe';
import { TEAM } from './config';

/**
 * The mirror on the door of the wardrobe: what somebody wears changes at any
 * time, who they are does not change in the middle of an evening. From the moment a game starts with them in the building
 * it holds their face until their evening is over. That is told by what was played and not by the calendar: so long after the
 * last game that began with them (`TEAM.mirror`). Midnight ends nothing, and a game after it does not reach into the next
 * evening. Kept in the building's record, or going out and coming back would be a way around it. Pure; the ids are the
 * secret ones, and no client hears them.
 */
export interface Mirror {
  /** An id, the face as the code of somebody who wears nothing (meta/wardrobe.ts), and when their last game began, in milliseconds. */
  readonly faces: readonly Held[];
}
type Held = readonly [who: string, face: string, at: number];

/** The code of the clothes in `wear` on the face in `face`; undefined for whoever has chosen neither. */
export function onFace(wear: string | undefined, face: string | undefined): string | undefined {
  const code = encodeWear(withFace(decodeWear(wear), decodeWear(face)));
  return /^0*$/.test(code) ? undefined : code;
}
const faceOf = (wear: string | undefined): string => onFace(undefined, wear) ?? encodeWear();

/** Also when a clock was wrong once and is right again: from so far ahead nothing is held either. */
const isOn = ([, , at]: Held, now: number): boolean => Math.abs(now - at) < TEAM.mirror.heldMs;

/** `ids`: every id somebody is known by. Null: the mirror is open to them. */
export const heldFace = (mirror: Mirror | undefined, now: number, ids: readonly string[]): string | null =>
  mirror?.faces.find((held) => ids.includes(held[0]) && isOn(held, now))?.[1] ?? null;
/** When the mirror next opens to somebody, if nothing is played until then. */
export const opensAt = (mirror: Mirror | undefined, now: number): number =>
  Math.min(...(mirror?.faces ?? []).filter((held) => isOn(held, now)).map(([, , at]) => at + TEAM.mirror.heldMs));

/** What they come in with, on the face the mirror holds for them. */
export function reflected<T extends { readonly wear?: string | undefined }>(mirror: Mirror | undefined, now: number, ids: readonly string[], seen: T): T {
  const face = heldFace(mirror, now, ids);
  if (face === null) return seen;
  const { wear, ...rest } = seen;
  const code = onFace(wear, face);
  return { ...rest, ...(code === undefined ? {} : { wear: code }) } as T;
}

/** A game starts with these people: whoever is held stays so for as long again, whoever is not is from now on. Evenings that are over are forgotten. */
export function holding(mirror: Mirror | undefined, now: number, people: readonly { readonly ids: readonly string[]; readonly wear: string | undefined }[]): Mirror | undefined {
  let faces = (mirror?.faces ?? []).filter((held) => isOn(held, now));
  for (const { ids, wear } of people) {
    if (ids.length === 0) continue;
    const face = heldFace({ faces }, now, ids) ?? faceOf(wear);
    // Under every id: another device of theirs may know only one of them
    faces = [...faces.filter(([who]) => !ids.includes(who)), ...ids.map((id) => [id, face, now] as const)];
  }
  // Too many: whoever has not played for the longest goes first
  return faces.length > 0 ? { faces: faces.slice(-TEAM.building.people) } : undefined;
}

/** Of what was written down, what makes sense. Lost, the mirror is open: no harm. */
export function readMirror(value: unknown): Mirror | null {
  if (typeof value !== 'object' || value === null) return null;
  const { faces } = value as Readonly<Record<string, unknown>>;
  if (!Array.isArray(faces)) return null;
  const read = faces.filter((f): f is [string, string, number] => Array.isArray(f) && isPlayerId(f[0]) && isWearCode(f[1]) && Number.isSafeInteger(f[2])).map(([who, face, at]) => [who, face, at] as const);
  return read.length > 0 ? { faces: read.slice(-TEAM.building.people) } : null;
}

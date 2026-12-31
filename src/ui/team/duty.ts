import { CONFIG, distance, type Point } from '../../engine';

/** Somebody real who plays on this floor right now. */
export interface OnDuty {
  readonly id: number;
  readonly at: Point;
}

/**
 * Whose alarm it is, for the ears: that of one single person. A dozen laptops sit in one call, and an alarm that all of
 * them play comes back a dozen times; the pictures show it to everybody anyway. It falls to whoever has the shortest way
 * among those who are not at another alarm already; when all of them are, to the nearest. Co-workers do not count: a
 * person who relied on their ears would wait for ever.
 */
export function fallsTo(front: Point, people: readonly OnDuty[], otherAlarms: readonly Point[]): number | null {
  const isFree = ({ at }: OnDuty): boolean => otherAlarms.every((alarm) => distance(alarm, at) > CONFIG.walk.reach);
  const free = people.filter(isFree);
  const near = [...(free.length > 0 ? free : people)].sort((a, b) => distance(a.at, front) - distance(b.at, front) || a.id - b.id);
  return near[0]?.id ?? null;
}

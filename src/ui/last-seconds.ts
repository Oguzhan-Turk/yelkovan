import { distance, type Point, type Station } from '../engine';

/** The id of the station somebody stands at, or has the shortest way to. */
export const nearestStation = (stations: readonly Station[], at: Point): string =>
  stations.reduce((a, b) => (distance(b.front, at) < distance(a.front, at) ? b : a)).id;

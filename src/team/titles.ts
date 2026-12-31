import { createRng, shuffled } from '../engine';
import { deriveSeed } from '../engine/rng';
import type { Stats } from './person';
import type { TeamTitle } from './words';

export interface Candidate {
  readonly id: number;
  readonly home: number | null;
  readonly watch: boolean;
  readonly stats: Stats;
}

/** Titles that one person earns by doing the most of something. Rare things first. */
const EARNED: readonly { readonly title: TeamTitle; readonly score: (s: Stats) => number; readonly from: number }[] = [
  { title: 'basement', score: (s) => s.basement, from: 1 },
  { title: 'guest', score: (s) => s.asGuest, from: 1 },
  { title: 'neighbour', score: (s) => s.visits, from: 1 },
  { title: 'elevator', score: (s) => s.rides, from: 2 },
  { title: 'last-moment', score: (s) => s.lastMoment, from: 1 },
  { title: 'coffee', score: (s) => s.queuedMs, from: 1000 },
  { title: 'chain', score: (s) => s.chains, from: 1 },
  { title: 'cheer', score: (s) => s.emotes, from: 5 },
  { title: 'brewer', score: (s) => s.coffees, from: 3 },
  { title: 'quick', score: (s) => (s.solved >= 5 ? s.spareMs / s.solved : 0), from: 1 },
  { title: 'walker', score: (s) => s.walked, from: 500 },
];
/** For everybody else. What each of them says has to be true of whoever gets it: these two are of anybody. */
const FOR_ALL: readonly TeamTitle[] = ['steady', 'night-owl'];

/** One title each. `dawned`: some floor has seen a morning. The hero of every floor comes first, then every other title goes to whoever did most for it. */
export function awardTitles(people: readonly Candidate[], seed: number, dawned = true): Map<number, TeamTitle> {
  const titles = new Map<number, TeamTitle>();
  const players = people.filter((p) => !p.watch);
  for (const p of people) if (p.watch) titles.set(p.id, 'owl');

  const give = (title: TeamTitle, group: readonly Candidate[], score: (s: Stats) => number, from: number): void => {
    let best: Candidate | null = null;
    for (const p of group) {
      if (titles.has(p.id) || score(p.stats) < from) continue;
      if (!best || score(p.stats) > score(best.stats)) best = p;
    }
    if (best) titles.set(best.id, title);
  };
  for (const home of new Set(players.map((p) => p.home))) {
    const floor = players.filter((p) => p.home === home);
    give('hero', floor, (s) => s.solved, 1);
  }
  for (const { title, score, from } of EARNED) give(title, players, score, from);
  const rest = shuffled(createRng(deriveSeed(seed, 0x7171)), [...FOR_ALL, 'light', 'dawn'] as const);
  // A light needs somebody who has mended something, and a dawn a morning that came
  const fits = (title: TeamTitle, p: Candidate): boolean => (title === 'light' ? p.stats.solved > 0 : title === 'dawn' ? dawned : true);
  players.filter((p) => !titles.has(p.id)).forEach((p, i) => {
    const own = rest.filter((t) => fits(t, p));
    titles.set(p.id, own[i % own.length]!);
  });
  return titles;
}

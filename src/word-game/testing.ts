/** For tests only: tables to play at, and whole games played by dice. */
import { WORDS } from '../content/word-list';
import { boards } from './boards';
import { createRng, pick, type Rng } from '../engine/rng';
import { WORD_GAME, type Pace } from './config';
import { CARDS, act, advance, guessers, join, leave, narrator, newGame, other, type Action, type Game, type Id, type Owner, type Pad, type Setup, type Team } from './rules';

const range = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + i);
/** Blue: narrator 1, guessers from 2. Red: narrator 11, guessers from 12. */
export function table(desks = 3, more: Partial<Setup> = {}): Game {
  return newGame({ words: boards(WORDS, 5, 0), seeds: { words: 5, key: [9] }, teams: { blue: { narrator: 1, guessers: range(2, desks) }, red: { narrator: 11, guessers: range(12, desks) } }, owls: [30], ...more })!;
}
export const seats = (g: Game, team: Team = g.turn): { readonly narrator: Id; readonly guessers: readonly Id[] } => ({
  narrator: team === 'blue' ? 1 : 11,
  guessers: Object.entries(g.people).filter(([, p]) => p.role === 'guesser' && p.team === team).map(([id]) => Number(id)),
});
/** A closed card of somebody's. */
export const card = (g: Game, owner: Owner, skip = 0): number => g.key.map((o, i) => (o === owner && !g.opens.some((x) => x.card === i) ? i : -1)).filter((i) => i >= 0)[skip]!;
export const clue = (g: Game, number = 2, now = 0): Game => act(g, narrator(g, g.turn)!, { type: 'clue', word: 'ZZZ', number }, now);
/** As many guessers as it takes put a dart on a card, and the first of them opens it. */
export function open(g: Game, at: number, now = 0): Game {
  const who = seats(g).guessers.filter((id) => g.people[id]!.here);
  const darted = who.reduce((next, id) => act(next, id, { type: 'dart', on: at }, now), g);
  return act(darted, who[0]!, { type: 'open', card: at }, now);
}

/** In a game with a timer they hold cards as well; the dice of one without fall as ever. */
export function choose(rng: Rng, g: Game, id: Id): Action {
  const any = (): number => Math.floor(rng() * CARDS);
  const darted = g.darts.map((d) => d.on).filter((on): on is number => on !== 'bell');
  const role = g.people[id]?.role;
  if (g.clock && role === 'guesser' && rng() < 0.12) return rng() < 0.85 ? { type: 'hold', on: darted.length ? pick(rng, darted) : 'bell' } : { type: 'unhold' };
  // Whoever sits before a pad draws, more often than not
  if (g.pad && role === 'guesser' && g.people[id]!.team === g.pad.team && rng() < 0.8) {
    if (g.pad.by !== id) return { type: 'pencil' };
    if (rng() < 0.03) return { type: 'sit', to: 'owl' };
    return rng() < 0.05 ? { type: 'drawn' } : { type: 'stroke', points: Array.from({ length: Math.floor(rng() * (WORD_GAME.paper.points + 2)) }, () => [Math.floor(rng() * 101), Math.floor(rng() * 77)] as const) };
  }
  const r = rng();
  // Now and then something that makes no sense at all
  if (r < 0.04) return pick(rng, [{ type: 'open', card: -1 }, { type: 'dart', on: 99 }, { type: 'clue', word: 'iki söz', number: 0 }, { type: 'nothing' }, { type: 'wish', fill: 'lava' }, { type: 'mic', team: 'green' }] as unknown as Action[]);
  if (r < 0.1) return { type: 'mic', team: pick(rng, ['blue', 'red'] as const) };
  // In and out of the desks, now and then where it is not allowed
  if (r < (role === 'owl' ? 0.5 : 0.115)) return { type: 'sit', to: role === 'guesser' && rng() < 0.7 ? 'owl' : pick(rng, ['blue', 'red'] as const) };
  if (role === 'narrator') {
    const rivals = g.key.map((o, i) => (o === g.rival ? i : -1)).filter((i) => i >= 0);
    return pick<Action>(rng, [{ type: 'clue', word: 'ZZZ', number: 1 + Math.floor(rng() * 9) }, { type: 'pose', pose: Math.floor(rng() * WORD_GAME.poses) }, { type: 'rival', card: rivals.length ? pick(rng, rivals) : any() }]);
  }
  const s = rng();
  if (s < 0.36) return { type: 'dart', on: rng() < 0.15 ? 'bell' : darted.length && rng() < 0.55 ? pick(rng, darted) : any() };
  if (s < 0.4) return { type: 'undart', on: darted.length ? pick(rng, darted) : 'bell' };
  if (s < 0.62) return { type: 'open', card: darted.length ? pick(rng, darted) : any() };
  if (s < 0.68) return { type: 'pass' };
  if (s < 0.75) return { type: 'walk', card: any() };
  if (s < 0.87) return { type: 'jab' };
  if (s < 0.91) return { type: 'duck' };
  if (s < 0.93) return { type: 'recall' };
  return rng() < 0.8 ? { type: 'wish', fill: pick(rng, WORD_GAME.fills) } : { type: 'unwish' };
}

/** A whole game, with people who come, go and press whatever they like. `seen` hears of every change. `slow`: how much longer than usual they take. */
export function randomGame(seed: number, seen: (g: Game, now: number) => void = () => {}, most: number = WORD_GAME.team.most, { pace = null, slow = 1 }: { readonly pace?: Pace | null; readonly slow?: number } = {}): Game {
  const rng = createRng(seed);
  const size = (): number => 1 + Math.floor(rng() * most);
  const alone = rng() < 0.2;
  let g = table(1, {
    seeds: { words: seed, key: [seed + 1] }, pace,
    teams: alone ? { blue: { narrator: 1, guessers: range(2, 1 + Math.floor(rng() * 2)) } } : { blue: { narrator: 1, guessers: range(2, size()) }, red: { narrator: 11, guessers: range(12, size()) } },
  });
  const ids = Object.keys(g.people).map(Number);
  seen(g, 0);
  for (let step = 0, now = 0; step < 6000 && !g.over; step++) {
    // The room looks at the clock in between, whoever does something or not
    for (let wait = Math.floor(rng() * 500 * slow); wait > 0; wait -= 500) {
      now += Math.min(500, wait);
      const later = pace || g.pad ? advance(g, now) : g;
      if (later !== g) seen((g = later), now);
    }
    if (g.over) break;
    const r = rng();
    const gone = ids.filter((id) => !g.people[id]?.here);
    let next: Game;
    if (r < 0.015 || (g.pad?.by != null && r < 0.03)) next = leave(g, g.pad?.by != null && rng() < 0.7 ? g.pad.by : pick(rng, ids), now);
    else if (r < 0.09 && gone.length) next = join(g, pick(rng, gone), now);
    else if (r < 0.093 && ids.length < 24) { ids.push(40 + ids.length); next = join(g, ids.at(-1)!, now); }
    else {
      // Mostly somebody whose move it could be
      const empty = ([g.turn, other(g.turn)] as const).some((t) => t !== g.rival && narrator(g, t) === null);
      const due = ids.filter((id) => { const p = g.people[id]; return p?.here && p.team === g.turn && p.role === (g.phase === 'guess' ? 'guesser' : 'narrator'); });
      const drawers = g.pad ? guessers(g, g.pad.team).filter((id) => g.pad!.by === null || g.pad!.by === id) : [];
      const id = drawers.length && rng() < 0.6 ? pick(rng, drawers) : due.length && !empty && rng() < 0.8 ? pick(rng, due) : pick(rng, ids);
      next = act(g, id, choose(rng, g, id), now);
    }
    if (next !== g) seen((g = next), now);
  }
  return g;
}

const mirrored = (pad: Pad): Pad => ({ ...pad, strokes: pad.strokes.map((s) => s.map(([x, y]) => [WORD_GAME.paper.w - x, WORD_GAME.paper.h - y] as const)) });
/** What this person must not learn, changed: for them the two games look the same. */
export function scrambledFor(g: Game, id: Id): Game {
  const p = g.people[id];
  const { pad } = g;
  const sees = !!p && p.role === 'guesser' && p.team === pad?.team;
  const dark = scramble(g, (booth) => !!p && p.role !== 'owl' && p.team === other(booth) && !g.rival);
  return { ...dark, pad: pad && sees ? (pad.by === id ? pad : { ...mirrored(pad), strokes: [...mirrored(pad).strokes, [[1, 1]]] }) : null };
}
/** The same game with every secret changed: closed cards, the die, how narrators stand, what is on a pad, and the wishes for the booths that are not `kept`. */
export function scramble(g: Game, kept: (booth: Team) => boolean): Game {
  const closed = g.key.map((_, i) => i).filter((i) => !g.opens.some((o) => o.card === i));
  const key = [...g.key];
  closed.forEach((i, k) => { key[i] = g.key[closed[(k + 1) % closed.length]!]!; });
  const booth = (team: Team) => (kept(team) ? g.booths[team] : { ...g.booths[team], votes: { 999: 'snow' as const } });
  return { ...g, key, die: g.die + 1, pad: g.pad && mirrored(g.pad), poses: { blue: (g.poses.blue + 1) % 4, red: (g.poses.red + 1) % 4 }, booths: { blue: booth('blue'), red: booth('red') } };
}

import { PACES, WORD_GAME } from './config';
import type { Game } from './rules';
import { randomGame, scrambledFor } from './testing';
import { view } from './view';

const { timer: T, walk: WALK } = WORD_GAME;
const { opening: OPENING, rung: RUNG, card: CARD } = T.stands;
const rest = (g: Game, now: number): number => Math.max(0, g.clock!.ends - Math.max(now, g.clock!.still));

/** For tests only: games with a glass, by dice. Throws as soon as a turn is longer than it may be, or somebody learns something; gives back how much of everything there was. */
export function timedGames(from: number, to: number) {
  let [turns, rung, held, last, topped] = [0, 0, 0, 0, 0];
  for (let seed = from; seed <= to; seed++) {
    const pace = PACES[seed % 3]!;
    const { clue: tell, guess, first } = T.paces[pace];
    let before: Game | null = null;
    let since = 0;
    const end = randomGame(seed, (g, now) => {
      if (g.phase !== 'over' && seed % 6 === 0) {
        for (const id of [...Object.keys(g.people).map(Number), 999]) {
          if (g.people[id]?.role === 'narrator') continue;
          const dark = scrambledFor(g, id);
          if (JSON.stringify(view(g, id)) !== JSON.stringify(view(dark, id))) throw new Error(`seed ${seed}: ${id} learns something`);
        }
      }
      if (g.clock) {
        const r = rest(g, now);
        if (r > g.clock.full) throw new Error(`seed ${seed}: more than a full glass`);
        // Whatever runs after zero has begun before it
        if (now >= g.clock.ends + T.graceMs + T.holdMs + 1 && !g.walk) throw new Error(`seed ${seed}: nobody looks at the glass`);
      }
      if (Object.keys(g.holds).length) held++;
      if (g.clock?.topped) topped++;
      if (before && (before.turn !== g.turn || before.phase !== g.phase)) {
        // From a standing start: the part itself, sand for the words that were right, a card each, and what was still on its way
        const words = g.opens.length;
        const most = before.phase === 'clue' ? tell + first + T.micMs + OPENING + CARD + RUNG + T.graceMs : guess + words * (T.rightMs + CARD) + T.graceMs + T.holdMs + WALK.ms + WALK.laps * WALK.lapMs;
        // `randomGame` looks every half second
        if (before.phase !== 'rival' && now - since > most + 500) throw new Error(`seed ${seed}: ${before.phase} took ${now - since}`);
        if (before.clock && g.opens.length > before.opens.length && now >= before.clock.ends) { last++; if (!g.over && g.turn === before.turn && !g.rival) throw new Error(`seed ${seed}: a card after the last one`); }
        turns++;
        since = now;
      }
      before = g;
    }, 4, { pace, slow: 1 + (seed % 5) * 4 });
    if (!end.over) throw new Error(`seed ${seed} never ends`);
    rung += end.rung;
  }
  return { turns, rung, held, last, topped };
}

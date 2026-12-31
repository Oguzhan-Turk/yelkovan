import { WORD_GAME } from './config';
import { barred, dartsOn, left, needed, other, quiver, type Booth, type Game, type Id, type Owner, type Person, type Team } from './rules';

/**
 * What one person may know, and all that a server may send them. The key goes to a narrator, and to everybody once the game
 * is over. Fields are listed one by one: whatever is added to a `Game` stays at the server until it is added here too.
 */
export function view(g: Game, id: Id) {
  const p: Person = g.people[id] ?? { role: 'owl', team: null, here: false };
  const told = p.role === 'narrator' || g.phase === 'over';
  const opened = new Set(g.opens.map((o) => o.card));
  /** The wishes for a booth are for the team that makes them. */
  const seen = (team: Team): Booth & { readonly barred: ReturnType<typeof barred> } => {
    const { fill, votes } = g.booths[team];
    const ours = !g.rival && p.role !== 'owl' && p.team === other(team);
    return { fill, votes: ours ? { ...votes } : {}, barred: ours ? barred(g, team) : [] };
  };
  /** The pad is for the desks it lies open for, and the lines on it for whoever draws them. */
  const pad = g.pad && p.role === 'guesser' && p.team === g.pad.team ? { opening: g.pad.opening, by: g.pad.by, ends: g.pad.ends, strokes: g.pad.by === id ? g.pad.strokes : null } : null;
  return {
    you: { id, ...p },
    words: g.words,
    /** By card: whose it is, where this person may know. */
    cards: g.key.map((owner, card): Owner | null => (told || opened.has(card) ? owner : null)),
    first: g.first,
    rival: g.rival,
    turn: g.turn,
    phase: g.phase,
    clue: g.clue,
    clues: g.clues,
    used: g.used,
    opens: g.opens,
    left: { blue: left(g, 'blue'), red: left(g, 'red') },
    people: g.people,
    wrongs: g.wrongs,
    darts: g.darts,
    bell: dartsOn(g, 'bell'),
    need: needed(g, g.turn),
    quiver: p.role === 'guesser' && p.team === g.turn ? quiver(g, id) : 0,
    walk: g.walk,
    jabs: g.jabs,
    shelf: { blue: seen('blue'), red: seen('red') },
    /** Only one's own: how the other narrator stands is seen when a card opens. */
    pose: p.role === 'narrator' && p.team ? g.poses[p.team] : null,
    poses: WORD_GAME.poses,
    shown: g.shown,
    over: g.over,
    pace: g.pace,
    /** Its times and nothing more. */
    clock: g.clock && { part: g.clock.part, ends: g.clock.ends, still: g.clock.still, full: g.clock.full },
    rung: g.rung,
    pad,
    papers: g.papers,
  };
}
export type View = ReturnType<typeof view>;

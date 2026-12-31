import { WORD_GAME } from '../word-game/config';
import type { ClientMessage, PersonInfo, RoomInfo, ServerMessage } from '../word-game/protocol';
import type { Id, Owner, Target, Team } from '../word-game/rules';
import type { View } from '../word-game/view';
import type { Fill } from '../yarisma/fills';
import { LINES } from '../yarisma/lines';

/**
 * What the messages of a room add up to, what follows from it for the one who is looking, and what has just happened.
 * Pure. It knows only what the server has sent, and our own darts a moment before the server does.
 */
export interface Client {
  /** 0 before the welcome. */
  readonly me: Id;
  readonly room: RoomInfo | null;
  readonly view: View | null;
  /** Who we may be in this building, or have said we are; null as long as the server says nothing of it. */
  readonly names: Omit<Extract<ServerMessage, { t: 'names' }>, 't'> | null;
  /** What we have asked for and not yet seen an answer to, the oldest first. */
  readonly sent: readonly Sent[];
}
export interface Sent {
  readonly message: ClientMessage;
  readonly at: number;
  /** The game as it was then. */
  readonly turn: Team | null;
  /** How often the lever had been pulled. */
  readonly mixes: number;
}
export const EMPTY: Client = { me: 0, room: null, view: null, names: null, sent: [] };
/** Asked for so long ago and nothing seen of it: forgotten. */
export const FORGET_MS = 4000;

export type Happened =
  /** A game begins, or we find one going on. */
  | { readonly t: 'game'; readonly fresh: boolean }
  | { readonly t: 'clue'; readonly team: Team; readonly word: string; readonly number: number }
  | { readonly t: 'dart' | 'undart'; readonly by: Id; readonly on: Target }
  | {
      readonly t: 'open';
      readonly card: number;
      readonly team: Team;
      readonly by: Id;
      readonly alone: boolean;
      readonly owner: Owner;
      /** How their narrator stood. */
      readonly pose: number;
      /** Who had a dart on it. */
      readonly darts: readonly Id[];
    }
  | { readonly t: 'pass'; readonly team: Team }
  /** A wish for what the other booth gets filled with, and one taken back: only those of our own team are ever seen. */
  | { readonly t: 'wish' | 'unwish'; readonly by: Id; readonly fill: Fill }
  | { readonly t: 'walk'; readonly by: Id; readonly card: number }
  /** Back to the desk without having opened anything: by themselves, or stopped by darts. */
  | { readonly t: 'home'; readonly by: Id; readonly card: number; readonly stopped: boolean }
  | { readonly t: 'jab'; readonly by: Id }
  | { readonly t: 'hit'; readonly by: Id }
  | { readonly t: 'duck'; readonly by: Id }
  | { readonly t: 'mic'; readonly by: Id; readonly team: Team }
  | { readonly t: 'over'; readonly winner: Team | null; readonly why: 'words' | 'cat' | 'broken' }
  | { readonly t: 'refused'; readonly message: ClientMessage };

// --- What is shown: the server's word, and our own darts that are on their way there

/** The darts as this screen shows them. */
export function darts(c: Client): View['darts'] {
  const v = c.view;
  if (!v) return [];
  let out = v.darts;
  for (const { message: m, turn } of c.sent) {
    // Of an earlier turn: all darts are back in their owners' hands since
    if (turn !== v.turn || v.phase !== 'guess') continue;
    if (m.t === 'undart') out = out.filter((d) => d.by !== c.me || d.on !== m.on);
    else if (m.t === 'dart' && !out.some((d) => d.by === c.me && d.on === m.on) && !(typeof m.on === 'number' && opened(v, m.on))) out = [...out, { by: c.me, on: m.on }];
  }
  return out;
}
export const dartsOn = (c: Client, on: Target): readonly Id[] => darts(c).filter((d) => d.on === on).map((d) => d.by);
/** Darts still in our hand. */
export function quiver(c: Client): number {
  const v = c.view;
  if (!v?.clue || !atDesk(c)) return 0;
  return Math.max(0, Math.min(WORD_GAME.darts, v.clue.number + 1) - darts(c).filter((d) => d.by === c.me).length);
}
const opened = (v: View, card: number): boolean => v.opens.some((o) => o.card === card);
export const enough = (c: Client, on: Target): boolean => !!c.view && dartsOn(c, on).length >= c.view.need;

export const person = (c: Client, id: Id): PersonInfo | null => c.room?.people.find((p) => p.id === id) ?? null;
/** From so many games in a row one way or the other it shows on somebody. */
const STREAK = 3;
export type Streak = 'flame' | 'cloud' | null;
export function streakOf(c: Client, id: Id): Streak {
  const games = c.room?.streaks[id] ?? 0;
  return games >= STREAK ? 'flame' : games <= -STREAK ? 'cloud' : null;
}
export const nameOf = (c: Client, id: Id): string => person(c, id)?.name ?? '?';
/** Whoever sits in the booth of a team in the running game. */
export const teller = (v: View, team: Team): Id | null => {
  const found = Object.entries(v.people).find(([, p]) => p.role === 'narrator' && p.team === team);
  return found ? Number(found[0]) : null;
};
/** Whether we may take the microphone of a team in a running game: it hangs, and it is ours to take. */
export function mayTake(c: Client, team: Team): boolean {
  const v = c.view;
  if (!v || v.over || v.rival === team || teller(v, team) !== null || !v.you.here) return false;
  if (v.you.role === 'owl') return v.you.team === null || v.you.team === team;
  return v.you.team === team && desk(v, team).filter((id) => v.people[id]!.here).length > 1;
}
/** Those at the desks of a team, in a game; also those whose line is gone. */
export const desk = (v: View, team: Team): readonly Id[] =>
  Object.entries(v.people).filter(([, p]) => p.role === 'guesser' && p.team === team).map(([id]) => Number(id)).sort((a, b) => a - b);
export const owlsOf = (v: View): readonly Id[] => Object.entries(v.people).filter(([, p]) => p.role === 'owl' && p.here).map(([id]) => Number(id));

export const walking = (c: Client): boolean => c.view?.walk?.by === c.me;
/** The sign is the watchers' own: whoever has had a part in this game, or seen the key, cannot make the room clap. */
export const mayClap = (c: Client): boolean => c.view?.you.role === 'owl' && c.view.you.team === null && !c.view.people[c.me]?.knows;
/** Our team is guessing and we are one of those who do it. */
export function atDesk(c: Client): boolean {
  const v = c.view;
  return !!v && v.phase === 'guess' && v.you.role === 'guesser' && v.you.team === v.turn && v.you.here;
}

// --- What the announcer says after a wrong card

/**
 * Which of the lines, and in whose colour, told from where one sits: a mistake that helps the other team is the erring
 * team's to hear as ever, a present to that team, and a plain report to whoever only watches.
 */
export function verdictOn(o: { readonly team: Team; readonly owner: Owner; readonly alone: boolean }, you: View['you']): { readonly lines: 'alone' | 'none' | 'theirs' | 'gift' | 'owls'; readonly team: Team } {
  const gave = o.owner !== 'none';
  if (gave && you.role === 'owl') return { lines: 'owls', team: o.team };
  if (gave && you.team === o.owner) return { lines: 'gift', team: you.team };
  return { lines: o.alone ? 'alone' : gave ? 'theirs' : 'none', team: o.team };
}

/**
 * What may be said about somebody who opened a wrong card on their own. That their team had warned them is only said
 * where there is a team besides them, and never to the one who did it: they know whether they were.
 */
export const aloneLines = ({ guessers, mine }: { readonly guessers: number; readonly mine: boolean }): readonly string[] =>
  guessers > 1 && !mine ? [...LINES.alone, LINES.warned] : LINES.alone;

// --- The shelf of the team that waits

/** The booth we may wish a filling for: the other team's, as a guesser of a game between two teams. */
export const wishedBooth = (v: View): Team | null => (v.you.role === 'guesser' && v.you.team && !v.rival ? (v.you.team === 'blue' ? 'red' : 'blue') : null);
/** It is the other team's turn and nothing is in that booth yet, as far as the server has said. */
export function mayWish(v: View): boolean {
  const booth = wishedBooth(v);
  return !!booth && v.you.here && !v.over && v.turn !== v.you.team && v.shelf[booth].fill === null;
}
/** The wishes as this screen shows them: the server's, and our own on its way. */
export function wishes(c: Client): Readonly<Record<Id, Fill>> {
  const v = c.view;
  const booth = v ? wishedBooth(v) : null;
  if (!v || !booth) return {};
  let out: Readonly<Record<Id, Fill>> = v.shelf[booth].votes;
  if (v.shelf[booth].fill !== null) return out;
  for (const { message: m } of c.sent) {
    if (m.t === 'wish') out = { ...out, [c.me]: m.fill };
    else if (m.t === 'unwish') { const { [c.me]: _, ...rest } = out; out = rest; }
  }
  return out;
}
/** A press on a jar: our wish for it, or back. Nothing for one that is empty. */
export function wishOn(c: Client, fill: Fill): ClientMessage | null {
  const v = c.view;
  const booth = v ? wishedBooth(v) : null;
  if (!v || !booth || !mayWish(v) || v.shelf[booth].barred.includes(fill)) return null;
  return wishes(c)[c.me] === fill ? { t: 'unwish' } : { t: 'wish', fill };
}

// --- What a press of a guesser comes to

/**
 * Why nothing comes of it, so that it can be shown: we do not guess at all, not now, no dart left, the bell is still
 * closed, or we are on our way to the board.
 */
export type Why = 'watching' | 'turn' | 'quiver' | 'bell' | 'away';
export type Deed = { readonly send: ClientMessage } | { readonly why: Why } | null;

function atTheDesk(c: Client): Why | null {
  const v = c.view;
  if (!v || v.you.role !== 'guesser') return 'watching';
  if (!atDesk(c)) return 'turn';
  return walking(c) ? 'away' : null;
}
/** The closed cards that carry the most darts; none while there is no dart on any. */
export function mostAimed(c: Client): readonly number[] {
  const v = c.view;
  if (!v) return [];
  const counts = v.words.map((_, i) => (opened(v, i) ? 0 : dartsOn(c, i).length));
  const most = Math.max(0, ...counts);
  return most ? counts.flatMap((n, i) => (n === most ? [i] : [])) : [];
}
/**
 * The ring of the bell while there are not darts enough: up to the share that is there, a moment, and down again.
 * `f`: how full the ring would be by now, past 1 if it goes on.
 */
export const fallsBack = (f: number, share: number): number => Math.max(0, f <= share ? f : share - Math.max(0, f - share - 0.35) * 1.2);
/** A click: our dart there, or back. */
export function click(c: Client, on: Target): Deed {
  const v = c.view;
  const why = atTheDesk(c);
  if (why) return { why };
  if (typeof on === 'number' && opened(v!, on)) return null;
  if (dartsOn(c, on).includes(c.me)) return { send: { t: 'undart', on } };
  if (on === 'bell' && v!.used === 0) return { why: 'bell' };
  if (quiver(c) <= 0) return { why: 'quiver' };
  return { send: { t: 'dart', on } };
}
/** Held until the ring is full: open it, pass, or go and do it alone. */
export function hold(c: Client, on: Target): Deed {
  const v = c.view;
  const why = atTheDesk(c);
  if (why) return { why };
  if (v!.walk) return null;
  if (on === 'bell') {
    if (v!.used === 0) return { why: 'bell' };
    return enough(c, 'bell') ? { send: { t: 'pass' } } : null;
  }
  if (opened(v!, on)) return null;
  return { send: enough(c, on) ? { t: 'open', card: on } : { t: 'walk', card: on } };
}
/** Nobody to agree with: the only guesser of the team whose turn it is. */
export const lone = (c: Client): boolean => c.view?.need === 1;
/**
 * A press of the only guesser is the guess: their dart flies there and opens it, or rings the bell. In the room it is what a team
 * does, a dart and then the hand; whoever has used up their darts on marks takes one of those.
 */
export function guess(c: Client, on: Target): { readonly send: readonly ClientMessage[] } | { readonly why: Why } | null {
  const v = c.view;
  const why = atTheDesk(c);
  if (why) return { why };
  if (v!.walk || (typeof on === 'number' && opened(v!, on))) return null;
  if (on === 'bell' && v!.used === 0) return { why: 'bell' };
  const spare = v!.darts.find((d) => d.by === c.me && d.on !== on);
  const dart: readonly ClientMessage[] = dartsOn(c, on).includes(c.me) ? [] : [...(quiver(c) <= 0 && spare ? [{ t: 'undart', on: spare.on } as const] : []), { t: 'dart', on }];
  return { send: [...dart, on === 'bell' ? { t: 'pass' } : { t: 'open', card: on }] };
}
/** The other button: up from the desk at once, and once more to think better of it. */
export function alone(c: Client, on: Target | null): Deed {
  if (walking(c)) return { send: { t: 'recall' } };
  if (typeof on !== 'number') return null;
  const why = atTheDesk(c);
  if (why) return { why };
  if (c.view!.walk || opened(c.view!, on) || enough(c, on)) return null;
  return { send: { t: 'walk', card: on } };
}
/** At whoever of our team is on the way to the board. */
export function jab(c: Client): Deed {
  const why = atTheDesk(c);
  if (why) return why === 'away' ? null : { why };
  return c.view!.walk ? { send: { t: 'jab' } } : null;
}
export const duck = (c: Client): Deed => (walking(c) ? { send: { t: 'duck' } } : null);

// --- Between two games

export const crew = (room: RoomInfo, team: Team): readonly PersonInfo[] => room.people.filter((p) => p.here && p.seat === team);
export const owlsWaiting = (room: RoomInfo): readonly PersonInfo[] => room.people.filter((p) => p.here && p.seat === 'owl');
/** Everybody here who has no part in the game that is on, in the order they came: the names on the shelf. */
export const watchers = (room: RoomInfo, view: View): readonly PersonInfo[] =>
  room.people.filter((p) => p.here && (view.people[p.id]?.role ?? 'owl') === 'owl').sort((a, b) => a.id - b.id);
export const seatOf = (c: Client): Team | 'owl' | null => person(c, c.me)?.seat ?? null;

// --- What comes in

const mixesOf = (c: Client): number => c.room?.mix?.count ?? 0;
/** Whether the server has visibly done what was asked for. */
function seen(c: Client, { message: m, turn, mixes }: Sent): boolean {
  const v = c.view;
  const room = c.room;
  switch (m.t) {
    case 'dart':
      return !!v && (v.turn !== turn || v.darts.some((d) => d.by === c.me && d.on === m.on) || (typeof m.on === 'number' && opened(v, m.on)));
    case 'undart':
      return !!v && (v.turn !== turn || !v.darts.some((d) => d.by === c.me && d.on === m.on));
    case 'open':
      return !!v && opened(v, m.card);
    case 'wish':
    case 'unwish': {
      const booth = v ? wishedBooth(v) : null;
      return !!v && (!booth || v.shelf[booth].fill !== null || v.shelf[booth].votes[c.me] === (m.t === 'wish' ? m.fill : undefined));
    }
    case 'pass':
      return !!v && (v.turn !== turn || v.phase !== 'guess');
    case 'walk':
      return !!v && (v.walk?.by === c.me || opened(v, m.card));
    case 'recall':
      return v?.walk?.by !== c.me;
    case 'seat':
      return seatOf(c) === m.to;
    case 'mic':
      return room?.mics[m.team] === c.me || v?.you.role === 'narrator';
    case 'mix':
      return mixesOf(c) > mixes;
    case 'hand':
      return !!room && room.mics.blue !== c.me && room.mics.red !== c.me;
    case 'die': {
      const team = seatOf(c);
      return !!room && (team === 'blue' || team === 'red') && room.mics[team] !== null;
    }
    case 'sit':
      // Somebody who came late is an owl before they say so: the seat is what answers
      return m.to === 'owl' ? v?.you.role === 'owl' && seatOf(c) === 'owl' : v?.you.role === 'guesser' && v.you.team === m.to;
    case 'start':
      return room?.phase === 'game';
    case 'clue':
      return !!v && (v.turn !== turn || v.phase !== 'clue');
    case 'rival':
      return !!v && opened(v, m.card);
    case 'pose':
      return v?.pose === m.pose;
    case 'claim':
      return c.names?.claimed === m.n;
    case 'unclaim':
      return !!c.names && c.names.claimed === undefined;
    case 'pace':
      return room?.pace === m.pace;
    case 'clap':
      return room?.clap?.by === c.me;
    // Only our own name on it says yes: whenever it is not to be, the room says no, and that no is the pencil's
    case 'pencil':
      return v?.pad?.by === c.me;
    case 'tear':
      return !!v && !v.papers.some((p) => p.opening === m.opening && p.strokes);
    default:
      // Nothing that could be told apart from what others do
      return false;
  }
}

function changes(before: Client, after: Client): Happened[] {
  const [a, b] = [before.view, after.view];
  const out: Happened[] = [];
  if (!a || !b) return out;
  for (const clue of b.clues.slice(a.clues.length)) out.push({ t: 'clue', ...clue });
  const [had, has] = [darts(before), darts(after)];
  const newly = b.opens.slice(a.opens.length);
  const gone = new Set<Target>(newly.map((o) => o.card));
  const same = a.turn === b.turn && b.phase === 'guess';
  const key = (d: { by: Id; on: Target }): string => `${d.by}:${d.on}`;
  const [was, is] = [new Set(had.map(key)), new Set(has.map(key))];
  for (const d of has) if (!was.has(key(d))) out.push({ t: 'dart', ...d });
  // All that come back because the turn is over are no news
  if (same || (a.phase === 'guess' && a.turn === b.turn && b.over === null && b.phase !== 'rival' && b.phase !== 'clue')) for (const d of had) if (!is.has(key(d)) && !gone.has(d.on)) out.push({ t: 'undart', ...d });
  const walk = a.walk;
  const still = walk && b.walk && b.walk.since === walk.since && b.walk.by === walk.by;
  if (walk && b.walk && still) {
    for (const by of b.walk.hits.slice(walk.hits.length)) out.push({ t: 'hit', by });
    if (b.walk.lowUntil !== walk.lowUntil) out.push({ t: 'duck', by: walk.by });
  }
  // Once a booth has its filling nobody gets their dart back: the shelf is done with
  const booth = wishedBooth(b);
  if (booth && b.shelf[booth].fill === null) {
    const [wanted, wants] = [wishes(before), wishes(after)];
    for (const [id, fill] of Object.entries(wanted)) if (wants[Number(id)] !== fill) out.push({ t: 'unwish', by: Number(id), fill });
    for (const [id, fill] of Object.entries(wants)) if (wanted[Number(id)] !== fill) out.push({ t: 'wish', by: Number(id), fill });
  }
  for (const jab of b.jabs) if (!a.jabs.some((j) => j.by === jab.by && j.lands === jab.lands)) out.push({ t: 'jab', by: jab.by });
  for (const o of newly) {
    out.push({
      t: 'open', ...o, owner: b.cards[o.card] ?? 'none', pose: b.shown?.card === o.card ? b.shown.pose : 0,
      darts: had.filter((d) => d.on === o.card).map((d) => d.by),
    });
  }
  if (walk && !still && !newly.some((o) => o.card === walk.card && o.by === walk.by)) {
    out.push({ t: 'home', by: walk.by, card: walk.card, stopped: walk.hits.length + a.jabs.length >= WORD_GAME.jab.hits });
  }
  if (b.walk && !still) out.push({ t: 'walk', by: b.walk.by, card: b.walk.card });
  if (a.phase === 'guess' && !newly.length && !b.over && (b.turn !== a.turn || b.phase === 'rival')) out.push({ t: 'pass', team: a.turn });
  for (const [id, p] of Object.entries(b.people)) if (p.role === 'narrator' && p.team && a.people[Number(id)]?.role !== 'narrator') out.push({ t: 'mic', by: Number(id), team: p.team });
  if (b.over && !a.over) out.push({ t: 'over', ...b.over });
  return out;
}

/** After a change: what was asked for and has been seen is done with, and so is what is too old. */
function prune(c: Client, at: number): Client {
  const sent = c.sent.filter((s) => at - s.at < FORGET_MS && !seen(c, s));
  return sent.length === c.sent.length ? c : { ...c, sent };
}

export function receive(before: Client, m: ServerMessage, at: number): readonly [Client, readonly Happened[]] {
  if (m.t === 'welcome') return [{ ...before, me: m.id, sent: [] }, []];
  if (m.t === 'room') {
    const { t: _, ...room } = m;
    return [prune({ ...before, room }, at), []];
  }
  if (m.t === 'names') {
    const { t: _, ...names } = m;
    return [prune({ ...before, names }, at), []];
  }
  if (m.t === 'no') {
    const [refused, ...sent] = before.sent;
    if (!refused) return [before, []];
    const after = { ...before, sent };
    return [after, [{ t: 'refused', message: refused.message }, ...changes(before, after)]];
  }
  if (m.t === 'g') {
    if (!before.view) return [before, []];
    const after = prune({ ...before, view: { ...before.view, ...m.set } }, at);
    return [after, changes(before, after)];
  }
  if (m.t !== 'game') return [before, []];
  // The same words again: we were away for a moment, and hear what we have missed
  const same = !!before.view && before.view.words.join() === m.view.words.join() && before.view.opens.length <= m.view.opens.length;
  const after = prune({ ...before, view: m.view, sent: same ? before.sent : [] }, at);
  if (same) return [after, changes(before, after)];
  return [after, [{ t: 'game', fresh: m.view.clues.length === 0 && m.view.opens.length === 0 }]];
}

/** Something is asked of the server: noted, and our own dart is shown at once. */
export function asked(before: Client, message: ClientMessage, at: number): readonly [Client, readonly Happened[]] {
  // A hand on a card in a timed game, and a line on the pad, are never answered, not even with a no: nothing waits for them
  if (message.t === 'hold' || message.t === 'unhold' || message.t === 'stroke' || message.t === 'drawn') return [before, []];
  const after = { ...before, sent: [...before.sent, { message, at, turn: before.view?.turn ?? null, mixes: mixesOf(before) }] };
  return [after, changes(before, after)];
}

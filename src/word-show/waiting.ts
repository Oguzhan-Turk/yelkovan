import type { Point } from '../engine';
import { TINT, type Side } from '../ornek-salon/data';
import { INK } from '../ornek-salon/hall';
import { box, type Ctx } from '../ui/scene/paint';
import { softGlow } from '../ui/team-art/light';
import { SANS, write } from '../ui/team-art/text';
import { PACES, WORD_GAME, type Pace } from '../word-game/config';
import type { ClientMessage, PersonInfo, RoomInfo } from '../word-game/protocol';
import type { Id, Team } from '../word-game/rules';
import { CARD, H, W, booth, frame, headline, verdict } from '../yarisma/art';
import { PERCHED, drawOwlNow } from '../yarisma/owl-poses';
import { GLASS, SHELF_GLASS, STANDS, bracket, glassShelf, hourglass, slip } from '../yarisma/hourglass';
import { SHOW } from '../yarisma/config';
import { LINES } from '../yarisma/lines';
import { deskPose, easeOut, glove, goldButton, inside, place, type Rect } from '../yarisma/pieces';
import { rising } from '../yarisma/rise';
import { BOOTH, FLOOR, LEDGE_Y, STAGE, TOWER, lowered, placeOf, plateOf, tierOf, type Seat } from '../yarisma/seats';
import { ledge, stand, type Sitter } from '../yarisma/stand';
import { figure, sideOf, teamOf } from './cast';
import { MIX, FROM_THE_MIDDLE, armOf, cardOn, landsAt, leftAt, mixing, slotAt, turnAt, type Mixed, type Spot as CardSpot } from './mixing';
import { crew, owlsWaiting, person, seatOf, streakOf, type Client } from './model';
import { nameCards, standingUnder, type At, type NameCard } from './names';
import { streakAtBooth, streakAtDesk } from './streak-art';
import { AGAIN, WOOD, freeChair, microphone, mike, perchOf, perches, shelfPlate, rowsOf, type Play, type Stage } from './stage';
import { hintOf, leads, missing, playersOf, sameTeams, standing, uneven, type Hint, type Missing } from './teams';
import { BARS_LAST, LEVER, arrowBack, ballAt, bars, cardAround, clapper, die, lever, namePlate, spotlight } from './waiting-art';

/**
 * Between two games, on the same stage: before the first one, and after each with its board still open. The towers grow
 * as people sit down. A click on a tower's free place sits us there, on the shelf makes us an owl; the lever mixes
 * everybody (mixing.ts). A microphone hangs at the top of each tower: a click takes it, whoever holds it gives it away by
 * dragging it or by clicking a colleague, and the die beside it lets chance decide. Whatever is still missing for a game
 * is shown when somebody wants to start, one thing after the other.
 */
export interface Waiting {
  move(at: Point | null): void;
  down(at: Point, button: number): void;
  up(at: Point): void;
  tick(dt: number): void;
  draw(ctx: Ctx): void;
  /** The one button that starts, for the end of a game too. */
  button(ctx: Ctx, over: boolean): void;
  /** We are back from a game: its towers let go of everybody. */
  enter(): void;
  /** Somebody wants to start. */
  begin(): void;
  readonly points: boolean;
  /** The board of the game that has just ended is still up, with "again" over it. */
  readonly after: boolean;
  refused(message: ClientMessage): void;
  /** Where somebody of a team sits at a desk, for what lies in front of them. */
  seatAt(id: Id, team: Team): { seat: Seat; side: Side } | null;
}
export interface Lobby {
  client(): Client;
  send(message: ClientMessage): void;
  readonly stage: Stage;
  readonly play: Play;
  /** The invitation into the clipboard. */
  copy(): Promise<boolean>;
  /** Whoever asks for less motion: what would loop stands still. */
  readonly calm?: boolean;
}

const SIDES: readonly Side[] = ['up', 'down'];
const TEAMS: readonly Team[] = ['blue', 'red'];
/** Guessers and the one who tells. */
const MOST = WORD_GAME.team.most + 1;
/** The three paces of a timed game by their names, and the sand before anybody's turn. */
const PACE_NAMES: Readonly<Record<Pace, string>> = { fast: 'Hızlı', normal: 'Normal', slow: 'Rahat' };
const SAND = '#ffcf6b';
/** Seconds a glass takes to drop into its bracket. */
const DROPS = 0.25;
const START: Rect = { x: W / 2 - 110, y: 736, w: 220, h: 37 };
const INVITE: Rect = { x: W / 2 + 132, y: 738, w: 184, h: 34 };
/** While names lie in the strip under the shelf, the invitation goes to the end of it. */
const INVITE_ASIDE: Rect = { ...INVITE, x: 926 };
/** So long the free chairs hop after a press on our own card. */
const BECKON = 1.4;
/** Half the width of the free place between the owls. */
const PERCH = 44;
/** Whoever has just gone to the owls sees the free chairs hop this often in seconds, so many times. */
const CALLED = { every: 4, times: 6 } as const;
/** Seconds an owl that was pressed looks at whoever did it, and its hop at the beginning. */
const POKED = { looks: 1.2, hop: 0.35 } as const;
/** Seconds: how long each missing thing is shown; the news that somebody has changed sides, and how rarely it comes. */
const ASK = 0.95;
const NEWS = { lasts: 1.6, every: 3 } as const;
/** Seconds the sign says that somebody has come by a new window. */
const CAME = 3;
/** So far down the ball has to be dragged. */
const PULLED = 0.55;

type Spot = 'mix' | 'start' | 'invite' | 'perch' | 'me' | `owl:${number}` | 'back' | 'card' | `name:${number}` | `tower:${Team}` | `mic:${Team}` | `die:${Team}` | `person:${number}` | `glass:${Pace}` | 'standing';
type Rows = readonly (readonly Id[])[];

export function createWaiting(lobby: Lobby): Waiting {
  let time = 0;
  let pointer: Point | null = null;
  let over: Spot | null = null;
  /** The microphone on its way in our hand. */
  let drag: { from: Point; moved: boolean; hanging: Team | null } | null = null;
  /** Our own card, or ourselves off our seat, in our hand; and since when the free chairs have been calling. */
  let tug: { from: Point; moved: boolean } | null = null;
  let beckoned = -10;
  /** Since when we sit with the owls, and which of them were pressed when. */
  let watching: number | null = null;
  const poked = new Map<number, number>();
  /** The ball of the lever in our hand. */
  let pull: { from: Point; down: number; moved: boolean } | null = null;
  let copied = -10;
  /** Since when nothing has changed about who is here and where, and when what is missing is shown the next time. */
  let still = { key: '', since: 0, next: 0 };
  const keyOf = (r: RoomInfo): string => JSON.stringify([r.people.map((p) => [p.id, p.seat, p.here]), r.mics, r.host, r.open]);
  /** The clock of whatever goes round and round: it does not run for whoever asks for less motion. */
  const round = (): number => (lobby.calm ? 0 : time);
  /** The glass that stands by the board, and since when. */
  let stood: { pace: Pace | null; at: number } | null = null;
  /** Who sat where at the last look, and since when each has sat there. */
  const since = new Map<Id, { team: Team; at: number }>();
  /** How high each tower was, and how far below its place it still is. */
  const height: Partial<Record<Side, number>> = {};
  const drop: Record<Side, number> = { up: 0, down: 0 };
  const shakes: Record<string, number> = {};
  /** Since when the towers are open after a game; the show of the lever; what is asked for; who has changed sides. */
  let opened = 99;
  let show: { t: number; cards: readonly Mixed[]; before: Record<Team, Rows>; holders: Record<Team, Id | null>; drum: number } | null = null;
  let pulls: number | null = null;
  let asking: { list: readonly Missing[]; at: number } | null = null;
  let moved: { id: Id; from: Team; to: Team; at: number } | null = null;
  let news: { id: Id; to: Team; at: number } | null = null;
  let clap = -10;
  /** Words of a board that the lever has cleared away. */
  let cleared = '';
  const seatsBefore = new Map<Id, PersonInfo['seat']>();
  let before: { rows: Record<Team, Rows>; holders: Record<Team, Id | null>; at: Map<Id, CardSpot> } | null = null;
  const beam = { x: W / 2, y: 60, strength: 0, wander: 0 };
  /** The pale name we hold, and the one a hand shows how to hold, since a press was too short. */
  let holds: { n: number; t: number } | null = null;
  let shown: { n: number; at: number } | null = null;
  /** How many have said who they are, and the last of them while the sign says so. */
  let comers: number | null = null;
  let came: { name: string; at: number } | null = null;

  const room = (): RoomInfo | null => lobby.client().room;
  const me = (): Id => lobby.client().me;
  const board = (): boolean => { const v = lobby.client().view; return !!v?.over && v.words.join() !== cleared; };
  /** Once there has been a game the button stays where it was at its end. */
  const ended = (): boolean => { const r = room(); return !!r && (r.phase === 'end' || r.played.length > 0); };
  const startAt = (): Rect => (ended() ? AGAIN : START);

  /** 0..1..0 while this is what is asked for. */
  function asked(what: (m: Missing) => boolean): number {
    if (!asking) return 0;
    const s = (time - asking.at) / ASK;
    const m = asking.list[Math.floor(s)];
    return m && what(m) ? (lobby.calm ? 0.6 : Math.abs(Math.sin((s % 1) * Math.PI * 2)) * (1 - 0.4 * (s % 1))) : 0;
  }
  const seatAsked = (team: Team): number => asked((m) => m.t === 'seat' && m.team === team);
  const micAsked = (team: Team): number => asked((m) => m.t === 'mic' && m.team === team);

  /** Who sits at the desks of a team, and whether a free chair is shown among them. */
  function deskOf(team: Team): { ids: readonly Id[]; free: boolean; holder: PersonInfo | null } {
    const r = room()!;
    const holder = r.mics[team] === null ? null : person(lobby.client(), r.mics[team]!);
    const all = crew(r, team);
    const ids = all.filter((p) => p.id !== holder?.id).map((p) => p.id).sort((a, b) => a - b);
    // Our own tower shows one only when it needs somebody
    const wanted = seatOf(lobby.client()) !== team || uneven(r) === team || missing(r).some((m) => m.t === 'seat' && m.team === team);
    return { ids, free: wanted && all.length < MOST && ids.length < MOST, holder };
  }
  /** Rows of a tower; 0 stands for the free chair. */
  function rowsFor(team: Team): Rows {
    if (show && show.t < MIX.quiet) return show.before[team];
    const { ids, free } = deskOf(team);
    const rows = rowsOf(free ? [...ids, 0] : ids, me());
    return rows.length ? rows : [[0]];
  }
  const boothY = (side: Side): number => BOOTH.y + lowered(rowsFor(teamOf(side)).length) + drop[side];
  const holding = (): Team | null => {
    const r = room();
    const team = seatOf(lobby.client());
    return r && (team === 'blue' || team === 'red') && r.mics[team] === me() ? team : null;
  };
  const dieAt = (side: Side): Point => ({ x: TOWER.x[side] + 52, y: boothY(side) + 62 });
  const micAt = (side: Side): Point => ({ x: TOWER.x[side], y: boothY(side) + 64 });

  function seats(team: Team): readonly { id: Id; seat: Seat }[] {
    const rows = rowsFor(team);
    return rows.flat().flatMap((id) => {
      const seat = id ? placeOf(TOWER.x[sideOf(team)], rows, id) : null;
      return seat ? [{ id, seat: { ...seat, y: seat.y + drop[sideOf(team)] } }] : [];
    });
  }
  const headOf = (seat: Seat): CardSpot => ({ x: seat.x, y: seat.y - 34 * seat.k, k: 0.42 });

  // --- Names on the board

  /** The card of whoever has come and sits nowhere yet: in the middle of an empty board, or in the strip under an open one. */
  function cardFor(i: number, n: number): At {
    // In the strip they stand in the middle, with the pale names on both sides if we see any
    return board() ? standingUnder(i, n, pale().length) : slotAt(FROM_THE_MIDDLE[i]!);
  }
  const waitingCards = (r: RoomInfo): readonly { p: PersonInfo; at: At }[] => {
    const all = standing(r).slice(0, 25);
    return all.map((p, i) => ({ p, at: cardFor(i, all.length) }));
  };

  function mix(): void {
    const r = room()!;
    const old = before;
    const rows = { blue: old?.rows.blue ?? [[0]], red: old?.rows.red ?? [[0]] };
    show = null;
    cleared = lobby.client().view?.words.join() ?? '';
    drag = tug = pull = asking = moved = news = null;
    const landing = new Map(TEAMS.flatMap((t) => { const now = rowsFor(t); return now.flat().flatMap((id) => { const s = id ? placeOf(TOWER.x[sideOf(t)], now, id) : null; return s ? [[id, headOf(s)] as const] : []; }); }));
    const stood = (p: PersonInfo): boolean => !old?.at.has(p.id);
    const people = [...playersOf(r)].sort((a, b) => Number(stood(b)) - Number(stood(a)) || a.id - b.id);
    const cards = mixing(people.map((p) => ({ id: p.id, team: p.seat === 'blue' || p.seat === 'red' ? p.seat : null, from: old?.at.get(p.id) ?? null, to: landing.get(p.id) ?? null })), r.mix!.count);
    show = { t: 0, cards, before: rows, holders: old?.holders ?? { blue: null, red: null }, drum: 0 };
    lobby.play('doors', 'colour');
  }
  /** Everybody sits. */
  function settle(): void {
    if (!show) return;
    for (const c of show.cards) if (c.team && show.t < landsAt(c)) since.set(c.id, { team: c.team, at: time });
    show = null;
    before = null;
    lobby.play('fitted', 'colour');
  }

  /** Who we may be, while we stand on the board. */
  function pale(): readonly NameCard[] {
    const r = room();
    if (!r || show) return [];
    return nameCards(lobby.client().names, { seated: seatOf(lobby.client()) !== null, board: board(), standing: standing(r).length });
  }
  /** The arrow back, on our own card: we have said who we are and can still take it back. */
  function backAt(): Point | null {
    const r = room();
    if (!r || show || lobby.client().names?.claimed === undefined) return null;
    const own = ownCard(r);
    return own ? { x: own.x - sizeOf(own).w / 2, y: own.y - sizeOf(own).h / 2 } : null;
  }
  const ownCard = (r: RoomInfo): At | null => waitingCards(r).find((c) => c.p.id === me())?.at ?? null;
  const sizeOf = (at: At): { readonly w: number; readonly h: number } => at.plate ?? { w: CARD.w * at.k, h: CARD.h * at.k };
  const onCard = (at: Point, card: At): boolean => Math.abs(at.x - card.x) < sizeOf(card).w / 2 && Math.abs(at.y - card.y) < sizeOf(card).h / 2;
  const inviteAt = (): Rect => { const r = room(); return r && board() && standing(r).length ? INVITE_ASIDE : INVITE; };
  /** The team whose tower this spot belongs to: where a card or the microphone is let go. */
  function teamAt(spot: Spot | null): Team | null {
    if (!spot) return null;
    if (spot.startsWith('person:')) { const seat = person(lobby.client(), Number(spot.slice(7)))?.seat; return seat === 'blue' || seat === 'red' ? seat : null; }
    return spot.startsWith('tower:') || spot.startsWith('mic:') || spot.startsWith('die:') ? (spot.slice(spot.indexOf(':') + 1) as Team) : null;
  }

  // --- What a press does

  function under(at: Point): Spot | null {
    const r = room();
    if (!r) return null;
    const back = backAt();
    if (back && Math.hypot(at.x - back.x, at.y - back.y) < 17) return 'back';
    const mayBe = pale().find((card) => onCard(at, card.at));
    if (mayBe) return `name:${mayBe.n}`;
    if (r.pace && Math.abs(at.x - STANDS.x) < GLASS[r.pace].w / 2 + 14 && at.y > STANDS.y - GLASS[r.pace].h - 4 && at.y < STANDS.y + 18) return 'standing';
    if (leads(r, me()) && !show && at.y > SHELF_GLASS.y - GLASS.slow.h * SHELF_GLASS.k - 2 && at.y < SHELF_GLASS.y + 20) {
      const glass = PACES.find((p) => p !== r.pace && Math.abs(at.x - SHELF_GLASS.x[p]) < (GLASS[p].w * SHELF_GLASS.k) / 2 + 4);
      if (glass) return `glass:${glass}`;
    }
    const own = show ? null : ownCard(r);
    if (own && onCard(at, own)) return 'card';
    if (inside(startAt(), at)) return 'start';
    if (inside(inviteAt(), at)) return 'invite';
    const ball = ballAt(0);
    if ((Math.abs(at.x - LEVER.x) < 42 && at.y > LEVER.y - 12 && at.y < LEVER.y + 34) || Math.hypot(at.x - ball.x, at.y - ball.y) < 24 || (Math.abs(at.x - ball.x) < 13 && at.y > ball.y && at.y < LEVER.y)) return 'mix';
    const mine = seatOf(lobby.client());
    for (const side of SIDES) {
      const team = teamOf(side);
      const x = TOWER.x[side];
      const y = boothY(side);
      if (r.mics[team] === null) {
        const d = dieAt(side);
        if (mine === team && Math.abs(at.x - d.x) < 20 && Math.abs(at.y - d.y) < 20) return `die:${team}`;
        const mic = micAt(side);
        if (Math.abs(at.x - mic.x) < 30 && at.y > y && at.y < mic.y + 30) return `mic:${team}`;
      } else if (Math.abs(at.x - x) < BOOTH.w / 2 && at.y > y && at.y < y + BOOTH.h + 24) return `mic:${team}`;
      for (const { id, seat } of seats(team)) if (Math.abs(at.x - seat.x) < 27 && at.y > seat.y - 78 * seat.k && at.y < seat.desk + 40) return `person:${id}`;
      if (Math.abs(at.x - x) < 104 && at.y > y + BOOTH.h + 24 && at.y < FLOOR) return `tower:${team}`;
    }
    if (onShelf(at)) {
      // The one free place between them is where one goes to watch; the owls themselves are there to be poked
      if (mine !== 'owl' && Math.abs(at.x - W / 2) < PERCH) return 'perch';
      const own = mine === 'owl' ? perchOf(perched(r).findIndex((p) => p.id === me())) : null;
      if (own !== null && Math.abs(at.x - own) < 29 && at.y > STAGE.shelf.y + 5) return 'me';
      const owl = STAGE.owls.at.findIndex((d) => Math.abs(at.x - W / 2 - d) < 27);
      if (owl >= 0 && at.y < STAGE.shelf.y + 5) return `owl:${owl}`;
    }
    return null;
  }

  /** Whether a press there does anything. */
  function does(spot: Spot | null): boolean {
    const r = room();
    if (!r || !spot) return false;
    const c = lobby.client();
    const mine = seatOf(c);
    if (spot === 'mix') return leads(r, c.me) && playersOf(r).length >= 2;
    if (spot === 'start') return r.ready && leads(r, c.me);
    if (spot === 'standing' || spot.startsWith('glass:')) return leads(r, c.me);
    if (spot === 'invite' || spot === 'back' || spot === 'card' || spot.startsWith('name:')) return true;
    if (spot.startsWith('tower:')) return mine !== spot.slice(6) && crew(r, spot.slice(6) as Team).length < MOST;
    if (spot.startsWith('die:')) return true;
    if (spot.startsWith('mic:')) {
      const team = spot.slice(4) as Team;
      return mine === team ? r.mics[team] === null || r.mics[team] === c.me : r.mics[team] === null && crew(r, team).length < MOST;
    }
    return true;
  }

  /** A start, or what stands in its way. */
  function begin(): void {
    const r = room();
    if (!r) return;
    if (does('start')) { lobby.play('press', 'colour'); lobby.send({ t: 'start' }); return; }
    refuse('start');
    ask();
    // Whoever has pressed need not wait to read why
    still.since = time - SHOW.untold;
  }
  /** What the start says by itself, once nothing has changed for a while. */
  const told = (): Hint | null => (room() && !show && time - still.since >= SHOW.untold ? hintOf(room()!, me()) : null);
  function ask(): void {
    const list = missing(room()!);
    if (list.length) asking = { list, at: time };
    // Nothing is missing but the one who starts
    else clap = time;
  }
  function pullIt(): void {
    if (does('mix')) { lobby.send({ t: 'mix' }); return; }
    refuse('mix');
    if (!leads(room()!, me())) clap = time;
  }

  function press(spot: Spot): void {
    const r = room()!;
    const c = lobby.client();
    const mine = seatOf(c);
    if (spot === 'mix') { pullIt(); return; }
    if (spot === 'start') { begin(); return; }
    // A glass is put by the board, and the one that stands there is taken away again
    if (spot === 'standing' || spot.startsWith('glass:')) {
      if (!does(spot)) return;
      lobby.play('press', 'colour');
      lobby.send({ t: 'pace', pace: spot === 'standing' ? null : (spot.slice(6) as Pace) });
      return;
    }
    if (spot === 'back') { lobby.play('taken', 'colour'); lobby.send({ t: 'unclaim' }); return; }
    // Our own card: the chairs it may go to hop
    if (spot === 'card') { lobby.play('press', 'colour'); beckoned = time; return; }
    // A name is held, not pressed: it comes up and the ring begins
    if (spot.startsWith('name:')) { holds = { n: Number(spot.slice(5)), t: 0 }; shown = null; lobby.play('press', 'colour'); return; }
    if (spot === 'invite') { lobby.play('press', 'colour'); void lobby.copy().then((ok) => { if (ok) copied = time; }); return; }
    if (spot === 'perch') { lobby.play('owl', 'colour'); lobby.send({ t: 'seat', to: 'owl' }); return; }
    // Our name under an owl, as our card on the board: the chairs it may go to hop
    if (spot === 'me') { lobby.play('press', 'colour'); beckoned = time; return; }
    if (spot.startsWith('owl:')) { poked.set(Number(spot.slice(4)), time); lobby.play('owl', 'colour'); return; }
    if (spot.startsWith('die:')) { lobby.play('lamp', 'colour'); lobby.send({ t: 'die' }); return; }
    if (spot.startsWith('mic:')) {
      const team = spot.slice(4) as Team;
      if (!does(spot) || r.mics[team] !== null) { refuse(spot); return; }
      // From the other tower, or from none: they sit down there and take it, in one go
      if (mine !== team) lobby.send({ t: 'seat', to: team });
      lobby.play('radio', 'colour');
      lobby.send({ t: 'mic', team });
      return;
    }
    if (spot.startsWith('tower:')) {
      const team = spot.slice(6) as Team;
      if (mine === team) return;
      if (crew(r, team).length >= MOST) { refuse(spot); return; }
      lobby.play('fitted', 'colour');
      lobby.send({ t: 'seat', to: team });
      return;
    }
    const id = Number(spot.slice(7));
    const team = holding();
    if (team && person(c, id)?.seat === team && id !== c.me) { lobby.play('passed', 'colour'); lobby.send({ t: 'hand', to: id }); return; }
    const sits = since.get(id);
    if (sits) sits.at = time;
    lobby.play('press', 'colour');
  }
  function refuse(spot: string): void {
    shakes[spot] = 1;
    lobby.play('bump', 'colour');
  }
  const shaking = (spot: string): number => (shakes[spot] ? Math.sin(time * 46) * 4 * shakes[spot]! : 0);

  /** The hanging microphone, let go: on itself it is ours, on a colleague of that tower it is theirs. */
  function dropMic(team: Team, carried: boolean, spot: Spot | null): void {
    const mic = `mic:${team}` as const;
    const id = spot?.startsWith('person:') ? Number(spot.slice(7)) : null;
    if (!carried || spot === mic || id === me()) { if (does(mic)) press(mic); return; }
    if (id === null) return;
    // It passes through our hand, so we have to sit in that tower ourselves
    if (seatOf(lobby.client()) !== team || person(lobby.client(), id)?.seat !== team) { refuse(mic); return; }
    lobby.play('passed', 'colour');
    lobby.send({ t: 'mic', team });
    lobby.send({ t: 'hand', to: id });
  }

  // --- Time

  function tick(dt: number): void {
    time += dt;
    opened += dt;
    if (board()) lobby.stage.linger(dt, lobby.client());
    for (const k of Object.keys(shakes)) if ((shakes[k]! -= dt * 2.6) <= 0) delete shakes[k];
    if (asking && time - asking.at > ASK * asking.list.length) asking = null;
    const r = room();
    if (!r) return;
    if (comers !== null && r.came && r.came.count > comers) { came = { name: r.came.name, at: time }; lobby.play('lamp', 'colour', r.came.id !== me()); }
    comers = r.came?.count ?? 0;
    const key = keyOf(r);
    if (key !== still.key) {
      // What was being shown of the room before is no longer so
      if (still.key) asking = null;
      still = { key, since: time, next: 0 };
    }
    if (seatOf(lobby.client()) !== 'owl') watching = null;
    else watching ??= time;
    const hint = told();
    if (hint?.asks.length && !asking && !drag && !tug && time >= still.next) {
      asking = { list: hint.asks, at: time };
      still.next = time + ASK * hint.asks.length + SHOW.retold;
    }
    if (holds) {
      holds.t += dt;
      // It has to stay under the pointer
      if (over !== `name:${holds.n}`) holds = null;
      else if (holds.t >= SHOW.hold) { lobby.play('fitted', 'colour'); lobby.send({ t: 'claim', n: holds.n }); holds = null; }
    }
    const count = r.mix?.count ?? 0;
    // Whoever comes after the lever was pulled finds the board empty like everybody else
    if (r.phase === 'waiting') cleared = lobby.client().view?.words.join() ?? '';
    if (pulls !== null && count > pulls) mix();
    else if (!show) changes(r);
    pulls = count;
    seatsBefore.clear();
    for (const p of r.people) if (p.here) seatsBefore.set(p.id, p.seat);
    if (show) tumble(dt);
    for (const p of r.people) {
      if (!p.here || (p.seat !== 'blue' && p.seat !== 'red')) { since.delete(p.id); continue; }
      const was = since.get(p.id);
      if (!was) since.set(p.id, { team: p.seat, at: since.size || time > 0.5 ? time : -10 });
      else if (was.team !== p.seat) since.set(p.id, { team: p.seat, at: time });
    }
    for (const side of SIDES) {
      const now = lowered(rowsFor(teamOf(side)).length);
      const was = height[side];
      // Taller: it starts that much lower and comes up out of the floor; shorter, the other way round
      if (was !== undefined && was !== now) drop[side] += was - now;
      height[side] = now;
      drop[side] = Math.abs(drop[side]) < 0.6 ? 0 : drop[side] * Math.exp(-dt * 9);
    }
    if (!show) remember(r);
    light(dt, r);
  }
  /** Who has gone over to the other tower since the last look. */
  function changes(r: RoomInfo): void {
    for (const p of r.people) {
      const was = seatsBefore.get(p.id);
      if (!p.here || (was !== 'blue' && was !== 'red') || (p.seat !== 'blue' && p.seat !== 'red') || was === p.seat) continue;
      moved = { id: p.id, from: was, to: p.seat, at: time };
      if (p.id !== me()) lobby.play('fitted', 'colour', true);
      if (!news || time - news.at > NEWS.every) news = { id: p.id, to: p.seat, at: time };
    }
  }
  /** Where everybody is, for the moment the lever takes them away. */
  function remember(r: RoomInfo): void {
    const at = new Map<Id, CardSpot>();
    for (const team of TEAMS) {
      for (const { id, seat } of seats(team)) at.set(id, headOf(seat));
      if (r.mics[team] !== null) at.set(r.mics[team], { x: TOWER.x[sideOf(team)], y: boothY(sideOf(team)) + 74, k: 0.42 });
    }
    before = { rows: { blue: rowsFor('blue'), red: rowsFor('red') }, holders: { ...r.mics }, at };
  }
  function tumble(dt: number): void {
    const s = show!;
    const was = s.t;
    s.t += dt;
    const passed = (at: number): boolean => was < at && s.t >= at;
    // The drum: small knocks, closer and closer, until nothing is heard
    if (s.t > MIX.arm.down && s.t < MIX.quiet && s.t >= s.drum) { lobby.play('tick', 'colour', true); s.drum = s.t + 0.09 - 0.035 * (s.t / MIX.quiet); }
    if (passed(MIX.arm.down)) lobby.play('fitted', 'colour');
    for (const c of s.cards) {
      if (c.team && passed(turnAt(c))) lobby.play('lamp', 'colour', c.id !== me());
      if (c.team && passed(landsAt(c))) since.set(c.id, { team: c.team, at: time });
    }
    if (s.t >= MIX.end) settle();
  }
  /** The spotlight looks for the free place of the shorter tower, and stays there. */
  function light(dt: number, r: RoomInfo): void {
    const team = show ? null : uneven(r);
    const free = team && placeOf(TOWER.x[sideOf(team)], rowsFor(team), 0);
    beam.strength += ((free ? 1 : 0) - beam.strength) * (1 - Math.exp(-dt * 3));
    if (!free) { if (beam.strength < 0.02) { beam.strength = 0; beam.wander = 1; [beam.x, beam.y] = [W / 2, 330]; } return; }
    beam.wander *= Math.exp(-dt * 1.1);
    const near = 1 - Math.exp(-dt * 2.2);
    beam.x += (free.x + Math.sin(round() * 1.9) * 190 * beam.wander - beam.x) * near;
    beam.y += (free.desk - 6 + drop[sideOf(team)] + Math.sin(round() * 2.7) * 110 * beam.wander - beam.y) * near;
  }

  // --- What it looks like

  function poseOf(id: Id, side: Side, team: Team): NonNullable<Sitter['pose']> {
    const age = moved ? time - moved.at : 9;
    const now = age < NEWS.lasts ? moved : null;
    const fresh = time - (since.get(id)?.at ?? -10) < SHOW.answer.wave;
    return deskPose(side, {
      k: id * 7, time: round(), real: round(), wave: fresh,
      // Those left behind look after them, the others are glad of them
      glad: !!now && now.to === team && now.id !== id, hush: !!now && now.from === team,
    });
  }
  function tower(ctx: Ctx, side: Side): void {
    const r = room()!;
    const team = teamOf(side);
    const c = lobby.client();
    const rows = rowsFor(team);
    const x = TOWER.x[side];
    // In the show: at their desk until the card leaves, and again when it is back
    const away = new Set(show ? show.cards.filter((k) => (show!.t < MIX.quiet ? show!.t >= leftAt(k) : show!.t < landsAt(k))).map((k) => k.id) : []);
    const sitters: Sitter[][] = rows.map((row) => row.map((id) => (!id || away.has(id) || !person(c, id)?.here
      ? { name: figure(null, 0, team), empty: true }
      : { name: figure(person(c, id), id, team), own: id === c.me, pose: poseOf(id, side, team) })));
    const v = board() ? c.view! : null;
    const all = v && v.first !== team ? WORD_GAME.board.second : WORD_GAME.board.first;
    stand(ctx, side, x, sitters, v ? all - v.left[team] : 0, all);
    ledge(ctx, side, x, LEDGE_Y + lowered(rows.length));
    // The papers of the last game stay with whoever still sits here
    if (!show && c.view?.over) lobby.stage.dressing(ctx, team);
    chair(ctx, team);
    // Who keeps winning and who keeps losing, for the other tower to see
    if (!show) for (const { id, seat } of seats(team)) streakAtDesk(ctx, streakOf(c, id), seat, round());
    if (opened < BARS_LAST) bars(ctx, side, rows.length, opened);
    const y = BOOTH.y + lowered(rows.length);
    const lift = easeOut(opened / 0.4);
    const held = show ? (show.t < MIX.quiet ? show.holders[team] : null) : r.mics[team];
    if (held !== null && !away.has(held)) {
      booth(ctx, figure(person(c, held), held, team), x, y, BOOTH.w, BOOTH.h, 'calm', { lift, time: round() });
      if (!(drag && holding() === team)) mike(ctx, x + (side === 'up' ? 44 : -44), y + BOOTH.h - 30, 0.9);
      if (!show) streakAtBooth(ctx, streakOf(c, held), side, x, y, round());
      return;
    }
    booth(ctx, null, x, y, BOOTH.w, BOOTH.h, 'calm', { lift, time: round(), of: { side, name: '' } });
    if (lift < 0.9) return;
    const hop = micAsked(team);
    const carried = drag?.hanging === team && drag.moved;
    ctx.save();
    ctx.translate(shaking(`mic:${team}`), 0);
    // Ours to take as soon as somebody could guess
    const calls = !show && ((seatOf(c) === team && crew(r, team).length > 1 && !moved) || hop > 0);
    if (!carried) microphone(ctx, x, y, hop ? round() * 2.4 : round(), over === `mic:${team}` && does(`mic:${team}`), calls);
    ctx.restore();
    if (!show && (seatOf(c) === team || hop)) die(ctx, x + 52, y + 62, over === `die:${team}`, hop);
    // Who has not told yet is only shown to whoever is about to decide who does
    if (!show && (carried || over === `mic:${team}` || over === `die:${team}`)) untold(ctx, team);
  }
  /** Whoever has gone to the owls is shown the way back for a while. */
  const recalled = (): boolean => watching !== null && time - watching < CALLED.every * CALLED.times && (time - watching) % CALLED.every < BECKON;
  /** The free chair of a tower asks to be taken: by those of the other one, or by anybody while it is what is missing. */
  function chair(ctx: Ctx, team: Team): void {
    const free = show ? null : placeOf(TOWER.x[sideOf(team)], rowsFor(team), 0);
    if (!free || !deskOf(team).free) return;
    const calls = seatOf(lobby.client()) !== team && (tug?.moved || time - beckoned < BECKON || recalled()) ? (lobby.calm ? 0.6 : Math.abs(Math.sin(time * 5))) : 0;
    const hop = Math.max(seatAsked(team), calls);
    const named = told()?.chair === team;
    if (hop || named || seatOf(lobby.client()) !== team) freeChair(ctx, free, round(), named || (teamAt(over) === team && (!!tug?.moved || over === `tower:${team}`)), hop);
  }
  /** By the hanging microphone and the die: a faint light over those who have not told this evening, once somebody has. */
  function untold(ctx: Ctx, team: Team): void {
    const r = room()!;
    if (!r.people.some((p) => p.here && p.told)) return;
    for (const { id, seat } of seats(team)) if (person(lobby.client(), id)?.told === false) softGlow(ctx, seat.x, seat.y - drop[sideOf(team)] - 82 * seat.k, 30, [255, 214, 130], 0.8 + 0.1 * Math.sin(round() * 1.7 + id));
  }

  function shelf(ctx: Ctx): void {
    const r = room()!;
    const xs = STAGE.owls.at.map((d) => W / 2 + d);
    const people = perched(r);
    const since = (i: number): number => time - (poked.get(i) ?? -10);
    const hop = (i: number): number => (since(i) < POKED.hop && !lobby.calm ? Math.sin((since(i) / POKED.hop) * Math.PI) : 0);
    const looks = pointer && !show ? Math.max(-0.85, Math.min(0.85, (pointer.x - W / 2) / 260)) : 0;
    xs.forEach((x, i) => drawOwlNow(ctx, i, x, STAGE.owls.y, STAGE.owls.k, since(i) < POKED.looks ? { ...PERCHED, look: 'you' } : PERCHED, { turn: looks, wide: !!show, hop: hop(i) * 16 }));
    perches(ctx, people, me());
    if (show || seatOf(lobby.client()) === 'owl') return;
    ctx.save();
    ctx.translate(shaking('perch'), 0);
    const on = over === 'perch' || (!!tug?.moved && !!pointer && onShelf(pointer));
    freeChair(ctx, { x: W / 2, y: STAGE.owls.y, k: 0.72, desk: STAGE.shelf.y }, round(), on, tug?.moved && !lobby.calm ? Math.abs(Math.sin(time * 5)) * 0.5 : 0);
    shelfPlate(ctx, W / 2, 'İzle', on);
    ctx.restore();
  }
  const onShelf = (at: Point): boolean => Math.abs(at.x - W / 2) < STAGE.shelf.half && at.y > STAGE.owls.y - 58 && at.y < STAGE.shelf.y + 27;
  const perched = (r: RoomInfo): readonly PersonInfo[] => [...owlsWaiting(r)].sort((a, b) => a.id - b.id);

  /** Beside the name of whoever starts. */
  function hostAt(): Point | null {
    const r = room()!;
    if (r.host === null) return null;
    const p = person(lobby.client(), r.host);
    if (!p) return null;
    if (p.seat === 'owl') return { x: perchOf(perched(r).findIndex((q) => q.id === p.id)) + 30, y: STAGE.shelf.y + 5 };
    if (p.seat === null) {
      const card = waitingCards(r).find((c) => c.p.id === p.id)?.at;
      return card ? { x: card.x + sizeOf(card).w / 2 - 5, y: card.y - sizeOf(card).h / 2 } : null;
    }
    const side = sideOf(p.seat);
    if (r.mics[p.seat] === p.id) return { x: TOWER.x[side] + (side === 'up' ? -66 : 66), y: boothY(side) + BOOTH.h - 14 };
    const rows = rowsFor(p.seat);
    const row = rows.findIndex((q) => q.includes(p.id));
    const seat = placeOf(TOWER.x[side], rows, p.id);
    if (!seat) return null;
    const plate = plateOf(tierOf(rows.length, row), seat, rows[row]!.length);
    return { x: plate.x + plate.w + 1, y: plate.y - 5 + drop[side] };
  }

  function sign(ctx: Ctx): void {
    if (show) { headline(ctx, null, 'KADROLAR KARIŞIYOR', easeOut(show.t / 0.3)); return; }
    if (came && time - came.at < CAME) { headline(ctx, null, `${came.name} yeni bir pencereden geldi.`, easeOut((time - came.at) / 0.3)); return; }
    const age = news ? time - news.at : 9;
    if (news && age < NEWS.lasts) { const p = person(lobby.client(), news.id); if (p) verdict(ctx, sideOf(news.to), figure(p, p.id, news.to), 'taraf değiştirdi.', easeOut(age / 0.25)); return; }
    if (!board()) headline(ctx, null, 'GİZLİ ÖZNE', 1);
  }

  /** The shelf of glasses for whoever may start, and by the board the one that has been chosen, for everybody. */
  function glasses(ctx: Ctx, r: RoomInfo): void {
    if (stood === null) stood = { pace: r.pace, at: -10 };
    else if (stood.pace !== r.pace) stood = { pace: r.pace, at: time };
    const chooses = leads(r, me()) && !show;
    if (chooses) {
      glassShelf(ctx);
      for (const pace of PACES) {
        const x = SHELF_GLASS.x[pace];
        // The one that stands by the board has its name with it
        if (pace === r.pace) continue;
        write(ctx, PACE_NAMES[pace], x, SHELF_GLASS.y + 10, { size: SHELF_GLASS.names, fill: '#fff8e6', align: 'center', weight: 800, family: SANS });
        ctx.save();
        ctx.translate(x + shaking(`glass:${pace}`), SHELF_GLASS.y - (over === `glass:${pace}` ? 4 : 0));
        ctx.scale(SHELF_GLASS.k, SHELF_GLASS.k);
        hourglass(ctx, 0, 0, pace, { left: 1, tint: SAND });
        ctx.restore();
      }
    }
    if (r.pace) {
      // Movement: it drops into its bracket; light: none, the start button keeps the only glow; camera: still; sound: the press
      const down = Math.min(1, (time - stood.at) / DROPS);
      const x = STANDS.x + shaking('standing');
      bracket(ctx, x, STANDS.y, GLASS[r.pace].w + 26, PACE_NAMES[r.pace]);
      hourglass(ctx, x, STANDS.y - (1 - easeOut(down)) * 26 - (over === 'standing' && chooses ? 3 : 0), r.pace, { left: 1, tint: SAND });
    }
    const about = over === 'standing' ? r.pace : over?.startsWith('glass:') ? (over.slice(6) as Pace) : null;
    if (!about) return;
    const { clue, guess } = WORD_GAME.timer.paces[about];
    const [tells, guesses] = [`anlatan ${clue / 1000}`, `tahmin ${guess / 1000}`];
    // Under the plank of the shelf; the one by the board has the frame under it, so its slip is beside it
    if (over === 'standing') slip(ctx, STANDS.x - GLASS[about].w / 2 - 54, STANDS.y - 40, tells, guesses);
    else slip(ctx, (SHELF_GLASS.from + SHELF_GLASS.to) / 2, SHELF_GLASS.slip, `${tells}, ${guesses}`);
  }

  /** The line at the start: over it before the first game, under "again" after one. */
  function why(ctx: Ctx): void {
    const hint = told();
    if (!hint) return;
    const at = startAt();
    const up = at.y > H / 2;
    // Movement: it comes out of the button; light: what it names lights up, not the line; camera: still; sound: none
    const grown = easeOut((time - still.since - SHOW.untold) / 0.25);
    ctx.save();
    // After a game the words stay up under "again": there it is flatter, between the two
    const [y, h, size] = up ? [STAGE.owls.y - 72, 28, 15] : [at.y + at.h + 11.5, 19, 14];
    ctx.translate(W / 2, y);
    ctx.scale(grown, grown);
    ctx.font = `700 ${size}px ${SANS}`;
    const half = ctx.measureText(hint.line).width / 2 + 14;
    box(ctx, -half - 2, -h / 2 - 2, half * 2 + 4, h + 4, 10, INK);
    if (up) {
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.moveTo(-9, h / 2); ctx.lineTo(9, h / 2); ctx.lineTo(0, h / 2 + 10); ctx.fill();
    }
    box(ctx, -half, -h / 2, half * 2, h, 8, '#fff8e6');
    write(ctx, hint.line, 0, 1, { size, fill: INK, align: 'center', weight: 700, family: SANS });
    ctx.restore();
  }

  function button(ctx: Ctx, hover: boolean): void {
    const r = room();
    if (!r) return;
    const c = lobby.client();
    const ready = does('start');
    const first = r.host === null ? null : person(c, r.host);
    const text = !leads(r, c.me) && first ? `${first.name} başlatır` : sameTeams(r, c.view) ? LINES.again : 'Başla';
    ctx.save();
    ctx.translate(shaking('start'), 0);
    goldButton(ctx, startAt(), text, hover, { glow: ready ? 0.7 + 0.25 * Math.sin(round() * 4) : 0, size: 23, dull: !ready });
    ctx.restore();
  }

  function draw(ctx: Ctx): void {
    const r = room();
    if (!r) return;
    const c = lobby.client();
    if (board()) lobby.stage.last(ctx, c);
    else { frame(ctx, show ? show.t : 0, WOOD); for (let i = 0; i < 25; i++) place(ctx, i, 1); }
    sign(ctx);
    if (!show) {
      mayBes(ctx);
      const called = asked((m) => m.t === 'people');
      for (const { p, at } of waitingCards(r)) {
        const own = p.id === me();
        // In our hand it is drawn last, over everything
        if (own && tug?.moved) continue;
        if (at.plate) namePlate(ctx, p.name, at.x, at.y - called * 5, at.plate.w, at.plate.h, { own, up: own ? 1 : 0, call: called });
        else cardAround(ctx, p.name, { ...at, y: at.y - called * 12 }, undefined, 0, own || called ? { call: Math.max(called, 0.5 + 0.35 * Math.sin(round() * 3)), up: 1 } : {});
      }
      const back = tug?.moved ? null : backAt();
      if (back) arrowBack(ctx, back.x, back.y, over === 'back');
    }
    for (const side of SIDES) {
      const d = drop[side];
      softGlow(ctx, TOWER.x[side], FLOOR, 150, [255, 207, 107], Math.min(0.5, Math.abs(d) / 90));
      if (d) rising(ctx, TOWER.x[side], FLOOR, TINT[side], d, () => tower(ctx, side), Math.min(1, Math.abs(d) / 24));
      else tower(ctx, side);
    }
    if (!show) spotlight(ctx, beam, beam.strength, round());
    // The light falls on the chair, not over its sign
    const short = uneven(r);
    if (short && !show && !drop[sideOf(short)]) chair(ctx, short);
    shelf(ctx);
    glasses(ctx, r);
    if (!show) button(ctx, over === 'start');
    const done = time - copied < 2;
    const lonely = r.people.filter((p) => p.here).length === 1;
    const calling = !!told()?.invite;
    goldButton(ctx, inviteAt(), done ? 'Kopyalandı' : 'Daveti kopyala', over === 'invite', { glow: done ? 0.8 * (1 - easeOut((time - copied) / 2)) : lonely ? (calling ? 1 : 0.7) + 0.25 * Math.sin(round() * (calling ? 7 : 4)) : 0, size: 19 });
    const wants = asked((m) => m.t === 'lever');
    ctx.save();
    ctx.translate(shaking('mix') + (wants ? Math.sin(time * 40) * 2.4 * wants : 0), 0);
    lever(ctx, { down: show ? armOf(show.t) : pull?.down ?? 0, usable: does('mix') || !!show, over: over === 'mix' || !!pull, calls: wants, time: round() });
    ctx.restore();
    const at = show ? null : hostAt();
    if (at) clapper(ctx, at, time - clap < 0.9 ? Math.abs(Math.sin(((time - clap) / 0.9) * Math.PI * 2)) : 0);
    why(ctx);
    if (show) cards(ctx, show.cards, show.t);
    if (tug?.moved && pointer) {
      const name = person(c, c.me)?.name;
      // Movement: it swings from the hand; light: its own glow; camera: still; sound: the press that lifted it
      if (name) cardAround(ctx, name, { x: pointer.x, y: pointer.y, k: 0.7 }, undefined, 0, { up: 1, call: 0.5 });
    }
    if (drag && pointer && (drag.hanging ? drag.moved : holding())) {
      ctx.save();
      ctx.translate(pointer.x, pointer.y + 4);
      ctx.rotate(Math.sin(round() * 6) * 0.08);
      mike(ctx, 0, 0, 1.25);
      ctx.restore();
    }
  }
  /** The pale names, and the hand on the one that was only clicked. */
  function mayBes(ctx: Ctx): void {
    const showing = shown && time - shown.at < SHOW.answer.hold ? shown : null;
    const beat = showing ? (0.15 + (time - showing.at) * 0.5) % 1 : 0;
    const down = beat > 0.2 && beat < 0.8;
    let hand: At | null = null;
    for (const { n, name, at } of pale()) {
      const mine = holds?.n === n ? holds : null;
      const sent = lobby.client().sent.some(({ message }) => message.t === 'claim' && message.n === n);
      const held = mine ? Math.max(0, Math.min(1, (mine.t - SHOW.ring) / (SHOW.hold - SHOW.ring))) : sent ? 1 : showing?.n === n && down ? Math.min(1, (beat - 0.2) / 0.55) : 0;
      const up = mine || sent || showing?.n === n ? 1 : over === `name:${n}` ? 0.6 : 0;
      if (at.plate) namePlate(ctx, name, at.x, at.y, at.plate.w, at.plate.h, { pale: true, held, up });
      else cardAround(ctx, name, at, undefined, 0, { pale: true, held, up });
      if (showing?.n === n) hand = at;
    }
    if (hand) glove(ctx, hand.x + sizeOf(hand).w / 3, hand.y + 4, down ? 1 : 0, 0.95);
  }

  function cards(ctx: Ctx, all: readonly Mixed[], t: number): void {
    const c = lobby.client();
    const now = all.flatMap((k) => { const at = cardOn(k, t); const p = person(c, k.id); return at && p?.here ? [{ k, at, p }] : []; });
    // The one that is turning lies over the others
    now.sort((a, b) => Number(a.at.turned > 0 && a.at.turned < 1) - Number(b.at.turned > 0 && b.at.turned < 1));
    for (const { k, at, p } of now) cardAround(ctx, p.name, at, k.team ? sideOf(k.team) : undefined, at.turned, k.id === c.me && at.turned < 0.5 ? { call: 0.7, up: 1 } : {});
  }

  return {
    move(at) {
      pointer = at;
      over = at && !show ? under(at) : null;
      if (drag && at && Math.hypot(at.x - drag.from.x, at.y - drag.from.y) > 8) drag.moved = true;
      if (tug && at && Math.hypot(at.x - tug.from.x, at.y - tug.from.y) > 8) tug.moved = true;
      if (!pull || !at) return;
      if (Math.abs(at.y - pull.from.y) > 6) pull.moved = true;
      pull.down = Math.max(0, Math.min(1, (at.y - pull.from.y) / 80));
      if (pull.down >= PULLED) { pull = null; pullIt(); }
    },
    down(at, button_) {
      if (button_ !== 0 || !room()) return;
      pointer = at;
      // A press is a way past the show
      if (show) { settle(); over = under(at); return; }
      over = under(at);
      if (!over) return;
      if (over === 'mix' && does('mix')) { pull = { from: at, down: 0, moved: false }; return; }
      const team = holding();
      // With the microphone in our hand, a press on our own booth picks it up to be given away
      if (team && over === `mic:${team}`) { drag = { from: at, moved: false, hanging: null }; return; }
      // A hanging one is taken when it is let go where it hung, and given to whoever it is carried to
      const hangs = over.startsWith('mic:') ? (over.slice(4) as Team) : null;
      if (hangs && room()!.mics[hangs] === null && does(over)) { drag = { from: at, moved: false, hanging: hangs }; lobby.play('press', 'colour'); return; }
      // Our card, or we ourselves: pressed it does what it does, and carried it goes to a tower
      if (over === 'card' || over === `person:${me()}`) tug = { from: at, moved: false };
      press(over);
    },
    up(at) {
      const [d, p, card] = [drag, pull, tug];
      drag = pull = tug = null;
      // Carried to a tower: we sit down there
      if (card?.moved) {
        const to = teamAt(under(at));
        if (to) press(`tower:${to}`);
        // Or to the owls, anywhere on their shelf
        else if (onShelf(at) && seatOf(lobby.client()) !== 'owl') press('perch');
        return;
      }
      if (d?.hanging) { dropMic(d.hanging, d.moved, under(at)); return; }
      // Let go too soon: the hand shows how it is done
      if (holds) { shown = { n: holds.n, at: time }; holds = null; }
      if (p && !p.moved) { pullIt(); return; }
      const team = holding();
      if (!d || !team) return;
      const spot = under(at);
      if (!d.moved) { lobby.play('taken', 'colour'); lobby.send({ t: 'hand', to: 0 }); return; }
      if (spot?.startsWith('person:') && spot !== `person:${me()}`) press(spot);
    },
    tick,
    draw,
    button,
    begin,
    enter() {
      // What is here now is what the next look is measured against: a start that was asked for is answered at once
      const r = room();
      still = { key: r ? keyOf(r) : '', since: time, next: 0 };
      [opened, before, show, moved, news, asking, holds, shown, came, drag, tug, beckoned, stood] = [0, null, null, null, null, null, null, null, null, null, null, -10, null];
      seatsBefore.clear();
      const v = lobby.client().view;
      // Whoever told comes down to the desks and says so
      for (const [id, p] of Object.entries(v?.people ?? {})) if (p.role === 'narrator' && p.team) since.set(Number(id), { team: p.team, at: time + 0.15 });
      lobby.play('doors', 'colour');
    },
    get points() { return drag !== null || tug !== null || pull !== null || holds !== null || show !== null || does(over); },
    get after() { return !show && board(); },
    /** Where somebody of a team sits at a desk, for what lies in front of them. */
    seatAt(id: Id, team: Team): { seat: Seat; side: Side } | null {
      if (show || !room()) return null;
      const seat = placeOf(TOWER.x[sideOf(team)], rowsFor(team), id);
      return seat ? { seat, side: sideOf(team) } : null;
    },
    refused(message) {
      if (message.t === 'seat') refuse(message.to === 'owl' ? 'perch' : `tower:${message.to}`);
      else if (message.t === 'start') { refuse('start'); ask(); }
      else if (message.t === 'mix') refuse('mix');
      else if (message.t === 'pace') refuse(message.pace && message.pace !== room()?.pace ? `glass:${message.pace}` : 'standing');
      else if (message.t === 'mic') refuse(`mic:${message.team}`);
      else if (message.t === 'claim') refuse(`name:${message.n}`);
      else if (message.t === 'unclaim') refuse('back');
    },
  };
}

import { shuffled, type Rng } from '../engine/rng';
import { onFace } from '../team/mirror';
import { WORD_GAME, WORD_ROOM, type Pace } from './config';
import { mixed, type Sides } from './mix';
import type { ClientMessage, Hello, PersonInfo, Played, RoomInfo, Seat } from './protocol';
import { boards, fingerprint, type Draw } from './boards';
import { abandon, act, advance, canGoOn, due, join, leave, maySit, narrator, newGame, other, watching, tear, type Action, type Game, type Id, type Seeds, type Team } from './rules';
import { follow, newNotes, tallyOf, type Notes, type Tally } from './tally';

const TEAMS: readonly Team[] = ['blue', 'red'];
/** Guessers and the one who tells. */
const MOST = WORD_GAME.team.most + 1;
const LEAST = WORD_GAME.team.least + 1;

/** Everything that says who somebody is. Nothing for a bot, or whoever has no profile: they are their line and no more. */
const idsOf = ({ who, former }: { readonly who: string | null; readonly former: readonly string[] }): readonly string[] => (who === null ? [] : [who, ...former]);

/** Who would play on a side if a game began now: whoever tells, and one chair for every person. */
interface Side { readonly narrator: Id | null; readonly guessers: readonly Id[] }

interface Person {
  readonly id: Id;
  /** Proves on coming back that it is them. Never leaves for anybody else. */
  readonly key: string;
  name: string;
  /** What they called themselves before they picked a name from the list. */
  readonly called: string;
  /** The profile, for the building alone: no message has it. Null for a bot, and for whoever has none. */
  who: string | null;
  /** A script of ours, not somebody who could press anything. */
  readonly bot: boolean;
  former: readonly string[];
  look: Hello['look'];
  wear: string | undefined;
  seat: Seat;
  here: boolean;
  leftAt: number;
  /** Games they have sat in, and the number of the last one they told in; 0 for none. */
  games: number;
  told: number;
  /** Number of the last game they sat in. */
  last: number;
  /** Number of the last game that began while they were here. */
  began: number;
  /** They have said that they want to watch, and not taken a chair since. */
  watches: boolean;
}
/** What comes from outside, for this has no chance of its own. */
export interface Dice {
  readonly roll: Rng;
  readonly seeds: () => Seeds;
}

/** A game that counts, with the profiles of those who were in it. */
export interface Finished {
  /** Number of the game in this room. */
  readonly count: number;
  readonly tally: Tally;
  readonly people: readonly { readonly id: Id; readonly who: string; readonly name: string }[];
}

/**
 * People around the word game: who sits where, who tells, one game after the other. Pure but for what it remembers: time and dice
 * come from outside, and it knows nothing of connections. It holds the running game with its key, so only `host.ts` may
 * look inside, and sends nobody more than `view`.
 */
export class WordRoom {
  /** The running game, or the last one. */
  game: Game | null = null;
  private readonly people = new Map<Id, Person>();
  private readonly mics: Record<Team, Id | null> = { blue: null, red: null };
  private readonly played: Played[] = [];
  /** Who sat where in the games of this evening, the latest last. */
  private readonly history: Map<Id, Team>[] = [];
  /** The profile of whoever called the lift, as the building says. No message has it. */
  private caller: string | null = null;
  /** Who might start the running game: nobody else takes over while they are here. */
  private leader: Id | null = null;
  private lever: RoomInfo['mix'] = null;
  /** The lever has cleared the last game off the board. */
  private cleared = false;
  private notes: Notes | null = null;
  private readonly finished: Finished[] = [];
  private readonly streaks = new Map<Id, number>();
  private came: RoomInfo['came'] = null;
  /** The glass for the next game. Once somebody here has chosen one, or none, the building's memory is not asked any more. */
  private pace: Pace | null = null;
  private chosen = false;
  /** The building has said what it remembers. Before that, and with nothing chosen, it hears nothing about a glass either. */
  private recalled = false;
  private clapped: RoomInfo['clap'] = null;
  private clappedAt = -Infinity;
  /** Since when a game could start, and whether everybody may start it by now. */
  private readySince: number | null = null;
  private open = false;
  private nextId = 1;
  /*
   * For the running game, and whatever happens to anybody's line: by every id they have, whom a person has sat with and
   * whether they have seen the key; and by seat, under which profile it was sat down on.
   */
  private readonly withTeam = new Map<string, Team>();
  private readonly keyed = new Set<string>();
  private readonly profiles = new Map<Id, { readonly who: string | null; readonly name: string }>();
  /** Number of the running game. */
  private count = 0;
  private startedAt = 0;
  /** Since when a team cannot go on. */
  private stuck: number | null = null;

  /** Where the words come from (boards.ts). A building keeps it; a room of its own keeps it here. */
  private stock: Draw | null = null;
  private drawn: Draw | null = null;
  private readonly print: string;

  constructor(
    private readonly list: readonly string[],
    private readonly dice: Dice,
  ) {
    this.print = fingerprint(list);
  }

  /** The list this room plays with. */
  get wordList(): string {
    return this.print;
  }
  /** What the building remembers of the words: it is the one that counts, but never goes back. */
  setDraw(draw: Draw): void {
    if (draw.list !== this.print || (this.stock?.base === draw.base && this.stock.game >= draw.game)) return;
    this.stock = draw;
  }
  /** The glass of the building's last game. */
  setPace(pace: Pace | null): void {
    this.recalled = true;
    if (!this.chosen) this.pace = pace;
  }
  /**
   * Where the words stand, after a game has started since this was last asked; else null. With the glass it is played with, unless
   * nobody has decided on that one: then the building's own memory is right.
   */
  takeDrawn(): { readonly draw: Draw; readonly pace?: Pace | null } | null {
    const { drawn } = this;
    this.drawn = null;
    return drawn && { draw: drawn, ...(this.chosen || this.recalled ? { pace: this.game!.pace } : {}) };
  }

  get running(): boolean {
    return this.game !== null && this.game.over === null;
  }
  get connected(): number {
    return this.here(() => true).length;
  }
  private here(test: (p: Person) => boolean): Person[] {
    return [...this.people.values()].filter((p) => p.here && test(p));
  }
  private crew(team: Team): Person[] {
    return this.here((p) => p.seat === team);
  }

  /**
   * Who may pull the lever and start: whoever called the lift, by the newest of their lines, or else whoever of those here came
   * first. A bot only where there are only bots: it has no hand to press with.
   */
  private get host(): Id | null {
    const all = this.here(() => true);
    const people = all.filter((p) => !p.bot);
    const here = people.length ? people : all;
    if (this.running && here.some((p) => p.id === this.leader)) return this.leader;
    const called = here.filter((p) => this.caller !== null && idsOf(p).includes(this.caller));
    if (called.length) return Math.max(...called.map((p) => p.id));
    return here.length ? Math.min(...here.map((p) => p.id)) : null;
  }
  /** Counts as soon as they are here, but in no game that runs. */
  setCaller(who: string): void {
    this.caller = who;
  }
  private leads(p: Person): boolean {
    return p.id === this.host || (this.open && (p.seat === 'blue' || p.seat === 'red'));
  }
  /** Every line of the same person, this one and those that are gone included. */
  private lines(p: Person): Person[] {
    const ids = new Set(idsOf(p));
    return [...this.people.values()].filter((q) => q.id === p.id || idsOf(q).some((id) => ids.has(id)));
  }
  /** The other ones that are here. */
  private others(p: Person): Person[] {
    return this.lines(p).filter((q) => q.here && q.id !== p.id);
  }
  /**
   * One person, one chair: the microphones are dealt first, then the desks, the newest line before an older one of the same
   * person. A second line that sits anywhere only watches.
   */
  private sides(): Readonly<Record<Team, Side>> {
    const taken = new Set<string>();
    const take = (p: Person): boolean => {
      const ids = idsOf(p);
      if (ids.some((id) => taken.has(id))) return false;
      for (const id of ids) taken.add(id);
      return true;
    };
    const teller = (team: Team): Id | null => {
      const p = this.mics[team] === null ? undefined : this.people.get(this.mics[team]);
      return p && take(p) ? p.id : null;
    };
    const tellers = { blue: teller('blue'), red: teller('red') };
    const desks = TEAMS.flatMap((t) => this.crew(t).filter((p) => p.id !== this.mics[t])).sort((a, b) => b.id - a.id).filter(take).reverse();
    const side = (team: Team): Side => ({ narrator: tellers[team], guessers: desks.filter((p) => p.seat === team).map((p) => p.id) });
    return { blue: side('blue'), red: side('red') };
  }
  /** Two teams that can play, or two or three people who play an imaginary one; and each has somebody at the microphone, for that is theirs to decide. */
  private get ready(): boolean {
    const sides = this.sides();
    const [blue, red] = TEAMS.map((t) => sides[t].guessers.length + Number(sides[t].narrator !== null)) as [number, number];
    if (this.running || TEAMS.some((t) => this.crew(t).length > 0 && sides[t].narrator === null)) return false;
    return Math.min(blue, red) === 0 ? blue + red >= LEAST && blue + red <= WORD_GAME.team.alone + 1 : blue >= LEAST && red >= LEAST;
  }

  /** For everybody the same. */
  info(): RoomInfo {
    // Whoever was already gone when the last game began is not worth a line any more
    const people = [...this.people.values()].filter((p) => p.here || p.seat !== null || this.game?.people[p.id]);
    return {
      phase: this.running ? 'game' : this.game && !this.cleared ? 'end' : 'waiting',
      people: people.map(({ id, name, look, wear, seat, here, told }): PersonInfo => ({ id, name, look, ...(wear === undefined ? {} : { wear }), seat, here, told: told > 0 })),
      mics: { ...this.mics },
      ready: this.ready,
      host: this.host,
      open: this.open,
      mix: this.lever,
      played: [...this.played],
      streaks: Object.fromEntries(people.flatMap(({ id }) => (this.streaks.get(id) ? [[id, this.streaks.get(id)!]] : []))),
      came: this.came,
      pace: this.running ? this.game!.pace : this.pace,
      clap: this.clapped,
    };
  }

  // --- What the building has to do with it

  /** Whoever is here and has a profile. For the building alone. */
  visitors(): readonly { readonly id: Id; readonly who: string; readonly former: readonly string[]; readonly wear?: string }[] {
    return this.here((p) => p.who !== null).map(({ id, who, former, wear }) => ({ id, who: who!, former, ...(wear === undefined ? {} : { wear }) }));
  }
  setStreak(id: Id, streak: number): void {
    this.streaks.set(id, streak);
  }
  /** The building holds this face for them this evening (team/mirror.ts), whatever they came in with. */
  setFace(id: Id, face: string): void {
    const p = this.people.get(id);
    if (p) p.wear = onFace(p.wear, face);
  }
  /** They are somebody the building knows from now on; null: they are not, after all. */
  call(id: Id, name: string | null): void {
    const p = this.people.get(id);
    if (!p) return;
    p.name = name ?? p.called;
    if (name !== null) this.came = { id, name, count: (this.came?.count ?? 0) + 1 };
  }
  /** Games that are over and have not been handed on yet. */
  takeFinished(): readonly Finished[] {
    return this.finished.splice(0);
  }
  /** What the building says about a game, as long as no other has begun. */
  sign(count: number, line: string): void {
    if (count === this.count && this.game?.over) this.game = { ...this.game, over: { ...this.game.over, line } };
  }

  /** The one way the running game changes: every step of it goes into the notes. */
  private go(next: Game, now: number): void {
    if (next === this.game) return;
    const before = this.game!;
    this.notes = follow(this.notes!, before, next, now);
    this.game = next;
    this.remember();
    // The imaginary rival has its turn without the word `turn`
    if (this.running && (next.turn !== before.turn || (next.phase === 'rival' && before.phase !== 'rival'))) this.seatLate(now);
  }
  /**
   * The turn has changed: whoever came in the middle of this game, and has not said what they want, gets a chair at the shorter
   * side; if both are as long, at the one that waits now. In the order they came.
   */
  private seatLate(now: number): void {
    const comes = (p: Person): boolean => p.here && p.seat === null && this.lines(p).every((q) => q.began !== this.count && !q.watches);
    for (const p of [...this.people.values()]) {
      // Of several lines of one person the newest
      if (!comes(p) || this.others(p).some((q) => q.id > p.id && comes(q))) continue;
      const { turn } = this.game!;
      const team = [other(turn), turn].find((t) => maySit(this.game!, p.id, t) && this.maySitDown(p, t));
      if (team) this.play(p, { t: 'sit', to: team }, now);
    }
  }
  /** By what is known of people here, besides the rules of the game. Somebody who told and lost the line has their place in the next game still. */
  private maySitDown(p: Person, team: Team): boolean {
    return (team === p.seat || this.crew(team).length < MOST) && this.mayTake(p, team, false);
  }
  /** Writes down who sits where in this game, and bars every other line of whoever has seen the key. */
  private remember(): void {
    for (const [key, { role, team }] of Object.entries(this.game!.people)) {
      const p = this.people.get(Number(key));
      if (!p || !team || role === 'owl') continue;
      if (!this.profiles.has(p.id)) this.profiles.set(p.id, { who: p.who, name: p.name });
      for (const id of idsOf(p)) {
        this.withTeam.set(id, team);
        if (role === 'narrator') this.keyed.add(id);
      }
    }
    for (const key of Object.keys(this.game!.people)) {
      const p = this.people.get(Number(key));
      if (p && idsOf(p).some((id) => this.keyed.has(id))) this.game = watching(this.game!, p.id, true);
    }
  }
  /** Whether a person may take a chair of this team by this line: one team a game, one chair at a time, and no desk after the key. */
  private mayTake(p: Person, team: Team, telling: boolean): boolean {
    const ids = idsOf(p);
    if (ids.some((id) => (this.withTeam.get(id) ?? team) !== team || (!telling && this.keyed.has(id)))) return false;
    return !this.others(p).some((q) => this.game!.people[q.id]?.role === 'guesser');
  }

  /** Comes in, or back with the key of an earlier time. Null when there is no room. */
  join(hello: Hello, freshKey: string, now: number): { readonly id: Id; readonly key: string; readonly back: boolean } | null {
    const known = hello.key === null ? undefined : [...this.people.values()].find((p) => p.key === hello.key);
    if (!known?.here && this.connected >= WORD_ROOM.people) return null;
    if (known) {
      // A key alone does not make somebody another person: the new profile has to hold the old one
      if (hello.who && !hello.bot && (known.who === null || known.who === hello.who || hello.former?.includes(known.who))) Object.assign(known, { who: hello.who, former: hello.former ?? [] });
      // They may have been to the wardrobe since
      Object.assign(known, { look: hello.look, wear: hello.wear });
      if (!known.here) {
        known.here = true;
        // A game that began without them has emptied their place on the shelf
        if (known.seat === null && known.watches) known.seat = 'owl';
        // Somebody may have taken the place
        if ((known.seat === 'blue' || known.seat === 'red') && this.crew(known.seat).length > MOST) known.seat = null;
        this.enter(known.id, now);
      }
      return { id: known.id, key: known.key, back: true };
    }
    if (this.people.size >= WORD_ROOM.remembered) this.forget();
    const id = this.nextId++;
    const name = hello.name || `Misafir ${id}`;
    this.people.set(id, { id, key: freshKey, name, called: name, who: hello.bot ? null : (hello.who ?? null), bot: !!hello.bot, former: hello.former ?? [], look: hello.look, wear: hello.wear, seat: null, here: true, leftAt: 0, games: 0, told: 0, last: 0, began: 0, watches: false });
    this.enter(id, now);
    return { id, key: freshKey, back: false };
  }
  private enter(id: Id, now: number): void {
    if (this.running) {
      let next = join(this.game!, id, now);
      // Their chair has been taken by another line of theirs meanwhile
      if (this.others(this.people.get(id)!).some((q) => next.people[q.id]?.role === 'guesser')) next = watching(next, id, false);
      this.go(next, now);
    }
    this.settle(now);
  }
  /** Of those who are away and not in the running game, the one who left first. */
  private forget(): void {
    const away = [...this.people.values()].filter((p) => !p.here && !(this.running && this.game!.people[p.id])).sort((a, b) => a.leftAt - b.leftAt)[0]
      ?? [...this.people.values()].filter((p) => !p.here).sort((a, b) => a.leftAt - b.leftAt)[0];
    if (away) this.people.delete(away.id);
  }

  /** The connection is gone. */
  drop(id: Id, now: number): void {
    const p = this.people.get(id);
    if (!p?.here) return;
    p.here = false;
    p.leftAt = now;
    this.hang(id);
    if (this.running) this.go(leave(this.game!, id, now), now);
    this.settle(now);
  }
  private hang(id: Id): void {
    for (const team of TEAMS) if (this.mics[team] === id) this.mics[team] = null;
  }

  /** What somebody asks for. False when it does nothing. */
  handle(id: Id, message: Exclude<ClientMessage, Hello>, now: number): boolean {
    const p = this.people.get(id);
    if (!p?.here) return false;
    this.advance(now);
    const done = message.t === 'clap' ? this.claps(p, now) : message.t === 'tear' ? this.tears(p, message.opening) : this.running ? this.play(p, message, now) : this.prepare(p, message, now);
    if (done) this.settle(now);
    return done;
  }

  /** Only from whoever has no part in it: somebody who has seen the key, or sits with a team, could say something by it. */
  private claps(p: Person, now: number): boolean {
    const g = this.running ? this.game!.people[p.id] : undefined;
    // Nor by another line of theirs
    if (g && idsOf(p).some((id) => this.withTeam.has(id) || this.keyed.has(id))) return false;
    const watches = g ? g.role === 'owl' && g.team === null && !g.knows : !this.running && p.seat !== 'blue' && p.seat !== 'red';
    if (!watches || now < this.clappedAt + WORD_ROOM.clapMs) return false;
    this.clappedAt = now;
    this.clapped = { by: p.id, count: (this.clapped?.count ?? 0) + 1 };
    return true;
  }

  /** For the host alone, and not for the others who may start once they have let it wait: least of all for whoever it was drawn for. */
  private tears(p: Person, opening: number): boolean {
    if (!this.game || this.cleared || p.id !== this.host) return false;
    const next = tear(this.game, opening);
    if (next === this.game) return false;
    this.game = next;
    return true;
  }

  private play(p: Person, message: Exclude<ClientMessage, Hello>, now: number): boolean {
    if ((message.t === 'mic' && !this.mayTake(p, message.team, true)) || (message.t === 'sit' && message.to !== 'owl' && !this.maySitDown(p, message.to))) return false;
    // Nothing changes in the game, but they will not be given a chair
    if (message.t === 'sit' && message.to === 'owl' && p.seat === null && this.game!.people[p.id]?.role === 'owl') {
      this.choose(p, 'owl');
      return true;
    }
    const { t, ...rest } = message;
    // What only means something between two games is no action of the rules, and changes nothing there
    const next = act(this.game!, p.id, { type: t, ...rest } as Action, now);
    if (next === this.game) return false;
    this.go(next, now);
    // Where somebody sits by now, they sit in the next game too
    if (message.t === 'sit' || message.t === 'mic') {
      const { role, team } = next.people[p.id]!;
      if (role === 'owl') this.choose(p, 'owl');
      else if (p.seat === team || this.crew(team!).length < MOST) { this.choose(p, team!); this.sat(p, team!); }
    }
    return true;
  }
  /** Where they want to be. A chair is for the person, whatever another line of theirs has said. */
  private choose(p: Person, seat: Exclude<Seat, null>): void {
    p.seat = seat;
    if (seat === 'owl') p.watches = true;
    else for (const q of this.lines(p)) q.watches = false;
  }
  private sat(p: Person, team: Team): void {
    if (p.last !== this.count) { p.last = this.count; p.games++; }
    this.history.at(-1)!.set(p.id, team);
  }

  private prepare(p: Person, message: Exclude<ClientMessage, Hello>, now: number): boolean {
    const team = p.seat === 'blue' || p.seat === 'red' ? p.seat : null;
    switch (message.t) {
      case 'seat':
        if (message.to === p.seat || (message.to !== 'owl' && this.crew(message.to).length >= MOST)) return false;
        this.hang(p.id);
        this.choose(p, message.to);
        return true;
      case 'mix': {
        const all = shuffled(this.dice.roll, this.here((q) => q.seat !== 'owl')).slice(0, 2 * MOST);
        if (!this.leads(p) || all.length < LEAST) return false;
        const seated: Sides = new Map(all.flatMap((q) => (q.seat === 'blue' || q.seat === 'red' ? [[q.id, q.seat]] : [])));
        // Too few for two teams: one, against the imaginary rival
        const { blue, red } = all.length < 2 * LEAST ? { blue: all.map((q) => q.id), red: [] } : mixed(all.map((q) => q.id), this.history, seated, this.dice.roll);
        for (const q of this.people.values()) if (q.seat !== 'owl') q.seat = blue.includes(q.id) ? 'blue' : red.includes(q.id) ? 'red' : null;
        for (const t of TEAMS) this.mics[t] = null;
        this.lever = { by: p.id, count: (this.lever?.count ?? 0) + 1 };
        this.cleared = true;
        return true;
      }
      case 'mic':
        if (message.team !== team || this.mics[team] !== null) return false;
        this.mics[team] = p.id;
        return true;
      case 'hand': {
        if (!team || this.mics[team] !== p.id || message.to === p.id) return false;
        if (message.to !== 0 && !this.crew(team).some((q) => q.id === message.to)) return false;
        this.mics[team] = message.to || null;
        return true;
      }
      case 'die':
        if (!team || this.mics[team] !== null) return false;
        this.mics[team] = this.draw(team);
        return true;
      case 'pace':
        if (!this.leads(p) || message.pace === this.pace) return false;
        this.pace = message.pace;
        this.chosen = true;
        return true;
      case 'start':
        return this.leads(p) && this.ready && this.start(now);
      default:
        return false;
    }
  }

  /** Whoever has not told for longest has the best chance. Nobody has to tell in their first game, unless all are new. */
  private draw(team: Team): Id {
    const crew = this.crew(team);
    const old = crew.filter((p) => p.games > 0);
    const from = old.length ? old : crew;
    const weights = from.map((p) => (this.count + 1 - p.told) ** 2);
    let at = this.dice.roll() * weights.reduce((a, b) => a + b, 0);
    return (from.find((_, i) => (at -= weights[i]!) < 0) ?? from.at(-1)!).id;
  }

  private start(now: number): boolean {
    const { host } = this;
    const sides = this.sides();
    const playing = TEAMS.filter((t) => this.crew(t).length > 0);
    const teams = Object.fromEntries(playing.map((t) => [t, { narrator: sides[t].narrator!, guessers: sides[t].guessers }]));
    const seated = new Set(playing.flatMap((t) => [sides[t].narrator!, ...sides[t].guessers]));
    // Whoever has no chair watches, also a second line of somebody who has one
    const owls = this.here((p) => !seated.has(p.id)).map((p) => p.id);
    const last = this.game?.booths;
    const stock = this.stock ?? { base: this.dice.seeds().words, game: 0, list: this.print };
    const game = newGame({ words: boards(this.list, stock.base, stock.game), seeds: this.dice.seeds(), teams, owls, pace: this.pace, now, ...(last ? { before: { blue: last.blue.fill, red: last.red.fill } } : {}) });
    if (!game) return false;
    // The words of this game are used up, however it ends
    this.stock = this.drawn = { ...stock, game: stock.game + 1 };
    this.game = game;
    this.notes = newNotes(now, game);
    this.cleared = false;
    this.count++;
    this.leader = host;
    this.startedAt = now;
    this.stuck = null;
    this.history.push(new Map());
    if (this.history.length > WORD_ROOM.history) this.history.shift();
    this.withTeam.clear();
    this.keyed.clear();
    this.profiles.clear();
    for (const p of this.people.values()) {
      if (p.here) p.began = this.count;
      if (!p.here) p.seat = null;
      else if (p.seat === 'blue' || p.seat === 'red') {
        if (seated.has(p.id)) this.sat(p, p.seat);
        else p.seat = 'owl';
      }
    }
    this.remember();
    // It hangs again for the game after this one
    for (const t of TEAMS) this.mics[t] = null;
    return true;
  }

  /** Lets time pass: whoever walks arrives, a turn ends when its sand has run out, a team that has nobody left is not waited for any longer, and neither is whoever may start. */
  advance(now: number): void {
    if (this.running) this.go(advance(this.game!, now), now);
    this.settle(now);
  }
  /** When `advance` has something to do; null when only people can change anything. */
  get due(): number | null {
    if (!this.running) return this.readySince === null || this.open ? null : this.readySince + WORD_ROOM.openMs;
    const moments = [due(this.game!), this.stuck === null ? null : this.stuck + WORD_ROOM.stuckMs].filter((at) => at !== null);
    return moments.length ? Math.min(...moments) : null;
  }

  /** After everything that happens. */
  private settle(now: number): void {
    this.judge(now);
    if (!this.ready) this.readySince = null;
    else this.readySince ??= now;
    this.open = this.readySince !== null && now >= this.readySince + WORD_ROOM.openMs;
  }
  private judge(now: number): void {
    // Not `running`: this is where a game that has just ended is noticed
    if (!this.game || this.played.length + this.dropped >= this.count) return;
    for (const team of TEAMS) {
      const teller = this.people.get(narrator(this.game, team) ?? 0);
      if (teller) teller.told = this.count;
    }
    if (!this.game.over) {
      if (TEAMS.every((t) => canGoOn(this.game!, t))) this.stuck = null;
      else if (now >= (this.stuck ??= now) + WORD_ROOM.stuckMs) this.game = abandon(this.game);
    }
    if (!this.game.over) return;
    this.played.push({ ...this.game.over, rival: this.game.rival, ms: now - this.startedAt });
    const tally = tallyOf(this.notes!, this.game);
    // Under the profile each sat down with, whatever their line has said since
    const folk = tally?.people.flatMap(({ id }) => {
      const sat = this.profiles.get(id);
      return sat?.who ? [{ id, who: sat.who, name: this.people.get(id)?.name ?? sat.name }] : [];
    }) ?? [];
    if (tally && folk.length > 0) this.finished.push({ count: this.count, tally, people: folk });
    if (this.played.length > WORD_ROOM.history) { this.played.shift(); this.dropped++; }
  }
  /** Games that are not in `played` any more. */
  private dropped = 0;
}

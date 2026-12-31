/**
 * Bots play the word game against a running server with real WebSockets, and count what goes over the wire. Start
 * `npm run words` first, then for example:
 *
 *   npm run words:play -- --games 3 --players 8 --pause 700
 *
 * They play quickly, and only with what one of the team can see. In between the script behaves like a bad
 * guest, and stops with an error when that gets it anything.
 *
 * Every second game has a glass, and so has the only one of `--games 1` (`--pace fast|normal|slow`, `none` for no such game). In
 * the first of those the second turn is left to run out, which takes a minute.
 *
 * With `--room <id>` there is none of that: `--players` bots take free places in the room of that link, both
 * microphones included, and play at a human pace until they are stopped, so that one person can play alone.
 * They never press start.
 *
 *   npm run words:play -- --room <what follows # in the address> --players 7
 *
 * They say that they are bots, which a server believes on one's own machine alone: on a building's wall they count for
 * nothing. People to be counted are pages with `?ad=<name>`.
 */
import { parseArgs } from 'node:util';
import { LOOKS } from '../../src/meta/look';
import { PACES, WORD_GAME, type Pace } from '../../src/word-game/config';
import { decodeServer, encodeClient, PING, PONG, WORD_PROTOCOL, type ClientMessage, type Hello, type RoomInfo, type ServerMessage } from '../../src/word-game/protocol';
import type { View } from '../../src/word-game/view';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:8790' },
    origin: { type: 'string', default: 'http://localhost:5173' },
    games: { type: 'string', default: '3' },
    players: { type: 'string', default: '8' },
    /** Milliseconds between two moves. */
    pause: { type: 'string', default: '700' },
    /** The glass of every second game. */
    pace: { type: 'string', default: 'fast' },
    /** A room that is there already: the bots keep its people company. */
    room: { type: 'string' },
    /** How often one of those bots walks instead of throwing a dart, from 0 to 1. Whoever wants to see papers takes 0.5. */
    walks: { type: 'string', default: '0.06' },
  },
});

const wire = { connections: 0, up: 0, bytesUp: 0, down: 0, bytesDown: 0, largest: 0, no: 0 };
const errors: string[] = [];
const check = (ok: boolean, what: string): void => { if (!ok) { errors.push(what); console.error(`!! ${what}`); } };
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
async function until(what: string, done: () => boolean, seconds = 10): Promise<void> {
  const end = performance.now() + seconds * 1000;
  while (!done()) {
    if (performance.now() > end) throw new Error(`Gave up waiting for: ${what}`);
    await wait(20);
  }
}

class Bot {
  id = 0;
  key: string | null = null;
  view: View | null = null;
  room: RoomInfo | null = null;
  bye: string | null = null;
  closed = false;
  readonly heard: string[] = [];
  /** The room's clock minus the one here. */
  offset = 0;
  private socket!: WebSocket;
  constructor(readonly name: string, readonly look: Hello['look'] = 'green') {}

  async connect(room: string, hello = true): Promise<this> {
    const socket = new WebSocket(`${values.url.replace('http', 'ws')}/words/${room}`, { headers: { Origin: values.origin } } as never);
    this.socket = socket;
    this.closed = false;
    wire.connections++;
    socket.onmessage = ({ data }) => { if (this.socket === socket) this.hear(String(data)); };
    socket.onclose = () => { if (this.socket === socket) this.closed = true; };
    await new Promise<void>((done, fail) => { socket.onopen = () => done(); socket.onerror = () => fail(new Error('No connection')); });
    if (hello) {
      this.say({ t: 'hello', v: WORD_PROTOCOL, name: this.name, look: this.look, key: this.key, bot: true });
      await until('the welcome', () => this.id > 0 && this.room !== null);
    }
    return this;
  }
  drop(): void { this.socket.close(); }
  raw(text: string): void { wire.up++; wire.bytesUp += text.length; this.socket.send(text); }
  say(message: ClientMessage): void { this.raw(encodeClient(message)); }
  private hear(text: string): void {
    wire.down++;
    const bytes = Buffer.byteLength(text);
    wire.bytesDown += bytes;
    wire.largest = Math.max(wire.largest, bytes);
    if (text === PONG) return;
    this.heard.push(text);
    const m: ServerMessage | null = decodeServer(text);
    if (!m) return check(false, `unreadable: ${text.slice(0, 60)}`);
    if ('now' in m) this.offset = m.now - performance.now();
    if (m.t === 'welcome') { this.id = m.id; this.key = m.key; }
    else if (m.t === 'room') this.room = m;
    else if (m.t === 'game') this.view = m.view;
    else if (m.t === 'g') this.view = { ...this.view!, ...m.set };
    else if (m.t === 'no') wire.no++;
    else if (m.t === 'bye') this.bye = m.why;
    this.guard();
    this.timekeeper();
  }
  private part = { stamp: '', since: 0, opens: 0 };
  /** The sand never holds more than it may, and no part of a turn lasts longer than its own. */
  private timekeeper(): void {
    const v = this.view;
    if (!v) return;
    const now = performance.now() + this.offset;
    if ((v.clock !== null) !== (v.pace !== null && !v.over && v.phase !== 'rival')) check(false, `a clock that does not belong there (${v.phase})`);
    if (v.clock && v.clock.ends - v.clock.still > v.clock.full) check(false, 'more sand than a full glass');
    const stamp = `${v.words.join()}:${v.turn}:${v.phase}:${v.rung}:${v.clues.length}`;
    if (stamp === this.part.stamp) return;
    const { stamp: last, since, opens } = this.part;
    this.part = { stamp, since: now, opens: v.opens.length };
    if (!v.pace || !last.startsWith(v.words.join())) return;
    const { paces, rightMs, graceMs, holdMs, stands, micMs } = WORD_GAME.timer;
    const { clue, guess, first } = paces[v.pace];
    const most = Math.max(clue + first + micMs, guess) + (v.opens.length - opens) * (rightMs + stands.card) + stands.opening + stands.rung + graceMs + holdMs + 2 * WORD_GAME.walk.ms;
    if (now - since > most + 1000) check(false, `a part of a turn took ${Math.round((now - since) / 1000)} s`);
  }
  /** A pad is for the desks of its team, and its lines for whoever draws them. */
  private guardPad(v: View): void {
    if (!v.pad) return;
    if (v.you.role !== 'guesser' || v.you.team !== v.turn || (v.pad.strokes !== null) !== (v.pad.by === v.you.id)) check(false, `${this.name} (${v.you.role}) sees a pad that is not theirs`);
  }
  /** What must never be on this screen. */
  private guard(): void {
    const v = this.view;
    if (!v || v.over || v.you.role === 'narrator') return;
    const open = new Set(v.opens.map((o) => o.card));
    if (v.cards.some((owner, i) => owner !== null && !open.has(i)) || v.pose !== null) check(false, `${this.name} (${v.you.role}) knows a closed card`);
    this.guardPad(v);
  }
}

const elapsed = (): string => `${((performance.now() - began) / 1000).toFixed(0)} s`;
const began = performance.now();
const any = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

type Line = readonly (readonly [number, number])[];
const ring = (x: number, y: number, r: number): Line => Array.from({ length: 17 }, (_, i) => [Math.round(x + r * Math.cos((i * Math.PI) / 8)), Math.round(y + r * Math.sin((i * Math.PI) / 8))] as const);
/** What a bot draws: a sad face, a storm, a very wrong cross. */
const DRAWINGS: readonly (readonly Line[])[] = [
  [ring(50, 38, 28), [[40, 30], [40, 35]], [[60, 30], [60, 35]], [[38, 54], [44, 48], [50, 46], [56, 48], [62, 54]]],
  [[[22, 34], [28, 22], [42, 18], [54, 14], [68, 20], [78, 30], [74, 38], [24, 38], [22, 34]], [[52, 40], [42, 54], [54, 54], [44, 70]]],
  [[[26, 14], [48, 36], [74, 62]], [[74, 14], [52, 36], [26, 62]], [[86, 24], [86, 48]], [[86, 60]]],
];

if (values.room) await company(values.room);

const opened = await fetch(`${values.url}/words`, { method: 'POST', headers: { Origin: values.origin } });
const { room } = (await opened.json()) as { room: string };
check(opened.status === 200 && /^[0-9a-f]{64}$/.test(room), 'no room');
const answer = async (path: string, init: RequestInit): Promise<number> => (await fetch(`${values.url}${path}`, init)).status;
check((await answer('/words', { method: 'POST', headers: { Origin: 'https://example.com' } })) === 403, 'another origin may open rooms');
check((await answer(`/words/${'0'.repeat(64)}`, { headers: { Origin: values.origin } })) !== 101, 'an invented room exists');

const bots: Bot[] = [];
for (let i = 0; i < Number(values.players); i++) bots.push(await new Bot(`Bot ${i + 1}`).connect(room));
const owl = await new Bot('Baykuş').connect(room);
owl.say({ t: 'seat', to: 'owl' });
const pings = setInterval(() => { for (const b of [...bots, owl]) if (!b.closed) b.raw(PING); }, 10_000);
const inTeams = (): string => bots.map((b) => bots[0]!.room!.people.find((p) => p.id === b.id)?.seat).join();
/** The host pulls the lever, and somebody of each team takes its microphone. */
async function pull(): Promise<void> {
  const count = bots[0]!.room!.mix?.count ?? 0;
  bots[1]!.say({ t: 'mix' });
  bots[0]!.say({ t: 'mix' });
  await until('two teams', () => bots.every((b) => b.room!.mix?.count === count + 1 && b.room!.people.filter((p) => p.seat === 'blue' || p.seat === 'red').length === bots.length));
}
async function microphones(): Promise<void> {
  // With a microphone that hangs nothing starts
  const { no } = wire;
  bots[0]!.say({ t: 'start' });
  await until('a refusal', () => wire.no > no, 3);
  for (const team of ['blue', 'red'] as const) bots.find((b) => b.room!.people.some((p) => p.id === b.id && p.seat === team))?.say({ t: 'die' });
  await until('everything ready', () => bots.every((b) => b.room!.ready));
}

const lengths: number[] = [];
const rates: string[] = [];
let walked = 0;
let drawn = 0;
let ranOut = false;
for (let game = 1; game <= Number(values.games); game++) {
  const from = { ...wire };
  const start = performance.now();
  const before = bots[0]!.view?.words;
  const teams = inTeams();
  await pull();
  check(game === 1 || inTeams() !== teams, 'the same teams twice');
  await microphones();
  const pace: Pace | null = game % 2 === 0 || values.games === '1' ? (PACES.find((p) => p === values.pace) ?? null) : null;
  await glass(pace);
  bots[0]!.say({ t: 'start' });
  await until('the start', () => bots.every((b) => b.view !== null && b.view.words !== before && !b.view.over));
  if (game === 1) await misbehave();
  check(bots.every((b) => b.view!.pace === pace), 'another glass than the one on the stage');
  if (game === 2) await latecomer();
  let steps = 0;
  const first = owl.view!.turn;
  while (!bots[0]!.view!.over && steps++ < 600) {
    await wait(Number(values.pause));
    // Not the very first one, which has more time
    if (pace && !ranOut && owl.view!.phase === 'clue' && owl.view!.turn !== first) { ranOut = true; await runOut(); }
    await move();
    // Somebody's connection breaks, and they are back as the same person
    if (game === 2 && steps === 8) {
      const g = bots.find((b) => b.view!.you.role === 'guesser')!;
      const { id } = g;
      g.drop();
      await wait(500);
      await g.connect(room);
      await until('their place', () => g.view!.you.here && g.view!.you.role === 'guesser');
      check(g.id === id, 'came back as somebody else');
      console.log(`${elapsed()} somebody left and came back to their desk`);
    }
  }
  await until('the end', () => [...bots, owl].every((b) => b.view!.over !== null && b.room!.played.length === game), 5);
  check(owl.view!.cards.every((c) => c !== null), 'the key is not shown at the end');
  const last = bots[0]!.room!.played.at(-1)!;
  const seconds = (performance.now() - start) / 1000;
  lengths.push(last.ms);
  rates.push(`game ${game}: ${(last.ms / 1000).toFixed(0)} s by the server, ${last.winner ?? 'nobody'} (${last.why}), ${bots[0]!.view!.clues.length} clues; up ${((wire.bytesUp - from.bytesUp) / seconds * 60 / 1024).toFixed(1)} KB/min, down ${((wire.bytesDown - from.bytesDown) / seconds * 60 / 1024).toFixed(1)} KB/min for ${bots.length + 1} connections`);
  console.log(`${elapsed()} ${rates.at(-1)}`);
  check(new Set(bots.map((b) => JSON.stringify(b.view!.cards))).size === 1, 'not everybody sees the same end');
}
const texts = new Map([...bots, owl].map((b) => [b, b.heard.join('\n')]));
for (const [b, text] of texts) for (const other of texts.keys()) if (other !== b && text.includes(other.key!)) check(false, `${b.name} has heard the key of ${other.name}`);
clearInterval(pings);
for (const b of [...bots, owl]) b.drop();

async function move(): Promise<void> {
  const v = bots[0]!.view!;
  if (v.over) return;
  const team = bots.filter((b) => b.view!.you.team === v.turn);
  if (v.phase === 'clue' && team.some((b) => b.view!.pad?.by === null) && Math.random() < 0.8) return draw(team);
  if (v.phase === 'clue') return team.find((b) => b.view!.you.role === 'narrator')?.say({ t: 'clue', word: 'deneme', number: 2 });
  const desks = team.filter((b) => b.view!.you.role === 'guesser' && b.view!.you.here);
  if (!desks.length || v.walk) return;
  const closed = v.cards.flatMap((_, i) => (v.opens.some((o) => o.card === i) ? [] : [i]));
  // The narrator nods at good cards more often than not, as if the clue had worked
  const key = team.find((b) => b.view!.you.role === 'narrator')?.view!.cards;
  const good = closed.filter((i) => key?.[i] === v.turn);
  const at = any(good.length && Math.random() < 0.7 ? good : closed);
  if (Math.random() < 0.25 && desks.length > 1) {
    // Up from the desk, over to the board; one of the others throws a dart at them
    const clock = bots[0]!;
    any(desks).say({ t: 'walk', card: at });
    await until('the walk', () => clock.view!.walk !== null, 2).catch(() => {});
    if (!clock.view!.walk) return;
    walked++;
    if (Math.random() < 0.5) desks.find((b) => b.id !== clock.view!.walk!.by)!.say({ t: 'jab' });
    const { arrives } = clock.view!.walk;
    const opens = clock.view!.opens.length;
    await until('the arrival', () => clock.view!.walk === null, WORD_GAME.walk.ms / 1000 + 2);
    if (clock.view!.opens.length > opens) check(clock.offset + performance.now() >= arrives - 50, 'arrived too early');
    return;
  }
  for (const b of desks.slice(0, v.need)) b.say({ t: 'dart', on: at });
  await until('the darts', () => desks[0]!.view!.darts.filter((d) => d.on === at).length >= v.need, 2).catch(() => {});
  await press(desks[0]!, at);
  await wait(60);
  if (desks[0]!.view!.phase === 'guess' && desks[0]!.view!.turn === v.turn && Math.random() < 0.3) for (const b of desks.slice(0, v.need)) b.say({ t: 'dart', on: 'bell' });
}

/** One of them draws; in the middle of the first drawing their connection breaks, and they go on with what is there. */
async function draw(team: readonly Bot[]): Promise<void> {
  const b = any(team.filter((x) => x.view!.pad?.by === null));
  const papers = b.view!.papers.length;
  const lines = DRAWINGS[b.view!.pad!.opening % DRAWINGS.length]!;
  b.say({ t: 'pencil' });
  await until('the pen', () => b.view!.pad?.by === b.id, 3);
  b.say({ t: 'stroke', points: lines[0]! });
  await until('the first line', () => b.view!.pad!.strokes?.length === 1, 3);
  if (drawn === 0) {
    b.drop();
    await wait(300);
    await b.connect(room);
    await until('their own line again', () => JSON.stringify(b.view!.pad?.strokes) === JSON.stringify([lines[0]]), 3);
  }
  for (const points of lines.slice(1)) b.say({ t: 'stroke', points });
  b.say({ t: 'drawn' });
  await until('the paper for everybody', () => [...bots, owl].every((x) => x.view!.papers.length === papers + 1 && x.view!.pad === null), 3);
  for (const x of [...bots, owl]) check(JSON.stringify(x.view!.papers.at(-1)!.strokes) === JSON.stringify(lines), 'another drawing than the one that was drawn');
  const { opening } = b.view!.papers.at(-1)!;
  if (++drawn % 4 !== 2) return;
  const host = bots.find((x) => x.id === x.room!.host)!;
  const { no } = wire;
  bots.find((x) => x !== host)!.say({ t: 'tear', opening });
  await until('a refusal', () => wire.no > no, 3);
  host.say({ t: 'tear', opening });
  await until('the ready paper', () => [...bots, owl].every((x) => x.view!.papers.at(-1)!.strokes === null), 3);
}

/** Holds the button as a page does. In a timed game the room has to hear of it. */
async function press(b: Bot, on: number | 'bell'): Promise<void> {
  if (b.view!.clock) {
    b.say({ t: 'hold', on });
    await wait(WORD_GAME.timer.holdMs);
  }
  b.say(on === 'bell' ? { t: 'pass' } : { t: 'open', card: on });
}
/** Only whoever may start puts it on the stage; everybody sees it there. */
async function glass(pace: Pace | null): Promise<void> {
  const { no } = wire;
  owl.say({ t: 'pace', pace: 'slow' });
  await until('no glass from an owl', () => wire.no > no, 3);
  if (bots[0]!.room!.pace !== pace) bots[0]!.say({ t: 'pace', pace });
  await until('the glass', () => [...bots, owl].every((b) => b.room!.pace === pace), 3);
}
/** Nobody says a word until the sand is gone: the turn passes, and everybody hears that it was the clock. */
async function runOut(): Promise<void> {
  const { turn, rung, clock } = owl.view!;
  await until('the end of the sand', () => owl.view!.rung === rung + 1, clock!.full / 1000 + 20);
  const late = owl.offset + performance.now() - clock!.ends;
  check(late > 0 && late < WORD_GAME.timer.graceMs + 1500, `the room was ${Math.round(late)} ms late`);
  check([...bots, owl].every((b) => b.view!.turn !== turn), 'the turn has not passed');
  console.log(`${elapsed()} a turn has run out, ${Math.round(late)} ms after the last grain`);
}

/** A guest who tries things: nothing of it may change the game or tell them anything. */
async function misbehave(): Promise<void> {
  const state = (): string => JSON.stringify({ ...bots[0]!.view!, people: 0 });
  const before = state();
  const guest = await new Bot('Yaramaz').connect(room, false);
  for (const text of ['{"t":"start"}', 'x', '{"t":"open","card":1}']) guest.raw(text);
  await wait(200);
  check(guest.heard.length === 0, 'the server talks to strangers');
  await guest.connect(room);
  const tries: unknown[] = [{ t: 'open', card: 3 }, { t: 'dart', on: 3 }, { t: 'clue', word: 'KAR', number: 1 }, { t: 'pass' }, { t: 'walk', card: 2 }, { t: 'rival', card: 2 }, { t: 'mic', team: 'blue' }, { t: 'mic', team: 'red' }, { t: 'start' }, { t: 'mix' }, { t: 'seat', to: 'blue' }];
  const heard = guest.heard.length;
  for (const m of tries) guest.raw(JSON.stringify(m));
  await until('the refusals', () => guest.heard.length >= heard + tries.length, 3);
  check(guest.heard.slice(heard).every((t) => t === '{"t":"no"}'), 'a refusal says more than no');
  // This one does something: nobody gives them a chair when the turn changes
  guest.say({ t: 'sit', to: 'owl' });
  await until('the guest to watch', () => guest.room!.people.find((p) => p.id === guest.id)?.seat === 'owl', 3);
  for (let i = 0; i < 400 && !guest.closed; i++) guest.raw('{"t":"open","card":99}');
  await until('the line to be cut', () => guest.closed, 5);
  check(guest.bye === 'too-much', `cut for ${guest.bye}`);
  check(state() === before, 'the guest has changed the game');
  console.log(`${elapsed()} a guest with bad manners was sent away, and the game is the same`);
}

/** Who has only watched takes a chair, watches again, and has only that one from then on. */
async function latecomer(): Promise<void> {
  const v = (): View => owl.view!;
  const size = (team: 'blue' | 'red'): number => Object.values(v().people).filter((p) => p.here && p.role === 'guesser' && p.team === team).length;
  const team = size('blue') <= size('red') ? 'blue' : 'red';
  for (const to of [team, 'owl', team, 'owl'] as const) {
    owl.say({ t: 'sit', to });
    await until(`the way to ${to}`, () => v().you.role === (to === 'owl' ? 'owl' : 'guesser'), 3);
    check(v().you.team === team, 'another team');
  }
  const { no } = wire;
  owl.say({ t: 'sit', to: team === 'blue' ? 'red' : 'blue' });
  await until('no chair with the others', () => wire.no > no, 3);
  // Whoever tells has no way to the desks, not even with a line that breaks
  const teller = bots.find((b) => b.view!.you.role === 'narrator')!;
  const mine = teller.view!.you.team!;
  teller.drop();
  await until('the microphone to hang', () => !Object.values(v().people).some((p) => p.role === 'narrator' && p.team === mine), 3);
  await teller.connect(room);
  await until('them as an owl', () => teller.view!.you.here && teller.view!.you.role === 'owl' && teller.view!.cards.every((c) => c === null), 3);
  const refused = wire.no;
  for (const to of ['blue', 'red'] as const) teller.say({ t: 'sit', to });
  await until('two refusals', () => wire.no >= refused + 2, 3);
  teller.say({ t: 'mic', team: mine });
  await until('them to tell again', () => teller.view!.you.role === 'narrator', 3);
  console.log(`${elapsed()} somebody took a chair and went back to the owls; a narrator who came back got none`);
}

const minutes = (performance.now() - began) / 60_000;
console.log(`\n${lengths.length} games, ${minutes.toFixed(1)} minutes, ${walked} walks, ${drawn} drawings, ${wire.connections} connections`);
for (const line of rates) console.log(`  ${line}`);
console.log(`  in all: up ${wire.up} messages, ${(wire.bytesUp / 1024).toFixed(1)} KB; down ${wire.down}, ${(wire.bytesDown / 1024).toFixed(1)} KB; the largest ${wire.largest} bytes; ${wire.no} refusals`);
console.log(`  errors: ${errors.length}`);
process.exit(errors.length ? 1 : 0);

/** Bots for the people of a room: a desk or a microphone each, and then a game at their pace. */
async function company(room: string): Promise<never> {
  const WORDS = ['yolculuk', 'akşam', 'parlak', 'sessiz', 'uzak', 'sıcaklık', 'telaş', 'kalabalık', 'merak', 'uyku', 'bayram', 'gölge'];
  const mates: Bot[] = [];
  const roll = (from: number, to: number): number => from + Math.random() * (to - from);
  const seconds = (): number => performance.now() / 1000;
  /** When each bot, or each thing somebody may do, has its next turn. */
  const next = new Map<string, number>();
  /** True once every `wait` seconds or so; the first time after that long, too. */
  const due = (what: string, from: number, to: number): boolean => {
    const at = next.get(what);
    if (at !== undefined && seconds() < at) return false;
    next.set(what, seconds() + roll(from, to));
    return at !== undefined;
  };
  setInterval(() => { for (const b of mates) if (!b.closed) b.raw(PING); }, 10_000);
  for (let i = 0; i < Number(values.players); i++) {
    const b = await new Bot(`Bot ${i + 1}`, LOOKS[i % LOOKS.length]!).connect(room);
    mates.push(b);
    await sit(b);
  }
  console.log(`${mates.length} bots are in the room; start the game on your screen, stop them with Ctrl-C`);

  async function sit(b: Bot): Promise<void> {
    const crew = (team: 'blue' | 'red'): number => b.room!.people.filter((p) => p.here && p.seat === team).length;
    const team = crew('blue') <= crew('red') ? 'blue' : 'red';
    if (crew(team) > WORD_GAME.team.most) return;
    b.say({ t: 'seat', to: team });
    await until('a desk', () => b.room!.people.some((p) => p.id === b.id && p.seat === team), 3).catch(() => {});
    await wait(roll(150, 400));
  }

  async function between(): Promise<void> {
    next.forEach((_, what) => { if (!what.startsWith('mic:') && !what.startsWith('seat:')) next.delete(what); });
    for (const team of ['blue', 'red'] as const) {
      const mine = mates.filter((b) => !b.closed && b.room!.people.some((p) => p.id === b.id && p.seat === team));
      // A person has a moment to take it first; nothing starts as long as it hangs
      if (mine.length && mine[0]!.room!.mics[team] === null) { if (due(`mic:${team}`, 2, 3)) any(mine).say({ t: 'mic', team }); }
      else next.delete(`mic:${team}`);
    }
    for (const b of mates) {
      const me = b.room!.people.find((p) => p.id === b.id);
      if (me && me.seat !== 'blue' && me.seat !== 'red' && due(`seat:${b.id}`, 1, 2)) await sit(b);
    }
  }

  /** Bots of the team that draws leave the pen to a person for a moment, and now and then to nobody. */
  function scribble(): void {
    const b = mates.find((m) => m.view!.pad?.by === m.id) ?? mates.find((m) => m.view!.you.here && m.view!.pad?.by === null);
    const pad = b?.view!.pad;
    if (!b || !pad) return;
    const stamp = `${b.view!.words[0]}:${pad.opening}`;
    if (pad.by === null) { if (due(`pencil:${stamp}`, 2.5, 4) && Math.random() < 0.7) b.say({ t: 'pencil' }); return; }
    const lines = DRAWINGS[pad.opening % DRAWINGS.length]!;
    const next = lines[pad.strokes!.length];
    if (due(`stroke:${stamp}`, 0.4, 0.8)) b.say(next ? { t: 'stroke', points: next } : { t: 'drawn' });
  }

  function during(): void {
    scribble();
    const v = mates[0]!.view!;
    const turn = mates.filter((b) => b.view!.you.team === v.turn && b.view!.you.here);
    const teller = turn.find((b) => b.view!.you.role === 'narrator');
    const desks = turn.filter((b) => b.view!.you.role === 'guesser');
    const stamp = `${v.clues.length}:${v.turn}:${v.phase}`;
    if (v.phase === 'clue') { if (teller && due(`clue:${stamp}`, 5, 9)) teller.say({ t: 'clue', word: any(WORDS), number: 1 + Math.floor(Math.random() * 3) }); return; }
    const closed = v.words.map((_, i) => i).filter((i) => !v.opens.some((o) => o.card === i));
    if (v.phase === 'rival') {
      const theirs = closed.filter((i) => teller?.view!.cards[i] === v.rival);
      if (teller && theirs.length && due(`rival:${stamp}`, 4, 7)) teller.say({ t: 'rival', card: any(theirs) });
      return;
    }
    if (v.walk) {
      const walker = mates.find((b) => b.id === v.walk!.by);
      if (walker && v.jabs.length && due(`duck:${v.walk.since}`, 0.1, 0.4)) walker.say({ t: 'duck' });
      const thrower = desks.filter((b) => b.id !== v.walk!.by);
      if (thrower.length && due(`jab:${v.walk.since}`, 0.8, 1.8) && Math.random() < 0.5) any(thrower).say({ t: 'jab' });
      return;
    }
    if (!desks.length) return;
    // The narrator nods at good cards more often than not, as if the clue had worked
    const good = closed.filter((i) => teller?.view!.cards[i] === v.turn);
    // As many cards as the clue said: they would rather ring
    const stop = v.used > 0 && v.used >= v.clue!.number;
    const pointed = [...new Set(v.darts.map((d) => d.on))];
    const ready = pointed.find((on) => v.darts.filter((d) => d.on === on).length >= v.need);
    if (ready !== undefined) {
      if (due(`open:${stamp}:${ready}:${v.used}`, 2.5, 4.5)) void press(any(desks), ready);
      return;
    }
    for (const b of desks) {
      if (!due(`bot:${b.id}:${stamp}:${v.used}`, 2.5, 6)) continue;
      const own = v.darts.filter((d) => d.by === b.id).map((d) => d.on);
      const others = pointed.filter((on) => !own.includes(on));
      if (stop) { if (!own.includes('bell')) b.say({ t: 'dart', on: 'bell' }); }
      // Now and then one of them cannot wait and walks
      else if (Math.random() < Number(values.walks)) b.say({ t: 'walk', card: any(good.length && Math.random() < 0.5 ? good : closed) });
      // What a colleague points at gets support; otherwise a word of their own
      else if (others.length && Math.random() < 0.7) b.say({ t: 'dart', on: any(others) });
      else if (!own.length && closed.length) b.say({ t: 'dart', on: any(good.length && Math.random() < 0.65 ? good : closed) });
    }
  }

  for (;;) {
    await wait(250);
    for (const b of mates) {
      if (!b.closed) continue;
      if (b.bye !== null) { console.log(`${b.name} was sent away: ${b.bye}`); process.exit(1); }
      await b.connect(room);
    }
    if (mates[0]!.room!.phase === 'game' && mates[0]!.view && !mates[0]!.view.over) during();
    else await between();
  }
}

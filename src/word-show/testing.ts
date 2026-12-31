/** For tests only: people around a real room, each with what the model makes of the messages. */
import { WORDS } from '../content/word-list';
import { createRng } from '../engine/rng';
import { WordHost, type Connection } from '../word-game/host';
import { WORD_PROTOCOL, decodeServer, encodeClient, type ClientMessage } from '../word-game/protocol';
import type { Owner, Team } from '../word-game/rules';
import { EMPTY, asked, receive, type Client, type Happened } from './model';

export class Seat implements Connection {
  client: Client = EMPTY;
  readonly happened: Happened[] = [];
  /** Everything that came over the line, as text. */
  readonly heard: string[] = [];
  /** Messages that have not been handed to the model yet. */
  held: string[] = [];
  holding = false;
  constructor(private readonly clock: () => number) {}
  send(text: string): void {
    this.heard.push(text);
    if (this.holding) this.held.push(text);
    else this.hear(text);
  }
  close(): void {}
  hear(text: string): void {
    const message = decodeServer(text);
    if (!message) return;
    const [client, happened] = receive(this.client, message, this.clock());
    this.client = client;
    this.happened.push(...happened);
  }
  release(): void {
    this.holding = false;
    for (const text of this.held.splice(0)) this.hear(text);
  }
  take(): readonly Happened[] {
    return this.happened.splice(0);
  }
}

export function room(people: number) {
  let now = 1000;
  let keys = 0;
  const roll = createRng(7);
  const host = new WordHost<Seat>({ list: WORDS, roll, seeds: () => ({ words: 5, key: [11, 12, 13, 14] }), newKey: () => `key-number-${++keys}` }, now);
  const seats = Array.from({ length: people }, (_, i) => {
    const seat = new Seat(() => now);
    host.open(seat, now);
    host.message(seat, encodeClient({ t: 'hello', v: WORD_PROTOCOL, name: `N${i + 1}`, look: 'blue', key: null }), now);
    return seat;
  });
  const say = (seat: Seat, message: ClientMessage, after = 1500): void => {
    now += after;
    host.message(seat, encodeClient(message), now);
  };
  /** As the screen does it: noted in the model first, then sent. */
  const ask = (seat: Seat, message: ClientMessage): readonly Happened[] => {
    const [client, happened] = asked(seat.client, message, now);
    seat.client = client;
    say(seat, message);
    return happened;
  };
  const wait = (ms: number): void => {
    now += ms;
    host.tick(now);
  };
  return { host, seats, say, ask, wait, now: () => now };
}

/** Three a side, started. Blue is told by the first, red by the fourth. */
export function game() {
  const r = room(8);
  const [a, b, c, d, e, f, owl] = r.seats;
  for (const s of [a, b, c]) r.say(s!, { t: 'seat', to: 'blue' });
  for (const s of [d, e, f]) r.say(s!, { t: 'seat', to: 'red' });
  r.say(owl!, { t: 'seat', to: 'owl' });
  r.say(a!, { t: 'mic', team: 'blue' });
  r.say(d!, { t: 'mic', team: 'red' });
  r.say(a!, { t: 'start' });
  const view = a!.client.view!;
  const teams = (team: Team) => ({ teller: team === 'blue' ? a! : d!, desks: team === 'blue' ? [b!, c!] : [e!, f!] });
  const on = teams(view.turn);
  const off = teams(view.turn === 'blue' ? 'red' : 'blue');
  const card = (owner: Owner, skip = 0): number => on.teller.client.view!.cards.map((o, i) => (o === owner && !on.teller.client.view!.opens.some((x) => x.card === i) ? i : -1)).filter((i) => i >= 0)[skip]!;
  return { ...r, on, off, owl: owl!, all: r.seats.slice(0, 7), card };
}

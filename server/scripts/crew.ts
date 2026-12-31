/**
 * What a building full of co-workers costs the server, without a server: one real player and as many
 * co-workers as given, stepped like the Durable Object steps them, on this machine's clock.
 *
 *   npm run crew -- --people 20 --rounds 3 --nights 3
 */
import { parseArgs } from 'node:util';
import { TeamBot } from '../../src/team/bot';
import { TEAM } from '../../src/team/config';
import { RoomHost, type Connection } from '../../src/team/host';
import { decodeServer, encodeClient } from '../../src/team/protocol';
import type { Transport } from '../../src/team/transport';

const { values } = parseArgs({ options: { people: { type: 'string', default: '20' }, rounds: { type: 'string', default: '3' }, nights: { type: 'string', default: '3' } } });

let now = 0;
let keys = 0;
let down = 0;
let bytes = 0;
const host = new RoomHost({ seed: 7, newKey: () => `test-key-${++keys}`, today: () => 8 }, now);
let up = 0;
const transport: Transport = { send: (m) => { up += 1; timed(() => host.message(line, encodeClient(m), now)); }, onMessage: () => {}, onClose: () => {}, close: () => {} };
const line: Connection = {
  send: (text) => {
    down += 1;
    bytes += text.length;
    const message = decodeServer(text);
    if (message) transport.onMessage(message);
  },
  close: () => {},
};
/** Milliseconds of work, by the call that did it. */
let spent: number[] = [];
function timed(work: () => void): void {
  const from = performance.now();
  work();
  // What the object does after every call (`settle` in room-object.ts)
  for (const seat of host.save()?.values() ?? []) JSON.stringify(seat);
  host.persist(() => {});
  spent.push(performance.now() - from);
}
host.open(line, now);
const player = new TeamBot(transport, 'Tek', false, undefined, 1, 'a'.repeat(32));

/** More than the board offers: the most a building could ever hold. */
const room = (host as unknown as { room: { crew: number; muster: () => void } }).room;
room.crew = Number(values.people);
room.muster();

function run(done: () => boolean): number {
  const from = now;
  while (!done()) {
    now += TEAM.stepMs;
    player.think(TEAM.stepMs / 1000);
    timed(() => host.tick(now));
  }
  return (now - from) / 1000;
}
function report(what: string, seconds: number): void {
  const sorted = [...spent].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const at = (share: number): string => (sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0).toFixed(2);
  console.log(`${what}: ${seconds.toFixed(0)} s, ${sorted.length} calls, ${sum.toFixed(0)} ms of work in all; one call ${(sum / sorted.length).toFixed(3)} ms on average, 99% under ${at(0.99)} ms, the longest ${at(1)} ms; ${up} messages in, ${down} out (${(bytes / 1024).toFixed(0)} KB)`);
  spent = [];
  up = down = bytes = 0;
}

for (let round = 1; round <= Number(values.rounds); round++) {
  const until = now + 90_000;
  report(`lobby ${round}`, run(() => now >= until));
  player.start(Number(values.nights));
  report(`round ${round}`, run(() => host.phase === 'end'));
  player.again();
}
process.exit(0);

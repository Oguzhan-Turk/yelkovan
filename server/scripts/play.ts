/**
 * Plays whole games against a running server with real WebSockets and counts what goes
 * over the wire. Start `npm run dev` first, then for example:
 *
 *   npm run play -- --players 15 --cats 0 --games 2 --nights 3 --lobby 45
 */
import { parseArgs } from 'node:util';
import { TeamBot } from '../../src/team/bot';
import { TEAM } from '../../src/team/config';
import { decodeServer, encodeClient, PING, PONG } from '../../src/team/protocol';
import type { Transport } from '../../src/team/transport';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:8788' },
    origin: { type: 'string', default: 'http://localhost:5173' },
    players: { type: 'string', default: '15' },
    cats: { type: 'string', default: '0' },
    games: { type: 'string', default: '1' },
    nights: { type: 'string', default: '3' },
    /** Seconds everybody walks around before each game. */
    lobby: { type: 'string', default: '20' },
    /** Seconds nobody does anything at all before the first game, to let the room fall asleep. */
    sleep: { type: 'string', default: '0' },
    /** Without the hidden cats ("Kedi kim?"); `--cats` are those who watch. */
    plain: { type: 'boolean', default: false },
  },
});
const count = (key: 'players' | 'cats' | 'games' | 'nights' | 'lobby' | 'sleep'): number => Number(values[key]);

const wire = { up: 0, bytesUp: 0, pings: 0, down: 0, bytesDown: 0, connections: 0 };
const kinds = new Map<string, number>();
/** Milliseconds between two snapshots of one client. */
const gaps: number[] = [];
/** The same with the second it ended in, to see whether everybody waited at once. */
const waits: { readonly at: number; readonly ms: number }[] = [];
/** How late this script itself was: what it cannot keep up with is not the server's fault. */
let ownDelay = 0;

function socketTo(room: string, watch = false): Promise<{ transport: Transport; socket: WebSocket }> {
  // Node's WebSocket takes headers, which the type of the browser's does not know.
  const socket = new WebSocket(`${values.url.replace('http', 'ws')}/rooms/${room}`, { headers: { Origin: values.origin } } as never);
  wire.connections += 1;
  const transport: Transport = {
    onMessage: () => {},
    onClose: () => {},
    send: (message) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      const text = encodeClient(message);
      wire.up += 1;
      wire.bytesUp += text.length;
      kinds.set(message.t, (kinds.get(message.t) ?? 0) + 1);
      socket.send(text);
    },
    close: () => socket.close(),
  };
  let snapshotAt = 0;
  socket.onmessage = ({ data }) => {
    if (data === PONG) return;
    wire.down += 1;
    wire.bytesDown += (data as string).length;
    const message = decodeServer(data);
    if (!message) throw new Error(`Unreadable: ${String(data).slice(0, 80)}`);
    if (message.t === 's' && wire.connections > 0 && !watch) {
      const now = performance.now();
      // Also when nothing happens a running game says so once a second.
      if (snapshotAt > 0 && running) {
        gaps.push(now - snapshotAt);
        if (now - snapshotAt > 1500) waits.push({ at: Math.round((now - began) / 1000), ms: now - snapshotAt });
      }
      snapshotAt = now;
    }
    transport.onMessage(message);
  };
  const ping = setInterval(() => {
    if (socket.readyState !== WebSocket.OPEN) return;
    wire.pings += 1;
    socket.send(PING);
  }, 10_000);
  socket.onclose = ({ code, reason }) => {
    clearInterval(ping);
    if (code !== 1000 && code !== 1005) console.log(`closed: ${code} ${reason}`);
    transport.onClose(null);
  };
  return new Promise((resolve, reject) => {
    socket.onopen = () => resolve({ transport, socket });
    socket.onerror = () => reject(new Error('No connection'));
  });
}

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
async function until(what: string, done: () => boolean, seconds: number): Promise<void> {
  const end = performance.now() + seconds * 1000;
  while (!done()) {
    if (performance.now() > end) throw new Error(`Gave up waiting for: ${what}`);
    await pause(50);
  }
}

let running = false;
const began = performance.now();
/** The secret id of a bot's profile, a new one every time. */
const newId = (): string => crypto.randomUUID().replaceAll('-', '');
const ownerId = newId();
const opened = await fetch(`${values.url}/rooms`, { method: 'POST', body: JSON.stringify({ who: ownerId }), headers: { Origin: values.origin } });
const { room } = (await opened.json()) as { room: string };
const elapsed = (): string => `${((performance.now() - began) / 1000).toFixed(0)}s`;

const bots: TeamBot[] = [];
for (let i = 0; i < count('players') + count('cats'); i++) {
  const cat = i >= count('players');
  bots.push(new TeamBot((await socketTo(room, cat)).transport, `Bot ${i + 1}`, cat, undefined, i, i === 0 ? ownerId : newId()));
}
await until('everybody inside', () => bots.every((b) => b.people.length === bots.length), 10);
console.log(`${elapsed()} everybody is in the lobby`);
if (count('sleep') > 0) {
  await pause(count('sleep') * 1000);
  console.log(`${elapsed()} back after a quiet while`);
}

if (values.plain) bots[0]!.cats(false);

let last = performance.now();
const loop = setInterval(() => {
  const now = performance.now();
  const seconds = Math.min(0.25, (now - last) / 1000);
  ownDelay = Math.max(ownDelay, now - last - TEAM.stepMs);
  last = now;
  for (const bot of bots) bot.think(seconds);
}, TEAM.stepMs);

const reports: string[] = [];
const measure = (name: string, from: typeof wire, start: number): void => {
  const seconds = (performance.now() - start) / 1000;
  const rate = (key: 'up' | 'down' | 'bytesUp' | 'bytesDown'): number => (wire[key] - from[key]) / seconds;
  reports.push(
    `${name}: ${seconds.toFixed(0)} s, in ${rate('up').toFixed(1)}/s (${(rate('bytesUp') / 1024).toFixed(1)} KB/s), ` +
      `out ${rate('down').toFixed(1)}/s (${(rate('bytesDown') / 1024).toFixed(1)} KB/s)`,
  );
};

for (let game = 1; game <= count('games'); game++) {
  // Bots do not stroll, so people do it for them: back and forth, about half of the time.
  let from = { ...wire };
  let start = performance.now();
  for (let step = 0; step < count('lobby') * 8; step++) {
    bots.forEach((_, i) => {
      if (Math.floor(step / 16 + i) % 2 === 0) transportOf(i).send({ t: 'move', x: 50 + 30 * Math.sin(step / 10 + i), y: 60, w: step % 16 !== 15 });
    });
    await pause(TEAM.stepMs);
  }
  measure(`lobby ${game}`, from, start);

  from = { ...wire };
  start = performance.now();
  for (const bot of bots) bot.end = null;
  bots[0]!.start(count('nights'));
  await until('the first night', () => bots[0]!.phase === 'night', 30);
  console.log(`${elapsed()} game ${game} is running`);
  running = true;
  if (game === 1) {
    await pause(20_000);
    const gone = bots[2]!;
    const id = gone.id;
    gone.disconnect();
    await pause(5_000);
    gone.connect((await socketTo(room)).transport);
    await until('the return', () => gone.me?.here === true && gone.id === id, 5);
    console.log(`${elapsed()} one player left and came back as the same person`);
  }
  await until('the end', () => bots.every((b) => b.end !== null), 900);
  running = false;
  measure(`game ${game}`, from, start);
  console.log(`${elapsed()} game ${game} is over: ${JSON.stringify(bots[0]!.end!.floors)}`);
  const nights = bots[0]!.end!.people.reduce((sum, { numbers: n }) => ({ paws: sum.paws + (n?.paws ?? 0), caught: sum.caught + (n?.caught ?? 0), slandered: sum.slandered + (n?.slandered ?? 0) }), { paws: 0, caught: 0, slandered: 0 });
  console.log(`  hidden cats: ${nights.paws} got away, ${nights.caught} caught, ${nights.slandered} people blamed for nothing`);
  if (game < count('games')) {
    await pause(5_000);
    bots[0]!.again();
    await until('the lobby', () => bots[0]!.phase === 'lobby', 5);
  }
}
clearInterval(loop);
for (const bot of bots) bot.disconnect();

function transportOf(index: number): Transport {
  return (bots[index] as unknown as { transport: Transport }).transport;
}

const minutes = (performance.now() - began) / 60_000;
const incoming = wire.up + wire.pings;
const requests = wire.connections + 1 + incoming / 20;
const gbSeconds = minutes * 60 * 0.128;
gaps.sort((a, b) => a - b);
const at = (share: number): string => gaps[Math.floor(gaps.length * share)]!.toFixed(0);
console.log(`\n${bots.length} connections, ${minutes.toFixed(1)} minutes`);
for (const line of reports) console.log(`  ${line}`);
console.log(`  incoming by kind: ${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')}, ping ${wire.pings}`);
console.log(`  between snapshots: median ${at(0.5)} ms, 95% ${at(0.95)} ms, 99% ${at(0.99)} ms, longest ${gaps.at(-1)!.toFixed(0)} ms (this script was at most ${ownDelay.toFixed(0)} ms late)`);
const stalls = new Map<number, number>();
for (const { at: second, ms } of waits) stalls.set(second, Math.max(stalls.get(second) ?? 0, ms));
if (stalls.size > 0) console.log(`  waits over 1.5 s: ${[...stalls].map(([second, ms]) => `${(ms / 1000).toFixed(1)} s at ${second}s`).join(', ')}`);
console.log(`  billable: ${incoming} messages / 20 + ${wire.connections + 1} = ${requests.toFixed(0)} requests (${(requests / 1000).toFixed(2)}% of 100,000 a day)`);
console.log(`  duration: at most ${gbSeconds.toFixed(0)} GB-s (${((gbSeconds / 13_000) * 100).toFixed(2)}% of 13,000 a day)`);
await pause(500);
process.exit(0);

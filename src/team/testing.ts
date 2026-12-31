import { TeamBot, type TeamBotSkill } from './bot';
import { TEAM } from './config';
import { RoomHost, type HostOptions } from './host';
import type { ClientMessage, FinalFloor } from './protocol';
import { MemoryNetwork, type MemoryTransport } from './transport';

/** Test helper: the secret id of somebody's profile. */
export const testId = (n: number): string => n.toString(16).padStart(32, '0');

/** Test helper: what the host sends to begin a round; then the lift counts for `COUNT_MS`. */
export const calling = (nights: number): readonly ClientMessage[] => [{ t: 'dial', game: 'night', nights }, { t: 'call', on: true }];
export const COUNT_MS = TEAM.lift.countMs;

/** Test helper: a room full of bots on an in-memory network. */
export class Party {
  readonly network: MemoryNetwork;
  readonly bots: TeamBot[] = [];
  readonly transports: MemoryTransport[] = [];
  host!: RoomHost;

  constructor(
    private readonly seed: number,
    players: number,
    cats = 0,
    /** One for everybody, or one for each by number. */
    private readonly skill?: TeamBotSkill | ((index: number) => TeamBotSkill),
    options: Pick<HostOptions, 'record' | 'today'> = {},
  ) {
    let keys = 0;
    this.network = new MemoryNetwork((now) => (this.host = new RoomHost({ seed, newKey: () => `test-key-${++keys}`, ...options }, now)));
    for (let i = 0; i < players + cats; i++) this.add(i >= players);
  }

  add(watch = false): TeamBot {
    const n = this.bots.length;
    const transport = this.network.connect();
    const bot = new TeamBot(transport, `${watch ? 'Kedi' : 'Oyuncu'} ${n + 1}`, watch, typeof this.skill === 'function' ? this.skill(n) : this.skill, this.seed * 100 + n, testId(n + 1));
    this.bots.push(bot);
    this.transports.push(transport);
    return bot;
  }

  /** Runs until the condition holds; `each` is called before every step. */
  until(done: () => boolean, each: () => void = () => {}, maxSeconds = 1200): void {
    for (let ms = 0; !done(); ms += TEAM.stepMs) {
      if (ms > maxSeconds * 1000) throw new Error(`Still waiting after ${maxSeconds} seconds, in ${this.host.phase}`);
      each();
      for (const bot of this.bots) bot.think(TEAM.stepMs / 1000);
      this.network.advance(TEAM.stepMs);
    }
  }

  /** The first one calls co-workers, until there are this many people in all. */
  call(size: number): void {
    this.transports[0]!.send({ t: 'crew', n: size });
  }

  /** A whole game; the first bot is the host. */
  play(nights: number): readonly FinalFloor[] {
    this.bots[0]!.start(nights);
    this.until(() => this.host.phase === 'end');
    return this.bots[0]!.end!.floors;
  }
}

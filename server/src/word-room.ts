import { DurableObject } from 'cloudflare:workers';
import type { Studio } from '../../src/team/lift';
import type { Answer } from '../../src/team/studio';
import { WORDS } from '../../src/content/word-list';
import { Courier, type Kept } from '../../src/word-game/courier';
import { WordHost, type Connection } from '../../src/word-game/host';
import { LOCAL, type Env, type Guests, type RoomObject } from './room-object';

/** Header by which the worker says whose studio this is: the id of the building, or nothing. */
export const BUILDING = 'X-Building';

export interface WordEnv extends Env {
  readonly WORDS: DurableObjectNamespace<WordRoomObject>;
}

class Line implements Connection {
  constructor(private readonly socket: WebSocket) {}
  backlog(): number {
    return this.socket.bufferedAmount;
  }
  send(text: string): void {
    this.socket.send(text);
  }
  close(code: number, reason: string): void {
    this.socket.close(code, reason);
  }
}

/** What the studio keeps while games of it have not reached the building: ids and tallies, no word and no key. */
interface Waiting {
  readonly building: string;
  readonly kept: readonly Kept[];
}
const WAITING = 'waiting';
/** So often a studio nobody is in wakes up to deliver them. */
const WAKE_MS = 10 * 60_000;

const randomNumbers = (n: number): number[] => [...crypto.getRandomValues(new Uint32Array(n))];

/**
 * One room of the word game: joins sockets and one timer to a `WordHost`, which decides everything. It lives in memory and
 * writes nothing down but the results its building has not got yet. The sockets are accepted the plain way, not for hibernation, so the object stays awake as long as
 * anybody is connected; the host cuts silent lines and closes an idle room. A new version of the server ends its games.
 *
 * The studio of a building goes by that building's id. When a game is over it hands the tally over itself, from object to
 * object, so nothing a browser says can get into the record. A tally that waits for its building is in the store until it
 * has arrived, and an alarm sees to it when everybody has left.
 *
 * What the seeds give is the secret of the game: they are drawn here, go straight into the rules, and are never logged.
 */
export class WordRoomObject extends DurableObject<WordEnv> {
  private host: WordHost<Line> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** The building this is the studio of; null for a room of its own. */
  private building: string | null = null;
  /** Whether anything is in the store. */
  private waits = false;
  private readonly courier = new Courier({
    // The types of a call between objects turn tuples into plain lists
    ask: async (errand) => (await this.home().studio({ errand, people: this.host?.visitors ?? [], evening: this.host?.evening ?? null, live: this.presence().live })) as Answer | null,
    tell: (errand, answer) => this.run((host, now) => host.hear(errand, answer, now)),
    later: (act, ms) => void setTimeout(act, ms),
    store: (kept) => this.store(kept),
  });

  constructor(ctx: DurableObjectState, env: WordEnv) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      const waiting = await ctx.storage.get<Waiting>(WAITING);
      if (!waiting) return;
      this.building = waiting.building;
      this.waits = true;
      this.courier.restore(waiting.kept);
    });
  }

  /** Written in the order it is called in; a writing that fails is made up for by the next one, and the game goes on. */
  private store(kept: readonly Kept[]): void {
    const { storage } = this.ctx;
    const written = kept.length > 0
      ? [storage.put<Waiting>(WAITING, { building: this.building!, kept }), storage.setAlarm(Date.now() + WAKE_MS)]
      : [storage.delete(WAITING), storage.deleteAlarm()];
    this.waits = kept.length > 0;
    Promise.all(written).catch((error: unknown) => console.error('results not stored', String(error)));
  }
  override async alarm(): Promise<void> {
    await this.courier.nudge();
    if (this.waits) await this.ctx.storage.setAlarm(Date.now() + WAKE_MS);
  }

  private home(): DurableObjectStub<RoomObject> {
    return this.env.ROOMS.get(this.env.ROOMS.idFromString(this.building!));
  }
  /** For the rest of the building, and for no client. */
  whoIsHere(): string[] {
    return (this.host?.visitors ?? []).flatMap(({ who, former = [] }) => [who, ...former]);
  }

  /** For whoever looks up at the building: the same, with who they are, which only the building may hear. */
  guests(): Guests {
    return { people: [...(this.host?.visitors ?? [])], live: this.presence().live };
  }

  /** For the lamp by the lift downstairs. */
  presence(): Studio {
    const n = this.host?.visitors.length ?? 0;
    return { n, live: n > 0 && this.host!.isPlaying };
  }

  override fetch(request: Request): Response {
    this.building ??= request.headers.get(BUILDING) || null;
    const { 0: client, 1: server } = new WebSocketPair();
    server.accept();
    const line = new Line(server);
    const gone = (): void => this.run((host, now) => host.close(line, now));
    server.addEventListener('message', ({ data }) => this.run((host, now) => host.message(line, data, now)));
    server.addEventListener('close', gone);
    server.addEventListener('error', gone);
    this.host ??= new WordHost<Line>({
      list: WORDS,
      roll: () => randomNumbers(1)[0]! / 2 ** 32,
      seeds: () => ({ words: randomNumbers(1)[0]!, key: randomNumbers(4) }),
      newKey: () => crypto.randomUUID(),
      ...(this.building ? { building: (errand) => this.courier.send(errand) } : {}),
      local: LOCAL.has(new URL(request.url).hostname),
    }, Date.now());
    this.run((host, now) => host.open(line, now));
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Whatever happens, the timer is set anew for the next moment somebody waits for. */
  private run(what: (host: WordHost<Line>, now: number) => void): void {
    if (!this.host) return;
    what(this.host, Date.now());
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (this.host.closed) this.host = null;
    else this.timer = setTimeout(() => this.run((host, now) => host.tick(now)), this.host.wait);
  }
}

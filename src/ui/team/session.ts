import { PROTOCOL, toSign, type Appearance, type ClientMessage, type ServerMessage } from '../../team/protocol';
import type { Transport } from '../../team/transport';
import type { Farewell } from '../../team/words';
import { readServer } from './wire';

/** Waits between two attempts; the last one is repeated. */
const BACKOFF_MS = [500, 1000, 2000, 4000, 8000];
/** The room's clock is taken over at once when it runs ahead of ours, and slowly when it lags. */
const LAG_SHARE = 0.05;
/** Right after a welcome little is known about the line yet: then it follows quickly both ways. */
const FRESH_MS = 2_000;
/** A line that did not even last this long will hardly do better at once. */
const HELD_MS = 10_000;
const FRESH_SHARE = 0.4;

export type Link =
  | { readonly state: 'connecting' }
  | { readonly state: 'open' }
  /** The line broke; trying again on its own. `tries` since the last good one. */
  | { readonly state: 'lost'; readonly tries: number }
  /** The server has said goodbye: only the player can start over. */
  | { readonly state: 'gone'; readonly why: Farewell };

export interface Hello extends Appearance {
  readonly name: string;
  readonly watch: boolean;
  /** Does not want to be the hidden cat. */
  readonly shy?: boolean;
  /** The secret id of the profile. */
  readonly who?: string;
  /** Ids it had before. */
  readonly former?: readonly string[];
}

export interface SessionOptions {
  readonly connect: () => Transport;
  readonly hello: Hello;
  /** Local time in milliseconds. */
  readonly clock: () => number;
  /** 0..1, spreads out the attempts of a whole team that lost the server together. */
  readonly random: () => number;
  /** The secret that makes somebody the same person again; kept for as long as the tab. */
  readonly loadKey: () => string | null;
  readonly saveKey: (key: string) => void;
  readonly onMessage: (message: ServerMessage) => void;
  readonly onLink: (link: Link) => void;
  /** Nobody sees the page, and its timers may come a minute late. */
  readonly hidden?: () => boolean;
}

/**
 * Somebody's place in a room, over as many connections as it takes. Says hello, keeps the
 * key, comes back on its own after a break, and knows what time it is in the room.
 */
export class Session {
  link: Link = { state: 'connecting' };
  private transport: Transport | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private tries = 0;
  private offset: number | null = null;
  private slow = 1;
  private welcomedAt = -Infinity;
  private hello: Hello;
  private ended = false;
  private heardAt = -Infinity;

  constructor(private readonly options: SessionOptions) {
    this.hello = options.hello;
  }

  /** Our clock, at the pace of the room's. */
  private get local(): number {
    return this.options.clock() * this.slow;
  }

  /** The room's clock right now. */
  get now(): number {
    return this.local + (this.offset ?? 0);
  }

  /** The player wants to be a cat, not just has to be one for now. */
  get watching(): boolean {
    return this.hello.watch;
  }

  start(): void {
    this.dial();
  }

  send(message: ClientMessage): void {
    if (message.t === 'look') {
      const { t: _, ...appearance } = message;
      const { name, watch, shy, who, former } = this.hello;
      this.hello = { name, watch, ...(shy ? { shy } : {}), ...(who ? { who } : {}), ...(former ? { former } : {}), ...appearance };
    }
    if (message.t === 'role') this.hello = { ...this.hello, watch: message.watch };
    if (message.t === 'shy') this.hello = { ...this.hello, shy: message.on };
    // Owls hoot; the buttons still say otherwise
    if (this.link.state === 'open') this.transport?.send(message.t === 'emote' ? { ...message, k: toSign(message.k) } : message);
  }

  /**
   * The network is back, or somebody looks at the page again: no reason to wait any longer. A line that looked
   * open is asked, and has the time to answer: nobody has listened to it for a while.
   */
  hurry(): void {
    if (this.link.state === 'lost' && this.timer !== null) return this.dial();
    if (this.link.state !== 'open') return;
    if (this.transport?.wake?.()) this.heardAt = this.options.clock();
  }

  /**
   * While a game runs, the room says something every second. Silence for longer than `limit`
   * means the line is dead, even if nobody has told the browser yet.
   */
  checkPulse(limit: number): void {
    if (this.link.state !== 'open' || this.options.clock() - this.heardAt < limit) return;
    this.hangUp();
    this.retry();
  }

  /** Starts over after a goodbye. */
  again(hello: Partial<Hello> = {}): void {
    if (this.ended) return;
    this.hello = { ...this.hello, ...hello };
    this.tries = 0;
    this.dial();
  }

  close(): void {
    this.ended = true;
    this.hangUp();
  }

  private hangUp(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const { transport } = this;
    this.transport = null;
    if (!transport) return;
    transport.onMessage = () => {};
    transport.onClose = () => {};
    transport.close();
  }

  private dial(): void {
    if (this.ended) return;
    this.hangUp();
    if (this.tries === 0) this.setLink({ state: 'connecting' });
    let transport: Transport;
    try {
      transport = this.options.connect();
    } catch {
      return this.retry();
    }
    this.transport = transport;
    transport.onMessage = (raw) => {
      if (transport === this.transport) this.listen(raw);
    };
    transport.onClose = (why) => {
      if (transport !== this.transport) return;
      this.transport = null;
      if (why) this.setLink({ state: 'gone', why });
      else this.retry();
    };
    transport.send({ t: 'hello', v: PROTOCOL, ...this.hello, key: this.options.loadKey() });
  }

  private retry(): void {
    if (this.ended) return;
    const wait = BACKOFF_MS[Math.min(this.tries, BACKOFF_MS.length - 1)]! * (0.7 + 0.6 * this.options.random());
    this.tries += 1;
    this.setLink({ state: 'lost', tries: this.tries });
    const held = this.options.clock() - this.welcomedAt >= HELD_MS;
    // Unseen, even half a second may last a minute, and by then the room has let them go
    this.timer = setTimeout(() => this.dial(), wait);
    if (this.tries === 1 && held && this.options.hidden?.()) this.dial();
  }

  private listen(raw: unknown): void {
    const message = readServer(raw);
    this.heardAt = this.options.clock();
    if (!message) return;
    if (message.t === 'welcome') {
      // The room may have stood still while nobody was connected: what we knew about its clock is void.
      this.offset = null;
      this.slow = message.slow ?? 1;
      this.welcomedAt = this.heardAt;
      this.setClock(message.now);
      this.options.saveKey(message.key);
      this.tries = 0;
      this.setLink({ state: 'open' });
    } else if ('now' in message) this.setClock(message.now);
    this.options.onMessage(message);
  }

  /** The message with the least delay is the best clock, so ahead counts at once and behind only slowly. */
  private setClock(now: number): void {
    const { local } = this;
    const offset = now - local;
    const share = this.options.clock() - this.welcomedAt < FRESH_MS ? FRESH_SHARE : LAG_SHARE;
    this.offset = this.offset === null || offset > this.offset ? offset : this.offset + (offset - this.offset) * share;
  }

  private setLink(link: Link): void {
    this.link = link;
    this.options.onLink(link);
  }
}

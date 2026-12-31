import type { Connection, RoomHost } from './host';
import { decodeServer, encodeClient, type ClientMessage, type ServerMessage } from './protocol';
import type { Farewell } from './words';

/**
 * The client's end of a connection to a room. The game knows only this; what is behind it,
 * a WebSocket or the memory of a test, can be exchanged.
 */
export interface Transport {
  send(message: ClientMessage): void;
  /** Set by whoever uses it. `why` is null when the line simply broke: try again with the same key. */
  onMessage: (message: ServerMessage) => void;
  onClose: (why: Farewell | null) => void;
  /** Somebody looks at the page again: finds out quickly whether the line still works. False when it is being asked already. */
  wake?(): boolean;
  close(): void;
}

/** What a test can see and do on top of that. */
export interface MemoryTransport extends Transport {
  /** Sends anything at all, like a broken or hostile client. */
  sendRaw(data: unknown): void;
}

/**
 * Connects clients to a room inside one process, with a clock that only moves when told to.
 * Everything still travels as text, so nothing gets through that the wire would not carry.
 */
export class MemoryNetwork {
  now: number;
  /** Messages in each direction. */
  readonly traffic = { up: 0, down: 0, bytesUp: 0, bytesDown: 0, ticks: 0 };

  private readonly host: RoomHost;
  private due: number | null = null;

  constructor(makeHost: (now: number) => RoomHost, now = 0) {
    this.now = now;
    this.host = makeHost(now);
  }

  connect(): MemoryTransport {
    let open = true;
    const transport: MemoryTransport = {
      onMessage: () => {},
      onClose: () => {},
      send: (message) => transport.sendRaw(encodeClient(message)),
      sendRaw: (data) => {
        if (!open) return;
        this.traffic.up += 1;
        if (typeof data === 'string') this.traffic.bytesUp += data.length;
        this.host.message(line, data, this.now);
        this.plan();
      },
      close: () => {
        if (!open) return;
        open = false;
        this.host.close(line, this.now);
        this.plan();
      },
    };
    const line: Connection = {
      send: (text) => {
        this.traffic.down += 1;
        this.traffic.bytesDown += text.length;
        const message = decodeServer(text);
        if (open && message) transport.onMessage(message);
      },
      close: (_code, reason) => {
        open = false;
        transport.onClose(reason as Farewell);
      },
    };
    this.host.open(line, this.now);
    return transport;
  }

  /** Lets time pass, calling the room exactly when it asked to be called. */
  advance(ms: number): void {
    const until = this.now + ms;
    while (this.due !== null && this.due <= until) {
      this.now = this.due;
      this.due = null;
      this.traffic.ticks += 1;
      this.host.tick(this.now);
      this.plan();
    }
    this.now = until;
  }

  private plan(): void {
    const { wait } = this.host;
    if (wait === null) this.due = null;
    else this.due = Math.min(this.due ?? Infinity, this.now + wait);
  }
}

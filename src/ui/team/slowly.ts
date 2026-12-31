import type { ClientMessage } from '../../team/protocol';

/** The room takes one change of looks, role or name per second and person, and drops the rest. */
const CHANGE_MS = 1_100;

/**
 * Sends such changes no faster than that: the first at once, then the latest of each kind.
 * Somebody who tries on all hoodies ends up in the one they see.
 */
export function createSlowSender(send: (message: ClientMessage) => void, clock: () => number) {
  const waiting = new Map<ClientMessage['t'], ClientMessage>();
  let sentAt = -Infinity;
  let timer: ReturnType<typeof setTimeout> | null = null;

  function flush(): void {
    timer = null;
    const [next] = waiting.values();
    if (!next) return;
    const left = sentAt + CHANGE_MS - clock();
    if (left <= 0) {
      waiting.delete(next.t);
      sentAt = clock();
      send(next);
    }
    if (waiting.size > 0) timer = setTimeout(flush, Math.max(1, sentAt + CHANGE_MS - clock()));
  }

  return {
    send(message: ClientMessage): void {
      waiting.set(message.t, message);
      if (timer === null) flush();
    },
    stop(): void {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      waiting.clear();
    },
  };
}

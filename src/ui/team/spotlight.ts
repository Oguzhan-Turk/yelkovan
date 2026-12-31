import type { FloorBrief } from '../../team/protocol';
import type { Supply } from '../../team/things';

/**
 * Where the one brightest place of the picture is (docs/yonetmen.md §2). First that applies:
 *   1. `lift`     the fuse is out: the cabin is the only lamp there is
 *   2. `fetch`    we stand at an alarm without the thing it needs: where there is one
 *   3. `mine`     the alarm we stand at, or are on the way to
 *   4. `fresh`    an alarm that has just begun on our floor
 *   5. `call`     another floor asks for help
 *   6. `waiting`  what rings here and has the least time left
 *   7. `quiet`    nothing; the light is around ourselves
 * Everything else steps back a little for it. The interface never takes part.
 */
export type Focus =
  | { readonly k: 'lift' | 'quiet' }
  | { readonly k: 'mine' | 'fresh' | 'waiting'; readonly station: string }
  | { readonly k: 'fetch'; readonly thing: Supply }
  | { readonly k: 'call'; readonly floor: number };

/** For so long an alarm is news. */
export const FRESH_MS = 2_500;

export interface Ringing {
  readonly station: string;
  readonly ends: number;
  readonly lasts: number;
}

export interface Sight {
  readonly now: number;
  readonly dark: boolean;
  /** Nobody can do anything here any more. */
  readonly fallen: boolean;
  readonly alarms: readonly Ringing[];
  /** The station we stand at or walk to, if it rings. */
  readonly mine: string | null;
  /** What it needs and we do not have. */
  readonly missing?: Supply | null;
  readonly brief: readonly FloorBrief[];
  /** The floor in the picture. */
  readonly at: number;
}

export function focusOf({ now, dark, fallen, alarms, mine, missing = null, brief, at }: Sight): Focus {
  if (dark) return { k: 'lift' };
  if (!fallen) {
    if (missing !== null) return { k: 'fetch', thing: missing };
    if (mine !== null && alarms.some((a) => a.station === mine)) return { k: 'mine', station: mine };
    const fresh = alarms.filter((a) => now - (a.ends - a.lasts) < FRESH_MS).sort((a, b) => b.ends - b.lasts - (a.ends - a.lasts))[0];
    if (fresh) return { k: 'fresh', station: fresh.station };
  }
  const call = callFrom(brief, now, at);
  if (call !== null) return { k: 'call', floor: call };
  const waiting = fallen ? undefined : [...alarms].sort((a, b) => a.ends - b.ends)[0];
  return waiting ? { k: 'waiting', station: waiting.station } : { k: 'quiet' };
}

/** The floor that has called for help last, other than the one in the picture. */
export function callFrom(brief: readonly FloorBrief[], now: number, at: number): number | null {
  let found: number | null = null;
  brief.forEach((f, i) => {
    if (i !== at && f.alive && f.help > now && (found === null || f.help > brief[found]!.help)) found = i;
  });
  return found;
}

/** Follows the focus without a jump: how much of the light each place has right now, 0..1. */
export class Spotlight {
  private readonly shares = new Map<string, number>();
  focus: Focus = { k: 'quiet' };

  follow(focus: Focus, dt: number, calm: boolean): void {
    this.focus = focus;
    const goal = keyOf(focus);
    if (!this.shares.has(goal)) this.shares.set(goal, 0);
    // There before one has looked for it, gone more slowly
    for (const [key, share] of this.shares) {
      const target = key === goal ? 1 : 0;
      const next = calm ? target : share + (target - share) * (1 - Math.exp(-dt * (target ? 7 : 4.5)));
      if (next < 0.01 && target === 0) this.shares.delete(key);
      else this.shares.set(key, next);
    }
  }
  station(id: string): number {
    return this.shares.get(`s ${id}`) ?? 0;
  }
  /** On the way to a crate. */
  get fetching(): number {
    return this.shares.get('fetch') ?? 0;
  }
  get stations(): number {
    let most = 0;
    for (const [key, share] of this.shares) if (key.startsWith('s ')) most = Math.max(most, share);
    return most;
  }
  call(floor: number): number {
    return this.shares.get(`c ${floor}`) ?? 0;
  }
  get calls(): number {
    let most = 0;
    for (const [key, share] of this.shares) if (key.startsWith('c ')) most = Math.max(most, share);
    return most;
  }
}

const keyOf = (f: Focus): string => ('station' in f ? `s ${f.station}` : f.k === 'call' ? `c ${f.floor}` : f.k);

/** How loud a call for help still is, 0..1: it begins at once and thins out at its end. */
export const callStrength = (until: number, now: number): number => Math.min(1, Math.max(0, (until - now) / 900));

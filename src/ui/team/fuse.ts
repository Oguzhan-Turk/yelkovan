import { clamp01 } from '../scene/paint';
import { along, ease } from '../team-art/light-map';

/**
 * The fuse as the picture tells it (docs/game-design-faz-12.md §3): the light goes with a flicker, a
 * moment of nothing, then the lamp over the lift, the doors, and the way down. It comes back floor by floor
 * from below. Knows only when things have happened, on the room's clock; draws nothing.
 */

/** Seconds after it has blown, and how much light there is. Two dips and out: below three flashes a second. */
const GOES = [[0, 1], [0.08, 0.3], [0.24, 0.85], [0.42, 0.18], [0.56, 0.5], [0.8, 0]] as const;
export const FUSE_S = { gone: 0.8, lamp: 1.05, doors: [1.3, 1.9] } as const;
/** Light a floor has while somebody holds its switch and the others are still missing. */
const HELD = 0.34;
/** Between one floor and the next on the way up, and how long each takes. */
const STEP_S = 0.26;
const RISE_S = 0.55;

export class FuseShow {
  private blown: number | null = null;
  private back: { readonly at: number; readonly sweep: boolean } | null = null;
  private readonly glow = new Map<number, number>();

  /** `seen`: we were there when it went; otherwise it has long been dark. */
  blow(now: number, seen: boolean): void {
    this.blown = seen ? now : now - 60_000;
    this.back = null;
    this.glow.clear();
  }
  /** `sweep`: people have done it; the light climbs. Else it simply comes back, as it went. */
  restore(now: number, sweep: boolean): void {
    if (this.blown === null) return;
    this.back = { at: now, sweep };
  }
  clear(): void {
    this.blown = this.back = null;
    this.glow.clear();
  }

  get out(): boolean {
    return this.blown !== null && this.back === null;
  }
  /** Seconds since it went; -1 while there is light. */
  since(now: number): number {
    return this.blown === null || this.back !== null ? -1 : Math.max(0, (now - this.blown) / 1000);
  }

  /** The switches move: a floor whose switch is held glimmers. */
  follow(held: readonly boolean[], dt: number, calm: boolean): void {
    held.forEach((on, i) => {
      const was = this.glow.get(i) ?? 0;
      const goal = on ? HELD : 0;
      this.glow.set(i, calm ? goal : was + (goal - was) * (1 - Math.exp(-dt * 5)));
    });
  }

  /** How much light a level has, 0..1: -1 is the basement, 0 the ground floor, 1 the first floor. */
  power(level: number, now: number, calm: boolean): number {
    const { blown, back } = this;
    if (blown === null) return 1;
    const dark = Math.max(calm ? 0 : along(GOES, (now - blown) / 1000), this.glow.get(level - 1) ?? 0);
    if (!back) return dark;
    const t = (now - back.at) / 1000;
    if (calm) return 1;
    if (!back.sweep) return Math.max(dark, 1 - along(GOES, t));
    const starts = (level + 1) * STEP_S;
    // A little too bright at first is what lamps do; it stays inside of what there is
    return Math.max(dark, ease(t, starts, starts + RISE_S));
  }
  /** The lamp over the lift, and the red in the basement. */
  lamp(now: number): number {
    const t = this.since(now);
    return t < 0 ? 0 : ease(t, FUSE_S.lamp, FUSE_S.lamp + 0.35);
  }
  doors(now: number, calm: boolean): number {
    const t = this.since(now);
    return t < 0 ? 0 : calm ? 1 : ease(t, ...FUSE_S.doors);
  }
  /** Radians the lamp has turned: it gets going slowly, like anything with a motor. */
  turn(now: number, calm: boolean): number {
    const s = Math.max(0, this.since(now) - FUSE_S.lamp);
    return calm ? 0.9 : 0.9 + (s < 0.6 ? s * s * 2.6 : 0.936 + (s - 0.6) * 3.12);
  }
  /** 0..1, how red the basement is. */
  beat(now: number, calm: boolean): number {
    const t = this.since(now);
    return this.lamp(now) * (calm ? 0.7 : 0.45 + 0.55 * (0.5 - 0.5 * Math.cos((t - FUSE_S.lamp) * 5)));
  }
  /** While the light is still on its way the picture has to be drawn often. */
  moving(now: number): boolean {
    if (this.blown === null) return false;
    return this.back ? now - this.back.at < 3_500 : (now - this.blown) / 1000 < 2.5;
  }
  /** What has been lit again for long is over. */
  settle(now: number): void {
    if (this.back && now - this.back.at > 4_000) this.clear();
  }
}

/** Where the one cabin of the picture is, in floors: it takes whoever goes down, and comes back. */
export class CabinTrip {
  private from = 0;
  private to = 0;
  private at = -Infinity;
  static readonly MS = 1_900;

  send(from: number, to: number, now: number): void {
    [this.from, this.to, this.at] = [from, to, now];
  }
  /** null while nothing is under way. */
  level(now: number): number | null {
    const t = (now - this.at) / CabinTrip.MS;
    return t >= 1.25 ? null : this.from + (this.to - this.from) * ease(clamp01(t), 0, 1);
  }
}

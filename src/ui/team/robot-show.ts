import { distance, type Point } from '../../engine';
import type { LobbyState } from '../team-art/lobby';

/**
 * What the vacuum cleaner of the waiting room does in the picture, on top of where it is (team/robot.ts): it looks
 * where it goes, blinks under a new load, and turns its back on whoever wants it while it is taken.
 */

/** Seconds: it turns away, stays like that, and comes round again. */
const TURN = 0.2;
const SULKS = 1.1;
/** Seconds it squeezes its eyes shut when somebody sits down on it. */
const BLINK = 0.4;
/** Its own pace, in units a second: from there on it looks fully to that side. */
const PACE = 2.4;
/** What the room says about it may be a few steps from where we have seen it: it rolls there. */
const GLIDE = 0.12;

const NOWHERE: Point = { x: 0, y: 0 };

export class RobotShow {
  private last: { readonly at: Point; readonly rider: number | null } | null = null;
  private shift = NOWHERE;
  private look = 0;
  private refusedAt = -Infinity;
  private loadedAt = -Infinity;
  private seconds = 0;
  /** Where it was drawn last. */
  at: Point | null = null;

  /** Somebody else sits on it, or the lift is about to leave. */
  refuse(): void {
    // Pressed again in the middle of it, it just stays turned
    const age = this.seconds - this.refusedAt;
    this.refusedAt = age < TURN + SULKS ? this.seconds - Math.min(age, TURN) : this.seconds;
  }

  /** `at`: where the room has it, or where whoever sits on it is drawn. */
  follow(at: Point, rider: number | null, dt: number, calm: boolean): NonNullable<LobbyState['robot']> {
    this.seconds += dt;
    const { last } = this;
    if (last && this.at && last.rider !== rider) {
      this.shift = calm ? NOWHERE : { x: this.at.x - at.x, y: this.at.y - at.y };
      if (rider !== null) this.loadedAt = this.seconds;
    }
    const keep = Math.exp(-dt / GLIDE);
    this.shift = distance(this.shift, NOWHERE) < 0.05 ? NOWHERE : { x: this.shift.x * keep, y: this.shift.y * keep };
    const pace = last && last.rider === rider && dt > 0 ? (at.x - last.at.x) / dt : 0;
    this.look += (Math.max(-1, Math.min(1, pace / PACE)) - this.look) * (1 - Math.exp(-dt * 6));
    this.last = { at, rider };
    this.at = { x: at.x + this.shift.x, y: at.y + this.shift.y };
    const sulks = this.seconds - this.refusedAt;
    const turned = Math.max(0, Math.min(1, sulks / TURN, (TURN + SULKS + TURN - sulks) / TURN));
    const load = (this.seconds - this.loadedAt) / BLINK;
    return { at: this.at, look: this.look, shut: load < 1 && !calm ? 1 - load ** 3 : 0, away: calm ? Math.ceil(turned) : turned * turned * (3 - 2 * turned), load: rider === null ? 0 : calm ? 1 : Math.min(1, 0.05 + (this.seconds - this.loadedAt) / 0.15) };
  }
}

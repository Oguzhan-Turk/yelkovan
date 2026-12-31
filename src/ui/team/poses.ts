import type { Point } from '../../engine';
import { mix } from '../scene/paint';

/** How somebody moves in the picture: turned where they go, legs in step with the ground. */
export interface Pose {
  at: Point;
  facing: Point;
  stride: number;
  gait: number;
  hop: number;
  /** Which way a cat looks. */
  heading: 1 | -1;
  /** Seconds since the last step. */
  rested: number;
  /** Moved aside in the picture, for a place in the coffee queue. */
  aside: Point;
}

const RUN = 0.62;

/** Remembers a pose per person and lets it follow their positions. */
export class Poses {
  private readonly all = new Map<number, Pose>();

  get(id: number): Pose | undefined {
    return this.all.get(id);
  }

  clear(): void {
    this.all.clear();
  }

  /** `look`: where to turn while standing. `aside`: a spot to stand on instead, while standing still. */
  follow(id: number, at: Point, dt: number, { look, aside, small = 1 }: { readonly look?: Point; readonly aside?: Point | undefined; /** Size of the figure: shorter legs take more steps. */ readonly small?: number } = {}): Pose {
    let pose = this.all.get(id);
    if (!pose) {
      // Whoever was here before we looked is already turned and has already taken their place.
      const settled = aside ? { x: aside.x - at.x, y: aside.y - at.y } : { x: 0, y: 0 };
      pose = { at, facing: look ?? { x: 0, y: 1 }, stride: 0, gait: 0, hop: 1, heading: 1, rested: 9, aside: settled };
      this.all.set(id, pose);
    }
    const [dx, dy] = [at.x - pose.at.x, at.y - pose.at.y];
    const step = Math.hypot(dx, dy);
    // Whoever is suddenly somewhere else has not walked there.
    const walked = step > 0.02 && step < 12;
    if (walked) {
      pose.stride += (step * RUN) / small;
      pose.rested = 0;
      if (Math.abs(dx) > 0.02) pose.heading = dx > 0 ? 1 : -1;
    } else pose.rested += dt;
    // Positions arrive in steps; a short pause between two of them is not standing.
    const moving = pose.rested < 0.12;
    const goal = walked ? { x: dx / step, y: dy / step } : moving ? pose.facing : (look ?? { x: 0, y: 1 });
    const turn = 1 - Math.exp(-dt * 13);
    pose.facing = { x: mix(pose.facing.x, goal.x, turn), y: mix(pose.facing.y, goal.y, turn) };
    pose.gait = mix(pose.gait, moving ? 1 : 0, 1 - Math.exp(-dt * 12));
    pose.hop = Math.min(1, pose.hop + dt / 0.42);
    const ease = 1 - Math.exp(-dt * 7);
    const spot = aside && !moving ? { x: aside.x - at.x, y: aside.y - at.y } : { x: 0, y: 0 };
    pose.aside = { x: mix(pose.aside.x, spot.x, ease), y: mix(pose.aside.y, spot.y, ease) };
    pose.at = at;
    return pose;
  }

  /** A little jump for joy. */
  cheer(id: number): void {
    const pose = this.all.get(id);
    if (pose) pose.hop = 0;
  }

  forget(keep: ReadonlySet<number>): void {
    for (const id of this.all.keys()) if (!keep.has(id)) this.all.delete(id);
  }
}

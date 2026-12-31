import { clampToBox, distance, type Point } from '../../engine';
import { isInside, outside, routeTo, type Ground } from './geometry';

/** Positions go out at most this often while walking. */
const SEND_MS = 125;
/** How far back the server's word about us may lie, and how far off our way it may be. */
const TRAIL_MS = 1500;
const TOLERANCE = 6;
/** After standing still for this long, the server's position is the true one if it has heard where we stopped. */
const SETTLE_MS = 700;
/** If it has not, the line is slow: we say it again now and then, and give in only after this long. */
const PATIENCE_MS = 3_500;
const SETTLED = 1.2;
/** A correction is shown as a quick glide, not as a jump. */
const GLIDE_SECONDS = 0.12;

const STILL: Point = { x: 0, y: 0 };
const tenth = (v: number): number => Math.round(v * 10) / 10;

export interface Step {
  readonly x: number;
  readonly y: number;
  readonly w: boolean;
}

/**
 * The player's own feet. They move at once, without waiting for the server, and tell it where
 * they are; if it disagrees for good, they give in. All positions are in room units.
 */
export class Walker {
  position: Point;
  facing: Point = { x: 0, y: 1 };
  moving = false;
  /** Total distance, for the walk cycle. */
  walked = 0;
  private direction: Point = STILL;
  private route: Point[] = [];
  private ground: Ground;
  /** What is left of the last correction, in the picture only. */
  private glide: Point = STILL;
  private trail: { readonly at: number; readonly point: Point }[] = [];
  private sentAt = -Infinity;
  private sent: Step | null = null;
  private stoppedAt = 0;
  /** The server knows where we came to rest. */
  private confirmed = true;
  private repeatedAt = 0;

  constructor(ground: Ground, start: Point, private readonly send: (step: Step) => void) {
    this.ground = ground;
    this.position = start;
  }

  /** Somewhere else all of a sudden: a new room. */
  place(ground: Ground, at: Point, now: number): void {
    this.ground = ground;
    this.position = this.beside(at);
    this.route = [];
    this.glide = STILL;
    this.trail = [{ at: now, point: this.position }];
    this.sent = { ...at, w: false };
    // The room's clock may have been set back since.
    this.sentAt = -Infinity;
    this.moving = false;
    this.stoppedAt = now;
    this.confirmed = true;
    this.facing = { x: 0, y: 1 };
  }

  /** The server may have us inside a piece of furniture; everybody sees us next to it. */
  private beside(at: Point): Point {
    return outside(at, this.ground.obstacles, this.ground.box);
  }

  get shown(): Point {
    return { x: this.position.x + this.glide.x, y: this.position.y + this.glide.y };
  }
  get target(): Point | null {
    return this.route.at(-1) ?? null;
  }
  get steering(): boolean {
    return this.direction !== STILL;
  }

  steer({ x, y }: Point): void {
    const length = Math.hypot(x, y);
    this.direction = length === 0 ? STILL : { x: x / length, y: y / length };
    if (length > 0) this.route = [];
  }

  /** Straight there, or around the furniture. Steering wins while it lasts. */
  walkTo(point: Point): void {
    if (this.steering) return;
    this.route = routeTo(this.position, outside(clampToBox(point, this.ground.box), this.ground.obstacles, this.ground.box), this.ground);
  }

  stop(): void {
    this.direction = STILL;
    this.route = [];
  }

  advance(seconds: number, speed: number, now: number): void {
    const from = this.position;
    let reach = speed * seconds;
    if (this.steering) this.slide(reach);
    while (!this.steering && reach > 1e-9 && this.route.length > 0) {
      const next = this.route[0]!;
      const left = distance(this.position, next);
      if (left > 1e-9) this.facing = { x: (next.x - this.position.x) / left, y: (next.y - this.position.y) / left };
      if (left <= reach) {
        this.position = next;
        this.route.shift();
        reach -= left;
      } else {
        this.position = { x: this.position.x + this.facing.x * reach, y: this.position.y + this.facing.y * reach };
        reach = 0;
      }
    }
    const covered = distance(from, this.position);
    const was = this.moving;
    this.moving = covered > 1e-6;
    this.walked += covered;
    if (this.moving) {
      this.trail.push({ at: now, point: this.position });
      this.confirmed = false;
    } else if (was) this.stoppedAt = this.repeatedAt = now;
    // While the server has not caught up, it may still be anywhere along the way.
    while ((this.moving || this.confirmed) && this.trail.length > 1 && now - this.trail[0]!.at > TRAIL_MS) this.trail.shift();
    const keep = Math.exp(-seconds / GLIDE_SECONDS);
    this.glide = Math.hypot(this.glide.x, this.glide.y) < 0.05 ? STILL : { x: this.glide.x * keep, y: this.glide.y * keep };
    if (this.moving ? now - this.sentAt >= SEND_MS : was) this.report(now);
  }

  /** Along a direction, sliding along whatever is in the way. */
  private slide(reach: number): void {
    const { x, y } = this.position;
    this.facing = this.direction;
    const blocked = (p: Point): boolean => this.ground.obstacles.some((o) => isInside(p, o) && !isInside(this.position, o));
    const full = clampToBox({ x: x + this.direction.x * reach, y: y + this.direction.y * reach }, this.ground.box);
    this.position = [full, { x: full.x, y }, { x, y: full.y }].find((p) => !blocked(p)) ?? this.position;
  }

  /** Tells the server where we are, if it does not know yet. Do it before anything that depends on the place. */
  report(now: number): void {
    const step: Step = { x: tenth(this.position.x), y: tenth(this.position.y), w: this.moving };
    if (this.sent && this.sent.x === step.x && this.sent.y === step.y && this.sent.w === step.w) return;
    this.sent = step;
    this.sentAt = now;
    this.send(step);
  }

  /** What the server says about our place. A little behind is normal; somewhere else is not. */
  correct(heard: Point, now: number): void {
    const server = this.beside(heard);
    const rested = this.moving ? 0 : now - this.stoppedAt;
    if (!this.moving && !this.confirmed) {
      if (distance(server, this.position) <= SETTLED) this.confirmed = true;
      else if (now - this.repeatedAt > SETTLE_MS) {
        this.repeatedAt = now;
        if (this.sent) this.send(this.sent);
      }
    }
    const settled = rested > (this.confirmed ? SETTLE_MS : PATIENCE_MS);
    const off = settled ? distance(server, this.position) : Math.min(...this.trail.map((t) => distance(t.point, server)), distance(server, this.position));
    if (off <= (settled ? SETTLED : TOLERANCE)) return;
    const { x, y } = this.shown;
    this.position = server;
    this.glide = { x: x - server.x, y: y - server.y };
    this.trail = [{ at: now, point: server }];
    this.confirmed = !this.moving;
    this.sent = { x: tenth(heard.x), y: tenth(heard.y), w: this.moving };
    // Towards the same goal, from where we really are
    const goal = this.route.at(-1);
    if (goal) this.route = routeTo(server, goal, this.ground);
  }
}

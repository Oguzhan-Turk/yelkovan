import { STATIONS, type Point } from '../../engine';
import { box, disc, mix, type Ctx } from './paint';

interface Perch {
  /** Where the cat walks to. */
  readonly floor: Point;
  /** Where it ends up sitting, if that is somewhere it has to jump to. */
  readonly seat?: Point;
  /** Station whose furniture it sits on. */
  readonly station?: string;
  readonly nap?: boolean;
}

const deskPerches: Perch[] = STATIONS.filter((s) => s.team !== 'backend').map(({ id, team, box: b }) => ({
  floor: { x: team === 'frontend' ? 21 : 79, y: b.y + b.h + 1 },
  seat: { x: team === 'frontend' ? b.x + 7 : b.x + 8.5, y: b.y + b.h - 4.4 },
  station: id,
}));
const BEANBAG: Perch = { floor: { x: 82, y: 90 }, seat: { x: 89.6, y: 92.6 }, nap: true };
const PERCHES: readonly Perch[] = [
  ...deskPerches,
  BEANBAG,
  { floor: { x: 60, y: 66 } },
  { floor: { x: 37, y: 50 } },
  { floor: { x: 34, y: 91 } },
];

const FUR = '#e39a4f';
const STRIPE = '#b96f30';
const CREAM = '#fbe6c8';
const INK = '#221a24';
const SPEED = 13;
const JUMP_SECONDS = 0.35;

/**
 * The office cat. Pure decoration: it wanders between favourite spots, likes to sit on
 * keyboards, and leaves when the station starts ringing. Lives outside the engine, so
 * it may use real randomness.
 */
export class Cat {
  private perch: Perch = BEANBAG;
  private at: Point = BEANBAG.floor;
  /** 0 on the floor, 1 on the seat. */
  private raised = 1;
  private leaving = false;
  private wait = 9;
  private heading = -1;
  private stride = 0;
  private walking = false;

  constructor(private readonly calm: boolean) {}

  get position(): Point {
    const { seat } = this.perch;
    if (!seat) return this.at;
    const arc = Math.sin(this.raised * Math.PI) * 3;
    return { x: mix(this.at.x, seat.x, this.raised), y: mix(this.at.y, seat.y, this.raised) - arc };
  }

  update(dt: number, ringing: ReadonlySet<string>): void {
    if (this.calm) return;
    this.walking = false;
    if (this.leaving) {
      this.raised = this.perch.seat ? Math.max(0, this.raised - dt / JUMP_SECONDS) : 0;
      if (this.raised === 0) {
        this.leaving = false;
        const options = PERCHES.filter((p) => p !== this.perch && !(p.station && ringing.has(p.station)));
        this.perch = options[Math.floor(Math.random() * options.length)]!;
        this.wait = 5 + Math.random() * 7;
      }
      return;
    }

    const { floor, seat, station } = this.perch;
    const dx = floor.x - this.at.x;
    const dy = floor.y - this.at.y;
    const left = Math.hypot(dx, dy);
    const disturbed = station !== undefined && ringing.has(station);
    if (left > 0.01) {
      const step = Math.min(left, SPEED * dt);
      this.at = { x: this.at.x + (dx / left) * step, y: this.at.y + (dy / left) * step };
      this.stride += step * 1.5;
      if (Math.abs(dx) > 0.5) this.heading = Math.sign(dx);
      this.walking = true;
      return;
    }
    if (seat && this.raised < 1 && !disturbed) {
      this.heading = Math.sign(seat.x - floor.x) || this.heading;
      this.raised = Math.min(1, this.raised + dt / JUMP_SECONDS);
      return;
    }
    this.wait -= dt;
    if (this.wait <= 0 || disturbed) this.leaving = true;
  }

  draw(ctx: Ctx, time: number): void {
    const { x, y } = this.position;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(this.heading, 1);
    if (this.walking) this.drawWalking(ctx);
    else if (this.perch.nap && this.raised === 1) this.drawNapping(ctx, time);
    else this.drawSitting(ctx, time);
    ctx.restore();
  }

  private drawWalking(ctx: Ctx): void {
    disc(ctx, 0, 0, 3.6, 0.9, 'rgba(4, 6, 14, 0.4)');
    for (const [i, lx] of [-2, -1.1, 1.3, 2.1].entries()) {
      box(ctx, lx + Math.sin(this.stride + i * 1.7) * 0.7 - 0.4, -2, 0.85, 2, 0.4, i % 2 ? FUR : STRIPE);
    }
    tail(ctx, -2.8, -3.4, -4.6, -6.6 + Math.sin(this.stride * 0.5) * 0.4);
    disc(ctx, 0, -3, 3.3, 1.7, FUR);
    stripes(ctx, -1.6, -4.5);
    head(ctx, 3, -4.6, true);
  }

  private drawSitting(ctx: Ctx, time: number): void {
    disc(ctx, 0, 0, 2.8, 0.9, 'rgba(4, 6, 14, 0.4)');
    tail(ctx, -1.4, -0.7, -4.2, -1.2 - (this.calm ? 0 : Math.sin(time * 2.4) * 0.9));
    disc(ctx, 0, -2.3, 2.3, 2.5, FUR);
    disc(ctx, 0.5, -1.9, 1.2, 1.7, CREAM);
    box(ctx, -0.6, -0.9, 1, 0.9, 0.4, CREAM);
    box(ctx, 0.7, -0.9, 1, 0.9, 0.4, CREAM);
    head(ctx, 0.3, -5.6, this.calm || time % 5.3 > 0.16);
  }

  private drawNapping(ctx: Ctx, time: number): void {
    const breath = this.calm ? 0 : Math.sin(time * 1.6) * 0.15;
    disc(ctx, 0, -1.4, 3.4, 1.9 + breath, FUR);
    stripes(ctx, -1.5, -3.2 - breath);
    tail(ctx, -2.8, -0.9, 0.8, 0.3);
    head(ctx, 2.2, -1.7, false);
  }
}

function tail(ctx: Ctx, fromX: number, fromY: number, toX: number, toY: number): void {
  ctx.strokeStyle = STRIPE;
  ctx.lineWidth = 0.95;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.quadraticCurveTo(toX, fromY + 0.4, toX, toY);
  ctx.stroke();
}

function stripes(ctx: Ctx, x: number, y: number): void {
  for (let i = 0; i < 3; i++) box(ctx, x + i * 1.1, y, 0.5, 1.4, 0.25, STRIPE);
}

function head(ctx: Ctx, x: number, y: number, awake: boolean): void {
  for (const d of [-1, 1]) {
    ctx.fillStyle = STRIPE;
    ctx.beginPath();
    ctx.moveTo(x + d * 1.9, y - 0.4);
    ctx.lineTo(x + d * 1.6, y - 2.7);
    ctx.lineTo(x + d * 0.3, y - 1.5);
    ctx.fill();
  }
  disc(ctx, x, y, 2, 1.75, FUR);
  disc(ctx, x + 0.3, y + 0.7, 1.05, 0.75, CREAM);
  for (const d of [-0.75, 0.95]) {
    if (awake) disc(ctx, x + d, y - 0.1, 0.27, 0.4, INK);
    else box(ctx, x + d - 0.4, y, 0.8, 0.25, 0.1, INK);
  }
  disc(ctx, x + 0.25, y + 0.5, 0.25, 0.18, '#d8707c');
}

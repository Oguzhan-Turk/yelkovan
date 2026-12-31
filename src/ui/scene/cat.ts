import { distance, type Point } from '../../engine';
import { CAT_EYES, nappingCat, sittingCat, walkingCat } from '../kit/cats';
import { disc, fade, label, mix, type Ctx } from './paint';

export { nappingCat, sittingCat, walkingCat };

export interface Perch {
  /** Where the cat walks to. */
  readonly floor: Point;
  /** Where it ends up sitting, if that is somewhere it has to jump to. */
  readonly seat?: Point;
  /** Station whose furniture it sits on. */
  readonly station?: string;
  readonly nap?: boolean;
}

export interface Coat {
  readonly fur: string;
  readonly stripe: string;
  readonly cream: string;
  /** Unless they are green. */
  readonly eyes?: string;
  /** The colour of a collar, if it belongs to somebody. */
  readonly collar?: string;
}

/**
 * What the cat is up to tonight.
 *   wander: strolls between favourite spots and leaves when a station starts ringing
 *   typist: sits on the stations, ringing or not
 *   guide:  waits at the station it is sent to; wanders when there is none
 */
export type CatMood = 'wander' | 'typist' | 'guide';

const SPEED = 13;
const GUIDE_SPEED = 30;
const JUMP_SECONDS = 0.35;

/**
 * The resident cat. It never changes anything in the game: at most it shows which station is
 * bluffing (`World.catMark`). Lives outside the engine, so it may use real randomness.
 */
export class Cat {
  private perch: Perch;
  private at: Point;
  /** 0 on the floor, 1 on the seat. */
  private raised = 1;
  private leaving = false;
  private wait = 9;
  private heading = -1;
  private stride = 0;
  private walking = false;
  /** Where the guide has been sent to. */
  private errand: Perch | null = null;
  /** Units a second on the errand it is on now. */
  private pace = GUIDE_SPEED;
  /** Seconds it has been on its way without being seen on it, for when nothing moves. */
  private away = 0;

  constructor(
    private readonly perches: readonly Perch[],
    private readonly coat: Coat,
    private readonly mood: CatMood,
    private readonly calm: boolean,
    /** Seconds a guide takes from being sent to sitting there (`config.catSeconds`). */
    private readonly errandSeconds = 0,
  ) {
    this.perch = perches.find((p) => p.nap) ?? perches[0]!;
    this.at = this.perch.floor;
    if (mood === 'typist') this.wait = 1.5;
    if (calm && mood === 'typist') this.perch = perches.find((p) => p.seat && p.station) ?? this.perch;
  }

  get position(): Point {
    const { seat } = this.perch;
    if (!seat) return this.at;
    const arc = Math.sin(this.raised * Math.PI) * 3;
    return { x: mix(this.at.x, seat.x, this.raised), y: mix(this.at.y, seat.y, this.raised) - arc };
  }

  private get spots(): readonly Perch[] {
    return this.mood === 'typist' ? this.perches.filter((p) => p.station) : this.perches;
  }

  /** `errand`: the perch a guide should wait at, if any. */
  update(dt: number, ringing: ReadonlySet<string>, errand: Perch | null): void {
    // Without idle motion a guide still has to be where it is needed.
    if (this.calm) {
      this.sitAt(dt, ringing, errand);
      return;
    }
    this.walking = false;
    if (errand?.station !== this.errand?.station) {
      this.errand = errand;
      if (errand && errand.station !== this.perch.station) {
        this.leaving = true;
        this.pace = this.paceTo(errand);
      }
    }
    if (this.leaving) {
      this.raised = this.perch.seat ? Math.max(0, this.raised - dt / JUMP_SECONDS) : 0;
      if (this.raised === 0) {
        this.leaving = false;
        this.perch = this.errand ?? this.nextSpot(ringing);
        this.wait = 5 + Math.random() * 7;
      }
      return;
    }

    const { floor, seat, station } = this.perch;
    const left = distance(floor, this.at);
    // A guide that was not sent here may not sit by a ringing station: that would call it a liar
    const disturbed = this.mood !== 'typist' && !this.errand && station !== undefined && ringing.has(station);
    if (left > 0.01) {
      const dx = floor.x - this.at.x;
      const step = Math.min(left, (this.errand ? this.pace : SPEED) * dt);
      this.at = { x: this.at.x + (dx / left) * step, y: this.at.y + ((floor.y - this.at.y) / left) * step };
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
    if (this.errand) return;
    this.wait -= dt;
    if (this.wait <= 0 || disturbed) this.leaving = true;
  }

  /** Quick enough, or slow enough, to be up and sitting just when the rules count it as there. */
  private paceTo({ floor, seat }: Perch): number {
    const jumps = (this.perch.seat ? this.raised * JUMP_SECONDS : 0) + (seat ? JUMP_SECONDS : 0);
    const walk = this.errandSeconds - jumps;
    return walk > 0 ? distance(floor, this.at) / walk : GUIDE_SPEED;
  }

  /** Without motion a guide is not seen walking, but it takes as long, and it is as careful where it sits. */
  private sitAt(dt: number, ringing: ReadonlySet<string>, errand: Perch | null): void {
    const { station } = this.perch;
    // Sent somewhere else, it starts over, as the rules do
    if (errand?.station !== this.errand?.station) {
      this.errand = errand;
      this.away = 0;
    }
    const to = errand
      ? errand.station === station ? null : errand
      : this.mood === 'guide' && station !== undefined && ringing.has(station) ? this.spots.find((p) => !p.station) ?? null : null;
    this.away = to ? this.away + dt : 0;
    if (!to || (errand && this.away < this.errandSeconds)) return;
    this.perch = to;
    this.at = to.floor;
    this.away = 0;
  }

  private nextSpot(ringing: ReadonlySet<string>): Perch {
    const options = this.spots.filter((p) => p !== this.perch && (this.mood === 'typist' || !(p.station && ringing.has(p.station))));
    return options[Math.floor(Math.random() * options.length)]!;
  }

  draw(ctx: Ctx, time: number): void {
    const { x, y } = this.position;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(this.heading, 1);
    if (this.walking) walkingCat(ctx, this.coat, this.stride);
    else if (this.perch.nap && this.raised === 1) nappingCat(ctx, this.coat, time, this.calm);
    else sittingCat(ctx, this.coat, time, this.calm);
    ctx.restore();
    if (this.mood === 'typist' && this.perch.seat && this.perch.station && this.raised === 1) this.drawTyping(ctx, x, y, time);
  }

  /** All that can be seen of it in the dark. */
  drawEyes(ctx: Ctx, time: number): void {
    if (this.perch.nap && this.raised === 1) return;
    if (!this.calm && time % 5.3 < 0.16) return;
    const { x, y } = this.position;
    const { x: hx, y: hy } = this.walking ? CAT_EYES.walks : CAT_EYES.sits;
    for (const d of [-1, 1]) disc(ctx, x + (hx + d * CAT_EYES.apart) * this.heading, y + hy, 0.42, 0.55, '#d9f59a');
  }

  private drawTyping(ctx: Ctx, x: number, y: number, time: number): void {
    if (this.calm) return;
    const words = ['jjjj', 'şş;', 'ggğ', 'ööö.'];
    for (let i = 0; i < 2; i++) {
      const t = (time * 0.4 + i * 0.5) % 1;
      fade(ctx, Math.sin(t * Math.PI));
      const word = words[(Math.floor(time * 0.4 + i * 0.5) + i * 2) % words.length]!;
      label(ctx, word, x + (i ? 4 : -3), y - 9 - t * 5, 2.6, '#ffe9c4', { outline: '#0c111c' });
    }
    ctx.globalAlpha = 1;
  }
}

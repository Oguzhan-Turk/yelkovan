import { distance, type Point } from '../../engine';
import { OFFICE_ELEVATOR } from '../../team/building';
import { clamp01, fade, mix, type Ctx } from '../scene/paint';
import { drawPerson, type Prop, type TeamPerson } from '../team-art';
import { ease } from '../team-art/light-map';

/**
 * The lift of a floor as everybody there sees it: its doors open for whoever comes, who steps out of it, and close
 * behind whoever goes. The room only says that somebody is there, or is not there any more. Seconds of the scene.
 */

const COMES = { doors: [0, 0.22], steps: [0.16, 0.7], over: 1.05 } as const;
const GOES = { walks: [0, 0.4], over: 0.62, told: 2.2 } as const;
/** Inside, behind the doors. */
const CABIN: Point = { x: 50, y: 27.4 };
/** From here somebody has taken the lift, and has not just been lost. */
const NEAR = 12;
const SCALE = 2 / 3;

interface Trip {
  readonly at: number;
  readonly person: TeamPerson;
}

export class LiftShow {
  private known: Map<number, TeamPerson> | null = null;
  private readonly comes = new Map<number, Trip>();
  private goes: Trip[] = [];
  /** The doors move, for whoever owns the sound. */
  onDoors: () => void = () => {};

  /** Another room: whoever is in it has been there all along, except for ourselves. */
  clear(): void {
    this.known = null;
    this.comes.clear();
    this.goes = [];
  }

  /** `people`: everybody as they stand. `own`: we have just arrived. `thrown`: these leave in their own way. */
  follow(people: readonly TeamPerson[], time: number, { arrived, thrown }: { readonly arrived: boolean; readonly thrown: (key: number) => boolean }): void {
    const now = new Map(people.flatMap((p) => (p.key === undefined ? [] : [[p.key, p] as const])));
    const { known } = this;
    for (const [key, person] of now) {
      const fresh = known ? !known.has(key) : person.own && arrived;
      if (fresh && distance(person.at, OFFICE_ELEVATOR) <= NEAR) {
        this.comes.set(key, { at: time, person });
        this.onDoors();
      }
    }
    for (const [key, person] of known ?? []) {
      if (now.has(key) || person.own || thrown(key) || distance(person.at, OFFICE_ELEVATOR) > NEAR) continue;
      this.goes.push({ at: time, person });
      this.onDoors();
    }
    this.known = now;
    for (const [key, trip] of this.comes) if (time - trip.at > COMES.over || !now.has(key)) this.comes.delete(key);
    this.goes = this.goes.filter((trip) => time - trip.at < GOES.told);
  }

  /** Whoever comes is behind the doors first, and then steps out. */
  stepping(person: TeamPerson, time: number, calm: boolean): TeamPerson | null {
    const trip = person.key === undefined ? undefined : this.comes.get(person.key);
    if (!trip || calm) return person;
    const age = time - trip.at;
    if (age < COMES.doors[1] * 0.6) return null;
    const out = ease(age, ...COMES.steps);
    if (out >= 1) return person;
    return { ...person, at: { x: mix(CABIN.x, person.at.x, out), y: mix(CABIN.y, person.at.y, out) }, facing: { x: (person.at.x - CABIN.x) / 12, y: 1 }, gait: Math.sin(out * Math.PI), stride: out * 7 };
  }

  /** Those who are on their way in. */
  ghosts(time: number, calm: boolean): readonly Prop[] {
    return calm ? [] : this.goes.filter((t) => time - t.at < GOES.over).map(({ at, person }) => ({ ...walkIn(person, ease(time - at, ...GOES.walks), time), alive: true }));
  }

  /** 0 shut .. 1 wide open, for all of them together. */
  open(time: number): number {
    const comes = [...this.comes.values()].map(({ at }) => ease(time - at, ...COMES.doors) * (1 - ease(time - at, 0.75, COMES.over)));
    const goes = this.goes.map(({ at }) => 1 - ease(time - at, GOES.walks[1], GOES.over));
    return Math.max(0, ...comes, ...goes);
  }

  /** Whoever is on the way just now, for the number over the doors: those who come have not quite arrived yet. */
  travelling(time: number): { readonly person: TeamPerson; readonly leaves: boolean } | null {
    const going = this.goes.find(({ at }) => time - at > GOES.over);
    if (going) return { person: going.person, leaves: true };
    const coming = [...this.comes.values()].find(({ at }) => time - at < 0.3);
    return coming ? { person: coming.person, leaves: false } : null;
  }
}

/** Somebody walks into the cabin: smaller and gone at the end. */
export function walkIn(person: TeamPerson, share: number, time: number): Prop {
  const at = { x: mix(person.at.x, CABIN.x, share), y: mix(person.at.y, CABIN.y, share) };
  return {
    y: at.y,
    draw: (ctx: Ctx): void => {
      ctx.save();
      ctx.translate(at.x, at.y);
      ctx.scale(SCALE * mix(1, 0.88, share), SCALE * mix(1, 0.88, share));
      fade(ctx, 1 - clamp01((share - 0.8) / 0.2));
      const { carry: _, tag: __, ...plain } = person;
      drawPerson(ctx, { ...plain, own: false, at: { x: 0, y: 0 }, facing: { x: 0, y: share > 0.6 ? 1 : -1 }, gait: share < 1 ? 0.8 : 0, stride: share * 6 }, time, false);
      ctx.restore();
    },
  };
}

import { CAT_GAME } from '../../content/cat-game';
import { TEAM_TOOLS } from '../../content/team-tools';
import { clampToBox, distance, type Point } from '../../engine';
import { OFFICE } from '../../settings/office';
import { NOBODY } from '../../team/cat';
import { TEAM } from '../../team/config';
import type { ServerMessage } from '../../team/protocol';
import { OFFER_SPOTS } from '../../team/things';
import { clamp01, mix, type Ctx, type Rgb } from '../scene/paint';
import { UNMASK, drawCatFigure, drawResident, drawUnmasking, type Prop, type TeamPerson } from '../team-art';
import { placeOf } from '../team-art/floor-things';
import type { LightMap } from '../team-art/light-map';
import { ease } from '../team-art/light-map';
import { SANS, write } from '../team-art/text';
import { drawThing } from '../team-art/things-art';
import { LOOP_S, STAGE, drawToolLoop } from '../team-art/tool-loops';
import { drawOffer, drawRing, drawSunlight } from '../team-art/vote-art';
import type { Cue } from './cues';
import { fanOut } from './fan-out';
import type { TeamModel } from './model';

type Morning = Extract<ServerMessage, { t: 'morning' }>;

/**
 * The verdict, in seconds after the last ballot. The light leaves everybody but one, nothing moves and nothing
 * is heard, the hood is lifted a little, and comes down; only then the sun, and what everybody thinks of it.
 */
export const VERDICT = { dims: [0, 0.6], hoods: [0.2, 0.6], turns: [1, 1.45], lifts: [1.5, 1.75], falls: 1.75, sun: [1.95, 2.9], moves: [2, 2.4], said: 2.1, then: 3.4 } as const;
/** The choice: the others go back into the floor, the one is lifted, and flies to its place. */
const CHOICE = { sinks: [0, 0.45], lifts: [0.15, 0.7], flies: [0.95, 1.6] } as const;
/** The three come up one after the other. */
const RISE = { first: 0.15, step: 0.16, takes: 0.5 } as const;
/** Everybody's own shadow on the ring around somebody. */
const RING = { rx: 8, ry: 3.9 } as const;
/** Between the middle of somebody in the light and the next one. */
const ROOM = 10.5;
/** Between two people while it is asked who it was: a figure and its name fit in. */
const APART = 9.5;
const MACHINE: Point = OFFICE.room.rest.front;
const SCALE = 2 / 3;
/** Three of them next to each other, with a little air in between. */
const STAGE_SCALE = 0.79;

/** Whether a morning is spent in the room: there is somebody to find, or something to choose. Owls see the whole building instead. */
export const isAtHome = (model: TeamModel, morning: Morning): boolean => model.home !== null && !model.isCat && (morning.trial !== undefined || morning.tools.length > 0);

/** The votes of a morning, taken on foot in one's own room. Reads the model and draws; people walk by themselves. */
export class DawnShow {
  private verdictAt: number | null = null;
  private wonAt: number | null = null;
  private cued = 0;
  onCue: (cue: Cue) => void = () => {};

  constructor(
    private readonly model: TeamModel,
    private readonly calm: boolean,
  ) {}

  clear(): void {
    this.verdictAt = this.wonAt = null;
    this.cued = 0;
  }

  get morning(): Morning | null {
    const { stage } = this.model;
    return stage?.t === 'morning' && isAtHome(this.model, stage) ? stage : null;
  }
  isAsking(now: number): boolean {
    const { morning, model } = this;
    return morning?.trial !== undefined && model.verdict === null && model.ballot !== null && now < morning.trial.ends;
  }
  isChoosing(now: number): boolean {
    const { morning, model } = this;
    return morning !== null && morning.tools.length > 0 && now >= this.opensAt(morning) && now < morning.voteEnds && model.votes?.won == null;
  }
  private opensAt(morning: Morning): number {
    return morning.trial ? morning.trial.shows : morning.now;
  }
  /** Seconds since the ballots were counted; negative before. */
  sinceVerdict(now: number): number {
    return this.verdictAt === null ? -1 : (now - this.verdictAt) / 1000;
  }

  follow(now: number): void {
    const { morning, model } = this;
    if (!morning) return this.clear();
    if (model.verdict && this.verdictAt === null) this.verdictAt = Math.min(now, morning.trial?.ends ?? now);
    if (model.votes?.won != null && this.wonAt === null) {
      this.wonAt = now;
      this.onCue('chosen');
    }
    const age = this.sinceVerdict(now);
    if (this.verdictAt === null || age > 4) return;
    if (this.cued === 0) {
      this.cued = 1;
      this.onCue('beforeVerdict');
    }
    if (this.cued === 1 && age >= VERDICT.falls && model.verdict?.cat) {
      this.cued = 2;
      this.onCue('unmasked');
    }
  }

  /** Who is in the light just now: first the one they have pointed at, then the one it was. */
  private lit(now: number, people: ReadonlyMap<number, TeamPerson>): readonly { readonly at: Point; readonly share: number }[] {
    const { verdict } = this.model;
    const age = this.sinceVerdict(now);
    if (!verdict || age < 0) return [];
    const spotOf = (id: number | undefined): Point => (id === undefined ? MACHINE : (people.get(id)?.at ?? MACHINE));
    const turned = this.calm ? 1 : ease(age, ...VERDICT.turns);
    const over = 1 - ease(age, ...VERDICT.sun) * 0.65;
    const [first, last] = [spotOf(verdict.accused?.id), spotOf(verdict.cat?.id)];
    return first === last ? [{ at: last, share: over }] : [{ at: first, share: (1 - turned) * over }, { at: last, share: turned * over }];
  }

  /** What the morning does to somebody: hoods go up and down, and everybody has an opinion. */
  poseOf(id: number, now: number): Partial<TeamPerson> {
    const { verdict } = this.model;
    const age = this.sinceVerdict(now);
    if (!verdict || age < 0) return {};
    const up = this.calm ? 0 : ease(age, ...VERDICT.hoods);
    const moves = ease(age, ...VERDICT.moves);
    const suspect = id === verdict.cat?.id || id === verdict.accused?.id;
    if (id === verdict.accused?.id && id !== verdict.cat?.id) return moves > 0 ? { dismay: 1 - ease(age, 3.6, 4.4), hood: up * (1 - moves) } : { hood: up };
    if (suspect) return age < VERDICT.falls ? { hood: up + 0.12 * ease(age, ...VERDICT.lifts) } : {};
    if (moves === 0) return {};
    const good = verdict.k === 'caught' || verdict.k === 'noCatRight';
    const settle = Math.max(0, age - VERDICT.moves[1]);
    const jump = this.calm ? 0 : Math.sin(moves * Math.PI) * 3 + Math.abs(Math.sin(settle * 5 + id)) * 1.8 * Math.exp(-settle);
    return good && age < 4.4 ? { cheer: 'both', hop: jump } : age < 3 ? { dismay: 1 - ease(age, 2.6, 3), hop: jump * 0.6 } : {};
  }

  /** They make room for whoever is in the light: in the picture only, nobody has walked. */
  makingRoom(people: readonly TeamPerson[], now: number): readonly TeamPerson[] {
    const age = this.sinceVerdict(now);
    const { verdict } = this.model;
    if (!verdict || age < 0) return people;
    const all = new Map(people.flatMap((p) => (p.key === undefined ? [] : [[p.key, p] as const])));
    // And back to where they really are before the tools come out
    const shares = (this.calm ? 1 : ease(age, 0.05, 0.65)) * (1 - ease(age, 5.4, 6.4));
    /** So many have gone to this side already. */
    const beside = new Map<string, number>();
    const lit = [verdict.accused?.id, verdict.cat?.id].flatMap((id) => (id === undefined ? [] : [id]));
    return people.map((p) => {
      if (p.key === undefined || lit.includes(p.key)) return p;
      let { x, y } = p.at;
      for (const id of lit) {
        const at = all.get(id)?.at;
        if (!at) continue;
        const [dx, dy] = [x - at.x || 0.5, y - at.y];
        // Far enough for a whole figure in between; never in front of them
        const side = `${id} ${Math.sign(dx)}`;
        const nth = beside.get(side) ?? 0;
        if (Math.abs(dy) >= 9 || Math.abs(dx) >= ROOM) continue;
        beside.set(side, nth + 1);
        const out = (ROOM + nth * 6.5 - Math.abs(dx)) * shares;
        if (out > 0) [x, y] = [x + Math.sign(dx) * out, mix(y, Math.min(y, at.y + 1), shares)];
      }
      return { ...p, at: { x: Math.min(93, Math.max(7, x)), y } };
    });
  }

  /** Everybody's own way aside, as far as it has gone. */
  private readonly aside = new Map<number, Point>();
  /**
   * While something is asked, whoever stands with somebody stands beside them, and not in front of them:
   * in the picture only. Those who walk are where they are, and so are we and the one we mean.
   */
  spreading(people: readonly TeamPerson[], now: number, dt: number, pending: Pending | null): readonly TeamPerson[] {
    if (!this.isAsking(now) && !this.isChoosing(now)) {
      this.aside.clear();
      return people;
    }
    const { model } = this;
    const all = new Map(people.flatMap((p) => (p.key === undefined ? [] : [[p.key, p.at] as const])));
    const fixed = new Set([...people.filter((p) => p.own || (p.gait ?? 0) > 0.1).map((p) => p.key!), pending?.id ?? model.ballot?.mine ?? -1]);
    const goals = fanOut(all, fixed, APART);
    return people.map((p) => {
      if (p.key === undefined) return p;
      const { x, y } = goals.get(p.key)!;
      const from = this.aside.get(p.key) ?? { x: 0, y: 0 };
      const quick = this.calm ? 1 : 1 - Math.exp(-dt * 7);
      const way = { x: mix(from.x, x, quick), y: mix(from.y, y, quick) };
      this.aside.set(p.key, way);
      return { ...p, at: { x: Math.min(93, Math.max(7, p.at.x + way.x)), y: Math.min(93, Math.max(34, p.at.y + way.y)) } };
    });
  }

  /** In a pile of people: whom we mean stands out, and those around them step back. */
  standingOut(people: readonly TeamPerson[], now: number, pending: Pending | null): readonly TeamPerson[] {
    if (!this.isAsking(now)) return people;
    const id = pending?.id ?? this.model.ballot?.mine ?? null;
    const at = id === null || id === NOBODY ? undefined : people.find((p) => p.key === id)?.at;
    if (!at) return people;
    return people.map((p) => {
      if (p.key === id) return { ...p, tag: 'first' as const, lift: (p.lift ?? 0) + 4 };
      return p.own || Math.abs(p.at.x - at.x) > 10 || Math.abs(p.at.y - at.y) > 10 ? p : { ...p, faded: true, tag: 'badge' as const };
    });
  }

  /** Whoever it was: drawn with ears, instead of as everybody else. */
  unmasked(person: TeamPerson, now: number, time: number): Prop | null {
    const age = this.sinceVerdict(now);
    if (person.key === undefined || person.key !== this.model.verdict?.cat?.id || age < VERDICT.falls) return null;
    const { at, hood: _, ...rest } = person;
    return {
      y: at.y, alive: true,
      draw: (ctx) => {
        ctx.save();
        ctx.translate(at.x, at.y);
        ctx.scale(SCALE, SCALE);
        drawUnmasking(ctx, { ...rest, own: false }, UNMASK.falls + (age - VERDICT.falls), time, this.calm);
        ctx.restore();
      },
    };
  }

  /** Under the people: around whom, and around what, they stand. */
  drawRings(ctx: Ctx, people: ReadonlyMap<number, TeamPerson>, now: number, time: number, pending: Pending | null = null): void {
    const { model, calm } = this;
    const { ballot, morning } = { ballot: model.ballot, morning: this.morning };
    if (!morning) return;
    const beat = calm ? 0 : time;
    const fades = 1 - ease(this.sinceVerdict(now), 0.9, 1.5);
    if (ballot && fades > 0 && (model.verdict || this.isAsking(now))) {
      const around = (id: number) => ballot.stands.filter(([, by]) => by === id).flatMap(([who]) => (people.has(who) ? [{ at: people.get(who)!.at, color: people.get(who)!.hoodie }] : []));
      for (const id of ballot.suspects) {
        const at = people.get(id)?.at;
        const voters = around(id);
        const mind = pending?.id === id ? pending.share : 0;
        if (at && (voters.length > 0 || mind > 0 || (id !== model.id && ballot.mine === null && !model.verdict))) drawRing(ctx, at, RING.rx, RING.ry, voters, fades, beat, mind);
      }
      drawRing(ctx, { x: MACHINE.x, y: MACHINE.y - 0.4 }, 6, 2.6, around(NOBODY).map((v, i) => (distance(v.at, MACHINE) > 6 ? v : { ...v, at: { x: MACHINE.x + (i % 2 ? 4 : -4), y: MACHINE.y + 1 } })), fades, beat, pending?.id === NOBODY ? pending.share : 0);
    }
    if (!this.isChoosing(now)) return;
    morning.tools.forEach((_, i) => {
      const spot = OFFER_SPOTS[i]!;
      const voters = [...people.values()].filter((p) => {
        // Where they are, not where the picture has moved them
        const at = model.figures.get(p.key ?? -1)?.last ?? p.at;
        return distance(at, spot) <= TEAM.vote.reach && nearestOffer(at) === i;
      }).map((p) => ({ at: p.at, color: p.hoodie }));
      drawRing(ctx, spot, 7.4, 3.6, voters, ease(this.sinceOpen(now), 0.4, 0.9), beat);
    });
  }
  /** The names of the three hang where two stations have theirs, and nobody needs those now. */
  get coversSigns(): boolean {
    const { morning } = this;
    return morning !== null && morning.tools.length > 0 && (!morning.trial || this.model.verdict !== null);
  }
  private sinceOpen(now: number): number {
    return this.morning ? (now - this.opensAt(this.morning)) / 1000 : -1;
  }

  props(now: number, time: number, unit: number): readonly Prop[] {
    const { morning, model, calm } = this;
    if (!morning) return [];
    const props: Prop[] = [];
    if (this.isAsking(now) || (model.verdict && !model.verdict.cat && now < (morning.trial?.shows ?? 0))) {
      // Asleep next to the machine, and for once not guilty of anything
      props.push({ y: 87.4, draw: (ctx) => {
        ctx.save();
        ctx.translate(57.4, 87.2);
        if (model.verdict?.resident) drawResident(ctx, model.verdict.resident, time, calm);
        else drawCatFigure(ctx, 'duman', 'nap', time, { calm });
        ctx.restore();
        if (!model.verdict) write(ctx, CAT_GAME.vote.nobody, 57.8, 90.4, { size: Math.max(2.3, 11 / unit), fill: '#fff1d6', align: 'center', weight: 800, family: SANS, outline: '#0c111c' });
      } });
    }
    const won = model.votes?.won ?? null;
    const [open, decided] = [this.sinceOpen(now), this.wonAt === null ? -1 : (now - this.wonAt) / 1000];
    if (open < 0) return props;
    morning.tools.forEach((tool, i) => {
      const spot = OFFER_SPOTS[i]!;
      const up = calm ? 1 : ease(open, RISE.first + i * RISE.step, RISE.first + i * RISE.step + RISE.takes);
      const mine = won === i;
      const over = decided < 0 && now >= morning.voteEnds;
      const down = mine ? ease(decided, ...CHOICE.flies) : decided >= 0 || over ? ease(over ? (now - morning.voteEnds) / 1000 : decided, ...CHOICE.sinks) : 0;
      props.push({ y: spot.y - 1, draw: (ctx) => {
        if (!mine || decided < CHOICE.flies[0]) return drawOffer(ctx, tool, spot, { risen: up * (1 - down), won: mine ? ease(decided, ...CHOICE.lifts) : null }, time);
        const to = placeOf(tool);
        const from = { x: spot.x, y: spot.y - 12 };
        drawThing(ctx, tool, { x: mix(from.x, to.x, down), y: mix(from.y, to.y, down) - Math.sin(down * Math.PI) * 8 }, mix(0.95, 0.74, down), time);
      } });
    });
    return props;
  }

  /** Above each stand the thing shows what it does, one after the other, with its name on top: nobody can stand in front of that. */
  drawStages(ctx: Ctx, now: number, time: number, unit: number): void {
    const { morning, model, calm } = this;
    if (!morning) return;
    const [open, won] = [this.sinceOpen(now), model.votes?.won ?? null];
    if (open < 0 || (won === null && now >= morning.voteEnds)) return;
    const decided = this.wonAt === null ? -1 : (now - this.wonAt) / 1000;
    const from = RISE.first + (morning.tools.length - 1) * RISE.step + RISE.takes;
    const turn = Math.floor(Math.max(0, open - from) / LOOP_S) % morning.tools.length;
    const own = model.figure?.last;
    // Whoever stands at one wants to see that one
    const at = own && distance(own, OFFER_SPOTS[nearestOffer(own)]!) <= TEAM.vote.reach ? nearestOffer(own) : -1;
    morning.tools.forEach((tool, i) => {
      const spot = OFFER_SPOTS[i]!;
      const up = calm ? 1 : ease(open, RISE.first + i * RISE.step + 0.2, RISE.first + i * RISE.step + RISE.takes + 0.2);
      const away = decided < 0 ? 1 : won === i ? 1 - ease(decided, 0.7, CHOICE.flies[0]) : 1 - ease(decided, 0, 0.3);
      const plays = open >= from && (at >= 0 && at < morning.tools.length ? at === i : turn === i);
      const alive = up * away;
      const foot = { x: spot.x, y: spot.y - 20 };
      drawToolLoop(ctx, tool, foot, STAGE_SCALE, ((open - from) % LOOP_S) / LOOP_S, { alive: alive * (plays ? 1 : 0.62), time, calm: calm || !plays });
      if (alive < 0.4) return;
      const words = TEAM_TOOLS[tool].name.split(' ');
      // Smaller letters before any of them is lost
      const size = Math.min(3.1, Math.max(2.2, 11.5 / unit), 25 / Math.max(...words.map((w) => w.length)));
      words.forEach((word, n) => write(ctx, word, spot.x, foot.y - STAGE.h * STAGE_SCALE - 1.9 - (words.length - 1 - n) * size * 1.02, { size, fill: plays ? '#ffffff' : '#fff1d6', align: 'center', weight: 800, family: SANS, maxWidth: 16.5, outline: '#0c111c' }));
    });
  }

  /** The room before the sun is in it, and where the light is. */
  light(lights: LightMap, people: ReadonlyMap<number, TeamPerson>, now: number): void {
    const warm: Rgb = [255, 226, 178];
    for (const { at, share } of this.lit(now, people)) lights.pool(at.x, at.y - 6, 19, 17, warm, 0.85 * share);
    const { morning } = this;
    if (!morning || morning.tools.length === 0 || this.sinceOpen(now) < 0) return;
    const { won = null } = this.model.votes ?? {};
    const rises = ease(this.sinceOpen(now), 0, 0.8);
    if (won === null) lights.pool(50, 55, 40, 16, warm, 0.6 * rises * (now < morning.voteEnds ? 1 : 0));
    else lights.pool(OFFER_SPOTS[won]!.x, 50, 20, 18, warm, 0.8);
  }
  /** How bright the rest is. */
  ambient(now: number): number {
    const age = this.sinceVerdict(now);
    if (age < 0) return 178;
    return mix(mix(178, 62, ease(age, ...VERDICT.dims)), 190, ease(age, ...VERDICT.sun));
  }

  /** 0..1: everything outside this one room holds its breath as well. */
  hush(now: number): number {
    const age = this.sinceVerdict(now);
    return age < 0 ? 0 : ease(age, ...VERDICT.dims) * (1 - ease(age, ...VERDICT.sun));
  }

  /** The sun is the clock: it has the whole floor when time is up. */
  drawSun(ctx: Ctx, now: number): void {
    const { morning } = this;
    if (!morning) return;
    const age = this.sinceVerdict(now);
    const share = (from: number, to: number): number => clamp01((now - from) / Math.max(1, to - from));
    if (age >= 0 && now < (morning.trial?.shows ?? 0)) {
      const comes = ease(age, ...VERDICT.sun);
      return drawSunlight(ctx, mix(20, 118, comes), 0.75 * comes);
    }
    const until = this.isAsking(now) ? morning.trial!.ends : now < morning.voteEnds ? morning.voteEnds : morning.next;
    const from = this.isAsking(now) ? morning.now : now < morning.voteEnds ? this.opensAt(morning) : morning.voteEnds;
    drawSunlight(ctx, mix(14, 112, share(from, until)), 0.7);
  }
}

/** What we are about to say by standing here: about whom (0: there was no cat), and 0..1 of the time it takes. */
export interface Pending {
  readonly id: number;
  readonly share: number;
}

const nearestOffer = (at: Point): number => OFFER_SPOTS.map((spot, i) => ({ i, away: distance(at, spot) })).sort((a, b) => a.away - b.away)[0]!.i;

/** Places around somebody, near enough to be with them; in front of them only if there is no other, because it is them everybody wants to see. */
const AROUND: readonly Point[] = [[6.2, 0.6], [5.2, 3], [3.6, 4.8], [5.4, -2.6], [3.8, -4.4]].flatMap(([x, y]) => [{ x: x!, y: y! }, { x: -x!, y: y! }]);
/**
 * Where to stand so that the room takes us to be with `target` and with nobody else: they have to be the
 * nearest, whoever they point at themselves out of reach, and the coffee machine as well: it has a meaning of its own.
 */
export function standWith(target: Point, from: Point, others: readonly Point[], pointedAt: Point | null): Point {
  const spots = AROUND.map(({ x, y }) => clampToBox({ x: target.x + x, y: target.y + y }, OFFICE.room.floor)).map((spot) => {
    const own = distance(spot, target);
    const clear = Math.min(1.2, own > TEAM.vote.reach - 0.3 ? -9 : 9, distance(spot, MACHINE) - TEAM.vote.machine, ...others.map((o) => distance(spot, o) - own), ...(pointedAt ? [distance(spot, pointedAt) - TEAM.vote.reach] : []));
    return { spot, clear, away: distance(spot, from) + (spot.y - target.y > 2 ? 14 : 0) };
  });
  const most = Math.max(...spots.map((s) => s.clear));
  return spots.filter((s) => s.clear >= most - 0.05).sort((a, b) => a.away - b.away)[0]!.spot;
}

/** Next to somebody or something, on the side one comes from: close enough to be with them, and not in front of their face. */
export function beside(target: Point, from: Point, reach = 5.4): Point {
  const [dx, dy] = [from.x - target.x, from.y - target.y];
  const far = Math.hypot(dx, dy);
  const [ux, uy] = far < 0.5 ? [0.9, 0.4] : [dx / far, dy / far];
  // Straight above or below, one would stand behind the other
  const x = Math.abs(ux) < 0.55 ? 0.8 * (ux < 0 ? -1 : 1) : ux;
  return { x: target.x + x * reach, y: target.y + uy * reach * 0.6 };
}

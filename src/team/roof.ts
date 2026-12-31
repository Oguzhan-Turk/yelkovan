import { FLAG } from './config';

/**
 * The vote about the flag, on the roof of the plaza: everybody throws the dart with their own face on it at one other
 * person, where all can see it, and may think better of it while it lasts. Pure: who stands there, who throws and what time
 * it is go in. The room (room.ts) knows people; what the building remembers is in flag.ts.
 */
export interface Standing {
  /** Somebody with two tabs stands here once. */
  readonly id: number;
  /** Has a line right now. Whoever has none keeps their place for as long as the room keeps it. */
  readonly here: boolean;
  /** Has the flag: nobody can throw at them. */
  readonly holds: boolean;
  /** The building knows them, so the flag can be theirs. */
  readonly known: boolean;
}
export interface Dart {
  readonly by: number;
  readonly at: number;
}
/** `throw`: everybody. `tie`: whoever has had the flag decides between those that are level. `done`: it has changed hands. `off`: nothing comes of it. */
export type RoofStage = 'throw' | 'tie' | 'done' | 'off';

export const canHave = ({ holds, known }: Standing): boolean => known && !holds;
/** Enough people for it, and everybody has somebody to throw at. */
export const enoughFor = (folk: readonly Standing[]): boolean => folk.length >= FLAG.people && folk.filter(canHave).length >= 2;

export class RoofVote {
  stage: RoofStage = 'throw';
  /** Each dart where it is now, in the order they have landed. */
  darts: readonly Dart[] = [];
  /** Those who are level, while the one before decides. */
  tied: readonly number[] = [];
  /** Whoever decides. */
  judge: number | null = null;
  winner: number | null = null;
  /** End of the stage. */
  ends: number;
  /** When each has thrown last. */
  private readonly lastThrow = new Map<number, number>();
  /** All of them have thrown: the last seconds run. */
  private isEnding = false;
  /** Whatever happens, no dart flies after this. */
  private readonly latest: number;

  constructor(now: number) {
    this.ends = this.latest = now + FLAG.throwMs;
  }

  /** Whether it was a throw. */
  throwAt(by: number, at: number, now: number, folk: readonly Standing[]): boolean {
    const target = folk.find((p) => p.id === at);
    if (by === at || now - (this.lastThrow.get(by) ?? -Infinity) < FLAG.apartMs || !target || !canHave(target) || !folk.some((p) => p.id === by && p.here)) return false;
    if (this.stage === 'tie') {
      if (by !== this.judge || !this.tied.includes(at)) return false;
      this.land(by, at);
      this.settle(at, now);
      return true;
    }
    if (this.stage !== 'throw' || now >= this.ends || this.darts.some((d) => d.by === by && d.at === at)) return false;
    this.lastThrow.set(by, now);
    this.land(by, at);
    this.hurry(now, folk);
    return true;
  }
  /** Their dart, taken from wherever it was. */
  private land(by: number, at: number): void {
    this.darts = [...this.darts.filter((d) => d.by !== by), { by, at }];
  }
  private hasAll(folk: readonly Standing[]): boolean {
    return folk.every((p) => !p.here || this.darts.some((d) => d.by === p.id));
  }
  /** Everybody has thrown: it is over in a moment, unless somebody still changes their mind. */
  private hurry(now: number, folk: readonly Standing[]): void {
    const isOver = this.hasAll(folk);
    this.ends = isOver ? Math.min(this.latest, now + FLAG.settleMs) : this.latest;
    this.isEnding = isOver;
  }

  /** Time has passed, or somebody has come or gone. Whether anything is different now. */
  step(now: number, folk: readonly Standing[]): boolean {
    if (this.stage === 'done' || this.stage === 'off') return false;
    if (!enoughFor(folk)) {
      this.stage = 'off';
      this.ends = now;
      return true;
    }
    const before = JSON.stringify([this.stage, this.darts, this.tied, this.ends > now + FLAG.settleMs]);
    const has = (id: number): boolean => folk.some((p) => p.id === id);
    const isTarget = (id: number): boolean => folk.some((p) => p.id === id && canHave(p));
    this.darts = this.darts.filter((d) => has(d.by) && isTarget(d.at));
    if (this.stage === 'throw') {
      // Whoever was still thinking may just have left; or somebody is back, or free again, and has theirs in the hand
      if (this.hasAll(folk) !== this.isEnding) this.hurry(now, folk);
      if (now >= this.ends) this.count(now, folk);
    } else {
      this.tied = this.tied.filter(isTarget);
      if (this.tied.length < 2 || now >= this.ends || !folk.some((p) => p.id === this.judge && p.here)) this.settle(this.first(this.tied.length > 0 ? this.tied : this.leaders()), now);
    }
    return JSON.stringify([this.stage, this.darts, this.tied, this.ends > now + FLAG.settleMs]) !== before;
  }

  private onto(id: number): number {
    return this.darts.filter((d) => d.at === id).length;
  }
  private leaders(): readonly number[] {
    const all = [...new Set(this.darts.map((d) => d.at))];
    const most = Math.max(0, ...all.map((id) => this.onto(id)));
    return all.filter((id) => this.onto(id) === most);
  }
  /** Of those who are level, whoever had all of their darts first. */
  private first(level: readonly number[]): number | null {
    const full = (id: number): number => this.darts.reduce((last, d, i) => (d.at === id ? i : last), -1);
    return [...level].sort((a, b) => full(a) - full(b))[0] ?? null;
  }
  private count(now: number, folk: readonly Standing[]): void {
    // One or two alone do not give it away, unless the others have thrown before they went
    if (Math.max(this.darts.length, folk.filter((p) => p.here).length) < FLAG.people) return this.settle(null, now);
    const level = this.leaders();
    const judge = folk.find((p) => p.holds && p.here);
    if (level.length < 2 || !judge) return this.settle(this.first(level), now);
    this.stage = 'tie';
    this.tied = level;
    this.judge = judge.id;
    this.ends = now + FLAG.tieMs;
  }
  /** null: nobody has thrown anything. */
  private settle(winner: number | null, now: number): void {
    this.winner = winner;
    this.stage = winner === null ? 'off' : 'done';
    this.ends = winner === null ? now : now + FLAG.showMs;
  }
  dartsOn(id: number): number {
    return this.onto(id);
  }
}

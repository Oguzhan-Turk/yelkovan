import { ACTIONS, CONFIG, clampToBox, createRng, distance, shuffled, stationOf, temperOf, type Action, type Point, type Setting } from '../engine';
import { believes, hearingTime, readingTime, trusts, type Trust } from '../engine/bot';
import { deriveSeed, type Rng } from '../engine/rng';
import { OFFICE } from '../settings/office';
import { BASEMENT, BASEMENT_ROOM, OFFICE_ELEVATOR, RIDING, type Place } from './building';
import { inPrankReach, NOBODY, prankSpot, PRANKS, type PrankKind, type Trace } from './cat';
import { TEAM } from './config';
import {
  DOT, handsOf, PROTOCOL, type AlarmInfo, type BlackoutInfo, type Dot, type FloorBrief, type Goods, type NightRules, type OwnNumbers, type PersonInfo, type ServerMessage,
} from './protocol';
import { CLOCK_HOOK, isLoot, isSupply, isTool, LOOT, LOOT_SPOTS, OFFER_SPOTS, paceWith, SHELVES, spotOf, TOOL_SPOTS, type Loot, type Supply, type Thing, type Tool } from './things';
import type { Transport } from './transport';

export interface TeamBotSkill {
  /** Seconds from standing at a station to pressing a button, for an alarm of the usual length. */
  readonly readSeconds: number;
  /** Share of answers that are wrong. */
  readonly errorRate: number;
  /** Share of the bluffs it falls for with time to spare; twice that at the last moment. */
  readonly gullible: number;
  readonly trust: Trust;
  /** Goes for coffee when energy is below this, 0..100. */
  readonly restBelow: number;
  /** Seconds it takes to notice a new alarm and to make up one's mind to go. */
  readonly noticeSeconds: number;
  /** Share of alarms on which it goes along with what the others do, instead of just running to the nearest one. */
  readonly teamwork: number;
  /** Helps out on another floor once its own has fallen. */
  readonly roves: boolean;
  /** Share of the traces of a hidden cat at which it noticed who had been standing there. */
  readonly watchful: number;
  /** Waits at a station for whoever brings the thing, instead of leaving the whole way to one. */
  readonly passes: boolean;
  /** How likely it is to see to the floor's tools tonight. */
  readonly handy: number;
  /** With lamps burning, leaves an alarm it is not sure about to somebody else. */
  readonly careful: boolean;
  /** How likely it is to go to another floor in a night, and how often that is for something that lies there. */
  readonly wanders: number;
  readonly loots: number;
  /** "Everybody parks": keeps to a station or two of its own. `strict`: never leaves them for anything. `rested`: only for coffee. `own`: only for what its own alarms need. For finding out whether that is a way to win. */
  readonly parks?: 'strict' | 'own' | 'rested';
}
/** How often somebody who is about to be wrong feels it, and how often without a reason. */
const DOUBTS = { rightly: 0.6, wrongly: 0.05 };
/** Quick, careful and perfectly coordinated: made for exercising the rules, not for judging the balance. */
export const TEAM_BOT: TeamBotSkill = { readSeconds: 1.4, errorRate: 0.08, gullible: 0.08, trust: 'known', restBelow: 30, noticeSeconds: 0, teamwork: 1, roves: true, watchful: 0.3, passes: true, handy: 1, careful: false, wanders: 0, loots: 0 };

/** What people around an office are like, for tuning the difficulty. */
export const PEOPLE = {
  /** Plays a lot, talks a lot. */
  strong: { readSeconds: 1.4, errorRate: 0.06, gullible: 0.07, trust: 'known', restBelow: 30, noticeSeconds: 0.3, teamwork: 0.9, roves: true, watchful: 0.3, passes: true, handy: 0.9, careful: true, wanders: 0.25, loots: 0.4 },
  usual: { readSeconds: 2.2, errorRate: 0.12, gullible: 0.14, trust: 'never', restBelow: 25, noticeSeconds: 0.7, teamwork: 0.7, roves: true, watchful: 0.2, passes: true, handy: 0.7, careful: true, wanders: 0.2, loots: 0.35 },
  /** Here for the first time, reading every word. */
  weak: { readSeconds: 3.2, errorRate: 0.2, gullible: 0.22, trust: 'never', restBelow: 15, noticeSeconds: 1.2, teamwork: 0.5, roves: true, watchful: 0.12, passes: true, handy: 0.5, careful: false, wanders: 0.15, loots: 0.3 },
} as const satisfies Record<string, TeamBotSkill>;

/**
 * The co-workers of colleague.ts: one of each among every four. Tuned so that one ordinary player among
 * them sees the whole building through about every other time, like a mixed group of real people
 * (colleague.test.ts).
 */
export const COWORKERS: readonly TeamBotSkill[] = [
  // The good one
  PEOPLE.strong,
  // Believes what stations say
  { ...PEOPLE.usual, errorRate: 0.08, gullible: 0.4 },
  // Slow, but reads to the end
  { ...PEOPLE.weak, errorRate: 0.08, gullible: 0.1 },
  PEOPLE.usual,
];

/** Answers by alarm text. The server never sends them, so a bot has to have read the script. */
export function answersOf(setting: Setting): Map<string, Action> {
  const answers = new Map<string, Action>();
  for (const { lines } of Object.values(setting.voices)) {
    for (const action of ACTIONS) for (const { alarm } of lines[action]) answers.set(alarm.text, action);
  }
  for (const { parts } of setting.chains) for (const { alarm, answer } of parts) answers.set(alarm.text, answer);
  return answers;
}
const ANSWERS = answersOf(OFFICE);
const TEMPERS = new Map(OFFICE.room.stations.map(({ id }) => [id, temperOf(OFFICE.voices[id]!)]));

/** Stations next to each other come one after the other, so whoever keeps two has neighbours. */
const RING = ['ana-sayfa', 'arama', 'odeme', 'giris', 'uygulama', 'bildirim'] as const;

/** When a cat goes for its three pranks, in shares of the night: from, and how much later at most. */
const PROWLS = [[0.08, 0.2], [0.36, 0.2], [0.64, 0.2]] as const;
/** This sure about somebody, a bot votes for them. */
const CONVINCED = 0.4;
/** Of what a bot believes to have seen, this much was somebody else. */
const MISTAKEN = 0.25;
/** Of the bots with no idea, those who say that there was no cat: after no trace at all, and after a single one. */
const BELIEVES_IN_NONE = [0.8, 0.4] as const;
/** How long a bot remembers who stood where. */
const MEMORY_MS = TEAM.cat.delayMs + 1_000;

/** What a co-worker has seen of a real person on its floor. */
interface Colleague {
  readonly id: number;
  at: Point;
  /** The alarm they walk to or stand at; 0 for none. */
  claim: number;
  /** On the room's clock, since when they stand where they are; null while they walk. */
  stands: number | null;
}

/** What somebody is on the way to do about an alarm. */
interface Task {
  /** `wait`: at the station, for whoever brings the thing. */
  readonly do: 'answer' | 'fetch' | 'wait';
  readonly alarm: AlarmInfo;
}
/** A trip to another floor. */
interface Trip {
  readonly at: number;
  readonly to: Place;
  readonly loot: boolean;
}

interface Prowl {
  readonly k: PrankKind;
  readonly station: string | null;
  /** On the room's clock. */
  readonly from: number;
}

/**
 * A simulated player who knows nothing but what a real client is told. Used to tune the
 * balance, to play whole games in tests and to load the server. `think` is to be called
 * every `TEAM.stepMs`.
 */
export class TeamBot {
  id = 0;
  key: string | null = null;
  host = 0;
  people: readonly PersonInfo[] = [];
  at: Place = -1;
  phase: 'lobby' | 'draw' | 'night' | 'morning' | 'end' = 'lobby';
  brief: readonly FloorBrief[] = [];
  blackout: BlackoutInfo | null = null;
  /** When the light went out, on the room's clock. */
  private darkSince = 0;
  end: Extract<ServerMessage, { t: 'end' }> | null = null;
  own: OwnNumbers | null = null;
  /** Switched off, it only listens. */
  idle = false;
  readonly heard = new Map<string, number>();

  private transport: Transport;
  private position: Point = { x: 50, y: 60 };
  private walked = false;
  private rules: NightRules | null = null;
  private alarms = new Map<number, AlarmInfo>();
  private dots: readonly Dot[] = [];
  private energy = 100;
  private readingId = 0;
  private read = 0;
  private pressed = new Set<number>();
  private hour = 0;
  /** The room's clock, as of its last word. */
  private now = 0;
  /** Alarm the bot has decided on, and what it still takes to get moving. */
  private goal: Pick<Task, 'do'> & { readonly id: number } = { do: 'answer', id: 0 };
  private goods: Goods | null = null;
  /** Alarms left to somebody who is surer of them, and what has been made up about the one in front. */
  private readonly leftAlone = new Set<number>();
  private mind: { readonly id: number; readonly wrong: Action | null; readonly unsure: boolean } | null = null;
  private handy = false;
  /** A real person was on this floor as the night began, and nobody real has had a tool since. */
  private holdsBack = false;
  private trip: Trip | null = null;
  private tripEnds = Infinity;
  /** Guests it has made up its mind about, by what they are doing. */
  private readonly eyes = new Map<string, boolean>();
  private readonly foretold = new Map<string, number>();
  private readonly opened = new Map<number, number>();
  /** When somebody has put something into its hands last. */
  private passedAt = -Infinity;
  /** Where everybody is, since when, and which way they went last. */
  private stillAt = new Map<number, { x: number; y: number; since: number; dx: number; dy: number }>();
  /** In the morning: where it stands to have its say. */
  private stand: Point | null = null;
  /** Whom it is on the way to accuse. */
  private meant: number | null = null;
  /** Whom the room takes it to accuse, from which side it tries, and since when it stands there. */
  private standsFor: number | null = null;
  private side = 0;
  private arrivedAt = 0;
  private tools: readonly Tool[] = [];
  private hesitation = 0;
  /** Seconds since pressing for a part of the chain that somebody else turned out to hold. */
  private inVain = 0;
  private votes = 0;
  private readonly rng: Rng;
  /** Dice for trips to other floors, tools, and whom to keep an eye on: the rest of a game stays the same without them. */
  private readonly wander: Rng;
  private readonly eye: Rng;
  /** Dice for everything about the hidden cat, so that a game without one stays the same. */
  private readonly whims: Rng;
  /** Its own pranks, still to do; null when it is not the cat. */
  prowls: Prowl[] | null = null;
  private stood = 0;
  /** The real people on the floor, for a co-worker, and when it goes on working after an answer. */
  private colleagues = new Map<number, Colleague>();
  private breathesUntil = -Infinity;
  private nightBegan = 0;
  /** Who stood where in the last few seconds, and how much that says about whom. */
  private memory: { readonly at: number; readonly dots: readonly Dot[] }[] = [];
  private readonly suspicion = new Map<number, number>();
  private tracesSeen = 0;
  /** When it votes: on the perk, and on the cat, with those on the list. */
  private pollsAt = 0;
  private accusesAt = Infinity;
  private suspects: readonly number[] = [];
  verdict: Extract<ServerMessage, { t: 'verdict' }> | null = null;
  /** All it has heard, over every round. */
  readonly verdicts: Extract<ServerMessage, { t: 'verdict' }>[] = [];

  constructor(
    transport: Transport,
    private readonly name: string,
    private readonly watch = false,
    private readonly skill: TeamBotSkill = TEAM_BOT,
    seed = 1,
    /** The secret id of its profile. */
    private readonly who: string | null = null,
    /** Its dice for everything about the hidden cat; from `seed` when left out. */
    whims = deriveSeed(seed, 0xca7),
  ) {
    this.rng = createRng(deriveSeed(seed, 0xb07));
    this.whims = createRng(whims);
    this.wander = createRng(deriveSeed(whims, 0x3a11));
    this.eye = createRng(deriveSeed(whims, 0xe1e));
    this.transport = transport;
    this.connect(transport);
  }

  /** Says hello, on a new line with the old key if there was one. */
  connect(transport: Transport): void {
    this.transport = transport;
    transport.onMessage = (m) => this.hear(m);
    transport.send({ t: 'hello', v: PROTOCOL, name: this.name, look: 'blue', watch: this.watch, key: this.key, ...(this.who === null ? {} : { who: this.who }) });
  }
  disconnect(): void {
    this.transport.close();
  }
  start(nights: number): void {
    this.transport.send({ t: 'dial', game: 'night', nights });
    this.transport.send({ t: 'call', on: true });
  }
  /** The host's switch for the hidden cats. */
  cats(on: boolean): void {
    this.transport.send({ t: 'cats', on });
  }
  again(): void {
    this.transport.send({ t: 'again' });
  }
  get me(): PersonInfo | undefined {
    return this.people.find((p) => p.id === this.id);
  }

  /** Everything a client in its place is told comes in here. */
  hear(m: ServerMessage): void {
    this.heard.set(m.t, (this.heard.get(m.t) ?? 0) + 1);
    if ('now' in m) this.now = m.now;
    switch (m.t) {
      case 'welcome':
        this.id = m.id;
        this.key = m.key;
        break;
      case 'people':
        this.host = m.host;
        this.people = m.people;
        break;
      case 'lobby':
      case 'draw':
        this.phase = m.t;
        break;
      case 'night':
        this.phase = 'night';
        this.goal = { do: 'answer', id: 0 };
        this.night = m.night;
        this.keepsFor = 0;
        this.meeting = null;
        if (m.night === 1) {
          this.handed.clear();
          this.thieves.clear();
        }
        this.leftAlone.clear();
        this.eyes.clear();
        this.foretold.clear();
        this.opened.clear();
        this.mind = null;
        this.stand = null;
        this.handy = this.wander() < this.skill.handy;
        this.holdsBack = this.withPeople;
        this.trip = this.planTrip(m.floors, m.starts, m.ends);
        this.tripEnds = Infinity;
        this.hour = 0;
        this.pressed.clear();
        this.colleagues.clear();
        this.breathesUntil = -Infinity;
        this.nightBegan = m.starts;
        this.suspicion.clear();
        this.tracesSeen = 0;
        this.memory = [];
        this.prowls = m.pranks ? this.plan(m.pranks, m.starts, m.ends) : null;
        break;
      case 'pranks':
        this.prowls = this.prowls?.filter((p) => !m.done.includes(p.k)) ?? null;
        break;
      case 'place':
        this.at = m.at;
        this.position = { x: m.x, y: m.y };
        this.rules = m.rules;
        this.alarms = new Map(m.alarms.map((a) => [a.id, a]));
        this.goods = m.goods;
        // Every floor counts its alarms from one
        this.comings.clear();
        this.awaited = null;
        this.goal = { do: 'answer', id: 0 };
        this.leftAlone.clear();
        this.pressed.clear();
        this.mind = null;
        this.readingId = 0;
        this.opened.clear();
        this.foretold.clear();
        this.dots = [];
        this.walked = false;
        break;
      case 's':
        if (m.b) this.brief = m.b;
        if (m.x && !this.blackout) this.darkSince = m.now;
        if (m.x !== undefined) this.blackout = m.x;
        if (m.at !== this.at) break;
        if (m.p) this.dots = m.p;
        if (m.g) this.goods = m.g;
        this.watchFeet();
        if (this.holdsBack && this.at === this.me?.home) this.holdsBack = !this.dots.some((d) => (isTool(handsOf(d[4])) || (d[4] & (DOT.riding | DOT.speaking)) !== 0) && this.people.some((p) => p.id === d[0] && !p.bot && p.home === this.at));
        for (const d of this.dots) if (d[0] === this.id) this.energy = d[3];
        this.remember();
        for (const event of m.ev ?? []) {
          if (event.e === 'open') this.alarms.set(event.alarm.id, event.alarm);
          if (event.e === 'close') this.alarms.delete(event.id);
          const eased = event.e === 'ease' ? this.alarms.get(event.id) : undefined;
          if (event.e === 'ease' && eased) this.alarms.set(event.id, { ...eased, ends: event.ends });
          if (event.e === 'hour') this.hour = event.hour;
          if (event.e === 'trace') this.wonder(event.trace);
          if (event.e === 'open') this.opened.set(event.alarm.id, m.now);
          if (event.e === 'fit' && this.alarms.has(event.id)) {
            const { needs: _, ...rest } = this.alarms.get(event.id)!;
            this.alarms.set(event.id, rest);
          }
          if (event.e === 'coming') {
            if (event.to === null) this.comings.delete(event.by);
            else this.comings.set(event.by, { to: event.to, thing: event.thing });
            if (event.to === this.id) this.awaited = { by: event.by, until: m.now + TEAM.bots.awaits.waitMs };
            else if (this.awaited?.by === event.by) this.awaited = null;
          }
          if (event.e === 'pass' && isSupply(event.thing) && this.people.some((p) => p.id === event.by && p.bot)) this.handed.add(event.to);
          if (event.e === 'out' && event.is === 'caught') this.thieves.add(event.who);
          if (event.e === 'pass' && event.to === this.id) this.passedAt = m.now;
          if (event.e === 'owl') this.foretold.set(event.station, event.at);
          if (event.e === 'open') this.foretold.delete(event.alarm.station);
          // What was held together has to be answered one by one now.
          if (event.e === 'chain' && event.is === 'failed') this.pressed.clear();
        }
        if (this.withPeople) this.watchPeople();
        break;
      case 'morning':
        this.phase = 'morning';
        this.tools = m.tools;
        this.stand = this.meant = this.standsFor = null;
        this.votes = m.tools.length > 0 ? 1 : 0;
        this.pollsAt = m.trial?.shows ?? m.now;
        this.accusesAt = m.trial && m.trial.ends > m.now ? m.now + 1_000 + 5_000 * this.whims() : Infinity;
        this.verdict = null;
        break;
      case 'clock':
        if (m.trial) this.pollsAt = m.trial.shows;
        break;
      case 'ballot':
        this.standsFor = m.mine;
        this.suspects = m.suspects;
        break;
      case 'verdict':
        this.verdict = m;
        this.verdicts.push(m);
        break;
      case 'end':
        this.phase = 'end';
        this.end = m;
        break;
      case 'own':
        this.own = m.numbers;
        break;
      default:
        break;
    }
  }

  think(seconds: number): void {
    if (this.idle) return;
    if (this.phase === 'morning' && !this.watch) return this.haveSay(seconds);
    if (this.phase !== 'night' || this.at === RIDING) return;
    if (this.me?.watch) return this.beOwl(seconds);
    const home = this.me?.home ?? null;
    if (home === null) return;

    const onDuty = this.isOnDuty(home);
    if (this.at === BASEMENT) {
      if (onDuty) this.walk(BASEMENT_ROOM.switches[home]!, seconds);
      else if (this.walk(BASEMENT_ROOM.elevator, seconds)) this.transport.send({ t: 'ride', to: home });
      return;
    }
    if (onDuty) return this.goods?.tools.some((t) => t.tool === 'fuse' && t.at === 'home' && !t.used) && this.skill.handy > 0 && !this.isBeaten(TOOL_SPOTS.fuse) ? this.standAt(TOOL_SPOTS.fuse, seconds) : this.takeElevator(BASEMENT, seconds);
    if (!this.rules) {
      if (!this.skill.roves) return;
      const worst = this.brief.map((f, i) => ({ ...f, i })).filter((f) => f.alive).sort((a, b) => a.meter - b.meter)[0];
      if (worst) this.takeElevator(worst.i, seconds);
      return;
    }
    if (this.awaits()) return this.stop();
    if (this.travel(home, seconds)) return;
    this.work(seconds, this.rules);
  }

  /** Is a co-worker, on a floor with real people. */
  private get withPeople(): boolean {
    const { me } = this;
    return me?.bot === true && this.people.some((p) => !p.bot && p.here && p.home === me.home);
  }

  /** The one with the lowest number takes care of the switch. Co-workers leave it to the real people for a while. */
  private isOnDuty(home: number): boolean {
    if (!this.blackout || (this.at !== home && this.at !== BASEMENT)) return false;
    const crew = this.people.filter((p) => p.home === home && p.here && (!this.me?.bot || p.bot));
    if (crew[0]?.id !== this.id) return false;
    if (!this.withPeople || this.at === BASEMENT) return true;
    return this.now - this.darkSince >= TEAM.bots.basementMs && this.blackout.held[home] !== true;
  }

  private takeElevator(to: Place, seconds: number): void {
    if (this.walk(OFFICE_ELEVATOR, seconds)) this.transport.send({ t: 'ride', to });
  }

  private work(seconds: number, rules: NightRules): void {
    const mine = this.mine;
    const resting = ((mine?.[4] ?? 0) & (DOT.brewing | DOT.waiting)) !== 0;
    if (resting && this.energy < 95) return;
    if (this.prowl(seconds, (mine?.[4] ?? 0) & DOT.holding)) return;
    if (this.lends() && ![...this.alarms.values()].some((a) => a.chain)) return this.stop();
    if (this.chase(seconds)) return;
    const task = this.decide(rules, seconds);
    if ((!this.post || this.skill.parks === 'rested') && this.energy < this.skill.restBelow && this.hour >= rules.restBrokenUntil && !task?.alarm.chain && (this.goods?.dry ?? 0) <= this.now) return this.standAt(OFFICE.room.rest.front, seconds);
    if (!task) return this.beUseful(seconds);
    if (task.do === 'fetch') return this.standAt(this.sourceOf(task.alarm.needs!), seconds);
    this.serve(task, rules, seconds);
  }

  /** To a place, and still there. True once it stands. */
  private standAt(spot: Point, seconds: number): void {
    if (this.walk(spot, seconds)) this.stop();
  }

  /** At the station: reads, makes up its mind, and presses when everything that takes is there. */
  private serve({ alarm: job }: Task, rules: NightRules, seconds: number): void {
    if (job.needs && this.hands === job.needs && this.handTo(job, seconds)) return;
    const front = stationOf(OFFICE, job.station).front;
    const byVoice = !job.needs && !job.chain;
    const speaks = this.isSpeaking && byVoice;
    // The station is far and the megaphone is near, and nobody uses it
    const { megaphone } = TOOL_SPOTS;
    if (byVoice && !speaks && this.handy && this.mayTouch(megaphone) && this.goods?.tools.some((t) => t.tool === 'megaphone' && t.at === 'home') && !this.players.some((d) => (d[4] & DOT.speaking) !== 0) && distance(this.position, megaphone) + 5 < distance(this.position, front)) {
      this.readingId = 0;
      return this.standAt(megaphone, seconds);
    }
    if (!speaks && distance(this.position, front) > rules.reach * (job.needs ? 0.35 : 0.9)) {
      this.readingId = 0;
      this.walk(front, seconds);
      return;
    }
    this.stop();
    if (this.pressed.has(job.id)) return;
    if (this.readingId !== job.id) {
      this.readingId = job.id;
      this.read = 0;
      this.mind = null;
    }
    this.read += seconds;
    const { trust } = this.skill;
    const { reading, errors } = !this.me?.bot ? { reading: 1, errors: 1 } : this.withPeople ? TEAM.bots.beside : TEAM.bots.among;
    const readSeconds = this.skill.readSeconds * reading;
    const early = job.say !== null && trusts(trust, job.sounds, TEMPERS.get(job.station)!);
    if (this.read < (early ? hearingTime(readSeconds, job.say!) : readingTime(readSeconds, job.say, job.text, CONFIG.bluff.lookSeconds))) return;
    const answer = ANSWERS.get(job.text) ?? 'restart';
    if (this.mind?.id !== job.id) {
      const fooled = job.sounds !== null && job.sounds !== answer && (early || this.rng() < believes(this.skill.gullible * errors, 1 - this.left(job)));
      const wrong = fooled ? job.sounds : this.rng() < this.skill.errorRate * errors ? ACTIONS[(ACTIONS.indexOf(answer) + 1) % 4]! : null;
      this.mind = { id: job.id, wrong, unsure: this.rng() < (wrong ? DOUBTS.rightly : DOUBTS.wrongly) };
    }
    if (this.leavesIt(job)) return void this.leftAlone.add(job.id);
    // It is on its way, or goes into its holder by itself in a moment
    if (job.needs) return;
    this.pressed.add(job.id);
    if (this.withPeople) this.breathesUntil = this.now + this.breather;
    const { wrong } = this.mind;
    this.transport.send({ t: 'act', id: job.id, a: wrong ?? answer, ...(wrong === null && early && this.read < CONFIG.bluff.lookSeconds ? { early } : {}) });
  }

  /** "Press, and risk the lamps, or leave it to somebody who is surer?" */
  private leavesIt(job: AlarmInfo): boolean {
    if (!this.skill.careful || !this.mind?.unsure || job.chain || this.post) return false;
    // Somebody who can be here in time, whatever they are at now
    const others = this.workers().some((d) => d[0] !== this.id && distance(at(d), this.position) < 45);
    return others && (this.brief[this.at]?.lamps ?? 0) >= 2 && this.left(job) > 0.4;
  }

  /** Everybody here who can do something, tired or not; owls only watch. */
  private get players(): readonly Dot[] {
    const owls = new Set(this.people.filter((p) => p.watch).map((p) => p.id));
    return owls.size === 0 ? this.dots : this.dots.filter((d) => !owls.has(d[0]));
  }
  private get mine(): Dot | undefined {
    return this.dots.find((d) => d[0] === this.id);
  }
  private get hands(): Thing | null {
    return handsOf(this.mine?.[4] ?? 0);
  }
  private get isSpeaking(): boolean {
    return ((this.mine?.[4] ?? 0) & DOT.speaking) !== 0;
  }
  /** Where the thing is to be had: on the floor, or on its shelf. */
  private sourceOf(kind: Supply, from: Point = this.position): Point {
    const lying = (this.goods?.loose ?? []).filter((l) => l.thing === kind);
    return [SHELVES[kind], ...lying].reduce((a, b) => (distance(from, b) < distance(from, a) ? b : a));
  }

  // --- Between two alarms --------------------------------------------------------------

  /** Nothing rings that would be this one's: tools, coffee for others, an owl that turns its head. */
  private beUseful(seconds: number): void {
    const { goods } = this;
    if (this.post) return this.standAt(stationOf(OFFICE, this.post[0]!).front, seconds);
    if (this.hands === 'coffee') {
      const tired = this.tiredest();
      if (!tired) return this.stop();
      this.meet(tired[0]);
      return this.standAt(beside({ x: tired[1], y: tired[2] }, this.id, 4), seconds);
    }
    if (this.hands === 'clock') return this.standAt(CLOCK_HOOK, seconds);
    if (this.hands === 'lock') return this.standAt(LOOT_SPOTS.cup, seconds);
    if (this.hands === 'thermos') {
      const cups = goods?.tools.find((t) => t.tool === 'thermos')?.cups ?? 0;
      if (cups === 0) return this.standAt(OFFICE.room.rest.front, seconds);
      const tired = this.tiredest();
      if (tired) return this.standAt(beside({ x: tired[1], y: tired[2] }, this.id, 4), seconds);
    }
    if (this.breathes) return this.stepBack(seconds);
    const idle = this.idlers();
    const nearest = (to: Point): boolean => idle.length > 0 && idle.reduce((a, b) => (distance(at(b), to) < distance(at(a), to) ? b : a))[0] === this.id;
    if (this.handy && this.hands === null && goods && this.at === this.me?.home) {
      for (const { tool, at: where } of goods.tools) {
        const done = where !== 'home' || (tool === 'clock' && goods.hung > 0) || (tool === 'lock' && goods.locked !== null) || tool === 'fuse' || tool === 'megaphone' || !this.mayTouch(TOOL_SPOTS[tool]);
        if (!done && nearest(TOOL_SPOTS[tool])) return this.standAt(TOOL_SPOTS[tool], seconds);
      }
    }
    if (this.handy && goods && goods.hung > 0 && goods.hung - this.now < 5_000 && nearest(CLOCK_HOOK)) return this.standAt(CLOCK_HOOK, seconds);
    const soon = [...this.foretold].find(([station, when]) => when > this.now - 500 && nearest(stationOf(OFFICE, station).front));
    if (soon) return this.standAt(stationOf(OFFICE, soon[0]).front, seconds);
    // Somebody is worn out, and here is nothing else to do: two cups, one for each
    if (this.hands === null && (goods?.dry ?? 0) <= this.now && this.tiredest(35) && nearest(OFFICE.room.rest.front)) return this.standAt(OFFICE.room.rest.front, seconds);
    // Back to a post of its own, ready for the next one; at another floor's there is none
    const post = this.postOf();
    if (post && this.at === this.me?.home) return this.standAt(stationOf(OFFICE, post[0]!).front, seconds);
    this.stop();
  }

  /** Says to whom it goes: only then does what it carries change hands. */
  private meet(id: number): void {
    if (this.meeting?.id === id && this.now - this.meeting.at < 5_000) return;
    this.meeting = { id, at: this.now };
    this.transport.send({ t: 'meet', id });
  }
  private meeting: { readonly id: number; readonly at: number } | null = null;
  private night = 0;
  /** Who is on the way to whom on this floor, and who to this one: it stays for them until then. */
  private readonly comings = new Map<number, { readonly to: number; readonly thing: Thing }>();
  private awaited: { readonly by: number; readonly until: number } | null = null;
  /** Real people who have been handed a part by a co-worker in this round, and guests who have been seen with what is not theirs. */
  private readonly handed = new Set<number>();
  private readonly thieves = new Set<number>();
  /** Since when it is close to whom it brings something, and the alarm for which that has not worked. */
  private closeSince = 0;
  private keepsFor = 0;
  /** A real person of this floor who could go there is nearer. */
  private isBeaten(spot: Point): boolean {
    return this.withPeople && [...this.colleagues.values()].some((c) => this.people.find((p) => p.id === c.id)?.home === this.at && distance(c.at, spot) < distance(this.position, spot));
  }
  /** Tools are toys for real people first: until one of them has had one tonight, or for a while. */
  private mayTouch(spot: Point): boolean {
    return !this.withPeople || ((!this.holdsBack || this.now - this.nightBegan >= TEAM.bots.tools.waitMs) && !this.isBeaten(spot));
  }
  /** A real person comes up with empty hands to somebody who has a tool: they may have it. */
  private lends(): boolean {
    if (!this.withPeople || !(isTool(this.hands) || ((this.mine?.[4] ?? 0) & DOT.riding) !== 0)) return false;
    return this.players.some((d) => handsOf(d[4]) === null && (d[4] & DOT.riding) === 0 && this.colleagues.has(d[0]) && this.people.find((p) => p.id === d[0])?.home === this.at
      && distance(at(d), this.position) <= TEAM.bots.tools.stopsFor && this.isComing(d));
  }
  /** They walk towards it, or have just stopped next to it. */
  private isComing(d: Dot): boolean {
    const since = this.stillAt.get(d[0])?.since ?? 0;
    return this.isHeading(d, this.position) || ((d[4] & DOT.walking) === 0 && this.now - since < 1_500 && distance(at(d), this.position) <= TEAM.things.passReach);
  }

  /** The most tired of the others who are here. */
  private tiredest(below: number = TEAM.tools.thermos.below * 100 - 2): Dot | null {
    return this.dots.filter((d) => d[0] !== this.id && d[3] < below && (d[4] & (DOT.away | DOT.brewing | DOT.waiting)) === 0 && !this.isServed(d[0], 'coffee') && this.people.some((p) => p.id === d[0] && !p.watch)).sort((a, b) => a[3] - b[3])[0] ?? null;
  }
  /** Everybody here whom the plan has nothing for. */
  private idlers(): readonly Dot[] {
    const plan = this.rules ? this.planAll(this.rules) : new Map<number, Task>();
    return this.workers().filter((d) => !plan.has(d[0]) && (handsOf(d[4]) === null || d[0] === this.id));
  }

  // --- Other floors ----------------------------------------------------------------------

  private planTrip(floors: number, starts: number, ends: number): Trip | null {
    const [goes, when, where, what] = [this.wander(), this.wander(), this.wander(), this.wander()];
    const home = this.me?.home ?? null;
    if (goes >= this.skill.wanders || floors < 2 || home === null || this.watch) return null;
    return { at: starts + (ends - starts) * (0.15 + 0.6 * when), to: (home + 1 + Math.floor(where * (floors - 1))) % floors, loot: what < this.skill.loots };
  }

  /** On a visit, on the way there or back. True while that is what it does. */
  private travel(home: number, seconds: number): boolean {
    const { trip } = this;
    const here = this.brief[this.at];
    if (this.at === home) {
      if (!trip || this.now < trip.at || this.blackout || this.hands !== null || here?.danger || !this.brief[trip.to]?.alive || this.brief[trip.to]!.guests >= TEAM.ride.maxGuests || [...this.alarms.values()].some((a) => a.chain)) return false;
      // Once on the way, that is settled
      this.takeElevator(trip.to, seconds);
      return true;
    }
    if (this.tripEnds === Infinity) {
      this.tripEnds = this.now + (trip?.loot ? 18_000 : 25_000);
      this.trip = trip && { ...trip, at: Infinity };
    }
    const taken = isLoot(this.hands) || (isTool(this.hands) && !this.goods?.tools.some((t) => t.by === this.id));
    if (taken || this.now >= this.tripEnds || this.brief[home]?.danger) {
      if (this.walk(OFFICE_ELEVATOR, seconds)) this.transport.send({ t: 'ride', to: home });
      return true;
    }
    if (!trip?.loot || here?.danger) return false;
    const spot = this.temptation();
    if (!spot) return false;
    this.standAt(spot, seconds);
    return true;
  }
  /** What could be taken here with the fewest eyes on it. */
  private temptation(): Point | null {
    const { goods } = this;
    if (!goods) return null;
    const all = [...LOOT, ...goods.tools.filter((t) => t.at === 'home' && !t.used).map((t) => t.tool)].filter((thing: Loot | Tool) => thing !== goods.locked && !goods.gone.includes(thing));
    const watched = (p: Point): number => Math.min(...this.players.filter((d) => d[0] !== this.id && (d[4] & DOT.away) === 0).map((d) => distance(at(d), p)), 60);
    return all.map(spotOf).sort((a, b) => watched(b) - 0.4 * distance(b, OFFICE_ELEVATOR) - (watched(a) - 0.4 * distance(a, OFFICE_ELEVATOR)))[0] ?? null;
  }

  /** Somebody from another floor stands too long next to something, or runs with it. */
  private chase(seconds: number): boolean {
    if (this.at !== this.me?.home || this.post || this.hands !== null || ((this.mine?.[4] ?? 0) & DOT.holding) !== 0) return false;
    for (const d of this.dots) {
      const guest = this.people.find((p) => p.id === d[0]);
      if (!guest || guest.watch || guest.home === this.at || guest.home === null || !this.brief[guest.home]?.alive || (d[4] & DOT.away) !== 0) continue;
      const hands = handsOf(d[4]);
      const runs = isLoot(hands) || (isTool(hands) && !this.goods?.tools.some((t) => t.by === d[0]));
      const since = this.stillAt.get(d[0])?.since ?? this.now;
      const near = !runs && this.now - since >= 700 && LOOT.some((l) => distance(LOOT_SPOTS[l], at(d)) <= TEAM.guest.reach);
      if (!runs && !near) continue;
      const key = `${d[0]} ${runs ? 'runs' : Math.round(since)}`;
      // Somebody running with a flower pot is hard to miss; somebody standing next to one is not
      if (!this.eyes.has(key)) this.eyes.set(key, this.eye() < Math.min(1, this.skill.watchful * (runs ? 2.6 : 1.3)));
      if (!this.eyes.get(key)) continue;
      const closer = this.workers().filter((o) => o[0] !== this.id && distance(at(o), at(d)) < distance(this.position, at(d))).length;
      if (closer > 1) continue;
      const goal = runs && distance(at(d), OFFICE_ELEVATOR) < 14 ? OFFICE_ELEVATOR : at(d);
      if (distance(this.position, goal) > 3) this.walk(goal, seconds);
      else this.stop();
      return true;
    }
    return false;
  }
  /** Since when everybody stands where they are. */
  private watchFeet(): void {
    for (const [id, x, y, , flags] of this.dots) {
      const hands = handsOf(flags);
      if (isLoot(hands) || (isTool(hands) && this.people.some((p) => p.id === id && p.home !== this.at))) this.thieves.add(id);
      const known = this.stillAt.get(id);
      if (!known || known.x !== x || known.y !== y) this.stillAt.set(id, { x, y, since: this.now, dx: x - (known?.x ?? x), dy: y - (known?.y ?? y) });
    }
  }
  /** Somebody walks that way, as far as anybody can tell from behind. */
  private isHeading(d: Dot, goal: Point): boolean {
    const known = this.stillAt.get(d[0]);
    if (!known || (d[4] & DOT.walking) === 0) return false;
    const [gx, gy] = [goal.x - d[1], goal.y - d[2]];
    return (known.dx * gx + known.dy * gy) / (Math.hypot(known.dx, known.dy) * Math.hypot(gx, gy) || 1) > 0.94;
  }

  // --- The morning, on foot -----------------------------------------------------------------

  private haveSay(seconds: number): void {
    if (this.now >= this.accusesAt) this.accuse();
    if (this.votes > 0 && this.now >= this.pollsAt + 700) this.stand = this.chooseTool();
    // They walk about as well: after them, until next to them. Taken for somebody else's accuser: to another side
    if (this.meant !== null) {
      const suspect = this.dots.find((d) => d[0] === this.meant);
      if (this.stand && this.standsFor === this.meant) this.meant = null;
      else if (this.meant === NOBODY) this.stand = beside(OFFICE.room.rest.front, this.id + this.side, 2.5);
      else if (suspect) this.stand = beside(at(suspect), this.id + this.side, 3.5);
    }
    if (!this.stand) return;
    if (!this.walk(this.stand, seconds)) {
      this.arrivedAt = this.now;
      return;
    }
    this.stop();
    if (this.meant === null || this.now - this.arrivedAt < TEAM.vote.holdMs + 500) return;
    this.side += 0.7;
    this.arrivedAt = this.now;
  }
  /** Between real people the co-workers have no opinion of their own: they join them. */
  private chooseTool(): Point | null {
    const near = (d: Dot): number => OFFER_SPOTS.findIndex((s) => distance(at(d), s) <= TEAM.vote.reach);
    if (this.withPeople) {
      const real = this.dots.filter((d) => (d[4] & DOT.walking) === 0 && this.people.some((p) => p.id === d[0] && !p.bot && !p.watch)).map(near).find((n) => n >= 0);
      return real === undefined ? null : beside(OFFER_SPOTS[real]!, this.id, 5);
    }
    this.votes = 0;
    return beside(OFFER_SPOTS[Math.floor(this.rng() * this.tools.length)]!, this.id, 5);
  }

  // --- Colleagues --------------------------------------------------------------------

  /** Where the real people on this floor are going, as anybody can see. */
  private watchPeople(): void {
    const reach = this.rules?.reach ?? 0;
    const there = new Set<number>();
    for (const [id, x, y, , flags] of this.dots) {
      const info = this.people.find((p) => p.id === id);
      if (!info || info.bot || info.watch || flags & DOT.away) continue;
      there.add(id);
      const at = { x, y };
      const known = this.colleagues.get(id) ?? { id, at, claim: 0, stands: this.now };
      this.colleagues.set(id, known);
      const moved = distance(known.at, at) > 0.05;
      if (moved || flags & DOT.walking) {
        if (moved) known.claim = this.aheadOf(known.at, at);
        known.stands = null;
      } else {
        known.stands ??= this.now;
        known.claim = [...this.alarms.values()].map((a) => ({ a, far: distance(at, stationOf(OFFICE, a.station).front) }))
          .filter(({ far }) => far <= reach).sort((p, q) => p.far - q.far)[0]?.a.id ?? 0;
      }
      known.at = at;
    }
    for (const id of this.colleagues.keys()) if (!there.has(id)) this.colleagues.delete(id);
  }

  /** The nearest alarm in the direction of a step; 0 for none. */
  private aheadOf(from: Point, at: Point): number {
    const step = distance(from, at);
    let [found, nearest] = [0, Infinity];
    for (const alarm of this.alarms.values()) {
      const { front } = stationOf(OFFICE, alarm.station);
      const far = distance(at, front);
      const cos = far < 1 ? 1 : ((at.x - from.x) * (front.x - at.x) + (at.y - from.y) * (front.y - at.y)) / (step * far);
      if (cos >= TEAM.bots.floor.heading && far < nearest) [found, nearest] = [alarm.id, far];
    }
    return found;
  }

  /** The real person who is at an alarm, or on the way there, with free hands for what it lacks. */
  private receiver({ id, station }: AlarmInfo): Dot | null {
    const { front } = stationOf(OFFICE, station);
    const there = this.players.filter((d) => this.colleagues.get(d[0])?.claim === id && handsOf(d[4]) === null && !this.thieves.has(d[0]));
    // Somebody else is on the way to them with it
    const [first] = there.filter((d) => !this.isServed(d[0])).sort((a, b) => distance(at(a), front) - distance(at(b), front));
    if (!first) return null;
    // Everybody real is handed something once in the first night. After that only where it is the shorter way
    const learns = this.night === 1 && !this.handed.has(first[0]);
    return learns || distance(at(first), front) < distance(this.position, front) ? first : null;
  }
  /** Somebody else is bringing them something already. */
  private isServed(id: number, thing?: Thing): boolean {
    return [...this.comings].some(([by, c]) => by !== this.id && c.to === id && (thing === undefined || c.thing === thing));
  }
  /** Stays where it is for whoever comes with something, once it has finished the answer it is at. */
  private awaits(): boolean {
    const { awaited, rules } = this;
    if (!awaited || !this.me?.bot || !rules) return false;
    const thing = this.comings.get(awaited.by)?.thing;
    if (this.now >= awaited.until || thing === undefined) {
      this.awaited = null;
      return false;
    }
    const current = this.alarms.get(this.goal.id);
    // With a part of its own for an alarm it cannot take another; anything else it puts down for that
    if (thing !== 'coffee' && this.hands !== null) {
      if (current?.needs === this.hands) return false;
      this.transport.send({ t: 'put' });
    }
    if (((this.mine?.[4] ?? 0) & DOT.holding) !== 0) return true;
    const near = (a: AlarmInfo, from: Point): number => distance(from, stationOf(OFFICE, a.station).front);
    const isAnswering = current !== undefined && !current.needs && this.readingId === current.id && !this.pressed.has(current.id) && near(current, this.position) <= rules.reach;
    if (isAnswering) return false;
    const inTime = (a: AlarmInfo, from: Point): boolean => (near(a, from) / rules.speed) * 1_000 + 1_500 < a.ends - this.now;
    const others = this.workers().filter((d) => d[0] !== this.id && d[0] !== awaited.by);
    return ![...this.alarms.values()].some((a) => a.chain || (!a.needs && a.ends - this.now < TEAM.bots.awaits.urgentMs && inTime(a, this.position) && !others.some((d) => inTime(a, at(d)))));
  }
  /** Brings what an alarm lacks to the person who is at it. False when it is better put in directly. */
  private handTo(job: AlarmInfo, seconds: number): boolean {
    const { leastMs, patienceMs, close } = TEAM.bots.hands;
    const to = this.withPeople && this.keepsFor !== job.id ? this.receiver(job) : null;
    const far = to ? distance(at(to), this.position) : 0;
    const speed = (this.rules?.speed ?? 1) * paceWith(this.hands);
    if (to && far > close) this.closeSince = this.now;
    if (!to || job.ends - this.now < (far / speed) * 1_000 + TEAM.things.passMs + leastMs || this.now - this.closeSince > patienceMs) {
      // From now on it goes straight into the station
      if (to) this.keepsFor = job.id;
      if (this.meeting && this.meeting.id !== 0) this.meet(0);
      return false;
    }
    this.meet(to[0]);
    this.standAt(beside(at(to), this.id, 4), seconds);
    return true;
  }

  /** Somebody real takes care of it. Whoever only stands there does for a while. */
  private claimant(alarm: AlarmInfo): Colleague | undefined {
    const { standingMs } = TEAM.bots.floor;
    return [...this.colleagues.values()].find((c) => c.claim === alarm.id && (c.stands === null || this.now - Math.max(c.stands, this.openedAt(alarm)) < standingMs));
  }

  /** When an alarm began. Its end moves while somebody props the station up, so that says nothing about it. */
  private openedAt(alarm: AlarmInfo): number {
    return this.opened.get(alarm.id) ?? alarm.ends - alarm.lasts;
  }
  /** It cannot be fixed without something that no real person who is at it has: whoever brings it is welcome. */
  private lacks(alarm: AlarmInfo): boolean {
    return alarm.needs !== undefined && !this.dots.some((d) => this.colleagues.has(d[0]) && handsOf(d[4]) === alarm.needs);
  }

  /** Of whoever parks: its stations. */
  private get post(): readonly string[] | null {
    return this.skill.parks && this.at === this.me?.home ? this.postOf() : null;
  }
  private postOf(): readonly string[] | null {
    const crew = this.people.filter((p) => p.home === this.me?.home && !p.watch && p.here).map((p) => p.id).sort((a, b) => a - b);
    const mine = crew.indexOf(this.id);
    const post = mine < 0 ? [] : RING.filter((_, i) => Math.floor((i * crew.length) / RING.length) === mine);
    // With more of them than stations some have none
    return post.length === 0 ? null : post;
  }

  /** Alarms this one may go for. Among themselves, and in every other game, that is all of them. */
  private get open(): AlarmInfo[] {
    const { post } = this;
    const all = [...this.alarms.values()].filter((a) => !this.leftAlone.has(a.id) && (!post || post.includes(a.station)));
    if (!this.withPeople) return all;
    const { courtesyMs, opening } = TEAM.bots.floor;
    const busy = DOT.brewing | DOT.waiting | DOT.holding;
    const free = [...this.colleagues.values()].filter((c) => !all.some((a) => a.id === c.claim) && !this.dots.some((d) => d[0] === c.id && (d[4] & busy) !== 0));
    return all.filter((alarm) => {
      if (this.lacks(alarm)) return true;
      if (this.claimant(alarm)) return false;
      // A chain is for everybody at once
      if (alarm.chain) return true;
      const age = this.now - this.openedAt(alarm);
      if (this.now - this.nightBegan < opening.lastsMs) return age >= opening.courtesyMs;
      const { front } = stationOf(OFFICE, alarm.station);
      return age >= courtesyMs || !free.some((c) => distance(c.at, front) < distance(this.position, front));
    });
  }

  /** A real person got to it first. One who comes while it is already standing there is only passing by, until they stop. */
  private yieldsTo(alarm: AlarmInfo, rules: NightRules): boolean {
    if (!this.withPeople || this.pressed.has(alarm.id) || this.lacks(alarm) || (alarm.needs && this.hands === alarm.needs)) return false;
    const claimant = this.claimant(alarm);
    return claimant !== undefined && (claimant.stands !== null || distance(this.position, stationOf(OFFICE, alarm.station).front) > rules.reach);
  }

  private get breather(): number {
    const { breatherMs } = TEAM.bots.floor;
    return breatherMs[Math.min(breatherMs.length, Math.max(1, this.brief.length)) - 1]!;
  }
  private get breathes(): boolean {
    return this.now < this.breathesUntil && ![...this.alarms.values()].some((a) => a.chain);
  }

  /** Out of the way of whoever wants to stand there next. */
  private stepBack(seconds: number): void {
    const { floor: area, stations } = OFFICE.room;
    const near = stations.map((s) => s.front).find((front) => distance(front, this.position) < TEAM.bots.floor.backOff);
    if (!near) return this.stop();
    const middle = { x: area.x + area.w / 2, y: area.y + area.h / 2 };
    const far = distance(near, middle);
    const share = (TEAM.bots.floor.backOff + 1) / far;
    this.walk({ x: near.x + (middle.x - near.x) * share, y: near.y + (middle.y - near.y) * share }, seconds);
  }

  // --- The hidden cat ----------------------------------------------------------------

  private plan(done: readonly PrankKind[], starts: number, ends: number): Prowl[] {
    const kinds = shuffled(this.whims, PRANKS);
    return PROWLS.map(([from, later], i) => {
      const k = kinds[i]!;
      const station = k === 'fur' ? OFFICE.room.stations[Math.floor(this.whims() * OFFICE.room.stations.length)]!.id : null;
      return { k, station, from: starts + (ends - starts) * (from + later * this.whims()) };
    }).filter((p) => !done.includes(p.k));
  }

  /** True while it is busy with a prank; it lets no chain down for one. */
  private prowl(seconds: number, holding: number): boolean {
    const due = this.at === this.me?.home && holding === 0 ? this.prowls?.find((p) => p.from <= this.now) : undefined;
    if (!due || [...this.alarms.values()].some((a) => a.chain)) return false;
    if (due.station !== null && [...this.alarms.values()].some((a) => a.station === due.station)) return false;
    if (!this.walk(prankSpot(OFFICE, due.k, due.station)!, seconds)) {
      this.stood = 0;
      return true;
    }
    this.stood += seconds;
    if (this.stood * 1000 >= TEAM.cat.holdMs[due.k] + TEAM.stepMs) {
      this.transport.send({ t: 'prank', k: due.k, station: due.station });
      // Asks again in a while, should the room have thought otherwise
      this.stood = TEAM.cat.holdMs[due.k] / 1000 - 0.5;
    }
    return true;
  }

  /** The room says nothing about places when nobody has moved, but it always says what time it is. */
  private remember(): void {
    this.memory.push({ at: this.now, dots: this.dots });
    while (this.memory.length > 0 && this.now - this.memory[0]!.at > MEMORY_MS) this.memory.shift();
  }

  /** Something has been knocked over: who was standing there a moment ago? */
  private wonder({ k, station }: Trace): void {
    this.tracesSeen += 1;
    if (this.whims() >= this.skill.watchful) return;
    const spot = prankSpot(OFFICE, k, station)!;
    const then = this.memory.filter((m) => m.at <= this.now - TEAM.cat.delayMs).at(-1)?.dots ?? [];
    const near = then.filter(([id, x, y, , flags]) =>
      id !== this.id && (flags & DOT.walking) === 0 && (inPrankReach({ x, y }, spot, 1) || (k === 'cup' && inPrankReach({ x, y }, LOOT_SPOTS.cup, 1))) && this.people.find((p) => p.id === id)?.home === this.at);
    if (this.whims() < MISTAKEN) {
      const others = this.people.filter((p) => p.home === this.at && p.id !== this.id && this.dots.some((d) => d[0] === p.id));
      const wrong = others[Math.floor(this.whims() * others.length)];
      if (wrong) this.suspicion.set(wrong.id, (this.suspicion.get(wrong.id) ?? 0) + 1);
      return;
    }
    for (const [id] of near) this.suspicion.set(id, (this.suspicion.get(id) ?? 0) + 1 / near.length);
  }

  private accuse(): void {
    this.accusesAt = Infinity;
    const others = this.suspects.filter((id) => id !== this.id);
    const [first] = [...this.suspicion].filter(([id]) => others.includes(id)).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    const guess = others[Math.floor(this.whims() * others.length)] ?? NOBODY;
    const none = this.whims() < (BELIEVES_IN_NONE[this.tracesSeen] ?? 0);
    const who = first && first[1] >= CONVINCED ? first[0] : none ? NOBODY : guess;
    this.meant = who;
    this.transport.send({ t: 'meet', id: who });
    this.stand = null;
    this.side = 0;
  }

  /** Share of its time that an alarm has left. */
  private left({ ends, lasts }: AlarmInfo): number {
    return Math.min(1, Math.max(0, (ends - this.now) / lasts));
  }

  /** Sticks with what it has begun until that is over or somebody else does it; then takes a moment to find the next. */
  private decide(rules: NightRules, seconds: number): Task | null {
    const { teamwork, noticeSeconds } = this.skill;
    if (this.breathes) return null;
    const current = this.alarms.get(this.goal.id);
    // Somebody has brought what it lacked: from here on there is only an answer to give
    if (current && !current.needs && this.goal.do !== 'answer') this.goal = { do: 'answer', id: current.id };
    // Nobody waits for a thing while something else rings
    if (current && this.goal.do === 'wait' && this.hands === null) {
      const other = [...this.alarms.values()].some((a) => !a.needs && a.id !== current.id && !this.pressed.has(a.id) && !this.isTaken(a, rules));
      const better = other ? this.findJob(rules) : null;
      if (better && better.do !== 'wait' && !better.alarm.needs) this.goal = { do: better.do, id: better.alarm.id };
    }
    if (current?.chain && this.pressed.has(current.id)) {
      // Whoever holds a part of the chain stays where they are. Whoever came second sees that and moves on.
      const holds = ((this.mine?.[4] ?? 0) & DOT.holding) !== 0;
      this.inVain = holds ? 0 : this.inVain + seconds;
      if (this.inVain < 0.5) return { do: 'answer', alarm: current };
      this.pressed.delete(current.id);
      this.inVain = 0;
    } else if (current && !this.pressed.has(current.id) && !this.leftAlone.has(current.id) && this.isStillMine(current, rules)) {
      if (this.hesitation > 0) this.hesitation -= seconds;
      if (this.hesitation > 0) return null;
      // Got it: now to where it is needed
      if (this.goal.do === 'fetch' && this.hands === current.needs) this.goal = { do: 'answer', id: current.id };
      return { do: this.goal.do, alarm: current };
    }
    const next = this.rng() < teamwork ? this.findJob(rules) : this.nearest(rules);
    this.goal = next ? { do: next.do, id: next.alarm.id } : { do: 'answer', id: 0 };
    this.hesitation = noticeSeconds;
    return noticeSeconds === 0 ? next : null;
  }
  private isStillMine(current: AlarmInfo, rules: NightRules): boolean {
    // A colleague is on the way with it to the person who is there
    if (current.needs && this.me?.bot && [...this.comings].some(([by, c]) => by !== this.id && c.thing === current.needs && this.colleagues.get(c.to)?.claim === current.id)) return false;
    if (this.yieldsTo(current, rules)) return false;
    if (current.chain) return !this.holderOf(current, rules);
    if (!current.needs) return !this.isTaken(current, rules);
    // Somebody else has it already, and will be there first
    if (this.goal.do === 'fetch') {
      const wanted = [...this.alarms.values()].filter((a) => a.needs === current.needs).length;
      return this.hands === current.needs || this.players.filter((d) => d[0] !== this.id && handsOf(d[4]) === current.needs && (d[4] & DOT.away) === 0).length < wanted;
    }
    return this.goal.do === 'wait' || this.hands === current.needs;
  }

  /** Who else holds a part of the chain, as everybody on the floor can see. */
  private holderOf(alarm: AlarmInfo, rules: NightRules): Dot | undefined {
    const { front } = stationOf(OFFICE, alarm.station);
    return alarm.chain
      ? this.dots.find((d) => d[0] !== this.id && (d[4] & DOT.holding) !== 0 && distance({ x: d[1], y: d[2] }, front) <= rules.reach)
      : undefined;
  }

  private isTaken(alarm: AlarmInfo, rules: NightRules): boolean {
    const { front } = stationOf(OFFICE, alarm.station);
    if (distance(this.position, front) <= rules.reach || this.isSpeaking) return false;
    return this.players.some((d) => d[0] !== this.id && (d[4] & (DOT.walking | DOT.away)) === 0 && distance({ x: d[1], y: d[2] }, front) <= rules.reach);
  }

  /** What somebody does who looks at nobody else: the nearest alarm, with everything that belongs to it. */
  private nearest(rules: NightRules): Task | null {
    const away = (a: AlarmInfo): number => distance(this.position, stationOf(OFFICE, a.station).front);
    const alarm = this.open.filter((a) => !this.pressed.has(a.id) && !this.holderOf(a, rules)).sort((a, b) => away(a) - away(b))[0];
    if (!alarm) return null;
    if (!alarm.needs || this.hands === alarm.needs) return { do: 'answer', alarm };
    if (this.skill.parks && this.skill.parks !== 'own') return { do: 'wait', alarm };
    return this.hands === null || isSupply(this.hands) ? { do: 'fetch', alarm } : null;
  }

  private findJob(rules: NightRules): Task | null {
    if (this.post) return this.nearest(rules);
    return this.planAll(rules).get(this.id) ?? null;
  }

  /** Everybody who can do something here right now. */
  private workers(): readonly Dot[] {
    const busy = DOT.brewing | DOT.waiting | DOT.away;
    return this.players.filter((d) => ((d[4] & busy) === 0 || (d[0] === this.id && this.energy >= 95)) && (d[3] >= this.skill.restBelow || d[0] === this.id));
  }

  /**
   * People on one floor talk to each other. The bots do it by all working out the same plan: the most urgent
   * alarm goes to whoever is closest, then the next one. Where a thing is needed, whoever is closest to the
   * thing gets it; and whoever has nothing else to do waits at the station, reads, and takes it from them there.
   */
  private planAll(rules: NightRules): Map<number, Task> {
    const free = this.workers();
    const open = this.open.sort((a, b) => Number(b.chain) - Number(a.chain) || a.ends - b.ends || a.id - b.id);
    const spot = (alarm: AlarmInfo): Point => stationOf(OFFICE, alarm.station).front;
    const tasks = new Map<number, Task>();
    const taken = new Set<number>();
    const given = new Set<number>();
    const assign = (alarm: AlarmInfo, role: Task['do'], goal: Point, within = Infinity, fits: (d: Dot) => boolean = () => true): boolean => {
      let best: Dot | null = null;
      let bestAt = within;
      for (const d of free) {
        const away = loud(d, alarm) ? Math.min(8, distance(at(d), goal)) : distance(at(d), goal);
        if (!taken.has(d[0]) && away < bestAt && fits(d)) [best, bestAt] = [d, away];
      }
      if (!best) return false;
      taken.add(best[0]);
      tasks.set(best[0], { do: role, alarm });
      given.add(alarm.id);
      return true;
    };
    for (const alarm of open) {
      const holder = this.holderOf(alarm, rules);
      if (!holder) continue;
      taken.add(holder[0]);
      given.add(alarm.id);
    }
    // Whoever is at the megaphone has every plain alarm within reach of their voice
    const speaker = free.find((d) => (d[4] & DOT.speaking) !== 0);
    const loud = (d: Dot, alarm: AlarmInfo): boolean => d === speaker && !alarm.chain && !alarm.needs;
    // What the others are at can be seen: what they carry, where they stand, which way they walk
    const claim = (d: Dot, alarm: AlarmInfo, role: Task['do']): void => {
      taken.add(d[0]);
      tasks.set(d[0], { do: role, alarm });
      if (role !== 'wait') given.add(alarm.id);
    };
    const waiting = new Set<number>();
    // A real person who is nearly at a station that lacks something will need it there
    if (this.withPeople) for (const alarm of open) {
      const to = alarm.needs ? free.find((d) => !taken.has(d[0]) && this.colleagues.get(d[0])?.claim === alarm.id && handsOf(d[4]) === null) : undefined;
      if (!to) continue;
      waiting.add(alarm.id);
      claim(to, alarm, 'wait');
    }
    for (const d of free) {
      if (taken.has(d[0]) || (d[0] === this.id && this.goal.id === 0)) continue;
      const hands = handsOf(d[4]);
      const walks = (d[4] & DOT.walking) !== 0;
      const near = (a: AlarmInfo): number => distance(at(d), spot(a));
      const carried = isSupply(hands) ? open.filter((a) => a.needs === hands && !given.has(a.id)).sort((a, b) => near(a) - near(b))[0] : undefined;
      if (carried) {
        claim(d, carried, 'answer');
        continue;
      }
      const here = open.filter((a) => near(a) <= 5 && (a.needs ? hands === null && !waiting.has(a.id) : !given.has(a.id)))[0];
      if (here && !walks) {
        if (here.needs) waiting.add(here.id);
        claim(d, here, here.needs ? 'wait' : 'answer');
        continue;
      }
      if (!walks || d[0] === this.id) continue;
      const goals = open.filter((a) => !given.has(a.id)).flatMap((a): { readonly a: AlarmInfo; readonly to: Point; readonly role: Task['do'] }[] => (a.needs ? (hands === null ? [{ a, to: this.sourceOf(a.needs, spot(a)), role: 'fetch' }] : []) : [{ a, to: spot(a), role: 'answer' }]));
      const goal = goals.filter(({ to }) => this.isHeading(d, to)).sort((x, y) => distance(at(d), x.to) - distance(at(d), y.to))[0];
      if (goal) claim(d, goal.a, goal.role);
    }
    const canCarry = (d: Dot): boolean => handsOf(d[4]) === null || isSupply(handsOf(d[4]));
    for (const alarm of open) {
      if (given.has(alarm.id)) continue;
      // Whoever only runs does it all alone, there and back; a team sends whoever is next to the shelf
      if (alarm.needs) assign(alarm, 'fetch', this.skill.passes ? this.sourceOf(alarm.needs, spot(alarm)) : spot(alarm), Infinity, canCarry);
      else assign(alarm, 'answer', spot(alarm));
    }
    if (!this.skill.passes) return tasks;
    for (const alarm of open) {
      if (!alarm.needs || waiting.has(alarm.id)) continue;
      assign(alarm, 'wait', spot(alarm), Infinity, (d) => handsOf(d[4]) === null);
    }
    return tasks;
  }

  /** An owl picks a station and watches it, and another one after a while. */
  private beOwl(seconds: number): void {
    if (this.at < 0) return;
    const { stations } = OFFICE.room;
    // Each to another floor
    const floor = this.id % this.brief.length;
    if (this.brief[floor]?.alive && floor !== this.at) return this.transport.send({ t: 'ride', to: floor });
    const station = stations[(this.id + Math.floor(this.now / 25_000)) % stations.length]!;
    if (this.walk(station.front, seconds, 40)) this.stop();
    if (this.rng() < 0.003) this.transport.send({ t: 'emote', k: 'hoot' });
  }

  /** One stretch towards a point, like a client would do it; true on arrival. */
  private walk(goal: Point, seconds: number, pace?: number): boolean {
    const { speed, tiredFactor } = this.rules ?? { speed: 38, tiredFactor: 1 };
    const stretch = (pace ?? speed * (tiredFactor + ((1 - tiredFactor) * this.energy) / 100) * this.pace) * seconds;
    const target = clampToBox(goal, this.at === BASEMENT ? BASEMENT_ROOM.floor : OFFICE.room.floor);
    const left = distance(this.position, target);
    if (left < 0.5) {
      this.stop();
      return true;
    }
    const share = Math.min(1, stretch / left);
    this.position = { x: this.position.x + (target.x - this.position.x) * share, y: this.position.y + (target.y - this.position.y) * share };
    this.walked = true;
    this.transport.send({ t: 'move', x: Math.round(this.position.x * 10) / 10, y: Math.round(this.position.y * 10) / 10, w: true });
    return false;
  }

  /** What it carries slows it down; the chair does not, once it rolls. */
  private get pace(): number {
    const { hands } = this;
    return (((this.mine?.[4] ?? 0) & DOT.riding) !== 0 ? TEAM.tools.chair.speed : 1) * paceWith(hands, this.now - this.passedAt);
  }

  private stop(): void {
    if (!this.walked) return;
    this.walked = false;
    this.transport.send({ t: 'move', x: Math.round(this.position.x * 10) / 10, y: Math.round(this.position.y * 10) / 10, w: false });
  }
}

const at = ([, x, y]: Dot): Point => ({ x, y });
/** Next to somebody or something, each at their own side. */
function beside({ x, y }: Point, id: number, away: number): Point {
  const angle = id * 2.4;
  return { x: x + Math.cos(angle) * away, y: y + Math.sin(angle) * away * 0.8 };
}

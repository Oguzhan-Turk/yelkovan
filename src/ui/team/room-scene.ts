import { BUILDING } from '../../content/building';
import { LOBBY_FUN } from '../../content/lobby-fun';
import { dateOf } from '../../meta/daily';
import { CONFIG, distance, stationOf, type Action, type Point, type Station } from '../../engine';
import { OFFICE } from '../../settings/office';
import { BASEMENT, LOBBY, OFFICE_ELEVATOR, RIDING, SOCKET, type Place } from '../../team/building';
import { TEAM } from '../../team/config';
import { NOBODY_UP, ridersFor } from '../../team/lift';
import { isLate } from '../../team/lobby-fun';
import type { Trace } from '../../team/cat';
import type { Emote, House, PersonInfo, RoomEvent } from '../../team/protocol';
import { LOBBY_OBJECTS, within } from '../../team/lobby-objects';
import { robotAt } from '../../team/robot';
import { OFFER_SPOTS, TOOL_SPOTS, isLoot, type Thing } from '../../team/things';
import type { Dress } from '../scene/wardrobe';
import { Cat } from '../scene/cat';
import { bubbleAt, type Stage as OfficeStage } from '../scene/art';
import { OFFICE_ART, drawSign } from '../scene/office';
import { FEEL_SECONDS } from '../scene/feel';
import { softGlow } from '../team-art/light';
import { Banners, Effects, drawBeacon, drawBubble, drawChainLinks, drawTarget, onBubble, outlineStation, type Banner, type Motion } from '../scene/overlays';
import { box, clamp01, disc, fade, halo, label, mix, type Ctx } from '../scene/paint';
import { tellOf } from '../scene/tells';
import {
  BASEMENT_SCALE, FLOOR_PLATE, QUEUE_SLOTS, TagMemory, glance, owlProps, plumageOf, choiceBoxes, drawBasement, drawBodies, drawElevatorChoice, drawEnergy, drawHold, drawLiftLamp, drawOwnRing, drawWaySign, drawLamp, drawLobby, drawOfficeElevator,
  drawQueueFloor, drawQueueNumbers, drawTags, drawTuft, floorColor, floorStatus, frontOf, frontOfThing, LEVER, lanyard, lobbyDoorAt, lobbyDoors, lobbyLife, mugProp, NO_PAST, pastAt, queueProps,
  beatOf, Chorus, LobbyMotion, ON_ROBOT, dressedAs, robotBox, UMBRELLA_LIFT, type Guest, type LobbyLife,
  type EmoteKind, type ElevatorChoice, LOBBY_SCALE, INTERCOM, displayBox, liftPartAt, type LiftLook, type LiftPart, type LobbyElevator, type LobbyPast, type LobbyThing, type SeatWall, type OfficeElevatorState, type Pastime, type SpectatorOwl, type TagView, type TeamPerson,
} from '../team-art';
import { drawWhereTo, crateOf, placeOf, spotAt, thingProps } from '../team-art/floor-things';
import { LightMap } from '../team-art/light-map';
import { Callouts } from './callouts';
import { DawnShow } from './dawn-show';
import { FloorShow, type Laid } from './floor-show';
import { Foresight } from './foresight';
import { sleepiness } from './drowsy';
import { FuseShow } from './fuse';
import { nearestHand } from './invites';
import { AGAIN, DeskBell, pressedAgain } from './desk-bell';
import { RobotShow } from './robot-show';
import { TagsShow } from './tags-show';
import { SupportLine } from './support-line';
import { Spotlight, focusOf } from './spotlight';
import { boardOf, freshest, type Season, type Seen } from './wall';
import { groundOf, outside, routeTo, type Ground } from './geometry';
import { Spread, apart, fanOut } from './fan-out';
import { dressOf } from './dress';
import { dressOfSign } from '../looks';
import { rooftopOf } from './end-view';
import { DELAY_MS, type Figure, type TeamModel } from './model';
import { Poses } from './poses';
import { LiftShow, walkIn } from './lift-show';
import { CALM_AT, rideAt, type RideView } from './ride';
import type { Walker } from './walker';

const EMOTE_ART: Readonly<Record<Exclude<Emote, 'meow'>, EmoteKind>> = { ok: 'like', help: 'help', coffee: 'coffee', laugh: 'laugh' };
/** Figures, tags, clocks and numbers on a floor, against the furniture they were drawn for. */
export const SMALLER = 2 / 3;
const scaleOf = (place: Place): number => (place === LOBBY ? LOBBY_SCALE : place === BASEMENT ? BASEMENT_SCALE : SMALLER);
/** The clock over a station gets smaller towards its tip, which stays where it points. */
const TIP = 5;
/** A finger needs more around a small clock than a mouse around a large one, in units of the clock. */
const AROUND_CLOCK = 0.9;
/** White screens where nothing happens would be the brightest place of the room: so much of them is off. */
const RESTING = 0.42;
/** Letters on the plates of the stations are about this high, in pixels of the page. */
const SIGN_PX = 11.5;
/** Nothing to press is smaller than this for a finger. */
const FINGER_PX = 44;
/** Pixels of the canvas for one of the light; more where frames take long. */
const COARSE = [4, 8, 14] as const;
/** In the dark, stations closer to somebody of us than this can be read. */
const SIGHT = 17;
/** Whose way ends this close to where one stands for a station has been sent to it. */
const SENT = 2;
/** While it is asked who it was, a finger beside somebody still means them: they walk. */
const BESIDE = 6;

export type Hit =
  | { readonly type: 'station'; readonly id: string }
  | { readonly type: 'rest' }
  | { readonly type: 'elevator' }
  | { readonly type: 'choice'; readonly to: Place }
  /** One of the buttons of the lift that lead nowhere just now. */
  | { readonly type: 'shut'; readonly to: Place }
  /** Somebody in the lobby, by their id. */
  | { readonly type: 'person'; readonly id: number }
  /** Somebody on a floor who is worth walking up to: to hand something over, to show the door, or to take sides. */
  | { readonly type: 'mate'; readonly id: number }
  /** Ourselves, with something to put down. */
  | { readonly type: 'self' }
  /** The intercom in the lobby. */
  | { readonly type: 'intercom'; readonly front: Point }
  /** Something to pick up or to use, and where to stand for it. */
  | { readonly type: 'spot'; readonly point: Point; readonly thing: Thing }
  /** One of the three things of the morning. */
  | { readonly type: 'offer'; readonly point: Point }
  /** Something in the lobby that tells of the building's past. */
  | { readonly type: 'thing'; readonly thing: LobbyThing; readonly front: Point }
  /** The door to the town, in the lobby. */
  | { readonly type: 'wayOut'; readonly front: Point }
  /** The lift in the lobby, or one of the parts over its doors. */
  | { readonly type: 'lift'; readonly part: LiftPart; readonly front: Point }
  /** The vacuum cleaner of the lobby; also ourselves, while we sit on it. */
  | { readonly type: 'robot' }
  /** What is on tonight. */
  | { readonly type: 'poster'; readonly front: Point }
  /** A lift in the lobby, the rack over it included: the floor one wants to play on. */
  | { readonly type: 'door'; readonly floor: number }
  /** The lever that mixes the floors. */
  | { readonly type: 'lever' }
  | { readonly type: 'floor'; readonly point: Point; /** Of something in the lobby that is stood before. */ readonly isFront?: boolean };

/** Whoever rides the vacuum cleaner sits on it with crossed legs, and it does the walking. */
const onWheels = ({ x, y }: Point): Partial<TeamPerson> => ({ sitting: 'floor', gait: 0, hop: 0, at: { x, y: y - ON_ROBOT } });

/** The doors begin to shut so many seconds before the lifts leave. */
const SHUTS_S = 1.1;
/** So long the lever is held: a press alone only moves it a little. */
const PULL_S = 0.55;
/** Drawn down by this many pixels it has been pulled, however fast. */
const PULL_PX = 16;
/** Let go too early, it shows what it wants: down by itself, the ring filling, and back up. */
const LESSON_S = 1.1;
const smoothly = (t: number): number => t * t * (3 - 2 * t);

export interface SceneOptions {
  readonly calm: boolean;
  /** The viewer has finished the story of the lighthouse. */
  readonly postcard: boolean;
  /** Which change of a title on the wall this browser has seen. */
  readonly seen?: Seen;
  /** There is a studio to go up to from the lobby. */
  readonly hasStudio?: boolean;
  /** The viewer is only the camera: their own cat is not in the picture. */
  hideOwn?: boolean;
}

/** Draws the room the viewer is in, with everybody in it. Reads the model and the walker, changes neither. */
export class RoomScene {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly background = document.createElement('canvas');
  private backgroundKey = '';
  private scale = 1;
  private pixels = 0;
  /** Pixels of the page in one unit of the room. */
  private unit = 7;
  /** Where the mouse is, and which co-workers have a name over their head. */
  private pointer: Point | null = null;
  private readonly callouts = new Callouts();
  private tagMemory = new TagMemory();
  private time = 0;
  /** The room's clock when time last went by here: a page that is hidden or slow draws little, and still gets older. */
  private seenAt: number | null = null;
  /** Seconds of it since the last frame. */
  private sinceFrame = 0;
  private readonly poses = new Poses();
  private readonly effects = new Effects(OFFICE_ART.feel);
  private readonly banners = new Banners();
  /** The arm the viewer's own character waves with. */
  private waveArm: 1 | -1 = 1;
  private cat = this.newCat(false);
  private guided = false;
  private doorOpen = 0;
  /**
   * The buttons of the elevator. `shut`: whoever steps out does not want to choose again at
   * once. `ready`: they are there as soon as somebody stops here, but an alarm in reach comes
   * first, because both use the number keys. `asked`: the player wants them, alarm or not.
   */
  private chooser: 'shut' | 'ready' | 'asked' = 'shut';
  /** Since when, and where, everybody has been in this room. */
  private readonly spread = new Spread();
  private readonly arrivals = new Map<number, { readonly at: number; readonly spot: Point }>();
  private lobbyOpen = 0;
  /** 0..1: enough people are in the lobby for the chosen game. */
  private ready = 0;
  /** 0..1: the round cannot start for lack of people, and the intercom is the way out of that. */
  private calling = 0;
  /** The support line, and when somebody picked up. */
  private readonly line = new SupportLine();
  private pickedUpAt = -Infinity;
  /** What it has begun to do since this was last asked. `isKnown`: we have used it before. */
  followLine(now: number, isKnown: boolean): 'rings' | 'answers' | null {
    this.passTo(now);
    const { model, time, line } = this;
    const inLobby = model.stage?.t === 'lobby';
    const isHeld = inLobby && model.ringing;
    const isAnswered = line.isHeld && !isHeld && inLobby && model.players.some((p) => p.bot && !p.leaving);
    if (isAnswered) this.pickedUpAt = time;
    const begins = line.follow(time, { isAlone: inLobby && this.isShort, isHeld, isKnown });
    return isAnswered ? 'answers' : begins ? 'rings' : null;
  }
  /** The vacuum cleaner, where it is drawn. In a room that does not know how to be asked for a ride it is a picture. */
  private isRobot({ x, y }: Point, margin: number): boolean {
    const ridden = this.model.fun?.robot;
    if (ridden === undefined || this.model.me?.watch !== false) return false;
    const at = this.model.isOnRobot ? this.walker.position : (this.robot.at ?? robotAt(ridden, this.seenAt ?? 0));
    const box = robotBox(at);
    return within({ x, y }, { x: box.x - margin, y: box.y - margin, w: box.w + margin * 2, h: box.h + margin * 2 });
  }
  private readonly robot = new RobotShow();
  /** It wants nobody else just now. */
  refuseRobot(): void {
    this.robot.refuse();
  }
  private readonly deskBell = new DeskBell();
  private pressedBellAt = -Infinity;
  /** We have pressed the bell; on the way to it that rings nothing yet. */
  pressBell(now: number): void {
    if (within(this.walker.position, LOBBY_OBJECTS.bell.zone) && now - this.pressedBellAt >= AGAIN * 1000) this.pressedBellAt = now;
  }
  /** What the bell on the reception has begun to do in the picture that was drawn for `now`. */
  followBell(now: number): ReturnType<DeskBell['follow']> {
    return this.life && this.deskBell.follow(this.life.bell, now / 1000);
  }
  /** The round cannot start for lack of people. */
  private get isShort(): boolean {
    // No colleague plays the word game, so the line would call for nothing
    return this.model.lift.game === 'night' && !this.model.lift.studio && this.model.me?.watch === false && this.model.players.filter((p) => p.here || p.bot).length < TEAM.minPlayers;
  }
  private answered: { readonly why: 'short' | 'holder' | 'poster' | 'roof'; readonly at: number } | null = null;
  private isGoingUp = false;
  private shownHouse: House | null = null;
  private shownSeason: Season | null = null;
  /** The newest title that has been drawn with a new pin, and when. */
  private glintFor: { readonly game: number; readonly at: number } | null = null;
  /** The seal of a ripe season: whose it was looked at, and when it catches the light. */
  private sealOf = 0;
  private sealAt: number | null = null;
  private shownPast: LobbyPast = NO_PAST;
  private pastCount = 0;
  private life: LobbyLife | null = null;
  private readonly motion = new LobbyMotion();
  private readonly voices = new Chorus<EmoteKind>();
  /** What half of the lobby has said at once, and when, on the room's clock. */
  private chorus: { readonly kind: EmoteKind; readonly at: number } | null = null;
  /** Order in which people came to the coffee machine, as far as we have seen it. */
  private queue: number[] = [];
  private brewingSince = 0;
  /** Stations that ring in the dark, where nobody of us can read them. */
  private unread: ReadonlySet<string> = new Set();
  private brewer = 0;
  private solvedAt = -Infinity;
  /** When the mug began to roll, for those who saw it. */
  private spiltAt = -Infinity;
  private dim = 0;
  /** What the fuse does to the light, and where the brightest place is: the building around the room follows both. */
  readonly fuse = new FuseShow();
  readonly spot = new Spotlight();
  /** Hands, things and guests; and the votes of the morning. */
  readonly show: FloorShow;
  readonly dawn: DawnShow;
  /** The station we have picked out from the megaphone. */
  called: string | null = null;
  private readonly lights = new LightMap();
  /** How coarse the light is painted: an index into `COARSE`. */
  thrift = 0;
  /** 0..1 of the time we have to stand still for a prank; null when there is none here. Nobody else sees it. */
  hold: number | null = null;
  /** Where everybody stood when the doors opened. */
  private startsOfDraw = new Map<number, Point>();
  /** Where everybody in the lobby is seen right now, by id. */
  private seen: readonly (readonly [id: number, at: Point])[] = [];
  /** The same where the picture has moved them aside. */
  private shown: readonly (readonly [id: number, at: Point])[] | null = null;
  private drawKey = 0;
  private routesOfDraw = new Map<number, readonly Point[]>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly model: TeamModel,
    private readonly walker: Walker,
    private readonly options: SceneOptions,
  ) {
    this.ctx = canvas.getContext('2d');
    this.show = new FloorShow(model, options.calm);
    this.dawn = new DawnShow(model, options.calm);
  }

  resize(side: number): void {
    this.side = side;
    this.unit = side / 100;
    const pixels = Math.max(1, Math.round(side * Math.min(3, window.devicePixelRatio || 1)));
    if (pixels === this.pixels) return;
    this.pixels = pixels;
    this.scale = pixels / 100;
    this.canvas.width = this.canvas.height = pixels;
    this.backgroundKey = '';
  }

  /** `now` on the room's clock, here and below. */
  announce(banner: Banner, now: number): void {
    this.passTo(now);
    this.banners.interrupt(banner);
  }
  /** After what is being said, instead of in its place. */
  follow(banner: Banner, now: number): void {
    this.passTo(now);
    this.banners.add(banner);
  }

  /** Everything that lasts for a while gets older by the clock, not by the frames there were. */
  private passTo(now: number): void {
    const seconds = this.seenAt === null ? 0 : Math.max(0, (now - this.seenAt) / 1000);
    this.seenAt = now;
    this.time += seconds;
    this.banners.pass(seconds);
    this.effects.pass(seconds);
    this.sinceFrame += seconds;
  }

  /** Another round: what the last one had still to say is old news, and it waits while no room is drawn. */
  hush(): void {
    this.banners.clear();
  }

  /** A new room: nobody in it has a past here. */
  moved(): void {
    const own = this.ahead ? this.before.getContext('2d') : null;
    if (own && this.pixels > 0) {
      this.before.width = this.before.height = this.pixels;
      own.drawImage(this.canvas, 0, 0);
      this.beforeAt = this.time;
    }
    this.arrived = this.ahead !== null;
    this.ahead = null;
    this.lift.clear();
    this.poses.clear();
    this.callouts.clear();
    this.tagMemory = new TagMemory();
    this.arrivals.clear();
    this.spread.clear();
    this.queue = [];
    this.doorOpen = this.arrived ? 0 : 1;
    this.spiltAt = -Infinity;
    this.dim = 0;
    this.chooser = 'shut';
    this.spot.follow({ k: 'quiet' }, 1, true);
    this.show.clear();
    this.called = null;
  }

  /** Shows the buttons of the elevator, for a viewer who stands in front of it. */
  openChooser(): void {
    this.chooser = 'asked';
  }
  /** Back to the alarm next to the elevator. */
  closeChooser(): void {
    this.chooser = 'ready';
  }

  /** Stands where the elevator can be called from. */
  get atLift(): boolean {
    const { here, stage, isCat } = this.model;
    if (stage?.t !== 'night' || isCat || (here.at < 0 && here.at !== BASEMENT)) return false;
    return distance(this.walker.position, here.at === BASEMENT ? basementLift() : OFFICE_ELEVATOR) <= 8;
  }

  /** `action`: what we ourselves solved it with. The server does not say what the others pressed. */
  react(event: RoomEvent, now: number, action: Action | null = null): void {
    this.passTo(now);
    this.show.hear(event, this.time, now);
    if (event.e === 'close' && event.how === 'correct' && event.by === this.model.id && this.model.isGuest) this.show.neighbourly(event.station, this.time);
    if (event.e === 'close') {
      const station = stationOf(OFFICE, event.station);
      const good = event.how === 'correct';
      if (good) this.effects.add(station, true, [`+${event.points}`], action);
      // What it was, and what it has cost, hangs on a string (FloorShow)
      else this.effects.add(station, false, []);
      // What is waved away is not worth a jump. Only our own: of the others nobody says what they pressed.
      if (good && event.by === this.model.id && action === 'ignore') this.waveArm = station.box.x + station.box.w / 2 > this.walker.shown.x + 1 ? -1 : 1;
      else if (event.by !== null) this.poses.cheer(event.by);
    }
    if (event.e === 'blackout' && event.is === 'solved') this.solvedAt = this.time;
    if (event.e === 'blackout') {
      if (event.is === 'on') this.fuse.blow(now, true);
      else this.fuse.restore(now, event.is === 'solved');
    }
    // Whoever has knocked it over has seen it roll already
    if (event.e === 'trace' && event.trace.k === 'cup' && this.mischief?.k !== 'cup') this.spiltAt = this.time;
    if (event.e === 'rested') this.queue = this.queue.filter((id) => id !== event.by);
  }

  /** Somebody in the lobby has made a sign. True when half of the room has by now: it is written large then. */
  hearSign(k: Emote, by: number, at: number): EmoteKind | null {
    if (k === 'meow' || this.model.here.at !== LOBBY || this.model.people.get(by)?.watch !== false) return null;
    const kind = EMOTE_ART[k];
    if (!this.voices.hear(kind, by, at, this.realPeople)) return null;
    this.chorus = { kind, at };
    return kind;
  }

  /** Where the elevator can take the viewer from where they stand; empty when they are not at one. */
  choices(): (ElevatorChoice & { readonly to: Place })[] {
    const { model, walker } = this;
    const { here, home, blackout } = model;
    if (walker.moving) this.chooser = 'ready';
    if (this.chooser === 'shut' || walker.moving || !this.atLift || model.isHolding) return [];
    if (this.chooser === 'ready' && this.inReach()) return [];
    // Those whose own floor still needs them count as guests elsewhere.
    const bound = home !== null && model.brief[home]?.alive === true;
    const floors = model.brief.map((f, i) => {
      const own = i === home;
      const full = bound && !own && f.guests >= TEAM.ride.maxGuests;
      return {
        to: i, label: String(i + 1), color: floorColor(i), status: floorStatus(f.meter, !f.alive),
        ...(own || !bound ? {} : { guests: { count: f.guests, max: TEAM.ride.maxGuests } }),
        blocked: i === here.at || full || (!own && !f.alive),
      };
    });
    return here.at === BASEMENT ? floors : [...floors, ...(blackout ? [{ to: BASEMENT, label: 'B', color: '#ffc861', urgent: true }] : [])];
  }

  private pointAt(clientX: number, clientY: number): Point {
    const rect = this.canvas.getBoundingClientRect();
    return { x: ((clientX - rect.left) / rect.width) * 100, y: ((clientY - rect.top) / rect.height) * 100 };
  }
  /** The mouse is there now, or, without a place, nowhere over the room. */
  hover(client: { readonly clientX: number; readonly clientY: number } | null): void {
    this.pointer = client && this.pointAt(client.clientX, client.clientY);
  }
  /** A finger has been there: whoever it meant says their name for a while. */
  touch({ clientX, clientY }: { readonly clientX: number; readonly clientY: number }): void {
    const id = this.personAt(this.pointAt(clientX, clientY));
    if (id !== null) this.callouts.tap(id, this.time);
  }

  /** `finger`: it covers what it means, and small things are pressed next to it. */
  hit(clientX: number, clientY: number, finger = false): Hit {
    const point = this.pointAt(clientX, clientY);
    const inside = (b: Station['box'], margin: number, above = margin) =>
      point.x >= b.x - margin && point.x <= b.x + b.w + margin && point.y >= b.y - above && point.y <= b.y + b.h + margin;
    const { at } = this.model.here;
    const choices = this.choices();
    const picked = choiceBoxes(choices.length).findIndex((b) => inside(b, 0.8));
    const choice = choices[picked];
    if (choice) return { type: choice.blocked ? 'shut' : 'choice', to: choice.to };
    const ground = this.ground;
    const floor: Hit = { type: 'floor', point: ground.toRoom(point) };
    if (at === LOBBY) {
      const waits = this.model.stage?.t === 'lobby';
      // Over everybody's head, so it is never somebody who is meant
      const part = waits ? liftPartAt(point, this.hasStudio, this.model.lift.game) : null;
      if (part) return { type: 'lift', part, front: this.placeAtLift };
      if (waits && this.hasLever && within(point, LEVER)) return { type: 'lever' };
      const door = point.y < 30 ? lobbyDoorAt(this.lobbyFloors, point.x) : -1;
      // Over the heads of those who stand before it hangs its rack
      if (waits && door >= 0 && point.y > 12 && point.y < 22.5 && this.model.lift.game === 'night') return { type: 'door', floor: door };
      // Whoever has the phone only runs, at somebody, too; and at whoever has it the others only run
      const carrier = this.model.fun?.pager?.by ?? null;
      const chase = carrier === this.model.id;
      const someone = waits ? this.personAt(point) : null;
      if (someone !== null && someone !== this.model.id && (chase || someone === carrier)) return { type: 'floor', point: this.seen.find(([id]) => id === someone)![1] };
      const person = waits ? this.meantAt(point, finger) : null;
      const thing = this.model.stage?.t === 'lobby' && !chase ? pastAt(finger ? this.aimed(point) : point, this.past) : null;
      if (person !== null) return { type: 'person', id: person };
      if (waits && !chase && this.isRobot(point, finger ? 1.6 : 0.5)) return { type: 'robot' };
      if (waits && someone === this.model.id && this.model.isOnRobot) return { type: 'robot' };
      if (thing) return { type: 'thing', thing, front: frontOfThing(thing, point) };
      if (this.model.stage?.t === 'lobby' && within(point, LOBBY_OBJECTS.intercom.tap)) return { type: 'intercom', front: LOBBY_OBJECTS.intercom.front() };
      if (this.model.stage?.t === 'lobby' && within(point, LOBBY_OBJECTS.wayOut.tap)) return { type: 'wayOut', front: LOBBY_OBJECTS.wayOut.front() };
      if (waits && within(point, LOBBY_OBJECTS.poster.tap)) return { type: 'poster', front: LOBBY_OBJECTS.poster.front() };
      if (door >= 0) return { type: 'door', floor: door };
      const front = frontOf(point);
      return { type: 'floor', point: front, ...(front !== point && { isFront: true }) };
    }
    if (at === BASEMENT) return Math.abs(point.x - 50) < 11 && point.y > 83 ? { type: 'elevator' } : floor;
    if (this.dawn.morning) return this.dawnHit(point, floor);
    const ringing = this.ringingAt(point);
    if (ringing) return { type: 'station', id: ringing };
    const mate = this.mateAt(point);
    if (mate !== null) return { type: 'mate', id: mate };
    // Whoever stands in front of a station means the station
    const holds = !this.model.isCat && ((this.model.hands !== null && !isLoot(this.model.hands)) || this.model.figure?.is('riding') === true);
    if (holds && this.personAt(point) === this.model.id && !OFFICE.room.stations.some((s) => inside(s.box, 0))) return { type: 'self' };
    const spot = this.model.isCat ? null : spotAt(point, this.show.look);
    if (spot) return { type: 'spot', point: spot.front, thing: spot.thing };
    if (inside({ x: 44, y: 6, w: 12, h: 23 }, 0.5)) return { type: 'elevator' };
    const station = OFFICE.room.stations.find((s) => inside(s.box, 2.5, 9));
    if (station) return { type: 'station', id: station.id };
    if (inside(LAMP_BOX, 0)) return { type: 'floor', point: SOCKET.front };
    return inside(OFFICE.room.rest.box, 1, 6) ? { type: 'rest' } : floor;
  }

  /**
   * On a small picture the board and what hangs around it are smaller than a fingertip: right next to one of them
   * is on it, as long as nothing else is there. Gives the point that is meant.
   */
  private aimed(point: Point): Point {
    const { board, shelf, photos, book, bell, pager, intercom } = LOBBY_OBJECTS;
    if ([board, shelf, photos, book, bell, pager, intercom].some(({ tap }) => within(point, tap))) return point;
    const half = (FINGER_PX / 2) * (100 / this.canvas.getBoundingClientRect().width);
    const [near] = [board, photos, book].map(({ tap }) => tap)
      .map((b) => ({ b, aside: Math.abs(point.x - b.x - b.w / 2) - Math.max(half, b.w / 2), over: Math.abs(point.y - b.y - b.h / 2) - Math.max(half, b.h / 2) }))
      .filter(({ aside, over }) => aside <= 0 && over <= 0);
    return near ? { x: Math.min(near.b.x + near.b.w, Math.max(near.b.x, point.x)), y: Math.min(near.b.y + near.b.h, Math.max(near.b.y, point.y)) } : point;
  }

  /** What a finger means in the morning: somebody, the machine, or one of the three things. */
  private dawnHit(point: Point, floor: Hit): Hit {
    const now = this.seenAt ?? 0;
    if (this.dawn.isChoosing(now)) {
      const offer = OFFER_SPOTS.find(({ x, y }) => Math.abs(point.x - x) < 7.6 && point.y > y - 17 && point.y < y + 5);
      if (offer) return { type: 'offer', point: offer };
    }
    if (this.dawn.isAsking(now)) {
      const suspects = this.model.ballot?.suspects ?? [];
      const id = this.personAt(point);
      if (id !== null && id !== this.model.id && suspects.includes(id)) return { type: 'mate', id };
      const { box: b } = OFFICE.room.rest;
      if (point.y > b.y - 8 && point.x > b.x - 2 && point.x < b.x + b.w + 6) return { type: 'rest' };
      // They do not stand still for it
      const aside = (at: Point): number => distance({ x: at.x, y: Math.min(at.y, Math.max(at.y - 13, point.y)) }, point);
      const close = (this.shown ?? this.seen).filter(([who, at]) => who !== this.model.id && suspects.includes(who) && aside(at) <= BESIDE).sort(([, a], [, c]) => aside(a) - aside(c))[0];
      if (close) return { type: 'mate', id: close[0] };
    }
    return floor;
  }

  /** Whoever a finger on them means more than the floor they stand on; null for all the others. */
  private mateAt(point: Point): number | null {
    const { model } = this;
    if (model.isCat) return null;
    const id = this.personAt(point);
    const info = id === null ? undefined : model.people.get(id);
    const figure = id === null ? undefined : model.figures.get(id);
    if (id === null || !info || !figure || id === model.id || info.watch) return null;
    const { hands } = model;
    const guest = this.isVisiting(id);
    // We have something for them, or they have something and we have free hands
    const gives = (thing: Thing | null, chair: boolean): boolean => chair || (thing !== null && !isLoot(thing));
    const handy = hands === 'coffee' || hands === 'thermos' || gives(hands, model.figure?.is('riding') === true) || (hands === null && gives(figure.hands, figure.is('riding')));
    return guest || handy ? id : null;
  }

  /** We are in the lift: how far the picture of it is. */
  ride(now: number): RideView | null {
    const { here } = this.model;
    if (here.at !== RIDING) {
      this.waits = null;
      return null;
    }
    // Decided once, when the doors are called: a plan that changes on the way is a jump
    this.waits ??= this.show.holdsBack;
    const ride = rideAt(here, now, this.waits);
    if (!ride || !this.options.calm) return ride;
    const there = ride.age >= CALM_AT;
    return { ...ride, at: there ? ride.to : ride.from, open: 1, inside: 1, shut: 1 };
  }
  private waits: boolean | null = null;

  /** One for the room we are in and the one we are on the way to. */
  private foresight = new Foresight();
  /** The page goes. */
  leave(): void {
    this.foresight.end();
  }

  /** The floor we are on the way to, as far as one can know it from outside: nobody is in it yet, and what rings there is red. */
  private ahead: { readonly place: Place; readonly scene: RoomScene; readonly look: TeamModel } | null = null;
  private drawAhead(place: Place, now: number): void {
    const { model } = this;
    if (this.ahead?.place !== place) {
      const look = Object.create(model) as TeamModel;
      const empty = { figures: new Map(), alarms: new Map(), coming: new Map(), foretold: new Map(), traces: [], chainAt: [], lamps: 0, lampsOutBy: null, goods: { loose: [], tools: [], gone: [], locked: null, hung: 0, dry: 0 } };
      const here = { at: place, to: null, opens: 0, rules: this.lastRules, perks: [], from: place };
      for (const [key, value] of Object.entries({ ...empty, here })) Object.defineProperty(look, key, { value, writable: true });
      this.ahead = { place, look, scene: new RoomScene(this.canvas, look, this.walker, this.options) };
      this.ahead.scene.doorOpen = 0;
      this.ahead.scene.foresight = this.foresight;
    }
    const { scene, look } = this.ahead;
    if (place >= 0) {
      look.alarms.clear();
      model.floorSeen(place).ringing.forEach(({ station, urgency }, i) => look.alarms.set(-1 - i, { id: -1 - i, station, say: null, sounds: null, text: '', clue: null, chain: false, lasts: 1_000, ends: now + 1_000 * (1 - urgency) }));
    }
    scene.resize(this.side);
    scene.draw(now);
  }
  private lastRules: TeamModel['here']['rules'] = null;
  private side = 100;
  /** Everybody else's rides. */
  readonly lift = new LiftShow();
  private arrived = false;
  /** The picture we come from, which goes over into this one. */
  private readonly before = document.createElement('canvas');
  private beforeAt = -Infinity;

  /** 0..1: how low our lamp is, since the cat has been at it. */
  get dimness(): number {
    return this.dim;
  }

  /** We are gone, and so is what we carry. */
  escape(now: number): void {
    this.passTo(now);
    this.show.gotAway(this.time);
  }
  /** What belongs to this floor stays here when the doors shut. */
  leaveBehind(thing: Laid, now: number): void {
    this.passTo(now);
    this.show.leaveBehind(thing, this.time);
  }
  /** Somebody else a finger is on, for whatever it wants from them. */
  point(id: number, now: number): void {
    this.passTo(now);
    this.show.point(id, this.time);
  }
  /** Somebody on our floor who plays, under this finger. */
  someoneAt({ clientX, clientY }: { readonly clientX: number; readonly clientY: number }): number | null {
    const { model } = this;
    const id = model.here.at >= 0 && !this.dawn.morning ? this.personAt(this.pointAt(clientX, clientY)) : null;
    return id !== null && id !== model.id && model.people.get(id)?.watch === false ? id : null;
  }
  /** Dots from what a station lacks to where that is. */
  showWhere(station: string, now: number): void {
    this.passTo(now);
    this.show.showWhere(station, this.time);
  }
  /** Our hands were empty. */
  refuse(station: string, now: number): void {
    this.passTo(now);
    this.show.refuse(station, this.time);
  }

  /** The hidden cat sees what it has done at once; everybody else, and nobody sooner, when the room says so. */
  private mischief: Trace | null = null;
  didMischief(k: Trace['k'], station: string | null, now: number): void {
    this.passTo(now);
    // Longer than the room takes to tell; from then on the real one is there
    this.mischief = { k, station, until: now + TEAM.cat.delayMs + 2_000 };
    if (k === 'cup') this.spiltAt = this.time;
  }

  /** A guest whom somebody can only mean who wants to go to this spot. */
  guestNear(at: Point): number | null {
    return this.seen.filter(([id, spot]) => this.isVisiting(id) && distance(spot, at) <= 4).map(([id]) => id)[0] ?? null;
  }
  /** Somebody with a floor of their own, on ours. */
  isVisiting(id: number): boolean {
    const { model } = this;
    const home = model.people.get(id)?.home ?? null;
    return !model.isGuest && home !== null && home !== model.here.at && model.brief[home]?.alive === true;
  }
  /** Something could still go from one of us to the other. */
  canHand(id: number): boolean {
    const { model } = this;
    const other = model.figures.get(id);
    if (!other || model.people.get(id)?.home === undefined) return false;
    const gives = (f: { readonly hands: Thing | null; is(flag: 'riding'): boolean }): boolean => f.is('riding') || (f.hands !== null && !isLoot(f.hands));
    const own = model.figure;
    return own !== null && (gives(own) || (own.hands === null && gives(other)));
  }

  /** Somebody within a few steps who could take what we have, or give us what they have. */
  handyFor(): number | null {
    const { model, walker } = this;
    if (model.isCat || model.here.at < 0 || model.stage?.t !== 'night') return null;
    return nearestHand({ at: walker.position, hands: model.figure?.is('riding') ? 'chair' : model.hands }, this.show.others());
  }
  get atIntercom(): boolean {
    return this.model.here.at === LOBBY && within(this.walker.position, LOBBY_OBJECTS.intercom.zone);
  }
  /** Where the room counts whoever waits for the lift. */
  get atLobbyLift(): boolean {
    return this.model.here.at === LOBBY && within(this.walker.position, LOBBY_OBJECTS.lift.zone);
  }
  /** The middle of the lift's display, in pixels of the window. */
  get displayAt(): Point {
    const { x, y, w, h } = displayBox(this.hasStudio ? 3 : 2);
    const { left, top, width } = this.canvas.getBoundingClientRect();
    return { x: left + ((x + w / 2) * width) / 100, y: top + ((y + h / 2) * width) / 100 };
  }
  get hasStudio(): boolean {
    return this.options.hasStudio === true;
  }
  /** A press on the lift that leads nowhere, answered where it was pressed: too few of us, or it is somebody else's to press. */
  answerLift(why: 'short' | 'holder' | 'poster' | 'roof'): void {
    this.answered = { why, at: this.time };
    // The way out of being too few rings at once
    if (why === 'short' && this.model.lift.game === 'night') this.line.ring(this.time);
  }
  /** The studio calls: the doors open, and take us along. */
  goUp(): void {
    this.isGoingUp = true;
  }
  /** Something of ours that could lie on the floor instead. */
  get hasHandsFull(): boolean {
    const { model } = this;
    return !model.isCat && model.stage?.t === 'night' && model.here.at !== RIDING && ((model.hands !== null && !isLoot(model.hands)) || model.figure?.is('riding') === true);
  }

  /** Where somebody is seen right now. */
  whereIs(id: number): Point | null {
    return this.seen.find(([who]) => who === id)?.[1] ?? null;
  }

  /**
   * The station whose clock or badge is there. They hang in front of everything else, the lift included.
   * In the dark there are only lamps where the clocks are, and no badges.
   */
  private ringingAt(point: Point): string | null {
    const { model } = this;
    const selected = model.isCat ? null : this.selected();
    const found = OFFICE.room.stations.flatMap((s) => {
      const alarm = model.alarmAt(s.id);
      // As if the clock had its full size, for the measures it is drawn with
      const at = bubbleAt(s);
      const grown = { x: at.x + (point.x - at.x) / SMALLER, y: at.y + TIP + (point.y - at.y - TIP) / SMALLER };
      const near = { x: at.x + (grown.x - at.x) * AROUND_CLOCK, y: at.y + (grown.y - at.y) * AROUND_CLOCK };
      const away = alarm && onBubble(near, s, { active: s === selected, tell: alarm.say !== null && !this.unread.has(s.id) });
      return away == null ? [] : [{ id: s.id, away }];
    });
    return found.sort((a, b) => a.away - b.away)[0]?.id ?? null;
  }

  /** Whose body is there; whoever stands in front counts. */
  private personAt({ x, y }: Point): number | null {
    const [tall, half] = [20 * this.figureScale, 5 * this.figureScale];
    const under = (this.room >= 0 && this.shown ? this.shown : this.seen).filter(([, at]) => Math.abs(x - at.x) <= half && y <= at.y + 1 && y >= at.y - tall);
    return under.sort(([, a], [, b]) => b.y - a.y)[0]?.[0] ?? null;
  }

  /**
   * Whose card a press in the waiting room asks for: whose face is there. Everything else of somebody is the floor
   * they stand on, and so is their name: in a crowd one presses there to walk in between, and what a press does must
   * not depend on who else is near.
   */
  private meantAt(point: Point, finger: boolean): number | null {
    const k = this.figureScale;
    const margin = finger ? 0.8 : 0;
    const [first] = this.seen.filter(([, at]) => point.y <= at.y && point.y >= at.y - 19.6 * k - margin && Math.abs(point.x - at.x) <= 4.6 * k + margin).sort(([, a], [, b]) => b.y - a.y);
    if (!first || first[0] === this.model.id) return null;
    return point.y <= first[1].y - 9.4 * k + margin ? first[0] : null;
  }

  /** The room in the picture: the one that is left, while the lift is on its way. */
  private get room(): Place {
    const { here } = this.model;
    return here.at === RIDING ? here.from : here.at;
  }
  private get ground(): Ground {
    return groundOf(this.room, this.model.floors);
  }
  private get figureScale(): number {
    return scaleOf(this.room);
  }
  private get tags(): TagView {
    return { memory: this.tagMemory, unit: this.unit };
  }

  /** Lifts in the lobby. */
  private get lobbyFloors(): number {
    const { stage, doors } = this.model;
    return stage?.t === 'draw' ? stage.floors : doors;
  }
  private get hasLever(): boolean {
    return this.model.doors > 1 && this.model.lift.game === 'night';
  }

  // --- Who plays on which floor ---------------------------------------------------------

  readonly tagsShow = new TagsShow();
  /** The lever in our hand, since when; null: let go. */
  private pulledSince: number | null = null;
  private wiggles = -Infinity;
  private lesson = -Infinity;
  /** Our own tag, taken off its hook by hand; null: it hangs. */
  private carried: Point | null = null;
  /** The lever has given us another door: our tag waits for us, or goes ahead. */
  led: 'waits' | 'goes' | null = null;
  /** Is our own tag there? */
  isOwnTag(clientX: number, clientY: number): boolean {
    const at = this.pointAt(clientX, clientY);
    const tag = this.tagsShow.tags.find((t) => t.id === this.model.id);
    return tag !== undefined && !this.model.isCat && this.model.stage?.t === 'lobby' && this.model.lift.leaves === undefined && Math.abs(tag.x - at.x) < 2.2 && Math.abs(tag.y - at.y) < 2.6;
  }
  /** Where the hand has it, in pixels of the window; null: let go. */
  carry(to: { readonly x: number; readonly y: number } | null): void {
    this.carried = to && this.pointAt(to.x, to.y);
  }
  /** Only touched: it shows that it comes off its hook. */
  nudgeTag(): void {
    this.tagsShow.nudge();
  }
  /** We want to play on that floor. `false`: we do already, or it cannot be, which shows on the wall. */
  takeSeat(floor: number): boolean {
    const { model } = this;
    return this.tagsShow.choose(floor, { people: model.seated, doors: model.doors, me: model.id });
  }
  /** A press on the lever. False: it is not ours, or not now, and it only rattles. */
  grab(): boolean {
    if (!this.model.canMix(this.atLobbyLift) || this.tagsShow.isMixing) {
      this.wiggles = this.time;
      return false;
    }
    this.pulledSince = this.time;
    return true;
  }
  /** It has been held for long enough: true once. */
  followGrab(): boolean {
    if (this.pulledSince === null) return false;
    if (!this.model.canMix(this.atLobbyLift)) this.letGo();
    else if (this.time - this.pulledSince >= PULL_S) {
      this.pulledSince = null;
      return true;
    }
    return false;
  }
  /** Drawn down with the pointer, by so many pixels. */
  drag(down: number): void {
    if (this.pulledSince !== null && down >= PULL_PX) this.pulledSince = -Infinity;
  }
  /** Too early: it springs back, and shows how far it has to go. */
  letGo(): void {
    if (this.pulledSince !== null) this.lesson = this.time;
    this.pulledSince = null;
  }
  private readonly dresses = new Map<number, { readonly dress: Dress; readonly bot: boolean; readonly away: boolean }>();
  private rackOut: number | null = null;
  private wallOf(dt: number, now: number): SeatWall {
    const { model, tagsShow: show, options: { calm }, time } = this;
    const { stage, mix: pull } = model;
    const isLobby = stage?.t === 'lobby';
    const people = isLobby ? model.seated : model.players.map((p) => ({ id: p.id, seat: p.home, bot: p.bot === true }));
    for (const p of model.players) this.dresses.set(p.id, { dress: dressedAs(p.name, dressOf(p)), bot: p.bot === true, away: !p.here });
    const pointed = isLobby && this.pointer && this.pointer.y < 30 && this.pointer.y > 12 ? lobbyDoorAt(this.lobbyFloors, this.pointer.x) : -1;
    show.follow(time, {
      people, doors: this.lobbyFloors, me: model.id, mix: pull && isLobby ? { n: pull.n, age: (now - pull.at) / 1000 } : null, called: !isLobby || model.lift.leaves !== undefined,
      over: pointed < 0 || model.isCat ? null : pointed, carried: isLobby ? this.carried : null, leads: isLobby ? this.led : null, isStale: model.isStale, still: calm,
      on: (id) => { const at = this.whereIs(id); return at && { x: at.x, y: at.y - 5.5 }; },
    });
    const goal = Number(model.lift.game === 'night');
    this.rackOut = this.rackOut === null || calm ? goal : mix(this.rackOut, goal, 1 - Math.exp(-dt * 9));
    const own = model.seated.find((p) => p.id === model.id)?.seat ?? null;
    const usable = model.canMix(this.atLobbyLift) && !show.isMixing;
    const [held, since] = [this.pulledSince === null ? 0 : Math.min(1, (time - this.pulledSince) / PULL_S), time - this.wiggles];
    const taught = (time - this.lesson) / LESSON_S;
    const shows = taught < 1 && held === 0 && usable ? (taught < 0.65 ? taught / 0.65 : 1 - (taught - 0.65) / 0.35) : 0;
    const wiggle = since < 0.5 ? 0.2 * Math.sin(since * 26) * (1 - since / 0.5) : 0;
    const loose = people.some((p) => p.seat === null);
    const beat = calm ? 0.8 : 0.55 + 0.45 * Math.sin(time * 3.4);
    const fresh = Math.max(0, 1 - show.ownAge / 4);
    return {
      out: this.rackOut, racks: show.racks, free: show.free, plays: !model.isCat && isLobby && model.lift.leaves === undefined,
      tags: show.tags.flatMap(({ id, seat, x, y, ...how }) => {
        const who = this.dresses.get(id);
        // Whoever is in the cabin has taken it along
        return !who || this.goneIn.has(id) ? [] : [{ ...how, at: { x, y }, look: { ...who, color: seat === null ? null : floorColor(seat), own: id === model.id } }];
      }),
      full: show.full,
      own: own === null || model.doors < 2 || show.seatOf(model.id, own) === null ? null : { door: own, glow: 0.4 + 0.6 * fresh * beat },
      lever: this.hasLever ? { down: held > 0 ? smoothly(held) * 0.85 : shows > 0 ? smoothly(shows) * 0.85 : show.arm + wiggle, usable, held: held || shows, calls: usable && (loose || model.isStale) ? beat : 0 } : null,
    };
  }
  private ribbonOf(id: number, seat: number | null): ReturnType<typeof lanyard> {
    const shown = this.tagsShow.seatOf(id, seat);
    return lanyard(shown === null ? null : floorColor(shown));
  }
  /** Their name is underlined in the colour of the floor they will be on. */
  private floorOf(id: number, seat: number | null): { readonly home?: string } {
    const shown = this.model.doors > 1 ? this.tagsShow.seatOf(id, seat) : null;
    return shown === null ? {} : { home: floorColor(shown) };
  }
  private readonly goneIn = new Set<number>();

  draw(now: number): void {
    const { ctx, model } = this;
    this.passTo(now);
    const dt = this.sinceFrame;
    this.sinceFrame = 0;
    if (!ctx) return;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    this.tagMemory.begin(this.time, this.options.calm);
    const { here } = model;
    const riding = here.at === RIDING;
    const at = riding ? here.from : here.at;
    if (!riding && here.rules) this.lastRules = here.rules;
    const next = riding ? (here.to ?? at) : at;
    this.foresight.expect(String(next), model.people.values(), model.id, this.scale * scaleOf(next), this.options.calm);
    const ride = this.ride(now);
    if (ride && ride.at !== ride.from) return this.drawAhead(ride.at, now);
    this.followFuse(now, dt);
    const motion: Motion = { time: this.time, calm: this.options.calm };
    if (at === LOBBY) this.drawLobby(ctx, dt, now);
    else if (at === BASEMENT) this.drawBasement(ctx, dt, now, riding);
    else this.drawOffice(ctx, at, dt, now, motion, riding);

    // The buttons of the lift are for pressing, and nothing lies over them
    if (!riding) {
      this.show.drawLosses(ctx, this.unit);
      this.show.drawStamps(ctx, this.unit);
    }
    if (!riding) {
      const choices = this.choices();
      if (choices.length > 0) drawElevatorChoice(ctx, { floor: choices[0]!, open: 1, choices, calm: this.options.calm }, this.time);
    }
    if (riding) {
      this.show.drawLosses(ctx, this.unit);
      this.show.drawStamps(ctx, this.unit);
    }
    const since = this.time - this.beforeAt;
    if (since < 0.3 && this.before.width > 1) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      fade(ctx, 1 - since / 0.3);
      ctx.drawImage(this.before, 0, 0, this.canvas.width, this.canvas.height);
      ctx.restore();
    }
    this.banners.draw(ctx, 0);
  }

  /** Whoever comes in later, or has missed the word, finds it as it is. */
  private followFuse(now: number, dt: number): void {
    const { fuse, model, options } = this;
    if (model.stage?.t !== 'night') return fuse.clear();
    if (model.blackout && !fuse.out) fuse.blow(now, false);
    if (!model.blackout && fuse.out) fuse.restore(now, false);
    fuse.follow(model.blackout?.held ?? [], dt, options.calm);
    fuse.settle(now);
  }

  /** The station we stand at, or are walking to, if it rings. */
  private meant(): string | null {
    const { model, walker } = this;
    if (model.isCat) return null;
    const own = this.selected();
    if (own) return own.id;
    const { target } = walker;
    return (target && OFFICE.room.stations.find((s) => model.alarmAt(s.id) && distance(s.front, target) <= CONFIG.walk.reach)?.id) ?? null;
  }

  // --- Everybody -------------------------------------------------------------------

  /** The people and owls in the room, ready to be drawn. */
  private cast(dt: number, now: number, at: Place, { hidden, queue = [] }: { readonly hidden?: (f: Figure) => boolean; readonly queue?: readonly number[] } = {}) {
    const { model, walker } = this;
    const ground = this.ground;
    const people: TeamPerson[] = [];
    const seen: (readonly [number, Point])[] = [];
    const owls: SpectatorOwl[] = [];
    const riding = model.here.at === RIDING;
    const spots = new Map<number, Point>();
    for (const figure of model.figures.values()) {
      const own = figure.id === model.id;
      spots.set(figure.id, ground.toView(besideFurniture(own ? walker.shown : figure.positionAt(now - DELAY_MS), ground)));
    }
    this.poses.forget(new Set(model.figures.keys()));
    this.life = at === LOBBY ? this.lifeNow(spots, now) : null;
    const using = this.life?.doing ?? NOTHING;
    const aside = this.asides(spots, using, at, dt);

    for (const figure of model.figures.values()) {
      const info = model.people.get(figure.id);
      const own = figure.id === model.id;
      if (!info || hidden?.(figure) || (own && (riding || this.options.hideOwn))) continue;
      const doing = using.get(figure.id) ?? {};
      const slot = doing.seat ?? (queue.length > 1 ? QUEUE_SLOTS[queue.indexOf(figure.id)] : undefined);
      const spot = spots.get(figure.id)!;
      const pose = this.poses.follow(figure.id, spot, dt, { small: at >= 0 ? SMALLER : 1, look: doing.look ?? this.lookOf(figure, own, at), aside: slot });
      if (this.options.calm && doing.seat && pose.rested > 0) pose.aside = { x: doing.seat.x - spot.x, y: doing.seat.y - spot.y };
      const away = aside.get(figure.id) ?? { x: 0, y: 0 };
      const apartFrom = { x: pose.at.x + away.x, y: pose.at.y + away.y };
      const floor = aside.has(figure.id) ? ground.toView(besideFurniture(ground.toRoom(apartFrom), ground)) : apartFrom;
      const place = { x: floor.x + pose.aside.x, y: floor.y + pose.aside.y };
      seen.push([figure.id, place]);
      const age = figure.emote ? (now - figure.emote.at) / 1000 : Infinity;
      if (info.watch) owls.push(at >= 0 ? this.show.owlOf(figure, info.name, own, place, figure.emote?.k === 'meow' ? age : 9, dt) : this.owlOf(figure, info, own, place, pose, age));
      else people.push({ ...this.personOf(figure, info, own, place, pose, age, at), ...(at === LOBBY && this.hasLever && !info.leaving ? { bib: this.ribbonOf(figure.id, info.seat ?? null), ...this.floorOf(figure.id, info.seat ?? null) } : {}), ...(info.flag && at === LOBBY ? { flag: true } : {}), ...(pose.rested > 0 ? this.pastimeOf(figure.id, doing, now) : {}), ...this.phoneOf(figure.id, now), ...(at === LOBBY && figure.id === model.fun?.robot?.by ? onWheels(place) : {}), ...(at >= 0 ? this.show.poseOf(figure, place) : {}), ...(this.dawn.morning ? this.dawn.poseOf(figure.id, now) : {}) });
    }
    this.seen = seen;
    const callouts = this.calloutsNow(using, now, at);
    const named = people.map((p) => ({ ...p, ...(p.key !== undefined && callouts.has(p.key) && { tag: callouts.get(p.key)! }) }));
    if (at >= 0 && !riding) this.show.remember(named);
    return { people: named, owls };
  }

  /** The co-workers in the picture, and whether they are just a gear or have a name as well. */
  private calloutsNow(using: ReadonlyMap<number, Pastime>, now: number, at: Place) {
    const { model } = this;
    const held = model.fun?.pager;
    const verdict = model.stage?.t === 'night' && model.stage.night > 1 ? model.verdict : null;
    const danced = using.get(model.id)?.dances === true;
    const colleagues = this.seen.flatMap(([id, spot]) => {
      const info = model.people.get(id);
      if (!info?.bot) return [];
      const involved = held?.by === id || model.pager === id || (held?.from === id && held.by === model.id && now - held.since < HANDED_MS)
        || (danced && using.get(id)?.dances === true) || verdict?.cat?.id === id || verdict?.accused?.id === id;
      return [{ id, at: spot, involved, leaving: at === LOBBY && info.leaving === true }];
    });
    const own = this.seen.find(([id]) => id === model.id)?.[1] ?? null;
    return this.callouts.follow(colleagues, { now: this.time, own, scale: this.figureScale, hovered: this.pointer && this.personAt(this.pointer) });
  }

  /** What somebody on a floor is reading: their name keeps off it. */
  private readonly answering = (at: Point) => OFFICE.room.stations.find((s) => this.model.alarmAt(s.id) && distance(s.front, at) <= CONFIG.walk.reach)?.box;

  /**
   * What goes on in the lobby. Who stands still, and since when, comes from the server's own word about
   * everybody, ourselves included, so that no two screens tell it differently.
   */
  private lifeNow(spots: ReadonlyMap<number, Point>, now: number): LobbyLife {
    const { model, poses } = this;
    const guests: Guest[] = [];
    for (const figure of model.figures.values()) {
      const info = model.people.get(figure.id);
      // Whoever rides past something does not use it
      if (!info || info.watch || !info.here || figure.id === model.fun?.robot?.by) continue;
      const pose = poses.get(figure.id);
      const spot = spots.get(figure.id)!;
      const arrived = pose !== undefined && distance(pose.at, spot) <= 0.02;
      const still = figure.is('fresh') || figure.is('walking') || !arrived ? 0 : Math.max(0, (now - DELAY_MS - figure.steppedAt) / 1000);
      guests.push({ id: figure.id, name: info.name, at: figure.last, still, ...(info.bot ? { bot: true } : {}) });
    }
    const life = lobbyLife(guests, { fun: model.fun, present: this.realPeople, now });
    // Not when we have gone meanwhile
    const bell = life.bell.by === null ? life.bell : pressedAgain(life.bell, (now - this.pressedBellAt) / 1000, model.id);
    // With our eyes on it
    return bell === life.bell ? life : { ...life, bell, doing: new Map(life.doing).set(model.id, { ...life.doing.get(model.id), look: { x: 0, y: -1 } }) };
  }

  /** Whoever "everybody" and "half of the room" mean: co-workers do not count, although they may dance along. */
  private get realPeople(): number {
    return this.model.players.filter((p) => p.here && !p.bot).length;
  }

  /** How somebody looks who is busy with the furniture. */
  private pastimeOf(id: number, { sitting, snack, slice, umbrella, bounce, dances, says, seat }: Pastime, now: number): Partial<TeamPerson> {
    const { calm } = this.options;
    const step: Partial<TeamPerson> = !dances ? {} : calm ? { cheer: 'both' } : danceOf(id, beatOf(now));
    return {
      ...(sitting && { sitting }), snack, ...(slice && { slice }), ...(umbrella && { lift: UMBRELLA_LIFT }), ...(seat && !sitting && !umbrella && { lift: UMBRELLA_LIFT }),
      ...(bounce !== undefined && !calm && { hop: Math.sin((bounce / 0.5) * Math.PI) * 5 }), says, ...step,
    };
  }

  /** The phone of the waiting room rings over whoever has it, and stays with them through the round. */
  private phoneOf(id: number, now: number): Partial<TeamPerson> {
    const { fun, pager } = this.model;
    const held = fun?.pager;
    if (held) {
      const age = (now - held.since) / 1000;
      const says = held.from !== null && (id === held.by || id === held.from) && age >= 0 && age < 2 ? { says: { text: LOBBY_FUN.pager.passed, age: Math.max(age, age > 1.8 ? 2.8 + (age - 1.8) : 0) } } : {};
      return { ...says, ...(held.by === id ? { pager: { time: now / 1000, late: isLate(held, now) } } : {}) };
    }
    // Upstairs it has given up ringing
    return pager === id ? { pager: { time: 1.1, late: false } } : {};
  }

  /** Nobody hides behind anybody: whoever stands is moved apart a little, in the morning only right after arriving. */
  private asides(spots: ReadonlyMap<number, Point>, using: ReadonlyMap<number, Pastime>, at: Place, dt: number): ReadonlyMap<number, Point> {
    const { arrivals, model } = this;
    if (model.stage?.t === 'lobby' || model.stage?.t === 'night') {
      const seats = new Map(spots);
      const stay = new Set([model.id]);
      for (const [id, { seat, umbrella }] of using) {
        // Two under one umbrella stand as close as they like
        if (seat || umbrella) stay.add(id);
        if (seat) seats.set(id, seat);
      }
      return this.spread.follow(seats, stay, at === LOBBY ? 5.5 : 7, dt, this.options.calm);
    }
    for (const id of arrivals.keys()) if (!spots.has(id)) arrivals.delete(id);
    const shares = new Map<number, number>();
    for (const [id, spot] of spots) {
      const arrival = arrivals.get(id) ?? { at: this.time, spot };
      // Whoever walks is on their way out of the crowd already.
      if (distance(spot, arrival.spot) > 0.5) arrivals.set(id, { at: -Infinity, spot });
      else arrivals.set(id, arrival);
      const share = apart(this.time - arrivals.get(id)!.at);
      if (share > 0) shares.set(id, share);
    }
    if (shares.size === 0 || model.stage?.t === 'draw') return new Map();
    const fixed = new Set([model.id]);
    const seen = new Map(spots);
    for (const [id, { seat }] of using) {
      if (!seat) continue;
      fixed.add(id);
      seen.set(id, seat);
    }
    const moved = fanOut(seen, fixed, at === LOBBY ? 6.5 : 7);
    return new Map([...shares].map(([id, share]) => [id, { x: moved.get(id)!.x * share, y: moved.get(id)!.y * share }]));
  }

  private personOf(figure: Figure, info: PersonInfo, own: boolean, at: Point, pose: NonNullable<ReturnType<Poses['get']>>, age: number, place: Place): TeamPerson {
    const { emote } = figure;
    const { home } = info;
    const waved = own && !this.options.calm ? this.effects.since('ignore') : null;
    return {
      // Same name, same hat, week after week.
      id: info.name, key: figure.id, name: info.name, ...(info.bot ? { bot: true as const } : {}), ...dressOf(info), at, own,
      facing: pose.facing, stride: pose.stride, gait: pose.gait,
      energy: Math.max(0.05, figure.energy / 100), hop: this.options.calm ? 0 : Math.sin(pose.hop * Math.PI) * 4.5,
      working: this.model.holds(figure), away: !info.here || figure.is('away'), mug: figure.is('brewing'),
      ...(waved === null ? {} : { wave: waved / FEEL_SECONDS.ignore, waveArm: this.waveArm }),
      ...(home === null ? {} : { home: floorColor(home), guest: place >= 0 && place !== home }),
      ...(emote && emote.k !== 'meow' && age < 3 ? { emote: { kind: EMOTE_ART[emote.k], age } } : {}),
    };
  }

  private owlOf(figure: Figure, info: PersonInfo, own: boolean, at: Point, pose: NonNullable<ReturnType<Poses['get']>>, age: number): SpectatorOwl {
    const { calm } = this.options;
    const flying = pose.gait > 0.35 && !calm;
    return {
      id: info.name, key: figure.id, name: info.name, plumage: plumageOf(figure.id), at, own, lift: pose.gait * 5,
      pose: { ...glance(figure.id * 7 + 3, this.time, calm), ...(flying ? { turn: pose.heading * 0.6, awake: 1, wings: 0.55 + 0.45 * Math.sin(this.time * 17) } : {}) },
      ...(figure.emote?.k === 'meow' && age < 3 ? { hoot: age } : {}),
    };
  }

  /** Standing people look at what they are busy with. */
  private lookOf(figure: Figure, own: boolean, at: Place): Point {
    if (at < 0) return at === BASEMENT && this.model.holds(figure) ? { x: 0, y: -1 } : { x: 0, y: 1 };
    const spot = own ? this.walker.position : figure.last;
    const station = OFFICE.room.stations.find((s) => this.model.alarmAt(s.id) && distance(s.front, spot) <= CONFIG.walk.reach);
    if (!station) return { x: 0, y: 1 };
    return station.wall === 'top' ? { x: 0, y: -1 } : { x: station.wall === 'left' ? -1 : 1, y: 0.1 };
  }

  /** The first three and the freshest title, as the wall of this season has them. */
  private boardFor(wall: Season | null, night: House['top']): { readonly top: House['top']; readonly sheet: ReturnType<typeof boardOf>['sheet'] } {
    // The list of the season before may still be there
    if (!wall || wall.n !== this.model.house?.season) return { top: night, sheet: null };
    const { seen } = this.options;
    const latest = freshest(wall);
    const board = boardOf(wall, night, seen?.since(wall.n) ?? 0);
    if (latest) {
      if (board.sheet?.isNew && this.glintFor?.game !== latest.game) this.glintFor = { game: latest.game, at: this.time };
      seen?.keep(wall.n, latest.game);
    }
    return board;
  }

  /** What the lobby shows of the past; put together anew only when the room has sent something new. */
  private get past(): LobbyPast {
    const { house, season: wall } = this.model;
    if ((house === this.shownHouse && wall === this.shownSeason) || !house) return this.shownPast;
    this.shownHouse = house;
    this.shownSeason = wall;
    const { season, top, plaques, photos, full, weeks } = house;
    this.pastCount += 1;
    if (house.ripe && this.sealOf !== season) {
      this.sealOf = season;
      // A moment after the room is there, so that it is seen
      if (this.options.seen?.seal(season) ?? true) this.sealAt = this.time + 0.8;
    }
    return (this.shownPast = {
      key: String(this.pastCount),
      board: { title: BUILDING.room.board, season: BUILDING.season.title.replace('{n}', String(season)), ...(house.ripe ? { seal: true } : {}), ...this.boardFor(wall, top) },
      photos: photos.map((p) => rooftopOf(p, dateOf(p.day), true)), plaques: plaques.map((p) => p.n),
      cups: TEAM.building.cups.filter((n) => full >= n).length, plant: Math.min(TEAM.building.plantSizes, weeks),
    });
  }

  // --- Ground floor ----------------------------------------------------------------

  private drawLobby(ctx: Ctx, dt: number, now: number): void {
    const { model } = this;
    const { stage } = model;
    const drawing = stage?.t === 'draw' ? stage : null;
    const floors = this.lobbyFloors;
    const doors = lobbyDoors(floors);
    const inside: Dress[][] = doors.map(() => []);
    const left = drawing ? (drawing.ends - now) / 1000 : 0;

    let hidden: (f: Figure) => boolean = () => false;
    this.goneIn.clear();
    if (drawing) hidden = this.walkToDoors(now, left, doors, inside, drawing.ends);
    const goal = this.isGoingUp ? 1 : !drawing || left < SHUTS_S ? 0 : 1;
    this.lobbyOpen = this.options.calm ? goal : mix(this.lobbyOpen, goal, 1 - Math.exp(-dt * 7));
    const { people, owls } = this.cast(dt, now, LOBBY, { hidden });
    const life = this.life!;
    this.motion.follow(dt, life, this.seen.filter(([id]) => model.people.get(id)?.watch === false && id !== model.fun?.robot?.by).map(([id, at]) => ({ id, at })), this.options.calm);
    const umbrellas = [...life.doing].flatMap(([id, { umbrella }]) => {
      const at = umbrella && this.seen.find(([who]) => who === id)?.[1];
      if (!at || !umbrella) return [];
      const figure = model.figures.get(id)!;
      const side = umbrella === 'alone' ? 0 : 1.9 * Math.sign(life.doing.get(id)!.look!.x);
      return [{ at: { x: at.x + side, y: at.y }, wide: umbrella === 'shared', age: (now - DELAY_MS - figure.steppedAt) / 1000 }];
    });
    const chorus = this.chorus && now >= this.chorus.at ? { kind: this.chorus.kind, age: (now - this.chorus.at) / 1000 } : null;
    // Enough of us are here: the doors stay shut, but there is light behind them
    const ready = Number(stage?.t === 'lobby' && (model.canStart || (this.hasStudio && model.canFollow)));
    this.ready = this.options.calm ? ready : mix(this.ready, ready, 1 - Math.exp(-dt * 2.4));
    const elevators: LobbyElevator[] = doors.map((_, i) => ({
      name: `${i + 1}. kat`, color: floorColor(i), open: this.lobbyOpen, inside: inside[i]!, state: !drawing ? 'waiting' : left < 0.5 ? 'closed' : left < SHUTS_S ? 'closing' : 'open',
    }));
    const isDown = stage?.t === 'lobby' || drawing !== null;
    const short = stage?.t === 'lobby' && !model.ringing && this.isShort;
    this.calling = this.options.calm ? Number(short) : mix(this.calling, Number(short), 1 - Math.exp(-dt * 3));
    const { calling, ready: bright } = this;
    const rider = model.fun?.robot?.by ?? null;
    const robot = this.robot.follow(this.seen.find(([id]) => id === rider)?.[1] ?? robotAt(model.fun?.robot ?? null, now), rider, dt, this.options.calm);
    const { at: _, ...rides } = robot;
    const seated = people.map((p) => (p.key === rider ? { ...p, rides } : p));
    drawLobby(ctx, { name: model.building ?? '', elevators, people: seated, owls, ...(seated.some((p) => p.rides) ? {} : { robot }), life, motion: this.motion, umbrellas, phone: model.fun?.pager == null, chorus, now, past: this.past, ...(model.house?.stranger ? { stranger: true } : {}), ...(this.glintFor ? { glint: this.time - this.glintFor.at } : {}), ...(this.sealAt !== null ? { sealGlint: this.time - this.sealAt } : {}), tags: this.tags, calm: this.options.calm, wall: this.wallOf(dt, now), ...(isDown ? { lift: this.liftLook(now), poster: { game: model.lift.game, twist: model.house?.twist ?? 'plain', age: this.sinceAnswer('poster') } } : {}), intercom: { calling, bell: this.line.bell, isHeld: this.line.isHeld, rung: this.time - this.pickedUpAt, unit: this.unit } }, this.time);
    if (calling <= 0.01 && bright <= 0.01) return;
    // Everything else steps back a little: the one thing to do first is the support line, or it is the lift
    const { width, height } = ctx.canvas;
    const dim = 255 - 46 * calling - 26 * bright;
    this.lights.begin(width, height, this.scale, 0, 0, [dim, dim - 4, Math.min(255, dim + 14)], (width / this.pixels) * COARSE[this.thrift]!);
    const beat = this.options.calm ? 0.8 : 0.72 + 0.28 * Math.sin(this.time * 2.1);
    const own = this.whereIs(model.id);
    if (own) this.lights.pool(own.x, own.y - 7, 19, 19, [150, 146, 136], 0.75 * calling + 0.45 * bright);
    this.lights.pool(INTERCOM.x, INTERCOM.y, 20, 18, [190, 170, 130], 0.95 * calling * beat);
    this.lights.pool(54.9, 17, 26, 19, [200, 186, 150], Math.max(bright, 0.5 * calling));
    this.lights.fall(ctx);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    softGlow(ctx, INTERCOM.x, INTERCOM.y, 13, [255, 214, 130], 0.62 * calling * beat);
    ctx.restore();
  }

  private sinceAnswer(why: 'short' | 'holder' | 'poster' | 'roof'): number {
    return this.answered?.why === why ? this.time - this.answered.at : Infinity;
  }
  /** Since when the button has been ours without our having chosen anything. */
  private handedAt: number | null = null;
  /** Beside one another, so that nobody disappears behind whoever pressed before them. */
  private get placeAtLift(): Point {
    const { x, y } = LOBBY_OBJECTS.lift.front();
    return { x: x + (((this.model.id * 2) % 5) - 2) * 3, y: y + (this.model.id % 2) * 3 };
  }
  /** What hangs over the doors: read off the room, but for the answer to our own press. */
  private liftLook(now: number): LiftLook {
    const { model } = this;
    const { lift } = model;
    const holder = model.people.get(model.host);
    const isOurs = !model.isHost && lift.leaves === undefined && lift.open === true && model.mayCall(this.atLobbyLift);
    this.handedAt = isOurs ? (this.handedAt ?? this.time) : null;
    const riders = ridersFor(lift.game, [...model.people.values()].filter((p) => p.here && !p.leaving).map((p) => ({ ...p, bot: p.bot === true, dress: dressedAs(p.name, dressOf(p)) })));
    return {
      game: lift.game, nights: lift.nights, isGone: model.stage?.t === 'draw', left: lift.leaves === undefined || model.stage?.t !== 'lobby' ? null : Math.max(0, (lift.leaves - now) / 1000), ready: this.ready,
      mine: model.mayCall(this.atLobbyLift) || (model.canFollow && lift.leaves === undefined), follows: model.canFollow, rests: lift.rest === true, chooses: model.isHost, heads: riders.map((p) => p.dress), least: model.heads.least, short: this.sinceAnswer('short'),
      handed: this.handedAt !== null && holder ? { name: holder.name, age: this.time - this.handedAt } : null,
      holder: holder ? { name: holder.name, dress: dressedAs(holder.name, dressOf(holder)), age: this.sinceAnswer('holder') } : null, studio: this.hasStudio ? (lift.studio ?? NOBODY_UP) : null,
      roof: { games: lift.roof?.games ?? 0, due: lift.roof?.due === true, asked: this.sinceAnswer('roof'), flag: model.house?.flag ? dressOfSign(model.house.flag) : null },
    };
  }

  /** The doors are open: everybody walks to their own, and all are in when they close. */
  private walkToDoors(now: number, left: number, doors: readonly Point[], inside: Dress[][], key: number): (f: Figure) => boolean {
    const { model, poses } = this;
    if (this.drawKey !== key) {
      this.drawKey = key;
      this.routesOfDraw.clear();
      this.startsOfDraw = new Map([...model.figures.values()].map((f) => [f.id, f.id === model.id ? this.walker.shown : (poses.get(f.id)?.at ?? f.last)]));
    }
    const seconds = TEAM.drawMs / 1000 - left;
    const gone = new Set<number>();
    const ground = groundOf(LOBBY, 0);
    let index = 0;
    for (const figure of model.figures.values()) {
      const info = model.people.get(figure.id);
      const door = info && info.home !== null && !info.watch ? doors[info.home] : undefined;
      if (!info || !door) continue;
      const start = this.startsOfDraw.get(figure.id) ?? figure.last;
      const goal = { x: door.x, y: door.y + 4.5 };
      let route = this.routesOfDraw.get(figure.id);
      if (!route) {
        route = [start, ...routeTo(start, { x: goal.x, y: Math.max(goal.y, ground.box.y) }, ground), goal];
        this.routesOfDraw.set(figure.id, route);
      }
      const length = route.slice(1).reduce((sum, p, i) => sum + distance(route[i]!, p), 0);
      const delay = 0.2 + (index++ % 7) * 0.09;
      const speed = Math.max(24, length / (TEAM.drawMs / 1000 - SHUTS_S - 0.5 - delay));
      let walked = Math.max(0, seconds - delay) * speed;
      if (walked >= length || left < SHUTS_S + 0.05) {
        gone.add(figure.id);
        this.goneIn.add(figure.id);
        // We look for ourselves: in front
        inside[info.home!]![figure.id === model.id ? 'unshift' : 'push'](dressedAs(info.name, dressOf(info)));
        continue;
      }
      let at = start;
      for (let i = 1; i < route.length && walked > 0; i++) {
        const leg = distance(route[i - 1]!, route[i]!);
        const share = leg === 0 ? 1 : Math.min(1, walked / leg);
        at = { x: mix(route[i - 1]!.x, route[i]!.x, share), y: mix(route[i - 1]!.y, route[i]!.y, share) };
        walked -= leg;
      }
      // The server lets nobody move now; the picture does.
      figure.stand(at, now + DELAY_MS);
      if (figure.id === model.id) this.walker.position = at;
    }
    return (f) => gone.has(f.id);
  }

  // --- Basement ---------------------------------------------------------------------

  private drawBasement(ctx: Ctx, dt: number, now: number, riding: boolean): void {
    const { model } = this;
    const { blackout } = model;
    const since = this.time - this.solvedAt;
    const restored = !blackout || since < 6;
    const { people: all, owls } = this.cast(dt, now, BASEMENT);
    const ride = this.ride(now);
    const own = ride && ride.inside < 1 ? this.show.lastSeen(model.id) : null;
    if (!riding) this.show.remember(all);
    const people = own ? [...all, { ...own, own: false, at: { x: mix(own.at.x, 50, ride!.inside), y: mix(own.at.y, 93, ride!.inside) }, gait: 1, stride: ride!.inside * 6 }] : all;
    const names = Array.from({ length: Math.max(1, model.floors) }, (_, i) => i);
    drawBasement(ctx, {
      phase: restored ? 'restored' : blackout.lit > 0 ? 'holding' : 'dark',
      switches: names.map((i) => ({ name: `${i + 1}. kat`, color: floorColor(i), held: restored ? riding : (blackout.held[i] ?? false) })),
      hold: blackout && blackout.lit > 0 ? clamp01(1 - (blackout.lit - now) / TEAM.blackout.holdMs) : 0,
      since: Math.min(since, 60), ...(blackout ? { secondsLeft: Math.max(0, (blackout.ends - now) / 1000) } : {}),
      people, owls, tags: this.tags, calm: this.options.calm,
    }, this.time);
    if (this.walker.target && !riding) drawTarget(ctx, this.ground.toView(this.walker.target), { time: this.time, calm: this.options.calm });
  }

  // --- Offices ----------------------------------------------------------------------

  private newCat(guide: boolean): Cat {
    const { perches, coat } = OFFICE_ART.cat;
    return new Cat(perches, coat, guide ? 'guide' : 'wander', matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  private queueNow(at: Place): number[] {
    const { model } = this;
    const there = [...model.figures.values()].filter((f) => f.is('brewing') || f.is('waiting'));
    const ids = new Set(there.map((f) => f.id));
    this.queue = [...this.queue.filter((id) => ids.has(id)), ...there.map((f) => f.id).filter((id) => !this.queue.includes(id))];
    const brewer = there.find((f) => f.is('brewing'))?.id ?? 0;
    if (brewer) this.queue = [brewer, ...this.queue.filter((id) => id !== brewer)];
    if (brewer !== this.brewer) {
      this.brewer = brewer;
      this.brewingSince = this.time;
    }
    return at >= 0 ? this.queue : [];
  }

  private drawOffice(ctx: Ctx, at: Place, dt: number, now: number, motion: Motion, riding: boolean): void {
    const { model, walker } = this;
    const { stage, here, blackout } = model;
    const { calm } = this.options;
    const night = stage?.t === 'night' ? stage : null;
    const { dawn, show } = this;
    const morning = dawn.morning !== null;
    show.follow(this.time, now, { ...this.ownStill(now), walking: walker.moving || walker.target !== null, meant: this.meantId });
    const brief = model.brief[at];
    const fallen = !morning && (brief ? !brief.alive : !riding && here.rules === null);
    const dark = blackout !== null && !fallen;
    const surprise = night?.surprise ?? null;
    const progress = morning ? 1 : night ? clamp01((now - night.starts) / (night.ends - night.starts)) : 0;
    const { rules } = here;
    const queue = this.queueNow(at);
    const all = this.cast(dt, now, at, { queue });
    const cast = { ...all, people: dawn.standingOut(dawn.spreading(dawn.makingRoom(all.people, now), now, dt, this.pending(now)), now, this.pending(now)) };
    // A finger goes by the picture
    this.shown = morning ? cast.people.flatMap((p) => (p.key === undefined ? [] : [[p.key, p.at] as const])) : null;
    const known = new Map(cast.people.flatMap((p) => (p.key === undefined ? [] : [[p.key, p] as const])));
    // Whoever it was is not drawn like everybody else any more
    const bare = cast.people.map((p) => ({ p, ears: dawn.unmasked(p, now, this.time) }));
    const ride = this.ride(now);
    if (!morning && !riding) {
      this.lift.follow(all.people, this.time, { arrived: this.arrived, thrown: (key) => show.isThrown(key) });
      this.arrived = false;
    }
    const people = bare.flatMap(({ p, ears }) => { const there = ears ? null : this.lift.stepping(p, this.time, calm); return there ? [there] : []; });
    const leaving = ride && !calm ? show.lastSeen(model.id) : null;
    const walkers = [...this.lift.ghosts(this.time, calm), ...(leaving && ride!.inside < 1 && !show.isThrown(model.id) ? [{ ...walkIn(leaving, ride!.inside, this.time), alive: true }] : [])];
    const { owls } = cast;
    const dawnProps = [...bare.flatMap(({ ears }) => ears ?? []), ...dawn.props(now, this.time, this.unit)];
    const own = walker.shown;
    const view: OfficeStage = {
      progress, time: calm ? 0 : this.time, calm, conditions: surprise ? [surprise] : [],
      restWorks: morning || riding || (show.look.goods?.dry ?? 0) <= now && rules !== null && model.hour >= rules.restBrokenUntil, resting: queue.length > 0,
      minutes: progress * 360, level: brief ? clamp01((brief.meter - CONFIG.meter.floor) / (CONFIG.meter.max - CONFIG.meter.floor)) : 1,
      alarms: new Set([...model.alarms.values()].map((a) => a.station)), at: own, boat: 'absent',
      ...(calm ? {} : { moment: this.effects }),
    };

    this.drawBackground(ctx, view);
    OFFICE_ART.drawBackdrop(ctx, view);
    const { stations } = OFFICE.room;
    const urgencyOf = (s: Station): number | null => {
      const alarm = model.alarmAt(s.id);
      return alarm && !fallen ? clamp01(1 - (alarm.ends - now) / alarm.lasts) : null;
    };
    // Its white face would be the brightest place of every night
    disc(ctx, 50, 5.8, 4.05, 4.05, 'rgba(22, 28, 56, 0.4)');
    const power = fallen ? 0.1 : this.fuse.power(at + 1, now, calm);
    for (const s of stations) {
      const urgency = urgencyOf(s);
      OFFICE_ART.drawStation(ctx, s, urgency, view);
      const off = Math.max(urgency === null && surprise !== 'mix-scale' ? RESTING : 0, 1 - power);
      if (off > 0.02) this.turnDown(ctx, s, off);
    }
    const { mischief } = this;
    if (mischief && (now > mischief.until || model.traces.some((t) => t.k === mischief.k && t.station === mischief.station))) this.mischief = null;
    const traces = this.mischief ? [...model.traces, this.mischief] : model.traces;
    const left = (k: 'cup' | 'light') => traces.find((t) => t.k === k);
    const dimmed = !fallen && now < Math.max(model.dimUntil, this.mischief?.k === 'light' ? this.mischief.until : 0);
    show.drawHolders(ctx);
    if (!show.look.goods?.gone.includes('lamp')) drawLamp(ctx, { tampered: left('light') !== undefined, out: dimmed || dark || fallen, time: this.time, calm });
    for (const t of traces) if (t.station !== null) drawTuft(ctx, stationOf(OFFICE, t.station));
    const selected = model.isCat || riding ? null : this.selected();
    if (selected) outlineStation(ctx, selected);
    if (!fallen) OFFICE_ART.drawRest(ctx, view);

    const atDoor = people.some((p) => distance(p.at, { x: 50, y: 32 }) < 6);
    this.doorOpen = calm ? Number(atDoor) : mix(this.doorOpen, atDoor || show.leaving ? 1 : 0, 1 - Math.exp(-dt * 6));
    const doors = ride ? (show.leaving ? this.doorOpen : 1 - ride.shut) : Math.max(this.doorOpen, this.lift.open(this.time));
    // Nobody has to call it now: it stands open, and it is the only lamp there is
    const inviting = fallen || riding ? 0 : this.fuse.doors(now, calm);
    const door: OfficeElevatorState = {
      floor: { label: String(at + 1), color: floorColor(at) }, open: Math.max(doors, inviting), calm, poster: surprise === 'mix-rollback',
      ...(ride ? this.counting(ride) : this.overDoors(at)),
    };
    drawOfficeElevator(ctx, door, this.time);
    this.effects.drawSmoke(ctx, motion);

    const chain = stations.filter((s) => model.chainAt.includes(s.id));
    if (!dark) drawChainLinks(ctx, chain.filter((s) => model.openChain().some((a) => a.station === s.id)), motion);
    for (const s of chain) this.drawChainMark(ctx, s, motion);
    const brewing = rules && queue.length ? clamp01((this.time - this.brewingSince) / Math.max(0.1, rules.restSeconds)) : 0;
    const line = { length: queue.length, brewing, calm };
    drawQueueFloor(ctx, line);
    if (walker.target && !model.isCat && !riding) drawTarget(ctx, walker.target, motion);

    dawn.drawRings(ctx, known, now, this.time, this.pending(now));
    drawWhereTo(ctx, show.look, this.time, calm);
    if (!riding) show.drawGrip(ctx, now);
    if (!riding && !morning) show.drawUnder(ctx);
    if (!riding && !morning) show.drawPlaceFor(ctx, own);
    const pulls = show.spare && distance(own, TOOL_SPOTS.fuse) <= TEAM.things.reach && show.look.pulled > 0 ? show.look.pulled : null;
    const pours = this.brewer === model.id && brewing > 0 ? brewing : null;
    const hold = this.hold ?? pulls ?? show.looting(this.ownStill(now)) ?? show.pickingShare ?? pours;
    if (hold !== null && !riding) drawHold(ctx, own, hold);
    if (!riding && !morning) show.wait(hold, { at: walker.position, still: 0, walking: walker.moving }, this.time);
    const drain = riding ? null : show.waiting.drain(this.time);
    if (drain) drawHold(ctx, drain.spot, drain.share, true);

    const spilt = left('cup');
    const mug = spilt ? [mugProp(this.time - this.spiltAt, now < spilt.until, this.time, calm)] : [];
    const resident = this.residentCat(dt, view.alarms);
    // In the morning it is about somebody else: we do not stand in front of them when we are behind them
    const self = morning ? people.find((p) => p.own) : undefined;
    if (self) drawOwnRing(ctx, self.at, this.time, SMALLER, calm);
    drawBodies(ctx, self ? people.map((p) => (p === self ? { ...p, own: false } : p)) : people, [...mug, ...queueProps(line, this.time), ...owlProps(owls, SMALLER), ...thingProps(this.show.look, this.time), ...this.show.ghosts(this.time), ...walkers, ...dawnProps, resident], this.time, SMALLER, calm);
    drawQueueNumbers(ctx, line);

    this.dim = calm ? Number(dimmed) : mix(this.dim, Number(dimmed), 1 - Math.exp(-dt * 9));

    // Whoever of us stands there can read it out to the others.
    const lit = (s: Station): boolean => !dark || people.some((p) => distance(p.at, s.front) <= SIGHT) || owls.some((c) => c.own && distance(c.at, s.front) <= SIGHT);
    this.unread = new Set(stations.filter((s) => !lit(s)).map((s) => s.id));
    const { spot } = this;
    spot.follow(focusOf({ now, dark, fallen: fallen || morning, missing: riding ? null : show.look.missing, alarms: riding ? [] : [...model.alarms.values()], mine: riding ? null : this.meant(), brief: morning ? [] : model.brief, at }), dt, calm);
    const bubble = (s: Station): void => {
      const alarm = fallen ? null : model.alarmAt(s.id);
      // From outside one sees that it rings, and not for how long
      if (!alarm || alarm.id < 0) return;
      if (!lit(s)) return drawBeacon(ctx, s, motion);
      const tip = bubbleAt(s);
      ctx.save();
      ctx.translate(tip.x, tip.y + TIP);
      ctx.scale(SMALLER, SMALLER);
      ctx.translate(-tip.x, -tip.y - TIP);
      drawBubble(ctx, s, { remaining: Math.max(0, (alarm.ends - now) / 1000), duration: alarm.lasts / 1000 }, { active: s === selected, special: model.inChain(alarm), tell: alarm.say === null ? null : tellOf(alarm.sounds, OFFICE_ART.culprit) }, motion);
      ctx.restore();
    };
    /** Only the clock the light is on hangs in front of it; the others are in the room like everything else. */
    const isFront = (s: Station): boolean => (dark ? lit(s) : spot.station(s.id) > 0.5);
    for (const s of stations) if (!isFront(s)) bubble(s);
    // Before the light, like everything else in the room: white paper would outshine a call for help
    drawTags(ctx, people, owls, {
      scale: SMALLER, calm, view: this.tags, blocked: [FLOOR_PLATE, ...stations.flatMap((s) => (model.alarmAt(s.id) && !fallen && lit(s) ? [clockBox(s)] : []))], usingAt: this.answering,
    });
    this.light(ctx, { at, now, progress, power, fallen, inviting, own: riding ? null : own, people: known });
    if (morning) {
      dawn.drawSun(ctx, now);
      dawn.drawStages(ctx, now, this.time, this.unit);
    }
    if (dark || fallen) this.cat.drawEyes(ctx, this.time);
    if (!fallen) {
      drawLiftLamp(ctx, this.fuse.turn(now, calm), this.fuse.lamp(now));
      drawWaySign(ctx, this.fuse.lamp(now));
    }

    if (!fallen && !morning) show.drawOver(ctx, now, this.speaking ? this.inReach() : null);
    const me = morning || riding || model.isCat || this.options.hideOwn ? undefined : known.get(model.id);
    // Towards the middle, where no station is, and not where what we hold could lie
    const beside = me && (me.at.x < 50 ? 1 : -1) * (show.placeSide(me.at) === (me.at.x < 50 ? 1 : -1) ? -1 : 1);
    if (me && beside && model.figure) drawEnergy(ctx, { x: me.at.x + 6.4 * beside, y: me.at.y + 1.4 }, model.figure.energy / 100, this.unit, this.time, calm);
    this.effects.drawFeel(ctx, motion);
    for (const s of stations) if (isFront(s)) bubble(s);
    this.effects.draw(ctx, 0, motion, SMALLER);
  }

  /** Which way we go; and, for whoever wants no camera, the floors we pass. */
  private counting({ from, to, age }: RideView): Pick<OfficeElevatorState, 'motion'> & Partial<Pick<OfficeElevatorState, 'floor'>> {
    const motion = to > from ? 'up' as const : 'down' as const;
    if (!this.options.calm || from < 0 || to < 0) return { motion };
    const passed = Math.round(mix(from, to, clamp01((age - 0.4) / (CALM_AT - 0.5))));
    return { motion, floor: { label: String(passed + 1), color: floorColor(passed) } };
  }
  /** The number over the doors while somebody else is in the lift: only a floor of which it is sure. */
  private overDoors(at: number): Partial<Pick<OfficeElevatorState, 'motion' | 'floor'>> {
    const trip = this.lift.travelling(this.time);
    if (!trip) return {};
    const home = this.model.people.get(trip.person.key ?? -1)?.home ?? null;
    const floors = this.model.brief.length;
    // The next floor on the way: theirs, if this is not it, or the only side there is
    const other = home !== null && home !== at ? at + Math.sign(home - at) : at === 0 && !this.model.blackout ? 1 : at === floors - 1 ? at - 1 : null;
    if (other === null || other < 0 || other >= floors) return {};
    return { floor: { label: String(other + 1), color: floorColor(other) }, motion: (other > at) === trip.leaves ? 'up' : 'down' };
  }

  /** Takes a screen, or the lights of a rack, down by `share`. */
  private turnDown(ctx: Ctx, station: Station, share: number): void {
    ctx.save();
    fade(ctx, share);
    for (const l of OFFICE_ART.feel.lights(station)) box(ctx, l.x, l.y, l.w, l.h, 0.35, '#161e33');
    ctx.restore();
  }

  /** What falls on the room: evenly at first, then around the one place that matters (spotlight.ts). */
  private light(ctx: Ctx, { at, now, progress, power, fallen, inviting, own, people }: { readonly at: number; readonly now: number; readonly progress: number; readonly power: number; readonly fallen: boolean; readonly inviting: number; readonly own: Point | null; readonly people: ReadonlyMap<number, TeamPerson> }): void {
    const { lights, spot, dawn } = this;
    const { width, height } = ctx.canvas;
    const call = Math.max(...this.model.brief.map((_, i) => (i === at ? 0 : spot.call(i))), 0);
    const day = clamp01((progress - 0.8) / 0.2);
    const morning = dawn.morning !== null;
    const awake = 1 - 0.6 * sleepiness(this.model.asleepAt, now);
    const dim = fallen || morning ? 0 : this.dim;
    const wanted = awake * (1 - 0.42 * dim) * (morning ? dawn.ambient(now) : 200 - 54 * call - 20 * spot.stations - 40 * spot.fetching + 34 * day);
    // However many reasons there are to turn it down: this is the room we play in
    const level = Math.max(READABLE * (1 - (morning ? dawn.hush(now) : 0)), wanted);
    const tint = (dark: number, light: number): number => mix(dark, light, power);
    lights.begin(width, height, this.scale, 0, 0, [tint(92, level), tint(102, level - 1), tint(146, level + 14 - 10 * day)], (width / this.pixels) * COARSE[this.thrift]!);
    // The steel of the lift would outshine what rings
    if (power > 0.5 && inviting === 0) lights.set(42.6, 8.4, 14.8, 20, [level * 0.66, level * 0.65, level * 0.76]);
    // With the lamp low there is still some light around everybody
    if (dim > 0) for (const { at: { x, y } } of people.values()) lights.pool(x, y - 6, 15, 15, [90, 88, 84], 0.7 * dim * power);
    if (morning) dawn.light(lights, people, now);
    else if (own && power > 0.05) lights.pool(own.x, own.y - 5, 24, 20, [90, 86, 74], 0.75 * power * (1 - call));
    for (const s of OFFICE.room.stations) {
      const share = spot.station(s.id);
      const b = s.box;
      if (share > 0) lights.pool(b.x + b.w / 2, b.y + b.h * 0.4, 25, 24, [255, 250, 236], 0.8 * share * power);
    }
    if (this.show.spare && !fallen) {
      const cupboard = placeOf('fuse');
      lights.pool(cupboard.x, cupboard.y - 3, 8, 8, [255, 214, 140], 0.95 * (1 - power));
    }
    const fetched = spot.focus.k === 'fetch' ? crateOf(spot.focus.thing) : null;
    if (fetched) lights.pool(fetched.x, fetched.y - 4, 17, 15, [255, 246, 222], 0.95 * spot.fetching * power);
    if (power < 1) {
      // What is left is the blue of the windows
      for (const [x, lean] of [[4, 16], [77, -16]] as const) lights.shaft([[x, 2], [x + 19, 2], [x + 19 + lean, 78], [x + lean, 78]], { x, y: 2 }, { x, y: 78 }, [70, 92, 170], 0.55 * (1 - power));
    }
    const half = 5.2 * inviting;
    if (inviting > 0) {
      lights.set(50 - half, 14.6, half * 2, 13.6, [255, 255, 255]);
      lights.shaft([[50 - half, 28], [50 + half, 28], [50 + half * 4.2, 74], [50 - half * 4.2, 74]], { x: 50, y: 27 }, { x: 50, y: 74 }, [255, 214, 150], 0.95 * inviting);
      lights.pool(50, 30, 34, 20, [255, 200, 130], 0.55 * inviting);
    }
    lights.fall(ctx);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    if (inviting > 0) {
      softGlow(ctx, 50, 24, 20, [255, 206, 130], 0.5 * inviting);
      // The light would have no colour on a dark carpet
      const carpet = ctx.createLinearGradient(0, 28, 0, 68);
      carpet.addColorStop(0, `rgba(255, 196, 112, ${0.5 * inviting})`);
      carpet.addColorStop(0.4, `rgba(255, 180, 100, ${0.17 * inviting})`);
      carpet.addColorStop(1, 'rgba(255, 170, 90, 0)');
      ctx.fillStyle = carpet;
      ctx.beginPath();
      for (const [x, y] of [[50 - half, 28.6], [50 + half, 28.6], [50 + half * 3.9, 68], [50 - half * 3.9, 68]] as const) ctx.lineTo(x, y);
      ctx.fill();
    }
    // The red of a neighbour's call comes in from their side
    this.model.brief.forEach((f, i) => {
      const loud = i === at || fallen ? 0 : spot.call(i) * (f.help > now ? 1 : 0.4);
      if (loud > 0) softGlow(ctx, 60, i > at ? 0 : 100, 44, [255, 74, 64], 0.26 * loud);
    });
    ctx.restore();
  }

  private drawBackground(ctx: Ctx, view: OfficeStage): void {
    const { postcard } = this.options;
    const key = `${this.pixels} ${Math.round(this.unit * 10)} ${view.conditions.join()} ${postcard} ${this.dawn.coversSigns}`;
    if (key !== this.backgroundKey) {
      this.backgroundKey = key;
      this.background.width = this.background.height = this.pixels;
      const own = this.background.getContext('2d');
      if (!own) return;
      own.scale(this.scale, this.scale);
      OFFICE_ART.drawStatic(own, view.conditions, { postcard, plain: true });
      const size = Math.min(1.1, Math.max(0.78, SIGN_PX / (2.6 * this.unit)));
      for (const s of OFFICE.room.stations) if (s.wall !== 'top' || !this.dawn.coversSigns) drawSign(own, s, size);
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.background, 0, 0);
    ctx.restore();
  }

  /** The station that is open. */
  private open: string | null = null;
  /**
   * The station the viewer would answer for; none while the elevator is asking. Whoever only walks past one has not
   * come for it: it opens when they stop there, or have been sent there, and stays open until they are gone.
   */
  selected(): Station | null {
    const { walker } = this;
    if (this.chooser === 'asked' && this.choices().length > 0) return null;
    const near = this.inReach();
    if (near === null || !walker.moving) {
      this.open = near?.id ?? null;
      return near;
    }
    const reach = this.model.here.rules!.reach;
    const { target } = walker;
    const isMeant = (s: Station): boolean => target === null || distance(target, s.front) <= (s.id === this.open ? reach : SENT);
    const found = OFFICE.room.stations.filter((s) => this.model.alarmAt(s.id) && distance(walker.position, s.front) <= reach && isMeant(s) && (s.id === this.open || target !== null))
      .sort((a, b) => distance(target ?? walker.position, a.front) - distance(target ?? walker.position, b.front))[0] ?? null;
    this.open = found?.id ?? null;
    return found;
  }

  /** The station with an open alarm in reach of the viewer, the closest one. */
  inReach(): Station | null {
    const { model, walker } = this;
    const reach = model.here.rules?.reach;
    if (!reach || model.here.at < 0) return null;
    if (this.speaking) return this.calledStation();
    let best: Station | null = null;
    for (const s of OFFICE.room.stations) {
      if (!model.alarmAt(s.id) || distance(walker.position, s.front) > reach) continue;
      if (!best || distance(walker.position, s.front) < distance(walker.position, best.front)) best = s;
    }
    return best;
  }

  /** We stand at the megaphone: from here every station that needs nothing but a word can hear us. */
  get speaking(): boolean {
    const { model, walker } = this;
    if (model.isCat || model.isGuest || walker.moving || !model.goods?.tools.some((t) => t.tool === 'megaphone' && t.at === 'home')) return false;
    return distance(walker.position, TOOL_SPOTS.megaphone) <= TEAM.things.reach && (model.figure?.is('speaking') ?? false);
  }
  /** A word is enough for this one. */
  hears(station: string): boolean {
    const alarm = this.model.alarmAt(station);
    return alarm !== null && !alarm.needs && !this.model.inChain(alarm);
  }
  /** The one that was picked, or else the one with the least time left. */
  private calledStation(): Station | null {
    const all = OFFICE.room.stations.filter((s) => this.hears(s.id));
    return all.find((s) => s.id === this.called) ?? all.sort((a, b) => this.model.alarmAt(a.id)!.ends - this.model.alarmAt(b.id)!.ends)[0] ?? null;
  }

  /** Where we stand, and for how many milliseconds, as the room knows it. */
  private ownStill(now: number): { readonly at: Point; readonly still: number } {
    const { model, walker } = this;
    const { figure } = model;
    return { at: walker.position, still: walker.moving || !figure || figure.is('walking') ? 0 : Math.max(0, now - figure.steppedAt) };
  }

  /** Somebody we are walking up to, by the word of whoever steers us. */
  meantId: number | null = null;
  /** In the morning: whom, or what (0), we have come to stand with, and 0..1 of the time until it counts. */
  private pending(now: number): { readonly id: number; readonly share: number } | null {
    const { model, dawn } = this;
    const suspects = model.ballot?.suspects;
    if (!suspects || !dawn.isAsking(now)) return null;
    const { at, still } = this.ownStill(now);
    const near = suspects.filter((id) => id !== model.id && distance(this.whereIs(id) ?? { x: -99, y: 0 }, at) <= TEAM.vote.reach).sort((a, b) => distance(this.whereIs(a)!, at) - distance(this.whereIs(b)!, at));
    const id = this.meantId !== null && suspects.includes(this.meantId) ? this.meantId : distance(at, OFFICE.room.rest.front) <= TEAM.vote.machine ? 0 : near[0];
    if (id === undefined || (id === model.ballot!.mine && this.meantId === null)) return null;
    const there = id === 0 || near.includes(id);
    return { id, share: there && still > 0 ? clamp01(still / TEAM.vote.holdMs) : 0 };
  }

  /** Who holds a part of the chain, by station. */
  holderAt(station: Station): PersonInfo | null {
    const { model } = this;
    const near = [...model.figures.values()].filter((f) => model.holds(f) && distance(f.last, station.front) <= CONFIG.walk.reach + 4);
    const first = near.sort((a, b) => distance(a.last, station.front) - distance(b.last, station.front))[0];
    return first ? (model.people.get(first.id) ?? null) : null;
  }

  /** A mark on the floor in front of every station of the chain: somebody has to stand here. */
  private drawChainMark(ctx: Ctx, station: Station, { time, calm }: Motion): void {
    const { x, y } = station.front;
    const open = this.model.openChain().some((a) => a.station === station.id);
    const held = !open || this.holderAt(station) !== null;
    const beat = calm ? 0.6 : 0.5 + 0.5 * Math.sin(time * 4);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    halo(ctx, x, y, 12, held ? [69, 214, 154] : [255, 200, 97], held ? 0.4 : 0.25 + 0.3 * beat);
    ctx.restore();
    ctx.strokeStyle = held ? '#45d69a' : '#ffc861';
    ctx.lineWidth = held ? 1.1 : 0.9;
    if (!held) ctx.setLineDash([2.2, 1.5]);
    ctx.beginPath();
    ctx.ellipse(x, y, 7.2, 3.1, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!held) for (const d of [-1, 1]) {
      disc(ctx, x + d * 1.6, y - 0.4, 0.95, 1.25, 'rgba(255, 216, 138, 0.9)');
      disc(ctx, x + d * 1.6, y + 1.1, 0.7, 0.5, 'rgba(255, 216, 138, 0.9)');
    }
    else {
      box(ctx, x + 5, y + 1.2, 4.2, 4.2, 2.1, '#45d69a');
      label(ctx, '✓', x + 7.1, y + 3.4, 3.2, '#0c111c', { weight: 800 });
    }
  }

  private residentCat(dt: number, ringing: ReadonlySet<string>) {
    const guide = this.model.here.rules?.guide === true;
    if (guide !== this.guided) {
      this.guided = guide;
      this.cat = this.newCat(guide);
    }
    const alarms = [...this.model.alarms.values()];
    const first = guide && alarms.length ? alarms.reduce((a, b) => (b.ends < a.ends ? b : a)) : null;
    this.cat.update(dt, ringing, first ? OFFICE_ART.cat.perchAt(stationOf(OFFICE, first.station)) : null);
    return { y: this.cat.position.y, alive: true, draw: (ctx: Ctx) => this.cat.draw(ctx, this.time) };
  }
}

/** Of 255: below this neither the signs of our stations nor the faces can be told apart. */
const READABLE = 138;
/** The lamp and its socket, for a finger. */
const LAMP_BOX = { x: 76, y: 12, w: 10, h: 17 } as const;
/** For so long somebody is the one who has just handed us the phone. */
const HANDED_MS = 3_000;
const NOTHING: ReadonlyMap<number, Pastime> = new Map();
/** What a clock and its badge take up on a floor: no name goes there. */
function clockBox(station: Station) {
  const { x, y } = bubbleAt(station);
  return { x: x < 50 ? x - 5 : x - 11.4, y: y - 4, w: 16.4, h: 9 };
}
/** The server knows of no furniture; nobody is shown inside any. */
const besideFurniture = (at: Point, { obstacles, box: room }: Ground): Point => outside(at, obstacles, room);

function basementLift(): Point {
  return groundOf(BASEMENT, 1).toRoom({ x: 50, y: 89.6 });
}

/** A step for everybody, on the same beat; no two next to each other quite alike. */
function danceOf(id: number, beat: number): Partial<TeamPerson> {
  const style = id % 3;
  const bar = Math.floor(beat / 4) % 2;
  const sway = Math.sin((beat / 2) * Math.PI + style * 0.6);
  const up = Math.abs(Math.sin(beat * Math.PI));
  const cheer = style === 0 ? 'both' : (Math.floor(beat) + style + bar) % 2 ? 'left' : 'right';
  return { cheer, hop: up * (style === 1 ? 3.4 : 2.4), facing: { x: sway * 0.75, y: 1 }, gait: 0.45, stride: beat * Math.PI + style };
}

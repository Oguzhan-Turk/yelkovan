import type { Point } from '../engine';
import { INK } from '../ornek-salon/hall';
import { box, type Ctx } from '../ui/scene/paint';
import { softGlow } from '../ui/team-art/light';
import { SANS, write } from '../ui/team-art/text';
import { WORD_GAME } from '../word-game/config';
import type { ClientMessage } from '../word-game/protocol';
import { inkOf, type Id, type Paper, type Stroke, type Team } from '../word-game/rules';
import type { View } from '../word-game/view';
import { H, face } from '../yarisma/art';
import { PAPER, PEN, fit, ink, paper, pencil, ready, type P } from '../yarisma/pen';
import { inside, type Rect } from '../yarisma/pieces';
import { TOWER, type Seat } from '../yarisma/seats';
import { figure, sideOf } from './cast';
import { person, type Client } from './model';
import type { Play } from './voice';
import type { Stage } from './stage';

/**
 * The paper (docs/kelime-oyunu.md §16). Whoever walks alone to a wrong word gets one: the other team draws it on a pad
 * that comes up in front of their tower while its own narrator thinks, it flies to their desk, and there it stays.
 *
 * Movement: the pad comes up and goes down, the paper flies and is slapped on. Light: the pad has its own warm one.
 * Camera: still. Sound: colour alone, a short one for each line and one as it lands; none of it is a signal.
 */

/** `x`: the middle of the pad, in front of the tower it is drawn against: by who draws. `face`: seconds it shows who took the pen. */
export const PAD = { k: 1.62, x: { red: 112, blue: 1018 }, y: 672, w: PAPER.w * 1.62 + 26, h: PAPER.h * 1.62 + 34, near: 70, face: 1.6 } as const;
/**
 * A paper on a desk, and how large it comes up. `dwell`: seconds the pointer rests before it does, and `busy` while our
 * own team guesses, when it may only be passing by. `gone`: seconds it stays after the pointer has left.
 */
export const DESK = { k: 0.42, big: 1.5, most: 3, dwell: 0.3, busy: 0.6, gone: 0.1, spots: [10, -2, 6] } as const;
const MOVE = { pad: 0.25, flight: 0.55, slap: 0.18 } as const;
/** Lines shorter than this, made by the press that takes the pencil, are no drawing. */
const TOUCH = 2.5;

const top = PAD.y - PAD.h / 2;
/** The middle of the sheet on the pad. */
const sheet = (team: Team): Point => ({ x: PAD.x[team], y: PAD.y - 1 });
export const padRect = (team: Team): Rect => ({ x: PAD.x[team] - PAD.w / 2 - 3, y: top - 17, w: PAD.w + 6, h: PAD.h + 20 });
/** The button on the clip that finishes early. */
export const stickAt = (team: Team): Rect => ({ x: PAD.x[team] + 14, y: top - 14, w: 76, h: 24 });
/** A point of the window in the units of the sheet, on it or not. */
export const onSheet = (team: Team, at: Point): P => [(at.x - sheet(team).x) / PAD.k + PAPER.w / 2, (at.y - sheet(team).y) / PAD.k + PAPER.h / 2];
const within = ([x, y]: P): boolean => x >= 0 && x <= PAPER.w && y >= 0 && y <= PAPER.h;
/** Where the way from `a`, on the sheet, to `b`, off it, leaves it. */
export function cut(a: P, b: P): P {
  const far = [PAPER.w, PAPER.h] as const;
  let t = 1;
  for (const i of [0, 1] as const) if (b[i] < 0 || b[i] > far[i]) t = Math.min(t, ((b[i] < 0 ? 0 : far[i]) - a[i]) / (b[i] - a[i]));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
/** The large one of a paper whose desk is at this height: beside the tower, towards the middle, and inside the window. */
export function largeAt(team: Team, deskY: number): Rect & { readonly cx: number; readonly cy: number } {
  const [w, h] = [PAPER.w * DESK.big + 24, PAPER.h * DESK.big + 66];
  const cx = sideOf(team) === 'up' ? TOWER.x.up + 196 : TOWER.x.down - 196;
  const cy = Math.max(h / 2 + 10, Math.min(H - h / 2 - 10, deskY));
  return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy };
}
const length = (s: Stroke): number => s.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - s[i - 1]![0], p[1] - s[i - 1]![1]) : 0), 0);

export interface Desks {
  readonly stage: Pick<Stage, 'seatOf' | 'places' | 'shelfGone' | 'clearFloor'>;
  readonly play: Play;
  send(message: ClientMessage): void;
}
/** A paper on a desk of this screen: where, and what. */
export interface Lying extends Paper {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
  /** Of whoever it was drawn for. */
  readonly team: Team;
}
type Pad = NonNullable<View['pad']>;
/** Where somebody of a team sits on the screen that is up, if they do. */
export type Where = (id: Id, team: Team) => { readonly seat: Seat; readonly side: 'up' | 'down' } | null;

export function createPapers({ stage, play, send }: Desks, calm = false) {
  let dealt = '';
  let time = 0;
  /** Openings that were there at the last look: a paper that comes after its card has been drawn, or not. */
  let opened = 0;
  const known = new Set<number>();
  /** Papers on their way to a desk, or being slapped on. */
  const flights = new Map<number, { t: number; from: Point & { k: number } }>();
  /** The pad that lies open for us, or that is going down. */
  let pad: Pad | null = null;
  /** The last opening that a pad of this screen was for: its paper flies from there. */
  let padFor = -1;
  let up = 0;
  /** Our own lines, the one under the pencil, and whether its press took the pencil. */
  let mine: Stroke[] = [];
  let raw: P[] | null = null;
  let taking = false;
  let done = false;
  /** The opening whose pencil we have asked for: it is asked once. */
  let askedFor = -1;
  /** Seconds the others have seen who has the pencil. */
  let theirs = 0;
  /** We reached for the pencil and another had it: who, and for how long we have been shown. */
  let lost: { by: Id; t: number } | null = null;
  let pointer: Point | null = null;
  /** The paper the pointer rests on, and since when. */
  let resting: { opening: number; since: number } | null = null;
  /** Up large: while the pointer rests (nothing is in its way), or kept by a press. */
  let peek: number | null = null;
  let kept: number | null = null;
  /** Seconds since the pointer has left the paper it rested on. */
  let left = 0;
  let where: Where | null = null;
  /** What this screen may show, as of the last tick. */
  let client: Client | null = null;
  let clock = 0;
  let hushed = false;
  let lying: Lying[] = [];

  const view = (): View | null => client?.view ?? null;
  const me = (): Id => client!.me;
  const drawsNow = (): boolean => !!pad && !done && up > 0.9 && (pad.by === null || pad.by === me()) && !!view()?.pad;
  /** What is on our pad: the room's lines, and those of ours that are still on their way to it. */
  const lines = (): readonly Stroke[] => { const theirLines = view()?.pad?.strokes ?? []; return mine.length > theirLines.length ? mine : theirLines; };
  /** The points that may still be drawn. */
  const inkLeft = (): number => (lines().length < WORD_GAME.paper.strokes ? WORD_GAME.paper.ink - inkOf(lines()) : 0);
  const who = (c: Client, id: Id) => figure(person(c, id), id, view()?.people[id]?.team ?? null);

  function forget(): void {
    [pad, padFor, up, mine, raw, done, theirs, askedFor, lost, lying] = [null, -1, 0, [], null, false, 0, -1, null, []];
    [resting, peek, kept] = [null, null, null];
    known.clear();
    flights.clear();
    stage.clearFloor(false);
  }

  /** The line under the pencil is let go: evened out, shown so, and sent so. */
  function finish(): void {
    const line = raw;
    raw = null;
    if (!line || (taking && length(line) < TOUCH)) return;
    // Where the ink ends the line does, as the room would have it
    const even = fit(line, WORD_GAME.paper.points).slice(0, inkLeft());
    if (!even.length) return;
    mine = [...lines(), even];
    send({ t: 'stroke', points: even });
    // Movement: the line settles; light and camera: still; sound: one soft touch
    play('press', 'colour');
  }
  function stick(): void {
    finish();
    done = true;
    send({ t: 'drawn' });
  }

  /** Where the papers lie now: at most three a desk, the newest on top. */
  function layout(c: Client): Lying[] {
    const v = c.view!;
    const out: Lying[] = [];
    const desks = new Map<Id, Paper[]>();
    for (const p of v.papers) {
      const open = v.opens[p.opening];
      if (open) desks.set(open.by, [...(desks.get(open.by) ?? []), p]);
    }
    const floor = where ? null : stage.places(c, clock);
    for (const [id, all] of desks) {
      const team = v.opens[all[0]!.opening]!.team;
      const at = where ? where(id, team) : stage.seatOf(c, id);
      if (!at) continue;
      all.slice(-DESK.most).forEach((p, z) => {
        const flight = flights.get(p.opening);
        // The ready one is on their back while they are on their way, unless it has come flying
        if (!p.strokes && !flight && floor?.has(id)) return;
        // In front of them, a little to the outside of the desk: the darts stand to the inside, and the last chair is by the wall
        const x = at.seat.x + (at.side === 'up' ? -1 : 1) * DESK.spots[z]!;
        out.push({ ...p, x, y: at.seat.desk + 2 + z * 2, turn: [-0.1, 0.08, -0.04][p.opening % 3]!, team });
      });
    }
    return out;
  }

  function sheetOf(ctx: Ctx, p: Lying, x: number, y: number, k: number, turn: number): void {
    // Drawn by the other team from the one whose desk it is
    if (p.strokes) paper(ctx, x, y, k, turn, p.strokes, PEN[p.team === 'blue' ? 'red' : 'blue'], { pen: k < 1 ? 1.25 : 1 });
    else ready(ctx, x, y, k, turn);
  }

  const smallRect = (p: Lying): Rect => ({ x: p.x - 23, y: p.y - 20, w: 46, h: 38 });
  const bigRect = (p: Lying) => largeAt(p.team, p.y);
  const tearAt = (p: Lying): Rect => { const b = bigRect(p); return { x: b.cx + 22, y: b.y + b.h - 30, w: 62, h: 22 }; };
  const mayTear = (p: Lying): boolean => !!p.strokes && client?.room?.host === me();
  const under = (at: Point): Lying | null => [...lying].reverse().find((p) => !flights.has(p.opening) && inside(smallRect(p), at)) ?? null;
  const lyingFor = (opening: number | null): Lying | null => lying.find((p) => p.opening === opening) ?? null;
  const enlarged = (): Lying | null => lyingFor(kept) ?? lyingFor(peek);

  /** What a resting pointer brings up, and what takes it away again. */
  function look(dt: number): void {
    const v = view()!;
    if (hushed) { [resting, peek, kept] = [null, null, null]; return; }
    if (kept !== null && !lyingFor(kept)) kept = null;
    const at = pointer && under(pointer);
    if (peek !== null && at?.opening !== peek && (left += dt) >= DESK.gone) peek = null;
    if (!at) { resting = null; return; }
    if (resting?.opening !== at.opening) resting = { opening: at.opening, since: time };
    // While our team guesses the hand is often only on its way to a word
    const busy = !v.over && v.phase === 'guess' && v.you.role === 'guesser' && v.you.team === v.turn;
    if (time - resting.since >= (busy ? DESK.busy : DESK.dwell)) [peek, left] = [at.opening, 0];
    else if (at.opening === peek) left = 0;
  }

  /**
   * `online`: whether the line to the room is up. `seats`: where people sit, when it is not the stage that has them: between
   * two games the last one's papers lie on the desks of the waiting room.
   */
  function tick(dt: number, c: Client, now: number, online = true, seats: Where | null = null): void {
    time += dt;
    clock = now;
    client = c;
    where = seats;
    const v = c.view;
    if (!v) { dealt = ''; forget(); return; }
    if (v.words.join() !== dealt) {
      forget();
      dealt = v.words.join();
      // What we come into has been lying there
      for (const p of v.papers) known.add(p.opening);
      opened = v.opens.length;
    }
    for (const p of v.papers) {
      if (known.has(p.opening)) continue;
      known.add(p.opening);
      // One that comes with its own card is the ready one of the imaginary rival: it is simply there, as ever
      if (calm || p.opening >= opened) continue;
      const team = v.opens[p.opening]!.team;
      const draws: Team = team === 'blue' ? 'red' : 'blue';
      // From the pad if it was before us; otherwise from the tower of those who drew
      flights.set(p.opening, { t: 0, from: p.opening === padFor ? { ...sheet(draws), k: PAD.k } : { x: TOWER.x[sideOf(draws)], y: 420, k: 0.6 } });
    }
    opened = v.opens.length;
    for (const [opening, f] of flights) {
      const was = f.t;
      f.t += dt;
      if (was < MOVE.flight && f.t >= MOVE.flight) play('fitted', 'colour');
      if (f.t >= MOVE.flight + MOVE.slap) flights.delete(opening);
    }

    const open = v.over ? null : v.pad;
    if (open && open.opening !== pad?.opening) [pad, mine, raw, done, theirs, lost] = [open, [], null, false, 0, null];
    else if (open) pad = open;
    // Without the line nothing of ours arrives: what the room has is what there is
    if (!online) [mine, raw, done, askedFor] = [[], null, false, -1];
    // Who has the pencil we reached for, also if they have finished by now
    const holder = open ? open.by : v.papers.find((p) => p.opening === askedFor)?.by ?? null;
    if (holder !== null && holder !== me()) {
      if (askedFor === pad?.opening) [lost, askedFor] = [{ by: holder, t: 0 }, -1];
      if (open) [mine, raw] = [[], null];
    }
    // Not before the jars have rolled out of its way; and whoever does not draw sees it go once the pencil is taken
    const forUs = !!lost && lost.t < PAD.face;
    const wanted = !v.over && stage.shelfGone && (forUs || (!!open && !done && !lost && theirs < PAD.face));
    if (wanted && open) padFor = open.opening;
    // The bell stands where the pad of the left side comes up: it goes into the floor for it
    stage.clearFloor(wanted && v.you.team === 'red');
    up = calm ? (wanted ? 1 : 0) : Math.max(0, Math.min(1, up + (wanted ? dt : -dt) / MOVE.pad));
    // Counted while it is there to be seen
    if (up > 0.9) {
      if (lost) lost.t += dt;
      else if (open && open.by !== null && open.by !== me()) theirs += dt;
    }
    if (!open) raw = null;
    // The pen is ours until the sand of it is out: what is under it then goes too
    else if (online && open.by === me() && open.ends !== null && now >= open.ends && !done) stick();

    lying = layout(c);
    look(dt);
  }

  function drawPad(ctx: Ctx, c: Client): void {
    if (!pad || up <= 0) return;
    const team = c.view!.you.team;
    if (!team) return;
    const { x } = sheet(team);
    const y = PAD.y;
    const color = PEN[team];
    const rise = calm ? 0 : (1 - up * up * (3 - 2 * up)) * (H - top + 20);
    ctx.save();
    ctx.translate(0, rise);
    softGlow(ctx, x, y, 150, [255, 214, 130], 0.4);
    const [w, h] = [PAD.w, PAD.h];
    box(ctx, x - w / 2 - 3, y - h / 2 - 11, w + 6, h + 14, 11, INK);
    box(ctx, x - w / 2, y - h / 2 - 8, w, h + 8, 9, '#6d4a30');
    box(ctx, x - w / 2, y - h / 2 - 8, w, 4, 3, '#b98455');
    // The clip, with whom it is for on it
    const open = c.view!.opens[pad.opening];
    const button = pad.by === me() && lines().length > 0;
    const clip = { x: button ? x - 90 : x - 52, y: top - 17, w: button ? 98 : 104, h: 30 };
    box(ctx, clip.x, clip.y, clip.w, clip.h, 8, INK);
    box(ctx, clip.x + 3, clip.y + 3, clip.w - 6, clip.h - 6, 6, '#d8ab5c');
    box(ctx, clip.x + 3, clip.y + 3, clip.w - 6, 6, 4, '#f2cf8d');
    if (open) write(ctx, person(c, open.by)?.name ?? '?', clip.x + clip.w / 2, clip.y + clip.h / 2 + 1, { size: 15, fill: INK, align: 'center', weight: 800, family: SANS, maxWidth: clip.w - 12 });
    if (button) {
      const r = stickAt(team);
      const over = !!pointer && inside(r, pointer);
      box(ctx, r.x - 2, r.y - 2, r.w + 4, r.h + 4, 9, INK);
      box(ctx, r.x, r.y - (over ? 1 : 0), r.w, r.h, 7, over ? '#ffd77d' : '#ffc65c');
      write(ctx, 'Yapıştır', r.x + r.w / 2, r.y + r.h / 2 + 1 - (over ? 1 : 0), { size: 14, fill: INK, align: 'center', weight: 800, family: SANS });
    }
    // No folded corner here: it was taken for something to press
    paper(ctx, x, y - 1, PAD.k, 0, lines(), color, { tape: false, fold: false });
    if (raw && raw.length) {
      ctx.save();
      ctx.translate(x - (PAPER.w / 2) * PAD.k, y - 1 - (PAPER.h / 2) * PAD.k);
      ctx.scale(PAD.k, PAD.k);
      ink(ctx, raw, color, PAPER.pen, false);
      ctx.restore();
    }
    // The time, and only the time
    const left = pad.ends === null ? 1 : Math.max(0, Math.min(1, (pad.ends - clock) / WORD_GAME.paper.ms));
    const bar = { x: x - w / 2 + 12, y: y + h / 2 - 11, w: w - 24 };
    box(ctx, bar.x, bar.y - 1, bar.w, 8, 3, INK);
    box(ctx, bar.x + 1, bar.y, (bar.w - 2) * left, 6, 2, '#ffc65c');
    const other = lost?.by ?? (pad.by === me() ? null : pad.by);
    if (other !== null) {
      // Somebody else has it: their face, and then it goes
      softGlow(ctx, x, y, 70, [255, 236, 180], 0.8);
      face(ctx, who(c, other), x, y - 4, 22);
      pencil(ctx, x + 22, y + 24, 0.62, color);
    } else {
      const s = sheet(team);
      const holding = pad.by === me() || raw !== null;
      const tip = raw?.length ? raw.at(-1)! : null;
      if (tip) pencil(ctx, s.x + (tip[0] - PAPER.w / 2) * PAD.k, s.y + (tip[1] - PAPER.h / 2) * PAD.k, 0.62, color);
      else if (holding && pointer && within(onSheet(team, pointer))) pencil(ctx, pointer.x, pointer.y, 0.62, color);
      else {
        // It lies there, and lifts its end when a hand comes near
        const rest = { x: s.x + (PAPER.w / 2) * PAD.k - 22, y: s.y + 42 };
        const near = !calm && !!pointer && Math.hypot(pointer.x - rest.x - 20, pointer.y - rest.y + 24) < PAD.near;
        pencil(ctx, rest.x, rest.y - (near ? 8 : 0), near ? 0.95 : 0.7, color);
      }
    }
    ctx.restore();
  }

  function drawLarge(ctx: Ctx, c: Client): void {
    const p = enlarged();
    if (!p || hushed) return;
    const b = bigRect(p);
    box(ctx, b.x - 3, b.y - 3, b.w + 6, b.h + 6, 14, INK);
    box(ctx, b.x, b.y, b.w, b.h, 12, '#2b2447');
    // With no name to write under it the sheet stands in the middle
    sheetOf(ctx, p, b.cx, p.by === null ? b.cy + 2 : b.y + 16 + (PAPER.h * DESK.big) / 2, DESK.big, -0.03);
    const foot = b.y + b.h - 19;
    // Only on one that is kept up: one that the pointer merely rests on can be pressed through
    const tear = p.opening === kept && mayTear(p);
    if (p.by !== null) write(ctx, person(c, p.by)?.name ?? '?', tear ? b.cx - 34 : b.cx, foot, { size: 17, fill: '#fff8e6', align: 'center', weight: 800, family: SANS, maxWidth: tear ? 96 : b.w - 24 });
    if (tear) {
      const r = tearAt(p);
      const over = !!pointer && inside(r, pointer);
      box(ctx, r.x - 1.5, r.y - 1.5, r.w + 3, r.h + 3, 8, over ? '#fff8e6' : '#6f658f');
      box(ctx, r.x, r.y, r.w, r.h, 6, '#2b2447');
      write(ctx, 'Kaldır', r.x + r.w / 2, r.y + r.h / 2 + 1, { size: 13.5, fill: '#efe6d0', align: 'center', weight: 700, family: SANS });
    }
  }

  return {
    tick,
    /** The papers on the desks of one tower. */
    desk(ctx: Ctx, team: Team): void {
      for (const p of lying) if (p.team === team && !flights.has(p.opening)) sheetOf(ctx, p, p.x, p.y, DESK.k, p.turn);
    },
    /** Over the stage: what flies, the pad, and the one that is looked at. */
    draw(ctx: Ctx, c: Client): void {
      for (const p of lying) {
        const f = flights.get(p.opening);
        if (!f) continue;
        if (f.t < MOVE.flight) {
          const s = f.t / MOVE.flight;
          const e = s * s * (3 - 2 * s);
          sheetOf(ctx, p, f.from.x + (p.x - f.from.x) * e, f.from.y + (p.y - f.from.y) * e - Math.sin(Math.PI * s) * 130, f.from.k + (DESK.k - f.from.k) * e, p.turn * e + Math.sin(Math.PI * s) * 0.5);
        } else {
          const s = 1 - (f.t - MOVE.flight) / MOVE.slap;
          sheetOf(ctx, p, p.x, p.y, DESK.k * (1 + 1.6 * s * s), p.turn);
        }
      }
      drawPad(ctx, c);
      drawLarge(ctx, c);
    },
    /** A card is turning in the dark: nothing comes up then. */
    hush(on: boolean): void { hushed = on; if (on) [resting, peek, kept] = [null, null, null]; },
    /** Escape. */
    close(): void { [resting, peek, kept] = [null, null, null]; },
    move(at: Point | null): void {
      pointer = at;
      if (!raw) return;
      const team = view()?.you.team;
      if (!at || !team) { finish(); return; }
      const p = onSheet(team, at);
      const last = raw.at(-1)!;
      if (within(p)) { if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 0.8) raw.push(p); }
      else { raw.push(cut(last, p)); finish(); }
    },
    /** True if the press was for a paper or for the pad: the hands of the game do not get it. */
    down(at: Point, button: number): boolean {
      pointer = at;
      if (!client?.view || hushed) return false;
      const held = lyingFor(kept);
      if (held) {
        if (inside(bigRect(held), at)) {
          if (button === 0 && mayTear(held) && inside(tearAt(held), at)) { send({ t: 'tear', opening: held.opening }); [kept, peek] = [null, null]; }
          return true;
        }
        if (under(at)?.opening === held.opening) return true;
        // A press anywhere else puts it down, and is for whatever it is on
        [kept, peek] = [null, null];
      }
      const team = client.view.you.team;
      if (pad && up > 0.9 && team && inside(padRect(team), at)) {
        if (button !== 0 || !drawsNow() || lost) return true;
        if (pad.by === me() && lines().length && inside(stickAt(team), at)) { stick(); return true; }
        const p = onSheet(team, at);
        taking = pad.by === null && askedFor !== pad.opening;
        if (taking) { send({ t: 'pencil' }); askedFor = pad.opening; }
        if (within(p) && inkLeft() > 0) raw = [p];
        return true;
      }
      const lies = button === 0 ? under(at) : null;
      if (lies) { kept = lies.opening; return true; }
      return false;
    },
    up(): boolean {
      if (!raw) return false;
      finish();
      return true;
    },
    /** True where the pointer is on something of the paper: nothing under it answers. One that is merely rested on is not. */
    covers(at: Point): boolean {
      const team = view()?.you.team;
      const held = lyingFor(kept);
      return (!!pad && up > 0.9 && !!team && inside(padRect(team), at)) || !!under(at) || (!!held && inside(bigRect(held), at));
    },
    /** True where a press does something. */
    get points(): boolean {
      const team = view()?.you.team;
      if (!pointer || hushed) return false;
      const held = lyingFor(kept);
      if (held && inside(bigRect(held), pointer)) return mayTear(held) && inside(tearAt(held), pointer);
      if (team && inside(padRect(team), pointer)) return drawsNow();
      return !!under(pointer);
    },
    get drawing(): boolean { return raw !== null; },
    /** The room has said no to the pencil: somebody else was quicker, or the pad has closed. */
    refused(message: ClientMessage): void {
      if (message.t !== 'pencil' || view()?.pad?.by === me()) return;
      // Still free: the next press asks again
      if (view()?.pad?.by === null) askedFor = -1;
      [mine, raw] = [[], null];
    },
    /** For tests: what lies where, which one is up and whether it is kept, and whom the pad shows. */
    get lying(): readonly Lying[] { return lying; },
    get large(): { readonly opening: number; readonly kept: boolean } | null { const p = enlarged(); return p ? { opening: p.opening, kept: p.opening === kept } : null; },
    get shows(): Id | null { return up > 0 && pad ? lost?.by ?? (pad.by === me() ? null : pad.by) : null; },
  };
}
export type Papers = ReturnType<typeof createPapers>;

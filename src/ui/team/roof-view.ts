import { FLAG_WORDS, reasonOf } from '../../content/flag';
import type { Point } from '../../engine';
import { FLAG } from '../../team/config';
import type { FlagSign } from '../../team/flag';
import type { ClientMessage, ServerMessage } from '../../team/protocol';
import { h, setText } from '../dom';
import { dressOfSign } from '../looks';
import { dressedAs } from '../scene/extras';
import type { Dress } from '../scene/wardrobe';
import type { Sound } from '../sound';
import { FINALE, FLIGHT_S, drawDartRoof, handOf, stuckPoint, type DartGuest, type SeenDart } from '../team-art/dart-roof';
import { planDarts, slotsOf, type DartPlan } from '../team-art/dart-plan';
import { fitCanvas } from './canvas';
import { playCue } from './cues';
import { dressOf } from './dress';
import type { TeamModel } from './model';

type RoofNow = Extract<ServerMessage, { t: 'roof' }>;
/** The room has said by then where our dart is, or has not taken it. */
const ANSWER_MS = 3_000;
const BOUNCE_S = 1.5;

/** A name leaves with whoever had it, but not off this picture. */
interface Known {
  readonly name: string;
  readonly dress: Dress;
}

/** The roof while the flag is given away. It lives from the lift, or the photo, to the way down. */
export function createRoofView({ model, first, before, now, send, sound, calm, throughLift, onLeave }: {
  readonly model: TeamModel;
  readonly first: RoofNow;
  /** The flag that flies when we get there. */
  readonly before: FlagSign | null;
  readonly now: () => number;
  readonly send: (message: ClientMessage) => void;
  readonly sound: Sound;
  readonly calm: boolean;
  readonly throughLift: boolean;
  readonly onLeave: () => void;
}) {
  let roof = first;
  const known = new Map<number, Known>();
  let slots = slotsOf([], new Map());
  /** When each dart was thrown, and from where, in seconds of the page and units of the picture. */
  const flights = new Map<number, { readonly at: number; readonly since: number; readonly from: Point; heard: boolean }>();
  let wish: { readonly at: number; readonly until: number } | null = null;
  let bounce: { readonly at: number; readonly since: number; heard: boolean } | null = null;
  let clock = 0;
  let pointer: Point | null = null;
  let hovered: number | null = null;
  /** What the clock showed when the end was moved, and how long there was then. */
  let hand = { ends: first.ends, from: 1, over: Math.max(1, first.ends - now()) };
  let told = -1;
  let ticked = 0;

  const canvas = h('canvas', { class: 'flag-roof__canvas', 'aria-hidden': 'true' });
  const picture = h('div', { class: 'flag-roof__picture' }, canvas);
  const heading = h('h1', { class: 'flag-roof__ask', tabindex: '-1' }, FLAG_WORDS.ask);
  const targets = h('div', { class: 'flag-roof__targets', role: 'group', 'aria-label': FLAG_WORDS.ask });
  const said = h('p', { class: 'flag-roof__said', role: 'status' });
  const [name, title, line, level] = [h('strong', { class: 'flag-roof__name' }), h('em'), h('span'), h('small', { hidden: true })];
  const card = h('section', { class: 'plate flag-roof__card', hidden: true }, h('small', {}, FLAG_WORDS.won), name, title, line, level);
  const leave = h('button', { type: 'button', class: 'gbtn gbtn--small gbtn--quiet flag-roof__leave' }, FLAG_WORDS.toTown);
  leave.addEventListener('click', onLeave);
  const el = h('main', { class: `screen flag-roof${throughLift && !calm ? ' comes-up' : ''}` }, picture, targets, heading, card, leave, said);
  const fitted = fitCanvas(picture, canvas);
  const buttons = new Map<number, HTMLButtonElement>();

  const mayThrow = (): boolean => (roof.stage === 'throw' ? roof.stand.some(([id]) => id === roof.me) : roof.stage === 'tie' && roof.judge === roof.me);
  const canTake = (id: number): boolean => (roof.stage === 'tie' ? (roof.tied ?? []).includes(id) : roof.stand.some(([p, is]) => p === id && is === 1)) && id !== roof.me;
  const dartOf = (by: number): number | undefined => (by === roof.me && wish ? wish.at : roof.darts.find(([who]) => who === by)?.[1]);
  const darts = (): readonly (readonly [number, number])[] => {
    const all = roof.darts.filter(([by]) => by !== roof.me || !wish);
    return wish ? [...all, [roof.me, wish.at]] : all;
  };
  const plan = (): DartPlan | null => (picture.clientWidth > 0 && picture.clientHeight > 0 ? planDarts(picture.clientWidth, picture.clientHeight, roof.stand.length) : null);
  const spotOf = (p: DartPlan, id: number): Point | undefined => p.spots[roof.stand.findIndex(([who]) => who === id)];

  function press(id: number): void {
    if (roof.stage === 'done' || !mayThrow()) return;
    if (!canTake(id)) {
      bounce = { at: id, since: clock, heard: false };
      playCue(sound, 'dartThrown');
      return;
    }
    if (dartOf(roof.me) === id && roof.stage === 'throw') return;
    wish = { at: id, until: now() + ANSWER_MS };
    send({ t: 'throw', at: id });
    follow();
  }

  function dress(): void {
    for (const [id] of roof.stand) {
      const person = model.people.get(id);
      if (person) known.set(id, { name: person.name, dress: dressedAs(person.name, dressOf(person)) });
    }
    for (const [id, button] of buttons) {
      if (roof.stand.some(([who]) => who === id)) continue;
      button.remove();
      buttons.delete(id);
    }
    for (const [id, is] of roof.stand) {
      let button = buttons.get(id);
      if (!button) {
        button = h('button', { type: 'button', class: 'flag-roof__one' });
        button.addEventListener('click', () => press(id));
        button.addEventListener('pointerenter', () => { hovered = id; });
        button.addEventListener('pointerleave', () => { if (hovered === id) hovered = null; });
        button.addEventListener('focus', () => { if (buttons.get(id)?.matches(':focus-visible')) hovered = id; });
        button.addEventListener('blur', () => { if (hovered === id) hovered = null; });
        buttons.set(id, button);
        targets.append(button);
      }
      const called = known.get(id)?.name ?? '';
      const label = (is === 2 ? FLAG_WORDS.holds : is === 0 ? FLAG_WORDS.isNew : FLAG_WORDS.aim).replace('{ad}', called);
      if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', String(dartOf(roof.me) === id));
      button.disabled = roof.stage === 'done';
    }
  }

  /** The darts as they are now: whatever is new is thrown. `isFirst`: they stuck there before we came. */
  function follow(isFirst = false): void {
    const p = plan();
    const next = slotsOf(darts(), slots);
    for (const [by, { at }] of next) {
      const flight = flights.get(by);
      if (flight?.at === at) continue;
      const [spot, old] = p ? [spotOf(p, by), slots.get(by)] : [undefined, undefined];
      const was = p && old ? spotOf(p, old.at) : undefined;
      const from = p && was && old ? stuckPoint(p, was, old.slot) : p && spot ? handOf(p, spot) : { x: 800, y: 700 };
      flights.set(by, { at, since: isFirst ? -10 : clock, from, heard: isFirst });
      if (!isFirst) {
        playCue(sound, 'dartThrown', 1, by === roof.me);
        said.textContent = FLAG_WORDS.hit.replace('{ad}', known.get(by)?.name ?? '').replace('{kime}', known.get(at)?.name ?? '');
      }
    }
    for (const by of flights.keys()) if (!next.has(by)) flights.delete(by);
    slots = next;
    dress();
  }

  function hear(next: RoofNow): void {
    const isTie = next.stage === 'tie' && roof.stage !== 'tie';
    if (next.ends !== hand.ends || next.stage !== roof.stage) hand = { ends: next.ends, from: next.stage === roof.stage ? share() : 1, over: Math.max(1, next.ends - now()) };
    roof = next;
    if (next.darts.find(([by]) => by === next.me)?.[1] === wish?.at || next.stage === 'done') wish = null;
    follow();
    const judge = known.get(next.judge ?? 0)?.name ?? '';
    setText(heading, next.stage === 'tie' ? (next.judge === next.me ? FLAG_WORDS.tieMine : FLAG_WORDS.tie.replace('{ad}', judge)) : FLAG_WORDS.ask);
    el.dataset.stage = next.stage;
    if (isTie) playCue(sound, 'roofTie', 1, next.judge === next.me);
  }
  /** As many darts on somebody else, and it was not whoever had the flag who decided. */
  const isLevel = (): boolean => {
    const on = (id: number | undefined): number => roof.darts.filter(([, at]) => at === id).length;
    const holder = roof.stand.find(([, is]) => is === 2)?.[0];
    if (roof.darts.some(([by, at]) => by === holder && at === roof.winner)) return false;
    return roof.stage === 'done' && roof.darts.some(([, at]) => at !== roof.winner && on(at) === on(roof.winner));
  };
  const share = (): number => Math.min(1, Math.max(0, hand.from * ((hand.ends - now()) / hand.over)));

  /** Seconds since it was decided, by the room's clock, so that whoever comes late sees the end of it. */
  const age = (): number => (roof.stage === 'done' ? Math.max(0, FLAG.showMs - (roof.ends - now())) / 1000 : -1);

  function finale(seconds: number): void {
    const steps: readonly (readonly [number, () => void])[] = [
      [FINALE.hush, () => playCue(sound, 'flagDown')],
      [FINALE.down, () => playCue(sound, 'flagUp')],
      [FINALE.bell, () => playCue(sound, 'towerBell')],
      [FINALE.bell + 0.7, () => {
        const { flag } = roof;
        if (!flag) return;
        const reason = reasonOf(flag);
        name.textContent = flag.name;
        title.textContent = reason.title;
        line.textContent = reason.line;
        level.textContent = FLAG_WORDS.level;
        level.hidden = !isLevel();
        card.hidden = false;
        leave.classList.remove('gbtn--quiet');
        leave.classList.add('gbtn--primary');
        said.textContent = `${FLAG_WORDS.won}: ${flag.name}. ${reason.title} ${reason.line}${isLevel() ? ` ${FLAG_WORDS.level}` : ''}`;
      }],
    ];
    steps.forEach(([at, act], i) => {
      if (i <= told || seconds < at) return;
      told = i;
      // Whoever comes when it is long over hears nothing of it
      if (i === steps.length - 1 || seconds - at < 0.6) act();
    });
  }

  function frame(dt: number, seconds: number): void {
    clock += dt;
    if (wish && now() > wish.until) {
      wish = null;
      follow();
    }
    const over = age();
    if (over >= 0) finale(over);
    const p = plan();
    const { ctx, width, height } = fitted.current();
    if (!p || !ctx) return;
    for (const [id, button] of buttons) {
      const spot = spotOf(p, id);
      if (!spot) continue;
      const [x, y, w, high] = [(spot.x - p.left - 8.2 * p.size) * p.k, (spot.y - 23 * p.size) * p.k, 16.4 * p.size * p.k, 27 * p.size * p.k];
      const style = `left: ${x.toFixed(1)}px; top: ${y.toFixed(1)}px; width: ${w.toFixed(1)}px; height: ${high.toFixed(1)}px`;
      if (button.getAttribute('style') !== style) button.setAttribute('style', style);
    }
    for (const [by, flight] of flights) {
      if (flight.heard || clock - flight.since < FLIGHT_S) continue;
      flight.heard = true;
      playCue(sound, 'dartSticks', by, by === roof.me);
    }
    if (bounce && !bounce.heard && clock - bounce.since >= FLIGHT_S) {
      bounce.heard = true;
      playCue(sound, 'refused');
    }
    if (bounce && clock - bounce.since > BOUNCE_S) bounce = null;
    const mine = mayThrow() && roof.stage !== 'done' && (roof.stage === 'tie' || dartOf(roof.me) === undefined);
    // The last seconds, for whoever still has theirs
    const left = Math.ceil((roof.ends - now()) / 1000);
    if (mine && left <= 5 && left > 0 && left !== ticked) playCue(sound, 'liftCounts');
    ticked = left;
    const guests = roof.stand.map(([id, is]): DartGuest => ({ id, is, name: known.get(id)?.name ?? '', dress: known.get(id)?.dress ?? { hoodie: '#6fb7ff' }, here: roof.stage === 'done' || !(roof.away ?? []).includes(id), own: id === roof.me }));
    const seen = darts().flatMap(([by, at]): SeenDart[] => {
      const [slot, flight] = [slots.get(by), flights.get(by)];
      return slot && flight ? [{ by, at, slot: slot.slot, from: flight.from, age: clock - flight.since }] : [];
    });
    ctx.clearRect(0, 0, width, height);
    const { flag } = roof;
    drawDartRoof(ctx, {
      plan: p, guests, darts: seen, aim: mayThrow() && hovered !== null && canTake(hovered) ? hovered : null,
      // Over somebody who cannot be hit it stays in the hand: at the mouse it would look as if it stuck to them
      pointer: mine && pointer && !bounce && (hovered === null || canTake(hovered)) ? pointer : null, bounce: bounce ? { by: roof.me, at: bounce.at, age: clock - bounce.since } : null,
      tie: roof.stage === 'tie' ? { between: roof.tied ?? [], judge: roof.judge ?? 0 } : null, won: over >= 0 && roof.winner !== undefined ? { id: roof.winner, age: over } : null,
      before: before && dressOfSign(before), after: flag ? dressOfSign(flag) : null, low: before !== null && !roof.stand.some(([, is]) => is === 2), left: share(), calm,
    }, seconds);
  }

  // Our dart goes with the mouse; a finger has it in the picture
  const track = (e: PointerEvent): void => {
    const p = plan();
    const box = picture.getBoundingClientRect();
    pointer = e.pointerType === 'mouse' && p ? { x: p.left + (e.clientX - box.left) / p.k, y: (e.clientY - box.top) / p.k } : null;
  };
  el.addEventListener('pointermove', track);
  el.addEventListener('pointerleave', () => { pointer = null; });

  dress();
  follow(true);
  el.dataset.stage = first.stage;
  if (first.stage === 'tie') hear(first);
  return { el, frame, hear, focus: () => heading.focus({ preventScroll: true }), stop: () => fitted.stop() };
}

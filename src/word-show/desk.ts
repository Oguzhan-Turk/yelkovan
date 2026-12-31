import type { Point } from '../engine';
import { INK } from '../ornek-salon/hall';
import type { Ctx } from '../ui/scene/paint';
import type { ClientMessage } from '../word-game/protocol';
import type { Target, Team } from '../word-game/rules';
import type { Fill } from '../yarisma/fills';
import { GOLD, W } from '../yarisma/art';
import { SHOW } from '../yarisma/config';
import { clicking, glove, holdingBell, holdingHint, lesson } from '../yarisma/pieces';
import { STAGE } from '../yarisma/seats';
import { figure } from './cast';
import { onAgain, poke, pokeAt, type Hands, type Studio } from './hands';
import { alone, atDesk, click, dartsOn, duck, enough, fallsBack, guess, hold, jab, lone, mayTake, mostAimed, person, quiver, walking, wishOn, type Deed, type Why } from './model';
import { BELL, LANE, cardOf, type Marks } from './stage';

/** Seconds a room has to answer a guess before the next press counts as a new one. */
const ANSWERS = 2;

/**
 * The hands of a guesser: a click is a dart or takes it back, holding opens what enough of the team point at and
 * otherwise walks up to it, the other button walks at once, a click on whoever walks throws at them, and our own
 * click while we walk is a duck. Whatever cannot be done answers with the picture of why, never with words.
 * The only guesser of a team has nobody to agree with: their press is the guess, when it is let go where it began, and the
 * other button marks a word.
 */
export function createDesk(studio: Studio): Hands {
  let pointer: Point | null = null;
  let over: string | null = null;
  /** `threw`: the hand on the bell has thrown our dart, or found that it cannot. `told`: the room knows of the hand. */
  let held: { on: Target; t: number; onPin: boolean; threw: boolean; told: boolean } | null = null;
  /** Up from the desk and over to the owls, held as long as a card: nobody falls out of a game by a slip. */
  let leaving: { t: number; owl: string | null } | null = null;
  /** The shelf was only clicked: since when the ring shows that it wants holding. */
  let asked: number | null = null;
  /** A ready card or bell that was clicked or sent for: the glove shows what it wants instead. */
  let showing: { on: Target; at: number } | null = null;
  /** The guess of the only guesser is on its way to the room: until it answers there is no other. */
  let thrown: { opens: number; at: number } | null = null;
  /** What this player has found out by themselves: it is not shown again. */
  const knows = { click: false, hold: false, bell: false, walk: false, ducked: false, jab: false };
  let idle = 0;
  let turn = '';

  const stage = studio.stage;
  // All that is drawn and pointed at goes by what the screen has shown: a card that has opened may not be told by a cursor
  const client = () => stage.shown(studio.client());

  function under(at: Point): string | null {
    const v = client().view;
    if (!v) return null;
    if (v.over) return onAgain(studio, at) ? 'again' : pokeAt(studio, at);
    const jar = stage.jarAt(client(), at);
    if (jar) return `jar:${jar}`;
    const mic = stage.micAt(client(), at);
    if (mic && mayTake(client(), mic)) return `mic:${mic}`;
    const chair = stage.chairAt(client(), at);
    if (chair) return `sit:${chair}`;
    const walker = stage.walkerAt(client(), studio.now());
    if (walker && atDesk(client()) && !walking(client()) && Math.abs(at.x - walker.x) < 60 && at.y > LANE - 125) return 'walker';
    if (!stage.bellDown && Math.abs(at.x - BELL.x) < 38 && Math.abs(at.y - BELL.y) < 44) return 'bell';
    const card = cardOf(at);
    return card === null ? pokeAt(studio, at) : `card:${card}`;
  }
  const onShelf = (at: Point): boolean => Math.abs(at.x - W / 2) < STAGE.shelf.half && at.y > STAGE.owls.y - 58 && at.y < STAGE.shelf.y + 27;
  const mayLeave = (): boolean => { const v = client().view; return !!v && !v.over && v.you.role === 'guesser' && !walking(client()); };
  const targetOf = (what: string | null): Target | null => (what === 'bell' ? 'bell' : what?.startsWith('card:') ? Number(what.slice(5)) : null);
  const open = (on: Target): boolean => on === 'bell' || !client().view!.opens.some((o) => o.card === on);

  /** Why nothing came of it, shown. */
  function show(why: Why, on: Target): void {
    if (why === 'watching' || why === 'away') return;
    stage.shake(on);
    // A guess comes first: where the darts are
    if (why === 'bell') stage.light(mostAimed(client()));
    if (why === 'quiver') stage.shake('quiver');
    if (why === 'turn') stage.nudge();
    studio.play('bump', 'colour');
  }
  /** The hand comes off before the ring is full. */
  function letGo(): void {
    if (held?.told) studio.send({ t: 'unhold' });
    held = null;
  }
  /** In a timed game a hand that would open the card or pass when the ring is full is worth as much as the doing. */
  function wouldDo(on: Target): boolean {
    const c = client();
    if (!atDesk(c) || !(enough(c, on) || lone(c))) return false;
    return on === 'bell' ? c.view!.used > 0 : open(on);
  }
  function doIt(deed: Deed, on: Target): void {
    if (!deed) return;
    if ('why' in deed) { show(deed.why, on); return; }
    const m = deed.send;
    if (m.t === 'dart') knows.click = true;
    if (m.t === 'open') knows.hold = true;
    if (m.t === 'pass') knows.bell = true;
    if (m.t === 'walk') knows.walk = true;
    studio.send(m);
  }
  /** The press of the only guesser. */
  function decide(on: Target): void {
    const opens = studio.client().view!.opens.length;
    if (thrown?.opens === opens && stage.real - thrown.at < ANSWERS) return;
    const deed = guess(client(), on);
    if (!deed) return;
    if ('why' in deed) { show(deed.why, on); return; }
    thrown = { opens, at: stage.real };
    for (const m of deed.send) doIt({ send: m }, on);
  }
  const onPin = (on: Target): boolean => {
    if (!pointer || !dartsOn(client(), on).includes(client().me)) return false;
    const at = stage.pinOf(client(), on, client().me);
    return Math.hypot(pointer.x - at.x, pointer.y - (at.y - 18)) < 16;
  };

  return {
    move(at) {
      pointer = at;
      over = at ? under(at) : null;
      if (held && targetOf(over) !== held.on) letGo();
      if (leaving && !(at && onShelf(at))) leaving = null;
    },
    down(at, button) {
      pointer = at;
      over = under(at);
      const v = client().view;
      if (!v) return;
      // While a card is on its way round the game takes no press: whatever it answered would tell
      if (stage.unsaid && over !== null && /^(jar|mic|sit|card):|^(bell|walker)$/.test(over)) return;
      if (button === 2) {
        const on = targetOf(over);
        const deed = lone(client()) && !walking(client()) ? (on !== null && on !== 'bell' ? click(client(), on) : null) : alone(client(), on);
        if (lone(client()) && deed && !walking(client())) { doIt(deed, on!); letGo(); return; }
        if (!deed && typeof on === 'number' && atDesk(client()) && !v.walk && open(on) && enough(client(), on)) showing = { on, at: stage.real };
        else if (deed) doIt(deed, on ?? 'bell');
        letGo();
        return;
      }
      if (walking(client())) {
        const deed = duck(client());
        if (deed && 'send' in deed) { knows.ducked = true; studio.send(deed.send); }
        return;
      }
      if (over === 'again') { studio.play('press', 'colour'); studio.again(); return; }
      if (over?.startsWith('jar:')) {
        const fill = over.slice(4) as Fill;
        const wish = wishOn(client(), fill);
        if (wish) studio.send(wish);
        // Empty: it rattles what is left in it
        else { stage.shake(`jar:${fill}`); studio.play('bump', 'colour'); }
        return;
      }
      if (over?.startsWith('mic:')) { studio.play('radio', 'colour'); studio.send({ t: 'mic', team: over.slice(4) as Team }); return; }
      if (over?.startsWith('sit:')) { studio.play('fitted', 'colour'); studio.send({ t: 'sit', to: over.slice(4) as Team }); return; }
      if (over !== 'walker' && onShelf(at) && mayLeave()) { leaving = { t: 0, owl: over }; asked = null; return; }
      if (over === 'walker') {
        const deed = jab(client());
        if (deed && 'send' in deed) { knows.jab = true; studio.send(deed.send); }
        return;
      }
      const on = targetOf(over);
      if (on === null) { if (over) poke(studio, over); return; }
      if (v.over || !open(on)) return;
      idle = 0;
      showing = null;
      // Whatever a press would do is not ours now: said at once
      const first = click(client(), on);
      if (first && 'why' in first && first.why !== 'quiver' && first.why !== 'away') { show(first.why, on); return; }
      held = { on, t: 0, onPin: onPin(on), threw: false, told: false };
    },
    up() {
      if (leaving) {
        // Let go too soon: the owl hops, as for everybody, and a hand shows that the shelf wants one that stays
        const { t, owl } = leaving;
        leaving = null;
        asked = stage.real;
        if (t < SHOW.click && owl) poke(studio, owl);
        return;
      }
      if (!held) return;
      const { on, t, onPin: pin } = held;
      letGo();
      if (stage.unsaid) return;
      if (lone(client())) { decide(on); return; }
      if (t > SHOW.click) return;
      // A click on a ready card or bell empties nothing: it wants a hand that stays. The dart itself can still be taken
      if (!pin && dartsOn(client(), on).includes(client().me) && enough(client(), on)) { showing = { on, at: stage.real }; return; }
      doIt(click(client(), on), on);
    },
    tick(dt) {
      const v = client().view;
      if (!v) return;
      const now = `${v.clues.length}:${v.turn}:${v.phase}`;
      if (now !== turn) { turn = now; idle = 0; held = null; showing = null; }
      idle = held || leaving ? 0 : idle + dt;
      if (leaving && !mayLeave()) leaving = null;
      // A hand that stays waits for the card as well
      if (stage.unsaid) return;
      if (leaving && (leaving.t += dt) >= SHOW.hold) { leaving = null; studio.play('owl', 'colour'); studio.send({ t: 'sit', to: 'owl' }); }
      if (!held) return;
      held.t += dt;
      if (v.pace && !held.told && wouldDo(held.on)) { held.told = true; studio.send({ t: 'hold', on: held.on }); }
      // A hand that stays on the bell throws our dart there too, as soon as it is more than a click
      if (held.on === 'bell' && held.t > SHOW.click && !held.threw && !lone(client())) {
        held.threw = true;
        if (!dartsOn(client(), 'bell').includes(client().me)) {
          if (quiver(client()) > 0) doIt(click(client(), 'bell'), 'bell');
          else if (!enough(client(), 'bell')) show('quiver', 'bell');
        }
      }
      // While somebody is on the stage the desk waits for them, and the hand that holds with it
      if (held.t < SHOW.hold || (v.walk && enough(client(), held.on))) return;
      // Too few darts at the bell: the ring stays to fall back
      if (held.on === 'bell' && !enough(client(), 'bell') && !lone(client())) return;
      const { on } = held;
      held = null;
      if (lone(client())) decide(on);
      else doIt(hold(client(), on), on);
    },
    marks(): Marks {
      return {
        over: targetOf(over),
        held: held ? { on: held.on, ...ringOf(held) } : null,
        may: atDesk(client()) && !walking(client()),
        mic: over?.startsWith('mic:') ? (over.slice(4) as Team) : null,
        chair: over?.startsWith('sit:') ? (over.slice(4) as Team) : null,
        jar: over?.startsWith('jar:') ? (over.slice(4) as Fill) : null,
      };
    },
    draw: hints,
    get points() {
      const c = client();
      const on = targetOf(over);
      if (over?.startsWith('jar:')) return wishOn(c, over.slice(4) as Fill) !== null;
      if (over && on === null) return true;
      return on !== null && atDesk(c) && !!c.view && open(on) && !(on === 'bell' && c.view.used === 0);
    },
    refused(message: ClientMessage) {
      if (message.t === 'open' || message.t === 'pass') thrown = null;
      if (message.t === 'dart' || message.t === 'undart') { stage.shake(message.on); studio.play('bump', 'colour'); }
      else if (message.t === 'open' || message.t === 'walk') stage.shake(message.card);
      else if (message.t === 'pass') stage.shake('bell');
      else if (message.t === 'sit' && message.to === 'owl') { stage.stayPut(); studio.play('bump', 'colour'); }
      else if (message.t === 'wish') { stage.shake(`jar:${message.fill}`); studio.play('bump', 'colour'); }
      // Which jar it was taken from is not in the message: the face goes back on it, which says it
      else if (message.t === 'unwish') studio.play('bump', 'colour');
      // The owls have only just clapped for somebody
      else if (message.t === 'clap') studio.play('bump', 'colour');
    },
  };

  /** How far the ring around what we hold is, and whether it ends in opening or passing. */
  function ringOf({ on, t }: { on: Target; t: number }): { fill: number; ready: boolean } {
    const c = client();
    const f = Math.max(0, (t - SHOW.ring) / (SHOW.hold - SHOW.ring));
    if (on !== 'bell') return { fill: Math.min(1, f), ready: enough(c, on) || lone(c) };
    // With our own dart, which is on its way if it is not there yet
    const there = dartsOn(c, 'bell').length + (dartsOn(c, 'bell').includes(c.me) || quiver(c) <= 0 ? 0 : 1);
    const need = c.view?.need ?? 1;
    return there >= need ? { fill: Math.min(1, f), ready: true } : { fill: fallsBack(f, there / need), ready: false };
  }

  /** Shown and not said: a glove does it once in a while, until we have done it ourselves. */
  function hints(ctx: Ctx): void {
    const c = client();
    const v = c.view;
    if (leaving) shelfRing(ctx, (leaving.t - SHOW.ring) / (SHOW.hold - SHOW.ring));
    else if (asked !== null && stage.real - asked < SHOW.answer.hold && mayLeave()) {
      const beat = (0.15 + (stage.real - asked) * 0.5) % 1;
      const down = beat > 0.2 && beat < 0.8;
      shelfRing(ctx, down ? Math.min(1, (beat - 0.2) / 0.55) : 0);
      glove(ctx, W / 2 + STAGE.shelf.half - 30, STAGE.shelf.y + 4, down ? 1 : 0, 0.95);
    }
    if (!v || v.over || v.phase !== 'guess' || stage.rising) return;
    if (ring(ctx)) return;
    const real = stage.real;
    if (v.walk) {
      const at = stage.walkerAt(c, studio.now());
      if (!at || v.you.team !== v.turn || v.you.role !== 'guesser') return;
      // Beside them: over their head it would cover the lamps of a tower
      const tip = { x: at.x + (at.x > W - 180 ? -100 : 46), y: LANE - 70 };
      if (v.walk.by === c.me) {
        if (!stage.aimedAt()) return;
        if (knows.ducked) clicking(ctx, tip.x, tip.y, real);
        else lesson(ctx, tip.x, tip.y, real, figure(person(c, c.me), c.me, v.you.team));
      } else if (!knows.jab) clicking(ctx, tip.x, tip.y, real);
      return;
    }
    if (!atDesk(c) || held) return;
    const cards = v.words.map((_, i) => i).filter((i) => !v.opens.some((o) => o.card === i));
    const pins = (i: number) => dartsOn(c, i).map((id) => ({ who: figure(person(c, id), id, v.people[id]?.team ?? null), own: id === c.me }));
    const most = (a: number, b: number): number => dartsOn(c, b).length - dartsOn(c, a).length;
    // A ready card was asked for in the wrong way: at once, and as often as that happens
    if (showing && real - showing.at < SHOW.answer.hold && enough(c, showing.on) && (showing.on === 'bell' || cards.includes(showing.on))) {
      const beat = (0.15 + (real - showing.at) * 0.5) % 1;
      if (showing.on === 'bell') holdingBell(ctx, BELL.x, BELL.y, beat);
      else holdingHint(ctx, v.words[showing.on]!, stage.spot(showing.on), beat, pins(showing.on));
      return;
    }
    if (idle < 1.5) return;
    // The bell that waits for us
    if (!knows.bell && idle > 2.5 && stage.used(c) > 0 && enough(c, 'bell')) { holdingBell(ctx, BELL.x, BELL.y, (stage.time * 0.42) % 1); return; }
    if (!knows.click && idle > 3.5 && quiver(c) > 0) {
      // Only where a colleague's dart is already: the hand never points at what nobody has thought of
      const i = cards.filter((k) => dartsOn(c, k).length > 0 && !dartsOn(c, k).includes(c.me)).sort(most)[0];
      if (i === undefined) return;
      const beat = (stage.time * 0.8) % 1;
      const at = stage.spot(i);
      glove(ctx, at.x + 44, at.y + 30, beat > 0.35 && beat < 0.5 ? 1 : 0, 0.95);
    } else if (knows.click && !knows.hold && idle > 2.5) {
      const i = cards.filter((k) => enough(c, k)).sort(most)[0];
      if (i !== undefined) holdingHint(ctx, v.words[i]!, stage.spot(i), (stage.time * 0.42) % 1, pins(i));
    } else if (knows.hold && !knows.walk && idle > 3) {
      // A word that only we believe in
      const i = cards.find((k) => dartsOn(c, k).includes(c.me) && !enough(c, k));
      if (i !== undefined) { const at = stage.spot(i); clicking(ctx, at.x + 52, at.y + 40, real, true); }
    }
  }
  /** It fills around the shelf of the owls. */
  function shelfRing(ctx: Ctx, fill: number): void {
    if (fill <= 0) return;
    const { half, y } = STAGE.shelf;
    const path = (ink: string, width: number): void => { ctx.beginPath(); ctx.roundRect(W / 2 - half - 6, y - 6, half * 2 + 12, 38, 12); ctx.strokeStyle = ink; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.stroke(); };
    ctx.save();
    path(INK, 9);
    ctx.setLineDash([2 * (half * 2 + 50) * 0.985 * Math.min(1, fill), 9999]);
    path(GOLD, 5.5);
    ctx.restore();
  }
  /** Our hand on whoever walks: a white ring around them. */
  function ring(ctx: Ctx): boolean {
    if (over !== 'walker') return false;
    const at = stage.walkerAt(client(), studio.now());
    if (!at) return false;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(at.x, at.y, 34, 0, Math.PI * 2);
    ctx.stroke();
    return true;
  }
}

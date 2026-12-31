import type { Point } from '../engine';
import { TINT } from '../ornek-salon/data';
import type { Ctx } from '../ui/scene/paint';
import { SHOW } from '../yarisma/config';
import { slip } from '../yarisma/hourglass';
import { easeOut, glove, inside, smooth, type Rect } from '../yarisma/pieces';
import type { ClientMessage } from '../word-game/protocol';
import { DESK, FIELD, LESS, MORE, STRIP, TELL, floorOf, keyCard, lane, poseTile, postures, warning } from './booth-art';
import { figure, sideOf } from './cast';
import { BLANK, digit, fallen, mark, numberOf, own, rivals, say, second, speaks, step, tells, tied, typed, type Draft } from './draft';
import type { Field, FieldOptions } from './field';
import { onAgain, poke, pokeAt, type Hands, type Studio } from './hands';
import { person } from './model';
import { POSE_MOODS, cardOf, type Marks } from './stage';

/** Seconds. Nothing typed or marked for `hint` in our first turn: the hand shows how, `tap` for each of three taps. */
const TIMES = { hint: 6, tap: 1.05, slide: 0.28, lift: 0.3, flash: 0.9, shake: 0.42, glow: 1.4, star: 0.22, colour: 0.4, wave: 0.045, refuse: 0.8, note: 2 } as const;

export interface Booth extends Hands {
  /** Every frame, also while something else is on: whether this screen can be seen. Whoever does not tell any more keeps nothing of it. */
  watch(seen: boolean): void;
}

/**
 * The hands of a narrator. The key lies on the cards; a click on one of ours marks it for ourselves, the word is typed into the
 * lane, and what cannot be said answers with a picture. While our own team guesses we can only stand somehow. Everything
 * drawn here comes from `view.cards`, which nobody but a narrator is sent, and nothing but clues, postures and the rival's
 * cards ever leaves. What the room has already settled waits until its card has turned: no mark, lane or glow of ours tells
 * it first.
 */
export function createBooth(studio: Studio, fieldOf: (options: Pick<FieldOptions, 'keeps' | 'changed' | 'key' | 'enter' | 'touched'>) => Field): Booth {
  let draft: Draft = BLANK;
  /** Said and not yet heard back: it returns to the field if the server will not have it. */
  let said: Draft | null = null;
  let game = '';
  let seen = false;
  /** The shared screen is crossed out above the cards, until the first press. */
  let warns = false;
  let over: string | null = null;
  let held: { card: number; t: number } | null = null;
  let wanted: number | null = null;
  /** How far the lane is up, and our own blind. */
  let rise = 0;
  let lift = 0;
  /** Since the colours are on the cards. */
  let coloured = 0;
  /** Since it is our turn and everything before it has been shown; null when it is not. */
  let awake: number | null = null;
  let hint: number | null = null;
  /** Learned, or shown once: for as long as this tab lives. */
  const knows = { clue: false, rival: false, faces: 0 };
  /** Why the last word was not taken, over the lane for a moment. */
  let note: { text: string; t: number } | null = null;
  let idle = 0;
  /** Seconds the field still takes nothing, after a space. */
  let refusing = 0;
  /** A number has been written since the space: what was meant is clear. */
  let numbered = false;
  const shaken = { field: 0, number: 0, tell: 0 };
  let glowing: { card: number; t: number } | null = null;
  /** The microphone was pressed with nothing on the number plate: it calls until there is a number. */
  let uncounted = false;
  const starred = new Map<number, number>();
  const { stage } = studio;
  const view = () => { const v = studio.client().view; return tells(v) ? v : null; };

  function forget(): void {
    draft = BLANK;
    said = held = wanted = awake = hint = glowing = over = note = null;
    warns = uncounted = false;
    [rise, lift, coloured, idle, refusing] = [0, 0, 0, 0, 0];
    starred.clear();
    field.write('');
    field.place(null);
  }
  const change = (next: Draft): void => {
    if (next.word !== draft.word) field.write(next.word);
    draft = next;
    for (const card of starred.keys()) if (!next.marks.includes(card)) starred.delete(card);
    for (const card of next.marks) if (!starred.has(card)) starred.set(card, stage.real);
  };
  /** Any press or key: the warning has been read, the hand is not needed. */
  function stir(): void {
    warns = false;
    hint = null;
    idle = 0;
  }
  /** Whether there is a lane to type into. */
  const laneFor = (): boolean => { const v = view(); return seen && !!v && !v.over && !tied(v) && v.phase !== 'rival'; };
  /** The rival's words that are waiting, once everything before them has been seen. */
  const waits = (v: NonNullable<ReturnType<typeof view>>): readonly number[] => (stage.unsaid ? [] : rivals(v));

  function tell(): void {
    const v = view();
    if (!v || !laneFor()) return;
    const it = say(draft, v);
    if ('send' in it) {
      said = draft;
      change({ ...draft, word: '', stepped: null });
      knows.clue = true;
      studio.send(it.send);
      return;
    }
    studio.play('bump', 'colour');
    uncounted = numberOf(draft) === null;
    if (it.why === 'turn') { shaken.tell = 1; stage.nudge(); return; }
    // What is missing shakes, and nothing else
    if (it.why === 'number') shaken.number = 1;
    else shaken.field = 1;
    if (it.why === 'board') { stage.shake(it.card); glowing = { card: it.card, t: 0 }; note = { text: 'Bu kelime tahtada.', t: 0 }; }
    field.focus();
  }
  const field = fieldOf({
    keeps: (raw) => (refusing > 0 || second(raw) ? draft.word : typed(raw)),
    changed: (word, raw) => {
      const number = digit(raw);
      if (refusing > 0) {
        // The number of "anatomi 2" comes after its space: it goes to the plate, and may be said at once
        if (number !== null) { draft = { ...draft, stepped: number }; numbered = true; studio.play('press', 'colour'); }
        return;
      }
      // One word: the space is not taken, nor what runs on after it
      if (second(raw)) { refusing = TIMES.refuse; numbered = false; shaken.field = 1; note = { text: 'Tek kelime.', t: 0 }; studio.play('bump', 'colour'); return; }
      draft = { ...draft, word, ...(number !== null && { stepped: number }) };
      if (number !== null) studio.play('press', 'colour');
      if (word) knows.clue = true;
    },
    key: () => { if (!laneFor()) return false; stir(); rise = Math.max(rise, 0.01); layField(); return true; },
    enter: () => { if (!refusing || numbered) tell(); },
    touched: stir,
  });
  function layField(): void {
    const v = view();
    const y = floorOf(smooth(rise));
    field.place(v && !v.over && rise > 0 ? { ...FIELD, x: FIELD.x + sway('field'), y: FIELD.y + y } : null);
  }
  const sway = (what: keyof typeof shaken): number => (shaken[what] ? Math.sin(stage.time * 46) * 6 * shaken[what] : 0);

  function under(at: Point): string | null {
    const v = view();
    if (!v) return null;
    if (v.over) return onAgain(studio, at) ? 'again' : pokeAt(studio, at);
    if (warns && inside(STRIP, at)) return 'warning';
    if (tied(v)) {
      const top = stage.boothAt(studio.client(), v.you.team!);
      const i = POSE_MOODS.findIndex((_, k) => inside(poseTile(top, k), at));
      if (i >= 0) return `pose:${i}`;
    } else if (rise === 1) for (const [what, rect] of [['less', LESS], ['more', MORE], ['tell', TELL]] as readonly [string, Rect][]) if (inside(rect, at)) return what;
    const card = cardOf(at);
    if (card === null) return inside(DESK, at) && rise > 0 ? null : pokeAt(studio, at);
    return waits(v).includes(card) ? `rival:${card}` : own(v, card) ? `card:${card}` : null;
  }
  const at = (what: string | null, kind: string): number | null => (what?.startsWith(`${kind}:`) ? Number(what.slice(kind.length + 1)) : null);

  return {
    watch(is) {
      const v = view();
      if (!v) { if (game) { forget(); game = ''; } return; }
      const now = v.words.join();
      seen = is;
      // The key is new to us: another game, or a microphone we have just taken. The lane is there from the first moment
      if (now !== game) { forget(); game = now; warns = !v.over; rise = laneFor() ? 1 : 0; }
      if (v.over && (draft !== BLANK || warns)) { change(BLANK); warns = false; }
      if (!is) { held = null; field.place(null); }
      else layField();
    },
    move(p) {
      over = p ? under(p) : null;
      if (held && at(over, 'rival') !== held.card) held = null;
    },
    down(p, button) {
      const v = view();
      if (!v || button === 2) return;
      over = under(p);
      stir();
      const card = at(over, 'card');
      const pose = at(over, 'pose');
      const rival = at(over, 'rival');
      if (over === 'again') { studio.play('press', 'colour'); studio.again(); }
      else if (card !== null) { change(mark(draft, v, card)); knows.clue = true; studio.play('press', 'colour'); }
      else if (over === 'less' || over === 'more') { change(step(draft, over === 'more' ? 1 : -1)); studio.play('press', 'colour'); }
      else if (over === 'tell') tell();
      else if (pose !== null) { if (pose !== (wanted ?? v.pose)) { wanted = pose; knows.faces += 1; studio.play('press', 'colour'); studio.send({ t: 'pose', pose }); } }
      else if (rival !== null) held = { card: rival, t: 0 };
      else if (over && over !== 'warning') poke(studio, over);
    },
    up() {
      // A click is not enough here: the hand shows what is
      if (held && held.t < SHOW.hold) idle = 99;
      held = null;
    },
    tick(dt) {
      const v = view();
      if (!v) return;
      // A mark stays until its card has turned here
      const fell = stage.unsaid ? draft : fallen(draft, v);
      if (fell !== draft) change(fell);
      if (wanted !== null && v.pose === wanted) wanted = null;
      if (said && !speaks(v)) said = null;
      refusing = Math.max(0, refusing - dt);
      uncounted &&= numberOf(draft) === null;
      for (const k of ['field', 'number', 'tell'] as const) shaken[k] = Math.max(0, shaken[k] - dt / TIMES.shake);
      if (glowing && (glowing.t += dt) > TIMES.glow) glowing = null;
      if (note && (note.t += dt) > TIMES.note) note = null;
      if (stage.rising) return;
      coloured += dt;
      // It comes up when the walk and its card have been seen, or with the first letter. While a card has not said, neither
      // the lane nor our blind moves: which way they went would say it
      if (!stage.unsaid) {
        const up = laneFor() && (rise > 0 || !stage.busy);
        rise = Math.min(1, Math.max(0, rise + ((up ? 1 : -1) * dt) / TIMES.slide));
        lift = Math.min(1, Math.max(0, lift + ((tied(v) ? 1 : -1) * dt) / TIMES.lift));
      }

      if (speaks(v) && !v.over && !stage.busy) {
        if (awake === null) { awake = 0; studio.play('lamp', 'colour'); }
        awake += dt;
        if (hint !== null && (hint += dt) > 3 * TIMES.tap) { hint = null; knows.clue = true; }
        else if (hint === null && !knows.clue && awake > TIMES.hint && idle > TIMES.hint) hint = 0;
      } else {
        // That was our first turn, whatever came of it
        if (awake !== null) knows.clue = true;
        awake = hint = null;
      }
      idle += dt;
      if (!held) return;
      held.t += dt;
      if (held.t < SHOW.hold) return;
      const { card } = held;
      held = null;
      knows.rival = true;
      studio.send({ t: 'rival', card });
    },
    marks(): Marks {
      const v = view();
      if (!v) return { over: null, held: null, may: false };
      const card = at(over, 'card') ?? at(over, 'rival');
      const waiting = waits(v);
      const shows = demo(waiting);
      const taps = tapped();
      return {
        over: card,
        held: held ? { on: held.card, fill: Math.min(1, Math.max(0, (held.t - SHOW.ring) / (SHOW.hold - SHOW.ring))), ready: true }
          : shows ? { on: shows.card, fill: Math.min(1, Math.max(0, (shows.beat - 0.2) / 0.55)), ready: true } : null,
        may: true,
        ...(warns && !v.over && { under: warning }),
        ...(v.you.team && lift > 0 && { stands: { team: v.you.team, lift: smooth(lift), pose: wanted ?? v.pose ?? 0 } }),
        face: (ctx, i, word, where, look) => {
          const since = (stage.real - (starred.get(i) ?? Infinity)) / TIMES.star;
          // The rival's cards breathe in its colour; the word we have just typed stands out for a moment
          const calls = waiting.includes(i) ? { call: 0.6 + 0.4 * Math.sin(stage.time * 3.4), tint: TINT[sideOf(v.rival!)] } : glowing?.card === i ? { call: 1 - glowing.t / TIMES.glow } : {};
          keyCard(ctx, word, where, v.cards[i] ?? null, { ...look, ...calls }, {
            // Over the board like a light that goes on, from the left
            shown: easeOut((coloured - (i % 5) * TIMES.wave - Math.floor(i / 5) * TIMES.wave) / TIMES.colour),
            marked: draft.marks.includes(i) ? Math.max(0.01, easeOut(since) + 0.3 * Math.sin(Math.PI * Math.min(1, Math.max(0, since)))) : 0,
            ghost: taps.includes(i) ? 1 : 0,
          });
        },
      };
    },
    draw(ctx: Ctx) {
      const c = studio.client();
      const v = view();
      if (!v || v.over) return;
      const team = v.you.team!;
      const booth = stage.boothAt(c, team);
      if (!stage.rising) postures(ctx, figure(person(c, c.me), c.me, team), booth, POSE_MOODS, wanted ?? v.pose ?? 0, at(over, 'pose'), smooth(lift));
      // Said where they are chosen, until it has been done twice
      if (!stage.rising && lift >= 1 && knows.faces < 2) slip(ctx, booth.x, booth.y + 192, 'Kart açılınca', 'seni görürler.');
      if (rise > 0) {
        ctx.save();
        ctx.translate(0, floorOf(smooth(rise)));
        const taps = tapped();
        lane(ctx, {
          tint: TINT[sideOf(team)], number: taps.length ? taps.length : numberOf(draft), ghost: taps.length > 0, awake: awake !== null, flash: awake === null ? 0 : Math.max(0, 1 - awake / TIMES.flash),
          sand: speaks(v) ? stage.sandFor(team) : null,
          ready: !stage.unsaid && 'send' in say(draft, v), calls: uncounted && numberOf(draft) === null && !taps.length, time: stage.time, over: over === 'less' || over === 'more' || over === 'tell' ? over : null,
          shakes: { field: sway('field'), number: sway('number'), tell: sway('tell') },
        });
        if (note) slip(ctx, FIELD.x + FIELD.w / 2, DESK.y - 17, note.text);
        ctx.restore();
      }
      if (!stage.rising) hand(ctx);
    },
    get points() {
      return over !== null;
    },
    refused(message: ClientMessage) {
      if (message.t === 'pose') wanted = null;
      else if (message.t === 'rival') { stage.shake(message.card); studio.play('bump', 'colour'); }
      else if (message.t === 'clue') {
        // Whatever has been typed since is newer
        if (said && !draft.word) change({ ...said, marks: draft.marks });
        said = null;
        shaken.field = 1;
        studio.play('bump', 'colour');
      }
    },
  };

  /** Two words of ours, one from each end of the board. */
  function lesson(): readonly number[] {
    const v = view();
    const ours = v ? v.words.flatMap((_, i) => (own(v, i) ? [i] : [])) : [];
    return ours.length > 1 ? [ours[0]!, ours[Math.floor(ours.length / 2)]!] : ours;
  }
  /** Those the hand has already tapped. */
  function tapped(): readonly number[] {
    return hint === null ? [] : lesson().filter((_, k) => hint! > (k + 0.45) * TIMES.tap);
  }
  /** Shown and not said: the rival's card is held, not clicked. */
  function demo(waiting: readonly number[]): { card: number; beat: number } | null {
    if (knows.rival || held || !waiting.length || stage.busy || idle < 3) return null;
    return { card: waiting[0]!, beat: (stage.time * 0.42) % 1 };
  }
  function hand(ctx: Ctx): void {
    const v = view()!;
    const shows = demo(waits(v));
    if (shows) {
      const to = stage.spot(shows.card);
      glove(ctx, to.x + 44, to.y + 30, shows.beat > 0.2 && shows.beat < 0.8 ? 1 : 0, 0.95);
      return;
    }
    if (hint === null) return;
    const stops: Point[] = [...lesson().map((i) => { const s = stage.spot(i); return { x: s.x + 44, y: s.y + 30 }; }), { x: FIELD.x + 150, y: FIELD.y + 2 }];
    const k = Math.min(stops.length - 1, Math.floor(hint / TIMES.tap));
    const beat = hint / TIMES.tap - k;
    const to = stops[k]!;
    const from = stops[k - 1] ?? to;
    const s = smooth(beat / 0.35);
    glove(ctx, from.x + (to.x - from.x) * s, from.y + (to.y - from.y) * s, beat > 0.42 && beat < 0.62 ? 1 : 0, 0.95 * Math.min(1, hint / 0.2, (3 * TIMES.tap - hint) / 0.2));
  }
}

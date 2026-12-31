import { describe, expect, it } from 'vitest';
import type { ClientMessage } from '../word-game/protocol';
import { SHOW } from '../yarisma/config';
import { FIELD, LESS, MORE, TELL, poseTile } from './booth-art';
import { createBooth } from './booth';
import { createDesk } from './desk';
import { BLANK, digit, mark, numberOf, own, rivals, say, second, step, typed } from './draft';
import type { FieldOptions } from './field';
import type { Studio } from './hands';
import { asked, fallsBack, mostAimed, verdictOn } from './model';
import { BELL, CAT_LASTS, createStage } from './stage';
import { game, room, type Seat } from './testing';

const middle = (r: { x: number; y: number; w: number; h: number }) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const DRAFT = 'GİZLİSÖZ';

/** The screen of one person: their stage, their booth, and a field that is no more than its text. */
function screen(r: ReturnType<typeof room>, seat: Seat) {
  const sent: ClientMessage[] = [];
  const sounds: string[] = [];
  const stage = createStage((name) => sounds.push(name));
  const studio: Studio = {
    client: () => seat.client, stage, now: r.now, play: (name) => sounds.push(name), again: () => {},
    send: (m) => { sent.push(m); const [c, happened] = asked(seat.client, m, r.now()); seat.client = c; stage.hear(c, happened, r.now()); r.say(seat, m, 50); },
  };
  const field = { text: '', shown: false, x: 0, options: null as unknown as Omit<FieldOptions, 'window'> };
  const booth = createBooth(studio, (options) => { field.options = options; return { place: (at) => { field.shown = at !== null; field.x = at?.x ?? 0; }, write: (t) => { field.text = t; }, focus: () => {} }; });
  const desk = createDesk(studio);
  const run = (seconds: number): void => {
    for (let k = 0; k < seconds * 20; k++) { stage.hear(seat.client, seat.take(), r.now()); booth.watch(true); booth.tick(0.05); stage.tick(0.05, seat.client, r.now()); }
  };
  return {
    seat, stage, booth, desk, field, sent, sounds, run,
    /** As a keyboard does it: the page is asked first, then the letters stand in the field. */
    type(text: string) { if (field.options.key()) { const raw = field.text + text; field.text = field.options.keeps(raw); field.options.changed(field.text, raw); } },
    enter() { if (field.options.key()) field.options.enter(); },
    press(at: { x: number; y: number }) { booth.move(at); booth.down(at, 0); booth.up(at); },
    card(i: number) { const { x, y } = stage.spot(i); this.press({ x, y: y + 30 }); },
  };
}
function narrators() {
  const g = game();
  const [on, off] = [screen(g, g.on.teller), screen(g, g.off.teller)];
  for (const s of [on, off]) s.run(4);
  return { ...g, mine: on, theirs: off };
}
const ours = (s: ReturnType<typeof screen>): number[] => { const v = s.seat.client.view!; return v.words.flatMap((_, i) => (own(v, i) ? [i] : [])); };

describe('the draft', () => {
  it('takes letters in Turkish capitals, and no space and no digit', () => {
    expect([typed('ılık'), typed('iki söz 3'), typed('kar-topu'), typed('ru^zga^r'), typed('ab😀c'), typed('x'.repeat(40))]).toEqual(['ILIK', 'İKİSÖZ', 'KAR-TOPU', 'RÛZGÂR', 'ABC', 'X'.repeat(24)]);
  });
  it('marks only our own closed cards, and the number follows them until it is stepped', () => {
    const v = game().on.teller.client.view!;
    const [a, b, c] = v.words.flatMap((_, i) => (own(v, i) ? [i] : [])) as [number, number, number];
    const theirs = v.cards.findIndex((o) => o !== v.you.team);
    expect(mark(BLANK, v, theirs)).toBe(BLANK);
    let d = mark(mark(BLANK, v, a), v, b);
    expect([numberOf(BLANK), numberOf(d)]).toEqual([null, 2]);
    d = step(d, 1);
    expect(numberOf(d)).toBe(3);
    expect(numberOf(mark(d, v, a))).toBe(1);
    expect(numberOf(mark(d, v, c))).toBe(3);
    let n = step(BLANK, -1);
    expect(numberOf(n)).toBe(1);
    for (let i = 0; i < 12; i++) n = step(n, 1);
    expect(numberOf(n)).toBe(9);
  });
  it('knows what cannot be said, and why', () => {
    const { on, off } = game();
    const v = on.teller.client.view!;
    const d = { ...BLANK, stepped: 2 };
    expect(say({ ...d, word: 'KAR-' }, v)).toEqual({ why: 'word' });
    expect(say(d, v)).toEqual({ why: 'word' });
    expect(say({ ...BLANK, word: 'KIŞLIK' }, v)).toEqual({ why: 'number' });
    expect(say({ ...d, word: v.words[7]!.toLocaleUpperCase('tr') }, v)).toEqual({ why: 'board', card: 7 });
    expect(say({ ...d, word: 'KIŞLIK' }, v)).toEqual({ send: { t: 'clue', word: 'KIŞLIK', number: 2 } });
    expect(say({ ...d, word: 'KIŞLIK' }, off.teller.client.view!)).toEqual({ why: 'turn' });
  });
});

describe('the booth', () => {
  it('a clue: marks, a word, Enter; it can be prepared while the others play', () => {
    const { mine, theirs, on } = narrators();
    const [a, b] = ours(mine) as [number, number];
    mine.card(a); mine.card(b);
    mine.type('kışlık');
    const other = ours(theirs)[0]!;
    theirs.card(other);
    theirs.type('bahar');
    theirs.enter();
    expect([mine.sent, theirs.sent]).toEqual([[], []]);
    mine.enter();
    expect(mine.sent).toEqual([{ t: 'clue', word: 'KIŞLIK', number: 2 }]);
    expect([mine.field.text, theirs.field.text]).toEqual(['', 'BAHAR']);
    expect(on.desks[0]!.client.view!.clue).toEqual({ word: 'KIŞLIK', number: 2 });
  });
  it('a word that lies on the board, an empty field and no number send nothing', () => {
    const { mine } = narrators();
    mine.enter();
    mine.type(mine.seat.client.view!.words[3]!);
    mine.enter();
    mine.field.text = '';
    mine.type('kışlık');
    mine.press(middle(TELL));
    expect(mine.sent).toEqual([]);
    expect(mine.sounds.filter((s) => s === 'bump')).toHaveLength(3);
    mine.press(middle(MORE)); mine.press(middle(MORE)); mine.press(middle(LESS));
    mine.press(middle(TELL));
    expect(mine.sent).toEqual([{ t: 'clue', word: 'KIŞLIK', number: 1 }]);
  });
  it('a mark falls when its card opens, and the number with it', () => {
    const { mine, on, say: tell } = narrators();
    const [a, b] = ours(mine) as [number, number];
    mine.card(a); mine.card(b);
    mine.type('kışlık'); mine.enter();
    for (const s of on.desks) tell(s, { t: 'dart', on: a });
    tell(on.desks[0]!, { t: 'open', card: a });
    tell(on.desks[0]!, { t: 'dart', on: 'bell' }); tell(on.desks[1]!, { t: 'dart', on: 'bell' }); tell(on.desks[0]!, { t: 'pass' });
    mine.run(6);
    mine.type('yeni'); mine.enter();
    // Not our turn, so it waits; b alone is still marked
    expect(mine.sent).toHaveLength(1);
    mine.card(b);
    mine.card(b);
    expect(mine.field.text).toBe('YENİ');
  });
  it('while our own team guesses there is no lane, only a way to stand', () => {
    const { mine, off } = narrators();
    mine.card(ours(mine)[0]!);
    mine.type('kışlık'); mine.enter();
    mine.run(3);
    expect(mine.field.shown).toBe(false);
    mine.type('fısıltı'); mine.enter();
    mine.press(middle(TELL));
    expect(mine.sent).toHaveLength(1);
    const top = mine.stage.boothAt(mine.seat.client, mine.seat.client.view!.you.team!);
    for (const s of off.desks) s.heard.splice(0);
    mine.press(middle(poseTile(top, 2)));
    expect(mine.sent.at(-1)).toEqual({ t: 'pose', pose: 2 });
    expect(mine.booth.marks().stands).toMatchObject({ pose: 2 });
    expect(off.desks.flatMap((s) => s.heard)).toEqual([]);
  });
  it('the cards of the imaginary rival are held, not clicked', () => {
    const r = room(2);
    const [teller, desk] = r.seats as [Seat, Seat];
    for (const s of r.seats) r.say(s, { t: 'seat', to: 'blue' });
    r.say(teller, { t: 'mic', team: 'blue' });
    r.say(teller, { t: 'start' });
    const s = screen(r, teller);
    s.run(4);
    s.card(ours(s)[0]!); s.type('kışlık'); s.enter();
    const none = teller.client.view!.cards.indexOf('none');
    r.say(desk, { t: 'dart', on: none });
    r.say(desk, { t: 'open', card: none });
    s.run(4);
    const [card] = rivals(teller.client.view!) as [number];
    expect(teller.client.view!.phase).toBe('rival');
    s.card(card);
    expect(s.sent.at(-1)!.t).toBe('clue');
    const at = { x: s.stage.spot(card).x, y: s.stage.spot(card).y + 30 };
    s.booth.move(at); s.booth.down(at, 0); s.run(SHOW.hold + 0.1);
    expect(s.sent.at(-1)).toEqual({ t: 'rival', card });
    expect(teller.client.view!.opens).toHaveLength(2);
  });
});

describe('nothing of the key stays, and nothing of the draft leaves', () => {
  it('marks and letters are no messages, and others hear nothing of them', () => {
    const { mine, theirs, all } = narrators();
    for (const s of all) s.heard.splice(0);
    for (const s of [mine, theirs]) { for (const i of ours(s)) s.card(i); s.type(DRAFT); }
    expect([...mine.sent, ...theirs.sent]).toEqual([]);
    expect(all.flatMap((s) => s.heard)).toEqual([]);
  });
  it('a guesser has no other cards than everybody, nor has a narrator who has lost the line', () => {
    const g = narrators();
    const { mine, host, now } = g;
    for (const i of ours(mine).slice(0, 3)) mine.card(i);
    mine.type(DRAFT);
    expect(mine.booth.marks().face).toBeDefined();
    expect(screen(g, g.on.desks[0]!).booth.marks().face).toBeUndefined();
    host.close(mine.seat, now());
    const { view } = mine.seat.client;
    // What the room sends to whoever comes back: an owl, without the key
    mine.seat.client = { ...mine.seat.client, view: { ...view!, you: { ...view!.you, role: 'owl' }, cards: view!.cards.map(() => null), pose: null } };
    mine.booth.watch(true);
    expect(mine.booth.marks()).toEqual({ over: null, held: null, may: false });
    expect([mine.field.text, mine.field.shown]).toEqual(['', false]);
    mine.type('A'); mine.enter();
    expect(mine.sent).toEqual([]);
    // And if they take a microphone again they begin with nothing
    mine.seat.client = { ...mine.seat.client, view };
    mine.run(1);
    mine.type('b');
    expect(mine.field.text).toBe('B');
  });
  it('the next game begins with nothing of this one', () => {
    const { mine } = narrators();
    for (const i of ours(mine).slice(0, 4)) mine.card(i);
    mine.type(DRAFT);
    const { client } = mine.seat;
    mine.seat.client = { ...client, view: { ...client.view!, words: [...client.view!.words].reverse(), cards: [...client.view!.cards].reverse() } };
    mine.booth.watch(true);
    // The lane is there from the first moment, and empty
    expect([mine.field.text, mine.field.shown]).toEqual(['', true]);
    mine.type('söz'); mine.enter();
    // No mark is left, so there is no number
    expect(mine.sent).toEqual([]);
  });
  it('the field lies on the lane', () => expect(FIELD.x + FIELD.w).toBeLessThan(LESS.x));
});

describe('what the field will not take', () => {
  it('a space begins a second word, and a digit is a number for the plate', () => {
    expect([second('iki söz'), second('söz '), second('söz')]).toEqual([true, true, false]);
    expect([digit('kedi'), digit('kedi2'), digit('2kedi3'), digit('kedi0')]).toEqual([null, 2, 3, null]);
  });
  it('after a space nothing is taken for a moment, not even Enter', () => {
    const { mine } = narrators();
    mine.card(ours(mine)[0]!);
    mine.type('iki'); mine.type(' '); mine.type('kel'); mine.enter();
    expect([mine.field.text, mine.sent]).toEqual(['İKİ', []]);
    mine.run(1);
    mine.type('z');
    expect(mine.field.text).toBe('İKİZ');
  });
  it('a number after a space still goes to the plate, and Enter says both', () => {
    const { mine } = narrators();
    mine.type('anatomi'); mine.type(' '); mine.type('2'); mine.enter();
    expect(mine.sent).toEqual([{ t: 'clue', word: 'ANATOMİ', number: 2 }]);
  });
  it('and so does the pair pasted at once', () => {
    const { mine } = narrators();
    mine.type('anatomi 2'); mine.enter();
    expect(mine.sent).toEqual([{ t: 'clue', word: 'ANATOMİ', number: 2 }]);
  });
  it('two words pasted at once are not taken at all', () => {
    const { mine } = narrators();
    mine.type('iki kelime');
    expect(mine.field.text).toBe('');
  });
  it('a typed digit goes to the number plate and not into the word', () => {
    const { mine } = narrators();
    mine.type('kışlık'); mine.type('3'); mine.enter();
    expect(mine.sent).toEqual([{ t: 'clue', word: 'KIŞLIK', number: 3 }]);
  });
  it('where only the number is missing the field does not shake', () => {
    const { mine } = narrators();
    mine.type('kışlık'); mine.enter();
    mine.run(0.1);
    expect(mine.field.x).toBe(FIELD.x);
    mine.type(''); 
    const { mine: other } = narrators();
    other.enter(); other.run(0.1);
    expect(other.field.x).not.toBe(FIELD.x);
  });
});

describe('what the announcer says after a wrong card', () => {
  it('depends on where one sits', () => {
    const at = (role: 'guesser' | 'narrator' | 'owl', team: 'blue' | 'red' | null) => ({ id: 1, role, team, here: true });
    const wrong = { team: 'blue' as const, owner: 'red' as const, alone: false };
    expect(verdictOn(wrong, at('guesser', 'blue'))).toEqual({ lines: 'theirs', team: 'blue' });
    expect(verdictOn(wrong, at('narrator', 'red'))).toEqual({ lines: 'gift', team: 'red' });
    expect(verdictOn(wrong, at('owl', null)).lines).toBe('owls');
    expect(verdictOn({ ...wrong, owner: 'none' }, at('guesser', 'red')).lines).toBe('none');
    expect(verdictOn({ ...wrong, alone: true }, at('guesser', 'blue')).lines).toBe('alone');
    expect(verdictOn({ ...wrong, alone: true }, at('guesser', 'red')).lines).toBe('gift');
  });
});

describe('the cat before the first words', () => {
  it('is shown to a guesser once a tab, and holds the words back for it', () => {
    const g = game();
    const desk = screen(g, g.on.desks[0]!);
    const lasts = (s: ReturnType<typeof screen>): number => {
      let seconds = 0;
      do { s.run(0.1); seconds += 0.1; } while (s.stage.rising);
      return seconds;
    };
    const first = lasts(desk);
    expect(first).toBeGreaterThan(SHOW.arrive.end + CAT_LASTS - 0.15);
    expect(desk.sounds.filter((n) => n === 'meow')).toHaveLength(1);
    desk.stage.begin(desk.seat.client);
    expect(lasts(desk)).toBeLessThan(SHOW.arrive.end + 0.25);
  });
  it('is not shown to a narrator, who has it on the key', () => {
    const g = game();
    const s = screen(g, g.on.teller);
    s.run(SHOW.arrive.end + 0.2);
    expect(s.stage.rising).toBe(false);
    expect(s.sounds).not.toContain('meow');
  });
});

describe('nothing is told before the card turns', () => {
  it('neither our marks nor the glow of the rival', () => {
    const r = room(2);
    const [teller, desk] = r.seats as [Seat, Seat];
    for (const s of r.seats) r.say(s, { t: 'seat', to: 'blue' });
    r.say(teller, { t: 'mic', team: 'blue' });
    r.say(teller, { t: 'start' });
    const s = screen(r, teller);
    s.run(4);
    s.card(ours(s)[0]!); s.type('kışlık'); s.enter();
    s.run(4);
    const none = teller.client.view!.cards.indexOf('none');
    r.say(desk, { t: 'dart', on: none });
    r.say(desk, { t: 'open', card: none });
    // The room has said it, the card has not turned
    s.stage.hear(teller.client, teller.take(), r.now()); s.booth.tick(0.05);
    expect([s.stage.unsaid, teller.client.view!.phase]).toEqual([true, 'rival']);
    const [card] = rivals(teller.client.view!) as [number];
    const at = { x: s.stage.spot(card).x, y: s.stage.spot(card).y + 30 };
    s.booth.move(at);
    expect(s.booth.marks().over).toBeNull();
    s.run(4);
    s.booth.move(at);
    expect(s.booth.marks().over).toBe(card);
  });
});

describe('the bell under a hand that stays', () => {
  /** As the screen runs it while a guesser holds the bell. */
  function holds(s: ReturnType<typeof screen>, now: () => number, seconds: number): void {
    const at = { x: BELL.x, y: BELL.y };
    s.desk.tick(0);
    s.desk.move(at); s.desk.down(at, 0);
    for (let k = 0; k < seconds * 20; k++) { s.stage.hear(s.seat.client, s.seat.take(), now()); s.desk.tick(0.05); s.stage.tick(0.05, s.seat.client, now()); }
  }
  function guessing() {
    const g = game();
    g.say(g.on.teller, { t: 'clue', word: 'KIŞ', number: 2 });
    const mine = g.card(g.on.teller.client.view!.you.team!);
    const [a, b] = g.on.desks as [Seat, Seat];
    const [one, two] = [screen(g, a), screen(g, b)];
    const open = (): void => { g.say(a, { t: 'dart', on: mine }); g.say(b, { t: 'dart', on: mine }); g.say(a, { t: 'open', card: mine }); for (const s of [one, two]) s.run(4); };
    for (const s of [one, two]) s.run(4);
    return { ...g, one, two, open, mine };
  }
  it('stands dull until a guess: a press sends nothing', () => {
    const { one, now } = guessing();
    holds(one, now, SHOW.hold + 0.2);
    expect(one.sent).toEqual([]);
  });
  it('throws our dart, and passes once there are enough', () => {
    const { one, two, open, now } = guessing();
    open();
    holds(one, now, SHOW.hold + 0.2);
    one.desk.up({ x: BELL.x, y: BELL.y });
    expect(one.sent).toEqual([{ t: 'dart', on: 'bell' }]);
    two.run(1);
    holds(two, now, SHOW.hold + 0.2);
    expect(two.sent).toEqual([{ t: 'dart', on: 'bell' }, { t: 'pass' }]);
    expect(two.seat.client.view!.phase).not.toBe('guess');
  });
  it('a click on a ready bell takes nothing back: it wants a hand that stays', () => {
    const { one, two, open, say } = guessing();
    open();
    say(two.seat, { t: 'dart', on: 'bell' });
    one.run(1);
    const at = { x: BELL.x, y: BELL.y };
    const click = (): void => { one.desk.tick(0); one.desk.move(at); one.desk.down(at, 0); one.desk.up(at); };
    click();
    one.run(1);
    click();
    expect(one.sent).toEqual([{ t: 'dart', on: 'bell' }]);
  });
  it('the ring goes as far as the darts there are, and back', () => {
    expect([0.2, 0.5, 0.8, 1.2, 2].map((f) => Math.round(fallsBack(f, 0.5) * 100) / 100)).toEqual([0.2, 0.5, 0.5, 0.08, 0]);
  });
  it('points out where the darts are', () => {
    const { one, mine, say, on } = guessing();
    expect(mostAimed(one.seat.client)).toEqual([]);
    say(on.desks[1]!, { t: 'dart', on: mine });
    one.run(1);
    say(on.desks[0]!, { t: 'dart', on: 'bell' });
    one.run(1);
    expect(mostAimed(one.seat.client)).toEqual([mine]);
  });
});

describe('the only guesser', () => {
  function duo() {
    const r = room(2);
    const [teller, one] = r.seats as [Seat, Seat];
    for (const s of [teller, one]) r.say(s, { t: 'seat', to: 'blue' });
    r.say(teller, { t: 'mic', team: 'blue' });
    r.say(teller, { t: 'start' });
    const s = screen(r, one);
    s.run(5);
    r.wait(5000);
    r.say(teller, { t: 'clue', word: 'KIŞ', number: 2 });
    s.run(3);
    const key = teller.client.view!.cards;
    const of = (owner: string): number[] => key.flatMap((o, i) => (o === owner ? [i] : []));
    const at = (i: number) => { const { x, y } = s.stage.spot(i); return { x, y: y + 30 }; };
    const click = (where: { x: number; y: number }, button = 0): void => { s.desk.move(where); s.desk.down(where, button); s.desk.up(where); };
    return { ...s, of, at, click, view: () => one.client.view! };
  }
  it('guesses by pressing: the dart and the opening in one, no walk, and the next word at once after it has turned', () => {
    const d = duo();
    const [a, b] = d.of('blue') as [number, number];
    d.click(d.at(a));
    expect(d.sent).toEqual([{ t: 'dart', on: a }, { t: 'open', card: a }]);
    expect(d.view().opens.map((o) => [o.card, o.alone])).toEqual([[a, false]]);
    // A press while the answer is on its way, or while the card turns, is none
    d.click(d.at(a));
    expect(d.sent).toHaveLength(2);
    d.run(0.1);
    d.click(d.at(b));
    expect(d.view().opens).toHaveLength(1);
    d.run(3);
    d.click(d.at(b));
    expect(d.view().opens.map((o) => o.card)).toEqual([a, b]);
  });
  it('takes it back by letting go elsewhere, and a hand that stays does it as well', () => {
    const d = duo();
    const [a] = d.of('blue') as [number];
    d.desk.move(d.at(a));
    d.desk.down(d.at(a), 0);
    d.desk.move({ x: 586, y: 690 });
    d.desk.up({ x: 586, y: 690 });
    expect(d.sent).toEqual([]);
    d.desk.tick(0.05);
    d.desk.move(d.at(a));
    d.desk.down(d.at(a), 0);
    for (let t = 0; t < SHOW.hold + 0.1; t += 0.05) d.desk.tick(0.05);
    d.desk.up(d.at(a));
    expect(d.view().opens.map((o) => o.card)).toEqual([a]);
  });
  it('marks with the other button, and a guess elsewhere takes one of the marks when no dart is left', () => {
    const d = duo();
    const words = d.of('none');
    for (const i of words.slice(0, 3)) d.click(d.at(i), 2);
    expect(d.view().darts.map((x) => x.on)).toEqual(words.slice(0, 3));
    expect(d.view().opens).toEqual([]);
    d.click(d.at(words[0]!), 2);
    expect(d.view().darts).toHaveLength(2);
    d.click(d.at(words[0]!), 2);
    const [a] = d.of('blue') as [number];
    d.click(d.at(a));
    expect(d.view().opens.map((o) => o.card)).toEqual([a]);
  });
  it('passes with one press on the bell, not before the first word', () => {
    const d = duo();
    d.run(2);
    d.click(BELL);
    expect(d.sent).toEqual([]);
    d.click(d.at(d.of('blue')[0]!));
    d.run(5);
    d.click(BELL);
    expect(d.view().phase).toBe('rival');
  });
});

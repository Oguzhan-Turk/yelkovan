import { describe, expect, it } from 'vitest';
import { WORDS } from '../content/word-list';
import type { SoundMode } from '../meta/profile';
import type { SoundName } from '../ui/sound';
import type { Owner, Team } from '../word-game/rules';
import { createStage } from './stage';
import { room, type Seat } from './testing';
import { APART_MS, createVoice, type Play } from './voice';

/** A clock of the page that the test winds, and what has come out of the loudspeaker. */
function speaker(mode: SoundMode, clock: () => number) {
  const out: { name: SoundName; signal: boolean; at: number }[] = [];
  let due: { at: number; act: () => void }[] = [];
  const play = createVoice({ out: (name, signal) => out.push({ name, signal, at: clock() }), mode: () => mode, now: clock, later: (act, ms) => due.push({ at: clock() + ms, act }) });
  return {
    play, out,
    turn(): void {
      for (const d of due.filter((d) => d.at <= clock())) d.act();
      due = due.filter((d) => d.at > clock());
    },
    /** What one hears in this mode: in a meeting the signals alone. */
    heard: (): SoundName[] => out.splice(0).filter((s) => mode !== 'meeting' || s.signal).map((s) => s.name),
  };
}

describe('the half second between two signals', () => {
  let now = 0;
  const run = (ask: (play: Play, wait: (ms: number) => void) => void) => {
    now = 10_000;
    const s = speaker('meeting', () => now);
    const wait = (ms: number): void => { for (let t = 0; t < ms; t += 10) { now += 10; s.turn(); } };
    ask(s.play, wait);
    wait(2000);
    return s.out;
  };
  it('of two asked for at once only the more urgent sounds', () => {
    expect(run((play) => { play('arrived', 'start'); play('timeout', 'gong'); play('radio', 'clue'); }).map((s) => s.name)).toEqual(['timeout']);
  });
  it('one that matters less is dropped right after, one that matters more waits its turn', () => {
    const out = run((play, wait) => {
      play('radio', 'clue');
      wait(100);
      play('hour', 'turn');
      play('chain', 'tell');
    });
    expect(out.map((s) => s.name)).toEqual(['radio', 'chain']);
    expect(out[1]!.at - out[0]!.at).toBeGreaterThanOrEqual(APART_MS);
  });
  it('after it both sound as they come', () => {
    expect(run((play, wait) => { play('radio', 'clue'); wait(600); play('hour', 'turn'); }).map((s) => s.name)).toEqual(['radio', 'hour']);
  });
  it('colour is passed on and marked so', () => {
    expect(run((play) => play('meow', 'colour')).map((s) => [s.name, s.signal])).toEqual([['meow', false]]);
  });
  it('with everything on nothing is held back, and what is for meetings alone is not heard', () => {
    const s = speaker('on', () => 0);
    s.play('doors', 'colour');
    s.play('hour', 'meeting:start');
    s.play('radio', 'clue');
    s.play('timeout', 'gong');
    expect(s.out.map((x) => x.name)).toEqual(['doors', 'radio', 'timeout']);
  });
});

const STEP = 100;
/** A timed room with stages that hear and tick as the pages do, and speak through the meeting mode. */
function played(sizes: { blue: number; red: number; owls: number }) {
  const r = room(sizes.blue + sizes.red + sizes.owls);
  const blue = r.seats.slice(0, sizes.blue), red = r.seats.slice(sizes.blue, sizes.blue + sizes.red), owls = r.seats.slice(sizes.blue + sizes.red);
  for (const s of blue) r.say(s, { t: 'seat', to: 'blue' });
  for (const s of red) r.say(s, { t: 'seat', to: 'red' });
  for (const s of owls) r.say(s, { t: 'seat', to: 'owl' });
  r.say(blue[0]!, { t: 'mic', team: 'blue' });
  if (red.length) r.say(red[0]!, { t: 'mic', team: 'red' });
  r.say(blue[0]!, { t: 'pace', pace: 'fast' });
  const screens: { turn: () => void }[] = [];
  const watch = (seat: Seat) => {
    const s = speaker('meeting', r.now);
    const stage = createStage(s.play);
    seat.take();
    const send = seat.send.bind(seat);
    seat.send = (text) => { send(text); stage.hear(seat.client, seat.take(), r.now()); };
    screens.push({ turn: () => { if (seat.client.view) stage.tick(STEP / 1000, seat.client, r.now()); s.turn(); } });
    return s;
  };
  let spoke = r.now();
  const run = (ms: number): void => {
    for (let t = 0; t < ms; t += STEP) {
      // As pages do, so that nobody is taken for gone
      if (r.now() - spoke >= 5000) { spoke = r.now(); for (const s of r.seats) r.host.message(s, 'p', r.now()); }
      r.wait(STEP);
      for (const s of screens) s.turn();
    }
  };
  const view = () => blue[0]!.client.view!;
  const until = (done: () => boolean): void => { for (let i = 0; !done(); i++) { if (i > 2000) throw new Error('never'); run(STEP); } };
  const team = (t: Team) => (t === 'blue' ? blue : red);
  /** A closed card of this owner, as the narrators see it. */
  const card = (owner: Owner): number => view().words.map((_, i) => i).find((i) => blue[0]!.client.view!.cards[i] === owner && !view().opens.some((o) => o.card === i))!;
  const open = (t: Team, owner: Owner): void => {
    const on = card(owner);
    for (const s of team(t).slice(1)) r.say(s, { t: 'dart', on }, 0);
    r.say(team(t)[1]!, { t: 'open', card: on }, 0);
  };
  const clue = (t: Team): void => r.say(team(t)[0]!, { t: 'clue', word: WORDS.find((w) => !view().words.includes(w) && !w.includes(' '))! + 'LIK', number: 2 }, 0);
  return { r, blue, red, owls, watch, run, until, view, team, open, clue };
}

describe('a timed game heard in a meeting', () => {
  it('tells the narrator, the guesser and the owl each of their moments, once, and nothing else', () => {
    const g = played({ blue: 3, red: 3, owls: 1 });
    // Which team begins is known only once it has: both are watched
    const seats = { blue: g.blue.slice(0, 2).map(g.watch), red: g.red.slice(0, 2).map(g.watch) };
    const owl = g.watch(g.owls[0]!);
    g.r.say(g.blue[0]!, { t: 'start' });
    const us = g.view().turn, them: Team = us === 'blue' ? 'red' : 'blue';
    const [narrator, guesser] = seats[us] as [ReturnType<typeof speaker>, ReturnType<typeof speaker>];
    const heard = () => ({ narrator: narrator.heard(), guesser: guesser.heard(), owl: owl.heard() });
    g.run(12_000);
    expect(heard()).toEqual({ narrator: ['hour', 'chain'], guesser: ['hour'], owl: ['hour'] });
    // Our narrator thinks until the sand is nearly gone
    g.until(() => g.view().clock!.ends - g.r.now() < 2500);
    expect(heard()).toEqual({ narrator: ['arrived'], guesser: [], owl: [] });
    g.clue(us);
    g.run(5000);
    expect(heard()).toEqual({ narrator: [], guesser: ['radio'], owl: [] });
    // Our guessers let their time run out
    g.until(() => g.view().rung > 0);
    g.run(5000);
    expect(heard()).toEqual({ narrator: ['timeout'], guesser: ['arrived', 'timeout'], owl: [] });
    // Their turn: they open a card of nobody, and the move comes back to us
    g.clue(them);
    g.run(5000);
    g.open(them, 'none');
    g.run(8000);
    expect(heard()).toEqual({ narrator: ['chain'], guesser: ['hour'], owl: [] });
    g.clue(us);
    g.run(5000);
    expect(heard()).toEqual({ narrator: [], guesser: ['radio'], owl: [] });
    g.open(us, 'cat');
    g.run(10_000);
    expect(heard()).toEqual({ narrator: ['lose'], guesser: ['lose'], owl: ['hour'] });
  });

  it('says that a game has begun, to whoever was in the room', () => {
    const g = played({ blue: 3, red: 3, owls: 1 });
    const screens = [g.blue[0]!, g.red[0]!, g.blue[1]!, g.red[1]!, g.owls[0]!].map(g.watch);
    g.r.say(g.blue[0]!, { t: 'start' });
    g.run(12_000);
    const first = g.view().turn;
    // Everybody hears the start; whoever tells first hears that they are asked as well
    expect(screens.map((s) => s.heard())).toEqual([first === 'blue' ? ['hour', 'chain'] : ['hour'], first === 'red' ? ['hour', 'chain'] : ['hour'], ['hour'], ['hour'], ['hour']]);
  });

  it('asks the narrator for the imaginary rival, and tells their guessers that the move is back', () => {
    const g = played({ blue: 3, red: 0, owls: 0 });
    g.r.say(g.blue[0]!, { t: 'start' });
    const narrator = g.watch(g.blue[0]!);
    const guesser = g.watch(g.blue[1]!);
    g.run(10_000);
    expect([narrator.heard(), guesser.heard()]).toEqual([['chain'], []]);
    g.clue('blue');
    g.run(5000);
    g.open('blue', 'none');
    g.run(8000);
    expect(g.view().phase).toBe('rival');
    expect([narrator.heard(), guesser.heard()]).toEqual([['chain'], ['radio']]);
    const theirs = g.view().cards.findIndex((o, i) => o === 'red' && !g.view().opens.some((x) => x.card === i));
    g.r.say(g.blue[0]!, { t: 'rival', card: theirs }, 0);
    g.run(8000);
    expect([narrator.heard(), guesser.heard()]).toEqual([['chain'], ['hour']]);
  });
});

const SOURCES = import.meta.glob<string>(['./*.ts', '!./*.test.ts'], { query: '?raw', import: 'default', eager: true });
/** Every call of `play` in the studio's own files, with how many things it is given: the commas between its brackets. */
function calls(): { where: string; given: number }[] {
  return Object.entries(SOURCES).flatMap(([file, text]) => {
    const source = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, '')).replace(/(^|\s)\/\/.*$/gm, '$1');
    return [...source.matchAll(/\bplay\(/g)].map((call) => {
      let depth = 0, commas = 0, i = call.index + call[0].length;
      for (; i < source.length; i++) {
        const c = source[i]!;
        if (c === "'" || c === '`') i = source.indexOf(c, i + 1);
        else if ('([{'.includes(c)) depth++;
        else if (')]}'.includes(c)) { if (!depth) break; depth--; }
        else if (c === ',' && !depth) commas++;
      }
      return { where: `${file}:${source.slice(0, call.index).split('\n').length}`, given: source.slice(call.index + call[0].length, i).trim() ? commas + 1 : 0 };
    });
  });
}
const unsaid = (found: readonly { where: string; given: number }[]): string[] => found.filter((c) => c.given < 2).map((c) => c.where);

describe('a sound of the studio', () => {
  it('always says what it is in a meeting', () => {
    const all = calls();
    expect(all.length).toBeGreaterThan(60);
    expect(unsaid(all)).toEqual([]);
  });
});

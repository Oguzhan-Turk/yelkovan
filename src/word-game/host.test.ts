import { describe, expect, it } from 'vitest';
import { WORDS } from '../content/word-list';
import { createRng, pick } from '../engine/rng';
import { TEAM } from '../team/config';
import { WORD_GAME, WORD_ROOM } from './config';
import { CLOSE_CODE, WordHost, type Connection } from './host';
import { PING, PONG, WORD_PROTOCOL, decodeServer, type ServerMessage } from './protocol';
import type { WordRoom } from './room';
import { guessers, narrator, other, type Action, type Game, type Id, type Team } from './rules';
import { card, choose, scramble } from './testing';
import type { View } from './view';

/** One end of a line, and what a client makes of what it hears. */
class Line implements Connection {
  readonly heard: string[] = [];
  closed: string | null = null;
  id: Id = 0;
  key = '';
  view: View | null = null;
  send(text: string): void {
    if (this.closed) throw new Error('closed');
    this.heard.push(text);
    const m = decodeServer(text);
    if (m?.t === 'welcome') { this.id = m.id; this.key = m.key; }
    if (m?.t === 'game') this.view = m.view;
    if (m?.t === 'g') this.view = { ...this.view!, ...m.set };
  }
  close(code: number, reason: string): void { this.closed = `${code} ${reason}`; }
  get messages(): ServerMessage[] { return this.heard.flatMap((t) => decodeServer(t) ?? []); }
  last<T extends ServerMessage['t']>(t: T): Extract<ServerMessage, { t: T }> | undefined {
    return this.messages.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t).at(-1);
  }
}

/** Nothing of it can be changed in place any more: whoever tries throws. */
function freeze(value: unknown): void {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return;
  Object.freeze(value);
  Object.values(value).forEach(freeze);
}
/** A host with the seeds and keys it gave out. */
function hosting(seed = 1) {
  const seeds: number[] = [];
  const keys: string[] = [];
  const dice = createRng(seed);
  const number = (): number => { seeds.push(1e9 + Math.floor(dice() * 3e9)); return seeds.at(-1)!; };
  const host = new WordHost<Line>({
    list: WORDS, roll: createRng(seed + 1), seeds: () => ({ words: number(), key: [number(), number(), number(), number()] }),
    newKey: () => { keys.push(`secret-${seed}-${keys.length}-${Math.floor(dice() * 1e9)}`); return keys.at(-1)!; },
  }, 0);
  const inside = (host as unknown as { room: WordRoom }).room;
  return { host, seeds, keys, inside, game: (): Game | null => inside.game };
}
type Hosting = ReturnType<typeof hosting>;
const say = (h: Hosting, line: Line, message: object, now = 0): void => h.host.message(line, JSON.stringify(message), now);
/** Every line is somebody else's: two of one profile are one person, and take one chair. */
let profiles = 0;
const freshProfile = (): string => `abcdef${(++profiles).toString(16).padStart(26, '0')}`;
function enter(h: Hosting, key: string | null = null, now = 0): Line {
  const line = new Line();
  h.host.open(line, now);
  say(h, line, { t: 'hello', v: WORD_PROTOCOL, name: 'Biri', look: 'blue', key, who: freshProfile() }, now);
  return line;
}
/** People 1 and 2 (and 5 …) in blue, 3 and 4 (and 6 …) in red, with 1 and 3 at the microphones; the game has begun. */
function begun(people = 4, seed = 1): Hosting & { readonly lines: Line[]; readonly of: (id: Id) => Line } {
  const h = hosting(seed);
  const lines = Array.from({ length: people }, () => enter(h));
  lines.forEach((l, i) => say(h, l, { t: 'seat', to: [0, 1].includes(i) || (i > 3 && i % 2 === 0) ? 'blue' : 'red' }));
  say(h, lines[0]!, { t: 'mic', team: 'blue' });
  say(h, lines[2]!, { t: 'mic', team: 'red' });
  say(h, lines[0]!, { t: 'start' });
  expect(h.game()).not.toBeNull();
  return { ...h, lines, of: (id) => lines.find((l) => l.id === id)! };
}

describe('nobody learns what they must not', () => {
  /**
   * Two hosts hear the very same things. Before every step the second one gets the game of the first with all its secrets
   * changed, unless that step opens a card. Whoever does not tell has to hear the same from both, byte for byte.
   */
  it('through whole evenings of dice', () => {
    let compared = 0;
    let differed = 0;
    let games = 0;
    let walks = 0;
    let holds = 0;
    /** Things done while there was a glass. */
    let sand = 0;
    /** Turns that ended because it had run out. */
    let rung = 0;
    /** Looks at people while somebody else has lines on a pad, papers that were drawn, and those that were taken down. */
    let hidden = 0;
    let papers = 0;
    let torn = 0;
    /** Who has heard their messages as an owl, then as a guesser, then as an owl again; and owls who have told. */
    const ways = { late: 0, out: 0, back: 0, former: 0 };
    for (let seed = 1; seed <= 5; seed++) {
      const rng = createRng(seed);
      const [a, b] = [hosting(seed), hosting(seed)];
      /** Whose wishes are changed: only the team that makes them may hear of it. */
      const booth: Team = seed % 2 ? 'blue' : 'red';
      const lines: { a: Line; b: Line; key: string | null }[] = [];
      let roles = new Map<Id, string>();
      const inStep = (step: (h: Hosting, side: 'a' | 'b') => void): void => {
        const before = a.game();
        const from = lines.map((l) => [l.a.heard.length, l.b.heard.length] as const);
        // What a line has been told is remembered by the very object, so no game may ever change in place
        freeze(before);
        step(a, 'a');
        const after = a.game();
        const opened = !before || before.over || after!.words !== before.words || after!.over || after!.opens.length !== before.opens.length || after!.papers.length !== before.papers.length;
        // The host tells one game from the next by its words, so the second one keeps its own
        const same = before && { ...before, words: b.game()!.words };
        b.inside.game = opened ? same : scramble(same!, (t) => t !== booth);
        step(b, 'b');
        if (opened && after) expect(b.game()).toEqual(after);
        lines.forEach((l, i) => {
          const [fromA, fromB] = from[i] ?? [0, 0];
          const heard = [l.a.heard.slice(fromA).join('\n'), l.b.heard.slice(fromB).join('\n')];
          const p = after?.people[l.a.id];
          if (p?.knows && heard[0]) ways.former++;
          // Who has just gone to the owls hears the wishes go that were theirs to see. In the evenings with the other booth that step counts
          const wishes = [before, after].some((g) => { const q = g?.people[l.a.id]; return q?.role === 'guesser' && q.team === other(booth); });
          // Their own lines are for whoever draws them
          const draws = [before, after].some((g) => g?.pad?.by === l.a.id);
          if (after?.pad?.strokes.length && !draws) hidden++;
          if (p?.role === 'narrator' || wishes || draws) { if (heard[0] !== heard[1]) differed++; return; }
          if (heard[0]) compared++;
          if (heard[0] !== heard[1]) throw new Error(`seed ${seed}: ${l.a.id} learns something\n${heard.join('\n')}`);
        });
        if (after?.words !== before?.words) roles = new Map();
        else if (after && before) rung += after.rung - before.rung;
        for (const [key, p] of Object.entries(after?.people ?? {})) {
          const id = Number(key);
          const was = roles.get(id) ?? '';
          const is = p.role === 'narrator' ? 'n' : p.role === 'guesser' ? 'g' : 'o';
          if (was.at(-1) === is) continue;
          roles.set(id, was + is);
          if ((was + is).endsWith('og')) ways[(was + is).endsWith('gog') ? 'back' : 'late']++;
          if ((was + is).endsWith('go')) ways.out++;
        }
      };
      const come = (now: number, key: string | null): void => {
        const line = { a: new Line(), b: new Line(), key };
        lines.push(line);
        const who = freshProfile();
        inStep((h, side) => { h.host.open(line[side], now); say(h, line[side], { t: 'hello', v: WORD_PROTOCOL, name: 'Biri', look: 'blue', key, who }, now); });
      };
      const tell = (line: { a: Line; b: Line }, message: object, now: number): void => inStep((h, side) => say(h, line[side], message, now));
      const people = 4 + Math.floor(rng() * 5);
      for (let i = 0; i < people; i++) come(0, null);
      let now = 0;
      for (let step = 0; step < 2600; step++) {
        now += Math.floor(rng() * 500);
        const open = lines.filter((l) => !l.a.closed);
        const g = a.game();
        const line = pick(rng, open);
        // Now and then everybody only thinks, for longer than the sand lasts
        if (g?.clock && step % 80 === 0) for (let k = 0; k < 5; k++) { now += 13_000; inStep((h, side) => { for (const l of open) h.host.message(l[side], PING, now); }); }
        const r = rng();
        if (r < 0.01 && open.length > 4) inStep((h, side) => { line[side].closed = 'gone'; h.host.close(line[side], now); });
        // Back again, or a second line of somebody who is still here
        else if (r < 0.03) come(now, pick(rng, lines).a.key);
        else if (r < 0.033 && lines.length < 60) come(now, null);
        else if (r < 0.1) inStep((h) => h.host.tick(now));
        else if (!a.inside.running) {
          const host = open.find((l) => l.a.id === a.inside.info().host) ?? line;
          const seated = open.filter((l) => ['blue', 'red'].includes(String(a.inside.info().people.find((p) => p.id === l.a.id)?.seat)));
          const s = rng();
          if (s < 0.35) tell(host, { t: rng() < 0.1 ? 'mix' : 'start' }, now);
          else if (s < 0.7) tell(seated.length ? pick(rng, seated) : line, { t: 'die' }, now);
          // Every other evening with a glass
          else if (s < 0.75 && seed % 2 === 0) tell(host, { t: 'pace', pace: 'fast' }, now);
          else tell(line, pick(rng, [{ t: 'clap' }, { t: 'pace', pace: 'slow' }, { t: 'mix' }, { t: 'start' }, { t: 'mic', team: pick(rng, ['blue', 'red']) }, { t: 'seat', to: pick(rng, ['blue', 'red', 'owl']) }, { t: 'sit', to: 'blue' }, { t: 'pass' }]), now);
        }
        else {
          const paper = g!.papers.findIndex((q) => q.strokes);
          if (paper >= 0 && rng() < 0.02) {
            const host = open.find((l) => l.a.id === a.inside.info().host) ?? line;
            tell(host, { t: 'tear', opening: g!.papers[paper]!.opening }, now);
            if (!a.game()!.papers[paper]!.strokes) torn++;
            continue;
          }
          const drawers = g!.pad ? open.filter((l) => { const p = g!.people[l.a.id]; return p?.team === g!.turn && p.role === 'guesser' && [null, l.a.id].includes(g!.pad!.by); }) : [];
          const due = drawers.length && rng() < 0.6 ? drawers : open.filter((l) => { const p = g!.people[l.a.id]; return p?.team === g!.turn && p.role === (g!.phase === 'guess' ? 'guesser' : 'narrator'); });
          const who = due.length && rng() < 0.8 ? pick(rng, due) : line;
          const { type, ...rest } = choose(rng, g!, who.a.id) as Action;
          // The rival's cards are for the narrator to pick, so whether that works depends on the key
          if (type === 'rival' && g!.key[(rest as { card: number }).card] !== g!.rival) continue;
          if (type === 'walk') walks++;
          if (type === 'hold') holds++;
          const drawn = g!.papers.length;
          if (g!.clock) sand++;
          tell(who, { t: type, ...rest }, now);
          if (a.game()!.papers.length > drawn && a.game()!.papers.at(-1)!.strokes) papers++;
        }
      }
      games += a.inside.info().played.length;
      // And in all that was said: nobody's key to anybody else, no seed, no profile
      for (const { a: line } of lines) {
        const text = line.heard.join('\n');
        for (const secret of [...a.keys.filter((k) => k !== line.key), ...a.seeds.map(String), 'abcdef000000']) if (text.includes(secret)) throw new Error(`seed ${seed}: ${secret} was sent to ${line.id}`);
      }
      for (const line of lines) expect(line.a.closed?.includes('too-much') ?? false).toBe(false);
    }
    expect(compared).toBeGreaterThan(4000);
    expect(differed).toBeGreaterThan(100);
    expect(games).toBeGreaterThan(5);
    expect(walks).toBeGreaterThan(8);
    expect(holds).toBeGreaterThan(20);
    expect(sand).toBeGreaterThan(500);
    expect(rung).toBeGreaterThan(5);
    expect(hidden).toBeGreaterThan(200);
    expect(papers).toBeGreaterThan(5);
    expect(torn).toBeGreaterThan(2);
    for (const [way, times] of Object.entries(ways)) expect(times, way).toBeGreaterThan(20);
  });

  it('a narrator who comes back, or connects twice, has the key only as long as they tell', () => {
    const h = begun(6);
    const first = h.lines[0]!;
    expect(first.view!.cards).toEqual(h.game()!.key);
    // A second tab of the narrator: the first one is closed, the second goes on telling
    const second = enter(h, first.key);
    expect([first.closed, second.id, second.view!.you.role]).toEqual([`${CLOSE_CODE} replaced`, 1, 'narrator']);
    // The old line says goodbye by itself, and still nobody has left
    h.host.close(first, 0);
    expect(narrator(h.game()!, 'blue')).toBe(1);
    h.host.close(second, 0);
    const back = enter(h, second.key, 1000);
    expect([back.view!.you.role, back.view!.pose, back.view!.cards.filter(Boolean)]).toEqual(['owl', null, []]);
    expect(back.heard.join()).not.toContain('"cat"');
  });
  it('a former narrator never gets to the desks of that game, and hears nothing of the key again', () => {
    const h = begun(6);
    const old = h.lines[0]!;
    h.host.close(old, 0);
    const back = enter(h, old.key, 1000);
    // Somebody else tells by now, and somebody has gone, so that there would be a chair
    say(h, h.lines[1]!, { t: 'mic', team: 'blue' }, 1000);
    h.host.close(h.lines[4]!, 1000);
    for (const to of ['blue', 'red', 'owl']) say(h, back, { t: 'sit', to }, 2000);
    expect(back.heard.slice(-3)).toEqual(['{"t":"no"}', '{"t":"no"}', '{"t":"no"}']);
    expect([back.view!.you, back.view!.cards.filter(Boolean)]).toEqual([{ id: 1, role: 'owl', team: 'blue', here: true, knows: true }, []]);
  });
  it('from the owls to the desks and back nothing comes along but the chair', () => {
    const h = begun(4);
    const late = enter(h);
    for (const to of ['red', 'owl', 'red']) {
      say(h, late, { t: 'sit', to });
      expect([late.view!.you.role, late.view!.cards.filter(Boolean), late.view!.pose]).toEqual([to === 'owl' ? 'owl' : 'guesser', [], null]);
    }
    expect(late.heard.join()).not.toContain('"cat"');
  });
  it('a former narrator hears the next key only if they tell again', () => {
    const h = begun(5);
    const g = h.game()!;
    const [a] = guessers(g, g.turn) as [Id];
    say(h, h.of(narrator(g, g.turn)!), { t: 'clue', word: 'ZZZ', number: 1 });
    const cat = card(g, 'cat');
    for (const id of guessers(g, g.turn)) say(h, h.of(id), { t: 'dart', on: cat });
    say(h, h.of(a), { t: 'open', card: cat });
    expect(h.game()!.over).not.toBeNull();
    for (const line of h.lines) expect(line.view!.cards).toEqual(g.key);
    say(h, h.lines[1]!, { t: 'mic', team: 'blue' });
    say(h, h.lines[2]!, { t: 'mic', team: 'red' });
    const told = h.lines.map((l) => l.heard.length);
    say(h, h.lines[0]!, { t: 'start' });
    expect(h.game()!.words).not.toEqual(g.words);
    h.lines.forEach((l, i) => {
      const role = h.game()!.people[l.id]!.role;
      expect(role).toBe([1, 2].includes(i) ? 'narrator' : 'guesser');
      const news = l.heard.slice(told[i]).filter((t) => t.startsWith('{"t":"g'));
      expect(news).toHaveLength(1);
      expect(news[0]!.includes('"cat"')).toBe(role === 'narrator');
    });
  });
  it('how a narrator stands is seen when a card opens, and not before', () => {
    const h = begun();
    const g = h.game()!;
    const teller = h.of(narrator(g, g.turn)!);
    const others = h.lines.filter((l) => l !== teller);
    const quiet = others.map((l) => l.heard.length);
    say(h, teller, { t: 'pose', pose: 3 });
    expect(teller.view!.pose).toBe(3);
    // Not even that something happened
    expect(others.map((l) => l.heard.length)).toEqual(quiet);
    say(h, teller, { t: 'clue', word: 'ZZZ', number: 1 });
    const [a] = guessers(g, g.turn) as [Id];
    const at = card(g, 'none');
    say(h, h.of(a), { t: 'dart', on: at });
    expect(others.every((l) => l.view!.shown === null)).toBe(true);
    say(h, h.of(a), { t: 'open', card: at });
    for (const l of h.lines) expect(l.view!.shown).toEqual({ card: at, team: g.turn, pose: 3 });
  });
});

describe('what it costs', () => {
  it('nothing that has not changed is made into text again, for anybody', () => {
    const h = begun(6);
    let made = 0;
    const plain: Game['papers'] = [{ opening: 0, by: 1, strokes: [[[1, 1]]] }];
    const papers = Object.assign([...plain], { toJSON() { made++; return plain; } });
    const g = h.game()!;
    h.inside.game = { ...g, papers };
    h.host.tick(1);
    const once = made;
    expect(once).toBeGreaterThanOrEqual(6);
    for (const l of h.lines) { say(h, l, { t: 'hold', on: 3 }, 2); h.host.message(l, PING, 3); }
    say(h, h.of(narrator(g, g.turn)!), { t: 'clue', word: 'ZZZ', number: 1 }, 4);
    expect([h.lines[1]!.view!.phase, made]).toEqual(['guess', once]);
    // Another object that says the same is no news either
    const heard = h.lines.map((l) => l.heard.length);
    h.inside.game = { ...h.game()!, papers: [...plain] };
    h.host.tick(5);
    expect(h.lines.map((l) => l.heard.length)).toEqual(heard);
  });
});

describe('a paper on the way', () => {
  const LINE = [[10, 10], [50, 40]];
  /** Six people; somebody has walked to a wrong word, and `drawer` has the pen. */
  function drawing() {
    const h = begun(6);
    const g = h.game()!;
    const [walker] = guessers(g, g.turn) as [Id];
    say(h, h.of(narrator(g, g.turn)!), { t: 'clue', word: 'ZZZ', number: 1 }, 1000);
    say(h, h.of(walker), { t: 'walk', card: card(g, 'none') }, 1000);
    const now = 1000 + WORD_GAME.walk.ms;
    h.host.tick(now);
    const [drawer, mate] = guessers(g, other(g.turn)).map(h.of) as [Line, Line];
    say(h, drawer, { t: 'pencil' }, now);
    return { ...h, now, drawer, mate, walker: h.of(walker), strangers: h.lines.filter((l) => l !== drawer && l !== mate) };
  }
  it('comes with the card, is news for the desks alone while it is drawn, and for everybody when it is finished', () => {
    const { now, drawer, mate, strangers, ...h } = drawing();
    const card = drawer.messages.filter((m) => m.t === 'g').find((m) => m.set.opens)!;
    expect(Object.keys(card.set)).toEqual(expect.arrayContaining(['opens', 'cards', 'pad']));
    const heard = strangers.map((l) => l.heard.length);
    say(h, mate, { t: 'pencil' }, now);
    expect(mate.heard.at(-1)).toBe('{"t":"no"}');
    const quiet = mate.heard.length;
    say(h, drawer, { t: 'stroke', points: LINE }, now + 100);
    expect([mate.view!.pad, mate.heard.length, drawer.view!.pad!.strokes]).toEqual([{ opening: 0, by: drawer.id, ends: now + WORD_GAME.paper.ms, strokes: null }, quiet, [LINE]]);
    expect(strangers.map((l) => l.heard.length)).toEqual(heard);
    say(h, drawer, { t: 'drawn' }, now + 200);
    for (const l of h.lines) expect([l.view!.pad, l.view!.papers]).toEqual([null, [{ opening: 0, by: drawer.id, strokes: [LINE] }]]);
    // What crosses the end is lost without a word
    const after = h.lines.map((l) => l.heard.length);
    say(h, drawer, { t: 'stroke', points: LINE }, now + 210);
    say(h, drawer, { t: 'drawn' }, now + 210);
    expect(h.lines.map((l) => l.heard.length)).toEqual(after);
  });
  it('is finished by the room when the time is up, without anybody pressing anything', () => {
    const { now, drawer, ...h } = drawing();
    say(h, drawer, { t: 'stroke', points: LINE }, now);
    const { ms, graceMs } = WORD_GAME.paper;
    expect(h.host.wait).toBeLessThanOrEqual(ms + graceMs);
    h.host.tick(now + ms + graceMs - 1);
    expect(h.lines[0]!.view!.papers).toEqual([]);
    h.host.tick(now + ms + graceMs);
    for (const l of h.lines) expect(l.view!.papers).toHaveLength(1);
  });
  it('whoever reloads in the middle has the pen and their lines again, and nobody else does', () => {
    const { now, drawer, mate, ...h } = drawing();
    say(h, drawer, { t: 'stroke', points: LINE }, now + 100);
    h.host.close(drawer, now + 200);
    say(h, mate, { t: 'pencil' }, now + 300);
    expect(mate.heard.at(-1)).toBe('{"t":"no"}');
    const back = enter(h, drawer.key, now + 2000);
    expect(back.view!.pad).toEqual({ opening: 0, by: drawer.id, ends: now + WORD_GAME.paper.ms, strokes: [LINE] });
    const late = enter(h, mate.key, now + 2000);
    expect(late.view!.pad!.strokes).toBeNull();
    say(h, back, { t: 'stroke', points: LINE }, now + 2100);
    say(h, back, { t: 'drawn' }, now + 2200);
    expect(late.view!.papers).toEqual([{ opening: 0, by: drawer.id, strokes: [LINE, LINE] }]);
    // Somebody new sees what hangs there
    expect(enter(h, null, now + 3000).view!.papers).toEqual(late.view!.papers);
  });
  it('only the host takes it down, and everybody has the ready one then', () => {
    const { now, drawer, walker, ...h } = drawing();
    say(h, drawer, { t: 'stroke', points: LINE }, now);
    say(h, h.lines[0]!, { t: 'tear', opening: 0 }, now);
    expect(h.game()!.pad!.strokes).toHaveLength(1);
    say(h, drawer, { t: 'drawn' }, now);
    expect(h.lines[0]!.last('room')!.host).toBe(1);
    for (const l of h.lines.slice(1)) say(h, l, { t: 'tear', opening: 0 }, now);
    expect([walker.heard.at(-1), h.game()!.papers[0]!.strokes]).toEqual(['{"t":"no"}', [LINE]]);
    say(h, h.lines[0]!, { t: 'tear', opening: 0 }, now);
    for (const l of h.lines) expect(l.view!.papers).toEqual([{ opening: 0, by: null, strokes: null }]);
  });
  it('can be taken down after the game as well, until the board is cleared; the next game begins without any', () => {
    const { now, drawer, ...h } = drawing();
    say(h, drawer, { t: 'stroke', points: LINE }, now);
    say(h, drawer, { t: 'drawn' }, now);
    const g = h.game()!;
    const cat = card(g, 'cat');
    say(h, h.of(narrator(g, g.turn)!), { t: 'clue', word: 'ZZZ', number: 1 }, now);
    for (const id of guessers(g, g.turn)) say(h, h.of(id), { t: 'dart', on: cat }, now);
    say(h, drawer, { t: 'open', card: cat }, now);
    expect([h.game()!.over?.why, h.game()!.papers[0]!.strokes]).toEqual(['cat', [LINE]]);
    const count = h.inside.info().played.length;
    say(h, h.lines[0]!, { t: 'tear', opening: 0 }, now);
    expect([h.lines[5]!.view!.papers[0]!.strokes, h.inside.info().played.length]).toEqual([null, count]);
    say(h, h.lines[0]!, { t: 'mix' }, now);
    for (const l of h.lines) say(h, l, { t: 'die' }, now);
    say(h, h.lines[0]!, { t: 'start' }, now);
    for (const l of h.lines) expect([l.view!.over, l.view!.pad, l.view!.papers]).toEqual([null, null, []]);
  });
  it('the building hears nothing of it', () => {
    const told: string[] = [];
    const { now, drawer, ...h } = drawing();
    (h.host as unknown as { options: { building?: (e: unknown) => void } }).options.building = (e) => { told.push(JSON.stringify(e)); };
    say(h, drawer, { t: 'stroke', points: [[13, 37], [14, 38]] }, now);
    say(h, drawer, { t: 'drawn' }, now);
    const g = h.game()!;
    const cat = card(g, 'cat');
    say(h, h.of(narrator(g, g.turn)!), { t: 'clue', word: 'ZZZ', number: 1 }, now);
    for (const id of guessers(g, g.turn)) say(h, h.of(id), { t: 'dart', on: cat }, now);
    say(h, drawer, { t: 'open', card: cat }, now);
    expect(told.some((t) => t.includes('"t":"game"'))).toBe(true);
    expect(told.join()).not.toMatch(/13,37|stroke|paper|"pad"/);
  });
});

describe('what somebody sends', () => {
  it('nonsense, for somebody else or too early: "no" to the sender, and nothing to the others', () => {
    const h = begun();
    const g = h.game()!;
    const quiet = h.lines.map((l) => l.heard.length);
    const [a] = guessers(g, g.turn) as [Id];
    const line = h.of(a);
    const tries = [{ t: 'open', card: 3 }, { t: 'dart', on: 3 }, { t: 'pass' }, { t: 'clue', word: 'KAR', number: 1 }, { t: 'walk', card: 1 }, { t: 'pose', pose: 1 }, { t: 'mic', team: g.turn }, { t: 'seat', to: 'owl' }, { t: 'start' }, { t: 'mix' }, { t: 'sit', to: g.turn }, { t: 'hand', to: 3 },
      { t: 'clue', word: 'KAR', number: 1, id: narrator(g, g.turn), by: narrator(g, g.turn) }, { t: 'hello', v: WORD_PROTOCOL, name: 'x', look: 'blue', key: h.lines[0]!.key }];
    for (const m of tries) say(h, line, m);
    expect(h.game()).toBe(g);
    expect(line.heard.slice(quiet[h.lines.indexOf(line)])).toEqual(tries.map(() => '{"t":"no"}'));
    h.lines.forEach((l, i) => { if (l !== line) expect(l.heard).toHaveLength(quiet[i]!); });
    // What cannot be read is not even answered
    for (const m of ['', '{', 'null', 7, new ArrayBuffer(9), '{"t":"open","card":77}']) h.host.message(line, m, 0);
    expect(line.heard).toHaveLength(quiet[h.lines.indexOf(line)]! + tries.length);
  });
  it('a flood is cut off, and changes nothing', () => {
    const h = begun();
    const line = h.lines[1]!;
    const g = h.game();
    for (let i = 0; i < 2000 && !line.closed; i++) h.host.message(line, 'x', 0);
    expect(line.closed).toBe(`${CLOSE_CODE} too-much`);
    expect({ ...h.game()!, people: 0 }).toEqual({ ...g!, people: 0 });
    expect(h.game()!.people[line.id]!.here).toBe(false);
  });
  it('before a hello nothing counts, another version is told to reload, and silence is cut off', () => {
    const h = hosting();
    const [quiet, old, early] = [new Line(), new Line(), new Line()];
    for (const l of [quiet, old, early]) h.host.open(l, 0);
    say(h, old, { t: 'hello', v: 0 });
    expect(old.last('bye')).toEqual({ t: 'bye', why: 'version' });
    say(h, early, { t: 'start' });
    expect(early.heard).toEqual([]);
    h.host.message(early, PING, 0);
    expect(early.heard).toEqual([PONG]);
    h.host.tick(TEAM.limits.helloMs);
    expect([quiet, early].map((l) => l.closed !== null)).toEqual([true, true]);
  });
});

describe('the clock', () => {
  it('wakes the room when the sand has run out, without anybody pressing anything, and tells everybody', () => {
    const h = hosting();
    const lines = Array.from({ length: 4 }, () => enter(h));
    lines.forEach((l, i) => say(h, l, { t: 'seat', to: i < 2 ? 'blue' : 'red' }));
    say(h, lines[0]!, { t: 'pace', pace: 'fast' });
    say(h, lines[0]!, { t: 'mic', team: 'blue' });
    say(h, lines[2]!, { t: 'mic', team: 'red' });
    say(h, lines[0]!, { t: 'start' }, 1000);
    const { ends } = lines[3]!.view!.clock!;
    const [first, end] = [h.game()!.turn, ends + WORD_GAME.timer.graceMs];
    for (const l of lines) h.host.message(l, PING, 60_000);
    for (let now = 60_000; now < end; now += 5000) { for (const l of lines) h.host.message(l, PING, now); }
    for (const l of lines) h.host.message(l, PING, end - 500);
    expect(h.host.wait).toBe(500);
    h.host.tick(end - 1);
    expect(lines[3]!.view!.rung).toBe(0);
    h.host.tick(end);
    for (const l of lines) expect([l.view!.turn, l.view!.rung, l.view!.clock]).toEqual([other(first), 1, { part: 'clue', ends: end + WORD_GAME.timer.stands.rung + 60_000, still: end + WORD_GAME.timer.stands.rung, full: 60_000 }]);
  });
  it('a hold is answered with nothing, not even to the others, and lets an open come later than the sand', () => {
    const h = hosting();
    const lines = Array.from({ length: 6 }, () => enter(h));
    const of = (id: Id): Line => lines.find((l) => l.id === id)!;
    lines.forEach((l, i) => say(h, l, { t: 'seat', to: i < 3 ? 'blue' : 'red' }));
    say(h, lines[0]!, { t: 'pace', pace: 'fast' });
    say(h, lines[0]!, { t: 'mic', team: 'blue' });
    say(h, lines[3]!, { t: 'mic', team: 'red' });
    say(h, lines[0]!, { t: 'start' });
    const g = h.game()!;
    say(h, of(narrator(g, g.turn)!), { t: 'clue', word: 'ZZZ', number: 2 }, 5000);
    const [a, b] = guessers(g, g.turn).map(of) as [Line, Line];
    const zero = a.view!.clock!.ends;
    const on = card(g, g.turn);
    for (let now = 10_000; now < zero; now += 10_000) for (const l of lines) h.host.message(l, PING, now);
    for (const l of [a, b]) say(h, l, { t: 'dart', on }, zero - 900);
    const heard = lines.map((l) => l.heard.length);
    for (const m of [{ t: 'hold', on }, { t: 'unhold' }, { t: 'unhold' }, { t: 'hold', on: 24 }, { t: 'hold', on }]) say(h, a, m, zero - 100);
    say(h, b, { t: 'hold', on }, zero + 100);
    expect(lines.map((l) => l.heard.length)).toEqual(heard);
    say(h, b, { t: 'open', card: on }, zero + 200);
    expect(b.heard.at(-1)).toBe('{"t":"no"}');
    say(h, a, { t: 'open', card: on }, zero + 1200);
    expect(lines.map((l) => [l.view!.opens.length, l.view!.rung, l.view!.turn])).toEqual(lines.map(() => [1, 1, other(g.turn)]));
  });
  it('asks to be called when a walk arrives, and then tells everybody', () => {
    const h = begun(6);
    const g = h.game()!;
    say(h, h.of(narrator(g, g.turn)!), { t: 'clue', word: 'ZZZ', number: 1 }, 1000);
    const [a] = guessers(g, g.turn) as [Id];
    say(h, h.of(a), { t: 'walk', card: card(g, 'none') }, 1000);
    expect(h.host.wait).toBe(WORD_GAME.walk.ms);
    h.host.tick(1000 + WORD_GAME.walk.ms - 1);
    expect(h.lines[5]!.view!.opens).toHaveLength(0);
    h.host.tick(1000 + WORD_GAME.walk.ms);
    for (const l of h.lines) expect(l.view!.opens).toHaveLength(1);
    // A client reckons with the room's clock, which every timed message carries
    expect(h.lines[5]!.last('g')!.now).toBe(1000 + WORD_GAME.walk.ms);
  });
  it('rings when whoever may start has let it wait, and tells everybody', () => {
    const h = hosting();
    const lines = [enter(h), enter(h)];
    for (const l of lines) say(h, l, { t: 'seat', to: 'blue' }, 1000);
    say(h, lines[1]!, { t: 'mic', team: 'blue' }, 1000);
    expect([lines[1]!.last('room')!.ready, h.host.wait]).toEqual([true, WORD_ROOM.openMs]);
    h.host.tick(1000 + WORD_ROOM.openMs);
    expect(lines.map((l) => l.last('room')!.open)).toEqual([true, true]);
    say(h, lines[1]!, { t: 'start' }, 1000 + WORD_ROOM.openMs);
    expect(h.game()).not.toBeNull();
  });
  it('a silent line is given up, an idle room closes, an empty one can go', () => {
    const h = begun();
    for (const l of h.lines.slice(1)) h.host.message(l, PING, 50_000);
    h.host.tick(WORD_ROOM.silentMs);
    expect(h.lines.map((l) => l.closed !== null)).toEqual([true, false, false, false]);
    let now = WORD_ROOM.silentMs;
    for (; !h.lines[1]!.closed && now < 2 * WORD_ROOM.idleMs; now += 10_000) {
      for (const l of h.lines) h.host.message(l, PING, now);
      h.host.tick(now);
    }
    expect(h.lines[1]!.last('bye')).toEqual({ t: 'bye', why: 'idle' });
    expect(h.host.closed).toBe(false);
    h.host.tick(now + TEAM.emptyGraceMs);
    expect(h.host.closed).toBe(true);
  });
  it('a hold that is nothing keeps no evening awake', () => {
    const h = begun();
    let now = 0;
    for (; !h.lines[1]!.closed && now < 2 * WORD_ROOM.idleMs; now += 10_000) {
      for (const l of h.lines) { say(h, l, { t: 'hold', on: 3 }, now); say(h, l, { t: 'unhold' }, now); }
      h.host.tick(now);
    }
    expect(h.lines.map((l) => l.last('bye'))).toEqual(h.lines.map(() => ({ t: 'bye', why: 'idle' })));
    expect(h.lines.every((l) => !l.heard.includes('{"t":"no"}'))).toBe(true);
  });
  it('the length of every game is in the end message', () => {
    const h = begun();
    h.host.close(h.lines[3]!, 10_000);
    expect(h.host.wait).toBeLessThanOrEqual(WORD_ROOM.stuckMs);
    for (const l of h.lines.slice(0, 3)) h.host.message(l, PING, 60_000);
    h.host.tick(10_000 + WORD_ROOM.stuckMs);
    expect(h.lines[0]!.last('room')!.played).toEqual([{ winner: null, why: 'broken', rival: null, ms: 10_000 + WORD_ROOM.stuckMs }]);
  });
});

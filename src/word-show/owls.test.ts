import { describe, expect, it } from 'vitest';
import { WORD_ROOM, type Pace } from '../word-game/config';
import type { RoomInfo } from '../word-game/protocol';
import type { Game, Id, Team } from '../word-game/rules';
import { randomGame } from '../word-game/testing';
import { view, type View } from '../word-game/view';
import { EMPTY, receive, type Client } from './model';
import { BEAT_MS, clapped, cuesOf, newOwls, OWLS, owlsAt, owlsSee, sideOfOwl, SLEEPY, type Cue, type OwlNow, type Owls, type Scene } from './owls';

const QUIET: Scene = { thinks: null, left: null };
const card = (more: Partial<Extract<Cue, { t: 'card' }>> = {}): Cue => ({ t: 'card', by: 3, team: 'blue', owner: 'blue', alone: false, all: false, sand: false, ...more });
const see = (cues: readonly Cue[], now = 0, owls: Owls = newOwls()): Owls => cues.reduce((o, cue) => owlsSee(o, cue, now), owls);
const looks = (owls: Owls, now: number, scene = QUIET): readonly OwlNow[] => owlsAt(owls, scene, now)[1];
const poses = (owls: Owls, now: number, scene = QUIET): string => looks(owls, now, scene).map((o) => o.pose).join(' ');
const each = (side: string, rest = 'stand'): string => [side, side, side, rest, rest, rest].join(' ');
/** Late enough for everybody to have begun. */
const ALL = 620;

describe('what the owls do', () => {
  it('their own side claps for a right word, two beats, and stands tall when the clue is used up', () => {
    const owls = see([card()]);
    expect(poses(owls, 260)).toBe(each('clap'));
    expect(owls.reactions.every((r) => r.lasts === 2 * BEAT_MS && !r.tall)).toBe(true);
    expect(poses(owls, 1100)).toBe(each('stand'));
    expect(see([card({ all: true })]).reactions.map((r) => r.tall)).toEqual([true, true, true]);
    expect(poses(see([card({ team: 'red', owner: 'red' })]), 260)).toBe(each('stand', 'clap'));
  });
  it('a word that was given away is applauded by those who got it, and nobody\'s by nobody', () => {
    expect(poses(see([card({ owner: 'red' })]), 260)).toBe(each('stand', 'clap'));
    expect(see([card({ owner: 'none' })]).reactions).toEqual([]);
  });
  it('heads follow whoever walks, until they are home or the card has turned; the late one turns all the way round', () => {
    const owls = see([{ t: 'walk', by: 3 }]);
    expect(looks(owls, 500).map((o) => o.look)).toEqual(['walker', 'walker', 'walker', 'walker', 'free', 'walker']);
    expect(looks(owls, 60_000).map((o) => [o.look, o.round])).toEqual([0, 1, 2, 3, 4, 5].map((n) => ['walker', n === 4 ? true : undefined]));
    expect(looks(see([{ t: 'home' }], 900, owls), 900).every((o) => o.look === 'free')).toBe(true);
    // All the way round is for once in a while
    expect(see([{ t: 'home' }, { t: 'walk', by: 3 }], 5000, owls).reactions.some((r) => r.round)).toBe(false);
  });
  it('a card that turns takes no head off somebody else who has set off meanwhile, or again', () => {
    const watching = (owls: Owls): boolean => looks(owls, 9000).every((o) => o.look === 'walker');
    const going = see([{ t: 'walk', by: 5 }]);
    // Opened from a desk just before, or by the walker before this one
    for (const before of [card(), card({ alone: true, by: 3 }), card({ owner: 'none' }), card({ alone: true, owner: 'none', by: 3 })]) expect(watching(see([before], 900, going))).toBe(true);
    expect(watching(see([card({ alone: true, by: 5 })], 900, going))).toBe(false);
    // Right, and off again before their first card has turned
    const twice = see([{ t: 'walk', by: 5 }], 500, going);
    const turned = see([card({ alone: true, by: 5 })], 900, twice);
    expect(watching(turned)).toBe(true);
    expect(watching(see([{ t: 'home' }], 2000, turned))).toBe(false);
  });
  it('alone and right: a hop; alone and wrong: heads slowly away', () => {
    const walking = see([{ t: 'walk', by: 3 }]);
    const right = see([card({ alone: true })], 4000, walking);
    expect(poses(right, 4260)).toBe(each('hop'));
    expect(looks(right, 4260).every((o) => o.look === 'free')).toBe(true);
    const both = see([card({ alone: true, all: true })], 4000, walking);
    expect([poses(both, 4260), poses(both, 4900)]).toEqual([each('hop'), each('clap')]);
    const wrong = see([card({ alone: true, owner: 'none' })], 4000, walking);
    expect(looks(wrong, 4000 + ALL).map((o) => o.look)).toEqual(Array(OWLS).fill('away'));
    const gift = see([card({ alone: true, owner: 'red' })], 4000, walking);
    expect([poses(gift, 4260), looks(gift, 4260)[0]!.look]).toEqual([each('tilt', 'clap'), 'away']);
  });
  it('the cat: all behind the shelf, a feather or two, up again one by one; then the end of the game', () => {
    const owls = see([card({ owner: 'cat' }), { t: 'over', winner: 'red', why: 'cat' }]);
    expect(poses(owls, ALL)).toBe(Array(OWLS).fill('crouch').join(' '));
    expect([1, 2]).toContain(owls.reactions.filter((r) => r.feathers).length);
    const down = [1300, 1450, 1600, 1750, 1900, 2050].map((at) => looks(owls, at).filter((o) => o.pose === 'crouch').length);
    expect(down).toEqual([5, 4, 3, 2, 1, 0]);
    expect(poses(owls, 2050)).toBe(each('hide', 'clap'));
  });
  it('at the end the winners clap and the others hide their faces; a game broken off is nothing', () => {
    expect(poses(see([card(), { t: 'over', winner: 'blue', why: 'words' }]), ALL)).toBe(each('clap', 'hide'));
    expect(see([{ t: 'over', winner: null, why: 'broken' }]).reactions).toEqual([]);
  });
  it('all of them clap when somebody presses the sign', () => {
    expect(poses(see([{ t: 'clap' }]), ALL)).toBe(Array(OWLS).fill('clap').join(' '));
    const room = (count: number): RoomInfo => ({ clap: count ? { by: 4, count } : null }) as RoomInfo;
    expect([clapped(null, room(3)), clapped(room(0), room(1)), clapped(room(1), room(1)), clapped(room(1), room(2))]).toEqual([false, true, false, true]);
  });
  it('one that is poked looks out of the picture', () => {
    const owls = see([{ t: 'poke', owl: 3 }]);
    expect(looks(owls, 0).map((o) => o.look)).toEqual(['free', 'free', 'free', 'you', 'free', 'free']);
    expect(see([{ t: 'poke', owl: 3 }], 500, owls).reactions).toEqual(owls.reactions);
    for (const owl of [-1, 6, 1.5]) expect(see([{ t: 'poke', owl }]).reactions).toEqual([]);
  });
});

describe('the sleepy one', () => {
  const thinking = (ms: number): Scene => ({ thinks: ms, left: null });
  const asleep = (): Owls => owlsAt(newOwls(), thinking(45_000), 45_000)[0];
  it('nods off when somebody thinks for much longer than half a minute, and only that one', () => {
    expect(poses(newOwls(), 44_999, thinking(44_999))).not.toContain('sleep');
    expect(looks(asleep(), 300_000, thinking(300_000)).map((o) => o.pose === 'sleep')).toEqual([0, 1, 2, 3, 4, 5].map((n) => n === SLEEPY));
  });
  it('gets a push from its neighbour when the clue comes, whichever the page hears of first', () => {
    const early = see([{ t: 'clue' }], 60_000, asleep());
    const late = see([{ t: 'clue' }], 60_100, owlsAt(asleep(), QUIET, 60_000)[0]);
    for (const [owls, at] of [[early, 60_000], [late, 60_100]] as const) {
      expect(looks(owls, at + 200).slice(1, 3)).toMatchObject([{ pose: 'tilt', look: 'next', side: 1 }, { pose: 'sleep' }]);
      expect(looks(owls, at + 500).slice(1, 3)).toMatchObject([{ look: 'next', side: 1 }, { pose: 'stand', look: 'next', side: -1 }]);
      expect(poses(owls, at + 1200)).not.toContain('sleep');
    }
    expect(see([{ t: 'clue' }]).reactions).toEqual([]);
  });
  it('sleeps on until the push only if it comes: something stronger has begun to wake it', () => {
    // The applause has reached the others, and the sleepy one a moment later; the clue comes in between
    const clapping = see([{ t: 'clap' }], 60_000, asleep());
    const owls = see([{ t: 'clue' }], 60_010, clapping);
    const own = owls.reactions.filter((r) => r.owl === SLEEPY).sort((a, b) => a.from - b.from);
    own.slice(1).forEach((r, n) => expect(own[n]!.from + own[n]!.lasts).toBeLessThanOrEqual(r.from));
    expect(own.every((r) => r.lasts < Infinity)).toBe(true);
    expect(looks(owls, 60_700)[SLEEPY]!.pose).toBe('clap');
    expect(poses(owls, 65_000)).not.toContain('sleep');
  });
  it('wakes by itself when there is no clue any more, from applause, a poke and the last grains, and not for a second', () => {
    expect(poses(owlsAt(asleep(), QUIET, 60_000)[0], 60_300)).not.toContain('sleep');
    for (const cue of [{ t: 'clap' }, { t: 'poke', owl: SLEEPY }] as const) {
      const [woken] = owlsAt(see([cue], 60_000, asleep()), thinking(62_000), 62_000);
      expect([poses(woken, 62_000, thinking(62_000)).includes('sleep'), poses(woken, 75_000, thinking(75_000)).includes('sleep')]).toEqual([false, true]);
    }
    expect(poses(asleep(), 50_000, { thinks: 50_000, left: 9000 })).not.toContain('sleep');
  });
});

describe('with a sand glass', () => {
  it('they bend forward in the last ten seconds, one after the other', () => {
    const leaning = (left: number | null): number => looks(newOwls(), 0, { thinks: null, left }).filter((o) => o.leans).length;
    expect([null, 10_001, 10_000, 9700, 0].map(leaning)).toEqual([0, 0, 1, 6, 6]);
  });
  it('one of the side whose word it was throws in a handful', () => {
    expect(see([card({ sand: true })]).reactions.filter((r) => r.sand)).toMatchObject([{ pose: 'clap' }]);
    expect(see([card({ sand: true, alone: true, all: true })]).reactions.filter((r) => r.sand)).toMatchObject([{ pose: 'hop' }]);
  });
});

describe('manners', () => {
  const CUES: readonly Cue[] = [card(), card({ owner: 'red' }), card({ all: true }), card({ alone: true }), card({ alone: true, owner: 'none' }), card({ owner: 'cat' }), { t: 'walk', by: 1 }, { t: 'home' }, { t: 'over', winner: 'red', why: 'words' }, { t: 'clap' }, { t: 'clue' }, { t: 'poke', owl: 2 }];
  it('six owls are not six copies: each begins 60 to 120 ms after the one before', () => {
    let owls = newOwls();
    const orders = new Set<string>();
    for (let i = 0; i < 40; i++) {
      owls = see([{ t: 'clap' }], i * 5000, owls);
      const from = owls.reactions.map((r) => r.from).sort((a, b) => a - b);
      from.slice(1).forEach((at, n) => { expect(at - from[n]!).toBeGreaterThanOrEqual(60); expect(at - from[n]!).toBeLessThanOrEqual(120); });
      orders.add(from.map((at) => at - from[0]!).join());
      // The hasty one and the late one are always the same
      expect([[...owls.reactions].sort((a, b) => a.from - b.from)[0]!.owl, [...owls.reactions].sort((a, b) => a.from - b.from)[5]!.owl]).toEqual([1, 4]);
    }
    expect(orders.size).toBeGreaterThan(20);
  });
  it('nothing is held for more than two seconds but a look after a walker and sleep, and no owl does two things at once', () => {
    for (let seed = 0; seed < 400; seed++) {
      let owls = newOwls(seed % 5 === 0);
      for (let i = 0, now = 0; i < 12; i++, now += (seed * 37 + i * 211) % 900) {
        owls = see([CUES[(seed * 7 + i * i * 5) % CUES.length]!], now, owls);
        for (const r of owls.reactions) if (r.lasts > 2000) expect(r.look).toBe('walker');
        for (let owl = 0; owl < OWLS; owl++) {
          const own = owls.reactions.filter((r) => r.owl === owl).sort((a, b) => a.from - b.from);
          own.slice(1).forEach((r, n) => expect(own[n]!.from + own[n]!.lasts).toBeLessThanOrEqual(r.from));
        }
      }
    }
  });
  it('the stronger thing is seen: cat, end, walk, card, applause, clue', () => {
    const order: readonly (readonly [string, Cue])[] = [['cat', card({ owner: 'cat' })], ['walk', { t: 'walk', by: 1 }], ['clap', { t: 'clap' }], ['poke', { t: 'poke', owl: 0 }]];
    order.forEach(([cause, cue], i) => order.slice(i + 1).forEach(([, weaker]) => {
      expect(looks(see([cue, weaker]), ALL)[0]!.cause).toBe(cause);
      if (cause !== 'cat') expect(looks(see([weaker, cue]), ALL)[0]!.cause).toBe(cause);
    }));
    expect(looks(see([{ t: 'over', winner: 'red', why: 'words' }, { t: 'clap' }]), ALL).every((o) => o.cause === 'over')).toBe(true);
    expect(looks(see([{ t: 'clap' }, card()]), 400).map((o) => o.cause)).toEqual(['card', 'card', 'card', 'clap', 'clap', 'clap'].map((c, i) => (i === 4 ? expect.any(String) : c)));
  });
  it('not again and again: right words close together are one applause, unless the clue is used up', () => {
    const once = see([card()]);
    expect(see([card()], 1500, once).reactions).toEqual([]);
    expect(see([card({ all: true })], 1500, once).reactions).toHaveLength(3);
    expect(see([card()], 2500, once).reactions).toHaveLength(3);
    // The other side has its own
    expect(see([card({ owner: 'red' })], 1500, once).reactions).toHaveLength(3);
    expect(WORD_ROOM.clapMs).toBeGreaterThan(3 * BEAT_MS);
  });
  it('whoever wants less motion gets the poses and nothing that moves', () => {
    for (const cue of CUES) {
      const owls = see([cue], 0, newOwls(true));
      for (const r of owls.reactions) expect([r.pose === 'hop', r.look === 'walker', r.round, r.feathers, r.sand]).toEqual([false, false, undefined, undefined, undefined]);
      expect(looks(owls, ALL).every((o) => !o.moves)).toBe(true);
    }
  });
});

describe('only what everybody knows', () => {
  /** One screen: what the room sends goes through the model, and what comes of it to the owls. */
  class Screen {
    client: Client;
    owls = newOwls();
    readonly cues: Cue[] = [];
    constructor(readonly id: Id) { this.client = receive(EMPTY, { t: 'welcome', id, key: 'k' } as never, 0)[0]; }
    hear(g: Game, now: number): void {
      const before: View | null = this.client.view;
      const v = view(g, this.id);
      const [client, happened] = receive(this.client, (before ? { t: 'g', set: v, now } : { t: 'game', view: v, now }) as never, now);
      this.client = client;
      for (const cue of cuesOf(happened, before, v)) { this.cues.push(cue); this.owls = owlsSee(this.owls, cue, now); }
      this.owls = owlsAt(this.owls, { thinks: null, left: null }, now)[0];
    }
  }
  it('the owls of a narrator, a guesser and somebody who watches do the same, all through games of dice', () => {
    const met: Record<string, number> = {};
    for (let seed = 1; seed <= 60; seed++) {
      let screens: Screen[] = [];
      const pace: Pace | null = seed % 2 ? 'fast' : null;
      randomGame(seed, (g, now) => {
        if (!screens.length) screens = [...Object.keys(g.people).map(Number), 999].map((id) => new Screen(id));
        for (const s of screens) s.hear(g, now);
        const [first, ...others] = screens;
        for (const s of others) if (JSON.stringify([s.owls, s.cues]) !== JSON.stringify([first!.owls, first!.cues])) throw new Error(`seed ${seed}: the owls of ${s.id} know more, or less`);
      }, 3, { pace });
      for (const cue of screens[0]!.cues) {
        met[cue.t] = (met[cue.t] ?? 0) + 1;
        if (cue.t !== 'card') continue;
        for (const what of ['alone', 'all', 'sand'] as const) if (cue[what]) met[what] = (met[what] ?? 0) + 1;
        if (cue.sand) expect(pace).not.toBeNull();
        if (cue.owner === 'cat') met.cat = (met.cat ?? 0) + 1;
      }
    }
    for (const what of ['game', 'clue', 'card', 'walk', 'home', 'over', 'alone', 'all', 'sand', 'cat']) expect(met[what] ?? 0, what).toBeGreaterThan(5);
  });
  it('sides: three on the left with blue, three on the right with red', () => {
    expect([0, 1, 2, 3, 4, 5].map(sideOfOwl)).toEqual(['blue', 'blue', 'blue', 'red', 'red', 'red'] satisfies Team[]);
  });
});

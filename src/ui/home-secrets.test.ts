import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOME_SECRETS } from '../content/home-secrets';
import { HOME_SECRET_IDS } from '../meta/home-secrets';
import type { EarnedBadge } from '../meta/badges';
import { NEW_PROFILE, findSecret, parseProfile, serializeProfile, type Profile } from '../meta/profile';
import { secretsLine } from './badge-case';
import { HomeLife, signalOf, type Secret } from './home-secrets';
import { compose, isSky, type Changes, type Composition } from './panorama';
import { Places, REACH, nearest } from './places';
import { fakeCanvas, type Call } from './scene/testing';
import { showStart, type TownActions } from './start';
import { homeLife } from './home-secrets';
import { panorama } from './panorama';
import { WALK } from './roof-walk';
import { LEAP, RING_MS, rowboatIn, toRowboat } from './sea-life';
import { fakeCloset } from './testing-closet';
import { FakeElement, fakePage, type FakePage } from './testing-dom';
import { TOWN } from './town';

const WIDE = compose(1280, 800, { x: 20, y: 34, w: 700, h: 520 }, { x: 780, y: 34, w: 480, h: 520 });
/** As it is on one: the town ends where the island begins. */
const PHONE = compose(375, 812, { x: 0, y: 99, w: 412, h: 310 }, { x: 0, y: 416, w: 375, h: 266 });
const TALL = compose(375, 1000, { x: 12, y: 96, w: 351, h: 262 }, { x: 12, y: 540, w: 351, h: 186 });

let page: FakePage;
beforeEach(() => {
  page = fakePage();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const seeded = (seed = 7) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

/** A picture that nobody sees, and somebody who pokes it. */
function visit({ c = WIDE, dice = seeded(), profile = NEW_PROFILE }: { c?: Composition; dice?: () => number; profile?: Profile } = {}) {
  const sounds: string[] = [];
  const state = { profile, found: [] as string[], wakes: 0 };
  const life = new HomeLife({ composition: c, wake: () => void state.wakes++, canvas: new FakeElement('canvas', page) as unknown as HTMLCanvasElement }, dice);
  const main = new FakeElement('main', page);
  const sign = new FakeElement('header', page);
  life.attach(main as unknown as HTMLElement, sign as unknown as HTMLElement, { hoodie: '#6fb7ff' }, {
    found: () => state.profile.homeSecrets,
    onFound: (id) => {
      const known = state.profile.homeSecrets.includes(id);
      const { profile: next, earned } = findSecret(state.profile, id);
      state.profile = next;
      if (!known) state.found.push(id);
      return earned;
    },
    play: (name) => void sounds.push(name),
  });
  const where = (id: Secret['id']): Secret | undefined => life.secrets().find((s) => s.id === id);
  const poke = (id: Secret['id'], waitMs = 0): void => {
    const s = where(id);
    if (s) life.poke(s.x, s.y);
    vi.advanceTimersByTime(waitMs);
  };
  /** Paints one picture and tells what was drawn. */
  const changes = (calm = false): Changes => life.changes(c, performance.now(), calm);
  const paint = (calm = false, only?: 'sea' | 'officeCat'): Call[] => {
    const calls: Call[] = [];
    const ctx = fakeCanvas(calls).getContext('2d')!;
    const change = changes(calm);
    const sea = (to: CanvasRenderingContext2D): void => change.sea(to, [142, 184, 224]);
    if (only) (only === 'sea' ? sea : change.officeCat)(ctx);
    else for (const part of [(to: CanvasRenderingContext2D) => change.sky(to, undefined), sea, change.town, change.officeCat, change.islandCat, change.front, ...(change.rowboat.inside ? [change.rowboat.inside] : [])]) part(ctx);
    return calls;
  };
  return { life, state, sounds, where, poke, changes, paint, main, c };
}

describe('poking', () => {
  it('finds everything in the end, by going from one thing to the next, and earns both badges on the way', () => {
    const { life, state, where, poke } = visit();
    const things = ['officeCat', 'islandCat', 'keeper', 'litWindow', 'moon', 'beam', 'boat', 'aerial', 'rowboat', 'lot'] as const;
    let pokes = 0;
    while (state.profile.homeSecrets.length < HOME_SECRET_IDS.length && pokes < 6000) {
      for (const id of things) {
        poke(id, 7000);
        pokes++;
      }
      for (const w of life.secrets().filter((s) => s.id === 'darkWindows').slice(0, 3)) life.poke(w.x, w.y);
      life.poke(1000 + (pokes % 200), 20);
      life.poke(rowboatIn(WIDE).x + 90, WIDE.h - 12);
      life.pokeDot();
      vi.advanceTimersByTime(9000);
    }
    expect(HOME_SECRET_IDS.filter((id) => !state.profile.homeSecrets.includes(id))).toEqual([]);
    expect(state.found).toHaveLength(HOME_SECRET_IDS.length);
    expect(state.profile.badges).toEqual(['ev-uc', 'ev-hepsi']);
    expect(where('officeCat')).toBeDefined();
  });

  it('the cat has had enough after six, goes down and turns up in the lit window; then it comes back', () => {
    const { poke, where, paint, state } = visit({ dice: () => 0.5 });
    for (let i = 0; i < 6; i++) poke('officeCat', 6500);
    expect(where('officeCat')).toBeDefined();
    const before = state.found.length;
    poke('officeCat');
    expect(where('officeCat')).toBeUndefined();
    expect(state.found).toHaveLength(before);
    vi.advanceTimersByTime(5000);
    const inWindow = paint().length;
    vi.advanceTimersByTime(40_000);
    expect(where('officeCat')).toBeDefined();
    expect(inWindow).toBeGreaterThan(paint().length);
  });

  it('a poke too soon after the last is the same poke', () => {
    const { life, poke, state } = visit({ dice: () => 0.5 });
    poke('keeper', 100);
    poke('keeper', 100);
    poke('keeper', 100);
    expect(state.found).toEqual(['keeper.wave']);
    vi.advanceTimersByTime(400);
    poke('keeper');
    expect(state.found).toHaveLength(2);
    expect(life.isBusy(performance.now())).toBe(true);
  });

  it('five stars become a constellation, and the sky fills up only so far', () => {
    const { life, state } = visit();
    const spots = Array.from({ length: 60 }, (_, i) => [640 + (i % 15) * 40, 150 + Math.floor(i / 15) * 30] as const).filter(([x, y]) => isSky(WIDE, x, y) && !nearest(life.secrets(), x, y));
    expect(spots.length).toBeGreaterThan(30);
    spots.slice(0, 4).forEach(([x, y]) => life.poke(x, y));
    expect(state.found).toEqual(['sky.star']);
    life.poke(...spots[4]!);
    expect(state.found).toEqual(['sky.star', 'sky.constellation']);
    spots.forEach(([x, y]) => life.poke(x, y));
    expect((life as unknown as { stars: unknown[] }).stars).toHaveLength(25);
  });

  it('no more than three windows burn at once', () => {
    const { life } = visit({ dice: () => 0.5 });
    const windows = life.secrets().filter((s) => s.id === 'darkWindows');
    expect(windows).toHaveLength(7);
    for (const w of windows) life.poke(w.x, w.y);
    expect((life as unknown as { lamps: unknown[] }).lamps).toHaveLength(3);
  });

  it('the lot says what it has to say in words, also to those who cannot see the bubble', () => {
    const { life } = visit();
    expect(life.pokeLot()).toBe(HOME_SECRETS.lot);
    vi.advanceTimersByTime(3000);
    expect(life.pokeLot()).toBeNull();
  });
});

describe('the water', () => {
  /** A die for each throw, and the last one from then on. The first is for the card, though there is only one. */
  const loaded = (...throws: number[]) => () => (throws.length > 1 ? throws.shift()! : throws[0]!);
  const boat = rowboatIn(WIDE);
  const NEAR = [boat.x + 90, WIDE.h - 12] as const;
  const OUT = [6, WIDE.h - 6] as const;
  const seaOf = (found: readonly string[]): string[] => found.filter((id) => id.startsWith('sea.'));
  const AIR = LEAP.wait + LEAP.up;
  /** Somebody who has been here: then the rare one may come at once. */
  const KNOWN: Profile = { ...NEW_PROFILE, homeSecrets: ['sea.ring'] };

  it('answers every touch with a ring, up to six of them, and is still afterwards', () => {
    const { life, state, sounds, paint } = visit({ dice: () => 0.999 });
    const still = paint(false, 'sea').length;
    const one = (life.poke(...OUT), vi.advanceTimersByTime(100), paint(false, 'sea').length - still);
    expect(one).toBeGreaterThan(0);
    for (let i = 0; i < 7; i++) life.poke(OUT[0] + i * 12, OUT[1]);
    expect((life as unknown as { rings: unknown[] }).rings).toHaveLength(6);
    expect(life.isBusy(performance.now())).toBe(true);
    vi.advanceTimersByTime(20_000);
    expect(life.isBusy(performance.now())).toBe(false);
    expect(paint(false, 'sea')).toHaveLength(still);
    expect(state.found).toContain('sea.ring');
    expect(sounds.filter((name) => name !== 'plop')).toEqual([]);
  });

  it('sometimes throws up a fish, one at a time; touches meanwhile are rings and do not count', () => {
    const { life, state, sounds } = visit({ dice: loaded(0.999, 0.05, 0.4, 0.999) });
    life.poke(...OUT);
    expect(seaOf(state.found)).toEqual(['sea.ring', 'sea.fish']);
    const leaps = (life as unknown as { leaps: { without: number } }).leaps;
    vi.advanceTimersByTime(AIR - 20);
    life.poke(...OUT);
    expect(leaps.without).toBe(0);
    expect(sounds).toEqual([]);
    vi.advanceTimersByTime(20);
    expect(sounds).toEqual(['plop']);
    life.poke(...OUT);
    expect(leaps.without).toBe(1);
  });

  it('is watched from the roof, if there is nothing else to do up there', () => {
    const same = (a: Call[], b: Call[]): boolean => JSON.stringify(a) === JSON.stringify(b);
    const [watched, alone] = [visit({ dice: () => 0 }), visit({ dice: () => 0.999 })];
    for (const { life } of [watched, alone]) life.poke(...OUT);
    vi.advanceTimersByTime(600);
    expect(same(watched.paint(false, 'officeCat'), alone.paint(false, 'officeCat'))).toBe(false);
    // A moment longer than there is something to see
    vi.advanceTimersByTime(AIR - 600 + 200);
    expect(same(watched.paint(false, 'officeCat'), alone.paint(false, 'officeCat'))).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(same(watched.paint(false, 'officeCat'), alone.paint(false, 'officeCat'))).toBe(true);
    // Busy with something of its own it does not care
    watched.poke('officeCat', 200);
    const busy = JSON.stringify(watched.paint(true, 'officeCat'));
    watched.life.poke(...OUT);
    expect(JSON.stringify(watched.paint(true, 'officeCat'))).toBe(busy);
  });

  it('rocks the rowing boat where a fish falls in next to it, half as much as a push does', () => {
    const most = (at: readonly [number, number], push = false): number => {
      const { life, poke, changes } = visit({ dice: loaded(0.999, 0.05, 0.4, 0.999) });
      if (push) poke('rowboat');
      else life.poke(...at);
      let far = 0;
      for (let ms = 0; ms < 3500; ms += 25) {
        vi.advanceTimersByTime(25);
        far = Math.max(far, Math.abs(changes().rowboat.rock));
        expect(changes(true).rowboat.inside).toBeNull();
      }
      return far;
    };
    expect(toRowboat(WIDE, { x: NEAR[0], y: NEAR[1] })).toBeLessThan(70);
    expect(most([boat.x + 60, boat.y + 30])).toBeCloseTo(most(OUT, true) / 2, 1);
    expect(most([boat.x + 60, boat.y + 30])).toBeGreaterThan(0.05);
    expect(most(OUT)).toBe(0);
  });

  it('once in a while throws one into the rowing boat, which gets out again; nobody can push the boat meanwhile', () => {
    const { life, state, sounds, poke, changes } = visit({ dice: () => 0, profile: KNOWN });
    life.poke(...NEAR);
    expect(state.found).toEqual(['sea.catch']);
    const there = (): boolean => changes().rowboat.inside !== null;
    vi.advanceTimersByTime(LEAP.wait + LEAP.over - 10);
    expect(there()).toBe(false);
    vi.advanceTimersByTime(20);
    expect(there()).toBe(true);
    poke('rowboat');
    life.poke(...NEAR);
    expect(state.found).toEqual(['sea.catch']);
    vi.advanceTimersByTime(LEAP.aboard - 40);
    expect(there()).toBe(true);
    vi.advanceTimersByTime(40);
    expect(there()).toBe(false);
    expect(sounds).toEqual([]);
    vi.advanceTimersByTime(LEAP.out);
    expect(sounds).toEqual(['plop']);
  });

  it('but not from far away, nor while the boat is gone or somebody sleeps in it', () => {
    const { life, state } = visit({ dice: () => 0, profile: KNOWN });
    life.poke(...OUT);
    expect(state.found).toEqual(['sea.fish']);
    for (const act of ['drift', 'sleeper']) {
      const { life, state } = visit({ dice: () => 0, profile: KNOWN });
      (life as unknown as { begin(what: string, act: string, at: number): void }).begin('rowboat', `rowboat.${act}`, performance.now());
      life.poke(...NEAR);
      expect(state.found, act).toEqual(['sea.fish']);
    }
  });

  it('is drawn without a slip on both kinds of screen, from wherever it is touched', () => {
    const wrong: string[] = [];
    for (const c of [WIDE, TALL, PHONE]) for (const profile of [NEW_PROFILE, KNOWN]) {
      const at = rowboatIn(c);
      for (const [x, y] of [[at.x - 40, at.y + 30], [6, c.h - 6], [c.w - 3, c.horizon + 12]] as const) {
        const { life, paint } = visit({ c, dice: () => 0, profile });
        life.poke(x, y);
        for (let ms = 0; ms < 6000; ms += 90) {
          for (const [name, args] of paint()) if (args.some((a) => typeof a === 'number' && !Number.isFinite(a))) wrong.push(`${name}(${args.join()})`);
          vi.advanceTimersByTime(90);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('without motion is a ring, a fish at the top of its arc and a cat that looks, and nothing rocks', () => {
    for (const [profile, ms] of [[NEW_PROFILE, AIR], [KNOWN, LEAP.wait + LEAP.over + LEAP.aboard + LEAP.out]] as const) {
      const { life, paint, changes, state } = visit({ dice: () => 0, profile });
      const still = JSON.stringify(paint(true));
      life.poke(...NEAR);
      const first = JSON.stringify(paint(true));
      expect(first).not.toBe(still);
      vi.advanceTimersByTime(AIR - 50);
      expect(JSON.stringify(paint(true))).toBe(first);
      expect(changes(true).rowboat.rock).toBe(0);
      vi.advanceTimersByTime(ms - AIR + 60);
      expect(changes(true).rowboat.rock).toBe(0);
      const { wakes } = state;
      vi.advanceTimersByTime(RING_MS + 5000);
      expect(state.wakes).toBeGreaterThan(wakes);
      expect(JSON.stringify(paint(true))).toBe(still);
    }
  });
});

describe('what is hit', () => {
  it('small things are met generously on a phone, and never in the place of another', () => {
    const { life, where } = visit({ c: TALL });
    const cat = where('officeCat')!;
    expect(cat.w).toBeLessThan(REACH);
    const at = (x: number, y: number): string | undefined => nearest(life.secrets(), x, y)?.id;
    expect(at(cat.x + 14, cat.y)).toBe('officeCat');
    expect(at(where('keeper')!.x, where('keeper')!.y)).toBe('keeper');
    expect(at(where('islandCat')!.x + 20, where('islandCat')!.y - 15)).toBe('islandCat');
    for (const id of ['officeCat', 'islandCat', 'keeper', 'litWindow', 'darkWindows', 'moon', 'beam', 'aerial', 'rowboat', 'lot', 'boat'] as const) {
      const s = where(id)!;
      expect(at(s.x, s.y), id).toBe(id);
    }
  });

  it('most of every building is the building, on however small a screen', () => {
    // The town as large as it was measured on phones: 1.06 pixels per unit at 812 by 375, 1.34 on the first visit at 320 by 568
    for (const u of [0.8, 1.06, 1.34, 1.52, 2.2, 4.7]) {
      const wide = (TOWN.right - TOWN.left) * u;
      const c = compose(wide + 400, 1200, { x: 0, y: 0, w: wide, h: 1100 }, { x: wide, y: 0, w: 300, h: 300 });
      expect(c.house.u).toBeCloseTo(u, 1);
      const { life } = visit({ c });
      const button = new FakeElement('button', page) as unknown as HTMLButtonElement;
      const places = new Places((['team', 'office'] as const).map((id) => ({ id, button })));
      places.arrange(c);
      const all = [...life.secrets(), ...places.zones];
      expect(places.zones).toHaveLength(2);
      for (const zone of places.zones) {
        let own = 0;
        for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) {
          const thing = nearest(all, zone.x + (((i + 0.5) / 15) - 1) * zone.w, zone.y + (((j + 0.5) / 15) - 1) * zone.h);
          own += Number(thing === zone);
        }
        expect(own / 900, `${zone.place.id} at ${u}`).toBeGreaterThan(0.75);
      }
      // And nothing on or beside them has become too small to be met
      for (const s of life.secrets()) expect(nearest(all, s.x, s.y), s.id).toMatchObject({ id: s.id });
    }
  });

  it('nobody starts a night by poking a cat, and nobody who presses the building pokes something else', () => {
    for (const c of [WIDE, TALL]) {
      const { life, where } = visit({ c });
      const button = new FakeElement('button', page) as unknown as HTMLButtonElement;
      const places = new Places((['team', 'office'] as const).map((id) => ({ id, button })));
      places.arrange(c);
      const at = (x: number, y: number): string | null => {
        const thing = nearest([...life.secrets(), ...places.zones], x, y);
        return thing && ('place' in thing ? thing.place.id : thing.id);
      };
      const { house: { x, y, u }, tower } = c;
      const roof = y - 58.4 * u;
      // A finger that comes down a little too low, on the edge of the roof
      expect(at(where('officeCat')!.x, roof + 2 * u)).toBe('officeCat');
      expect(at(where('keeper')!.x, roof + 2 * u)).toBe('keeper');
      expect(at(where('litWindow')!.x, where('litWindow')!.y)).toBe('litWindow');
      for (const [dx, up] of [[-12.6, 47], [12.6, 47], [-12.6, 24], [0, 24], [12.6, 12], [0, 8], [-18, 30]] as const) expect(at(x + dx * u, y - up * u), `${dx} ${up}`).toBe('office');
      expect(at(x - 50 * u, y - 40 * u)).toBe('team');
      // The clock tower and the wall of the lighthouse are only there to be looked at
      expect(at(x + 43 * u, y - 25 * u)).toBeNull();
      expect(at(tower!.x, tower!.y - 21.5 * tower!.u)).toBe('beam');
      // Knocked at the door, the lamp answers
      expect(at(tower!.x, tower!.y - 5 * tower!.u)).toBe('beam');
    }
  });
});

const EVERY = [
  ['officeCat', ['meow', 'stretch', 'tail', 'aerial', 'paw', 'sleep', 'wake', 'fish', 'leave']],
  ['islandCat', ['lick', 'moon', 'boat', 'step', 'chase', 'aboard', 'asleep', 'leave']],
  ['keeper', ['wave', 'sip', 'yawn', 'hop', 'salute', 'turned']],
  ['beam', ['blink', 'answer', 'spin', 'roof', 'letter', 'fog']],
  ['moon', ['phase', 'cloud']], ['star', ['falls']], ['boat', ['horn', 'dark']], ['aerial', ['land', 'hum']],
  ['rowboat', ['rock', 'sleeper', 'drift']], ['lot', ['idea', 'rest']], ['windows', ['building']],
] as const;

describe('how it looks', () => {
  type Inside = { begin(what: string, act: string, at: number): void; say(who: string, text: string, at: number): void };

  it('is drawn from beginning to end without a slip, on both kinds of screen, and every word is solid', () => {
    let words = 0;
    const wrong: string[] = [];
    for (const c of [WIDE, TALL]) {
      for (const [what, acts] of EVERY) {
        for (const act of acts) {
          const { life, paint } = visit({ c });
          (life as unknown as Inside).begin(what, `${what}.${act}`, performance.now());
          (life as unknown as Inside).say('keeper', 'Selam.', performance.now());
          for (let i = 0; i < 60; i++) {
            for (const [name, args, alpha] of paint()) {
              if (args.some((a) => typeof a === 'number' && !Number.isFinite(a))) wrong.push(`${what}.${act} ${name}(${args.join()})`);
              if (name !== 'fillText' && name !== 'strokeText') continue;
              words++;
              if (alpha !== 1) wrong.push(`${what}.${act} text at ${alpha}`);
            }
            vi.advanceTimersByTime(113);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(words).toBeGreaterThan(500);
  });

  it('without motion every answer is one pose and does not move', () => {
    for (const [what, acts] of EVERY) {
      for (const act of acts) {
        const { life, paint, state } = visit();
        const still = JSON.stringify(paint(true));
        (life as unknown as Inside).begin(what, `${what}.${act}`, performance.now());
        const first = JSON.stringify(paint(true));
        vi.advanceTimersByTime(300);
        expect(JSON.stringify(paint(true)), `${what}.${act}`).toBe(first);
        expect(still).toBeDefined();
        // Nobody asks for the next picture, so the end has to
        const { wakes } = state;
        vi.advanceTimersByTime(200_000);
        expect(state.wakes, `${what}.${act}`).toBeGreaterThan(wakes);
        expect(JSON.stringify(paint(true)), `${what}.${act}`).toBe(still);
      }
    }
  });

  it('asks for every frame only while something moves', () => {
    for (const [what, acts] of EVERY) {
      for (const act of acts) {
        const { life } = visit();
        expect(life.isBusy(performance.now())).toBe(false);
        (life as unknown as Inside).begin(what, `${what}.${act}`, performance.now());
        vi.advanceTimersByTime(120_000);
        expect(life.isBusy(performance.now()), `${what}.${act}`).toBe(false);
      }
    }
  });

  it('the lamp never flashes more than three times in any second', () => {
    for (const [act, ms] of [['blink', 1500], ['letter', 4400]] as const) {
      const ons = Array.from({ length: ms }, (_, i) => signalOf(act, i / ms).power).map((p, i, all) => p === 1 && all[i - 1] === 0);
      for (let from = 0; from < ms; from += 50) expect(ons.slice(from, from + 1000).filter(Boolean).length, act).toBeLessThanOrEqual(3);
    }
  });
});

describe('in the profile', () => {
  it('counts each secret once, and knows nothing of others', () => {
    const once = findSecret(NEW_PROFILE, 'moon.phase').profile;
    expect(once.homeSecrets).toEqual(['moon.phase']);
    expect(findSecret(once, 'moon.phase').profile).toBe(once);
    expect(findSecret(once, 'moon.cheese').profile).toBe(once);
    expect(secretsLine(once.homeSecrets.length)).toBe(`Ana sayfa sırları: 1/${HOME_SECRET_IDS.length}`);
  });

  it('gives one badge for three, and one for all', () => {
    let profile = NEW_PROFILE;
    const earnedAt = new Map<string, number>();
    HOME_SECRET_IDS.forEach((id, i) => {
      const next = findSecret(profile, id);
      next.earned.forEach((b) => earnedAt.set(b.name, i + 1));
      profile = next.profile;
    });
    expect([...earnedAt]).toEqual([[HOME_SECRETS.badges.some.name, 3], [HOME_SECRETS.badges.all.name, HOME_SECRET_IDS.length]]);
  });

  it('leaves the badge for all with whoever earned it before the sea had anything to tell', () => {
    const before = parseProfile(serializeProfile({ ...NEW_PROFILE, badges: ['ev-uc', 'ev-hepsi'], homeSecrets: HOME_SECRET_IDS.filter((id) => !id.startsWith('sea.')) }));
    expect(before.homeSecrets).toHaveLength(HOME_SECRET_IDS.length - 3);
    const { profile, earned } = findSecret(before, 'sea.ring');
    expect(profile.badges).toEqual(['ev-uc', 'ev-hepsi']);
    expect(earned).toEqual([]);
  });
});

describe('on the page', () => {
  const press = (on: FakeElement, target: FakeElement, x: number, y: number): boolean => {
    const go = (type: string): boolean => {
      const e = Object.assign(new Event(type, { cancelable: true }), { clientX: x, clientY: y, detail: 1 });
      Object.defineProperty(e, 'target', { value: target });
      return !on.dispatchEvent(e);
    };
    go('pointerdown');
    const held = go('mousedown');
    go('click');
    return held;
  };

  const none = (): void => {};
  /** The home over a picture that is there, and what comes of pressing it. */
  function home(profile: Profile, { c = WIDE, onFind = () => [], calm = true }: { c?: Composition; onFind?: () => readonly EarnedBadge[]; calm?: boolean } = {}) {
    vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), { matches: calm && query.includes('reduced-motion'), query }));
    const log: string[] = [];
    const sounds: string[] = [];
    const told: (readonly EarnedBadge[])[] = [];
    const actions: TownActions = {
      onPlacesLit: none, isCurrent: () => true, closet: fakeCloset(profile), onDaily: () => void log.push('daily'), onContinue: none, onNewSeries: (place) => void log.push(`new ${place}`), onSound: none, onChallenge: none,
      onStory: () => void log.push('story'), onLogbook: none, onHandover: none, onTeam: (room) => void log.push(`team ${room}`), onForgetBuilding: none, onHome: (earned) => { log.push('home'); told.push(earned); },
      secrets: { found: () => [], onFound: (id) => { log.push(id); return onFind(); }, play: (name) => void sounds.push(name) },
    };
    page.root.replaceChildren();
    vi.spyOn(panorama(), 'show').mockImplementation((_, __, options) => {
      options?.onCompose?.(c);
    });
    vi.spyOn(panorama(), 'composition', 'get').mockReturnValue(c);
    const draw = (): void => showStart(page.root as unknown as HTMLElement, { profile, today: 9, notice: '', held: {}, lastPlace: 'office' }, actions);
    draw();
    home.again = draw;
    const [main] = page.root.byTag('main');
    const over = (name: string): FakeElement => main!.byClass(name)[0]!;
    const { house: { x, y, u }, tower } = c;
    const where = { wall: [x + 12 * u, y - 47 * u], tower: [tower!.x, tower!.y - 14 * tower!.u], clock: [x + 43 * u, y - 25 * u], team: [x - 50 * u, y - 40 * u], sea: [6, c.h - 6] } as const;
    const secret = (id: string) => homeLife().secrets().find((s) => s.id === id)!;
    /** A press on the picture, once whatever came before has settled. */
    const at = (px: number, py: number): boolean => {
      vi.advanceTimersByTime(2000);
      return press(main!, over('bay'), px, py);
    };
    const chosen = (): string[] => main!.byClass('is-chosen').map((e) => e.getAttribute('data-place')!);
    return { log, sounds, told, main: main!, over, where, secret, at, chosen };
  }
  home.again = none;
  const VETERAN: Profile = { ...NEW_PROFILE, badges: ['domino'], placesLit: true };

  it('whatever stands in front of the picture is pressed instead of it, and a press on the picture moves no focus', () => {
    const { log, main, over, secret, chosen } = home(VETERAN);
    const cat = secret('officeCat');
    for (const name of ['sign', 'signboard', 'dock']) expect(press(main, over(name), cat.x, cat.y), name).toBe(false);
    expect(log).toEqual([]);
    for (const name of ['bay', 'bay__signs']) {
      expect(press(main, over(name), cat.x, cat.y), name).toBe(true);
      vi.advanceTimersByTime(5000);
    }
    expect(log[0]).toBe('officeCat.meow');
    expect(log).toHaveLength(2);
    expect(page.activeElement).toBeNull();
    expect(chosen()).toEqual([]);
  });

  it('a press on the plaza chooses it and nothing more, however often; a press elsewhere lets go', () => {
    const { log, where, at, chosen } = home(VETERAN);
    for (let i = 0; i < 4; i++) at(...where.team);
    expect([chosen(), log]).toEqual([['team'], []]);
    at(...where.sea);
    expect(chosen()).toEqual([]);
  });

  it('the clock tower and the lighthouse open nothing; from the lighthouse at least the lamp answers', () => {
    const { log, where, at, chosen, main } = home(VETERAN);
    for (let i = 0; i < 4; i++) at(...where.clock);
    expect(log).toEqual([]);
    for (let i = 0; i < 4; i++) at(...where.tower);
    expect(log.length).toBeGreaterThan(0);
    expect(log.every((id) => String(id).startsWith('beam.'))).toBe(true);
    expect([chosen(), main.byClass('signboard').map((b) => b.getAttribute('data-place'))]).toEqual([[], ['team']]);
  });

  it('under the mouse a place only glows', () => {
    const { log, main, over, where, chosen } = home(VETERAN);
    const move = (x: number, y: number): void => {
      const e = Object.assign(new Event('pointermove'), { clientX: x, clientY: y, pointerType: 'mouse' });
      Object.defineProperty(e, 'target', { value: over('bay') });
      main.dispatchEvent(e);
      vi.advanceTimersByTime(5000);
    };
    for (const place of [where.team, where.wall, where.clock]) {
      move(...place);
      expect(main.classes).toContain('is-over-place');
    }
    expect([chosen(), log]).toEqual([[], []]);
    for (const nothing of [where.sea, where.tower]) {
      move(...nothing);
      expect(main.classes).not.toContain('is-over-place');
    }
  });

  it('a board does nothing in the moment it appears', () => {
    const { log, over, where, at } = home(VETERAN);
    at(...where.team);
    const main = over('signboard--team').byTag('button')[0]!;
    vi.advanceTimersByTime(300);
    main.click();
    expect(log).toEqual([]);
    vi.advanceTimersByTime(200);
    main.click();
    expect(log).toEqual(['team null']);
  });

  it('every window and every part of the building of the player leads home, on a phone as well', () => {
    for (const c of [WIDE, TALL, PHONE]) for (let floor = 0; floor < 4; floor++) for (const column of [-1, 0, 1]) for (const [dx, dy] of [[0, 0], [-3.4, -3.4], [3.4, 3.4]] as const) {
      const { at, log } = home(VETERAN, { c });
      const { x, y, u } = c.house;
      at(x + (column * 12.6 + dx) * u, y + (-51 + floor * 11.6 + 4 + dy) * u);
      vi.advanceTimersByTime(1000);
      expect(log.filter((l) => l === 'home'), `${c.w}: floor ${floor}, column ${column}, ${dx}`).toHaveLength(1);
    }
  });

  describe('in by the lit window', () => {
    let later = 0;
    const press_ = (o: Parameters<typeof home>[1] = {}) => {
      // Whatever an earlier press had begun is over: every test starts its clock anew, and there is only one life
      vi.advanceTimersByTime((later += 3_600_000));
      const it_ = home(VETERAN, o);
      const { x, y } = it_.secret('litWindow');
      it_.at(x, y);
      return it_;
    };

    it('the picture closes in on it first, and the window counts as found', () => {
      const { log, main } = press_({ calm: false });
      expect(log).toEqual(['litWindow.off']);
      expect(main.classes).toContain('is-entering');
      expect(main.getAttribute('style')).toMatch(/--into: \d+px \d+px/);
      vi.advanceTimersByTime(WALK.inMs - 10);
      expect(log).not.toContain('home');
      vi.advanceTimersByTime(20);
      expect(log).toEqual(['litWindow.off', 'home']);
    });

    it('nothing moves for whoever wants that, and the window counts all the same', () => {
      const { log, main } = press_();
      expect(main.classes).not.toContain('is-entering');
      vi.advanceTimersByTime(1);
      expect(log).toEqual(['litWindow.off', 'home']);
    });

    it('a badge that brings a new page does not make the press be forgotten, and is told at home', () => {
      for (const calm of [true, false]) {
        const badge = { id: 'ev-uc' } as unknown as EarnedBadge;
        const { log, told } = press_({ calm, onFind: () => { home.again(); return [badge]; } });
        const [now] = page.root.byTag('main');
        expect(now!.classes.includes('is-entering')).toBe(!calm);
        // Not on the page that is about to go
        expect(page.root.byClass('secret-badge')).toEqual([]);
        vi.advanceTimersByTime(WALK.inMs + 40);
        expect([log, told]).toEqual([['litWindow.off', 'home'], [[badge]]]);
      }
    });
  });

  it('nothing small that answers chooses a place, nor does a chosen place swallow it', () => {
    const { log, where, secret, at, chosen } = home(VETERAN);
    const small = ['officeCat', 'islandCat', 'keeper', 'moon', 'aerial', 'rowboat', 'boat', 'beam', 'darkWindows', 'lot'] as const;
    const poke = (id: string): void => {
      const before = log.length;
      const { x, y } = secret(id);
      at(x, y);
      vi.advanceTimersByTime(9000);
      expect(log.length, id).toBeGreaterThan(before);
    };
    for (const id of small) {
      poke(id);
      expect(chosen(), id).toEqual([]);
    }
    at(...where.team);
    for (const id of ['officeCat', 'keeper', 'moon', 'beam']) {
      poke(id);
      expect(chosen(), id).toEqual(['team']);
    }
    expect(log.some((l) => l.startsWith('new') || l === 'home')).toBe(false);
  });

  it('the open sky answers with a star and lets go of the place', () => {
    const { log, where, at, chosen } = home(VETERAN);
    at(...where.team);
    at(700, 12);
    expect([chosen(), log]).toEqual([[], ['sky.star']]);
  });

  it('so does the open water, with a ring', () => {
    const { log, where, at, chosen } = home(VETERAN);
    at(...where.team);
    at(...where.sea);
    expect([chosen(), log[0]]).toEqual([[], 'sea.ring']);
  });

});

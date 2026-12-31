import { describe, expect, it } from 'vitest';
import { clampToBox, distance } from '../../engine';
import { BASEMENT, BASEMENT_ROOM, LOBBY, LOBBY_ROOM } from '../../team/building';
import { TEAM } from '../../team/config';
import { BASEMENT_LIFT, basementMarks } from '../team-art/basement';
import { lobbyDoors } from '../team-art/lobby';
import { LOBBY_OBJECTS, frontOf, type LobbyObject } from '../../team/lobby-objects';
import { Spread, apart, fanOut } from './fan-out';
import { crosses, groundOf, isInside, outside, routeTo, type Ground } from './geometry';
import { Poses } from './poses';
import { Walker, type Step } from './walker';

const lobby = groundOf(LOBBY, 0);

describe('whatever is in the lobby', () => {
  const objects = Object.entries<LobbyObject>(LOBBY_OBJECTS).filter(([, o]) => o.front);
  const PLACES = [LOBBY_ROOM.start, { x: 9, y: 33 }, { x: 25, y: 44.5 }, { x: 80, y: 52 }, { x: 90, y: 76 }, { x: 17, y: 87 }, { x: 73, y: 86 }, { x: 60, y: 33 }];

  it('can be walked to from everywhere, and stood in front of', () => {
    expect(objects.length).toBeGreaterThan(10);
    for (const [name, { tap, front, zone }] of objects) for (const from of PLACES) {
      const middle = tap ? { x: tap.x + tap.w / 2, y: tap.y + tap.h / 2 } : from;
      const goal = front!(middle);
      // For the server it is floor, and here nothing stands on it
      expect(clampToBox(goal, lobby.box), name).toEqual(goal);
      expect(lobby.obstacles.some((o) => isInside(goal, o)), name).toBe(false);
      const route = routeTo(from, goal, lobby);
      expect(route.at(-1), name).toEqual(goal);
      let at = from;
      for (const next of route) {
        expect(lobby.obstacles.some((o) => crosses(at, next, o)), `${name} from ${JSON.stringify(from)}`).toBe(false);
        at = next;
      }
      if (tap) expect(frontOf(middle), name).toEqual(goal);
      if (zone) expect(goal.x >= zone.x && goal.x <= zone.x + zone.w && goal.y >= zone.y && goal.y <= zone.y + zone.h, name).toBe(true);
    }
  });
});
const office = groundOf(0, 3);

describe('rooms', () => {
  it('put every switch and the lift of the basement exactly on their marks, both ways', () => {
    for (let floors = 1; floors <= 4; floors++) {
      const ground = groundOf(BASEMENT, floors);
      basementMarks(floors).forEach((mark, i) => {
        const at = ground.toView(BASEMENT_ROOM.switches[i]!);
        expect(distance(at, mark)).toBeLessThan(1e-9);
        expect(distance(ground.toRoom(mark), BASEMENT_ROOM.switches[i]!)).toBeLessThan(1e-9);
      });
      expect(distance(ground.toView(BASEMENT_ROOM.elevator), BASEMENT_LIFT)).toBeLessThan(1e-9);
      for (const p of [{ x: 20, y: 40 }, { x: 60, y: 70 }]) expect(distance(ground.toRoom(ground.toView(p)), p)).toBeLessThan(1e-9);
    }
  });

  it('lead around the furniture, and next to it for whoever taps on it', () => {
    for (let i = 0; i < 400; i++) {
      const spot = (k: number) => ({ x: 8 + ((i * 37 + k * 53) % 84), y: 32 + ((i * 23 + k * 31) % 56) });
      const [from, to] = [spot(1), spot(2)];
      if (lobby.obstacles.some((o) => isInside(from, o))) continue;
      const route = routeTo(from, to, lobby);
      let at = from;
      for (const next of route) {
        expect(lobby.obstacles.some((o) => crosses(at, next, o)), JSON.stringify([from, to, route])).toBe(false);
        at = next;
      }
      if (!lobby.obstacles.some((o) => isInside(to, o))) expect(distance(at, to)).toBeLessThan(1e-9);
    }
  });
});

describe.each<[string, Ground, readonly { x: number; y: number }[]]>([
  // Every door for every number of floors, and where the server has them
  ['lobby', lobby, [...[1, 2, 3, 4].flatMap((n) => lobbyDoors(n).map(({ x }) => ({ x, y: 33 }))), LOBBY_ROOM.start]],
  ...[1, 2, 3, 4].map((n): [string, Ground, readonly { x: number; y: number }[]] => [
    `basement for ${n}`, groundOf(BASEMENT, n), [...BASEMENT_ROOM.switches.slice(0, n), BASEMENT_ROOM.elevator],
  ]),
])('furniture in the %s', (_, ground, goals) => {
  const { box, obstacles } = ground;
  const isFree = (p: { x: number; y: number }) => !obstacles.some((o) => isInside(p, o));
  const grid = Array.from({ length: 43 * 29 }, (_, i) => ({ x: box.x + (i % 43) * 2, y: box.y + Math.floor(i / 43) * 2 }));

  it('is in the way of no door, switch or lift', () => {
    for (const goal of goals) expect(isFree(goal), JSON.stringify(goal)).toBe(true);
  });

  it('has nobody shown inside it, wherever the server puts them, and moves them no further than needed', () => {
    for (const spot of grid) {
      const shown = outside(spot, obstacles, box);
      expect(isFree(shown), JSON.stringify(spot)).toBe(true);
      if (isFree(spot)) expect(shown).toEqual(spot);
      else expect(distance(shown, spot)).toBeLessThanOrEqual(Math.min(...grid.filter(isFree).map((p) => distance(p, spot))) + 1.3);
    }
  });

  it('leaves a way from every free spot to every goal, and back', () => {
    for (const spot of grid.filter(isFree)) {
      for (const [from, to] of goals.flatMap((goal) => [[spot, goal], [goal, spot]] as const)) {
        let at = from;
        for (const next of routeTo(from, to, ground)) {
          expect(obstacles.some((o) => crosses(at, next, o)), JSON.stringify([from, to])).toBe(false);
          at = next;
        }
        expect(distance(at, to)).toBeLessThan(1e-9);
      }
    }
  });

  it('holds nobody the server has put inside it', () => {
    const inside = grid.find((p) => !isFree(p))!;
    const walker = new Walker(ground, inside, () => {});
    walker.place(ground, inside, 0);
    expect(isFree(walker.position)).toBe(true);
    const beside = walker.position;
    // The server goes on saying so: we stay next to it
    for (let now = 0; now < 6000; now += 125) {
      walker.advance(0.125, 38, now);
      walker.correct(inside, now);
    }
    expect(walker.position).toEqual(beside);
    walker.walkTo(goals[0]!);
    for (let now = 6000; now < 12000; now += 16) walker.advance(0.016, 38, now);
    expect(walker.position).toEqual(goals[0]);
  });
});

function setup(start = { x: 50, y: 56 }) {
  const sent: Step[] = [];
  const walker = new Walker(office, start, (s) => sent.push(s));
  walker.place(office, start, 0);
  let now = 0;
  const run = (seconds: number, each: () => void = () => {}) => {
    for (let i = 0; i < seconds * 60; i++) {
      now += 1000 / 60;
      walker.advance(1 / 60, 38, now);
      each();
    }
  };
  return { walker, sent, run, now: () => now };
}

describe('own feet', () => {
  it('move at once and tell the server at most eight times a second, and once more when they stop', () => {
    const { walker, sent, run } = setup();
    walker.walkTo({ x: 22, y: 48 });
    run(0.05);
    expect(walker.position.x).toBeLessThan(50);
    run(3);
    expect(walker.position).toEqual({ x: 22, y: 48 });
    expect(sent.length).toBeLessThanOrEqual(8);
    expect(sent.at(-1)).toEqual({ x: 22, y: 48, w: false });
    expect(sent.slice(0, -1).every((s) => s.w)).toBe(true);
    const quiet = sent.length;
    run(2);
    expect(sent).toHaveLength(quiet);
  });

  it('stay inside the room and slide along furniture', () => {
    const { walker, run } = setup();
    walker.steer({ x: 1, y: 0.2 });
    run(3);
    expect(walker.position.x).toBeCloseTo(79);
    const inLobby = new Walker(lobby, { x: 60, y: 45 }, () => {});
    inLobby.steer({ x: 1, y: 0.3 });
    for (let i = 0; i < 120; i++) {
      inLobby.advance(1 / 60, 38, i * 16);
      expect(lobby.obstacles.some((o) => isInside(inLobby.position, o))).toBe(false);
    }
    expect(inLobby.position.y).toBeGreaterThan(49);
  });

  it('do not mind a server that is a little behind, and give in when it is somewhere else', () => {
    const { walker, run, now } = setup();
    const past: { x: number; y: number }[] = [];
    walker.walkTo({ x: 78, y: 76 });
    run(0.6, () => {
      past.push(walker.position);
      // A third of a second late, as over a slow line
      if (past.length > 20) walker.correct(past.at(-20)!, now());
    });
    const free = setup();
    free.walker.walkTo({ x: 78, y: 76 });
    free.run(0.6);
    expect(distance(walker.position, free.walker.position)).toBeLessThan(1e-6);

    const shown = walker.shown;
    walker.correct({ x: 30, y: 40 }, now());
    expect(walker.position).toEqual({ x: 30, y: 40 });
    // In the picture it glides there
    expect(distance(walker.shown, shown)).toBeLessThan(1e-9);
    run(1);
    expect(distance(walker.shown, walker.position)).toBeLessThan(0.1);
    expect(walker.target).not.toBeNull();
  });

  it('come to rest where the server has them', () => {
    const { walker, run, now } = setup();
    walker.walkTo({ x: 40, y: 56 });
    run(2);
    walker.correct({ x: 40, y: 56 }, now());
    walker.correct({ x: 43, y: 56 }, now());
    expect(walker.position.x).toBe(43);
    walker.correct({ x: 43.5, y: 56 }, now());
    expect(walker.position.x).toBe(43);
  });

  it('stay where they stopped however late the server hears of it, and say it again now and then', () => {
    const { walker, sent, run, now } = setup();
    const past: { x: number; y: number }[] = [];
    walker.walkTo({ x: 22, y: 48 });
    // More than a second and a half between us and the server
    run(4, () => {
      past.push(walker.position);
      walker.correct(past[Math.max(0, past.length - 100)]!, now());
      if (past.length > 60) expect(walker.position).toEqual({ x: 22, y: 48 });
    });
    expect(sent.filter((s) => !s.w).length).toBeGreaterThan(1);
    expect(sent.filter((s) => !s.w).length).toBeLessThan(5);
    const quiet = sent.length;
    run(3, () => walker.correct({ x: 22, y: 48 }, now()));
    expect(sent).toHaveLength(quiet);
  });

  it('give in after a while if the server never agrees', () => {
    const { walker, run, now } = setup();
    walker.walkTo({ x: 40, y: 56 });
    run(3, () => walker.correct({ x: 44, y: 56 }, now()));
    expect(walker.position.x).toBe(40);
    run(2, () => walker.correct({ x: 44, y: 56 }, now()));
    expect(walker.position.x).toBe(44);
  });

  it('never outrun what the room allows', () => {
    // Eight positions a second at full speed stay far below the tolerated pace
    expect(38 / 8).toBeLessThan((38 * TEAM.walk.tolerance * TEAM.walk.savedMs) / 1000);
  });
});

describe('a crowd that has just arrived', () => {
  const crowd = new Map(Array.from({ length: 15 }, (_, i) => [i + 1, { x: 50 + (i % 4), y: 60 + (i % 3) }] as const));
  it('stands apart in the picture, except for the player, who is where they are', () => {
    const moved = fanOut(crowd, new Set([4]), 6);
    expect(moved.get(4)).toEqual({ x: 0, y: 0 });
    const spots = [...crowd].map(([id, p]) => ({ x: p.x + moved.get(id)!.x, y: p.y + moved.get(id)!.y }));
    const gaps = spots.flatMap((a, i) => spots.slice(i + 1).map((b) => distance(a, b)));
    expect(Math.min(...gaps)).toBeGreaterThan(3.5);
  });
  it('moves nobody who sits, not even off each other', () => {
    const seated = new Set([1, 2, 3]);
    const moved = fanOut(crowd, seated, 6);
    for (const [id, { x, y }] of moved) expect(x === 0 && y === 0, String(id)).toBe(seated.has(id));
  });
  it('finds those who were there before already in their place and turned', () => {
    const pose = new Poses().follow(1, { x: 80, y: 63 }, 1 / 60, { look: { x: 0, y: -1 }, aside: { x: 82, y: 67.6 } });
    expect(pose.facing).toEqual({ x: 0, y: -1 });
    expect(pose.aside.x).toBeCloseTo(2);
    expect(pose.aside.y).toBeCloseTo(4.6);
  });
  it('is left alone when nobody hides anybody, and after a moment in any case', () => {
    const far = new Map([[1, { x: 10, y: 40 }], [2, { x: 40, y: 40 }]]);
    expect([...fanOut(far, new Set([1]), 6).values()]).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }]);
    expect([0, 0.9, 1.25, 1.6, 30].map(apart)).toEqual([1, 1, 0.5, 0, 0]);
  });
});

describe('two on one spot', () => {
  const [mine, other] = [1, 2];
  const spots = (x: number) => new Map([[mine, { x: 50, y: 60 }], [other, { x, y: 60 }]]);
  const run = (spread: Spread, x: number, frames: number) => {
    let off: ReadonlyMap<number, { x: number; y: number }> = new Map();
    for (let i = 0; i < frames; i++) off = spread.follow(spots(x), new Set([mine]), 6, 1 / 60);
    return off;
  };
  it('stay apart for as long as they stand there, and we ourselves are never moved', () => {
    const spread = new Spread();
    for (const frames of [1, 60, 6000]) {
      const off = run(spread, 50.5, frames);
      expect(off.has(mine)).toBe(false);
      expect(Math.hypot(0.5 + off.get(other)!.x, off.get(other)!.y)).toBeGreaterThan(5.5);
    }
  });
  it('are left alone while one of them walks by, and glide apart without a jump', () => {
    const spread = new Spread();
    run(spread, 70, 60);
    let last = 0;
    for (let x = 70; x > 50.5; x -= 0.3) expect(spread.follow(spots(x), new Set([mine]), 6, 1 / 60).size).toBe(0);
    for (let i = 0; i < 120; i++) {
      const off = run(spread, 50.5, 1).get(other);
      const now = off ? Math.hypot(off.x, off.y) : 0;
      expect(Math.abs(now - last)).toBeLessThan(0.8);
      last = now;
    }
    expect(last).toBeGreaterThan(5);
  });
});

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Ctx } from '../ui/scene/paint';
import type { ClientMessage } from '../word-game/protocol';
import { PERCHED, drawOwlNow } from '../yarisma/owl-poses';
import { STAGE } from '../yarisma/seats';
import { createDesk } from './desk';
import type { Studio } from './hands';
import { asked } from './model';
import { OWLS, sideOfOwl, type OwlNow, type OwlPose } from './owls';
import { createStage } from './stage';
import { game, type Seat } from './testing';

type Game = ReturnType<typeof game>;

/** One screen: its stage and hands. */
function screen(g: Game, seat: Seat) {
  const sent: ClientMessage[] = [];
  const sounds: string[] = [];
  const stage = createStage((name) => sounds.push(name));
  const now = (): number => g.now() - 1000;
  const studio: Studio = {
    client: () => seat.client, stage, now, play: (name) => sounds.push(name), again: () => {},
    send: (m) => { sent.push(m); const [c, happened] = asked(seat.client, m, g.now()); seat.client = c; stage.hear(c, happened, now()); g.say(seat, m, 50); },
  };
  const desk = createDesk(studio);
  const hear = (): void => {
    const happened = seat.take();
    stage.hear(seat.client, happened, now());
    for (const h of happened) if (h.t === 'refused') desk.refused(h.message);
  };
  const run = (seconds: number): void => { for (let k = 0; k < seconds * 20; k++) { hear(); desk.tick(0.05); stage.tick(0.05, seat.client, now()); } };
  const press = (x: number, y: number): void => { const p = { x, y }; desk.move(p); desk.down(p, 0); desk.up(p); };
  hear();
  run(10);
  return {
    stage, sent, sounds, run, hear,
    sign: () => press(1173 / 2, STAGE.applause + 16),
    poke: (owl: number) => press(1173 / 2 + STAGE.owls.at[owl]!, STAGE.owls.y - 20),
    clapping: () => stage.owls.flatMap((o, i) => (o.pose === 'clap' ? [i] : [])),
  };
}

/** A clue, the darts and the card, as the room has it. */
function open(g: Game, card: number): void {
  g.say(g.on.teller, { t: 'clue', word: 'GİZLİSÖZ', number: 2 });
  for (const s of g.on.desks) g.say(s, { t: 'dart', on: card });
  g.say(g.on.desks[0]!, { t: 'open', card }, 2000);
  g.wait(3000);
}

describe('the owls on the stage', () => {
  it('clap for a right word only when its card has turned on this screen, and only those of that team', () => {
    const g = game();
    const seen = screen(g, g.off.desks[0]!);
    const team = g.on.teller.client.view!.you.team!;
    open(g, g.card(team));
    seen.hear();
    seen.run(0.2);
    // The room has said it already; this screen has not turned the card
    expect(seen.clapping()).toEqual([]);
    const clapped = new Set<number>();
    for (let k = 0; k < 120; k++) { seen.run(0.05); for (const i of seen.clapping()) clapped.add(i); }
    expect([...clapped].sort()).toEqual(Array.from({ length: OWLS }, (_, i) => i).filter((i) => sideOfOwl(i) === team));
  });

  it('clap for everybody when somebody who only watches presses the sign', () => {
    const g = game();
    const watcher = screen(g, g.owl);
    const other = screen(g, g.off.desks[0]!);
    watcher.sign();
    expect(watcher.sent).toEqual([{ t: 'clap' }]);
    // Not before the room says so
    expect(watcher.clapping()).toEqual([]);
    for (const s of [watcher, other]) { s.hear(); s.run(0.7); expect(s.clapping()).toHaveLength(OWLS); expect(s.sounds).toContain('streak'); }
  });

  it('clap on one’s own screen alone for whoever has a part in the game', () => {
    const g = game();
    const player = screen(g, g.off.desks[0]!);
    const other = screen(g, g.on.desks[0]!);
    player.sign();
    expect(player.sent).toEqual([]);
    // The last of them is always late
    player.run(0.7);
    expect(player.clapping()).toHaveLength(OWLS);
    other.run(0.7);
    expect(other.clapping()).toEqual([]);
  });

  it('turn to whoever pokes one', () => {
    const g = game();
    const s = screen(g, g.off.desks[0]!);
    s.poke(4);
    s.run(0.2);
    expect(s.stage.owls[4]).toMatchObject({ pose: 'tilt', look: 'you' });
    expect(s.stage.owls[0]!.look).not.toBe('you');
  });
});

describe('the drawing', () => {
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop: () => {}, width: 10 }), set: () => true }) as unknown as Ctx;
  beforeAll(() => vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} }));
  afterAll(() => vi.unstubAllGlobals());
  it('has every pose, moving and still, with all that can go with it', () => {
    const poses: readonly OwlPose[] = ['stand', 'clap', 'tilt', 'crouch', 'sleep', 'hide', 'hop'];
    const extras: readonly Partial<OwlNow>[] = [{}, { moves: false }, { leans: true }, { tall: true }, { round: true, look: 'walker' }, { feathers: true }, { sand: true }, { side: 1, cause: 'clue', look: 'next' }, { look: 'you' }];
    for (const pose of poses) for (const extra of extras) for (const age of [0, 210, 650, 1900]) for (let owl = 0; owl < OWLS; owl++) {
      expect(() => drawOwlNow(ctx, owl, 300, 706, 5.2, { ...PERCHED, pose, age, lasts: 2000, ...extra }, { turn: 0.4, wide: true })).not.toThrow();
    }
  });
});

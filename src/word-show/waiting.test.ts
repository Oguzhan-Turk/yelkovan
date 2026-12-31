import { describe, expect, it } from 'vitest';
import type { Point } from '../engine';
import type { ClientMessage } from '../word-game/protocol';
import { CARD, W } from '../yarisma/art';
import { BOOTH, FLOOR, STAGE, TOWER, lowered } from '../yarisma/seats';
import { FROM_THE_MIDDLE, slotAt } from './mixing';
import { createStage } from './stage';
import { room } from './testing';
import { createWaiting } from './waiting';

/** Two who have sat down in the blue tower, or nobody; the screen is the first one's. What it sends is kept, not sent. */
function screen(seated: boolean) {
  const r = room(2);
  const [me, friend] = r.seats;
  if (seated) for (const s of [me!, friend!]) r.say(s, { t: 'seat', to: 'blue' });
  const sent: ClientMessage[] = [];
  const waiting = createWaiting({ client: () => me!.client, send: (m) => sent.push(m), stage: createStage(() => {}), play: () => {}, copy: async () => true });
  for (let i = 0; i < 200; i++) waiting.tick(0.05);
  const carry = (from: Point, to: Point): readonly ClientMessage[] => {
    sent.length = 0;
    waiting.down(from, 0);
    waiting.move(to);
    waiting.up(to);
    return [...sent];
  };
  return { me: me!.client.me, friend: friend!.client.me, waiting, sent, carry };
}
/** Every place of the blue tower under its booth. */
const TOWER_PLACES: readonly Point[] = Array.from({ length: 21 }, (_, i) => TOWER.x.up - 100 + i * 10)
  .flatMap((x) => Array.from({ length: 40 }, (_, k) => ({ x, y: BOOTH.y + lowered(1) + BOOTH.h + 30 + k * 7 })).filter((p) => p.y < FLOOR));
const MIC: Point = { x: TOWER.x.up, y: BOOTH.y + lowered(1) + 64 };

describe('a desk of the waiting room', () => {
  it('is found for whoever sits at it, and for nobody else: the papers of the last game lie there', () => {
    const { me, waiting } = screen(true);
    expect(waiting.seatAt(me, 'blue')).toMatchObject({ side: 'up' });
    expect(waiting.seatAt(me, 'red')).toBeNull();
    expect(screen(false).waiting.seatAt(me, 'blue')).toBeNull();
  });
});

describe('the hanging microphone', () => {
  it('is ours when it is let go where it hung, and nothing is sent while it is only held', () => {
    const { waiting, sent } = screen(true);
    waiting.down(MIC, 0);
    expect(sent).toEqual([]);
    waiting.up(MIC);
    expect(sent).toEqual([{ t: 'mic', team: 'blue' }]);
  });

  it('goes to the colleague it is carried to, never to ourselves by the way', () => {
    const { carry, friend } = screen(true);
    const came = new Set(TOWER_PLACES.map((to) => JSON.stringify(carry(MIC, to))));
    expect(came).toContain(JSON.stringify([{ t: 'mic', team: 'blue' }, { t: 'hand', to: friend }]));
    // Anywhere else it is our own seat that takes it, or nothing happens
    expect([...came].sort()).toEqual([[], [{ t: 'mic', team: 'blue' }], [{ t: 'mic', team: 'blue' }, { t: 'hand', to: friend }]].map((m) => JSON.stringify(m)).sort());
  });
});

describe('the shelf of the owls', () => {
  const free: Point = { x: W / 2, y: STAGE.owls.y - 24 };
  const press = (s: ReturnType<typeof screen>, at: Point): readonly ClientMessage[] => s.carry(at, at);
  it('takes nobody by accident: a press on an owl, its name plate or the wood is a game, only the free place is a decision', () => {
    for (const seated of [false, true]) {
      const s = screen(seated);
      for (const d of STAGE.owls.at) for (const y of [STAGE.owls.y - 50, STAGE.owls.y - 20, STAGE.owls.y - 2, STAGE.shelf.y + 15]) expect(press(s, { x: W / 2 + d, y })).toEqual([]);
      expect(press(s, free)).toEqual([{ t: 'seat', to: 'owl' }]);
    }
  });
  it('takes whoever carries themselves there, anywhere on it', () => {
    const s = screen(true);
    const own = s.waiting.seatAt(s.me, 'blue')!.seat;
    expect(s.carry({ x: own.x, y: own.y - 20 }, { x: W / 2 + STAGE.owls.at[1]!, y: STAGE.owls.y - 20 }).at(-1)).toEqual({ t: 'seat', to: 'owl' });
  });
  it('has no free place for whoever is there already, and lets them back to a tower', () => {
    const r = room(2);
    const [me] = r.seats;
    r.say(me!, { t: 'seat', to: 'owl' });
    const sent: ClientMessage[] = [];
    const waiting = createWaiting({ client: () => me!.client, send: (m) => sent.push(m), stage: createStage(() => {}), play: () => {}, copy: async () => true });
    waiting.tick(0.05);
    for (const at of [free, { x: W / 2, y: STAGE.shelf.y + 15 }]) { waiting.down(at, 0); waiting.up(at); }
    expect(sent).toEqual([]);
    const chair: Point = { x: TOWER.x.up, y: FLOOR - 60 };
    waiting.down(chair, 0);
    waiting.up(chair);
    expect(sent).toEqual([{ t: 'seat', to: 'blue' }]);
  });
});

describe('ourselves on our seat', () => {
  it('are carried to the other tower like our card, and a press alone sends nothing', () => {
    const { carry } = screen(true);
    const red = { x: TOWER.x.down, y: FLOOR - 60 };
    const moved = (from: Point): boolean => JSON.stringify(carry(from, red)) === JSON.stringify([{ t: 'seat', to: 'red' }]);
    // Wherever we can be picked up, which is our seat, a press that does not move sends nothing
    const ours = TOWER_PLACES.filter(moved);
    expect(ours.length).toBeGreaterThan(0);
    for (const at of ours) expect(carry(at, at)).toEqual([]);
  });
});

describe('our own card on the board', () => {
  const card = (): Point => { const at = slotAt(FROM_THE_MIDDLE[0]!); return { x: at.x, y: at.y }; };

  it('sends nothing on a press', () => {
    const { waiting, sent } = screen(false);
    waiting.down(card(), 0);
    waiting.up(card());
    expect(sent).toEqual([]);
  });

  it('sits us down in the tower it is carried to, and nowhere else', () => {
    const { carry } = screen(false);
    expect(carry(card(), { x: TOWER.x.up, y: FLOOR - 60 })).toEqual([{ t: 'seat', to: 'blue' }]);
    expect(carry(card(), { x: TOWER.x.down, y: FLOOR - 60 })).toEqual([{ t: 'seat', to: 'red' }]);
    expect(carry(card(), { x: card().x + CARD.w, y: card().y })).toEqual([]);
  });
});

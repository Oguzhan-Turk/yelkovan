import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEAM } from '../../team/config';
import { RoomScene } from './room-scene';
import { LINE, LineUse, SupportLine, type LineNow } from './support-line';

const ALONE: LineNow = { isAlone: true, isHeld: false, isKnown: false };
const COMPANY: LineNow = { ...ALONE, isAlone: false };
/** The moments at which it begins to ring, looked at ten times a second. */
function ringsOf(now: (time: number) => LineNow, { from = 0, until = 600 } = {}, line = new SupportLine()): number[] {
  const begins: number[] = [];
  for (let i = from * 10; i <= until * 10; i++) if (line.follow(i / 10, now(i / 10))) begins.push(i / 10);
  return begins;
}

describe('the support line', () => {
  it('rings three times for somebody alone, further and further apart, and then never again', () => {
    // Also for somebody who has been alone since the clock began
    for (const from of [0, 40]) expect(ringsOf(() => ALONE, { from, until: from + 3600 }).map((t) => t - from)).toEqual([2.5, 22.5, 72.5]);
    expect(ringsOf(() => COMPANY)).toEqual([]);
  });
  it('is seen to ring for as long as it is heard', () => {
    const line = new SupportLine();
    for (const [time, bell] of [[0, Infinity], [LINE.first, 0], [LINE.first + 1, 1], [LINE.first + LINE.rings + 0.1, Infinity]] as const) {
      line.follow(time, ALONE);
      expect(line.bell, String(time)).toBe(bell);
    }
  });
  it('rings once for somebody who knows it, also if they have only just got to know it', () => {
    expect(ringsOf(() => ({ ...ALONE, isKnown: true }))).toEqual([2.5]);
    expect(ringsOf((t) => ({ ...ALONE, isKnown: t > 10 }))).toEqual([2.5]);
  });
  it('does not begin again when company comes and goes', () => {
    // Every ten seconds somebody looks in for a while
    const restless = (t: number): LineNow => (t % 10 < 6 ? ALONE : COMPANY);
    expect(ringsOf(restless)).toHaveLength(3);
    expect(ringsOf((t) => ({ ...restless(t), isKnown: true }))).toEqual([2.5]);
    // Nor at once: whoever is alone again gets a moment first
    expect(ringsOf((t) => (t > 5 && t < 100 ? COMPANY : ALONE))).toEqual([2.5, 102.5, 152.5]);
  });
  it('rings once, not for all it has missed, when the page comes back', () => {
    const line = new SupportLine();
    expect([0, 500, 500.1, 501].map((t) => line.follow(t, ALONE))).toEqual([false, true, false, false]);
  });
  it('is heard to ring at least twice in the ear before anybody picks up, however often it has rung on the wall', () => {
    const line = new SupportLine();
    ringsOf(() => ALONE, {}, line);
    const held = ringsOf(() => ({ ...ALONE, isHeld: true }), { from: 601, until: 601 + TEAM.bots.line.ringMs / 1000 - 0.1 }, line);
    expect(held).toEqual([601, 602.5]);
    expect(line.isHeld).toBe(true);
    // Hung up: that does not wind it up again
    expect(ringsOf(() => ALONE, { from: 605, until: 900 }, line)).toEqual([]);
    expect(line.isHeld).toBe(false);
  });
});

describe('whether somebody has used it', () => {
  const storeOf = (kept = new Map<string, string>()) => ({ kept, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });

  it('is remembered on another evening', () => {
    const store = storeOf();
    const first = new LineUse(() => store);
    expect(first.isKnown).toBe(false);
    first.answered();
    expect(first.isKnown).toBe(true);
    expect([...store.kept.keys()]).toEqual(['nobetci.destek']);
    expect(new LineUse(() => store).isKnown).toBe(true);
  });
  it('does without a place to keep it, and with nonsense in it', () => {
    const none = new LineUse(() => { throw new Error('blocked'); });
    expect(none.isKnown).toBe(false);
    none.answered();
    expect(none.isKnown).toBe(true);
    for (const junk of ['', '{', 'null', '0']) expect(new LineUse(() => storeOf(new Map([['nobetci.destek', junk]]))).isKnown).toBe(false);
  });
});

describe('the waiting room', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('tells when the line rings and when it is answered, on its own clock', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const me = { id: 1, here: true, watch: false };
    const model = { id: 1, stage: { t: 'lobby' }, ringing: false, me, players: [me] as object[], lift: { game: 'night' } };
    const scene = new RoomScene({ getContext: () => null } as unknown as HTMLCanvasElement, model as never, {} as never, { calm: true, postcard: false });
    const heard: string[] = [];
    const wait = (from: number, to: number): void => {
      for (let ms = from; ms < to; ms += 100) {
        const what = scene.followLine(ms, false);
        if (what) heard.push(`${what} ${ms / 1000}`);
      }
    };
    wait(0, 200_000);
    expect(heard).toEqual(['rings 2.5', 'rings 22.5', 'rings 72.5']);
    model.ringing = true;
    wait(200_000, 203_000);
    model.ringing = false;
    model.players.push({ id: 2, bot: true, here: true });
    wait(203_000, 300_000);
    // To the second: a frame earlier or later is all the same
    expect(heard.slice(3).map((what) => what.split('.')[0])).toEqual(['rings 200', 'rings 201', 'answers 203']);
  });
});

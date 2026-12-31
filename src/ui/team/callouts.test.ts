import { describe, expect, it } from 'vitest';
import { Callouts, type Colleague } from './callouts';

const FAR = { x: 90, y: 90 };
const ME = { x: 20, y: 50 };
const mate = (over: Partial<Colleague> = {}): Colleague => ({ id: 7, at: FAR, involved: false, leaving: false, ...over });

/** A room that has been open for a while with this co-worker in it. */
function room() {
  const callouts = new Callouts();
  let now = 0;
  const at = (seconds: number, over: Partial<Colleague> = {}, hovered: number | null = null, own: typeof ME | null = ME) => {
    now += seconds;
    return callouts.follow([mate(over)], { now, own, scale: 0.62, hovered }).get(7);
  };
  at(0);
  at(5);
  return { callouts, at, now: () => now };
}

describe('the names of co-workers', () => {
  it('are not there by default, also right after we have come in', () => {
    const { at } = room();
    expect(at(1)).toBe('badge');
    expect(new Callouts().follow([mate()], { now: 0, own: ME, scale: 1, hovered: null }).get(7)).toBe('badge');
  });

  it('come for the mouse and before all others, and go soon after it', () => {
    const { at } = room();
    expect(at(1, {}, 7)).toBe('first');
    expect(at(0.1, {}, 8)).toBe('name');
    expect(at(1)).toBe('badge');
  });

  it('come for a finger, for three seconds', () => {
    const { callouts, at, now } = room();
    callouts.tap(7, now());
    expect(at(0.1)).toBe('first');
    expect(at(2.5)).toBe('first');
    expect(at(2)).toBe('badge');
  });

  it('come when they are near, and do not flicker on the line', () => {
    const { at } = room();
    expect(at(1, { at: { x: 27, y: 50 } })).toBe('name');
    // Just outside of where it came, again and again
    for (let i = 0; i < 20; i++) expect(at(1, { at: { x: 27.6 + (i % 2) * 0.4, y: 50 } })).toBe('name');
    at(1, { at: FAR });
    expect(at(1, { at: FAR })).toBe('badge');
    expect(at(1, { at: { x: 28, y: 50 } })).toBe('badge');
    // A camera is near nobody
    expect(at(1, { at: ME }, null, null)).toBe('badge');
  });

  it('come for the three nearest at most, and not for others in turn', () => {
    const callouts = new Callouts();
    const named = (now: number, sway: number) => {
      const mates = Array.from({ length: 6 }, (_, i) => mate({ id: i + 1, at: { x: 20 + 3 + i * 0.2 + (i % 2 ? sway : -sway), y: 50 } }));
      return [...callouts.follow(mates, { now, own: ME, scale: 0.62, hovered: null })].filter(([, c]) => c !== 'badge').map(([id]) => id).join();
    };
    named(0, 0);
    const first = named(2, 0);
    expect(first).toBe('1,2,3');
    for (let i = 0; i < 30; i++) expect(named(3 + i, i % 2 ? 0.2 : -0.2)).toBe(first);
  });

  it('come with the phone, a dance or a verdict', () => {
    const { at } = room();
    expect(at(1, { involved: true })).toBe('name');
    expect(at(60, { involved: true })).toBe('name');
    expect(at(1)).toBe('badge');
  });

  it('come for a moment when somebody arrives or leaves', () => {
    const callouts = new Callouts();
    const seen = (now: number, mates: readonly Colleague[]) => callouts.follow(mates, { now, own: ME, scale: 0.62, hovered: null });
    seen(0, []);
    expect(seen(10, [mate()]).get(7)).toBe('name');
    expect(seen(12, [mate()]).get(7)).toBe('name');
    expect(seen(13.5, [mate()]).get(7)).toBe('badge');
    expect(seen(20, [mate({ leaving: true })]).get(7)).toBe('name');
    seen(22.4, [mate({ leaving: true })]);
    expect(seen(23.5, [mate({ leaving: true })]).get(7)).toBe('badge');
    // In the next room they are old news again
    callouts.clear();
    expect(seen(30, [mate()]).get(7)).toBe('badge');
  });
});

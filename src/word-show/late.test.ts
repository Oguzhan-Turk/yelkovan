import { describe, expect, it } from 'vitest';
import { WORD_PROTOCOL, encodeClient } from '../word-game/protocol';
import { createLate } from './late';
import { asked } from './model';
import { Seat, game } from './testing';

const shelf = () => {
  const kept = new Map<string, string>();
  return () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
};
/** Somebody who opens the page while a game runs. */
function comer() {
  const g = game();
  const seat = new Seat(g.now);
  g.host.open(seat, g.now());
  g.host.message(seat, encodeClient({ t: 'hello', v: WORD_PROTOCOL, name: 'Geç', look: 'blue', key: null }), g.now());
  return { g, seat };
}

describe('the plate for whoever comes in the middle of a game', () => {
  it('is shown to them, and again after a reload', () => {
    const { seat } = comer();
    const kept = shelf();
    const page = createLate(kept);
    page.see(seat.client, 'a');
    expect(page.shows(seat.client)).toBe(true);
    const reloaded = createLate(kept);
    reloaded.see(seat.client, 'a');
    expect(reloaded.shows(seat.client)).toBe(true);
  });

  it('is not for whoever was there at the start, nor after they reload', () => {
    const g = game();
    const owl = g.owl;
    const kept = shelf();
    const page = createLate(kept);
    // The page was there before the game
    page.see({ ...owl.client, view: null, room: { ...owl.client.room!, phase: 'waiting' } }, 'a');
    const unsaid = { ...owl.client, room: { ...owl.client.room!, people: owl.client.room!.people.map((p) => (p.id === owl.client.me ? { ...p, seat: null } : p)) } };
    page.see(unsaid, 'a');
    expect(page.shows(unsaid)).toBe(false);
    const reloaded = createLate(kept);
    reloaded.see(unsaid, 'a');
    expect(reloaded.shows(unsaid)).toBe(false);
  });

  it('promises nothing when nothing can be kept', () => {
    const { seat } = comer();
    const page = createLate(() => { throw new Error('no storage'); });
    page.see(seat.client, 'a');
    expect(page.shows(seat.client)).toBe(false);
  });

  it('goes when they say that they only watch, and the asking waits for the answer of the room', () => {
    const { g, seat } = comer();
    const page = createLate(shelf());
    page.see(seat.client, 'a');
    const [sent] = asked(seat.client, { t: 'sit', to: 'owl' }, g.now());
    expect(sent.sent).toHaveLength(1);
    g.say(seat, { t: 'sit', to: 'owl' }, 0);
    page.see(seat.client, 'a');
    expect(seat.client.room!.people.find((p) => p.id === seat.client.me)?.seat).toBe('owl');
    expect(page.shows(seat.client)).toBe(false);
  });
});

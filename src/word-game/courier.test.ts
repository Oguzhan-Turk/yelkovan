import { describe, expect, it } from 'vitest';
import type { Answer, Errand } from '../team/studio';
import { Courier, MOST, RETRY_MS, type Kept } from './courier';

const ANSWER: Answer = { evening: 1, known: [], names: [], draw: null, pace: null };
const game = (id: string): Errand => ({ t: 'game', game: { id, people: [], tally: { winner: 'blue', why: 'words', near: false, people: [], clues: [], cards: [], pace: null, seconds: 0, turns: [] } }, at: 0 });
const nameOf = (e: Errand): string => (e.t === 'game' ? e.game.id : e.t);
const settle = async (): Promise<void> => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

function carrying(before: readonly Kept[] = []) {
  const log: string[] = [];
  const alarms: { act: () => void; ms: number }[] = [];
  const state = { reachable: true, stored: before };
  const courier = new Courier({
    ask: async (e) => { log.push(`ask ${nameOf(e)}`); if (!state.reachable) throw new Error('away'); return ANSWER; },
    tell: (e, a) => log.push(`${a ? 'told' : 'nothing'} ${nameOf(e)}`),
    later: (act, ms) => alarms.push({ act, ms }),
    store: (kept) => (state.stored = kept),
  });
  if (before.length) courier.restore(before);
  const heard = async (): Promise<string[]> => { await settle(); return log.splice(0); };
  return { courier, state, alarms, heard };
}

describe('the way to the building', () => {
  it('one thing after the other, and one look for many', async () => {
    const { courier, heard } = carrying();
    courier.send({ t: 'look' });
    courier.send({ t: 'look' });
    courier.send({ t: 'look' });
    courier.send(game('a'));
    expect(await heard()).toEqual(['ask look', 'told look', 'ask a', 'told a', 'ask look', 'told look']);
  });
  it('a game that does not arrive is tried again, twice, and then with the next; the order stays', async () => {
    const { courier, state, alarms, heard } = carrying();
    state.reachable = false;
    courier.send(game('a'));
    expect(await heard()).toEqual(['ask a']);
    // The rest does not wait for it
    courier.send({ t: 'look' });
    expect(await heard()).toEqual(['ask look', 'nothing look']);
    alarms[0]!.act();
    expect(await heard()).toEqual(['ask a']);
    alarms[1]!.act();
    expect(await heard()).toEqual(['ask a']);
    expect(alarms.map((a) => a.ms)).toEqual([...RETRY_MS]);
    state.reachable = true;
    courier.send(game('b'));
    expect(await heard()).toEqual(['ask a', 'told a', 'ask b', 'told b']);
  });
  it('tries what waits again as soon as the building has answered anything, and how far the words have come too', async () => {
    const { courier, state, alarms, heard } = carrying();
    state.reachable = false;
    courier.send({ t: 'drawn', draw: { base: 1, game: 1, list: 'x' }, pace: null });
    courier.send(game('a'));
    await heard();
    for (const a of alarms) a.act();
    await heard();
    for (const a of alarms) a.act();
    await heard();
    courier.send({ t: 'drawn', draw: { base: 1, game: 2, list: 'x' }, pace: null });
    await heard();
    state.reachable = true;
    courier.send({ t: 'look' });
    // Only the latest word of the words
    expect(await heard()).toEqual(['ask look', 'told look', 'ask a', 'told a', 'ask drawn', 'told drawn']);
    courier.send({ t: 'look' });
    expect(await heard()).toEqual(['ask look', 'told look']);
  });
  it('writes down what has not arrived, and forgets it when it has', async () => {
    const { courier, state, heard } = carrying();
    courier.send(game('a'));
    expect(state.stored.map(nameOf)).toEqual(['a']);
    await heard();
    expect(state.stored).toEqual([]);
    state.reachable = false;
    for (let i = 0; i < MOST + 5; i++) courier.send(game(`g${i}`));
    await heard();
    expect(state.stored).toHaveLength(MOST + 1);
  });
  it('delivers in its next life what it could not in this one, in order and before anything new', async () => {
    const first = carrying();
    first.state.reachable = false;
    first.courier.send(game('a'));
    first.courier.send(game('b'));
    await first.heard();
    const second = carrying(first.state.stored);
    second.courier.send(game('c'));
    expect(await second.heard()).toEqual(['ask a', 'told a', 'ask b', 'told b', 'ask c', 'told c']);
    expect(second.state.stored).toEqual([]);
  });
  it('a nudge tries once more when the retries are used up, and is over when that is settled', async () => {
    const { courier, state, alarms, heard } = carrying();
    state.reachable = false;
    courier.send(game('a'));
    for (let i = 0; i < RETRY_MS.length; i++) { await heard(); alarms[i]!.act(); }
    await heard();
    await courier.nudge();
    expect(await heard()).toEqual(['ask a']);
    state.reachable = true;
    await courier.nudge();
    expect(await heard()).toEqual(['ask a', 'told a']);
    expect(state.stored).toEqual([]);
  });
});

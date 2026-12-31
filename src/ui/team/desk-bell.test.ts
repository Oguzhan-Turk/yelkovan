import { describe, expect, it, vi } from 'vitest';
import { TEAM } from '../../team/config';
import { LOBBY_OBJECTS } from '../../team/lobby-objects';
import { BELL_SHOWS, lobbyLife } from '../team-art/lobby-life';
import { playCue } from './cues';
import { DeskBell, pressedAgain } from './desk-bell';

const { x, y } = LOBBY_OBJECTS.bell.front();
/** Who stands at the bell since when, and until when, in seconds; -Infinity: since before we came. */
type Visit = readonly [id: number, from: number, to?: number];

/** What is heard, and when, of the visits to the bell, at 50 frames a second. `takenAt`: the cat has it since then. */
function heard(visits: readonly Visit[], { from = 0, until = 20, takenAt = Infinity } = {}, bell = new DeskBell()): (readonly [what: number | 'cat', at: number])[] {
  const out: (readonly [number | 'cat', number])[] = [];
  for (let i = Math.round(from * 50); i <= until * 50; i++) {
    const now = i / 50;
    const guests = visits.filter(([, since, to = Infinity]) => now >= since && now < to).map(([id, since]) => ({ id, name: 'x', at: { x, y }, still: now - since }));
    const fun = { pager: null, slices: 8, eating: [], bell: now >= takenAt ? takenAt * 1000 + TEAM.lobby.bell.goneMs : 0 };
    const cue = bell.follow(lobbyLife(guests, { fun, present: 1, now: now * 1000 }).bell, now);
    if (cue) out.push([cue.cue === 'deskBell' ? cue.by : 'cat', now]);
  }
  return out;
}
const near = (seconds: number): number => expect.closeTo(seconds, 1) as number;

describe('the desk bell', () => {
  it('sounds once when the picture begins to ring, however long somebody stays', () => {
    expect(heard([[1, 2]])).toEqual([[1, near(2 + BELL_SHOWS.dings)]]);
    expect(heard([[1, 2, 2.3]])).toEqual([]);
  });
  it('sounds again for whoever comes next, or comes back, and not when they leave', () => {
    expect(heard([[1, 2], [2, 5, 7]]).map(([id]) => id)).toEqual([1, 2]);
    expect(heard([[1, 2], [2, 2.6, 2.8]]).map(([id]) => id)).toEqual([1]);
    expect(heard([[1, 2, 4], [1, 6]]).map(([id]) => id)).toEqual([1, 1]);
  });
  it('is silent for whoever comes in to somebody who already stands there, and comes back to the page too late', () => {
    expect(heard([[1, -Infinity]])).toEqual([]);
    expect(heard([[1, 2]], { from: 4 })).toEqual([]);
  });
  it('is not there to ring once the cat has it, which grumbles once', () => {
    expect(heard([[1, 6]], { takenAt: 3 })).toEqual([['cat', near(3)]]);
    // Long gone when we come in
    expect(heard([[1, 6]], { takenAt: -20 })).toEqual([]);
    // And again another time
    const bell = new DeskBell();
    expect(heard([], { takenAt: 3 }, bell)).toHaveLength(1);
    expect(heard([], { from: 90, until: 110, takenAt: 100 }, bell)).toEqual([['cat', near(100)]]);
  });
  it('rings at every press of whoever stands at it, and not once the cat has it', () => {
    const bell = new DeskBell();
    const presses = [5, 5.6, 9];
    const at: number[] = [];
    for (let i = 100; i < 600; i++) {
      const now = i / 50;
      const rung = { rung: now - 2, by: 1, stolen: Infinity, gone: false };
      const last = Math.max(-Infinity, ...presses.filter((p) => p <= now));
      if (bell.follow(pressedAgain(rung, now - last, 1), now)) at.push(now);
    }
    expect(at).toEqual([near(2 + BELL_SHOWS.dings), ...presses.map(near)]);
    const gone = { rung: Infinity, by: null, stolen: 3, gone: true };
    expect(pressedAgain(gone, 0, 1)).toBe(gone);
  });
  it('is softer when somebody else rings it', () => {
    const play = vi.fn();
    playCue({ play } as never, 'deskBell', 1, true);
    playCue({ play } as never, 'deskBell', 1, false);
    expect(play.mock.calls).toEqual([['ding', 1, { signal: false }], ['ding', 1, { whose: 'others' }]]);
  });
});

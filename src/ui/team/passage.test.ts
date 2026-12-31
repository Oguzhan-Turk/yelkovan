import { describe, expect, it } from 'vitest';
import { betweenPlans, closedPlan, lobbyPlan, openPlan, rowsOf } from '../team-art/house-plan';
import type { HouseMoment } from './house-picture';
import { PASSAGE, foldLobby, onTheWay } from './passage';

const TAKEN = { top: 0, right: 0, bottom: 0 };
describe('from the waiting room to our floor', () => {
  for (const [w, h] of [[1173, 781], [375, 812], [2560, 1440]] as const) it(`is one movement without a cut on ${w}x${h}`, () => {
    const lobby = lobbyPlan(w, h, 3, TAKEN);
    const rest = openPlan(w, h, 3, 1, TAKEN);
    const closed = { ...closedPlan(w, h, 3, TAKEN, rest.unit * 0.94), street: rest.street, middle: rest.middle };
    // The ground floor and what is over it begin where they were
    const [first, was] = [rowsOf(foldLobby(lobby, closed, 0)), rowsOf(lobby)];
    expect(first.lobby).toEqual(was.room);
    expect(first.floors.map((r) => r.y)).toEqual(was.floors.slice(1).map((r) => r.y));
    // and end as the house whose floor opens next
    const [last, next] = [rowsOf(foldLobby(lobby, closed, 1)), rowsOf(betweenPlans({ ...closed, open: 1 }, rest, 0))];
    expect([last.floors, last.lobby, last.base, last.roof]).toEqual([next.floors, next.lobby, next.base, next.roof]);
    // Always all of it: nothing of the ground floor grows on the way
    let before = Infinity;
    for (let t = 0; t <= 1; t += 0.02) {
      const { lobby: row } = rowsOf(foldLobby(lobby, closed, t));
      expect(row.h).toBeLessThanOrEqual(before);
      before = row.h;
    }
  });
  it('has us go up in the lit cabin, and nobody is there or lit before that', () => {
    const plan = closedPlan(1000, 800, 3, TAKEN);
    const pane = { light: 1, flickers: false, alarm: 0.5, calls: false };
    const m = { plan, rest: plan, floors: [0, 1, 2].map((index) => ({ index, mood: 'well', percent: '', panes: [pane], people: [{ id: 'Su' }] })), outside: [0, 0, 0], light: () => [0, 0, 0], cabin: null } as unknown as HouseMoment;
    const at = (age: number) => onTheWay(m, age, { floor: 2, riders: [], from: plan, room: {} as CanvasImageSource });
    expect(at(0)).toMatchObject({ moving: true, cabin: null, folding: { shown: 1 } });
    expect(at(0.3).floors.every((f) => f.people.length === 0 && f.panes[0]!.light < 0.2 && f.panes[0]!.alarm === null)).toBe(true);
    const levels = [0.6, 0.8, 1, 1.2].map((age) => at(age).cabin!.level);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    expect(levels.at(-1)).toBe(3);
    const after = at(PASSAGE.opens + 0.2);
    expect(after.floors).toEqual(m.floors);
    expect([after.cabin, after.folding, after.moving]).toEqual([null, undefined, undefined]);
  });
});

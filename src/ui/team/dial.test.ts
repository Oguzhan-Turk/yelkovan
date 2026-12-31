import { describe, expect, it } from 'vitest';
import { NEW_LIFT, type LiftNow } from '../../team/lift';
import type { ClientMessage } from '../../team/protocol';
import { Dial } from './dial';

describe('setting the lift over a slow line', () => {
  const setUp = () => {
    const model: { lift: LiftNow } = { lift: NEW_LIFT };
    const sent: ClientMessage[] = [];
    const clock = { now: 0 };
    return { model, sent, clock, dial: new Dial(model, (m) => sent.push(m), () => clock.now) };
  };
  it('counts every press, also before the room has answered the first', () => {
    const { dial, sent } = setUp();
    for (let i = 0; i < 2; i++) dial.turn({ nights: dial.setting.nights + 1 });
    dial.turn({ game: 'words' });
    expect(sent.at(-1)).toEqual({ t: 'dial', game: 'words', nights: NEW_LIFT.nights + 2 });
  });
  it('goes by the room again once it has answered, or has not', () => {
    const { dial, model, clock } = setUp();
    dial.turn({ nights: 5 });
    model.lift = { ...NEW_LIFT, nights: 5 };
    expect(dial.setting.nights).toBe(5);
    model.lift = { ...NEW_LIFT, nights: 2 };
    expect(dial.setting.nights).toBe(2);
    dial.turn({ nights: 6 });
    expect(dial.setting.nights).toBe(6);
    clock.now = 3_001;
    expect(dial.setting.nights).toBe(2);
  });
});

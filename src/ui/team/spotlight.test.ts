import { describe, expect, it } from 'vitest';
import type { FloorBrief } from '../../team/protocol';
import { FRESH_MS, Spotlight, callStrength, focusOf, type Sight } from './spotlight';

const NOW = 100_000;
const floor = (over: Partial<FloorBrief> = {}): FloorBrief => ({ meter: 100_000, score: 0, alive: true, heads: 4, guests: 0, help: 0, chain: 0, danger: false, rings: [], lamps: 0, who: [], ...over });
const ringing = (station: string, left: number, lasts = 24_000) => ({ station, ends: NOW + left, lasts });
const old = ringing('arama', 12_000);
const urgent = ringing('odeme', 3_000);
const fresh = ringing('giris', 23_500);
const calling = [floor(), floor({ help: NOW + 4_000 }), floor()];
const sight = (over: Partial<Sight>): Sight => ({ now: NOW, dark: false, fallen: false, alarms: [], mine: null, brief: [floor(), floor(), floor()], at: 0, ...over });

describe('the one brightest place', () => {
  it('is the lift while the fuse is out, whatever rings', () => {
    expect(focusOf(sight({ dark: true, alarms: [old, fresh], mine: 'arama', brief: calling }))).toEqual({ k: 'lift' });
  });
  it('is the alarm we stand at, before anything new and before a call', () => {
    expect(focusOf(sight({ alarms: [old, fresh, urgent], mine: 'arama', brief: calling }))).toEqual({ k: 'mine', station: 'arama' });
  });
  it('is a new alarm here, before a call from another floor', () => {
    expect(focusOf(sight({ alarms: [old, fresh], brief: calling }))).toEqual({ k: 'fresh', station: 'giris' });
    expect(focusOf(sight({ alarms: [old, ringing('giris', 24_000 - FRESH_MS - 1)], brief: calling }))).toEqual({ k: 'call', floor: 1 });
  });
  it('is the call, before what has been ringing here for a while', () => {
    expect(focusOf(sight({ alarms: [old, urgent], brief: calling }))).toEqual({ k: 'call', floor: 1 });
  });
  it('is what has the least time left, and at last nothing', () => {
    expect(focusOf(sight({ alarms: [old, urgent] }))).toEqual({ k: 'waiting', station: 'odeme' });
    expect(focusOf(sight({}))).toEqual({ k: 'quiet' });
  });
  it('is not our own call, nor that of a floor whose light is out, nor an alarm on a floor that has fallen', () => {
    expect(focusOf(sight({ brief: calling, at: 1 }))).toEqual({ k: 'quiet' });
    expect(focusOf(sight({ brief: [floor(), floor({ alive: false, help: NOW + 4_000 })] }))).toEqual({ k: 'quiet' });
    expect(focusOf(sight({ alarms: [fresh], fallen: true }))).toEqual({ k: 'quiet' });
  });

  it('moves over without a jump, and there is never more light than for one', () => {
    const spot = new Spotlight();
    for (let i = 0; i < 90; i++) spot.follow({ k: 'mine', station: 'arama' }, 1 / 60, false);
    expect(spot.station('arama')).toBeGreaterThan(0.95);
    let before = spot.station('arama');
    for (let i = 0; i < 90; i++) {
      spot.follow({ k: 'call', floor: 1 }, 1 / 60, false);
      expect(Math.abs(spot.station('arama') - before)).toBeLessThan(0.13);
      before = spot.station('arama');
    }
    expect(spot.calls).toBeGreaterThan(0.95);
    expect(spot.stations).toBeLessThan(0.05);
  });

  it('lets a call thin out at its end', () => {
    expect(callStrength(NOW + 5_000, NOW)).toBe(1);
    expect(callStrength(NOW + 450, NOW)).toBeCloseTo(0.5);
    expect(callStrength(0, NOW)).toBe(0);
  });
});

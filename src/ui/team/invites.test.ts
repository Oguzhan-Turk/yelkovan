import { describe, expect, it } from 'vitest';
import { LOITER_MS, giverFor, isIdle, nearestHand, takerFor, type Someone } from './invites';

const one = (id: number, x: number, y: number, over: Partial<Someone> = {}): Someone => ({ id, at: { x, y }, hands: null, walking: false, energy: 80, ...over });
const TONER = [{ front: { x: 22, y: 48 }, thing: 'toner' as const }];

describe('whose hand reaches out for what we carry', () => {
  const taker = (others: readonly Someone[], at = { x: 60, y: 60 }, hands: 'toner' | 'cable' | 'coffee' | null = 'toner') => takerFor({ at, hands }, others, TONER, 12);

  it('is whoever stands where it is missing, however far', () => {
    expect(taker([one(2, 58, 58), one(3, 23, 49)])).toBe(3);
  });

  it('or somebody free who is well on the way there', () => {
    expect(taker([one(2, 40, 55), one(3, 75, 60)])).toBe(2);
    expect(taker([one(2, 58, 60)])).toBeNull();
    expect(taker([one(2, 40, 55, { hands: 'cable' }), one(3, 41, 55, { walking: true })])).toBeNull();
  });

  it('is nobody when we are there ourselves, or when nothing lacks it', () => {
    expect(taker([one(2, 23, 49)], { x: 24, y: 50 })).toBeNull();
    expect(taker([one(2, 23, 49)], undefined, 'cable')).toBeNull();
    expect(taker([one(2, 23, 49)], undefined, null)).toBeNull();
  });

  it('for a cup it is the nearest who is tired', () => {
    expect(taker([one(2, 55, 60), one(3, 45, 60, { energy: 30 })], undefined, 'coffee')).toBe(3);
  });
});

it('somebody who comes with what we are waiting for is the one to look at', () => {
  const others = [one(2, 40, 50, { hands: 'toner' }), one(3, 26, 50, { hands: 'cable' }), one(4, 90, 80, { hands: 'toner' })];
  expect(giverFor({ at: { x: 22, y: 48 }, hands: null }, others, 'toner')).toBe(2);
  expect(giverFor({ at: { x: 22, y: 48 }, hands: 'spare' }, others, 'toner')).toBeNull();
  expect(giverFor({ at: { x: 22, y: 48 }, hands: null }, others, null)).toBeNull();
  expect(giverFor({ at: { x: 22, y: 48 }, hands: null }, [others[2]!], 'toner')).toBeNull();
});

it('the floor offers to take what nobody wants, after a while, and never what somebody does', () => {
  const none = new Set<'toner'>();
  expect(isIdle('toner', LOITER_MS - 1, none, null)).toBe(false);
  expect(isIdle('toner', LOITER_MS, none, null)).toBe(true);
  expect(isIdle('toner', 60_000, new Set(['toner'] as const), null)).toBe(false);
  expect(isIdle('coffee', 60_000, none, 4)).toBe(false);
  // What belongs to another floor cannot be put down, and a tool may take its time
  expect(isIdle('flower', 60_000, none, null)).toBe(false);
  expect(isIdle('lock', LOITER_MS, none, null)).toBe(false);
});

it('a key means the nearest who can take it, or, with free hands, who has something', () => {
  const others = [one(2, 50, 50, { hands: 'cable' }), one(3, 60, 50), one(4, 95, 50)];
  expect(nearestHand({ at: { x: 48, y: 50 }, hands: 'toner' }, others)).toBe(3);
  expect(nearestHand({ at: { x: 58, y: 50 }, hands: null }, others)).toBe(2);
  expect(nearestHand({ at: { x: 48, y: 50 }, hands: 'flower' }, others)).toBeNull();
  expect(nearestHand({ at: { x: 20, y: 85 }, hands: null }, [others[2]!])).toBeNull();
});

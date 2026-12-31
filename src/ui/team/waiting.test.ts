import { expect, it } from 'vitest';
import { DRAIN_S, Waiting } from './waiting';

const at = { spot: { x: 20, y: 40 }, walking: false, hands: null };
const off = { ...at, spot: { x: 24, y: 40 }, walking: true };

it('whoever leaves a ring that is not full sees it run empty where they stood, and the thing go back', () => {
  const w = new Waiting();
  expect(w.follow({ share: 0.6, thing: 'cable' }, at, 1)).toBe(false);
  expect(w.risen('cable', 1)).toBe(0.6);
  expect(w.follow(null, off, 1.1)).toBe(true);
  expect(w.follow(null, off, 1.2)).toBe(false);
  const half = w.drain(1.1 + DRAIN_S / 2)!;
  expect(half.spot).toEqual(at.spot);
  expect(half.share).toBeCloseTo(0.3);
  expect(w.risen('cable', 1.1 + DRAIN_S / 2)).toBeCloseTo(0.3);
  expect(w.drain(1.1 + DRAIN_S)).toBeNull();
});

it('says nothing to those who only pass, who have got it, or whom it still reaches', () => {
  const w = new Waiting();
  w.follow({ share: 0.05, thing: 'cable' }, at, 1);
  expect(w.follow(null, off, 1.1)).toBe(false);
  w.follow({ share: 0.96, thing: 'cable' }, at, 2);
  expect(w.follow(null, { ...off, hands: 'cable' }, 2.1)).toBe(false);
  w.follow({ share: 0.96, thing: 'cable' }, at, 3);
  expect(w.follow(null, off, 3.1)).toBe(true);
  // The room has given it to us all the same
  w.follow(null, { ...off, hands: 'cable' }, 3.2);
  expect(w.drain(3.2)).toBeNull();
  // It has gone by itself: nobody has left anything
  w.follow({ share: 0.5, thing: null }, at, 4);
  expect(w.follow(null, at, 4.1)).toBe(false);
});

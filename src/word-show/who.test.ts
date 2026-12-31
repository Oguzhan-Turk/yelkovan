import { expect, it } from 'vitest';
import { newPlayerId, whoseOf, whoseTrial } from './who';

it('a name for trying out has one id of its own, the profile has its own', () => {
  const kept = new Map<string, string>();
  const shelf = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  const ece = whoseTrial('Ece', shelf);
  expect(ece.who).toMatch(/^[0-9a-f]{32}$/);
  expect(whoseTrial('Ece', shelf)).toEqual(ece);
  expect(whoseTrial('Can', shelf)).not.toEqual(ece);
  expect(whoseTrial('Ece', () => { throw new Error('blocked'); }, () => 'a'.repeat(32))).toEqual({ who: 'a'.repeat(32) });
  const who = newPlayerId();
  expect([whoseOf({ playerId: null, formerIds: [] }), whoseOf({ playerId: who, formerIds: [] }), whoseOf({ playerId: who, formerIds: ['b'.repeat(32)] })]).toEqual([{}, { who }, { who, former: ['b'.repeat(32)] }]);
});

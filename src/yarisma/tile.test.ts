import { describe, expect, it } from 'vitest';
import { formOf, standsOut, twoLines, type CardLook, type State } from './tile';

describe('two words on a card', () => {
  it('are cut at the space nearest their middle, and one word is not cut', () => {
    expect(twoLines('NASREDDİN HOCA')).toEqual(['NASREDDİN', 'HOCA']);
    expect(twoLines('BİR İKİ ÜÇDÖRT')).toEqual(['BİR İKİ', 'ÜÇDÖRT']);
    expect(twoLines('BATTANİYE')).toBeNull();
  });
});

/** docs/kelime-oyunu.md §12: every state can be told apart without its colour. */
describe('the form of a card', () => {
  const STATES: readonly (readonly [string, State, CardLook])[] = [
    ['closed', undefined, {}],
    ['ready', undefined, { ready: 0.5 }],
    ['pale', undefined, { pale: true }],
    ['opened blue', 'up', {}],
    ['opened red', 'down', {}],
    ['opened nobody', 'dull', {}],
    ['opened cat', 'cat', {}],
    ['kept blue', undefined, { key: 'up' }],
    ['kept red', undefined, { key: 'down' }],
    ['kept cat', undefined, { key: 'cat' }],
  ];

  it('is different for every state', () => {
    const forms = STATES.map(([, state, look]) => JSON.stringify(formOf(state, look)));
    expect(new Set(forms).size).toBe(STATES.length);
  });

  it('lets a word of nobody look like any other where the key is all one sees', () => {
    expect(formOf(undefined, { key: 'dull' })).toEqual(formOf(undefined));
  });

  it('points an opened card, and bands a closed one, to the tower of its team', () => {
    expect([formOf('up').point, formOf('down').point]).toEqual([-1, 1]);
    expect([formOf(undefined, { key: 'up' }).band, formOf(undefined, { key: 'down' }).band]).toEqual([-1, 1]);
  });

  it('does not come loose for being called or hovered over', () => {
    expect(formOf(undefined, { call: 1, up: 1 })).toEqual(formOf(undefined));
  });

  it('sinks a turned card into its bay and lands it a little too deep', () => {
    expect(standsOut(0)).toBe(6);
    expect(standsOut(0.62)).toBeCloseTo(0);
    expect(standsOut(0.8)).toBeLessThan(0);
    expect(standsOut(1)).toBe(0);
  });
});

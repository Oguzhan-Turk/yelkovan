import { afterEach, describe, expect, it, vi } from 'vitest';
import page from '../../index.html?raw';
import emblem from '../../public/favicon.svg?raw';
import { wordmark } from './identity';
import { fakePage, type FakeElement } from './testing-dom';

afterEach(() => vi.unstubAllGlobals());

const mark = (): FakeElement => {
  fakePage();
  return wordmark() as unknown as FakeElement;
};

describe('the name of the game', () => {
  it('is read and shown as Yelkovan', () => {
    const [read, shown] = mark().children as FakeElement[];
    expect(read!.textContent).toBe('Yelkovan');
    expect(shown!.textContent).toBe('Yelkovan');
  });

  it('has a clock for its "o", with only the minute hand burning', () => {
    const name = mark();
    expect(name.byClass('wordmark__o')[0]!.textContent).toBe('o');
    const lit = name.byClass('is-lit');
    expect(lit).toHaveLength(1);
    expect(lit[0]!.classes).toContain('wordmark__hand');
  });

  it('is what the browser tab and the icon are called', () => {
    expect(page).toContain('<title>Yelkovan</title>');
    expect(page).toContain('content="Gece uyumayan kasaba. Ekibinle plazada buluş, kendi evinde tek başına oyna."');
    expect(emblem).toContain('<title>Yelkovan: karanlık bir binada yanan tek pencere</title>');
  });
});

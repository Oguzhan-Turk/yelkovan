import { expect, test } from 'vitest';
import source from './kelimeler.txt?raw';
import { WORDS } from './word-list';

test('the words are those of the file, none changed, left out or added', () => {
  expect(WORDS.join('\n') + '\n').toBe(source);
});

test('four hundred words, none twice, each fit for a card', () => {
  expect(WORDS).toHaveLength(400);
  expect(new Set(WORDS).size).toBe(400);
  for (const word of WORDS) {
    expect(word).toMatch(/^[A-ZÇĞİÖŞÜÂÎÛ]+( [A-ZÇĞİÖŞÜÂÎÛ]+)?$/);
    expect(word.toLocaleLowerCase('tr').toLocaleUpperCase('tr')).toBe(word);
  }
});

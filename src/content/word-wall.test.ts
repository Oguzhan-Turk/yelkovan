import { describe, expect, it } from 'vitest';
import { TITLE_IDS } from '../team/word-titles';
import { atName, inThem, ofName, ofThem, sized } from './suffix';
import { newsLine, titleLine, WORD_TITLES } from './word-wall';

/** The design notes are not in every copy of the repository; without them there is no approved list to hold the code against. */
const NOTES = import.meta.glob<string>('../../docs/*.md', { query: '?raw', import: 'default', eager: true });
const design = NOTES['../../docs/kelime-oyunu.md'] ?? '';

describe('endings', () => {
  it('of names', () => {
    expect(['Ece', 'Can', 'Ali', 'Oğuz', 'Gül', 'Ayşe', 'Umut', 'IŞIK', 'BİLGİ', 'Banu', 'Can2', 'Naz 6', 'Mrt', '🙂'].map(ofName))
      .toEqual(["Ece'nin", "Can'ın", "Ali'nin", "Oğuz'un", "Gül'ün", "Ayşe'nin", "Umut'un", "IŞIK'ın", "BİLGİ'nin", "Banu'nun", "Can2'nin", "Naz 6'nın", "Mrt'nin", "🙂'nin"]);
    expect(['Ece', 'Can', 'Umut', 'Zeynep', 'Gül', 'Barış', 'Can3', 'Mrt'].map(atName)).toEqual(["Ece'de", "Can'da", "Umut'ta", "Zeynep'te", "Gül'de", "Barış'ta", "Can3'te", "Mrt'de"]);
  });
  it('of numbers', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40].map(ofThem)).toEqual(["1'i", "2'si", "3'ü", "4'ü", "5'i", "6'sı", "7'si", "8'i", "9'u", "10'u", "20'si", "30'u", "40'ı"]);
    expect([3, 4, 5, 6, 7, 8, 9, 10].map(inThem)).toEqual(["3'ünde", "4'ünde", "5'inde", "6'sında", "7'sinde", "8'inde", "9'unda", "10'unda"]);
    expect([3, 4, 5, 6, 7, 8, 9, 10, 13, 40, 100].map(sized)).toEqual(["3'lük", "4'lük", "5'lik", "6'lık", "7'lik", "8'lik", "9'luk", "10'luk", "13'lük", "40'lık", "100'lük"]);
  });
});

describe('the wall', () => {
  const NAMES: Readonly<Record<number, string>> = { 1: 'Ece', 2: 'Can' };
  const name = (n: number): string => NAMES[n] ?? 'Naz';

  it.skipIf(Object.keys(NOTES).length === 0)('has every title and line of the approved list, word for word', () => {
    // Rows of §11.3: | name | line | what is counted |
    const listed = [...design.matchAll(/^\| ([^|*]+) \| ([^|]+) \| [^|]+ \|$/gm)].map((m) => [m[1]!.trim(), m[2]!.trim()] as const).filter(([title]) => title !== 'Lakap' && !title.startsWith('---'));
    // The two of the timer stand in the text of §15: **name** (`line`)
    const later = [...design.matchAll(/\*\*([^*]+)\*\* \(`([^`]*\{n\}[^`]*)`\)/g)].map((m) => [m[1]!, m[2]!] as const);
    expect(later).toHaveLength(2);
    const lines = new Map([...listed, ...later]);
    expect(TITLE_IDS).toHaveLength(30);
    // Two numbers are the same where the list says so; every other hole is filled as it is there
    const fill = (line: string, n: number, more: number): string => line
      .replace("{n} oyunun {n}'i", `${n} oyunun ${ofThem(n)}`).replace("{n}'inde", inThem(n)).replace("{Ad}'ın {n}'lik", `${ofName(name(more))} ${sized(n)}`)
      .replace('Birlikte {n} oyunda', `Birlikte ${more} oyunda`).replace('{süre}', '2 dakika 5 saniye').replace('{x}', '2,8').replaceAll('{n}', String(n));
    for (const title of TITLE_IDS) {
      const { name: said } = WORD_TITLES[title];
      const value = title === 'thinker' ? 125 : title === 'lofty' ? 2.8 : 4;
      const more = title === 'golden' ? 6 : 2;
      expect(lines.has(said), said).toBe(true);
      expect(titleLine({ title, who: [1], value, more, no: 1 }, name)).toBe(fill(lines.get(said)!, value, more));
    }
  });
  it('says one line when a game is over', () => {
    expect(newsLine({ t: 'ended', n: 1, streak: 5 }, name)).toBe("Ece'nin serisi bitti: 5.");
    expect([3, 5].map((streak) => newsLine({ t: 'reached', n: 1, streak }, name))).toEqual(['Ece üçledi.', 'Ece beşledi.']);
    expect(newsLine({ t: 'title', held: { title: 'catFriend', who: [1], value: 2, no: 4 } }, name)).toBe("Kedinin Gözdesi artık Ece'de.");
    expect(newsLine({ t: 'title', held: { title: 'apart', who: [1, 2], value: 3, no: 4 } }, name)).toBe("Ayrı Masa Lütfen artık Ece ile Can'da.");
  });
});

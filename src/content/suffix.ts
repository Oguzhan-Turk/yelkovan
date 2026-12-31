/** Turkish endings behind an apostrophe, for names and numbers that are only known while the game runs: Ece'nin, Can'da, 6'sı, 5'lik. */
const TALL: Readonly<Record<string, string>> = { a: 'ı', â: 'ı', ı: 'ı', e: 'i', i: 'i', î: 'i', o: 'u', u: 'u', û: 'u', ö: 'ü', ü: 'ü' };
const ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];

/** The last word of a number as it is read aloud. */
function spoken(n: number): string {
  if (n % 10) return ONES[n % 10]!;
  if (n % 100) return TENS[(n % 100) / 10]!;
  return n % 1000 ? 'yüz' : n ? 'bin' : 'sıfır';
}
/** What an ending has to agree with: the last vowel as ı, i, u or ü, and the last letter. Whatever has no vowel is spelled out, and letters end in e. */
function sound(word: string): { readonly tall: string; readonly isOpen: boolean; readonly isHard: boolean } {
  const digits = /\d+$/.exec(word);
  const letters = [...(digits ? spoken(Number(digits[0])) : word.toLocaleLowerCase('tr')).replace(/[^\p{L}]/gu, '')];
  const vowel = letters.filter((c) => TALL[c]).at(-1);
  const last = letters.at(-1) ?? 'e';
  if (!vowel) return { tall: 'i', isOpen: true, isHard: false };
  return { tall: TALL[vowel]!, isOpen: TALL[last] !== undefined, isHard: 'fstkçşhp'.includes(last) };
}
const low = (tall: string): string => (tall === 'ı' || tall === 'u' ? 'a' : 'e');

/** Ece'nin, Can'ın */
export function ofName(name: string): string {
  const { tall, isOpen } = sound(name);
  return `${name}'${isOpen ? 'n' : ''}${tall}n`;
}
/** Ece'de, Can'da, Umut'ta */
export function atName(name: string): string {
  const { tall, isHard } = sound(name);
  return `${name}'${isHard ? 't' : 'd'}${low(tall)}`;
}
/** 3'ü, 6'sı: so many of them */
export function ofThem(n: number): string {
  const { tall, isOpen } = sound(String(n));
  return `${n}'${isOpen ? 's' : ''}${tall}`;
}
/** 10'unda, 4'ünde: in so many of them */
export const inThem = (n: number): string => `${ofThem(n)}nd${low(sound(String(n)).tall)}`;
/** 5'lik, 6'lık */
export const sized = (n: number): string => `${n}'l${sound(String(n)).tall}k`;

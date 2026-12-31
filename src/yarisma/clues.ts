import { BOARDS, type Board, type Hint } from '../kelime/boards';
import { left, type Clue, type Game } from './rules';

/** Clues somebody has thought of beforehand, for a trial without anybody in the booth. */
export interface Rival extends Clue { readonly means: readonly string[] }
const theirs = (word: string, ...means: string[]): Rival => ({ word, number: means.length, means });
/** By board, for the other team. */
export const RIVALS: readonly (readonly Rival[])[] = [
  [theirs('DENİZ', 'dalga', 'fener'), theirs('KAHVALTI', 'çay', 'bal'), theirs('MUTFAK', 'tuz', 'pasta'), theirs('BAHÇE', 'kuyu', 'yaprak')],
  [theirs('DENİZ', 'gemi', 'liman'), theirs('KIŞ', 'kar', 'çorap'), theirs('BELGESEL', 'arı', 'fil'), theirs('DUVAR', 'saat', 'dolap')],
  [theirs('OKUL', 'tahta', 'silgi'), theirs('ÇİFTLİK', 'eşek', 'kova'), theirs('TATİL', 'kum', 'bavul'), theirs('TAMİR', 'vida', 'çekiç')],
  [theirs('ŞÖVALYE', 'kılıç', 'kalkan'), theirs('SARAY', 'kral', 'taht'), theirs('KUAFÖR', 'ayna', 'tarak'), theirs('DENİZ', 'ada', 'martı')],
  [theirs('KUTLAMA', 'pasta', 'balon'), theirs('ORMAN', 'tavşan', 'mantar'), theirs('GEMİ', 'dümen', 'yelken'), theirs('GECE', 'fener', 'baykuş')],
  [theirs('PLAJ', 'kum', 'havlu'), theirs('YAĞMUR', 'şemsiye', 'çizme'), theirs('TEMİZLİK', 'süpürge', 'sabun'), theirs('PİKNİK', 'sepet', 'karınca')],
];
const still = <T extends Rival | Hint>(clues: readonly T[], open: Game['open']): T | null => {
  const next = clues.find((c) => c.means.some((w) => !open[w]));
  if (!next) return null;
  const means = next.means.filter((w) => !open[w]);
  return { ...next, means, number: means.length };
};
/** The first one that something is left of, for what is left of it. A clue that has been missed comes again after the others. */
export function nextHint(board: Board, g: Pick<Game, 'open'>, given: readonly string[]): Hint | null {
  return still(board.hints.filter((h) => !given.includes(h.word)), g.open) ?? still(board.hints, g.open);
}
export const nextRival = (index: number, g: Pick<Game, 'open'>, given: readonly string[]): Rival | null => still(RIVALS[index]!.filter((c) => !given.includes(c.word)), g.open) ?? still(RIVALS[index]!, g.open);
export { BOARDS, left, type Board, type Hint };

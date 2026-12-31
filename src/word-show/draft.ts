import { WORD_GAME, WORD_ROOM } from '../word-game/config';
import { cleanClue, type ClientMessage } from '../word-game/protocol';
import type { View } from '../word-game/view';

/**
 * What a narrator is about to say: the words they mean, how many, and the word for it. It lives on this page alone; nothing of it
 * is sent before the clue, and of the marks nothing ever. Pure.
 */
export interface Draft {
  /** Own closed cards they mean. */
  readonly marks: readonly number[];
  /** Set by hand; null while it follows the marks. */
  readonly stepped: number | null;
  /** As it stands in the field. */
  readonly word: string;
}
export const BLANK: Draft = { marks: [], stepped: null, word: '' };
const { least, most } = WORD_GAME.clue;

const closed = (v: View, card: number): boolean => !v.opens.some((o) => o.card === card);
export const tells = (v: View | null): v is View => v?.you.role === 'narrator' && v.you.here;
export const own = (v: View, card: number): boolean => tells(v) && !v.over && v.cards[card] === v.you.team && closed(v, card);
/** Our turn to say something. */
export const speaks = (v: View): boolean => tells(v) && v.phase === 'clue' && v.turn === v.you.team;
/** Our own team is at it: there is nothing we could say. */
export const tied = (v: View): boolean => tells(v) && v.phase === 'guess' && v.turn === v.you.team;
/** Words of the imaginary rival that wait to be opened by us. */
export const rivals = (v: View): readonly number[] => (tells(v) && v.phase === 'rival' ? v.cards.flatMap((o, i) => (o === v.rival && closed(v, i) ? [i] : [])) : []);

/** Marks a card, or takes the mark off again. From then on the number follows the marks once more. */
export function mark(d: Draft, v: View, card: number): Draft {
  if (!own(v, card)) return d;
  return { ...d, stepped: null, marks: d.marks.includes(card) ? d.marks.filter((m) => m !== card) : [...d.marks, card] };
}
/** Marks fall off cards that have opened. */
export function fallen(d: Draft, v: View): Draft {
  const marks = d.marks.filter((m) => own(v, m));
  return marks.length === d.marks.length ? d : { ...d, marks };
}
export const numberOf = (d: Draft): number | null => d.stepped ?? (d.marks.length ? Math.min(most, d.marks.length) : null);
export const step = (d: Draft, by: 1 | -1): Draft => {
  const n = numberOf(d);
  return { ...d, stepped: n === null ? least : Math.min(most, Math.max(least, n + by)) };
};

/** A space begins a second word, and a clue is one word; a single digit after it is no word but the number. */
export const second = (raw: string): boolean => /\s/.test(raw) && !/^\s*\S+\s+\d\s*$/.test(raw);
/** The number that was typed into the word, the last digit that can be one; it belongs on the plate. */
export function digit(raw: string): number | null {
  const found = raw.match(/\d/g)?.map(Number).filter((n) => n >= least && n <= most);
  return found?.at(-1) ?? null;
}
/** What the field keeps of what was typed: capitals by Turkish rules, letters and hyphens. A space or a digit is not taken. */
export function typed(raw: string): string {
  const letters = raw.replace(/\^/g, '\u0302').normalize('NFC').toLocaleUpperCase('tr').match(/(?=\p{L})\p{Script=Latin}|-/gu) ?? [];
  return letters.slice(0, WORD_ROOM.clueLetters).join('');
}

/** What comes of saying it now: a clue, or what stands in its way. `cards`: the word lies there on the board. */
export type Said = { readonly send: Extract<ClientMessage, { t: 'clue' }> } | { readonly why: 'turn' | 'word' | 'number' } | { readonly why: 'board'; readonly card: number };
export function say(d: Draft, v: View): Said {
  const word = cleanClue(d.word);
  if (!word) return { why: 'word' };
  // The room's own measure: a card of two words takes each of them with it
  const card = v.words.findIndex((w) => [w, ...w.split(' ')].some((part) => part.toLocaleUpperCase('tr') === word));
  if (card >= 0) return { why: 'board', card };
  const number = numberOf(d);
  if (number === null) return { why: 'number' };
  return speaks(v) ? { send: { t: 'clue', word, number } } : { why: 'turn' };
}

import { craftiestStation, type Action, type Incident, type Tally, type Words } from '../engine';

/** What a place calls an action in front of an alarm. Whoever calls is listened to, not waved away. */
export const actionName = (words: Words, action: Action, isCall: boolean): string =>
  isCall && action === 'ignore' ? words.listen : words.actions[action];

/** The right answer to an incident, in the words of the place. */
export const answerName = (words: Words, { answer, call }: Pick<Incident, 'answer' | 'call'>): string => actionName(words, answer, call !== null);

/** 312 minutes -> "05:12" */
export function formatClock(minutes: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** 99184 (thousandths of a percent) -> "%99.184" */
export function formatMeter(milli: number): string {
  return `%${(milli / 1000).toFixed(3)}`;
}

/** 80 -> "−0.080" */
export function formatCost(milli: number): string {
  return `−${(milli / 1000).toFixed(3)}`;
}

/** 18450 -> "18.450" */
export function formatScore(score: number): string {
  return String(score).replace(/\B(?=(\d{3})+$)/g, '.');
}

const ONES = ['a', 'e', 'ye', 'e', 'e', 'e', 'ya', 'ye', 'e', 'a'];
const TENS = ['a', 'a', 'ye', 'a', 'a', 'ye'];

/** Adds the Turkish dative suffix as the time is read aloud: 05:12'ye, 08:00'e, 03:40'a. */
export function clockDative(minutes: number): string {
  // On the hour the spoken word is the hour itself ("sekize"), otherwise the minutes.
  const spoken = minutes % 60 === 0 ? Math.floor(minutes / 60) : minutes % 60;
  const suffix = spoken % 10 === 0 ? TENS[spoken / 10] : ONES[spoken % 10];
  return `${formatClock(minutes)}'${suffix}`;
}

/** Station names in the dative, written out: the suffix follows the sound, and names break rules. */
export const STATION_DATIVE: Readonly<Record<string, string>> = {
  odeme: "Ödeme'ye", giris: "Giriş'e", 'ana-sayfa': "Ana Sayfa'ya", arama: "Arama'ya", uygulama: "Uygulama'ya", bildirim: "Bildirim'e",
  fener: "Fener'e", duduk: "Sis Düdüğü'ne", jenerator: "Jeneratör'e", pompa: "Pompa'ya", telsiz: "Telsiz'e", iskele: "İskele'ye",
};

/** Whose words the player believed most: "En çok Pompa'ya kandın (4 kez)."; null when nobody fooled them. */
export function fooledLine(tally: Tally): string | null {
  const station = craftiestStation(tally);
  return station && `En çok ${STATION_DATIVE[station]} kandın (${tally.fooledAt[station]} kez).`;
}

/** Right answers before there was a fact to see: "Gözü kapalı: 3 doğru"; null when there were none. */
export const blindLine = (count: number): string | null => (count > 0 ? `Gözü kapalı: ${count} doğru` : null);

/** 200 -> "+0.200" */
export function formatGain(milli: number): string {
  return `+${(milli / 1000).toFixed(3)}`;
}

/** Name of whoever sent a challenge. */
export function rivalName(name: string): string {
  return name || 'Bir nöbetçi';
}

/** What the result screen says was played: "Günün Nöbeti #12". */
export const dailyLabel = (day: number, official: boolean): string => `Günün Nöbeti #${day}${official ? '' : ' (antrenman)'}`;

/** "Yelkovan #12" for what is sent to others, where the name of the game comes first, with a note when the attempt does not count. */
export function dailyName(day: number, official: boolean): string {
  return official ? `Yelkovan #${day}` : `Yelkovan #${day} (antrenman)`;
}

export interface SeriesSummary {
  /** What the mode is called in its place. */
  readonly mode: string;
  /** Nights held out, and the one that ended it. */
  readonly survived: number;
  readonly fellIn: number;
  readonly score: number;
}

/** "8 gece dayandı", or the kind version of zero. */
export const heldOut = (survived: number): string => (survived === 0 ? 'İlk sabahı göremedi' : `${survived} gece dayandı`);

export function seriesShareText({ mode, survived, fellIn, score }: SeriesSummary, title: string): string {
  return [
    `Yelkovan 🌙 ${heldOut(survived)}`,
    `${mode} · ${fellIn}. gecede düştü · ${formatScore(score)} puan`,
    `Unvan: ${title}`,
  ].join('\n');
}

export interface DailySummary {
  readonly day: number;
  readonly official: boolean;
  readonly won: boolean;
  readonly clockMinutes: number;
  readonly score: number;
  /** Name of the day's surprise, if it had one. */
  readonly surprise: string | null;
}

export const dailyOutcome = ({ won, clockMinutes }: Pick<DailySummary, 'won' | 'clockMinutes'>): string =>
  won ? 'sabahı gördü' : `${clockDative(clockMinutes)} kadar dayandı`;

export function dailyShareText(info: DailySummary, title: string): string {
  return [
    `${dailyName(info.day, info.official)} 🌙 ${dailyOutcome(info)}`,
    [...(info.surprise ? [info.surprise] : []), `${formatScore(info.score)} puan`].join(' · '),
    `Unvan: ${title}`,
  ].join('\n');
}

export function seriesChallengeText({ mode, survived, score }: SeriesSummary): string {
  const nights = survived === 0 ? 'ilk gecede düştüm' : `${survived} gece dayandım`;
  return `Yelkovan, ${mode}: ${nights}, ${formatScore(score)} puan. Aynı geceler, sıra sende:`;
}

export function dailyChallengeText({ day, won, clockMinutes, score }: DailySummary): string {
  const outcome = won ? 'sabahı gördüm' : `${clockDative(clockMinutes)} kadar dayandım`;
  return `Günün Nöbeti #${day}: ${outcome}, ${formatScore(score)} puan. Aynı gece, sıra sende:`;
}

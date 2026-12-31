import { CONFIG, countOf, totalOf, type ConditionKind, type NightRun, type Perk } from '../engine';
import { HOME_SECRETS } from '../content/home-secrets';
import type { Verdict } from './challenge';
import { fullTogether, type TeamGame, type TeamRecord } from './team-record';

/** What a badge may look at: the night just finished, and the profile with it counted in. */
export interface BadgeContext {
  /** null when a series ended without playing, by walking out. */
  readonly run: NightRun | null;
  /** The series so far; null for a daily shift. */
  readonly series: { readonly survived: number; readonly score: number; readonly perks: readonly Perk[] } | null;
  /** Series played to their end. */
  readonly finished: number;
  /** Days in a row with an official daily shift. */
  readonly streak: number;
  /** This night was today's official one. */
  readonly official: boolean;
  /** Result against a challenge link, once there is one. */
  readonly verdict: Verdict | null;
  /** Kinds of surprise nights ever made it through, and all there are. */
  readonly surprisesSeen: readonly ConditionKind[];
  readonly surprisesThere: readonly ConditionKind[];
  /** A night of the lighthouse story that was just seen through; null anywhere else. */
  readonly story: {
    /** Number of the chapter it closed, from 1. */
    readonly chapterDone: number | null;
    /** The keeper before was a friend. */
    readonly inherited: boolean;
  } | null;
  /** Things that happen outside the nights. */
  /** The evenings with the team, the one that has just ended counted in; null for any other occasion. */
  readonly team: { readonly record: TeamRecord; readonly game: TeamGame } | null;
  /** Secrets of the home screen found so far, the latest counted in, and all there are; null for any other occasion. */
  readonly home: { readonly found: number; readonly all: number } | null;
  readonly storyFinished: boolean;
  readonly handedOver: boolean;
}

/**
 * What a profile keeps of all this: enough to say about some badges that they must have been
 * earned, whatever became of the moment itself. Two devices may only together have what it takes.
 */
export interface Standing {
  readonly bestNights: number;
  readonly bestScore: number;
  readonly finished: number;
  /** Days in a row, today's official shift being the last; 0 while that one has not come to its end. */
  readonly daysInRow: number;
  readonly verdict: Verdict | null;
  /** That verdict is about a whole series. */
  readonly isSeriesDuel: boolean;
  readonly surprisesSeen: readonly ConditionKind[];
  /** All there are, place by place. */
  readonly surprisesByPlace: readonly (readonly ConditionKind[])[];
  /** Chapters of the story lived to their end. */
  readonly chaptersDone: number;
  readonly storyFinished: boolean;
  readonly team: TeamRecord;
  readonly home: { readonly found: number; readonly all: number };
}

interface Badge {
  readonly id: string;
  readonly name: string;
  /** Shown while locked. */
  readonly hint: string;
  readonly test: (context: BadgeContext) => boolean;
  /** Whether the numbers in the profile alone prove it. Only for badges that are about nothing else. */
  readonly stands?: (standing: Standing) => boolean;
}

const survivedNights = (nights: number): Pick<Badge, 'test' | 'stands'> => ({
  test: ({ series }) => (series?.survived ?? 0) >= nights,
  stands: ({ bestNights }) => bestNights >= nights,
});
const scored = (points: number): Pick<Badge, 'test' | 'stands'> => ({
  test: ({ series }) => (series?.score ?? 0) >= points,
  stands: ({ bestScore }) => bestScore >= points,
});
const playedDays = (days: number): Pick<Badge, 'test' | 'stands'> => ({
  test: ({ streak }) => streak >= days,
  stands: ({ daysInRow }) => daysInRow >= days,
});
/** About the evenings with the team, the one that has just ended counted in. */
const evenings = (enough: (record: TeamRecord) => boolean): Pick<Badge, 'test' | 'stands'> => ({
  test: ({ team }) => team !== null && enough(team.record),
  stands: ({ team }) => enough(team),
});
const secretsFound = (enough: (home: Standing['home']) => boolean): Pick<Badge, 'test' | 'stands'> => ({
  test: ({ home }) => home !== null && enough(home),
  stands: ({ home }) => enough(home),
});
/** Later nights only: the first ones are too gentle to brag about. */
const inEarnest = ({ run, series, story }: BadgeContext): boolean =>
  run !== null && run.won && (run.night >= 5 || (series === null && story === null));
const chapter = (number: number): Pick<Badge, 'test' | 'stands'> => ({
  test: ({ story }) => story?.chapterDone === number,
  stands: ({ chaptersDone }) => chaptersDone >= number,
});
const flawless = ({ tally }: NightRun): boolean => totalOf(tally.missed) === 0;

export const BADGES: readonly Badge[] = [
  { id: 'ilk-sabah', name: 'İlk Sabah', hint: "Bir geceyi 06:00'ya çıkar.", test: ({ run }) => run?.won === true },
  { id: 'uc-gece', name: 'Üç Gece', hint: "Uzun Nöbet'te 3 gece dayan.", ...survivedNights(3) },
  { id: 'yedi-gece', name: 'Bir Hafta', hint: "Uzun Nöbet'te 7 gece dayan.", ...survivedNights(7) },
  { id: 'on-gece', name: 'Çift Hane', hint: "Uzun Nöbet'te 10 gece dayan.", ...survivedNights(10) },
  { id: 'on-bes-gece', name: 'Gece Kuşu', hint: "Uzun Nöbet'te 15 gece dayan.", ...survivedNights(15) },
  { id: 'ilk-surpriz', name: 'Sürpriz Oldu', hint: 'Sürprizli bir geceyi çıkar.', test: ({ surprisesSeen }) => surprisesSeen.length > 0, stands: ({ surprisesSeen }) => surprisesSeen.length > 0 },
  {
    id: 'hepsini-gordum', name: 'Hepsini Gördüm', hint: 'Her sürprizi bir kez çıkar.',
    test: ({ surprisesSeen, surprisesThere }) => surprisesThere.every((kind) => surprisesSeen.includes(kind)),
    stands: ({ surprisesSeen, surprisesByPlace }) => surprisesByPlace.some((there) => there.every((kind) => surprisesSeen.includes(kind))),
  },
  {
    id: 'koleksiyon', name: 'Bir Şeye Takılan', hint: 'Bir güçlendirmeyi son sınırına kadar al.',
    test: ({ series }) => series !== null && series.perks.some(({ id }) => CONFIG.perks[id].max > 1 && countOf(series.perks, id) >= CONFIG.perks[id].max),
  },
  { id: 'yoklama', name: 'Yoklamada Var', hint: "Günün Nöbeti'ni oyna.", test: ({ official }) => official, stands: ({ daysInRow }) => daysInRow >= 1 },
  { id: 'gunun-sabahi', name: 'Günün Sabahı', hint: "Günün Nöbeti'nde sabahı gör.", test: ({ official, run }) => official && run?.won === true },
  { id: 'aliskanlik', name: 'Alışkanlık Oluyor', hint: "Günün Nöbeti'ni üst üste 3 gün oyna.", ...playedDays(3) },
  { id: 'yedi-yirmidort', name: '7/24', hint: "Günün Nöbeti'ni üst üste 7 gün oyna.", ...playedDays(7) },
  { id: 'davet', name: 'Davete İcabet', hint: 'Bir meydan okumayı sonuna kadar oyna.', test: ({ verdict }) => verdict !== null, stands: ({ verdict }) => verdict !== null },
  { id: 'kapisma', name: 'Kapışma Galibi', hint: 'Bir meydan okumayı kazan.', test: ({ verdict }) => verdict === 'win', stands: ({ verdict }) => verdict === 'win' },
  {
    id: 'seri-kapisma', name: 'Son Kalan', hint: 'Bir Uzun Nöbet kapışmasını kazan.',
    test: ({ verdict, series }) => verdict === 'win' && series !== null, stands: ({ verdict, isSeriesDuel }) => verdict === 'win' && isSeriesDuel,
  },
  { id: 'temiz-saat', name: 'Temiz Saat', hint: 'Bir saati hatasız geçir.', test: ({ run }) => run?.cleanHour === true },
  { id: 'yirmilik', name: 'Yirmilik Dizi', hint: 'Üst üste 20 doğru.', test: ({ run }) => (run?.bestStreak ?? 0) >= 20 },
  { id: 'audit', name: 'Tertemiz Gece', hint: '5. gece ya da sonrasını hatasız çıkar.', test: (c) => inEarnest(c) && flawless(c.run!) },
  { id: 'domino', name: 'Zincir Kıran', hint: 'Zincirleme arızayı çöz.', test: ({ run }) => run?.chain === 'solved' },
  { id: 'kafeinsiz', name: 'Suyla Çalışıyor', hint: '5. gece ya da sonrasını molasız çıkar.', test: (c) => inEarnest(c) && c.run!.rests === 0 },
  { id: 'barista', name: 'Barista', hint: 'Bir gecede 4 mola ver.', test: ({ run }) => (run?.rests ?? 0) >= 4 },
  { id: 'yuz-bin', name: 'Yüz Bin Fit', hint: "Tek Uzun Nöbet'te 100.000 puan.", ...scored(100_000) },
  { id: 'iki-yuz-bin', name: 'Bulutların Üstü', hint: "Tek Uzun Nöbet'te 200.000 puan.", ...scored(200_000) },
  { id: 'son-salise', name: 'Son Salise', hint: 'Son yarım saniyede çöz.', test: ({ run }) => run !== null && run.closest !== null && run.closest <= 0.5 },
  { id: 'ince-buz', name: 'İnce Buz', hint: '%99.100 altındayken sabahı gör.', test: ({ run }) => run?.won === true && run.meter < 99_100 },
  { id: 'kidemli', name: 'Kıdemli Nöbetçi', hint: '10 Uzun Nöbet bitir.', test: ({ finished }) => finished >= 10, stands: ({ finished }) => finished >= 10 },
  { id: 'fener-devir', name: 'Devir', hint: "Yelkovan Feneri'nin ilk bölümünü bitir.", ...chapter(1) },
  { id: 'fener-sis', name: 'Sisin İçinden', hint: "Yelkovan Feneri'nin ikinci bölümünü bitir.", ...chapter(2) },
  { id: 'fener-poyraz', name: 'Poyraz', hint: "Yelkovan Feneri'nin üçüncü bölümünü bitir.", ...chapter(3) },
  { id: 'fener-yandi', name: 'Yandı', hint: 'Fenerin hikâyesini sonuna kadar yaşa.', test: ({ storyFinished }) => storyFinished, stands: ({ storyFinished }) => storyFinished },
  {
    id: 'fener-temiz', name: 'Kimse Fark Etmedi', hint: 'Hikâyede bir geceyi hiç ışık kaybetmeden geçir.',
    test: ({ story, run }) => story !== null && run?.won === true && run.meter >= CONFIG.meter.max && flawless(run),
  },
  { id: 'fener-devraldi', name: 'Nöbeti Devralan', hint: 'Bir linkle devraldığın fenerde bir gece geçir.', test: ({ story }) => story?.inherited === true },
  { id: 'fener-devretti', name: 'Nöbeti Devreden', hint: 'Feneri bir linkle başkasına devret.', test: ({ handedOver }) => handedOver },
  { id: 'ekip-ilk', name: 'Ekip Gecesi', hint: 'Bir Ekip Gecesi oyna.', ...evenings(({ games }) => games >= 1) },
  { id: 'ekip-tam', name: 'Tam Bina', hint: "Ekip Gecesi'nde bütün katlarla sabahı gör.", ...evenings((record) => fullTogether(record) >= 1) },
  { id: 'ekip-uc-tam', name: 'Mahalle Aydınlık', hint: "Üç kez Tam Bina yap.", ...evenings((record) => fullTogether(record) >= 3) },
  { id: 'ekip-bodrum', name: 'Bodruma İnen', hint: 'Sigorta attığında bodruma in.', test: ({ team }) => team?.game.wentDown === true },
  { id: 'ekip-konuk-zincir', name: 'Misafir Eli', hint: 'Başka bir katta konukken zincir çöz.', test: ({ team }) => team?.game.guestChain === true },
  { id: 'ekip-kedi', name: 'Koridor Kedisi', hint: 'Kedi olarak bir turu izle.', ...evenings(({ watched }) => watched >= 1) },
  { id: 'ekip-dort-hafta', name: 'Haftalık Alışkanlık', hint: 'Dört ayrı haftada Ekip Gecesi oyna.', ...evenings(({ weeks }) => weeks.length >= 4) },
  { id: 'ev-uc', ...HOME_SECRETS.badges.some, ...secretsFound(({ found }) => found >= 3) },
  { id: 'ev-hepsi', ...HOME_SECRETS.badges.all, ...secretsFound(({ found, all }) => found >= all) },
];

/** Earned by poking the home screen, which somebody who has never played can do as well. */
export const isHomeBadge = (id: string): boolean => id.startsWith('ev-');

export type EarnedBadge = Pick<Badge, 'id' | 'name'>;

/** What a cabinet may tell about a badge. The end of the story is not given away before it is there. */
export function badgeLabel({ id, name, hint }: Pick<Badge, 'id' | 'name' | 'hint'>, locked: boolean): { readonly name: string; readonly hint: string } {
  return locked && id === 'fener-yandi' ? { name: '???', hint: 'Hikâyenin sonunda.' } : { name, hint };
}

/** The badges a cabinet shows. Those of the team nights only where the mode exists, or once they are earned. */
export const badgesOnShow = (owned: readonly string[], withTeam: boolean): readonly Badge[] =>
  BADGES.filter(({ id }) => withTeam || !id.startsWith('ekip-') || owned.includes(id));

/** Badges earned now that were not there before. */
export function newBadges(owned: readonly string[], context: BadgeContext): Badge[] {
  return BADGES.filter((b) => !owned.includes(b.id) && b.test(context));
}

/** Badges that the numbers of a profile prove, and that are not there. */
export const dueBadges = (owned: readonly string[], standing: Standing): Badge[] =>
  BADGES.filter((b) => !owned.includes(b.id) && b.stands?.(standing) === true);

/** In the order of the list; unknown ids are dropped. */
export const badgesById = (ids: readonly string[]): Badge[] => BADGES.filter((b) => ids.includes(b.id));

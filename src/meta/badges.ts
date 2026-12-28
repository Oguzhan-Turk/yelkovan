import { CONFIG, TEAMS, type Run, type Team } from '../engine';
import type { Verdict } from './challenge';

/** What a badge may look at: the shift just finished, and the profile with it counted in. */
export interface BadgeContext {
  readonly run: Run;
  readonly runs: number;
  readonly wonRoles: readonly Team[];
  readonly streak: number;
  /** This shift was today's official one. */
  readonly official: boolean;
  /** Result against a challenge link, if there was one. */
  readonly verdict: Verdict | null;
}

interface Badge {
  readonly id: string;
  readonly name: string;
  /** Shown while locked. */
  readonly hint: string;
  readonly test: (context: BadgeContext) => boolean;
}

/** An hour played to its end, with a fair number of incidents and no mistake. */
function hasCleanHour({ results, elapsed }: Run): boolean {
  const { secondsPerHour, hours } = CONFIG;
  return hours.some((_, hour) => {
    if (elapsed < (hour + 1) * secondsPerHour) return false;
    const inHour = results.filter((r) => Math.floor(r.at / secondsPerHour) === hour);
    return inHour.length >= 5 && inHour.every((r) => r.outcome === 'correct');
  });
}

export const BADGES: readonly Badge[] = [
  { id: 'ilk-sabah', name: 'İlk Sabah', hint: "Bir nöbeti 08:00'e ulaştır.", test: ({ run }) => run.won },
  { id: 'uc-sapka', name: 'Üç Şapka', hint: "Üç rolle de 08:00'i gör.", test: ({ wonRoles }) => TEAMS.every((t) => wonRoles.includes(t)) },
  { id: 'yoklama', name: 'Yoklamada Var', hint: 'Günün Nöbeti\'ni oyna.', test: ({ official }) => official },
  { id: 'aliskanlik', name: 'Alışkanlık Oluyor', hint: '3 gün üst üste Günün Nöbeti.', test: ({ streak }) => streak >= 3 },
  { id: 'yedi-yirmidort', name: '7/24', hint: '7 gün üst üste Günün Nöbeti.', test: ({ streak }) => streak >= 7 },
  { id: 'davet', name: 'Davete İcabet', hint: 'Bir meydan okuma linkiyle oyna.', test: ({ verdict }) => verdict !== null },
  { id: 'kapisma', name: 'Kapışma Galibi', hint: 'Bir meydan okumayı kazan.', test: ({ verdict }) => verdict === 'win' },
  { id: 'temiz-saat', name: 'Temiz Saat', hint: 'Bir saati hatasız geçir.', test: ({ run }) => hasCleanHour(run) },
  { id: 'yirmilik', name: 'Yirmilik Seri', hint: 'Üst üste 20 doğru.', test: ({ run }) => run.bestStreak >= 20 },
  { id: 'audit', name: "Audit'e Hazır", hint: "Hatasız 08:00.", test: ({ run }) => run.won && run.results.every((r) => r.outcome === 'correct') },
  { id: 'domino', name: 'Zincir Kıran', hint: 'Zincirleme arızayı çöz.', test: ({ run }) => run.chain === 'solved' },
  { id: 'kafeinsiz', name: 'Suyla Çalışıyor', hint: "Kahvesiz 08:00.", test: ({ run }) => run.won && run.coffees === 0 },
  { id: 'barista', name: 'Barista', hint: 'Bir nöbette 8 kahve.', test: ({ run }) => run.coffees >= 8 },
  { id: 'yirmi-bin', name: 'Yirmi Bin Fit', hint: 'Tek nöbette 20.000 puan.', test: ({ run }) => run.score >= 20_000 },
  { id: 'kirk-bin', name: 'Bulutların Üstü', hint: 'Tek nöbette 40.000 puan.', test: ({ run }) => run.score >= 40_000 },
  { id: 'son-salise', name: 'Son Salise', hint: 'Son yarım saniyede çöz.', test: ({ run }) => run.results.some((r) => r.outcome === 'correct' && r.left <= 0.5) },
  { id: 'ince-buz', name: 'İnce Buz', hint: "Uptime %99.100 altındayken 08:00.", test: ({ run }) => run.won && run.uptime < 99_100 },
  { id: 'kidemli', name: 'Kıdemli Nöbetçi', hint: '10 nöbet tamamla.', test: ({ runs }) => runs >= 10 },
];

/** Badges earned with this shift that were not there before. */
export function newBadges(owned: readonly string[], context: BadgeContext): Badge[] {
  return BADGES.filter((b) => !owned.includes(b.id) && b.test(context));
}

import { TEAMS, type Action, type Result, type Run, type Team } from '../engine';

interface TitleRule {
  readonly id: string;
  readonly name: string;
  /** One dry line that explains it. */
  readonly line: string;
  readonly test: (run: Run) => boolean;
}

const correct = (r: Result): boolean => r.outcome === 'correct';
const share = (results: readonly Result[], test: (r: Result) => boolean): number =>
  results.length === 0 ? 0 : results.filter(test).length / results.length;
const solved = (run: Run): Result[] => run.results.filter(correct);

/** Wrong answers where the player chose `action`; enough of them, and most of all wrong answers. */
function habit(run: Run, action: Action): boolean {
  const wrong = run.results.filter((r) => r.action !== null && !correct(r));
  const mine = wrong.filter((r) => r.action === action);
  return mine.length >= 3 && mine.length > wrong.length / 2;
}

const answered = (run: Run, action: Action): Result[] => run.results.filter((r) => r.incident.answer === action);
const misses = (run: Run): Result[] => run.results.filter((r) => !correct(r));
/** Most of the trouble came from one team's desk. */
const beatenBy = (run: Run, team: Team): boolean =>
  misses(run).length >= 4 && share(misses(run), (r) => r.incident.team === team) >= 0.5;
const byTeam = (run: Run, own: boolean): Result[] => run.results.filter((r) => (r.incident.team === run.role) === own);

/** Checked from top to bottom, first match wins: rare and specific before common. */
const RULES = [
  {
    id: 'sessizde', name: 'Telefonu Sessizde',
    line: 'Alarmlar çaldı. Senden ses çıkmadı.',
    test: (run) => run.results.length > 0 && run.results.every((r) => r.action === null),
  },
  {
    id: 'kusursuz', name: 'Şüpheli Derecede Kusursuz',
    line: 'Tek hata yok. Audit ekibi seninle görüşmek istiyor.',
    test: (run) => run.won && run.results.every(correct),
  },
  {
    id: 'kafeinsiz', name: 'Kafeinsiz Kahraman',
    line: "Hiç kahve içmeden 08:00. Doktorlar bu kişiden nefret ediyor.",
    test: (run) => run.won && run.coffees === 0,
  },
  {
    id: 'kahve', name: 'Kahve Bağımlısı',
    line: 'Uptime kanındaki kafeinle doğru orantılı.',
    test: (run) => run.coffees >= 8,
  },
  {
    id: 'cambaz', name: 'SLA Cambazı',
    line: "SLA'ya bir alarm kala teslim ettin. Kimse bilmesin.",
    test: (run) => run.won && run.uptime < 99_120,
  },
  {
    id: 'safak', name: 'Şafakta Düşen',
    line: 'Güneş doğuyordu. Sen de batıyordun.',
    test: (run) => !run.won && run.clockMinutes >= 450,
  },
  {
    id: 'panik-restart', name: 'Panik Restartçı',
    line: 'Kapatıp açmayı denedin mi? Denedin. Her şeyde.',
    test: (run) => habit(run, 'restart'),
  },
  {
    id: 'geri-sarici', name: 'Zaman Yolcusu',
    line: 'Sorun ne olursa olsun çözüm dündeydi: Rollback.',
    test: (run) => habit(run, 'rollback'),
  },
  {
    id: 'fatura', name: 'Bulut Faturası Sanatçısı',
    line: "Her derde Scale. Finans ekibi toplantı istedi.",
    test: (run) => habit(run, 'scale'),
  },
  {
    id: 'gormezden', name: 'Görmezden Gelme Uzmanı',
    line: "Gerçek incident'lara da Ignore. Cesur bir strateji.",
    test: (run) => habit(run, 'ignore'),
  },
  {
    id: 'mahalle', name: 'Kendi Mahallesinin Çocuğu',
    line: "Kendi ekibinde kusursuz. Diğerleri 'bizde öyle yapılmıyor' diyor.",
    test: (run) => {
      const own = byTeam(run, true);
      return own.length >= 5 && own.every(correct) && share(byTeam(run, false), correct) < 0.8;
    },
  },
  {
    id: 'son-dakika', name: 'Son Dakikacı',
    line: 'Deadline yaklaşmadan çalışmıyorsun. Alarmlar da öğrendi.',
    test: (run) => solved(run).length >= 8 && share(solved(run), (r) => r.left <= 2) >= 0.4,
  },
  {
    id: 'rollback-refleksi', name: 'Rollback Refleksi',
    line: 'Deploy bitmeden geri almıştın.',
    test: (run) => {
      const list = answered(run, 'rollback');
      return list.length >= 6 && list.every(correct) && share(list, (r) => r.left >= r.incident.duration / 2) >= 0.7;
    },
  },
  {
    id: 'simsek', name: 'İki Adım Önde',
    line: 'Alarm çalmadan oradaydın. Biraz ürkütücü.',
    test: (run) => solved(run).length >= 25 && share(solved(run), (r) => r.left >= r.incident.duration * 0.7) >= 0.6,
  },
  {
    id: 'full-stack', name: 'Full-Stack Nöbetçi',
    line: 'Üç ekip de seni kendi elemanı sanıyor.',
    test: (run) =>
      TEAMS.every((team) => {
        const list = run.results.filter((r) => r.incident.team === team);
        return list.length >= 12 && share(list, correct) > 0.9;
      }),
  },
  {
    id: 'staging', name: 'Staging Avcısı',
    line: "Hangi alarmın gürültü olduğunu biliyorsun. Terapi işe yaramış.",
    test: (run) => answered(run, 'ignore').length >= 6 && answered(run, 'ignore').every(correct),
  },
  {
    id: 'domino', name: 'Domino Durduran',
    line: 'Zincirleme arıza sende koptu.',
    test: (run) => run.chain === 'solved',
  },
  {
    id: 'deneme', name: 'Deneme Süresinde',
    line: "İK 'erken ayrılık' formunu hazırlıyor.",
    test: (run) => !run.won && run.clockMinutes < 150,
  },
  {
    id: 'yabanci', name: 'Kendi Evinde Yabancı',
    line: 'Komşu ekiplere çare oldun. Kendi ekibin hâlâ bekliyor.',
    test: (run) => byTeam(run, true).length >= 5 && share(byTeam(run, true), correct) < share(byTeam(run, false), correct) - 0.2,
  },
  {
    id: 'css', name: 'CSS Mağduru',
    line: 'Frontend köşesi seni yendi. Bir div bile ortalanmadı.',
    test: (run) => beatenBy(run, 'frontend'),
  },
  {
    id: 'emulator', name: 'Emülatör Mağduru',
    line: "Mobile köşesi seni yendi. 'Bende açılıyor' dediler.",
    test: (run) => beatenBy(run, 'mobile'),
  },
  {
    id: 'sunucu-odasi', name: 'Sunucu Odasında Kaybolan',
    line: "Backend köşesi seni yendi. Son görülme: rack'lerin arası.",
    test: (run) => beatenBy(run, 'backend'),
  },
  {
    id: 'domino-tasi', name: 'Domino Taşı',
    line: 'Zincirleme arıza oldu. Sen de zincire dahildin.',
    test: (run) => !run.won && run.chain === 'failed',
  },
  {
    id: 'toplanti', name: 'O Sırada Toplantıda',
    line: 'Alarmlar çalarken toplantıdaydın. Herkes inandı.',
    test: (run) => !run.won && share(misses(run), (r) => r.action === null) >= 0.6,
  },
  {
    id: 'sabah', name: 'Sabahın Sahibi',
    line: 'Nöbeti devrettin. Bir daha arama dediler.',
    test: (run) => run.won,
  },
  {
    id: 'nobetci', name: 'Gönüllü Nöbetçi',
    line: "Kimse istemedi, sen de istemedin. Yine de buradasın.",
    test: () => true,
  },
] as const satisfies readonly TitleRule[];

export type TitleId = (typeof RULES)[number]['id'];
export type Title = Pick<TitleRule, 'name' | 'line'> & { readonly id: TitleId };

export const TITLES: readonly (Title & TitleRule)[] = RULES;

export function isTitleId(value: unknown): value is TitleId {
  return TITLES.some((t) => t.id === value);
}

export function titleById(id: TitleId): Title {
  return TITLES.find((t) => t.id === id)!;
}

/** Exactly one title per shift; the last rule always matches. */
export function titleFor(run: Run): Title {
  return TITLES.find((t) => t.test(run))!;
}

import type { SettingId } from '../settings';
import { nightsSurvived, totalOf, type Action, type NightRun, type Series, type Tally } from '../engine';

/** How somebody kept watch: one daily shift, or a whole series. */
export interface Story {
  readonly place: SettingId;
  readonly kind: 'daily' | 'series';
  /** Series: nights seen through. Daily: 1 for reaching the morning. */
  readonly survived: number;
  readonly nightsPlayed: number;
  /** Got through to the end; a series never does. */
  readonly won: boolean;
  /** In-game minutes the last night lasted. */
  readonly clockMinutes: number;
  readonly meter: number;
  readonly tally: Tally;
  readonly rests: number;
  readonly chainsSolved: number;
  readonly chainsFailed: number;
}

export function storyOfNight(run: NightRun): Story {
  return {
    place: 'office',
    kind: 'daily',
    survived: run.won ? 1 : 0,
    nightsPlayed: 1,
    won: run.won,
    clockMinutes: run.clockMinutes,
    meter: run.meter,
    tally: run.tally,
    rests: run.rests,
    chainsSolved: run.chain === 'solved' ? 1 : 0,
    chainsFailed: run.chain === 'failed' ? 1 : 0,
  };
}

export function storyOfSeries(series: Series, place: SettingId): Story {
  return {
    place,
    kind: 'series',
    survived: nightsSurvived(series),
    nightsPlayed: series.nights.length,
    won: false,
    clockMinutes: series.nights.at(-1)?.clockMinutes ?? 0,
    meter: series.meter,
    tally: series.tally,
    rests: series.rests,
    chainsSolved: series.chainsSolved,
    chainsFailed: series.chainsFailed,
  };
}

interface TitleRule {
  readonly id: string;
  readonly name: string;
  /** One dry line that explains it. */
  readonly line: string;
  /** Other words for it on the island, where the usual ones would make no sense. */
  readonly tale?: { readonly name: string; readonly line: string };
  readonly test: (story: Story) => boolean;
}

const solved = ({ tally }: Story): number => totalOf(tally.solved);
const missed = ({ tally }: Story): number => totalOf(tally.missed);
const lasted = (nights: number) => (s: Story): boolean => s.kind === 'series' && s.survived >= nights;

/** Wrong answers where the player chose `action`; enough of them, and most of all wrong answers. */
function habit({ tally: { misused } }: Story, action: Action): boolean {
  return misused[action] >= 3 && misused[action] > totalOf(misused) / 2;
}

/** Never missed one kind of alarm, and there were enough of them. */
const masters = ({ tally }: Story, action: Action): boolean => tally.solved[action] >= 6 && tally.missed[action] === 0;

/** A large part of the trouble came from one station. */
const beatenAt = (story: Story, station: string): boolean =>
  missed(story) >= 4 && (story.tally.missedAt[station] ?? 0) >= missed(story) * 0.4;

/** Checked from top to bottom, first match wins: rare and specific before common. */
const RULES = [
  {
    id: 'sessizde', name: 'Telefonu Sessizde',
    line: 'Alarmlar çaldı. Senden ses çıkmadı.',
    tale: { name: 'Telsizi Kapalı', line: 'Herkes seni aradı. Senden ses çıkmadı.' },
    test: (s) => missed(s) > 0 && solved(s) === 0 && s.tally.unanswered === missed(s),
  },
  {
    id: 'kusursuz', name: 'Şüpheli Derecede Kusursuz',
    line: 'Bütün gece tek hata yok. Alarmlar seninle görüşmek istiyor.',
    test: (s) => s.won && missed(s) === 0,
  },
  {
    id: 'takvim', name: 'Takvimden Düşen',
    line: 'Yirmi gece oldu. Takvim saymayı bıraktı, sen bırakmadın.',
    test: lasted(20),
  },
  {
    id: 'demirbas', name: 'Gecenin Demirbaşı',
    line: 'On beş gece. Gece seni envantere kaydetti.',
    tale: { name: 'Adanın Demirbaşı', line: 'On beş gece. Martılar artık senden kaçmıyor.' },
    test: lasted(15),
  },
  {
    id: 'kafeinsiz', name: 'Kafeinsiz Kahraman',
    line: 'Hiç kahve içmeden sabah oldu. Kahve makinesi alındı.',
    tale: { name: 'Soğuğa Aldırmayan', line: 'Sobanın yanına hiç uğramadın. Soba alındı.' },
    test: (s) => s.rests === 0 && (s.won || lasted(3)(s)),
  },
  {
    id: 'kahve', name: 'Kahve Bağımlısı',
    line: 'Uykusuzluğun kaynağı da çözümü de aynı makine.',
    tale: { name: 'Demlik Dostu', line: 'Çaydanlık seni ayak sesinden tanıyor.' },
    test: (s) => s.rests >= 3 && s.rests / s.nightsPlayed >= 2.6,
  },
  {
    id: 'cambaz', name: 'İp Cambazı',
    line: 'Sınıra bir alarm kala sabah oldu. Kimse bilmesin.',
    test: (s) => s.won && s.meter < 99_200,
  },
  {
    id: 'kapat-acci', name: 'Kapat-aççı',
    line: 'Kapatıp açmayı denedin mi? Denedin. Her şeyde.',
    tale: { name: 'Söndür-yakçı', line: 'Söndürüp yakmayı denedin mi? Denedin. Her şeyde.' },
    test: (s) => habit(s, 'restart'),
  },
  {
    id: 'geri-sarici', name: 'Zaman Yolcusu',
    line: 'Sorun ne olursa olsun çözüm dündeydi: Düne dön.',
    tale: { name: 'Eski Usulcü', line: 'Yeni ne varsa söktün. İlyas Usta gurur duyardı.' },
    test: (s) => habit(s, 'rollback'),
  },
  {
    id: 'takviye', name: 'Kasa Şefi',
    line: 'Her derde yeni kasa. Çay sırasına bile kasa açtın.',
    tale: { name: 'Yedek Kaptan', line: 'Her derde yedek. Çaya bile ikinci demliği koydun.' },
    test: (s) => habit(s, 'scale'),
  },
  {
    id: 'gormezden', name: 'Görmezden Gelme Uzmanı',
    line: 'Gerçek arızalara da Boş ver. Cesur bir yöntem.',
    tale: { name: 'Martıcı', line: 'Gerçek arızaya da martı dedin. Cesur bir yöntem.' },
    test: (s) => habit(s, 'ignore'),
  },
  {
    id: 'cift-hane', name: 'Çift Haneli',
    line: 'On geceyi geçtin. Gündüz diye bir şey olduğunu duymuştun.',
    test: lasted(10),
  },
  {
    id: 'ramak', name: 'Ona Ramak Kala',
    line: 'Dokuz gece. Onuncuya bir gece kalmıştı.',
    test: lasted(9),
  },
  {
    id: 'hafta', name: 'Tam Bir Hafta',
    line: 'Yedi gece, sıfır hafta sonu.',
    test: (s) => s.kind === 'series' && s.survived === 7,
  },
  {
    id: 'ilk-gece', name: 'Deneme Süresinde',
    line: 'İlk gece bitti. İkinci bir ilk gece her zaman var.',
    test: (s) => s.kind === 'series' && s.survived === 0,
  },
  {
    id: 'son-dakika', name: 'Son Dakikacı',
    line: 'Süre dolmadan yerinden kalkmıyorsun. Alarmlar da öğrendi.',
    test: (s) => solved(s) >= 8 && s.tally.lastMoment >= solved(s) * 0.3,
  },
  {
    id: 'simsek', name: 'İki Adım Önde',
    line: 'Alarm çalmadan oradaydın. Biraz ürkütücü.',
    test: (s) => solved(s) >= 25 && s.tally.quick >= solved(s) * 0.6,
  },
  {
    id: 'safak', name: 'Şafakta Düşen',
    line: 'Güneş doğuyordu. Sen de batıyordun.',
    test: (s) => !s.won && s.clockMinutes >= 330,
  },
  {
    id: 'kasa', name: 'Kasada Kalan',
    line: 'Ödeme seni yendi. Fişini alabilirsin.',
    test: (s) => beatenAt(s, 'odeme'),
  },
  {
    id: 'kapi', name: 'Kapıda Kalan',
    line: 'Giriş seni yendi. Şifren doğruydu, gecen yanlış.',
    test: (s) => beatenAt(s, 'giris'),
  },
  {
    id: 'vitrin', name: 'Vitrin Mağduru',
    line: 'Ana Sayfa seni yendi. Dışarıdan çok güzel görünüyordu.',
    test: (s) => beatenAt(s, 'ana-sayfa'),
  },
  {
    id: 'aranan', name: 'Aradığını Bulamayan',
    line: 'Arama seni yendi. Bunu mu demek istediniz: sabah?',
    test: (s) => beatenAt(s, 'arama'),
  },
  {
    id: 'ekran', name: 'Ekrana Küsen',
    line: 'Uygulama seni yendi. Kaldırıp yeniden yüklemek ister misin?',
    test: (s) => beatenAt(s, 'uygulama'),
  },
  {
    id: 'zil', name: 'Zil Duyunca İrkilen',
    line: 'Bildirim seni yendi. Telefonun titredi, sen de.',
    test: (s) => beatenAt(s, 'bildirim'),
  },
  {
    id: 'ada-fener', name: 'Merceğe Yenilen',
    line: 'Fener seni yendi. Işık da biraz mahcup.',
    test: (s) => beatenAt(s, 'fener'),
  },
  {
    id: 'ada-duduk', name: 'Düdüğe Küsen',
    line: 'Sis Düdüğü seni yendi. Kulakların hâlâ çınlıyor.',
    test: (s) => beatenAt(s, 'duduk'),
  },
  {
    id: 'ada-jenerator', name: 'Kayışı Kopan',
    line: 'Jeneratör seni yendi. O öksürdü, sen dinledin.',
    test: (s) => beatenAt(s, 'jenerator'),
  },
  {
    id: 'ada-pompa', name: 'Suya Düşen',
    line: 'Pompa seni yendi. Çizmelerin hâlâ ıslak.',
    test: (s) => beatenAt(s, 'pompa'),
  },
  {
    id: 'ada-telsiz', name: 'Hatta Kalan',
    line: 'Telsiz seni yendi. Birileri hâlâ «tamam» bekliyor.',
    test: (s) => beatenAt(s, 'telsiz'),
  },
  {
    id: 'ada-iskele', name: 'Halatı Kaçıran',
    line: 'İskele seni yendi. Halat denizde, sen kıyıda.',
    test: (s) => beatenAt(s, 'iskele'),
  },
  {
    id: 'refleks', name: 'Düne Dönme Refleksi',
    line: 'Bugün ne değiştiyse gece ondan bildin. Hepsinde haklıydın.',
    tale: { name: 'Eski Usul Refleksi', line: 'Gündüz ne değiştiyse gece ondan bildin. Hepsinde haklıydın.' },
    test: (s) => masters(s, 'rollback'),
  },
  {
    id: 'gurultu', name: 'Gürültü Avcısı',
    line: 'Hangi alarmın boş olduğunu biliyorsun. Huzurlu bir yetenek.',
    tale: { name: 'Martı Sarrafı', line: 'Hangi sesin martı olduğunu biliyorsun. Martılar da bunu biliyor.' },
    test: (s) => masters(s, 'ignore'),
  },
  {
    id: 'domino', name: 'Domino Durduran',
    line: 'Zincirleme arıza sende koptu.',
    test: (s) => s.chainsSolved > 0 && s.chainsFailed === 0,
  },
  {
    id: 'domino-tasi', name: 'Domino Taşı',
    line: 'Zincirleme arıza oldu. Sen de zincire dahildin.',
    test: (s) => !s.won && s.chainsFailed > s.chainsSolved,
  },
  {
    id: 'toplanti', name: 'O Sırada Mutfakta',
    line: 'Alarmlar çalarken mutfaktaydın. Herkes inandı.',
    tale: { name: 'O Sırada Çay Koyan', line: 'Alarmlar çalarken çay koyuyordun. Çay güzeldi.' },
    test: (s) => !s.won && missed(s) >= 4 && s.tally.unanswered >= missed(s) * 0.6,
  },
  {
    id: 'sabah', name: 'Sabahın Sahibi',
    line: 'Nöbeti devrettin. Anahtar masada, kahve ılık.',
    test: (s) => s.won,
  },
  {
    id: 'hafta-ici', name: 'Hafta İçi Kahramanı',
    line: 'Beş gece doldu, hafta sonuna yetişemedin.',
    tale: { name: 'Beş Gecelik Bekçi', line: 'Beş gece doldu. Ada seni tanımaya başlamıştı.' },
    test: lasted(5),
  },
  {
    id: 'isinan', name: 'Tam Isınmıştı',
    line: 'Geceye alışmıştın. Gece sana alışamadı.',
    test: lasted(3),
  },
  {
    id: 'nobetci', name: 'Gönüllü Nöbetçi',
    line: 'Kimse istemedi, sen de istemedin. Yine de buradasın.',
    test: () => true,
  },
] as const satisfies readonly TitleRule[];

export type TitleId = (typeof RULES)[number]['id'];
export type Title = Pick<TitleRule, 'name' | 'line'> & { readonly id: TitleId };

export const TITLES: readonly (Title & TitleRule)[] = RULES;

export function isTitleId(value: unknown): value is TitleId {
  return TITLES.some((t) => t.id === value);
}

/** A title in the words of the place it was earned in. */
export function titleById(id: TitleId, place: SettingId = 'office'): Title {
  const rule = TITLES.find((t) => t.id === id)!;
  const { name, line } = (place === 'lighthouse' && rule.tale) || rule;
  return { id: rule.id, name, line };
}

/** Exactly one title per story; the last rule always matches. */
export function titleFor(story: Story): Title {
  return titleById(TITLES.find((t) => t.test(story))!.id, story.place);
}

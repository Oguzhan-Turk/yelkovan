import { BUILDING } from '../content/building';

/** Everything the team mode says that is decided on the server. Keys travel, text stays here. */

export const NOTICES = {
  late: 'Geç kaldın, biri senden önce yetişti.',
  'guests-full': 'O katta iki konuk var. Biraz sonra yine dene.',
  'floor-dark': 'O katın ışıkları sönmüş. Başka bir kata git.',
  'basement-closed': 'Bodrumda şu an yapılacak bir şey yok.',
  'game-full': 'Oyuncu yerleri dolu. İstersen baykuş olarak katıl.',
  'too-few': 'Başlamak için en az iki oyuncu lazım.',
  roving: 'Katın ışıkları bu tur için söndü. Asansöre bin, başka kata yardıma git.',
  'help-over': 'Desteklediğin katın ışıkları söndü, kendi katına dönüyorsun.',
  asleep: 'Herkes uyuyakalmış. Bu tur burada bitti, isterseniz bir tur daha.',
} as const;
export type Notice = keyof typeof NOTICES;

/** Why the server says goodbye. */
export const FAREWELLS = {
  version: 'Oyun güncellendi. Sayfayı yenile; oda yeniden kurulacak.',
  full: 'Oda dolu. İstersen baykuş olarak izleyebilirsin.',
  replaced: 'Oyunu başka bir sekmede açtın. Burası kapandı.',
  'too-much': 'Bağlantıda bir gariplik var. Sayfayı yenileyip tekrar gel.',
  ended: 'Bina boşaldı, oda kapandı.',
  kicked: 'Odayı açan kişi seni bu odadan çıkardı.',
  /** Deleted by its owner, or left alone for too long. */
  gone: BUILDING.list.gone,
} as const;
export type Farewell = keyof typeof FAREWELLS;

/** One of these is over the door until the host puts up something else. */
export const BUILDING_NAMES = [
  'Fener Apartmanı', 'Poyraz Han', 'Yelkovan İş Merkezi', 'Pusula Plaza', 'Martı Apartmanı', 'Sis Han', 'Kısmet İş Hanı', 'Nöbet Plaza',
] as const;

/** Titles are for smiling. None is about mistakes, and everybody gets one. */
export const TEAM_TITLES = {
  elevator: { name: 'Asansör Müdavimi', line: 'Düğmelere bakmadan basıyor.' },
  guest: { name: 'Misafir Sanatçı', line: 'Gittiği katta da alkış aldı.' },
  basement: { name: 'Bodrum Gönüllüsü', line: 'Işıklar sönünce aşağı inen oydu.' },
  hero: { name: 'Kat Kahramanı', line: 'Katında en çok alarmı o çözdü.' },
  'last-moment': { name: 'Son Dakikacı', line: 'Süre biterken sakin sakin geldi.' },
  coffee: { name: 'Kahve Sırası Bekçisi', line: 'Sırasını bekledi, kokusunu da çekti.' },
  chain: { name: 'Zincir Ustası', line: 'Zinciri birlikte kırdılar.' },
  walker: { name: 'Koridor Gezgini', line: 'Gece boyu durmadan yürüdü.' },
  cheer: { name: 'Neşe Kaynağı', line: 'Balonları hiç eksik olmadı.' },
  brewer: { name: 'Demli', line: 'Kahve makinesiyle arası çok iyi.' },
  quick: { name: 'Eli Çabuk', line: 'Alarm daha çalarken oradaydı.' },
  steady: { name: 'Sağlam Omuz', line: 'Yanında nöbet tutmak kolaydı.' },
  'night-owl': { name: 'Gece Kuşu', line: 'Gece uzadıkça açıldı.' },
  light: { name: 'Koridor Işığı', line: 'Bir katın ışığı onunla yandı.' },
  neighbour: { name: 'İyi Komşu', line: 'Yan kata da selam verdi.' },
  dawn: { name: 'Şafak Bekçisi', line: 'Sabahı pencereden selamladı.' },
  /** For whoever watched. */
  owl: { name: 'Baykuş', line: 'Her katı gezdi, hiçbirini dert etmedi.' },
} as const;
export type TeamTitle = keyof typeof TEAM_TITLES;

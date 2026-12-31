import type { Setting, Station } from '../../engine';
import { OFFICE_VOICES } from '../../content/voice-office';
import { voicesOf } from '../voices';
import { CHAINS } from './chains';

const BLUE = '#6fb7ff';
const VIOLET = '#b9a2ff';
const LIME = '#c3dc6a';

const STATIONS: readonly Station[] = [
  { id: 'odeme', name: 'Ödeme', wall: 'top', look: 'rack', color: BLUE, box: { x: 27, y: 7, w: 15, h: 20 }, front: { x: 34.5, y: 32 } },
  { id: 'giris', name: 'Giriş', wall: 'top', look: 'rack', color: BLUE, box: { x: 58, y: 7, w: 15, h: 20 }, front: { x: 65.5, y: 32 } },
  { id: 'ana-sayfa', name: 'Ana Sayfa', wall: 'left', look: 'screen', color: VIOLET, box: { x: 2, y: 35, w: 16, h: 17 }, front: { x: 22, y: 48 } },
  { id: 'arama', name: 'Arama', wall: 'left', look: 'screen', color: VIOLET, box: { x: 2, y: 63, w: 16, h: 17 }, front: { x: 22, y: 76 } },
  { id: 'uygulama', name: 'Uygulama', wall: 'right', look: 'phones', color: LIME, box: { x: 82, y: 35, w: 16, h: 17 }, front: { x: 78, y: 48 } },
  { id: 'bildirim', name: 'Bildirim', wall: 'right', look: 'phones', color: LIME, box: { x: 82, y: 63, w: 16, h: 17 }, front: { x: 78, y: 76 } },
];

/** A night office. Stations are parts of a product everybody in the building knows. */
export const OFFICE = {
  id: 'office',
  name: 'Ofis',
  tagline: 'Kaç gece dayanırsın?',
  room: {
    floor: { x: 21, y: 31, w: 58, h: 54 },
    start: { x: 50, y: 56 },
    stations: STATIONS,
    rest: { box: { x: 38, y: 86, w: 24, h: 13 }, front: { x: 50, y: 84 } },
  },
  words: {
    meter: 'Uptime',
    energy: 'Enerji',
    tired: 'kahve!',
    rested: 'Kahve içildi. Gözler açıldı.',
    restBroken: 'Kahve makinesi bozuk. Tamirci yolda.',
    restFixed: 'Tamirci geldi, kahve var',
    scene: 'Gece ofisi: üstte Ödeme ve Giriş, solda Ana Sayfa ve Arama, sağda Uygulama ve Bildirim, altta kahve makinesi',
    nightStart: 'Nöbet sende. Şimdilik sessiz.',
    calmNight: 'Bu gece sakin görünüyor.',
    morning: 'Günaydın. Ofis hâlâ ayakta.',
    lost: "Uptime %99.000'un altına düştü",
    won: 'Nöbeti devrettin',
    meterRule: "Uptime, sitenin ayakta kaldığı sürenin yüzdesidir. Yanlış ya da cevapsız alarm onu düşürür; %99.000'un altında nöbet biter.",
    actions: { restart: 'Kapat-aç', rollback: 'Düne dön', scale: 'Kasa aç', ignore: 'Boş ver' },
    hints: { restart: 'takıldı, dondu, sustu', rollback: 'bugün değişti, bozuldu', scale: 'çok kalabalık, uzayan sıra', ignore: 'deneme, gerçek sorun yok' },
    listen: 'Dinle',
    listenHint: 'yalnızca dinle',
    wonRule: "06:00'ya çıkarsan sabah olur: gösterge biraz toparlanır, bir güçlendirme seçersin.",
    blind: { heading: 'Uzağı göremiyorsun.', line: 'Kırmızı ışığın yandığı istasyona git.' },
    run: { name: 'Uzun Nöbet', start: "Uzun Nöbet'e başla", again: 'Yeni Uzun Nöbet', replace: 'Şimdiki Uzun Nöbet bitsin mi?' },
    restRule: 'Yoruldukça yavaşlarsın. Kahve makinesinin önünde dur, kendine gel.',
  },
  voices: voicesOf(STATIONS, OFFICE_VOICES),
  chains: CHAINS,
  surprises: [
    { kind: 'dark', name: 'Elektrik kesintisi', announcement: 'Yalnızca çevreni görürsün. Kırmızı ışık varsa orada alarm var.' },
    { kind: 'mix-scale', name: 'Kampanya gecesi', announcement: 'Herkes aynı anda geliyor. Kasa açmaya hazır ol.' },
    { kind: 'mix-rollback', name: 'Sürüm günü', announcement: 'Bugün yeni sürüm çıktı. Düne dönmeye hazır ol.' },
    { kind: 'rest-broken', name: 'Kahve makinesi bozuk', announcement: "Tamirci 04:00'te geliyor. O saate kadar kahve yok." },
    { kind: 'mix-ignore', name: 'Kedi klavyede', announcement: 'Alarmların çoğu patiden geliyor. Boş vermeyi bil.' },
    { kind: 'sparse-costly', name: 'Sessiz gece', announcement: 'Alarm az ama her hata pahalıya patlar.' },
  ],
  perks: {
    shoes: { name: 'Rahat Ayakkabı', effect: '%12 daha hızlı yürürsün.' },
    thermos: { name: 'Termos', effect: 'Enerjin %40 daha yavaş düşer.' },
    'quick-brew': { name: 'Hızlı Demleme', effect: 'Kahve sen varınca hazır.' },
    patience: { name: 'Sabırlı Sistemler', effect: 'Alarmlar %10 daha uzun bekler.' },
    fuse: { name: 'Yedek Sigorta', effect: 'Hemen +0.400 uptime; dolu olsa da eklenir.' },
    'soft-landing': { name: 'Yumuşak İniş', effect: 'Cevapsız alarmın cezası %25 azalır.' },
    glasses: { name: 'Gözlük', effect: 'Bu iki istasyonda beklemeden okursun, ipuçları da vurgulu:' },
    'long-arm': { name: 'Uzun Kol', effect: 'İstasyonlara %30 daha uzaktan yetişirsin.' },
    'cool-head': { name: 'Soğukkanlı', effect: 'Her gecenin ilk üç yanlışı ceza kesmez.' },
    'cat-pact': { name: 'Kediyle Anlaşma', effect: 'Kedi, yalan söyleyen istasyonu bulup yanına oturur. Acele etmez.' },
    bonus: { name: 'Prim', effect: 'Hemen +1.500 puan.' },
    'warm-up': { name: 'Isınma Turu', effect: 'Yalnızca bu geceye ×5 komboyla başlarsın; ilk yanlış kombonu bozmaz.' },
  },
} as const satisfies Setting;

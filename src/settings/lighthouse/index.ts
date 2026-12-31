import { FENER_CHAINS, type FenerStationId } from '../../content/fener-lines';
import { ISLAND_VOICES } from '../../content/voice-island';
import { parseAlarm, type Setting, type Station } from '../../engine';
import { voicesOf } from '../voices';

const STEEL = '#9db8ff';
const LILAC = '#cdb0f7';
const FOAM = '#9fdfe6';

const STATIONS: readonly (Station & { readonly id: FenerStationId })[] = [
  { id: 'fener', name: 'Fener', wall: 'top', look: 'tower', color: STEEL, box: { x: 22, y: 7, w: 15, h: 23 }, front: { x: 29.5, y: 34 }, bubble: { x: 42, y: 14 } },
  { id: 'duduk', name: 'Sis Düdüğü', wall: 'top', look: 'horn', color: STEEL, box: { x: 59, y: 13, w: 18, h: 17 }, front: { x: 68, y: 34 }, bubble: { x: 68, y: 9 } },
  { id: 'jenerator', name: 'Jeneratör', wall: 'left', look: 'engine', color: LILAC, box: { x: 3, y: 35, w: 17, h: 18 }, front: { x: 22.5, y: 49 } },
  { id: 'pompa', name: 'Pompa', wall: 'left', look: 'pump', color: LILAC, box: { x: 3, y: 64, w: 17, h: 17 }, front: { x: 22.5, y: 77 } },
  { id: 'telsiz', name: 'Telsiz', wall: 'right', look: 'radio', color: FOAM, box: { x: 80, y: 35, w: 17, h: 18 }, front: { x: 77.5, y: 49 } },
  { id: 'iskele', name: 'İskele', wall: 'right', look: 'pier', color: FOAM, box: { x: 80, y: 64, w: 19, h: 17 }, front: { x: 77.5, y: 77 } },
];

/** Yelkovan island: the same night watch, told as a tale. Its lines live in src/content. */
export const LIGHTHOUSE = {
  id: 'lighthouse',
  name: 'Yelkovan Feneri',
  tagline: 'Fenerde kaç gece dayanırsın?',
  room: {
    floor: { x: 21, y: 33, w: 58, h: 50 },
    start: { x: 50, y: 58 },
    stations: STATIONS,
    rest: { box: { x: 36, y: 86, w: 28, h: 13 }, front: { x: 50, y: 82 } },
  },
  words: {
    meter: 'Işık',
    energy: 'Isı',
    tired: 'soba!',
    rested: 'Çay içildi. Parmaklar açıldı.',
    restBroken: "Soba tütüyor, ısıtmıyor. 04:00'ü bekle.",
    restFixed: 'soba yandı, çay var',
    scene: "Gece, Yelkovan Adası: üstte Fener ve Sis Düdüğü, solda Jeneratör ve Pompa, sağda Telsiz ve İskele, altta sobalı bekçi kulübesi",
    nightStart: 'Nöbet sende. Şimdilik yalnız deniz.',
    calmNight: 'Bu gece hava açık görünüyor.',
    morning: 'Günaydın. Işık hâlâ yanıyor.',
    lost: 'Işık söndü',
    won: 'Sabah oldu',
    meterRule: "Işık, fenerin ne kadar güçlü yandığıdır. Yanlış ya da cevapsız alarm onu azaltır; %99.000'un altında ışık söner.",
    restRule: 'Üşüdükçe yavaşlarsın. Sobanın yanında dur, bir çay iç.',
    actions: { restart: 'Söndür-yak', rollback: 'Eski usul', scale: 'Yedeği aç', ignore: 'Martıdır' },
    hints: { restart: 'takıldı, dondu, sustu', rollback: 'gündüz elledin, bozuldu', scale: 'yetmiyor, sığmıyor, taşıyor', ignore: 'martı, yağmur, boş ses' },
    listen: 'Dinle',
    listenHint: 'yalnızca dinle',
    wonRule: "06:00'ya çıkarsan sabah olur. Sonsuz Kış'ta gösterge biraz toparlanır ve bir güçlendirme seçersin.",
    blind: { heading: 'Göz gözü görmüyor.', line: 'Kırmızı fenerin yandığı yere git.' },
    run: { name: 'Sonsuz Kış', start: "Sonsuz Kış'a başla", again: 'Yeni Sonsuz Kış', replace: 'Şimdiki Sonsuz Kış bitsin mi?' },
  },
  voices: voicesOf(STATIONS, ISLAND_VOICES),
  chains: FENER_CHAINS.map(({ title, parts }) => ({
    title,
    parts: parts.map(({ station, action, line }) => ({ station, answer: action, alarm: parseAlarm(line) })),
  })),
  surprises: [
    { kind: 'dark', name: 'Sis', announcement: 'Yalnızca çevreni görürsün. Kırmızı fener yanıyorsa orada iş var.' },
    { kind: 'storm', name: 'Fırtına', announcement: 'Çabuk üşürsün, işler sıklaşır. Sobayı unutma.' },
    { kind: 'mix-scale', name: 'Kalabalık deniz', announcement: 'Bütün tekneler denizde. Yedeği elinin altında tut.' },
    { kind: 'mix-rollback', name: 'Bakım günü', announcement: 'Gündüz çok şey değişti. Gece ondan bilirsin.' },
    { kind: 'rest-broken', name: 'Soba tütüyor', announcement: "04:00'e kadar ne ısınmak var ne çay." },
    { kind: 'mix-ignore', name: 'Martı gecesi', announcement: 'Seslerin çoğu martı. Martıdır deyip geçmeyi bil.' },
    { kind: 'sparse-costly', name: 'Dingin gece', announcement: 'İş az ama her hata ışığa pahalıya patlar.' },
  ],
  pairs: [['dark', 'storm'], ['dark', 'mix-scale']],
  perks: {
    shoes: { name: 'Lastik Çizme', effect: '%12 daha hızlı yürürsün.' },
    thermos: { name: 'Yün Kazak', effect: 'Isın %40 daha yavaş düşer.' },
    'quick-brew': { name: 'Hazır Demlik', effect: 'Çay sen varınca hazır.' },
    patience: { name: 'Sabırlı Deniz', effect: 'Alarmlar %10 daha uzun bekler.' },
    fuse: { name: 'Yedek Fitil', effect: 'Hemen +0.400 ışık; dolu olsa da eklenir.' },
    'soft-landing': { name: 'Yumuşak Dalga', effect: 'Cevapsız alarmın cezası %25 azalır.' },
    glasses: { name: "İlyas'ın Kalemi", effect: 'Bu iki istasyonda beklemeden okursun, ipuçlarının altı da çizili:' },
    'long-arm': { name: 'Uzun Kanca', effect: 'İstasyonlara %30 daha uzaktan yetişirsin.' },
    'cool-head': { name: 'Soğukkanlı', effect: 'Her gecenin ilk üç yanlışı ceza kesmez.' },
    'cat-pact': { name: "Pusula'yla Anlaşma", effect: 'Pusula, yalan söyleyen istasyonu bulup yanına oturur. Acele etmez.' },
    bonus: { name: 'Kısmet', effect: 'Hemen +1.500 puan.' },
    'warm-up': { name: 'Sıcak Başlangıç', effect: 'Yalnızca bu geceye ×5 komboyla başlarsın; ilk yanlış kombonu bozmaz.' },
  },
} as const satisfies Setting;

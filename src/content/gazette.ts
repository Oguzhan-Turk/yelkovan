/**
 * "Nöbet Postası": the front page that comes out on the roof after a round of Ekip Gecesi.
 * (docs/game-design-faz-9.md §5.) Its headlines are written from what people did that night,
 * and they tease. Final wording by the main session; whoever wires it up does not rewrite it.
 *
 * In every text: {ad} a nickname, {n} a number, {bina} the building's name, {kat} a floor number,
 * {kisi} how many played, {katlar} how many floors. A story is only printed when its number
 * reaches `from`; the builder picks the people, the texts never name a real person themselves.
 */

export const MASTHEAD = {
  name: 'Nöbet Postası',
  motto: 'Herkes uyurken biri yazar.',
  /** Under the name: the building and which issue this is for it. */
  issue: '{bina} · Sayı {n}',
} as const;

/** The lead story: how the night ended for the building. */
export const LEADS = {
  full: [
    { head: '{bina} SABAHI GÖRDÜ', sub: '{kisi} kişi, {katlar} kat, tek kayıp yok. Kahve stoku aynı şeyi söyleyemiyor.' },
    { head: 'TAM BİNA', sub: 'Bütün katlar ayakta. Sabahçılar geldiğinde kimse bir şey fark etmeyecek; mesele de buydu.' },
  ],
  fell: [
    { head: '{kat}. KAT KARANLIKTA KALDI', sub: "Komşular olayı 'duyduk ama meşguldük' diye anlattı." },
    { head: '{kat}. KATIN IŞIKLARI SÖNDÜ', sub: 'Komşular başsağlığı diledi, sonra kahveye döndü.' },
  ],
  /** Every floor went dark, one after the other, though the round was played to its end. */
  allFell: [
    { head: 'BİNA KARANLIKTA KALDI', sub: 'Işıklar söndü. Son çıkan kapıyı çekmeyi unutmadı.' },
    { head: 'IŞIKLAR SÖNDÜ', sub: 'Sabahı gören olmadı. Kahve makinesi tanıklık etmeyi reddetti.' },
  ],
  asleep: [
    { head: 'BİNA UYUDU', sub: 'Nöbetçiler açıklama yapmadı; hâlâ uyuyorlar.' },
    { head: 'KİMSE SABAHI GÖRMEDİ', sub: 'Sabahçılar kapıyı kendi anahtarlarıyla açtı. Soru sormadılar.' },
  ],
} as const;

export type GazetteStat =
  | 'solved' | 'idle' | 'wrong' | 'coffees' | 'rides' | 'basement' | 'lastMoment' | 'emotes' | 'asGuest' | 'walked' | 'chains'
  /** Of the hidden cat; their stories are in ./cat-game.ts. */
  | 'paws' | 'caught' | 'detective' | 'slandered'
  /** Of guests and tools; put together in team/gazette.ts from the texts of team-guide.ts and team-tools.ts. */
  | 'loots' | 'shamed' | 'bumps';

/**
 * One story per number, for whoever leads it, from `from` upwards. `idle` is the opposite of
 * `solved`: the fewest answers, printed only when the floor's best has at least four times as many.
 * Which three make the page is not this order: it is how far the leader stands out from everybody
 * else that night, and what was printed in the last issue steps back, so that no two issues of a
 * building look alike.
 */
export const STORIES: readonly {
  readonly stat: GazetteStat;
  readonly from: number;
  /** The award under the page, for the same person. */
  readonly award: string;
  readonly lines: readonly { readonly head: string; readonly sub: string }[];
}[] = [
  {
    stat: 'wrong', from: 3, award: 'Parmağı Kayan',
    lines: [
      { head: "{ad}: 'Parmağım kaydı'", sub: '{n} yanlış tuş. Tuşlar ifade vermeyi reddetti.' },
      { head: '{ad} tuşlarla anlaşamadı', sub: '{n} kez başka tuşa bastı. Hepsinde çok emindi.' },
    ],
  },
  {
    stat: 'coffees', from: 3, award: 'Kahve Müdavimi',
    lines: [
      { head: '{ad} kahve makinesiyle nişanlandı', sub: "Gece boyu {n} kahve. Makine 'ciddi düşünüyoruz' dedi." },
      { head: '{ad} uykuya direniyor', sub: '{n} kahve. Bardak sayısı alarm sayısına yaklaştı.' },
    ],
  },
  {
    stat: 'idle', from: 0, award: 'Hayalet',
    lines: [
      { head: '{ad} gece boyu görülmedi', sub: 'Görgü tanıkları bir kapüşon hatırlıyor, o kadar.' },
      { head: '{ad} moral destek verdi', sub: 'Alarm çözmedi ama varlığı yetti. Katı öyle söylüyor, kibarlar.' },
    ],
  },
  {
    stat: 'rides', from: 3, award: 'Asansör Sakini',
    lines: [
      { head: '{ad} asansörde yaşıyor', sub: '{n} yolculuk. Hangi katta çalıştığını soran olmadı.' },
      { head: '{ad} manzarayı sevdi', sub: 'Asansörle {n} kez inip çıktı. Asansör müziği yoktu, o mırıldandı.' },
    ],
  },
  {
    stat: 'solved', from: 6, award: 'Binanın Direği',
    lines: [
      { head: '{ad} binayı sırtladı', sub: '{n} alarm. Geri kalanlar teşekkür etmeyi düşünüyor.' },
      { head: '{ad} durmadı', sub: '{n} alarm çözdü. Kendisine bir bardak su verildi.' },
    ],
  },
  {
    stat: 'basement', from: 1, award: 'Sigortacı',
    lines: [
      { head: '{ad} sigortanın başındaydı', sub: 'Karanlıkta şalteri o tuttu. Feneri yoktu, cesareti vardı.' },
    ],
  },
  {
    stat: 'lastMoment', from: 2, award: 'Son Saniyeci',
    lines: [
      { head: '{ad} son saniyeyi seviyor', sub: '{n} alarmı süre bitmeden bir an önce çözdü. Kalbimiz dayanmıyor.' },
    ],
  },
  {
    stat: 'asGuest', from: 2, award: 'Gezgin',
    lines: [
      { head: '{ad} komşu kata taşındı', sub: 'Başka katta {n} alarm çözdü. Kendi katı yokluğunu fark etmedi.' },
    ],
  },
  {
    stat: 'emotes', from: 8, award: 'İşaretçi',
    lines: [
      { head: '{ad} işaret düğmelerini eskitti', sub: '{n} işaret. Mesaj alındı, lütfen dur.' },
    ],
  },
  {
    stat: 'chains', from: 2, award: 'Zincirci',
    lines: [
      { head: '{ad} zincir görünce duramıyor', sub: '{n} zincirde eli vardı. Tek başına tutamayacağını öğrendi.' },
    ],
  },
  {
    stat: 'walked', from: 600, award: 'Maratoncu',
    lines: [
      { head: '{ad} maraton koştu', sub: 'Ofisin içinde bir uçtan bir uca. Ayakkabıları ek mesai istedi.' },
    ],
  },
];

/** When cats watched. {n} is how many; `one` when it was a single cat. */
export const CAT_STORY = [
  { head: 'Kediler olayı izledi', sub: 'Yorum yapmadılar. Yargıladılar.' },
  { head: '{n} kedi tanık', sub: 'İfadeleri alınamadı; uyuyorlardı.' },
] as const;
export const ONE_CAT_STORY = [
  { head: 'Bir kedi olayı izledi', sub: 'Yorum yapmadı. Yargıladı.' },
  { head: 'Tek tanık bir kedi', sub: 'İfadesi alınamadı; uyuyordu.' },
] as const;

/** Small print at the foot of the page; one or two are picked. */
export const FILLERS = [
  'KAYIP: Bir şemsiye. Lobide bekliyor, üstünde not var.',
  'SATILIK: Az kullanılmış Boş ver tuşu. Sahibinden.',
  'DUYURU: Zile basılmaz. Kedi uyuyor.',
  'HAVA: Gece boyu karanlık, sabaha karşı aydınlık.',
  'ARANIYOR: Atıştırmalık otomatının yutmadığı bozuk para.',
  'DÜZELTME: Dünkü sayımızda kahve makinesine haksızlık ettik. Bugün de edeceğiz.',
] as const;

/** The table under the page, and what "Tabloyu kopyala" puts on the clipboard, column by column. */
export const TABLE_COLUMNS = ['Ad', 'Kat', 'Çözülen', 'Yanlış', 'Kahve', 'Asansör', 'Zincir', 'Unvan'] as const;

export const GAZETTE_UI = {
  noClipboard: 'Pano açılmadı. Buradan seçip kopyalayabilirsin.',
  failed: 'Gazete basılamadı. Bir daha dene.',
  open: 'Gazeteyi aç',
  download: 'Gazeteyi indir',
  copyTable: 'Tabloyu kopyala',
  copied: 'Tablo kopyalandı. Bir hücreye yapıştır.',
  awards: 'Gecenin ödülleri',
  table: 'Tablo',
} as const;

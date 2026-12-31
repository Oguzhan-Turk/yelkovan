/**
 * "Yelkovan Feneri": the story mode's text and night plan.
 *
 * Authored content. The wording is final: wire it up, do not rewrite it. The shape may
 * change to fit the engine as long as every string stays as it is.
 *
 * Station ids: fener, duduk, jenerator, telsiz, iskele, pompa.
 * Answers use the engine's action ids: restart (Söndür-yak), rollback (Eski usul),
 * scale (Yedeği aç), ignore (Martıdır).
 * Alarm lines follow the game's format: `Kaynak | metin [ipucu]`.
 */

export type FenerStation = 'fener' | 'duduk' | 'jenerator' | 'telsiz' | 'iskele' | 'pompa';
export type FenerAnswer = 'restart' | 'rollback' | 'scale' | 'ignore';
/** Night conditions; a night can have more than one. */
export type FenerWeather = 'fog' | 'storm' | 'crowd' | 'maintenance' | 'gulls' | 'still' | 'stove';

/** An incident the story places at a fixed moment, on top of the night's regular ones. */
export interface StoryCall {
  /** In-game clock, 00:00 to 06:00. */
  readonly clock: string;
  readonly station: FenerStation;
  readonly line: string;
  readonly answer: FenerAnswer;
  /** No action costs light; the right one still scores. */
  readonly free: boolean;
  /**
   * What the player's own logbook line says about it afterwards. `right` is for the right
   * action. For a free call whose answer is `ignore`, leaving it alone is also `right`:
   * the note says "Cevap verme. Dinle.", and not touching the radio is listening.
   */
  readonly log: { readonly right: string; readonly other: string };
}

/** Something read the morning after a night: a logbook page of İlyas, or a trace he left. */
export interface FoundPage {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  /** A closing remark in the player's voice, set apart from the page itself. */
  readonly aside?: string;
}

export interface StoryNight {
  readonly title: string;
  /** Read before the night starts. */
  readonly evening: string;
  readonly weather: readonly FenerWeather[];
  /** Difficulty step, 1 = gentlest. Maps onto the series' night tiers. */
  readonly tier: number;
  /** How long İlyas's pencil underlines the clues. */
  readonly underline: 'all-night' | 'first-two-hours' | 'none';
  readonly calls: readonly StoryCall[];
  readonly page: FoundPage | null;
}

export interface Letter {
  readonly from: string;
  readonly paragraphs: readonly string[];
  readonly signature: string;
}

export interface Chapter {
  readonly title: string;
  readonly nights: readonly StoryNight[];
  /** Arrives with the supply boat after the chapter's last night. */
  readonly letter: Letter;
}

const POYRAZ_LOG = {
  right: '03:17, Poyraz geçti. Dinledim.',
  other: '03:17, Poyraz geçti. Elim mikrofona gitti; not aklıma geldi.',
} as const;

const poyraz = (said: string, log: StoryCall['log'] = POYRAZ_LOG): StoryCall => ({
  clock: '03:17',
  station: 'telsiz',
  line: `Telsiz | «${said}» [Cevap bekleyen yok.]`,
  answer: 'ignore',
  free: true,
  log,
});

const USUAL_CALL = poyraz('Yelkovan, burası Poyraz. Işığını görüyorum. Tamam.');

export const FENER_STORY = {
  title: 'Yelkovan Feneri',
  tagline: 'Bir ada, bir ışık, on beş gece.',

  opening: [
    'Yelkovan Adası\'na seni getiren tekne, eski nöbetçiyi götürdü.',
    'İskelede yan yana on saniye durdunuz. İlyas Usta otuz bir yılın anahtarını avucuna bıraktı ve tek cümle söyledi:',
    '«Işık sönmesin. Gerisi hallolur.»',
    'Sonra tekneye bindi. Arkasına bakmadı.',
  ],

  /** İlyas's notes on the devices, in thick pencil. They are the mode's "how to play". */
  notes: [
    { action: 'restart', text: 'TAKILAN, DONAN, SUSAN ŞEYİ SÖNDÜR, YAK. VURMA.' },
    { action: 'rollback', text: 'BUGÜN NEYİ DEĞİŞTİRDİYSEN, GECE ONDAN BİLİRSİN. ESKİ USULE DÖN.' },
    { action: 'scale', text: 'SİS BASINCA, TEKNE ÇOĞALINCA: YEDEĞİ DE AÇ.' },
    { action: 'ignore', text: 'MARTI, RÜZGÂR, DALGA SESİ: MARTIDIR, GEÇ. HER SES ARIZA DEĞİL.' },
    { action: null, text: '03:17\'DE POYRAZ ARAR. CEVAP VERME. DİNLE.' },
    { action: null, text: 'IŞIK SÖNMESİN.' },
  ],

  /**
   * İlyas's notes about the stations' tempers (docs/game-design-faz-10.md §8). Each is pinned to
   * its station the first time that station says something other than the truth.
   */
  temperNotes: {
    pompa: 'POMPA HER ŞEYİ BÜYÜTÜR. İNANMA, BAK.',
    fener: 'FENER KUSURUNU SÖYLEMEZ. GÖZÜNLE GÖR.',
    jenerator: 'JENERATÖR HEP SENİ SUÇLAR. BAZEN HAKLIDIR.',
    iskele: 'İSKELE HEP YARDIM İSTER. HER SEFERİNDE VERME.',
    duduk: 'DÜDÜK KÜSERSE KONUŞMAZ. SORMA, BAK.',
    telsiz: 'TELSİZİN LAFINA GÜVENME. DİNLE, AMA GÜVENME.',
  },

  chapters: [
    {
      title: 'Devir',
      nights: [
        {
          title: 'İlk gece',
          evening:
            'Hava açık, deniz düz. Her cihazın üstünde İlyas Usta\'nın kalın kalemle yazdığı bir not asılı. Defterin ilk boş sayfası seni bekliyor.',
          weather: [],
          tier: 1,
          underline: 'all-night',
          calls: [USUAL_CALL],
          page: {
            heading: 'Defterin ilk sayfası · İlyas, 1. gece',
            paragraphs: [
              'Hava açık. Işık yandı. Hayri Usta\'nın notlarını okudum, yarısını anlamadım. Sabah oldu. Demek ki yarısı yetiyormuş.',
            ],
          },
        },
        {
          title: 'Yeni kayış',
          evening:
            'Gündüz jeneratörün kayışını değiştirdin, düdüğe yeni conta taktın. İkisi de eskisinden parlak. İlyas\'ın notu aklında: bugün neyi değiştirdiysen, gece ondan bilirsin.',
          weather: [],
          tier: 2,
          underline: 'all-night',
          calls: [USUAL_CALL],
          page: {
            heading: 'İlyas, 412. gece',
            paragraphs: [
              'Limandan yeni mercek geldi. Eskisinden iyi dediler. Eskisi otuz yıl yanmıştı; yenisi bir gece yandı, ikinci gece nazlandı. Eskisini geri taktım.',
              'İyi ile denenmiş aynı şey değil.',
            ],
          },
        },
        {
          title: 'Kalabalık',
          evening: 'Lüfer çıkmış. Kasabanın bütün tekneleri bu gece denizde. Işık hepsine yetmeli.',
          weather: ['crowd'],
          tier: 3,
          underline: 'all-night',
          calls: [USUAL_CALL],
          page: {
            heading: 'İlyas, 2.190. gece',
            paragraphs: [
              'On dört tekne saydım. Hepsi ışığa bakıp geçti, hiçbiri teşekkür etmedi.',
              'İyi. Fenere teşekkür eden, başına bir şey gelmiş demektir. İşini iyi yapanın adı anılmaz.',
            ],
          },
        },
        {
          title: '03:17',
          evening:
            'Telsizin üstündeki not, üç kez yazılıp üç kez silinmiş bir kâğıtta duruyor: 03:17\'de Poyraz arar. Cevap verme. Dinle. Neden diye soracak kimse yok.',
          weather: [],
          tier: 3,
          underline: 'first-two-hours',
          calls: [USUAL_CALL],
          page: {
            heading: 'İlyas, 5.840. gece ve sonrası',
            paragraphs: [
              '5.840. gece. Açık. Işık yandı. 03:17, Poyraz geçti.',
              '5.841. gece. Yağmur. Işık yandı. 03:17, Poyraz geçti.',
              '5.842. gece. Açık. Işık yandı. 03:17, Poyraz geçti.',
            ],
            aside: 'Sayfanın sonuna kadar böyle. Sonraki sayfa da. Ondan sonraki de.',
          },
        },
        {
          title: 'İlk fırtına',
          evening:
            'Barometre öğleden beri düşüyor. Martılar karaya çekildi. Pusula sobanın arkasından çıkmıyor; bu adada havayı en iyi o bilir.',
          weather: ['storm'],
          tier: 4,
          underline: 'first-two-hours',
          calls: [poyraz('Yelkovan, burası Poyraz. Bu havada bile ışığını görüyorum. Tamam.')],
          page: {
            heading: 'İlyas, bir fırtına gecesi',
            paragraphs: [
              'Saymayı bıraktım, defter sayıyor.',
              'Fırtınada ışık küçülmez. Aynı ışık, aynı fitil. Küçülen, bakanın yüreği. Sen ışığı yak; yüreği onlar bulur.',
            ],
          },
        },
      ],
      letter: {
        from: 'Liman Başkanlığı',
        paragraphs: [
          'Sayın Nöbetçi,',
          'Yelkovan Feneri\'nin önceki görevlisi, otuz bir yıllık hizmetin ardından dilekçe vermeden ayrılmıştır. Kayıtlarımızda son dört yıla ait sağlık raporu bulunmamaktadır.',
          'Fener defterinin eksik sayfaları hakkında bilginiz varsa bildirmeniz rica olunur.',
          'Not: İhtiyaç listenizdeki çay gönderilmiştir. Kedi maması listede yoktu, yine de koyduk.',
        ],
        signature: 'Liman Başkanlığı, Fenerler Şubesi',
      },
    },
    {
      title: 'Sis',
      nights: [
        {
          title: 'Pamuk',
          evening:
            'Sabah uyandığında deniz yoktu, yerinde pamuk vardı. Akşam oldu, hâlâ yok. Kendi elini zor görüyorsun.',
          weather: ['fog'],
          tier: 4,
          underline: 'none',
          calls: [poyraz('Yelkovan, burası Poyraz. Işığını… görüyorum sayılır. Tamam.')],
          page: {
            heading: 'Jeneratör kulübesinin kapısında, içeriden, kalemle',
            paragraphs: [
              'Kapıdan jeneratöre 19 adım. Jeneratörden kuleye 41. Kulede 64 basamak.',
              'Sayarsan sis yoktur.',
            ],
          },
        },
        {
          title: 'Ses',
          evening:
            'Siste ışık yarım mil gider, düdük üç mil. Bu gece tekneler seni gözleriyle değil, kulaklarıyla bulacak.',
          weather: ['fog', 'crowd'],
          tier: 5,
          underline: 'none',
          calls: [
            {
              clock: '03:17',
              station: 'telsiz',
              line: 'Telsiz | «Yelkovan, Poyraz. Sisin içindeyim, [ışığın bana yetmiyor].»',
              answer: 'scale',
              free: false,
              log: {
                right: '03:17, Poyraz sisteydi. Işığı güçlendirdim. Geçti.',
                other: '03:17, Poyraz sisteydi. Geç anladım ne istediğini.',
              },
            },
          ],
          page: {
            heading: 'İlyas, tarihsiz',
            paragraphs: [
              'Martıları sesinden ayırıyorum artık: gümüş olanla karabaş olanı. Pusula\'yı adımından.',
              'Poyraz\'ı motorundan. Üçüncü silindiri tekler. Feride yaptırmıyor; «sesimi tanırsın» diyor.',
            ],
          },
        },
        {
          title: 'Poyraz geçmedi',
          evening: 'Sis kalktı, yıldızlar yerinde. Kolay bir gece gibi duruyor. Kolay geceler en uzun gecelerdir.',
          weather: ['still'],
          tier: 5,
          underline: 'none',
          calls: [
            {
              clock: '03:17',
              station: 'telsiz',
              line: 'Telsiz | 03:17. [Hat sessiz.] Cızırtı bile yok.',
              answer: 'ignore',
              free: true,
              log: {
                right: '03:17. Poyraz geçmedi.',
                other: '03:17. Poyraz geçmedi. Telsizi kurcaladım; arıza bende değil.',
              },
            },
          ],
          page: {
            heading: 'Defterin son yılları',
            paragraphs: [
              'Son yılların sayfalarında satırlar çizgiden kayıyor. Bazı günler yazı, bir önceki günün yazısının üstüne binmiş.',
            ],
            aside: 'Kalem aynı kalem, el aynı el. Değişen ne?',
          },
        },
        {
          title: 'Motor',
          evening: 'Bütün gün telsizin yakınından ayrılmadın. Nedenini kendine söylemedin.',
          weather: [],
          tier: 6,
          underline: 'none',
          calls: [
            poyraz('Yelkovan, burası Poyraz. Dün gece motor. Bu gece ışığını görüyorum. Tamam.', {
              right: '03:17, Poyraz geçti. Motormuş. Dinledim; bu sefer dinlemek kolaydı.',
              other: '03:17, Poyraz geçti. Motormuş. Az kalsın cevap veriyordum.',
            }),
          ],
          page: {
            heading: 'İlyas, 7.300 küsur',
            paragraphs: [
              '03:17, Poyraz geçmedi. 03:40, geçmedi. 05:00, geçmedi.',
              'Sabah ilk tekneyle kasabaya indim. Kahvedeydi; motormuş. Bir şey demedim, o da demedi. Çayımı o ödedi.',
            ],
          },
        },
        {
          title: 'Beş tekne',
          evening:
            'Sis geri geldi, yanında rüzgâr getirdi. Kasabadan haber: beş tekne dışarıda kalmış. Biri Poyraz.',
          weather: ['fog', 'storm'],
          tier: 7,
          underline: 'none',
          calls: [
            {
              clock: '03:17',
              station: 'telsiz',
              line: 'Telsiz | «Yelkovan, Poyraz. Beş tekneyiz, hepimiz sana bakıyoruz. [Sis kalın, ışık az.]»',
              answer: 'scale',
              free: false,
              log: {
                right: '03:17, beş tekne ışığa baktı. Işık yetti.',
                other: '03:17, beş tekne ışığa baktı. Biraz beklettim.',
              },
            },
          ],
          page: {
            heading: 'İlyas, tarihsiz',
            paragraphs: [
              'Işık bir kişiye yanmaz. Kimin baktığını bilmezsin; bilmen de gerekmez.',
              'Ama bazı geceler bilirsin.',
            ],
          },
        },
      ],
      letter: {
        from: 'Zeynep',
        paragraphs: [
          'Merhaba. Ben Zeynep, İlyas dayının yeğeniyim. Liman Başkanlığı\'nın sana yazdığı mektubun bir kopyası bize de geldi. Dayım okuyamadı, ben okudum.',
          '«Eksik sayfaları sormasın» dedi. Sonra biraz düşündü: «Sobanın arkasına baksın.»',
          'Burada iyi. Deniz gören odayı ona verdik. Pencerenin önünde oturuyor, sırtı denize dönük. Her sabah balıktan dönen bir kaptan uğruyor, kapıdan tek kelime söylüyor, gidiyor. Dayım o kelimeyi duymadan kahvaltıya oturmuyor.',
          'Kelimeyi sana yazmıyorum. Kendin bulursun.',
        ],
        signature: 'Zeynep',
      },
    },
    {
      title: 'Poyraz',
      nights: [
        {
          title: 'Sobanın arkası',
          evening:
            'Sobanın arkasında bir tomar sayfa buldun. Yırtılmamışlar; saklanmışlar. Sobayı yerinden oynattın, yeniden ısınması gece yarısını geçer.',
          weather: ['stove'],
          tier: 6,
          underline: 'none',
          calls: [USUAL_CALL],
          page: {
            heading: 'Saklı sayfa · 1',
            paragraphs: [
              'Doktor iki kış dedi. Dördüncü kıştayım.',
              'Işığı artık görmüyorum. Sıcaklığını duyuyorum, sesini duyuyorum; mercek dönerken tıkırdar. Ama yandığını bilmek başka, görmek başka.',
              'Bunu deftere yazamam. Defteri Liman okur.',
            ],
          },
        },
        {
          title: 'Yandı',
          evening:
            'Demek her gece 03:17\'de bir soru soruluyordu. Soran İlyas\'tı, sormadan. Cevaplayan Poyraz\'dı, sorulmadan.',
          weather: ['gulls'],
          tier: 7,
          underline: 'none',
          calls: [
            poyraz('Yelkovan, burası Poyraz. Işığını görüyorum. Tamam.', {
              right: '03:17, Poyraz geçti. Dinledim. Artık neyi dinlediğimi biliyorum.',
              other: '03:17, Poyraz geçti. Cevap vermek istedim. Sıra bende değil.',
            }),
          ],
          page: {
            heading: 'Saklı sayfa · 2',
            paragraphs: [
              'Feride\'ye söylemedim. Otuz yıl 03:17\'de önümden geçti, tek kelime etmedi. Üç yıldır her gece telsizi açıp «ışığını görüyorum» diyor.',
              'Sanırım biliyor. Sanırım bildiğini bilmemi istemiyor.',
              'Kahvede sordu: neden hiç cevap vermiyorsun? Cevap verirsem sesim titrer, dedim. Demedim. İçimden dedim.',
            ],
          },
        },
        {
          title: 'Son sayfa',
          evening:
            'Hava dönüyor. Gün boyu ne varsa elden geçirdin: yeni halat, yeni conta, yeni fitil. İlyas\'ın notu yine aklında.',
          weather: ['maintenance'],
          tier: 8,
          underline: 'none',
          calls: [
            poyraz('Yelkovan, burası Poyraz. Işığını görüyorum. Elin alışmış. Tamam.', {
              right: '03:17, Poyraz geçti. «Elin alışmış» dedi. Bana dedi.',
              other: '03:17, Poyraz geçti. «Elin alışmış» dedi. Teşekkür edecektim; etmedim.',
            }),
          ],
          page: {
            heading: 'Saklı sayfa · son',
            paragraphs: [
              'Bu sabah 64 basamağı 65 saydım. Fener, basamağını şaşıran adama emanet edilmez.',
              'Yeni gelen yarın teknede. Uzun konuşursam anlar; tek cümle yeter. Anahtarı verip bineceğim.',
              'Arkama bakmayacağım. Bakarsam, baktığımı sanır.',
            ],
          },
        },
        {
          title: 'En uzun gece',
          evening:
            'Yılın en uzun gecesi. Deniz bütün gün demir rengiydi. Defterde İlyas\'tan sayfa kalmadı; bundan sonrası senin yazın.',
          weather: ['storm'],
          tier: 9,
          underline: 'none',
          calls: [
            poyraz('Yelkovan, burası Poyraz. Hava dönüyor. Yarın çıkmam diyeceğim ama çıkarım. Tamam.', {
              right: '03:17, Poyraz geçti. Yarın çıkmasın diye içimden geçirdim. Çıkar.',
              other: '03:17, Poyraz geçti. «Çıkma» diyecektim. Dinlemezdi.',
            }),
          ],
          page: {
            heading: 'Kendi sayfan',
            paragraphs: [
              'Bu gecenin satırı senin elinden çıktı. Yazın çizgiden kaymıyor.',
              'Bunu ilk kez fark ediyorsun. İlk kez, bunun bir şey olduğunu biliyorsun.',
            ],
          },
        },
        {
          title: 'Poyraz',
          evening:
            'Barometre dibe vurdu. Kasaba limanı kapattı. 23:40\'ta telsiz bir kez tıkladı: bir tekne dışarıda kalmış. Hangisi olduğunu sormana gerek yok.',
          weather: ['fog', 'storm'],
          tier: 10,
          underline: 'none',
          calls: [
            {
              clock: '01:10',
              station: 'telsiz',
              line: 'Telsiz | «Yelkovan, Poyraz. Motor durdu, sürükleniyorum.» [Sesi cılız, sinyal yetmiyor.]',
              answer: 'scale',
              free: false,
              log: { right: '01:10, Poyraz\'ın sesini buldum.', other: '01:10, Poyraz\'ın sesi bir gidip bir geldi.' },
            },
            {
              clock: '02:20',
              station: 'jenerator',
              line: 'Jeneratör | [Öksürdü, sustu.] Işık titriyor, Poyraz bakıyor.',
              answer: 'restart',
              free: false,
              log: { right: '02:20, jeneratör sustu. Kapattım, açtım, konuştum.', other: '02:20, jeneratör sustu. Işık titredi.' },
            },
            {
              clock: '03:17',
              station: 'fener',
              line: 'Fener | «Yelkovan, ışığını kaybettim.» [Sis ışığı yutuyor, bu güç yetmiyor.]',
              answer: 'scale',
              free: false,
              log: { right: '03:17. «Işığını görüyorum» dedi. Bu gece ilk kez soluk soluğa dedi.', other: '03:17. Işığı geç buldu.' },
            },
            {
              clock: '04:20',
              station: 'duduk',
              line: 'Sis Düdüğü | [Gündüz taktığın yeni contadan beri] düdük fısıldıyor.',
              answer: 'rollback',
              free: false,
              log: { right: '04:20, eski contayı geri taktım. İyi ile denenmiş aynı şey değil.', other: '04:20, düdük bir süre fısıldadı.' },
            },
            {
              clock: '05:10',
              station: 'iskele',
              line: 'İskele | Poyraz iskelede. [Tek halat bu dalgaya yetmez.]',
              answer: 'scale',
              free: false,
              log: { right: '05:10, ikinci halatı attım. Tuttu.', other: '05:10, halat gerildi. Tuttu, zor tuttu.' },
            },
          ],
          page: null,
        },
      ],
      letter: {
        from: 'İlyas',
        paragraphs: [
          'Zeynep yazıyor, ben söylüyorum. Yazısı benimkinden güzel, merak etme.',
          'Feride sabah geldi. Bu sefer kapıdan tek kelime söyleyip gitmedi. Oturdu, çay istedi, hepsini anlattı. Otuz bir yılda ondan duyduğum en uzun konuşmaydı.',
          'Sana bir şey bırakmadım sanma, bir şey bıraktım sanma. Fener kimsenin değil. Hayri Usta bana bırakmadı, ben sana bırakmadım. Işık yanar, biz sırayla bekleriz.',
          'Senden bir şey isteyeceğim. Bu gece 03:17\'de telsizi aç. Bu sefer cevap ver. Ne diyeceğini biliyorsun.',
          'Defterin son satırı boş. O satır senin. Bir gün sen de birine tek cümle söyleyip gideceksin; cümleni şimdiden seç.',
        ],
        signature: 'İlyas',
      },
    },
  ],

  ending: {
    /** Shown after the last night, before İlyas's letter. */
    dawn: [
      'Sabah oldu. Poyraz iskelede; bordası çizik, direği eğri, kaptanı ayakta.',
      'Feride Kaptan iskeleye çıktı. Önce feneri süzdü, aşağıdan yukarıya. Sonra seni.',
      '«Demek yenisi sensin» dedi. «İlyas\'a söyleyeceğim: yandı.»',
      'Bir şey daha diyecek gibi durdu. Demedi. Bu kıyının insanları tek cümleyle geçiniyor.',
    ],
    /** Shown after the letter: the one time the player answers. */
    ritual: {
      incoming: '03:17. Telsiz: «Yelkovan, burası Poyraz. Işığını görüyorum. Tamam.»',
      button: 'Mikrofona bas',
      reply: '«Poyraz, burası Yelkovan. Işık yanıyor. Tamam.»',
      after: 'Hat bir süre açık kaldı. Sonra kısa bir cızırtı. Gülmüş olabilir.',
    },
    /** The player writes one line for whoever comes next. */
    lastLine: {
      prompt: 'Defterin son satırı boş. Senden sonraki nöbetçi okuyacak.',
      placeholder: 'Işık sönmesin. Gerisi hallolur.',
      save: 'Deftere yaz',
    },
    closing: ['Herkes uyurken biri uyanık kalır.', 'Bu gece o sensin.'],
    unlocked: 'Sonsuz Kış açıldı: fenerde kaç gece dayanırsın?',
  },

  /** A line left by the previous player, when the game was opened from their link. */
  inherited: {
    heading: 'Defterin kapağına iliştirilmiş bir kâğıt',
    /** {line}, {name} and {n} are filled in. */
    body: '«{line}»',
    signed: '{name}, bu fenerin {n}. nöbetçisi',
    signedAnonymous: 'Bu fenerin {n}. nöbetçisi',
  },

  /**
   * The player's own logbook line for a night that was survived. Built from parts:
   * the opener, then the story call's log text, then at most one detail (first match).
   */
  ownLog: {
    /** {n} is the night number, {weather} one of the phrases below. */
    opener: '{n}. gece. {weather}. Işık yandı.',
    weather: {
      clear: 'Açık',
      fog: 'Sis',
      storm: 'Fırtına',
      crowd: 'Deniz kalabalık',
      maintenance: 'Bakım günü',
      gulls: 'Martılar huysuz',
      still: 'Dingin',
      stove: 'Soba geç yandı',
      'fog+storm': 'Sis ve fırtına',
      'fog+crowd': 'Sis, deniz kalabalık',
    },
    details: {
      /** After two or more failed attempts at this night. {k} is the attempt that worked. */
      retried: 'Bu geceyi {k}. kez yaşadım gibi geldi.',
      flawless: 'Kimse bir şey fark etmedi. İyi.',
      /** Light ended under %99.200. */
      close: 'Işık bir ara titredi. Kimseye söylemem.',
      /** {station} missed {k} times, k at least 3. */
      worstStation: '{station} {k} kez canımı sıktı.',
      /** {k} is at least 3. */
      teas: '{k} çay.',
    },
    /** A night that ended with the light out is never written down. */
    failed: 'Işık söndü. Bu gece deftere yazılmadı.',
  },
} as const satisfies {
  title: string;
  tagline: string;
  opening: readonly string[];
  notes: readonly { action: FenerAnswer | null; text: string }[];
  temperNotes: Readonly<Record<'fener' | 'duduk' | 'jenerator' | 'pompa' | 'telsiz' | 'iskele', string>>;
  chapters: readonly Chapter[];
  ending: unknown;
  inherited: unknown;
  ownLog: unknown;
};

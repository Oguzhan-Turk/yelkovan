/**
 * "Kedi kim?": the hidden cat of Ekip Gecesi (docs/game-design-faz-9.md §7). Final wording by
 * the main session; whoever wires it up does not rewrite it. {ad} is a nickname, {kedi} the
 * nickname of whoever was the cat.
 */

export const CAT_GAME = {
  /** The host's switch on the lobby board. */
  toggle: { name: 'Kedi kim?', note: 'Her katta biri gizlice kedi olabilir. Sabah oylanır.' },
  /** Everybody's own switch in the lobby. */
  optOut: { name: 'Kedi olmak istemiyorum', note: 'Kuraya girmezsin; oy vermeye devam edersin.' },

  /** To the cat only, as the night begins. */
  role: { head: 'BU GECE KEDİ SENSİN', line: 'Yaramazlık yap, yakalanma. En az ikisini bitir.' },
  /** To everybody on a floor of three or more, on the first night of a round. */
  warning: { head: 'BU KATTA BİR KEDİ OLABİLİR', line: 'Gözünü dört aç. Sabah soracağız.' },

  pranks: {
    cup: 'Kupayı devir',
    fur: 'Tüy bırak',
    light: 'Işığı kıs',
  },
  /** On the cat's device while it stands still at a prank spot. */
  hold: 'Kıpırdama…',
  /** On the cat's device when a prank is done: the list below shows how many. */
  done: 'Oldu.',
  /** On the cat's device, as a list heading: what the list is for. */
  list: 'İkisini yap, yakalanma',

  vote: {
    title: 'Kedi kimdi?',
    nobody: 'Kedi yoktu',
    /** Under the title while the count runs. */
    hint: 'Kendine oy veremezsin. Kedi de oy verir.',
    undecided: 'Karar çıkmadı.',
  },

  /** What the floor reads after the vote. `then` follows a moment later, when there is one. */
  verdicts: {
    caught: { line: 'Kedi yakalandı: {ad}!', then: 'Verdiği zarar geri alındı.' },
    wrong: { line: '{ad} kedi değildi. Özür borcunuz var.', then: 'Asıl kedi: {kedi}.' },
    missed: { line: 'Kedi aranızdaydı: {kedi}.', then: 'Kimse bir şey anlamadı.' },
    lazy: { line: 'Kedi {kedi} idi; bütün gece uyumuş.', then: 'Kedilik de emek ister.' },
    noCatAccused: { line: 'Kedi yoktu. {ad} gerçekten yanlış basmış.', then: 'Olur öyle. Çok olur.' },
    noCatRight: { line: 'Doğru bildiniz: bu gece kedi yoktu.', then: 'Şüphecilik bazen dinlenmeli.' },
    noCatUndecided: { line: 'Bu gece kedi yoktu.', then: 'Birbirinize boşuna baktınız.' },
  },

  /** Under the verdict of a night without a cat, when the one that lives in the office left the trace. */
  resident: 'Ortalığı ofisin kedisi karıştırmış.',
} as const;

/** New stories for the gazette (same shape as STORIES in ./gazette.ts). */
export const CAT_STORIES = [
  {
    stat: 'paws', from: 1, award: 'Sinsi Pati',
    lines: [
      { head: '{ad} bütün gece kediydi', sub: 'Kimse anlamadı. Kupa hâlâ yerde.' },
      { head: '{ad} iz bıraktı, kendini bırakmadı', sub: '{n} gece kedilik yaptı, {n} gece de yakayı kurtardı.' },
    ],
  },
  {
    stat: 'slandered', from: 1, award: 'İftira Kurbanı',
    lines: [
      { head: '{ad} kedi sanıldı', sub: 'Değildi. Yalnızca yanlış basıyordu.' },
      { head: '{ad} iftiraya uğradı', sub: '{n} kez suçlandı, {n} kez masum çıktı. Özür bekliyor.' },
    ],
  },
  {
    stat: 'caught', from: 1, award: 'Yakalanan Kedi',
    lines: [
      { head: '{ad} suçüstü yakalandı', sub: 'Kupanın başında görülmüş. İnkâr etmedi, miyavladı.' },
    ],
  },
  {
    stat: 'detective', from: 2, award: 'Dedektif',
    lines: [
      { head: '{ad} her şeyi görüyor', sub: '{n} gece doğru bildi. Yanında dikkatli olun.' },
    ],
  },
] as const;

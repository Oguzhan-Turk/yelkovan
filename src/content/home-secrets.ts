/**
 * What the home screen's picture says when it is poked (docs/game-design-faz-9.md §9).
 * Most reactions are wordless; these few bubbles are the exception and must stay rare.
 * Final wording by the main session; whoever wires it up does not rewrite it.
 */
export const HOME_SECRETS = {
  /** The office cat on the roof. One of these now and then, never twice in a row. */
  officeCat: ['Miyav.', 'Mrr.', '…', 'Yine mi sen?', 'Kahven soğuyor.', 'Çalışıyorum.', 'Bunu da devireyim mi?'],
  /** Said once in a long while, a wink at the team mode's hidden cat. */
  officeCatRare: 'Kedi kim? Ben değilim.',
  /** Pusula, on the rocks under the lighthouse. */
  islandCat: ['Miyav.', 'Balık?', 'Poyraz geçti mi?', 'Ay bu gece iyi.', '…'],
  /** The watchkeeper on the roof. */
  keeper: ['Selam.', 'Nöbetteyim.', 'Uyumuyorum, dinleniyorum.', 'Kahve bitti mi?', 'Daha sabah olmadı mı?'],
  /** The fenced lot on the shore, where another mode may stand one day. */
  lot: 'Burası için bir fikrimiz var.',
  /** In the badge cabinet. {n} found of {all}. */
  count: 'Ana sayfa sırları: {n}/{all}',
  badges: {
    some: { name: 'Kurcalayan', hint: 'Ana sayfada üç şeyi kurcala.' },
    all: { name: 'Her Taşın Altı', hint: 'Ana sayfadaki bütün sırları bul.' },
  },
} as const;

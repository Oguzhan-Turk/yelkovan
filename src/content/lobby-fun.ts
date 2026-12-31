/**
 * Texts of the waiting room's pastimes (docs/game-design-faz-9.md §11). Final wording by the
 * main session; whoever wires it up does not rewrite it. {ad} a nickname.
 */
export const LOBBY_FUN = {
  fish: { full: 'Doyduk.', crowd: '…' },
  board: { hello: 'HOŞ GELDİN {ad}', queue: 'SIRAYLA LÜTFEN' },
  vending: { stuck: 'SIKIŞTI' },
  bell: { gone: 'Zil kedide. Birazdan getirir.' },
  sofa: { creak: 'gıcırt' },
  floor: { everyone: 'Herkes burada.' },
  umbrella: { inside: 'İçeride açılmaz.' },
  pizza: { cold: 'Soğumuş. Yine de.', gone: 'Kutu boş. Kim yedi belli değil.' },
  plant: { dry: 'Sulanmadım.' },

  pager: {
    sign: 'NÖBET TELEFONU · almayın',
    taken: 'Nöbet telefonu alındı: {ad}. Kaçın.',
    yours: 'Birine değ, ona geçsin.',
    passed: 'Nöbet sende!',
    back: 'Telefon yerinde. Şimdilik.',
    left: 'Nöbet telefonu elinde kalan: {ad}.',
    story: { head: 'Nöbet telefonu sahibini buldu', text: '{ad} tura nöbet telefonuyla girdi. Geri vermek isteyen çıkmadı.' },
  },
} as const;

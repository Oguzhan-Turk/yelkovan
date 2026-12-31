/**
 * Texts of the co-workers who fill a building when few people are there
 * (docs/game-design-faz-9.md §12). Final wording by the main session; whoever wires it up
 * does not rewrite it. {ad} a nickname, {n} a number.
 */
export const TEAM_BOTS = {
  /** Their nicknames, in the order they are called in. None suggests a real person. */
  names: ['Gececi', 'Stajyer', 'Vardiya', 'Emekli', 'Yedek', 'Taşeron', 'Fazla Mesai', 'Çaycı', 'Arşiv', 'Santral', 'Bekçi', 'Kurye'],
  /** Next to a name wherever people are listed, and what a screen reader says. */
  mark: 'mesai arkadaşı',

  lobby: {
    call: 'Mesai arkadaşı çağır',
    hint: 'Az kişiyseniz bina dolsun. Gerçek biri gelince yer açarlar.',
    count: 'Kaç kişi olsun?',
    none: 'Çağırma',
    came: '{n} mesai arkadaşı geldi.',
    left: '{ad} mesaisini bitirdi.',
    alone: 'Tek başınasın. Mesai arkadaşı çağırırsan tur başlar.',
  },

  /** Under the season table and on the end screen of a round with one real player. */
  noSeason: 'Tek kişilik tur sezon tablosuna yazılmaz.',

  /** How the gazette speaks of them, as a group. */
  gazette: {
    group: 'mesai arkadaşları',
    filler: { head: 'Mesai arkadaşları yorum yapmadı', text: 'Tur boyunca {n} mesai arkadaşı görev başındaydı. Hiçbiri fazla mesai istemedi.' },
  },
} as const;

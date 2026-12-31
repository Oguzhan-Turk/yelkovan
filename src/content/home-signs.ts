/**
 * Everything the signs of the home screen say (docs/game-design-faz-12.md §10): on the places
 * themselves, and on the signboards that swing down from a place that has been chosen. What is
 * said about a series, the story or a building comes from where it is said elsewhere as well
 * (settings/, fener-story.ts, building.ts). {n} a number, {ad} a name, {puan} points.
 *
 * Final wording, confirmed by the main session (2026-12-30); NEW marks what Faz 12 §10 added.
 * Whoever wires it up does not rewrite it.
 */
export const HOME_SIGNS = {
  /**
   * On the buildings, and that of the daily shift on the screen of the flat. The team's has the name of the building, or this one. The old office is the
   * apartment building with our flat in it: HUZUR, peace, is on half the apartment buildings of
   * the country, and alarms ring in this one all night. `plaza`: on the roof where there is no team server.
   */
  names: { office: 'HUZUR APT.', daily: 'GÜNÜN NÖBETİ', team: 'EKİP GECESİ', plaza: 'PLAZA' },

  /** Over the line of a signboard; that of the lighthouse is on the screen of the flat. */
  headings: { lighthouse: 'Yelkovan Feneri', team: 'Ekip Gecesi', bottle: 'Meydan okuma' },
  /** The next night of a series; {n} is the night that comes. */
  go: 'Devam et: {n}. gece',
  /** The same after one that was walked out of: that one is lost, and nobody goes on with it. */
  goPast: '{n}. geceye geç',
  /** What a night that was walked out of costs is said on the line. {n} that night, {bedel} the price. */
  walkedOut: {
    /** NEW */
    certain: '{n}. gece yarıda kaldı, sayılmadı: {bedel}.',
    /** NEW */
    unsure: '{n}. gece yarıda kaldı. Başka sekmede oynamıyorsan sayılmaz: {bedel}.',
    ends: 'nöbet biter',
    /** NEW: when it has ended the series, the button that shows how it went. */
    see: 'Sonucu gör',
  },
  /** NEW */
  elsewhere: '{n}. gece başka bir sekmede oynanıyor.',

  daily: {
    /** NEW: after the name of what tonight brings. */
    open: 'tek hakkın var',
    played: '{puan} puan',
    /** NEW: the one official try is gone once it has been started. */
    abandoned: 'yarıda kaldı, hakkın bitti',
    elsewhere: 'başka sekmede oynanıyor',
    start: 'Geceye başla',
    /** NEW: when the official one has been used up. */
    practise: 'Antrenman yap',
    /** NEW: opens the window with what tonight brings, the rules and the streak. */
    about: 'Bu gece ne var?',
  },

  team: {
    /** NEW: into the building played last. */
    enter: 'Binaya gir',
    /** NEW: opens the window with all buildings, a new one, and the field for a link. */
    others: 'Başka bina',
    open: 'Bina aç',
    /** NEW: the same window for somebody without a building, for the field in it. */
    join: 'Linkle katıl',
  },

  /** NEW: over the page between two nights when the player comes back to it from the home: what comes, and under it what was. */
  back: { heading: '{n}. gece', abandoned: '{n}. gece yarıda kaldı, sayılmadı.', done: '{n}. gece bitti.' },

  /** The clock tower, for a keyboard and for those who listen; what is said of its bell when it has nothing else to tell. */
  tower: { name: 'Saat kulesi', rings: 'Dan.' },

  /** The two doors between the flat and the town, for a keyboard and for those who listen. */
  enter: 'Eve gir',
  leave: 'Kasabaya çık',
  /** The big screen at home while it is off, for whoever cannot see it. */
  screenOn: 'Ekranı aç',
  /** The record player at home, for whoever cannot see it. */
  player: 'Pikap',
  playerMuted: ' (ses kapalı)',

  first: {
    start: 'İlk gecene başla',
    note: '2 dakika',
  },
} as const;

/** Behind the question mark, at home and in the town: the three places. The games explain themselves. */
export const WHERE = {
  title: 'Ne nerede?',
  places: {
    home: { name: 'Ev', line: 'Tek başına oynadıkların, ekranda. Kaybedersen yalnızca ördek görür.' },
    plaza: { name: 'Plaza', line: 'Ekibin oyunları. Linki at, bakalım kim uyanık.' },
    town: { name: 'Kasaba', line: 'Gerisi. Yapacak iş yok, dokunacak şey çok.' },
  },
  /** The mark in the corner of the big screen. {ad} the game on it. */
  rules: '{ad}: nasıl oynanır?',
} as const;

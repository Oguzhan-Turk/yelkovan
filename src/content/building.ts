/**
 * The lasting building of Ekip Gecesi (docs/game-design-faz-9.md §8): seasons, the table,
 * the week's twist, ownership. Final wording by the main session; whoever wires it up does
 * not rewrite it. {bina} a building's name, {ad} a nickname, {n} a number.
 */
export const BUILDING = {
  /** Under the "EKİP GECESİ" sign on the home screen, when the player has a building. */
  home: {
    notYet: '{bina} · bu hafta oynanmadı',
    played: '{bina} · bu hafta oynandı',
    /** While somebody is in there: {kim} is a list of names, or a number of people. */
    waiting: '{kim} bekleme odasında.',
    night: 'Ekip Gecesi oynanıyor: {kim}.',
    studio: '{kim} stüdyoda.',
    words: 'Gizli Özne oynanıyor: {kim}.',
    people: '{n} kişi',
    more: '{n} kişi daha',
  },
  /** The home's team window. */
  list: {
    title: 'Binaların',
    open: 'Yeni bina aç',
    enter: 'Gir',
    forget: 'Listeden çıkar',
    gone: 'Bu bina artık yok.',
  },

  /** Whoever has the button of the lift has let the others wait at the doors for too long: the first of them reads this. */
  lift: { handed: 'Sıra sende, {ad} dalmış.' },
  /** On the easel by the lifts: what is on tonight; the line is said by whoever presses it. It goes by the evenings the building has played. */
  tonight: {
    label: 'BU GECE',
    words: 'Gizli Özne',
    wordsLine: 'Biri anlatır, takımı bilir.',
    kinds: {
      cat: { name: 'Kedi gecesi', line: 'Her katta bir kedi var.' },
      blackout: { name: 'Kesinti gecesi', line: 'Sigorta bu gece durmaz.' },
      crowd: { name: 'Kalabalık gece', line: 'Bütün katlarda kampanya var.' },
      quiet: { name: 'Sakin gece', line: 'Alarm az, hata pahalı.' },
      plain: { name: 'Sıradan gece', line: 'Bu gece sürpriz yok. Belki.' },
    },
  },

  season: {
    title: 'Sezon {n}',
    past: 'Geçmiş sezonlar',
    empty: 'Bu sezon henüz kimse oynamadı.',
    scoring: 'Puan: tur 1, Tam Bina 2, kedi olup kaçmak 2, kediyi bilmek 1. İki gecelik turda Tam Bina 1.',
    columns: ['Ad', 'Puan', 'Tur', 'Tam Bina', 'Çözülen', 'Yanlış', 'Kahve', 'Pati', 'Yakalanan', 'Dedektif', 'İftira', 'Yağma', 'Yakalama'],
    copy: 'Tabloyu kopyala',
    copied: 'Tablo kopyalandı. Bir hücreye yapıştır.',
    close: 'Sezonu kapat',
    closeTitle: 'Sezon {n} kapansın mı?',
    closeText: 'İlk üç rafa geçer, sayılar sıfırlanır. Eski sezonlar burada kalır.',
    closeYes: 'Kapat',
    no: 'Vazgeç',
  },

  /** Things in the lobby that show the building's past. */
  room: {
    board: 'Tablo',
    plaque: 'Sezon {n} · {ad}',
    cups: { five: '5 Tam Bina', ten: '10 Tam Bina' },
    plant: 'Saksı: {n} hafta',
    book: 'Ziyaretçi defteri',
    bookRow: '{ad} · {n} kez',
    photo: '{n}. tur',
  },

  /** The season's wall (docs/kelime-oyunu.md §11): the table of the word game, the titles, and picking one's own name. */
  wall: {
    columns: ['Ad', 'Son on oyun', 'Galibiyet', 'Mağlubiyet', 'Üst üste', 'Nöbet puanı'],
    wins: 'Üst üste {n} galibiyet',
    losses: 'Üst üste {n} kayıp',
    lastTen: '{w} galibiyet, {l} kayıp',
    titles: 'Lakaplar',
    second: 'İkinci yaprak',
    first: 'Birinci yaprak',
    who: 'Sen kimsin?',
    me: 'Ben {ad}',
    notMe: 'Ben o değilim',
    here: '{ad} şu an burada',
    came: '{ad} yeni bir pencereden geldi.',
  },

  owner: {
    label: 'Bina sahibi',
    pass: 'Sahipliği devret',
    passTitle: 'Bina {ad} adlı oyuncuya devredilsin mi?',
    passYes: 'Devret',
    merge: 'İki kaydı birleştir',
    mergeTitle: '{a} ve {b} aynı kişi mi?',
    mergeText: 'Sayıları toplanır, tek kişi olarak görünürler.',
    mergeYes: 'Birleştir',
    remove: 'Binayı sil',
    removeTitle: 'Bina silinsin mi?',
    removeText: 'Tablo, fotoğraflar ve defter gider. Geri alınamaz.',
    removeYes: 'Sil',
    no: 'Vazgeç',
    keep: 'Tarayıcı verin silinirse sahiplik de gider. Dolaptaki taşıma linkini sakla.',
  },
} as const;

/**
 * Texts that tell a team what the evening is for (docs/game-design-faz-12.md). Final wording
 * by the main session; whoever wires it up does not rewrite it. {ad} a nickname, {n} and {m}
 * numbers, {kat} a floor's number.
 */
export const GUIDE = {
  /** The first six seconds of the first night, over the scene. */
  brief: {
    goal: 'Hep birlikte: bütün katlar sabaha ışıkla çıksın.',
    floor: 'Senin katın: {kat}. kat.',
    later: '{n}. gece. Bütün katlar ışıkta kalsın.',
  },
  /** The whole building, in the top bar and on the morning screen. */
  house: {
    lit: 'Bina: {m} kattan {n} katı ışıkta',
    all: 'Bina: bütün katlar ışıkta',
    morning: 'Bu gece {m} kattan {n} katı sabahı gördü.',
  },

  cat: {
    /** One more line of the first night's brief while the hidden cat is on. */
    brief: 'Dikkat: her katta biri gizlice kedi olabilir. Sabah kim olduğunu oylarsınız.',
    /** Asked once of the owner on the roof after a building's first round. */
    offer: { title: '“Kedi kim?” açılsın mı?', text: 'Sonraki turlarda her katta biri gizlice kedi olabilir: küçük yaramazlıklar yapar, sabah kim olduğunu oylarsınız.', yes: 'Aç', no: 'Şimdilik kalsın' },
  },

  /** Those who only watch. */
  owl: {
    join: 'Bu turda sadece izleyeyim (baykuş ol)',
    leave: 'Bu turda ben de oynayayım',
    mark: 'baykuş',
    note: 'Baykuşlar oynamaz, izler. Kattan kata uçar, ifade gönderir.',
    hoot: 'hu hu',
  },

  fuse: {
    gone: 'SİGORTA ATTI',
    how: 'Biri bodruma insin: asansör, B.',
    going: '{ad} bodruma iniyor.',
    back: 'Işıklar geldi.',
  },

  /** Somebody from another floor: here to help, or to loot? (§4) */
  guest: {
    mark: 'misafir',
    /** Shown once to somebody who steps out on another floor. */
    note: 'Misafirsin. Doğrun bu kata yazılır, yanlışını kendi katın öder.',
    /** The same, while looting is on. */
    noteLoot: 'Misafirsin. Yardım et ya da bir şey kap: yanında iki saniye dur, asansöre yetiş.',
    /** To the floor's own people when somebody arrives. */
    arrived: '{ad} geldi. Yardıma mı, yağmaya mı?',
    /** How to throw somebody out, once. */
    howOut: 'Kovmak için yanına git ve dur. Masumsa ayıp olur.',
    locked: 'Bu kat zor durumda. Buradan bir şey alınmaz.',
    stamps: { caught: 'YAKALANDI', rude: 'AYIP OLDU', looted: 'YAĞMALANDI', gotAway: 'KAÇTI', neighbour: 'KOMŞU HAKKI' },
    /** Lines over the scene. {ad} the guest, {kim} who threw them out, {şey} what was taken. */
    caught: '{kim}, {ad} adlı misafiri yakaladı. {şey} yerine döndü.',
    rude: '{kim}, {ad} adlı misafiri kovdu. Oysa yardıma gelmişti.',
    looted: '{şey} yok. Biri almış.',
    things: { cup: 'Fincan', file: 'Dosya', flower: 'Çiçek', lamp: 'Masa lambası' },
    /** The lobby's switch. */
    toggle: { name: 'Komşuluk', help: 'Yalnızca yardım', loot: 'Yardım ve yağma', note: 'Başka kata giden yardım eder. Yağma açıksa bir şey de kapabilir; yakalanırsa bedelini katı öder.' },
    /** The morning's count. */
    morning: { title: 'Gecenin misafirleri', helped: '{ad} yardım etti: {n} alarm', looted: '{ad} bir şey kaptı: {şey}', caught: '{ad} yakalandı', rude: '{ad} boşuna kovuldu' },
  },

  /** For whoever started the round. */
  host: {
    end: 'Turu bitir',
    endTitle: 'Tur şimdi bitsin mi?',
    endText: 'Herkes çatıya çıkar. Yarıda biten tur sezon tablosuna yazılmaz.',
    endYes: 'Turu bitir',
    no: 'Oyuna dön',
    ended: '{ad} turu bitirdi.',
    cut: 'Yarıda bitti',
  },

  /** From the roof back to the waiting room, where the next game is called. */
  down: {
    go: 'Asansörle in',
    /** Under the button while it is somebody else's. */
    waits: '{ad} bekleniyor: asansörü o çağıracak.',
    yours: '{ad} dalmış, asansör sende.',
    still: 'Asansör hâlâ çalışıyor.',
  },

  /** The "?" of the waiting room: names of what stays lit in it, and what happens upstairs. */
  help: {
    title: 'Nasıl oynanır?',
    things: { game: 'Oyunu seç', start: 'Başlat', team: 'Ekibini seç', mix: 'Karıştır', call: 'Eksik varsa çağır' },
    /** Under the name of the lever: a press alone only makes it nod. */
    how: { mix: 'aşağı çek' },
    example: { say: '«İyiyim ben!»', before: 'Ekran ', clue: 'dondu', after: '.' },
    night: ['Çalana koş.', 'Tırnak içi laf, altı gerçek. Ona göre bas.', 'Son sabahı bütün katlar görürse kazandınız.'],
  },

  /** After a long sitting the lift asks first: on its display, and in the drawer with the button that says yes. */
  rest: { ask: 'Devam mı?', yes: 'Devam', why: 'Epey oynadınız, asansör soruyor.' },
} as const;

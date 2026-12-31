/** The flag on the clock tower. {ad} a nickname, {n} a number. */
export const FLAG_WORDS = {
  ask: 'Bayrak kime?',
  /** Where the lift goes for it: on its display and on the board next to it. */
  roof: 'Çatı',
  /** Pressed before it is due: what is missing. */
  missing: '{n} oyun kaldı',
  later: 'Yarın akşam',
  poster: 'Herkesin tek oku var.',
  tie: 'Berabere. Son ok: {ad}',
  tieMine: 'Berabere. Son ok sende.',
  /** Level, and whoever had the flag was not there to decide. */
  level: 'Berabereydi, ilk vurulan aldı.',
  /** On the roof after the last night, for whoever cannot start it. */
  soon: 'Bayrak kime? {ad} başlatınca oklar dağıtılır.',
  won: 'Bayrak el değiştirdi',
  darts: { one: 'Tek okla aldı.', more: '{n} ok yedi.' },
  /** For whoever holds no title: the game shrugs. */
  noReason: 'Sebebi çatıda kaldı.',
  aim: 'Ok at: {ad}',
  holds: '{ad}: bayrak zaten onda',
  isNew: '{ad}: binada yeni',
  hit: '{ad}, {kime} hedef aldı.',
  toTown: 'Kasabaya çık',
  /** The door of the tower. */
  door: 'Saat kulesi',
  since: { today: 'Bugün aldı', days: '{n} gündür onda' },
  low: 'Bayrak yarıda: sahibi ortada yok.',
  past: 'Kapıdaki çentikler',
  notch: '{ad}, {n} gün',
  days: '{n} gün',
  close: 'Kapıyı kapat',
} as const;

/** What is said of whoever has it: their title and its number, or how it came about. */
export const reasonOf = ({ why, darts }: { readonly why?: { readonly title: string; readonly line: string } | undefined; readonly darts: number }): { readonly title: string; readonly line: string } =>
  why ?? { title: darts === 1 ? FLAG_WORDS.darts.one : FLAG_WORDS.darts.more.replace('{n}', String(darts)), line: FLAG_WORDS.noReason };

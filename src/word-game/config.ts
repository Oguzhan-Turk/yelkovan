/** Every number of the word game (docs/kelime-oyunu.md). Times are milliseconds. */
export const WORD_GAME = {
  board: { first: 9, second: 8, none: 7, cat: 1 },
  clue: { least: 1, most: 9 },
  /** A person holds the number and one more, and never more than this. */
  darts: 4,
  /** So many darts open a word or ring the bell; one more from `many` guessers on; never more than there are guessers. */
  open: { need: 2, many: 6 },
  /** Guessers of one team, without the narrator. `alone`: the most of a single team that plays an imaginary rival. */
  team: { least: 1, most: 8, alone: 2 },
  /** To the board alone: so long, and so much longer for every wrong one of one's own, up to `laps`. */
  walk: { ms: 3000, lapMs: 1000, laps: 3 },
  /** Darts that stick on a walker send them back; one flies `flyMs`, and nobody throws again before `everyMs`. */
  jab: { hits: 2, flyMs: 600, everyMs: 800 },
  /** Head down, and nothing hits; after that a rest before the next time. */
  duck: { ms: 500, restMs: 500 },
  /** Ways to stand that a narrator chooses from. */
  poses: 4,
  /** What a booth can be filled with. */
  fills: ['water', 'popcorn', 'balloons', 'snow', 'cats'],
  /**
   * What the other team draws for whoever has walked to a wrong word (docs/kelime-oyunu.md §16). `w`, `h`: the sheet in its own
   * units. The pen is theirs for `ms`; a line that was let go of in time may arrive `graceMs` later. `points`: of one line;
   * `ink`: of the whole drawing, so that many lines weigh no more than a few long ones.
   */
  paper: { w: 100, h: 76, ms: 12_000, graceMs: 1000, strokes: 20, points: 40, ink: 320 },
  /** The sand glass (docs/kelime-oyunu.md §15). Off unless whoever starts has put one on the stage. */
  timer: {
    /** For the clue, for the guesses after it, and what the first clue of the game gets besides. */
    paces: {
      fast: { clue: 60_000, guess: 60_000, first: 30_000 },
      normal: { clue: 120_000, guess: 90_000, first: 60_000 },
      slow: { clue: 180_000, guess: 150_000, first: 60_000 },
    },
    /** For a right word, up to a full glass and no further. */
    rightMs: 15_000,
    /** What was sent in time may arrive so much later. */
    graceMs: 1000,
    /** So long a card or the bell is held (`SHOW.hold` of the page). */
    holdMs: 650,
    /** The sand does not run while the page shows what has happened: the opening of the game, the change of turn, a card with the silence before it. `rung`: the change of a turn that the sand has ended, for the page says that first. */
    stands: { opening: 3500, turn: 800, rung: 2000, card: 1400 },
    /** A microphone that changes hands while a clue is due leaves at least so much, once a turn. */
    micMs: 30_000,
    /** A right word this late is one for `Son Saniyeci`. */
    lastMs: 3000,
  },
} as const;
export type Pace = keyof typeof WORD_GAME.timer.paces;
export const PACES = Object.keys(WORD_GAME.timer.paces) as readonly Pace[];
export type Fill = (typeof WORD_GAME.fills)[number];

/** The room around the game. What keeps floods out is `TEAM.limits` (src/team/config.ts), as in the other rooms. */
export const WORD_ROOM = {
  /** People at once: two full teams and a dozen owls. */
  people: 30,
  /** With those who are away and may come back. */
  remembered: 60,
  /** A team that cannot go on has so long to come back; then the game is broken off. */
  stuckMs: 60_000,
  /** A game could start for so long and whoever may start it has not: then everybody who sits may. */
  openMs: 30_000,
  /** Clients ping every 10 seconds, but a tab in the background only once a minute. */
  silentMs: 75_000,
  /** Nobody has pressed anything for so long: the room closes, or a forgotten tab would keep it awake for days. */
  idleMs: 30 * 60_000,
  /** The owls clap for somebody who only watches, and not again before so long: once for the whole room. */
  clapMs: 4000,
  /** Characters in one message; the longest honest one is a hello with every id somebody ever had, about 700. */
  messageLength: 1024,
  clueLetters: 24,
  /** Games whose length is remembered. */
  history: 50,
} as const;

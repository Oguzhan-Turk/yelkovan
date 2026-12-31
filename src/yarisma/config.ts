/** Every number of the quiz show trial, in one place. Seconds, unless it says otherwise. */
export const SHOW = {
  /** So many darts of the team on a word, and anybody may open it from their desk; one more in a team of `many` or more. */
  together: 2,
  many: 6,
  /** Who sits at the desks of one team, without the one in the booth. */
  team: { least: 1, most: 8 },
  /** A start that cannot be pressed says why after so many seconds without a change, and shows it again after a rest. */
  untold: 3, retold: 1.6,
  /** Whoever arrives at a desk in the middle of a game: up in `up`, their plate lit in each of `blinks`, an owl looks for `looks`. */
  arrival: { up: 0.7, blinks: [[0.7, 1], [1.3, 1.6]], looks: 2.2 },
  /** So many darts stuck on somebody who walks to the board, and they stagger back. */
  hits: 2,
  /** Pressed no longer than `click` it is a dart; the ring shows after `ring` and is full after `hold`. */
  click: 0.35,
  ring: 0.2,
  hold: 0.65,
  /** From the hand to the word, and to somebody on the stage. */
  dart: 0.35,
  jab: 0.62,
  /** The blind goes up, the clue leaves the booth, the letters turn, the blind comes down. */
  clue: 2.1,
  /** How much of the booth fills with water with every wrong word, and what a right one lets out again. */
  water: { wrong: 0.2, right: 0.06, most: 0.64 },
  /**
   * The opening. The two shafts open in the floor, the towers rise out of them, ours a little before the other, and
   * settle; the blinds of the booths come down; after a moment of nothing the words turn up, one after another.
   */
  arrive: { shaft: 0.2, rise: 1.45, apart: 0.3, settle: 0.22, overshoot: 7, blinds: 0.25, quiet: 0.15, wave: 0.35, flip: 0.25, end: 3 },
  /** Time has ended a turn: the board says so, beside the empty glass, before anything else. The room stands for it (WORD_GAME.timer.stands.rung). */
  rung: 1.6,
  /** "Would it?" */
  hush: 1.05,
  flip: 0.34,
  right: 1.25,
  wrong: 3.1,
  walk: {
    /** Pixels a second at least; a far word is reached in no more than `most`. */
    speed: 190, most: 2.8,
    /** Under the desk before anybody sees them on the stage. */
    duck: 0.35,
    pole: 0.6,
    back: 330,
    /** Every wrong one of theirs sends them around a cone that stands so many pixels further, up to `laps` times. */
    farther: 190, laps: 3,
  },
  /** How long somebody keeps their head down, and nothing can hit them. */
  crouch: 0.5,
  /** The first time a dart flies at us, time runs this slowly until it lands or misses. */
  slow: 0.35,
  /** Hit once by us, the walker reels, and a colleague throws the second dart so much later. */
  second: 0.25,
  /** What colleagues do. Chances are 0..1. */
  /**
   * `quiet`: nothing ready and nothing moving for so long, and somebody does something about it.
   * `walks`: our turn from which somebody goes to the board alone, once a game.
   */
  mates: { sees: 0.5, falls: 0.24, joins: 0.65, aim: 0.8, ducks: 0.3, first: 1.1, last: 8, opens: 16, passes: 11, quiet: 4, walks: 3 },
  /**
   * The rival finds both of its words, or only one. `apart`: from card to card. So long after its first dart a card
   * opens, a second one follows `second` after the first. `after`: from the last card to our turn, `wrong` if there is
   * something on the sign to read.
   */
  rival: { both: 0.5, misses: 0.4, first: 0.5, apart: 2.5, second: 0.35, opens: 1.5, after: 1.4, wrong: 2.8 },
  /** Small answers to a click that changes nothing: how long each lasts. `peek`: the ring of the bell, how far at least. */
  answer: { hop: 0.5, clap: 0.8, wave: 1.1, peek: 0.7, least: 0.3, hold: 2.6 },
} as const;

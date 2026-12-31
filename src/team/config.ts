/** How a floor's night is scaled to the number of people on it. */
export interface CrewScale {
  /** How many times the alarms of a single player's night come. */
  readonly pace: number;
  /**
   * Multiplies what a mistake costs. More people meet more alarms, so each one has to weigh
   * less for two floors of equal skill to end up level.
   */
  readonly cost: number;
  /**
   * Points for a right answer and at most for being quick, for the same reason. Whole
   * numbers and not a factor: floors share their night, so one per cent decides who wins.
   */
  readonly base: number;
  readonly speedBonus: number;
}

/**
 * Every balance number of the team mode. What is not in here (walking, energy, perks,
 * alarm times) comes from the engine's own config. Durations are milliseconds.
 */
export const TEAM = {
  /** One step of the simulation, and the time between two snapshots. */
  stepMs: 125,
  maxPlayers: 20,
  maxWatchers: 10,
  minPlayers: 2,
  /** The largest crowd for each number of floors: up to 4 people share one floor, and so on. */
  floors: [4, 8, 15, 20],
  nights: { min: 2, max: 5, usual: 3 },
  /** Difficulty tier of each night. */
  tiers: [2, 4, 6, 7, 8],
  /**
   * Stretches the time alarms wait, by night. Generous, because alarms nobody gets to are
   * what sinks new players and small crews, who have nobody to spare.
   */
  patience: [1.8, 1.8, 1.8, 1.8, 1.8],
  /**
   * An alarm waits this much of what its night has planned for it (`patience`), chains aside: lamps, the clock and
   * a held station win some of it back. Here and not in the plan, so that a seed stays the night it was
   * (engine/pinned.test.ts).
   */
  wait: 0.635,
  /**
   * Multiplies everything a mistake costs, by the length of the round and by night, on top of the crew's
   * own factor. By length, so that no length is a gift: a mixed crew sees a short round through as often
   * as a long one.
   */
  cost: {
    2: [1, 1.9],
    3: [0.44, 1.05, 1.22],
    4: [0.41, 0.97, 1.14, 0.59],
    5: [0.41, 0.95, 1.07, 0.55, 0.55],
  } as Readonly<Record<number, readonly number[]>>,
  /** A wrong answer costs this much less than in a night alone: here it puts out the floor's lamps as well. */
  mistake: 0.6,
  /**
   * The most that may come of `cost` and `mercy` together: a missed chain never brings a full meter down
   * in one go, not even on a night of double costs.
   */
  dearest: 2.8,
  /**
   * The same by number of floors. The building is only saved when every floor is, so fewer
   * floors would make it much easier.
   */
  floorsCost: [1.3, 1.05, 1, 1],
  /**
   * The building listens: when a night went worse than usual, a mistake costs less in the
   * next one, and more when it went better. The same for every floor, so it favours none.
   * Without it a practised group always wins and a new one never does.
   */
  mercy: {
    /** What a floor of ordinary people loses in a night at cost 1, in thousandths of a percent. */
    usualLoss: 270,
    /** 0: does nothing. 1: every group ends up with the same loss. */
    strength: 0.65,
    min: 0.15,
    max: 1.9,
  },
  /**
   * How often stations give in to their temper, by night (see `bluff` in the engine's config).
   * The first night has to be honest: that is where newcomers learn what a station sounds like.
   */
  bluff: [0, 1 / 3, 1 / 2, 2 / 3, 2 / 3],
  /** Hours of the night with every clue highlighted, by night; none after the last entry. */
  highlightHours: [6, 2],
  /** By people on the floor, from one. Tuned with the bots; see fairness.test.ts and difficulty.test.ts. */
  crews: [
    { pace: 0.55, cost: 2.1, base: 500, speedBonus: 250 },
    { pace: 0.905, cost: 1.15, base: 300, speedBonus: 150 },
    { pace: 1.52, cost: 0.66, base: 180, speedBonus: 90 },
    { pace: 2.15, cost: 0.67, base: 135, speedBonus: 66 },
    { pace: 2.8, cost: 0.78, base: 106, speedBonus: 60 },
    { pace: 3.4, cost: 1.08, base: 90, speedBonus: 50 },
  ] as readonly CrewScale[],
  surprises: { fromNight: 2, every: 2 },
  chain: { extraSeconds: 9, quietAfter: 9 },
  /**
   * One quiet night among others costs a little more than it should; a whole week of them would sink nearly
   * everybody. Multiplies what mistakes cost in a quiet week, so that it ends about as often as any other.
   */
  quietWeekCost: 0.85,

  drawMs: 4_500,
  /** The lever that mixes the floors (doors.ts): how long everybody looks at it, how many ways it tries, how many rounds it knows. */
  mix: { showMs: 3_000, tries: 300, remembers: 8 },
  /** After a round everybody walks out of their lift by themselves for so long: that is nobody waiting in front of the doors. */
  comeOutMs: 5_000,
  /**
   * Votes are taken by where people stand (§2b). They are over as soon as everybody has walked and then stood
   * still for `stillMs`; whoever has not moved after `sleepyMs` keeps nobody waiting.
   * `machine`: right at the coffee machine is "no cat". Less than `reach`, or nobody who stands there could be accused.
   */
  vote: { reach: 7, machine: 4, holdMs: 800, stillMs: 2_000, sleepyMs: 9_000, leastMs: 2_500 },
  /** From the end of the votes to the next night. */
  countdownMs: 3_000,

  ride: { ms: 3_000, reach: 9, maxGuests: 2 },
  /** Between two words about the floors that are not urgent. */
  briefMs: 375,
  /** Positions on other floors, on a scale of 100, are told in steps of this. */
  briefStep: 4,
  /** The fuse in the basement. `marginMs` is what stays between its latest end and the morning. */
  blackout: { limitMs: 45_000, holdMs: 3_000, cost: 200, reach: 7, earliestMs: 8_000, marginMs: 2_000 },
  /** Points for every floor when the whole building sees the last morning. */
  fullHouseBonus: 2_000,

  walk: {
    /** A client may be this much faster than the rules say before it is held back. */
    tolerance: 1.15,
    /** Walking time a player can save up, so a hiccup in the network does not pull them back. */
    savedMs: 700,
    catSpeed: 60,
    /** Without word for this long nobody counts as walking any more. */
    staleMs: 500,
    /** Positions arrive a moment late; reach checks allow for it. */
    slack: 2,
  },
  /**
   * Walking and answering make tired, standing about hardly does (docs/game-design-faz-12.md §9). Energy goes
   * from 1 to 0. Somebody with none is slow, and coffee is where everybody has to go, or somebody for them.
   */
  energy: {
    /** Seconds from full to empty for somebody who does nothing at all. */
    idleSeconds: 260,
    /** For a hundred units of walking, more with something in the hands, and for an answer. */
    walk: 0.07,
    carrying: 1.5,
    answer: 0.045,
    /** Share of the speed that is left with no energy. */
    tiredFactor: 0.35,
    /** For one cup. The machine fills one at a time. */
    brewMs: 1_800,
    /** Below this somebody takes the cup that a colleague brings them. */
    welcomeBelow: 0.75,
  },
  /** Things in people's hands (things.ts). */
  things: {
    /** How close, and for how long to stand still, to take something. */
    reach: 4,
    takeMs: 350,
    /** Next to a colleague with empty hands it changes hands, and does not come back at once. */
    passReach: 6.5,
    passMs: 400,
    /** A cup that somebody has put down: warm for this long, then it is gone. Cups and tools are only taken by whoever stops right at them. */
    warmMs: 25_000,
    cupReach: 2.5,
    /** Whom somebody is on the way to is forgotten after this. */
    meetMs: 12_000,
    /** For a moment after that whoever has got it is this fast with it. */
    relay: { pace: 1.5, ms: 3_000 },
    pace: { usual: 0.72, clock: 0.6, coffee: 0.92, thermos: 0.95, lock: 0.95 } as Readonly<Partial<Record<string, number>>> & { readonly usual: number },
  },
  /** What pulls people off their posts (jobs.ts). */
  jobs: {
    /**
     * Share of the alarms that need a thing from elsewhere on the floor, at the beginning and at the end of each
     * night, and how much longer they wait. By people on the floor, because a small crew has nobody to spare.
     */
    fetch: {
      share: [[0, 0.2], [0.18, 0.32], [0.3, 0.42], [0.36, 0.42], [0.4, 0.42]] as readonly (readonly [number, number])[],
      byCrew: [0.4, 0.5, 0.6, 1, 1.28, 1.4],
      patience: 0.95,
      /**
       * While somebody stands there with nothing to do but to prop it up, its time runs at this pace. So it is
       * worth holding a post, and worth bringing the thing to whoever does. `tellMs`: how often its clock is put right.
       */
      held: 0.25,
      /** At most this much is won that way, as a share of its own time: propping up is no way to keep a station quiet. */
      most: 0.8,
      tellMs: 500,
    },
  },
  /** Taken home by the floor in the morning, kept for the round (things.ts). Three to choose from. */
  tools: {
    offered: 3,
    chooseMs: 12_000,
    /** Standing still this long next to the tool that is used on the spot, or to take one, or to put it back. */
    useMs: 800,
    /** Shouting takes less out of somebody than running there. */
    megaphone: { answer: 0.5 },
    fuse: { holdMs: 2_000 },
    thermos: { cups: 2, reach: 5, fillMs: 4_000, below: 0.4 },
    chair: { speed: 2.1, windUpMs: 220, straight: 0.92, stunMs: 600 },
    /** It is heavy and it runs down: whoever stands under it for `useMs` winds it up again. */
    clock: { patience: 1.15, runsMs: 14_000 },
  },
  /** The floor's streak of right answers lights lamps, and lamps are time (§9). */
  streak: { every: 2, lamps: 5, patience: 0.03, points: 0.25 },
  /** Whoever goes to another floor: to help, or to loot (§4)? Points are the floor's. */
  guest: {
    /** Standing still at a thing, how close, and until everybody can see that it is gone. */
    lootMs: 2_000,
    reach: 4.5,
    delayMs: 3_000,
    /** With something in the hands the lift takes its time. */
    doorsMs: 1_600,
    /** Share of the host floor's points that goes with the thing, in the morning. */
    share: 0.06,
    /** Next to a guest for this long: out. Somebody who carries off a thing can be caught on the run. */
    grabReach: 6,
    grabMs: 1_000,
    /** After something has gone from hand to hand between two people, neither shows the other the door for this long. */
    friendlyMs: 5_000,
    /** Shares of the host floor's points: what a caught thief's floor pays to it, and what it pays for somebody innocent. */
    fine: 0.09,
    rude: 0.02,
    /** For the guest's own floor, for every right answer elsewhere, as a share of what it brought. */
    neighbour: 0.25,
    /** Below this meter nothing can be taken from a floor. */
    safeAbove: 99_350,
    /** How long a thing stays away. A tool is gone until the morning. */
    goneMs: { cup: 20_000, file: 40_000, flower: 40_000, lamp: 40_000 },
    /** Alarms of the station that misses its file or its lamp wait this much shorter; without the flower everybody tires faster. */
    slowed: 0.75,
    gloom: 1.5,
  },
  /** Not a rule any more: only the old picture of the floors still asks for it. */
  purr: { reach: 12 },
  /** Those who only watch. An owl on a station turns its head before the station rings, and what it has seen coming waits a little longer. */
  owl: { reach: 10, settleMs: 1_500, earlyMs: 1_500, atOnce: 2, patience: 1.35 },
  /** "Kedi kim?": who hides as a cat on a floor, and what it can do (docs/game-design-faz-9.md §7). Meter values are thousandths of a percent. */
  cat: {
    /** People at home a floor needs for it. */
    minCrew: 3,
    /** Share of the nights without a cat. */
    noneShare: 1 / 4,
    /**
     * On a night without a cat, how likely the cat that lives in the office leaves one trace after all, so
     * that a trace proves nothing; in which part of the night it gets the idea; and how long it insists on
     * the mug, or on the fur, before anything will do. It happens at most `windowMs` after somebody could
     * have done it.
     */
    stray: { chance: 1 / 2, from: 0.25, to: 0.65, picky: 12_000, windowMs: 500 },
    /**
     * How long it has to stand still, by prank, and how close. Fur takes longer: nobody is to do it by
     * accident at a station they have just answered for. The room believes a client that is this much
     * early, for the network.
     */
    holdMs: { cup: 2_000, fur: 2_800, light: 2_000 },
    holdSlackMs: 250,
    reach: 8,
    /** Until a prank shows and takes effect. */
    delayMs: 3_000,
    /** What each prank takes from the floor's meter: all three are about as dear as one unanswered alarm. */
    share: 20,
    /** How much of what the cat has cost, verdict included, counts when the building judges how hard the night was (`mercy`). */
    felt: 0.7,
    /** No coffee after the cup; the next alarm of a station with fur waits this much shorter; the light is low. */
    spillMs: 8_000,
    furHaste: 1 / 4,
    dimMs: 5_000,
    /** Pranks it takes to win. */
    toWin: 2,
    /** On top of what is given back for catching it; the price of blaming somebody else; for knowing that there was none. */
    bounty: 30,
    slander: 30,
    right: 30,
    /** Points for catching it: on a full meter there is nothing else to win. */
    catchScore: 300,
    /** At most; see `vote`. */
    voteMs: 20_000,
    /** For the verdict, before the tools come out. */
    verdictMs: 7_000,
  },
  /** The waiting room (docs/game-design-faz-9.md §11). */
  lobby: {
    /** Units a second. The room lets nobody go faster, apart from `walk.tolerance` and the haste below. */
    speed: 34,
    /** Slices in the box, fresh with every round. */
    slices: 8,
    /** The cat takes the bell away when so many different people ring it within `withinMs`, and keeps it this long. */
    bell: { people: 3, withinMs: 4_000, goneMs: 60_000 },
    /** "Nöbet kimde?" */
    pager: {
      /** Standing at the reception: this long to pick it up, and this long to put it back. */
      takeMs: 1_000,
      backMs: 2_000,
      /** As close as two people who touch. */
      reach: 5,
      /** It cannot go back to whoever has just passed it on, nor on to anybody at all in the first moment. */
      noReturnMs: 2_000,
      graceMs: 700,
      /** The holder is a little faster, and a little more so once they have had it for `lateMs`. */
      haste: 1.12,
      lateMs: 20_000,
      lateHaste: 1.22,
      /** Whoever has it and does not take a step for so long is not playing: it goes back by itself. */
      idleMs: 15_000,
    },
    /** The vacuum cleaner (robot.ts): one can ride it. */
    robot: {
      /** Once round on its own. */
      lapMs: 35_700,
      /** With somebody on it, as a share of `speed`. */
      pace: 0.32,
      /** On its way back to its rounds, units a second. */
      homeSpeed: 9,
      /** Whoever says they get on has to be this close: the room knows them a moment late, and it moves. */
      reach: 5,
      /** After a ride it stands for a moment; so long nobody else gets on. */
      restMs: 700,
      /** Whoever sits on it and goes nowhere for so long has had their turn. */
      idleMs: 30_000,
    },
  },
  /** The lift of the lobby (lift.ts). */
  lift: {
    /** 3, 2, 1. */
    countMs: 3_000,
    /** Whoever may start does nothing for so long, with more than `share` of the others waiting at the doors: then those may, too. */
    standIn: { afterMs: 20_000, share: 0.5 },
    /** A line that breaks this soon after somebody has set out for the studio was theirs: nobody waits for them down here. */
    upMs: 10_000,
    /** So long the empty lobby waits for those who are up in the studio: what was set for the evening is still set when they come back. */
    studioMs: 3 * 3600_000,
  },
  helpMs: 6_000,
  emoteEveryMs: 800,
  /** Solved with this little left counts as the last moment. */
  lastMomentMs: 2_000,

  /** Somebody lost the connection where no place is kept for a whole game: how long they can come back as themselves. */
  awayMs: 60_000,
  /** Everybody did: how long the room waits, standing still, for the first to come back. */
  emptyGraceMs: 60_000,
  /** Offline for less than this at the start of a night, somebody still counts for its pace. */
  crewGraceMs: 30_000,
  /** The same for how many people a chain and the switches in the basement wait for. */
  absentMs: 10_000,
  /** A night in which no player does anything for this long is over: everybody has nodded off. */
  noddedOffMs: 180_000,
  /** For the last part of that everybody sees the building fall asleep; a word from anybody real wakes it. */
  drowsyMs: 30_000,
  /** After a round the host takes everybody down again. Whoever does nothing for so long is no longer waited for: then anybody may. */
  downAfterMs: 20_000,
  /**
   * One sitting: so long after its first game, or after so many, the lift asks whether to go on, and one press says yes.
   * A room in which nobody real has done anything for `pauseMs` begins a new one by itself.
   */
  sitting: { maxAgeMs: 90 * 60_000, maxGames: 8, /** So long the question has to be on the display before a press can be the answer to it. */
    askMs: 700,
    pauseMs: 30 * 60_000 },
  /**
   * So long after the last game that began with somebody their evening is over, and they may look into the mirror again
   * (mirror.ts): longer than from lunch to the end of the day, shorter than a night's sleep.
   */
  mirror: { heldMs: 6 * 60 * 60_000 },
  /** What a building keeps (record.ts), and for how long. */
  building: {
    people: 200,
    photos: 3,
    seasons: 5,
    /** A season cannot be closed before so many games, of the word game and counted rounds together, and so many days after it began. */
    ripe: { games: 30, days: 28 },
    /** So many games of the word game are written within so long; whatever is played beyond that counts for nothing. */
    counted: { games: 6, withinMs: 10 * 60_000 },
    /** Ids of one person, after entries were merged. */
    idsEach: 6,
    /** Days without a round until it deletes itself, and days until one goes that nobody has ever entered. */
    emptyDays: 180,
    unusedDays: 2,
    /** Nights a round needs for its Tam Bina to bring the season both points; a shorter one brings one. */
    wholeNights: 3,
    /** Tam Bina it takes for each cup on the shelf. */
    cups: [5, 10],
    /** Sizes of the plant by the door: one more with every week played. */
    plantSizes: 7,
  },
  /** The season's wall (wall.ts): what is kept of the word game, and what every title takes (word-titles.ts). */
  wall: {
    /** Games of the building that are kept; pairs are counted over all of them. */
    games: 40,
    /** A person's own latest games: what they are counted over. */
    last: 10,
    /** Games it takes for any title, for two people together; and rounds, for those of the night. */
    floor: 3,
    /** Clues it takes for an average. */
    clues: 5,
    /** Wins in a row whose end is worth a line, and those that are worth one when they are reached. */
    streak: 3,
    reached: [5, 3],
    /** Ids of games that are in already: one that is handed in again counts once. */
    booked: 40,
    /** The least for each title. Seconds for `thinker`, an average for `lofty`. */
    least: {
      unheard: 4, catGuide: 1, exact: 3, safe: 4, lofty: 2.5, thinker: 120, cursed: 3, micLover: 4,
      catFriend: 1, ally: 3, tourist: 4, toldYou: 2, misguide: 2, restless: 6, scorer: 2, soSure: 2, stillRight: 2, traffic: 3,
      // Only from games with a timer, where `thinker` counts nothing
      lastSecond: 2, eaten: 2,
      unbeaten: 3, badWeather: 3, streakKiller: 3, almost: 2,
      golden: 3, apart: 3, telepathy: 4, translator: 3,
      coffee: 10, gossip: 2,
    },
  },
  /** Mesai arkadaşları (colleague.ts): players the building brings along while few people are there. */
  bots: {
    /** People the building can be filled up to: every floor gets four. Real ones above that are welcome, they need nobody. */
    sizes: [4, 8, 12, 16],
    /** How often a room calls or sends them away: some trying out, then once every ten seconds. */
    calls: { perSecond: 1 / 10, burst: 10 },
    /** The support line on the wall of the lobby: so long it rings before the first of them comes, and then each of the others. */
    line: { ringMs: 1_600, nextMs: 1_300 },
    /**
     * They walk about in the lobby for this long after the last sign of a real person. Then they stay
     * where they are, and the room can sleep: a forgotten tab must not keep it awake.
     */
    lobbyMs: 30_000,
    /**
     * Without them the server would be asleep `asleepAfterMs` after the last word of a real person. Whatever
     * they walk about beyond that is on their account: `minutes` for a building and day, then they go home
     * until the next one. So whoever says a word every now and then cannot keep a building awake with them.
     */
    alone: { asleepAfterMs: 10_000, minutes: 20 },
    strollSpeed: 22,
    leaveSpeed: 34,
    /** Shares of what they do next in the lobby, and for how many seconds, from and up to. */
    errands: {
      sit: { share: 0.36, stay: [16, 44] },
      look: { share: 0.34, stay: [5, 15] },
      can: { share: 0.12, stay: [7, 9] },
      fish: { share: 0.08, stay: [4, 6.5] },
      umbrella: { share: 0.05, stay: [5.5, 7] },
      pizza: { share: 0.03, stay: [6, 8] },
      bell: { share: 0.02, stay: [4, 6] },
      emblem: { share: 0, stay: [8, 14] },
    },
    /** Under the umbrella something is said after four seconds: once a stay in the lobby is enough, then they go before. */
    briefly: 3.2,
    /**
     * A real person who stands on the emblem, under the umbrella or at one end of the fish gets company: with this
     * chance every second from each who has stood where they are for `settledMs`, and from the same one not again for `shyMs`.
     */
    company: { chance: 0.22, settledMs: 2_500, shyMs: 25_000, onEmblem: 3 },
    /**
     * With the phone of the watch in hand: `startMs` to understand it, then after the nearest one, real people as
     * if they were `preferred` closer; somebody else after `chaseMs`. After `passes` among themselves they put it back.
     */
    pager: { startMs: 1_100, chaseMs: 6_000, preferred: 30, turnMs: 350, passes: 3 },
    /** Out of the way of whoever carries it and comes this close, at this pace: slow enough to be caught. */
    flee: { from: 17, far: 18, speed: 25, turnMs: 600 },
    /**
     * On a floor with real people they are colleagues, not rivals: what a real person walks to or stands at is
     * theirs. See `open` and `yieldsTo` in bot.ts.
     */
    floor: {
      /** This long after an alarm has opened it is left to a real person who has nothing to do and is nearer. */
      courtesyMs: 1_200,
      /** At the beginning of a night they hold back: every alarm is left alone for longer, whoever is near. */
      opening: { lastsMs: 20_000, courtesyMs: 4_000 },
      /** Somebody who only stands there keeps an alarm to themselves for this long. */
      standingMs: 9_000,
      /** Cosine of the angle within which somebody walks towards an alarm. */
      heading: 0.94,
      /**
       * After an answer a co-worker steps back and takes a breath: the rest is for the others on the floor.
       * By number of floors, for the same reason as `floorsCost`.
       */
      breatherMs: [500, 300, 200, 200],
      /** How far it steps back. */
      backOff: 11,
    },
    /**
     * On a floor of their own they know what they are doing, or a large building would fall by floors no real
     * person has ever seen. Multiplies the time they read and their mistakes.
     */
    among: { reading: 0.8, errors: 0.5 },
    /** The same for those on a floor with real people: somebody new there needs colleagues who can carry a night. */
    beside: { reading: 0.95, errors: 0.7 },
    /**
     * Tools are for real people first: where one is on the floor as a night begins, co-workers leave them alone for
     * this long, or until somebody real has had one; and after that whenever a real person stands nearer. It lets go of one for a real person who comes this close.
     */
    tools: { waitMs: 15_000, stopsFor: 14 },
    /**
     * What an alarm lacks goes to the real person who is at it or nearly there, if that leaves them `leastMs` to read
     * and press, and does not take longer than `patienceMs` once the two are close.
     */
    hands: { leastMs: 4_500, patienceMs: 3_000, close: 14 },
    /**
     * Whoever is brought something waits for it this long, unless an alarm with less than `urgentMs` left can be
     * reached by them and by nobody else.
     */
    awaits: { waitMs: 4_000, urgentMs: 5_000 },
    /** When the fuse goes, real people on their floor get this long to go down themselves. */
    basementMs: 12_000,
  },
  /** Only cats left in a running game. */
  lonelyMs: 20 * 60_000,
  /**
   * After a stall, time goes on from there instead of catching up with more than two steps:
   * a server that is short of breath must not get a pile of work on top.
   */
  maxCatchUpMs: 250,

  limits: {
    /** Characters in one message; the longest honest one is a hello with every id somebody has ever had, about 600. */
    messageLength: 1024,
    /** People sent out whom the evening remembers, by their keys and by their ids. */
    banned: 60,
    /** Tokens per second and at most saved up, for all messages of a connection and for its moves. */
    messages: { perSecond: 20, burst: 40 },
    moves: { perSecond: 10, burst: 12 },
    /** Dropped messages in a row, without a good one paying them back, until the line is cut. */
    patience: 200,
    /** A new line has this long to say hello, and only so many may keep the room waiting at a time. */
    helloMs: 10_000,
    strangers: 5,
    /** Between two changes of looks, role or the building's name by one person. */
    changeMs: 1_000,
    /** For the keys of the lift: everybody hears of each. */
    dials: { perSecond: 3, burst: 10 },
    /** For one's own tag. */
    seats: { perSecond: 3, burst: 6 },
    /** For the season's table and the guest book, which are long. */
    asks: { perSecond: 1, burst: 5 },
    /** For taking a name from the list and giving it back, each of which the building writes down. */
    picks: { perSecond: 0.2, burst: 4 },
    /**
     * Clients ping every 10 seconds. In a game a line without a sign of life is given up after so long: there the room
     * speaks all the time, and whatever a page hears makes it ping, seen or not.
     */
    silentMs: 35_000,
    /** Otherwise after this. Where nothing is said a page nobody sees has only its timers, and those come once a minute. */
    silentIdleMs: 75_000,
    silentCheckMs: 5_000,
    /** Called this much later than it asked for, the room knows that it was stuck itself. */
    stallMs: 5_000,
    /** Characters waiting for a client that does not read them; more than half a minute of a busy night. */
    backlog: 256 * 1024,
  },
} as const;

/**
 * "Is anybody there?", asked from the town (glance.ts). Every question is a request to the server, and on the free plan
 * those are counted by the day: an idle tab costs `idleMs / everyMs` of them and then falls silent.
 */
export const GLANCE = {
  /** So often it is asked, at most, while the town or the flat is on the screen of a page that is seen. */
  everyMs: 60_000,
  /** Whoever comes back to the tab has it asked at once; but not twice within this. */
  againMs: 10_000,
  /** Without a finger, a key or the mouse for so long, nobody is looking. */
  idleMs: 10 * 60_000,
  /** An answer that takes longer is none. */
  patienceMs: 8_000,
  /** What has been heard is believed for so long. */
  freshMs: 90_000,
  /** The server gives everybody who asks within this the same answer, without waking the building again. */
  sharedMs: 5_000,
  /** Whoever comes out of the building waits this long for the first look at it, or would see themselves in its window. More than `sharedMs`. */
  leftMs: 7_000,
  /** What one address may ask: a whole office behind one, on a page that is opened by all at once. */
  asks: { perSecond: 1, burst: 60 },
  /** As many names are told. */
  names: 3,
  /** So many people can be counted in the windows of the waiting room; more are simply many. */
  figures: 6,
} as const;

/** The flag on the clock tower, and the darts on the roof that say whose it is (flag.ts, roof.ts). */
export const FLAG = {
  /** Games since the last vote, of any kind, before there is another; and never two on one evening. */
  games: 3,
  /** Real people it takes. */
  people: 3,
  /** So long everybody has to throw. */
  throwMs: 45_000,
  /** Nobody's dart is quicker than that. */
  apartMs: 250,
  /** And so long to think better of it, once all of them have. */
  settleMs: 3_500,
  /** Two are level: so long whoever had the flag has to decide. */
  tieMs: 15_000,
  /** The flag goes up the tower, and everybody looks at it; then the lift takes them down. The first five seconds show no name yet, and it takes time to find the way out. */
  showMs: 25_000,
  /** Whoever has carried it stays on the door of the tower: that many. */
  carriers: 12,
} as const;

/** The scale for a number of people; bigger floors than expected use the last one. */
export const crewScale = (people: number): CrewScale =>
  TEAM.crews[Math.min(TEAM.crews.length, Math.max(1, people)) - 1]!;

export function floorsFor(players: number): number {
  const index = TEAM.floors.findIndex((most) => players <= most);
  return index < 0 ? TEAM.floors.length : index + 1;
}

/**
 * Laf ve gerçek (docs/game-design-faz-10.md): every alarm has two parts.
 *
 *   say   what the station says, in its own voice. Shown in «…». NOT to be trusted: each station
 *         has a temper, and from the third night on its temper bends what it says.
 *   fact  what the watchkeeper sees. Always true. The answer always follows from the fact.
 *
 * After a correct answer the station says one more line (`after`): the punchline.
 *
 * The six tempers (the same six relationships in both places):
 *   drama    always sounds as if it had died            → pulls towards `restart`
 *   blame    always says you broke it                    → pulls towards `rollback`
 *   needy    always says it cannot cope alone            → pulls towards `scale`
 *   proud    always says nothing is wrong                → pulls towards `ignore`
 *   useless  what it says tells nothing (sulks, or chatters about something else)
 *   random   claims something different every time, with full confidence
 *
 * Rules for writers (tests enforce what can be checked):
 *   - `say`   at most 30 characters, no quotation marks (the interface adds them). A station keeps a few
 *             catchphrases and repeats them on purpose («Öldüm!»): that is how its temper is recognised.
 *   - `fact`  at most 60 characters, with [the clue] in square brackets. The clue gives the action away
 *             in everyday words:
 *               restart  – stuck, frozen, silent, not answering
 *               rollback – wrong since something was changed today
 *               scale    – not enough for what is asked of it: too many, overflowing, piling up
 *               ignore   – nothing is wrong: the cat, a gull, the wind, a test, a rehearsal
 *             Only rollback facts mention today, this morning, this evening or anything new. Only
 *             ignore facts mention a test or a rehearsal. A word from a key's name appears only in
 *             facts of that key (office: kasa → scale, dün → rollback; island: yedek → scale,
 *             eski → rollback, martı → ignore).
 *   - `sounds` the key a careless reader would press after reading only `say`; null when `say`
 *             tells nothing. A line is straight when `sounds` equals its answer, a bluff otherwise.
 *             `say` is free of the fairness rules (misleading is its job) but must not repeat the
 *             fact's clue word for word, and in a bluff it must be plain which key it pulls towards.
 *   - `after` at most 32 characters. Said after a correct answer.
 *   - per station and answer: five lines, two straight and three in the station's temper. Where
 *     the temper pulls towards the answer itself, all five sound like it.
 *   - no real people, companies or products.
 *
 * Final wording by the main session and its writers; whoever wires it up does not rewrite it.
 */

export type VoiceAction = 'restart' | 'rollback' | 'scale' | 'ignore';
export type Temper = 'drama' | 'blame' | 'needy' | 'proud' | 'useless' | 'random';

export interface VoiceLine {
  readonly say: string;
  readonly fact: string;
  readonly sounds: VoiceAction | null;
  readonly after: string;
}

export interface StationVoice {
  readonly temper: Temper;
  /** One sentence about who this is, for whoever writes or reads the lines. */
  readonly who: string;
  readonly lines: Readonly<Record<VoiceAction, readonly VoiceLine[]>>;
  /** Said after a wrong answer. */
  readonly wrong: readonly string[];
  /** Said when nobody came in time. */
  readonly late: readonly string[];
}

/** Which key each temper pulls towards; null: none in particular. */
export const TEMPER_PULL: Readonly<Record<Temper, VoiceAction | null>> = {
  drama: 'restart',
  blame: 'rollback',
  needy: 'scale',
  proud: 'ignore',
  useless: null,
  random: null,
};

const line = (say: string, fact: string, sounds: VoiceAction | null, after: string): VoiceLine => ({ say, fact, sounds, after });
export { line as voiceLine };

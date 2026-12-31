import { INK } from '../ornek-salon/hall';
import type { SoundMode } from '../meta/profile';
import type { SoundName } from '../ui/sound';
import { SOUND_ICON, SOUND_WORDS } from '../ui/volume';
import { slip } from '../yarisma/hourglass';
import { SPEAKER } from '../yarisma/pieces';
import { W } from '../yarisma/art';
import type { Ctx } from '../ui/scene/paint';

/**
 * What a sound of the studio is in a meeting, where twelve laptops share one call. 'colour' is not heard there. The rest
 * are signals, named by what they tell and listed with the more urgent last: somebody who hears nothing else knows when
 * the studio waits for them. With 'meeting:' in front it is heard in a meeting and nowhere else, for there what is heard
 * otherwise is colour, or nothing.
 */
const CALLS = ['start', 'hurry', 'turn', 'clue', 'gong', 'tell', 'over'] as const;
export type Call = (typeof CALLS)[number];
export type Purpose = 'colour' | Call | `meeting:${Call}`;
export type Play = (name: SoundName, purpose: Purpose, others?: boolean) => void;

/** No two signals of a meeting begin closer than this. */
export const APART_MS = 500;

export interface Speaking {
  readonly out: (name: SoundName, signal: boolean, others: boolean) => void;
  readonly mode: () => SoundMode;
  readonly now: () => number;
  /** `ms` 0: as soon as whatever is being done now is done. */
  readonly later: (act: () => void, ms: number) => void;
}

export function createVoice({ out, mode, now, later }: Speaking): Play {
  /** The signal that is about to sound: of all that are asked for before it does, the most urgent. */
  let due: { name: SoundName; others: boolean; rank: number } | null = null;
  let last = { at: -Infinity, rank: -1 };
  const release = (): void => {
    if (!due) return;
    const { name, others, rank } = due;
    due = null;
    last = { at: now(), rank };
    out(name, true, others);
  };
  return (name, purpose, others = false) => {
    const only = purpose.startsWith('meeting:');
    const meeting = mode() === 'meeting';
    if (only && !meeting) return;
    const call = (only ? purpose.slice('meeting:'.length) : purpose) as Call | 'colour';
    if (call === 'colour' || !meeting) { out(name, call !== 'colour', others); return; }
    const rank = CALLS.indexOf(call);
    const since = now() - last.at;
    // Right after one that has sounded only what matters more is kept, for when that one has had its half second
    if (since < APART_MS && rank <= last.rank) return;
    if (due) { if (rank > due.rank) due = { name, others, rank }; return; }
    due = { name, others, rank };
    later(release, Math.max(0, APART_MS - since));
  };
}

/** Seconds the loudspeaker says in a word what it has been turned to. */
export const TOLD = 1.4;

/** The loudspeaker of the studio with its three states, drawn as everywhere in the town; `told`: with its word. */
export function soundKey(ctx: Ctx, mode: SoundMode, over: boolean, told: boolean): void {
  ctx.save();
  ctx.translate(SPEAKER.x - 15, SPEAKER.y - 15);
  ctx.scale(1.25, 1.25);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [width, color, alpha] of [[5, INK, 1], [2, mode === 'off' ? '#ff5a45' : '#fff8e6', over ? 1 : 0.7]] as const) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    for (const d of SOUND_ICON[mode]) ctx.stroke(new Path2D(d));
  }
  ctx.restore();
  if (over || told) slip(ctx, Math.min(SPEAKER.x, W - 46), SPEAKER.y - 30, SOUND_WORDS[mode]);
}

import type { Run } from '../engine';
import { clockDative, formatScore } from './format';
import type { Challenge } from '../meta/challenge';

/** How far off still counts as close, as a share of the score to beat. */
const CLOSE = 0.15;

/** "So close" lines that make another run tempting, most painful first. At most two. */
export function nearMisses(run: Run, previousRecord: number, rival: Challenge | null, rivalName: string): string[] {
  const lines: string[] = [];
  const secondsPerHour = run.shiftSeconds / 8;
  const left = Math.ceil(run.shiftSeconds - run.elapsed);
  if (!run.won && left <= secondsPerHour) {
    lines.push(`08:00'e ${left} saniye kalmıştı.`);
  } else if (!run.won) {
    const toNextHour = Math.ceil(secondsPerHour - (run.elapsed % secondsPerHour));
    const nextHour = (Math.floor(run.elapsed / secondsPerHour) + 1) * 60;
    if (toNextHour <= 6) lines.push(`${clockDative(nextHour)} ${toNextHour} saniye kalmıştı.`);
  }
  const behindRival = rival ? rival.score - run.score : 0;
  if (rival && behindRival > 0 && behindRival <= rival.score * CLOSE) {
    lines.push(`${rivalName} ile aranda ${formatScore(behindRival)} puan vardı.`);
  }
  const behindRecord = previousRecord - run.score;
  if (behindRecord > 0 && behindRecord <= previousRecord * CLOSE) {
    lines.push(`Rekoruna ${formatScore(behindRecord)} puan kaldı.`);
  }
  return lines.slice(0, 2);
}

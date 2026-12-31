import type { NightRun } from '../engine';
import { totalScore, type Challenge } from '../meta/challenge';
import { clockDative, formatScore } from './format';

/** How far off still counts as close, as a share of the score to beat. */
const CLOSE = 0.15;

const isClose = (behind: number, target: number): boolean => behind > 0 && behind <= target * CLOSE;

/** How close the night was to its morning, or to the next hour. */
function nearClock({ won, elapsed, nightSeconds, hourlyScores }: NightRun): string[] {
  if (won) return [];
  const secondsPerHour = nightSeconds / hourlyScores.length;
  const left = Math.ceil(nightSeconds - elapsed);
  if (left <= secondsPerHour) return [`${clockDative(hourlyScores.length * 60)} ${left} saniye kalmıştı.`];
  const toNextHour = Math.ceil(secondsPerHour - (elapsed % secondsPerHour));
  const nextHour = (Math.floor(elapsed / secondsPerHour) + 1) * 60;
  return toNextHour <= 4 ? [`${clockDative(nextHour)} ${toNextHour} saniye kalmıştı.`] : [];
}

/** "So close" lines that make another run tempting, most painful first. At most two. */
export function dailyNearMisses(run: NightRun, rival: Challenge | null, rivalName: string): string[] {
  const lines = nearClock(run);
  if (rival) {
    const behind = totalScore(rival) - run.score;
    if (isClose(behind, totalScore(rival))) lines.push(`${rivalName} ile aranda ${formatScore(behind)} puan vardı.`);
  }
  return lines.slice(0, 2);
}

/** `run` is the night that ended it; null when the player walked out of that one. */
export function seriesNearMisses(
  run: NightRun | null,
  mine: { readonly survived: number; readonly score: number },
  best: { readonly nights: number; readonly score: number },
  rival: Challenge | null,
  rivalName: string,
): string[] {
  const lines = run ? nearClock(run) : [];
  if (rival?.kind === 'series') {
    const nights = rival.survived - mine.survived;
    const points = totalScore(rival) - mine.score;
    if (nights === 1) lines.push(`${rivalName} ile aranda 1 gece vardı.`);
    else if (nights === 0 && isClose(points, totalScore(rival))) {
      lines.push(`${rivalName} ile aranda ${formatScore(points)} puan vardı.`);
    }
  }
  if (best.nights - mine.survived === 1) lines.push('Rekoruna 1 gece kaldı.');
  else if (best.nights === mine.survived && isClose(best.score - mine.score, best.score)) {
    lines.push(`Rekoruna ${formatScore(best.score - mine.score)} puan kaldı.`);
  }
  return lines.slice(0, 2);
}

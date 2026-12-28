import type { Run } from '../engine';
import { TEAM_INFO } from './teams';

/** 312 minutes -> "05:12" */
export function formatClock(minutes: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** 99184 (thousandths of a percent) -> "%99.184" */
export function formatUptime(milli: number): string {
  return `%${(milli / 1000).toFixed(3)}`;
}

/** 80 -> "−0.080" */
export function formatCost(milli: number): string {
  return `−${(milli / 1000).toFixed(3)}`;
}

/** 18450 -> "18.450" */
export function formatScore(score: number): string {
  return String(score).replace(/\B(?=(\d{3})+$)/g, '.');
}

const ONES = ['a', 'e', 'ye', 'e', 'e', 'e', 'ya', 'ye', 'e', 'a'];
const TENS = ['a', 'a', 'ye', 'a', 'a', 'ye'];

/** Adds the Turkish dative suffix as the time is read aloud: 05:12'ye, 08:00'e, 03:40'a. */
export function clockDative(minutes: number): string {
  // On the hour the spoken word is the hour itself ("sekize"), otherwise the minutes.
  const spoken = minutes % 60 === 0 ? Math.floor(minutes / 60) : minutes % 60;
  const suffix = spoken % 10 === 0 ? TENS[spoken / 10] : ONES[spoken % 10];
  return `${formatClock(minutes)}'${suffix}`;
}

export interface ShareInfo {
  readonly run: Pick<Run, 'role' | 'clockMinutes' | 'resolved' | 'uptime' | 'score'>;
  readonly title: string;
  /** Number of the daily shift, or null for a free one. */
  readonly day: number | null;
  readonly official: boolean;
}

/** "Nöbetçi #12", with a note when the attempt does not count. */
export function shiftName({ day, official }: Pick<ShareInfo, 'day' | 'official'>): string {
  if (day === null) return 'Nöbetçi';
  return official ? `Nöbetçi #${day}` : `Nöbetçi #${day} (antrenman)`;
}

export function shareText(info: ShareInfo): string {
  const { run, title } = info;
  return [
    `${shiftName(info)} 🚨 ${TEAM_INFO[run.role].role} · ${formatClock(run.clockMinutes)}`,
    `${run.resolved} incident · uptime ${formatUptime(run.uptime)} · ${formatScore(run.score)} puan`,
    `Unvan: ${title}`,
  ].join('\n');
}

/** Name of whoever sent a challenge. */
export function rivalName(name: string): string {
  return name || 'Bir nöbetçi';
}

export function challengeText(run: Pick<Run, 'clockMinutes' | 'score'>): string {
  return `Nöbetçi'de ${clockDative(run.clockMinutes)} kadar dayandım, ${formatScore(run.score)} puan. Aynı nöbet, sıra sende:`;
}

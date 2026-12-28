import type { Game, Team } from '../engine';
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

export type ShareStats = Pick<Game, 'clockMinutes' | 'resolved' | 'uptime' | 'score'>;

export function shareText(stats: ShareStats, role: Team): string {
  return [
    `Nöbetçi 🚨 ${TEAM_INFO[role].role} olarak ${clockDative(stats.clockMinutes)} kadar dayandım`,
    `${stats.resolved} incident · uptime ${formatUptime(stats.uptime)} · ${formatScore(stats.score)} puan`,
  ].join('\n');
}

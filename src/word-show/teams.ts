import { WORD_GAME } from '../word-game/config';
import type { PersonInfo, RoomInfo } from '../word-game/protocol';
import type { Id, Team } from '../word-game/rules';
import type { View } from '../word-game/view';
import { crew, desk, type Client } from './model';

/** What the screens read out of a room about its teams: what is missing, who starts, where a chair is free. Pure. */
const TEAMS: readonly Team[] = ['blue', 'red'];
export const other = (team: Team): Team => (team === 'blue' ? 'red' : 'blue');
/** Those of a single team that plays an imaginary one. */
const ALONE = WORD_GAME.team.alone + 1;

export const standing = (r: RoomInfo): readonly PersonInfo[] => r.people.filter((p) => p.here && p.seat === null);
/** Those the lever would seat. */
export const playersOf = (r: RoomInfo): readonly PersonInfo[] => r.people.filter((p) => p.here && p.seat !== 'owl');

/** Whether they may pull the lever and start. */
export function leads(r: RoomInfo, me: Id): boolean {
  const seat = r.people.find((p) => p.id === me)?.seat;
  return r.host === me || (r.open && (seat === 'blue' || seat === 'red'));
}

/** Why no game could start, in the order in which it is shown. `lever`: two who sit opposite one another, and nobody else. */
export type Missing = { readonly t: 'seat' | 'mic'; readonly team: Team } | { readonly t: 'lever' } | { readonly t: 'people' };
export function missing(r: RoomInfo): readonly Missing[] {
  const [blue, red] = [crew(r, 'blue').length, crew(r, 'red').length];
  const out: Missing[] = [];
  const unseated = standing(r).length > 0;
  const seat = (...teams: Team[]): void => { for (const team of teams) out.push({ t: 'seat', team }); };
  if (blue + red === 0) seat('blue', 'red');
  else if (Math.min(blue, red) === 0) {
    // One of them needs somebody beside them; too many for one team need another
    if (blue + red === 1) seat(blue ? 'blue' : 'red');
    else if (blue + red > ALONE) seat(blue ? 'red' : 'blue');
  } else if (blue + red > 2 || unseated) seat(...TEAMS.filter((t) => (t === 'blue' ? blue : red) === 1));
  const opposite = blue === 1 && red === 1 && !unseated;
  const seats = out.length > 0;
  for (const team of TEAMS) if ((team === 'blue' ? blue : red) > 0 && r.mics[team] === null) out.push({ t: 'mic', team });
  if (opposite) out.push({ t: 'lever' });
  if (seats && unseated) out.push({ t: 'people' });
  return out;
}

/** What a start that cannot be pressed says by itself: one line at the button, and what lights up with it. */
export interface Hint {
  readonly line: string;
  readonly asks: readonly Missing[];
  /** The free chair to light up, for two who sit or stand apart. */
  readonly chair: Team | null;
  readonly invite: boolean;
}
const TOWER_OF: Readonly<Record<Team, string>> = { blue: 'Mavi', red: 'Kırmızı' };
/** Null while a game could start, or nothing is missing but the one who starts: the button says who that is. */
export function hintOf(r: RoomInfo, me: Id): Hint | null {
  if (r.ready) return null;
  const say = (line: string, asks: readonly Missing[] = [], chair: Team | null = null, invite = false): Hint => ({ line, asks, chair, invite });
  if (r.people.filter((p) => p.here).length === 1) return say('Bir kişi daha lazım. Daveti gönder.', [], null, true);
  const two = playersOf(r);
  const apart = two.length === 2 && !(two[0]!.seat !== null && two[0]!.seat === two[1]!.seat);
  if (apart) {
    // Beside the other one if they sit, else beside ourselves; with both on their feet either tower will do
    const seated = [...two].sort((a, b) => Number(a.id === me) - Number(b.id === me)).map((p) => p.seat).find((s) => s === 'blue' || s === 'red') ?? null;
    const asks = (seated ? [seated] : TEAMS).map((team): Missing => ({ t: 'seat', team }));
    return say('İki kişiyseniz aynı kuleye oturun, karşınıza Hayali Rakip çıkar.', asks, seated);
  }
  const list = missing(r);
  const teams = (t: 'seat' | 'mic'): readonly Team[] => list.flatMap((m) => (m.t === t ? [m.team] : []));
  const [seats, mics] = [teams('seat'), teams('mic')];
  if (seats.length) return say(seats.length > 1 ? 'Önce iki kuleye de oturun.' : `${TOWER_OF[seats[0]!]} kulede bir kişi daha lazım.`, list.filter((m) => m.t !== 'mic'));
  if (mics.length) return say(mics.length > 1 ? 'İki kulede de mikrofonu biri alsın.' : `${TOWER_OF[mics[0]!]} kulenin mikrofonunu biri alsın.`, list);
  return null;
}

/** The tower that is shorter by two or more, unless one team alone is what they want. */
export function uneven(r: RoomInfo): Team | null {
  const [blue, red] = [crew(r, 'blue').length, crew(r, 'red').length];
  if (Math.abs(blue - red) < 2 || (Math.min(blue, red) === 0 && blue + red <= ALONE)) return null;
  return blue < red ? 'blue' : 'red';
}

/** Whether everybody who is here sits where they sat when the last game ended. */
export function sameTeams(r: RoomInfo, v: View | null): boolean {
  if (!v?.over) return false;
  return r.people.every((p) => {
    if (!p.here) return true;
    const was = v.people[p.id];
    const team = was && was.role !== 'owl' ? was.team : null;
    return (p.seat === 'blue' || p.seat === 'red' ? p.seat : null) === team;
  });
}

/** While a game runs: the chair that whoever only watches may take. The same as `maySit` of the rules, from what a view tells. */
export function maySit(c: Client, team: Team): boolean {
  const v = c.view;
  const p = v?.people[c.me];
  if (!v || !p || v.over || !p.here || p.role !== 'owl' || p.knows || team === v.rival) return false;
  const here = (t: Team): number => desk(v, t).filter((id) => v.people[id]!.here).length;
  if (here(team) >= (v.rival ? WORD_GAME.team.alone : WORD_GAME.team.most)) return false;
  return p.team ? p.team === team : v.rival !== null || here(team) <= here(other(team));
}

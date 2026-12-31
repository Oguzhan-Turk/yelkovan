import './team-home.css';
import { BUILDING } from '../content/building';
import type { Crowd, Glance } from '../team/glance';
import type { KnownBuilding } from '../meta/buildings';
import type { Profile } from '../meta/profile';
import { roomOf } from '../meta/team-link';
import { weekOf, type TeamRecord } from '../meta/team-record';
import { HOME_SIGNS } from '../content/home-signs';
import { h } from './dom';
import type { Pane } from './window';

/** The team's place on the home screen: what its board says, and the window behind that. Only in a game with a room server. */

const totals = ({ games, full }: TeamRecord): string =>
  games > 0 ? `${games} gece birlikte${full > 0 ? `, ${full} kez Tam Bina` : ''}.` : 'Toplantıda 2–20 kişi, yaklaşık 10 dakika.';

/** "Pusula Plaza · bu hafta oynanmadı" */
const lineOf = ({ name, week }: KnownBuilding, today: number): string =>
  BUILDING.home[week !== null && week >= weekOf(today) ? 'played' : 'notYet'].replace('{bina}', name);

/** The latest building, or what the mode is about for whoever has none yet: the line of the signboard. */
export function teamState({ buildings, team }: Profile, today: number): string {
  const latest = buildings.at(-1);
  return latest ? lineOf(latest, today) : totals(team);
}

/** "Ada, Deniz ve 3 kişi daha"; those without a name are only counted. */
function listOf({ n, names }: Crowd): string {
  const { people, more } = BUILDING.home;
  if (names.length === 0) return people.replace('{n}', String(n));
  const all = n > names.length ? [...names, more.replace('{n}', String(n - names.length))] : names;
  return all.length === 1 ? all[0]! : `${all.slice(0, -1).join(', ')} ve ${all.at(-1)!}`;
}

/** What the board of the plaza says: who is in there now and what they play, or what it says when nobody is. */
export function teamPlate(profile: Profile, today: number, glance: Glance | null): { readonly heading: string; readonly line: string } {
  const latest = profile.buildings.at(-1);
  if (!latest || !glance) return { heading: HOME_SIGNS.headings.team, line: teamState(profile, today) };
  const { waiting, night, studio, words } = BUILDING.home;
  const { down, floors, up, live } = glance;
  // A name may hold anything, also what `replace` would take for a pattern
  const said = (line: string, crowd: Crowd): string[] => (crowd.n > 0 ? [line.replace('{kim}', () => listOf(crowd))] : []);
  return { heading: latest.name, line: [...said(floors > 0 ? night : waiting, down), ...said(live ? words : studio, up)].join(' ') };
}

/** Whether the latest building has seen a night this week: then there are people in its windows. */
export function isPlayedThisWeek({ buildings }: Profile, today: number): boolean {
  const week = buildings.at(-1)?.week ?? null;
  return week !== null && week >= weekOf(today);
}

function button(className: string, label: string, action: () => void, name = ''): HTMLButtonElement {
  const b = h('button', { type: 'button', class: className, ...(name ? { 'aria-label': `${name}: ${label}` } : {}) }, label);
  b.addEventListener('click', action);
  return b;
}

/** The way to the team: into a building one knows, a new one, or one that somebody else has opened. */
export function teamPane({ buildings, team }: Profile, today: number, onTeam: (room: string | null) => void, onForget: (room: string) => void): Pane {
  const link = h('input', { class: 'field', type: 'text', id: 'team-link', placeholder: 'Linki buraya yapıştır', autocomplete: 'off', enterkeyhint: 'go' });
  const problem = h('p', { class: 'link-form__problem', role: 'status' });
  const enter = h('form', { class: 'link-form' }, h('label', { for: 'team-link', class: 'visually-hidden' }, 'Oda linki'), link, h('button', { type: 'submit', class: 'gbtn' }, 'Katıl'));
  enter.addEventListener('submit', (e) => {
    e.preventDefault();
    const room = roomOf(link.value);
    if (room) return onTeam(room);
    problem.textContent = link.value.trim() ? 'Bu bir oda linkine benzemiyor. Toplantı sohbetindekini olduğu gibi kopyala.' : 'Önce linki yapıştır.';
    // In a low window it is written below the edge
    problem.scrollIntoView({ block: 'nearest' });
  });
  const known = [...buildings].reverse();
  // Only the latest has the large button: most people have one team
  const list = h('ul', { class: 'buildings' }, ...known.map((b, i) => h('li', { class: 'buildings__one' },
    h('p', { class: 'buildings__line' }, lineOf(b, today)),
    button(`gbtn buildings__enter${i === 0 ? ' gbtn--primary' : ''}`, BUILDING.list.enter, () => onTeam(b.id), b.name),
    button('gbtn gbtn--quiet gbtn--small', BUILDING.list.forget, () => onForget(b.id), b.name))));
  const has = known.length > 0;
  return {
    title: has ? BUILDING.list.title : 'Ekip Gecesi',
    body: [
      ...(has ? [list] : [h('p', { class: 'window__text' }, 'Bir bina, her ekip bir kat. Aynı geceyi hep birlikte, aynı anda çıkarın. ', h('strong', {}, totals(team)))]),
      button(`gbtn ${has ? '' : 'gbtn--primary '}gbtn--big`, has ? BUILDING.list.open : 'Bina aç', () => onTeam(null)),
      enter,
      problem,
    ],
  };
}

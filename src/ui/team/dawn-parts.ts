import { CAT_GAME } from '../../content/cat-game';
import { GUIDE } from '../../content/team-guide';
import { TEAM_TOOLS } from '../../content/team-tools';
import { OFFICE } from '../../settings/office';
import { surprisesOf } from '../../settings';
import { NOBODY } from '../../team/cat';
import type { ServerMessage, Visit } from '../../team/protocol';
import { isLoot, type Loot, type Tool } from '../../team/things';
import { h, setText } from '../dom';
import { formatScore } from '../format';
import { BLUFF_BANNER, conditionIcon } from '../parts';
import { VERDICT } from './dawn-show';
import type { TeamModel } from './model';
import { named as nameWithMark } from './names';

export type Morning = Extract<ServerMessage, { t: 'morning' }>;
type Verdict = Extract<ServerMessage, { t: 'verdict' }>;

/** What every morning tells, in the room and in front of the whole building. */

/** Told here, where there is time to read, and not over the alarms of the night. */
export const bluffs = (): HTMLElement => h('p', { class: 'slip dawn__news' }, h('strong', {}, BLUFF_BANNER.heading), ' ', BLUFF_BANNER.line);

/** The next night, for everybody the same. */
export function nextNight(morning: Morning): HTMLElement {
  const [surprise] = surprisesOf(OFFICE, morning.surprise ? [morning.surprise] : []);
  return h(
    'section',
    { class: surprise ? 'ticket ticket--daily' : 'ticket ticket--team' },
    h('span', { class: 'ticket__stub' }, conditionIcon(OFFICE, surprise?.kind ?? null)),
    h('div', { class: 'ticket__text' }, h('h2', {}, `${morning.night + 1}. gece: ${surprise?.name ?? 'sakin görünüyor'}`), h('p', {}, surprise ? `${surprise.announcement} Bütün binada aynı.` : 'Bütün katlarda aynı gece.')),
  );
}

/** The time burns down like a candle: what is left glows at its end. */
export function createCountdown() {
  const bar = h('div', { class: 'countdown__burn', 'aria-hidden': 'true' }, h('i', { class: 'countdown__left' }), h('i', { class: 'countdown__spark' }));
  const number = h('strong', { class: 'num countdown__number' });
  const what = h('span', { class: 'countdown__what' });
  const el = h('section', { class: 'countdown', role: 'timer' }, number, what, bar);
  return {
    el,
    /** `whole`: how long it has been burning in all. */
    show(left: number, whole: number, text: string, { paused = false, close = false } = {}): void {
      setText(number, String(Math.max(0, Math.ceil(left / 1000))));
      setText(what, text);
      bar.style.setProperty('--left', String(Math.min(1, Math.max(0, left / whole))));
      el.classList.toggle('is-paused', paused);
      el.classList.toggle('is-close', close);
    },
  };
}

export const nameOfThing = (thing: Loot | Tool): string => (isLoot(thing) ? GUIDE.guest.things[thing] : TEAM_TOOLS[thing].name);

/** The guests of the night, for one floor: who came to us, and what ours did elsewhere. Null when nobody went anywhere. */
export function visitLines(visits: readonly Visit[], home: number | null, nameOf: (id: number) => string, homeOf: (id: number) => number | null): readonly { readonly text: string; readonly tone: 'good' | 'bad' | 'calm' }[] {
  const { helped, looted, caught, rude } = GUIDE.guest.morning;
  return visits.filter((v) => home === null || v.to === home || homeOf(v.who) === home).flatMap((v) => {
    const ad = nameOf(v.who);
    if (!ad) return [];
    const lines: { text: string; tone: 'good' | 'bad' | 'calm' }[] = [];
    if (v.helped > 0) lines.push({ text: helped.replace('{ad}', ad).replace('{n}', String(v.helped)), tone: 'good' });
    if (v.out === 'caught') lines.push({ text: caught.replace('{ad}', ad), tone: v.to === home ? 'good' : 'bad' });
    else if (v.out === 'rude') lines.push({ text: rude.replace('{ad}', ad), tone: 'calm' });
    else if (v.loot) lines.push({ text: looted.replace('{ad}', ad).replace('{şey}', nameOfThing(v.loot)), tone: homeOf(v.who) === home ? 'good' : 'bad' });
    return lines;
  });
}

/** More than this nobody reads in a morning. */
const MOST_LINES = 5;
export function guestsOf(model: TeamModel): HTMLElement | null {
  const lines = visitLines(model.visits, model.home, (id) => model.people.get(id)?.name ?? '', (id) => model.people.get(id)?.home ?? null);
  if (lines.length === 0) return null;
  // Trouble first: a list that is cut short should not lose it
  const order = { bad: 0, good: 1, calm: 2 } as const;
  const shown = [...lines].sort((a, b) => order[a.tone] - order[b.tone]).slice(0, MOST_LINES);
  return h('section', { class: 'plate visits' }, h('h2', {}, GUIDE.guest.morning.title), h('ul', {}, ...shown.map(({ text, tone }) => h('li', { 'data-tone': tone }, text))));
}

/** Somebody, or "nobody", has more votes than all the others. */
const isDecided = ({ counts }: Verdict): boolean => {
  const most = Math.max(0, ...counts.map(([, n]) => n));
  return counts.filter(([, n]) => n === most).length === 1;
};
const fill = (text: string, { accused, cat }: Verdict): string => text.replace('{ad}', accused?.name ?? '').replace('{kedi}', cat?.name ?? '');

/** What came of the vote, in words: only once the hood is down. */
export function createVerdict(model: TeamModel) {
  const line = h('h2', { class: 'verdict__line' });
  const undecided = h('p', { class: 'verdict__undecided' }, CAT_GAME.vote.undecided);
  const then = h('p', { class: 'verdict__then' });
  const worth = h('span', { class: 'verdict__worth num' });
  const points = h('span', { class: 'verdict__worth num' });
  const resident = h('p', { class: 'verdict__resident' }, CAT_GAME.resident);
  const tally = h('ul', { class: 'verdict__tally', 'aria-label': 'oylar' });
  const el = h('section', { class: 'plate verdict', role: 'status', hidden: true }, h('div', { class: 'verdict__words' }, undecided, line, then, resident, h('p', { class: 'verdict__gains' }, worth, points), tally));
  let shown: Verdict | null = null;

  function readOut(verdict: Verdict): void {
    const text = CAT_GAME.verdicts[verdict.k];
    el.dataset.tone = verdict.k === 'caught' || verdict.k === 'noCatRight' ? 'good' : verdict.k === 'wrong' ? 'bad' : 'calm';
    setText(line, fill(text.line, verdict));
    setText(then, fill(text.then, verdict));
    // Without a single ballot, as on a floor that was not asked, there was nothing to decide
    undecided.hidden = verdict.counts.length === 0 || isDecided(verdict);
    worth.hidden = verdict.worth === 0;
    setText(worth, `${verdict.worth > 0 ? '+' : '−'}${(Math.abs(verdict.worth) / 1000).toFixed(3)}`);
    points.hidden = verdict.points === 0;
    setText(points, `+${formatScore(verdict.points)} puan`);
    resident.hidden = verdict.resident === null;
    const nameOf = (who: number): readonly (Node | string)[] => {
      const person = [verdict.accused, verdict.cat].find((p) => p?.id === who) ?? model.people.get(who);
      return who === NOBODY ? [CAT_GAME.vote.nobody] : person ? nameWithMark(person) : [];
    };
    tally.replaceChildren(...[...verdict.counts].sort((a, b) => b[1] - a[1]).map(([who, n]) => h('li', {}, ...nameOf(who), ' ', h('b', { class: 'num' }, String(n)))));
  }

  return {
    el,
    /** `age`: seconds since the last ballot. */
    show(age: number, visible: boolean): void {
      const { verdict } = model;
      if (verdict && verdict !== shown) readOut((shown = verdict));
      el.hidden = !verdict || !visible || age < VERDICT.said;
      for (const later of [then, resident]) later.classList.toggle('is-said', age >= VERDICT.then);
    },
  };
}

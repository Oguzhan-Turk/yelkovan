import { ACTIONS, TEAMS, type Team } from '../engine';
import { ACTION_INFO, actionIcon } from './actions';
import { h } from './dom';
import { formatScore } from './format';
import { drawPortrait } from './scene/character';
import { TEAM_INFO } from './teams';

export function portrait(role: Team, className: string, size = 88): HTMLCanvasElement {
  const canvas = h('canvas', { class: className, 'aria-hidden': 'true' });
  drawPortrait(canvas, TEAM_INFO[role].color, size);
  return canvas;
}

/** The three roles as radio cards, each with its own record. */
export function rolePicker(chosen: Team, records: Readonly<Record<Team, number>>, onChange: (role: Team) => void): HTMLElement {
  const anyRecord = TEAMS.some((t) => records[t] > 0);
  const cards = TEAMS.map((team) => {
    const { role, color } = TEAM_INFO[team];
    const input = h('input', { type: 'radio', name: 'role', value: team, class: 'visually-hidden' });
    input.checked = team === chosen;
    input.addEventListener('change', () => onChange(team));
    return h(
      'label',
      { class: 'role', style: `--team: ${color}` },
      input,
      portrait(team, 'role__portrait'),
      h('span', { class: 'role__name' }, role),
      ...(anyRecord ? [h('span', { class: 'role__record num' }, records[team] > 0 ? formatScore(records[team]) : '–')] : []),
    );
  });
  return h(
    'fieldset',
    { class: 'roles' },
    h('legend', {}, 'Hangi ekiptensin?'),
    h('div', { class: 'roles__row' }, ...cards),
    h('p', { class: 'roles__note' }, 'Kendi ekibinin ipuçları bütün gece vurgulu görünür.'),
  );
}

/** The game in one sentence, and what each action is for. */
export function howToPlay(): HTMLElement {
  const guide = h(
    'dl',
    { class: 'guide' },
    ...ACTIONS.map((action, i) =>
      h(
        'div',
        { class: 'guide__row' },
        actionIcon(action),
        h('dt', {}, ACTION_INFO[action].label),
        h('dd', {}, ACTION_INFO[action].hint),
        h('kbd', { class: 'key keys-only', 'aria-hidden': 'true' }, String(i + 1)),
      ),
    ),
  );
  return h('div', {}, h('p', { class: 'how' }, 'Alarm çalan istasyona koş, metni oku, doğru aksiyonu seç:'), guide);
}

/** Two-line button: what it does, and what to know about it. */
export function bigButton(className: string, label: string, note: string): HTMLButtonElement {
  return h(
    'button',
    { type: 'button', class: `btn btn--big ${className}` },
    h('span', { class: 'btn__label' }, label),
    h('span', { class: 'btn__note' }, note),
  );
}

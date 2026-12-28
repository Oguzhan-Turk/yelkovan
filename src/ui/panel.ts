import { STATIONS, type Incident, type World } from '../engine';
import { h, onPress, setText } from './dom';
import { TEAM_INFO } from './teams';

/** Bubbles, timers and chips all turn red below this share of the time. */
const URGENT = 0.35;

/**
 * The alarm panel. Shows the incident in front of the character, or, away from every
 * station, the state of all six stations for triage. Stations keep a fixed place in
 * the list, so nothing moves under a finger.
 */
export function createPanel(world: World, onPickStation: (id: string) => void) {
  const chips = STATIONS.map((station) => {
    const time = h('span', { class: 'chip__time num' });
    const el = h(
      'button',
      { type: 'button', class: 'chip', style: `--team: ${TEAM_INFO[station.team].color}` },
      h('span', { class: 'chip__name' }, station.name),
      time,
    );
    onPress(el, () => onPickStation(station.id));
    return { station, el, time };
  });
  const queue = h('div', { class: 'queue', role: 'group', 'aria-label': 'İstasyonlar' }, ...chips.map((c) => c.el));

  const team = h('span', { class: 'alarm__team' });
  const source = h('span', { class: 'alarm__source' });
  const time = h('span', { class: 'alarm__time num' });
  const bar = h('div', { class: 'alarm__bar', 'aria-hidden': 'true' });
  const text = h('p', { class: 'alarm__text' });
  const detail = h('p', { class: 'alarm__detail' });
  const alarm = h(
    'article',
    { class: 'alarm' },
    bar,
    h('header', { class: 'alarm__head' }, team, source, time),
    // Only the text is announced; the ticking time would drown everything else.
    h('div', { 'aria-live': 'polite' }, text, detail),
  );

  const el = h('section', { class: 'panel', 'aria-label': 'Alarm paneli' }, queue, alarm);
  let shown: Incident | null | undefined;

  function showIncident(incident: Incident): void {
    const { text: line, clue: [from, to] } = incident.alarm;
    const clue = line.slice(from, to);
    alarm.style.setProperty('--team', TEAM_INFO[incident.team].color);
    team.textContent = TEAM_INFO[incident.team].label;
    source.textContent = incident.chain ? `${incident.alarm.source} · zincir` : incident.alarm.source;
    text.replaceChildren(
      line.slice(0, from),
      world.isClueVisible(incident) ? h('mark', {}, clue) : clue,
      line.slice(to),
    );
    detail.textContent = incident.detail ?? '';
  }

  function render(selected: Incident | null): void {
    if (selected !== shown) {
      shown = selected;
      el.classList.toggle('has-alarm', selected !== null);
      if (selected) showIncident(selected);
    }
    if (selected) {
      const left = selected.remaining / selected.duration;
      bar.style.transform = `scaleX(${left})`;
      alarm.classList.toggle('is-urgent', left < URGENT);
      setText(time, selected.remaining.toFixed(1));
    }
    for (const chip of chips) {
      const incident = world.game.incidents.find((i) => i.station === chip.station.id);
      chip.el.classList.toggle('is-active', incident !== undefined);
      chip.el.classList.toggle('is-urgent', incident !== undefined && incident.remaining / incident.duration < URGENT);
      setText(chip.time, incident ? `${Math.ceil(incident.remaining)} sn` : '–');
    }
  }

  return { el, render };
}

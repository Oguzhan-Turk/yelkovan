import { TEAM_BOTS } from '../../content/team-bots';
import { h } from '../dom';
import { icon } from '../icons';

interface Known {
  readonly name: string;
  readonly bot?: true;
}

const GEAR = ['M10.2 2h3.6l.5 2.8 1.6.7 2.4-1.6 2.5 2.5-1.6 2.4.7 1.6 2.8.5v3.6l-2.8.5-.7 1.6 1.6 2.4-2.5 2.5-2.4-1.6-1.6.7-.5 2.8h-3.6l-.5-2.8-1.6-.7-2.4 1.6-2.5-2.5 1.6-2.4-.7-1.6-2.8-.5v-3.6l2.8-.5.7-1.6-1.6-2.4 2.5-2.5 2.4 1.6 1.6-.7zM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z'];

/** The little gear that tells a co-worker from a real person, wherever there are names. */
export const gear = (): HTMLElement => h('span', { class: 'gear', role: 'img', 'aria-label': TEAM_BOTS.mark, title: TEAM_BOTS.mark }, icon(GEAR, 'gear__wheel'));

/** A name with everything that belongs to it. The gear never stands alone on the next line. */
export const named = ({ name, bot }: Known): readonly (Node | string)[] => (bot ? [h('span', { class: 'geared' }, name, gear())] : [name]);

/** Several in a row. */
export const namedList = (people: readonly Known[]): readonly (Node | string)[] =>
  people.flatMap((p, i) => (i === 0 ? named(p) : [', ', ...named(p)]));

/** The same in plain text. */
export const spoken = ({ name, bot }: Known): string => (bot ? `${name}, ${TEAM_BOTS.mark}` : name);

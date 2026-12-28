import type { Team } from '../engine';

interface TeamInfo {
  readonly label: string;
  /** Name of the player role. */
  readonly role: string;
  /** Team colour: station glow, bubbles, hoodie. Kept clear of the amber/red/green status colours. */
  readonly color: string;
}

export const TEAM_INFO: Readonly<Record<Team, TeamInfo>> = {
  backend: { label: 'Backend', role: 'Backendci', color: '#6fb7ff' },
  frontend: { label: 'Frontend', role: 'Frontendci', color: '#b9a2ff' },
  mobile: { label: 'Mobile', role: 'Mobilci', color: '#c3dc6a' },
};

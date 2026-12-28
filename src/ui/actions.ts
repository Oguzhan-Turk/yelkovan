import type { Action } from '../engine';

interface ActionInfo {
  readonly label: string;
  /** A few words shown on the action button when there is room. */
  readonly hint: string;
  /** Start screen explanation. */
  readonly when: string;
  readonly icon: string;
}

export const ACTION_INFO: Readonly<Record<Action, ActionInfo>> = {
  restart: {
    label: 'Restart',
    hint: 'takılan, sızan, dolan',
    when: 'Memory leak, deadlock, takılı process, dolu pool.',
    icon: '<path d="M20 11a8 8 0 1 0-2.3 6.2"/><path d="M20 4v7h-7"/>',
  },
  rollback: {
    label: 'Rollback',
    hint: 'deploy sonrası bozulan',
    when: 'Deploy ya da yeni sürümle başlayan her şey.',
    icon: '<path d="M9 5 4 10l5 5"/><path d="M4 10h10a6 6 0 0 1 0 12h-3" transform="translate(0 -2)"/>',
  },
  scale: {
    label: 'Scale',
    hint: 'trafik, CPU, queue lag',
    when: 'Trafik artışı, doymuş CPU, büyüyen queue.',
    icon: '<path d="M14 4h6v6"/><path d="m20 4-7 7"/><path d="M10 20H4v-6"/><path d="m4 20 7-7"/>',
  },
  ignore: {
    label: 'Ignore',
    hint: 'staging, flaky, eşik altı',
    when: 'Test ve staging, flaky check, eşiğin altında metrik.',
    icon: '<path d="M18 9a6 6 0 0 0-9.5-4.9"/><path d="M6 9c0 6-2 7-2 7h12"/><path d="M10 20a2 2 0 0 0 4 0"/><path d="m3 3 18 18"/>',
  },
};

export function actionIcon(action: Action): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ACTION_INFO[action].icon;
  return svg;
}

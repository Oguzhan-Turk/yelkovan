import { ACTIONS, CONFIG, stationOf, type Action } from '../../engine';
import { OFFICE } from '../../settings/office';
import type { AlarmInfo } from '../../team/protocol';
import type { Supply } from '../../team/things';
import { createDevice, restart, type DeviceOptions } from '../device';
import './bubble.css';
import { h, setText } from '../dom';
import { formatMeter } from '../format';
import { floorColor } from '../team-art';
import type { HousePlan } from '../team-art/house-plan';
import { HOUSE_W, roomRect, rowsOf } from '../team-art/house-plan';
import { SUPPLY_COLOR, drawShape } from '../team-art/things-art';
import { bubbleOf, keysOf, type BubblePlan, type Box } from './bubble-plan';
import type { Learned } from './learned';
import { isClose, type TeamModel } from './model';
import { heldLine } from './task';

/** Longer than it takes to fold away. */
const FOLDS_MS = 170;
/** Nobody has read anything yet: a key that goes down now was meant for something else. */
const READY_MS = 250;
/** After it has closed, a finger on its way to it finds nothing in its place. */
const GUARD_MS = 450;
const SVG = 'http://www.w3.org/2000/svg';

/**
 * What is ringing on this floor. The parts are those of the device of a night alone, in the same order, but nothing
 * holds them together: six lamps at the foot of the building, and, while we stand at a station that rings, what it
 * says outside of the wall on its side, and the four answers under the room, in one place all night
 * (bubble-plan.ts). With nothing to answer there is nothing to see of either.
 */
export function createTeamPanel(options: DeviceOptions & { readonly learned: Learned }) {
  const device = createDevice(OFFICE, options);
  const { learned } = options;
  const { el, screen, keys } = device;
  const lamps = [...el.children].find((c) => c.classList.contains('queue')) as HTMLElement;
  const actions = keys.get('restart')!.parentElement!;
  /** From the words to the station. */
  const line = h('i', { class: 'bubble-line', 'aria-hidden': 'true' });
  /** In the place of the keys while something is missing: nobody can press what cannot be right yet. */
  const part = h('canvas', { class: 'bubble-part', width: '180', height: '150', 'aria-hidden': 'true' });
  /** From the station to its words, and from the words down the wall to the answers. */
  const wires = document.createElementNS(SVG, 'svg');
  wires.setAttribute('class', 'bubble-wires');
  wires.setAttribute('aria-hidden', 'true');
  const wire = (name: string): readonly SVGPathElement[] => ['bubble-wires__edge', 'bubble-wires__core'].map((layer) => {
    const path = document.createElementNS(SVG, 'path') as SVGPathElement;
    path.setAttribute('class', `${layer} ${name}`);
    wires.append(path);
    return path;
  });
  // Without answers to press the second one leads nowhere, and is not there
  const [toStation, toKeys, around] = [wire('is-way'), wire('is-cable'), wire('is-cable is-row')];
  const guard = h('div', { class: 'bubble-guard', hidden: true, 'aria-hidden': 'true' });
  el.append(line, wires, part, guard);
  el.classList.add('afield');

  let shown = 0;
  let shownState = '';
  let looking = false;
  /** The alarm in front of us, since when it has been, and those whose facts we have seen. The room knows nothing of it. */
  let watched = '';
  let since = 0;
  const seen = new Set<string>();
  /** The station the words belong to, also while they are only its last ones. */
  let at = OFFICE.room.stations[0]!.id;
  let drawn: Supply | null = null;

  /** Whether this alarm is on the screen without its fact. */
  const isLooking = (id: number): boolean => id === shown && looking;

  /** As `World.lookProgress`, on the clock of the room. */
  function lookProgress({ stage, here }: TeamModel, now: number, { id, say }: AlarmInfo): number {
    if (say === null) {
      // Whoever comes back from here to an alarm not seen yet looks anew
      watched = '';
      return 1;
    }
    // Every floor counts its alarms from one, every night
    const key = `${stage?.t === 'night' ? stage.starts : 0} ${here.at} ${id}`;
    if (key !== watched || since > now) since = now;
    watched = key;
    const share = (now - since) / 1000 / CONFIG.bluff.lookSeconds;
    if (share >= 1) seen.add(key);
    return seen.has(key) ? 1 : share;
  }

  function show(info: AlarmInfo, linked: boolean, held: boolean, waiting: boolean): void {
    device.show({
      id: info.id,
      station: info.station,
      source: stationOf(OFFICE, info.station).name,
      say: info.say,
      text: info.text,
      looking: waiting,
      clue: info.clue,
      ...(held ? { detail: 'Doğru düğme. Öbür istasyonlar da tutulana kadar yerinde kal.' } : {}),
      chain: linked,
      held,
    });
  }

  function drawPart(needs: Supply | null): void {
    if (needs === drawn) return;
    drawn = needs;
    const ctx = part.getContext('2d');
    if (!needs || !ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, part.width, part.height);
    ctx.scale(11, 11);
    drawShape(ctx, needs, { x: 8.2, y: 11.4 }, 1, SUPPLY_COLOR[needs], 1);
  }

  /** What only the lamps can say from afar: which stations hang together, whose floor this is, and how near ours is to its end. */
  function mark(model: TeamModel): void {
    const { here, home, brief } = model;
    const linked = new Set(model.openChain().map((a) => a.station));
    [...lamps.children].forEach((lamp, i) => {
      const { id } = OFFICE.room.stations[i]!;
      const inChain = linked.size > 0 && model.chainAt.includes(id);
      lamp.classList.toggle('is-linked', inChain);
      lamp.classList.toggle('is-done', inChain && !linked.has(id));
    });
    const guest = model.isGuest;
    const own = home === null ? undefined : brief[home];
    const near = own !== undefined && own.alive && isClose(own.meter);
    lamps.classList.toggle('is-near-the-end', near);
    // A number at the head of the row: the floor we are a guest on, or what is left of ours
    const head = guest ? String(here.at + 1) : near ? formatMeter(own.meter).slice(0, 5) : '';
    if (lamps.dataset.head !== head) lamps.dataset.head = head;
    lamps.style.setProperty('--floor', floorColor(guest ? here.at : (home ?? 0)));
  }

  function render(model: TeamModel, now: number, selected: AlarmInfo | null): void {
    const { here, blackout } = model;
    const linked = selected !== null && model.inChain(selected);
    const held = linked && model.isHolding;
    const looked = selected ? lookProgress(model, now, selected) : 1;
    if (!selected) watched = '';
    looking = looked < 1;
    const needs = selected?.needs ?? null;
    // Before the words are measured: how much room they have depends on it
    el.classList.toggle('is-lacking', needs !== null);
    el.classList.toggle('is-tied', held);
    const state = `${linked} ${held} ${looking}`;
    if ((selected?.id ?? 0) !== shown || state !== shownState) {
      shown = selected?.id ?? 0;
      shownState = state;
      if (selected) {
        at = selected.station;
        show(selected, linked, held, looking);
      } else device.show(null);
    }
    if (looking) device.look(looked);
    if (selected) {
      const left = Math.max(0, selected.ends - now);
      device.burn({ left, lasts: selected.lasts }, (left / 1000).toFixed(1));
    }
    drawPart(needs);
    for (const action of ACTIONS) keys.get(action)!.classList.toggle('is-known', learned.knows(action));
    const fallen = here.at >= 0 && model.brief[here.at]?.alive === false;
    // Where the stations cannot be seen from afar the lamps tell no more than the picture
    const blind = blackout !== null || fallen || here.at < 0;
    device.light((station) => {
      const info = blind ? null : model.alarmAt(station);
      return info && { left: Math.max(0, info.ends - now) / 1000, lasts: info.lasts / 1000 };
    });
    mark(model);
    // For those who do not see our hands
    setText(device.message, heldLine(model) ?? '');
  }

  // --- Where it opens ------------------------------------------------------------------

  /** Kept while it is open: a key does not move from under a finger. */
  let placed = '';
  function place(plan: HousePlan, home: HousePlan, field: { readonly w: number; readonly h: number; readonly column: number; readonly px: number; readonly list: number }): void {
    if (!wasOpen) el.classList.toggle('is-explained', !ACTIONS.every((a) => learned.knows(a)));
    const key = `${at} ${plan.unit.toFixed(2)} ${plan.middle} ${plan.street.toFixed(0)} ${field.w}x${field.h} ${field.list}`;
    if (key === placed) return;
    placed = key;
    const station = stationOf(OFFICE, at);
    const wallsOf = ({ middle, unit }: HousePlan) => ({ left: middle - (HOUSE_W / 2) * unit, right: middle + (HOUSE_W / 2) * unit });
    const room = roomRect(plan);
    const { base } = rowsOf(home);
    const keys = keysOf({ ...field, house: wallsOf(home), base: { y: home.street + base.y * home.unit, h: base.h * home.unit } });
    const { text, row, line: way, cable } = bubbleOf(station, { ...field, house: wallsOf(plan), room, keys });
    const set = (name: string, { x, y, w, h: high }: Box): void => {
      for (const [k, v] of Object.entries({ x, y, w, h: high })) el.style.setProperty(`--${name}-${k}`, `${Math.round(v)}px`);
    };
    set('text', text);
    set('pad', keys);
    const path = (points: BubblePlan['line']): string => points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${Math.round(x)} ${Math.round(y)}`).join('');
    for (const [wires, points] of [[toStation, way], [toKeys, cable]] as const) for (const el of wires) el.setAttribute('d', path(points));
    const bend = 14 * field.px;
    const [left, top, right, foot] = [row.x, row.y, row.x + row.w, row.y + row.h].map(Math.round) as [number, number, number, number];
    const corner = (x: number, y: number): string => `A${bend} ${bend} 0 0 1 ${x} ${y}`;
    const frame = `M${left + bend} ${top}H${right - bend}${corner(right, top + bend)}V${foot - bend}${corner(right - bend, foot)}H${left + bend}${corner(left, foot - bend)}V${top + bend}${corner(left + bend, top)}Z`;
    for (const el of around) el.setAttribute('d', frame);
    el.style.setProperty('--station', station.color);
    // On a phone it comes up from below, and points at the station
    el.style.setProperty('--notch', `${Math.round(Math.min(field.w - 36, Math.max(36, room.left + ((station.box.x + station.box.w / 2) / 100) * room.side)))}px`);
    el.dataset.side = station.box.x < 50 ? 'west' : 'east';
  }

  let folding = 0;
  let guarding = 0;
  let openedAt = -Infinity;
  let wasOpen = false;
  /** True in the moment in which a station opens. */
  function opens(): boolean {
    const open = el.classList.contains('is-showing');
    if (open === wasOpen) return false;
    wasOpen = open;
    clearTimeout(folding);
    el.classList.toggle('is-folding', !open);
    guard.hidden = open;
    clearTimeout(guarding);
    if (open) openedAt = performance.now();
    else {
      folding = window.setTimeout(() => el.classList.remove('is-folding'), FOLDS_MS);
      guarding = window.setTimeout(() => { guard.hidden = true; }, GUARD_MS);
    }
    return open;
  }

  return {
    ...device, actions, screen, render,
    /** It has been open for long enough that a key is meant for it. */
    get isReady(): boolean {
      return wasOpen && performance.now() - openedAt >= READY_MS;
    },
    /** Whatever was pressed in this moment was meant for what is not there any more. */
    get hasJustClosed(): boolean {
      return !guard.hidden;
    },
    isLooking, place, opens,
    /** A station has the last word, at its own place. */
    speak(station: string, line: string): void {
      if (shown === 0) at = station;
      device.speak(station, line);
    },
    right: (action: Action): void => learned.right(action),
    /** A press that nothing comes of: all four shake their heads. */
    refuse(): void {
      for (const key of keys.values()) restart(key, 'is-refused');
      restart(part, 'is-refused');
    },
    /** The last thing in the way of an answer is gone: all four keys light up, once. */
    ready(): void {
      for (const key of keys.values()) restart(key, 'is-ready');
    },
  };
}

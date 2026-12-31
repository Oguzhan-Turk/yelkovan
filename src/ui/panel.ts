import type { World } from '../engine';
import { createDevice, type DeviceOptions } from './device';

/**
 * The watch device of a night alone. Shows the incident in front of the character, and
 * the state of all six stations for triage. In the dark there are no lamps, only a hint.
 */
export function createPanel(world: World, options: DeviceOptions) {
  const { setting, game } = world;
  const { dark } = world.config;
  const device = createDevice(setting, options);
  if (dark) device.cover(setting.words.blind);
  let shown = '';

  function render(): void {
    const { selected } = world;
    const looked = selected ? world.lookProgress(selected) : 1;
    const state = selected ? `${selected.id} ${looked < 1}` : '';
    if (state !== shown) {
      shown = state;
      device.show(selected && {
        id: selected.id,
        station: selected.station,
        source: selected.alarm.source,
        text: selected.alarm.text,
        looking: looked < 1,
        clue: world.isClueVisible(selected) ? selected.alarm.clue : null,
        say: selected.speech?.say ?? null,
        chain: selected.chain,
        call: selected.call !== null,
      });
    }
    if (looked < 1) device.look(looked, world.lookSeconds > world.config.bluff.lookSeconds);
    if (selected) device.burn({ left: selected.remaining, lasts: selected.duration }, selected.remaining.toFixed(1));
    if (dark) return;
    device.light((station) => {
      const incident = game.incidents.find((i) => i.station === station);
      return incident ? { left: incident.remaining, lasts: incident.duration } : null;
    });
  }

  return { ...device, render };
}

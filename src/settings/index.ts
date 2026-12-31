import type { ConditionKind, Setting, Surprise } from '../engine';
import { LIGHTHOUSE } from './lighthouse';
import { OFFICE } from './office';

/** Every place to keep watch in. Adding one means a pack here and a scene in ui/scene. */
export const SETTINGS = { office: OFFICE, lighthouse: LIGHTHOUSE } as const satisfies Readonly<Record<string, Setting>>;

export type SettingId = keyof typeof SETTINGS;
export const SETTING_IDS = Object.keys(SETTINGS) as readonly SettingId[];

export const settingById = (id: SettingId): Setting => SETTINGS[id];

export function toSettingId(value: unknown): SettingId | null {
  return SETTING_IDS.find((id) => id === value) ?? null;
}

/** What a place calls the given conditions; none on an ordinary night. */
export function surprisesOf(setting: Setting, kinds: readonly ConditionKind[]): Surprise[] {
  return setting.surprises.filter((s) => kinds.includes(s.kind));
}

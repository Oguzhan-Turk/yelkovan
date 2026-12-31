import type { SettingId } from '../../settings';
import type { SceneArt } from './art';
import { LIGHTHOUSE_ART } from './lighthouse';
import { OFFICE_ART } from './office';

/** One drawing module per setting. */
export const SCENE_ART: Readonly<Record<SettingId, SceneArt>> = { office: OFFICE_ART, lighthouse: LIGHTHOUSE_ART };

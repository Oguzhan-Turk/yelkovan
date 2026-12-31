import { drawFigure } from '../kit/figure';
import type { CharacterPose } from './character';
import type { Ctx } from './paint';

export function drawKeeper(ctx: Ctx, pose: CharacterPose): void {
  drawFigure(ctx, { ...pose, coat: true, lantern: !pose.working && !(pose.mug && !pose.wear?.hand) });
}

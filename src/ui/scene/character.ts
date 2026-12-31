import { drawFigure } from '../kit/figure';
import type { Point } from '../../engine';
import type { PartOf } from '../../meta/wardrobe';
import type { Ctx } from './paint';
import type { Dress } from './wardrobe';

export interface CharacterPose extends Dress {
  /** Feet position. */
  readonly at: Point;
  /** Unit-ish vector; blended by the caller so turning looks smooth. */
  readonly facing: Point;
  /** Walk cycle angle. */
  readonly stride: number;
  /** 0 standing, 1 walking; blended by the caller. */
  readonly gait: number;
  readonly energy: number;
  /** Seconds, for breathing, blinking and dozing. */
  readonly time: number;
  /** Height off the ground. */
  readonly hop: number;
  /** Holding a fresh coffee, unless something else is always in that hand. */
  readonly mug: boolean;
  /** The hand that holds things: 1 is the right one of the picture. Left out, it is the one in front. */
  readonly holds?: 1 | -1;
  /** Typing at a station. */
  readonly working: boolean;
  /** 1 right after a mistake, fading to 0. */
  readonly dismay: number;
  /** 0..1 through waving something off; 0 is not at all. */
  readonly wave?: number;
  /** Which arm does it: 1 is the right one of the picture. */
  readonly waveArm?: 1 | -1;
  /**
   * An arm that is somewhere else than at the side, drawn in front of the face. `turn` goes from 0,
   * hanging, outwards and up to π; below 0 it goes across the body. `holds` null: empty for now.
   */
  readonly reach?: { readonly side: 1 | -1; readonly turn: number; readonly long: number; readonly holds?: PartOf<'hand'> | null } | null;
  /** 0..1 through a yawn that is as wide as it gets at 1. */
  readonly yawn?: number;
  /** Turns idle motion off. */
  readonly calm: boolean;
}

/** What is in the hand right now. */
export const heldBy = ({ wear, mug }: Pick<CharacterPose, 'wear' | 'mug'>): PartOf<'hand'> | null => wear?.hand ?? (mug ? 'mug' : null);

/** A small sleep-deprived developer, about 17 units tall. */
export const drawCharacter = (ctx: Ctx, pose: CharacterPose): void => drawFigure(ctx, pose);

import type { PersonInfo } from '../../team/protocol';
import { warm } from '../kit/warm';
import { figureOf } from '../team-art';
import { dressOf } from './dress';

/** Frames for which another size has to stay before pictures are made for it. */
const STEADY = 20;

/** Whoever may walk in. */
export type Expected = Pick<PersonInfo, 'id' | 'name' | 'look' | 'wear' | 'bot' | 'watch'>;

/**
 * Has the pictures of people ready before they are drawn for the first time: all of them at once is a jolt. It is always
 * asked for everybody in the building, never for those of one floor: how long it takes would tell who is up there.
 */
export class Foresight {
  private stop = (): void => {};
  private last = '';
  private scale = 0;
  /** The size it has changed to, and for how many frames that has stayed the same. */
  private wanted = 0;
  private changing = 0;

  /** `occasion`: what they are expected for. Another one, somebody new or another size begins it anew. `scale`: pixels of the canvas to a unit, where they will be drawn. */
  expect(occasion: string, people: Iterable<Expected>, me: number, scale: number, calm: boolean): void {
    const all = [...people].filter((p) => !p.watch).sort((a, b) => Number(b.id === me) - Number(a.id === me));
    const key = JSON.stringify([occasion, calm, ...all.map(({ name, look, wear, bot }) => [name, look, wear, bot])]);
    if (key === this.last && scale === this.scale) {
      this.changing = 0;
      return;
    }
    // While a window is being pulled at, every frame has another size, and none of them is worth it
    if (key === this.last && (this.changing = scale === this.wanted ? this.changing + 1 : 1) < STEADY) {
      this.wanted = scale;
      return;
    }
    this.end();
    [this.last, this.scale] = [key, scale];
    this.stop = warm(all.map((p) => ({ figure: figureOf({ id: p.name, name: p.name, ...dressOf(p), at: { x: 0, y: 0 }, own: false }, 0, calm), scale })));
  }

  end(): void {
    this.stop();
    this.last = '';
    this.wanted = this.changing = 0;
  }
}

import { describe, expect, it } from 'vitest';
import type { Ctx } from '../ui/scene/paint';
import { PEN, fit, paper, smooth, type P } from './pen';

/** Always the same trembling. */
function trembling(path: readonly P[], by = 0.9): P[] {
  let seed = 7;
  const next = (): number => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
  const out: P[] = [];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n + next() * by, a[1] + ((b[1] - a[1]) * k) / n + next() * by]);
  }
  out.push(path.at(-1)!);
  return out;
}
const circle = (r: number): P[] => Array.from({ length: 61 }, (_, i) => [50 + Math.cos((i / 60) * Math.PI * 2) * r, 38 + Math.sin((i / 60) * Math.PI * 2) * r]);
const near = (line: readonly P[], p: P): number => Math.min(...line.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
/** How many times the line turns by more than this many degrees from one kept piece to the next. */
function turns(line: readonly P[], degrees: number): number {
  let n = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [a, b, c] = [line[i - 1]!, line[i]!, line[i + 1]!];
    let t = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]));
    if (t > Math.PI) t = Math.PI * 2 - t;
    if ((t * 180) / Math.PI > degrees) n++;
  }
  return n;
}

describe('a trembling line, evened out', () => {
  it('keeps the tips of a zigzag, a star and the ears of a cat', () => {
    const zigzag: P[] = [[10, 50], [24, 24], [38, 50], [52, 24], [66, 50], [80, 24]];
    const star: P[] = [[50, 8], [64, 66], [20, 28], [80, 28], [36, 66], [50, 8]];
    const ears: P[] = [[25, 70], [20, 45], [24, 14], [40, 32], [60, 32], [76, 14], [80, 45], [75, 70]];
    for (const path of [zigzag, star, ears]) {
      const line = fit(trembling(path), 40);
      // The ears meet the head in a turn of less than sixty degrees: round that one may get
      for (const tip of path.filter((_, i) => path !== ears || i === 2 || i === 5)) expect(near(line, tip), `${tip}`).toBeLessThanOrEqual(2.5);
    }
    expect(turns(fit(trembling(zigzag), 40), 60)).toBe(4);
    expect(turns(fit(trembling(star), 40), 60)).toBe(4);
  });
  it('leaves no tremble in a straight line', () => {
    const line = smooth(trembling([[5, 10], [95, 60]], 1.2));
    expect(turns(line, 35)).toBe(0);
    for (const [x, y] of line) expect(Math.abs((y - 10) * 90 - (x - 5) * 50) / Math.hypot(90, 50)).toBeLessThan(1.1);
  });
  it('keeps a circle round, also a small one', () => {
    for (const r of [8, 14, 28]) expect(turns(smooth(trembling(circle(r), 0.7)), 60), `${r}`).toBe(0);
    // An eye: there is no room for it to be smooth, but it does not become a triangle or a square
    expect(turns(smooth(trembling(circle(4.5), 0.4)), 75)).toBe(0);
  });
  it('keeps the corners also where the room takes fewer points', () => {
    const teeth: P[] = Array.from({ length: 11 }, (_, i) => [5 + i * 9, i % 2 ? 10 : 66]);
    const line = fit(trembling(teeth), 40);
    expect(line.length).toBeLessThanOrEqual(40);
    for (const tip of teeth) expect(near(line, tip), `${tip}`).toBeLessThanOrEqual(2.5);
  });
});

describe('the paper', () => {
  /** Where the pen was set down on the sheet. */
  const moves = (fold: boolean): string[] => {
    const seen: string[] = [];
    const none = new Proxy({}, { get: (_, name) => (name === 'createLinearGradient' ? () => ({ addColorStop: () => {} }) : (...args: number[]) => { if (name === 'moveTo') seen.push(args.join()); }), set: () => true });
    paper(none as unknown as Ctx, 0, 0, 1, 0, [], PEN.red, { tape: false, fold });
    return seen;
  };
  it('has its folded corner only when asked for: on the pad it was taken for a button', () => {
    expect(moves(true)).toContain('50,25');
    expect(moves(false)).not.toContain('50,25');
  });
});

export type Call = readonly [name: string, args: readonly unknown[], alpha: number];

/** Test helper: a canvas that remembers what is done to it. */
export function fakeCanvas(calls: Call[]): HTMLCanvasElement {
  const state: Record<string, unknown> = { globalAlpha: 1 };
  const saved: unknown[] = [];
  const ctx: unknown = new Proxy(state, {
    get: (target, name: string) => {
      if (name === 'canvas') return canvas;
      if (name === 'save') return () => saved.push(target.globalAlpha);
      if (name === 'restore') return () => { target.globalAlpha = saved.pop() ?? 1; };
      if (name in target) return target[name];
      if (name === 'measureText') return (text: string) => ({ width: text.length * 2 });
      if (name === 'getTransform') return () => ({ a: 4, b: 0, c: 0, d: 4, e: 0, f: 0 });
      return (...args: unknown[]) => {
        calls.push([name, args, target.globalAlpha as number]);
        return { addColorStop: () => {} };
      };
    },
  });
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  return canvas as unknown as HTMLCanvasElement;
}

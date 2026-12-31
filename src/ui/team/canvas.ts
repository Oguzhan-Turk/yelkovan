/** Keeps a canvas as large as the box around it, in device pixels, and hands it out scaled to CSS pixels. */
export function fitCanvas(box: HTMLElement, canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  let [width, height, density, frameId] = [0, 0, 1, 0];
  function fit(): void {
    width = box.clientWidth;
    height = box.clientHeight;
    density = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * density));
    canvas.height = Math.max(1, Math.round(height * density));
  }
  const sizes = new ResizeObserver(() => {
    cancelAnimationFrame(frameId);
    frameId = requestAnimationFrame(fit);
  });
  sizes.observe(box);
  return {
    current() {
      if (ctx) ctx.setTransform(density, 0, 0, density, 0, 0);
      return { ctx: width > 0 && height > 0 ? ctx : null, width, height };
    },
    stop(): void {
      sizes.disconnect();
      cancelAnimationFrame(frameId);
    },
  };
}

/** As many pixels as one picture may take: that many are some 60 MB. A larger one is drawn a little coarser. */
const MOST_PIXELS = 16_000_000;

/** How many dots a picture needs that is shown `width` by `height` pixels large, to be as sharp as the screen. */
export function dotsFor(width: number, height: number, density = window.devicePixelRatio || 1): { readonly w: number; readonly h: number } {
  const scale = Math.min(density, Math.sqrt(MOST_PIXELS / Math.max(1, width * height)));
  return { w: Math.max(1, Math.round(width * scale)), h: Math.max(1, Math.round(height * scale)) };
}

/**
 * For a picture that does not move, in a box that the stylesheet makes: draws it with as many dots
 * as the screen has there, and again when the box has another size. `draw` gets the size in CSS
 * pixels, and a context that is scaled to them. Gives a way to draw it again at once.
 */
export function keepSharp(canvas: HTMLCanvasElement, draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void): () => void {
  let drawn = '';
  function paint(): void {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (width === 0 || height === 0) return;
    const { w, h } = dotsFor(width, height);
    drawn = `${w} ${h}`;
    // Sizing it empties it
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(w / width, h / height);
    draw(ctx, width, height);
  }
  if (typeof ResizeObserver === 'undefined') return paint;
  // Tells the first size before anything is painted
  const watch = new ResizeObserver(() => {
    // Taken off the page it has no size any more, and that is told as well
    if (!canvas.isConnected) return watch.disconnect();
    const { w, h } = dotsFor(canvas.clientWidth, canvas.clientHeight);
    if (drawn !== `${w} ${h}`) paint();
  });
  watch.observe(canvas);
  return paint;
}

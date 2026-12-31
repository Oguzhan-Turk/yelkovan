/** Node has no Path2D: one that takes everything. */
class NoPath { constructor(_?: unknown) {} }
for (const name of ['moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'closePath', 'addPath']) (NoPath.prototype as unknown as Record<string, unknown>)[name] = () => {};
globalThis.Path2D ??= NoPath as unknown as typeof Path2D;

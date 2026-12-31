/**
 * On a large window the whole game is larger, not only its picture. So every length in the
 * stylesheets is a number of `--px`, which is one pixel up to a window of 1280 by 800 and grows
 * with the window from there on (src/ui/styles.css). The stylesheets are written in plain px and
 * rem; this turns them into that while they are being bundled.
 *
 * It is a part of the layout and not a picture that is blown up: text is set in the size it is
 * seen in, and a click lands where it is seen, in every browser.
 */

/** Everything a length may not be looked for in, that of `--px` itself included, and then the lengths. */
const LENGTHS = /\/\*[\s\S]*?\*\/|url\(\s*"[^"]*"\s*\)|url\([^)]*\)|"[^"]*"|'[^']*'|--px:[^;]*|@(?:media|supports)[^{;]*|(@container[^{;]*)|(?<![\w.#-])(-?(?:\d+\.?\d*|\.\d+))(px|rem)\b/g;

export function growing(css: string): string {
  return css.replace(LENGTHS, (all: string, container?: string, number?: string, unit?: string) => {
    // No variables in there; but an em of a box is as much larger as the box is (16 of them, where nothing else is said)
    if (container !== undefined) return container.replace(/([\d.]+)px/g, (_, n: string) => `${Number(n) / 16}em`);
    if (number === undefined || Number(number) === 0) return all;
    if (unit === 'px') return `calc(${number} * var(--px, 1px))`;
    // Somebody may have asked the browser for larger letters: these come first, and the rest on top
    return `calc(${all} + ${Number((Number(number) * 16).toFixed(4))} * (var(--px, 1px) - 1px))`;
  });
}

/** Not for whoever asks for the text of a stylesheet, as the tests do. */
export const growingStylesheets = {
  name: 'growing-stylesheets',
  enforce: 'pre' as const,
  transform: (code: string, id: string): { code: string; map: null } | null => (/\.css$/.test(id) ? { code: growing(code), map: null } : null),
};

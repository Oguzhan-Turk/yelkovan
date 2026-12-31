import { h } from './dom';

let locked = false;

/**
 * Asks browser extensions that darken pages to leave this one alone. They repaint the text
 * and the wood of the lighthouse but not its paper, and pale words on cream cannot be read.
 */
function keepOwnColours(): void {
  if (locked) return;
  locked = true;
  document.head.append(h('meta', { name: 'darkreader-lock' }));
}

/** Background light: 0 is midnight, 1 is the sunrise. Every screen begins with it. */
export function setDawn(progress: number): void {
  keepOwnColours();
  // Stay dark for the first half of the night, then brighten.
  const dawn = Math.max(0, progress * 2 - 1);
  document.documentElement.style.setProperty('--dawn', dawn.toFixed(3));
}

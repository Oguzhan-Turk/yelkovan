/** Background light: 0 is midnight, 1 is the 08:00 sunrise. */
export function setDawn(progress: number): void {
  // Stay dark for the first half of the shift, then brighten.
  const dawn = Math.max(0, progress * 2 - 1);
  document.documentElement.style.setProperty('--dawn', dawn.toFixed(3));
}

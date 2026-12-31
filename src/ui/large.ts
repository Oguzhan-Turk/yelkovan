/**
 * Windows up to this size show the game as it is drawn; larger ones all of it larger, up to `most` times.
 * With a team the picture shows more of the world instead, and only what is read and pressed grows a little.
 */
export const LARGE = { width: 1280, height: 800, most: 1.5, team: 1.25 } as const;
/** What the page says of itself while the team mode is open: the stylesheets go by it as well. */
export const TEAM_PAGE = 'team';
const most = (): number => (typeof document !== 'undefined' && document.documentElement?.dataset?.mode === TEAM_PAGE ? LARGE.team : LARGE.most);

/** How many pixels a length of one is, the `--px` of styles.css: for pictures that are drawn in a size of their own. */
export const largeness = (): number => Math.min(most(), Math.max(1, Math.min(window.innerWidth / LARGE.width, window.innerHeight / LARGE.height)));

/** Pixels of the screen for each pixel of a picture that the stylesheets show in a size of its own, so that it stays sharp. */
export const sharpness = (): number => largeness() * (window.devicePixelRatio || 1);

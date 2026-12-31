import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { growingStylesheets } from './scripts/grow-css.ts';

/** Where `npm run dev` in server/ answers. */
const LOCAL_ROOMS = 'http://localhost:8788';

/**
 * Whole series and evenings played by bots: half of the suite's time in a few files. `npm test`
 * leaves them out so that it stays quick; `npm run test:sim` runs only them, `npm run test:all`
 * everything. Both must be green before anything is merged, and the deploy runs everything.
 */
const SIMULATIONS = ['src/team/difficulty.test.ts', 'src/team/colleague.test.ts', 'src/meta/story.test.ts', 'src/engine/series.test.ts', 'src/proto/bot.test.ts', 'src/word-game/timed-games.test.ts'];
// Node's own types are not installed; this file runs in Node and needs just this much of them
declare const process: { readonly env: Readonly<Record<string, string | undefined>> };
const WHICH = process.env.TESTS ?? 'quick';

export default defineConfig(({ command, mode }) => {
  // Address of the room server for the team mode, e.g. https://rooms.example.dev. A build
  // without one has no team mode at all: not a button, and none of its code.
  const { VITE_TEAM_SERVER = command === 'serve' ? LOCAL_ROOMS : '' } = loadEnv(mode, '.', 'VITE_');
  return {
    // Relative asset URLs: GitHub Pages serves the site from a sub-path.
    base: './',
    plugins: [growingStylesheets],
    // The word game is a page of its own, and like the team mode it is nowhere without a server
    build: { rollupOptions: { input: ['index.html', ...(VITE_TEAM_SERVER ? ['kelime-salonu.html'] : [])] } },
    define: { __TEAM_SERVER__: JSON.stringify(VITE_TEAM_SERVER) },
    test: {
      setupFiles: ['src/path2d.setup.ts'],
      environment: 'node',
      include: WHICH === 'sim' ? SIMULATIONS : ['src/**/*.test.ts'],
      exclude: ['**/node_modules/**', '**/dist/**', ...(WHICH === 'quick' ? SIMULATIONS : [])],
      // Whole evenings are simulated; several of them take seconds alone and far longer while
      // browsers run on the same machine. A real hang still fails, only later.
      testTimeout: WHICH === 'quick' ? 30_000 : 180_000,
      // Stylesheets are empty to a test, unless it asks for their text
      css: { include: /\.css\?raw$/ },
    },
  };
});

import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset URLs: GitHub Pages serves the site from a sub-path.
  base: './',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});

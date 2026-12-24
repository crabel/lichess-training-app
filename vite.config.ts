import { defineConfig } from 'vitest/config';

// Relative Pfade: läuft unter https://<name>.github.io/<repo>/ ohne Anpassung.
export default defineConfig({
  base: './',
  test: { include: ['src/**/*.test.ts'] },
});

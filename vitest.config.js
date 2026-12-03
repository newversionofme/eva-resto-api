import { defineConfig } from 'vitest/config';
import path from 'node:path';

/**
 * Test memakai database terpisah (DATABASE_URL_TEST) yang dimigrasikan
 * otomatis lewat tests/setup/global-setup.js. Dijalankan berurutan dalam satu
 * fork karena semua suite berbagi database yang sama.
 */
export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    include: ['tests/**/*.test.js'],
    testTimeout: 20000,
    hookTimeout: 60000,
    pool: 'forks',
    poolOptions: {
      forks: { singleFork: true },
    },
    globalSetup: [path.resolve('tests/setup/global-setup.js')],
  },
});

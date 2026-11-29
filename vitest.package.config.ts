import { defineConfig } from 'vitest/config';

// Checks of what would be published. Run after `npm run build`.
export default defineConfig({
  test: {
    include: ['test/package/**/*.test.ts'],
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});

import { defineConfig } from 'vitest/config';

// Checks of what would be published. Run after `npm run build`.
export default defineConfig({
  test: {
    include: ['test/package/**/*.test.ts'],
    testTimeout: 180_000,
    hookTimeout: 180_000,
    // In GitHub Actions, list every test with its result in the log (the default reporter there shows one line per file).
    ...(process.env.GITHUB_ACTIONS === 'true' ? { reporters: ['verbose', 'github-actions'] } : {}),
  },
});

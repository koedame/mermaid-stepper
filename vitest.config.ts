import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/node/**/*.test.ts'],
    // In GitHub Actions, list every test with its result in the log (the default reporter there shows one line per file).
    ...(process.env.GITHUB_ACTIONS === 'true' ? { reporters: ['verbose', 'github-actions'] } : {}),
  },
});

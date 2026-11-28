import { defineConfig } from '@playwright/test';
import type { SiteOptions } from './test/e2e/support/fixtures';

/** Each supported Mermaid series is tested at its lowest supported version and its latest. */
export const MERMAID_VERSIONS = ['mermaid-11-min', 'mermaid-11', 'mermaid-12-min', 'mermaid-12'] as const;

export default defineConfig<SiteOptions>({
  testDir: 'test/e2e',
  globalSetup: './test/e2e/support/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 4 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  use: {
    browserName: 'chromium',
    viewport: { width: 1200, height: 900 },
    trace: 'retain-on-failure',
  },
  projects: [
    ...MERMAID_VERSIONS.map((mermaid) => ({
      name: mermaid,
      testIgnore: /once\//,
      use: { mermaid },
    })),
    // Tests that compare versions or do not depend on one run once.
    { name: 'once', testMatch: /once\/.*\.spec\.ts/, use: { mermaid: 'mermaid-12' } },
  ],
});

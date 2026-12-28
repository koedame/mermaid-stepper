import { defineConfig } from '@playwright/test';
import type { SiteOptions } from './test/e2e/support/fixtures';

/**
 * Each supported Mermaid series is tested at its lowest supported version and its latest. The
 * README's "Tested with" line and the package's dev dependencies are checked against this list.
 */
export const MERMAID_VERSIONS = ['mermaid-11-min', 'mermaid-11', 'mermaid-12-min', 'mermaid-12'] as const;

/** Browsers other than Chromium run the tests tagged `@engines`, against the latest Mermaid 12. */
export const OTHER_ENGINES = ['firefox', 'webkit'] as const;

/** The tag of the tests that also run in Firefox and WebKit. */
export const ENGINES_TAG = '@engines';

/**
 * A Mermaid project has many tests, and a job runs them in about the time the tests take on four
 * workers, so CI splits it in this many jobs, each running its part (`--shard`).
 */
export const MERMAID_SHARDS = 2;

// CI makes one job per project (per part, for a project with `shards`); the `browser` metadata says
// which browser that job installs.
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
      testIgnore: /(once|mermaid-13)\//,
      metadata: { browser: 'chromium', shards: MERMAID_SHARDS },
      use: { mermaid },
    })),
    { name: 'mermaid-13', testMatch: /(mermaid-13\/.*|no-script-injection|no-network)\.spec\.ts/, metadata: { browser: 'chromium' }, use: { mermaid: 'mermaid-13' } },
    // Tests that compare versions or do not depend on one run once.
    { name: 'once', testMatch: /once\/.*\.spec\.ts/, metadata: { browser: 'chromium' }, use: { mermaid: 'mermaid-12' } },
    ...OTHER_ENGINES.map((browserName) => ({
      name: browserName,
      testIgnore: /mermaid-13\//,
      grep: new RegExp(ENGINES_TAG),
      metadata: { browser: browserName },
      use: { mermaid: 'mermaid-12', browserName },
    })),
  ],
});

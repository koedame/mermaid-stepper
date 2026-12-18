import { describe, expect, test } from 'vitest';
import { browserJobs } from '../../scripts/browser-jobs.mjs';

describe('the jobs of the browser tests', () => {
  test('when a project does not say it is split, it is one job with no part of the tests named', () => {
    expect(browserJobs([{ name: 'once', metadata: { browser: 'chromium' } }])).toEqual([
      { name: 'once', browser: 'chromium', shard: '', label: 'once', id: 'once' },
    ]);
  });

  test('when a project says it is split in 2, it is two jobs, each with its own part of the tests, label and id', () => {
    const jobs = browserJobs([{ name: 'mermaid-12', metadata: { browser: 'chromium', shards: 2 } }]);
    expect(jobs.map((j) => j.shard)).toEqual(['1/2', '2/2']);
    expect(jobs.map((j) => j.label)).toEqual(['mermaid-12, part 1 of 2', 'mermaid-12, part 2 of 2']);
    expect(jobs.map((j) => j.id)).toEqual(['mermaid-12-part-1-of-2', 'mermaid-12-part-2-of-2']);
    expect(jobs.every((j) => j.name === 'mermaid-12' && j.browser === 'chromium')).toBe(true);
  });

  test('when projects are split and not split together, the order of the config is kept', () => {
    const jobs = browserJobs([
      { name: 'a', metadata: { browser: 'chromium', shards: 2 } },
      { name: 'b', metadata: { browser: 'firefox' } },
    ]);
    expect(jobs.map((j) => j.id)).toEqual(['a-part-1-of-2', 'a-part-2-of-2', 'b']);
  });

  test('when the ids are used as file names and cache keys, they have no slash', () => {
    const jobs = browserJobs([{ name: 'mermaid-12', metadata: { browser: 'chromium', shards: 3 } }]);
    expect(jobs.every((j) => !j.id.includes('/'))).toBe(true);
  });
});

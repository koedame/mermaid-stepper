import { describe, expect, test } from 'vitest';
import { judge } from '../../scripts/audit.mjs';

const ACCEPTED = [{ id: 'GHSA-aaaa-bbbb-cccc', package: 'katex', versions: ['0.16.47'], reason: 'test reason' }];

/** An `npm audit --json` report with one advisory in katex, installed at the given paths. */
function report(nodes: string[]) {
  return {
    auditReportVersion: 2,
    vulnerabilities: {
      katex: {
        name: 'katex',
        severity: 'moderate',
        nodes,
        via: [{ source: 1, name: 'katex', title: 'A problem', url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc', severity: 'moderate' }],
      },
      mermaid: { name: 'mermaid', severity: 'moderate', nodes: ['node_modules/mermaid'], via: ['katex'] },
    },
    metadata: { vulnerabilities: { moderate: 2 } },
  };
}

const versions: Record<string, string> = { 'node_modules/katex': '0.16.47', 'node_modules/x/node_modules/katex': '0.17.0' };
const versionsOf = (path: string) => versions[path] ?? 'unknown';

describe('the dependency audit', () => {
  test('when every finding is an accepted advisory at an accepted version, the audit passes', () => {
    expect(judge(report(['node_modules/katex']), versionsOf, ACCEPTED).failed).toBe(false);
  });

  test('when an accepted advisory is found at a version that is not accepted, the audit fails and names that version', () => {
    const r = judge(report(['node_modules/katex', 'node_modules/x/node_modules/katex']), versionsOf, ACCEPTED);
    expect(r.failed).toBe(true);
    expect(r.lines.find((l) => l.startsWith('NOT ACCEPTED'))).toMatch(/katex 0\.17\.0:/);
  });

  test('when npm audit reports an error instead of the dependencies (no registry), the audit fails', () => {
    expect(judge({ error: { code: 'ENOTFOUND', summary: 'request failed' } }, versionsOf, ACCEPTED).failed).toBe(true);
  });

  test('when the report has no list of vulnerabilities or no metadata, the audit fails', () => {
    expect(judge({}, versionsOf, ACCEPTED).failed).toBe(true);
    expect(judge({ vulnerabilities: {} }, versionsOf, ACCEPTED).failed).toBe(true);
    expect(judge(null, versionsOf, ACCEPTED).failed).toBe(true);
  });

  test('when nothing is found, the audit passes and says which accepted entries can be removed', () => {
    const r = judge({ vulnerabilities: {}, metadata: {} }, versionsOf, ACCEPTED);
    expect(r.failed).toBe(false);
    expect(r.lines).toContain('no longer reported, remove it from the list: GHSA-aaaa-bbbb-cccc in katex');
  });
});

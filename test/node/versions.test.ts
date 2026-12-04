import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { MERMAID_VERSIONS } from '../../playwright.config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { peerDependencies: { mermaid: string }; devDependencies: Record<string, string> };
const readme = readFileSync(path.join(ROOT, 'README.md'), 'utf8');

/** The Mermaid version a dev dependency alias such as `mermaid-12-min` installs. */
const versionOf = (alias: string) => /^npm:mermaid@(\d+\.\d+\.\d+)$/.exec(pkg.devDependencies[alias] ?? '')?.[1];

describe('the versions the README names', () => {
  test('when the README is read, the peer dependency it names is the one in package.json', () => {
    expect(readme).toContain(`the peer dependency is \`${pkg.peerDependencies.mermaid}\``);
  });

  test('when the README is read, "Tested with" lists the Mermaid versions the browser tests run, in their order', () => {
    const tested = /Tested with ([\d., and]+):/.exec(readme)?.[1]?.split(/, | and /);
    expect(tested).toEqual(MERMAID_VERSIONS.map(versionOf));
  });

  test('when the lowest tested version of each series is read, it is the lowest version the peer dependency allows', () => {
    const lowest = pkg.peerDependencies.mermaid.split(' || ').map((r) => r.replace(/^\^/, ''));
    expect(MERMAID_VERSIONS.filter((v) => v.endsWith('-min')).map(versionOf)).toEqual(lowest);
  });

  test('when the newest tested version of each series is read, it is inside the range the peer dependency allows for that series', () => {
    const above = (v: number[], base: number[]) => { for (const [i, n] of base.entries()) if (v[i]! !== n) return v[i]! > n; return true; };
    const parse = (v: string) => v.split('.').map(Number);
    // A caret range of a version from 1.0 on is that version up to, not including, the next major.
    const allows = (range: string, version: string) => {
      const base = parse(range.replace(/^\^/, ''));
      const v = parse(version);
      return v[0] === base[0] && above(v, base);
    };
    const ranges = pkg.peerDependencies.mermaid.split(' || ');
    const newest = MERMAID_VERSIONS.filter((v) => !v.endsWith('-min')).map((v) => versionOf(v)!);
    expect(newest.length).toBe(ranges.length);
    for (const [i, version] of newest.entries()) expect(allows(ranges[i]!, version), `${version} in ${ranges[i]}`).toBe(true);
    // The rule above is the rule of a caret range: a version of another series, or below the lowest, is outside.
    expect(allows('^11.16.1', '12.4.0')).toBe(false);
    expect(allows('^11.16.1', '11.16.0')).toBe(false);
    expect(allows('^12.2.0', '12.4.0')).toBe(true);
  });
});

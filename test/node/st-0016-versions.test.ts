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

describe('ST-0016: the versions the README names', () => {
  test('ST-0016: when the README is read, the peer dependency it names is the one in package.json', () => {
    expect(readme).toContain(`the peer dependency is \`${pkg.peerDependencies.mermaid}\``);
  });

  test('ST-0016: when the README is read, "Tested with" lists the Mermaid versions the browser tests run, in their order', () => {
    const tested = /Tested with ([\d., and]+):/.exec(readme)?.[1]?.split(/, | and /);
    expect(tested).toEqual(MERMAID_VERSIONS.map(versionOf));
  });

  test('ST-0016: when the lowest tested version of each series is read, it is the lowest version the peer dependency allows', () => {
    const lowest = pkg.peerDependencies.mermaid.split(' || ').map((r) => r.replace(/^\^/, ''));
    expect(MERMAID_VERSIONS.filter((v) => v.endsWith('-min')).map(versionOf)).toEqual(lowest);
  });
});

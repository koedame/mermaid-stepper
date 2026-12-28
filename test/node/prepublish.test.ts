import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../scripts/prepublish.mjs', import.meta.url));
const DATED = '# Changelog\n\n## 1.1.0 (2026-01-02)\n\n- A change.\n';
const UNRELEASED = '# Changelog\n\n## Unreleased\n\n- A later change.\n\n## 1.1.0 (2026-01-02)\n\n- A change.\n';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'prepublish-'));
  mkdirSync(path.join(dir, 'scripts'));
  copyFileSync(SCRIPT, path.join(dir, 'scripts/prepublish.mjs'));
  // Stands in for npm: says which check was started, and fails it, so no check after the first one runs.
  writeFileSync(path.join(dir, 'npm.cjs'), "console.log('started: ' + process.argv.slice(2).join(' ')); process.exit(1);\n");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/**
 * Runs the checks before publishing in a package with these release notes, as the npm command given runs them
 * (without one, as `node scripts/prepublish.mjs` does in the release workflow).
 */
function prepublish(changelog: string, npmCommand?: string) {
  writeFileSync(path.join(dir, 'CHANGELOG.md'), changelog);
  const r = spawnSync(process.execPath, [path.join(dir, 'scripts/prepublish.mjs')], {
    encoding: 'utf8',
    env: { ...process.env, npm_command: npmCommand, npm_execpath: path.join(dir, 'npm.cjs') },
  });
  return { code: r.status, out: r.stdout + r.stderr };
}

describe('the checks before publishing', () => {
  for (const command of ['publish', 'stage']) {
    test(`when the release notes have an Unreleased section, npm ${command} stops before any check and says to date it`, () => {
      const { code, out } = prepublish(UNRELEASED, command);
      expect(code).not.toBe(0);
      expect(out).toContain('CHANGELOG.md has an Unreleased section');
      expect(out).not.toContain('started:');
    });

    test(`when every section of the release notes is dated, npm ${command} goes on to the checks`, () => {
      const { out } = prepublish(DATED, command);
      expect(out).toContain('started: run audit');
      expect(out).not.toContain('Unreleased section');
    });
  }

  test('when the release notes have an Unreleased section, running the script with node and no npm command stops before any check', () => {
    const { code, out } = prepublish(UNRELEASED);
    expect(code).not.toBe(0);
    expect(out).toContain('CHANGELOG.md has an Unreleased section');
    expect(out).not.toContain('started:');
  });

  for (const command of ['run', 'run-script']) {
    test(`when the release notes have an Unreleased section but nothing is being published (as in CI, where npm_command is ${command}), the checks run`, () => {
      const { out } = prepublish(UNRELEASED, command);
      expect(out).toContain('started: run audit');
      expect(out).not.toContain('Unreleased section');
    });
  }
});

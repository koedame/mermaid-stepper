import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

const workflow = readFileSync(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8');
/** The shell script of a step of the workflow, as the workflow runs it. */
const stepScript = (name: string) => (workflow.split(`- name: ${name}\n        run: |\n`)[1] ?? '').split(/^ {6}[-#] /m)[0]?.replace(/^ {10}/gm, '') ?? '';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'built-'));
  mkdirSync(path.join(dir, 'checkout'));
  write('checkout/package.json', 'source\n');
  write('runner/dist/mermaid-stepper.min.js', 'built\n');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function write(file: string, text: string) {
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  writeFileSync(path.join(dir, file), text);
}

function run(name: string) {
  const r = spawnSync('bash', ['-e', '-c', stepScript(name)], {
    cwd: path.join(dir, 'checkout'),
    encoding: 'utf8',
    env: { ...process.env, RUNNER_TEMP: path.join(dir, 'runner'), GITHUB_WORKSPACE: path.join(dir, 'checkout') },
  });
  return r.status;
}

const take = () => run('Put the built files into the checkout');
const compare = () => run('The script file has the integrity in the release notes');

const inCheckout = () => (readdirSync(path.join(dir, 'checkout'), { recursive: true }) as string[]).sort();

// The runner that stages is Linux; the step uses its shell and tools.
describe.skipIf(process.platform !== 'linux')('the files the staging job takes from the first job', () => {
  test('when the build holds script and type files, also in folders, they are put into dist/', () => {
    write('runner/dist/parts/index.d.ts', 'types\n');
    expect(take()).toBe(0);
    expect(inCheckout()).toEqual(['dist', 'dist/mermaid-stepper.min.js', 'dist/parts', 'dist/parts/index.d.ts', 'package.json']);
  });

  test('when the artifact also holds a package.json, an .npmrc, a binding.gyp or a link, none of them is taken', () => {
    write('runner/dist/package.json', 'changed\n');
    write('runner/dist/.npmrc', 'https-proxy=http://example.invalid\n');
    write('runner/dist/binding.gyp', '{}\n');
    symlinkSync('/etc/hostname', path.join(dir, 'runner/dist/link.js'));
    expect(take()).toBe(0);
    expect(inCheckout()).toEqual(['dist', 'dist/mermaid-stepper.min.js', 'package.json']);
    expect(readFileSync(path.join(dir, 'checkout/package.json'), 'utf8')).toBe('source\n');
  });

  test('when the artifact has no script file of the library, the step fails', () => {
    rmSync(path.join(dir, 'runner/dist/mermaid-stepper.min.js'));
    expect(take()).not.toBe(0);
  });
});

describe.skipIf(process.platform !== 'linux')('the integrity of the script file in the staging job', () => {
  const integrity = `sha384-${createHash('sha384').update('built\n').digest('base64')}`;
  const notes = (current: string, earlier: string) => `# Changelog\n\n## 1.2.3 (2026-01-02)\n\n\`${current}\`\n\n## 1.2.2 (2026-01-01)\n\n\`${earlier}\`\n`;

  beforeEach(() => {
    write('checkout/package.json', '{ "version": "1.2.3" }\n');
    write('checkout/dist/mermaid-stepper.min.js', 'built\n');
  });

  test('when the built script file has the integrity the release notes give for this version, it passes', () => {
    write('checkout/CHANGELOG.md', notes(integrity, 'sha384-earlier'));
    expect(compare()).toBe(0);
  });

  test('when only the section of an earlier version has the integrity of the built file, it fails', () => {
    write('checkout/CHANGELOG.md', notes('sha384-another', integrity));
    expect(compare()).not.toBe(0);
  });
});

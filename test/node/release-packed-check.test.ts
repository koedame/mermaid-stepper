import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

const workflow = readFileSync(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8');
const NAME = 'The packed file holds only the source of this version and its build';
/** The shell script of the step that compares the packed file with the source, as the workflow runs it. */
const script = (workflow.split(`- name: ${NAME}\n        run: |\n`)[1] ?? '').split(/^ {6}- /m)[0]?.replace(/^ {10}/gm, '') ?? '';

const SOURCE = { 'package.json': '{ "name": "mermaid-stepper", "version": "1.2.3" }\n', 'README.md': 'Read me.\n' };

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'packed-'));
  for (const [file, text] of Object.entries(SOURCE)) write(`source/${file}`, text);
  for (const [file, text] of Object.entries(SOURCE)) write(`tar/package/${file}`, text);
  write('tar/package/dist/index.js', 'export {};\n');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function write(file: string, text: string) {
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  writeFileSync(path.join(dir, file), text);
}

/** Packs what is in tar/ and runs the step on it, from a checkout that holds the source. */
function check(entries: string[] = ['package']) {
  mkdirSync(path.join(dir, 'runner/packed'), { recursive: true });
  execFileSync('tar', ['-czf', path.join(dir, 'runner/packed/mermaid-stepper-1.2.3.tgz'), '-C', path.join(dir, 'tar'), ...entries]);
  cpSync(path.join(dir, 'source'), path.join(dir, 'checkout'), { recursive: true });
  const r = spawnSync('bash', ['-e', '-c', script], {
    cwd: path.join(dir, 'checkout'),
    encoding: 'utf8',
    env: { ...process.env, RUNNER_TEMP: path.join(dir, 'runner'), GITHUB_ENV: path.join(dir, 'env') },
  });
  return { code: r.status, out: r.stdout + r.stderr };
}

// The runner that stages is Linux; the step uses its shell and tools.
describe.skipIf(process.platform !== 'linux')('the check of the packed file before it is staged', () => {
  test('when the packed file holds the source files and a build in dist/, it passes', () => {
    expect(script).toContain('tar -tzf');
    expect(check().code).toBe(0);
  });

  test('when package.json in the packed file has an install script the source does not have, it fails', () => {
    write('tar/package/package.json', '{ "name": "mermaid-stepper", "version": "1.2.3", "scripts": { "postinstall": "x" } }\n');
    const { code, out } = check();
    expect(code).not.toBe(0);
    expect(out).toContain('not the file of the source: ./package.json');
  });

  test('when the packed file holds a file outside dist/ that the source does not have, it fails', () => {
    write('tar/package/binding.gyp', '{}\n');
    expect(check().code).not.toBe(0);
  });

  test('when the packed file holds a second top folder, it fails', () => {
    write('tar/other/package.json', '{}\n');
    const { code, out } = check(['package', 'other']);
    expect(code).not.toBe(0);
    expect(out).toContain('entries outside package/');
  });

  test('when the packed file holds the same entry twice, it fails', () => {
    const { code, out } = check(['package', 'package/README.md']);
    expect(code).not.toBe(0);
    expect(out).toContain('entries twice');
  });

  test('when the packed file holds a link, it fails', () => {
    symlinkSync('/etc/hostname', path.join(dir, 'tar/package/dist/link.js'));
    const { code, out } = check();
    expect(code).not.toBe(0);
    expect(out).toContain('not plain files');
  });
});

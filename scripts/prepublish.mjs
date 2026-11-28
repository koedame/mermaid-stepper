// Runs before `npm publish` (as `prepublishOnly`), and in CI: builds dist/ from nothing, then runs
// every check of what would be published. Any failure stops the publish.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const inActions = process.env.GITHUB_ACTIONS === 'true';

/** The checks, in order. The package checks include that CHANGELOG.md gives the SHA-384 of the built script file. */
const STEPS = [
  ['Build from nothing', () => {
    rmSync(`${root}dist`, { recursive: true, force: true });
    execFileSync(process.execPath, [`${root}scripts/build.mjs`], { cwd: root, stdio: 'inherit' });
  }],
  ['Lint', () => execFileSync(npm, ['run', 'lint'], { cwd: root, stdio: 'inherit' })],
  ['Type check', () => execFileSync(npm, ['run', 'typecheck'], { cwd: root, stdio: 'inherit' })],
  ['Node tests', () => execFileSync(npm, ['test'], { cwd: root, stdio: 'inherit' })],
  ['Package checks (contents, types in a project that uses them, integrity in CHANGELOG.md)', () => execFileSync(npm, ['run', 'test:package'], { cwd: root, stdio: 'inherit' })],
];

for (const [name, run] of STEPS) {
  console.log(inActions ? `::group::${name}` : `\n== ${name}`);
  try {
    run();
  } finally {
    if (inActions) console.log('::endgroup::');
  }
}
console.log('prepublish: every check passed.');

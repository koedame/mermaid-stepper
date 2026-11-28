// Runs before `npm publish` (as `prepublishOnly`), and in CI on every push: checks the dependencies
// for advisories, builds dist/ from nothing, then runs every check of what would be published. Any
// failure stops the publish.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const inActions = process.env.GITHUB_ACTIONS === 'true';

/** Runs an npm command with the npm that runs this script, started with Node itself (which works on every platform). */
function npm(...args) {
  const cli = process.env.npm_execpath;
  if (cli) execFileSync(process.execPath, [cli, ...args], { cwd: root, stdio: 'inherit' });
  else execFileSync('npm', args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
}

/** The checks, in order. The package checks include that CHANGELOG.md gives the SHA-384 of the built script file. */
const STEPS = [
  ['Dependency audit (any advisory not accepted in scripts/audit.mjs fails)', () => npm('run', 'audit')],
  ['Build from nothing', () => {
    rmSync(`${root}dist`, { recursive: true, force: true });
    execFileSync(process.execPath, [`${root}scripts/build.mjs`], { cwd: root, stdio: 'inherit' });
  }],
  ['Lint', () => npm('run', 'lint')],
  ['Type check', () => npm('run', 'typecheck')],
  ['Node tests', () => npm('test')],
  ['Package checks (contents, types in a project that uses them, integrity in CHANGELOG.md)', () => npm('run', 'test:package')],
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

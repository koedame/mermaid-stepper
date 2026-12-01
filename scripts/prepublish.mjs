// Runs before `npm publish` (as `prepublishOnly`), and in CI on every push: checks the dependencies
// for advisories, builds dist/ from nothing, then runs every check of what would be published. Any
// failure stops the publish.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const inActions = process.env.GITHUB_ACTIONS === 'true';

/** Runs an npm command with the npm that runs this script, started with Node itself (which works on every platform). */
function npm(...args) {
  const cli = process.env.npm_execpath;
  if (cli) execFileSync(process.execPath, [cli, ...args], { cwd: root, stdio: 'inherit' });
  else execFileSync('npm', args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
}

// While the release notes have an Unreleased section, the package checks do not compare the integrity in them with the
// built file (the source is newer than the release they name), so a file published then would not match the integrity
// that the pages give, and browsers would refuse it. The section is dated, with the new integrity, before publishing.
// Only `npm run` (as in CI; "run" in npm 11, "run-script" before) goes on with it: every other way to start this, such
// as `npm publish` and `npm stage publish`, publishes.
if (!['run', 'run-script'].includes(process.env.npm_command) && /^## Unreleased\s*$/m.test(readFileSync(`${root}CHANGELOG.md`, 'utf8'))) {
  console.error('prepublish: CHANGELOG.md has an Unreleased section. Move it into the section of the version to publish, and update the integrity there and in the pages that give it.');
  process.exit(1);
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

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

/** Strings found in Mermaid's own code, never in this library. */
const MERMAID_MARKERS = ['Syntax error in text', 'dagre-wrapper', 'cytoscape', 'DOMPurify', 'katex', 'org.eclipse.elk'];

let work: string;
let files: string[];
let tarball: string;

beforeAll(() => {
  // PACKAGE_CHECK_DIR lets the empty project live somewhere other than the system temp directory.
  const base = process.env.PACKAGE_CHECK_DIR ?? tmpdir();
  mkdirSync(base, { recursive: true });
  work = mkdtempSync(path.join(base, 'mermaid-stepper-package-'));
  const out = execFileSync(npm, ['pack', '--json', '--pack-destination', work], { cwd: ROOT, encoding: 'utf8' });
  const [info] = JSON.parse(out) as { filename: string; files: { path: string }[] }[];
  if (!info) throw new Error('npm pack printed nothing');
  files = info.files.map((f) => f.path).sort();
  tarball = path.join(work, info.filename);
});

let project: string | undefined;

/** An empty project with the packed package and Mermaid installed (once, for the tests that need it). */
function installed(): string {
  if (project) return project;
  const dir = path.join(work, 'project');
  mkdirSync(dir);
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'empty-project', private: true, type: 'module' }));
  const mermaidVersion = (pkg.devDependencies['mermaid-12'] as string).replace(/^npm:mermaid@/, '');
  execFileSync(npm, ['install', '--no-audit', '--no-fund', '--prefer-offline', tarball, `mermaid@${mermaidVersion}`], { cwd: dir, stdio: 'pipe' });
  project = dir;
  return dir;
}

afterAll(() => {
  if (work) rmSync(work, { recursive: true, force: true });
});

describe('FT-0005: the package', () => {
  test('FT-0005: when the package is packed, it has the script file, the two module entries and their types, and nothing else but package.json, README, LICENSE, CHANGELOG and the documents for AI agents', () => {
    for (const f of ['dist/mermaid-stepper.min.js', 'dist/index.js', 'dist/mermaid.js', 'dist/index.d.ts', 'dist/mermaid.d.ts', 'package.json', 'README.md', 'LICENSE']) {
      expect(files).toContain(f);
    }
    for (const f of files) {
      expect(f, f).toMatch(/^(dist\/.+\.(js|d\.ts)|package\.json|README\.md|LICENSE|CHANGELOG\.md|SECURITY\.md|skills\/[^/]+\/.+\.md|docs\/syntax\.md|examples\/[^/]+\.mmd|llms\.txt)$/);
      expect(f, f).not.toMatch(/\.map$|test|\.config\.|tsconfig|eslint/);
    }
  });

  test('FT-0005: when the package is installed into an empty project, it brings no package of its own, and it asks for Mermaid in the range the README and the changelog name', () => {
    const project = installed();
    const tree = JSON.parse(execFileSync(npm, ['ls', '--all', '--json'], { cwd: project, encoding: 'utf8' })) as { dependencies: Record<string, { dependencies?: Record<string, unknown> }> };
    const installedPkg = JSON.parse(readFileSync(path.join(project, 'node_modules/mermaid-stepper/package.json'), 'utf8')) as { peerDependencies: Record<string, string>; license: string };
    // npm lists the peer, Mermaid, under it, and nothing else.
    expect(Object.keys(tree.dependencies['mermaid-stepper']?.dependencies ?? {})).toEqual(['mermaid']);
    expect(Object.keys(installedPkg.peerDependencies)).toEqual(['mermaid']);
    const range = installedPkg.peerDependencies['mermaid'] as string;
    expect(range).toMatch(/^\^11\.\d+\.\d+ \|\| \^12\.\d+\.\d+$/);
    expect(readFileSync(path.join(ROOT, 'README.md'), 'utf8')).toContain(`the peer dependency is \`${range}\``);
    expect(readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8')).toContain(`\`${range}\``);
    expect(installedPkg.license).toBe('MIT');
  });

  test('FT-0005: when the script file is measured and searched, it is at most 200 KB and holds none of Mermaid’s code', () => {
    const file = path.join(ROOT, 'dist/mermaid-stepper.min.js');
    expect(statSync(file).size).toBeLessThanOrEqual(200 * 1024);
    const text = readFileSync(file, 'utf8');
    for (const marker of MERMAID_MARKERS) expect(text.includes(marker), marker).toBe(false);
  });

  test('FT-0005: when the package and Mermaid are installed into an empty project, both entries import and the drop-in entry gives Mermaid itself', () => {
    const project = installed();
    const script = [
      "import mermaid from 'mermaid';",
      "import * as stepper from 'mermaid-stepper';",
      "import dropIn from 'mermaid-stepper/mermaid';",
      'console.log(JSON.stringify({ same: dropIn === mermaid, install: typeof stepper.install, parse: typeof stepper.parse, version: stepper.version }));',
    ].join('\n');
    writeFileSync(path.join(project, 'check.mjs'), script);
    const out = execFileSync(process.execPath, ['check.mjs'], { cwd: project, encoding: 'utf8' });
    expect(JSON.parse(out.trim().split('\n').pop() as string)).toEqual({ same: true, install: 'function', parse: 'function', version: pkg.version });
  });

  test('FT-0005: when CommonJS code requires both entries, on a Node that can require ES modules they load and the drop-in entry gives Mermaid itself; on an older Node the error is that ES modules cannot be required', () => {
    const project = installed();
    const script = [
      'let out;',
      'try {',
      "  const stepper = require('mermaid-stepper');",
      "  const dropIn = require('mermaid-stepper/mermaid').default;",
      "  const mermaid = require('mermaid').default;",
      "  out = { same: dropIn === mermaid, install: typeof stepper.install, version: stepper.version };",
      '} catch (error) {',
      '  out = { error: error.code };',
      '}',
      'console.log(JSON.stringify(out));',
    ].join('\n');
    writeFileSync(path.join(project, 'check.cjs'), script);
    const out = execFileSync(process.execPath, ['check.cjs'], { cwd: project, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const result = JSON.parse(out.trim().split('\n').pop() as string);
    const canRequire = (process.features as { require_module?: boolean }).require_module === true;
    expect(result).toEqual(canRequire ? { same: true, install: 'function', version: pkg.version } : { error: 'ERR_REQUIRE_ESM' });
  });

  test('FT-0005: when the published types are read, the entry exports and the members of a player are exactly the ones the README documents', () => {
    const readme = readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    const api = readme.slice(readme.indexOf('\n## API'), readme.indexOf('\n## ', readme.indexOf('\n## API') + 1));
    const tables = api.split(/\n\s*\n/).filter((block) => block.trim().startsWith('|'));
    /** The names in the first column of a README table, without the header. */
    const names = (table: string) => table.trim().split('\n').slice(2).flatMap((row) => [...(row.split('|')[1] ?? '').matchAll(/`(\w+)/g)].map((m) => m[1] as string)).sort();
    const [entry, player] = tables.map(names);

    const index = readFileSync(path.join(ROOT, 'dist/index.d.ts'), 'utf8');
    const values = [
      ...[...index.matchAll(/^export \{([^}]+)\} from/gm)].flatMap((m) => (m[1] as string).split(',').map((n) => n.trim())),
      ...[...index.matchAll(/^export declare const (\w+)/gm)].map((m) => m[1] as string),
    ].sort();
    expect(values).toEqual(entry);

    const declared = readFileSync(path.join(ROOT, 'dist/player/player.d.ts'), 'utf8');
    const body = declared.slice(declared.indexOf('export declare class Player {'), declared.indexOf('\n}', declared.indexOf('export declare class Player {')));
    const members = body.split('\n').slice(1)
      .map((line) => /^\s+(?:readonly\s+|get\s+|static\s+)*([#\w]+)\s*[(:;?]/.exec(line)?.[1])
      .filter((name): name is string => !!name)
      .filter((name) => !new RegExp(`^\\s+private\\b.*\\b${name}\\b`, 'm').test(body))
      .sort();
    expect(members).toEqual(player);
  });

  test('FT-0005: when a TypeScript project imports the package and its types, it type-checks with strict settings', () => {
    const project = installed();
    const code = [
      "import mermaid from 'mermaid';",
      "import { attach, get, install, parse, players, version, type Player, type PlayerState, type PushStep, type ScriptError, type View } from 'mermaid-stepper';",
      "import dropIn from 'mermaid-stepper/mermaid';",
      'const same: typeof mermaid = install(dropIn, { speed: 2 });',
      "const errors: ScriptError[] = parse('flowchart LR\\n  a --> b\\n  %% @step one').errors;",
      "const player: Player | null = get('mermaid-0') ?? attach(document.body, 'flowchart LR');",
      'const state: PlayerState | undefined = player?.state;',
      "const step: PushStep = { name: 'more', do: ['X -> b'] };",
      "const longer: PushStep = { name: 'longer', do: [], dur: '1.5' };",
      "const view: View = 'overview';",
      'player?.push(step);',
      'player?.push(longer);',
      'player?.view(view);',
      'export const used = [same, errors, state, players.length, version];',
    ].join('\n');
    writeFileSync(path.join(project, 'check.ts'), code);
    writeFileSync(path.join(project, 'tsconfig.json'), JSON.stringify({
      compilerOptions: { strict: true, noEmit: true, target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', lib: ['ES2022', 'DOM', 'DOM.Iterable'], types: [], skipLibCheck: true },
      files: ['check.ts'],
    }));
    const tsc = path.join(ROOT, 'node_modules/typescript/bin/tsc');
    const checked = spawnSync(process.execPath, [tsc, '-p', project], { cwd: project, encoding: 'utf8' });
    expect(`${checked.stdout}${checked.stderr}`).toBe('');
    expect(checked.status).toBe(0);
  });
});

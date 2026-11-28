import { execFileSync } from 'node:child_process';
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

  test('FT-0005: when package.json is read, mermaid is a peer dependency for the 11 and 12 series and there are no runtime dependencies', () => {
    expect(pkg.peerDependencies.mermaid).toMatch(/^\^11\.\d+\.\d+ \|\| \^12\.\d+\.\d+$/);
    expect(pkg.dependencies ?? {}).toEqual({});
    expect(pkg.exports['.']).toEqual({ types: './dist/index.d.ts', import: './dist/index.js' });
    expect(pkg.exports['./mermaid']).toEqual({ types: './dist/mermaid.d.ts', import: './dist/mermaid.js' });
    expect(pkg.license).toBe('MIT');
  });

  test('FT-0005: when the script file is measured and searched, it is at most 200 KB and holds none of Mermaid’s code', () => {
    const file = path.join(ROOT, 'dist/mermaid-stepper.min.js');
    expect(statSync(file).size).toBeLessThanOrEqual(200 * 1024);
    const text = readFileSync(file, 'utf8');
    for (const marker of MERMAID_MARKERS) expect(text.includes(marker), marker).toBe(false);
  });

  test('FT-0005: when the package and Mermaid are installed into an empty project, both entries import and the drop-in entry gives Mermaid itself', () => {
    const project = path.join(work, 'project');
    mkdirSync(project);
    writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'empty-project', private: true, type: 'module' }));
    const mermaidVersion = (pkg.devDependencies['mermaid-12'] as string).replace(/^npm:mermaid@/, '');
    execFileSync(npm, ['install', '--no-audit', '--no-fund', '--prefer-offline', tarball, `mermaid@${mermaidVersion}`], { cwd: project, stdio: 'pipe' });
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
});

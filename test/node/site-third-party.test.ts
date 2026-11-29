// The notices of the third-party packages in the website's scripts (site/.vitepress/third-party.ts): which packages
// the bundled modules belong to, what is copied for each, and what the file says where a package offers a choice of licence.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { bundledPackages, noticesText, packageRootOf, withoutLicenceText } from '../../site/.vitepress/third-party.js';

const root = mkdtempSync(path.join(tmpdir(), 'third-party-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** A package in a fake node_modules: its package.json fields, its files, and the path of one source file. */
function pkg(dir: string, manifest: object, files: Record<string, string> = {}): string {
  const base = path.join(root, 'node_modules', dir);
  mkdirSync(path.join(base, 'dist'), { recursive: true });
  writeFileSync(path.join(base, 'package.json'), JSON.stringify(manifest));
  writeFileSync(path.join(base, 'dist', 'index.js'), '');
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(base, name), text);
  return path.join(base, 'dist', 'index.js');
}

const alpha = pkg('@scope/alpha', { name: '@scope/alpha', version: '1.2.0', license: 'MIT' }, { LICENSE: 'MIT License\n\nCopyright (c) 2020 Alpha\n' });
const bare = pkg('bare', { name: 'bare', version: '0.1.0', license: 'MIT' });
const betaOld = pkg('beta', { name: 'beta', version: '1.0.0', license: 'ISC' }, { license: 'ISC licence text' });
const betaNested = pkg('gamma/node_modules/beta', { name: 'beta', version: '2.0.0', license: 'BSD-3-Clause' }, { 'LICENSE.md': 'BSD text' });
const elk = pkg('elkjs', { name: 'elkjs', version: '0.12.2', license: 'EPL-2.0 OR GPL-3.0-or-later' }, { 'LICENSE.md': 'Eclipse Public License' });
const dompurify = pkg('dompurify', { name: 'dompurify', version: '3.5.0', license: '(MPL-2.0 OR Apache-2.0)' }, { LICENSE: 'Apache and MPL text', NOTICE: 'DOMPurify notice' });

describe('the third-party notices of the website', () => {
  test('when a module is in a package under node_modules, its package is the one with the nearest package.json that names it, and a query on the id does not matter', () => {
    expect(packageRootOf(alpha)).toBe(path.join(root, 'node_modules', '@scope/alpha'));
    expect(packageRootOf(`${alpha}?commonjs-es-import`)).toBe(path.join(root, 'node_modules', '@scope/alpha'));
    expect(packageRootOf(betaNested)).toBe(path.join(root, 'node_modules', 'gamma/node_modules/beta'));
  });

  test('when a module is not in node_modules (the site and the library itself), it belongs to no package', () => {
    expect(packageRootOf('/work/site/.vitepress/theme/index.ts')).toBeNull();
    expect(packageRootOf('\0vite/preload-helper.js')).toBeNull();
  });

  test('when two versions of a package are bundled, both are listed, sorted by name and version, and the many modules of one package count once', () => {
    const list = bundledPackages([betaNested, betaOld, alpha, alpha, `${alpha}?x`]);
    expect(list.map((n) => `${n.name}@${n.version}`)).toEqual(['@scope/alpha@1.2.0', 'beta@1.0.0', 'beta@2.0.0']);
  });

  test('when a package has licence, notice or copying files, each is copied, in any letter case', () => {
    const [a, b1, b2] = bundledPackages([alpha, betaOld, betaNested]);
    expect(a?.files.map((f) => f.name)).toEqual(['LICENSE']);
    expect(b1?.files.map((f) => f.name)).toEqual(['license']);
    expect(b2?.files.map((f) => f.name)).toEqual(['LICENSE.md']);
    expect(bundledPackages([dompurify])[0]?.files.map((f) => f.name)).toEqual(['LICENSE', 'NOTICE']);
  });

  test('when a bundled package has no licence file, it is reported, so the build can stop', () => {
    expect(withoutLicenceText(bundledPackages([alpha, bare])).map((n) => n.name)).toEqual(['bare']);
  });

  test('when the file is written, each package has its name, version, licence and licence text, and the packages with a choice of licence say which one the site uses', () => {
    const text = noticesText(bundledPackages([alpha, elk, dompurify]));
    expect(text).toContain('@scope/alpha 1.2.0\nLicense: MIT');
    expect(text).toContain('Copyright (c) 2020 Alpha');
    expect(text).toContain('DOMPurify notice');
    expect(text).toContain('This site uses it under the Apache-2.0 licence');
    expect(text).toContain('this site uses it under the Eclipse Public License 2.0');
    expect(text).toContain('https://github.com/kieler/elkjs');
  });
});

// The notices of the third-party packages in the website's scripts (site/.vitepress/third-party.ts): which packages
// the bundled modules belong to, what is copied for each, and what the file says where a package offers a choice of licence.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';
import { bundledPackages, NOTICES_FILE, noticesText, packageRootOf, thirdPartyNotices, withoutLicenceText } from '../../site/.vitepress/third-party.js';

/** The step that finishes a build of the site (site/.vitepress/build-end.ts). It is loaded when the test runs, not imported: it names the site's own packages, which the library's checks do not have. */
const BUILD_END = fileURLToPath(new URL('../../site/.vitepress/build-end.ts', import.meta.url));
type FinishBuild = (config: { outDir: string }) => Promise<void>;
type MissingBasics = (html: string) => string[];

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

/** A page with what every page needs: the language, the character set, the viewport, a title and a description. */
const PAGE = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Not found</title><meta name="description" content="No page"></head><body></body></html>';

describe('the build of the website stops without its third-party notices', () => {
  /** What the plugin does once the bundle is made, with the parts of a build it uses: the environment, `error` (which stops the build) and `emitFile`. */
  function bundle(files: string[], environment: string | undefined = 'client') {
    const emitted: { fileName: string; source: string }[] = [];
    const context = {
      environment: environment === undefined ? undefined : { name: environment },
      error(message: string): never {
        throw new Error(message);
      },
      emitFile(file: { fileName: string; source: string }) {
        emitted.push(file);
      },
    };
    const chunk = { type: 'chunk', modules: Object.fromEntries(files.map((f) => [f, { renderedLength: 10 }])) };
    const run = () => (thirdPartyNotices().generateBundle as unknown as (this: unknown, options: unknown, bundle: unknown) => void).call(context, {}, { 'index.js': chunk });
    return { run, emitted };
  }

  test('when a package in the bundle has no licence file, the build stops with an error that names the package, and no notices file is written', () => {
    const { run, emitted } = bundle([alpha, bare]);
    expect(run).toThrow(/bare@0\.1\.0 \(MIT\)/);
    expect(run).toThrow(new RegExp(`no licence file to copy into ${NOTICES_FILE.replace('.', '\\.')}`));
    expect(emitted).toEqual([]);
  });

  test('when every package in the bundle has a licence file, the notices file is written once, with the packages in it', () => {
    const { run, emitted } = bundle([alpha, betaOld]);
    run();
    expect(emitted.map((f) => f.fileName)).toEqual([NOTICES_FILE]);
    expect(emitted[0]?.source).toContain('@scope/alpha 1.2.0\nLicense: MIT');
    expect(emitted[0]?.source).toContain('beta 1.0.0\nLicense: ISC');
  });

  test('when the bundle is the one made for the server, nothing is checked or written', () => {
    const { run, emitted } = bundle([bare], 'ssr');
    run();
    expect(emitted).toEqual([]);
  });

  /** A built site with only what the check of the notices looks at: a 404 page. */
  function site(notices: string | null, pages: Record<string, string> = {}): { stopped: () => Promise<string> } {
    const out = mkdtempSync(path.join(root, 'out-'));
    writeFileSync(path.join(out, '404.html'), PAGE);
    for (const [file, html] of Object.entries(pages)) writeFileSync(path.join(out, file), html);
    if (notices !== null) writeFileSync(path.join(out, NOTICES_FILE), notices);
    return {
      stopped: async () => {
        const { finishBuild } = (await import(/* @vite-ignore */ BUILD_END)) as { finishBuild: FinishBuild };
        return finishBuild({ outDir: out }).then(() => '', (e: Error) => e.message);
      },
    };
  }

  test('when the finished build has no notices file, it stops and says so', async () => {
    expect(await site(null).stopped()).toContain(`no ${NOTICES_FILE}`);
  });

  test('when the notices file does not list Mermaid, the finished build stops and says so', async () => {
    expect(await site('Third-party notices\n\nbare 0.1.0  MIT\n').stopped()).toContain(`${NOTICES_FILE} does not list Mermaid`);
  });

  test('when the notices file lists Mermaid, the finished build does not stop for the notices', async () => {
    const message = await site('Third-party notices\n\nmermaid 12.4.0  MIT\n').stopped();
    expect(message).not.toContain(NOTICES_FILE);
  });
});

describe('the build of the website stops for a page that lacks what every page needs', () => {
  const WITH_MERMAID = 'Third-party notices\n\nmermaid 12.4.0  MIT\n';
  const WITHOUT: [string, string, string][] = [
    ['the language of the page', '<html lang>', PAGE.replace(' lang="en"', '')],
    ['a character set', '<meta charset>', PAGE.replace('<meta charset="utf-8">', '')],
    ['a viewport', '<meta name=viewport>', PAGE.replace('<meta name="viewport" content="width=device-width">', '')],
    ['a title', '<title>', PAGE.replace('<title>Not found</title>', '')],
    ['a description', '<meta name=description>', PAGE.replace('<meta name="description" content="No page">', '')],
  ];

  /** A built site whose pages are given, with a notices file that lists Mermaid, so that only the pages can stop the build. */
  async function stoppedWith(pages: Record<string, string>): Promise<string> {
    const out = mkdtempSync(path.join(root, 'out-'));
    for (const [file, html] of Object.entries(pages)) {
      mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
      writeFileSync(path.join(out, file), html);
    }
    writeFileSync(path.join(out, NOTICES_FILE), WITH_MERMAID);
    const { finishBuild } = (await import(/* @vite-ignore */ BUILD_END)) as { finishBuild: FinishBuild };
    return finishBuild({ outDir: out }).then(() => '', (e: Error) => e.message);
  }

  for (const [name, element, html] of WITHOUT) {
    test(`when a page has no ${name}, the finished build stops and names the page and ${element}`, async () => {
      const message = await stoppedWith({ '404.html': PAGE, 'guide.html': html });
      expect(message).toContain('The built pages are missing parts');
      expect(message).toContain(`guide.html: no ${element}`);
      expect(message).not.toContain('404.html: no <');
    });

    test(`when a page has no ${name}, the check of one page lists exactly that`, async () => {
      const { missingBasics } = (await import(/* @vite-ignore */ BUILD_END)) as { missingBasics: MissingBasics };
      expect(missingBasics(html)).toEqual([element]);
    });
  }

  test('when a page has none of what every page needs, every one is listed for it', async () => {
    const { missingBasics } = (await import(/* @vite-ignore */ BUILD_END)) as { missingBasics: MissingBasics };
    expect(missingBasics('<!doctype html><html><head></head><body></body></html>')).toEqual(WITHOUT.map(([, element]) => element));
  });

  test('when every page has what every page needs, none is listed', async () => {
    const { missingBasics } = (await import(/* @vite-ignore */ BUILD_END)) as { missingBasics: MissingBasics };
    expect(missingBasics(PAGE)).toEqual([]);
  });
});

// The notices of the third-party packages the website ships. Mermaid and the packages it brings are bundled into
// the pages' scripts, and the bundler drops their licence comments, so the built site would carry no licence
// text at all. This Vite plugin lists the packages whose code is in the client bundle (from the bundle itself, not
// from package.json: a package that is not bundled is not listed, and a bundled one cannot be missed) and writes
// their licence files, copyright lines and the notes on a choice of licence to /third-party-notices.txt.
// The build fails when a bundled package has no licence file to copy.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

export const NOTICES_FILE = 'third-party-notices.txt';

export interface Notice {
  name: string;
  version: string;
  /** The `license` field of the package, as an SPDX expression (or what the package gave instead). */
  license: string;
  homepage: string | null;
  /** The licence, notice and copying files of the package: name and text. */
  files: { name: string; text: string }[];
}

/** Packages whose licence is a choice between several: the one this site takes, and how to get the source of the other code. */
const CHOICES: Record<string, string> = {
  dompurify:
    'DOMPurify is offered under MPL-2.0 or Apache-2.0. This site uses it under the Apache-2.0 licence (its text is above).',
  elkjs:
    'elkjs is offered under EPL-2.0 or GPL-3.0; this site uses it under the Eclipse Public License 2.0 (its text is above). ' +
    'It is the JavaScript build of the Eclipse Layout Kernel (ELK). The source code of elkjs and of ELK is available from ' +
    'https://github.com/kieler/elkjs and https://github.com/eclipse-elk/elk, and the exact version used here ' +
    'is the one named above.',
};

const LICENCE_FILE = /^(licen[cs]e|licen[cs]es|copying|notice|copyright)(\.[a-z]+)?$/i;
const LICENCE_FILE_PREFIX = /^(licen[cs]e|copying|notice)[-._]/i;

/** The directory of the npm package that holds `file` (the nearest one up the tree with a package.json that names it), or null. */
export function packageRootOf(file: string): string | null {
  const clean = file.split('?')[0]!.replace(/^\0/, '');
  if (!clean.includes(`${path.sep}node_modules${path.sep}`) && !clean.includes('/node_modules/')) return null;
  let dir = path.dirname(clean);
  while (dir !== path.dirname(dir)) {
    const manifest = path.join(dir, 'package.json');
    if (existsSync(manifest)) {
      try {
        if (JSON.parse(readFileSync(manifest, 'utf8')).name) return dir;
      } catch {
        // A package.json that is not JSON is not the package's: keep going up.
      }
    }
    dir = path.dirname(dir);
  }
  return null;
}

/** The licence text of a package: its licence, notice and copying files. */
function licenceFiles(root: string): Notice['files'] {
  return readdirSync(root)
    .filter((f) => LICENCE_FILE.test(f) || LICENCE_FILE_PREFIX.test(f))
    .sort()
    .map((name) => ({ name, text: readFileSync(path.join(root, name), 'utf8').trim() }))
    .filter((f) => f.text !== '');
}

export function noticeOf(root: string): Notice {
  const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const license =
    typeof manifest.license === 'string'
      ? manifest.license
      : manifest.license?.type ?? (Array.isArray(manifest.licenses) ? manifest.licenses.map((l: { type: string }) => l.type).join(' OR ') : 'UNKNOWN');
  return { name: manifest.name, version: manifest.version, license, homepage: manifest.homepage ?? null, files: licenceFiles(root) };
}

/** The packages with code in the given bundled modules (module ids as the bundler names them), sorted by name and version. */
export function bundledPackages(moduleIds: Iterable<string>): Notice[] {
  const roots = new Set<string>();
  for (const id of moduleIds) {
    const root = packageRootOf(id);
    if (root) roots.add(root);
  }
  return [...roots].map(noticeOf).sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

/** The packages that have nothing to copy: a licence file is what the licences ask a copy to keep. */
export function withoutLicenceText(notices: Notice[]): Notice[] {
  return notices.filter((n) => n.files.length === 0);
}

/** The text of /third-party-notices.txt. */
export function noticesText(notices: Notice[]): string {
  const rule = '='.repeat(78);
  const out = [
    'Third-party notices of the mermaid-stepper website',
    '',
    'The scripts of this website include the open-source packages below. Each entry gives the name, version and licence',
    'of the package, then the licence and notice files that come with it. The mermaid-stepper library itself is under',
    'the MIT License (https://github.com/koedame/mermaid-stepper/blob/main/LICENSE).',
    '',
    `${notices.length} packages.`,
    '',
    'Index',
    ...notices.map((n) => `  ${n.name} ${n.version}  ${n.license === 'UNKNOWN' ? '(see its licence file)' : n.license}`),
    '',
  ];
  for (const n of notices) {
    out.push(rule, `${n.name} ${n.version}`, `License: ${n.license === 'UNKNOWN' ? 'not stated in package.json; see the licence file below' : n.license}`);
    if (n.homepage) out.push(`Homepage: ${n.homepage}`);
    out.push('');
    for (const f of n.files) out.push(`--- ${f.name} ---`, f.text, '');
    const choice = CHOICES[n.name];
    if (choice) out.push(`Note: ${choice}`, '');
  }
  return out.join('\n');
}

/**
 * Vite plugin: after the client bundle is built, writes the notices of the packages in it. The build of the server-side
 * rendering does not ship to the browser, so only the client build counts.
 */
export function thirdPartyNotices(): Plugin {
  const modules = new Set<string>();
  return {
    name: 'mermaid-stepper-third-party-notices',
    apply: 'build',
    generateBundle(_options, bundle) {
      if (this.environment?.name !== undefined && this.environment.name !== 'client') return;
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        for (const [id, info] of Object.entries(chunk.modules)) if (info.renderedLength > 0) modules.add(id);
      }
      const notices = bundledPackages(modules);
      const missing = withoutLicenceText(notices);
      if (missing.length > 0) {
        this.error(`These packages are in the site's scripts but have no licence file to copy into ${NOTICES_FILE}: ${missing.map((n) => `${n.name}@${n.version} (${n.license})`).join(', ')}`);
      }
      this.emitFile({ type: 'asset', fileName: NOTICES_FILE, source: noticesText(notices) });
    },
  };
}

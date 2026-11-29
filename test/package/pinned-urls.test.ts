import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f: string) => readFileSync(path.join(ROOT, f), 'utf8');
const pkg = JSON.parse(read('package.json')) as { version: string };

/** The pages of the website, which show the same script tags as the README. */
const SITE_PAGES = readdirSync(path.join(ROOT, 'site'), { recursive: true, encoding: 'utf8' })
  .map((f) => `site/${f.split(path.sep).join('/')}`)
  .filter((f) => f.endsWith('.md') && !f.startsWith('site/node_modules/') && !f.startsWith('site/.vitepress/'));

describe('pinned URLs and integrity', () => {
  test('when the README, the examples, the documents for AI agents and the pages of the website are searched, every URL that loads mermaid-stepper pins major.minor.patch', () => {
    const urls = ['README.md', 'examples/index.html', 'skills/mermaid-stepper/SKILL.md', 'docs/syntax.md', 'llms.txt', ...SITE_PAGES].flatMap((f) => (read(f).match(/https?:\/\/[^\s"'`<>)]*mermaid-stepper[^\s"'`<>)]*/g) ?? []).map((u) => [f, u]));
    // Links to the repository and the npm page, and badges, name the package but load nothing from it.
    const loading = urls.filter(([, u]) => !/^https?:\/\/(github\.com\/koedame\/mermaid-stepper|www\.npmjs\.com\/package\/mermaid-stepper|img\.shields\.io\/)/.test(u as string));
    expect(loading.length).toBeGreaterThan(0);
    for (const [file, url] of loading) expect(url, `${file}: ${url}`).toMatch(/mermaid-stepper@\d+\.\d+\.\d+\//);
  });

  test('when the release notes of this version are read, they give the sha384 integrity of the script file, matching the built file', () => {
    const changelog = read('CHANGELOG.md');
    const section = changelog.split(/^## /m).find((s) => s.startsWith(`${pkg.version} `) || s.startsWith(`[${pkg.version}]`)) ?? '';
    const written = /sha384-[A-Za-z0-9+/=]+/.exec(section)?.[0];
    const built = `sha384-${createHash('sha384').update(readFileSync(path.join(ROOT, 'dist/mermaid-stepper.min.js'))).digest('base64')}`;
    expect(written).toBe(built);
  });

  test('when the README, the skill and the pages of the website load the script file of this version from a CDN, each tag gives the integrity in the release notes, with crossorigin anonymous', () => {
    const section = read('CHANGELOG.md').split(/^## /m).find((s) => s.startsWith(`${pkg.version} `)) ?? '';
    const written = /sha384-[A-Za-z0-9+/=]+/.exec(section)?.[0];
    expect(written).toBeDefined();
    const url = `https://cdn.jsdelivr.net/npm/mermaid-stepper@${pkg.version}/dist/mermaid-stepper.min.js`;
    for (const file of ['README.md', 'skills/mermaid-stepper/SKILL.md', ...SITE_PAGES]) {
      const tags = [...read(file).matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]).filter((t) => t.includes(url));
      if (!file.startsWith('site/')) expect(tags.length, `${file}: script tags for ${url}`).toBe(1);
      for (const tag of tags) {
        expect(/\bintegrity="([^"]*)"/.exec(tag)?.[1], `${file}: integrity`).toBe(written);
        expect(/\bcrossorigin="([^"]*)"/.exec(tag)?.[1], `${file}: crossorigin`).toBe('anonymous');
      }
    }
  });
});

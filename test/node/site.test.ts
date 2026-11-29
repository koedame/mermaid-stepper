// The website (site/) shows the library's examples and script tags, and has its own dependencies.
// These tests read its sources; the website's CI job builds it and opens every page in a browser,
// where a node ID a script names but the diagram does not have is listed as a mistake.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { codeBlocks } from '../support/markdown.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SITE = path.join(ROOT, 'site');
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');
const pkg = JSON.parse(read('package.json')) as { version: string };

/** The files of the site's sources with this extension, without its dependencies and build output. */
function siteFiles(ext: string): string[] {
  return readdirSync(SITE, { recursive: true, encoding: 'utf8' })
    .map((f) => f.split(path.sep).join('/'))
    .filter((f) => f.endsWith(ext) && !f.startsWith('node_modules/') && !f.startsWith('.vitepress/'))
    .map((f) => `site/${f}`)
    .sort();
}

/** A block that only puts in a file (<!--@include: …-->) is the text of that file. */
function blockSource(file: string, source: string): string {
  const include = /^<!--\s*@include:\s*(\S+?)\s*-->$/.exec(source.trim());
  return include ? readFileSync(path.join(ROOT, path.dirname(file), include[1] as string), 'utf8') : source;
}

describe('the website', () => {
  test('when the mermaid blocks of the site pages are read by the library, none has a mistake, and each one marked as an invalid example has at least one', () => {
    let checked = 0;
    for (const file of siteFiles('.md')) {
      for (const block of codeBlocks(read(file))) {
        if (block.lang !== 'mermaid') continue;
        const { errors } = parse(blockSource(file, block.source));
        if (block.invalid) expect(errors.length, `${file}:${block.line}`).toBeGreaterThan(0);
        else expect(errors, `${file}:${block.line}`).toEqual([]);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(40);
  });

  test('when the examples written for the site are read by the library, each has a title, a claim and steps, and no mistake', () => {
    const files = siteFiles('.mmd');
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const file of files) {
      const { script, errors } = parse(read(file));
      expect(errors, file).toEqual([]);
      expect(script?.title, `${file}: @title`).toBeTruthy();
      expect(script?.claim, `${file}: @claim`).toBeTruthy();
      expect(script?.steps.length, `${file}: steps`).toBeGreaterThan(0);
    }
  });

  test('when the site pages load mermaid-stepper from a CDN, each URL pins this version, and each script tag gives the integrity in the release notes, with crossorigin anonymous', () => {
    const section = read('CHANGELOG.md').split(/^## /m).find((s) => s.startsWith(`${pkg.version} `)) ?? '';
    const written = /sha384-[A-Za-z0-9+/=]+/.exec(section)?.[0];
    expect(written).toBeDefined();
    let tags = 0;
    for (const file of siteFiles('.md')) {
      const text = read(file);
      for (const url of text.match(/https?:\/\/cdn\.[^\s"'`<>)]*mermaid-stepper@[^\s"'`<>)]*/g) ?? []) {
        expect(url, `${file}: ${url}`).toContain(`mermaid-stepper@${pkg.version}/`);
      }
      for (const [tag] of text.matchAll(/<script\b[^>]*mermaid-stepper@[^>]*>/gi)) {
        expect(/\bintegrity="([^"]*)"/.exec(tag)?.[1], `${file}: integrity`).toBe(written);
        expect(/\bcrossorigin="([^"]*)"/.exec(tag)?.[1], `${file}: crossorigin`).toBe('anonymous');
        tags++;
      }
    }
    expect(tags).toBeGreaterThan(0);
  });

  test('when the CI workflow and the weekly audit are read, both audit the website’s dependencies, which Dependabot also updates', () => {
    expect(read('.github/workflows/ci.yml')).toContain('run: node ../scripts/audit.mjs site');
    expect(read('.github/workflows/audit.yml')).toContain('run: npm run audit -- site');
    expect(read('.github/dependabot.yml')).toMatch(/- package-ecosystem: npm\n {4}directory: \/site\n/);
  });
});

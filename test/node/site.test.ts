import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { codeBlocks } from '../support/markdown.js';
import { inDiagram, scriptNodes } from '../support/script-nodes.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SITE = path.join(ROOT, 'site');

/** The files of the site's sources with this extension, without its dependencies and build output. */
function siteFiles(ext: string): string[] {
  return readdirSync(SITE, { recursive: true, encoding: 'utf8' })
    .map((f) => f.split(path.sep).join('/'))
    .filter((f) => f.endsWith(ext) && !f.startsWith('node_modules/') && !f.startsWith('.vitepress/'))
    .sort();
}

/** A block that only puts in a file (<!--@include: …-->) is the text of that file. */
function blockSource(file: string, source: string): string {
  const include = /^<!--\s*@include:\s*(\S+?)\s*-->$/.exec(source.trim());
  return include ? readFileSync(path.join(SITE, path.dirname(file), include[1] as string), 'utf8') : source;
}

describe('the website', () => {
  test('when the mermaid blocks of the site pages are read by the library, none has a mistake unless it is marked as an invalid example, and every node their scripts name is in their diagram code', () => {
    let checked = 0;
    for (const file of siteFiles('.md')) {
      for (const block of codeBlocks(readFileSync(path.join(SITE, file), 'utf8'))) {
        if (block.lang !== 'mermaid') continue;
        const source = blockSource(file, block.source);
        const { script, errors } = parse(source);
        if (block.invalid) {
          expect(errors.length, `site/${file}:${block.line}`).toBeGreaterThan(0);
          continue;
        }
        expect(errors, `site/${file}:${block.line}`).toEqual([]);
        for (const id of script ? scriptNodes(script) : []) expect(inDiagram(source, id), `site/${file}:${block.line}: node "${id}"`).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(40);
  });

  test('when the examples written for the site are read by the library, each has a title, a claim and steps, no mistake, and every node its script names is in its diagram code', () => {
    const files = siteFiles('.mmd');
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const file of files) {
      const source = readFileSync(path.join(SITE, file), 'utf8');
      const { script, errors } = parse(source);
      expect(errors, `site/${file}`).toEqual([]);
      expect(script?.title, `site/${file}: @title`).toBeTruthy();
      expect(script?.claim, `site/${file}: @claim`).toBeTruthy();
      expect(script?.steps.length, `site/${file}: steps`).toBeGreaterThan(0);
      for (const id of script ? scriptNodes(script) : []) expect(inDiagram(source, id), `site/${file}: node "${id}"`).toBe(true);
    }
  });
});

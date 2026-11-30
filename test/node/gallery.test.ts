import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** The ids the gallery of the website lists, in its order (the website's build reads the same list). */
function listed(): string[] {
  const text = readFileSync(path.join(ROOT, 'site/.vitepress/examples.ts'), 'utf8');
  const order = text.slice(text.indexOf('export const ORDER'), text.indexOf('];', text.indexOf('export const ORDER')));
  return [...order.matchAll(/^\s*\['([^']+)',/gm)].map((m) => m[1] as string);
}

describe('the gallery of the website', () => {
  test('when the example files are listed, the gallery lists every one once, and no other', () => {
    // The website's build stops with the same mistake; this finds it before then.
    const files = ['examples', 'site/examples'].flatMap((d) => readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.mmd')).map((f) => f.replace(/\.mmd$/, '')));
    expect([...listed()].sort()).toEqual([...files].sort());
  });

  test('when the sequence examples are listed, the ones with items follow the first', () => {
    expect(listed().filter((id) => id.startsWith('sequence'))).toEqual(['sequence', 'sequence-login', 'sequence-alt']);
  });
});

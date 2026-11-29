import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, ROOT } from '../support/fixtures';
import { markedTableRows } from '../../support/markdown';

/** The first words in the README's table of diagram types. */
const WORDS = markedTableRows(readFileSync(path.join(ROOT, 'README.md'), 'utf8'), 'diagram-types')
  .flatMap((cells) => [...(cells[1] ?? '').matchAll(/`([^`]+)`/g)].map((m) => m[1] as string));

for (const alias of ['mermaid-11-min', 'mermaid-11', 'mermaid-12-min', 'mermaid-12']) {
  test(`when the diagram types ${alias} registers are listed, the table of diagram types names a first word of every one of them`, async ({ page, site }) => {
    await site.open(`<!doctype html><meta charset="utf-8"><body>
<script src="/node_modules/${alias}/dist/mermaid.min.js"></script>
<script>mermaid.initialize({ startOnLoad: false }); window.done = true;</script></body>`);
    await page.waitForFunction(() => window.done === true);
    const r = await page.evaluate((words) => {
      const m = window.mermaid as unknown as { getRegisteredDiagramsMetadata(): { id: string }[]; detectType(text: string): string };
      const detected = new Set<string>();
      for (const w of words) {
        try {
          detected.add(m.detectType(`${w}\n`));
        } catch {
          // A word this Mermaid does not have (a type of Mermaid 12, or ZenUML) detects nothing.
        }
      }
      // "error" and "---" are Mermaid's own, for a source it cannot read.
      const registered = m.getRegisteredDiagramsMetadata().map((d) => d.id).filter((id) => id !== 'error' && id !== '---');
      return { registered, missing: registered.filter((id) => !detected.has(id)) };
    }, WORDS);
    expect(r.registered.length).toBeGreaterThan(30);
    expect(r.missing).toEqual([]);
  });
}

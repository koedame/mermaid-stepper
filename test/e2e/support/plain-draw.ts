import { readdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { ROOT, type Site } from './fixtures';
import { kindExample, withoutScript } from './examples';

/** The examples, one or more of each kind Mermaid draws that the library moves, by file name without ".mmd". */
export const KIND_FILES: string[] = readdirSync(path.join(ROOT, 'examples'))
  .filter((f) => f.endsWith('.mmd'))
  .map((f) => f.slice(0, -'.mmd'.length))
  .sort();

/** The examples Mermaid 11 cannot draw whether or not they have a script: the kinds Mermaid 12 added. */
export const KINDS_FROM_12 = ['agentflow', 'usecase'];

export interface Drawn {
  /** The SVG Mermaid gives back, or null when it cannot draw the source. */
  svg: string | null;
  /** What Mermaid says when it cannot draw. */
  error: string | null;
}

/**
 * Draws a source with Mermaid alone (the library is not on the page), on a page of its own, with the things
 * a drawing takes from outside fixed: the random numbers, the time, and the element IDs.
 */
export async function drawWithMermaidAlone(page: Page, site: Site, source: string): Promise<Drawn> {
  await page.clock.setFixedTime(new Date('2026-12-02T09:00:00Z'));
  await page.addInitScript(() => {
    let seed = 12345;
    Math.random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
  });
  await site.open(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>plain</title></head><body>
<script src="/node_modules/mermaid/dist/mermaid.min.js"></script>
<script>mermaid.initialize({ startOnLoad: false, deterministicIds: true, deterministicIDSeed: 'plain' });</script>
</body></html>`);
  return page.evaluate(async (text) => {
    try {
      const { svg } = await window.mermaid.render('plain-draw', text);
      return { svg, error: null };
    } catch (e) {
      return { svg: null, error: String(e instanceof Error ? e.message : e) };
    }
  }, source);
}

/** The example with its script lines, and the same example with them removed. */
export function scriptedAndPlain(file: string): { scripted: string; plain: string } {
  const scripted = kindExample(file);
  return { scripted, plain: withoutScript(scripted) };
}

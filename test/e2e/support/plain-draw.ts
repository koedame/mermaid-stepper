import { readdirSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, ROOT, type Site } from './fixtures';
import { kindExample, withoutScript } from './examples';
import { hashOf, keepDrawing, type KeptDrawing } from './kept-drawing';

/** The examples, one or more of each kind Mermaid draws that the library moves, by file name without ".mmd". */
export const KIND_FILES: string[] = readdirSync(path.join(ROOT, 'examples'))
  .filter((f) => f.endsWith('.mmd'))
  .map((f) => f.slice(0, -'.mmd'.length))
  .sort();

/**
 * The examples Mermaid 11 cannot draw whether or not they have a script: the kinds Mermaid 12 added (use case
 * diagrams and agentflows), by the first word of the source, so every example of those kinds is among them.
 */
export const KINDS_FROM_12: string[] = KIND_FILES.filter((file) => /^(usecase|agentflow)(-beta)?\b/.test(kindExample(file)));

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

export interface DrawnSummary {
  digest: string;
  hasSvg: boolean;
}

const summarizeDrawn = (drawn: Drawn): DrawnSummary => ({ digest: hashOf(JSON.stringify(drawn)), hasSvg: drawn.svg !== null });

export function keptDrawnByMermaidAlone(page: Page, site: Site, mermaid: string, source: string): Promise<KeptDrawing<Drawn, DrawnSummary>> {
  return keepDrawing({
    page,
    mermaid,
    kind: 'drawn-by-mermaid-alone',
    inputs: source,
    files: ['test/e2e/support/plain-draw.ts', 'test/e2e/support/fixtures.ts'],
    draw: () => drawWithMermaidAlone(page, site, source),
    summarize: summarizeDrawn,
  });
}

export async function expectSameAsKept(kept: KeptDrawing<Drawn, DrawnSummary>, got: Drawn, label: string, drawAgain: () => Promise<Drawn>): Promise<void> {
  if (summarizeDrawn(got).digest === kept.summary.digest) return;
  expect(got, label).toEqual(kept.drawn ?? (await drawAgain()));
}

/** The example with its script lines, and the same example with them removed. */
export function scriptedAndPlain(file: string): { scripted: string; plain: string } {
  const scripted = kindExample(file);
  return { scripted, plain: withoutScript(scripted) };
}

/** Where the script lines go when they are moved out from after the diagram. */
export type ScriptPlace = 'after-the-first-line' | 'between-the-lines';

/**
 * The example with its script lines moved: the same lines in the same order, but put right after the
 * first line (the diagram's type), or one by one in the gaps between the lines of the diagram, from the
 * gap after the first line to the gap before the last. The lines of the diagram themselves stay as they were.
 * The examples have no front matter, no `data` block and no `%%{…}%%` directive, which are where
 * a script line may not go.
 */
export function scriptMoved(file: string, place: ScriptPlace): string {
  const lines = kindExample(file).split('\n');
  const script = lines.filter((l) => /^\s*%%\s*@/.test(l));
  const figure = lines.filter((l) => !/^\s*%%\s*@/.test(l));
  if (script.length === 0 || figure.length < 2) throw new Error(`${file}: nothing to move`);
  if (place === 'after-the-first-line') return [figure[0], ...script, ...figure.slice(1)].join('\n');
  const gaps = figure.length - 1;
  const out = [figure[0]];
  let next = 0;
  for (let gap = 0; gap < gaps; gap++) {
    // How many script lines have been put once this gap is passed: spread over the gaps, all of them by the last.
    const upto = Math.ceil(((gap + 1) * script.length) / gaps);
    while (next < upto) out.push(script[next++]);
    out.push(figure[gap + 1]);
  }
  return out.join('\n');
}

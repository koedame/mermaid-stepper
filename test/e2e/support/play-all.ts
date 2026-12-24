import type { Page } from '@playwright/test';
import { waitForDone, type Site } from './fixtures';
import { scriptPage } from './pages';

/** Plays every step of a drawn diagram to its end; what the page reported, and whether the drawing changed. */
export async function playAll(page: Page, site: Site, source: string) {
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });' }));
  await waitForDone(page);
  return page.evaluate(() => {
    const p = window.mermaidStepper.players[0];
    if (!p) return null;
    const svg = document.querySelector('#d1 svg')!;
    p.goto(0, 0);
    const before = svg.outerHTML;
    const reached: number[] = [];
    let changed = false;
    for (let step = 1; step <= p.state.total; step++) {
      for (const progress of [0, 0.5, 1]) {
        p.goto(step, progress);
        if (svg.outerHTML !== before) changed = true;
      }
      reached.push(p.state.step);
    }
    p.goto(0, 0);
    return { errors: p.errors.map((e) => ({ kind: e.kind, line: e.line, message: e.message })), total: p.state.total, reached, changed };
  });
}

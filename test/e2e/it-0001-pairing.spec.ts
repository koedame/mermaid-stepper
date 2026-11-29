import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { QUEUE, APPROVAL, withLines } from './support/examples';

const SHORT = 'flowchart LR\n  a --> b --> c\n  %% @step First move: a to b\n  %% @do X a -> b\n  %% @step Second\n  %% @do X -> c';
// The wide one has an unknown directive on line 4; its line number shows which source was kept.
const WIDE = 'flowchart LR\n  a --> b --> c\n  %% @option spacing wide\n  %% @nonsense here\n  %% @step Only step\n  %% @do X a -> b';
const PLAIN = 'flowchart LR\n  p --> q';

for (const entry of ['run', 'init'] as const) {
  test(`IT-0001: when a page mixes three different scripted diagrams and one without a script (drawn with ${entry}), each player matches its own source and the kept source is the one before spacing was added`, async ({ page, site }) => {
    const call = entry === 'run' ? 'mermaid.run()' : 'mermaid.init(undefined, ".mermaid")';
    await site.open(scriptPage({
      diagrams: [WIDE, QUEUE, PLAIN, withLines(APPROVAL), SHORT],
      init: { startOnLoad: false },
      script: `${call}.then(() => { window.done = true; });`,
    }));
    await waitForDone(page);
    const read = await page.evaluate(() => ['d1', 'd2', 'd3', 'd4', 'd5'].map((id) => {
      const p = window.mermaidStepper.get(document.getElementById(id));
      return p ? { total: p.state.total, first: (document.querySelector(`#${id} [data-ms-step="1"]`)?.textContent ?? '').replace(/^1/, ''), errors: p.errors.map((e) => [e.kind, e.line]) } : null;
    }));
    expect(read).toEqual([
      { total: 1, first: 'Only step', errors: [['unknown-directive', 4]] },
      { total: 8, first: 'Arrive', errors: [] },
      null,
      { total: 9, first: 'Submit', errors: [] },
      { total: 2, first: 'First move', errors: [] },
    ]);
    // Attaching again from the kept source gives the same line number.
    const again = await page.evaluate(() => {
      const el = document.getElementById('d1') as HTMLElement;
      window.mermaidStepper.get(el)?.destroy();
      return window.mermaidStepper.attach(el)?.errors.map((e) => [e.kind, e.line]);
    });
    expect(again).toEqual([['unknown-directive', 4]]);
  });
}

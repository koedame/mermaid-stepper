import type { Page } from '@playwright/test';
import { test, expect, waitForDone } from './support/fixtures';
import { diagramsHtml, scriptPage } from './support/pages';
import { kindExample } from './support/examples';

/*
 * How parts are hidden: with marks of fixed names on Mermaid's own elements, which stay inside the
 * diagram, come off in the Mermaid view and on removal, and cost time in proportion to the number
 * of parts, for the library's own part of opening a diagram and for each frame of a fade.
 */

const open = async (page: Page, site: { open(html: string): Promise<void> }, sources: string[]) => {
  await site.open(scriptPage({ diagrams: sources, harness: true, init: { startOnLoad: false, maxTextSize: 1_000_000 }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
};

/** Large diagrams that hide many parts from the start and show them again. */
const LARGE: { name: string; source: string; frames: [number, number][] }[] = [
  {
    name: 'a timeline of 300 time points, all hidden and then all shown',
    source: ['timeline', ...Array.from({ length: 300 }, (_, k) => `  ${k} : e`), '  %% @hide #1..', '  %% @step a', '  %% @do show #1..'].join('\n'),
    frames: [[1, 0.2], [1, 1]],
  },
  {
    name: 'a sequence diagram of 300 messages, shown one at a time',
    source: ['sequenceDiagram', '  participant A', '  participant B', ...Array.from({ length: 300 }, (_, k) => `  ${k % 2 ? 'B->>A' : 'A->>B'}: m${k}`), '  %% @hide #2..', ...Array.from({ length: 299 }, (_, k) => `  %% @step s${k + 2}\n  %% @do show #${k + 2}`)].join('\n'),
    frames: [[150, 0.2], [299, 0.2]],
  },
  {
    name: 'a git graph of 300 commits, all but the first hidden and then shown',
    source: ['gitGraph', ...Array.from({ length: 300 }, (_, k) => `  commit id: "c${k}"`), '  %% @hide #2..', '  %% @step a', '  %% @do show #2..'].join('\n'),
    frames: [[1, 0.2], [1, 1]],
  },
];

for (const { name, source, frames } of LARGE) {
  test(`when ${name}, the library opens it within a second, and each frame of a fade takes less than 50 ms`, async ({ page, site }) => {
    await open(page, site, [source]);
    expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
    // The library's own part of opening (Mermaid's drawing is left out), with the style of the page
    // worked out, as the browser must before it shows the picture. The best of three attempts.
    const took = await page.evaluate((src) => {
      const host = document.getElementById('d1') as HTMLElement;
      let best = Infinity;
      for (let k = 0; k < 3; k++) {
        window.mermaidStepper.get(host)?.destroy();
        const t0 = performance.now();
        window.mermaidStepper.attach(host, src);
        void document.documentElement.offsetHeight;
        best = Math.min(best, performance.now() - t0);
      }
      return best;
    }, source);
    test.info().annotations.push({ type: 'opening', description: `${Math.round(took)} ms` });
    expect(took, 'milliseconds to open').toBeLessThan(1000);
    for (const [step, t] of frames) {
      const frame = await page.evaluate(([s, p]) => {
        const player = window.mermaidStepper.players[0]!;
        let best = Infinity;
        for (let k = 0; k < 3; k++) {
          player.goto(s! - 1, 1);
          void document.documentElement.offsetHeight;
          const t0 = performance.now();
          player.goto(s!, p);
          void document.documentElement.offsetHeight;
          best = Math.min(best, performance.now() - t0);
        }
        return best;
      }, [step, t]);
      test.info().annotations.push({ type: `frame at ${step}, ${t}`, description: `${Math.round(frame)} ms` });
      expect(frame, `milliseconds for the frame at step ${step}, ${t}`).toBeLessThan(50);
    }
  });
}

/** Elements of a diagram's drawing (not the overlay) that are hidden. */
const hiddenIn = (page: Page, id: string) => page.evaluate((host) => Array.from(document.querySelectorAll(`#${host} svg *`)).filter((e) => !e.closest('.ms-overlay') && getComputedStyle(e).visibility === 'hidden').length, id);

const SEQ_HIDE = ['sequenceDiagram', '  participant A as Alice', '  participant B as Bob', '  A->>B: hello', '  B-->>A: done', '  %% @step s1', '  %% @do hide B'].join('\n');
const SEQ_PLAIN = ['sequenceDiagram', '  participant A as Alice', '  participant B as Bob', '  A->>B: hello', '  B-->>A: done', '  %% @step s1', '  %% @do focus A'].join('\n');

test('when two diagrams of the same shape are on a page and one hides parts, nothing of the other is hidden', async ({ page, site }) => {
  await open(page, site, [SEQ_HIDE, SEQ_PLAIN]);
  await page.evaluate(() => {
    const [p1, p2] = window.mermaidStepper.players;
    p1!.goto(1, 1);
    p2!.goto(0, 1);
  });
  expect(await hiddenIn(page, 'd1')).toBeGreaterThan(0);
  expect(await hiddenIn(page, 'd2')).toBe(0);
});

test('when two copies of the library are on one page (the script file and the module), their players are numbered apart, and the parts one hides are hidden in its diagram only', async ({ page, site }) => {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>test</title>
<script type="importmap">${JSON.stringify({ imports: { mermaid: '/node_modules/mermaid/dist/mermaid.esm.min.mjs', 'mermaid-stepper': '/dist/index.js', 'mermaid-stepper/mermaid': '/dist/mermaid.js' } })}</script></head><body>
<div id="wrap">${diagramsHtml([SEQ_HIDE, SEQ_HIDE])}</div>
<script src="/node_modules/mermaid/dist/mermaid.min.js"></script>
<script>mermaid.initialize({ startOnLoad: false });</script>
<script src="/dist/mermaid-stepper.min.js"></script>
<script type="module">
  import other from 'mermaid-stepper/mermaid';
  import * as library from 'mermaid-stepper';
  window.other = library;
  other.initialize({ startOnLoad: false });
  await window.mermaid.run({ nodes: [document.getElementById('d1')] });
  await other.run({ nodes: [document.getElementById('d2')] });
  window.done = true;
</script></body></html>`;
  await site.open(html);
  await waitForDone(page);
  const marks = await page.evaluate(() => Array.from(document.querySelectorAll('[data-ms-player]')).map((e) => e.getAttribute('data-ms-player')));
  expect(marks.length).toBe(2);
  expect(new Set(marks).size).toBe(2);
  await page.evaluate(() => {
    window.mermaidStepper.players[0]!.goto(1, 1);
    (window as unknown as { other: typeof window.mermaidStepper }).other.players[0]!.goto(0, 1);
  });
  expect(await hiddenIn(page, 'd1')).toBeGreaterThan(0);
  expect(await hiddenIn(page, 'd2')).toBe(0);
});

test('when parts are hidden and faded, only the elements of that drawing get the marks, with fixed names and values, and they come off in the Mermaid view, in the overview and when the player is destroyed', async ({ page, site }) => {
  const source = ['flowchart LR', '  a["} * { display: none } @import url(x);"] --> b[Two] --> c[Three]', '  %% @hide b', '  %% @step One', '  %% @do show b', '  %% @step Two', '  %% @do hide c'].join('\n');
  await open(page, site, [source, kindExample('timeline')]);
  // Every mark on the page, with whether it is on an element of a drawing (not the overlay) and of which.
  const all = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-ms-hidden], [data-ms-fade]')).map((e) => ({
    drawing: e.closest('svg')?.closest('pre.mermaid')?.id ?? null,
    overlay: !!e.closest('.ms-overlay'),
    hidden: e.getAttribute('data-ms-hidden'),
    fade: e.getAttribute('data-ms-fade'),
  })));
  const marks = async () => (await all()).filter((m) => m.drawing === 'd1').map((m) => ({ inside: !m.overlay, hidden: m.hidden, fade: m.fade }));
  for (const m of await all()) expect(m.drawing === 'd1' || m.drawing === 'd2', 'a mark outside the drawings').toBe(true);
  await page.evaluate(() => window.mermaidStepper.players[0]!.goto(0, 1));
  expect((await marks()).length).toBeGreaterThan(0);
  for (const m of await marks()) expect(m).toEqual({ inside: true, hidden: '', fade: null });
  await page.evaluate(() => window.mermaidStepper.players[0]!.goto(1, 0.1));
  expect((await marks()).some((m) => m.fade === 'in')).toBe(true);
  await page.evaluate(() => window.mermaidStepper.players[0]!.goto(2, 0.6));
  expect((await marks()).some((m) => m.fade === 'out')).toBe(true);
  for (const m of await marks()) {
    expect(m.inside).toBe(true);
    expect(['', null]).toContain(m.hidden);
    expect([null, 'in', 'out']).toContain(m.fade);
  }
  // The text of a label is never written into a rule.
  expect(await page.evaluate(() => Array.from(document.querySelectorAll('#d1 .ms-overlay style')).map((s) => s.textContent ?? '').join('\n'))).not.toContain('@import');
  expect(await page.evaluate(() => getComputedStyle(document.body).display)).toBe('block');
  for (const view of ['mermaid', 'overview'] as const) {
    await page.evaluate((v) => window.mermaidStepper.players[0]!.view(v), view);
    expect(await marks(), view).toEqual([]);
    await page.evaluate(() => window.mermaidStepper.players[0]!.view('anim'));
  }
  await page.evaluate(() => window.mermaidStepper.players[0]!.destroy());
  expect(await marks()).toEqual([]);
  // The other diagram keeps its own.
  expect((await all()).filter((m) => m.drawing === 'd2').length).toBeGreaterThan(0);
});

test('when a part is first lit while its diagram is hidden (in a closed element), its outline is drawn around it once the diagram is shown', async ({ page, site }) => {
  await open(page, site, [kindExample('timeline')]);
  await page.evaluate(() => {
    (document.getElementById('wrap') as HTMLElement).style.display = 'none';
    window.mermaidStepper.players[0]!.goto(1, 1);
  });
  await page.evaluate(() => { (document.getElementById('wrap') as HTMLElement).style.display = ''; });
  await expect.poll(() => page.evaluate(() => window.__T.partsSeen('#d1')['time point:1']!.outlined)).toBe(true);
  const p = await page.evaluate(() => window.__T.partsSeen('#d1')['time point:1']!);
  const far = Math.max(p.box.x0 - p.outline!.x0, p.box.y0 - p.outline!.y0, p.outline!.x1 - p.box.x1, p.outline!.y1 - p.box.y1);
  expect(far).toBeLessThan(12);
  expect(Math.min(p.box.x0 - p.outline!.x0, p.box.y0 - p.outline!.y0, p.outline!.x1 - p.box.x1, p.outline!.y1 - p.box.y1)).toBeGreaterThan(-1);
});

import type { Page } from '@playwright/test';
import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';

/*
 * What a step added with `push` looks like is decided by all the steps there are once it is added,
 * as for the same steps written in the script: where items wait, and how they sit side by side, is
 * worked out again from the whole. So a diagram built one `push` at a time shows, at every step, the
 * picture of the diagram whose script had all the steps from the start, and the picture of a step
 * shown before can change when a later step is added.
 */

const DIAGRAM = ['flowchart LR', '  src[Intake] --> q[Queue] --> w[Worker] --> done[Done]', '  q -. full .-> lost[Turned away]'];
const OPTIONS = ['  %% @option stepMs 200', '  %% @option holdMs 100'];

interface Pushed {
  name: string;
  caption?: string;
  do: string[];
}

/** The steps: four items come to the queue (the queue holds three), one goes through, one is turned away. */
const STEPS: Pushed[] = [
  { name: 'Arrive', caption: 'A joins the queue', do: ['A src -> q'] },
  { name: 'Start', caption: 'the worker starts on A', do: ['A -> w', 'busy w 5 working…'] },
  { name: 'Arrive', caption: 'B comes in and waits', do: ['B src -> q'] },
  { name: 'Arrive', caption: 'C comes in too', do: ['C src -> q'] },
  { name: 'Arrive', caption: 'D fills the queue', do: ['D src -> q'] },
  { name: 'Overflow', caption: 'E is turned away', do: ['E src ~> q -> lost', 'flag q ng', 'E ng'] },
  { name: 'Hand over', caption: 'A is done and B starts', do: ['A -> done', 'A ok', 'B -> w'] },
];

const written = (steps: Pushed[]) => [
  ...DIAGRAM,
  ...OPTIONS,
  ...steps.flatMap((s) => [`  %% @step ${s.name}${s.caption ? `: ${s.caption}` : ''}`, ...s.do.map((l) => `  %% @do ${l}`)]),
].join('\n');

const open = async (page: Page, site: { open(html: string): Promise<void> }, source: string) => {
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false, deterministicIds: true, handDrawnSeed: 1 }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
};

/** The picture each step ends with (step 0 is before the first): what the SVG shows, hidden parts left out; and where the items wait. */
const pictures = (page: Page) => page.evaluate(() => {
  const p = window.mermaidStepper.players[0]!;
  const out: { step: number; svg: string; places: Record<string, string> }[] = [];
  for (let step = 0; step <= p.state.total; step++) {
    p.goto(step, 1);
    const copy = (document.querySelector('#d1 svg') as SVGSVGElement).cloneNode(true) as SVGSVGElement;
    for (const hidden of Array.from(copy.querySelectorAll('.ms-overlay [display="none"]'))) hidden.remove();
    out.push({ step, svg: copy.outerHTML, places: window.__T.itemNodes('#d1') });
  }
  return { out, errors: p.errors.map((e) => e.kind), total: p.state.total };
});

/** Opens the diagram with its first `n` steps by pushing: the first is written, the rest are added one by one. */
const grow = async (page: Page, site: { open(html: string): Promise<void> }, n: number) => {
  await open(page, site, written(STEPS.slice(0, 1)));
  await page.evaluate((steps) => steps.forEach((s) => window.mermaidStepper.players[0]!.push(s)), STEPS.slice(1, n));
  return pictures(page);
};

for (let n = 2; n <= STEPS.length; n++) {
  test(`when a diagram has its first step written and the next ${n - 1} are added one by one with push, every step shows the picture it has when all ${n} are written: where the items wait and the drawing`, async ({ page, site }) => {
    await open(page, site, written(STEPS.slice(0, n)));
    const whole = await pictures(page);
    expect(whole.errors).toEqual([]);
    expect(whole.total).toBe(n);

    const grown = await grow(page, site, n);
    expect(grown.errors).toEqual([]);
    expect(grown.total).toBe(n);
    expect(grown.out.map((s) => s.places), 'where the items wait after each step').toEqual(whole.out.map((s) => s.places));
    for (const s of whole.out) expect(grown.out[s.step]!.svg === s.svg, `the drawing after step ${s.step}`).toBe(true);
  });
}

test('when a step is added with push, a step shown before can look different: the first step does not look as it did before the others were added', async ({ page, site }) => {
  await open(page, site, written(STEPS.slice(0, 1)));
  const alone = await pictures(page);
  const grown = await grow(page, site, STEPS.length);
  expect(grown.out[1]!.svg === alone.out[1]!.svg, 'the drawing after step 1, alone and with all the steps').toBe(false);
});

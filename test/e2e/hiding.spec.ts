import type { Page } from '@playwright/test';
import { test, expect, waitForDone } from './support/fixtures';
import { diagramsHtml, scriptPage } from './support/pages';
import { kindExample } from './support/examples';

/*
 * How parts are hidden: with marks of fixed names on Mermaid's own elements, which stay inside the
 * diagram, come off in the Mermaid view and on removal, and cost work in proportion to the number
 * of parts they change: the same rules however many parts there are, in a frame of a fade no more
 * changes to the drawing with more parts, and times that grow with the parts no faster than they.
 */

const open = async (page: Page, site: { open(html: string): Promise<void> }, sources: string[]) => {
  await site.open(scriptPage({ diagrams: sources, harness: true, init: { startOnLoad: false, maxTextSize: 1_000_000 }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
};

/**
 * Large diagrams that hide many parts from the start and show them again, made with `n` parts: the
 * step to look at in each, and how many parts it shows.
 */
const LARGE: { name: string; source: (n: number) => string; step: (n: number) => number; shows: (n: number) => number }[] = [
  {
    name: 'a timeline whose time points are all hidden and then all shown',
    source: (n) => ['timeline', ...Array.from({ length: n }, (_, k) => `  ${k} : e`), '  %% @hide #1..', '  %% @step a', '  %% @do show #1..'].join('\n'),
    step: () => 1,
    shows: (n) => n,
  },
  {
    name: 'a sequence diagram whose messages are shown one at a time',
    source: (n) => ['sequenceDiagram', '  participant A', '  participant B', ...Array.from({ length: n }, (_, k) => `  ${k % 2 ? 'B->>A' : 'A->>B'}: m${k}`), '  %% @hide #2..', ...Array.from({ length: n - 1 }, (_, k) => `  %% @step s${k + 2}\n  %% @do show #${k + 2}`)].join('\n'),
    step: (n) => n / 2,
    shows: () => 1,
  },
  {
    name: 'a git graph whose commits but the first are hidden and then shown',
    source: (n) => ['gitGraph', ...Array.from({ length: n }, (_, k) => `  commit id: "c${k}"`), '  %% @hide #2..', '  %% @step a', '  %% @do show #2..'].join('\n'),
    step: () => 1,
    shows: (n) => n - 1,
  },
];

/**
 * What one frame costs: the time (the best of `tries`, three unless said), the changes to Mermaid's own elements,
 * all the changes (the overlay's too), the changes to the style of the diagram's svg, and the length
 * of the rules the overlay holds then.
 */
interface Frame { ms: number; writes: number; all: number; svgStyle: number; rules: number }

const frame = (page: Page, host: string, from: [number, number], to: [number, number], tries = 3): Promise<Frame> => page.evaluate(({ host, from, to, tries }) => {
  const el = document.getElementById(host) as HTMLElement;
  const player = window.mermaidStepper.get(el)!;
  const svg = el.querySelector('svg') as SVGSVGElement;
  let ms = Infinity;
  let writes = 0;
  let all = 0;
  let svgStyle = 0;
  for (let k = 0; k < tries; k++) {
    player.goto(from[0], from[1]);
    void document.documentElement.offsetHeight;
    const watch = new MutationObserver(() => {});
    watch.observe(svg, { subtree: true, attributes: true, characterData: true, childList: true });
    const t0 = performance.now();
    player.goto(to[0], to[1]);
    // The style of the page worked out, as the browser must before it shows the frame.
    void document.documentElement.offsetHeight;
    ms = Math.min(ms, performance.now() - t0);
    const records = watch.takeRecords();
    writes = records.filter((r) => {
      const target = r.target instanceof Element ? r.target : r.target.parentElement;
      return !target?.closest('.ms-overlay');
    }).length;
    all = records.length;
    svgStyle = records.filter((r) => r.target === svg && r.attributeName === 'style').length;
    watch.disconnect();
  }
  const rules = Array.from(el.querySelectorAll('.ms-overlay style')).reduce((sum, s) => sum + (s.textContent ?? '').length, 0);
  return { ms, writes, all, svgStyle, rules };
}, { host, from, to, tries });

/** How much more a time is with more parts: a few milliseconds are added to each, so that times too short to measure make no ratio. */
const grows = (many: number, few: number, floor: number) => (many + floor) / (few + floor);

for (const { name, source, step, shows } of LARGE) {
  test(`when ${name}, with 300 parts, what it costs to open and to draw a frame grows with the parts no faster than in proportion to them`, async ({ page, site }) => {
    const [small, large] = [30, 300];
    // The step that shows the parts, a frame in the middle of their fade, and its end.
    const frames = (n: number): [string, [number, number], [number, number]][] => [
      ['the step begins', [step(n) - 1, 1], [step(n), 0.2]],
      ['a frame of the fade', [step(n), 0.2], [step(n), 0.25]],
      ['the step ends', [step(n), 0.25], [step(n), 1]],
    ];
    // Each size on a page of its own: the rules of one diagram cost time in another on the same page.
    const measure = async (n: number) => {
      await open(page, site, [source(n)]);
      expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
      // The library's own part of opening (Mermaid's drawing is left out): its time, and its work, as
      // the number of times it asks the browser where an element is and how large.
      const opened = await page.evaluate((src) => window.__T.attachCost('#d1', src), source(n));
      expect(opened.errors).toEqual([]);
      const costs: Frame[] = [];
      for (const [, from, to] of frames(n)) costs.push(await frame(page, 'd1', from, to));
      return { took: opened.ms, work: opened.work, parts: opened.parts, costs };
    };
    const few = await measure(small);
    const many = await measure(large);
    test.info().annotations.push({ type: 'opening', description: `${Math.round(many.took)} ms and ${many.work} asks for ${many.parts} parts (${Math.round(few.took)} ms and ${few.work} asks for ${few.parts})` });
    // The work for each part is about the same however many parts there are.
    expect(many.work, 'asks of the browser to open').toBeLessThanOrEqual((many.parts / few.parts) * few.work * 1.5 + 50);
    // Ten times the parts may cost at most twenty times as much; rules that name each element cost
    // a hundred times as much. Under a heavy load both sizes are slower alike.
    expect(grows(many.took, few.took, 20), 'how the time to open grows').toBeLessThanOrEqual(2 * (large / small));
    for (const [k, [what]] of frames(large).entries()) {
      const big = many.costs[k] as Frame;
      const small1 = few.costs[k] as Frame;
      test.info().annotations.push({ type: what, description: `${Math.round(big.ms)} ms, ${big.writes} changes, ${big.rules} characters of rules (with ${small} parts: ${Math.round(small1.ms)} ms, ${small1.writes} changes, ${small1.rules} characters)` });
      // The rules are the same however many parts are hidden: no rule names the elements one by one.
      expect(big.rules, `${what}: the length of the rules`).toBe(small1.rules);
      // A frame in the middle of a fade changes nothing more with more parts; a step changes the
      // elements of the parts it shows or hides, and no more.
      if (what === 'a frame of the fade') expect(big.writes, `${what}: the changes to the drawing`).toBe(small1.writes);
      else expect(big.writes, `${what}: the changes to the drawing`).toBeLessThanOrEqual((shows(large) / shows(small)) * small1.writes + 10);
      expect(grows(big.ms, small1.ms, 10), `${what}: how the time grows`).toBeLessThanOrEqual(2 * (large / small));
    }
  });
}

/** Elements of a diagram's drawing (not the overlay) that are hidden. */
const hiddenIn = (page: Page, id: string) => page.evaluate((host) => Array.from(document.querySelectorAll(`#${host} svg *`)).filter((e) => !e.closest('.ms-overlay') && getComputedStyle(e).visibility === 'hidden').length, id);

const SEQ_HIDE = ['sequenceDiagram', '  participant A as Alice', '  participant B as Bob', '  A->>B: hello', '  B-->>A: done', '  %% @step s1', '  %% @do hide B'].join('\n');
const SEQ_PLAIN = ['sequenceDiagram', '  participant A as Alice', '  participant B as Bob', '  A->>B: hello', '  B-->>A: done', '  %% @step s1', '  %% @do focus A'].join('\n');

test('when thousands of parts fade in, and then are all lit, a frame between two that changes how far they have faded, or nothing, writes no more than with a few hundred and costs no more than in proportion to the parts', async ({ page, site }) => {
  test.setTimeout(240_000);
  const [small, large] = [500, 4000];
  const source = (n: number) => ['pie', ...Array.from({ length: n }, (_, k) => `  "s${k}" : 1`), '  %% @hide #1..', '  %% @step in', '  %% @do show #1..', '  %% @step lit', '  %% @do focus #1..'].join('\n');
  // A frame in the middle of the fade, and one of the step that lights them all, after its outlines
  // are drawn, with how many times the time may grow and the milliseconds added to each time before
  // it is compared. Every frame goes through each part to see that it needs no change, and in the
  // fade the browser also works out the style of each element that fades again: so both may grow in
  // proportion to the parts (8 times for these sizes: the lit step measures 6 times alone), and
  // twice that under a load, which lengthens both sizes alike; a time that grows with the square of
  // the parts (64 times) is well over it. The lit step's times are a few milliseconds, so it adds
  // little to them: a larger floor would hide the growth that is there.
  const frames: [string, [number, number], [number, number], number, number][] = [
    ['a frame of the fade', [1, 0.1], [1, 0.2], 2 * (large / small), 10],
    ['a frame of the lit step', [2, 0.35], [2, 0.45], 2 * (large / small), 2],
  ];
  const measure = async (n: number) => {
    await open(page, site, [source(n)]);
    expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
    await page.evaluate(() => window.mermaidStepper.get(document.getElementById('d1')!)!.goto(2, 1));
    const costs: Frame[] = [];
    // The best of seven tries: a frame of a few milliseconds is easily lengthened by other work on the machine.
    for (const [, from, to] of frames) costs.push(await frame(page, 'd1', from, to, 7));
    return costs;
  };
  const few = await measure(small);
  const many = await measure(large);
  for (const [k, [what]] of frames.entries()) {
    const big = many[k] as Frame;
    const little = few[k] as Frame;
    test.info().annotations.push({ type: what, description: `${big.ms.toFixed(1)} ms, ${big.all} changes with ${large} parts (${little.ms.toFixed(1)} ms, ${little.all} changes with ${small})` });
  }
  for (const [k, [what, , , limit, floor]] of frames.entries()) {
    const big = many[k] as Frame;
    const little = few[k] as Frame;
    expect(big.all, `${what}: the changes, the overlay's too`).toBe(little.all);
    expect(big.svgStyle, `${what}: the changes to the style of the diagram's svg`).toBe(0);
    expect(grows(big.ms, little.ms, floor), `${what}: how the time grows`).toBeLessThanOrEqual(limit);
  }
});

test('when a step hides a part and the next shows it again, frame by frame in order its shape and its text stay, fade out and are hidden, then fade in and stay, as the browser draws them', async ({ page, site }) => {
  const source = ['pie', '  "s1" : 3', '  "s2" : 2', '  "s3" : 1', '  %% @step out', '  %% @do hide "s1"', '  %% @step in', '  %% @do show "s1"'].join('\n');
  await open(page, site, [source]);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  const frames: [number, number][] = [[1, 0], [1, 0.2], [1, 0.6], [1, 0.8], [1, 1], [2, 0], [2, 0.1], [2, 0.4], [2, 1]];
  const seen = await page.evaluate((frames) => {
    const host = document.getElementById('d1')!;
    const player = window.mermaidStepper.get(host)!;
    const svg = host.querySelector('svg') as SVGSVGElement;
    const slice = window.__T.readDiagram(svg)!.parts.find((p) => p.text === 's1')!.element;
    const opacity = (el: Element) => {
      let o = 1;
      for (let e: Element | null = el; e && e !== svg; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
      return o;
    };
    // How the browser draws an element: hidden, faded (seen, but less than as Mermaid drew it), or shown.
    const drawn = opacity(slice);
    const how = (el: Element) => {
      if (getComputedStyle(el).visibility !== 'visible') return 'hidden';
      const o = opacity(el);
      return o <= 0 ? 'hidden' : o < drawn - 1e-6 ? 'faded' : 'shown';
    };
    return frames.map(([step, t]) => {
      player.goto(step, t);
      return `${step} ${t}: ${how(slice)} ${window.__T.drawnTexts(host)['s1']}`;
    });
  }, frames);
  expect(seen).toEqual([
    '1 0: shown shown',
    '1 0.2: shown shown',
    '1 0.6: faded faded',
    '1 0.8: hidden hidden',
    '1 1: hidden hidden',
    '2 0: hidden hidden',
    '2 0.1: faded faded',
    '2 0.4: shown shown',
    '2 1: shown shown',
  ]);
});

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

test('when two copies of the library light bands and numbered messages on one page, every mask they draw outlines with has an id of its own', async ({ page, site }) => {
  const numbered = ['sequenceDiagram', '  autonumber', '  A->>B: one', '  B->>A: two', '  %% @step s', '  %% @do focus #1..'].join('\n');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>test</title>
<script type="importmap">${JSON.stringify({ imports: { mermaid: '/node_modules/mermaid/dist/mermaid.esm.min.mjs', 'mermaid-stepper': '/dist/index.js', 'mermaid-stepper/mermaid': '/dist/mermaid.js' } })}</script></head><body>
<div id="wrap">${diagramsHtml([kindExample('sankey'), kindExample('sankey'), numbered, numbered])}</div>
<script src="/node_modules/mermaid/dist/mermaid.min.js"></script>
<script>mermaid.initialize({ startOnLoad: false });</script>
<script src="/dist/mermaid-stepper.min.js"></script>
<script type="module">
  import other from 'mermaid-stepper/mermaid';
  import * as library from 'mermaid-stepper';
  window.other = library;
  other.initialize({ startOnLoad: false });
  await window.mermaid.run({ nodes: [document.getElementById('d1'), document.getElementById('d3')] });
  await other.run({ nodes: [document.getElementById('d2'), document.getElementById('d4')] });
  window.done = true;
</script></body></html>`;
  await site.open(html);
  await waitForDone(page);
  const ids = await page.evaluate(() => {
    for (const p of [...window.mermaidStepper.players, ...(window as unknown as { other: typeof window.mermaidStepper }).other.players]) p.goto(1);
    return Array.from(document.querySelectorAll('.ms-overlay mask')).map((m) => m.id);
  });
  expect(ids.length).toBeGreaterThan(4);
  expect(new Set(ids).size).toBe(ids.length);
});

test('when parts are hidden and faded, only the elements of that drawing get the marks, of fixed names and of one value made at random for the drawing, and they come off in the Mermaid view, in the overview and when the player is destroyed', async ({ page, site }) => {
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
  const value = (await marks())[0]!.hidden as string;
  expect(value).toMatch(/^[0-9a-f]{16}$/);
  for (const m of await marks()) expect(m).toEqual({ inside: true, hidden: value, fade: null });
  // The other drawing has a value of its own.
  expect((await all()).filter((m) => m.drawing === 'd2').every((m) => m.hidden !== value && m.fade?.startsWith(value) !== true)).toBe(true);
  await page.evaluate(() => window.mermaidStepper.players[0]!.goto(1, 0.1));
  expect((await marks()).some((m) => m.fade === `${value}-in`)).toBe(true);
  await page.evaluate(() => window.mermaidStepper.players[0]!.goto(2, 0.6));
  expect((await marks()).some((m) => m.fade === `${value}-out`)).toBe(true);
  for (const m of await marks()) {
    expect(m.inside).toBe(true);
    expect([value, null]).toContain(m.hidden);
    expect([null, `${value}-in`, `${value}-out`]).toContain(m.fade);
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

test('when the page or the label of a diagram has elements with the attributes the library hides and fades by, they are not hidden or faded, in that diagram or another', async ({ page, site }) => {
  const hides = ['flowchart LR', '  a[A] --> b[B]', '  p["<span data-ms-hidden>planted</span> here"] --> q["<span data-ms-fade=\'out\'>faded</span> too"]', '  %% @hide b', '  %% @step One', '  %% @do show b', '  %% @step Two', '  %% @do hide b'].join('\n');
  const plain = ['flowchart LR', '  x["<span data-ms-hidden>other</span> rest"] --> y'].join('\n');
  await site.open(scriptPage({
    diagrams: [hides, plain],
    before: '<div id="host" data-ms-hidden>HOST</div><p id="faded" data-ms-fade="out" style="--ms-fade-out: 0">PAGE</p>',
    harness: true,
    init: { startOnLoad: false },
    script: 'mermaid.run().then(() => { window.done = true; });',
  }));
  await waitForDone(page);
  const states = () => page.evaluate(() => {
    const state = (e: Element | null) => (e ? `${getComputedStyle(e).visibility} ${getComputedStyle(e).opacity}` : 'missing');
    const label = (host: string, text: string) => Array.from(document.querySelectorAll(`#${host} svg span`)).find((s) => s.textContent === text) ?? null;
    return { host: state(document.getElementById('host')), page: state(document.getElementById('faded')), planted: state(label('d1', 'planted')), faded: state(label('d1', 'faded')), other: state(label('d2', 'other')) };
  });
  const seen = { host: 'visible 1', page: 'visible 1', planted: 'visible 1', faded: 'visible 1', other: 'visible 1' };
  // Before the start, while a part fades in, once it is shown, and while it fades out.
  for (const [step, t] of [[0, 1], [1, 0.1], [1, 1], [2, 0.6]] as const) {
    await page.evaluate(([s, p]) => window.mermaidStepper.players[0]!.goto(s!, p), [step, t]);
    expect(await states(), `step ${step} at ${t}`).toEqual(seen);
  }
  // The hidden part is hidden, as before.
  await page.evaluate(() => window.mermaidStepper.players[0]!.goto(0, 1));
  expect(await hiddenIn(page, 'd1')).toBeGreaterThan(0);
  // Even an element of the page given the very value the diagram is marked with is not hidden: the rules act inside the player's svg only.
  expect(await page.evaluate(() => {
    const value = document.querySelector('#d1 svg [data-ms-hidden]')!.getAttribute('data-ms-hidden')!;
    const host = document.getElementById('host')!;
    host.setAttribute('data-ms-hidden', value);
    return getComputedStyle(host).visibility;
  })).toBe('visible');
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

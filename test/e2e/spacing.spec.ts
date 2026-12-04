import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { PAIR, kindExample, withOptions } from './support/examples';

/** The gap between the first two nodes along the flow of a left-to-right diagram. */
function gap(nodes: Record<string, { x0: number; x1: number }>, a: string, b: string): number {
  return (nodes[b]?.x0 ?? 0) - (nodes[a]?.x1 ?? 0);
}

for (const [name, source] of PAIR) {
  test(`when only some diagrams write "spacing wide" (${name}), only they get wider gaps, the diagrams before and after them and the page's Mermaid config are unchanged, and a front matter title still shows`, async ({ page, site }) => {
    const [first, second] = name.startsWith('queue') ? ['src', 'q'] : ['draft', 'mgr'];
    const wide = withOptions(source, 'spacing wide');
    const titled = `---\ntitle: Front matter title\n---\n${wide}`;
    const capture = async (addOn: AddOn) => {
      await site.open(scriptPage({
        diagrams: [source, wide, titled, source],
        addOn,
        harness: true,
        init: { startOnLoad: false },
        // The page's own config is what initialize set (the site config). Mermaid keeps the
        // directives of the diagram it drew last in getConfig() until it draws the next one.
        script: 'window.configBefore = JSON.stringify(mermaid.mermaidAPI.getSiteConfig()); mermaid.run().then(() => { window.done = true; });',
      }));
      await waitForDone(page);
      return page.evaluate(() => ({
        nodes: ['#d1', '#d2', '#d3', '#d4'].map((s) => window.__T.nodes(s)),
        configBefore: window.configBefore,
        configAfter: JSON.stringify(window.mermaid.mermaidAPI.getSiteConfig()),
        title: document.querySelector('#d3 svg')?.textContent?.includes('Front matter title'),
      }));
    };
    const without = await capture('none');
    const withLib = await capture('sync');
    for (const k of [0, 3]) {
      for (const [id, box] of Object.entries(without.nodes[k] ?? {})) {
        const other = withLib.nodes[k]?.[id];
        expect(other, `diagram ${k + 1}: ${id}`).toBeDefined();
        for (const c of ['x0', 'y0', 'x1', 'y1'] as const) expect(Math.abs((other?.[c] ?? NaN) - box[c]), `diagram ${k + 1}: ${id}.${c}`).toBeLessThan(0.01);
      }
    }
    const plainGap = gap(withLib.nodes[0] ?? {}, first, second);
    expect(gap(withLib.nodes[1] ?? {}, first, second)).toBeGreaterThan(plainGap);
    expect(gap(withLib.nodes[2] ?? {}, first, second)).toBeGreaterThan(plainGap);
    expect(withLib.title).toBe(true);
    expect(withLib.configAfter).toBe(withLib.configBefore);
    expect(withLib.configBefore).toBe(without.configBefore);
  });
}

test('when the page draws on load without ever calling initialize, a "spacing wide" diagram is still drawn and animated', async ({ page, site }) => {
  const wide = withOptions(PAIR[0]?.[1] as string, 'spacing wide');
  await site.open(scriptPage({ diagrams: [wide, PAIR[1]?.[1] as string] }));
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.mermaid')).every((e) => e.getAttribute('data-processed')));
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(2);
  expect(await page.locator('#d1 [data-ms-part="stage"] > svg').count()).toBe(1);
});

test('when a "spacing wide" diagram and another diagram with its own spacing directive are rendered at the same time, the other diagram is laid out as without the add-on', async ({ page, site }) => {
  const other = '%%{init: {"layout": "dagre", "flowchart": {"nodeSpacing": 300, "rankSpacing": 300}}}%%\nflowchart LR\n  a --> b';
  const wide = withOptions(PAIR[0]?.[1] as string, 'spacing wide');
  const gapOf = async (addOn: 'none' | 'sync') => {
    await site.open(scriptPage({
      diagrams: [],
      addOn,
      harness: true,
      before: '<div id="w"></div><div id="o"></div>',
      init: { startOnLoad: false },
      script: `
        Promise.all([mermaid.render('wide1', ${JSON.stringify(wide)}), mermaid.render('other1', ${JSON.stringify(other)})]).then(([w, o]) => {
          document.getElementById('w').innerHTML = w.svg;
          document.getElementById('o').innerHTML = o.svg;
          window.done = true;
        });`,
    }));
    await waitForDone(page);
    return page.evaluate(() => { const n = window.__T.nodes('#o'); return n['b']!.x0 - n['a']!.x1; });
  };
  expect(await gapOf('sync')).toBeCloseTo(await gapOf('none'), 1);
});

const [, QUEUE_SOURCE] = PAIR[0] as [string, string];

for (const [what, replace] of [
  ['has no registerExternalDiagrams', 'mermaid.registerExternalDiagrams = undefined;'],
  ['cannot register its diagram types', 'mermaid.registerExternalDiagrams = () => Promise.reject(new Error("cannot register (test)"));'],
] as const) {
  test(`when Mermaid ${what}, a diagram that writes "spacing wide" is drawn with Mermaid's own spacing, stays animated, and lists one bad-value mistake on that line`, async ({ page, site }) => {
    const wide = withOptions(QUEUE_SOURCE, 'spacing wide');
    const capture = async (addOn: AddOn, source: string) => {
      await site.open(scriptPage({
        diagrams: [source],
        addOn,
        harness: true,
        init: { startOnLoad: false },
        script: `${replace} mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });`,
      }));
      await waitForDone(page);
      return page.evaluate(() => ({ failure: window.failure ?? null, nodes: window.__T.nodes('#d1') }));
    };
    const plain = await capture('none', QUEUE_SOURCE);
    const withLib = await capture('sync', wide);
    expect(withLib.failure).toBeNull();
    for (const [id, box] of Object.entries(plain.nodes)) {
      for (const c of ['x0', 'y0', 'x1', 'y1'] as const) expect(Math.abs((withLib.nodes[id]?.[c] ?? NaN) - box[c]), `${id}.${c}`).toBeLessThan(0.01);
    }
    expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
    expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line]))).toEqual([['bad-value', 2]]);
    site.expectProblems(what.startsWith('cannot') ? [expect.stringMatching(/^warning: mermaid-stepper: Mermaid could not register its diagram types/)] : []);
  });
}

test('when a second run reaches a "spacing wide" diagram before Mermaid has drawn it, the source and the line numbers it reports are still those written', async ({ page, site }) => {
  const wide = `${withOptions(QUEUE_SOURCE, 'spacing wide')}\n  %% @do A -> nowhere`;
  const lines = wide.split('\n').length;
  await site.open(scriptPage({
    diagrams: [QUEUE_SOURCE, wide],
    harness: true,
    init: { startOnLoad: false },
    // Mermaid draws the elements one after the other. When the first run has drawn d1, a second run
    // is started for d2, and the first run waits (in its callback) until the second has drawn d2:
    // so the second run reads d2's text while the first has changed it for the spacing.
    script: `
      const d2 = () => document.getElementById('d2');
      window.firstRun = [];
      let again = null;
      const drawn = () => new Promise((resolve) => {
        const t0 = performance.now();
        const tick = () => (d2().querySelector('svg') || performance.now() - t0 > 10000 ? resolve() : setTimeout(tick, 10));
        tick();
      });
      mermaid.run({ querySelector: '.mermaid', postRenderCallback: (id) => {
        window.firstRun.push(id);
        if (again) return undefined;
        again = mermaid.run({ nodes: [d2()] });
        return drawn();
      } }).then(() => again).then(() => { window.done = true; });`,
  }));
  await waitForDone(page);
  expect(await page.evaluate(() => (window.firstRun as string[]).length), 'the first run drew only d1').toBe(1);
  expect(await page.evaluate(() => window.__T.shownErrors('d2').map((e) => [e.kind, e.line]))).toEqual([['unknown-node', lines]]);
  expect(await page.evaluate(() => window.mermaidStepper.get(document.getElementById('d2'))?.state.total)).toBeGreaterThan(0);
});

// The types where `spacing wide` changes nothing: the diagram keeps Mermaid's spacing, with no mistake for the option (the diagrams that follow an order, such as a Gantt chart, a user journey, a timeline, a git graph and a kanban board, too).
const KEEP_SPACING = ['pie', 'xychart', 'quadrant', 'radar', 'packet', 'venn', 'sankey', 'treemap', 'cynefin', 'mindmap', 'treeview', 'ishikawa', 'architecture', 'c4', 'eventmodeling', 'wardley', 'sequence', 'sequence-login', 'sequence-alt', 'gantt', 'journey', 'timeline', 'gitgraph', 'kanban'];

for (const file of KEEP_SPACING) {
  test(`when the ${file} example writes "spacing wide", it is drawn as without the option (the same SVG, drawn with fixed IDs), no mistake is listed and the diagram is animated`, async ({ page, site }) => {
    const source = kindExample(file);
    const draw = async (text: string) => {
      await site.open(scriptPage({
        diagrams: [text],
        harness: true,
        init: { startOnLoad: false, deterministicIds: true },
        script: 'mermaid.run().then(() => { window.done = true; });',
      }));
      await waitForDone(page);
      return page.evaluate(() => ({
        // The marks the player puts on the parts carry a name (16 hexadecimal digits) made from the source it was given, which differs by the option line; the icons of an architecture diagram get a new random ID each time Mermaid draws, with the option or without it.
        svg: document.querySelector('#d1 [data-ms-part="stage"] > svg')?.outerHTML.replace(/\b[0-9a-f]{16}(-(in|out))?\b/g, 'name$1').replace(/IconifyId[0-9a-f]+/g, 'IconifyId') ?? null,
        shown: window.__T.shownErrors('d1'),
        errors: window.mermaidStepper.players[0]?.errors ?? null,
        players: window.mermaidStepper.players.length,
        controls: document.querySelectorAll('#d1 [data-ms-part="next"]').length,
      }));
    };
    const without = await draw(source);
    const wide = await draw(withOptions(source, 'spacing wide'));
    expect(without.svg, `${file} is drawn`).not.toBeNull();
    expect(wide.svg).toBe(without.svg);
    expect(wide.shown).toEqual([]);
    expect(wide.errors).toEqual([]);
    expect(wide.players).toBe(1);
    expect(wide.controls).toBe(1);
    expect(site.problems).toEqual([]);
  });
}

import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { PAIR } from './support/examples';

/** The gap between the first two nodes along the flow of a left-to-right diagram. */
function gap(nodes: Record<string, { x0: number; x1: number }>, a: string, b: string): number {
  return (nodes[b]?.x0 ?? 0) - (nodes[a]?.x1 ?? 0);
}

for (const [name, source] of PAIR) {
  test(`IT-0002: when only some diagrams write "spacing wide" (${name}), only they get wider gaps, the diagrams before and after them and the page's Mermaid config are unchanged, and a front matter title still shows`, async ({ page, site }) => {
    const [first, second] = name.startsWith('queue') ? ['src', 'q'] : ['draft', 'mgr'];
    const wide = source.replace(/\n/, '\n  %% @option spacing wide\n');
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

test('IT-0002: when the page draws on load without ever calling initialize, a "spacing wide" diagram is still drawn and animated', async ({ page, site }) => {
  const wide = (PAIR[0]?.[1] as string).replace(/\n/, '\n  %% @option spacing wide\n');
  await site.open(scriptPage({ diagrams: [wide, PAIR[1]?.[1] as string] }));
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.mermaid')).every((e) => e.getAttribute('data-processed')));
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(2);
  expect(await page.locator('#d1 [data-ms-part="stage"] > svg').count()).toBe(1);
});

test('IT-0002: when a "spacing wide" diagram and another diagram with its own spacing directive are rendered at the same time, the other diagram is laid out as without the add-on', async ({ page, site }) => {
  const other = '%%{init: {"layout": "dagre", "flowchart": {"nodeSpacing": 300, "rankSpacing": 300}}}%%\nflowchart LR\n  a --> b';
  const wide = (PAIR[0]?.[1] as string).replace(/\n/, '\n  %% @option spacing wide\n');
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

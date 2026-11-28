import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { PAIR } from './support/examples';

/** The gap between the first two nodes along the flow of a left-to-right diagram. */
function gap(nodes: Record<string, { x0: number; x1: number }>, a: string, b: string): number {
  return (nodes[b]?.x0 ?? 0) - (nodes[a]?.x1 ?? 0);
}

for (const [name, source] of PAIR) {
  test(`IT-0002: when only some diagrams write "spacing wide" (${name}), only they get wider gaps, the others and the Mermaid config are unchanged, and a front matter title still shows`, async ({ page, site }) => {
    const [first, second] = name.startsWith('queue') ? ['src', 'q'] : ['draft', 'mgr'];
    const wide = source.replace(/\n/, '\n  %% @option spacing wide\n');
    const titled = `---\ntitle: Front matter title\n---\n${wide}`;
    const capture = async (addOn: AddOn) => {
      await site.open(scriptPage({
        diagrams: [source, wide, titled],
        addOn,
        harness: true,
        init: { startOnLoad: false },
        script: 'window.configBefore = JSON.stringify(mermaid.mermaidAPI.getConfig()); mermaid.run().then(() => { window.done = true; });',
      }));
      await waitForDone(page);
      return page.evaluate(() => ({
        nodes: ['#d1', '#d2', '#d3'].map((s) => window.__T.nodes(s)),
        configBefore: window.configBefore,
        configAfter: JSON.stringify(window.mermaid.mermaidAPI.getConfig()),
        title: document.querySelector('#d3 svg')?.textContent?.includes('Front matter title'),
      }));
    };
    const without = await capture('none');
    const withLib = await capture('sync');
    for (const [id, box] of Object.entries(without.nodes[0] ?? {})) {
      const other = withLib.nodes[0]?.[id];
      expect(other, id).toBeDefined();
      for (const k of ['x0', 'y0', 'x1', 'y1'] as const) expect(Math.abs((other?.[k] ?? NaN) - box[k]), `${id}.${k}`).toBeLessThan(0.01);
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

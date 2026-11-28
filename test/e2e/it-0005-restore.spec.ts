import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

for (const [name, source] of PAIR) {
  test(`IT-0005: when one of two scripted diagrams (${name}) is played to the end, shown in the Mermaid view and destroyed, the other is untouched and the SVG returns to how Mermaid drew it`, async ({ page, site }) => {
    const open = async (addOn: 'none' | 'sync') => {
      await site.open(scriptPage({
        diagrams: [source, source],
        addOn,
        harness: true,
        init: { startOnLoad: false, deterministicIds: true },
        script: 'mermaid.run().then(() => { window.done = true; });',
      }));
      await waitForDone(page);
    };
    const look = () => page.evaluate(() => {
      const svg = document.querySelector('#d1 svg') as SVGSVGElement;
      return {
        edges: Array.from(svg.querySelectorAll('.edgePaths path, path[data-edge="true"]')).map((p) => { const c = getComputedStyle(p); return [c.stroke, c.strokeWidth]; }),
        nodes: window.__T.nodes('#d1'),
      };
    });
    await open('none');
    const drawn = await page.evaluate(() => (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML);
    const plain = await look();
    expect(plain.edges.length, 'edges found').toBeGreaterThan(0);

    await open('sync');
    await page.evaluate(() => { const [a] = window.mermaidStepper.players; a!.goto(a!.state.total); });
    expect(await page.evaluate(() => window.mermaidStepper.players[1]!.state)).toMatchObject({ step: 0, t: 1 });
    await page.evaluate(() => window.mermaidStepper.players[0]!.view('mermaid'));
    const now = await look();
    expect(now.edges).toEqual(plain.edges);
    for (const [id, box] of Object.entries(plain.nodes)) {
      for (const k of ['x0', 'y0', 'x1', 'y1'] as const) expect(Math.abs((now.nodes[id]?.[k] ?? NaN) - box[k]), `${id}.${k}`).toBeLessThan(0.01);
    }
    expect(await page.locator('#d1 .ms-overlay').evaluate((g) => getComputedStyle(g).display)).toBe('none');
    await page.evaluate(() => window.mermaidStepper.players[0]!.destroy());
    expect(await page.evaluate(() => (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML)).toBe(drawn);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
  });
}

for (const [name, source] of PAIR) {
  test(`IT-0005: when the page takes the element of a scripted diagram (${name}) out of the page and puts it back later, the diagram is still drawn and gets its controls again`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source, 'flowchart LR\n  p --> q'], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    const nodes = await page.evaluate(() => document.querySelectorAll('#d1 g.node').length);
    await page.evaluate(async () => {
      const host = document.getElementById('d1') as HTMLElement;
      const place = { parent: host.parentNode as Node, next: host.nextSibling };
      host.remove();
      // Something else on the page changes while the diagram is out (a lookup, another removal).
      await new Promise((r) => setTimeout(r, 50));
      window.mermaidStepper.get('nothing');
      document.getElementById('d2')?.remove();
      await new Promise((r) => setTimeout(r, 50));
      place.parent.insertBefore(host, place.next);
    });
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('#d1 [data-ms-part="next"]').length)).toBe(1);
    expect(await page.evaluate(() => document.querySelectorAll('#d1 g.node').length)).toBe(nodes);
    expect(await page.evaluate(() => document.querySelectorAll('#d1 svg[id]').length)).toBe(1);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
    await page.locator('#d1 [data-ms-part="next"]').click();
    expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.step)).toBe(1);
    expect(site.problems).toEqual([]);
  });
}

test('IT-0005: when a destroyed diagram is taken out of the page and put back, it stays as Mermaid drew it', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [PAIR[0]![1]], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  await page.evaluate(async () => {
    window.mermaidStepper.players[0]!.destroy();
    const host = document.getElementById('d1') as HTMLElement;
    const wrap = host.parentNode as Node;
    host.remove();
    await new Promise((r) => setTimeout(r, 50));
    wrap.appendChild(host);
    await new Promise((r) => setTimeout(r, 50));
  });
  expect(await page.evaluate(() => document.querySelectorAll('#d1 [data-ms-part]').length)).toBe(0);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
});

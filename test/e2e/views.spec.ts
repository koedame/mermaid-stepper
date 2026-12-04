import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR, SHAPES } from './support/examples';

for (const [name, source] of SHAPES) {
  test(`when the view switches from the animated diagram at step 2 to Mermaid and back (${name}), nodes keep their place and size, the overlay and playback controls are off, edges look as drawn, and step 2 comes back`, { tag: '@engines' }, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source] }));
    await waitForDiagrams(page);
    const edgeLooks = () => page.evaluate(() => Array.from(document.querySelectorAll('#d1 .edgePaths path, #d1 path[data-edge="true"]')).map((p) => { const c = getComputedStyle(p); return [c.stroke, c.strokeWidth, c.markerEnd]; }));
    // Centre and size on screen. A lit node has a thicker outline, which some browsers count in its box.
    const nodeRects = () => page.evaluate(() => Array.from(document.querySelectorAll('#d1 g.node')).map((n) => { const r = n.getBoundingClientRect(); return { id: n.id, cx: r.x + r.width / 2, cy: r.y + r.height / 2, w: r.width, h: r.height }; }));
    const same = (a: Awaited<ReturnType<typeof nodeRects>>, b: Awaited<ReturnType<typeof nodeRects>>) => {
      expect(a.map((n) => n.id)).toEqual(b.map((n) => n.id));
      a.forEach((n, i) => {
        const m = b[i]!;
        expect(Math.abs(n.cx - m.cx), `${n.id} centre x`).toBeLessThan(0.01);
        expect(Math.abs(n.cy - m.cy), `${n.id} centre y`).toBeLessThan(0.01);
        expect(Math.abs(n.w - m.w), `${n.id} width`).toBeLessThanOrEqual(2);
        expect(Math.abs(n.h - m.h), `${n.id} height`).toBeLessThanOrEqual(2);
      });
    };
    const asDrawn = await edgeLooks();
    expect(asDrawn.length, 'edges found').toBeGreaterThan(0);
    await page.evaluate(() => window.mermaidStepper.players[0]!.goto(2));
    const animated = await nodeRects();
    await page.locator('#d1 [data-ms-view="mermaid"]').click();
    same(await nodeRects(), animated);
    expect(await page.locator('#d1 .ms-overlay').evaluate((g) => getComputedStyle(g).display)).toBe('none');
    for (const part of ['next', 'prev', 'play']) await expect(page.locator(`#d1 [data-ms-part="${part}"]`)).toBeDisabled();
    expect(await edgeLooks()).toEqual(asDrawn);
    await page.locator('#d1 [data-ms-view="anim"]').click();
    expect(await page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 2, t: 1, view: 'anim' });
    expect(await page.locator('#d1 .ms-overlay').evaluate((g) => getComputedStyle(g).display)).not.toBe('none');
  });
}

/** Stroke widths of the shapes of every node in a diagram. */
const nodeStrokes = (page: import('@playwright/test').Page, id: string) => page.evaluate((host) => Array.from(document.querySelectorAll(`#${host} g.node`)).map((n) => getComputedStyle(n.querySelector('rect, polygon, circle, path') as Element).strokeWidth), id);

test('when the page shows one drawing in two places (so two SVGs share their ids) and attaches to both, stepping one lights nodes in that one only', async ({ page, site }) => {
  const [, source] = PAIR[0] as [string, string];
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="d1"></div><div id="d2"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        const source = ${JSON.stringify(source)};
        const { svg } = await mermaid.render('twice', source);
        for (const id of ['d1', 'd2']) document.getElementById(id).innerHTML = svg;
        await new Promise((r) => setTimeout(r, 50));
        for (const id of ['d1', 'd2']) mermaidStepper.attach(document.getElementById(id), source);
        window.done = true;
      })();`,
  }));
  await page.waitForFunction(() => window.done === true);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(2);
  const before = await nodeStrokes(page, 'd2');
  await page.evaluate(() => window.mermaidStepper.get(document.getElementById('d1'))!.goto(2));
  expect(await nodeStrokes(page, 'd2')).toEqual(before);
  expect(await nodeStrokes(page, 'd1')).not.toEqual(before);
});

for (const [what, strip] of [
  ['its edges have no ids', "for (const p of svg.querySelectorAll('.edgePaths path, path[data-edge]')) p.removeAttribute('id');"],
] as const) {
  test(`when ${what}, a moving item still shows the way it takes, and it moves along the edge (which bends round b), as it does when the edges have ids, not in a straight line from a to c`, async ({ page, site }) => {
    const source = 'flowchart LR\n  a --> b --> c\n  a --> c\n  %% @step one\n  %% @do X a -> c';
    await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await page.waitForFunction(() => window.done === true);
    const shown = await page.evaluate(([src, code]) => {
      const host = document.getElementById('d1') as HTMLElement;
      const svg = host.querySelector('svg') as SVGSVGElement;
      const T = window.__T;
      const TIMES = [0.25, 0.5, 0.75];
      /** Where the item is at some moments of the step, and how far from the edge and from the straight line between the nodes. */
      const travel = () => {
        window.mermaidStepper.get(host)?.destroy();
        const player = window.mermaidStepper.attach(host, src)!;
        const edge = T.edges('#d1').find((e) => e.from === 'a' && e.to === 'c')!;
        const boxes = T.nodes('#d1');
        // The item rests above its node and keeps that height while it travels.
        player.goto(1, 1);
        const rise = T.items('#d1')['X']!.y - (boxes['c']!.y0 + boxes['c']!.y1) / 2;
        const way = TIMES.map((t) => {
          player.goto(1, t);
          const it = T.items('#d1')['X']!;
          return { x: it.x, y: it.y, onEdge: T.routeDistance([it.x, it.y], rise, boxes['a']!, boxes['c']!, edge.points), onLine: T.routeDistance([it.x, it.y], rise, boxes['a']!, boxes['c']!, []) };
        });
        player.goto(1, 0.5);
        const lit = Array.from(svg.querySelectorAll('.edgePaths path, path[data-edge]')).some((p) => parseFloat(getComputedStyle(p).strokeWidth) >= 2.5);
        const own = Array.from(svg.querySelectorAll('.ms-overlay .ms-line-on')).filter((p) => p.getAttribute('display') !== 'none').length;
        return { way, lit: lit || own > 0, edges: edge.points.length, ids: svg.querySelectorAll('.edgePaths path[id]').length };
      };
      const withIds = travel();
      new Function('svg', code)(svg);
      return { withIds, without: travel() };
    }, [source, strip] as const);
    expect(shown.withIds.ids, 'the edges have ids at first').toBeGreaterThan(0);
    expect(shown.without.ids, 'the edges have no ids').toBe(0);
    expect(shown.without.lit).toBe(true);
    // The way the item takes is the same as with ids; it is within 30 of the edge (the item rests above its node), and it is not the straight line between the nodes, which the edge bends away from.
    shown.without.way.forEach((at, k) => {
      expect(at.x, `x at ${k}`).toBeCloseTo(shown.withIds.way[k]!.x, 1);
      expect(at.y, `y at ${k}`).toBeCloseTo(shown.withIds.way[k]!.y, 1);
      expect(at.onEdge, `distance from the edge at ${k}`).toBeLessThanOrEqual(30);
    });
    expect(Math.max(...shown.without.way.map((at) => at.onLine)), 'distance from the straight line').toBeGreaterThan(5);
  });
}

test('when the arrowhead an edge points to cannot be found, a lit edge keeps the arrowhead it has, and the drawing is searched for it once, not on each picture', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b --> c\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await page.waitForFunction(() => window.done === true);
  const r = await page.evaluate((src) => {
    const host = document.getElementById('d1') as HTMLElement;
    window.mermaidStepper.get(host)!.destroy();
    const svg = host.querySelector('svg') as SVGSVGElement;
    const edge = svg.querySelector('.edgePaths path, path[data-edge]') as SVGPathElement;
    // The edge points to an arrowhead that is not in the drawing.
    edge.setAttribute('marker-end', 'url(#missing-arrowhead)');
    const drawn = getComputedStyle(edge).markerEnd;
    const p = window.mermaidStepper.attach(host, src)!;
    // How often the drawing is searched for arrowheads while ten pictures are drawn.
    let searches = 0;
    const find = svg.querySelectorAll.bind(svg);
    svg.querySelectorAll = ((selector: string) => {
      if (selector === 'marker') searches++;
      return find(selector);
    }) as typeof svg.querySelectorAll;
    for (let k = 1; k <= 10; k++) p.goto(1, k / 20);
    return { drawn, lit: getComputedStyle(edge).markerEnd, width: getComputedStyle(edge).strokeWidth, searches };
  }, source);
  expect(r.width).toBe('2.5px');
  expect(r.lit).toBe(r.drawn);
  expect(r.searches, 'searches for the missing arrowhead in ten pictures').toBe(1);
});

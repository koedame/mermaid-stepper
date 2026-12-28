import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';

const IMG = '<img src=x onerror="window.pwned=1">';
const SCRIPT = '<script>window.pwned=1</script>';
const LINK = 'javascript:window.pwned=1';
const ALL = `${IMG} ${SCRIPT} ${LINK}`;

const SOURCES: Record<string, string> = {
  flowchart: [
    'flowchart LR',
    '  a[Start] --> b[Middle] --> c[End]',
    `  %% @title ${ALL}`,
    `  %% @claim ${ALL}`,
    `  %% @item X ${ALL}`,
    `  %% @note b ${ALL}`,
    `  %% @legend move ${ALL}`,
    `  %% @step ${IMG}: ${SCRIPT} ${LINK}`,
    '  %% @do X a -> b',
    `  %% @do busy b ${ALL}`,
    `  %% @do note c ${ALL}`,
    `  %% @do X = ${ALL}`,
  ].join('\n'),
  stateDiagram: [
    'stateDiagram-v2',
    '  a --> b',
    '  b --> c',
    `  %% @title ${ALL}`,
    `  %% @claim ${ALL}`,
    `  %% @item X ${ALL} at=a`,
    `  %% @note b ${ALL}`,
    `  %% @legend move ${ALL}`,
    `  %% @step ${IMG}: ${SCRIPT} ${LINK}`,
    '  %% @do X -> b',
    `  %% @do busy b ${ALL}`,
    `  %% @do X = ${ALL}`,
  ].join('\n'),
};

for (const [name, source] of Object.entries(SOURCES)) {
  test(`when every text of a ${name} script and of a pushed step holds HTML and javascript: links, no script runs, the library adds no img, script or a element or event attribute, and the text shows as written`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source] }));
    await waitForDiagrams(page);
    await page.evaluate((all) => {
      const p = window.mermaidStepper.players[0]!;
      p.goto(p.state.total);
      (document.querySelector('#d1 [data-ms-part="legend"]') as HTMLDetailsElement).open = true;
      p.push({ name: all, caption: all, do: [`X = ${all}`, `note b ${all}`, `busy b ${all}`] });
      p.goto(p.state.total);
    }, ALL);
    // An image the library had let in would be loading now; wait until nothing is.
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    const added = await page.evaluate(() => {
      const roots = [document.querySelector('#d1 .ms-player') as HTMLElement];
      const svg = roots[0]!.querySelector('svg') as SVGSVGElement;
      // What the library added: everything in its wrapper except Mermaid's own drawing, plus its overlay in the SVG.
      const own = [...Array.from(roots[0]!.querySelectorAll('*')).filter((el) => !svg.contains(el)), ...Array.from(svg.querySelectorAll('.ms-overlay, .ms-overlay *'))];
      return {
        tags: own.filter((el) => ['img', 'script', 'a', 'iframe'].includes(el.tagName.toLowerCase())).length,
        handlers: own.filter((el) => el.getAttributeNames().some((a) => a.toLowerCase().startsWith('on'))).length,
        hrefs: own.filter((el) => el.hasAttribute('href') || el.hasAttribute('xlink:href')).length,
        text: roots[0]!.textContent ?? '',
        overlayText: Array.from(svg.querySelectorAll('.ms-overlay text')).map((t) => t.textContent).join('\n'),
      };
    });
    expect(added).toMatchObject({ tags: 0, handlers: 0, hrefs: 0 });
    for (const piece of [IMG, SCRIPT, LINK]) {
      expect(added.text).toContain(piece);
      expect(added.overlayText).toContain(piece);
    }
    expect(site.blocked).toEqual([]);
  });
}

test('when another script on the page has added an enumerable property to Object.prototype, the parts the library builds carry no attribute from it', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await page.waitForFunction(() => window.done === true);
  const r = await page.evaluate((src) => {
    const host = document.getElementById('d1') as HTMLElement;
    window.mermaidStepper.get(host)?.destroy();
    const proto = Object.prototype as Record<string, unknown>;
    proto.onclick = 'window.pwned = 1';
    try {
      window.mermaidStepper.attach(host, src)?.next();
    } finally {
      delete proto.onclick;
    }
    (document.querySelector('#d1 [data-ms-part="next"]') as HTMLButtonElement).click();
    return { withAttribute: document.querySelectorAll('#d1 [onclick]').length, pwned: window.pwned ?? null };
  }, source);
  expect(r).toEqual({ withAttribute: 0, pwned: null });
});

test('when a label holds SVG that looks like nodes, an edge and an arrowhead, the library reads only Mermaid\'s own nodes and edges', async ({ page, site, mermaid }) => {
  if (mermaid === 'mermaid-13') site.expectProblems([expect.stringMatching(/^warning: mermaid: HTML in labels is not rendered/)]);
  const marker = 'mk}*{outline:9px solid red}body{display:none}a{';
  const fake = `<svg width='240' height='40'><g class='node' id='flowchart-F1-0'><rect x='0' y='10' width='20' height='20'/></g><g class='node' id='flowchart-F2-0'><rect x='200' y='10' width='20' height='20'/></g><path id='fe' data-edge='true' d='M20,20 L200,20' stroke='black' marker-end='url(#${marker})'/><marker id='${marker}' viewBox='0 0 10 10' refX='5' refY='5'><path d='M0,0 L10,5 L0,10z'/></marker></svg>`;
  const source = ['flowchart LR', `  A["${fake}"] --> B`, '  %% @item t at=F1', '  %% @step s', '  %% @do t -> F2', '  %% @do X A -> B'].join('\n');
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await page.waitForFunction(() => window.done === true);
  const r = await page.evaluate(() => {
    window.mermaidStepper.players[0]?.goto(1);
    return {
      labelKept: !!document.querySelector('#d1 foreignObject g.node'),
      read: window.__T.ids('#d1'),
      unknown: window.mermaidStepper.players[0]?.errors.filter((e) => e.kind === 'unknown-node').map((e) => e.line),
      copiedMarkers: document.querySelectorAll('#d1 .ms-overlay marker').length - document.querySelectorAll('#d1 .ms-overlay marker[id*="_"]').length,
      body: getComputedStyle(document.body).display,
    };
  });
  test.info().annotations.push({ type: 'the label kept its SVG', description: String(r.labelKept) });
  expect(r.read.nodes).toEqual(['A', 'B']);
  expect(r.read.edges).toEqual(['A>B']);
  expect(r.unknown).toEqual([3, 5]);
  expect(r.copiedMarkers).toBe(0);
  expect(r.body).toBe('block');
});

for (const level of ['strict', 'loose'] as const) {
  test(`when the labels of a pie chart hold HTML and javascript: links and a value event has Mermaid draw it again with securityLevel ${level}, no script runs and the new drawing holds no img, script or a element or event attribute`, async ({ page, site, mermaid }) => {
    if (mermaid === 'mermaid-13') site.expectProblems([expect.stringMatching(/^warning: mermaid: HTML in labels is not rendered/)]);
    const source = ['pie showData title <img src=x onerror=window.pwned=1>', `  "<img src=x onerror=window.pwned=2>" : 46`, `  "<a href='javascript:window.pwned=3'>go</a>" : 21`, '  "<script>window.pwned=4</script>" : 18', '  "Plain" : 7', '  %% @step Change', '  %% @do value "Plain" 12'].join('\n');
    await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false, securityLevel: level }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await page.waitForSelector('#d1 .ms-player[data-ms-values="ready"]', { state: 'attached' });
    await page.evaluate(() => window.mermaidStepper.players[0]!.goto(1, 1));
    await page.waitForLoadState('networkidle');
    const drawn = await page.evaluate(() => {
      const svg = document.querySelector('#d1 .ms-player svg') as SVGSVGElement;
      const all = Array.from(svg.querySelectorAll('*'));
      return {
        pwned: window.pwned ?? null,
        tags: all.filter((el) => ['img', 'script', 'a', 'iframe'].includes(el.localName)).length,
        handlers: all.filter((el) => el.getAttributeNames().some((a) => a.toLowerCase().startsWith('on'))).length,
        errors: window.mermaidStepper.players[0]!.errors.map((e) => e.kind),
        text: svg.textContent ?? '',
      };
    });
    expect(drawn).toMatchObject({ pwned: null, tags: 0, handlers: 0, errors: [] });
    expect(drawn.text).toContain('12');
    expect(site.blocked).toEqual([]);
  });
}

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, ROOT } from '../support/fixtures';
import { escapeHtml } from '../support/pages';
import { example, EXAMPLE_NODES, ORDER } from '../support/examples';

/** Diagrams with what the source says their nodes and edges are. */
const CASES: { name: string; source: string; nodes: string[]; edges: string[] }[] = [
  { name: 'queue', source: example('queue'), nodes: EXAMPLE_NODES.queue, edges: ['src>q', 'q>w', 'w>done', 'q>lost'] },
  { name: 'approval', source: example('approval'), nodes: EXAMPLE_NODES.approval, edges: ['draft>mgr', 'mgr>draft', 'mgr>acc', 'acc>ok'] },
  {
    name: 'cpu', source: example('cpu'),
    nodes: EXAMPLE_NODES.cpu,
    edges: ['mem>fetch', 'fetch>decode', 'decode>exec', 'exec>next', 'next>fetch', 'exec>regA', 'exec>out', 'next>pc'],
  },
  { name: 'cache', source: example('cache'), nodes: EXAMPLE_NODES.cache, edges: ['ui>app', 'app>cache', 'app>db'] },
  // Mermaid names the start and the end of a state diagram root_start and root_end.
  { name: 'state diagram from [*] to [*]', source: ORDER, nodes: ['root_start', 'Created', 'Paid', 'Shipped', 'root_end'], edges: ['root_start>Created', 'Created>Paid', 'Paid>Shipped', 'Shipped>root_end'] },
  { name: 'crossing edges', source: 'flowchart LR\n  a --> d\n  b --> c\n  a --> c\n  b --> d', nodes: ['a', 'b', 'c', 'd'], edges: ['a>d', 'b>c', 'a>c', 'b>d'] },
  { name: 'subgraph', source: 'flowchart TB\n  top --> x1\n  subgraph g1 [Group]\n    x1 --> x2\n  end\n  x2 --> bottom', nodes: ['top', 'x1', 'x2', 'bottom'], edges: ['top>x1', 'x1>x2', 'x2>bottom'] },
  { name: 'composite state', source: 'stateDiagram-v2\n  direction LR\n  idle --> running\n  state Busy {\n    working --> waiting\n  }', nodes: ['idle', 'running', 'working', 'waiting'], edges: ['idle>running', 'working>waiting'] },
  { name: 'two-way edge', source: 'flowchart LR\n  p <--> q2\n  q2 --> r', nodes: ['p', 'q2', 'r'], edges: ['p>q2', 'q2>r'] },
  { name: 'node IDs with "-" and ending in digits', source: 'flowchart LR\n  my-node --> n2-3\n  n2-3 --> x10', nodes: ['my-node', 'n2-3', 'x10'], edges: ['my-node>n2-3', 'n2-3>x10'] },
];

const COMBINATIONS = [
  { name: 'Mermaid 11, lowest supported (dagre)', alias: 'mermaid-11-min', init: {} },
  { name: 'Mermaid 11 (dagre)', alias: 'mermaid-11', init: {} },
  { name: 'Mermaid 12, lowest supported (ELK, its default)', alias: 'mermaid-12-min', init: {} },
  { name: 'Mermaid 12 (ELK, its default)', alias: 'mermaid-12', init: {} },
  { name: 'Mermaid 12 (dagre)', alias: 'mermaid-12', init: { layout: 'dagre' } },
];

function page(alias: string, init: object, sources: string[], hidden = false): string {
  return `<!doctype html><meta charset="utf-8"><body>
${sources.map((s, i) => `<div ${hidden ? 'style="display:none"' : ''} id="box${i}"><pre class="mermaid" id="d${i}">${escapeHtml(s)}</pre></div>`).join('\n')}
<script src="/node_modules/${alias}/dist/mermaid.min.js"></script>
<script src="/test-dist/harness.js"></script>
<script>
mermaid.initialize(Object.assign({ startOnLoad: false }, ${JSON.stringify(init)}));
mermaid.run().then(() => { window.done = true; });
</script></body>`;
}

type Read = { nodes: string[]; edges: string[]; same: boolean }[];

async function readAll(site: { open(html: string): Promise<void> }, pg: import('@playwright/test').Page, alias: string, init: object): Promise<Read> {
  await site.open(page(alias, init, CASES.map((c) => c.source)));
  await pg.waitForFunction(() => window.done === true);
  return pg.evaluate((count) => {
    const T = window.__T;
    const out = [];
    for (let i = 0; i < count; i++) {
      const svg = document.querySelector(`#d${i} svg`) as SVGSVGElement;
      const before = svg.outerHTML;
      const read = T.ids(svg);
      out.push({ ...read, same: svg.outerHTML === before });
    }
    return out;
  }, CASES.length);
}

test('IT-0004: when the same diagrams are drawn by Mermaid 11 (dagre), 12 (ELK) and 12 (dagre), reading returns the same nodes and edges, matching the source, without changing the SVG', async ({ page: pg, site }) => {
  const results: Read[] = [];
  for (const c of COMBINATIONS) results.push(await readAll(site, pg, c.alias, c.init));
  CASES.forEach((c, i) => {
    for (const [k, combo] of COMBINATIONS.entries()) {
      const r = (results[k] as Read)[i] as Read[number];
      expect(r.nodes, `${c.name} nodes, ${combo.name}`).toEqual([...c.nodes].sort());
      expect(r.edges, `${c.name} edges, ${combo.name}`).toEqual([...c.edges].sort());
      expect(r.same, `${c.name} SVG unchanged, ${combo.name}`).toBe(true);
    }
  });
});

for (const combo of COMBINATIONS) {
  test(`IT-0004: when a diagram is drawn inside display:none and then shown, reading it again gives node sizes above 0 (${combo.name})`, async ({ page: pg, site }) => {
    await site.open(page(combo.alias, combo.init, [example('queue')], true));
    await pg.waitForFunction(() => window.done === true);
    const sizes = await pg.evaluate(() => {
      (document.getElementById('box0') as HTMLElement).style.display = '';
      const boxes = window.__T.nodes('#d0');
      return Object.values(boxes).map((b) => [b.x1 - b.x0, b.y1 - b.y0]);
    });
    expect(sizes.length).toBe(5);
    for (const [w, h] of sizes) {
      expect(w).toBeGreaterThan(0);
      expect(h).toBeGreaterThan(0);
    }
    // Mermaid itself complains on the console when it lays a diagram out inside display:none (with
    // dagre), once for each label it cannot place; the library is not on this page. Anything else fails.
    site.expectProblems(site.problems.map(() => expect.stringMatching(/^error: Error: <g> attribute transform: Expected number, "translate\(undefined, NaN\)"\.$/)));
  });
}

test('IT-0004: when the examples folder is listed, the source of every example in it is one of the reading cases', () => {
  const files = readdirSync(path.join(ROOT, 'examples')).filter((f) => f.endsWith('.mmd')).sort();
  expect(files.length).toBeGreaterThan(0);
  for (const f of files) {
    const source = readFileSync(path.join(ROOT, 'examples', f), 'utf8').trimEnd();
    expect(CASES.some((c) => c.source === source), f).toBe(true);
  }
});

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, ROOT } from '../support/fixtures';
import { escapeHtml } from '../support/pages';
import { example, EXAMPLE_NODES, KIND_EXAMPLES, kindExample, ORDER } from '../support/examples';

/** The keys of the first `n` parts of a role, in a kind read part by part. */
function keys(role: string, n: number): string[] {
  return Array.from({ length: n }, (_, k) => `@${role}:${k + 1}`);
}

/** Diagrams with what the source says their nodes and edges are, and the first Mermaid series that has their kind (11 when left out). */
const CASES: { name: string; source: string; nodes: string[]; edges: string[]; since?: number; unordered?: boolean }[] = [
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
  { name: 'flowchart-elk', source: 'flowchart-elk LR\n  a --> b\n  b --> c', nodes: ['a', 'b', 'c'], edges: ['a>b', 'b>c'] },
  { name: 'blocks side by side whose IDs end in each other', source: 'block-beta\n  columns 3\n  x["One"] xx["Two"] x_x["Three"]\n  x --> xx\n  xx --> x_x', nodes: ['x', 'xx', 'x_x'], edges: ['x>xx', 'xx>x_x'] },
  { name: 'a block that holds other blocks, with an edge to it (not a place, and its edge is not followed)', source: 'block-beta\n  columns 3\n  a["A"] b_a["BA"] ab["AB"]\n  block:grp:2\n    columns 2\n    c["C"] d["D"]\n  end\n  e["E"]\n  space f(("F")) b["B"]\n  a --> b_a\n  grp --> f', nodes: ['a', 'b_a', 'ab', 'c', 'd', 'e', 'f', 'b'], edges: ['a>b_a'] },
  { name: 'ER entity names with "-"', source: 'erDiagram\n  LINE-ITEM ||--o{ ORDER-LINE : has\n  ORDER-LINE ||--|| ITEM : names', nodes: ['LINE-ITEM', 'ORDER-LINE', 'ITEM'], edges: ['LINE-ITEM|ORDER-LINE', 'ITEM|ORDER-LINE'], unordered: true },
  { name: 'flowchart-elk with an edge to a subgraph (not followed)', source: 'flowchart-elk LR\n  b --> S\n  subgraph S\n    a1 --> a2\n  end', nodes: ['b', 'a1', 'a2'], edges: ['a1>a2'] },
  ...KIND_EXAMPLES.map((k) => ({ name: k.name, source: kindExample(k.file), nodes: k.nodes, edges: k.edges, since: k.since, unordered: true })),
  // The kinds read part by part: the parts the overlay draws at (by role and number), and the arrows of a git graph.
  { name: 'sequence diagram', source: kindExample('sequence'), nodes: [...keys('participant', 3), ...keys('message', 7)], edges: [] },
  { name: 'sequence diagram with items riding the messages', source: kindExample('sequence-login'), nodes: [...keys('participant', 3), ...keys('message', 7)], edges: [] },
  { name: 'sequence diagram with a branch (alt) and items riding the messages', source: kindExample('sequence-alt'), nodes: [...keys('participant', 3), ...keys('message', 6)], edges: [] },
  { name: 'Gantt chart', source: kindExample('gantt'), nodes: keys('task', 6), edges: [] },
  { name: 'user journey', source: kindExample('journey'), nodes: keys('task', 6), edges: [] },
  { name: 'timeline', source: kindExample('timeline'), nodes: [...keys('point', 4), ...keys('event', 5)], edges: [] },
  { name: 'git graph', source: kindExample('gitgraph'), nodes: keys('commit', 6), edges: ['1>2', '2>3', '3>4', '2>5', '5>6', '4>6'].map((e) => e.replace(/(\d)>(\d)/, '@commit:$1>@commit:$2')) },
  { name: 'pie chart', source: kindExample('pie'), nodes: keys('slice', 5), edges: [] },
  { name: 'XY chart', source: kindExample('xychart'), nodes: keys('column', 6), edges: [] },
  { name: 'quadrant chart', source: kindExample('quadrant'), nodes: [...keys('quadrant', 4), ...keys('point', 4)], edges: [] },
  { name: 'radar chart', source: kindExample('radar'), nodes: [...keys('axis', 5), ...keys('curve', 2)], edges: [] },
  { name: 'packet diagram', source: kindExample('packet'), nodes: keys('field', 10), edges: [] },
  { name: 'Venn diagram', source: kindExample('venn'), nodes: [...keys('set', 3), ...keys('overlap', 2)], edges: [] },
  { name: 'Cynefin diagram', source: kindExample('cynefin'), nodes: [...keys('domain', 5), ...keys('item', 4)], edges: ['@domain:3>@domain:1', '@domain:1>@domain:2', '@domain:2>@domain:4'] },
  { name: 'Sankey diagram', source: kindExample('sankey'), nodes: [...keys('node', 7), ...keys('flow', 6)], edges: ['1>2', '3>2', '2>4', '2>5', '2>6', '2>7'].map((e) => e.replace(/(\d)>(\d)/, '@node:$1>@node:$2')) },
  // The sections of a treemap hold the other parts: items would not wait by them.
  { name: 'treemap', source: kindExample('treemap'), nodes: keys('leaf', 6), edges: [] },
  { name: 'kanban board', source: kindExample('kanban'), nodes: [...keys('column', 3), ...keys('card', 4)], edges: [] },
  { name: 'mindmap', source: kindExample('mindmap'), nodes: keys('node', 10), edges: ['1>2', '2>3', '2>4', '1>5', '5>6', '5>7', '1>8', '8>9', '8>10'].map((e) => e.replace(/(\d+)>(\d+)/, '@node:$1>@node:$2')) },
  { name: 'tree view', source: kindExample('treeview'), nodes: [...keys('root', 1), ...keys('entry', 10)], edges: [] },
  { name: 'Ishikawa diagram', source: kindExample('ishikawa'), nodes: [...keys('effect', 1), ...keys('cause', 7)], edges: [] },
  { name: 'architecture diagram', source: kindExample('architecture'), nodes: keys('service', 4), edges: ['@service:1>@service:2', '@service:2>@service:3', '@service:2>@service:4'] },
  { name: 'C4 diagram', source: kindExample('c4'), nodes: [...keys('element', 5), ...keys('relation', 4)], edges: ['1>2', '2>3', '3>4', '3>5'].map((e) => e.replace(/(\d+)>(\d+)/, '@element:$1>@element:$2')) },
  { name: 'event model', source: kindExample('eventmodeling'), nodes: keys('frame', 5), edges: ['1>2', '2>3', '3>4', '4>5'].map((e) => e.replace(/(\d+)>(\d+)/, '@frame:$1>@frame:$2')) },
  { name: 'Wardley map', source: kindExample('wardley'), nodes: [...keys('anchor', 1), ...keys('component', 5)], edges: ['@anchor:1>@component:1', '@component:1>@component:2', '@component:1>@component:3', '@component:3>@component:4', '@component:4>@component:5'] },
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

/** The cases whose kind the Mermaid of an alias has. */
const casesFor = (alias: string) => CASES.filter((c) => Number(/^mermaid-(\d+)/.exec(alias)?.[1]) >= (c.since ?? 11));

async function readAll(site: { open(html: string): Promise<void> }, pg: import('@playwright/test').Page, alias: string, init: object): Promise<Read> {
  const cases = casesFor(alias);
  await site.open(page(alias, init, cases.map((c) => c.source)));
  await pg.waitForFunction(() => window.done === true);
  return pg.evaluate((unordered) => {
    const T = window.__T;
    return unordered.map((u, i) => {
      const svg = document.querySelector(`#d${i} svg`) as SVGSVGElement;
      const before = svg.outerHTML;
      const read = T.ids(svg, u);
      return { ...read, same: svg.outerHTML === before };
    });
  }, cases.map((c) => c.unordered === true));
}

test('when the same diagrams are drawn by Mermaid 11 (dagre), 12 (ELK) and 12 (dagre), reading returns the same nodes and edges, matching the source, without changing the SVG; kinds only Mermaid 12 has are read from the Mermaid 12 drawings', async ({ page: pg, site }) => {
  const results: Read[] = [];
  for (const c of COMBINATIONS) results.push(await readAll(site, pg, c.alias, c.init));
  CASES.forEach((c) => {
    for (const [k, combo] of COMBINATIONS.entries()) {
      const at = casesFor(combo.alias).indexOf(c);
      if (at < 0) continue;
      const r = (results[k] as Read)[at] as Read[number];
      expect(r.nodes, `${c.name} nodes, ${combo.name}`).toEqual([...c.nodes].sort());
      expect(r.edges, `${c.name} edges, ${combo.name}`).toEqual([...c.edges].sort());
      expect(r.same, `${c.name} SVG unchanged, ${combo.name}`).toBe(true);
    }
  });
});

for (const combo of COMBINATIONS) {
  test(`when a diagram is drawn inside display:none and then shown, reading it again gives node sizes above 0 (${combo.name})`, async ({ page: pg, site }) => {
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

test('when the examples folder is listed, the source of every example in it is one of the reading cases', () => {
  const files = readdirSync(path.join(ROOT, 'examples')).filter((f) => f.endsWith('.mmd')).sort();
  expect(files.length).toBeGreaterThan(0);
  for (const f of files) {
    const source = readFileSync(path.join(ROOT, 'examples', f), 'utf8').trimEnd();
    expect(CASES.some((c) => c.source === source), f).toBe(true);
  }
});

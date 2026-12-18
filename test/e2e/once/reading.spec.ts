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
  { name: 'agentflow (approval)', source: kindExample('agentflow-approval'), nodes: ['ask', 'cancel', 'plan', 'request', 'risky', 'run'], edges: ['ask|cancel', 'ask|risky', 'ask|run', 'plan|request', 'plan|risky', 'risky|run'], since: 12, unordered: true },
  { name: 'agentflow (research)', source: kindExample('agentflow-research'), nodes: ['answer', 'enough', 'question', 'read', 'search'], edges: ['answer|enough', 'enough|read', 'enough|search', 'question|search', 'read|search'], since: 12, unordered: true },
  { name: 'block diagram (pipeline)', source: kindExample('block-pipeline'), nodes: ['build', 'commit', 'deploy', 'fix', 'test'], edges: ['build|commit', 'build|test', 'commit|fix', 'deploy|test', 'fix|test'], since: 11, unordered: true },
  { name: 'block diagram (tiers)', source: kindExample('block-tiers'), nodes: ['api', 'client', 'queue', 'store', 'worker'], edges: ['api|client', 'api|queue', 'queue|worker', 'store|worker'], since: 11, unordered: true },
  { name: 'class diagram (events)', source: kindExample('class-events'), nodes: ['AuditLog', 'EmailHandler', 'EventBus', 'OrderService', 'StockHandler'], edges: ['AuditLog|EventBus', 'EmailHandler|EventBus', 'EventBus|OrderService', 'EventBus|StockHandler'], since: 11, unordered: true },
  { name: 'class diagram (payment)', source: kindExample('class-payment'), nodes: ['CardPayment', 'Checkout', 'PaymentMethod', 'WalletPayment'], edges: ['CardPayment|PaymentMethod', 'Checkout|PaymentMethod', 'PaymentMethod|WalletPayment'], since: 11, unordered: true },
  { name: 'ER diagram (integrity)', source: kindExample('er-integrity'), nodes: ['INVOICE_LINE', 'PRODUCT', 'SALES INVOICE'], edges: ['INVOICE_LINE|PRODUCT', 'INVOICE_LINE|SALES INVOICE'], since: 11, unordered: true },
  { name: 'ER diagram (library)', source: kindExample('er-library'), nodes: ['BOOK', 'LOAN', 'MEMBER'], edges: ['BOOK|LOAN', 'LOAN|MEMBER'], since: 11, unordered: true },
  { name: 'requirement diagram (coverage)', source: kindExample('requirement-coverage'), nodes: ['auth_service', 'factor_test', 'lockout', 'lockout_test', 'safe_signin', 'second_factor'], edges: ['auth_service|lockout', 'auth_service|second_factor', 'factor_test|second_factor', 'lockout|lockout_test', 'lockout|safe_signin', 'safe_signin|second_factor'], since: 11, unordered: true },
  { name: 'requirement diagram (derive)', source: kindExample('requirement-derive'), nodes: ['Archive store', 'archive_job', 'archive_rule', 'retention', 'retrieval'], edges: ['Archive store|archive_job', 'Archive store|retrieval', 'archive_job|archive_rule', 'archive_rule|retention', 'archive_rule|retrieval'], since: 11, unordered: true },
  { name: 'swimlane diagram (onboarding)', source: kindExample('swimlane-onboarding'), nodes: ['accounts', 'badge', 'contract', 'day1', 'desk', 'laptop'], edges: ['accounts|day1', 'accounts|laptop', 'badge|contract', 'badge|day1', 'contract|desk', 'contract|laptop', 'day1|desk'], since: 11, unordered: true },
  { name: 'swimlane diagram (support)', source: kindExample('swimlane-support'), nodes: ['confirm', 'diagnose', 'escalate', 'guide', 'known', 'patch', 'report'], edges: ['confirm|guide', 'confirm|patch', 'diagnose|escalate', 'diagnose|patch', 'escalate|known', 'guide|known', 'known|report'], since: 11, unordered: true },
  { name: 'use case diagram (atm)', source: kindExample('usecase-atm'), nodes: ['authorise', 'bank', 'card', 'customer', 'pin', 'withdraw'], edges: ['authorise|bank', 'authorise|withdraw', 'card|customer', 'card|pin', 'pin|withdraw'], since: 12, unordered: true },
  { name: 'use case diagram (library)', source: kindExample('usecase-library'), nodes: ['borrow', 'fine', 'giveback', 'librarian', 'member', 'verify'], edges: ['borrow|member', 'borrow|verify', 'fine|giveback', 'fine|librarian', 'giveback|member', 'librarian|verify'], since: 12, unordered: true },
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
  { name: 'architecture diagram (failover)', source: kindExample('architecture-failover'), nodes: [...keys('service', 6)], edges: ['@service:1>@service:2', '@service:2>@service:3', '@service:2>@service:5', '@service:3>@service:4', '@service:5>@service:6'] },
  { name: 'architecture diagram (upload)', source: kindExample('architecture-upload'), nodes: [...keys('junction', 1), ...keys('service', 5)], edges: ['@junction:1>@service:5', '@service:1>@service:2', '@service:2>@junction:1', '@service:2>@service:3', '@service:3>@service:4', '@service:4>@service:5'] },
  { name: 'C4 diagram (password reset)', source: kindExample('c4-password-reset'), nodes: [...keys('element', 5), ...keys('relation', 5)], edges: ['@element:1>@element:2', '@element:2>@element:3', '@element:3>@element:4', '@element:3>@element:5', '@element:5>@element:1'] },
  { name: 'C4 diagram (payment)', source: kindExample('c4-payment'), nodes: [...keys('element', 5), ...keys('relation', 5)], edges: ['@element:1>@element:2', '@element:1>@element:4', '@element:2>@element:3', '@element:4>@element:2', '@element:4>@element:5'] },
  { name: 'Cynefin diagram (checklist)', source: kindExample('cynefin-checklist'), nodes: [...keys('domain', 5), ...keys('item', 4)], edges: ['@domain:3>@domain:1', '@domain:4>@domain:3'] },
  { name: 'Cynefin diagram (flaky test)', source: kindExample('cynefin-flaky-run'), nodes: [...keys('domain', 5), ...keys('item', 4)], edges: ['@domain:1>@domain:2', '@domain:2>@domain:4'] },
  { name: 'event model (lanes)', source: kindExample('eventmodeling-lanes'), nodes: [...keys('frame', 4)], edges: ['@frame:1>@frame:2', '@frame:2>@frame:3', '@frame:3>@frame:4'] },
  { name: 'event model (seats)', source: kindExample('eventmodeling-seats'), nodes: [...keys('frame', 6)], edges: ['@frame:1>@frame:2', '@frame:2>@frame:3', '@frame:3>@frame:4', '@frame:3>@frame:6', '@frame:4>@frame:5', '@frame:5>@frame:6'] },
  { name: 'Gantt chart (bugfix)', source: kindExample('gantt-bugfix'), nodes: [...keys('task', 6)], edges: [] },
  { name: 'Gantt chart (launch)', source: kindExample('gantt-launch'), nodes: [...keys('task', 6)], edges: [] },
  { name: 'git graph (hotfix)', source: kindExample('gitgraph-hotfix'), nodes: [...keys('commit', 6)], edges: ['@commit:1>@commit:2', '@commit:1>@commit:3', '@commit:1>@commit:4', '@commit:2>@commit:5', '@commit:3>@commit:4', '@commit:4>@commit:5', '@commit:5>@commit:6'] },
  { name: 'git graph (release)', source: kindExample('gitgraph-release'), nodes: [...keys('commit', 6)], edges: ['@commit:1>@commit:2', '@commit:2>@commit:3', '@commit:2>@commit:4', '@commit:3>@commit:6', '@commit:4>@commit:5', '@commit:4>@commit:6'] },
  { name: 'Ishikawa diagram (backup)', source: kindExample('ishikawa-backup'), nodes: [...keys('cause', 10), ...keys('effect', 1)], edges: [] },
  { name: 'Ishikawa diagram (slow page)', source: kindExample('ishikawa-slow-page'), nodes: [...keys('cause', 10), ...keys('effect', 1)], edges: [] },
  { name: 'user journey (onboarding)', source: kindExample('journey-onboarding'), nodes: [...keys('task', 6)], edges: [] },
  { name: 'user journey (returns)', source: kindExample('journey-returns'), nodes: [...keys('task', 6)], edges: [] },
  { name: 'kanban board (support)', source: kindExample('kanban-support'), nodes: [...keys('card', 5), ...keys('column', 3)], edges: [] },
  { name: 'kanban board (wip)', source: kindExample('kanban-wip'), nodes: [...keys('card', 4), ...keys('column', 4)], edges: [] },
  { name: 'mindmap (dinner)', source: kindExample('mindmap-dinner'), nodes: [...keys('node', 9)], edges: ['@node:1>@node:2', '@node:1>@node:5', '@node:1>@node:8', '@node:2>@node:3', '@node:2>@node:4', '@node:5>@node:6', '@node:5>@node:7', '@node:8>@node:9'] },
  { name: 'mindmap (review)', source: kindExample('mindmap-review'), nodes: [...keys('node', 10)], edges: ['@node:1>@node:2', '@node:1>@node:5', '@node:1>@node:8', '@node:2>@node:3', '@node:2>@node:4', '@node:5>@node:6', '@node:5>@node:7', '@node:8>@node:10', '@node:8>@node:9'] },
  { name: 'packet diagram (ipv4)', source: kindExample('packet-ipv4'), nodes: [...keys('field', 12)], edges: [] },
  { name: 'packet diagram (udp)', source: kindExample('packet-udp'), nodes: [...keys('field', 4)], edges: [] },
  { name: 'pie chart (budget)', source: kindExample('pie-budget'), nodes: [...keys('slice', 6)], edges: [] },
  { name: 'pie chart (devices)', source: kindExample('pie-devices'), nodes: [...keys('slice', 5)], edges: [] },
  { name: 'pie chart (value)', source: kindExample('pie-value'), nodes: [...keys('slice', 4)], edges: [] },
  { name: 'quadrant chart (channels)', source: kindExample('quadrant-channels'), nodes: [...keys('point', 5), ...keys('quadrant', 4)], edges: [] },
  { name: 'quadrant chart (triage)', source: kindExample('quadrant-triage'), nodes: [...keys('point', 4), ...keys('quadrant', 4)], edges: [] },
  { name: 'radar chart (laptops)', source: kindExample('radar-laptops'), nodes: [...keys('axis', 5), ...keys('curve', 3)], edges: [] },
  { name: 'radar chart (skills)', source: kindExample('radar-skills'), nodes: [...keys('axis', 5), ...keys('curve', 2)], edges: [] },
  { name: 'radar chart (value)', source: kindExample('radar-value'), nodes: [...keys('axis', 5), ...keys('curve', 2)], edges: [] },
  { name: 'Sankey diagram (grid)', source: kindExample('sankey-grid'), nodes: [...keys('flow', 7), ...keys('node', 8)], edges: ['@node:1>@node:2', '@node:2>@node:6', '@node:2>@node:7', '@node:2>@node:8', '@node:3>@node:2', '@node:4>@node:2', '@node:5>@node:2'] },
  { name: 'Sankey diagram (visitors)', source: kindExample('sankey-visitors'), nodes: [...keys('flow', 7), ...keys('node', 8)], edges: ['@node:1>@node:2', '@node:2>@node:5', '@node:2>@node:6', '@node:3>@node:2', '@node:4>@node:2', '@node:6>@node:7', '@node:6>@node:8'] },
  { name: 'Sankey diagram (value)', source: kindExample('sankey-value'), nodes: [...keys('node', 6), ...keys('flow', 5)], edges: ['1>2', '3>2', '2>4', '2>5', '2>6'].map((e) => e.replace(/(\d)>(\d)/, '@node:$1>@node:$2')) },
  { name: 'timeline (metro)', source: kindExample('timeline-metro'), nodes: [...keys('event', 7), ...keys('point', 5)], edges: [] },
  { name: 'timeline (recall)', source: kindExample('timeline-recall'), nodes: [...keys('event', 7), ...keys('point', 5)], edges: [] },
  { name: 'treemap (cloud bill)', source: kindExample('treemap-cloud-bill'), nodes: [...keys('leaf', 5)], edges: [] },
  { name: 'treemap (disk)', source: kindExample('treemap-disk'), nodes: [...keys('leaf', 5)], edges: [] },
  { name: 'treemap (value)', source: kindExample('treemap-value'), nodes: [...keys('leaf', 5)], edges: [] },
  { name: 'tree view (build)', source: kindExample('treeview-build'), nodes: [...keys('entry', 8), ...keys('root', 1)], edges: [] },
  { name: 'tree view (failing test)', source: kindExample('treeview-failing-check'), nodes: [...keys('entry', 11), ...keys('root', 1)], edges: [] },
  { name: 'Venn diagram (holiday)', source: kindExample('venn-holiday'), nodes: [...keys('overlap', 2), ...keys('set', 3)], edges: [] },
  { name: 'Wardley map (newsletter)', source: kindExample('wardley-newsletter'), nodes: [...keys('anchor', 1), ...keys('component', 5)], edges: ['@anchor:1>@component:1', '@component:1>@component:2', '@component:1>@component:3', '@component:3>@component:4', '@component:4>@component:5'] },
  { name: 'Wardley map (print shop)', source: kindExample('wardley-print-shop'), nodes: [...keys('anchor', 2), ...keys('component', 6)], edges: ['@anchor:1>@component:1', '@anchor:2>@component:2', '@component:1>@component:3', '@component:1>@component:4', '@component:2>@component:5', '@component:4>@component:6'] },
  { name: 'XY chart (bugs)', source: kindExample('xychart-bugs'), nodes: [...keys('column', 4)], edges: [] },
  { name: 'XY chart (sales)', source: kindExample('xychart-sales'), nodes: [...keys('column', 4)], edges: [] },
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

// Each way of drawing is a test of its own: all the diagrams are drawn on one page, and with all five ways in one test the time went over the limit of a test.
for (const combo of COMBINATIONS) {
  test(`when the same diagrams are drawn by ${combo.name}, reading returns the nodes and edges the source says, without changing the SVG; kinds only Mermaid 12 has are read from the Mermaid 12 drawings`, async ({ page: pg, site }) => {
    const read = await readAll(site, pg, combo.alias, combo.init);
    const cases = casesFor(combo.alias);
    cases.forEach((c, at) => {
      const r = read[at] as Read[number];
      expect(r.nodes, `${c.name} nodes, ${combo.name}`).toEqual([...c.nodes].sort());
      expect(r.edges, `${c.name} edges, ${combo.name}`).toEqual([...c.edges].sort());
      expect(r.same, `${c.name} SVG unchanged, ${combo.name}`).toBe(true);
    });
  });
}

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

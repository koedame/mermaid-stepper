import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { ANY, KIND_CASES, type KindCase } from './support/kind-samples';

/*
 * The readers of the kinds read part by part, on every supported Mermaid: the parts of each
 * sample in the order the source writes them, with their IDs, texts and numbers, what they are
 * drawn within, what hides with them and the arrows between them, without changing the SVG.
 */

const KINDS = ['sequenceDiagram', 'journey', 'timeline', 'gantt', 'gitGraph', 'kanban'] as const;
/** The roles `#n` counts in each kind. */
const NUMBERED: Record<(typeof KINDS)[number], string> = { sequenceDiagram: 'message', journey: 'task', timeline: 'time point', gantt: 'task', gitGraph: 'commit', kanban: 'card' };

function compare(c: KindCase, r: ReturnType<typeof window.__T.reading>): void {
  expect(r.readable, c.name).toBe(true);
  expect(r.same, `${c.name}: the SVG is not changed by reading it`).toBe(true);
  const byRole = Object.fromEntries(Object.entries(r.byRole).map(([role, list]) => [role, list.map(([id, text], k): [string | null, string] => {
    const want = c.expect[role]?.[k];
    return [want && want[0] === null && id !== null && /^\d+-[0-9a-f]{7}$/.test(id) ? null : id, want?.[1] === ANY ? ANY : text];
  })]));
  const sorted = (lists: Record<string, [string | null, string][]>) => Object.fromEntries(Object.entries(lists).map(([role, list]) => [role, c.unsure?.includes(role) ? [...list].sort((a, b) => a[1].localeCompare(b[1])) : list]));
  expect(sorted(byRole), c.name).toEqual(sorted(c.expect));
  for (const [key, of] of Object.entries(c.within ?? {})) expect(r.within[key], `${c.name}: ${key} is within`).toBe(of);
  for (const [key, n] of Object.entries(c.with ?? {})) expect(r.with[key], `${c.name}: ${key} hides`).toBe(n);
  if (c.links) expect([...r.links].sort(), `${c.name}: arrows`).toEqual([...c.links].sort());
  expect(r.doubt !== null, `${c.name}: says the drawing does not keep the order written`).toBe(c.doubt === true);
}

for (const kind of KINDS) {
  const cases = KIND_CASES.filter((c) => c.kind === kind);
  test(`when the ${kind} samples are drawn and read, each gives the parts of its source by role in the order written, with their IDs, texts, numbers, what they are in and what hides with them, and the SVG is not changed`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: cases.map((c) => c.source), addOn: 'none', harness: true, init: { startOnLoad: true, deterministicIds: true } }));
    await waitForDiagrams(page);
    const read = await page.evaluate((n) => Array.from({ length: n }, (_, i) => window.__T.reading(`#d${i + 1}`)), cases.length);
    cases.forEach((c, i) => compare(c, read[i]!));
    // `#n` numbers the parts of one role, from 1, in the order written.
    read.forEach((r, i) => {
      const role = NUMBERED[kind];
      const numbers = Object.entries(r.byRole).flatMap(([name, list]) => list.map(() => name));
      const got = r.numbers.filter((_, k) => numbers[k] === role);
      expect(got, cases[i]!.name).toEqual(got.map((_, k) => k + 1));
      expect(r.numbers.filter((_, k) => numbers[k] !== role).every((n) => n === null), cases[i]!.name).toBe(true);
    });
  });

  test(`when the ${kind} samples are drawn, every part has a box, what hides with it is Mermaid's own drawing, and nothing of it is inside a label`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: cases.map((c) => c.source), addOn: 'none', harness: true, init: { startOnLoad: true, deterministicIds: true } }));
    await waitForDiagrams(page);
    const bad = await page.evaluate((n) => {
      const out: string[] = [];
      for (let i = 1; i <= n; i++) {
        const svg = document.querySelector(`#d${i} svg`) as SVGSVGElement;
        const map = window.__T.readDiagram(svg);
        for (const p of map?.parts ?? []) {
          const flat = p.element instanceof SVGLineElement || p.element instanceof SVGPathElement;
          if (!(p.box.x1 - p.box.x0 > 0 || p.box.y1 - p.box.y0 > 0) || (!flat && !(p.box.x1 > p.box.x0 && p.box.y1 > p.box.y0))) out.push(`d${i} ${p.key}: no box`);
          for (const el of [p.element, ...p.with, ...p.outline]) {
            if (!svg.contains(el) || el.closest('foreignObject')) out.push(`d${i} ${p.key}: ${el.tagName} is not Mermaid's own`);
          }
        }
      }
      return out;
    }, cases.length);
    expect(bad).toEqual([]);
  });
}

/**
 * Drawings made by hand in the shape Mermaid draws each kind, with, inside a label (a
 * foreignObject), SVG that looks like more of its parts.
 */
const FORGED: Record<(typeof KINDS)[number], { real: string; fake: string; expect: Record<string, [string | null, string][]> }> = {
  sequenceDiagram: {
    real: '<g><line data-et="life-line" data-id="A" x1="50" y1="40" x2="50" y2="200"></line><g data-et="participant" data-id="A"><rect x="10" y="0" width="80" height="40"></rect><text x="50" y="20" class="actor">A</text></g></g><g><line data-et="life-line" data-id="B" x1="250" y1="40" x2="250" y2="200"></line><g data-et="participant" data-id="B"><rect x="210" y="0" width="80" height="40"></rect><text x="250" y="20" class="actor">B</text></g></g><text class="messageText" x="150" y="80">hi</text><line data-et="message" data-from="A" data-to="B" x1="50" y1="100" x2="250" y2="100"></line>',
    fake: '<g data-et="participant" data-id="F"><rect x="0" y="0" width="20" height="20"></rect></g><text class="messageText">forged</text><line data-et="message" data-from="A" data-to="F" x1="0" y1="0" x2="40" y2="0"></line><g data-et="note"><text class="noteText">forged</text></g>',
    expect: { participant: [['A', 'A'], ['B', 'B']], message: [[null, 'hi']] },
  },
  journey: {
    real: '<g><line id="hand-task0" class="task-line" x1="50" y1="60" x2="50" y2="200"></line><rect class="task" x="10" y="60" width="80" height="40"></rect><switch><text class="task" x="50" y="80">Real</text></switch></g>',
    fake: '<g><line id="hand-task1" class="task-line" x1="0" y1="0" x2="0" y2="50"></line><rect class="task" x="0" y="0" width="20" height="20"></rect><switch><text class="task">Forged</text></switch></g><g><rect class="journey-section" x="0" y="0" width="20" height="20"></rect></g>',
    expect: { task: [[null, 'Real']] },
  },
  timeline: {
    real: '<g class="taskWrapper" transform="translate(20, 20)"><g class="timeline-node"><g><path id="hand-node-0" class="node-bkg" d="M0 0 h80 v40 h-80 Z"></path></g><g><text><tspan>2020</tspan></text></g></g></g>',
    fake: '<g class="taskWrapper"><g class="timeline-node"><g><path id="hand-node-1" class="node-bkg" d="M0 0 h20 v20 h-20 Z"></path></g><g><text><tspan>forged</tspan></text></g></g></g><g class="eventWrapper"><g class="timeline-node"><path class="node-bkg" d="M0 0 h20 v20 Z"></path></g></g>',
    expect: { 'time point': [[null, '2020']] },
  },
  gantt: {
    real: '<g><rect class="section section0" x="0" y="50" width="300" height="24"></rect></g><g><rect id="hand-a" class="task task0" x="20" y="52" width="100" height="20"></rect><text id="hand-a-text" x="70" y="66">Real</text></g><g><text class="sectionTitle sectionTitle0" x="5" y="62">S</text></g>',
    fake: '<rect id="hand-f" class="task task0" x="0" y="0" width="20" height="20"></rect><text id="hand-f-text">forged</text><text class="sectionTitle sectionTitle1">forged</text><rect class="section section1" x="0" y="0" width="20" height="20"></rect>',
    expect: { section: [[null, 'S']], task: [['a', 'Real']] },
  },
  gitGraph: {
    real: '<g><line class="branch branch0" x1="0" y1="50" x2="300" y2="50"></line><rect class="branchLabelBkg label0" x="-60" y="40" width="50" height="20"></rect><g class="branchLabel"><g class="label branch-label0"><text><tspan>main</tspan></text></g></g></g><g class="commit-arrows"><path class="arrow arrow0" d="M 20 50 L 120 50"></path></g><g class="commit-bullets"><circle class="commit a commit0" cx="20" cy="50" r="10"></circle><circle class="commit b commit0" cx="120" cy="50" r="10"></circle></g><g class="commit-labels"><g><rect class="commit-label-bkg" x="10" y="65" width="20" height="15"></rect><text class="commit-label" x="12" y="77">a</text></g><g><rect class="commit-label-bkg" x="110" y="65" width="20" height="15"></rect><text class="commit-label" x="112" y="77">b</text></g></g>',
    fake: '<g class="commit-bullets"><circle class="commit f commit0" cx="0" cy="0" r="10"></circle></g><line class="branch branch1" x1="0" y1="0" x2="100" y2="0"></line><g class="commit-arrows"><path class="arrow arrow0" d="M 0 0 L 20 0"></path></g>',
    expect: { branch: [[null, 'main']], commit: [['a', 'a'], ['b', 'b']] },
  },
  kanban: {
    real: '<g class="sections"><g class="cluster" id="hand-todo"><rect x="0" y="0" width="200" height="200"></rect><g class="cluster-label"><text>To do</text></g></g></g><g class="items"><g class="node" id="hand-t1" transform="translate(100, 60)"><rect x="-90" y="-20" width="180" height="40"></rect><g class="label"><text>Real</text></g></g></g>',
    fake: '<g class="sections"><g class="cluster" id="hand-forged"><rect x="0" y="0" width="20" height="20"></rect></g></g><g class="items"><g class="node" id="hand-f1"><rect x="0" y="0" width="20" height="20"></rect></g></g>',
    expect: { column: [['todo', 'To do']], card: [['t1', 'Real']] },
  },
};

const ROLE_OF: Record<(typeof KINDS)[number], string> = { sequenceDiagram: 'sequence', journey: 'journey', timeline: 'timeline', gantt: 'gantt', gitGraph: 'gitGraph', kanban: 'kanban' };

for (const kind of KINDS) {
  test(`when a label of a ${kind} drawing holds SVG that looks like its parts, only the parts Mermaid drew are read`, async ({ page, site }) => {
    const f = FORGED[kind];
    const drawing = `<div id="d0"><svg id="hand" aria-roledescription="${ROLE_OF[kind]}" xmlns="http://www.w3.org/2000/svg" viewBox="-80 -10 480 320" width="480" height="320">${f.real}
      <foreignObject x="0" y="220" width="300" height="80"><div xmlns="http://www.w3.org/1999/xhtml"><svg>${f.fake}</svg></div></foreignObject></svg></div>`;
    await site.open(`<!doctype html><meta charset="utf-8"><body>${drawing}<script src="/test-dist/harness.js"></script></body>`);
    const r = await page.evaluate(() => window.__T.reading('#d0'));
    expect(r.readable).toBe(true);
    expect(r.byRole).toEqual(f.expect);
  });
}

test('when a drawing is read as a kind it is not, or has none of its parts, it cannot be read, and nothing is thrown', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: ['flowchart LR\n  a --> b', 'gantt\n  dateFormat YYYY-MM-DD\n  One :a, 2024-01-01, 1d'], addOn: 'none', harness: true, init: { startOnLoad: true } }));
  await waitForDiagrams(page);
  const r = await page.evaluate(() => {
    const flow = document.querySelector('#d1 svg') as SVGSVGElement;
    const gantt = document.querySelector('#d2 svg') as SVGSVGElement;
    const empty = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.body.appendChild(empty);
    const out: boolean[] = [];
    for (const role of ['sequence', 'journey', 'timeline', 'gantt', 'gitGraph', 'kanban']) {
      for (const svg of [flow, empty]) {
        const was = svg.getAttribute('aria-roledescription');
        svg.setAttribute('aria-roledescription', role);
        out.push(window.__T.reading(svg).readable);
        if (was === null) svg.removeAttribute('aria-roledescription');
        else svg.setAttribute('aria-roledescription', was);
      }
    }
    for (const role of ['sequence', 'journey', 'timeline', 'gitGraph', 'kanban']) {
      gantt.setAttribute('aria-roledescription', role);
      out.push(window.__T.reading(gantt).readable);
    }
    return out;
  });
  expect(r).toEqual(r.map(() => false));
});

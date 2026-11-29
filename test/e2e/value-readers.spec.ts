import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { MISMATCHED, VALUE_CASES, type ValueCase, type ValueKind } from './support/value-samples';

/*
 * The readers of the kinds that show values and regions, on every supported Mermaid: the parts of
 * each sample in the order the source writes them, with their IDs, texts and numbers, what they
 * are drawn within, what hides with them and the lines between them, without changing the SVG; a
 * drawing its source does not match is not read.
 */

const KINDS: ValueKind[] = ['pie', 'xychart', 'quadrantChart', 'radar', 'packet', 'venn', 'cynefin', 'sankey', 'treemap'];
/** The role `#n` counts in each kind, or null when its parts are not numbered. */
const NUMBERED: Record<ValueKind, string | null> = { pie: 'slice', xychart: 'column', quadrantChart: 'point', radar: 'curve', packet: 'field', venn: null, cynefin: null, sankey: 'flow', treemap: null };
/** The svg's aria-roledescription for each kind. */
const ROLE_OF: Record<ValueKind, string> = { pie: 'pie', xychart: 'xychart', quadrantChart: 'quadrantChart', radar: 'radar', packet: 'packet', venn: 'venn', cynefin: 'cynefin', sankey: 'sankey', treemap: 'treemap' };

const page0 = (sources: string[]) => scriptPage({ diagrams: sources, addOn: 'none', harness: true, init: { startOnLoad: true, deterministicIds: true } });

function compare(c: ValueCase, r: ReturnType<typeof window.__T.reading>, edges: string[]): void {
  expect(r.readable, c.name).toBe(true);
  expect(r.same, `${c.name}: the SVG is not changed by reading it`).toBe(true);
  expect(r.byRole, c.name).toEqual(c.expect);
  for (const [key, of] of Object.entries(c.within ?? {})) expect(r.within[key], `${c.name}: ${key} is within`).toBe(of);
  for (const [key, n] of Object.entries(c.with ?? {})) expect(r.with[key], `${c.name}: ${key} hides`).toBe(n);
  expect([...r.links].sort(), `${c.name}: lines drawn while both ends are`).toEqual([...(c.links ?? [])].sort());
  if (c.edges) expect([...edges].sort(), `${c.name}: lines items follow`).toEqual([...c.edges].sort());
  expect(r.doubt, c.name).toBeNull();
}

for (const kind of KINDS) {
  const cases = VALUE_CASES.filter((c) => c.kind === kind);
  test(`when the ${kind} samples are drawn and read, each gives the parts of its source by role in the order written, with their IDs, texts, numbers, what they are in, what hides with them and the lines between them, and the SVG is not changed`, async ({ page, site }) => {
    await site.open(page0(cases.map((c) => c.source)));
    await waitForDiagrams(page);
    const read = await page.evaluate((n) => Array.from({ length: n }, (_, i) => {
      const svg = document.querySelector(`#d${i + 1} svg`) as SVGSVGElement;
      const map = window.__T.readDiagram(svg);
      // The lines items follow, by role and number.
      const keys = new Map<string, string>();
      const count = new Map<string, number>();
      for (const p of map?.parts ?? []) {
        const k = (count.get(p.role) ?? 0) + 1;
        count.set(p.role, k);
        keys.set(p.key, `${p.role}:${k}`);
      }
      return { reading: window.__T.reading(svg), edges: (map?.edges ?? []).map((e) => `${keys.get(e.from)}>${keys.get(e.to)}`) };
    }), cases.length);
    cases.forEach((c, i) => compare(c, read[i]!.reading, read[i]!.edges));
    // `#n` numbers the parts of one role, from 1, in the order written; the others have none.
    read.forEach(({ reading: r }, i) => {
      const roles = Object.entries(r.byRole).flatMap(([name, list]) => list.map(() => name));
      const role = NUMBERED[kind];
      const got = r.numbers.filter((_, k) => roles[k] === role);
      expect(got, cases[i]!.name).toEqual(got.map((_, k) => k + 1));
      expect(r.numbers.filter((_, k) => roles[k] !== role).every((n) => n === null), cases[i]!.name).toBe(true);
    });
  });

  test(`when the ${kind} samples are drawn, every part has a box, what hides with it and outlines it is Mermaid's own drawing, nothing of it is inside a label, and a line has points`, async ({ page, site }) => {
    await site.open(page0(cases.map((c) => c.source)));
    await waitForDiagrams(page);
    const bad = await page.evaluate((n) => {
      const out: string[] = [];
      for (let i = 1; i <= n; i++) {
        const svg = document.querySelector(`#d${i} svg`) as SVGSVGElement;
        const map = window.__T.readDiagram(svg);
        if (!map) {
          out.push(`d${i}: not read`);
          continue;
        }
        for (const p of map.parts) {
          const b = p.box;
          if (![b.x0, b.y0, b.x1, b.y1].every(Number.isFinite) || !(b.x1 >= b.x0 && b.y1 >= b.y0) || !(b.x1 - b.x0 > 0 || b.y1 - b.y0 > 0)) out.push(`d${i} ${p.key}: no box`);
          // A Venn diagram's text items are foreignObjects of Mermaid's own: they go with their area, and nothing inside them is taken.
          for (const el of [p.element, ...p.with, ...p.outline]) {
            if (!svg.contains(el) || el.parentElement?.closest('foreignObject')) out.push(`d${i} ${p.key}: ${el.tagName} is not Mermaid's own`);
          }
          if (p.outline.length === 0) out.push(`d${i} ${p.key}: nothing outlines it`);
        }
        for (const l of map.links) for (const el of l.with) if (!svg.contains(el)) out.push(`d${i} link: ${el.tagName} is not in the drawing`);
        for (const e of map.edges) if (e.points.length < 2 || !e.points.every((q) => q.every(Number.isFinite))) out.push(`d${i} edge ${e.from}>${e.to}: no points`);
      }
      return out;
    }, cases.length);
    expect(bad).toEqual([]);
  });
}

test('when a drawing is read with a source that does not match it (another order, other parts), it is not read, and nothing is thrown', async ({ page, site }) => {
  await site.open(page0(MISMATCHED.map((m) => m.drawn)));
  await waitForDiagrams(page);
  const r = await page.evaluate((reads) => reads.map((source, i) => {
    const svg = document.querySelector(`#d${i + 1} svg`) as SVGSVGElement;
    return [window.__T.reading(svg).readable, window.__T.reading(svg, source).readable];
  }), MISMATCHED.map((m) => m.read));
  expect(r, MISMATCHED.map((m) => m.kind).join(', ')).toEqual(MISMATCHED.map(() => [true, false]));
});

test('when a drawing of these kinds is read as another of them, or an empty svg as any of them, it cannot be read, and nothing is thrown', async ({ page, site }) => {
  const sources = KINDS.map((kind) => VALUE_CASES.find((c) => c.kind === kind)!.source);
  await site.open(page0(['flowchart LR\n  a --> b', ...sources]));
  await waitForDiagrams(page);
  const r = await page.evaluate(([roles, sources]) => {
    const out: string[] = [];
    const empty = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.body.appendChild(empty);
    const drawings = Array.from({ length: roles.length + 1 }, (_, i) => document.querySelector(`#d${i + 1} svg`) as SVGSVGElement);
    roles.forEach((role, k) => {
      for (const [i, svg] of [...drawings.entries(), [-1, empty] as const]) {
        if (i === k + 1) continue;
        const was = svg.getAttribute('aria-roledescription');
        svg.setAttribute('aria-roledescription', role);
        let readable: boolean;
        try {
          readable = window.__T.reading(svg, sources[k]!).readable;
        } catch (e) {
          out.push(`${role} on d${i + 1}: threw ${String(e)}`);
          readable = false;
        }
        if (readable) out.push(`${role} read d${i + 1}`);
        if (was === null) svg.removeAttribute('aria-roledescription');
        else svg.setAttribute('aria-roledescription', was);
      }
    });
    return out;
  }, [KINDS.map((k) => ROLE_OF[k]), sources] as const);
  expect(r).toEqual([]);
});

/**
 * Drawings made by hand in the shape Mermaid draws each kind, with, inside a label (a
 * foreignObject), SVG that looks like more of its parts.
 */
const FORGED: Record<ValueKind, { real: string; fake: string; source: string; expect: Record<string, [string | null, string][]> }> = {
  pie: {
    real: '<g transform="translate(150,110)"><g><circle class="pieOuterCircle" r="90"></circle><path class="pieCircle" fill="#ff0000" d="M0,-90A90,90,0,1,1,0,90L0,0Z"></path><text class="slice">60%</text></g><g class="legend" transform="translate(100,0)"><rect width="18" height="18" style="fill: #ff0000;"></rect><text>Real</text></g></g>',
    fake: '<path class="pieCircle" fill="#00ff00" d="M0,0L10,0Z"></path><text class="slice">1%</text><g class="legend"><rect width="18" height="18" style="fill: #00ff00;"></rect><text>Forged</text></g>',
    source: 'pie\n  "Real" : 1',
    expect: { slice: [[null, 'Real']] },
  },
  xychart: {
    real: '<g class="main"><g class="plot"><g class="bar-plot-0"><rect x="40" y="40" width="40" height="100"></rect></g></g><g class="bottom-axis"><g class="label"><text x="60" y="160" text-anchor="middle">Real</text></g></g></g>',
    fake: '<g class="main"><g class="plot"><g class="bar-plot-1"><rect x="0" y="0" width="10" height="10"></rect></g></g></g><g class="bar-plot-2"><rect x="0" y="0" width="10" height="10"></rect></g>',
    source: 'xychart-beta\n  x-axis [Real]\n  bar [1]',
    expect: { column: [[null, 'Real']] },
  },
  quadrantChart: {
    real: '<g class="main"><g class="quadrants"><g class="quadrant"><rect x="100" y="0" width="100" height="100"></rect><text>One</text></g><g class="quadrant"><rect x="0" y="0" width="100" height="100"></rect><text></text></g><g class="quadrant"><rect x="0" y="100" width="100" height="100"></rect><text></text></g><g class="quadrant"><rect x="100" y="100" width="100" height="100"></rect><text></text></g></g><g class="data-points"><g class="data-point"><circle cx="50" cy="150" r="5"></circle><text x="50" y="165">Real</text></g></g></g>',
    fake: '<g class="data-points"><g class="data-point"><circle cx="5" cy="5" r="5"></circle><text>Forged</text></g></g><g class="quadrants"><g class="quadrant"><rect width="5" height="5"></rect></g></g>',
    source: 'quadrantChart\n  quadrant-1 One\n  Real: [0.25, 0.25]',
    expect: { quadrant: [[null, 'One'], [null, ''], [null, ''], [null, '']], point: [[null, 'Real']] },
  },
  radar: {
    real: '<g transform="translate(150,110)"><line class="radarAxisLine" x1="0" y1="0" x2="0" y2="-90"></line><text class="radarAxisLabel" x="0" y="-95">A</text><line class="radarAxisLine" x1="0" y1="0" x2="80" y2="40"></line><text class="radarAxisLabel" x="85" y="45">B</text><line class="radarAxisLine" x1="0" y1="0" x2="-80" y2="40"></line><text class="radarAxisLabel" x="-85" y="45">C</text><path class="radarCurve-0" d="M0,-50L40,20L-40,20Z"></path><g><rect class="radarLegendBox-0" width="12" height="12"></rect><text>Real</text></g></g>',
    fake: '<path class="radarCurve-1" d="M0,0L10,0Z"></path><line class="radarAxisLine" x1="0" y1="0" x2="5" y2="5"></line><text class="radarAxisLabel">F</text><g><rect class="radarLegendBox-1" width="12" height="12"></rect><text>Forged</text></g>',
    source: 'radar-beta\n  axis a["A"], b["B"], c["C"]\n  curve r["Real"]{1, 2, 3}',
    expect: { axis: [['a', 'A'], ['b', 'B'], ['c', 'C']], curve: [['r', 'Real']] },
  },
  packet: {
    real: '<g><rect class="packetBlock" x="10" y="10" width="200" height="30"></rect><text class="packetLabel" x="110" y="25">Real</text><text class="packetByte start" x="12" y="8">0</text><text class="packetByte end" x="200" y="8">15</text></g>',
    fake: '<g><rect class="packetBlock" x="0" y="0" width="20" height="20"></rect><text class="packetLabel">Forged</text><text class="packetByte start">16</text></g>',
    source: 'packet-beta\n  0-15: "Real"',
    expect: { field: [[null, 'Real']] },
  },
  venn: {
    real: '<g><g class="venn-area venn-circle" data-venn-sets="A"><path d="M50,100a50,50,0,1,0,100,0a50,50,0,1,0,-100,0"></path><text class="label" x="100" y="100">Real</text></g></g>',
    fake: '<g class="venn-area venn-circle" data-venn-sets="F"><path d="M0,0a5,5,0,1,0,10,0a5,5,0,1,0,-10,0"></path><text>Forged</text></g>',
    source: 'venn-beta\n  set A["Real"]',
    expect: { set: [['A', 'Real']] },
  },
  cynefin: {
    real: '<g><g class="cynefin-backgrounds"><rect class="cynefinDomain" x="0" y="0" width="100" height="100"></rect><rect class="cynefinDomain" x="100" y="0" width="100" height="100"></rect><rect class="cynefinDomain" x="0" y="100" width="100" height="100"></rect><rect class="cynefinDomain" x="100" y="100" width="100" height="100"></rect></g><path class="cynefinConfusion" d="M70,100a30,20,0,1,0,60,0a30,20,0,1,0,-60,0"></path><g class="cynefin-labels"><text class="cynefinDomainLabel" x="50" y="20">Complex</text><text class="cynefinDomainLabel" x="150" y="20">Complicated</text><text class="cynefinDomainLabel" x="50" y="120">Chaotic</text><text class="cynefinDomainLabel" x="150" y="120">Clear</text><text class="cynefinDomainLabel" x="100" y="100">Confusion</text></g><g class="cynefin-items"><g><rect class="cynefinItem" x="20" y="40" width="60" height="16"></rect><text class="cynefinItemText" x="50" y="52">Real</text></g></g></g>',
    fake: '<g class="cynefin-items"><g><rect class="cynefinItem" width="5" height="5"></rect><text class="cynefinItemText">Forged</text></g></g><path class="cynefinArrowLine" d="M0,0L10,10"></path>',
    source: 'cynefin-beta\n  complex\n    "Real"',
    expect: { domain: [[null, 'Complex'], [null, 'Complicated'], [null, 'Chaotic'], [null, 'Clear'], [null, 'Confusion']], item: [[null, 'Real']] },
  },
  sankey: {
    real: '<g class="nodes"><g class="node"><rect x="10" y="10" width="10" height="100"></rect></g><g class="node"><rect x="200" y="10" width="10" height="100"></rect></g></g><g class="node-labels"><text x="25" y="60">A</text><text x="195" y="60">B</text></g><g class="links"><g class="link"><path d="M20,60C110,60,110,60,200,60" stroke-width="100"></path></g></g>',
    fake: '<g class="nodes"><g class="node"><rect x="0" y="0" width="5" height="5"></rect></g></g><g class="node-labels"><text>Forged</text></g><g class="links"><g class="link"><path d="M0,0C1,1,2,2,3,3"></path></g></g>',
    source: 'sankey-beta\nA,B,1',
    expect: { node: [[null, 'A'], [null, 'B']], flow: [[null, '']] },
  },
  treemap: {
    real: '<g class="treemapContainer"><g class="treemapSection"><rect class="treemapSection" x="0" y="0" width="300" height="200"></rect></g><g class="treemapSection"><rect class="treemapSection" x="5" y="5" width="290" height="190"></rect><text class="treemapSectionLabel" x="10" y="20">Real</text></g><g class="treemapNode treemapLeafGroup"><rect class="treemapLeaf" x="10" y="30" width="280" height="160"></rect><text class="treemapLabel" x="150" y="110">Leaf</text></g></g>',
    fake: '<g class="treemapContainer"><g class="treemapNode treemapLeafGroup"><rect class="treemapLeaf" width="5" height="5"></rect><text class="treemapLabel">Forged</text></g></g>',
    source: 'treemap-beta\n"Real"\n    "Leaf": 1',
    expect: { section: [[null, 'Real']], leaf: [[null, 'Leaf']] },
  },
};

for (const kind of KINDS) {
  test(`when a label of a ${kind} drawing holds SVG that looks like its parts, only the parts Mermaid drew are read`, async ({ page, site }) => {
    const f = FORGED[kind];
    const drawing = `<div id="d0"><svg id="hand" aria-roledescription="${ROLE_OF[kind]}" xmlns="http://www.w3.org/2000/svg" viewBox="-120 -120 520 440" width="520" height="440">${f.real}
      <foreignObject x="0" y="220" width="300" height="80"><div xmlns="http://www.w3.org/1999/xhtml"><svg>${f.fake}</svg></div></foreignObject></svg></div>`;
    await site.open(`<!doctype html><meta charset="utf-8"><body>${drawing}<script src="/test-dist/harness.js"></script></body>`);
    const r = await page.evaluate((source) => window.__T.reading('#d0', source), f.source);
    expect(r.readable).toBe(true);
    expect(r.byRole).toEqual(f.expect);
  });
}

/** For the kinds whose readers read the source, a line of about 40,000 characters that a pattern which backtracks would take seconds over. */
const LONG_LINES: { kind: ValueKind; head: string; line: string }[] = [
  { kind: 'pie', head: 'pie', line: `  "a" : ${'1'.repeat(40_000)}x` },
  { kind: 'quadrantChart', head: 'quadrantChart', line: `  a${' '.repeat(40_000)}b` },
  { kind: 'radar', head: 'radar-beta', line: `  axis ${'a'.repeat(40_000)} b` },
  { kind: 'packet', head: 'packet-beta', line: `  ${'1'.repeat(40_000)}x` },
  { kind: 'treemap', head: 'treemap-beta', line: `"x"${' '.repeat(40_000)}y` },
  { kind: 'venn', head: 'venn-beta', line: `  set ${'a '.repeat(20_000)}` },
  { kind: 'cynefin', head: 'cynefin-beta', line: `  "${' '.repeat(40_000)}` },
  { kind: 'sankey', head: 'sankey-beta', line: `"${'a'.repeat(40_000)}` },
];

test('when a reader is given a source with a very long line it cannot read, it reads the source at once rather than backtracking over the line', async ({ page, site }) => {
  const sources = LONG_LINES.map((l) => VALUE_CASES.find((c) => c.kind === l.kind)!.source);
  await site.open(page0(sources));
  await waitForDiagrams(page);
  const took = await page.evaluate((long) => long.map(({ head, line }, i) => {
    const svg = document.querySelector(`#d${i + 1} svg`) as SVGSVGElement;
    const t0 = performance.now();
    const r = window.__T.reading(svg, `${head}\n${line}`);
    return { ms: performance.now() - t0, same: r.same };
  }), LONG_LINES);
  took.forEach((t, i) => {
    expect(t.same, LONG_LINES[i]!.kind).toBe(true);
    expect(t.ms, LONG_LINES[i]!.kind).toBeLessThan(500);
  });
});

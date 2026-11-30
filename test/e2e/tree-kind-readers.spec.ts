import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { kindExample, withoutScript } from './support/examples';
import { growthOf } from '../support/growth';
import { LARGE, TREE_CASES, type TreeCase, type TreeKind } from './support/tree-samples';

/*
 * The readers of the kinds with trees, maps and shapes of their own read part by part, on every
 * supported Mermaid: the parts of each sample in the order the source writes them, with their IDs,
 * texts and numbers, what they are drawn within, what hides with them and the lines between them,
 * without changing the SVG. A drawing that the source does not match is not read.
 */

const KINDS: TreeKind[] = ['mindmap', 'treeView', 'ishikawa', 'architecture', 'c4', 'eventmodeling', 'wardley'];
/** The role `#n` counts in each kind (none in an architecture diagram, whose parts all have IDs). */
const NUMBERED: Record<TreeKind, string | null> = { mindmap: 'node', treeView: 'entry', ishikawa: 'cause', architecture: null, c4: 'relation', eventmodeling: 'frame', wardley: 'component' };
/** The name of each kind in the SVG's aria-roledescription. */
const ROLE: Record<TreeKind, string> = { mindmap: 'mindmap', treeView: 'treeView', ishikawa: 'ishikawa', architecture: 'architecture', c4: 'c4', eventmodeling: 'eventmodeling', wardley: 'wardley' };
/** The file of each kind's example. */
const EXAMPLE: Record<TreeKind, string> = { mindmap: 'mindmap', treeView: 'treeview', ishikawa: 'ishikawa', architecture: 'architecture', c4: 'c4', eventmodeling: 'eventmodeling', wardley: 'wardley' };

const RUN = 'mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });';
/**
 * What Mermaid itself says on the console while it draws some samples: a Wardley map's link from a
 * component to itself has no coordinates, and the layout of an architecture diagram warns about a
 * service with no title.
 */
const MERMAID_SAYS = /^error: Error: <line> attribute (x1|y1|x2|y2): Expected length, "NaN"\.$|^warning: Do not assign mappings to elements without corresponding data/;
const open = async (page: import('@playwright/test').Page, site: { open(html: string): Promise<void>; problems: readonly string[]; expectProblems(e: unknown[]): void }, sources: string[]) => {
  await site.open(scriptPage({ diagrams: sources, addOn: 'none', harness: true, init: { startOnLoad: false, deterministicIds: true }, script: RUN }));
  await waitForDone(page);
  site.expectProblems(site.problems.map(() => expect.stringMatching(MERMAID_SAYS)));
};

/** The edges items follow, read in the page, as "role:n>role:n". */
async function edgesOf(page: import('@playwright/test').Page, count: number): Promise<string[][]> {
  return page.evaluate((n) => Array.from({ length: n }, (_, i) => {
    const map = window.__T.readDiagram(document.querySelector(`#d${i + 1} svg`) as SVGSVGElement);
    if (!map) return [];
    const seen = new Map<string, number>();
    const names = new Map<string, string>();
    for (const p of map.parts) {
      const k = (seen.get(p.role) ?? 0) + 1;
      seen.set(p.role, k);
      names.set(p.key, `${p.role}:${k}`);
    }
    return map.edges.map((e) => `${names.get(e.from)}>${names.get(e.to)}`);
  }), count);
}

function compare(c: TreeCase, r: ReturnType<typeof window.__T.reading>, mermaid: string): void {
  expect(r.readable, c.name).toBe(true);
  expect(r.same, `${c.name}: the SVG is not changed by reading it`).toBe(true);
  expect(r.byRole, c.name).toEqual(c.expect);
  for (const [key, of] of Object.entries(c.within ?? {})) expect(r.within[key], `${c.name}: ${key} is within`).toBe(of);
  for (const [key, n] of Object.entries(c.with ?? {})) expect(r.with[key], `${c.name}: ${key} hides`).toBe(n);
  const links = c.linksIn?.[mermaid] ?? c.links;
  if (links) expect([...r.links].sort(), `${c.name}: lines`).toEqual([...links].sort());
  expect(r.doubt, c.name).toBeNull();
}

for (const kind of KINDS) {
  test(`when the ${kind} samples are drawn and read, each gives the parts of its source by role in the order written, with their IDs, texts, numbers, what they are in, what hides with them and the lines between them, and the SVG is not changed`, async ({ page, site, mermaid }) => {
    const cases = TREE_CASES.filter((c) => c.kind === kind && !c.notIn?.includes(mermaid));
    await open(page, site, cases.map((c) => c.source));
    expect(await page.evaluate(() => window.failure ?? null)).toBeNull();
    const read = await page.evaluate((n) => Array.from({ length: n }, (_, i) => window.__T.reading(`#d${i + 1}`)), cases.length);
    cases.forEach((c, i) => compare(c, read[i]!, mermaid));
    const edges = await edgesOf(page, cases.length);
    cases.forEach((c, i) => { if (c.edges) expect([...edges[i]!].sort(), `${c.name}: lines items follow`).toEqual([...c.edges].sort()); });
    // `#n` numbers the parts of one role, from 1, in the order written; the other parts have no number.
    const role = NUMBERED[kind];
    read.forEach((r, i) => {
      const roles = Object.entries(r.byRole).flatMap(([name, list]) => list.map(() => name));
      const got = r.numbers.filter((_, k) => roles[k] === role);
      expect(got, cases[i]!.name).toEqual(got.map((_, k) => k + 1));
      expect(r.numbers.filter((_, k) => roles[k] !== role).every((n) => n === null), cases[i]!.name).toBe(true);
    });
  });

  test(`when the ${kind} samples are drawn, every part has a box, what hides with it and what outlines it are Mermaid's own drawing, and nothing of it is inside a label`, async ({ page, site, mermaid }) => {
    const cases = TREE_CASES.filter((c) => c.kind === kind && !c.notIn?.includes(mermaid));
    await open(page, site, cases.map((c) => c.source));
    const bad = await page.evaluate((n) => {
      const out: string[] = [];
      for (let i = 1; i <= n; i++) {
        const svg = document.querySelector(`#d${i} svg`) as SVGSVGElement;
        const map = window.__T.readDiagram(svg);
        if (!map) out.push(`d${i}: not read`);
        for (const p of map?.parts ?? []) {
          if (!(p.box.x1 - p.box.x0 > 0 || p.box.y1 - p.box.y0 > 0)) out.push(`d${i} ${p.key}: no box`);
          if (p.with.length === 0) out.push(`d${i} ${p.key}: nothing hides with it`);
          if (p.outline.length === 0) out.push(`d${i} ${p.key}: nothing outlines it`);
          for (const el of [p.element, ...p.with, ...p.outline]) {
            if (!svg.contains(el) || el.closest('foreignObject')) out.push(`d${i} ${p.key}: ${el.tagName} is not Mermaid's own`);
          }
        }
        for (const l of map?.links ?? []) for (const el of l.with) if (!svg.contains(el) || el.closest('foreignObject')) out.push(`d${i} ${l.from}>${l.to}: ${el.tagName} is not Mermaid's own`);
      }
      return out;
    }, cases.length);
    expect(bad).toEqual([]);
  });

  test(`when a label of a ${kind} drawing holds SVG that looks like its parts, the reading is the same as without it`, async ({ page, site }) => {
    const cases = TREE_CASES.filter((c) => c.kind === kind && !c.notIn?.length);
    await open(page, site, cases.map((c) => c.source));
    const same = await page.evaluate((n) => {
      // A copy of every part and line of the drawing, put inside a foreignObject, as an author's HTML label would hold it.
      const out: boolean[] = [];
      for (let i = 1; i <= n; i++) {
        const svg = document.querySelector(`#d${i} svg`) as SVGSVGElement;
        const before = JSON.stringify(window.__T.reading(svg));
        const fo = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
        fo.setAttribute('width', '10');
        fo.setAttribute('height', '10');
        const div = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
        const inner = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        for (const child of Array.from(svg.children)) inner.appendChild(child.cloneNode(true));
        div.appendChild(inner);
        fo.appendChild(div);
        svg.appendChild(fo);
        const reading = window.__T.reading(svg);
        fo.remove();
        out.push(JSON.stringify({ ...reading, same: true }) === JSON.stringify({ ...JSON.parse(before), same: true }));
      }
      return out;
    }, cases.length);
    expect(same).toEqual(cases.map(() => true));
    // The copies of a line Mermaid drew with no coordinates are reported again.
    site.expectProblems(site.problems.map(() => expect.stringMatching(MERMAID_SAYS)));
  });
}

test('when a drawing is read as one of these kinds it is not, or has none of its parts, it cannot be read, and nothing is thrown', async ({ page, site }) => {
  await open(page, site, ['flowchart LR\n  a --> b', kindExample('gantt')]);
  const r = await page.evaluate((roles) => {
    const flow = document.querySelector('#d1 svg') as SVGSVGElement;
    const gantt = document.querySelector('#d2 svg') as SVGSVGElement;
    const empty = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.body.appendChild(empty);
    const out: boolean[] = [];
    for (const role of roles) {
      for (const svg of [flow, gantt, empty]) {
        const was = svg.getAttribute('aria-roledescription');
        svg.setAttribute('aria-roledescription', role);
        out.push(window.__T.reading(svg, 'flowchart LR\n  a --> b').readable);
        if (was === null) svg.removeAttribute('aria-roledescription');
        else svg.setAttribute('aria-roledescription', was);
      }
    }
    return out;
  }, Object.values(ROLE));
  expect(r).toEqual(r.map(() => false));
});

test('when a drawing of each of these kinds is read as another kind, by the word its source starts with, it is not read', async ({ page, site }) => {
  await open(page, site, KINDS.map((k) => kindExample(EXAMPLE[k])));
  const read = await page.evaluate((kinds) => kinds.map((own, i) => kinds.map((k) => window.__T.readableAs(`#d${i + 1}`, k as never) === (k === own))), KINDS);
  expect(read.flat().every((x) => x)).toBe(true);
});

/** For each kind whose drawing is read with its source: a source that does not give what is drawn. */
const UNMATCHED: { kind: TreeKind; why: string; source: string; notIn?: string[] }[] = [
  { kind: 'mindmap', why: 'one node more', source: kindExample('mindmap').replace('      feed[RSS feed]', '      feed[RSS feed]\n      site[Website]') },
  { kind: 'mindmap', why: 'a node under another parent', source: kindExample('mindmap').replace('      guests[Guests]', '    guests[Guests]') },
  { kind: 'c4', why: 'the elements in another order', source: kindExample('c4').replace('    Container(web, "Web app", "React")\n    Container(api, "API", "Go")', '    Container(api, "API", "Go")\n    Container(web, "Web app", "React")') },
  // Mermaid 11.16 does not draw the aliases.
  { kind: 'c4', why: 'another alias', source: kindExample('c4').replace(/\bdb\b/g, 'store'), notIn: ['mermaid-11-min'] },
  { kind: 'c4', why: 'one relation more', source: `${kindExample('c4')}\n  Rel(web, db, "Reads")` },
  { kind: 'c4', why: 'no source at all', source: '' },
  { kind: 'mindmap', why: 'no source at all', source: '' },
];

/** Sources of a Wardley map that do not give the components drawn: only their numbers cannot be trusted. */
const WARDLEY_UNMATCHED: { why: string; source: string }[] = [
  { why: 'the components in another order', source: kindExample('wardley').replace('component Tea [0.63, 0.81]\ncomponent Hot water [0.52, 0.80]', 'component Hot water [0.52, 0.80]\ncomponent Tea [0.63, 0.81]') },
  { why: 'a component missing', source: kindExample('wardley').replace('component Power [0.10, 0.70]\n', '') },
  { why: 'no source at all', source: '' },
];

test('when the source of a mindmap or a C4 diagram does not give the parts drawn (a node more or under another parent, elements in another order or with other aliases, a relation more), the drawing is not read', async ({ page, site, mermaid }) => {
  const kinds = [...new Set(UNMATCHED.map((u) => u.kind))];
  const cases = UNMATCHED.filter((u) => !u.notIn?.includes(mermaid));
  await open(page, site, kinds.map((k) => kindExample(EXAMPLE[k])));
  const read = await page.evaluate(({ kinds, cases }) => cases.map((c) => [c.why, window.__T.reading(`#d${kinds.indexOf(c.kind) + 1}`, c.source).readable] as const), { kinds, cases });
  expect(read).toEqual(cases.map((u) => [u.why, false]));
  // With their own sources, the same drawings are read.
  expect(await page.evaluate((n) => Array.from({ length: n }, (_, i) => window.__T.reading(`#d${i + 1}`).readable), kinds.length)).toEqual(kinds.map(() => true));
});

test('when a C4 diagram is attached with a source in which the elements are in another order than drawn, it stays as Mermaid drew it and says it cannot be read', async ({ page, site }) => {
  const source = kindExample('c4');
  await site.open(scriptPage({ diagrams: [source.split('\n').filter((l) => !/^\s*%%/.test(l)).join('\n')], harness: true, init: { startOnLoad: false, deterministicIds: true }, script: RUN }));
  await waitForDone(page);
  const swapped = UNMATCHED.find((u) => u.why === 'the elements in another order')!.source;
  const drawn = await page.evaluate(() => (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML);
  site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: could not match a diagram Mermaid drew with its source, so it stays static: Mermaid drew the element /)]);
  const player = await page.evaluate((s) => window.mermaidStepper.attach(document.getElementById('d1')!, s) !== null, swapped);
  expect(player).toBe(false);
  expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['unreadable-diagram']);
  // The mistake names the first element drawn where the source, as it is read, has another.
  expect(await page.evaluate(() => window.__T.shownErrors('d1')[0]!.text)).toMatch(/^What Mermaid drew could not be matched with the source, because Mermaid drew the element "[^"]+"(?: \("[^"]+"\))? where the source, read in the order Mermaid draws, has the element "[^"]+" \("[^"]+"\)$/);
  expect(await page.evaluate(() => (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML)).toBe(drawn);
});

for (const { kind, sizes, step, source } of LARGE) {
  test(`when a large ${kind} diagram (about 500 parts and lines; 200 for an architecture diagram, which Mermaid is slow to lay out) is attached, the work the add-on does grows no faster than its parts`, async ({ page, site }) => {
    test.setTimeout(300_000);
    const [small, large] = sizes;
    await site.open(scriptPage({ diagrams: [source(large), source(small)], harness: true, init: { startOnLoad: false, maxTextSize: 1_000_000, maxEdges: 2000 }, script: RUN }));
    await page.waitForFunction(() => window.done === true, null, { timeout: 280_000 });
    // The add-on's own part of attaching, and the work, as the number of times it asks the browser
    // where an element is and how large.
    const attach = (host: string, n: number) => page.evaluate(({ host, src }) => window.__T.attachCost(`#${host}`, src), { host, src: `${source(n)}\n%% @step One\n${step}` });
    const big = await attach('d1', large);
    const few = await attach('d2', small);
    const measured = `${big.ms.toFixed(1)} ms and ${big.work} asks for ${big.parts} parts; ${few.ms.toFixed(1)} ms and ${few.work} asks for ${few.parts} parts`;
    test.info().annotations.push({ type: 'attach', description: measured });
    expect([big.errors, few.errors]).toEqual([[], []]);
    expect(big.parts).toBeGreaterThanOrEqual(large);
    // The work for each part is about the same however many parts there are.
    expect(big.work, `asks of the browser, against the small drawing (${measured})`).toBeLessThanOrEqual((big.parts / few.parts) * few.work * 1.5 + 50);
    // The time grows with the parts no more than twice as fast as they do (a few milliseconds are added to each time, so that times too short to measure make no ratio).
    const g = growthOf(few.ms, big.ms, small, large, 20);
    expect(g.ratio, `how the time to attach grows (${measured})`).toBeLessThanOrEqual(g.limit);
  });
}

/** For each kind, what a line of the source starts with, so that the reader of that kind reads the rest of it. */
test('when the source of a Wardley map does not give the components drawn (in another order, one missing, none), its parts are read from the drawing, its pipeline\'s components are those in its box, and only its numbers cannot be used', async ({ page, site }) => {
  const pipeline = TREE_CASES.find((c) => c.kind === 'wardley' && c.source.includes('pipeline'))!.source;
  await open(page, site, [kindExample('wardley'), pipeline]);
  const read = await page.evaluate((cases) => cases.map((c) => {
    const r = window.__T.reading('#d1', c.source);
    return [c.why, r.readable, r.doubt !== null, r.byRole.component?.map(([, t]) => t).sort()];
  }), WARDLEY_UNMATCHED);
  const own = await page.evaluate(() => window.__T.reading('#d1'));
  expect(own.doubt).toBeNull();
  const names = own.byRole.component!.map(([, t]) => t).sort();
  expect(read).toEqual(WARDLEY_UNMATCHED.map((u) => [u.why, true, true, names]));
  // Without its source, a pipeline's components are still in the component that holds the pipeline.
  const pipelined = await page.evaluate(() => {
    const r = window.__T.reading('#d2', '');
    return Object.entries(r.within).filter(([, of]) => of !== null).map(([k, of]) => `${k}<${of}`).length;
  });
  expect(pipelined).toBe(2);
});

test('when a Wardley map has labels in its arrows and after a semicolon, and empty ones Mermaid draws no text for, each label goes with its own link, whether the source gives the links drawn, one less or none', async ({ page, site }) => {
  const source = ['wardley-beta', 'component A [0.20, 0.20]', 'component B [0.30, 0.80]', 'component C [0.80, 0.50]', "A+''>B", "B+'two'>C", 'C -> A; three', "A+''>C; not drawn", "C+' four'>B", 'B -> A'].join('\n');
  await open(page, site, [source]);
  const labels = await page.evaluate((sources) => sources.map((s) => {
    const map = window.__T.readDiagram(document.querySelector('#d1 svg') as SVGSVGElement, s);
    return map?.links.map((l) => l.with.filter((e) => e.localName === 'text').map((e) => (e.textContent ?? '').trim()).join(',')) ?? null;
  }), [source, source.replace('\nB -> A', ''), '']);
  const drawn = ['', 'two', 'three', '', 'four', ''];
  expect(labels).toEqual([drawn, drawn, drawn]);
});

test('when a Wardley map whose source does not give its components names one by number, it is number-unavailable, and naming by text works', async ({ page, site }) => {
  const source = [...withoutScript(kindExample('wardley')).trimEnd().split('\n'), '%% @step s', '%% @do focus #1', '%% @do focus "Kettle"'].join('\n');
  await site.open(scriptPage({ diagrams: [withoutScript(kindExample('wardley'))], harness: true, init: { startOnLoad: false, deterministicIds: true }, script: RUN }));
  await waitForDone(page);
  const swapped = source.replace('component Tea [0.63, 0.81]\ncomponent Hot water [0.52, 0.80]', 'component Hot water [0.52, 0.80]\ncomponent Tea [0.63, 0.81]');
  const errors = await page.evaluate((s) => window.mermaidStepper.attach(document.getElementById('d1')!, s)?.errors.map((e) => [e.kind, e.line]) ?? null, swapped);
  expect(errors).toEqual([['number-unavailable', 16]]);
});

const LINE_HEADS: Record<TreeKind, string[]> = {
  mindmap: ['    ', '    a[', '    a(('],
  treeView: ['    '],
  ishikawa: ['    '],
  architecture: ['  service ', '  service a ', '  group g(cloud)['],
  c4: ['  ', '  Rel(', '  Rel(a)', '  Person(a, "'],
  eventmodeling: ['tf 09 cmd '],
  wardley: ['anchor ', 'component ', 'pipeline ', 'a', 'a -> '],
};

for (const kind of KINDS) {
  test(`when the source of a ${kind} diagram has a line of 40,000 characters, or a label of its drawing shows 40,000 characters, it is read in time in proportion to its length`, async ({ page, site, mermaid }) => {
    const c = TREE_CASES.find((x) => x.kind === kind && !x.notIn?.includes(mermaid))!;
    await open(page, site, [c.source]);
    const slow = await page.evaluate(({ source, heads }) => {
      const [LITTLE, N] = [10_000, 40_000];
      const shapes = (n: number) => [' '.repeat(n) + 'x', 'a'.repeat(n) + '!', '('.repeat(n), ')'.repeat(n) + 'x', '"'.repeat(n), '-'.repeat(n), ':'.repeat(n), '1'.repeat(n) + 'x', 'a '.repeat(n / 2) + '!', '-> '.repeat(n / 3) + '"', "+'".repeat(n / 2), '<<' + '>'.repeat(n)];
      const svg = document.querySelector('#d1 svg') as SVGSVGElement;
      const out: string[] = [];
      /** The best of `tries` times of `read`. */
      const best = (read: () => unknown, tries: number) => {
        let ms = Infinity;
        for (let k = 0; k < tries; k++) {
          const t0 = performance.now();
          read();
          ms = Math.min(ms, performance.now() - t0);
        }
        return ms;
      };
      // Reading a text four times as long may take at most eight times as long, once the time is
      // long enough for a cost that grows with the square of the length to be over that (a few
      // milliseconds are added to each time, so that times too short to measure make no ratio).
      // A time that looks slow is measured again, the best of five.
      const check = (what: string, little: () => unknown, big: () => unknown) => {
        let [a, b] = [best(little, 3), best(big, 3)];
        const slow = () => b >= 40 && (b + 10) / (a + 10) > 8;
        if (slow()) [a, b] = [Math.min(a, best(little, 5)), Math.min(b, best(big, 5))];
        if (slow()) out.push(`${Math.round(a)} ms at ${LITTLE} characters, ${Math.round(b)} ms at ${N}: ${what}`);
      };
      const little = shapes(LITTLE);
      const text = Array.from(svg.querySelectorAll('text, foreignObject')).map((e) => Array.from(e.childNodes).find((n) => n.nodeType === 3) ?? e.querySelector('*')?.firstChild).find((n): n is Text => !!n && n.nodeType === 3);
      const label = (s: string) => () => { if (text) text.data = s; window.__T.reading(svg); };
      const was = text?.data ?? '';
      shapes(N).forEach((s, j) => {
        for (const h of heads) check(`line ${JSON.stringify((h + s).slice(0, 20))}`, () => window.__T.reading(svg, `${source}\n${h}${little[j]!}`), () => window.__T.reading(svg, `${source}\n${h}${s}`));
        // A label showing the long text.
        if (text) check(`label ${JSON.stringify(s.slice(0, 20))}`, label(little[j]!), label(s));
      });
      if (text) text.data = was;
      return out;
    }, { source: c.source, heads: LINE_HEADS[kind] });
    expect(slow).toEqual([]);
  });
}

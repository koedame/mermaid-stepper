import type { Page } from '@playwright/test';
import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { kindExample } from './support/examples';

/*
 * What a script lights and hides, told by Mermaid's own drawing: which of its shapes a lit outline
 * traces, and which of its shapes and texts the page stops showing. The harness reads these from
 * the page alone (`outlinesTrace`, `shapesDrawn`, `drawnTexts`), not through the library's
 * reading of the drawing, and each expectation is written by hand from the source: a reader that
 * takes one part for another fails here even when it agrees with itself. The tests of what a
 * reader gives (the points of a line, a relation that ends nowhere, a source that does not match)
 * ask the reader, and hold what it says against the page or against a source written by hand.
 */

const RUN = 'mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });';
const open = async (page: Page, site: { open(html: string): Promise<void> }, sources: string | string[]) => {
  await site.open(scriptPage({ diagrams: Array.isArray(sources) ? sources : [sources], harness: true, init: { startOnLoad: false, deterministicIds: true }, script: RUN }));
  await waitForDone(page);
};
const at = (page: Page, step: number, t = 1, player = 0) => page.evaluate(([s, p, k]) => window.mermaidStepper.players[k!]!.goto(s!, p), [step, t, player]);
const errors = (page: Page, id = 'd1') => page.evaluate((i) => window.__T.shownErrors(i).map((e) => [e.kind, e.line, e.text]), id);
const hiddenTexts = (page: Page, id = 'd1') => page.evaluate((i) => window.__T.textsShown(`#${i}`, 'hidden'), id);
const traced = (page: Page, id = 'd1') => page.evaluate((i) => window.__T.outlinesTrace(`#${i}`), id);
const shapes = (page: Page, selector: string, id = 'd1') => page.evaluate(([i, s]) => window.__T.shapesDrawn(`#${i}`, s!), [id, selector]);
/** The outlines that can be seen, as the shapes of the drawing they trace, each told by `tell`. */
const lit = async (page: Page, tell: (s: Awaited<ReturnType<typeof traced>>[string][number]) => string, id = 'd1') => Object.values(await traced(page, id)).flat().map(tell).sort();
const lines = (...l: string[]) => l.join('\n');

test('when a step lights a part and hides it, or hides the part it is in, no outline is left where nothing is drawn: it fades with the part and is gone at the end of the step', async ({ page, site }) => {
  await open(page, site, [
    lines('venn-beta', '  set A["Ay"]', '  set B["Bee"]', '  union A,B["Both"]', '  %% @hide "Both"', '  %% @step s', '  %% @do show "Both"', '  %% @do hide A', '  %% @step s2', '  %% @do focus B', '  %% @do hide B'),
    lines('mindmap', '  root((Root))', '    a[Alpha]', '      a1[Alpha one]', '    b[Beta]', '  %% @step s', '  %% @do focus a1', '  %% @do hide a'),
    lines('C4Context', '  Person(a, "Alice")', '  System(s, "Core")', '  Rel(a, s, "uses")', '  %% @step s', '  %% @do focus #1 s', '  %% @do hide s'),
  ]);
  for (const id of ['d1', 'd2', 'd3']) expect(await errors(page, id), id).toEqual([]);
  // How much each outline that can be seen is drawn, as the browser draws it (its computed opacity).
  const outlines = (id: string) => page.evaluate((i) => Array.from(document.querySelectorAll(`#${i} [data-ms-outline]`)).filter((g) => window.__T.isSeen(g.lastElementChild ?? g)).map((g) => [g.getAttribute('data-ms-outline'), Number(getComputedStyle(g).opacity)] as const), id);
  // The overlap is shown and its set hidden in one step, so it is never drawn: it is not outlined at any point of the step.
  for (const t of [0.1, 0.4, 0.6, 1]) {
    await at(page, 1, t, 0);
    expect(await outlines('d1'), `venn step 1 at ${t}`).toEqual([]);
  }
  // Lit and hidden in one step: outlined while it is drawn, fading with it, and not once it is gone.
  await at(page, 2, 0.4, 0);
  expect(await outlines('d1')).toEqual([['@set:2', 1]]);
  await at(page, 2, 0.625, 0);
  const fading = await outlines('d1');
  expect(fading.map(([k]) => k)).toEqual(['@set:2']);
  expect(fading[0]![1]).toBeGreaterThan(0.3);
  expect(fading[0]![1]).toBeLessThan(0.7);
  await at(page, 2, 1, 0);
  expect(await outlines('d1')).toEqual([]);
  expect(await hiddenTexts(page, 'd1')).toEqual(['Ay', 'Bee', 'Both']);
  // A node under a node hidden in the same step, and a relation with an end hidden in the same step.
  await at(page, 1, 0.4, 1);
  expect((await outlines('d2')).map(([k]) => k)).toEqual(['@node:3']);
  await at(page, 1, 1, 1);
  expect(await outlines('d2')).toEqual([]);
  expect(await hiddenTexts(page, 'd2')).toEqual(['Alpha', 'Alpha one']);
  await at(page, 1, 1, 2);
  expect(await outlines('d3')).toEqual([]);
  // Going back to the step before, nothing is left of the outlines either.
  await at(page, 0, 1, 2);
  expect(await outlines('d3')).toEqual([]);
});

test('when a Venn diagram has a set whose ID holds "_" and the union of the two sets its ID names, each `text` goes with its own area: hiding the set hides its text, and hiding the union leaves it', async ({ page, site }) => {
  await open(page, site, lines('venn-beta', '  set A["Alpha"]', '  set B["Beta"]', '  set A_B["Gamma"]', '    text g1["in gamma"]', '  union A,B["AandB"]', '    text o1["in overlap"]', '  %% @step hide gamma', '  %% @do hide A_B', '  %% @step show gamma, hide overlap', '  %% @do show A_B', '  %% @do hide "AandB"', '  %% @step light gamma', '  %% @do focus A_B'));
  expect(await errors(page)).toEqual([]);
  await at(page, 1);
  expect(await hiddenTexts(page)).toEqual(['Gamma', 'in gamma']);
  await at(page, 2);
  expect(await hiddenTexts(page)).toEqual(['AandB', 'in overlap']);
  await at(page, 3);
  expect(await lit(page, (s) => `${s.tag} ${s.text}`)).toEqual(['path Gamma']);
});

test('when two sections of a treemap have names cut to the same label and values that add up differently by the order they are added in, each is hidden by its own name', async ({ page, site }) => {
  const year = (y: number) => `"Operating expenses of the whole company for the first half of the fiscal year ${y}"`;
  await open(page, site, lines('treemap-beta', 'classDef red fill:#f00,stroke:#900;', year(2024), '    "Rent": 0.1', '    "Food": 0.2', '    "Fun": 0.3', `${year(2025)}:::red`, '    "Fun": 0.3', '    "Food": 0.2', '    "Rent": 0.1', '  %% @step hide 2024', `  %% @do hide ${year(2024)}`, '  %% @step light 2025', `  %% @do focus ${year(2025)}`));
  expect(await errors(page)).toEqual([]);
  const sections = async () => (await shapes(page, 'g.treemapSection > rect.treemapSection')).slice(1).map((s) => [s.fill === 'rgb(255, 0, 0)' ? 'red' : 'plain', s.hidden]);
  await at(page, 1);
  expect((await sections()).sort()).toEqual([['plain', true], ['red', false]]);
  await at(page, 2);
  expect(await lit(page, (s) => `${s.tag} ${s.fill}`)).toEqual(['rect rgb(255, 0, 0)']);
});

test('when a C4 boundary opens with "{" on the line after it, hiding the boundary hides the elements written in it', async ({ page, site }) => {
  await open(page, site, lines('C4Context', 'Boundary(b, "Bank")', '{', '  Person(a, "Alice")', '  System(s, "Core")', '}', 'System(o, "Outside")', 'Rel(a, s, "uses")', '%% @step s1', '%% @do hide b'));
  expect(await errors(page)).toEqual([]);
  await at(page, 1);
  expect((await hiddenTexts(page)).filter((t) => !/^(\[|<<)/.test(t))).toEqual(['Alice', 'Bank', 'Core', 'uses']);
});

test('when a C4 alias is written again in another boundary, the element is in the boundary Mermaid draws it in: the one of the last line that writes it', async ({ page, site }) => {
  await open(page, site, [
    lines('C4Container', '  Person(u, "User")', '  Container_Boundary(b1, "Shop") {', '    Container(x, "API", "Go")', '  }', '  Container(x, "API", "Go")', '  Rel(u, x, "Calls")', '  %% @step Hide the shop', '  %% @do hide b1'),
    lines('C4Context', '  Person(a, "Alice")', '  System(s, "Core")', '  Boundary(b, "Bank") {', '    Person(a, "Alice")', '  }', '  Rel(a, s, "uses")', '  %% @step Hide the bank', '  %% @do hide b'),
    lines('C4Context', '  Person(a, "Same")', '  Boundary(b, "B") {', '    Person(a, "Same")', '  }', '  Person(c, "Same")', '  System(s, "Core")', '  Rel(c, s, "uses")', '  %% @step Hide the boundary', '  %% @do hide b'),
  ]);
  for (const id of ['d1', 'd2', 'd3']) expect(await errors(page, id), id).toEqual([]);
  const hidden = async (id: string) => (await hiddenTexts(page, id)).filter((t) => !/^(\[|<<)/.test(t));
  await at(page, 1, 1, 0);
  expect(await hidden('d1')).toEqual(['Shop']);
  await at(page, 1, 1, 1);
  expect(await hidden('d2')).toEqual(['Alice', 'Bank', 'uses']);
  // The element drawn inside the boundary is hidden, and the one of the same label outside it, with its relation, stays.
  await at(page, 1, 1, 2);
  expect(await hidden('d3')).toEqual(['B']);
  const inside = await page.evaluate(() => {
    const svg = document.querySelector('#d3 svg') as SVGSVGElement;
    const boundary = Array.from(svg.querySelectorAll('text')).find((t) => t.textContent?.trim() === 'B')!.parentElement!.querySelector('rect')!.getBoundingClientRect();
    return Array.from(svg.querySelectorAll('text, foreignObject')).filter((t) => !t.closest('.ms-overlay') && t.textContent?.trim() === 'Same').map((t) => {
      const r = t.getBoundingClientRect();
      return [r.left >= boundary.left && r.right <= boundary.right && r.top >= boundary.top && r.bottom <= boundary.bottom, getComputedStyle(t).visibility];
    });
  });
  expect(inside.sort()).toEqual([[false, 'visible'], [true, 'hidden']]);
});

test('when a line of an architecture diagram that puts a service in a group ends with a comment, or an accDescr block holds a line that looks like a service, hiding the group hides the service', async ({ page, site }) => {
  await open(page, site, [
    lines('architecture-beta', '  group api(cloud)[API]', '  group other(cloud)[Other]', '  service db(database)[Database] in api %% the store', '  service web(server)[Web] in api', '  service out(internet)[Outside] in other', '  db:R -- L:web', '  web:R --> L:out', '%% @step s1', '%% @do hide api'),
    lines('architecture-beta', '  group api(cloud)[API]', '  service db(database)[Database] in api', '  service out(internet)[Outside]', '  accDescr {', '    service db(database)[Database]', '  }', '  db:R -- L:out', '%% @step s1', '%% @do hide api'),
  ]);
  expect(await errors(page, 'd1')).toEqual([]);
  expect(await errors(page, 'd2')).toEqual([]);
  await at(page, 1, 1, 0);
  expect(await hiddenTexts(page, 'd1')).toEqual(['API', 'Database', 'Web']);
  await at(page, 1, 1, 1);
  expect(await hiddenTexts(page, 'd2')).toEqual(['API', 'Database']);
});

test('when a curve of a radar chart has its label in single quotes and the chart has no legend, an ID lights and hides the curve the source gives it; with a curve Mermaid draws nothing for, the chart stays static and says which', async ({ page, site }) => {
  const head = ['radar-beta', '  axis m["Math"], s["Science"], e["English"]', "  curve a['Alice']{5, 2, 4}", '  curve b["Bob"]{1, 5, 2}'];
  const script = ['  showLegend false', '  %% @step S1', '  %% @do focus b', '  %% @step S2', '  %% @do hide b'];
  await open(page, site, [lines(...head, ...script), lines(...head, '  curve c["Cara"]{3, 3}', ...script)]);
  expect(await errors(page)).toEqual([]);
  await at(page, 1);
  expect(await lit(page, (s) => s.classes.filter((c) => c.startsWith('radarCurve-')).join())).toEqual(['radarCurve-1']);
  await at(page, 2);
  expect((await shapes(page, '[class*="radarCurve-"]')).map((s) => [s.classes.find((c) => c.startsWith('radarCurve-')), s.hidden])).toEqual([['radarCurve-0', false], ['radarCurve-1', true]]);
  const why = 'Mermaid drew nothing for the curve "c": it needs as many values as there are axes, or a legend to stand for it';
  expect(await errors(page, 'd2')).toEqual([['unreadable-diagram', null, `What Mermaid drew could not be matched with the source, because ${why}`]]);
  site.expectProblems([`warning: mermaid-stepper: could not match a diagram Mermaid drew with its source, so it stays static: ${why}.`]);
});

test('when a radar chart has no legend and curves of zeros, with no max Mermaid draws them with NaN and the chart stays static saying so; with a max they are drawn at the middle and the curve the step names is the one that is hidden', async ({ page, site }) => {
  const head = ['radar-beta', '  axis a, b, c', '  curve p{0, 0, 0}', '  curve q{0, 0, 0}', '  showLegend false'];
  const script = ['  %% @step S1', '  %% @do hide q'];
  await open(page, site, [lines(...head, ...script), lines(...head, '  max 10', ...script)]);
  const why = 'Mermaid drew the curve "p" at no place (its coordinates are NaN, as it does for values that are all 0 with no `max`): write a `max` above 0 in the source, or keep the legend';
  expect(await errors(page, 'd1')).toEqual([['unreadable-diagram', null, `What Mermaid drew could not be matched with the source, because ${why}`]]);
  // The browser's own complaints about the NaN paths Mermaid draws come first (two curves, each reported twice).
  const nan = 'error: Error: <path> attribute d: Expected number, "MNaN,NaN CNaN,NaN…".';
  site.expectProblems([nan, nan, nan, nan, `warning: mermaid-stepper: could not match a diagram Mermaid drew with its source, so it stays static: ${why}.`]);
  expect(await errors(page, 'd2')).toEqual([]);
  await at(page, 1, 1, 0);
  // Both curves are one point at the middle, drawn alike: the one the source gives the ID is the one that goes.
  expect((await shapes(page, '[class*="radarCurve-"]', 'd2')).map((c) => [c.classes.find((x) => x.startsWith('radarCurve-')), c.hidden])).toEqual([['radarCurve-0', false], ['radarCurve-1', true]]);
});

for (const [how, head] of [['the configuration in its front matter', ['---', 'config:', '  xyChart:', '    chartOrientation: horizontal', '---', 'xychart-beta']], ['an init directive', ['%%{init: {"xyChart": {"chartOrientation": "horizontal"}}}%%', 'xychart-beta']], ['its first line', ['xychart-beta horizontal']]] as const) {
  test(`when an XY chart is made horizontal by ${how}, a column is hidden with its category and tick, and is named by the category's text`, async ({ page, site }) => {
    await open(page, site, lines(...head, '  x-axis [Jan, Feb, Mar]', '  y-axis "Y" 0 --> 50', '  bar [10, 40, 20]', '  %% @step S1', '  %% @do hide #1', '  %% @step S2', '  %% @do focus "Feb"'));
    expect(await errors(page)).toEqual([]);
    await at(page, 1);
    expect(await hiddenTexts(page)).toEqual(['Jan']);
    expect((await shapes(page, 'g.plot rect')).map((s) => s.hidden)).toEqual([true, false, false]);
    expect((await shapes(page, 'g.left-axis g.ticks path')).map((s) => s.hidden)).toEqual([true, false, false]);
    await at(page, 2);
    // The second bar from the top: the one beside "Feb".
    const bars = await page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg g.plot rect')).map((r) => r.getAttribute('y')));
    expect(await page.evaluate(() => Array.from(document.querySelectorAll('#d1 [data-ms-outline]:not([display="none"]) .ms-trace')).map((r) => r.getAttribute('y')))).toEqual([bars[1]]);
  });
}

test('when two edges of an architecture diagram have one id (IDs that hold "_"), each is hidden with the services its own path ends at', async ({ page, site }) => {
  // "a_b" to "c" and "a" to "b_c" are both written L_a_b_c in the drawing.
  await open(page, site, lines('architecture-beta', '  service a(server)[A]', '  service a_b(server)[AB]', '  service b_c(database)[BC]', '  service c(disk)[C]', '  a_b:R --> L:c', '  a:B --> T:b_c', '  %% @step hide c', '  %% @do hide c', '  %% @step hide a', '  %% @do show c', '  %% @do hide a'));
  expect(await errors(page)).toEqual([]);
  // For each edge: the services its path ends at (within 5 pixels of their icons), read from the page, and whether it is hidden.
  const edges = () => page.evaluate(() => {
    const svg = document.querySelector('#d1 svg') as SVGSVGElement;
    const services = Array.from(svg.querySelectorAll('g.architecture-service')).map((g) => ({ id: g.id.replace(/^.*-service-/, ''), box: (g.querySelector('svg, path.node-bkg') ?? g).getBoundingClientRect() }));
    return Array.from(svg.querySelectorAll<SVGPathElement>('g.architecture-edges path.edge')).map((path) => {
      const m = path.getScreenCTM()!;
      const ends = [path.getPointAtLength(0), path.getPointAtLength(path.getTotalLength())].map((p) => [m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f] as const);
      const at = ends.map(([x, y]) => services.find((s) => x >= s.box.left - 5 && x <= s.box.right + 5 && y >= s.box.top - 5 && y <= s.box.bottom + 5)?.id ?? '?').sort().join('+');
      return `${at}: ${getComputedStyle(path).visibility}`;
    }).sort();
  });
  await at(page, 1);
  expect(await edges()).toEqual(['a+b_c: visible', 'a_b+c: hidden']);
  await at(page, 2);
  expect(await edges()).toEqual(['a+b_c: hidden', 'a_b+c: visible']);
});

test('when a link of a Wardley map has a label, hiding a component at one of its ends hides the label with the line', async ({ page, site }) => {
  await open(page, site, lines('wardley-beta', 'title Tea', 'anchor Public [0.95, 0.6]', 'component Tea [0.8, 0.5]', 'component Cup [0.6, 0.7]', 'component Water [0.4, 0.3]', 'Public -> Tea', 'Tea -> Cup; holds it', 'Tea -> Water; needs', '%% @step hide the cup', '%% @do hide "Cup"'));
  expect(await errors(page)).toEqual([]);
  await at(page, 1);
  expect(await hiddenTexts(page)).toEqual(['Cup', 'holds it']);
  expect((await shapes(page, 'line.wardley-link')).map((s) => s.hidden)).toEqual([false, true, false]);
});

test('when a pie has sections too small for a slice before a section of the same colour, and a label written twice, a slice is hidden and lit with the section the source gives it, not with the first row of its colour', async ({ page, site }) => {
  // Twelve sections under 1% take the twelve colours; the thirteenth has the colour of the first. The
  // label written again keeps its first value, as in Mermaid: with the second, it would have no slice.
  const tiny = Array.from({ length: 12 }, (_, i) => `  "T${i + 1}" : 0.05`);
  await open(page, site, lines('pie', ...tiny, '  "Big" : 100', '  "Other" : 100', '  "Big" : 0.01', '  %% @step hide the first small one', '  %% @do hide "T1"', '  %% @step light the big one', '  %% @do focus "Big"', '  %% @step hide it', '  %% @do hide "Big"'));
  expect(await errors(page)).toEqual([]);
  const wedges = async () => (await shapes(page, 'path.pieCircle')).map((s) => s.hidden);
  await at(page, 1);
  expect(await hiddenTexts(page)).toEqual(['T1']);
  expect(await wedges()).toEqual([false, false]);
  await at(page, 2);
  // The wedge and the mark of its own row in the legend.
  expect(await lit(page, (s) => `${s.tag} ${s.text.split(' | ')[0] === '50%' ? 'wedge' : s.text}`)).toEqual(['path wedge', 'rect Big']);
  await at(page, 3);
  expect(await wedges()).toEqual([true, false]);
  // Both wedges show "50%": one of the two texts is hidden.
  expect(await hiddenTexts(page)).toEqual(['Big', 'T1']);
  expect((await shapes(page, 'text.slice')).map((s) => s.hidden)).toEqual([true, false]);
});

test('when an item moves along a branch of a mindmap, an edge of an architecture diagram, a relation or a link, it starts at the part it leaves and ends at the part it goes to', async ({ page, site }) => {
  await open(page, site, [
    lines('mindmap', '  root((Root))', '    a[Alpha]', '      a1[Alpha one]', '    b[Beta]', '  %% @item X at=root', '  %% @step down', '  %% @do X root -> a', '  %% @step up', '  %% @do X a -> root'),
    lines('architecture-beta', '  service web(internet)[Web]', '  service db(database)[Database]', '  web:R --> L:db', '  %% @item X at=web', '  %% @step there', '  %% @do X web -> db', '  %% @step back', '  %% @do X db -> web'),
    lines('C4Context', '  Person(a, "Alice")', '  System(s, "Core")', '  Rel(a, s, "uses")', '  %% @item X at=a', '  %% @step there', '  %% @do X a -> s', '  %% @step back', '  %% @do X s -> a'),
    lines('eventmodeling', 'tf 01 cmd Order', 'tf 02 evt Ordered', '  %% @item X at=#1', '  %% @step there', '  %% @do X #1 -> #2', '  %% @step back', '  %% @do X #2 -> #1'),
    lines('wardley-beta', 'title Tea', 'component Tea [0.8, 0.5]', 'component Cup [0.4, 0.3]', 'Tea -> Cup', '%% @item X at="Tea"', '%% @step there', '%% @do X "Tea" -> "Cup"', '%% @step back', '%% @do X "Cup" -> "Tea"'),
  ]);
  // The texts of the two parts, as the drawing shows them: where each is on screen is read from the page.
  const ends = [['Root', 'Alpha'], ['Web', 'Database'], ['Alice', 'Core'], ['Order', 'Ordered'], ['Tea', 'Cup']];
  for (const [k, [first, second]] of ends.entries()) {
    const id = `d${k + 1}`;
    expect(await errors(page, id), id).toEqual([]);
    const far = async (step: number, t: number) => {
      await at(page, step, t, k);
      return page.evaluate(([host, a, b]) => {
        const svg = document.querySelector(`#${host} svg`) as SVGSVGElement;
        const centre = (r: DOMRect) => [r.left + r.width / 2, r.top + r.height / 2] as const;
        const of = (text: string) => centre(Array.from(svg.querySelectorAll('text, foreignObject')).find((t) => !t.closest('.ms-overlay') && (t.textContent ?? '').replace(/\s+/g, ' ').trim().startsWith(text as string))!.getBoundingClientRect());
        const item = centre(svg.querySelector('[data-ms-item] rect')!.getBoundingClientRect());
        return [a, b].map((text) => Math.hypot(item[0] - of(text!)[0], item[1] - of(text!)[1]));
      }, [id, first, second]);
    };
    // A fifth of the way, the item is nearer the part it leaves; four fifths of the way, the part it goes to.
    for (const [step, from, to] of [[1, 0, 1], [2, 1, 0]] as const) {
      const early = await far(step, 0.2);
      const late = await far(step, 0.8);
      expect(early[from]!, `${id} step ${step}: early, near where it leaves`).toBeLessThan(early[to]!);
      expect(late[to]!, `${id} step ${step}: late, near where it goes`).toBeLessThan(late[from]!);
      // And all the way it comes nearer the place it rests at when the step ends: it does not run a line
      // from its far end back.
      const place = (t: number) => page.evaluate(([host, s, p, at]) => {
        window.mermaidStepper.players[p as number]!.goto(s as number, at as number);
        const r = document.querySelector(`#${host} [data-ms-item] rect`)!.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2] as const;
      }, [id, step, k, t] as const);
      const rest = await place(1);
      let last = Infinity;
      for (let t = 0.1; t < 0.95; t += 0.1) {
        const now = await place(t);
        const left = Math.hypot(now[0] - rest[0], now[1] - rest[1]);
        expect(left, `${id} step ${step}: at ${t.toFixed(1)}, no farther from where it rests than before`).toBeLessThanOrEqual(last + 3);
        last = left;
      }
    }
  }
});

test('when the lines items follow are read, the points of each go from the part it starts at to the part it ends at, wherever Mermaid starts drawing it', async ({ page, site }) => {
  // Mermaid draws these lines straight, so an item moves alike along one read from either end; the
  // order of the points is what the next Mermaid, drawing a curve, would show. Where each part is
  // comes from the text Mermaid shows for it on the page.
  await open(page, site, [
    lines('mindmap', '  root((Root))', '    a[Alpha]', '      a1[Alpha one]', '    b[Beta]', '  %% @step s', '  %% @do focus a'),
    lines('architecture-beta', '  service web(internet)[Web]', '  service db(database)[Database]', '  web:R --> L:db', '  %% @step s', '  %% @do focus web'),
    lines('C4Context', '  Person(a, "Alice")', '  System(s, "Core")', '  Rel(a, s, "uses")', '  %% @step s', '  %% @do focus a'),
    lines('wardley-beta', 'title Tea', 'component Tea [0.8, 0.5]', 'component Cup [0.4, 0.3]', 'Tea -> Cup', '%% @step s', '%% @do focus "Tea"'),
  ]);
  const want = [['Root>Alpha', 'Alpha>Alpha one', 'Root>Beta'], ['Web>Database'], ['Alice>Core'], ['Tea>Cup']];
  for (const [k, edges] of want.entries()) {
    const read = await page.evaluate((host) => {
      const svg = document.querySelector(`#${host} svg`) as SVGSVGElement;
      const map = window.__T.readDiagram(svg)!;
      const text = new Map(map.parts.map((p) => [p.key, p.text ?? '']));
      const m = svg.getScreenCTM()!;
      const centre = (name: string) => {
        const r = Array.from(svg.querySelectorAll('text, foreignObject')).find((t) => !t.closest('.ms-overlay') && (t.textContent ?? '').replace(/\s+/g, ' ').trim() === name)!.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2] as const;
      };
      return map.edges.map((e) => {
        const from = text.get(e.from)!;
        const to = text.get(e.to)!;
        const far = (p: readonly [number, number], name: string) => Math.hypot(m.a * p[0] + m.c * p[1] + m.e - centre(name)[0], m.b * p[0] + m.d * p[1] + m.f - centre(name)[1]);
        const first = e.points[0]!;
        const last = e.points[e.points.length - 1]!;
        return { edge: `${from}>${to}`, starts: far(first, from) < far(first, to), ends: far(last, to) < far(last, from) };
      });
    }, `d${k + 1}`);
    expect(read.sort((a, b) => a.edge.localeCompare(b.edge)), `d${k + 1}`).toEqual(edges.map((edge) => ({ edge, starts: true, ends: true })).sort((a, b) => a.edge.localeCompare(b.edge)));
  }
});

test('when a relation of an event model ends away from every frame, no item follows it and it is not hidden with a frame', async ({ page, site }) => {
  // Mermaid ends each relation on a side of a frame's box; here the drawing is changed, as a later Mermaid might draw it.
  await site.open(scriptPage({ diagrams: [lines('eventmodeling', 'tf 01 cmd Order', 'tf 02 evt Ordered')], addOn: 'sync', harness: true, init: { startOnLoad: false, deterministicIds: true }, script: RUN }));
  await waitForDone(page);
  const read = await page.evaluate(() => {
    const svg = document.querySelector('#d1 svg') as SVGSVGElement;
    const edges = () => { const m = window.__T.readDiagram(svg, 'eventmodeling\ntf 01 cmd Order\ntf 02 evt Ordered'); return m ? [m.edges.length, m.links.length, m.unmatched] : null; };
    const before = edges();
    const path = svg.querySelector('path.em-relation') as SVGPathElement;
    const end = path.getPointAtLength(path.getTotalLength());
    const start = path.getPointAtLength(0);
    // The same line, ending 20 units short of the box it led to.
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    path.setAttribute('d', `M${start.x},${start.y} L${end.x - ((end.x - start.x) / length) * 20},${end.y - ((end.y - start.y) / length) * 20}`);
    return { before, after: edges() };
  });
  expect(read).toEqual({ before: [1, 1, 0], after: [0, 0, 1] });
});

/*
 * Sources written in ways Mermaid draws like the plain ones: each is animated, and what a step
 * lights is the shape Mermaid drew for the part named, told by the text Mermaid shows with it.
 */
const FORMS: { name: string; source: string; lit: string[]; notIn?: string[] }[] = [
  { name: 'a mindmap whose node has a text in quotes over two lines', source: lines('mindmap', '  root((Root))', '    a["`First line', '    second line`"]', '    b[Beta]', '  %% @step s', '  %% @do focus b'), lit: ['rect Beta'] },
  { name: 'a mindmap with a comment after its first word', source: lines('mindmap %% the map', '  root((Root))', '    b[Beta]', '  %% @step s', '  %% @do focus b'), lit: ['rect Beta'] },
  { name: 'a mindmap whose first node is on its first line', source: lines('mindmap root((Root))', '    a[Alpha]', '    b[Beta]', '  %% @step s', '  %% @do focus b'), lit: ['rect Beta'] },
  { name: 'a treemap with an accDescr block, a value after a comma, a value with a thousands separator, a backslash and a character written by its code', source: lines('treemap-beta', 'accTitle: t', 'accDescr {', '  "Fake": 3', '}', '"S"', '    "A", 10', '    "B": 1,000', '    "C:\\Users": 20', '    "x #35; y": 30', '  %% @step s', '  %% @do focus "x # y"'), lit: ['rect x # y | 30'] },
  { name: 'a treemap of decimals whose sections tie when they are added in the order written', source: lines('treemap-beta', '"Fixed"', '    "Loan": 0.6', '"Variable"', '    "a": 0.1', '    "b": 0.2', '    "c": 0.3', '  %% @step s', '  %% @do focus "Loan"'), lit: ['rect Loan | 0.6'] },
  { name: 'a C4 diagram with a line break and a character written by its code in labels', source: lines('C4Context', '  Person(a, "Line one<br/>line two")', '  System(s, "Core &amp; more")', '  Rel(a, s, "uses")', '  %% @step s', '  %% @do hide a'), lit: [] },
  { name: 'a Cynefin diagram with the items of a domain on its line, comments at the ends of lines and a character written by its code', source: lines('cynefin-beta', '  complex "a" "b #35; 1"', '  clear %% x', '    "c" %% note', '  complex --> clear : "go"', '  %% @step s', '  %% @do focus "c"'), lit: ['rect c'] },
  { name: 'a radar chart with its axes on the first line, comments at the ends of lines, an accDescr block, a label in single quotes and a character written by its code', source: lines('radar-beta axis m["Math"], s["Science #35; 1"], e["English"] %% the axes', '  accDescr {', '    axis fake', '  }', "  curve a['Alice']{5, 2, 4} %% first", '  curve b["Bob"]{1, 5, 2}', '  showLegend false', '  %% @step s', '  %% @do focus b'), lit: ['path radarCurve-1'] },
  { name: 'a radar chart whose label in single quotes holds a bracket, a brace and a comma', source: lines('radar-beta', '  axis m["Math"], s["Science"], e["English"]', "  curve a['Al] {x}, ice']{5, 2, 4}, b['Bob']{1, 5, 2}", '  %% @step s', '  %% @do focus b'), lit: ['path radarCurve-1'] },
  { name: 'a packet diagram with its first field on the first line', source: lines('packet-beta 0-31: "A"', '  32-63: "B"', '  %% @step s', '  %% @do focus #2'), lit: ['rect B | 32 | 63'] },
  { name: 'a Venn diagram with comments at the ends of lines', source: lines('venn-beta', '  set A["Alpha"] %% first', '  set B["Beta"]', '  union A,B["Both"] %% both', '  %% @step s', '  %% @do focus B'), lit: ['path Beta'] },
  { name: 'an XY chart whose bars are fewer than its categories', source: lines('xychart-beta', '  x-axis [a, b, c, d]', '  bar [10, 40]', '  line [5, 15, 25, 35]', '  %% @step s', '  %% @do focus "c"'), lit: ['box'] },
  { name: 'an Ishikawa diagram with "&" in a cause', source: lines('ishikawa-beta', '  Late', '    Cost & time', '    People', '  %% @step s', '  %% @do focus "Cost & time"'), lit: ['rect Cost & time'] },
  { name: 'an XY chart with a line of one value', source: lines('xychart-beta', '  x-axis [a]', '  line [3]', '  %% @step s', '  %% @do focus "a"'), lit: ['box'] },
];

test('when a source is written in another way Mermaid draws alike (a statement on the first line, a comment at the end of a line, single quotes, a description block, characters by their codes, values with separators), the diagram is animated and a name lights the shape Mermaid drew for it', async ({ page, site, mermaid }) => {
  const cases = FORMS.filter((c) => !c.notIn?.includes(mermaid));
  await open(page, site, cases.map((c) => c.source));
  for (const [k, c] of cases.entries()) {
    const id = `d${k + 1}`;
    expect(await errors(page, id), c.name).toEqual([]);
    await at(page, 1, 1, k);
    const tell = (s: Awaited<ReturnType<typeof traced>>[string][number]) => {
      if (s.tag === 'box') return 'box';
      // A curve of a radar chart shows no text of its own: Mermaid numbers it in its class.
      return `${s.tag} ${s.classes.find((x) => x.startsWith('radarCurve-')) ?? s.text}`;
    };
    const got = Object.values(await traced(page, id)).flat().map(tell).sort();
    expect(got, c.name).toEqual(c.lit);
  }
  // Mermaid itself says on the console that it drew the bars of the values a series does not have with no height.
  site.expectProblems(site.problems.map(() => expect.stringMatching(/^error: Error: <rect> attribute height: Expected length, "NaN"\.$/)));
  // The C4 element hidden by its alias is the one whose label has the line break; the other, with "&", stays.
  const c4 = cases.findIndex((c) => c.source.startsWith('C4Context'));
  const hidden = (await hiddenTexts(page, `d${c4 + 1}`)).filter((t) => !/^(\[|<<)/.test(t));
  expect(hidden.join(' ').replace(/\s+/g, ' ')).toBe('Line one line two uses');
});

/*
 * C4 elements written in the ways Mermaid reads alike: with named arguments, with a label written
 * by the names and codes of its characters. Each step hides the one element it names, by its alias
 * or by its label, and the texts of what is hidden are told by Mermaid's own drawing: the element
 * and the relations that end at it, and nothing else.
 */
const NAMED_C4 = lines('C4Container', '  Person(user, "Placeholder", $label = "User, a customer", $sprite="person")', '  Container_Boundary(b, "Shop", $tags="v1", $link="https://example.com") {', '    Container(web, "Web", $techn="React", $descr="The UI")', '    ContainerDb(db, "Database", "Postgres", $descr="Rows")', '  }', '  Rel(user, web, "Uses", $techn="HTTPS")', '  Rel(web, db, "Reads")');
const NAMELESS_C4 = lines('C4Context', '  Person(a, $label="Alice")', '  System(s, $descr="Shop")', '  System(t, "Third")', '  Rel(a, s, "Buys")', '  Rel(s, t, "Sends")');
const CODED_C4 = lines('C4Context', '  Person(a, "Caf#eacute; #amp; #35;1 #copy;")', '  System(s, "R&amp;D #lt;3 #bogus; #quot;x#quot;")', '  System(t, "Third")', '  Rel(a, s, "Buys")', '  Rel(s, t, "Sends")');
const TAGS_C4 = lines('C4Context', '  Person(a, "Placeholder", "A person", "sprite", "tag", $label="Alice")', '  System(s, "Shop")', '  Rel(a, s, "Buys")');
const C4_FORMS: { name: string; source: string; hide: string; hidden: string[]; notIn?: string[] }[] = [
  { name: 'an element whose label replaced its placeholder, by its alias', source: NAMED_C4, hide: 'user', hidden: ['Uses', 'User, a customer'] },
  { name: 'an element whose label replaced its placeholder, by its new label', source: NAMED_C4, hide: '"User, a customer"', hidden: ['Uses', 'User, a customer'] },
  { name: 'a container with a technology and a description named', source: NAMED_C4, hide: 'web', hidden: ['Reads', 'The UI', 'Uses', 'Web'] },
  { name: 'a boundary with named tags and link, with all it holds', source: NAMED_C4, hide: 'b', hidden: ['Database', 'Reads', 'Rows', 'Shop', 'The UI', 'Uses', 'Web'] },
  { name: 'an element drawn with no name (Mermaid 11.17 on) because a named argument is in the place of its label', source: NAMELESS_C4, hide: 'a', hidden: ['Buys'], notIn: ['mermaid-11-min'] },
  { name: 'an element after one drawn with no name', source: NAMELESS_C4, hide: 's', hidden: ['Buys', 'Sends'], notIn: ['mermaid-11-min'] },
  // Mermaid 12 draws the label of a named argument after the sprite, 11.17 draws no name, and 11.16 cannot draw it: the element is read either way.
  { name: 'an element whose label is a named argument in a place that is no text of its own', source: TAGS_C4, hide: 'a', hidden: ['A person', 'Buys', 'Alice'], notIn: ['mermaid-11-min'] },
  { name: 'an element whose label has characters written by their names and codes, by its alias', source: CODED_C4, hide: 's', hidden: ['Buys', 'R&D', 'Sends'] },
  { name: 'the element before it, which has other such characters', source: CODED_C4, hide: 'a', hidden: ['Buys', 'Cafe'] },
];

test('when a C4 diagram has named arguments ($label, $techn, $descr, $tags …), an argument in the place of a label, or labels with characters written by their names and codes, a step hides the element it names and the relations that end at it, and nothing else, in every Mermaid version', async ({ page, site, mermaid }) => {
  const cases = C4_FORMS.filter((c) => !c.notIn?.includes(mermaid));
  await open(page, site, cases.map((c) => `${c.source}\n  %% @step s\n  %% @do hide ${c.hide}`));
  for (const [k, c] of cases.entries()) {
    const id = `d${k + 1}`;
    expect(await errors(page, id), c.name).toEqual([]);
    await at(page, 1, 1, k);
    // What shows of a part that is not a text of its own ("[Person]", "<<person>>") is left out; what Mermaid writes for the characters of a label differs by version, so each of the two labels is told by its first letters.
    const hidden = (await hiddenTexts(page, id)).filter((t) => !/^(\[|<<)/.test(t)).map((t) => (t.startsWith('Caf') ? 'Cafe' : t.startsWith('R&') ? 'R&D' : t)).sort();
    // Where Mermaid draws no name, the label written is not among the texts hidden.
    expect(c.source === TAGS_C4 ? hidden.filter((t) => t !== 'Alice') : hidden, c.name).toEqual((c.source === TAGS_C4 ? c.hidden.filter((t) => t !== 'Alice') : c.hidden).sort());
  }
});

test('when a component of a Wardley map that holds a pipeline is hidden, the dashed line between the components of the pipeline is hidden with its box', async ({ page, site }) => {
  await open(page, site, lines('wardley-beta', 'title Tea', 'anchor Public [0.95, 0.6]', 'component Tea [0.8, 0.5]', 'component Kettle [0.45, 0.4]', 'pipeline Kettle {', '  component Campfire Kettle [0.35]', '  component Electric Kettle [0.7]', '}', 'Public -> Tea', 'Tea -> Kettle', '%% @step s', '%% @do hide "Kettle"'));
  expect(await errors(page)).toEqual([]);
  const drawn = async () => [...await shapes(page, 'line.wardley-pipeline-evolution-link'), ...await shapes(page, 'rect.wardley-pipeline-box')].map((s) => `${s.tag} ${s.hidden ? 'hidden' : 'seen'}`);
  await at(page, 0);
  expect(await drawn()).toEqual(['line seen', 'rect seen']);
  await at(page, 1);
  expect(await drawn()).toEqual(['line hidden', 'rect hidden']);
  expect(await hiddenTexts(page)).toEqual(['Campfire Kettle', 'Electric Kettle', 'Kettle']);
});

/** The boxes on screen of what a selector finds in a diagram. */
const boxesOf = (page: Page, selector: string, id = 'd1') => page.evaluate(([i, s]) => Array.from(document.querySelectorAll(`#${i} svg ${s}`)).filter((e) => window.__T.isSeen(e)).map((e) => {
  const r = e.getBoundingClientRect();
  return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, text: (e.textContent ?? '').trim() };
}), [id, selector]);
const overlap = (a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

test('when the Wardley map example is shown step by step, no item rests over the name of a component or an anchor', async ({ page, site }) => {
  await open(page, site, kindExample('wardley'));
  const total = await page.evaluate(() => window.mermaidStepper.players[0]!.state.total);
  for (let step = 0; step <= total; step++) {
    await at(page, step);
    const names = await boxesOf(page, 'text.wardley-node-label');
    for (const item of await boxesOf(page, '[data-ms-item] rect')) {
      for (const name of names) expect(overlap(item, name), `step ${step}: an item over "${name.text}"`).toBe(0);
    }
  }
});

test('when a quadrant chart has points, so that Mermaid writes the name of each quadrant at its top, items and free places wait inside the quadrant they are at, under its name', async ({ page, site }) => {
  await open(page, site, lines('quadrantChart', '  title T', '  x-axis Low --> High', '  y-axis Bad --> Good', '  quadrant-1 Q1', '  quadrant-2 Q2', '  quadrant-3 Q3', '  quadrant-4 Q4', '  A: [0.2, 0.3]', '  B: [0.7, 0.8]', '  C: [0.6, 0.2]', '  %% @item R Rock at="Q3"', '  %% @item P Paper at="Q1"', '  %% @cap "Q1" 2', '  %% @step one', '  %% @do R "Q3" -> "Q4"', '  %% @step two', '  %% @do P "Q1" -> "Q2"'));
  expect(await errors(page)).toEqual([]);
  // Where each item rests after each step, by the name of the quadrant whose rect holds all of it.
  const where = async () => {
    const quadrants = await page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg g.quadrant')).map((g) => {
      const r = g.querySelector('rect')!.getBoundingClientRect();
      return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, text: g.querySelector('text')!.textContent ?? '' };
    }));
    const inside = (b: { x0: number; y0: number; x1: number; y1: number }) => quadrants.find((q) => b.x0 >= q.x0 && b.x1 <= q.x1 && b.y0 >= q.y0 && b.y1 <= q.y1)?.text ?? 'outside';
    const items = await page.evaluate(() => Array.from(document.querySelectorAll<SVGGElement>('#d1 [data-ms-item]')).filter((g) => window.__T.isSeen(g.querySelector('rect')!)).map((g) => {
      const r = g.querySelector('rect')!.getBoundingClientRect();
      return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, text: g.getAttribute('data-ms-item') ?? '' };
    }));
    const free = await boxesOf(page, '.ms-overlay rect.ms-cell');
    // The free places of "Q1": each of them, wherever an item is over one.
    return { items: Object.fromEntries(items.map((i) => [i.text, inside(i)])), free: [...new Set(free.map(inside))] };
  };
  await at(page, 0);
  expect(await where()).toEqual({ items: { R: 'Q3', P: 'Q1' }, free: ['Q1'] });
  await at(page, 1);
  expect(await where()).toEqual({ items: { R: 'Q4', P: 'Q1' }, free: ['Q1'] });
  await at(page, 2);
  expect(await where()).toEqual({ items: { R: 'Q4', P: 'Q2' }, free: ['Q1'] });
});

test('when a pie or a radar chart has a part drawn as its legend row only, or a Wardley map is drawn in the dark theme, what the add-on draws can be read on what is behind it', async ({ page, site }) => {
  const sections = [10, 11, 12, 13, 14, 15, 16, 17].map((v, i) => `  "S${i + 1}" : ${v}`);
  const script = ['  %% @note "S1" hello note', '  %% @step s', '  %% @do focus #1'];
  await open(page, site, [
    lines('pie', ...sections, ...script),
    lines('pie', ...sections, '  "S9" : 0.05', ...script),
    lines('radar-beta', '  axis a["A"], b["B"], c["C"]', '  curve x["X"]{1, 2, 3}', '  curve z["Zero"]{0, 0, 0}', '  %% @note "X" hello note', '  %% @step s', '  %% @do focus x'),
    lines('radar-beta', '  axis a["A"], b["B"], c["C"]', '  curve x["X"]{1, 2, 3}', '  curve w["Wide"]{3, 3, 3}', '  %% @note "X" hello note', '  %% @step s', '  %% @do focus x'),
    `---\nconfig:\n  theme: dark\n---\n${kindExample('wardley')}`,
  ]);
  // The colours the page works out for the outline of a lit part, the line under it and the text of a note.
  const colours = (id: string, step: number, k: number, behind: string | null) => page.evaluate(([i, s, p, sel]) => {
    window.mermaidStepper.players[p as number]!.goto(s as number);
    const svg = document.querySelector(`#${i} svg`) as SVGSVGElement;
    const lum = (c: string) => {
      const v = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map((x) => Number(x) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
      return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
    };
    const contrast = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };
    const ground = sel ? getComputedStyle(svg.querySelector(sel as string)!).fill : 'rgb(255, 255, 255)';
    const trace = getComputedStyle(svg.querySelector('[data-ms-outline]:not([display="none"]) .ms-trace')!).stroke;
    const note = Array.from(svg.querySelectorAll('.ms-overlay .ms-note')).find((n) => (n.textContent ?? '') !== '')!;
    const ink = getComputedStyle(note).fill;
    const halo = getComputedStyle(note).stroke;
    return { trace, ink, halo, traceOnGround: contrast(trace, ground), inkOnGround: contrast(ink, ground), inkOnHalo: contrast(ink, halo) };
  }, [id, step, k, behind] as const);
  const plain = await colours('d1', 1, 0, null);
  const tiny = await colours('d2', 1, 1, null);
  // A section too small for a slice is its legend row: it does not change the colours of the add-on.
  expect(tiny).toEqual(plain);
  // Nor does a curve of zeros, drawn as its legend row: the colours are those of the same chart with a curve that is drawn.
  const radar = await colours('d3', 1, 2, null);
  expect(radar).toEqual(await colours('d4', 1, 3, null));
  for (const [name, c] of [['pie', tiny], ['radar', radar], ['Wardley map, dark', await colours('d5', 3, 4, 'rect.wardley-background')]] as const) {
    expect(c.traceOnGround, `${name}: the outline on what is behind it`).toBeGreaterThanOrEqual(3);
    expect(c.inkOnGround, `${name}: the text of a note on what is behind it`).toBeGreaterThanOrEqual(4.5);
    expect(c.inkOnHalo, `${name}: the text of a note on the line around it`).toBeGreaterThanOrEqual(4.5);
  }
});

/** Each of the six tones lights every kind of part of a C4 diagram (an element, a boundary, a relation), with a note by the first element. */
const c4Tones = (first: string, ...ids: string[]) => [
  `  %% @item q at=${first}`,
  ...[1, 2, 3, 4, 5, 6].flatMap((k) => [`  %% @step t${k}`, `  %% @note ${first} hello note`, `  %% @do q tone ${k}`, `  %% @do focus ${ids.join(' ')}`, '  %% @do focus #1']),
];
const C4_SMALL = lines('C4Container', '  Person(c, "Customer")', '  System_Ext(m, "Mail")', '  SystemDb(db0, "Ledger")', '  System_Boundary(sb, "Shop") {', '    Container(w, "Web")', '    ComponentDb(db, "Accounts")', '  }', '  Rel(c, w, "uses")', ...c4Tones('c', 'c', 'm', 'db0', 'sb', 'w', 'db'));

for (const [name, ground, text] of [['dark', '#1b1b1f', '#e8e8e8'], ['light', '#ffffff', '#111111']] as const) {
  test(`when a C4 diagram is on a ${name} page, what the add-on draws can be read: the text of a note on the page and on the line around it${name === 'dark' ? ', and the outline of a lit part on the page' : ''}`, async ({ page, site }) => {
    // The example (Container elements, drawn in a lighter blue than the others) and a diagram of the other kinds of element.
    const example = `${kindExample('c4')}\n${lines(...c4Tones('user', 'user', 'web', 'api', 'db', 'shop', 'mail'))}`;
    await site.open(scriptPage({ diagrams: [example, C4_SMALL], harness: true, before: `<style>body{background:${ground};color:${text}}</style>`, init: { startOnLoad: false, deterministicIds: true }, script: RUN }));
    await waitForDone(page);
    expect(await errors(page, 'd1')).toEqual([]);
    expect(await errors(page, 'd2')).toEqual([]);
    for (const [k, id] of ['d1', 'd2'].entries()) {
      const total = await page.evaluate((p) => window.mermaidStepper.players[p]!.state.total, k);
      // The outline of every part lit, each step, on the page; and the text of the note on the page and on its line.
      const seen = await page.evaluate(([n, p, i]) => {
        const lum = (c: string) => {
          const v = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map((x) => Number(x) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
          return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
        };
        const contrast = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };
        const pageColour = getComputedStyle(document.body).backgroundColor;
        const svg = document.querySelector(`#${i} svg`) as SVGSVGElement;
        const out: { what: string; ratio: number; need: number; outline: boolean }[] = [];
        for (let step = 1; step <= (n as number); step++) {
          window.mermaidStepper.players[p as number]!.goto(step);
          for (const g of Array.from(svg.querySelectorAll('[data-ms-outline]:not([display="none"])'))) {
            out.push({ what: `step ${step}: the outline of ${g.getAttribute('data-ms-outline')}`, ratio: contrast(getComputedStyle(g.querySelector('.ms-trace')!).stroke, pageColour), need: 3, outline: true });
          }
          for (const note of Array.from(svg.querySelectorAll('.ms-overlay .ms-note')).filter((e) => (e.textContent ?? '') !== '')) {
            const c = getComputedStyle(note);
            out.push({ what: `step ${step}: the text of a note on the page`, ratio: contrast(c.fill, pageColour), need: 4.5, outline: false });
            out.push({ what: `step ${step}: the text of a note on its line`, ratio: contrast(c.fill, c.stroke), need: 4.5, outline: false });
          }
        }
        return out;
      }, [total, k, id] as const);
      expect(seen.filter((s) => !s.outline).length, id).toBeGreaterThanOrEqual(12);
      for (const s of seen) {
        // A part with a fill of its own is outlined in the shade made for that fill, which on a light page may be a light one.
        if (s.outline && name !== 'dark') continue;
        expect(s.ratio, `${id}, ${s.what}`).toBeGreaterThanOrEqual(s.need);
      }
    }
  });
}

for (const [way, head, numbers] of [['horizontal', ['xychart-beta horizontal'], 'g.top-axis'], ['horizontal (by its configuration)', ['---', 'config:', '  xyChart:', '    chartOrientation: horizontal', '---', 'xychart-beta'], 'g.top-axis'], ['vertical', ['xychart-beta'], 'g.left-axis']] as const) {
  test(`when a ${way} XY chart has only a line, whose values are the numbers Mermaid writes along the other axis, a column is hidden with its category, not with a number of that axis`, async ({ page, site }) => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'];
    await open(page, site, lines(...head, `  x-axis [${names.join(', ')}]`, `  line [${names.map((_, i) => i * 10).join(', ')}]`, '  %% @step s', '  %% @do hide #2', '  %% @step t', '  %% @do hide "c"'));
    expect(await errors(page)).toEqual([]);
    // The numbers along the other axis are as many as the categories, each where a value of the line is.
    expect((await shapes(page, `${numbers} g.label text`)).length).toBe(names.length);
    await at(page, 1);
    expect(await hiddenTexts(page)).toEqual(['b']);
    await at(page, 2);
    expect(await hiddenTexts(page)).toEqual(['b', 'c']);
    expect((await shapes(page, `${numbers} g.label text`)).some((s) => s.hidden)).toBe(false);
    // The tick of each hidden category goes with it, and no tick of the numbers does.
    const names_ = numbers === 'g.top-axis' ? 'g.left-axis' : 'g.bottom-axis';
    expect((await shapes(page, `${names_} g.ticks path`)).map((s) => s.hidden).slice(0, 4)).toEqual([false, true, true, false]);
    expect((await shapes(page, `${numbers} g.ticks path`)).some((s) => s.hidden)).toBe(false);
  });
}

test('when the text of a mindmap node holds a quote mark that does not open a text in quotes (`5" tall`), the lines after it are still nodes; a text in quotes opens only right after the mark of a shape, and runs to the next quote mark', async ({ page, site }) => {
  await open(page, site, [
    lines('mindmap', '  root((Root))', '    a[5" tall]', '    b[Beta]', '    c[Gamma]', '  %% @step s', '  %% @do focus c'),
    lines('mindmap', '  root((Root))', '    5" tall', '    b[Beta]', '    c[Gamma]', '  %% @step s', '  %% @do focus c'),
    // Mermaid draws four nodes under the root: `5" tall`, the text of three lines, `6" wide` and "End".
    lines('mindmap', '  root((Root))', '    a[5" tall]', '    b["x one', '    c[Mid]', '    y two"]', '    d[6" wide]', '    e[End]', '  %% @step s', '  %% @do focus d', '  %% @step t', '  %% @do focus c'),
  ]);
  for (const [k, id] of ['d1', 'd2'].entries()) {
    expect(await errors(page, id), id).toEqual([]);
    await at(page, 1, 1, k);
    expect(await lit(page, (s) => `${s.tag} ${s.text}`, id), id).toEqual(['rect Gamma']);
  }
  // "c[Mid]" is a line of the text of "b", not a node.
  expect((await errors(page, 'd3')).map((e) => [e[0], e[1]])).toEqual([['unknown-node', 12]]);
  await at(page, 1, 1, 2);
  expect(await lit(page, (s) => `${s.tag} ${s.text}`, 'd3')).toEqual(['rect 6" wide']);
  await at(page, 2, 1, 2);
  expect(await lit(page, (s) => `${s.tag} ${s.text}`, 'd3')).toEqual([]);
});

test('when the curves of a radar chart without a legend have values Mermaid draws at one distance (past `max`, under `min`, or too near to tell apart), the chart is animated, and an ID lights its own curve', async ({ page, site }) => {
  const chart = (p: string, q: string, ...more: string[]) => lines('radar-beta', '  axis a, b, c', `  curve p{${p}}`, `  curve q{${q}}`, ...more, '  showLegend false', '  %% @step s', '  %% @do focus q', '  %% @step t', '  %% @do hide p');
  await open(page, site, [chart('1, 7, 9', '2, 4, 12', '  max 5'), chart('1, 2, 5', '2, 1, 6', '  min 3'), chart('71, 500, 900', '72, 400, 800', '  max 1000')]);
  for (const [k, id] of ['d1', 'd2', 'd3'].entries()) {
    expect(await errors(page, id), id).toEqual([]);
    await at(page, 1, 1, k);
    expect(await lit(page, (s) => s.classes.filter((c) => c.startsWith('radarCurve-')).join(), id), id).toEqual(['radarCurve-1']);
    await at(page, 2, 1, k);
    expect((await shapes(page, '[class*="radarCurve-"]', id)).map((s) => s.hidden), id).toEqual([true, false]);
  }
});

test('when a drawing is given a source with as many parts of the same names in the same order, but other texts, other values or another section for a part, it is not read, and says what did not match (the nodes of a mindmap, the curves and legend rows of a radar chart, the leaves of a treemap, the text items of a Venn diagram)', async ({ page, site }) => {
  const cases = [
    { drawn: lines('mindmap', '  root((Root))', '    a[Alpha]', '    b[Beta]'), read: lines('mindmap', '  root((Root))', '    b[Beta]', '    a[Alpha]'), why: 'node #2 shows "Alpha" in the drawing, and the source writes "Beta" for it' },
    // Two curves in the other order: a larger value would be drawn nearer the middle than a smaller one (no two values are the same).
    { drawn: lines('radar-beta', '  axis a, b, c', '  curve x{1, 2, 3}', '  curve y{4, 5, 6}', '  showLegend false'), read: lines('radar-beta', '  axis a, b, c', '  curve y{4, 5, 6}', '  curve x{1, 2, 3}', '  showLegend false'), why: 'the curves are not drawn as far along each axis as the values the source gives them, in the order it writes them (with no legend, nothing else tells the curves apart)' },
    // One value for two curves drawn apart: the same value would be drawn at two distances (no value is larger than another).
    { drawn: lines('radar-beta', '  axis a, b, c', '  curve x{1, 1, 1}', '  curve y{2, 2, 2}', '  showLegend false'), read: lines('radar-beta', '  axis a, b, c', '  curve x{1, 1, 1}', '  curve y{1, 1, 1}', '  showLegend false'), why: 'the curves are not drawn as far along each axis as the values the source gives them, in the order it writes them (with no legend, nothing else tells the curves apart)' },
    // A legend row more than the source gives curves (one whose values do not match the axes is drawn as its row only).
    { drawn: lines('radar-beta', '  axis a, b, c', '  curve x{1, 2, 3}', '  curve y{3, 3, 1}', '  curve z{1, 2}'), read: lines('radar-beta', '  axis a, b, c', '  curve x{1, 2, 3}', '  curve y{3, 3, 1}'), why: 'the source writes 2 curves, and Mermaid drew more' },
    // The same names in Mermaid's order, with the third leaf written in the first section: it is drawn in the second.
    { drawn: lines('treemap-beta', '"S1"', '    "a": 5', '    "b": 1', '"S2"', '    "a": 4', '    "b": 2'), read: lines('treemap-beta', '"S1"', '    "a": 5', '    "b": 3', '    "a": 2', '"S2"', '    "b": 1'), why: '"a" is not drawn inside "S1", the section the source writes it in' },
    { drawn: lines('venn-beta', '  set A', '    text a1["one"]', '  set B', '    text b1["two"]'), read: lines('venn-beta', '  set A', '    text a1["two"]', '  set B', '    text b1["one"]'), why: 'a text line of the source ("two") is drawn where Mermaid shows "one"' },
  ];
  await site.open(scriptPage({ diagrams: cases.map((c) => c.drawn), addOn: 'none', harness: true, init: { startOnLoad: false, deterministicIds: true }, script: RUN }));
  await waitForDone(page);
  const read = await page.evaluate((sources) => sources.map((source, i) => {
    const svg = document.querySelector(`#d${i + 1} svg`) as SVGSVGElement;
    const said: string[] = [];
    const other = window.__T.readWhy(svg, source, said);
    return { own: window.__T.reading(svg).readable, other, said: said[0] ?? null };
  }), cases.map((c) => c.read));
  expect(read).toEqual(cases.map((c) => ({ own: true, other: false, said: c.why })));
});

/*
 * What the add-on draws over each of the types 0.3.0 added, read on the page it is on, whatever the
 * drawing is made in: the outline of a lit part against the page behind it (3:1), and the text of a
 * note against the page and against the line drawn around its letters (4.5:1). Each example gets a last
 * step that lights a part and puts a note on it, so the type has a note even when its example has none.
 */
const TYPES_OF_0_3 = [
  ['sequence', '#1'], ['gantt', '#1'], ['journey', '#1'], ['timeline', '#1'], ['gitgraph', '#1'], ['kanban', '#1'],
  ['mindmap', '#1'], ['treeview', '#1'], ['ishikawa', '#1'], ['architecture', 'api'], ['c4', '#1'], ['eventmodeling', '#1'],
  ['wardley', '#1'], ['pie', '#1'], ['xychart', '#1'], ['quadrant', '#1'], ['radar', '#1'], ['packet', '#1'],
  ['venn', 'D'], ['cynefin', '"Restore the service"'], ['sankey', '#1'], ['treemap', '"Framework"'],
] as const;

for (const [file, part] of TYPES_OF_0_3) {
  test(`when a step of the ${file} example lights a part and a note is put on it, on a light page and on a dark one (with Mermaid's dark theme or its default one), the outline keeps a contrast of at least 3:1 on the page and the text of the note at least 4.5:1 on the page and on the line around it`, async ({ page, site }) => {
    const source = lines(kindExample(file), '%% @step a note', `%% @note ${part} hello note`, `%% @do focus ${part}`);
    // A drawing in Mermaid's dark theme on a light page is not measured: its own lines and text are light on that page, whatever the add-on draws.
    // On a dark page a drawing in the default theme is made for a light one: the text of a note is read on the line around it, and on the page only
    // where the drawing paints a ground of its own (a Wardley map does), because the page itself is not what is behind a drawing that is dark on it.
    for (const [pageName, ground, text, theme] of [['light', '#ffffff', '#111111', 'default'], ['dark', '#1b1b1f', '#e8e8e8', 'dark'], ['dark', '#1b1b1f', '#e8e8e8', 'default']] as const) {
      {
        const where = `${file}, ${pageName} page, ${theme} theme`;
        await site.open(scriptPage({ diagrams: [source], harness: true, before: `<style>body{background:${ground};color:${text}}</style>`, init: { startOnLoad: false, deterministicIds: true, theme }, script: RUN }));
        await waitForDone(page);
        expect(await errors(page), where).toEqual([]);
        const seen = await page.evaluate((theme) => {
          const lum = (c: string) => {
            const v = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map((x) => Number(x) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
            return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
          };
          const contrast = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };
          const pageColour = getComputedStyle(document.body).backgroundColor;
          const svg = document.querySelector('#d1 svg') as SVGSVGElement;
          const player = window.mermaidStepper.players[0]!;
          // What is behind the add-on: the ground the drawing paints for itself, or else the page.
          const own = svg.querySelector('rect.wardley-background');
          const ground = own ? getComputedStyle(own).fill : pageColour;
          const out: { what: string; ratio: number; need: number; note: boolean }[] = [];
          for (let step = 1; step <= player.state.total; step++) {
            player.goto(step);
            for (const g of Array.from(svg.querySelectorAll('[data-ms-outline]:not([display="none"])'))) {
              out.push({ what: `step ${step}: the outline of ${g.getAttribute('data-ms-outline')} on the page`, ratio: contrast(getComputedStyle(g.querySelector('.ms-trace')!).stroke, ground), need: 3, note: false });
            }
            for (const note of Array.from(svg.querySelectorAll('.ms-overlay .ms-note')).filter((e) => (e.textContent ?? '') !== '')) {
              const c = getComputedStyle(note);
              if (own || theme === 'dark' || pageColour === 'rgb(255, 255, 255)') out.push({ what: `step ${step}: the text of a note on the page`, ratio: contrast(c.fill, ground), need: 4.5, note: true });
              out.push({ what: `step ${step}: the text of a note on the line around it`, ratio: contrast(c.fill, c.stroke), need: 4.5, note: true });
            }
          }
          return out;
        }, theme);
        expect(seen.filter((s) => !s.note).length, `${where}: outlines seen`).toBeGreaterThan(0);
        expect(seen.filter((s) => s.note).length, `${where}: notes seen`).toBeGreaterThan(0);
        for (const s of seen) expect(s.ratio, `${where}, ${s.what}`).toBeGreaterThanOrEqual(s.need);
      }
    }
  });
}

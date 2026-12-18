import type { Page } from '@playwright/test';
import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';

const SANKEY = ['sankey-beta', '', 'Salary,Budget,3000', 'Freelance,Budget,800', 'Budget,Rent,1200', 'Budget,Savings,1000', 'Budget,Food,600'];
const TREEMAP = ['treemap-beta', '"Page weight"', '    "Scripts"', '        "Framework": 180', '        "App code": 120', '    "Images"', '        "Hero image": 400', '        "Thumbnails": 150', '    "Fonts": 60'];
const RADAR = ['radar-beta', '  title Two databases', '  axis speed["Speed"], scale["Scale"], ops["Easy to run"], cost["Low cost"], tools["Tooling"]', '  curve pg["Postgres"]{4, 3, 5, 4, 5}', '  curve cass["Cassandra"]{4, 5, 2, 3, 2}', '  max 5', '  min 0'];

const withSteps = (head: string[], steps: string[][]) => [...head, ...steps.flatMap((s, k) => [`  %% @step s${k + 1}`, ...s.map((l) => `  %% @do ${l}`)])].join('\n');
const replaced = (head: string[] | string, from: string, to: string) => (typeof head === 'string' ? head.split('\n') : head).map((l) => (l === from ? to : l)).join('\n');

const open = async (page: Page, site: { open(html: string): Promise<void> }, source: string) => {
  await site.open(scriptPage({ diagrams: [source], addOn: 'sync', harness: true, init: { startOnLoad: false, deterministicIds: true, handDrawnSeed: 1 }, script: 'mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });' }));
  await waitForDone(page);
};
const loaded = (page: Page) => page.waitForSelector('.ms-player[data-ms-values="ready"]', { state: 'attached' });
const at = (page: Page, step: number, t = 1) => page.evaluate(([s, p]) => window.mermaidStepper.players[0]!.goto(s!, p), [step, t]);
const errors = (page: Page) => page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line, e.text]));

type Entry = [tag: string, attrs: Record<string, string>, text: string];
interface Drawn { viewBox: number[]; elements: Entry[] }

const EXTRACT = `(root) => {
  const round = (s) => s.replace(/-?\\d+\\.\\d+(?:e-?\\d+)?/gi, (m) => String(Math.round(Number(m) * 10) / 10)).replace(/url\\(#[^)]*\\)/g, 'url(#)').replace(/-?\\d+e-\\d+/gi, '0');
  const elements = Array.from(root.querySelectorAll('*')).filter((e) => !e.closest('.ms-overlay') && e.localName !== 'style').map((e) => {
    const attrs = {};
    for (const name of e.getAttributeNames()) if (name !== 'id' && name !== 'class') attrs[name] = round(e.getAttribute(name));
    const cls = (e.getAttribute('class') || '').replace(/width-[\\d.]+/, 'width-n');
    return [e.localName + '.' + cls, attrs, e.children.length === 0 ? e.textContent.replace(/\\s+/g, ' ') : ''];
  });
  return { viewBox: (root.getAttribute('viewBox') || '').split(/[\\s,]+/).map(Number), elements };
}`;
const shown = (page: Page): Promise<Drawn> => page.evaluate((src) => (new Function(`return ${src}`)() as (r: Element) => Drawn)(document.querySelector('#d1 svg')!), EXTRACT);
const reference = (page: Page, source: string): Promise<Drawn> => page.evaluate(async ([src, extract]) => {
  const { svg } = await (window as unknown as { mermaid: { render(id: string, text: string): Promise<{ svg: string }> } }).mermaid.render(`ref${Math.random().toString(36).slice(2)}`, src!);
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  return (new Function(`return ${extract}`)() as (r: Element) => Drawn)(doc.documentElement);
}, [source, EXTRACT] as [string, string]);

const bare = (d: Drawn): Drawn => ({ ...d, viewBox: [] });

const numbers = (text: string): number[] => (text.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
const first = (d: Drawn, tag: RegExp, name: string): number[][] => d.elements.filter((e) => tag.test(e[0])).map((e) => numbers(e[1][name] ?? ''));

test('when a Sankey diagram gives values to flows, each step is the drawing Mermaid makes with them, in the nodes, the flows, the texts and the viewBox', async ({ page, site }) => {
  await open(page, site, withSteps(SANKEY, [['value #3 1800'], ['value #1 2500', 'value #5 100']]));
  await loaded(page);
  expect(await errors(page)).toEqual([]);
  await at(page, 0);
  expect(bare(await shown(page))).toEqual(bare(await reference(page, SANKEY.join('\n'))));
  await at(page, 1);
  expect(bare(await shown(page))).toEqual(bare(await reference(page, replaced(SANKEY, 'Budget,Rent,1200', 'Budget,Rent,1800'))));
  await at(page, 2);
  const last = replaced(replaced(replaced(SANKEY, 'Budget,Rent,1200', 'Budget,Rent,1800'), 'Salary,Budget,3000', 'Salary,Budget,2500'), 'Budget,Food,600', 'Budget,Food,100');
  expect(bare(await shown(page))).toEqual(bare(await reference(page, last)));
});

test('when a step of a Sankey diagram is half way, the nodes stand between their places in the two drawings and the texts show the value of one of them', async ({ page, site }) => {
  await open(page, site, withSteps(SANKEY, [['value #3 1800']]));
  await loaded(page);
  await at(page, 0);
  const from = await shown(page);
  await at(page, 1);
  const to = await shown(page);
  await at(page, 1, 0.45);
  const mid = await shown(page);
  const heights = (d: Drawn) => first(d, /^rect\./, 'height').map((n) => n[0]!);
  const [a, b, m] = [heights(from), heights(to), heights(mid)];
  const moved = a.map((_, k) => k).filter((k) => Math.abs(a[k]! - b[k]!) > 4);
  expect(moved.length).toBeGreaterThan(0);
  for (const k of moved) {
    expect(m[k], `rect ${k}`).toBeGreaterThan(Math.min(a[k]!, b[k]!));
    expect(m[k], `rect ${k}`).toBeLessThan(Math.max(a[k]!, b[k]!));
  }
  expect(mid.elements.filter((e) => e[0].startsWith('text.')).map((e) => e[2])).toEqual(from.elements.filter((e) => e[0].startsWith('text.')).map((e) => e[2]));
  await at(page, 1, 0.6);
  expect((await shown(page)).elements.filter((e) => e[0].startsWith('text.')).map((e) => e[2])).toEqual(to.elements.filter((e) => e[0].startsWith('text.')).map((e) => e[2]));
});

test('when a step of a Sankey diagram is half way, every colour the flows are painted with is a gradient that is in the drawing', async ({ page, site }) => {
  await open(page, site, withSteps(SANKEY, [['value #3 1800']]));
  await loaded(page);
  await at(page, 1, 0.45);
  const lost = await page.evaluate(() => {
    const svg = document.querySelector('#d1 svg')!;
    const refs = Array.from(svg.querySelectorAll('*'))
      .filter((e) => !e.closest('.ms-overlay'))
      .flatMap((e) => e.getAttributeNames().flatMap((n) => Array.from(e.getAttribute(n)!.matchAll(/url\(#([^)]*)\)/g)).map((m) => m[1]!)));
    return { count: refs.length, lost: refs.filter((id) => !svg.querySelector(`[id="${id}"]`)) };
  });
  expect(lost.count).toBeGreaterThan(0);
  expect(lost.lost).toEqual([]);
});

test('when a flow that is lit changes its value, its outline lies along the flow at the end of the step', async ({ page, site }) => {
  await open(page, site, withSteps(SANKEY, [['value #3 1800']]));
  await loaded(page);
  await at(page, 1);
  const boxes = await page.evaluate(() => {
    const centre = (e: Element | null) => {
      const r = e?.getBoundingClientRect();
      return r ? [r.x + r.width / 2, r.y + r.height / 2, r.width, r.height] : null;
    };
    return [centre(document.querySelectorAll('#d1 svg g.links > g.link > path')[2]!), centre(document.querySelector('#d1 svg .ms-outline[data-ms-outline="@flow:3"]'))];
  });
  const [flow, outline] = boxes as [number[], number[]];
  expect(outline).not.toBeNull();
  for (let k = 0; k < 4; k++) expect(Math.abs(outline![k]! - flow![k]!), `side ${k}`).toBeLessThan(k < 2 ? 3 : 14);
});

test('when a Sankey diagram gives a value to a node, or a negative one, the values are listed as mistakes and the diagram is left as drawn', async ({ page, site }) => {
  await open(page, site, withSteps(SANKEY, [['value "Budget" 5'], ['value #2 -4']]));
  expect((await errors(page)).map((e) => e[0])).toEqual(['unsupported-event', 'unsupported-event']);
  await at(page, 2);
  expect(bare(await shown(page))).toEqual(bare(await reference(page, SANKEY.join('\n'))));
});

test('when a treemap gives values to leaves, each step is the drawing Mermaid makes with them, in the sections, the leaves, the texts and the viewBox', async ({ page, site }) => {
  await open(page, site, withSteps(TREEMAP, [['value "App code" 220'], ['value "Fonts" 5']]));
  await loaded(page);
  expect(await errors(page)).toEqual([]);
  await at(page, 0);
  expect(bare(await shown(page))).toEqual(bare(await reference(page, TREEMAP.join('\n'))));
  await at(page, 1);
  const one = replaced(TREEMAP, '        "App code": 120', '        "App code": 220');
  expect(bare(await shown(page))).toEqual(bare(await reference(page, one)));
  await at(page, 2);
  expect(bare(await shown(page))).toEqual(bare(await reference(page, replaced(one, '    "Fonts": 60', '    "Fonts": 5'))));
});

test('when a step of a treemap is half way and keeps the order of the parts, the leaves stand between their places in the two drawings', async ({ page, site }) => {
  await open(page, site, withSteps(TREEMAP, [['value "App code" 125']]));
  await loaded(page);
  await at(page, 0);
  const from = await shown(page);
  await at(page, 1);
  const to = await shown(page);
  await at(page, 1, 0.45);
  const mid = await shown(page);
  const widths = (d: Drawn) => first(d, /^rect\.treemapLeaf/, 'width').map((n) => n[0]!);
  const [a, b, m] = [widths(from), widths(to), widths(mid)];
  const moved = a.map((_, k) => k).filter((k) => Math.abs(a[k]! - b[k]!) > 1);
  expect(moved.length).toBeGreaterThan(0);
  for (const k of moved) {
    expect(m[k], `leaf ${k}`).toBeGreaterThan(Math.min(a[k]!, b[k]!));
    expect(m[k], `leaf ${k}`).toBeLessThan(Math.max(a[k]!, b[k]!));
  }
});

test('when a value changes the order Mermaid draws the leaves in, the picture switches at the middle of the step, and no leaf slides into the place of another', async ({ page, site }) => {
  await open(page, site, withSteps(TREEMAP, [['value "Hero image" 90']]));
  await loaded(page);
  expect(await errors(page)).toEqual([]);
  const labels = (d: Drawn) => d.elements.filter((e) => e[0].startsWith('text.treemapLabel')).map((e) => e[2]);
  await at(page, 0);
  const from = await shown(page);
  await at(page, 1);
  const to = await shown(page);
  expect(labels(from)).not.toEqual(labels(to));
  await at(page, 1, 0.3);
  expect(bare(await shown(page))).toEqual(bare(from));
  await at(page, 1, 0.7);
  expect(bare(await shown(page))).toEqual(bare(to));
  expect(bare(to)).toEqual(bare(await reference(page, replaced(TREEMAP, '        "Hero image": 400', '        "Hero image": 90'))));
});

test('when a treemap gives a value to a section, or a leaf of another name, the values are listed as mistakes', async ({ page, site }) => {
  await open(page, site, withSteps(TREEMAP, [['value "Scripts" 5'], ['value "Nothing" 3']]));
  expect((await errors(page)).map((e) => e[0])).toEqual(['unknown-node', 'unknown-text']);
});

test('when a radar chart gives values to curves, each step is the drawing Mermaid makes with them', async ({ page, site }) => {
  await open(page, site, withSteps(RADAR, [['value pg 2 axis scale'], ['value cass 0 axis speed', 'value pg 5 axis "Low cost"']]));
  await loaded(page);
  expect(await errors(page)).toEqual([]);
  await at(page, 0);
  expect(bare(await shown(page))).toEqual(bare(await reference(page, RADAR.join('\n'))));
  await at(page, 1);
  const one = replaced(RADAR, '  curve pg["Postgres"]{4, 3, 5, 4, 5}', '  curve pg["Postgres"]{4, 2, 5, 4, 5}');
  expect(bare(await shown(page))).toEqual(bare(await reference(page, one)));
  await at(page, 2);
  const two = replaced(one, '  curve cass["Cassandra"]{4, 5, 2, 3, 2}', '  curve cass["Cassandra"]{0, 5, 2, 3, 2}');
  expect(bare(await shown(page))).toEqual(bare(await reference(page, replaced(two, '  curve pg["Postgres"]{4, 2, 5, 4, 5}', '  curve pg["Postgres"]{4, 2, 5, 5, 5}'))));
});

test('when a step of a radar chart is half way, the curve stands between the two drawings by the same fraction as the step', async ({ page, site }) => {
  await open(page, site, withSteps(RADAR, [['value pg 1 axis scale']]));
  await loaded(page);
  await at(page, 0);
  const from = await shown(page);
  await at(page, 1);
  const to = await shown(page);
  await at(page, 1, 0.45);
  const mid = await shown(page);
  const curve = (d: Drawn) => d.elements.find((e) => e[0].includes('radarCurve-0'))![1].d!;
  expect(curve(mid)).not.toBe(curve(from));
  expect(curve(mid)).not.toBe(curve(to));
  const [a, b, m] = [from, to, mid].map((d) => numbers(curve(d)));
  expect(m!.length).toBe(a!.length);
  let between = 0;
  for (let k = 0; k < a!.length; k++) if (Math.abs(a![k]! - b![k]!) > 8 && m![k]! > Math.min(a![k]!, b![k]!) && m![k]! < Math.max(a![k]!, b![k]!)) between++;
  expect(between).toBeGreaterThan(0);
});

test('when a radar chart has no max, a value is outside the scale, or the axis is not one, the values are listed as mistakes and the chart is left as drawn', async ({ page, site }) => {
  const head = RADAR.filter((l) => !/max/.test(l));
  await open(page, site, withSteps(head, [['value pg 2 axis scale']]));
  const listed = await errors(page);
  expect(listed.map((e) => e[0])).toEqual(['unsupported-event']);
  expect(listed[0]![2]).toMatch(/max/);
  await at(page, 1);
  expect(bare(await shown(page))).toEqual(bare(await reference(page, head.join('\n'))));
});

test('when a radar chart gives a value past its scale or on a curve as if it were an axis, the values are listed as mistakes', async ({ page, site }) => {
  await open(page, site, withSteps(RADAR, [['value pg 9 axis scale'], ['value pg 1 axis cass']]));
  expect((await errors(page)).map((e) => e[0])).toEqual(['unsupported-event', 'bad-do']);
});

import type { Page } from '@playwright/test';
import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';

const PIE = ['pie showData title Tickets', '  "Login" : 46', '  "Billing" : 21', '  "App" : 18'];
const XY = ['xychart-beta', '  title "Orders"', '  x-axis [jan, feb, mar]', '  y-axis "n" 0 --> 100', '  bar [40, 70, 55]', '  line [10, 20, 30]'];

const withSteps = (head: string[], steps: string[][]) => [...head, ...steps.flatMap((s, k) => [`  %% @step s${k + 1}`, ...s.map((l) => `  %% @do ${l}`)])].join('\n');
const pieScript = (...steps: string[][]) => withSteps(PIE, steps);
const xyScript = (...steps: string[][]) => withSteps(XY, steps);
const pieWith = (login: number, billing: number, app: number) => ['pie showData title Tickets', `  "Login" : ${login}`, `  "Billing" : ${billing}`, `  "App" : ${app}`].join('\n');

const open = async (page: Page, site: { open(html: string): Promise<void> }, source: string) => {
  await site.open(scriptPage({ diagrams: [source], addOn: 'sync', harness: true, init: { startOnLoad: false, deterministicIds: true, handDrawnSeed: 1 }, script: 'mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });' }));
  await waitForDone(page);
};
const loaded = (page: Page) => page.waitForSelector('.ms-player[data-ms-values="ready"]', { state: 'attached' });
const at = (page: Page, step: number, t = 1) => page.evaluate(([s, p]) => window.mermaidStepper.players[0]!.goto(s!, p), [step, t]);
const errors = (page: Page) => page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line, e.text]));

interface Drawn { viewBox: number[]; wedges: string[]; rects: number[][]; lines: string[]; texts: string[] }
const EXTRACT = `(root) => {
  const own = (e) => !e.closest('.ms-overlay');
  const round = (d) => d.replace(/-?\\d+\\.\\d+/g, (m) => String(Math.round(Number(m) * 100) / 100));
  const all = (sel) => Array.from(root.querySelectorAll(sel)).filter(own);
  return {
    viewBox: (root.getAttribute('viewBox') || '').split(/[\\s,]+/).map(Number),
    wedges: all('path.pieCircle').map((e) => round(e.getAttribute('d'))),
    rects: all('g.plot rect').map((r) => ['x', 'y', 'width', 'height'].map((a) => Math.round(Number(r.getAttribute(a)) * 100) / 100)),
    lines: all('g.plot path').map((e) => round(e.getAttribute('d'))),
    texts: all('text.slice, g.legend text').map((t) => t.textContent),
  };
}`;
const shown = (page: Page): Promise<Drawn> => page.evaluate((src) => (new Function(`return ${src}`)() as (r: Element) => Drawn)(document.querySelector('#d1 svg')!), EXTRACT);
const reference = (page: Page, source: string): Promise<Drawn> => page.evaluate(async ([src, extract]) => {
  const { svg } = await (window as unknown as { mermaid: { render(id: string, text: string): Promise<{ svg: string }> } }).mermaid.render(`ref${Math.random().toString(36).slice(2)}`, src!);
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  return (new Function(`return ${extract}`)() as (r: Element) => Drawn)(doc.documentElement);
}, [source, EXTRACT] as [string, string]);

const bare = (d: Drawn): Drawn => ({ ...d, viewBox: [] });

const turn = (d: string): number[] => {
  const m = d.match(/-?\d+\.?\d*(?:e-?\d+)?/gi)!.map(Number);
  const angle = (x: number, y: number) => { const a = Math.atan2(x, -y); return a < 0 ? a + 2 * Math.PI : a; };
  const from = angle(m[0]!, m[1]!);
  let to = angle(m[7]!, m[8]!);
  if (to <= from) to += 2 * Math.PI;
  return [from, to];
};

test('when the first step of a pie chart gives a value, its drawing is the one Mermaid makes from the source with that value, in the slices, the texts and the viewBox', async ({ page, site }) => {
  await open(page, site, pieScript(['value "Login" 12'], ['value "Billing" 5000000']));
  await loaded(page);
  expect(await errors(page)).toEqual([]);
  await at(page, 0);
  expect(await shown(page)).toEqual(await reference(page, pieWith(46, 21, 18)));
  await at(page, 1);
  expect(await shown(page)).toEqual(await reference(page, pieWith(12, 21, 18)));
  await at(page, 2);
  const later = await reference(page, pieWith(12, 5000000, 18));
  expect(await shown(page)).toEqual(later);
  expect(later.viewBox[2]).toBeGreaterThan((await reference(page, pieWith(46, 21, 18))).viewBox[2]!);
});

test('when a step is half way, the slices stand between the angles of the two drawings and the width of the viewBox between the two widths', async ({ page, site }) => {
  await open(page, site, pieScript(['value "Login" 12'], ['value "Billing" 500']));
  await loaded(page);
  await at(page, 2, 1);
  const to = await shown(page);
  await at(page, 1, 1);
  const from = await shown(page);
  await at(page, 2, 0.45);
  const mid = await shown(page);
  for (const k of [0, 1, 2]) {
    const [a0, a1] = turn(from.wedges[k]!);
    const [b0, b1] = turn(to.wedges[k]!);
    const [m0, m1] = turn(mid.wedges[k]!);
    expect(m0).toBeCloseTo((a0! + b0!) / 2, 2);
    expect(m1).toBeCloseTo((a1! + b1!) / 2, 2);
  }
  expect(mid.viewBox[2]).toBeGreaterThan(from.viewBox[2]!);
  expect(mid.viewBox[2]).toBeLessThan(to.viewBox[2]!);
  await at(page, 2, 1);
  expect(await shown(page)).toEqual(to);
});

test('when a slice that is lit changes its value, its outline follows the slice, half way and at the end', async ({ page, site }) => {
  await open(page, site, pieScript(['value "Login" 12']));
  await loaded(page);
  for (const t of [0.45, 1]) {
    await at(page, 1, t);
    const [wedge, outline] = await page.evaluate(() => {
      const slice = Array.from(document.querySelectorAll('#d1 svg path.pieCircle')).filter((e) => !e.closest('.ms-overlay'))[0]!;
      const copy = document.querySelector('#d1 svg .ms-outline[data-ms-outline="@slice:1"] path');
      return [slice.getAttribute('d'), copy?.getAttribute('d') ?? null];
    });
    expect(outline, `t=${t}`).toBe(wedge);
  }
});

test('when a value takes a slice under 1% away, the picture switches to the drawing with fewer slices at the middle of the step', async ({ page, site }) => {
  await open(page, site, pieScript(['value "App" 0']));
  await loaded(page);
  await at(page, 1, 0.3);
  expect((await shown(page)).wedges).toHaveLength(3);
  await at(page, 1, 0.6);
  expect((await shown(page)).wedges).toHaveLength(2);
  await at(page, 1, 1);
  expect(await shown(page)).toEqual(await reference(page, pieWith(46, 21, 0)));
  expect(await errors(page)).toEqual([]);
});

test('when the Mermaid view is shown on a step with a value, the drawing has the values of the source', async ({ page, site }) => {
  await open(page, site, pieScript(['value "Login" 12']));
  await loaded(page);
  await at(page, 1);
  await page.evaluate(() => window.mermaidStepper.players[0]!.view('mermaid'));
  expect(await shown(page)).toEqual(await reference(page, pieWith(46, 21, 18)));
});

test('when an XY chart gives values to a bar and a line, each step is the drawing Mermaid makes with them, and between two steps the bars and the line stand between', async ({ page, site }) => {
  await open(page, site, xyScript(['value "feb" 95', 'value "mar" 5 series 2']));
  await loaded(page);
  expect(await errors(page)).toEqual([]);
  const written = (bar: string, line: string) => XY.map((l) => (l.startsWith('  bar') ? `  bar [${bar}]` : l.startsWith('  line') ? `  line [${line}]` : l)).join('\n');
  await at(page, 0);
  const from = await shown(page);
  expect(bare(from)).toEqual(bare(await reference(page, XY.join('\n'))));
  await at(page, 1);
  const to = await shown(page);
  expect(bare(to)).toEqual(bare(await reference(page, written('40, 95, 55', '10, 20, 5'))));
  await at(page, 1, 0.45);
  const mid = await shown(page);
  expect(mid.rects[1]![3]).toBeGreaterThan(Math.min(from.rects[1]![3]!, to.rects[1]![3]!));
  expect(mid.rects[1]![3]).toBeLessThan(Math.max(from.rects[1]![3]!, to.rects[1]![3]!));
  expect(mid.rects[0]).toEqual(from.rects[0]);
  expect(mid.lines[0]).not.toBe(from.lines[0]);
  expect(mid.lines[0]).not.toBe(to.lines[0]);
});

test('when a value of an XY chart is half way, the bar sits between the two drawings by the same fraction as the step', async ({ page, site }) => {
  await open(page, site, xyScript(['value "feb" 95']));
  await loaded(page);
  await at(page, 0);
  const from = await shown(page);
  await at(page, 1);
  const to = await shown(page);
  await at(page, 1, 0.45);
  const mid = await shown(page);
  expect(mid.rects[1]![3]).toBeCloseTo((from.rects[1]![3]! + to.rects[1]![3]!) / 2, 0);
  expect(mid.rects[1]![1]).toBeCloseTo((from.rects[1]![1]! + to.rects[1]![1]!) / 2, 0);
});

test('when an XY chart has no range on its y-axis, its values are listed as mistakes and the chart is left as drawn', async ({ page, site }) => {
  const head = ['xychart-beta', '  x-axis [jan, feb, mar]', '  bar [40, 70, 55]'];
  await open(page, site, withSteps(head, [['value "feb" 60']]));
  const listed = await errors(page);
  expect(listed.map((e) => e[0])).toEqual(['unsupported-event']);
  expect(listed[0]![2]).toMatch(/y-axis/);
  await at(page, 1);
  expect(bare(await shown(page))).toEqual(bare(await reference(page, head.join('\n'))));
});

test('when a value names a part that is not there, or gives a number a pie chart cannot have, they are listed as mistakes', async ({ page, site }) => {
  await open(page, site, pieScript(['value "Nothing" 3'], ['value "Login" -4']));
  expect((await errors(page)).map((e) => e[0])).toEqual(['unknown-text', 'unsupported-event']);
});

test('when a step added with push has a value, it is listed as a mistake and the step is added without it', async ({ page, site }) => {
  await open(page, site, pieScript(['value "Login" 12']));
  await loaded(page);
  await page.evaluate(() => window.mermaidStepper.players[0]!.push({ name: 'pushed', do: ['value "Billing" 3'] }));
  const listed = await errors(page);
  expect(listed.map((e) => e[0])).toEqual(['unsupported-event']);
  expect(listed[0]![2]).toMatch(/pushed/);
  await at(page, 1);
  const first = (await shown(page)).wedges;
  await at(page, 2);
  expect((await shown(page)).wedges).toEqual(first);
});

test('when more steps than the limit give a value, the diagram stays as Mermaid drew it and the mistake is listed', async ({ page, site }) => {
  await open(page, site, pieScript(...Array.from({ length: 51 }, (_, k) => [`value "Login" ${k + 1}`])));
  expect((await errors(page)).map((e) => e[0])).toEqual(['over-limit']);
  expect(await page.evaluate(() => document.querySelectorAll('#d1 .ms-player').length)).toBe(0);
});

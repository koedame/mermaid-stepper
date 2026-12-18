import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect, ROOT, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { parse } from '../../src/script/parse.js';
import { KINDS_FROM_12 } from './support/plain-draw';

/*
 * A step with a zoom moves the picture's view to the parts it names, in the shape of the whole
 * drawing so that the drawing keeps the height the page made room for, and moves it back with
 * "zoom -", in the overview and in the Mermaid view. It is slower than the step is long by half,
 * a jump with reduced motion, and said in words.
 */

const MINDMAP = [
  'mindmap',
  '  root((Dinner))',
  '    starters[Starters]',
  '      soup[Soup]',
  '      salad[Salad]',
  '    mains[Mains]',
  '      pasta[Pasta]',
  '      fish[Fish]',
  '    dessert[Dessert]',
  '      cake[Cake]',
  '      fruit[Fruit]',
  '  %% @step Whole picture',
  '  %% @do focus soup',
  '  %% @step Mains',
  '  %% @do zoom mains pasta',
  '  %% @step Still there',
  '  %% @do focus pasta',
  '  %% @step Back',
  '  %% @do zoom -',
].join('\n');

const open = async (page: Page, site: { open(html: string): Promise<void> }, source: string) => {
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
};

/** The view and the height of the first diagram's drawing at a point of the script. */
const viewAt = (page: Page, step: number, t: number) => page.evaluate(({ step, t }) => {
  const el = document.querySelector('#d1') as HTMLElement;
  window.mermaidStepper.get(el)!.goto(step, t);
  const svg = el.querySelector('svg') as SVGSVGElement;
  const v = svg.viewBox.baseVal;
  return { x: v.x, y: v.y, w: v.width, h: v.height, ratio: v.width / v.height, height: svg.getBoundingClientRect().height, width: svg.getBoundingClientRect().width };
}, { step, t });

type View = { x: number; y: number; w: number; h: number; height: number };
const seriesOf = (alias: string) => Number(/^mermaid-(\d+)/.exec(alias)?.[1]);

test.describe('zoom', () => {
  test('when a step zooms to some parts, the view ends on a window round them that is smaller than the whole and has its shape, and the drawing keeps its height', async ({ page, site }) => {
    await open(page, site, MINDMAP);
    const whole = await viewAt(page, 1, 1);
    const zoomed = await viewAt(page, 2, 1);
    expect(zoomed.w).toBeLessThan(whole.w);
    expect(zoomed.h).toBeLessThan(whole.h);
    expect(zoomed.ratio).toBeCloseTo(whole.ratio, 3);
    expect(zoomed.height).toBeCloseTo(whole.height, 1);
    expect(zoomed.width).toBeCloseTo(whole.width, 1);
    // The window lies inside the whole drawing.
    expect(zoomed.x).toBeGreaterThanOrEqual(whole.x - 0.01);
    expect(zoomed.y).toBeGreaterThanOrEqual(whole.y - 0.01);
    expect(zoomed.x + zoomed.w).toBeLessThanOrEqual(whole.x + whole.w + 0.01);
    expect(zoomed.y + zoomed.h).toBeLessThanOrEqual(whole.y + whole.h + 0.01);
  });

  test('when the step begins, the view is still the one before, and it has moved part of the way as the step goes on, and has arrived by half of the step', async ({ page, site }) => {
    await open(page, site, MINDMAP);
    const before = await viewAt(page, 1, 1);
    const start = await viewAt(page, 2, 0);
    const middle = await viewAt(page, 2, 0.25);
    const half = await viewAt(page, 2, 0.5);
    const end = await viewAt(page, 2, 1);
    expect(start.w).toBeCloseTo(before.w, 3);
    expect(middle.w).toBeLessThan(before.w);
    expect(middle.w).toBeGreaterThan(end.w);
    expect(half.w).toBeCloseTo(end.w, 3);
    expect(half.x).toBeCloseTo(end.x, 3);
  });

  test('when a step after the zoom does not zoom, the view stays; when "zoom -" comes, the whole drawing is back', async ({ page, site }) => {
    await open(page, site, MINDMAP);
    const whole = await viewAt(page, 1, 1);
    const zoomed = await viewAt(page, 2, 1);
    const stays = await viewAt(page, 3, 1);
    const back = await viewAt(page, 4, 1);
    expect(stays).toMatchObject({ x: zoomed.x, y: zoomed.y, w: zoomed.w, h: zoomed.h });
    expect(back).toMatchObject({ x: whole.x, y: whole.y, w: whole.w, h: whole.h });
  });

  test('when the first picture, the overview and the Mermaid view are shown, the view is the whole drawing', async ({ page, site }) => {
    await open(page, site, MINDMAP);
    const whole = await viewAt(page, 1, 1);
    await viewAt(page, 2, 1);
    expect(await viewAt(page, 0, 1)).toMatchObject({ w: whole.w, h: whole.h });
    const shown = await page.evaluate(() => {
      const el = document.querySelector('#d1') as HTMLElement;
      const p = window.mermaidStepper.get(el)!;
      const read = () => { const v = (el.querySelector('svg') as SVGSVGElement).viewBox.baseVal; return { w: v.width, h: v.height }; };
      p.goto(2, 1);
      p.view('overview');
      const overview = read();
      p.view('mermaid');
      const mermaid = read();
      p.view('anim');
      p.goto(2, 1);
      return { overview, mermaid, again: read() };
    });
    expect(shown.overview).toEqual({ w: whole.w, h: whole.h });
    expect(shown.mermaid).toEqual({ w: whole.w, h: whole.h });
    expect(shown.again.w).toBeLessThan(whole.w);
  });

  test('when the player is removed, the drawing is left with the whole view', async ({ page, site }) => {
    await open(page, site, MINDMAP);
    await viewAt(page, 1, 1);
    const zoomed = await viewAt(page, 2, 1);
    const left = await page.evaluate(() => {
      const el = document.querySelector('#d1') as HTMLElement;
      window.mermaidStepper.get(el)!.destroy();
      const v = (el.querySelector('svg') as SVGSVGElement).viewBox.baseVal;
      return { w: v.width, h: v.height };
    });
    // The drawing is left as it was before the player (a few units narrower than the widened whole), not in the window.
    expect(left.w).toBeGreaterThan(zoomed.w * 1.2);
  });

  test('when motion is reduced, the view jumps to the window at once, with no step on the way', async ({ page, site }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, site, MINDMAP);
    const whole = await viewAt(page, 1, 1);
    const jumped = await page.evaluate(() => {
      const el = document.querySelector('#d1') as HTMLElement;
      const p = window.mermaidStepper.get(el)!;
      p.goto(1, 1);
      p.next();
      const v = (el.querySelector('svg') as SVGSVGElement).viewBox.baseVal;
      return { w: v.width };
    });
    expect(jumped.w).toBeLessThan(whole.w);
  });

  test('when a step zooms, the live region says to which parts, and "zoom -" says the whole diagram; the drawing says that its view moves', async ({ page, site }) => {
    await open(page, site, MINDMAP);
    await page.evaluate(() => { window.mermaidStepper.get(document.querySelector('#d1') as HTMLElement)!.goto(2, 1); });
    await expect(page.locator('#d1 .ms-live')).toContainText('Zoomed to:');
    await expect(page.locator('#d1 .ms-live')).toContainText('Mains');
    await page.evaluate(() => { window.mermaidStepper.get(document.querySelector('#d1') as HTMLElement)!.goto(4, 1); });
    await expect(page.locator('#d1 .ms-live')).toContainText('Zoomed out: the whole diagram.');
    const label = await page.locator('#d1 svg').first().getAttribute('aria-label');
    expect(label).toContain('The view moves to parts of the diagram');
  });

  test('when a step zooms to a part that does not exist, the player reports a mistake and the view does not move', async ({ page, site }) => {
    await open(page, site, MINDMAP.replace('zoom mains pasta', 'zoom nothing'));
    const whole = await viewAt(page, 1, 1);
    expect(await viewAt(page, 2, 1)).toMatchObject({ w: whole.w, h: whole.h });
    const errors = await page.evaluate(() => window.mermaidStepper.get(document.querySelector('#d1') as HTMLElement)!.errors.map((e) => e.kind));
    expect(errors.length).toBeGreaterThan(0);
  });
});

/** Every example of the package: a part of each is zoomed to, and what the view does is the same in every kind of diagram. */
const EXAMPLES = readdirSync(path.join(ROOT, 'examples'))
  .filter((f) => f.endsWith('.mmd'))
  .sort()
  .map((f) => ({ where: `examples/${f}`, id: f.replace(/\.mmd$/, ''), source: readFileSync(path.join(ROOT, 'examples', f), 'utf8').replace(/\n+$/, '') }));

for (const { where, id, source } of EXAMPLES) {
  test(`when a step of ${where} zooms to its smallest named part, the view is a window of the shape of the whole drawing, inside it, and the height of the drawing does not change`, async ({ page, site, mermaid }) => {
    test.skip(seriesOf(mermaid) < 12 && (KINDS_FROM_12.includes(id) || /^(usecase|agentflow)(-beta)?\b/.test(source)), 'Mermaid 11 does not have this kind of diagram');
    expect(parse(source).script, `${where} is a script`).not.toBeNull();
    await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    const r = await page.evaluate(() => {
      const el = document.querySelector('#d1') as HTMLElement;
      const p = window.mermaidStepper.get(el)!;
      const svg = el.querySelector('svg') as SVGSVGElement;
      const map = window.__T.readDiagram(svg);
      if (!map) return null;
      // The parts that can be named, the smallest first; the first one that is not hidden is zoomed to.
      const named = map.parts
        .map((x) => ({
          name: x.id !== null && /^[A-Za-z_][\w-]*$/.test(x.id) ? x.id : x.text !== null && /^[^"\\\s][^"\\]*$/.test(x.text) && x.text.length < 40 ? `"${x.text}"` : x.number !== null ? `#${x.number}` : null,
          area: (x.box.x1 - x.box.x0) * (x.box.y1 - x.box.y0),
          side: Math.max(x.box.x1 - x.box.x0, x.box.y1 - x.box.y0),
        }))
        .filter((x) => x.name !== null && Number.isFinite(x.area) && x.area > 0)
        .sort((a, b) => a.area - b.area)
        .slice(0, 12);
      const read = () => {
        const v = svg.viewBox.baseVal;
        return { x: v.x, y: v.y, w: v.width, h: v.height, height: svg.getBoundingClientRect().height };
      };
      const tried: string[] = [];
      for (const pick of named) {
        const before = p.errors.length;
        p.push({ name: 'Zoomed', do: [`zoom ${pick.name}`] });
        const fresh = p.errors.slice(before).map((e) => `${e.kind}: ${e.message}`);
        if (fresh.length > 0) { tried.push(`${pick.name} -> ${fresh.join('; ')}`); continue; }
        const total = p.state.total;
        p.goto(total - 1, 1);
        const whole = read();
        p.goto(total, 1);
        const zoomed = read();
        p.goto(0, 1);
        const back = read();
        return { name: pick.name, side: pick.side, total, whole, zoomed, back, errors: fresh, tried };
      }
      return { name: null, side: 0, total: p.state.total, whole: null, zoomed: null, back: null, errors: tried, tried };
    });
    expect(r, `${where} has a part to zoom to`).not.toBeNull();
    expect(r!.errors, `${where} mistakes`).toEqual([]);
    expect(r!.whole, `${where} has a part that is not hidden`).not.toBeNull();
    const { whole, zoomed, back } = r! as { whole: View; zoomed: View; back: View };
    // A part much smaller than the drawing is a real window: the view is smaller than the whole.
    if (r!.side < Math.min(whole.w, whole.h) / 3) expect(zoomed.w, `${where} zooms in`).toBeLessThan(whole.w);
    expect(zoomed.w / zoomed.h, `${where} shape`).toBeCloseTo(whole.w / whole.h, 3);
    expect(zoomed.w).toBeLessThanOrEqual(whole.w + 0.01);
    expect(zoomed.h).toBeLessThanOrEqual(whole.h + 0.01);
    expect(zoomed.x).toBeGreaterThanOrEqual(whole.x - 0.01);
    expect(zoomed.y).toBeGreaterThanOrEqual(whole.y - 0.01);
    expect(zoomed.x + zoomed.w).toBeLessThanOrEqual(whole.x + whole.w + 0.01);
    expect(zoomed.y + zoomed.h).toBeLessThanOrEqual(whole.y + whole.h + 0.01);
    expect(zoomed.height, `${where} height`).toBeCloseTo(whole.height, 1);
    const valued = /^\s*%%\s*@do\s+value\b/m.test(source);
    if (valued) expect(back, `${where} first picture`).toMatchObject({ x: whole.x, y: whole.y, h: whole.h });
    else expect(back, `${where} first picture`).toMatchObject({ x: whole.x, y: whole.y, w: whole.w, h: whole.h });
  });
}

import type { Page } from '@playwright/test';
import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';

/*
 * A step with a spotlight lights the parts it names, as focus does, and dims every other part and
 * the lines that have no lit end, with a mark on Mermaid's own elements that comes off when the step
 * is left, in the overview and in the Mermaid view.
 */

const FLOW = [
  'flowchart LR',
  '  a[Order] --> b[Kitchen] --> c[Table]',
  '  d[Dishwasher] --> c',
  '  %% @step Look: the kitchen',
  '  %% @do spotlight b',
  '  %% @step Serve',
  '  %% @do X b -> c',
].join('\n');

const PIE = [
  'pie title Tickets',
  '  "Login" : 46',
  '  "Billing" : 21',
  '  "App" : 18',
  '  %% @step One',
  '  %% @do spotlight "Login"',
  '  %% @step Two',
  '  %% @do spotlight #2 #3',
].join('\n');

const open = async (page: Page, site: { open(html: string): Promise<void> }, source: string) => {
  await site.open(scriptPage({ diagrams: [source], harness: true, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
};

/** The texts of the elements of the first diagram that are dimmed at a point of the script, and their opacity. */
const dimmed = (page: Page, step: number, t: number) => page.evaluate(({ step, t }) => {
  const el = document.querySelector('#d1') as HTMLElement;
  window.mermaidStepper.get(el)!.goto(step, t);
  const marked = Array.from(el.querySelectorAll('[data-ms-dim]'));
  return {
    texts: marked.map((m) => (m.textContent ?? '').trim()).filter((x) => x !== '').sort(),
    opacity: marked.length === 0 ? null : Number(getComputedStyle(marked[0] as Element).opacity),
    count: marked.length,
    lines: marked.filter((m) => m.localName === 'path' || m.closest('.edgePaths') !== null).length,
  };
}, { step, t });

test.describe('spotlight', () => {
  test('when a step spotlights a node, the other nodes and the lines without a lit end are dimmed, and the node and its lines are not', async ({ page, site }) => {
    await open(page, site, FLOW);
    const d = await dimmed(page, 1, 1);
    expect(d.texts).toEqual(expect.arrayContaining(['Order', 'Table', 'Dishwasher']));
    expect(d.texts).not.toContain('Kitchen');
    expect(d.opacity).toBeCloseTo(0.3, 2);
    // Two arrows touch Kitchen (Order → Kitchen → Table) and stay; only Dishwasher → Table is dimmed.
    expect(d.lines).toBe(1);
  });

  test('when the step begins, the dimming has not come yet, and it comes as the step goes on', async ({ page, site }) => {
    await open(page, site, FLOW);
    const early = await dimmed(page, 1, 0);
    const later = await dimmed(page, 1, 0.15);
    const done = await dimmed(page, 1, 1);
    expect(early.opacity === null || (early.opacity as number) > 0.99).toBe(true);
    expect(later.opacity).toBeGreaterThan(done.opacity as number);
    expect(later.opacity).toBeLessThan(1);
  });

  test('when the step is left, nothing is dimmed: the next step, the first picture and the overview show every part', async ({ page, site }) => {
    await open(page, site, FLOW);
    expect((await dimmed(page, 1, 1)).count).toBeGreaterThan(0);
    expect((await dimmed(page, 2, 1)).count).toBe(0);
    expect((await dimmed(page, 0, 1)).count).toBe(0);
  });

  test('when a pie chart spotlights a slice, the other slices are dimmed and the slice is not; the next spotlight moves on', async ({ page, site }) => {
    await open(page, site, PIE);
    const one = await dimmed(page, 1, 1);
    expect(one.count).toBeGreaterThan(0);
    expect(one.texts.join(' ')).toContain('Billing');
    expect(one.texts.join(' ')).not.toContain('Login');
    const two = await dimmed(page, 2, 1);
    expect(two.texts.join(' ')).toContain('Login');
    expect(two.texts.join(' ')).not.toContain('Billing');
  });

  test('when the player is removed, no element keeps a mark', async ({ page, site }) => {
    await open(page, site, FLOW);
    await dimmed(page, 1, 1);
    const left = await page.evaluate(() => {
      const el = document.querySelector('#d1') as HTMLElement;
      window.mermaidStepper.get(el)!.destroy();
      return el.querySelectorAll('[data-ms-dim]').length;
    });
    expect(left).toBe(0);
  });
});

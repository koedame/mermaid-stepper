import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';

const SOURCE = [
  'flowchart LR',
  '  a[Start] --> b[Check] --> c[Done]',
  '  b --> d[Other]',
  '  %% @cap b 2',
  '  %% @item X at=a',
  '  %% @step one',
  '  %% @do X -> b not d',
  '  %% @do busy b 2 working',
  '  %% @do flag b ok',
  '  %% @do X ok',
  '  %% @do X tone 3',
  '  %% @step two',
  '  %% @do X copy Z -> c',
  '  %% @do note c arrived',
  '  %% @step three',
  '  %% @do X lost',
  '  %% @do Z end',
].join('\n');

/** The overlay's parts that are shown, by class, and a few facts about them. */
const shown = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const svg = document.querySelector('#d1 svg') as SVGSVGElement;
  const visible = (el: Element) => !el.closest('[display="none"]') && getComputedStyle(el).display !== 'none' && Number(el.closest('[opacity]')?.getAttribute('opacity') ?? '1') > 0;
  const count = (sel: string) => Array.from(svg.querySelectorAll(sel)).filter(visible).length;
  const item = (id: string) => svg.querySelector(`[data-ms-item="${id}"]`);
  const toneOf = (id: string) => { const r = item(id)?.querySelector('rect'); return r && visible(r) ? getComputedStyle(r).fill : null; };
  const dashedEdges = Array.from(svg.querySelectorAll('.edgePaths path, path[data-edge]')).filter((p) => getComputedStyle(p).strokeDasharray !== 'none').length;
  return {
    cells: count('.ms-cell'),
    bar: count('.ms-track') > 0 && count('.ms-fill') > 0 && Number(svg.querySelector('.ms-fill:not([display="none"])')?.getAttribute('width') ?? 0) > 0,
    flagOk: count('.ms-flag.ms-ok'),
    markOk: count('[data-ms-item="X"] .ms-mark.ms-ok'),
    toneX: toneOf('X'),
    tone3: getComputedStyle(svg.closest('.ms-player') as Element).getPropertyValue('--ms-t3').trim(),
    untaken: dashedEdges + count('.ms-line-alt'),
    crosses: count('.ms-x:not(.ms-bad)'),
    lostCross: count('.ms-x.ms-bad'),
    copy: item('Z') && visible(item('Z') as Element) ? 1 : 0,
    note: svg.querySelector('[data-ms-note="c"]')?.textContent ?? '',
    badges: Array.from(svg.querySelectorAll('.ms-badge')).filter(visible).map((b) => b.textContent).sort(),
  };
});

/** A colour as `rgb(r, g, b)`, however it was written. */
const rgb = (page: import('@playwright/test').Page, color: string) => page.evaluate((c) => { const el = document.createElement('div'); el.style.color = c; document.body.append(el); const out = getComputedStyle(el).color; el.remove(); return out; }, color);

test('FT-0013: when a script uses every effect, each one is drawn on the diagram at its step: free places, the busy bar, the result on a node, the mark and colour of an item, the path not taken with its ×, the copy, the note, the × of a lost item and the step numbers of the overview', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [SOURCE], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  const go = (step: number, t: number) => page.evaluate(([s, tt]) => window.mermaidStepper.players[0]!.goto(s!, tt), [step, t]);

  await go(1, 0.2);
  const choosing = await shown(page);
  expect(choosing.untaken, 'the paths to choose from are dashed').toBeGreaterThan(0);
  expect(choosing.crosses, 'no × before the choice').toBe(0);

  await go(1, 1);
  const one = await shown(page);
  expect(one.cells, 'free places on b').toBe(2);
  expect(one.bar, 'busy bar on b').toBe(true);
  expect(one.flagOk, 'result on b').toBe(1);
  expect(one.markOk, 'mark on X').toBe(1);
  expect(one.toneX).toBe(await rgb(page, one.tone3));
  expect(one.untaken, 'the path not taken stays dashed').toBeGreaterThan(0);
  expect(one.crosses, 'with an ×').toBe(1);

  await go(2, 1);
  const two = await shown(page);
  expect(two.copy, 'the copy Z').toBe(1);
  expect(two.note).toBe('arrived');

  await go(3, 0.9);
  expect((await shown(page)).lostCross, 'the × of the lost item').toBe(1);

  await page.evaluate(() => window.mermaidStepper.players[0]!.view('overview'));
  expect((await shown(page)).badges.length, 'step numbers in the overview').toBeGreaterThan(0);
  expect(site.problems).toEqual([]);
});

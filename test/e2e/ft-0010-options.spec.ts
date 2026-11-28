import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { QUEUE, APPROVAL, withOptions } from './support/examples';

async function open(page: import('@playwright/test').Page, site: { open(html: string): Promise<void> }, source: string) {
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
}

const state = (page: import('@playwright/test').Page) => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }));

test('FT-0010: when mode static, step 3 and t 0.45 are written, the diagram opens without controls at step 3 and progress 0.45', async ({ page, site }) => {
  await open(page, site, withOptions(QUEUE, 'mode static', 'step 3', 't 0.45'));
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
  expect(await page.locator('#d1 [data-ms-part="steps"]').count()).toBe(0);
  expect(await state(page)).toMatchObject({ step: 3, t: 0.45, playing: false });
});

test('FT-0010: when mode play is written, the diagram is playing within one second of opening', async ({ page, site }) => {
  await open(page, site, withOptions(QUEUE, 'mode play'));
  await expect.poll(async () => (await state(page)).playing, { timeout: 1000 }).toBe(true);
});

test('FT-0010: when view mermaid is written, the diagram opens in the Mermaid view', async ({ page, site }) => {
  await open(page, site, withOptions(QUEUE, 'view mermaid'));
  expect(await state(page)).toMatchObject({ view: 'mermaid', group: null });
});

test('FT-0010: when view overview and group 2 are written, the diagram opens in the overview of the second group', async ({ page, site }) => {
  await open(page, site, withOptions(APPROVAL, 'view overview', 'group 2'));
  expect(await state(page)).toMatchObject({ view: 'overview', group: 2 });
});

test('FT-0010: when group is more than the number of groups, the overview shows the last group', async ({ page, site }) => {
  await open(page, site, withOptions(APPROVAL, 'view overview', 'group 9'));
  expect(await state(page)).toMatchObject({ view: 'overview', group: 2 });
});

test('FT-0010: when controls off is written, there are no controls', async ({ page, site }) => {
  await open(page, site, withOptions(QUEUE, 'controls off'));
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
  expect(await page.locator('#d1 [data-ms-part="view"]').count()).toBe(0);
});

test('FT-0010: when legend open or legend none is written, the legend opens open or is not there', async ({ page, site }) => {
  await open(page, site, withOptions(QUEUE, 'legend open'));
  expect(await page.locator('#d1 [data-ms-part="legend"]').evaluate((d) => (d as HTMLDetailsElement).open)).toBe(true);
  await open(page, site, withOptions(QUEUE, 'legend none'));
  expect(await page.locator('#d1 [data-ms-part="legend"]').count()).toBe(0);
});

test('FT-0010: when speed 2 and loop on are written, the speed shows 2× and loop is on', async ({ page, site }) => {
  await open(page, site, withOptions(QUEUE, 'speed 2', 'loop on'));
  await expect(page.locator('#d1 [data-ms-part="speed"] option:checked')).toHaveText('2×');
  await expect(page.locator('#d1 [data-ms-part="loop"]')).toBeChecked();
});

test('FT-0010: when no option is written, the diagram opens before the start, animated, with controls, the legend closed, 1× and loop off', async ({ page, site }) => {
  await open(page, site, QUEUE);
  expect(await state(page)).toMatchObject({ step: 0, t: 1, view: 'anim', playing: false, group: null });
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
  expect(await page.locator('#d1 [data-ms-part="legend"]').evaluate((d) => (d as HTMLDetailsElement).open)).toBe(false);
  await expect(page.locator('#d1 [data-ms-part="speed"] option:checked')).toHaveText('1×');
  await expect(page.locator('#d1 [data-ms-part="loop"]')).not.toBeChecked();
});

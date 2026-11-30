import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { example } from './support/examples';

const MOVE_ONLY = 'flowchart LR\n  a --> b\n  %% @step Move\n  %% @do X a -> b';

test('when the legend is opened, it lists only the effects each diagram uses, with the @legend wording for turning back', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [example('cache'), MOVE_ONLY] }));
  await waitForDiagrams(page);
  for (const id of ['d1', 'd2']) await page.locator(`#${id} [data-ms-part="legend"] summary`).click();
  const effects = (id: string) => page.locator(`#${id} [data-ms-part="legend"] [data-ms-effect]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-ms-effect')));
  expect(await effects('d1')).toEqual(['item', 'move', 'active', 'slot', 'work', 'alt', 'bounce', 'flag', 'note', 'copy', 'gone']);
  await expect(page.locator('#d1 [data-ms-effect="bounce"]')).toHaveText('Going and turning back means it looked in the cache');
  expect(await effects('d2')).toEqual(['item', 'move', 'active']);
});

test('when the name of the fifth step is pressed, the diagram shows step 5 finished and that name is marked', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [example('cache')] }));
  await waitForDiagrams(page);
  await page.locator('#d1 [data-ms-step="5"]').click();
  expect(await page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 5, t: 1 });
  await expect(page.locator('#d1 [data-ms-step="5"]')).toHaveAttribute('aria-current', 'step');
  expect(await page.locator('#d1 [aria-current="step"]').count()).toBe(1);
});

const SHOW_ONLY = 'flowchart LR\n  a --> b\n  %% @hide b\n  %% @step Show\n  %% @do show b';
const SHOW_AND_HIDE = `${SHOW_ONLY}\n  %% @step Hide\n  %% @do hide b`;

test('when the legend is opened, it has a row for parts that fade out only in a diagram that hides a part in a step, and the row says so', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [SHOW_ONLY, SHOW_AND_HIDE] }));
  await waitForDiagrams(page);
  for (const id of ['d1', 'd2']) await page.locator(`#${id} [data-ms-part="legend"] summary`).click();
  const effects = (id: string) => page.locator(`#${id} [data-ms-part="legend"] [data-ms-effect]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-ms-effect')));
  // `@hide` and `show` bring the row for parts that appear; only a `hide` event in a step brings the row for parts that fade out.
  expect(await effects('d1')).toEqual(['item', 'active', 'show']);
  expect(await effects('d2')).toEqual(['item', 'active', 'show', 'hide']);
  await expect(page.locator('#d2 [data-ms-effect="hide"]')).toHaveText('A part that fades out is no longer needed from this step on.');
});

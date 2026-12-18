import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { QUEUE, APPROVAL, withOptions } from './support/examples';

async function open(page: import('@playwright/test').Page, site: { open(html: string): Promise<void> }, source: string) {
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
}

const state = (page: import('@playwright/test').Page) => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }));

test('when mode static, step 3 and t 0.45 are written, the diagram opens without controls at step 3 and progress 0.45', async ({ page, site }) => {
  await open(page, site, withOptions(QUEUE, 'mode static', 'step 3', 't 0.45'));
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
  expect(await page.locator('#d1 [data-ms-part="steps"]').count()).toBe(0);
  expect(await state(page)).toMatchObject({ step: 3, t: 0.45, playing: false });
});

test('when mode static opens a diagram at a step, the parts hidden at that step are not drawn, and those shown by then are drawn', async ({ page, site }) => {
  const source = ['flowchart LR', '  req[Request] --> cache{In cache?}', '  cache -->|miss| db[(Database)]', '  %% @hide db', '  %% @step Look up', '  %% @do focus "In cache?"', '  %% @step Miss', '  %% @do show db'].join('\n');
  const hidden = async (options: string[]) => {
    await site.open(scriptPage({ diagrams: [withOptions(source, ...options)], harness: true }));
    await waitForDiagrams(page);
    await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
    expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
    return page.evaluate(() => window.__T.textsShown('#d1', 'hidden'));
  };
  expect(await hidden(['mode static', 'step 1', 't 1'])).toEqual(['Database', 'miss']);
  expect(await hidden(['mode static', 'step 2', 't 1'])).toEqual([]);
});

test('when mode play is written, the diagram is playing within one second of opening', async ({ page, site }) => {
  await open(page, site, withOptions(QUEUE, 'mode play'));
  await expect.poll(async () => (await state(page)).playing, { timeout: 1000 }).toBe(true);
});

test('when view mermaid is written, the diagram opens in the Mermaid view', async ({ page, site }) => {
  await open(page, site, withOptions(QUEUE, 'view mermaid'));
  expect(await state(page)).toMatchObject({ view: 'mermaid', group: null });
});

test('when view overview and group 2 are written, the diagram opens in the overview of the second group', async ({ page, site }) => {
  await open(page, site, withOptions(APPROVAL, 'view overview', 'group 2'));
  expect(await state(page)).toMatchObject({ view: 'overview', group: 2 });
});

test('when group is more than the number of groups, the overview shows the last group', async ({ page, site }) => {
  await open(page, site, withOptions(APPROVAL, 'view overview', 'group 9'));
  expect(await state(page)).toMatchObject({ view: 'overview', group: 2 });
});

test('when controls off is written, there are no controls', async ({ page, site }) => {
  await open(page, site, withOptions(QUEUE, 'controls off'));
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
  expect(await page.locator('#d1 [data-ms-part="view"]').count()).toBe(0);
});

test('when legend open or legend none is written, the legend opens open or is not there', async ({ page, site }) => {
  await open(page, site, withOptions(QUEUE, 'legend open'));
  expect(await page.locator('#d1 [data-ms-part="legend"]').evaluate((d) => (d as HTMLDetailsElement).open)).toBe(true);
  await open(page, site, withOptions(QUEUE, 'legend none'));
  expect(await page.locator('#d1 [data-ms-part="legend"]').count()).toBe(0);
});

test('when speed 2 and loop on are written, the speed shows 2× and loop is on', async ({ page, site }) => {
  await open(page, site, withOptions(QUEUE, 'speed 2', 'loop on'));
  await expect(page.locator('#d1 [data-ms-part="speed"] option:checked')).toHaveText('2×');
  await expect(page.locator('#d1 [data-ms-part="loop"]')).toBeChecked();
});

test('when no option is written, the diagram opens before the start, animated, with controls, the legend closed, 1× and loop off', async ({ page, site }) => {
  await open(page, site, QUEUE);
  expect(await state(page)).toMatchObject({ step: 0, t: 1, view: 'anim', playing: false, group: null });
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
  expect(await page.locator('#d1 [data-ms-part="legend"]').evaluate((d) => (d as HTMLDetailsElement).open)).toBe(false);
  await expect(page.locator('#d1 [data-ms-part="speed"] option:checked')).toHaveText('1×');
  await expect(page.locator('#d1 [data-ms-part="loop"]')).not.toBeChecked();
});

test('when stepMs is 1000, a step takes 1000 ms, a step with @dur 2 takes twice as long, and at speed 2 a step takes half as long', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b --> c\n  %% @option stepMs 1000\n  %% @step one\n  %% @do X a -> b\n  %% @step two\n  %% @dur 2\n  %% @do X -> c';
  await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await page.waitForFunction(() => window.done === true);
  // From here on the page's clock moves only when the test moves it.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  const t = () => page.evaluate(() => window.mermaidStepper.players[0]!.state.t);
  const next = () => page.evaluate(() => window.mermaidStepper.players[0]!.next());

  await next();
  await page.clock.runFor(500);
  expect(await t()).toBeCloseTo(0.5, 1);
  await page.clock.runFor(600);
  expect(await t()).toBe(1);

  await next();
  await page.clock.runFor(1000);
  expect(await t()).toBeCloseTo(0.5, 1);
  await page.clock.runFor(1100);
  expect(await t()).toBe(1);

  await page.locator('#d1 [data-ms-part="speed"]').selectOption('2');
  await page.evaluate(() => window.mermaidStepper.players[0]!.goto(0));
  await next();
  await page.clock.runFor(250);
  expect(await t()).toBeCloseTo(0.5, 1);
  await page.clock.runFor(300);
  expect(await t()).toBe(1);
});

/** A source that asks to play by itself, fast and for ever, without controls. */
const PLAYS_ITSELF = 'flowchart LR\n  a --> b\n  %% @option mode play\n  %% @option loop on\n  %% @option controls off\n  %% @option holdMs 0\n  %% @option stepMs 200\n  %% @option speed 2\n  %% @step s1\n  %% @dur 0.0001\n  %% @do X a -> b\n  %% @step s2\n  %% @dur 0.0001\n  %% @do X -> a';

test('when the page enforces mode step, a source that asks to play by itself, fast, for ever and without controls does not play', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [PLAYS_ITSELF], script: "mermaidStepper.install(mermaid, { enforce: { mode: 'step' } });" }));
  await waitForDiagrams(page);
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.clock.runFor(2000);
  expect(await state(page)).toMatchObject({ step: 0, playing: false });
  expect(await page.evaluate(() => window.events.filter((e) => e.type === 'step').length)).toBe(0);
});

test('when the page enforces a value, it wins over the @option of the diagram and over the defaults; the other options still come from the diagram', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [PLAYS_ITSELF], script: "mermaidStepper.install(mermaid, { speed: 2, loop: 'off', enforce: { mode: 'step', controls: 'on', speed: 1 } });" }));
  await waitForDiagrams(page);
  await expect(page.locator('#d1 [data-ms-part="next"]')).toHaveCount(1);
  await expect(page.locator('#d1 [data-ms-part="speed"]')).toHaveValue('1');
  // loop on is written in the diagram, and only the default says off.
  await expect(page.locator('#d1 [data-ms-part="loop"]')).toBeChecked();
  expect((await state(page)).playing).toBe(false);
});

test('when the page enforces an unknown option, a value out of range, or something that is not an object, it is ignored and one warning says what was ignored', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [QUEUE], script: "mermaidStepper.install(mermaid, { enforce: { speed: 3, nonsense: true, mode: 'step' } }); mermaidStepper.install(mermaid, { enforce: 'step' });" }));
  await waitForDiagrams(page);
  await expect(page.locator('#d1 [data-ms-part="speed"]')).toHaveValue('1');
  site.expectProblems([
    'warning: mermaid-stepper: ignored enforce options: speed (takes 0.5, 1 or 2), nonsense (not an option).',
    "warning: mermaid-stepper: \"enforce\" takes an object of option values, such as { mode: 'step' }; it was ignored.",
  ]);
});

import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

const REPLACED = /^warning: mermaid-stepper: the Mermaid it was attached to was replaced by another object .*mermaidStepper\.install\(mermaid\).*mermaid-stepper\/mermaid/;
const STRANDED = /^warning: mermaid-stepper: a diagram with a script was drawn by a Mermaid that mermaid-stepper is not attached to, so it has no controls\..*mermaidStepper\.install\(mermaid\).*mermaid-stepper\/mermaid/;

const DRAW_WITH_ES_MODULE_COPY = `
import('/node_modules/mermaid/dist/mermaid.esm.min.mjs').then((m) => {
  m.default.initialize({ startOnLoad: false });
  return m.default.run({ querySelector: '.mermaid' });
}).then(() => { window.done = true; });`;

const SCRIPTED_FLOWCHART = 'flowchart LR\n  A --> B\n  %% @step s\n  %% @do focus A';

const attachToDrawingMadeBy = (version: string) => `
const host = document.createElement('div');
host.id = 'host';
host.innerHTML = '<svg id="mermaid-1" aria-roledescription="flowchart-v2" data-mermaid-version="${version}" viewBox="0 0 100 100"><g></g></svg>';
document.body.append(host);
window.mermaidStepper.attach(host, ${JSON.stringify(SCRIPTED_FLOWCHART)});`;

test('when the add-on is attached to the script build of Mermaid and the page draws a diagram that has a script with another copy of Mermaid, one warning tells that the diagram has no controls and how to attach to that copy', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: PAIR.map(([, s]) => s), init: { startOnLoad: false }, script: DRAW_WITH_ES_MODULE_COPY }));
  await waitForDone(page);
  await expect.poll(() => site.problems.length).toBeGreaterThan(0);
  site.expectProblems([expect.stringMatching(STRANDED)]);
  expect(await page.locator('svg').count()).toBeGreaterThan(0);
  expect(await page.locator('[data-ms-part]').count()).toBe(0);
});

test('when the page draws diagrams with the Mermaid the add-on is attached to, with or without a script, no warning is given', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [...PAIR.map(([, s]) => s), 'flowchart LR\n  A --> B'],
    init: { startOnLoad: false },
    script: 'mermaid.run({ querySelector: ".mermaid" }).then(() => { window.done = true; });',
  }));
  await waitForDone(page);
  expect(await page.locator('[data-ms-part="next"]').count()).toBe(2);
  expect(site.problems).toEqual([]);
});

test('when a diagram without a script is drawn with another copy of Mermaid, no warning is given', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: ['flowchart LR\n  A --> B'], init: { startOnLoad: false }, script: DRAW_WITH_ES_MODULE_COPY }));
  await waitForDone(page);
  expect(await page.locator('svg').count()).toBeGreaterThan(0);
  expect(site.problems).toEqual([]);
});

test('when window.mermaid is assigned another object, however many times, one warning tells that the Mermaid it was attached to was replaced and how to attach to the new one, and the page gets the object it assigned', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [], init: { startOnLoad: false } }));
  const assigned = await page.evaluate(() => {
    const page = window as unknown as { mermaid: unknown };
    const other = () => ({ run: async () => {}, render: async () => ({ svg: '' }) });
    page.mermaid = other();
    page.mermaid = other();
    const last = other();
    page.mermaid = last;
    return page.mermaid === last;
  });
  expect(assigned).toBe(true);
  site.expectProblems([expect.stringMatching(REPLACED)]);
});

test('when window.mermaid is assigned the same object, or an object the page has attached to first, or nothing, no warning is given', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [], init: { startOnLoad: false } }));
  await page.evaluate(() => {
    const page = window as unknown as { mermaid: unknown };
    page.mermaid = page.mermaid;
    const other = { run: async () => {}, render: async () => ({ svg: '' }) };
    window.mermaidStepper.install(other);
    page.mermaid = other;
    page.mermaid = undefined;
  });
  expect(site.problems).toEqual([]);
});

test('when window.mermaid is assigned another copy of Mermaid and the page draws with it, only the replacement is warned of, not each diagram', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: PAIR.map(([, s]) => s), init: { startOnLoad: false } }));
  await page.evaluate(async () => {
    const url = '/node_modules/mermaid/dist/mermaid.esm.min.mjs';
    const other = (await import(url)).default;
    other.initialize({ startOnLoad: false });
    (window as unknown as { mermaid: unknown }).mermaid = other;
    await other.run({ querySelector: '.mermaid' });
    window.done = true;
  });
  await waitForDone(page);
  site.expectProblems([expect.stringMatching(REPLACED)]);
  expect(await page.locator('[data-ms-part]').count()).toBe(0);
});

test('when an SVG says it was drawn by a Mermaid outside the supported range, the unreadable-diagram mistake and the console warning name that version and the supported range', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [], harness: true, init: { startOnLoad: false }, script: attachToDrawingMadeBy('13.0.0-beta.5') }));
  const said = await page.evaluate(() => window.__T.shownErrors('host').map((e) => [e.kind, e.text]));
  expect(said).toHaveLength(1);
  expect(said[0]?.[0]).toBe('unreadable-diagram');
  expect(said[0]?.[1]).toMatch(/Mermaid 13\.0\.0-beta\.5/);
  expect(said[0]?.[1]).toMatch(/Mermaid 13\.x is not supported \(supported: \^11\.16\.1 \|\| \^12\.2\.0\)/);
  site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: .*Mermaid 13\.0\.0-beta\.5.*Mermaid 13\.x is not supported \(supported: \^11\.16\.1 \|\| \^12\.2\.0\)/)]);
});

test('when an SVG says it was drawn by a Mermaid inside the supported range, the unreadable-diagram mistake is the one it was before and names no version', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [], harness: true, init: { startOnLoad: false }, script: attachToDrawingMadeBy('12.4.0') }));
  const said = await page.evaluate(() => window.__T.shownErrors('host').map((e) => [e.kind, e.text]));
  expect(said).toHaveLength(1);
  expect(said[0]?.[1]).toMatch(/^No node could be read from what Mermaid drew\. The likely reasons: /);
  expect(said[0]?.[1]).not.toMatch(/12\.4\.0/);
  site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: could not find the nodes in a diagram Mermaid drew, so it stays static\. The likely reasons: /)]);
});

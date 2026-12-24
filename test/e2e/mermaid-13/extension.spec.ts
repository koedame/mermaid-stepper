import { test, expect, waitForDone } from '../support/fixtures';
import { scriptPage, modulePage } from '../support/pages';
import { kindExample, QUEUE } from '../support/examples';

const READABLE_KINDS = ['cynefin', 'ishikawa', 'packet', 'quadrant', 'radar', 'wardley', 'xychart'] as const;

const RUN = 'mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });';

const controls = (id: string) => `#${id} [data-ms-part="next"]`;

for (const kind of READABLE_KINDS) {
  const source = kindExample(kind);

  test(`when a ${kind} example is drawn by startOnLoad with Mermaid 13, it gets one set of controls and one player, and nothing is written to the console`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source] }));
    await expect(page.locator(controls('d1'))).toHaveCount(1);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
    expect(await page.evaluate(() => window.mermaidStepper.players[0]!.errors)).toEqual([]);
  });

  test(`when a ${kind} example is drawn by mermaid.run() with Mermaid 13, it gets one set of controls and one player, and nothing is written to the console`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: RUN }));
    await waitForDone(page);
    await expect(page.locator(controls('d1'))).toHaveCount(1);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
    expect(await page.evaluate(() => window.mermaidStepper.players[0]!.errors)).toEqual([]);
  });
}

test('when the text of a drawn diagram is put in again and mermaid.run() draws it a second time with Mermaid 13, it still has one set of controls and one player', async ({ page, site }) => {
  const source = kindExample('quadrant');
  await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: RUN }));
  await waitForDone(page);
  await page.evaluate(async (text) => {
    const element = document.getElementById('d1') as HTMLElement;
    element.textContent = text;
    element.removeAttribute('data-processed');
    await window.mermaid.run({ nodes: [element] });
  }, source);
  await expect(page.locator(controls('d1'))).toHaveCount(1);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
});

test('when a diagram is drawn from a string with mermaid.render() and put in with bindFunctions with Mermaid 13, it gets controls', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    init: { startOnLoad: false },
    script: `
      const host = document.createElement('div');
      host.id = 'out';
      document.body.append(host);
      mermaid.render('drawn', ${JSON.stringify(kindExample('radar'))}).then((r) => {
        host.innerHTML = r.svg;
        r.bindFunctions?.(host);
        window.done = true;
      });`,
  }));
  await waitForDone(page);
  await expect(page.locator(controls('out'))).toHaveCount(1);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
});

test('when a module page installs mermaid-stepper on Mermaid 13 and runs it, the scripted diagram gets controls', async ({ page, site }) => {
  await site.open(modulePage({
    diagrams: [kindExample('packet')],
    module: `
      import mermaid from 'mermaid';
      import { install, players } from 'mermaid-stepper';
      install(mermaid);
      mermaid.initialize({ startOnLoad: false });
      await mermaid.run();
      window.playerCount = players.length;
      window.done = true;`,
  }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.playerCount)).toBe(1);
  await expect(page.locator(controls('d1'))).toHaveCount(1);
});

test('when a kind that is not read yet is drawn with Mermaid 13, it stays as drawn, the list of mistakes names the version, and one warning names it too', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [QUEUE], harness: true, init: { startOnLoad: false }, script: RUN }));
  await waitForDone(page);
  await expect(page.locator(controls('d1'))).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['unreadable-diagram']);
  const shown = await page.evaluate(() => window.__T.shownErrors('d1'));
  expect(shown[0]!.text).toMatch(/Mermaid 13\.0\.0.*Mermaid 13\.x is not supported/);
  site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: could not read a diagram Mermaid drew, so it stays static: it was drawn by Mermaid 13\.0\.0, and Mermaid 13\.x is not supported/)]);
});

test('when a kind that is not read yet writes spacing wide with Mermaid 13, the list of mistakes says spacing wide is not supported on the line that writes it', async ({ page, site }) => {
  const source = QUEUE.split('\n').flatMap((line, i) => (i === 0 ? [line, '  %% @option spacing wide'] : [line])).join('\n');
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: RUN }));
  await waitForDone(page);
  await expect.poll(() => page.evaluate(() => window.__T.shownErrors('d1').length)).toBeGreaterThan(0);
  const shown = await page.evaluate(() => window.__T.shownErrors('d1'));
  expect(shown.map((e) => [e.kind, e.line])).toContainEqual(['bad-value', 2]);
  expect(shown.find((e) => e.kind === 'bad-value')!.text).toContain('"spacing wide" is not supported with Mermaid 13 yet');
  site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: could not read a diagram Mermaid drew/)]);
});

test('when a drawn diagram is taken out of the page with Mermaid 13, its player is dropped', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [kindExample('xychart')], init: { startOnLoad: false }, script: RUN }));
  await waitForDone(page);
  await expect(page.locator(controls('d1'))).toHaveCount(1);
  await page.evaluate(() => document.getElementById('d1')!.remove());
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
});

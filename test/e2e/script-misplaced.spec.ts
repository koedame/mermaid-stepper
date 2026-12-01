import { test, expect, waitForProcessed, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { QUEUE, APPROVAL } from './support/examples';
import { after, agentflow, DIAGRAMS, DIRECTIVES, expectDirectiveDropped, expectUnspacedFails, lineOf, type Where } from './support/script-misplaced';

const WHERE = Object.keys(DIRECTIVES) as Where[];

for (const [name, source] of DIAGRAMS) {
  for (const where of WHERE) {
    test(`when a script line is in a directive of ${name} with several lines, ${where}, Mermaid alone drops the directive or fails to draw`, async ({ page, site, mermaid }) => {
      await expectDirectiveDropped(page, site, source, where, mermaid);
    });
  }
}

test('when an agentflow has "%%@" at the start of a line, Mermaid alone fails to draw it in Mermaid 12 and has no such diagram before', async ({ page, site, mermaid }) => {
  await expectUnspacedFails(page, site, mermaid);
});

for (const [name, example] of [['queue (flowchart)', QUEUE], ['approval (stateDiagram-v2)', APPROVAL]] as const) {
  for (const where of WHERE) {
    test(`when ${name} has a script line in a directive with several lines, ${where}, the mistake is listed on that line and the diagram gets no controls`, async ({ page, site }) => {
      const source = after(example, DIRECTIVES[where]('%% @title Inside the directive'));
      await site.open(scriptPage({ diagrams: [source], harness: true }));
      // Mermaid itself may fail to draw it; the mistake is listed either way.
      await waitForProcessed(page);
      await expect.poll(() => page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line]))).toEqual([['script-in-directive', lineOf(source, 'Inside the directive')]]);
      expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
      expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
      site.expectProblems(site.problems.filter((p) => !p.includes('mermaid-stepper')));
    });
  }
}

test('when a directive has several lines and the script is outside it, the diagram is animated and no mistake is listed', async ({ page, site }) => {
  const source = after(QUEUE, ['%%{', '  init: {"theme": "dark"}', '}%%']);
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
});

test('when an agentflow has "%%@" at the start of a line, the mistake is listed on that line and the diagram gets no controls', async ({ page, site }) => {
  const source = after(agentflow(), ['%%@step Go']);
  await site.open(scriptPage({ diagrams: [source], harness: true }));
  await waitForProcessed(page);
  // Mermaid 11 has no agentflow, but the mistake on the line is the one told: it is why the diagram gets no controls.
  await expect.poll(() => page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line]))).toEqual([['script-without-space', 2]]);
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
  site.expectProblems(site.problems.filter((p) => !p.includes('mermaid-stepper')));
});

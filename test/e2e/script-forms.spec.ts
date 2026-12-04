import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';
import { AGENTFLOW_NOT_LISTED, BREAKING, NOT_LISTED, agentflowWith, expectBroken, expectDrawnAsPlain } from './support/script-forms';

for (const [name, form] of BREAKING) {
  test(`when ${name} has a ${form.kind} line, Mermaid alone ${form.outcome === 'fails' ? 'fails to draw it' : 'draws it as something else than the diagram without the line'}`, async ({ page, site }) => {
    await expectBroken(page, site, form);
  });
}

for (const [name, source] of PAIR) {
  for (const [what, make] of NOT_LISTED) {
    test(`when ${name} has ${what}, Mermaid alone draws it as it draws it without its script lines, and no mistake is listed and the diagram is animated`, async ({ page, site }) => {
      const written = make(source);
      await expectDrawnAsPlain(page, site, written);
      await site.open(scriptPage({ diagrams: [written], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
      await waitForDone(page);
      expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
      expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
      expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
    });
  }
}

for (const line of AGENTFLOW_NOT_LISTED) {
  test(`when an agentflow has the line ${JSON.stringify(line)}, no mistake is listed and the diagram is animated (Mermaid 12; Mermaid 11 has no agentflow)`, async ({ page, site, mermaid }) => {
    test.skip(!mermaid.startsWith('mermaid-12'), 'no agentflow before Mermaid 12');
    await site.open(scriptPage({ diagrams: [agentflowWith(line)], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
    expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  });
}

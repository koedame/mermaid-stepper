import { test, expect, waitForDiagrams, waitForProcessed } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { afterFirstLine, PAIR } from './support/examples';

/** Inserts a line after the first line; it becomes line 2. */
const insert = (source: string, line: string) => afterFirstLine(source, line);

const FORMS: { kind: string; line: Record<string, string> }[] = [
  { kind: 'trailing-script', line: { 'queue (flowchart)': '  src --> q %% @do A -> q', 'approval (stateDiagram-v2)': '  draft --> mgr %% @do r -> mgr' } },
  { kind: 'directive-in-script', line: { 'queue (flowchart)': '  %% @title %%{init: {"theme": "dark"}}%%', 'approval (stateDiagram-v2)': '  %% @title %%{init: {"theme": "dark"}}%%' } },
  { kind: 'bare-comment', line: { 'queue (flowchart)': '%%', 'approval (stateDiagram-v2)': '%%' } },
];

for (const [name, source] of PAIR) {
  for (const form of FORMS) {
    test(`when ${name} has a ${form.kind} line, it is listed with its line number and the diagram gets no controls`, async ({ page, site }) => {
      await site.open(scriptPage({ diagrams: [insert(source, form.line[name] as string)], harness: true }));
      // Mermaid itself may fail to draw these; the mistake is listed either way.
      await waitForProcessed(page);
      await expect.poll(() => page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line]))).toEqual(
        expect.arrayContaining([[form.kind, 2]]),
      );
      expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
      expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
    });
  }
}

test('when a diagram without a script has a bare %% line, no error is shown', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: ['flowchart LR\n  a --> b\n%%\n  b --> c'], harness: true }));
  await waitForDiagrams(page);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  expect(await page.locator('[data-ms-part="errors"]').count()).toBe(0);
});

for (const [name, source] of PAIR) {
  test(`when ${name} has a script written after a line of the diagram, the picture is what Mermaid alone draws from the same source: ${name.startsWith('queue') ? 'its parse failure' : 'the diagram, static'}`, async ({ page, site }) => {
    const sourceWith = insert(source, name.startsWith('queue') ? '  src --> q %% @do A -> q' : '  draft --> mgr %% @do r -> mgr');
    const drawn = async (addOn: AddOn) => {
      await site.open(scriptPage({ diagrams: [sourceWith], addOn, harness: true, init: { deterministicIds: true } }));
      await waitForProcessed(page);
      return page.evaluate(() => {
        const host = document.getElementById('d1')!.cloneNode(true) as HTMLElement;
        host.querySelectorAll('[data-ms-part="errors"]').forEach((e) => e.remove());
        return host.innerHTML;
      });
    };
    const without = await drawn('none');
    expect(await drawn('sync')).toBe(without);
    // What Mermaid shows: for a flowchart its failure to parse, for a state diagram the diagram itself.
    if (name.startsWith('queue')) expect(without).toContain('class="error-text"');
    else expect(without).toContain('aria-roledescription="stateDiagram"');
    expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line]))).toEqual(expect.arrayContaining([['trailing-script', 2]]));
    expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
    // Mermaid's own failure is logged; the library adds nothing of its own to the console.
    site.expectProblems(site.problems.filter((p) => !p.includes('mermaid-stepper')));
  });
}

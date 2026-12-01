import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { FAST } from './support/examples';

test('when the page opens, Next is pressed twice, progress alone changes and a step naming a missing item is pushed, the events reach the parent element with the right counts and details', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: FAST.map(([, s]) => s) }));
  await waitForDiagrams(page);
  await expect.poll(() => page.evaluate(() => window.events.filter((e) => e.type === 'ready').length)).toBe(2);
  const ready = await page.evaluate(() => window.events.filter((e) => e.type === 'ready'));
  expect(ready.map((e) => [e.id, e.detail.total])).toEqual([['d1', 8], ['d2', 9]]);

  for (const id of ['d1', 'd2']) {
    await page.locator(`#${id} [data-ms-part="next"]`).click();
    await page.locator(`#${id} [data-ms-part="next"]`).click();
  }
  await page.evaluate(() => window.mermaidStepper.players.forEach((p) => p.goto(2, 0.5)));
  const steps = await page.evaluate(() => window.events.filter((e) => e.type === 'step').map((e) => [e.id, e.detail.step, e.detail.total]));
  expect(steps).toEqual([['d1', 1, 8], ['d1', 2, 8], ['d2', 1, 9], ['d2', 2, 9]]);

  await page.evaluate(() => window.mermaidStepper.players[0]?.push({ name: 'Ghost', do: ['NOBODY -> q'] }));
  const errors = await page.evaluate(() => window.events.filter((e) => e.type === 'error'));
  expect(errors).toHaveLength(1);
  expect(errors[0]?.id).toBe('d1');
  expect((errors[0]?.detail.errors as { kind: string }[]).map((e) => e.kind)).toContain('unknown-item');
});

test('when a listener of the ready event looks the diagram up, it finds the player and can drive it', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: FAST.map(([, s]) => s),
    script: `
      window.found = [];
      document.getElementById('wrap').addEventListener('mermaid-stepper:ready', (e) => {
        const p = window.mermaidStepper.get(e.target);
        window.found.push(p ? p.state.total : null);
        if (p) p.goto(1);
      });`,
  }));
  await waitForDiagrams(page);
  await expect.poll(() => page.evaluate(() => (window.found as unknown[]).length)).toBe(2);
  expect(await page.evaluate(() => window.found)).toEqual([8, 9]);
  expect(await page.evaluate(() => window.mermaidStepper.players.map((p) => p.state.step))).toEqual([1, 1]);
});

test('when a diagram with a mistake that keeps it animated opens, its ready event carries that mistake', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @step one\n  %% @do X a -> b\n  %% @do X -> nowhere';
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  await expect.poll(() => page.evaluate(() => window.events.filter((e) => e.type === 'ready').length)).toBe(1);
  const ready = await page.evaluate(() => window.events.find((e) => e.type === 'ready')!.detail);
  expect(ready).toEqual({ total: 1, errors: [{ kind: 'unknown-node', line: 5, message: expect.stringMatching(/nowhere/) }] });
});

test('when a diagram opens with mistakes that keep it animated, no error event is sent for them; a step pushed without a mistake sends none, and one pushed with a mistake sends one, with every mistake of the diagram', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @step one\n  %% @do X a -> b\n  %% @do X -> nowhere';
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  await expect.poll(() => page.evaluate(() => window.events.filter((e) => e.type === 'ready').length)).toBe(1);
  const errors = () => page.evaluate(() => window.events.filter((e) => e.type === 'error').map((e) => (e.detail.errors as { kind: string }[]).map((m) => m.kind)));
  const push = (step: { name: string; do: string[] }) => page.evaluate((s) => window.mermaidStepper.players[0]!.push(s), step);
  expect(await errors(), 'when it opens').toEqual([]);
  await page.locator('#d1 [data-ms-part="next"]').click();
  await push({ name: 'fine', do: ['X -> a'] });
  expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.total)).toBe(2);
  expect(await errors(), 'after a step without a mistake').toEqual([]);
  await push({ name: 'ghost', do: ['NOBODY -> a'] });
  expect(await errors(), 'after a step with one').toEqual([['unknown-node', 'unknown-item']]);
  await push({ name: 'fine again', do: ['X -> b'] });
  expect(await errors(), 'after another without one').toEqual([['unknown-node', 'unknown-item']]);
});

import { test, expect } from './support/fixtures';
import { scriptPage } from './support/pages';

test('when push is given a dur that is not a number, is 0 or is over 20, a bad-value mistake is added and the step takes the default length: stepMs, as a step with no dur does', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b --> c\n  %% @option stepMs 1000\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await page.waitForFunction(() => window.done === true);
  const pushed = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    const push = p.push.bind(p) as (input: unknown) => void;
    for (const dur of ['abc', 0, 21]) push({ name: `dur ${String(dur)}`, do: ['X -> c'], dur });
    return { total: p.state.total, errors: p.errors.map((e) => e.kind) };
  });
  expect(pushed).toEqual({ total: 4, errors: ['bad-value', 'bad-value', 'bad-value'] });
  await page.evaluate(() => window.mermaidStepper.players[0]!.goto(1));
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  const t = () => page.evaluate(() => window.mermaidStepper.players[0]!.state.t);
  for (let step = 2; step <= 4; step++) {
    await page.evaluate(() => window.mermaidStepper.players[0]!.next());
    await page.clock.runFor(500);
    expect(await t(), `step ${step} halfway`).toBeCloseTo(0.5, 1);
    await page.clock.runFor(600);
    expect(await t(), `step ${step} done`).toBe(1);
  }
});

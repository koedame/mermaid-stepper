import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { FAST } from './support/examples';

for (const [name, source] of FAST) {
  test(`ST-0012: when Play is pressed and Stop is pressed as step 3 shows (${name}), it stops at step 3 finished; played again it stops at the end; with loop on it carries on from the start`, { tag: '@engines' }, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source], harness: true }));
    await waitForDiagrams(page);
    const state = () => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }));
    await page.evaluate(() => {
      const wrap = document.getElementById('wrap') as HTMLElement;
      const stop = (e: Event) => {
        if ((e as CustomEvent).detail.step !== 3) return;
        wrap.removeEventListener('mermaid-stepper:step', stop);
        (document.querySelector('#d1 [data-ms-part="play"]') as HTMLButtonElement).click();
      };
      wrap.addEventListener('mermaid-stepper:step', stop);
    });
    await page.locator('#d1 [data-ms-part="play"]').click();
    await expect.poll(async () => (await state()).playing).toBe(false);
    expect(await state()).toMatchObject({ step: 3, t: 1 });
    expect(await page.evaluate(() => window.__T.itemNodes('#d1'))).toEqual(await page.evaluate((s) => window.__T.expectedNodes(s, 3), source));

    await page.locator('#d1 [data-ms-part="play"]').click();
    await expect.poll(async () => (await state()).playing, { timeout: 15_000 }).toBe(false);
    const total = (await state()).total;
    expect(await state()).toMatchObject({ step: total, t: 1 });

    await page.locator('#d1 [data-ms-part="loop"]').check();
    await page.evaluate((k) => {
      window.mermaidStepper.players[0]!.goto(k - 1);
      window.seen = [] as number[];
      document.getElementById('wrap')?.addEventListener('mermaid-stepper:step', (e) => (window.seen as number[]).push((e as CustomEvent).detail.step));
    }, total);
    await page.locator('#d1 [data-ms-part="play"]').click();
    // After the last step it goes back to before the start and carries on.
    await expect.poll(() => page.evaluate(() => (window.seen as number[]).slice(0, 3)), { timeout: 10_000 }).toEqual([total, 0, 1]);
    expect((await state()).playing).toBe(true);
  });
}

const ONE_STEP = 'flowchart LR\n  a --> b\n  %% @option stepMs 200\n  %% @option holdMs 50\n  %% @step one\n  %% @do X a -> b';

test('ST-0012: when a step listener moves the player on while Play rewinds to the start, playback follows the listener and never goes past the last step', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [ONE_STEP] }));
  await waitForDiagrams(page);
  await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    p.goto(1);
    document.getElementById('wrap')!.addEventListener('mermaid-stepper:step', (e) => {
      if ((e as CustomEvent).detail.step === 0) p.next();
    });
    p.play();
  });
  await expect.poll(() => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 1, t: 1, playing: false });
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.clock.runFor(1000);
  expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.step)).toBe(1);
  expect(site.problems).toEqual([]);
});

test('ST-0012: when a step listener pauses the player as Play rewinds to the start, playback stops there', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [ONE_STEP] }));
  await waitForDiagrams(page);
  await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    p.goto(1);
    document.getElementById('wrap')!.addEventListener('mermaid-stepper:step', (e) => {
      if ((e as CustomEvent).detail.step === 0) p.pause();
    });
  });
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.evaluate(() => window.mermaidStepper.players[0]!.play());
  await page.clock.runFor(1000);
  expect(await page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 0, playing: false });
  expect(site.problems).toEqual([]);
});

test('ST-0012: when a diagram that opens playing is drawn in a hidden section, it waits there and starts playing from the beginning once shown', { tag: '@engines' }, async ({ page, site }) => {
  const source = ONE_STEP.replace('%% @option stepMs 200', '%% @option stepMs 1500').replace('%% @step one', '%% @option mode play\n  %% @step one\n  %% @do X -> a\n  %% @step two\n  %% @do X -> b\n  %% @step three');
  await site.open(scriptPage({ diagrams: [source], before: '<style>#wrap:not(.open) { display: none; }</style>', init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await page.waitForFunction(() => window.done === true);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.clock.runFor(3000);
  expect(await page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 0, playing: false });
  await page.evaluate(() => document.getElementById('wrap')!.classList.add('open'));
  await page.clock.resume();
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players[0]!.state.playing)).toBe(true);
  expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.step)).toBeLessThanOrEqual(1);
});

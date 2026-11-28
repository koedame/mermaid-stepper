import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { FAST } from './support/examples';

for (const [name, source] of FAST) {
  test(`ST-0012: when Play is pressed and Stop is pressed as step 3 shows (${name}), it stops at step 3 finished; played again it stops at the end; with loop on it carries on from the start`, async ({ page, site }) => {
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
    await page.evaluate((k) => window.mermaidStepper.players[0]!.goto(k - 1), total);
    await page.locator('#d1 [data-ms-part="play"]').click();
    await expect.poll(async () => (await state()).step, { timeout: 10_000 }).toBe(total);
    await expect.poll(async () => (await state()).step, { timeout: 10_000 }).toBeLessThan(2);
    expect((await state()).playing).toBe(true);
  });
}

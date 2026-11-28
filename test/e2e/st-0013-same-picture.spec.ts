import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { FAST } from './support/examples';

for (const [name, source] of FAST) {
  test(`ST-0013: when step 3 at progress 0.45 is shown straight away, after going to the end and back, and after stopping playback (${name}), the three pictures are identical`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source] }));
    await waitForDiagrams(page);
    const stage = page.locator('#d1 [data-ms-part="stage"]');
    const shoot = async () => {
      await page.evaluate(() => {
        window.mermaidStepper.players[0]!.goto(3, 0.45);
        // Paint the whole stage again: a partial repaint can anti-alias single edge pixels differently.
        const el = document.querySelector('#d1 [data-ms-part="stage"]') as HTMLElement;
        el.style.display = 'none';
        void el.offsetHeight;
        el.style.display = '';
      });
      return stage.screenshot({ animations: 'disabled' });
    };
    const first = await shoot();
    await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      p.goto(p.state.total);
      p.prev();
      p.prev();
    });
    const second = await shoot();
    await page.evaluate(() => window.mermaidStepper.players[0]!.reset());
    await page.evaluate(() => window.mermaidStepper.players[0]!.play());
    await page.waitForTimeout(450);
    await page.evaluate(() => window.mermaidStepper.players[0]!.pause());
    const third = await shoot();
    expect(second.equals(first)).toBe(true);
    expect(third.equals(first)).toBe(true);
  });
}

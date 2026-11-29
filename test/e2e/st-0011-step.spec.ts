import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { FAST, PLACES } from './support/examples';

for (const [name, source] of FAST) {
  test(`ST-0011: when Next is pressed to the end and Prev back to the start (${name}), each item sits on the node the script says, the same both ways, and the ends do nothing`, { tag: '@engines' }, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source], harness: true }));
    await waitForDiagrams(page);
    const total = await page.evaluate(() => window.mermaidStepper.players[0]!.state.total);
    const finished = () => expect.poll(() => page.evaluate(() => window.mermaidStepper.players[0]!.state.t)).toBe(1);
    const at = () => page.evaluate(() => window.__T.itemNodes('#d1'));
    const places = PLACES[name]!;
    expect(places, 'a place for every step').toHaveLength(total + 1);
    const expected = (k: number) => places[k];
    const forward: Record<string, string>[] = [];
    for (let k = 1; k <= total; k++) {
      await page.locator('#d1 [data-ms-part="next"]').click();
      await finished();
      forward[k] = await at();
      expect(forward[k], `step ${k}`).toEqual(expected(k));
    }
    await page.locator('#d1 [data-ms-part="next"]').click();
    expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state)).toMatchObject({ step: total, t: 1 });
    for (let k = total - 1; k >= 0; k--) {
      await page.locator('#d1 [data-ms-part="prev"]').click();
      expect(await at(), `back to step ${k}`).toEqual(k === 0 ? expected(0) : forward[k]);
    }
    await page.locator('#d1 [data-ms-part="prev"]').click();
    expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state)).toMatchObject({ step: 0, t: 1 });
  });
}

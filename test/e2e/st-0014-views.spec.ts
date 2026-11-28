import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

for (const [name, source] of PAIR) {
  test(`ST-0014: when the view switches from the animated diagram at step 2 to Mermaid and back (${name}), nodes keep their place and size, the overlay and playback controls are off, edges look as drawn, and step 2 comes back`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source] }));
    await waitForDiagrams(page);
    const edgeLooks = () => page.evaluate(() => Array.from(document.querySelectorAll('#d1 .edgePaths path')).map((p) => { const c = getComputedStyle(p); return [c.stroke, c.strokeWidth, c.markerEnd]; }));
    const nodeRects = () => page.evaluate(() => Array.from(document.querySelectorAll('#d1 g.node')).map((n) => { const r = n.getBoundingClientRect(); return [n.id, r.x, r.y, r.width, r.height]; }));
    const asDrawn = await edgeLooks();
    await page.evaluate(() => window.mermaidStepper.players[0]!.goto(2));
    const animated = await nodeRects();
    await page.locator('#d1 [data-ms-view="mermaid"]').click();
    expect(await nodeRects()).toEqual(animated);
    expect(await page.locator('#d1 .ms-overlay').evaluate((g) => getComputedStyle(g).display)).toBe('none');
    for (const part of ['next', 'prev', 'play']) await expect(page.locator(`#d1 [data-ms-part="${part}"]`)).toBeDisabled();
    expect(await edgeLooks()).toEqual(asDrawn);
    await page.locator('#d1 [data-ms-view="anim"]').click();
    expect(await page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 2, t: 1, view: 'anim' });
    expect(await page.locator('#d1 .ms-overlay').evaluate((g) => getComputedStyle(g).display)).not.toBe('none');
  });
}

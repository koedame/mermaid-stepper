import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { FAST } from './support/examples';

for (const [name, source] of FAST) {
  test(`ST-0013: when step 3 at progress 0.45 is shown straight away, after going to the end and back, and after stopping playback (${name}), the three pictures are the same`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source] }));
    await waitForDiagrams(page);
    // The picture is what the SVG shows: Mermaid's drawing, the rules that light up its nodes and
    // edges, and the parts of the overlay that are shown (hidden parts kept for reuse are left out).
    const picture = () => page.evaluate(() => {
      window.mermaidStepper.players[0]!.goto(3, 0.45);
      const copy = (document.querySelector('#d1 svg') as SVGSVGElement).cloneNode(true) as SVGSVGElement;
      for (const hidden of Array.from(copy.querySelectorAll('.ms-overlay [display="none"]'))) hidden.remove();
      return copy.outerHTML;
    });
    const first = await picture();
    await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      p.goto(p.state.total);
      p.prev();
      p.prev();
    });
    const second = await picture();
    // Playback runs on a clock the test moves: it is stopped part way through a step.
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 1000);
    await page.evaluate(() => {
      window.mermaidStepper.players[0]!.reset();
      window.mermaidStepper.players[0]!.play();
    });
    await page.clock.runFor(450);
    expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.playing)).toBe(true);
    await page.evaluate(() => window.mermaidStepper.players[0]!.pause());
    const third = await picture();
    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(first).toContain('ms-overlay');
  });
}

import { test, expect } from './support/fixtures';
import { drawWithMermaidAlone, expectSameAsKept, keptDrawnByMermaidAlone, KIND_FILES, KINDS_FROM_12, scriptedAndPlain } from './support/plain-draw';

for (const file of KIND_FILES) {
  test(`when the ${file} example is drawn by Mermaid alone, with its script lines and without them, the two drawings are the same SVG, and the source without them drawn twice gives the same SVG (so the comparison sees a difference if there is one)`, async ({ page, site, mermaid }) => {
    const { scripted, plain } = scriptedAndPlain(file);
    const without = await keptDrawnByMermaidAlone(page, site, mermaid, plain);
    const control = await drawWithMermaidAlone(page, site, plain);
    const withScript = await drawWithMermaidAlone(page, site, scripted);
    // The kinds Mermaid 11 does not have are not drawn at all; with a script they fail the same way.
    const drawn = mermaid === 'mermaid-12' || mermaid === 'mermaid-12-min' || !KINDS_FROM_12.includes(file);
    expect(without.summary.hasSvg, `${file} without script`).toBe(drawn);
    const drawAgain = () => drawWithMermaidAlone(page, site, plain);
    await expectSameAsKept(without, control, `${file} drawn twice`, drawAgain);
    await expectSameAsKept(without, withScript, file, drawAgain);
    if (drawn) expect(withScript.svg).toContain('<svg');
  });
}

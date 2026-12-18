import { test, expect } from './support/fixtures';
import { drawWithMermaidAlone, expectSameAsKept, keptDrawnByMermaidAlone, KIND_FILES, KINDS_FROM_12, scriptedAndPlain, scriptMoved, type ScriptPlace } from './support/plain-draw';

const PLACES: ScriptPlace[] = ['after-the-first-line', 'between-the-lines'];

// A script line is a line of its own that starts with `%% @`, wherever it is in the diagram, so the example
// is drawn by Mermaid alone the same when its script is put before the diagram's lines or among them.
for (const place of PLACES) {
  for (const file of KIND_FILES) {
    test(`when the ${file} example has its script lines put ${place.replaceAll('-', ' ')} and is drawn by Mermaid alone, the SVG is the same as without them`, async ({ page, site, mermaid }) => {
      const { plain } = scriptedAndPlain(file);
      const moved = scriptMoved(file, place);
      expect(moved.split('\n').length, `${file} lines are only moved`).toBe(scriptedAndPlain(file).scripted.split('\n').length);
      const without = await keptDrawnByMermaidAlone(page, site, mermaid, plain);
      const withScript = await drawWithMermaidAlone(page, site, moved);
      const drawn = mermaid === 'mermaid-12' || mermaid === 'mermaid-12-min' || !KINDS_FROM_12.includes(file);
      expect(without.summary.hasSvg, `${file} without script`).toBe(drawn);
      await expectSameAsKept(without, withScript, `${file} ${place}`, () => drawWithMermaidAlone(page, site, plain));
      if (drawn) expect(withScript.svg).toContain('<svg');
    });
  }
}

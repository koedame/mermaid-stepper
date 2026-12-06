import { test, expect } from '../support/fixtures';
import { drawWithMermaidAlone, KIND_FILES, scriptedAndPlain, scriptMoved, type ScriptPlace } from '../support/plain-draw';

test.use({ mermaid: 'mermaid-10' });

// The same as script-placed.spec.ts, in Mermaid 10.9: the source with its script lines put after the first
// line or among the lines of the diagram is drawn the same as the source without them, whenever that one can be drawn.
const PLACES: ScriptPlace[] = ['after-the-first-line', 'between-the-lines'];
// The kinds Mermaid 10.9 does not have, which it cannot draw with or without a script (an example is of a kind by the start of its file name: `kanban-wip` is a kanban board).
const KINDS_NOT_DRAWN_BY_10 = ['agentflow', 'architecture', 'cynefin', 'eventmodeling', 'ishikawa', 'kanban', 'packet', 'radar', 'requirement', 'swimlane', 'treemap', 'treeview', 'usecase', 'venn', 'wardley'];
const NOT_DRAWN_BY_10 = KIND_FILES.filter((file) => KINDS_NOT_DRAWN_BY_10.includes(file.split('-')[0] as string));

for (const place of PLACES) {
  for (const file of KIND_FILES) {
    test(`when the ${file} example has its script lines put ${place.replaceAll('-', ' ')} and is drawn by Mermaid 10.9 alone, the SVG is the same as without them when the source without them can be drawn, and it fails the same way when it cannot`, async ({ page, site }) => {
      const { plain } = scriptedAndPlain(file);
      const without = await drawWithMermaidAlone(page, site, plain);
      const withScript = await drawWithMermaidAlone(page, site, scriptMoved(file, place));
      expect(without.svg !== null, `${file} without script is drawn`).toBe(!NOT_DRAWN_BY_10.includes(file));
      if (without.svg !== null) expect(withScript, `${file} ${place}`).toEqual(without);
      else expect(withScript.svg, `${file} ${place} is not drawn either`).toBeNull();
    });
  }
}

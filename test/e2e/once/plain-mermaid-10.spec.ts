import { test, expect } from '../support/fixtures';
import { drawWithMermaidAlone, KIND_FILES, scriptedAndPlain } from '../support/plain-draw';

test.use({ mermaid: 'mermaid-10' });

// Mermaid 10.9 is the version many other tools (GitHub and GitLab among them) are reported to use,
// and it is outside the versions the library moves diagrams in. What is promised there: a source
// with a script that is drawn the same as the source without it, whenever that one can be drawn.
// The kinds Mermaid 10.9 does not have, which it cannot draw with or without a script.
const KINDS_NOT_DRAWN_BY_10 = ['agentflow', 'architecture', 'cynefin', 'eventmodeling', 'ishikawa', 'kanban', 'packet', 'radar', 'requirement', 'swimlane', 'treemap', 'treeview', 'usecase', 'venn', 'wardley'];
const NOT_DRAWN_BY_10 = KIND_FILES.filter((file) => KINDS_NOT_DRAWN_BY_10.includes(file.split('-')[0] as string));

for (const file of KIND_FILES) {
  test(`when the ${file} example is drawn by Mermaid 10.9 alone, with its script lines and without them, the two give the same SVG when the source without them can be drawn, and fail the same way when it cannot`, async ({ page, site }) => {
    const { scripted, plain } = scriptedAndPlain(file);
    const without = await drawWithMermaidAlone(page, site, plain);
    const control = await drawWithMermaidAlone(page, site, plain);
    const withScript = await drawWithMermaidAlone(page, site, scripted);
    expect(control, `${file} drawn twice`).toEqual(without);
    expect(without.svg !== null, `${file} without script is drawn`).toBe(!NOT_DRAWN_BY_10.includes(file));
    if (without.svg !== null) expect(withScript, file).toEqual(without);
    else expect(withScript.svg, `${file} with script is not drawn either`).toBeNull();
  });
}

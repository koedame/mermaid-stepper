import { test } from '../support/fixtures';
import { KIND_FILES } from '../support/plain-draw';
import { expectSameWithScriptBetween } from '../support/script-between';

test.use({ mermaid: 'mermaid-10' });

for (const file of KIND_FILES) {
  test(`when the ${file} example is drawn by Mermaid 10.9 alone with script lines before it and between its lines, the SVG is that of the example without any, where it can draw that`, async ({ page, site }) => {
    await expectSameWithScriptBetween(page, site, file);
  });
}

import { test } from './support/fixtures';
import { KIND_FILES } from './support/plain-draw';
import { expectSameWithScriptBetween, expectScriptsTakenOut } from './support/script-between';

test('when the script lines are taken out of each example, or put between its lines, the diagram stays as it was, and the library reads a script only where there is one', () => {
  expectScriptsTakenOut();
});

for (const file of KIND_FILES) {
  test(`when the ${file} example is drawn by Mermaid alone with script lines before it and between its lines, the SVG is that of the example without any`, async ({ page, site }) => {
    await expectSameWithScriptBetween(page, site, file);
  });
}

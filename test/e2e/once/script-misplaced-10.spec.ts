import { test } from '../support/fixtures';
import { DIAGRAMS, DIRECTIVES, expectDirectiveDropped, expectUnspacedFails, type Where } from '../support/script-misplaced';

test.use({ mermaid: 'mermaid-10' });

for (const [name, source] of DIAGRAMS) {
  for (const where of Object.keys(DIRECTIVES) as Where[]) {
    test(`when a script line is in a directive of ${name} with several lines, ${where}, Mermaid 10.9 alone drops the directive`, async ({ page, site, mermaid }) => {
      await expectDirectiveDropped(page, site, source, where, mermaid);
    });
  }
}

test('when an agentflow has "%%@" at the start of a line, Mermaid 10.9 has no such diagram, with it or without', async ({ page, site, mermaid }) => {
  await expectUnspacedFails(page, site, mermaid);
});

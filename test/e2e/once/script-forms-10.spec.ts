import { test } from '../support/fixtures';
import { PAIR } from '../support/examples';
import { BREAKING, NOT_LISTED, expectBroken, expectDrawnAsPlain } from '../support/script-forms';

test.use({ mermaid: 'mermaid-10' });

for (const [name, form] of BREAKING) {
  test(`when ${name} has a ${form.kind} line, Mermaid 10.9 alone ${form.outcome === 'fails' ? 'fails to draw it' : 'draws it as something else than the diagram without the line'}`, async ({ page, site }) => {
    await expectBroken(page, site, form);
  });
}

for (const [name, source] of PAIR) {
  for (const [what, make] of NOT_LISTED) {
    test(`when ${name} has ${what}, Mermaid 10.9 alone draws it as it draws it without its script lines`, async ({ page, site }) => {
      await expectDrawnAsPlain(page, site, make(source));
    });
  }
}

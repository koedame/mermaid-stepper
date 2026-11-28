import { test, expect, waitForDiagrams } from '../support/fixtures';
import { scriptPage } from '../support/pages';
import { PAIR } from '../support/examples';

test.use({ mermaid: 'mermaid-10' });

test('ST-0017: when the add-on is used with Mermaid 10.9 (outside the supported versions), diagrams show as Mermaid drew them, nothing throws, and each diagram either plays to the end or is listed as unreadable with one console notice of the supported versions', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: PAIR.map(([, s]) => s), harness: true }));
  await waitForDiagrams(page);
  expect(await page.evaluate(() => ['d1', 'd2'].map((id) => !!document.querySelector(`#${id} svg`)))).toEqual([true, true]);
  const result = await page.evaluate(() => ['d1', 'd2'].map((id) => {
    const p = window.mermaidStepper.get(document.getElementById(id));
    if (!p) return { animated: false, errors: window.__T.shownErrors(id).map((e) => e.kind) };
    for (let k = 0; k < p.state.total; k++) p.next();
    p.goto(p.state.total);
    return { animated: true, step: p.state.step, total: p.state.total };
  }));
  for (const r of result) {
    if (r.animated) expect(r.step).toBe(r.total);
    else expect(r.errors).toEqual(['unreadable-diagram']);
  }
  const notices = site.problems.filter((p) => /Supported Mermaid versions/.test(p));
  expect(notices).toHaveLength(result.some((r) => !r.animated) ? 1 : 0);
  expect(site.problems.filter((p) => p.startsWith('pageerror'))).toEqual([]);
  test.info().annotations.push({ type: 'Mermaid 10.9', description: JSON.stringify(result) });
});

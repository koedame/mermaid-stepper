import { test, expect, waitForDone } from '../support/fixtures';
import { scriptPage, type AddOn } from '../support/pages';

const LABEL = "<b>bold</b> <img src=x onerror=window.pwned=1> <script>window.pwned=2</script> <a href='https://example.com/' target='_blank'>away</a> <a href='javascript:window.pwned=3'>go</a> <span onclick='window.pwned=4' data-k='v'>start</span>";

const SOURCES: Record<string, string> = {
  flowchart: `flowchart LR\n  a["${LABEL}"] --> b["end"]\n  %% @step Go\n  %% @do X a -> b`,
  stateDiagram: `stateDiagram-v2\n  a: ${LABEL}\n  a --> b\n  %% @item X at=a\n  %% @step Go\n  %% @do X -> b`,
};

const MERMAID_LABEL_WARNING = /^warning: mermaid: HTML in labels is not rendered/;

for (const [name, source] of Object.entries(SOURCES)) {
  for (const level of ['strict', 'antiscript', 'loose', 'sandbox'] as const) {
    test(`when the security level is ${level} with Mermaid 13, the drawing is the same with and without the add-on and nothing in it can run (${name})`, async ({ page, site }) => {
      site.expectProblems([expect.stringMatching(MERMAID_LABEL_WARNING), expect.stringMatching(MERMAID_LABEL_WARNING)]);
      const drawn = async (addOn: AddOn) => {
        await site.open(scriptPage({
          diagrams: [source],
          addOn,
          init: { startOnLoad: false, securityLevel: level, deterministicIds: true },
          script: 'mermaid.run().then(() => { window.done = true; });',
        }));
        await waitForDone(page);
        await expect(page.locator('#d1 [data-ms-part="next"]')).toHaveCount(addOn === 'none' ? 0 : 1);
        return page.evaluate(() => ({
          labels: Array.from(document.querySelectorAll('#d1 g.node')).map((n) => n.querySelector('.label, text')?.innerHTML ?? ''),
          frames: document.querySelectorAll('#d1 iframe').length,
          runnable: Array.from(document.querySelectorAll('#d1 *')).filter((el) => el.localName === 'script'
            || el.getAttributeNames().some((a) => a.toLowerCase().startsWith('on'))
            || /^\s*javascript:/i.test(el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? '')).length,
          ran: window.pwned ?? null,
        }));
      };
      const without = await drawn('none');
      const withLib = await drawn('sync');
      expect(without.labels.join()).toContain('bold');
      expect(withLib).toEqual(without);
      expect(withLib).toMatchObject({ runnable: 0, ran: null });
    });
  }
}

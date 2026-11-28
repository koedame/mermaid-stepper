import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';

const IMG = '<img src=x onerror="window.pwned=1">';
const SCRIPT = '<script>window.pwned=1</script>';
const LINK = 'javascript:window.pwned=1';
const ALL = `${IMG} ${SCRIPT} ${LINK}`;

const SOURCES: Record<string, string> = {
  flowchart: [
    'flowchart LR',
    '  a[Start] --> b[Middle] --> c[End]',
    `  %% @title ${ALL}`,
    `  %% @claim ${ALL}`,
    `  %% @item X ${ALL}`,
    `  %% @note b ${ALL}`,
    `  %% @legend move ${ALL}`,
    `  %% @step ${IMG}: ${SCRIPT} ${LINK}`,
    '  %% @do X a -> b',
    `  %% @do busy b ${ALL}`,
    `  %% @do note c ${ALL}`,
    `  %% @do X = ${ALL}`,
  ].join('\n'),
  stateDiagram: [
    'stateDiagram-v2',
    '  a --> b',
    '  b --> c',
    `  %% @title ${ALL}`,
    `  %% @claim ${ALL}`,
    `  %% @item X ${ALL} at=a`,
    `  %% @note b ${ALL}`,
    `  %% @legend move ${ALL}`,
    `  %% @step ${IMG}: ${SCRIPT} ${LINK}`,
    '  %% @do X -> b',
    `  %% @do busy b ${ALL}`,
    `  %% @do X = ${ALL}`,
  ].join('\n'),
};

for (const [name, source] of Object.entries(SOURCES)) {
  test(`ST-0023: when every text of a ${name} script and of a pushed step holds HTML and javascript: links, no script runs, the library adds no img, script or a element or event attribute, and the text shows as written`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source] }));
    await waitForDiagrams(page);
    await page.evaluate((all) => {
      const p = window.mermaidStepper.players[0]!;
      p.goto(p.state.total);
      (document.querySelector('#d1 [data-ms-part="legend"]') as HTMLDetailsElement).open = true;
      p.push({ name: all, caption: all, do: [`X = ${all}`, `note b ${all}`, `busy b ${all}`] });
      p.goto(p.state.total);
    }, ALL);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    const added = await page.evaluate(() => {
      const roots = [document.querySelector('#d1 .ms-player') as HTMLElement];
      const svg = roots[0]!.querySelector('svg') as SVGSVGElement;
      // What the library added: everything in its wrapper except Mermaid's own drawing, plus its overlay in the SVG.
      const own = [...Array.from(roots[0]!.querySelectorAll('*')).filter((el) => !svg.contains(el)), ...Array.from(svg.querySelectorAll('.ms-overlay, .ms-overlay *'))];
      return {
        tags: own.filter((el) => ['img', 'script', 'a', 'iframe'].includes(el.tagName.toLowerCase())).length,
        handlers: own.filter((el) => el.getAttributeNames().some((a) => a.toLowerCase().startsWith('on'))).length,
        hrefs: own.filter((el) => el.hasAttribute('href') || el.hasAttribute('xlink:href')).length,
        text: roots[0]!.textContent ?? '',
        overlayText: Array.from(svg.querySelectorAll('.ms-overlay text')).map((t) => t.textContent).join('\n'),
      };
    });
    expect(added).toMatchObject({ tags: 0, handlers: 0, hrefs: 0 });
    for (const piece of [IMG, SCRIPT, LINK]) {
      expect(added.text).toContain(piece);
      expect(added.overlayText).toContain(piece);
    }
    expect(site.blocked).toEqual([]);
  });
}

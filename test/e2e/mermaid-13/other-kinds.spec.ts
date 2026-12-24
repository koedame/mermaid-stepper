import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, ROOT } from '../support/fixtures';
import { playAll } from '../support/play-all';
import { parse } from '../../../src/script/parse.js';

const OTHER_KIND = /^(sankey|timeline|eventmodeling|venn|sequenceDiagram|gantt|journey|kanban|mindmap|pie|gitGraph|treemap|treeView|architecture|C4(?:Context|Container|Component|Dynamic|Deployment))\b/;

const firstLine = (source: string): string => source.split('\n').find((l) => l.trim() !== '' && !/^\s*(%%|---)/.test(l))?.trim() ?? '';

const kindOf = (source: string): string | undefined => OTHER_KIND.exec(firstLine(source))?.[1]?.replace(/^C4.*/, 'c4');

/** Every example of the kinds that are not drawn as nodes and edges and were not read yet, of the package and of the website. */
const EXAMPLES = ['examples', 'site/examples'].flatMap((dir) =>
  readdirSync(path.join(ROOT, dir))
    .filter((f) => f.endsWith('.mmd'))
    .sort()
    .map((f) => ({ where: `${dir}/${f}`, source: readFileSync(path.join(ROOT, dir, f), 'utf8').replace(/\n+$/, '') }))
    .filter((e) => kindOf(e.source) !== undefined),
);

test('when the examples are listed, each of the fifteen kinds has some', () => {
  const kinds = new Set(EXAMPLES.map((e) => kindOf(e.source)));
  expect([...kinds].sort()).toEqual(['architecture', 'c4', 'gantt', 'gitGraph', 'journey', 'kanban', 'mindmap', 'eventmodeling', 'pie', 'sankey', 'sequenceDiagram', 'timeline', 'treeView', 'treemap', 'venn'].sort());
});

for (const { where, source } of EXAMPLES) {
  test(`when ${where} is drawn by Mermaid 13 and every step of it is played to its end, the library reports no mistake other than spacing wide not being supported, has every step the script has, and the drawing changes`, async ({ page, site }) => {
    const { script } = parse(source);
    expect(script, `${where} is a script`).not.toBeNull();
    const wide = source.split('\n').findIndex((l) => /^\s*%%\s*@option\s+spacing\s+wide\b/.test(l)) + 1;
    const played = await playAll(page, site, source);
    expect(played, `${where} has a player`).not.toBeNull();
    expect(played!.errors, `${where} mistakes`).toEqual(wide ? [{ kind: 'bad-value', line: wide, message: expect.stringContaining('"spacing wide" is not supported with Mermaid 13 yet') }] : []);
    expect(played!.total).toBe(script!.steps.length);
    expect(played!.reached).toEqual(script!.steps.map((_, k) => k + 1));
    expect(played!.changed, `${where} changes while it is played`).toBe(true);
  });
}

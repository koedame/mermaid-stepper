import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, ROOT, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { parse } from '../../src/script/parse.js';
import { KINDS_FROM_12 } from './support/plain-draw';

/** Every example of the package and of the website, by where it is and its source. */
const EXAMPLES: { where: string; id: string; source: string }[] = ['examples', 'site/examples'].flatMap((dir) =>
  readdirSync(path.join(ROOT, dir))
    .filter((f) => f.endsWith('.mmd'))
    .sort()
    .map((f) => ({ where: `${dir}/${f}`, id: f.replace(/\.mmd$/, ''), source: readFileSync(path.join(ROOT, dir, f), 'utf8').replace(/\n+$/, '') })),
);

const seriesOf = (alias: string) => Number(/^mermaid-(\d+)/.exec(alias)?.[1]);

for (const { where, id, source } of EXAMPLES) {
  test(`when ${where} is drawn and every step of it is played to its end, the library reports no mistake, has every step the script has, and nothing fails on the page`, async ({ page, site, mermaid }) => {
    // Use case diagrams and agentflows are drawn by Mermaid 12 only.
    test.skip(seriesOf(mermaid) < 12 && (KINDS_FROM_12.includes(id) || /^(usecase|agentflow)(-beta)?\b/.test(source)), 'Mermaid 11 does not have this kind of diagram');
    const { script } = parse(source);
    expect(script, `${where} is a script`).not.toBeNull();
    await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });' }));
    await waitForDone(page);
    const played = await page.evaluate(() => {
      const p = window.mermaidStepper.players[0];
      if (!p) return null;
      const reached: number[] = [];
      for (let step = 1; step <= p.state.total; step++) {
        for (const progress of [0, 0.5, 1]) p.goto(step, progress);
        reached.push(p.state.step);
      }
      p.goto(0, 0);
      return { errors: p.errors, total: p.state.total, reached };
    });
    expect(played, `${where} has a player`).not.toBeNull();
    expect(played!.errors, `${where} mistakes`).toEqual([]);
    expect(played!.total).toBe(script!.steps.length);
    expect(played!.reached).toEqual(script!.steps.map((_, k) => k + 1));
  });
}

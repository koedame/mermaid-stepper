import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR, withLines } from './support/examples';

const BASES: Record<string, string> = {
  'queue (flowchart)': 'flowchart LR\n  src[Intake] --> q[Queue] --> w[Worker]',
  'approval (stateDiagram-v2)': 'stateDiagram-v2\n  direction LR\n  draft --> mgr\n  mgr --> ok',
};

/** Scripts of each kind of size, at the limit and one over it. */
const KINDS: { what: string; make: (base: string, n: number) => string; limit: number }[] = [
  { what: 'steps', limit: 500, make: (b, n) => withLines(b, ...Array.from({ length: n }, (_, i) => `  %% @step s${i + 1}`)) },
  { what: 'items', limit: 200, make: (b, n) => withLines(b, ...Array.from({ length: n }, (_, i) => `  %% @item i${i + 1}`), '  %% @step s1') },
  { what: 'events in a step', limit: 100, make: (b, n) => withLines(b, '  %% @step s1', ...Array.from({ length: n }, (_, i) => `  %% @do note ${b.includes('src') ? 'q' : 'mgr'} n${i + 1}`)) },
  {
    what: 'characters', limit: 200_000,
    make: (b, n) => {
      const head = withLines(b, '  %% @step s1');
      const filler: string[] = [];
      let length = head.length;
      while (length < n) {
        const room = n - length - 1;
        const line = `%% ${'x'.repeat(Math.max(0, Math.min(200, room - 3)))}`.slice(0, room);
        filler.push(line);
        length += line.length + 1;
      }
      return [head, ...filler].join('\n');
    },
  },
];

for (const [name] of PAIR) {
  const base = BASES[name] as string;
  for (const kind of KINDS) {
    test(`ST-0026: when a script has exactly the limit of ${kind.what} (${name}), it opens within a second with controls and Next works; one more is left static with one over-limit error`, async ({ page, site }) => {
      const at = kind.make(base, kind.limit);
      const over = kind.make(base, kind.limit + 1);
      if (kind.what === 'characters') {
        expect(at.length).toBe(kind.limit);
        expect(over.length).toBe(kind.limit + 1);
      }
      for (const [source, fits] of [[at, true], [over, false]] as const) {
        // Mermaid 12 spends most of a second on the first diagram of a page, whatever it is. A plain
        // diagram is drawn first so that the time measured is that of opening the scripted one.
        await site.open(scriptPage({
          diagrams: ['flowchart LR\n  a --> b', source],
          harness: true,
          init: { startOnLoad: false, maxTextSize: 1_000_000 },
          script: `mermaid.run({ querySelector: '#d1' }).then(() => {
            window.t0 = performance.now();
            return mermaid.run({ querySelector: '#d2' });
          }).then(() => { window.took = performance.now() - window.t0; window.done = true; });`,
        }));
        await waitForDone(page);
        expect(await page.evaluate(() => window.took as number), 'milliseconds to open').toBeLessThan(1000);
        if (fits) {
          expect(await page.locator('#d2 [data-ms-part="next"]').count()).toBe(1);
          await page.locator('#d2 [data-ms-part="next"]').click();
          expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.step)).toBe(1);
        } else {
          expect(await page.locator('#d2 [data-ms-part="next"]').count()).toBe(0);
          expect(await page.evaluate(() => window.__T.shownErrors('d2').map((e) => e.kind))).toEqual(['over-limit']);
        }
      }
    });
  }

  test(`ST-0026: when a step is pushed onto a diagram that has the limit of 500 steps (${name}), it is not added and an over-limit error is added`, async ({ page, site }) => {
    await site.open(scriptPage({
      diagrams: [KINDS[0]!.make(base, 500)],
      init: { startOnLoad: false },
      script: 'mermaid.run().then(() => { window.done = true; });',
    }));
    await waitForDone(page);
    const r = await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      p.push({ name: 'one more', do: [] });
      return { total: p.state.total, errors: p.errors.map((e) => e.kind) };
    });
    expect(r).toEqual({ total: 500, errors: ['over-limit'] });
  });
}

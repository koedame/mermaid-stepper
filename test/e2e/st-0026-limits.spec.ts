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
    test(`ST-0026: when a script has exactly the limit of ${kind.what} (${name}), the library opens it within a second with controls and Next works; one more is left static with one over-limit error`, async ({ page, site }) => {
      const at = kind.make(base, kind.limit);
      const over = kind.make(base, kind.limit + 1);
      if (kind.what === 'characters') {
        expect(at.length).toBe(kind.limit);
        expect(over.length).toBe(kind.limit + 1);
      }
      for (const [source, fits] of [[at, true], [over, false]] as const) {
        await site.open(scriptPage({
          diagrams: [source],
          harness: true,
          init: { startOnLoad: false, maxTextSize: 1_000_000 },
          script: 'mermaid.run().then(() => { window.done = true; });',
        }));
        await waitForDone(page);
        // The time measured is the library's own part of opening the diagram: reading the script
        // and the drawing and building the player (or deciding to leave it static). Mermaid's own
        // drawing time is left out: on a busy machine it alone varies by most of a second.
        const took = await page.evaluate((src) => {
          const host = document.getElementById('d1') as HTMLElement;
          window.mermaidStepper.get(host)?.destroy();
          const t0 = performance.now();
          window.mermaidStepper.attach(host, src);
          return performance.now() - t0;
        }, source);
        test.info().annotations.push({ type: `${kind.what} ${fits ? 'at' : 'over'} the limit`, description: `${Math.round(took)} ms` });
        expect(took, 'milliseconds to open').toBeLessThan(1000);
        if (fits) {
          expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
          await page.locator('#d1 [data-ms-part="next"]').click();
          expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.step)).toBe(1);
        } else {
          expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
          expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['over-limit']);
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

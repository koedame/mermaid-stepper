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
  { what: 'nodes with a note', limit: 200, make: (b, n) => withLines(b, '  %% @step s1', ...Array.from({ length: n }, (_, i) => `  %% @note n${i + 1} text`)) },
  {
    what: 'paths not taken in one choice', limit: 20,
    make: (b, n) => withLines(b, '  %% @step s1', `  %% @do A ${b.includes('src') ? 'src -> q' : 'draft -> mgr'} not ${Array.from({ length: n }, (_, i) => `n${i + 1}`).join(' ')}`),
  },
  { what: 'characters in a script line', limit: 2_000, make: (b, n) => withLines(b, '  %% @step s1', `  %% @title ${'t'.repeat(n - 12)}`) },
  {
    what: 'characters', limit: 50_000,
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
      if (kind.what === 'characters in a script line') {
        expect(Math.max(...at.split('\n').map((l) => l.length))).toBe(kind.limit);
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
        // The best of three attempts, so that one pause of the machine (garbage collection, another
        // job on the runner) does not decide the result.
        const took = await page.evaluate((src) => {
          const host = document.getElementById('d1') as HTMLElement;
          let best = Infinity;
          for (let k = 0; k < 3; k++) {
            window.mermaidStepper.get(host)?.destroy();
            const t0 = performance.now();
            window.mermaidStepper.attach(host, src);
            best = Math.min(best, performance.now() - t0);
          }
          return best;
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

test.describe('ST-0026: limits on pushed steps', () => {
  const source = 'flowchart LR\n  a --> b --> c\n  %% @step one\n  %% @do X a -> b';
  const open = async ({ page, site }: { page: import('@playwright/test').Page; site: import('./support/fixtures').Site }) => {
    await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
  };

  test('ST-0026: when pushed steps add up to 50,000 characters of text, they are added; the step that goes over is not added and one over-limit error is added', async ({ page, site }) => {
    await open({ page, site });
    const r = await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      p.push({ name: 'n'.repeat(49_990), do: ['X -> c'] });
      const fits = p.state.total;
      p.push({ name: 'more', do: ['X -> a'] });
      return { fits, total: p.state.total, errors: p.errors.map((e) => e.kind) };
    });
    expect(r).toEqual({ fits: 2, total: 2, errors: ['over-limit'] });
  });

  test('ST-0026: when a pushed step has an event over 2,000 characters, a path choice with 21 paths not taken, or a 201st node with a note, it is not added and an over-limit error is added for each', async ({ page, site }) => {
    await open({ page, site });
    const r = await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      const notes = Array.from({ length: 100 }, (_, i) => `note n${i} text`);
      p.push({ name: 'long', do: [`X -> c not ${'c '.repeat(1_000)}`] });
      p.push({ name: 'paths', do: [`X -> c not ${Array.from({ length: 21 }, (_, i) => `n${i}`).join(' ')}`] });
      p.push({ name: 'notes 1', do: notes });
      p.push({ name: 'notes 2', do: notes.map((n) => n.replace('note n', 'note m')) });
      p.push({ name: 'notes 3', do: ['note z text'] });
      return { total: p.state.total, errors: p.errors.filter((e) => e.kind !== 'unknown-node').map((e) => e.kind) };
    });
    expect(r).toEqual({ total: 3, errors: ['over-limit', 'over-limit', 'over-limit'] });
  });
});

test('ST-0026: when a 2,000-character script line repeats one path not taken a thousand times, the diagram opens within a second and draws that path once', async ({ page, site }) => {
  const line = `  %% @do X a -> b not ${'c '.repeat(1_000)}`.slice(0, 2_000).trimEnd();
  const source = ['flowchart LR', '  a --> b', '  a --> c', '  %% @step one', line].join('\n');
  expect(line.length).toBeLessThanOrEqual(2_000);
  await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  const r = await page.evaluate((src) => {
    const host = document.getElementById('d1') as HTMLElement;
    window.mermaidStepper.get(host)?.destroy();
    const t0 = performance.now();
    window.mermaidStepper.attach(host, src)!.goto(1, 1);
    const took = performance.now() - t0;
    const crosses = Array.from(host.querySelectorAll('.ms-x')).filter((x) => x.getAttribute('display') !== 'none').length;
    return { took, crosses };
  }, source);
  expect(r.took).toBeLessThan(1000);
  expect(r.crosses).toBe(1);
});

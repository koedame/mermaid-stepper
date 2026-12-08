import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR, withLines } from './support/examples';
import { growthOf } from '../support/growth';
import type { Page } from '@playwright/test';

/*
 * The library's time to open a diagram is judged by how it grows with the size of what it is given
 * (at most twice as fast as the size), not by a number of milliseconds the machine must beat: a
 * busy machine is slower for every size alike, and a cost that grows with the square of the size
 * fails on any machine. A few milliseconds are added to each time before the two are compared, so
 * that times too short to measure make no ratio.
 */

/** The milliseconds added to each time before two are compared. */
const FLOOR = 5;

/** The library's own part of opening the diagram on the page with `src`: reading the script and the drawing and building the player (Mermaid's own drawing is left out). The best of three attempts, so that one pause of the machine does not decide the result. */
const attachMs = (page: Page, src: string) => page.evaluate((src) => {
  const host = document.getElementById('d1') as HTMLElement;
  let best = Infinity;
  for (let k = 0; k < 3; k++) {
    window.mermaidStepper.get(host)?.destroy();
    const t0 = performance.now();
    window.mermaidStepper.attach(host, src);
    best = Math.min(best, performance.now() - t0);
  }
  return best;
}, src);

/** Fails when the time at `large` grew more than twice as fast as the size (from `small` to `large`). */
function expectGrowth(what: string, times: { small: number; large: number }, sizes: { small: number; large: number }): void {
  const g = growthOf(times.small, times.large, sizes.small, sizes.large, FLOOR);
  expect(g.ratio, `${what}: ${g.said}`).toBeLessThanOrEqual(g.limit);
}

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
  {
    // At most 50 on a node, and a second @cap for a node replaces the first: one node for every 50.
    what: 'free places from @cap', limit: 1_000,
    make: (b, n) => {
      const nodes = Array.from({ length: Math.ceil(n / 50) }, (_, i) => `n${i}`);
      return withLines(b, ...nodes.map((id) => `  ${id}`), '  %% @step s1', ...nodes.map((id, i) => `  %% @cap ${id} ${Math.min(50, n - i * 50)}`));
    },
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
    test(`when a script has exactly the limit of ${kind.what} (${name}), the library opens it in time in proportion to its size with controls and Next works; one more is left static with one over-limit error`, async ({ page, site }) => {
      const small = Math.round(kind.limit / 5);
      const at = kind.make(base, kind.limit);
      const over = kind.make(base, kind.limit + 1);
      if (kind.what === 'characters') {
        expect(at.length).toBe(kind.limit);
        expect(over.length).toBe(kind.limit + 1);
      }
      if (kind.what === 'characters in a script line') {
        expect(Math.max(...at.split('\n').map((l) => l.length))).toBe(kind.limit);
      }
      const times: number[] = [];
      for (const [source, fits] of [[kind.make(base, small), true], [at, true], [over, false]] as const) {
        await site.open(scriptPage({
          diagrams: [source],
          harness: true,
          init: { startOnLoad: false, maxTextSize: 1_000_000 },
          script: 'mermaid.run().then(() => { window.done = true; });',
        }));
        await waitForDone(page);
        const took = await attachMs(page, source);
        times.push(took);
        test.info().annotations.push({ type: `${kind.what} ${source === at ? 'at' : source === over ? 'over' : 'under'} the limit`, description: `${Math.round(took)} ms` });
        if (fits) {
          expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
          await page.locator('#d1 [data-ms-part="next"]').click();
          expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.step)).toBe(1);
        } else {
          expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
          expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['over-limit']);
        }
      }
      expectGrowth('opening at the limit', { small: times[0]!, large: times[1]! }, { small, large: kind.limit });
      expectGrowth('opening one over the limit', { small: times[0]!, large: times[2]! }, { small, large: kind.limit + 1 });
    });
  }

  test(`when a step is pushed onto a diagram that has the limit of 500 steps (${name}), it is not added and an over-limit error is added`, async ({ page, site }) => {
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

test.describe('limits on pushed steps', () => {
  const source = 'flowchart LR\n  a --> b --> c\n  %% @step one\n  %% @do X a -> b';
  const open = async ({ page, site }: { page: import('@playwright/test').Page; site: import('./support/fixtures').Site }) => {
    await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
  };

  test('when pushed steps add up to 50,000 characters of text, they are added; the step that goes over is not added and one over-limit error is added', async ({ page, site }) => {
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

  test('when a pushed step has an event over 2,000 characters, a path choice with 21 paths not taken, or a 201st node with a note, it is not added and an over-limit error is added for each', async ({ page, site }) => {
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

test('when a 2,000-character script line repeats one path not taken a thousand times, the diagram opens in time in proportion to the line and draws that path once', async ({ page, site }) => {
  const lineOf = (n: number) => `  %% @do X a -> b not ${'c '.repeat(n / 2)}`.slice(0, n).trimEnd();
  const sourceOf = (n: number) => ['flowchart LR', '  a --> b', '  a --> c', '  %% @step one', lineOf(n)].join('\n');
  expect(lineOf(2_000).length).toBeLessThanOrEqual(2_000);
  const measure = async (n: number) => {
    const source = sourceOf(n);
    await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    return page.evaluate((src) => {
      const host = document.getElementById('d1') as HTMLElement;
      let best = Infinity;
      let crosses = 0;
      for (let k = 0; k < 3; k++) {
        window.mermaidStepper.get(host)?.destroy();
        const t0 = performance.now();
        window.mermaidStepper.attach(host, src)!.goto(1, 1);
        best = Math.min(best, performance.now() - t0);
        crosses = Array.from(host.querySelectorAll('.ms-x')).filter((x) => x.getAttribute('display') !== 'none').length;
      }
      return { took: best, crosses };
    }, source);
  };
  const few = await measure(400);
  const many = await measure(2_000);
  test.info().annotations.push({ type: 'opening', description: `${Math.round(many.took)} ms (${Math.round(few.took)} ms with a line of 400)` });
  expect([few.crosses, many.crosses]).toEqual([1, 1]);
  expectGrowth('opening', { small: few.took, large: many.took }, { small: 400, large: 2_000 });
});

for (const [name] of PAIR) {
  test(`when a script line of exactly 2,000 characters is full of characters that look like line breaks but are not (U+2028, U+2029) (${name}), the library opens it in time in proportion to the line as one line, with controls`, async ({ page, site }) => {
    const base = BASES[name] as string;
    // The title is made of two kinds of look-alike line break, one after another.
    const titleOf = (n: number) => Array.from({ length: n / 2 }, (_, i) => `a${i % 2 === 0 ? '\u2028' : '\u2029'}`).join('').slice(0, n - '  %% @title '.length);
    const sourceOf = (n: number) => withLines(base, `  %% @title ${titleOf(n)}`, '  %% @step s1');
    const times: number[] = [];
    for (const n of [400, 2_000]) {
      const source = sourceOf(n);
      expect(Math.max(...source.split('\n').map((l) => l.length))).toBe(n);
      await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
      await waitForDone(page);
      times.push(await attachMs(page, source));
      expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
      expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
      // The whole line was read as the title: the page shows it.
      expect(await page.evaluate(() => document.querySelector('#d1 .ms-title, #d1 [data-ms-part="title"]')?.textContent ?? null)).toContain(titleOf(n).trim().slice(0, 50));
    }
    test.info().annotations.push({ type: 'opening', description: `${Math.round(times[1]!)} ms (${Math.round(times[0]!)} ms with a line of 400)` });
    expectGrowth('opening', { small: times[0]!, large: times[1]! }, { small: 400, large: 2_000 });
  });
}

/** A short source whose edges Mermaid draws millions of units long: edges across a long label in a huge font. */
const longEdges = (letters: number, across: number) =>
  `flowchart LR\n  A --> B["${'x'.repeat(letters)}"] --> C\n${'  A --> C\n'.repeat(across)}  style B font-size:10000px\n  %% @step s\n  %% @do X A -> C\n`;

/** The library's own time on a page that holds `source`: opening the diagram again (the best of three), then twenty pictures of the item on its way (the best of three). */
const openAndFrames = async (page: Page, source: string, over: number) => {
  const r = await page.evaluate(({ src, over }) => {
    const host = document.getElementById('d1') as HTMLElement;
    let open = Infinity;
    for (let k = 0; k < 3; k++) {
      window.mermaidStepper.get(host)?.destroy();
      const t0 = performance.now();
      window.mermaidStepper.attach(host, src);
      open = Math.min(open, performance.now() - t0);
      // Far over: no pause of the machine explains it, and each attempt would take as long.
      if (open > over) break;
    }
    const p = window.mermaidStepper.get(host)!;
    const longest = Math.max(...Array.from(host.querySelectorAll<SVGPathElement>('.edgePaths path, path[data-edge="true"]')).map((e) => e.getTotalLength()));
    let frames = Infinity;
    for (let k = 0; k < 3; k++) {
      const t0 = performance.now();
      for (let j = 0; j <= 20; j++) p.goto(1, j / 20);
      frames = Math.min(frames, performance.now() - t0);
    }
    return { open, frames, longest, errors: p.errors.map((e) => e.kind), item: !!host.querySelector('[data-ms-item="X"]:not([display="none"])') };
  }, { src: source, over });
  return r;
};

for (const [what, small, large, length] of [
  ['one edge across a label of 1,000 letters', longEdges(200, 1), longEdges(1_000, 1), 1_102],
  ['four edges across a label of 100 letters', longEdges(20, 4), longEdges(100, 4), 232],
] as const) {
  test(`when a ${length.toLocaleString('en-US')}-character source makes Mermaid draw very long edges (${what}), the library opens it, and moves an item along such an edge, in time that grows no faster than the length of the edges`, async ({ page, site }) => {
    expect(large.length).toBe(length);
    // Only the library's own time is measured: opening the diagram again, then twenty pictures of
    // the item on its way along the long edge. The labels are five times as long in the large source.
    const measure = async (source: string) => {
      await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
      await waitForDone(page);
      return openAndFrames(page, source, 5000);
    };
    const few = await measure(small);
    const many = await measure(large);
    test.info().annotations.push({ type: 'opening', description: `${Math.round(many.open)} ms (${Math.round(few.open)} ms with labels a fifth as long)` }, { type: 'twenty pictures', description: `${Math.round(many.frames)} ms (${Math.round(few.frames)} ms)` });
    expect(many.longest, 'Mermaid drew a long edge').toBeGreaterThan(400_000);
    expect([few.errors, many.errors]).toEqual([[], []]);
    expect([few.item, many.item]).toEqual([true, true]);
    expectGrowth('opening', { small: few.open, large: many.open }, { small: 1, large: 5 });
    expectGrowth('twenty pictures', { small: few.frames, large: many.frames }, { small: 1, large: 5 });
  });
}

/** A large diagram: `nodes` nodes in a row, each joined to the next and half of them to the one after: about one and a half edges for each. */
const large = (head: string, name: (k: number) => string, nodes = 300) => {
  const lines = [head];
  for (let k = 0; k < nodes - 1; k++) lines.push(`  ${name(k)} --> ${name(k + 1)}`);
  for (let k = 0; k < nodes / 2; k++) lines.push(`  ${name(k)} --> ${name(k + 2)}`);
  return [...lines, '  %% @step one', `  %% @do X ${name(0)} -> ${name(1)}`, `  %% @do Y at ${name(nodes / 2)}`, `  %% @do Z at ${name(nodes - 1)}`].join('\n');
};

for (const [what, head, name] of [
  ['flowchart', 'flowchart LR', (k: number) => `n${k}`],
  ['class diagram', 'classDiagram', (k: number) => `C${k}`],
] as const) {
  test(`when a ${what} has 300 nodes and 449 edges, the library opens it and shows a step in time that grows no faster than the diagram`, async ({ page, site }) => {
    test.setTimeout(180_000);
    // Each size on a page of its own. Only the library's own time: opening the drawn diagram again
    // (the best of three), then twenty pictures of the first step.
    const measure = async (nodes: number) => {
      const source = large(head, name, nodes);
      await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
      await page.waitForFunction(() => window.done === true, undefined, { timeout: 150_000 });
      const r = await page.evaluate((src) => {
        const host = document.getElementById('d1') as HTMLElement;
        let open = Infinity;
        for (let k = 0; k < 3; k++) {
          window.mermaidStepper.get(host)?.destroy();
          const t0 = performance.now();
          window.mermaidStepper.attach(host, src);
          open = Math.min(open, performance.now() - t0);
        }
        // How many points along edges opening the diagram reads: the ends of every edge, and the points of only the edges items use or wait near.
        window.mermaidStepper.get(host)?.destroy();
        const original = SVGPathElement.prototype.getPointAtLength;
        let read = 0;
        SVGPathElement.prototype.getPointAtLength = function (this: SVGPathElement, d: number) {
          read++;
          return original.call(this, d);
        };
        window.mermaidStepper.attach(host, src);
        SVGPathElement.prototype.getPointAtLength = original;
        const p = window.mermaidStepper.get(host)!;
        let frames = Infinity;
        for (let k = 0; k < 3; k++) {
          const t0 = performance.now();
          for (let j = 0; j <= 20; j++) p.goto(1, j / 20);
          frames = Math.min(frames, performance.now() - t0);
        }
        return { open, read, frames, errors: p.errors.map((e) => e.kind), edges: host.querySelectorAll('.edgePaths path, path[data-edge="true"]').length };
      }, source);
      return r;
    };
    const few = await measure(60);
    const many = await measure(300);
    test.info().annotations.push({ type: 'opening', description: `${Math.round(many.open)} ms (${Math.round(few.open)} ms with 60 nodes)` }, { type: 'twenty pictures', description: `${Math.round(many.frames)} ms (${Math.round(few.frames)} ms)` });
    expect(many.edges).toBe(449);
    expect([few.errors, many.errors]).toEqual([[], []]);
    expect(many.read, 'points read along edges when opening').toBeLessThan(3 * 449);
    expectGrowth('opening', { small: few.open, large: many.open }, { small: 60, large: 300 });
    expectGrowth('twenty pictures', { small: few.frames, large: many.frames }, { small: 60, large: 300 });
  });
}

test('when a script names more parts than the limit in its hide, show and @hide lines (a range counting the parts it reaches), the diagram stays static with one over-limit mistake; at the limit it plays, and a pushed step that would go over it is not added', async ({ page, site }) => {
  // A pie chart of 2,000 slices with 500 lines that each name every slice, and a step that shows them: 1,002,000 parts named.
  const slices = Array.from({ length: 2000 }, (_, i) => `  "${i}" : 1`);
  const hiding = (lines: number) => ['pie', ...slices, ...Array.from({ length: lines }, () => '  %% @hide #1..'), '  %% @step s', '  %% @do show #1..'].join('\n');
  await site.open(scriptPage({ diagrams: [hiding(500)], harness: true, init: { startOnLoad: false, maxTextSize: 1_000_000 }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.text]))).toEqual([
    ['over-limit', 'The script names 1,002,000 parts in its focus, spotlight, zoom, show, hide and @hide lines (a range counts the parts it reaches); at most 1,000,000 can be named'],
  ]);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
  // At the limit (1,000,000), the diagram plays; a step that would take it over the limit is refused.
  await site.open(scriptPage({ diagrams: [hiding(499)], harness: true, init: { startOnLoad: false, maxTextSize: 1_000_000 }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  const pushed = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    const total = p.state.total;
    p.push({ name: 'Once more', do: ['hide #1..'] });
    return { added: p.state.total - total, errors: p.errors.map((e) => e.kind) };
  });
  expect(pushed).toEqual({ added: 0, errors: ['over-limit'] });
});

test('when a small diagram names its parts by overlapping ranges in every step, far under the limit, it plays', async ({ page, site }) => {
  // 50 slices, 500 steps that each name every slice three times over: 74,500 parts named.
  const source = ['pie', ...Array.from({ length: 50 }, (_, i) => `  "${i}" : 1`), ...Array.from({ length: 500 }, (_, k) => `  %% @step s${k}\n  %% @do focus #1..#50 #2..#50 #1..`)].join('\n');
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  expect(await page.evaluate(() => window.mermaidStepper.players[0]?.state.total)).toBe(500);
});

test('when a script has more mistakes than the list shows, the first 200 are listed with their lines, then how many more there are (those push() adds too), and the player keeps them all', async ({ page, site }) => {
  // 250 lines of a directive the parser does not know, in a diagram that plays, and in one that stays static.
  const wrong = Array.from({ length: 250 }, () => '  %% @nothing');
  const plays = ['flowchart LR', '  a --> b', ...wrong, '  %% @step s', '  %% @do focus a'].join('\n');
  const stays = [plays, `  %% @title ${'x'.repeat(2001)}`].join('\n');
  await site.open(scriptPage({ diagrams: [plays, stays], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  const shown = await page.evaluate(() => ['d1', 'd2'].map((id) => {
    const listed = window.__T.shownErrors(id);
    const host = document.getElementById(id)!;
    const box = host.querySelector('[data-ms-part="errors"]') ?? host.nextElementSibling;
    return { listed: listed.length, first: listed[0]?.line, last: listed[listed.length - 1]?.line, more: box?.querySelector('.ms-more')?.textContent ?? null };
  }));
  expect(shown).toEqual([
    { listed: 200, first: 3, last: 202, more: 'And 50 more mistakes.' },
    { listed: 200, first: 3, last: 202, more: 'And 51 more mistakes.' },
  ]);
  expect(await page.evaluate(() => window.mermaidStepper.players.map((p) => p.errors.length))).toEqual([250]);
  // A mistake that push() adds past the first 200 is counted in the last line.
  const pushed = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    (p.push as (input: unknown) => void)(null);
    return [p.errors.length, document.querySelector('#d1 [data-ms-part="errors"] .ms-more')?.textContent];
  });
  expect(pushed).toEqual([251, 'And 51 more mistakes.']);
});

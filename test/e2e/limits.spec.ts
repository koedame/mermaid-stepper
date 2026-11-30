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
    test(`when a script has exactly the limit of ${kind.what} (${name}), the library opens it within a second with controls and Next works; one more is left static with one over-limit error`, async ({ page, site }) => {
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

test('when a 2,000-character script line repeats one path not taken a thousand times, the diagram opens within a second and draws that path once', async ({ page, site }) => {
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

for (const [name] of PAIR) {
  test(`when a script line of exactly 2,000 characters is full of characters that look like line breaks but are not (U+2028, U+2029) (${name}), the library opens it within a second as one line, with controls`, async ({ page, site }) => {
    const base = BASES[name] as string;
    // The title is made of two kinds of look-alike line break, one after another.
    const title = Array.from({ length: 1_000 }, (_, i) => `a${i % 2 === 0 ? '\u2028' : '\u2029'}`).join('').slice(0, 2_000 - '  %% @title '.length);
    const source = withLines(base, `  %% @title ${title}`, '  %% @step s1');
    expect(Math.max(...source.split('\n').map((l) => l.length))).toBe(2_000);
    await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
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
    test.info().annotations.push({ type: 'opening', description: `${Math.round(took)} ms` });
    expect(took, 'milliseconds to open').toBeLessThan(1000);
    expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
    expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
    // The whole line was read as the title: the page shows it.
    expect(await page.evaluate(() => document.querySelector('#d1 .ms-title, #d1 [data-ms-part="title"]')?.textContent ?? null)).toContain(title.trim().slice(0, 50));
  });
}

/** A short source whose edges Mermaid draws millions of units long: edges across a long label in a huge font. */
const longEdges = (letters: number, across: number) =>
  `flowchart LR\n  A --> B["${'x'.repeat(letters)}"] --> C\n${'  A --> C\n'.repeat(across)}  style B font-size:10000px\n  %% @step s\n  %% @do X A -> C\n`;

for (const [what, source, length] of [
  ['one edge across a label of 1,000 letters', longEdges(1_000, 1), 1_102],
  ['four edges across a label of 100 letters', longEdges(100, 4), 232],
] as const) {
  test(`when a ${length.toLocaleString('en-US')}-character source makes Mermaid draw very long edges (${what}), the library opens it within a second and moves an item along such an edge within a second`, async ({ page, site }) => {
    expect(source.length).toBe(length);
    await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    // Only the library's own time is measured, as above: opening the diagram again (the best of
    // three), then twenty pictures of the item on its way along the long edge.
    const r = await page.evaluate((src) => {
      const host = document.getElementById('d1') as HTMLElement;
      let open = Infinity;
      for (let k = 0; k < 3; k++) {
        window.mermaidStepper.get(host)?.destroy();
        const t0 = performance.now();
        window.mermaidStepper.attach(host, src);
        open = Math.min(open, performance.now() - t0);
        // Far over: no pause of the machine explains it, and each attempt would take as long.
        if (open > 5000) break;
      }
      const p = window.mermaidStepper.get(host)!;
      const longest = Math.max(...Array.from(host.querySelectorAll<SVGPathElement>('.edgePaths path, path[data-edge="true"]')).map((e) => e.getTotalLength()));
      const t0 = performance.now();
      for (let k = 0; k <= 20; k++) p.goto(1, k / 20);
      const frames = performance.now() - t0;
      return { open, frames, longest, errors: p.errors.map((e) => e.kind), item: !!host.querySelector('[data-ms-item="X"]:not([display="none"])') };
    }, source);
    test.info().annotations.push({ type: 'opening', description: `${Math.round(r.open)} ms` }, { type: 'twenty pictures', description: `${Math.round(r.frames)} ms` });
    expect(r.longest, 'Mermaid drew a long edge').toBeGreaterThan(400_000);
    expect(r.errors).toEqual([]);
    expect(r.item).toBe(true);
    expect(r.open, 'milliseconds to open').toBeLessThan(1000);
    expect(r.frames, 'milliseconds for twenty pictures').toBeLessThan(1000);
  });
}

/** A large diagram: 300 nodes in a row, each joined to the next and half of them to the one after: 449 edges. */
const large = (head: string, name: (k: number) => string) => {
  const lines = [head];
  for (let k = 0; k < 299; k++) lines.push(`  ${name(k)} --> ${name(k + 1)}`);
  for (let k = 0; k < 150; k++) lines.push(`  ${name(k)} --> ${name(k + 2)}`);
  return [...lines, '  %% @step one', `  %% @do X ${name(0)} -> ${name(1)}`, `  %% @do Y at ${name(150)}`, `  %% @do Z at ${name(299)}`].join('\n');
};

for (const [what, source] of [
  ['flowchart', large('flowchart LR', (k) => `n${k}`)],
  ['class diagram', large('classDiagram', (k) => `C${k}`)],
] as const) {
  test(`when a ${what} has 300 nodes and 449 edges, the library opens it within a second and shows a step within a second`, async ({ page, site }) => {
    test.setTimeout(180_000);
    await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await page.waitForFunction(() => window.done === true, undefined, { timeout: 150_000 });
    // Only the library's own time: opening the drawn diagram again (the best of three), then twenty pictures of the first step.
    const r = await page.evaluate((src) => {
      const host = document.getElementById('d1') as HTMLElement;
      let open = Infinity;
      for (let k = 0; k < 3; k++) {
        window.mermaidStepper.get(host)?.destroy();
        const t0 = performance.now();
        window.mermaidStepper.attach(host, src);
        open = Math.min(open, performance.now() - t0);
        if (open > 5000) break;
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
      const t0 = performance.now();
      for (let k = 0; k <= 20; k++) p.goto(1, k / 20);
      return { open, read, frames: performance.now() - t0, errors: p.errors.map((e) => e.kind), edges: host.querySelectorAll('.edgePaths path, path[data-edge="true"]').length };
    }, source);
    test.info().annotations.push({ type: 'opening', description: `${Math.round(r.open)} ms` }, { type: 'twenty pictures', description: `${Math.round(r.frames)} ms` });
    expect(r.edges).toBe(449);
    expect(r.errors).toEqual([]);
    expect(r.read, 'points read along edges when opening').toBeLessThan(3 * 449);
    expect(r.open, 'milliseconds to open').toBeLessThan(1000);
    expect(r.frames, 'milliseconds for twenty pictures').toBeLessThan(1000);
  });
}

test('when a script names more parts than the limit in its hide, show and @hide lines (a range counting the parts it reaches), the diagram stays static with one over-limit mistake; at the limit it plays, and a pushed step that would go over it is not added', async ({ page, site }) => {
  // A pie chart of 2,000 slices with 500 lines that each name every slice, and a step that shows them: 1,002,000 parts named.
  const slices = Array.from({ length: 2000 }, (_, i) => `  "${i}" : 1`);
  const hiding = (lines: number) => ['pie', ...slices, ...Array.from({ length: lines }, () => '  %% @hide #1..'), '  %% @step s', '  %% @do show #1..'].join('\n');
  await site.open(scriptPage({ diagrams: [hiding(500)], harness: true, init: { startOnLoad: false, maxTextSize: 1_000_000 }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.text]))).toEqual([
    ['over-limit', 'The script names 1,002,000 parts in its focus, show, hide and @hide lines (a range counts the parts it reaches); at most 1,000,000 can be named'],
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

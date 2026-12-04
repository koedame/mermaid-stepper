import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { APPROVAL, ORDER } from './support/examples';

const SOURCE = [
  'flowchart LR',
  '  a[Start] --> b[Check] --> c[Done]',
  '  b --> d[Other]',
  '  %% @cap b 2',
  '  %% @item X at=a',
  '  %% @step one',
  '  %% @do X -> b not d',
  '  %% @do busy b 2 working',
  '  %% @do flag b ok',
  '  %% @do X ok',
  '  %% @do X tone 3',
  '  %% @step two',
  '  %% @do X copy Z -> c',
  '  %% @do note c arrived',
  '  %% @step three',
  '  %% @do X lost',
  '  %% @do Z end',
].join('\n');

/** The overlay's parts that can be seen, by class, and a few facts about them. */
const shown = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const svg = document.querySelector('#d1 svg') as SVGSVGElement;
  const visible = (el: Element) => window.__T.isSeen(el);
  const count = (sel: string) => Array.from(svg.querySelectorAll(sel)).filter(visible).length;
  const item = (id: string) => svg.querySelector(`[data-ms-item="${id}"]`);
  const toneOf = (id: string) => { const r = item(id)?.querySelector('rect'); return r && visible(r) ? getComputedStyle(r).fill : null; };
  // Mermaid draws its own edges with dash patterns of its own; the library dashes an edge 5 and 5.
  const dashedEdges = Array.from(svg.querySelectorAll('.edgePaths path, path[data-edge]')).filter((p) => visible(p) && getComputedStyle(p).strokeDasharray === '5px, 5px').length;
  return {
    cells: count('.ms-cell'),
    bar: count('.ms-track') === 1 && count('.ms-fill') === 1,
    flagOk: count('.ms-flag.ms-ok'),
    markOk: count('[data-ms-item="X"] .ms-mark.ms-ok'),
    toneX: toneOf('X'),
    tone3: getComputedStyle(svg.closest('.ms-player') as Element).getPropertyValue('--ms-t3').trim(),
    untaken: dashedEdges + count('.ms-line-alt'),
    crosses: count('.ms-x:not(.ms-bad)'),
    lostCross: count('.ms-x.ms-bad'),
    copy: item('Z') && visible(item('Z')?.querySelector('rect') as Element) ? 1 : 0,
    items: Array.from(svg.querySelectorAll('[data-ms-item]')).filter((g) => visible(g.querySelector('rect') as Element)).map((g) => g.getAttribute('data-ms-item')).sort(),
    note: svg.querySelector('[data-ms-note="c"]')?.textContent ?? '',
    badges: Array.from(svg.querySelectorAll('.ms-badge')).filter(visible).map((b) => b.textContent).sort(),
  };
});

/** A colour as `rgb(r, g, b)`, however it was written. */
const rgb = (page: import('@playwright/test').Page, color: string) => page.evaluate((c) => { const el = document.createElement('div'); el.style.color = c; document.body.append(el); const out = getComputedStyle(el).color; el.remove(); return out; }, color);

test('when a script uses every effect, each one is drawn on the diagram at its step: free places, the busy bar, the result on a node, the mark and colour of an item, the path not taken with its ×, the copy, the note, the × of a lost item and the step numbers of the overview', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [SOURCE], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  const go = (step: number, t: number) => page.evaluate(([s, tt]) => window.mermaidStepper.players[0]!.goto(s!, tt), [step, t]);

  await go(1, 0.2);
  const choosing = await shown(page);
  // The edge to b and the way to d (no edge joins a and d) are dashed while X chooses.
  expect(choosing.untaken, 'the paths to choose from are dashed').toBe(2);
  expect(choosing.crosses, 'no × before the choice').toBe(0);
  expect(choosing.items, 'items seen').toEqual(['X']);

  await go(1, 1);
  const one = await shown(page);
  expect(one.cells, 'free places on b').toBe(2);
  expect(one.bar, 'busy bar on b').toBe(true);
  expect(one.flagOk, 'result on b').toBe(1);
  expect(one.markOk, 'mark on X').toBe(1);
  expect(one.toneX).toBe(await rgb(page, one.tone3));
  expect(one.untaken, 'the path not taken stays dashed').toBe(1);
  expect(one.crosses, 'with an ×').toBe(1);
  expect(one.items, 'items seen').toEqual(['X']);

  await go(2, 1);
  const two = await shown(page);
  expect(two.copy, 'the copy Z').toBe(1);
  expect(two.items, 'items seen').toEqual(['X', 'Z']);
  expect(two.note).toBe('arrived');

  await go(3, 0.9);
  expect((await shown(page)).lostCross, 'the × of the lost item').toBe(1);

  await page.evaluate(() => window.mermaidStepper.players[0]!.view('overview'));
  expect((await shown(page)).badges, 'step numbers in the overview').toEqual(['1', '2', '3']);
  expect(site.problems).toEqual([]);
});

test('when a step flags a node, the result shows on that node during that step only: the step after it shows its own result or none, and going back to the step shows it again', async ({ page, site }) => {
  const source = [
    'flowchart LR',
    '  a[Start] --> b[Check] --> c[Done]',
    '  %% @step one',
    '  %% @do flag b ok',
    '  %% @step two',
    '  %% @do flag c',
    '  %% @step three',
    '  %% @do focus a',
  ].join('\n');
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  /** The results seen on the diagram at a step (the end of it): the node and the result, as ok or ng. */
  const flagsAt = (step: number) => page.evaluate((s) => {
    window.mermaidStepper.players[0]!.goto(s, 1);
    return Array.from(document.querySelectorAll('#d1 .ms-flag')).filter((f) => window.__T.isSeen(f)).map((f) => [f.getAttribute('data-ms-flag'), f.classList.contains('ms-ok') ? 'ok' : f.classList.contains('ms-ng') ? 'ng' : '?']).sort();
  }, step);
  expect(await flagsAt(0), 'before the first step').toEqual([]);
  expect(await flagsAt(1), 'at the step that flags b').toEqual([['b', 'ok']]);
  expect(await flagsAt(2), 'the step after: b is not flagged any more, c is, with the result a flag has when none is given').toEqual([['c', 'ng']]);
  expect(await flagsAt(3), 'the step after that flags nothing').toEqual([]);
  expect(await flagsAt(1), 'going back to the first step').toEqual([['b', 'ok']]);
  expect(site.problems).toEqual([]);
});

test('when a step moves nothing along a line, its number in the overview is put at the bottom left corner of the box of the first part it lights, and a second such step on that part is put next to it', async ({ page, site }) => {
  const source = [
    'flowchart LR',
    '  a[Start] --> b[Check] --> c[Done]',
    '  %% @step one',
    '  %% @do focus c b',
    '  %% @step two',
    '  %% @do flag c ok',
    '  %% @step three',
    '  %% @do note b checking',
  ].join('\n');
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  const r = await page.evaluate(() => {
    window.mermaidStepper.players[0]!.view('overview');
    const badges = Object.fromEntries(Array.from(document.querySelectorAll('#d1 .ms-badge')).filter((b) => window.__T.isSeen(b)).map((b) => {
      const c = (b.querySelector('circle') as SVGCircleElement).getBoundingClientRect();
      return [b.textContent ?? '', { x: (c.left + c.right) / 2, y: (c.top + c.bottom) / 2 }];
    }));
    return { badges, nodes: window.__T.onScreen('#d1').nodes, pixel: 1 / window.__T.unitsPerPixel('#d1') };
  });
  expect(Object.keys(r.badges).sort()).toEqual(['1', '2', '3']);
  // The overlay puts a number 2 units in from the corner, and the next one on the same part 24 units to the right.
  const at = (node: string, nth: number) => ({ x: r.nodes[node]!.x0 + (2 + nth * 24) * r.pixel, y: r.nodes[node]!.y1 - 2 * r.pixel });
  for (const [badge, node, nth] of [['1', 'c', 0], ['2', 'c', 1], ['3', 'b', 0]] as const) {
    const want = at(node, nth);
    expect(Math.abs(r.badges[badge]!.x - want.x), `the number ${badge} across, against ${node}`).toBeLessThan(2);
    expect(Math.abs(r.badges[badge]!.y - want.y), `the number ${badge} down, against ${node}`).toBeLessThan(2);
  }
  expect(site.problems).toEqual([]);
});

test('when a state diagram starts and ends with [*], the label of each lit state keeps a contrast of at least 4.5:1 against its fill, and items take the tones for a light surface on a white page', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [ORDER], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  for (const step of [1, 2, 3]) {
    const r = await page.evaluate((k) => {
      window.mermaidStepper.players[0]!.goto(k, 1);
      // Colours are read back by painting them, whatever form the browser computes them in.
      const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
      const rgb = (c: string): number[] => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = '#000';
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
      };
      const lum = (c: number[]) => {
        const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const contrast = (a: number[], b: number[]) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };
      const lit = Array.from(document.querySelectorAll('#d1 g.node')).filter((n) => {
        const shape = n.querySelector('.label-container, rect, polygon, circle, path');
        return shape && getComputedStyle(shape).strokeWidth === '2.5px';
      });
      const states = lit.map((n) => {
        const shape = n.querySelector('.label-container, rect, polygon, circle, path') as Element;
        const label = n.querySelector('.nodeLabel') ?? n.querySelector('text');
        const ink = label ? (label.closest('foreignObject') ? getComputedStyle(label).color : getComputedStyle(label).fill) : '';
        return { id: n.id, text: label?.textContent ?? '', contrast: contrast(rgb(getComputedStyle(shape).fill), rgb(ink)) };
      });
      const item = document.querySelector('#d1 [data-ms-item="ord"] rect') as Element;
      return { states, item: rgb(getComputedStyle(item).fill), t1: rgb('#2c6cb0') };
    }, step);
    expect(r.states.length, `step ${step}: lit states`).toBeGreaterThan(0);
    for (const s of r.states) {
      if (s.text.trim() === '') continue;
      expect(s.contrast, `step ${step}: ${s.text}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(r.item, `step ${step}: the item's colour`).toEqual(r.t1);
  }
  expect(site.problems).toEqual([]);
});

test('when a path not taken has a label (the approval example), its × is drawn where it does not cover the label, at each step that chooses a path', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [APPROVAL], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  const steps = await page.evaluate((s) => window.mermaidStepper.parse(s).script!.steps.flatMap((st, i) => (st.events.some((e) => e.type === 'move' && e.not.length > 0) ? [i + 1] : [])), APPROVAL);
  expect(steps).toEqual([3, 7]);
  for (const step of steps) {
    const r = await page.evaluate((k) => {
      window.mermaidStepper.players[0]!.goto(k, 1);
      const rect = (el: Element) => { const b = el.getBoundingClientRect(); return { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom }; };
      const crosses = Array.from(document.querySelectorAll('#d1 .ms-x:not(.ms-bad)')).filter((x) => x.getAttribute('display') !== 'none').map(rect);
      const labels = Array.from(document.querySelectorAll('#d1 g.edgeLabel')).filter((l) => (l.textContent ?? '').trim() !== '').map((l) => ({ text: (l.textContent ?? '').trim(), ...rect(l) }));
      return { crosses, labels };
    }, step);
    expect(r.crosses, `step ${step}: one ×`).toHaveLength(1);
    expect(r.labels.length, `step ${step}: edge labels`).toBe(4);
    const x = r.crosses[0]!;
    for (const l of r.labels) {
      const covers = Math.min(x.x1, l.x1) > Math.max(x.x0, l.x0) && Math.min(x.y1, l.y1) > Math.max(x.y0, l.y0);
      expect(covers, `step ${step}: the × covers "${l.text}"`).toBe(false);
    }
  }
});

/** A script that lights the given nodes one step each. */
const lighting = (nodes: string[]) => nodes.flatMap((n, k) => [`  %% @step s${k + 1}`, `  %% @do I${k} at ${n}`]).join('\n');

/** Diagrams whose nodes have different fills: themes, class definitions and styles, with the nodes each step lights. */
const FILLS: [string, string][] = [
  ['nodes whose box Mermaid draws as a group of shapes (a stadium, a double circle, a flag, a document, a delay)', `flowchart LR\n  a([Stadium]) --> b(((Double))) --> c>Flag] --> d@{ shape: doc, label: "Document" } --> e@{ shape: delay, label: "Delay" }\n${lighting(['a', 'b', 'c', 'd', 'e'])}`],
  ['most nodes in a dark class and one plain node', `flowchart LR\n  a[One] --> b[Two] --> c[Three] --> d[Four] --> e[Plain]\n  classDef dark fill:#222,color:#fff\n  class a,b,c,d dark\n${lighting(['a', 'e'])}`],
  ['the dark theme, most nodes in a light class and one plain node', `%%{init: {'theme':'dark'}}%%\nflowchart LR\n  a[One] --> b[Two] --> c[Three] --> d[Plain]\n  classDef light fill:#f5f5f5,color:#111\n  class a,b,c light\n${lighting(['a', 'd'])}`],
  ['one node in a dark class', `flowchart LR\n  a[Plain] --> b[Dark node] --> c[Plain two] --> d[Plain three]\n  classDef dark fill:#222,color:#fff,stroke:#000\n  class b dark\n${lighting(['a', 'b', 'c'])}`],
  ['one node with a dark style', `flowchart LR\n  a[Plain] --> b[Styled] --> c[Plain two]\n  style b fill:#1d3557,color:#f1faee\n${lighting(['a', 'b'])}`],
  ['the dark theme', `%%{init: {'theme':'dark'}}%%\nflowchart LR\n  a[One] --> b[Two] --> c[Three]\n${lighting(['a', 'b', 'c'])}`],
  ['the dark theme and one node in a light class', `%%{init: {'theme':'dark'}}%%\nflowchart LR\n  a[One] --> b[Light] --> c[Three] --> d[Four]\n  classDef light fill:#fff7d6,color:#111\n  class b light\n${lighting(['a', 'b'])}`],
  ['the forest theme', `%%{init: {'theme':'forest'}}%%\nflowchart LR\n  a[One] --> b[Two] --> c[Three]\n${lighting(['a', 'b'])}`],
  ['the neutral theme', `%%{init: {'theme':'neutral'}}%%\nflowchart LR\n  a[One] --> b[Two] --> c[Three]\n${lighting(['a', 'b'])}`],
  ['the base theme with a dark primary colour', `%%{init: {'theme':'base', 'themeVariables': {'primaryColor':'#3b0764','primaryTextColor':'#ffffff','lineColor':'#a78bfa'}}}%%\nflowchart LR\n  a[One] --> b[Two] --> c[Three]\n${lighting(['a', 'b'])}`],
  ['the base theme with a mid primary colour', `%%{init: {'theme':'base', 'themeVariables': {'primaryColor':'#7c3aed','primaryTextColor':'#ffffff'}}}%%\nflowchart LR\n  a[One] --> b[Two] --> c[Three]\n${lighting(['a', 'b'])}`],
  ['a state diagram with a start, a choice, a fork, a note and a dark class', `stateDiagram-v2\n  [*] --> A\n  A --> B\n  state ch <<choice>>\n  B --> ch\n  ch --> C: yes\n  ch --> D: no\n  state fk <<fork>>\n  C --> fk\n  fk --> E\n  note right of A: a note here\n  classDef hot fill:#8b0000,color:white\n  class D hot\n${lighting(['A', 'B', 'C', 'D'])}`],
  ['a state diagram in the dark theme', `%%{init: {'theme':'dark'}}%%\nstateDiagram-v2\n  [*] --> A\n  A --> B\n  B --> [*]\n${lighting(['A', 'B'])}`],
];

for (const [name, source] of FILLS) {
  test(`when a step lights a node (${name}), the label of every lit node keeps a contrast of at least 4.5:1 against its fill, read from the colours the browser computes`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    const total = await page.evaluate(() => window.mermaidStepper.players[0]!.state.total);
    for (let step = 1; step <= total; step++) {
      const lit = await page.evaluate((k) => {
        window.mermaidStepper.players[0]!.goto(k, 1);
        // Colours are read back by painting them, whatever form the browser computes them in.
        const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
        const rgb = (c: string): number[] => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = '#000';
          ctx.fillStyle = c;
          ctx.fillRect(0, 0, 1, 1);
          return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
        };
        const lum = (c: number[]) => {
          const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const contrast = (a: number[], b: number[]) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };
        return Array.from(document.querySelectorAll('#d1 g.node')).flatMap((n) => {
          const shape = n.querySelector('.label-container, rect, polygon, circle, ellipse, path');
          if (!shape || getComputedStyle(shape).strokeWidth !== '2.5px') return [];
          const label = n.querySelector('.nodeLabel') ?? n.querySelector('text');
          const text = (label?.textContent ?? '').trim();
          if (!label || text === '') return [];
          const holder = label.querySelector('p') ?? label;
          const ink = holder.closest('foreignObject') ? getComputedStyle(holder).color : getComputedStyle(holder).fill;
          return [{ text, contrast: contrast(rgb(getComputedStyle(shape).fill), rgb(ink)) }];
        });
      }, step);
      expect(lit.length, `step ${step}: lit nodes with a label`).toBeGreaterThan(0);
      for (const n of lit) expect(n.contrast, `step ${step}: "${n.text}"`).toBeGreaterThanOrEqual(4.5);
    }
  });
}

test('when a step names nodes (a move, a result, a busy bar), exactly those nodes get the lit frame, a frame that is drawn with a size and not hidden, while it moves and when it has finished; before the first step none is lit', async ({ page, site }) => {
  const source = [
    'flowchart LR',
    '  a[One] --> b[Two] --> c[Three]',
    '  b --> d[Four]',
    '  %% @item X at=a',
    '  %% @step s1',
    '  %% @do X -> b',
    '  %% @step s2',
    '  %% @do X -> c',
    '  %% @do flag c ok',
    '  %% @step s3',
    '  %% @do X -> b not d',
    '  %% @step s4',
    '  %% @do busy d 1 working',
  ].join('\n');
  // The nodes each step names, by their labels.
  const NAMED: string[][] = [[], ['One', 'Two'], ['Two', 'Three'], ['Two', 'Three'], ['Four']];
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
  for (const [step, t] of [[0, 1], [1, 0.3], [1, 1], [2, 1], [3, 0.5], [3, 1], [4, 1]] as const) {
    const lit = await page.evaluate(([k, tt]) => {
      window.mermaidStepper.players[0]!.goto(k!, tt);
      return Array.from(document.querySelectorAll('#d1 g.node')).flatMap((n) => {
        const frame = n.querySelector('.label-container, rect, polygon, circle, ellipse, path');
        if (!frame || getComputedStyle(frame).strokeWidth !== '2.5px') return [];
        return [{ label: (n.querySelector('.nodeLabel, text')?.textContent ?? '').trim(), seen: window.__T.isSeen(frame) }];
      });
    }, [step, t]);
    expect(lit.map((n) => n.label).sort(), `step ${step} at ${t}: lit nodes`).toEqual([...(NAMED[step] ?? [])].sort());
    expect(lit.every((n) => n.seen), `step ${step} at ${t}: every lit frame is drawn and seen`).toBe(true);
  }
  expect(site.problems).toEqual([]);
});

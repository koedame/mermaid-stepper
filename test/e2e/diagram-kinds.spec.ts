import { test, expect, waitForDone, waitForProcessed } from './support/fixtures';
import { scriptPage } from './support/pages';
import { KIND_EXAMPLES, kindExample, withLines, withOptions, withoutScript } from './support/examples';
import { KINDS_FROM_12 } from './support/plain-draw';

/** The Mermaid series a project tests, from its alias (mermaid-11-min is 11). */
const seriesOf = (alias: string) => Number(/^mermaid-(\d+)/.exec(alias)?.[1]);

/** Opens one diagram drawn by `mermaid.run()`, with the test helpers. */
const RUN = 'mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });';

for (const k of KIND_EXAMPLES) {
  const source = kindExample(k.file);

  test(`when the ${k.name} example is drawn, it is animated with no mistakes, or, by a Mermaid without that kind, left as Mermaid drew it with one unsupported-diagram mistake`, async ({ page, site, mermaid }) => {
    await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: RUN }));
    await waitForDone(page);
    if (seriesOf(mermaid) < k.since) {
      await waitForProcessed(page);
      const shown = await page.evaluate(() => window.__T.shownErrors('d1'));
      expect(shown.map((e) => [e.kind, e.line])).toEqual([['unsupported-diagram', null]]);
      expect(shown[0]!.text).toContain(`"${k.file}-beta" needs Mermaid 12.0 or later`);
      expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
      return;
    }
    const r = await page.evaluate(() => {
      const p = window.mermaidStepper.players[0];
      return { errors: p ? p.errors : null, read: window.__T.ids('#d1', true), controls: document.querySelectorAll('#d1 [data-ms-part="next"]').length };
    });
    expect(r.errors).toEqual([]);
    expect(r.controls).toBe(1);
    expect(r.read.nodes).toEqual([...k.nodes].sort());
    expect(r.read.edges).toEqual([...k.edges].sort());
  });

  test(`when each step of the ${k.name} example is shown at progress 0.5, every item moving between two nodes follows a line between them, within 30 of it, measured on screen once its resting offset is taken away`, async ({ page, site, mermaid }) => {
    test.info().annotations.push({ type: 'kind', description: k.name });
    await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: RUN }));
    await waitForDone(page);
    if (seriesOf(mermaid) < k.since) {
      expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
      return;
    }
    const measured = await page.evaluate(() => {
      type P = [number, number];
      const T = window.__T;
      const p = window.mermaidStepper.players[0]!;
      const svg = document.querySelector('#d1 svg') as SVGSVGElement;
      const centre = (r: { x0: number; y0: number; x1: number; y1: number }): P => [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
      const toScreen = (q: P): P => {
        const m = svg.getScreenCTM()!;
        return [m.a * q[0] + m.c * q[1] + m.e, m.b * q[0] + m.d * q[1] + m.f];
      };
      const out: { step: number; item: string; from: string; to: string; distance: number }[] = [];
      for (let step = 1; step <= p.state.total; step++) {
        p.goto(step, 0);
        const before = T.onScreen('#d1');
        const from = T.itemNodes('#d1');
        p.goto(step, 1);
        const after = T.onScreen('#d1');
        const to = T.itemNodes('#d1');
        p.goto(step, 0.5);
        const middle = T.onScreen('#d1');
        for (const [item, a] of Object.entries(from)) {
          const b = to[item];
          if (!b || a === b || !before.items[item] || !after.items[item] || !middle.items[item]) continue;
          const edge = T.edges('#d1').find((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a));
          // Every way an example sends an item has a line to follow.
          if (!edge) {
            out.push({ step, item, from: a, to: b, distance: Infinity });
            continue;
          }
          const points = (edge.from === a ? edge.points : edge.points.slice().reverse()).map(toScreen);
          const line: P[] = [centre(before.nodes[a]!), ...points, centre(after.nodes[b]!)];
          const o0 = [centre(before.items[item]!)[0] - line[0]![0], centre(before.items[item]!)[1] - line[0]![1]];
          const o1 = [centre(after.items[item]!)[0] - line[line.length - 1]![0], centre(after.items[item]!)[1] - line[line.length - 1]![1]];
          const [mx, my] = centre(middle.items[item]!);
          let best = Infinity;
          for (let u = 0; u <= 1.0001; u += 0.05) {
            best = Math.min(best, T.distanceToPolyline([mx - (o0[0]! + (o1[0]! - o0[0]!) * u), my - (o0[1]! + (o1[1]! - o0[1]!) * u)], line));
          }
          out.push({ step, item, from: a, to: b, distance: best });
        }
      }
      return out;
    });
    expect(measured.length, 'moves along a line').toBeGreaterThan(0);
    for (const m of measured) expect(m.distance, `step ${m.step}: ${m.item} from ${m.from} to ${m.to}`).toBeLessThanOrEqual(30);
  });

  test(`when each step of the ${k.name} example has finished, no item covers a node, the text on a line or a title, and no item covers another`, async ({ page, site, mermaid }) => {
    await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: RUN }));
    await waitForDone(page);
    if (seriesOf(mermaid) < k.since) {
      expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
      return;
    }
    const seen = await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      const rect = (el: Element) => { const b = el.getBoundingClientRect(); return { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom }; };
      const texts = Array.from(document.querySelectorAll('#d1 g.edgeLabel, #d1 g.edgeTerminals, #d1 g.cluster-label'))
        .filter((l) => (l.textContent ?? '').trim() !== '' && l.getBoundingClientRect().width > 0)
        .map((l) => ({ text: (l.textContent ?? '').trim(), ...rect(l) }));
      const steps = [];
      for (let step = 0; step <= p.state.total; step++) {
        p.goto(step, 1);
        steps.push(window.__T.onScreen('#d1'));
      }
      return { texts, steps };
    });
    const overlap = (a: { x0: number; y0: number; x1: number; y1: number }, b: typeof a) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    let items = 0;
    seen.steps.forEach((s, step) => {
      for (const [id, box] of Object.entries(s.items)) {
        items++;
        for (const [node, nodeBox] of Object.entries(s.nodes)) expect(overlap(box, nodeBox), `step ${step}: ${id} covers ${node}`).toBe(0);
        for (const t of seen.texts) expect(overlap(box, t), `step ${step}: ${id} covers "${t.text}"`).toBe(0);
        for (const [other, otherBox] of Object.entries(s.items)) if (other !== id) expect(overlap(box, otherBox), `step ${step}: ${id} covers ${other}`).toBe(0);
      }
    });
    expect(items, 'items seen').toBeGreaterThan(0);
  });

  test(`when an item of the ${k.name} example moves from one node to another, both nodes are lit with an outline that is drawn and seen`, async ({ page, site, mermaid }) => {
    await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: RUN }));
    await waitForDone(page);
    if (seriesOf(mermaid) < k.since) {
      expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
      return;
    }
    const checked = await page.evaluate(() => {
      const T = window.__T;
      const p = window.mermaidStepper.players[0]!;
      const map = T.readDiagram(document.querySelector('#d1 svg') as SVGSVGElement)!;
      const lit = (node: string) => Array.from(map.nodes.get(node)!.element.querySelectorAll('rect, polygon, circle, ellipse, path'))
        .some((s) => !s.closest('g.label, foreignObject') && getComputedStyle(s).strokeWidth === '2.5px' && T.isSeen(s));
      const out: { step: number; node: string; lit: boolean }[] = [];
      for (let step = 1; step <= p.state.total; step++) {
        p.goto(step, 0);
        const from = T.itemNodes('#d1');
        p.goto(step, 1);
        const to = T.itemNodes('#d1');
        for (const [item, a] of Object.entries(from)) {
          const b = to[item];
          if (!b || a === b) continue;
          for (const node of [a, b]) out.push({ step, node, lit: lit(node) });
        }
      }
      return out;
    });
    expect(checked.length, 'moves').toBeGreaterThan(0);
    for (const c of checked) expect(c.lit, `step ${c.step}: ${c.node} is lit`).toBe(true);
  });

  test(`when a step of the ${k.name} example lights nodes, every text in a lit node keeps a contrast of at least 4.5:1 against what is drawn behind it, read from the colours the browser computes`, async ({ page, site, mermaid }) => {
    await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: RUN }));
    await waitForDone(page);
    if (seriesOf(mermaid) < k.since) {
      expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
      return;
    }
    const lit = await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      // Colours are read back by painting them, whatever form the browser computes them in.
      const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
      const rgba = (c: string): number[] => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = 'rgba(0, 0, 0, 0)';
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data);
      };
      const lum = (c: number[]) => {
        const [r, g, b] = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const contrast = (a: number[], b: number[]) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };
      const out: { step: number; node: string; text: string; contrast: number }[] = [];
      for (let step = 1; step <= p.state.total; step++) {
        p.goto(step, 1);
        for (const n of Array.from(document.querySelectorAll('#d1 g.node'))) {
          const shapes = Array.from(n.querySelectorAll('rect, polygon, circle, ellipse, path')).filter((s) => !s.closest('g.label, foreignObject'));
          if (!shapes.some((s) => getComputedStyle(s).strokeWidth === '2.5px')) continue;
          const holders = [...Array.from(n.querySelectorAll('foreignObject p, foreignObject span.nodeLabel')).filter((e) => !e.querySelector('p')), ...Array.from(n.querySelectorAll('text'))];
          for (const holder of holders) {
            const text = (holder.textContent ?? '').trim();
            if (text === '') continue;
            const box = holder.getBoundingClientRect();
            const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
            // What is drawn right behind the text: the last opaque shape of the node under its middle, or the page.
            const behind = shapes.filter((s) => {
              const b = s.getBoundingClientRect();
              return b.width > 2 && b.height > 2 && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom && getComputedStyle(s).opacity !== '0' && (rgba(getComputedStyle(s).fill)[3] ?? 0) > 128;
            }).pop();
            const ground = behind ? rgba(getComputedStyle(behind).fill) : [255, 255, 255, 255];
            const ink = holder.closest('foreignObject') ? getComputedStyle(holder).color : getComputedStyle(holder).fill;
            out.push({ step, node: n.id, text, contrast: contrast(rgba(ink), ground) });
          }
        }
      }
      return out;
    });
    expect(lit.length, 'texts in lit nodes').toBeGreaterThan(0);
    for (const t of lit) expect(t.contrast, `step ${t.step}: "${t.text}" in ${t.node}`).toBeGreaterThanOrEqual(4.5);
  });

  test(`when Mermaid alone draws the ${k.name} example and the same source without its script lines, each on a fresh page, the two drawings are the same`, async ({ page, site, mermaid }) => {
    // Mermaid numbers class nodes across drawings, and draws some outlines with random curves unless it is given a seed.
    const draw = async (text: string) => {
      await site.open(scriptPage({
        diagrams: [],
        addOn: 'none',
        init: { startOnLoad: false, deterministicIds: true, handDrawnSeed: 1 },
        script: `mermaid.render('same', ${JSON.stringify(text)}).then((r) => { window.drawn = r.svg; }, (e) => { window.drawn = 'failed: ' + String(e && e.message); }).then(() => { window.done = true; });`,
      }));
      await waitForDone(page);
      return page.evaluate(() => window.drawn as string);
    };
    const withScript = await draw(source);
    const without = await draw(withoutScript(source));
    expect(withScript.length).toBeGreaterThan(0);
    // Two failures are the same only where the list says that this Mermaid cannot draw the example.
    expect(without.startsWith('failed'), without.slice(0, 200)).toBe(seriesOf(mermaid) < 12 && KINDS_FROM_12.includes(k.file));
    expect(withScript).toBe(without);
  });

  test(`when the ${k.name} example names a node its drawing does not have, that event is listed as unknown-node and ignored, and the diagram is still animated`, async ({ page, site, mermaid }) => {
    const broken = withLines(source, '  %% @step Nowhere', '  %% @do Z at nowhere');
    await site.open(scriptPage({ diagrams: [broken], harness: true, init: { startOnLoad: false }, script: RUN }));
    await waitForDone(page);
    if (seriesOf(mermaid) < k.since) {
      expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['unsupported-diagram']);
      return;
    }
    const r = await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      p.goto(p.state.total, 1);
      return { errors: p.errors.map((e) => [e.kind, e.line]), z: window.__T.items('#d1')['Z']?.visible ?? false };
    });
    expect(r.errors).toEqual([['unknown-node', broken.split('\n').length]]);
    expect(r.z).toBe(false);
  });

  test(`when the ${k.name} example writes "spacing wide", Mermaid draws the nodes its lines join further apart, and it is still animated with no mistakes`, async ({ page, site, mermaid }) => {
    await site.open(scriptPage({ diagrams: [source, withOptions(source, 'spacing wide')], harness: true, init: { startOnLoad: false }, script: RUN }));
    await waitForDone(page);
    if (seriesOf(mermaid) < k.since) {
      expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
      return;
    }
    const r = await page.evaluate(() => {
      // How far apart the nodes that a line joins are, added up over the lines.
      const gaps = (id: string) => {
        const boxes = window.__T.nodes(id);
        return window.__T.edges(id).reduce((sum, e) => {
          const a = boxes[e.from]!;
          const b = boxes[e.to]!;
          return sum + Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));
        }, 0);
      };
      return { plain: gaps('#d1'), wide: gaps('#d2'), errors: window.mermaidStepper.players.map((p) => p.errors) };
    });
    expect(r.errors).toEqual([[], []]);
    expect(r.wide).toBeGreaterThan(r.plain);
  });
}

test('when an agentflow starts with "agentflow" (without "-beta"), Mermaid 12.4 animates it, and an older Mermaid lists one unsupported-diagram mistake that names the release it needs', async ({ page, site, mermaid }) => {
  const source = kindExample('agentflow').replace(/^agentflow-beta TB/, 'agentflow TB');
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: RUN }));
  await waitForDone(page);
  await waitForProcessed(page);
  if (mermaid === 'mermaid-12') {
    expect(await page.evaluate(() => window.mermaidStepper.players[0]?.errors ?? null)).toEqual([]);
    return;
  }
  const shown = await page.evaluate(() => window.__T.shownErrors('d1'));
  expect(shown.map((e) => [e.kind, e.text])).toEqual([['unsupported-diagram', 'This Mermaid does not know "agentflow" diagrams, so it could not draw this one ("agentflow" needs Mermaid 12.4 or later)']]);
});

test('when a use case diagram is drawn from a string by a Mermaid that does not know it, the console names the release it needs', async ({ page, site, mermaid }) => {
  await site.open(scriptPage({ diagrams: [], harness: true, init: { startOnLoad: false }, script: `mermaid.render('uc', ${JSON.stringify(kindExample('usecase'))}).then(() => { window.drawn = 'drawn'; }, () => { window.drawn = 'failed'; }).then(() => { window.done = true; });` }));
  await waitForDone(page);
  const drawn = await page.evaluate(() => window.drawn);
  if (seriesOf(mermaid) >= 12) {
    expect(drawn).toBe('drawn');
    return;
  }
  expect(drawn).toBe('failed');
  site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: Mermaid could not draw the diagram "uc"\. This Mermaid does not know "usecase-beta" diagrams, so it could not draw this one \("usecase-beta" needs Mermaid 12\.0 or later\)\.$/)]);
});

/** Diagrams whose relations end in marks of their notation, with an item that goes along one relation. */
const NOTATION: [string, string][] = [
  ['a class diagram (an inheritance triangle, against the way the relation is drawn)', 'classDiagram\n  direction LR\n  Animal <|-- Dog\n  Animal *-- Leg\n  %% @item x at=Dog\n  %% @step s\n  %% @do x -> Animal'],
  ['an ER diagram (a bar and a crow\'s foot with a circle)', 'erDiagram\n  direction LR\n  CUSTOMER ||--o{ ORDER : places\n  %% @item x at=CUSTOMER\n  %% @step s\n  %% @do x -> ORDER'],
];

for (const [name, source] of NOTATION) {
  test(`when an item goes one way along a relation of ${name}, the lit relation keeps its own end marks: copies of them, as hollow as the originals, at the size they were drawn`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: RUN }));
    await waitForDone(page);
    const ends = await page.evaluate(() => {
      const paths = Array.from(document.querySelectorAll<SVGPathElement>('#d1 .edgePaths path, #d1 path[data-edge="true"]'));
      // The width each line was drawn with, before any is lit.
      window.mermaidStepper.players[0]!.goto(0, 1);
      const drawn = new Map(paths.map((p) => [p, parseFloat(getComputedStyle(p).strokeWidth) || 1]));
      window.mermaidStepper.players[0]!.goto(1, 1);
      const lit = paths.filter((p) => getComputedStyle(p).strokeWidth === '2.5px');
      const width = (m: SVGMarkerElement, attr: string) => Number(m.getAttribute(attr)) || 3;
      return lit.flatMap((path) => (['start', 'end'] as const).flatMap((end) => {
        const original = /#([^)"']+)/.exec(path.getAttribute(`marker-${end}`) ?? '')?.[1];
        if (!original) return [];
        const shown = /#([^)"']+)/.exec(getComputedStyle(path).getPropertyValue(`marker-${end}`))?.[1] ?? 'none';
        const from = document.getElementById(original) as unknown as SVGMarkerElement;
        const copy = document.getElementById(shown) as unknown as SVGMarkerElement | null;
        const fills = (m: Element | null) => Array.from(m?.querySelectorAll('path, circle, polygon') ?? []).map((c) => getComputedStyle(c).fill);
        const lineWidth = from.getAttribute('markerUnits') === 'userSpaceOnUse' ? 1 : drawn.get(path) ?? 1;
        return [{
          end,
          original,
          shown,
          copyOf: shown.startsWith(`${original}-ms`),
          fills: { original: fills(from), copy: fills(copy) },
          size: copy ? { units: copy.getAttribute('markerUnits'), wide: width(copy, 'markerWidth'), expected: width(from, 'markerWidth') * lineWidth } : null,
        }];
      }));
    });
    expect(ends.length, 'end marks on the lit relation').toBeGreaterThan(0);
    for (const e of ends) {
      expect(e.copyOf, `${e.end}: ${e.shown} is a copy of ${e.original}`).toBe(true);
      // A part filled in the colour of the line takes the tone; a hollow part keeps its own fill.
      e.fills.original.forEach((fill, k) => {
        if (/none|rgba\(0, 0, 0, 0\)|rgb\(255, 255, 255\)/.test(fill)) expect(e.fills.copy[k], `${e.end}: part ${k} stays hollow`).toBe(fill);
      });
      expect(e.size?.units, `${e.end}: units`).toBe('userSpaceOnUse');
      expect(e.size?.wide, `${e.end}: width`).toBeCloseTo(e.size?.expected ?? NaN, 3);
    }
  });
}

test('when a step lights a use case actor, its stick figure is outlined in the tone made for a light diagram', async ({ page, site, mermaid }) => {
  await site.open(scriptPage({ diagrams: [kindExample('usecase')], harness: true, init: { startOnLoad: false }, script: RUN }));
  await waitForDone(page);
  if (seriesOf(mermaid) < 12) {
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
    return;
  }
  const stroke = await page.evaluate(() => {
    window.mermaidStepper.players[0]!.goto(3, 1);
    const map = window.__T.readDiagram(document.querySelector('#d1 svg') as SVGSVGElement)!;
    const stick = map.nodes.get('clerk')!.element.querySelector('.usecase-actor-stick')!;
    return { width: getComputedStyle(stick).strokeWidth, colour: getComputedStyle(stick).stroke };
  });
  expect(stroke).toEqual({ width: '2.5px', colour: 'rgb(44, 108, 176)' });
});

test('when a class diagram has multiplicities at the ends of a relation, they are read as text that items keep clear of, with the relation\'s label', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: ['classDiagram\n  direction LR\n  Order "1" --> "*" Line : holds\n  %% @step s\n  %% @do x at Order'], harness: true, init: { startOnLoad: false }, script: RUN }));
  await waitForDone(page);
  const texts = await page.evaluate(() => window.__T.readDiagram(document.querySelector('#d1 svg') as SVGSVGElement)!.labels.length);
  expect(texts).toBe(3);
});

/** A drawing made by hand in the shape Mermaid draws a kind: two nodes and an edge (with an id in the form of a block diagram's), and inside a label, SVG that looks like nodes and an edge. */
const FORGED: { kind: Parameters<typeof window.__T.idsAs>[1]; node: (id: string, k: number) => string }[] = [
  { kind: 'classDiagram', node: (id, k) => `hand-classId-${id}-${k}` },
  { kind: 'erDiagram', node: (id, k) => `hand-entity-${id}-${k}` },
  { kind: 'requirementDiagram', node: (id) => `hand-${id}` },
  { kind: 'block', node: (id) => `hand-${id}` },
  { kind: 'swimlane', node: (id, k) => `hand-flowchart-${id}-${k}` },
  { kind: 'usecase', node: (id) => `hand-usecase-${id}` },
  { kind: 'agentflow', node: (id, k) => `hand-agentflow-${id}-${k}` },
];

for (const f of FORGED) {
  test(`when a label of a ${f.kind} drawing holds SVG that looks like its nodes and an edge, only the nodes and the edge Mermaid drew are read`, async ({ page, site }) => {
    const g = (id: string, k: number, x: number) => `<g class="node" id="${f.node(id, k)}"><rect x="${x}" y="40" width="60" height="30"></rect></g>`;
    const fake = `<svg><g class="node" id="${f.node('Fake1', 2)}"><rect x="0" y="0" width="20" height="20"></rect></g><g class="node" id="${f.node('Fake2', 3)}"><rect x="40" y="0" width="20" height="20"></rect></g><path data-edge="true" d="M20,10 L40,10"></path></svg>`;
    const drawing = `<div id="d1"><svg id="hand" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="400" height="200">
      <g class="block">${g('a', 0, 20)}${g('b', 1, 220)}<path id="hand-1-a-b" data-edge="true" d="M80,55 L220,55"></path></g>
      <foreignObject x="20" y="100" width="200" height="60"><div xmlns="http://www.w3.org/1999/xhtml">${fake}</div></foreignObject>
    </svg></div>`;
    await site.open(scriptPage({ diagrams: [], harness: true, before: drawing, init: { startOnLoad: false } }));
    expect(await page.evaluate((kind) => window.__T.idsAs('#d1', kind), f.kind)).toEqual({ nodes: ['a', 'b'], edges: ['a|b'] });
  });
}

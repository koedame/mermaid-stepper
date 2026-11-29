import type { Page } from '@playwright/test';
import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { kindExample, withoutScript } from './support/examples';
import type { PartSeen, TextShown } from './support/harness';

/*
 * The examples of the kinds with trees, maps and shapes of their own, played: what is hidden and
 * what is lit at each step, how items follow the lines between parts, how parts are named, and
 * that Mermaid's own drawing is the same with and without the script, and again once the player
 * is destroyed.
 */

const EXAMPLES = ['mindmap', 'treeview', 'ishikawa', 'architecture', 'c4', 'eventmodeling', 'wardley'] as const;
const RUN = 'mermaid.run().then(() => { window.done = true; }, (e) => { window.failure = String(e); window.done = true; });';

const open = async (page: Page, site: { open(html: string): Promise<void> }, source: string, addOn: AddOn = 'sync') => {
  await site.open(scriptPage({ diagrams: [source], addOn, harness: true, init: { startOnLoad: false, deterministicIds: true, handDrawnSeed: 1 }, script: RUN }));
  await waitForDone(page);
};
const seen = (page: Page) => page.evaluate(() => window.__T.partsSeen('#d1'));
const at = (page: Page, step: number, t = 1) => page.evaluate(([s, p]) => window.mermaidStepper.players[0]!.goto(s!, p), [step, t]);
const keys = (parts: Record<string, PartSeen>, test: (p: PartSeen) => boolean) => Object.values(parts).filter(test).map((p) => p.key).sort();
const errors = (page: Page) => page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line, e.text]));
/** The texts the page shows (whether each can be seen, as Mermaid drew it and as styled now), and those shown in one way. */
const texts = (page: Page) => page.evaluate(() => window.__T.drawnTexts('#d1'));
const textsShown = (page: Page, how: TextShown) => page.evaluate((h) => window.__T.textsShown('#d1', h), how);
/** The texts of some parts, by their role and number. */
const textsOf = (parts: Record<string, PartSeen>, list: string[]) => list.map((k) => parts[k]?.text).filter((t): t is string => !!t).sort();
/**
 * What can be seen of the parts of a drawing, by the page: the names of the parts hidden must be
 * hidden texts, and no other part's name may be; every text is hidden or shown, none half way.
 */
async function expectHidden(page: Page, parts: Record<string, PartSeen>, hidden: string[], what: string): Promise<void> {
  const drawn = await texts(page);
  // A name that a hidden part and a shown part both have is left out (the page shows it half).
  const hiddenNames = textsOf(parts, hidden);
  const shownNames = textsOf(parts, Object.keys(parts).filter((k) => !hidden.includes(k)));
  expect(hiddenNames.filter((t) => !shownNames.includes(t) && drawn[t] !== 'hidden'), `${what}: names of hidden parts that are not hidden`).toEqual([]);
  expect(shownNames.filter((t) => !hiddenNames.includes(t) && drawn[t] !== 'shown'), `${what}: names of the other parts that are not shown`).toEqual([]);
  expect(Object.entries(drawn).filter(([t, s]) => s !== 'hidden' && s !== 'shown' && !(hiddenNames.includes(t) && shownNames.includes(t))), `${what}: texts neither hidden nor shown`).toEqual([]);
}


/** For each example: the parts that are hidden, and those outlined, after each step. */
const STEPS: Record<(typeof EXAMPLES)[number], { hidden: string[]; outlined: string[] }[]> = {
  mindmap: [
    { hidden: ['node:10', 'node:2', 'node:3', 'node:4', 'node:5', 'node:6', 'node:7', 'node:8', 'node:9'], outlined: [] },
    { hidden: ['node:10', 'node:5', 'node:6', 'node:7', 'node:8', 'node:9'], outlined: ['node:2', 'node:3', 'node:4'] },
    { hidden: ['node:10', 'node:8', 'node:9'], outlined: ['node:5', 'node:6', 'node:7'] },
    { hidden: [], outlined: ['node:10', 'node:8', 'node:9'] },
    { hidden: [], outlined: ['node:10'] },
  ],
  treeview: [
    { hidden: ['entry:5', 'entry:6', 'entry:7'], outlined: [] },
    { hidden: ['entry:5', 'entry:6', 'entry:7'], outlined: ['entry:4'] },
    { hidden: ['entry:6', 'entry:7'], outlined: ['entry:5'] },
    { hidden: [], outlined: ['entry:4', 'entry:6', 'entry:7'] },
    { hidden: ['entry:4'], outlined: [] },
  ],
  ishikawa: [
    { hidden: ['cause:2', 'cause:3', 'cause:5', 'cause:7'], outlined: [] },
    { hidden: ['cause:5', 'cause:7'], outlined: ['cause:2', 'cause:3'] },
    { hidden: ['cause:5'], outlined: ['cause:7'] },
    { hidden: [], outlined: ['cause:5'] },
    { hidden: [], outlined: ['cause:5'] },
  ],
  architecture: [
    { hidden: ['service:4'], outlined: [] },
    { hidden: ['service:4'], outlined: ['service:1', 'service:2'] },
    { hidden: ['service:4'], outlined: ['service:2', 'service:3'] },
    { hidden: [], outlined: ['service:3', 'service:4'] },
    { hidden: [], outlined: ['service:1', 'service:2'] },
    { hidden: [], outlined: ['service:2', 'service:4'] },
  ],
  c4: [
    { hidden: ['element:5', 'relation:4'], outlined: [] },
    { hidden: ['element:5', 'relation:4'], outlined: ['element:1', 'element:2'] },
    { hidden: ['element:5', 'relation:4'], outlined: ['element:2', 'element:3'] },
    { hidden: ['element:5', 'relation:4'], outlined: ['element:3', 'element:4', 'relation:3'] },
    { hidden: [], outlined: ['element:3', 'element:5'] },
  ],
  eventmodeling: [
    { hidden: ['frame:2', 'frame:3', 'frame:4', 'frame:5'], outlined: [] },
    { hidden: ['frame:2', 'frame:3', 'frame:4', 'frame:5'], outlined: ['frame:1'] },
    { hidden: ['frame:3', 'frame:4', 'frame:5'], outlined: ['frame:1', 'frame:2'] },
    { hidden: ['frame:4', 'frame:5'], outlined: ['frame:2', 'frame:3'] },
    { hidden: ['frame:5'], outlined: ['frame:3', 'frame:4'] },
    { hidden: [], outlined: ['frame:4', 'frame:5'] },
  ],
  wardley: [
    { hidden: [], outlined: [] },
    { hidden: [], outlined: ['anchor:1', 'component:1'] },
    { hidden: [], outlined: ['component:1', 'component:3'] },
    { hidden: [], outlined: ['component:3', 'component:4'] },
    { hidden: [], outlined: ['component:4'] },
  ],
};

/** The front matter that draws a diagram with the hand-drawn look (Mermaid draws mindmaps, Ishikawa diagrams and, from 11.17, C4 diagrams with it; the other kinds here the same). */
const HAND_DRAWN = '---\nconfig:\n  look: handDrawn\n---\n';

for (const [name, steps] of Object.entries(STEPS)) for (const handDrawn of [false, true]) {
  test(`when the ${name} example is shown step by step${handDrawn ? ' with the hand-drawn look' : ''}, the parts it hides cannot be seen, the parts it lights are outlined inside the drawing around their own shapes, and the rest can be seen`, async ({ page, site }) => {
    await open(page, site, `${handDrawn ? HAND_DRAWN : ''}${kindExample(name)}`);
    expect(await errors(page)).toEqual([]);
    for (const [step, want] of steps.entries()) {
      await at(page, step);
      const parts = await seen(page);
      // The texts of the parts it hides are hidden, and those of the other parts shown, as the page shows them.
      await expectHidden(page, parts, want.hidden, `step ${step}`);
      // The shapes without text (boxes, lines) are hidden and shown with the texts they go with.
      expect(await page.evaluate(() => window.__T.shapesApart('#d1')), `step ${step}: shapes`).toEqual([]);
      expect(keys(parts, (p) => p.outlined), `step ${step}: outlined`).toEqual(want.outlined);
      expect(await page.evaluate(() => document.querySelectorAll('#d1 .ms-outline:not([display="none"])').length), `step ${step}: outlines drawn`).toBe(want.outlined.length);
      // An outline copies the border of a hand-drawn shape, not the strokes of its hatching: such a
      // shape is a <g> of two paths, the hatching and then the border.
      const hatching = await page.evaluate(() => {
        const svg = document.querySelector('#d1 svg') as SVGSVGElement;
        const own = Array.from(svg.querySelectorAll('path')).filter((e) => !e.closest('.ms-overlay'));
        return Array.from(svg.querySelectorAll('.ms-overlay .ms-outline:not([display="none"]) path.ms-trace')).filter((copy) => {
          const drawn = own.find((e) => e.getAttribute('d') === copy.getAttribute('d'));
          const kids = drawn?.parentElement ? Array.from(drawn.parentElement.children) : [];
          return !!drawn && kids.length === 2 && kids.every((c) => c.localName === 'path') && kids[0] === drawn;
        }).length;
      });
      expect(hatching, `step ${step}: outlines that copy a hatching`).toBe(0);
      for (const p of Object.values(parts).filter((x) => x.outlined)) {
        const o = p.outline!;
        expect(p.inside, `step ${step}: ${p.key} is inside the drawing`).toBe(true);
        // The outline is drawn around the part's own shapes (a relation's line, without its label).
        expect((o.x0 <= p.box.x0 + 3 && o.y0 <= p.box.y0 + 3 && o.x1 >= p.box.x1 - 3 && o.y1 >= p.box.y1 - 3) || p.role === 'relation', `step ${step}: ${p.key} outline holds its shape`).toBe(true);
        expect(Math.max(p.box.x0 - o.x0, p.box.y0 - o.y0, o.x1 - p.box.x1, o.y1 - p.box.y1), `step ${step}: ${p.key} outline is close to its shape`).toBeLessThan(12);
      }
    }
    await page.evaluate(() => window.mermaidStepper.players[0]!.view('mermaid'));
    expect(Object.entries(await texts(page)).filter(([, s]) => s !== 'shown'), 'Mermaid view').toEqual([]);
  });
}

test('when a part is hidden, every element drawn for it is visibility: hidden, with all that is in it, and the lines that end at it are hidden too', async ({ page, site }) => {
  await open(page, site, kindExample('architecture'));
  await at(page, 0);
  const r = await page.evaluate(() => {
    const svg = document.querySelector('#d1 svg') as SVGSVGElement;
    const cache = svg.querySelector('[id$="-service-cache"]') as SVGGElement;
    const edges = Array.from(svg.querySelectorAll('g.architecture-edges path.edge'));
    return {
      cache: [getComputedStyle(cache).visibility, Array.from(cache.querySelectorAll('*')).every((e) => getComputedStyle(e).visibility === 'hidden')],
      edges: edges.map((e) => [e.id.replace(/^.*-L_/, ''), getComputedStyle(e).visibility, ...Array.from(e.parentElement!.querySelectorAll('polygon')).map((a) => getComputedStyle(a).visibility)]),
    };
  });
  expect(r.cache).toEqual(['hidden', true]);
  expect(r.edges).toEqual([['web_api_0', 'visible', 'visible'], ['api_db_0', 'visible', 'visible'], ['api_cache_0', 'hidden', 'hidden']]);
  expect(await textsShown(page, 'hidden')).toEqual(['Cache']);
});

test('when a mindmap node is hidden, its branch and every node under it are hidden; shown again, the nodes under it that were not hidden on their own come back', async ({ page, site }) => {
  const source = withoutScript(kindExample('mindmap')).trimEnd() + '\n  %% @step Hide\n  %% @do hide plan\n  %% @step Show\n  %% @do show plan';
  await open(page, site, source);
  expect(await errors(page)).toEqual([]);
  await at(page, 1);
  expect(await textsShown(page, 'hidden')).toEqual(['Guests', 'Planning', 'Topics']);
  // The branches to Planning, Topics and Guests (edge_0_4, edge_4_5, edge_4_6), and no other.
  const branches = () => page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg g.edgePaths > path[data-id]')).map((e) => [e.getAttribute('data-id'), getComputedStyle(e).visibility]));
  expect((await branches()).filter(([, v]) => v === 'hidden').map(([id]) => id).sort()).toEqual(['edge_0_4', 'edge_4_5', 'edge_4_6']);
  await at(page, 2);
  expect(await textsShown(page, 'hidden')).toEqual([]);
  expect((await branches()).every(([, v]) => v === 'visible')).toBe(true);
});

test('when a C4 relation is named by its number, it is hidden and shown alone, and hiding an element hides the relations that end at it', async ({ page, site }) => {
  const source = withoutScript(kindExample('c4')).trimEnd() + '\n  %% @hide #2\n  %% @step Show\n  %% @do show #2\n  %% @step Hide\n  %% @do hide db';
  await open(page, site, source);
  expect(await errors(page)).toEqual([]);
  // The line of each relation, in the order drawn (#1 to #4): those of the <g> that holds only lines, paths and texts.
  const lines = () => page.evaluate(() => {
    const g = Array.from(document.querySelectorAll('#d1 svg > g')).find((x) => x.querySelector(':scope > line') && Array.from(x.children).every((c) => ['line', 'path', 'text'].includes(c.localName)));
    return g ? Array.from(g.children).filter((c) => c.localName !== 'text').map((c) => getComputedStyle(c).visibility) : [];
  });
  await at(page, 0);
  expect((await textsShown(page, 'hidden')).filter((t) => !t.startsWith('['))).toEqual(['Sends the password']);
  expect(await lines()).toEqual(['visible', 'hidden', 'visible', 'visible']);
  await at(page, 1);
  expect(await textsShown(page, 'hidden')).toEqual([]);
  expect(await lines()).toEqual(['visible', 'visible', 'visible', 'visible']);
  await at(page, 2);
  expect((await textsShown(page, 'hidden')).filter((t) => !t.startsWith('[') && !t.startsWith('<<'))).toEqual(['Accounts', 'Checks the password hash']);
  expect(await lines()).toEqual(['visible', 'visible', 'hidden', 'visible']);
});

for (const name of ['architecture', 'c4', 'eventmodeling', 'wardley']) {
  test(`when each step of the ${name} example is shown at progress 0.5, every item moving between two parts follows the line between them, within 30 of it, once its resting offset is taken away`, async ({ page, site }) => {
    await open(page, site, kindExample(name));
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
          for (let u = 0; u <= 1.0001; u += 0.05) best = Math.min(best, T.distanceToPolyline([mx - (o0[0]! + (o1[0]! - o0[0]!) * u), my - (o0[1]! + (o1[1]! - o0[1]!) * u)], line));
          out.push({ step, item, from: a, to: b, distance: best });
        }
      }
      return out;
    });
    expect(measured.length, 'moves along a line').toBeGreaterThan(0);
    for (const m of measured) expect(m.distance, `step ${m.step}: ${m.item} from ${m.from} to ${m.to}`).toBeLessThanOrEqual(30);
  });
}

test('when the examples are drawn by Mermaid without the library, with and without their script lines, the SVGs are the same', async ({ page, site }) => {
  const sources = EXAMPLES.flatMap((n) => [kindExample(n), withoutScript(kindExample(n))]);
  await site.open(scriptPage({ diagrams: sources, addOn: 'none', init: { startOnLoad: false, deterministicIds: true }, script: RUN }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.failure ?? null)).toBeNull();
  const same = await page.evaluate((n) => Array.from({ length: n }, (_, k) => {
    // The ids of the icons of an architecture diagram count up across the page.
    const drawn = (i: number) => {
      const svg = document.querySelector(`#d${i} svg`) as SVGSVGElement;
      return svg.outerHTML.split(svg.id).join('SVG').replace(/IconifyId[0-9a-f]+/g, 'ICON');
    };
    return drawn(2 * k + 1) === drawn(2 * k + 2);
  }), EXAMPLES.length);
  expect(same).toEqual(EXAMPLES.map(() => true));
});

test('when an example that hides and lights parts is destroyed, its SVG is again the one Mermaid drew', async ({ page, site }) => {
  for (const name of EXAMPLES) {
    const source = kindExample(name);
    await open(page, site, source, 'none');
    const drawn = await page.evaluate(() => (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML.replace(/IconifyId[0-9a-f]+/g, 'ICON'));
    await open(page, site, source);
    await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      p.goto(1, 0.5);
      p.goto(2, 0.1);
      p.goto(p.state.total, 1);
      p.destroy();
    });
    expect(await page.evaluate(() => (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML.replace(/IconifyId[0-9a-f]+/g, 'ICON')), name).toBe(drawn);
  }
});

test('when parts of these kinds are named by number and by text, numbers count the role of each kind in the order written, a text two parts show is ambiguous-text, and a number past the last is unknown-number', async ({ page, site }) => {
  const source = [
    'mindmap', '  top', '    a[Same]', '    b[Same]', '      c[Leaf]', '    Same',
    '  %% @step s', '  %% @do focus "Same"', '  %% @do focus #9', '  %% @do focus #3 "Leaf" a', '  %% @do focus #5..',
  ].join('\n');
  await open(page, site, source);
  expect(await errors(page)).toEqual([
    ['ambiguous-text', 8, 'Line 8: @do focus: "Same" is the text of 3 nodes (#2, #3 and #5): name the one you mean by its number'],
    ['unknown-number', 9, 'Line 9: @do focus: "#9" is past the last node: this diagram has 5 nodes'],
  ]);
  await at(page, 1);
  expect(keys(await seen(page), (p) => p.outlined)).toEqual(['node:2', 'node:3', 'node:4', 'node:5']);
});

test('when an architecture diagram names a part "#2", it is read as an ID, as its parts are not numbered', async ({ page, site }) => {
  const source = [...withoutScript(kindExample('architecture')).trimEnd().split('\n'), '  %% @step s', '  %% @do focus #2'].join('\n');
  await open(page, site, source);
  expect(await errors(page)).toEqual([['unknown-node', 11, 'Line 11: @do focus: "#2" is not the ID of a part of this diagram']]);
});

test('when an Ishikawa diagram uses items, they are unsupported-event and say that its causes are lit with focus; focus, show, hide, note and flag work', async ({ page, site }) => {
  const source = [
    'ishikawa', '  Late', '  People', '    New drivers', '  Tools',
    '  %% @item A order', '  %% @cap "Tools" 2', '  %% @hide #2', '  %% @step s', '  %% @do A "People" -> "Tools"', '  %% @do busy "Tools" 2', '  %% @do show #2', '  %% @do note #3 old', '  %% @do flag "Late" ng', '  %% @do focus #1',
  ].join('\n');
  await open(page, site, source);
  expect(await errors(page)).toEqual([
    ['unsupported-event', 6, 'Line 6: @item: items cannot be used in an Ishikawa diagram; light its causes with focus, or bring them in with show'],
    ['unsupported-event', 7, 'Line 7: @cap: items cannot be used in an Ishikawa diagram; light its causes with focus, or bring them in with show'],
    ['unsupported-event', 10, 'Line 10: @do A "People" -> "Tools": items cannot be used in an Ishikawa diagram; light its causes with focus, or bring them in with show'],
    ['unsupported-event', 11, 'Line 11: @do busy "Tools" 2: "busy" cannot be used in an Ishikawa diagram: it has no places where time is spent'],
  ]);
  await at(page, 1);
  const parts = await seen(page);
  expect(keys(parts, (p) => p.outlined)).toEqual(['cause:1', 'cause:2', 'cause:3', 'effect:1']);
  expect(await textsShown(page, 'hidden')).toEqual([]);
  expect(await page.evaluate(() => [document.querySelector('#d1 .ms-note:not(:empty)')?.textContent, document.querySelectorAll('#d1 .ms-flag:not([display="none"])').length])).toEqual(['old', 1]);
});

test('when a label holds HTML, or a script names a part by a text that looks like HTML, nothing is made of it, and the text is matched as text', async ({ page, site }) => {
  const source = [
    'mindmap', '  root[Start]', '    a["<img src=x onerror=window.hacked=1>Safe"]', '    b[Other]',
    '  %% @step s', '  %% @do focus "<img src=x onerror=window.hacked=2>"', '  %% @do focus "Safe"',
  ].join('\n');
  await open(page, site, source);
  expect((await errors(page)).map((e) => [e[0], e[1]])).toEqual([['unknown-text', 6]]);
  await at(page, 1);
  expect(keys(await seen(page), (p) => p.outlined)).toEqual(['node:2']);
  expect(await page.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();
});

test('when the legend of an example without items is opened, it has no row for items, and says that lit parts are outlined', async ({ page, site }) => {
  await open(page, site, kindExample('ishikawa'));
  const rows = await page.evaluate(() => Array.from(document.querySelectorAll('#d1 [data-ms-effect]')).map((li) => li.getAttribute('data-ms-effect')));
  expect(rows).toEqual(['active', 'show', 'flag']);
});

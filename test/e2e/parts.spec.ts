import type { Page } from '@playwright/test';
import { test, expect, waitForDiagrams, waitForDone } from './support/fixtures';
import { modulePage, scriptPage, type AddOn } from './support/pages';
import { kindExample, withOptions } from './support/examples';
import type { PartSeen, TextShown } from './support/harness';

/*
 * Lighting, hiding and showing parts: what can be seen at each step, in every view, and what
 * is left of it once the player is destroyed.
 */

/** A cache in front of a database: the way a miss takes is hidden until a miss happens. */
const CACHE = [
  'flowchart LR',
  '  req[Request] --> cache{In cache?}',
  '  cache -->|hit| reply[Reply]',
  '  cache -->|miss| db[(Database)]',
  '  db --> fill[Fill the cache] --> reply',
  '  %% @title A cache in front of a database',
  '  %% @hide db fill',
  '  %% @step Look up: every request asks the cache first',
  '  %% @do focus "In cache?"',
  '  %% @step Hit: request A finds its answer in the cache',
  '  %% @do A req -> cache',
  '  %% @step Reply: the answer goes straight back',
  '  %% @do A -> reply',
  '  %% @step Miss: a second path is needed',
  '  %% @do A end',
  '  %% @do show db fill',
  '  %% @step Fetch: request B misses and goes on to the database',
  '  %% @do B req ~> cache -> db',
].join('\n');

const open = async (page: Page, site: { open(html: string): Promise<void> }, source: string, addOn: AddOn = 'sync') => {
  await site.open(scriptPage({ diagrams: [source], addOn, harness: true, init: { startOnLoad: false, deterministicIds: true, handDrawnSeed: 1 }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
};
/**
 * Makes the page's clock stand still (timers and animation frames still run). A Gantt chart draws a
 * line at "today", placed by the time of day, so two drawings of one source made a moment apart
 * differ by a pixel now and then, and a test that compares them would be flaky.
 */
const stopClock = (page: Page) => page.clock.setFixedTime(new Date('2026-06-15T12:00:00Z'));
const seen = (page: Page) => page.evaluate(() => window.__T.partsSeen('#d1'));
const at = (page: Page, step: number, t = 1) => page.evaluate(([s, p]) => window.mermaidStepper.players[0]!.goto(s!, p), [step, t]);
const shownKeys = (parts: Record<string, PartSeen>, test: (p: PartSeen) => boolean) => Object.values(parts).filter(test).map((p) => p.key).sort();
/** How each text of the drawing is shown, read from the page (not by the library), and those shown in a way. */
const texts = (page: Page) => page.evaluate(() => window.__T.drawnTexts('#d1'));
const textsShown = (page: Page, how: TextShown) => page.evaluate((h) => window.__T.textsShown('#d1', h), how);
/** The texts of the parts with these keys, sorted. */
const textsOf = (parts: Record<string, PartSeen>, keys: string[]) => keys.map((k) => parts[k]?.text).filter((t): t is string => !!t).sort();

test('when parts of a flowchart are hidden from the start, they and the edges that end at them cannot be seen, are hidden with all they hold, and come back when shown', async ({ page, site }) => {
  await open(page, site, CACHE);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  await at(page, 0);
  // The text "miss" is on an edge to a hidden node.
  expect(await textsShown(page, 'hidden')).toEqual(['Database', 'Fill the cache', 'miss']);
  expect(await textsShown(page, 'shown')).toEqual(['In cache?', 'Reply', 'Request', 'hit']);
  expect(await drawnLines(page)).toMatchObject({ edges: 2, hiddenEdges: 3 });
  // Shown at step 4: fading in near its start, then drawn.
  await at(page, 4, 0.1);
  expect((await texts(page))['Database']).toBe('faded');
  await at(page, 4, 1);
  expect(Object.values(await texts(page)).every((s) => s === 'shown')).toBe(true);
  expect((await drawnLines(page)).hiddenEdges).toBe(0);
});

test('when mode static opens a diagram at a step, the parts hidden at that step are not drawn, and those shown by then are drawn', async ({ page, site }) => {
  await open(page, site, withOptions(CACHE, 'mode static', 'step 0', 't 1'));
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
  expect(await textsShown(page, 'hidden')).toEqual(['Database', 'Fill the cache', 'miss']);
  await open(page, site, withOptions(CACHE, 'mode static', 'step 4', 't 1'));
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
  expect(await textsShown(page, 'hidden')).toEqual([]);
  expect(await textsShown(page, 'shown')).toEqual(['Database', 'Fill the cache', 'In cache?', 'Reply', 'Request', 'hit', 'miss']);
});

test('when a hidden part is lit by its text in quotes, the node that shows that text is lit as nodes are', async ({ page, site }) => {
  await open(page, site, CACHE);
  await at(page, 1);
  const width = await page.evaluate(() => getComputedStyle(document.querySelector('#d1 [id*="flowchart-cache-"] .label-container, #d1 [id*="flowchart-cache-"] > polygon') as Element).strokeWidth);
  expect(width).toBe('2.5px');
});

test('when a diagram that hides parts is shown in the Mermaid view or the overview, every part can be seen, and going back hides them again', async ({ page, site }) => {
  await open(page, site, CACHE);
  await at(page, 0);
  for (const view of ['mermaid', 'overview'] as const) {
    await page.evaluate((v) => window.mermaidStepper.players[0]!.view(v), view);
    expect(Object.values(await texts(page)).every((s) => s === 'shown'), view).toBe(true);
    expect((await drawnLines(page)).hiddenEdges, view).toBe(0);
  }
  await page.evaluate(() => window.mermaidStepper.players[0]!.view('anim'));
  expect(await textsShown(page, 'hidden')).toEqual(['Database', 'Fill the cache', 'miss']);
});

test('when a diagram that hides and lights parts is destroyed, its SVG is again the one Mermaid drew', async ({ page, site }) => {
  await stopClock(page);
  for (const source of [CACHE, kindExample('gantt'), kindExample('gitgraph'), kindExample('sequence'), kindExample('timeline'), kindExample('kanban'), kindExample('journey')]) {
    await open(page, site, source, 'none');
    const drawn = await page.evaluate(() => (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML);
    await open(page, site, source);
    await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      p.goto(1, 0.5);
      p.goto(2, 0.1);
      p.destroy();
    });
    expect(await page.evaluate(() => (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML), source.split('\n')[0]).toBe(drawn);
  }
});

test('when a Gantt chart is drawn again a moment later, the line at today is where it was, as the page clock stands still', async ({ page, site }) => {
  await stopClock(page);
  const gantt = ['gantt', '  dateFormat YYYY-MM-DD', '  One :a, 2024-01-01, 1d'].join('\n');
  await open(page, site, gantt, 'none');
  const first = await page.evaluate(() => [Date.now(), (document.querySelector('#d1 svg .today line') as SVGLineElement).getAttribute('x1')]);
  await page.waitForTimeout(1500);
  await open(page, site, gantt, 'none');
  const second = await page.evaluate(() => [Date.now(), (document.querySelector('#d1 svg .today line') as SVGLineElement).getAttribute('x1')]);
  expect(second).toEqual(first);
});

test('when a hidden node holds a link, Tab does not reach it, and nothing in it can be seen or read out', async ({ page, site }) => {
  const source = ['flowchart LR', '  a[Start] --> b[Docs]', '  click b href "https://example.com/docs"', '  %% @hide b', '  %% @step Go', '  %% @do focus a'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg a')).map((a) => [getComputedStyle(a).visibility, Array.from(a.querySelectorAll('*')).every((c) => getComputedStyle(c).visibility === 'hidden')]))).toEqual([['hidden', true]]);
  await page.locator('#d1 [data-ms-part="stage"]').focus();
  for (let k = 0; k < 4; k++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('#d1 svg'))).toBe(false);
  }
  await page.evaluate(() => window.mermaidStepper.players[0]!.view('mermaid'));
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('#d1 svg a') as Element).visibility)).toBe('visible');
});

test('when a step lights, shows or hides parts, the screen reader hears which, after the name of the step, and a diagram that hides parts says the Mermaid view has them all', async ({ page, site }) => {
  const source = ['flowchart LR', '  a[Start] --> b[Middle] --> c[End]', '  %% @title Three nodes', '  %% @hide c', '  %% @step One: start', '  %% @do focus a b', '  %% @step Two', '  %% @do show c', '  %% @do hide a'].join('\n');
  await open(page, site, source);
  const live = () => page.evaluate(() => document.querySelector('#d1 .ms-live')?.textContent);
  await page.evaluate(() => window.mermaidStepper.players[0]!.next());
  expect(await live()).toBe('One: start. Look at: Start and Middle.');
  await page.evaluate(() => window.mermaidStepper.players[0]!.goto(2));
  expect(await live()).toBe('Two. Now shown: End. No longer shown: Start.');
  expect(await page.evaluate(() => document.querySelector('#d1 svg')!.getAttribute('aria-label'))).toBe('Three nodes. Some parts appear in later steps; the Mermaid view shows the whole diagram.');
  expect(await page.evaluate(() => document.querySelector('#d1 [data-ms-part="stage"]')!.getAttribute('aria-label'))).toBe('Three nodes. Some parts appear in later steps; the Mermaid view shows the whole diagram.');
});

test('when a step names a part twice, names many, or names a commit written without an ID or a part with a long text, the screen reader hears each part once, five at most, the commit by its number, and the text cut at a whole character', async ({ page, site }) => {
  const live = async (source: string) => {
    await open(page, site, source);
    expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
    await page.evaluate(() => window.mermaidStepper.players[0]!.goto(1));
    return page.evaluate(() => document.querySelector('#d1 .ms-live')?.textContent);
  };
  expect(await live(['flowchart LR', '  a[Start] --> b[Middle]', '  %% @step One', '  %% @do focus b', '  %% @do focus b', '  %% @do focus "Middle" a'].join('\n'))).toBe('One. Look at: Middle and Start.');
  expect(await live(['gitGraph', '  commit', '  commit id: "named"', '  %% @step One', '  %% @do focus #1 #2'].join('\n'))).toBe('One. Look at: commit 1 and named.');
  expect(await live(['sequenceDiagram', ...Array.from({ length: 100 }, (_, k) => `  A->>B: m${k}`), '  %% @step One', '  %% @do focus #1..'].join('\n'))).toBe('One. Look at: m0, m1, m2, m3, m4 and 95 more.');
  expect(await live(['flowchart LR', `  a["${'😀'.repeat(50)}"]`, '  %% @step One', '  %% @do focus a'].join('\n'))).toBe(`One. Look at: ${'😀'.repeat(39)}….`);
});

test('when the system asks for reduced motion, a part shown or hidden at a step is drawn at once as it ends', async ({ page, site }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, site, CACHE);
  await page.evaluate(() => { const p = window.mermaidStepper.players[0]!; p.goto(3); p.next(); });
  expect((await texts(page))['Database']).toBe('shown');
});

test('when a subgraph is hidden, the nodes in it are hidden too; hiding it while an item is on a node in it, or showing a node in it while it is hidden, is hidden-part', async ({ page, site }) => {
  const source = [
    'flowchart LR', '  x[Out] --> a', '  subgraph box[The box]', '    a[In one] --> b[In two]', '  end',
    '  %% @step One', '  %% @do hide box', '  %% @step Two', '  %% @do show a', '  %% @step Three', '  %% @do show box', '  %% @do A x -> a', '  %% @step Four', '  %% @do hide box',
  ].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line, e.text]))).toEqual([
    ['hidden-part', 9, 'Line 9: "In one" is in a part that is hidden at this step: show that part'],
    ['hidden-part', 14, 'Line 14: "The box" cannot be hidden while items are on "In one": move them away or end them first'],
  ]);
  await at(page, 1);
  expect(await textsShown(page, 'hidden')).toEqual(['In one', 'In two', 'The box']);
  await at(page, 3);
  expect(Object.values(await texts(page)).every((s) => s === 'shown')).toBe(true);
});

test('when a script names a part by a text no part shows, by a text two parts show, or by a number past the last, the event is dropped with unknown-text, ambiguous-text or unknown-number; a range reaches the last part at most', async ({ page, site }) => {
  const source = ['journey', '  section A', '    Make tea: 5: Me', '    Make tea: 3: Me', '    Drink: 4: Me', '  %% @step s', '  %% @do focus "Make coffee"', '  %% @do focus "Make tea"', '  %% @do focus #4', '  %% @do focus #4..#9', '  %% @do focus "Make  tea" #3', '  %% @do focus #2..#9'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line, e.text]))).toEqual([
    ['unknown-text', 7, 'Line 7: @do focus: "Make coffee": no part of this diagram shows that text; quote the text as it is drawn (case counts; spaces between words count as one)'],
    ['ambiguous-text', 8, 'Line 8: @do focus: "Make tea" is the text of 2 tasks (#1 and #2): name the one you mean by its number'],
    ['unknown-number', 9, 'Line 9: @do focus: "#4" is past the last task: this diagram has 3 tasks'],
    ['unknown-number', 10, 'Line 10: @do focus: "#4..#9" is past the last task: this diagram has 3 tasks'],
    ['ambiguous-text', 11, 'Line 11: @do focus: "Make  tea" is the text of 2 tasks (#1 and #2): name the one you mean by its number'],
  ]);
  await at(page, 1);
  expect(shownKeys(await seen(page), (p) => p.outlined)).toEqual(['task:2', 'task:3']);
});

test('when a text in quotes is shown by parts of two roles (a node and a subgraph), it is ambiguous-text, and the message lists both', async ({ page, site }) => {
  const source = ['flowchart LR', '  subgraph box[Kitchen]', '    k[Kitchen] --> s[Stove]', '  end', '  %% @step s', '  %% @do focus "Kitchen"'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.text]))).toEqual([
    ['ambiguous-text', 'Line 6: @do focus: "Kitchen" is the text of 2 parts (the node "k" and the group "box"): name the one you mean by its ID, or give it another text in Mermaid'],
  ]);
});

test('when a Gantt chart shares rows between tasks (displayMode compact), naming a task by number is number-unavailable, and says why', async ({ page, site }) => {
  const source = ['---', 'displayMode: compact', '---', 'gantt', '  dateFormat YYYY-MM-DD', '  section A', '    one :a, 2024-01-01, 2d', '    two :b, 2024-01-01, 3d', '    three :c, 2024-01-04, 1d', '  %% @step s', '  %% @do focus #1', '  %% @do focus a "two"'].join('\n');
  await open(page, site, source);
  const errors = await page.evaluate(() => window.__T.shownErrors('d1'));
  expect(errors.map((e) => [e.kind, e.line])).toEqual([['number-unavailable', 11]]);
  expect(errors[0]!.text).toContain('displayMode compact');
});

test('when quoted text holds HTML, a huge range is written, or a line names many parts, they are matched as text and numbers, and nothing is made of the HTML', async ({ page, site }) => {
  const many = Array.from({ length: 100 }, (_, k) => `"n${k}"`).join(' ');
  const source = ['flowchart LR', '  a[Start] --> b[End]', '  %% @step s', '  %% @do focus "<img src=x onerror=window.hacked=1>"', `  %% @do focus ${many}`, '  %% @do focus #1..#999999'].join('\n');
  await open(page, site, source);
  const errors = await page.evaluate(() => window.__T.shownErrors('d1'));
  expect(errors.map((e) => [e.kind, e.line])).toEqual([['unknown-text', 4], ['unknown-text', 5], ['unknown-node', 6]]);
  expect(errors[0]!.text).toContain('"<img src=x onerror=window.hacked=1>"');
  expect(await page.evaluate(() => [document.querySelectorAll('#d1 img').length, (window as unknown as { hacked?: number }).hacked])).toEqual([0, undefined]);
  const gantt = ['gantt', '  dateFormat YYYY-MM-DD', '  One :a, 2024-01-01, 1d', '  Two :b, after a, 1d', '  %% @step s', '  %% @do focus #1..#999999'].join('\n');
  await open(page, site, gantt);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  await at(page, 1);
  expect(shownKeys(await seen(page), (p) => p.outlined)).toEqual(['task:1', 'task:2']);
});

test('when one line names 101 parts, the diagram stays as Mermaid drew it with one over-limit mistake; when it names 100, the controls are there', async ({ page, site }) => {
  const line = (count: number) => ['flowchart LR', '  a[Start] --> b[End]', '  %% @step s', `  %% @do focus ${Array.from({ length: count }, (_, k) => `"n${k}"`).join(' ')}`].join('\n');
  await open(page, site, line(100));
  expect((await page.evaluate(() => window.__T.shownErrors('d1'))).map((e) => [e.kind, e.line])).toEqual([['unknown-text', 4]]);
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
  await open(page, site, line(101));
  expect((await page.evaluate(() => window.__T.shownErrors('d1'))).map((e) => [e.kind, e.line])).toEqual([['over-limit', 4]]);
  expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(0);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
});

test('when the legend of a diagram that uses no items (the sequence example, which has parts and marks but no items) is opened, it has no row for items, and says that lit parts are outlined; a diagram that hides parts has the row for parts that appear', async ({ page, site }) => {
  await open(page, site, kindExample('sequence'));
  const rows = await page.evaluate(() => Array.from(document.querySelectorAll('#d1 [data-ms-effect]')).map((li) => [li.getAttribute('data-ms-effect'), li.textContent]));
  expect(rows).toEqual([
    ['active', 'A part outlined in colour takes part in what happens in this step.'],
    ['show', 'Parts appear step by step: one that fades in is new at this step and stays. The Mermaid view shows them all.'],
    ['flag', 'A mark on a corner is a result: on a node, the check made there; on a tag, the state of that thing.'],
  ]);
});

/** For each example of a new kind: the parts that are hidden, and those outlined, after each step. */
const STEPS: Record<string, { hidden: string[]; outlined: string[] }[]> = {
  gantt: [
    { hidden: ['task:4', 'task:5', 'task:6'], outlined: [] },
    { hidden: ['task:4', 'task:5', 'task:6'], outlined: ['task:1', 'task:2', 'task:3'] },
    { hidden: ['task:5', 'task:6'], outlined: ['task:4'] },
    { hidden: ['task:6'], outlined: ['task:5'] },
    { hidden: [], outlined: ['task:3', 'task:6'] },
  ],
  gitgraph: [
    { hidden: ['branch:2', 'commit:3', 'commit:4', 'commit:5', 'commit:6'], outlined: [] },
    { hidden: ['commit:3', 'commit:4', 'commit:5', 'commit:6'], outlined: ['branch:2', 'commit:2'] },
    { hidden: ['commit:4', 'commit:5', 'commit:6'], outlined: ['commit:2', 'commit:3'] },
    { hidden: ['commit:5', 'commit:6'], outlined: ['commit:3', 'commit:4'] },
    { hidden: ['commit:6'], outlined: ['commit:4', 'commit:5'] },
    { hidden: [], outlined: ['commit:3', 'commit:4', 'commit:5', 'commit:6'] },
  ],
  kanban: [
    { hidden: [], outlined: [] },
    { hidden: [], outlined: ['card:2'] },
    { hidden: ['card:2'], outlined: ['column:1', 'column:2'] },
    { hidden: ['card:2'], outlined: ['column:2', 'column:3'] },
  ],
  sequence: [
    { hidden: ['message:2', 'message:3', 'message:4', 'message:5', 'message:6', 'message:7'], outlined: [] },
    { hidden: ['message:2', 'message:3', 'message:4', 'message:5', 'message:6', 'message:7'], outlined: ['message:1'] },
    { hidden: ['message:3', 'message:4', 'message:5', 'message:6', 'message:7'], outlined: ['message:2'] },
    { hidden: ['message:4', 'message:5', 'message:6', 'message:7'], outlined: ['message:3'] },
    { hidden: ['message:5', 'message:6', 'message:7'], outlined: ['message:4'] },
    { hidden: ['message:6', 'message:7'], outlined: ['message:5'] },
    { hidden: [], outlined: ['message:6', 'message:7'] },
  ],
  timeline: [
    { hidden: ['event:2', 'event:3', 'event:4', 'event:5', 'time point:2', 'time point:3', 'time point:4'], outlined: [] },
    { hidden: ['event:2', 'event:3', 'event:4', 'event:5', 'time point:2', 'time point:3', 'time point:4'], outlined: ['time point:1'] },
    { hidden: ['event:4', 'event:5', 'time point:3', 'time point:4'], outlined: ['time point:2'] },
    { hidden: ['event:5', 'time point:4'], outlined: ['section:2', 'time point:3'] },
    { hidden: [], outlined: ['time point:4'] },
  ],
  journey: [
    { hidden: [], outlined: [] },
    { hidden: [], outlined: ['task:1'] },
    { hidden: [], outlined: ['task:3'] },
    { hidden: [], outlined: ['task:5'] },
    { hidden: [], outlined: ['task:6'] },
  ],
};

for (const [name, steps] of Object.entries(STEPS)) {
  test(`when the ${name} example is shown step by step, the parts it hides cannot be seen, the parts it lights are outlined inside the drawing around their own shapes, and the rest can be seen`, async ({ page, site }) => {
    await open(page, site, kindExample(name));
    expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
    for (const [step, want] of steps.entries()) {
      await at(page, step);
      const parts = await seen(page);
      // The texts of the parts it hides are hidden, and every other text is shown, as the page shows them.
      expect(await textsShown(page, 'hidden'), `step ${step}: hidden`).toEqual(textsOf(parts, want.hidden));
      expect(Object.entries(await texts(page)).filter(([, s]) => s !== 'hidden' && s !== 'shown'), `step ${step}: neither hidden nor shown`).toEqual([]);
      // The shapes without text (boxes, bars, life lines) are hidden and shown with the texts they go with.
      expect(await page.evaluate(() => window.__T.shapesApart('#d1')), `step ${step}: shapes`).toEqual([]);
      expect(shownKeys(parts, (p) => p.outlined), `step ${step}: outlined`).toEqual(want.outlined);
      expect(await page.evaluate(() => document.querySelectorAll('#d1 .ms-outline:not([display="none"])').length), `step ${step}: outlines drawn`).toBe(want.outlined.length);
      for (const p of Object.values(parts).filter((x) => x.outlined)) {
        const o = p.outline!;
        expect(p.inside, `step ${step}: ${p.key} is inside the drawing`).toBe(true);
        // The outline is drawn around the part's own shapes: it holds them, a few units out at most.
        expect(o.x0 <= p.box.x0 + 3 && o.y0 <= p.box.y0 + 3 && o.x1 >= p.box.x1 - 3 && o.y1 >= p.box.y1 - 3 || p.role === 'message' || p.role === 'section', `step ${step}: ${p.key} outline holds its shape`).toBe(true);
        expect(Math.max(p.box.x0 - o.x0, p.box.y0 - o.y0, o.x1 - p.box.x1, o.y1 - p.box.y1), `step ${step}: ${p.key} outline is close to its shape`).toBeLessThan(12);
      }
    }
    await page.evaluate(() => window.mermaidStepper.players[0]!.view('mermaid'));
    expect(Object.entries(await texts(page)).filter(([, s]) => s !== 'shown'), 'Mermaid view').toEqual([]);
  });
}

test('when the git graph example is played, the item follows the arrows between commits, and the path it takes is drawn on the arrow', async ({ page, site }) => {
  await open(page, site, kindExample('gitgraph'));
  await at(page, 2, 0.5);
  const { item, arrow, drawn } = await page.evaluate(() => {
    const svg = document.querySelector('#d1 svg') as SVGSVGElement;
    const map = window.__T.readDiagram(svg)!;
    const d = svg.querySelector('.ms-line-on:not([display="none"])')?.getAttribute('d') ?? '';
    return {
      item: window.__T.items('#d1')['HEAD']!,
      arrow: map.edges.find((e) => e.from === '@commit:2' && e.to === '@commit:3')!.points,
      drawn: [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]),
    };
  });
  expect(item.visible).toBe(true);
  expect(Math.abs(item.x - (arrow[0]![0] + arrow[arrow.length - 1]![0]) / 2)).toBeLessThan(30);
  expect(drawn.length).toBeGreaterThan(1);
  const far = await page.evaluate(([pts, line]) => Math.max(...pts.map((p) => window.__T.distanceToPolyline(p, line))), [drawn, arrow] as const);
  expect(far).toBeLessThan(1);
});

test('when a sequence diagram is drawn by a page that loads Mermaid as a module, focus, show and hide work there too', async ({ page, site }) => {
  await site.open(modulePage({
    diagrams: [kindExample('sequence')],
    harness: true,
    module: `
      import mermaid from 'mermaid-stepper/mermaid';
      import * as library from 'mermaid-stepper';
      window.library = library;
      mermaid.initialize({ startOnLoad: false, deterministicIds: true });
      await mermaid.run();
      window.done = true;`,
  }));
  await waitForDone(page);
  type Library = typeof window.mermaidStepper;
  const goto = (step: number) => page.evaluate((s) => (window as unknown as { library: Library }).library.players[0]!.goto(s, 1), step);
  expect(await page.evaluate(() => [(window as unknown as { library: Library }).library.players.length, typeof window.mermaidStepper])).toEqual([1, 'undefined']);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  await goto(1);
  const first = await seen(page);
  expect(shownKeys(first, (p) => p.outlined)).toEqual(['message:1']);
  expect(await textsShown(page, 'hidden')).toEqual(textsOf(first, ['message:2', 'message:3', 'message:4', 'message:5', 'message:6', 'message:7']));
  await goto(6);
  expect(Object.values(await texts(page)).every((s) => s === 'shown')).toBe(true);
  void waitForDiagrams;
});

test('when a step with #n is pushed onto a diagram whose numbers cannot be used, it is number-unavailable and is not added, however the diagram was drawn and attached', async ({ page, site }) => {
  // A timeline with a time point before its first section (Mermaid does not draw it), a Gantt chart
  // whose tasks share rows, and a Gantt chart drawn from a source that does not match it.
  const timeline = ['timeline', '  2019 : Before', '  section A', '    2020 : One', '    2021 : Two', '  %% @step s'].join('\n');
  const shared = ['---', 'displayMode: compact', '---', 'gantt', '  dateFormat YYYY-MM-DD', '  One :a, 2024-01-01, 2d', '  Two :b, 2024-01-04, 2d', '  %% @step s'].join('\n');
  const pushed = () => page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    const total = p.state.total;
    p.push({ name: 'Pushed', do: ['focus #1'] });
    return { added: p.state.total - total, errors: p.errors.filter((e) => e.kind === 'number-unavailable').map((e) => [e.kind, e.line]) };
  });
  for (const source of [timeline, shared]) {
    await open(page, site, source);
    expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
    expect(await pushed(), source.split('\n')[0]).toEqual({ added: 1, errors: [['number-unavailable', null]] });
    expect(Object.values(await seen(page)).filter((p) => p.outlined)).toEqual([]);
  }
  // Drawn with no script and attached afterwards, with its source given.
  await open(page, site, timeline.replace('\n  %% @step s', ''));
  expect(await page.evaluate((src) => window.mermaidStepper.attach(document.getElementById('d1')!, src) !== null, timeline)).toBe(true);
  expect(await pushed()).toEqual({ added: 1, errors: [['number-unavailable', null]] });
  // Drawn from a string with mermaid.render() and put into the page.
  await site.open(scriptPage({
    diagrams: [],
    harness: true,
    init: { startOnLoad: false },
    script: `mermaid.render('drawn', ${JSON.stringify(timeline)}).then((r) => { document.body.insertAdjacentHTML('beforeend', '<div id="host">' + r.svg + '</div>'); r.bindFunctions?.(document.getElementById('host')); }).then(() => new Promise((ok) => setTimeout(ok, 50))).then(() => { window.done = true; });`,
  }));
  await waitForDone(page);
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
  expect(await pushed()).toEqual({ added: 1, errors: [['number-unavailable', null]] });
});

test('when steps that light, hide and show parts are pushed, their parts are named as in a script line, and the pictures follow', async ({ page, site }) => {
  await open(page, site, kindExample('gantt'));
  await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    p.push({ name: 'Again', do: ['focus #2 "Design (late)"'] });
    p.push({ name: 'Away', do: ['hide d1 d2 d3'] });
    p.push({ name: 'Wrong', do: ['focus "Nothing like it"', 'show #9'] });
  });
  expect(await page.evaluate(() => window.mermaidStepper.players[0]!.errors.map((e) => [e.kind, e.message]))).toEqual([
    ['unknown-text', '@do focus: "Nothing like it": no part of this diagram shows that text; quote the text as it is drawn (case counts; spaces between words count as one)'],
    ['unknown-number', '@do show: "#9" is past the last task: this diagram has 6 tasks'],
  ]);
  await at(page, 5);
  expect(shownKeys(await seen(page), (p) => p.outlined)).toEqual(['task:2', 'task:4']);
  await at(page, 6);
  expect(await textsShown(page, 'hidden')).toEqual(textsOf(await seen(page), ['task:4', 'task:5', 'task:6']));
});

/** A join followed from a customer to the products, through an entity whose name has a space. */
const JOINS = [
  'erDiagram',
  '  CUSTOMER ||--o{ ORDER : places',
  '  ORDER ||--|{ "ORDER LINE" : contains',
  '  PRODUCT ||--o{ "ORDER LINE" : "appears in"',
  '  %% @title From a customer to the products they bought',
  '  %% @item Q query w=70',
  '  %% @step Start: the query begins with one customer',
  '  %% @do Q at CUSTOMER',
  '  %% @step Orders: each order points back to its customer',
  '  %% @do Q -> ORDER',
  '  %% @step Lines: each order line belongs to one order',
  '  %% @do Q -> "ORDER LINE"',
  '  %% @step Products: each line names one product',
  '  %% @do Q -> PRODUCT',
].join('\n');

test('when an ER diagram names an entity whose name has a space by its text in quotes, the item goes to that entity along the relationship', async ({ page, site }) => {
  await open(page, site, JOINS);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  await at(page, 3);
  const where = await page.evaluate(() => window.__T.itemNodes('#d1'));
  expect(where).toEqual({ Q: 'ORDER LINE' });
});

test('when a drawing says it is of another kind than its source starts (its aria-roledescription), it is not read', async ({ page, site }) => {
  await open(page, site, kindExample('gantt'), 'none');
  const read = await page.evaluate(() => {
    const svg = document.querySelector('#d1 svg') as SVGSVGElement;
    return [window.__T.readableAs(svg, 'gantt'), window.__T.readableAs(svg, 'timeline'), window.__T.readableAs(svg, 'flowchart'), window.__T.readableAs(svg, 'kanban')];
  });
  expect(read).toEqual([true, false, false, false]);
  // A flowchart has nodes the readers of the other kinds of nodes and edges could take: its role keeps them from it.
  await open(page, site, CACHE, 'none');
  const asGraph = await page.evaluate(() => {
    const svg = document.querySelector('#d1 svg') as SVGSVGElement;
    return (['flowchart', 'stateDiagram', 'classDiagram', 'block', 'requirementDiagram'] as const).map((k) => window.__T.readableAs(svg, k));
  });
  expect(asGraph).toEqual([true, false, false, false, false]);
});

test('when a label written with HTML breaks its text with <br>, the text is named with a space where it breaks', async ({ page, site }) => {
  const source = ['flowchart LR', '  a["Make<br>tea"] --> b["Pour<br/>it"]', '  %% @step One', '  %% @do focus "Make tea" "Pour it"'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => document.querySelectorAll('#d1 svg foreignObject br').length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
});

/** The edges Mermaid drew and the text on them, and the groups, as the page shows them (read from the page, not by the library). */
const drawnLines = (page: Page) => page.evaluate(() => {
  const svg = document.querySelector('#d1 svg') as SVGSVGElement;
  const seen = (e: Element) => getComputedStyle(e).visibility === 'visible';
  const edges = Array.from(svg.querySelectorAll('.edgePaths path, path[data-edge="true"], g.block > path')).filter((e) => !e.closest('.ms-overlay'));
  return {
    edges: edges.filter(seen).length,
    hiddenEdges: edges.filter((e) => !seen(e)).length,
    labels: Array.from(svg.querySelectorAll('g.edgeLabel')).filter((l) => (l.textContent ?? '').trim() !== '' && seen(l)).map((l) => (l.textContent ?? '').trim()).sort(),
    groups: Array.from(svg.querySelectorAll('g.cluster, g.statediagram-cluster')).filter(seen).length,
  };
});

test('when a subgraph is hidden, the edges to and from it, and those to and from the nodes in it, with their text, are hidden too, and come back when it is shown', async ({ page, site }) => {
  const source = [
    'flowchart LR', '  C[Client] --> A', '  C --> SG', '  subgraph SG [Server side]', '    A[Make tea] -->|pour| B[Serve]', '  end', '  SG --> D[Done]', '  C -->|skip| D',
    '  %% @hide SG', '  %% @step One', '  %% @do show SG', '  %% @step Two', '  %% @do hide SG',
  ].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  await at(page, 0);
  expect(await drawnLines(page)).toEqual({ edges: 1, hiddenEdges: 4, labels: ['skip'], groups: 0 });
  await at(page, 1);
  expect(await drawnLines(page)).toEqual({ edges: 5, hiddenEdges: 0, labels: ['pour', 'skip'], groups: 1 });
  await at(page, 2);
  expect(await drawnLines(page)).toEqual({ edges: 1, hiddenEdges: 4, labels: ['skip'], groups: 0 });
});

test('when the outer of two nested subgraphs is hidden, the inner one, its nodes and the edges to it are hidden too', async ({ page, site }) => {
  const source = [
    'flowchart LR', '  x[Out] --> inner', '  subgraph outer [Outer]', '    o[Outer node]', '    subgraph inner [Inner]', '      i[Inner node]', '    end', '  end',
    '  %% @step One', '  %% @do hide outer', '  %% @step Two', '  %% @do show outer', '  %% @step Three', '  %% @do hide inner',
  ].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  await at(page, 1);
  expect(await drawnLines(page)).toEqual({ edges: 0, hiddenEdges: 1, labels: [], groups: 0 });
  const nodes = await page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg g.node')).map((n) => [n.textContent?.trim(), getComputedStyle(n).visibility]).sort());
  expect(nodes).toEqual([['Inner node', 'hidden'], ['Out', 'visible'], ['Outer node', 'hidden']]);
  await at(page, 2);
  expect(await drawnLines(page)).toEqual({ edges: 1, hiddenEdges: 0, labels: [], groups: 2 });
  // The inner one alone: what is in the outer one only stays.
  await at(page, 3);
  expect(await drawnLines(page)).toEqual({ edges: 0, hiddenEdges: 1, labels: [], groups: 1 });
  expect(await page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg g.node')).map((n) => [n.textContent?.trim(), getComputedStyle(n).visibility]).sort())).toEqual([['Inner node', 'hidden'], ['Out', 'visible'], ['Outer node', 'visible']]);
});

/** What a sequence diagram shows, read from the page, not by the library: each message (by its text), note, life line and activation bar, and whether it can be seen. */
const drawnSequence = (page: Page) => page.evaluate(() => {
  const svg = document.querySelector('#d1 svg') as SVGSVGElement;
  const seen = (e: Element) => getComputedStyle(e).visibility === 'visible';
  const out: Record<string, boolean> = {};
  for (const m of Array.from(svg.querySelectorAll('[data-et="message"]'))) out[`message ${m.getAttribute('data-from')}->${m.getAttribute('data-to')}`] = seen(m);
  for (const t of Array.from(svg.querySelectorAll('text.messageText'))) out[`text ${(t.textContent ?? '').trim()}`] = seen(t);
  for (const n of Array.from(svg.querySelectorAll('g[data-et="note"]'))) out[`note ${(n.textContent ?? '').trim()}`] = seen(n);
  for (const l of Array.from(svg.querySelectorAll('line[data-et="life-line"]'))) out[`life line ${l.getAttribute('data-id')}`] = seen(l);
  out['activation bars'] = Array.from(svg.querySelectorAll('rect[class^="activation"]')).every(seen);
  return out;
});

test('when a participant is hidden, its life line, its activation bars, the messages to and from it with their text, and the notes beside or over it are hidden too', async ({ page, site }) => {
  const source = [
    'sequenceDiagram', '  participant A', '  participant B', '  participant C',
    '  A->>B: one', '  activate B', '  B->>C: two', '  deactivate B', '  C->>A: three',
    '  Note right of C: by C', '  Note over A,B: over A and B', '  Note left of B: by B',
    '  %% @step One', '  %% @do hide C', '  %% @step Two', '  %% @do hide A', '  %% @step Three', '  %% @do hide B',
  ].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  const all = (shown: boolean, names: string[]) => Object.fromEntries(names.map((n) => [n, shown]));
  await at(page, 0);
  expect(Object.values(await drawnSequence(page)).every((v) => v)).toBe(true);
  await at(page, 1);
  expect(await drawnSequence(page)).toEqual({
    ...all(true, ['message A->B', 'text one', 'note over A and B', 'note by B', 'life line A', 'life line B', 'activation bars']),
    ...all(false, ['message B->C', 'text two', 'message C->A', 'text three', 'note by C', 'life line C']),
  });
  await at(page, 2);
  expect(await drawnSequence(page)).toEqual({
    ...all(true, ['note by B', 'life line B', 'activation bars']),
    ...all(false, ['message A->B', 'text one', 'message B->C', 'text two', 'message C->A', 'text three', 'note by C', 'note over A and B', 'life line A', 'life line C']),
  });
  await at(page, 3);
  expect(Object.values(await drawnSequence(page)).some((v) => v)).toBe(false);
});

test('when a state is hidden, its note is hidden too, with the line to it', async ({ page, site }) => {
  const source = ['stateDiagram-v2', '  [*] --> Idle', '  Idle --> Busy', '  note right of Idle : waits here', '  note left of Busy : works', '  %% @step One', '  %% @do hide Idle'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  const notes = () => page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg g.statediagram-note')).map((n) => [(n.textContent ?? '').trim(), getComputedStyle(n).visibility]).sort());
  const noteLines = () => page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg path.note-edge')).map((e) => getComputedStyle(e).visibility).sort());
  await at(page, 0);
  expect(await notes()).toEqual([['waits here', 'visible'], ['works', 'visible']]);
  await at(page, 1);
  expect(await notes()).toEqual([['waits here', 'hidden'], ['works', 'visible']]);
  expect(await noteLines()).toEqual(['hidden', 'visible']);
});

test('when a composite state is hidden, its note is hidden too', async ({ page, site }) => {
  const source = ['stateDiagram-v2', '  [*] --> A', '  A --> B', '  state B {', '    B1 --> B2', '  }', '  note right of B : B note', '  note left of A : A note', '  %% @step One', '  %% @do hide B'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  const notes = () => page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg g.statediagram-note')).map((n) => [(n.textContent ?? '').trim(), getComputedStyle(n).visibility]).sort());
  await at(page, 0);
  expect(await notes()).toEqual([['A note', 'visible'], ['B note', 'visible']]);
  await at(page, 1);
  expect(await notes()).toEqual([['A note', 'visible'], ['B note', 'hidden']]);
});

test('when a message of a sequence diagram with numbers is lit, its outline is not drawn over its number', async ({ page, site }) => {
  const source = ['sequenceDiagram', '  autonumber 10 5', '  A->>B: one', '  B->>C: two', '  C-->>A: three', '  B->>B: itself', '  %% @step One', '  %% @do focus #1..'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  /** The inside of each round number mark, as the page shows it. */
  const marks = async () => {
    const boxes = await page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg text.sequenceNumber')).map((t) => {
      const r = t.getBoundingClientRect();
      return { x: r.x + r.width / 2 - 5, y: r.y + r.height / 2 - 5, width: 10, height: 10 };
    }));
    expect(boxes.length).toBe(4);
    return Promise.all(boxes.map((clip) => page.screenshot({ clip, animations: 'disabled' })));
  };
  await at(page, 0);
  const before = await marks();
  await at(page, 1);
  expect(Object.values(await seen(page)).filter((p) => p.outlined).length).toBe(4);
  const lit = await marks();
  expect(lit.map((shot, k) => shot.equals(before[k]!))).toEqual([true, true, true, true]);
});

test('when a node with a note, a flag and free places is hidden, they are not drawn either', async ({ page, site }) => {
  const source = ['flowchart LR', '  a[One] --> b[Two] --> c[Three]', '  %% @cap b 2', '  %% @note b waiting', '  %% @step One', '  %% @do flag b ok', '  %% @step Two', '  %% @do flag b ok', '  %% @do hide b'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  const marks = () => page.evaluate(() => {
    const drawn = (e: Element | null) => !!e && !e.closest('[display="none"]') && (e as SVGGraphicsElement).getBBox().width > 0;
    return {
      note: document.querySelector('#d1 [data-ms-note="b"]')?.textContent ?? null,
      flag: drawn(document.querySelector('#d1 [data-ms-flag="b"]')),
      places: Array.from(document.querySelectorAll('#d1 .ms-cell')).filter(drawn).length,
    };
  });
  await at(page, 1);
  expect(await marks()).toEqual({ note: 'waiting', flag: true, places: 2 });
  await at(page, 2);
  expect(await marks()).toEqual({ note: '', flag: false, places: 0 });
});

test('when a node with a busy bar is hidden, the bar and what it has filled are not drawn either', async ({ page, site }) => {
  // The bar runs for three steps; the node is hidden in the second.
  const source = ['flowchart LR', '  a[One] --> b[Two] --> c[Three]', '  %% @step One', '  %% @do busy b 3 working', '  %% @step Two', '  %% @do hide b', '  %% @step Three', '  %% @do focus a'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  const bar = () => page.evaluate(() => {
    const drawn = (e: Element | null) => !!e && !e.closest('[display="none"]') && (e as SVGGraphicsElement).getBBox().width > 0;
    // Each node has a bar: its own is the second, after the one of the node written first.
    return { track: drawn(document.querySelectorAll('#d1 .ms-track')[1] ?? null), fill: drawn(document.querySelectorAll('#d1 .ms-fill')[1] ?? null) };
  });
  await at(page, 0);
  expect(await bar(), 'before the bar starts').toEqual({ track: false, fill: false });
  await at(page, 1);
  expect(await bar(), 'the node is shown').toEqual({ track: true, fill: true });
  await at(page, 2);
  expect(await bar(), 'the node is hidden while the bar still runs').toEqual({ track: false, fill: false });
  await at(page, 3, 0.5);
  expect(await bar(), 'the node stays hidden').toEqual({ track: false, fill: false });
  await at(page, 1);
  expect(await bar(), 'going back to the step before it is hidden').toEqual({ track: true, fill: true });
});

/**
 * Where Mermaid draws a part of each kind lit in 0.3.0 for the first time: its lines, the script that
 * lights it, and a selector for the shapes it draws itself (the lines it has when nothing is lit).
 */
const OUTLINED: { kind: string; lines: string[]; own: string }[] = [
  { kind: 'a wedge of a pie chart', lines: ['pie', '  "A" : 30', '  "B" : 70', '  %% @step s', '  %% @do focus #1'], own: 'path.pieCircle' },
  { kind: 'a curve of a radar chart', lines: ['radar-beta', '  axis a, b, c', '  curve x{1, 2, 3}', '  %% @step s', '  %% @do focus x'], own: '[class^="radarCurve"]' },
  { kind: 'the lens of an overlap', lines: ['venn-beta', '  set A', '  set B', '  union A,B["Both"]', '  %% @step s', '  %% @do focus "Both"'], own: 'path' },
  { kind: 'a field of a packet diagram', lines: ['packet-beta', '  0-23: "Head"', '  24-47: "Across"', '  %% @step s', '  %% @do focus #2'], own: 'rect.packetBlock' },
  { kind: 'a leaf of a treemap', lines: ['treemap-beta', '"S"', '    "a": 1', '    "b": 2', '  %% @step s', '  %% @do focus "a"'], own: 'rect.treemapLeaf' },
  { kind: 'a point of a quadrant chart', lines: ['quadrantChart', '  x-axis L --> R', '  y-axis D --> U', '  A: [0.3, 0.6]', '  %% @step s', '  %% @do focus "A"'], own: 'circle' },
];

for (const { kind, lines, own } of OUTLINED) {
  test(`when ${kind} is lit, its outline is drawn with a line thicker than the one the part has when nothing is lit, not by colour alone`, async ({ page, site }) => {
    await open(page, site, lines.join('\n'));
    expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
    // How thick each line is on screen: the width it is given, times how much the drawing is scaled.
    const widths = (own: string) => page.evaluate((sel) => {
      const onScreen = (e: Element) => {
        const m = (e as SVGGraphicsElement).getScreenCTM()!;
        return parseFloat(getComputedStyle(e).strokeWidth) * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
      };
      const outline = Array.from(document.querySelectorAll('#d1 .ms-outline:not([display="none"])'));
      return {
        outlines: outline.length,
        // The line in the colour of the part, and the wider line under it that sets it off from what is behind.
        trace: outline.flatMap((o) => Array.from(o.querySelectorAll('.ms-trace')).map(onScreen)),
        halo: outline.flatMap((o) => Array.from(o.querySelectorAll('.ms-halo')).map(onScreen)),
        own: Array.from(document.querySelectorAll(`#d1 svg ${sel}`)).filter((e) => !e.closest('.ms-overlay')).map(onScreen),
      };
    }, own);
    await at(page, 0);
    expect((await widths(own)).outlines, 'nothing is lit before the step').toBe(0);
    await at(page, 1);
    const lit = await widths(own);
    expect(lit.outlines, 'the part is outlined').toBeGreaterThan(0);
    expect(lit.own.length, `the shapes ${own} are found`).toBeGreaterThan(0);
    expect(lit.trace.length).toBeGreaterThan(0);
    for (const w of lit.trace) expect(w, 'the line of the outline, in px').toBeCloseTo(2.5, 1);
    // The outline as a whole, the line under the one in colour included, is wider than any line the part has by itself
    // (the leaves of a treemap have a line of 3px, wider than the 2.5px one in colour but not than the 4.5px under it).
    for (const w of lit.halo) expect(w, 'the outline with the line under it').toBeGreaterThan(Math.max(...lit.own));
  });
}

/** What a Gantt chart shows, read from the page, not by the library: each bar (by the ID of its task) and each text, and whether it can be seen. */
const drawnGantt = (page: Page) => page.evaluate(() => {
  const svg = document.querySelector('#d1 svg') as SVGSVGElement;
  const seen = (e: Element) => getComputedStyle(e).visibility === 'visible';
  const bars: Record<string, boolean> = {};
  for (const r of Array.from(svg.querySelectorAll('rect.task'))) bars[r.id.slice(svg.id.length + 1)] = seen(r);
  const texts: Record<string, boolean> = {};
  // A text broken into lines is one tspan for each line.
  const said = (t: Element) => (t.querySelector('tspan') ? Array.from(t.querySelectorAll('tspan')).map((l) => l.textContent ?? '').join(' ') : t.textContent ?? '');
  for (const t of Array.from(svg.querySelectorAll('text.sectionTitle, text[id$="-text"]'))) texts[said(t).replace(/\s+/g, ' ').trim()] = seen(t);
  return { bars, texts };
});

const SECTION_TITLES: [string, string, string][] = [
  ['a title broken with <br>', 'section Design<br>phase', 'Design phase'],
  ['a title with an entity', 'section R#amp;D', 'R&D'],
  ['the word "Section" in capitals, which Mermaid reads too', 'Section Design', 'Design'],
];

for (const [what, line, title] of SECTION_TITLES) {
  test(`when a Gantt section is written with ${what}, hiding it hides its tasks, and only those`, async ({ page, site }) => {
    const source = ['gantt', '  dateFormat YYYY-MM-DD', `  ${line}`, '    Draw :d1, 2024-01-01, 2d', '  section Build', '    Make :b1, 2024-01-03, 2d', '  %% @step One', `  %% @do hide "${title}"`, '  %% @step Two', `  %% @do show "${title}"`, '  %% @do hide "Build"'].join('\n');
    await open(page, site, source);
    expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
    await at(page, 1);
    expect(await drawnGantt(page)).toEqual({ bars: { d1: false, b1: true }, texts: { [title]: false, Draw: false, Build: true, Make: true } });
    await at(page, 2);
    expect(await drawnGantt(page)).toEqual({ bars: { d1: true, b1: false }, texts: { [title]: true, Draw: true, Build: false, Make: false } });
  });
}

const GANTT_LINES: [string, string[]][] = [
  ['a description over several lines with a colon in it', ['  accDescr {', '    Note: the plan for March', '  }']],
  ['a comment line that starts with one "%"', ['  % todo: more tasks']],
  ['a directive over several lines among the tasks', ['  %%{', '  init: { "theme": "forest" }', '  }%%']],
  ['a task whose name starts with "weekday"', ['  weekday review :w1, 2024-01-05, 2d']],
];

for (const [what, lines] of GANTT_LINES) {
  test(`when a Gantt chart has ${what}, its tasks are read as Mermaid reads them, and #n names the task written n-th`, async ({ page, site }) => {
    const source = ['gantt', '  dateFormat YYYY-MM-DD', '  section Plan', '    First :p1, 2024-01-01, 2d', ...lines, '    Second :p2, 2024-01-03, 2d', '  %% @step One', '  %% @do hide #2'].join('\n');
    await open(page, site, source);
    expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
    await at(page, 1);
    const { bars } = await drawnGantt(page);
    const second = lines.some((l) => l.includes('weekday review')) ? 'w1' : 'p2';
    expect(Object.entries(bars).filter(([, shown]) => !shown).map(([id]) => id)).toEqual([second]);
  });
}

/**
 * Gantt sources that Mermaid reads otherwise than line by line, in two places that make up for
 * each other in the number of tasks: a word at the end of a line takes the next line as its value,
 * a line holds two statements, a directive ends at a line separator.
 */
const GANTT_READ_OTHERWISE: [string, string[]][] = [
  ['a title on the next line and two tasks on one line', ['  title', '  Fake :2024-01-01, 1d', '  section S', '  Named :a, 2024-01-02, 1d', '  Real :2024-01-03, 1d; Extra :2024-01-04, 1d']],
  ['an accessible title on the next line and a task after "#"', ['  accTitle:', '  Fake :2024-01-01, 1d', '  section S', '  Named :a, 2024-01-02, 1d', '  Real :2024-01-03, 1d # Extra :2024-01-04, 1d']],
  ['an accessible description on the next line and a task after a link', ['  accDescr:', '  Fake :2024-01-01, 1d', '  section S', '  Named :a, 2024-01-02, 1d', '  Real :2024-01-03, 1d', '  click a href "https://example.com/" Extra :2024-01-04, 1d']],
  ['a title on the next line and a task after a description in braces', ['  title', '  Fake :2024-01-01, 1d', '  section S', '  Named :a, 2024-01-02, 1d', '  Real :2024-01-03, 1d', '  accDescr { d } Extra :2024-01-04, 1d']],
  ['a directive ended by a line separator and a title on the next line', ['  %%{init: {}}\u2028', '  Extra :2024-01-01, 1d', '  %% }%%', '  section S', '  Named :a, 2024-01-02, 1d', '  title', '  Fake :2024-01-03, 1d']],
];

for (const [what, lines] of GANTT_READ_OTHERWISE) {
  test(`when a Gantt source has ${what}, which make up for each other, #n is number-unavailable rather than naming another task`, async ({ page, site }) => {
    const source = ['gantt', '  dateFormat YYYY-MM-DD', ...lines, '  %% @step s1', '  %% @do focus #1', '  %% @step s2', '  %% @do hide #2'].join('\n');
    await open(page, site, source);
    const steps = lines.length + 3;
    expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line]))).toEqual([['number-unavailable', steps + 1], ['number-unavailable', steps + 3]]);
    await at(page, 2);
    expect(Object.values((await drawnGantt(page)).bars).every((shown) => shown)).toBe(true);
  });
}

test('when a Gantt source has a section whose title is on the next line and a title that takes the next section, each section hides the tasks Mermaid drew in it', async ({ page, site }) => {
  const source = ['gantt', '  dateFormat YYYY-MM-DD', '  section X', '  A :a, 2024-01-01, 1d', '  section', '  Y', '  B :b, 2024-01-02, 1d', '  title', '  section Z', '  C :c, 2024-01-03, 1d', '  %% @step s1', '  %% @do hide "X"', '  %% @step s2', '  %% @do show "X"', '  %% @do hide "Y"', '  %% @step s3', '  %% @do show "Y"', '  %% @do hide "Z"'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line]))).toEqual([['unknown-text', 18]]);
  await at(page, 1);
  expect((await drawnGantt(page)).bars).toEqual({ a: false, b: true, c: true });
  await at(page, 2);
  expect((await drawnGantt(page)).bars).toEqual({ a: true, b: false, c: false });
});

test('when a Gantt source has a section with no title to show and a section whose title is on the next line, hiding that section hides its task only', async ({ page, site }) => {
  const source = ['gantt', '  dateFormat YYYY-MM-DD', '  section <br>', '  A :a, 2024-01-01, 1d', '  section', '  Y', '  B :b, 2024-01-02, 1d', '  %% @step s1', '  %% @do hide "Y"'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  await at(page, 1);
  expect((await drawnGantt(page)).bars).toEqual({ a: true, b: false });
});

test('when two cards of a kanban board, two nodes of a mindmap or two curves of a radar chart are given one ID, naming that ID is ambiguous-id, and they are named by number', async ({ page, site }) => {
  const sources: [string, string][] = [
    [['kanban', '  todo[To do]', '    x[One]', '    x[Two]', '  %% @step s', '  %% @do focus x', '  %% @do focus #2'].join('\n'), 'Line 6: @do focus: "x" is the ID of 2 cards (#1 and #2): name the one you mean by its number or its text in quotes, or give it another ID in Mermaid'],
    [['mindmap', '  root', '    x[One]', '    x[Two]', '  %% @step s', '  %% @do focus x', '  %% @do focus #3'].join('\n'), 'Line 6: @do focus: "x" is the ID of 2 nodes (#2 and #3): name the one you mean by its number or its text in quotes, or give it another ID in Mermaid'],
    [['radar-beta', '  axis a["A"], b["B"], c["C"]', '  curve x["One"]{1, 2, 3}', '  curve x["Two"]{3, 2, 1}', '  %% @step s', '  %% @do focus x', '  %% @do focus #2'].join('\n'), 'Line 6: @do focus: "x" is the ID of 2 curves (#1 and #2): name the one you mean by its number or its text in quotes, or give it another ID in Mermaid'],
  ];
  for (const [source, message] of sources) {
    await open(page, site, source);
    expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.text]))).toEqual([['ambiguous-id', message]]);
    await at(page, 1);
    expect(Object.values(await seen(page)).filter((p) => p.outlined).map((p) => p.text)).toEqual(['Two']);
  }
});

test('when a Gantt chart has a section with no task, or its source asks for a compact chart whose tasks do not share rows, #n names the task written n-th', async ({ page, site }) => {
  const empty = ['gantt', '  dateFormat YYYY-MM-DD', '  section Empty', '  section Full', '    One :a, 2024-01-01, 1d', '    Two :b, 2024-01-02, 1d', '  %% @step s', '  %% @do hide #2'].join('\n');
  const compact = ['---', 'displayMode: compact', '---', 'gantt', '  dateFormat YYYY-MM-DD', '  section S', '    Late :b, 2024-01-05, 5d', '    Early :a, 2024-01-01, 20d', '  %% @step s', '  %% @do hide #1'].join('\n');
  for (const [source, hidden] of [[empty, 'b'], [compact, 'b']] as const) {
    await open(page, site, source);
    expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
    await at(page, 1);
    const { bars } = await drawnGantt(page);
    expect(Object.entries(bars).filter(([, shown]) => !shown).map(([id]) => id)).toEqual([hidden]);
  }
});

test('when two Gantt tasks are given one ID, each bar is hidden with its own text, and naming that ID is ambiguous-id', async ({ page, site }) => {
  const source = ['gantt', '  dateFormat YYYY-MM-DD', '  section A', '    t1 :x, 2024-01-01, 1d', '  section B', '    t2 :x, 2024-01-02, 1d', '  %% @step One', '  %% @do hide #1', '  %% @step Two', '  %% @do show #1', '  %% @do hide #2', '  %% @step Three', '  %% @do focus x'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line, e.text]))).toEqual([
    ['ambiguous-id', 13, 'Line 13: @do focus: "x" is the ID of 2 tasks (#1 and #2): name the one you mean by its number or its text in quotes, or give it another ID in Mermaid'],
  ]);
  /** Each bar, by its place from the top, and each text, with whether it can be seen. */
  const bars = () => page.evaluate(() => {
    const svg = document.querySelector('#d1 svg') as SVGSVGElement;
    const seen = (e: Element) => getComputedStyle(e).visibility === 'visible';
    const rects = Array.from(svg.querySelectorAll('rect.task')).sort((a, b) => a.getBoundingClientRect().y - b.getBoundingClientRect().y);
    const texts = Array.from(svg.querySelectorAll('text[id$="-text"]'));
    return { bars: rects.map(seen), texts: Object.fromEntries(texts.map((t) => [(t.textContent ?? '').trim(), seen(t)])) };
  });
  await at(page, 1);
  expect(await bars()).toEqual({ bars: [false, true], texts: { t1: false, t2: true } });
  await at(page, 2);
  expect(await bars()).toEqual({ bars: [true, false], texts: { t1: true, t2: false } });
});

test('when two Gantt tasks of one name are drawn in another order than written (a compact chart), #n names each by the ID written for it', async ({ page, site }) => {
  const source = ['gantt', '  dateFormat YYYY-MM-DD', '  section S', '    Build :b2, 2024-01-05, 10d', '    Build :b1, 2024-01-01, 10d', '  %% @step One', '  %% @do hide #1', '  %% @step Two', '  %% @do show #1', '  %% @do hide #2'].join('\n');
  await openWith(page, site, source, { gantt: { displayMode: 'compact' } });
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  await at(page, 1);
  expect((await drawnGantt(page)).bars).toEqual({ b1: true, b2: false });
  await at(page, 2);
  expect((await drawnGantt(page)).bars).toEqual({ b1: false, b2: true });
});

/** The bands behind the rows of a Gantt chart, from the top, and whether each can be seen (read from the page). */
const drawnRows = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg rect.section')).sort((a, b) => a.getBoundingClientRect().y - b.getBoundingClientRect().y).map((r) => getComputedStyle(r).visibility === 'visible'));

test('when a Gantt chart writes two sections of one title, the tasks of both are hidden with it, with the bands of their rows', async ({ page, site }) => {
  const source = ['gantt', '  dateFormat YYYY-MM-DD', '  section A', '    a1 :2024-01-01, 2d', '  section B', '    b1 :2024-01-03, 2d', '  section A', '    a2 :2024-01-05, 2d', '  %% @step One', '  %% @do hide "A"'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  expect(await drawnRows(page)).toEqual([true, true, true]);
  await at(page, 1);
  expect(await drawnGantt(page)).toEqual({ bars: { task1: false, task2: true, task3: false }, texts: { A: false, B: true, a1: false, b1: true, a2: false } });
  expect(await drawnRows(page)).toEqual([false, true, false]);
});

test('when a Gantt chart has a section with no title to show before a titled one, hiding the titled one hides its tasks only, and #n names the task written n-th', async ({ page, site }) => {
  const source = ['gantt', '  dateFormat YYYY-MM-DD', '  section <br>', '    a1 :a1, 2024-01-01, 2d', '  section B', '    b1 :b1, 2024-01-03, 2d', '  %% @step One', '  %% @do hide "B"', '  %% @step Two', '  %% @do show "B"', '  %% @do hide #1'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  await at(page, 1);
  expect((await drawnGantt(page)).bars).toEqual({ a1: true, b1: false });
  expect(await drawnRows(page)).toEqual([true, false]);
  await at(page, 2);
  expect((await drawnGantt(page)).bars).toEqual({ a1: false, b1: true });
});

test('when a class is named like a part that is not a node (a name in backquotes), the script names that class, not the namespace around it', async ({ page, site }) => {
  const source = ['classDiagram', '  namespace NS {', '    class `@group:1`', '    class C', '  }', '  class B', '  B <|-- `@group:1`', '  %% @step One', '  %% @do hide @group:1'].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  await at(page, 1);
  const shown = await page.evaluate(() => ({
    classes: Array.from(document.querySelectorAll('#d1 svg g.node')).map((n) => [n.querySelector('.label-group')?.textContent?.trim(), getComputedStyle(n).visibility]).sort(),
    namespace: Array.from(document.querySelectorAll('#d1 svg g.cluster')).map((g) => getComputedStyle(g).visibility),
  }));
  expect(shown).toEqual({ classes: [['@group:1', 'hidden'], ['B', 'visible'], ['C', 'visible']], namespace: ['visible'] });
});

test('when a composite state is hidden, the transitions to and from it and inside it are hidden too', async ({ page, site }) => {
  const source = [
    'stateDiagram-v2', '  [*] --> Idle', '  state Busy {', '    Load --> Run', '  }', '  Idle --> Busy: start', '  Busy --> Idle: stop',
    '  %% @step One', '  %% @do hide Busy',
  ].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  await at(page, 1);
  const lines = await drawnLines(page);
  expect(lines.edges).toBe(1);
  expect(lines.labels).toEqual([]);
  expect(lines.groups).toBe(0);
});

test('when a block that holds blocks is hidden, the arrows to and from it, and its blocks, are hidden too', async ({ page, site }) => {
  const source = [
    'block-beta', '  columns 3', '  a["A"] space b["B"]', '  block:grp:2', '    columns 2', '    c["C"] d["D"]', '  end', '  f["F"]', '  a --> grp', '  grp --> f', '  a --> b',
    '  %% @step One', '  %% @do hide grp',
  ].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  await at(page, 1);
  expect((await drawnLines(page)).edges).toBe(1);
  const blocks = await page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg g.node')).filter((n) => getComputedStyle(n).visibility === 'visible').map((n) => n.textContent?.trim()).sort());
  expect(blocks).toEqual(['A', 'B', 'F']);
});

/** Opens a page whose Mermaid is set up with `config` (as `mermaid.initialize` takes it). */
const openWith = async (page: Page, site: { open(html: string): Promise<void> }, source: string, config: Record<string, unknown>) => {
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false, deterministicIds: true, ...config }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
};

test('when the page draws a Gantt chart compact and its tasks overlap (each on a row of its own, in the order of their start), #n still names the task written n-th', async ({ page, site }) => {
  const source = ['gantt', '  dateFormat YYYY-MM-DD', '  section S', '    a1 :a1, 2024-01-05, 5d', '    a2 :a2, 2024-01-01, 20d', '    a3 :a3, 2024-01-03, 10d', '  %% @step s1', '  %% @do focus #1', '  %% @step s2', '  %% @do focus #3'].join('\n');
  await openWith(page, site, source, { gantt: { displayMode: 'compact' } });
  expect(await page.evaluate(() => window.__T.shownErrors('d1'))).toEqual([]);
  const outlined = async () => Object.values(await seen(page)).filter((p) => p.outlined).map((p) => p.text);
  await at(page, 1);
  expect(await outlined()).toEqual(['a1']);
  await at(page, 2);
  expect(await outlined()).toEqual(['a3']);
});

test('when the page draws a Gantt chart compact and its tasks share rows, #n is number-unavailable when the diagram is drawn, though the source does not say compact', async ({ page, site }) => {
  const source = ['gantt', '  dateFormat YYYY-MM-DD', '  section S', '    one :a, 2024-01-01, 2d', '    two :b, 2024-01-04, 2d', '  %% @step s', '  %% @do focus #1', '  %% @do focus a'].join('\n');
  await openWith(page, site, source, { gantt: { displayMode: 'compact' } });
  const errors = await page.evaluate(() => window.__T.shownErrors('d1'));
  expect(errors.map((e) => [e.kind, e.line])).toEqual([['number-unavailable', 7]]);
  expect(errors[0]!.text).toContain('displayMode compact');
});

test('when a Gantt chart is attached with a source whose tasks are not those drawn, #n cannot be used and says why, and its parts are still named by ID and by text', async ({ page, site }) => {
  await open(page, site, kindExample('gantt'));
  const other = ['gantt', '  dateFormat YYYY-MM-DD', '  section Plan', '    Something else :x9, 2026-03-02, 3d', '  %% @step s', '  %% @do focus #1', '  %% @do focus t1 "Release"'].join('\n');
  const errors = await page.evaluate((src) => {
    const host = document.getElementById('d1') as HTMLElement;
    window.mermaidStepper.attach(host, src);
    window.mermaidStepper.get(host)!.goto(1);
    return window.__T.shownErrors('d1').map((e) => [e.kind, e.line, e.text]);
  }, other);
  expect(errors).toEqual([['number-unavailable', 6, expect.stringContaining('the tasks Mermaid drew could not be matched with those the source writes')]]);
  expect(shownKeys(await seen(page), (p) => p.outlined).length).toBe(2);
});

/** For each kind numbered in the order written, a source and settings of the page that change how Mermaid draws it, with the texts of the parts #1, #2, … */
const SETTINGS: { name: string; source: string; config: Record<string, unknown>; role: string; texts: string[] }[] = [
  { name: 'git graph with parallel commits, no branch labels, unrotated labels and main placed second', source: ['gitGraph', '  commit id: "a"', '  branch dev', '  commit id: "b"', '  checkout main', '  commit id: "c"', '  checkout dev', '  commit id: "d"', '  %% @step s'].join('\n'), config: { gitGraph: { parallelCommits: true, showBranches: false, rotateCommitLabel: false, mainBranchOrder: 2 } }, role: 'commit', texts: ['a', 'b', 'c', 'd'] },
  { name: 'sequence diagram without mirrored actors, with right angles, wrapping and numbers', source: ['sequenceDiagram', '  A->>B: one', '  B->>A: two', '  A->>A: three', '  %% @step s'].join('\n'), config: { sequence: { mirrorActors: false, rightAngles: true, wrap: true, showSequenceNumbers: true } }, role: 'message', texts: ['one', 'two', 'three'] },
  { name: 'timeline without many colours', source: ['timeline', '  2021 : a', '  2022 : b', '  2023 : c', '  %% @step s'].join('\n'), config: { timeline: { disableMulticolor: true } }, role: 'time point', texts: ['2021', '2022', '2023'] },
  { name: 'user journey with other margins', source: ['journey', '  section S', '    First: 3: Me', '    Second: 5: Me', '    Third: 1: Me', '  %% @step s'].join('\n'), config: { journey: { leftMargin: 300, taskMargin: 80 } }, role: 'task', texts: ['First', 'Second', 'Third'] },
  { name: 'kanban board with a ticket address and another section width', source: ['kanban', '  todo[To do]', '    t2[Second written]@{ ticket: 2 }', '    t1[First written]@{ ticket: 1 }', '  done[Done]', '    t3[Third]', '  %% @step s'].join('\n'), config: { kanban: { ticketBaseUrl: 'https://example.com/#TICKET#', sectionWidth: 300 } }, role: 'card', texts: ['Second written', 'First written', 'Third'] },
  { name: 'Gantt chart with the axis on top', source: ['gantt', '  dateFormat YYYY-MM-DD', '  section S', '    Late :b, 2024-01-05, 2d', '    Early :a, 2024-01-01, 2d', '  %% @step s'].join('\n'), config: { gantt: { topAxis: true } }, role: 'task', texts: ['Late', 'Early'] },
];

for (const { name, source, config, role, texts } of SETTINGS) {
  test(`when the page draws a ${name}, the parts are numbered in the order the source writes them`, async ({ page, site }) => {
    await openWith(page, site, source, config);
    const numbered = await page.evaluate((r) => {
      const map = window.__T.readDiagram(document.querySelector('#d1 svg') as SVGSVGElement)!;
      return map.parts.filter((p) => p.role === r).sort((a, b) => (a.number ?? 0) - (b.number ?? 0)).map((p) => p.text);
    }, role);
    expect(numbered).toEqual(texts);
  });
}

test('when a script has instructions but no step, the controls show an empty list of steps, and pressing Next, Previous and Play changes nothing (total is 0)', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: ['flowchart LR\n  a --> b\n  %% @note a "waiting"'], harness: true }));
  await waitForDiagrams(page);
  await expect(page.locator('#d1 [data-ms-part="next"]')).toHaveCount(1);
  expect(await page.locator('#d1 [data-ms-part="steps"] li').count()).toBe(0);
  const before = await page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }));
  expect(before).toMatchObject({ step: 0, total: 0, playing: false });
  for (const part of ['next', 'prev', 'play']) await page.locator(`#d1 [data-ms-part="${part}"]`).click();
  expect(await page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toEqual(before);
});

test('when a script writes @title and @claim, they are shown; when it writes neither, there is no element for them', async ({ page, site }) => {
  const base = 'flowchart LR\n  a --> b\n  %% @step Go\n  %% @do focus a';
  await site.open(scriptPage({ diagrams: [`${base}\n  %% @title The title\n  %% @claim What this shows`, base] }));
  await waitForDiagrams(page);
  await expect(page.locator('#d1 [data-ms-part="title"]')).toHaveText('The title');
  await expect(page.locator('#d1 [data-ms-part="claim"]')).toHaveText('What this shows');
  expect(await page.locator('#d2 [data-ms-part="title"], #d2 [data-ms-part="claim"]').count()).toBe(0);
});

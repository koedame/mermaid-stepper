import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, waitForDone, ROOT } from './support/fixtures';
import { scriptPage } from './support/pages';

const example = (name: string): string => readFileSync(path.join(ROOT, 'examples', `${name}.mmd`), 'utf8').trimEnd();
const LOGIN = example('sequence-login');
const ALT = example('sequence-alt');

type Page = import('@playwright/test').Page;

async function open(page: Page, site: { open(html: string): Promise<void> }, source: string): Promise<void> {
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
}
const go = (page: Page, step: number, t = 1) => page.evaluate(([s, tt]) => window.mermaidStepper.players[0]!.goto(s!, tt!), [step, t]);

/** Where an item is, and where message `n` (counted from 1) ends on its receiver's life line, in the units of the SVG. */
const seen = (page: Page, item: string, n: number) => page.evaluate(([id, k]) => {
  const svg = document.querySelector('#d1 svg') as SVGSVGElement;
  const message = svg.querySelectorAll('[data-et="message"]')[(k as number) - 1] as SVGGeometryElement;
  const to = message.getAttribute('data-to');
  const life = svg.querySelector(`line[data-et="life-line"][data-id="${to}"]`) as SVGLineElement;
  const length = message.getTotalLength();
  const end = message.getPointAtLength(length);
  const it = window.__T.items('#d1')[id as string];
  return { x: it?.x ?? NaN, y: it?.y ?? NaN, visible: it?.visible ?? false, lifeX: Number(life.getAttribute('x1')), endY: end.y };
}, [item, n] as const);

/** The step each item of the login sample ends at, and the message it ends on. */
const LOGIN_RIDES: [number, string, number][] = [[1, 'P', 1], [2, 'Q', 2], [3, 'Q', 3], [4, 'P', 4], [5, 'S', 5], [6, 'S', 6], [7, 'G', 7]];

test('when an item rides a message of a sequence diagram, it waits beside the life line of the receiver, at the height the arrow ends, once the step has finished', async ({ page, site }) => {
  await open(page, site, LOGIN);
  expect(await page.evaluate(() => window.mermaidStepper.players[0]!.errors)).toEqual([]);
  for (const [step, item, n] of LOGIN_RIDES) {
    await go(page, step);
    const at = await seen(page, item, n);
    expect(at.visible, `${item} at step ${step}`).toBe(true);
    // Beside the life line (the tag is up to 80 wide), not on the arrow's path.
    expect(Math.abs(at.x - at.lifeX), `${item} at step ${step}: distance from the life line`).toBeGreaterThan(20);
    expect(Math.abs(at.x - at.lifeX), `${item} at step ${step}: distance from the life line`).toBeLessThan(90);
    expect(Math.abs(at.y - at.endY), `${item} at step ${step}: height of the arrow's end`).toBeLessThan(20);
  }
});

test('when an item rides a message, it travels from the sender along the message: halfway through the step it is between the two life lines', async ({ page, site }) => {
  await open(page, site, LOGIN);
  await go(page, 2, 0.5);
  const xs = await page.evaluate(() => {
    const svg = document.querySelector('#d1 svg') as SVGSVGElement;
    const lives = Array.from(svg.querySelectorAll('line[data-et="life-line"]')).map((l) => Number(l.getAttribute('x1'))).sort((a, b) => a - b);
    return { q: window.__T.items('#d1')['Q']!, from: lives[1]!, to: lives[2]! };
  });
  expect(xs.q.visible).toBe(true);
  expect(xs.q.x).toBeGreaterThan(xs.from);
  expect(xs.q.x).toBeLessThan(xs.to);
});

test('when messages are hidden with @hide and items ride them, each appears at the step it is ridden and stays', async ({ page, site }) => {
  await open(page, site, LOGIN);
  const messages = () => page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg [data-et="message"]')).map((m) => window.__T.isSeen(m)));
  await go(page, 1);
  expect(await messages()).toEqual([true, false, false, false, false, false, false]);
  await go(page, 3);
  expect(await messages()).toEqual([true, true, true, false, false, false, false]);
  await go(page, 7);
  expect(await messages()).toEqual([true, true, true, true, true, true, true]);
});

test('when an item rides a message, the message and the activation bar it ends at are lit, and a script that rides nothing lights neither', async ({ page, site }) => {
  await open(page, site, LOGIN);
  const lit = () => page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg [data-ms-outline]')).filter((g) => Array.from(g.children).some((c) => window.__T.isSeen(c))).map((g) => g.getAttribute('data-ms-outline') as string).sort());
  await go(page, 1);
  // The item appears at the browser, the sender; the bar is the one on the server, where the arrow ends.
  expect(await lit()).toEqual(['@bar:1', '@message:1', '@participant:1']);
  await go(page, 2);
  // The message goes from the server to the database: no bar at the database.
  expect(await lit()).toEqual(['@message:2', '@participant:2']);
  const plain = ['sequenceDiagram', '  participant A', '  participant B', '  activate B', '  A->>B: one', '  loop twice', '  B->>A: two', '  end', '  deactivate B', '  %% @step s', '  %% @do focus #1 #2'].join('\n');
  await open(page, site, plain);
  await go(page, 1);
  expect(await lit()).toEqual(['@message:1', '@message:2']);
});

test('when an item rides a message in an alt, the frame round it and the title of its section are lit, and the message it did not take is dashed with a ×', async ({ page, site }) => {
  await open(page, site, ALT);
  expect(await page.evaluate(() => window.mermaidStepper.players[0]!.errors)).toEqual([]);
  const lit = () => page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg [data-ms-outline]')).filter((g) => Array.from(g.children).some((c) => window.__T.isSeen(c))).map((g) => g.getAttribute('data-ms-outline') as string).sort());
  await go(page, 1);
  // The charge is sent before the alt starts.
  expect(await lit()).toEqual(['@message:1', '@participant:1']);
  await go(page, 2);
  expect(await lit()).toEqual(['@frame:1', '@message:1', '@message:2', '@participant:2', '@section:1']);
  const untaken = await page.evaluate(() => ({
    dashed: Array.from(document.querySelectorAll('#d1 svg .ms-line-alt')).filter((e) => window.__T.isSeen(e)).length,
    crosses: Array.from(document.querySelectorAll('#d1 svg .ms-x')).filter((e) => window.__T.isSeen(e)).length,
  }));
  expect(untaken).toEqual({ dashed: 1, crosses: 1 });
  await go(page, 4);
  expect(await lit()).toEqual(['@message:2', '@message:3', '@message:6']);
});

test('when an item rides a message its participant does not send, the mistake is wrong-sender and is listed with the diagram', async ({ page, site }) => {
  const source = LOGIN.replace('  %% @do P -> #1', '  %% @do P -> #1\n  %% @step Wrong\n  %% @do P -> #2');
  await open(page, site, source);
  const errors = await page.evaluate(() => window.mermaidStepper.players[0]!.errors.map((e) => e.kind));
  expect(errors).toContain('wrong-sender');
  const shown = await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind));
  expect(shown).toContain('wrong-sender');
});

test('when a script rides a message in a sequence diagram, @cap and busy are unsupported-event', async ({ page, site }) => {
  await open(page, site, ['sequenceDiagram', '  A->>B: hi', '  %% @cap A 2', '  %% @step s', '  %% @do busy A', '  %% @do P -> #1'].join('\n'));
  const kinds = await page.evaluate(() => window.mermaidStepper.players[0]!.errors.map((e) => e.kind));
  expect(kinds).toEqual(['unsupported-event', 'unsupported-event']);
});

for (const to of ['#2', 'D']) {
  test(`when an item rides a message and comes back and then goes on to ${to === 'D' ? 'a participant' : 'another message'} in one event, the mistake is bad-do on the line, and it stays where it was`, async ({ page, site }) => {
    const source = LOGIN.replace('  %% @do P -> #1', `  %% @do P ~> #1 -> ${to}`);
    await open(page, site, source);
    const line = source.split('\n').findIndex((l) => l.includes(`P ~> #1 -> ${to}`)) + 1;
    const errors = await page.evaluate(() => window.mermaidStepper.players[0]!.errors.map((e) => [e.kind, e.line, e.message]));
    expect(errors).toEqual([['bad-do', line, expect.stringContaining('it cannot go on to another part')]]);
    expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => [e.kind, e.line]))).toEqual([['bad-do', line]]);
    // The event is dropped, so the item is not on the diagram after the first step.
    await go(page, 1);
    expect(await page.evaluate(() => window.__T.items('#d1')['P']?.visible ?? false)).toBe(false);
  });

  test(`when a pushed step has an item ride a message and come back and then go on to ${to === 'D' ? 'a participant' : 'another message'}, the mistake is bad-do, and the step is added without the event`, async ({ page, site }) => {
    await open(page, site, LOGIN);
    const result = await page.evaluate((target) => {
      const p = window.mermaidStepper.players[0]!;
      const before = p.state.total;
      p.push({ name: 'Back and on', do: [`Z ~> #5 -> ${target}`] });
      return { added: p.state.total - before, errors: p.errors.map((e) => [e.kind, e.line, e.message]) };
    }, to);
    expect(result.added).toBe(1);
    expect(result.errors).toEqual([['bad-do', null, expect.stringContaining('it cannot go on to another part')]]);
    expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['bad-do']);
    await go(page, 8);
    expect(await page.evaluate(() => window.__T.items('#d1')['Z']?.visible ?? false)).toBe(false);
  });
}

test('when items are put at the participants of a sequence diagram, each waits beside the box of its participant (to the right, or to the left where the next participant is too near), or above it where neither side has room, and none waits under the box', async ({ page, site }) => {
  const source = [
    'sequenceDiagram',
    '  participant B as Browser',
    '  participant A as App server',
    '  participant D as Database',
    '  B->>A: ask',
    '  A->>D: look up',
    '  D-->>A: answer',
    '  A-->>B: reply',
    '  %% @item X at=B w=60',
    '  %% @item Y at=A w=60',
    '  %% @item W at=D w=60',
    '  %% @step one',
    '  %% @do focus #1',
  ].join('\n');
  await open(page, site, source);
  expect(await page.evaluate(() => window.mermaidStepper.players[0]!.errors)).toEqual([]);
  await go(page, 0);
  const at = await page.evaluate(() => {
    const boxes = window.__T.nodes('#d1');
    const items = window.__T.items('#d1');
    const ids = Object.keys(boxes).filter((id) => id.startsWith('@participant:')).sort();
    // The participants in the order written (B, A, D) and the item put at each.
    return ['X', 'Y', 'W'].map((item, k) => {
      const box = boxes[ids[k] as string]!;
      const it = items[item]!;
      return { item, visible: it.visible, right: it.x - box.x1, left: box.x0 - it.x, above: box.y0 - it.y, below: it.y - box.y1, off: it.y - (box.y0 + box.y1) / 2, across: it.x - (box.x0 + box.x1) / 2 };
    });
  });
  const [x, y, w] = at as [typeof at[0], typeof at[0], typeof at[0]];
  for (const a of at) {
    expect(a.visible, `${a.item} is on the diagram`).toBe(true);
    expect(a.below, `${a.item} is not under the box`).toBeLessThan(0);
  }
  // D has room on its right: beside the box, at its middle height.
  expect(w.right, 'W is beside the box of D, on its right').toBeGreaterThan(0);
  expect(Math.abs(w.off), 'W is at the middle height of the box').toBeLessThan(10);
  // B has App server too near on its right: on its left, at its middle height.
  expect(x.left, 'X is beside the box of B, on its left').toBeGreaterThan(0);
  expect(Math.abs(x.off), 'X is at the middle height of the box').toBeLessThan(10);
  // A has a neighbour too near on each side: above its box, in line with it.
  expect(y.above, 'Y is above the box of A').toBeGreaterThan(0);
  expect(Math.abs(y.across), 'Y is in line with the box').toBeLessThan(10);
});

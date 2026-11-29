import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

for (const [name, scripted] of PAIR) {
  test(`when reading the diagram throws inside the library (${name}), both diagrams stay as Mermaid drew them, the scripted one lists one internal error, and later scripts still run`, async ({ page, site }) => {
    const plain = 'flowchart LR\n  a --> b';
    await site.open(scriptPage({
      diagrams: [scripted, plain],
      addOn: 'faulty',
      harness: true,
      init: { startOnLoad: false, deterministicIds: true },
      script: 'mermaid.run().then(() => { window.after = true; window.done = true; });',
    }));
    await waitForDone(page);
    expect(await page.evaluate(() => window.after)).toBe(true);
    expect(await page.evaluate(() => ['d1', 'd2'].map((id) => !!document.querySelector(`#${id} > svg`)))).toEqual([true, true]);
    expect(await page.locator('[data-ms-part="next"]').count()).toBe(0);
    expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['internal']);
    site.expectProblems([expect.stringMatching(/^error: mermaid-stepper: something went wrong while attaching to the diagram "d1"; it is left as Mermaid drew it\. Error: reading the diagram failed \(test build\)/)]);
  });
}

/** Opens a page with the build that fails where `window.__msFail` says. */
async function openFailing(
  { page, site }: { page: import('@playwright/test').Page; site: import('./support/fixtures').Site },
  diagrams: string[],
  fail: Record<string, unknown>,
  before = '',
) {
  await site.open(scriptPage({
    diagrams,
    addOn: 'failing',
    harness: true,
    before: `<script>window.__msFail = ${JSON.stringify(fail)};</script>${before}`,
    init: { startOnLoad: false },
    script: 'mermaid.run().then(() => { window.done = true; });',
  }));
  await waitForDone(page);
}

/** What is left of diagram d1 after a failure. */
const leftOver = (page: import('@playwright/test').Page) => page.evaluate(() => ({
  drawn: !!document.querySelector('#d1 > svg g.node'),
  parts: document.querySelectorAll('#d1 .ms-player, #d1 .ms-overlay').length,
  shown: window.__T.shownErrors('d1').map((e) => [e.kind, e.text]),
  player: window.mermaidStepper.get(document.getElementById('d1')) !== null,
  errorEvents: window.events.filter((e) => e.type === 'error').length,
}));

const FAST_FLOW = 'flowchart LR\n  a --> b --> c\n  %% @option stepMs 200\n  %% @option holdMs 50\n  %% @step one\n  %% @do X a -> b\n  %% @step two\n  %% @do X -> c';

test('when opening a diagram fails once parts it hides are marked, the marks come off, and the diagram is left as Mermaid drew it', async ({ page, site }) => {
  const source = ['flowchart LR', '  a[One] --> b[Two] --> c[Three]', '  %% @hide b c', '  %% @step one', '  %% @do show b'].join('\n');
  await openFailing({ page, site }, [source], { drawnThenFail: 0 });
  const r = await leftOver(page);
  expect(r).toMatchObject({ drawn: true, parts: 0, player: false });
  expect(r.shown.map(([kind]) => kind)).toEqual(['internal']);
  expect(await page.evaluate(() => ({
    marks: document.querySelectorAll('[data-ms-hidden], [data-ms-fade]').length,
    hidden: Array.from(document.querySelectorAll('#d1 svg *')).filter((e) => getComputedStyle(e).visibility === 'hidden').length,
  }))).toEqual({ marks: 0, hidden: 0 });
  site.expectProblems([expect.stringMatching(/^error: mermaid-stepper: something went wrong while attaching to the diagram "d1"; it is left as Mermaid drew it\. Error: drawing step 0 failed once it was drawn \(test build\)/)]);
});

test('when drawing a later step fails while playing, playback stops, the diagram is left as Mermaid drew it, and one internal error says it happened while playing', async ({ page, site }) => {
  await openFailing({ page, site }, [FAST_FLOW], { draw: 2 });
  const player = await page.evaluateHandle(() => window.mermaidStepper.players[0]!);
  await page.evaluate(() => window.mermaidStepper.players[0]!.play());
  await expect.poll(() => leftOver(page).then((r) => r.player)).toBe(false);
  const r = await leftOver(page);
  expect(r).toMatchObject({ drawn: true, parts: 0, player: false, errorEvents: 1 });
  expect(r.shown).toEqual([['internal', expect.stringMatching(/while playing/)]]);
  expect(await player.evaluate((p) => ({ playing: p.state.playing, errors: p.errors.map((e) => e.kind) }))).toEqual({ playing: false, errors: ['internal'] });
  site.expectProblems([expect.stringMatching(/^error: mermaid-stepper: something went wrong while playing the diagram "d1"/)]);
});

test('when drawing fails after a press of Next, the failure stays inside the library and the diagram is left as Mermaid drew it with one internal error', async ({ page, site }) => {
  await openFailing({ page, site }, [FAST_FLOW], { draw: 1 });
  await page.locator('#d1 [data-ms-part="next"]').click();
  const r = await leftOver(page);
  expect(r).toMatchObject({ drawn: true, parts: 0, player: false, errorEvents: 1 });
  expect(r.shown.map(([kind]) => kind)).toEqual(['internal']);
  site.expectProblems([expect.stringMatching(/^error: mermaid-stepper: something went wrong while changing the step or view of the diagram "d1"; it is left as Mermaid drew it\. Error: drawing step 1 failed \(test build\)/)]);
});

test('when a diagram that opens playing fails to draw its first step, it is left as Mermaid drew it with one internal error and no player', async ({ page, site }) => {
  await openFailing({ page, site }, [FAST_FLOW.replace('%% @step one', '%% @option mode play\n  %% @step one')], { draw: 1 });
  const r = await leftOver(page);
  expect(r).toMatchObject({ drawn: true, parts: 0, player: false });
  expect(r.shown.map(([kind]) => kind)).toEqual(['internal']);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
  site.expectProblems([expect.stringMatching(/^error: mermaid-stepper: something went wrong while playing the diagram "d1"; it is left as Mermaid drew it\. Error: drawing step 1 failed \(test build\)/)]);
});

test('when a diagram drawn in a hidden section fails to lay out once it is shown, it is left as Mermaid drew it with one internal error', async ({ page, site }) => {
  await openFailing({ page, site }, [FAST_FLOW], {}, '<style>#wrap:not(.open) { display: none; }</style>');
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
  await page.evaluate(() => {
    (window as unknown as { __msFail: object }).__msFail = { overlay: true };
    document.getElementById('wrap')!.classList.add('open');
  });
  await expect.poll(() => leftOver(page).then((r) => r.player)).toBe(false);
  const r = await leftOver(page);
  expect(r).toMatchObject({ drawn: true, parts: 0, errorEvents: 1 });
  expect(r.shown).toEqual([['internal', expect.stringMatching(/laying out/)]]);
  site.expectProblems([expect.stringMatching(/^error: mermaid-stepper: something went wrong while laying out the diagram "d1"; it is left as Mermaid drew it\. Error: building the overlay failed \(test build\)/)]);
});

test('when reading one of several sources fails before Mermaid draws them, the others still get players and the failing one says what happened', async ({ page, site }) => {
  await openFailing({ page, site }, [`${FAST_FLOW}\n  %% @title explode`, FAST_FLOW], { parse: 'explode' });
  expect(await page.evaluate(() => ['d1', 'd2'].map((id) => document.querySelectorAll(`#${id} [data-ms-part="next"]`).length))).toEqual([0, 1]);
  expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['internal']);
  site.expectProblems([expect.stringMatching(/^error: mermaid-stepper: something went wrong while reading the script of the diagram "d1"/)]);
});

test('when building the player fails while it attaches to a diagram that is shown, the drawing is put back where Mermaid left it, with no wrapper, and one internal error under it', async ({ page, site }) => {
  await openFailing({ page, site }, ['flowchart LR\n  a --> b\n  %% @step one\n  %% @do X a -> b'], { overlay: true });
  const r = await page.evaluate(() => ({
    direct: !!document.querySelector('#d1 > svg'),
    wrappers: document.querySelectorAll('#d1 .ms-player').length,
    overlays: document.querySelectorAll('#d1 .ms-overlay').length,
    shown: window.__T.shownErrors('d1').map((e) => e.kind),
    players: window.mermaidStepper.players.length,
  }));
  expect(r).toEqual({ direct: true, wrappers: 0, overlays: 0, shown: ['internal'], players: 0 });
  site.expectProblems([expect.stringMatching(/^error: mermaid-stepper: something went wrong while attaching to the diagram "d1"; it is left as Mermaid drew it\. Error: building the overlay failed \(test build\)/)]);
});

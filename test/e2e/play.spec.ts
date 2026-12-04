import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { FAST, PLACES, withOptions } from './support/examples';

for (const [name, source] of FAST) {
  test(`when Play is pressed and Stop is pressed as step 3 shows (${name}), it stops at step 3 finished; played again it stops at the end; with loop on it carries on from the start`, { tag: '@engines' }, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source], harness: true }));
    await waitForDiagrams(page);
    const state = () => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }));
    await page.evaluate(() => {
      const wrap = document.getElementById('wrap') as HTMLElement;
      const stop = (e: Event) => {
        if ((e as CustomEvent).detail.step !== 3) return;
        wrap.removeEventListener('mermaid-stepper:step', stop);
        (document.querySelector('#d1 [data-ms-part="play"]') as HTMLButtonElement).click();
      };
      wrap.addEventListener('mermaid-stepper:step', stop);
    });
    await page.locator('#d1 [data-ms-part="play"]').click();
    await expect.poll(async () => (await state()).playing).toBe(false);
    expect(await state()).toMatchObject({ step: 3, t: 1 });
    expect(await page.evaluate(() => window.__T.itemNodes('#d1'))).toEqual(PLACES[name]![3]);

    await page.locator('#d1 [data-ms-part="play"]').click();
    await expect.poll(async () => (await state()).playing, { timeout: 15_000 }).toBe(false);
    const total = (await state()).total;
    expect(await state()).toMatchObject({ step: total, t: 1 });

    await page.locator('#d1 [data-ms-part="loop"]').check();
    await page.evaluate((k) => {
      window.mermaidStepper.players[0]!.goto(k - 1);
      window.seen = [] as number[];
      document.getElementById('wrap')?.addEventListener('mermaid-stepper:step', (e) => (window.seen as number[]).push((e as CustomEvent).detail.step));
    }, total);
    await page.locator('#d1 [data-ms-part="play"]').click();
    // After the last step it goes back to before the start and carries on.
    await expect.poll(() => page.evaluate(() => (window.seen as number[]).slice(0, 3)), { timeout: 10_000 }).toEqual([total, 0, 1]);
    expect((await state()).playing).toBe(true);
  });
}

const ONE_STEP = 'flowchart LR\n  a --> b\n  %% @option stepMs 200\n  %% @option holdMs 50\n  %% @step one\n  %% @do X a -> b';

test('when a step listener moves the player on while Play rewinds to the start, playback follows the listener and never goes past the last step', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [ONE_STEP] }));
  await waitForDiagrams(page);
  await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    p.goto(1);
    document.getElementById('wrap')!.addEventListener('mermaid-stepper:step', (e) => {
      if ((e as CustomEvent).detail.step === 0) p.next();
    });
    p.play();
  });
  await expect.poll(() => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 1, t: 1, playing: false });
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.clock.runFor(1000);
  expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.step)).toBe(1);
  expect(site.problems).toEqual([]);
});

test('when a step listener pauses the player as Play rewinds to the start, playback stops there', async ({ page, site }) => {
  await site.open(scriptPage({ diagrams: [ONE_STEP] }));
  await waitForDiagrams(page);
  await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    p.goto(1);
    document.getElementById('wrap')!.addEventListener('mermaid-stepper:step', (e) => {
      if ((e as CustomEvent).detail.step === 0) p.pause();
    });
  });
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.evaluate(() => window.mermaidStepper.players[0]!.play());
  await page.clock.runFor(1000);
  expect(await page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 0, playing: false });
  expect(site.problems).toEqual([]);
});

test('when a diagram that opens playing is drawn in a hidden section, it waits there and starts playing from the beginning once shown', { tag: '@engines' }, async ({ page, site }) => {
  const source = ONE_STEP.replace('%% @option stepMs 200', '%% @option stepMs 1500').replace('%% @step one', '%% @option mode play\n  %% @step one\n  %% @do X -> a\n  %% @step two\n  %% @do X -> b\n  %% @step three');
  await site.open(scriptPage({ diagrams: [source], before: '<style>#wrap:not(.open) { display: none; }</style>', init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await page.waitForFunction(() => window.done === true);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.clock.runFor(3000);
  expect(await page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 0, playing: false });
  await page.evaluate(() => document.getElementById('wrap')!.classList.add('open'));
  await page.clock.resume();
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players[0]!.state.playing)).toBe(true);
  expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.step)).toBeLessThanOrEqual(1);
});

/** A source that asks to play as fast as it can, for ever, with long captions to read out. */
const caption = 'x'.repeat(1_900);
const HOSTILE = `flowchart LR\n  a --> b\n  %% @option mode play\n  %% @option loop on\n  %% @option holdMs 0\n  %% @option stepMs 200\n  %% @option speed 2\n  %% @step s1: ${caption}\n  %% @dur 0.0001\n  %% @do X a -> b\n  %% @do flag a ok\n  %% @step s2: ${caption}\n  %% @dur 0.0001\n  %% @do X tone 5\n  %% @do flag b ng`;

/** Records when each step shows, on the page's clock. */
const RECORD = `
  window.shownAt = [];
  document.getElementById('wrap').addEventListener('mermaid-stepper:step', () => window.shownAt.push(performance.now()));`;

/** Records every text written to the live region of the diagram, once it is there. */
const watchLive = (page: import('@playwright/test').Page) => page.evaluate(() => {
  window.liveWrites = [] as string[];
  const live = document.querySelector('#d1 .ms-live');
  if (live) new MutationObserver(() => (window.liveWrites as string[]).push(live.textContent ?? '')).observe(live, { childList: true, characterData: true, subtree: true });
});

for (const controls of ['on', 'off'] as const) {
  test(`when a script asks for steps of a fraction of a millisecond with no pause, at speed 2, looping (controls ${controls}), each step played by itself lasts at least 0.2 s, nothing is read out while it plays, and a button pauses it`, async ({ page, site }) => {
    await page.clock.install();
    const source = controls === 'off' ? HOSTILE.replace('%% @option mode play', '%% @option mode play\n  %% @option controls off') : HOSTILE;
    await site.open(scriptPage({ diagrams: [source], script: RECORD }));
    await waitForDiagrams(page);
    await page.clock.pauseAt(Date.now() + 1000);
    await watchLive(page);
    await page.evaluate(() => { (window.shownAt as number[]).length = 0; });
    await page.clock.runFor(4000);
    const r = await page.evaluate(() => ({ shown: window.shownAt as number[], writes: (window.liveWrites as string[]).length, playing: window.mermaidStepper.players[0]!.state.playing }));
    expect(r.playing).toBe(true);
    expect(r.shown.length, 'steps shown in 4 s').toBeGreaterThan(10);
    expect(r.shown.length, 'steps shown in 4 s').toBeLessThanOrEqual(21);
    for (let k = 1; k < r.shown.length; k++) expect(r.shown[k]! - r.shown[k - 1]!, `from step ${k} to ${k + 1}`).toBeGreaterThanOrEqual(199.9);
    expect(r.writes, 'texts read out while playing').toBe(0);
    // One button, reached with Tab, pauses it.
    const buttons = page.locator('#d1 button');
    if (controls === 'off') await expect(buttons).toHaveCount(1);
    const play = page.locator('#d1 [data-ms-part="play"]');
    await expect(play).toHaveText('Pause');
    await page.keyboard.press('Tab');
    if (controls === 'off') await expect(play).toBeFocused();
    else await play.focus();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.playing)).toBe(false);
    await expect(play).toHaveText('Play');
    await page.clock.runFor(2000);
    expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.playing)).toBe(false);
  });
}

test('when a diagram plays by itself, the live region says nothing until it stops and then names the step it stopped at; stepping by hand reads out each step', async ({ page, site }) => {
  const [, source] = FAST[0] as [string, string];
  await page.clock.install();
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  await page.clock.pauseAt(Date.now() + 1000);
  await watchLive(page);
  await page.evaluate(() => window.mermaidStepper.players[0]!.play());
  await page.clock.runFor(1500);
  expect(await page.evaluate(() => (window.liveWrites as string[]).length), 'while playing').toBe(0);
  const stopped = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    p.pause();
    return p.state.step;
  });
  expect(stopped).toBeGreaterThan(1);
  const { script } = await page.evaluate((s) => window.mermaidStepper.parse(s), source);
  const said = (k: number) => { const st = script!.steps[k - 1]!; return st.caption ? `${st.name}: ${st.caption}` : st.name; };
  expect(await page.evaluate(() => window.liveWrites)).toEqual([said(stopped)]);
  for (let k = 0; k < 2; k++) await page.evaluate(() => window.mermaidStepper.players[0]!.next());
  expect(await page.evaluate(() => window.liveWrites)).toEqual([said(stopped), said(stopped + 1), said(stopped + 2)]);
});

test('when a diagram without controls does not play by itself, it has no button; once the page calls play(), a button to pause it is there', async ({ page, site }) => {
  const [, source] = FAST[0] as [string, string];
  await site.open(scriptPage({ diagrams: [withOptions(source, 'controls off')] }));
  await waitForDiagrams(page);
  await expect(page.locator('#d1 button')).toHaveCount(0);
  await page.evaluate(() => window.mermaidStepper.players[0]!.play());
  await expect(page.locator('#d1 button')).toHaveCount(1);
  await expect(page.locator('#d1 [data-ms-part="play"]')).toHaveText('Pause');
  await page.locator('#d1 [data-ms-part="play"]').click();
  expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.playing)).toBe(false);
});

test('when a diagram that opens playing is drawn in a hidden section and paused before it is shown, it does not start once shown', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @option stepMs 200\n  %% @option holdMs 50\n  %% @option mode play\n  %% @item X at=a\n  %% @step one\n  %% @do X -> b\n  %% @step two\n  %% @do X -> a';
  await site.open(scriptPage({ diagrams: [source], before: '<style>#wrap:not(.open) { display: none; }</style>', init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await page.waitForFunction(() => window.done === true);
  await page.evaluate(() => window.mermaidStepper.players[0]!.pause());
  await page.clock.install();
  await page.evaluate(() => document.getElementById('wrap')!.classList.add('open'));
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#d1 [data-ms-item]:not([display="none"])').length)).toBeGreaterThan(0);
  await page.clock.runFor(2000);
  expect(await page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 0, playing: false });
});

test('when a step listener pauses and plays again as looping goes back to the start, playback carries on once from there: the next step plays to its end before the one after starts', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b --> c\n  %% @option stepMs 1000\n  %% @option holdMs 100\n  %% @option loop on\n  %% @item X at=a\n  %% @step one\n  %% @do X -> b\n  %% @step two\n  %% @do X -> c';
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    let once = false;
    document.getElementById('wrap')!.addEventListener('mermaid-stepper:step', (e) => {
      if ((e as CustomEvent).detail.step !== 0 || once) return;
      once = true;
      p.pause();
      p.play();
    });
    p.goto(1);
    p.play();
  });
  // Step two takes 1000 ms and the pause 100 ms; then it goes back to the start, and step one starts
  // again at once. Half way through step one:
  await page.clock.runFor(1600);
  const state = await page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }));
  expect(state).toMatchObject({ step: 1, playing: true });
  expect(state.t).toBeGreaterThan(0.3);
  expect(state.t).toBeLessThan(0.7);
});

test('when a diagram plays at speed 2 with stepMs 200 and holdMs 2000, a step starts every 1.1 s: its movement takes stepMs ÷ 2 and the pause after it holdMs ÷ 2', async ({ page, site }) => {
  await page.clock.install();
  const source = 'flowchart LR\n  a --> b\n  %% @option stepMs 200\n  %% @option holdMs 2000\n  %% @option speed 2\n  %% @option mode play\n  %% @item X at=a\n  %% @step one\n  %% @do X -> b\n  %% @step two\n  %% @do X -> a\n  %% @step three\n  %% @do X -> b';
  await site.open(scriptPage({ diagrams: [source], script: RECORD }));
  await waitForDiagrams(page);
  await page.clock.runFor(4000);
  const shown = await page.evaluate(() => window.shownAt as number[]);
  expect(shown.length, 'steps shown').toBe(3);
  // A step's event is recorded just after the step starts, so a gap can be a few milliseconds
  // short. Without the speed, the pause alone would be 2000 ms, or the movement 200 ms.
  for (let k = 1; k < shown.length; k++) {
    const gap = shown[k]! - shown[k - 1]!;
    expect(gap, `from step ${k} to ${k + 1}`).toBeGreaterThan(1080);
    expect(gap, `from step ${k} to ${k + 1}`).toBeLessThan(1150);
  }
});

for (const how of ['plays by itself', 'is played by the page'] as const) {
  test(`when a diagram without controls ${how}, its single button pauses it and the live region then names the step it stopped at, having said nothing while it played`, async ({ page, site }) => {
    const [, source] = FAST[0] as [string, string];
    await page.clock.install();
    await site.open(scriptPage({ diagrams: [withOptions(source, 'controls off', ...(how === 'plays by itself' ? ['mode play'] : []))] }));
    await waitForDiagrams(page);
    await page.clock.pauseAt(Date.now() + 1000);
    if (how === 'is played by the page') await page.evaluate(() => window.mermaidStepper.players[0]!.play());
    await expect(page.locator('#d1 .ms-live[aria-live="polite"]')).toHaveCount(1);
    await watchLive(page);
    await page.clock.runFor(1500);
    expect(await page.evaluate(() => (window.liveWrites as string[]).length), 'while playing').toBe(0);
    await page.locator('#d1 [data-ms-part="play"]').click();
    const stopped = await page.evaluate(() => window.mermaidStepper.players[0]!.state);
    expect(stopped.playing).toBe(false);
    const { script } = await page.evaluate((s) => window.mermaidStepper.parse(s), source);
    const st = script!.steps[stopped.step - 1]!;
    expect(await page.evaluate(() => window.liveWrites)).toEqual([st.caption ? `${st.name}: ${st.caption}` : st.name]);
  });
}

test('when play() is called again while the diagram is playing, each call changes nothing: steps show at the same times as with one call, with no step shown twice or skipped', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b --> c\n  %% @option stepMs 1000\n  %% @option holdMs 200\n  %% @item X at=a\n  %% @step one\n  %% @do X -> b\n  %% @step two\n  %% @do X -> c\n  %% @step three\n  %% @do X -> b';
  // Both runs play the same diagram on one page, on the page's own clock, from the start.
  await site.open(scriptPage({ diagrams: [source], script: RECORD }));
  await waitForDiagrams(page);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.evaluate(() => { window.steps = [] as number[]; });
  await page.evaluate(() => document.getElementById('wrap')!.addEventListener('mermaid-stepper:step', (e) => (window.steps as number[]).push((e as CustomEvent).detail.step)));
  const run = async (again: boolean) => {
    await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      p.pause();
      p.goto(0);
      (window.shownAt as number[]).length = 0;
      window.steps = [] as number[];
      p.play();
    });
    for (let k = 0; k < 6; k++) {
      await page.clock.runFor(500);
      if (again) await page.evaluate(() => { const p = window.mermaidStepper.players[0]!; p.play(); p.play(); });
    }
    return page.evaluate(() => ({ at: window.shownAt as number[], steps: window.steps as number[], state: { ...window.mermaidStepper.players[0]!.state } }));
  };
  const once = await run(false);
  const repeated = await run(true);
  expect(once.steps.length, 'steps reached in 3 s with one call').toBeGreaterThanOrEqual(2);
  expect(repeated.steps, 'steps shown with repeated calls').toEqual(once.steps);
  // A call that restarted the step would move the next one by up to half a second; the page's
  // frames (about 17 ms) are the only difference allowed.
  expect(repeated.at.length).toBe(once.at.length);
  once.at.forEach((t, k) => expect(Math.abs((repeated.at[k] as number) - (repeated.at[0] as number) - (t - (once.at[0] as number))), `step ${k}: how far its time differs`).toBeLessThan(20));
  expect({ ...repeated.state, t: 0 }).toEqual({ ...once.state, t: 0 });
  // The same frame is allowed in how far the step has gone: 20 ms of the 1000 ms step.
  expect(Math.abs(repeated.state.t - once.state.t), 'how far into the step it differs').toBeLessThan(20 / 1000);
});

/**
 * A looping diagram of two steps, each 300 ms and then a 600 ms pause: step one starts at 0, step
 * two at 900, the diagram goes back to before the start at 1800, and step one starts again at 2400.
 * So the time from 1800 to 2400 is the pause after going back to the start.
 */
const LOOPING = 'flowchart LR\n  a --> b --> c\n  %% @option stepMs 300\n  %% @option holdMs 600\n  %% @option loop on\n  %% @item X at=a\n  %% @step one\n  %% @do X -> b\n  %% @step two\n  %% @do X -> c';

/** Starts LOOPING playing from the start on the page's clock (stopped at 1 s), recording each step that shows, and when. */
const playLooping = async (page: import('@playwright/test').Page, site: { open(html: string): Promise<void> }) => {
  await site.open(scriptPage({ diagrams: [LOOPING], script: RECORD }));
  await waitForDiagrams(page);
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.evaluate(() => {
    window.steps = [] as number[];
    window.shownAt = [];
    document.getElementById('wrap')!.addEventListener('mermaid-stepper:step', (e) => (window.steps as number[]).push((e as CustomEvent).detail.step));
    window.mermaidStepper.players[0]!.play();
  });
};
const recorded = (page: import('@playwright/test').Page) => page.evaluate(() => ({ steps: window.steps as number[], at: window.shownAt as number[], state: { ...window.mermaidStepper.players[0]!.state } }));

test('when play() is called again, again and again during the pause after a looping diagram goes back to the start, each call changes nothing: step one starts when the pause ends, once, and the steps go on in turn', async ({ page, site }) => {
  await playLooping(page, site);
  await page.clock.runFor(2000);
  expect((await recorded(page)).steps, 'shown by 2000 ms, the last of them the way back to the start').toEqual([1, 2, 0]);
  // The pause is from 1800 to 2400: two calls each at 2000, 2100, 2200 and 2300.
  for (let k = 0; k < 4; k++) {
    await page.evaluate(() => { const p = window.mermaidStepper.players[0]!; p.play(); p.play(); });
    await page.clock.runFor(100);
  }
  // 2400 ms: step one starts. Half way through it at 2550.
  await page.clock.runFor(150);
  const early = await recorded(page);
  expect(early.steps, 'shown by 2550 ms').toEqual([1, 2, 0, 1]);
  expect(early.state.t, 'how far step one has gone').toBeGreaterThan(0.3);
  expect(early.state.t).toBeLessThan(0.7);
  // The same each time round: two more rounds, and no step comes twice, comes early or is missed.
  await page.clock.runFor(4650);
  const later = await recorded(page);
  expect(later.steps, 'shown by 7200 ms').toEqual([1, 2, 0, 1, 2, 0, 1, 2, 0]);
  const pauses = later.at.slice(1).map((t, k) => t - (later.at[k] as number));
  // Step one to step two 900 ms, step two to the way back 900 ms, the way back to step one 600 ms.
  pauses.forEach((gap, k) => expect(Math.abs(gap - [900, 900, 600][k % 3]!), `the gap before step event ${k + 1}`).toBeLessThan(40));
});

test('when pause() is called during the pause after a looping diagram goes back to the start, it stops there at the start: no step starts after it, and play() then starts step one at once', async ({ page, site }) => {
  await playLooping(page, site);
  await page.clock.runFor(2000);
  expect((await recorded(page)).steps).toEqual([1, 2, 0]);
  await page.evaluate(() => window.mermaidStepper.players[0]!.pause());
  expect(await page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }))).toMatchObject({ step: 0, playing: false });
  // Well past the end of the pause, and past the next steps: nothing has moved.
  await page.clock.runFor(5000);
  const stopped = await recorded(page);
  expect(stopped.steps, 'steps shown after the pause was called').toEqual([1, 2, 0]);
  expect(stopped.state).toMatchObject({ step: 0, playing: false });
  // It can be played again from where it stopped: step one starts at once, and the loop carries on.
  await page.evaluate(() => window.mermaidStepper.players[0]!.play());
  await page.clock.runFor(150);
  const again = await recorded(page);
  expect(again.steps).toEqual([1, 2, 0, 1]);
  expect(again.state).toMatchObject({ step: 1, playing: true });
  await page.clock.runFor(1000);
  expect((await recorded(page)).steps, 'step two follows step one').toEqual([1, 2, 0, 1, 2]);
  expect(site.problems).toEqual([]);
});

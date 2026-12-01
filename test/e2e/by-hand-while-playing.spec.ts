import type { Page } from '@playwright/test';
import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';

/*
 * What a person does while a diagram plays. What goes to a step or to another view stops it, and nothing
 * of what was playing carries on afterwards; the speed, the loop and the view it is in already do not
 * stop it. The page's clock is the test's, so that playback is where the test says it
 * is: in the middle of step 3, or in the pause after it.
 */

const STEP_MS = 1000;
const HOLD_MS = 400;

const SOURCE = [
  'flowchart LR',
  '  a --> b',
  '  %% @option stepMs 1000',
  '  %% @option holdMs 400',
  '  %% @item X at=a',
  '  %% @step one',
  '  %% @do X -> b',
  '  %% @step two',
  '  %% @do X -> a',
  '  %% @beat Second round',
  '  %% @step three',
  '  %% @do X -> b',
  '  %% @step four',
  '  %% @do X -> a',
  '  %% @step five',
  '  %% @do X -> b',
  '  %% @step six',
  '  %% @do X -> a',
].join('\n');

const press = (selector: string) => (page: Page) => page.locator(`#d1 ${selector}`).click();
const key = (name: string) => async (page: Page) => {
  await page.locator('#d1 [data-ms-part="stage"]').focus();
  await page.keyboard.press(name);
};

interface Way {
  what: string;
  act: (page: Page) => Promise<void>;
  /** The state it stops in. */
  then: { step: number; view?: string; group?: number };
  /** The steps of the step events from then on (none when the step stays). */
  sends: number[];
  /** True when the step it goes to is played; the others show a step finished at once. */
  moves?: boolean;
}

const WAYS: Way[] = [
  { what: 'Next is pressed, it moves through the next step and stays at its end', act: press('[data-ms-part="next"]'), then: { step: 4 }, sends: [4], moves: true },
  { what: 'the right arrow key is pressed, it moves through the next step and stays at its end', act: key('ArrowRight'), then: { step: 4 }, sends: [4], moves: true },
  { what: 'Previous is pressed, it goes to the end of the step before and stays there', act: press('[data-ms-part="prev"]'), then: { step: 2 }, sends: [2] },
  { what: 'the left arrow key is pressed, it goes to the end of the step before and stays there', act: key('ArrowLeft'), then: { step: 2 }, sends: [2] },
  { what: 'Pause is pressed, it stays at the end of the step it was at', act: press('[data-ms-part="play"]'), then: { step: 3 }, sends: [] },
  { what: 'the space bar is pressed, it stays at the end of the step it was at', act: key('Space'), then: { step: 3 }, sends: [] },
  { what: 'the name of a later step is pressed, it goes to the end of that step and stays there', act: press('[data-ms-step="5"]'), then: { step: 5 }, sends: [5] },
  { what: 'the name of the last step is pressed, it goes to the end of that step and stays there', act: press('[data-ms-step="6"]'), then: { step: 6 }, sends: [6] },
  { what: 'the name of an earlier step is pressed, it goes to the end of that step and stays there', act: press('[data-ms-step="1"]'), then: { step: 1 }, sends: [1] },
  { what: 'the name of the step it is at is pressed, it stays at the end of that step', act: press('[data-ms-step="3"]'), then: { step: 3 }, sends: [] },
  { what: 'Home is pressed, it goes to before the start and stays there', act: key('Home'), then: { step: 0 }, sends: [0] },
  { what: 'the Mermaid view is chosen, it shows that view and stays at the end of the step it was at', act: press('[data-ms-view="mermaid"]'), then: { step: 3, view: 'mermaid' }, sends: [] },
  { what: 'the overview is chosen, it shows the group of the step it was at and stays at the end of that step', act: press('[data-ms-view="overview"]'), then: { step: 3, view: 'overview', group: 2 }, sends: [] },
];

for (const way of WAYS) {
  test(`when a diagram is playing and ${way.what}, with playback stopped, in the middle of a step and in the pause after one`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [SOURCE] }));
    await waitForDiagrams(page);
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 1000);
    const state = () => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }));
    const steps = () => page.evaluate(() => window.events.filter((e) => e.type === 'step').map((e) => e.detail.step as number));
    for (const [where, after, finished] of [['in the middle of step 3', STEP_MS / 2, false], ['in the pause after step 3', STEP_MS + HOLD_MS / 2, true]] as const) {
      await page.evaluate(() => {
        const p = window.mermaidStepper.players[0]!;
        p.view('anim');
        p.goto(2);
        p.play();
      });
      await page.clock.runFor(after);
      const before = await state();
      expect(before, where).toMatchObject({ step: 3, playing: true, view: 'anim' });
      expect(before.t === 1, `${where}: the step has finished`).toBe(finished);
      await page.evaluate(() => { window.events.length = 0; });

      await way.act(page);
      const then = { view: 'anim', group: null, ...way.then, playing: false, total: 6 };
      const at = await state();
      expect(at, `${where}: at once`).toMatchObject(then);
      if (way.moves) {
        expect(at.t, `${where}: the step it goes to starts`).toBeLessThan(0.1);
        await page.clock.runFor(STEP_MS / 2);
        const half = (await state()).t;
        expect(half, `${where}: half way through it`).toBeGreaterThan(0.3);
        expect(half, `${where}: half way through it`).toBeLessThan(0.7);
      } else expect(at.t, `${where}: a step shown finished`).toBe(1);

      // Long enough for what was playing to reach the last step, had it carried on.
      await page.clock.runFor(10 * (STEP_MS + HOLD_MS));
      expect(await state(), `${where}: later`).toEqual({ ...then, t: 1 });
      expect(await steps(), `${where}: the step events since`).toEqual(way.sends);
      await expect(page.locator('#d1 [data-ms-part="play"]')).toHaveText('Play');
    }
  });
}

for (const [how, act] of [
  ['with the button', press('[data-ms-part="play"]')],
  ['with the space bar', key('Space')],
] as const) {
  test(`when a diagram is paused in the pause after a step and played again at once (${how}), the next step plays once, from its start to its end, and the one after follows it, each with one step event`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [SOURCE] }));
    await waitForDiagrams(page);
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 1000);
    const state = () => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }));
    await page.evaluate(() => {
      const p = window.mermaidStepper.players[0]!;
      p.goto(2);
      p.play();
    });
    await page.clock.runFor(STEP_MS + HOLD_MS / 2);
    expect(await state()).toMatchObject({ step: 3, t: 1, playing: true });
    await page.evaluate(() => { window.events.length = 0; });
    await act(page);
    expect(await state()).toMatchObject({ step: 3, t: 1, playing: false });
    await act(page);
    // The pause it was in would have ended by now, and the next step with it: it is half way through, as one that started just now.
    await page.clock.runFor(STEP_MS / 2);
    const half = await state();
    expect(half).toMatchObject({ step: 4, playing: true });
    expect(half.t).toBeGreaterThan(0.3);
    expect(half.t).toBeLessThan(0.7);
    await page.clock.runFor(STEP_MS / 2 + HOLD_MS / 2);
    expect(await state()).toMatchObject({ step: 4, t: 1, playing: true });
    await page.clock.runFor(HOLD_MS / 2 + STEP_MS / 2);
    expect(await state()).toMatchObject({ step: 5, playing: true });
    expect(await page.evaluate(() => window.events.filter((e) => e.type === 'step').map((e) => e.detail.step))).toEqual([4, 5]);
  });
}

/** What does not stop it: after it, the steps that are left play, and with the loop it begins again. */
const GOES_ON: { what: string; act: (page: Page) => Promise<unknown>; sends: number[]; loops?: boolean }[] = [
  { what: 'the speed is changed, it plays on to the last step', act: (page) => page.locator('#d1 [data-ms-part="speed"]').selectOption('2'), sends: [4, 5, 6] },
  { what: 'the loop is turned on, it plays on to the last step and begins again', act: (page) => page.locator('#d1 [data-ms-part="loop"]').check(), sends: [4, 5, 6, 0, 1, 2], loops: true },
  { what: 'the view it is in already is chosen, it plays on to the last step', act: press('[data-ms-view="anim"]'), sends: [4, 5, 6] },
];

for (const { what, act, sends, loops } of GOES_ON) {
  for (const [where, after] of [['in the middle of a step', STEP_MS / 2], ['in the pause after a step', STEP_MS + HOLD_MS / 2]] as const) {
    test(`when a diagram is playing and ${what}, ${where}, with nothing changed at once`, async ({ page, site }) => {
      await site.open(scriptPage({ diagrams: [SOURCE] }));
      await waitForDiagrams(page);
      await page.clock.install();
      await page.clock.pauseAt(Date.now() + 1000);
      const state = () => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }));
      await page.evaluate(() => {
        const p = window.mermaidStepper.players[0]!;
        p.goto(2);
        p.play();
      });
      await page.clock.runFor(after);
      const before = await state();
      expect(before).toMatchObject({ step: 3, playing: true, view: 'anim' });
      await page.evaluate(() => { window.events.length = 0; });
      await act(page);
      expect(await state(), 'at once').toEqual(before);
      await expect(page.locator('#d1 [data-ms-part="play"]')).toHaveText('Pause');
      // Until the last step, or with the loop some steps of the next round, has been played.
      const steps = () => page.evaluate(() => window.events.filter((e) => e.type === 'step').map((e) => e.detail.step as number));
      for (let k = 0; k < 40 && (await steps()).length < sends.length; k++) await page.clock.runFor(HOLD_MS / 2);
      expect(await steps(), 'the step events since').toEqual(sends);
      if (loops) expect((await state()).playing).toBe(true);
      else {
        await page.clock.runFor(2 * (STEP_MS + HOLD_MS));
        expect(await state(), 'later').toMatchObject({ step: 6, t: 1, playing: false });
      }
    });
  }
}

import type { Page } from '@playwright/test';
import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { FAST } from './support/examples';
import { parse } from '../../src/script/parse.js';

/** The group of a step (1-based), from the script. */
function groupOf(source: string, step: number): number {
  return parse(source).script?.steps[step - 1]?.group ?? 1;
}

type State = { step: number; t: number; total: number; playing: boolean; view: string; group: number | null };

const state = (page: Page): Promise<State> => page.evaluate(() => ({ ...(window.mermaidStepper.players[0]?.state as State) }));
const api = (page: Page, code: string) => page.evaluate(`window.mermaidStepper.players[0].${code}`);
const button = (page: Page, part: string) => page.locator(`#d1 [data-ms-part="${part}"]`);
const viewButton = (page: Page, v: string) => page.locator(`#d1 [data-ms-view="${v}"]`);

/** The states of the table and how to reach each. `total` is the number of steps. */
const SETUP: Record<string, (page: Page, total: number) => Promise<unknown>> = {
  'before start': (page) => api(page, 'reset()'),
  'in the middle': (page) => api(page, 'goto(2, 1)'),
  'at the end': (page, total) => api(page, `goto(${total}, 1)`),
  playing: async (page) => { await api(page, 'goto(1, 1)'); await api(page, 'play()'); },
  'Mermaid view': async (page) => { await api(page, 'goto(2, 1)'); await viewButton(page, 'mermaid').click(); },
  overview: async (page) => { await api(page, 'goto(2, 1)'); await viewButton(page, 'overview').click(); },
};

for (const [name, source] of FAST) {
  test.describe(name, () => {
    test.beforeEach(async ({ page, site }) => {
      await site.open(scriptPage({ diagrams: [source] }));
      await waitForDiagrams(page);
    });

    test(`when before start, Next/Prev/Play/Stop/views give the table's states (${name})`, async ({ page }) => {
      const s = await state(page);
      await SETUP['before start']?.(page, s.total);
      await button(page, 'next').click();
      expect((await state(page)).step).toBe(1);
      await SETUP['before start']?.(page, s.total);
      await button(page, 'prev').click();
      expect(await state(page)).toMatchObject({ step: 0, playing: false });
      await button(page, 'play').click();
      expect((await state(page)).playing).toBe(true);
      await SETUP['before start']?.(page, s.total);
      await api(page, 'pause()');
      expect(await state(page)).toMatchObject({ step: 0, playing: false, view: 'anim' });
      await viewButton(page, 'mermaid').click();
      expect((await state(page)).view).toBe('mermaid');
      await viewButton(page, 'anim').click();
      await viewButton(page, 'overview').click();
      expect(await state(page)).toMatchObject({ view: 'overview', group: 1 });
      await viewButton(page, 'anim').click();
      await viewButton(page, 'anim').click();
      expect(await state(page)).toMatchObject({ view: 'anim', step: 0 });
    });

    test(`when in the middle, Next/Prev/Play/Stop/views give the table's states (${name})`, async ({ page }) => {
      const { total } = await state(page);
      const mid = SETUP['in the middle'] as (p: Page, t: number) => Promise<unknown>;
      await mid(page, total);
      await button(page, 'next').click();
      expect((await state(page)).step).toBe(3);
      await mid(page, total);
      await button(page, 'prev').click();
      expect(await state(page)).toMatchObject({ step: 1, t: 1 });
      await mid(page, total);
      await button(page, 'play').click();
      expect((await state(page)).playing).toBe(true);
      await mid(page, total);
      await api(page, 'pause()');
      expect(await state(page)).toMatchObject({ step: 2, t: 1, playing: false });
      await viewButton(page, 'mermaid').click();
      expect((await state(page)).view).toBe('mermaid');
      await mid(page, total);
      await viewButton(page, 'anim').click();
      await viewButton(page, 'overview').click();
      expect(await state(page)).toMatchObject({ view: 'overview', group: groupOf(source, 2) });
      await viewButton(page, 'anim').click();
      await viewButton(page, 'anim').click();
      expect(await state(page)).toMatchObject({ view: 'anim', step: 2 });
    });

    test(`when at the end, Next/Prev/Play/Stop/views give the table's states (${name})`, async ({ page }) => {
      const { total } = await state(page);
      const end = SETUP['at the end'] as (p: Page, t: number) => Promise<unknown>;
      await end(page, total);
      await button(page, 'next').click();
      expect(await state(page)).toMatchObject({ step: total, t: 1 });
      await button(page, 'prev').click();
      expect(await state(page)).toMatchObject({ step: total - 1, t: 1 });
      await end(page, total);
      const steps: number[] = await page.evaluate(() => {
        const seen: number[] = [];
        document.getElementById('wrap')?.addEventListener('mermaid-stepper:step', (e) => seen.push((e as CustomEvent).detail.step));
        (document.querySelector('#d1 [data-ms-part="play"]') as HTMLButtonElement).click();
        return seen;
      });
      expect(steps.slice(0, 2)).toEqual([0, 1]);
      expect((await state(page)).playing).toBe(true);
      await end(page, total);
      await api(page, 'pause()');
      expect(await state(page)).toMatchObject({ step: total, playing: false });
      await viewButton(page, 'mermaid').click();
      expect((await state(page)).view).toBe('mermaid');
      await viewButton(page, 'anim').click();
      await viewButton(page, 'overview').click();
      expect(await state(page)).toMatchObject({ view: 'overview', group: groupOf(source, total) });
      await viewButton(page, 'anim').click();
      await viewButton(page, 'anim').click();
      expect(await state(page)).toMatchObject({ view: 'anim', step: total });
    });

    test(`when playing, Next/Prev/Play/Stop/views give the table's states (${name})`, async ({ page }) => {
      const { total } = await state(page);
      const playing = SETUP['playing'] as (p: Page, t: number) => Promise<unknown>;
      /** Reads the state, presses a control and reads it again, in one go so playback cannot move in between. */
      const press = (selector: string) => page.evaluate((sel) => {
        const p = window.mermaidStepper.players[0];
        if (!p) throw new Error('no player');
        const before = { ...p.state };
        (document.querySelector(`#d1 ${sel}`) as HTMLElement).click();
        return { before, after: { ...p.state } };
      }, selector);

      await playing(page, total);
      let r = await press('[data-ms-part="next"]');
      expect(r.before.playing).toBe(true);
      expect(r.after).toMatchObject({ playing: false, step: r.before.step + 1 });

      await playing(page, total);
      r = await press('[data-ms-part="prev"]');
      expect(r.before.playing).toBe(true);
      expect(r.after).toMatchObject({ playing: false, step: r.before.step - 1, t: 1 });

      await playing(page, total);
      await api(page, 'play()');
      expect((await state(page)).playing).toBe(true);
      await expect(button(page, 'play')).toHaveText('Pause');
      r = await press('[data-ms-part="play"]');
      expect(r.before.playing).toBe(true);
      expect(r.after).toMatchObject({ playing: false, step: r.before.step, t: 1 });

      await playing(page, total);
      r = await press('[data-ms-view="mermaid"]');
      expect(r.after).toMatchObject({ playing: false, view: 'mermaid' });
      await viewButton(page, 'anim').click();

      await playing(page, total);
      r = await press('[data-ms-view="overview"]');
      expect(r.after).toMatchObject({ playing: false, view: 'overview', group: groupOf(source, r.before.step) });
      await viewButton(page, 'anim').click();

      await playing(page, total);
      r = await press('[data-ms-view="anim"]');
      expect(r.after).toMatchObject({ playing: true, view: 'anim' });
    });

    test(`when playing, goto(n) stops playing and shows step n finished, as pressing the name of step n does, and playback does not go on by itself (${name})`, async ({ page }) => {
      const { total } = await state(page);
      const playing = SETUP['playing'] as (p: Page, t: number) => Promise<unknown>;
      /** Reads the state, moves to step `n` (by goto(n) or by its name) and reads it again, in one go so playback cannot move in between. */
      const moveTo = (how: 'goto' | 'name', n: number) => page.evaluate(([h, k]) => {
        const p = window.mermaidStepper.players[0];
        if (!p) throw new Error('no player');
        const before = { ...p.state };
        if (h === 'goto') p.goto(k);
        else (document.querySelector(`#d1 [data-ms-step="${k}"]`) as HTMLElement).click();
        return { before, after: { ...p.state } };
      }, [how, n] as const);
      const finished = (n: number): State => ({ step: n, t: 1, total, playing: false, view: 'anim', group: null });

      for (const n of [1, total]) {
        const seen: State[] = [];
        for (const how of ['goto', 'name'] as const) {
          await playing(page, total);
          const r = await moveTo(how, n);
          expect(r.before.playing, `${how} ${n}`).toBe(true);
          expect(r.after, `${how} ${n}`).toEqual(finished(n));
          await expect(button(page, 'play')).toHaveText('Play');
          // Longer than a step and the pause after it (stepMs 200, holdMs 100): playing would have moved on.
          await page.waitForTimeout(600);
          seen.push(await state(page));
        }
        expect(seen).toEqual([finished(n), finished(n)]);
      }

      // With a point of the step, goto stops playing all the same, and shows the step at that point.
      await playing(page, total);
      const r = await page.evaluate(() => { const p = window.mermaidStepper.players[0]!; p.goto(1, 0.5); return { ...p.state }; });
      expect(r).toEqual({ ...finished(1), t: 0.5 });
    });

    for (const view of ['mermaid', 'overview'] as const) {
      test(`when in the ${view} view, Next/Prev/Play/Stop cannot be pressed, and the views switch as the table says (${name})`, async ({ page }) => {
        const { total } = await state(page);
        await (SETUP[view === 'mermaid' ? 'Mermaid view' : 'overview'] as (p: Page, t: number) => Promise<unknown>)(page, total);
        const s = await state(page);
        for (const part of ['next', 'prev', 'play']) await expect(button(page, part)).toBeDisabled();
        await api(page, 'next()');
        await api(page, 'prev()');
        await api(page, 'play()');
        await api(page, 'pause()');
        expect(await state(page)).toEqual(s);
        await viewButton(page, view).click();
        expect(await state(page)).toEqual(s);
        const other = view === 'mermaid' ? 'overview' : 'mermaid';
        await viewButton(page, other).click();
        expect((await state(page)).view).toBe(other);
        await viewButton(page, view).click();
        await viewButton(page, 'anim').click();
        expect(await state(page)).toMatchObject({ view: 'anim', step: 2, t: 1 });
      });
    }

    for (const view of ['mermaid', 'overview'] as const) {
      test(`when goto, reset or push is called in the ${view} view, only the step shown (and the list of steps) changes and a step event is sent, the picture stays, playback does not start, and the animated diagram comes back at the step set (${name})`, async ({ page }) => {
        const { total } = await state(page);
        const picture = () => page.evaluate(() => (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML);
        // Where each node and line is on screen: x, y, width and height.
        const places = () => page.evaluate(() => Array.from(document.querySelectorAll('#d1 svg[role="img"] g.node, #d1 svg[role="img"] path.flowchart-link, #d1 svg[role="img"] path.transition')).filter((e) => !e.closest('.ms-overlay')).map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }));
        const names = () => page.locator('#d1 button[data-ms-step]').count();
        // The animated diagram at the last step, to compare with what comes back.
        await api(page, `goto(${total}, 1)`);
        const atLast = await picture();
        await api(page, 'goto(1, 1)');
        await viewButton(page, view).click();
        const shown = await picture();
        await page.evaluate(() => {
          window.seen = [] as number[];
          document.getElementById('wrap')?.addEventListener('mermaid-stepper:step', (e) => (window.seen as number[]).push((e as CustomEvent).detail.step));
        });

        await api(page, `goto(${total}, 1)`);
        expect(await state(page), 'goto').toMatchObject({ step: total, t: 1, total, playing: false, view });
        await api(page, 'reset()');
        expect(await state(page), 'reset').toMatchObject({ step: 0, t: 1, playing: false, view });
        await api(page, 'goto(2, 0.5)');
        expect(await state(page), 'goto with a point').toMatchObject({ step: 2, t: 0.5, playing: false, view });
        expect(await page.evaluate(() => window.seen), 'a step event for each').toEqual([total, 0, 2]);
        expect(await picture(), `the picture of the ${view} view does not change`).toBe(shown);

        // Back to the animated diagram: the step set in the meantime, shown at its end.
        await api(page, `goto(${total}, 1)`);
        await viewButton(page, 'anim').click();
        expect(await state(page)).toMatchObject({ view: 'anim', step: total, t: 1 });
        expect(await picture(), 'the step set while away is drawn').toBe(atLast);

        // A step pushed while away only makes the list longer.
        await viewButton(page, view).click();
        const awayPlaces = await places();
        expect(awayPlaces.length, 'nodes and lines are found').toBeGreaterThan(0);
        const listed = await names();
        await api(page, "push({ name: 'Extra', do: [] })");
        expect(await state(page), 'push').toMatchObject({ step: total, t: 1, total: total + 1, playing: false, view });
        expect(await names(), 'the list has the step').toBe(listed + 1);
        // Longer than a step and the pause after it: a pushed step that played would have moved the state.
        await page.waitForTimeout(600);
        expect(await state(page), 'the pushed step does not play').toMatchObject({ step: total, t: 1, total: total + 1, playing: false, view });
        // The viewBox is measured again when a step is added, a fraction of a pixel (the drawing does not move by more).
        const placesNow = await places();
        expect(placesNow.length, `the ${view} view shows the same parts`).toBe(awayPlaces.length);
        placesNow.forEach((r, k) => r.forEach((v, i) => expect(Math.abs(v - awayPlaces[k]![i]!), `part ${k + 1} of the ${view} view, in px`).toBeLessThan(0.5)));
      });
    }

    for (const loop of [false, true]) {
      test(`when playing reaches the last step with loop ${loop ? 'on' : 'off'}, it ${loop ? 'carries on from before the start' : 'stops at the end'} (${name})`, async ({ page }) => {
        const { total } = await state(page);
        if (loop) await button(page, 'loop').check();
        await api(page, `goto(${total - 1}, 1)`);
        await page.evaluate(() => {
          window.seen = [] as number[];
          document.getElementById('wrap')?.addEventListener('mermaid-stepper:step', (e) => (window.seen as number[]).push((e as CustomEvent).detail.step));
        });
        await button(page, 'play').click();
        if (loop) {
          await expect.poll(() => page.evaluate(() => (window.seen as number[]).slice(0, 3)), { timeout: 10_000 }).toEqual([total, 0, 1]);
          expect((await state(page)).playing).toBe(true);
        } else {
          await expect.poll(async () => (await state(page)).playing, { timeout: 10_000 }).toBe(false);
          expect(await state(page)).toMatchObject({ step: total, t: 1 });
        }
      });
    }
  });
}

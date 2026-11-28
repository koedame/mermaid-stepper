import type { Page } from '@playwright/test';
import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { FAST } from './support/examples';

const state = (page: Page) => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state }));

/** A short description of the focused element. */
const focused = (page: Page) => page.evaluate(() => {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return '';
  return el.getAttribute('data-ms-part') ?? (el.getAttribute('data-ms-view') ? `view:${el.getAttribute('data-ms-view')}` : el.getAttribute('data-ms-step') ? 'step' : el.tagName.toLowerCase());
});

for (const [name, source] of FAST) {
  test(`ST-0022: when the keyboard is used (${name}), keys typed into a field are not taken, Tab reaches every control, Enter and Space run them, and the arrow keys, Space and Home work on the diagram`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source], before: '<label>Note <input id="field"></label>' }));
    await waitForDiagrams(page);
    await page.evaluate(() => {
      const live = document.querySelector('#d1 .ms-live') as HTMLElement;
      window.liveWrites = [] as string[];
      new MutationObserver(() => (window.liveWrites as string[]).push(live.textContent ?? '')).observe(live, { childList: true, characterData: true, subtree: true });
    });

    await page.locator('#field').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Space');
    expect(await page.locator('#field').inputValue()).toBe(' ');
    expect(await state(page)).toMatchObject({ step: 0, playing: false });

    const reached = new Set<string>();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      const f = await focused(page);
      reached.add(f);
      if (f === 'summary') break;
    }
    for (const part of ['stage', 'step', 'prev', 'play', 'next', 'speed', 'loop', 'view:anim', 'view:mermaid', 'view:overview', 'summary']) {
      expect(reached, part).toContain(part);
    }

    await page.locator('#d1 [data-ms-part="next"]').focus();
    await page.keyboard.press('Enter');
    expect((await state(page)).step).toBe(1);
    await page.keyboard.press('Space');
    expect(await state(page)).toMatchObject({ step: 2, playing: false });

    await page.locator('#d1 [data-ms-part="play"]').focus();
    await page.keyboard.press('Enter');
    expect((await state(page)).playing).toBe(true);
    await page.keyboard.press('Enter');
    expect((await state(page)).playing).toBe(false);

    await page.locator('#d1 [data-ms-part="speed"]').focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#d1 [data-ms-part="speed"]')).toHaveValue('2');
    await page.locator('#d1 [data-ms-part="loop"]').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('#d1 [data-ms-part="loop"]')).toBeChecked();

    await page.locator('#d1 [data-ms-step="1"]').focus();
    await page.keyboard.press('Enter');
    expect(await state(page)).toMatchObject({ step: 1, t: 1 });

    await page.locator('#d1 [data-ms-view="mermaid"]').focus();
    await page.keyboard.press('Enter');
    expect((await state(page)).view).toBe('mermaid');
    await page.locator('#d1 [data-ms-view="anim"]').focus();
    await page.keyboard.press('Space');
    expect((await state(page)).view).toBe('anim');

    await page.locator('#d1 [data-ms-part="legend"] summary').focus();
    await page.keyboard.press('Enter');
    expect(await page.locator('#d1 [data-ms-part="legend"]').evaluate((d) => (d as HTMLDetailsElement).open)).toBe(true);

    await page.evaluate(() => window.mermaidStepper.players[0]!.reset());
    const before = await page.evaluate(() => ({ writes: (window.liveWrites as string[]).length, events: window.events.length }));
    await page.locator('#d1 [data-ms-part="stage"]').focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await state(page)).t).toBe(1);
    expect((await state(page)).step).toBe(1);
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await state(page)).t).toBe(1);
    await page.keyboard.press('ArrowLeft');
    expect(await state(page)).toMatchObject({ step: 1, t: 1 });
    await page.keyboard.press('Space');
    expect((await state(page)).playing).toBe(true);
    await page.keyboard.press('Space');
    expect((await state(page)).playing).toBe(false);
    await page.keyboard.press('Home');
    expect(await state(page)).toMatchObject({ step: 0, t: 1 });

    // Each change of step is read out once, as "name: caption" (or "Before start").
    const r = await page.evaluate((b) => ({
      writes: (window.liveWrites as string[]).slice(b.writes),
      steps: window.events.slice(b.events).filter((e) => e.type === 'step' && e.id === 'd1').map((e) => e.detail.step as number),
    }), before);
    expect(r.steps.length).toBeGreaterThanOrEqual(4);
    expect(r.writes).toHaveLength(r.steps.length);
    const { script } = await page.evaluate((s) => window.mermaidStepper.parse(s), source);
    r.steps.forEach((step, i) => {
      const st = script?.steps[step - 1];
      expect(r.writes[i]).toBe(st ? (st.caption ? `${st.name}: ${st.caption}` : st.name) : 'Before start');
    });
  });
}

test('ST-0022: when two diagrams are on a page, keys pressed on one diagram move only that one, keys with Ctrl, Alt or Meta are left to the page, and Space does not scroll the page', async ({ page, site }) => {
  const [, source] = FAST[0] as [string, string];
  await site.open(scriptPage({ diagrams: [source, source], before: '<div style="height: 3000px"></div>' }));
  await waitForDiagrams(page);
  const states = () => page.evaluate(() => window.mermaidStepper.players.map((p) => p.state.step));
  await page.locator('#d2 [data-ms-part="stage"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(states).toEqual([0, 1]);
  for (const key of ['Control+ArrowRight', 'Alt+ArrowRight', 'Meta+ArrowRight']) await page.keyboard.press(key);
  expect(await states()).toEqual([0, 1]);
  const scrolled = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players[1]!.state.playing)).toBe(true);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state)).toMatchObject({ step: 0, playing: false });
});

import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';

const HTML_LABELS = {
  flowchart: 'flowchart LR\n  a["<b>bold</b> <img src=x onerror=window.pwned=1> start"] --> b["<i>end</i>"]\n  %% @step Go\n  %% @do X a -> b',
  stateDiagram: 'stateDiagram-v2\n  a: <b>bold</b> <img src=x onerror=window.pwned=1> start\n  a --> b\n  %% @item X at=a\n  %% @step Go\n  %% @do X -> b',
};

/** The security levels at which Mermaid draws the diagram in the page and cleans the HTML of its labels itself. */
const CLEANING_LEVELS = ['strict', 'antiscript', 'loose'] as const;

for (const [name, source] of Object.entries(HTML_LABELS)) {
  for (const level of CLEANING_LEVELS) {
    test(`when the security level is ${level}, the labels Mermaid cleaned are the same with and without the add-on (${name})`, async ({ page, site }) => {
      const labels = async (addOn: AddOn) => {
        await site.open(scriptPage({
          diagrams: [source],
          addOn,
          init: { startOnLoad: false, securityLevel: level, deterministicIds: true },
          script: 'mermaid.run().then(() => { window.done = true; });',
        }));
        await waitForDone(page);
        return page.evaluate(() => Array.from(document.querySelectorAll('#d1 g.node')).map((n) => n.querySelector('.label, text')?.innerHTML ?? ''));
      };
      const without = await labels('none');
      const withLib = await labels('sync');
      expect(without.join('')).toContain('bold');
      expect(withLib).toEqual(without);
      expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
      expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    });
  }

  test(`when the security level is sandbox, the diagram stays in Mermaid's frame without controls and one sandboxed error is listed (${name})`, async ({ page, site }) => {
    await site.open(scriptPage({
      diagrams: [source],
      harness: true,
      init: { startOnLoad: false, securityLevel: 'sandbox' },
      script: 'mermaid.run().then(() => { window.done = true; });',
    }));
    await waitForDone(page);
    expect(await page.locator('#d1 > iframe').count()).toBe(1);
    expect(await page.locator('[data-ms-part="next"]').count()).toBe(0);
    expect(await page.evaluate(() => window.__T.shownErrors('d1').map((e) => e.kind))).toEqual(['sandboxed']);
  });
}

/** Contents of a label that Mermaid treats differently from one level to another: an event attribute, scripts, and the target of a link. */
const LEVEL_LABEL = "<b>bold</b> <img src=x onerror=window.pwned=1> <script>window.pwned=2</script> <a href='https://example.com/' target='_blank'>away</a> <a href='javascript:window.pwned=3'>go</a> <span onclick='window.pwned=4' data-k='v'>start</span>";

/** A diagram with such a label, and the texts its labels show. */
const LEVEL_LABELS: Record<string, { source: string; texts: string[] }> = {
  flowchart: { source: `flowchart LR\n  a["${LEVEL_LABEL}"] --> b["<i>end</i>"]\n  %% @step Go\n  %% @do X a -> b`, texts: ['bold away go start', 'end'] },
  stateDiagram: { source: `stateDiagram-v2\n  a: ${LEVEL_LABEL}\n  a --> b\n  %% @item X at=a\n  %% @step Go\n  %% @do X -> b`, texts: ['bold away go start', 'b'] },
};

/**
 * What Mermaid makes of the label without the library: whether the target of the link is left, and
 * what runs on a page that lets the event attribute through. Mermaid cleans a label in the same way for
 * antiscript and strict, so the labels do not tell these two apart: the level Mermaid says it has does.
 */
const LEVELS = {
  antiscript: { target: true, runs: null },
  loose: { target: false, runs: 1 },
} as const;

for (const [level, alone] of Object.entries(LEVELS)) {
  for (const [name, { source, texts }] of Object.entries(LEVEL_LABELS)) {
    const drawn = async (page: import('@playwright/test').Page, site: import('./support/fixtures').Site, addOn: AddOn, config: Record<string, unknown>) => {
      await site.open(scriptPage({
        diagrams: [source],
        addOn,
        init: { startOnLoad: false, securityLevel: level, deterministicIds: true, ...config },
        script: 'mermaid.run().then(() => { window.done = true; });',
      }));
      await waitForDone(page);
      // An image a label holds loads (or fails) after the drawing; what it would run has run once it is complete and the page has gone on.
      await page.waitForFunction(() => Array.from(document.images).every((image) => image.complete));
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
      return page.evaluate(() => {
        const labels = Array.from(document.querySelectorAll('#d1 g.node')).map((n) => n.querySelector('.label, text'));
        return {
          labels: labels.map((l) => l?.innerHTML ?? ''),
          texts: labels.map((l) => (l?.textContent ?? '').replace(/\s+/g, ' ').trim()),
          images: document.images.length,
          level: window.mermaid.mermaidAPI.getConfig().securityLevel,
          ran: window.pwned ?? null,
        };
      });
    };
    /** That the drawing to compare with has what is compared: the label, as this level leaves it. */
    const expectLabel = (d: Awaited<ReturnType<typeof drawn>>) => {
      expect(d.level).toBe(level);
      expect(d.texts).toEqual(texts);
      expect(d.images, 'images in the labels').toBe(1);
      expect(d.labels[0]).toContain('<b>bold</b>');
      expect(d.labels[0]).toContain('href="https://example.com/"');
      expect(d.labels[0]!.includes('target='), 'the target of the link is left').toBe(alone.target);
    };

    test(`when the security level is ${level}, the labels Mermaid cleaned and the level are the same with and without the add-on (${name})`, async ({ page, site }) => {
      const without = await drawn(page, site, 'none', {});
      expectLabel(without);
      expect(without.labels.join()).not.toMatch(/\bon\w+=|<script|javascript:/);
      const withLib = await drawn(page, site, 'sync', {});
      expect(withLib).toEqual(without);
      expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
    });

    test(`when the security level is ${level} and the page lets an event attribute of a label through, the labels, the level and what the label runs (${alone.runs === null ? 'nothing' : 'the attribute'}) are the same with and without the add-on (${name})`, async ({ page, site }) => {
      const config = { dompurifyConfig: { ADD_ATTR: ['onerror'] } };
      const without = await drawn(page, site, 'none', config);
      expectLabel(without);
      expect(without.ran, 'what the label runs without the add-on').toBe(alone.runs);
      expect(without.labels[0]!.includes('onerror='), 'the attribute is let through').toBe(alone.runs !== null);
      const withLib = await drawn(page, site, 'sync', config);
      expect(withLib).toEqual(without);
      expect(await page.locator('#d1 [data-ms-part="next"]').count()).toBe(1);
    });
  }
}

test('when the security level is sandbox and a scripted diagram is drawn from a string and put into the page, it stays in Mermaid\'s frame and one sandboxed error is listed after it', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="box"></div>',
    harness: true,
    init: { startOnLoad: false, securityLevel: 'sandbox' },
    script: `
      (async () => {
        const { svg, bindFunctions } = await mermaid.render('boxed', ${JSON.stringify(HTML_LABELS.flowchart)});
        const box = document.getElementById('box');
        box.innerHTML = svg;
        bindFunctions?.(box);
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  expect(await page.locator('#box > iframe').count()).toBe(1);
  await expect.poll(() => page.evaluate(() => window.__T.shownErrors('box').map((e) => e.kind))).toEqual(['sandboxed']);
  expect(await page.locator('#box > iframe + [data-ms-part="errors"]').count()).toBe(1);
  expect(await page.locator('[data-ms-part="next"]').count()).toBe(0);
});

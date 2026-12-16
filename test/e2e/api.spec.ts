import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, waitForDiagrams, waitForDone, ROOT } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR, withLines, withoutScript } from './support/examples';

const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { version: string };

for (const [name, source] of PAIR) {
  test(`when parse is given a scripted source, a source without a script, a source with mistakes and a non-string (${name}), it never throws and returns the script and errors`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [], init: { startOnLoad: false } }));
    const r = await page.evaluate(([s, plain]) => {
      const { parse } = window.mermaidStepper;
      return {
        scripted: parse(s),
        plain: parse(plain),
        wrong: parse(s + '\n  %% @nonsense'),
        notString: parse(undefined as unknown as string),
      };
    }, [source, withoutScript(source)] as const);
    expect(r.scripted.script).not.toBeNull();
    expect(r.scripted.errors).toEqual([]);
    expect(r.plain).toEqual({ script: null, errors: [] });
    expect(r.wrong.errors.map((e) => e.kind)).toEqual(['unknown-directive']);
    expect(r.notString).toEqual({ script: null, errors: [] });
  });

  test(`when a diagram is driven through the API (${name}), get finds it three ways and each call changes state as the table says`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
    await waitForDone(page);
    const r = await page.evaluate(async () => {
      const ms = window.mermaidStepper;
      const host = document.getElementById('d1') as HTMLElement;
      const p = ms.get(host);
      if (!p) throw new Error('no player');
      const svgId = (host.querySelector('svg') as SVGSVGElement).id;
      const out: Record<string, unknown> = {
        sameByInner: ms.get(host.querySelector('g.node')) === p,
        sameById: ms.get(svgId) === p,
        inList: ms.players.length === 1 && ms.players[0] === p,
        element: p.element === host,
        version: ms.version,
      };
      const total = p.state.total;
      const seen: [string, unknown][] = [];
      const note = (label: string) => seen.push([label, { ...p.state }]);
      p.next(); note('next');
      p.next(); note('next again');
      p.prev(); note('prev');
      p.goto(3, 0.45); note('goto 3 0.45');
      p.goto(999); note('goto past the end');
      p.goto(-5); note('goto before the start');
      p.goto(2);
      p.play(); note('play');
      p.pause(); note('pause');
      p.view('overview'); note('overview');
      p.view('mermaid'); note('mermaid');
      p.view('anim'); note('anim');
      p.reset(); note('reset');
      p.goto(total);
      p.push({ name: 'Extra', caption: 'one more step', do: [] });
      note('push at the end');
      return { out, total, seen };
    });
    expect(r.out).toEqual({ sameByInner: true, sameById: true, inList: true, element: true, version: pkg.version });
    const T = r.total;
    const states = Object.fromEntries(r.seen) as Record<string, { step: number; t: number; total: number; playing: boolean; view: string; group: number | null }>;
    expect(states['next']).toMatchObject({ step: 1, total: T, playing: false, view: 'anim', group: null });
    expect(states['next again']?.step).toBe(2);
    expect(states['prev']).toMatchObject({ step: 1, t: 1 });
    expect(states['goto 3 0.45']).toMatchObject({ step: 3, t: 0.45 });
    expect(states['goto past the end']).toMatchObject({ step: T, t: 1 });
    expect(states['goto before the start']).toMatchObject({ step: 0, t: 1 });
    expect(states['play']).toMatchObject({ playing: true, view: 'anim' });
    expect(states['pause']).toMatchObject({ playing: false, t: 1 });
    expect(states['overview']).toMatchObject({ view: 'overview', group: 1, playing: false });
    expect(states['mermaid']).toMatchObject({ view: 'mermaid', group: null });
    expect(states['anim']).toMatchObject({ view: 'anim', group: null });
    expect(states['reset']).toMatchObject({ step: 0, t: 1 });
    expect(states['push at the end']).toMatchObject({ step: T + 1, total: T + 1 });
  });

  test(`when install is given a default speed of 2, a diagram that does not write a speed opens at 2× (${name})`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source], script: 'mermaidStepper.install(mermaid, { speed: 2 });' }));
    await waitForDiagrams(page);
    await expect(page.locator('#d1 [data-ms-part="speed"]')).toHaveValue('2');
  });

  test(`when attach is called without a source on a drawn diagram, it attaches with the kept source; on an element without an SVG it returns null (${name})`, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source], before: '<div id="empty"></div>' }));
    await waitForDiagrams(page);
    const r = await page.evaluate(() => {
      const ms = window.mermaidStepper;
      const host = document.getElementById('d1') as HTMLElement;
      const total = ms.get(host)?.state.total;
      ms.get(host)?.destroy();
      const again = ms.attach(host);
      return { total, againTotal: again?.state.total, empty: ms.attach(document.getElementById('empty') as HTMLElement) };
    });
    expect(r.againTotal).toBe(r.total);
    expect(r.empty).toBeNull();
    site.expectProblems([expect.stringMatching(/^warning: mermaid-stepper: attach\(\) found no SVG/)]);
  });

  test(`when destroy is called, the SVG is the same as Mermaid drew it and the controls are gone (${name})`, async ({ page, site }) => {
    const drawn = async (addOn: 'none' | 'sync') => {
      await site.open(scriptPage({
        diagrams: [withLines(source)],
        addOn,
        init: { startOnLoad: false, deterministicIds: true },
        script: 'mermaid.run().then(() => { window.done = true; });',
      }));
      await waitForDone(page);
      return page.evaluate((destroy) => {
        const host = document.getElementById('d1') as HTMLElement;
        if (destroy) {
          const p = window.mermaidStepper.get(host);
          p?.next();
          p?.goto(3, 0.5);
          p?.destroy();
        }
        return { svg: host.querySelector('svg')?.outerHTML, html: host.innerHTML };
      }, addOn === 'sync');
    };
    const plain = await drawn('none');
    const after = await drawn('sync');
    expect(after.svg).toBe(plain.svg);
    expect(after.html).toBe(plain.html);
    expect(await page.locator('[data-ms-part]').count()).toBe(0);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(0);
  });
}

test('when a step is pushed while playback waits after the last step, the new step plays and playback then stops at it', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b --> c\n  %% @option stepMs 200\n  %% @option holdMs 1500\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  await page.evaluate(() => window.mermaidStepper.players[0]!.play());
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players[0]!.state.t)).toBe(1);
  await page.evaluate(() => window.mermaidStepper.players[0]!.push({ name: 'two', do: ['X -> c'] }));
  await expect.poll(() => page.evaluate(() => ({ ...window.mermaidStepper.players[0]!.state })), { timeout: 8000 }).toMatchObject({ step: 2, total: 2, t: 1, playing: false });
  await expect(page.locator('#d1 [data-ms-part="play"]')).toHaveText('Play');
});

test('when attach is called on an SVG that already has a player, it returns that player and adds no second one', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  const r = await page.evaluate((src) => {
    const ms = window.mermaidStepper;
    const before = ms.players[0];
    const again = ms.attach(document.querySelector('#d1 svg') as Element, src);
    return { same: again === before, players: ms.players.length, wrappers: document.querySelectorAll('#d1 .ms-player').length };
  }, source);
  expect(r).toEqual({ same: true, players: 1, wrappers: 1 });
});

test('when push is given something that is not an object, or an object whose do is not an array, no step is added and a bad-value error is added for each', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  const r = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    const push = p.push.bind(p) as (input: unknown) => void;
    for (const input of [null, 'X -> b', 3, { name: 'string do', do: 'X -> b' }, { name: 'no do' }]) push(input);
    return { total: p.state.total, errors: p.errors.map((e) => e.kind), shown: document.querySelectorAll('#d1 [data-ms-part="errors"] li').length };
  });
  expect(r).toEqual({ total: 1, errors: ['bad-value', 'bad-value', 'bad-value', 'bad-value', 'bad-value'], shown: 5 });
});

test('when attach is called with a different source on a diagram that has a player, the diagram gets a new player for that source and keeps one set of controls', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  const r = await page.evaluate((src) => {
    const ms = window.mermaidStepper;
    const before = ms.players[0];
    const again = ms.attach(document.getElementById('d1') as Element, `${src}\n  %% @step two\n  %% @do X -> a`);
    return { same: again === before, total: again?.state.total, players: ms.players.length, wrappers: document.querySelectorAll('#d1 .ms-player').length, svgs: document.querySelectorAll('#d1 svg[id]').length };
  }, source);
  expect(r).toEqual({ same: false, total: 2, players: 1, wrappers: 1, svgs: 1 });
});

test('when a player is destroyed while playing, later calls on it do nothing: no timers, no step events, and the SVG stays as Mermaid drew it', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b --> c\n  %% @option stepMs 200\n  %% @option holdMs 50\n  %% @option loop on\n  %% @step one\n  %% @do X a -> b\n  %% @step two\n  %% @do X -> c';
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  const r = await page.evaluate(async () => {
    const p = window.mermaidStepper.players[0]!;
    p.play();
    await new Promise((res) => setTimeout(res, 300));
    p.destroy();
    const svg = (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML;
    const before = window.events.length;
    p.next(); p.play(); p.goto(2); p.view('overview'); p.push({ name: 'more', do: ['X -> a'] });
    await new Promise((res) => setTimeout(res, 800));
    return { events: window.events.length - before, same: (document.querySelector('#d1 svg') as SVGSVGElement).outerHTML === svg, playing: p.state.playing, parts: document.querySelectorAll('#d1 [data-ms-part]').length };
  });
  expect(r).toEqual({ events: 0, same: true, playing: false, parts: 0 });
  expect(site.problems).toEqual([]);
});

test('when install is given an unknown option and a value out of range, both are ignored and one warning names them with what the option takes', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({ diagrams: [source], script: 'mermaidStepper.install(mermaid, { speed: 3, nonsense: true });' }));
  await waitForDiagrams(page);
  await expect(page.locator('#d1 [data-ms-part="speed"]')).toHaveValue('1');
  site.expectProblems(['warning: mermaid-stepper: ignored install options: speed (takes 0.5, 1 or 2), nonsense (not an option).']);
});

test('when view is given a name that is not a view, or goto a step that is not a finite number, nothing changes and the console says why', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b --> c\n  %% @step one\n  %% @do X a -> b\n  %% @step two\n  %% @do X -> c';
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  const r = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    p.goto(1);
    (p.view as (name: string) => void)('typo');
    p.goto(Number.NaN);
    p.goto(Number.POSITIVE_INFINITY);
    return { ...p.state };
  });
  expect(r).toMatchObject({ step: 1, view: 'anim' });
  site.expectProblems([
    'warning: mermaid-stepper: view() takes "anim", "mermaid" or "overview", not "typo"; the view is unchanged.',
    'warning: mermaid-stepper: goto() needs a finite step number, not NaN; the step is unchanged.',
    'warning: mermaid-stepper: goto() needs a finite step number, not Infinity; the step is unchanged.',
  ]);
});

test('when attach is given something that is not an element, or an element whose source was never kept, it returns null and says why', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="own"></div>',
    init: { startOnLoad: false },
    script: "mermaid.render('own-drawing', 'flowchart LR\\n  a --> b').then(({ svg }) => { document.getElementById('own').innerHTML = svg; window.done = true; });",
  }));
  await waitForDone(page);
  const r = await page.evaluate(() => {
    const attach = window.mermaidStepper.attach as (target: unknown, source?: string) => unknown;
    return [attach(null), attach('#own'), attach(document.getElementById('own'))];
  });
  expect(r).toEqual([null, null, null]);
  site.expectProblems([
    expect.stringMatching(/^warning: mermaid-stepper: attach\(\) needs the element that holds the diagram/),
    expect.stringMatching(/^warning: mermaid-stepper: attach\(\) needs the element that holds the diagram/),
    expect.stringMatching(/^warning: mermaid-stepper: attach\(\) has no source for this diagram/),
  ]);
});

test('when the page uses Mermaid\'s dark theme, the parts take the lighter tones made for a dark surface', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @item X at=a\n  %% @step one\n  %% @do X -> b';
  await site.open(scriptPage({ diagrams: [source], before: '<style>body { background: #1e1e1e; color: #eee; }</style>', init: { theme: 'dark' } }));
  await waitForDiagrams(page);
  const r = await page.evaluate(() => {
    const root = document.querySelector('#d1 .ms-player') as HTMLElement;
    const fill = getComputedStyle(document.querySelector('#d1 [data-ms-item="X"] rect') as Element).fill;
    return { dark: root.classList.contains('ms-dark'), tone: getComputedStyle(root).getPropertyValue('--ms-t1').trim(), fill };
  });
  expect(r).toEqual({ dark: true, tone: '#7fb2ea', fill: 'rgb(127, 178, 234)' });
});

test('when a drawing keeps light colours on a dark page, the step name and the current step button can still be read on the page', async ({ page, site }) => {
  // Mermaid's default theme draws light nodes whatever the page is, as a C4 diagram does in every theme.
  const source = 'flowchart LR\n  a --> b\n  %% @item X at=a\n  %% @step one\n  %% @do X -> b';
  await site.open(scriptPage({ diagrams: [source], before: '<style>body { background: #1b1b1f; color: #eee; }</style>' }));
  await waitForDiagrams(page);
  await page.locator('#d1 [data-ms-part="steps"] button').first().click();
  const r = await page.evaluate(() => {
    const root = document.querySelector('#d1 .ms-player') as HTMLElement;
    const channels = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const lum = (c: string) => {
      const [r, g, b] = channels(c).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };
    const page = getComputedStyle(document.body).backgroundColor;
    const name = getComputedStyle(root.querySelector('.ms-name') as Element).color;
    const current = getComputedStyle(root.querySelector('[data-ms-part="steps"] button[aria-current="step"]') as Element);
    return {
      drawingDark: root.classList.contains('ms-dark'),
      pageDark: root.classList.contains('ms-page-dark'),
      nameOnPage: ratio(name, page) >= 4.5,
      labelOnButton: ratio(current.color, current.backgroundColor) >= 4.5,
    };
  });
  expect(r).toEqual({ drawingDark: false, pageDark: true, nameOnPage: true, labelOnButton: true });
});

// The tones of the page follow how bright the page is, and the tones of the drawing follow how bright the drawing is:
// the step name, the current step button and the focus ring are on the page, so they take the tones of the page.
for (const [name, theme, pageStyle, pageDark, drawingDark, pageTone] of [
  ['a drawing that keeps its dark colours on a light page', 'dark', 'body { background: #ffffff; color: #111111; }', false, true, 'rgb(44, 108, 176)'],
  ['a drawing that keeps its light colours on a dark page', 'default', 'body { background: #1b1b1f; color: #eeeeee; }', true, false, 'rgb(127, 178, 234)'],
] as const) {
  test(`when the page has ${name}, the step name, the current step button and the focus ring take the tones made for the page, not for the drawing`, async ({ page, site }) => {
    const source = 'flowchart LR\n  a --> b\n  %% @item X at=a\n  %% @step one\n  %% @do X -> b';
    await site.open(scriptPage({ diagrams: [source], before: `<style>${pageStyle}</style>`, init: { theme } }));
    await waitForDiagrams(page);
    await page.locator('#d1 [data-ms-part="steps"] button').first().click();
    // The next part the keyboard reaches has the ring.
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const root = document.querySelector('#d1 .ms-player') as HTMLElement;
      const current = getComputedStyle(root.querySelector('[data-ms-part="steps"] button[aria-current="step"]') as Element);
      const focused = document.activeElement as HTMLElement;
      const ring = getComputedStyle(focused);
      return {
        drawingDark: root.classList.contains('ms-dark'),
        pageDark: root.classList.contains('ms-page-dark'),
        name: getComputedStyle(root.querySelector('.ms-name') as Element).color,
        button: current.backgroundColor,
        buttonLabel: current.color,
        focusInPlayer: focused.closest('#d1 .ms-player') !== null,
        ring: ring.outlineStyle === 'none' ? null : ring.outlineColor,
        drawingTone: getComputedStyle(root).getPropertyValue('--ms-t1').trim(),
      };
    });
    expect({ drawingDark: r.drawingDark, pageDark: r.pageDark }).toEqual({ drawingDark, pageDark });
    expect(r.focusInPlayer, 'a part of the player has the focus').toBe(true);
    expect(r.name, 'the step name').toBe(pageTone);
    expect(r.button, 'the current step button').toBe(pageTone);
    expect(r.ring, 'the focus ring').toBe(pageTone);
    // The label on the button is dark on the light tones of a dark page, and white on the dark tones of a light page.
    expect(r.buttonLabel).toBe(pageDark ? 'rgb(18, 22, 28)' : 'rgb(255, 255, 255)');
    // The tone the drawing takes for its items is the other one, so the page's tone is not just the drawing's.
    expect(r.drawingTone).toBe(drawingDark ? '#7fb2ea' : '#2c6cb0');
  });
}

// What the page's tones are read on is the page: the step name and the focus ring on the page behind them, the label of the
// current step button on the button's own fill. A drawing that keeps its own brightness on the other kind of page, and each of
// the six tones a step may take, are all measured, as the browser works the colours out.
for (const [name, theme, pageStyle] of [
  ['a drawing that keeps its dark colours on a light page', 'dark', 'body { background: #ffffff; color: #111111; }'],
  ['a drawing that keeps its light colours on a light page', 'default', 'body { background: #ffffff; color: #111111; }'],
  ['a drawing that keeps its light colours on a dark page', 'default', 'body { background: #1b1b1f; color: #eeeeee; }'],
  ['a drawing that keeps its dark colours on a dark page', 'dark', 'body { background: #1b1b1f; color: #eeeeee; }'],
] as const) {
  test(`when the page has ${name}, in each of the six tones the step name and the label of the current step button keep a contrast of at least 4.5:1, and the focus ring at least 3:1, on what is behind them`, async ({ page, site }) => {
    const source = ['flowchart LR', '  a --> b', '  %% @item X at=a', ...[1, 2, 3, 4, 5, 6].flatMap((k) => [`  %% @step step ${k}`, `  %% @do X tone ${k}`, '  %% @do X -> b', '  %% @do X -> a'])].join('\n');
    await site.open(scriptPage({ diagrams: [source], before: `<style>${pageStyle}</style>`, init: { theme } }));
    await waitForDiagrams(page);
    const measured: { tone: number; name: number; label: number; ring: number | null }[] = [];
    for (let tone = 1; tone <= 6; tone++) {
      await page.locator('#d1 [data-ms-part="steps"] button').nth(tone - 1).click();
      // The next part the keyboard reaches has the ring.
      await page.keyboard.press('Tab');
      measured.push(await page.evaluate((k) => {
        const root = document.querySelector('#d1 .ms-player') as HTMLElement;
        const channels = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
        const lum = (c: string) => {
          const [r, g, b] = channels(c).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]; return (hi + 0.05) / (lo + 0.05); };
        const ground = getComputedStyle(document.body).backgroundColor;
        const current = getComputedStyle(root.querySelector('[data-ms-part="steps"] button[aria-current="step"]') as Element);
        const ring = getComputedStyle(document.activeElement as Element);
        return {
          tone: k,
          name: ratio(getComputedStyle(root.querySelector('.ms-name') as Element).color, ground),
          label: ratio(current.color, current.backgroundColor),
          ring: ring.outlineStyle === 'none' ? null : ratio(ring.outlineColor, ground),
        };
      }, tone));
    }
    for (const m of measured) {
      expect(m.name, `tone ${m.tone}: the step name on the page`).toBeGreaterThanOrEqual(4.5);
      expect(m.label, `tone ${m.tone}: the label of the current step button on the button`).toBeGreaterThanOrEqual(4.5);
      expect(m.ring, `tone ${m.tone}: the focus ring on the page`).not.toBeNull();
      expect(m.ring!, `tone ${m.tone}: the focus ring on the page`).toBeGreaterThanOrEqual(3);
    }
  });
}

test('when push is given a name or an event that cannot be turned into text, the step is not added, a bad-value error is added, and the player keeps working', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  const r = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    const push = p.push.bind(p) as (input: unknown) => void;
    push({ name: Object.create(null), do: [] });
    push({ name: 'odd event', do: [Object.create(null)] });
    p.next();
    return { total: p.state.total, step: p.state.step, errors: p.errors.map((e) => e.kind), alive: window.mermaidStepper.players.length };
  });
  expect(r).toEqual({ total: 1, step: 1, errors: ['bad-value', 'bad-value'], alive: 1 });
});

test('when push is given a dur that is not a number, is 0 or is over 20, a bad-value mistake is added and the step takes the default length: stepMs, as a step with no dur does', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b --> c\n  %% @option stepMs 1000\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await page.waitForFunction(() => window.done === true);
  const pushed = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    const push = p.push.bind(p) as (input: unknown) => void;
    for (const dur of ['abc', 0, 21]) push({ name: `dur ${String(dur)}`, do: ['X -> c'], dur });
    return { total: p.state.total, errors: p.errors.map((e) => e.kind) };
  });
  expect(pushed).toEqual({ total: 4, errors: ['bad-value', 'bad-value', 'bad-value'] });
  await page.evaluate(() => window.mermaidStepper.players[0]!.goto(1));
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  const t = () => page.evaluate(() => window.mermaidStepper.players[0]!.state.t);
  for (let step = 2; step <= 4; step++) {
    await page.evaluate(() => window.mermaidStepper.players[0]!.next());
    await page.clock.runFor(500);
    expect(await t(), `step ${step} halfway`).toBeCloseTo(0.5, 1);
    await page.clock.runFor(600);
    expect(await t(), `step ${step} done`).toBe(1);
  }
});

test('when push is given a dur, a name or an event that cannot be converted (a Symbol, an object whose valueOf throws) or an object whose fields throw when read, each is refused or replaced with a bad-value mistake and the player keeps working', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({ diagrams: [source] }));
  await waitForDiagrams(page);
  const r = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    const push = p.push.bind(p) as (input: unknown) => void;
    push({ name: 'symbol dur', do: [], dur: Symbol('dur') });
    push({ name: 'throwing dur', do: [], dur: { valueOf() { throw new Error('no number'); } } });
    push({ name: Symbol('name'), do: [] });
    push({ name: 'symbol event', do: [Symbol('event')] });
    push({ name: 'throwing do', get do() { throw new Error('no list'); } });
    p.next();
    return { total: p.state.total, step: p.state.step, errors: p.errors.map((e) => e.kind), alive: window.mermaidStepper.players.length, internal: p.errors.some((e) => e.kind === 'internal') };
  });
  // The two steps with a wrong dur are added with dur 1; the other three are not added.
  expect(r).toEqual({ total: 3, step: 1, errors: ['bad-value', 'bad-value', 'bad-value', 'bad-value', 'bad-value'], alive: 1, internal: false });
});

test('when push is refused many times, the first 100 mistakes are listed, then one over-limit entry says later ones are not listed, and the list stops growing', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({ diagrams: [source], before: '<div id="seen"></div>', script: "document.getElementById('wrap').addEventListener('mermaid-stepper:error', () => { window.errorEvents = (window.errorEvents || 0) + 1; });" }));
  await waitForDiagrams(page);
  const r = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    const push = p.push.bind(p) as (input: unknown) => void;
    for (let k = 0; k < 2_000; k++) push(null);
    const errors = p.errors;
    return {
      count: errors.length,
      kinds: [...new Set(errors.slice(0, 100).map((e) => e.kind))],
      last: errors[100],
      shown: document.querySelectorAll('#d1 [data-ms-part="errors"] li').length,
      events: window.errorEvents,
    };
  });
  expect(r).toEqual({
    count: 101,
    kinds: ['bad-value'],
    last: { kind: 'over-limit', line: null, message: 'push has added 100 mistakes; later ones are not listed' },
    shown: 101,
    events: 101,
  });
});

test('when a step over the limit of 500 steps is pushed 150 times, the first 100 mistakes are listed as over-limit, then one more over-limit entry says later ones are not listed, and the list stops growing', async ({ page, site }) => {
  const steps = Array.from({ length: 500 }, (_, i) => `  %% @step s${i + 1}`);
  const source = ['flowchart LR', '  a --> b', ...steps].join('\n');
  await site.open(scriptPage({ diagrams: [source], init: { startOnLoad: false }, script: "document.getElementById('wrap').addEventListener('mermaid-stepper:error', () => { window.errorEvents = (window.errorEvents || 0) + 1; }); mermaid.run().then(() => { window.done = true; });" }));
  await waitForDone(page);
  const r = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    for (let k = 0; k < 150; k++) p.push({ name: `over ${k}`, do: [] });
    const errors = p.errors;
    return {
      total: p.state.total,
      count: errors.length,
      kinds: [...new Set(errors.slice(0, 100).map((e) => e.kind))],
      messages: [...new Set(errors.slice(0, 100).map((e) => e.message))],
      last: errors[100],
      shown: document.querySelectorAll('#d1 [data-ms-part="errors"] li').length,
      events: window.errorEvents,
    };
  });
  expect(r).toEqual({
    total: 500,
    count: 101,
    kinds: ['over-limit'],
    messages: ['A diagram can have at most 500 steps; the pushed step was not added'],
    last: { kind: 'over-limit', line: null, message: 'push has added 100 mistakes; later ones are not listed' },
    shown: 101,
    events: 101,
  });
});

test('when attach is given the SVG of a diagram that has a player and another source, the new player belongs to the diagram\'s element on the page, its ready event reaches the page, and a source with a mistake that keeps it static lists the mistake there', async ({ page, site }) => {
  const one = 'flowchart LR\n  a --> b\n  %% @title One\n  %% @step Go\n  %% @do A a -> b';
  const two = 'flowchart LR\n  a --> b\n  %% @title Two\n  %% @step Go\n  %% @do B a -> b';
  const bad = 'flowchart LR\n  a --> b\n  %%\n  %% @step Go';
  await site.open(scriptPage({ diagrams: [one] }));
  await waitForDiagrams(page);
  const r = await page.evaluate(([two, bad]) => {
    const ms = window.mermaidStepper;
    const before = window.events.filter((e) => e.type === 'ready').length;
    const p2 = ms.attach(document.querySelector('#d1 svg') as Element, two);
    const ok = {
      host: p2?.element.id ?? null,
      connected: p2?.element.isConnected ?? null,
      ready: window.events.filter((e) => e.type === 'ready').length - before,
      title: document.querySelector('#d1 [data-ms-part="title"]')?.textContent ?? null,
    };
    const p3 = ms.attach(document.querySelector('#d1 svg') as Element, bad);
    const shown = Array.from(document.querySelectorAll('#d1 [data-ms-part="errors"] li')).map((li) => li.getAttribute('data-ms-kind'));
    return { ok, bad: { returned: p3, shown, players: ms.players.length } };
  }, [two, bad]);
  expect(r).toEqual({ ok: { host: 'd1', connected: true, ready: 1, title: 'Two' }, bad: { returned: null, shown: ['bare-comment'], players: 0 } });
});

test('when push is given a "do" array whose iterator would yield a million events, it reads the array\'s own elements by index, never calls the iterator, and adds the step', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b --> c\n  %% @item A at=a\n  %% @step one\n  %% @do A -> b';
  await site.open(scriptPage({ diagrams: [source], harness: true }));
  await waitForDiagrams(page);
  const r = await page.evaluate(() => {
    const p = window.mermaidStepper.players[0]!;
    let yielded = 0;
    const list = ['A -> c'];
    Object.defineProperty(list, Symbol.iterator, {
      value: function* () {
        for (let i = 0; i < 1e6; i++) {
          yielded++;
          yield 'A -> b';
        }
      },
    });
    p.push({ name: 'two', do: list });
    p.goto(2);
    return { yielded, total: p.state.total, errors: p.errors.map((e) => e.kind), places: window.__T.itemNodes('#d1') };
  });
  expect(r).toEqual({ yielded: 0, total: 2, errors: [], places: { A: 'c' } });
});

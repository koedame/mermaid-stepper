import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { PAIR } from './support/examples';

for (const callBind of [true, false]) {
  test(`when the page renders from a string and inserts the SVG itself ${callBind ? 'calling' : 'without calling'} bindFunctions, the inserted diagram gets one set of controls, also after inserting it again`, async ({ page, site }) => {
    await site.open(scriptPage({
      diagrams: [],
      before: '<div id="box1"></div><div id="box2"></div>',
      init: { startOnLoad: false },
      script: `
        window.sources = ${JSON.stringify(PAIR.map(([, s]) => s))};
        window.draw = async (callBind) => {
          for (const [i, src] of window.sources.entries()) {
            const { svg, bindFunctions } = await mermaid.render('r' + i, src);
            const box = document.getElementById('box' + (i + 1));
            box.innerHTML = svg;
            if (callBind && bindFunctions) bindFunctions(box);
          }
        };
        window.draw(${callBind}).then(() => { window.done = true; });`,
    }));
    await waitForDone(page);
    const controls = () => page.evaluate(() => ['box1', 'box2'].map((id) => document.querySelectorAll(`#${id} [data-ms-part="next"]`).length));
    await expect.poll(controls).toEqual([1, 1]);
    await page.evaluate((b) => (window.draw as (b: boolean) => Promise<void>)(b), callBind);
    await expect.poll(controls).toEqual([1, 1]);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(2);
    expect(site.problems).toEqual([]);
  });
}

test('when two scripted diagrams rendered from strings are put into the same element, each gets one set of controls and the page keeps responding', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="out"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        const out = document.getElementById('out');
        const sources = ${JSON.stringify(PAIR.map(([, s]) => s))};
        for (const [i, src] of sources.entries()) out.insertAdjacentHTML('beforeend', (await mermaid.render('two' + i, src)).svg);
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  await expect.poll(() => page.evaluate(() => ({
    controls: document.querySelectorAll('#out [data-ms-part="next"]').length,
    players: window.mermaidStepper.players.length,
    svgs: document.querySelectorAll('#out [data-ms-part="stage"] > svg').length,
  }))).toEqual({ controls: 2, players: 2, svgs: 2 });
});

test('when a page puts a newly rendered SVG into the same element several times, only the diagram on the page keeps a player', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="box"></div>',
    init: { startOnLoad: false },
    script: `
      window.source = ${JSON.stringify(PAIR[0]?.[1])};
      window.draw = async () => { document.getElementById('box').innerHTML = (await mermaid.render('again', window.source)).svg; };
      window.done = true;`,
  }));
  await waitForDone(page);
  for (let i = 0; i < 4; i++) await page.evaluate(() => (window.draw as () => Promise<void>)());
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#box [data-ms-part="next"]').length)).toBe(1);
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
});

test('when the page copies a drawn diagram that has a player (a zoom or full-screen view), the copy gets no player of its own', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="box"></div><div id="zoom"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        document.getElementById('box').innerHTML = (await mermaid.render('copied', ${JSON.stringify(PAIR[0]?.[1])})).svg;
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  await expect.poll(() => page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
  await page.evaluate(async () => {
    window.mermaidStepper.players[0]!.next();
    const copy = (document.querySelector('#box svg') as SVGSVGElement).cloneNode(true);
    document.getElementById('zoom')!.appendChild(copy);
    await new Promise((r) => setTimeout(r, 50));
  });
  expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
  expect(await page.evaluate(() => document.querySelectorAll('#zoom [data-ms-part]').length)).toBe(0);
});

test('when more than 100 scripted diagrams are rendered from strings and never put into the page, only the latest 100 sources are kept', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="first"></div><div id="oldest"></div><div id="last"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        const source = ${JSON.stringify(PAIR[0]?.[1])};
        window.svgs = [];
        for (let i = 0; i < 101; i++) window.svgs.push((await mermaid.render('many' + i, source)).svg);
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  await page.evaluate(async () => {
    const svgs = (window as unknown as { svgs: string[] }).svgs;
    document.getElementById('first')!.innerHTML = svgs[0]!;
    document.getElementById('oldest')!.innerHTML = svgs[1]!;
    document.getElementById('last')!.innerHTML = svgs[100]!;
    await new Promise((r) => setTimeout(r, 50));
  });
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#last [data-ms-part="next"]').length)).toBe(1);
  // The 2nd diagram is the oldest of the latest 100: it is still kept, so it gets a player (a limit of 1 or 50 would drop it).
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#oldest [data-ms-part="next"]').length)).toBe(1);
  expect(await page.evaluate(() => document.querySelectorAll('#first [data-ms-part]').length)).toBe(0);
});

test('when a scripted source with a script after diagram code is drawn from a string and Mermaid rejects it, the page gets the same rejection as without the add-on and the console names the script mistake and the render id', async ({ page, site }) => {
  const broken = `${PAIR[0]?.[1]}\n  src --> q %% @do A -> q`;
  const failure = async (addOn: 'none' | 'sync') => {
    await site.open(scriptPage({
      diagrams: [],
      addOn,
      init: { startOnLoad: false },
      script: `mermaid.render('broken', ${JSON.stringify(broken)}).then(() => { window.failure = 'none'; window.done = true; }, (e) => { window.failure = String(e && e.message); window.done = true; });`,
    }));
    await waitForDone(page);
    return page.evaluate(() => window.failure);
  };
  const without = await failure('none');
  const withLib = await failure('sync');
  expect(without).not.toBe('none');
  expect(withLib).toBe(without);
  const line = broken.split('\n').length;
  site.expectProblems([expect.stringMatching(new RegExp(`^warning: mermaid-stepper: Mermaid could not draw the diagram "broken"[^]*Line ${line}: A script must be on a line of its own`))]);
});

test('when a diagram drawn from a string is put into a shadow root and bindFunctions is called, it gets a player styled inside that shadow root', async ({ page, site }) => {
  const source = 'flowchart LR\n  a --> b\n  %% @cap b 2\n  %% @step one\n  %% @do X a -> b';
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="host"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        const shadow = document.getElementById('host').attachShadow({ mode: 'open' });
        shadow.innerHTML = '<div id="box"></div>';
        const box = shadow.getElementById('box');
        const { svg, bindFunctions } = await mermaid.render('shadowed', ${JSON.stringify(source)});
        box.innerHTML = svg;
        bindFunctions?.(box);
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  const r = await page.evaluate(() => {
    const shadow = document.getElementById('host')!.shadowRoot!;
    const cell = shadow.querySelector('.ms-cell');
    return {
      players: window.mermaidStepper.players.length,
      styled: !!shadow.querySelector('style[data-mermaid-stepper]'),
      cellFill: cell ? getComputedStyle(cell).fill : null,
    };
  });
  expect(r).toEqual({ players: 1, styled: true, cellFill: 'none' });
});

test('when Mermaid rejects a scripted source drawn from a string, drawing a correct source under the same id afterwards still gets a player', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="box"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        await mermaid.render('again', 'flowchart LR\\n  a --> --> b\\n  %% @step one').catch(() => undefined);
        document.getElementById('box').innerHTML = (await mermaid.render('again', ${JSON.stringify(PAIR[0]?.[1])})).svg;
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#box [data-ms-part="next"]').length)).toBe(1);
});

test('when a page draws under one id again before the last drawing has finished (a live preview), the drawing it puts in gets one player for its own script and Mermaid\'s unfinished drawing gets none', async ({ page, site }) => {
  const [, first] = PAIR[0] as [string, string];
  const second = `${first}\n  %% @step extra\n  %% @do A -> q`;
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="box"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        const a = mermaid.render('preview', ${JSON.stringify(first)});
        const b = mermaid.render('preview', ${JSON.stringify(second)});
        const [ra, rb] = await Promise.all([a, b]);
        window.returned = [ra.svg, rb.svg].map((s) => s.includes('ms-player') || s.includes('ms-overlay'));
        document.getElementById('box').innerHTML = rb.svg;
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#box [data-ms-part="next"]').length)).toBe(1);
  expect(await page.evaluate(() => window.returned)).toEqual([false, false]);
  expect(await page.evaluate(() => window.mermaidStepper.players.map((p) => p.state.total))).toEqual([await page.evaluate((s) => window.mermaidStepper.parse(s).script!.steps.length, second)]);
});

const SCRIPTED = 'flowchart LR\n  a --> b\n  %% @step Go\n  %% @do A a -> b';
const PLAIN = 'flowchart LR\n  a --> b --> c';

test('when a page draws a scripted source and then one without a script under one id before the first has finished (a live preview whose last script line was just removed), the second comes back as Mermaid drew it, and putting it in gives no player and no list of mistakes', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="box"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        const a = mermaid.render('live', ${JSON.stringify(SCRIPTED)});
        const b = mermaid.render('live', ${JSON.stringify(PLAIN)});
        await a;
        const rb = await b;
        window.returned = rb.svg;
        document.getElementById('box').innerHTML = rb.svg;
        await new Promise((r) => setTimeout(r, 100));
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  const r = await page.evaluate(() => ({
    marked: /ms-errors|ms-player|ms-overlay|data-ms-/.test(window.returned as string),
    players: window.mermaidStepper.players.length,
    lists: document.querySelectorAll('.ms-errors').length,
    nodes: document.querySelectorAll('#box svg g.node').length,
  }));
  expect(r).toEqual({ marked: false, players: 0, lists: 0, nodes: 3 });
});

test('when a page draws a scripted source and then one without a script under one id, and puts the first in while the second is drawn, the first gets its player and the second, put in its place, gets none', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="box"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        const a = mermaid.render('live', ${JSON.stringify(SCRIPTED)});
        const b = mermaid.render('live', ${JSON.stringify(PLAIN)});
        const ra = await a;
        document.getElementById('box').innerHTML = ra.svg;
        await new Promise((r) => setTimeout(r, 100));
        window.first = { players: mermaidStepper.players.length, controls: document.querySelectorAll('#box [data-ms-part="next"]').length };
        const rb = await b;
        window.returned = rb.svg;
        document.getElementById('box').innerHTML = rb.svg;
        await new Promise((r) => setTimeout(r, 100));
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.first)).toEqual({ players: 1, controls: 1 });
  const r = await page.evaluate(() => ({
    marked: /ms-errors|ms-player|ms-overlay|data-ms-/.test(window.returned as string),
    players: window.mermaidStepper.players.length,
    lists: document.querySelectorAll('.ms-errors').length,
  }));
  expect(r).toEqual({ marked: false, players: 0, lists: 0 });
});

test('when a page draws a scripted source and then one without a script under one id, and puts the second in before the first, the first, put in later, gets its player and the second gets none', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="plain"></div><div id="scripted"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        const a = mermaid.render('live', ${JSON.stringify(SCRIPTED)});
        const b = mermaid.render('live', ${JSON.stringify(PLAIN)});
        const [ra, rb] = await Promise.all([a, b]);
        window.returned = rb.svg;
        document.getElementById('plain').innerHTML = rb.svg;
        await new Promise((r) => setTimeout(r, 100));
        window.before = { players: mermaidStepper.players.length };
        document.getElementById('scripted').innerHTML = ra.svg;
        await new Promise((r) => setTimeout(r, 100));
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.before)).toEqual({ players: 0 });
  const r = await page.evaluate(() => ({
    marked: /ms-errors|ms-player|ms-overlay|data-ms-/.test(window.returned as string),
    players: window.mermaidStepper.players.map((p) => p.element.id),
    controlsInScripted: document.querySelectorAll('#scripted [data-ms-part="next"]').length,
    controlsInPlain: document.querySelectorAll('#plain [data-ms-part]').length,
    lists: document.querySelectorAll('.ms-errors:not([hidden])').length,
  }));
  expect(r).toEqual({ marked: false, players: ['scripted'], controlsInScripted: 1, controlsInPlain: 0, lists: 0 });
});

for (const together of [true, false]) {
  test(`when the label of a diagram drawn from a string holds an <svg> with the id of another drawing, and both are put in ${together ? 'at once' : 'one after the other'}, each diagram gets its own player and the label gets nothing`, async ({ page, site }) => {
    const withSvg = 'flowchart LR\n  a["hello <svg id=\'r2\' width=\'10\' height=\'10\'></svg>"] --> b[B]\n  %% @title First\n  %% @step s1\n  %% @do X a -> b';
    const other = 'flowchart LR\n  p[P] --> q[Q]\n  %% @title Second\n  %% @step s1\n  %% @do Y p -> q';
    await site.open(scriptPage({
      diagrams: [],
      before: '<div id="out"></div>',
      init: { startOnLoad: false, securityLevel: 'strict' },
      script: `
        (async () => {
          const ra = await mermaid.render('r1', ${JSON.stringify(withSvg)});
          const rb = await mermaid.render('r2', ${JSON.stringify(other)});
          const out = document.getElementById('out');
          if (${together}) out.innerHTML = '<div id="ha">' + ra.svg + '</div><div id="hb">' + rb.svg + '</div>';
          else {
            out.innerHTML = '<div id="ha">' + ra.svg + '</div>';
            await new Promise((r) => setTimeout(r, 100));
            out.insertAdjacentHTML('beforeend', '<div id="hb">' + rb.svg + '</div>');
          }
          await new Promise((r) => setTimeout(r, 100));
          window.done = true;
        })();`,
    }));
    await waitForDone(page);
    const r = await page.evaluate(() => ({
      labelSvg: !!document.querySelector('#ha foreignObject svg#r2, #ha g.node svg#r2'),
      players: window.mermaidStepper.players.map((p) => ({ host: p.element.id, title: p.element.querySelector('[data-ms-part="title"]')?.textContent })),
      lists: document.querySelectorAll('.ms-errors:not([hidden])').length,
    }));
    expect(r).toEqual({ labelSvg: true, players: [{ host: 'ha', title: 'First' }, { host: 'hb', title: 'Second' }], lists: 0 });
  });
}

const SOURCE_A = 'flowchart LR\n  a[A1] --> b[A2]\n  %% @title Source A\n  %% @step a1\n  %% @do X a -> b';
const SOURCE_B = 'flowchart LR\n  p[B1] --> q[B2] --> r[B3]\n  %% @title Source B\n  %% @step b1\n  %% @do Y p -> q\n  %% @step b2\n  %% @do Y -> r';

for (const order of ['earlier first', 'later first'] as const) {
  test(`when two drawings under one render id have both finished before the page puts them in (${order}), each drawing gets a player for its own source, and nothing is listed`, async ({ page, site }) => {
    await site.open(scriptPage({
      diagrams: [],
      before: '<div id="c1"></div><div id="c2"></div>',
      init: { startOnLoad: false },
      script: `
        (async () => {
          const [a, b] = await Promise.all([mermaid.render('t1', ${JSON.stringify(SOURCE_A)}), mermaid.render('t1', ${JSON.stringify(SOURCE_B)})]);
          const put = (id, svg) => new Promise((r) => { document.getElementById(id).innerHTML = svg; setTimeout(r, 50); });
          if (${order === 'earlier first'}) { await put('c1', a.svg); await put('c2', b.svg); }
          else { await put('c2', b.svg); await put('c1', a.svg); }
          window.done = true;
        })();`,
    }));
    await waitForDone(page);
    const r = await page.evaluate(() => ['c1', 'c2'].map((id) => {
      const p = window.mermaidStepper.get(document.getElementById(id)!);
      return p ? { title: p.element.querySelector('[data-ms-part="title"]')?.textContent, total: p.state.total, errors: p.errors.length } : null;
    }));
    expect(r).toEqual([{ title: 'Source A', total: 1, errors: 0 }, { title: 'Source B', total: 2, errors: 0 }]);
    expect(await page.evaluate(() => document.querySelectorAll('.ms-errors:not([hidden])').length)).toBe(0);
  });
}

test('when the page changes the text of a drawing from a string before the library sees it put in, the drawing still gets a player for the source of the latest drawing under its id', async ({ page, site }) => {
  await site.open(scriptPage({
    diagrams: [],
    before: '<div id="c1"></div>',
    init: { startOnLoad: false },
    script: `
      (async () => {
        const { svg } = await mermaid.render('changed', ${JSON.stringify(SOURCE_B)});
        const box = document.getElementById('c1');
        box.innerHTML = svg;
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = 'A diagram';
        box.querySelector('svg').prepend(title);
        await new Promise((r) => setTimeout(r, 50));
        window.done = true;
      })();`,
  }));
  await waitForDone(page);
  expect(await page.evaluate(() => window.mermaidStepper.players.map((p) => ({ title: p.element.querySelector('[data-ms-part="title"]')?.textContent, total: p.state.total })))).toEqual([{ title: 'Source B', total: 2 }]);
});

for (const [name, source] of PAIR) {
  test(`when the element that holds a scripted diagram (${name}) rendered from a string is taken out of the page and put back later, the diagram is still drawn, gets one set of controls again, and plays`, async ({ page, site }) => {
    await site.open(scriptPage({
      diagrams: [],
      before: '<div id="other"></div><div id="box"></div>',
      init: { startOnLoad: false },
      script: `
        (async () => {
          const { svg, bindFunctions } = await mermaid.render('r1', ${JSON.stringify(source)});
          const box = document.getElementById('box');
          box.innerHTML = svg;
          if (bindFunctions) bindFunctions(box);
          window.done = true;
        })();`,
    }));
    await waitForDone(page);
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('#box [data-ms-part="next"]').length)).toBe(1);
    const nodes = await page.evaluate(() => document.querySelectorAll('#box g.node').length);
    expect(nodes, 'nodes drawn').toBeGreaterThan(0);
    await page.evaluate(async () => {
      const host = document.getElementById('box') as HTMLElement;
      const place = { parent: host.parentNode as Node, next: host.nextSibling };
      host.remove();
      // Something else on the page changes while the diagram is out.
      await new Promise((r) => setTimeout(r, 50));
      window.mermaidStepper.get('nothing');
      document.getElementById('other')?.remove();
      await new Promise((r) => setTimeout(r, 50));
      place.parent.insertBefore(host, place.next);
    });
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('#box [data-ms-part="next"]').length)).toBe(1);
    expect(await page.evaluate(() => document.querySelectorAll('#box g.node').length)).toBe(nodes);
    expect(await page.evaluate(() => document.querySelectorAll('#box [data-ms-part="stage"] > svg').length)).toBe(1);
    expect(await page.evaluate(() => window.mermaidStepper.players.length)).toBe(1);
    await page.locator('#box [data-ms-part="next"]').click();
    expect(await page.evaluate(() => window.mermaidStepper.players[0]!.state.step)).toBe(1);
    // The layer of the player is drawn on the diagram and moves with the step.
    expect(await page.evaluate(() => document.querySelectorAll('#box .ms-overlay').length)).toBe(1);
    expect(await page.evaluate(() => { const p = window.mermaidStepper.players[0]!; p.goto(1, 0.5); return p.errors.length; })).toBe(0);
    expect(site.problems).toEqual([]);
  });
}

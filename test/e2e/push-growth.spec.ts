import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';

/*
 * How the time `push` takes grows with the steps pushed. A page that builds a walk-through as it
 * goes calls `push` once for every step, so the total over many calls must grow in proportion to
 * their number: with four times as many pushes it takes about four times as long. A push that
 * plays and plans the whole script again makes it grow with the square (sixteen times). The limit
 * is nearly twice the proportional growth, so that the square fails on any machine and a
 * proportional one passes on a slow one. The time is judged by how it grows, never against a
 * time the machine must beat.
 */

const SLICES = 60;
const SMALL = 100;
const LARGE = 400;
/** How many times the total may grow with the number of pushes (proportional growth is 4, the square 16). */
const MOST = 7;

const source = ['pie', ...Array.from({ length: SLICES }, (_, i) => `  "s${i}" : 1`), '  %% @step first', '  %% @do focus #1'].join('\n');

/** What each pushed step does, by how the pushes are made. */
const WAYS: { what: string; step: string }[] = [
  { what: 'each step lights one slice', step: `({ name: "s" + i, do: ["focus #" + (1 + (i % ${SLICES}))] })` },
  { what: 'each step does nothing', step: '({ name: "s" + i, do: [] })' },
  { what: 'steps hide a slice and show it again, one after the other', step: `({ name: "s" + i, do: [(i % 2 ? "show" : "hide") + " #" + (1 + ((i >> 1) % ${SLICES}))] })` },
];

for (const way of WAYS) {
  test(`when ${way.what}, pushing ${LARGE} steps takes at most ${MOST} times as long as ${SMALL}, not ${(LARGE / SMALL) ** 2} times`, async ({ page, site }) => {
    test.setTimeout(240_000);
    await site.open(scriptPage({
      diagrams: [source],
      harness: true,
      init: { startOnLoad: false, maxTextSize: 1_000_000 },
      script: 'mermaid.run().then(() => { window.done = true; });',
    }));
    await waitForDone(page);
    const pushed = (count: number) => page.evaluate(({ count: n, make }) => {
      const host = document.getElementById('d1') as HTMLElement;
      window.mermaidStepper.get(host)?.destroy();
      window.mermaidStepper.attach(host, (window as unknown as { SRC: string }).SRC);
      const player = window.mermaidStepper.get(host)!;
      const step = new Function('i', `return ${make}`) as (i: number) => Parameters<typeof player.push>[0];
      const t0 = performance.now();
      for (let i = 0; i < n; i++) player.push(step(i));
      return { ms: performance.now() - t0, total: player.state.total, errors: player.errors.map((e) => e.kind) };
    }, { count, make: way.step });
    await page.evaluate((src) => { (window as unknown as { SRC: string }).SRC = src; }, source);
    const few = await pushed(SMALL);
    const many = await pushed(LARGE);
    const ratio = (many.ms + 20) / (few.ms + 20);
    const said = `${few.ms.toFixed(0)} ms for ${SMALL} pushes, ${many.ms.toFixed(0)} ms for ${LARGE}: ${ratio.toFixed(1)} times, at most ${MOST}`;
    test.info().annotations.push({ type: 'attach', description: said });
    expect([few.errors, many.errors]).toEqual([[], []]);
    expect([few.total, many.total], 'every push is added').toEqual([1 + SMALL, 1 + LARGE]);
    expect(ratio, said).toBeLessThanOrEqual(MOST);
  });

  test(`when ${way.what}, a push after ${LARGE} steps works out no more than one after ${SMALL}: the steps before it are not played and planned again`, async ({ page, site }) => {
    await site.open(scriptPage({
      diagrams: [source],
      init: { startOnLoad: false, maxTextSize: 1_000_000 },
      script: 'mermaid.run().then(() => { window.done = true; });',
    }));
    await waitForDone(page);
    const r = await page.evaluate(({ small, large, make }) => {
      const player = window.mermaidStepper.players[0]!;
      const step = new Function('i', `return ${make}`) as (i: number) => Parameters<typeof player.push>[0];
      // What is worked out is kept in maps and sets: those made, read and written are counted, by the page's own.
      let work = 0;
      const globals = window as unknown as Record<string, new (...args: unknown[]) => object>;
      for (const name of ['Map', 'Set']) {
        const Own = globals[name]!;
        globals[name] = class extends Own {
          constructor(...args: unknown[]) {
            super(...args);
            work++;
          }
        };
        const proto = Own.prototype as Record<string, (...args: unknown[]) => unknown>;
        for (const method of ['get', 'set', 'has', 'add']) {
          const own = proto[method];
          if (own) proto[method] = function (this: unknown, ...args: unknown[]) { work++; return own.apply(this, args); };
        }
      }
      /** The diagram has a step before the first one pushed. */
      const push = () => player.push(step(player.state.total - 1));
      /** The work of the two pushes after `n` steps: two, so that a step that shows a part is compared with one that does too. */
      const after = (n: number) => {
        while (player.state.total < n) push();
        work = 0;
        for (let k = 0; k < 2; k++) push();
        return work;
      };
      return { small: after(small), large: after(large), total: player.state.total, errors: player.errors.map((e) => e.kind) };
    }, { small: SMALL, large: LARGE, make: way.step });
    expect(r.errors).toEqual([]);
    expect(r.total).toBe(LARGE + 2);
    expect(r.small, 'maps and sets made, read and written by two pushes').toBeGreaterThan(0);
    expect(r.large, `maps and sets made, read and written by two pushes: ${r.small} after ${SMALL} steps`).toBeLessThanOrEqual(r.small * 1.25);
  });
}

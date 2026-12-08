import type { Page } from '@playwright/test';
import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';

const FLOW = [
  'flowchart LR',
  '  a[Order] --> b{In stock?}',
  '  b -->|yes| c[Pack]',
  '  b -->|no| d[Back-order]',
  '  c --> e[Ship]',
  '  d --> e',
  '  %% @hide c d e',
  '  %% @step Check: is it in stock',
  '  %% @do focus b',
  '  %% @step Yes: pack it',
  '  %% @do show c',
  '  %% @step No: back-order it',
  '  %% @do show d',
  '  %% @do spotlight d',
  '  %% @step Ship: both ways end here',
  '  %% @do show e',
  '  %% @do hide d',
  '  %% @step All again',
  '  %% @do show d',
  '  %% @do spotlight a b',
].join('\n');

const SEQUENCE = [
  'sequenceDiagram',
  '  participant B as Browser',
  '  participant A as App server',
  '  participant D as Database',
  '  B->>A: POST /login',
  '  A->>D: find the user',
  '  D-->>A: the stored hash',
  '  A-->>B: a session id',
  '  %% @hide #2..',
  '  %% @step Send',
  '  %% @do focus #1',
  '  %% @step Look up',
  '  %% @do show #2',
  '  %% @step Hash',
  '  %% @do show #3',
  '  %% @do spotlight #3',
  '  %% @step Hide again',
  '  %% @do hide #2',
  '  %% @step Session',
  '  %% @do show #2 #4',
].join('\n');

interface Box { name: string; x: number; y: number; w: number; h: number }

const boxesAt = (page: Page, step: number, progress: number): Promise<Box[]> => page.evaluate(([step, progress]) => {
  window.mermaidStepper.players[0]!.goto(step as number, progress as number);
  const svg = document.querySelector('#d1 svg') as SVGSVGElement;
  return Array.from(svg.querySelectorAll('*'))
    .filter((el) => !el.closest('.ms-overlay') && !el.closest('defs, style, marker'))
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { name: `${el.tagName}${el.id ? `#${el.id}` : ''}`, x: r.x, y: r.y, w: r.width, h: r.height };
    });
}, [step, progress]);

const centre = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

const LIT_OUTLINE = 2;

const drift = (start: Box[], now: Box[], label: string): string[] => start.flatMap((a, i) => {
  const b = now[i]!;
  const [from, to] = [centre(a), centre(b)];
  return [
    ...(['x', 'y'] as const).filter((key) => Math.abs(from[key] - to[key]) > 1).map((key) => `${label}: ${a.name} centre ${key} ${from[key].toFixed(1)} -> ${to[key].toFixed(1)}`),
    ...(['w', 'h'] as const).filter((key) => Math.abs(a[key] - b[key]) > LIT_OUTLINE).map((key) => `${label}: ${a.name} ${key} ${a[key].toFixed(1)} -> ${b[key].toFixed(1)}`),
  ];
});

for (const [name, source] of [['a flowchart', FLOW], ['a sequence diagram', SEQUENCE]] as const) {
  test(`when ${name} steps with @hide, show, hide, focus and spotlight, forward, in the middle of a step and back, every element of the drawing keeps its centre to within 1 px and its size to within the outline of a lit part (2 px) of step 0`, { tag: '@engines' }, async ({ page, site }) => {
    await site.open(scriptPage({ diagrams: [source] }));
    await waitForDiagrams(page);
    const steps = await page.evaluate(() => window.mermaidStepper.players[0]!.state.total);
    expect(steps).toBeGreaterThan(3);
    const moments: [number, number][] = [];
    for (let s = 0; s <= steps; s++) moments.push([s, 1]);
    for (let s = 1; s <= steps; s++) moments.push([s, 0.5]);
    for (let s = steps; s >= 0; s--) moments.push([s, 1]);
    const start = await boxesAt(page, 0, 1);
    expect(start.length, 'elements found').toBeGreaterThan(5);
    const moved: string[] = [];
    for (const [s, t] of moments) {
      const now = await boxesAt(page, s, t);
      expect(now.length, `elements at step ${s}`).toBe(start.length);
      moved.push(...drift(start, now, `step ${s} at ${t}`));
    }
    expect(moved).toEqual([]);
  });
}

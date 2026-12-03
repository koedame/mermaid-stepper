import { test, expect, waitForDone } from './support/fixtures';
import { scriptPage } from './support/pages';
import { HEAD_CASES } from './support/head-samples';
import { KIND_FILES, KINDS_FROM_12 } from './support/plain-draw';
import { kindExample } from './support/examples';

type Page = import('@playwright/test').Page;
type Point = [number, number];
type Seen = { heads: ReturnType<typeof window.__T.headsSeen>; lines: ReturnType<typeof window.__T.linesSeen> };

/** How far (in pixels on screen) an end of a line may be from where a head is for them to be taken as the same place. */
const SAME_PLACE = 1.5;
/** How far (in pixels) the tip of a head may move when its line is lit. */
const TIP_MOVE = 1;
/** The same for a head the overlay draws itself where Mermaid's line has none that can be lit: it is a drawing of its own (a plain triangle), which Mermaid's head, set back a little by its marker, is not. */
const TIP_MOVE_OWN = 1.5;

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

async function open(page: Page, site: { open(html: string): Promise<void> }, source: string): Promise<void> {
  await site.open(scriptPage({ diagrams: [source], harness: true, init: { startOnLoad: false }, script: 'mermaid.run().then(() => { window.done = true; });' }));
  await waitForDone(page);
}

async function seenAt(page: Page, step: number, t: number): Promise<Seen> {
  await page.evaluate(([s, tt]) => window.mermaidStepper.players[0]!.goto(s!, tt!), [step, t]);
  return page.evaluate(() => {
    const target = document.querySelector('#d1 svg[aria-roledescription]') as SVGSVGElement;
    return { heads: window.__T.headsSeen(target), lines: window.__T.linesSeen(target) };
  });
}

/**
 * What is wrong with the ends of the lines that are lit at one point of a step, compared with the same lines
 * before anything is lit: at each end that has a head before, the head that is on top is in a colour of the
 * overlay (a hollow one keeps being hollow), it reaches as far out as the one before, and no line is painted over it.
 * `checked` is how many ends were looked at.
 */
function judge(before: Seen, now: Seen, tones: string[], oneWay: boolean): { problems: string[]; checked: number } {
  const problems: string[] = [];
  let checked = 0;
  const lit = now.lines.filter((l) => tones.includes(l.stroke));
  for (const line of lit) {
    // The line of the drawing that this one lights or is drawn over: the one with the same two ends, whichever way it goes.
    const same = (a: Point, b: Point) => dist(a, b) < SAME_PLACE;
    const original = before.lines.find((l) => (same(l.from, line.from) && same(l.to, line.to)) || (same(l.from, line.to) && same(l.to, line.from)));
    for (const [end, v] of [['start', line.from], ['end', line.to]] as const) {
      // The head that line had at this end. A head of another line that happens to end at the same place is not it.
      const was = before.heads.find((h) => dist(h.vertex, v) < SAME_PLACE && (original === undefined || h.order === original.order));
      if (!was) continue;
      checked++;
      const here = `${end} of the line at (${v[0].toFixed(0)}, ${v[1].toFixed(0)})`;
      const on = now.heads.filter((h) => dist(h.vertex, v) < SAME_PLACE && h.out[0] * was.out[0] + h.out[1] * was.out[1] > 0.9);
      const top = on.reduce<(typeof on)[number] | undefined>((a, h) => (a && a.order >= h.order ? a : h), undefined);
      if (!top) {
        // An item going one way along a line with a head at each end lights the one it goes to, and the line has no head at the other end.
        if (!oneWay) problems.push(`${here}: the head is gone`);
        continue;
      }
      top.paints.forEach((p, i) => {
        const old = was.paints[i];
        // A hollow head (a triangle drawn in the line's colour round the colour of the page) stays hollow.
        const hollow = old !== undefined && old.stroke !== 'none' && old.fill !== old.stroke;
        if (!(tones.includes(p.fill) || p.fill === 'none' || (hollow && p.fill === old.fill))) problems.push(`${here}: a shape of the head is filled with ${p.fill}, not a colour of the lit line`);
        if (!(tones.includes(p.stroke) || p.stroke === 'none')) problems.push(`${here}: a shape of the head is outlined in ${p.stroke}, not a colour of the lit line`);
      });
      if (Math.abs(top.tip - was.tip) > (top.overlay && top.base !== undefined && top.tip === 0 ? TIP_MOVE_OWN : TIP_MOVE)) problems.push(`${here}: the head reaches ${top.tip.toFixed(1)}px out, ${was.tip.toFixed(1)}px before it is lit`);
      const over = now.lines.filter((l) => l.order > top.order && (dist(l.from, v) < SAME_PLACE || dist(l.to, v) < SAME_PLACE));
      if (over.length > 0) problems.push(`${here}: ${over.length} line(s) are painted over the head`);
    }
  }
  return { problems, checked };
}

/** Lights each step of the drawing at two points and returns what is wrong with the heads, and how many ends were looked at. */
async function lookAtHeads(page: Page, oneWay: boolean): Promise<{ told: string[]; checked: number; heads: number }> {
  const steps = await page.evaluate(() => window.mermaidStepper.players[0]!.state.total);
  const tones = await page.evaluate(() => window.__T.tonesOf(document.querySelector('#d1 svg[aria-roledescription]') as SVGSVGElement));
  const before = await seenAt(page, 0, 0);
  let checked = 0;
  const problems: string[] = [];
  for (let step = 1; step <= steps; step++) {
    for (const t of [0.5, 1]) {
      const verdict = judge(before, await seenAt(page, step, t), tones, oneWay);
      checked += verdict.checked;
      problems.push(...verdict.problems.map((p) => `step ${step} at ${t}: ${p}`));
    }
  }
  // The same fault at the same place is told once, however many steps and points of a step show it.
  return { told: [...new Set(problems.map((p) => p.replace(/^step \d+ at [\d.]+: /, '')))], checked, heads: before.heads.length };
}

for (const c of HEAD_CASES) {
  test(`when a line is lit (${c.name}), the head at its end is in the colour of the lit line, reaches as far as before, and has no line painted over it`, async ({ page, site }) => {
    test.setTimeout(180_000);
    await open(page, site, c.source);
    expect(await page.evaluate(() => window.mermaidStepper.players[0]!.errors)).toEqual([]);
    const seen = await lookAtHeads(page, c.oneWay === true);
    expect(seen.heads, 'heads drawn before anything is lit').toBeGreaterThanOrEqual(c.heads);
    expect(seen.checked, 'ends of lit lines that have a head').toBeGreaterThanOrEqual(c.oneWay ? c.heads / 2 : c.heads);
    expect(seen.told).toEqual([]);
  });
}

// Lighting a line draws heads of its own for the outline; once nothing is lit, the picture is the one before anything was lit.
for (const c of HEAD_CASES.filter((h) => !h.oneWay)) {
  test(`when every step of a drawing is lit and then step 0 is shown again (${c.name}), the picture is the same, pixel for pixel, as before anything was lit`, async ({ page, site, mermaid }) => {
    // Mermaid 11 draws the head of a state diagram's transition 4 pixels differently once the line has been lit and unlit, with or without the heads of the outline (a difference of its own, in the rules that light a line).
    test.skip(mermaid.startsWith('mermaid-11') && (c.name.startsWith('state') || c.name.startsWith('flowchart, links')), 'Mermaid 11 leaves 4 pixels of a head different after a line is lit and unlit');
    test.setTimeout(180_000);
    await open(page, site, c.source);
    const svg = page.locator('#d1 svg[aria-roledescription]');
    const plain = await svg.screenshot();
    const steps = await page.evaluate(() => window.mermaidStepper.players[0]!.state.total);
    for (let step = 1; step <= steps; step++) await page.evaluate((k) => window.mermaidStepper.players[0]!.goto(k, 1), step);
    await page.evaluate(() => window.mermaidStepper.players[0]!.goto(0, 0));
    expect((await svg.screenshot()).equals(plain)).toBe(true);
  });
}

// The drawings of every kind in the examples: where a line that is lit has a head, the same holds.
for (const file of KIND_FILES) {
  test(`when a line of the ${file} example is lit, any head at its end is in the colour of the lit line, reaches as far as before, and has no line painted over it`, async ({ page, site, mermaid }) => {
    test.skip(mermaid.startsWith('mermaid-11') && KINDS_FROM_12.includes(file), 'Mermaid 11 does not draw this kind');
    test.setTimeout(180_000);
    await open(page, site, kindExample(file));
    // A bidirectional line lights only the head it is gone to, in the kinds that draw one.
    const seen = await lookAtHeads(page, true);
    expect(seen.told).toEqual([]);
  });
}

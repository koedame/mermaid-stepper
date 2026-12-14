import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, waitForDiagrams, ROOT } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { codeBlocks } from '../support/markdown';
import { hashOf, keepDrawing } from './support/kept-drawing';
import { parse } from '../../src/script/parse';

/*
 * The scripts that 0.3.0 could animate draw the same pictures with this version: at every step,
 * at several points of each step, the SVG (Mermaid's drawing, the rules that light up its parts
 * and the overlay), and the colours the player takes, are the same as with the script file of
 * 0.3.0, as published.
 *
 * One thing is not the same, on purpose: in a sequence diagram, 0.3.0 took the colour of the
 * text from the first word's `fill` of a `<tspan>`, which Mermaid draws white there, so `--ms-ink`
 * and `--ms-muted` came out as near-white on a pale surface. They are the one pair of colours this
 * test does not hold equal for a sequence diagram; the test below it shows the old ones were unreadable.
 * The other is a C4 diagram, whose ground is now taken from the page and not from the blue most
 * of its elements have, so that a note and an outline can be read on a dark page: `--ms-surface`,
 * `--ms-ink` and `--ms-muted`, and the tones that follow the ground and the choice of the dark ones, are not
 * held equal for it (a C4 context diagram, mostly dark blue, was taken for a dark one). Its SVG is.
 * The third is the heads of the arrows that a lit outline copies: 0.3.0 drew the outline of a message or
 * a relation with its line alone, so the thick line crossed the head Mermaid drew, which stayed dark. Now
 * the outline has heads of its own, in the colour of the lit line (a `marker` in `defs`, and `marker-start`
 * and `marker-end` on the outline's two copies of the shape), which is what changes the SVG of a sequence
 * diagram and of a C4 diagram. The test leaves out just those markers and those two properties, and the
 * pictures are the same without them; how the heads look is held by `arrowheads.spec.ts`.
 * The fourth is a Sankey diagram: the points that outline a flow, and so the way an item turns along
 * it, changed after 0.3.0 (8 to 48 points along each flow, where 0.3.0 gave 9 to 49: the count was of
 * segments), so it is not compared with 0.3.0 here. That this version draws it as the version before
 * sequence diagrams could ride messages did was checked by comparing the two builds once.
 */

const BASELINE = 'test/e2e/support/baseline/mermaid-stepper-0.3.0.min.js';
/** The examples that 0.3.0 did not have. */
/** The kinds Mermaid 11 does not have. */
const MERMAID_12 = new Set(['usecase', 'agentflow']);
/** The events that act on an item. */
const ITEM_EVENTS = new Set<string>(['move', 'bounce', 'at', 'copy', 'end', 'lost', 'label', 'tone', 'mark']);
/** Sequence diagrams that use what 0.3.0 had there besides the sample: a flag, a note, `busy` is not one of them. */
const EXTRA_SEQUENCES: [string, string][] = [
  [
    'a sequence diagram with flags, notes and parts that come and go',
    `sequenceDiagram
  participant B as Browser
  participant S as Server
  B->>S: ask
  S-->>B: answer
  %% @title Ask and answer
  %% @hide #2
  %% @step Ask: the browser asks
  %% @do focus #1
  %% @do note #1 sent
  %% @step Answer: the server answers
  %% @do show #2
  %% @do flag #2 ok
  %% @do note #1 -
  %% @step Done: both ends are lit
  %% @do focus #1 #2
  %% @do hide #1`,
  ],
];
const NEW_EXAMPLES = new Set(['sequence-login', 'sequence-alt']);
const THE_TIME_BOTH_DRAWINGS_ARE_MADE_AT = new Date('2026-12-02T09:00:00Z');

test('when the script file of 0.3.0 kept to compare with is hashed, it is the one the changelog gives the integrity of', () => {
  const hash = `sha384-${createHash('sha384').update(readFileSync(path.join(ROOT, BASELINE))).digest('base64')}`;
  const changelog = readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  const release = changelog.slice(changelog.indexOf('## 0.3.0'), changelog.indexOf('## 0.2.0'));
  expect(release).toContain(hash);
});

/** Every example and every mermaid block of the documents that 0.3.0 animated with no mistake, by where it is. */
function sources(): [string, string][] {
  const out: [string, string][] = [];
  const add = (where: string, source: string) => {
    const { script, errors } = parse(source);
    if (!script || errors.length > 0) return;
    // In 0.3.0 a sequence diagram could not have items: a script that has them (or an event that moves one) is new.
    if (script.kind === 'sequenceDiagram' && (script.items.length > 0 || script.steps.some((s) => s.events.some((e) => ITEM_EVENTS.has(e.type))))) return;
    if (script.steps.some((s) => s.events.some((e) => e.type === 'value'))) return;
    out.push([where, source]);
  };
  for (const file of readdirSync(path.join(ROOT, 'examples')).filter((f) => f.endsWith('.mmd')).sort()) {
    if (NEW_EXAMPLES.has(file.replace(/\.mmd$/, ''))) continue;
    add(`examples/${file}`, readFileSync(path.join(ROOT, 'examples', file), 'utf8').trimEnd());
  }
  for (const [where, source] of EXTRA_SEQUENCES) add(where, source);
  const docs = ['README.md', 'docs/syntax.md', 'skills/mermaid-stepper/SKILL.md', ...readdirSync(path.join(ROOT, 'site/diagrams')).filter((f) => f.endsWith('.md')).map((f) => `site/diagrams/${f}`)];
  for (const file of docs) {
    for (const block of codeBlocks(readFileSync(path.join(ROOT, file), 'utf8'))) {
      if (block.lang === 'mermaid' && !block.invalid && !block.source.includes('<!--@include')) add(`${file}:${block.line}`, block.source);
    }
  }
  return out;
}

test('when the scripts that 0.3.0 could animate are picked, the sequence diagrams among them are not left out', () => {
  const picked = sources().map(([where]) => where);
  expect(picked, 'the sample sequence diagram').toContain('examples/sequence.mmd');
  for (const [where] of EXTRA_SEQUENCES) expect(picked, 'a script that is written here').toContain(where);
  // The ones that ride items are new in 0.4.0, and are left out on purpose.
  expect(picked).not.toContain('examples/sequence-login.mmd');
});

const NEEDS_LUMINANCE = `
  const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const rgbOf = (css) => (css.match(/[\\d.]+/g) || []).slice(0, 3).map(Number);
`;

/** Where two drawings first differ, with what is around it; empty when they are the same. */
function firstDifference(now: string, was: string): string {
  if (now === was) return '';
  let at = 0;
  while (at < now.length && at < was.length && now[at] === was[at]) at++;
  return `at ${at}: now "${now.slice(Math.max(0, at - 120), at + 160)}" but 0.3.0 "${was.slice(Math.max(0, at - 120), at + 160)}"`;
}

const CASES = [
  ...sources().map(([where, source]) => ({ where, source, init: {} as Record<string, unknown> })),
  // The tones of the dark theme, on the examples.
  ...sources().filter(([where]) => where.startsWith('examples/')).map(([where, source]) => ({ where: `${where} in the dark theme`, source, init: { theme: 'dark' } })),
];

test('when the sample sequence diagram of 0.3.0 is drawn, its text colour was a near-white on the surface, the one thing that is not held equal below', async ({ page, site }) => {
  const source = readFileSync(path.join(ROOT, 'examples/sequence.mmd'), 'utf8').trimEnd();
  await site.open(scriptPage({ diagrams: [source], addOn: 'baseline030', init: { startOnLoad: true, deterministicIds: true } }));
  await waitForDiagrams(page);
  const contrast = await page.evaluate(`(() => {${NEEDS_LUMINANCE}
    const root = document.querySelector('#d1 .ms-player');
    const ink = rgbOf(root.style.getPropertyValue('--ms-ink'));
    const surface = rgbOf(root.style.getPropertyValue('--ms-surface'));
    const [a, b] = [lum(ink), lum(surface)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  })()`);
  expect(contrast as number, 'contrast ratio of the old ink on the surface').toBeLessThan(2);
});

for (const { where, source, init } of CASES) {
  test(`when ${where} is shown at every step and at several points of each step, the SVG and the colours of the player are the same as with 0.3.0`, async ({ page, site, mermaid }) => {
    const kind = parse(source).script?.kind;
    test.skip(kind === 'sankey', 'The points that outline a Sankey flow changed after 0.3.0 on purpose');
    test.skip(MERMAID_12.has(kind ?? '') && mermaid.startsWith('mermaid-11'), 'Mermaid 11 does not have this kind of diagram');
    // The colours that are taken on purpose from somewhere else than in 0.3.0 (see the top of this file).
    // A C4 diagram's ground is the page's, and the tones and whether they are the dark ones follow the ground: a C4 context diagram, whose elements are mostly dark blue, was taken for a dark one.
    const except = kind === 'sequenceDiagram' ? ['--ms-ink', '--ms-muted'] : kind === 'c4' ? ['dark', '--ms-t1', '--ms-t2', '--ms-t3', '--ms-t4', '--ms-t5', '--ms-t6', '--ms-surface', '--ms-ink', '--ms-muted'] : [];
    const pictures = async (addOn: AddOn) => {
      await page.clock.setFixedTime(THE_TIME_BOTH_DRAWINGS_ARE_MADE_AT);
      await site.open(scriptPage({ diagrams: [source], addOn, init: { startOnLoad: true, deterministicIds: true, handDrawnSeed: 1, ...init } }));
      try {
        await waitForDiagrams(page);
      } catch (e) {
        test.skip(mermaid.startsWith('mermaid-11'), 'Mermaid 11 does not have this kind of diagram');
        throw e;
      }
      return page.evaluate((except: string[]) => {
        const player = window.mermaidStepper.players[0]!;
        const root = document.querySelector('#d1 .ms-player') as HTMLElement;
        const css = getComputedStyle(root);
        const colours = [
          ...(except.includes('dark') ? [] : [`dark: ${root.classList.contains('ms-dark')}`]),
          ...[1, 2, 3, 4, 5, 6].filter((k) => !except.includes(`--ms-t${k}`)).map((k) => css.getPropertyValue(`--ms-t${k}`).trim()),
          ...['--ms-surface', '--ms-line', '--ms-ink', '--ms-muted'].filter((v) => !except.includes(v)).map((v) => root.style.getPropertyValue(v)),
        ].join(' ');
        const out: string[] = [colours];
        for (let step = 0; step <= player.state.total; step++) {
          for (const t of [0, 0.2, 0.45, 0.8, 1]) {
            player.goto(step, t);
            // The mark that hides and fades parts is made at random for each overlay, and so are the IDs Mermaid gives the icons it draws: they are the same only in their shape.
            const svg = (document.querySelector('#d1 svg') as SVGSVGElement).cloneNode(true) as SVGSVGElement;
            // What this version adds on purpose (see the top of this file): the heads of the outline of a lit line.
            for (const m of Array.from(svg.querySelectorAll('marker'))) if (/-ms(?:halo|\d+)-o/.test(m.id)) m.remove();
            for (const copy of Array.from(svg.querySelectorAll<SVGElement>('.ms-overlay .ms-halo, .ms-overlay .ms-trace'))) {
              const written = copy.getAttribute('style');
              if (written === null || !/marker-(?:start|end)/.test(written)) continue;
              const left = written.replace(/;?\s*marker-(?:start|end):[^;]*/g, '').replace(/^\s*;\s*/, '').replace(/;\s*$/, '');
              if (left === '') copy.removeAttribute('style');
              else copy.setAttribute('style', left);
            }
            // A commit of a git graph written without an `id:` (a cherry-pick has none to write) is given a random one, `5-f9f8932`.
            out.push(svg.outerHTML.replace(/\b[0-9a-f]{16}\b/g, 'MARK').replace(/IconifyId[0-9a-f]+/g, 'IconifyId').replace(/\b(\d+)-[0-9a-f]{7}\b/g, '$1-RANDOM'));
          }
        }
        return { pictures: out, errors: player.errors };
      }, except);
    };
    const summarize = (drawn: Awaited<ReturnType<typeof pictures>>) => ({ errors: drawn.errors, hashes: drawn.pictures.map(hashOf) });
    const kept = await keepDrawing({
      page,
      mermaid,
      kind: 'script-file-of-0.3.0',
      inputs: { source, init, except },
      files: ['test/e2e/same-as-0.3.spec.ts', 'test/e2e/support/pages.ts', BASELINE],
      draw: () => pictures('baseline030'),
      summarize,
    });
    const after = await pictures('sync');
    if (JSON.stringify(summarize(after)) === JSON.stringify(kept.summary)) return;
    const before = kept.drawn ?? (await pictures('baseline030'));
    expect(after.errors).toEqual(before.errors);
    expect(after.pictures.length).toBe(before.pictures.length);
    after.pictures.forEach((svg, k) => expect(firstDifference(svg, before.pictures[k] as string), `picture ${k}`).toBe(''));
  });
}

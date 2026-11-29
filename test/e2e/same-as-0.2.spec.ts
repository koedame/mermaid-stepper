import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, waitForDiagrams, ROOT } from './support/fixtures';
import { scriptPage, type AddOn } from './support/pages';
import { codeBlocks } from '../support/markdown';
import { parse } from '../../src/script/parse';
import type { Script } from '../../src/script/types';

/*
 * The scripts that 0.2.0 could animate draw the same pictures with this version: at every step,
 * at several points of each step, the SVG (Mermaid's drawing, the rules that light up its parts
 * and the overlay), and the colours the player takes, are the same as with the script file of
 * 0.2.0, as published.
 */

const BASELINE = 'test/e2e/support/baseline/mermaid-stepper-0.2.0.min.js';
const KINDS_0_2 = new Set(['flowchart', 'stateDiagram', 'classDiagram', 'erDiagram', 'requirementDiagram', 'block', 'swimlane', 'usecase', 'agentflow']);
/** The kinds Mermaid 11 does not have. */
const MERMAID_12 = new Set(['usecase', 'agentflow']);

/** True when a script uses what 0.3.0 added: `@hide`, `focus`, `show`, `hide`, or a part named in quotes. */
function usesNew(script: Script): boolean {
  const names = [...script.caps.map((c) => c.node), ...script.notes.map((n) => n.node), ...script.items.flatMap((d) => (d.at === null ? [] : [d.at]))];
  for (const e of script.steps.flatMap((s) => s.events)) {
    if (e.type === 'focus' || e.type === 'show' || e.type === 'hide') return true;
    if (e.type === 'move') names.push(...(e.from === null ? [] : [e.from]), e.to, ...e.not);
    if (e.type === 'bounce') names.push(...(e.from === null ? [] : [e.from]), e.via, ...(e.to === null ? [] : [e.to]));
    if (e.type === 'at' || e.type === 'busy' || e.type === 'flag' || e.type === 'note') names.push(e.node);
    if (e.type === 'copy') names.push(e.to);
  }
  return script.hidden.length > 0 || names.some((n) => n.startsWith('"'));
}

/** Every example and every mermaid block of the documents that 0.2.0 animates, by where it is. */
function sources(): [string, string, string][] {
  const out: [string, string, string][] = [];
  const add = (where: string, source: string) => {
    const { script, errors } = parse(source);
    if (script && errors.length === 0 && KINDS_0_2.has(script.kind) && !usesNew(script)) out.push([where, source, script.kind]);
  };
  for (const name of ['queue', 'approval', 'cpu', 'cache', 'class', 'er', 'requirement', 'block', 'swimlane', 'usecase', 'agentflow']) {
    add(`examples/${name}.mmd`, readFileSync(path.join(ROOT, 'examples', `${name}.mmd`), 'utf8').trimEnd());
  }
  for (const file of ['README.md', 'docs/syntax.md', 'skills/mermaid-stepper/SKILL.md']) {
    for (const block of codeBlocks(readFileSync(path.join(ROOT, file), 'utf8'))) {
      if (block.lang === 'mermaid' && !block.invalid) add(`${file}:${block.line}`, block.source);
    }
  }
  return out;
}

test('when the script file of 0.2.0 kept to compare with is hashed, it is the one the changelog gives the integrity of', () => {
  const hash = `sha384-${createHash('sha384').update(readFileSync(path.join(ROOT, BASELINE))).digest('base64')}`;
  const changelog = readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
  const release = changelog.slice(changelog.indexOf('## 0.2.0'), changelog.indexOf('## 0.1.0'));
  expect(release).toContain(hash);
});

/** Scripts 0.2.0 animates with mistakes it lists: what they draw, and the mistakes, are the same. */
const WITH_MISTAKES: [string, string, string][] = [
  ['a flowchart that names a node it does not have and writes an event 0.2.0 does not know', ['flowchart LR', '  a[One] --> b[Two] --> c[Three]', '  %% @item A at=a', '  %% @cap zz 2', '  %% @step One', '  %% @do A a -> zz', '  %% @step Two', '  %% @do A a -> b', '  %% @do wobble b', '  %% @step Three', '  %% @do A -> c'].join('\n'), 'flowchart'],
  ['a state diagram with an item that goes to a state it does not have', ['stateDiagram-v2', '  [*] --> Idle', '  Idle --> Busy', '  Busy --> Idle', '  %% @step Go', '  %% @do T Idle -> Nowhere', '  %% @step Back', '  %% @do T Idle -> Busy -> Idle'].join('\n'), 'stateDiagram'],
];

const CASES: { where: string; source: string; kind: string; init: Record<string, unknown> }[] = [
  ...sources().map(([where, source, kind]) => ({ where, source, kind, init: {} })),
  // The tones of the dark theme, on the examples.
  ...sources().filter(([where]) => where.startsWith('examples/')).map(([where, source, kind]) => ({ where: `${where} in the dark theme`, source, kind, init: { theme: 'dark' } })),
  ...WITH_MISTAKES.map(([where, source, kind]) => ({ where, source, kind, init: {} })),
];

for (const { where, source, kind, init } of CASES) {
  test(`when ${where} is shown at every step and at several points of each step, the SVG and the colours of the player are the same as with 0.2.0`, async ({ page, site, mermaid }) => {
    test.skip(MERMAID_12.has(kind) && mermaid.startsWith('mermaid-11'), 'Mermaid 11 does not have this kind of diagram');
    const pictures = async (addOn: AddOn) => {
      await site.open(scriptPage({ diagrams: [source], addOn, init: { startOnLoad: true, deterministicIds: true, handDrawnSeed: 1, ...init } }));
      await waitForDiagrams(page);
      return page.evaluate(() => {
        const player = window.mermaidStepper.players[0]!;
        // The colours the overlay and the lit parts take, which the page's stylesheet holds (outside the SVG).
        const root = document.querySelector('#d1 .ms-player') as HTMLElement;
        const css = getComputedStyle(root);
        const colours = [
          `dark: ${root.classList.contains('ms-dark')}`,
          ...[1, 2, 3, 4, 5, 6].map((k) => css.getPropertyValue(`--ms-t${k}`).trim()),
          ...['--ms-surface', '--ms-ink', '--ms-line', '--ms-muted'].map((v) => root.style.getPropertyValue(v)),
        ].join(' ');
        const out: string[] = [colours];
        for (let step = 0; step <= player.state.total; step++) {
          for (const t of [0, 0.2, 0.45, 0.8, 1]) {
            player.goto(step, t);
            out.push((document.querySelector('#d1 svg') as SVGSVGElement).outerHTML);
          }
        }
        return { pictures: out, errors: player.errors };
      });
    };
    const before = await pictures('baseline');
    const after = await pictures('sync');
    expect(after.errors).toEqual(before.errors);
    if (WITH_MISTAKES.some(([w]) => w === where)) expect(after.errors.length, 'the mistakes listed').toBeGreaterThan(0);
    expect(after.pictures.length).toBe(before.pictures.length);
    after.pictures.forEach((svg, k) => expect(svg, `picture ${k}`).toBe(before.pictures[k]));
  });
}

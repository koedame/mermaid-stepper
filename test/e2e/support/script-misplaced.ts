import type { Page } from '@playwright/test';
import { expect, type Site } from './fixtures';
import { drawWithMermaidAlone, scriptedAndPlain } from './plain-draw';
import { APPROVAL, QUEUE, withoutScript } from './examples';

/*
 * Two ways of writing a script that Mermaid cannot read, and that the library reports (`script-in-directive`
 * and `script-without-space`): a script line inside a directive that has several lines, and `%%@` at the
 * start of a line in an agentflow. The sources are built here, so that Mermaid alone draws them and the
 * library reads them.
 */

/** The settings of the directive: they change the picture, so a directive Mermaid drops can be told from one it applies. */
const SETTINGS = 'init: {"theme": "dark"}';

/** The diagrams a directive is put in: a flowchart and a state diagram, without their script. */
export const DIAGRAMS: [string, string][] = [
  ['queue (flowchart)', withoutScript(QUEUE).trimEnd()],
  ['approval (stateDiagram-v2)', withoutScript(APPROVAL).trimEnd()],
];

/** The lines of a directive that has several lines, with `inside` after the settings, or right after the opening line. */
export const DIRECTIVES = {
  'after the settings': (inside: string) => ['%%{', `  ${SETTINGS}`, `  ${inside}`, '}%%'],
  'right after the opening line': (inside: string) => ['%%{', `  ${inside}`, `  ${SETTINGS}`, '}%%'],
} as const;
export type Where = keyof typeof DIRECTIVES;

/** The source with `lines` put after its first line (they are lines 2 and on). */
export function after(source: string, lines: string[]): string {
  const [head, ...rest] = source.split('\n');
  return [head, ...lines, ...rest].join('\n');
}

/** The line of the source (from 1) that holds `text`. */
export function lineOf(source: string, text: string): number {
  return source.split('\n').findIndex((l) => l.includes(text)) + 1;
}

/** The agentflow of the examples, without its script. */
export function agentflow(): string {
  return scriptedAndPlain('agentflow').plain.trimEnd();
}

/**
 * Draws with Mermaid alone a diagram with a script line in a directive that has several lines, and the
 * same diagram with the directive's settings only and with no directive, and checks what the version
 * does: the directive is dropped without a word (the picture is that of the diagram with no directive),
 * or, where the script line is the first line after `%%{`, Mermaid fails to draw from 11.16.1 on.
 */
export async function expectDirectiveDropped(page: Page, site: Site, source: string, where: Where, mermaid: string): Promise<void> {
  const plain = await drawWithMermaidAlone(page, site, source);
  const applied = await drawWithMermaidAlone(page, site, after(source, ['%%{', `  ${SETTINGS}`, '}%%']));
  const withScript = await drawWithMermaidAlone(page, site, after(source, DIRECTIVES[where]('%% @title Inside the directive')));
  expect(plain.svg, 'the diagram with no directive is drawn').not.toBeNull();
  expect(applied.svg, 'the directive with its settings only is drawn').not.toBeNull();
  expect(applied.svg, 'the settings change the picture').not.toBe(plain.svg);
  if (where === 'right after the opening line' && mermaid !== 'mermaid-10') {
    expect(withScript.svg, `a script line right after "%%{" fails to draw in ${mermaid}: ${withScript.error}`).toBeNull();
  } else {
    expect(withScript.svg, `with a script line in it the directive is dropped in ${mermaid}: ${withScript.error}`).toBe(plain.svg);
  }
}

/** Draws an agentflow with Mermaid alone, with `%%@step` at the start of a line, and with the forms that are read, and checks what the version does. */
export async function expectUnspacedFails(page: Page, site: Site, mermaid: string): Promise<void> {
  const source = agentflow();
  const plain = await drawWithMermaidAlone(page, site, source);
  const spaced = await drawWithMermaidAlone(page, site, after(source, ['%% @step Go', '  %%@step Go', '\t%%@step Go', '%% ordinary', '%%ordinary']));
  const unspaced = await drawWithMermaidAlone(page, site, after(source, ['%%@step Go']));
  const unspacedLast = await drawWithMermaidAlone(page, site, `${source}\n%%@memo`);
  if (mermaid.startsWith('mermaid-12')) {
    expect(plain.svg, 'the agentflow is drawn').not.toBeNull();
    expect(spaced.svg, 'with a space, indented or an ordinary comment, the SVG is that of the diagram').toBe(plain.svg);
    expect(unspaced.svg, `"%%@" at the start of a line fails: ${unspaced.error}`).toBeNull();
    expect(unspacedLast.svg, `"%%@" after the last line fails: ${unspacedLast.error}`).toBeNull();
  } else {
    // Mermaid 11 and 10 have no agentflow: nothing is drawn, with or without it.
    expect([plain.svg, spaced.svg, unspaced.svg, unspacedLast.svg], 'no agentflow before Mermaid 12').toEqual([null, null, null, null]);
  }
}

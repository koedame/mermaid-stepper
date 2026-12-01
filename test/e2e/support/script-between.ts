import type { Page } from '@playwright/test';
import { parse } from '../../../src/script/parse.js';
import { expect, type Site } from './fixtures';
import { drawWithMermaidAlone, KIND_FILES, scriptedAndPlain } from './plain-draw';

/*
 * A script may stand anywhere in a diagram, but every example has its own after the diagram. Here
 * script lines are put before the diagram and after each of its lines, for Mermaid alone to draw.
 */

/**
 * A diagram with script lines before it and after each of its lines, at the start of the line and
 * indented, with a space after `%%` as the documents write them. `%%@` at the start of a line is left
 * out: Mermaid 12 cannot read such a line in an agentflow, with the library or without, and the library
 * reports it (`script-without-space`; script-misplaced.spec.ts draws it with Mermaid alone).
 */
export function scriptBetween(plain: string): string {
  const lines = plain.trimEnd().split('\n');
  return ['%% @title Before the diagram', '    %% @claim Before it too', ...lines.flatMap((line, k) => [line, [`%% @step After line ${k + 1}: "it" -> them`, `  %% @step After line ${k + 1}`, `      %% @step After line ${k + 1}`][k % 3] as string])].join('\n');
}

/**
 * Checks that Mermaid alone draws an example with script lines between its lines as it draws it
 * without any, and that it draws it in neither way or in both. (Which examples a version of Mermaid
 * draws, and that a source drawn twice gives one SVG, the tests of the examples as written see to.)
 */
export async function expectSameWithScriptBetween(page: Page, site: Site, file: string): Promise<void> {
  const { plain } = scriptedAndPlain(file);
  const without = await drawWithMermaidAlone(page, site, plain);
  const between = await drawWithMermaidAlone(page, site, scriptBetween(plain));
  expect(between.svg !== null, `${file} with script lines between its lines is drawn: ${between.error}`).toBe(without.svg !== null);
  expect(between.svg === without.svg, `${file}: the two are one SVG`).toBe(true);
}

/** Checks that the sources that are compared are what they are said to be: the same diagram, with a script and without. */
export function expectScriptsTakenOut(): void {
  expect(KIND_FILES.length).toBeGreaterThanOrEqual(35);
  const isScript = (line: string) => line.trimStart().startsWith('%%') && line.includes('@');
  for (const file of KIND_FILES) {
    const { scripted, plain } = scriptedAndPlain(file);
    const lines = scripted.split('\n');
    expect(lines.filter(isScript).length, `${file}: script lines`).toBeGreaterThan(0);
    // Every line but those of the script is left, in its order, and no trace of a script.
    expect(plain.split('\n'), file).toEqual(lines.filter((line) => !isScript(line)));
    expect(plain, file).not.toContain('%%');
    expect(parse(plain), `${file} without its script`).toEqual({ script: null, errors: [] });
    expect(parse(scripted).script?.steps.length, `${file}: steps`).toBeGreaterThan(0);
    // The library reads the lines put between as a script, with no mistake: they stand where they may.
    const between = scriptBetween(plain);
    const read = parse(between);
    expect(read.errors, `${file} with script lines between`).toEqual([]);
    expect(read.script?.steps.length, `${file} with script lines between: steps`).toBe(plain.trimEnd().split('\n').length);
    expect([read.script?.title, read.script?.claim], file).toEqual(['Before the diagram', 'Before it too']);
    expect(between.split('\n').filter((line) => !isScript(line)), file).toEqual(plain.trimEnd().split('\n'));
  }
}

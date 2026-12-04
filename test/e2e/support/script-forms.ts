import type { Page } from '@playwright/test';
import { expect, type Site } from './fixtures';
import { drawWithMermaidAlone } from './plain-draw';
import { afterFirstLine, withoutScript, APPROVAL, QUEUE } from './examples';
import { after } from './script-misplaced';
import { scriptedAndPlain } from './plain-draw';

/*
 * The ways of writing a script that the library lists as mistakes, because Mermaid cannot read them
 * (`trailing-script`, `directive-in-script`, `bare-comment`, `script-in-front-matter`), and the ways
 * that look like them and are not listed. The sources are built here, so that Mermaid alone draws them
 * (in every supported version, and 10.9) and the library reads them.
 */

/** What Mermaid alone does with a source: it cannot draw it, or it draws something else than the same diagram without the line. */
export type Outcome = 'fails' | 'changes';

export interface Breaking {
  kind: string;
  /** The diagram without any script, and the same with the line that breaks it. */
  plain: string;
  broken: string;
  outcome: Outcome;
}

const SETTINGS = '{"theme": "dark"}';

/** The two examples without their script lines, with the line of each form put right after the first line. */
export const BREAKING: [string, Breaking][] = [
  ...([['queue (flowchart)', QUEUE, '  src --> q %% @do A -> q', 'fails'], ['approval (stateDiagram-v2)', APPROVAL, '  draft --> mgr %% @do r -> mgr', 'changes']] as const).map(
    ([name, example, line, outcome]): [string, Breaking] => [name, { kind: 'trailing-script', plain: withoutScript(example), broken: afterFirstLine(withoutScript(example), line), outcome }],
  ),
  ...([['queue (flowchart)', QUEUE], ['approval (stateDiagram-v2)', APPROVAL]] as const).map(
    ([name, example]): [string, Breaking] => [name, { kind: 'directive-in-script', plain: withoutScript(example), broken: afterFirstLine(withoutScript(example), `  %% @title %%{init: ${SETTINGS}}%%`), outcome: 'changes' }],
  ),
  ...([['queue (flowchart)', QUEUE], ['approval (stateDiagram-v2)', APPROVAL]] as const).map(
    ([name, example]): [string, Breaking] => [name, { kind: 'script-in-front-matter', plain: withoutScript(example), broken: `---\ntitle: In front\n%% @title Inside the front matter\n---\n${withoutScript(example)}`, outcome: 'fails' }],
  ),
  // A line with only "%%" is read as a node called "%%" in a flowchart; in a state diagram it is a comment, so there it breaks nothing and is listed all the same.
  ['queue (flowchart)', { kind: 'bare-comment', plain: withoutScript(QUEUE), broken: afterFirstLine(withoutScript(QUEUE), '%%'), outcome: 'changes' }],
  ['entity relationship', { kind: 'bare-comment', plain: 'erDiagram\n  CUSTOMER ||--o{ ORDER : places', broken: 'erDiagram\n%%\n  CUSTOMER ||--o{ ORDER : places', outcome: 'fails' }],
];

/** Draws with Mermaid alone the diagram and the diagram with the line that breaks it, and checks what the version does. */
export async function expectBroken(page: Page, site: Site, form: Breaking): Promise<void> {
  const plain = await drawWithMermaidAlone(page, site, form.plain);
  const broken = await drawWithMermaidAlone(page, site, form.broken);
  expect(plain.svg, 'the diagram without the line is drawn').not.toBeNull();
  if (form.outcome === 'fails') {
    expect(broken.svg, `a ${form.kind} line fails to draw`).toBeNull();
  } else {
    expect(broken.svg, `a ${form.kind} line is drawn, but not as the diagram without it: ${broken.error}`).not.toBeNull();
    expect(broken.svg).not.toBe(plain.svg);
  }
}

/** A way of writing that is read as script, or as a plain comment, and is not listed: the source, with its script lines. */
export const NOT_LISTED: [string, (source: string) => string][] = [
  ['a script line after a directive that has several lines', (s) => after(s, ['%%{', `  init: ${SETTINGS}`, '}%%', '  %% @claim After the directive'])],
  ['a script line before a directive that has several lines', (s) => after(s, ['  %% @claim Before the directive', '%%{', `  init: ${SETTINGS}`, '}%%'])],
  ['a script line after a directive that has one line', (s) => afterFirstLine(s, `%%{init: ${SETTINGS}}%%`, '  %% @claim After the directive')],
  ['a script line that is indented', (s) => afterFirstLine(s, '    %% @claim Indented')],
  ['a comment that is no script line', (s) => afterFirstLine(s, '  %% an ordinary comment')],
];

/** Draws the source with Mermaid alone as it is and without its script lines: the picture is the same, and it is drawn. */
export async function expectDrawnAsPlain(page: Page, site: Site, source: string): Promise<void> {
  const plain = await drawWithMermaidAlone(page, site, withoutScript(source));
  const withScript = await drawWithMermaidAlone(page, site, source);
  expect(plain.svg, 'the source without its script lines is drawn').not.toBeNull();
  expect(withScript.svg, `with its script lines it is drawn as without them: ${withScript.error}`).toBe(plain.svg);
}

/**
 * The lines of an agentflow that are not listed: `%% @`, `%%@` after spaces or tabs, and comments with no "@".
 * Mermaid takes away the indentation that all the lines of an element share before it reads them, and the
 * lines of the example are indented by two, so the indented lines here are indented by more than that.
 */
export const AGENTFLOW_NOT_LISTED = ['%% @step Go', '    %%@step Go', '\t\t\t%%@step Go', '%% ordinary', '%%ordinary'] as const;
/** The agentflow of the examples, with its script, and the line put right after its first line. */
export const agentflowWith = (line: string): string => after(scriptedAndPlain('agentflow').scripted, [line]);

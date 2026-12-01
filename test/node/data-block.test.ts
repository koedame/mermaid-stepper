// The data blocks of an event model as the website's highlighter reads them (site/.vitepress/theme/data-block.ts).
// The parser's lint (src/script/parse.ts) is the rule; the highlighter keeps its own copy so the library
// bundle does not change, and these tests fail when the two stop agreeing.
import { describe, expect, test } from 'vitest';
import { parse } from '../../src/script/parse.js';
import { dataBlockLines } from '../../site/.vitepress/theme/data-block.js';

/** The lines (1-based) the parser says are script lines inside a data block. */
function scriptInData(source: string): number[] {
  return parse(source)
    .errors.filter((e) => e.kind === 'script-in-data')
    .flatMap((e) => (e.line === null ? [] : [e.line]));
}

/** The lines (1-based) of `source` that are directive lines inside a data block as the highlighter reads them. */
function directivesInside(source: string): number[] {
  const lines = source.split('\n');
  const where = dataBlockLines(lines);
  return lines.flatMap((text, i) => (where[i] === 'inside' && /^\s*%%\s*@/.test(text) ? [i + 1] : []));
}

const SOURCES: [string, string][] = [
  ['a block with a script line in it', ['eventmodeling', 'tf 01 cmd A [[D]]', 'data D {', '  %% @step s', '  id: string', '}', '%% @step t'].join('\n')],
  ['a block with no script line', ['eventmodeling', 'tf 01 cmd A [[D]]', 'data D {', '  id: string', '}', '%% @step t', '%% @do focus #1'].join('\n')],
  ['two blocks, the second with a script line', ['eventmodeling', 'data D {', '  a: 1', '}', '%% @step a', 'data E {', '  %% @do focus #1', '}'].join('\n')],
  ['a commented-out opening line', ['eventmodeling', '%% data D {', '%% @step s', '  %% @step u', '}'].join('\n')],
  ['front matter that looks like a block', ['---', 'title: data x {', '---', 'eventmodeling', '%% @step s'].join('\n')],
  ['a block in a diagram of another kind', ['flowchart LR', 'data D {', '%% @step s', '}'].join('\n')],
  ['a block that is never closed', ['eventmodeling', 'data D {', '  %% @step s', '  %% @do focus #1'].join('\n')],
];

describe('data blocks of an event model', () => {
  test.each(SOURCES)('when the source is %s, the highlighter reads as inside the block the lines the parser calls script-in-data', (_name, source) => {
    expect(directivesInside(source)).toEqual(scriptInData(source));
  });

  test('when the diagram is not an event model, no line is inside a block', () => {
    expect(dataBlockLines(['flowchart LR', 'data D {', '  a', '}'])).toEqual([null, null, null, null]);
  });

  test('when a block opens and closes, the opening line and the lines in it are told apart from those outside', () => {
    expect(dataBlockLines(['eventmodeling', 'data D {', '  id: string', '}', 'tf 01 cmd A [[D]]'])).toEqual([null, 'opens', 'inside', null, null]);
  });
});

import { describe, expect, test } from 'vitest';
import { KINDS } from '../../src/script/kinds.js';
import { parse } from '../../src/script/parse.js';
import { sourceReaderOf } from '../../src/diagram/read.js';
import { longLines, slowLines } from '../support/long-lines.js';

/*
 * Every kind of diagram the library animates (each is in KINDS, so a kind added there is tested
 * here as it is), with a line of 40,000 hostile characters in its source: reading the script, and
 * what the reader of the kind reads from the source, take time in proportion to the line.
 */

/** What a line can start with: nothing, white space, and the words and marks the grammars of the kinds start their lines with. */
const HEADS = [
  '', '  ', '  a ', '  a :', '  a --> ', '  section ', '  Section ', '  title ', '  accDescr {', '  accTitle: ', '  Note over ', '  note right of ',
  '  participant ', '  commit id: "', '  branch ', '  subgraph ', '  state ', '  class ', '  click ', '  %%{init: ', '  %% ', '  %% @do focus ', '  %% @hide ', '  %% @step ',
];

describe('long lines', () => {
  for (const syntax of KINDS) {
    const word = syntax.words[0] as string;
    const read = sourceReaderOf(syntax.kind);
    test(`when the source of ${syntax.name} has a line of 40,000 hostile characters after each word a line can start with, its script${read ? ' and what its reader reads from the source are' : ' is'} read in under half a second`, () => {
      const source = (line: string) => `${word}\n${line}\n  %% @step s\n  %% @do focus #1`;
      const lines = longLines(...HEADS);
      expect(slowLines((line) => parse(source(line)), lines), 'the script').toEqual([]);
      if (read) expect(slowLines((line) => read(source(line)), lines), 'the source').toEqual([]);
    });
  }
});

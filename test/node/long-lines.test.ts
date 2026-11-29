import { describe, expect, test } from 'vitest';
import { KINDS } from '../../src/script/kinds.js';
import { parse } from '../../src/script/parse.js';
import { sourceReaderOf } from '../../src/diagram/read.js';
import { slowGrowth } from '../support/long-lines.js';

/*
 * Every kind of diagram the library animates (each is in KINDS, so a kind added there is tested
 * here as it is), with a line of hostile characters in its source, of 1,000 to 40,000 of them:
 * reading the script, and what the reader of the kind reads from the source, take time in
 * proportion to the line.
 */

/** What a line can start with: nothing, white space, and the words and marks the grammars of the kinds start their lines with. */
const HEADS = [
  '', '  ', '  a ', '  a :', '  a --> ', '  section ', '  Section ', '  title ', '  accDescr {', '  accTitle: ', '  Note over ', '  note right of ',
  '  participant ', '  commit id: "', '  branch ', '  subgraph ', '  state ', '  class ', '  click ', '  %%{init: ', '  %% ', '  %% @do focus ', '  %% @hide ', '  %% @step ',
  '    ::icon(', '  service ', '  group g(cloud)[', '  junction ', '  Person(a, "', '  System_Boundary(b, "B") ', '  Rel(', 'tf 01 cmd ', 'anchor ', 'component ', 'pipeline ', 'a -> ',
  '  "a" : ', '  x-axis [', '  quadrant-1 ', '  a: [', '  axis ', '  curve ', '  set ', '  union ', '  0-15: ', '  +16: ', 'a,b,', '"a": ',
];

describe('long lines', () => {
  for (const syntax of KINDS) {
    const word = syntax.words[0] as string;
    const read = sourceReaderOf(syntax.kind);
    test(`when the source of ${syntax.name} has a long line of hostile characters after each word a line can start with, its script${read ? ' and what its reader reads from the source are' : ' is'} read in time that grows no faster than the line`, () => {
      const source = (line: string) => `${word}\n${line}\n  %% @step s\n  %% @do focus #1`;
      expect(slowGrowth((line) => parse(source(line)), HEADS), 'the script').toEqual([]);
      if (read) expect(slowGrowth((line) => read(source(line)), HEADS), 'the source').toEqual([]);
    }, 60_000);
  }
});

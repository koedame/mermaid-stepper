// Where the lines of a source stand to the `data … { … }` blocks of an event model. Mermaid 12 draws
// every line inside such a block as text in its box, comments too, so the parser does not read a script
// line there (it is the mistake script-in-data, src/script/parse.ts) and the highlighter does not colour
// it. The rules are those of the parser's `lint`; test/node/data-block.test.ts checks that they agree.
import { diagramWord, frontMatterEnd } from '../../../src/script/parse.js';

/** A line that opens a `data … {` block, its lines on the lines after it. */
export const DATA_BLOCK = /^\s*data\b[^{]*\{\s*$/;
/** The line that closes a block. */
export const DATA_BLOCK_END = /^\s*\}/;
const COMMENT_LINE = /^\s*%%/;

/** The line that opens a block, a line inside one, or neither. */
export type DataLine = 'opens' | 'inside' | null;

/** Where each line stands to the data blocks. In a diagram of any other type, no line is in one. */
export function dataBlockLines(lines: readonly string[]): DataLine[] {
  const out: DataLine[] = lines.map(() => null);
  if (diagramWord(lines.join('\n')) !== 'eventmodeling') return out;
  let inData = false;
  for (let i = frontMatterEnd([...lines]) + 1; i < lines.length; i++) {
    const text = lines[i] as string;
    if (!inData) {
      if (!COMMENT_LINE.test(text) && DATA_BLOCK.test(text)) {
        out[i] = 'opens';
        inData = true;
      }
    } else if (DATA_BLOCK_END.test(text)) inData = false;
    else out[i] = 'inside';
  }
  return out;
}

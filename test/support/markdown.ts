// Reading the parts of the Markdown documents that the documentation tests check.

/** A fenced code block. `line` is the 1-based line of its opening fence. */
export interface CodeBlock {
  lang: string;
  source: string;
  line: number;
  /** The closest non-blank line before the opening fence is `<!-- invalid-example -->`. */
  invalid: boolean;
}

const INVALID_MARK = '<!-- invalid-example -->';

/** The fenced code blocks of a document, in order. Fences inside other fences are not counted. */
export function codeBlocks(text: string): CodeBlock[] {
  const lines = text.split('\n');
  const blocks: CodeBlock[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^\s*(`{3,}|~{3,})\s*([^\s`]*)/.exec(lines[i] as string);
    if (!open) continue;
    const fence = open[1] as string;
    let end = i + 1;
    while (end < lines.length && !isClosing(lines[end] as string, fence)) end++;
    const before = lines.slice(0, i).reverse().find((l) => l.trim() !== '');
    blocks.push({
      lang: open[2] as string,
      source: lines.slice(i + 1, end).join('\n'),
      line: i + 1,
      invalid: before?.trim() === INVALID_MARK,
    });
    i = end;
  }
  return blocks;
}

function isClosing(line: string, fence: string): boolean {
  const m = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
  return m !== null && (m[1] as string)[0] === fence[0] && (m[1] as string).length >= fence.length;
}

/**
 * The lists marked with `<!-- list: <name> -->` on the line before a table or a paragraph.
 * From a table, the first code span of the first cell of each row is taken; from a paragraph,
 * every code span. A leading `@` is dropped. A name marked twice gives one list of both.
 */
export function markedLists(text: string): Map<string, string[]> {
  const lines = text.split('\n');
  const lists = new Map<string, string[]>();
  lines.forEach((line, i) => {
    const mark = /^\s*<!-- list: ([a-z-]+) -->\s*$/.exec(line);
    if (!mark) return;
    const block: string[] = [];
    for (let j = i + 1; j < lines.length && (lines[j] as string).trim() !== ''; j++) block.push((lines[j] as string).trim());
    const words = block[0]?.startsWith('|')
      ? block.slice(2).map((row) => codeSpans(row.split('|')[1] ?? '')[0] ?? '')
      : block.flatMap(codeSpans);
    const name = mark[1] as string;
    lists.set(name, [...(lists.get(name) ?? []), ...words.map((w) => w.replace(/^@/, ''))]);
  });
  return lists;
}

function codeSpans(text: string): string[] {
  return [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1] as string);
}

/** The targets of the Markdown links in a document that point at files rather than web pages, without `#…`. */
export function relativeLinks(text: string): string[] {
  return [...text.matchAll(/\]\(([^)\s]+)\)/g)]
    .map((m) => m[1] as string)
    .filter((target) => !/^[a-z][a-z0-9+.-]*:/i.test(target) && !target.startsWith('#'))
    .map((target) => target.replace(/#.*$/, ''));
}

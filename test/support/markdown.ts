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

/** The blocks (a table or a paragraph) right after each `<!-- list: <name> -->` line, trimmed. */
function markedBlocks(text: string): { name: string; lines: string[] }[] {
  const lines = text.split('\n');
  const blocks: { name: string; lines: string[] }[] = [];
  lines.forEach((line, i) => {
    const mark = /^\s*<!-- list: ([a-z-]+) -->\s*$/.exec(line);
    if (!mark) return;
    const block: string[] = [];
    for (let j = i + 1; j < lines.length && (lines[j] as string).trim() !== ''; j++) block.push((lines[j] as string).trim());
    blocks.push({ name: mark[1] as string, lines: block });
  });
  return blocks;
}

/** The cells of each body row of a table, without the outer pipes. */
function tableRows(block: string[]): string[][] {
  return block.slice(2).map((row) => row.replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()));
}

/**
 * The lists marked with `<!-- list: <name> -->` on the line before a table or a paragraph.
 * From a table, the first code span of the first cell of each row is taken; from a paragraph,
 * every code span. A leading `@` is dropped. A name marked twice gives one list of both.
 */
export function markedLists(text: string): Map<string, string[]> {
  const lists = new Map<string, string[]>();
  for (const { name, lines } of markedBlocks(text)) {
    const words = lines[0]?.startsWith('|')
      ? tableRows(lines).map((cells) => codeSpans(cells[0] ?? '')[0] ?? '')
      : lines.flatMap(codeSpans);
    lists.set(name, [...(lists.get(name) ?? []), ...words.map((w) => w.replace(/^@/, ''))]);
  }
  return lists;
}

/** The body rows of the tables marked with `<!-- list: <name> -->`, as cells. */
export function markedTableRows(text: string, name: string): string[][] {
  return markedBlocks(text)
    .filter((b) => b.name === name && b.lines[0]?.startsWith('|'))
    .flatMap((b) => tableRows(b.lines));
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

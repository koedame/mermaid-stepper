// Long lines of hostile shapes, for the tests that check that reading a source takes time in
// proportion to its length: a pattern that can match a line in many ways (a run of spaces that two
// parts of it can share, say) takes seconds on one of these.

/** How long each line is. */
export const LONG = 40_000;

const n = LONG;

/**
 * Lines of 40,000 characters: runs of white space (with a line separator after them or after a
 * letter, which "." does not match), of one letter, of brackets and quotes that are never closed, of digits, colons,
 * dashes and the like, and of the words and marks the grammars of Mermaid's diagrams use.
 */
export const LONG_LINES: readonly string[] = [
  ' '.repeat(n) + 'x',
  ' '.repeat(n) + '\u2028 x y',
  ' '.repeat(n) + 'x\u2028y',
  ' '.repeat(n) + 'x\u2029y',
  ' '.repeat(n) + '\u2029 x y',
  '\u2028'.repeat(n),
  '\u2029 '.repeat(n / 2),
  '\t'.repeat(n) + 'x',
  'a'.repeat(n) + '!',
  'a '.repeat(n / 2) + '!',
  'in '.repeat(n / 3) + '!',
  '1'.repeat(n) + 'x',
  '('.repeat(n),
  ')'.repeat(n),
  '['.repeat(n),
  '{'.repeat(n),
  '"'.repeat(n),
  "'".repeat(n),
  '`'.repeat(n),
  '-'.repeat(n),
  '_'.repeat(n),
  ':'.repeat(n),
  ' :'.repeat(n / 2),
  ','.repeat(n),
  '#'.repeat(n),
  '%'.repeat(n),
  '%%{'.repeat(n / 3),
  '-> '.repeat(n / 3) + '"',
  "+'".repeat(n / 2),
  '<br>'.repeat(n / 4),
];

/** Each long line after each of `heads`: the words a reader looks for at the start of a line. */
export function longLines(...heads: string[]): string[] {
  return heads.flatMap((h) => LONG_LINES.map((l) => `${h}${l}`));
}

/** The lines `read` takes half a second or more on, each with the time it took and how it starts. */
export function slowLines(read: (line: string) => unknown, lines: readonly string[], limit = 500): string[] {
  const slow: string[] = [];
  for (const line of lines) {
    const t0 = performance.now();
    read(line);
    const ms = performance.now() - t0;
    if (ms >= limit) slow.push(`${Math.round(ms)} ms: ${JSON.stringify(line.slice(0, 24))}…`);
  }
  return slow;
}

export interface SourceLine {
  text: string;
  line: number;
}

const FRONT_MATTER_OPEN = /^([^\S\n]*)---\s*$/;
const FENCE = /^---\s*$/;
const TWO_WORDS = /\w+(?:\s*:\s*|\s+)\w+\s*/y;

export function frontMatterIndent(lines: string[]): string | null {
  return FRONT_MATTER_OPEN.exec(lines[0] ?? '')?.[1] ?? null;
}

export function frontMatterEnd(lines: string[]): number {
  const indent = frontMatterIndent(lines);
  if (indent === null) return -1;
  for (let k = 1; k < lines.length - 1; k++) {
    const line = lines[k] ?? '';
    if (line.startsWith(indent) && FENCE.test(line.slice(indent.length))) return k;
  }
  return -1;
}

export function diagramLines(lines: string[]): SourceLine[] {
  const start = frontMatterEnd(lines) + 1;
  const kept = withoutDirectives(lines.slice(start).join('\n')).split('\n');
  const out: SourceLine[] = [];
  kept.forEach((text, k) => {
    const written = lines[start + k] as string;
    if (/^\s*%%(?!\{)./.test(text)) return;
    if (text.trim() === '' && written.trim() !== '') return;
    out.push({ text, line: start + k + 1 });
  });
  const first = out.findIndex((l) => l.text.trim() !== '');
  return first < 0 ? [] : out.slice(first);
}

/**
 * Lines without those of each `accDescr { … }` block: from the line that opens one to the line
 * that holds the "}" that closes it. What a block holds is a description, whatever it looks like.
 * What follows that "}" on its line is kept.
 */
export function withoutDescriptions(lines: SourceLine[]): SourceLine[] {
  const out: SourceLine[] = [];
  let inside = false;
  for (const l of lines) {
    if (!inside && !/^\s*accDescr\s*\{/.test(l.text)) {
      out.push(l);
      continue;
    }
    const close = l.text.indexOf('}');
    inside = close < 0;
    if (!inside && l.text.slice(close + 1).trim() !== '') out.push({ text: l.text.slice(close + 1), line: l.line });
  }
  return out;
}

/**
 * A text without its `%%{…}%%` directives, as Mermaid takes them out: "%%{", white space (line
 * breaks too), a word, and all up to the first "}%%" after it, or to the end when none follows (with
 * a second word and no "}%%", only up to that word). The
 * line breaks inside a directive are kept, so the lines keep their places. In one pass, so a text
 * that opens many and closes none costs as much as reading it.
 */
function withoutDirectives(text: string): string {
  let kept = '';
  let at = 0;
  let from = 0;
  let close = 0;
  for (;;) {
    const start = text.indexOf('%%{', from);
    if (start < 0) return kept + text.slice(at);
    let name = start + 3;
    while (name < text.length && /\s/.test(text[name] as string)) name++;
    if (!/\w/.test(text[name] ?? '')) {
      from = start + 3;
      continue;
    }
    if (close >= 0 && close < name) close = text.indexOf('}%%', name);
    TWO_WORDS.lastIndex = name;
    const end = close >= 0 ? close + 3 : TWO_WORDS.test(text) ? TWO_WORDS.lastIndex : text.length;
    let breaks = '';
    for (let k = start; k < end; k++) if (text[k] === '\n') breaks += '\n';
    kept += text.slice(at, start) + breaks;
    at = from = end;
  }
}

// Reads the tables of docs/syntax.md, so that the pages that explain one directive, event or
// option at a time take its form and meaning from the one page the library's tests check.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './site.ts';

export const SYNTAX_FILE = path.join(ROOT, 'docs/syntax.md');

export interface Table {
  header: string[];
  rows: string[][];
}

/** Splits a table row into cells. A `|` inside a code span belongs to the cell. */
function cells(line: string): string[] {
  const out: string[] = [];
  let cell = '';
  let code = false;
  for (const ch of line.trim().replace(/^\|/, '').replace(/\|$/, '')) {
    if (ch === '`') code = !code;
    if (ch === '|' && !code) {
      out.push(cell.trim());
      cell = '';
    } else cell += ch;
  }
  out.push(cell.trim());
  return out;
}

/** The tables in the part of `text` under the heading `heading` (up to the next heading of the same or a higher level). */
export function tablesUnder(text: string, heading: string): Table[] {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.replace(/^#+\s*/, '') === heading && /^#+\s/.test(l));
  if (start < 0) throw new Error(`docs/syntax.md has no heading "${heading}"`);
  const level = /^#+/.exec(lines[start] as string)![0].length;
  let end = lines.findIndex((l, i) => i > start && /^#+\s/.test(l) && /^#+/.exec(l)![0].length <= level);
  if (end < 0) end = lines.length;
  const tables: Table[] = [];
  for (let i = start + 1; i < end; i++) {
    if (!(lines[i] as string).startsWith('|') || !/^\|[\s|:-]+\|$/.test((lines[i + 1] ?? '').trim())) continue;
    const header = cells(lines[i] as string);
    const rows: string[][] = [];
    let j = i + 2;
    for (; j < end && (lines[j] as string).startsWith('|'); j++) rows.push(cells(lines[j] as string));
    tables.push({ header, rows });
    i = j;
  }
  return tables;
}

/** The text inside the first code span of a cell, or the cell itself. */
export function key(cell: string): string {
  return /`([^`]+)`/.exec(cell)?.[1] ?? cell;
}

/**
 * The named tables the pages can take rows from: the directives (both tables), the events and
 * the options. Each row is found by the key of its first cell (`@title`, `Appear and move`, `mode`).
 */
export function syntaxTables(text = readFileSync(SYNTAX_FILE, 'utf8')): Record<string, Table[]> {
  return {
    directives: [...tablesUnder(text, 'Whole-diagram directives'), ...tablesUnder(text, 'Step directives')],
    events: tablesUnder(text, 'Events'),
    options: tablesUnder(text, 'Options'),
  };
}

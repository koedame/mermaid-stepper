import { csvFields } from '../kinds/sankey.js';
import { sourceLines } from '../kinds/drawn.js';
import { inFull, NUMBER, numberOf, partOfKey, splitLines, type ValueSource } from '../value-source.js';

/** Where the value of a flow is written: its line (from 0) and the part of the line from the first character of the value to the end of it (spaces around it kept out). */
interface Row {
  line: number;
  from: number;
  to: number;
  /** Why the value cannot be written over, when it cannot: the row's third field is quoted, or is not a plain number. */
  why: string | null;
}

/**
 * The value of each flow of a Sankey diagram, in the order of its rows. `null` when a row is not
 * read as a source, a target and a value (the diagram is not read either).
 */
export function sankeySource(source: string): ValueSource | null {
  const body = sourceLines(source, /^sankey(?:-beta)?$/);
  if (!body) return null;
  const all = splitLines(source);
  const plain = new RegExp(`^\\s*(${NUMBER})\\s*$`, 'i');
  const rows: Row[] = [];
  for (const { text, line } of body) {
    if (text.trim() === '') continue;
    const lead = text.length - text.trimStart().length;
    const fields = csvFields(text.trim());
    if (!fields || fields.length !== 3) return null;
    const value = fields[2] as NonNullable<typeof fields[2]>;
    const raw = all[line - 1] as string;
    let why: string | null = null;
    if (raw !== text) why = `row ${rows.length + 1} shares its line with a directive`;
    else if (value.quoted) why = `the value of row ${rows.length + 1} is in quotes`;
    else if (!plain.test(value.text)) why = `the value of row ${rows.length + 1} is not a plain number`;
    const start = lead + value.start;
    const cell = text.slice(start, lead + value.end);
    const pad = /^\s*/.exec(cell)?.[0].length ?? 0;
    const trail = cell.length - cell.trimEnd().length;
    rows.push({ line: line - 1, from: start + pad, to: lead + value.end - trail, why });
  }
  return {
    check(key, _series, value) {
      const { role, n } = partOfKey(key);
      if (role !== 'flow') return `a ${role} of a Sankey diagram has no value of its own (it is as large as the flows at it): name a flow, by its number`;
      if (n < 1 || n > rows.length) return `the Sankey diagram has ${rows.length} flow(s), and there is no flow ${n}`;
      if (value < 0) return 'a flow of a Sankey diagram cannot be negative';
      return (rows[n - 1] as Row).why;
    },
    sourceWith(values) {
      const out = all.slice();
      // Each row from its end to its start, so that what is written over it does not move the rest.
      const set = [...values].map(([key, value]) => [numberOf(key) - 1, value] as const).sort((a, b) => b[0] - a[0]);
      for (const [k, value] of set) {
        const row = rows[k];
        if (!row || row.why !== null) continue;
        const text = out[row.line] as string;
        out[row.line] = `${text.slice(0, row.from)}${inFull(value)}${text.slice(row.to)}`;
      }
      return out.join('\n');
    },
  };
}
